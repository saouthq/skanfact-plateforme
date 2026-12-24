# Les schémas de la liasse fiscale — pour les tests seulement

Les fichiers sont ceux que l'administration fiscale tunisienne publie avec le cahier technique du dépôt de la liasse par
fichier (jibaya.tn, décembre 2023, lus le 24/12/2026), tels quels :

- `F6001.xsd` (l'actif), `F6002.xsd` (les capitaux propres et les passifs), `F6003.xsd` (l'état de résultat),
  `F6004.xsd` (les flux de trésorerie, « modèle autorisé » : le fichier publié s'appelle `F6004-MODELE-AUT.xsd`),
  `F6005.xsd` (le tableau du résultat fiscal) ;
- `Entete.xsd` et `Typescommuns.xsd`, que les cinq autres incluent.

Ils ne servent qu'aux tests (`tests/moteur/liasse-1390-420.test.ts`) : le serveur ne les charge jamais. L'essai compare
les totaux de `moteur/liasse-cadre.ts` aux formules écrites dans ces schémas, et fait relire nos fichiers par `xmllint`.
Trois retouches se font au moment du test, dans une copie :

- trois schémas incluent les fichiers communs par un chemin de la machine de l'administration
  (`file:///home/oracle/…`) : la copie les inclut par leur nom ;
- `F6005.xsd` choisit le type d'un résultat (bénéfice ou perte) avec `xsd:alternative`, une règle de la version 1.1
  que `xmllint` ne connaît pas : la copie porte directement le type que l'attribut `resultat` du fichier désigne ;
- les règles de contrôle (`xsd:assert`, 1.1 elles aussi : un total et ses lignes, le net et son brut, la trésorerie
  d'ouverture et celle de la clôture d'avant, les cas du résultat fiscal) sortent de la copie, et l'essai les joue
  lui-même (`tests/moteur/regles-xsd.ts`), sans celles que l'administration a mises en commentaire.

Le jour où l'administration publie une nouvelle version, on remplace ces fichiers et on relance les tests. Le cahier
technique lui-même (un PDF officiel) ne se met pas dans le dépôt.
