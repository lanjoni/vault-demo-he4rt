# He4rt Vault Demo

[Português (principal)](README.md)

A HashiCorp Vault lab for the [He4rt Developers](https://heartdevs.com/) community. Use a React demo vault to explore authentication, permissions, secret versions, and encryption. The UI uses a real Vault server rather than mocks. The **Como isso funciona** (how it works) panel shows the request and its curl and Vault CLI equivalents.

> **For local learning only.** The passwords are public, the data is fictional, and the demo Vault does not use TLS. Don't expose the services to the network or store real secrets. [Chapter 09](docs/en/09-going-to-production.md) covers what to change for production.

Brand assets: the [official favicon](https://heartdevs.com/favicon.ico) and the SVG logo from the [He4rt Developers site header](https://heartdevs.com/).

## Screenshots

| Login | Secret and request panel |
| --- | --- |
| ![Userpass login](docs/assets/screenshots/login.png) | ![Secret detail and the how-it-works panel](docs/assets/screenshots/secret-detail-panel.png) |

Also see the [secret list](docs/assets/screenshots/secret-list.png), [version history](docs/assets/screenshots/version-history.png), [403 on write](docs/assets/screenshots/403-policy.png), [403 on open by path](docs/assets/screenshots/403-open-by-path.png), [Transit](docs/assets/screenshots/transit.png), and [password generator](docs/assets/screenshots/password-generator.png).

## Demo architecture

```mermaid
flowchart LR
    Browser[Browser: React] -->|same-origin /v1| Proxy[NGINX :8080 or Vite proxy :5173]
    Proxy -->|HTTP API| Vault[Vault :8200]
    Vault --> Raft[(Persistent Raft)]
    Scripts[Scripts: init and unseal, bootstrap, seed] -->|Vault CLI and HTTP| Vault
```

The browser makes relative requests to `/v1`; it doesn't need open CORS. Vault validates the token and enforces its policies. The demo token lives in `sessionStorage` until logout or tab closure; that does **not** protect it from XSS. `make dev` uses in-memory storage instead of Raft.

## Quick start

### Docker Compose (recommended)

From the repo root, with Docker + Compose v2, Bash, Make, `jq`, and `curl`:

```bash
make demo
```

Open <http://127.0.0.1:8080>. This runs `make up`, `make init`, `make bootstrap`, and `make seed` in that order. Don't wait for Vault to become healthy before `make init`: Raft starts out sealed or uninitialized. The host CLI is optional; scripts can use the container's CLI. `make down` preserves the volume; after starting again, run `make init` to unseal.

### Native, without Docker

Install `vault` 2.2.2, Node.js 24 LTS with npm, Bash, Make, `jq`, and `curl`. From the repo root:

```bash
make native
npm --prefix frontend ci
make web-dev
```

Open the URL printed by Vite (usually <http://127.0.0.1:5173>). Raft data lives in `.vault-data/`. To stop, use `Ctrl+C` for Vite and then `make native-stop`.

### Disposable shortcut (dev mode)

With `vault` 2.2.2 or Docker, Bash, Make, `jq`, and Node.js 24 LTS with npm:

```bash
make dev
npm --prefix frontend ci
make web-dev
```

Open the URL printed by Vite. Vault starts unsealed and the automation root token is `root`; use the accounts below in the UI. `make dev-stop` discards the in-memory state. This mode won't demonstrate Shamir or persistence.

Run only one mode at a time: all use port `8200`. Compose and native mode use separate storage; safely set aside the `.vault/init.json` associated with each data store before switching modes. See [running and unsealing](docs/en/02-running-and-unsealing.md) for details.

### Guide links on a review branch

The app points to `docs/` on `main` by default, as expected after merge. Before then, stop Vite with **Ctrl+C** and use the published branch URL instead of `main`. From the root:

```bash
VITE_DOCS_BASE_URL=https://github.com/lanjoni/vault-demo-he4rt/blob/feat/vault-demo/docs/ make web-dev
```

Replace `feat/vault-demo` with the branch you want to preview. With Compose, pass the same `VITE_DOCS_BASE_URL` when running `make demo` or `make web` to rebuild the image.

### Demo accounts

| Username | Demo-only password | Policy | Access |
| --- | --- | --- | --- |
| `alice` | `alice-he4rt` | `user` | Alice's secrets, shared reads, and Transit use |
| `bob` | `bob-he4rt` | `user` | Same permissions, but scoped to Bob's personal vault |
| `viewer` | `viewer-he4rt` | `readonly` | List and read shared secrets only; writes return `403` |
| `admin` | `admin-he4rt` | `admin` | All KV and specific operations on `transit/he4rt-demo`; not root |

All users also get the `default` policy. The initial TTL is 1 hour, with a maximum of 8 hours. `backend-demo` is an [AppRole for machines](docs/en/03-auth-methods-and-tokens.md#approle-machine-login), not a UI login account.

## Workshop walkthrough (40 min)

| Time | Action | What to look for |
| --- | --- | --- |
| 0–6 min | With the demo already set up, restart Raft without running `make init` (`docker compose restart vault web`, or `make native-stop` then `infra/scripts/run-native.sh`). Refresh the login page, run `make status`, then `make init`. | The app shows **Vault lacrado** (sealed). Two of three Shamir shares unseal the node without deleting data. Click **Tentar novamente** (retry). |
| 6–11 min | Log in as Alice. Show the entity, policies, remaining time, and **Renovar** (renew). | Userpass issues a token; it does not grant access by itself. **Sair** (log out) revokes the token. |
| 11–17 min | Compare **Meu cofre** (my vault) as Alice and Bob, then **Compartilhados** (shared) as both. Show `{{identity.entity.name}}` in [`user.hcl`](infra/vault/policies/user.hcl). As Alice, choose **Abrir por caminho** (open by path) and enter `users/bob/personal/gitlab`. | The same policy isolates personal paths; both users can read the shared area. Vault returns `403` for Alice's read. |
| 17–22 min | Log in as `viewer`, read **Wi-Fi da equipe**, then try saving with **Novo segredo** (new secret). | Vault returns `403`. The banner shows the path, denied capability, and policy guide. |
| 22–30 min | As Alice, open **GitHub** and **Histórico de versões** (version history). View version 1 and select **Restaurar como nova** (restore as new). Use a disposable entry to demonstrate **Destruir** (destroy). | Restore creates a new version. Delete is reversible; destroy is not. Title and type live in `custom_metadata`, separate from data. |
| 30–35 min | Open **Transit**, encrypt a sample phrase, then decrypt it. | `vault:vN:…` shows the key version. Base64 does not encrypt anything; the key material stays in Vault. |
| 35–40 min | Open **Como isso funciona** (how it works), expand the KV read or encryption request, and click **Ler no guia** (read the guide). | Compare method, path, status, timing, and examples with sensitive values redacted. Match the request to the policy that Vault enforced. |

## Concepts and guide

1. [What is Vault?](docs/en/01-what-is-vault.md) — storage, engines, and access boundaries.
2. [Running and unsealing](docs/en/02-running-and-unsealing.md) — Raft, init, seal, and shares.
3. [Auth methods and tokens](docs/en/03-auth-methods-and-tokens.md) — Userpass, AppRole, renewal, and revocation.
4. [Policies](docs/en/04-policies.md) — path capabilities and identity templates.
5. [KV v2: secrets and versions](docs/en/05-kv-v2-secrets-and-versions.md) — `data`, `metadata`, CAS, and history.
6. [Transit](docs/en/06-transit.md) — encryption as a service, rotation, and rewrap.
7. [How the frontend talks to Vault](docs/en/07-how-the-frontend-talks-to-vault.md) — proxy, sessions, and request logging.
8. [Adding a new secret type](docs/en/08-adding-a-new-secret-type.md) — Zod schema, fields, and the type registry.
9. [Going to production](docs/en/09-going-to-production.md) — BFF, TLS, HA, auditing, and recovery.

To add a type, follow [chapter 08](docs/en/08-adding-a-new-secret-type.md): register the ID, schema, and fields. Vault versions the payload at `secret/data/...`; `type` and `title` live in `custom_metadata` at `secret/metadata/...`. With no type, the UI uses `generic`.

## Project structure

```text
.
├── Makefile                 # lab shortcuts
├── docker-compose.yml       # Raft Vault + NGINX
├── frontend/                # React, TypeScript, Vite, and tests
│   ├── src/docs/            # panel links and anchor test
│   ├── src/secret-types/    # schemas and type registry
│   ├── src/vault/           # HTTP client and redacted examples
│   └── e2e/                 # Playwright with real Vault
├── infra/                   # scripts, Vault HCL, web image, and NGINX
├── docs/                    # Portuguese guides, en/ translations, screenshots
└── .github/workflows/       # CI
```

## Development

From the repo root, after meeting the prerequisites for your run mode, install **ShellCheck** and **curl ≥ 7.82** for verification and the HTTP examples. Compose validation can be skipped in native mode.

```bash
npm --prefix frontend ci
make lint
npm --prefix frontend run typecheck
make test
npm --prefix frontend run test:docs
npm --prefix frontend run build
shellcheck -x infra/scripts/*.sh
make policy-test                    # seeded Raft Vault (native or Compose)
docker compose config --quiet       # Compose only
```

Before running e2e, choose how to prepare Chromium (from the root):

- **Ubuntu 24.04+ amd64 without sudo:** download headless Chromium and extract the NSS, NSPR, and ALSA libraries into your home directory. The helper covers these libraries; for other distributions see [chapter 07](docs/en/07-how-the-frontend-talks-to-vault.md#local-verification).

  ```bash
  (cd frontend && npx playwright install --only-shell chromium)
  bash infra/scripts/playwright-libs.sh
  ```

- **With sudo:** `(cd frontend && npx playwright install --with-deps chromium)`. If the system libraries are already installed, `(cd frontend && npx playwright install chromium)` is enough.

With a seeded Vault and Vite running, set `BASE_URL` to the URL printed by Vite. Run one of the following from the root. Without sudo, use the `LD_LIBRARY_PATH` line or copy the helper's printed `export` into your terminal; an assignment before one command does not carry over to the next.

```bash
BASE_URL=http://127.0.0.1:5173 make e2e
LD_LIBRARY_PATH="$HOME/.local/pw-libs/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" \
  BASE_URL=http://127.0.0.1:5173 make e2e
BASE_URL=http://127.0.0.1:8080 make e2e # Compose only, after make demo
```

To refresh screenshots using fictional data, add `CAPTURE_SCREENSHOTS=1` to your chosen e2e command.

`make help` lists targets. `make clean CONFIRM=1` removes **all** local state and the demo volume, including the init file.

## License

[MIT](LICENSE) · Copyright © 2026 João Lanjoni.
