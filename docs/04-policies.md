# 04 · Policies

## Objetivo

Prever quais requisições um token pode fazer e reproduzir uma negação `403` sem usar o token root.

## Capabilities e caminhos

Uma policy ACL aplica capacidades a **caminhos da API**, sem o prefixo `/v1/`. Em geral, `read` permite `GET`, `list` permite `LIST`, `create` e `update` cobrem escritas, `patch` permite alterações parciais em endpoints compatíveis, e `delete` permite `DELETE`. O endpoint determina a capacidade exata: no KV v2, por exemplo, destruir uma versão é uma escrita em `secret/destroy/...` e requer `update`, não `delete`.

- Sem uma regra que conceda a capacidade, o acesso é negado. Uma regra com `deny` prevalece para o caminho ao qual se aplica.
- `*` no fim corresponde a um prefixo: `secret/data/shared/*` inclui os segredos em subpastas de `shared/`. Já `+` corresponde a um segmento inteiro de caminho.
- Listar uma pasta exige `list` no caminho de listagem; não concede leitura dos valores e não filtra os nomes retornados pelas permissões de leitura.

## Policy templated e Identity

O bootstrap cria uma entity para cada usuário e um alias com o mesmo nome, associado ao accessor do mount `userpass/`. Quando Alice faz login, o token referencia a entity chamada `alice`. Vault expande o template de [`user.hcl`](../infra/vault/policies/user.hcl) para aquele token:

```hcl
path "secret/data/users/{{identity.entity.name}}/*" {
  capabilities = ["create", "read", "update", "delete"]
}
```

A mesma policy `user` autoriza Bob em `users/bob/`, sem conceder acesso a `users/alice/`. A policy trata `secret/metadata/` separadamente, inclusive para listar a raiz pessoal e aplicar `PATCH` aos próprios metadados. Só a automação do laboratório provisiona nomes e aliases: o bootstrap exige nomes de um único segmento e verifica a entity dona do alias. O servidor também rejeita barras nos valores interpolados (`deny_slash_in_templated_paths`).

## Testar como Alice e viewer

Na interface, entre como Alice, abra **Abrir por caminho** e digite `users/bob/personal/gitlab`. Isso envia uma leitura de `secret/data/` com o token atual, sem listar o cofre de Bob nem ampliar permissões. O Vault retorna `403`, e o cartão mostra o caminho e a capacidade `read`.

![Negação do Vault ao abrir por caminho como Alice](assets/screenshots/403-open-by-path.png)

No terminal, o último comando CLI deve falhar. Use a chave descartável `acl-demo`, não um segredo real:

```bash
export VAULT_ADDR=http://127.0.0.1:8200
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=alice password=alice-he4rt)
export VAULT_TOKEN
entity_id=$(vault token lookup -format=json | jq -er '.data.entity_id')
mine=users/alice/personal/acl-demo
theirs=users/bob/personal/acl-demo
vault token capabilities "secret/data/$mine"
vault token capabilities "secret/data/$theirs"
vault kv put -mount=secret "$mine" content=teste
vault kv get -mount=secret -field=content "$mine"
vault kv put -mount=secret "$theirs" content=teste
```

`vault token capabilities` consulta as permissões no caminho real de dados. Consulte a mesma API e confirme o `403` tentando escrever no caminho do Bob via HTTP:

```bash
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json "{\"path\":\"secret/data/$mine\"}" \
  "$VAULT_ADDR/v1/sys/capabilities-self" | jq -c '.capabilities'
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' -H "X-Vault-Token: $VAULT_TOKEN" \
  --json '{"data":{"content":"teste"}}' "$VAULT_ADDR/v1/secret/data/$theirs"
```

Saída esperada, capturada no laboratório (resumida):

```text
create, delete, read, update
deny
teste
Code: 403. Errors:
    * permission denied
["create","delete","read","update"]
HTTP 403
```

Limpe a chave criada e troque de token. O `viewer` recebe `readonly` e é somente leitura **no KV**: pode listar e ler o compartilhado, mas não pode escrever. Todos os tokens de usuários e da AppRole também recebem a policy interna `default`: ela permite consultar, renovar ou revogar o próprio token, usar o `cubbyhole/` privado, operar sobre leases, fazer response wrapping e consultar as próprias capacidades. Ela não concede acesso ao mount `secret/`.

```bash
vault kv metadata delete -mount=secret "$mine"
vault token revoke -self
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=viewer password=viewer-he4rt)
export VAULT_TOKEN
vault kv get -mount=secret -format=json shared/team/wifi | jq -c '.data.metadata.custom_metadata'
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' -H "X-Vault-Token: $VAULT_TOKEN" \
  --json '{"data":{"content":"teste"}}' "$VAULT_ADDR/v1/secret/data/shared/team/acl-demo"
vault token revoke -self
```

```text
{"title":"Wi-Fi da equipe","type":"note"}
HTTP 403
```

## Inspecionar como admin

O login `admin` tem acesso a **todo o KV da demo**, inclusive aos caminhos pessoais. Em Transit, pode ler a configuração de `he4rt-demo`, rotacionar e usar encrypt, decrypt e rewrap nessa chave; não pode configurar nem exportar chaves. Pode inspecionar policies, mounts e Identity, mas não gerencia usuários (o bootstrap usa o root), nem altera policies ou mounts. Inspecione a entity que o token de Alice referenciava:

```bash
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=admin password=admin-he4rt)
export VAULT_TOKEN
vault read -format=json "identity/entity/id/$entity_id" |
  jq -c '.data | {name,aliases:[.aliases[] | {name,mount_type}]}'
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" "$VAULT_ADDR/v1/identity/entity/id/$entity_id" | jq -c '.data | {name}'
vault policy list
vault token revoke -self
unset VAULT_TOKEN
```

Trechos da saída real (omitidas as policies internas `default`, `default-ceiling` e `root`):

```text
{"name":"alice","aliases":[{"name":"alice","mount_type":"userpass"}]}
{"name":"alice"}
admin
backend
readonly
user
```

Na raiz do repositório, `make policy-test` verifica essas fronteiras contra o Vault populado, inclusive o escopo da AppRole. Para o modo dev, use `VAULT_DEMO_ROOT_TOKEN=root make policy-test`.

## Por que isso importa

Um login bem-sucedido não autoriza qualquer requisição. Combinar identidades com paths bem delimitados evita manter uma policy quase idêntica para cada pessoa e torna uma negação reproduzível pela CLI ou pela API.

## Recap / Próximo passo

A entity resolve o template; as capacidades controlam o caminho exato. Siga para [05 · KV v2: segredos e versões](05-kv-v2-segredos-e-versoes.md) para explorar a diferença entre `data` e `metadata`.
