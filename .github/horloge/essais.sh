#!/usr/bin/env bash
# Les essais, comme si on était HEURES plus tard : le serveur, les essais et les pages (docs/mise-en-ligne.md, E1 bis). La base doit déjà y vivre
# (.github/horloge/postgres.sh, ou PG_ADMIN). Usage : HEURES=148 bash .github/horloge/essais.sh [ce qu'on passerait à vitest]
# Deux choses restent dehors : la coque de bureau (un navigateur sous libfaketime rampe) et tests/web/leger.test.ts, qui se mesure en temps (la connexion lente qu'il imite
# y est quatre fois plus lente, même sans décalage). L'heure d'un fichier, elle, reste la vraie : un essai qui la lit la pose lui-même (fs.utimesSync).
set -euo pipefail
ici=$(cd "$(dirname "$0")" && pwd)
heures=${HEURES:-$(cat "$ici/heures")}
decalage=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1
[ -f "$decalage" ] || { echo "libfaketime n'est pas installé : apt-get install faketime" >&2; exit 1; }
export HORLOGE_MS=$((heures * 3600000)) NODE_OPTIONS="--import $ici/navigateur.mjs"
export FAKETIME="+${heures}h" DONT_FAKE_MONOTONIC=1 FAKETIME_DONT_FAKE_MONOTONIC=1 NO_FAKE_STAT=1
echo "les essais vivent le $(LD_PRELOAD="$decalage" date '+%d/%m/%Y à %H:%M')"
LD_PRELOAD="$decalage" npx vitest run --exclude 'tests/bureau/**' --exclude tests/web/leger.test.ts "$@"
