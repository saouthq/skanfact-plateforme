// Les modèles Excel à remplir (1.390.495 ; docs/reprise-fiches.md). L'import devine les colonnes d'un tableau qui existe ; à celui qui part de rien, il ne disait
// pas quels titres écrire. Un classeur par fenêtre d'import : une feuille à remplir, qui a les bons titres, et une feuille qui les explique. L'import lit la
// première feuille seulement. Chargé à la demande, au premier « Télécharger un modèle » ; le fichier s'écrit sur le poste, rien ne part.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else root.SkanModeles = factory(root.SkanCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  // ---------- ce que chaque modèle demande ----------
  // `oui` : sans elle, la ligne est refusée. `texte` : Excel garde ce qu'on tape (un RIB de vingt chiffres y perdait les cinq derniers, un CIN son zéro de tête).
  // `jour` : une date, jour d'abord. `valeurs` : ce que la case propose, sans refuser le reste.
  const col = (titre, aide, exemple, plus) => ({ titre, aide, exemple, ...plus });
  const OUI = { oui: true }, TEXTE = { texte: true };
  // « En dinars », « en euros » : la monnaie de l'entreprise, au pluriel.
  const monnaieDe = company => C.nomsDeDevise(C.normCurrency((company || {}).currency));
  const joindre = email => [
    col('Téléphone', 'Son fixe ou son portable.', '71 234 567', TEXTE),
    email,
    col('Adresse', 'Le numéro et la rue.', '12, rue du Lac'),
    col('Code postal', 'Il s\'imprime sous l\'adresse.', '2070', TEXTE),
    col('Ville', 'Elle s\'imprime sous l\'adresse.', 'La Marsa'),
    col('Pays', 'Seulement s\'il est à l\'étranger.', 'France')];
  const COLONNES = {
    clients: o => [
      col('Nom ou raison sociale', 'Le nom qui s\'imprime sur ses factures.', 'Hôtel Dar El Marsa', OUI),
      col('Personne à contacter', 'Ton interlocuteur chez ce client.', 'Sonia Trabelsi'),
      col('Matricule fiscal', 'Celui de l\'entreprise. Pour un particulier, son numéro de CIN.', '1234567A/A/M/000', TEXTE),
      ...joindre(col('Email', 'L\'adresse où partent ses factures et tes relances.', 'contact@darelmarsa.tn')),
      col('Délai de paiement', 'En jours, pour l\'échéance de ses factures. Vide : celui de tes réglages.', '30'),
      col('Retenue à la source', 'En %, ce qu\'il retient quand il te paie. Vide : celle de tes réglages.', '1'),
      col('Plafond de crédit', `En ${o.monnaie}, ce qu'il peut te devoir avant que SkanFact te prévienne.`, '5000'),
      col('Catégorie de prix', 'Revendeur, chantier, particulier : elle choisit sa liste de prix.', 'Revendeur'),
      col('Notes', 'Pour toi : rien ne s\'imprime.', 'Livrer le matin')],
    fournisseurs: () => [
      col('Nom ou raison sociale', 'Le nom qui se lit sur chaque achat.', 'Papeterie du Lac', OUI),
      col('Personne à contacter', 'Ton interlocuteur chez ce fournisseur.', 'Karim Jlassi'),
      col('Matricule fiscal', 'Celui qui est écrit sur ses factures.', '1234567A/A/M/000', TEXTE),
      ...joindre(col('Email', 'L\'adresse où partent tes commandes.', 'commandes@papeteriedulac.tn')),
      col('Banque', 'Celle où tu le paies.', 'Banque du Lac'),
      col('RIB', 'Ses vingt chiffres, pour tes virements. À l\'étranger, son IBAN.', '08 100 0123456789012 59', TEXTE),
      col('Délai de paiement', 'En jours, ce qu\'il t\'accorde pour le payer. Vide : tu paies comptant.', '30'),
      col('Retenue à la source', 'En %, ce que tu retiens en le payant. Vide : aucune.', '1'),
      col('Notes', 'Pour toi : rien ne s\'imprime.', 'Fermé le samedi')],
    catalogue: o => [
      col('Désignation', 'Le nom qui s\'imprime sur tes factures.', o.stock ? 'Lanterne en cuivre' : 'Pose de carrelage', OUI),
      col('Référence', 'Ton code, ou le code-barres que lit la douchette.', o.stock ? 'LAN-01' : 'POSE-01', TEXTE),
      col('Famille', 'Le rayon ou la gamme : elle range ton catalogue.', o.stock ? 'Luminaires' : 'Pose'),
      ...(o.tva === null ? [col('Prix de vente', `En ${o.monnaie}.`, '35,500')] : [
        col('Prix de vente HT', `Hors taxes, en ${o.monnaie}. Donne ce prix, ou le prix TTC.`, '35,500'),
        col('Prix de vente TTC', 'Taxes comprises : celui de l\'étiquette. Laisse-le vide si tu as donné le prix HT.', ''),
        col('TVA', `En %. Vide : ${String(o.tva).replace('.', ',')}.`, String(o.tva).replace('.', ','), { valeurs: C.VAT_RATES.slice().reverse().map(String) })]),
      col('Unité', 'Pièce, kg, m², heure…', o.stock ? 'pièce' : 'm²'),
      ...(o.couts ? [col('Prix d\'achat HT', `${o.stock ? 'Ce que tu le paies' : 'Ce qu\'elle te coûte'}, hors taxes : ta marge se calcule avec.`, o.stock ? '22' : '18')] : []),
      ...(o.stock ? [
        col('Stock de départ', 'Ce que tu as aujourd\'hui. Vide : son stock n\'est pas suivi.', '12'),
        // (1.390.514) À partir de deux dépôts : une ligne par dépôt quand un article est dans plusieurs.
        ...(o.depots.length > 1 ? [col('Dépôt', 'Où est cette quantité. Un article dans deux dépôts : une ligne pour chacun. Vide : le premier de la liste.', o.depots[1], { valeurs: o.depots })] : []),
        col('Seuil d\'alerte', 'En dessous, SkanFact te dit de recommander.', '4'),
        col('Stock à atteindre', 'Ce que tu veux avoir en rayon après une commande.', '20'),
        col('Emplacement', 'Où tu le ranges.', 'Étagère A'),
        col('Taille', 'Pour un vêtement ou des chaussures : une ligne par taille. Elle s\'ajoute au nom.', ''),
        col('Couleur', 'Une ligne par couleur. Elle s\'ajoute au nom.', '')] : []),
      col('Description', 'Le détail qui s\'imprime sous le nom.', o.stock ? 'Fait main, 30 cm' : 'Colle et joints compris')],
    salaries: o => [
      col('Nom et prénom', 'Le nom qui s\'imprime sur ses bulletins.', 'Mourad Ben Ali', OUI),
      col('CIN', 'Les huit chiffres de sa carte d\'identité.', '01234567', TEXTE),
      col('N° CNSS', 'Son numéro d\'assuré.', '1234567-89', TEXTE),
      col('Poste', 'Son métier.', 'Boulanger'),
      col('Contrat', 'Vide : CDI.', 'CDI', { valeurs: C.CONTRACT_TYPES.map(([k, nom]) => (k.length <= 4 ? k.toUpperCase() : nom.split(' — ')[0])) }),
      col('Date d\'embauche', 'Jour, mois, année.', '02/01/2024', { oui: true, jour: true }),
      col('Salaire brut', `Par mois, en ${o.monnaie}.`, '1450', OUI),
      col('RIB', 'Les vingt chiffres de son compte, pour son virement.', '08 100 0123456789012 59', TEXTE),
      col('Email', 'L\'adresse où il reçoit ses bulletins.', 'mourad@exemple.tn'),
      col('Téléphone', 'Son portable.', '98 765 432', TEXTE),
      col('Adresse', 'Le numéro, la rue et la ville.', '4, rue des Oliviers, Sousse'),
      col('Date de naissance', 'Jour, mois, année.', '15/06/1990', { jour: true }),
      col('Enfants à charge', 'Leur nombre : son impôt en dépend.', '2'),
      col('Chef de famille', 'Oui ou non : son impôt en dépend.', 'oui', { valeurs: ['oui', 'non'] })],
    lignes: o => [
      col('Référence', 'Celle de ton fournisseur.', 'SR-101', TEXTE),
      col('Désignation', 'Ce que tu achètes.', 'Poulie de 80', OUI),
      col('Quantité', 'En chiffres. Vide : 1.', '40'),
      col('Unité', 'Pièce, kg, m, carton…', 'pièce'),
      col('Prix unitaire HT', 'Hors taxes, dans la monnaie de la facture. Vide : tu le remplis sur la facture.', '2,350'),
      ...(o.tva === null ? [] : [col('TVA', 'En %. Vide : celle de l\'article.', '19', { valeurs: C.VAT_RATES.slice().reverse().map(String) })])],
    // (1.390.497) Ce que les clients devaient déjà : une ligne par facture.
    impayes: o => [
      col('N° de facture', 'Celui qu\'elle porte : ton client la retrouve avec.', 'F-2026-118', { oui: true, texte: true }),
      col('Client', 'Son nom. S\'il n\'est pas encore dans SkanFact, sa fiche se crée.', 'Hôtel Dar El Marsa', OUI),
      col('Date', 'Celle de la facture : jour, mois, année.', '16/10/2026', { oui: true, jour: true }),
      col('Échéance', 'Quand il devait payer. Vide : son délai, sinon celui de tes réglages.', '15/11/2026', { jour: true }),
      col('Montant TTC', `Le total de la facture, en ${o.monnaie}.`, '1200,500', OUI),
      col('Reste à payer', 'Ce qu\'il te doit encore dessus. Vide : tout le montant.', '700,500'),
      col('Objet', 'Ce que tu lui avais vendu.', 'Livraison d\'octobre'),
      col('Matricule fiscal', 'Pour la fiche d\'un client qui n\'y est pas encore.', '1234567A/A/M/000', TEXTE),
      col('Téléphone', 'Pour le relancer : son fixe ou son portable.', '71 234 567', TEXTE),
      col('Email', 'Pour le relancer.', 'contact@darelmarsa.tn')],
    // (1.390.498) Et ce qu'on devait à ses fournisseurs.
    dettes: o => [
      col('N° de facture', 'Celui qu\'elle porte : ton fournisseur te le redira.', 'A-2231', { oui: true, texte: true }),
      col('Fournisseur', 'Son nom. S\'il n\'est pas encore dans SkanFact, sa fiche se crée.', 'Bois du Sahel', OUI),
      col('Date', 'Celle de la facture : jour, mois, année.', '16/10/2026', { oui: true, jour: true }),
      col('Échéance', 'Quand tu dois la payer. Vide : son délai, sinon 30 jours.', '15/12/2026', { jour: true }),
      col('Montant TTC', 'Le total de la facture, dans sa monnaie.', '1190,000', OUI),
      col('Reste à payer', 'Ce que tu lui dois encore dessus. Vide : tout le montant.', '690,000'),
      col('Devise', `Vide : ${o.monnaie}. SkanFact te demande ensuite combien elle vaut.`, '', { valeurs: C.CURRENCIES.map(c => (c === 'DT' ? 'TND' : c)) }),
      col('Objet', 'Ce que tu lui avais acheté.', 'Portes en chêne'),
      col('Matricule fiscal', 'Pour la fiche d\'un fournisseur qui n\'y est pas encore.', '1234567A/A/M/000', TEXTE),
      col('Téléphone', 'Son fixe ou son portable.', '73 234 567', TEXTE),
      col('Email', 'Son adresse e-mail.', 'contact@boisdusahel.tn')],
    // (1.390.515) Et le matériel qu'on avait déjà : une ligne par bien.
    biens: o => [
      col('Désignation', 'Le bien, tel que tu l\'appelles.', 'Camionnette blanche', OUI),
      col('Famille', 'Elle range tes biens et propose une durée. Vide : SkanFact la cherche dans le nom, sinon il te la demande.', 'Matériel de transport', { valeurs: C.DEFAULT_ASSET_CLASSES.map(([, nom]) => nom) }),
      col('Mise en service', 'Le jour où il a commencé à servir : jour, mois, année. Son amortissement part de là.', '15/03/2023', { oui: true, jour: true }),
      col('Valeur d\'achat HT', `Hors taxes, en ${o.monnaie}.`, '62000', OUI),
      col('Durée (années)', 'Sur combien d\'années il s\'amortit. Vide : celle de sa famille.', '5'),
      col('Déjà amorti', 'Si ton comptable te l\'a donné : SkanFact le compare à son calcul.', '34651,111'),
      col('Valeur résiduelle', 'Ce qu\'il vaudra encore à la fin, si tu comptes le revendre. Vide : rien.', ''),
      col('Fournisseur', 'Chez qui tu l\'as acheté.', 'Garage du Lac'),
      col('Notes', 'Son numéro de série, sa plaque, l\'endroit où il est.', '123 TU 4567')]
  };
  // `un` : ce qu'une ligne représente. `ou` : la fenêtre où le classeur rempli s'ouvre.
  const FEUILLES = {
    clients: { fichier: 'Modèle clients', feuille: 'Clients', un: 'un client' }, fournisseurs: { fichier: 'Modèle fournisseurs', feuille: 'Fournisseurs', un: 'un fournisseur' },
    catalogue: { fichier: 'Modèle catalogue', feuille: 'Catalogue', un: 'un article' }, salaries: { fichier: 'Modèle salariés', feuille: 'Salariés', un: 'un salarié' },
    lignes: { fichier: 'Modèle facture d\'achat', feuille: 'Lignes', un: 'une ligne de la facture' }, impayes: { fichier: 'Modèle impayés', feuille: 'Impayés', un: 'une facture' },
    dettes: { fichier: 'Modèle factures à payer', feuille: 'À payer', un: 'une facture' }, biens: { fichier: 'Modèle immobilisations', feuille: 'Biens', un: 'un bien' }
  };

  // Le modèle d'une entreprise : sans stock, il n'en parle pas ; sans TVA, il a un seul prix ; qui ne voit pas les coûts n'a pas la colonne.
  function modele(type, o) {
    const company = o.company || {}, tva = C.assujettiTVA(company) ? C.defaultVat(company) : null;
    const f = FEUILLES[type], un = o.un || f.un;
    return { type, ...f, un, titre: o.titre, colonnes: COLONNES[type]({ monnaie: monnaieDe(company), tva, stock: !!o.stock, couts: o.couts !== false, depots: o.depots || [] }) };
  }

  // ---------- écrire le classeur ----------
  const x = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lettre = i => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));
  // Les styles, par leur rang dans `cellXfs`.
  const ST = { oui: 1, titre: 2, texte: 3, jour: 4, long: 5, grand: 6 };
  const STYLES = `<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF1B2430"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF1B2430"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B7A70"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCF1EE"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>`;
  const cellule = (v, i, r, s) => (v === '' || v == null ? '' : `<c r="${lettre(i)}${r}" t="inlineStr"${s ? ` s="${s}"` : ''}><is><t xml:space="preserve">${x(v)}</t></is></c>`);
  const rangee = (cases, r, styles) => `<row r="${r}">${cases.map((v, i) => cellule(v, i, r, Array.isArray(styles) ? styles[i] : styles)).join('')}</row>`;
  const largeurs = (cols) => `<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w}"${c.s ? ` style="${c.s}"` : ''} customWidth="1"/>`).join('')}</cols>`;
  // La bulle d'une case, quand on la choisit : ce qu'on y met, avec un exemple. Excel en garde 255 signes, et 32 pour son titre.
  const bulle = c => `${c.oui ? 'Obligatoire. ' : ''}${c.aide}${c.exemple ? ` Exemple : ${c.exemple}` : ''}`;
  const styleDe = c => (c.texte ? ST.texte : c.jour ? ST.jour : 0);

  function feuilleARemplir(m) {
    const aides = m.colonnes.map((c, i) => `<dataValidation${c.valeurs ? ' type="list"' : ''} allowBlank="1" showInputMessage="1" promptTitle="${x(c.titre.slice(0, 32))}" prompt="${x(bulle(c))}" sqref="${lettre(i)}2:${lettre(i)}1048576">${c.valeurs ? `<formula1>"${x(c.valeurs.join(','))}"</formula1>` : ''}</dataValidation>`);
    // La première case à remplir est choisie : sa bulle se lit dès l'ouverture. Les titres restent en haut quand on descend.
    return `<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>`
      + largeurs(m.colonnes.map(c => ({ w: Math.min(34, Math.max(c.titre.length + 3, String(c.exemple).length + 3, 11)), s: styleDe(c) })))
      + `<sheetData>${rangee(m.colonnes.map(c => c.titre), 1, m.colonnes.map(c => (c.oui ? ST.oui : ST.titre)))}</sheetData>`
      + `<dataValidations count="${aides.length}">${aides.join('')}</dataValidations>`;
  }
  function feuilleDAide(m) {
    const tete = [`Comment remplir ce modèle`, `1. Dans la feuille « ${m.feuille} », écris ${m.un} par ligne, sous les titres.`,
      '2. Laisse vide ce que tu ne sais pas : seules les colonnes « oui » sont obligatoires. Une colonne qui ne te sert pas peut s\'effacer.',
      `3. Enregistre, puis reviens dans SkanFact, « ${m.titre} » : « Ouvrir un fichier Excel ou CSV… ». Tu vois ce qui entre avant de valider.`];
    const debut = tete.length + 2, r0 = tete.map((t, i) => rangee([t], i + 1, i ? 0 : ST.grand)).join('');
    return `<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>${largeurs([{ w: 26 }, { w: 74 }, { w: 30 }, { w: 13 }])}<sheetData>${r0}`
      + rangee(['Colonne', 'Ce qu\'on y met', 'Exemple', 'Obligatoire'], debut, ST.oui)
      + m.colonnes.map((c, i) => rangee([c.titre, c.aide + (c.valeurs ? ` Au choix : ${c.valeurs.join(', ')}.` : ''), c.exemple, c.oui ? 'oui' : ''], debut + 1 + i, ST.long)).join('')
      + '</sheetData>';
  }
  // Les fichiers du classeur ; l'appelant les range dans un ZIP (le format d'un .xlsx).
  function classeur(m) {
    const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/', S = `${NS}spreadsheetml/2006/main`, REL = `${NS}officeDocument/2006/relationships`;
    const type = n => `application/vnd.openxmlformats-officedocument.spreadsheetml.${n}+xml`, feuille = corps => `${XML}<worksheet xmlns="${S}">${corps}</worksheet>`;
    return [
      { chemin: '[Content_Types].xml', octets: `${XML}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type('sheet.main')}"/>${[1, 2].map(n => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${type('worksheet')}"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${type('styles')}"/></Types>` },
      { chemin: '_rels/.rels', octets: `${XML}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { chemin: 'xl/workbook.xml', octets: `${XML}<workbook xmlns="${S}" xmlns:r="${REL}"><sheets><sheet name="${x(m.feuille)}" sheetId="1" r:id="rId1"/><sheet name="Comment remplir" sheetId="2" r:id="rId2"/></sheets></workbook>` },
      { chemin: 'xl/_rels/workbook.xml.rels', octets: `${XML}<Relationships xmlns="${NS}package/2006/relationships">${[1, 2].map(n => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`).join('')}<Relationship Id="rId3" Type="${REL}/styles" Target="styles.xml"/></Relationships>` },
      { chemin: 'xl/styles.xml', octets: `${XML}<styleSheet xmlns="${S}">${STYLES}</styleSheet>` },
      { chemin: 'xl/worksheets/sheet1.xml', octets: feuille(feuilleARemplir(m)) },
      { chemin: 'xl/worksheets/sheet2.xml', octets: feuille(feuilleDAide(m)) }];
  }

  return { TYPES: Object.keys(COLONNES), modele, bulle, classeur };
});
