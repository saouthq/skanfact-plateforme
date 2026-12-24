# Les contacts d'un client : à qui part chaque envoi

*Écrit le 24/12/2026 (1.390.413), chantier « Plusieurs adresses et contacts par client » de `docs/plan-chantiers.md`. Les adresses de
livraison sont dans `docs/livraisons.md`.*

## En bref

Une fiche ne tenait qu'une personne, un e-mail et un téléphone. Chez un hôtel, la facture va à la comptable, le devis au responsable des
achats, le bon au magasinier : jusqu'ici, on retapait l'adresse à chaque envoi, ou la relance partait au directeur. Le client garde
maintenant ses autres contacts, et ce que chacun reçoit.

## Les règles

- **Le contact principal reste celui de la fiche** (`contact`, `email`, `phone`) : rien ne change pour un client qui n'en a qu'un, et c'est lui
  qui s'imprime sur les pièces. Les autres sont dans `client.contacts` : `{ id, nom, role, email, phone, recoit }`.
- **Ce qu'un contact reçoit** (`recoit`) : `factures` (et avoirs), `relances` (et relevés de compte), `devis` (et proformas), `bons` (commandes et
  bons de livraison). Un contrat va toujours au contact principal.
- **À qui part un envoi** : à ceux qui reçoivent cette sorte de pièce ; s'il n'y en a pas, au contact principal. Un contact que rien ne
  désigne est proposé, **jamais coché** ; sur une fiche sans e-mail, l'envoi demande donc de choisir. Une seule fonction le dit :
  `destinatairesPour(client, sorte)`, pour l'e-mail, WhatsApp, la relance (d'une facture, d'un client) et le relevé.
- **Au moment d'envoyer**, la fenêtre montre tous les contacts, ceux qui reçoivent cette sorte d'abord, et l'on coche qui l'on veut ; changer
  ici ne réécrit pas la fiche. Par WhatsApp, un seul numéro : un portable plutôt qu'un fixe.
- **Il faut un nom, et de quoi joindre la personne** (un e-mail ou un téléphone). Rien ne s'écrit avant « Enregistrer » ; retirer s'annule.
- **La recherche** retrouve le client par le nom, l'e-mail ou le numéro d'un de ses contacts.
- **Ils ne sortent jamais d'eux-mêmes** : rien n'en est imprimé, l'espace du client ne les reçoit pas, la facture émise ne les garde pas.
- **Qui les voit et les change** : comme le reste de la fiche (`ventes.pieces.voir`, `ventes.client.modifier`).

## Envoyer un bon depuis lui-même

Une commande, un bon, une proforma ou un contrat ouvert n'avait aucun geste pour partir : seule la liste le proposait. Son menu « ⋯ » a
maintenant « Envoyer » (par e-mail, par WhatsApp), et n'appelle plus « brouillon » un bon qui a son numéro.

## Les tests

`tests/moteur/contacts-client-1390-413.test.ts` (qui reçoit quoi, et ce qui n'en sort jamais), `tests/web/contacts-client-1390-413.test.ts`
(la fiche, les envois, les relances, le téléphone). Preuves V67.

## Pas encore

- Les contacts ne s'importent ni ne s'exportent dans les fichiers de clients : l'export complet les garde.
- Un fournisseur n'a qu'un contact.
