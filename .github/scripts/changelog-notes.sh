#!/usr/bin/env bash
# Liest den Abschnitt einer Anwendungsversion aus CHANGELOG.md.
# stdout: der Abschnitt ohne Überschrift, ohne führende oder folgende Leerzeilen.
# Exit 2, wenn der Abschnitt fehlt oder leer ist.
set -eu

version="${1:?Version fehlt}"
changelog="${2:-CHANGELOG.md}"

if [ ! -f "$changelog" ]; then
  echo "Changelog ${changelog} fehlt." >&2
  exit 2
fi

notes=$(
  awk -v ver="$version" '
    $1 == "##" && $2 == ver { grab = 1; next }
    grab && $1 == "##" { exit }
    grab { print }
  ' "$changelog"
)

notes=$(printf '%s\n' "$notes" | sed -e '/./,$!d' -e :a -e '/^\n*$/{$d;N;ba' -e '}')

if [ -z "$notes" ]; then
  echo "Kein Changelog-Abschnitt für ${version}." >&2
  exit 2
fi

printf '%s\n' "$notes"
