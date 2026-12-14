# Rapport — mission « Cabinet » (Sonia Mejri, expert-comptable)

*Production `app.skanfact.tn`, version affichée v1.390.256, le 14/12/2026. Un seul compte, des données inventées (5 dossiers : pâtisserie, menuiserie, pharmacie, transports, auto-école), aucun e-mail envoyé, aucun paiement. Le détail pas à pas est dans `journal.md`.*

## Verdict de Sonia

Sonia **continuerait**, et elle **paierait** : 3 dossiers gratuits puis 60 DT HT par dossier et par an (jamais plus de 1 990 DT HT par an), c'est presque donné pour ce que l'outil fait. En une heure elle a un cabinet, cinq dossiers, des balances reprises depuis des tableurs, des écritures saisies au clavier, un relevé de banque rapproché « au millime », une TVA préparée, une paie, une révision signée. Le tableau de bord, les échéances et le rapprochement bancaire sont **meilleurs que ce qu'elle connaît** ; les messages d'erreur disent ce qui est refusé, pourquoi, et quoi faire. L'application dit franchement ce qu'elle ne fait pas (aucun dépôt de déclaration, pas de facturation d'honoraires, aucun e-mail automatique) et marque « À VÉRIFIER » tout ce qui est fiscal.

Ce qui l'arrête, ce sont trois choses : **elle ne peut pas finir un exercice d'une société** (la liasse ne peut pas être déposée sur TEJ : il manque l'état des flux de trésorerie, les notes et les XML) ; **elle ne peut pas mesurer le temps passé par dossier**, alors que c'est sa question sur les « vingt dossiers sans y passer ses soirées » ; et **un double clic fabrique des doublons** (aucun retour pendant ~4 s, aucune garde). Avec ces trois points réglés, elle migre ses petits dossiers dès janvier. En l'état, elle tiendrait volontiers 20 petits dossiers (TVA mensuelle, banque, paie) mais finirait ses bilans ailleurs. Je n'ai pas gonflé le portefeuille à 20 pour ne pas augmenter la facture de production : estimation d'après 5 dossiers, environ 1 minute par TVA mensuelle une fois les écritures saisies, 10 s par facture au clavier, 6 min par relevé de 12 lignes.

## À corriger (du plus grave au moins grave)

1. **Liasse : dépôt impossible** — « il manque l'état des flux de trésorerie, les notes aux états financiers et les fichiers XML du dépôt TEJ » (Déclarer et clôturer › Liasse). *Bloquant* pour aller jusqu'au bout d'une clôture d'une société à l'IS. (Fiscal : À VÉRIFIER avec le détail des exigences TEJ.)
2. **Aucun suivi du temps par dossier** (ni chrono, ni feuille de temps, ni coût horaire réel) alors que l'honoraire mensuel est saisi sur la fiche. *Gênant* : impossible de savoir quels dossiers font perdre des soirées.
3. **Double clic = doublon** : « Mettre en attente (471) » ne réagit pas pendant ~4 s (pas de roue, ligne inchangée) ; un 2ᵉ clic a créé un 2ᵉ brouillon identique (BQ-0310 et BQ-0310-2, 850,000 chacun). Il a fallu le supprimer à la main. *Gênant* (risque d'écriture en double validée).
4. **Reprise de balance : libellés remplacés en silence par ceux du plan** — mon « 431 CNSS » est devenu « 431 État — impôt sur les bénéfices », mon « 401 Fournisseurs » « Fournisseurs d'exploitation », sans avertissement « ce compte n'a pas le même sens dans ton ancien logiciel ». *Gênant* et risqué pour une reprise. (Plan comptable : À VÉRIFIER.)
5. **Aucune garde contre une écriture absurde ou en double** : une pièce FA-5521 de 3 570 est passée deux fois ; une écriture mélangeant achat (601/4366/401) et vente (411/707/4367) a été validée dans le journal des Ventes sans alerte. *Gênant.* (La contre-passation, elle, est très bien expliquée.)
6. **Import de balance : une seule colonne « Solde » signée refusée** (« Import impossible : il faut Compte, Débit, Crédit »). Contournable en retouchant le fichier, mais beaucoup d'anciens logiciels exportent ainsi. *Gênant.*
7. **TVA sans base HT par taux** : « ce dossier n'a qu'un compte de TVA collectée », la ventilation 7 / 13 / 19 % reste à refaire à la main sur le portail. *Gênant* pour un commerce à taux mixtes. (À VÉRIFIER : exigences du formulaire.)
8. **Dossiers neufs tous en rouge** : « 50 mois échus pas encore déclarés » dès la création (« depuis janvier »), et les clients non assujettis (auto-école) se voient réclamer TVA + CNSS tant que les régimes ne sont pas déclarés dossier par dossier ; ni la création d'un client ni la liste collée ne demandent le régime. Pas de geste « ces mois ont déjà été déclarés par le comptable précédent ». *Gênant.*
9. **Contrôles contradictoires** : Déclarer et clôturer › Exercice affiche « ok — rien à signaler » pour « Les déclarations de TVA » et « Les déclarations et le livre d'aujourd'hui » alors que l'en-tête de la même page dit « janvier … octobre en retard ». *Gênant.*
10. **Liste de clients collée : Ville, Activité, Forme sont « laissées de côté »** alors que la fiche les a. *Gênant* (détail pour un petit portefeuille, pénible pour 50 clients).
11. **Liste de salariés collée : « Date embauche » non reconnue** (seul « Date d'embauche » avec apostrophe passe) et les dates deviennent 01/01/2026 « (à préciser) » sans alerte rouge ; mise en forme des en-têtes trop stricte. *Gênant.*
12. **Crédit de TVA du mois précédent** (228,000) issu de mois non déclarés : l'explication est exacte mais il faut lire un paragraphe de quatre lignes pour comprendre pourquoi la case n'est pas à zéro. *Gênant (lisibilité).*
13. **Aucun retour de chargement** sur plusieurs actions (« Depuis janvier » ~3 s grisé, « Mettre en attente », « Valider par lot ») : le bouton ne montre ni roue ni message. *Détail*, mais cause du n° 3.
14. **Suggestions de compte** : « agios » → 627 Services bancaires (plutôt un compte de charges financières) ; « timbre fiscal » → 4368 (traitement **À VÉRIFIER**). *Détail.*
15. **« 🔒 mars validé »** sous le nom du dossier dans le menu : le cadenas laisse croire à un mois clôturé alors que c'est le dernier mois avec des pièces validées. *Détail.*
16. **Tableau de bord** : « 4 déclarations en retard » avec une pastille « MA » sans nom de dossier ; les lignes se réordonnent après un traitement (le dossier que je viens de faire passe en dernier). *Détail.*
17. **Date proposée à la saisie d'une pièce déposée = aujourd'hui** (la facture est du 18/11) ; numéros d'écriture dans l'ordre de validation, pas des dates (n° 3 = 15/01, n° 4 = 10/01) : numérotation chronologique légale **À VÉRIFIER**. *Détail.*
18. **Détails visuels** : « 1450000,00 » sans espace de milliers dans l'aperçu de balance ; la fenêtre « Commencer le livre » change de hauteur après l'import (le bouton saute de 609 à 755) ; export CSV : la colonne « Tiers » reprend le libellé du compte pour des comptes de tiers sans tiers ; chips de mois qui débordent à droite sur téléphone ; l'écran « sous-titre » du tableau de bord passe par « Lecture des dossiers… » puis « Ton portefeuille est vide… ».
19. **Fiscal et social à vérifier** (je n'ai rien recalculé) : IRPP/CSS des bulletins (net 1 165,536 pour 1 450 brut, chef de famille, 2 enfants), taux CNSS 9,68 / 17,07 %, TFP, FOPROLOS, TCL, jours de dépôt (28 / 15), pénalités de retard, valeur du SMIG.

## Ce qui donne envie (à garder et à montrer en démonstration)

- **Le rapprochement bancaire** (Saisir › Banque) : contrôle avant import (période, solde de début lu dans le livre, début + mouvements = fin), propositions « même montant · réf. FV-031 au libellé », « Valider les 2 », panneau « Le livre en face », comptes suggérés d'après le libellé, règles créées en une case, et le bandeau « **Écart expliqué au millime** » avec l'état de rapprochement en PDF. C'est la page la plus convaincante.
- **Le tableau de bord du cabinet** : campagne du mois (déposée / prête / à réviser / à saisir / sans pièces), tableau dossiers × mois, « À faire maintenant », prochaines dates ; et **Échéances** (liste, jours, dossiers, montants, « Déposée, à payer — 247,000 DT », avertissement de pénalités).
- **La saisie au clavier** : 15 frappes pour une facture, comptes cherchés par numéro ou par nom (« d'après le libellé »), refus bien dits, brouillon récupéré, **validation par lot avec avertissement honnête sur le compte d'attente**, contre-passation expliquée.
- **La déclaration du mois en 4 temps** avec cases bilingues français/arabe, copie d'un montant en un clic, et la franchise « SkanFact ne dépose rien à ta place ».
- **L'import de balance** (CSV `;` à la française, XLSX avec titres au-dessus de l'en-tête) avec l'aperçu « Reprendre les soldes ? » et le contrôle d'équilibre.
- **La saisie « face à la pièce »** (pièce déposée → « Saisir l'achat » → pièce jointe → elle sort du classeur) et **la révision par feuilles maîtresses** avec signature de chaque compte.
- **L'aide** (19 articles, recherche, « Ce que cette application ne fait pas ») et **le support** (ticket avec fil de discussion, version jointe, « rien d'autre : ni client, ni dossier, ni montant »).
- Le prix annoncé avant d'ajouter des clients (« Ce que ça coûte ») et l'export CSV de toutes les écritures de tous les clients en un fichier.

## Mes idées pour améliorer SkanFact

*(de la plus utile à la moins utile ; chaque idée : l'écran, ce qu'elle change pour moi)*

1. **Écran : Fiche dossier / Tous les dossiers — chronomètre ou saisie d'heures par dossier**, avec « honoraires du mois ÷ heures = taux horaire réel » et un classement des dossiers les moins rentables. Pour moi : je saurais enfin si je peux tenir vingt dossiers sans y passer mes soirées.
2. **Écran : Liasse — état des flux de trésorerie, notes, fichiers XML TEJ.** Pour moi : je pourrais finir un exercice dans SkanFact au lieu de ressaisir ailleurs.
3. **Écran : tous les boutons qui écrivent (Mettre en attente, Valider par lot, Importer, Marquer déposée).** Un bouton qui se grise dès le clic avec une petite roue et un message immédiat. Pour moi : plus jamais de doublon par double clic.
4. **Écran : Saisie — alerte douce avant validation** : « une pièce FA-5521 du même montant existe déjà (n° 4, 10/01) » et « comptes d'achat dans le journal des Ventes ? ». Pour moi : moins d'erreurs à contre-passer.
5. **Écran : Import de balance — accepter la colonne « Solde » signée, proposer un fichier modèle à télécharger, et signaler les comptes dont l'intitulé du fichier diffère du plan** (« 431 : CNSS dans ton fichier, État — impôt sur les bénéfices ici : garder ? »). Pour moi : une reprise sûre.
6. **Écran : Création d'un client / liste collée — demander le régime (réel, forfaitaire, non assujetti) et la périodicité TVA**, reprendre Ville, Activité, Forme ; et un geste « marquer janvier → octobre comme déjà déclarés par le comptable précédent ». Pour moi : un tableau de bord vert et juste dès le premier jour, au lieu de 50 mois rouges.
7. **Écran : Déclaration de TVA — comptes de TVA par taux (7 / 13 / 19 %)** et base HT par taux pré-remplie dans les cases. Pour moi : zéro calcul à la main avant e-jibaya.
8. **Écran : Pièces reçues / Saisie — lecture automatique de la facture déposée** (fournisseur, date, HT, TVA, timbre, TTC) pour pré-remplir la grille, avec la pièce déjà affichée à côté. Pour moi : 10 s par facture deviennent 3 s, et la bonne date est celle de la facture.
9. **Écran : Tableau de bord — une vue « mon portefeuille à 20 dossiers »** : filtre par comptable, tri stable (la ligne que je viens de traiter reste en place, mise en évidence), et libellé « À faire maintenant » avec le nom du dossier au lieu de la pastille « MA ». Pour moi : je ne perds pas ma ligne.
10. **Écran : Exercice (contrôles avant clôture)** — faire dépendre « Les déclarations de TVA : ok » de l'état réel des mois ; sinon le contrôle rassure à tort.
11. **Écran : Import de salariés — reconnaître « Date embauche », « Embauche », « Date d'embauche » sans tenir compte des apostrophes/accents**, et afficher en rouge « 3 dates d'embauche manquantes remplacées par le 01/01/2026 ».
12. **Écran : Rapprochement — survol d'une ligne rapprochée = aperçu de la pièce du livre**, au lieu de dérouler « Les voir ». Pour moi : vérifier sans quitter la liste.
13. **Écran : menu du dossier — remplacer « 🔒 mars validé » par « Pièces validées jusqu'au 05/03 »** sans cadenas (qui évoque une clôture).
14. **Écran : Déclaration — raccourci « pourquoi ce crédit ? »** en une phrase avec un lien vers les mois concernés, au lieu d'un paragraphe.
15. **Écran : téléphone — indiquer qu'on peut faire défiler les mois/chips** (ombre ou flèche) ; garder la saisie au bureau comme annoncé.
16. **Écran : Export des écritures — remplir « Tiers » seulement quand un tiers est renseigné** et proposer FEC / Excel en plus du CSV.
17. **Écran : fenêtre de reprise de balance — hauteur fixe pendant le chargement** et total débit / crédit visible sans défiler.
