#!/bin/sh
set -eu

example="${ONEX_CONFIG_EXAMPLE:-/opt/onex/config.example.yaml}"
target="${ONEX_CONFIG_PATH:-/config/config.yaml}"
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
cd /opt/onex/api
exec node dist/main.js
