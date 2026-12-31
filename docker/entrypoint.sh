#!/bin/sh
set -eu

# Der Prozess läuft nicht als root. Standard ist der Benutzer node im Image.
puid="${PUID:-1000}"
pgid="${PGID:-1000}"

case "$puid" in
  '' | *[!0-9]*)
    echo "PUID ist keine Zahl: $puid" >&2
    exit 1
    ;;
esac
case "$pgid" in
  '' | *[!0-9]*)
    echo "PGID ist keine Zahl: $pgid" >&2
    exit 1
    ;;
esac
if [ "$puid" -eq 0 ] || [ "$pgid" -eq 0 ]; then
  echo "PUID und PGID dürfen nicht 0 sein." >&2
  exit 1
fi

if [ "$(id -u)" -ne 0 ]; then
  echo "Der Entrypoint braucht Root-Rechte, um die Datenverzeichnisse einzurichten." >&2
  exit 1
fi

own() {
  if [ -e "$1" ]; then
    chown -R "$puid:$pgid" "$1"
  fi
}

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

# Bestehende Volumes von root bleiben ohne manuelles chown nutzbar.
if [ -n "$data_root" ]; then
  own "$data_root"
else
  own /config
  own /invoices
  own /documents
  own /data
fi
own /_debug
if [ -f "$target" ]; then
  chown "$puid:$pgid" "$target"
  chmod 600 "$target"
fi

export TZ="${TZ:-Europe/Berlin}"
export HOME="${HOME:-/tmp}"
cd /opt/hp/api

if command -v setpriv >/dev/null 2>&1; then
  exec setpriv --reuid="$puid" --regid="$pgid" --clear-groups --nnp -- node dist/main.js
fi
if command -v gosu >/dev/null 2>&1; then
  exec gosu "$puid:$pgid" node dist/main.js
fi

echo "Weder setpriv noch gosu gefunden." >&2
exit 1
