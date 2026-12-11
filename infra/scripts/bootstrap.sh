#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=infra/scripts/common.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"

use_bootstrap_token

# Emita credenciais só quando pedidas. A role precisa existir (make bootstrap).
# O SecretID vale para um login e fica num arquivo privado, não no terminal.
if [[ "${1:-}" == --approle-credentials && $# == 1 ]]; then
  umask 077
  mkdir -p .vault
  role_id=$(vault_cli read -field=role_id auth/approle/role/backend-demo/role-id)
  secret_id=$(vault_cli write -field=secret_id auth/approle/role/backend-demo/secret-id num_uses=1)
  tmp=$(mktemp .vault/approle.XXXXXX)
  jq -nc --arg role_id "$role_id" --arg secret_id "$secret_id" '{role_id:$role_id,secret_id:$secret_id}' >"$tmp"
  mv -- "$tmp" .vault/approle.json
  printf 'Credenciais AppRole salvas em .vault/approle.json (0600, um login em até 10 min).\n'
  exit 0
elif (( $# != 0 )); then
  die "Uso: $0 [--approle-credentials]"
fi

# Um mount associa um prefixo da API a um engine ou método de autenticação.
# O modo dev já traz secret/ como KV v2; não recrie mounts existentes.
printf 'Preparando engines KV v2 e Transit.\n'
mounts=$(vault_cli secrets list -format=json)
if ! jq -e 'has("secret/")' >/dev/null <<<"$mounts"; then
  vault_cli secrets enable -path=secret kv-v2
elif ! jq -e '.["secret/"] | .type == "kv" and .options.version == "2"' >/dev/null <<<"$mounts"; then
  die "O mount secret/ existe, mas não é KV v2."
fi
if ! jq -e 'has("transit/")' >/dev/null <<<"$mounts"; then
  vault_cli secrets enable transit
elif ! jq -e '.["transit/"].type == "transit"' >/dev/null <<<"$mounts"; then
  die "O mount transit/ já pertence a outro engine."
fi

printf 'Preparando userpass e AppRole.\n'
auth=$(vault_cli auth list -format=json)
for method in userpass approle; do
  if ! jq -e --arg mount "$method/" 'has($mount)' >/dev/null <<<"$auth"; then
    vault_cli auth enable "$method"
  elif ! jq -e --arg method "$method" '.[$method + "/"].type == $method' >/dev/null <<<"$auth"; then
    die "O mount $method/ já pertence a outro método de auth."
  fi
done
accessor=$(vault_cli auth list -format=json | jq -er '.["userpass/"].accessor')

# As policies concedem capacidades em caminhos da API, não em comandos da CLI.
for policy in admin user readonly backend; do
  printf 'Aplicando policy %s.\n' "$policy"
  vault_cli policy write "$policy" - <"infra/vault/policies/$policy.hcl" >/dev/null
done

# Userpass emite tokens para pessoas. Cada alias (mount_accessor + username)
# associa o login à entity que fornece o nome à policy templated.
for user in admin alice bob viewer; do
  case "$user" in
    admin) policy='admin' ;;
    viewer) policy='readonly' ;;
    *) policy='user' ;;
  esac
  printf 'Configurando usuário %s, entity e alias.\n' "$user"
  vault_cli write -force "identity/entity/name/$user" >/dev/null
  entity=$(vault_cli read -format=json "identity/entity/name/$user")
  id=$(jq -er '.data.id' <<<"$entity")
  if ! jq -e --arg name "$user" --arg accessor "$accessor" \
    'any(.data.aliases[]?; .name == $name and .mount_accessor == $accessor)' >/dev/null <<<"$entity"; then
    vault_cli write identity/entity-alias name="$user" canonical_id="$id" mount_accessor="$accessor" >/dev/null
  fi
  vault_cli write "auth/userpass/users/$user" password="$user-he4rt" \
    token_policies="$policy" token_ttl=1h token_max_ttl=8h >/dev/null
done

# AppRole é para máquinas: role_id identifica o papel; secret_id autentica.
# Bootstrap configura o papel, mas não gera nem imprime um secret_id.
printf 'Configurando AppRole backend-demo.\n'
vault_cli write auth/approle/role/backend-demo token_policies=backend \
  token_ttl=1h token_max_ttl=8h secret_id_ttl=10m >/dev/null

# A chave AES-GCM fica no Vault; escrever uma chave existente não a rotaciona.
printf 'Garantindo a chave Transit he4rt-demo.\n'
vault_cli write transit/keys/he4rt-demo type=aes256-gcm96 >/dev/null
printf 'Bootstrap concluído.\n'
