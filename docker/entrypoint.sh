#!/bin/sh
set -eu

# Ein Volume unter HP_DATA_ROOT. Die Anwendung bleibt bei den festen Pfaden.
data_root="${HP_DATA_ROOT:-}"
if [ -n "$data_root" ]; then
  if [ ! -d "$data_root" ]; then
    echo "Datenverzeichnis fehlt: $data_root" >&2
    exit 1
  fi
  for name in config invoices documents data; do
    src="$data_root/$name"
    dest="/$name"
    mkdir -p "$src"
    if [ -L "$dest" ]; then
      continue
    fi
    if grep -q " ${dest} " /proc/mounts; then
      continue
    fi
    rm -rf "$dest"
    ln -s "$src" "$dest"
  done
fi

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
  chmod 600 "$target"
  echo "Beispielkonfiguration nach $target kopiert."
  # Nur beim ersten Anlegen. Eine vorhandene Datei bleibt unangetastet.
  # Die Werte kommen aus der Compose-Umgebung, nicht aus dem Image.
  if [ -n "${HP_DATABASE_HOST:-}" ]; then
    node /opt/hp/apply-database-env.mjs "$target"
  fi
fi

export TZ="${TZ:-Europe/Berlin}"
cd /opt/hp/api
exec node dist/main.js
