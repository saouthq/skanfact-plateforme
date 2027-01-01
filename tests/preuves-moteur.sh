# Le moteur des preuves, lu par tests/preuves.sh (qui n'en est que la liste) : copier le dépôt, y remettre un défaut, jouer
# l'essai qui doit tomber, dire le verdict. Ses propres essais : tests/commun/partage-des-preuves.test.ts.
#
# (01/01/2027) L'essai visé se joue SEUL quand c'est plus court : quinze mille preuves rejouaient chacune leur fichier entier,
# et une mise en ligne attendait quatre heures et demie. Deux gardes, pour prouver autant qu'avant :
#   - le témoin : avant les preuves d'un essai, il se joue seul et SANS défaut. S'il ne passe pas (il compte sur ceux qui le
#     précèdent), il serait rouge pour n'importe quel défaut : ses preuves jouent alors le fichier entier ;
#   - une preuve muette avec l'essai seul se rejoue avec le fichier entier, qui fait foi.
set -u
ICI="$(cd "$(dirname "$0")/.." && pwd)"
: "${PG_ADMIN:?PG_ADMIN manque (adresse d'un compte d'administration PostgreSQL)}"
ok=0; ko=0; rang=0; sautees=0; seules=0; temoins=0
groupe=1; groupes=1
if [ -n "${PARTIE:-}" ]; then
  if ! [[ "$PARTIE" =~ ^([0-9]+)/([0-9]+)$ ]] || [ "${BASH_REMATCH[1]}" -lt 1 ] || [ "${BASH_REMATCH[1]}" -gt "${BASH_REMATCH[2]}" ]; then
    echo "PARTIE=$PARTIE ne va pas : k/n, avec 1 ≤ k ≤ n" >&2; exit 2
  fi
  groupe="${BASH_REMATCH[1]}"; groupes="${BASH_REMATCH[2]}"
  export SKANFACT_TEST_GROUPE="$groupe"
fi
# Le plan : le rang de chaque preuve à jouer ici, son lot (les preuves d'un même essai), et s'il se joue seul.
declare -A LOT SEUL TEMOIN MIEN
plan="${PLAN:-}"
if [ -z "$plan" ]; then
  plan="$(mktemp)"; trap 'rm -f "$plan"' EXIT
  (cd "$ICI" && node outils/rangement/partage.ts "$groupe/$groupes") > "$plan" || { echo "le partage des preuves a échoué" >&2; exit 2; }
fi
while IFS=$'\t' read -r r l s; do LOT[$r]="$l"; SEUL[$r]="$s"; done < "$plan"

copier() { # une copie du dépôt, sans dist/ : les photos des tests d'écran (18 Mo), qu'aucun test ne lit
  local copie; copie="$(mktemp -d)"
  (cd "$ICI" && tar --exclude=node_modules --exclude=.git --exclude=./dist -cf - .) | (cd "$copie" && tar -xf -)
  ln -s "$ICI/node_modules" "$copie/node_modules"
  # Les fichiers de travail de vitest restent dans la copie, effacée ensuite (sinon ils
  # s'entassent dans /tmp : environ 500 Ko par lancement).
  mkdir -p "$copie/.tmp"
  echo "$copie"
}

# Le verdict : 0, le test visé est tombé ; 1, il a tourné et il est resté vert ; 2, il n'a pas tourné (pas de
# résultat, ou un fichier qui a planté avant lui).
jouer() { # copie, fichiers d'essais, test visé, motif de l'essai seul (vide : les fichiers entiers)
  rm -f "$1/resultat.json"
  # Un chemin par ligne, sans espace : le découpage de $2 est voulu.
  # shellcheck disable=SC2086
  (cd "$1" && TMPDIR="$1/.tmp" ${ESSAIS:-npx vitest run} $2 ${4:+-t "$4"} --reporter=json --outputFile=resultat.json >/dev/null 2>&1)
  python3 - "$1/resultat.json" "$3" <<'EOF'
import json, sys
try: r = json.load(open(sys.argv[1]))
except Exception: sys.exit(2)
vus = [(t['title'], t['status']) for f in r['testResults'] for t in f['assertionResults'] if sys.argv[2] in t['title']]
if any(s == 'failed' for _, s in vus): sys.exit(0)
sys.exit(1 if any(s == 'passed' for _, s in vus) else 2)
EOF
}

prouver() { # défaut, fichier, avant, après, test qui doit tomber
  local nom="$1" fichier="$2" avant="$3" apres="$4" attendu="$5"
  rang=$((rang+1))
  local lot="${LOT[$rang]:-}"
  [ -n "$lot" ] || return 0
  # Des files côte à côte : la première arrivée prend le lot, et le garde.
  if [ -n "${TIROIR:-}" ]; then
    if [ -z "${MIEN[$lot]:-}" ]; then if mkdir "$TIROIR/$lot" 2>/dev/null; then MIEN[$lot]=oui; else MIEN[$lot]=non; fi; fi
    [ "${MIEN[$lot]}" = oui ] || return 0
  fi
  local copie; copie="$(copier)"
  # Seuls les fichiers qui contiennent le titre visé sont rejoués (ses apostrophes y sont échappées) :
  # TOUS ceux qui le contiennent, car deux fichiers peuvent porter la même phrase (ne rejouer que le
  # premier a laissé verts des défauts que l'autre attrapait) ; s'il n'est trouvé nulle part, toute
  # la suite.
  local cible; cible="$(python3 - "$copie/tests" "$attendu" <<'EOF'
import sys, pathlib
racine, titre = sys.argv[1], sys.argv[2]
for f in sorted(pathlib.Path(racine).rglob('*.test.ts')):
    texte = f.read_text(encoding='utf-8')
    if titre in texte or titre.replace("'", "\\'") in texte:
        print(f.relative_to(pathlib.Path(racine).parent))
EOF
)"
  # À une autre date, trois fichiers ne se jouent pas (.github/horloge/essais.sh) : leurs preuves non plus.
  if [ -n "${ESSAIS:-}" ] && ! grep -qvE '^tests/(bureau/|web/leger\.|exploitation/archivage\.)' <<< "$cible"; then sautees=$((sautees+1)); rm -rf "$copie"; return 0; fi
  # Le témoin, une fois par lot, dans une copie à lui.
  local verdict motif=""
  if [ "${SEUL[$rang]}" = 1 ] && [ -n "$cible" ]; then
    motif="$(python3 -c 'import re, sys; print(re.escape(sys.argv[1]).replace("\\ ", " "))' "$attendu")"
    if [ -z "${TEMOIN[$lot]:-}" ]; then
      local saine; saine="$(copier)"; temoins=$((temoins+1))
      verdict=0; jouer "$saine" "$cible" "$attendu" "$motif" || verdict=$?
      rm -rf "$saine"
      if [ "$verdict" -eq 1 ]; then TEMOIN[$lot]=vert
      else TEMOIN[$lot]=non; echo "PAS SEUL      « $attendu » ne passe pas sans ceux de son fichier : ses preuves les jouent tous"; fi
    fi
    [ "${TEMOIN[$lot]}" = vert ] || motif=""
  fi
  # Plusieurs retouches à la fois : fichiers, avants et après séparés par « ||| ». Un défaut qui ne se pose pas (son
  # motif absent de la copie) ne prouve rien : la preuve échoue, sans jouer le test (vu le 05/10/2026 : une copie prise
  # pendant une reconstruction des écrans, le test tombé pour une autre raison, compté « prouvée »).
  if ! python3 - "$copie" "$fichier" "$avant" "$apres" <<'EOF'
import sys
racine, fichiers, avants, apres = sys.argv[1:5]
fichiers, avants, apres = fichiers.split('|||'), avants.split('|||'), apres.split('|||')
if len(fichiers) == 1: fichiers = fichiers * len(avants)
for f, a, b in zip(fichiers, avants, apres):
    p = racine + '/' + f
    s = open(p, encoding='utf-8').read()
    assert s.count(a) == 1, f"motif introuvable ou multiple dans {p} : {a!r}"
    open(p, 'w', encoding='utf-8').write(s.replace(a, b))
EOF
  then
    echo "NON PROUVÉE   $nom → le défaut ne se pose pas dans la copie"; ko=$((ko+1))
    if [ -n "${GITHUB_ACTIONS:-}" ]; then m="$nom → le défaut ne se pose pas"; echo "::error title=Preuve non prouvée::${m//%/%25}"; fi
    rm -rf "$copie"; return 0
  fi
  # Seul « resté vert » dit un trou du test ; « pas tourné » se rejoue une fois, puis se dit tel quel (le 09/12/2026, une
  # preuve comptée « reste vert » en CI tombait 5 fois sur 5 sur place : le fichier n'avait pas tourné). (24/12/2026)
  # « Resté vert » se rejoue aussi, deux fois au plus : sur dix mille preuves, deux essais d'écran gagnés de vitesse par la
  # page retenaient une version entière. Tombé au second passage, le défaut est attrapé, et l'essai est nommé pour être
  # raffermi. L'essai seul n'a qu'un passage ; ensuite, son fichier entier.
  local essai vert=0 seul
  for essai in 1 2 3; do
    seul=""; [ "$essai" -eq 1 ] && seul="$motif"
    verdict=0; jouer "$copie" "$cible" "$attendu" "$seul" || verdict=$?
    if [ "$verdict" -eq 0 ]; then [ -n "$seul" ] && seules=$((seules+1)); break; fi
    [ "$verdict" -eq 1 ] && [ -z "$seul" ] && vert=1
    [ "$verdict" -eq 2 ] && [ "$essai" -ge 2 ] && break
  done
  if [ "$verdict" -eq 0 ]; then echo "PROUVÉE       $nom → « $attendu » tombe"; ok=$((ok+1))
    if [ "$vert" -eq 1 ]; then echo "À RAFFERMIR   $nom : l'essai est d'abord resté vert (passage $essai)"
      if [ -n "${GITHUB_ACTIONS:-}" ]; then m="$nom → « $attendu » d'abord resté vert"; echo "::warning title=Essai à raffermir::${m//%/%25}"; fi
    fi
  else
    local dit="reste vert"; [ "$verdict" -eq 2 ] && dit="n'a pas tourné"
    echo "NON PROUVÉE   $nom → « $attendu » $dit"; ko=$((ko+1))
    # Sur GitHub, une annotation aussi : tests/verdict-github.sh la lit sans le journal complet.
    if [ -n "${GITHUB_ACTIONS:-}" ]; then m="$nom → « $attendu » $dit"; echo "::error title=Preuve non prouvée::${m//%/%25}"; fi
  fi
  rm -rf "$copie"
}

finir() { # le bilan : une preuve muette, ou une preuve prévue et pas jouée, fait échouer le tout
  local faites=$((ok + ko + sautees))
  echo; echo "$ok preuves faites, $ko non prouvées${PARTIE:+ (groupe $PARTIE)}${FILE:+ (file $FILE)} ; $seules par leur essai joué seul, $temoins témoins, $((SECONDS / 60)) min."
  # Des files côte à côte laissent leur compte à qui les a lancées (tests/preuves-paralleles.sh).
  if [ -n "${TIROIR:-}" ]; then echo "$faites" > "$TIROIR/compte-${FILE:-1}"
  elif [ "$faites" -ne "${#LOT[@]}" ]; then echo "NON PROUVÉE   $faites preuves jouées sur ${#LOT[@]} prévues"; exit 1; fi
  [ "$ko" -eq 0 ]; exit
}
