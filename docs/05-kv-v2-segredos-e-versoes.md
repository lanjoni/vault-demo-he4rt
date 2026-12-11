# 05 · KV v2: segredos e versões

## Objetivo

Ler o histórico de um segredo, testar check-and-set e distinguir exclusão reversível de destruição permanente.

## Data, metadata e histórico

O mount `secret/` é KV v2. A CLI insere o segmento certo quando você usa `-mount=secret`; chamadas HTTP precisam explicitar o caminho:

| Caminho da API | Função |
| --- | --- |
| `/v1/secret/data/<path>` | Lê ou grava o payload versionado, por exemplo `{"username":"...","password":"..."}`. |
| `/v1/secret/metadata/<path>` | Lê histórico, lista chaves de pastas ou grava metadados da chave, sem criar uma versão do payload. |

Na demo, cada usuário tem `users/<username>/...`; o espaço compartilhado é `shared/...`. As pastas são segmentos do caminho. O frontend grava `type` e `title` em `custom_metadata` numa segunda requisição; sem `type`, o frontend usa `generic`. Não ponha segredos em nomes de chave nem em `custom_metadata`: a leitura de dados também inclui esses metadados.

O navegador usa `PATCH` com `application/merge-patch+json` para alterar só o título ou o tipo que mudou, preservando outros campos. O título é validado antes da escrita dos dados (até 512 bytes em UTF-8). Se só os metadados falharem, **Tentar apenas os metadados novamente** não cria uma versão extra.

O seed cria três versões de GitHub para Alice. Leia os metadados e consulte a versão 1 sem imprimir a senha:

```bash
export VAULT_ADDR=http://127.0.0.1:8200
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=alice password=alice-he4rt)
export VAULT_TOKEN
p=users/alice/personal/github
vault kv metadata get -mount=secret -format=json "$p" |
  jq -c '.data | {current_version,versions:(.versions|keys),custom_metadata}'
vault kv get -mount=secret -format=json -version=1 "$p" |
  jq -c '.data.metadata | {version,custom_metadata}'
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" "$VAULT_ADDR/v1/secret/data/$p?version=1" |
  jq -c '.data.metadata | {version,custom_metadata}'
```

Para listar nomes em uma pasta, não valores, a API usa `LIST` em `metadata/`:

```bash
vault kv list -mount=secret users/alice/personal
curl -fsS -X LIST -H "X-Vault-Token: $VAULT_TOKEN" \
  "$VAULT_ADDR/v1/secret/metadata/users/alice/personal" | jq -c '.data.keys'
```

Saída capturada, resumida:

```text
{"current_version":3,"versions":["1","2","3"],"custom_metadata":{"title":"GitHub","type":"login"}}
{"version":1,"custom_metadata":{"title":"GitHub","type":"login"}}
{"version":1,"custom_metadata":{"title":"GitHub","type":"login"}}
["anotacao","cartao","github"]
```

## Check-and-set e metadados personalizados

Use `kv-lab`, uma chave descartável. `cas=0` só permite criar se a chave não existe. `cas=1` só escreve se a versão atual ainda for 1. Isso impede que dois editores sobrescrevam silenciosamente o trabalho um do outro.

```bash
p=users/alice/personal/kv-lab
vault kv put -mount=secret -cas=0 -format=json "$p" content=primeiro | jq -c '.data | {version}'
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" \
  --json '{"options":{"cas":1},"data":{"content":"segundo"}}' "$VAULT_ADDR/v1/secret/data/$p" |
  jq -c '.data | {version}'
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' -H "X-Vault-Token: $VAULT_TOKEN" \
  --json '{"options":{"cas":1},"data":{"content":"conflito"}}' "$VAULT_ADDR/v1/secret/data/$p"
```

A segunda escrita também poderia ser feita pela CLI com `vault kv put -mount=secret -cas=1 "$p" content=segundo` **no lugar** do POST correspondente. Repetir o POST com `cas=1` depois da versão 2 retorna `400`.

```text
{"version":1}
{"version":2}
HTTP 400
```

Grave o tipo e o título usando a CLI **ou** o POST abaixo. Ambos atualizam os metadados sem incrementar a versão do segredo:

```bash
vault kv metadata put -mount=secret -custom-metadata=type=note -custom-metadata=title='Lab KV' "$p"
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" \
  --json '{"custom_metadata":{"type":"note","title":"Lab KV"}}' "$VAULT_ADDR/v1/secret/metadata/$p"
```

A CLI retornou `Success! Data written to: secret/metadata/users/alice/personal/kv-lab`; o POST retornou `204` sem corpo.

## Delete, undelete e destroy

Na interface, **Excluir segredo** confirma e exclui a versão exibida, mesmo que outro cliente já tenha gravado uma mais recente. Depois, a interface recarrega o estado atual.

Exclua logicamente a versão 1, confirme que a leitura dela dá `404`, depois recupere a mesma versão. Por fim, destrua a versão 1 e confira o histórico. **Não use o caminho do GitHub nesta seção.**

```bash
vault kv delete -mount=secret -versions=1 "$p"
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' -H "X-Vault-Token: $VAULT_TOKEN" \
  "$VAULT_ADDR/v1/secret/data/$p?version=1"
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json '{"versions":[1]}' \
  "$VAULT_ADDR/v1/secret/undelete/$p"
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" "$VAULT_ADDR/v1/secret/data/$p?version=1" |
  jq -c '.data | {content:.data.content,version:.metadata.version}'
vault kv destroy -mount=secret -versions=1 "$p"
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" "$VAULT_ADDR/v1/secret/metadata/$p" |
  jq -c '.data | {current_version,destroyed_v1:.versions["1"].destroyed,custom_metadata}'
```

| Operação | CLI | Equivalente HTTP |
| --- | --- | --- |
| Excluir a versão atual | `vault kv delete -mount=secret "$p"` | `DELETE /v1/secret/data/<path>` |
| Excluir versões específicas | `vault kv delete -mount=secret -versions=1 "$p"` | `POST /v1/secret/delete/<path>`, `{"versions":[1]}` |
| Recuperar versões excluídas | `vault kv undelete -mount=secret -versions=1 "$p"` | `POST /v1/secret/undelete/<path>`, mesmo corpo |
| Destruir versões | `vault kv destroy -mount=secret -versions=1 "$p"` | `PUT /v1/secret/destroy/<path>`, mesmo corpo |

Saída real condensada:

```text
Success! Data deleted (if it existed) at: secret/data/users/alice/personal/kv-lab
HTTP 404
{"content":"primeiro","version":1}
Success! Data written to: secret/destroy/users/alice/personal/kv-lab
{"current_version":2,"destroyed_v1":true,"custom_metadata":{"title":"Lab KV","type":"note"}}
```

`undelete` recupera uma versão que sofreu soft delete; não recupera uma versão destruída e não muda qual é a mais recente. Para tornar um conteúdo antigo o atual sem apagar o histórico, leia a versão antiga e grave o conteúdo como uma nova versão.

Apague a chave **de laboratório** inteira, inclusive histórico e metadados (`DELETE /v1/secret/metadata/<path>`):

```bash
vault kv metadata delete -mount=secret "$p"
vault token revoke -self
unset VAULT_TOKEN
```

## Recuperar um seed incompleto

Se `make seed` indicar uma fixture incompleta (faltam versões ou `type`/`title`), ele não corrige nem sobrescreve a chave existente. Se a chave tiver edições que você quer manter, preserve-as e use outro laboratório descartável para o exercício. **Só para uma fixture descartável sem alterações a preservar**, autentique-se como o dono ou o admin, use `vault kv metadata delete -mount=secret <caminho>` com o caminho indicado (sem o prefixo `secret/`) e rode `make seed` de novo na raiz. Isso remove todo o histórico daquela chave. No modo dev, outra opção é `make dev-stop` e `make dev` para descartar e recriar o laboratório em memória.

## Por que isso importa

Histórico e CAS resolvem problemas diferentes: o primeiro permite recuperar valores antigos ainda disponíveis, o segundo detecta conflitos antes da gravação. Escolha `delete` para reversibilidade e `destroy` somente quando a perda da versão for intencional.

## Recap / Próximo passo

O KV guarda segredos e versões. No [06 · Transit](06-transit.md), Vault cifra dados que a aplicação armazena por conta própria.
