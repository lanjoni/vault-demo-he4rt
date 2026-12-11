# 06 · Transit

## Goal

Encrypt and decrypt data with the `he4rt-demo` key without receiving the key material, then migrate ciphertext to a new version with rewrap.

## Encrypt and decrypt as Alice

Transit provides encryption as a service. Bootstrap creates `he4rt-demo` as `aes256-gcm96`. The application submits Base64-encoded content, receives ciphertext, and stores it wherever it needs to. Base64 represents bytes as text; it is **not** encryption. When decrypting, Vault returns Base64-encoded plaintext and the application decodes it.

```bash
export VAULT_ADDR=http://127.0.0.1:8200
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=alice password=alice-he4rt)
export VAULT_TOKEN
plaintext=$(printf %s he4rt | base64)
ciphertext=$(vault write -field=ciphertext transit/encrypt/he4rt-demo "plaintext=$plaintext")
printf '%s:XXXX\n' "${ciphertext%:*}"
vault write -field=plaintext transit/decrypt/he4rt-demo "ciphertext=$ciphertext" | base64 -d
printf '\n'
```

HTTP equivalent for encrypt/decrypt (this produces another valid ciphertext for the same plaintext):

```bash
http_ciphertext=$(curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json "{\"plaintext\":\"$plaintext\"}" \
  "$VAULT_ADDR/v1/transit/encrypt/he4rt-demo" | jq -er '.data.ciphertext')
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json "{\"ciphertext\":\"$http_ciphertext\"}" \
  "$VAULT_ADDR/v1/transit/decrypt/he4rt-demo" | jq -er '.data.plaintext' | base64 -d
printf '\n'
```

Captured with the first key version, with ciphertext redacted and repeated output omitted:

```text
vault:v1:XXXX
he4rt
```

## Rotate and rewrap as admin

The admin can read and rotate only `he4rt-demo` and use encrypt, decrypt, and rewrap on that key. It cannot change key settings or access key export or backup APIs.

Alice can call `encrypt` and `decrypt`, but rotating the key with her token returns `403`. Switch to the demo admin. Each rotation creates a key version; new encryptions use the latest version. Rewrap accepts old ciphertext and returns ciphertext encrypted with the current version, **without returning plaintext to the client requesting the rewrap**.

```bash
vault token revoke -self
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=admin password=admin-he4rt)
export VAULT_TOKEN
vault write -force transit/keys/he4rt-demo/rotate
rewrapped=$(vault write -field=ciphertext transit/rewrap/he4rt-demo "ciphertext=$ciphertext")
printf '%s:XXXX\n' "${rewrapped%:*}"
```

To rotate over HTTP, use the POST below **instead of** `vault write -force .../rotate`, not in addition to it:

```bash
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json '{}' \
  "$VAULT_ADDR/v1/transit/keys/he4rt-demo/rotate" | jq '.data.latest_version'
```

HTTP equivalent for rewrap, without another rotation:

```bash
rewrapped=$(curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json "{\"ciphertext\":\"$ciphertext\"}" \
  "$VAULT_ADDR/v1/transit/rewrap/he4rt-demo" | jq -er '.data.ciphertext')
printf '%s:XXXX\n' "${rewrapped%:*}"
```

Switch back to Alice to confirm that the new ciphertext still represents the same data:

```bash
vault token revoke -self
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=alice password=alice-he4rt)
export VAULT_TOKEN
vault write -field=plaintext transit/decrypt/he4rt-demo "ciphertext=$rewrapped" | base64 -d
printf '\n'
vault token revoke -self
unset VAULT_TOKEN plaintext ciphertext http_ciphertext rewrapped
```

Selected output from the run, with ciphertext redacted. The version numbers differ if the key has already been rotated:

```text
latest_version            2
vault:v2:XXXX
he4rt
```

## Why it matters

Encryption and decryption clients never receive the bytes of the non-exportable `he4rt-demo` key. This separates key administration from key usage. Rotation doesn't automatically migrate ciphertext stored by an application or immediately invalidate older versions. Plan the rewrap and verify the migration before restricting decryption for old versions. Ciphertext can go in the application's database; still protect tokens and plaintext and use TLS outside the demo.

## Recap / Next step

KV v2 stores data; Transit provides cryptographic operations. Continue with the steps maintained by other contributors:

- [07 · How the frontend talks to Vault](07-how-the-frontend-talks-to-vault.md)
- [08 · Adding a new secret type](08-adding-a-new-secret-type.md)
- [09 · Going to production](09-going-to-production.md)
