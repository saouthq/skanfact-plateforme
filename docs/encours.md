# L'encours autorisé d'un client

*30/09/2026, brique 91. Le cadrage fait foi : `docs/cadrage/14-fonctions-et-integrations.md` § 3.2 (au lancement : « Encours autorisé par client : au-delà, SkanFact avertit ou demande l'accord d'un
responsable »). Cette brique fait l'avertissement ; l'accord d'un responsable viendra avec les droits geste par
geste. Décisions prises par délégation, le 30/09/2026.*

## Ce que fait la brique 91

**E1. Le plafond se saisit sur la fiche du client** : « Encours autorisé (DT) », en dinars ; vide, pas de
plafond (rien n'est jamais averti).

**E2. L'encours d'un client** (`encoursClient`, dans le moteur de la v10) : tout ce que l'entreprise risque chez
lui, ramené en dinars. Livrer, c'est déjà faire crédit. Depuis la 1.390.404, quatre parts : voir E5.

**E3. Émettre au-delà se dit AVANT** : dans la fenêtre « Émettre la facture … ? », avec les chiffres
(« Chantier Ennasr dépasserait son encours autorisé de 157,680 DT : il en est déjà à 799,680 DT (ce qu'il doit, ce
qui lui est livré, ses chèques et traites à venir, ses commandes), cette pièce en ajoute 358,000 DT, pour 1 000,000 DT
autorisés »). La personne décide : « Émettre quand même » émet, par le serveur, comme toute facture (ou l'accord d'un
responsable, si l'entreprise l'a réglé ainsi : `docs/accords.md`). Un bon et une commande s'enregistrent sans fenêtre,
et restent modifiables : ils le disent dans « Avant d'enregistrer », à côté du bouton.

**E4. La page du client le dit** : dans « Ses conditions », ce qui est autorisé, ce qui est pris (en rouge au-delà),
puis chaque part sur sa ligne ; et un bandeau au-delà du plafond. **La carte du client, dans une pièce**, dit la même
chose sous ses étiquettes : les parts que « doit … » ne dit pas, puis le total face à ce qui est permis. Rien de tout
cela et pas de plafond : la carte reste comme avant.

**E5. Le vrai risque : quatre parts** (24/12/2026, 1.390.404, chantier « le vrai risque d'un client » du plan). « Il
me doit 4 200, il est permis jusqu'à 10 000 », et l'on livrait ; le même client avait payé 3 000 par une traite de
février et attendait 100 sacs commandés : 10 799,750 en tout.

| Part | Ce qui compte | Ce qui ne compte pas |
|---|---|---|
| Ce qu'il doit | le reste de ses factures émises, et de celles d'avant SkanFact | un brouillon, une annulée |
| Livré, pas encore facturé | ses bons émis ; un bon dont la facture n'est qu'un brouillon compte encore | un bon facturé, fût-ce à une autre société |
| Chèques et traites à venir | un règlement **noté avec une échéance**, jusqu'à la veille de ce jour | un chèque noté sans échéance (compté encaissé) ; un effet revenu impayé (il est dû) |
| Commandé | une commande « reçue », moins ce que ses bons ont livré et ce qui en est facturé sans bon ; un devis **accepté** dont rien n'est sorti | une commande livrée, annulée ou en brouillon ; les acomptes déjà facturés, qui sont dus ou payés |

- **Rien ne compte deux fois** : livrer sa commande ne change pas le total, facturer son bon non plus. Avant d'émettre,
  SkanFact calcule l'encours **comme si** la pièce était émise (`depassementEncours`), il n'additionne pas.
- Un avoir diminue l'encours et ne prévient jamais ; un devis et une proforma ne vendent rien encore.
- Une facture entièrement annulée par ses avoirs, la marchandise revenue, rouvre la commande. Pour ne plus livrer, on met
  la commande « Annulée » (elle ferme aussi le devis dont elle vient).
- **Le serveur compte pareil** : l'accord d'un responsable et la vente « sur son compte » à la caisse lisent les mêmes
  pièces, celles d'avant SkanFact comprises. À la caisse, « Il en est à …, dont … de factures et de tickets à payer » :
  on n'y règle que ce qui est dû.
- `commandesOuvertes` dit, ligne par ligne, ce que les clients attendent encore : les lots suivants du plan (la date
  promise, « À livrer », le stock disponible) liront la même fonction.

## Ce qui part au serveur

Un champ de plus sur la fiche du client, dans son dossier : `creditLimit` (en dinars).

## Les tests

- Le moteur (`tests/v10/encours.test.ts`) : l'encours (un règlement partiel, une facture en euros, un bon à
  facturer, ni brouillon ni autre client), le dépassement et ses chiffres, sous le plafond, la facture d'un bon
  qui ne le compte pas deux fois (plafond serré à 1 200 pour que ça se voie), le client sans plafond.
- À la souris (`tests/web/encours.test.ts`) : le plafond saisi sur la fiche, l'encours sur la page du client,
  l'avertissement dans la fenêtre d'émission, « Émettre quand même », puis « dépassé ». Deux écrans regardés.
- Les quatre parts (`tests/moteur/risque-client-1390-404.test.ts`), le serveur (`tests/v10/accords.test.ts`,
  `caisse-compte-1390-371.test.ts`) et les écrans, au bureau et au téléphone (`tests/web/risque-client-1390-404.test.ts`).
- Les preuves : `tests/preuves.sh`, brique 91 et V57.

## Reste connu

- Un chèque reçu et pas encore remis à la banque, noté **sans échéance**, compte comme encaissé. Le lot « chèques à
  remettre » du plan l'ajoutera à la part des effets.
- **À VÉRIFIER** avec des commerçants : un devis accepté sans commande compte comme commandé.
