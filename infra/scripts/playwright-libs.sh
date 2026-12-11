#!/usr/bin/env bash
set -euo pipefail

# O Chromium usa bibliotecas do sistema; extraia-as sem alterar o host.
if ! command -v apt-get >/dev/null || ! command -v dpkg >/dev/null ||
  [[ "$(dpkg --print-architecture)" != amd64 ]]; then
  printf 'Use este script apenas no Ubuntu 24.04+ amd64 com apt e dpkg.\n' >&2
  exit 1
fi

debs=$(mktemp -d)
trap 'rm -rf -- "$debs"' EXIT
prefix="$HOME/.local/pw-libs"
(cd "$debs" && apt-get download libnss3 libnspr4 libasound2t64)
mkdir -p "$prefix"
for deb in "$debs"/*.deb; do
  dpkg -x "$deb" "$prefix"
done
cat <<'EXPORT'
export LD_LIBRARY_PATH="$HOME/.local/pw-libs/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
EXPORT
