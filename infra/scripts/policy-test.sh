#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=infra/scripts/common.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"

api="${VAULT_ADDR%/}/v1"
checks=0
expect_status() {
  local expected="$1" endpoint="$2" actual
  shift 2
  actual=$(curl -sS -o /dev/null -w '%{http_code}' -H @- "$@" "$api/$endpoint" <<<"X-Vault-Token: $token")
  [[ "$actual" == "$expected" ]] || die "$endpoint: esperado HTTP $expected, recebido $actual."
  checks=$((checks + 1))
}

# Teste direto na API: a autorização é do Vault, não do frontend ou proxy.
token=$(vault_cli login -no-store -token-only -method=userpass username=alice password=alice-he4rt)
trap 'VAULT_TOKEN="$token" vault_cli token revoke -self >/dev/null' EXIT
expect_status 200 secret/data/users/alice/personal/github
expect_status 200 'secret/metadata/users/alice/?list=true'
expect_status 403 secret/data/users/bob/personal/gitlab
expect_status 403 'secret/data/users/bob/personal/?list=true'
expect_status 403 secret/metadata/users/bob/personal/gitlab
expect_status 403 'secret/metadata/users/bob/personal/?list=true'
expect_status 403 'secret/metadata/users/?list=true'
VAULT_TOKEN="$token" vault_cli token revoke -self >/dev/null

token=$(
  use_bootstrap_token
  approle_credentials | curl -fsS -H 'Content-Type: application/json' --data @- "$api/auth/approle/login" |
    jq -er '.auth.client_token'
)
expect_status 200 secret/data/shared/team/wifi
expect_status 403 'secret/metadata/shared/?list=true'
expect_status 403 secret/data/users/alice/personal/github
expect_status 403 secret/data/shared/team/wifi -X POST -d '{}'
expect_status 200 transit/encrypt/he4rt-demo -H 'Content-Type: application/json' -d '{"plaintext":"ZGVtbw=="}'
expect_status 403 transit/keys/he4rt-demo
expect_status 403 transit/keys/he4rt-demo/rotate -X POST -d '{}'
VAULT_TOKEN="$token" vault_cli token revoke -self >/dev/null

token=$(vault_cli login -no-store -token-only -method=userpass username=admin password=admin-he4rt)
expect_status 200 secret/data/users/bob/personal/gitlab
expect_status 200 transit/keys/he4rt-demo
expect_status 403 transit/keys/he4rt-demo/config -X POST -d '{}'
expect_status 403 auth/userpass/users/bob
# Reenvie o TTL do bootstrap para não mudar o valor caso a policy permita a escrita.
for method in POST PUT; do
  expect_status 403 auth/userpass/users/bob -X "$method" --json '{"token_ttl":"1h"}'
done
printf 'Policies: %d verificações HTTP passaram.\n' "$checks"
