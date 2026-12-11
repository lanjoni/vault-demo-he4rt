# 03 · Auth methods e tokens

## Objetivo

Usar `userpass` como pessoa, inspecionar e revogar um token, e autenticar uma máquina com AppRole. Comece com o [laboratório inicializado e populado](02-subindo-e-deslacrando.md).

## Userpass: login de pessoas

| Usuário | Senha pública da demo | Policy |
| --- | --- | --- |
| `admin` | `admin-he4rt` | `admin` |
| `alice` | `alice-he4rt` | `user` |
| `bob` | `bob-he4rt` | `user` |
| `viewer` | `viewer-he4rt` | `readonly` |

Pela CLI, `-no-store` evita gravar o token no helper local e `-token-only` deixa a saída pronta para atribuição. Não use `echo` para mostrar o token.

```bash
export VAULT_ADDR=http://127.0.0.1:8200
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=alice password=alice-he4rt)
export VAULT_TOKEN
```

Alternativa HTTP (se escolher esta, não precisa rodar o login acima; defina antes `VAULT_ADDR`):

```bash
auth=$(curl -fsS --json '{"password":"alice-he4rt"}' "$VAULT_ADDR/v1/auth/userpass/login/alice")
jq -c '.auth | {client_token:"hvs.XXXX",policies,lease_duration,renewable}' <<<"$auth"
VAULT_TOKEN=$(jq -er '.auth.client_token' <<<"$auth")
export VAULT_TOKEN
unset auth
```

## Inspecionar, renovar e revogar

Os tokens de userpass têm TTL inicial de 1 hora e TTL máximo de 8 horas. Renovar pede um novo TTL a contar de agora, sujeito aos limites do Vault; não acrescenta o incremento ao TTL que sobrou. Aqui, o pedido de 30 minutos encurta o TTL de um token recém-emitido.

```bash
vault token lookup -format=json | jq -c '.data | {display_name,creation_ttl,renewable,policies}'
vault token renew -increment=30m -format=json | jq -c '.auth | {lease_duration,renewable}'
```

Os mesmos endpoints via HTTP:

```bash
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" "$VAULT_ADDR/v1/auth/token/lookup-self" |
  jq -c '.data | {display_name,creation_ttl,renewable,policies}'
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json '{"increment":"30m"}' \
  "$VAULT_ADDR/v1/auth/token/renew-self" | jq -c '.auth | {lease_duration,renewable}'
```

Revogue o token atual com `vault token revoke -self` **ou** pelo HTTP:

```bash
curl -fsS -X POST -H "X-Vault-Token: $VAULT_TOKEN" \
  "$VAULT_ADDR/v1/auth/token/revoke-self"
```

A revogação HTTP bem-sucedida retorna `204`. Confirme que o mesmo token não funciona mais e retire-o do seu ambiente:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' -H "X-Vault-Token: $VAULT_TOKEN" \
  "$VAULT_ADDR/v1/auth/token/lookup-self"
unset VAULT_TOKEN
```

Saída real condensada: login HTTP (token redigido), lookup, renovação e tentativa de lookup após revogação.

```text
{"client_token":"hvs.XXXX","policies":["default","user"],"lease_duration":3600,"renewable":true}
{"display_name":"userpass-alice","creation_ttl":3600,"renewable":true,"policies":["default","user"]}
{"lease_duration":1800,"renewable":true}
403
```

## AppRole: login de máquina

O `role_id` identifica a role; o `secret_id` é a credencial que prova que o cliente pode usá-la. O bootstrap configurou `backend-demo` com policy `backend`. Emita um SecretID descartável de operador, válido por 10 minutos e para um único login:

```bash
infra/scripts/bootstrap.sh --approle-credentials
```

Esse comando de bootstrap usa o root internamente e grava `.vault/approle.json` com permissão `0600`. No modo dev, rode-o com o prefixo `VAULT_DEMO_ROOT_TOKEN=root`. Em produção, uma aplicação recebe as credenciais por um canal seguro; não recebe o token de bootstrap.

```bash
auth=$(vault write -format=json auth/approle/login - < .vault/approle.json)
jq -c '.auth | {client_token:"hvs.XXXX",policies,lease_duration}' <<<"$auth"
VAULT_TOKEN=$(jq -er '.auth.client_token' <<<"$auth")
export VAULT_TOKEN
unset auth
rm -- .vault/approle.json
vault kv get -mount=secret -format=json shared/team/wifi | jq -c '.data.metadata.custom_metadata'
```

Para executar o equivalente HTTP, **gere novas credenciais** e troque apenas a primeira linha (`auth=...`) por:

```bash
auth=$(curl -fsS --json @.vault/approle.json "$VAULT_ADDR/v1/auth/approle/login")
```

Com o token exportado, a leitura compartilhada também pode ser feita pela API:

```bash
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" "$VAULT_ADDR/v1/secret/data/shared/team/wifi" |
  jq -c '.data.metadata.custom_metadata'
```

Saída real condensada (token redigido):

```text
Credenciais AppRole salvas em .vault/approle.json (0600, um login em até 10 min).
{"client_token":"hvs.XXXX","policies":["backend","default"],"lease_duration":3600}
{"title":"Wi-Fi da equipe","type":"note"}
```

Ao terminar, revogue o token de AppRole com `vault token revoke -self` e rode `unset VAULT_TOKEN`.

## Por que isso importa

Autenticação responde **quem está pedindo**; policies respondem **o que esse token pode fazer**. Tokens com vida curta e acesso mínimo reduzem o impacto de um vazamento. As senhas e as permissões deste laboratório não são um modelo de implantação em produção.

## Recap / Próximo passo

`userpass` e AppRole emitem tokens usados no cabeçalho `X-Vault-Token`. Siga para [04 · Policies](04-policies.md) e veja por que o token da Alice não permite escrever no caminho do Bob.
