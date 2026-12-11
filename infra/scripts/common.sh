#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
export VAULT_ADDR="${VAULT_ADDR:-http://127.0.0.1:8200}"
readonly dev_container=he4rt-vault-dev

die() {
  printf '%s\n' "$*" >&2
  exit 1
}

# A CLI traduz os comandos em HTTP. Sem binário no host, use a CLI da imagem;
# stdin continua chegando ao container (por exemplo, para enviar policies).
vault_cli() {
  if command -v vault >/dev/null 2>&1; then
    vault "$@"
  elif [[ "$(docker container inspect -f '{{.State.Running}}' "$dev_container" 2>/dev/null)" == true ]]; then
    docker exec -i -e VAULT_ADDR -e VAULT_TOKEN "$dev_container" vault "$@"
  else
    docker compose exec -T -e VAULT_ADDR -e VAULT_TOKEN vault vault "$@"
  fi
}

status_json() {
  local result rc=0
  result=$(vault_cli status -format=json) || rc=$?
  # Exit 2 também cobre lacrado; só aceite como status se houver resposta JSON.
  [[ "$rc" == 0 || "$rc" == 2 ]] &&
    jq -e 'select((.sealed | type) == "boolean")' <<<"$result"
}

wait_for_vault() {
  local i state
  for ((i = 0; i < 60; i++)); do
    if state=$(status_json 2>/dev/null) && [[ -n "$state" ]]; then
      printf '%s\n' "$state"
      return
    fi
    sleep 1
  done
  die "Vault não respondeu em $VAULT_ADDR."
}

# O root serve para preparar o laboratório, nunca para login no frontend.
use_bootstrap_token() {
  if [[ -n "${VAULT_DEMO_ROOT_TOKEN:-}" ]]; then
    export VAULT_TOKEN="$VAULT_DEMO_ROOT_TOKEN"
  else
    [[ -r .vault/init.json ]] || die "Execute make init primeiro."
    VAULT_TOKEN=$(jq -er '.root_token | select(type == "string" and length > 0)' .vault/init.json)
    export VAULT_TOKEN
  fi
}

# Combine o RoleID e o SecretID pelo stdin; não coloque credenciais no argv.
approle_credentials() {
  {
    vault_cli read -format=json auth/approle/role/backend-demo/role-id &&
      vault_cli write -format=json auth/approle/role/backend-demo/secret-id num_uses=1
  } | jq -es 'map(.data) | add | select(.role_id and .secret_id) | {role_id, secret_id}'
}

# Não envie sinais a um PID reaproveitado por outro processo.
is_demo_process() {
  local pid="$1" expected="$2" args
  [[ "$pid" =~ ^[1-9][0-9]*$ ]] &&
    args=$(ps -p "$pid" -o args=) &&
    [[ "$args" == "$expected" ]]
}

start_local() {
  local mode="$1" pidfile pid expected
  shift
  pidfile=".vault/$mode.pid"
  expected="$*"
  umask 077
  mkdir -p .vault
  if [[ -f "$pidfile" ]] && is_demo_process "$(<"$pidfile")" "$expected"; then
    printf 'Vault (%s) já está rodando.\n' "$mode"
    return
  fi
  if [[ -n "$(status_json 2>/dev/null)" ]]; then
    die "Já existe outro Vault em $VAULT_ADDR; pare-o antes de continuar."
  fi
  printf 'Iniciando Vault (%s); log em .vault/%s.log.\n' "$mode" "$mode"
  nohup "$@" </dev/null >".vault/$mode.log" 2>&1 &
  pid=$!
  printf '%s\n' "$pid" >"$pidfile"
  wait_for_vault >/dev/null
  is_demo_process "$pid" "$expected" ||
    die "O processo Vault ($mode) saiu; consulte .vault/$mode.log."
}

stop_local() {
  local mode="$1" pidfile pid expected i
  shift
  pidfile=".vault/$mode.pid"
  expected="$*"
  if [[ ! -f "$pidfile" ]]; then
    return
  fi
  pid=$(<"$pidfile")
  if is_demo_process "$pid" "$expected"; then
    printf 'Parando Vault (%s) com SIGTERM.\n' "$mode"
    kill -TERM "$pid"
    for ((i = 0; i < 100; i++)); do
      if ! is_demo_process "$pid" "$expected"; then
        break
      fi
      sleep 0.1
    done
    ! is_demo_process "$pid" "$expected" ||
      die "Vault ($mode) não encerrou; consulte .vault/$mode.log."
  fi
  rm -- "$pidfile"
}
