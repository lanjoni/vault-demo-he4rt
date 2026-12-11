#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=infra/scripts/common.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"

command -v curl >/dev/null 2>&1 || die "Instale curl para deslacrar o Vault."
init_file=.vault/init.json
printf 'Aguardando o Vault em %s.\n' "$VAULT_ADDR"
state=$(wait_for_vault)
if [[ "$(jq -r '.initialized' <<<"$state")" == false ]]; then
  # Shamir divide a chave de unseal: 3 shares, quaisquer 2 para deslacrar.
  # Juntá-las ao token root num arquivo é conveniência da demo, não de produção.
  umask 077
  mkdir -p .vault
  [[ ! -e "$init_file" ]] ||
    die "Vault novo, mas $init_file já existe. Guarde o arquivo com seu storage original antes de continuar."
  tmp=$(mktemp .vault/init.XXXXXX)
  printf 'Inicializando com Shamir (3 shares, limiar 2).\n'
  if ! vault_cli operator init -key-shares=3 -key-threshold=2 -format=json >"$tmp"; then
    die "Init falhou; verifique o status e a possível saída em $tmp (privado)."
  fi
  mv -- "$tmp" "$init_file"
  chmod 600 "$init_file"
  printf 'Shares e token inicial salvos em %s (0600).\n' "$init_file"
  state=$(status_json)
fi

if [[ "$(jq -r '.sealed' <<<"$state")" == false ]]; then
  printf 'Vault já está deslacrado.\n'
  exit 0
fi

[[ -r "$init_file" ]] ||
  die "Vault inicializado e lacrado, mas sem $init_file; recupere as shares originais."
# O progresso pode conter uma share já enviada manualmente. Começar de zero
# garante que as duas shares distintas abaixo façam parte da tentativa atual.
if [[ "$(jq -r '.progress' <<<"$state")" != 0 ]]; then
  vault_cli operator unseal -reset >/dev/null
fi
for i in 0 1; do
  jq -ec --argjson i "$i" '.unseal_keys_b64[$i] | select(type == "string" and length > 0) | {key: .}' "$init_file" |
    curl --fail --silent --show-error --request PUT --header 'Content-Type: application/json' \
      --data @- "${VAULT_ADDR%/}/v1/sys/unseal" >/dev/null
  printf 'Share %d/2 de unseal enviada.\n' "$((i + 1))"
done
printf 'Estado após unseal:\n'
vault_cli status
