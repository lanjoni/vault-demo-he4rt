# 07 — How the frontend talks to Vault

**Goal:** trace a browser request to Vault, understand the demo session, and reproduce the request from a terminal. Use only the fictional accounts and secrets in this repository.

## HTTP client and proxy

With Vault unsealed, configured, and seeded as described in [step 02](02-running-and-unsealing.md), reuse the Vite process from the quick start if it's already running from this checkout. Otherwise, start from the repo root:

```sh
npm --prefix frontend ci
make web-dev
```

In another terminal, set `web_url` to the URL **printed by Vite** and verify the full path through the proxy:

```sh
web_url=http://127.0.0.1:5173
curl --fail --silent "$web_url/v1/sys/seal-status" | jq '{sealed, version}'
```

Output captured locally:

```json
{
  "sealed": false,
  "version": "2.2.2"
}
```

The browser always calls relative paths: **browser → same-origin `/v1/…` → proxy → Vault**. The Vite dev proxy forwards the **whole Vault API** under the `/v1` prefix. It has no API allowlist: it relies on loopback and Vault ACLs for authenticated operations. Do not expose Vite to the network. The default target is `http://127.0.0.1:8200`. To switch to an already configured test Vault on another port, stop Vite with **Ctrl+C** and run `VAULT_ADDR=http://127.0.0.1:8210 make web-dev` from the root.

**Compose only:** NGINX accepts `localhost` and `127.0.0.1`; it forwards only the methods and routes used by the UI (userpass, token self, KV, Transit, and random bytes) plus `/v1/sys/health` for readiness. Calls to init/unseal and other endpoints outside the allowlist return `404` at the proxy. Use Vault directly on `:8200` for the CLI and HTTP examples in the guides. NGINX also caps request bodies at 1 MiB and uses CSP and `X-Frame-Options: DENY` to prevent framing. Neither setup needs open CORS; the allowlist does not replace Vault authorization.

The typed [HTTP client](../../frontend/src/vault/client.ts) has a function per operation, sends `X-Vault-Token` on authenticated calls, and rejects fetch redirects. It lists KV v2 folders using `GET …/metadata/?list=true`, the Vault equivalent of `LIST` that also works through Node's HTTP proxy. The tree reads **metadata** for titles and types; it only requests a secret's **data** when you open it. A deleted version can return `404` with version metadata, which the UI distinguishes from a missing path.

## Session and token storage

1. Open the URL printed by Vite and sign in as `alice` / `alice-he4rt` (demo only). The app sends `POST /v1/auth/userpass/login/alice`, followed by `GET /v1/auth/token/lookup-self`.
2. Look for **Entidade: alice** (entity), **Policies: default, user**, and the TTL countdown. Vault returns an entity ID and `meta.username`; the demo bootstrap gives the entity the same name as the user. **Renovar** (renew) calls `renew-self` and refreshes the countdown using the returned lease duration, subject to the maximum TTL.
3. Reload the tab: the app validates the token again with `lookup-self`. **Sair** (log out) clears the local session immediately and attempts `revoke-self` in the background. A network error means you must not assume the server revoked the token. For an authenticated `403`, the client checks `lookup-self`: a revoked or expired token requires a new login instead of suggesting a policy fix.

To verify the same identity in the CLI, enter the demo password at its prompt:

```sh
export VAULT_ADDR=http://127.0.0.1:8200
export VAULT_TOKEN
VAULT_TOKEN="$(vault login -no-store -method=userpass -token-only username=alice)"
vault token lookup -format=json |
  jq '{username: .data.meta.username, policies: .data.policies}'
vault token revoke -self
unset VAULT_TOKEN
```

Captured output with no token shown:

```json
{
  "username": "alice",
  "policies": ["default", "user"]
}
```

**Why it matters:** React memory is lost on reload. `sessionStorage` keeps the token through a reload of the tab without putting it in `localStorage`; it does not protect against XSS. Any JavaScript executing on the same origin can read it. Secret values are not persisted to browser storage. Masking and auto-hiding after about 15 seconds limit on-screen exposure, not access by malicious scripts. Copy feedback disappears on its own; manually clear the clipboard, especially if it has history or sync.

## Request panel

Open **Como isso funciona** (how it works), select **GitHub** in the tree, and expand `GET /v1/secret/data/users/alice/personal/github`. The successful request returns `200`; timing varies. The panel shows method, path, body, status, and duration along with equivalent curl and Vault CLI examples and a guide link. The [request hook](../../frontend/src/vault/use-vault-requests.ts) keeps up to 200 requests from the current session in memory. Logging out, expiring, or starting a new session closes the panel, clears the history, and drops late responses. On narrow screens, the panel is modal: **Esc** closes it and returns focus to the button. The [sanitizer](../../frontend/src/vault/log.ts) redacts passwords, KV field names and values, custom metadata, and Transit inputs. It does not record headers or response bodies. Commands use `$VAULT_TOKEN`, not the actual token. Paths are visible, so do not put confidential information in path names.

![Secret detail with the HTTP panel open](../assets/screenshots/secret-detail-panel.png)

- Sign in as `viewer` / `viewer-he4rt` and try to create a secret at `e2e/denied`. The `403` card shows the `create` capability and the path. With a **viewer** token in your terminal, this check returned:

  ```sh
  vault token capabilities secret/data/users/viewer/e2e/denied
  ```

  ```text
  deny
  ```

- A sealed Vault returning `503` and an unreachable server are shown separately. **Tentar novamente** (retry) refreshes the seal status on the login screen. See [Running and unsealing](02-running-and-unsealing.md) and [Policies](04-policies.md).
- The password generator calls `crypto.getRandomValues` locally. **Gerar via Vault** uses bytes from `sys/tools/random/64` but still selects the password on the client. It rejects bytes at or above the largest multiple of the alphabet size that fits in 256, avoiding modulo bias. The selected sets define what characters are allowed, not which ones must appear.
- In **Transit**, UTF-8 text is encoded as Base64 before it is sent to the encrypt endpoint. Base64 is encoding, not encryption. The demo key returns ciphertext beginning with `vault:vN:` (`N` is the key version; `v1` applies only before the first rotation); the decrypted bytes are converted back to UTF-8 text. See [Transit](06-transit.md).

## Local verification

With Vite running and the demo data loaded into Vault 2.2.2, run these from the repo root:

```sh
make lint
npm --prefix frontend run typecheck
make test
npm --prefix frontend run test:docs
npm --prefix frontend run build
make policy-test
```

**Ler no guia** links point to `main/docs/` on GitHub by default. To check a published branch before merge, stop Vite with **Ctrl+C** and run from the root:

```sh
VITE_DOCS_BASE_URL=https://github.com/lanjoni/vault-demo-he4rt/blob/feat/vault-demo/docs/ make web-dev
```

Replace `feat/vault-demo` with the branch you want. To rebuild Compose with the same URL, pass `VITE_DOCS_BASE_URL` to `make demo` or `make web`. `npm --prefix frontend run test:docs` validates **local** files and anchors, not the remote branch contents.

Prepare Chromium **before** running e2e. If its system libraries are already installed, `(cd frontend && npx playwright install chromium)` is enough. With sudo, use `(cd frontend && npx playwright install --with-deps chromium)`. On Ubuntu 24.04+ amd64 without sudo, run from the root:

```sh
(cd frontend && npx playwright install --only-shell chromium)
bash infra/scripts/playwright-libs.sh
```

The helper extracts NSS, NSPR, and ALSA without installing packages on the host. If other libraries are missing, use `ldd` on the headless binary to identify the corresponding packages; names and paths may differ on other distributions.

From the root, run **one** of the following, setting `BASE_URL` to the URL printed by Vite. Without sudo, use the `LD_LIBRARY_PATH` line or copy the helper's printed `export`; an assignment before one command does not persist to subsequent commands.

```sh
BASE_URL=http://127.0.0.1:5173 make e2e
LD_LIBRARY_PATH="$HOME/.local/pw-libs/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" \
  BASE_URL=http://127.0.0.1:5173 make e2e
```

The e2e suite uses real Vault to check concurrent versions, metadata preservation, the session and request panel, `403` cards, Transit, and the password generator. To regenerate screenshots, add `CAPTURE_SCREENSHOTS=1` to your chosen command. They are saved in [`docs/assets/screenshots/`](../assets/screenshots/): [login](../assets/screenshots/login.png), [list](../assets/screenshots/secret-list.png), [history](../assets/screenshots/version-history.png), [403 on write](../assets/screenshots/403-policy.png), [403 on open by path](../assets/screenshots/403-open-by-path.png), [Transit](../assets/screenshots/transit.png), and [generator](../assets/screenshots/password-generator.png), plus the panel above.

## Production: use a BFF

The demo proxy keeps requests same-origin; it is **not** an authorization boundary and does not stop scripts from reading the token. In production, use a backend for frontend (BFF) instead of exposing Vault or simply forwarding `/v1/`. The BFF should authenticate the user, authorize individual operations and paths, keep Vault credentials server-side, and return only necessary data. Use TLS, short-lived web sessions (for instance an `HttpOnly`, `Secure`, `SameSite` cookie with CSRF protection), and least-privilege Vault tokens. Avoid logging credentials or payloads. The browser still sees secrets deliberately returned to it; keep backend-only secrets server-side. See [09 — Going to production](09-going-to-production.md) for the full production checklist.

## Recap / Next step

You traced a call and saw how the proxy, authentication, and policies differ. Continue to [08 — Adding a new secret type](08-adding-a-new-secret-type.md).
