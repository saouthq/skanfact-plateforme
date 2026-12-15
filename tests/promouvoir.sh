#!/bin/bash
# Faire passer une version de `dev` à `main` (1.106.0 ; docs/mise-en-ligne.md, L). Le travail arrive sur `dev` ; `main`
# ne reçoit qu'une version dont la vérification de l'envoi (verifier.yml : tous les tests, les types, le lint et les
# preuves de son changement) est verte, quand la plus récente passe de TOUTES les preuves (la nuit, ou sur demande) est
# verte elle aussi, sur cette version ou une d'avant. (Skander, le 12/12/2026 : « à chaque mise en ligne on met plus
# d'une heure » : on n'attend plus trois heures et demie de preuves sur la version elle-même ; une nuit rouge bloque
# tout passage jusqu'à ce qu'elle soit réparée.) `main` n'est jamais réécrite : elle avance jusqu'à cette version.
#
#   bash tests/promouvoir.sh            la plus récente version de `dev` dont la vérification est verte
#   bash tests/promouvoir.sh <commit>   cette version-là (de `dev`)
#   ESSAI=1 bash tests/promouvoir.sh    dit ce qui se ferait, sans rien envoyer
#
# Code de sortie : 0 passée (ou déjà sur main) ; 1 refusée (la raison est dite) ; 2 GitHub ou git injoignable.
set -u
ICI="$(cd "$(dirname "$0")/.." && pwd)"
git -C "$ICI" fetch -q origin dev main || { echo "git fetch impossible" >&2; exit 2; }

sha="$(python3 - "${1:-}" <<'EOF'
import json, subprocess, sys
def api(chemin):
    r = subprocess.run(['curl', '-sS', '--fail', '-H', 'Accept: application/vnd.github+json',
                        f'https://api.github.com/repos/saouthq/skanfact-plateforme/{chemin}'], capture_output=True, text=True)
    if r.returncode: print(f'GitHub ne répond pas : {r.stderr.strip()}', file=sys.stderr); sys.exit(2)
    return json.loads(r.stdout)
if sys.argv[1]:
    print(sys.argv[1]); sys.exit(0)
# La plus récente version de `dev` dont la vérification de l'envoi est verte.
for r in api('actions/workflows/verifier.yml/runs?branch=dev&event=push&status=completed&per_page=30')['workflow_runs']:
    if r['conclusion'] == 'success':
        print(r['head_sha']); sys.exit(0)
print('Aucune version de dev n\'a une vérification verte.', file=sys.stderr); sys.exit(1)
EOF
)"
c=$?; [ $c -eq 0 ] || exit $c
sha="$(git -C "$ICI" rev-parse --verify -q "$sha^{commit}")" || { echo "Version inconnue : ${1:-}" >&2; exit 1; }
court="$(git -C "$ICI" log -1 --format='%h %s' "$sha")"

# Elle vient de `dev`, et `main` avance jusqu'à elle sans rien perdre.
git -C "$ICI" merge-base --is-ancestor "$sha" origin/dev || { echo "Refusée : $court n'est pas sur dev." >&2; exit 1; }
if git -C "$ICI" merge-base --is-ancestor "$sha" origin/main; then echo "Déjà sur main : $court."; exit 0; fi
git -C "$ICI" merge-base --is-ancestor origin/main "$sha" || { echo "Refusée : main a des versions que $court n'a pas (main ne se réécrit jamais)." >&2; exit 1; }

# La vérification de son envoi est finie et verte ; la plus récente passe de toutes les preuves est verte, et elle a
# vérifié cette version ou une d'avant (un ancêtre sur `dev`).
python3 - "$sha" "$ICI" <<'EOF' || exit $?
import json, subprocess, sys
sha, ici = sys.argv[1], sys.argv[2]
def api(chemin):
    r = subprocess.run(['curl', '-sS', '--fail', '-H', 'Accept: application/vnd.github+json',
                        f'https://api.github.com/repos/saouthq/skanfact-plateforme/{chemin}'], capture_output=True, text=True)
    if r.returncode: print(f'GitHub ne répond pas : {r.stderr.strip()}', file=sys.stderr); sys.exit(2)
    return json.loads(r.stdout)
manque = []
envois = api(f'actions/workflows/verifier.yml/runs?head_sha={sha}&event=push&per_page=10')['workflow_runs']
if not envois: manque.append("sa vérification n'a pas tourné")
elif envois[0]['status'] == 'completed' and envois[0]['conclusion'] != 'success': manque.append(f"sa vérification est {envois[0]['conclusion']}")
else:
    # (15/12/2026, Skander : « c'est la vérification GitHub qui prend autant de temps ») Les preuves du changement (~30 min)
    # disent si les tests sont solides, pas si l'application marche : la version part dès que tout le reste est vert, elles
    # finissent derrière. Une preuve déjà tombée refuse ; une qui tombe après se répare par un test, sans retirer la version.
    jobs = api(f"actions/runs/{envois[0]['id']}/jobs?per_page=100")['jobs']
    preuve = lambda j: j['name'].startswith('Preuves du changement')
    for j in jobs:
        if j['status'] == 'completed' and j['conclusion'] not in ('success', 'skipped'): manque.append(f"« {j['name']} » est {j['conclusion']}")
        elif j['status'] != 'completed' and not preuve(j): manque.append(f"« {j['name']} » tourne encore")
    if not any(not preuve(j) for j in jobs): manque.append("sa vérification n'a pas encore ses tests")
nuits = [r for r in api('actions/workflows/preuves-completes.yml/runs?event=workflow_dispatch&status=completed&per_page=30')['workflow_runs']
         if r['head_branch'] == 'dev' and r['conclusion'] in ('success', 'failure')]
if not nuits: manque.append("aucune passe de toutes les preuves n'est finie")
else:
    n = nuits[0]
    if n['conclusion'] != 'success':
        manque.append(f"la plus récente passe de toutes les preuves ({n['head_sha'][:7]}) est rouge : la réparer d'abord")
    elif subprocess.run(['git', '-C', ici, 'merge-base', '--is-ancestor', n['head_sha'], sha]).returncode:
        manque.append(f"la plus récente passe verte de toutes les preuves ({n['head_sha'][:7]}) n'est pas une version d'avant celle-ci")
if manque: print('Refusée : ' + ' ; '.join(manque) + '.', file=sys.stderr); sys.exit(1)
EOF

if [ -n "${ESSAI:-}" ]; then echo "Passerait sur main : $court."; exit 0; fi
git -C "$ICI" push -q origin "$sha:refs/heads/main" || { echo "L'envoi vers main a échoué." >&2; exit 2; }
echo "Passée sur main : $court."
