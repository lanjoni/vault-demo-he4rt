#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=infra/scripts/common.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"

export VAULT_ADDR=http://127.0.0.1:8200
export VAULT_DENY_SLASH_IN_TEMPLATED_PATHS=true
server=(vault server -dev -dev-root-token-id=root -dev-listen-address=127.0.0.1:8200 -dev-no-store-token)

case "${1:-start}" in
  start)
    # Dev inicia deslacrado, usa storage em memória e o root é público.
    # Não use o token helper nem monte dados persistentes neste modo.
    if command -v vault >/dev/null 2>&1; then
      start_local dev "${server[@]}"
    else
      command -v docker >/dev/null 2>&1 || die "Instale vault ou Docker para o modo dev."
      if ! docker container inspect "$dev_container" >/dev/null 2>&1; then
        printf 'Iniciando Vault dev em Docker.\n'
        docker run --rm -d --name "$dev_container" -e VAULT_ADDR -e VAULT_DENY_SLASH_IN_TEMPLATED_PATHS -e SKIP_SETCAP=1 \
          -p 127.0.0.1:8200:8200 hashicorp/vault:2.2.2 server \
          -dev -dev-no-store-token -dev-root-token-id=root -dev-listen-address=0.0.0.0:8200 >/dev/null
      fi
      wait_for_vault >/dev/null
    fi
    export VAULT_DEMO_ROOT_TOKEN=root
    infra/scripts/bootstrap.sh
    infra/scripts/seed.sh
    ;;
  stop)
    stop_local dev "${server[@]}"
    if command -v docker >/dev/null 2>&1 && docker container inspect "$dev_container" >/dev/null 2>&1; then
      printf 'Parando Vault dev em Docker.\n'
      docker stop "$dev_container" >/dev/null
    fi
    ;;
  *) die "Uso: $0 [start|stop]" ;;
esac
