#!/bin/sh
# Garde-fou : échoue si un fichier hors de cold-exit/ diffère de la version d'origine du dépôt.
# À lancer avant chaque commit de Cold Exit.
set -e
cd "$(git rev-parse --show-toplevel)"
base="${1:-6d3937c}"
if [ -n "$(git status --porcelain -- . ':!cold-exit')" ] || ! git diff --quiet "$base" -- . ':!cold-exit'; then
  echo "ATTENTION : des fichiers de Last Lap ont changé." >&2
  git status --porcelain -- . ':!cold-exit' >&2
  git diff --stat "$base" -- . ':!cold-exit' >&2
  exit 1
fi
echo "Last Lap est intact (identique au commit $base)."
