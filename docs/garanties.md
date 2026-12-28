# Les garanties : un client appelle, et à qui proposer un contrat

Un article suivi par numéro de série, vendu avec une durée de garantie, arrive ici le jour de sa livraison. La page vit dans
`modules/socle/ecrans/entreprise/garanties.js` et `modules/socle/styles/garanties.css`, chargés à la première ouverture, et d'avance en
arrière-plan quand l'entreprise suit un article par numéro (`docs/hors-ligne.md`, H17). Le calcul est dans
`modules/socle/moteur/core-2.js` (`parcDesGaranties`, `garantiesAProposer`, `garantiesParClient`, `propositionsDeGarantie`,
`ligneDeMaintenance`). La fenêtre qui choisit les appareils d'un contrat (`proposerPourClient`) et celle d'un numéro (`serialForm`) restent
dans `app-1.js` et `app-2.js` : la fiche d'un client et le Stock les ouvrent aussi. L'histoire d'avant : `docs/revue-modules.md`,
« Les garanties » (1.295.0) et « Les garanties, jusqu'au bilan » (1.322.0).

## La page (1.390.472)

Avant, quatre chiffres, puis deux, trois ou quatre tableaux l'un sous l'autre, un appareil par ligne : le client qui en a quatre y était quatre fois.

**Un client appelle.** La recherche est en haut (« / » y mène). Un numéro, un article ou un nom, sans accents ni majuscules : elle lit tous les
numéros, chez les clients, en stock, ou seulement réservés sur un brouillon, et dit de chacun s'il est garanti, jusqu'à quand, et par quelle
pièce un contrat lui a déjà été proposé. La ligne ouvre sa fiche.

**Une seule liste à la fois.** Chaque chiffre est un onglet, avec son adresse (`#/garanties/finies`…) : le retour d'une pièce le rouvre.

| L'onglet | Ce qu'il montre | Son bouton |
|---|---|---|
| À proposer | les garanties qui finissent d'ici 60 jours (l'horizon se change) et pour lesquelles rien n'a été proposé ; le même chiffre que l'accueil | Proposer un contrat |
| Déjà proposées | une ligne par pièce, celle qui attend un geste d'abord : pas encore envoyée, puis sans réponse, puis signée ou refusée | Finir le devis, Ouvrir le contrat |
| Sous garantie | tout ce qui est garanti chez un client, proposé ou non, dans l'ordre où ça finit | |
| Finies | la garantie est finie et aucun contrat n'a été proposé ; la dernière finie d'abord | Proposer un contrat |
| Sans garantie | vendu sans durée de garantie : un oubli se voit | Indiquer sa garantie |

« À proposer » et « Sous garantie » restent même vides ; les autres viennent quand ils ont quelque chose à dire.

**Une ligne par client, ses appareils dessous.** La ligne dit la fin la plus proche ; dépliée, elle dit quel appareil, livré quand, par quel bon,
garanti jusqu'à quand. « Proposer un contrat » fait UNE pièce pour tous. Un appareil livré sans client noté a sa ligne à lui, et le bouton qui
manque dit ce qu'il faut : « + Son client ».

**Un seul geste n'est pas un menu.** Quand une ligne n'a qu'un geste, il s'écrit (« Modifier », « Sa fiche ») ; le « ⋯ » en annonce plusieurs.

**Une garantie finie se propose aussi**, et le contrat ne commence pas dans le passé : la ligne dit « garantie du constructeur finie depuis
le… », pas « à partir du… ».

**Qui ne lit pas les ventes** (au magasin) ne peut pas savoir ce qui a été proposé : la page ouvre sur « Sous garantie », sans rien lui dire à
proposer, et le bon de livraison ne s'ouvre pas. Qui lit les ventes sans en faire (la comptabilité) voit les propositions, sans le bouton.

**Un numéro réservé sur un brouillon** n'est pas encore chez le client : il n'est dans aucune liste, et la recherche le dit « En stock, réservé
sur un brouillon ».

**Pour le comptable** : sous les listes, quand un cabinet est relié, le parc garanti à une date (`C.etatDesGaranties`), pour juger s'il faut une
provision à la clôture. Ni client ni numéro de série ne partent.

Tests : `tests/moteur/garanties-1295.test.ts`, `garanties-1322.test.ts` ; `tests/web/garanties-1390-472.test.ts`, `garanties.test.ts`,
`garanties-1322.test.ts`.
