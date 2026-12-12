# Essai B : rapport (mis à jour après novembre 2026)

*Hatem, expert-comptable à Tunis qui garde Sage, et sa cliente Dar Jerba SARL (traiteur à Houmt Souk). Dev.skanfact.tn, données inventées, joué à l'écran. Version après novembre ; elle sera complétée mois par mois.*

## 1. Le verdict (cinq lignes)

1. **Les montants sont fiables** : tout ce qui sort (livre-journal, FEC, balance, déclaration) retombe au millime sur un calcul à la main, et ce que Hatem importe de Sage entre sans perte.
2. **Mais Hatem ne peut pas encore travailler à côté de Sage sans effort quotidien** : SkanFact écrit sur son propre plan (411, 401, 4366, 706, 532…), pas sur celui du cabinet, et les tiers de ses fichiers sortent avec des codes fabriqués : un import dans Sage créerait 9 comptes sur 13 qu'il n'a pas.
3. Il pourrait **tenir un dossier en parallèle** (saisir les pièces, valider, déclarer) et refaire un reclassement par OD chaque mois ; il ne le fera pas pour 70 dossiers.
4. Samia (la cliente) trouve vite ses repères : factures, avoir, retenue, règlements, envoi de photos à son cabinet avec un suivi clair.
5. S'il y avait **une table de correspondance des comptes**, un import de plan et de tiers, et un FEC aux codes de Sage, Hatem dirait « on peut essayer sur dix dossiers ».

## 2. Les dix choses à corriger d'abord (pour un cabinet qui garde Sage)

1. **Correspondance des comptes** : une table « compte de SkanFact → compte du plan du dossier », appliquée aux écritures automatiques (ventes, banque, achats, TVA, retenue), au lieu de 411/401/4366/4367/706/532 écrits en dur.
2. **Import du plan comptable** du cabinet (code, intitulé, nature) au même endroit que la balance d'ouverture ; **un seul plan par dossier**, sans doublon « 411 / 41100000 ».
3. **Reprise des tiers** : fiches (code Sage conservé, type client/fournisseur, matricule, collectif) et **soldes par tiers** (balance auxiliaire), côté cabinet **et** côté entreprise (créances et dettes d'avant). Aujourd'hui « Te doivent : 0,000 ».
4. **FEC et exports aux codes de Sage** : collectif + code auxiliaire d'origine, jamais `401POISSONNERIE` ; une ligne d'achat sans tiers est un défaut.
5. **Import d'écritures avec correspondance des colonnes** (comme clients et catalogue) : MONTANT/SENS, JJMMAA, titres différents.
6. **Exports Excel (.xlsx)**, ligne de total en bas de la balance, cellules vides au lieu de « 0,000 », et **dire dans le fichier et à l'écran quel filtre et quelle période** ont été exportés.
7. **Parcours « je reprends un dossier de Sage »** : demander dès la création le début de mission (aujourd'hui janvier par défaut, d'où des « retards » faux), le solde de la banque, et chaîner : plan, tiers, balance, cumul des mois d'avant.
8. **Un règlement en espèces va en caisse** : créer la caisse d'office ou avertir que l'espèce n'est pas de la banque.
9. **Garde-fou entre la photo et la saisie** (fournisseur, numéro, montant) et possibilité de « changer de justificatif » ; la lecture IA doit marcher sur dev pour être jugée.
10. **Import des clients/fournisseurs : une colonne TYPE**, et la fiche du client prérempli par la fiche du cabinet (adresse, CNSS, gérante).

## 3. Ce qui donne envie (à garder et à montrer)

- **Pièces reçues** (cabinet) : photo en grand, un bouton « Saisir l'achat », la réponse à la cliente sur la page.
- **Aperçus d'import qui disent tout avant d'écrire** (« 4 pièces nouvelles, elles entreront en brouillard, rien n'est supprimé »).
- **Messages d'erreur précis et dits en français simple** (RIB, date illisible, compte inconnu).
- **La déclaration du mois** : chaque case du portail, « d'où ça vient », « À VÉRIFIER » dit tel quel.
- **Le suivi en 5 étapes** d'une photo envoyée par la cliente à son cabinet.
- Les totaux qui tombent juste, partout, au millime.
- **Le relevé de banque** : colonnes reconnues, rapprochement d'office, et le chiffre de preuve « Écart expliqué au millime » au pied de la page.

## 4. Face à Sage (avis du personnage, pas des faits)

- **Mieux** : la cliente et le cabinet sur les mêmes données, sans fichiers à s'échanger ; les imports qui disent ce qu'ils vont faire ; la validation par mois et l'ordre des gestes.
- **Manque** : le plan du cabinet, ses codes de tiers, ses journaux (AC/VT/BQ/AN/OD fixes), un export Excel, un paramétrage fait une fois qui vaut pour tous les mois.
- **Surprend** : un expert qui n'a rien à décider doit quand même passer par le brouillard et les validations du mois ; le tutoiement chez un cabinet.

## 5. Les défauts de la semaine, regroupés par écran

*(Détail dans `jour-1.md` et `mois-2026-11.md`.)*

- **Création du dossier / fiche** : début de mission par défaut en janvier ; fiche de l'entreprise non préremplie par celle du cabinet ; fenêtre « Première fois sur cet écran » qui couvre la fiche.
- **Plan et comptes** : pas d'import de plan ; deux plans côte à côte ; écritures automatiques sur les comptes de SkanFact.
- **Tiers** : pas d'import de tiers au cabinet ; entreprise sans soldes d'avant ; import clients sans colonne type ni code.
- **Livre-journal / FEC / balance** : export qui suit un filtre silencieux ; tiers du FEC fabriqués ; zéros écrits ; pas d'Excel ; pas de total en balance CSV.
- **Imports d'écritures** : pas de correspondance de colonnes.
- **Banque / règlements** : espèces rattachées à la banque.
- **Pièces reçues / saisie** : pas de contrôle photo/saisie ; lecture IA indisponible sur dev ; timbre dans la charge (À VÉRIFIER) ; grille qui concatène un compte.
- **Déclaration** : bandeau « 4366 créditeur de 1 746,092 » inexpliqué (à vérifier).
- **Recherche** : « plan comptable », « Sage », « journaux » ne mènent à rien d'utile.

*Pas encore couvert : paie des saisonniers, grand livre, téléphone, connexion par application d'authentification, droits d'un collègue, clôture de l'exercice, décembre à mars.*

---

## Mise à jour après décembre 2026

*(Voir `mois-2026-12.md`. Limite : le serveur est au 12/12/2026, donc ni clôture, ni 2027 n'ont pu être jouées.)*

**Le verdict ne change pas, il se précise.** Les montants restent exacts partout (paie, bilan, résultat, grand livre, export multi-clients : tout recompté au millime, voir le journal). Ce qui sépare encore Hatem de SkanFact, c'est la **correspondance des comptes et des tiers** (voir les points 1 à 4 ci-dessus), pas la fiabilité. Deux nouveautés plaident pour lui : l'**export des écritures de tous les clients** (il fait ce que Hatem demande depuis le jour 1, avec un avertissement honnête) et la **double vérification** à application, bien conçue.

### À ajouter à la liste des choses à corriger

11. **Double vérification** : l'imposer (ou proposer fortement) aux comptes de cabinet ; aujourd'hui « Mot de passe seul » par défaut, y compris pour la cliente sur un nouvel appareil.
12. **Reprise des salariés par fichier** (pas seulement coller), avec les titres d'un export de paie courant (`SALAIRE_BRUT`, `DATE_EMBAUCHE`, `N_CNSS`…).
13. **Fausse alerte de numérotation** entre séries d'années (« La date précède FAC-2027-001 »).
14. **Immobilisations reprises de Sage** : un contrôle qui sache que les amortissements viennent d'un autre logiciel (« biens sans fiche ») pour ne pas pousser à doubler les dotations.

### À ajouter à ce qui donne envie

- L'**export des écritures de tous les clients** (période, avertissements, colonne État).
- La **double vérification par application**, 10 codes de secours, test d'appareil nouveau.
- Les **contrôles de clôture** qui disent ce qui manque sans bloquer.
- Le **cloisonnement de l'assistante** (rien tant qu'on ne lui confie pas, « Enregistrer en brouillard » seulement).

### Pas encore couvert

Clôture réelle de l'exercice, à-nouveaux 2027, liasse, attestations de retenue, janvier à mars 2027, cabinet de 70 dossiers (volume réel de la liste), bulletins en PDF, déclaration CNSS du trimestre, droits « validation » d'un collègue, dépense en espèces de la cliente, lecture de la pièce par l'IA (indisponible sur dev). Le relevé de banque a été joué (voir `mois-2026-11.md`, « Complément »).


---

## Mise à jour après le début de janvier 2027 (horloge au 02/01/2027)

*(Voir `mois-2027-01.md`.)* Février et mars n'ont pas été joués ; la clôture de 2026 et la reprise en 2027 l'ont été.

**Le verdict reste : les montants sont justes, les noms et les comptes ne le sont pas.** La clôture, les à-nouveaux et la déclaration de TVA retombent sur mes calculs (résultat 2026 : 4 703,806 ; amortissements reportés exacts ; TVA des deux dossiers hors SkanFact identique à la main). En revanche, **les à-nouveaux écrasent les intitulés de Hatem** et n'affectent pas le résultat. Les corrections de `dev` ont réglé le doublon 411/41100000 dans la grille, le détail par tiers de la balance d'ouverture, le début de mission et « Protège ton compte ».

### À ajouter à la liste des choses à corriger

15. **À-nouveaux : conserver les intitulés du plan du dossier** (au lieu de ceux du plan de référence), jamais le même nom pour trois comptes différents.
16. **Clôture : proposer l'affectation du résultat** (reports, réserve légale, dividendes) et citer le stock final et les charges à payer dans la liste « avant de clôturer ».
17. **Imports : dire dans quel dossier on écrit** (nom du dossier dans la fenêtre d'aperçu et dans le bouton « Importer »), pouvoir supprimer des brouillons en lot, et refuser une balance au 31/12/2025 pour un livre 2027.
18. **Rapprochement d'un dossier sans pièces SkanFact** : proposer la facture par montant (et par montant moins retenue), lettrer, accepter plus de deux lignes.
19. **Côté cliente** : afficher les dettes fournisseurs saisies par le cabinet (« Tu dois 0,000 » est faux).

### À ajouter à ce qui donne envie

- La **preuve de complétude du relevé** (« Début + mouvements ne donne pas la fin ») : elle a attrapé une vraie ligne manquante.
- La **fenêtre de clôture** (réouvrable avec motif) et les **à-nouveaux en brouillard** à relire.
- Créer un dossier tenu pour un client sans SkanFact : 39 secondes, aucun e-mail.

### Pas encore couvert

Février et mars 2027 ; fin de l'essai de 30 jours ; paie et stock des deux dossiers hors SkanFact ; exports comparés de ces deux dossiers.

### Ajouts du 31/01/2027

- **Mieux que prévu** : la **fin d'essai** (lecture seule, tout s'exporte, offre à choisir) ; la **réouverture d'un exercice avec motif** et les **à-nouveaux complémentaires** quand l'exercice change après coup (tout a été joué : rouvrir → écriture d'affectation du résultat → reclôturer → deux comptes listés → pièce AN-2027-C2) ; **les attestations de retenue** à recevoir, côté cliente.
- **À corriger en plus** : 20. **L'accueil de la cliente doit refléter ce que fait le cabinet** (CNSS déjà préparée, mois déjà déclarés et clos, dettes fournisseurs saisies) ; 21. **La CNSS du trimestre doit signaler les mois sans bulletin** (octobre, novembre) ; 22. **Le cabinet qui continue de saisir pour une cliente dont l'essai est fini** : à trancher côté offre.
- **Question ouverte pour le modèle économique** : le cabinet écrit sans limite dans un dossier dont la cliente est en lecture seule.

### Ajouts du 02/02/2027 (voir `mois-2027-02.md`)

- **Les montants tiennent à chaque aller-retour** : FEC de 2026 recomposé ligne par ligne (413 856,063), 300 pièces importées et recomptées (1 150 371,857), aucune perte après rouvrir, reclôturer et ajuster.
- **À montrer à un cabinet** : les **touches de la grille redéfinissables** pour tout le cabinet (Entrée, Tab, F2, F4, Ctrl+Entrée), les cycles de révision par préfixes de comptes, le volume qui ne ralentit pas.
- **À corriger en plus** : 23. **Les champs « Compte » du guide d'écritures sont trop étroits** pour un plan à 8 chiffres.
- **Verdict mis à jour** : *un cabinet qui garde Sage peut tenir des dossiers dans SkanFact et en sortir des fichiers sûrs, mais il paie chaque mois (reclassement par OD, renommage, tiers sans codes) tant que SkanFact n'a pas une table de correspondance de comptes et de tiers.* Cette table est la chose à construire avant de vendre à ce cabinet.
