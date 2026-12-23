// Les textes du module Achats (14 § 5) : ce que font ses gestes. Déclarés dès que le module est chargé.

import { declarerTextes } from '../../textes/index.ts';

declarerTextes({
  'geste.achats.pieces.voir': 'voir les achats et les fournisseurs',
  'geste.achats.facture.lire': 'lire une facture d\'achat en photo ou en PDF',

  // La lecture d'une facture d'achat (brique 84 ; 14 § 2.3) : ce qui se refuse…
  // (27/10/2026) Seule l'IA de Claude lit les pièces : sans elle, rien ne se lit.
  'achats.lecture.indisponible': 'la lecture par l\'IA n\'est pas branchée sur ce serveur : rien n\'a été lu. Joins la pièce et saisis-la à la main',
  'achats.lecture.pas_ouverte': 'la lecture par l\'IA n\'est pas encore ouverte pour ton entreprise : rien n\'a été lu. Joins la pièce et saisis-la à la main',
  'achats.lecture.ia_coupee': 'la lecture par l\'IA est coupée dans les réglages de l\'entreprise : rien n\'a été lu. Rallume-la dans Réglages › Confidentialité › Lecture des factures d\'achat par l\'IA, ou saisis la pièce à la main',
  'achats.lecture.ia_accord': 'la pièce ne part chez l\'IA qu\'avec ton accord pour ce fichier : rien n\'a été lu. Clique sur « Lire avec l\'IA » pour la lire',
  'achats.lecture.piece_absente': 'la photo de « {nom} » n\'est pas arrivée au serveur : envoie-la de nouveau',
  'achats.lecture.format': 'le fichier « {nom} » n\'est ni une photo (JPEG, PNG, WEBP) ni un PDF : rien n\'a été lu',
  'achats.lecture.trop_lourd': 'le fichier « {nom} » fait {taille} Mo : au-delà de {limite} Mo, il ne se lit pas. Prends une photo moins lourde',
  // … et ce que la relecture dit (deux chemins, un chiffre).
  'achats.lecture.total_juste': 'recompté depuis les montants lus, le total fait {total} : c\'est celui de la pièce',
  // (1.390.387) Ce que la pièce imprime face à ce que ses lignes donnent (lecture-piece.js, `controleLecture`).
  'achats.lecture.total_ecart': 'recompté ligne par ligne, {detail}. SkanFact ne choisit pas : vérifie ces montants sur la pièce',
  'achats.lecture.ecart_total': 'le total à payer fait {calcule} et la pièce annonce {lu}',
  'achats.lecture.ecart_net': 'le net à payer fait {calcule} et la pièce annonce {lu}',
  'achats.lecture.ecart_ht': 'le hors taxes fait {calcule} et la pièce annonce {lu}',
  'achats.lecture.ecart_tva': 'la TVA fait {calcule} et la pièce annonce {lu}',
  'achats.lecture.ecart_taux': 'la TVA à {taux} % fait {calcule} et la pièce annonce {lu}',
  'achats.lecture.total_absent': 'le total à payer de la pièce ne se lit pas : compare-le avec celui de l\'achat avant d\'enregistrer',
  'achats.lecture.prix_ttc': 'les prix de la pièce sont TTC : {ttc} = {ht} hors taxes + {tva} de TVA',
  'achats.lecture.taux_absent_un': 'la pièce n\'écrit pas le taux de TVA d\'une ligne : choisis-le avant de valider',
  'achats.lecture.taux_absent': 'la pièce n\'écrit pas le taux de TVA de {n} lignes : choisis-le avant de valider',
  'achats.lecture.remise': 'la remise de {montant} en pied de pièce est répartie sur les lignes',
  'achats.lecture.avoir': 'la pièce se lit comme un avoir : confirme-le, il diminue ce que tu dois au fournisseur',
  'achats.lecture.autre_acheteur': 'la pièce porte le matricule {matricule}, et pas celui de ta société : vérifie qu\'elle t\'est bien adressée',
  'achats.lecture.fodec': 'la pièce porte un FODEC de {montant} : il est compté avec le timbre, dans « Timbre et frais ». À VÉRIFIER avec ton comptable',
  'achats.lecture.fodec_ligne': 'la pièce porte un FODEC de {montant} compris dans la base de sa TVA : il devient une ligne, au taux de la marchandise. À VÉRIFIER avec ton comptable',
  'achats.lecture.retenue': 'la pièce déduit une retenue à la source de {montant} : SkanFact la compte au règlement, pas sur la facture',
  'achats.lecture.devise': 'la pièce est en {devise} : saisis le taux de change sur l\'achat avant de l\'enregistrer',
  // La lecture par l'IA de Claude (Anthropic), hors de Tunisie (24/10/2026, branchée le 27/10/2026 : lecture-ia.ts).
  'achats.lecture.ia_sans_designation': 'ligne sans désignation lisible',
  // (1.390.292) La raison d'un échec, dite à la personne (lecture-ia.ts, RaisonIA) ; « ia_echec » : une panne de notre côté.
  'achats.lecture.ia_echec': 'l\'IA n\'a pas pu lire « {nom} » (un incident de notre côté) : rien n\'a été lu. Réessaie dans un moment, ou saisis la facture à la main',
  'achats.lecture.ia_surcharge': 'l\'IA de Claude est très demandée en ce moment et n\'a pas pu lire « {nom} » : rien n\'a été lu. Réessaie dans une minute, ou saisis la facture à la main',
  'achats.lecture.ia_delai': 'l\'IA n\'a pas fini de lire « {nom} » en {minutes} minutes : rien n\'a été lu. Réessaie ; un PDF de plusieurs pages se lit plus vite réduit à la page de la facture',
  'achats.lecture.ia_reseau': 'la liaison entre SkanFact et l\'IA a coupé pendant la lecture de « {nom} » : rien n\'a été lu. Réessaie dans une minute',
  'achats.lecture.ia_trop_longue': '« {nom} » a trop de lignes pour être lue d\'un coup : rien n\'a été lu. Envoie une page à la fois, ou saisis la facture à la main',
  'achats.lecture.ia_reponse': 'l\'IA a rendu pour « {nom} » une réponse que SkanFact ne sait pas relire : rien n\'a été lu. Réessaie ; si ça recommence, saisis la facture à la main',
  'achats.lecture.ia_occupee': 'l\'IA lit déjà une autre pièce pour toi ou ton entreprise : rien n\'a été envoyé. Réessaie dans {secondes} secondes',
  'achats.lecture.ia_refus': 'l\'IA a refusé de lire « {nom} » : rien n\'a été lu. Saisis la facture à la main',
  'achats.lecture.ia_pas_facture': 'l\'IA ne voit pas de facture d\'achat sur « {nom} » : vérifie que c\'est bien la pièce, nette et entière',
  // (1.390.292) Ce que l'IA voit à la place, dit à la personne ; une facture se lit une à la fois.
  // (1.390.294) « Importer avec l'IA » (import-ia.ts) : un classeur, un CSV, la photo ou le PDF d'un tableau.
  'achats.import.accord': 'le fichier ne part chez l\'IA qu\'avec ton accord pour ce fichier : rien n\'a été lu',
  'achats.import.vide': '« {nom} » est vide : aucune ligne à importer',
  'achats.import.illisible': '« {nom} » ne s\'ouvre pas : {raison}. Rien n\'a été lu',
  'achats.import.xls': '« {nom} » est un classeur Excel de l\'ancien format (.xls), que SkanFact n\'ouvre pas encore : rien n\'a été lu. Dans Excel : Fichier › Enregistrer sous… › « Classeur Excel (.xlsx) », puis choisis ce fichier-là',
  'achats.import.surcharge': 'l\'IA de Claude est très demandée en ce moment et n\'a pas pu lire « {nom} » : rien n\'a été importé. Réessaie dans une minute',
  'achats.import.delai': 'l\'IA n\'a pas fini de lire « {nom} » en {minutes} minutes : rien n\'a été importé. Réessaie ; un très grand fichier s\'importe mieux en deux morceaux',
  'achats.import.trop_longue': '« {nom} » a trop de lignes pour être lu d\'un coup : rien n\'a été importé. Coupe-le en deux fichiers',
  'achats.import.reponse': 'l\'IA a rendu pour « {nom} » une réponse que SkanFact ne sait pas relire : rien n\'a été importé. Réessaie',
  'achats.import.refus': 'l\'IA a refusé de lire « {nom} » : rien n\'a été importé',
  'achats.import.echec': 'l\'IA n\'a pas pu lire « {nom} » (un incident de notre côté) : rien n\'a été importé. Réessaie dans un moment',
  // (1.390.300) Ce que l'import dit d'une ligne (ses doutes) et du fichier (ses remarques), dans la langue de l'écran.
  'achats.import.champ.date': 'date',
  'achats.import.champ.echeance': 'échéance',
  'achats.import.champ.ht': 'hors taxes',
  'achats.import.champ.tva': 'TVA',
  'achats.import.champ.timbre': 'timbre',
  'achats.import.champ.ttc': 'TTC',
  'achats.import.doute.illisible': '{champ} illisible (« {valeur} »)',
  'achats.import.doute.paye': 'payé ? (« {valeur} »)',
  'achats.import.doute.sans_fournisseur': 'sans fournisseur',
  'achats.import.doute.sans_date': 'sans date',
  'achats.import.doute.ttc': 'le TTC ({ttc}) n\'est pas hors taxes + TVA ({calcule})',
  'achats.import.doute.ttc_timbre': 'le TTC ({ttc}) n\'est pas hors taxes + TVA + timbre ({calcule})',
  'achats.import.doute.sans_montant': 'sans montant',
  'achats.import.onglet_absent': 'l\'onglet « {nom} » que l\'IA a désigné n\'existe pas dans le fichier : il n\'est pas importé',
  'achats.import.total_sans_resultat': 'la case du total ({case}) est une formule sans résultat enregistré : le total ne se compare pas',
  'achats.import.total_imprime': 'le total imprimé',
  'achats.import.secours_xls': 'ton fichier (un classeur Excel de l\'ancien format) a été ouvert par le second système, chez Anthropic, puis effacé de chez eux',
  'achats.import.secours_autre': 'ton fichier (un classeur que SkanFact lit mal) a été ouvert par le second système, chez Anthropic, puis effacé de chez eux',
  'achats.lecture.ia_pas_facture_vu': 'sur « {nom} », l\'IA voit {vu}, pas une facture d\'achat : rien n\'a été lu. Elle lit une facture à la fois : prends en photo (ou en PDF) la facture elle-même',
});
