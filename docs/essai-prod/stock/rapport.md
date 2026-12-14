# Rapport de Hatem Ben Salah (mission « Stock »), production, 14/12/2026

Version vue : v1.390.256. Entreprises créées : « Ben Salah Négoce SARL » (105 articles importés, 3 dépôts, 6 fournisseurs, 12 clients, 10 salariés) et « Ben Salah Distribution SUARL » (la seconde société, vide). Tout est fait à la souris, sur ordinateur 1440×900, avec un passage sur téléphone (iPhone 13). Aucun e-mail envoyé, aucun paiement.

## Verdict du personnage (dix lignes)

1. Hatem **continuerait**, pour tout ce qui est « arrière-boutique » : stock par dépôt, achats, réceptions partielles, factures, avoirs, relances, chèques et traites, paie, comptabilité.
2. Il a vu quelque chose qu'il n'a vu dans aucun outil tunisien : **le groupe de deux sociétés** qui retire tout seul les ventes entre elles et signale l'écart (« la facture n'est pas dans les achats de l'autre société »).
3. La **paie** (pointage « on ne note que ce qui change », bulletins, déclarations « SkanFact prépare, tu déposes ») et la **lecture d'une facture d'achat par l'IA en 9 secondes** l'ont convaincu.
4. Pour son comptable externe, c'est **facile et complet** : journal des ventes CSV, livre-journal CSV, FEC, grand livre, balance, bilan et résultat (CSV), dossier de PDF en ZIP : 5 à 8 clics. Il manque un PDF des états et un format Excel.
5. **Il ne paierait pas tout de suite pour la partie comptoir** : la Caisse est « À venir » alors que l'offre Essentiel dit « Une caisse au comptoir » ; la facture électronique (El Fatoora) aussi est « À venir ». Un négociant avec magasin de détail ne peut pas vendre au comptoir avec ticket et scan.
6. Les petites manques d'un gros stock (import sans famille ni seuil, transfert un article à la fois, stock négatif non vu par dépôt) le feraient râler mais pas partir.
7. Une vraie erreur de logique à corriger vite : **le délai de paiement du client n'est pas repris sur la facture** (30 jours proposés au lieu de 60), donc ses relances partent trop tôt.
8. Il paierait **690 DT HT/an par société** (formule Complet, 1 380 DT pour deux) **dès que la caisse existe** ; sans la caisse, il hésite à payer deux fois pour un magasin.
9. Sentiment général : un logiciel **premium, rapide, très bien écrit**, où chaque écran explique ce qu'il fait et se méfie honnêtement (« À VÉRIFIER avec ton comptable »).
10. Note globale : 8,5/10 pour un négoce de gros ; 6/10 pour un magasin de détail.

## Ce qui est à corriger (du plus grave au moins grave)

1. **Caisse et facture électronique « À venir » mais vendues dans l'offre Essentiel** (« Une caisse au comptoir », « La facture électronique ») : bloquant pour le comptoir ; soit retirer la promesse de l'offre, soit ouvrir la caisse. (Écrans : choix des modules, Abonnement.)
2. **Délai de paiement de la fiche client ignoré sur la facture** : la fiche dit « 60 jours après la facture », la nouvelle facture propose « à 30 jours » (vu 3 fois, clients importés). Les échéances et les relances sont fausses. (Factures > Nouvelle facture.)
3. **Vente au comptoir sans caisse** : « Client de passage » propose une échéance à 30 jours alors que le client paie sur place ; pas de ticket, pas de scan ; chaque vente consomme un numéro de facture. (Factures > Client de passage.)
4. **Stock négatif non signalé par dépôt** : « Disjoncteur 16 A » est à −27 dans l'Entrepôt Sfax Centre (120 dans l'autre dépôt) et n'apparaît ni dans « Alertes » ni dans l'indicateur « Stocks négatifs » (qui ne regardent que le total). (Stock > Alertes.)
5. **Import du catalogue** : pas de colonne « Famille », « Seuil d'alerte », « Emplacement » ni « Code-barres » dans les choix, alors que la fiche article a ces champs ; une colonne Réf. et une colonne Code barres se proposent toutes deux « Code-barres ou référence » sans avertissement ; un article importé à stock 0 devient « non suivi en stock » (102 suivis sur 105). (Catalogue > Importer.)
6. **Transfert entre dépôts : un seul article par fenêtre**, pas de bon de transfert, stock disponible du dépôt de départ non affiché ; message de succès sans nom d'article ni unité (« Transféré : 20 de Entrepôt… »). (Stock > Transférer.)
7. **Pas de PDF** pour le grand livre, la balance et les états financiers, et pas d'export Excel (CSV « ; » seulement). (Comptabilité > Grand livre / Balance / États financiers.)
8. **Colonne « Valeur » du filtre par dépôt** : elle montre la valeur du total, pas celle du dépôt choisi. (Stock > État du stock.)
9. **Paie** : n° CNSS employeur à saisir en plus ; RIB un par un (10 fenêtres) si le tableur n'en avait pas ; l'import ne prend pas le service/département ; décembre impossible avant le 25/12 (normal, mais à savoir). (Paie.)
10. **Inventaire** : le stock théorique est affiché à côté de la case (comptage non aveugle) ; 25 lignes par page. (Stock > Inventaire.)
11. **Commande fournisseur** : écran d'un ancien style (liste déroulante au lieu de la recherche instantanée, statut à choisir à la main, colonne Unité tronquée). (Achats > Commandes fournisseurs.)
12. **Facture d'achat réglée par traite** : marquée « Réglée » alors que le fournisseur est encore dû au bilan jusqu'à l'échéance ; « Encaissé sur la période : 0 » alors qu'un chèque postdaté de 3 000 DT est enregistré : logique comptable, mais déroutant sans explication. (Achats, Comptabilité > Ventes.)
13. **Relances** : « 40 j à envoyer : relance » se lit mal ; « Le lien seul » dit « Impossible d'accéder au presse-papiers » (à confirmer sur un vrai navigateur ; proposer le lien à copier à la main). (Factures > À relancer.)
14. **Ajouter une entreprise** : le formulaire redemande tout depuis le début avec le bandeau « Ton compte / Ton entreprise / Ton activité » (on croit se réinscrire) ; les deux entreprises ont la même pastille « BS » de la même couleur ; un nom long est tronqué (« Ben Salah Distribut… »). (Menu du haut à gauche.)
15. **Détails de texte** : « 50 panneaus » (pluriel), « Transféré : 20 de Entrepôt », « n° du virement, du chèque… » affiché aussi pour une traite, toast rouge « Date incomprise » pendant la frappe d'une date, création d'un compte bancaire qui ferme la fenêtre du paiement en cours, écran « Ton catalogue de départ » dont la proposition est sous la ligne de flottaison.
16. **Taux et barèmes de la paie** (À VÉRIFIER par le comptable) : CNSS salarié 9,68 %, employeur 17,07 % + 0,4 % accident du travail, TFP 2 %, FOPROLOS 1 %, barème IRPP 2026, retenue d'un jour = brut ÷ 26. Le module le dit lui-même.

*Non testé (il faudrait une boîte e-mail ou ce n'était pas dans ma mission)* : invitation du comptable, envoi d'un document ou d'une relance par e-mail, envoi du dossier au comptable, devis, bon de livraison jusqu'au stock, paie de décembre (25/12), dépôt des déclarations.

## Ce qui donne envie (à garder et à montrer en démonstration)

- **Le groupe de deux sociétés** : total sans doublon, ventes entre sociétés retirées par le matricule, écart signalé avec un bouton pour ouvrir chaque société.
- **Lire une facture d'achat avec l'IA** : accord explicite, 9 secondes, fournisseur reconnu, lignes rapprochées du catalogue, total vérifié « au millime », doublon détecté.
- **Réception partielle d'une commande** avec choix du dépôt, puis « Saisir la facture » qui dit noir sur blanc que le stock n'entre pas deux fois.
- **L'alerte de stock dans la facture, par dépôt** (« il en reste 45 et cette facture en sort 60… choisis le bon dépôt ou transfère d'abord »), et la marge estimée.
- **L'avoir prérempli** avec « revient en stock : 10 → 13 » et « après cet avoir, la facture laisse 308 DT à payer ».
- **Le pointage de la paie « on ne note que ce qui change »** avec raccourcis clavier, congé décompté (« il lui en reste 16,5 »), retenue d'un jour calculée ; les 4 étapes Pointer → Bulletins → Payer → Déclarer.
- **Relances** avec niveaux, appel noté, report, relevé du client ; **Trésorerie** avec chèques et traites, remise à la banque, chèque revenu impayé (la facture redevient due, frais de la banque).
- **Les exports pour le comptable** : FEC, livre-journal, dossier ZIP de pièces + liste à cocher ; le bilan qui dit « Actif = passif : le bilan tient debout ».
- **La création d'entreprise** avec la facture qui se dessine pendant la frappe ; le menu qui se range d'après le métier ; l'honnêteté de chaque écran fiscal (« À VÉRIFIER avec ton comptable »).
- **Le téléphone** : barre du bas, boutons larges, aucun débordement.

## Mes idées pour améliorer SkanFact (de la plus utile à la moins utile)

1. **Ouvrir la Caisse** (ticket 80 mm, scan code-barres, client de passage sans échéance, paiement immédiat) ou, en attendant, un **« mode comptoir »** dans « Nouvelle facture » : paiement et ticket en un seul geste. *Pour moi : c'est ce qui me fait payer deux abonnements.*
2. **Reprendre le délai de paiement de la fiche client** pour calculer l'échéance, avec la mention « 60 jours (fiche client) ». *Pour moi : des relances justes sans corriger à la main.*
3. **Un transfert à plusieurs lignes avec un bon de transfert imprimable** (de / vers / lignes, stock disponible affiché). *Pour moi : approvisionner mon magasin en 2 minutes au lieu de 15 fenêtres.*
4. **Import du catalogue plus riche** : famille/catégorie, seuil d'alerte, emplacement, code-barres, dépôt de départ ; articles à 0 gardés « suivis ». *Pour moi : mes 105 articles arrivent classés, avec leurs seuils.*
5. **Surveiller le stock négatif et le seuil par dépôt** (alerte et indicateur), avec « Transférer depuis Dépôt Sakiet Ezzit » en un clic. *Pour moi : je vois tout de suite le dépôt qui a vendu sans stock.*
6. **PDF et Excel pour grand livre, balance, bilan, résultat** (et un « dossier de fin de mois » unique : ventes, achats, banque, paie, états). *Pour moi : un seul envoi à mon comptable externe.*
7. **Saisie des RIB et des données de salariés dans un tableau** (Tab pour passer au suivant) et import du service/département ; « Valider toute la semaine » dans le pointage quand rien n'a changé. *Pour moi : 2 minutes au lieu de 10.*
8. **Du « groupe » vers un vrai tableau de bord de groupe** : TVA, résultat et paie consolidés, export, une couleur par société. *Pour moi : voir mes deux sociétés d'un coup d'œil, sans me tromper de société.*
9. **Inventaire en comptage à l'aveugle**, liste imprimable à cocher, scan code-barres, toutes les lignes sur une page. *Pour moi : un inventaire de 100 références en une heure.*
10. **Refaire « Commande fournisseur » comme « Facture d'achat »** (recherche instantanée, statut automatique) et ouvrir « Recevoir » depuis la liste. *Pour moi : un seul geste appris pour tous les achats.*
11. **Expliquer les règlements par chèque postdaté et traite** (« encaissé le 05/01/2027 : pas encore dans le solde ») au lieu d'un « 0 paiement » qui inquiète. *Pour moi : je ne me demande plus où est mon chèque.*
12. **Mode « Ajouter une entreprise » raccourci** : reprendre l'e-mail, l'activité et la TVA de la première, et donner une couleur de pastille différente. *Pour moi : la seconde société prête en 1 minute.*
13. **Relances** : une colonne « jours de retard » et une pastille « Relance à envoyer » ; « Le lien seul » qui affiche le lien. *Pour moi : une liste que je lis d'un coup d'œil.*
14. **Corriger les petits textes** (« panneaus », « de Entrepôt », référence d'une traite, toast « Date incomprise » pendant la frappe, création de compte qui ferme la fenêtre du paiement).
15. **Aide : meilleure pertinence** de la recherche (« traite » devrait amener à Trésorerie, pas à l'avoir) et « Guide-moi » qui ouvre directement l'article de la page.
