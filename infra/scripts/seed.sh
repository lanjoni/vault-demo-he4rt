#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=infra/scripts/common.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"

# O KV v2 separa o payload versionado (data/) dos metadados da chave (metadata/).
# Não crie versões extras nem sobrescreva dados que alguém editou na demo.
seed_secret() {
  local path="$1" type="$2" title="$3" existing payload
  shift 3
  if existing=$(vault_cli read -format=json "secret/metadata/$path" 2>&1); then
    if ! jq -e --argjson minimum "$#" '.data |
      .current_version >= $minimum and (.versions | length) >= $minimum and
      all(.custom_metadata.type, .custom_metadata.title; type == "string" and length > 0)' >/dev/null <<<"$existing"; then
      die "Fixture incompleta em secret/$path (esperadas pelo menos $# versão/versões e metadados type/title). Nada foi sobrescrito nesta chave. Veja o guia 05 para recuperar."
    fi
    printf 'Mantendo %s (já existe).\n' "$path"
    return
  elif [[ "$existing" != "No value found at secret/metadata/$path" ]]; then
    die "$existing"
  fi

  local version=0
  for payload in "$@"; do
    jq -nc --argjson data "$payload" --argjson cas "$version" \
      '{data:$data, options:{cas:$cas}}' | vault_cli write "secret/data/$path" - >/dev/null
    version=$((version + 1))
  done
  jq -nc --arg type "$type" --arg title "$title" '{custom_metadata:{type:$type,title:$title}}' |
    vault_cli write "secret/metadata/$path" - >/dev/null
  printf 'Criado %s (%s; %d versão/versões).\n' "$path" "$type" "$version"
}

(
  use_bootstrap_token
  printf 'Populando o espaço pessoal da demo.\n'
  seed_secret users/alice/personal/github login GitHub \
    '{"username":"alice-demo","password":"ficticia-1","url":"https://github.com","notes":"Primeira versão"}' \
    '{"username":"alice-demo","password":"ficticia-2","url":"https://github.com","notes":"Segunda versão"}' \
    '{"username":"alice-demo","password":"ficticia-3","url":"https://github.com","notes":"Terceira versão"}'
  seed_secret users/alice/work/stripe apiKey Stripe \
    '{"service":"Stripe","key":"sk_test_exemplo","notes":"Chave fictícia"}'
  seed_secret users/alice/personal/cartao card 'Cartão de teste' \
    '{"holder":"Alice Demo","number":"4242424242424242","expiry":"12/30","cvv":"000","brand":"Visa"}'
  seed_secret users/alice/work/deploy-key sshKey 'Deploy key' \
    '{"privateKey":"chave-privada-ficticia","publicKey":"chave-publica-ficticia","passphrase":"","comment":"Não usar em SSH"}'
  seed_secret users/alice/personal/anotacao note 'Anotação' \
    '{"content":"Anotação privada de Alice."}'
  seed_secret users/bob/personal/gitlab login GitLab \
    '{"username":"bob-demo","password":"ficticia","url":"https://gitlab.com","notes":"Segredo pessoal de Bob"}'
)

# O admin da demo (não root) publica os itens que todos podem ler.
(
  printf 'Populando o espaço compartilhado como admin.\n'
  VAULT_TOKEN=$(vault_cli login -no-store -token-only -method=userpass username=admin password=admin-he4rt)
  export VAULT_TOKEN
  trap 'vault_cli token revoke -self >/dev/null' EXIT
  seed_secret shared/team/wifi note 'Wi-Fi da equipe' \
    '{"content":"Rede de demonstração; credenciais fictícias."}'
  seed_secret shared/team/staging-db login 'Banco de staging' \
    '{"username":"staging-demo","password":"ficticia","url":"postgresql://staging.example.com/demo","notes":"Banco fictício"}'
)
printf 'Seed concluído.\n'
