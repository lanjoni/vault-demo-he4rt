# 02 · Running and unsealing

## Goal

Start Vault 2.2.2, initialize Raft storage once, and unseal Vault using two Shamir shares.

## Docker Compose: main workflow

From the clone's root, use Docker with the Compose plugin, Bash, Make, `jq`, and `curl`. `make init` uses `curl` to send shares through standard input instead of command-line arguments. The HTTP examples use `curl` 7.82+ (with `--json`):

```bash
export VAULT_ADDR=http://127.0.0.1:8200
make up          # starts Vault and builds the frontend for Nginx
make init        # initializes if needed and unseals if sealed
make bootstrap   # configures engines, auth, and policies
make seed        # creates fake secrets and versions
make status
```

`make demo` runs the first four targets in order. The app is at <http://127.0.0.1:8080>; Nginx forwards `/v1/` to Vault on the Compose network. The CLI connects directly to `127.0.0.1:8200`. To run just Vault, use `docker compose up -d vault` instead of `make up`. The health check only passes after unsealing, so don't wait for it before running `make init`.

If the Vault CLI is not on the host, the scripts use the container's CLI. You can also run `docker compose exec vault vault status` or define this function to run the examples in later steps in the same shell:

```bash
vault() { docker compose exec -T -e VAULT_ADDR -e VAULT_TOKEN vault vault "$@"; }
```

`make down` stops the services and keeps the Raft volume. After the next `make up`, run `make init` to unseal again. To delete local demo state **and** the demo volume, use `make clean CONFIRM=1`; it also removes credentials in `.vault/`.

## Native and dev modes

Both use the same local port as Compose: only run one mode at a time. Native Raft and Compose Raft use separate storage. Before switching between them, stop the current server and move `.vault/init.json` to a private location labeled for the storage that produced it. Restore the matching file when returning to an initialized store.

- **Native (without Docker):** with `vault` 2.2.2 on your PATH, run `make native`. The script keeps Raft state in `.vault-data/` and logs at `.vault/vault.log`. Stop it with `make native-stop`. Storage persists on restart, but Vault starts sealed until `make native` unseals it.
- **Disposable dev:** run `make dev`. The script starts `vault server -dev` locally or in Docker, runs bootstrap and seed, and does not use the Raft shares. Vault is automatically initialized and unsealed, stores everything in memory, and literally uses `root` as the root token. `make dev-stop` discards the data. **Never use this mode in production.**
  With no host CLI in this mode, replace the earlier function with `vault() { docker exec -i -e VAULT_ADDR -e VAULT_TOKEN he4rt-vault-dev vault "$@"; }`.
- **Frontend without Compose:** while local Vault is running, run `(cd frontend && npm ci)` and `make web-dev`. Open the URL printed by Vite; its dev proxy also uses `/v1`.

## Init and unseal via CLI and API

`make init` waits for the listener, initializes storage once, and submits two distinct shares. To inspect state manually:

```bash
vault status
curl -sS "$VAULT_ADDR/v1/sys/seal-status" | jq '{initialized,sealed,t,n,progress}'
curl -sS -o /dev/null -w '%{http_code}\n' "$VAULT_ADDR/v1/sys/health"
```

| CLI (manual) | HTTP equivalent (JSON body) |
| --- | --- |
| `vault operator init -key-shares=3 -key-threshold=2` | `PUT /v1/sys/init` with `{"secret_shares":3,"secret_threshold":2}` |
| `vault operator unseal` (once per share, with a hidden prompt) | `PUT /v1/sys/unseal` with `{"key":"<base64-share>"}` |

Enter the share only at the hidden prompt, never as an argument. In Compose without a host CLI, use `docker compose exec vault vault operator unseal` to keep the terminal interactive.

Don't run init manually after the script. The health API returns 501 for uninitialized, 503 for initialized but sealed, and 200 for active. The `vault status` CLI exits with code 2 when sealed. The frontend doesn't initialize Vault or receive the shares.

For reference, this is the `curl` workflow. Use it **instead of** `make init` on a new, uninitialized Vault only. The init response goes to a private file, not the terminal; the conversion preserves the fields the scripts need. The same subshell submits the two shares only if initialization and conversion succeed.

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

## Expected output

Trimmed output from the first `make native` run:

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

After stopping Vault and starting only `infra/scripts/run-native.sh`, before `make init`, `vault status -format=json` showed `"initialized":true,"sealed":true`. In dev, `make status` showed `Sealed          false` and `Storage Type    inmem`.

## Why it matters

Shamir splits responsibility: one share alone cannot open the barrier. In this lab, `.vault/init.json` holds all three shares and the root token together, with mode `0600`, outside Git. Don't share or print it. In production, distribute the shares among operators or plan for auto-unseal, protect the listener with TLS, and revoke the initial root token after bootstrapping. Use the demo logins, not the root token, in the next steps.

## Recap / Next step

Raft preserves the data. Init prepares storage once and unseal makes it accessible after each restart. Continue to [03 · Auth methods and tokens](03-auth-methods-and-tokens.md).
