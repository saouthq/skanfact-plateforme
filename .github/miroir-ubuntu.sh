#!/usr/bin/env bash
# (1.356.0) Le miroir d'Ubuntu des machines de GitHub (azure.archive.ubuntu.com) ne se résolvait plus le 11/11/2026 : six
# envois de suite sont tombés sur l'installation du navigateur des tests — trente minutes chacun, trois essais d'apt —
# sans qu'un seul test ait tourné. Quand ce nom ne se résout pas, apt passe aux miroirs officiels : on le retire de la
# liste des miroirs (/etc/apt/apt-mirrors.txt, que lisent les sources des machines de GitHub) et des sources écrites en
# clair. Quand il se résout, rien ne change.
#
# (1.390.301) Le 16/12/2026, le dépôt de Microsoft (packages.microsoft.com) a répondu 403 à apt : « apt-get update »
# échouait, et avec lui l'installation du navigateur, avant le moindre test. Aucun des paquets que nous installons
# (dépendances de Chromium, xmllint, Poppler, Xvfb, age) ne vient de ce dépôt : on retire ses sources, toujours.
set -u
for f in /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
  [ -f "$f" ] || continue
  if grep -q 'packages\.microsoft\.com' "$f"; then sudo rm -f "$f"; echo "Source retirée : $f"; fi
done
if getent hosts azure.archive.ubuntu.com >/dev/null 2>&1; then exit 0; fi
echo "::warning title=Miroir d'Ubuntu::azure.archive.ubuntu.com ne se résout pas : apt passe aux miroirs officiels."
for f in /etc/apt/apt-mirrors.txt /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
  [ -f "$f" ] || continue
  sudo sed -i -e '/azure\.archive\.ubuntu\.com.*priority:/d' -e 's#azure\.archive\.ubuntu\.com#archive.ubuntu.com#g' "$f"
done
exit 0
