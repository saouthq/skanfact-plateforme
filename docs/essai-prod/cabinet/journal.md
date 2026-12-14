# Journal — mission « Cabinet » (Sonia Mejri, expert-comptable)

*Production `app.skanfact.tn`, 14/12/2026. Format : où / ce que j'ai fait / ce que j'ai vu / ce que j'attendais / gravité.*

## Connexion
- 1re page : connexion claire, deux boutons « Créer mon compte entreprise / comptable ». Connexion avec e-mail + mot de passe : directe, pas de code demandé (comme annoncé).
- Après connexion : écran « Bienvenue dans SkanFact » à trois cartes (Découvrir avec une entreprise d'essai / Commencer avec mon entreprise / Tenir les dossiers de mes clients — « Pour les comptables »). Clair. Je choisis « Je suis un cabinet comptable ».

## Création du cabinet et des dossiers (≈ 10 min)
- **Création du cabinet** : 3 écrans clairs (nom → « Ton cabinet … est créé » → « Ouvrir mon cabinet » ou « Dossier d'exemple »). Rapide (moins d'une minute, 4 clics). *Donne envie.*
- **Tableau de bord d'un cabinet vide** : une liste de 5 étapes (dossier d'exemple, code cabinet à donner aux clients, créer un dossier, reprendre un dossier existant, inviter l'équipe). Très clair. Détail : le sous-titre passe un instant par « Lecture des dossiers… » puis « Ton portefeuille est vide… ».
- **Ajouter un client** : fenêtre avec nom, matricule, e-mail, tél, interlocuteur, fonction, forme, ville, activité, adresse. Annonce le prix : « 3 premiers dossiers gratuits ; au-delà 60 DT HT par an ». *Bien, honnête.*
- **Coller une liste de clients** (5 d'un coup, copiés « comme depuis Excel » avec ligne de titres) : reconnaît les colonnes, montre un aperçu et « Ce que ça coûte : 3 gratuits, 2 payants, 60 DT HT chacun, jamais plus de 1 990 DT HT par an ». *Donne envie.*
  - **gênant** : les colonnes « Ville » et « Activité » sont « laissées de côté » alors que la fiche d'un client en a (et que la fenêtre unitaire propose Forme, Ville, Activité, Adresse). Une comptable qui colle son tableur perd ces colonnes sans le vouloir.
  - Je n'ai pas payé ; j'ai noté que le coût dit « Ton abonnement commence le jour où tu les ajoutes : sa facture arrive dans Réglages ».
- Juste après l'ajout : fenêtre « À partir de quand tiens-tu ces 5 dossiers ? » (Ce mois-ci / Depuis janvier 2026 / Un autre mois…). Bonne idée, une seule fois pour tous. Choisi : janvier 2026.
  - **détail** : le bouton de validation reste grisé ~3 s après le clic sans retour visible (pas de roue) ; j'ai cru que le clic n'avait pas marché.
- **Tableau de bord avec 5 dossiers** : campagne du mois (Déclarations de novembre, date limite lundi 28/12, 0/5 déposée), cinq colonnes d'état (Déposée / Prête / À réviser / À saisir / Sans pièces), tableau dossiers × mois, prochaines dates. *Très beau et très lisible ; c'est exactement la vue qu'une comptable veut pour 20 dossiers.*
  - **gênant** : dès la création, les 5 dossiers sont tous en rouge « en retard » (« 50 mois échus pas encore déclarés », « 4 déclarations en retard », badge rouge sur Échéances). Normal vu « depuis janvier », mais l'effet est alarmant pour des clients qui viennent d'être ajoutés ; je cherche s'il existe un moyen de dire « ces mois ont déjà été déclarés par le comptable d'avant » en une fois (la fenêtre de début de mission dit « Les déclarations déjà déposées par le comptable d'avant ne se refont pas » mais je n'ai pas vu comment les marquer).
  - **détail** : les dates limites sont suivies de « À VÉRIFIER » (honnête sur le fiscal).
- **Fiche du dossier** (Pâtisserie Dar Zahra) : bandeau de 4 chiffres (CA, déclaré à l'État, banque, compte d'attente), « Par où commencer » en 5 étapes (livre, salariés, biens, banque, pièces), la mission, l'équipe, le contact, la note de l'équipe, l'année en 12 cases. Dense mais bien ordonné. *Donne envie.*
- **Reprendre une balance d'ouverture** (« Commencer le livre de 2026… ») : fenêtre avec exercice/dates et tableau de la balance ; « Importer une balance ou un FEC… » → aperçu « Reprendre les soldes de cette balance ? » (11 comptes lus, colonnes prises, totaux débit/crédit 51 260,875 = 51 260,875 « Elle s'équilibre »). Mon CSV avait des nombres à la française (« 28 400,000 », séparateur « ; ») : lus sans erreur. *Donne envie.*
  - **détail** : la fenêtre change de hauteur une fois les lignes chargées (le bouton « Créer le livre » saute de 609 à 755) : mon second clic est tombé à côté.
  - **détail** : le tableau de balance n'affiche pas son total/équilibre dans la fenêtre sans défiler.
- Livre créé (toast « Livre de 2026 créé »). Page « Déclarer et clôturer › Exercice » : 7 contrôles « ok ».
  - **gênant** : les contrôles « Les déclarations de TVA » et « Les déclarations et le livre d'aujourd'hui » disent « ok — rien à signaler » alors que l'en-tête de la même page dit « janvier … octobre en retard ».

## Les 5 dossiers : balances d'ouverture (importées de tableurs fabriqués)
- **Pâtisserie Dar Zahra** (CSV `;`, nombres « 28 400,000 ») : lu sans erreur, 11 comptes, équilibré. 
- **Menuiserie Hammami** (XLSX avec 3 lignes de titre avant l'en-tête « N° compte / Intitulé / Solde débiteur / Solde créditeur ») : l'en-tête est retrouvé tout seul, 20 comptes. *Impressionnant.*
- **Pharmacie Ben Salah** (CSV avec UNE seule colonne « Solde » signée) : **« Import impossible — Il faut les colonnes Compte, Débit et Crédit (ou Solde débiteur et Solde créditeur) »**. Message clair, mais **gênant** : beaucoup de logiciels exportent un « solde » signé ; la comptable doit retoucher son fichier. Contourné en séparant en deux colonnes (ensuite lu sans problème).
- **Transports Jlassi SA** (XLSX, 28 comptes, comptes à 4 chiffres 2184/3161…) : lu. **détail** : la 1re ligne s'affiche « 1450000,00 » (sans espace de milliers et avec 2 décimales) alors que les autres sont « 620 000,000 » (format incohérent dans l'aperçu éditable).
- **Auto-école Ennasr** : livre créé sans balance (client qui démarre), directement.
- Il n'y a pas de bouton « exemple de fichier » pour savoir quoi préparer ; l'aide de la fenêtre le dit en une phrase (« Compte, Débit, Crédit »). *Un modèle téléchargeable aiderait.*
- Tous les livres : 1 écriture « OUVERTURE » (journal AN) numéro 1.

## Saisie des pièces (Pâtisserie Dar Zahra)
- Page **Saisir › Saisie** : grille clavier (journal, date, pièce, libellé, lignes compte/libellé/débit/crédit), rappel des touches (Tab, Entrée = ligne suivante, Tab dans « Crédit » = solder, F2 recopier, F4 dupliquer, Ctrl+Entrée = enregistrer et valider). **Très rapide au clavier** : une facture de 3 lignes en ~15 frappes, ~10 s. Les comptes se cherchent par numéro OU par nom (« TVA » propose 4365/4366/4367/4364) et le logiciel propose même « 707 Ventes de marchandises · d'après le libellé ». *Donne envie.*
- Refus bien dits : « Écart 190,000 — débit 1 190,000 / crédit 1 000,000. Il manque 190,000 au crédit. », « Cette écriture n'entre pas : Ligne 1 : le compte doit être un numéro… Le libellé manque : une écriture validée ne se modifie plus… ». Les boutons sont grisés avec la raison en infobulle.
- **Brouillon automatique** : en revenant sur la page, bandeau « Écriture commencée le 14/12 à 16 h 00, pas encore enregistrée — Reprendre / Le jeter ». *Rassurant.*
- **Contre-passation** : Actions › « Contre-passer cette écriture » explique clairement qu'elle est passée à la date d'aujourd'hui pour ne pas changer un mois déjà déclaré ; « Extourner au 1er du mois suivant » aussi. *Clair.*
- **gênant** : **aucune alerte de doublon** : une pièce FA-5521 de 3 570 est partie deux fois (le 2e envoi avait des lignes mélangées avec la facture de vente précédente à cause d'un souci de mon script) et aucune alerte « cette référence existe déjà » ni « un achat dans le journal des Ventes ? ». Le logiciel accepte une écriture « équilibrée » mais absurde (journal des ventes avec comptes 601/4366/401 + 411/707/4367).
- **détail** : le menu latéral dit « 🔒 mars validé » / « novembre validé » sous le nom du dossier. Je lis « mars clôturé/validé » ; en fait c'est apparemment « dernier mois avec des pièces validées ». Libellé ambigu avec un cadenas (on croit que le mois est verrouillé).
- **détail** : la numérotation des écritures suit l'ordre de validation (n° 3 = 15/01 mais n° 4 = 10/01). Pour un livre légal, la chronologie des numéros vs dates est **À VÉRIFIER**.
- **détail (mon outil)** : la page garde sa position de défilement et le bandeau de brouillon décale la grille — pas un défaut de l'application.

## Banque : import du relevé et rapprochement (Pâtisserie, 12 lignes, CSV « ; » à la tunisienne)
- **Import** (Saisir › Banque › « Importer le relevé… ») : « Avant d'importer » vérifie la période, que le solde de début se lit dans le livre (12 340,125 DT « au soir du 11/02 »), que début + mouvements = fin, qu'aucune ligne n'est déjà importée. Le solde de fin doit être recopié depuis le relevé papier : « c'est lui qui prouve qu'aucune ligne ne manque ». *Rigoureux, très pro.*
- **Rapprochement** : 12 lignes → 3 rapprochées d'office, 2 proposées (« FV-031 · même montant · réf. FV-031 au libellé »), 7 à traiter. « Valider les 2 », puis pour chaque ligne un panneau « Le livre en face » avec les factures non réglées, « Écrire l'écriture… (Entrée) » ou « Mettre en attente (471) ». Compte suggéré « d'après le libellé » (frais → 627), case « Proposer ce compte aux lignes qui contiennent FRAIS » pour créer une règle. Bandeau final « Écart expliqué au millime » + « L'état de rapprochement (PDF) ». *C'est la meilleure page que j'aie vue : à montrer en démo.*
- **gênant (double clic)** : après « Mettre en attente (471) » **rien ne bouge pendant ~4 s** (pas de roue, ligne inchangée). J'ai recliqué : **deux brouillons identiques** ont été créés (BQ-0310 et BQ-0310-2, 850,000 chacun). Il faut protéger l'action contre le double envoi (bouton grisé + retour immédiat). Réparé par « Supprimer ce brouillard » (confirmation claire).
- **détail** : « agios » proposé en 627 « Services bancaires » ; les intérêts débiteurs relèvent du 66x : la suggestion d'après le libellé ne distingue pas agios/commissions.
- **détail** : aucune ligne du relevé n'est cliquable vers la pièce déjà au livre (« rapprochées 6 ») sans ouvrir « Les voir ».
- **Brouillon / validation par lot** : « Valider par lot · 6 choix, par journal ou par mois » → fenêtre « Valider les 9 écritures du journal BQ ? » avec la liste ET un avertissement jaune « BQ-0310 passe par le compte d'attente… validée, elle y reste jusqu'à ce que tu saches ce que c'est ; « Imputer » la corrigera par une écriture, sans la modifier ». *Excellent texte, honnête.*
- **détail** : « Le libellé Pièce » vide pour 6 lignes bancaires (« sans n° ») : pas de numéro de pièce auto « BQ-… » comme pour la ligne en attente.

### Idée (au fil de l'eau)
- **Idée — Import de balance** : accepter une seule colonne « Solde » signée (D positif / C négatif) et proposer de télécharger un modèle de fichier. Pour moi : zéro retouche Excel.
- **Idée — Coller une liste de clients** : reprendre aussi Ville/Activité/Forme (les champs existent sur la fiche).
- **Idée — Saisie** : alerte douce « une pièce FA-5521 du même montant existe déjà (n° 4, 10/01) » avant validation ; et alerte « comptes 601/401 dans le journal VT ».
- **Idée — Boutons à action serveur** : bouton qui se grise + petit rond de chargement dès le clic (Mettre en attente, Valider, Importer).
- **Idée — Tableau de bord dossier neuf** : au lieu de 50 mois en rouge, proposer « Marquer janvier→octobre comme déjà déclarés par le comptable précédent » en un clic.
- **Idée — Pied du menu dossier** : remplacer « 🔒 mars validé » par « Pièces validées jusqu'au 05/03 » (sans cadenas, qui fait croire à une clôture).
