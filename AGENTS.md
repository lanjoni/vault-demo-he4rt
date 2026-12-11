# He4rt Vault Demo

This is a local HashiCorp Vault learning lab for He4rt Developers. It pairs a real Vault 2.2.2 server with a Portuguese React UI. Keep examples reproducible and safe to run with fictional data.

## Layout

- `Makefile`, `docker-compose.yml`: entry points for Compose (Raft and NGINX), native Raft, and disposable dev mode.
- `infra/scripts/`: init/unseal, bootstrap, seed, and local startup scripts. Bootstrap and seed must be safe to re-run without changing KV history, duplicating identity aliases, or rotating Transit keys.
- `infra/vault/`, `infra/nginx/`, `infra/web/`: Vault configs and policies, same-origin `/v1/` proxy, and frontend image.
- `frontend/src/`: Vite, React and strict TypeScript; typed Vault client in `vault/`, schemas and type registry in `secret-types/`, panel links in `docs/`, UI strings in `i18n.ts`.
- `frontend/e2e/`: Playwright against a real, seeded Vault. `docs/`, `docs/en/`: paired guides (pt-BR is primary). `docs/assets/screenshots/`: screenshots with demo data only.
- `.github/workflows/ci.yml`: frontend checks, infra validation, and NGINX/Compose end-to-end tests.

## Commands

From the repository root:

```bash
make demo                            # Compose: Vault and NGINX on localhost
make native                          # persistent Vault without Docker
make dev                             # disposable Vault; do not combine it with the other modes
npm --prefix frontend ci             # Node.js 24 LTS
make web-dev                         # Vite (expects Vault on localhost:8200)
make lint
npm --prefix frontend run typecheck
make test
npm --prefix frontend run test:docs
npm --prefix frontend run build
shellcheck -x infra/scripts/*.sh
docker compose config --quiet
(cd frontend && npx playwright install --with-deps chromium)
make e2e                             # defaults to Vite on localhost:5173
BASE_URL=http://127.0.0.1:8080 make e2e # Compose/NGINX
```

See `make help` for cleanup and stop commands. `make clean CONFIRM=1` destroys local state and the demo volume.

## Conventions

- Keep TypeScript strict; do not weaken types to get a build green. Use Biome for lint and formatting, Vitest for unit tests, and Playwright for Vault behavior through the browser. Preserve UI accessibility and the contrast tests.
- App code: comments only when they explain **why**, not to narrate what the code does. Deliberate teaching exception: explain the Vault concept behind Compose, HCL, shell scripts, NGINX, and Makefile recipes with short pt-BR comments.
- Treat docs as first-class. For every behavior change, update the relevant guides in **both** pt-BR and English and check or update the corresponding links in `frontend/src/docs/links.ts`. Keep heading anchors stable where possible; run `npm --prefix frontend run test:docs` after changes. Update screenshots when the visible UI changes.
- Keep integration names consistent across policies, scripts, tests, and docs: `secret/` (KV v2), `transit/he4rt-demo`, `userpass/`, `approle/backend-demo`, and `custom_metadata` with `type` and `title`. The browser uses relative `/v1/` requests.

## Security

- Never commit `.vault/`, `.vault-data/`, real tokens, unseal/recovery keys, AppRole SecretIDs, snapshots, or secret-bearing logs and screenshots. Only the documented fictional demo passwords belong in source, tests, and docs.
- Keep root out of the UI. Do not put credentials or secret values in request logs, example commands, or `VITE_*` variables. Use safe placeholders; sanitize test output and artifacts.
- Bind demo services to loopback. Plain HTTP, browser-side Vault tokens, and public demo passwords are lab shortcuts, not production defaults. See the [production guide](docs/09-indo-para-producao.md) for the BFF, TLS, and operational requirements.
