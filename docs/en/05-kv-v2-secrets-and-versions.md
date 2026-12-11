# 05 · KV v2: secrets and versions

## Goal

Read a secret's history, try check-and-set, and distinguish reversible deletion from permanent destruction.

## Data, metadata, and history

The `secret/` mount is KV v2. The CLI inserts the right segment when you use `-mount=secret`; HTTP requests need the explicit path:

| API path | Purpose |
| --- | --- |
| `/v1/secret/data/<path>` | Read or write the versioned payload, such as `{"username":"...","password":"..."}`. |
| `/v1/secret/metadata/<path>` | Read history, list folder keys, or write key metadata without creating a payload version. |

In the demo, each user has `users/<username>/...`; shared space is `shared/...`. Folders are path segments. The frontend writes `type` and `title` in `custom_metadata` in a second request; without `type`, it uses `generic`. Don't put secrets in key names or `custom_metadata`: reads from the data endpoint also include that metadata.

The browser sends `PATCH` with `application/merge-patch+json` to change only the title or type that changed, preserving other fields. The title is validated before writing data (up to 512 UTF-8 bytes). If only metadata fails, **Tentar apenas os metadados novamente** (retry metadata only) does not create an extra version.

The seed creates three GitHub versions for Alice. Read the metadata and retrieve version 1 without printing the password:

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

To list names in a folder, not values, the API uses `LIST` on `metadata/`:

```bash
vault kv list -mount=secret users/alice/personal
curl -fsS -X LIST -H "X-Vault-Token: $VAULT_TOKEN" \
  "$VAULT_ADDR/v1/secret/metadata/users/alice/personal" | jq -c '.data.keys'
```

Trimmed output from the run:

```text
{"current_version":3,"versions":["1","2","3"],"custom_metadata":{"title":"GitHub","type":"login"}}
{"version":1,"custom_metadata":{"title":"GitHub","type":"login"}}
{"version":1,"custom_metadata":{"title":"GitHub","type":"login"}}
["anotacao","cartao","github"]
```

## Check-and-set and custom metadata

Use `kv-lab`, a disposable key. `cas=0` only creates the key if it doesn't exist. `cas=1` only writes if the current version is still 1. This prevents two editors from silently overwriting each other's changes.

```bash
p=users/alice/personal/kv-lab
vault kv put -mount=secret -cas=0 -format=json "$p" content=primeiro | jq -c '.data | {version}'
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" \
  --json '{"options":{"cas":1},"data":{"content":"segundo"}}' "$VAULT_ADDR/v1/secret/data/$p" |
  jq -c '.data | {version}'
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' -H "X-Vault-Token: $VAULT_TOKEN" \
  --json '{"options":{"cas":1},"data":{"content":"conflito"}}' "$VAULT_ADDR/v1/secret/data/$p"
```

The second write could use the CLI command `vault kv put -mount=secret -cas=1 "$p" content=segundo` **instead of** the corresponding POST. Repeating the POST with `cas=1` after version 2 returns `400`.

```text
{"version":1}
{"version":2}
HTTP 400
```

Write the type and title using the CLI **or** the POST below. Both update metadata without incrementing the secret version:

```bash
vault kv metadata put -mount=secret -custom-metadata=type=note -custom-metadata=title='Lab KV' "$p"
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" \
  --json '{"custom_metadata":{"type":"note","title":"Lab KV"}}' "$VAULT_ADDR/v1/secret/metadata/$p"
```

The CLI returned `Success! Data written to: secret/metadata/users/alice/personal/kv-lab`; the POST returned `204` with no body.

## Delete, undelete, and destroy

In the UI, **Excluir segredo** (delete secret) confirms and deletes the displayed version, even if another client has already written a newer one. The UI then reloads the current state.

Soft-delete version 1, verify that reading it returns `404`, then recover the same version. Finally, destroy version 1 and check the history. **Don't use the GitHub path in this section.**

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

| Operation | CLI | HTTP equivalent |
| --- | --- | --- |
| Delete current version | `vault kv delete -mount=secret "$p"` | `DELETE /v1/secret/data/<path>` |
| Delete specific versions | `vault kv delete -mount=secret -versions=1 "$p"` | `POST /v1/secret/delete/<path>`, `{"versions":[1]}` |
| Recover deleted versions | `vault kv undelete -mount=secret -versions=1 "$p"` | `POST /v1/secret/undelete/<path>`, same body |
| Destroy versions | `vault kv destroy -mount=secret -versions=1 "$p"` | `PUT /v1/secret/destroy/<path>`, same body |

Trimmed output from an actual run:

```text
Success! Data deleted (if it existed) at: secret/data/users/alice/personal/kv-lab
HTTP 404
{"content":"primeiro","version":1}
Success! Data written to: secret/destroy/users/alice/personal/kv-lab
{"current_version":2,"destroyed_v1":true,"custom_metadata":{"title":"Lab KV","type":"note"}}
```

`undelete` recovers a soft-deleted version. It doesn't recover destroyed versions or change which version is latest. To make an old value current without erasing history, read the old version and write its contents as a new version.

Remove the entire **lab key**, including history and metadata (`DELETE /v1/secret/metadata/<path>`):

```bash
vault kv metadata delete -mount=secret "$p"
vault token revoke -self
unset VAULT_TOKEN
```

## Recovering an incomplete seed

If `make seed` reports an incomplete fixture (missing versions or `type`/`title`), it does not repair or overwrite the existing key. If you have edits you want to keep, preserve them and use a separate disposable lab for the exercise. **Only for a disposable fixture with no edits to preserve**, sign in as the owner or admin, run `vault kv metadata delete -mount=secret <path>` using the reported path (without the `secret/` prefix), then run `make seed` again from the root. This deletes the entire history of that key. In dev mode, you can instead run `make dev-stop` and `make dev` to discard and recreate the in-memory lab.

## Why it matters

History and CAS solve different problems: history lets you retrieve old values that are still available, while CAS detects conflicts before writing. Use `delete` for reversibility and `destroy` only when losing the version is intentional.

## Recap / Next step

KV stores secrets and versions. In [06 · Transit](06-transit.md), Vault encrypts data that the application stores itself.
