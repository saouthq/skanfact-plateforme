#!/usr/bin/env bash
# Une base PostgreSQL 16 jetable qui vit HEURES plus tard (port 5434) : son `now()` avance comme celui du serveur et des pages (docs/mise-en-ligne.md,
# E1 bis). L'heure est décalée par libfaketime (le paquet « faketime » d'Ubuntu) ; l'horloge de la machine, elle, ne bouge pas.
set -euo pipefail
heures=${HEURES:-$(cat "$(dirname "$0")/heures")}
bin=/usr/lib/postgresql/16/bin; dossier=/var/lib/postgresql/horloge
decalage=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1
[ -f "$decalage" ] || { echo "libfaketime n'est pas installé : apt-get install faketime" >&2; exit 1; }
postgres() { sudo -u postgres "$@"; }
postgres test -f "$dossier/PG_VERSION" || postgres "$bin/initdb" -D "$dossier" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
postgres env LD_PRELOAD="$decalage" FAKETIME="+${heures}h" DONT_FAKE_MONOTONIC=1 FAKETIME_DONT_FAKE_MONOTONIC=1 \
  "$bin/pg_ctl" -D "$dossier" -o '-p 5434' -l /tmp/pg-horloge.log -w start >/dev/null
echo "la base vit le $("$bin/psql" 'postgres://postgres@localhost:5434/postgres' -Atc 'select now()')"
