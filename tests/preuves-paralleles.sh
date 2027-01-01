#!/bin/bash
# Les preuves (tests/preuves.sh) en GROUPES files côte à côte sur une machine : chacune a sa propre base de test, et se sert
# lot par lot dans le même plan (outils/rangement/partage.ts) : aucune n'attend les autres. Mêmes restrictions possibles
# (SEULES, FICHIERS, NOMS, ENTIERS) ; PARTIE=k/n, la part de la k-ième machine sur n (GitHub).
#
#   PG_ADMIN=postgres://… bash tests/preuves-paralleles.sh        (4 files)
#   GROUPES=3 PG_ADMIN=postgres://… bash tests/preuves-paralleles.sh
#
# Chaque ligne s'écrit dès qu'elle se sait. Une preuve muette, une file arrêtée avant sa fin ou une preuve que personne n'a
# jouée fait échouer le tout.
set -u
ICI="$(cd "$(dirname "$0")/.." && pwd)"
: "${PG_ADMIN:?PG_ADMIN manque (adresse d'un compte d'administration PostgreSQL)}"
GROUPES="${GROUPES:-4}"; PREMIERE_BASE="${PREMIERE_BASE:-1}"
dossier="$(mktemp -d)"; trap 'rm -rf "$dossier"' EXIT
mkdir "$dossier/lots"
(cd "$ICI" && node outils/rangement/partage.ts "${PARTIE:-1/1}") > "$dossier/plan" || { echo "le partage des preuves a échoué" >&2; exit 2; }
pids=()
for k in $(seq 1 "$GROUPES"); do
  PARTIE="" PLAN="$dossier/plan" TIROIR="$dossier/lots" FILE="$k" SKANFACT_TEST_GROUPE="$((PREMIERE_BASE + k - 1))" bash "$ICI/tests/preuves.sh" &
  pids+=("$!")
done
ko=0
for p in "${pids[@]}"; do wait "$p" || ko=1; done
faites=0
for k in $(seq 1 "$GROUPES"); do
  if [ -s "$dossier/lots/compte-$k" ]; then faites=$((faites + $(cat "$dossier/lots/compte-$k"))); else echo "NON PROUVÉE   la file $k s'est arrêtée avant la fin"; ko=1; fi
done
prevues="$(grep -c . "$dossier/plan")"
echo; echo "$faites preuves jouées sur $prevues${PARTIE:+ (part $PARTIE)}, en $GROUPES files, $((SECONDS / 60)) min."
if [ "$faites" -ne "$prevues" ]; then echo "NON PROUVÉE   $((prevues - faites)) preuves prévues n'ont pas été jouées"; ko=1; fi
exit "$ko"
