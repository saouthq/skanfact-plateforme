# Essai C : rapport (mis à jour : décembre 2026 joué, janvier à mars 2027 en aperçu)

## Verdict

- **Walid (qui installe) : oui.** En une soirée, l'entreprise, trois dépôts, 1 464 articles, 164 clients et des listes de prix existent ; la facture, le bon de livraison, l'achat en euros, la trésorerie et le stock tiennent la route.
- **Si Mokhtar (qui paie et qui décide) : pas encore.** Il garderait son carnet pour le crédit des clients (impayés, chèques post-datés et traites à suivre, ancienneté de la dette), pour le coût de revient d'un conteneur (douane, FODEC, transit) et pour ses prix négociés par client et par article.
- Ce qui lui ferait **abandonner l'ancien logiciel** d'ici le mois prochain : un suivi des effets (chèque déposé / encaissé / impayé / traite en banque) et une balance âgée. Sans eux, il garde le carnet « pour l'important ».

## Les dix choses à corriger d'abord (pour ce profil de grossiste)

1. ~~Suivi des chèques et des traites~~ **corrigé dans la version vue en février** : remise en banque, encaissement à l'échéance, « revenu impayé » avec frais et trace (voir `mois-2027-02.md`). Reste : lot de traites 30/60/90, endossement à un fournisseur, marque « impayé » sur la fiche client.
2. **Balance âgée / carnet de crédit** : qui me doit quoi, depuis quand (0-30 / 30-60 / 60-90 / plus), avec plafond de crédit visible au moment de vendre.
3. **Coût de revient à l'importation** : droits de douane, FODEC, transit, transport répartis sur les lignes de l'achat ; TVA à l'import ; saisie d'une « quittance de douane » (taux À VÉRIFIER).
4. **Reprise de l'ancien logiciel** : rapprochement des colonnes **par le titre** et non par la position (aujourd'hui le prix d'achat devient le prix de vente), ignorer les lignes d'en-tête, importer les **soldes dus**, le plafond, la remise, le type de client, les **dépôts** par ligne, plusieurs prix par article, lire tous les onglets.
5. **Plusieurs prix par article** (passant / artisan / revendeur) importables et modifiables par client, pas seulement un pourcentage sur toute la liste ; mémorisation du dernier prix fait à un client.
6. **Échéance qui suit la date** quand on saisit une facture dans le passé ; numérotation de départ proposée dès l'installation.
7. **Transfert entre dépôts à plusieurs lignes** (et un papier à imprimer) ; **inventaire** avec import d'un fichier de comptage, feuille triée.
8. **Téléphone : chiffres à jour à l'ouverture** (aujourd'hui « Mettre à jour » à taper), et un écran « qui me doit le plus ».
9. **Vente au comptoir plus courte** : pas d'avertissement « RIB » à chaque vente, encaissement dans la même étape que l'émission, caisse par défaut pour les espèces.
10. **Entrée d'un grossiste** : métier « Commerce de gros / quincaillerie » au démarrage ; un invité (le père) ne devrait pas revoir l'écran d'accueil du débutant.

## Ajouts de décembre à mars (voir `mois-2026-12.md` et suivants)

- **Nouveau, à corriger tôt** : le rôle **Magasinier voit les coûts d'achat, les marges et la valeur du stock** (confidentialité vis-à-vis d'un employé : c'est ce qu'un grossiste ne veut pas).
- **Avoir au comptoir** : impossible sans fiche client (à reconfirmer) ; **export du stock sans colonne Dépôt**.
- **Aide ≠ application** : l'aide cite « Comptabilité › Retenues à la source », absent des onglets.
- Bonne surprise : **clôture de mois** pédagogique (deux chemins proposés à la saisie d'une pièce du passé), **brouillon gardé à chaque frappe**, **numérotation qui repart** en 2027 avec avertissement, **TVA de novembre exacte**, aucune lenteur avec 1 464 articles.
- Toujours là, à ne pas oublier : suivi des effets (chèque, traite, impayé), balance âgée, coût de revient à l'import, téléphone qui demande « Mettre à jour ».
- **Joués depuis** : import de 8 salariés (par titre de colonne : bien), 8 bulletins de novembre, **réouverture d'une période avec motif** (bien).
- **Non testés** (honnêtement) : congés, loi de finances 2027, jour d'échéance réel d'un chèque (le serveur est au 12/12/2026), fin de l'essai de 30 jours, relevé de banque et rapprochement, caisse tactile, lecture d'une facture d'achat nationale par l'IA.

## Mise à jour de février 2027

- **Prix** : Essentiel 390 DT HT/an, Complet 690 DT HT/an (paie jusqu'à 20 salariés, comptabilité complète, deux caisses, deux établissements). **Question à lever avant de vendre à un grossiste** : un dépôt est-il un « établissement » ? Si Mokhtar en a trois.
- **Fin d'essai** : lecture seule à J+38 (30 jours + 7 de grâce), réglable par virement ou chèque uniquement.
- Les « dix choses » : la n° 1 est traitée ; les autres restent à revérifier à chaque version.

## Ce qui donne envie (à montrer en démonstration)

- Import de 1 500 articles en 10 secondes, avec la **valeur du stock** immédiate et la phrase qui explique chaque ligne refusée.
- Recherche d'article en facture avec **prix du client, stock du dépôt et marge en direct**.
- **Facture groupée** des bons de livraison en deux clics ; envoi **WhatsApp**.
- **Retenue à la source** calculée sur la facture, avec la prudence « À VÉRIFIER ».
- **Trésorerie à 14 semaines**, avec le chèque post-daté « à encaisser le 15/01 » hors du disponible.
- Écran d'achat en euros qui montre le total en euros **et** en dinars.

## Face à l'ancien logiciel (avis du personnage)

Mieux : l'écran, la TVA et la retenue, la trésorerie prévisionnelle, le téléphone, la rigueur des avertissements.
Manque : tout ce qui fait le quotidien d'un grossiste à crédit (effets, impayés, ancienneté), le coût de revient à l'import, les prix multiples.
Surprend : la prudence de l'application (elle refuse un stock négatif à l'import, avertit sur chaque vente en négatif) quand l'ancien logiciel laissait tout passer.

## Tous les défauts, par écran

Voir `jour-1.md` (installation, imports, listes de prix, vente au téléphone) et `mois-2026-11.md` (factures, bons de livraison, paiements, achat en devise, stock, inventaire, téléphone).
