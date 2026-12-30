# Les relances : qui relancer aujourd'hui, sur quel ton, par où

Une facture dépasse son échéance : elle arrive ici toute seule, dès le lendemain. La page vit dans
`modules/socle/ecrans/entreprise/relances.js` et `modules/socle/styles/relances.css`, chargés à la première ouverture, et d'avance en
arrière-plan pour se lire sans réseau (`docs/hors-ligne.md`, H17). La fenêtre qui prépare le message (`relanceClientForm`) reste dans
`modules/socle/ecrans/entreprise/app-1.js` : on l'ouvre aussi depuis une facture, la liste des factures et la fiche d'un client. Le calcul
est dans `modules/socle/moteur/core-2.js` (`overdueInvoices`, `relancesAvant`, `aRelancer`, `relancesParClient`).

## La page (1.390.469)

Avant, six tableaux se suivaient sur une page : à relancer, en attente, reportées, contestées, bientôt échues, devis. Le même montant s'y lisait
jusqu'à trois fois, et il fallait plus de cinq écrans de téléphone pour en voir la fin. Relancer dix clients demandait dix allers et retours.

**Une ligne par client, le plus gros montant d'abord.** Un client qui doit trois factures reçoit un message, pas trois. Sa ligne dit ce qu'il
doit, depuis quand, ce qu'on lui a déjà dit et le ton du prochain message ; un clic la déplie, facture par facture. Les factures d'avant
SkanFact y sont avec les autres.

**Une seule liste à la fois.** « Aujourd'hui » porte le chiffre du menu (`C.aRelancer`). « En attente » garde ce qui vient d'être relancé, ce
qui est promis et ce qu'on a mis de côté, dans l'ordre où cela revient. « Contestées », « Bientôt échues » et « Devis sans réponse » ne
se montrent que s'ils ont quelque chose à dire. Chaque onglet a son adresse (`#/relances/attente`…) : le retour d'une facture le rouvre.

**La phrase du haut dit la journée** : combien de clients, combien d'argent, et ce qui traîne depuis plus de 45 jours. La recherche réduit la
liste, jamais cette phrase ni le bouton d'à côté.

**Par où le joindre se voit sur la ligne** : WhatsApp, E-mail, Appeler, chacun à sa place. Un numéro fixe n'offre pas WhatsApp. Ce qui manque à
sa fiche tient la place du bouton qu'il donnerait, en pointillé : on le tape là, une fois, et la fiche le garde.

**« Relancer les 6 clients »** enchaîne : la fenêtre du premier s'ouvre, prête ; on envoie, le suivant arrive. « Passer » n'écrit rien,
« Arrêter là » rend la main, et le bilan dit qui a été relancé. SkanFact n'écrit à personne tout seul : chaque message s'ouvre dans WhatsApp ou
dans la messagerie. C'est le seul bouton plein de la page ; s'il n'y a qu'un client, c'est le canal conseillé de sa ligne qui le devient.

**« Paiement reçu… »** (le menu de sa ligne) encaisse sa facture quand il n'en a qu'une, et plusieurs d'un coup quand toutes sont faites ici et dans
notre monnaie. Sinon il demande **laquelle est payée** : l'encaissement groupé ne connaît ni les factures d'avant SkanFact, ni celles en devise, ni
celles que le cabinet a déjà réglées au livre. Avant, chez un client qui n'avait que des factures d'avant SkanFact, il ne faisait rien.

**Les factures d'avant SkanFact** se relancent comme les autres (`docs/avant-skanfact.md`) : l'accueil, la page Clients et celle-ci lisent la même
fonction, `C.retardsClients`. Payée en partie, le message dit « il reste 342,375 DT sur 842,375 DT ».

**L'appel note la réponse.** « Il promet de payer le… », « Il faut le rappeler le… », « Il conteste la facture », « Rien de précis » : chaque réponse
dit ce qui se passe ensuite. Une date promise met le client de côté jusqu'au lendemain ; s'il n'a pas payé, il revient, et sa ligne dit
« devait payer le… ». Un appel compte comme un message : le ton suivant monte d'un cran.

**Au téléphone** : le nom et la somme, le retard, ce qui a été fait, puis les boutons sur une rangée. « Appeler » compose le numéro.

**Qui ne peut que lire** voit la même page sans un geste.

## Les règles du calcul

- **Le ton** (`C.tonRelance`) monte d'un cran par message, jamais plus vite que le retard : rappel, relance après 15 jours, dernière relance après 45.
- **L'attente** : sept jours après un message (`RELANCE_ATTENTE`), sauf si l'on s'est donné une date avec lui (`jourDeRetour`). Avant la 1.390.469,
  un client à rappeler dans deux jours ne revenait qu'au bout de sept : l'appel comptait comme une relance.
- **La promesse** : `promis` sur la relance notée ; la facture porte `remindAfter`, le lendemain (`promesseDe`).
- **La contestation** (`litige`) garde la facture due et en retard, hors des relances ; l'état des impayés envoyé au comptable la dit.
- **Une facture que le livre du cabinet dit déjà réglée** ne se réclame pas : la ligne propose de la noter payée.
- **Quelques factures choisies** dans la liste des factures s'ouvrent ici ensemble (`#/relances/choix`), et la phrase du haut parle d'elles.

**Vitesse** : sur un dossier de 6 900 pièces, dont 700 factures en retard chez 400 clients, la page s'ouvre en 0,1 à 0,2 s ; l'ancienne en 0,4 à 0,5 s, mesurées
le 28/12/2026 sur la même machine.

## La fenêtre du message

Une seule pour toute l'application. Pour une facture, le texte est celui des Réglages (« E-mails ») et le lien de la facture part avec ; pour
plusieurs, `C.relanceGroupee` les nomme toutes. L'adresse ou le numéro se lisent sous le canal ; à plusieurs contacts, on choisit. La relance ne
se note que lorsqu'on dit que le message est parti, et « Annuler » retire la note.

Tests : `tests/web/relances-1390-469.test.ts`, `tests/web/relances-da.test.ts` (de 1 440 à 360 points), et ceux d'avant qui passent par la page
(`relances-client`, `relances-1321`, `relances-attente-1390-454`, `relances-avant-1390-316`, `au-livre-1390-232`, `contacts-client-1390-413`).

## Reste connu

- « À faire » (l'accueil) compte les devis sans réponse au bout de quinze jours, la page au bout de dix.
- Envoyer les e-mails sans ouvrir de messagerie demanderait de faire passer l'adresse du client, le numéro et le montant de la facture par notre
  relais de courrier : à décider avec Skander, liste comptée à l'appui.
