# 09 · Going to production

[Português](../09-indo-para-producao.md)

## Goal

Turn the lab's shortcuts into a staging checklist. `vault server -dev` initializes and unseals itself, uses in-memory storage, and in this demo exposes a known root token. The demo's Raft mode persists data, but it runs one node, uses plain HTTP, and keeps the shares alongside the root token in `.vault/init.json`. **Neither mode is a production configuration.** Do not run `make bootstrap` or `make seed` in production.

The commands below assume a dedicated staging environment, `vault` 2.2.2, `curl`, and `jq`. Use separate shells for the indicated identities and disable shell tracing. Captured output is from a single-node Raft staging instance with TLS; KMS, failover, and upgrades need rehearsals in the target environment.

## TLS and a backend for the frontend (BFF)

Never expose Vault directly to browsers, including through a generic `/v1/` proxy. Serve the BFF over HTTPS and keep Vault on a private network accessible only to authorized services and operators. The BFF validates the session (an `HttpOnly`, `Secure` cookie with an appropriate `SameSite` setting and CSRF protection for writes) and checks authorization per operation. It chooses paths server-side and uses its own narrowly scoped identity. Never return Vault tokens to the browser or log credentials or sensitive payloads. Return only what the UI needs; use secrets on the server rather than returning them whenever possible.

```mermaid
sequenceDiagram
    participant U as Browser
    participant B as BFF
    participant V as Private Vault
    U->>B: HTTPS: requests an operation with a session cookie
    B->>B: Validates session and resource authorization
    B->>V: HTTPS: allowed operation using service identity
    V-->>B: Result authorized by Vault policy
    B-->>U: Only necessary data, no Vault token
```

Enable TLS on the Vault listener (`tls_cert_file`, `tls_key_file`; do not set `tls_disable = true`). Verify the CA and server name. If there is a load balancer, protect its connection to Vault too; keep cluster traffic on the private network with cluster TLS. To check a staging endpoint, replace the address and CA path:

```bash
export VAULT_ADDR=https://vault.staging.example:8200
export VAULT_CACERT=/path/to/ca.pem
curl -fsS --cacert "$VAULT_CACERT" "$VAULT_ADDR/v1/sys/health" |
  jq -c '{initialized,sealed,standby}'
```

Captured output for the active node: `{"initialized":true,"sealed":false,"standby":false}`. A certificate verification error should fail the check: don't use `-k` or `VAULT_SKIP_VERIFY`.

**Why it matters:** the demo proxy handles HTTP origin; a BFF changes the authorization boundary and keeps the Vault identity out of JavaScript.

## Auto-unseal and high-availability Raft

Before initializing, configure a managed `seal`, such as [`awskms`](https://developer.hashicorp.com/vault/docs/configuration/seal/awskms) with workload IAM and a dedicated key, or [`transit`](https://developer.hashicorp.com/vault/docs/configuration/seal/transit) on a **separate**, independent cluster with a dedicated key and narrowly scoped credentials. A cluster must not depend on itself to unseal. Distribute recovery shares among custodians; these shares do not replace the KMS for unsealing. Protect key availability, prevent accidental deletion, and follow the seal migration procedure when changing an existing cluster.

Use 3 or 5 Raft voters in separate failure domains, persistent disks, and unique `node_id` values and cluster addresses. Initialize only the first node. Configure `retry_join` with TLS verification or, in staging, point the CLI to the new node and run `vault operator raft join https://vault-1.staging.example:8200` (trust the leader's CA, with `-leader-ca-cert` if needed). With Shamir, submit the original shares to the new node after it joins. With auto-unseal, verify the node restarts without intervention. Use an authorized operator token to check the cluster:

```bash
vault status -format=json | jq -c '{sealed,storage_type,ha_enabled}'
vault operator raft list-peers
```

Captured output: `{"sealed":false,"storage_type":"raft","ha_enabled":true}`. The staging lab showed only `staging-1`, `leader`, and `true` for `Voter`. A healthy 3-node cluster should show 3 voters, 1 leader, and 2 followers. Test losing one node and verify election, reads, and writes.

**Why it matters:** `ha_enabled` does not prove redundancy. Raft needs a majority (2 of 3 or 3 of 5); auto-unseal does not fix loss of quorum or a seal provider outage.

## Policies, TTLs, and response wrapping

Separate identities for humans (for example, OIDC) from service identities (for example, Kubernetes, cloud identity, or AppRole). Grant just the capabilities needed on exact paths; don't give services root or the demo `admin` policy. Test both allowed and denied cases with `vault token capabilities`. Set TTL and maximum TTL to suit the operation, and renew only while the identity remains authorized.

This staging example assumes an enabled `approle` auth method and a least-privilege `backend` policy. An operator configures short-lived credentials. The authorized issuer sends the service **only** the single-use wrapping token over a protected channel (the `role_id` is delivered separately):

```bash
vault write auth/approle/role/backend-demo token_policies=backend \
  token_ttl=15m token_max_ttl=1h secret_id_ttl=10m secret_id_num_uses=1
wrap_token=$(vault write -wrap-ttl=2m -format=json -force \
  auth/approle/role/backend-demo/secret-id | jq -er '.wrap_info.token')
```

On the service side, with `wrap_token` and `role_id` received, use a private temporary directory. Verify the creation path **before** unwrapping. The login response contains the service token; the filter prints only non-sensitive fields for this staging check (in production, consume the token in the service, for example through Vault Agent).

```bash
(
  set -euo pipefail
  umask 077
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT
  VAULT_TOKEN="$wrap_token" vault write -format=json -force sys/wrapping/lookup |
    jq -e '.data | select(.creation_path == "auth/approle/role/backend-demo/secret-id") | {creation_path,creation_ttl}'
  VAULT_TOKEN="$wrap_token" vault unwrap -format=json | jq -er '.data.secret_id' > "$tmp/secret-id"
  vault write -format=json auth/approle/login role_id="$role_id" secret_id=@"$tmp/secret-id" |
    jq -c '.auth | {lease_duration,renewable,policies}'
)
```

Captured output: a `creation_ttl` of `120` seconds for the wrapping token and `{"lease_duration":900,"renewable":true,"policies":["backend","default"]}` at login. If the token is already used, expired, or reports the wrong path, stop and investigate before reissuing.

**Why it matters:** intermediaries do not see the `secret_id`. The wrapping token is still a credential, and its TTL is independent of both the SecretID and service token TTLs.

## Audit devices

Enable at least two devices with independent destinations. For this staging example, prepare directories and permissions for the Vault process on **every** node before enabling the devices. In production, use independent storage for each destination, rotate logs, and restrict access to your log pipeline. Do not enable `log_raw`.

```bash
vault audit enable -path=primary file file_path=/var/log/vault-audit/requests.jsonl
vault audit enable -path=secondary file file_path=/mnt/audit-secondary/requests.jsonl
vault audit list
```

Captured output using local staging paths: `primary/` and `secondary/`, both `file`. Make a test authenticated request and check both devices for the corresponding records; don't send logs with sensitive data to public services.

**Why it matters:** if none of the enabled audit devices can write, Vault refuses requests it has to audit. Monitor each destination, not just the Vault process.

## Revoke root and generate it in an emergency

Before revoking the initial root token, test an independent administrative login and rehearse the emergency procedure. On Vault 2.2.2, `generate-root` requires authentication **by default**. Reserve the policy below for named emergency operators who authenticate independently and receive short-lived tokens, with controls such as MFA, approval, and audit. Do not grant this policy to services or enable anonymous access as a normal configuration.

```hcl
path "sys/generate-root/attempt" {
  capabilities = ["read", "update", "delete"]
}
path "sys/generate-root/update" {
  capabilities = ["update"]
}
```

In the bootstrap shell, confirm you're using the initial token, revoke it, and remove stored copies. Don't make the only administrative credential a child of this token: revocation can also revoke descendants and their leases.

```bash
vault token lookup -format=json | jq -e '.data.policies | index("root") != null'
vault token revoke -self
unset VAULT_TOKEN
```

For an emergency, authenticated operators coordinate a quorum in private sessions (no screen or output recording). The coordinator keeps the OTP, shares only the nonce with custodians, and decodes the resulting token. Each operator submits their own share at the hidden prompt: an unseal share with Shamir or a recovery share with auto-unseal.

```bash
vault operator generate-root -init
vault operator generate-root -status
vault operator generate-root -nonce="$nonce"
```

The final submission returns an **encoded** token. The coordinator captures it privately and uses the original OTP to decode it. This example does not print the root token; perform only the approved operation with it (don't write it to the token helper), then revoke it immediately:

```bash
root_token=$(printf '%s' "$encoded_token" | vault operator generate-root -decode=- -otp="$otp")
VAULT_TOKEN="$root_token" vault token revoke -self
unset root_token encoded_token otp nonce
```

Captured and filtered staging JSON output using Shamir: `{"progress":2,"required":2,"complete":true}`. After revocation: `Success! Revoked token (if it existed)`. If you need to cancel before reaching quorum, run `vault operator generate-root -cancel` with the authorized identity.

**Why it matters:** root bypasses ACLs and can last indefinitely. A rehearsed playbook replaces a standing credential with a controlled, auditable, short-lived operation.

## Backups, monitoring, and upgrades

Take regular snapshots with a dedicated identity authorized on `sys/storage/raft/snapshot`. Write to a protected directory and move an encrypted copy to separate, access-controlled storage. Also protect the configuration, recovery shares, and KMS access required for recovery. A snapshot is no substitute for those.

```bash
(umask 077; vault operator raft snapshot save raft.snap)
vault operator raft snapshot inspect raft.snap
vault operator raft autopilot state
```

`inspect` showed `ID bolt-snapshot` and `Version 1` in staging. A backup only counts when the restore has been tested: rehearse `vault operator raft snapshot restore raft.snap` **only in an isolated environment** with the correct seal material. The command can return before Vault is ready; verify logs, health, logins, and sample reads before allowing traffic.

Monitor `/v1/sys/health` with awareness of active, standby, sealed, and uninitialized states; standby does not mean the process is broken. Collect metrics with authentication and alert on lost quorum, leader changes, latency, error rates, disk usage, audit failures, certificate expiry, and missed snapshots.

For upgrades, consult the [version instructions and release notes](https://developer.hashicorp.com/vault/docs/upgrade), validate in staging with a backup and recovery plan, and schedule a maintenance window. If the upgrade path supports a rolling upgrade, upgrade one standby at a time and wait until it is healthy; coordinate step-down and upgrade the former active node last. Expect the right versions and peers, an elected leader, and successful sample operations afterward. Do not assume reverting the binary is a safe rollback.

**Why it matters:** HA tolerates node failures, not accidental deletions, bad configuration, or lost keys. Tested backups and operational signals make recovery possible.

## Recap / Next step

Use a BFF and TLS, least-privilege access, auditing, quorum, and rehearsed recovery. Return to the [workshop walkthrough](../../README.en.md#workshop-walkthrough-40-min) or read the [Vault hardening guide](https://developer.hashicorp.com/vault/docs/concepts/production-hardening).
