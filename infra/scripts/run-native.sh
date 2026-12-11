#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=infra/scripts/common.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"

export VAULT_ADDR=http://127.0.0.1:8200
server=(vault server -config=infra/vault/config/vault-native.hcl)

case "${1:-start}" in
  start)
    command -v vault >/dev/null 2>&1 || die "Instale o binário vault para o modo nativo."
    # Diretório Raft separado da configuração; um restart preserva os dados,
    # mas o processo precisa das shares de Shamir de novo para abrir a barreira.
    umask 077
    mkdir -p .vault-data
    start_local vault "${server[@]}"
    ;;
  stop) stop_local vault "${server[@]}" ;;
  *) die "Uso: $0 [start|stop]" ;;
esac
