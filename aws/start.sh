#!/usr/bin/env bash
set -euo pipefail
umask 077
config=/opt/margin/broker.env
if [[ ! -e "$config" ]]; then
  printf 'BROKER_PASSWORD=%s\n' "$(openssl rand -hex 32)" > "$config"
fi
if ! grep -q '^DB_PASSWORD=' "$config"; then
  printf 'DB_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> "$config"
fi
if ! grep -q '^SEARCH_PASSWORD=' "$config"; then
  printf 'SEARCH_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> "$config"
fi
export DOMAIN="$1"
docker compose --env-file "$config" -p margin \
  -f compose.yaml -f aws/https.yaml \
  up --build -d --wait --wait-timeout 300
ln -sfn "$PWD" /opt/margin/current
