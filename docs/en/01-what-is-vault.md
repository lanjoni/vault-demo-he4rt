# 01 · What is Vault?

## Goal

Understand why keeping a password in a secrets manager is different from putting it in code, a shared `.env` file, or a CI log.

## Concepts

Imagine a team rotating the staging database password. If it was copied all over the place, it's hard to tell who still uses the old password, who read it, and which access to revoke. With Vault, applications and people authenticate, receive a token, and request access through an API that enforces policies. Vault can also issue temporary credentials and provide cryptographic services.

| Concept | What it means in this lab |
| --- | --- |
| Storage backend | Where Vault persists its state. We use single-node integrated Raft storage, which is not fault-tolerant. |
| Cryptographic barrier | The layer that encrypts what Vault writes to storage. Having the Raft volume is not enough to read the values in plaintext. |
| Seal / unseal | When sealed, Vault cannot open the barrier. Unsealing restores access to the key needed to open it. It does not authenticate a user. |
| Auth method | How a caller proves their identity: `userpass` for people and `approle` for machines in this lab. |
| Token | A bearer credential issued after login. Anyone who obtains it can exercise its permissions until it expires or is revoked. |
| Policy | Rules that grant capabilities (read, list, write, and so on) on API paths. |
| Secrets engine | A module mounted on a path prefix: `secret/` stores versioned values and `transit/` encrypts data without storing the submitted plaintext. |
| Lease | A time-limited grant for a dynamic secret, such as temporary database credentials. Tokens also have TTLs; static KV versions aren't dynamic secret leases. |
| Audit | Audit devices record requests and responses for investigation; sensitive fields are typically protected with HMAC. No audit device is enabled in the demo. |

## Commands

After starting the lab in [step 02](02-running-and-unsealing.md), verify that the API is ready. Neither command needs a token:

```bash
export VAULT_ADDR=http://127.0.0.1:8200
vault status -format=json | jq -c '{initialized,sealed,storage_type}'
curl -fsS "$VAULT_ADDR/v1/sys/health" | jq -c '{initialized,sealed,version}'
```

## Expected output

Captured on native Vault with Raft, first via CLI and then via HTTP:

```text
{"initialized":true,"sealed":false,"storage_type":"raft"}
{"initialized":true,"sealed":false,"version":"2.2.2"}
```

## Why it matters

A central control point makes it easier to limit access and rotate credentials, but Vault cannot prevent applications from leaking the secrets they receive. Keep secrets out of logs. The demo has public credentials, local storage, and no TLS; don't put real data in it.

## Recap / Next step

Storage holds encrypted state, unsealing opens the barrier, and tokens with policies govern each operation. Continue to [02 · Running and unsealing](02-running-and-unsealing.md).
