# Les schémas TEJ « Retenues à la source » v1.0 — pour les tests seulement

Les trois fichiers sont ceux que l'administration fiscale tunisienne publie avec le cahier des charges « Retenues à la
source » de septembre 2026 (jibaya.tn, lus le 24/12/2026) :

- `TEJDeclarationRS_v1.0.xsd` : le fichier d'un mois (il inclut les deux autres par leur nom) ;
- `TEJRSCodesOperations_v1.0.xsd` : les codes des natures de retenue ;
- `TEJISOPaysDevises.xsd` : les pays et les devises. Le fichier publié ne se lit pas : il porte une balise
  `</xs:enumeration>` de trop après la roupie indonésienne (ligne 1580). Elle est retirée ici, et rien d'autre.

Ils ne servent qu'aux tests (`tests/moteur/tej-1390-416.test.ts` les fait relire par `xmllint`) : le serveur ne les
charge jamais. Le jour où l'administration publie une nouvelle version, on remplace ces fichiers et on relance les tests.
Le cahier des charges lui-même (un PDF officiel) ne se met pas dans le dépôt.
