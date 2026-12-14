#!/bin/sh
set -eu

example="${HP_CONFIG_EXAMPLE:-/opt/hp/config.example.yaml}"
target="${HP_CONFIG_PATH:-/config/config.yaml}"
target_dir=$(dirname "$target")

if [ ! -f "$target" ]; then
  if [ ! -f "$example" ]; then
    echo "Beispielkonfiguration fehlt: $example" >&2
    exit 1
  fi
  if [ ! -d "$target_dir" ]; then
    echo "Konfigurationsverzeichnis fehlt: $target_dir" >&2
    exit 1
  fi
  cp "$example" "$target"
  echo "Beispielkonfiguration nach $target kopiert."
fi

export TZ="${TZ:-Europe/Berlin}"
cd /opt/hp/api
if [ "$#" -gt 0 ]; then
  exec "$@"
fi
exec node dist/main.js
