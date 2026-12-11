# 02 · Subindo e deslacrando

## Objetivo

Subir o Vault 2.2.2, inicializar um storage Raft uma vez e deslacrar o processo usando duas shares de Shamir.

## Docker Compose: caminho principal

Na raiz do clone, use Docker com o plugin Compose, Bash, Make, `jq` e `curl`. O `make init` usa `curl` para enviar shares pela entrada padrão, sem colocá-las na linha de comando. Para os exemplos HTTP, use `curl` 7.82+ (com `--json`):

```bash
export VAULT_ADDR=http://127.0.0.1:8200
make up          # sobe Vault e compila o frontend para o Nginx
make init        # inicializa se necessário e deslacra se estiver lacrado
make bootstrap   # configura engines, auth e policies
make seed        # cria segredos fictícios e versões
make status
```

`make demo` executa os quatro primeiros alvos em ordem. A aplicação fica em <http://127.0.0.1:8080>; o Nginx encaminha `/v1/` ao Vault pela rede do Compose. A CLI usa `127.0.0.1:8200` diretamente. Se quiser subir apenas o Vault, use `docker compose up -d vault` no lugar de `make up`. O healthcheck só fica verde após o unseal; não espere por ele antes de executar `make init`.

Sem a CLI no host, os scripts usam a CLI do container. Você também pode rodar `docker compose exec vault vault status` ou, para usar os exemplos dos próximos passos nesta sessão, definir a função abaixo:

```bash
vault() { docker compose exec -T -e VAULT_ADDR -e VAULT_TOKEN vault vault "$@"; }
```

`make down` para os serviços e mantém o volume Raft. No próximo `make up`, execute `make init` para deslacrar novamente. Para apagar o estado local **e** o volume da demo, use `make clean CONFIRM=1`; isso também remove as credenciais em `.vault/`.

## Modo nativo e modo dev

Ambos usam a mesma porta local do Compose: rode só um modo por vez. Raft nativo e Raft do Compose são dois storages independentes. Antes de alternar entre eles, pare o servidor atual e mova `.vault/init.json` para um local privado identificado com o storage que o gerou. Restaure o arquivo correspondente para voltar a um storage já inicializado.

- **Nativo (sem Docker):** com `vault` 2.2.2 no PATH, rode `make native`. O script grava o Raft em `.vault-data/` e o log em `.vault/vault.log`. Pare com `make native-stop`; depois de reiniciar, o storage permanece e o Vault começa lacrado, até o unseal que `make native` executa.
- **Dev descartável:** rode `make dev`. O script inicia `vault server -dev` localmente ou em Docker, roda bootstrap e seed, e não usa as shares do Raft. O Vault é auto-inicializado, auto-deslacrado, em memória, e o token root é literalmente `root`. `make dev-stop` descarta os dados. **Nunca use esse modo em produção.**
  Sem a CLI no host nesse modo, troque a função anterior por `vault() { docker exec -i -e VAULT_ADDR -e VAULT_TOKEN he4rt-vault-dev vault "$@"; }`.
- **Frontend sem Compose:** com o Vault local em execução, rode `(cd frontend && npm ci)` e `make web-dev`. Abra a URL exibida pelo Vite; o proxy de dev também usa `/v1`.

## CLI e API de init e unseal

`make init` aguarda o listener, roda a inicialização uma única vez e aplica duas shares distintas. Para inspecionar o estado manualmente:

```bash
vault status
curl -sS "$VAULT_ADDR/v1/sys/seal-status" | jq '{initialized,sealed,t,n,progress}'
curl -sS -o /dev/null -w '%{http_code}\n' "$VAULT_ADDR/v1/sys/health"
```

| CLI (manual) | HTTP equivalente (corpo JSON) |
| --- | --- |
| `vault operator init -key-shares=3 -key-threshold=2` | `PUT /v1/sys/init` com `{"secret_shares":3,"secret_threshold":2}` |
| `vault operator unseal` (uma vez por share, com prompt oculto) | `PUT /v1/sys/unseal` com `{"key":"<share-base64>"}` |

Digite a share apenas no prompt oculto, nunca como argumento. No Compose sem a CLI no host, use `docker compose exec vault vault operator unseal` para manter o terminal interativo.

Não repita o init manualmente após o script. A API de saúde retorna 501 quando não inicializado, 503 quando inicializado e lacrado, e 200 quando ativo. Na CLI, `vault status` usa código de saída 2 quando lacrado. O frontend não participa da inicialização nem recebe as shares.

Como referência, este é o fluxo com `curl`. Use-o **no lugar de** `make init` apenas num Vault novo, ainda não inicializado. A resposta do init vai para um arquivo privado, não para o terminal; a conversão preserva os campos que os scripts precisam. O mesmo subshell envia as duas shares somente se a inicialização e a conversão tiverem sucesso.

```bash
(
  set -euo pipefail
  umask 077
  mkdir -p .vault
  set -C
  test ! -e .vault/init.json
  curl -fsS -X PUT --json '{"secret_shares":3,"secret_threshold":2}' \
    "$VAULT_ADDR/v1/sys/init" > .vault/init-http.json
  jq -e '{unseal_keys_b64:.keys_base64,root_token}' .vault/init-http.json > .vault/init.json
  rm -- .vault/init-http.json
  for i in 0 1; do
    jq -ec --argjson i "$i" '{key:.unseal_keys_b64[$i]}' .vault/init.json |
      curl -fsS -X PUT --json @- "$VAULT_ADDR/v1/sys/unseal" | jq -c '{sealed,progress}'
  done
)
```

## Saída esperada

Trechos capturados com `make native` no primeiro boot:

```text
Inicializando com Shamir (3 shares, limiar 2).
Shares e token inicial salvos em .vault/init.json (0600).
Share 1/2 de unseal enviada.
Share 2/2 de unseal enviada.
Seal Type               shamir
Initialized             true
Sealed                  false
Total Shares            3
Threshold               2
Version                 2.2.2
Storage Type            raft
```

Após parar e subir só com `infra/scripts/run-native.sh`, antes de `make init`, a saída de `vault status -format=json` mostrou `"initialized":true,"sealed":true`. No dev, `make status` mostrou `Sealed          false` e `Storage Type    inmem`.

## Por que isso importa

Shamir distribui a responsabilidade: uma share sozinha não abre a barreira. Neste laboratório, `.vault/init.json` guarda as três shares e o token root juntos, com permissão `0600` e fora do Git. Não compartilhe nem imprima o arquivo. Em produção, distribua as shares entre responsáveis ou planeje auto-unseal, proteja o listener com TLS e revogue o token root inicial após o bootstrap. Use os logins da demo, não o root, nos próximos passos.

## Recap / Próximo passo

Raft preserva os dados; init prepara o storage uma vez, e unseal libera o acesso a cada reinício. Siga para [03 · Auth methods e tokens](03-auth-methods-e-tokens.md).
