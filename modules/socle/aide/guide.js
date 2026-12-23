// Textes d'aide : les bulles « i » de l'interface et les articles de la rubrique Aide.
// Séparé de app.js pour que les explications se relisent et se corrigent facilement.
// Ton : tutoiement, phrases courtes, pas de jargon sans définition. Tout ce qui touche à la
// fiscalité tunisienne est marqué « À VÉRIFIER avec ton comptable ».
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SkanGuide = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  // ---------- bulles « i » ----------
  // clé → { t: titre, d: explication (HTML simple : <b>, <br>, <em>) }
  const INFO = {
    // — société —
    'co.name': { t: 'Raison sociale', d: 'Le nom officiel de ton entreprise, exactement comme sur ton registre de commerce (avec la forme juridique : SUARL, SARL, SA…). C\'est ce nom qui apparaît en haut de tous tes documents et qui engage juridiquement. Une facture déjà émise garde le nom, les coordonnées et le RIB du jour de son émission.', a: 'demarrer' },
    'co.matricule': { t: 'Matricule fiscal', d: 'Ton identifiant auprès de l\'administration fiscale, obligatoire sur toute facture. En Tunisie il ressemble à <b>1234567X/A/M/000</b>. Une facture sans matricule peut être refusée par le client ou par le fisc. <em>À VÉRIFIER avec ton comptable : le format complet à écrire.</em>', a: 'fiscal' },
    'co.taxRegime': { t: 'Régime fiscal', d: 'C\'est lui qui décide si tu factures la TVA — <b>pas ton métier</b>.<br><br><b>Réel</b> : tu factures la TVA, tu la déclares chaque mois et tu déduis celle de tes achats. C\'est le cas le plus courant.<br><b>Forfaitaire</b> : tu ne factures pas de TVA et tu ne la déduis pas.<br><b>Exonéré</b> : ton activité est exonérée de TVA.<br><br>Dans les deux derniers cas, la <b>colonne TVA disparaît</b> de tes documents et la mention légale s\'imprime à sa place — une facture sans TVA et sans mention est incomplète. Le taux des nouvelles lignes passe alors à 0 % et ne se modifie plus.<br><br><em>À VÉRIFIER avec ton comptable : le régime dépend de ton chiffre d\'affaires et de ta forme juridique, et la mention exacte de l\'article invoqué.</em>', a: 'fiscal' },
    'co.rc': { t: 'Registre de commerce (RC)', d: 'Le numéro que tu as reçu en immatriculant ton entreprise au registre national des entreprises. Il s\'affiche dans le petit texte en bas de tes documents. Ce n\'est pas obligatoire partout, mais ça fait sérieux et beaucoup de clients le demandent.' },
    'xf.periode': { t: 'La période à exporter', d: 'Les factures et les avoirs <b>émis</b> entre ces deux dates : un trimestre en un seul fichier, l\'année, ou du… au… Le CSV reprend le journal des ventes, colonne par colonne ; les PDF, une pièce par fichier. Les brouillons ne partent pas : ils n\'ont pas encore de numéro.', a: 'compta' },
    'co.forme': { t: 'Forme juridique', d: 'En nom propre (personne physique, patente) ou société (SARL, SUARL, SA…). Elle décide du jour limite de ta déclaration mensuelle : le 15 du mois suivant en nom propre, le 28 pour une société. Sans réponse, le calendrier garde le 28 et te rappelle le 15 du nom propre. Une société porte aussi sur ses factures la mention « Droit de timbre payé sur déclaration ». <em>À VÉRIFIER avec ton comptable.</em>', a: 'fiscal' },
    'co.capital': { t: 'Capital social', d: 'La somme que les associés ont apportée à la création de la société (par exemple « 1 000 DT »). Elle figure dans les mentions légales en bas des documents. Une entreprise individuelle n\'a pas de capital : laisse vide.' },
    'co.address': { t: 'Adresse', d: 'L\'adresse du siège social, celle qui est déclarée. Écris-la sur plusieurs lignes (rue, puis code postal et ville) : elle sera reproduite telle quelle sur les documents.' },
    'co.tagline': { t: 'Slogan', d: 'Une ligne courte sous ton nom qui dit ce que tu fais, par exemple « Cybersécurité · Infrastructure · Services informatiques ». Optionnel, mais utile quand un client reçoit ton devis sans te connaître.' },
    'co.phone': { t: 'Téléphone', d: 'S\'imprime en haut de chaque devis, facture et relevé de compte, avec ton email : c\'est le numéro que ton client appellera. Mets celui où l\'on te répond.' },
    'co.email': { t: 'E-mail', d: 'S\'imprime en haut de chaque devis, facture et relevé de compte. SkanFact n\'envoie rien depuis cette adresse : un envoi part de ta messagerie, avec le compte qui y est ouvert.' },
    'co.managerName': { t: 'Gérant (qui signe)', d: 'Le nom de la personne qui représente la société. Il s\'imprime sur les documents du personnel — « Je soussigné… » d\'une attestation ou d\'un certificat de travail, et sous « Pour la société » à la signature. Les devis et factures ne le portent pas.' },
    'co.website': { t: 'Site web', d: 'Facultatif. S\'il est rempli, il s\'imprime sous ton téléphone et ton email, en haut de chaque devis et facture.' },
    'co.logo': { t: 'Logo', d: 'Une image PNG, JPG ou SVG (1 Mo maximum) affichée en haut à gauche de tes documents. Préfère un fond transparent ou blanc. Sans logo, seul ton nom s\'affiche : c\'est propre aussi.' },
    'co.stampImage': { t: 'Cachet / signature', d: 'La photo de ton cachet d\'entreprise ou de ta signature. Elle se place dans la case « Cachet et signature » en bas des documents, ce qui t\'évite d\'imprimer, signer, scanner. Astuce : signe sur une feuille blanche, photographie-la en plein jour, recadre.' },
    'co.colors': { t: 'Couleurs', d: 'La couleur du texte est celle de TOUT le texte de tes documents ; la couleur d\'accent colore le numéro de la pièce, les titres de rubrique, « Net à payer » et les fonds légers. Elles ne changent que les devis et les factures, pas l\'application. Une couleur trop claire se lit mal sur la page blanche : « Changer le logo, le cachet ou les couleurs… » te le dit avant d\'enregistrer.', a: 'demarrer' },
    'mq.titre': { t: 'Ta facture à ton image', d: 'Ton logo, ton cachet et ta couleur, réglés en regardant ta prochaine facture — son vrai numéro, tes prestations, ton premier client. Rien n\'est enregistré avant ton clic : la facture d\'aperçu n\'existe que dans cette fenêtre, elle ne prend aucun numéro.', a: 'demarrer' },
    'mq.accent': { t: 'Couleur d\'accent', d: 'Elle colore le numéro de la pièce, les petits titres de rubrique, « Net à payer » et les fonds légers. Les pastilles proposées se lisent toutes sur une page blanche ; « Autre… » accepte n\'importe quelle couleur, et SkanFact te prévient si elle devient trop claire pour être lue.', a: 'demarrer' },
    'mq.principale': { t: 'Couleur du texte', d: 'C\'est la couleur de TOUT le texte de tes documents : adresses, lignes, conditions. Un noir bleuté se lit le mieux ; une couleur claire rendrait la facture illisible à l\'impression. « Couleurs d\'origine » remet les deux couleurs de départ.', a: 'demarrer' },
    // — apparence —
    'ap.theme': { t: 'Thème', d: 'L\'apparence de l\'application POUR TOI, sur cet appareil : clair, sombre, ou comme le réglage de ton ordinateur. Elle ne change pas celle de tes collègues. Les documents PDF restent toujours clairs, quel que soit le thème.' },
    'ap.densite': { t: 'Taille du texte', d: '« Grand » écrit tout plus gros, sur cet appareil seulement : ton téléphone peut être en grand et ton ordinateur en normal. Tes documents imprimés ne changent pas. Sur un ordinateur, « Compact » fait l\'inverse : plus de lignes à l\'écran.' },
    'ap.defaultLang': { t: 'Langue des documents par défaut', d: 'La langue utilisée pour les nouveaux devis et factures. Tu peux toujours la changer document par document, ou la fixer par client (utile pour un client étranger).' },
    // — paiement —
    'pay.bank': { t: 'Banque et RIB', d: 'Ton RIB (Relevé d\'Identité Bancaire) s\'affiche sur les factures, dans le bloc « Règlement ». C\'est ce que ton client copie pour faire le virement : vérifie-le deux fois, une erreur ici, c\'est un paiement qui n\'arrive jamais.', a: 'paiements' },
    'pay.terms': { t: 'Conditions de paiement', d: 'La phrase imprimée sur chaque facture pour dire COMMENT te payer. Exemple : « Paiement par virement bancaire. » La date limite, elle, s\'imprime toute seule d\'après ton délai de paiement (« À régler avant le … ») : ne la répète pas ici, sinon les deux finissent par se contredire — « à réception » sur une facture à trente jours, c\'est le client qui choisit lequel il lit.' },
    // — documents —
    'doc.defaultVat': { t: 'TVA des nouvelles lignes', d: 'Le taux proposé chaque fois que tu ajoutes une ligne à la main dans un devis, une facture ou un article du catalogue. SkanFact l\'a réglé au démarrage d\'après ton régime fiscal ; tu peux toujours changer le taux ligne par ligne. Si ton activité est exonérée, mets <b>0 %</b> ici une fois pour toutes. <em>À VÉRIFIER avec ton comptable : le taux qui s\'applique à chacune de tes prestations.</em>', a: 'fiscal' },
    'doc.stampFee': { t: 'Timbre fiscal', d: 'Une taxe fixe que l\'État tunisien ajoute à chaque facture, indépendamment du montant (1 DT au moment où ces lignes sont écrites). Elle s\'ajoute après la TVA. Elle ne s\'applique pas aux devis.<br><br>Si ton entreprise est une <b>société</b> (Réglages › Entreprise), tes factures et tes avoirs portent la mention « Droit de timbre payé sur déclaration » sous la ligne du timbre. <em>À VÉRIFIER avec ton comptable : le montant en vigueur et les cas d\'exonération.</em>', a: 'fiscal' },
    'doc.autorisationTimbre': { t: 'Autorisation du timbre', d: 'Le numéro et la date de l\'autorisation de payer le timbre sur déclaration, si l\'administration t\'en a donné une : « 1234 du 12/03/2024 ». Ils s\'impriment après la mention du timbre, sur tes factures et tes avoirs. <b>Laisse vide</b> si tu n\'en as pas : une société soumise à l\'impôt sur les sociétés n\'en a pas besoin, pour elle ce paiement est la règle. <em>À VÉRIFIER avec ton comptable.</em>', a: 'fiscal' },
    'doc.quoteValidity': { t: 'Validité des devis', d: 'Le nombre de jours pendant lesquels ton prix reste garanti. Au-delà, tu es libre de refaire un devis à un autre prix. 30 jours est l\'usage. La date calculée s\'imprime sur le devis.' },
    'doc.encoursAccord': { t: 'Accord d\'un responsable', d: 'Chaque client peut avoir un <b>encours autorisé</b> (sa fiche) : ce qu\'il peut devoir au plus. Sans ce réglage, SkanFact avertit avant d\'émettre une facture qui le dépasse, et la personne décide. Avec lui, un commercial ne l\'émet qu\'avec l\'<b>accord</b> du propriétaire ou d\'un administrateur : il le demande d\'un clic, le responsable accorde ou refuse depuis son accueil ou la page « Demandes d\'accord », et la facture émise garde les deux noms. Une demande couvre le montant demandé : si la facture grossit ensuite, le bouton dit « Redemander l\'accord » (le responsable ne peut pas accorder l\'ancien montant) ; si elle redescend sous ce qui est permis, elle s\'émet sans accord. Le propriétaire et l\'administrateur émettent sans accord.' },
    'doc.remiseAccord': { t: 'Remise permise sans accord', d: 'La remise globale qu\'un commercial peut faire seul, en %. Au-delà, il ne peut émettre la facture qu\'avec l\'<b>accord</b> du propriétaire ou d\'un administrateur, qu\'il demande d\'un clic. Vide : pas de seuil, chacun remise comme avant. Le propriétaire et l\'administrateur remisent sans accord.' },
    'doc.commandeAccord': { t: 'Commande fournisseur permise sans accord', d: 'Le montant hors taxes, dans la devise de l\'entreprise, d\'une commande fournisseur qui part sans accord. Au-delà, la commande s\'enregistre en brouillon et ne part (« Envoyée ») qu\'avec l\'<b>accord</b> du propriétaire ou d\'un administrateur, demandé d\'un clic ; une commande en devise se compte à son taux. Vide : pas de seuil. Le propriétaire et l\'administrateur commandent sans accord.' },
    'doc.paymentDays': { t: 'Délai de paiement', d: 'Le nombre de jours dont ton client dispose pour payer, à partir de la date de facture. Il sert à calculer l\'échéance imprimée sur la facture, et c\'est lui qui déclenche le passage en « en retard » dans l\'application.' },
    'doc.numerotation': { t: 'Numérotation de tes pièces', d: 'Tu facturais déjà avant SkanFact — dans un autre logiciel, sur un carnet ? Ta série de l\'année ne repart pas à 001 : indique le numéro de ta <b>dernière</b> pièce émise ailleurs, et la prochaine le suivra (47 → FAC-2026-048). Dès qu\'une facture ou un avoir de l\'année a reçu son numéro dans SkanFact, la suite est tenue par l\'application et ne se touche plus : c\'est ce qui garantit une série sans trou ni doublon. C\'est un réglage du propriétaire ou d\'un administrateur ; la fenêtre d\'émission annonce le numéro que le serveur donnera. <em>À VÉRIFIER avec ton comptable : la reprise d\'une numérotation commencée ailleurs.</em>', a: 'facture' },
    'doc.numDerniere': { t: 'Dernière pièce émise ailleurs', d: 'Le numéro de la dernière pièce de l\'année que tu as émise AVANT SkanFact, sans le préfixe : <b>47</b> pour FAC-2026-047. Laisse vide si tu n\'as rien émis cette année. On ne peut pas descendre sous une pièce déjà numérotée ici : la suite annoncée à droite se recalcule pendant que tu tapes.', a: 'facture' },
    'doc.withholdingThreshold': { t: 'Seuil de retenue à la source', d: 'SkanFact applique déjà le seuil de la <b>règle commune</b> (écrit dans la case quand elle est vide) : sous ce montant TTC hors timbre, une facture de vente ne porte pas de retenue, et l\'éditeur le dit. Ce champ, lui, ne retire rien : réglé plus haut que la règle commune, il te <b>prévient</b> quand une facture porte une retenue sous ton montant. Vide, il ne fait rien. <em>À VÉRIFIER avec ton comptable</em> : le seuil, et les retenues (honoraires, loyers) qui s\'appliquent quel que soit le montant.', a: 'fiscal' },
    'doc.withholdingDefault': { t: 'Retenue à la source par défaut', d: 'Le taux appliqué automatiquement aux nouvelles factures. Laisse « Aucune » si la plupart de tes clients sont des particuliers, et règle le taux client par client pour les sociétés et les administrations. Les taux proposés sont ceux qu\'on rencontre le plus ; « Autre taux… » accepte n\'importe quel autre. <em>À VÉRIFIER avec ton comptable.</em>', a: 'fiscal' },
    'doc.currency': { t: 'Devise', d: 'La monnaie de ton entreprise, celle de ta comptabilité (DT pour le dinar tunisien). Les statistiques et le journal des ventes sont toujours exprimés dans cette monnaie, même quand tu factures un client en euros.' },
    'doc.quoteTerms': { t: 'Conditions des devis', d: 'Le texte imprimé en bas de chaque devis, sous la validité. Il sert à expliquer comment le client accepte : « retournez-le daté et signé avec la mention Bon pour accord ». Un devis signé est la meilleure preuve en cas de litige.' },
    'doc.footer': { t: 'Pied de page des documents', d: 'La ligne discrète en bas de chaque page. Elle sert aux mentions légales : nom, matricule fiscal, RC et capital y sont ajoutés automatiquement.' },
    'doc.en': { t: 'Textes en anglais', d: 'Utilisés à la place des textes français quand un document est en anglais (Langue du document = English). Le slogan et le pied laissés vides reprennent leur version française.' },
    // — emails —
    'pay.bic': { t: 'Code SWIFT (BIC)', d: 'L\'adresse internationale de ta banque : huit caractères, ou onze avec l\'agence. La banque d\'un client à l\'étranger le demande avec ton IBAN pour te virer. Il s\'imprime sur tes factures pour l\'étranger seulement. Ta banque te le donne ; il est souvent écrit sur ton relevé d\'identité bancaire.' },
    'pay.ibanSociete': { t: 'IBAN', d: 'Ton numéro de compte écrit à l\'international : TN59, puis les 20 chiffres de ton RIB. SkanFact le calcule, tu n\'as rien à taper. Il s\'imprime à la place du RIB quand ta facture part à l\'étranger : dans une autre devise, en exportation, en anglais, ou pour un client au numéro fiscal étranger.' },
    'pay.rib': { t: 'RIB', d: 'Les 20 chiffres d\'un compte bancaire tunisien : la banque (2), l\'agence (3), le numéro de compte (13) et la clé (2). La clé permet de vérifier les dix-huit autres : SkanFact la contrôle pendant que tu tapes, et une faute de frappe se voit tout de suite — avant de partir imprimée sur une facture. Un IBAN (TN59 suivi des 20 chiffres, ou celui d\'un compte à l\'étranger) est accepté aussi. C\'est un avertissement, jamais un refus.' },
    'mail.templates': { t: 'Modèles d\'email', d: 'Les textes préparés pour chaque situation. Les mots entre accolades sont remplacés automatiquement : <b>{numero}</b>, <b>{client}</b>, <b>{objet}</b>, <b>{montant}</b>, <b>{echeance}</b>, <b>{jours}</b>, <b>{societe}</b>, <b>{reference}</b>. Tu peux tout réécrire à ta façon : c\'est ta voix, pas la mienne.' },
    // — mises à jour / sécurité / données —
    'data.demo': { t: 'L\'exemple', d: 'Ton entreprise d\'essai, remplie de cinq ans d\'activité inventée : clients, devis, factures, achats, salariés, relances, contrats. Parfait pour explorer sans rien casser. Elle vit à part, et le reste pour toujours : rien de ce que tu y fais ne touche une vraie entreprise. Ses factures sont émises et numérotées par le serveur, comme les tiennes.' },
    // — éditeur de document —
    'ed.client': { t: 'Client', d: 'Clique et <b>tape les premières lettres</b> : la liste se filtre sur le nom, la personne à contacter, l\'email, le téléphone et le matricule fiscal. Les flèches puis Entrée choisissent au clavier. « + Nouveau client » crée la fiche sans quitter le document. Son adresse, son matricule fiscal, sa langue, sa devise et son taux de retenue à la source sont ensuite repris automatiquement.' },
    'ed.date': { t: 'Date du document', d: 'La date qui s\'imprime et qui compte pour ta comptabilité : une facture datée du 31 janvier appartient à janvier, même émise le 2 février. C\'est aussi elle qui détermine l\'année du numéro (FAC-2026-001).<br>Écris-la comme tu veux (12/03/2026, 12-3-26, ou même 12032026), ou clique sur l\'icône calendrier. Les flèches <b>↑</b> et <b>↓</b> avancent ou reculent d\'un jour. Une date qui n\'existe pas, comme le 31 février, est refusée.' },
    'ed.due': { t: 'Échéance', d: 'La date limite de paiement, calculée à partir de ton délai par défaut. Passé ce jour et si la facture n\'est pas soldée, elle bascule automatiquement « en retard » et apparaît dans les Relances. Dans le calendrier, les boutons <b>+7 j</b>, <b>+15 j</b> et <b>+30 j</b> repoussent l\'échéance en un clic.' },
    'ed.validUntil': { t: 'Valable jusqu\'au', d: 'La date après laquelle ton prix n\'est plus garanti. Elle s\'imprime sur le devis. C\'est un argument utile : un client hésitant se décide plus vite quand une date est écrite. Dans le calendrier, <b>+7 j</b>, <b>+15 j</b> et <b>+30 j</b> allongent la validité en un clic.' },
    'ed.subject': { t: 'Objet', d: 'Une phrase qui résume la prestation, par exemple « Fourniture et pose de six portes intérieures ». Elle s\'affiche en grand sur le document et sert à retrouver le document plus tard dans la recherche.' },
    'ed.reference': { t: 'Référence', d: 'Le numéro de commande ou de marché que ton client t\'a donné (« BC 118 »). Beaucoup de sociétés et d\'administrations refusent de payer une facture qui ne rappelle pas leur référence.' },
    'ed.lang': { t: 'Langue du document', d: 'Français ou anglais. Tout le document change : titres, colonnes, conditions, et même le montant écrit en toutes lettres.' },
    'ed.docCurrency': { t: 'Devise du document', d: 'La monnaie dans laquelle tu factures ce client. Pour une devise étrangère, indique le taux de change : ta comptabilité reste tenue en dinars, convertie à ce taux.' },
    'ed.rate': { t: 'Taux de change', d: 'Combien vaut <b>une unité</b> de la devise étrangère en dinars le jour de la facture (par exemple 1 EUR = 3,4 DT). Le taux s\'imprime sur le document et sert à convertir le montant dans ton journal des ventes.' },
    'ed.statusQuote': { t: 'Statut du devis', d: '<b>Brouillon</b> : en préparation. <b>Envoyé</b> : chez le client, en attente de réponse. <b>Accepté</b> : il a dit oui (passe tout seul à accepté quand tu convertis en facture). <b>Refusé</b> : c\'est non, et c\'est une information utile pour ton taux de conversion.' },
    'ed.statusInvoice': { t: 'Statut de la facture', d: 'Tu ne le saisis jamais : il se déduit de la réalité. Tant qu\'aucun paiement n\'est enregistré, la facture est « émise » (qu\'elle soit partie chez le client ou pas encore), puis « en retard » après l\'échéance ; un paiement partiel la rend « partiellement payée », le solde la rend « payée ». Un avoir total la rend « annulée ».' },
    'ed.draftNumber': { t: 'Numéro attribué à l\'émission', d: 'Un brouillon de facture n\'a pas de numéro. Le numéro définitif n\'est donné qu\'au clic sur « Émettre ». C\'est ce qui garantit une numérotation continue, sans trou : tu peux préparer et jeter autant de brouillons que tu veux.' },
    'ed.discount': { t: 'Remise globale', d: 'Un pourcentage retiré du total HT, avant la TVA. Elle s\'affiche en clair sur le document, ce que les clients apprécient. Pour une remise sur une seule ligne, baisse plutôt son prix unitaire.' },
    'ed.withholding': { t: 'Retenue à la source', d: 'Une partie du montant que ton client garde et verse directement au fisc à ta place. Tu ne reçois donc que le « net à payer ». Ce n\'est pas une perte : tu récupères cette somme sur ton impôt, à condition d\'avoir <b>l\'attestation de retenue</b> que ton client doit te remettre. Le taux se choisit dans la liste ; s\'il n\'y figure pas, <b>« Autre taux… »</b> te laisse le saisir, et il rejoint ensuite tes propositions. <em>À VÉRIFIER avec ton comptable : le taux qui s\'applique à ta prestation et la base de calcul.</em>' },
    'ed.depositAmount': { t: 'Acompte en montant', d: 'Un acompte se négocie souvent en dinars (« 5 000 à la commande ») plutôt qu\'en pourcentage. Saisis le montant TTC que tu veux encaisser : la facture d\'acompte fera <b>ce montant TTC exactement</b>, au millime, répartie entre les taux de TVA du devis. Le timbre fiscal s\'y ajoute, comme sur toute facture — ce que ton client paiera s\'affiche juste en dessous. La facture de solde déduira exactement ce que l\'acompte a facturé.', a: 'acompte' },
    'ed.applyStamp': { t: 'Timbre fiscal sur ce document', d: 'Coché par défaut sur les factures. Décoche si ce document n\'y est pas soumis. Les avoirs n\'en portent pas, sauf si tu coches la case. <em>À VÉRIFIER avec ton comptable.</em>' },
    'ed.unit': { t: 'Unité', d: 'Ce que tu comptes dans la colonne Qté : des heures, des jours, des mois, des unités, un forfait… Elle s\'imprime à côté de la quantité sur le document (« 3 j », « 12 mois ») et rend le prix compréhensible. Si ton métier a une unité que la liste ne propose pas, choisis <b>Autre…</b> et écris-la : elle restera proposée ensuite. Laisse sur « — » si l\'unité n\'apporte rien.' },
    // — fiche d'un contrat récurrent —
    'contrat.fiche': { t: 'Fiche du contrat', d: 'Tout ce que fait ce contrat : ce qu\'il facturera à la prochaine échéance, ce qu\'il a déjà facturé, et la liste des factures qu\'il a produites. Un contrat ne s\'envoie pas au client : c\'est une règle interne qui fabrique des brouillons de facture à date fixe. Ce sont ces factures que ton client reçoit.' },
    'contrat.apercu': { t: 'Aperçu de la prochaine facture', d: 'Exactement ce que ton client recevra à la prochaine échéance, mois résolu compris. Si quelque chose ne va pas ici, clique sur « Modifier » : la facture n\'est pas encore créée, rien n\'est figé.' },
    'contrat.montant': { t: 'Montant par facture', d: 'Ce que le contrat facture à chaque échéance, hors taxes puis toutes taxes comprises. Multiplie-le par le nombre d\'échéances de l\'année pour connaître ce que ce client te rapporte de façon sûre.' },
    'contrat.client': { t: 'Client du contrat', d: 'Chaque facture préparée par ce contrat sera à son nom, avec ses conditions (retenue à la source, exonération de timbre) reprises de sa fiche au moment où le brouillon est créé.' },
    'contrat.periode': { t: 'Période', d: 'Le rythme des factures : chaque mois, chaque trimestre, chaque année… Un entretien mensuel de menuiseries se facture « chaque mois » ; un contrat annuel de maintenance, « chaque année ».' },
    'contrat.objet': { t: 'Objet des factures', d: 'Ce qui s\'écrit en objet de chaque facture. Écris <b>{mois}</b> là où le mois facturé doit apparaître : « Entretien des portes — {mois} » donnera « Entretien des portes — octobre 2026 » sur la facture d\'octobre, sans que tu aies à le retaper.' },
    'contrat.jour': { t: 'Jour du mois', d: 'Le jour où la facture est préparée, chaque période. Un 31 devient le dernier jour des mois plus courts : le 30 avril, le 28 février.' },
    'contrat.seul': { t: 'Émise seule', d: 'Cochée, <b>SkanFact émet lui-même</b> chaque facture du contrat au début de sa journée, avec son numéro, comme si tu avais cliqué « Émettre » : pas de brouillon à relire. Pour un abonnement dont le montant ne change pas. Une émission impossible (un client supprimé, une fiche incomplète) est dite ici, et se retente. Seuls le propriétaire et un administrateur la cochent. Elle ne part pas chez le client : l\'accueil te dit de l\'envoyer. La signature et l\'envoi à la TTN restent à faire par toi.' },
    'contrat.actif': { t: 'Contrat actif', d: 'Décoché, le contrat est <b>suspendu</b> : plus aucun brouillon n\'est préparé, et les échéances passées pendant la suspension ne sont pas rattrapées quand tu le recoches. Le contrat et ses factures restent là.' },
    'contrat.devise': { t: 'Devise des factures', d: 'La monnaie dans laquelle le contrat facture : chaque facture qu\'il prépare la reprend. Elle vient du client quand tu le choisis ; les prix des lignes se saisissent dans cette devise.' },
    'contrat.export': { t: 'Vente à l\'exportation', d: 'Pour un client à l\'étranger : chaque facture du contrat part sans TVA et sans droit de timbre, avec la mention « vente à l\'exportation », comme si tu cochais la case sur la facture. Proposée cochée quand la dernière facture de ce client l\'était. À VÉRIFIER avec ton comptable : une prestation rendue à l\'étranger n\'est pas toujours exonérée.' },
    'contrat.taux': { t: 'Taux de change', d: 'Combien vaut une unité de la devise en dinars. Chaque facture préparée le reprend comme point de départ : tu l\'ajustes sur la facture au taux du jour avant de l\'émettre. Sans lui, la comptabilité compterait 1 € pour 1 DT.' },
    'contrat.fin': { t: 'Fin du contrat', d: 'Facultatif. Un entretien de douze mois, un bail, un abonnement d\'une saison : la dernière facture est celle dont l\'échéance tombe au plus tard ce jour-là, puis le contrat ne produit plus rien et passe « terminé ». Vide, le contrat court sans fin. Tu peux reculer la fin à tout moment pour le prolonger.' },
    'contrat.next': { t: 'Prochaine facture', d: 'La date de la prochaine échéance. Quand elle est atteinte, SkanFact prépare un <b>brouillon</b> de facture et te le signale sur l\'accueil : rien n\'est émis dans ton dos, tu relis puis tu émets.' },
    'contrat.total': { t: 'Facturé depuis le début', d: 'La somme hors taxes de toutes les factures émises par ce contrat, moins les avoirs faits sur ces factures. Les brouillons pas encore émis n\'y sont pas comptés : tant qu\'une facture n\'est pas émise, elle n\'existe pas comptablement.' },
    'contrat.encaisse': { t: 'Encaissé', d: 'L\'argent que ton client a vraiment versé pour les factures de ce contrat, tel qu\'il est arrivé sur ton compte (au taux du jour du règlement pour une pièce en devise), remboursements déduits. C\'est le même chiffre que la Trésorerie. Dessous, ce qui reste à encaisser, toutes taxes comprises, avoirs et retenue à la source déduits : ce n\'est pas « facturé moins encaissé », parce que le facturé est hors taxes.' },
    'contrat.lignes': { t: 'Les lignes du contrat', d: 'Elles sont recopiées telles quelles dans chaque facture générée. <b>{mois}</b> écrit dedans est remplacé par le mois facturé, et <b>{annee}</b> par l\'année : « Maintenance — {mois} » devient « Maintenance — octobre 2026 ». Tape le nom d\'un article : ton catalogue se propose, avec le prix de ce client. Un article suivi en stock sort du stock à chaque facture.' },
    'contrat.factures': { t: 'Factures générées', d: 'Toutes les factures nées de ce contrat, brouillons compris. Clique sur une ligne pour l\'ouvrir. Depuis une de ces factures, un lien ramène ici.' },
    'ed.lines': { t: 'Les lignes du document', d: 'Une ligne par prestation. La <b>désignation</b> est le titre, la <b>description</b> le détail (facultative, elle rassure le client). <b>Qté</b> multiplie le prix unitaire : 3 heures, 12 mois, 1 forfait. Prends les prestations que tu factures souvent depuis le catalogue, tu gagneras du temps.' },
    'ed.vat': { t: 'TVA', d: 'La taxe que tu collectes pour l\'État et que tu lui reverses. Les taux tunisiens sont 0, 7, 13 et 19 %. Le taux dépend de la nature de la prestation, pas de ton choix. <em>À VÉRIFIER avec ton comptable : le taux qui s\'applique à chacun de tes services.</em>' },
    'ed.notes': { t: 'Notes', d: 'Un texte libre imprimé sur le document : délai d\'intervention, matériel non inclus, conditions particulières. Enregistre les phrases que tu réutilises en « textes prédéfinis » (page Catalogue) pour les insérer en un clic.' },
    'ed.preview': { t: 'Aperçu', d: 'Exactement ce que ton client recevra. Il se met à jour pendant que tu tapes. Le compteur indique le nombre de pages : si le document dépasse d\'un peu, les marges se resserrent toutes seules pour le ramener sur une page — mais seulement quand ça en fait vraiment gagner une.<br><br>Au-delà, le document est découpé en <b>vraies pages A4</b> : chacune porte le pied de page avec tes mentions légales et son numéro (« page 2 sur 3 »), les pages suivantes rappellent en tête le document et le client, et l\'en-tête des colonnes revient sur chaque page qui porte des lignes. Une facture de trente lignes se lit donc comme celle d\'un grand logiciel.<br><br>Cette colonne montre la page à la moitié de sa taille : pour <b>lire</b> le document, clique <b>Agrandir</b> (ou <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>A</kbd>) — il s\'ouvre sur toute la fenêtre, avec un zoom. Le bouton <b>Aperçu</b>, à côté, masque la colonne quand tu veux saisir sur toute la largeur.' },
    'ed.issue': { t: 'Émettre', d: 'Le moment où le document devient officiel : il reçoit son numéro définitif et n\'est plus modifiable. C\'est une règle comptable, pas un caprice du logiciel : une facture émise ne se corrige que par un <b>avoir</b>.', a: 'facture' },
    'ed.annulee': { t: 'Facture annulée', d: 'Une facture se marque annulée quand elle n\'aurait jamais dû partir — aucun paiement, aucun avoir. Elle garde son numéro (une numérotation ne se troue pas) mais ne compte plus nulle part : ni chiffre d\'affaires, ni TVA, ni reste à payer, ni écritures. « Rétablir la facture » la remet telle qu\'elle était. Pour corriger une facture que le client a reçue, la façon conforme reste l\'avoir.', a: 'facture' },
    'ed.locked': { t: 'Document verrouillé', d: 'Cette facture est émise : son numéro est définitif et son contenu ne bouge plus. Pour corriger une erreur, crée un avoir (total ou partiel). Tant qu\'aucun paiement ni avoir n\'existe, un déverrouillage de secours reste possible dans le menu « Plus ».', a: 'facture' },
    'buy.clos': { t: 'Achat d\'un mois clôturé', d: 'Ce mois a été clôturé : tout ce qui y est daté est figé, pour que les chiffres transmis à ton comptable ne changent plus en silence. L\'achat se lit, se règle et reçoit son justificatif (un règlement fait aujourd\'hui est daté d\'aujourd\'hui). Pour le corriger, saisis un <b>avoir du fournisseur</b> à la date d\'aujourd\'hui — c\'est ce que fait un fournisseur qui s\'est trompé ; ou rouvre le mois (Comptabilité → Clôtures), avec un motif.', a: 'cloture' },
    'ed.clos': { t: 'Pièce d\'un mois clôturé', d: 'Ce mois a été clôturé : tout ce qui y est daté est figé, pour que les chiffres transmis ne changent plus en silence. La pièce se lit, s\'imprime et s\'envoie. Pour en changer le contenu, « Refaire à la date d\'aujourd\'hui » en fabrique une copie modifiable ; rouvrir le mois reste possible (Comptabilité → Clôtures), avec un motif.', a: 'cloture' },
    'ed.payments': { t: 'Paiements', d: 'Enregistre chaque encaissement avec sa date, son montant et son mode. Plusieurs paiements partiels sont possibles. C\'est ce qui fait vivre ton « reste à encaisser », tes relances et ton délai moyen de paiement.' },
    'ed.credit': { t: 'Avoir', d: 'Le document qui annule tout ou partie d\'une facture déjà émise : erreur de montant, prestation non rendue, geste commercial. Il porte son propre numéro (AVO-…) et se déduit de ton chiffre d\'affaires.', a: 'avoir' },
    'ed.tropPercu': { t: 'Trop-perçu', d: 'Ton client a versé plus que ce que cette facture lui demande — le plus souvent parce qu\'un avoir a suivi son paiement. Cette somme <b>lui appartient</b> : rends-la-lui avec « Rembourser … au client », ou déduis-la de sa prochaine facture. Tant qu\'elle n\'est pas rendue, sa fiche et son relevé de compte la retranchent de ce qu\'il te doit.', a: 'avoir' },
    'ed.rembourser': { t: 'Rembourser le client', d: 'Enregistre l\'argent que tu rends au client, sur cette facture même. Il sort de ton compte (la Trésorerie le voit partir), le comptable reçoit l\'écriture au débit du client, et la facture redevient simplement réglée. Tu tapes le montant rendu, en positif, tel qu\'il figure sur le chèque ou le virement. À VÉRIFIER avec ton comptable : l\'écriture passe au compte du client, contre le compte de trésorerie choisi.', a: 'avoir' },
    'ed.deposit': { t: 'Facture d\'acompte', d: 'Une facture d\'une part du devis — un pourcentage ou un montant TTC —, émise avant de commencer le travail. Elle sécurise ta trésorerie sur les gros chantiers. La facture de solde déduira automatiquement ce qui a déjà été facturé.' },
    'ed.settle': { t: 'Facture de solde', d: 'La facture finale d\'un projet : elle reprend toutes les lignes du devis et retranche les acomptes déjà facturés. Ton client voit le détail complet et ne paie que ce qui reste.' },
    'ed.convert': { t: 'Convertir en facture', d: 'Crée un brouillon de facture reprenant le devis à l\'identique, et marque le devis « accepté ». Rien n\'est définitif tant que tu n\'as pas cliqué sur « Émettre ».' },
    'ed.template': { t: 'Modèles de documents', d: 'Une prestation type que tu vends souvent, enregistrée avec ses lignes, son objet et ses notes. Un nouveau devis identique se crée alors en deux clics.' },
    'set.efacture': { t: 'Facture électronique (El Fatoora)', d: 'Coche si ton entreprise doit émettre ses factures en électronique (loi de finances 2026, art. 53 : les prestataires de services ; qui exactement, et depuis quand : À VÉRIFIER avec ton comptable). SkanFact écrit le fichier TEIF de chaque facture et de chaque avoir à l\'émission. Soumise, une pièce dont le fichier serait refusé ne s\'émet pas, et SkanFact dit pourquoi avant de prendre le numéro. Non soumise, tes pièces s\'émettent comme avant, et leur fichier s\'écrit quand ta fiche et celle du client le permettent.' },
    'ed.signer': { t: 'Signer (DigiGo)', d: 'Signe le fichier El Fatoora de cette pièce (celui que SkanFact a écrit à l\'émission) avec le certificat DigiGo de ton signataire, chez TunTrust. Un code arrive sur SON téléphone : rien ne se signe sans lui. Le signataire se désigne dans Réglages → Facture électronique. Une pièce signée ne se signe plus : « Fichier pour El Fatoora » télécharge alors le fichier signé, celui qui se dépose à la TTN.' },
    'ed.teif': { t: 'Fichier pour El Fatoora', d: 'Fabrique le fichier électronique de cette pièce au format <b>TEIF</b> de Tunisie TradeNet, avec les mêmes montants que le PDF. SkanFact ne le signe pas et ne le dépose pas : tu le signes avec ta signature électronique (TunTrust, DigiGo) puis tu le déposes sur El Fatoora. Si ton matricule ou celui du client est incomplet, la fenêtre le dit d\'abord, avec le bouton qui ouvre la fiche. <em>À VÉRIFIER avec ton comptable : si tu es tenu à la facture électronique.</em>' },
    'ed.recurring': { t: 'Rendre récurrent', d: 'Transforme cette facture en contrat : SkanFact te proposera automatiquement la même facture chaque mois, trimestre ou année.' },
    // — listes et pages —
    'list.filters': { t: 'Filtres', d: 'La recherche porte sur le numéro, le nom du client ou du fournisseur, l\'objet — et le <b>nom des fichiers joints</b> : tape « bon de commande » ou « quittance » et la pièce qui porte ce justificatif remonte. Une ligne qui a son justificatif porte le 📎 (survole-le pour lire les noms). Combine-la avec le statut pour retrouver, par exemple, toutes les factures en retard d\'un client. Chaque filtre actif s\'affiche en pastille au-dessus de la liste (sa croix le retire), avec « Tout effacer » pour les retirer tous. Sur une grande liste, l\'année en cours est choisie d\'office : la pastille le dit (« choisie d\'office »), et « Tout effacer » te rend l\'historique complet. Passe sur « Toutes les années » pour chercher un document ancien.' },
    'dash.caMonth': { t: 'CA du mois', d: 'Chiffre d\'affaires <b>hors taxes</b> facturé depuis le 1er du mois, avoirs déduits. C\'est ce que tu as vendu, pas ce que tu as encaissé : une facture compte ici dès son émission, même impayée.' },
    'dash.open': { t: 'Reste à encaisser', d: 'L\'argent facturé qui n\'est pas encore arrivé sur ton compte. Quand ce nombre grossit alors que ton chiffre d\'affaires est bon, c\'est un signal : tu vends bien, mais tu es payé mal. Va voir les Relances.' },
    'dash.chart': { t: 'Activité des 12 derniers mois', d: 'En vert, ce que tu as facturé chaque mois (hors taxes, avoirs déduits). En bleu, ce que tu as réellement encaissé. L\'écart entre les deux courbes, c\'est ton décalage de trésorerie.' },
    'dash.conversion': { t: 'Devis → facture', d: 'Sur cent devis tranchés, combien ont été acceptés. En dessous de 30 %, tes prix ou ta cible posent question. Au-dessus de 80 %, tu es peut-être trop bon marché.' },
    'dash.delay': { t: 'Délai moyen de paiement', d: 'Le nombre de jours écoulés en moyenne entre la date de tes factures et leur paiement complet. Compare-le à ton délai annoncé : s\'il est deux fois plus long, tes conditions ne sont pas respectées.' },
    'dash.top': { t: 'Top clients', d: 'Tes plus gros clients de l\'année. Si le premier pèse plus de la moitié de ton chiffre d\'affaires, ton entreprise est fragile : sa perte te mettrait en difficulté. Cherche à diversifier.' },
    'rel.levels': { t: 'Niveaux de relance', d: 'SkanFact choisit le ton selon le retard : <b>rappel</b> courtois jusqu\'à 15 jours (« sauf erreur de notre part »), <b>relance</b> ferme jusqu\'à 45 jours, <b>dernière relance</b> au-delà, qui annonce le recouvrement. Les trois textes sont modifiables.' },
    'rel.soon': { t: 'Échéances proches', d: 'Les factures qui arrivent à échéance dans les sept jours. Un message amical avant l\'échéance évite souvent la relance après.' },
    'contrat.form': { t: 'Contrat récurrent', d: 'Décris une fois la facture qui revient (client, lignes, période, jour du mois) et SkanFact te la proposera à chaque échéance. Elle arrive en <b>brouillon</b> : tu la relis, tu ajustes si besoin, tu émets. Rien n\'est envoyé sans toi.' },
    'ed.statusExtra': { t: 'Statut', d: 'Ces pièces n\'ont pas de valeur comptable : tu choisis librement leur statut et tu peux les modifier après coup, contrairement à une facture émise. Le numéro, lui, est attribué au premier enregistrement et ne change plus. Un bon de livraison dont la facture est émise se lit « Signé · facturé » : c\'est la facture qui le dit, pas un statut à choisir.' },
    'ed.stampProforma': { t: 'Timbre sur une proforma', d: 'Par défaut, pas de timbre : une proforma n\'est pas une facture et ne déclenche pas le droit de timbre. Coche si tu veux que le montant annoncé soit exactement celui de la future facture, timbre compris. <em>À VÉRIFIER avec ton comptable.</em>' },
    'ed.hidePrices': { t: 'Masquer les prix', d: 'Un bon de livraison accompagne la marchandise : il sert à vérifier ce qui est livré, pas à annoncer un prix. Le livreur, le magasinier ou le transporteur n\'ont pas à connaître tes tarifs. Décoche seulement si ton client demande un bon valorisé.' },
    'cf.page': { t: 'Commandes fournisseurs', d: 'Ce que tu commandes à tes fournisseurs, et ce que tu en as reçu. La commande part chez le fournisseur en PDF ; quand la marchandise arrive, « Recevoir » en fait une <b>réception</b> qui reprend ce qui reste à recevoir. Une réception <b>validée</b> fait entrer la marchandise suivie en stock. Ce ne sont pas des pièces comptables : la facture du fournisseur, elle, se saisit depuis ses réceptions, dans « Achats ».' },
    'cf.head': { t: 'La commande', d: 'Le fournisseur, la date, la livraison que tu souhaites, et ta référence si tu en as une. Le numéro (BCF-…) naît au premier enregistrement.' },
    'cf.fournisseur': { t: 'Fournisseur', d: 'À qui part la commande. Il se choisit parmi tes fournisseurs (page « Fournisseurs »).' },
    'cf.livraison': { t: 'Livraison souhaitée', d: 'La date à laquelle tu veux être livré : elle s\'imprime sur la commande.' },
    'cf.date': { t: 'Date', d: 'Le jour où la commande (ou la demande de prix) part chez le fournisseur. Elle s\'imprime sur le bon ; le numéro (BCF-…) naît au premier enregistrement.' },
    'cf.reference': { t: 'Référence', d: 'Ta référence à toi, si tu en as une : un chantier, un client, le numéro du devis du fournisseur. Elle s\'imprime sur la commande ; laisse vide si elle n\'apporte rien.' },
    'cf.statut': { t: 'Statut', d: '« Demande de prix » : tu demandes ses prix au fournisseur (elle s\'imprime sans prix). « Envoyée » quand la commande est partie chez le fournisseur. Dès qu\'elle reçoit, elle se dit « reçue en partie », puis « reçue », et « reçue et facturée » quand la facture du fournisseur couvre ses réceptions : la case suit ce que disent les réceptions. Si le reste ne viendra jamais, choisis « Soldée » : il n\'est plus attendu. « Annulée » : plus rien n\'est attendu.' },
    'cf.lignes': { t: 'Lignes', d: 'Ce que tu commandes, à quel prix hors taxes. Un article du catalogue prend son coût d\'achat et, s\'il est suivi en stock, y entrera à la réception. Une fois que la commande a reçu, ses lignes ne changent plus.' },
    'cf.receptions': { t: 'Réceptions', d: 'Ligne par ligne : ce qui est commandé, ce que les réceptions <b>validées</b> ont reçu, et ce qui reste. Une réception en brouillon est « en préparation ».' },
    'rec.lignes': { t: 'Ce qui est arrivé', d: 'Saisis ce qui est vraiment arrivé, ligne par ligne. Tant que la réception est en brouillon, rien n\'est reçu ; <b>« Valider la réception »</b> fait entrer la marchandise suivie en stock, et la commande attend le reste.' },
    'cf.ecarts': { t: 'Écarts avec les réceptions', d: 'Ce que la facture du fournisseur dit autrement que ses réceptions : une quantité facturée qui n\'est pas celle reçue, un prix qui n\'est pas celui de la commande, une ligne reçue que la facture oublie. Rien n\'est refusé : la facture s\'enregistre telle qu\'il l\'a émise. L\'écart se règle avec lui : un avoir s\'il a trop facturé, la livraison de ce qui manque.' },
    'cl.encours': { t: 'Encours autorisé', d: 'Le plafond de ce que ce client peut te devoir : ses factures non réglées, plus ce qui lui est livré et pas encore facturé. Au-delà, SkanFact le dit avant d\'émettre une facture ou un bon de livraison, avec les chiffres ; tu décides d\'émettre quand même ou de faire régler d\'abord. Vide : sans plafond.' },
    'cf.comparer': { t: 'Les réponses des fournisseurs', d: 'La même demande de prix, envoyée à plusieurs fournisseurs : sur chacune, saisis les prix qu\'il t\'a répondus et enregistre. Ce tableau les compare ligne par ligne (le moins cher en gras, ramené en dinars), puis le total des demandes complètes. « Commander chez… » fait de sa demande la commande et écarte les autres.' },
    'cf.facture': { t: 'Facture depuis les réceptions', d: 'La facture du fournisseur reprend ce que les réceptions ont reçu, au prix de la commande : vérifie les prix et saisis son numéro. Ses lignes reçues n\'entrent pas une seconde fois en stock : la réception l\'a déjà fait.' },
    'ed.livraisons': { t: 'Livraisons', d: 'Une commande se livre en une ou plusieurs fois. Chaque bon de livraison tiré d\'elle reprend ce qui reste à livrer : ajuste les quantités à ce qui part vraiment. Ce tableau compte, ligne par ligne, ce que les bons <b>émis ou signés</b> ont livré ; un bon en brouillon est « en préparation ». Quand tout est parti, la commande se dit livrée. Si le reste ne partira jamais, choisis le statut « Livrée » : le reste n\'est plus proposé.' },
    'liv.facturer': { t: 'Facturer des bons de livraison', d: 'Les bons émis ou signés d\'un client, qu\'aucune facture ne couvre encore, deviennent une seule facture : leurs lignes à la suite, aux prix qu\'ils portent (ceux de la commande), et la liste des bons imprimée sur la facture. Le stock ne sort pas une seconde fois : ce sont les bons qui l\'ont sorti. Un bon facturé ne se propose plus, et se dit « facturé » dès que sa facture est émise. Depuis un bon, quand son client en a d\'autres à facturer, le bouton vert propose de les facturer ensemble ; « Facturer ce bon seul » reste à côté.' },
    'ed.clauses': { t: 'Clauses du contrat', d: 'Les articles qui s\'impriment sur le contrat, numérotés dans l\'ordre. Vide un champ pour retirer la clause correspondante. Les textes proposés sont des formulations courantes en prestation de services : <em>fais-les relire par un juriste ou ton comptable</em> avant ta première signature — ce n\'est pas un conseil juridique.' },
    'ed.attachments': { t: 'Pièces jointes', d: 'Tout ce qui justifie ce document : le devis signé scanné, le bon de commande du client, un contrat rendu signé, une photo du chantier. Une photo ou un PDF, 10 Mo au plus : SkanFact le <b>garde dix ans</b> avec tes données (sauvegardes comprises) — si tu déplaces ou supprimes l\'original, la pièce reste attachée. Le nom ouvre le fichier ; le menu « Actions » de sa ligne le télécharge ou le retire (joint par toi il y a moins de 24 heures, il est effacé ; sinon la copie reste dix ans). La pièce porte un 📎 dans les listes, le nom du fichier se cherche (dans la liste ou avec Ctrl K).' },
    'autres.proforma': { t: 'Facture proforma', d: 'Un document qui annonce un prix ferme <b>sans être une facture</b> : pas de numéro de facture, pas de TVA déclarée, aucune écriture comptable. Les administrations, les banques et les dossiers de financement la réclament souvent avant d\'engager la dépense. Quand la commande est confirmée, tu la transformes en vraie facture en un clic.' },
    'autres.commande': { t: 'Bon de commande', d: 'La pièce qui enregistre ce que le client a commandé, avant que tu livres ou que tu factures. Elle protège les deux parties : elle fixe par écrit ce qui a été demandé, en quelle quantité et à quel prix. Fais-la signer quand le montant est important.' },
    'autres.livraison': { a: 'pieces', t: 'Bon de livraison', d: 'La pièce qui accompagne la marchandise et se fait signer à la réception. C\'est ta preuve d\'avoir livré : sans elle, un client de mauvaise foi peut contester. Par défaut les prix y sont masqués. C\'est ce bon qui <b>sort les articles du stock</b> : une facture tirée d\'un bon de livraison ne les sort donc pas une seconde fois.' },
    'autres.contrat': { t: 'Contrat de prestation', d: 'Le vrai document que ton client signe : objet, durée, reconduction, préavis, conditions de paiement, confidentialité, litiges. À ne pas confondre avec les <b>contrats récurrents</b> de la barre latérale, qui ne font que fabriquer des brouillons de facture chaque mois. Les deux vont ensemble : on signe le contrat, puis on crée le contrat récurrent qui le facture.' },
    'tre.kind': { t: 'Type de compte', d: '<b>Compte bancaire</b> pour un compte courant, <b>Caisse</b> pour l\'argent liquide que tu gardes au bureau. La distinction sert à la lecture : une caisse ne se rapproche pas d\'un relevé.' },
    'tre.opening': { t: 'Solde de départ', d: 'Le solde du compte le jour où tu commences à le suivre dans SkanFact — recopie-le de ton relevé. Tout ce que tu saisis après s\'y ajoute. Si tu te trompes, tout le reste sera décalé du même montant : c\'est le seul chiffre à vérifier deux fois.' },
    'tre.openingDate': { t: 'Date du solde de départ', d: 'Le jour auquel correspond ce solde. Les mouvements antérieurs à cette date ne sont pas comptés : ils sont déjà dedans.' },
    'tre.default': { t: 'Compte par défaut', d: 'Le compte proposé d\'avance pour un paiement. Les espèces vont quand même dans ta caisse dès que tu en as une, et un virement ou un chèque à ta banque. Il en faut toujours un : pour en changer, coche la case sur un autre compte. Le changement vaut pour la suite : un paiement déjà noté reste sur le compte où il est tombé.' },
    'treso.compteDuPaiement': { t: 'Compte', d: 'Le compte de trésorerie sur lequel cet argent tombe vraiment. Un règlement en espèces n\'arrive pas sur ton compte bancaire : si tu ne le dis pas ici, ton rapprochement ne tombera jamais juste. Le champ n\'apparaît qu\'à partir de deux comptes ; avec un seul, il n\'y a pas de choix à faire — sauf pour régler un achat : « De ta poche » dit que tu l\'as payé avec ton argent personnel (ta carte, tes espèces). Rien ne sort alors de la banque ni de la caisse ; l\'entreprise te le doit (ton compte courant d\'associé, le 4421), la Trésorerie le dit, et « Te rembourser… » note le jour où elle te le rend. À VÉRIFIER avec ton comptable si tu n\'es pas associé.' },
    'tre.total': { t: 'Disponible aujourd\'hui', d: 'La somme des soldes de tous tes comptes, calculée à partir de leur solde de départ et de tous les mouvements enregistrés depuis. C\'est ce que tu as <b>vraiment</b>, pas ce qu\'on te doit.' },
    'tre.projected': { t: 'Solde projeté', d: 'Ce qu\'il restera dans 30 jours si toutes les échéances connues tombent à leur date : les factures clients ouvertes rentrent, les achats à régler sortent. Aucune estimation, aucune moyenne — uniquement ce qui est déjà engagé.' },
    'tre.prudent': { t: 'Comment attendre tes clients', d: '<b>À l\'échéance</b> : chaque facture est attendue à la date qu\'elle porte ; une facture déjà en retard est attendue <b>aujourd\'hui</b>. <b>Comme ils paient d\'habitude</b> : chaque facture est attendue au délai réel de son client, mesuré sur ses six dernières factures payées (deux au moins, sinon l\'échéance). <b>Sans les retards</b> : les factures déjà échues sont retirées — la courbe montre ce que devient ton solde si les retardataires ne paient pas. L\'écart entre les courbes, c\'est ce que tu dois à tes relances.' },
    'tre.seuil': { t: 'Seuil d\'alerte', d: 'Le montant sous lequel tu ne veux pas descendre. Zéro par défaut. Mets ton <b>minimum de sécurité</b> (par exemple 5 000 DT pour payer une paie imprévue), ou ton <b>découvert autorisé</b> en négatif (−10 000). Le bandeau rouge, le point d\'exclamation de la barre et l\'alerte de l\'accueil se règlent sur lui.' },
    'tre.essai': { t: 'Essayer une autre date', d: 'Un essai, pour voir : « et si ce client payait quinze jours plus tard ? », « et si je réglais ce fournisseur le mois prochain ? ». Rien n\'est enregistré : ni la pièce, ni le tiers ne changent. Pour le faire vraiment, change l\'échéance sur la pièce ou mets-toi d\'accord avec le tiers.' },
    'tre.repete': { t: 'Une dépense qui revient', d: 'Le loyer, la STEG, la SONEDE, l\'abonnement internet, le leasing : ce qui revient sans facture. Marqué « chaque mois », le mouvement se projette dans la prévision à la même date du mois, jusqu\'à la date de fin si tu en mets une. Quand il arrive, « Noter comme payé » (dans le détail de la prévision) l\'enregistre et le retire de la projection.' },
    'tre.repeteJusqu': { t: 'Jusqu\'au', d: 'La dernière date où la dépense revient : la fin du bail, du contrat de leasing. Vide, elle revient sans fin dans la prévision.' },
    'tre.effet': { t: 'Échéance d\'un chèque ou d\'une traite', d: 'Un chèque daté plus tard, une traite : tu les reçois aujourd\'hui, l\'argent arrive sur ton compte le jour de l\'<b>échéance</b>. Le paiement compte à cette date dans la trésorerie et le journal de banque ; la date à côté reste celle où tu l\'as reçu. L\'effet attend dans « Effets en portefeuille » jusqu\'à son échéance. Le compte d\'effets à recevoir (413) et le moment de la retenue à la source pour un effet : À VÉRIFIER avec ton comptable.' },
    'tre.effetAchat': { t: 'Échéance d\'un chèque ou d\'une traite remis', d: 'Un chèque postdaté ou une traite remis au fournisseur : l\'argent sort de ton compte le jour de l\'<b>échéance</b>. Le règlement compte à cette date dans la trésorerie ; la date à côté reste celle où tu l\'as remis. Le moment de la retenue à la source pour un effet : À VÉRIFIER avec ton comptable.' },
    'tre.effets': { t: 'Effets en portefeuille', d: 'Les chèques et les traites reçus de tes clients (ou remis à tes fournisseurs) dont l\'échéance n\'est pas arrivée : de l\'argent promis, pas encore sur le compte. Chacun compte dans la prévision le jour de son échéance. « Où il en est » : <b>en main</b>, <b>à remettre</b> (l\'échéance tombe dans les cinq jours), ou <b>remis à la banque</b>, le jour et le compte où tu l\'as déposé.' },
    'tre.echus': { t: 'Effets échus', d: 'Les chèques et les traites de tes clients dont l\'échéance est passée depuis moins de trente jours : ils sont comptés sur ton compte à cette date. Si la banque t\'en rend un <b>impayé</b>, dis-le ici (menu de la ligne) : la facture redevient due, le paiement reste dans l\'historique, et les frais du rejet se notent au passage.' },
    'tre.remise': { t: 'Jour de la remise', d: 'Le jour où tu as déposé les chèques ou les traites à ta banque (le bordereau de remise). L\'argent, lui, arrive sur le compte à l\'échéance de chaque effet.' },
    'tre.import': { t: 'Importer le relevé', d: 'Le fichier CSV que ta banque donne (ou un tableur enregistré en CSV) : une date, un libellé, un montant (ou un débit et un crédit). Chaque ligne cherche le mouvement de SkanFact de même montant, au millime, à cinq jours près ; puis ceux dont la somme fait la ligne (des salaires payés ensemble, une remise de chèques). Tu relis avant de pointer : rien n\'est pointé sans ton accord, et « Annuler » remet tout.' },
    'tre.decaisser': { t: 'À décaisser', d: 'Ce qui doit sortir de tes comptes dans les trente jours : les achats à régler, les <b>salaires dus</b> — le net des bulletins pas encore payés — et ce que tu as déjà saisi pour une date à venir (un règlement, un mouvement). Ce qui est déjà en retard compte pour aujourd\'hui. Les impôts et la CNSS ne sont pas comptés dans ce chiffre : leurs échéances sont listées sous la courbe, dans « Ce qui arrive », sans montant.' },
    'tre.events': { t: 'Le détail des échéances', d: 'Toutes les échéances de la période, dans l\'ordre, avec le solde après chacune. Clique une ligne pour ouvrir la pièce. Les factures et achats <b>déjà échus</b> sont ramenés à aujourd\'hui : se dire qu\'ils rentreront « à leur date » quand cette date est passée, c\'est se mentir.' },
    'tre.moveKind': { t: 'Nature du mouvement', d: 'Elle donne le sens : les natures marquées ↓ sortent de ton compte, celles marquées ↑ y entrent. Tu saisis toujours un montant positif, SkanFact applique le signe — impossible de se tromper. ⇄ <b>Virement entre mes comptes</b> (proposé dès que tu as deux comptes) : la banque qui alimente la caisse, ou la caisse déposée à la banque. L\'argent sort de l\'un et entre dans l\'autre, en un seul mouvement : ce n\'est ni une dépense ni une recette. Ne passe pas par « Retrait » : il va au compte courant de l\'associé, comme si tu gardais l\'argent pour toi.' },
    'tre.somme': { t: 'Une ligne pour plusieurs mouvements', d: 'Ce que tu règles ensemble arrive sur le relevé en UNE ligne : cinq salaires payés en un seul ordre de virement, les chèques déposés le même jour (« REMISE CHEQUES 3 CHQ »), plusieurs factures d\'un fournisseur. SkanFact les porte un par un. Quand la somme de mouvements pas encore pointés, des vingt jours qui précèdent, fait la ligne au millime, il les propose ensemble : les pointer pointe chacun. À plusieurs réponses justes, c\'est toi qui choisis. Ne crée pas de mouvement pour cette ligne : l\'argent compterait deux fois.' },
    'tre.remiseCarte': { t: 'Une remise de cartes', d: 'La banque verse en UNE ligne les ventes par carte d\'un jour (ou de plusieurs jours d\'affilée), moins sa commission (« REMISE TPE … »). SkanFact porte chaque ticket payé par carte, un par un : la somme ne fait jamais la ligne. Quand les ventes par carte des sept jours qui précèdent, sur des jours d\'affilée, font la ligne à 5 % près, SkanFact les propose ensemble : les pointer pointe chacune, et la différence s\'enregistre en frais bancaires, déjà pointée (le taux de la commission est sur ton contrat de terminal — À VÉRIFIER). Ne crée pas de mouvement pour cette ligne : les ventes compteraient deux fois.' },
    'tre.reco': { t: 'Rapprochement bancaire', d: 'Comparer ce que dit ta banque avec ce que dit SkanFact. Tu coches les mouvements que tu retrouves sur ton relevé ; ce qui reste décoché est soit en cours de traitement, soit oublié, soit une erreur de saisie. À faire une fois par mois, c\'est ce qui garantit que tes chiffres sont vrais.' },
    'tre.stmt': { t: 'Solde réel de ton relevé', d: 'Recopie le solde que ta banque imprime sur son relevé, à la date où tu arrêtes ton pointage. SkanFact le compare au solde pointé juste au-dessus : s\'ils tombent juste, les mouvements que tu as cochés sont exactement ceux de la banque. Laisse vide tant que tu n\'as pas le relevé sous les yeux.', a: 'compta' },
    'tre.tiroir': { t: 'Ton tiroir face à SkanFact', d: 'Une caisse n\'a pas de relevé : elle se compte. SkanFact garde ce que le tiroir devrait contenir — ce qu\'il y avait au départ, plus tout ce qui y est entré (ventes et factures payées en espèces, fond apporté), moins tout ce qui en est sorti (espèces versées à la banque, dépenses payées à la caisse). Compte les billets et les pièces, tape le total : s\'il manque quelque chose, cherche d\'abord un paiement noté sur un autre compte ; sinon note l\'écart, et la caisse de SkanFact suit le tiroir. La caisse du comptoir se recompte aussi à chaque fermeture (Z).', a: 'compta' },
    'tre.compte': { t: 'Ce que tu as compté', d: 'Le total des billets et des pièces du tiroir, aujourd\'hui. SkanFact le compare tout de suite à ce que le tiroir devrait contenir, et garde le comptage avec sa date. Un écart se note par « Noter l\'écart dans la caisse » : un manque passe en charge (658), un excédent en produit (758) — À VÉRIFIER avec ton comptable.', a: 'compta' },
    'tre.gap': { t: 'Écart avec le relevé', d: 'Le solde pointé (départ + mouvements cochés) doit tomber exactement sur le solde de ton relevé. S\'il y a un écart, c\'est qu\'une opération manque d\'un côté ou de l\'autre : un prélèvement non saisi, un chèque compté deux fois, un montant mal recopié — ou le solde de départ lui-même : « corriger », sous son chiffre, ouvre la fiche du compte sur cette case.' },
    'tre.pending': { t: 'Pas encore pointés', d: 'Les mouvements que SkanFact connaît et que tu n\'as pas encore retrouvés sur ton relevé. Un chèque mis à l\'encaissement met quelques jours : c\'est normal qu\'il reste ici. Un mouvement qui traîne depuis des semaines, en revanche, mérite un coup d\'œil.<br><br>Coché par erreur ? Le bandeau <b>« Annuler »</b> le rend tout de suite, et le panneau <b>« Déjà pointés »</b>, juste en dessous, permet de le décocher même des semaines plus tard.' },
    'mg.projects': { t: 'Affaires', d: 'Une affaire, c\'est un chantier, un projet, un client suivi dans le temps : tu y rattaches les devis, les factures <b>et</b> les achats qui le concernent. C\'est le seul endroit de l\'application où la marge est <b>exacte</b>, parce qu\'elle compare ce que tu as réellement facturé à ce que tu as réellement payé. Ailleurs, le coût est estimé à partir du catalogue.' },
    'mg.analysis': { t: 'Où est la marge', d: 'La même année de ventes, vue par client ou par prestation. On y découvre souvent que le plus gros client n\'est pas le plus rentable, et qu\'une prestation qu\'on croyait secondaire rapporte plus que le reste. Le coût vient du <b>coût de revient</b> saisi au catalogue : sans lui, la marge affichée est celle du prix de vente, donc fausse.' },
    'mg.total': { t: 'Marge totale', d: 'Ce qui reste du chiffre d\'affaires une fois retiré le coût de ce que tu as vendu. Ce n\'est <b>pas</b> ton bénéfice : il faut encore payer le loyer, les abonnements, les salaires et l\'impôt. Le bénéfice se lit sur l\'onglet « Seuil de rentabilité » et, en fin d\'année, dans le bilan de ton comptable.' },
    'mg.contracts': { t: 'Rentabilité des contrats', d: 'Ce que chaque contrat récurrent a rapporté depuis sa première facture, et ce qu\'il rapporte en moyenne par mois. Un petit contrat qui tourne depuis deux ans vaut souvent mieux qu\'une grosse affaire ponctuelle : il est prévisible et ne demande pas de vendre à nouveau.' },
    'mg.breakeven': { t: 'Seuil de rentabilité', d: 'Le chiffre d\'affaires minimum qu\'il te faut pour couvrir tes charges fixes — le point à partir duquel tu commences à gagner de l\'argent. En dessous, tu travailles à perte même si chaque vente est rentable prise isolément. <em>À VÉRIFIER avec ton comptable : le classement fixe/variable de tes charges.</em>' },
    'mg.variable': { t: 'Charges variables', d: 'Celles qui suivent les ventes : marchandises, sous-traitance, matériel acheté pour un chantier précis. Si tu ne vends rien, elles n\'existent pas. Les achats classés « stock » ou « immobilisation » n\'en font pas partie : ce ne sont pas des charges de la période.' },
    'mg.fixed': { t: 'Charges fixes', d: 'Celles qui tombent que tu vendes ou non : loyer, assurance, abonnements, salaires, les intérêts d\'un emprunt. Pas son capital : rembourser une dette n\'est pas une charge, c\'est de l\'argent que tu rends. Ce sont elles qu\'il faut couvrir avant de gagner quoi que ce soit. Tu choisis toi-même, juste en dessous, quelles catégories d\'achats sont fixes.' },
    'mg.autres': { t: 'Frais et écritures diverses', d: 'Ce qui entre dans le résultat sans être un achat, une vente ni un bulletin : les frais bancaires, un salaire payé par un mouvement de trésorerie quand tu ne fais pas de bulletin, les intérêts d\'un emprunt passés au 651, une écriture diverse. Les mêmes montants que le résultat de l\'onglet TVA : les deux écrans disent le même résultat.' },
    'mg.cession': { t: 'Cession d\'un bien', d: 'Un bien vendu ou mis au rebut cette année : sa valeur restante sort des comptes (675), son prix de vente y entre (775). La différence compte dans le résultat, mais elle ne se répète pas d\'une année sur l\'autre : elle ne déplace pas ton seuil de rentabilité. <em>À VÉRIFIER avec ton comptable : son traitement fiscal.</em>', a: 'immobilisations' },
    'mg.suivi': { t: 'Où en est le chantier', d: 'Les quatre étapes de son argent : devisé (ses devis), facturé (HT, avoirs déduits), encaissé (l\'argent reçu sur ce qui est facturé TTC) et payé aux fournisseurs (ce qui reste dû sur ses achats). Une étape cochée est finie ; celle en orange est en cours et porte le geste suivant : faire le devis, facturer, relancer, payer. Le coût à ce jour se compare au budget s\'il est donné.' },
    'mg.months': { t: 'Mois par mois', d: 'Le résultat de chaque mois, calculé comme celui de l\'année : son chiffre d\'affaires, sa marge sur coûts variables, ses charges fixes. Le cumul additionne les mois depuis janvier : le mois où il repasse au-dessus de zéro pour ne plus redescendre, l\'entreprise est rentable pour l\'année. Un mois de grosses charges (une prime, une assurance annuelle) fait plonger le cumul : c\'est normal, il se lit sur l\'année.' },
    'mg.classify': { t: 'Classer tes charges', d: 'Coche les catégories de dépense qui tombent quoi qu\'il arrive. Le classement change le seuil de rentabilité, pas tes chiffres comptables : rien n\'est modifié dans tes achats. Il dépend de ton activité — <em>à faire valider par ton comptable.</em>' },
    'mg.projectClient': { t: 'Le client de l\'affaire', d: 'Choisis-le quand l\'affaire ne concerne qu\'un client : elle ne sera proposée que sur ses devis, ses factures et ses achats. Laisse vide pour une affaire qui en touche plusieurs, ou une affaire interne (l\'aménagement de ton atelier) : elle sera proposée sur toutes les pièces.' },
    'mg.projectBudget': { t: 'Le budget de l\'affaire', d: 'Ce que le chantier devrait coûter, hors TVA : achats, marchandise sortie du stock et heures. Facultatif : donné, la fiche montre ce qui est déjà dépensé sur ce budget et prévient quand il est dépassé. Il ne change aucun montant, aucune pièce, aucune écriture.' },
    'mg.projectCost': { t: 'Ce que l\'affaire a coûté', d: 'Trois morceaux, chacun compté une seule fois : les achats rattachés (ligne par ligne si l\'achat est réparti entre plusieurs chantiers), la marchandise sortie du stock pour elle (au coût moyen de la page Stock) et les heures de tes salariés (au coût employeur de l\'heure). La marchandise achetée pour elle et restée au stock compte quand elle sort ; le matériel immobilisé ne compte pas : il s\'amortit.' },
    'mg.projectPlanned': { t: 'Prévu et réel', d: 'Le prévu vient des devis de l\'affaire qui ne sont pas refusés : leur prix de vente et le coût de leurs lignes (celui de la ligne, ou de la prestation au catalogue). Le réel, ce que les factures ont vendu et ce que l\'affaire a vraiment coûté. L\'écart en vert t\'est favorable, en rouge il te coûte. Sans devis, il n\'y a pas de prévu.' },
    'mg.avancement': { t: 'Un chantier en cours', d: 'Ses achats et ses heures arrivent avant ses factures : à mi-chantier, sa marge « à ce jour » est souvent négative alors qu\'il suit son devis. Il se lit donc à l\'avancement : le coût déjà engagé rapporté au coût prévu par ses devis. Les travaux faits valent ce pourcentage du prix du devis ; ce qui n\'en est pas encore facturé reste à facturer. La marge attendue à la fin est le prix du devis moins le plus grand du coût prévu et du coût déjà engagé. Sans devis chiffré, rien de cela ne se calcule. <em>À VÉRIFIER avec ton comptable : c\'est la méthode à l\'avancement, il peut en retenir une autre.</em>' },
    'mg.etat': { t: 'L\'état des chantiers', d: 'Ce que ton comptable te demande à la clôture : pour chaque chantier pas fini à la date choisie, ce qu\'il a coûté jusque-là, ce qui en est facturé, son avancement, ce qui reste à facturer des travaux faits (ou ce qui est facturé d\'avance), et la perte attendue à la fin s\'il y en a une. Seules les pièces et les heures datées au plus tard ce jour comptent. Un chantier terminé à la date n\'a plus rien à reporter. <em>À VÉRIFIER avec ton comptable : la méthode et les comptes où il le passe.</em>' },
    'mg.timeEmployee': { t: 'Le salarié', d: 'Celui qui a travaillé sur le chantier. Son coût de l\'heure vient de la paie : son bulletin du mois s\'il existe, sinon son salaire du contrat (la fiche le dit alors « estimé »).' },
    'mg.timeDate': { t: 'Le jour', d: 'Le jour travaillé. C\'est son mois qui choisit le bulletin dont vient le coût de l\'heure.' },
    'mg.timeHours': { t: 'Les heures', d: 'Le temps passé ce jour-là sur ce chantier, au quart d\'heure (7,5 pour sept heures et demie). Elles ne changent ni le pointage, ni le bulletin : elles disent seulement où le temps payé est allé. À VÉRIFIER avec ton comptable : le coût horaire chargé qu\'il retient pour tes devis.' },
    'mg.timeNote': { t: 'Note', d: 'Ce qui a été fait, en quelques mots : pose, finitions, déplacement. Elle part dans l\'export de l\'affaire, jamais sur une pièce.' },
    'stk.adjustProject': { t: 'Pour quelle affaire', d: 'La matière utilisée sur un chantier compte dans la marge de son affaire, au coût moyen du stock. Seule la « Matière utilisée » peut aller à une affaire : une casse ou un inventaire ne se consomme pas sur un chantier.' },
    'mg.projectStatus': { t: 'Le statut de l\'affaire', d: '« En cours » la met en tête des listes où l\'on choisit une affaire. « Terminée » ou « annulée » la range en fin de liste, avec tous ses chiffres : une affaire ne s\'efface pas quand elle se termine — c\'est justement là qu\'on lit ce qu\'elle a rapporté.' },
    'mg.projectDates': { t: 'Début et fin', d: 'La liste des affaires se range par date de début, la plus récente en haut. Ces dates ne filtrent rien : une facture émise après la fin reste comptée, du moment qu\'elle est rattachée à l\'affaire.' },
    'mg.projectRevenue': { t: 'Vendu sur l\'affaire', d: 'Le total hors taxes des factures émises pour cette affaire, avoirs déduits. Les devis sont comptés à part, pour la seule part <b>pas encore facturée</b> : un devis facturé en entier ne compte plus, un devis dont seul l\'acompte est facturé compte pour le reste. Tant que ce n\'est pas facturé, ce n\'est pas de l\'argent.' },
    'mg.projectMargin': { t: 'Marge de l\'affaire', d: 'Vendu moins ce qu\'elle a coûté (achats, stock, heures), sur les pièces réellement rattachées à cette affaire. C\'est le chiffre le plus fiable de l\'application, à une condition : que tu aies bien rattaché tous les achats. Un achat oublié fait croire que l\'affaire rapporte plus qu\'en vrai.' },
    'mg.projectCash': { t: 'En caisse sur l\'affaire', d: 'Ce que l\'affaire a vraiment rapporté à ce jour : encaissé moins payé. Une affaire peut être très rentable et n\'avoir encore rien rapporté, parce que le client n\'a pas payé alors que les fournisseurs, eux, sont réglés. C\'est exactement comme ça qu\'on se retrouve à court d\'argent en gagnant de l\'argent.' },
    'ed.project': { t: 'Affaire', d: 'Rattache ce document à un chantier ou à un projet, pour comparer plus tard ce qu\'il a rapporté à ce qu\'il a coûté. Facultatif : une vente simple n\'a pas besoin d\'affaire. Utile dès qu\'il y a des achats en face.' },
    'ed.margin': { t: 'Marge estimée', d: 'Ce qu\'il resterait de ce document une fois retiré le <b>coût de revient</b> de chaque ligne (celui du catalogue, ou celui recopié sur la ligne). C\'est une estimation : elle ne tient pas compte du loyer, des salaires ni des frais généraux. Pour une marge exacte, rattache ce document à une <b>affaire</b> et rattaches-y aussi les achats correspondants.' },
    'buy.approche': { t: 'Frais d\'approche', d: 'Une facture de frais — le transitaire, la quittance de douane (droits, FODEC), le transport — se rattache à l\'achat de marchandises qu\'elle concerne. Ce qu\'elle coûte (hors TVA récupérable) entre alors dans le coût de revient de ses articles, réparti au prorata de leur valeur : le coût moyen, la valeur du stock et la marge le portent. La comptabilité de la facture ne change pas (frais accessoires d\'achat). À VÉRIFIER avec ton comptable : la valeur en douane, la FODEC et la TVA à l\'importation.', a: 'achats' },
    'buy.project': { t: 'Affaire', d: 'Rattache cet achat au chantier pour lequel tu l\'as fait. C\'est ce rattachement qui rend la marge exacte : sans lui, l\'affaire semblera plus rentable qu\'elle ne l\'est.' },
    'prix.cible': { t: 'Appliquer à', d: 'Une ligne de la pièce, ou toutes celles qui ont un coût d\'un seul geste : c\'est le chiffrage d\'un devis. Le coût d\'une ligne est le sien, sinon celui de la prestation au catalogue, dans la devise de la pièce. Une ligne sans coût garde son prix : sans coût, rien ne se calcule.' },
    'prix.cout': { t: 'Coût de revient HT', d: 'Ce que la chose te coûte, hors TVA : le prix d\'achat, la sous-traitance, la matière. Il vient de la fiche ou de la ligne ; tu peux le corriger ici, et il est rendu à la fiche avec le prix.' },
    'prix.frais': { t: 'Frais par unité HT', d: 'Ce qui s\'ajoute au prix d\'achat pour chaque unité : transport, douane, emballage. Il entre dans le coût avant la règle, et le coût de revient enregistré les comprend — c\'est ce que coûte vraiment ce que tu revends. Sur « toutes les lignes » d\'une pièce, la case s\'éteint : les frais d\'une huile ne sont pas ceux d\'un sac de farine, ils se règlent ligne par ligne.' },
    'prix.mode': { t: 'Méthode', d: 'Coefficient : prix = coût × coefficient. Marge sur le coût : prix = coût + un pourcentage du coût. Taux de marque : la marge rapportée au PRIX de vente — 37,5 % de marque et 60 % de marge sur le coût donnent le même prix. Prix TTC visé : le prix d\'étiquette que tu veux, dont on retire la TVA. SkanFact retient la dernière méthode choisie.' },
    'prix.valeur': { t: 'Valeur', d: 'Le coefficient (1,6), le pourcentage (60) ou le prix TTC, selon la méthode : l\'unité est écrite à côté de la case. Un coefficient sous 1 ou un prix TTC trop bas fait vendre à perte : la fenêtre le dit, sans refuser.' },
    'prix.tva': { t: 'TVA', d: 'Le taux de la ligne ou de la prestation. Il sert à passer du prix HT au prix TTC que le client paie. Hors régime de TVA, il vaut 0 et ne se choisit pas : ton prix affiché est ton prix HT.' },
    'prix.arrondi': { t: 'Arrondir le prix affiché', d: 'L\'arrondi porte sur le prix que le client voit — le TTC — et toujours vers le haut, pour ne jamais rogner la marge demandée. Le prix HT est ensuite choisi pour que le TTC tombe exactement sur le chiffre rond ; quand c\'est impossible au millime près, la fenêtre le dit.' },
    'cat.code': { t: 'Code-barres ou référence', d: 'Le code imprimé sous le code-barres de l\'article (EAN à 13 chiffres le plus souvent), ou ta propre référence. À la caisse, une douchette le lit et l\'article arrive dans le ticket sans rien taper. Clique dans la case et scanne l\'étiquette : Entrée passe au prix, la fiche ne s\'enregistre pas toute seule. Vendu au poids avec une balance à étiquettes ? Mets ici son code de la balance (5 chiffres) et l\'unité « kg » : la caisse lit l\'article et son poids sur l\'étiquette. Un code désigne un seul article : deux fiches au même code sont refusées.' },
    'cs.ticket': { t: 'Le ticket en cours', d: 'Tout est en TTC, parce que c\'est ce que le client paie et lit. « + » et « − » changent une quantité ; touche le nombre pour le taper au pavé (0 retire la ligne), touche le nom de l\'article pour une remise sur cette ligne. « 3* » tapé avant de scanner en prend trois. Rien n\'est enregistré tant que la vente n\'est pas validée : le panier reste là si tu vas voir une autre page ou si la page se recharge, et disparaît si tu fermes l\'application.' },
    'cs.session': { t: 'La session de caisse', d: 'Le matin, on ouvre la caisse avec le <b>fond de caisse</b> (les espèces déjà dans le tiroir). Elle se tient alors sur <b>cet appareil seulement</b> : une caisse n\'est jamais tenue par deux appareils à la fois. Le soir, « Fermer la caisse (Z) » : on compte les espèces du tiroir, SkanFact dit ce qu\'il devait contenir (le fond plus les espèces encaissées) et l\'écart, et fige le <b>Z</b>, le rapport de la journée. Pour encaisser sur un autre appareil, on ferme d\'abord celui-ci.' },
    'cs.horsLigne': { t: 'La caisse sans réseau', d: 'Quand le réseau tombe, la caisse ouverte sur <b>cet appareil</b> continue d\'encaisser : chaque ticket prend le numéro suivant de la série, sur ce poste, et s\'enchaîne au précédent (une empreinte qui rend toute modification visible). Les tickets se gardent <b>chiffrés</b> sur ce poste, et partent au serveur <b>dans l\'ordre</b> dès le retour du réseau. Seulement sur « mon ordinateur », et <b>7 jours</b> au plus sans contact avec le serveur.' },
    'cs.banqueCaisse': { t: 'Ta banque', d: 'Facultatif. Une vente par carte ou par chèque arrive sur ton compte bancaire, pas dans le tiroir : sans lui, la caisse les refuse. Donne son nom, SkanFact crée le compte ; son solde et son RIB se complètent plus tard dans la Trésorerie.' },
    'cs.fondOuverture': { t: 'L\'argent d\'une ouverture', d: 'À l\'ouverture, SkanFact compare les espèces du tiroir à ce que la Trésorerie garde pour cette caisse. Une différence y entre ou en sort aussitôt, pour que la Trésorerie reste le tiroir compté. Qui ouvre ne sait pas toujours d\'où vient cet argent : tu le dis ici, une seule fois. S\'il est déjà noté (ton versement à la banque, par exemple), choisis ce mouvement-là : il ne se comptera pas deux fois. Tant que rien n\'est dit, ton comptable le voit en attente (À VÉRIFIER avec lui).' },
    'cs.alertes': { t: 'Les alertes de caisse', d: 'Au retour du réseau, le serveur vérifie chaque ticket encaissé sur le poste : son numéro imprimé, sa place dans la chaîne, son empreinte. Un écart n\'est <b>jamais corrigé en silence</b> : le ticket est enregistré tel qu\'il est arrivé, et l\'alerte le dit ici, au propriétaire et à l\'administrateur. Ce qu\'il faut en faire dépend du cas : demande à ton comptable.' },
    'cs.responsable': { t: 'Le responsable présent', d: 'Un retour rend de l\'argent, une remise au-delà de celle permise sans code en retient : ils se font avec l\'accord d\'un <b>responsable présent</b> (le propriétaire ou un administrateur), qui tape <b>son</b> code de responsable sur le poste de la caisse. L\'avoir ou le ticket porte les deux noms. Ce code se pose une fois, depuis la page Caisse, avec « Mon code de responsable… » ; il n\'ouvre rien d\'autre.' },
    'cs.plafond': { t: 'Remise permise sans code', d: 'La remise qu\'un caissier fait seul à la caisse, en %. Au-delà, il lui faut le code d\'un responsable présent. Vide : 0 %, toute remise le demande. Réglée par le propriétaire ou un administrateur.' },
    'cs.recu': { t: 'Reçu du client', d: 'Facultatif. Touche la somme que le client te tend, ou tape-la au pavé : SkanFact affiche la monnaie à rendre, et l\'imprime sur le ticket. Si le montant est plus petit que le total, « Valider » s\'éteint et dit combien il manque ; « Prendre …, puis le reste » note cette part, et le client paie le reste autrement (20 dinars en espèces, le reste par carte).' },
    'cs.client': { t: 'Client', d: 'Facultatif : une vente au comptoir n\'a pas besoin de client. Choisis-en un pour qu\'il apparaisse sur sa fiche et dans ses statistiques. S\'il lui faut une facture, encaisse, puis touche « Faire la facture » : elle reprend le ticket, la vente ne compte qu\'une fois.' },
    'cs.bilan': { t: 'Le bilan du jour', d: 'Ce que la caisse a vendu ce jour-là, et comment on t\'a payé. Un retour (l\'avoir fait sur un ticket) compte au jour du retour : la carte dit alors les ventes, les retours, et le <b>net du jour</b>. Un caissier ne voit que le nombre de ses tickets tant que sa caisse est ouverte : il compte son tiroir <b>sans voir</b> ce qu\'il devrait contenir, et les totaux se lisent au Z.' },
    'cs.especesDuJour': { t: 'Les espèces, trois fois', d: 'Trois écrans parlent des espèces, et chacun compte autre chose. <b>Tickets du jour</b> : ce qui est entré ce jour-là sur des tickets (les ventes, et ce qu\'un client a réglé sur un ticket mis sur son compte), moins ce qui a été rendu. Une facture réglée au comptoir se lit au Z, « Entré dans le tiroir hors ventes ». <b>Chiffres</b> : comment les ventes ont été payées, au moment de la vente ; ni les retours ni les comptes réglés plus tard n\'y changent rien. <b>Le Z</b> : les espèces des ventes d\'une caisse, puis, sur leur propre ligne, celles qu\'on a rendues.' },
    'cs.chiffres': { t: 'Les chiffres du comptoir', d: 'Ce que la caisse a vendu sur la période, les articles rendus déduits. Les remises par caissier sont ce que les clients auraient payé en plus sans elles. Seuls le propriétaire et l\'administrateur voient cette page.' },
    'cs.cherche': { t: 'Retrouver un ticket', d: 'Le client revient sans son ticket ? Tape la fin du numéro, un mot de l\'article, le nom du client ou le montant payé : les tickets de tous les jours se cherchent, le plus récent d\'abord. Touche-en un pour le revoir, le réimprimer ou rendre un article.' },
    'cs.tiroir': { t: 'L\'argent du tiroir', d: 'Tout ce qui entre ou sort du tiroir sans être une vente : le café payé du tiroir, les espèces versées à la banque, la monnaie apportée. Noté ici, le Z le compte ce soir et dit qui l\'a fait ; pas noté, le Z annonce un manque. Ce qui sort se fait avec le code d\'un <b>responsable présent</b>.' },
    'cs.jour': { t: 'Le jour', d: 'Choisis une autre date pour revoir ses tickets et son bilan. Un ticket d\'un mois clôturé se relit et se réimprime ; il ne se rembourse plus.' },
    'co.fodec': { t: 'FODEC', d: 'La FODEC est due par les industriels sur les produits qu\'ils fabriquent : un pour cent du hors taxe après remise (le taux est une règle datée du serveur), compris dans la base de la TVA. Coche si tu fabriques : une colonne FODEC paraît sur tes factures, et la case se coche ligne par ligne. Elle ne vise ni les services ni la revente. À VÉRIFIER avec ton comptable.' },
    'cat.nature': { t: 'Ce que tu vends', d: 'Le compte où va sa vente, chez toi comme chez ton comptable : une marchandise que tu revends telle que tu l\'as achetée (ventes de marchandises), une prestation (services), ou un produit que tu fabriques (produits finis). Proposé d\'après le suivi du stock et la FODEC, tu peux le changer. Une facture déjà émise garde le compte de son émission. À VÉRIFIER avec ton comptable.' },
    'cat.fodec': { t: 'Produit fabriqué', d: 'Coché, chaque ligne de cet article porte la FODEC d\'office sur tes factures (tu peux la décocher sur une ligne). À VÉRIFIER avec ton comptable : quels produits la portent.' },
    'cs.timbre': { t: 'Timbre fiscal sur les tickets', d: 'La plupart des commerces laissent cette case décochée. Le timbre d\'un ticket (0,100 DT, depuis le 01/02/2022) ne vise que les <b>grandes surfaces autorisées</b> et les entreprises suivies par la <b>direction des grandes</b> ou <b>des moyennes entreprises</b> (code du timbre, art. 117-I n° 10 ; note commune 15/2022). Il ne remplace pas celui d\'une facture : un client qui demande la facture de son ticket paie les deux. Les tickets déjà faits gardent ce qu\'ils portent. À VÉRIFIER avec ton comptable.' },
    'cs.factureTicket': { t: 'La facture d\'un ticket', d: 'Le client a déjà payé, et il lui faut une facture à son nom. Elle reprend le ticket sans rien ajouter : ni vente, ni TVA, ni stock en plus. Seul le <b>timbre fiscal</b> s\'encaisse, en plus, sauf si ton client en est exonéré. Un ticket n\'a qu\'une facture, et elle ne change plus une fois faite ; un article rendu ensuite se rend sur le ticket, et l\'avoir cite la facture. Ne refais jamais la vente depuis la page Factures : elle compterait deux fois.' },
    'cs.largeur': { t: 'Largeur du papier', d: 'La largeur du rouleau de ton imprimante à tickets : 80 mm pour la plupart, 58 mm pour les petites. Le ticket s\'imprime par la fenêtre d\'impression de ton ordinateur, où tu choisis l\'imprimante.' },
    'cs.pied': { t: 'Message en bas du ticket', d: 'Une phrase imprimée à la fin de chaque ticket : un remerciement, tes horaires, ta politique d\'échange. Vide, le ticket dit « Merci de votre visite. »' },
    'cs.nomCaisse': { t: 'Nom de la caisse', d: 'Le nom du compte où arrivent les espèces. Il apparaît dans la Trésorerie, à côté de tes comptes bancaires.' },
    'cs.fond': { t: 'Fond de caisse', d: 'L\'argent déjà dans le tiroir le jour où tu commences : la monnaie pour rendre. Le solde de la caisse part de ce montant, et chaque vente en espèces s\'y ajoute.' },
    'cs.fidelite': { t: 'La fidélité', d: 'Choisis le client avant d\'encaisser : il gagne des points sur ce qu\'il paie (au départ, 1 par dinar). Arrivé à 100 points, un bouton baisse sa vente de 5 DT. Un article rendu reprend ses points. Tu l\'allumes, et tu changes ces chiffres, dans Réglages, Caisse.' },
    'cs.caisses': { t: 'Plusieurs caisses', d: 'Un comptoir de plus, avec son propre tiroir : deux caissiers encaissent en même temps, chacun sur son appareil, et chaque caisse a son Z le soir. Donne-lui le nom de l\'endroit ; le caissier la choisit en ouvrant.' },
    'cs.echange': { t: 'Échange', d: 'Le client rend un article et en prend un autre. « Échanger contre autre chose » reprend l\'article (un avoir), puis ouvre la vente : ce qu\'il a rapporté paie le nouvel article. Plus cher, il complète comme il veut ; moins cher, tu lui rends la différence en espèces. S\'il ne prend rien, « Annuler l\'échange » te dit combien lui rendre.' },
    'cs.modeRendu': { t: 'Rendu en', d: 'Comment tu rends l\'argent : en espèces il sort de la caisse, par carte ou chèque de la banque. Par défaut, le mode du ticket. En « bon d\'achat », rien ne sort : le client repart avec un bon imprimé, et paie avec une autre fois, en une ou plusieurs fois.' },
    'cs.motif': { t: 'Motif', d: 'Facultatif : pourquoi l\'article revient. Il s\'imprime sur l\'avoir et sert à s\'en souvenir.' },
    'cat.photo': { t: 'La photo à la caisse', d: 'Elle remplace les initiales sur la tuile de l\'article : le caissier le reconnaît d\'un coup d\'œil. SkanFact la recadre en carré et la réduit avant de l\'envoyer. Facultatif.' },
    'cat.famille': { t: 'Famille', d: 'Le rayon de l\'article à la caisse (une gamme, un rayon : l\'exemple du champ suit ton métier) : la caisse range ses tuiles par famille, en onglets. Facultatif : sans famille, l\'article est dans « Tout ».' },
    'cs.libre': { t: 'Article libre', d: 'Un article qui n\'est pas au Catalogue (une réparation, un article sans fiche) : son nom, son prix TTC, sa TVA. Il part sur le ticket comme une ligne libre ; il ne crée rien au Catalogue et ne sort rien du stock.' },
    'cs.comptage': { t: 'Compter le tiroir', d: 'Le soir, on compte les espèces du tiroir, fond de caisse compris : coupure par coupure (le total se fait tout seul), ou le total tapé. Ce que le tiroir devait contenir reste caché pendant qu\'on compte : le Z le dit ensuite, avec l\'écart, et garde le détail du comptage.' },
    'cat.cost': { t: 'Coût de revient HT', d: 'Ce que cette prestation ou cet article te coûte : prix d\'achat de la marchandise, sous-traitance, matériel. Facultatif, mais c\'est lui qui permet de calculer la marge sur les ventes qui ne sont pas rattachées à une affaire. Pour une prestation où tu ne vends que ton temps, laisse 0 : la marge affichée sera alors le prix de vente.' },
    'soc.due': { t: 'Déclarations à déposer', d: 'Les déclarations sociales dont l\'échéance approche ou est passée. <b>SkanFact ne dépose rien</b> et ne se connecte à aucune administration : il prépare le tableau et te rappelle la date. « Marquer déposée » sert uniquement à faire taire le rappel une fois que tu l\'as fait. <em>À VÉRIFIER avec ton comptable : les dates et les modalités de dépôt.</em>' },
    'soc.cnss': { t: 'Déclaration CNSS trimestrielle', d: 'Le tableau à recopier ou à envoyer : un salarié par ligne, avec son assiette, la part retenue sur son salaire, la part à ta charge et l\'accident du travail. <b>Le total est ce que tu dois verser à la CNSS</b>, les deux parts confondues. Échéance usuelle : le 15 du mois suivant la fin du trimestre — <em>à VÉRIFIER.</em>', a: 'declarations' },
    'soc.annual': { t: 'Déclaration annuelle d\'employeur', d: 'Le récapitulatif de ce que tu as versé et retenu dans l\'année. Attention : elle porte sur <b>deux choses distinctes</b> qu\'on confond souvent — les salaires de tes employés d\'une part, et les retenues à la source que tu as pratiquées sur des <b>fournisseurs</b> (honoraires, loyers) d\'autre part. Les deux figurent sur le même formulaire.' },
    'pay.journal': { t: 'Journal de paie', d: 'Le récapitulatif du mois : une ligne par bulletin, dans l\'ordre du registre du personnel, avec ce que chaque salarié a gagné, ce qui lui a été retenu (CNSS, impôt, solidarité, autres retenues), ce qu\'il touche, et ce que l\'entreprise paie en plus (CNSS patronale, accident du travail, TFP, FOPROLOS). Le total de chaque colonne est la somme de ses lignes. Imprime-le chaque mois et garde-le avec les bulletins ; ton comptable le demande. <em>À VÉRIFIER avec ton comptable : les colonnes qu\'il attend.</em>' },
    'soc.etatCnss': { t: 'État récapitulatif des salaires déclarés', d: 'Le formulaire qui accompagne le paiement de la CNSS du trimestre : le total des salaires déclarés, les cotisations calculées sur ce total (sécurité sociale, accident du travail) et ce total des salaires écrit en lettres. Il se calcule sur le total, comme le fait la CNSS : il peut différer de quelques millimes de la somme des bulletins, arrondis un par un. Les pénalités de retard, la date et la signature se remplissent à la main. <em>À VÉRIFIER avec ton comptable.</em>' },
    'soc.mensuelle': { t: 'Déclaration mensuelle — salaires', d: 'Ce que la paie du mois ajoute à la déclaration mensuelle (celle de la TVA) : l\'impôt retenu sur les salaires (IRPP), la contribution sociale de solidarité, la taxe de formation professionnelle (TFP) et le FOPROLOS, avec leurs bases. Les montants sont ceux des bulletins du mois, et ceux du journal de paie. SkanFact ne dépose rien. <em>À VÉRIFIER avec ton comptable : la base que le formulaire demande, et le mois où se déclare une paie versée le mois suivant.</em>' },
    'soc.held': { t: 'Retenues sur fournisseurs', d: 'Quand tu paies un prestataire soumis à retenue à la source, tu gardes une part et tu la reverses au Trésor à sa place. Tu dois lui en remettre une <b>attestation</b>, sinon il ne peut pas la déduire de son propre impôt — et il te la réclamera. Les attestations manquantes sont signalées ici et dans « À faire ».' },
    'hr.leaveKind': { t: 'Nature de l\'absence', d: '<b>Congé payé</b> entame le compteur annuel sans réduire le salaire. <b>Arrêt maladie</b>, <b>maternité</b> et <b>autorisation</b> ne réduisent pas le salaire non plus et n\'entament pas le compteur. <b>Sans solde</b> et <b>injustifiée</b> réduisent le brut au prorata des jours. <em>À VÉRIFIER avec ton comptable : le traitement d\'un arrêt maladie dépend de sa durée et de la prise en charge CNSS.</em>' },
    'hr.paid': { t: 'Effet sur le salaire', d: 'Chaque nature d\'absence a son comportement habituel, mais tu peux le forcer au cas par cas : une autorisation exceptionnelle retenue sur salaire, un arrêt maladie maintenu en totalité. Laisse « selon la nature » dans le doute.' },
    'hr.balance': { t: 'Compteur de congés', d: 'Les jours <b>acquis</b> se calculent au prorata des mois travaillés dans l\'année : un salarié arrivé en juillet n\'a pas droit à une année entière. On en retire les congés payés <b>pris</b> — les arrêts maladie et les absences sans solde n\'entament pas ce compteur. Un solde négatif n\'est pas interdit, mais il faut le savoir.' },
    'hr.perYear': { t: 'Congés payés par an', d: 'Le droit annuel en jours ouvrables. Le code du travail tunisien fixe un minimum, et la convention collective de ton secteur prévoit souvent davantage. <em>À VÉRIFIER avec ton comptable : c\'est la convention qui s\'applique, pas le minimum légal, dès qu\'elle est plus favorable.</em>' },
    'hr.advance': { t: 'Avance sur salaire', d: 'Une somme prêtée au salarié, remboursée par retenues sur ses prochains bulletins. La retenue se pose toute seule mois après mois jusqu\'à extinction, et la dernière échéance ne prend que ce qui reste. Ce qui est remboursé se lit sur les bulletins eux-mêmes, pas sur un compteur à part : supprimer une avance ne défait donc pas les retenues déjà passées.' },
    'hr.monthly': { t: 'Retenue mensuelle', d: 'Ce qui sera retiré de chaque bulletin jusqu\'au remboursement. Reste raisonnable : une retenue trop lourde met le salarié en difficulté et finit par se retourner contre toi. <em>À VÉRIFIER : la loi encadre la part du salaire qui peut être retenue ou saisie.</em>' },
    'hr.register': { t: 'Registre du personnel', d: 'La liste que l\'inspection du travail peut demander : qui a travaillé chez toi, à quel poste, sous quel contrat, entre quelles dates. Les salariés partis y figurent aussi — c\'est le but. <em>À VÉRIFIER : la forme exacte du registre et son mode de tenue relèvent du code du travail.</em>' },
    'hr.doc': { t: 'Documents du personnel', d: 'L\'<b>attestation de travail</b> prouve qu\'une personne travaille chez toi aujourd\'hui : banque, bailleur, administration la demandent. Le <b>certificat de travail</b> se remet à la fin du contrat et n\'indique que les dates et l\'emploi — rien d\'autre, c\'est la règle. Le <b>solde de tout compte</b> récapitule ce qui reste dû au départ. <em>À VÉRIFIER : les indemnités de fin de contrat dépendent du motif de la rupture et de la convention collective.</em>' },
    'hr.withSalary': { t: 'Mentionner le salaire', d: 'Une attestation destinée à une banque ou à un bailleur doit souvent porter le salaire ; une attestation simple n\'a pas à le faire. Par défaut, SkanFact ne l\'écrit pas : c\'est une information personnelle du salarié.' },
    'pay.cnss': { t: 'Matricule CNSS du salarié', d: 'Le numéro d\'affiliation du salarié à la Caisse nationale de sécurité sociale. Il figure sur son bulletin et sur les déclarations trimestrielles. Si le salarié n\'en a pas encore, c\'est à toi de l\'affilier — <em>à VÉRIFIER avec ton comptable, l\'affiliation a un délai légal.</em>' },
    'pay.cnssEmployerId': { t: 'Matricule CNSS employeur', d: 'Ton numéro d\'affiliation en tant qu\'employeur, écrit comme sur tes déclarations : <b>123456-72</b> (le matricule, puis sa clé sur deux chiffres). Il s\'imprime sur les bulletins de paie, et le fichier CNSS du trimestre en a besoin. Tu ne l\'as que si tu as déjà déclaré au moins un salarié.' },
    'pay.cnssCode': { t: 'Code d\'exploitation CNSS', d: 'Le code qui dit à la CNSS quel taux de cotisation s\'applique à ton entreprise : <b>0000</b> pour le code ordinaire (laissé vide = 0000). Un autre code se demande au bureau régional de la CNSS. Il entre dans chaque ligne et dans le nom du fichier CNSS du trimestre.' },
    'pay.cnssName': { t: 'Identité CNSS', d: 'Le nom du salarié tel que la CNSS l\'écrit, <b>comme sur sa carte d\'assuré</b> : prénom, prénom du père, nom — et le nom de jeune fille pour une femme mariée. En lettres latines : le fichier du trimestre l\'écrit en majuscules, sans accents. Laissée vide, le fichier reprend le nom de la fiche et te le signale.' },
    'soc.fichierCnss': { t: 'Le fichier CNSS du trimestre', d: 'Le fichier de télédéclaration des salaires, au format « DS » publié par la CNSS (version 2012) : une ligne par salarié, son numéro d\'assuré, son identité, son CIN et son salaire du trimestre en millimes. Au lieu de taper chaque salarié sur le portail, tu y déposes ce fichier. Il porte le nom que le format exige : <b>ne le renomme pas</b>. Il ne sort pas tant qu\'une ligne est fausse — chaque case à corriger est nommée, avec le bouton qui l\'ouvre. <b>À VÉRIFIER</b> : contrôle le nombre de salariés et le total sur le portail avant de valider le dépôt.', a: 'declarations' },
    'pay.contract': { t: 'Type de contrat', d: '<b>CDI</b> sans durée fixée, <b>CDD</b> pour une durée déterminée, <b>saisonnier</b> pour une saison ou une campagne, <b>CIVP</b> (qui a pris la suite du SIVP) et <b>Karama</b> pour les dispositifs d\'aide à l\'emploi. Un contrat qui a ses propres règles de cotisation les suit sur chaque bulletin, telles qu\'elles sont réglées dans <b>Réglages de la paie → Les contrats aux règles particulières</b>. <em>À VÉRIFIER avec ton comptable : SkanFact ne devine aucune exonération.</em>' },
    'pay.regimes': { t: 'Les contrats aux règles particulières', d: 'Une ligne par type de contrat. <b>Case vide</b> : le taux général de la page s\'applique. <b>0</b> : exonération. <b>Sans IRPP</b> : aucune retenue d\'impôt sur le bulletin (la contribution de solidarité suit sa propre case). Chaque bulletin d\'un salarié sous ce contrat suit sa ligne, et garde une copie du régime appliqué : le modifier plus tard ne réécrit pas un bulletin remis. <em>À VÉRIFIER avec ton comptable : la table est livrée vide, parce qu\'aucune de ces règles n\'est connue de SkanFact.</em>', a: 'paie' },
    'pay.endDate': { t: 'Date de sortie', d: 'Le jour où le salarié quitte l\'entreprise. Une fois renseignée, il ne remonte plus dans les bulletins à établir, mais son historique reste intact. <b>On ne supprime jamais un salarié qui a été payé</b> : on renseigne sa sortie.' },
    'pay.gross': { t: 'Salaire brut', d: 'Le salaire <b>avant</b> toute retenue : c\'est ce qui figure au contrat, pas ce que le salarié touche. Les cotisations et l\'impôt s\'en déduisent pour donner le net ; les charges patronales s\'y ajoutent pour donner ce que ça te coûte.' },
    'pay.family': { t: 'Chef de famille', d: 'Statut fiscal qui donne droit à une déduction annuelle sur le revenu imposable. En Tunisie il concerne généralement l\'époux, ou le parent qui a la charge des enfants. <em>À VÉRIFIER avec ton comptable : les conditions exactes et le montant de la déduction.</em>' },
    'pay.children': { t: 'Enfants à charge', d: 'Chaque enfant à charge donne droit à une déduction annuelle supplémentaire, dans la limite d\'un nombre fixé par la loi. Le montant et la limite se règlent dans les Réglages de la paie. <em>À VÉRIFIER avec ton comptable.</em>' },
    'pay.pointage': { t: 'Pointage', d: 'Une case par salarié et par jour : <b>P</b> présent, <b>½</b> demi-journée (la moitié n\'est pas payée), <b>A</b> absent et non payé, <b>C</b> congé payé, <b>M</b> maladie, <b>F</b> férié, <b>R</b> repos. Les congés et absences saisis s\'y posent d\'eux-mêmes ; ce que tu changes à la main est souligné. Les jours payés sont ceux du bulletin : le mois complet (26 jours) moins les absences non payées. Un bulletin établi ensuite les reprend, avec les heures supplémentaires. <em>À VÉRIFIER avec ton comptable : ce qu\'une maladie ou un jour férié paie selon ta convention.</em>' },
    'pay.hs': { t: 'Heures supplémentaires', d: 'Les heures faites au-delà de l\'horaire normal, payées avec une majoration. Règle ici les majorations que tu appliques (par exemple 25 ou 50 %) : chacune a sa colonne dans le Pointage, et les heures pointées arrivent sur le bulletin en prime imposable. <em>À VÉRIFIER avec ton comptable : les taux dépendent du régime horaire (40 ou 48 heures), de la nuit, du repos et des jours fériés, et de ta convention collective.</em>' },
    'pay.heuresMois': { t: 'Heures d\'un mois complet', d: 'Ce que vaut une heure : le brut mensuel divisé par ce nombre. 208 heures, ce sont 26 jours de 8 heures (48 heures par semaine) ; 173,33 pour 40 heures par semaine. <em>À VÉRIFIER avec ton comptable.</em>' },
    'pay.workedDays': { t: 'Jours ouvrables du mois', d: 'La base servant à calculer une absence au prorata. Vingt-six jours correspond à la semaine de six jours couramment retenue en Tunisie ; mets-en vingt-deux si tu es sur cinq jours. Cela ne change rien tant qu\'il n\'y a aucune absence.' },
    'pay.absent': { t: 'Jours d\'absence non payés', d: 'Absence sans solde, au prorata des jours ouvrables : deux jours sur vingt-six retirent deux vingt-sixièmes du brut. Ne compte pas ici les congés payés ni les arrêts maladie indemnisés — ils ne réduisent pas le salaire. <em>À VÉRIFIER avec ton comptable.</em>' },
    'pay.primesFiche': { t: 'Primes de chaque mois', d: 'Les primes que le salarié touche tous les mois : présence, transport, panier. Posées ici une fois, elles arrivent sur chaque bulletin. Une prime <b>au jour</b> suit les jours payés du mois : 80 DT pour un mois plein de 26 jours en donnent 60 pour 19,5 jours ; une prime fixe passe entière. Sur un bulletin, tu peux encore retoucher le montant ou ajouter une prime du mois. <em>À VÉRIFIER avec ton comptable : ce que ta convention collective proratise, et ce qui est imposable.</em>' },
    'pay.bonus': { t: 'Primes et indemnités', d: 'Ce qui s\'ajoute au salaire ce mois-ci : prime de rendement, treizième mois, indemnité de transport. Une prime <b>imposable</b> entre dans l\'assiette des cotisations et de l\'impôt ; une prime non imposable (panier, transport, dans certaines limites) n\'y entre pas. <em>À VÉRIFIER avec ton comptable : ce qui est exonéré et jusqu\'à quel montant.</em>' },
    'pay.deduction': { t: 'Retenues', d: 'Ce qui se retire du net après calcul : avance sur salaire, prêt remboursé, saisie sur salaire. Ces retenues ne touchent ni les cotisations ni l\'impôt — elles ne font que réduire ce que le salarié reçoit.' },
    'pay.impot': { t: 'Impôt retenu', d: 'Ce que tu retiens sur le salaire pour le Trésor : l\'<b>IRPP</b> (l\'impôt sur le revenu) et la <b>contribution sociale de solidarité</b>. Les deux se reversent ensemble ; la déclaration annuelle d\'employeur les montre séparément. <em>À VÉRIFIER avec ton comptable : les taux changent à chaque loi de finances.</em>' },
    'pay.irpp': { t: 'Impôt sur le revenu (IRPP)', d: 'Retenu à la source sur chaque bulletin, et reversé par toi au Trésor. Il se calcule sur un revenu <b>annuel</b> imposable — salaire moins cotisations, moins frais professionnels, moins déductions familiales — auquel s\'applique un barème progressif ; le résultat est divisé par douze. <em>À VÉRIFIER avec ton comptable : le barème change à chaque loi de finances.</em>' },
    'pay.employerCost': { t: 'Coût pour l\'employeur', d: 'Ce qu\'un salarié coûte réellement : le brut <b>plus</b> les charges patronales. C\'est ce chiffre — pas le net, pas même le brut — qui entre dans ton résultat et dans ton seuil de rentabilité. Un salarié à 1 500 DT brut coûte facilement 1 760 DT.' },
    'pay.email': { t: 'E-mail', d: 'L\'adresse où il reçoit ses bulletins quand tu les remets par e-mail. Elle ne sert à rien d\'autre.' },
    'pay.phone': { t: 'Téléphone', d: 'Pour le joindre ; il s\'imprime au registre du personnel si tu le demandes.' },
    'pay.address': { t: 'Adresse', d: 'Son domicile : le contrat, le certificat de travail et la déclaration annuelle peuvent la demander (À VÉRIFIER).' },
    'pay.birthDate': { t: 'Date de naissance', d: 'Le registre du personnel et certains documents la demandent (À VÉRIFIER).' },
    'pay.categorie': { t: 'Catégorie, échelon', d: 'Ce que dit sa convention collective : la catégorie et l\'échelon donnent le salaire minimum de son poste (À VÉRIFIER avec ton comptable).' },
    'pay.trialEnd': { t: 'Fin de la période d\'essai', d: 'Le jour où elle finit, comme le contrat le dit. SkanFact te le rappelle sur sa fiche ; sa durée légale : À VÉRIFIER.' },
    // (1.256.0)
    'pay.convention': { t: 'Convention collective', d: 'Le texte signé pour ton secteur (la boulangerie, le commerce…) : il peut ajouter une prime d\'ancienneté, un minimum par catégorie, des majorations. Écris son nom ici ; ses chiffres se règlent dans les cases de cette page. À VÉRIFIER avec ton comptable : laquelle s\'applique à toi.' },
    'pay.equipe': { t: 'Son équipe', d: 'Le fournil la nuit, la boutique le matin… Ses horaires et ses jours de travail sont ceux de son équipe : ils font son pointage par défaut, ses jours de repos, ses heures sup et ses retards. Sans équipe, les horaires de l\'entreprise. Les équipes se règlent dans Présences › Les horaires.' },
    'pay.badge': { t: 'N° de badge', d: 'Le numéro que la pointeuse donne à ce salarié. Un fichier de badges importé se range sur sa fiche par ce numéro ; un badge qu\'aucune fiche ne porte se dit, sans rien deviner.' },
    'pay.equipeNom': { t: 'L\'équipe', d: 'Un nom que tout le monde reconnaît : « Le fournil, la nuit », « La boutique, le matin ».' },
    'pay.equipeMin': { t: 'Le minimum', d: 'Combien doivent être là pour que l\'équipe tienne (« le fournil tient la nuit à deux »). Un congé qui la ferait passer dessous se dit avant d\'être accepté. Vide : rien n\'est vérifié.' },
    'pay.preavis': { t: 'Préavis', d: 'Les jours entre la lettre de démission ou de licenciement et le dernier jour. Réglé ici, il propose la date de sortie. 0 : rien de proposé. Sa durée : À VÉRIFIER (Code du travail, convention collective).' },
    'pay.indemnite': { t: 'Indemnité de licenciement', d: 'Les jours de salaire dus par année d\'ancienneté à un salarié licencié. Réglée ici, elle entre dans son solde de tout compte. 0 : la ligne reste à zéro. Le barème : À VÉRIFIER.' },
    'pay.anciennete': { t: 'Prime d\'ancienneté', d: 'Un pourcentage du salaire de base, selon les années passées dans l\'entreprise : la tranche atteinte au dernier jour du mois compte. Aucune tranche : pas de prime. Les tranches et les taux : ceux de ta convention collective (À VÉRIFIER).' },
    'pay.notifie': { t: 'Notifiée le', d: 'Le jour où la démission ou le licenciement a été notifié. Avec le préavis des réglages, il propose le dernier jour.' },
    'pay.weeklyHours': { t: 'Heures par semaine', d: 'Vide pour un temps plein. Pour un temps partiel, le nombre d\'heures du contrat : le brut de la fiche est alors celui de ces heures.' },
    'pay.regulSens': { t: 'Sens', d: 'Il lui manquait quelque chose (une prime oubliée, des heures) : la somme s\'ajoute au bulletin du mois suivant. Il a reçu en trop : elle s\'en retire.' },
    'pay.regulMontant': { t: 'Montant', d: 'L\'écart, en brut s\'il est soumis aux cotisations, tel que le bulletin payé aurait dû le porter.' },
    'pay.regulLabel': { t: 'Libellé', d: 'Ce que le salarié lit sur son bulletin du mois suivant : dis de quel mois vient l\'écart.' },
    'pay.regulMotif': { t: 'Motif', d: 'Pourquoi le bulletin payé était faux. Il reste dans l\'historique de sa fiche.' },
    'pay.regulImposable': { t: 'Soumise à la CNSS et à l\'impôt', d: 'Un rappel de salaire, des heures oubliées le sont. Une indemnité non imposable (un remboursement de frais) ne l\'est pas. À VÉRIFIER avec ton comptable.' },
    'pay.saisieCreancier': { t: 'Le créancier', d: 'À qui l\'argent retenu est versé : celui que nomme la décision (un tribunal, une personne pour une pension alimentaire).' },
    'pay.saisieTotal': { t: 'Total à retenir', d: 'La somme que fixe la décision. La retenue s\'arrête d\'elle-même quand elle est atteinte.' },
    'pay.saisieMois': { t: 'Retenue de chaque mois', d: 'Ce qui se retire chaque mois du net. À VÉRIFIER avec ton comptable : la part du salaire que la loi permet de saisir.' },
    'pay.saisieDebut': { t: 'À partir de', d: 'Le premier mois dont le bulletin porte la retenue.' },
    'pay.saisieRef': { t: 'Référence', d: 'Le numéro de la décision ou de l\'acte reçu, pour la retrouver.' },
    'pay.saisieVerseLe': { t: 'Versé le', d: 'Le jour où l\'argent part vers le créancier : il sort de la trésorerie ce jour-là.' },
    'hr.certificat': { t: 'Certificat médical', d: 'Le jour où tu as reçu le certificat de son médecin. Garde-le : la CNSS le demande pour l\'indemniser.' },
    'hr.cnssMaladie': { t: 'Envoyé à la CNSS', d: 'Le jour où le certificat est parti à la CNSS. À VÉRIFIER avec ton comptable : le délai à respecter.' },
    'pay.salaireDes': { t: 'À partir de', d: 'Le premier mois où le nouveau salaire compte. Les bulletins d\'avant gardent l\'ancien, même refaits plus tard ; l\'historique de sa fiche garde les deux.' },
    'soc.payeLe': { t: 'Payée le', d: 'Le jour où l\'argent est parti (le virement, le chèque remis, le paiement au guichet). C\'est à cette date que la trésorerie le voit sortir.' },
    'soc.compte': { t: 'Depuis le compte', d: 'La banque ou la caisse d\'où sort l\'argent : la ligne s\'y pointe ensuite sur le relevé.' },
    'soc.mode': { t: 'Mode', d: 'Virement, chèque ou espèces : il dit au comptable dans quel journal passe le paiement.' },
    'soc.ref': { t: 'Référence', d: 'Facultative : le numéro de la quittance ou du virement, pour le retrouver sur le relevé.' },
    'pay.annulePaiement': { t: 'Pourquoi', d: 'La raison reste écrite sur le bulletin, avec l\'ancien paiement : on sait plus tard pourquoi ce salaire a été payé deux fois, ou pas.' },
    'pay.bulletin': { t: 'Le bulletin', d: 'Le bulletin du mois dont tu parles : son salarié et son net partent avec ta demande, pour que ton comptable sache de quoi il s\'agit sans chercher.' },
    'pay.correctionLigne': { t: 'La ligne', d: 'La ligne du bulletin qui ne va pas : ton comptable sait où regarder. « Autre chose » si ce n\'est pas une ligne.' },
    'pay.correction': { t: 'Ce qui ne va pas', d: 'Dis-le en une ou deux phrases (une prime oubliée, une absence, une avance à retenir). Ta demande part dans votre conversation ; tu la relis avant de l\'envoyer, et ton comptable te répond là.' },
    'pay.raisonRefus': { t: 'Ta raison', d: 'Facultative. Elle reste écrite sur le bulletin, à côté de la correction refusée : ton comptable la lit, et on sait plus tard pourquoi le bulletin n\'a pas changé.' },
    'pay.netVerse': { t: 'Net versé', d: 'Le net des bulletins que tu as <b>marqués payés</b> dans l\'année — l\'argent réellement parti vers tes salariés. Un bulletin établi mais pas encore payé n\'a rien versé : son net apparaît sous « restent à verser », et il sort de la trésorerie le jour où tu le marques payé.' },
    'pay.cnssTotal': { t: 'La CNSS de l\'année', d: 'La somme des parts salarié (retenues sur les bulletins) et employeur (à ta charge), plus l\'accident du travail, pour toute l\'année. Elle se déclare et se paie trimestriellement à la CNSS : dessous, ce qui n\'est pas encore marqué déclaré (onglet Déclarations). <em>À VÉRIFIER avec ton comptable : dates et modalités de dépôt.</em>' },
    'pay.rates': { t: 'Barèmes', d: '<b>Aucun taux n\'est écrit en dur dans SkanFact.</b> Tout ce que tu vois sur cette page sert au calcul, et rien d\'autre. Les valeurs livrées sont celles couramment appliquées en Tunisie au moment où cette version a été écrite — elles changent à chaque loi de finances. Corrige-les ici dès qu\'un taux bouge : les bulletins déjà établis gardent leur propre calcul et ne sont pas réécrits.' },
    'pay.cnssEmployee': { t: 'CNSS part salarié', d: 'Le pourcentage du brut retenu sur le bulletin du salarié. Régime général non agricole en Tunisie : 9,18 % — <em>à VÉRIFIER avec ton comptable, le taux dépend du régime.</em>' },
    'pay.cnssEmployerRate': { t: 'CNSS part employeur', d: 'Le pourcentage du brut à ta charge, en plus du salaire. Régime général non agricole : 16,57 % — <em>à VÉRIFIER avec ton comptable.</em> C\'est la principale raison pour laquelle un salarié coûte bien plus que son brut.' },
    'pay.accident': { t: 'Accident du travail', d: 'Cotisation patronale dont le taux dépend du risque de ton activité : quelques dixièmes de pour cent pour un bureau, bien davantage pour un chantier. <em>À VÉRIFIER avec ton comptable : le taux qui s\'applique à ton secteur.</em>' },
    'pay.solidarity': { t: 'Contribution sociale de solidarité', d: 'Un prélèvement qui s\'ajoute à l\'impôt sur le revenu, exprimé en points sur la même base imposable. <em>À VÉRIFIER avec ton comptable : son taux et son existence dépendent de la loi de finances en vigueur.</em>' },
    'pay.pro': { t: 'Frais professionnels', d: 'Un abattement forfaitaire appliqué au salaire avant l\'impôt, censé couvrir les frais liés au travail. En Tunisie : 10 % du salaire après cotisations, plafonné à un montant annuel. <em>À VÉRIFIER avec ton comptable.</em>' },
    'pay.proCap': { t: 'Plafond des frais professionnels', d: 'Le montant annuel maximum de l\'abattement, quel que soit le salaire. Au-delà d\'un certain brut, l\'abattement ne suit donc plus. <em>À VÉRIFIER avec ton comptable.</em>' },
    'pay.brackets': { t: 'Barème progressif', d: 'L\'impôt se calcule par tranches : chaque tranche n\'est taxée qu\'à son taux, et seulement sur la part du revenu qui la traverse. Gagner un dinar de plus ne fait donc jamais perdre d\'argent. La dernière tranche doit rester ouverte (« au-delà ») : c\'est elle qui s\'applique aux revenus les plus élevés. <em>À VÉRIFIER avec ton comptable : les tranches changent à chaque loi de finances.</em>' },
    'pay.paid': { t: 'Payé le', d: 'La date à laquelle tu as réellement versé le net. Renseignée, elle fait apparaître la sortie d\'argent dans ta trésorerie, toute seule. <b>Ne saisis alors pas en plus un mouvement libre « Salaires »</b> : il compterait deux fois, et SkanFact te le signalera dans « À faire ».' },
    'buy.teif': { t: 'Lire une facture électronique', d: 'Quand un fournisseur t\'envoie sa facture El Fatoora (un fichier <b>.xml</b>), choisis-la ici : SkanFact en lit le fournisseur, le numéro, les dates, chaque ligne, la TVA et le timbre, <b>sans rien envoyer nulle part</b>, et recompte chaque montant. Tu relis, puis l\'achat se remplit ; le fichier est joint comme justificatif. Un avoir est reconnu et rattaché à sa facture quand elle est dans tes achats.', a: 'achats' },
    'ocr.photo': { t: 'Lire avec l\'IA', d: 'Photographier la facture du fournisseur (ou choisir son PDF), même écrite à la main, au lieu de la saisir. Avec ton accord pour ce fichier, l\'image part chez l\'IA de Claude (Anthropic), hors de Tunisie, avec ce qui y est écrit (le fournisseur, les montants, souvent ton nom et ton matricule), et rien d\'autre de SkanFact : ni ta liste de clients, ni tes comptes. Elle reste jointe à ton achat ; Anthropic dit effacer sa copie sous 30 jours. SkanFact te montre ensuite ce qu\'il a compris : où chaque case a été lue, ce qui n\'est pas sûr, et le total recompté au millime. Rien n\'entre dans tes données sans toi.' },
    'ocr.ia': { t: 'Lire avec l\'IA', d: 'Une photo ou un PDF de facture d\'achat se lit par l\'IA de Claude (Anthropic) : c\'est la seule lecture, celle des serveurs de SkanFact se trompait trop. Elle se <b>demande à chaque pièce</b> : l\'image part hors de Tunisie, seulement si tu dis oui, avec ce qui y est écrit (souvent ton nom et ton matricule), et rien d\'autre de SkanFact : ni ta liste de clients, ni tes comptes. Ce que l\'IA a compris se vérifie case par case avant que la pièce se remplisse. Coupée ici, elle ne se propose plus : les pièces se joignent et se saisissent à la main.' },
    'ocr.supplier': { t: 'Fournisseur reconnu', d: 'SkanFact compare ce qu\'il a lu à tes fournisseurs existants — par matricule fiscal d\'abord, par nom ensuite. S\'il ne trouve personne, il te le dit et te propose de créer la fiche : <b>il ne crée jamais un fournisseur tout seul</b>, sinon ta liste se remplirait de doublons.' },
    'ser.serialized': { t: 'Suivi par numéro de série', d: 'Pour du matériel identifiable et garanti : un serveur, un ordinateur, un pare-feu. Chaque unité est alors suivie <b>nommément</b> — tu sais laquelle est chez quel client, depuis quand, et jusqu\'à quand elle est garantie. Inutile pour des consommables interchangeables : on ne suit pas des câbles un par un.' },
    'ser.warranty': { t: 'Durée de garantie', d: 'La durée annoncée par le constructeur ou celle que tu accordes toi-même. Elle court à partir de la <b>livraison</b>, pas de ton achat : c\'est la date qui compte pour le client. Choisis « Aucune » si le matériel n\'est pas garanti.' },
    'ser.inDate': { t: 'Date d\'entrée', d: 'Le jour où l\'unité est arrivée chez toi. Sert à savoir ce qui dort depuis longtemps en réserve, et à retrouver la facture d\'achat correspondante.' },
    'ser.outDate': { t: 'Date de sortie', d: 'Le jour où l\'unité est partie chez le client. C\'est elle qui fait démarrer la garantie. Vider cette date remet l\'unité en stock.' },
    'ser.status': { t: 'État de l\'unité', d: '<b>En stock</b> : chez toi, disponible. <b>Chez le client</b> : livrée, garantie en cours. <b>Retourné</b> : revenu chez toi, à examiner. <b>Hors service</b> : ni vendable ni réparable, mais on garde la trace.' },
    'ser.list': { t: 'Numéros de série', d: 'Toutes les unités que tu as suivies, en stock comme chez les clients. Tu saisis les numéros à l\'entrée (bouton « + Entrée de numéros », un numéro par ligne, collage accepté), et tu les attribues à la sortie depuis la facture ou le bon de livraison — menu « Plus ▾ » → « Numéros de série livrés ».' },
    'ser.gap': { t: 'Écart entre les numéros et le stock', d: 'Le stock compté en quantité et le stock compté en numéros doivent dire la même chose. Quand ils divergent, c\'est qu\'un numéro n\'a pas été saisi à l\'entrée, ou pas attribué à la sortie. Ce n\'est pas grave en soi — mais tant que l\'écart dure, tu ne peux pas répondre à « où est passée cette machine ? ».' },
    'gar.aproposer': { t: 'À proposer', d: 'Les appareils dont la garantie finit dans la fenêtre choisie, et pour lesquels aucun contrat ni devis n\'a encore été proposé. Un client qui en a plusieurs reçoit une seule proposition, une ligne par appareil. L\'accueil compte la même chose sur 60 jours.' },
    'gar.proposees': { t: 'Déjà proposées', d: 'Le contrat ou le devis fait depuis cette page garde les numéros qu\'il couvre : l\'appareil ne revient plus dans « À proposer ». Si la pièce est annulée, il y revient.' },
    'ser.ending': { t: 'Garanties qui se terminent', d: 'Une fin de garantie n\'est pas une mauvaise nouvelle : c\'est le moment naturel de proposer un contrat de maintenance, et le client n\'y pense presque jamais tout seul. Appeler deux mois avant vaut mieux qu\'expliquer après la panne que ce n\'est plus couvert.' },
    'kit.composants': { t: 'Composé de (kit)', d: 'Un pack, un coffret, un lot vendu d\'un bloc : choisis les articles suivis qui le composent et combien il en faut par kit. Vendre le kit sort ses composants du stock (un avoir les rentre) ; le kit n\'a pas de stock à lui, le catalogue dit combien on peut en faire.' },
    'stk.tracked': { t: 'Suivi en stock', d: 'À cocher pour de la <b>marchandise</b> : quelque chose qu\'on achète, qu\'on range, et qu\'on ressort à la vente. Pas pour une prestation — du conseil ou des heures de travail n\'ont pas de stock. Une fois coché, SkanFact compte tout seul à partir de tes achats et de tes ventes : tu n\'as plus rien à saisir.' },
    'stk.cogs': { t: 'Coût des sorties de stock', d: 'Ce que t\'ont coûté les articles <b>sortis</b> du stock sur la période, valorisés au coût moyen pondéré : ceux que tu as vendus, mais aussi la matière utilisée sur un chantier, la casse et les écarts d\'inventaire — un retour sur avoir, lui, rend son coût. C\'est la vraie charge : acheter ne coûte rien tant que c\'est sur l\'étagère — c\'est de l\'argent transformé en stock, pas dépensé. C\'est ce que les comptables appellent la variation de stock.' },
    'immo.attente': { t: 'Ligne en immobilisation', d: 'Un bien qui sert plusieurs années ne se déduit pas d\'un coup : il s\'amortit. Tant que sa <b>fiche</b> n\'existe pas — famille, durée, date de mise en service — SkanFact ne sait pas sur combien d\'années l\'étaler, donc ce montant n\'est déduit <b>nulle part</b> : ni en charge, ni en amortissement. La TVA, elle, reste déductible dès l\'achat. Crée la fiche depuis Immobilisations → À créer. <em>À VÉRIFIER avec ton comptable : le seuil à partir duquel un achat s\'immobilise et la durée de chaque famille.</em>', a: 'immobilisations' },
    'stk.orphan': { t: 'Ligne « stock » sans article suivi', d: 'Pour qu\'un achat entre en stock, sa ligne doit être <b>rattachée</b> à un article du catalogue coché « Suivi en stock ». Tape le début de son nom dans la désignation : le catalogue se propose, et choisir suffit — inutile de recopier l\'orthographe exacte. Si l\'article n\'existe pas encore, la liste propose de le créer. Tant que la ligne n\'est rattachée à rien, la marchandise est bien achetée et sa TVA bien déductible, mais elle n\'apparaît nulle part dans le stock — et au moment de la vendre, le stock passera en négatif.' },
    'stk.initial': { t: 'Stock de départ', d: 'Ce que tu as en rayon aujourd\'hui, avant que SkanFact ne commence à compter. Compte-le une fois, saisis-le, et les achats et ventes s\'y ajouteront automatiquement. Si tu te trompes, tout le reste sera décalé de la même quantité.' },
    'stk.initialCost': { t: 'Coût unitaire du départ', d: 'Ce que t\'a coûté, en moyenne, une unité de ce stock de départ. Il sert de base au coût moyen pondéré : c\'est lui qui donne sa valeur à ton stock, et le coût de ce que tu vendras. SkanFact y met ton coût de revient tant que tu n\'y touches pas ; dans le doute, reprends le prix de ta dernière facture d\'achat.' },
    'lot.parLot': { t: 'Suivi par lot', d: 'Pour ce qui se périme ou se rappelle : chaque achat dit son <b>numéro de lot</b> et sa <b>date de péremption</b>, chaque vente dit de quel lot elle sort. La page de l\'article montre le stock lot par lot, et « À faire » prévient 30 jours avant qu\'un lot ne périme.' },
    'lot.initial': { t: 'Lot du départ', d: 'Le numéro du lot que tu as en rayon aujourd\'hui, pour un article suivi par lot.' },
    'lot.peremption': { t: 'Péremption', d: 'La date après laquelle ce lot ne se vend plus.' },
    'stk.dernierAchat': { t: 'Dernier achat', d: 'Le fournisseur de la dernière facture d\'achat ou réception qui a fait entrer cet article, son prix HT et sa date. C\'est chez lui que « Commander » prépare le bon, à ce prix ; tu peux changer l\'un et l\'autre sur le bon.' },
    'stk.vendu12': { t: 'Vendu sur 12 mois', d: 'Ce que tes factures émises depuis un an ont vendu de cet article, avoirs déduits : la quantité et le chiffre hors taxes, remise comprise. Avec le stock, c\'est ce qui dit combien commander.' },
    'stk.cible': { t: 'Stock à atteindre', d: 'La quantité que tu veux avoir en rayon après une commande. Quand l\'article passe sous son seuil, « Commander » propose ce qu\'il faut pour y revenir : seuil 4 et stock à atteindre 20, avec 3 en stock, on commande 17. Vide, la commande ramène seulement au seuil.' },
    'stk.min': { t: 'Seuil d\'alerte', d: 'La quantité en dessous de laquelle il faut recommander. Mets-y de quoi tenir le temps que ton fournisseur livre : si une commande met deux semaines et que tu en vends deux par semaine, le seuil est de quatre. En dessous, l\'article remonte dans les alertes.' },
    'stk.value': { t: 'Valeur du stock', d: 'Ce que ta marchandise t\'a coûté, au coût moyen pondéré — pas ce qu\'elle rapportera vendue. C\'est le chiffre qu\'attend ton comptable à la clôture, et c\'est de l\'argent immobilisé : du stock, c\'est de la trésorerie qui dort sur une étagère.' },
    'stk.cmp': { t: 'Coût moyen pondéré', d: 'À chaque entrée, le coût unitaire moyen est recalculé sur l\'ensemble du stock. Si tu as 5 disques à 200 DT et que tu en achètes 10 à 230, le coût moyen devient 220 DT. Les sorties partent à ce coût-là, et ne le changent pas. <em>À VÉRIFIER avec ton comptable : la méthode de valorisation retenue pour tes comptes annuels.</em>', a: 'stock' },
    'stk.negative': { t: 'Stock négatif', d: 'Tu as vendu plus que tu n\'as acheté : c\'est physiquement impossible, donc il manque une entrée. Un achat non saisi, une quantité mal recopiée, ou un stock de départ oublié. <b>Corrige la pièce en cause plutôt que d\'ajuster</b> — un ajustement cacherait l\'erreur sans la réparer, et fausserait ta TVA déductible.' },
    'stk.state': { t: 'État du stock', d: 'Ce que SkanFact déduit de tes pièces : aucune saisie de ta part. Une ligne d\'achat en destination « stock » fait une entrée, une facture ou un bon de livraison fait une sortie. Les brouillons, devis, proformas et bons de commande ne bougent rien : rien n\'a encore quitté l\'entrepôt.' },
    'stk.moves': { t: 'Mouvements', d: 'Le détail de tout ce qui est entré et sorti sur l\'exercice choisi, avec le stock restant après chaque ligne. Clique une ligne pour ouvrir la pièce d\'origine. Une facture tirée d\'un bon de livraison ne sort rien une seconde fois : c\'est le bon de livraison qui fait foi.' },
    'stk.moveKind': { t: 'Nature du mouvement', d: '<b>Matière utilisée</b> pour ce qui part dans un chantier ou une fabrication (des planches devenues une porte) : tape la quantité qui sort, sans signe. <b>Casse ou perte</b> pour de la marchandise abîmée, volée ou offerte. <b>Inventaire</b> pour aligner le stock sur un comptage. <b>Ajustement</b> pour le reste. Toute sortie devient une charge de la période, à son coût moyen. Les entrées d\'achat et les sorties de vente ne se saisissent jamais ici : elles remontent toutes seules.' },
    'stk.adjustQty': { t: 'Quantité du mouvement', d: 'Pour une casse ou de la matière utilisée, tape la quantité qui SORT, sans signe : 10 planches posées sur un chantier, c\'est « 10 », et elles quittent le stock. Pour un inventaire ou un ajustement, le signe compte : négatif pour sortir, positif pour faire rentrer. SkanFact t\'annonce le stock obtenu avant d\'enregistrer.' },
    'stk.invEtat': { t: 'État de l\'inventaire', d: '<b>Dans le stock</b> : ses écarts ont changé le stock et sa valeur. <b>À valider</b> : le comptage vient d\'une personne qui compte sans valider (le magasinier) ; ses écarts ne bougent rien tant que le propriétaire, un administrateur ou la comptabilité interne ne l\'a pas validé. Celui qui compte n\'est pas celui qui valide : c\'est la règle la plus simple contre un stock qui « disparaît ». Refusé, il s\'efface et le comptage peut être refait.' },
    'stk.inventory': { t: 'Inventaire physique', d: 'Compter ce qu\'il y a vraiment en rayon et le comparer à ce que dit l\'application. À faire au moins une fois par an, à la clôture — c\'est une obligation comptable. Un écart n\'est pas une faute : c\'est de la casse non déclarée, une sortie oubliée, une erreur de saisie — ou la matière utilisée sans être notée, quand on compte chaque mois ce qui reste (la farine d\'une boulangerie). Avant d\'enregistrer, la question dit article par article ce qui change et combien. L\'important est de le voir et de le tracer. Pour ne rien retaper : « Exporter l\'inventaire » donne la feuille de comptage (rangée par emplacement), qu\'on remplit en rayon dans la colonne « Compté », puis « Importer un comptage… » la relit (référence ou nom de l\'article, et la quantité) ; rien n\'est enregistré avant « Enregistrer les écarts ».' },
    'stk.alerts': { t: 'Alertes de stock', d: 'D\'abord l\'impossible — les stocks négatifs, qui signalent une pièce manquante — puis ce qui est en rupture ou sous le seuil. Un stock négatif se corrige en retrouvant l\'achat oublié, pas en ajustant.' },
    'immo.class': { t: 'Famille du bien', d: 'Elle sert à proposer une durée d\'amortissement usuelle et à regrouper tes biens dans le tableau. Change la durée si ton comptable en retient une autre : c\'est lui qui décide, la famille n\'impose rien. <em>À VÉRIFIER avec ton comptable.</em>' },
    'immo.entree': { t: 'Dans tes comptes SkanFact depuis', d: 'Pour un bien que tu avais avant SkanFact : le premier jour que SkanFact tient. Les amortissements des années d\'avant ont déjà été passés par ton comptable : ils entrent avec le bien ce jour-là, sans redevenir des charges. Choisis « Dès sa mise en service » si SkanFact tient aussi ces années. À VÉRIFIER avec ton comptable.' },
    'immo.date': { t: 'Mise en service', d: 'Le jour où le bien a commencé à servir — pas forcément celui de la facture. C\'est cette date qui déclenche l\'amortissement, et la première année n\'est amortie qu\'au prorata du temps d\'utilisation.' },
    'immo.amount': { t: 'Valeur d\'acquisition HT', d: 'Le prix payé hors taxes, frais d\'installation et de transport compris s\'ils étaient nécessaires pour que le bien fonctionne. La TVA n\'en fait pas partie : elle se récupère à part, dans ta déclaration. <em>À VÉRIFIER avec ton comptable : ce qui entre dans la valeur d\'acquisition.</em>' },
    'immo.years': { t: 'Durée d\'amortissement', d: 'Le nombre d\'années sur lesquelles tu étales la déduction. Trois ans pour un ordinateur, cinq pour un véhicule, dix pour du mobilier — ce sont des usages, pas des règles absolues, et l\'administration peut avoir son avis. <em>À VÉRIFIER avec ton comptable.</em>' },
    'immo.residual': { t: 'Valeur résiduelle', d: 'Ce que le bien vaudra encore à la fin de la durée, si tu comptes le revendre. On n\'amortit que la différence. Laisse zéro dans le doute : c\'est le cas le plus courant, et le plus simple.' },
    'immo.gross': { t: 'Valeur d\'acquisition totale', d: 'La somme des prix d\'achat de tous les biens encore à l\'actif à la fin de l\'exercice. Elle ne bouge pas avec le temps : c\'est l\'amortissement cumulé qui grandit en face.' },
    'immo.annuity': { t: 'Dotation de l\'exercice', d: 'La part de tes immobilisations que tu déduis cette année. C\'est une <b>charge</b>, retirée du résultat simplifié et comptée dans tes charges fixes au seuil de rentabilité : jour après jour tant que l\'année court (la part jusqu\'à aujourd\'hui), en entier une fois l\'exercice terminé. Mais c\'est une charge qui ne sort pas d\'argent de ta banque : tu as payé le bien une fois, tu le déduis en plusieurs fois.' },
    'immo.nbv': { t: 'Valeur nette comptable', d: 'Ce que le bien vaut encore dans tes comptes : valeur d\'achat moins tout ce qui a déjà été amorti. Ce n\'est pas sa valeur de revente — un ordinateur amorti à zéro peut encore se vendre, et une voiture peut valoir moins que sa VNC. C\'est elle qu\'on compare au prix obtenu le jour où tu le sors.', a: 'immobilisations' },
    'immo.table': { t: 'Tableau des amortissements', d: 'Le document que ton comptable te demandera à chaque clôture : un bien par ligne, avec sa valeur, ce qui était déjà amorti au 1er janvier, la dotation de l\'année et ce qu\'il en reste au 31 décembre. Le bouton « Exporter (CSV) » le lui envoie tel quel.' },
    'immo.waiting': { t: 'À immobiliser', d: 'Les lignes d\'achat que tu as marquées « immobilisation » et qui n\'ont pas encore de fiche. SkanFact ne les crée pas tout seul : la durée d\'amortissement est une décision. Tant qu\'une ligne reste ici, elle n\'est déduite <b>nulle part</b> — ni en charge, ni en amortissement.' },
    'immo.disposal': { t: 'Sortie du patrimoine', d: 'Un bien vendu, mis au rebut ou volé quitte l\'actif. On l\'amortit jusqu\'au jour de la sortie, puis on compare le prix obtenu à sa valeur nette comptable : au-dessus c\'est une plus-value, en dessous une moins-value. <em>À VÉRIFIER avec ton comptable : une plus-value de cession est en principe imposable.</em>' },
    'immo.disposalPrice': { t: 'Prix de cession HT', d: 'Ce que tu as réellement obtenu, hors taxes. Zéro pour un bien mis au rebut ou volé : la totalité de la valeur nette comptable part alors en moins-value.' },
    'immo.plan': { t: 'Plan d\'amortissement', d: 'Le détail année par année, de la mise en service à la fin de la durée. La première et la dernière année sont partielles, au prorata des jours : c\'est pour ça qu\'un bien amorti sur trois ans apparaît sur quatre exercices. La dernière annuité absorbe les arrondis pour que la valeur nette comptable tombe exactement à zéro.' },
    'set.equipe': { t: 'L\'équipe', d: 'Les personnes qui travaillent dans ton entreprise sur SkanFact, chacune avec <b>son propre compte</b> : chaque geste porte le nom de qui l\'a fait. Tu invites quelqu\'un par son adresse e-mail et tu coches ses <b>rôles</b> : ils disent ce qu\'il voit et ce qu\'il fait (un commercial vend, un caissier tient la caisse, la paie voit les salaires). Avec plusieurs rôles, il a tout ce que chacun ouvre. Aucun rôle n\'est coché d\'avance : commence par le plus étroit, tu lui en donneras plus d\'un clic.<br><br>L\'invitation est un <b>lien</b>, que tu lui envoies toi-même (copier, WhatsApp, ta messagerie). Il vaut <b>7 jours, une seule fois</b>, et seulement pour l\'adresse que tu as tapée : la personne se connecte avec elle, ou crée son compte avec elle. Perdu, il se refait ; l\'ancien ne vaut plus.<br><br>Seuls le propriétaire et un administrateur voient cet onglet. Personne ne change ses propres rôles ; ceux du propriétaire ne se changent pas : la propriété se transfère. Retirée, une personne n\'ouvre plus l\'entreprise, et ce qu\'elle a fait garde son nom.' },
    'data.mes-sauvegardes': { t: 'Tes sauvegardes', d: 'SkanFact copie toutes les données <b>chaque nuit</b>, garde les dernières nuits, et de quoi revenir à n\'importe quelle <b>minute</b> des derniers jours. Ce panneau dit ce que la surveillance du serveur a vu : la dernière copie de la nuit, la copie de secours dans un second lieu, le dernier essai de restauration. Une copie qui a échoué se dit ici, comme une copie qui n\'est pas encore en place.<br><br><b>Revenir en arrière</b> efface tout ce qui a été fait après la minute choisie : ça ne se fait pas d\'un clic. Ta demande part au support ; l\'équipe SkanFact fait d\'abord un essai, qui ne change rien et nomme les pièces numérotées qui disparaîtraient, puis te le dit. Les autres entreprises ne bougent jamais.<br><br>Seuls le propriétaire et un administrateur voient ce panneau et demandent un retour en arrière.' },
    'lienmois.quoi': { t: 'Le lien du mois', d: 'Pour un comptable qui <b>n\'est pas sur SkanFact</b> : tu choisis un mois, SkanFact prépare les fichiers que tu sais déjà exporter (les <b>PDF de tes factures et avoirs</b> du mois, les <b>journaux</b> des ventes, des encaissements, des achats et des règlements, tes <b>écritures</b> et leur fichier <b>FEC</b>, l\'<b>état des impayés</b>), et te donne un lien à lui envoyer par WhatsApp ou par e-mail.<br><br>Il l\'ouvre <b>sans compte</b>, pendant <b>30 jours</b>. Chaque ouverture est notée ici. Les fichiers sont ceux du jour où tu crées le lien : si tu corriges le mois ensuite, crée un nouveau lien. <b>Retirer</b> efface les fichiers, et le lien ne s\'ouvre plus.<br><br>Ton comptable peut aussi venir sur SkanFact, gratuitement pour lui : il travaille alors dans ton dossier, sans fichier à envoyer.' },
    'lienmois.mois': { t: 'Le mois', d: 'Le mois dont les fichiers partent. Le mois fini est choisi d\'office : c\'est celui que ton comptable attend. Un mois en cours peut s\'envoyer aussi, avec ce qui est saisi à ce jour.' },
    'data.export': { t: 'Toutes les données de l\'entreprise', d: 'Un seul fichier qui contient <b>tout</b> ce que ton entreprise a sur SkanFact : ses pièces et leurs règlements, ses clients et fournisseurs, ses achats, sa caisse, sa paie, sa comptabilité, ses messages avec ton cabinet, son équipe, et la trace de chaque geste. Il ne contient <b>aucun mot de passe ni aucune clé</b> d\'accès : une personne remise en place se reconnecte par « Mot de passe oublié ».<br><br>Il est <b>à toi</b> : garde-le où tu veux. Il est au format <b>JSON</b>, que n\'importe quel outil ou informaticien sait lire, et SkanFact sait le <b>remettre en place tel quel</b> sur un autre serveur. Il se télécharge toujours, même quand l\'abonnement est arrêté : jamais tes données ne restent enfermées.<br><br>Seuls le propriétaire et un administrateur le téléchargent, et chaque téléchargement est noté dans la trace de l\'entreprise. Deux brouillons de ton cabinet n\'y sont pas : une question qu\'il n\'a pas encore envoyée, un fichier qu\'il a déposé sans le joindre à un message.' },
    'set.abonnement': { t: 'Ton abonnement', d: 'Ce que l\'entreprise paie pour SkanFact : un prix <b>par entreprise</b>, hors taxes ; au-delà de ce que l\'offre comprend (une caisse, un établissement, un salarié de plus, un module acheté seul ; les utilisateurs, eux, sont sans limite), chaque ajout a son prix, écrit sous les offres. Les <b>30 premiers jours</b> sont un essai gratuit, tout ouvert, sans carte. Ensuite tu choisis <b>Essentiel</b> ou <b>Complet</b>, à l\'année ou au mois ; ce que tu as créé pendant l\'essai reste, rien à ressaisir.<br><br>Un rappel part par e-mail quinze jours, sept jours et la veille de l\'échéance. Après l\'échéance, tout marche encore <b>sept jours</b>. Ensuite l\'entreprise passe en <b>lecture seule</b> : tout se lit, s\'imprime et s\'exporte, rien de nouveau ne se crée (une facture, un ticket, une caisse qu\'on ouvre). Ce qui existe déjà se corrige toujours, et ta comptabilité et tes déclarations restent ouvertes.<br><br>Seuls le propriétaire et un administrateur voient cet onglet.' },
    'set.accesSupport': { t: 'Le support de SkanFact', d: 'L\'équipe SkanFact ne lit <b>jamais</b> ton dossier sans ton accord. Quand elle en a besoin pour t\'aider (« ma TVA de septembre ne tombe pas juste »), elle te le <b>demande</b>, avec son motif : la demande s\'affiche en haut de chaque page, pour toi et pour un administrateur.<br><br>Tu l\'accordes pour <b>2, 24 ou 48 heures</b>, en <b>lecture seulement</b> : la personne voit ce que voit un membre « Lecture » de ton équipe (jamais la paie), et ne peut rien modifier. <b>Chaque page</b> qu\'elle ouvre est notée ici, avec l\'heure. Tu retires l\'accès quand tu veux ; à la fin des heures, il se ferme tout seul.' },
    'compta.buyJournal': { t: 'Journal des achats', d: 'La liste chronologique de tout ce que tu as acheté sur la période — factures fournisseurs et dépenses. C\'est le symétrique exact du journal des ventes, et la seconde moitié de ce que ton comptable attend chaque mois.' },
    'compta.deductible': { t: 'TVA déductible', d: 'La part de la TVA payée à tes fournisseurs que tu as le droit de récupérer. Elle vient en déduction de la TVA que tu as facturée à tes clients : tu ne reverses que la différence. Si un chiffre est en gras, c\'est qu\'une partie de la TVA payée n\'est pas récupérable (case décochée sur la ligne d\'achat).' },
    'compta.buyNet': { t: 'Total réglé ou dû', d: 'Le net à payer de toutes les pièces de la période, que tu les aies déjà réglées ou non. Pour savoir ce qui reste à sortir de ton compte, regarde le panneau « À payer » de la page Achats.' },
    'compta.decaissements': { t: 'Règlements fournisseurs', d: 'L\'argent <b>réellement sorti</b> sur la période, règlement par règlement — le jumeau des « Encaissements » de l\'onglet Ventes. À ne pas confondre avec le journal juste au-dessus : celui-là liste les <b>factures</b> reçues (à leur date de facture), celui-ci les <b>paiements</b> (à leur date de paiement). Une facture de janvier réglée en mars apparaît donc dans le journal de janvier et dans les règlements de mars. Chaque ligne ouvre sa pièce, et l\'export donne la même liste en tableur. Ton cabinet, s\'il tient ton dossier, la lit déjà : tu n\'as rien à lui envoyer.', a: 'compta' },
    'compta.byCategory': { t: 'Où part ton argent', d: 'Tes achats regroupés par catégorie de charge, du plus gros au plus petit. C\'est le classement le plus utile de toute la comptabilité : il montre en dix secondes ce qui pèse vraiment, et c\'est souvent une surprise.' },
    'compta.vatReturn': { t: 'Déclaration de TVA', d: 'La soustraction centrale : <b>TVA collectée</b> sur tes ventes moins <b>TVA déductible</b> sur tes achats. Si le résultat est positif, tu reverses la différence à l\'État ; s\'il est négatif, tu as un <b>crédit de TVA</b> qui se reporte sur la période suivante. Ce calcul est l\'arithmétique exacte de tes données, <em>pas une déclaration officielle : à faire valider par ton comptable avant tout dépôt.</em>' },
    'compta.carry': { t: 'Crédit de TVA reporté', d: 'Le crédit de la période précédente, repris automatiquement. Un mois où tu achètes beaucoup (du stock, du matériel) génère souvent plus de TVA déductible que collectée : la différence n\'est pas perdue, elle vient en déduction des mois suivants.' },
    'compta.carryIn': { t: 'Crédit venu de l\'année précédente', d: 'Le crédit de TVA avec lequel l\'année commence : celui que ta déclaration de décembre reporte, et qui vient en déduction de janvier. Dès que SkanFact a tes pièces de l\'année d\'avant, il le calcule — il n\'y a rien à saisir. Pour la première année que tu tiens dans SkanFact seulement, saisis le crédit de ta dernière déclaration d\'avant : SkanFact ne peut pas le deviner.' },
    'compta.vatMonths': { t: 'Mois par mois', d: 'Chaque mois de l\'année avec sa collectée, sa déductible, le crédit repris du mois d\'avant et ce qu\'il restait à payer. Le total en bas n\'est pas la somme des lignes : un crédit reporté ne se compte qu\'une fois.' },
    'compta.result': { t: 'Résultat simplifié', d: 'Tes ventes hors taxes moins ce qu\'elles t\'ont coûté : tes charges (la TVA que tu ne récupères pas comprise), le coût de la marchandise sortie du stock, la paie (brut et charges patronales), les amortissements, et ce qui passe par la banque sans être un achat — frais bancaires, écritures diverses, cession d\'un bien. Les achats partis en stock ou en immobilisation n\'y sont pas : ils ne sont pas encore consommés. <b>Sur un exercice terminé, c\'est le résultat de tes écritures, au millime</b> ; en cours d\'année, amortissements et stock y sont comptés au fil des jours, jusqu\'à aujourd\'hui ; les écritures les passent au 31 décembre. Il n\'y manque que les provisions et l\'impôt.' },
    'compta.charges': { t: 'Charges', d: 'Ce que tes achats de la période t\'ont coûté : le hors taxes, les frais du fournisseur, et la TVA que tu ne récupères pas (une réception, une voiture de tourisme…). Elle n\'est pas un impôt que tu avances : elle fait partie du prix. Les achats partis en stock ou en immobilisation n\'y sont pas.' },
    'compta.horsSuivi': { t: 'Marchandises sans article suivi', d: 'Des lignes d\'achat envoyées « au stock » alors qu\'aucun article suivi ne les reçoit. Elles n\'entrent dans aucun stock, donc aucune vente ne les sortira jamais : elles sont comptées en charge, comme tes écritures le font. Pour qu\'elles restent au stock jusqu\'à leur vente, rattache la ligne à un article suivi du catalogue.' },
    'compta.change': { t: 'Gain ou perte de change', d: 'Un avoir ou un acompte en devise, à un autre taux de change que la facture qu\'il diminue. Ton client (ou ton fournisseur) doit ce qu\'il doit dans SA devise : la facture de 1 000 € moins l\'avoir de 300 €. Son compte se règle donc au taux de la facture, et la différence avec le taux de l\'avoir est un gain ou une perte de change — écrite au 755 ou au 655. Un avoir créé depuis sa facture en prend la devise et le taux : l\'écart ne vient que d\'une pièce saisie à un autre taux. À VÉRIFIER avec ton comptable.' },
    'compta.autres': { t: 'Autres charges et produits', d: 'Ce qui passe au résultat sans être un achat, une vente ni un bulletin : des frais bancaires enregistrés par un mouvement de trésorerie, une écriture diverse passée en comptabilité, la valeur d\'un bien cédé et le prix de sa cession. Tes écritures les comptent ; le résultat simplifié aussi.' },
    'compta.fiscal': { t: 'Calendrier fiscal', d: 'Un pense-bête des déclarations qui reviennent, que tu règles toi-même : active celles qui te concernent et ajuste le jour limite. Les échéances proches remontent aussi dans « À faire » sur l\'accueil. <em>À VÉRIFIER avec ton comptable :</em> les dates, la périodicité et les déclarations applicables dépendent de ta forme juridique, de ton régime et de la présence de salariés.<br><br><b>« Marquer déposée »</b> pointe UNE échéance, pas la règle : la TVA d\'octobre cesse de crier, celle de novembre reste réclamée. Tu peux annuler tout de suite si tu t\'es trompé. SkanFact ne dépose rien et ne se connecte à aucune administration — c\'est un pense-bête, pas un accusé de réception.' },
    'cab.reponse': { a: 'cabinet', t: 'Ta réponse à ton comptable', d: 'Écris-la comme tu la dirais au téléphone : une phrase suffit (« relancé le 12, il paie fin du mois », « c\'est un acompte, la facture arrive »). Ton comptable la lit <b>dès que tu l\'enregistres</b> : il n\'y a rien d\'autre à envoyer. Tu peux la corriger tant qu\'il n\'a pas fermé la question. <b>Rien de tes chiffres ne change</b> : une réponse explique, elle n\'écrit pas. Si ton comptable attend une pièce, dis-lui où la trouver.' },
    'cab.questions': { a: 'cabinet', t: 'Les questions de ton comptable', d: 'Quand ton comptable révise ton mois, il tombe sur des choses qu\'il ne peut pas deviner : un justificatif absent, un virement sans facture, un compte d\'attente qui ne se solde pas. Sa question arrive ici d\'elle-même, et vient se poser <b>en face de la pièce qu\'elle vise</b> — tu la vois en ouvrant la facture, pas dans une liste que personne n\'ouvre. <b>Aucun de tes chiffres ne change :</b> une question est une demande, jamais une écriture — ton comptable n\'écrit rien chez toi. Tu réponds par écrit, avec une photo ou un PDF : il lit ta réponse dès que tu l\'enregistres. Quand il te dit pour quand il en a besoin, la date s\'affiche à côté ; passée sans réponse, la question remonte en rouge, et SkanFact te le rappelle par e-mail une fois par semaine (trois fois au plus) : tant qu\'elle est en l\'air, ton comptable ne peut pas arrêter ton mois.' },
    'ecr.rs': { a: 'achats', t: 'Opérée ou subie ?', d: 'Deux mots voisins pour deux choses opposées. <b>Opérée</b> : tu as retenu une part du montant en payant un fournisseur (honoraires, loyer) — cette somme, tu la dois au Trésor à sa place, et tu remets une attestation au fournisseur. <b>Subie</b> : un client a retenu une part de TA facture — cette somme, tu la récupères sur ton impôt, à condition qu\'il te remette son attestation. <em>À VÉRIFIER avec ton comptable : les taux et les cas où la retenue s\'applique.</em>' },
    'pay.tfp': { t: 'TFP et FOPROLOS', d: 'Deux taxes <b>patronales</b> sur la masse salariale, en plus de la CNSS : la <b>taxe de formation professionnelle</b> (2 % en général, 1 % pour les industries manufacturières) et le <b>FOPROLOS</b> (1 %, fonds de promotion du logement pour les salariés). Elles se déclarent chaque mois avec la TVA, n\'apparaissent jamais sur le net du salarié, et entrent dans le coût employeur. <em>À VÉRIFIER avec ton comptable : les taux et ton secteur.</em>', a: 'paie' },
    'pay.foprolos': { t: 'FOPROLOS', d: 'Le fonds de promotion du logement pour les salariés : 1 % de la masse salariale, à la charge de l\'employeur, déclaré chaque mois. <em>À VÉRIFIER avec ton comptable.</em>', a: 'paie' },
    'tre.etat': { t: 'État de rapprochement', d: 'La présentation classique, celle que ton comptable joint au dossier : on part du solde du <b>relevé</b>, on ajoute les encaissements que tu as enregistrés et que la banque n\'a pas encore crédités, on retire les paiements que tu as enregistrés et qu\'elle n\'a pas encore débités — et l\'on doit retomber sur le solde de SkanFact. S\'il reste un écart, une pièce manque d\'un côté. Il se remplit à partir du solde de relevé saisi au-dessus et des mouvements pointés en dessous.', a: 'tresorerie' },
    'etats.quoi': { t: 'États financiers', d: 'Le <b>bilan</b> (ce que l\'entreprise possède et ce qu\'elle doit, à une date) et l\'<b>état de résultat</b> (ce qu\'elle a gagné et dépensé sur l\'exercice), déduits de la balance. C\'est une présentation d\'ensemble, pas la liasse fiscale : celle-ci suit un modèle officiel (NCT 01) que ton comptable établit à partir de ces chiffres, avec les retraitements qu\'il juge nécessaires. Ce qui est garanti ici : actif = passif, et le résultat du bilan est celui de l\'état de résultat. <em>À VÉRIFIER avec ton comptable.</em>', a: 'compta' },
    'etats.bilan': { t: 'Le bilan', d: 'À gauche, l\'<b>actif</b> : les immobilisations (valeur brute moins amortissements), les stocks, ce que les clients te doivent, la trésorerie. À droite, le <b>passif</b> : les capitaux propres et résultats reportés, ce que tu dois aux fournisseurs, à l\'État, au personnel, aux associés, et le résultat de l\'exercice. Les deux totaux sont égaux par construction — c\'est la partie double, vue de loin.', a: 'compta' },
    'etats.resultat': { t: 'L\'état de résultat', d: 'Les produits (classe 7 : ventes, prestations, cessions) moins les charges (classe 6 : achats, services, salaires et charges sociales, taxes, dotations aux amortissements). Le résultat est positif quand c\'est un bénéfice. La dotation aux amortissements de l\'exercice en cours ne s\'écrit qu\'au 31 décembre : jusque-là, le « résultat simplifié » de l\'onglet TVA la compte, celui-ci pas encore — la page le dit.', a: 'compta' },
    'ecr.numero': { t: 'Le numéro dans le livre-journal', d: 'Chaque pièce porte un numéro <b>continu</b> dans l\'exercice : 1, 2, 3… sans trou. C\'est ce que le livre-journal coté et paraphé exige, et ce que ton comptable appelle « l\'écriture dans le journal ». Les écritures étant déduites de tes pièces, le numéro l\'est aussi : une facture datée en arrière dans un mois <b>ouvert</b> décale les numéros suivants. C\'est exactement pour ça qu\'on <b>clôture</b> les mois envoyés : sur un mois clos, plus rien ne bouge, donc plus aucun numéro.', a: 'compta' },
    'ecr.od': { t: 'Opération diverse', d: 'La seule écriture que tu écris toi-même. Tout ce qui a une facture, un achat, un règlement ou un bulletin produit déjà ses écritures ; l\'opération diverse sert au reste — un loyer sans facture, une charge avancée par le gérant, une régularisation demandée par ton comptable. Une ligne au débit, une ligne au crédit (ou plus), pour le même total : tant que l\'écriture ne tombe pas juste, elle ne s\'enregistre pas. Le numéro de pièce (OD-2026-001…) est pris à l\'enregistrement. <em>À VÉRIFIER avec ton comptable</em> pour le choix des comptes — il te dictera souvent l\'écriture entière.', a: 'compta' },
    'ecr.fec': { t: 'Fichier FEC', d: 'Le « fichier des écritures comptables » : dix-huit colonnes, une ligne par ligne d\'écriture, au format que Sage, EBP, Cegid et la plupart des logiciels comptables importent tels quels. Il porte les écritures de la période choisie en haut à droite, dans l\'ordre de leurs numéros, avec le compte auxiliaire de chaque client et fournisseur. Son nom suit la norme : ton matricule fiscal, « FEC », la date de fin. La Tunisie ne l\'impose pas — il sert à ce que ton comptable reprenne tes écritures sans rien retaper. À VÉRIFIER avec lui : le format qu\'il préfère importer.', a: 'compta' },
    'ecr.central': { t: 'Journal centralisateur', d: 'Le récapitulatif mensuel : pour chaque mois de l\'exercice et chaque journal (ventes, achats, banque, caisse, paie, opérations diverses, à-nouveaux), le total au débit et au crédit et le nombre de pièces. C\'est ce que reprend le livre-journal coté et paraphé au tribunal, et le premier contrôle d\'ensemble : les deux totaux d\'une ligne sont toujours égaux.', a: 'compta' },
    'tre.compte': { t: 'Contrepartie comptable', d: 'Le compte que ce mouvement touche en face de la banque ou de la caisse, dans les écritures. La nature du mouvement décide par défaut : des frais bancaires vont au 627, un apport au compte courant d\'associé, une échéance d\'emprunt au capital de l\'emprunt (ses intérêts se saisissent à part, au <b>651</b> : eux seuls sont une charge). Un salaire va au compte du personnel (425) quand un bulletin de ce mois ou du précédent l\'a créé ; sans bulletin, il est une charge (640). Choisis un compte précis quand la nature ne suffit pas : la TVA du mois réglée en « impôt » va au <b>4365 TVA à payer</b>, pas à l\'acompte provisionnel. « À ventiler » (471) laisse ton comptable trancher — c\'est ce que fait un cabinet devant un mouvement qu\'il ne sait pas ranger.', a: 'compta' },
    'bal.lettrage': { t: 'Lettrage', d: 'Rapprocher chaque règlement de sa facture, pour savoir ce qui reste ouvert. Dans SkanFact les paiements sont déjà rattachés à leurs pièces : le lettrage n\'est donc pas une saisie, c\'est une lecture. Une facture soldée et ses règlements portent la même <b>lettre</b> — son numéro — dans le livre-journal et le grand livre ; ce qui reste ouvert est listé tiers par tiers, avec son reste. Le total des restes clients doit être le solde du compte Clients : c\'est le contrôle que ton comptable fait avant de clôturer.', a: 'compta' },
    'gl.quoi': { t: 'Grand livre', d: 'Le « mouvement de compte » que ton comptable demande : pour chaque compte (Clients, Banque, Ventes, TVA collectée…), la liste de tout ce qui l\'a touché sur la période, dans l\'ordre, avec le solde qui avance ligne après ligne. Là où la page Écritures range par pièce, le grand livre range par compte — c\'est ainsi qu\'on répond à « combien me doit ce client ? » ou « qu\'est-ce qui est passé sur la banque en mai ? ». Choisis un compte, ou tape un début de numéro : « 4 » donne tous les tiers. <em>À VÉRIFIER avec ton comptable :</em> les numéros de compte sont ceux du plan réglé dans SkanFact.', a: 'compta' },
    'gl.compte': { t: 'Le compte affiché', d: 'Choisis un compte pour ne voir que ses mouvements, avec son solde qui avance. Tape un nom ou un début de numéro pour le trouver dans la liste (« 411 », « Banque »). « Tous les comptes » remet le grand livre entier.', a: 'compta' },
    'gl.solde': { t: 'Le solde qui avance', d: 'Chaque ligne ajoute son débit et retire son crédit au solde de la ligne d\'avant. En tête, le <b>solde d\'ouverture</b> reprend tout ce qui précède la période : pour les comptes de bilan (clients, fournisseurs, banque, TVA, immobilisations), depuis toujours ; pour les charges et les produits, depuis le 1er janvier seulement — ils repartent de zéro à chaque exercice, et ce qu\'ils portaient avant est reporté au compte de résultat. Un solde positif est débiteur, un solde négatif est créditeur.', a: 'compta' },
    'bal.quoi': { t: 'La balance', d: 'Tous les comptes sur une seule page, avec pour chacun le solde à l\'ouverture de la période, les mouvements au débit et au crédit, et le solde à la fin. C\'est le <b>premier document</b> qu\'un cabinet tire pour contrôler un dossier : si les trois paires de totaux (ouverture, mouvements, soldes) sont égales, la comptabilité tient debout ; sinon il manque quelque chose. Le grand livre donne ensuite le détail d\'un compte qui surprend.', a: 'compta' },
    'bal.aux': { t: 'Balance auxiliaire', d: 'La même chose, mais tiers par tiers : ce que chaque client te devait à l\'ouverture, ce que tu lui as facturé, ce qu\'il a payé, ce qu\'il te doit encore — et le symétrique pour chaque fournisseur. Le total de la balance auxiliaire clients doit être égal au compte Clients de la balance générale. Avec les <b>sous-comptes par tiers</b> (411001, 411002…) activés dans le plan de comptes, chaque ligne porte son numéro, comme dans le logiciel de ton comptable.', a: 'compta' },
    'plan.categories': { t: 'Un compte par catégorie de dépense', d: 'Quand tu enregistres une dépense, tu choisis sa catégorie (loyer, téléphone, publicité…). Ici, chaque catégorie reçoit son compte : le loyer au 613, le téléphone au 626, la publicité au 623… Ton état de résultat sépare alors ce que tu dépenses, au lieu de tout mettre dans « Achats non stockés ». Une case vide suit le compte des charges. Ces numéros sont une <b>proposition</b> : ton comptable a le dernier mot. Changer un compte réécrit les écritures pas encore validées ; une écriture validée garde le sien.', a: 'compta' },
    'plan.aux': { t: 'Un sous-compte par tiers', d: 'Tous les cabinets tiennent leurs clients et leurs fournisseurs en sous-comptes : 411001 pour le premier client, 411002 pour le deuxième, 401001 pour le premier fournisseur… C\'est ce qui rend possible une balance auxiliaire et un lettrage. Le code d\'un tiers est <b>figé sur sa fiche</b> la première fois qu\'il est calculé : supprimer un client ne renumérote jamais les autres, sinon le 411004 de ton comptable désignerait quelqu\'un d\'autre le mois suivant. Décocher revient au compte collectif (411, 401) sans rien perdre.', a: 'compta' },
    'ecr.quoi': { t: 'Écritures comptables', d: 'Tes pièces traduites dans la langue de ton comptable : chaque facture, chaque achat, chaque règlement et chaque bulletin devient un jeu d\'écritures en <b>partie double</b> — autant au débit qu\'au crédit. C\'est exactement ce qu\'il retape aujourd\'hui à la main dans son logiciel ; ici, c\'est un fichier qu\'il importe. Le contrôle affiché en haut vérifie que chaque pièce tombe juste : sinon son logiciel refuserait le fichier. <b>Les numéros de compte ne sont pas une vérité :</b> ceux proposés suivent l\'usage du plan comptable tunisien, mais chaque cabinet a les siens. Demande-lui les bons et modifie-les dans « Plan de comptes ». <em>À VÉRIFIER avec ton comptable.</em>', a: 'compta' },
    // Cette bulle portait « lic.offre » depuis la 8.2.0, c'est-à-dire la MÊME clé que celle qui
    // explique au client ce que son offre lui donne, vingt lignes plus haut. Un objet littéral ne
    // se plaint pas d'une clé en double : la seconde écrase la première en silence, et le test qui
    // exige que chaque clé posée dans l'interface existe ici passait — la clé existait, seul son
    // texte n'était plus le bon. Un client qui cliquait la bulle « Offre » de ses Paramètres lisait
    // donc une explication de facturation au prorata écrite pour l'éditeur. C'est le lint (9.1.0)
    // qui l'a vu, à sa première passe.
    'clot.etat': { t: 'Période clôturée', d: 'La date jusqu\'à laquelle tout est figé. Aucune pièce datée avant elle ne peut plus être créée, modifiée ou supprimée — ni facture, ni achat, ni paiement, ni bulletin. C\'est cette promesse qui permet à ton comptable de travailler sur un dossier qui ne bouge plus dans son dos. Tant que rien n\'est clôturé, une saisie d\'aujourd\'hui peut changer la TVA d\'un mois déjà déclaré, sans que personne ne s\'en aperçoive.' },
    'clot.cloturer': { t: 'Clôturer un mois', d: 'À faire une fois que le mois est terminé et que tu as tout saisi : les factures émises, les achats reçus, les paiements, les bulletins. L\'application te montre d\'abord ce qui mériterait d\'être réglé (un brouillon oublié, un achat sans justificatif, un mouvement non pointé) — mais elle ne t\'empêche jamais de clôturer : ces points sont là pour que tu les voies. Les mois se clôturent dans l\'ordre, du plus ancien au plus récent. Le mois en cours ne se clôture pas : il lui reste des pièces à venir.' },
    'clot.rouvrir': { t: 'Rouvrir une période', d: 'Quand une pièce a été oubliée dans un mois déjà clôturé. Ce n\'est pas interdit, c\'est encadré : tu écris un motif, et la réouverture s\'inscrit dans le journal. <b>Préviens ton comptable</b> avant de le faire : les chiffres qu\'il a reçus vont changer, et s\'il a déjà déclaré la TVA du mois, une correction sera peut-être nécessaire. <em>À VÉRIFIER avec lui</em> selon ce qui a déjà été déposé.' },
    'clot.cabinet2': { t: 'Ce que ton cabinet a validé', d: 'Ton cabinet valide ses livres mois après mois : une écriture validée ne bouge plus chez lui. Ce que tu changes ensuite chez toi dans cette période (un achat oublié, une facture corrigée) lui arrive comme une correction, qu\'il reprend sur un mois encore ouvert. Clôturer les mêmes mois chez toi garde tes pièces comme il les a validées ; rouvrir reste possible, avec un motif, et « Le dire à mon comptable » le lui écrit. <em>À VÉRIFIER avec ton comptable.</em>' },
    'compta.tvaVersee': { t: 'Verser la TVA déclarée', d: 'Ton cabinet dépose la déclaration du mois ; c\'est toi qui verses au Trésor ce qu\'elle fait payer : la TVA nette du mois, les timbres fiscaux et les retenues à la source que tu as opérées (la part paie se paie depuis la Paie). « Noter le paiement… » range ce versement dans ta trésorerie — un mouvement « Impôts et taxes » contre le compte 4365, la TVA à payer — et il arrive dans les livres de ton cabinet : sa banque et la tienne disent le même chiffre. Garde la référence proposée (TVA-AAAA-MM) : c\'est à elle que ton cabinet reconnaît le versement ; le numéro de la quittance va dans le libellé. Un versement fait en deux fois se note en deux fois. <em>À VÉRIFIER avec ton comptable</em> : la date limite et la façon de payer (recette des finances, télépaiement).' },
    'compta.cabinetDecl': { t: 'La déclaration de ton cabinet', d: 'Quand tu confies tes déclarations à ton cabinet, il les prépare et les dépose depuis ses livres : la date du dépôt et sa référence s\'affichent ici d\'elles-mêmes, tu n\'as rien à pointer. Si tes pièces du mois disent aujourd\'hui une autre TVA que celle qu\'il a déclarée (une pièce arrivée après le dépôt), la page le dit, et « Le dire à mon comptable » le lui écrit : une pièce oubliée se reprend sur une déclaration suivante. <em>À VÉRIFIER avec ton comptable.</em>' },
    'clot.journal': { t: 'Journal des clôtures', d: 'Chaque clôture et chaque réouverture, avec sa date, le poste qui l\'a faite et le motif. C\'est la ligne qu\'on relit le jour où un chiffre a changé après un envoi : elle dit quand, qui et pourquoi. Rien ne s\'efface de ce journal.' },
    'sup.terms': { t: 'Délai de paiement accordé', d: 'Le nombre de jours que ce fournisseur t\'accorde pour le régler. Il se reporte automatiquement sur l\'échéance de chaque achat que tu enregistres chez lui. Laisse vide si tu paies comptant.' },
    'sup.name': { t: 'Nom / Raison sociale', d: 'Le nom du fournisseur tel qu\'il est écrit sur ses factures : c\'est ce nom que ton comptable retrouve dans tes achats.' },
    'sup.currency': { t: 'Devise de ses factures', d: '« Par défaut », ses factures sont dans ta devise. Un fournisseur à l\'étranger facture dans la sienne (l\'euro, le dollar…) : chaque nouvel achat chez lui la reprend, avec son taux de change à saisir, et sa fiche dit ce que tu lui dois dans sa devise. Il n\'a alors ni matricule fiscal tunisien ni RIB à 20 chiffres à demander.' },
    'sup.city': { t: 'Ville', d: 'Pour le reconnaître dans la liste, et sous son adresse sur tes bons de commande et ses attestations de retenue. Déjà écrite dans l\'adresse, elle ne s\'imprime qu\'une fois.' },
    'lfo.colonnes': { t: 'Ce que disent les colonnes', d: 'Matricule et retenue : le taux que SkanFact propose sur ses achats (ou son exonération, jusqu\'à quand). Acheté HT : toutes ses pièces, avoirs déduits. Tu lui dois : le net de son compte, en dinars, avec ce qui est en retard ou à payer sous 7 jours ; « en ta faveur » quand c\'est lui qui te doit (un avoir pas encore déduit). « À compléter » : sans matricule, sans e-mail, ou sans RIB alors que tu lui dois de l\'argent. Cliquer un titre trie la liste.' },
    'sup.phone': { t: 'Téléphone', d: 'Pour joindre ce fournisseur : il se lit sur sa fiche et dans la liste des fournisseurs, et s\'imprime sur tes bons de commande.' },
    'sup.email': { t: 'E-mail', d: 'Pour écrire à ce fournisseur : elle se lit sur sa fiche et dans la liste des fournisseurs, et s\'imprime sur tes bons de commande.' },
    'sup.address': { t: 'Adresse', d: 'Se lit sur sa fiche, et s\'imprime sur tes bons de commande et sur ses attestations de retenue : rue, code postal ; la ville a sa case.' },
    'sup.notes': { t: 'Notes internes', d: 'Ce qu\'il faut se rappeler de ce fournisseur — un contact, un délai de livraison, une remise négociée. Elles ne s\'impriment nulle part.' },
    'sup.exoRS': { t: 'Attestation d\'exonération du fournisseur', d: 'Si ce fournisseur t\'a remis une attestation d\'exonération (ou de non-soumission) de retenue à la source, note-la ici. Tant qu\'elle est valable, un achat chez lui propose <b>0 %</b> de retenue, et SkanFact prévient si tu en saisis une quand même. Elle a une fin : « À faire » te rappelle de demander la suivante trente jours avant. Une nouvelle attestation (autre numéro) s\'ajoute, l\'ancienne reste pour expliquer les achats d\'avant. <em>À VÉRIFIER avec ton comptable.</em>' },
    'co.exoRS': { t: 'Ton attestation d\'exonération', d: 'Si ton entreprise détient une attestation d\'exonération de retenue à la source, note-la ici. Tant qu\'elle court, tes factures <b>sans retenue</b> portent la mention « Exonéré de la retenue à la source », avec son numéro et sa date de fin — ton client sait qu\'il ne doit rien retenir. Une facture qui porte quand même une retenue est signalée avant l\'émission. La mention se fige à l\'émission : renouveler l\'attestation ne réécrit pas une facture déjà envoyée. <em>À VÉRIFIER avec ton comptable.</em>' },
    'exo.numero': { t: 'Numéro de l\'attestation', d: 'Celui imprimé sur l\'attestation. Il s\'imprime dans la mention d\'exonération de tes factures. Un <b>autre</b> numéro ajoute une nouvelle attestation (l\'ancienne reste) ; le même numéro corrige la dernière. Vider les trois cases retire la dernière attestation.' },
    'exo.du': { t: 'Valable à partir du', d: 'Le premier jour couvert par l\'attestation. Facultatif : vide, elle vaut depuis toujours jusqu\'à sa date de fin.' },
    'exo.au': { t: 'Valable jusqu\'au', d: 'Le <b>dernier jour</b> couvert. Obligatoire dès qu\'une attestation est saisie : sans fin, SkanFact ne saurait pas quand la retenue reprend. Les pièces datées après cette date ne sont plus exonérées.' },
    'sup.withholding': { t: 'Retenue à la source à opérer', d: 'Quand tu paies certains prestataires (comptable, avocat, consultant), la loi te demande de <b>retenir</b> un pourcentage et de le reverser toi-même au fisc. Tu paies moins au fournisseur, et tu lui remets une attestation. Qui doit retenir et à quel taux : <em>À VÉRIFIER avec ton comptable.</em> Laisse « Aucune » dans le doute — et si son taux n\'est pas dans la liste, « Autre taux… » te laisse le saisir.' },
    'buy.payables': { t: 'À payer', d: 'Le pendant des relances, côté sortant : ce que tu dois, à qui, pour quand. Les pièces en retard sont en tête et signalées en orange. Clique sur le titre pour replier le panneau ; ton choix est conservé.' },
    'buy.supplier': { t: 'Fournisseur', d: 'Chez qui tu as acheté. Son délai de paiement et son taux de retenue se reportent automatiquement sur cet achat. « + Nouveau fournisseur » crée la fiche sans quitter la saisie.' },
    'buy.number': { t: 'Numéro de la facture', d: 'Le numéro écrit sur la facture du fournisseur, pas un numéro à toi. C\'est la référence que ton comptable utilisera. Pour une dépense sans facture (ticket de caisse, reçu), mets ce que tu as, ou laisse vide.' },
    'rv.date': { t: 'La date du relevé', d: 'Le relevé montre ce qui est encore ouvert À CETTE DATE. En la reculant, tu retrouves la situation telle qu\'elle était — utile quand un client conteste un envoi de la semaine dernière. Un règlement encaissé après cette date n\'y figure pas.' },
    'buy.lie': { t: 'La facture concernée', d: 'Rattache cet avoir ou cet acompte à la facture qu\'il diminue : le reste à payer de cette facture baisse d\'autant, et la comptabilité solde l\'avance toute seule. Tu peux laisser vide si la facture n\'est pas encore arrivée — « À faire » te le rappellera. Les deux pièces doivent être dans la même devise.' },
    'buy.date': { t: 'Date de la pièce', d: 'La date écrite sur la facture du fournisseur, pas la date du jour où tu la saisis. C\'est elle qui détermine le mois de déclaration de la TVA déductible.' },
    'buy.due': { t: 'Échéance', d: 'Quand tu dois payer. Elle se calcule à partir du délai accordé par le fournisseur (« · de sa fiche »), « à réception » quand elle tombe le jour de la pièce, et se modifie librement. C\'est ce qui alimente le panneau « À payer » et les alertes de l\'accueil.' },
    'buy.depPaye': { t: 'Payée', d: 'Un ticket se paie sur le moment : « à la caisse » ou « par carte », la dépense s\'enregistre réglée, à sa date et pour son montant, et la caisse ou la banque baissent d\'autant. « De ta poche » : tu l\'as payée avec ton argent personnel ; elle s\'enregistre réglée, rien ne sort de la caisse ni de la banque, et l\'entreprise te la doit (la Trésorerie le dit, avec « Te rembourser… »). « Pas encore » la laisse à régler, comme une facture. Le règlement se corrige ensuite dans « Règlements ».' },
    'buy.category': { t: 'Catégorie de charge', d: 'À quoi sert cette dépense : loyer, carburant, sous-traitance, honoraires… Elle sert à savoir où part ton argent. Une liste de départ est fournie ; « + Nouvelle catégorie » en ajoute une qui restera proposée ensuite. Le rattachement comptable exact relève du plan comptable : <em>À VÉRIFIER avec ton comptable.</em>' },
    'buy.subject': { t: 'Objet', d: 'À quoi se rapporte cet achat, dans tes mots : ce qui a été acheté, et pour quel client ou quel chantier — plutôt que « matériel ». Dans six mois, c\'est ce qui te permettra de retrouver la pièce et, plus tard, de calculer ta marge sur une affaire.' },
    'buy.lines': { t: 'Lignes de l\'achat', d: 'Recopie au minimum le total hors taxes et son taux de TVA : c\'est ce qui permet de récupérer la TVA. Détaille ligne par ligne quand la facture mélange plusieurs taux, plusieurs destinations, ou des articles que tu revendras.' },
    'buy.destination': { a: 'achats', t: 'Destination de la ligne', d: 'Ce que devient ce que tu achètes. <b>Charge</b> : consommé tout de suite (fournitures, loyer, carburant). <b>Stock</b> : marchandise achetée pour être revendue — elle sortira à la vente. <b>Immobilisation</b> : matériel qui reste dans l\'entreprise plus d\'un an (ordinateur, climatiseur, véhicule) et qui s\'amortit. Ce choix décide de ce qui se passe ensuite : une ligne <b>stock</b> entre en stock à la date de l\'achat et en sort à la vente ; une ligne <b>immobilisation</b> apparaît dans Immobilisations → À immobiliser et attend que tu fixes sa durée — tant qu\'elle attend, elle n\'est déduite nulle part.' },
    'buy.deductible': { t: 'TVA déductible', d: 'Coché par défaut : la TVA que tu as payée est récupérable sur ta déclaration. Décoche pour les cas où la loi l\'interdit — voiture de tourisme, cadeaux, frais de réception. Quels cas exactement : <em>À VÉRIFIER avec ton comptable.</em>' },
    'buy.fees': { t: 'Timbre et frais', d: 'Le timbre fiscal que ton fournisseur a facturé, et les frais annexes non soumis à TVA (port, assurance). Ils s\'ajoutent au total à payer mais ne donnent droit à aucune récupération de TVA.' },
    'buy.withholding': { t: 'Retenue à la source opérée', d: 'Le pourcentage que tu retiens en payant ce prestataire, et que tu reverses toi-même au fisc. Tu lui paies le net, et tu lui dois une attestation. La retenue naît <b>au règlement</b> : elle se déclare le mois où tu paies, pas celui de la facture, et une facture pas encore payée n\'a encore rien retenu. Proposé automatiquement d\'après sa fiche fournisseur. Un taux absent de la liste se saisit avec « Autre taux… ». <em>À VÉRIFIER avec ton comptable.</em>' },
    'buy.currency': { t: 'Devise de la facture', d: 'La monnaie dans laquelle ton fournisseur a écrit sa facture. Une licence achetée en euros se saisit <strong>en euros</strong> : tu tapes ce qui est imprimé sur la pièce, sans rien convertir de tête. SkanFact convertit tout seul pour la TVA déductible, tes charges, ton stock et les écritures du comptable — et il t\'annonce le montant obtenu sous les totaux.', a: 'achats' },
    'buy.rate': { t: 'Taux de change', d: 'Combien vaut <strong>une unité</strong> de la devise de la facture en monnaie de ta comptabilité : 1 EUR = 3,4 DT, par exemple. Prends celui du jour de la facture (celui de ta banque ou de la BCT) — c\'est lui qui fera foi. <strong>Obligatoire</strong> dès que la devise diffère de la tienne : sans lui, toute ta comptabilité compterait 1 euro = 1 dinar, et rien à l\'écran ne le montrerait. Un fournisseur <strong>à l\'étranger</strong> ne facture pas de TVA tunisienne : ses lignes partent à 0 %. La TVA d\'une importation se paie à la douane et se récupère sur la quittance de la douane, une pièce à part. Au règlement, l\'écart entre le taux de la facture et celui du jour est une perte (655) ou un gain (755) de change. <em>À VÉRIFIER avec ton comptable : quel cours retenir, et comment saisir la TVA payée à la douane.</em>', a: 'achats' },
    'buy.payments': { t: 'Règlements', d: 'Ce que tu as déjà versé sur cet achat — et, sur un avoir, ce que le fournisseur t\'a rendu. Le statut (« à payer », « partiel », « payée », « retard », « remboursé » pour un avoir rendu en entier) en découle : il ne se saisit jamais à la main, exactement comme pour tes factures de vente.' },
    'buy.certificate': { t: 'Attestation remise', d: 'La retenue se prélève au moment où tu PAIES : l\'attestation porte ce que tes règlements ont retenu. Coche quand tu l\'as remise au fournisseur. Sans elle, il ne peut pas la déduire de son propre impôt : c\'est une obligation de ta part, et la source de bien des fâcheries.' },
    'stat.ca': { t: 'Vendu HT', d: 'Le chiffre d\'affaires hors taxes de la période : tes factures et tes tickets de caisse émis, avoirs déduits. Les brouillons et les factures annulées n\'y sont jamais comptés. La revente d\'un bien de l\'entreprise (un utilitaire, une machine) non plus : ce n\'est pas une vente de ton métier, ton comptable la passe à part (775). C\'est le chiffre d\'affaires que lit ton comptable. La flèche compare avec la même période de l\'an dernier : c\'est la seule comparaison qui a du sens, parce qu\'elle neutralise la saisonnalité.' },
    'stat.vat': { t: 'TVA collectée', d: 'La TVA facturée à tes clients sur la période, avoirs déduits, y compris celle de la revente d\'un bien. Ce n\'est pas ton argent : tu la reverses à l\'État, moins la TVA que tu as toi-même payée sur tes achats. Le détail par taux est dans Comptabilité. <em>À VÉRIFIER avec ton comptable.</em>' },
    'stat.chart': { t: 'Mois par mois', d: 'Chaque mois de la période en couleur, le même mois de l\'année précédente en gris derrière. Les creux qui reviennent chaque année sont ta saisonnalité : c\'est là qu\'il faut prospecter à l\'avance, pas quand le trou est déjà là.' },
    'stat.funnel': { t: 'Ce que sont devenus les devis', d: 'Ce que sont devenus les devis émis sur la période. Le taux d\'acceptation ne compte que les devis tranchés (acceptés ou refusés) : les devis encore en attente ne le font pas baisser. Beaucoup d\'expirés sans réponse veut souvent dire qu\'il manque une relance, pas que tes prix sont trop hauts.' },
    'groupe.page': { t: 'Le groupe', d: 'Tes sociétés côte à côte, avec les chiffres de leurs livres au serveur : le chiffre d\'affaires hors taxes du mois et de l\'exercice, ce que les clients doivent encore, ce qui reste à payer aux fournisseurs, la banque et la caisse. Ce qu\'une société vend et doit à une autre de tes sociétés est dit sous sa ligne, puis retiré du total : le groupe, sans compter deux fois. Deux devises ne s\'additionnent pas. Une société dont ton rôle ne montre pas les livres est nommée sans ses chiffres. Chaque nom ouvre sa société.' },
    'groupe.entre': { t: 'Entre tes sociétés', d: 'Quand l\'une de tes sociétés vend à une autre, la vente est dans les livres de la première et l\'achat dans ceux de la seconde : additionner les deux compterait deux fois la même marchandise, et la dette de l\'une envers l\'autre serait à la fois « à encaisser » et « à payer » du groupe. Ces montants sont donc retirés du total. Ce que l\'une doit à l\'autre se lit des deux côtés : si les deux livres ne disent pas le même montant, la page dit l\'écart et les pièces qui l\'expliquent (une facture absente des achats de l\'autre, un numéro inconnu, un montant différent) ; il se corrige dans la société qui a oublié ou mal recopié la pièce. Une société se reconnaît à son matricule fiscal sur la fiche du client ou du fournisseur (ou, sans matricule, à son nom exact). Ton comptable lit la même chose dans le dossier de chacune.' },
    'stat.aging': { t: 'Ce qu\'on te doit', d: 'Ce qui reste dû aujourd\'hui, rangé par ancienneté du retard — toutes périodes confondues, parce qu\'un impayé de l\'an dernier reste un impayé. Au-delà de 90 jours, les chances de récupérer baissent fortement : passe à l\'écrit et garde une trace.' },
    'stat.items': { t: 'Ce qui se vend le mieux', d: 'Tes lignes de facture regroupées par libellé, sur la période. Utilise les mêmes libellés d\'un devis à l\'autre (le catalogue est là pour ça) pour que ce classement soit juste. La remise globale d\'une facture est déduite de chaque ligne. Un acompte facturé a sa propre ligne, « Acomptes facturés (repris au solde) », le mois où il est facturé ; le mois du solde, sa déduction vient en moins de cette ligne — et la prestation, elle, compte en entier sur la facture de solde. Ainsi le classement, pris en entier, fait le chiffre d\'affaires de la période, comme sur la page Marges.' },
    'stat.clients': { t: 'Meilleurs clients', d: 'Tes plus gros clients de la période, hors taxes. Si le premier pèse plus de la moitié de ton chiffre d\'affaires, ton entreprise est fragile : sa perte, ou simplement son retard de paiement, te mettrait en difficulté.' },
    'stat.mouvement': { t: 'Nouveaux et endormis', d: '<b>Nouveaux</b> : ceux dont la toute première facture tombe dans la période. <b>Endormis</b> : ceux qui ont déjà travaillé avec toi mais dont plus rien n\'est sorti depuis longtemps — c\'est le fichier le plus rentable à rappeler, ils te connaissent déjà. Le seuil se règle dans Réglages → Règles de facturation.' },
    'stat.payeurs': { t: 'Qui paie vite, qui paie tard', d: 'Le délai moyen entre la date de facture et le dernier paiement, client par client, sur les factures soldées. Un client systématiquement au-delà de ton délai annoncé mérite un acompte à la commande plutôt qu\'une relance tous les mois.' },
    'stat.target': { t: 'Objectif de chiffre d\'affaires', d: 'Le montant hors taxes que tu veux facturer sur une année entière. Il n\'apparaît que dans la page Statistiques, jamais sur un document. Laisse la case vide si tu n\'en veux pas.' },
    'stat.encaisse': { t: 'Encaissé', d: 'L\'argent entré sur la période : les règlements de tes factures et de tes tickets de caisse datés de la période, en dinars reçus (l\'argent rendu au comptoir vient en moins). C\'est le même chiffre que la liste des encaissements. Il ne suit pas le chiffre d\'affaires au mois près : une facture de décembre payée en janvier rentre en janvier. Ce qui reste dû aujourd\'hui, toutes périodes confondues, s\'écrit dessous ; l\'onglet Clients le range par retard.' },
    'stat.marge': { t: 'Marge estimée', d: 'Ce que tes ventes de la période te laissent une fois retiré leur coût : le prix de vente moins le coût de revient de chaque prestation au catalogue. C\'est le calcul de la page Marges, sur la même période. Le signe « ≈ » dit que des prestations n\'ont pas de coût connu : leur marge est alors surestimée. La marge exacte d\'un chantier, achats et heures compris, est dans la fiche de l\'affaire.' },
    'stat.achats': { t: 'Ce que tu achètes', d: 'Tes factures d\'achat et tes dépenses de la période, hors taxes, en dinars : par fournisseur, puis par catégorie. Un avoir fournisseur vient en moins. Un acompte versé n\'y est pas : la facture qui suit le reprend en entier, le compter ferait acheter deux fois. La comparaison à l\'an dernier reste grise : acheter plus n\'est ni bien ni mal, ça dépend de ce que tu vends.' },
    'stat.achats-cat': { t: 'Par catégorie', d: 'La catégorie choisie sur chaque achat (loyer, carburant, marchandises…). « Sans catégorie » regroupe les pièces où rien n\'a été choisi : une catégorie sur chaque dépense rend ce tableau utile, et aide ton comptable.' },
    'stat.cession': { t: 'La revente d\'un bien', d: 'Quand tu revends un bien de l\'entreprise depuis sa fiche (Immobilisations), la facture est réelle et la TVA se reverse, mais ce n\'est pas une vente de ton métier : ton comptable passe son prix aux produits des cessions (775), et ce qu\'elle t\'a laissé se lit contre ce que le bien valait encore. Elle n\'entre donc ni dans « Vendu HT », ni dans les meilleurs clients, ni dans la marge. <em>À VÉRIFIER avec ton comptable.</em>' },
    'stat.canaux': { t: 'Factures et comptoir', d: 'Ton chiffre d\'affaires coupé en deux : les factures, et les tickets de la caisse (un retour au comptoir vient en moins des tickets). Le panier moyen se compte à part : celui d\'un ticket et celui d\'une facture de chantier ne se mélangent pas. La TVA collectée est celle de toutes tes ventes de la période, avoirs déduits : tu la reverses à l\'État, moins celle de tes achats. <em>À VÉRIFIER avec ton comptable.</em>' },
    'stat.refus': { t: 'Pourquoi les clients refusent', d: 'Le motif noté quand tu enregistres le refus d\'un devis (« Trop cher », « Un concurrent », « Reporté »…, ou ce que tu as écrit). Plusieurs « trop cher » ne veulent pas forcément dire qu\'il faut baisser tes prix : regarde d\'abord ta marge, puis ce que tu proposes à côté du prix.' },
    'stat.dormant': { t: 'Client endormi', d: 'Le nombre de jours de silence au-delà duquel un ancien client est signalé comme endormi dans les statistiques. 180 jours (six mois) convient à la plupart des activités ; descends-le si tes clients reviennent normalement tous les mois.' },
    'compta.vat': { t: 'TVA par taux', d: 'La base hors taxes et la TVA collectée, ventilées par taux, pour la période choisie. C\'est ce tableau que ton comptable utilise pour ta déclaration mensuelle. <em>À VÉRIFIER avec lui avant tout dépôt.</em>' },
    'compta.journal': { t: 'Journal des ventes', d: 'La liste chronologique de toutes tes factures et avoirs émis sur la période. C\'est le document de base de ta comptabilité : exporte-le en CSV pour ton comptable, avec les PDF de la période si besoin.' },
    'compta.payments': { t: 'Encaissements', d: 'Les paiements reçus pendant la période, quelle que soit la date des factures concernées. À rapprocher de ton relevé bancaire pour vérifier que rien ne manque.' },
    'compta.rs': { t: 'Attestations de retenue à la source', d: 'Ton client garde la retenue au moment où il te PAIE, et te remet alors une attestation : tant qu\'il n\'a rien payé, il n\'a rien retenu, et il n\'y a rien à réclamer. Sans l\'attestation, tu ne peux pas déduire cette somme de ton impôt : c\'est de l\'argent perdu. Réclame-la après chaque paiement, et coche quand elle arrive. À VÉRIFIER avec ton comptable.' },
    'cat.catalog': { t: 'Ton catalogue', d: 'Ce que tu vends — tes articles ou tes prestations — avec leur prix et leur TVA, prêts à insérer dans un devis, une facture ou un ticket de caisse. Les y mettre une fois t\'évite de retaper les descriptions et t\'empêche de te tromper de prix.' },
    'todo': { t: 'À faire', d: 'Tout ce que SkanFact a repéré dans tes données et qui demande une <b>décision de ta part</b> : de l\'argent à récupérer, une échéance qui approche, une pièce manquante, un chiffre qui ne colle pas. Rien n\'est saisi ici : chaque ligne est déduite de ce que tu as déjà enregistré, et disparaît d\'elle-même quand la chose est faite.<br><br>La liste est triée <b>du plus urgent au moins urgent</b>. Une ligne en rouge coûte de l\'argent ou une pénalité si tu ne fais rien ; en orange, elle peut attendre quelques jours. Seules les cinq premières sont affichées — « Voir les autres » déplie le reste.<br><br>Chaque ligne porte un bouton qui ouvre exactement les pièces concernées. Clique le titre « À faire » pour replier le panneau : il reste une ligne de résumé, et ton choix est gardé au prochain démarrage.', a: 'demarrer' },
    'ed.history': { t: 'Historique', d: 'Tout ce qui est arrivé à ce document : création, émission, envois par e-mail, relances (e-mail et téléphone), paiements reçus, avoirs. Sur un devis, les factures qui en sont tirées ; sur une facture, le devis d\'origine — chaque ligne est cliquable. Rien à saisir : c\'est reconstitué à partir de ce que tu as déjà enregistré.' },
    'rel.attente': { t: 'Relancées, en attente de réponse', d: 'Une facture relancée attend sa réponse pendant 7 jours : elle sort de « À relancer » et revient toute seule le jour indiqué. Elle reste en retard et comptée dans ton « reste à encaisser ». Tu peux la relancer quand même depuis son menu « Actions ».' },
    'rel.litige': { t: 'Contestées par le client', d: 'Les factures que le client conteste (une livraison incomplète, un prix discuté…). Elles restent dues et en retard, mais elles ne se relancent plus : on ne réclame pas ce qu\'on discute. Ce que tu as noté de ce que dit le client part avec l\'état des impayés : ton comptable en tient compte à la clôture. « Le litige est réglé » rend la facture aux relances.' },
    'rel.litigeNote': { t: 'Ce que dit le client', d: 'En une phrase : ce que le client conteste, et pourquoi. C\'est ce que ton comptable lira pour juger s\'il faut une provision à la clôture.' },
    'gar.etatComptable': { t: 'Le parc sous garantie pour ton comptable', d: 'Ce que tu as livré et qui est encore garanti à cette date, par article : combien d\'appareils, ce qu\'ils ont été vendus hors taxes et jusqu\'à quand court la plus longue garantie ; et combien d\'appareils garantis tu as vendus dans l\'année. Les réparations que tu feras gratuitement sous garantie sont une charge à venir : à la clôture, ton comptable juge s\'il faut une provision. Ni tes clients ni les numéros de série ne partent. Renvoyé pour la même date, l\'état remplace le premier.' },
    'gar.etatDate': { t: 'Au', d: 'La date de l\'état : en général le dernier jour de l\'exercice (le 31 décembre). Un appareil compte s\'il était livré ce jour-là et que sa garantie courait encore.' },
    'rel.etatComptable': { t: 'L\'état des impayés pour ton comptable', d: 'Chaque facture en retard, ce qu\'il en reste, ses relances et, si le client la conteste, ce qu\'il dit. Ton comptable lit le reste dû dans tes livres ; ce qu\'il n\'y lit pas, c\'est ce que tu sais de tes clients. À la clôture, il en a besoin pour juger s\'il faut une provision pour une facture qui risque de ne pas être payée. Il le lit, il ne change rien chez toi.' },
    'rel.snooze': { t: 'Relances reportées', d: 'Quand un client t\'annonce une date de paiement, reporte la relance : la facture descend en bas de la liste jusqu\'à cette date. Elle reste comptée dans ton « reste à encaisser » — on ne cache jamais un impayé.' },
    'rel.quotes': { t: 'Devis sans réponse', d: 'Les devis envoyés il y a plus de dix jours dont le client n\'a rien dit. Un rappel poli ne dérange personne et débloque souvent une décision qui traînait.' },
    'compta.comptable': { t: 'Envoyer au comptable', d: 'Prépare un email pour ton comptable avec le journal des ventes de la période en pièce jointe (CSV lisible dans Excel). Tu relis le message et tu envoies. À faire une fois par mois, après avoir pointé tes encaissements.' },
    'imp.coller': { t: 'Importer depuis un tableur', d: 'Copie tes lignes dans Excel, LibreOffice ou Google Sheets — avec la ligne des titres — et colle-les dans la case. Rien n\'est enregistré avant ton clic : l\'aperçu montre ce qui entre, ce qui existe déjà (on complète seulement ses cases vides, rien de rempli ne change) et chaque ligne refusée avec sa raison. Un « Annuler » reste proposé quelques secondes après l\'import.', a: 'demarrer' },
    'imp.entete': { t: 'La ligne des titres', d: 'Si la première ligne collée porte les noms des colonnes (Nom, Téléphone…), elle ne devient pas une fiche : elle sert à reconnaître les colonnes. SkanFact le devine ; décoche si ta première ligne est déjà une vraie fiche.', a: 'demarrer' },
    'imp.colonnes': { t: 'Ce que contient chaque colonne', d: 'SkanFact le déduit du titre de la colonne, ou de son contenu (un email, un matricule, un taux de TVA se reconnaissent). Change-le dans la liste au-dessus de la colonne s\'il s\'est trompé. Une colonne sur « Ignorer » n\'entre pas. Une adresse en plusieurs colonnes (rue, code postal, ville) se rassemble toute seule, et un prix TTC se convertit en HT avec la TVA de sa ligne. « Taille » et « Couleur » s\'ajoutent au nom : chaque taille est un article, avec son code et son stock.', a: 'demarrer' },
    'cl.contact': { t: 'Personne à contacter', d: 'Le nom de ton interlocuteur chez ce client, avec sa fonction si tu veux. Il apparaît sur les documents sous la raison sociale : ta facture arrive directement sur le bon bureau au lieu de traîner à l\'accueil.' },
    'cl.name': { t: 'Nom / Raison sociale', d: 'Le nom exact de ton client, tel qu\'il doit figurer sur ses factures : forme juridique comprise pour une société (« Hôtel Dar El Marsa SARL »), nom et prénom pour un particulier. Une facture émise au mauvais nom se corrige par un avoir.' },
    'cl.phone': { t: 'Téléphone', d: 'S\'imprime sous le nom du client, sur ses devis et ses factures. Deux numéros ? Sépare-les par « / ».' },
    'cl.email': { t: 'E-mail', d: 'S\'imprime sous le nom du client, sur ses devis et ses factures, et SkanFact la propose quand tu lui envoies une pièce ou son relevé. Laissée vide, elle se remplit à ton premier envoi.' },
    'cl.lang': { t: 'Langue des documents', d: '« Par défaut », ses pièces prennent la langue réglée dans tes Réglages (Modèle de facture). « English » fait ses devis et ses factures en anglais — titres, mentions et montant en lettres. Le choix se pose sur chaque NOUVELLE pièce de ce client ; ce qui est déjà émis ne change pas.', a: 'etranger' },
    'cl.currency': { t: 'Devise', d: '« Par défaut », ses pièces sont dans ta devise. Une autre devise se pose sur chaque nouvelle pièce de ce client, avec son taux de change à saisir : c\'est lui qui convertit la pièce dans ta comptabilité.', a: 'etranger' },
    'cl.address': { t: 'Adresse', d: 'S\'imprime sous le nom du client, sur ses devis, ses factures et son relevé de compte : rue et code postal. La ville et le pays ont leur case, et s\'impriment dessous. Une facture déjà émise garde l\'adresse du jour de son émission.' },
    'cl.notesSaisie': { t: 'Notes internes', d: 'Ce qu\'il faut se rappeler de ce client et qui ne s\'imprime nulle part : l\'interlocuteur à appeler, les délais réels, les conditions négociées. Tu les retrouves sur sa fiche.' },
    'client.stampExempt': { t: 'Exonéré de timbre fiscal', d: 'Coche si ce client est exonéré du timbre fiscal (exportateur total, secteur public, régime particulier…). Le timbre sera <b>décoché d\'office</b> sur ses nouvelles factures ; tu peux toujours le remettre pièce par pièce, la case du timbre reste là. Les factures <b>déjà émises</b> ne bougent pas : leur timbre est gelé à l\'émission. <b>À VÉRIFIER avec ton comptable</b> — l\'exonération dépend du régime du client et de la nature de l\'opération, pas de son secteur seul.' },
    'lc.colonnes': { t: 'Ce que disent les colonnes', d: '<b>Te doit</b> : ce qui reste à payer sur ses factures émises, moins ce qu\'il a payé en trop, comme son relevé. Les brouillons et les devis n\'y entrent pas. « En sa faveur » : c\'est toi qui lui dois. <b>Facturé HT</b> : ses factures moins ses avoirs, depuis le début, dans ta devise. <b>Documents</b> : tout ce qui porte son nom, devis compris. <b>À compléter</b> : un matricule fiscal ou un e-mail manque à sa fiche.' },
    'cl.delai': { t: 'Délai de paiement', d: 'Le nombre de jours qu\'a ce client pour payer ses factures : l\'échéance d\'une facture neuve le reprend. Vide : celui de tes réglages. 0 : à réception.' },
  'cl.code': { t: 'Code client', d: 'Ta propre référence pour ce client (« CL-0012 ») : elle se lit sous son nom et se cherche dans la liste. Facultative.' },
  'cl.city': { t: 'Ville', d: 'S\'imprime sous l\'adresse, et sert à retrouver ce client dans la liste. Déjà écrite dans l\'adresse (« 1000 Tunis »), elle ne s\'imprime qu\'une fois.' },
  'cl.country': { t: 'Pays', d: 'Pour un client à l\'étranger : il s\'imprime sous la ville, dans la langue où tu l\'écris (« Allemagne », « Germany »). Laisse vide pour un client en Tunisie.' },
    'list.sort': { t: 'Trier la liste', d: 'Les titres de colonne marqués « ⇅ » se cliquent pour trier, une deuxième fois pour inverser. Une flèche pleine montre la colonne qui commande le tri. Sur les listes de <b>devis</b> et de <b>factures</b>, le pied du tableau totalise toute la sélection, pas seulement la page affichée : combine avec les filtres pour obtenir, par exemple, le total facturé à un client sur une année.' },
    'list.page': { t: 'Pages', d: 'Les listes longues sont découpées en pages pour rester lisibles et rapides. « Lignes par page » garde ton choix d\'une fois sur l\'autre, sur cet ordinateur : 25, 50, 100, ou « Tout » pour tout afficher d\'un coup. Le compteur de gauche indique ce que tu vois et le total. Les totaux du tableau et les exports CSV portent toujours sur la sélection entière, jamais sur la seule page affichée.' },
    'cat.snippets': { t: 'Textes prédéfinis', d: 'Les paragraphes que tu réutilises : garantie, confidentialité, modalités d\'acompte. Un clic les insère dans les notes d\'un document.' },
    // 10.14.0 — les champs qui n'avaient pas de bulle, hors des formulaires du premier jour.
    'ed.pieceDepart': { t: 'Pièce de départ', d: 'La pièce dont la nouvelle reprend le client, les lignes et les montants — comme le menu « Transformer » de la pièce elle-même. La nouvelle s\'ouvre prête à relire, et garde le lien vers celle-ci.' },
    'ed.payRate': { t: 'Taux du jour', d: 'Pour une facture en devise : combien de dinars valait une unité de la devise le jour où l\'argent est arrivé — celui qu\'applique ta banque sur l\'avis de crédit. Proposé : le taux de la facture. La banque, dans la Trésorerie et chez ton comptable, reçoit le montant AU TAUX DU JOUR ; le client est soldé au taux de sa facture ; la différence est un gain (755) ou une perte (655) de change, annoncée avant d\'enregistrer. À VÉRIFIER avec ton comptable.', a: 'paiements' },
    'ed.payAmount': { t: 'Montant', d: 'Ce que le client a versé, proposé au reste dû. Un règlement partiel laisse la facture « partielle » ; plus que le reste dû est demandé avant d\'être accepté, puisque c\'est de l\'argent à lui rendre.' },
    'dep.depots': { t: 'Dépôts', d: 'Là où ta marchandise est rangée : le magasin, l\'entrepôt, le camion. Chaque entrée et chaque sortie appartient à un dépôt (celui de la réception, de la pièce ou du mouvement) ; « Transférer… » fait passer de la marchandise de l\'un à l\'autre sans changer ni la quantité totale ni son coût moyen.' },
    'dep.reception': { t: 'Dépôt de la réception', d: 'Là où la marchandise reçue entre en stock.' },
    'dep.piece': { t: 'Dépôt', d: 'Le dépôt d\'où sort la marchandise de cette pièce (où elle rentre, pour un avoir). L\'avertissement « stock insuffisant » regarde ce dépôt-là.' },
    'lp.page': { t: 'Listes de prix', d: 'Des prix à part pour certains clients : une liste vaut pour une catégorie de clients (celle de leur fiche) ou pour des clients choisis, à partir d\'une date et, si tu veux, jusqu\'à une autre. Sur leurs nouvelles lignes de devis et de factures, ses prix remplacent ceux du catalogue ; les pièces déjà faites gardent les leurs.' },
    'lp.liste': { t: 'La liste', d: 'Son nom, à qui elle s\'applique et depuis quand. Si deux listes valent pour le même client, celle qui le nomme l\'emporte sur celle de sa catégorie ; à égalité, la plus récente.' },
    'lp.aqui': { t: 'S\'applique à', d: 'Une catégorie de clients (« Revendeur ») : tous les clients dont la fiche porte cette catégorie. Ou des clients choisis un par un. Ou tout le monde : c\'est une <b>promotion</b>, avec une date de fin ; elle vaut aussi à la caisse, et un client qui a déjà un prix plus bas le garde.' },
    'lp.prix': { t: 'Les prix', d: 'Le prix de chaque article pour ces clients, en dinars. « HT | TTC » dit comment tu le tapes : hors taxe pour des revendeurs, TTC pour une promotion ; un prix tapé TTC est exactement celui que la caisse vend, sauf pour un produit que tu fabriques et qui porte la FODEC : il se vend au prix de son hors taxe, que la ligne affiche. Un article absent de la liste garde son prix du catalogue (et ses prix par quantité). « Remplir depuis un fichier… » reprend le tarif d\'un tableur : une colonne avec la référence ou le nom de l\'article, une avec son prix.' },
    'cl.categorie': { t: 'Catégorie de prix', d: 'Le groupe de prix de ce client (revendeur, chantier, particulier…). Une liste de prix peut s\'appliquer à toute une catégorie. Vide : les prix du catalogue.' },
    'cat.paliers': { t: 'Prix par quantité', d: 'Des prix dégressifs, hors taxe : « 10 : 20,500 ; 100 : 19 » veut dire 20,500 à partir de 10, et 19 à partir de 100 (sous 10, le prix unitaire). Sur un devis ou une facture, la ligne de cet article suit la quantité que tu tapes, tant que tu n\'as pas tapé son prix toi-même.' },
    'cat.price': { t: 'Prix unitaire HT', d: 'Le prix proposé quand tu ajoutes cette prestation à un devis ou une facture — hors TVA, dans la devise de ton entreprise. Il reste modifiable sur chaque pièce ; changer ce prix ici ne touche aucune pièce déjà faite.' },
    'cat.priceTtc': { t: 'Prix TTC', d: 'Le prix que le client paie, TVA comprise : celui de l\'étiquette. Tape-le ici : la caisse vend exactement ce prix, et SkanFact calcule le prix HT de tes factures. Une facture se compte hors taxe d\'abord : son total peut s\'en écarter d\'un millime par unité. Tape le prix HT, et le TTC se calcule ici. Si tu changes la TVA, le prix que tu as tapé en dernier ne bouge pas. Un produit que tu fabriques porte la FODEC sur une facture, pas sur un ticket : la fiche dit alors ses deux prix.' },
    'ed.creditOf': { t: 'Facture concernée', d: 'La facture que cet avoir corrige. Son numéro s\'imprime sur l\'avoir, et l\'avoir se déduit de ce qui reste à payer sur elle.', a: 'avoir' },
    'ed.payDate': { t: 'Date du paiement', d: 'Le jour où l\'argent est arrivé, pas celui où tu le saisis. C\'est elle qui date l\'encaissement dans la trésorerie et le journal des encaissements. Une date dans le futur est demandée avant d\'être acceptée.' },
    'rel.dateTel': { t: 'Date de l\'appel', d: 'Le jour où tu as appelé. L\'appel s\'inscrit à cette date dans l\'historique de la facture, et compte comme une relance.' },
    'buy.payDate': { t: 'Date du règlement', d: 'Le jour où tu as payé le fournisseur. Elle date la sortie d\'argent dans la trésorerie et dans le journal des règlements fournisseurs.' },
    'pay.hireDate': { t: 'Date d\'embauche', d: 'Le premier jour du contrat. Elle s\'imprime sur l\'attestation, le certificat de travail et le registre du personnel ; une embauche en cours de mois propose un premier salaire au prorata des jours.' },
    'hr.leaveEmployee': { t: 'Salarié', d: 'La personne absente. L\'absence se lira sur ses bulletins des mois qu\'elle touche.' },
    // (plateforme) 1.70.0 — « réglable dans les barèmes » : aucun barème ne règle le repos de la semaine (une phrase que rien
    // ne tient est un défaut). Le dimanche, partout : dans le compte des jours, la grille du pointage et le Cabinet.
    'hr.leaveDates': { t: 'Du… au…', d: 'Premier et dernier jour d\'absence, compris. Les dimanches ne comptent pas : c\'est la semaine de six jours, celle des 26 jours du bulletin (À VÉRIFIER si ton entreprise chôme un autre jour) ; une absence à cheval sur deux mois se répartit entre les deux bulletins.' },
    'hr.advanceEmployee': { t: 'Salarié', d: 'La personne à qui tu avances l\'argent. La retenue se proposera sur ses prochains bulletins.' },
    'hr.advanceDate': { t: 'Date de l\'avance', d: 'Le jour où l\'argent a été remis. Les retenues se proposent sur les bulletins des mois qui suivent.' },
    'hr.docDate': { t: 'Daté du', d: 'La date imprimée sur le document — en général le jour où tu le remets.' },
    'stk.adjustDate': { t: 'Date du mouvement', d: 'Le jour où la matière a été utilisée, cassée ou comptée. Elle range le mouvement dans le journal du stock et dans le mois dont il change le coût des ventes.' },
    'stk.adjustItem': { t: 'Article', d: 'L\'article dont la quantité change. Seuls les articles suivis en stock sont proposés.' },
    'stk.etatComptable': { t: 'L\'état du stock pour ton comptable', d: 'Ce que vaut ton stock à une date, article par article : la quantité, le coût moyen et la valeur, les mêmes que la page Stock. À la clôture, ton comptable en a besoin pour ton bilan (le stock, et sa variation dans le résultat). Envoyé, il le reprend dans son inventaire sans rien recopier ; il le lit, il ne change rien chez toi. Un article à zéro n\'y figure pas. Ce que tu as reçu sans facture à cette date (une réception validée dont la facture du fournisseur n\'est pas encore arrivée) part avec l\'état : ton comptable le passe en facture non parvenue, pour que ton bénéfice de l\'année compte cette marchandise.' },
    'stk.etatDate': { t: 'Au', d: 'La date de l\'état : en général le dernier jour de l\'exercice (le 31 décembre). Le stock est celui de ce jour-là, avec tout ce qui est entré et sorti jusqu\'au soir. Si tu as compté ton stock ce jour-là, enregistre d\'abord les écarts de l\'inventaire, puis envoie.' },
    'stk.countDate': { t: 'Date du comptage', d: 'Le jour où tu as compté. Les écarts enregistrés prennent cette date : fais-la correspondre au comptage réel, en général le dernier jour de l\'exercice.' },
    'ser.item': { t: 'Article', d: 'L\'article suivi par numéro de série auquel ces unités appartiennent. Seuls les articles suivis par numéro sont proposés.' },
    'ser.purchase': { t: 'Facture d\'achat', d: 'Facultatif : la facture qui a fait entrer ces unités. Elle sert à retrouver d\'où vient une unité.' },
    'ser.client': { t: 'Client', d: 'Chez qui se trouve l\'unité. Elle apparaît dans « Matériel installé » sur sa fiche.' },
    'immo.supplier': { t: 'Fournisseur', d: 'Facultatif : qui a vendu le bien. Il s\'affiche sur la fiche du bien, pour retrouver la facture d\'achat.' },
    'tre.moveDate': { t: 'Date du mouvement', d: 'Le jour où l\'argent est entré ou sorti du compte. Elle place le mouvement dans la trésorerie et dans le rapprochement du mois.' },
    'ecr.odDate': { t: 'Date de l\'écriture', d: 'Elle décide du mois où l\'écriture compte. Un mois clôturé la refuse.' },
    'ed.creditReason': { t: 'Motif de l\'avoir', d: 'Pourquoi cet avoir : erreur de facturation, remise, retour. Il s\'imprime sur l\'avoir, à la suite de la phrase qui nomme la facture corrigée, et se relit dans l\'historique de la facture. Une fois l\'avoir émis, il ne se modifie plus.', a: 'avoir' },
    'ed.depositPct': { t: 'Pourcentage du devis', d: 'La part du devis, TTC, que l\'acompte facture : 30 % d\'un devis de 10 000 DT TTC font une facture d\'acompte de 3 000 DT TTC, à laquelle s\'ajoute le timbre fiscal. La facture de solde déduira exactement ce que l\'acompte a facturé.', a: 'acompte' },
    'ed.payMethod': { t: 'Mode de paiement', d: 'Virement, chèque, espèces… Il apparaît dans l\'historique de la facture et dans le journal des encaissements. Tant que tu n\'as aucun compte dans la Trésorerie, c\'est lui qui range l\'écriture : « Espèces » en caisse, le reste en banque. Dès que tu as des comptes, c\'est le compte choisi qui décide.', a: 'paiements' },
    'ed.payReference': { t: 'Référence du paiement', d: 'Le numéro du chèque ou la référence du virement. Il apparaît dans la liste des paiements, dans la Trésorerie, dans le journal des encaissements et dans le libellé de l\'écriture envoyée au comptable. C\'est lui qui te fait retrouver ce paiement sur ton relevé.', a: 'paiements' },
    'ed.rejetDate': { t: 'Le jour où la banque a rendu le paiement', d: 'La date qui figure sur ton relevé, à la ligne du rejet (« chèque impayé », « effet impayé »). Le paiement d\'origine garde sa date : la remise et le rejet sont deux lignes du relevé, et chacune se pointe sur la sienne. La facture redevient due ce jour-là.', a: 'paiements' },
    'ed.rejetFrais': { t: 'Les frais du rejet', d: 'Ce que ta banque prélève pour te rendre un chèque ou un effet impayé (ils sont sur le relevé, à côté du rejet). Ils s\'enregistrent en frais bancaires, sur le même compte que le paiement : une charge de ton entreprise, pas une somme due par le client. Les lui refacturer est une décision commerciale (À VÉRIFIER avec ton comptable). Laisse vide s\'il n\'y en a pas.', a: 'paiements' },
    'ed.payNote': { t: 'Note', d: 'Une remarque pour toi : « remis par le gérant », « chèque à encaisser le 15 ». Elle apparaît sous la référence dans les paiements de la facture, et dans la colonne Note du journal des encaissements que reçoit ton comptable. Elle ne s\'imprime sur aucun document.', a: 'paiements' },
    'imp.lignes': { t: 'Tes lignes', d: 'Colle ici ce que tu as copié dans ton tableur, avec la ligne des titres, ou ouvre un fichier CSV avec le bouton en dessous. Les colonnes se reconnaissent toutes seules et l\'aperçu apparaît pendant que tu colles. Rien n\'est enregistré avant « Importer ».', a: 'demarrer' },
    'cat.description': { t: 'Description', d: 'Le détail de la prestation. Quand tu la choisis dans un devis ou une facture, cette description est recopiée sur la ligne et s\'imprime sous la désignation. La modifier ici ne change pas les documents déjà faits.' },
    'cat.vat': { t: 'TVA de la prestation', d: 'Le taux posé sur la ligne quand tu choisis cette prestation dans un devis ou une facture ; tu peux toujours le changer ligne par ligne. Le modifier ici ne change pas les documents déjà faits. <em>À VÉRIFIER avec ton comptable : le taux qui s\'applique à chacune de tes prestations.</em>' },
    'stk.location': { t: 'Emplacement', d: 'Où tu ranges l\'article : « Étagère A », « réserve ». Il apparaît sous le nom de l\'article dans l\'état du stock, sur la feuille d\'inventaire et dans la liste « à recommander », et part dans leurs exports. Il ne s\'imprime sur aucune pièce.' },
    'cat.tplName': { t: 'Nom du modèle', d: 'C\'est ce nom que tu choisis dans « Depuis un modèle… » de l\'éditeur. Il ne s\'imprime nulle part : donne-lui le nom qui te le fera reconnaître.' },
    'cat.tplType': { t: 'Type du modèle', d: 'Il décide où le modèle t\'est proposé : un modèle de <b>devis</b> quand tu crées un devis, un modèle de <b>facture</b> quand tu crées une facture ou un avoir.' },
    'cat.tplDiscount': { t: 'Remise du modèle', d: 'Quand tu appliques le modèle, cette remise est posée sur le document et remplace celle qu\'il avait. C\'est un pourcentage retiré du total HT, avant la TVA, qui s\'affiche en clair sur le document.' },
    'cat.tplSubject': { t: 'Objet du modèle', d: 'Repris comme objet du document quand tu appliques le modèle — seulement si le document n\'a pas encore d\'objet. Il s\'affiche aussi sous le nom du modèle dans la liste, pour le reconnaître.' },
    'cat.tplNotes': { t: 'Notes du modèle', d: 'Reprises dans les notes du document quand tu appliques le modèle — seulement si le document n\'en a pas encore. Elles s\'impriment alors sur le document.' },
    'cat.snipName': { t: 'Nom du texte', d: 'C\'est ce nom que tu choisis dans « Insérer un texte prédéfini… » de l\'éditeur. Il ne s\'imprime pas : seul le texte part sur le document.' },
    'cat.snipText': { t: 'Texte', d: 'Il s\'ajoute à la fin des notes du document au moment où tu l\'insères, et s\'imprime avec elles. Le modifier ici ne change pas les documents où tu l\'as déjà inséré.' },
    'mail.to': { t: 'Destinataire', d: 'Pré-rempli avec l\'email de la fiche du client. Si sa fiche n\'en avait pas, l\'adresse que tu tapes y est enregistrée pour les envois suivants. L\'envoi est noté, avec cette adresse, dans l\'historique de la pièce.' },
    'mail.relanceModele': { t: 'Modèle de la relance', d: 'Trois niveaux : le rappel courtois, la relance, puis la dernière relance, plus ferme. Changer de modèle remplace le message par celui de ce niveau (Réglages → E-mails). Tu peux encore le retoucher avant de l\'envoyer.' },
    'mail.objet': { t: 'Objet du mail', d: 'Proposé par le modèle de ce message (Réglages → E-mails). Ce que tu changes ici ne vaut que pour cet envoi : le modèle ne bouge pas. Le message s\'ouvre ensuite dans ta messagerie, où tu le relis avant de l\'envoyer.' },
    'mail.lien': { t: 'Le lien de la pièce', d: 'Un navigateur ne joint pas de fichier : à la place, le message porte le lien de cette facture ou de cet avoir, avant la formule de politesse. Ton client l\'ouvre sans rien installer : il voit la pièce telle que tu l\'imprimes et ce qu\'il en doit, et il la règle en ligne si tu as branché le paiement en ligne (Réglages → Paiement en ligne). Le lien se crée quand tu ouvres le message ; il se retrouve, et se retire, dans « Plus » → « Lien pour le client… ».' },
    'wa.envoi': { t: 'Envoyer par WhatsApp', d: 'Ouvre WhatsApp sur la conversation du client, le message déjà écrit (le même modèle que l\'email, Réglages → E-mails). Un lien WhatsApp ne porte pas de fichier : pour une facture ou un avoir émis, le message porte le lien de la pièce ; ton client l\'ouvre, la voit telle que tu l\'imprimes, et la règle en ligne si tu as branché le paiement en ligne. L\'envoi fait passer la pièce en « envoyée » et se note dans son historique, « par WhatsApp ».' },
    'wa.numero': { t: 'Numéro WhatsApp', d: 'Pré-rempli avec le téléphone de la fiche du client. Huit chiffres pour un numéro tunisien (l\'indicatif 216 est ajouté), ou l\'indicatif du pays devant pour un numéro étranger (+33…). S\'il manquait sur la fiche, celui que tu tapes y est gardé. Un numéro fixe (qui commence par 7) n\'a en général pas WhatsApp.' },
    'wa.message': { t: 'Message', d: 'Le texte du modèle d\'email de cette pièce (Réglages → E-mails), sans l\'objet. Adapte-le si besoin : ça ne vaut que pour cet envoi. Il arrive dans WhatsApp déjà écrit ; c\'est toi qui appuies sur « Envoyer ».' },
    'mail.message': { t: 'Message', d: 'Le texte du mail, déjà rempli par le modèle (Réglages → E-mails). Adapte-le si besoin : ça ne vaut que pour cet envoi, et SkanFact ne garde pas ce texte. Il s\'ouvre dans ta messagerie, qui l\'envoie une fois que tu l\'as relu.' },
    'rel.niveauTel': { t: 'Niveau de la relance', d: 'Proposé d\'après le retard : rappel, relance ou dernière relance. Il sert de trace — colonne « Dernière relance » et historique de la facture. Le niveau de la relance suivante se calcule toujours sur les jours de retard, pas sur celui-ci.' },
    'rel.noteTel': { t: 'Ce qui a été dit', d: 'La réponse du client : une promesse, une date, un désaccord. Elle s\'affiche sous la dernière relance dans les Relances et dans l\'historique de la facture, pour que tu la retrouves avant de rappeler. Le client ne la voit jamais.' },
    'buy.payRate': { t: 'Taux du jour', d: 'Pour une pièce en devise : combien de dinars valait une unité de la devise le jour du règlement — celui qu\'applique ta banque sur l\'avis de débit. Proposé : le taux de la pièce. La banque sort le montant AU TAUX DU JOUR ; le fournisseur est soldé au taux de sa pièce ; payer plus de dinars qu\'elle n\'en porte est une perte de change (655), en payer moins un gain (755). À VÉRIFIER avec ton comptable.' },
    'buy.payAmount': { t: 'Montant réglé', d: 'Ce que tu as versé, dans la devise de la pièce. Proposé : ce qui reste à régler. Un montant plus petit est un règlement partiel ; l\'achat reste dû de la différence. Sur un avoir, c\'est ce que le fournisseur te rend. Il passe dans ta Trésorerie et dans les écritures.' },
    'buy.payReference': { t: 'Référence du règlement', d: 'Le numéro du chèque ou la référence du virement. Il s\'affiche avec le règlement, dans le rapprochement de la Trésorerie et dans le journal des règlements envoyé au comptable : c\'est lui qui fait retrouver la ligne sur ton relevé.' },
    'buy.payNote': { t: 'Note', d: 'Un mot pour toi : « réglé en deux fois », « chèque remis en main propre ». Il s\'affiche sous le règlement et part avec lui dans le journal des règlements du comptable. Il ne change aucun chiffre.' },
    'mg.projectNotes': { t: 'Notes sur l\'affaire', d: 'Ce que tu veux garder en tête sur ce chantier : un accord, un contact, une contrainte. Elles s\'affichent en bas de la fiche de l\'affaire, et nulle part ailleurs : rien ne s\'imprime, rien ne part chez le client ni chez le comptable.' },
    'pay.name': { t: 'Nom et prénom', d: 'Tel qu\'il figure sur sa carte d\'identité. Il s\'imprime sur chaque bulletin et sur les documents du personnel (attestation, certificat, solde de tout compte), et figure dans le registre du personnel et les déclarations CNSS et d\'employeur.' },
    // (plateforme) 1.72.0
    'pay.gender': { t: 'Civilité', d: '« Madame » ou « Monsieur » : elle précède son nom sur l\'attestation, le certificat de travail et le solde de tout compte, et en fait l\'accord (« employée », « l\'intéressée »). Non précisée, ces documents parlent au masculin, sans « Madame » ni « Monsieur ».' },
    'pay.cin': { t: 'CIN', d: 'Le numéro de sa carte d\'identité nationale. Il s\'imprime sur ses bulletins et sur les documents du personnel, et figure dans le registre du personnel et la déclaration annuelle d\'employeur. Laissé vide, il n\'apparaît simplement nulle part.' },
    'pay.position': { t: 'Poste', d: 'Son métier : « Technicien », « Menuisier ». Il s\'imprime sur ses bulletins, sur l\'attestation et le certificat de travail, et dans le registre du personnel. Sur un certificat, c\'est tout ce qui est dit de son emploi : écris-le comme sur le contrat.' },
    'pay.method': { t: 'Mode de paiement', d: 'Comment tu lui verses son salaire d\'habitude. C\'est le mode proposé sur chacun de ses nouveaux bulletins, où tu peux encore le changer ; le bulletin l\'imprime sous la date de paiement. Le changer ici ne réécrit aucun bulletin déjà établi.' },
    'pay.iban': { t: 'RIB / IBAN du salarié', d: 'Le compte sur lequel tu vires son salaire. Il ne s\'imprime pas sur le bulletin ; il s\'imprime sur l\'ordre de virement du mois (Paie › Bulletins › « Payer les salaires… »). Sa clé se contrôle à la saisie : 20 chiffres pour un RIB, TN59 et ces 20 chiffres pour un IBAN. SkanFact ne fait aucun virement à ta place.' },
    'pay.payerMois': { t: 'Payer les salaires du mois', d: 'Les bulletins du mois qui ne sont pas encore payés. <b>Marquer payés</b> pose le jour et le compte du paiement sur chaque bulletin coché : l\'argent sort de la trésorerie, une seule fois. <b>L\'ordre de virement</b> est la lettre à remettre à ta banque : une ligne par salarié payé par virement (son RIB, son net), le total en chiffres et en lettres. Un salarié payé en espèces ou sans RIB valable n\'y figure pas, et la fenêtre le dit avant. <em>À VÉRIFIER avec ta banque : certaines demandent leur propre formulaire, ou un fichier.</em>' },
    'pay.empNotes': { t: 'Notes', d: 'Ce que tu veux te rappeler sur ce salarié. Visible seulement sur sa fiche : rien ne s\'imprime, ni sur le bulletin ni sur un document du personnel, et rien ne part chez le comptable.' },
    'pay.account': { t: 'Compte de paiement', d: 'Le compte de trésorerie d\'où part le net quand le bulletin est marqué payé ; « Compte par défaut » prend celui qui l\'est dans la Trésorerie. C\'est lui qui décide si le paiement s\'écrit en banque ou en caisse.' },
    'pay.slipMethod': { t: 'Mode de paiement du bulletin', d: 'Comment tu as versé le net : virement, chèque, espèces… Il s\'imprime sur le bulletin, sous « Payé le ». Tant que tu n\'as aucun compte de trésorerie, « Espèces » range le paiement en caisse dans les écritures, le reste en banque.' },
    'hr.leaveNote': { t: 'Motif', d: 'Pour toi : un certificat médical, un congé convenu. Il s\'affiche dans la liste des absences et sur la fiche du salarié, et ne s\'imprime sur aucun bulletin. Il ne change rien au calcul : ce sont la nature et l\'effet sur le salaire qui comptent.' },
    // (plateforme) 1.71.0 — « le versement n'apparaît ni dans ta Trésorerie ni dans les écritures » : faux depuis la 10.14.0,
    // qui l'y fait sortir le jour même (et l'aide du mode le disait déjà). Une phrase que rien ne tient est un défaut.
    'hr.advanceAmount': { t: 'Montant avancé', d: 'La somme que tu prêtes au salarié. La retenue mensuelle la rembourse, bulletin après bulletin, jusqu\'à ce qu\'il ne reste rien. Le versement se lit le jour même : il sort de ta Trésorerie (le compte choisi), et l\'écriture du comptable le pose au débit du compte du personnel ; les retenues des bulletins le soldent ensuite.' },
    'hr.advanceMethod': { t: 'Mode', d: 'Comment tu as versé l\'avance. Avec le compte, il dit d\'où l\'argent est sorti : la Trésorerie voit partir le montant ce jour-là, et l\'écriture du comptable débite le compte du personnel (425) au crédit de ce compte. Les retenues des bulletins suivants le remboursent, mois après mois.' },
    'hr.advanceNote': { t: 'Note', d: 'Pour toi : pourquoi cette avance, et ce qui a été convenu. Elle s\'affiche dans la liste des avances. Elle ne s\'imprime pas sur le bulletin, où la retenue s\'appelle seulement « Remboursement d\'avance ».' },
    'stk.adjustCost': { t: 'Coût unitaire', d: 'Laisse vide : le mouvement se valorise au coût moyen du moment, c\'est le cas normal. Un coût saisi remplace ce coût moyen pour ce seul mouvement — une entrée le recalcule, une sortie part à ce prix dans le coût des sorties.' },
    'stk.adjustRef': { t: 'Référence', d: 'Un numéro qui permet de retrouver le mouvement : bon de sortie, numéro de chantier, constat de casse. Il s\'affiche dans la colonne Référence des mouvements et dans leur export. Il n\'entre dans aucun calcul.' },
    'stk.adjustNote': { t: 'Note', d: 'Ce qui s\'est passé, en une phrase : « 10 planches pour la porte Ben Salah ». Elle s\'affiche sous la nature du mouvement, dans les mouvements et sur la fiche de l\'article, et part dans leur export. Elle ne s\'imprime sur aucune pièce.' },
    'ser.intake': { t: 'Numéros à enregistrer', d: 'Un numéro par ligne ; tu peux coller une liste. Les lignes vides sont ignorées, comme un numéro déjà connu pour cet article. Chaque numéro devient une unité « En stock », avec la garantie de l\'article.' },
    'ser.number': { t: 'Numéro de série', d: 'Le numéro inscrit sur l\'appareil, tel que sur son étiquette. Il sert à retrouver l\'unité : recherche, parc installé du client, export. Il ne s\'imprime pas sur tes factures, et il ne peut pas être vide.' },
    'ser.notes': { t: 'Notes', d: 'Pour toi : une panne, un échange sous garantie, l\'endroit où l\'appareil est installé. Elles ne s\'affichent que dans cette fenêtre : rien ne s\'imprime, et elles n\'entrent dans aucune écriture.' },
    'immo.label': { t: 'Désignation', d: 'Le nom du bien, tel que tu l\'appelles : « Scie à format », « Camionnette Partner ». Il nomme sa ligne dans le tableau des amortissements et son export, et le libellé des écritures de dotation et de sortie que reçoit ton comptable.' },
    'immo.notes': { t: 'Notes', d: 'Pour toi : l\'emplacement du bien, son numéro de série, la fin de sa garantie. Elles s\'affichent sur la fiche du bien et nulle part ailleurs : ni dans le tableau exporté, ni dans les écritures.' },
    'immo.disposalReason': { t: 'Motif de la sortie', d: 'Revendu, mis au rebut, volé, repris par le fournisseur… Il s\'affiche dans l\'onglet « Sorties et cessions » et en tête de la fiche du bien. Il n\'entre dans aucune écriture : c\'est le prix de cession qui fait la plus- ou moins-value.' },
    'tre.name': { t: 'Nom du compte', d: 'Le nom qui désigne ce compte partout : la liste des comptes, le choix du compte d\'un paiement, le journal de trésorerie envoyé au comptable. Mets la banque et la nature : « Attijari — compte courant ».' },
    'tre.bank': { t: 'Banque', d: 'La banque qui tient ce compte, affichée sous son nom dans la liste des comptes. Elle ne s\'imprime pas sur tes factures : c\'est la banque de ta fiche société qui y figure.' },
    'tre.notes': { t: 'Notes', d: 'Pour toi : découvert autorisé, conseiller, conditions. Elles ne s\'affichent que dans cette fenêtre : rien ne s\'imprime, et elles n\'entrent dans aucune écriture.' },
    'tre.moveAmount': { t: 'Montant', d: 'Toujours positif : c\'est la nature choisie qui dit si l\'argent entre ou sort. Il fait bouger le solde du compte, et devient une écriture comptable (banque ou caisse contre la contrepartie), celle que ton cabinet lit dans ton dossier.' },
    'tre.moveAccount': { t: 'Compte', d: 'Le compte d\'où sort cet argent, ou sur lequel il arrive : c\'est son solde qui bouge. C\'est aussi son type (banque ou caisse) qui range l\'écriture au journal de banque ou de caisse. Pour un virement entre tes comptes, c\'est celui d\'où l\'argent PART.' },
    'tre.moveVers': { t: 'Vers le compte', d: 'Le compte qui reçoit l\'argent d\'un virement entre tes comptes : ta caisse quand tu retires des espèces à la banque, ta banque quand tu y déposes la recette de la caisse. Les deux soldes bougent du même montant, en sens contraire, et chaque côté se pointe sur SON relevé dans l\'onglet Rapprochement. Pour ton comptable, l\'écriture est le compte qui reçoit au débit, celui qui paie au crédit — À VÉRIFIER : certains cabinets passent par un compte de virements internes (58).', a: 'tresorerie' },
    'tre.moveLabel': { t: 'Libellé', d: 'Ce qui s\'est passé, en quelques mots : « Loyer d\'octobre », « Apport de l\'associé ». C\'est le libellé de la ligne dans ta trésorerie et celui de l\'écriture que reçoit ton comptable. Vide, c\'est la nature du mouvement qui le remplace.' },
    'tre.moveInterets': { t: 'Dont intérêts', d: 'La part de l\'échéance qui paie les <b>intérêts</b> du prêt, telle que ton tableau d\'amortissement ou ton relevé la donne. Elle est une charge de ton entreprise (compte 651) ; le reste — le capital — diminue ta dette envers la banque (compte 16). Le montant de l\'échéance, lui, reste ce qui sort de ton compte. Vide, toute l\'échéance diminue la dette. À VÉRIFIER avec ton comptable.' },
    'tre.moveRef': { t: 'Référence', d: 'Le numéro du chèque ou la référence du virement, tels que sur ton relevé. Il t\'aide à pointer au rapprochement, et c\'est le numéro de pièce de l\'écriture envoyée à ton comptable.' },
    'tre.moveJustif': { t: 'Justificatifs du mouvement', d: 'La preuve d\'un mouvement qui n\'a pas de facture : la quittance du loyer, l\'avis d\'imposition, le relevé qui montre des frais bancaires, le reçu d\'un apport. Le fichier est <b>copié</b> à côté de tes données (l\'original ne bouge pas), il reste attaché à l\'écriture qu\'il prouve, et la ligne des Mouvements porte un 📎. Son nom se cherche : tape-le dans Ctrl K.' },
    'tre.moveMethod': { t: 'Mode de paiement', d: 'Virement, chèque, espèces… Il s\'affiche dans la colonne Mode des mouvements. Ce n\'est pas lui qui choisit entre banque et caisse : c\'est le compte choisi au-dessus.' },
    'compta.comptableEmail': { t: 'E-mail du comptable', d: 'L\'adresse que ta messagerie mettra en destinataire. Avec « Retenir cette adresse », elle est gardée dans ta fiche société : les écritures et la déclaration CNSS la proposeront aussi.', a: 'cabinet' },
    'ecr.odPiece': { t: 'Pièce', d: 'Le numéro de l\'opération (OD-2026-001…). Il est pris à l\'enregistrement, pour ne jamais trouer la suite. Il repère l\'opération dans les écritures, le grand livre et le fichier de ton comptable. Une fois l\'opération enregistrée, tu peux le corriger ici.' },
    'ecr.odLibelle': { t: 'Libellé', d: 'Ce que l\'opération représente, en quelques mots. Il est obligatoire. Il devient le libellé de chaque ligne que tu laisses sans libellé, dans les écritures, le grand livre et le fichier de ton comptable.' },
    'clot.jusqua': { t: 'Dernier mois à clôturer', d: 'Tous les mois jusqu\'à celui-ci inclus se clôturent d\'un coup : plus aucune pièce datée de ces mois ne pourra être créée, modifiée ou supprimée. Seuls les mois terminés sont proposés. Tu pourras rouvrir plus tard, avec un motif.' },
    'clot.motif': { t: 'Motif de la réouverture', d: 'Pourquoi tu rouvres : une pièce retrouvée, une erreur de montant. Il est obligatoire, et s\'inscrit dans le journal des clôtures avec la date et le poste. Il ne part pas tout seul chez ton comptable : préviens-le toi-même.' },
    'mail.modeleObjet': { t: 'Objet du modèle', d: 'L\'objet proposé chaque fois que SkanFact prépare ce message. Les mots entre accolades ({numero}, {client}, {montant}…) sont remplacés au moment de l\'envoi. Il vaut pour tous les envois suivants, et tu pourras encore le retoucher avant chacun.' },
    'mail.modeleMessage': { t: 'Texte du modèle', d: 'Le texte proposé chaque fois que SkanFact prépare ce message. Les mots entre accolades sont remplacés au moment de l\'envoi. Il vaut pour tous les envois suivants, et tu pourras encore le retoucher avant chacun.' },
    'support.sujet': { t: 'Le sujet', d: 'Ta demande en quelques mots : c\'est ce que l\'équipe lit en premier, et ce qui la nomme dans « Tes demandes au support ». Trois à cent quarante signes, sans < ni >.', a: 'support' },
    'support.texte': { t: 'Ce qui se passe', d: 'Ce que tu faisais, où tu as cliqué, ce que tu attendais, ce qui s\'est passé à la place. Il part à l\'équipe SkanFact avec la version de l\'application et le nom de la page où tu étais, rien de ton dossier. La réponse revient ici, dans « Tes demandes au support ».', a: 'support' },
    'support.ideeQuoi': { t: 'Ce que tu aimerais faire', d: 'Le besoin en une phrase, même s\'il te paraît petit. Il part à l\'équipe SkanFact avec la version de l\'application et le nom de la page où tu étais, rien de ton dossier ; sa réponse revient ici.', a: 'support' },
    'support.ideeAujourdhui': { t: 'Comment tu fais aujourd\'hui', d: 'Ton détour actuel : les gestes répétés, le temps que ça prend. Facultatif, mais c\'est lui qui dit le vrai problème. Il part avec ton idée.', a: 'support' },
  };

  // ---------- articles de la rubrique Aide ----------
  // { id, title, sub, body: HTML }
  const ARTICLES = [
    {
      id: 'demarrer', title: 'Démarrer : tes premiers pas', sub: 'La porte du premier jour, puis chaque étape du panneau d\'accueil',
      body: `
<p>SkanFact est <b>en ligne</b> : tes documents, tes clients et tes chiffres vivent sur le serveur de SkanFact, hébergé en France (conforme au RGPD), et tu les retrouves depuis n'importe quel ordinateur ou téléphone en te connectant. Les voient ton équipe — les personnes que tu invites —, ton comptable si tu lui confies ton dossier, et l'équipe SkanFact seulement si tu lui ouvres l'accès pour une demande. Les sauvegardes se font toutes seules, chaque nuit : tu n'as rien à faire pour ne rien perdre.</p>
<p>Au tout premier démarrage, SkanFact t'ouvre une porte à deux battants : <b>découvrir avec un exemple</b> — une entreprise de cinq ans, toute remplie, dont il te fait faire le tour — ou <b>commencer avec ton entreprise</b>. Dans les deux cas, quelques questions la préparent : ton entreprise, ton métier et ce dont tu as besoin — après la découverte, si c'est le battant que tu as choisi. Le reste a ses valeurs d'usage (timbre fiscal de 1 dinar, trente jours de validité et de paiement, pas de retenue à la source) et se règle dans <b>Réglages → Règles de facturation</b>.</p>
<p>Ces questions <b>se rejouent</b>, préremplies avec tes réponses actuelles : le bouton « Revoir l'assistant de démarrage… » est en tête de <b>Réglages → Entreprise</b>, et la recherche (<kbd>⌘</kbd> <kbd>K</kbd>) le trouve en tapant « assistant ». Les rejouer ne touche aucune de tes pièces.</p>
<p>L'accueil affiche ensuite un panneau <b>« Tes premiers pas »</b> tant que l'essentiel n'est pas fait. Chaque ligne y porte son bouton et sa visite guidée (<b>« Me guider »</b>), et son état est <b>déduit de tes données</b> — rien à cocher soi-même. Trois étapes sont marquées <b>facultatif</b> : la découverte, ta facture à ton image et ton comptable. Elles attendent sans jamais passer devant les autres. Voici chaque étape, dans l'ordre du panneau, avec ce qu'il faut savoir.</p>
<h3>Découvrir SkanFact avec l'exemple (facultatif)</h3>
<p>Le grand tour, sur cinq ans d'activité fictive : chaque page remplie, chaque bouton expliqué. Clique partout, casse tout, ça n'a aucune importance : <b>tes données sont mises de côté avant</b> — une sauvegarde est prise —, et un bandeau lilas reste affiché sur chaque page tant que l'exemple est chargé. Ce bandeau porte <b>Quitter l'exemple</b>, qui te rend exactement ce que tu avais. N'utilise pas « Tout effacer » pour ça : ce bouton-là efface pour de bon, il ne restaure rien. La découverte se relance à tout moment depuis <b>« Me guider »</b>, en bas du menu.</p>
<h3>Compléter ta fiche société</h3>
<p><b>Réglages → Entreprise</b>, au minimum : raison sociale, matricule fiscal, adresse, téléphone, email. Ces informations s'impriment en haut de chaque document — une facture sans matricule fiscal n'est pas conforme. Ajoute ton <b>RIB</b> dans le même écran, bloc <b>Coordonnées bancaires</b> : c'est ce que ton client copiera pour te virer l'argent, relis-le caractère par caractère. Et vérifie tes délais dans <b>Réglages → Règles de facturation</b> : validité des devis et délai de paiement (30 jours est l'usage pour les deux) calculent les dates imprimées.</p>
<h3>Ta facture à ton image (facultatif)</h3>
<p>Ton logo en haut, ton cachet ou ta signature dans la case du bas, et une couleur d'accent pour le numéro et « Net à payer ». La fenêtre <b>« Ta facture à ton image »</b> te montre chaque choix <b>tout de suite, sur ta prochaine facture</b> — son vrai numéro, tes prestations, ton premier client —, sans ouvrir de devis ni rien enregistrer avant ton clic. Les pastilles proposées se lisent toutes sur une page blanche ; une couleur trop claire, SkanFact te le dit avant que tu l'enregistres, parce que c'est ton client qui devrait la lire. Sans logo, ta raison sociale s'écrit à sa place : c'est propre aussi. La même fenêtre s'ouvre depuis <b>Réglages → Modèle de facture</b>.</p>
<h3>Enregistrer ton premier client</h3>
<p>Tu n'es pas obligé de commencer par là : le sélecteur de client, dans le devis, porte un bouton <b>« + Nouveau client »</b>. Le matricule fiscal du client est utile dès qu'il s'agit d'une entreprise ; une retenue à la source propre à ce client se règle sur sa fiche, une fois pour toutes.</p>
<p>Ta liste est déjà dans un tableur, ou dans ton ancien logiciel ? <b>Clients → Importer…</b> : copie tes lignes — avec celle des titres — et colle-les. SkanFact reconnaît les colonnes à leur titre (Nom, Matricule, Téléphone, Email, Adresse…), te montre ce qui entre <b>avant</b> d'écrire quoi que ce soit, ne double jamais un client qui existe déjà — il complète seulement ses cases vides — et nomme chaque ligne qu'il refuse. Un fichier CSV s'ouvre aussi, et « Annuler » défait l'import pendant quelques secondes.</p>
<h3>Remplir ton catalogue</h3>
<p>Le catalogue sert à insérer une prestation dans un devis <b>en un clic</b>, sans retaper le libellé, le prix ni le taux de TVA. Si tu as choisi ton métier au démarrage, SkanFact t'en a déjà proposé quelques-unes : ce sont des exemples, ajuste les prix — l'étape devient alors « Ajuster les prix de ton catalogue » jusqu'à ce que l'une d'elles soit la tienne.</p>
<p>Tes prix sont dans un tableur ? <b>Catalogue → Importer…</b>, de la même façon : la désignation, le prix HT — ou TTC, converti en HT avec la TVA de sa ligne —, la TVA, l'unité, et même un stock de départ. Une prestation d'exemple que ta liste reprend prend tes prix ; celles que ta liste ignore peuvent partir du même geste, si aucune pièce ne s'en sert.</p>
<h3>Faire ton premier devis</h3>
<p>Un devis annonce un prix avant de travailler. Il prend son numéro dès le premier enregistrement, et reste modifiable. Voir <a href="#/aide/devis">Le devis : proposer un prix</a>.</p>
<h3>Tes données à l'abri</h3>
<p>Rien à faire : elles sont sur le serveur de SkanFact, copiées chaque nuit, et l'étape se coche d'elle-même. Ce que tu peux faire en plus, quand tu veux : télécharger une copie complète de tes données, dans <b>Réglages → Sauvegardes → Toutes tes données</b>. Voir <a href="#/aide/donnees">Tes données : où elles sont, et comment les reprendre</a>.</p>
<h3>L'envoyer à ton client</h3>
<p>Le bouton <b>E-mail</b> prépare le message avec le lien de la pièce, et fait passer le devis en « envoyé ». Si tu l'envoies autrement — WhatsApp, impression, main propre — l'application te demande après l'export si elle doit le marquer envoyé : réponds oui, sinon elle ne le relancera jamais et ne le comptera pas dans tes statistiques.</p>
<p><b>Par WhatsApp</b> : « Plus ▾ → Envoyer par WhatsApp… » (ou le menu « Actions » d'une ligne de la liste) ouvre la conversation du client avec le message déjà écrit — le même texte que l'email, réglé une fois dans Réglages → E-mails. Un lien WhatsApp ne peut pas joindre de fichier : le PDF s'affiche dans son dossier, glisse-le dans la conversation. Le devis passe en « envoyé », et l'historique dit « par WhatsApp ». Une relance part de la même façon, depuis la page Relances.</p>
<h3>Transformer un devis accepté en facture</h3>
<p>Quand le client dit oui, passe le devis en « accepté » : le bouton <b>Facturer ce devis</b> devient le bouton vert de l'écran, et il existe aussi sur chaque ligne de la liste. La facture reprend tout, sans ressaisie. Voir <a href="#/aide/facture">La facture : réclamer ton argent</a>.</p>
<h3>Confier ton dossier à ton comptable (facultatif)</h3>
<p><b>Comptabilité → Cabinet</b> : tape le <b>code de son cabinet</b> (il le lit dans SkanFact Cabinet), coche ce que tu lui confies, puis « Confier mon dossier ». Une fois qu'il a accepté, il tient tes livres <b>ici même</b> : il lit tes écritures à jour et valide tes mois. Rien ne lui est envoyé — il n'y a ni paquet ni fichier —, et ses questions te reviennent dans le même onglet, en face de la pièce qu'elles concernent. Voir <a href="#/aide/cabinet">Confier ta comptabilité à ton comptable</a>.</p>
<h3>Et si tu veux revoir les questions du départ</h3>
<p>L'assistant se rejoue à tout moment : <b>Réglages → Aide → Revoir l'assistant de démarrage…</b>. Tes réponses actuelles y sont déjà inscrites, et aucune de tes pièces n'est touchée.</p>`
    },
    {
      id: 'devis', title: 'Le devis : proposer un prix', sub: 'Comment il se prépare, s\'envoie et se transforme',
      body: `
<p class="small muted">Le <b>Catalogue</b> a trois onglets : <b>Prestations</b> (ce que tu vends, avec son prix), <b>Modèles de documents</b> (un devis type qu'on réutilise), <b>Textes prédéfinis</b> (les paragraphes qu'on recopie sans arrêt).</p>
<p>Un devis est une <b>proposition de prix</b>. Il n'engage rien tant que le client ne l'a pas accepté, mais une fois accepté, il t'engage sur le prix et le contenu. Écris-le avec soin.</p>
<h3>Ce qui fait un bon devis</h3>
<ul>
  <li><b>Un objet clair</b> : « Fourniture et pose de six portes intérieures », pas « Prestation ».</li>
  <li><b>Des descriptions</b> sous chaque ligne. Le client compare des offres : celui qui explique ce qu'il fait gagne souvent, même un peu plus cher.</li>
  <li><b>Une date de validité</b>. Elle protège ton prix et pousse à la décision.</li>
  <li><b>Des conditions</b> : ce qui est inclus, ce qui ne l'est pas, le délai d'intervention. Toute ambiguïté se paiera plus tard.</li>
</ul>
<h3>Le cycle de vie</h3>
<p>Un devis est d'abord un <b>brouillon</b>. Quand tu l'envoies (bouton « Envoyer par e-mail »), il passe <b>envoyé</b>. Ensuite il devient <b>accepté</b> ou <b>refusé</b>. Marque toujours les refus : c'est ce qui rend ton taux de conversion honnête, et ce chiffre te dit si tes prix sont justes.</p>
<h3>Quand le client dit oui</h3>
<p>Trois chemins, selon le chantier :</p>
<ul>
  <li><b>Convertir en facture</b> : le plus simple, pour une prestation courte.</li>
  <li><b>Facture d'acompte</b> puis <b>facture de solde</b> : pour un projet long ou coûteux. Tu encaisses une partie avant de commencer.</li>
  <li><b>Rendre récurrent</b> : si la prestation revient chaque mois.</li>
</ul>
<p>Demande le devis signé avec la mention « Bon pour accord ». En cas de désaccord, c'est la seule pièce qui compte.</p>`
    },
    {
      id: 'facture', title: 'La facture et la règle de la numérotation', sub: 'Pourquoi une facture émise ne se modifie plus',
      body: `
<p>La facture est un <b>document comptable</b>. Une fois émise, elle existe aux yeux de l'administration, même si tu la regrettes. D'où la règle que SkanFact applique strictement.</p>
<h3>Brouillon puis émission</h3>
<p>Tant que ta facture est un <b>brouillon</b>, elle n'a pas de numéro et tu peux tout changer, ou la supprimer. Au clic sur <b>Émettre</b>, elle reçoit son numéro définitif (FAC-2026-001, FAC-2026-002…) et se verrouille.</p>
<p>C'est pour ça que le numéro n'est pas donné plus tôt : si les brouillons étaient numérotés, en supprimer un créerait un trou dans la série. Or une numérotation <b>continue, sans trou et dans l'ordre des dates</b> est exactement ce qu'un contrôleur vérifie.</p>
<h3>Tu facturais déjà avant SkanFact ?</h3>
<p>Si tu as émis des factures cette année dans un autre logiciel ou sur un carnet, ta série ne doit pas repartir à 001 : deux factures FAC-2026-001 la même année, c'est un doublon. À ta toute première émission, la fenêtre de confirmation propose <b>« Je facturais déjà : continuer ma numérotation… »</b> : tu tapes le numéro de ta dernière facture (47 pour FAC-2026-047), et la prochaine portera 048. Le même réglage vit dans <b>Réglages → Règles de facturation → Numérotation</b>, pour les factures, les avoirs et les devis.</p>
<p>Dès qu'une facture de l'année a reçu son numéro ici, la suite ne se règle plus : SkanFact la tient, c'est ce qui la garde sans trou. <em>À VÉRIFIER avec ton comptable : la façon de reprendre une numérotation commencée ailleurs.</em></p>
<h3>Je me suis trompé, que faire ?</h3>
<ul>
  <li><b>Tu n'as encore rien envoyé</b> et aucun paiement n'est enregistré : menu « Plus ▾ » → « Modifier malgré l'émission ». À réserver aux vraies erreurs repérées tout de suite.</li>
  <li><b>Le client a la facture</b> : établis un <b>avoir</b>. C'est la seule façon propre. Voir l'article suivant.</li>
</ul>
<h3>La facture électronique (El Fatoora)</h3>
<p>Depuis 2026, une facture entre professionnels part aussi en <b>fichier électronique</b> vers Tunisie TradeNet, au format <b>TEIF</b>. Sur une facture ou un avoir émis : menu « Plus ▾ » → <b>« Fichier pour El Fatoora (TEIF)… »</b>. SkanFact fabrique le fichier, avec les mêmes montants que le PDF ; il reste deux gestes, faits avec les outils de ton entreprise : le <b>signer</b> (certificat TunTrust, sur clé ou avec DigiGo) et le <b>déposer</b> sur la plateforme El Fatoora, qui te rend la facture validée avec sa référence et son code QR.</p>
<p>Le fichier identifie l'émetteur et le client par leur <b>matricule fiscal complet</b>, tel qu'il figure sur la carte d'identification fiscale : sept chiffres, la lettre-clé, le code TVA, la catégorie et l'établissement (1234567A/A/M/000). S'il manque une partie, SkanFact le dit avant de fabriquer le fichier, avec le bouton qui ouvre la fiche à corriger. Un client particulier s'identifie par sa carte d'identité (huit chiffres). <em>À VÉRIFIER avec ton comptable : si ton entreprise est tenue à la facture électronique, et depuis quand.</em></p>
<h3>Ce qui doit figurer sur une facture</h3>
<p>Ton nom et ton matricule fiscal, ceux du client, la date, le numéro, le détail des prestations, le montant hors taxes, la TVA par taux, le timbre fiscal, et le total à payer. SkanFact s'en occupe, mais vérifie que le matricule de ton client est bien saisi dans sa fiche. <em>À VÉRIFIER avec ton comptable : les mentions obligatoires dans ta situation.</em></p>`
    },
    {
      id: 'avoir', title: 'L\'avoir : corriger proprement', sub: 'Annuler tout ou partie d\'une facture émise',
      body: `
<p>Un <b>avoir</b> est une facture négative. Il annule tout ou partie d'une facture déjà émise et porte son propre numéro (AVO-2026-001). C'est le seul moyen conforme de corriger.</p>
<h3>Quand en faire un</h3>
<ul>
  <li>Erreur de montant, de quantité ou de taux de TVA sur une facture envoyée.</li>
  <li>Prestation finalement non réalisée, ou partiellement.</li>
  <li>Geste commercial après coup (retard d'intervention, incident).</li>
  <li>Facture établie en double.</li>
</ul>
<h3>Comment</h3>
<p>Ouvre la facture concernée, clique sur <b>Créer un avoir</b>. Les lignes sont reprises : garde tout pour une annulation totale, supprime ou ajuste pour un avoir partiel. Indique le <b>motif</b>, il s'imprime sur le document : c'est ce que ton comptable et le fisc liront.</p>
<h3>Ce que ça change</h3>
<p>L'avoir se déduit du reste à payer de la facture et de ton chiffre d'affaires. Si tu annules la totalité, la facture passe automatiquement « annulée ». Le numéro de la facture d'origine, lui, reste consommé pour toujours : c'est normal et c'est voulu.</p>
<p><em>À VÉRIFIER avec ton comptable : le traitement du timbre fiscal sur un avoir. Par défaut, SkanFact n'en met pas.</em></p>`
    },
    {
      id: 'paiements', title: 'Se faire payer', sub: 'Encaissements, retards et relances',
      body: `
<p>Facturer n'est pas être payé. La différence entre les deux, c'est ta trésorerie, et c'est ce qui tue la plupart des jeunes entreprises.</p>
<h3>Enregistre chaque encaissement</h3>
<p>Ouvre la facture, <b>Enregistrer un paiement</b> : date, montant, mode (virement, chèque, espèces, traite), référence. Plusieurs paiements partiels sont possibles. Le statut se met à jour tout seul et le « reste à encaisser » de l'accueil suit.</p>
<p>Prends l'habitude de le faire en même temps que tu consultes ton compte bancaire, une fois par semaine. Dix minutes qui t'évitent de réclamer une somme déjà reçue, la pire des maladresses.</p>
<h3>Les relances</h3>
<p>Dès qu'une facture dépasse son échéance, elle apparaît dans <b>Relances</b>, avec le nombre de jours de retard et le niveau conseillé :</p>
<ul>
  <li><b>Rappel</b> (jusqu'à 15 jours) : courtois, il suppose un oubli. C'est le cas neuf fois sur dix.</li>
  <li><b>Relance</b> (16 à 45 jours) : ferme, il demande une date de paiement.</li>
  <li><b>Dernière relance</b> (au-delà) : il annonce le recouvrement.</li>
</ul>
<p>Le bouton « Relancer par e-mail » ouvre le message déjà rédigé, avec la facture jointe. L'historique des relances est conservé par facture.</p>
<h3>Trois habitudes qui changent tout</h3>
<ul>
  <li><b>Envoie la facture le jour même</b> de la prestation. Chaque jour de retard d'envoi est un jour de retard de paiement.</li>
  <li><b>Demande un acompte</b> sur les gros montants. Un client qui a déjà payé 30 % ne disparaît pas.</li>
  <li><b>Relance sans gêne.</b> Réclamer ce qu'on te doit n'est ni agressif ni honteux, c'est ton travail.</li>
</ul>`
    },
    {
      id: 'fiscal', title: 'TVA, timbre fiscal et retenue à la source', sub: 'Les trois choses qui surprennent quand on débute',
      body: `
<p><em>Cet article explique des mécanismes généraux. Ta situation précise dépend de ton régime et de ton activité : <b>fais valider chaque point par ton comptable</b>.</em></p>
<h3>La TVA</h3>
<p>La TVA n'est pas à toi. Tu l'ajoutes au prix, ton client te la paie, et tu la reverses à l'État. En contrepartie, tu récupères la TVA que tu as payée sur tes propres achats professionnels.</p>
<p>Les taux tunisiens sont <b>0, 7, 13 et 19 %</b>. Le taux dépend de la nature de la prestation, pas de ton choix. Si tu te trompes de taux, c'est toi qui paies la différence.</p>
<p><b>Le piège du débutant :</b> considérer la TVA encaissée comme du revenu et la dépenser. Au moment de la déclaration, l'argent n'est plus là. Mets-la de côté mentalement, voire sur un autre compte.</p>
<h3>Le timbre fiscal</h3>
<p>Une taxe fixe par facture (1 DT à ce jour), ajoutée après la TVA, quel que soit le montant. Elle ne s'applique pas aux devis. SkanFact l'ajoute automatiquement aux factures ; tu peux la décocher document par document.</p>
<h3>La retenue à la source</h3>
<p>C'est celle qui surprend le plus. Certains clients — sociétés, administrations — ne te versent pas la totalité : ils gardent un pourcentage et le reversent au fisc <b>en ton nom</b>. Sur une facture de 1 190,000 DT toutes taxes, plus 1,000 DT de timbre, avec 1,5 % de retenue : le client garde 17,850 DT (1,5 % de 1 190,000, le timbre n'y entre pas) et tu reçois 1 173,150 DT.</p>
<p><b>Ce n'est pas une perte</b>, à une condition : ton client doit te remettre une <b>attestation de retenue à la source</b>. Elle prouve que cet argent a été versé pour toi et te permet de le déduire de ton impôt. Sans attestation, tu paies deux fois.</p>
<p>SkanFact suit ces attestations : <b>Comptabilité → Ventes</b>, au panneau « Retenues à la source — attestations à recevoir », liste celles que tu n'as pas encore reçues. Réclame-les, elles ne viennent pas toutes seules.</p>
<p>Règle le taux dans la fiche de chaque client : il s'appliquera à toutes ses factures. Les taux proposés (0,5 · 1 · 1,5 · 2,5 · 3 · 5 · 10 · 15 · 20 · 25 %) sont ceux qu'on rencontre le plus souvent ; ils dépendent de la nature de la prestation, du régime de ton client et de la loi de finances de l'année. Si celui qu'on t'applique n'est pas dans la liste, choisis <b>« Autre taux… »</b> et tape-le : il restera proposé ensuite. <em>À VÉRIFIER avec ton comptable : SkanFact ne devine aucun taux, il applique celui que tu poses.</em></p>
<h3>L'attestation d'exonération</h3>
<p>Certaines entreprises détiennent une <b>attestation d'exonération</b> (ou de non-soumission) de la retenue à la source, valable jusqu'à une date. Tant qu'elle court, on ne leur retient rien.</p>
<ul>
  <li><b>Ton fournisseur en a une ?</b> Saisis-la sur sa fiche : numéro et dates. Un achat daté dans sa validité propose alors 0 % de retenue, et SkanFact prévient si tu en mets une quand même — ou si l'attestation a expiré avant le règlement.</li>
  <li><b>Ton entreprise en a une ?</b> Saisis-la dans <b>Réglages → Entreprise → TVA et régime fiscal</b>. Tes factures sans retenue portent alors la mention « Exonéré de la retenue à la source », avec le numéro et la date de fin : ton client sait qu'il ne doit rien retenir.</li>
</ul>
<p>Une attestation a une fin. « À faire » te prévient trente jours avant, pour la tienne comme pour celles de tes fournisseurs. SkanFact ne change jamais un taux tout seul : il le propose et il prévient. <em>À VÉRIFIER avec ton comptable : ce que ton attestation couvre exactement.</em></p>`
    },
    {
      id: 'acompte', title: 'Acompte et solde', sub: 'Faire financer le chantier par le chantier',
      body: `
<p>Sur un projet long, attendre la fin pour facturer, c'est avancer l'argent à ton client. Voici la méthode.</p>
<h3>Le déroulé</h3>
<ol>
  <li>Tu fais un <b>devis</b> complet, avec toutes les lignes.</li>
  <li>Le client accepte. Depuis le devis, clique sur <b>Facture d'acompte</b> et indique un pourcentage (30 % est courant) ou le montant convenu : « 500 DT TTC » fait une facture de 500 DT TTC exactement, plus le timbre.</li>
  <li>SkanFact crée une facture d'acompte, ventilée par taux de TVA. Tu l'émets, tu l'envoies, tu encaisses, tu commences le travail.</li>
  <li>À la fin, depuis le même devis, clique sur <b>Facture de solde</b>. Elle reprend toutes les lignes du devis et <b>déduit automatiquement</b> l'acompte déjà facturé.</li>
</ol>
<h3>Pourquoi c'est propre</h3>
<p>Ton client voit sur la facture finale le détail complet de la prestation et la ligne « Acompte déjà facturé » en négatif. Aucune ambiguïté sur ce qui reste dû. Et, timbres mis à part, la somme des deux factures égale exactement le devis, TVA comprise : chaque facture porte son propre timbre fiscal.</p>
<p>Sur un très gros projet, rien n'empêche plusieurs acomptes : le solde les déduira tous.</p>`
    },
    {
      id: 'contrats', title: 'Les contrats récurrents', sub: 'La facturation qui se fait toute seule',
      body: `
<p>Si tu factures la même chose chaque mois — maintenance, hébergement, abonnement — ne la ressaisis pas. Crée un <b>contrat</b>.</p>
<h3>Mise en place</h3>
<p>Deux chemins : <b>Contrats → Nouveau contrat</b>, ou depuis une facture existante, menu « Plus ▾ » → « Rendre récurrent ». Tu décris le client, les lignes, la période (mensuelle, trimestrielle, annuelle) et le jour du mois.</p>
<p>Dans l'objet, écris <b>{mois}</b> à l'endroit où tu veux le mois facturé : « Maintenance et supervision — {mois} » deviendra « Maintenance et supervision — septembre 2026 ».</p>
<h3>Chaque échéance</h3>
<p>À la date prévue, une bannière apparaît sur l'accueil : « 1 facture récurrente à générer ». Un clic crée le <b>brouillon</b>. Tu le relis, tu ajustes si le mois a été particulier, tu émets.</p>
<p>Rien n'est jamais émis ni envoyé sans toi. C'est volontaire : une facture partie toute seule avec une erreur est plus coûteuse que trente secondes de relecture.</p>
<h3>Suspendre</h3>
<p>Un client qui arrête, ou une pause : bouton <b>Suspendre</b>. Le contrat reste, il ne propose plus rien. « Reprendre » le réactive.</p>
<p>Un dernier conseil de gestion : les contrats récurrents sont ce qu'il y a de plus précieux dans une jeune entreprise. Un revenu prévisible te permet de dire non aux mauvais clients.</p>`
    },
    {
      id: 'etranger', title: 'Facturer à l\'étranger', sub: 'Langue, devise et taux de change',
      body: `
<p>SkanFact gère les clients hors de Tunisie sans logiciel supplémentaire.</p>
<h3>Dans la fiche du client</h3>
<p>Règle <b>Langue des documents</b> sur English et <b>Devise</b> sur EUR, USD ou une autre. Tous ses nouveaux documents naîtront avec ces réglages.</p>
<h3>Sur le document</h3>
<p>Le document change entièrement de langue : Invoice, Billed to, Amount due, et le montant en toutes lettres en anglais. Pour une devise étrangère, un champ <b>taux de change</b> apparaît : indique combien vaut une unité en dinars le jour de la facture (1 EUR = 3,4 DT par exemple).</p>
<h3>Ce que fait le taux</h3>
<p>Il s'imprime sur le document et sert à convertir le montant dans ton <b>journal des ventes</b> et tes statistiques, qui restent tenus en dinars. Ta comptabilité reste donc cohérente même si tu factures en trois monnaies.</p>
<p>Les montants en devise étrangère s'affichent avec deux décimales, le dinar avec trois : c'est l'usage.</p>
<p><em>À VÉRIFIER avec ton comptable : la TVA sur une prestation exportée, le taux de change à retenir officiellement, et les obligations de rapatriement des devises.</em></p>`
    },
    {
      id: 'compta', title: 'Ta comptabilité mois par mois', sub: 'Ce que tu donnes à ton comptable',
      body: `
<p>La page <b>Comptabilité</b> rassemble ce dont ton comptable a besoin. Choisis une année et un mois en haut à droite.</p>
<h3>Les quatre chiffres du haut</h3>
<p>Chiffre d'affaires hors taxes de la période, TVA collectée, encaissements de la période, et reste à encaisser toutes périodes confondues.</p>
<p>Attention à ne pas confondre les deux premiers avec le troisième : tu déclares ce que tu as <b>facturé</b>, tu vis de ce que tu as <b>encaissé</b>.</p>
<h3>TVA par taux</h3>
<p>Le tableau de base de ta déclaration mensuelle : la base hors taxes et la TVA pour chaque taux. Les timbres fiscaux et les retenues subies sont rappelés en dessous.</p>
<h3>Journal des ventes</h3>
<p>Toutes tes factures et avoirs de la période, dans l'ordre. Deux boutons : <b>exporter en CSV</b> (s'ouvre dans Excel ou Numbers) et <b>exporter tous les PDF de la période</b> dans un dossier. C'est exactement ce qu'un comptable demande chaque mois.</p>
<p>Le bouton <b>Envoyer au comptable</b> prépare l'email avec les journaux cochés en pièces jointes : ventes, achats, encaissements et règlements fournisseurs, un fichier par journal.</p>
<h3>Journal des achats</h3>
<p>Le symétrique, dans l'onglet <b>Achats</b> : tout ce que tu as acheté sur la période, avec la part de TVA récupérable. Le classement « où part ton argent » regroupe tes charges par catégorie, du plus gros au plus petit — c'est souvent une surprise.</p>
<h3>Ses onglets</h3>
<p><b>Ventes</b> et <b>Achats</b> : les journaux de la période, à exporter ou à envoyer. <b>TVA à payer</b> : la soustraction du mois. <b>Écritures</b> : les mêmes pièces traduites en comptabilité, prêtes pour le logiciel de ton comptable. <b>Grand livre</b> : les mêmes écritures rangées par compte, avec le solde qui avance. <b>Balance</b> : tous les comptes sur une page, et les tiers un par un. <b>États financiers</b> : le bilan et l'état de résultat. <b>Calendrier fiscal</b> : ce qu'il faut déposer et quand. <b>Clôtures</b> : fermer un mois pour qu'il ne bouge plus. <b>Cabinet</b> : à qui ton dossier est confié, et les questions de ton comptable.</p>

<h3>Onglet TVA : la soustraction qui compte</h3>
<p>L'onglet <b>TVA à payer</b> fait le calcul complet : la TVA que tu as <b>collectée</b> sur tes ventes, moins celle que tu as <b>payée</b> sur tes achats. Tu ne reverses que la différence.</p>
<p>Si la différence est négative — un mois où tu as beaucoup acheté — tu as un <b>crédit de TVA</b>. Il n'est pas perdu : il vient en déduction du mois suivant, automatiquement. Le tableau « mois par mois » montre cet enchaînement, c'est pour ça que le total ne se lit pas ligne par ligne.</p>
<p>Ces chiffres sont l'arithmétique exacte de ce que tu as saisi. Ce ne sont pas une déclaration officielle : <em>fais-les valider par ton comptable avant tout dépôt.</em></p>
<h3>Onglet Calendrier fiscal</h3>
<p>Un pense-bête des déclarations qui reviennent. Active celles qui te concernent, ajuste le jour limite, et les échéances proches remonteront dans « À faire » sur l'accueil. <em>À VÉRIFIER avec ton comptable :</em> les dates, la périodicité et les déclarations applicables dépendent de ta forme juridique, de ton régime fiscal et de la présence de salariés.</p>
<h3>Onglet Écritures : le livre-journal que ton comptable importe</h3>
<p>Les mêmes pièces, traduites en comptabilité à partie double — débit d'un côté, crédit de l'autre, à l'équilibre sur chaque pièce. Le fichier s'importe directement dans son logiciel : il n'a plus rien à retaper. <em>À VÉRIFIER : les numéros de compte proposés suivent l'usage tunisien, mais chaque cabinet a les siens — ils se modifient dans « Plan de comptes… ».</em> Voir <a href="#/aide/cabinet">Confier ta comptabilité à ton comptable</a>.</p>
<p>C'est un vrai <b>livre-journal</b> : chaque pièce porte un numéro continu dans l'exercice (clôture les mois envoyés pour que leurs numéros ne bougent plus), et tout ce qui touche l'argent y est — les mouvements libres de la Trésorerie (frais bancaires, apports, impôts payés, avec leur contrepartie), le paiement des bulletins, les soldes de départ des comptes, et la <b>déclaration mensuelle</b> passée en écriture à la fin de chaque mois écoulé (la TVA collectée soldée contre la déductible, le net à payer au 4365 avec les timbres et les retenues opérées). Le <b>journal centralisateur</b> résume l'exercice mois par mois et journal par journal. Et ce qui n'a ni facture, ni achat, ni règlement se saisit en <b>opération diverse</b> : deux lignes au moins, autant au débit qu'au crédit, sinon rien ne s'enregistre. Le <b>lettrage</b>, dans l'onglet Balance, liste ce qui reste ouvert tiers par tiers.</p>
<p><b>Le fichier FEC.</b> Si ton comptable tient ses dossiers dans Sage, EBP, Cegid ou un autre logiciel, « Fichier FEC… » lui donne tes écritures dans le format que ces logiciels importent tels quels : une ligne par ligne d'écriture, dans l'ordre des numéros, avec le compte auxiliaire de chaque client et fournisseur. Il porte la période choisie en haut à droite — un exercice entier en général. La Tunisie ne l'impose pas (À VÉRIFIER avec ton comptable) : il sert à ce que personne ne retape rien.</p>
<h3>Onglets Grand livre et Balance : ce que ton comptable regarde en premier</h3>
<p>Les écritures se lisent aussi <b>par compte</b>. Le <b>grand livre</b> — le « mouvement de compte » — montre, pour un compte donné, chaque ligne qui l'a touché et le solde qui avance ; en tête, le solde d'ouverture reprend tout ce qui précède la période (les charges et les produits repartent de zéro au 1er janvier, et ce qu'ils portaient avant est reporté au compte de résultat). La <b>balance</b> met tous les comptes sur une page : ouverture, mouvements, soldes, et des totaux qui doivent tomber juste — c'est le contrôle qu'un cabinet fait avant tout autre. Ses deux autres vues, <b>auxiliaire clients</b> et <b>auxiliaire fournisseurs</b>, disent qui doit quoi, tiers par tiers.</p>
<p>Dans « Plan de comptes… », la case <b>un sous-compte par client et par fournisseur</b> donne à chaque tiers son numéro (411001, 401001…), comme les cabinets les tiennent ; le code est figé sur la fiche et ne change plus. Le plan comptable tunisien complet y est consultable, pour nommer un compte — il n'impose rien. Ton comptable lit la même balance, à jour, dans son application. <em>À VÉRIFIER avec ton comptable.</em></p>
<h3>Onglet États financiers : le bilan et l'état de résultat</h3>
<p>L'exercice se lit en entier. Au 1er janvier, une pièce d'<b>à-nouveaux</b> rouvre chaque compte de bilan avec son solde de la veille et porte le passé au compte de résultat des exercices antérieurs. Au 31 décembre, la <b>dotation aux amortissements</b> de chaque bien s'écrit (681 / 28), et une cession sort le bien de l'actif. La paie porte la TFP et le FOPROLOS. Et l'onglet <b>États financiers</b> déduit de la balance un <b>bilan</b> (actif = passif) et un <b>état de résultat</b> (produits − charges) : une présentation d'ensemble, pas la liasse fiscale, que ton comptable établit à partir de ces chiffres. Dans la Trésorerie, l'<b>état de rapprochement</b> présente ton relevé face à SkanFact comme il le joint au dossier.</p>
<h3>Onglet Clôtures : fermer un mois</h3>
<p>Clôturer un mois le fige : plus aucune écriture ne peut le changer sans que tu le décides et que tu dises pourquoi. C'est ce qui garantit qu'un chiffre déjà déclaré ne bouge plus dans ton dos. Voir <a href="#/aide/cloture">Clôturer un mois</a>.</p>
<h3>Onglet Cabinet : ton comptable</h3>
<p>C'est là que tu confies ton dossier à ton cabinet, avec son code, et que t'arrivent ses questions, chacune en face de sa pièce. Il lit tes livres en direct : tu n'as rien à lui envoyer. Voir <a href="#/aide/cabinet">Confier ta comptabilité à ton comptable</a>.</p>
<h3>Ta routine</h3>
<ul>
  <li><b>Chaque semaine</b> : pointe ton relevé bancaire et enregistre les paiements reçus. Regarde les relances.</li>
  <li><b>Début de mois</b> : génère les factures des contrats, envoie-les, vérifie que chaque achat du mois écoulé a son justificatif, et réponds aux questions de ton comptable (Comptabilité → Cabinet).</li>
  <li><b>Chaque trimestre</b> : réclame les attestations de retenue à la source manquantes.</li>
  <li><b>Chaque année</b> : vérifie que la numérotation repart à 001 en janvier (c'est automatique) et archive une copie complète de tes données.</li>
</ul>`
    },
    {
      id: 'pieces', title: 'Proforma, bons et contrats', sub: 'Les pièces qui entourent la facture',
      body: `
<p>Quatre onglets, une pièce chacun : <b>Proformas</b>, <b>Bons de commande</b>, <b>Bons de livraison</b>, <b>Contrats à signer</b>.</p>
<p>À côté du devis et de la facture, SkanFact sait établir quatre autres pièces. Elles sont réunies dans <b>Proforma, bons et contrats</b>. Aucune n'a de valeur comptable : elles n'entrent ni dans ton chiffre d'affaires, ni dans ta TVA, ni dans le journal des ventes. Elles servent à documenter ce qui se passe autour de la vente.</p>
<h3>La facture proforma (PRO-)</h3>
<p>Elle annonce un prix ferme <b>sans être une facture</b>. Les administrations, les banques et les dossiers de financement la réclament souvent avant d'engager la dépense. Elle porte la mention « document sans valeur comptable » et, par défaut, pas de timbre fiscal — on ne paie pas de droit de timbre sur un document qui n'est pas une facture. <em>À VÉRIFIER avec ton comptable.</em></p>
<p>Quand la commande est confirmée, le menu <b>Transformer</b> en fait une vraie facture, avec son numéro FAC.</p>
<h3>Le bon de commande (BC-)</h3>
<p>Il enregistre ce que le client a commandé, avant que tu livres ou que tu factures. Il protège les deux parties : il fixe par écrit ce qui a été demandé, en quelle quantité et à quel prix. Fais-le signer dès que le montant compte.</p>
<h3>Le bon de livraison (BL-)</h3>
<p>Il accompagne la marchandise et se fait signer à la réception. C'est ta preuve d'avoir livré : sans lui, un client de mauvaise foi peut contester. Par défaut <b>les prix y sont masqués</b> — le livreur, le magasinier ou le transporteur n'ont pas à connaître tes tarifs. Une case à cocher les rétablit si ton client demande un bon valorisé.</p>
<h3>Le contrat de prestation (CTR-)</h3>
<p>Le vrai document que ton client signe : objet, durée, reconduction, préavis, conditions de paiement, confidentialité, litiges. Les sept clauses sont préremplies avec des formulations courantes et se modifient toutes. <b>Fais-les relire par un juriste ou ton comptable avant ta première signature</b> : ce sont des exemples, pas un conseil juridique.</p>
<p>Ne le confonds pas avec les <b>contrats récurrents</b> de la barre latérale, qui ne font que fabriquer un brouillon de facture chaque mois. Les deux vont ensemble : on signe le contrat, puis on crée le contrat récurrent qui le facture.</p>
<h3>Le chemin complet</h3>
<p>Le menu <b>Transformer</b>, en haut de chaque document, reprend tout ce qu'on peut en tirer. La chaîne habituelle pour une vente de marchandise :</p>
<ul>
  <li><b>Devis</b> — tu proposes un prix</li>
  <li><b>Bon de commande</b> — le client commande</li>
  <li><b>Bon de livraison</b> — tu livres, il signe</li>
  <li><b>Facture</b> — tu factures ce qui a été livré</li>
</ul>
<p>Chaque pièce garde le lien vers celle dont elle vient : l'historique du document le montre dans les deux sens, et chaque ligne est cliquable. Rien n'est jamais créé sans ton accord : une transformation produit toujours un <b>brouillon</b> que tu relis.</p>
<h3>Les numéros</h3>
<p>Chaque type a sa propre suite, qui repart à 001 en janvier : <b>PRO-2026-001</b>, <b>BC-2026-001</b>, <b>BL-2026-001</b>, <b>CTR-2026-001</b>. Le numéro est attribué au premier enregistrement. Contrairement à une facture, ces pièces restent modifiables ensuite : elles n'engagent rien fiscalement.</p>
<h3>Les pièces jointes</h3>
<p>Sur n'importe quel document — devis, facture, bon, contrat — un panneau <b>Pièces jointes</b> permet d'attacher des fichiers : le devis signé scanné, le bon de commande du client, un contrat rendu signé, la photo d'un chantier.</p>
<p>Une photo ou un PDF, 10 Mo au plus. SkanFact garde chaque fichier <b>dix ans</b> avec tes données, sauvegardes comprises : si tu déplaces ou supprimes l'original, la pièce reste attachée au document. Un fichier que tu as joint par erreur s'efface dans les 24 heures ; après, « Retirer » le détache de la pièce et SkanFact en garde la copie jusqu'à sa date.</p>`
    },
    {
      id: 'tresorerie', title: 'La trésorerie', sub: 'La seule question qui compte vraiment',
      body: `
<p>Quatre onglets : <b>Où j'en suis</b> (tes soldes réels), <b>Ce qui arrive</b> (la courbe des trente prochains jours), <b>Mouvements</b>, <b>Rapprochement</b> (pointer ton relevé).</p>
<p>Une entreprise peut être <b>rentable et mourir quand même</b>. C'est même la cause de faillite la plus fréquente des petites entreprises en bonne santé : les clients paient à soixante jours, les fournisseurs et les salaires n'attendent pas trente. L'argent existe, il n'est simplement pas là au bon moment.</p>
<p>La page Trésorerie répond à cette question-là, et à aucune autre : <b>est-ce que j'aurai de quoi payer le mois prochain ?</b></p>
<h3>Ce que tu saisis, et ce qui se fait tout seul</h3>
<p>Tu saisis <b>une seule chose</b> : tes comptes, avec leur solde de départ. Recopie-le de ton relevé au jour où tu commences. C'est le seul chiffre à vérifier deux fois — s'il est faux, tout le reste sera décalé du même montant.</p>
<p>Le reste remonte automatiquement. Chaque paiement client que tu enregistres sur une facture, chaque règlement fournisseur sur un achat : ce sont déjà des mouvements de trésorerie, tu ne les ressaisis jamais.</p>
<p>Restent les <b>mouvements libres</b>, ceux qui n'ont ni facture ni achat : salaires, impôts, frais bancaires, échéance d'emprunt, apport, retrait. Ceux-là se saisissent dans l'onglet Mouvements. Ils n'ont que leur justificatif pour se prouver (la quittance, l'avis d'imposition) : « Sans justificatif » les retrouve d'un geste. Tu tapes toujours un montant positif ; la nature choisie donne le sens.</p>
<p><b>Retirer des espèces pour la caisse, déposer la recette à la banque</b> : c'est un <b>virement entre tes comptes</b> (nature ⇄, proposée dès que tu as deux comptes). Un seul mouvement : l'argent sort de l'un et entre dans l'autre, les deux soldes bougent ensemble, et ce n'est ni une dépense ni une recette — l'onglet Mouvements le met à part quand il additionne tous tes comptes. Ne passe surtout pas par « Retrait » : il est fait pour l'argent que le gérant prend pour lui, et il le met à son compte courant d'associé. Au rapprochement, chaque côté se coche sur le relevé de SON compte.</p>
<h3>« Ce qui arrive » : la prévision</h3>
<p>SkanFact prend ton solde d'aujourd'hui et y applique, date par date, ce qui est <b>déjà engagé</b> : les factures clients ouvertes à leur échéance, les achats à régler à la leur, les bulletins dus, les factures que tes contrats récurrents vont produire, les <b>dépenses qui reviennent</b> (un loyer, un abonnement marqué « se répète »), et ce que tu as déjà saisi pour plus tard.</p>
<p>Deux choses y sont <b>estimées</b>, et marquées comme telles : les salaires des mois sans bulletin, et la déclaration du mois (TVA, retenues) avec la CNSS du trimestre, calculées sur ce qui est saisi à ce jour. Les autres impôts n'ont que leur date : pense à les provisionner. Les montants : À VÉRIFIER avec ton comptable.</p>
<ul>
  <li>Une facture <b>déjà échue</b> est ramenée à aujourd'hui, pas laissée à sa date passée. Trois façons d'attendre tes clients : à l'échéance que dit la facture, comme chacun paie d'habitude, ou sans les factures déjà en retard.</li>
  <li>Une dépense qui revient, <b>passée sans être notée</b> (le loyer du 5, lu le 6), est comptée aujourd'hui, « déjà échue » : SkanFact ne sait pas si tu l'as payée. « Où j'en suis » te le demande ; « Noter comme payé » la sort de la prévision. Un mouvement du même compte et du même montant saisi à la main, à sept jours près, vaut aussi pour elle.</li>
  <li><b>Exporter</b> donne la prévision telle que tu la lis (horizon, façon d'attendre les clients, essai compris) : c'est le tableau à montrer à ton banquier.</li>
</ul>
<h3>Le trou de trésorerie</h3>
<p>Si la courbe passe sous zéro, la date est affichée en rouge en haut de la page, et l'alerte remonte dans « À faire » sur l'accueil. <b>C'est l'information la plus importante de toute l'application.</b></p>
<p>Regarde bien : il arrive souvent que le solde soit positif au début, positif à la fin, et négatif au milieu. C'est exactement le piège — en ne regardant que le total, tu ne le vois pas.</p>
<p>Un trou <b>anticipé</b> se règle : tu relances tes impayés, tu décales un règlement fournisseur en le prévenant, tu demandes une facilité à ta banque. Un trou <b>constaté</b> se subit : chèque rejeté, frais, et une conversation désagréable avec ton banquier. Toute la valeur de cette page est dans ces trois semaines d'avance.</p>
<h3>Le rapprochement bancaire</h3>
<p>Une fois par mois, prends ton relevé et coche dans SkanFact tout ce que tu y retrouves. Recopie ensuite le solde final du relevé : SkanFact te dit s'il y a un écart.</p>
<p>Un écart veut toujours dire qu'une opération manque d'un côté ou de l'autre — un prélèvement que tu n'as pas saisi, un chèque compté deux fois, un montant mal recopié. C'est fastidieux, et c'est <b>la seule chose qui garantit que tes chiffres sont vrais</b>. Sans rapprochement, ta trésorerie n'est qu'une opinion.</p>
<p><b>Importer le relevé</b> (le CSV de ta banque) fait le gros du travail : chaque ligne retrouve son mouvement de même montant à cinq jours près, et tu relis avant de pointer. Une <b>remise de chèques</b> (plusieurs chèques déposés ensemble, une seule ligne sur le relevé) retrouve les encaissements dont la somme fait la ligne : ne crée pas de mouvement pour elle, l'encaissement compterait deux fois.</p>
<p>L'état de rapprochement fini, c'est celui que ton comptable joint au dossier : « Envoyer l'état à mon comptable » ouvre la conversation avec le résumé : les mouvements pas encore passés à la banque, un par ligne, et le solde de SkanFact avec son calcul — ton comptable n'a pas cet écran, le message porte tout. Un écart que tu ne trouves pas, « Demander à mon comptable » le lui dit. Les deux boutons ne paraissent qu'une fois ton comptable relié (Mon comptable) ; sans lui, « Exporter l'état » suffit. Une ligne du relevé absente de SkanFact se crée avec une nature devinée de son libellé (« FRAIS » donne Frais bancaires, « CNSS » ou « TVA » Impôts et taxes) : relis-la avant d'enregistrer.</p>
<p>Ce qui reste décoché n'est pas forcément une erreur : un chèque mis à l'encaissement met quelques jours à apparaître. En revanche, un mouvement qui traîne depuis des semaines mérite un coup d'œil.</p>
<h3>Ce que cette page ne fait pas</h3>
<p>Elle ne se connecte pas à ta banque. Aucune synchronisation automatique, aucun identifiant bancaire demandé nulle part — et c'est volontaire : SkanFact n'a rien à faire avec tes accès bancaires.</p>
<p>Elle ne devine pas non plus l'avenir. Un client qui ne paiera jamais apparaît comme une rentrée prévue. C'est à toi de savoir lesquels de tes impayés sont vraiment perdus.</p>`
    },
    {
      id: 'marges', title: 'Gagnes-tu vraiment de l\'argent ?', sub: 'Marge, affaires et seuil de rentabilité',
      body: `
<p>Quatre onglets : <b>Affaires</b> (un chantier, un projet), <b>Où est la marge</b> (par client, par prestation), <b>Contrats</b> (ce que rapporte chaque abonnement), <b>Seuil de rentabilité</b>.</p>
<p>Le chiffre d'affaires ne dit rien. Deux entreprises qui facturent 200 000 DT par an peuvent, l'une vivre très bien, l'autre déposer le bilan. Ce qui compte, c'est ce qu'il <b>reste</b> une fois payé ce que tu as fallu acheter pour vendre. La page <b>Marges</b> est là pour ça.</p>
<h3>D'où vient le coût ?</h3>
<p>SkanFact connaît tes ventes : elles sont dans tes factures. Il ne peut pas deviner ce qu'elles t'ont coûté. Tu as donc deux façons de le lui dire, et elles ne se valent pas.</p>
<ul>
  <li><b>Le coût de revient du catalogue</b> (Catalogue → Modifier une prestation → « Coût de revient HT »). C'est une <b>estimation</b> : elle sert à tout ce que tu vends de façon répétitive. Une licence antivirus achetée 52 DT et revendue 95 DT, c'est simple et c'est toujours vrai.</li>
  <li><b>L'affaire</b>. Tu crées une affaire (« Salle informatique — École Les Lauriers »), tu y rattaches les devis, les factures <b>et</b> les factures d'achat qui la concernent. Là, il n'y a plus d'estimation : SkanFact compare de l'argent réellement facturé à de l'argent réellement dépensé. <b>C'est le seul chiffre exact de l'application.</b></li>
</ul>
<p>Le petit signe <b>≈</b> à côté d'un taux veut dire : « toutes les lignes n'ont pas de coût connu, cette marge est optimiste ». Tant qu'il est là, prends le chiffre comme un ordre de grandeur.</p>
<h3>Fixer un prix depuis son coût</h3>
<p>« <b>Calculer le prix…</b> », dans la fiche d'une prestation, et « <b>Calculer les prix…</b> », au-dessus des lignes d'un devis ou d'une facture, partent de ce que la chose te coûte. Tu choisis ta règle : un <b>coefficient</b> (× 1,6), une <b>marge sur le coût</b> (+ 60 %), un <b>taux de marque</b> (la marge rapportée au prix de vente : 37,5 % pour le même prix), ou le <b>prix TTC</b> que tu veux afficher. Les trois premières disent la même chose de trois façons ; la fenêtre montre les trois, pour que tu parles la langue de ton fournisseur ou de ton comptable.</p>
<p>Deux détails qui font un prix propre : les <b>frais par unité</b> (transport, douane) s'ajoutent au coût avant la règle, et l'<b>arrondi</b> porte sur le prix que voit le client — le TTC — toujours vers le haut, pour ne jamais rogner la marge demandée. Sur un devis, « Toutes les lignes qui ont un coût » chiffre la pièce entière d'un geste ; une ligne sans coût garde son prix. SkanFact retient ta dernière règle : tu chiffres toujours avec le même coefficient.</p>
<h3>Créer une affaire</h3>
<p>Depuis la page <b>Marges</b>, bouton « + Nouvelle affaire ». Ou directement depuis un devis, une facture ou un achat : le champ <b>Affaire</b> propose « + Nouvelle affaire ».</p>
<p>Ça vaut le coup dès qu'un chantier mélange de la fourniture et de la prestation, ou dès qu'il s'étale sur plusieurs factures. Pour une vente simple, ne t'embête pas.</p>
<p>Le piège est toujours le même : <b>un achat oublié fait croire que l'affaire rapporte plus qu'en vrai</b>. Prends l'habitude de choisir l'affaire au moment où tu saisis la facture du fournisseur, pas trois mois après.</p>
<h3>« En caisse » : rentable n'est pas payé</h3>
<p>Sur chaque affaire, tu vois deux chiffres différents, et c'est voulu :</p>
<ul>
  <li>La <b>marge</b> : ce que l'affaire rapportera, une fois tout le monde payé.</li>
  <li>L'<b>en caisse</b> : ce qu'elle a rapporté <em>à ce jour</em> — encaissé moins payé.</li>
</ul>
<p>Une affaire peut afficher 35 % de marge et un « en caisse » négatif : tu as réglé tes fournisseurs, ton client ne t'a pas encore payé. C'est exactement comme ça qu'on manque d'argent tout en gagnant de l'argent. La page <b>Trésorerie</b> raconte la suite de cette histoire.</p>
<h3>Où est la marge</h3>
<p>Cet onglet reprend une année entière de ventes et la découpe par client ou par prestation. Deux découvertes reviennent presque toujours :</p>
<ul>
  <li>Le plus gros client n'est pas le plus rentable. Il est souvent celui qui a négocié le plus.</li>
  <li>Une prestation qu'on traite comme secondaire rapporte, en proportion, davantage que le cœur de métier.</li>
</ul>
<p>Ce n'est pas une raison pour abandonner quoi que ce soit du jour au lendemain — mais c'est une raison pour savoir où mettre ton temps, et qui augmenter en premier l'année prochaine.</p>
<h3>Le seuil de rentabilité</h3>
<p>C'est le chiffre d'affaires minimum qu'il te faut pour couvrir tes charges fixes. En dessous, tu travailles à perte, même si chaque vente prise isolément est rentable.</p>
<p>Le calcul sépare tes dépenses en deux :</p>
<ul>
  <li>Les <b>variables</b> suivent les ventes : marchandises, sous-traitance, matériel acheté pour un chantier précis. Si tu ne vends rien, elles n'existent pas.</li>
  <li>Les <b>fixes</b> tombent quoi qu'il arrive : loyer, assurance, abonnements, salaires, amortissements, les intérêts d'un emprunt. Pas son capital : rembourser une dette n'est pas une charge, c'est de l'argent que tu rends.</li>
</ul>
<p>C'est toi qui décides, en bas de la page, quelles catégories de dépense sont fixes — parce que ça dépend de ton activité. <em>À VÉRIFIER avec ton comptable :</em> ce classement n'a aucun effet sur ta comptabilité ni sur tes déclarations, il ne sert qu'à ce calcul.</p>
<p>SkanFact te donne ensuite le montant à l'année (à ce jour, pour l'année en cours), au mois et au jour ouvré. Le chiffre par jour est celui qui parle : savoir qu'il te faut 340 DT par jour rien que pour rentrer dans tes frais change la façon dont tu regardes une journée passée à autre chose.</p>
<h3>Ce que cette page ne dit pas</h3>
<p>Elle ne calcule pas ton bénéfice fiscal : ni provisions, ni impôt. Son résultat est celui de l'onglet TVA de la Comptabilité, au millime — les amortissements et le coût des marchandises vendues y sont, comptés jour par jour en cours d'année. Une marchandise mise en stock sur un article suivi, ou un bien immobilisé, n'est pas une charge de la période : c'est sa sortie, ou son amortissement, qui en devient une. Et la moins-value d'un bien cédé se lit sur sa propre ligne, hors des charges fixes : une cession n'arrive pas tous les ans. Le vrai résultat, c'est ton comptable qui l'établit en fin d'année.</p>
<p>Elle ne compte pas non plus <b>ton</b> salaire si tu ne t'en verses pas. Une activité qui dégage 20 000 DT de marge sur l'année en te faisant travailler tous les week-ends n'est pas rentable : elle est juste mal payée.</p>`
    },
    {
      id: 'caisse', title: 'Vendre au comptoir', sub: 'Scanner, encaisser, imprimer le ticket, et compter le tiroir le soir',
      body: `
<p>Deux onglets : <b>Vendre</b> et <b>Tickets et bilan du jour</b>. La page apparaît quand le module <b>Caisse</b> est coché (Réglages → Modules) ; elle l'est d'office pour le commerce, la restauration et la beauté.</p>
<p>La caisse s'<b>ouvre</b> avant la première vente du jour, par la personne qui la tient, avec le <b>fond de caisse</b> (les espèces déjà dans le tiroir), et se <b>ferme</b> le soir : on compte le tiroir sans voir ce qu'il devrait contenir, et SkanFact fige le <b>Z</b> — les ventes de la session, l'attendu, l'écart. Une caissière qui passe la main à une autre le fait en changeant de caissier, sans fermer la caisse.</p>
<h3>Avant la première vente</h3>
<ul>
  <li><b>Créer la caisse</b> : le compte où arrivent les espèces, avec ton fond de caisse. La page le propose tant qu'il n'existe pas — sans lui, les espèces iraient sur ton compte bancaire.</li>
  <li><b>Ton catalogue</b> : la caisse vend les articles du Catalogue, à leur prix. Pour la douchette, donne à chaque article son <b>code-barres</b> (le champ « Code-barres ou référence » de sa fiche : clique dedans et scanne l'étiquette).</li>
  <li><b>L'imprimante à tickets</b> : SkanFact imprime par la fenêtre d'impression de ton ordinateur. La largeur du papier (80 ou 58 mm) se règle dans Réglages → Caisse.</li>
</ul>
<h3>Une vente</h3>
<p>Scanne l'article : il entre dans le ticket, et le curseur revient pour le suivant. Sans douchette, tape son nom ou clique sa case. Une <b>remise</b> sur le ticket se pose avant d'encaisser, en pourcentage ; au-delà du plafond réglé pour la caisse, elle demande le code d'un responsable présent. Choisis le mode — espèces, carte, chèque —, tape au besoin le billet reçu pour lire la monnaie à rendre, puis <b>Encaisser</b> (ou <kbd>⌘</kbd> + <kbd>↵</kbd>). Le ticket prend son numéro (TIC-2026-001…), s'enregistre payé, et « Imprimer le ticket » l'imprime.</p>
<h3>Ce qu'un ticket fait tout seul</h3>
<p>Un ticket est une vente comme une facture : il entre dans le chiffre d'affaires, dans la TVA collectée du mois, dans les écritures que lit ton comptable. Il sort les articles suivis du stock, au coût moyen. Les espèces arrivent dans la caisse, la carte et le chèque à la banque. Il ne se range pas avec les factures — cent tickets par jour noieraient la liste — et il a <b>sa propre numérotation</b> : il ne prend jamais un numéro de facture.</p>
<h3>Le client veut une facture</h3>
<p>Un ticket n'est pas une facture. Au client qui en veut une à son nom, fais <b>la facture de son ticket</b> : « Faire la facture » juste après l'encaissement, ou plus tard, sur le ticket retrouvé dans <b>Tickets et bilan du jour</b>. Une entreprise donne son matricule fiscal et son adresse, un particulier son nom et son adresse. Tu encaisses seulement le timbre fiscal, et la facture s'imprime. Un ticket d'un autre jour demande le code d'un responsable présent.</p>
<p>La vente ne compte qu'une fois : la facture reprend le ticket. Ne la refais pas depuis la page Factures, elle compterait deux fois. Le timbre n'est pas porté par défaut sur les tickets ; <em>À VÉRIFIER avec ton comptable</em> : les mentions obligatoires d'un ticket, et si tes tickets portent un timbre.</p>
<h3>Rendre un article</h3>
<p>Onglet <b>Tickets et bilan du jour</b> → clique le ticket → <b>Rendre un article…</b>, avec le code d'un responsable présent. Tu choisis quoi (jamais plus que ce qui a été vendu), comment tu rends l'argent, et le montant se lit avant de valider. SkanFact établit un <b>avoir</b> sur le ticket, remet l'article en stock, et fait sortir l'argent du compte du mode choisi.</p>
<h3>Le soir : fermer la caisse et faire le Z</h3>
<p><b>Fermer la caisse et faire le Z</b> : tu comptes le tiroir et tu tapes ce que tu as compté, sans voir ce qu'il devrait contenir — c'est ce qui rend le comptage honnête. SkanFact calcule l'attendu (le fond, plus les espèces encaissées, moins l'argent rendu) et l'écart, puis fige le Z : il ne bouge plus et s'imprime sur le même rouleau. Le bilan du jour, dans l'onglet <b>Tickets et bilan du jour</b>, dit ce que la caisse a vendu et comment on t'a payé.</p>
<h3>Ce que la caisse ne fait pas</h3>
<p>Pas de paiement en plusieurs modes sur un même ticket (fais deux tickets), pas de vente « sur le compte » d'un client. Et un ticket ne s'envoie pas à la TTN : la facture électronique concerne les factures.</p>`
    },
    {
      id: 'stock', title: 'Tenir son stock sans y passer ses soirées', sub: 'Suivi automatique, coût moyen, inventaire',
      body: `
<p>Cinq onglets : <b>État du stock</b>, <b>Mouvements</b>, <b>Numéros de série</b>, <b>Inventaire</b>, <b>Alertes</b>.</p>
<p>Si tu ne vends que des prestations — du temps, du conseil — cette page ne te servira à rien : passe ton chemin. Si tu achètes de la marchandise pour la revendre, elle t'évitera deux ennuis classiques : promettre ce que tu n'as pas, et ne pas savoir combien d'argent dort sur tes étagères.</p>
<h3>Le principe : tu ne saisis rien</h3>
<p>SkanFact ne te demande pas de tenir un cahier de stock. Il <b>déduit</b> les mouvements de ce que tu saisis déjà :</p>
<ul>
  <li>Une ligne de <b>facture d'achat</b> en destination « stock » fait une <b>entrée</b>.</li>
  <li>Une <b>facture</b> ou un <b>bon de livraison</b> fait une <b>sortie</b>.</li>
  <li>Un <b>avoir</b> remet la marchandise en stock.</li>
</ul>
<p>Ce qui ne bouge rien : les devis, les proformas, les bons de commande et les brouillons. Rien n'a encore quitté l'entrepôt. Et une facture tirée d'un bon de livraison ne sort pas une seconde fois : c'est le bon de livraison qui fait foi.</p>
<p>Tu ne saisis à la main que quatre choses : ce que tu as en rayon au départ, la matière utilisée sur un chantier ou en fabrication, la casse, et les corrections d'inventaire. Pour la matière utilisée et la casse, tu tapes la quantité qui sort, sans signe : SkanFact la retire du stock.</p>
<h3>Mettre un article sous suivi</h3>
<p><b>Catalogue → Modifier</b> une prestation → coche <b>« Suivi en stock »</b>. Trois champs apparaissent :</p>
<ul>
  <li>Le <b>stock de départ</b> et son coût unitaire : ce que tu as aujourd'hui, avant que SkanFact ne commence à compter. Compte-le une fois, sérieusement — tout le reste en dépend.</li>
  <li>Le <b>seuil d'alerte</b> : la quantité en dessous de laquelle il faut recommander. Mets-y de quoi tenir le temps que ton fournisseur livre.</li>
  <li>L'<b>emplacement</b>, pour le retrouver.</li>
</ul>
<p>Un piège à connaître : pour qu'un achat entre en stock, sa ligne doit porter le <b>même libellé</b> que l'article du catalogue. L'éditeur d'achat te prévient quand une ligne « stock » ne correspond à rien de suivi. Le plus simple est d'insérer l'article depuis le catalogue plutôt que de retaper son nom.</p>
<h3>Le coût moyen pondéré</h3>
<p>Tu achètes rarement deux fois au même prix. Pour savoir ce que vaut ton stock, SkanFact recalcule un <b>coût moyen</b> à chaque entrée : 5 disques à 200 DT plus 10 à 230 DT font 15 disques à 220 DT. Les sorties partent à ce coût-là et ne le changent pas.</p>
<p>C'est la méthode la plus simple à tenir et la plus courante. <em>À VÉRIFIER avec ton comptable : la méthode de valorisation retenue pour tes comptes annuels.</em></p>
<h3>Le stock négatif</h3>
<p>C'est l'alerte qui compte. Un stock négatif veut dire que tu as vendu plus que tu n'as acheté — physiquement impossible. Il manque donc une entrée : une facture d'achat non saisie, une quantité mal recopiée, un stock de départ oublié.</p>
<p><b>Corrige la pièce en cause, n'ajuste pas.</b> Un ajustement ferait disparaître l'alerte sans réparer quoi que ce soit — et si c'est une facture d'achat qui manque, tu perds aussi sa TVA déductible, ce qui coûte de l'argent pour de bon.</p>
<h3>L'inventaire</h3>
<p>Au moins une fois par an, à la clôture, on compte ce qu'il y a vraiment en rayon. C'est une obligation comptable, et c'est aussi le seul moment où l'on découvre ce qui s'est perdu.</p>
<p>Onglet <b>Inventaire</b> : tu tapes ce que tu as compté en face de chaque article, SkanFact affiche l'écart et ce qu'il représente en argent. Rien n'est modifié tant que tu ne cliques pas sur « Enregistrer les écarts » — et quand tu le fais, chaque correction devient un mouvement daté et traçable, pas une modification silencieuse.</p>
<p>Un écart n'est pas une faute : c'est de la casse non déclarée, une sortie oubliée, une erreur de saisie. L'important est de le voir et de le noter.</p>
<h3>Ce que ça change dans tes chiffres</h3>
<p>C'est le point le plus important de cette version, et le moins visible. Avant, acheter 10 000 DT de marchandise apparaissait comme une charge : ton résultat du mois plongeait, puis remontait quand tu la vendais. C'était faux dans les deux sens.</p>
<p>Maintenant, l'achat entre en <b>stock</b> — de l'argent transformé, pas dépensé — et la charge apparaît au moment de la <b>vente</b>, au coût moyen de ce qui est sorti. C'est ce qu'on appelle le <b>coût des marchandises vendues</b>, et tu le vois :</p>
<ul>
  <li>dans <b>Comptabilité → TVA à payer</b>, au panneau « Résultat simplifié », en face du chiffre d'affaires ;</li>
  <li>dans <b>Marges → Seuil de rentabilité</b>, rangé dans les charges variables — pas de vente, pas de coût.</li>
</ul>
<h3>Ce que cette page ne fait pas</h3>
<p>Pas de FIFO ni de LIFO : un seul coût moyen. Le reste existe, à part : les <b>numéros de série</b> (l'onglet du même nom, voir <a href="#/aide/series">Savoir qui a quoi</a>), les <b>lots</b> avec leur date de péremption (la case « Suivre par lot » de la fiche d'un article), et <b>plusieurs dépôts</b> avec leurs transferts (« Dépôts… » sur cette page : tant qu'il n'y en a qu'un, rien ne change à l'écran). Un transfert donne un <b>bon à imprimer</b>, à signer au départ et à l'arrivée ; il se retrouve dans l'onglet Mouvements. <em>À VÉRIFIER avec ton comptable : le document exigé pour circuler sur la route.</em></p>`
    },
    {
      id: 'paie', title: 'Payer quelqu\'un', sub: 'Bulletins, cotisations, et ce que ça coûte vraiment',
      body: `
<p>Trois vues : <b>Aujourd'hui</b> (qui est là, les congés et les demandes, ce qu'il ne faut pas oublier), <b>Le mois</b> — quatre étapes qu'on suit dans l'ordre : <b>Pointer</b>, <b>Les bulletins</b>, <b>Payer</b>, <b>Déclarer</b> — et <b>L'équipe</b> (les fiches, les avances et prêts, le registre du personnel). Les taux et les horaires se règlent dans <b>Réglages</b>, en haut à droite de la page.</p>
<p>Embaucher, c'est le moment où la gestion cesse d'être un confort. Un bulletin faux se voit, se conteste, et se paie. Cette page calcule les bulletins — mais elle ne remplace pas ton comptable, et la première chose à faire est de lui montrer les trois premiers.</p>
<h3>Aucun taux n'est écrit en dur</h3>
<p>C'est le point le plus important. Tout ce qui sert au calcul — CNSS, impôt, contribution de solidarité, frais professionnels, déductions familiales, tranches du barème — se lit dans les <b>Réglages de la paie</b>, et rien ne se calcule ailleurs.</p>
<p>Les valeurs livrées sont celles couramment appliquées en Tunisie au moment où cette version a été écrite. <b>Elles changent à chaque loi de finances.</b> Quand un taux bouge, tu le corriges ici, et les nouveaux bulletins en tiennent compte. Les bulletins déjà établis, eux, gardent leur propre calcul : un barème modifié ne réécrit jamais un bulletin déjà remis à un salarié.</p>
<h3>Le chemin d'un mois</h3>
<p>Une fois, la <b>fiche</b> de chaque salarié (L'équipe) : identité, n° CNSS, contrat, brut mensuel, situation familiale, RIB. Puis chaque mois, la frise de <b>Le mois</b> te mène d'une étape à l'autre :</p>
<ol>
  <li><b>Pointer</b> : le pointage du mois, les jours de chacun — présent, absent, en congé, les heures en plus. Ce qui reste à régler se dit (une journée sans réponse, une demande de congé), puis tu <b>valides le mois</b> : les bulletins reprennent ses absences et ses heures.</li>
  <li><b>Les bulletins</b> : un bouton établit tous ceux qui manquent, d'un coup ; tu ouvres ceux qui ont une particularité (une prime, une retenue).</li>
  <li><b>Payer</b> : l'ordre de virement à remettre à ta banque, ou les reçus pour qui est payé en espèces, puis « Marquer payés » au jour du paiement. Le PDF de chaque bulletin se remet au salarié.</li>
  <li><b>Déclarer</b> : la CNSS du trimestre et la déclaration d'employeur, préparées ici.</li>
</ol>
<p>Un salarié actif sans bulletin remonte dans « À faire » : c'est un oubli, pas un choix.</p>
<h3>Comment le net se calcule</h3>
<p>Du brut, on retire d'abord la <b>CNSS part salarié</b>. Sur ce qui reste, on calcule l'<b>impôt sur le revenu</b> — mais sur une base annuelle : le salaire de douze mois, moins les cotisations, moins un abattement pour frais professionnels, moins les déductions de chef de famille et d'enfants à charge. Le barème progressif s'applique à ce total, et le résultat est divisé par douze.</p>
<p>Le barème est <b>progressif par tranches</b> : chaque tranche n'est taxée qu'à son taux, et seulement sur la part du revenu qui la traverse. Gagner un dinar de plus ne fait jamais perdre d'argent — c'est le malentendu le plus répandu sur l'impôt.</p>
<h3>Ce qu'un salarié coûte vraiment</h3>
<p>Ni son net, ni même son brut. Il faut ajouter les <b>charges patronales</b> : CNSS employeur et accident du travail. Un salarié à 1 500 DT brut en coûte facilement 1 760.</p>
<p>C'est ce <b>coût employeur</b> qui entre dans ton résultat simplifié et dans tes charges fixes au seuil de rentabilité. Et les salaires sont des charges fixes au sens le plus strict : ils tombent le mois où tu ne vends rien.</p>
<h3>Primes, retenues, absences</h3>
<ul>
  <li>Une prime <b>imposable</b> entre dans l'assiette des cotisations et de l'impôt. Une prime non imposable (panier, transport, dans certaines limites) n'y entre pas. <em>À VÉRIFIER avec ton comptable : ce qui est exonéré et jusqu'à quel montant.</em></li>
  <li>Une <b>retenue</b> (avance sur salaire, prêt) se retire du net, sans toucher aux cotisations ni à l'impôt.</li>
  <li>Une <b>absence non payée</b> réduit le brut au prorata des jours ouvrables. Les congés payés et les arrêts indemnisés ne se saisissent pas ici : ils ne réduisent pas le salaire.</li>
</ul>
<h3>Le piège du double compte</h3>
<p>Un bulletin marqué payé <b>sort l'argent tout seul</b> dans la trésorerie, exactement comme un paiement client y entre. Ne saisis donc pas en plus un mouvement libre « Salaires » : il compterait deux fois, et ta trésorerie serait fausse du montant de tes salaires. Si les deux existent, SkanFact te le signale dans « À faire ».</p>
<h3>Ce que cette page ne fait pas</h3>
<p>SkanFact ne dépose rien : la CNSS du trimestre et la déclaration d'employeur se préparent ici, mais c'est toi (ou ton comptable) qui les déposes. Et il ne <b>devine</b> aucune exonération : un CIVP, un contrat Karama ou un saisonnier peuvent être dispensés d'une partie des charges ou de l'impôt, selon le dispositif et l'année.</p>
<h3>Les contrats aux règles particulières</h3>
<p>Dans les <b>Réglages de la paie</b>, le panneau « Les contrats aux règles particulières » porte une ligne par type de contrat. Une case <b>vide</b> applique le taux général ; <b>0</b> exonère ; la case « Sans IRPP » supprime la retenue d'impôt. Chaque bulletin d'un salarié sous ce contrat suit sa ligne, et le bulletin garde une copie du régime appliqué : changer la ligne plus tard ne réécrit pas un bulletin remis. <em>À VÉRIFIER avec ton comptable avant le premier bulletin : la table est livrée vide, exprès.</em></p>
<p>Et surtout : <b>elle ne remplace pas un comptable.</b> Les bulletins portent une mention imprimée qui le rappelle. Fais-les valider avant de les remettre, et refais le contrôle chaque fois qu'une loi de finances passe.</p>`
    },
    {
      id: 'conges', title: 'Congés, absences et papiers du personnel', sub: 'Compteurs, avances, attestations',
      body: `
<p>D'où viennent les jours d'absence d'un bulletin, et la retenue d'une avance ? La réponse est la même que partout ailleurs dans SkanFact : tu le notes une fois, au moment où ça arrive, et le bulletin du mois le reprend tout seul. Les congés et les absences vivent dans <b>Paie → Aujourd'hui → Congés et absences</b> ; les avances dans <b>Paie → L'équipe → Avances et prêts</b>.</p>
<h3>Les congés</h3>
<p>Le droit annuel se règle dans les <b>Réglages de la paie</b> (18 jours ouvrables par défaut) et s'acquiert <b>au prorata des mois travaillés</b> : quelqu'un arrivé en juillet n'a pas droit à une année entière.</p>
<p>Un salarié te demande un congé ? <b>Note la demande</b> : elle attend ta réponse sans se perdre, rien ne compte avant, et l'accepter pose le congé sur le pointage. Tu enregistres chaque absence avec sa nature :</p>
<ul>
  <li><b>Congé payé</b> — entame le compteur, ne réduit pas le salaire.</li>
  <li><b>Arrêt maladie</b>, <b>maternité</b>, <b>autorisation</b> — ne réduisent ni le salaire ni le compteur.</li>
  <li><b>Sans solde</b> et <b>injustifiée</b> — réduisent le brut au prorata des jours ouvrables.</li>
</ul>
<p>Tu peux forcer le comportement au cas par cas : une autorisation exceptionnelle retenue, un arrêt maintenu en totalité. <em>À VÉRIFIER avec ton comptable : le traitement d'un arrêt maladie dépend de sa durée et de la prise en charge CNSS.</em></p>
<p>Une absence à cheval sur deux mois se répartit toute seule entre les deux bulletins — trois jours en avril, deux en mai. C'est exactement le genre de détail qu'on rate en comptant à la main.</p>
<h3>Le solde négatif</h3>
<p>Si quelqu'un prend plus de jours qu'il n'en a acquis, le solde passe en rouge. Ce n'est pas interdit — beaucoup d'entreprises avancent des congés — mais il faut le savoir, surtout au moment d'un départ : les jours pris en trop se retiennent du solde de tout compte.</p>
<h3>Les avances sur salaire</h3>
<p>Tu saisis la somme prêtée et la retenue mensuelle. SkanFact te dit en combien de mois ce sera remboursé, et quelle part du net la retenue représente — il t'avertit si elle dépasse le tiers, parce qu'une retenue trop lourde met le salarié en difficulté et finit par se retourner contre toi. <em>À VÉRIFIER : la loi encadre la part du salaire qui peut être retenue.</em></p>
<p>La retenue se pose ensuite sur chaque bulletin établi, jusqu'à extinction, et la dernière échéance ne prend que ce qui reste.</p>
<p>Un point important : <b>ce qui est remboursé se lit sur les bulletins eux-mêmes</b>, pas sur un compteur à part. Supprimer une avance ne défait donc pas les retenues déjà passées — c'est voulu, un bulletin remis ne se réécrit pas.</p>
<h3>Les trois documents qu'on te demandera</h3>
<ul>
  <li><b>Attestation de travail</b> — prouve qu'une personne travaille chez toi <em>aujourd'hui</em>. Une banque ou un bailleur la demande. Le salaire n'y figure que si tu coches la case : c'est une information personnelle.</li>
  <li><b>Certificat de travail</b> — se remet à la fin du contrat. Il n'indique que les dates et l'emploi occupé, rien d'autre : ni le motif du départ, ni une appréciation. C'est la règle, et elle protège tout le monde.</li>
  <li><b>Solde de tout compte</b> — récapitule ce qui reste dû au départ. SkanFact propose l'indemnité de congés non pris, calculée sur le dernier salaire ; le reste est à toi. <em>À VÉRIFIER : les indemnités de fin de contrat dépendent du motif de la rupture et de la convention collective — fais relire le document avant signature.</em></li>
</ul>
<p>Les trois sortent en PDF, au même format que tes factures, prêts à signer.</p>
<h3>Le registre du personnel</h3>
<p>La liste que l'inspection du travail peut demander : qui a travaillé chez toi, à quel poste, sous quel contrat, entre quelles dates. Les salariés partis y figurent aussi — c'est le but. Exportable en CSV. <em>À VÉRIFIER : la forme exacte du registre relève du code du travail.</em></p>
<h3>Ce que ça ne fait pas</h3>
<p>Un salarié ne fait pas sa demande lui-même : c'est toi qui la notes. Pas de calcul d'indemnité de licenciement non plus : ce calcul dépend de l'ancienneté, du motif et de la convention, et se fait avec un comptable ou un juriste, pas dans un tableau.</p>`
    },
    {
      id: 'cabinet', title: 'Confier ta comptabilité à ton comptable', sub: 'Il tient tes livres ici même, à jour',
      body: `
<p>Ce que la plupart des petites entreprises envoient à leur comptable, c'est un mail par-ci, une photo par-là, un classeur en fin d'année. Le comptable passe son temps à réclamer et à retaper. Avec SkanFact en ligne, <b>il n'y a rien à envoyer</b> : ton comptable lit tes livres ici même, à jour, dans son application (SkanFact Cabinet).</p>

<h3>Confier ton dossier</h3>
<p>Va dans <b>Comptabilité → Cabinet</b>. Tape le <b>code de son cabinet</b> — il le lit dans SkanFact Cabinet —, coche ce que tu lui confies (la comptabilité, les déclarations, la saisie de tes achats, la paie), puis clique sur « Confier mon dossier ». Il voit ton dossier une fois qu'il a accepté.</p>

<h3>Ce qu'il fait, et ce qu'il ne touche jamais</h3>
<p>Il lit tes écritures telles que tes pièces les écrivent, au fil de l'eau, et il <b>valide tes mois</b>. Il ne touche jamais à tes factures, à ta caisse ni à ton équipe : ce que tu as émis reste à toi.</p>

<h3>Ses questions, et vos messages</h3>
<p>Quand une pièce l'interroge (« ce paiement, c'est quelle facture ? »), sa question t'arrive dans <b>Comptabilité → Cabinet</b>, en face de la pièce, et tu réponds là. Pour le reste, « Mon comptable » est votre messagerie : l'entrée paraît dans le menu dès qu'il tient ton dossier.</p>

<h3>Ce qui l'aide vraiment</h3>
<ul>
<li><b>Le justificatif de chaque achat</b> (la photo ou le PDF de la facture) : sans lui, il ne peut pas récupérer ta TVA.</li>
<li><b>Tes paiements à jour</b> : ce qui est encaissé et ce qui est payé.</li>
<li><b>Les mois clôturés</b> : il sait que ces chiffres-là ne bougeront plus (voir <a href="#/aide/cloture">Clôturer un mois</a>).</li>
</ul>
<p>Les numéros de compte proposés ne sont qu'une proposition : ils suivent l'usage du plan comptable tunisien, mais chaque cabinet a ses habitudes. <em>À VÉRIFIER avec ton comptable.</em></p>

<h3>Arrêter</h3>
<p>« Arrêter le mandat… », dans le même onglet : il ne voit plus tes livres à partir de ce jour. Ce qu'il a déjà validé reste validé.</p>`
    },
    {
      id: 'cloture', title: 'Clôturer un mois', sub: 'Promettre à ton comptable que le passé ne bougera plus',
      body: `
<p>Voici ce qui se passe sans clôture. Tu déclares la TVA de mars. Trois semaines plus tard, tu retrouves une facture d'achat de mars au fond d'un tiroir et tu la saisis à sa vraie date. La TVA de mars vient de changer. Ton comptable a déclaré l'ancien chiffre, personne ne le sait, et vous le découvrirez peut-être des années plus tard.</p>
<p><b>Clôturer un mois, c'est le figer.</b> Après ça, aucune pièce datée de ce mois ne peut plus être créée, modifiée ou supprimée : ni facture, ni achat, ni paiement, ni mouvement de trésorerie, ni bulletin de paie. C'est ce qui permet de dire à ton comptable « voilà mars, il est complet, il ne bougera plus ».</p>

<h3>Quand clôturer</h3>
<p>Une fois le mois terminé <b>et</b> tout saisi : tes factures émises, les achats reçus, les paiements encaissés et versés, les bulletins établis. En pratique, une à deux semaines après la fin du mois — le temps que les dernières factures d'achat arrivent. SkanFact te le rappelle dans « À faire » dès qu'un mois terminé depuis dix jours n'est toujours pas clôturé.</p>
<p>Les mois se clôturent <b>dans l'ordre</b>, du plus ancien au plus récent. Le mois en cours ne se clôture jamais : il lui reste des pièces à venir.</p>

<h3>Ce que SkanFact vérifie avant</h3>
<p>Au moment de clôturer, l'application te montre ce qui mériterait d'être réglé : une facture restée en brouillon (elle n'a pas de numéro et n'apparaît dans aucun journal), un achat sans justificatif (ton comptable ne pourra pas en récupérer la TVA), un mouvement de trésorerie non pointé, un bulletin de paie manquant, un stock négatif.</p>
<p><b>Rien de tout cela ne t'empêche de clôturer.</b> Ces points sont là pour que tu les voies, pas pour te bloquer. Un mois clôturé avec deux justificatifs manquants signalés vaut mieux qu'un mois jamais clôturé parce que l'application faisait la difficile.</p>

<h3>Et si j'ai oublié quelque chose ?</h3>
<p>Deux façons de t'en sortir, et la première est presque toujours la bonne :</p>
<ul>
<li><b>Sans toucher au passé.</b> Une facture client à corriger ? Un avoir, daté d'aujourd'hui — c'est de toute façon la seule façon correcte de corriger une facture émise. Une facture d'achat oubliée ? Saisis-la à la date d'aujourd'hui et signale-le à ton comptable, il saura la rattacher au bon exercice.</li>
<li><b>En rouvrant la période.</b> Comptabilité → Clôtures → Rouvrir. Il faut écrire un motif, et la réouverture s'inscrit dans le journal. <b>Préviens ton comptable avant</b> : les chiffres qu'il a reçus vont changer, et s'il a déjà déposé la déclaration du mois, il devra peut-être la corriger. <em>À VÉRIFIER avec lui</em> selon ce qui a déjà été déposé.</li>
</ul>

<h3>Le journal des clôtures</h3>
<p>Chaque clôture et chaque réouverture y figure, avec le jour, la personne qui l'a faite et le motif. C'est la ligne qu'on relit le jour où un chiffre a bougé après un envoi. Rien ne s'en efface.</p>

<h3>Si vous êtes deux sur le même dossier</h3>
<p>Une clôture vaut pour toute l'entreprise, tout de suite : si ton associé clôture mars, ton écran refuse lui aussi les pièces de mars. Mettez-vous d'accord sur qui clôture — comme pour l'émission des factures.</p>`
    },
    {
      id: 'declarations', title: 'Les déclarations sociales', sub: 'CNSS trimestrielle, déclaration d\'employeur',
      body: `
<p>Employer quelqu'un crée deux obligations qui reviennent : la <b>déclaration CNSS</b>, tous les trimestres, et la <b>déclaration annuelle d'employeur</b>, une fois par an. Aucune des deux ne se rappelle à toi : la CNSS ne relance pas, elle pénalise.</p>
<p>SkanFact <b>ne dépose rien</b> et ne se connecte à aucune administration. Il prépare le tableau, te rappelle la date, et te laisse recopier ou envoyer. C'est volontaire : une application qui déposerait à ta place devrait être maintenue à chaque changement de formulaire, et se tromperait un jour sans que tu le saches.</p>
<h3>La CNSS, tous les trimestres</h3>
<p>Onglet <b>Paie → Déclarations</b>, choisis le trimestre. Un salarié par ligne, avec :</p>
<ul>
  <li>son <b>assiette</b> — le brut soumis à cotisation sur les trois mois ;</li>
  <li>la <b>part salarié</b>, déjà retenue sur ses bulletins ;</li>
  <li>la <b>part employeur</b> et l'<b>accident du travail</b>, à ta charge.</li>
</ul>
<p>Le <b>total est ce que tu verses à la CNSS</b>, les deux parts confondues. Un matricule CNSS manquant sur une fiche est signalé sous le tableau : la déclaration ne peut pas partir sans lui.</p>
<p>Échéance usuelle : le 15 du mois suivant la fin du trimestre — le jour se règle dans le <a href="#/compta">calendrier fiscal</a>, et la Paie le lit au même endroit. <em>À VÉRIFIER avec ton comptable.</em></p>
<h3>Le fichier à déposer</h3>
<p>Un trimestre <b>terminé</b>, <b>« Fabriquer le fichier CNSS… »</b> écrit le fichier de télédéclaration des salaires : sur le portail de la CNSS, tu le déposes au lieu de taper chaque salarié. Il porte le nom que la CNSS exige — <b>ne le renomme pas</b>, le portail refuserait un autre nom.</p>
<p>Il a besoin de ton <b>matricule d'employeur</b> et de ton <b>code d'exploitation</b> (Réglages → Entreprise), et du <b>numéro d'assuré</b> de chaque salarié. Tant qu'il en manque un, il ne sort pas : la ligne le dit, avec le bouton qui ouvre la bonne fiche. Une identité reprise du nom de la fiche ou un CIN vide ne bloquent pas, ils se signalent. Sur le portail, vérifie que le nombre de salariés et le total sont ceux du tableau avant de valider. <em>À VÉRIFIER : la première fois, avec ton comptable.</em></p>
<h3>La déclaration annuelle d'employeur</h3>
<p>Elle porte sur <b>deux choses distinctes</b>, et c'est la source de confusion la plus fréquente :</p>
<ol>
  <li>Les <b>salaires</b> que tu as versés : brut annuel, CNSS retenue, impôt retenu, net versé, par salarié.</li>
  <li>Les <b>retenues à la source pratiquées sur des fournisseurs</b> — honoraires d'un comptable, d'un avocat, loyers. Tu as gardé une part de leur facture et tu la reverses au Trésor à leur place.</li>
</ol>
<p>Pour cette seconde partie, tu dois remettre à chaque fournisseur une <b>attestation de retenue</b>, sinon il ne peut pas la déduire de son propre impôt — et il te la réclamera. Les attestations manquantes sont comptées ici et rappelées dans « À faire ».</p>
<h3>Le rappel</h3>
<p>Dès qu'un salarié existe, l'échéance CNSS s'allume toute seule dans ton <a href="#/compta">calendrier fiscal</a>, et les déclarations dues remontent dans « À faire » sur l'accueil — en rouge si l'échéance est passée.</p>
<p>Quand tu as déposé, clique <b>« Marquer déposée »</b>. Ça ne fait rien d'autre que faire taire le rappel : c'est un pense-bête, pas un accusé de réception.</p>
<h3>Ce qu'il faut savoir</h3>
<p>Ces chiffres sont l'arithmétique exacte de tes bulletins, pas une déclaration officielle. La forme du formulaire, les dates, les modalités de dépôt et les éventuelles exonérations (contrats CIVP, Karama, saisonniers — réglées dans Barèmes) relèvent de ton comptable. <em>Fais-lui vérifier les premières déclarations, comme les premiers bulletins.</em></p>`
    },
    {
      id: 'lecture', title: 'Lire une facture d\'achat au lieu de la saisir', sub: 'La facture électronique, la photo lue par l\'IA, et ce qui part',
      body: `
<p>Saisir une facture fournisseur prend deux minutes ; en saisir trente en fin de mois prend une soirée. Dans un achat neuf, SkanFact te demande d'abord <b>comment arrive cette pièce</b>, le plus rapide en premier. Tu peux aussi glisser le fichier sur la page.</p>
<h3>La facture électronique : le plus sûr</h3>
<p>Le fichier XML d'El Fatoora : <b>Lire une e-facture</b> le lit sans l'IA — rien ne part hors de Tunisie —, et tout se remplit au millime : le fournisseur, le numéro, les dates, chaque ligne, la TVA et le timbre. Voir <a href="#/aide/achats">Tes achats et tes dépenses</a>.</p>
<h3>La photo ou le PDF, lus par l'IA</h3>
<p><b>Lire avec l'IA</b> lit une photo ou un PDF de facture avec l'IA de Claude (Anthropic). <b>Elle se demande à chaque pièce</b> : l'image part hors de Tunisie, seulement si tu dis oui, avec ce qui y est écrit : le fournisseur, les montants, souvent ton nom et ton matricule. Rien d'autre de SkanFact ne part : ni ta liste de clients, ni tes comptes, ni tes autres pièces. Anthropic dit effacer sa copie sous 30 jours. Réponds « Non : la joindre et saisir à la main », et la pièce est jointe sans rien envoyer à l'IA.</p>
<p>Note quand même que la facture d'un fournisseur porte son nom, son matricule et des montants : si un achat est confidentiel, saisis-le à la main.</p>
<h3>Tu vérifies avant que la pièce se remplisse</h3>
<p>Ce que l'IA a compris s'affiche <b>case par case</b> : tu corriges ce qui est mal lu, tu valides, et l'écran d'achat se remplit. Tu peux encore tout changer avant d'enregistrer, et la photo reste jointe comme justificatif. L'application ne remplit jamais une pièce sans que tu l'aies relue.</p>
<h3>Couper la lecture par l'IA</h3>
<p><b>Réglages → Confidentialité → Lecture des factures d'achat par l'IA</b> la coupe : elle ne se propose plus, et les pièces se joignent et se saisissent à la main.</p>
<h3>Confier la saisie à ton comptable</h3>
<p>Si un cabinet tient ton dossier, <b>Confier au cabinet</b> lui envoie la photo dans votre conversation : c'est lui qui la saisit.</p>
<h3>Conseils de photo</h3>
<p>À plat, bien éclairé, la facture entière dans le cadre, sans ombre portée. Un PDF est encore mieux qu'une photo quand le fournisseur en envoie un.</p>`
    },
    {
      id: 'series', title: 'Savoir qui a quoi : numéros de série et garanties', sub: 'Parc client, fin de garantie, occasion de vente',
      body: `
<p>Le stock te dit <em>combien</em> il t'en reste. Les numéros de série te disent <em>lesquels</em>, et surtout <b>où ils sont</b>. Pour du matériel garanti, c'est la différence entre « je vais regarder dans mes factures » et « votre serveur est chez vous depuis mars 2024, il est garanti jusqu'en mars 2027 ».</p>
<h3>Quels articles suivre</h3>
<p>Du matériel identifiable et garanti : serveur, ordinateur, pare-feu, imprimante. Pas des consommables : on ne suit pas des câbles un par un.</p>
<p><b>Catalogue → Modifier</b> un article déjà suivi en stock → coche <b>« Suivre chaque unité par son numéro de série »</b>, et indique la durée de garantie que tu accordes.</p>
<h3>Le cycle d'une unité</h3>
<ol>
  <li><b>Entrée.</b> Page Stock → onglet <b>Numéros de série</b> → « + Entrée de numéros ». Un numéro par ligne : tu peux les coller depuis le bon de livraison de ton fournisseur. Les doublons sont refusés.</li>
  <li><b>Sortie.</b> Depuis la facture ou le bon de livraison, menu <b>« Plus ▾ » → « Numéros de série livrés »</b>. Tu coches les unités effectivement parties. Leur garantie démarre à la date du document.</li>
  <li><b>Après.</b> Elles apparaissent dans le <b>parc</b> du client, sur sa fiche, et dans la page <b>Garanties</b>.</li>
</ol>
<p>Si tu décoches une unité, elle revient en stock : rien n'est irréversible.</p>
<h3>La garantie court de la livraison</h3>
<p>Pas de ton achat. C'est la date qui compte pour le client, et c'est celle-là que SkanFact retient. Une unité encore en stock n'a donc pas de garantie en cours : elle n'est chez personne.</p>
<h3>Les deux comptes doivent concorder</h3>
<p>Le stock en quantité et le stock en numéros racontent la même histoire. Quand ils divergent — trois en stock, un seul numéro disponible — c'est qu'un numéro n'a pas été saisi à l'entrée, ou pas attribué à la sortie. SkanFact le signale en tête de l'onglet.</p>
<p>Ce n'est pas grave pour tes chiffres : la comptabilité s'appuie sur les quantités, pas sur les numéros. Mais tant que l'écart dure, tu ne peux pas répondre à « où est passée cette machine ? ».</p>
<h3>La page Garanties : la partie qui rapporte</h3>
<p>Elle range les garanties qui finissent dans les 30, 60, 90, 180 ou 365 prochains jours (60 par défaut, comme l'accueil) : <b>à proposer</b>, <b>déjà proposées</b>, et ce qui est <b>hors garantie</b> sans contrat.</p>
<p>Une fin de garantie n'est pas une mauvaise nouvelle, c'est une <b>occasion</b> : c'est le moment naturel de proposer un contrat de maintenance, et le client n'y pense presque jamais tout seul. « Proposer un contrat » prépare un contrat de maintenance à son nom, une ligne par appareil (son numéro, et le jour où la maintenance prend le relais) ; tu donnes le prix. Un client qui a plusieurs appareils reçoit <b>une seule</b> proposition, et tu choisis lesquels. Tu préfères un devis ? Il est dans le menu de la ligne.</p>
<p>Une fois la proposition enregistrée, l'appareil passe dans « Déjà proposées » avec la pièce et son état : ni la page ni l'accueil ne te la redemandent. Si la pièce est annulée, l'appareil revient à proposer.</p>
<p>Un client appelle avec une panne ? Tape le numéro de série, l'article ou son nom dans la recherche : la page dit s'il est encore garanti, jusqu'à quand, ou depuis quand il ne l'est plus.</p>
<p>Appeler deux mois avant vaut beaucoup mieux qu'expliquer, après la panne, que ce n'est plus couvert. Les fins de garantie à proposer remontent aussi dans « À faire » sur l'accueil, et sur la fiche du client (onglet « Matériel installé »).</p>
<h3>Ce que cette page ne fait pas</h3>
<p>Pas de gestion de retours SAV, pas d'historique d'interventions par machine. Si le besoin vient, il se rajoutera — pour l'instant, savoir <b>qui a quoi, jusqu'à quand, et ce qu'on lui a proposé</b> couvre l'essentiel.</p>`
    },
    {
      id: 'immobilisations', title: 'Ce que tu gardes : les immobilisations', sub: 'Amortissement, valeur nette comptable, cession',
      body: `
<p>Trois onglets : <b>Tableau des amortissements</b>, <b>À immobiliser</b> (les lignes d'achat qui attendent leur fiche), <b>Sorties et cessions</b>.</p>
<p>Une rame de papier se consomme : c'est une charge, tu la déduis en entier l'année où tu l'achètes. Un ordinateur reste : tu le déduis un peu chaque année, pendant sa durée d'usage. C'est tout l'objet de cette page, et ce n'est pas une subtilité de comptable — c'est ce qui fait qu'une année où tu investis beaucoup ne ruine pas ton résultat, et qu'une année où tu n'investis rien ne le gonfle pas artificiellement.</p>
<h3>Ce qui est une immobilisation</h3>
<p>Un bien durable qui reste dans l'entreprise et lui sert plusieurs années : ordinateur, serveur, véhicule, mobilier, outillage, agencement du local, logiciel acheté. En dessous d'un certain montant, l'usage est de passer directement en charge — <em>à VÉRIFIER avec ton comptable, ce seuil dépend de la réglementation en vigueur.</em></p>
<h3>Le chemin normal</h3>
<ol>
  <li>Tu saisis la facture du fournisseur dans <b>Achats</b> et tu mets la ligne concernée en destination <b>« immobilisation »</b>.</li>
  <li>Elle apparaît dans l'onglet <b>« À immobiliser »</b> de cette page, avec un compteur dans la barre latérale.</li>
  <li>Tu cliques « Créer la fiche », tu choisis la famille et la durée, et le plan d'amortissement se calcule.</li>
</ol>
<p>SkanFact ne crée jamais la fiche tout seul, et c'est volontaire : la durée d'amortissement est une <b>décision</b>, pas une donnée qu'on lit sur une facture. Mais attention — <b>tant qu'une ligne reste en attente, elle n'est déduite nulle part</b> : ni en charge (elle est en immobilisation), ni en amortissement (il n'y a pas de plan). C'est la raison du compteur.</p>
<h3>Comment le calcul est fait</h3>
<p>Amortissement <b>linéaire</b> : la valeur est divisée par le nombre d'années, à parts égales. Avec une nuance qui surprend souvent : la première année est réduite au <b>prorata des jours</b> d'utilisation. Un ordinateur de 2 400 DT amorti sur trois ans mais mis en service le 1er juillet ne donne pas 800 DT la première année, mais 400 — et il reste 400 DT à amortir sur un quatrième exercice. C'est pour ça qu'un bien « sur trois ans » apparaît sur quatre lignes.</p>
<p>La dernière annuité absorbe les arrondis, pour que la valeur nette comptable tombe exactement à zéro et pas à trois millimes près.</p>
<h3>La valeur nette comptable</h3>
<p>C'est ce que le bien vaut encore <b>dans tes comptes</b> : prix d'achat moins tout ce qui a déjà été amorti. Deux malentendus fréquents :</p>
<ul>
  <li>Ce n'est pas sa valeur de revente. Un ordinateur amorti à zéro se vend encore ; une voiture peut valoir moins que sa VNC.</li>
  <li>Ce n'est pas de l'argent. La dotation est une charge qui ne sort rien de ta banque — tu as payé une fois, tu déduis plusieurs fois. C'est pour ça que ton résultat et ta trésorerie ne racontent jamais tout à fait la même histoire.</li>
</ul>
<h3>Quand le bien s'en va</h3>
<p>Vendu, mis au rebut, volé : depuis la fiche du bien, bouton « Sortir du patrimoine ». SkanFact amortit jusqu'au jour de la sortie, puis compare le prix obtenu à la valeur nette comptable de ce jour-là. Au-dessus, c'est une <b>plus-value</b> ; en dessous, une <b>moins-value</b>. Pour un bien mis au rebut, mets zéro : toute la VNC restante part en moins-value.</p>
<p><em>À VÉRIFIER avec ton comptable : une plus-value de cession est en principe imposable, une moins-value déductible, et il existe des régimes particuliers.</em></p>
<h3>Ce que ça change ailleurs dans l'app</h3>
<ul>
  <li><b>Comptabilité → TVA à payer</b>, au panneau « Résultat simplifié » : la dotation de l'année est retirée du résultat. Sans elle, l'année d'un gros investissement paraissait excellente.</li>
  <li><b>Marges → Seuil de rentabilité</b> : la dotation compte parmi tes charges fixes. Elle tombe que tu vendes ou non.</li>
  <li><b>Trésorerie</b> : rien. C'est normal — un amortissement ne sort aucun argent.</li>
</ul>
<h3>Ce que cette page ne fait pas</h3>
<p>Pas d'amortissement dégressif, pas de composants, pas de réévaluation, pas de crédit-bail. Ce sont des cas qui se traitent avec un comptable, pas dans un tableau. Et le tableau produit ici est un <b>outil de suivi</b> : c'est ton comptable qui établit les comptes annuels.</p>`
    },
    {
      id: 'statistiques', title: 'Lire tes statistiques', sub: 'Ce que les chiffres disent, et ce qu\'ils ne disent pas',
      body: `
<p>La page <b>Statistiques</b> ne sert pas à ta déclaration — ça, c'est Comptabilité. Elle sert à décider : où mettre ton énergie le mois prochain.</p>
<h3>Quatre chiffres en haut</h3>
<p><b>Vendu HT</b> (tes factures et tes tickets de caisse, avoirs déduits), <b>Encaissé</b> (l'argent entré sur la période, avec ce qu'on te doit encore aujourd'hui), <b>Marge estimée</b> (ce que tes ventes te laissent une fois retiré le coût de ce que tu as vendu, le calcul de la page Marges) et <b>Acheté HT</b> (tes factures d'achat et dépenses). Un clic sur un chiffre ouvre l'onglet qui le détaille.</p>
<h3>Choisir la période</h3>
<p>À droite des onglets : une année entière, un trimestre ou un mois. Tout suit ce choix, sauf « Ce qu'on te doit » (qui regarde toujours ce qui reste dû aujourd'hui, quelle que soit la date des factures).</p>
<h3>La comparaison à l'an dernier</h3>
<p>La petite flèche sous chaque chiffre le compare à la <b>même période l'année précédente</b>, jamais au mois d'avant. Comparer janvier à décembre ne veut rien dire : décembre est presque toujours plus chargé. Comparer janvier à janvier, oui. La flèche des achats reste grise : acheter plus n'est ni bien ni mal.</p>
<p>Sur le graphique, les barres grises derrière sont l'année précédente. Les creux qui reviennent au même moment chaque année, c'est ta saisonnalité : le bon moment pour prospecter, c'est deux mois avant le creux, pas pendant.</p>
<h3>Ventes : factures et comptoir</h3>
<p>Le chiffre d'affaires se coupe entre tes factures et tes tickets de caisse, chacun avec son <b>panier moyen</b> : celui d'un ticket et celui d'une facture de chantier ne se mélangent pas. Dessous, ce qui se vend le mieux et tes meilleurs clients. L'objectif annuel se règle ici même, avec « Se fixer un objectif… » : la barre montre où tu en es, le petit trait où tu devrais en être aujourd'hui.</p>
<h3>Devis : ce qu'ils deviennent, et pourquoi on refuse</h3>
<p>Le taux d'acceptation ne compte que les devis <b>tranchés</b> : un devis encore en attente ne le fait pas baisser. Si beaucoup expirent sans réponse, le problème est rarement le prix — c'est qu'il a manqué une relance. Le motif que tu notes quand un client refuse (« Trop cher », « Un concurrent »…) se range dans « Pourquoi les clients refusent » : plusieurs « trop cher » disent quelque chose, mais regarde ta marge avant de baisser tes prix.</p>
<h3>Clients : ce qu'on te doit</h3>
<p>C'est le tableau le plus important de la page. Un impayé de moins de 30 jours se règle par un rappel ; au-delà de 90 jours, les chances de récupérer baissent fortement et il faut passer à l'écrit, en gardant une trace. Regarde-le une fois par semaine. Dessous : les nouveaux clients, les <b>endormis</b> (des gens qui t'ont déjà fait confiance et dont plus rien ne sort : les rappeler coûte moins cher que de trouver un inconnu), et qui paie vite ou tard. Surveille aussi la <b>concentration</b> : si ton premier client pèse plus de la moitié de ton chiffre d'affaires, son départ te met en difficulté.</p>
<h3>Achats : chez qui, et pour quoi</h3>
<p>Tes achats de la période, hors taxes, par fournisseur puis par catégorie. Un avoir fournisseur vient en moins ; un acompte versé n'y est pas, sa facture le reprend. Une catégorie sur chaque dépense rend ce tableau utile — et aide ton comptable.</p>
<h3>Ce que ces chiffres ne disent pas</h3>
<p>La marge estimée n'est pas ton bénéfice : ton loyer, tes salaires et tes autres frais fixes n'y sont pas. Le résultat se lit en Comptabilité, et le point mort dans Marges. Un mois record en ventes peut aussi être un mauvais mois en trésorerie si personne ne paie : garde un œil sur « Encaissé » et sur ce qu'on te doit.</p>`
    },
    {
      id: 'achats', title: 'Tes achats et ta TVA déductible', sub: 'L\'autre moitié de ta comptabilité',
      body: `
<p>Jusqu'à la version 3.0, SkanFact ne connaissait que ton argent qui rentre. Il connaît maintenant celui qui sort. C'est la brique qui manquait sous tout le reste : sans les achats, impossible de récupérer ta TVA, de connaître ta marge réelle, ni de savoir ce que tu auras sur ton compte le mois prochain.</p>
<h3>Fournisseur, facture d'achat, dépense</h3>
<p>Un <b>fournisseur</b> est une fiche, comme un client : raison sociale, matricule, contact, RIB, et le <b>délai de paiement</b> qu'il t'accorde. Ce délai se reporte tout seul sur chaque achat que tu saisis chez lui.</p>
<p>Une <b>facture d'achat</b> est une vraie facture, avec un numéro et de la TVA. Attention : <b>le numéro et la date sont les siens, pas les tiens</b>. Recopie-les exactement tels qu'ils sont écrits sur le papier — c'est la référence que ton comptable utilisera pour retrouver la pièce.</p>
<p>Une <b>dépense</b> est tout ce qui n'a pas de facture détaillée : carburant, restaurant, frais bancaires, abonnement. La saisie est la même, en plus court.</p>
<h3>L'avoir et l'acompte</h3>
<p>Un <b>avoir fournisseur</b> est ce que ton fournisseur te rend : une marchandise retournée, un rabais accordé après coup, une erreur sur sa facture. Saisis-le comme une facture ordinaire, en choisissant « Avoir fournisseur » dans le champ Nature, et <b>tape les montants en positif</b> — c'est l'application qui les compte en moins, partout où il faut.</p>
<p>Le plus simple est de le créer depuis la facture concernée : ouvre-la, clique « Actions », puis « Saisir un avoir sur cette pièce ». Il arrive déjà rattaché, et le reste à payer de la facture baisse d'autant. Si l'avoir arrive sans facture en face — un rabais de fin d'année, par exemple — laisse le rattachement vide : c'est un crédit que tu as chez ce fournisseur, la page Achats le montre « à imputer » et « À faire » te le rappelle jusqu'à ce que tu le déduises d'une facture. S'il te <b>rembourse</b> ce crédit au lieu de le déduire, ouvre l'avoir et clique « Remboursement reçu… » : l'argent entre en banque, l'avoir passe « remboursé », et il n'est plus rien à imputer.</p>
<p>Un <b>acompte versé</b> est l'argent que tu paies à la commande, avant d'avoir reçu la facture. Ce n'est pas encore une charge : c'est une avance, de l'argent que ton fournisseur te doit en marchandise ou en travail. Rattache-le à la facture quand elle arrive, et l'application solde l'avance toute seule.</p>
<p><em>Le compte d'avances proposé (409) et le traitement de la TVA sur un acompte : À VÉRIFIER avec ton comptable.</em></p>
<h3>La destination de chaque ligne</h3>
<p>C'est le champ qui a l'air le moins utile aujourd'hui et qui comptera le plus demain. Trois choix :</p>
<ul>
  <li><b>Charge</b> : consommé tout de suite. Fournitures, loyer, carburant, sous-traitance. C'est le cas le plus fréquent.</li>
  <li><b>Stock</b> : de la marchandise achetée pour être revendue. Elle sortira du stock quand tu la vendras.</li>
  <li><b>Immobilisation</b> : du matériel qui reste dans l'entreprise plus d'un an — ordinateur, climatiseur, véhicule, mobilier. Il ne se déduit pas d'un coup : il s'amortit sur plusieurs années.</li>
</ul>
<p>Ce champ est lu par le <b>stock</b> et par les <b>immobilisations</b> : une ligne « stock » entre en stock à la date de l'achat, une ligne « immobilisation » attend sa fiche dans Immobilisations → À immobiliser. Une ligne mal rangée, c'est une déduction qui n'arrive jamais.</p>
<h3>La TVA déductible</h3>
<p>La TVA que tu as payée à tes fournisseurs se <b>déduit</b> de celle que tu as facturée à tes clients. Tu ne reverses à l'État que la différence. C'est pour ça qu'il faut tout saisir : chaque facture d'achat oubliée, c'est de la TVA payée deux fois.</p>
<p>Trois conditions, et elles sont strictes : il faut une <b>facture en bonne et due forme</b> (pas un ticket), au nom de <b>ton entreprise</b> avec son matricule, et une dépense <b>professionnelle</b>. La case « déductible » est cochée par défaut ; décoche-la pour les cas où la loi l'interdit — voiture de tourisme, cadeaux, frais de réception. <em>Quels cas exactement, et à quelles conditions : À VÉRIFIER avec ton comptable.</em></p>
<h3>La retenue à la source, dans l'autre sens</h3>
<p>Tu connais déjà la retenue que <b>tes clients</b> te prélèvent. Il existe la symétrique : quand tu paies certains prestataires — comptable, avocat, consultant — c'est <b>toi</b> qui dois retenir un pourcentage et le reverser au fisc à leur place.</p>
<p>Concrètement : tu paies moins que le montant de sa facture, et tu lui remets une <b>attestation</b> qui prouve que tu as versé la différence au Trésor. Sans cette attestation, il ne peut pas la déduire de son propre impôt — et il te la réclamera. Le panneau « À faire » de l'accueil te rappelle celles que tu dois.</p>
<p><b>La retenue naît le jour où tu paies</b>, pas le jour de la facture : tant que tu n'as rien versé, tu n'as rien retenu. SkanFact la compte donc dans la déclaration du mois du <b>règlement</b> — une facture de mars payée en mai se déclare avec mai —, au prorata de ce que chaque règlement verse, et le règlement qui solde la facture prend le reste. Une facture pas encore payée n'apparaît ni dans les retenues à reverser, ni dans les attestations à remettre ; son compte fournisseur porte le montant complet, retenue comprise, jusqu'au paiement. <em>À VÉRIFIER avec ton comptable.</em></p>
<p><em>Qui doit retenir, sur quelles prestations et à quel taux : À VÉRIFIER avec ton comptable avant d'appliquer quoi que ce soit.</em> Dans le doute, laisse « Aucune ».</p>
<h3>Le justificatif</h3>
<p>Chaque achat accepte une pièce jointe. Photographie ou scanne la facture du fournisseur et joins-la. Sans justificatif, en cas de contrôle, ni la charge ni la TVA ne sont admises : la dépense existe dans tes comptes mais pas aux yeux du fisc.</p>
<h3>La facture électronique d'un fournisseur</h3>
<p>Avec El Fatoora, tes fournisseurs t'envoient leur facture en fichier <b>.xml</b> (au format TEIF). Dans un achat neuf, clique « Lire une e-facture… » et choisis ce fichier : SkanFact lit le fournisseur (reconnu par son matricule), le numéro, les dates, chaque ligne, la TVA et le timbre, <b>sans l'IA</b> — rien ne part hors de Tunisie —, et recompte chaque montant. Tu relis ce qui a été lu, puis l'achat se remplit et le fichier est joint comme justificatif. Un fournisseur inconnu se crée d'un clic, avec l'adresse que porte sa facture ; un avoir se rattache à la facture qu'il corrige quand elle est déjà dans tes achats.</p>
<p>La <b>destination</b> de chaque ligne (charge, stock, immobilisation) et la catégorie restent à choisir : une facture ne dit pas ce que tu fais de ce que tu as acheté. <em>Qu'un fichier non signé ne vaut pas la facture validée par la TTN, et ce qu'il faut garder en cas de contrôle : À VÉRIFIER avec ton comptable.</em></p>
<h3>Le panneau « À payer »</h3>
<p>En haut de la page Achats : ce que tu dois, à qui, pour quand. C'est l'exact pendant de la page Relances, mais côté sortant. Les retards sont en tête et en orange.</p>
<p>Regarde-le en même temps que ton « reste à encaisser » : si tu dois 4 000 DT la semaine prochaine et qu'on te doit 6 000 DT sans date, tu as un problème de trésorerie même si ton entreprise est rentable. C'est la première cause de faillite des petites entreprises en bonne santé.</p>
<h3>Ta routine, complétée</h3>
<ul>
  <li><b>À réception de chaque facture fournisseur</b> : saisis-la tout de suite et joins la photo. Cinq minutes maintenant valent une soirée entière en fin de trimestre.</li>
  <li><b>Chaque semaine</b> : pointe ton relevé bancaire dans les deux sens — encaissements clients et règlements fournisseurs.</li>
  <li><b>Chaque mois</b> : vérifie que rien ne traîne dans « À payer », et remets les attestations de retenue que tu dois.</li>
</ul>`
    },
    {
      id: 'licence', title: 'Ton abonnement', sub: 'L\'essai, les deux offres, et ce qui se passe à l\'échéance',
      body: `
<p>SkanFact se paie par un abonnement, <b>par entreprise</b> — jamais par utilisateur : toute ton équipe y travaille pour le même prix. Tout se règle dans <b>Réglages → Abonnement</b>, que voient le propriétaire et un administrateur ; les autres rôles voient l'état de l'abonnement, et qui le règle.</p>
<h3>L'essai</h3>
<p>Une entreprise neuve a <b>trente jours d'essai</b>, tout ouvert, sans carte bancaire. La pastille en bas de la barre de gauche dit combien de jours il reste ; elle passe à l'orange la dernière semaine.</p>
<h3>Les deux offres</h3>
<p><b>Essentiel</b> et <b>Complet</b>, chacune à l'année ou au mois. Complet comprend en plus la <b>paie</b> et la <b>comptabilité complète</b>, et davantage de caisses et d'établissements. La TVA, les déclarations, les clôtures et ce que lit ton comptable sont dans les deux : une obligation légale ne se vend pas en option. Les prix du jour et ce que chaque offre comprend sont dans l'onglet : c'est lui qui fait foi. Une entreprise venue par son cabinet comptable a une remise sur ses premières factures ; l'onglet dit laquelle, et jusqu'à quand.</p>
<p>Avec Essentiel, ce que tu as déjà dans la paie ou la comptabilité complète ne disparaît pas : tout s'y lit, s'imprime, s'exporte et se corrige ; seul ce qui est nouveau attend l'offre Complet.</p>
<h3>S'abonner</h3>
<p>Dans l'onglet, <b>Choisir mon offre</b>, puis l'offre et sa périodicité : SkanFact prépare ta facture, qui arrive dans « Tes factures » du même onglet, et un e-mail te prévient. Tu la règles en ligne quand c'est proposé, ou par virement ou par chèque — les coordonnées sont sur la facture. La période payée part de la fin de ton essai : aucun jour ne se perd.</p>
<h3>À l'échéance</h3>
<p>Un rappel part par e-mail avant l'échéance. Après elle, l'entreprise a quelques jours de grâce où tout marche encore ; l'onglet dit combien, et le jour où elle passera en <b>lecture seule</b>. Ton offre choisie, l'entreprise reste ouverte tant que ta facture n'est pas partie, puis sept jours pour la régler.</p>
<h3>La lecture seule : jamais tes données en otage</h3>
<p>Ce qui se ferme, c'est la <b>création de pièces nouvelles</b> : émettre une facture, ouvrir la caisse, un nouveau devis, un nouvel achat, un nouveau bulletin. Le reste reste ouvert : lire, imprimer, exporter, corriger une pièce existante, noter un paiement sur une facture émise, ce que la loi demande pour ce qui existe déjà (la clôture, les déclarations), parler à ton comptable — et payer, pour tout rouvrir.</p>
<h3>Renouveler, ou arrêter</h3>
<p>Quinze jours avant la fin d'une période payée, <b>Renouveler maintenant</b> reprend la même offre. <b>Ne pas renouveler</b>, en bas de l'onglet, laisse l'abonnement aller au bout de la période payée, puis l'entreprise passe en lecture seule ; tu peux le reprendre d'un clic jusque-là. Pour changer d'offre en cours de période, écris à <b>contact@skanfact.tn</b>.</p>`
    },
    {
      id: 'donnees', title: 'Tes données : où elles sont, et comment les reprendre', sub: 'Les sauvegardes de chaque nuit, la copie complète, tes appareils',
      body: `
<p>Tes données vivent sur le <b>serveur de SkanFact</b>, hébergé en France (conforme au RGPD) — pas sur ton ordinateur. Fermer l'onglet, changer d'ordinateur ou perdre ton téléphone ne les emporte pas : tu te reconnectes, elles sont là.</p>
<p class="small muted">Tu ne sais pas dans quelle page des Réglages un réglage a été rangé ? <b>Ne cherche pas : tape son nom</b> dans le champ de recherche, en haut de la page des Réglages. Il t'emmène directement dessus.</p>
<h3>Les sauvegardes de chaque nuit</h3>
<p>SkanFact copie toutes les données <b>chaque nuit</b>, garde les dernières nuits, et de quoi revenir à n'importe quelle <b>minute</b> des derniers jours. <b>Réglages → Sauvegardes</b> dit ce que la surveillance du serveur a vu : la dernière copie de la nuit, la copie de secours dans un second lieu, le dernier essai de restauration. Une copie qui a échoué s'y dit aussi.</p>
<h3>Revenir en arrière</h3>
<p><b>Demander de revenir en arrière…</b>, dans le même panneau, efface tout ce qui a été fait après la minute choisie : ça ne se fait pas d'un clic. Ta demande part au support ; l'équipe SkanFact fait d'abord un essai, qui ne change rien et nomme les pièces numérotées qui disparaîtraient, puis te le dit. Seuls le propriétaire et un administrateur la demandent.</p>
<h3>Une copie complète, chez toi</h3>
<p><b>Toutes les données de l'entreprise → Télécharger toutes les données</b> (même onglet) enregistre une copie de tout ce que l'entreprise contient, dans un format ouvert : un fichier que tu ranges où tu veux, lisible sans SkanFact. Le propriétaire et un administrateur la demandent quand ils veulent, y compris en lecture seule : jamais de données en otage.</p>
<h3>Ton compte et tes appareils</h3>
<p><b>Réglages → Compte</b> : ton adresse, ton mot de passe, et la double authentification. Un mot de passe oublié se refait depuis la page de connexion. <b>Tes appareils</b>, dans le même onglet, liste les ordinateurs et téléphones où ton compte est ouvert : un appareil perdu ou volé s'y retire.</p>`
    },
    {
      id: 'gestion', title: 'Bien gérer sa première entreprise', sub: 'Les réflexes qui évitent les mauvaises surprises',
      body: `
<p>Ces conseils ne sont pas du logiciel, mais ils comptent plus que n'importe quel bouton.</p>
<h3>Sépare ton argent</h3>
<p>Un compte bancaire pour l'entreprise, un autre pour toi. Verse-toi une somme régulière plutôt que de piocher. Sans cette séparation, tu ne sauras jamais si ton entreprise gagne de l'argent.</p>
<h3>Ce qui est encaissé n'est pas à toi</h3>
<p>Sur 1 190 DT encaissés, 190 DT sont de la TVA qui appartient à l'État, et une partie du reste financera ton impôt et tes charges. Le réflexe qui sauve : mettre de côté environ un tiers de chaque encaissement, et n'y toucher que pour les déclarations. <em>Le pourcentage exact dépend de ton régime : demande-le à ton comptable.</em></p>
<h3>Écris tout</h3>
<p>Un devis pour chaque accord, même avec un ami, même pour 200 DT. Les litiges ne viennent presque jamais de la mauvaise foi, mais de deux souvenirs différents de la même conversation.</p>
<h3>Regarde trois chiffres chaque mois</h3>
<ul>
  <li>Ton <b>chiffre d'affaires facturé</b> : est-ce que je vends assez ?</li>
  <li>Ton <b>reste à encaisser</b> : est-ce que je suis payé ?</li>
  <li>Ton <b>délai moyen de paiement</b> : est-ce que mes conditions sont respectées ?</li>
</ul>
<p>Les trois sont sur l'accueil. Un chiffre d'affaires qui monte avec un reste à encaisser qui monte plus vite, c'est une entreprise qui va dans le mur en croyant réussir.</p>
<h3>Surveille ta dépendance</h3>
<p>Si un seul client fait plus de la moitié de ton chiffre d'affaires, sa perte te met en danger. Le tableau « Top clients » sur l'accueil te le montre. Cherche à diversifier avant d'y être contraint.</p>
<h3>Garde un comptable</h3>
<p>SkanFact prépare, organise et exporte. Il ne remplace pas un professionnel qui connaît ta situation et la réglementation en vigueur. Les mentions « À VÉRIFIER » de cette aide sont là pour ça.</p>`
    },
    // (1.390.389) Personne n'expliquait comment poser SkanFact sur un téléphone, ni ce qui marche sans réseau : « installer »,
    // « iPhone », « hors ligne » ne rendaient aucun article.
    {
      id: 'telephone', title: 'SkanFact sur ton téléphone, et sans réseau', sub: 'L\'installer sur l\'écran d\'accueil d\'un iPhone ou d\'un Android, et ce qui marche hors ligne',
      body: `
<p>Il n'y a rien à télécharger dans une boutique d'applications : SkanFact s'ouvre dans le navigateur de ton téléphone, à la même adresse que sur l'ordinateur, avec la même adresse e-mail et le même mot de passe. Tu retrouves tes pièces telles que tu les as laissées.</p>
<h3>L'installer sur un iPhone</h3>
<ol>
  <li>Ouvre SkanFact dans <b>Safari</b> et connecte-toi.</li>
  <li>Touche le bouton <b>Partager</b>, le carré avec une flèche vers le haut.</li>
  <li>Descends dans la liste, touche <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>.</li>
</ol>
<p>L'icône SkanFact se pose à côté de tes autres applications et s'ouvre en plein écran. La première fois, elle te redemande de te connecter : c'est normal, l'iPhone la tient à part de Safari.</p>
<h3>L'installer sur un Android</h3>
<ol>
  <li>Ouvre SkanFact dans <b>Chrome</b> et connecte-toi.</li>
  <li>Touche le menu <b>⋮</b>, en haut à droite.</li>
  <li>Touche <b>Ajouter à l'écran d'accueil</b>, ou <b>Installer l'application</b>, puis confirme.</li>
</ol>
<p>Les noms de ces boutons changent un peu d'un téléphone à l'autre. Sur un ordinateur, Chrome et Edge proposent la même chose dans leur menu : <b>Installer SkanFact</b>.</p>
<h3>Ce qui marche sans réseau</h3>
<p>Dans une cave, sur un chantier, pendant une coupure : une entreprise que tu as déjà ouverte sur ce téléphone, avec ta session gardée (« mon appareil »), continue de s'ouvrir. La pastille <b>Hors ligne</b> paraît en haut de l'écran ; touche-la, elle dit où tu en es.</p>
<ul>
  <li><b>Lire</b> : tes clients, tes devis, tes factures, tes achats, ton catalogue, tels qu'ils étaient à la dernière connexion.</li>
  <li><b>Écrire</b> : un client, un devis, un brouillon de facture, un paiement reçu, un achat, une dépense. C'est enregistré <b>sur ce téléphone</b>, et ça part tout seul quand le réseau revient. Le nombre à côté de « Hors ligne » dit combien de changements attendent.</li>
</ul>
<h3>Ce qui attend le réseau</h3>
<ul>
  <li><b>Émettre une facture ou un avoir</b> : son numéro se donne au serveur, pour que deux factures n'aient jamais le même. Prépare le brouillon, tu l'émettras en retrouvant le réseau.</li>
  <li><b>Envoyer</b> un e-mail ou un message WhatsApp, <b>faire lire</b> une photo par l'IA, <b>signer</b>, écrire à ton comptable.</li>
  <li><b>Joindre une photo</b> : prise sans réseau, elle se joint d'elle-même quand il revient, à condition de laisser SkanFact ouvert. Garde le ticket jusque-là.</li>
</ul>
<h3>Trois réflexes</h3>
<ul>
  <li><b>Ne te déconnecte pas</b> tant que des changements attendent : se déconnecter efface ce que le téléphone gardait. SkanFact te prévient avant.</li>
  <li><b>Rouvre-le avec du réseau</b> au moins une fois tous les trois jours : au-delà, tu peux encore lire, mais rien de neuf ne s'enregistre tant que le serveur n'a pas revu tes droits.</li>
  <li>Deux personnes ont changé <b>la même pièce</b>, l'une sans réseau ? SkanFact te le dit, et te laisse choisir la version à garder.</li>
</ul>
<h3>Le texte est trop petit ?</h3>
<p><b>Réglages → Affichage → Taille du texte</b> : choisis <b>Grand</b>. Ça ne vaut que pour cet appareil.</p>`
    },
    {
      id: 'deux', title: 'Travailler à plusieurs', sub: 'Ton équipe, ses rôles, et plusieurs entreprises',
      body: `
<p>SkanFact est en ligne : toute ton équipe travaille sur la même entreprise, chacun depuis son ordinateur ou son téléphone, en même temps. Il n'y a ni fichier à partager ni synchronisation à attendre : ce que l'un enregistre, l'autre le voit.</p>
<h3>Inviter quelqu'un</h3>
<p><b>Réglages → Équipe → Inviter quelqu'un…</b> : son adresse e-mail et son rôle. Il reçoit un lien — par e-mail, et la fenêtre te le donne aussi —, qui vaut jusqu'à la date qu'elle dit, une seule fois, pour l'adresse que tu as tapée. Il se connecte avec cette adresse, ou crée son compte avec elle, et rejoint l'entreprise. Le nombre de personnes n'est pas limité, et ne change pas le prix.</p>
<h3>Les rôles</h3>
<p>Un rôle dit ce que la personne peut faire ; on peut en donner plusieurs à la même personne.</p>
<ul>
  <li><b>Propriétaire</b> — tout, dont l'abonnement, le comptable et la propriété.</li>
  <li><b>Administrateur</b> — tout, sauf l'abonnement, le choix du comptable et la propriété ; il gère aussi l'équipe.</li>
  <li><b>Commercial</b> — vendre : devis, factures, clients, relances.</li>
  <li><b>Caissier</b> — la caisse.</li>
  <li><b>Magasinier</b> — le stock : mouvements, transferts entre dépôts, inventaires, numéros de série. Les articles à suivre et les réceptions de marchandise se font par le propriétaire ou un administrateur.</li>
  <li><b>Comptabilité interne</b> — achats, banque, déclarations, écritures ; pas la paie.</li>
  <li><b>Paie</b> — salariés, bulletins, déclarations sociales.</li>
  <li><b>Lecture</b> — tout voir, rien changer (un associé, un banquier), sauf le détail de la paie.</li>
</ul>
<p>Un rôle qui ne peut pas faire un geste le lit sans pouvoir le changer, et l'écran le dit avant qu'il tape quoi que ce soit.</p>
<h3>Deux personnes sur la même pièce</h3>
<p>Quand quelqu'un d'autre a la même pièce ouverte, une pastille le dit en haut de la pièce, et dit s'il y écrit. Mettez-vous d'accord avant de modifier la même facture à deux.</p>
<h3>Plusieurs entreprises</h3>
<p>Le menu en haut de la barre de gauche, sous le nom de l'entreprise, passe de l'une à l'autre et porte <b>Ajouter une entreprise</b>. Chacune a ses clients, sa numérotation, sa TVA, son équipe et son abonnement : rien ne se mélange.</p>`
    },
    {
      id: 'partager', title: 'Faire découvrir SkanFact à quelqu\'un', sub: 'Une autre entreprise, son compte, ses données',
      body: `
<p>SkanFact n'est réservé à aucune entreprise : chacune a son compte, ses données et son abonnement. Pour qu'un proche l'essaie pour <b>sa</b> entreprise, il crée son compte sur la page de connexion de SkanFact (« Créer mon compte ») : trente jours d'essai, tout ouvert, sans carte bancaire. Il ne voit rien de la tienne, et toi rien de la sienne.</p>
<p>S'il travaille au contraire <b>avec toi</b>, dans ton entreprise, invite-le dans ton équipe : voir <a href="#/aide/deux">Travailler à plusieurs</a>.</p>
<h3>Ce qu'il faut lui dire</h3>
<ul>
  <li>Une facture, une fois émise, ne se modifie plus : on corrige par un <b>avoir</b>.</li>
  <li>Les petits <b>i</b> à côté des champs expliquent le champ, « Guide-moi » en haut de chaque page montre où cliquer, et cette Aide répond au reste.</li>
  <li>Une question qui bloque : <b>Aide → Écrire au support</b>. L'équipe SkanFact répond dans l'application, en général dans la journée.</li>
</ul>
<p class="small muted">Chaque activité a ses taux de TVA et ses obligations. Ce que dit cette aide vaut pour le cas général : c'est le comptable de chacun qui tranche pour son entreprise.</p>`
    },
    {
      id: 'support', title: 'Si quelque chose ne va pas', sub: 'Écrire au support, et où la réponse t\'attend',
      body: `
<h3>Écrire au support</h3>
<p><b>Aide → Écrire au support</b> envoie ta demande à l'équipe SkanFact. Donne-lui un sujet court, puis dis ce qui se passe : ce que tu faisais, ce que tu attendais, ce qui s'est passé à la place. C'est le seul élément qu'on ne peut pas deviner, et c'est celui qui permet de reproduire le problème — donc de le corriger. Une simple question se pose de la même façon.</p>
<p>La demande emporte la version de SkanFact et le nom de la page où tu étais. <b>Elle ne contient aucune donnée de ton entreprise</b> : ni nom de client, ni montant, ni document.</p>
<p><b>Proposer une amélioration</b> passe par le même chemin : dis ce que tu aimerais faire, puis comment tu fais aujourd'hui — c'est la seconde réponse qui dit le vrai besoin.</p>

<h3>La réponse</h3>
<p>L'équipe te répond <b>ici, dans SkanFact</b>, en général dans la journée. Un bandeau te le dit en haut de l'écran, l'entrée « Aide » de la barre porte une pastille, et la réponse t'attend dans <b>Aide → Tes demandes au support</b>. Si tu n'es pas dans SkanFact à ce moment-là, un e-mail te prévient qu'une réponse t'attend : il ne contient pas la réponse elle-même, qui reste dans ton espace.</p>
<p>Tu peux y répondre, ou dire <b>« C'est réglé »</b>. Une demande réglée se rouvre si tu y réécris. Tu ne vois que tes demandes : celles de tes collègues restent les leurs.</p>

<h3>Avant d'écrire</h3>
<ul>
<li><b>Note ce que tu faisais exactement</b> : la page, le bouton, ce que tu attendais.</li>
<li>Ta demande emporte d'elle-même la version de SkanFact et le nom de la page où tu étais.</li>
<li>Si une page ne répond plus, recharge-la : ce qui a été enregistré est sur le serveur de SkanFact, pas dans la page.</li>
</ul>

<h3>Ce qui n'est jamais perdu</h3>
<p>Tes données vivent sur le serveur de SkanFact, pas sur cet appareil : fermer l'onglet, changer d'ordinateur ou perdre ton téléphone ne les emporte pas. Le propriétaire ou un administrateur en télécharge une copie complète quand il veut : Réglages → Sauvegardes → « Toutes tes données ».</p>`
    },
    {
      id: 'vocabulaire', title: 'Le vocabulaire', sub: 'Les mots qu\'on emploie sans les expliquer',
      // Ce glossaire s'était arrêté à la 2.0 : seize mots de vente, et pas un seul des quinze
      // modules ajoutés depuis. Quelqu'un qui butait sur « VNC », « assiette », « prorata » ou
      // « partie double » le consultait, ne trouvait rien, et concluait que le glossaire ne sert
      // à rien. Un mot affiché quelque part dans l'application se définit ici.
      body: `
<p class="small muted">Les mots de gestion qu'on emploie sans les expliquer, dans l'ordre où tu les
rencontres. Si un mot affiché dans l'application manque ici, c'est un défaut : signale-le.</p>
<h3>Vendre et facturer</h3>
<dl class="gloss">
  <dt>HT (hors taxes)</dt><dd>Le prix avant la TVA. C'est ce qui constitue ton chiffre d'affaires et ton revenu réel.</dd>
  <dt>TTC (toutes taxes comprises)</dt><dd>Le prix TVA et timbre inclus. C'est ce que le client paie.</dd>
  <dt>TVA</dt><dd>Taxe que tu collectes pour l'État et que tu lui reverses. Elle transite par toi, elle ne t'appartient pas.</dd>
  <dt>Timbre fiscal</dt><dd>Taxe fixe par facture (1 DT à ce jour), ajoutée après la TVA.</dd>
  <dt>Retenue à la source</dt><dd>Part du montant que ton client verse au fisc à ta place. Tu la récupères sur ton impôt, avec l'attestation.</dd>
  <dt>Net à payer</dt><dd>Ce que le client te verse réellement : TTC moins la retenue à la source.</dd>
  <dt>Échéance</dt><dd>Date limite de paiement. Au-delà, la facture est en retard.</dd>
  <dt>Avoir</dt><dd>Facture négative qui annule tout ou partie d'une facture émise.</dd>
  <dt>Acompte</dt><dd>Partie du prix facturée et encaissée avant la prestation.</dd>
  <dt>Solde</dt><dd>Ce qui reste à facturer après les acomptes.</dd>
  <dt>Brouillon</dt><dd>Document en préparation, sans numéro, modifiable et supprimable.</dd>
  <dt>Émettre</dt><dd>Rendre un document officiel : numéro définitif, plus de modification possible.</dd>
  <dt>Journal des ventes</dt><dd>Liste chronologique de toutes tes factures et avoirs sur une période.</dd>
  <dt>Trésorerie</dt><dd>L'argent réellement disponible sur ton compte. Différent du chiffre d'affaires.</dd>
  <dt>Matricule fiscal</dt><dd>Ton identifiant fiscal, obligatoire sur les factures.</dd>
  <dt>RC</dt><dd>Registre de commerce : le numéro d'immatriculation de ton entreprise.</dd>
  <dt>Proforma</dt><dd>Une facture « pour la forme » : elle a l'apparence d'une facture mais n'en est pas une. Elle sert à obtenir un accord, un financement ou un dédouanement. Elle ne compte ni dans ton chiffre d'affaires ni dans ta TVA.</dd>
  <dt>Bon de livraison</dt><dd>La pièce qui accompagne la marchandise et que le client signe à la réception. Elle prouve la livraison ; la facture, elle, réclame l'argent.</dd>
</dl>

<h3>Acheter</h3>
<dl class="gloss">
  <dt>TVA déductible</dt><dd>La TVA que tu as payée à tes fournisseurs. Tu la retranches de la TVA que tu as collectée sur tes ventes : tu ne verses à l'État que la différence.</dd>
  <dt>TVA collectée</dt><dd>La TVA que tes clients t'ont payée. Elle ne t'appartient pas : tu la gardes le temps de la reverser.</dd>
  <dt>Crédit de TVA</dt><dd>Quand tu as payé plus de TVA que tu n'en as collecté (un gros achat, un mois creux). Il ne se perd pas : il se reporte sur le mois suivant.</dd>
  <dt>Destination d'une ligne</dt><dd>Ce que devient ce que tu achètes : une <b>charge</b> (consommé tout de suite), du <b>stock</b> (revendu plus tard), ou une <b>immobilisation</b> (gardé plusieurs années). Le choix change où la dépense apparaît dans tes comptes.</dd>
  <dt>Échéancier fournisseur</dt><dd>Ce que tu dois, et quand. L'équivalent de tes relances, vu de l'autre côté.</dd>
</dl>

<h3>Stock</h3>
<dl class="gloss">
  <dt>Coût moyen pondéré</dt><dd>Le prix de revient moyen d'un article, recalculé à chaque entrée. Cinq disques à 200 DT plus dix à 230 donnent un coût moyen de 220 DT. Les sorties partent à ce coût-là.</dd>
  <dt>Coût des sorties de stock</dt><dd>Ce que les articles sortis t'ont coûté, à leur coût moyen : ceux que tu as vendus (le « coût des marchandises vendues »), mais aussi la matière utilisée sur un chantier et la casse. C'est <b>ça</b>, la charge — pas l'achat lui-même : acheter de la marchandise, c'est transformer de l'argent en stock, pas le dépenser.</dd>
  <dt>Inventaire</dt><dd>Le comptage réel, rayon par rayon, comparé à ce que l'application croit avoir. L'écart se saisit, il ne se devine pas.</dd>
  <dt>Numéro de série</dt><dd>L'identifiant unique d'une unité précise. Il permet de savoir qui a quoi, depuis quand, et jusqu'à quand c'est garanti.</dd>
</dl>

<h3>Ce que tu gardes</h3>
<dl class="gloss">
  <dt>Immobilisation</dt><dd>Un bien qui reste dans l'entreprise plusieurs années : ordinateur, véhicule, mobilier, machine. Il ne se déduit pas d'un coup, mais année après année.</dd>
  <dt>Amortissement</dt><dd>La part de la valeur d'un bien que tu déduis chaque année, sur sa durée d'usage. Une camionnette à 60 000 DT sur 5 ans, c'est 12 000 DT par an.</dd>
  <dt>Dotation</dt><dd>Le montant amorti sur une période précise. C'est la ligne qui part en charge dans tes comptes.</dd>
  <dt>VNC (valeur nette comptable)</dt><dd>Ce que le bien vaut encore dans tes comptes : sa valeur d'achat moins tout ce qui a déjà été amorti. Ce n'est <b>pas</b> son prix de revente.</dd>
  <dt>Prorata temporis</dt><dd>Au prorata du temps. Un bien mis en service le 1<sup>er</sup> octobre ne s'amortit que trois mois la première année, pas douze.</dd>
  <dt>Base 360</dt><dd>Convention de calcul qui compte chaque mois pour 30 jours et l'année pour 360. Elle simplifie les proratas, et c'est l'usage. <em>À VÉRIFIER avec ton comptable.</em></dd>
  <dt>Exercice</dt><dd>L'année comptable de l'entreprise. En général l'année civile, du 1<sup>er</sup> janvier au 31 décembre.</dd>
  <dt>Plus ou moins-value de cession</dt><dd>La différence entre le prix auquel tu vends un bien et sa VNC du jour. Au-dessus, c'est un gain ; en dessous, une perte.</dd>
</dl>

<h3>Savoir si tu gagnes de l'argent</h3>
<dl class="gloss">
  <dt>Marge</dt><dd>Ce qui reste d'une vente une fois retiré ce qu'elle t'a coûté. Un chiffre d'affaires élevé avec une marge nulle ne nourrit personne.</dd>
  <dt>Affaire</dt><dd>Un chantier, une mission, un projet : tout ce qui rassemble des ventes et des achats qui vont ensemble. C'est le seul endroit où la marge est <b>exacte</b>, parce qu'elle compare des factures réelles à des achats réels.</dd>
  <dt>Charge fixe</dt><dd>Ce que tu paies que tu vendes ou non : loyer, salaires, assurances, abonnements.</dd>
  <dt>Charge variable</dt><dd>Ce qui augmente avec les ventes : marchandises, sous-traitance, matières.</dd>
  <dt>Marge sur coûts variables</dt><dd>Ce qui reste de chaque dinar vendu une fois payées les charges variables. C'est elle qui doit couvrir les charges fixes.</dd>
  <dt>Seuil de rentabilité</dt><dd>Le chiffre d'affaires à partir duquel tu commences à gagner de l'argent. En dessous, tu travailles à perte. <em>À VÉRIFIER avec ton comptable : le classement fixe/variable de tes charges.</em></dd>
  <dt>Prévision de trésorerie</dt><dd>Ce qui va entrer et sortir dans les semaines à venir, d'après les échéances déjà engagées. Ce n'est pas une promesse : un client peut payer en retard.</dd>
  <dt>Rapprochement bancaire</dt><dd>Pointer un à un les mouvements de ton relevé avec ceux de l'application, pour vérifier qu'aucun ne manque.</dd>
</dl>

<h3>Payer quelqu'un</h3>
<dl class="gloss">
  <dt>Brut</dt><dd>Le salaire avant toute retenue. C'est ce qui figure sur le contrat.</dd>
  <dt>Net</dt><dd>Ce que le salarié reçoit réellement, une fois retirées les cotisations et l'impôt.</dd>
  <dt>Coût employeur</dt><dd>Ce que le salarié te coûte vraiment : son brut plus les cotisations à ta charge. C'est ce chiffre-là qui entre dans ton résultat, ni le brut ni le net.</dd>
  <dt>Assiette</dt><dd>La part du salaire sur laquelle se calcule une cotisation. Elle n'est pas toujours égale au brut : certaines primes en sortent, certaines cotisations sont plafonnées. <em>À VÉRIFIER avec ton comptable.</em></dd>
  <dt>CNSS</dt><dd>Caisse nationale de sécurité sociale. Chaque salaire lui donne lieu à une part retenue sur le salarié et une part à ta charge.</dd>
  <dt>IRPP</dt><dd>Impôt sur le revenu des personnes physiques, retenu sur le salaire et reversé par toi. Il se calcule par tranches, chacune sur la part du revenu qui la traverse.</dd>
  <dt>Déclaration d'employeur</dt><dd>Le formulaire annuel qui récapitule <b>deux choses distinctes</b> : les salaires versés, et les retenues à la source pratiquées sur des fournisseurs (honoraires, loyers).</dd>
  <dt>Solde de tout compte</dt><dd>Le décompte remis au départ d'un salarié : dernier salaire, congés non pris, indemnités.</dd>
</dl>

<h3>Ton comptable</h3>
<dl class="gloss">
  <dt>Écriture comptable</dt><dd>La traduction d'une pièce dans la langue de ton comptable. Chaque facture, achat ou bulletin en produit plusieurs.</dd>
  <dt>Partie double</dt><dd>La règle qui veut que toute écriture s'inscrive deux fois, pour le même montant : une fois au débit, une fois au crédit. Si les deux totaux ne sont pas égaux, il manque quelque chose.</dd>
  <dt>Débit / Crédit</dt><dd>Les deux colonnes. Elles ne veulent pas dire « moins » et « plus » : leur sens dépend du compte. Un montant négatif change de colonne, il ne garde jamais son signe.</dd>
  <dt>Plan de comptes</dt><dd>La liste des numéros de compte utilisés. <b>Ceux proposés ne sont pas une vérité</b> : chaque cabinet a les siens, demande-lui et modifie-les.</dd>
  <dt>Grand livre</dt><dd>Les écritures rangées par compte : pour chaque compte, ses mouvements un à un et le solde qui avance. C'est le « mouvement de compte » que ton comptable demande.</dd>
  <dt>Livre-journal</dt><dd>Toutes les écritures de l'exercice, dans l'ordre, chaque pièce avec un numéro continu. C'est le livre que la loi demande de tenir, coté et paraphé.</dd>
  <dt>Opération diverse (OD)</dt><dd>Une écriture saisie à la main, pour ce qui n'a ni facture, ni achat, ni règlement. Elle n'entre qu'équilibrée.</dd>
  <dt>Journal centralisateur</dt><dd>Le récapitulatif mois par mois et journal par journal des totaux au débit et au crédit.</dd>
  <dt>Lettrage</dt><dd>Le rapprochement d'un règlement et de sa facture. Une pièce soldée porte sa lettre ; ce qui reste ouvert est ce que le client doit encore, ou ce que tu dois encore.</dd>
  <dt>À-nouveau</dt><dd>L'écriture qui rouvre un exercice avec les soldes de bilan de la veille. Les charges et les produits n'en ont pas : ils repartent de zéro.</dd>
  <dt>Bilan</dt><dd>La photographie à une date : ce que l'entreprise possède (actif) face à ce qu'elle doit et ce qui lui appartient (passif). Les deux totaux sont égaux.</dd>
  <dt>État de résultat</dt><dd>Le film de l'exercice : les produits moins les charges. Positif, c'est un bénéfice.</dd>
  <dt>État de rapprochement</dt><dd>Le tableau qui part du solde du relevé bancaire, ajoute ce que la banque n'a pas encore crédité, retire ce qu'elle n'a pas encore débité, et retombe sur le solde comptable.</dd>
  <dt>TFP</dt><dd>La taxe de formation professionnelle : une taxe patronale sur la masse salariale, 2 % en général.</dd>
  <dt>FOPROLOS</dt><dd>Le fonds de promotion du logement pour les salariés : 1 % de la masse salariale, à la charge de l'employeur.</dd>
  <dt>Balance</dt><dd>Tous les comptes sur une page — solde d'ouverture, mouvements, solde de fin — avec des totaux qui doivent être égaux au débit et au crédit. Le premier contrôle d'un cabinet.</dd>
  <dt>Solde d'ouverture</dt><dd>Ce qu'un compte portait la veille du premier jour de la période. Les comptes de bilan le gardent d'une année sur l'autre ; les charges et les produits repartent de zéro au 1er janvier.</dd>
  <dt>Compte auxiliaire</dt><dd>Un sous-compte par tiers : 411001 pour un client, 401001 pour un fournisseur. La balance auxiliaire les liste un par un, avec ce que chacun doit ou est dû.</dd>
  <dt>Clôturer une période</dt><dd>Déclarer qu'un mois ne bougera plus, parce que tu l'as transmis. L'application refuse ensuite toute écriture à ces dates, sauf réouverture motivée.</dd>
  <dt>Dossier confié</dt><dd>Ce que ton cabinet tient quand tu lui confies ta comptabilité (Comptabilité → Cabinet) : il lit tes écritures à jour dans son application, et tu n'as rien à lui envoyer.</dd>
  <dt>Empreinte</dt><dd>Une suite de caractères calculée à partir d'un fichier. Deux fichiers identiques donnent la même ; un octet change, elle change entièrement. C'est ce qui prouve qu'une pièce reçue est bien celle qui a été envoyée.</dd>
</dl>`
    },
    {
      id: 'raccourcis', title: 'Raccourcis clavier', sub: 'Aller plus vite au clavier',
      body: `
<p>Les deux premiers sont ceux qui servent tous les jours : l'un ouvre cette aide, l'autre cherche n'importe quoi — un client, une facture, une prestation, un écran.</p>
<table class="keys">
  <tr><th>Ouvrir l'aide</th><td><kbd>⌘</kbd> <kbd>?</kbd></td></tr>
  <tr><th>Rechercher partout</th><td><kbd>⌘</kbd> <kbd>K</kbd></td></tr>
  <tr><th>Revenir à l'écran précédent</th><td><kbd>⌘</kbd> <kbd>[</kbd></td></tr>
  <tr><th>Enregistrer</th><td><kbd>⌘</kbd> <kbd>S</kbd></td></tr>
  <tr><th>Réglages</th><td><kbd>⌘</kbd> <kbd>,</kbd></td></tr>
  <tr><th>Nouveau devis, nouvelle facture, un écran</th><td><kbd>⌘</kbd> <kbd>K</kbd>, puis son nom</td></tr>
  <tr><th>Valider une fenêtre</th><td><kbd>Entrée</kbd></td></tr>
  <tr><th>Fermer une fenêtre</th><td><kbd>Échap</kbd></td></tr>
</table>
<h3>Dans un devis ou une facture</h3>
<table class="keys">
  <tr><th>Voir le document en grand</th><td><kbd>⌘</kbd> <kbd>P</kbd>, ou <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>A</kbd></td></tr>
  <tr><th>Émettre la facture</th><td><kbd>⌘</kbd> <kbd>Entrée</kbd></td></tr>
  <tr><th>Ajouter une ligne depuis le catalogue</th><td><kbd>⌘</kbd> <kbd>L</kbd></td></tr>
  <tr><th>Dupliquer la ligne où tu es</th><td><kbd>⌘</kbd> <kbd>D</kbd></td></tr>
  <tr><th>Monter ou descendre la ligne</th><td><kbd>Alt</kbd> <kbd>↑</kbd> ou <kbd>↓</kbd></td></tr>
  <tr><th>Annuler, rétablir (hors d'une case où tu écris)</th><td><kbd>⌘</kbd> <kbd>Z</kbd>, <kbd>⌘</kbd> <kbd>Y</kbd></td></tr>
</table>
<h3>Dans une liste (factures, devis, clients, achats, fournisseurs)</h3>
<table class="keys">
  <tr><th>Chercher dans la liste</th><td><kbd>/</kbd></td></tr>
  <tr><th>Passer d'une ligne à l'autre</th><td><kbd>↑</kbd> <kbd>↓</kbd></td></tr>
  <tr><th>Ouvrir la ligne choisie</th><td><kbd>Entrée</kbd></td></tr>
</table>
<p class="small muted">À la caisse, <kbd>⌘</kbd> <kbd>Entrée</kbd> encaisse le ticket, la douchette dans l'autre main.</p>
<p class="small muted">Tu n'as rien à retenir : le champ <b>Rechercher…</b> en haut de la barre de gauche fait la même chose que <kbd>⌘</kbd> <kbd>K</kbd>.</p>`
    }
  ];

  // ---------- l'Aide, refondue (7.23.0) ----------
  //
  // Trente-deux titres dans une liste plate, et un pavé de prose à droite : ce n'était pas une
  // aide, c'était un livre. Quelqu'un qui cherche « pourquoi ma TVA ne tombe pas juste » ne sait
  // pas si la réponse est dans « Se faire payer », « Ta comptabilité mois par mois » ou « Tes
  // achats et ta TVA déductible ». On choisit un TERRITOIRE avant de choisir un titre.
  //
  // Chaque article appartient à un thème et un seul : un test le vérifie, et vérifie aussi qu'il
  // n'en manque aucun. Une liste écrite à la main dérive au premier article ajouté.
  // `icon` : le dessin du thème (tracé SVG 24×24, même langage que les icônes de la barre latérale).
  // La COULEUR, elle, ne vit pas ici mais dans style.css, sous `[data-theme="<id>"]` : une couleur
  // écrite dans le JavaScript ne sait pas se retourner en mode sombre. Un test vérifie que chaque
  // thème d'ici a bien sa règle là-bas — sinon un huitième thème naîtrait gris parmi sept colorés.
  const THEMES = [
    { id: 'commencer', label: 'Commencer', sub: 'Le vocabulaire, les premiers gestes, et par où prendre le sujet.',
      icon: '<circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/>',
      articles: ['demarrer', 'gestion', 'vocabulaire', 'raccourcis'] },
    { id: 'vendre', label: 'Vendre et facturer', sub: 'Du devis à la facture, et tout ce qui se glisse entre les deux.',
      icon: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h4"/>',
      articles: ['devis', 'facture', 'avoir', 'acompte', 'contrats', 'etranger', 'pieces'] },
    { id: 'encaisser', label: 'Encaisser', sub: 'Être payé, relancer sans se fâcher, et savoir ce qu\'il reste en caisse.',
      icon: '<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20"/><circle cx="17" cy="15" r="1.5"/>',
      articles: ['paiements', 'tresorerie', 'caisse'] },
    { id: 'acheter', label: 'Acheter, stocker, équiper', sub: 'L\'argent qui sort, ce qui dort sur l\'étagère, et ce que tu gardes.',
      icon: '<path d="M3 8l9-4 9 4v8l-9 4-9-4z"/><path d="M3 8l9 4 9-4"/><path d="M12 12v8"/>',
      articles: ['achats', 'stock', 'series', 'immobilisations', 'lecture'] },
    { id: 'declarer', label: 'Déclarer et clôturer', sub: 'La TVA, le mois qu\'on ferme, et le dossier qu\'on envoie au comptable.',
      icon: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
      articles: ['fiscal', 'compta', 'cloture', 'declarations', 'cabinet'] },
    { id: 'equipe', label: 'Ton équipe', sub: 'Payer quelqu\'un, et les papiers qui vont avec.',
      icon: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.4 3.1-5.5 7-5.5s7 2.1 7 5.5"/><path d="M16.5 5a3.5 3.5 0 0 1 0 6.6"/><path d="M18 14.8c2.4.8 4 2.5 4 5.2"/>',
      articles: ['paie', 'conges'] },
    { id: 'piloter', label: 'Piloter et protéger', sub: 'Gagnes-tu de l\'argent, et que se passe-t-il si l\'ordinateur lâche.',
      icon: '<path d="M3 17l5-5 4 3 8-8"/><path d="M15 7h5v5"/><path d="M3 21h18"/>',
      articles: ['marges', 'statistiques', 'telephone', 'donnees', 'deux', 'partager', 'licence', 'support'] }
  ];

  // Le geste qui suit la lecture. Six liens vers l'application dans 99 Ko de texte : chaque article
  // finissait par un point, c'est-à-dire par un cul-de-sac. On lit une explication pour FAIRE
  // quelque chose — le bouton est la moitié qui manquait.
  // `hash` doit désigner une vraie route : un test le vérifie contre core.PAGES.
  const GESTES = {
    demarrer: { label: 'Ouvrir les Réglages', hash: '#/parametres' },
    gestion: { label: 'Aller à l\'accueil', hash: '#/dashboard' },
    devis: { label: 'Voir mes devis', hash: '#/devis' },
    facture: { label: 'Voir mes factures', hash: '#/factures' },
    avoir: { label: 'Voir mes factures', hash: '#/factures' },
    acompte: { label: 'Voir mes devis', hash: '#/devis' },
    contrats: { label: 'Voir mes contrats', hash: '#/contrats' },
    etranger: { label: 'Voir mes devis', hash: '#/devis' },
    pieces: { label: 'Proforma, bons et contrats', hash: '#/autres' },
    paiements: { label: 'Voir les relances', hash: '#/relances' },
    tresorerie: { label: 'Ouvrir la trésorerie', hash: '#/tresorerie' },
    achats: { label: 'Voir mes achats', hash: '#/achats' },
    stock: { label: 'Ouvrir le stock', hash: '#/stock' },
    caisse: { label: 'Ouvrir la caisse', hash: '#/caisse' },
    series: { label: 'Voir les garanties', hash: '#/garanties' },
    immobilisations: { label: 'Voir mes immobilisations', hash: '#/immos' },
    lecture: { label: 'Saisir un achat', hash: '#/achat/new' },
    fiscal: { label: 'Ouvrir la comptabilité', hash: '#/compta' },
    compta: { label: 'Ouvrir la comptabilité', hash: '#/compta' },
    cloture: { label: 'Aller aux clôtures', hash: '#/compta', compta: 'clotures' },
    declarations: { label: 'Ouvrir la paie', hash: '#/paie' },
    // (1.331.0) Il n'y a plus de paquet en ligne : le comptable lit le dossier qu'on lui confie (onglet Cabinet).
    cabinet: { label: 'Ouvrir l\'onglet Cabinet', hash: '#/compta', compta: 'cabinet' },
    paie: { label: 'Ouvrir la paie', hash: '#/paie' },
    conges: { label: 'Ouvrir la paie', hash: '#/paie' },
    marges: { label: 'Voir mes marges', hash: '#/marges' },
    statistiques: { label: 'Voir mes statistiques', hash: '#/stats' },
    // (1.331.0) Un geste peut viser un panneau des Paramètres (`reglage` : l'onglet, puis le panneau) ou un onglet de la
    // Comptabilité (`compta`) : « Ouvrir les Paramètres » déposait en haut de « Ton compte ».
    donnees: { label: 'Voir tes sauvegardes', hash: '#/parametres', reglage: 'sauvegardes:p-mes-sauvegardes' },
    telephone: { label: 'Régler la taille du texte', hash: '#/parametres', reglage: 'affichage:p-densite' },
    deux: { label: 'Inviter quelqu\'un', hash: '#/parametres', reglage: 'equipe:p-equipe' },
    partager: { label: 'Voir ton équipe', hash: '#/parametres', reglage: 'equipe:p-equipe' },
    licence: { label: 'Voir ton abonnement', hash: '#/parametres', reglage: 'abonnement:p-abonnement' }
    // `vocabulaire`, `raccourcis` et `support` n'ont volontairement pas de geste : on ne renvoie
    // nulle part depuis un glossaire, et « Signaler un problème » a déjà son propre bouton.
  };

  // L'aide s'ouvre LÀ OÙ L'ON EST. La dernière ligne de « Guide-moi » (10.14.1 — avant, le lien
  // « Comprendre cette page ») ouvre l'article de cette page, au lieu de déposer quelqu'un en haut
  // d'une liste de trente-deux titres. Un test vérifie que chaque
  // page de l'application a son entrée et que chaque cible existe.
  const PAR_PAGE = {
    dashboard: 'demarrer', devis: 'devis', factures: 'facture', doc: 'facture',
    relances: 'paiements', autres: 'pieces', contrats: 'contrats', contrat: 'contrats',
    clients: 'gestion', client: 'gestion', catalogue: 'gestion',
    achats: 'achats', achat: 'achats', fournisseurs: 'achats', fournisseur: 'achats',
    tresorerie: 'tresorerie', marges: 'marges', affaire: 'marges',
    paie: 'paie', salarie: 'conges', stock: 'stock', caisse: 'caisse', article: 'stock', garanties: 'series',
    immos: 'immobilisations', immo: 'immobilisations', stats: 'statistiques',
    compta: 'compta', parametres: 'donnees', modules: 'gestion', licences: 'licence'
  };
  // Une page à onglets parle de plusieurs sujets : l'article de « Guide-moi » suit l'onglet OUVERT
  // (10.14.1, vu à la souris : « Tes données : sauvegarder et protéger » proposé sur l'onglet « Mon
  // entreprise » des Paramètres). Un onglet absent de sa table garde l'article de la page. Un test
  // confronte chaque onglet nommé ici à la barre qui le porte, et chaque article à ARTICLES.
  const PAR_ONGLET = {
    parametres: { barre: '#set-tabs', articles: { entreprise: 'demarrer', modele: 'facture', regles: 'facture', efacture: 'facture', caisse: 'caisse', comptable: 'cabinet', sauvegardes: 'donnees', confidentialite: 'donnees', modules: 'gestion', abonnement: 'licence', aide: 'support' } },
    paie: { barre: '#p-tabs', articles: { conges: 'conges', avances: 'conges', registre: 'conges', declarations: 'declarations' } },
    stock: { barre: '#st-tabs', articles: { series: 'series' } },
    compta: { barre: '#c-tabs', articles: { achats: 'achats', tva: 'fiscal', calendrier: 'fiscal', clotures: 'cloture', cabinet: 'cabinet' } }
  };
  const articleDeLaPage = (cle, ongletActif) => {
    const o = PAR_ONGLET[cle];
    let t = null;
    try { t = o && ongletActif ? ongletActif(o.barre) : null; } catch (_) { t = null; }
    return (o && t && o.articles[t]) || PAR_PAGE[cle] || null;
  };

  // Le thème d'un article, et ses voisins : « article suivant » évite de repasser par la liste.
  const themeOf = id => THEMES.find(t => t.articles.includes(id)) || null;

  // 10.13.0 — CHAQUE bulle mène à l'article qui la développe. Cinquante et une sur trois cent
  // trente-huit le faisaient : les autres s'arrêtaient à leur dernière phrase, avec une question plus
  // précise et nulle part où aller. Le champ `a` d'une bulle décide quand il existe ; sinon la
  // famille de sa clé (`ed.` l'éditeur, `stk.` le stock…). La règle la plus précise vient en premier
  // — `pay.` mêle le RIB (se faire payer) et la paie. Un test exige que chaque bulle trouve un
  // article qui existe, et que chaque règle serve au moins une fois.
  const ARTICLE_PAR_CLE = [
    [/^pay\.(bank|terms|rib)$/, 'paiements'],
    [/^(cs\.|cat\.code$)/, 'caisse'],
    [/^pay\./, 'paie'],
    [/^(exo\.|co\.exoRS$|sup\.exoRS$)/, 'fiscal'],
    [/^(co|ap)\./, 'demarrer'],
    [/^doc\.(quoteValidity|quoteTerms)$/, 'devis'],
    [/^doc\.(currency|en)$/, 'etranger'],
    [/^doc\./, 'facture'],
    [/^(mail|rel)\./, 'paiements'],
    [/^wa\./, 'demarrer'],
    [/^upd\./, 'support'],
    [/^sec\./, 'donnees'],
    [/^data\.(dossiers|shared|device)$/, 'deux'],
    [/^data\./, 'donnees'],
    [/^ed\.(validUntil|statusQuote)$/, 'devis'],
    [/^ed\.(docCurrency|rate|lang)$/, 'etranger'],
    [/^ed\.(withholding|vat|applyStamp)$/, 'fiscal'],
    // Un paiement, un acompte, une pièce de départ : la bulle mène à l'article qui en parle, pas à la
    // numérotation (10.14.0, vu à la souris sur « Montant »).
    [/^ed\.(payments|pay[A-Z]\w*|rembourser|tropPercu)$/, 'paiements'],
    [/^ed\.(deposit\w*|settle)$/, 'acompte'],
    [/^ed\.pieceDepart$/, 'pieces'],
    [/^ed\./, 'facture'],
    [/^(contrat|rec)\./, 'contrats'],
    [/^list\./, 'raccourcis'],
    [/^(dash|stat)\./, 'statistiques'],
    [/^autres\./, 'pieces'],
    [/^(tre|treso|rv)\./, 'tresorerie'],
    [/^mg\./, 'marges'],
    [/^(buy|sup)\./, 'achats'],
    [/^(cat\.cost|prix\.)/, 'marges'],
    [/^cat\./, 'devis'],
    [/^soc\./, 'declarations'],
    [/^hr\./, 'conges'],
    [/^ocr\./, 'lecture'],
    [/^ser\./, 'series'],
    [/^stk\./, 'stock'],
    [/^immo\./, 'immobilisations'],
    [/^compta\.(buyJournal|deductible|buyNet|byCategory)$/, 'achats'],
    [/^compta\.(vatReturn|carry|carryIn|vatMonths|vat|rs)$/, 'fiscal'],
    [/^(compta|ecr|etats|bal|gl|plan)\./, 'compta'],
    [/^cab\./, 'cabinet'],
    [/^lic\./, 'licence'],
    [/^clot\./, 'cloture'],
    [/^cl\./, 'gestion'],
    [/^client\./, 'fiscal']
  ];
  const articleDe = cle => {
    const x = INFO[cle];
    if (!x) return null;
    if (x.a) return x.a;
    const r = ARTICLE_PAR_CLE.find(([m]) => m.test(cle));
    return r ? r[1] : null;
  };

  // (1.273.0, L9 ; docs/leger.md) À la construction, l'explication de chaque bulle (`d`) et le corps de chaque article
  // (`body`) partent dans `guide-textes.js` (web/decouper-guide.ts) : les écrans n'en ont besoin qu'en ouvrant une bulle
  // ou un article, et les chargent alors (app-1.js, `chargerTextes`). Ce fichier entier (Node, le développement) les a déjà.
  let prets = false;
  const textesPrets = () => prets || (prets = ARTICLES.every(a => typeof a.body === 'string') && Object.values(INFO).every(x => typeof x.d === 'string'));
  function poserTextes(t) {
    const info = (t && t.info) || {}, corps = (t && t.corps) || {};
    for (const k of Object.keys(info)) if (INFO[k] && typeof info[k] === 'string') INFO[k].d = info[k];
    for (const a of ARTICLES) if (typeof corps[a.id] === 'string') a.body = corps[a.id];
  }

  return { INFO, ARTICLES, THEMES, GESTES, PAR_PAGE, PAR_ONGLET, articleDeLaPage, themeOf, ARTICLE_PAR_CLE, articleDe, textesPrets, poserTextes };
});
