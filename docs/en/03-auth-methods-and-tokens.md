# 03 · Auth methods and tokens

## Goal

Log in as a person with `userpass`, inspect and revoke a token, and authenticate a machine with AppRole. Start with the [initialized and seeded lab](02-running-and-unsealing.md).

## Userpass: human login

| User | Public demo password | Policy |
| --- | --- | --- |
| `admin` | `admin-he4rt` | `admin` |
| `alice` | `alice-he4rt` | `user` |
| `bob` | `bob-he4rt` | `user` |
| `viewer` | `viewer-he4rt` | `readonly` |

In the CLI, `-no-store` keeps the token out of the local token helper and `-token-only` makes the output suitable for assignment. Don't `echo` the token.

```bash
export VAULT_ADDR=http://127.0.0.1:8200
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=alice password=alice-he4rt)
export VAULT_TOKEN
```

HTTP alternative (skip the CLI login above if you choose this; set `VAULT_ADDR` first):

```bash
auth=$(curl -fsS --json '{"password":"alice-he4rt"}' "$VAULT_ADDR/v1/auth/userpass/login/alice")
jq -c '.auth | {client_token:"hvs.XXXX",policies,lease_duration,renewable}' <<<"$auth"
VAULT_TOKEN=$(jq -er '.auth.client_token' <<<"$auth")
export VAULT_TOKEN
unset auth
```

## Inspect, renew, and revoke

Userpass tokens have a one-hour initial TTL and an eight-hour maximum TTL. A renewal asks for a new TTL starting now, subject to Vault's limits; it doesn't add the increment to the remaining TTL. Here, requesting 30 minutes shortens the TTL of a freshly issued token.

```bash
vault token lookup -format=json | jq -c '.data | {display_name,creation_ttl,renewable,policies}'
vault token renew -increment=30m -format=json | jq -c '.auth | {lease_duration,renewable}'
```

The same endpoints over HTTP:

```bash
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" "$VAULT_ADDR/v1/auth/token/lookup-self" |
  jq -c '.data | {display_name,creation_ttl,renewable,policies}'
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json '{"increment":"30m"}' \
  "$VAULT_ADDR/v1/auth/token/renew-self" | jq -c '.auth | {lease_duration,renewable}'
```

Revoke the current token with `vault token revoke -self` **or** over HTTP:

```bash
curl -fsS -X POST -H "X-Vault-Token: $VAULT_TOKEN" \
  "$VAULT_ADDR/v1/auth/token/revoke-self"
```

Successful HTTP revocation returns `204`. Verify that the same token no longer works, then remove it from your environment:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' -H "X-Vault-Token: $VAULT_TOKEN" \
  "$VAULT_ADDR/v1/auth/token/lookup-self"
unset VAULT_TOKEN
```

Trimmed output from an actual run: HTTP login (token redacted), lookup, renewal, and lookup after revocation.

```text
{"client_token":"hvs.XXXX","policies":["default","user"],"lease_duration":3600,"renewable":true}
{"display_name":"userpass-alice","creation_ttl":3600,"renewable":true,"policies":["default","user"]}
{"lease_duration":1800,"renewable":true}
403
```

## AppRole: machine login

A `role_id` identifies the role; a `secret_id` proves that the client may use it. Bootstrap configured `backend-demo` with the `backend` policy. Issue an operator-provisioned SecretID that is valid for ten minutes and one login:

```bash
infra/scripts/bootstrap.sh --approle-credentials
```

This bootstrap command uses the root token internally and writes `.vault/approle.json` with mode `0600`. In dev mode, prefix the command with `VAULT_DEMO_ROOT_TOKEN=root`. In production, deliver credentials to applications via a secure channel; don't give applications the bootstrap token.

```bash
auth=$(vault write -format=json auth/approle/login - < .vault/approle.json)
jq -c '.auth | {client_token:"hvs.XXXX",policies,lease_duration}' <<<"$auth"
VAULT_TOKEN=$(jq -er '.auth.client_token' <<<"$auth")
export VAULT_TOKEN
unset auth
rm -- .vault/approle.json
vault kv get -mount=secret -format=json shared/team/wifi | jq -c '.data.metadata.custom_metadata'
```

To use the HTTP equivalent, **issue fresh credentials** and replace only the first line (`auth=...`) with:

```bash
auth=$(curl -fsS --json @.vault/approle.json "$VAULT_ADDR/v1/auth/approle/login")
```

With the token exported, you can also read the shared secret via the API:

```bash
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" "$VAULT_ADDR/v1/secret/data/shared/team/wifi" |
  jq -c '.data.metadata.custom_metadata'
```

Trimmed output from an actual run (token redacted):

```text
Credenciais AppRole salvas em .vault/approle.json (0600, um login em até 10 min).
{"client_token":"hvs.XXXX","policies":["backend","default"],"lease_duration":3600}
{"title":"Wi-Fi da equipe","type":"note"}
```

When done, revoke your AppRole token with `vault token revoke -self` and run `unset VAULT_TOKEN`.

## Why it matters

Authentication answers **who is asking**; policies answer **what the token can do**. Short-lived tokens with minimal access limit the impact of a leak. The passwords and permissions in this lab are not a production deployment template.

## Recap / Next step

`userpass` and AppRole issue tokens sent in the `X-Vault-Token` header. Continue to [04 · Policies](04-policies.md) to see why Alice's token can't write to Bob's path.
