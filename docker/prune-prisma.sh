#!/bin/sh
# Behält aus dem deployten API-Baum nur die Prisma-Teile, die das Runtime-Image braucht.
#
# Binary Target: debian-openssl-3.0.x
# Das ist die Engine für node:22-bookworm-slim (Debian 12, OpenSSL 3, glibc),
# dieselbe Datei auf amd64 und arm64. schema.prisma setzt denselben Target.
#
# Laufzeit:
# - Query-Engine für den Prisma Client
# - Schema-Engine für `prisma migrate deploy`
# - das CLI-Bundle und prisma_schema_build_bg.wasm, weil die CLI das Schema damit liest
#
# Entfällt: weitere Plattform-Engines, die zweite Kopie der Query-Engine,
# WASM-Engines der anderen Datenbanken, Prisma Studio und Source Maps
# unter node_modules. Die Laufzeit lädt die Maps nicht.
set -eu

root=${1:?Deploy-Verzeichnis fehlt}
cd "$root"

query=$(find node_modules \( -type f -o -type l \) -name 'libquery_engine-debian-openssl-3.0.x.so.node' | head -n 1)
schema=$(find node_modules \( -type f -o -type l \) -name 'schema-engine-debian-openssl-3.0.x' | head -n 1)

if [ -z "$query" ] || [ -z "$schema" ]; then
  echo "Prisma-Engine für debian-openssl-3.0.x fehlt." >&2
  find node_modules \( -type f -o -type l \) \( \
    -name 'libquery_engine-*' -o \
    -name 'schema-engine-*' -o \
    -name 'query-engine-*' \
  \) -print >&2 || true
  exit 1
fi

mkdir -p prisma-engines
# -L folgt Symlinks aus dem pnpm-Store, damit die Datei im Image wirklich liegt.
cp -L "$query" prisma-engines/libquery_engine-debian-openssl-3.0.x.so.node
cp -L "$schema" prisma-engines/schema-engine-debian-openssl-3.0.x
chmod 755 prisma-engines/libquery_engine-debian-openssl-3.0.x.so.node
chmod 755 prisma-engines/schema-engine-debian-openssl-3.0.x

find node_modules \( -type f -o -type l \) \( \
  -name 'libquery_engine-*' -o \
  -name 'query-engine-*' -o \
  -name 'schema-engine-*' \
\) -delete

rm -rf \
  node_modules/prisma/build/public \
  node_modules/prisma/build/xdg-open \
  node_modules/prisma/prisma-client

set --
for dir in node_modules/prisma node_modules/@prisma node_modules/.pnpm node_modules/.prisma; do
  if [ -d "$dir" ]; then
    set -- "$@" "$dir"
  fi
done
find "$@" -type f \( \
  -name '*.map' -o \
  -name 'query_engine_bg.*' -o \
  -name 'query_compiler_bg.*' -o \
  -name 'schema_engine_bg.wasm' \
\) -delete

# Optional peer der CLI. Das Bundle lädt das Paket nicht, es gibt kein prisma.config.ts.
if [ -d node_modules/.pnpm ]; then
  find node_modules/.pnpm -maxdepth 1 -type d -name 'typescript@*' -exec rm -rf {} +
  find node_modules -type l -name typescript -delete
fi

test -s prisma-engines/libquery_engine-debian-openssl-3.0.x.so.node
test -s prisma-engines/schema-engine-debian-openssl-3.0.x
test -x prisma-engines/schema-engine-debian-openssl-3.0.x
test -f node_modules/prisma/build/index.js
test -f node_modules/prisma/build/prisma_schema_build_bg.wasm
test -f node_modules/.prisma/client/default.js

left=$(find node_modules \( -type f -o -type l \) \( \
  -name 'libquery_engine-*' -o \
  -name 'schema-engine-*' -o \
  -name 'query-engine-*' \
\) | wc -l)
test "$left" -eq 0

echo "Prisma nach dem Aufräumen:"
ls -lh prisma-engines
du -sh node_modules/prisma node_modules/@prisma node_modules/.prisma prisma-engines 2>/dev/null || true
