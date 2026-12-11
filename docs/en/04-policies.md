# 04 · Policies

## Goal

Predict which requests a token can make and reproduce a `403` denial without using the root token.

## Capabilities and paths

An ACL policy applies capabilities to **API paths**, without the `/v1/` prefix. In general, `read` allows `GET`, `list` allows `LIST`, `create` and `update` cover writes, `patch` allows partial updates on supported endpoints, and `delete` allows `DELETE`. The endpoint determines the actual capability: in KV v2, for example, destroying a version is a write to `secret/destroy/...` and requires `update`, not `delete`.

- Without a rule granting the capability, access is denied. A rule with `deny` takes precedence on the path it applies to.
- A trailing `*` matches a prefix: `secret/data/shared/*` includes secrets nested under `shared/`. A `+` matches one whole path segment.
- Listing a folder requires `list` on the listing path; it doesn't grant reads of the values, and returned names are not filtered by read permissions.

## Templated policy and Identity

Bootstrap creates an entity for each user and an alias with the same name, tied to the `userpass/` mount accessor. When Alice logs in, her token references the entity named `alice`. Vault expands the [`user.hcl`](../../infra/vault/policies/user.hcl) template for that token:

```hcl
path "secret/data/users/{{identity.entity.name}}/*" {
  capabilities = ["create", "read", "update", "delete", "list"]
}
```

The same `user` policy authorizes Bob under `users/bob/` without granting access to `users/alice/`. It treats `secret/metadata/` separately, including permission to list the root of the personal folder.

## Test as Alice and viewer

The last CLI command should fail. Use the disposable `acl-demo` key, not a real secret:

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

`vault token capabilities` looks up permissions on the actual data path. Call the same API and confirm the `403` when writing to Bob's path over HTTP:

```bash
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json "{\"path\":\"secret/data/$mine\"}" \
  "$VAULT_ADDR/v1/sys/capabilities-self" | jq -c '.capabilities'
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' -H "X-Vault-Token: $VAULT_TOKEN" \
  --json '{"data":{"content":"teste"}}' "$VAULT_ADDR/v1/secret/data/$theirs"
```

Expected output, trimmed from a lab run:

```text
create, delete, list, read, update
deny
teste
Code: 403. Errors:
    * permission denied
["create","delete","list","read","update"]
HTTP 403
```

Remove the test key and switch tokens. The `viewer` receives `readonly` and `default`: shared reads work, but writes are denied.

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

## Inspect as admin

The `admin` login manages the lab's KV and Transit paths and userpass users, and can inspect policies, mounts, and Identity. It isn't root and can't reconfigure mounts or change policies. Inspect the entity Alice's token referenced:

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

Selected output from the run:

```text
{"name":"alice","aliases":[{"name":"alice","mount_type":"userpass"}]}
{"name":"alice"}
admin
backend
readonly
user
```

## Why it matters

A successful login doesn't authorize every request. Combining identity with narrowly scoped paths avoids nearly identical policies for each person and makes denials reproducible from either the CLI or the API.

## Recap / Next step

The entity resolves the template; capabilities govern the exact path. Continue to [05 · KV v2: secrets and versions](05-kv-v2-secrets-and-versions.md) to explore the difference between `data` and `metadata`.
