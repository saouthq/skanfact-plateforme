  // ---------- lecture d'une photo de facture (4.2.0) ----------
  // La partie testable du module : transformer ce qu'un service de lecture a cru voir en un achat
  // propre, et DIRE ce qui ne colle pas. Rien n'est enregistré ici — c'est l'utilisateur qui valide.
  // L'appel réseau lui-même vit dans main.js, et n'a lieu que si une clé a été saisie.

  function ocrNumber(v) {
    if (v == null || v === '') return 0;
    // « 1 234,56 DT », « 1.234,56 », « 1,234.56 » : on retire tout sauf les chiffres et le séparateur.
    let t = String(v).replace(/[^\d.,-]/g, '');
    const lastComma = t.lastIndexOf(','), lastDot = t.lastIndexOf('.');
    if (lastComma >= 0 && lastDot >= 0) {
      // Le dernier des deux est le séparateur décimal, l'autre sépare les milliers.
      if (lastComma > lastDot) t = t.replace(/\./g, '').replace(',', '.');
      else t = t.replace(/,/g, '');
    } else if (lastComma >= 0) {
      t = t.replace(/,/g, '.');
    }
    const n = Number(t);
    return Number.isFinite(n) ? n : 0;
  }

  // Une ligne dont le TTC fait foi (`ttcLu`), à un autre taux : le total payé reste, le hors taxes en sort.
  function lignePourTaux(l, taux, devise) {
    const rd = arrondiDevise(devise), ht = rd(Number(l.ttcTicket) / (1 + (Number(taux) || 0) / 100)), q = Number(l.qty) || 1;
    return { ...l, vatRate: Number(taux) || 0, unitPrice: Math.round(ht / q * 1000000) / 1000000 };
  }

  // (1.390.387, L21) Le calcul d'une pièce lue par l'IA (lecture-piece.js) ne part qu'avec la première lecture : il se branche ici.
  let lectureIA = null;
  const brancherLecture = l => (lectureIA = l);

  // Ce qui a été lu, ramené à la forme d'un achat, avec la liste de ce qui mérite un coup d'œil.
  function ocrToPurchase(read, data, todayIso) {
    const r = read || {};
    const t = todayIso || today();
    const norm = x => (x || '').trim().toLowerCase();
    // Le matricule se compare sans ses séparateurs : « 1234567A/A/M/000 » sur la fiche et
    // « 1234567AAM000 » dans une facture électronique désignent la même entreprise (H1).
    const mf = x => String(x || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    // Le fournisseur se reconnaît d'abord au matricule (unique), ensuite au nom (approximatif).
    const supplier = (data.suppliers || []).find(s2 => r.matricule && mf(s2.matricule) && mf(s2.matricule) === mf(r.matricule))
      || (data.suppliers || []).find(s2 => r.supplier && norm(s2.name) === norm(r.supplier))
      || null;
    // (1.390.387) Une pièce lue par l'IA se RECALCULE d'abord (`calculLecture` : prix hors taxes ou TTC, remise en pied, FODEC,
    // arrondis) : ses lignes en sortent hors taxes, avec le TTC qui fait foi quand il le faut (`ttcTicket`).
    const calcul = r.moteur === 'ia' ? lectureIA.calculLecture(lectureIA.brutDeLecture(r)) : null;
    let lines = (calcul ? calcul.lignes : Array.isArray(r.lines) ? r.lines : []).map(l => ({
      label: String(l.label || '').trim(), ...(l.ref ? { ref: l.ref } : {}),
      qty: ocrNumber(l.qty) || 1,
      unit: '',
      unitPrice: ocrNumber(l.unitPrice),
      vatRate: l.vatRate != null && l.vatRate !== '' && VAT_RATES.includes(ocrNumber(l.vatRate)) ? ocrNumber(l.vatRate) : 19,
      ...(l.ttc != null ? { ttcTicket: ocrNumber(l.ttc) } : {}), ...(l.ttcLu ? { ttcLu: true } : {}),
      destination: 'charge', deductible: true
    })).filter(l => calcul || l.label || l.unitPrice);
    // Un taux que SkanFact ne propose pas passe à 19 % : sur une pièce en TTC, le total payé reste le sien.
    if (calcul) lines = lines.map((l, i) => (l.ttcLu && l.vatRate !== ocrNumber(calcul.lignes[i].vatRate) && calcul.lignes[i].vatRate != null ? lignePourTaux(l, l.vatRate, r.currency) : l));
    if (!lines.length) {
      lines = [{ label: r.subject || 'À compléter', qty: 1, unit: '', unitPrice: ocrNumber(r.totalHT),
        vatRate: 19, destination: 'charge', deductible: true }];
    }
    const computedHT = round3(lines.reduce((s2, l) => s2 + l.qty * l.unitPrice, 0));
    const readHT = r.totalHT == null ? null : ocrNumber(r.totalHT);
    const date = parseDateInput(r.date || '') || t;
    const warnings = [];
    if (!supplier) warnings.push(r.supplier ? `Fournisseur « ${r.supplier} » inconnu : à choisir ou à créer.` : 'Aucun fournisseur lu : à choisir.');
    if (!r.number) warnings.push('Aucun numéro de facture lu : il est obligatoire pour déduire la TVA.');
    if (readHT != null && Math.abs(round3(computedHT - readHT)) > 0.005) {
      // Les montants s'écrivent comme à l'écran (10.14.1, M-16), dans la devise de la société.
      const cur = ((data && data.company) || {}).currency || 'DT';
      warnings.push(`Les lignes totalisent ${money(computedHT, cur)} alors que la pièce annonce ${money(readHT, cur)}.`);
    }
    if (date > t) warnings.push('La date lue est dans le futur : vérifie-la.');
    return {
      head: {
        supplierId: supplier ? supplier.id : '',
        supplierName: supplier ? supplier.name : (r.supplier || ''),
        matricule: r.matricule || '',
        number: r.number || '',
        date,
        dueDate: parseDateInput(r.dueDate || '') || '',
        subject: r.subject || '',
        fees: ocrNumber(calcul && calcul.frais != null ? calcul.frais : r.fees),
        // Ce qu'une facture électronique dit de plus qu'une photo (H1) : la devise, la nature (un avoir),
        // la facture qu'un avoir diminue et la référence de validation de la TTN.
        currency: r.currency ? normCurrency(r.currency) : calcul && calcul.lu.devise !== 'DT' ? calcul.lu.devise : '',
        kind: r.kind === 'avoir' ? 'avoir' : 'facture',
        refFacture: r.refFacture || '',
        refTtn: r.refTtn || ''
      },
      lines, computedHT, readHT, warnings, calcul
    };
  }

  // ---------- « Importer avec l'IA » : les lignes lues deviennent des achats (1.390.295) ----------
  // Le serveur rend une PROPOSITION (serveur/achats/import-ia.ts) : des lignes recomptées, en millimes écrits (« 267.776 »).
  // Ce plan, pur, dit pour chacune ce qu'elle deviendrait : un achat neuf, un achat DÉJÀ SAISI (même fournisseur, même
  // numéro, même nature : `achatDoublon`, la règle de la saisie), ou une ligne À VÉRIFIER (un doute du serveur, un mois
  // clôturé, une date à venir, seul le TTC connu). Rien n'est écrit ici : `appliquerImportAchats` écrit ce que la personne a
  // coché. Un fournisseur se reconnaît au matricule, puis au nom (comme la lecture d'une facture) ; sinon il se crée.
  // Le taux de TVA se déduit de la TVA et du hors-taxes, s'il tombe sur un taux connu (0, 7, 13, 19) au millime près ;
  // sinon 0 et la ligne est à vérifier (jamais un taux inventé).
  function planImportAchats(prop, data, company, todayIso) {
    const t = todayIso || today();
    const norm = x => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const mf = x => String(x || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    const nombre = x => (x == null || x === '' ? null : Number(x));
    const fr3 = x => x.toFixed(3).replace('.', ',');
    const neufs = new Map();
    const vus = new Set();
    const lignes = (prop && Array.isArray(prop.lignes) ? prop.lignes : []).map(l => {
      const raisons = (l.doutes || []).slice();
      const connu = (data.suppliers || []).find(x => l.matricule && mf(x.matricule) && mf(x.matricule) === mf(l.matricule))
        || (data.suppliers || []).find(x => l.fournisseur && norm(x.name) === norm(l.fournisseur)) || null;
      const cle = norm(l.fournisseur);
      if (!connu && cle && !neufs.has(cle)) neufs.set(cle, { name: String(l.fournisseur).trim(), matricule: String(l.matricule || '').trim() });
      const ttc = nombre(l.ttc), timbre = Math.abs(nombre(l.timbre) || 0);
      const avoir = ttc != null && ttc < 0;
      let ht = nombre(l.ht), tva = nombre(l.tva);
      if (ht != null) ht = Math.abs(ht);
      if (tva != null) tva = Math.abs(tva);
      let taux = 0;
      const sansTva = raisons.length;
      // (1.390.387) Un fichier sans colonne de TVA n'est pas une facture sans TVA : 100,000 hors taxes et 119,000 TTC entraient à
      // 100,000, cochés d'office. Le TTC ÉCRIT dans le fichier donne la TVA (un calcul, pas une invention ; il peut dire zéro) ;
      // sans lui (`ttcEcrit`), le taux est à choisir, sauf chez qui ne récupère pas la TVA.
      if (ht != null && tva == null && ttc != null && l.ttcEcrit !== false) tva = round3(Math.abs(ttc) - ht - timbre);
      if (ht == null && ttc != null) { ht = round3(Math.abs(ttc) - timbre); tva = null; raisons.push('seul le TTC est connu : choisis le taux de TVA'); }
      else if (ht != null && tva == null && assujettiTVA(company)) raisons.push('la TVA n\'est pas dans le fichier : choisis le taux');
      else if (ht != null && ht > 0.0005 && tva != null) {
        // Le taux le plus proche, à un demi pour cent près de la TVA (les taux sont loin l'un de l'autre) ; puis la TVA qu'il
        // donne, comparée au millime : une TVA calculée ligne à ligne peut différer de quelques millimes, et ça se DIT.
        const trouve = VAT_RATES.find(r => Math.abs(round3(ht * r / 100) - tva) <= Math.max(0.0015, tva * 0.005));
        if (trouve == null) raisons.push(`la TVA (${fr3(tva)}) ne tombe sur aucun taux (0, 7, 13 ou 19 %) du hors taxes`);
        else {
          taux = trouve;
          const calculee = round3(ht * trouve / 100);
          if (Math.abs(calculee - tva) > 0.0005) raisons.push(`à ${trouve} %, la TVA fait ${fr3(calculee)} ; le fichier dit ${fr3(tva)}`);
        }
      }
      const date = l.date || '';
      if (date && isClosedDate(data, date)) raisons.push('son mois est clôturé');
      if (date && date > t) raisons.push('sa date est à venir');
      const achat = {
        id: uid(), kind: avoir ? 'avoir' : 'facture', supplierId: connu ? connu.id : '', number: String(l.numero || '').trim(),
        date: date || t, dueDate: l.echeance || '', subject: String(l.objet || '').trim(), category: '', notes: '', fees: timbre, achatLie: '',
        withholdingRate: 0,
        lines: [{ label: String(l.objet || '').trim() || 'Achat importé', qty: 1, unit: '', unitPrice: ht || 0, vatRate: taux, destination: 'charge', deductible: true }],
        tvaRecuperable: assujettiTVA(company), currency: (company && company.currency) || 'TND', exchangeRate: 1, payments: []
      };
      // L'achat qu'elle ferait, comparé au TTC du fichier : un écart que rien n'a encore nommé se dit, et la ligne ne se coche plus.
      const fait = purchaseTotals(achat, company).totalTTC;
      if (raisons.length === sansTva && ttc != null && l.ttcEcrit !== false && Math.abs(fait - Math.abs(ttc)) > 0.0005) raisons.push(`l'achat ferait ${fr3(fait)}, le fichier dit ${fr3(Math.abs(ttc))}`);
      let statut = raisons.length ? 'verifier' : 'nouveau';
      const k = `${cle}|${achat.kind}|${norm(achat.number)}`;
      if (achat.number && cle && vus.has(k)) { statut = 'verifier'; raisons.push('la même pièce est deux fois dans le fichier'); }
      if (achat.number && cle) vus.add(k);
      const jumeau = connu ? achatDoublon(data, achat) : null;
      if (jumeau) statut = 'deja';
      return { ou: l.ou, statut, raisons, achat, fournisseur: connu ? connu.name : String(l.fournisseur || '').trim(), fournisseurNeuf: !connu && !!cle,
        ttc: ttc == null ? null : Math.abs(ttc), paye: l.paye === true, payeLe: l.payeLe || '', jumeau: jumeau ? jumeau.id : '',
        // (1.390.497) Réglé en partie : ce qu'il en reste. Sans cette colonne, l'achat entrait dû en entier.
        reste: !avoir && l.reste != null && Number(l.reste) > 0.0005 && ttc != null && ttc - Number(l.reste) > 0.0005 ? Number(l.reste) : null };
    });
    return { lignes, fournisseursNeufs: Array.from(neufs.values()) };
  }

  // Écrit les lignes choisies : les fournisseurs neufs d'abord (ceux que ces lignes portent), puis les achats ; un achat
  // « payé » se règle depuis `compte` (son TTC net, à la date du paiement lue, sinon celle de la pièce), jamais sans compte.
  // Rend ce qui a été créé, pour « Annuler ».
  function appliquerImportAchats(data, plan, choisis, opts) {
    const o = opts || {};
    const pris = new Set(choisis || []);
    const norm = x => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const crees = { fournisseurs: [], achats: [] };
    const parNom = new Map();
    data.purchases = data.purchases || []; data.suppliers = data.suppliers || [];
    plan.lignes.forEach((l, i) => {
      if (!pris.has(i) || l.statut === 'deja') return;
      const a = JSON.parse(JSON.stringify(l.achat));
      if (!a.supplierId && l.fournisseur) {
        let s = parNom.get(norm(l.fournisseur));
        if (!s) {
          const neuf = (plan.fournisseursNeufs || []).find(n => norm(n.name) === norm(l.fournisseur)) || { name: l.fournisseur, matricule: '' };
          s = fournisseurVierge({ name: neuf.name, matricule: neuf.matricule });
          data.suppliers.push(s); crees.fournisseurs.push(s.id); parNom.set(norm(l.fournisseur), s);
        }
        a.supplierId = s.id;
      }
      // (1.390.317) Un registre qui ne dit pas ce qui est payé : la personne dit « tous payés, depuis ce compte ».
      if ((l.paye || l.reste || o.toutPaye) && o.compte) {
        const compte = (data.accounts || []).find(x => x.id === o.compte);
        const net = round3(purchaseTotals(a, data.company || {}).netToPay - (l.reste || 0));
        if (compte && net > 0.0005) a.payments = [{ id: uid(), date: l.payeLe || a.date, amount: net, method: compte.kind === 'caisse' ? 'especes' : 'virement', accountId: compte.id, reference: a.number, note: 'Importé avec l\'IA' }];
      }
      data.purchases.push(a); crees.achats.push(a.id);
    });
    return crees;
  }

  // ---------- un dossier entier à importer (1.390.310 ; maquette validée par Skander le 16/12/2026) ----------
  // Le tri se fait sur l'ordinateur, d'après les NOMS seuls (dossiers, fichiers, extensions, tailles) : rien ne part pour
  // trier. Les photos et les PDF vont aux factures d'achat (lues par l'IA, puis « Vérifier en série ») ; un tableur ou un
  // document que son nom désigne (salaires, chiffre d'affaires, clients, fournisseurs, menu, économat) va à l'import de sa
  // page ; ce qui ne se lit pas est laissé de côté, avec sa raison. `fichiers` : [{ rel, name, size, type, tropLourd }].
  const DOSSIER_SYSTEME = /^(\.|~\$)|^(thumbs\.db|desktop\.ini|icon\r?)$/i;
  // (1.390.329) Toute photo se lit : le navigateur convertit lui-même un HEIC d'iPhone, un TIFF de scanner, un BMP… en JPEG
  // avant de l'envoyer (plateforme/convertir.js), et allège une photo ou un PDF trop lourd ; une archive ZIP s'ouvre.
  const DOSSIER_PHOTO = /\.(jpe?g|png|webp|hei[cf]|tiff?|bmp|gif|avif)$/i, DOSSIER_PDF = /\.pdf$/i, DOSSIER_TABLEUR = /\.(xlsx|xlsm|xls|ods|csv)$/i;
  const DOSSIER_COTE = [
    [/\.(mp4|mov|avi|mkv|3gp|webm)$/i, 'vidéo'], [/\.(rar|7z|gz|tar)$/i, 'archive RAR, 7z ou TAR : ouvre-la sur ton ordinateur'],
    [/\.(docx?|odt|pages|rtf|txt)$/i, 'texte : SkanFact n\'en importe rien'], [/\.(pptx?|key|odp)$/i, 'présentation']];
  const DOSSIER_MOTS = [
    ['salaries', /salaire|paie|personnel|employe|cnss/],
    ['ventes', /(^|[^a-z])ca([^a-z]|$)|chiffre|vente|recette/],
    ['stock', /economat|stock|inventaire/],
    ['catalogue', /menu|carte|tarif|catalogue|article|produit|prix/],
    ['clients', /client/], ['fournisseurs', /fournisseur/], ['achats', /achat|facture|depense/]];
  const DOSSIER_MOIS = ['janv', 'fev', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec'];
  const sansAccents = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Le mois d'un chemin : « 03-2025 », « 2025-03 », « mars 2025 » (le dossier le plus proche du fichier d'abord).
  function moisDuChemin(rel) {
    const parts = sansAccents(rel).split('/').reverse();
    for (const x of parts) {
      let m = /(?:^|[^0-9])(0?[1-9]|1[0-2])[-_. ](20\d\d)(?:[^0-9]|$)/.exec(x);
      if (m) return `${m[2]}-${String(m[1]).padStart(2, '0')}`;
      m = /(?:^|[^0-9])(20\d\d)[-_. ](0[1-9]|1[0-2])(?:[^0-9]|$)/.exec(x);
      if (m) return `${m[1]}-${m[2]}`;
      const i = DOSSIER_MOIS.findIndex(n => new RegExp(`(^|[^a-z])${n}[a-z]*[ _.-]*(20\\d\\d)`).test(x));
      if (i >= 0) return `${/(20\d\d)/.exec(x.slice(x.indexOf(DOSSIER_MOIS[i])))[1]}-${String(i + 1).padStart(2, '0')}`;
    }
    return null;
  }
  function trierDossier(fichiers) {
    const r = { factures: [], documents: [], cotes: [], systeme: 0, dossiers: 0, periode: null, poids: 0 };
    const dossiers = new Set(), mois = [];
    (fichiers || []).forEach((f, i) => {
      const nom = String(f.name || ''), rel = String(f.rel || nom);
      if (DOSSIER_SYSTEME.test(nom) || rel.split('/').some(x => x.startsWith('.') || x === '__MACOSX')) { r.systeme++; return; }
      r.poids += Number(f.size) || 0;
      // Les SOUS-dossiers : le dossier choisi lui-même (le premier nom du chemin) ne se compte pas.
      if (rel.split('/').length > 2) dossiers.add(rel.slice(0, rel.lastIndexOf('/')));
      // `motif` : ce que le navigateur a déjà dit du fichier (une archive ZIP qui ne s'ouvre pas, avec sa raison).
      if (f.motif) { r.cotes.push({ i, raison: f.motif }); return; }
      const cote = DOSSIER_COTE.find(([re]) => re.test(nom));
      if (cote) { r.cotes.push({ i, raison: cote[1] }); return; }
      const tableur = DOSSIER_TABLEUR.test(nom), piece = DOSSIER_PHOTO.test(nom) || DOSSIER_PDF.test(nom);
      if (!tableur && !piece) { r.cotes.push({ i, raison: 'format que SkanFact ne sait pas lire' }); return; }
      if (f.tropLourd) { r.cotes.push({ i, raison: 'fichier de plus de 300 Mo' }); return; }
      // Le nom du FICHIER désigne un document ; celui des dossiers, seulement pour un tableur (« Factures fournisseurs/ »
      // range des factures, pas une liste de fournisseurs).
      const motsNom = sansAccents(nom.replace(/\.[^.]+$/, '')), motsTout = sansAccents(rel.replace(/\.[^.]+$/, ''));
      const mot = (DOSSIER_MOTS.find(([, re]) => re.test(motsNom)) || (tableur ? DOSSIER_MOTS.find(([, re]) => re.test(motsTout)) : null) || [null])[0];
      if (piece && (!mot || mot === 'achats' || mot === 'fournisseurs' || mot === 'clients')) {
        r.factures.push(i);
        const m = moisDuChemin(rel);
        if (m) mois.push(m);
        return;
      }
      if (piece && mot === 'salaries') { r.cotes.push({ i, raison: 'bulletin ou état de paie : SkanFact ne l\'importe pas encore' }); return; }
      if (piece && mot === 'stock') { r.cotes.push({ i, raison: 'économat ou inventaire en photo : importe-le depuis un tableur' }); return; }
      // Un tableur ou un document nommé : coché quand son nom est clair ; l'économat (stock de départ ?) et un tableur sans
      // nom parlant attendent la personne.
      r.documents.push({ i, dest: mot || 'achats', coche: !!mot && mot !== 'stock', tableur });
    });
    r.dossiers = dossiers.size;
    if (mois.length) { mois.sort(); r.periode = { de: mois[0], a: mois[mois.length - 1] }; }
    return r;
  }

  // ---------- les factures de vente d'avant SkanFact (1.390.298 ; décision du 16/12/2026) ----------
  // Une collection À PART (`ventesAvant`), jamais `documents` : une facture d'avant garde son numéro d'origine, n'est ni
  // renumérotée, ni réémise, ni scellée, ni dans le journal des ventes, ni dans la TVA (déclarée ailleurs). Elle se lit dans
  // la fiche du client et les statistiques ; son reste à payer (`reste`) se suit. Le plan, comme celui des achats : chaque
  // ligne lue devient une facture d'avant neuve, DÉJÀ là (même client, même numéro, déjà importée ou émise dans SkanFact),
  // ou À VÉRIFIER (un doute du serveur, une date à venir, la même pièce deux fois dans le fichier).
  // `payeesParDefaut` : ce que vaut une ligne dont le fichier ne dit pas si elle est payée (la personne le choisit ; `muette` la désigne).
  // (1.390.497) « Reste à payer » se lit, et une facture à encaisser prend une échéance : sans elle, elle n'entrait jamais dans les relances (constat 172).
  function planImportVentesAvant(prop, data, todayIso, payeesParDefaut) {
    const t = todayIso || today();
    const norm = x => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const mf = x => String(x || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    const nombre = x => (x == null || x === '' ? null : Number(x));
    const neufs = new Map();
    const vus = new Set();
    const lignes = (prop && Array.isArray(prop.lignes) ? prop.lignes : []).map(l => {
      const raisons = (l.doutes || []).filter(d => d !== 'sans fournisseur');
      const nomClient = String(l.fournisseur || '').trim();
      if (!nomClient) raisons.push('sans client');
      const connu = (data.clients || []).find(x => l.matricule && mf(x.matricule) && mf(x.matricule) === mf(l.matricule))
        || (data.clients || []).find(x => nomClient && norm(x.name) === norm(nomClient)) || null;
      if (!connu && nomClient && !neufs.has(norm(nomClient))) neufs.set(norm(nomClient), { name: nomClient, matricule: String(l.matricule || '').trim() });
      const ttc = nombre(l.ttc);
      const date = l.date || '';
      if (date && date > t) raisons.push('sa date est à venir');
      const numero = String(l.numero || '').trim();
      const paye = l.paye == null ? !!payeesParDefaut : !!l.paye;
      const du = paye || ttc == null || ttc < 0 ? 0 : l.reste == null ? ttc : Number(l.reste);
      const posee = !l.echeance && du > 0.0005 ? echeancePour(date || t, connu, data.company) : '';
      const vente = { id: uid(), number: numero, date: date || t, dueDate: l.echeance || posee, clientId: connu ? connu.id : '', subject: String(l.objet || '').trim(),
        ht: nombre(l.ht), tva: nombre(l.tva), timbre: nombre(l.timbre), ttc: ttc == null ? 0 : ttc, avoir: ttc != null && ttc < 0,
        paye, payeLe: paye ? l.payeLe || '' : '', reste: du, payments: [], source: 'import' };
      // (1.390.497) Sans client, elle ne se retrouve sur aucune fiche ; sans montant, elle ne dit rien ; sans date, elle prenait celle du jour : comme dans la reprise
      // par un tableur, elle n'entre pas.
      let statut = !nomClient || ttc == null || !date ? 'refus' : raisons.length ? 'verifier' : 'nouveau';
      const k = `${norm(nomClient)}|${norm(numero)}`;
      if (numero && statut !== 'refus') { if (vus.has(k)) { statut = 'verifier'; raisons.push('la même facture est deux fois dans le fichier'); } vus.add(k); }
      let jumeau = '';
      if (numero) {
        const meme = x => norm(x.number) === norm(numero);
        const avant = connu ? (data.ventesAvant || []).find(x => x.clientId === connu.id && meme(x)) : null;
        const emise = (data.documents || []).find(x => (x.type === 'facture' || x.type === 'avoir') && x.number && meme(x));
        if (avant) { statut = 'deja'; jumeau = avant.id; } else if (emise) { statut = 'deja'; jumeau = emise.id; raisons.push('ce numéro est celui d\'une facture émise dans SkanFact'); }
      }
      return { ou: l.ou, statut, raisons, vente, client: connu ? connu.name : nomClient, clientNeuf: !connu && !!nomClient, jumeau, jour: date, muette: l.paye == null && !vente.avoir, posee: !!posee };
    });
    return { lignes, clientsNeufs: Array.from(neufs.values()) };
  }

  function appliquerImportVentesAvant(data, plan, choisis) {
    const pris = new Set(choisis || []);
    const norm = x => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const crees = { clients: [], ventes: [] };
    const parNom = new Map();
    data.ventesAvant = data.ventesAvant || []; data.clients = data.clients || [];
    plan.lignes.forEach((l, i) => {
      if (l.statut === 'deja' || l.statut === 'refus' || !pris.has(i)) return;
      const v = JSON.parse(JSON.stringify(l.vente));
      if (!v.clientId && l.client) {
        let c = parNom.get(norm(l.client));
        if (!c) {
          const neuf = (plan.clientsNeufs || []).find(n => norm(n.name) === norm(l.client)) || { name: l.client, matricule: '' };
          c = clientVierge({ name: neuf.name, matricule: neuf.matricule });
          data.clients.push(c); crees.clients.push(c.id); parNom.set(norm(l.client), c);
        }
        v.clientId = c.id;
      }
      v.importeLe = today();
      data.ventesAvant.push(v); crees.ventes.push(v.id);
    });
    return crees;
  }

  // Ce qu'un client a acheté avant SkanFact : ses factures d'avant, leur total et ce qui en reste à payer. (1.390.497) Rangées par client une fois par lot : la liste
  // de mille cinq cents clients les lit pour chacun.
  const ventesAvantParClient = data => duLot(data, 'ventesAvantParClient', () => {
    const m = new Map();
    (data.ventesAvant || []).forEach(v => { if (!m.has(v.clientId)) m.set(v.clientId, []); m.get(v.clientId).push(v); });
    return m;
  });
  function ventesAvantDuClient(data, clientId) {
    const liste = (ventesAvantParClient(data).get(clientId) || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return { liste, total: round3(liste.reduce((s, v) => s + (Number(v.ttc) || 0), 0)), reste: round3(liste.reduce((s, v) => s + (Number(v.reste) || 0), 0)) };
  }

  // (1.390.302) Les factures d'avant SkanFact qui restent à encaisser, toutes clientes confondues : la liste que l'accueil
  // annonce (« et 1 200,000 d'avant SkanFact ») et que la fenêtre montre, calculées par CETTE fonction (un compteur et la
  // liste qu'il annonce, une seule fonction). Les plus en retard d'abord ; une facture sans échéance n'est pas en retard.
  function ventesAvantOuvertes(data, todayIso) {
    const t = todayIso || today();
    const nomDe = id => ((data.clients || []).find(c => c.id === id) || {}).name || '';
    const liste = (data.ventesAvant || []).filter(v => Number(v.reste) > 0.0005).map(v => {
      const retard = v.dueDate && v.dueDate < t ? daysBetween(v.dueDate, t) : 0;
      return { v, client: nomDe(v.clientId), reste: round3(Number(v.reste)), retard };
    }).sort((a, b) => b.retard - a.retard || String(a.v.date).localeCompare(String(b.v.date)));
    return { liste, total: round3(liste.reduce((s, x) => s + x.reste, 0)), enRetard: round3(liste.filter(x => x.retard > 0).reduce((s, x) => s + x.reste, 0)) };
  }

  // Encaisser (en tout ou en partie) une facture d'avant : le règlement se range DANS la facture d'avant (`payments`),
  // et la Trésorerie (`cashMovements`) comme les écritures (`paymentsJournal`) le lisent là : deux chemins, un chiffre.
  // Le contrôle passe AVANT d'écrire : rien n'est touché quand il refuse. Rend le règlement créé, ou { refus }.
  function encaisserVenteAvant(data, id, r, todayIso) {
    const v = (data.ventesAvant || []).find(x => x.id === id);
    if (!v) return { refus: 'Cette facture d\'avant n\'existe plus.' };
    const reste = round3(Number(v.reste) || 0);
    // (1.390.498) Ce que le client garde pour l'État en payant : la facture s'en solde aussi, et l'attestation se réclame. Sans elle, ces dinars restaient « à encaisser » pour toujours.
    const montant = round3(Number(r && r.amount)), rs = round3(Number(r && r.rs) || 0), ensemble = round3(montant + rs);
    const date = String((r && r.date) || todayIso || today());
    if (reste <= 0.0005) return { refus: `${v.number || 'Cette facture'} est déjà payée.` };
    if (!(montant > 0)) return { refus: 'Le montant reçu doit être plus grand que zéro.' };
    if (rs < 0) return { refus: 'La retenue gardée par ton client ne peut pas être négative.', champ: 'rs' };
    if (ensemble > reste + 0.0005) return rs ? { refus: `Le montant reçu et la retenue font ${money(ensemble)} : c'est plus que ce qui reste à encaisser (${money(reste)}).`, champ: 'rs' }
      : { refus: `Le montant reçu (${money(montant)}) dépasse ce qui reste à encaisser (${money(reste)}).` };
    if (date > (todayIso || today())) return { refus: 'La date du règlement est à venir : un encaissement se note le jour où l\'argent arrive.' };
    if (v.date && date < v.date) return { refus: `La date du règlement est avant celle de la facture (${fmtDate(v.date)}).` };
    const p = { id: uid(), date, amount: montant, method: String((r && r.method) || 'especes'), reference: String((r && r.reference) || '').trim(), accountId: compteAEcrire(data, r && r.accountId, (r && r.method) || 'especes'), ...(rs ? { rs } : null) };
    v.payments = (v.payments || []).concat([p]);
    v.reste = round3(reste - ensemble);
    if (v.reste <= 0.0005) { v.reste = 0; v.paye = true; v.payeLe = date; }
    return { reglement: p };
  }
  // Le geste « Annuler » de l'encaissement : le règlement s'en va, ce qu'il soldait redevient dû.
  function annulerEncaissementVenteAvant(data, id, reglementId) {
    const v = (data.ventesAvant || []).find(x => x.id === id);
    const p = v && (v.payments || []).find(x => x.id === reglementId);
    if (!p) return false;
    v.payments = v.payments.filter(x => x.id !== reglementId);
    v.reste = round3((Number(v.reste) || 0) + (Number(p.amount) || 0) + (Number(p.rs) || 0));
    if (v.reste > 0.0005) { v.paye = false; v.payeLe = ''; }
    return true;
  }

  // (1.390.343, essai comptable T16/T35) Une facture d'avant SkanFact saisie À LA MAIN, depuis la fiche du client : la
  // créance qu'on reprend au démarrage (« il me devait 2 400 DT sur sa facture F-118 ») sans passer par l'IA. Elle rejoint
  // les factures importées : elle s'encaisse, se relance et se lit à l'accueil, hors TVA et hors journal des ventes. Le
  // contrôle passe AVANT d'écrire ; un refus nomme la case (`champ`). `f` : { number, date, dueDate, ttc, reste, subject }.
  // (1.390.497) Une facture d'avant se corrige aussi (`v`, celle qui existe) : une faute de frappe y restait pour toujours. Le même contrôle, plus ce que ses
  // règlements notés ici imposent : elle ne vaut pas moins que ce qui en a été reçu, et n'est pas datée d'après.
  function lireVenteAvant(data, clientId, f, todayIso, v) {
    const t = todayIso || today();
    const norm = x => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const c = (data.clients || []).find(x => x.id === clientId);
    if (!c) return { refus: 'Ce client n\'existe plus.', champ: '' };
    const number = String((f && f.number) || '').trim();
    const date = String((f && f.date) || '');
    const dueDate = String((f && f.dueDate) || '');
    const ttc = round3(Number(f && f.ttc));
    const reste = f && f.reste != null && f.reste !== '' ? round3(Number(f.reste)) : ttc;
    if (!number) return { refus: 'Écris le numéro qu\'elle portait : c\'est lui que ton client retrouvera dans ses papiers.', champ: 'number' };
    const meme = x => norm(x.number) === norm(number);
    if ((data.ventesAvant || []).some(x => x !== v && x.clientId === clientId && meme(x))) return { refus: `La facture ${number} ${Compta.deNom(c.name)} est déjà là, parmi ses factures d'avant SkanFact.`, champ: 'number' };
    if ((data.documents || []).some(x => (x.type === 'facture' || x.type === 'avoir') && x.number && meme(x))) return { refus: `${number} est le numéro d'une facture émise dans SkanFact : celle-là se suit déjà.`, champ: 'number' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { refus: 'Indique la date de la facture.', champ: 'date' };
    if (date > t) return { refus: 'Sa date est à venir : une facture d\'avant SkanFact date d\'avant aujourd\'hui.', champ: 'date' };
    if (dueDate && dueDate < date) return { refus: `L'échéance est avant la date de la facture (${fmtDate(date)}).`, champ: 'dueDate' };
    if (!(ttc > 0)) return { refus: 'Le montant TTC doit être plus grand que zéro.', champ: 'ttc' };
    if (!(reste >= 0)) return { refus: 'Ce qui reste à encaisser ne peut pas être négatif.', champ: 'reste' };
    if (reste > ttc + 0.0005) return { refus: `Ce qui reste à encaisser (${money(reste)}) dépasse le montant de la facture (${money(ttc)}).`, champ: 'reste' };
    const recus = ((v && v.payments) || []), recu = round3(recus.reduce((s, p) => s + (Number(p.amount) || 0) + (Number(p.rs) || 0), 0)), premier = recus.map(p => p.date).filter(Boolean).sort()[0] || '';
    if (reste + recu > ttc + 0.0005) return { refus: `Tu as déjà reçu ${money(recu)} sur cette facture${recus.some(p => Number(p.rs)) ? ', retenue comprise' : ''} : il ne peut pas en rester plus de ${money(round3(ttc - recu))}.`, champ: 'reste' };
    if (premier && premier < date) return { refus: `Un règlement de cette facture est noté le ${fmtDate(premier)} : sa date ne peut pas être après.`, champ: 'date' };
    return { champs: { number, date, dueDate, subject: String((f && f.subject) || '').trim(), ttc, reste: reste <= 0.0005 ? 0 : reste, paye: reste <= 0.0005 } };
  }
  function ajouterVenteAvant(data, clientId, f, todayIso) {
    const lu = lireVenteAvant(data, clientId, f, todayIso);
    if (lu.refus) return lu;
    const { number, date, dueDate, subject, ttc, reste, paye } = lu.champs;
    const v = { id: uid(), number, date, dueDate, clientId, subject, ht: null, tva: null, timbre: null, ttc, avoir: false,
      paye, payeLe: '', reste, payments: [], source: 'saisie', saisieLe: todayIso || today() };
    data.ventesAvant = (data.ventesAvant || []).concat([v]);
    return { vente: v };
  }
  // Rend la facture telle qu'elle était (`avant`), pour « Annuler ». Un montant corrigé emporte le hors taxes lu dans l'ancien fichier : il ne lui correspond plus.
  function modifierVenteAvant(data, id, f, todayIso) {
    const v = (data.ventesAvant || []).find(x => x.id === id);
    if (!v) return { refus: 'Cette facture d\'avant n\'existe plus.', champ: '' };
    const lu = lireVenteAvant(data, v.clientId, f, todayIso, v);
    if (lu.refus) return lu;
    const avant = JSON.parse(JSON.stringify(v));
    Object.assign(v, lu.champs, round3(Number(v.ttc)) === lu.champs.ttc ? {} : { ht: null, tva: null, timbre: null }, lu.champs.paye ? {} : { payeLe: '' });
    return { vente: v, avant };
  }
  // Une facture d'avant entrée par erreur se retire, sauf si de l'argent est noté dessus : la Trésorerie et les écritures le portent.
  function retirerVenteAvant(data, id) {
    const v = (data.ventesAvant || []).find(x => x.id === id);
    if (!v) return { refus: 'Cette facture d\'avant n\'existe plus.' };
    const n = (v.payments || []).length;
    if (n) return { refus: `${n > 1 ? `${n} règlements sont notés` : 'Un règlement est noté'} sur ${v.number || 'cette facture'} : retire-${n > 1 ? 'les' : 'le'} d'abord.` };
    data.ventesAvant = data.ventesAvant.filter(x => x.id !== id);
    return { vente: v };
  }

  // ---------- ce qu'on devait à ses fournisseurs avant SkanFact (1.390.498 ; docs/avant-skanfact.md) ----------
  // Une facture d'avant a la forme d'un achat, dans `achatsAvant` (voir `achatsEtAvant`) : sa seule ligne porte ce qu'il en restait à payer le jour où on l'a reprise, retenue comprise ;
  // `ttc` dit ce qu'elle valait. Elle se règle donc par les fenêtres d'un achat, dans sa devise, et la retenue qu'on y garde se déclare le mois du règlement. Sa TVA ne se récupère pas ici
  // (elle l'a été dans les comptes d'avant) : on ne la garde que pour l'attestation de la retenue, qui dit le hors taxe et la TVA de ce qu'on règle.
  const LIGNE_AVANT = 'Facture d\'avant SkanFact';
  // Où elle en est, dans sa devise : ce qu'on lui a versé et gardé ici, ce qu'il en reste (`reste`, retenue comprise) et ce qu'on versera (`net`). Un avoir reçu depuis s'en déduit,
  // comme de tout achat (`data` : sans lui, on ne le voit pas).
  function etatAchatAvant(p, company, data) {
    const rs = retenueDesReglements(p, company, data), b = purchaseBalance(p, company, data), aRetenir = round3(rs.due - rs.operee), verse = round3((p.payments || []).reduce((s, x) => s + (Number(x.amount) || 0), 0));
    return { verse, retenu: rs.operee, reste: round3(b.remaining + aRetenir), net: b.remaining, aRetenir };
  }
  function achatsAvantDuFournisseur(data, company, supplierId) {
    const liste = ((data || {}).achatsAvant || []).filter(p => p.supplierId === supplierId).sort((a, b) => String(b.date).localeCompare(String(a.date))).map(p => ({ p, ...etatAchatAvant(p, company, data) }));
    const somme = lire => round3(liste.reduce((s, x) => s + toBase(x.p, lire(x), company), 0));
    return { liste, total: somme(x => Number(x.p.ttc) || 0), net: somme(x => x.net), aRetenir: somme(x => x.aRetenir) };
  }
  // Le contrôle passe avant d'écrire ; un refus nomme la case (`champ`). `f` : { number, date, dueDate, ttc, reste, subject, currency, exchangeRate, withholdingRate, vatRate, fees }.
  // `p` : celle qui existe et qu'on corrige ; ce que ses règlements ont fixé (sa monnaie, sa retenue) ne change plus.
  function lireAchatAvant(data, company, supplierId, f, todayIso, p) {
    const t = todayIso || today(), x = f || {}, norm = y => String(y || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const s = (data.suppliers || []).find(y => y.id === supplierId);
    if (!s) return { refus: 'Ce fournisseur n\'existe plus.', champ: '' };
    const base = normCurrency((company || {}).currency || 'DT'), devise = normCurrency(x.currency || base), ailleurs = devise !== base, mo = n => money(n, devise), rd = arrondiDevise(devise);
    const number = String(x.number || '').trim(), date = String(x.date || ''), dueDate = String(x.dueDate || '');
    const ttc = rd(Number(x.ttc)), reste = x.reste != null && x.reste !== '' ? rd(Number(x.reste)) : ttc;
    const taux = Number(x.withholdingRate) || 0, timbre = rd(Number(x.fees) || 0), cours = ailleurs ? Number(x.exchangeRate) : 1;
    const tva = taux && !ailleurs ? Number(x.vatRate) || 0 : 0;
    const meme = y => y !== p && y.supplierId === supplierId && norm(y.number) === norm(number);
    if (!number) return { refus: 'Écris le numéro qu\'elle porte : c\'est lui que ton fournisseur te redira.', champ: 'number' };
    if ((data.achatsAvant || []).some(meme)) return { refus: `La facture ${number} ${Compta.deNom(s.name)} est déjà là, parmi ce que tu lui devais avant SkanFact.`, champ: 'number' };
    if ((data.purchases || []).some(y => (y.kind || 'facture') === 'facture' && meme(y))) return { refus: `La facture ${number} ${Compta.deNom(s.name)} est déjà dans tes achats : c'est là qu'elle se paie.`, champ: 'number' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { refus: 'Indique la date de la facture.', champ: 'date' };
    if (date > t) return { refus: 'Sa date est à venir : une facture d\'avant SkanFact date d\'avant aujourd\'hui.', champ: 'date' };
    if (dueDate && dueDate < date) return { refus: `L'échéance est avant la date de la facture (${fmtDate(date)}).`, champ: 'dueDate' };
    if (!(ttc > 0)) return { refus: 'Le montant TTC doit être plus grand que zéro.', champ: 'ttc' };
    if (!(reste >= 0)) return { refus: 'Ce qui reste à payer ne peut pas être négatif.', champ: 'reste' };
    if (reste > ttc + 0.0005) return { refus: `Ce qui reste à payer (${mo(reste)}) dépasse le montant de la facture (${mo(ttc)}).`, champ: 'reste' };
    if (ailleurs && !(cours > 0)) return { refus: `Écris combien vaut 1 ${devise} : ce que tu dois se compte dans ta monnaie.`, champ: 'exchangeRate' };
    if (!(taux >= 0 && taux < 100)) return { refus: 'Un taux de retenue va de 0 à 100 %.', champ: 'withholdingRate' };
    if (!(tva >= 0 && tva <= 100)) return { refus: 'Un taux de TVA va de 0 à 100 %.', champ: 'vatRate' };
    if (timbre < 0 || timbre > reste + 0.0005) return { refus: `Le timbre ne peut pas dépasser ce qui reste à payer (${mo(reste)}).`, champ: 'fees' };
    // Ce qui en est déjà réglé, gardé ou déduit : la correction du reste n'y touche pas.
    const regle = p ? round3(purchaseTotals(p, company).totalTTC - etatAchatAvant(p, company, data).reste) : 0;
    const premier = ((p && p.payments) || []).map(y => (y.effet && y.effet.recuLe) || y.date).filter(Boolean).sort()[0] || '';
    if (premier) {
      if (devise !== normCurrency(p.currency || base)) return { refus: 'Un règlement est noté sur cette facture : sa monnaie ne change plus.', champ: 'currency' };
      if (Math.abs(taux - (Number(p.withholdingRate) || 0)) > 0.0005) return { refus: 'Un règlement est noté sur cette facture : sa retenue ne change plus.', champ: 'withholdingRate' };
      if (premier < date) return { refus: `Un règlement de cette facture est noté le ${fmtDate(premier)} : sa date ne peut pas être après.`, champ: 'date' };
    }
    const brut = rd(reste + regle - timbre), ht = tva ? rd(brut / (1 + tva / 100)) : brut;
    if (reste + regle > ttc + 0.0005) return { refus: `Tu as déjà réglé ${mo(regle)} sur cette facture${p && Number(p.withholdingRate) ? ', retenue comprise' : ''} : il ne peut pas en rester plus de ${mo(round3(ttc - regle))}.`, champ: 'reste' };
    return { champs: { number, date, dueDate, subject: String(x.subject || '').trim(), ttc, currency: ailleurs ? devise : (company || {}).currency || 'DT', exchangeRate: ailleurs ? cours : 1, withholdingRate: taux, fees: timbre,
      lines: [{ label: LIGNE_AVANT, qty: 1, unitPrice: ht, vatRate: tva, ...(tva ? { ttcTicket: brut } : null), deductible: false, destination: 'charge' }] } };
  }
  function ajouterAchatAvant(data, company, supplierId, f, todayIso, source) {
    const lu = lireAchatAvant(data, company, supplierId, f, todayIso);
    if (lu.refus) return lu;
    // `tvaRecuperable` est la règle de l'entreprise, qu'un avoir rattaché suivra ; c'est sa ligne qui dit que la TVA d'avant ne se récupère pas ici.
    const p = { id: uid(), avant: true, kind: 'facture', supplierId, ...lu.champs, category: '', achatLie: '', tvaRecuperable: assujettiTVA(company), payments: [], attachments: [], source: source || 'saisie', saisieLe: todayIso || today(), createdAt: Date.now() };
    data.achatsAvant = (data.achatsAvant || []).concat([p]);
    return { achat: p };
  }
  // Rend la facture telle qu'elle était (`avant`), pour « Annuler ».
  function modifierAchatAvant(data, company, id, f, todayIso) {
    const p = (data.achatsAvant || []).find(x => x.id === id);
    if (!p) return { refus: 'Cette facture d\'avant n\'existe plus.', champ: '' };
    const lu = lireAchatAvant(data, company, p.supplierId, f, todayIso, p);
    if (lu.refus) return lu;
    const avant = JSON.parse(JSON.stringify(p));
    Object.assign(p, lu.champs);
    return { achat: p, avant };
  }
  // Une facture d'avant entrée par erreur se retire, sauf si un règlement est noté dessus : la Trésorerie, les écritures et la déclaration du mois le portent.
  function retirerAchatAvant(data, id) {
    const p = (data.achatsAvant || []).find(x => x.id === id);
    if (!p) return { refus: 'Cette facture d\'avant n\'existe plus.' };
    const n = (p.payments || []).length;
    if (n) return { refus: `${n > 1 ? `${n} règlements sont notés` : 'Un règlement est noté'} sur ${p.number || 'cette facture'} : retire-${n > 1 ? 'les' : 'le'} d'abord.` };
    const lie = (data.purchases || []).find(x => x.achatLie === id);
    if (lie) return { refus: `L'avoir ${lie.number || ''} en est déduit : détache-le d'abord.`.replace('  ', ' ') };
    data.achatsAvant = data.achatsAvant.filter(x => x.id !== id);
    return { achat: p };
  }

  // ---------- numéros de série, garanties et parc client (4.1.0) ----------
  // Un numéro de série est une unité physique qu'on peut suivre nommément : entrée par un achat,
  // sortie chez un client, sous garantie jusqu'à une date. C'est ce qui permet de répondre à
  // « depuis quand ce serveur est chez eux, et est-il encore garanti ? » sans fouiller un classeur.
  //
  // Le suivi par série ne remplace pas le stock en quantité : il le double pour les articles qui s'y
  // prêtent (du matériel), et `serialGap` signale quand les deux ne disent plus la même chose.

  const SERIAL_STATUSES = [
    ['stock', 'En stock'], ['vendu', 'Chez le client'], ['retour', 'Retourné'], ['hs', 'Hors service']
  ];
  const serialStatusLabel = k => (SERIAL_STATUSES.find(x => x[0] === k) || [, k])[1];
  // Durées de garantie couramment proposées. Le constructeur décide, pas l'application.
  const WARRANTY_CHOICES = [0, 6, 12, 24, 36, 60];

  function serializedItems(data) {
    return (data.catalog || []).filter(c => c.serialized);
  }

  // Fin de garantie : calculée à la SORTIE, pas à l'achat — la garantie du client court du jour où il
  // reçoit le matériel. Sans date de sortie, il n'y a pas encore de garantie à compter.
  function warrantyEnd(serial) {
    const months = Number(serial.warrantyMonths) || 0;
    if (!serial.outDate || !months) return '';
    return addDays(addMonths(serial.outDate, months, Number(serial.outDate.slice(8, 10))), -1);
  }

  // `fiches` : les articles et les clients par id, pour qui lit tout le parc d'un coup.
  function serialView(serial, data, todayIso, fiches) {
    const t = todayIso || today();
    const item = (fiches ? fiches.articles.get(serial.itemId) : (data.catalog || []).find(c => c.id === serial.itemId)) || {};
    const client = (fiches ? fiches.clients.get(serial.clientId) : (data.clients || []).find(c => c.id === serial.clientId)) || null;
    const end = warrantyEnd(serial);
    const days = end ? daysBetween(t, end) : null;
    return {
      ...serial, itemLabel: item.label || '', clientName: client ? client.name : '',
      warrantyEndDate: end,
      warrantyDays: days,
      underWarranty: !!end && end >= t,
      warrantyEndingSoon: !!end && end >= t && days <= 60,
      expired: !!end && end < t
    };
  }

  function serialList(data, filter, todayIso) {
    const f = filter || {}, parId = l => new Map((l || []).map(x => [x.id, x])), fiches = { articles: parId(data.catalog), clients: parId(data.clients) };
    return (data.serials || []).map(x => serialView(x, data, todayIso, fiches))
      .filter(x => (!f.itemId || x.itemId === f.itemId)
        && (!f.clientId || x.clientId === f.clientId)
        && (!f.status || x.status === f.status))
      .sort((a, b) => (b.inDate || '').localeCompare(a.inDate || '') || TRI_NUMERIQUE.compare((a.serial || ''), b.serial || ''));
  }

  // Les unités disponibles pour une vente : en stock, jamais sorties.
  function availableSerials(data, itemId) {
    return (data.serials || []).filter(x => x.itemId === itemId && x.status === 'stock')
      .sort((a, b) => (a.inDate || '').localeCompare(b.inDate || '') || TRI_NUMERIQUE.compare((a.serial || ''), b.serial || ''));
  }

  // Le parc d'un client : ce qu'il a chez lui, depuis quand, garanti jusqu'à quand.
  // (1.390.398) Un numéro seulement réservé, sur un brouillon, n'est pas encore chez lui : ni matériel, ni garantie qui court.
  function clientFleet(data, clientId, todayIso) {
    const pris = numerosReserves(data);
    return serialList(data, { clientId, status: 'vendu' }, todayIso).filter(x => !pris.has(x.id))
      .sort((a, b) => (b.outDate || '').localeCompare(a.outDate || ''));
  }

  // Les garanties qui se terminent bientôt : une fin de garantie est une occasion de proposer un
  // contrat de maintenance, pas une mauvaise nouvelle.
  function warrantiesEnding(data, days, todayIso) {
    const t = todayIso || today();
    const limit = addDays(t, days == null ? 60 : days), pris = numerosReserves(data);
    return serialList(data, { status: 'vendu' }, t)
      .filter(x => !pris.has(x.id) && x.warrantyEndDate && x.warrantyEndDate >= t && x.warrantyEndDate <= limit)
      .sort((a, b) => a.warrantyEndDate.localeCompare(b.warrantyEndDate));
  }

  // (1.295.0) Une fin de garantie se propose UNE fois. La pièce faite depuis la page Garanties (un contrat de
  // maintenance, ou un devis) garde les numéros qu'elle couvre (`garanties`) : la page, l'accueil et la fiche du client
  // la retrouvent, et ne poussent plus à la refaire. Une pièce annulée ne compte plus : la garantie redevient à proposer.
  // L'index se fait en un seul passage sur les pièces (un calcul qui lit tout se fait en lot).
  function propositionsDeGarantie(data) {
    const m = new Map();
    for (const d of data.documents || []) {
      if ((d.type !== 'contrat' && d.type !== 'devis') || !Array.isArray(d.garanties) || !d.garanties.length) continue;
      if (d.status === 'annulé' || d.status === 'annulée') continue;
      for (const id of d.garanties) {
        const avant = m.get(id);
        if (!avant || (d.date || '') > (avant.date || '') || ((d.date || '') === (avant.date || '') && (d.createdAt || 0) > (avant.createdAt || 0))) m.set(id, d);
      }
    }
    return m;
  }
  // Ce qui reste à proposer : les garanties qui se terminent dans la fenêtre, sans pièce qui les propose. L'accueil et
  // la page comptent par cette même fonction (6.8.1).
  function garantiesAProposer(data, days, todayIso, index) {
    const ix = index || propositionsDeGarantie(data);
    return warrantiesEnding(data, days, todayIso).filter(x => !ix.has(x.id));
  }
  // (1.390.472 ; docs/garanties.md) Le parc livré, rangé pour la page « Garanties » : ce qui est à proposer (la liste de l'accueil), les
  // propositions (une par pièce, celle qui attend un geste d'abord), ce qui est garanti, ce qui ne l'est plus sans que rien n'ait été proposé, ce
  // qui ne l'a jamais été. Un numéro seulement réservé, sur un brouillon, n'est pas encore chez le client : il n'y est pas.
  function parcDesGaranties(data, days, todayIso) {
    const t = todayIso || today(), ix = propositionsDeGarantie(data), pris = numerosReserves(data), pieces = new Map();
    const livres = serialList(data, { status: 'vendu' }, t).filter(x => !pris.has(x.id)), parFin = (a, b) => a.warrantyEndDate.localeCompare(b.warrantyEndDate);
    livres.forEach(x => { const d = ix.get(x.id); if (!d) return; if (!pieces.has(d.id)) pieces.set(d.id, { doc: d, items: [] }); pieces.get(d.id).items.push(x); });
    // Un brouillon attend qu'on l'envoie ; une pièce envoyée, une réponse, la plus ancienne d'abord ; puis ce qui a répondu, le dernier d'abord.
    const rang = d => (d.status === 'brouillon' ? 0 : ['signé', 'accepté'].includes(d.status) ? 2 : ['refusé', 'terminé'].includes(d.status) ? 3 : 1);
    const propositions = [...pieces.values()].map(p => ({ ...p, items: p.items.sort(parFin) })).sort((a, b) => rang(a.doc) - rang(b.doc)
      || (rang(a.doc) < 2 ? 1 : -1) * (a.doc.date || '').localeCompare(b.doc.date || ''));
    return { livres, propositions, aProposer: garantiesAProposer(data, days, t, ix), sous: livres.filter(x => x.underWarranty).sort(parFin),
      finies: livres.filter(x => x.expired && !ix.has(x.id)).sort(parFin), sans: livres.filter(x => !x.warrantyEndDate && !ix.has(x.id)) };
  }
  // Un client qui a plusieurs appareils en fin de garantie reçoit UNE proposition qui les nomme tous : un groupe par
  // client, dans l'ordre de la fin la plus proche. Un numéro sans client (livré sans fiche) reste seul.
  function garantiesParClient(items) {
    const g = new Map();
    for (const x of items) {
      const k = x.clientId || ('sans:' + x.id);
      if (!g.has(k)) g.set(k, { clientId: x.clientId || '', clientName: x.clientName || '', items: [] });
      g.get(k).items.push(x);
    }
    return [...g.values()].map(v => ({ ...v, items: v.items.slice().sort((a, b) => (a.warrantyEndDate || '').localeCompare(b.warrantyEndDate || '')) }))
      .map(v => ({ ...v, premiere: v.items[0].warrantyEndDate }))
      .sort((a, b) => a.premiere.localeCompare(b.premiere) || a.clientName.localeCompare(b.clientName, 'fr'));
  }
  // (1.322.0) LE PARC SOUS GARANTIE à une date, pour le comptable : à la clôture, il juge s'il faut une provision pour les
  // réparations que l'entreprise fera gratuitement. Ce qu'il lui faut, par article : combien d'appareils livrés sont encore
  // garantis ce jour-là, ce qu'ils ont été vendus hors taxes (la ligne de la pièce qui les a livrés, remises comprises, en
  // dinars) et jusqu'à quand court la plus longue garantie ; et, pour l'année, combien d'appareils garantis ont été vendus.
  // Ni client ni numéro de série : le comptable n'en a pas besoin pour juger.
  function venteHTDeLUnite(doc, itemId, company) {
    if (!doc) return 0;
    const t = computeTotals(doc, company);
    const l = (t.lines || []).find(x => !x.titre && x.itemId === itemId && x.qty > 0);
    if (!l || !(t.totalHT > 0)) return 0;
    return round3(toBase(doc, (l.ht / l.qty) * (t.netHT / t.totalHT), company));
  }
  function etatDesGaranties(data, dateIso, company) {
    const date = String(dateIso || today()).slice(0, 10), annee = date.slice(0, 4);
    const co = company || data.company || {};
    const docs = new Map((data.documents || []).map(d => [d.id, d]));
    const libelle = id => String(((data.catalog || []).find(c => c.id === id) || {}).label || 'Article').trim();
    const parArticle = new Map(), clients = new Set();
    let nombre = 0, ht = 0, anNombre = 0, anHt = 0;
    const pris = numerosReserves(data);
    for (const x of data.serials || []) {
      if (pris.has(x.id)) continue;
      const fin = warrantyEnd(x);
      if (!fin || !x.outDate || x.outDate > date) continue;
      const v = venteHTDeLUnite(docs.get(x.outDocId), x.itemId, co);
      if (x.outDate.slice(0, 4) === annee) { anNombre += 1; anHt = round3(anHt + v); }
      if (x.status !== 'vendu' || fin < date) continue;
      const a = parArticle.get(x.itemId) || { libelle: libelle(x.itemId), nombre: 0, ht: 0, fin: '' };
      a.nombre += 1; a.ht = round3(a.ht + v); if (fin > a.fin) a.fin = fin;
      parArticle.set(x.itemId, a);
      nombre += 1; ht = round3(ht + v); if (x.clientId) clients.add(x.clientId);
    }
    const articles = [...parArticle.values()].sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr'));
    return { date, nombre, clients: clients.size, ht, articles, annee: { nombre: anNombre, ht: anHt } };
  }
  // La ligne d'une proposition : l'appareil, son numéro, et le jour où la maintenance prend le relais de la garantie.
  // Le prix reste à zéro : SkanFact ne l'invente pas (la règle inconnue ne fait rien).
  function ligneDeMaintenance(x) {
    // (1.390.472) Une garantie déjà finie : la maintenance ne commence pas dans le passé, la ligne dit depuis quand il n'est plus garanti.
    const relais = x.warrantyEndDate && !x.expired ? addDays(x.warrantyEndDate, 1) : '';
    // Le numéro va dans la description : la désignation reste courte (elle se lit en entier sur la pièce et le PDF).
    return { label: `Maintenance : ${x.itemLabel || 'appareil'}`,
      description: `N° de série ${x.serial || '—'}${relais ? ` · à partir du ${fmtDate(relais)}, à la fin de la garantie du constructeur` : x.expired ? ` · garantie du constructeur finie depuis le ${fmtDate(x.warrantyEndDate)}` : ''}.` };
  }

  // Le stock compté en quantité et le stock compté en numéros doivent dire la même chose. Quand ils
  // divergent, c'est qu'un numéro n'a pas été saisi à l'entrée ou pas attribué à la sortie.
  // (1.390.397) Un numéro choisi sur un brouillon est réservé, pas sorti : la quantité ne bouge qu'à l'émission, et l'accueil disait
  // « les numéros ne collent pas au stock » tant que la facture attendait. Une ligne partie avec son bon est déjà sortie, elle.
  // (1.390.398) Pas plus que les unités de ses lignes : le numéro de trop, lui, est un vrai écart.
  function numerosReserves(data) {
    const brouillons = new Map((data.documents || []).filter(d => d.status === 'brouillon' && (d.type === 'facture' || d.type === 'livraison')).map(d => [d.id, d]));
    const reste = new Map(), out = new Set();
    (data.serials || []).forEach(x => {
      const d = x.status === 'vendu' && x.outDocId ? brouillons.get(x.outDocId) : null;
      if (!d) return;
      const k = `${d.id}|${x.itemId}`;
      if (!reste.has(k)) reste.set(k, (d.lines || []).filter(l => !l.noDiscount && !sortieAuBon(d, l) && (itemOfLine(l, data) || {}).id === x.itemId).reduce((n, l) => n + (Number(l.qty) || 0), 0));
      if (reste.get(k) > 0) { reste.set(k, reste.get(k) - 1); out.add(x.id); }
    });
    return out;
  }
  // (1.390.399) Ce qu'un vendeur qui ne tient pas le stock renvoie d'une unité (serveur/v10/series.ts) : la version du
  // serveur (`avant`, en JSON comme `apres`), avec la pièce qui la fait sortir, ou plus aucune. Le reste de sa fiche (son numéro, son
  // article) est au stock. Rien de tel n'a changé : la version du serveur, telle quelle.
  const SORTIE_DE_SERIE = ['status', 'outDocId', 'outDate', 'clientId', 'warrantyMonths'];
  function serieVendue(avant, apres) {
    if (avant === apres) return avant;
    const a = JSON.parse(avant), b = JSON.parse(apres), change = SORTIE_DE_SERIE.filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    return change.length ? JSON.stringify({ ...a, ...Object.fromEntries(change.map(k => [k, b[k]])) }) : avant;
  }
  // Un numéro tenu par la pièce, ou par le bon de livraison dont elle est tirée.
  function numeroDeLaVente(doc, x) { return !!x.outDocId && (x.outDocId === doc.id || bonsDeFacture(doc).some(b => b.id === x.outDocId)); }
  function serialGap(data, itemId, todayIso, reserves) {
    const item = (data.catalog || []).find(c => c.id === itemId);
    if (!item || !item.serialized || !item.tracked) return null;
    const pris = reserves || numerosReserves(data);
    const qty = stockOf(data, itemId, todayIso).qty;
    const serials = (data.serials || []).filter(x => x.itemId === itemId && (x.status === 'stock' || pris.has(x.id))).length;
    const gap = round3(qty - serials);
    return gap === 0 ? null : { itemId, label: item.label, qty, serials, gap, reserves: (data.serials || []).filter(x => x.itemId === itemId && pris.has(x.id)).length };
  }

  // L'accueil et la page Stock disent l'écart avec les mêmes mots : ce qui est libre, et ce qu'un brouillon retient.
  function phraseEcartSeries(g) {
    const libres = g.serials - (g.reserves || 0);
    return `${String(g.qty).replace('.', ',')} en stock, ${plFr(libres, 'numéro')} disponible${sAccord(libres)}${g.reserves ? ` et ${g.reserves} réservé${sAccord(g.reserves)} sur un brouillon` : ''}`;
  }
  function serialGaps(data, todayIso) {
    const items = serializedItems(data);
    if (!items.length) return [];
    const pris = numerosReserves(data);
    return items.map(c => serialGap(data, c.id, todayIso, pris)).filter(Boolean);
  }

  // ---------- immobilisations et amortissements (3.5.0) ----------
  // Une immobilisation n'est pas une charge : elle reste dans l'entreprise et se déduit un peu chaque
  // année. Le module transforme une ligne d'achat marquée « immobilisation » en un bien amortissable,
  // et calcule la dotation de chaque exercice ainsi que la valeur nette comptable.
  //
  // Amortissement LINÉAIRE, prorata temporis au jour, base 360 (12 mois de 30 jours) : c'est la règle
  // tunisienne usuelle. La première annuité est réduite au nombre de jours d'utilisation de l'année de
  // mise en service, et la dernière reprend ce qui reste. À VÉRIFIER avec le comptable : les durées et
  // la règle de prorata dépendent de la nature du bien et du régime.

  // Familles proposées, avec la durée d'usage couramment admise. Aucune n'est imposée : l'utilisateur
  // change la durée bien par bien, et la bulle d'aide dit que c'est au comptable de trancher.
  // Le moteur d'amortissement vit dans `compta.js` depuis la 9.6.1 : aucune de ces fonctions ne
  // prend `data` — elles prennent un BIEN — et le Cabinet, qui ne charge pas core.js, en a besoin
  // pour les dossiers hors SkanFact. Réexportées ici à l'identique : les appelants n'ont pas bougé.
  const DEFAULT_ASSET_CLASSES = Compta.DEFAULT_ASSET_CLASSES;
  const assetClassLabel = Compta.assetClassLabel;
  const assetClassYears = Compta.assetClassYears;
  const { dureeLue, anneesDuTaux, compteDeFamille, tauxParAn, motTropVite } = Compta;
  // La famille qu'un mot du nom propose (1.353.0). Une proposition, jamais une décision (À VÉRIFIER). Ici depuis la 1.390.515 : la fiche d'un bien acheté et la reprise de ses biens depuis un
  // tableur demandent la même.
  const MOTS_FAMILLE = [[/ordinateur|portable|laptop|\bpc\b|imprimante|écran|serveur|onduleur|tablette|scanner/i, 'informatique'], [/logiciel|licence/i, 'logiciel'],
    [/photocopieur|téléphone|standard|calculatrice|destructeur/i, 'bureau'], [/bureau|chaise|fauteuil|armoire|table|étagère|meuble|comptoir|rayonnage/i, 'mobilier'],
    [/voiture|véhicule|camion|camionnette|fourgon|utilitaire|moto|scooter|remorque|minibus|\b(peugeot|renault|fiat|volkswagen|isuzu|toyota|hyundai|iveco|dacia)\b|citro[eë]n|\d ?tu ?\d/i, 'transport'],
    [/climatiseur|climatisation|agencement|aménagement|cloison|vitrine|installation|enseigne/i, 'agencement'], [/bâtiment|immeuble|hangar|entrepôt|local commercial/i, 'construction'],
    [/perceuse|machine|compresseur|outil|groupe électrogène|soudure|scie|transpalette|chariot élévateur/i, 'outillage'],
    // (1.356.3) Le matériel d'un métier, pas seulement celui d'un atelier : « Four à sole 4 étages » ou « Pétrin spirale » ne proposaient aucune famille à la boulangerie.
    [/\bfours?\b|pétrin|laminoir|batteur|façonneuse|diviseuse|chambre froide|réfrigérat|frigo|congélat|cuisinière|friteuse|hotte|lave-vaisselle|trancheuse|balance|étuve|autoclave|groupe froid/i, 'outillage'],
    [/caisse enregistreuse|terminal de paiement|\btpe\b/i, 'bureau']];
  // (1.356.3) Le mot qui vient le PREMIER nomme le bien : « Réfrigérateur de comptoir » est un réfrigérateur, pas un comptoir ; à égalité, l'ordre de la table. Le mot cité est celui du nom,
  // entier : « réfrigérateur », jamais la racine « réfrigérat ».
  function familleDuBien(nom) {
    const n = String(nom || '').trim().toLowerCase();
    return MOTS_FAMILLE.map(([re, category]) => { const m = n.match(re); return m ? { i: m.index, category, mot: m[0] + (n.slice(m.index + m[0].length).match(/^[\p{L}\p{N}-]*/u) || [''])[0] } : null; })
      .filter(Boolean).sort((x, y) => x.i - y.i)[0] || null;
  }
  const days360 = Compta.days360;
  const assetSchedule = Compta.assetSchedule;
  const assetCumulated = Compta.assetCumulated;
  const assetYear = Compta.assetYear;
  const assetNBV = Compta.assetNBV;
  const disposalResult = Compta.disposalResult;
  const cappedCumulated = Compta.cappedCumulated;
  const entrySet = Compta.entrySet;
  // Les questions du cabinet (9.10.0), réexportées à l'IDENTITÉ : elles prennent une LISTE, pas
  // `data`, donc elles vivent dans compta.js (règle de découpage 9.1.0) et l'app entreprise les
  // lit ici. Une copie divergerait, et les deux applications ne diraient plus la même chose d'une
  // même question. Un test compare les objets, jamais leur résultat (9.6.1).
  const QUESTION_ATTENDUS = Compta.QUESTION_ATTENDUS;
  const questionsDeLaPiece = Compta.questionsDeLaPiece;
  const repondreQuestion = Compta.repondreQuestion;
  const questionsEnRetard = Compta.questionsEnRetard;


  // L'état des immobilisations pour un exercice : une ligne par bien, avec la dotation de l'année.
  // (1.364.0) Le jour où un bien entre dans les livres : sa mise en service, sauf s'il a été enregistré alors que ce jour
  // était déjà clôturé — alors le premier jour ouvert d'alors, figé sur la fiche (`entreeLe`).
  function entreeDuBien(a) { return a && a.entreeLe && a.entreeLe > (a.date || '') ? a.entreeLe : (a && a.date) || ''; }
  // (1.390.352, essai comptable T4) Les dotations des exercices finis avant l'entrée du bien dans les livres : elles entrent
  // avec lui (au 28, contre le report à nouveau), jamais en charges d'années que SkanFact ne tient pas. La même fonction
  // pour l'écriture et pour ce que la fiche annonce.
  function amortissementsAnterieurs(a) {
    const entree = entreeDuBien(a);
    const dis = a && a.disposal && a.disposal.date ? a.disposal.date : '';
    if (!a || !(entree > (a.date || ''))) return { montant: 0, de: 0, a: 0 };
    const rows = assetSchedule(a).filter(r => `${r.year}-12-31` < entree && !(dis && Number(dis.slice(0, 4)) <= r.year));
    return { montant: round3(rows.reduce((t, r) => t + r.annuity, 0)), de: rows.length ? rows[0].year : 0, a: rows.length ? rows[rows.length - 1].year : 0 };
  }
  // (1.390.352, T4) Le premier exercice que SkanFact tient : celui de la plus ancienne opération (ni bien ni bulletin), ou
  // l'exercice en cours s'il n'y en a pas. Une reprise datée du 31 décembre ouvre l'exercice qui suit.
  function debutDansSkanFact(data, todayIso) {
    const dates = [];
    const noter = d => { if (d && /^\d{4}-\d{2}-\d{2}/.test(d)) dates.push(String(d).slice(0, 10)); };
    (data.documents || []).forEach(d => noter(d.date)); (data.purchases || []).forEach(p => noter(p.date));
    (data.movements || []).forEach(m => noter(m.date)); (data.accounts || []).forEach(a => noter(a.openingDate));
    (data.ecrituresOD || []).forEach(o => noter(o.date));
    const d = dates.sort()[0] || String(todayIso || today()).slice(0, 10);
    const y = Number(d.slice(0, 4)) + (d.slice(5) === '12-31' ? 1 : 0);
    return `${y}-01-01`;
  }

  function assetsList(data, year) {
    const y = Number(year) || Number(today().slice(0, 4));
    return (data.assets || []).map(a => {
      const v = assetYear(a, y);
      const dis = disposalResult(a);
      return {
        ...a, ...v,
        opening: round3(assetCumulated(a, `${y - 1}-12-31`)),
        disposalResult: dis,
        active: a.date <= `${y}-12-31` && !(dis && Number(dis.date.slice(0, 4)) < y)
      };
    }).filter(a => a.active).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }

  function assetTotals(data, year) {
    const rows = assetsList(data, year);
    const sum = (f) => round3(rows.reduce((s, r) => s + (Number(f(r)) || 0), 0));
    return {
      count: rows.length,
      gross: sum(r => r.amount),
      opening: sum(r => r.opening),
      annuity: sum(r => r.annuity),
      cumulated: sum(r => r.cumulated),
      // Au 31/12, un bien sorti dans l'année n'est plus à l'actif : sa DOTATION de l'année compte (c'est
      // une charge de l'exercice), sa valeur et son cumul non. Sans ces deux totaux, la carte « Valeur
      // d'acquisition » annonçait « 5 biens à l'actif » avec la valeur des six, et valeur − cumul ne
      // retombait pas sur la VNC, qui, elle, excluait déjà le bien sorti (10.14.0).
      grossActif: sum(r => r.out ? 0 : r.amount),
      cumulActif: sum(r => r.out ? 0 : r.cumulated),
      nbv: sum(r => r.out ? 0 : r.nbv),
      disposals: rows.filter(r => r.disposalResult && Number(r.disposalResult.date.slice(0, 4)) === Number(year)),
      rows
    };
  }

  // Les lignes d'achat marquées « immobilisation » qui n'ont pas encore de fiche : c'est le pont entre
  // le module Achats et celui-ci. On ne crée jamais la fiche tout seul — la durée d'amortissement est
  // une décision, pas une donnée.
  // Ce qu'une ligne « immobilisation » porte au compte d'immobilisation (10.14.0) : en DINARS (un bien
  // payé en euros entrait à son montant en euros) et TVA non déductible comprise. Sinon le 22 et le
  // tableau des biens divergent dès le premier achat en devise.
  function valeurLigneImmo(data, p, l) {
    const ht = round3((Number(l.qty) || 0) * (Number(l.unitPrice) || 0));
    // La TVA de la ligne comme l'achat la compte (le ticket fait foi : `tvaLigneAchat`), pour que le 22 et la fiche disent pareil.
    const nd = tvaNonDeductible(l, p, data.company) ? tvaLigneAchat(l, ht, Number(l.vatRate) || 0, round3) : 0;
    return round3(toBase(p, ht + nd, data.company || {}));
  }
  // Ce que les AVOIRS du fournisseur retirent de chaque ligne « immobilisation » d'un achat
  // (10.14.1). Un rabais sur une machine diminue son coût : l'écriture de l'avoir crédite le 22, et
  // la fiche proposée gardait le montant d'avant — le bilan disait 9 000, le tableau des biens 10 000,
  // et la dotation se calculait sur 10 000. Une ligne d'avoir se rattache à la ligne de l'achat qui
  // porte le même libellé, sinon à la seule ligne « immobilisation » de l'achat, sinon à la première.
  // `au` (10.14.1) borne les avoirs à une date : au 31/12, le 22 ne connaît que ceux qui y sont déjà
  // passés. Sans `au`, tous — c'est le montant d'aujourd'hui, celui qu'on propose pour la fiche.
  function reductionsImmo(data, p, au) {
    const lignes = (p.lines || []).map((l, i) => ({ l, i })).filter(x => x.l.destination === 'immobilisation');
    const out = {};
    if (!lignes.length) return out;
    const norme = v => String(v || '').trim().toLowerCase();
    const borne = String(au || '').slice(0, 10);
    (data.purchases || []).filter(a => a.kind === 'avoir' && a.achatLie === p.id && (!borne || (a.date || '') <= borne)).forEach(a => {
      (a.lines || []).filter(l => l.destination === 'immobilisation').forEach(l => {
        const cible = lignes.find(x => norme(x.l.label) && norme(x.l.label) === norme(l.label)) || lignes[0];
        out[cible.i] = round3((out[cible.i] || 0) + valeurLigneImmo(data, a, l));
      });
    });
    return out;
  }
  function assetsToCreate(data) { return immosEnAttente(data, ''); }
  // La ligne d'achat qu'une fiche représente (10.14.1). `lineIndex` la désigne depuis la 3.5.0 ; une
  // fiche liée à un achat SANS lui (des données écrites à la main, un import, une copie) se rattache à
  // la seule ligne « immobilisation » de l'achat, sinon à celle qui porte son libellé. Sans ce repli,
  // l'achat restait « à immobiliser » à côté de sa fiche — et en créer une seconde amortissait le
  // bien deux fois. -1 : aucune ligne ne lui correspond.
  function ligneDeFiche(a, p) {
    if (!a || !p) return -1;
    const lignes = (p.lines || []).map((l, i) => ({ l, i })).filter(x => x.l.destination === 'immobilisation');
    const n = Number(a.lineIndex);
    if (a.lineIndex !== null && a.lineIndex !== undefined && a.lineIndex !== '' && Number.isInteger(n) && lignes.some(x => x.i === n)) return n;
    if (lignes.length === 1) return lignes[0].i;
    const norme = v => String(v || '').trim().toLowerCase();
    const m = lignes.find(x => norme(x.l.label) && norme(x.l.label) === norme(a.label));
    return m ? m.i : -1;
  }
  // Les mêmes, À UNE DATE (10.14.1) : achetées au plus tard ce jour-là, au montant que le 22 porte
  // ce jour-là (les avoirs postérieurs ne l'ont pas encore diminué). Sans `au`, toutes, au montant
  // d'aujourd'hui : c'est la liste « à immobiliser ».
  function immosEnAttente(data, au) {
    const borne = String(au || '').slice(0, 10);
    const achats = new Map((data.purchases || []).map(p => [p.id, p]));
    const done = new Set((data.assets || []).filter(a => a.purchaseId).map(a => `${a.purchaseId}#${ligneDeFiche(a, achats.get(a.purchaseId))}`));
    const out = [];
    (data.purchases || []).forEach(p => {
      // Un acompte n'est pas un bien reçu (il se reprend sur la facture, qui, elle, propose la
      // fiche) ; un avoir n'est pas une acquisition. Les deux proposaient une fiche de plus.
      if (p.kind === 'acompte' || p.kind === 'avoir') return;
      if (borne && (p.date || '') > borne) return;
      const moins = reductionsImmo(data, p, borne);
      (p.lines || []).forEach((l, i) => {
        if (l.destination !== 'immobilisation') return;
        if (done.has(`${p.id}#${i}`)) return;
        const amount = round3(valeurLigneImmo(data, p, l) - (moins[i] || 0));
        if (amount <= 0) return;
        out.push({ purchaseId: p.id, lineIndex: i, label: l.label || '', amount, date: p.date, supplierId: p.supplierId, number: p.number || '' });
      });
    });
    return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }
  // Ce que le compte 22 porte au 31/12 et que le tableau des biens de l'exercice ne montre pas
  // (10.14.1). Le tableau se tient par MISE EN SERVICE, le 22 par ACHAT : une ligne d'achat
  // « immobilisation » sans fiche y est depuis l'achat — et son amortissement nulle part —, un bien
  // acheté en décembre et mis en service en janvier aussi. Regardé un 1er janvier, l'exemple disait
  // 53 950 au bilan et 52 500 sur la page Immobilisations, sans un mot, et l'invariant qui compare
  // les deux tombait chaque début d'année. L'inverse existe : un bien mis en service AVANT sa
  // facture est au tableau et pas encore au 22.
  //  - `sansFiche` et `pasEnService` : au 22, pas au tableau — au montant que le 22 porte ;
  //  - `avantFacture` : au tableau, pas encore au 22 — au montant de la fiche, celui du tableau.
  function immosHorsTableau(data, year) {
    const fin = `${Number(year)}-12-31`;
    const achats = new Map((data.purchases || []).map(p => [p.id, p]));
    const sansFiche = immosEnAttente(data, fin);
    const pasEnService = [], avantFacture = [];
    (data.assets || []).forEach(a => {
      const p = a.purchaseId && achats.get(a.purchaseId);
      const idx = ligneDeFiche(a, p);
      const l = p && (p.lines || [])[idx];
      if (!l || l.destination !== 'immobilisation' || !a.date || !p.date) return;
      // Sorti avant la fin de l'exercice : ni au tableau, ni au 22.
      if (a.disposal && a.disposal.date && a.disposal.date <= fin) return;
      const achete = p.date <= fin, enService = a.date <= fin;
      if (achete && !enService) {
        const amount = round3(valeurLigneImmo(data, p, l) - (reductionsImmo(data, p, fin)[idx] || 0));
        if (amount > 0) pasEnService.push({ assetId: a.id, label: a.label || l.label || '', amount, date: p.date, miseEnService: a.date, number: p.number || '' });
      } else if (!achete && enService) {
        avantFacture.push({ assetId: a.id, label: a.label || l.label || '', amount: round3(Number(a.amount) || 0), date: p.date, miseEnService: a.date, number: p.number || '' });
      }
    });
    const somme = rows => round3(rows.reduce((t, r) => t + r.amount, 0));
    return { sansFiche, pasEnService, avantFacture,
      auBilan: round3(somme(sansFiche) + somme(pasEnService)), horsBilan: somme(avantFacture),
      vide: !sansFiche.length && !pasEnService.length && !avantFacture.length };
  }
  // Les biens déjà créés au montant d'AVANT un avoir du fournisseur (10.14.1) : la fiche porte encore
  // la valeur de la ligne d'achat, le 22 la valeur diminuée. On ne corrige pas la fiche d'office —
  // elle a pu être ajustée à la main pour une autre raison (des frais d'installation) — on la NOMME
  // quand elle est restée exactement au montant brut.
  function biensADiminuer(data) {
    const achats = new Map((data.purchases || []).map(p => [p.id, p]));
    return (data.assets || []).map(a => {
      const p = a.purchaseId && achats.get(a.purchaseId);
      const idx = ligneDeFiche(a, p);
      const l = p && (p.lines || [])[idx];
      if (!l || l.destination !== 'immobilisation') return null;
      const moins = reductionsImmo(data, p)[idx] || 0;
      const brut = valeurLigneImmo(data, p, l);
      if (!moins || Math.abs(round3(Number(a.amount) || 0) - brut) > 0.0005) return null;
      return { assetId: a.id, label: a.label || l.label || '', montant: brut, attendu: round3(brut - moins), moins };
    }).filter(Boolean);
  }

  // Dotation de la PÉRIODE : c'est elle qui manquait au résultat simplifié et au seuil de rentabilité.
  // Une immobilisation n'est pas une charge de l'année de l'achat, mais son amortissement EST une charge
  // de chaque exercice.
  //
  // Attention au piège : la page Comptabilité peut demander un seul mois. Retourner la dotation de
  // l'année entière ferait un résultat mensuel catastrophique et faux (c'est arrivé). On calcule donc
  // la dotation exactement sur la période demandée, par différence de cumuls.
  function depreciationFor(data, period) {
    if (!period || !period.from || !period.to) return 0;
    const y = Number(period.from.slice(0, 4));
    // Année civile complète : on reprend le chiffre du tableau des amortissements, au millime près,
    // pour que la page Comptabilité et la page Immobilisations ne se contredisent jamais.
    if (period.from === `${y}-01-01` && period.to === `${y}-12-31`) return assetTotals(data, y).annuity;
    // Les bornes se lisent en base 360 : un mois entier vaut trente jours, février compris. Lu tel
    // quel, le 28 février donnait vingt-huit jours à février et trente-deux à mars (10.14.0).
    const before = fin360(addDays(period.from, -1));
    const to = fin360(period.to);
    return round3((data.assets || []).reduce((s, a) =>
      s + Math.max(0, round3(cappedCumulated(a, to) - cappedCumulated(a, before))), 0));
  }
  // Le dernier jour de février devient le 30 : c'est le seul mois que `days360` (qui ramène le 31 à
  // 30) ne compte pas entier. Tout autre jour reste tel quel — une mise en service ou une cession
  // le 28 février garde ses jours réels, comme dans le tableau des amortissements.
  function fin360(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return iso;
    const [yy, mm, dd] = iso.split('-').map(Number);
    return dd < 30 && dd === daysInMonth(yy, mm) ? `${iso.slice(0, 8)}30` : iso;
  }

  // ---------- trésorerie (3.3.0) ----------
  // « Tu vois ce qu'on te doit, tu ne vois pas ce que tu as. » Ce bloc répond à la seule question qui
  // tue les entreprises rentables : est-ce que j'aurai de quoi payer le mois prochain ?
  //
  // Principe : aucune saisie en double. Les mouvements sont DÉDUITS des paiements clients et des
  // règlements fournisseurs déjà enregistrés. On n'ajoute que ce qui n'existe nulle part ailleurs :
  // les comptes, le solde de départ, et les mouvements libres (salaires, impôts, apports, retraits).

  const ACCOUNT_KINDS = [['banque', 'Compte bancaire'], ['caisse', 'Caisse espèces'], ['autre', 'Autre']];
  // (1.358.0, bout en bout 18) « De ma poche » : le règlement d'un achat payé avec l'argent PERSONNEL du gérant (sa carte,
  // ses espèces). Ce n'est pas un compte de trésorerie : rien ne sort ni de la banque ni de la caisse. Le fournisseur est
  // réglé, et l'entreprise doit la somme au gérant — au compte courant d'associé (4421), jusqu'à ce qu'elle le rembourse
  // (la nature « Remboursement de mes avances »). Joué : la gérante d'une pâtisserie paie ses cartouches d'encre avec sa
  // carte ; le seul choix proche, « par carte », sortait les 59,500 DT de la BIAT, qui ne les avait jamais payés.
  // À VÉRIFIER avec le comptable : un gérant qui n'est pas associé se range à un autre compte (il le dira).
  const POCHE = '@poche';
  const estPoche = p => !!(p && p.accountId === POCHE);
  // Nature d'un mouvement saisi à la main — ce qui ne vient ni d'une facture ni d'un achat.
  const MOVE_KINDS = [
    ['salaire', 'Salaires et charges', -1], ['impot', 'Impôts et taxes', -1], ['banque', 'Frais bancaires', -1],
    ['retrait', 'Retrait ou dividende', -1], ['avances', 'Remboursement de mes avances', -1], ['emprunt', 'Échéance d\'emprunt', -1], ['autre-sortie', 'Autre sortie', -1],
    ['apport', 'Apport ou subvention', 1], ['pret', 'Déblocage de prêt', 1], ['autre-entree', 'Autre entrée', 1],
    ['virement', 'Virement entre mes comptes', -1]
  ];
  const moveSign = kind => { const m = MOVE_KINDS.find(x => x[0] === kind); return m ? m[2] : -1; };
  // (1.357.7, bout en bout 16) La part d'une échéance d'emprunt qui est des INTÉRÊTS : une charge (651), pas du capital.
  // « Échéance d'emprunt » envoyait tout au 16 : une échéance de 1 635 DT (1 500 de capital, 135 d'intérêts) diminuait la
  // dette de 1 635 et oubliait 135 DT de charges — le résultat trop beau, la dette trop basse. Bornée au montant (une
  // échéance de différé n'est que des intérêts) ; rien pour une autre nature. Les deux moteurs lisent la même règle
  // (`interetsDeLEcheance`, mouvements.ts).
  function interetsDeLEcheance(m) {
    if (!m || m.kind !== 'emprunt') return 0;
    const montant = round3(Math.abs(Number(m.amount) || 0));
    const i = round3(Number(m.interets) || 0);
    return i > 0 ? Math.min(i, montant) : 0;
  }
  // Les deux côtés d'un virement entre deux comptes de l'entreprise (10.14.1) : chacun est un compte
  // qui EXISTE, ou ''. Un côté dont le compte a été supprimé n'est plus rien : l'autre garde ce que
  // SON relevé dit (la banque qui a vraiment reçu 300 DT les garde), et la contrepartie va au compte
  // d'attente — le comptable la verra, rien ne se perd en silence. La 10.14.0 faisait basculer un
  // départ supprimé sur le compte par défaut : quand l'arrivée ÉTAIT ce compte, le virement devenait
  // « de la Banque à la Banque », traité en sortie — 300 DT reçus devenaient 300 DT perdus.
  // Un départ jamais choisi (saisi avant tout compte) est le compte par défaut, comme pour tout
  // mouvement ; un virement d'un compte à lui-même ne déplace rien (`neutre`).
  function virementCotes(data, m) {
    if (!m || m.kind !== 'virement') return null;
    const comptes = (data && data.accounts) || [];
    const existe = id => !!id && comptes.some(a => a.id === id);
    const defaut = compteDesSansNom(comptes);
    const vers = existe(String(m.versAccountId || '')) ? String(m.versAccountId) : '';
    let depart = existe(m.accountId) ? m.accountId : '';
    // Sans départ connu : le compte par défaut quand le départ n'a jamais été choisi, ou quand
    // AUCUN des deux côtés n'existe plus (le mouvement reste alors une sortie à ventiler).
    if (!depart && (!m.accountId || !vers)) depart = defaut ? defaut.id : '';
    return { depart, vers, neutre: !!depart && depart === vers };
  }

  // 10.14.0 — Le compte bancaire naît de la FICHE SOCIÉTÉ. L'entreprise a déjà donné sa banque et
  // son RIB (la fiche, « Tes premiers pas ») ; les retaper dans la Trésorerie, c'est la ressaisie
  // que SkanFact promet d'éviter. UNE fonction pour les trois portes — le paiement sans compte,
  // l'état vide de la Trésorerie, « + Compte » — parce que deux copies de ce préremplissage avaient
  // déjà divergé : le paiement le posait depuis la 10.12.0, et la Trésorerie, la page faite pour
  // ça, ouvrait un compte vide.
  // Rend null quand la fiche ne dit rien, ou quand un compte porte déjà ce RIB : on ne propose pas
  // deux fois le même compte. Un RIB se compare sans ses espaces, et un IBAN tunisien (TN59 suivi
  // des vingt chiffres) désigne le même compte que son RIB.
  function compteDepuisFiche(company, accounts) {
    const co = company || {};
    const banque = String(co.bank || '').trim();
    const rib = String(co.rib || '').trim();
    if (!banque && !rib) return null;
    const norme = s => String(s || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    const cle = norme(rib);
    const meme = a => {
      const k = norme(a.rib);
      if (cle && k) return k === cle || (k.length >= 20 && cle.length >= 20 && (k.endsWith(cle) || cle.endsWith(k)));
      return !cle && !!banque && String(a.bank || '').trim().toLowerCase() === banque.toLowerCase();
    };
    if ((accounts || []).some(meme)) return null;
    return { name: banque ? `${banque} — compte courant` : 'Compte courant', kind: 'banque', bank: banque, rib };
  }

  // Tous les mouvements réels d'une période, quelle que soit leur origine. Un mouvement porte
  // toujours un compte : sans compte affecté, il est rattaché au compte par défaut.
  // (1.353.0) Le compte d'une ligne qui n'en nomme pas : le compte par défaut, SAUF quand ce compte est une caisse et que
  // le règlement n'est pas en espèces. Joué : une épicerie neuve note un virement de 200 DT avant d'avoir un compte, puis
  // crée sa caisse (son seul compte, donc celui par défaut) : le virement tombait dans le tiroir, qui annonçait 250 DT
  // pour 50. Un virement, un chèque ou une carte ne sont jamais dans un tiroir : ils vont au premier compte qui n'est pas
  // une caisse, et sans un tel compte ils restent sans compte (à la banque dans les écritures, le mode décide). Sans mode
  // connu, rien ne change. La MÊME règle sert la Trésorerie, les écritures et le serveur (`compteDeTresorerie`, plan.ts).
  const modeEspeces = m => m === 'espèces' || m === 'especes' || m === 'Espèces';
  // (1.390.394, M51) Un flux sans compte reste où il est tombé : le compte par défaut du moment décidait, et le changer (ou
  // créer une banque, qui prenait la place de la caisse) déplaçait d'un coup les espèces des mois passés, et leurs écritures.
  // `sansCompte` marque le compte qui portait ces flux quand un autre est devenu le compte par défaut
  // (`poserCompteParDefaut`) : c'est lui qui les garde. Le serveur suit la même règle (`compteDesSansNom`, plan.ts).
  const compteDesSansNom = comptes => comptes.find(a => a.sansCompte) || comptes.find(a => a.isDefault) || comptes[0];
  function compteSansNom(comptes, method) {
    const defaut = compteDesSansNom(comptes);
    if (!defaut || defaut.kind !== 'caisse' || !method || modeEspeces(method)) return defaut;
    return comptes.find(a => a.kind !== 'caisse');
  }
  function poserCompteParDefaut(comptes, id) {
    const porteur = compteDesSansNom(comptes);
    if (porteur && porteur.id !== id) porteur.sansCompte = true;
    comptes.forEach(a => { a.isDefault = a.id === id; });
  }
  // La liste sans un compte supprimé. Il en faut toujours un par défaut ; et si celui qui s'en va était la caisse qui portait
  // les flux sans compte, leurs virements (déjà au premier compte qui n'est pas une caisse) y restent.
  function retirerCompte(comptes, id) {
    const reste = comptes.filter(a => a.id !== id), porteur = compteDesSansNom(comptes);
    if (reste.length && !reste.some(a => a.isDefault)) reste[0].isDefault = true;
    if (porteur && porteur.id === id && porteur.kind === 'caisse') {
      const banque = reste.find(a => a.kind !== 'caisse');
      if (banque && !banque.isDefault) banque.sansCompte = true;
    }
    return reste;
  }
  // Le compte qu'un règlement ENREGISTRÉ écrit : celui qu'on a choisi, sinon celui où son mode le fait tomber aujourd'hui (des
  // espèces dans la caisse quand il y en a une, jamais à la banque toutes seules ; le reste à la banque). '' quand aucun compte
  // ne peut le recevoir (un virement noté avant d'avoir une banque).
  function compteAEcrire(data, accountId, method) {
    const comptes = (data && data.accounts) || [];
    if (accountId && (accountId === POCHE || comptes.some(a => a.id === accountId))) return accountId;
    const defaut = comptes.find(a => a.isDefault) || comptes[0] || {};
    if (!method) return defaut.id || '';
    const c = comptesDeCaisse(data);
    return modeEspeces(method) ? c.especes || defaut.id || '' : c.banque || '';
  }
  // Celui où un règlement déjà rangé est tombé : le compte écrit, sinon la règle de la Trésorerie.
  function compteTombe(data, p) {
    const comptes = (data && data.accounts) || [], id = (p && p.accountId) || '';
    if (id && (id === POCHE || comptes.some(a => a.id === id))) return id;
    return (compteSansNom(comptes, p && p.method) || {}).id || '';
  }
  // Ce qui porte chaque ligne de la Trésorerie, par l'identifiant que `cashMovements` lui donne : le règlement, le bulletin,
  // l'avance… Son compte et son pointage (`reconciled`) s'écrivent là. Une seule lecture du dossier pour toutes les lignes.
  function porteursDesMouvements(data) {
    const par = new Map(), regle = l => (l || []).forEach(d => (d.payments || []).forEach(p => par.set(p.id, p)));
    // 10.14.0 : un salaire payé (« pay-… ») et une avance versée (« av-… ») portent leur drapeau
    // sur le bulletin et sur l'avance. Sans ces deux lignes, leur case acceptait le clic et ne
    // pointait rien : le rapprochement d'un mois de paie ne tombait jamais juste.
    (data.payslips || []).forEach(sl => par.set('pay-' + sl.id, sl));
    (data.advances || []).forEach(a => par.set('av-' + a.id, a));
    (data.socialFilings || []).forEach(f => par.set('soc-' + f.id, f));
    // (plateforme) 1.230.0 — le versement d'une saisie sur salaire porte son drapeau sur lui-même.
    (data.employees || []).forEach(e => (Array.isArray(e.saisies) ? e.saisies : []).forEach(x => (x.versements || []).forEach(v => par.set(`sai-${x.id}-${v.id}`, v))));
    regle(data.documents); regle(facturesDeTickets(data)); regle(achatsEtAvant(data)); regle(data.ventesAvant);
    (data.movements || []).forEach(m => {
      par.set(m.id, m);
      // L'ARRIVÉE d'un virement entre deux comptes (10.14.0) se pointe sur le relevé du compte qui
      // reçoit : son drapeau est `reconciledVers`, jamais celui du départ — sinon pointer la caisse
      // pointait aussi la banque, et le relevé de la banque tombait juste sur une ligne jamais vue.
      if (m.kind === 'virement') par.set(m.id + '~vers', { get reconciled() { return !!m.reconciledVers; }, set reconciled(x) { m.reconciledVers = x; } });
    });
    return par;
  }
  // (1.390.394, M51) Les espèces sans compte écrit que la Trésorerie range à la banque alors qu'une caisse existait déjà ce
  // jour-là (la caisse avait son solde de départ), avec les deux soldes d'aujourd'hui et ce qu'ils seraient, remises dans la
  // caisse. Ce qui est clôturé ne bouge pas (`figes`, comptés à part) ; ce qui est pointé sur le relevé est bien à la banque.
  // null quand il n'y a rien à dire. Rien ne se corrige ici : la page le propose, la personne décide.
  function especesALaBanque(data, company, todayIso) {
    const t = todayIso || today(), comptes = (data && data.accounts) || [], clos = closedUntil(data);
    const caisse = comptes.find(a => a.id === comptesDeCaisse(data).especes);
    if (!caisse) return null;
    const par = porteursDesMouvements(data);
    const lignes = cashMovements(data, company, { from: caisse.openingDate || '', to: '9999-12-31' }, null).filter(m => {
      if (!modeEspeces(m.method) || m.reconciled || m.virement) return false;
      const ou = comptes.find(a => a.id === m.accountId), p = ou && ou.kind !== 'caisse' ? par.get(m.id) : null;
      return !!p && !(p.accountId && comptes.some(a => a.id === p.accountId));
    });
    const deplacees = lignes.filter(m => !(clos && m.date <= clos));
    if (!deplacees.length) return null;
    const banque = comptes.find(a => a.id === deplacees[0].accountId), parmi = deplacees.filter(m => m.accountId === banque.id);
    const somme = de => round3(parmi.filter(m => m.date <= t && (!de.openingDate || m.date >= de.openingDate)).reduce((s, m) => s + m.amount, 0));
    const solde = a => accountBalance(data, company, a.id, t).balance;
    return { lignes: parmi, figes: lignes.length - deplacees.length, caisse, banque,
      avant: { caisse: solde(caisse), banque: solde(banque) },
      apres: { caisse: round3(solde(caisse) + somme(caisse)), banque: round3(solde(banque) - somme(banque)) } };
  }
  // (1.357.7, bout en bout 16) Le compte de trésorerie d'un flux daté AVANT son solde de départ : ce flux y est déjà compris.
  // La Trésorerie ne le compte pas (`accountBalance` part du solde de départ), les écritures non plus (`journalDeCompte`) ;
  // la fenêtre qui le saisit et la liste qui le montre le DISENT par cette même règle. Le compte se résout comme partout :
  // celui qui est nommé, sinon `compteSansNom`. Rien (null) quand le flux tombe à son départ ou après.
  function compteAvantDepart(data, accountId, method, date) {
    if (accountId === POCHE) return null;   // (1.358.0) la poche du gérant n'a pas de solde de départ
    const comptes = (data && data.accounts) || [];
    const compte = (accountId && comptes.find(a => a.id === accountId)) || compteSansNom(comptes, method);
    return date && compte && compte.openingDate && String(date) < String(compte.openingDate) ? compte : null;
  }
  function cashMovements(data, company, period, accountId) {
    const out = [];
    const tousComptes = data.accounts || [];
    // Le compte d'une ligne : celui qu'elle nomme s'il existe encore, sinon le compte par défaut
    // (10.14.0). Supprimer un compte promet « ses mouvements basculeront sur le compte par défaut » ;
    // la Trésorerie gardait pourtant l'identifiant disparu, et ces lignes ne tombaient plus dans
    // aucun compte — pendant que les écritures (`journalDeCompte`) les passaient bien au compte par
    // défaut : la banque de la page et celle du grand livre ne disaient plus la même chose.
    const existants = new Set((data.accounts || []).map(a => a.id));
    const compteDe = (id, method) => (id && existants.has(id)) ? id : ((compteSansNom(tousComptes, method) || {}).id || '');
    const keep = (id, method) => !accountId || compteDe(id, method) === accountId;
    const clientName = id => ((data.clients || []).find(c => c.id === id) || {}).name || '—';
    const supplierName = id => ((data.suppliers || []).find(s => s.id === id) || {}).name || '—';
    // (1.390.410) La remise d'un chèque ou d'une traite : la banque la crédite en une ligne, au jour où on l'a déposée.
    const deRemise = p => { const cle = cleDeRemise(data, p); return cle ? { remise: cle, remisLe: remiseEnBanqueDe(p).le } : null; };

    (data.documents || []).filter(d => d.type === 'facture').forEach(d => (d.payments || []).forEach(p => {
      if (estEcart(p) || !inPeriod(p.date, period && period.from, period && period.to) || !keep(p.accountId, p.method)) return;
      const rend = Number(p.amount) < 0;
      out.push({
        id: p.id, kind: rend ? 'decaissement' : 'encaissement', date: p.date, accountId: compteDe(p.accountId, p.method),
        // (1.390.386, S35) Un bon d'achat dépensé en deux fois se lisait « Remboursement TIC-… » deux fois : rien ne se rembourse, le bon
        // se dépense, une ligne sur le ticket qui l'a donné et une sur celui qu'il paie. Le tiroir ne bouge pas.
        label: p.method === 'bon' ? (rend ? `Bon d'achat ${p.reference || ''} dépensé`.replace('  ', ' ') : `Bon d'achat reçu pour ${d.number || ''}`.trim())
          : `${estRejet(p) ? libelleImpaye(p.method) : rend ? 'Remboursement' : 'Encaissement'} ${d.number || ''}`.trim(),
          // (1.363.0) Un ticket de caisse sans client : « Vente au comptoir », pas un tiret sous chaque ligne du pointage.
          party: nomClientDe(d, data) || '—',
        amount: montantRegle(d, p, company), method: p.method || '',
        reference: p.reference || '', docId: d.id, reconciled: !!p.reconciled, source: 'vente', ...deRemise(p), ...marqueEffet(p)
      });
    }));
    // (1.390.392) Le timbre de la facture d'un ticket : la vente est déjà entrée avec son ticket.
    facturesDeTickets(data).forEach(f => (f.payments || []).forEach(p => {
      if (!inPeriod(p.date, period && period.from, period && period.to) || !keep(p.accountId, p.method)) return;
      out.push({
        id: p.id, kind: 'encaissement', date: p.date, accountId: compteDe(p.accountId, p.method), label: `Timbre de la facture ${f.number || ''}`.trim(), party: nomClientDe(f, data) || '—',
        docId: f.id, method: p.method || '', reference: p.reference || '', amount: round3(Number(p.amount) || 0), reconciled: !!p.reconciled, source: 'vente'
      });
    }));
    // (1.390.302) L'argent reçu sur une facture d'avant SkanFact : entré comme les autres (`paymentsJournal` le lit aussi).
    (data.ventesAvant || []).forEach(v => (v.payments || []).forEach(p => {
      if (!inPeriod(p.date, period && period.from, period && period.to) || !keep(p.accountId, p.method)) return;
      out.push({
        id: p.id, kind: 'encaissement', date: p.date, accountId: compteDe(p.accountId, p.method),
        label: `Encaissement ${v.number || 'd\'une facture d\'avant SkanFact'}`, party: clientName(v.clientId),
        amount: round3(Number(p.amount) || 0), method: p.method || '', reference: p.reference || '',
        venteAvantId: v.id, clientId: v.clientId || '', reconciled: !!p.reconciled, source: 'venteAvant', ...deRemise(p)
      });
    }));
    achatsEtAvant(data).forEach(pu => (pu.payments || []).forEach(p => {
      // (1.358.0) Payé de la poche du gérant : rien ne sort d'un compte de l'entreprise (`POCHE`).
      if (estPoche(p)) return;
      if (!inPeriod(p.date, period && period.from, period && period.to) || !keep(p.accountId, p.method)) return;
      // Un règlement porté par un AVOIR est un remboursement : l'argent ENTRE (10.2.0) — le journal
      // (`supplierPayments`) le savait, la Trésorerie non : elle le sortait du compte, et la banque
      // de la page et celle du grand livre différaient de deux fois le remboursement (10.14.0). Un
      // règlement NÉGATIF sur une facture trop payée est le même geste : le fournisseur rend.
      const montant = -round3((pu.kind === 'avoir' ? -1 : 1) * montantRegle(pu, p, company));
      const rendu = montant > 0;
      out.push({
        id: p.id, kind: rendu ? 'encaissement' : 'decaissement', date: p.date, accountId: compteDe(p.accountId, p.method),
        label: `${rendu ? 'Remboursement' : 'Règlement'} ${pu.number || 'd\'un achat sans numéro'}`, party: supplierName(pu.supplierId),
        // Ce qui sort du compte sort en DINARS (10.1.0), comme l'encaissement client dix lignes
        // plus haut : régler 500 € vide le compte de 1 700 DT, pas de 500. Sans ça, la trésorerie
        // de la page et celle du grand livre se contredisaient — et c'est le test des états
        // financiers qui l'a dit, pas la relecture.
        amount: montant, method: p.method || '',
        reference: p.reference || '', purchaseId: pu.id, reconciled: !!p.reconciled, source: 'achat', ...(p.ordre && p.ordre.id ? { ordre: p.ordre.id } : null), ...(pu.kind === 'avoir' ? null : marqueEffet(p))
      });
    }));
    // Un bulletin réglé est une sortie d'argent : elle remonte toute seule, comme un paiement client.
    // C'est pour ça qu'il ne faut PAS saisir en plus un mouvement libre « Salaires » pour le même mois —
    // `todoList` le signale si les deux existent.
    (data.payslips || []).forEach(sl => {
      if (!sl.paidDate || !inPeriod(sl.paidDate, period && period.from, period && period.to) || !keep(sl.accountId, sl.method)) return;
      const emp = (data.employees || []).find(e => e.id === sl.employeeId) || {};
      const net = ((sl.computed || {}).net) || 0;
      if (!net) return;
      out.push({
        id: 'pay-' + sl.id, kind: 'sortie', date: sl.paidDate, accountId: compteDe(sl.accountId, sl.method),
        label: `Salaire ${monthLabel(payslipDate(sl))}`, party: emp.name || 'Salarié',
        amount: -round3(net), method: sl.method || 'virement', reference: sl.reference || '',
        payslipId: sl.id, reconciled: !!sl.reconciled, source: 'paie'
      });
    });
    // 10.14.0 : une AVANCE sur salaire est de l'argent qui sort le jour où on la verse. Elle ne
    // remontait nulle part — ni ici, ni dans les écritures : la banque de la Trésorerie et celle du
    // grand livre étaient toutes deux trop hautes du montant avancé, et le 425 gardait pour toujours
    // les retenues qui la remboursent. Le remboursement, lui, est déjà dans le net versé plus bas.
    (data.advances || []).forEach(a => {
      const montant = round3(Number(a.amount) || 0);
      if (!montant || !inPeriod(a.date, period && period.from, period && period.to) || !keep(a.accountId, a.method)) return;
      const emp = (data.employees || []).find(e => e.id === a.employeeId) || {};
      out.push({
        id: 'av-' + a.id, kind: 'sortie', date: a.date, accountId: compteDe(a.accountId, a.method),
        label: 'Avance sur salaire', party: emp.name || 'Salarié',
        amount: -montant, method: a.method || 'virement', reference: a.reference || '',
        advanceId: a.id, reconciled: !!a.reconciled, source: 'avance'
      });
    });
    // (plateforme) 1.228.0 — une déclaration sociale PAYÉE (la CNSS du trimestre, les retenues et taxes d'un mois) est de
    // l'argent qui sort : « Marquer déposée » ne gardait qu'une date, la trésorerie ne voyait jamais partir la CNSS ni la
    // retenue, et le grand livre gardait ces dettes pour toujours. Le montant est celui de la déclaration, figé au paiement.
    // (1.390.56, issue 16, GEST-22) Le pense-bête est rangé comme on le dit dans une phrase (« la déclaration CNSS T3
    // 2026 ») ; en libellé de mouvement, on l'écrit comme les autres : sans article, avec sa majuscule.
    const libelleMouvementSocial = l => {
      const t = String(l || '').trim().replace(/^(la |le |les |l['\u2019])/i, '');
      return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Déclaration sociale';
    };
    (data.socialFilings || []).forEach(f => {
      const montant = round3(Number(f.amount) || 0);
      if (!f.paidDate || !montant || !inPeriod(f.paidDate, period && period.from, period && period.to) || !keep(f.accountId, f.method)) return;
      out.push({
        id: 'soc-' + f.id, kind: 'sortie', date: f.paidDate, accountId: compteDe(f.accountId, f.method),
        label: libelleMouvementSocial(f.label), party: /^cnss-/.test(f.id) ? 'CNSS' : 'Recette des finances',
        amount: -montant, method: f.method || 'virement', reference: f.reference || '',
        socialId: f.id, reconciled: !!f.reconciled, source: 'social'
      });
    });
    // (plateforme) 1.230.0 — ce qu'une saisie sur salaire a retenu, VERSÉ au créancier : de l'argent qui sort, le jour du
    // versement. La retenue elle-même ne sort rien (elle diminue le net versé au salarié).
    (data.employees || []).forEach(emp => (Array.isArray(emp.saisies) ? emp.saisies : []).forEach(x => (x.versements || []).forEach(v => {
      const montant = round3(Number(v.amount) || 0);
      if (!montant || !v.date || !inPeriod(v.date, period && period.from, period && period.to) || !keep(v.accountId, v.method)) return;
      out.push({
        id: `sai-${x.id}-${v.id}`, kind: 'sortie', date: v.date, accountId: compteDe(v.accountId, v.method),
        label: `Saisie sur salaire — ${emp.name || ''}`.trim(), party: String(x.creancier || '').trim() || 'Créancier',
        amount: -montant, method: v.method || 'virement', reference: v.reference || x.reference || '',
        saisieId: x.id, employeeId: emp.id, reconciled: !!v.reconciled, source: 'saisie'
      });
    })));
    // Un VIREMENT entre deux comptes de l'entreprise (10.14.0) — la banque qui alimente la caisse, la
    // caisse déposée à la banque — sort de l'un et entre dans l'autre : deux lignes, une par compte,
    // chacune pointée sur SON relevé (`reconciled` au départ, `reconciledVers` à l'arrivée). Sans
    // cette nature, le seul geste proposé pour alimenter la caisse était « Retrait », qui passe au
    // compte courant de l'associé : la caisse ne recevait rien, et le gérant devait l'argent.
    const nomCompte = id => ((data.accounts || []).find(a => a.id === id) || {}).name || 'un autre compte';
    (data.movements || []).forEach(m => {
      if (!inPeriod(m.date, period && period.from, period && period.to)) return;
      const label = (MOVE_KINDS.find(k => k[0] === m.kind) || [null, 'Mouvement'])[1];
      const montant = round3(Math.abs(Number(m.amount) || 0));
      const cotes = virementCotes(data, m);
      if (cotes && cotes.neutre) return;      // d'un compte à lui-même : rien ne bouge
      const vers = cotes ? cotes.vers : '';
      const depart = cotes ? cotes.depart : compteDe(m.accountId, m.method);
      if (depart && keep(depart)) out.push({
        id: m.id, kind: moveSign(m.kind) > 0 ? 'entree' : 'sortie', date: m.date, accountId: depart,
        label: m.label || (vers ? `Virement vers ${nomCompte(vers)}` : label), party: label, amount: round3(moveSign(m.kind) * montant),
        method: m.method || '', reference: m.reference || '', movementId: m.id, reconciled: !!m.reconciled, source: 'libre', virement: !!vers
      });
      if (vers && keep(vers)) out.push({
        id: m.id + '~vers', kind: 'entree', date: m.date, accountId: vers,
        label: m.label || (depart ? `Virement depuis ${nomCompte(depart)}` : 'Virement depuis un compte supprimé'), party: label, amount: montant,
        method: m.method || '', reference: m.reference || '', movementId: m.id, reconciled: !!m.reconciledVers, source: 'libre', virement: true, arrivee: true
      });
    });
    return out.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.label || '').localeCompare(b.label || ''));
  }

  // (1.390.394) Ces mouvements, pour un comptable dont le mandat ne comprend pas la paie : les salaires d'un mois, les avances
  // et les versements de saisie d'un mois tiennent en une ligne (combien, et le total) ; un salaire noté à la main porte sa
  // nature, pas son libellé. Le total ne bouge pas. `au` : le dernier jour d'une ligne qui en couvre plusieurs.
  function mouvementsSansNoms(data, moves) {
    const groupes = {}, out = [];
    (moves || []).forEach(m => {
      if (m.source === 'libre') {
        const mv = (data.movements || []).find(x => x.id === m.movementId) || {};
        out.push(mv.kind === 'salaire' ? { ...m, label: m.party, party: '', reference: '' } : m);
        return;
      }
      if (!['paie', 'avance', 'saisie'].includes(m.source)) { out.push(m); return; }
      const bul = m.source === 'paie' ? (data.payslips || []).find(s => s.id === m.payslipId) : null;
      const mois = bul ? `${bul.year}-${pad2(bul.month)}` : (m.date || '').slice(0, 7), cle = `${m.source}|${mois}`;
      let g = groupes[cle];
      if (!g) { g = groupes[cle] = { ...m, id: `paie-${cle}`, party: '', reference: '', amount: 0, nombre: 0, mois, au: m.date }; out.push(g); }
      g.nombre++; g.amount = round3(g.amount + m.amount);
      if (m.date < g.date) g.date = m.date;
      if (m.date > g.au) g.au = m.date;
    });
    Object.keys(groupes).forEach(k => {
      const g = groupes[k], s = g.nombre > 1 ? 's' : '';
      g.label = `${g.nombre} ${g.source === 'paie' ? `salaire${s}` : g.source === 'avance' ? `avance${s} sur salaire` : `versement${s} de saisie sur salaire`} ${deLibelle(monthLabel(`${g.mois}-01`))}`;
    });
    return out;
  }

  // Solde d'un compte à une date : son solde de départ plus tous les mouvements jusque-là.
  function accountBalance(data, company, accountId, toIso) {
    const acc = (data.accounts || []).find(a => a.id === accountId);
    if (!acc) return { opening: 0, movements: 0, balance: 0, count: 0 };
    const moves = cashMovements(data, company, { from: acc.openingDate || '', to: toIso || '9999-12-31' }, accountId);
    const sum = round3(moves.reduce((s, m) => s + m.amount, 0));
    // Le solde de départ n'existe qu'à partir de sa date (10.14.0) : un compte ouvert le 1er octobre
    // ne porte rien le 25 septembre. Le compté d'office, la Trésorerie annonçait un solde que les
    // écritures (qui posent l'ouverture à sa date) ne portaient pas — la banque du grand livre et
    // celle de la Trésorerie ne disaient plus la même chose.
    const ouvert = !acc.openingDate || !toIso || String(toIso) >= String(acc.openingDate);
    const opening = ouvert ? round3(Number(acc.opening) || 0) : 0;
    return { opening, movements: sum, balance: round3(opening + sum), count: moves.length };
  }

  // Tableau de bord de tous les comptes, avec la part non pointée sur le relevé.
  function cashPosition(data, company, todayIso) {
    const t = todayIso || today();
    const accounts = (data.accounts || []).map(a => {
      const b = accountBalance(data, company, a.id, t);
      const all = cashMovements(data, company, { from: a.openingDate || '', to: t }, a.id);
      const pending = round3(all.filter(m => !m.reconciled).reduce((s, m) => s + m.amount, 0));
      return { ...a, ...b, pending, reconciled: round3(b.balance - pending) };
    });
    // (1.353.0) Les règlements qui n'ont AUCUN compte (un virement noté avant d'avoir un compte bancaire, `compteSansNom`) :
    // cet argent existe, il n'était compté nulle part. « Disponible » l'annonçait en moins, et la prévision avec lui (un
    // « solde sous zéro » de 200 DT trop bas sur une épicerie qui venait de les recevoir). Il se compte, et se nomme.
    const orphelins = cashMovements(data, company, { from: '', to: t }, null).filter(m => !m.accountId);
    const sansCompte = { montant: round3(orphelins.reduce((s, m) => s + m.amount, 0)), nombre: orphelins.length };
    return { accounts, sansCompte, total: round3(accounts.reduce((s, a) => s + a.balance, 0) + sansCompte.montant) };
  }

  // (1.266.0) Le délai réel d'un client : de combien de jours, en moyenne, il paie après l'échéance — mesuré sur ses six
  // dernières factures soldées (la date du dernier paiement qui la solde). Moins de deux factures : on ne sait pas (null).
  // Un client qui paie en avance compte zéro : on n'attend jamais l'argent avant la date de la facture.
  function delaiClient(data, company, clientId, todayIso) {
    const t = todayIso || today();
    const soldees = [];
    (data.documents || []).filter(d => d.type === 'facture' && d.clientId === clientId && d.status !== 'brouillon' && d.status !== 'annulée').forEach(d => {
      if (invoiceBalance(d, data, company).remaining > 0.0005) return;
      const ps = paiementsTenus(d).filter(p => !estRemboursement(p) && p.date && p.date <= t).map(p => p.date).sort();
      if (!ps.length) return;
      soldees.push({ le: ps[ps.length - 1], retard: Math.max(0, daysBetween(d.dueDate || d.date, ps[ps.length - 1])) });
    });
    soldees.sort((a, b) => b.le.localeCompare(a.le));
    const r = soldees.slice(0, 6);
    if (r.length < 2) return null;
    return { jours: Math.round(r.reduce((x, s) => x + s.retard, 0) / r.length), factures: r.length };
  }

  // (1.266.0) Le portefeuille des effets : les chèques et les traites reçus (ou remis) dont l'échéance n'est pas arrivée.
  // L'effet porte sa date de réception (`effet.recuLe`) ; le règlement, lui, est daté de son échéance — le jour où l'argent
  // passe sur le compte : c'est cette date que la trésorerie et le journal de banque lisent. (Au livre, le serveur tient les effets
  // à recevoir à part depuis la 1.361.0, `serveur/compta/ventes.ts` ; À VÉRIFIER avec le comptable : le compte, 413 ou 4131.)
  // (1.390.224, essai C) Chaque effet reçu dit s'il est encore en main ou déjà remis à la banque (`effet.remisLe`, le compte
  // où il est remis devient celui du règlement) ; et ceux dont l'échéance est passée depuis moins de trente jours, pas
  // revenus impayés, forment `echus` : c'est là qu'un impayé se dit. Un rejet ne se range dans aucune des deux listes.
  function portefeuilleEffets(data, company, todayIso) {
    const t = todayIso || today();
    const out = [], echus = [];
    const depuis = addDays(t, -30);
    const nomC = id => ((data.clients || []).find(c => c.id === id) || {}).name || '—';
    const nomF = id => ((data.suppliers || []).find(c => c.id === id) || {}).name || '—';
    (data.documents || []).filter(d => d.type === 'facture').forEach(d => (d.payments || []).forEach(p => {
      if (!p.effet || !p.date || estRejet(p) || !((Number(p.amount) || 0) > 0)) return;
      const x = { sens: 'recevoir', id: p.id, docId: d.id, piece: d.number || '', tiers: nomC(d.clientId), type: p.method, numero: p.reference || '', recuLe: p.effet.recuLe || '', remisLe: (remiseEnBanqueDe(p) || {}).le || '', compte: p.accountId || '', echeance: p.date, montant: round3(montantRegle(d, p, company)) };
      if (p.date > t) out.push(x);
      else if (p.date > depuis && !rejetDuPaiement(d, p)) echus.push(x);
    }));
    achatsEtAvant(data).forEach(pu => (pu.payments || []).forEach(p => {
      if (!p.effet || !p.date || p.date <= t) return;
      out.push({ sens: 'payer', id: p.id, purchaseId: pu.id, piece: pu.number || '', tiers: nomF(pu.supplierId), type: p.method, numero: p.reference || '', recuLe: p.effet.recuLe || '', echeance: p.date, montant: round3(montantRegle(pu, p, company)) });
    }));
    out.sort((a, b) => a.echeance.localeCompare(b.echeance));
    echus.sort((a, b) => b.echeance.localeCompare(a.echeance));
    const tot = sens => round3(out.filter(x => x.sens === sens).reduce((s, x) => s + x.montant, 0));
    return { effets: out, aRecevoir: tot('recevoir'), aPayer: tot('payer'), echus };
  }

  // (1.298.0) La nature proposée pour une ligne du relevé qu'on crée en mouvement, devinée de son libellé : les frais de la
  // banque (« FRAIS », « COMMISSION », « AGIOS », « TENUE DE COMPTE ») et les impôts payés (« IMPOT », « TVA », « CNSS »,
  // « RECETTE DES FINANCES »). Ce n'est qu'une proposition, corrigée d'un clic dans la fenêtre ; sans indice, le sens dit
  // « Autre entrée » ou « Autre sortie ». Une entrée n'est jamais classée en frais : un remboursement de frais reste une
  // entrée à décider.
  function natureDuReleve(libelle, montant) {
    const t = String(libelle || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    if (Number(montant) > 0) return 'autre-entree';
    if (/\b(FRAIS|COMMISSIONS?|AGIOS?|TENUE DE COMPTE|COTISATION CARTE|INTERETS? DEBITEURS?)\b/.test(t)) return 'banque';
    if (/\b(IMPOTS?|TVA|CNSS|RECETTE DES FINANCES|ACOMPTE PROVISIONNEL|TAXE)\b/.test(t)) return 'impot';
    return 'autre-sortie';
  }

  // (1.266.0) Un relevé de banque face aux mouvements d'un compte : chaque ligne du relevé cherche le mouvement pas encore
  // pointé de MÊME montant (au millime), le plus proche en date à cinq jours près, pris une seule fois. Faute de quoi, elle
  // cherche parmi ceux DÉJÀ pointés : un relevé importé recouvre souvent des jours déjà rapprochés, et dire « absente de
  // SkanFact » d'une ligne pointée la semaine dernière ferait créer un doublon. Ce qui reste est « absent de SkanFact » (un
  // prélèvement, des frais) ; un mouvement sans ligne reste à pointer.
  // (1.390.394, Y33) Les mouvements d'un relevé, prêts à chercher : le montant en millimes et le jour en nombre, lus une fois
  // (cinq cents lignes face à cinq mille mouvements ne doivent pas faire attendre).
  const enMillimes = n => Math.round(round3(n) * 1000);
  const jourEnNombre = iso => (iso ? Date.parse(iso + 'T00:00:00Z') / 864e5 : NaN);
  const pourChercher = moves => moves.map((m, i) => ({ m, i, v: enMillimes(m.amount), j: jourEnNombre(m.date), pris: false }));
  const parDate = l => l.map(x => x.m).sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  // (1.390.394, Y33) Ce que la banque montre en UNE ligne et que SkanFact porte un par un, parce qu'on l'a réglé ENSEMBLE :
  // les salaires d'un ordre de virement, ceux d'un mois, les factures d'un fournisseur payées le même jour, les règlements
  // d'un client. Ces groupes n'ont pas de limite de nombre : c'est le métier qui les fait, pas le hasard. Rangés par leur
  // somme, une fois pour tout le relevé : une ligne les retrouve sans rien parcourir. `rang` : l'ordre où ils se proposent.
  // (1.390.410) Une remise à la banque notée passe devant tout : la personne a dit ce qu'elle a déposé, et quel jour (`le`).
  function groupesDuReleve(libres) {
    const par = new Map(), parSomme = new Map();
    const dans = (rang, cle, x, quoi, le) => { const c = `${rang}|${cle}`, g = par.get(c); if (g) g.xs.push(x); else par.set(c, { rang, xs: [x], quoi, le }); };
    libres.forEach(x => {
      const m = x.m;
      if (x.pris || !x.v || !m.date) return;
      const le = `le ${fmtDate(m.date)}`, jour = `${m.date}|${m.method || ''}`, tiers = m.party && m.party !== '—' ? m.party : '';
      const reference = String(m.reference || '').trim();
      if (m.remise) dans(-1, `${m.remise}|${m.method}`, x, n => `remise à la banque du ${fmtDate(m.remisLe)}, ${n} règlements`, jourEnNombre(m.remisLe));
      if (m.ordre) dans(-1, `ordre|${m.ordre}|${m.date}`, x, n => `ordre de virement du ${fmtDate(m.date)}, ${n} règlements`, x.j);
      if (m.source === 'paie') {
        dans(0, jour, x, n => `${n} salaires payés ${le}`);
        dans(2, m.label, x, n => `${n} salaires ${deLibelle(String(m.label).replace(/^Salaire /, ''))}`);
      }
      if (m.source === 'paie' || m.source === 'avance') dans(1, jour, x, n => `${n} versements aux salariés ${le}`);
      if (m.source === 'achat' && x.v < 0) {
        if (tiers) dans(3, `${m.date}|${tiers}`, x, n => `${n} règlements à ${tiers} ${le}`);
        dans(4, jour, x, n => `${n} règlements de fournisseurs ${le}`);
      }
      if ((m.source === 'vente' || m.source === 'venteAvant') && x.v > 0 && m.method !== 'carte' && tiers) dans(5, `${m.date}|${tiers}`, x, n => `${n} règlements ${Compta.deNom(tiers)} ${le}`);
      if (reference) dans(6, `${x.v > 0}|${reference}`, x, n => `${n} mouvements de référence ${reference}`);
    });
    par.forEach(g => {
      if (g.xs.length < 2) return;
      const somme = g.xs.reduce((s, x) => s + x.v, 0), l = parSomme.get(somme) || [];
      l.push({ rang: g.rang, xs: g.xs, quoi: g.quoi(g.xs.length), le: g.le }); parSomme.set(somme, l.sort((a, b) => a.rang - b.rang));
    });
    return parSomme;
  }

  // Toutes les réponses d'une ligne, au millime : ces groupes d'abord ; les chèques reçus de jours d'affilée (déposés ensemble) ;
  // puis deux à quatre mouvements quelconques, parmi les vingt plus proches. On s'arrête à la cinquième : à plus d'une, c'est à
  // la personne de dire laquelle, et quatre suffisent à le lui demander (`SOMMES_MAX`). `seul` : un mouvement du même montant
  // compte aussi (la question posée avant de créer, qui regarde plus loin que cinq jours).
  const SOMMES_MAX = 4;
  function sommesDuReleve(l, libres, groupes, avant, apres, seul, cartes) {
    const cible = enMillimes(l.montant), jl = jourEnNombre(l.date), out = [], vues = new Set();
    if (!cible || Number.isNaN(jl)) return out;
    const dedans = x => !x.pris && x.j >= jl - avant && x.j <= jl + apres;
    const assez = () => out.length > SOMMES_MAX;
    const ajouter = (xs, quoi) => {
      const cle = xs.map(x => x.i).sort((a, b) => a - b).join();
      if (assez() || vues.has(cle)) return;
      vues.add(cle); out.push({ xs, mouvements: parDate(xs), quoi });
    };
    // (1.390.410) Une remise notée se cherche au jour où on l'a déposée (ses chèques peuvent dater d'un mois) ; elle répond seule :
    // quatre autres mouvements qui feraient la même somme ne la font pas hésiter.
    const notee = g => g.le != null && !g.xs.some(x => x.pris) && ((g.le >= jl - avant && g.le <= jl + apres) || g.xs.every(dedans));
    const memes = groupes.get(cible) || [], notees = memes.filter(notee);
    notees.forEach(g => ajouter(g.xs, g.quoi));
    if (notees.length) return out;
    memes.forEach(g => { if (g.le == null && g.xs.every(dedans)) ajouter(g.xs, g.quoi); });
    // Une vente par carte n'entre pas dans une somme quelconque : la banque verse des jours entiers (`remisesCarte`). `cartes` :
    // « seules », un lot fermé en cours de journée. Jamais les deux ensemble : dans une boutique, quatre ventes prises au hasard
    // font presque n'importe quelle somme.
    const cands = libres.filter(x => dedans(x) && x.v * cible > 0 && (x.v > 0 && x.m.method === 'carte') === (cartes === 'seules'));
    const cheques = cible > 0 ? cands.filter(x => x.m.method === 'cheque').sort((a, b) => a.j - b.j) : [];
    cheques.forEach((c, i) => {
      if (i && cheques[i - 1].j === c.j) return;
      let somme = 0;
      for (let k = i; k < cheques.length && somme < cible; k++) {
        somme += cheques[k].v;
        if (somme !== cible || k === i || (cheques[k + 1] && cheques[k + 1].j === cheques[k].j)) continue;
        ajouter(cheques.slice(i, k + 1), `${k + 1 - i} chèques reçus ${cheques[k].j === c.j ? `le ${fmtDate(c.m.date)}` : `du ${fmtDate(c.m.date)} au ${fmtDate(cheques[k].m.date)}`}`);
      }
    });
    const proches = cands.map(x => ({ x, e: Math.abs(x.j - jl) })).sort((a, b) => a.e - b.e).map(y => y.x);
    if (seul) proches.filter(x => x.v === cible).forEach(x => ajouter([x], ''));
    const vingt = proches.slice(0, 20);
    const essayer = (debut, choisis, somme) => {
      if (assez()) return;
      if (choisis.length >= 2 && somme === cible) { ajouter(choisis.slice(), `${choisis.length} ${choisis.every(x => x.m.method === 'cheque') ? 'chèques' : choisis.every(x => x.m.method === 'carte') ? 'ventes par carte' : 'mouvements'}`); return; }
      if (choisis.length === 4 || Math.abs(somme) >= Math.abs(cible)) return;
      for (let i = debut; i < vingt.length; i++) { choisis.push(vingt[i]); essayer(i + 1, choisis, somme + vingt[i].v); choisis.pop(); }
    };
    essayer(0, [], 0);
    return out;
  }

  // Avant de créer un mouvement depuis une ligne du relevé : est-ce que cet argent est déjà dans SkanFact ? On regarde plus loin
  // que l'import (deux mois avant, deux semaines après, et un seul mouvement du même montant), puis parmi ceux déjà pointés
  // (`deja` : la ligne a peut-être été lue avec un relevé d'avant ; moins d'un mois, pour que le loyer du mois passé ne pose pas
  // la question à celui-ci). Rien : on crée sans rien demander.
  function sommesPourLigne(ligne, mouvements) {
    const lire = (l, avant, apres) => { const p = pourChercher(l), s = sommesDuReleve(ligne, p, groupesDuReleve(p), avant, apres, true);
      return s.length ? s : sommesDuReleve(ligne, p, new Map(), 7, 0, true, 'seules'); };
    const libres = lire((mouvements || []).filter(m => !m.reconciled), 60, 15);
    const sommes = libres.length ? libres : lire((mouvements || []).filter(m => m.reconciled), 27, 5);
    return { choix: sommes.slice(0, SOMMES_MAX).map(s => ({ mouvements: s.mouvements, quoi: s.quoi })), autres: sommes.length > SOMMES_MAX, deja: !libres.length && sommes.length > 0 };
  }

  function apparierReleve(lignes, mouvements, joursMax) {
    const max = Number(joursMax) >= 0 ? Number(joursMax) : 5;
    const libres = pourChercher((mouvements || []).filter(m => !m.reconciled));
    const pointes = pourChercher((mouvements || []).filter(m => m.reconciled));
    const paires = [], dejaPointees = [], absentes = [];
    const chercher = (l, l2) => {
      let meilleur = null, ecart = Infinity;
      const cible = enMillimes(l.montant);
      l2.forEach(x => {
        if (x.pris || x.v !== cible) return;
        // (1.390.410) Un chèque déposé seul : la banque le crédite autour de sa remise, pas du jour où il a été reçu.
        const j = Math.min(Math.abs(daysBetween(x.m.date, l.date)), x.m.remisLe ? Math.abs(daysBetween(x.m.remisLe, l.date)) : Infinity);
        if (j <= max && j < ecart) { meilleur = x; ecart = j; }
      });
      if (meilleur) meilleur.pris = true;
      return meilleur ? { ligne: l, mouvement: meilleur.m, jours: ecart } : null;
    };
    (lignes || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')).forEach(l => {
      const p = chercher(l, libres);
      if (p) { paires.push(p); return; }
      const d = chercher(l, pointes);
      if (d) dejaPointees.push(d); else absentes.push(l);
    });
    // (1.298.0, revue de la Trésorerie) Une remise de chèques : la banque crédite en UNE ligne les chèques déposés ensemble
    // (« REMISE CHEQUES 3 CHQ »), que SkanFact porte un par un, chacun sur sa facture. Une ligne restée seule cherche deux à
    // quatre mouvements pas encore pointés, du même sens, datés des vingt jours qui la précèdent (à `max` jours près après),
    // dont la somme fait la ligne au millime ; seule une combinaison UNIQUE se propose (la règle de la Banque du Cabinet :
    // au-delà de quatre, ou à deux réponses, la somme ne prouve plus rien). Sans elle, la ligne passait pour absente de
    // SkanFact, et « Créer le mouvement » comptait l'encaissement deux fois (vu le 06/11/2026, Menuiserie Ben Salah).
    // (1.390.394, Y33) Ce qu'on a réglé ensemble compte aussi, sans limite de nombre (`groupesDuReleve`) : cinq salaires en un
    // seul ordre de virement. À plusieurs réponses, la ligne va dans `aChoisir`, avec ses réponses : la personne dit laquelle.
    // Elle se relit à la fin : une autre ligne a pu prendre ce qui la faisait hésiter.
    const remises = [], ambigues = [], groupes = groupesDuReleve(libres);
    const prendre = (l, s) => { s.xs.forEach(x => { x.pris = true; }); remises.push({ ligne: l, mouvements: s.mouvements, quoi: s.quoi }); };
    const seules = absentes.filter(l => {
      const s = sommesDuReleve(l, libres, groupes, 20, max);
      if (s.length !== 1) { if (s.length) ambigues.push(l); return !s.length; }
      prendre(l, s[0]);
      return false;
    });
    // (1.363.0, bout en bout 30) Une remise de CARTES : la banque verse en une ligne les ventes par carte d'un jour (ou de jours
    // d'affilée, un week-end), MOINS sa commission (« REMISE TPE … »). SkanFact porte chaque ticket ou facture payé par carte,
    // un par un, au jour de la vente : la somme ne fait jamais la ligne, et la ligne passait pour absente — « Créer le
    // mouvement » proposait alors une « Autre entrée », c'est-à-dire les ventes comptées deux fois (vu chez Nour, 16/11/2026).
    // Une ligne positive restée seule cherche, parmi les ventes par carte pas encore pointées des sept jours qui la précèdent
    // (son jour compris), une suite de jours d'affilée dont la somme l'égale ou la dépasse d'au plus 5 % : la différence est
    // la commission (le taux se lit sur le contrat du terminal, À VÉRIFIER). Seule une suite UNIQUE se propose : à deux
    // réponses, la somme ne prouve plus rien (9.5.0).
    const remisesCarte = [];
    const parCartes = l => sommesDuReleve(l, libres, new Map(), 7, 0, false, 'seules');
    const restantes = seules.filter(l => {
      const cible = Math.round((Number(l.montant) || 0) * 1000);
      if (cible <= 0 || !l.date) return true;
      const cartes = libres.filter(x => !x.pris && x.m.method === 'carte' && Number(x.m.amount) > 0 && x.m.date
        && x.m.date >= addDays(l.date, -7) && x.m.date <= l.date);
      const jours = [...new Set(cartes.map(x => x.m.date))].sort();
      const parJour = jours.map(j => cartes.filter(x => x.m.date === j).reduce((t, x) => t + Math.round(Number(x.m.amount) * 1000), 0));
      const suites = [];
      for (let i = 0; i < jours.length && suites.length < 2; i++) {
        let somme = 0;
        for (let k = i; k < jours.length; k++) {
          somme += parJour[k];
          if (somme >= cible && (somme - cible) * 100 <= somme * 5) suites.push({ du: jours[i], au: jours[k], somme });
          if (somme * 95 > cible * 100) break;
        }
      }
      if (suites.length !== 1) return true;
      const t = suites[0];
      // Un lot exact au millime passe avant un jour entier moins une commission qu'on suppose (la vente laissée au lendemain).
      if (t.somme !== cible && parCartes(l).length) return true;
      const pris = cartes.filter(x => x.m.date >= t.du && x.m.date <= t.au);
      pris.forEach(x => { x.pris = true; });
      remisesCarte.push({ ligne: l, mouvements: pris.map(x => x.m).sort((a, b) => (a.date || '').localeCompare(b.date || '')),
        ventes: t.somme / 1000, commission: (t.somme - cible) / 1000 });
      return false;
    });
    // (1.390.396) Un lot fermé en cours de journée : une partie des ventes par carte, à l'égalité exacte (la commission prélevée
    // à part). Après les jours entiers versés tels quels, et à plusieurs réponses la personne choisit.
    const lots = new Set();
    const sansLot = restantes.filter(l => {
      const s = Number(l.montant) > 0 ? parCartes(l) : [];
      if (s.length === 1) prendre(l, s[0]);
      else if (s.length) { ambigues.push(l); lots.add(l); }
      return !s.length;
    });
    // Une somme déjà pointée avec un relevé d'avant : la ligne n'est pas absente, elle a été lue.
    const groupesPointes = groupesDuReleve(pointes);
    const absentesVraies = sansLot.filter(l => {
      const s = sommesDuReleve(l, pointes, groupesPointes, 20, max);
      if (s.length !== 1) return true;
      s[0].xs.forEach(x => { x.pris = true; }); dejaPointees.push({ ligne: l, mouvements: s[0].mouvements });
      return false;
    });
    const aChoisir = [];
    ambigues.forEach(l => {
      const s = lots.has(l) ? parCartes(l) : sommesDuReleve(l, libres, groupes, 20, max);
      if (s.length === 1) prendre(l, s[0]);
      else if (s.length) aChoisir.push({ ligne: l, choix: s.slice(0, SOMMES_MAX).map(x => ({ mouvements: x.mouvements, quoi: x.quoi })), autres: s.length > SOMMES_MAX });
      else absentesVraies.push(l);
    });
    const dansLOrdre = l => l.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    return { paires, dejaPointees, remises, remisesCarte, aChoisir, absentes: dansLOrdre(absentesVraies), restants: libres.filter(x => !x.pris).map(x => x.m) };
  }

  // (1.266.0) La prévision semaine par semaine : ce qui rentre, ce qui sort, le solde au soir du dernier jour. Les semaines
  // vont du lundi au dimanche ; la première commence aujourd'hui, la dernière finit à l'horizon. Lue sur les mêmes
  // échéances que la courbe (`cashForecast`) : la somme des semaines est la prévision, au millime.
  function semainesTreso(f) {
    const out = [];
    let du = f.today, solde = f.start, i = 0;
    const ev = f.events || [];
    while (du <= f.horizon) {
      const jour = new Date(du + 'T00:00:00Z').getUTCDay();
      let au = addDays(du, (7 - jour) % 7);
      if (au > f.horizon) au = f.horizon;
      let entrees = 0, sorties = 0, n = 0;
      while (i < ev.length && ev[i].date <= au) {
        if (ev[i].amount > 0) entrees = round3(entrees + ev[i].amount); else sorties = round3(sorties + ev[i].amount);
        n++; i++;
      }
      solde = round3(solde + entrees + sorties);
      out.push({ du, au, entrees, sorties, solde, n });
      du = addDays(au, 1);
    }
    return out;
  }

  // Prévision : le solde d'aujourd'hui, puis ce qui doit rentrer et sortir, jour après jour.
  // On ne prévoit que ce qui a une échéance connue — pas de projection statistique, pas de devinette.
  // (1.266.0) `opts.prudent` : sans les factures clients déjà échues. Une facture en retard est attendue « tout de suite »
  // (la repousser serait se mentir) — mais compter dessus l'est aussi : la vue prudente dit ce que devient le solde si
  // elles ne rentrent pas, et donc combien l'entreprise dépend de ses retardataires.
  function cashForecast(data, company, days, todayIso, opts) {
    const t = todayIso || today();
    const o = opts || {};
    // (1.266.0) Comment attendre l'argent des clients : à l'échéance (le défaut, ce que la facture dit), « habitude » (au
    // délai réel de chaque client, mesuré sur ses factures soldées), ou « prudent » (sans les factures déjà échues).
    const mode = o.prudent ? 'prudent' : (o.encaissement === 'habitude' || o.encaissement === 'prudent' ? o.encaissement : 'echeance');
    const prudent = mode === 'prudent';
    const horizon = addDays(t, Math.max(1, Number(days) || 90));
    const start = cashPosition(data, company, t).total;
    const events = [];
    const delais = {};
    const delaiDe = id => (id in delais ? delais[id] : (delais[id] = delaiClient(data, company, id, t)));

    // Ce qui doit rentrer : le reste à payer de chaque facture ouverte, à son échéance.
    (data.documents || []).filter(d => d.type === 'facture' && d.status !== 'brouillon' && d.status !== 'annulée').forEach(d => {
      const rest = invoiceBalance(d, data, company).remaining;
      if (rest <= 0.0005) return;
      // Une facture déjà échue est attendue « tout de suite » : la repousser serait se mentir.
      let due = d.dueDate && d.dueDate > t ? d.dueDate : t;
      if (prudent && d.dueDate && d.dueDate < t) return;
      // Au délai habituel du client : l'échéance (ou la date de la pièce) plus son retard moyen, jamais avant aujourd'hui.
      const dl = mode === 'habitude' ? delaiDe(d.clientId) : null;
      if (dl && dl.jours > 0) { const at = addDays(d.dueDate || d.date || t, dl.jours); due = at > t ? at : t; }
      if (due > horizon) return;
      events.push({ date: due, amount: round3(toBase(d, rest, company)), kind: 'client', late: !!(d.dueDate && d.dueDate < t), habitude: dl && dl.jours > 0 ? dl.jours : 0,
        label: `${d.number || 'Facture'} — ${((data.clients || []).find(c => c.id === d.clientId) || {}).name || ''}`.trim(), id: d.id });
    });
    // (1.390.497, constat 171) Celles d'avant SkanFact aussi, à la même règle : leur argent entrera sur le même compte.
    ventesAvantOuvertes(data, t).liste.forEach(x => {
      if (prudent && x.retard > 0) return;
      const dl = mode === 'habitude' ? delaiDe(x.v.clientId) : null, jours = dl && dl.jours > 0 ? dl.jours : 0;
      const vers = jours ? addDays(x.v.dueDate || x.v.date || t, jours) : x.v.dueDate || t, due = vers > t ? vers : t;
      if (due > horizon) return;
      events.push({ date: due, amount: x.reste, kind: 'client', late: x.retard > 0, habitude: jours, label: `${x.v.number || 'Facture d\'avant SkanFact'} — ${x.client}`.trim(), id: x.v.id, avant: true, clientId: x.v.clientId });
    });
    // Ce qui doit sortir : le reste dû de chaque achat — CONVERTI, comme la branche des clients juste
    // au-dessus. `purchaseBalance` rend le reste dans la devise de la pièce : une facture Adobe de
    // 1 190 € sortait de la prévision pour 1 190 DT au lieu de 4 046 — le trou annoncé était
    // sous-estimé de 2 856 dinars, sur la page faite pour savoir si l'on tiendra (rapport QA E-08,
    // le jumeau que la 10.1.0 n'avait pas vu parmi ses treize agrégateurs).
    achatsEtAvant(data).forEach(p => {
      const rest = purchaseBalance(p, company, data).remaining;
      if (rest <= 0.0005) return;
      const due = p.dueDate && p.dueDate > t ? p.dueDate : t;
      if (due > horizon) return;
      events.push({ date: due, amount: -round3(toBase(p, rest, company)), kind: 'fournisseur', late: !!(p.dueDate && p.dueDate < t),
        label: `${p.number || 'Achat'} — ${((data.suppliers || []).find(s => s.id === p.supplierId) || {}).name || ''}`.trim(), id: p.id });
    });
    // Ce qui doit sortir aussi : le net des bulletins pas encore payés (10.14.0). Un salaire dû est la
    // sortie la plus certaine qui soit — et la prévision l'ignorait : sur l'exemple, les 2 005 DT de
    // la paie d'août manquaient au « Solde projeté à 30 jours », sur la page faite pour savoir si
    // l'on tiendra. Le net est celui que le bulletin verse (avance déjà retenue), à la date de
    // paiement prévue si elle est à venir, sinon à la fin du mois du bulletin, ramenée à aujourd'hui
    // quand elle est passée — comme une facture échue.
    // Un bulletin marqué payé, lui, est un mouvement : dans le disponible s'il l'est à ce jour, dans
    // la branche des saisies à venir s'il l'est pour plus tard — jamais les deux.
    (data.payslips || []).forEach(sl => {
      if (sl.paidDate) return;
      const net = round3(((sl.computed || {}).net) || 0);
      if (net <= 0.0005) return;
      const fin = payslipDate(sl);
      const due = fin && fin > t ? fin : t;
      if (due > horizon) return;
      const emp = (data.employees || []).find(e => e.id === sl.employeeId) || {};
      events.push({ date: due, amount: -net, kind: 'salaire', late: !!fin && fin < t,
        label: `Salaire ${monthLabel(fin)} — ${emp.name || 'Salarié'}`, id: sl.id });
    });
    // Ce qui est déjà saisi pour plus tard (10.14.0) : un paiement client, un règlement, un bulletin
    // payé, une avance ou un mouvement daté après aujourd'hui. Il n'est pas dans le disponible, qui
    // s'arrête aujourd'hui, et une facture le compte déjà comme encaissé : sans cette branche, il
    // disparaissait de la prévision — un loyer saisi pour le 3 ne sortait nulle part.
    cashMovements(data, company, { from: addDays(t, 1), to: horizon }, null).forEach(m => {
      if (!m.amount) return;
      events.push({ date: m.date, amount: round3(m.amount), kind: 'saisi', source: m.source, late: false,
        label: m.party && m.party !== m.label ? `${m.label} — ${m.party}` : m.label,
        id: m.docId || m.purchaseId || m.payslipId || m.advanceId || m.movementId || m.id });
    });
    // Ce qui revient tout seul : les contrats récurrents déjà programmés.
    (data.recurring || []).filter(r => r.active !== false).forEach(r => {
      let d = r.nextDate;
      // (1.390.388) Jusqu'à la fin du contrat s'il en a une, et à l'échéance que SA facture portera (`echeancePour` : le délai
      // de la fiche du client) : l'hôtel à soixante jours était attendu à trente.
      for (let i = 0; i < 24 && d && d <= horizon && !(r.endDate && d > r.endDate); i++) {
        // (1.390.393, essai de l'agence) Une facture de contrat due et pas encore générée compte aussi : celles du 1er mai
        // n'étaient nulle part, alors que l'accueil les réclame. Elle se date du jour où on la fait (1.315.0), son échéance aussi ;
        // celle qu'un contrat émet seul garde sa date.
        const inv = buildRecurringInvoice(r, d < t && !r.emettreSeul ? t : d, company, (data.clients || []).find(c => c.id === r.clientId), d);
        const due = inv.dueDate > t ? inv.dueDate : t;
        // `toBase`, comme la branche des factures clients plus haut : un contrat porte sa devise et `buildRecurringInvoice` la
        // reporte sur chaque facture. Sans la conversion, un abonnement de 800 € entrait dans la prévision pour 800 DT — la
        // courbe montrait un creux qui n'existe pas, sur la page faite pour savoir si l'on tiendra.
        if (due <= horizon) events.push({ date: due, amount: round3(toBase(inv, computeTotals(inv, company).netToPay, company)), kind: 'contrat', aGenerer: d <= t && !r.emettreSeul,
          label: fillTemplate(r.subject, { mois: monthLabel(d), annee: d.slice(0, 4) }), id: r.id });
        d = nextRecurrenceDate(d, r.every, r.day);
      }
    });
    // (1.390.396) Et le brouillon qu'un contrat a déjà donné : entre « Générer » et « Émettre », son argent quittait la prévision.
    // Le contrat, lui, a avancé d'une période : il ne se compte pas deux fois.
    (data.documents || []).filter(d => d.type === 'facture' && d.status === 'brouillon' && !d.number && d.recurringId).forEach(d => {
      const due = d.dueDate && d.dueDate > t ? d.dueDate : t;
      const net = round3(toBase(d, computeTotals(d, company).netToPay, company));
      if (due <= horizon && net > 0.0005) events.push({ date: due, amount: net, kind: 'contrat', aGenerer: true, aEmettre: true, label: d.subject || 'Facture de contrat', id: d.id });
    });
    // (1.266.0) Les salaires des mois qui n'ont pas encore de bulletin : la prévision ne connaissait que les bulletins déjà
    // faits, et à 90 jours décembre et janvier sortaient sans paie. Chaque salarié en poste reçoit, à la fin de chaque mois
    // de l'horizon sans bulletin, le net que son contrat donne (`computePayslip` sans variable) — marqué « estimé ».
    // (1.266.7) Un mois à venir sans bulletin : chaque salarié en poste reçoit ce que sa fiche donne un mois plein, ses primes
    // comprises (`saisieDeLaFiche`, le calcul de la liste des salariés) — son net pour le salaire prévu, et ses retenues et
    // cotisations pour les impôts plus bas : un seul calcul pour les trois.
    const sPaie = payrollSettings(data);
    const fiches = {};
    // (issue 16, GEST-10) La fiche d'un MOIS : celui d'une entrée ou d'une sortie se proratise (`saisieDeLaFiche`, 3e argument).
    const ficheDe = (e, y, m) => { const k = `${e.id}|${y}-${m}`; return k in fiches ? fiches[k] : (fiches[k] = (() => { try { return computePayslip(e, saisieDeLaFiche(e, sPaie, { data, year: y, month: m }), sPaie) || {}; } catch (_) { return {}; } })()); };
    const aBulletin = new Set((data.payslips || []).map(sl => `${sl.employeeId}|${Number(sl.year)}-${Number(sl.month)}`));
    // (1.390.392, essai de l'agence, Y27) Le mois qui vient de finir, tant que ses bulletins manquent : la liste que l'accueil
    // réclame (`dejaDu.salaires`, remplie par la paie). Le 1er mai, les salaires d'avril quittaient la prévision le jour où ils
    // étaient dus, et leurs retenues quittaient la déclaration du 28 : 6 236,527 DT de trop, toujours dans le sens qui rassure.
    const finAvant = addDays(`${t.slice(0, 7)}-01`, -1);
    const sansBulletin = (y, m) => {
      const debut = `${y}-${pad2(m)}-01`, fin = addDays(debut, daysInMonth(y, m) - 1);
      if (fin === finAvant) return dejaDu.salaires(data, y, m);
      if (fin < t) return [];
      return (data.employees || []).filter(e => !(e.active === false || (e.hireDate && e.hireDate > fin) || (e.endDate && e.endDate < debut)) && !aBulletin.has(`${e.id}|${y}-${m}`));
    };
    if (o.salaires !== false) {
      // (1.362.3, bout en bout 27) Une avance sur salaire déjà versée se retient sur ces bulletins : le net prévu la retranche,
      // comme le vrai bulletin le fera (`echeancesDuMois`, la saisie du bulletin). Sans elle, l'avance sortait deux fois de la
      // prévision — le jour où elle est versée, puis dans le salaire entier. D'un mois sur l'autre, jamais plus que ce qui reste.
      const restes = Object.fromEntries(Compta.advancesOf(data, '').map(a => [a.id, a.remaining]));
      const retenuPrevu = {};
      const retenuesDuMois = (e, y, m) => round3(Compta.echeancesDuMois(data, e.id, y, m).reduce((s, d) => {
        const pris = round3(Math.max(0, Math.min(d.amount, (restes[d.advanceId] || 0) - (retenuPrevu[d.advanceId] || 0))));
        retenuPrevu[d.advanceId] = round3((retenuPrevu[d.advanceId] || 0) + pris);
        return s + pris;
      }, 0));
      // (1.390.396) Un salaire noté par un mouvement « Salaires et charges », sans bulletin, est déjà sorti du compte (ou déjà
      // prévu, s'il est daté plus loin) : il ne sort pas une seconde fois. Il paie le mois où il tombe, du 16 au 15 du suivant
      // (un salaire se verse à la fin du mois ou dans les premiers jours d'après), et jamais plus que ce que ce mois doit. La CNSS
      // ou l'IRPP notés sous cette nature ne paient aucun salarié : leur contrepartie le dit, sinon leur libellé.
      const paieUnSalarie = x => {
        const compte = String(x.compte || '').trim();
        if (compte && !compte.startsWith('471')) return /^(42|64[0-6])/.test(compte);
        const dit = String(x.label || '').normalize('NFD').replace(/[\u0300-\u036f.]/g, '').replace(/_/g, ' ').toLowerCase().trim();
        // « Salaire avril, retenues déduites » est un salaire ; « Salaires et charges : CNSS », non.
        if (/^(virement )?(salaires?|paie|acompte sur salaire)\b(?! et charges)/.test(dit)) return true;
        return !/\b(cnss|irpp|css|tfp|foprolos|impots?|retenues?|cotisations?|charges? sociales?|securite sociale|patronales?|declarations?|rs)\b/.test(dit);
      };
      const verseALaMain = (y, m) => {
        const du = `${y}-${pad2(m)}-16`, au = addMonths(`${y}-${pad2(m)}-15`, 1, 15);
        return round3((data.movements || []).filter(x => x.kind === 'salaire' && !x.repete && x.date >= du && x.date <= au && paieUnSalarie(x)).reduce((a, x) => a + Math.abs(Number(x.amount) || 0), 0));
      };
      for (let k = -1; k < 8; k++) {
        const y0 = Number(t.slice(0, 4)), m0 = Number(t.slice(5, 7)) - 1 + k;
        const y = y0 + Math.floor(m0 / 12), m = ((m0 + 12) % 12) + 1;
        const debut = `${y}-${pad2(m)}-01`, fin = addDays(debut, daysInMonth(y, m) - 1);
        if (fin < t && fin !== finAvant) continue;
        if (debut > horizon || fin > horizon) break;
        let deja = verseALaMain(y, m);
        sansBulletin(y, m).forEach(e => {
          const avance = retenuesDuMois(e, y, m), du = round3(Math.max(0, (ficheDe(e, y, m).net || 0) - avance));
          const pris = Math.min(deja, du), net = round3(du - pris);
          deja = round3(deja - pris);
          if (!(net > 0)) return;
          events.push({ date: fin < t ? t : fin, amount: -net, kind: 'salaire-prevu', estime: true, late: fin < t, avanceRetenue: avance || undefined,
            label: `Salaire ${monthLabel(fin)} — ${e.name || 'Salarié'}${avance > 0 ? ` (avance retenue : ${money(avance, company.currency || 'DT')})` : ''}`, id: `${e.id}@${y}-${pad2(m)}` });
        });
      }
    }
    // (1.266.0) Les impôts dont on connaît la date ET dont on sait estimer le montant : la déclaration mensuelle (la TVA du
    // mois écoulé, les retenues opérées sur les achats et sur les salaires) et la CNSS du trimestre — sur ce qui est saisi à
    // ce jour, donc « estimé ». L'acompte provisionnel et le bilan gardent leur date seule : leur montant ne se devine pas.
    const rienAVerser = new Set(); // (1.390.397) une déclaration estimée à zéro n'a pas un « montant inconnu »
    const payeesAilleurs = new Set(); // (1.390.470) déposée ET payée par le cabinet : elle n'a plus d'échéance, la courbe comme la liste
    let depuisUnDepot = false;
    if (o.impots !== false) {
      const regles = fiscalDeadlines(data).filter(r => r.active !== false);
      const done = fiscalDone(data), sociales = socialesDeposees(data);
      const tva = regles.find(r => r.id === 'tva');
      // (1.390.82, CALCV-2) La TVA échue et pas déposée se paie AUJOURD'HUI, en retard : elle n'était plus nulle part.
      // (1.390.392, Y27) `tvaEchue` : false (rien), ou une fonction du mois — chez un cabinet qui dépose, seuls les mois dont ses
      // livres disent qu'ils ne sont pas payés. La déclaration de mars, en retard au calendrier, manquait à la prévision.
      // (1.390.396, relecture avant la mise en ligne) Cette fonction rend aussi un MONTANT : ce que la déclaration déposée par le
      // cabinet fait encore verser (0 : rien), à la place de notre calcul — ses livres ont des achats que nos pièces n'ont pas.
      // La part des salaires, elle, se paie depuis la Paie : elle s'ajoute, comme au calendrier.
      const retenuesPrevues = (yy, mo) => sansBulletin(yy, mo).reduce((a, e) => { const c = ficheDe(e, yy, mo); return round3(a + (c.irpp || 0) + (c.css || 0) + (c.tfp || 0) + (c.foprolos || 0)); }, 0);
      const selonLeCabinet = (dit, calcule, sal) => (dit === false ? 0 : typeof dit === 'number' ? round3(dit + sal) : calcule);
      // (1.390.399) Même un mois que nos pièces mettent à zéro se demande au cabinet : sa déclaration peut avoir 99,000 DT à verser.
      if (tva && o.tvaEchue !== false) tvaEchue(data, company, t, retenuesPrevues, o.creditDepose, true).forEach(x => {
        const montant = selonLeCabinet(typeof o.tvaEchue === 'function' ? o.tvaEchue(x.mois) : true, x.amount, x.salaires);
        if (montant > 0.0005) events.push({ date: t, amount: -montant, kind: 'fiscal', estime: true, late: true, label: `${nomDeLaDeclaration({ regle: 'tva', periode: x.mois, limite: x.date }, t)} (en retard)`, id: x.filingId });
      });
      if (tva) {
        let d = nextDeadline(tva, t), garde = 0;
        while (d && d <= horizon && garde++ < 12) {
          const y = Number(d.slice(0, 4)), mm = Number(d.slice(5, 7)) - 1, yy = mm === 0 ? y - 1 : y, mois = mm === 0 ? 12 : mm;
          // (1.390.238, essai A du 13/09/2028) Une déclaration que le cabinet a déposée ET payée n'est plus à payer : la
          // prévision la comptait (648,209 DT le 28/09) pendant que le calendrier disait « Déposée par ton cabinet ».
          const ailleurs = typeof o.tvaPayeeAilleurs === 'function' && o.tvaPayeeAilleurs(`${yy}-${pad2(mois)}`);
          if (ailleurs === true) payeesAilleurs.add(fiscalFilingId('tva', d));
          if (!done.has(fiscalFilingId('tva', d)) && ailleurs !== true) {
            // (1.390.397) La TVA de la chaîne, comme la page TVA : lu seul, le mois ignorait le crédit reporté, et la prévision
            // annonçait 19,000 DT à sortir en janvier quand le crédit de décembre les couvrait.
            const v = vatChain(data, company, yy, mois, o.creditDepose)[mois - 1] || {};
            if (v.creditDuDepot) depuisUnDepot = true; // l'écran dit ce que ce crédit ne porte pas encore
            // (1.266.7) La part paie payée à part (« Noter déposée et payée », `dm-AAAA-MM`) est déjà un mouvement : elle ne sort
            // pas une seconde fois. Sinon, celle des bulletins faits, plus l'estimation de ceux qui manquent.
            const sal = sociales.has(`dm-${yy}-${pad2(mois)}`) ? 0 : round3(partPaieDuMois(data, yy, mois) + retenuesPrevues(yy, mois));
            // (1.388.60, issue 23, CHIFFRE-1) Les timbres des factures du mois se déclarent avec la TVA : l'écriture du mois
            // les porte au 4365 (`toPay + stamps + withheldOnBuys`), la prévision aussi. Un seul montant de la déclaration.
            // (1.390.108, revue du 30/11, FISC-2) La FODEC collectée se verse avec la même déclaration : la prévision la sortait
            // nulle part (57,275 DT de moins que ce qui partira). À VÉRIFIER avec le comptable : la ligne du formulaire.
            const du = aDeclarerDuMois(v), montant = selonLeCabinet(typeof ailleurs === 'number' ? ailleurs : true, round3(du.total + sal), sal);
            if (montant > 0.0005) events.push({ date: d, amount: -montant, kind: 'fiscal', estime: true, label: nomDeLaDeclaration({ regle: 'tva', periode: `${yy}-${pad2(mois)}`, limite: d }, t), id: fiscalFilingId('tva', d),
              detail: { tva: du.tva, timbres: du.timbres, retenues: du.retenues, fodec: du.fodec, salaires: sal } });
            else rienAVerser.add(fiscalFilingId('tva', d));
          }
          d = nextDeadline(tva, addDays(d, 1));
        }
      }
      const cnss = regles.find(r => r.id === 'cnss');
      // (1.390.392, Y27) Le trimestre de CNSS échu et pas marqué déposé, comme la TVA : dû aujourd'hui, et ses quatre-vingt-quinze
      // jours (plus vieux, le calendrier et la Paie le réclament ; la prévision n'invente pas une dette de deux ans).
      const cotisationsPrevues = (yy, mois) => mois.reduce((a, mo) => sansBulletin(yy, mo).reduce((b, e) => { const x = ficheDe(e, yy, mo); return round3(b + (x.cnssEmployee || 0) + (x.cnssEmployer || 0) + (x.accident || 0)); }, a), 0);
      if (cnss) {
        const echues = dejaDu.cotisations(data, t).filter(x => x.dueDate >= addDays(t, -95) && !done.has(fiscalFilingId('cnss', x.dueDate)));
        echues.forEach(x => {
          // Un trimestre dont toutes les cotisations valent zéro ne réclame pas « 0,000 DT en retard ».
          const total = round3(x.amount + cotisationsPrevues(x.year, x.months));
          if (total > 0.0005) events.push({ date: t, amount: -total, kind: 'fiscal', estime: true, late: true, label: `${nomDeLaDeclaration({ regle: 'cnss', periode: x.id.slice(5), limite: x.dueDate }, t)} (en retard)`, id: x.id });
        });
      }
      if (cnss) {
        let d = nextDeadline(cnss, t), garde = 0;
        while (d && d <= horizon && garde++ < 6) {
          const soc = echeanceSociale('cnss', d);
          if (soc && !sociales.has(soc.id) && !done.has(fiscalFilingId('cnss', d))) {
            const [, yy, q] = /cnss-(\d{4})-T(\d)/.exec(soc.id) || [];
            const c = yy ? cnssDeclaration(data, Number(yy), Number(q)) : null;
            // (1.266.7) Les mois du trimestre dont les bulletins ne sont pas encore faits : estimés sur les fiches.
            const total = c ? round3(c.total + cotisationsPrevues(Number(yy), c.months)) : 0;
            if (c && total > 0.0005) events.push({ date: d, amount: -total, kind: 'fiscal', estime: true, label: nomDeLaDeclaration({ regle: 'cnss', periode: soc.id.slice(5), limite: d }, t), id: soc.id });
          }
          d = nextDeadline(cnss, addDays(d, 1));
        }
      }
    }
    // (1.266.0) Les dépenses qui reviennent sans facture — le loyer, la STEG, l'abonnement internet, le leasing : un mouvement
    // libre marqué « se répète » se projette à chaque période, jusqu'à sa date de fin. Une occurrence déjà notée
    // (`repeteDe` + `occurrence`) ne se projette plus : elle est dans les mouvements.
    const PAS_REPETE = { mois: 1, trimestre: 3, annee: 12 };
    const notees = new Set((data.movements || []).filter(m => m.repeteDe).map(m => `${m.repeteDe}@${m.occurrence}`));
    // (1.298.0, revue de la Trésorerie) Une occurrence se reconnaît notée aussi quand elle a été saisie à la main, sans
    // « Noter comme payé » : un mouvement simple du même compte, de même nature et de même montant, à sept jours près (pris
    // une seule fois). Sans quoi le loyer noté à la main se comptait deux fois dans la prévision.
    const simples = (data.movements || []).filter(x => !x.repete && !x.repeteDe && x.date);
    const prisAMain = new Set();
    const noteeAMain = (m, d) => {
      const montant = round3(Math.abs(Number(m.amount) || 0));
      const c = simples.find(x => !prisAMain.has(x.id) && x.id !== m.id && x.accountId === m.accountId && x.kind === m.kind
        && Math.abs(round3(Math.abs(Number(x.amount) || 0) - montant)) < 0.0005 && Math.abs(daysBetween(x.date, d)) <= 7);
      if (c) prisAMain.add(c.id);
      return !!c;
    };
    // (1.298.0) Une occurrence PASSÉE que personne n'a notée (le loyer du 5, lu le 6) : la prévision la croyait payée et
    // ne la montrait nulle part — 1 200 DT de trop dans la caisse, sans une question (vu le 06/11/2026). Elle se compte
    // aujourd'hui, « déjà échue », comme un achat en retard, et l'écran demande si elle est payée. Seulement les trois
    // derniers mois : plus loin, c'est le rapprochement du relevé qui le dira.
    const depuisRetard = addDays(t, -92);
    (data.movements || []).filter(m => PAS_REPETE[m.repete] && m.date && !(virementCotes(data, m) || {}).vers).forEach(m => {
      const pas = PAS_REPETE[m.repete];
      const j = Number(m.date.slice(8, 10));
      for (let k = 1; k <= 60; k++) {
        const y0 = Number(m.date.slice(0, 4)), m0 = Number(m.date.slice(5, 7)) - 1 + k * pas;
        const y = y0 + Math.floor(m0 / 12), mo = (m0 % 12) + 1;
        const d = `${y}-${pad2(mo)}-${pad2(Math.min(j, daysInMonth(y, mo)))}`;
        if (d > horizon || (m.repeteJusqu && d > m.repeteJusqu)) break;
        if (d <= t && d < depuisRetard) continue;
        if (notees.has(`${m.id}@${d}`) || noteeAMain(m, d)) continue;
        const montant = round3(Math.abs(Number(m.amount) || 0));
        if (!montant) continue;
        const passee = d < t;
        events.push({ date: passee ? t : d, amount: round3(moveSign(m.kind) * montant), kind: 'repete', late: passee, occurrence: d,
          label: m.label || (MOVE_KINDS.find(x => x[0] === m.kind) || [null, 'Mouvement'])[1], id: `${m.id}@${d}`, movementId: m.id });
      }
    });
    // Les échéances fiscales : la date de toutes, pour la liste ; les montants estimés sont dans la courbe ci-dessus.
    const fiscal = upcomingFiscal(data, t, Math.max(1, Number(days) || 90), (regle, date) => payeesAilleurs.has(fiscalFilingId(regle, date)), true).map(x => (rienAVerser.has(x.filingId) ? { ...x, rienAVerser: true } : x));
    // (1.266.0) L'essai « et si je décale ? » : une échéance déplacée à une autre date, rien n'est enregistré.
    const dec = o.decalages || {};
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i], cle = `${e.kind}:${e.id}`;
      if (!dec[cle]) continue;
      if (dec[cle] > horizon) events.splice(i, 1); else { e.date = dec[cle] < t ? t : dec[cle]; e.decale = true; }
    }

    events.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    // Courbe jour par jour, uniquement aux dates où il se passe quelque chose (plus lisible qu'un point par jour).
    const points = [{ date: t, balance: start, label: 'aujourd\'hui', delta: 0 }];
    let running = start, lowest = { date: t, balance: start };
    events.forEach(e => {
      running = round3(running + e.amount);
      points.push({ date: e.date, balance: running, label: e.label, delta: e.amount, kind: e.kind });
      if (running < lowest.balance) lowest = { date: e.date, balance: running, label: e.label };
    });
    const inflow = round3(events.filter(e => e.amount > 0).reduce((s, e) => s + e.amount, 0));
    const outflow = round3(events.filter(e => e.amount < 0).reduce((s, e) => s + e.amount, 0));
    // (1.266.0) Le seuil sous lequel il ne faut pas descendre : zéro par défaut, ou le minimum que l'entreprise se fixe (un
    // découvert autorisé se règle en négatif : « −5 000 »). Un seuil illisible ne fait rien — il vaut zéro.
    const seuil = Number.isFinite(Number(company && company.tresoSeuil)) ? round3(Number(company.tresoSeuil)) : 0;
    let sous = null;
    for (const p of points) if (p.balance < seuil - 0.0005) { sous = { date: p.date, balance: p.balance, label: p.label }; break; }
    return {
      today: t, horizon, start, events, points, inflow, outflow, end: running, lowest, fiscal, depuisUnDepot, seuil, mode,
      estimes: round3(events.filter(e => e.estime).reduce((x, e) => x + e.amount, 0)),
      // Le seul chiffre qui compte vraiment : à quelle date, si rien ne change, on passe sous le seuil. Le PREMIER passage
      // (la date où il faut agir), avec le point le plus bas à côté (`lowest`).
      shortfall: sous ? { ...sous, lowest } : null,
      // (1.298.0) Ce qui est déjà dû se range par ce que c'est : « déjà dus à tes fournisseurs » comptait aussi les
      // salaires en retard (et aurait compté le loyer pas noté) sous « achats échus ».
      late: { clients: events.filter(e => e.late && e.amount > 0), suppliers: events.filter(e => e.late && e.amount < 0 && e.kind === 'fournisseur'),
        salaires: events.filter(e => e.late && e.amount < 0 && e.kind === 'salaire'), repetes: events.filter(e => e.late && e.amount < 0 && e.kind === 'repete'),
        contrats: events.filter(e => e.aGenerer), sansBulletin: events.filter(e => e.late && e.kind === 'salaire-prevu'), fiscal: events.filter(e => e.late && e.kind === 'fiscal') }
    };
  }

  // Rapprochement : ce que dit ton relevé face à ce que dit SkanFact.
  function reconciliation(data, company, accountId, toIso) {
    const acc = (data.accounts || []).find(a => a.id === accountId);
    if (!acc) return null;
    const b = accountBalance(data, company, accountId, toIso);
    const moves = cashMovements(data, company, { from: acc.openingDate || '', to: toIso || '9999-12-31' }, accountId);
    const pending = moves.filter(m => !m.reconciled);
    const statement = Number(acc.statementBalance);
    const known = Number.isFinite(statement) && acc.statementBalance !== '' && acc.statementBalance != null;
    // Solde pointé = départ + mouvements pointés. C'est lui qui doit tomber sur le relevé.
    const pointed = round3(b.opening + moves.filter(m => m.reconciled).reduce((s, m) => s + m.amount, 0));
    return {
      account: acc, opening: b.opening, balance: b.balance, pointed,
      pendingCount: pending.length, pendingAmount: round3(pending.reduce((s, m) => s + m.amount, 0)),
      statement: known ? round3(statement) : null,
      gap: known ? round3(pointed - statement) : null, moves
    };
  }

  // ---------- travailler à deux sur les mêmes données (3.2.0) ----------
  // Deux postes partagent un dossier (iCloud, OneDrive, clé USB, disque réseau). Chacun écrit le
  // fichier à son tour. Le danger n'est pas la panne : c'est le silence. Sans garde-fou, le dernier
  // qui enregistre écrase le travail de l'autre sans que personne ne le sache jamais.
  //
  // Le principe retenu : un brouillon changé des deux côtés ne se mélange pas — on garde celui du fichier
  // écrit le plus récemment, on signale le désaccord, et on archive l'autre version. Rien n'est détruit sans
  // trace. (1.390.384) Le reste part de ce que les deux avaient en COMMUN (`anc`) : ce qu'un seul a changé
  // n'est pas un désaccord, et des faits (deux paiements) s'ajoutent, ils ne se remplacent pas.

  // Les listes du fichier qui se fusionnent pièce par pièce, grâce à leur identifiant.
  const MERGE_LISTS = ['clients', 'catalog', 'documents', 'recurring', 'templates', 'snippets', 'suppliers', 'purchases', 'accounts', 'movements', 'projects', 'assets', 'stockAdjustments', 'serials', 'employees', 'payslips', 'leaves', 'advances', 'socialFilings', 'fiscalFilings', 'packs', 'ecrituresOD'];
  const LIST_LABELS = {
    clients: 'client', catalog: 'article du catalogue', documents: 'document', recurring: 'contrat récurrent',
    templates: 'modèle', snippets: 'texte', suppliers: 'fournisseur', purchases: 'achat',
    accounts: 'compte', movements: 'mouvement', projects: 'affaire', assets: 'immobilisation', stockAdjustments: 'mouvement de stock', serials: 'numéro de série', employees: 'salarié', payslips: 'bulletin de paie', leaves: 'congé', advances: 'avance sur salaire', socialFilings: 'déclaration sociale', fiscalFilings: 'échéance fiscale déposée', packs: 'envoi au cabinet', ecrituresOD: 'opération diverse',
    supplierOrders: 'commande fournisseur', receptions: 'réception', depots: 'dépôt', bonsSortie: 'bon de sortie',
    ventesAvant: 'facture de vente d\'avant SkanFact', achatsAvant: 'facture d\'achat d\'avant SkanFact'
  };
  // Le pluriel de chaque étiquette, écrit EN ENTIER (E-13) : « 2 bulletins de paie », pas « 2 bulletin
  // de paie » ni « 2 bulletin de paies ». Ajouter un « s » au bout n'accorde que le dernier mot, et
  // ne rien ajouter n'en accorde aucun. Les deux tables portent les MÊMES clés : un test les confronte.
  const LIST_PLURIELS = {
    clients: 'clients', catalog: 'articles du catalogue', documents: 'documents', recurring: 'contrats récurrents',
    templates: 'modèles', snippets: 'textes', suppliers: 'fournisseurs', purchases: 'achats',
    accounts: 'comptes', movements: 'mouvements', projects: 'affaires', assets: 'immobilisations', stockAdjustments: 'mouvements de stock', serials: 'numéros de série', employees: 'salariés', payslips: 'bulletins de paie', leaves: 'congés', advances: 'avances sur salaire', socialFilings: 'déclarations sociales', fiscalFilings: 'échéances fiscales déposées', packs: 'envois au cabinet', ecrituresOD: 'opérations diverses',
    supplierOrders: 'commandes fournisseurs', receptions: 'réceptions', depots: 'dépôts', bonsSortie: 'bons de sortie',
    ventesAvant: 'factures de vente d\'avant SkanFact', achatsAvant: 'factures d\'achat d\'avant SkanFact'
  };
  // « 5 prestations », « 1 bulletin de paie » : le compte d'une liste, accordé.
  const compteListe = (k, n) => plFr(n, LIST_LABELS[k] || k, LIST_PLURIELS[k]);

  // (1.316.0) Le même contenu, quel que soit l'ordre de ses champs : le serveur (PostgreSQL) rend une fiche dans son ordre à
  // lui, la page dans le sien ; comparées en texte, trois fiches d'articles que personne n'avait touchées se disaient
  // « modifiées des deux côtés » au rechargement suivant (« Modifications des deux côtés », trois articles).
  const enOrdre = v => Array.isArray(v) ? v.map(enOrdre) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = enOrdre(v[k]); return o; }, {}) : v;
  function sameJson(a, b) { return JSON.stringify(a) === JSON.stringify(b) || JSON.stringify(enOrdre(a)) === JSON.stringify(enOrdre(b)); }

  // Étiquette lisible d'une pièce, pour dire à l'utilisateur ce qui a bougé.
  function recordLabel(kind, rec) {
    if (!rec) return '';
    if (kind === 'documents') return `${TITLES[rec.type] || 'Document'} ${rec.number || '(brouillon)'}`;
    if (kind === 'purchases') return `Achat ${rec.number || 'sans numéro'}`;
    if (kind === 'ventesAvant' || kind === 'achatsAvant') return `Facture ${rec.number || 'sans numéro'}, d'avant SkanFact`;
    if (kind === 'serials') return rec.serial || rec.id || '';
    if (kind === 'bonsSortie') return `Bon de sortie ${rec.number || 'sans numéro'}`;
    return rec.name || rec.label || rec.subject || rec.id || '';
  }

  // Fusion de deux versions du même dossier. `mine` = ce qu'on a en mémoire, `theirs` = ce qui est
  // sur le disque partagé. Aucune des deux n'est modifiée.
  // (16 § 10.1, urgence 2, 03/11/2026 ; à sortir avec le module Personnel) LE POINTAGE SE FUSIONNE CASE PAR CASE. Il n'était
  // pas dans la fusion : dès qu'un enregistrement était refusé pour un conflit (même sur un client changé par un collègue),
  // le poste reprenait le pointage du serveur et perdait le sien sans un mot. `anc` : ce que les deux versions avaient en
  // commun (le dossier tel que ce poste l'avait eu du serveur) ; une case qui y est et que l'un a retirée est effacée, une
  // case qui n'y est pas a été posée. Sans `anc`, ce qui est posé l'emporte sur ce qui manque. Deux valeurs différentes
  // sur la même case : celle du gagnant reste, l'autre est mise de côté et dite, comme une pièce.
  const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, c) => { o[c] = x[c]; return o; }, {}) : x));
  const memeValeur = (x, y) => canon(x) === canon(y);
  const plat = v => !!v && typeof v === 'object' && !Array.isArray(v);
  // Une table (clé → valeur) à trois versions : l'ancêtre, le gagnant, l'autre ; `desaccord` tranche une clé changée des deux côtés.
  function fusion3(anc, gagnant, autre, desaccord) {
    const out = {};
    new Set([...Object.keys(anc || {}), ...Object.keys(gagnant || {}), ...Object.keys(autre || {})]).forEach(k => {
      const x = (anc || {})[k], y = (gagnant || {})[k], z = (autre || {})[k];
      const v = memeValeur(y, z) || memeValeur(x, z) ? y : memeValeur(x, y) ? z : desaccord(k, y, z);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  function fusionnerPointage(anc, winner, loser, out, conflicts, archive, kept) {
    const A = anc || {};
    const dire = (id, label, record) => { conflicts.push({ kind: 'pointage', id, label, kept }); archive.push({ at: new Date().toISOString(), kind: 'pointage', id, label, record }); };
    const a2 = n => String(n).padStart(2, '0');
    // Un objet par salarié et par mois ; deux postes ont pu en créer chacun un : ils se replient (le premier lu l'emporte).
    const replier = (p, t) => { const o = { ...t, ...p }; Object.keys(t).forEach(c => { if (plat(t[c]) && plat(p[c])) o[c] = { ...t[c], ...p[c] }; }); return o; };
    const parMois = L => { const m = new Map(); (Array.isArray(L) ? L : []).forEach(t => { if (!t) return; const k = t.employeeId ? `${t.employeeId}|${Number(t.year)}|${Number(t.month)}` : `?${t.id}`; m.set(k, m.has(k) ? replier(m.get(k), t) : t); }); return m; };
    // Le total des heures sup du mois = la part notée au mois + les heures des journées (`hsJours`) : chaque part se fusionne,
    // puis le total se refait (sinon deux journées notées sur deux postes n'en payaient qu'une).
    const parJours = hj => { const s = {}; Object.values(hj || {}).forEach(x => { if (x && Number(x.heures) > 0) { const k = String(Number(x.majoration)); s[k] = round3((s[k] || 0) + Number(x.heures)); } }); return s; };
    const auMois = o => { const s = parJours(o.hsJours), r = {}; new Set([...Object.keys(o.hs || {}), ...Object.keys(s)]).forEach(k => { const v = round3((Number((o.hs || {})[k]) || 0) - (s[k] || 0)); if (v) r[k] = v; }); return r; };
    if (Array.isArray(winner.timesheets) || Array.isArray(loser.timesheets)) {
      const sa = parMois(A.timesheets), sw = parMois(winner.timesheets), sl = parMois(loser.timesheets);
      const noms = new Map((out.employees || []).map(e => [e.id, e.name || '']));
      const ts = [];
      new Set([...sw.keys(), ...sl.keys()]).forEach(k => {
        const a = sa.get(k), w = sw.get(k), l = sl.get(k);
        // Retiré d'un côté, intact de l'autre (« Annuler » du premier geste du mois) : il part.
        if ((!w && memeValeur(a, l)) || (!l && memeValeur(a, w))) return;
        if (w && memeValeur(w, l)) { ts.push(w); return; }
        const W = w || {}, Lo = l || {}, Aa = a || {}, t = { ...Lo, ...W }, nom = noms.get(t.employeeId) || '';
        Object.keys(t).filter(c => c !== 'hs' && (plat(W[c]) || plat(Lo[c]))).forEach(c => {
          t[c] = fusion3(Aa[c], W[c], Lo[c], (j, y, z) => {
            // Des passages de la pointeuse : des faits, on les garde tous.
            if (c === 'badges' && plat(y) && plat(z)) return { ...z, ...y, h: [...new Set([...(y.h || []), ...(z.h || [])])].sort() };
            dire(t.id, `${nom}, le ${a2(j)}/${a2(t.month)}/${t.year}`, { champ: c, jour: j, valeur: z === undefined ? null : z });
            return y;
          });
        });
        const part = fusion3(auMois(Aa), auMois(W), auMois(Lo), (mj, y, z) => { dire(t.id, `${nom}, heures sup du mois à +${mj} % (${a2(t.month)}/${t.year})`, { champ: 'hs', majoration: mj, valeur: z === undefined ? null : z }); return y; });
        const parJ = parJours(t.hsJours), hs = {};
        new Set([...Object.keys(part), ...Object.keys(parJ)]).forEach(mj => { const v = round3((part[mj] || 0) + (parJ[mj] || 0)); if (v > 0) hs[mj] = v; });
        t.hs = hs;
        ts.push(t);
      });
      out.timesheets = ts;
    }
    // Les journées validées, une par jour (`iso`) : changées des deux côtés, le geste le plus récent l'emporte.
    if (Array.isArray(winner.joursValides) || Array.isArray(loser.joursValides)) {
      const parIso = L => Object.fromEntries((Array.isArray(L) ? L : []).filter(x => x && x.iso).map(x => [x.iso, x]));
      const dernier = x => String((x && (x.rouvertLe || x.le)) || '');
      out.joursValides = Object.values(fusion3(parIso(A.joursValides), parIso(winner.joursValides), parIso(loser.joursValides), (k, y, z) => (dernier(z) > dernier(y) ? z : y)))
        .sort((x, y) => x.iso.localeCompare(y.iso));
    }
    // Les versions validées d'un mois et les imports de la pointeuse : des faits datés, gardés tous, dans l'ordre où ils sont nés.
    ['pointageVersions', 'badgeImports'].forEach(c => {
      if (!Array.isArray(winner[c]) && !Array.isArray(loser[c])) return;
      const parId = L => Object.fromEntries((Array.isArray(L) ? L : []).filter(x => x && x.id).map(x => [x.id, x]));
      out[c] = Object.values(fusion3(parId(A[c]), parId(winner[c]), parId(loser[c]), (k, y) => y)).sort((x, y) => String(x.le || '').localeCompare(String(y.le || '')));
    });
    // Les mois rouverts (« Corriger : une nouvelle version ») : un ensemble.
    if (Array.isArray(winner.pointageOuverts) || Array.isArray(loser.pointageOuverts)) {
      const parYm = L => Object.fromEntries((Array.isArray(L) ? L : []).map(x => [String(x), true]));
      out.pointageOuverts = Object.keys(fusion3(parYm(A.pointageOuverts), parYm(winner.pointageOuverts), parYm(loser.pointageOuverts), () => true)).sort();
    }
  }

  // Une liste tenue DANS une fiche (les paiements, les relances, les contacts), changée des deux côtés : ce que chacun a ajouté
  // reste, ce que l'un a retiré part ; le même élément changé des deux côtés : celui du gagnant.
  function fusionListe(x, y, z) {
    const cle = e => (plat(e) && e.id ? `id:${e.id}` : canon(e));
    const table = l => Object.fromEntries((Array.isArray(l) ? l : []).map(e => [cle(e), e]));
    const t = fusion3(table(x), table(y), table(z), (k, u) => u), vus = new Set(), out = [];
    [...(y || []), ...(z || [])].forEach(e => { const k = cle(e); if (vus.has(k) || !(k in t)) return; vus.add(k); out.push(t[k]); });
    return out;
  }
  // (1.390.384, essai du 23/12/2026) Deux personnes encaissent la même facture, l'une change le téléphone d'un client et l'autre
  // sa ville : la version du serveur remplaçait l'autre en entier, et un paiement se perdait. Champ par champ, à partir de ce que
  // les deux avaient (`x`) : `y` le gagnant, `z` l'autre ; ce qui se contredit vraiment garde `y` et se dit (`perdus`). `reste` : ce
  // qu'il reste dû sur la version gagnante ; un paiement de plus qui le dépasse est sans doute le même noté deux fois, il se dit.
  const EN_BLOC = new Set(['lines']);   // les lignes vont avec leurs remises et leurs totaux : jamais mélangées
  function fusionnerFiche(x, y, z, reste) {
    const perdus = [], X = x || {};
    const rec = fusion3(X, y, z, (k, u, v) => {
      if (k === 'payments' && Array.isArray(u) && Array.isArray(v)) {
        const l = fusionListe(X[k], u, v), plus = l.filter(p => !u.some(q => q.id === p.id));
        if (!plus.length || reste === null || round3(plus.reduce((s, p) => s + (Number(p.amount) || 0), 0)) <= reste + 0.0005) return l;
        perdus.push({ champ: k, paiements: plus });
        return u;
      }
      if (!EN_BLOC.has(k) && [u, v].every(l => Array.isArray(l) && l.every(plat))) return fusionListe(X[k], u, v);
      if (plat(u) && plat(v)) return fusion3(X[k], u, v, (c, m, n) => { perdus.push({ champ: `${k}.${c}`, valeur: n === undefined ? null : n }); return m; });
      perdus.push({ champ: k, valeur: v === undefined ? null : v });
      return u;
    });
    return { rec, perdus };
  }
  // Les listes dont une fiche se fusionne champ par champ. Un bulletin, une déclaration, un inventaire ou une écriture se calculent
  // d'un bloc : changés des deux côtés, ils restent un désaccord entier. Un brouillon aussi (la page fait choisir, 1.155.0).
  const PAR_CHAMP = new Set(['clients', 'catalog', 'suppliers', 'accounts', 'projects', 'employees', 'assets', 'serials', 'recurring', 'templates', 'snippets', 'documents', 'purchases']);
  const LISTES_POINTAGE = ['timesheets', 'joursValides', 'pointageVersions', 'badgeImports', 'pointageOuverts'];
  const HORS_FUSION = new Set(['company', 'counters', 'deleted', 'conflictArchive', 'syncWrittenAt', 'syncDeviceName', 'version', 'demo', 'exemple', ...LISTES_POINTAGE]);

  function mergeData(mine, theirs, anc) {
    const a = migrateData(mine), b = migrateData(theirs), A = anc ? migrateData(anc) : null;
    // Quel fichier a été écrit en dernier : c'est lui qui tranche en cas de désaccord sur une pièce.
    const aTime = Number(a.syncWrittenAt) || 0, bTime = Number(b.syncWrittenAt) || 0;
    const theirsWins = bTime > aTime;
    const out = JSON.parse(JSON.stringify(theirsWins ? b : a));
    const winner = theirsWins ? b : a, loser = theirsWins ? a : b;
    const conflicts = [], added = [], fusions = [], archive = (out.conflictArchive || []).slice();
    const garde = theirsWins ? 'autre poste' : 'ce poste';
    // Une même pièce, tenue par les deux : rend celle à garder. `x` : ce qu'ils avaient en commun (absent : on ne sait pas).
    const trancher = (kind, x, cur, r) => {
      if (sameJson(cur, r)) return cur;
      if (x && sameJson(x, r)) return cur;   // l'autre seul l'a changée
      if (x && sameJson(x, cur)) return r;   // le perdant seul l'a changée : son travail reste
      const label = recordLabel(kind, r);
      if (x && PAR_CHAMP.has(kind) && !(kind === 'documents' && [cur, r].some(d => d.status === 'brouillon'))) {
        const reste = kind === 'documents' && cur.type === 'facture' ? invoiceBalance(cur, winner, out.company).remaining
          : kind === 'purchases' && cur.kind !== 'avoir' ? purchaseBalance(cur, out.company, winner).remaining : null;
        // (1.390.399) La sortie d'une unité est d'un bloc : l'état de l'un avec la pièce de l'autre faisait un appareil « hors service »
        // vendu par une facture. Celui qui la garde garde tout, et l'autre lit quelle pièce n'a plus son numéro.
        const bouge = y => SORTIE_DE_SERIE.some(k => !sameJson(x[k], y[k]));
        if (kind === 'serials' && bouge(cur) && bouge(r) && SORTIE_DE_SERIE.some(k => !sameJson(cur[k], r[k]))) {
          const perdante = r.outDocId && r.outDocId !== cur.outDocId ? (loser.documents || []).find(d => d.id === r.outDocId) : null;
          conflicts.push({ kind, id: r.id, label: perdante ? `${label}, choisi aussi sur ${recordLabel('documents', perdante)}` : label, kept: garde, champs: ['outDocId'] });
          archive.push({ at: new Date().toISOString(), kind, id: r.id, label, record: r });
          return fusionnerFiche(x, cur, { ...r, ...Object.fromEntries(SORTIE_DE_SERIE.map(k => [k, cur[k]])) }, reste).rec;
        }
        const f = fusionnerFiche(x, cur, r, reste);
        if (!f.perdus.length) { fusions.push({ kind, id: r.id, label }); return f.rec; }
        conflicts.push({ kind, id: r.id, label, kept: garde, champs: f.perdus.map(p => p.champ), paiements: f.perdus.flatMap(p => p.paiements || []) });
        archive.push({ at: new Date().toISOString(), kind, id: r.id, label, record: r });
        return f.rec;
      }
      // Les deux postes ont touché la même pièce : on garde celle du fichier le plus récent,
      // on le dit, et on met l'autre de côté au lieu de la jeter.
      conflicts.push({ kind, id: r.id, label, kept: garde });
      archive.push({ at: new Date().toISOString(), kind, id: r.id, label, record: r });
      return cur;
    };
    const parIdentifiant = l => new Map((Array.isArray(l) ? l : []).filter(r => r && r.id).map(r => [r.id, r]));

    // Suppressions : sans trace, une pièce supprimée ici réapparaîtrait à la fusion, venue de l'autre poste.
    const tombstones = {};
    [].concat(a.deleted || [], b.deleted || []).forEach(t => { if (t && t.id) tombstones[t.id] = t; });
    out.deleted = Object.values(tombstones).sort((x, y) => (x.at || '').localeCompare(y.at || ''));

    MERGE_LISTS.forEach(kind => {
      const communs = parIdentifiant(A && A[kind]), byId = new Map();
      (winner[kind] || []).forEach(r => { if (r && r.id) byId.set(r.id, r); });
      (loser[kind] || []).forEach(r => {
        if (!r || !r.id) return;
        const x = communs.get(r.id);
        if (byId.has(r.id)) { byId.set(r.id, trancher(kind, x, byId.get(r.id), r)); return; }
        if (x && sameJson(x, r)) return;   // retirée par l'autre, intacte ici : elle ne revient pas
        byId.set(r.id, r); added.push({ kind, id: r.id, label: recordLabel(kind, r) });
      });
      out[kind] = [...byId.values()].filter(r => !tombstones[r.id]);
    });
    fusionnerPointage(anc, winner, loser, out, conflicts, archive, garde);
    // (1.390.384) Tout le reste du dossier (les commandes aux fournisseurs, les listes de prix, les ventes d'avant, les réglages de la
    // paie, la clôture…) n'était pas dans la fusion : le perdant y laissait son travail sans un mot. Même règle, quand on sait ce
    // que les deux avaient : ce qu'un seul a changé reste ; sinon, élément par élément.
    if (A) new Set([...Object.keys(winner), ...Object.keys(loser)]).forEach(k => {
      if (HORS_FUSION.has(k) || MERGE_LISTS.includes(k)) return;
      const x = A[k], y = winner[k], z = loser[k];
      if (sameJson(y, z) || sameJson(x, z)) return;
      if (sameJson(x, y)) { out[k] = z; return; }
      if ([y, z].every(l => Array.isArray(l) && l.every(e => plat(e) && e.id))) {
        const communs = parIdentifiant(x), siens = parIdentifiant(z), l = [];
        y.forEach(e => { if (siens.has(e.id)) l.push(trancher(k, communs.get(e.id), e, siens.get(e.id))); else if (!(communs.has(e.id) && sameJson(communs.get(e.id), e))) l.push(e); });
        const eus = parIdentifiant(y);
        z.forEach(e => { if (!eus.has(e.id) && !(communs.has(e.id) && sameJson(communs.get(e.id), e))) l.push(e); });
        out[k] = l.filter(e => !tombstones[e.id]);
      } else if (Array.isArray(y) && Array.isArray(z)) out[k] = fusionListe(x, y, z);
      else if (plat(y) && plat(z)) out[k] = fusion3(x, y, z, (c, u) => u);
    });

    // Compteurs de numérotation : on prend toujours le plus haut. Un numéro déjà attribué quelque part
    // ne doit jamais être réutilisé, même si l'autre poste ne l'a pas encore vu.
    out.counters = { ...(loser.counters || {}) };
    Object.keys(winner.counters || {}).forEach(k => {
      out.counters[k] = Math.max(Number(out.counters[k]) || 0, Number(winner.counters[k]) || 0);
    });

    // Fiche société : ce qu'un seul a changé reste (1.390.384) ; un champ changé des deux côtés garde la valeur la plus récente et
    // se dit. Sans l'ancêtre, celle du fichier le plus récent gagne en entier.
    if (!sameJson(a.company, b.company)) {
      const f = A ? fusionnerFiche(A.company, winner.company, loser.company, null) : null;
      if (f) out.company = f.rec;
      if (!f || f.perdus.length) conflicts.push({ kind: 'company', id: 'company', label: 'Fiche société', kept: garde, ...(f ? { champs: f.perdus.map(p => p.champ) } : {}) });
    }

    // Deux personnes hors ligne peuvent avoir émis la même facture sous le même numéro. C'est le seul
    // désaccord que SkanFact ne peut pas trancher : il se signale fort, il se corrige à la main.
    // (1.390.384) Un devis (ou une autre pièce sans valeur fiscale) prend son numéro dès le brouillon : deux postes qui en font un
    // chacun lui donnaient le même. Celui qui n'est pas encore parti prend le numéro suivant, et l'écran le dit.
    const renumerotes = [], neufs = new Set(added.filter(x => x.kind === 'documents').map(x => x.id));
    (out.documents || []).filter(d => neufs.has(d.id) && d.number && d.status === 'brouillon' && !SALES_TYPES.includes(d.type)).forEach(d => {
      if (!out.documents.some(o => o.id !== d.id && o.type === d.type && o.number === d.number)) return;
      const avant = d.number, neuf = { ...d, number: '' };
      out.documents = out.documents.map(o => (o.id === d.id ? neuf : o));
      neuf.number = nextNumber(out, d.type, d.date);
      renumerotes.push({ type: d.type, id: d.id, avant, apres: neuf.number, label: `${TITLES[d.type] || 'Document'} ${avant}` });
    });
    // (1.390.403) Un bon de sortie prend aussi son numéro sur le poste : deux camions chargés en même temps auraient le même.
    // Celui que le serveur n'a pas encore prend le suivant ; un bon qu'il a déjà ne change jamais de numéro.
    if (out.bonsSortie) {
      const connus = new Set([...(b.bonsSortie || []), ...((A && A.bonsSortie) || [])].map(x => x.id));
      out.bonsSortie.filter(x => x.number && !connus.has(x.id)).forEach(x => {
        if (!out.bonsSortie.some(o => o.id !== x.id && o.number === x.number)) return;
        const neuf = { ...x, number: '' };
        out.bonsSortie = out.bonsSortie.map(o => (o.id === x.id ? neuf : o));
        neuf.number = numeroSuivant(out, out.bonsSortie, 'BS', x.date);
        renumerotes.push({ type: 'bonsSortie', id: x.id, avant: x.number, apres: neuf.number, label: `Bon de sortie ${x.number}` });
      });
    }
    const seen = {}, duplicates = [];
    (out.documents || []).forEach(d => {
      if (!d.number || d.status === 'brouillon') return;
      const k = `${d.type}|${d.number}`;
      if (seen[k] && seen[k] !== d.id) duplicates.push({ type: d.type, number: d.number, label: `${TITLES[d.type] || 'Document'} ${d.number}` });
      else seen[k] = d.id;
    });

    out.conflictArchive = archive.slice(-200);   // on ne garde pas l'historique des conflits à l'infini
    return {
      data: out, conflicts, duplicates, added, fusions, renumerotes,
      keptFrom: garde,
      counts: { conflicts: conflicts.length, duplicates: duplicates.length, added: added.length, fusions: fusions.length, renumerotes: renumerotes.length }
    };
  }
  // Ce qu'une fusion a changé et que la personne doit savoir, en phrases (la fenêtre de la page et le bandeau d'une page rouverte
  // disent la même chose) : un paiement qui n'est pas entré, un devis qui change de numéro.
  function phrasesDeFusion(m, currency) {
    const l = [];
    ((m && m.conflicts) || []).forEach(c => (c.paiements || []).forEach(p => l.push(`Ton paiement de ${money(p.amount, currency)} du ${fmtDate(p.date)} sur ${c.label} n'est pas entré : l'autre poste avait déjà noté de quoi régler cette pièce. S'il est bien en plus, note-le de nouveau.`)));
    ((m && m.renumerotes) || []).forEach(r => l.push(`${r.label} devient ${r.apres} : l'autre poste avait pris le même numéro entre-temps.`));
    return l;
  }
  // (01/01/2027) Réunir deux postes rend un dossier neuf. La fenêtre ou la page ouverte avant tient l'objet d'avant : le paiement qu'on y notait entrait
  // dans une facture que le dossier n'avait plus, et se perdait sous « payée ». Chaque objet garde donc sa place : celui d'avant reçoit ce que la réunion
  // a décidé, et c'est lui que le dossier porte. Rend `avant`, devenu égal à `apres`.
  function garderLesObjets(avant, apres) {
    const pris = new Set();
    const fondre = (v, x) => {
      if (Array.isArray(v) && Array.isArray(x)) {
        const parId = new Map(v.filter(e => plat(e) && e.id).map(e => [e.id, e]));
        return x.map(e => (plat(e) ? fondre(parId.get(e.id), e) : e));
      }
      if (!plat(v) || !plat(x) || pris.has(v)) return x;
      pris.add(v);
      const neuf = Object.keys(x).map(k => [k, fondre(v[k], x[k])]);
      // Le même ordre de champs que la réunion : sinon l'objet repartirait au serveur sans avoir changé.
      if (Object.keys(v).join('\u0000') !== Object.keys(x).join('\u0000')) Object.keys(v).forEach(k => { delete v[k]; });
      neuf.forEach(([k, y]) => { v[k] = y; });
      return v;
    };
    // D'une copie : ce que la réunion a mis de côté (`conflictArchive`) peut être l'objet d'avant lui-même.
    return fondre(avant, JSON.parse(JSON.stringify(apres)));
  }
  // Ce que la réunion a changé, champ par champ, dans les fiches et les pièces qu'on avait déjà : [{ liste, id, champs: { nom: { avant, apres } } }]. Les
  // réglages (la société, la paie) tiennent en un seul objet, sans `id`. Ce que les réunions mettent de côté s'ajoute : rien ne s'y reprend.
  function changesParLaFusion(avant, apres) {
    const out = [];
    const voir = (liste, id, v, x) => {
      if (!v || sameJson(v, x)) return;
      const champs = {};
      new Set([...Object.keys(v), ...Object.keys(x)]).forEach(k => { if (!sameJson(v[k], x[k])) champs[k] = JSON.parse(JSON.stringify({ avant: v[k], apres: x[k] })); });
      out.push({ liste, id, champs });
    };
    Object.keys(apres).filter(liste => liste !== 'conflictArchive').forEach(liste => {
      const v = avant[liste], x = apres[liste];
      if (plat(v) && plat(x)) voir(liste, '', v, x);
      if (!Array.isArray(v) || !Array.isArray(x)) return;
      const parId = new Map(v.filter(plat).map(e => [e.id, e]));
      x.filter(e => plat(e) && e.id).forEach(e => voir(liste, e.id, parId.get(e.id), e));
    });
    return out;
  }
  // Une saisie ouverte avant la réunion montre encore les valeurs d'avant, et les écrit toutes avec la sienne. Une valeur restée celle d'avant n'a pas été
  // choisie : elle reprend celle de la réunion ; une valeur tapée reste. Rend combien ont été reprises.
  function reprendreLaFusion(data, changes) {
    let n = 0;
    changes.forEach(({ liste, id, champs }) => {
      const x = id ? (data[liste] || []).find(y => y && y.id === id) : data[liste];
      if (!x) return;
      Object.keys(champs).forEach(k => {
        const c = champs[k];
        if (!sameJson(x[k], c.avant)) return;
        if (c.apres === undefined) delete x[k]; else x[k] = JSON.parse(JSON.stringify(c.apres));
        n++;
      });
    });
    return n;
  }

  // Enregistre la suppression d'une pièce, pour qu'elle ne revienne pas à la fusion suivante.
  function trackDeletion(data, kind, id, label) {
    if (!data || !id) return data;
    if (!Array.isArray(data.deleted)) data.deleted = [];
    if (!data.deleted.some(t => t.id === id)) data.deleted.push({ id, kind, label: label || '', at: new Date().toISOString() });
    if (data.deleted.length > 2000) data.deleted = data.deleted.slice(-2000);
    return data;
  }

  // ---------- TVA réelle et calendrier fiscal (3.1.0) ----------
  // Tout ce bloc relève du « À VÉRIFIER avec ton comptable » : ce sont des calculs arithmétiques
  // exacts sur tes données, pas une déclaration officielle. Les dates, la périodicité et le régime
  // applicable dépendent de ta situation.

  // Déclaration de TVA d'une période : collectée (ventes) moins déductible (achats), par taux.
  // `carryIn` est le crédit de TVA reporté du mois précédent, s'il y en a un.
  function vatReturn(data, company, period, carryIn) {
    const sales = salesJournal(data, company, period);
    const buys = purchaseJournal(data, company, period);
    const byRate = {};
    VAT_RATES.forEach(r => { byRate[r] = { collected: 0, deductible: 0 }; });
    sales.forEach(row => VAT_RATES.forEach(r => { byRate[r].collected = round3(byRate[r].collected + (row.vatByRate[r] ? row.vatByRate[r].vat : 0)); }));
    (data.purchases || []).filter(p => inPeriod(p.date, period && period.from, period && period.to)).forEach(p => {
      const t = purchaseTotals(p, company);
      const dejaDeduite = acomptesDeduits(data, p, company).byRate;
      // Un acompte à un autre taux que la facture se retranche aussi : l'union des deux listes.
      [...new Set([...Object.keys(t.vatByRate), ...Object.keys(dejaDeduite)])].forEach(rate => {
        if (!byRate[rate]) byRate[rate] = { collected: 0, deductible: 0 };
        byRate[rate].deductible = round3(byRate[rate].deductible + ((t.base.vatByRate[rate] || {}).deductible || 0) - (dejaDeduite[rate] || 0));
      });
    });
    const collected = round3(sales.reduce((s, r) => s + r.tva, 0));
    const deductible = round3(buys.reduce((s, r) => s + r.deductible, 0));
    const carry = round3(Math.max(0, Number(carryIn) || 0));
    const balance = round3(collected - deductible - carry);
    // (1.390.453) Ce que la TVA déductible doit à la douane, et l'avance d'impôt payée au même guichet (qui n'est pas de la TVA).
    const payeeALaDouane = round3(buys.reduce((s, r) => s + r.tvaDouane, 0)), avanceImpot = round3(buys.reduce((s, r) => s + r.avanceImpot, 0));
    // Timbres des factures de la période : ils ne sont pas de la TVA mais se déclarent aussi. À VÉRIFIER.
    const stamps = round3(sales.reduce((s, r) => s + r.timbre, 0));
    // (1.388.42, FISC-2) La FODEC facturée sur la période : collectée pour l'État, elle se déclare avec la TVA (À VÉRIFIER).
    const fodec = round3(sales.reduce((s, r) => s + (r.fodec || 0), 0));
    // Retenues subies (déductibles de ton impôt) et opérées (à reverser) : celles des RÈGLEMENTS du
    // mois, jamais celles des factures (10.14.0) — tant que rien n'est versé, rien n'est retenu. Un
    // avoir posé après un règlement régularise dans SON mois.
    const withheldBySale = retenuesDeLaPeriode(data, company, period, 'ventes').total;
    const withheldOnBuys = retenuesDeLaPeriode(data, company, period, 'achats').total;
    return {
      period, byRate, collected, deductible, payeeALaDouane, avanceImpot, carryIn: carry,
      toPay: balance > 0 ? balance : 0,
      carryOut: balance < 0 ? round3(-balance) : 0,     // crédit de TVA reportable sur la période suivante
      stamps, fodec, withheldBySale, withheldOnBuys,
      salesCount: sales.length, buysCount: buys.length,
      salesHT: round3(sales.reduce((s, r) => s + r.ht, 0)),
      buysHT: round3(buys.reduce((s, r) => s + r.ht, 0))
    };
  }

  // Enchaînement des déclarations sur plusieurs mois : le crédit d'un mois se reporte sur le suivant.
  // C'est la seule façon d'obtenir un chiffre juste — une déclaration isolée ignore le report.
  // Le crédit de TVA avec lequel une année COMMENCE (10.14.0). La chaîne repartait de zéro chaque
  // 1er janvier, sauf crédit « saisi à la main » : un crédit laissé en décembre était PERDU en
  // janvier — la déclaration réclamait la TVA entière pendant que le 4366 gardait le crédit pour
  // toujours (316,160 DT sur l'exemple, cinq ans de suite), et le Cabinet, qui lit le 4366, disait
  // l'inverse de l'app entreprise pour le même mois. Le crédit se reporte d'une année à l'autre
  // comme d'un mois à l'autre : calculé dès que SkanFact connaît l'année d'avant, saisi à la main
  // pour la première année qu'il connaît (le crédit d'avant SkanFact).
  function premiereAnneeTva(data) {
    return duLot(data, 'tva:premiere', () => {
      let min = '';
      const noter = d => { const y = String(d || '').slice(0, 4); if (/^\d{4}$/.test(y) && (!min || y < min)) min = y; };
      (data.documents || []).forEach(d => { if ((d.type === 'facture' || d.type === 'avoir') && d.status !== 'brouillon') noter(d.date); });
      (data.purchases || []).forEach(p => noter(p.date));
      return min;
    });
  }
  // (1.390.397) Le crédit de TVA que reporte la déclaration d'un mois DÉPOSÉE par le cabinet, parmi celles lues dans ses livres
  // (null : pas déposée, ou la case vide). Une pièce arrivée après le dépôt n'y est pas : le cabinet la reprend dans le mois
  // qu'il déclare ensuite, et les deux écrans le disent (un achat fera verser moins, une vente plus).
  function creditDuDepot(declarations, mois) { return (tvaDuDepot(declarations, mois) || { credit: null }).credit; }
  // (1.390.399) Et ce qu'elle fait payer, avec lui : la page disait « 19,000 à payer » et « 100,000 de crédit » du même mois, la
  // première somme de nos pièces, la seconde du dépôt. Chaque case que le cabinet a laissée vide reste celle de nos pièces.
  function tvaDuDepot(declarations, mois) {
    const d = (declarations || []).find(x => x && x.type === 'mensuelle' && String(x.periode) === String(mois) && x.deposee && x.deposee.le);
    const lu = k => { const v = ((d && d.cases) || {})[k], n = v === null || v === undefined || v === '' ? NaN : Number(String(v).replace(',', '.')); return Number.isFinite(n) ? round3(n) : null; };
    return d ? { credit: lu('creditAReporter'), net: lu('netAPayer'), timbres: lu('timbre'), retenues: lu('retenuesOperees'), fodec: lu('fodec'), total: lu('aDecaisser') } : null;
  }
  // `creditDepose(mois)` rend ce dépôt (ou son crédit seul), ou null. Le mois d'après part de son crédit, comme au Cabinet : ses
  // livres portent un crédit d'avant SkanFact que nos pièces n'ont pas.
  const depotLu = (creditDepose, mois) => { const v = typeof creditDepose === 'function' ? creditDepose(mois) : null; return typeof v === 'number' ? { credit: v } : v || null; };
  const creditLu = (creditDepose, mois) => { const v = (depotLu(creditDepose, mois) || {}).credit; return typeof v === 'number' && v >= 0 ? round3(v) : null; };
  // Ce qu'un mois de la chaîne fait verser, taxe par taxe, sans la part paie : la déclaration déposée, sinon nos pièces. UNE
  // fonction pour la page TVA, la prévision et la phrase « tu verses ».
  function aDeclarerDuMois(m) {
    const d = (m && m.depose) || {}, ou = (a, b) => round3(typeof a === 'number' ? a : b || 0), x = m || {};
    const parts = { tva: ou(d.net, x.toPay), timbres: ou(d.timbres, x.stamps), retenues: ou(d.retenues, x.withheldOnBuys), fodec: ou(d.fodec, x.fodec) };
    return { ...parts, total: ou(d.total, parts.tva + parts.timbres + parts.retenues + parts.fodec), credit: ou(d.credit, x.carryOut) };
  }
  function reportTvaDebut(data, company, year, creditDepose) {
    const y = String(year);
    const saisi = round3(Math.max(0, Number((data.vatCarryIn || {})[y]) || 0));
    const precedente = String(Number(y) - 1), depose = creditLu(creditDepose, `${precedente}-12`);
    if (depose !== null) return { montant: depose, source: 'depose', saisi, depuis: precedente };
    const premiere = premiereAnneeTva(data);
    if (!premiere || y <= premiere) return { montant: saisi, source: 'saisi', saisi };
    // Décembre pas encore déposé : son crédit part du dernier dépôt de l'année d'avant (pas plus loin : une seule année se lit).
    const montant = creditDepose ? vatChain(data, company, precedente, 12, mois => (mois.slice(0, 4) === precedente ? creditDepose(mois) : null))[11].carryOut
      : duLot(data, 'tva:report:' + y, () => vatChain(data, company, precedente, 12)[11].carryOut);
    return { montant, source: 'calcule', saisi, depuis: precedente };
  }

  // Dans un LOT (10.14.1, AN-01), la chaîne d'une année se calcule UNE fois, sur ses douze mois, et
  // chaque appel en reçoit une COPIE coupée au mois demandé : le mois M ne dépend que des mois
  // d'avant, donc la chaîne jusqu'à M est le début de la chaîne entière. Sans ça, l'écriture des
  // à-nouveaux rappelait la chaîne de chaque année passée, et `reportTvaDebut` celle de l'année
  // d'avant, encore et encore : une entreprise de dix ans attendait quatre secondes par écran.
  function vatChain(data, company, year, upToMonth, creditDepose) {
    const last = Math.min(12, Math.max(1, Number(upToMonth) || 12));
    // Les dépôts du cabinet font une autre chaîne, sous sa propre clé : les crédits lus de l'année, et de celle d'avant qui l'ouvre.
    const lus = creditDepose ? [Number(year) - 1, year].flatMap(a => Array.from({ length: 12 }, (_, i) => depotLu(creditDepose, `${a}-${pad2(i + 1)}`))) : [];
    const depots = lus.some(v => v !== null) ? creditDepose : undefined;
    if (lot && data && typeof data === 'object') {
      const pleine = duLot(data, `tva:chaine:${year}${depots ? `:${JSON.stringify(lus)}` : ''}`, () => vatChainCalcul(data, company, year, 12, depots));
      return JSON.parse(JSON.stringify(pleine.slice(0, last)));
    }
    return vatChainCalcul(data, company, year, last, depots);
  }
  function vatChainCalcul(data, company, year, last, creditDepose) {
    const out = [], debut = reportTvaDebut(data, company, year, creditDepose);
    let carry = debut.montant, duDepot = debut.source === 'depose';
    for (let m = 1; m <= last; m++) {
      const from = `${year}-${pad2(m)}-01`;
      const to = `${year}-${pad2(m)}-${pad2(new Date(Date.UTC(Number(year), m, 0)).getUTCDate())}`;
      const r = vatReturn(data, company, { from, to }, carry);
      r.month = `${year}-${pad2(m)}`;
      r.label = MONTHS_FR[m - 1];
      out.push(r);
      if (duDepot) r.creditDuDepot = true; // le crédit repris est celui d'une déclaration déposée : la page le dit
      const depose = creditLu(creditDepose, r.month), depot = depotLu(creditDepose, r.month);
      duDepot = depose !== null;
      if (depot) r.depose = depot; // à côté de `toPay` et de `carryOut`, qui restent la soustraction de nos pièces (`aDeclarerDuMois`)
      carry = duDepot ? depose : r.carryOut;
    }
    return out;
  }

  // (1.301.0) Les déclarations mensuelles du cabinet, mois par mois, face aux chiffres de l'entreprise. Un cabinet à qui l'on
  // confie les déclarations les dépose depuis ses livres (le serveur) : la Comptabilité de l'entreprise les lit, au lieu de
  // les lui faire pointer à la main. Pour chaque mois terminé de l'année qui a une activité ou une déclaration : sa date
  // limite (la règle « tva » du calendrier, au mois suivant), déposée (le, la référence) ou non, en retard ou non, et l'ÉCART
  // entre ce que le cabinet a déclaré et ce que les pièces disent aujourd'hui — une pièce du mois arrivée après le dépôt.
  // Une case que le cabinet n'a pas remplie ne fait pas d'écart (la règle inconnue ne fait rien). Le plus récent d'abord.
  function declarationsDuCabinet(data, company, annee, declarations, todayIso) {
    const t = todayIso || today();
    const y = Number(annee);
    const parPeriode = new Map((declarations || []).filter(d => d && d.type === 'mensuelle').map(d => [String(d.periode), d]));
    const lu = v => (v === null || v === undefined || v === '' ? null : Number(String(v).replace(',', '.')));
    const out = [];
    vatChain(data, company, String(y), 12).forEach((m, i) => {
      const periode = `${y}-${pad2(i + 1)}`;
      if (`${periode}-${pad2(daysInMonth(y, i + 1))}` >= t) return;   // un mois pas terminé ne se déclare pas encore
      const d = parPeriode.get(periode) || null;
      if (!d && !m.collected && !m.deductible) return;
      const limite = limiteDeLaDeclaration(data, periode);
      const deposee = d && d.deposee && d.deposee.le ? { le: String(d.deposee.le).slice(0, 10), reference: d.deposee.reference || '' } : null;
      const ecarts = [];
      if (deposee) {
        [['tvaCollectee', 'collectée', m.collected], ['tvaDeductible', 'déductible', m.deductible]].forEach(([cle, nom, maintenant]) => {
          // (1.390.394) Sans la part des mois déjà déposés, que le cabinet déclare à part dans celui-ci.
          const total = lu(d.cases && d.cases[cle]), declare = total === null ? null : round3(total - (lu(d.cases[cle + 'Retard']) || 0));
          if (declare === null || !Number.isFinite(declare)) return;
          const ecart = round3(maintenant - declare);
          if (Math.abs(ecart) > 0.0005) ecarts.push({ cle, nom, declare: round3(declare), maintenant: round3(maintenant), ecart });
        });
      }
      // (1.357.9, bout en bout 17) Ce que la déclaration déposée fait VERSER (TVA nette + timbres + retenues opérées, la case
      // « total à décaisser » du cabinet ; la part paie se paie depuis la Paie), et où en est ce versement : noté par
      // l'entreprise (`paiementTvaDe`), sinon pointé payé par le cabinet. Une case vide reste `null` : on ne réclame pas un
      // montant que personne n'a écrit.
      const aDec = d ? lu(d.cases && d.cases.aDecaisser) : null;
      const aDecaisser = aDec !== null && Number.isFinite(aDec) ? round3(aDec) : null;
      const verse = paiementTvaDe(data, periode);
      // De quoi ce total est fait, quand les cases du cabinet le refont au millime : « 95,000 de TVA + 1,000 de timbres » se lit
      // sous « TVA à reverser 95,000 » ; un total de 96 sans sa composition fait chercher le dinar qui manque. Sinon, rien.
      const parts = [['tva', lu(d && d.cases && d.cases.netAPayer)], ['timbres', lu(d && d.cases && d.cases.timbre)], ['retenues', lu(d && d.cases && d.cases.retenuesOperees)]]
        .filter(([, v]) => v !== null && Number.isFinite(v) && Math.abs(v) > 0.0005).map(([k, v]) => ({ quoi: k, montant: round3(v) }));
      const composition = aDecaisser !== null && parts.length && Math.abs(round3(parts.reduce((t, x) => t + x.montant, 0)) - aDecaisser) <= 0.0005 ? parts : null;
      const payeeCabinet = d && d.payee && d.payee.le ? String(d.payee.le).slice(0, 10) : null;
      out.push({
        periode, label: `${MONTHS_FR[i]} ${y}`, limite, deposee, preparee: !!d, retard: !deposee && limite < t, ecarts, collectee: m.collected, deductible: m.deductible,
        aDecaisser, composition, verse, payeeCabinet, resteAVerser: aDecaisser && deposee && !payeeCabinet ? Math.max(0, round3(aDecaisser - verse.montant)) : 0,
      });
    });
    return out.reverse();
  }

  // La date limite de la déclaration d'un mois (« AAAA-MM ») : le jour de la règle « tva », le mois suivant.
  function limiteDeLaDeclaration(data, periode) {
    const [y, m] = String(periode).split('-').map(Number), [ly, lm] = m === 12 ? [y + 1, 1] : [y, m + 1];
    const regle = fiscalDeadlines(data).find(r => r.id === 'tva') || { day: 28 };
    return `${ly}-${pad2(lm)}-${pad2(Math.min(Number(regle.day) || 28, daysInMonth(ly, lm)))}`;
  }
  // (1.390.459) Où en est le cabinet, mois par mois : l'onglet « Cabinet » de la Comptabilité. Du mois en cours au plus ancien des douze où
  // il s'est passé quelque chose. `lu` : { mois: { 'AAAA-MM': { validees, brouillard, valideeLe } } | null, declarations: { 'AAAA': [...] } | null,
  // debut: le premier jour du mandat }. Pas lu (`null`) : `livres` ou `tva` vaut `null`, et l'écran ne l'invente pas. Une déclaration dont la
  // date limite tombait avant ce mandat, et que ce cabinet n'a pas faite, n'est pas en retard chez lui (`avant`).
  function suiviDuCabinet(data, company, lu, todayIso) {
    const t = todayIso || today(), courant = t.slice(0, 7), M = lu && lu.mois, D = lu && lu.declarations;
    const reculer = n => { const k = Number(courant.slice(0, 4)) * 12 + Number(courant.slice(5, 7)) - 1 - n; return `${Math.floor(k / 12)}-${pad2(k % 12 + 1)}`; };
    const connus = [...datesDesPieces(data).map(d => String(d).slice(0, 7)), ...Object.keys(M || {})].filter(p => /^\d{4}-\d{2}$/.test(p) && p <= courant).sort(), premier = connus[0] || courant;
    const parPeriode = new Map(Object.keys(D || {}).flatMap(an => declarationsDuCabinet(data, company, an, D[an], t)).map(x => [x.periode, x])), parToi = fiscalDone(data);
    return Array.from({ length: 12 }, (_, n) => reculer(n)).filter(p => p >= premier).map(periode => {
      const e = M && M[periode], x = parPeriode.get(periode), limite = limiteDeLaDeclaration(data, periode), fini = periode < courant;
      const livres = !M ? null : !fini ? { etat: 'en-cours' } : !e || !(e.validees || e.brouillard) ? { etat: 'rien' }
        : e.brouillard ? { etat: 'a-valider', n: e.brouillard } : { etat: 'valides', le: e.valideeLe || '' };
      const tva = !D ? null : !fini ? { etat: 'a-venir', limite } : !x ? { etat: 'rien' }
        : x.deposee ? { etat: 'deposee', le: x.deposee.le, resteAVerser: x.resteAVerser, change: x.ecarts.length > 0, limite }
        : parToi.has(fiscalFilingId('tva', limite)) ? { etat: 'par-toi', limite }
        : lu.debut && limite < lu.debut && !x.preparee ? { etat: 'avant' }
        : x.retard ? { etat: 'retard', limite, preparee: x.preparee } : { etat: x.preparee ? 'prete' : 'a-preparer', limite };
      return { periode, label: `${MONTHS_FR[Number(periode.slice(5, 7)) - 1]}`, annee: periode.slice(0, 4), livres, tva };
    });
  }

  // (1.357.9, bout en bout 17) Le versement au Trésor de la TVA d'un mois, tel que l'entreprise l'a noté : les mouvements de
  // trésorerie qui portent ce mois (`tvaPeriode`, posé par « Noter le paiement… » de la Comptabilité). Plusieurs versements
  // s'additionnent (un reste payé plus tard) ; la date est celle du dernier. Rien noté : montant 0, aucun mouvement.
  // (1.358.0, bout en bout 18) Ce que le gérant a avancé de sa poche (`POCHE`), en dinars, et ce que l'entreprise lui a déjà
  // rendu (les mouvements « Remboursement de mes avances »). `reste` est ce qu'elle lui doit encore ; il ne descend jamais sous
  // zéro (un remboursement plus grand que les avances est un retrait, dit ailleurs).
  function avancesDuGerant(data, company) {
    const avances = [];
    achatsEtAvant(data).forEach(pu => (pu.payments || []).forEach(p => {
      if (!estPoche(p)) return;
      avances.push({ purchaseId: pu.id, paymentId: p.id, date: p.date || '', number: pu.number || '', supplierId: pu.supplierId || '',
        amount: round3((pu.kind === 'avoir' ? -1 : 1) * montantRegle(pu, p, company)) });
    }));
    const avance = round3(avances.reduce((t, x) => t + x.amount, 0));
    const remboursements = (data.movements || []).filter(m => m && m.kind === 'avances');
    const rembourse = round3(remboursements.reduce((t, m) => t + Math.abs(Number(m.amount) || 0), 0));
    return { avance, rembourse, reste: round3(Math.max(0, avance - rembourse)), avances, remboursements };
  }
  function paiementTvaDe(data, periode) {
    const mvts = (data.movements || []).filter(m => m && m.tvaPeriode === periode && Number(m.amount) > 0)
      .slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    return { montant: round3(mvts.reduce((s, m) => s + Math.abs(Number(m.amount) || 0), 0)), date: mvts.length ? mvts[mvts.length - 1].date : '', mouvements: mvts };
  }

  // Échéances fiscales récurrentes. Les dates et la périodicité dépendent du régime et de la forme
  // juridique : tout est paramétrable, rien n'est imposé. À VÉRIFIER avec le comptable.
  const DEFAULT_FISCAL_DEADLINES = [
    { id: 'tva', label: 'Déclaration mensuelle d\'employeur et de TVA', every: 'month', day: 28,
      note: 'Déclaration et paiement de la TVA du mois précédent, avec les retenues à la source opérées. Le jour limite dépend de ta forme juridique (personne physique ou morale).', active: true },
    { id: 'acompte', label: 'Acompte provisionnel', every: 'months', months: [6, 9, 12], day: 28,
      note: 'Trois acomptes sur l\'impôt de l\'année, calculés sur l\'impôt de l\'année précédente.', active: true },
    { id: 'tcl', label: 'Taxe sur les établissements (TCL)', every: 'month', day: 28,
      note: 'Déclarée avec la TVA du mois, au même jour limite, sur le chiffre d\'affaires local.', active: false },
    { id: 'employeur', label: 'Déclaration annuelle d\'employeur', every: 'year', month: 4, day: 30,
      note: 'Récapitulatif annuel des salaires versés et des retenues opérées.', active: true },
    { id: 'bilan', label: 'Déclaration annuelle de résultat', every: 'year', month: 3, day: 25,
      note: 'Dépôt du bilan et de la déclaration d\'impôt sur les sociétés ou sur le revenu.', active: true },
    { id: 'cnss', label: 'Déclaration CNSS trimestrielle', every: 'months', months: [1, 4, 7, 10], day: 15,
      note: 'Cotisations sociales du trimestre écoulé. Ne concerne que les entreprises avec des salariés.', active: false }
  ];

  // (1.390.105, revue du 30/11, UXE-14) La forme juridique décide du jour limite de la déclaration mensuelle : le 15 pour
  // une personne physique (en nom propre, patente), le 28 pour une société. À VÉRIFIER avec le comptable. La fiche la dit
  // (`company.formeJuridique`) ; sans elle, la raison sociale d'une société (SARL, SUARL, SA…) suffit ; sinon '' : on ne sait
  // pas, le jour reste celui d'avant (le 28) et la note demande la forme, avec les deux dates — le changer en silence pour
  // toutes les entreprises qui ne l'ont pas dite déplacerait leurs échéances sans un mot.
  function formeJuridique(company) {
    const f = String((company || {}).formeJuridique || '');
    if (f === 'physique' || f === 'morale') return f;
    const nom = String((company || {}).name || '');
    return /(^|[\s.,])(S\.?U?\.?A\.?R\.?L|S\.?A\.?S?|SCA)\.?($|[\s.,])/i.test(nom) || societeDePersonnes(nom) ? 'morale' : '';
  }
  // (1.390.396) Une société de personnes ou un GIE, dans sa raison sociale : le sigle avec ou sans ses points (« S.N.C. », « S. C. S »,
  // « GIE »), ou le nom entier. Avec ses points, elle passait pour une société soumise à l'impôt sur les sociétés. Une société
  // civile n'est pas tranchée : À VÉRIFIER (docs/a-decider.md).
  function societeDePersonnes(nom) {
    return /(^|[\s.,(-])(S(\.\s?)?N(\.\s?)?C|S(\.\s?)?C(\.\s?)?S|G(\.\s?)?I(\.\s?)?E)(\.?$|\.?[\s,;)-])/i.test(nom)
      || /en nom collectif|commandite simple|groupements? d.? ?interets? economiques?/.test(plier(nom));
  }
  // (1.390.392) Une société soumise à l'impôt sur les sociétés paie le timbre sur déclaration (code des droits d'enregistrement
  // et de timbre, art. 124) et doit l'écrire sur ses factures (art. 127) : « droit de timbre payé sur déclaration ». Une société
  // de personnes (SNC, commandite simple) ou un GIE n'est pas soumis à cet impôt : rien ne s'écrit sans le savoir, comme pour une
  // entreprise en nom propre ou sans forme dite.
  function timbreSurDeclaration(company) {
    return formeJuridique(company) === 'morale' && !societeDePersonnes(String((company || {}).name || ''));
  }
  // La mention d'une facture ou d'un avoir qui porte un timbre, jamais d'un devis, d'une proforma, d'un bon ou d'un ticket. Elle se
  // lit dans la fiche à chaque impression, celle d'une pièce déjà émise comprise : ni la pièce ni son empreinte n'en gardent rien.
  function mentionTimbre(doc, company, timbre) {
    if (!(timbre > 0) || !['facture', 'avoir'].includes(doc.type) || !timbreSurDeclaration(company) || doc.ticket) return null;
    return { autorisation: String(company.autorisationTimbre || '').trim().replace(/^n\s*[°ºo]\s*/i, '') };
  }
  function fiscalDeadlines(data) {
    const custom = (data && Array.isArray(data.fiscalDeadlines)) ? data.fiscalDeadlines : [];
    const byId = {};
    // Les échéances sociales ne concernent que les employeurs : elles s'allument d'elles-mêmes dès
    // qu'un salarié existe, et restent éteintes sinon (5.2.0). L'utilisateur peut toujours trancher.
    const hasStaff = !!(data && (data.employees || []).length);
    DEFAULT_FISCAL_DEADLINES.forEach(d => {
      // (issue 4, ENTREE-9) Sans salarié, la déclaration du mois ne parle pas d'employeur : celle de TVA (avec les retenues
      // opérées, que dit sa note). Le libellé suit les salariés ; le réglage de l'utilisateur ne porte que le jour et l'état.
      byId[d.id] = { ...d, active: (d.id === 'cnss' && hasStaff) ? true : d.active, ...(d.id === 'tva' && !hasStaff ? { label: 'Déclaration mensuelle de TVA' } : {}) };
    });
    const forme = formeJuridique(data && data.company);
    byId.tva.day = forme === 'physique' ? 15 : 28;
    byId.tva.forme = forme;
    byId.tva.note = forme === 'morale' ? 'Déclaration et paiement de la TVA du mois précédent, avec les retenues à la source opérées. Pour une société : le 28 du mois suivant, ou le 20 si elle déclare et paie en ligne (le jour se change dans le réglage des échéances). À VÉRIFIER\u2060 avec ton comptable.'
      : forme === 'physique' ? 'Déclaration et paiement de la TVA du mois précédent, avec les retenues à la source opérées. En nom propre (personne physique) : le 15 du mois suivant. À VÉRIFIER\u2060 avec ton comptable.'
      : 'Déclaration et paiement de la TVA du mois précédent, avec les retenues à la source opérées. Attention : le 15 en nom propre (personne physique), le 28 pour une société. Dis ta forme juridique dans Réglages → Entreprise, le calendrier suivra. À VÉRIFIER\u2060 avec ton comptable.';
    // (1.390.451, le premier importateur, 26/12/2026 : « Mars, c'est pas juin ») La déclaration annuelle, code de l'IRPP et de l'IS,
    // art. 60 : une société, le 25 mars (exercice arrêté au 31 décembre) ; juin n'est que la correction d'une déclaration provisoire,
    // quand un commissaire aux comptes certifie. En nom propre, le mois suit l'activité : SkanFact retient le premier (avril), dit
    // les autres, et le réglage change le mois. Forme non dite : mars, la date la plus proche — en avance, jamais en retard.
    if (forme === 'physique') byId.bilan.month = 4;
    byId.bilan.note = forme === 'morale' ? 'Dépôt du bilan et de la déclaration d\'impôt sur les sociétés : le 25 mars au plus tard, pour un exercice arrêté au 31 décembre. Avec un commissaire aux comptes, la déclaration de mars est provisoire et se corrige jusqu\'au 25 juin. À VÉRIFIER\u2060 avec ton comptable.'
      : forme === 'physique' ? 'Dépôt de la déclaration d\'impôt sur le revenu. En nom propre, le mois dépend de ton activité : le 25 avril pour un commerçant, le 25 mai pour des services, une industrie, une profession libérale ou plusieurs activités, le 25 juillet pour un artisan. Le mois se change dans le réglage des échéances. À VÉRIFIER\u2060 avec ton comptable.'
      : 'Dépôt du bilan et de la déclaration d\'impôt. Attention : le 25 mars pour une société ; en nom propre (personne physique), entre avril et juillet selon l\'activité. Dis ta forme juridique dans Réglages → Entreprise, le calendrier suivra. À VÉRIFIER\u2060 avec ton comptable.';
    // Les acomptes (art. 51, IV) : le 25 en nom propre, le 28 pour une société.
    if (forme === 'physique') byId.acompte.day = 25;
    custom.forEach(d => { if (d && d.id) byId[d.id] = { ...(byId[d.id] || {}), ...d }; });
    // La TCL part sur la même déclaration du mois : son jour est celui de la TVA, sauf si la personne lui a donné le sien.
    if (!custom.some(d => d && d.id === 'tcl' && Number(d.day) > 0)) byId.tcl.day = byId.tva.day;
    return Object.values(byId);
  }

  // Prochaine occurrence d'une échéance, à partir d'aujourd'hui.
  function nextDeadline(rule, todayIso) {
    const t = todayIso || today();
    const y0 = Number(t.slice(0, 4)), m0 = Number(t.slice(5, 7));
    const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
    const make = (y, m) => `${y}-${pad2(m)}-${pad2(Math.min(Number(rule.day) || 28, lastDay(y, m)))}`;
    const candidates = [];
    for (let k = 0; k <= 13; k++) {
      const m = ((m0 - 1 + k) % 12) + 1;
      const y = y0 + Math.floor((m0 - 1 + k) / 12);
      if (rule.every === 'month') candidates.push(make(y, m));
      else if (rule.every === 'months' && (rule.months || []).includes(m)) candidates.push(make(y, m));
      else if (rule.every === 'year' && m === (Number(rule.month) || 1)) candidates.push(make(y, m));
    }
    return candidates.filter(d => d >= t).sort()[0] || '';
  }

  // (Skander, 23/12/2026) « À VÉRIFIER » reste dans nos textes, l'écran de l'entreprise la retire et le dit une fois au bas de la page
  // (ecrans/entreprise/montrer-comptable.js). `MENTION_VERIFIER` porte un signe invisible après elle : une phrase écrite par une
  // personne ne lui ressemble jamais. La règle, sur le texte d'un nœud : la parenthèse, le membre ou la phrase qui porte la mention
  // s'en va avec elle ; `suite` dit quoi faire du texte qui suit quand la mention était seule dans son mot (<em>À VÉRIFIER</em>).
  const MENTION_VERIFIER = 'À VÉRIFIER\u2060';
  function sansMention(t) {
    const M = MENTION_VERIFIER;
    let s = String(t), suite = '';
    if (!s.includes(M)) return { texte: s, suite };
    s = s.replace(/\s*\(([^()]*)\)/g, (tout, d) => {
      const i = d.indexOf(M); if (i < 0) return tout;
      const m = /^(.*\S)\s*[,;·—]\s*$/s.exec(d.slice(0, i)) || /^(.*\S)\s*[;·—][^;·—]*$/s.exec(d.slice(0, i));
      return m && m[1].trim() ? ` (${m[1].trim()})` : '';
    });
    while (s.includes(M)) {
      const i = s.indexOf(M), av = s.slice(0, i), ap = s.slice(i);
      const deb = Math.max(...[...av.matchAll(/[.!?»](?=\s)/g)].map(x => x.index + 1), 0), tete = av.slice(deb);
      const point = /[.!?](?=\s|$)/.exec(ap.replace(/\bart\. /g, 'art· ')), reste = point ? ap.slice(point.index + 1) : '';
      // « …, À VÉRIFIER », « … — À VÉRIFIER » : la phrase tient sans elle ; « … ; la liste des fériés : À VÉRIFIER » : sans ce membre.
      const garde = /^(.*\S)\s*[,—·]\s*$/s.exec(tete) || /^(.*\S)\s*[;·](?![^(]*\))[^;·]*$/s.exec(tete);
      if (garde) { s = av.slice(0, deb) + garde[1] + (point ? '.' : '') + reste; continue; }
      if (!tete.trim() && /^[^:.]*:\s*$/.test(ap)) { s = av; suite = 'majuscule'; break; }
      if (!tete.trim() && !point) suite = 'phrase';
      s = av.slice(0, deb) + reste;
    }
    return { texte: s.replace(/[ \u00a0]{2,}/g, ' '), suite };
  }
  // Le texte qui suit une mention retirée : une nouvelle phrase, ou la fin de celle qui la portait, qui part avec elle.
  function apresMention(t, suite) {
    const maj = x => x.replace(/^(\s*)(\p{Ll})/u, (_, a, b) => a + b.toUpperCase());
    if (suite === 'majuscule') return maj(t.replace(/^\s+/, ' '));
    const d = /^\s*[:—–-]\s+/.exec(t);
    if (d) return maj(' ' + t.slice(d[0].length));
    const f = /[.!?;](?=\s|$)/.exec(t);
    return f ? t.slice(f.index + 1) : '';
  }

  // (Revue du 23/12/2026, UE13) L'acompte provisionnel se calcule sur l'impôt de l'année d'avant, et « À faire » le réclamait à
  // une entreprise née le mois même. Tant que rien ici ne date d'avant l'année (pièce, argent, bulletin, matériel, facture
  // d'avant SkanFact) et qu'aucun bilan repris ne porte un passé (réserves ou résultats reportés, comptes 11 et 12), il reste
  // au calendrier sans être réclamé. Qui a réglé ses échéances a tranché. Rien n'écrit « pas d'acompte » : À VÉRIFIER avec
  // le comptable.
  function acompteReclame(data, date) {
    const an = Number(String(date || '').slice(0, 4)), veille = `${an - 1}-12-31`;
    const avant = (l, champ) => (l || []).some(x => x && x[champ || 'date'] && String(x[champ || 'date']) <= veille);
    return (data.fiscalDeadlines || []).some(x => x && x.id === 'acompte') || avant(data.documents) || avant(data.purchases) || avant(data.movements)
      || avant(data.accounts, 'openingDate') || avant(data.ventesAvant) || avant(data.achatsAvant) || avant(data.assets) || (data.payslips || []).some(b => b && Number(b.year) < an)
      || (data.ecrituresOD || []).some(o => o && ((o.date && String(o.date) <= veille) || (!o.pretAvant && (o.lignes || []).some(x => /^1[12]/.test(String((x && x.compte) || ''))))));
  }

  // Les échéances fiscales qui arrivent, pour le panneau « À faire » et la page Comptabilité.
  // Une échéance déjà déposée ne doit plus crier. La clé est `ruleId + date` : c'est une OCCURRENCE
  // qu'on pointe, pas une règle — la TVA d'octobre se dépose, celle de novembre reste due.
  const fiscalFilingId = (ruleId, dateIso) => `${ruleId}@${dateIso}`;
  // (1.390.491, constat 37) Une occurrence se reconnaît à son MOIS, pas à son jour : le jour limite passé du 28 au 15, tout ce qui était noté déposé redevenait
  // « à faire », et « en retard ». Aucune règle ne tombe deux fois dans le même mois.
  const cleDuDepot = id => String(id || '').replace(/(@\d{4}-\d{2})-\d{2}$/, '$1');
  function fiscalDone(data) { const s = new Set((data.fiscalFilings || []).map(f => cleDuDepot(f.id))); return { has: id => s.has(cleDuDepot(id)) }; }

  // 10.12.0 — la CNSS et la déclaration annuelle d'employeur avaient DEUX pense-bêtes : l'occurrence
  // du calendrier fiscal (`cnss@2026-10-15`) et la déclaration de la Paie (`cnss-2026-T3`). Pointer
  // l'un laissait l'autre crier, « À faire » nommait la même déclaration deux fois, et le calendrier
  // acceptait « déposée » sur un trimestre pas encore terminé. Une occurrence du calendrier DÉSIGNE
  // la déclaration sociale qu'elle rappelle ; c'est celle de la Paie qui fait foi (une seule source).
  // L'échéance d'un trimestre tombe le mois qui le suit : janvier rappelle le 4e trimestre de l'année
  // d'avant. Celle de l'employeur rappelle l'année d'avant.
  function echeanceSociale(ruleId, dateIso) {
    const y = Number(String(dateIso || '').slice(0, 4)), m = Number(String(dateIso || '').slice(5, 7));
    if (!y || !m) return null;
    if (ruleId === 'cnss') {
      const q = m <= 3 ? 4 : Math.floor((m - 1) / 3);
      const yy = m <= 3 ? y - 1 : y;
      return { id: `cnss-${yy}-T${q}`, fin: addDays(`${yy}-${pad2(q * 3)}-01`, daysInMonth(yy, q * 3) - 1) };
    }
    if (ruleId === 'employeur') return { id: `employeur-${y - 1}`, fin: `${y - 1}-12-31` };
    return null;
  }
  // Les déclarations sociales pointées depuis le calendrier AVANT la 10.12.0 vivent dans
  // `fiscalFilings` : elles comptent encore, par leur équivalent.
  function socialesDeposees(data) {
    const s = new Set((data.socialFilings || []).map(f => f.id));
    (data.fiscalFilings || []).forEach(f => {
      const [r, d] = String(f.id).split('@');
      const soc = echeanceSociale(r, d);
      if (soc) s.add(soc.id);
    });
    return s;
  }

  // Le nom d'une déclaration dit ce qu'elle déclare : le mois, le trimestre, l'année (et l'année quand ce n'est pas celle en cours). Un seul nom
  // pour la Comptabilité, la Trésorerie et « À faire » (1.390.470). `x` : { regle, periode : '2026-12', '2026-T4', '2026' ou '', limite, label }.
  function nomDeLaDeclaration(x, todayIso) {
    const ici = String(todayIso || today()).slice(0, 4), an = Number(x.limite.slice(0, 4)), t = /^(\d{4})-T([1-4])$/.exec(x.periode || '');
    const mois = p => deLibelle(`${MONTHS_FR[Number(p.slice(5, 7)) - 1]}${p.slice(0, 4) === ici ? '' : ` ${p.slice(0, 4)}`}`), avant = addDays(`${x.limite.slice(0, 7)}-01`, -1).slice(0, 7);
    return { tva: () => `Déclaration ${mois(x.periode || avant)}`, dm: () => `Impôt et taxes sur les salaires ${mois(x.periode || avant)}`,
      cnss: () => (t ? `CNSS du ${t[2] === '1' ? '1er' : `${t[2]}e`} trimestre${t[1] === ici ? '' : ` ${t[1]}`}` : 'CNSS du trimestre'), employeur: () => `Déclaration d'employeur ${x.periode || an - 1}`,
      acompte: () => `Acompte sur l'impôt ${an}`, bilan: () => `Déclaration annuelle ${an - 1}`, tcl: () => `Taxe sur les établissements ${mois(avant)}` }[x.regle]?.() || x.label || 'Déclaration';
  }

  // (1.390.284, essai A de nov. 2028 à janv. 2029) `ailleurs(regle, date)` : une occurrence déposée hors de ce dossier (par le
  // cabinet qui tient les déclarations). L'accueil de la gérante réannonçait quatre fois une déclaration déposée et payée.
  // (1.390.470, constat 159) `toutes` : chaque échéance de la période. Sinon la prochaine de chaque règle : c'est un rappel, pas un calendrier.
  function upcomingFiscal(data, todayIso, withinDays, ailleurs, toutes) {
    const t = todayIso || today();
    const within = Number(withinDays) || 30;
    const done = fiscalDone(data);
    const sociales = socialesDeposees(data);
    const fait = (r, date) => {
      const soc = echeanceSociale(r.id, date);
      return done.has(fiscalFilingId(r.id, date)) || !!(soc && sociales.has(soc.id)) || !!(typeof ailleurs === 'function' && ailleurs(r.id, date));
    };
    return fiscalDeadlines(data).filter(r => r.active !== false).flatMap(r => {
      const out = [];
      // Déjà déposée : on saute à l'occurrence suivante plutôt que de faire disparaître la règle —
      // sinon pointer la TVA d'octobre effacerait aussi celle de novembre.
      for (let date = nextDeadline(r, t), garde = 0; date && garde <= 24 && daysBetween(t, date) <= within && (toutes || !out.length); date = nextDeadline(r, addDays(date, 1)), garde++) {
        if (fait(r, date)) continue;
        const soc = echeanceSociale(r.id, date);
        out.push({ id: r.id, label: r.label, nom: nomDeLaDeclaration({ regle: r.id, periode: soc ? soc.id.replace(/^\w+-/, '') : '', limite: date, label: r.label }, t), note: r.note || '', date, days: daysBetween(t, date),
          filingId: fiscalFilingId(r.id, date), socialId: soc ? soc.id : '', fin: soc ? soc.fin : '', enCours: !!(soc && t <= soc.fin) });
      }
      return out;
    }).sort((a, b) => a.date.localeCompare(b.date));
  }

  // (1.390.82, revue indépendante CALCV-2) La déclaration de TVA ÉCHUE et pas marquée déposée, quand elle porte quelque chose
  // à payer. `upcomingFiscal` ne regarde que devant : la TVA d'octobre, échue le 28/11, disparaissait du calendrier, de la
  // Trésorerie et de « À faire » le 29 — chez toute gérante qui a oublié de déclarer, sans un mot. Un mois sans rien à payer
  // n'est pas crié (une déclaration à zéro a pu être déposée sans être pointée : ce serait du bruit) ; un mois qui porte un
  // montant, si. Les trois derniers mois : plus loin, c'est le comptable qui le dira. Le montant est celui de la ligne
  // « À déclarer » (la TVA de la chaîne, les timbres, les retenues opérées, la part paie).
  // La part paie d'une déclaration mensuelle (IRPP, CSS, TFP, FOPROLOS des bulletins du mois), lue en UN endroit du socle.
  function partPaieDuMois(data, y, m) {
    try { return round3((declarationMensuelleSalaires(data, y, m) || {}).total || 0); } catch (_) { return 0; }
  }
  // (1.390.103, revue du 30/11, UXE-6) La déclaration d'un mois en une phrase : ce qu'on VERSE (la TVA de la chaîne, les
  // timbres, les retenues opérées, la part paie — la même somme que « À déclarer » et que `tvaEchue`) et pour quand (la
  // règle du calendrier, réglable). `date` vaut '' quand la règle est éteinte : on ne promet pas de date.
  function versementDuMois(data, company, y, mois, creditDepose) {
    const v = vatChain(data, company, y, mois, creditDepose)[mois - 1] || {};
    const r = fiscalDeadlines(data).find(x => x.id === 'tva' && x.active !== false);
    const suivant = mois === 12 ? `${y + 1}-01-01` : `${y}-${pad2(mois + 1)}-01`;
    const paie = socialesDeposees(data).has(`dm-${y}-${pad2(mois)}`) ? 0 : partPaieDuMois(data, y, mois);
    const { tva, timbres, retenues, fodec, total } = aDeclarerDuMois(v);
    return { tva, timbres, retenues, fodec, paie: round3(paie), total: round3(total + paie), date: r ? nextDeadline(r, suivant) : '' };
  }
  // (1.390.103, revue du 30/11, UXE-9) Les salaires établis et pas encore payés : le net que versent les bulletins (la même
  // règle que la prévision de trésorerie). L'Accueil disait « Tu dois 0,000 DT · rien à payer » à côté de 1 911 DT de paie.
  // (1.390.108) Renommée : « salairesAPayer » est la fonction de la paie (les bulletins d'un mois, avec leur RIB) ; la
  // redéclarer ici l'écrasait dans le même fichier assemblé, et « Payer les salaires » ne recevait plus de liste.
  // (1.390.233, essai B du 10/07/2028) Et les mois qu'ils portent, du plus ancien au plus récent : l'Accueil annonçait
  // « 3 379,646 de salaires établis à payer » — quatre bulletins de décembre 2026 jamais payés — sans dire lesquels, et
  // la gérante, sur la Paie de juin 2028, n'y voyait rien à payer.
  function salairesDus(data) {
    let n = 0, total = 0;
    const parMois = new Map();
    (data.payslips || []).forEach(sl => {
      if (sl.paidDate) return; // déjà payé : plus rien à devoir
      const net = round3(((sl.computed || {}).net) || 0);
      if (net <= 0.0005) return;
      n++; total = round3(total + net);
      const y = Number(sl.year), m = Number(sl.month);
      if (!(y > 1900 && m >= 1 && m <= 12)) return;
      const ym = `${y}-${pad2(m)}`, o = parMois.get(ym) || { ym, year: y, month: m, n: 0, total: 0 };
      o.n++; o.total = round3(o.total + net); parMois.set(ym, o);
    });
    return { n, total, mois: [...parMois.values()].sort((a, b) => a.ym.localeCompare(b.ym)) };
  }
  // `salairesPrevus(année, mois)` (la prévision seule) : les retenues estimées des salariés dont le bulletin manque encore.
  // `tout` (elle encore) : les mois à zéro aussi.
  function tvaEchue(data, company, todayIso, salairesPrevus, creditDepose, tout) {
    const t = todayIso || today();
    const r = fiscalDeadlines(data).find(x => x.id === 'tva' && x.active !== false);
    if (!r) return [];
    const deposees = fiscalDone(data), sociales = socialesDeposees(data);
    const out = [];
    let d = nextDeadline(r, addDays(t, -95)), garde = 0;
    while (d && d < t && garde++ < 6) {
      if (!deposees.has(fiscalFilingId('tva', d))) {
        const y = Number(d.slice(0, 4)), mm = Number(d.slice(5, 7)) - 1, yy = mm === 0 ? y - 1 : y, mois = mm === 0 ? 12 : mm;
        const v = vatChain(data, company, yy, mois, creditDepose)[mois - 1] || {};
        let sal = 0;
        if (!sociales.has(`dm-${yy}-${pad2(mois)}`)) sal = round3(partPaieDuMois(data, yy, mois) + (salairesPrevus ? salairesPrevus(yy, mois) : 0));
        const aDeclarer = round3(aDeclarerDuMois(v).total + sal);
        if (tout || aDeclarer > 0.0005) out.push({ id: 'tva', label: r.label, note: r.note || '', date: d, days: daysBetween(t, d), filingId: fiscalFilingId('tva', d),
          socialId: '', fin: '', enCours: false, retard: true, amount: aDeclarer, salaires: sal, mois: `${yy}-${pad2(mois)}`, moisLabel: `${MONTHS_FR[mois - 1]} ${yy}` });
      }
      d = nextDeadline(r, addDays(d, 1));
    }
    return out;
  }

  // (1.390.86, revue indépendante CALCA-3) La déclaration de TVA du mois d'une date, quand son échéance est déjà passée : un
  // achat daté d'un mois déjà échu change une TVA qui a pu être déclarée, et rien ne le disait. Un mois clôturé a sa propre
  // porte (il refuse) ; ici, il ne s'agit que de prévenir. Rien d'échu (ou pas de règle de TVA) : null.
  function tvaEchueDuMois(data, dateIso, todayIso) {
    const t = todayIso || today();
    if (!dateIso || isClosedDate(data, dateIso)) return null;
    const r = fiscalDeadlines(data).find(x => x.id === 'tva' && x.active !== false);
    if (!r) return null;
    const y = Number(dateIso.slice(0, 4)), m = Number(dateIso.slice(5, 7));
    const debutSuivant = m === 12 ? `${y + 1}-01-01` : `${y}-${pad2(m + 1)}-01`;
    const echeance = nextDeadline(r, debutSuivant);
    if (!echeance || echeance >= t) return null;
    return { mois: `${y}-${pad2(m)}`, moisLabel: `${MONTHS_FR[m - 1]} ${y}`, echeance, deposee: fiscalDone(data).has(fiscalFilingId('tva', echeance)) };
  }

  // ---------- « Le mois » de la Comptabilité (1.390.460 ; docs/comptabilite.md) ----------
  // Où en est chaque mois d'une année, et ce qu'il fait verser : UNE lecture pour la bande des douze mois, les étapes et la phrase du haut.
  // Le montant est celui de `versementDuMois`, les retards ceux de `tvaEchue` : « À faire », le calendrier et cette page disent la même chose.
  // `opts` : { today, creditDepose (voir vatChain), cabinet : ses lignes par mois (`declarationsDuCabinet`, une Map) quand c'est lui qui dépose, debut : le
  // jour de son mandat }. États : 'avenir', 'en-cours', 'rien' (avant la première pièce), 'clos', 'declare', 'retard', 'a-declarer', 'a-cloturer'
  // (plus rien à dire de sa déclaration : passée depuis longtemps, ou sans montant ; il reste à clôturer). `verser` : ce que « À faire » en compte
  // encore ; `total` : ce que la déclaration fait payer en tout, la part paie comprise même déposée ou payée depuis la Paie ; `paieDue` : ce que
  // cette part demande encore de payer.
  function premierMoisConnu(data) {
    const l = [...datesDesPieces(data).map(d => String(d).slice(0, 7)), ...(data.payslips || []).map(b => `${b.year}-${pad2(Number(b.month))}`)].filter(p => /^\d{4}-\d{2}$/.test(p)).sort();
    return l[0] || '';
  }
  function moisDeLAnnee(data, company, year, opts) {
    const o = opts || {}, t = o.today || today(), y = Number(year), courant = t.slice(0, 7), ferme = closedUntil(data), premier = premierMoisConnu(data);
    const r = fiscalDeadlines(data).find(x => x.id === 'tva' && x.active !== false), faites = fiscalDone(data), notes = new Map((data.socialFilings || []).map(f => [f.id, f]));
    const enRetard = new Set(r && !o.cabinet ? tvaEchue(data, company, t, null, o.creditDepose).map(x => x.mois) : []);
    return vatChain(data, company, String(y), 12, o.creditDepose).map((m, i) => {
      const periode = `${y}-${pad2(i + 1)}`, fin = `${periode}-${pad2(daysInMonth(y, i + 1))}`, limite = r ? limiteDeLaDeclaration(data, periode) : '';
      const cab = (o.cabinet && o.cabinet.get(periode)) || null, deposeeLe = cab && cab.deposee ? cab.deposee.le : '';
      const deposee = !!deposeeLe || (!!limite && faites.has(fiscalFilingId('tva', limite)));
      const note = notes.get(`dm-${periode}`), part = partPaieDuMois(data, y, i + 1), enPaie = note ? 0 : part, verser = round3(aDeclarerDuMois(m).total + enPaie), notee = !note ? 0 : note.paidDate ? round3(Number(note.amount) || 0) : part;
      // Chez le cabinet : en retard s'il l'est, sauf d'un mois dont le jour limite tombait avant son mandat (la règle de `suiviDuCabinet`), ou
      // que l'entreprise a noté déposé elle-même (1.390.462).
      const tard = o.cabinet ? !!(cab && cab.retard && !deposee && !(o.debut && limite < o.debut)) : enRetard.has(periode);
      // Une déclaration due passe avant la clôture : clôturé sans être déclaré, un mois reste à déclarer, comme dans « À faire ». Au forfait
      // sans rien à verser, il n'y en a pas.
      const clos = !!ferme && fin <= ferme, rien = !premier || periode < premier, due = !!limite && (assujettiTVA(company) || verser > 0.0005);
      const etat = periode > courant ? 'avenir' : periode === courant ? 'en-cours' : tard ? 'retard' : deposee ? (clos ? 'clos' : 'declare')
        : !rien && due && limite >= t ? 'a-declarer' : clos ? 'clos' : rien ? 'rien' : 'a-cloturer';
      return { periode, label: `${MONTHS_FR[i]} ${y}`, etat, clos, due, deposee, deposeeLe, parCabinet: !!o.cabinet, limite, verser, total: round3(verser + notee), paie: enPaie, paieDue: note && note.paidDate ? 0 : part, credit: m.toPay ? 0 : m.carryOut, du: `${periode}-01`, au: fin };
    });
  }
  // Le mois qu'on ouvre d'abord : le dernier mois fini tant qu'il n'est pas clôturé ; clôturé, ou rien avant lui, le mois en cours.
  function moisAOuvrir(data, todayIso) {
    const t = todayIso || today(), courant = t.slice(0, 7), avant = addMonths(`${courant}-01`, -1, 1).slice(0, 7), premier = premierMoisConnu(data);
    return premier && avant >= premier && !isClosedDate(data, `${avant}-01`) ? avant : courant;
  }
  // Les numéros de facture et d'avoir qui manquent entre le premier et le dernier d'un mois, série par série. Un numéro pris par une pièce
  // d'un autre mois, ou par la facture d'un ticket, ne manque pas ; une série qui ne se suit pas (des numéros par date) n'est pas jugée.
  function numerosManquants(data, from, to) {
    const lire = d => { const m = /^(.*?)(\d+)$/.exec(String(d.number || '').trim()); return m ? { serie: m[1], n: Number(m[2]), large: m[2].length } : null; };
    const pris = new Map(), mois = new Map(), out = [];
    (data.documents || []).filter(d => d.status !== 'brouillon' && !estTicket(d)).concat(facturesDeTickets(data)).forEach(d => {
      const x = lire(d);
      if (!x) return;
      if (!pris.has(x.serie)) pris.set(x.serie, new Set());
      pris.get(x.serie).add(x.n);
      if ((d.type === 'facture' || d.type === 'avoir') && inPeriod(d.date, from, to)) { const s = mois.get(x.serie) || { du: x.n, au: x.n, large: x.large }; mois.set(x.serie, { du: Math.min(s.du, x.n), au: Math.max(s.au, x.n), large: s.large }); }
    });
    mois.forEach((s, serie) => {
      const la = [...pris.get(serie)].filter(n => n >= s.du && n <= s.au).length, total = s.au - s.du + 1;
      if (total - la > la) return;
      for (let n = s.du; n <= s.au; n++) if (!pris.get(serie).has(n)) out.push(`${serie}${String(n).padStart(s.large, '0')}`);
    });
    return out;
  }
  // La retenue opérée sur les fournisseurs, taux par taux, avec ce sur quoi elle porte (toutes taxes, hors timbre, au prorata de ce qui est
  // réglé, comme sur l'attestation). Leur somme est celle de la chaîne de TVA.
  function retenuesOpereesParTaux(data, company, period) {
    const achats = new Map(achatsEtAvant(data).map(p => [p.id, p])), out = new Map();
    supplierPayments(data, company, period).concat(regularisationsRetenueAchats(data, company, period)).filter(r => Math.abs(r.rs || 0) > 0.0005).forEach(r => {
      const p = achats.get(r.purchaseId) || {}, b = purchaseTotals(p, company).base, taux = Number(p.withholdingRate) || 0, l = out.get(taux) || { taux, base: 0, montant: 0 };
      out.set(taux, { taux, base: round3(l.base + (b.withholding ? (b.totalTTC - b.fees - b.aLaDouane) * r.rs / b.withholding : 0)), montant: round3(l.montant + r.rs) });
    });
    return [...out.values()].sort((a, b) => a.taux - b.taux);
  }
  // La déclaration d'un mois, à recopier : les rubriques et leurs lignes dans l'ordre du formulaire officiel (celui que suit le Cabinet,
  // `formulaireMensuel`), chacune avec sa base et son taux quand le formulaire les demande. `opts` : comme `leMois` ; `paie.lignes` : la
  // part paie (irpp, css, tfp, foprolos), lue par le Personnel. `total` : la somme de ce que les rubriques font payer, au millime.
  function declarationARecopier(data, company, periode, opts) {
    const o = opts || {}, y = Number(periode.slice(0, 4)), m = Number(periode.slice(5, 7)), per = { from: `${periode}-01`, to: `${periode}-${pad2(daysInMonth(y, m))}` };
    const V = salesJournal(data, company, per), S = vatSummary(V), A = purchaseJournal(data, company, per), chaine = vatChain(data, company, String(y), m, o.creditDepose)[m - 1], d = aDeclarerDuMois(chaine);
    const paie = cle => ((o.paie || {}).lignes || []).filter(l => l.cle === cle && Math.abs(l.montant) > 0.0005), sal = (cle, ref, libelle) => paie(cle).map(l => ({ cle, ref, libelle, base: l.base, taux: l.bareme ? null : l.taux, montant: l.montant }));
    const rubriques = [
      { cle: 'rs', titre: 'Retenue à la source', lignes: [...sal('irpp', 'ligne 1', 'Salaires : l\'impôt retenu'), ...sal('css', 'ligne 3', 'Salaires : la contribution de solidarité'),
        ...retenuesOpereesParTaux(data, company, per).map(r => ({ cle: `rs-${r.taux}`, ref: 'lignes 4 à 31', libelle: 'Retenu à tes fournisseurs', base: r.base, taux: r.taux, montant: r.montant }))] },
      { cle: 'tfp', titre: 'Taxe de formation professionnelle (TFP)', lignes: sal('tfp', '', 'Sur les salaires du mois') },
      { cle: 'foprolos', titre: 'FOPROLOS', lignes: sal('foprolos', '', 'Sur les salaires du mois') },
      { cle: 'tva', titre: 'TVA', lignes: !assujettiTVA(company) && !chaine.collected && !chaine.deductible ? [] : [
        ...VAT_RATES.filter(r => S.byRate[r].base || S.byRate[r].vat).map(r => ({ cle: `tva-${r}`, ref: 'I', libelle: r ? `Tes ventes à ${r} %` : 'Tes ventes sans TVA', base: round3(S.byRate[r].base + S.byRate[r].fodec), taux: r, montant: S.byRate[r].vat, detail: true })),
        { cle: 'collectee', ref: 'I', libelle: 'TVA de tes ventes', montant: chaine.collected, detail: true },
        { cle: 'deductible', ref: 'II', libelle: 'TVA à déduire sur tes achats', base: round3(A.filter(x => x.deductible).reduce((t, x) => t + x.ht, 0)), montant: chaine.deductible, moins: true, detail: true },
        ...(chaine.carryIn ? [{ cle: 'repris', ref: '', libelle: 'Crédit du mois d\'avant', montant: chaine.carryIn, moins: true, detail: true }] : []),
        d.credit && !d.tva ? { cle: 'credit', ref: '', libelle: 'Crédit à reporter sur le mois suivant', montant: d.credit, detail: true, solde: true } : { cle: 'tva', ref: '', libelle: 'TVA à payer', montant: d.tva, solde: true }] },
      { cle: 'fodec', titre: 'FODEC', lignes: Math.abs(d.fodec) > 0.0005 ? [{ cle: 'fodec', ref: '', libelle: 'Sur ce que tu fabriques', montant: d.fodec }] : [] },
      { cle: 'timbre', titre: 'Droit de timbre', lignes: Math.abs(d.timbres) > 0.0005 ? [{ cle: 'timbre', ref: '', libelle: 'Sur tes factures', n: V.filter(x => x.type !== 'avoir' && x.timbre > 0.0005).length, montant: d.timbres }] : [] },
    ].filter(r => r.lignes.length).map(r => ({ ...r, lignes: r.lignes.map(l => ({ base: null, taux: null, ...l })) }));
    return { periode, rubriques, total: round3(rubriques.reduce((t, r) => t + r.lignes.reduce((a, l) => a + (l.detail ? 0 : l.montant), 0), 0)) };
  }
  // Tout ce que la page dit d'un mois. `opts` : comme `moisDeLAnnee`, et { paie : { irpp, taxes, bulletins } (la part paie, lue par le Personnel),
  // reserves, sansPiecesJointes }. Rien n'est arrondi deux fois : la somme des lignes « À verser » est le total, au millime.
  function leMois(data, company, periode, opts) {
    const o = opts || {}, y = Number(periode.slice(0, 4)), m = Number(periode.slice(5, 7)), mois = moisDeLAnnee(data, company, y, o)[m - 1], per = { from: mois.du, to: mois.au };
    const V = salesJournal(data, company, per), A = purchaseJournal(data, company, per), chaine = vatChain(data, company, String(y), m, o.creditDepose)[m - 1], d = aDeclarerDuMois(chaine);
    const brouillons = (data.documents || []).filter(x => x.type === 'facture' && x.status === 'brouillon' && inPeriod(x.date, per.from, per.to)).length;
    const sansPiece = o.sansPiecesJointes ? 0 : (data.purchases || []).filter(p => inPeriod(p.date, per.from, per.to) && sansJustificatif(p)).length;
    const soc = (data.socialFilings || []).find(f => f.id === `dm-${periode}` && f.paidDate), socPaye = soc ? round3(Number(soc.amount) || 0) : 0, total = mois.total, aPayer = round3(mois.verser - mois.paie + mois.paieDue);
    const paie = o.paie || {}, irpp = round3(paie.irpp || 0), taxes = round3(paie.taxes || 0), detaillee = Math.abs(irpp + taxes - (soc ? socPaye : mois.paieDue)) <= 0.0005, factures = V.filter(x => x.type !== 'avoir');
    // La part de la paie déjà payée reste dans la déclaration : ses deux lignes, ou une seule quand le montant noté n'est pas celui des bulletins.
    const lignes = [
      { cle: 'tva', montant: d.tva, collectee: chaine.collected, deductible: chaine.deductible, repris: chaine.carryIn, credit: d.credit },
      { cle: 'timbres', montant: d.timbres, n: factures.filter(x => x.timbre > 0.0005).length }, { cle: 'fodec', montant: d.fodec },
      { cle: 'retenues', montant: d.retenues }, ...(detaillee ? [{ cle: 'irpp', montant: irpp, n: paie.bulletins || 0 }, { cle: 'taxes', montant: taxes, n: paie.bulletins || 0 }] : [soc ? { cle: 'payee', montant: socPaye, le: soc.paidDate } : { cle: 'paie', montant: mois.paieDue }])]
      .filter(x => Math.abs(x.montant) > 0.0005 || (x.cle === 'tva' && (x.collectee || x.deductible || x.repris)));
    const res = simpleResult(data, company, per, o.today || today()), verse = paiementTvaDe(data, periode);
    const cab = (o.cabinet && o.cabinet.get(periode)) || null, chezLui = (cab && cab.payeeCabinet) || '', tickets = V.filter(x => x.typeLabel === 'Ticket').length, annulees = V.filter(x => x.type !== 'avoir' && x.status === 'annulée').length;
    const attest = attestationsARecevoir(data, company, per);
    return {
      // Ce que la déclaration fait payer en tout, ce qui l'est déjà (la TVA et ses voisines par un mouvement, la part paie par la Paie), et ce
      // qu'il en reste. `aNoter` : payé d'après le cabinet, et pas encore dans la Trésorerie.
      total, paye: round3(verse.montant + socPaye), aNoter: chezLui ? Math.max(0, round3(aPayer - verse.montant)) : 0, payeLe: [verse.date, soc ? soc.paidDate : '', chezLui].filter(Boolean).sort().pop() || '', reste: chezLui ? 0 : Math.max(0, round3(aPayer - verse.montant)),
      // `juste` : les lignes font le total. Un dépôt du cabinet peut n'écrire que son total : l'écran ne montre alors que lui.
      ...mois, lignes, juste: Math.abs(round3(lignes.reduce((s, x) => s + x.montant, 0)) - total) <= 0.0005,
      ventes: { n: factures.length - tickets - annulees, tickets, avoirs: V.length - factures.length, ht: round3(V.reduce((s, x) => s + x.ht, 0)), brouillons, suivies: factures.length - tickets, manquants: numerosManquants(data, per.from, per.to) },
      achats: { n: A.length, ht: round3(A.reduce((s, x) => s + x.ht, 0)), sansPiece },
      // Ce qui est entré et sorti, hors taxes : vendu moins dépensé fait le résultat simple, celui des Marges, au millime.
      vendu: res.produits, depense: round3(res.produits - res.resultat), dontPaie: res.payroll, resultat: res.resultat,
      controles: closureChecks(data, company, per.from, per.to, o), attestations: { n: attest.length, montant: round3(attest.reduce((s, x) => s + x.amount, 0)) },
    };
  }

  // Résultat simple de la période : ce que tu as facturé moins ce que tu as dépensé, hors taxes.
  // Ce n'est PAS le résultat comptable : il manque les amortissements, les stocks, les salaires et
  // les provisions. À VÉRIFIER avec le comptable — c'est un ordre de grandeur, pas un bilan.
  // (1.390.388) L'amortissement s'arrête à AUJOURD'HUI, jour par jour, comme tout le reste du résultat : l'année en cours en
  // retirait déjà les huit mois à venir (18 940,138 en haut des Marges, 19 873,471 au cumul du mois, plus bas).
  // (1.390.470) Un achat en devise se convertit montant par montant, et ses parts ne refont pas toujours son total : l'écriture met le millime
  // qui manque sur sa plus grosse ligne (`entrySet`). Ce que ce millime ajoute au coût, quand cette ligne est une charge ou de la marchandise.
  function millimeDeConversion(t) {
    const b = t.base, lignes = [];
    if (b.avance) return 0;
    Object.keys(b.byDestination).forEach(k => lignes.push([b.byDestination[k], k !== 'immobilisation']));
    lignes.push([b.fees, true], [b.avanceImpot, false], [b.deductibleVAT, false]);
    Object.keys(b.nonDeductibleParDestination).forEach(k => lignes.push([b.nonDeductibleParDestination[k], k !== 'immobilisation']));
    const cible = lignes.reduce((m, x) => (Math.abs(x[0]) > Math.abs(m[0]) ? x : m));
    return cible[1] ? round3(b.netToPay + b.withholding - lignes.reduce((s, x) => s + x[0], 0)) : 0;
  }

  function simpleResult(data, company, period, todayIso) {
    const sales = salesJournal(data, company, period);
    const buys = purchaseJournal(data, company, period);
    const produits = round3(sales.reduce((s, r) => s + r.ht, 0));
    // Une ligne partie au stock ou en immobilisation n'est pas une charge de la période.
    let charges = 0, stock = 0, immo = 0, conversion = 0, unites = 0;
    const cogs = costOfGoodsSold(data, period);
    // Ce que chaque destination COÛTE, TVA non déductible comprise (10.14.0) : une dépense de
    // réception à TVA non récupérable coûte son TTC, et l'écriture le passe ainsi au 606.
    (data.purchases || []).filter(p => inPeriod(p.date, period && period.from, period && period.to)).forEach(p => {
      const t = purchaseTotals(p, company);
      charges = round3(charges + t.base.cout.charge + t.base.fees);
      conversion = round3(conversion + millimeDeConversion(t));
      unites += t.lines.reduce((s, l) => s + (l.destination === 'stock' ? Math.abs(Number(l.qty) || 0) : 0), 0);
      stock = round3(stock + t.base.cout.stock);
      immo = round3(immo + t.base.cout.immobilisation);
    });
    // De la marchandise achetée pour le stock sans article SUIVI n'entre dans aucun stock : aucune
    // sortie ne la valorisera jamais. Elle ne peut être qu'une charge — c'est ce que fait l'écriture
    // (607, sans inventaire). Sans cette ligne, le résultat simplifié l'oubliait (10.14.0).
    // (1.390.86, revue indépendante CALCA-1) Une ligne saisie depuis une RÉCEPTION (`recue`) d'un article suivi : la
    // marchandise est entrée en stock par la réception, pas par la facture. Elle n'est pas « sans article suivi » : la
    // compter là la passait en charge, et le résultat d'un mois de réassort annonçait une perte au lieu d'un bénéfice.
    // (1.390.401) Tout se lit en cumul, à la fin et à la veille de la période (voir `costOfGoodsSold`) : un mois passé ne bouge
    // plus quand sa facture ou ses frais arrivent. Les frais d'approche passés dans le coût des articles se retranchent à part :
    // ils comptaient en « Marchandises sans article suivi : −600,000 ».
    const auStock = k => stockEnValeur(data, (period && period.to) || '9999-12-31')[k] - (period && period.from ? stockEnValeur(data, addDays(period.from, -1))[k] : 0);
    // (1.390.470) Le coût d'une pièce s'arrête au millime : dix pièces à 38,10334 entrent pour 381,030, pas 381,033. Ce reste se lisait
    // « Marchandises sans article suivi » ; il a sa ligne, avec le millime de conversion. Plus grand qu'un arrondi, il est autre chose.
    const nonEntrees = round3(stock - auStock('facturees')), unArrondi = Math.abs(nonEntrees) <= 0.0005 * (unites + Math.abs(auStock('unites'))) + 0.0005;
    const horsSuivi = unArrondi ? 0 : nonEntrees, arrondis = round3(nonEntrees - horsSuivi + conversion);
    const fraisAuStock = round3(auStock('frais'));
    // Ce qui passe au résultat SANS être un achat, une vente ni un bulletin : des frais bancaires
    // payés par un mouvement, une assurance passée en OD, la valeur d'un bien cédé et le prix de sa
    // cession. Le résultat simplifié se présente comme le « résultat avant impôt » : il ne peut pas
    // ignorer ce que les écritures comptent (10.14.0 — sur l'exemple, 144 DT de frais par an).
    const autres = round3(journalEntries(data, company, period, { sections: ['tresorerie', 'od', 'amortissements'] })
      .filter(e => e.source !== 'amortissement' && compteDeGestion(e.account))
      .reduce((s2, e) => s2 + e.debit - e.credit, 0)
      // (1.390.394) Et les écarts de règlement : le millime qu'on n'aura pas est une perte, celui qu'on garde un gain.
      + paymentsJournal(data, company, period, true).reduce((s2, r) => s2 + (r.ecart ? r.amount : 0), 0));
    // L'achat d'une immobilisation n'est pas une charge, mais son AMORTISSEMENT en est une : sans lui,
    // le résultat de l'année d'un gros investissement serait artificiellement bon (3.5.0).
    const t = todayIso || today();
    const depreciation = depreciationFor(data, period && period.to > t ? { ...period, to: t } : period);
    // La paie n'est pas un achat : elle a sa propre page, mais c'est bien une charge de la période,
    // et la plus lourde de toutes dès qu'il y a un salarié (5.0.0). On compte le COÛT EMPLOYEUR.
    const payroll = payrollCost(data, period);
    // L'écart de change d'un avoir ou d'un acompte à un autre taux que sa pièce (10.14.0) : les
    // écritures le comptent, le résultat simplifié aussi.
    const change = ecartsDeChange(data, company, period);
    const resultat = round3(produits - charges + fraisAuStock - horsSuivi - arrondis - cogs - depreciation - payroll - autres + change);
    return {
      produits, charges, stock, immo, cogs, horsSuivi, arrondis, fraisAuStock, depreciation, payroll, autres, change, resultat,
      marge: produits > 0 ? Math.round(resultat / produits * 100) : null,
      salesCount: sales.length, buysCount: buys.length
    };
  }

  // ---------- clôture de période (6.0.0) ----------
  // Ce que le comptable a reçu ne doit plus bouger. Sans ça, une pièce saisie en mars après que mars
  // a été déclaré change la TVA de mars en silence, et personne ne le sait avant un contrôle.
  // `data.closedUntil` = dernier jour clôturé ('' si rien). `data.closureLog` garde chaque clôture
  // et chaque réouverture : une réouverture n'est pas interdite, elle est **tracée**.
  const CLOSURE_ACTIONS = { cloture: 'Clôture', reouverture: 'Réouverture' };

  function closedUntil(data) { return (data && typeof data.closedUntil === 'string') ? data.closedUntil : ''; }

  // La question que tout le reste pose : cette date est-elle dans une période close ?
  // Une date vide ne l'est jamais : un brouillon sans date ne se refuse pas, il se date.
  function isClosedDate(data, iso) {
    const c = closedUntil(data);
    return !!(c && iso && String(iso).slice(0, 10) <= c);
  }

  // Le mois clôturé qui contient cette date, pour l'écrire dans le message d'erreur.
  function closedPeriodLabel(data, iso) {
    if (!isClosedDate(data, iso)) return '';
    return monthLabel(String(iso).slice(0, 10));
  }

  // Les dates des pièces qui entrent dans une clôture, triées. UNE liste pour les deux lecteurs :
  // le premier mois proposé à la clôture, et la phrase qui dit pourquoi il n'y en a pas.
  function datesDesPieces(data) {
    return [
      ...(data.documents || []).map(d => d.date),
      ...(data.purchases || []).map(p => p.date),
      ...(data.movements || []).map(m => m.date),
      ...(data.ecrituresOD || []).map(o => o.date)
    ].filter(Boolean).sort();
  }

  // Les mois qu'on peut clôturer aujourd'hui : ceux qui suivent le dernier clôturé et qui sont
  // terminés. On ne propose jamais de clôturer un mois en cours — il lui reste des pièces à recevoir.
  function closableMonths(data, todayIso) {
    const t = todayIso || today();
    const curMonth = t.slice(0, 7);
    const c = closedUntil(data);
    let first;
    if (c) {
      first = addDays(c, 1).slice(0, 7);
    } else {
      // Rien n'a jamais été clôturé : on part du mois de la plus ancienne pièce datée.
      const dates = datesDesPieces(data);
      if (!dates.length) return [];
      first = dates[0].slice(0, 7);
    }
    const out = [];
    let m = first;
    // 120 mois : dix ans de retard suffisent, et la boucle ne peut pas s'emballer.
    while (m < curMonth && out.length < 120) {
      const [y, mm] = m.split('-').map(Number);
      out.push({ month: m, label: monthLabel(m + '-01'), from: `${m}-01`, to: `${m}-${pad2(daysInMonth(y, mm))}` });
      m = addMonths(m + '-01', 1, 1).slice(0, 7);
    }
    return out;
  }

  // (1.390.481) Les mois clôturés, le plus récent d'abord, chacun avec la date qui reste close une fois qu'il est rouvert (rien, s'il
  // est le premier). La fenêtre demandait une date « exclue » : qui écrivait 01/12 pour rouvrir décembre laissait le 1er fermé.
  function closedMonths(data) {
    const c = closedUntil(data);
    if (!c) return [];
    const dernier = c.slice(0, 7);
    const dates = datesDesPieces(data).concat((Array.isArray(data.closureLog) ? data.closureLog : []).filter(e => e && e.action === 'cloture').map(e => e.until)).filter(Boolean).sort();
    const premier = dates.length && dates[0].slice(0, 7) < dernier ? dates[0].slice(0, 7) : dernier;
    const out = [];
    // 120 mois au plus : dix ans, et la boucle ne peut pas s'emballer.
    for (let m = dernier; m >= premier && out.length < 120; m = addMonths(m + '-01', -1, 1).slice(0, 7)) {
      out.push({ month: m, label: monthLabel(m + '-01'), until: m === premier ? '' : addDays(m + '-01', -1) });
    }
    return out;
  }

  // Pourquoi il n'y a RIEN à clôturer, quand `closableMonths` rend une liste vide. Trois cas, et le
  // plus trompeur est celui de l'entreprise qui vient de commencer : elle a des pièces, toutes dans
  // le mois en cours. Lui répondre « aucune pièce datée » (le défaut d'avant la 10.12.0) la faisait
  // douter de ce qu'elle venait de saisir. `des` est le jour où le premier mois deviendra clôturable.
  function rienACloturer(data, todayIso) {
    const cur = (todayIso || today()).slice(0, 7);
    const lendemain = mois => addMonths(mois + '-01', 1, 1);
    if (closedUntil(data)) return { cas: 'a-jour', mois: monthLabel(cur + '-01'), des: lendemain(cur) };
    const dates = datesDesPieces(data);
    if (!dates.length) return { cas: 'aucune' };
    // Sans clôture, une liste vide veut dire que la plus ancienne pièce est dans le mois en cours
    // — ou après : un devis daté du mois prochain ne rend clôturable aucun mois avant la fin du sien.
    const premier = dates[0].slice(0, 7) > cur ? dates[0].slice(0, 7) : cur;
    return { cas: 'pas-termine', n: dates.length, mois: monthLabel(premier + '-01'), enCours: premier === cur, des: lendemain(premier) };
  }

  // Ce qu'il vaut mieux régler AVANT de clôturer. On n'interdit rien : on montre, et l'utilisateur
  // décide. Un cabinet préfère un mois clôturé avec deux justificatifs manquants signalés qu'un mois
  // jamais clôturé parce que l'app faisait la difficile.
  // `opts.reserves` : ce que l'offre ferme (10.7.0). Un contrôle qui réclame un geste que l'offre
  // interdit est un reproche adressé à quelqu'un à qui on n'a rien offert (7.20.0).
  function closureChecks(data, company, from, to, opts) {
    const out = [];
    const reserves = (opts && opts.reserves) || [];
    const inRange = d => d && d >= from && d <= to;
    // `extra` : ce dont le bouton de la ligne a besoin pour ouvrir EXACTEMENT l'ensemble qu'elle nomme
    // (7.15.0) — la période, pour les achats sans justificatif.
    const add = (id, level, label, detail, count, extra) => { if (count) out.push({ id, level, label, detail, count, ...(extra || {}) }); };

    const drafts = (data.documents || []).filter(d => d.type === 'facture' && d.status === 'brouillon' && inRange(d.date));
    add('brouillons', 'danger', `${plFr(drafts.length, 'facture')} en brouillon dans la période`,
      'Un brouillon n\'a pas de numéro et n\'entre dans aucun journal. Émets-le ou change sa date avant de clôturer, sinon il restera invisible pour ton comptable.', drafts.length);

    // (plateforme, lot achats) Sans pièces jointes en ligne, « n achats sans justificatif » ne se règle pas : le contrôle se tait.
    const noProof = opts && opts.sansPiecesJointes ? [] : (data.purchases || []).filter(p => inRange(p.date) && sansJustificatif(p));
    const tvaNoProof = noProof.length ? tvaSansPiece(data, company, { from, to }) : null;
    add('justificatifs', 'warn', `${plFr(noProof.length, 'achat')} sans justificatif`,
      tvaNoProof && tvaNoProof.nb ? `${money(tvaNoProof.tva, company.currency || 'DT')} de TVA y sont comptés comme déductibles : vérifie que tu as une facture à ton nom pour chacun (À VÉRIFIER\u2060 avec ton comptable), et joins-la, il la demandera.`
        : 'Joins la pièce de chacun : ton comptable la demandera.', noProof.length, { du: from, au: to });

    // (1.357.6) Une CAISSE se compte, elle ne se pointe pas contre un relevé (`seCompte`) : ses mouvements n'attendent rien.
    const caisses = new Set((data.accounts || []).filter(seCompte).map(a => a.id));
    const unticked = cashMovements(data, company).filter(m => inRange(m.date) && !m.reconciled && !caisses.has(m.accountId));
    add('pointage', 'warn', `${plFr(unticked.length, 'mouvement')} non pointé${sAccord(unticked.length)}`,
      'Pointer les mouvements contre le relevé bancaire, c\'est ce qui prouve que la trésorerie est juste.', unticked.length);

    // (1.390.391) L'argent d'une ouverture de caisse, encore sans contrepartie : clôturé, il ne se précise plus sans rouvrir le mois.
    const aDire = fondsADire(data).filter(m => inRange(m.date));
    add('fonds-caisse', 'warn', `${plFr(aDire.length, 'ouverture')} de caisse à préciser`,
      'Un tiroir s\'est ouvert avec plus ou moins d\'argent que prévu, et personne n\'a dit d\'où il vient ou où il est allé. Après la clôture, il faudra rouvrir la période pour le dire.', aDire.length);

    // Bulletins manquants : un salarié actif sans bulletin sur un mois travaillé.
    // 10.14.1 — TOUS les mois de la période. La boucle s'arrêtait à 24 : « Clôturer jusqu'à… » propose
    // jusqu'à dix ans d'un coup, et annonçait « 24 bulletins de paie à établir » pour quatre-vingts
    // manquants — la seule information qu'on lit avant de verrouiller des années. Le nombre de mois se
    // compte d'avance (règle 5.2.3 : jamais une boucle qui avance une date « jusqu'à » une autre sans
    // borne), et la borne est celle d'un siècle, pas d'une période qu'on peut vraiment choisir.
    const months = [];
    const [ya, ma] = from.slice(0, 7).split('-').map(Number), [yb, mb] = to.slice(0, 7).split('-').map(Number);
    const nbMois = Math.min(1200, Math.max(0, (yb - ya) * 12 + (mb - ma) + 1));
    for (let i = 0, m = from.slice(0, 7); i < nbMois; i++, m = addMonths(m + '-01', 1, 1).slice(0, 7)) months.push(m);
    let slipsMissing = 0, premierManque = '';
    months.forEach(mm => {
      const n = missingPayslips(data, Number(mm.slice(0, 4)), Number(mm.slice(5, 7)), { reclamer: true }).length;
      if (n && !premierManque) premierManque = mm;
      slipsMissing += n;
    });
    add('bulletins', 'danger', `${plFr(slipsMissing, 'bulletin')} de paie à établir`,
      'Un salarié payé sans bulletin, c\'est une charge qui manque au résultat et une déclaration sociale fausse.', slipsMissing);
    // Le premier mois qui manque : « Voir les bulletins » y mène. Sur une période de plusieurs années,
    // arriver sur le mois en cours laissait chercher, année par année, où commençait l'oubli.
    if (premierManque) out[out.length - 1].mois = premierManque;

    const negative = stockList(data).filter(s => s.qty < 0);
    add('stock', 'warn', `${plFr(negative.length, 'article')} en stock négatif`,
      'Un stock négatif est une pièce d\'achat manquante, pas une erreur de comptage.', negative.length);

    const gaps = serialGaps(data);
    add('series', 'warn', `${plFr(gaps.length, 'écart')} entre quantités et numéros de série`,
      'Les deux comptes devraient dire la même chose.', gaps.length);

    // 10.14.1 — une ligne d'achat « immobilisation » sans fiche dans la période. Le bien est au bilan
    // (compte 22) depuis l'achat, son amortissement n'est compté nulle part ; et sa fiche se crée à
    // sa date de mise en service — une date qu'une clôture ferme. Clôturer sans le dire, c'était
    // découvrir en décembre qu'on ne peut plus créer la fiche de l'imprimante de mars sans rouvrir.
    // Quand l'offre ferme le module, c'est le comptable qui établit le plan depuis le paquet (9.7.0) :
    // rien à réclamer ici.
    if (!reserves.includes('immos')) {
      const sansFiche = immosEnAttente(data, to).filter(w => inRange(w.date));
      add('immobilisations', 'warn', `${plFr(sansFiche.length, 'achat')} à immobiliser dans la période`,
        'Sans fiche, le bien est au bilan mais son amortissement n\'est compté nulle part. Et la fiche se crée à la date de mise en service : une fois la période clôturée, elle ne pourra plus l\'être sans rouvrir.', sansFiche.length);
    }

    return out;
  }

  // Clôturer. Renvoie { ok } ou { error } — on ne clôture pas dans le futur, ni en arrière (ça, c'est
  // rouvrir, et ça porte un autre nom pour que ce soit un geste conscient).
  function closePeriod(data, iso, opts) {
    opts = opts || {};
    const t = opts.todayIso || today();
    const day = String(iso || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: 'Date de clôture invalide.' };
    if (day > t) return { error: 'On ne clôture pas une période qui n\'est pas terminée.' };
    const c = closedUntil(data);
    if (c && day <= c) return { error: `Déjà clôturé jusqu'au ${fmtDate(c)}. Pour revenir en arrière, il faut rouvrir.` };
    data.closedUntil = day;
    if (!Array.isArray(data.closureLog)) data.closureLog = [];
    data.closureLog.push({ id: uid(), action: 'cloture', until: day, previous: c || '', at: opts.at || null, by: opts.by || '', reason: opts.reason || '' });
    return { ok: true, until: day };
  }

  // Rouvrir jusqu'à une date antérieure (ou tout rouvrir avec ''). Toujours tracé, toujours motivé :
  // c'est cette ligne que le comptable lira le jour où un chiffre a bougé après son envoi.
  function reopenPeriod(data, iso, opts) {
    opts = opts || {};
    const c = closedUntil(data);
    if (!c) return { error: 'Aucune période n\'est clôturée.' };
    const day = iso ? String(iso).slice(0, 10) : '';
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: 'Date de réouverture invalide.' };
    if (day && day >= c) return { error: 'La réouverture doit porter sur une date antérieure à la clôture actuelle.' };
    if (!opts.reason) return { error: 'Une réouverture demande un motif : c\'est lui qui explique au comptable pourquoi un chiffre a changé.' };
    data.closedUntil = day;
    if (!Array.isArray(data.closureLog)) data.closureLog = [];
    data.closureLog.push({ id: uid(), action: 'reouverture', until: day, previous: c, at: opts.at || null, by: opts.by || '', reason: opts.reason });
    return { ok: true, until: day };
  }

  function closureLog(data) {
    return (Array.isArray(data.closureLog) ? data.closureLog : []).slice().reverse();
  }

  // Les colonnes des journaux, définies une seule fois : le CSV exporté à la main et celui du paquet
  // doivent dire exactement la même chose, sinon deux exports du même mois ne se ressemblent pas.
  function salesCsvColumns() {
    return [
      { key: 'date', label: 'Date', type: 'date' }, { key: 'number', label: 'Numéro' }, { key: 'typeLabel', label: 'Type' },
      { key: 'client', label: 'Client' }, { key: 'subject', label: 'Objet' }, { key: 'ht', label: 'Total HT', type: 'money' },
      ...VAT_RATES.map(r => ({ label: `Base ${r}%`, type: 'money', get: x => x.vatByRate[r].base })),
      ...VAT_RATES.map(r => ({ label: `TVA ${r}%`, type: 'money', get: x => x.vatByRate[r].vat })),
      { key: 'tva', label: 'Total TVA', type: 'money' }, { key: 'timbre', label: 'Timbre', type: 'money' },
      // (1.388.42, FISC-2) La FODEC a sa colonne : sans elle, HT + TVA + timbre ne refaisaient pas le TTC d'une facture qui la porte.
      { key: 'fodec', label: 'FODEC', type: 'money' }, { key: 'ttc', label: 'TTC', type: 'money' },
      { key: 'rs', label: 'Retenue source', type: 'money' }, { key: 'net', label: 'Net à payer', type: 'money' },
      { key: 'statusLabel', label: 'Statut' }, { key: 'paid', label: 'Payé', type: 'money' }, { key: 'remaining', label: 'Reste', type: 'money' }
    ];
  }
  // `rows` : les pièces du journal. L'avance d'impôt payée à la douane n'a sa colonne que si l'une d'elles en porte une (1.390.453).
  function buyCsvColumns(rows) {
    return [
      // « Pièce » est la référence des écritures (10.14.1, LET-01) : le numéro du fournisseur, ou
      // « SN-AAAAMMJJ » pour un ticket qui n'en a pas — le nom de son dossier dans le paquet.
      { key: 'date', label: 'Date', type: 'date' }, { key: 'number', label: 'N° fournisseur' }, { key: 'piece', label: 'Pièce' }, { key: 'supplier', label: 'Fournisseur' },
      { key: 'kind', label: 'Nature' }, { key: 'category', label: 'Catégorie' }, { key: 'subject', label: 'Objet' },
      { key: 'ht', label: 'HT', type: 'money' }, { key: 'tva', label: 'TVA', type: 'money' }, { key: 'deductible', label: 'TVA déductible', type: 'money' },
      { key: 'fees', label: 'Timbre et frais', type: 'money' }, ...((rows || []).some(r => r.avanceImpot) ? [{ key: 'avanceImpot', label: 'Avance d\'impôt', type: 'money' }] : []), { key: 'ttc', label: 'TTC', type: 'money' },
      // La retenue que la pièce PORTE : elle s'opère au règlement (10.14.0), et c'est le journal des
      // règlements qui dit quand.
      { key: 'rs', label: 'Retenue à la source', type: 'money' }, { key: 'net', label: 'Net à payer', type: 'money' }, { key: 'status', label: 'Statut' }
    ];
  }
  function payCsvColumns() {
    return [
      { key: 'date', label: 'Date', type: 'date' }, { key: 'number', label: 'Facture' }, { key: 'client', label: 'Client' },
      { key: 'amount', label: 'Montant', type: 'money' },
      // La retenue que le client a gardée sur CET encaissement (10.14.0) : c'est elle que la
      // déclaration du mois porte comme retenue subie.
      { key: 'rs', label: 'Retenue subie', type: 'money' },
      { key: 'method', label: 'Mode' }, { key: 'reference', label: 'Référence' }, { key: 'note', label: 'Note' }
    ];
  }
  function supplierPayCsvColumns() {
    return [
      { key: 'date', label: 'Date', type: 'date' }, { key: 'number', label: 'Pièce fournisseur' }, { key: 'piece', label: 'Pièce' }, { key: 'supplier', label: 'Fournisseur' },
      { key: 'amount', label: 'Montant', type: 'money' },
      // La retenue que CE règlement a opérée (10.14.0) : c'est elle que la déclaration du mois reverse.
      { key: 'rs', label: 'Retenue opérée', type: 'money' },
      { key: 'method', label: 'Mode' }, { key: 'reference', label: 'Référence' }, { key: 'note', label: 'Note' }
    ];
  }

  // Le mois, borné aux vrais jours du calendrier.
  function packPeriod(year, month) {
    const y = Number(year), m = Number(month);
    const mm = String(m).padStart(2, '0');
    return { month: `${y}-${mm}`, from: `${y}-${mm}-01`, to: `${y}-${mm}-${pad2(daysInMonth(y, m))}`, label: monthLabel(`${y}-${mm}-01`) };
  }

  // ---------- les justificatifs (10.14.1, S-04) ----------
  //
  // Skander : « quand je cherche une pièce jointe je la trouve pas, et il faut qu'on voie quand une
  // ligne a un justificatif — c'est ce qui part au comptable, et c'est grâce à ça qu'on prouve tout ».
  // Un fichier joint vit sur SA pièce : un document, un achat, un mouvement libre. Une ligne DÉDUITE
  // — un encaissement, un règlement, une écriture — montre ceux de la pièce d'où elle vient : on ne
  // joint pas deux fois la même facture, et le 📎 d'un règlement est celui de l'achat qu'il paie.
  // La règle qui fait un achat « sans justificatif » : UNE fonction pour le contrôle de clôture qui
  // les compte et pour le filtre de la liste qui les montre (6.8.1 : un compteur et la liste qu'il
  // annonce se calculent avec la même fonction).
  // (plateforme 1.173.0) Un achat dont le cabinet a joint la pièce dans son classeur (Skander, 29/10/2026 : « oui, tout ») est
  // justifié aussi chez le client : `justifCabinet`, posé à la lecture (non énumérable : il ne s'écrit jamais dans le dossier).
  function sansJustificatif(p) { return !(p && p.avant) && !((p && p.attachments) || []).length && !(p && p.justifCabinet); }
  // (1.390.396, Skander le 23/12/2026) La part de la TVA déductible d'une période qui vient d'achats sans pièce jointe : elle est
  // comptée, et la page le dit, avec combien d'achats. À VÉRIFIER : la loi demande une facture au nom de l'entreprise, qu'un
  // ticket n'est pas.
  // Un avoir du mois rattaché à l'un d'eux en retire sa part ; et cette part ne dépasse jamais la TVA déductible du mois. `ids` :
  // les achats comptés, ceux que le bouton ouvre.
  function tvaSansPiece(data, company, period) {
    const achats = new Map((data.purchases || []).map(p => [p.id, p])), reste = new Map(), rows = purchaseJournal(data, company, period);
    rows.forEach(r => { const p = achats.get(r.id); if (p && p.kind !== 'avoir' && sansJustificatif(p) && r.deductible > 0.0005) reste.set(r.id, r.deductible); });
    rows.forEach(r => { const p = achats.get(r.id); if (p && p.kind === 'avoir' && reste.has(p.achatLie)) reste.set(p.achatLie, round3(reste.get(p.achatLie) - Math.abs(r.deductible))); });
    const ids = [...reste].filter(([, v]) => v > 0.0005).map(([id]) => id);
    const tva = Math.min(round3(ids.reduce((s, id) => s + reste.get(id), 0)), round3(rows.reduce((s, r) => s + r.deductible, 0)));
    return tva > 0.0005 ? { nb: ids.length, tva, ids } : { nb: 0, tva: 0, ids: [] };
  }
  // (1.390.491, constat 66) Ce qu'on envoie au cabinet n'est pas toujours une facture d'achat : le relevé de banque qu'il a demandé se lisait dans Achats, « ton
  // cabinet la saisit ». Le nom du fichier, le mot écrit avec, et la demande à laquelle il répond le disent ; le mot « facture » (un ticket, un achat) l'emporte.
  const AUTRE_PAPIER = /relev[ée]s?(?![a-zé])|extraits? (?:de compte|bancaire)|contrat|\bbail\b|statuts|registre national|\bRNE\b|\bCIN\b|carte d['’]identité|bulletins?(?![a-zé])|fiches? de paie|inventaire|état du stock|attestation|déclaration/i;
  function envoiDAchat(m, messages) {
    if (!m || !m.fichier || (m.piece && m.piece.genre !== 'achat')) return false;
    if (m.achat || m.piece) return true;
    const vers = m.repondA ? (messages || []).find(x => x.id === m.repondA) : null;
    const dit = [m.fichier.nom, m.texte, vers && ((vers.demande && vers.demande.texte) || vers.texte)].filter(Boolean).join(' ').replace(/[_-]+/g, ' ');
    return !AUTRE_PAPIER.test(dit) || /factur|ticket|achat|d[ée]pense/i.test(dit);
  }
  function nomsJustificatifs(x) {
    return ((x && x.attachments) || []).map(a => (a && a.name) || '').filter(Boolean).join(' ');
  }
  function justificatifsDe(data, x) {
    if (!x) return [];
    if (Array.isArray(x.attachments)) return x.attachments;
    const dans = (liste, id) => (id && ((data && data[liste]) || []).find(y => y.id === id) || {}).attachments || [];
    if (x.movementId) return dans('movements', x.movementId);
    if (x.purchaseId) return dans('purchases', x.purchaseId);
    const s = x.source;
    if (s === 'achat' || s === 'règlement') return dans('purchases', x.docId);
    if (s === 'mouvement') return dans('movements', x.docId);
    if (s === 'vente' || s === 'encaissement') return dans('documents', x.docId);
    return [];
  }
  // Le dossier d'un justificatif dans le paquet : lisible, et sans rien que le système refuse dans un
  // nom (le numéro d'une pièce porte des « / » chez certains fournisseurs). Les LETTRES de toutes les
  // écritures restent (`\p{L}`, règle 6.8.1) : le ZIP porte ses noms en UTF-8, et `\w` changeait
  // « quittance août.pdf » en « quittance ao_t.pdf » — et deux noms en arabe en le même « ____.pdf ».
  const dossierDuPaquet = s => String(s || '').replace(/[^\p{L}\p{N}_.-]+/gu, '_') || 'piece';
  const nomDansPaquet = a => String(a.name || a.file || '').replace(/[^\p{L}\p{N}_.\- ]+/gu, '_').trim() || 'fichier';

  // ---------- écritures comptables (Cabinet 1.1.0) ----------
  //
  // Ce que le comptable fait aujourd'hui : il retape les pièces de son client dans son logiciel.
  // Ce module produit directement les écritures en partie double, prêtes à importer. C'est le seul
  // gain de temps qui se mesure en heures, pas en minutes — et c'est l'argument qui fait installer
  // SkanFact Cabinet.
  //
  // AUCUN numéro de compte n'est certain : le plan comptable tunisien a ses usages, et chaque cabinet
  // les siens. Tous les comptes sont donc **modifiables** (`data.chartAccounts`) et l'écran comme
  // l'export portent un « À VÉRIFIER » visible. Ce qui est garanti ici, c'est l'équilibre :
  // débit = crédit sur chaque pièce, toujours.
  const DEFAULT_ACCOUNTS = {
    clients: '411',              // Clients
    fournisseurs: '401',         // Fournisseurs d'exploitation
    ventes: '706',               // Prestations de services
    // (1.318.0) La base d'une ligne va au compte de ce qu'elle vend (sa `nature`, figée à l'émission) — À VÉRIFIER
    ventesMarchandises: '707',   // Ventes de marchandises (revendues telles qu'achetées)
    ventesProduits: '701',       // Ventes de produits finis (fabriqués par l'entreprise)
    tvaCollectee: '4367',        // TVA collectée
    tvaDeductible: '4366',       // TVA déductible
    timbre: '4368',              // Timbre fiscal encaissé pour le compte de l'État
    fodec: '4369',               // (1.155.0) FODEC collectée sur les produits fabriqués — À VÉRIFIER (le compte exact)
    rsSubie: '4358',             // Retenue à la source subie par l'entreprise (créance sur l'État)
    rsOperee: '4352',            // Retenue à la source opérée sur un fournisseur (dette envers l'État)
    achatsStock: '607',          // Achats de marchandises destinées à la revente
    charges: '606',              // Achats consommés (fournitures, services)
    immobilisations: '22',       // Immobilisations corporelles — le compte exact dépend du bien (8.8.0 : 22, le 24 du SCE est « à statut juridique particulier »)
    fraisAccessoires: '608',     // Frais accessoires d'achat (transport, douane)
    avancesFournisseurs: '409',  // Avances et acomptes versés à un fournisseur (10.2.0) — À VÉRIFIER

    banque: '532',               // Banques
    caisse: '54',                // Caisse
    salairesBruts: '640',        // Rémunérations du personnel
    chargesPatronales: '645',    // Charges sociales patronales
    personnel: '425',            // Personnel — rémunérations dues
    cnss: '4531',                // CNSS (part salariale + part patronale)
    irpp: '4321',                // IRPP et contribution sociale retenus à la source
    resultat: '13',              // Résultat de l'exercice — reçoit les exercices passés à l'ouverture (8.8.0)
    // 8.9.0 — les contreparties des mouvements libres et de la déclaration mensuelle
    tvaAPayer: '4365',           // TVA à payer : le net de la déclaration du mois, timbres et retenues opérées compris
    fraisBancaires: '627',       // Services bancaires
    impots: '434',               // État — acomptes provisionnels et impôts réglés sans autre précision
    associes: '4421',            // Associés — comptes courants : apports, retraits, dividendes
    emprunts: '16',              // Emprunts : déblocage et échéances (capital)
    interets: '651',             // (1.357.7) Intérêts des emprunts : la part d'une échéance qui est une charge — À VÉRIFIER
    attente: '471',              // Compte d'attente : ce que le comptable ventilera
    reportANouveau: '12',        // Résultats reportés : contrepartie des soldes de départ saisis à la main
    // 9.0.0 — l'exercice : amortissements, cessions, taxes sur salaires
    dotations: '681',            // Dotations aux amortissements
    amortissements: '28',        // Amortissements des immobilisations (cumul)
    vncCedee: '675',             // Valeur comptable des immobilisations cédées
    produitsCession: '775',      // Produits des cessions d'immobilisations
    taxesSalaires: '661',        // TFP et FOPROLOS : impôts et taxes sur rémunérations (charge)
    tfpFoprolos: '4335',         // TFP et FOPROLOS à payer (dette envers l'État)
    // 9.7.0 — l'inventaire de fin d'exercice et les subventions d'investissement. Les rôles vivent
    // ici parce que `COMPTES_IMMO` (compta.js) n'est que le repli du Cabinet : un test confronte
    // les deux tables, sans quoi elles diraient un jour deux numéros différents pour un seul rôle.
    stocks: '37',                // Stocks de marchandises et de matières
    variationStocks: '603',      // Variation des stocks — la contrepartie de l'inventaire
    facturesNonParvenues: '408', // (1.390.470) Marchandise reçue dont la facture n'est pas arrivée, au 31 décembre
    subventions: '14',           // Subventions d'investissement (À VÉRIFIER)
    repriseSubventions: '739',   // Quote-part de subvention reprise au résultat (À VÉRIFIER)
    // 10.14.0 — l'écart de change d'un avoir (ou d'un acompte) à un autre taux que la pièce qu'il
    // diminue : le client doit ce qu'il doit dans SA devise, et le 411 le porte au taux de la
    // facture ; la différence est un gain ou une perte de change (À VÉRIFIER).
    pertesChange: '655',         // Pertes de change
    gainsChange: '755',          // Gains de change
    // (1.390.394) Le millime qui solde une facture (`ECART`) : une charge, ou un produit, divers ordinaire. Le sous-compte exact
    // est À VÉRIFIER avec le comptable (docs/a-decider.md) ; il se change ici, au plan de comptes.
    ecartsPerte: '63',           // Écarts de règlement : ce qu'on n'aura pas
    ecartsGain: '73',            // Écarts de règlement : ce que le client a donné de trop
    // (1.361.0) La traite reçue d'un client, ou remise à un fournisseur, avant son échéance : la créance (la dette)
    // quitte le 411 (le 401) le jour de la traite ; la banque solde le 413 (le 403) à l'échéance — À VÉRIFIER.
    effetsARecevoir: '413',      // Clients — effets à recevoir
    effetsAPayer: '403'          // Fournisseurs — effets à payer
  };
  const ACCOUNT_LABELS = {
    clients: 'Clients', fournisseurs: 'Fournisseurs', ventes: 'Ventes (prestations de services)',
    ventesMarchandises: 'Ventes de marchandises', ventesProduits: 'Ventes de produits fabriqués',
    tvaCollectee: 'TVA collectée', tvaDeductible: 'TVA déductible', timbre: 'Timbre fiscal', fodec: 'FODEC collectée',
    rsSubie: 'Retenue à la source subie', rsOperee: 'Retenue à la source opérée',
    achatsStock: 'Achats de marchandises', charges: 'Charges', immobilisations: 'Immobilisations',
    fraisAccessoires: 'Frais accessoires d\'achat', avancesFournisseurs: 'Avances et acomptes versés',
    banque: 'Banque', caisse: 'Caisse',
    salairesBruts: 'Salaires bruts', chargesPatronales: 'Charges patronales',
    personnel: 'Personnel — net à payer', cnss: 'CNSS', irpp: 'IRPP retenu',
    resultat: 'Résultat des exercices passés',
    tvaAPayer: 'TVA à payer', fraisBancaires: 'Frais bancaires', impots: 'Impôts et acomptes réglés',
    associes: 'Compte courant des associés', emprunts: 'Emprunts', interets: 'Intérêts des emprunts', attente: 'Compte d\'attente (à ventiler)',
    reportANouveau: 'Report à nouveau (soldes de départ)',
    dotations: 'Dotations aux amortissements', amortissements: 'Amortissements cumulés', vncCedee: 'Valeur comptable des immobilisations cédées',
    produitsCession: 'Produits des cessions d\'immobilisations', taxesSalaires: 'TFP et FOPROLOS (charge)', tfpFoprolos: 'TFP et FOPROLOS à payer',
    stocks: 'Stocks', variationStocks: 'Variation des stocks', facturesNonParvenues: 'Fournisseurs, factures non parvenues',
    subventions: 'Subventions d\'investissement', repriseSubventions: 'Quote-part de subvention reprise',
    pertesChange: 'Pertes de change', gainsChange: 'Gains de change',
    ecartsPerte: 'Écarts de règlement (perte)', ecartsGain: 'Écarts de règlement (gain)',
    effetsARecevoir: 'Clients — effets à recevoir', effetsAPayer: 'Fournisseurs — effets à payer'
  };
  // Un mouvement libre de trésorerie (3.3.0) porte une NATURE ; la 8.9.0 lui donne sa contrepartie.
  // La nature décide par défaut ; un mouvement peut porter son propre `compte` (la TVA du mois
  // réglée en « impôt » va au 4365, pas au 434). Ce que personne ne sait ranger va au compte
  // d'attente : c'est le comptable qui ventile, et c'est écrit.
  const MOVE_ACCOUNTS = {
    salaire: 'personnel', impot: 'impots', banque: 'fraisBancaires', retrait: 'associes', avances: 'associes', emprunt: 'emprunts',
    'autre-sortie': 'attente', apport: 'associes', pret: 'emprunts', 'autre-entree': 'attente', virement: 'attente'
  };
  // Le RÔLE du compte d'un mouvement, sans contrepartie choisie (10.14.0). Un mouvement « Salaires »
  // RÈGLE ce qu'un bulletin a mis au 425 — mais une entreprise qui ne tient pas la Paie n'a pas de
  // bulletin : son mouvement était écrit « 425 au débit » et son salaire n'entrait dans AUCUNE
  // charge. Le résultat de l'onglet TVA, les états financiers et le paquet du comptable le
  // montraient trop beau du montant des salaires, et le 425 restait débiteur pour toujours. Sans
  // bulletin ce mois-là ni le précédent (un salaire se paie souvent au début du mois suivant), le
  // mouvement EST la charge : il va au 640 — À VÉRIFIER, le comptable ventile le net et les
  // charges. Le mois d'avant, et pas plus loin : créer un bulletin ne réécrit jamais que le mois où
  // il tombe et le suivant.
  function moisAvecBulletin(data) {
    return duLot(data, 'moisAvecBulletin', () => new Set((data.payslips || [])
      .map(s => `${s.year}-${String(s.month).padStart(2, '0')}`)));
  }
  function compteDuMouvement(data, m, bulletins) {
    if (m && m.kind === 'salaire') {
      const mois = String(m.date || '').slice(0, 7);
      const avant = mois ? addMonths(`${mois}-01`, -1).slice(0, 7) : '';
      const b = bulletins || moisAvecBulletin(data);
      if (!b.has(mois) && !b.has(avant)) return 'salairesBruts';
    }
    return MOVE_ACCOUNTS[m && m.kind] || 'attente';
  }
  // Les contreparties qu'un mouvement peut choisir à la main, pour ne pas taper un numéro de compte.
  const COMPTES_CONTREPARTIE = [
    ['', 'Selon la nature du mouvement'], ['4365', 'TVA à payer (déclaration du mois)'], ['4531', 'CNSS'],
    ['4321', 'IRPP retenu sur les salaires'], ['4352', 'Retenue à la source opérée'], ['434', 'Acompte provisionnel'],
    ['431', 'Impôt sur les sociétés'], ['4331', 'TCL'], ['4335', 'TFP et FOPROLOS'], ['627', 'Frais bancaires'],
    ['651', 'Intérêts d\'emprunt'], ['16', 'Emprunt (capital)'], ['4421', 'Compte courant d\'associé'],
    ['775', 'Prix de cession d\'une immobilisation'],
    // (1.390.345, essai comptable T16/T35) Ce qu'un client devait, ou ce qu'on devait à un fournisseur, au démarrage (repris
    // au bilan d'ouverture) : le mouvement nomme le tiers, et son compte le suit (auxiliaire compris).
    ['411', 'Un client : ce qu\'il devait avant SkanFact'], ['401', 'Un fournisseur : ce que tu lui devais avant SkanFact'],
    ['471', 'À ventiler par le comptable']
  ];
  // Le plan comptable tunisien (Système comptable des entreprises, 1996), classe par classe. Il ne
  // sert qu'à NOMMER un compte à l'écran et dans les exports : le compte 6270 s'appelle « Services
  // bancaires » sans qu'on ait à le déclarer. Un compte s'y retrouve par son plus long préfixe.
  // À VÉRIFIER avec le comptable : les intitulés suivent la nomenclature, chaque cabinet a les siens.
  // Le plan comptable vit dans `compta.js` depuis la 9.8.5 : le Cabinet ne charge pas core.js et a
  // besoin de NOMMER un compte (c'est le défaut T-13 — un compte qui portait le libellé d'une
  // écriture). Réexporté à l'identique ; un test compare les deux par identité d'objet.
  const PLAN_COMPTABLE = Compta.PLAN_COMPTABLE;
  // L'intitulé d'un numéro de compte : d'abord le rôle que l'entreprise lui a donné (plan de comptes
  // réglé), sinon le plan tunisien par le plus long préfixe, sinon « Compte hors plan ». Un compte
  // auxiliaire (411 + code) porte le nom de son tiers, passé en `tiers`.
  function accountLabel(data, account, tiers) {
    const n = String(account || '');
    if (!n) return '';
    const acc = chartAccounts(data);
    const role = Object.keys(acc).find(k => acc[k] === n);
    if (role) return ACCOUNT_LABELS[role] || role;
    if (auxiliairesActifs(data) && tiers && (n.startsWith(acc.clients) || n.startsWith(acc.fournisseurs)) && n.length > Math.max(acc.clients.length, acc.fournisseurs.length)) return tiers;
    let best = null;
    PLAN_COMPTABLE.forEach(([p, l]) => { if (n.startsWith(p) && (!best || p.length > best[0].length)) best = [p, l]; });
    return best ? best[1] : 'Compte hors plan';
  }
  const classeDe = account => String(account || '').charAt(0);
  // Les classes 6 et 7 se remettent à zéro à chaque exercice ; les classes 1 à 5 traversent les années.
  const compteDeGestion = account => classeDe(account) === '6' || classeDe(account) === '7';

  // ---- comptes auxiliaires (8.8.0) : un sous-compte par client et par fournisseur ----
  // 411001, 411002… : c'est ainsi que tous les cabinets tiennent leurs tiers, et c'est ce qui rend
  // possible une balance auxiliaire et un lettrage. Le code d'un tiers est FIGÉ sur sa fiche
  // (`compteAux`) la première fois qu'il est calculé : supprimer un client ne renumérote jamais les
  // autres, sinon le 411004 du comptable désignerait quelqu'un d'autre le mois suivant.
  const auxiliairesActifs = data => !!(data && data.auxiliaires);
  function codesAuxiliaires(liste) {
    const out = {};
    let max = 0;
    (liste || []).forEach(t => { if (t && t.id && t.compteAux) { out[t.id] = String(t.compteAux); max = Math.max(max, Number(t.compteAux) || 0); } });
    (liste || []).forEach(t => { if (t && t.id && !out[t.id]) { max += 1; out[t.id] = String(max).padStart(3, '0'); } });
    return out;
  }
  // Écrit les codes calculés sur les fiches qui n'en ont pas encore. Renvoie le nombre de fiches touchées.
  function numeroterAuxiliaires(data) {
    let n = 0;
    ['clients', 'suppliers'].forEach(k => {
      const codes = codesAuxiliaires(data[k]);
      (data[k] || []).forEach(t => { if (t && t.id && !t.compteAux && codes[t.id]) { t.compteAux = codes[t.id]; n++; } });
    });
    return n;
  }
  // Les journaux : le comptable range ses écritures par nature d'opération.
  const ENTRY_JOURNALS = [
    ['VT', 'Ventes'], ['AC', 'Achats'], ['BQ', 'Banque'], ['CA', 'Caisse'], ['PAIE', 'Paie'], ['OD', 'Opérations diverses'], ['AN', 'À-nouveaux']
  ];
  const journalLabel = code => (ENTRY_JOURNALS.find(j => j[0] === code) || [code, code])[1];

  function chartAccounts(data) {
    return { ...DEFAULT_ACCOUNTS, ...((data && data.chartAccounts) || {}) };
  }

  // (1.390.348, essai comptable T22) Le compte d'une charge selon sa CATÉGORIE. Loyer, téléphone, publicité, carburant :
  // tout allait au 606, et l'état de résultat ne distinguait rien. La proposition ne nomme que les catégories dont le compte
  // n'est pas celui des charges (les fournitures, l'énergie, le petit équipement et « Divers » restent au 606) — les
  // numéros sont ceux du plan comptable tunisien tels qu'on les lit, À VÉRIFIER avec le comptable.
  // Elle ne s'applique qu'à une entreprise qui l'a (`data.comptesCharges`) : posée à la fin de l'assistant de démarrage, ou
  // par « Un compte par catégorie » du plan de comptes. Sans elle, tout reste au compte des charges, comme avant : changer
  // d'office les comptes d'une entreprise qui tient déjà ses livres mêlerait deux plans dans le même exercice.
  const DEFAULT_COMPTES_CHARGES = {
    'Achats de marchandises': '607', 'Achats de matières premières': '601', 'Sous-traitance': '611',
    'Loyer et charges locatives': '613', 'Téléphone et internet': '626', 'Carburant et déplacements': '625',
    'Entretien et réparations': '615', 'Assurances': '616', 'Honoraires (comptable, avocat)': '622',
    'Publicité et communication': '623', 'Frais bancaires': '627', 'Impôts et taxes': '665', 'Formation': '618'
  };
  function compteDeCharge(data, acc, categorie) {
    const m = data && data.comptesCharges;
    const c = m && typeof m === 'object' && categorie ? String(m[String(categorie).trim()] || '').trim() : '';
    return c || acc.charges;
  }

  // Le compte de trésorerie d'un règlement : espèces → caisse, tout le reste → banque.
  const cashAccountFor = (method, acc) => (method === 'espèces' || method === 'especes' || method === 'Espèces') ? acc.caisse : acc.banque;
  // Depuis la 8.9.0 le compte de trésorerie DÉCIDE : un règlement affecté à la caisse va au journal
  // de caisse quel que soit son mode. Sans compte affecté, on retombe sur le mode de paiement.
  // La règle est CELLE de la Trésorerie (`cashMovements`) : le compte affecté, sinon le compte par
  // défaut — le même argent ne peut pas être à la banque sur une page et en caisse sur l'autre.
  // Sans aucun compte de trésorerie, le mode de paiement décide.
  function journalDeCompte(data, acc, accountId, method, date, montant) {
    // (1.358.0) Payé de la poche du gérant : une opération diverse contre son compte courant (`POCHE`).
    if (accountId === POCHE) return { journal: 'OD', compte: acc.associes, poche: true };
    // (1.390.394) L'écart qui solde une facture (`ECART`) : une petite perte, ou un petit gain, sans argent.
    if (accountId === ECART) return { journal: 'OD', compte: montant < 0 ? acc.ecartsGain : acc.ecartsPerte };
    const comptes = (data && data.accounts) || [];
    // (1.353.0) Sans compte nommé : `compteSansNom` — un virement ne tombe jamais dans une caisse par défaut.
    const compte = (accountId && comptes.find(a => a.id === accountId)) || compteSansNom(comptes, method);
    // (1.357.7, bout en bout 16) Un flux daté AVANT le solde de départ de son compte est déjà compris dans ce solde : la
    // Trésorerie ne le compte pas (`accountBalance` part du solde de départ). L'écrire à la banque la comptait DEUX fois — le
    // prêt du four du 02/11, dans un solde de départ du 11/11 relevé à 48 250 DT : le 532 à 66 250. Son côté trésorerie va
    // à la contrepartie du solde de départ (le report à nouveau) : la banque ne bouge pas, le prêt entre au 164, et ce que le
    // solde de départ portait sans explication diminue d'autant (deux chemins, un chiffre).
    if (compteAvantDepart(data, accountId, method, date)) return { journal: 'OD', compte: acc.reportANouveau, avantDepart: true };
    const caisse = compte ? compte.kind === 'caisse' : cashAccountFor(method, acc) === acc.caisse;
    return caisse ? { journal: 'CA', compte: acc.caisse } : { journal: 'BQ', compte: acc.banque };
  }

  // Les écritures d'une période. `opts.auxiliaires` ajoute le nom du tiers en compte auxiliaire ;
  // `opts.sections` permet de n'exporter qu'une partie (ventes, achats, encaissements, paie).
  function journalEntries(data, company, period, opts) {
    // Dans un lot, les écritures d'une même période ne se calculent qu'UNE fois (10.14.0) : le paquet
    // du mois les demandait quatre fois (le journal, la TVA, la balance, le livre-journal) — une
    // seconde et demie par clic sur l'onglet Cabinet avec huit mille pièces. Chaque appelant reçoit
    // SES copies : un appelant qui annote une écriture n'écrit jamais dans celle d'un autre.
    if (lot && data && typeof data === 'object') {
      const cle = 'ecritures@' + JSON.stringify([period || null, opts || null]);
      const parSociete = duLot(data, cle, () => new Map());
      if (!parSociete.has(company)) parSociete.set(company, journalEntriesCalcul(data, company, period, opts));
      return parSociete.get(company).map(e => ({ ...e }));
    }
    return journalEntriesCalcul(data, company, period, opts);
  }
  function journalEntriesCalcul(data, company, period, opts) {
    opts = opts || {};
    const acc = chartAccounts(data);
    const want = s => !opts.sections || opts.sections.indexOf(s) >= 0;
    const out = [];
    const cur = (company && company.currency) || 'DT';
    // Comptes auxiliaires (8.8.0) : 411 + code du client, 401 + code du fournisseur, quand
    // l'entreprise l'a demandé. Les codes viennent des fiches (figés), sinon de l'ordre de la liste.
    const aux = auxiliairesActifs(data);
    const codesC = aux ? codesAuxiliaires(data.clients) : {};
    const codesF = aux ? codesAuxiliaires(data.suppliers) : {};
    const cptClient = id => (aux && id && codesC[id]) ? acc.clients + codesC[id] : acc.clients;
    const cptFourn = id => (aux && id && codesF[id]) ? acc.fournisseurs + codesF[id] : acc.fournisseurs;
    // Lettrage (8.9.0) : une facture soldée et ses règlements portent la même lettre — son numéro.
    // Rien à saisir : les paiements sont déjà rattachés à leur pièce, la lettre en découle.
    const lettreVente = doc => (doc && doc.type === 'facture' && doc.status !== 'annulée' && invoiceBalance(doc, data, company).remaining <= 0.0005) ? doc.number : '';
    const docsById = {}; (data.documents || []).forEach(d => { docsById[d.id] = d; });
    // (1.390.392) La facture d'un ticket n'a que son timbre, encaissé dans le geste : soldée par lui, elle porte sa lettre.
    const numerosDeTickets = new Map(facturesDeTickets(data).filter(f => (f.payments || []).length).map(f => [f.id, f.number]));
    const lettreDoc = id => { const d = docsById[id]; if (!d) return numerosDeTickets.get(id) || ''; if (d.type === 'avoir') return d.creditOf ? lettreVente(docsById[d.creditOf]) : ''; return lettreVente(d); };
    // La référence d'un achat sans numéro (10.14.1, LET-01) : « SN- » et sa date, jamais son identifiant.
    const refsSN = referencesSansNumeroCalcul(data);
    const refAchat = p => (p && String(p.number || '').trim()) || (p && refsSN[p.id]) || '';
    const lettreAchat = p => (p && purchaseBalance(p, company, data).remaining <= 0.0005 && (p.payments || []).length) ? (refAchat(p) || p.id) : '';
    const achatsById = {}; achatsEtAvant(data).forEach(p => { achatsById[p.id] = p; });
    const ecartDeTaux = (piece, cible, natif) => ecartDeTauxEntre(piece, cible, natif, company);
    // `delta` a été AJOUTÉ au débit du compte du tiers : la contrepartie équilibre la pièce.
    const ecrireEcartDeChange = (e, delta, label) => {
      if (delta > 0.0005) e.credit(acc.gainsChange, label, delta);
      else if (delta < -0.0005) e.debit(acc.pertesChange, label, -delta);
    };

    // --- ventes : factures et avoirs émis
    if (want('ventes')) {
      salesJournal(data, company, period).forEach(r => {
        // Une facture ANNULÉE (statut enregistré) n'a jamais existé comptablement : `salesJournal`
        // met déjà tous ses montants à zéro, et `entrySet` ignore les lignes nulles. Le test portait
        // avant la 8.9.0 sur le statut EFFECTIF — or une facture entièrement couverte par un avoir
        // s'affiche « annulée » elle aussi : sa facture sautait, son avoir restait, et le client
        // finissait créditeur d'un montant qu'on ne lui avait jamais facturé. C'est le lettrage
        // (reste ouvert ≠ solde du 411) qui l'a attrapé.
        const e = entrySet({ date: r.date, journal: 'VT', piece: r.number, tiers: r.client, tiersId: r.clientId || '', source: 'vente', docId: r.id, currency: cur, lettre: lettreDoc(r.id) });
        // (1.315.0) La facture d'un contrat préparée après coup dit le mois qu'elle couvre, comme le livre du serveur.
        const dP = docsById[r.id], perP = dP && dP.recurringId && /^\d{4}-\d{2}-\d{2}$/.test(dP.periode || '') && dP.periode.slice(0, 7) !== String(dP.date || '').slice(0, 7) ? dP.periode : '';
        const label = `${r.typeLabel} ${r.number}${r.client ? ' — ' + r.client : ''}${perP ? ' · période ' + deLibelle(monthLabel(perP)) : ''}`;
        // Le client est débité du BRUT — ce que la pièce vaut, retenue comprise (10.14.0). La retenue
        // ne naît pas ici : c'est le client qui l'opère en payant, et chaque encaissement le solde
        // de ce qu'il verse plus la part qu'il garde pour l'État (D 4358). À VÉRIFIER avec le
        // comptable : le fait générateur (le paiement) et la constatation.
        // Un avoir rattaché à une facture de même devise mais à un autre taux règle le client au taux
        // de la FACTURE ; l'écart part au change. Son montant est négatif : le montant natif aussi.
        const av = r.type === 'avoir' ? docsById[r.id] : null;
        const ta = av ? computeTotals(av, company) : null;
        // Le brut, c'est le TTC : le net après retenue plus la retenue (un seul arrondi, celui du TTC).
        const deltaChange = av && av.creditOf ? ecartDeTaux(av, docsById[av.creditOf], -ta.totalTTC) : 0;
        e.debit(cptClient(r.clientId), label, round3(r.ttc + deltaChange), { role: 'clients' });
        ecrireEcartDeChange(e, deltaChange, `Écart de change ${r.number}${av && av.creditOfNumber ? ' (au taux de ' + av.creditOfNumber + ')' : ''}`);
        // Un avoir posé APRÈS un encaissement régularise la retenue que le client a déjà gardée, à SA
        // date — jamais en réécrivant l'encaissement d'un mois déjà déclaré.
        if (av && av.creditOf && docsById[av.creditOf]) {
          const f = docsById[av.creditOf];
          const adj = retenueSubie(f, data, company).ajustements[av.id];
          if (adj) {
            const b = toBase(f, adj, company);
            e.debit(acc.rsSubie, `Régularisation de la retenue ${f.number || ''} (avoir ${r.number})`.replace(/\s+/g, ' '), b);
            e.credit(cptClient(r.clientId), label, b, { role: 'clients' });
          }
        }
        const cession = estCession(docsById[r.id], data);
        const cptVente = cession ? acc.produitsCession : acc.ventes;
        // (1.318.0) La base du taux, ventilée par ce que vendent ses lignes : chaque part se convertit, et ce que la
        // conversion (ou la remise répartie entre deux taux) laisse va à la plus grosse des trois (à égalité : les
        // prestations, puis les marchandises). Un même compte pour deux natures n'écrit qu'une ligne. La règle du serveur
        // (moteur/ecritures.ts).
        const comptesDuTaux = [cptVente, cession ? cptVente : acc.ventesMarchandises || cptVente, cession ? cptVente : acc.ventesProduits || cptVente];
        VAT_RATES.forEach(rate => {
          const v = r.vatByRate[rate];
          const nat = r.natures && r.natures[rate];
          if (v && v.base && nat) {
            const parts = [round3((nat.base - nat.marchandises - nat.produits) * r.sign), round3(nat.marchandises * r.sign), round3(nat.produits * r.sign)];
            let k = 0;
            parts.forEach((x, i) => { if (Math.abs(x) > Math.abs(parts[k]) + 0.0000001) k = i; });
            parts[k] = round3(parts[k] + v.base - parts[0] - parts[1] - parts[2]);
            const parCompte = new Map();
            comptesDuTaux.forEach((c, i) => parCompte.set(c, round3((parCompte.get(c) || 0) + parts[i])));
            parCompte.forEach((m, c) => { if (m) e.credit(c, `${label} (HT ${rate} %)`, m, { vatRate: rate }); });
          } else if (v && v.base) e.credit(cptVente, `${label} (HT ${rate} %)`, v.base, { vatRate: rate });
          if (v && v.vat) e.credit(acc.tvaCollectee, `TVA ${rate} % — ${r.number}`, v.vat, { vatRate: rate });
        });
        if (r.timbre) e.credit(acc.timbre, `Timbre fiscal ${r.number}`, r.timbre);
        if (r.fodec) e.credit(acc.fodec, `FODEC ${r.number}`, r.fodec);
        ecrireEcartDeChange(e, r.ecartConversion || 0, `Écart de conversion ${r.number}`);
        out.push(...e.done());
      });
    }

    // --- achats : factures fournisseurs et dépenses
    if (want('achats')) {
      (data.purchases || [])
        .filter(p => inPeriod(p.date, period && period.from, period && period.to))
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
        .forEach(p => {
          const t = purchaseTotals(p, company);
          const sup = ((data.suppliers || []).find(s => s.id === p.supplierId) || {}).name || '';
          const num = p.number || '(sans numéro)';
          const piece = refAchat(p);
          const e = entrySet({ date: p.date, journal: 'AC', piece, tiers: sup, tiersId: p.supplierId || '', source: 'achat', docId: p.id, currency: cur, lettre: lettreAchat(p) });
          const NATURE = { depense: 'Dépense', avoir: 'Avoir fournisseur', acompte: 'Acompte versé' };
          const label = `${NATURE[p.kind] || 'Achat'} ${num}${sup ? ' — ' + sup : ''}`;
          // Un acompte versé n'est pas une charge : c'est une créance sur le fournisseur tant qu'il
          // n'a pas livré (10.2.0). Il va donc aux avances, quelle que soit la destination des
          // lignes — et c'est l'imputation, plus bas, qui le solde le jour de la facture.
          // L'avoir, lui, garde les comptes de la facture : ses montants `base` sont NÉGATIFS et
          // `entrySet` change la colonne tout seul (règle 6.3.0).
          // (1.390.348) La charge va au compte de sa catégorie ; un avoir sans catégorie prend celle de sa facture.
          const categorie = p.category || (p.achatLie && achatsById[p.achatLie] ? achatsById[p.achatLie].category : '');
          const dest = { charge: compteDeCharge(data, acc, categorie), stock: acc.achatsStock, immobilisation: acc.immobilisations };
          // Tout ce qui entre dans un LIVRE est en devise de base (10.1.0) : une écriture porte la
          // devise de la comptabilité, jamais celle de la facture du fournisseur. Le montant
          // d'origine reste sur la pièce, et c'est elle qu'on rouvre pour le lire.
          if (t.base.avance) e.debit(acc.avancesFournisseurs, label, t.base.avance);
          Object.keys(t.base.byDestination).forEach(k => {
            if (t.base.byDestination[k]) e.debit(dest[k] || acc.charges, `${label} (${k})`, t.base.byDestination[k], { destination: k });
          });
          if (t.base.fees) e.debit(acc.fraisAccessoires, `Frais accessoires ${num}`, t.base.fees);
          // (1.390.453) L'avance d'impôt payée à la douane : une créance sur l'État, au compte des acomptes d'impôt (À VÉRIFIER).
          if (t.base.avanceImpot) e.debit(acc.impots, `Avance d'impôt à la douane ${num}`, t.base.avanceImpot);
          if (t.base.deductibleVAT) e.debit(acc.tvaDeductible, `${tvaPayeeALaDouane(t) === t.base.deductibleVAT ? 'TVA payée à la douane' : 'TVA déductible'} ${num}`, t.base.deductibleVAT);
          // TVA non déductible : elle n'est pas récupérable, elle grossit le COÛT de ce qu'elle a
          // payé — la charge, le stock ou le bien immobilisé (10.14.0 ; avant, toujours la charge,
          // et une voiture de tourisme passait sa TVA en frais l'année de l'achat au lieu de
          // l'amortir). Sur un acompte, elle reste dans l'avance, que l'imputation reprend entière.
          if (p.kind === 'acompte') {
            const nonDeductible = round3(t.base.totalVAT - t.base.deductibleVAT);
            if (nonDeductible) e.debit(acc.avancesFournisseurs, `TVA non déductible ${num}`, nonDeductible);
          } else {
            Object.keys(t.base.nonDeductibleParDestination).forEach(k => {
              const nd = t.base.nonDeductibleParDestination[k];
              if (nd) e.debit(dest[k] || acc.charges, `TVA non déductible ${num}`, nd, { destination: k });
            });
          }
          // La retenue à la source ne naît PAS ici (10.14.0) : elle s'opère au règlement, qui la
          // crédite au 4352 le jour où l'argent part. Le fournisseur est donc crédité du BRUT —
          // ce que la pièce lui doit —, et chaque règlement le débite de ce qu'il lui verse plus
          // la part de retenue qu'il garde pour l'État.
          // Un avoir IMPUTÉ sur une facture de même devise à un autre taux règle le fournisseur au
          // taux de la facture, pour la part qu'il déduit (ce que le fournisseur a remboursé est
          // sorti de son compte au taux de l'avoir, par le règlement) ; l'écart part au change.
          let deltaChange = 0;
          if (p.kind === 'avoir' && p.achatLie && achatsById[p.achatLie]) {
            deltaChange = ecartDeTaux(p, achatsById[p.achatLie], imputationAchat(p, company).brut);
          }
          e.credit(cptFourn(p.supplierId), label, round3(t.base.netToPay + t.base.withholding - deltaChange), { role: 'fournisseurs' });
          ecrireEcartDeChange(e, deltaChange, `Écart de change ${num} (au taux de ${achatsById[p.achatLie] ? (achatsById[p.achatLie].number || 'la facture') : 'la facture'})`);
          // Un avoir posé APRÈS un règlement régularise la retenue déjà opérée sur sa facture, à SA
          // date (10.14.0) — jamais en réécrivant le règlement d'un mois déjà déclaré. Positive, elle
          // s'opère comme au règlement (C 4352 / D 401) ; négative, les colonnes s'inversent seules.
          if (p.kind === 'avoir' && p.achatLie && achatsById[p.achatLie]) {
            const f = achatsById[p.achatLie];
            const adj = retenueDesReglements(f, company, data).ajustements[p.id];
            if (adj) {
              const b = toBase(f, adj, company);
              e.credit(acc.rsOperee, `Régularisation de la retenue ${f.number || ''} (avoir ${num})`.replace(/\s+/g, ' '), b);
              e.debit(cptFourn(p.supplierId), label, b, { role: 'fournisseurs' });
            }
          }
          out.push(...e.done());

          // L'IMPUTATION DE L'ACOMPTE (10.2.0). L'acompte a posé une avance au 409 et l'a réglée ;
          // la facture crédite le fournisseur de son total. Sans cette pièce, le 401 resterait
          // débiteur de l'acompte et le 409 débiteur pour toujours : deux comptes faux qui
          // s'annulent au bilan sans jamais se solder, donc que personne ne voit passer.
          // Un AVOIR n'en a pas besoin : ses montants `base` sont négatifs, donc son écriture
          // débite déjà le fournisseur — il ne reste qu'à lettrer.
          if (p.kind !== 'avoir' && p.kind !== 'acompte') {
            piecesLieesAchat(data, p.id, 'acompte').forEach(a => {
              const ta = purchaseTotals(a, company);
              // L'imputation REPREND ce que l'acompte avait posé, ligne par ligne, et recrédite le
              // fournisseur. La TVA en fait partie : celle de la facture porte sur le montant
              // ENTIER, acompte compris, donc la garder des deux côtés la déduirait deux fois.
              const im = entrySet({ date: p.date, journal: 'OD', piece, tiers: sup, tiersId: p.supplierId || '', source: 'achat', docId: p.id, currency: cur });
              const lbl = `Imputation acompte ${a.number || ''} sur ${num}`.replace('  ', ' ');
              // Au taux de la FACTURE (10.14.0) : un acompte payé à 3,30 sur une facture à 3,35 règle
              // 100 € de la dette, que le 401 porte à 3,35 ; l'écart part au change.
              // Le BRUT de l'acompte (10.14.0) : sa retenue a été opérée quand il a été versé, et
              // la facture n'en opérera que le reste.
              const deltaChange = ecartDeTaux(a, p, round3(ta.netToPay + ta.withholding));
              im.debit(cptFourn(p.supplierId), lbl, round3(ta.base.netToPay + ta.base.withholding + deltaChange), { role: 'fournisseurs' });
              ecrireEcartDeChange(im, deltaChange, `Écart de change ${a.number || ''} (au taux de ${num})`.replace('  ', ' '));
              const avance = round3(ta.base.totalTTC - ta.base.deductibleVAT);
              if (avance) im.credit(acc.avancesFournisseurs, lbl, avance);
              if (ta.base.deductibleVAT) im.credit(acc.tvaDeductible, lbl, ta.base.deductibleVAT);
              out.push(...im.done());
            });
          }
        });
    }

    // --- encaissements clients
    if (want('encaissements')) {
      // (1.390.491, constats 55 et 56) Une traite reçue avant son échéance : ce jour-là, la créance passe du client aux effets à recevoir ; la banque solde ce
      // compte-là à l'échéance, et pas avant. Le Cabinet l'écrivait ainsi (1.361.0) ; ici le client la devait jusqu'à l'échéance, pendant que son lettrage la
      // disait réglée, et l'argent se lisait en banque dès sa réception. À VÉRIFIER avec le comptable : 413 ou 4131.
      (data.documents || []).forEach(d => { if (d.type === 'facture') (d.payments || []).forEach(p => {
        const recu = recuAvantEcheance(p);
        if (!recu || !inPeriod(recu, period && period.from, period && period.to)) return;
        const tiers = nomClientDe(d, data), e = entrySet({ date: recu, journal: 'OD', piece: d.number || '', tiers, tiersId: d.clientId || '', source: 'encaissement', docId: d.id, currency: cur, lettre: lettreDoc(d.id) });
        const label = `Effet reçu ${d.number || ''}${tiers ? ' — ' + tiers : ''} (échéance le ${fmtDate(p.date)})`, montant = toBase(d, Number(p.amount) || 0, company);
        e.debit(acc.effetsARecevoir, label, montant); e.credit(cptClient(d.clientId), label, montant, { role: 'clients' });
        out.push(...e.done());
      }); });
      paymentsJournal(data, company, period, true).forEach(r => {
        if (r.aVenir) return;
        const j = journalDeCompte(data, acc, r.accountId, r.method, r.date, r.amount);
        const e = entrySet({ date: r.date, journal: j.journal, piece: r.number || '', tiers: r.client, tiersId: r.clientId || '', source: 'encaissement', docId: r.docId, currency: cur, lettre: lettreDoc(r.docId) });
        const label = `${r.ecart ? 'Écart de règlement' : r.remboursement ? 'Remboursement' : r.effet ? 'Effet encaissé' : 'Règlement'} ${r.number || ''}${r.client ? ' — ' + r.client : ''}${r.reference ? ' (' + r.reference + ')' : ''}`;
        e.debit(j.compte, label, r.amount);
        // Le client est soldé de ce qu'il verse ET de la retenue qu'il garde pour l'État : c'est ici,
        // à l'encaissement, que la retenue subie naît (10.14.0).
        if (r.effet) e.credit(acc.effetsARecevoir, label, r.amountTiers);
        e.credit(cptClient(r.clientId), label, round3((r.effet ? 0 : r.amountTiers) + (r.rs || 0)), { role: 'clients' });
        if (r.rs) e.debit(acc.rsSubie, `Retenue à la source subie ${r.number || ''}`.trim(), r.rs);
        // Le client se solde au taux de SA facture ; la banque a reçu au taux du jour (10.14.0).
        const ecart = round3(r.amount - r.amountTiers);
        if (ecart > 0) e.credit(acc.gainsChange, `Gain de change — ${label}`, ecart);
        else if (ecart < 0) e.debit(acc.pertesChange, `Perte de change — ${label}`, -ecart);
        out.push(...e.done());
      });
    }

    // --- règlements fournisseurs
    if (want('reglements')) {
      // (1.390.491) La traite remise à un fournisseur : la dette passe aux effets à payer le jour où il la reçoit ; la banque la paie à l'échéance.
      achatsEtAvant(data).forEach(x => { if (x.kind !== 'avoir') (x.payments || []).forEach(p => {
        const remis = recuAvantEcheance(p);
        if (!remis || !inPeriod(remis, period && period.from, period && period.to)) return;
        const tiers = ((data.suppliers || []).find(s => s.id === x.supplierId) || {}).name || '—';
        const e = entrySet({ date: remis, journal: 'OD', piece: refAchat(x), tiers, tiersId: x.supplierId || '', source: 'règlement', docId: x.id, currency: cur, lettre: lettreAchat(x) });
        const label = `Effet remis ${x.number || ''} — ${tiers} (échéance le ${fmtDate(p.date)})`, montant = toBase(x, Number(p.amount) || 0, company);
        e.debit(cptFourn(x.supplierId), label, montant, { role: 'fournisseurs' }); e.credit(acc.effetsAPayer, label, montant);
        out.push(...e.done());
      }); });
      supplierPayments(data, company, period).forEach(r => {
        if (r.aVenir) return;
        const j = journalDeCompte(data, acc, r.accountId, r.method, r.date);
        const e = entrySet({ date: r.date, journal: j.journal, piece: refAchat(achatsById[r.purchaseId]) || r.number || '', tiers: r.supplier, tiersId: r.supplierId || '', source: 'règlement', docId: r.purchaseId, currency: cur, lettre: lettreAchat(achatsById[r.purchaseId]) });
        // (1.356.8) L'argent qui REVIENT d'un fournisseur (un avoir remboursé, une facture payée en trop) n'est pas un règlement :
        // le Cabinet lisait « Règlement fournisseur » sur un virement reçu, pendant que le moteur du serveur écrit « Remboursement »
        // (`compta.libelle.remboursement_fournisseur`). Le même mot des deux côtés.
        // (1.358.0) Le même mot que le serveur (`compta.libelle.reglement_fournisseur_poche`) : le comptable lit qui a avancé.
        const label = `${r.amount < 0 ? 'Remboursement' : r.effet ? 'Effet payé' : 'Règlement fournisseur'} ${r.number || ''}${r.supplier ? ' — ' + r.supplier : ''}${j.poche ? ' (avancé par le gérant)' : ''}`;
        // Le fournisseur est soldé de ce qu'on lui verse ET de la retenue qu'on garde pour l'État :
        // c'est ici, au paiement, que la retenue à la source naît (10.14.0).
        if (r.effet) e.debit(acc.effetsAPayer, label, r.amountTiers);
        e.debit(cptFourn(r.supplierId), label, round3((r.effet ? 0 : r.amountTiers) + (r.rs || 0)), { role: 'fournisseurs' });
        e.credit(j.compte, label, r.amount);
        if (r.rs) e.credit(acc.rsOperee, `Retenue à la source opérée ${r.number || ''}`.trim(), r.rs);
        // Payer plus de dinars que la pièce n'en porte est une perte de change (10.14.0).
        const ecart = round3(r.amount - r.amountTiers);
        if (ecart > 0) e.debit(acc.pertesChange, `Perte de change — ${label}`, ecart);
        else if (ecart < 0) e.credit(acc.gainsChange, `Gain de change — ${label}`, -ecart);
        out.push(...e.done());
      });
    }

    // --- 8.9.0 : les soldes de départ des comptes de trésorerie. Sans eux, la banque du grand livre
    // ne dirait jamais le même chiffre que la page Trésorerie. La contrepartie va au report à
    // nouveau — c'est au comptable de dire ce que ce solde représentait (capital, résultats passés).
    if (want('ouverture')) {
      (data.accounts || []).forEach(a => {
        const montant = round3(Number(a.opening) || 0);
        if (!montant || !a.openingDate || !inPeriod(a.openingDate, period && period.from, period && period.to)) return;
        const e = entrySet({ date: a.openingDate, journal: 'AN', piece: 'OUVERTURE', tiers: '', tiersId: '', source: 'ouverture', docId: a.id, currency: cur });
        const compte = a.kind === 'caisse' ? acc.caisse : acc.banque;
        e.debit(compte, `Solde de départ — ${a.name || 'compte'}`, montant);
        e.credit(acc.reportANouveau, `Solde de départ — ${a.name || 'compte'}`, montant);
        out.push(...e.done());
      });
      // Le stock de départ des articles (10.14.0) : de la marchandise déjà là avant les premiers
      // achats enregistrés. Elle entre au bilan contre le report à nouveau, jamais au résultat.
      inventaireComptable(data, opts.todayIso).departs.forEach(x => {
        if (!inPeriod(x.date, period && period.from, period && period.to)) return;
        const e = entrySet({ date: x.date, journal: 'AN', piece: 'OUVERTURE-STOCK', tiers: '', tiersId: '', source: 'ouverture', docId: 'stock-' + x.date, currency: cur });
        e.debit(acc.stocks, 'Stock de départ des articles', x.montant);
        e.credit(acc.reportANouveau, 'Stock de départ des articles', x.montant);
        out.push(...e.done());
      });
      // Le crédit de TVA saisi à la main pour une année (3.1.0) : la déclaration de janvier le
      // reprend, donc le compte 4366 doit le porter, sinon il finirait créditeur de ce montant.
      // Seulement pour une année dont SkanFact ne connaît pas l'année d'avant (10.14.0) : sinon le
      // report est CALCULÉ, et le 4366 le porte déjà par ses à-nouveaux — l'écrire ici le doublerait.
      Object.keys(data.vatCarryIn || {}).forEach(y => {
        const montant = round3(Number(data.vatCarryIn[y]) || 0);
        const d = `${y}-01-01`;
        if (!montant || !/^\d{4}$/.test(y) || !inPeriod(d, period && period.from, period && period.to)) return;
        if (reportTvaDebut(data, company, y).source !== 'saisi') return;
        const e = entrySet({ date: d, journal: 'AN', piece: `OUVERTURE-TVA-${y}`, tiers: '', tiersId: '', source: 'ouverture', docId: 'tva-' + y, currency: cur });
        e.debit(acc.tvaDeductible, `Crédit de TVA reporté de ${Number(y) - 1}`, montant);
        e.credit(acc.reportANouveau, `Crédit de TVA reporté de ${Number(y) - 1}`, montant);
        out.push(...e.done());
      });
    }

    // --- 8.9.0 : les mouvements libres de trésorerie. Un salaire réglé, un impôt payé, un apport,
    // des frais bancaires : ils sortaient de la banque sur la page Trésorerie et n'existaient dans
    // aucune écriture — la banque du grand livre était fausse de ce montant-là.
    if (want('tresorerie')) {
      const bulletins = moisAvecBulletin(data);
      (data.movements || []).forEach(m => {
        const montant = round3(Math.abs(Number(m.amount) || 0));
        if (!montant || !inPeriod(m.date, period && period.from, period && period.to)) return;
        const nature = (MOVE_KINDS.find(k => k[0] === m.kind) || [null, 'Mouvement'])[1];
        // Un virement entre deux comptes de l'entreprise (10.14.0) : le compte d'arrivée EST la
        // contrepartie — une banque qui alimente la caisse s'écrit 54 au débit, 532 au crédit. Un côté
        // supprimé (10.14.1) laisse l'autre à ce que son relevé dit, contre le compte d'attente.
        const cotes = virementCotes(data, m);
        if (cotes && cotes.neutre) return;
        const nomDe = id => ((data.accounts || []).find(a => a.id === id) || {}).name || 'un autre compte';
        if (cotes && !cotes.depart && cotes.vers) {
          const jv = journalDeCompte(data, acc, cotes.vers, m.method, m.date);
          const e = entrySet({ date: m.date, journal: jv.journal, piece: m.reference || nature, tiers: '', tiersId: '', source: 'mouvement', docId: m.id, currency: cur });
          const label = m.label || `Virement vers ${nomDe(cotes.vers)} (compte de départ supprimé)`;
          e.debit(jv.compte, label, montant); e.credit(acc.attente, label, montant);
          out.push(...e.done());
          return;
        }
        const j = journalDeCompte(data, acc, cotes ? cotes.depart : m.accountId, m.method, m.date);
        const vers = cotes ? cotes.vers : '';
        const jVers = vers ? journalDeCompte(data, acc, vers, m.method, m.date) : null;
        // Les deux côtés d'un virement déjà dans leurs soldes de départ : rien ne bouge, rien ne s'écrit.
        if (j.avantDepart && jVers && jVers.avantDepart) return;
        const choisi = m.kind !== 'virement' ? String(m.compte || '').trim() : '';
        // (1.390.345) Le client ou le fournisseur nommé au compte collectif : son compte auxiliaire, et l'écriture le nomme.
        const duTiers = !jVers && m.tiersId && (choisi === acc.clients || choisi === acc.fournisseurs);
        const contrepartie = jVers ? jVers.compte
          : duTiers ? (choisi === acc.clients ? cptClient(m.tiersId) : cptFourn(m.tiersId))
            : choisi || acc[compteDuMouvement(data, m, bulletins)];
        const e = entrySet({ date: m.date, journal: j.journal, piece: (opts.paieEnTotaux && m.kind === 'salaire' ? '' : m.reference) || nature, tiers: duTiers ? m.tiers || '' : '', tiersId: duTiers ? m.tiersId : '', source: 'mouvement', docId: m.id, currency: cur });
        const label = (opts.paieEnTotaux && m.kind === 'salaire' ? '' : m.label) || (vers ? `Virement vers ${nomDe(vers)}` : nature);
        const interets = vers ? 0 : interetsDeLEcheance(m);
        if (moveSign(m.kind) > 0) { e.debit(j.compte, label, montant); e.credit(contrepartie, label, montant); }
        else if (interets) {
          // Le capital à la contrepartie, les intérêts en charge : une seule pièce, comme la ligne du relevé.
          e.debit(contrepartie, label, round3(montant - interets));
          e.debit(acc.interets, `${label} — intérêts`, interets);
          e.credit(j.compte, label, montant);
        } else { e.debit(contrepartie, label, montant); e.credit(j.compte, label, montant); }
        out.push(...e.done());
      });
    }

    // --- paie : un bulletin = une écriture, avec la copie du calcul remise au salarié
    if (want('paie')) {
      const salaries = opts.paieEnTotaux ? (data.employees || []).map(x => ({ ...x, name: '' })) : data.employees || [];
      (data.payslips || [])
        .filter(s => inPeriod(payslipDate(s), period && period.from, period && period.to))
        .forEach(s => {
          const emp = salaries.find(x => x.id === s.employeeId) || {};
          const c = s.computed || computePayslip(emp, s, payrollSettings(data));
          const d = payslipDate(s);
          const e = entrySet({ date: d, journal: 'PAIE', piece: `PAIE-${s.year}-${String(s.month).padStart(2, '0')}`, tiers: emp.name || '', source: 'bulletin', docId: s.id, currency: cur });
          const label = `Salaire ${emp.name || ''} ${MONTHS_FR[Number(s.month) - 1] || ''} ${s.year}`;
          e.debit(acc.salairesBruts, label, c.gross);
          e.debit(acc.chargesPatronales, `Charges patronales — ${emp.name || ''}`, round3(c.cnssEmployer + c.accident));
          // 9.0.0 : TFP et FOPROLOS, une charge (661) et une dette envers l'État (4335) — sur la
          // copie figée du bulletin : un bulletin d'avant n'en porte pas, et n'en gagne pas.
          e.debit(acc.taxesSalaires, `TFP et FOPROLOS — ${emp.name || ''}`, round3((c.tfp || 0) + (c.foprolos || 0)));
          e.credit(acc.tfpFoprolos, `TFP et FOPROLOS à payer — ${emp.name || ''}`, round3((c.tfp || 0) + (c.foprolos || 0)));
          e.credit(acc.cnss, `CNSS — ${emp.name || ''}`, round3(c.cnssEmployee + c.cnssEmployer + c.accident));
          e.credit(acc.irpp, `IRPP et contribution sociale — ${emp.name || ''}`, round3(c.irpp + c.css));
          // Les retenues diverses (remboursement d'avance) restent dues à l'entreprise : elles
          // diminuent le net versé. À VÉRIFIER : compte d'avance au personnel si le cabinet en tient un.
          e.credit(acc.personnel, label, round3(c.net + c.otherDeductions));
          out.push(...e.done());
        });
      // 8.9.0 : le bulletin RÉGLÉ. La dette envers le salarié s'éteint, l'argent sort — c'est le
      // mouvement que la Trésorerie montrait depuis la 5.0.0 sans qu'aucune écriture ne le porte.
      (data.payslips || [])
        .filter(s => s.paidDate && inPeriod(s.paidDate, period && period.from, period && period.to))
        .forEach(s => {
          const emp = salaries.find(x => x.id === s.employeeId) || {};
          const net = round3(((s.computed || {}).net) || 0);
          if (!net) return;
          const j = journalDeCompte(data, acc, s.accountId, s.method, s.paidDate);
          const e = entrySet({ date: s.paidDate, journal: j.journal, piece: `PAIE-${s.year}-${String(s.month).padStart(2, '0')}`, tiers: emp.name || '', tiersId: '', source: 'salaire', docId: s.id, currency: cur });
          const label = `Paiement salaire ${emp.name || ''} ${MONTHS_FR[Number(s.month) - 1] || ''} ${s.year}`;
          e.debit(acc.personnel, label, net);
          e.credit(j.compte, label, net);
          out.push(...e.done());
        });
      // 10.14.0 : l'AVANCE versée. Elle débite le 425 : les retenues des bulletins suivants (portées
      // au crédit avec le net, plus haut) la soldent mois après mois, et le 425 revient à ce qui est
      // encore dû. Sans elle, le 425 gardait les retenues pour toujours et la banque ne voyait
      // jamais partir l'argent. À VÉRIFIER : un compte d'avances au personnel distinct si le
      // cabinet en tient un.
      (data.advances || [])
        .filter(a => inPeriod(a.date, period && period.from, period && period.to))
        .forEach(a => {
          const montant = round3(Number(a.amount) || 0);
          if (!montant) return;
          const emp = salaries.find(x => x.id === a.employeeId) || {};
          const j = journalDeCompte(data, acc, a.accountId, a.method, a.date);
          const e = entrySet({ date: a.date, journal: j.journal, piece: `AVANCE-${a.date || ''}`, tiers: emp.name || '', tiersId: '', source: 'avance', docId: a.id, currency: cur });
          const label = `Avance sur salaire ${emp.name || ''}`.trim();
          e.debit(acc.personnel, label, montant);
          e.credit(j.compte, label, montant);
          out.push(...e.done());
        });
      // (plateforme) 1.228.0 — la déclaration sociale PAYÉE éteint la dette que les bulletins ont créée : la CNSS du
      // trimestre débite le compte de la CNSS ; les retenues et taxes d'un mois débitent l'IRPP et la solidarité d'un côté,
      // la TFP et le FOPROLOS de l'autre, selon les parts figées au paiement. La banque (ou la caisse) au crédit : le même
      // montant que la ligne de trésorerie (deux chemins, un chiffre).
      (data.socialFilings || [])
        .filter(f => f.paidDate && Number(f.amount) && inPeriod(f.paidDate, period && period.from, period && period.to))
        .forEach(f => {
          const montant = round3(Number(f.amount) || 0);
          const j = journalDeCompte(data, acc, f.accountId, f.method, f.paidDate);
          const cnss = /^cnss-/.test(f.id);
          const e = entrySet({ date: f.paidDate, journal: j.journal, piece: String(f.id).toUpperCase(), tiers: cnss ? 'CNSS' : 'Recette des finances', tiersId: '', source: 'social', docId: f.id, currency: cur });
          const label = f.label || 'Déclaration sociale';
          if (cnss) e.debit(acc.cnss, label, montant);
          else {
            const parts = f.parts && typeof f.parts === 'object' ? f.parts : {};
            const tfp = round3(Math.min(montant, Number(parts.tfp) || 0));
            if (tfp) e.debit(acc.tfpFoprolos, `${label} — TFP et FOPROLOS`, tfp);
            if (round3(montant - tfp)) e.debit(acc.irpp, `${label} — IRPP et solidarité`, round3(montant - tfp));
          }
          e.credit(j.compte, label, montant);
          out.push(...e.done());
        });
      // (plateforme) 1.230.0 — le VERSEMENT au créancier d'une saisie sur salaire. Le bulletin a porté la retenue au crédit
      // du 425 avec le net ; le versement l'en retire, et la banque (ou la caisse) bouge comme la ligne de trésorerie.
      // À VÉRIFIER avec le comptable : un compte d'oppositions sur salaires distinct du 425 si le cabinet en tient un.
      salaries.forEach(emp => (Array.isArray(emp.saisies) ? emp.saisies : []).forEach(x => (x.versements || [])
        .filter(v => v.date && Number(v.amount) && inPeriod(v.date, period && period.from, period && period.to))
        .forEach(v => {
          const montant = round3(Number(v.amount) || 0);
          const j = journalDeCompte(data, acc, v.accountId, v.method, v.date);
          const e = entrySet({ date: v.date, journal: j.journal, piece: `SAISIE-${v.date}`, tiers: String(x.creancier || '').trim() || 'Créancier', tiersId: '', source: 'saisie', docId: x.id, currency: cur });
          const label = `Saisie sur salaire ${emp.name || ''}`.trim();
          e.debit(acc.personnel, label, montant);
          e.credit(j.compte, label, montant);
          out.push(...e.done());
        })));
    }

    // --- 8.9.0 : la déclaration mensuelle. À la fin de chaque mois écoulé, la TVA collectée se
    // solde contre la déductible (report compris), et le net à payer — timbres et retenues opérées
    // avec lui, c'est le même formulaire — va au 4365. Un crédit reste au débit du 4366 : c'est lui
    // que la déclaration suivante reprend, exactement comme `vatChain`.
    if (want('declarations')) {
      const t = opts.todayIso || today();
      const annees = new Set();
      const noter = d => { if (d && /^\d{4}/.test(d)) annees.add(d.slice(0, 4)); };
      (data.documents || []).forEach(d => noter(d.date)); (data.purchases || []).forEach(p => noter(p.date));
      // Seules les années que la période touche : calculer les autres ne servait qu'à jeter leurs
      // écritures — soixante-douze déclarations pour en garder une (10.14.0). Le report de l'année
      // d'avant, lui, vient de `reportTvaDebut`, qui ne rend qu'un chiffre.
      const y0 = period && period.from ? period.from.slice(0, 4) : '', y1 = period && period.to ? period.to.slice(0, 4) : '';
      [...annees].sort().filter(y => (!y0 || y >= y0) && (!y1 || y <= y1)).forEach(y => {
        vatChain(data, company, y).forEach(m => {
          const dernier = `${m.month}-${pad2(daysInMonth(Number(y), Number(m.month.slice(5, 7))))}`;
          if (dernier >= t || !inPeriod(dernier, period && period.from, period && period.to)) return;
          // Un mois dont la seule pièce est un avoir fournisseur n'a rien collecté, et pourtant il
          // DOIT (10.14.1) : l'avoir reprend de la TVA déjà déduite (déductible négative), la chaîne
          // annonce une TVA à reverser, et sans cette écriture le 4366 restait créditeur pour
          // toujours pendant que le 4365 ignorait ce qu'on devait.
          if (!m.collected && !m.stamps && !m.withheldOnBuys && !m.toPay && !m.fodec) return;
          const e = entrySet({ date: dernier, journal: 'OD', piece: `TVA-${m.month}`, tiers: '', tiersId: '', source: 'declaration', docId: 'tva-' + m.month, currency: cur });
          const label = `Déclaration mensuelle ${m.label} ${y}`;
          e.debit(acc.tvaCollectee, `TVA collectée — ${label}`, m.collected);
          e.debit(acc.timbre, `Timbres fiscaux — ${label}`, m.stamps);
          e.debit(acc.rsOperee, `Retenues à la source opérées — ${label}`, m.withheldOnBuys);
          // (1.390.108, revue du 30/11, FISC-2) La FODEC collectée se solde avec la déclaration du mois, comme le timbre : le
          // 4369 restait créditeur pour toujours, et « À déclarer » l'oubliait. À VÉRIFIER : la ligne du formulaire.
          e.debit(acc.fodec, `FODEC collectée — ${label}`, m.fodec || 0);
          e.credit(acc.tvaDeductible, `TVA déductible imputée — ${label}`, round3(m.collected - m.toPay));
          e.credit(acc.tvaAPayer, `Net à payer — ${label}`, round3(m.toPay + m.stamps + m.withheldOnBuys + (m.fodec || 0)));
          out.push(...e.done());
        });
      });
    }

    // --- 8.9.0 : les opérations diverses saisies à la main. Le comptable les demandait en
    // premier ; elles sont enregistrées telles quelles, après avoir été refusées si elles ne
    // tombaient pas juste (`odValide`).
    if (want('od')) {
      (data.ecrituresOD || [])
        .filter(od => inPeriod(od.date, period && period.from, period && period.to))
        .forEach(od => {
          const e = entrySet({ date: od.date, journal: od.journal || 'OD', piece: od.piece || '', tiers: '', tiersId: '', source: 'od', docId: od.id, currency: cur });
          (od.lignes || []).forEach(l => {
            // (1.390.342) Le tiers choisi sur une ligne 411/401 : par son identifiant, comme une facture ou un règlement.
            const t = { tiers: l.tiers || '', ...(l.tiersId ? { tiersId: l.tiersId } : {}) };
            // (1.390.344) Au compte collectif nu, son compte auxiliaire quand l'entreprise en tient (le serveur : `compteDuTiersV10`).
            const cpt = String(l.compte || '').trim();
            const compte = l.tiersId && cpt === acc.clients ? cptClient(l.tiersId) : l.tiersId && cpt === acc.fournisseurs ? cptFourn(l.tiersId) : l.compte;
            if (Number(l.debit) > 0) e.debit(compte, l.label || od.label || '', Number(l.debit), t);
            if (Number(l.credit) > 0) e.credit(compte, l.label || od.label || '', Number(l.credit), t);
          });
          out.push(...e.done());
        });
    }

    // --- 9.0.0 : les immobilisations. La dotation de chaque exercice s'écrit au 31 décembre (ou au
    // jour de la sortie), jamais avant : c'est une écriture d'inventaire. Un bien saisi à la main
    // (acheté avant SkanFact) entre à sa valeur brute contre le report à nouveau, sinon le 28
    // s'amortirait sur un 22 qui n'existe pas. Une cession sort le bien : l'amortissement cumulé
    // et la valeur nette comptable s'annulent contre la valeur brute ; le PRIX, lui, arrive par la
    // facture ou par un mouvement « autre entrée » avec la contrepartie 775.
    if (want('amortissements')) {
      const t = opts.todayIso || today();
      (data.assets || []).forEach(a => {
        const brut = round3(Number(a.amount) || 0);
        if (!brut || !a.date) return;
        // (1.364.0, bout en bout 31) Un bien en service depuis une période déjà clôturée s'enregistre quand même : son
        // entrée dans les livres se date au premier jour ouvert (`entreeLe`, figé sur la fiche), et les dotations des
        // exercices finis avant ce jour entrent avec lui, contre le report à nouveau. Rien ne bouge dans un mois clôturé.
        const entree = entreeDuBien(a);
        const dis = a.disposal && a.disposal.date ? a.disposal.date : '';
        const anterieurs = amortissementsAnterieurs(a).montant;
        if ((!a.purchaseId || anterieurs) && inPeriod(entree, period && period.from, period && period.to)) {
          const e = entrySet({ date: entree, journal: 'OD', piece: 'IMMO', tiers: '', tiersId: '', source: 'immobilisation', docId: a.id, currency: cur });
          if (!a.purchaseId) e.debit(acc.immobilisations, `Entrée — ${a.label || 'immobilisation'} (saisie à la main)`, brut);
          if (anterieurs) e.credit(acc.amortissements, `Amortissements antérieurs — ${a.label || 'immobilisation'}`, anterieurs);
          const rn = round3((a.purchaseId ? 0 : brut) - anterieurs);
          if (rn > 0) e.credit(acc.reportANouveau, `Entrée — ${a.label || 'immobilisation'} (saisie à la main)`, rn);
          else if (rn < 0) e.debit(acc.reportANouveau, `Amortissements antérieurs — ${a.label || 'immobilisation'}`, -rn);
          out.push(...e.done());
        }
        assetSchedule(a).forEach(r => {
          if (dis && Number(dis.slice(0, 4)) < r.year) return;
          if (anterieurs && `${r.year}-12-31` < entree && !(dis && Number(dis.slice(0, 4)) === r.year)) return;
          const d = dis && Number(dis.slice(0, 4)) === r.year ? dis : `${r.year}-12-31`;
          const annuity = dis && Number(dis.slice(0, 4)) === r.year ? assetYear(a, r.year).annuity : r.annuity;
          if (!annuity || d >= t || !inPeriod(d, period && period.from, period && period.to)) return;
          const e = entrySet({ date: d, journal: 'OD', piece: `AMORT-${r.year}`, tiers: '', tiersId: '', source: 'amortissement', docId: a.id, currency: cur });
          e.debit(acc.dotations, `Dotation ${r.year} — ${a.label || ''}`, annuity);
          e.credit(acc.amortissements, `Amortissement ${r.year} — ${a.label || ''}`, annuity);
          out.push(...e.done());
        });
        if (dis && dis < t && inPeriod(dis, period && period.from, period && period.to)) {
          const cumul = assetCumulated(a, dis);
          const e = entrySet({ date: dis, journal: 'OD', piece: 'CESSION', tiers: '', tiersId: '', source: 'cession', docId: a.id, currency: cur });
          e.debit(acc.amortissements, `Sortie — ${a.label || ''} : amortissements repris`, cumul);
          e.debit(acc.vncCedee, `Sortie — ${a.label || ''} : valeur nette comptable`, round3(brut - cumul));
          e.credit(acc.immobilisations, `Sortie — ${a.label || ''} : valeur brute`, brut);
          out.push(...e.done());
        }
      });
    }

    // --- 10.14.0 : l'inventaire du 31 décembre. Une écriture d'inventaire, comme la dotation :
    // au 31 décembre d'un exercice TERMINÉ, jamais avant (voir `inventaireComptable`).
    if (want('inventaire')) {
      const inv = inventaireComptable(data, opts.todayIso), dedans = d => inPeriod(d, period && period.from, period && period.to);
      inv.variations.forEach(v => {
        if (!dedans(v.date)) return;
        const e = entrySet({ date: v.date, journal: 'OD', piece: `INVENTAIRE-${v.annee}`, tiers: '', tiersId: '', source: 'inventaire', docId: 'inv-' + v.annee, currency: cur });
        const lib = `Stock au 31/12/${v.annee} : ${money(v.valeur)}${v.enRoute > 0.0005 ? `, et ${money(v.enRoute)} facturés encore en route` : ''}`;
        if (v.montant > 0) { e.debit(acc.stocks, lib, v.montant); e.credit(acc.variationStocks, `Variation des stocks ${v.annee}`, v.montant); }
        else { e.debit(acc.variationStocks, `Variation des stocks ${v.annee}`, -v.montant); e.credit(acc.stocks, lib, -v.montant); }
        out.push(...e.done());
      });
      // (1.390.470) Reçu sans facture : la charge et la dette au 31 décembre, contre-passées au 1er janvier, quand la vraie facture prend sa place.
      inv.nonParvenues.forEach(n => [n.date, n.reprise].forEach((date, i) => {
        if (!dedans(date)) return;
        const e = entrySet({ date, journal: 'OD', piece: `FNP-${n.annee}`, tiers: '', tiersId: '', source: 'inventaire', docId: `fnp-${n.annee}`, currency: cur });
        const lib = i ? `Reprise des factures non parvenues de ${n.annee}` : `Marchandise reçue sans facture au 31/12/${n.annee}`, nom = x => ((data.suppliers || []).find(f => f.id === x.tiersId) || {}).name || 'fournisseur';
        if (i) e.credit(acc.achatsStock, lib, n.total); else e.debit(acc.achatsStock, lib, n.total);
        n.lignes.forEach(x => e[i ? 'debit' : 'credit'](acc.facturesNonParvenues, `${i ? 'Reprise, facture' : 'Facture'} non parvenue — ${nom(x)}`, x.montant));
        out.push(...e.done());
      }));
    }

    // --- 9.0.0 : les à-nouveaux. Au 1er janvier de chaque exercice, une pièce AN rouvre chaque
    // compte de bilan avec son solde de la veille, et porte au compte de résultat le net des
    // charges et produits de TOUT ce qui précède — c'est ainsi que les classes 6 et 7 repartent de
    // zéro. Elle se calcule sur les écritures réelles seules (jamais sur les AN précédentes) : le
    // solde d'un compte de bilan persiste, celui des comptes de gestion se cumule au résultat.
    if (want('anouveaux')) {
      const dates = [];
      const noter = d => { if (d && /^\d{4}-\d{2}-\d{2}/.test(d)) dates.push(d.slice(0, 10)); };
      (data.documents || []).forEach(d => noter(d.date)); (data.purchases || []).forEach(p => noter(p.date));
      (data.movements || []).forEach(m => noter(m.date)); (data.accounts || []).forEach(a => noter(a.openingDate));
      (data.assets || []).forEach(a => noter(entreeDuBien(a))); (data.payslips || []).forEach(s => noter(payslipDate(s)));
      (data.ecrituresOD || []).forEach(o => noter(o.date));
      // (1.390.401) Le stock aussi : saisi au 31 décembre, ou reçu en décembre sans sa facture, avant la première pièce de janvier,
      // il n'était pas repris au 1er janvier, et le bilan de l'année perdait sa valeur.
      const inv = inventaireComptable(data, opts.todayIso);
      inv.departs.concat(inv.variations).forEach(x => noter(x.date));
      if (dates.length) {
        const premiere = Number(dates.sort()[0].slice(0, 4));
        const derniere = Number(String((period && period.to) || (opts.todayIso || today())).slice(0, 4));
        const sansAN = SECTIONS_ECRITURES.filter(s => s !== 'anouveaux');
        for (let y = premiere + 1; y <= derniere; y++) {
          const d = `${y}-01-01`;
          if (!inPeriod(d, period && period.from, period && period.to)) continue;
          const reelles = journalEntries(data, company, { from: '', to: `${y - 1}-12-31` }, { ...opts, sections: sansAN });
          const soldes = {};
          // 10.14.0 — les comptes de TIERS rouvrent pièce par pièce (« à-nouveaux détaillés »). Un
          // seul solde global du 411 perdait le fil : une facture de décembre réglée en janvier
          // arrivait dans l'exercice suivant par son seul règlement, lettré à une facture que
          // l'exercice ne voyait plus. Le lettrage le comptait réglé pendant que le compte le
          // comptait dû — « le reste ouvert n'est pas le solde du compte », et un « lettrage faux »
          // accusé sur une saisie juste. C'est l'exemple sur cinq ans qui l'a montré : sur treize
          // mois, aucune facture ne traversait un 31 décembre. Chaque ligne rouvre avec son tiers,
          // son rôle et sa LETTRE ; le total par compte ne change pas d'un millime.
          const tiersSoldes = {};
          let net = 0;
          reelles.forEach(e => {
            const v = round3(e.debit - e.credit);
            if (compteDeGestion(e.account)) net = round3(net + v);
            else if (e.role === 'clients' || e.role === 'fournisseurs') {
              // Une pièce lettrée rouvre seule, avec sa lettre ; le non-lettré se résume par tiers
              // (la même règle que le Cabinet, `Compta.anouveauxDe`).
              const k = `${e.account}|${e.role}|${e.tiersId || e.tiers || ''}|${e.lettre ? 'L:' + e.lettre : 'N'}`;
              const t = tiersSoldes[k] = tiersSoldes[k] || { account: e.account, role: e.role, tiersId: e.tiersId || '', tiers: e.tiers || '', lettre: e.lettre || '', piece: e.lettre ? (e.piece || '') : '', v: 0 };
              t.v = round3(t.v + v);
            } else soldes[e.account] = round3((soldes[e.account] || 0) + v);
          });
          const e = entrySet({ date: d, journal: 'AN', piece: `AN-${y}`, tiers: '', tiersId: '', source: 'anouveau', docId: 'an-' + y, currency: cur });
          Object.keys(soldes).sort().forEach(k => {
            if (!soldes[k]) return;
            const label = `À-nouveau ${y} — ${accountLabel(data, k)}`;
            if (soldes[k] > 0) e.debit(k, label, soldes[k]); else e.credit(k, label, -soldes[k]);
          });
          Object.keys(tiersSoldes).sort().forEach(k => {
            const t = tiersSoldes[k];
            if (!t.v) return;
            const label = `À-nouveau ${y} — ${t.tiers || accountLabel(data, t.account)} — ${t.lettre ? (t.piece || t.lettre) : 'non lettré'}`;
            const extra = { role: t.role, tiersId: t.tiersId, tiers: t.tiers, lettre: t.lettre };
            if (t.v > 0) e.debit(t.account, label, t.v, extra); else e.credit(t.account, label, -t.v, extra);
          });
          // Un net positif = les charges dépassent les produits : une perte, au débit du résultat.
          if (net > 0) e.debit(acc.resultat, `Résultat des exercices antérieurs (perte)`, net);
          else if (net < 0) e.credit(acc.resultat, `Résultat des exercices antérieurs (bénéfice)`, -net);
          out.push(...e.done());
        }
      }
    }

    return (opts.paieEnTotaux ? paieEnTotaux(out) : out).sort((a, b) => (a.date || '').localeCompare(b.date || '')
      || (a.journal || '').localeCompare(b.journal || '')
      || TRI_NUMERIQUE.compare((a.piece || ''), b.piece || ''));
  }
  // (1.390.394) Les écritures que lit un comptable dont le mandat ne comprend pas la paie (`opts.paieEnTotaux`) : les lignes de
  // la paie d'une même pièce, d'un même compte et d'un même libellé (déjà sans nom) n'en font qu'une, leur total. Comme le
  // livre que le serveur écrit au cabinet : mêmes pièces, mêmes numéros, mêmes soldes, jamais un salarié.
  function paieEnTotaux(entries) {
    const out = [], lignes = {};
    entries.forEach(e => {
      if (!['bulletin', 'salaire', 'avance', 'saisie'].includes(e.source)) { out.push(e); return; }
      const label = e.label.replace(/\s*—\s*$/, '').replace(/\s+/g, ' ').trim();
      const cle = [e.source, e.date, e.journal, e.piece, e.account, e.debit ? 'D' : 'C', label].join('|');
      const l = lignes[cle];
      if (!l) { out.push(lignes[cle] = { ...e, label, tiers: '', docId: e.piece }); return; }
      l.debit = round3(l.debit + e.debit); l.credit = round3(l.credit + e.credit);
    });
    return out;
  }
  const SECTIONS_ECRITURES = ['ventes', 'achats', 'encaissements', 'reglements', 'ouverture', 'tresorerie', 'paie', 'declarations', 'od', 'amortissements', 'inventaire', 'anouveaux'];

  // Le contrôle qu'un comptable fait en premier : est-ce que ça tombe juste ? Pièce par pièce, et
  // en tout. Une pièce déséquilibrée serait refusée à l'import de son logiciel.
  // L'équilibre d'un jeu d'écritures, et la balance par compte. Les deux vivent dans `compta.js`
  // depuis la 9.1.0 : elles ne prennent que des LIGNES, donc elles servent aussi au cabinet, qui
  // n'a pas de `data`. Réexportées ici à l'identique — aucun appelant n'a changé.
  const entriesBalance = Compta.entriesBalance;
  // 9.8.0 — le dossier de clôture reçu du cabinet se valide avec la MÊME fonction que celle qui l'a
  // écrit : deux lectures du même format finiraient par ne plus accepter la même chose.
  const clotureValide = Compta.clotureValide;
  const entriesByAccount = Compta.entriesByAccount;

  const entryCsvColumns = () => ([
    { key: 'numero', label: 'N°' },
    { key: 'date', label: 'Date', type: 'date' }, { key: 'journal', label: 'Journal' },
    { key: 'piece', label: 'Pièce' }, { key: 'account', label: 'Compte' }, { key: 'tiers', label: 'Tiers' },
    { key: 'label', label: 'Libellé' },
    { key: 'debit', label: 'Débit', type: 'money' }, { key: 'credit', label: 'Crédit', type: 'money' },
    { key: 'lettre', label: 'Lettrage' }, { key: 'currency', label: 'Devise' }
  ]);

  // ---------- le livre-journal (8.9.0) ----------
  //
  // « Écriture comptable dans le journal », le second terme du comptable : chaque pièce porte un
  // numéro CONTINU dans l'exercice, et rien ne peut manquer entre deux numéros. Les écritures étant
  // déduites des pièces, le numéro l'est aussi : une pièce datée en arrière dans un mois OUVERT
  // décale les suivantes — c'est exactement pour ça qu'on clôture (6.0.0) : sur un mois clos, plus
  // rien ne bouge, donc plus aucun numéro. La règle est écrite à l'écran.
  function numerosDuJournal(data, company, year, opts) {
    const y = String(year).slice(0, 4);
    const tout = journalEntries(data, company, { from: `${y}-01-01`, to: `${y}-12-31` }, opts);
    const nums = {};
    let n = 0;
    tout.forEach(e => { const k = `${e.journal}|${e.piece}|${e.date}`; if (!nums[k]) nums[k] = ++n; });
    return { nums, dernier: n };
  }
  const cleDePiece = e => `${e.journal}|${e.piece}|${e.date}`;
  // Les écritures de la période, numérotées dans l'exercice de son premier jour.
  function livreJournal(data, company, period, opts) {
    const y = String((period && period.from) || today()).slice(0, 4);
    const { nums } = numerosDuJournal(data, company, y, opts);
    return journalEntries(data, company, period, opts).map(e => ({ ...e, numero: nums[cleDePiece(e)] || 0, exercice: y }));
  }

  // Le fichier des écritures (FEC, H3) de la période : le livre-journal, numéroté dans l'exercice,
  // passé au constructeur partagé (`Compta.fichierFec`). Ce que l'entreprise sait et que le
  // constructeur ne sait pas lui est prêté ici : le nom de chaque compte (le plan réglé), le compte
  // auxiliaire d'un tiers (411 + son code figé, 8.8.0), la devise (trois décimales pour le dinar).
  // `ValidDate` porte la date de la pièce : SkanFact ne VALIDE pas une écriture, il la déduit d'une
  // pièce émise — et le fichier le dit (`provisoire`) tant qu'un mois de la période n'est pas clôturé,
  // parce que les numéros d'un mois ouvert peuvent encore bouger (8.9.0).
  function fecEntreprise(data, company, period, opts) {
    const acc = chartAccounts(data);
    const codesC = codesAuxiliaires((data && data.clients) || []);
    const codesF = codesAuxiliaires((data && data.suppliers) || []);
    const lignes = livreJournal(data, company, period, opts || {});
    const r = Compta.fichierFec(lignes, {
      identifiant: (company && company.matricule) || '',
      fin: period && period.to,
      decimales: decimalsFor(company && company.currency),
      nomJournal: journalLabel,
      nomCompte: (account, l) => accountLabel(data, account, l.tiers),
      aux: l => {
        if (!l.tiersId || (l.role !== 'clients' && l.role !== 'fournisseurs')) return null;
        const code = (l.role === 'clients' ? codesC : codesF)[l.tiersId];
        if (!code) return null;
        const col = l.role === 'clients' ? acc.clients : acc.fournisseurs;
        return { num: String(l.account || '').length > col.length ? String(l.account) : col + code, lib: l.tiers || '' };
      }
    });
    const clos = closedUntil(data);
    r.provisoire = !!(r.au && (!clos || r.au > clos));
    return r;
  }

  // Le journal centralisateur : mois par mois, journal par journal, le total débit et crédit.
  // C'est le récapitulatif que le livre-journal coté et paraphé reprend.
  function journalCentralisateur(data, company, year, opts) {
    const y = String(year).slice(0, 4);
    const tout = journalEntries(data, company, { from: `${y}-01-01`, to: `${y}-12-31` }, opts);
    const codes = ENTRY_JOURNALS.map(j => j[0]).filter(c => tout.some(e => e.journal === c));
    tout.forEach(e => { if (e.journal && !codes.includes(e.journal)) codes.push(e.journal); });
    const mois = [];
    for (let m = 1; m <= 12; m++) {
      const mm = `${y}-${pad2(m)}`;
      const du = tout.filter(e => (e.date || '').slice(0, 7) === mm);
      const par = {};
      const pieces = new Set();
      codes.forEach(c => { par[c] = { debit: 0, credit: 0, pieces: 0 }; });
      const vues = {};
      du.forEach(e => {
        const p = par[e.journal]; p.debit = round3(p.debit + e.debit); p.credit = round3(p.credit + e.credit);
        const k = cleDePiece(e); if (!vues[k]) { vues[k] = true; p.pieces++; pieces.add(k); }
      });
      mois.push({ month: mm, label: MONTHS_FR[m - 1], par, debit: round3(du.reduce((s, e) => s + e.debit, 0)), credit: round3(du.reduce((s, e) => s + e.credit, 0)), pieces: pieces.size });
    }
    const totaux = {};
    codes.forEach(c => { totaux[c] = { debit: round3(mois.reduce((s, m) => s + m.par[c].debit, 0)), credit: round3(mois.reduce((s, m) => s + m.par[c].credit, 0)), pieces: mois.reduce((s, m) => s + m.par[c].pieces, 0) }; });
    return {
      year: y, journaux: codes.map(c => ({ code: c, label: journalLabel(c) })), mois, totaux,
      debit: round3(mois.reduce((s, m) => s + m.debit, 0)), credit: round3(mois.reduce((s, m) => s + m.credit, 0)),
      pieces: mois.reduce((s, m) => s + m.pieces, 0)
    };
  }

  // ---- les opérations diverses saisies à la main ----
  // Une OD est la seule écriture que l'utilisateur ÉCRIT. Elle n'entre qu'équilibrée : c'est la
  // règle de la partie double, et un logiciel qui accepterait un déséquilibre livrerait une
  // comptabilité fausse au comptable.
  // Le refus dit ses montants comme l'écran (10.14.1, M-05) : « Débit 1250.500 » se lit mille
  // deux cent cinquante mille. La devise est celle de la société (`company`), le dinar sans elle.
  function odValide(od, company) {
    const erreurs = [];
    const lignes = (od && Array.isArray(od.lignes) ? od.lignes : []).filter(l => l && (String(l.compte || '').trim() || Number(l.debit) || Number(l.credit)));
    if (!od || !/^\d{4}-\d{2}-\d{2}$/.test(String(od.date || ''))) erreurs.push('La date manque.');
    if (!String((od && od.label) || '').trim()) erreurs.push('Le libellé manque : c\'est lui qui dira au comptable de quoi il s\'agit.');
    if (lignes.length < 2) erreurs.push('Une écriture a au moins deux lignes : un compte au débit, un compte au crédit.');
    lignes.forEach((l, i) => {
      const compte = String(l.compte || '').trim();
      if (!/^\d{1,12}$/.test(compte)) erreurs.push(`Ligne ${i + 1} : le compte doit être un numéro.`);
      const d = Number(l.debit) || 0, c = Number(l.credit) || 0;
      if (d < 0 || c < 0) erreurs.push(`Ligne ${i + 1} : un montant négatif change de colonne, il ne garde pas son signe.`);
      if (d && c) erreurs.push(`Ligne ${i + 1} : une ligne va au débit OU au crédit, pas les deux.`);
      if (!d && !c) erreurs.push(`Ligne ${i + 1} : aucun montant.`);
    });
    const debit = round3(lignes.reduce((s, l) => s + (Number(l.debit) || 0), 0));
    const credit = round3(lignes.reduce((s, l) => s + (Number(l.credit) || 0), 0));
    if (lignes.length >= 2 && round3(debit - credit) !== 0) erreurs.push(`Débit ${money(debit, (company && company.currency) || 'DT')} ≠ crédit ${money(credit, (company && company.currency) || 'DT')} : l'écriture ne tombe pas juste.`);
    return { ok: !erreurs.length, erreurs, debit, credit, lignes };
  }
  // Le numéro de pièce d'une OD : OD-AAAA-NNN, continu dans l'année, jamais réutilisé.
  function odPiece(data, dateIso) {
    const y = String(dateIso || today()).slice(0, 4);
    const key = `od-${y}`;
    const existants = (data.ecrituresOD || []).map(o => String(o.piece || '')).filter(p => p.startsWith(`OD-${y}-`)).map(p => parseInt(p.split('-')[2], 10) || 0);
    const seq = Math.max(existants.length ? Math.max(...existants) : 0, Number((data.counters || {})[key]) || 0) + 1;
    if (!data.counters) data.counters = {};
    data.counters[key] = seq;
    return `OD-${y}-${String(seq).padStart(3, '0')}`;
  }
  // ---------- un prêt d'avant SkanFact (1.390.480, constat 57) ----------
  // On ne rembourse jamais plus qu'on n'a emprunté : quand les échéances notées dépassent ce que les livres connaissent du prêt, c'est qu'il date d'avant, et le bilan
  // l'écrivait en négatif (« − 310,000 »). `null` tant que tout va bien ; sinon ce qui manque, et le jour de la première échéance. Se lit dans les écritures, jamais
  // dans les seuls mouvements : un prêt repris par une opération diverse compte comme un « Prêt reçu ».
  function pretSansDepart(data, company, toIso) {
    const racine = String(chartAccounts(data).emprunts || '16').slice(0, 2);
    const L = journalEntries(data, company, { from: '', to: toIso || today() }, { sections: ['tresorerie', 'od'] }).filter(e => String(e.account).startsWith(racine));
    const manque = round3(L.reduce((s, e) => s + (Number(e.debit) || 0) - (Number(e.credit) || 0), 0));
    return manque > 0.0005 ? { manque, depuis: L.filter(e => Number(e.debit) > 0).map(e => e.date).sort()[0] } : null;
  }
  // Ce qu'il restait à rembourser le jour où SkanFact commence : une opération diverse, au compte des emprunts contre le report à nouveau, comme le solde de départ d'un
  // compte en banque (À VÉRIFIER avec le comptable : lui sait ce que ce prêt avait payé). Refuse ce que les échéances déjà notées démentent.
  function reprendreUnPret(data, company, f, todayIso) {
    const t = todayIso || today(), cur = (company && company.currency) || 'DT', montant = round3(Number(f && f.montant) || 0), date = String((f && f.date) || ''), vu = pretSansDepart(data, company, t);
    if (!(montant > 0)) return { refus: 'Écris ce qu\'il te restait à rembourser, en chiffres : par exemple 9 500,000.', champ: 'montant' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { refus: 'Choisis le jour de ce montant.', champ: 'date' };
    if (date > t) return { refus: 'Ce jour est à venir : c\'est ce qu\'il te restait à rembourser avant aujourd\'hui.', champ: 'date' };
    if (vu && date > vu.depuis) return { refus: `Ta première échéance notée ici est du ${fmtDate(vu.depuis)} : dis ce qu'il te restait à rembourser avant elle.`, champ: 'date' };
    if (vu && montant < vu.manque - 0.0005) return { refus: `Tu as déjà remboursé ${money(vu.manque, cur)} depuis : il te restait au moins cette somme.`, champ: 'montant' };
    const acc = chartAccounts(data), label = `${String((f && f.nom) || '').trim() || 'Prêt d\'avant SkanFact'} : ce qu'il restait à rembourser`;
    const od = { id: uid(), date, piece: odPiece(data, date), journal: 'OD', label, pretAvant: true,
      lignes: [{ compte: acc.reportANouveau, label, debit: montant, credit: 0 }, { compte: acc.emprunts, label, debit: 0, credit: montant }] };
    if (!Array.isArray(data.ecrituresOD)) data.ecrituresOD = [];
    data.ecrituresOD.push(od);
    return { od, reste: round3(montant - (vu ? vu.manque : 0)) };
  }
  // Les comptes qu'on propose à la saisie d'une OD : ceux déjà mouvementés, puis le plan.
  // 10.14.1 (PERF-01) — dans un LOT, et sans les à-nouveaux. La liste demandait toutes les écritures
  // de toute l'histoire HORS lot : chaque facture relisait tous les avoirs pour son lettrage, et les
  // à-nouveaux recalculaient, pour chaque exercice, tout ce qui le précède. Mesuré sur dix factures
  // par mois : six secondes pour sept ans, quinze et demie pour dix — au-delà des douze secondes du
  // chien de garde, qui rechargeait la page sur « + Opération diverse ». Un à-nouveau ne rouvre que
  // des comptes que les écritures réelles ont déjà mouvementés, sauf le RÉSULTAT, où il porte le net
  // des exercices passés : il se compte à part, par la règle de la section des à-nouveaux.
  function comptesProposes(data, company) { return enLot(() => comptesProposesCalcul(data, company)); }
  function comptesProposesCalcul(data, company) {
    const vus = {};
    const reelles = journalEntries(data, company, { from: '', to: '' }, { sections: SECTIONS_ECRITURES.filter(s => s !== 'anouveaux') });
    reelles.forEach(e => { if (e.account && !vus[e.account]) vus[e.account] = accountLabel(data, e.account, e.role ? e.tiers : ''); });
    const resultat = chartAccounts(data).resultat;
    if (resultat && !vus[resultat] && resultatRouvert(reelles)) vus[resultat] = accountLabel(data, resultat, '');
    const out = Object.keys(vus).sort().map(n => ({ compte: n, label: vus[n], utilise: true }));
    PLAN_COMPTABLE.forEach(([n, l]) => { if (n.length >= 2 && !vus[n]) out.push({ compte: n, label: l, utilise: false }); });
    return out;
  }
  // Le compte de résultat est-il rouvert par un à-nouveau ? La section des à-nouveaux en pose un au
  // 1er janvier de chaque exercice jusqu'à l'année en cours, et y porte le net de gestion de TOUT ce
  // qui précède quand il n'est pas nul. Les écritures arrivent triées par date : il suffit de lire ce
  // net à chaque fin d'exercice passé.
  function resultatRouvert(reelles) {
    const cette = Number(today().slice(0, 4));
    let net = 0, an = null;
    for (const e of reelles) {
      const y = Number(String(e.date || '').slice(0, 4));
      if (!(y > 1900)) continue;
      if (an !== null && y !== an && an < cette && net) return true;
      an = y;
      if (compteDeGestion(e.account)) net = round3(net + round3(e.debit - e.credit));
    }
    return an !== null && an < cette && !!net;
  }

  // ---- le lettrage ----
  // Rapprocher chaque règlement de sa facture, tiers par tiers. Les paiements sont déjà rattachés
  // aux pièces : le lettrage n'est pas une saisie, c'est une LECTURE — ce qui est soldé porte sa
  // lettre, ce qui reste ouvert est listé avec son reste.
  function lettrage(data, company, role, todayIso) {
    const t = todayIso || today();
    const clients = role !== 'fournisseurs';
    const liste = clients ? (data.clients || []) : (data.suppliers || []);
    const nom = id => (liste.find(x => x.id === id) || {}).name || '';
    const acc = chartAccounts(data);
    const codes = auxiliairesActifs(data) ? codesAuxiliaires(liste) : {};
    const base = clients ? acc.clients : acc.fournisseurs;
    const by = {};
    const tiersDe = id => (by[id] = by[id] || { tiersId: id, tiers: nom(id) || '(sans tiers)', account: id && codes[id] ? base + codes[id] : base, lettrees: 0, ouverts: [], reste: 0 });
    if (clients) {
      (data.documents || []).filter(d => d.type === 'facture' && d.status !== 'brouillon' && d.status !== 'annulée' && d.number).forEach(d => {
        const b = invoiceBalance(d, data, company);
        const r = tiersDe(d.clientId || '');
        // Un trop-perçu est ouvert, au crédit du client (10.14.0) : c'est le jumeau de l'avoir
        // fournisseur de la 10.2.0. Ne regarder que les restes positifs faisait dire au lettrage un
        // chiffre différent du 411, sur la même donnée.
        // Une ligne s'ADDITIONNE (10.14.0) : Montant − Avoirs − Réglé = Reste. Un trop-perçu s'affichait
        // « 3 685 − 3 685 = −1 005 » — l'avoir, invisible, faisait la différence. Chaque montant
        // est celui que le 411 porte : la facture et ses règlements à son taux, un avoir au taux de
        // la facture (l'écart de change est écrit à part), ou à son propre taux s'il est dans une
        // autre devise.
        // En BRUT (10.14.0), comme le 401 : le 411 porte ce que la pièce vaut, retenue comprise,
        // jusqu'à l'encaissement ; chaque encaissement le solde de ce que le client verse plus la
        // retenue qu'il garde pour l'État, et un avoir posé après règle aussi sa régularisation.
        const rs = retenueSubie(d, data, company);
        const brut = round3(b.totals.netToPay + b.totals.withholding);
        const montant = round3(toBase(d, brut, company));
        // Chaque morceau arrondi comme l'écriture l'arrondit : un millime d'écart sur une facture en
        // devise, et le lettrage ne retombe plus sur le 411.
        const avoirs = round3(b.credits.reduce((x, a) => { const ta = computeTotals(a, company);
          return x + toBase(d, montantDansDeviseDe(a, round3(ta.netToPay + ta.withholding), d, company), company) + toBase(d, rs.ajustements[a.id] || 0, company); }, 0));
        const regle = round3((d.payments || []).reduce((x, p, i) => x + toBase(d, Number(p.amount) || 0, company) + (effetAVenir(p, t) ? 0 : toBase(d, rs.parts[cleReglement(p, i)] || 0, company)), 0));
        const reste = round3(montant - avoirs - regle);
        if (Math.abs(reste) <= 0.0005) { r.lettrees++; return; }
        r.ouverts.push({ id: d.id, piece: d.number, date: d.date, echeance: d.dueDate || '', montant, avoirs, regle, reste, retard: reste > 0 && !!(d.dueDate && d.dueDate < t) });
        r.reste = round3(r.reste + reste);
      });
      // Un avoir LIBRE — rattaché à aucune facture — est une somme due au client : le 411 la porte au
      // crédit, le relevé aussi. Un avoir rattaché est déjà dans le reste de sa facture.
      // En brut, comme le 411 : la retenue qu'il porte ne naîtra qu'au règlement qui l'emploiera.
      (data.documents || []).filter(d => d.type === 'avoir' && !d.creditOf && d.status !== 'brouillon' && d.status !== 'annulée' && d.number).forEach(d => {
        const net = round3(toBase(d, computeTotals(d, company).totalTTC, company));
        if (net <= 0.0005) return;
        const r = tiersDe(d.clientId || '');
        r.ouverts.push({ id: d.id, piece: d.number, date: d.date, echeance: '', montant: -net, avoirs: 0, regle: 0, reste: -net, retard: false });
        r.reste = round3(r.reste - net);
      });
    } else {
      (data.purchases || []).forEach(p => {
        const b = purchaseBalance(p, company, data);
        const r = tiersDe(p.supplierId || '');
        // Un avoir non imputé laisse le fournisseur DÉBITEUR : son reste est négatif, et il est
        // tout aussi ouvert qu'une facture impayée (10.2.0). Ne regarder que les restes positifs
        // faisait dire au lettrage un chiffre différent du solde du 401, sur la même donnée.
        // (1.390.491) Une traite remise, pas encore échue : la retenue qu'elle opérera est encore au compte du fournisseur.
        const rs = retenueDesReglements(p, company, data), aRetenir = p.kind !== 'avoir' && (p.payments || []).some((y, i) => effetAVenir(y, t) && (rs.parts[cleReglement(y, i)] || 0) > 0.0005);
        if (Math.abs(b.remaining) <= 0.0005 && !aRetenir) { if ((p.payments || []).length) r.lettrees++; return; }
        // En dinars, comme la branche des clients : le lettrage se confronte au solde du 401, qui est
        // en monnaie de la société depuis la 10.1.0. Une facture de 1 190 € restait 1 190 ici.
        // Montant − Avoirs et acomptes − Réglé = Reste, comme côté clients (10.14.0). Un avoir non
        // imputé porte un montant NÉGATIF — c'est un crédit — et ce que le fournisseur en a
        // remboursé est un « réglé » négatif : l'argent est rentré.
        // En BRUT (10.14.0) : la retenue à la source naît au règlement, donc le 401 porte ce que la
        // pièce doit — retenue comprise — jusqu'au paiement, et chaque règlement le solde de ce
        // qu'il verse plus la retenue qu'il garde pour l'État.
        const sens = p.kind === 'avoir' ? -1 : 1;
        const brut = round3(b.totals.netToPay + b.totals.withholding);
        const montant = round3(sens * toBase(p, brut, company));
        // Chaque pièce rattachée et sa régularisation de retenue, chaque règlement et sa part : arrondis
        // un par un, comme l'écriture les arrondit.
        const avoirs = (p.kind === 'avoir' || p.kind === 'acompte') ? 0 : round3(piecesLieesAchat(data, p.id).reduce((x, a) =>
          x + toBase(p, montantDansDeviseDe(a, imputationAchat(a, company).brut, p, company), company) + toBase(p, rs.ajustements[a.id] || 0, company), 0));
        const regle = round3(sens * (p.payments || []).reduce((x, y, i) => x + toBase(p, Number(y.amount) || 0, company) + (p.kind !== 'avoir' && effetAVenir(y, t) ? 0 : toBase(p, rs.parts[cleReglement(y, i)] || 0, company)), 0));
        const reste = round3(montant - avoirs - regle);
        r.ouverts.push({ id: p.id, piece: referenceAchat(p, data), date: p.date, echeance: p.dueDate || '', montant, avoirs, regle, reste, retard: reste > 0 && !!(p.dueDate && p.dueDate < t) });
        r.reste = round3(r.reste + reste);
      });
    }
    const rows = Object.keys(by).map(k => by[k]).filter(r => r.lettrees || r.ouverts.length)
      .map(r => ({ ...r, ouverts: r.ouverts.sort((a, b) => (a.date || '').localeCompare(b.date || '')) }))
      .sort((a, b) => b.reste - a.reste || a.tiers.localeCompare(b.tiers));
    return { role: clients ? 'clients' : 'fournisseurs', rows, reste: round3(rows.reduce((s, r) => s + r.reste, 0)), ouverts: rows.reduce((s, r) => s + r.ouverts.length, 0), lettrees: rows.reduce((s, r) => s + r.lettrees, 0) };
  }
  // ---------- l'exercice (9.0.0) ----------

  // L'état de rapprochement bancaire, tel qu'on le présente : on part du solde du RELEVÉ, on ajoute
  // ce que SkanFact a encaissé et que la banque n'a pas encore crédité, on retire ce que SkanFact a
  // payé et que la banque n'a pas encore débité — et l'on doit retomber sur le solde comptable.
  // L'écart, s'il en reste un, est une pièce qui manque d'un côté.
  function etatRapprochement(data, company, accountId, toIso) {
    const r = reconciliation(data, company, accountId, toIso);
    if (!r) return null;
    const pending = r.moves.filter(m => !m.reconciled);
    const entrees = pending.filter(m => m.amount > 0);
    const sorties = pending.filter(m => m.amount < 0);
    const totalEntrees = round3(entrees.reduce((s, m) => s + m.amount, 0));
    const totalSorties = round3(-sorties.reduce((s, m) => s + m.amount, 0));
    const theorique = r.statement == null ? null : round3(r.statement + totalEntrees - totalSorties);
    return {
      ...r, entrees, sorties, totalEntrees, totalSorties, theorique,
      ecart: theorique == null ? null : round3(r.balance - theorique),
      date: toIso || today()
    };
  }

  // Les états financiers simplifiés : bilan et état de résultat, déduits de la balance de
  // l'exercice. Une présentation d'ensemble (actifs non courants nets, stocks, créances,
  // trésorerie ; capitaux, dettes), PAS la liasse NCT 01 — c'est le cabinet qui l'établit. Ce qui est
  // garanti : actif = passif, et le résultat du bilan est celui de l'état de résultat.
  function etatsFinanciers(data, company, year, toIso, opts) {
    const y = String(year).slice(0, 4);
    const to = toIso && toIso.slice(0, 4) === y ? toIso : `${y}-12-31`;
    const b = balanceGenerale(data, company, { from: `${y}-01-01`, to }, opts);
    const rows = b.rows.filter(r => r.solde);
    const acc = chartAccounts(data);
    const ligne = r => ({ account: r.account, label: r.label, montant: r.solde });
    // Le rangement vit dans compta.js, partagé avec le Cabinet (10.14.0) : deux copies avaient la
    // même faute (un emprunt compté dans les capitaux propres), et une copie corrigée seule aurait
    // fait dire deux bilans au client et à son comptable.
    const { actif, passif, produits, charges } = Compta.groupesDesEtats(rows,
      (r, montant) => ({ account: r.account, label: r.label, montant }), r => r.account === acc.amortissements);
    const resultat = round3(produits.total - charges.total);
    const totalActif = round3(actif.reduce((s, g) => s + g.total, 0));
    const totalPassif = round3(passif.reduce((s, g) => s + g.total, 0) + resultat);
    const enCours = to < `${y}-12-31`, stock = enCours ? stockEnValeur(data, to) : null;
    return {
      year: y, to, actif, passif, produits, charges, resultat, totalActif, totalPassif,
      equilibre: round3(totalActif - totalPassif) === 0,
      // Ce que la dotation de l'exercice en cours attend : elle ne s'écrit qu'au 31 décembre — sauf
      // celle d'un bien cédé, déjà passée au jour de la sortie, qu'on ne compte donc pas deux fois.
      dotationEnAttente: to < `${y}-12-31` ? round3(Math.max(0, depreciationFor(data, { from: `${y}-01-01`, to }) - charges.lignes.filter(l => l.account === acc.dotations).reduce((s, l) => s + l.montant, 0))) : 0,
      // Le stock suit le même calendrier (10.14.0) : le 37 porte le dernier inventaire, la page
      // Stock ce qui est sur l'étagère AUJOURD'HUI. En cours d'année, l'écart est la variation que
      // l'inventaire du 31 décembre écrira — et que le résultat simplifié compte déjà.
      variationStockEnAttente: enCours ? round3(stock.valeur + stock.enRoute - (actif[2] ? actif[2].total : 0)) : 0,
      // (1.390.470) Ce qui est reçu sans facture : sa charge ne s'écrira qu'au 31 décembre, si la facture n'est pas arrivée d'ici là.
      enRoute: stock ? stock.enRoute : 0,
      nonParvenuesEnAttente: enCours ? round3([...stock.sansFacture.values()].reduce((s, n) => s + n, 0)) : 0,
      lignes: rows.map(ligne)
    };
  }
  const etatsCsvRows = e => [].concat(
    ...e.actif.map(g => g.lignes.map(l => ({ etat: 'Bilan — actif', groupe: g.titre, account: l.account, label: l.label, montant: l.montant }))),
    ...e.passif.map(g => g.lignes.map(l => ({ etat: 'Bilan — passif', groupe: g.titre, account: l.account, label: l.label, montant: l.montant }))),
    [{ etat: 'Bilan — passif', groupe: 'Résultat de l\'exercice', account: '', label: 'Résultat de l\'exercice', montant: e.resultat }],
    e.produits.lignes.map(l => ({ etat: 'État de résultat', groupe: 'Produits', account: l.account, label: l.label, montant: l.montant })),
    e.charges.lignes.map(l => ({ etat: 'État de résultat', groupe: 'Charges', account: l.account, label: l.label, montant: l.montant }))
  );
  const etatsCsvColumns = () => ([{ key: 'etat', label: 'État' }, { key: 'groupe', label: 'Rubrique' }, { key: 'account', label: 'Compte' }, { key: 'label', label: 'Intitulé' }, { key: 'montant', label: 'Montant', type: 'money' }]);

  const centralisateurCsvColumns = journaux => ([{ key: 'label', label: 'Mois' }]
    .concat(journaux.flatMap(j => [{ key: `${j.code}_d`, label: `${j.code} débit`, type: 'money' }, { key: `${j.code}_c`, label: `${j.code} crédit`, type: 'money' }]))
    .concat([{ key: 'debit', label: 'Total débit', type: 'money' }, { key: 'credit', label: 'Total crédit', type: 'money' }, { key: 'pieces', label: 'Pièces' }]));
  const centralisateurRows = c => c.mois.map(m => { const o = { label: m.label, debit: m.debit, credit: m.credit, pieces: m.pieces }; c.journaux.forEach(j => { o[`${j.code}_d`] = m.par[j.code].debit; o[`${j.code}_c`] = m.par[j.code].credit; }); return o; });

  // ---------- le grand livre et la balance (8.8.0) ----------
  //
  // Les deux documents qu'un cabinet tire en premier pour contrôler un dossier — et les deux termes
  // que le comptable de Skander a nommés : « mouvement de compte » (le grand livre : chaque compte,
  // ses lignes une à une, le solde qui avance) et la balance (tous les comptes, ouverture,
  // mouvements, soldes, et des totaux qui doivent tomber juste).
  //
  // Le SOLDE D'OUVERTURE d'une période est ce que le compte portait la veille du premier jour :
  // - les classes 1 à 5 (bilan) traversent les exercices : tout ce qui précède compte ;
  // - les classes 6 et 7 (gestion) repartent de zéro au 1er janvier : ce qui précède l'exercice ne
  //   compte pas dans le compte lui-même, mais son solde net (produits − charges des exercices
  //   passés) est porté au compte de résultat — sinon la balance d'ouverture ne tomberait pas juste.
  // C'est exactement ce que fait une écriture d'à-nouveau ; elle est ici DÉDUITE, pas saisie.
  function debutExercice(iso) { return `${String(iso || today()).slice(0, 4)}-01-01`; }

  // Les soldes de tous les comptes la veille de `period.from` : { compte → solde signé (D > 0) }.
  // Depuis la 9.0.0 la pièce d'à-nouveau du 1er janvier porte elle-même le passé (comptes de bilan
  // rouverts, résultat des exercices antérieurs) : l'ouverture d'une période se lit donc depuis le
  // début de son exercice, à-nouveau compris — jamais plus loin, sinon le passé compterait deux fois.
  function soldesOuverture(data, company, period, opts) {
    const from = period && period.from;
    if (!from) return {};
    const exo = debutExercice(from);
    if (from <= exo) return {};
    const avant = journalEntries(data, company, { from: exo, to: addDays(from, -1) }, opts);
    const out = {};
    avant.forEach(e => { out[e.account] = round3((out[e.account] || 0) + e.debit - e.credit); });
    Object.keys(out).forEach(k => { if (!out[k]) delete out[k]; });
    return out;
  }

  // La balance générale : une ligne par compte — solde d'ouverture, mouvements de la période,
  // solde de clôture — chacun rangé dans SA colonne (débiteur ou créditeur, jamais un signe).
  // `equilibree` est vrai quand les trois paires de totaux tombent juste : c'est le contrôle que le
  // comptable fait en premier, et la seule affirmation que cette page garantit.
  function balanceGenerale(data, company, period, opts) {
    const entries = journalEntries(data, company, period, opts);
    const ouv = soldesOuverture(data, company, period, opts);
    const by = {};
    const row = k => (by[k] = by[k] || { account: k, ouverture: 0, debit: 0, credit: 0, lignes: 0, tiers: '' });
    Object.keys(ouv).forEach(k => { row(k).ouverture = ouv[k]; });
    entries.forEach(e => {
      const r = row(e.account);
      r.debit = round3(r.debit + e.debit); r.credit = round3(r.credit + e.credit); r.lignes++;
      if (e.role && e.tiers && !r.tiers) r.tiers = e.tiers;
    });
    const rows = Object.keys(by).sort().map(k => {
      const r = by[k];
      const solde = round3(r.ouverture + r.debit - r.credit);
      return {
        ...r, label: accountLabel(data, k, r.tiers), classe: classeDe(k),
        ouvertureD: r.ouverture > 0 ? r.ouverture : 0, ouvertureC: r.ouverture < 0 ? round3(-r.ouverture) : 0,
        solde, soldeD: solde > 0 ? solde : 0, soldeC: solde < 0 ? round3(-solde) : 0
      };
    });
    const sum = f => round3(rows.reduce((s, r) => s + f(r), 0));
    const totals = {
      ouvertureD: sum(r => r.ouvertureD), ouvertureC: sum(r => r.ouvertureC),
      debit: sum(r => r.debit), credit: sum(r => r.credit),
      soldeD: sum(r => r.soldeD), soldeC: sum(r => r.soldeC)
    };
    const equilibree = round3(totals.ouvertureD - totals.ouvertureC) === 0
      && round3(totals.debit - totals.credit) === 0 && round3(totals.soldeD - totals.soldeC) === 0;
    return { rows, totals, equilibree, period };
  }

  // Le grand livre : pour chaque compte, ses mouvements un par un et le solde qui avance.
  // `opts.compte` limite à un compte (ou à un préfixe : « 4 » donne tous les tiers).
  function grandLivre(data, company, period, opts) {
    opts = opts || {};
    const filtre = String(opts.compte || '');
    const entries = journalEntries(data, company, period, opts);
    const ouv = soldesOuverture(data, company, period, opts);
    const comptes = {};
    const get = k => (comptes[k] = comptes[k] || { account: k, ouverture: ouv[k] || 0, lignes: [], debit: 0, credit: 0, tiers: '' });
    Object.keys(ouv).forEach(k => { if (!filtre || k.startsWith(filtre)) get(k); });
    entries.forEach(e => {
      if (filtre && !e.account.startsWith(filtre)) return;
      const c = get(e.account);
      c.lignes.push(e);
      if (e.role && e.tiers && !c.tiers) c.tiers = e.tiers;
    });
    const out = Object.keys(comptes).sort().map(k => {
      const c = comptes[k];
      let solde = c.ouverture;
      c.lignes.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.journal || '').localeCompare(b.journal || '') || TRI_NUMERIQUE.compare((a.piece || ''), b.piece || ''));
      c.lignes = c.lignes.map(e => { solde = round3(solde + e.debit - e.credit); c.debit = round3(c.debit + e.debit); c.credit = round3(c.credit + e.credit); return { ...e, solde }; });
      return { ...c, label: accountLabel(data, k, c.tiers), classe: classeDe(k), solde };
    });
    return {
      comptes: out,
      debit: round3(out.reduce((s, c) => s + c.debit, 0)),
      credit: round3(out.reduce((s, c) => s + c.credit, 0)),
      lignes: out.reduce((s, c) => s + c.lignes.length, 0),
      period
    };
  }

  // La balance auxiliaire : un client ou un fournisseur par ligne, avec ce qu'il devait à
  // l'ouverture, ce qui a été facturé et réglé, et ce qui reste. Elle se lit sans comptes
  // auxiliaires (les lignes portent leur tiers), mais c'est avec eux que le cabinet la reconnaît.
  function balanceAuxiliaire(data, company, period, role, opts) {
    const liste = role === 'fournisseurs' ? (data.suppliers || []) : (data.clients || []);
    const nom = id => (liste.find(t => t.id === id) || {}).name || '';
    const acc = chartAccounts(data);
    const base = role === 'fournisseurs' ? acc.fournisseurs : acc.clients;
    const codes = auxiliairesActifs(data) ? codesAuxiliaires(liste) : {};
    const cle = e => e.tiersId || ('~' + (e.tiers || ''));
    const by = {};
    const row = e => {
      const k = cle(e);
      return by[k] = by[k] || { tiersId: e.tiersId || '', tiers: e.tiers || nom(e.tiersId) || '(sans tiers)', account: e.tiersId && codes[e.tiersId] ? base + codes[e.tiersId] : base, ouverture: 0, debit: 0, credit: 0, lignes: 0 };
    };
    // L'ouverture se lit depuis le début de l'EXERCICE, à-nouveau compris — jamais depuis le début
    // du temps. Depuis la 10.14.0 la pièce AN rouvre chaque tiers avec son rôle : lue avec les
    // écritures réelles des années passées, elle compterait chaque client une fois par exercice
    // traversé (la règle de `soldesOuverture`, 9.0.0, que cette fonction n'appliquait pas).
    const exo = debutExercice(period.from);
    if (period.from && period.from > exo) {
      journalEntries(data, company, { from: exo, to: addDays(period.from, -1) }, opts).forEach(e => {
        if (e.role !== role) return;
        const r = row(e); r.ouverture = round3(r.ouverture + e.debit - e.credit);
      });
    }
    journalEntries(data, company, period, opts).forEach(e => {
      if (e.role !== role) return;
      const r = row(e); r.debit = round3(r.debit + e.debit); r.credit = round3(r.credit + e.credit); r.lignes++;
    });
    const rows = Object.keys(by).map(k => by[k]).map(r => {
      const solde = round3(r.ouverture + r.debit - r.credit);
      return { ...r, solde, ouvertureD: r.ouverture > 0 ? r.ouverture : 0, ouvertureC: r.ouverture < 0 ? round3(-r.ouverture) : 0, soldeD: solde > 0 ? solde : 0, soldeC: solde < 0 ? round3(-solde) : 0 };
    }).filter(r => r.ouverture || r.debit || r.credit).sort((a, b) => a.account.localeCompare(b.account) || a.tiers.localeCompare(b.tiers));
    const sum = f => round3(rows.reduce((s, r) => s + f(r), 0));
    return {
      role, rows,
      totals: { ouvertureD: sum(r => r.ouvertureD), ouvertureC: sum(r => r.ouvertureC), debit: sum(r => r.debit), credit: sum(r => r.credit), soldeD: sum(r => r.soldeD), soldeC: sum(r => r.soldeC) }
    };
  }

  const balanceCsvColumns = () => ([
    { key: 'account', label: 'Compte' }, { key: 'label', label: 'Intitulé' },
    { key: 'ouvertureD', label: 'Ouverture débit', type: 'money' }, { key: 'ouvertureC', label: 'Ouverture crédit', type: 'money' },
    { key: 'debit', label: 'Mouvements débit', type: 'money' }, { key: 'credit', label: 'Mouvements crédit', type: 'money' },
    { key: 'soldeD', label: 'Solde débiteur', type: 'money' }, { key: 'soldeC', label: 'Solde créditeur', type: 'money' }
  ]);
  const balanceAuxCsvColumns = () => ([
    { key: 'account', label: 'Compte' }, { key: 'tiers', label: 'Tiers' },
    { key: 'ouvertureD', label: 'Ouverture débit', type: 'money' }, { key: 'ouvertureC', label: 'Ouverture crédit', type: 'money' },
    { key: 'debit', label: 'Mouvements débit', type: 'money' }, { key: 'credit', label: 'Mouvements crédit', type: 'money' },
    { key: 'soldeD', label: 'Solde débiteur', type: 'money' }, { key: 'soldeC', label: 'Solde créditeur', type: 'money' }
  ]);
  // Le grand livre à plat : une ligne par mouvement, précédée du compte et suivie du solde progressif.
  function grandLivreRows(gl) {
    const out = [];
    gl.comptes.forEach(c => {
      out.push({ account: c.account, label: c.label, date: '', journal: '', piece: '', libelle: 'Solde d\'ouverture', debit: 0, credit: 0, solde: c.ouverture });
      c.lignes.forEach(e => out.push({ account: c.account, label: c.label, date: e.date, journal: e.journal, piece: e.piece, libelle: e.label, debit: e.debit, credit: e.credit, solde: e.solde }));
    });
    return out;
  }
  const grandLivreCsvColumns = () => ([
    { key: 'account', label: 'Compte' }, { key: 'label', label: 'Intitulé' }, { key: 'date', label: 'Date', type: 'date' },
    { key: 'journal', label: 'Journal' }, { key: 'piece', label: 'Pièce' }, { key: 'libelle', label: 'Libellé' },
    { key: 'debit', label: 'Débit', type: 'money' }, { key: 'credit', label: 'Crédit', type: 'money' }, { key: 'solde', label: 'Solde', type: 'money' }
  ]);

  // ---------- conversions entre documents (2.6.0) ----------
  // Ce qu'une pièce peut devenir. Le résultat est toujours un brouillon : rien n'est émis sans relecture.
  // Le chemin complet d'une vente de marchandise : devis → bon de commande → bon de livraison → facture.
  const CONVERSIONS = {
    devis: ['proforma', 'commande', 'livraison', 'contrat'],
    proforma: ['facture', 'livraison'],
    commande: ['livraison', 'proforma', 'facture'],
    livraison: ['facture'],
    facture: ['livraison'],
    contrat: [],
    avoir: []
  };
  const CONVERSION_LABELS = {
    proforma: 'Établir une proforma', commande: 'Enregistrer le bon de commande', livraison: 'Établir le bon de livraison',
    contrat: 'Rédiger le contrat à signer', facture: 'Facturer'
  };
  // Champs qui n'ont de sens que sur la pièce d'origine et ne doivent jamais suivre la conversion.
  const NOT_COPIED = ['payments', 'emails', 'reminders', 'remindAfter', 'withholdingCertificate', 'deposit',
    'settles', 'recurringId', 'creditOf', 'creditOfNumber', 'creditReason', 'attachments', 'clauses',
    // L'instant d'émission appartient à la pièce émise : une pièce tirée d'elle naît brouillon.
    'issuedTs', 'regimeTva',
    // Le jour où le client a signé ce papier-là (1.390.490) : la pièce qui en sort n'est pas signée.
    'signeLe',
    // Un ticket de caisse (10.15.0) : une pièce tirée de lui est une pièce ordinaire, pas un second ticket.
    'ticket', 'caisse',
    // La mention d'exonération de retenue se fige à l'émission (10.15.0, H7) : une pièce tirée d'une
    // facture émise se juge à SA date, pas avec l'attestation de l'autre.
    'exonerationRS',
    // (1.306.0) La réponse du client à un devis (quand, comment, pourquoi) et sa marque « modifié après l'envoi » sont les
    // siennes : une commande tirée d'un devis accepté ne porte pas son acceptation.
    'reponse', 'modifieApresEnvoi',
    // (1.390.391) « Je l'ai déjà remise » se note sur UNE facture : une pièce tirée d'elle n'a encore été remise à personne.
    'remiseLe',
    // (1.390.392) L'identité du jour de l'émission est celle de LA pièce émise.
    'identite',
    // Les bons de livraison qu'une facture regroupe (brique 86) sont les siens : une pièce tirée d'elle
    // n'en couvre aucun.
    'bonsLivraison'];

  // La retenue à la source proposée pour un client : la sienne s'il en a une (même 0 %), sinon celle
  // de la société. UNE règle pour l'éditeur (`clientWithholding`) et pour les conversions.
  function retenueDuClient(client, company) {
    if (client && client.withholdingRate != null && client.withholdingRate !== '') return Number(client.withholdingRate) || 0;
    return Number((company || {}).defaultWithholdingRate) || 0;
  }

  // `client` (10.14.1, MR-01) : une facture tirée d'une proforma, d'un bon de commande ou de
  // livraison naissait avec un timbre chez un client EXONÉRÉ, et sans la retenue du client quand
  // la pièce de départ n'en porte pas (un bon, un devis). « Facturer ce devis » les posait depuis
  // la 9.1.1 (`invoiceFromQuote`) ; « Transformer ▾ » non — deux chemins vers la même facture, deux
  // montants nets. La retenue d'une pièce qui en PORTE une (proforma) reste la sienne : c'est un
  // choix fait sur cette pièce, la conversion ne le défait pas.
  function convertDoc(doc, targetType, company, todayIso, client) {
    const date = todayIso || today();
    const PORTE_RETENUE = ['facture', 'avoir', 'proforma'];
    const copy = JSON.parse(JSON.stringify(doc));
    NOT_COPIED.forEach(k => { delete copy[k]; });
    if (copy.lines) copy.lines = sansTauxAvantExport(copy.lines);
    delete copy.fromQuoteId; delete copy.fromQuoteNumber;
    const days = delaiJours(targetType === 'devis' ? company.quoteValidityDays : company.paymentTermsDays, 30);
    const out = {
      ...copy, id: uid(), type: targetType, number: '', status: 'brouillon', date,
      // (1.379.6, issue 15 V-7) Une facture ou une proforma prend le délai de la fiche du client, s'il en a un.
      dueDate: ['facture', 'proforma'].includes(targetType) && client ? echeancePour(date, client, company) : ['facture', 'proforma', 'devis'].includes(targetType) ? addDays(date, Number(days) || 30) : '',
      createdAt: Date.now(), payments: [],
      applyStamp: targetType === 'facture' && !(client && client.stampExempt),
      withholdingRate: !PORTE_RETENUE.includes(targetType) ? 0
        : PORTE_RETENUE.includes(doc.type) ? (Number(doc.withholdingRate) || 0)
        : client ? retenueDuClient(client, company) : (Number(doc.withholdingRate) || 0),
      // d'où vient cette pièce : affiché sur le document, dans l'historique, et cliquable dans l'app
      fromDocId: doc.id, fromDocType: doc.type, fromDocNumber: doc.number || ''
    };
    // Le devis reste l'origine reconnue par la facturation (acompte, solde, tableau de bord) : on la garde.
    if (doc.type === 'devis' && targetType === 'facture') { out.fromQuoteId = doc.id; out.fromQuoteNumber = doc.number || ''; }
    else if (doc.fromQuoteId) { out.fromQuoteId = doc.fromQuoteId; out.fromQuoteNumber = doc.fromQuoteNumber || ''; }
    if (targetType === 'contrat') out.clauses = clausesDuContrat(out, company);
    if (targetType === 'livraison') out.hidePrices = true;   // un bon de livraison accompagne la marchandise : les prix n'ont rien à y faire
    if (doc.type === 'livraison' && targetType === 'facture') out.lines = (out.lines || []).map(l => (l && !l.noDiscount ? { ...l, fromBon: doc.number || '' } : l));
    else (out.lines || []).forEach(l => { if (l) delete l.fromBon; });
    return out;
  }

  // Les pièces issues d'une autre, dans l'ordre où elles ont été établies.
  // Tout ce qui pointe vers cette pièce. Supprimer un devis laissait des factures pointant vers un
  // identifiant qui n'existe plus : leur en-tête continuait d'annoncer « établie à partir du devis
  // DEV-2026-012 », et le lien de l'historique menait au tableau de bord. On ne refuse pas la
  // suppression — la pièce reste la propriété de son auteur — mais on NOMME ce qui va se rompre.
  function piecesLiees(data, doc) {
    if (!doc || !doc.id) return [];
    const out = [];
    (data.documents || []).forEach(d => {
      if (d.id === doc.id) return;
      let quoi = '';
      if (d.fromQuoteId === doc.id) quoi = d.deposit ? `acompte ${acompteDit(d.deposit, d.currency)}` : d.settles ? 'facture de solde' : 'facture du devis';
      else if (d.fromDocId === doc.id) quoi = 'issue de cette pièce';
      else if (d.type === 'facture' && Array.isArray(d.bonsLivraison) && d.bonsLivraison.some(b => b.id === doc.id)) quoi = 'facture de ce bon';
      else if (d.creditOf === doc.id) quoi = 'avoir sur cette facture';
      else if (d.settles && d.settles.quoteId === doc.id) quoi = 'facture de solde';
      if (quoi) out.push({ id: d.id, number: d.number || '(brouillon)', type: d.type, quoi });
    });
    return out.sort((a2, b2) => TRI_NUMERIQUE.compare((a2.number || ''), b2.number || ''));
  }

  function derivedDocs(doc, data) {
    if (!doc || !doc.id) return [];   // sans identifiant, `undefined === undefined` renverrait toute la base
    // Une facture de plusieurs bons de livraison (brique 86) est tirée de chacun d'eux.
    return (data.documents || []).filter(d => d.fromDocId === doc.id || (d.type === 'facture' && Array.isArray(d.bonsLivraison) && d.bonsLivraison.some(b => b.id === doc.id)))
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));
  }
  // Toutes les pièces d'une même vente, sauf celle-ci (10.12.0). `derivedDocs` ne voit que les
  // ENFANTS directs : un bon de livraison tiré d'une proforma déjà facturée proposait « Facturer »,
  // et le chantier l'était deux fois. On remonte à l'origine (une pièce transformée porte
  // `fromDocId`, une facture tirée d'un devis `fromQuoteId`, un acompte `deposit.quoteId`), puis on
  // redescend. Bornée : une chaîne corrompue (une boucle) ne doit jamais geler l'écran (5.2.3).
  function chaineDePieces(data, doc) {
    if (!doc || !doc.id) return [];
    const docs = data.documents || [];
    const parent = x => x.fromDocId || x.fromQuoteId || (x.deposit && x.deposit.quoteId) || '';
    const enfantDe = (x, id) => x.fromDocId === id || x.fromQuoteId === id || !!(x.deposit && x.deposit.quoteId === id)
      || (x.type === 'facture' && Array.isArray(x.bonsLivraison) && x.bonsLivraison.some(b => b.id === id));
    let racine = doc;
    for (let i = 0; i < 50; i++) { const p = parent(racine) && docs.find(x => x.id === parent(racine)); if (!p || p.id === doc.id) break; racine = p; }
    const vus = new Set([racine.id]); const file = [racine];
    while (file.length && vus.size < 1000) {
      const x = file.shift();
      docs.forEach(d => { if (d.id && !vus.has(d.id) && enfantDe(d, x.id)) { vus.add(d.id); file.push(d); } });
    }
    vus.add(doc.id);
    return docs.filter(d => vus.has(d.id) && d.id !== doc.id);
  }

  // ---------- les commandes fournisseurs et leurs réceptions (plateforme, brique 87 ; 14 § 3.2) ----------
  // La commande qu'on passe à un fournisseur (`data.supplierOrders`) et ses réceptions (`data.receptions`),
  // le miroir d'une commande client et de ses bons de livraison. Ce ne sont pas des pièces comptables :
  // elles ne vivent pas parmi les achats (la facture du fournisseur, elle, en est une). Une réception tirée
  // d'une commande reprend ce qui reste à recevoir, chaque ligne rattachée à la sienne (`ligneCommande`),
  // et UNE fonction compte ce qui est reçu : le statut de la commande, son panneau et la réception suivante
  // la lisent. Seule une réception VALIDÉE a reçu ; en brouillon, elle est « en préparation » ; annulée,
  // elle ne compte pas.
  // « demande » : une demande de prix (brique 89), avant de commander ; elle ne reçoit rien.
  const STATUTS_COMMANDE_FOURNISSEUR = ['demande', 'brouillon', 'envoyée', 'soldée', 'annulée'];
  // Le numéro suivant d'une liste qui n'est pas une pièce de vente (BCF-2026-001, BR-2026-001) : le plus
  // grand déjà porté ou le compteur, le plus grand des deux, plus un.
  function numeroSuivant(data, liste, prefixe, dateIso) {
    const annee = (dateIso || today()).slice(0, 4);
    const cle = `${prefixe}-${annee}`;
    data.counters = data.counters || {};
    const vus = (liste || []).filter(x => x.number && String(x.number).startsWith(`${prefixe}-${annee}-`)).map(x => parseInt(String(x.number).split('-')[2], 10) || 0);
    const n = Math.max(vus.length ? Math.max(...vus) : 0, data.counters[cle] || 0) + 1;
    data.counters[cle] = n;
    return `${prefixe}-${annee}-${String(n).padStart(3, '0')}`;
  }
  function receptionsDeCommande(data, commande) {
    if (!commande || !commande.id) return [];
    return (data.receptions || []).filter(r => r.orderId === commande.id && !/^annul/.test(r.status || ''))
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));
  }
  // (1.390.509 ; docs/commandes-fournisseurs.md, C12) Les factures rattachées à une commande sans réception entre les deux : chaque ligne dit de quelle ligne de commande elle
  // vient (`origine`). Commande par commande : l'achat, ce qu'il en facture, ce qui en est là, ce qui est en route, et le jour où sa marchandise est arrivée ('' : pas encore).
  // Une ligne hors stock suit le sort de sa facture : tant qu'on attend le reste, rien ne dit qu'elle est là.
  function facturesDeCommandes(data) {
    const calc = () => {
      const par = new Map(), notees = arriveesNotees(data);
      (data.purchases || []).forEach(p => {
        const liees = p.kind === 'avoir' || p.kind === 'acompte' ? [] : (p.lines || []).map((l, i) => ({ l, i })).filter(({ l }) => !l.recue && l.origine && l.origine.commande && Number(l.qty) > 0);
        if (!liees.length) return;
        const e = arriveeDeLAchat(data, p, notees), attendues = new Map((e ? e.lignes : []).map(x => [x.i, x])), jour = e ? (e.arrivees[0] || {}).date || '' : p.date || '';
        liees.forEach(({ l, i }) => {
          const a = attendues.get(i), qty = round3(Number(l.qty)), enRoute = a ? a.reste : e && e.reste > 0 ? qty : 0, id = l.origine.commande;
          if (!par.has(id)) par.set(id, []);
          par.get(id).push({ achat: p, ligne: l.origine.ligne, qty, recue: a ? a.recu : round3(qty - enRoute), enRoute, jour });
        });
      });
      return par;
    };
    return lot ? duLot(data, 'facturesDeCommandes', calc) : calc();
  }
  function suiviCommandeFournisseur(data, commande) {
    const lignes = ((commande && commande.lines) || []).map((l, i) => ({ i, label: l.label || '', unit: l.unit || '', commandee: round3(Number(l.qty) || 0), recue: 0, enPreparation: 0, facturee: 0, enRoute: 0 }));
    const receptions = receptionsDeCommande(data, commande);
    receptions.forEach(r => (r.lines || []).forEach(l => {
      const x = Number.isInteger(l.ligneCommande) ? lignes[l.ligneCommande] : null;
      if (!x) return;
      const q = round3(Number(l.qty) || 0);
      if (r.status === 'validée') x.recue = round3(x.recue + q);
      else if (r.status === 'brouillon') x.enPreparation = round3(x.enPreparation + q);
    }));
    // Ce qui est facturé ne s'attend plus sur la commande : il est là, ou il est en route, ou il ne viendra plus, et c'est sa facture qui le dit. Compté des deux
    // côtés, le conteneur s'annonçait deux fois, et l'article paraissait déjà commandé au double.
    lignes.forEach(x => { x.parReception = x.recue; });
    const liees = (commande && commande.id && facturesDeCommandes(data).get(commande.id)) || [];
    liees.forEach(f => {
      const x = lignes[f.ligne];
      if (x) Object.assign(x, { facturee: round3(x.facturee + f.qty), recue: round3(x.recue + f.recue), enRoute: round3(x.enRoute + f.enRoute) });
    });
    lignes.forEach(x => {
      x.reste = round3(Math.max(0, x.commandee - x.parReception - x.facturee));
      x.enPlus = round3(Math.max(0, x.recue - x.commandee));
      x.aProposer = round3(Math.max(0, x.commandee - x.parReception - x.facturee - x.enPreparation));
    });
    const utiles = lignes.filter(x => x.commandee > 0), arrive = lignes.some(x => x.recue > 0);
    const fini = utiles.length > 0 && utiles.every(x => !(x.reste > 0 || x.enRoute > 0));
    return {
      lignes, receptions, brouillons: receptions.filter(r => r.status === 'brouillon'), factures: [...new Set(liees.map(f => f.achat))],
      recue: fini && arrive, partielle: !fini && arrive, perdue: fini && !arrive,
      enRoute: lignes.some(x => x.enRoute > 0), aProposer: utiles.some(x => x.aProposer > 0)
    };
  }
  // (1.284.2, revue du Stock joué à la main) Ce qu'un article a déjà en commande chez les fournisseurs : le reste à
  // recevoir de chaque commande ouverte (brouillon, envoyée, reçue en partie), pas une demande de prix, pas une commande
  // soldée ou annulée. Sans lui, l'article commandé restait « à commander » et se commandait deux fois.
  function commandesEnCoursDeLArticle(data, itemId) {
    return enLot(() => (duLot(data, 'commandesEnCours', () => {
      const par = new Map();
      // Un article sur deux lignes n'arrive qu'une fois : une ligne par pièce, avec tout ce qu'elle en attend.
      const noter = (lignes, piece) => {
        const restes = new Map();
        lignes.forEach(({ itemId: id, reste }) => { if (id && reste > 0) restes.set(id, round3((restes.get(id) || 0) + reste)); });
        restes.forEach((reste, id) => par.set(id, (par.get(id) || []).concat({ ...piece, reste })));
      };
      (data.supplierOrders || []).forEach(o => {
        const st = o.status || 'brouillon';
        if (st === 'demande' || st === 'soldée' || /^annul/.test(st)) return;
        const suivi = suiviCommandeFournisseur(data, o);
        noter((o.lines || []).map((l, i) => ({ itemId: l.itemId, reste: suivi.lignes[i].reste })), { id: o.id, number: o.number || '', date: o.dueDate || '', brouillon: st === 'brouillon' });
      });
      // (1.390.508) Ce qui est déjà facturé et encore en route arrive aussi : une ligne par achat (`achat`), avec le jour annoncé.
      achatsEnRoute(data).forEach(x => noter(x.lignes, { id: x.achat.id, number: x.achat.number || '', date: x.attendueLe, brouillon: false, achat: true }));
      return par;
    }).get(itemId) || []).slice());
  }
  // Le statut d'une commande fournisseur : celui qu'on choisit, et, dès qu'elle a reçu quelque chose,
  // celui que disent ses réceptions (« reçue en partie », « reçue »). « Soldée » choisie à la main clôt une
  // commande dont le reste ne viendra pas ; « annulée » n'attend plus rien.
  function statutCommandeFournisseur(data, commande) {
    const st = (commande && commande.status) || 'brouillon';
    if (st === 'soldée' || /^annul/.test(st)) return st;
    const s = suiviCommandeFournisseur(data, commande);
    return s.recue ? 'reçue' : s.partielle ? 'partielle' : s.perdue ? 'soldée' : st;
  }
  // Le montant d'une commande pour l'accord d'un responsable (brique 114 ; 03 D11) : son total hors taxes, ramené
  // dans la devise de l'entreprise. Le serveur compare le même chiffre, avec ce code, au seuil de l'entreprise.
  function montantCommandeFournisseur(commande, company) {
    return toBase(commande, computeTotals(commande, company).netHT, company);
  }
  // (1.387.56, issue 13, ENTACHATS-11) Ce qu'une commande engage encore : le HT de ce qui reste à recevoir, en dinars. Une
  // commande reçue en partie n'engage plus ce qui est déjà arrivé (15 sacs reçus sur 40 : 25 restent engagés).
  function montantResteCommandeFournisseur(data, commande, company) {
    return toBase(commande, resteARecevoirHT(data, commande, company), company);
  }
  // Le même reste, dans la devise de la commande ; `enRoute` : avec ce qui est facturé et pas encore arrivé (une dette, qui ne s'engage plus, mais qu'on attend toujours).
  function resteARecevoirHT(data, commande, company, enRoute) {
    const s = suiviCommandeFournisseur(data, commande);
    const lines = (commande.lines || []).map((l, i) => ({ ...l, qty: s.lignes[i] ? round3(s.lignes[i].reste + (enRoute ? s.lignes[i].enRoute : 0)) : 0 }));
    return computeTotals({ ...commande, lines }, company).netHT;
  }
  // La réception suivante d'une commande : ce qui reste à recevoir, et rien d'autre. Rien à recevoir : null.
  function receptionDeCommande(data, commande, todayIso) {
    const s = suiviCommandeFournisseur(data, commande);
    const lines = (commande.lines || []).map((l, i) => ({ ...JSON.parse(JSON.stringify(l)), qty: s.lignes[i] ? s.lignes[i].aProposer : 0, ligneCommande: i }))
      .filter(l => l.qty > 0);
    if (!lines.length) return null;
    return { id: uid(), number: '', status: 'brouillon', date: todayIso || today(), supplierId: commande.supplierId || '', orderId: commande.id,
      orderNumber: commande.number || '', currency: commande.currency || '', exchangeRate: commande.exchangeRate || '', lines, notes: '', createdAt: Date.now() };
  }
  // Les réceptions validées qu'aucune facture d'achat ne couvre encore (une facture supprimée les libère).
  function receptionsAFacturer(data, supplierId) {
    const couvertes = new Set();
    const achats = new Set();
    (data.purchases || []).forEach(p => { achats.add(p.id); (Array.isArray(p.receptions) ? p.receptions : []).forEach(x => couvertes.add(x.id)); });
    return (data.receptions || []).filter(r => r.status === 'validée' && !couvertes.has(r.id) && !achats.has(r.achat) && (!supplierId || r.supplierId === supplierId));
  }
  // Les lignes de la facture du fournisseur, depuis ses réceptions validées : chaque ligne de commande en
  // UNE ligne, sa quantité reçue en tout au prix de la commande (un arrondi, pas un par réception) ; la
  // destination « stock » pour un article suivi, et la marque `recue` : la réception l'a déjà fait entrer.
  function lignesAchatDeReceptions(data, receptions) {
    const parCle = new Map(), out = [];
    (receptions || []).forEach(r => (r.lines || []).forEach(l => {
      const c = itemOfLine(l, data);
      const ligne = { label: l.label || '', qty: round3(Number(l.qty) || 0), unit: l.unit || '', unitPrice: Number(l.unitPrice) || 0, vatRate: Number(l.vatRate) || 0,
        destination: c && c.tracked ? 'stock' : 'charge', deductible: true, recue: true, ...(l.itemId ? { itemId: l.itemId } : {}) };
      const cle = Number.isInteger(l.ligneCommande) && r.orderId ? JSON.stringify([r.orderId, l.ligneCommande, ligne.label, ligne.unitPrice, ligne.vatRate]) : '';
      const deja = cle ? parCle.get(cle) : null;
      if (deja) { deja.qty = round3(deja.qty + ligne.qty); return; }
      // Sa ligne de commande (brique 88) : la facture se compare à ce qui a été reçu, ligne par ligne.
      if (cle) { ligne.origine = { commande: r.orderId, ligne: l.ligneCommande }; parCle.set(cle, ligne); }
      out.push(ligne);
    }));
    return out.filter(l => l.qty > 0);
  }
  // (1.390.509) Les lignes de la facture qui arrive avant la marchandise : ce que la commande attend encore, au prix commandé.
  function lignesAchatDeCommande(data, commande) {
    const s = suiviCommandeFournisseur(data, commande);
    return (commande.lines || []).map((l, i) => ({ l, i, qty: s.lignes[i].aProposer })).filter(x => x.qty > 0).map(({ l, i, qty }) => {
      const c = itemOfLine(l, data);
      return { label: l.label || '', qty, unit: l.unit || '', unitPrice: Number(l.unitPrice) || 0, vatRate: Number(l.vatRate) || 0,
        destination: c && c.tracked ? 'stock' : 'charge', deductible: true, ...(l.itemId ? { itemId: l.itemId } : {}), origine: { commande: commande.id, ligne: i } };
    });
  }
  // La même marchandise des deux côtés : le même article, à défaut la même désignation. Rend, pour chaque ligne de l'achat, le rang de celle qu'elle facture : la première qui
  // attend encore quelque chose (`restes`), la dernière quand tout est pris (l'usine a mis deux cartons sur deux lignes, ou facture plus que commandé).
  function lignesQuiSeRepondent(data, p, lignes, restes) {
    const cle = l => { const c = itemOfLine(l, data); return c ? c.id : (l.label || '').trim().toLowerCase(); }, rangs = new Map(), out = new Map(), reste = restes.slice();
    lignes.forEach((l, i) => { const k = cle(l); if (k && reste[i] > 0) rangs.set(k, (rangs.get(k) || []).concat(i)); });
    (p.lines || []).forEach((l, i) => {
      const r = Number(l.qty) > 0 ? rangs.get(cle(l)) : null;
      if (!r) return;
      const j = r.some(x => reste[x] > 0) ? r.find(x => reste[x] > 0) : r[r.length - 1];
      reste[j] = round3(reste[j] - Number(l.qty)); out.set(i, j);
    });
    return out;
  }
  // Une facture saisie ou importée sans passer par sa commande : la commande attendait toujours, et la marchandise déjà reçue entrait une seconde fois en stock. Ce qu'elle
  // pourrait facturer chez ce fournisseur, le plus ressemblant d'abord : des réceptions sans facture (`receptions`), puis des commandes encore ouvertes. `rangs` : ligne à ligne.
  const sansCommande = p => !!p && !!p.supplierId && (p.kind || 'facture') === 'facture' && !(p.receptions || []).length && !(p.lines || []).some(l => l.recue || l.origine);
  const daterAvant = (o, p) => !(o.date && p.date && o.date > p.date);
  function aRattacherACetAchat(data, p) {
    if (!sansCommande(p)) return [];
    return enLot(() => {
      const plus = (a, b) => b.rangs.size - a.rangs.size || (a.date || '').localeCompare(b.date || ''), garde = x => x.rangs.size > 0;
      // Une arrivée déjà notée sur la facture dit d'où vient sa marchandise : une réception de commande n'y a plus rien à faire.
      const parCommande = new Map(), notee = (data.receptions || []).some(r => r.achat === p.id && r.status === 'validée');
      receptionsAFacturer(data, p.supplierId).filter(r => r.orderId && !notee).forEach(r => parCommande.set(r.orderId, (parCommande.get(r.orderId) || []).concat(r)));
      const recues = [...parCommande].map(([id, receptions]) => {
        const lignes = lignesAchatDeReceptions(data, receptions);
        return { commande: id, number: receptions[0].orderNumber || '', date: receptions[0].date, receptions, lignes, rangs: lignesQuiSeRepondent(data, p, lignes, lignes.map(l => l.qty)) };
      }).filter(garde).sort(plus);
      const ouvertes = (data.supplierOrders || []).filter(o => o.supplierId === p.supplierId && daterAvant(o, p)
        && ['brouillon', 'envoyée', 'partielle'].includes(statutCommandeFournisseur(data, o))).map(o => ({ commande: o.id, number: o.number, date: o.date,
        rangs: lignesQuiSeRepondent(data, p, o.lines || [], suiviCommandeFournisseur(data, o).lignes.map(x => x.aProposer)) })).filter(garde).sort(plus);
      return recues.concat(ouvertes);
    });
  }
  // Le même rapprochement, vu de la commande qui attend toujours : les factures de ce fournisseur, saisies depuis, qui portent ses articles.
  function facturesPossibles(data, commande) {
    return enLot(() => {
      const restes = suiviCommandeFournisseur(data, commande).lignes.map(x => x.aProposer);
      return (data.purchases || []).filter(p => p.supplierId === commande.supplierId && sansCommande(p) && daterAvant(commande, p))
        .map(p => ({ achat: p, commande: commande.id, number: commande.number, rangs: lignesQuiSeRepondent(data, p, commande.lines || [], restes) }))
        .filter(x => x.rangs.size).sort((a, b) => b.rangs.size - a.rangs.size || (a.achat.date || '').localeCompare(b.achat.date || ''));
    });
  }
  // Rattacher, et défaire : les lignes qui se répondent prennent leur `origine` ; déjà reçues, elles n'entrent plus en stock une seconde fois (`recue`).
  function rattacherACetAchat(p, x) {
    x.rangs.forEach((j, i) => { p.lines[i].origine = x.receptions ? { ...x.lignes[j].origine } : { commande: x.commande, ligne: j }; if (x.receptions) p.lines[i].recue = true; });
    if (!x.receptions) return;
    p.receptions = x.receptions.map(r => ({ id: r.id, number: r.number || '' }));
    delete p.enRoute; delete p.attendueLe;
  }
  function detacherDeSaCommande(p) {
    (p.lines || []).forEach(l => { delete l.origine; delete l.recue; });
    delete p.receptions;
  }
  // Les commandes que cet achat facture, par ses réceptions ou ligne à ligne : leurs identifiants.
  function commandesDeLAchat(data, p) {
    const ids = new Set((p.receptions || []).map(x => (data.receptions || []).find(r => r.id === x.id)).filter(r => r && r.orderId).map(r => r.orderId));
    (p.lines || []).forEach(l => { if (l.origine && l.origine.commande) ids.add(l.origine.commande); });
    return [...ids];
  }
  // La copie d'une ligne d'achat (le bouton ⧉, la copie d'un achat) : aucune réception ne l'a reçue, sa
  // marchandise entre en stock comme celle de n'importe quelle ligne.
  function copieLigneAchat(l) {
    const x = JSON.parse(JSON.stringify(l || {}));
    delete x.recue;
    delete x.origine;
    return x;
  }
  // Les écarts entre la facture d'un fournisseur et ce que ses réceptions ont reçu (brique 88 ; 14 § 3.2 :
  // « un écart de quantité ou de prix se signale ») : une quantité facturée qui n'est pas la quantité reçue,
  // un prix qui n'est pas celui de la commande (seulement dans la même devise), une ligne reçue absente de
  // la facture. Ce n'est pas un refus : la facture s'enregistre telle que le fournisseur l'a émise.
  function ecartsAchatReceptions(data, p) {
    const ids = new Set((Array.isArray(p && p.receptions) ? p.receptions : []).map(x => x.id));
    const recs = (data.receptions || []).filter(r => ids.has(r.id) && r.status === 'validée');
    if (!recs.length) return [];
    const base = (data.company && data.company.currency) || 'DT';
    const memeDevise = (p.currency || base) === (recs[0].currency || base);
    const lignes = (p.lines || []).filter(l => l.recue);
    const out = [];
    lignesAchatDeReceptions(data, recs).forEach(a => {
      const l = a.origine ? lignes.find(x => x.origine && x.origine.commande === a.origine.commande && x.origine.ligne === a.origine.ligne)
        : lignes.find(x => !x.origine && (x.label || '') === a.label);
      const quoi = { label: a.label, unit: a.unit };
      if (!l) { out.push({ ...quoi, genre: 'absente', recu: a.qty }); return; }
      const q = round3(Number(l.qty) || 0);
      if (Math.abs(q - a.qty) > 0.0005) out.push({ ...quoi, genre: 'quantite', recu: a.qty, facture: q });
      const pu = Number(l.unitPrice) || 0;
      if (memeDevise && Math.abs(pu - a.unitPrice) > 0.0005) out.push({ ...quoi, genre: 'prix', commande: a.unitPrice, facture: pu });
    });
    return out;
  }
  // (1.390.509) Les mêmes écarts, d'une facture à sa commande : facturé plus que commandé (toutes ses factures comptées), ou à un autre prix. Facturé moins n'en est pas un :
  // l'usine envoie en deux fois, et le reste s'attend.
  function ecartsAvecLaCommande(data, p) {
    const base = (data.company && data.company.currency) || 'DT', out = [], vus = new Set(), suivis = new Map();
    if (!(p.lines || []).some(l => !l.recue && l.origine)) return out;
    const avecElle = { ...data, purchases: (data.purchases || []).filter(x => x.id !== p.id).concat(p) };
    const suivi = o => { if (!suivis.has(o.id)) suivis.set(o.id, suiviCommandeFournisseur(avecElle, o)); return suivis.get(o.id); };
    return enLot(() => {
      p.lines.forEach(l => {
        const o = !l.recue && l.origine ? (data.supplierOrders || []).find(x => x.id === l.origine.commande) : null, a = o && (o.lines || [])[l.origine.ligne];
        if (!a || !(Number(l.qty) > 0)) return;
        const quoi = { label: l.label || a.label || '', unit: l.unit || a.unit || '' }, cle = `${o.id}/${l.origine.ligne}`, pu = Number(l.unitPrice) || 0, commande = Number(a.unitPrice) || 0;
        if (!vus.has(cle)) {
          vus.add(cle);
          const x = suivi(o).lignes[l.origine.ligne], facture = round3(x.facturee + x.parReception);
          if (facture > x.commandee + 0.0005) out.push({ ...quoi, genre: 'quantite', recu: x.commandee, facture });
        }
        if (normCurrency(p.currency || base) === normCurrency(o.currency || base) && pu > 0 && commande > 0 && Math.abs(pu - commande) > 0.0005) out.push({ ...quoi, genre: 'prix', commande, facture: pu });
      });
      return out;
    });
  }
  // Les commandes fournisseurs en retard (brique 90) : envoyées ou reçues en partie, dont la livraison souhaitée
  // est passée. UNE fonction pour la ligne de « À faire » et la mention « en retard » de la liste qu'elle ouvre.
  function commandesFournisseurEnRetard(data, todayIso) {
    const t = todayIso || today();
    return enLot(() => (data.supplierOrders || []).filter(o => {
      if (!(o.dueDate && o.dueDate < t && ['envoyée', 'partielle'].includes(statutCommandeFournisseur(data, o)))) return false;
      const s = suiviCommandeFournisseur(data, o);
      return !s.enRoute || s.lignes.some(x => x.reste > 0);
    }));
  }
  // L'encours d'un client (brique 91 ; 14 § 3.2 ; docs/encours.md) : tout ce que l'entreprise risque chez lui, en dinars.
  // (1.390.404) Quatre parts : ce qu'il doit (le reste de ses factures émises, et de celles d'avant SkanFact) ; ce qui est
  // livré et pas encore facturé (`livre` : tant que la facture d'un bon n'est qu'un brouillon, le bon compte encore) ; ses
  // chèques et ses traites pas encore à échéance (`effets` : la facture se lit « payée », l'argent n'est pas là) ; ce qu'il a
  // commandé et qui n'est pas parti (`commande`, ses acomptes facturés en moins). Un client qui doit 4 200 pour 10 000 permis
  // semblait loin du plafond ; avec une traite de 3 000 et une commande de 2 499, il est au-delà.
  function encoursClient(data, clientId, company, todayIso) {
    const co = company || data.company || {}, t = todayIso || today();
    return enLot(() => {
      const vue = venteDuClient(data, clientId);
      const factures = vue.documents.filter(d => d.clientId === clientId && d.type === 'facture' && d.status !== 'brouillon' && d.status !== 'annulée');
      const du = round3(factures.reduce((s, d) => { const r = invoiceBalance(d, vue, co).remaining; return s + (r > 0.0005 ? toBase(d, r, co) : 0); }, 0)
        + ventesAvantDuClient(data, clientId).reste);
      const aVenir = factures.flatMap(d => (d.payments || []).filter(p => p.effet && p.date > t && !estRejet(p) && Number(p.amount) > 0 && !rejetDuPaiement(d, p))
        .map(p => ({ le: p.date, montant: montantRegle(d, p, co) }))).sort((a, b) => a.le.localeCompare(b.le));
      const effets = round3(aVenir.reduce((s, x) => s + x.montant, 0));
      const emises = { ...vue, documents: vue.documents.filter(d => d.type !== 'facture' || d.status !== 'brouillon') };
      const bons = bonsAFacturer(emises).filter(b => b.clientId === clientId);
      const livre = round3(bons.reduce((s, b) => s + toBase(b, computeTotals(b, co).totalTTC, co), 0));
      const commande = montantCommandesOuvertes(vue, commandesOuvertes(vue).filter(x => x.client === clientId), co);
      return { du, livre, effets, prochainEffet: aVenir.length ? aVenir[0].le : '', commande, total: round3(du + livre + effets + commande), bons };
    });
  }
  // Ce qu'une pièce à émettre ferait de l'encours de son client, s'il a un encours autorisé (`creditLimit`, en dinars) : null
  // sous le plafond. (1.390.404) `apres` est l'encours que SkanFact dirait la pièce émise, elle à la place de son brouillon :
  // la facture d'un bon remplace le bon, le bon d'une commande remplace ce qu'il emporte, rien ne compte deux fois.
  const EMISE = { facture: 'envoyée', livraison: 'émis', commande: 'reçue' };
  function depassementEncours(data, doc, company, todayIso) {
    const co = company || data.company || {};
    const c = (data.clients || []).find(x => x.id === doc.clientId);
    const plafond = Number(c && c.creditLimit) || 0;
    // (1.309.0) Un avoir diminue l'encours : il ne le dépasse jamais. Compté comme une facture de plus, l'avoir de 5 m² de
    // carrelage annonçait avant l'émission « 1 948,770 DT au-delà de ce qui est permis pour ce client ». Un devis et une
    // proforma ne vendent rien encore.
    if (!plafond || !doc.clientId || !EMISE[doc.type]) return null;
    const emise = { ...doc, id: doc.id || 'piece-en-cours', status: !doc.status || doc.status === 'brouillon' ? EMISE[doc.type] : doc.status };
    const vue = enLot(() => venteDuClient(data, doc.clientId));
    const apres = encoursClient({ ...vue, documents: vue.documents.filter(d => d.id !== emise.id).concat(emise) }, doc.clientId, co, todayIso).total;
    const t = computeTotals(doc, co);
    const piece = toBase(doc, doc.type === 'facture' ? t.netToPay : t.totalTTC, co);
    return apres > plafond + 0.0005 ? { plafond, encours: round3(apres - piece), piece, apres, depasse: round3(apres - plafond) } : null;
  }

  // ---------- ce que les clients attendent encore (1.390.404 ; docs/encours.md, E5) ----------
  // Les pièces d'où une pièce est tirée : la précédente, le devis qu'elle solde ou dont elle est l'acompte, ses bons.
  const sourcesDePiece = d => [d.fromDocId, d.fromQuoteId, d.deposit && d.deposit.quoteId, ...bonsDeFacture(d).map(b => b.id)].filter(Boolean);
  // Le dossier réduit aux pièces d'un client et à celles qui leur tiennent (un bon à son nom, facturé à la société qui paie) :
  // la page d'une facture recalcule l'encours à chaque frappe, et n'a pas à relire huit mille pièces.
  function venteDuClient(data, clientId) {
    return duLot(data, 'vente-du-client:' + clientId, () => {
      const docs = data.documents || [];
      const voisins = duLot(data, 'pieces-voisines', () => {
        const m = new Map();
        const dire = (a, b) => { if (!m.has(a)) m.set(a, []); m.get(a).push(b); };
        docs.forEach(d => sourcesDePiece(d).concat(d.creditOf || []).forEach(p => { dire(p, d.id); dire(d.id, p); }));
        return m;
      });
      const gardes = new Set(docs.filter(d => d.clientId === clientId).map(d => d.id));
      const file = Array.from(gardes);
      while (file.length) (voisins.get(file.pop()) || []).forEach(id => { if (!gardes.has(id)) { gardes.add(id); file.push(id); } });
      return { ...data, documents: docs.filter(d => gardes.has(d.id)) };
    });
  }
  // Les pièces d'où une pièce vient, de proche en proche : son bon, sa commande, son devis.
  function amontDe(data, d) {
    const parId = duLot(data, 'pieces-par-id', () => new Map((data.documents || []).map(x => [x.id, x])));
    const vues = new Map(), file = sourcesDePiece(d);
    while (file.length) { const p = parId.get(file.pop()); if (p && p.id !== d.id && !vues.has(p.id)) { vues.set(p.id, p); file.push(...sourcesDePiece(p)); } }
    return Array.from(vues.values());
  }
  // Les commandes ouvertes : ce que les clients ont commandé et qui n'est pas parti, ligne par ligne. Une commande « reçue »,
  // moins ce que ses bons émis ont livré, moins ce qu'on a facturé d'elle sans bon (la marchandise part avec la facture) ;
  // et un devis accepté dont rien n'est encore sorti (ni commande, ni bon, ni facture ; un acompte n'est pas une livraison).
  // « Livrée » ou « annulée », choisi à la main, ferme la commande. Une facture entièrement rendue par ses avoirs, la
  // marchandise revenue, ne retranche plus rien : le client attend de nouveau.
  // (1.390.407) « Entièrement rendue » se lit sur les QUANTITÉS de ses avoirs, plus sur leurs montants : le magasinier, qui ne
  // reçoit aucun prix, voyait la commande livrée quand la gérante la voyait attendre.
  function commandesOuvertes(data) {
    return enLot(() => duLot(data, 'commandes-ouvertes', () => {
      const docs = data.documents || [];
      const dOuVient = d => amontDe(data, d);
      const vendue = l => l && !estTitre(l) && !l.noDiscount && Number(l.qty) > 0;
      const rendue = f => {
        if (f.status === 'annulée') return true;
        const repris = new Map();
        creditsFor(data, f.id).forEach(a => (a.lines || []).filter(l => vendue(l) && !l.sansRetour).forEach(l => repris.set(cleLigneBon(l), round3((repris.get(cleLigneBon(l)) || 0) + Number(l.qty)))));
        return repris.size > 0 && (f.lines || []).filter(vendue).every(l => {
          const reste = round3((repris.get(cleLigneBon(l)) || 0) - Number(l.qty));
          repris.set(cleLigneBon(l), reste);
          return reste >= 0;
        });
      };
      const factures = docs.filter(f => f.type === 'facture' && !f.deposit && f.status !== 'brouillon' && !rendue(f));
      const ouvertes = new Map(), filles = new Map();   // commande.id → ses restes ; pièce → les commandes ouvertes tirées d'elle
      docs.filter(d => commandeRecue(data, d)).forEach(c => {
        ouvertes.set(c.id, suiviCommande(data, c).lignes);
        dOuVient(c).forEach(p => { if (!filles.has(p.id)) filles.set(p.id, []); filles.get(p.id).push(c); });
      });
      const factureesSansBon = f => (f.lines || []).map((l, j) => ({ l, j })).filter(({ l }) => l && !estTitre(l) && !l.noDiscount && !sortieAuBon(f, l) && Number(l.qty) > 0);
      factures.forEach(f => {
        const amont = dOuVient(f);
        // Tirée d'une commande, elle facture celle-là ; tirée du devis, les commandes de ce devis.
        const cibles = amont.some(p => p.type === 'commande') ? amont.filter(p => ouvertes.has(p.id)) : Array.from(new Set(amont.flatMap(p => filles.get(p.id) || [])));
        if (!cibles.length) return;
        const parties = factureesSansBon(f), cles = new Set(parties.map(x => cleLigneBon(x.l)));
        parties.forEach(({ l, j }) => {
          let q = Number(l.qty), connue = false;
          cibles.forEach(c => ouvertes.get(c.id).forEach(x => {
            if (cleLigneBon(c.lines[x.i]) !== cleLigneBon(l)) return;
            connue = true;
            const pris = Math.min(q, x.reste);
            x.reste = round3(x.reste - pris); q = round3(q - pris);
          }));
          // Une désignation réécrite sur la facture : la ligne du même rang, si rien d'autre ne la facture.
          const x = connue ? null : ouvertes.get(cibles[0].id)[j];
          if (x && !cles.has(cleLigneBon(cibles[0].lines[j]))) x.reste = round3(Math.max(0, x.reste - q));
        });
      });
      const sorties = new Set();
      docs.filter(d => (d.type === 'commande' && d.status !== 'brouillon') || (d.type === 'livraison' && BON_LIVRE.includes(d.status))).concat(factures)
        .forEach(d => dOuVient(d).forEach(p => sorties.add(p.id)));
      const entree = (d, lignes) => ({ piece: d, client: d.clientId || '', lignes: lignes.filter(x => x.reste > 0)
        .map(x => ({ i: x.i, itemId: d.lines[x.i].itemId || '', label: d.lines[x.i].label || '', unit: d.lines[x.i].unit || '', reste: x.reste })) });
      return docs.map(d => ouvertes.has(d.id) ? entree(d, ouvertes.get(d.id))
        : d.type === 'devis' && d.status === 'accepté' && !sorties.has(d.id) ? entree(d, (d.lines || []).map((l, i) => ({ i, reste: estTitre(l) ? 0 : round3(Number(l.qty) || 0) }))) : null)
        .filter(x => x && x.lignes.length);
    }));
  }
  // Les commandes des clients en retard (1.390.405) : la livraison promise est passée et il reste de quoi livrer. UNE fonction
  // pour la ligne de « À faire », la tuile et le filtre de la liste, et la frise de la commande. Une commande encore en brouillon
  // ne compte pas (personne ne l'a confirmée), comme dans l'encours. La plus ancienne promesse d'abord.
  function commandesClientsEnRetard(data, todayIso) {
    const t = todayIso || today();
    return commandesOuvertes(data).map(x => x.piece).filter(d => d.type === 'commande' && d.dueDate && d.dueDate < t)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || String(a.number || '').localeCompare(String(b.number || '')));
  }
  // Ce qui peut partir d'un article depuis un dépôt (de tous, sans dépôt nommé) : son stock, moins ses lots périmés.
  function stockQuiPeutPartir(data, item, todayIso, depot) {
    const dIci = id => !depot || (id || DEPOT_PRINCIPAL) === depot;
    let qty = 0;
    const lots = new Map();
    stockMovements(data, item.id).filter(m => dIci(m.depotId)).forEach(m => {
      qty = round3(qty + (Number(m.qty) || 0));
      if (item.parLot && m.lot && m.peremption && m.peremption < todayIso) lots.set(m.lot, round3((lots.get(m.lot) || 0) + (Number(m.qty) || 0)));
    });
    const perimes = round3(Array.from(lots.values()).reduce((s, q) => s + Math.max(0, q), 0));
    return { qty: round3(Math.max(0, qty - perimes)), perimes };
  }
  // (1.390.406 ; docs/livraisons.md, B-406) LE STOCK PARTAGÉ entre les commandes des clients, dans l'ordre des dates promises :
  // ce qui est donné à l'une n'est plus proposé à la suivante. Sans date promise : après toutes les autres, par date de commande.
  // Un bon en brouillon garde sa marchandise pour sa commande, servie la première : quelqu'un la prépare peut-être déjà. Un kit
  // prend ses composants, par kits entiers ; une ligne libre ou un article non suivi est toujours prêt. Un lot périmé ne se
  // promet pas. Avec plusieurs dépôts, le stock est celui du dépôt d'où l'on part. Rend une entrée par commande ouverte, dans
  // l'ordre du partage. `etat` : 'pret' (tout ce qui reste peut partir), 'partiel', 'attend' (rien de ce qui se compte en stock
  // ne peut partir), 'prepare' (tout est déjà dans un bon en brouillon).
  const promiseDabord = (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || (a.date || '').localeCompare(b.date || '')
    || String(a.number || '').localeCompare(String(b.number || ''), undefined, { numeric: true });
  function repartirStock(data, todayIso, depotId) {
    const t = todayIso || today(), depot = depotId || DEPOT_PRINCIPAL;
    return enLot(() => {
      const plusieurs = depotsDe(data).length > 1, dIci = id => !plusieurs || (id || DEPOT_PRINCIPAL) === depot;
      const rayon = new Map();
      const auRayon = item => {
        if (!rayon.has(item.id)) rayon.set(item.id, stockQuiPeutPartir(data, item, t, plusieurs ? depot : ''));
        return rayon.get(item.id);
      };
      const prendre = (item, q) => { const r = auRayon(item); r.qty = round3(Math.max(0, r.qty - q)); };
      const suivi = l => { const c = l && !l.noDiscount ? itemOfLine(l, data) : null; return c && c.tracked ? c : null; };
      const ouvertes = commandesOuvertes(data).filter(x => x.piece.type === 'commande')
        .map(x => ({ ...x, suivi: suiviCommande(data, x.piece) })).sort((a, b) => promiseDabord(a.piece, b.piece));
      ouvertes.forEach(x => x.suivi.brouillons.filter(b => dIci(b.depotId)).forEach(b => lignesDeStock(b.lines, data).forEach(l => {
        const c = suivi(l); if (c) prendre(c, Number(l.qty) || 0);
      })));
      return ouvertes.map(x => {
        const lignes = x.lignes.map(l => {
          const source = x.piece.lines[l.i], demande = round3(Math.max(0, l.reste - x.suivi.lignes[l.i].enPreparation));
          const parArticle = new Map();   // ce qu'il faut de chaque article suivi pour UNE unité de la ligne
          lignesDeStock([{ ...source, qty: 1 }], data).forEach(k => { const c = suivi(k); if (c) parArticle.set(c, round3((parArticle.get(c) || 0) + (Number(k.qty) || 0))); });
          const besoins = Array.from(parArticle), kit = besoins.length > 0 && !suivi(source);
          const possible = Math.min(demande, ...besoins.map(([c, par]) => auRayon(c).qty / par));
          const donne = possible > demande - 0.0005 ? demande : kit ? Math.floor(possible + 1e-9) : round3(possible);
          const perimes = donne < demande ? round3(besoins.reduce((s, [c]) => s + auRayon(c).perimes, 0)) : 0;
          besoins.forEach(([c, par]) => prendre(c, round3(donne * par)));
          return { ...l, demande, donne, manque: round3(demande - donne), auStock: besoins.length > 0, perimes };
        });
        const aDonner = lignes.filter(l => l.demande > 0);
        const etat = !aDonner.length ? 'prepare' : aDonner.every(l => l.manque <= 0) ? 'pret' : aDonner.some(l => l.auStock && l.donne > 0) ? 'partiel' : 'attend';
        return { piece: x.piece, client: x.client, etat, lignes, brouillons: x.suivi.brouillons };
      });
    });
  }
  // Le bon de ce que le partage donne à une commande : ses lignes aux quantités qui peuvent partir, en brouillon. Rien à
  // donner : null. Avec plusieurs dépôts, il part de celui où le stock a été lu.
  function bonDeLaPart(data, part, company, todayIso, client, depotId) {
    const lignes = ((part && part.lignes) || []).filter(l => l.donne > 0);
    if (!lignes.length || part.etat === 'attend') return null;
    const out = convertDoc(part.piece, 'livraison', company, todayIso, client);
    out.lines = lignes.map(l => ({ ...out.lines[l.i], qty: l.donne, ligneCommande: l.i }));
    if (depotsDe(data).length > 1) out.depotId = depotId || DEPOT_PRINCIPAL;
    return out;
  }
  // (1.390.407 ; docs/livraisons.md, C-407) CE QUI EST PROMIS : par article suivi, ce que chaque commande ouverte attend encore
  // (un kit promet ses composants), dans l'ordre où « À livrer » les sert ; les devis acceptés, sans date promise, après les
  // commandes. `prepare` : la part déjà dans un bon en brouillon, que personne d'autre ne peut prendre.
  function promessesDuStock(data) {
    return enLot(() => duLot(data, 'promesses-du-stock', () => {
      const m = new Map();
      // Sans commande ouverte ni devis accepté, rien n'est promis : on ne relit pas les pièces.
      if (!(data.documents || []).some(d => commandeRecue(data, d) || (d.type === 'devis' && d.status === 'accepté'))) return m;
      const parArticle = lignes => {
        const q = new Map();
        lignesDeStock(lignes, data).forEach(l => {
          const c = l && !l.noDiscount ? itemOfLine(l, data) : null;
          if (c && c.tracked && Number(l.qty) > 0) q.set(c.id, round3((q.get(c.id) || 0) + Number(l.qty)));
        });
        return q;
      };
      commandesOuvertes(data).slice().sort((a, b) => (a.piece.type === 'devis') - (b.piece.type === 'devis') || promiseDabord(a.piece, b.piece)).forEach(x => {
        const prepares = x.piece.type === 'commande' ? parArticle(suiviCommande(data, x.piece).brouillons.flatMap(b => b.lines || [])) : new Map();
        parArticle(x.lignes.map(l => ({ ...x.piece.lines[l.i], qty: l.reste }))).forEach((qty, id) => {
          if (!m.has(id)) m.set(id, []);
          m.get(id).push({ piece: x.piece, client: x.client, qty, prepare: Math.min(qty, prepares.get(id) || 0) });
        });
      });
      return m;
    }));
  }
  const quantitePromise = (data, itemId) => round3((promessesDuStock(data).get(itemId) || []).reduce((s, x) => s + x.qty, 0));
  // Les promesses qui passent AVANT une pièce ouverte à l'écran. Sa propre commande n'en est pas une (un bon ne se bloque pas
  // lui-même) ; et tirée d'une commande, elle ne voit que ce qu'« À livrer » sert avant elle : les commandes promises plus tôt,
  // et la part des autres déjà dans un bon en brouillon. Une vente au comptoir, sans commande, passe après toutes.
  function promessesAvant(data, itemId, piece) {
    const toutes = promessesDuStock(data).get(itemId) || [];
    if (!piece || !toutes.length) return toutes;
    const amont = amontDe(data, piece).concat(piece), deLaPiece = new Set(amont.map(p => p.id));
    const viaCommande = amont.some(p => p.type === 'commande');
    const sienne = p => deLaPiece.has(p.id) || (!viaCommande && p.type === 'commande' && amontDe(data, p).some(q => deLaPiece.has(q.id)));
    const rang = toutes.findIndex(x => sienne(x.piece));
    return toutes.map((x, i) => (sienne(x.piece) ? null : rang < 0 || i < rang ? x : { ...x, qty: x.prepare })).filter(x => x && x.qty > 0);
  }
  // Ce qu'on peut encore vendre d'un article : `stock` (celui du dépôt de la pièce, s'il y en a plusieurs), moins ce qui est
  // `promis` et les lots `perimes`. Le stock d'un dépôt ne se promet pas tant que l'ensemble y suffit. `arrive` : ce qui est
  // commandé aux fournisseurs, le plus proche d'abord (une commande en brouillon n'est pas partie : elle n'arrive pas).
  function disponibilite(data, itemId, piece, todayIso) {
    return enLot(() => {
      const t = todayIso || today(), item = (data.catalog || []).find(c => c.id === itemId) || { id: itemId };
      const depot = piece && depotsDe(data).length > 1 ? piece.depotId || DEPOT_PRINCIPAL : '';
      const total = stockOf(data, itemId).qty;
      const stock = depot ? (stockParDepot(data, itemId).find(x => x.depotId === depot) || { qty: 0 }).qty : total;
      const promesses = promessesAvant(data, itemId, piece), promis = round3(promesses.reduce((s, x) => s + x.qty, 0));
      const partout = stockQuiPeutPartir(data, item, t, ''), ici = depot ? stockQuiPeutPartir(data, item, t, depot) : partout;
      const arrive = commandesEnCoursDeLArticle(data, itemId).filter(x => !x.brouillon).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
      return { stock, total, promis, perimes: ici.perimes, disponible: round3(Math.max(0, Math.min(ici.qty, partout.qty - promis))),
        manque: round3(Math.max(0, promis - partout.qty)), promesses, arrive, attendu: round3(arrive.reduce((s, x) => s + x.reste, 0)) };
    });
  }
  // ---------- commander à temps (1.390.408) ----------
  // À quelle vitesse un article part : ce qui est sorti pour de bon (ventes, bons, matière utilisée, les retours en moins) sur les
  // 90 derniers jours, par jour. Ni un inventaire, ni la casse, ni un transfert. Moins de 30 jours d'histoire, ou moins de 3 sorties
  // différentes : null, on n'annonce pas un rythme qu'on n'a pas vu.
  const SORTIES_DU_RYTHME = ['vente', 'livraison', 'avoir', 'consommation'];
  function rythmeDeSortie(data, itemId, todayIso) {
    const t = todayIso || today(), depuis = addDays(t, -89), sorties = new Set();
    let debut = '', parti = 0;
    stockMovements(data, itemId).forEach(m => {
      if (!m.date || m.date > t || m.date <= '1970-01-01') return;
      if (!debut || m.date < debut) debut = m.date;
      if (m.date < depuis || !SORTIES_DU_RYTHME.includes(m.source)) return;
      parti = round3(parti - (Number(m.qty) || 0));
      if (m.qty < 0) sorties.add(m.docId || m.id);
    });
    const jours = debut ? Math.min(90, daysBetween(debut, t) + 1) : 0;
    return jours >= 30 && sorties.size >= 3 && parti > 0 ? { parJour: parti / jours, jours, sorties: sorties.size } : null;
  }
  // En combien de jours chaque fournisseur livre : de la date de la commande à sa première réception validée, la valeur du milieu de
  // ses cinq dernières commandes (un seul gros retard ne la change pas). Moins de trois : rien.
  function delaisFournisseurs(data) {
    const calc = () => {
      const arrivee = new Map(), par = new Map(), out = new Map();
      (data.receptions || []).filter(r => r.status === 'validée' && r.orderId && r.date).forEach(r => { if (!(arrivee.get(r.orderId) <= r.date)) arrivee.set(r.orderId, r.date); });
      // (1.390.509) Facturée avant d'arriver, une commande se mesure au jour où sa marchandise est venue : le conteneur de l'usine n'avait jamais de délai.
      facturesDeCommandes(data).forEach((l, id) => l.forEach(({ jour }) => { if (jour && !(arrivee.get(id) <= jour)) arrivee.set(id, jour); }));
      (data.supplierOrders || []).forEach(o => {
        const recu = arrivee.get(o.id);
        if (!o.supplierId || !o.date || !recu || recu < o.date) return;
        if (!par.has(o.supplierId)) par.set(o.supplierId, []);
        par.get(o.supplierId).push({ date: o.date, n: daysBetween(o.date, recu) });
      });
      par.forEach((l, id) => {
        const n = l.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map(x => x.n).sort((a, b) => a - b), m = n.length >> 1;
        if (n.length >= 3) out.set(id, { jours: n.length % 2 ? n[m] : Math.ceil((n[m - 1] + n[m]) / 2), sur: n.length });
      });
      return out;
    };
    return lot ? duLot(data, 'delaisFournisseurs', calc) : calc();
  }
  const delaiFournisseur = (data, supplierId) => delaisFournisseurs(data).get(supplierId) || null;
  // Pour combien de jours il en reste, à ce rythme ; et, quand le fournisseur est connu et son délai mesuré, s'il faut commander
  // MAINTENANT : ce qui reste, avec ce qui est déjà en commande, part avant qu'une nouvelle livraison n'arrive. Il se commande alors ce
  // qui part pendant une livraison (`pourLaLivraison`), ou de quoi revenir au stock à atteindre s'il en faut davantage : commander moins
  // redirait « commande maintenant » le lendemain.
  function commandeATemps(data, itemId, todayIso) {
    return enLot(() => {
      const t = todayIso || today(), rythme = rythmeDeSortie(data, itemId, t);
      if (!rythme) return null;
      const d = disponibilite(data, itemId, null, t), jours = q => Math.floor(Math.max(0, q) / rythme.parJour + 1e-9);
      const f = fournisseurDeLArticle(data, itemId), delai = f ? delaiFournisseur(data, f.supplierId) : null;
      const enCommande = round3(commandesEnCoursDeLArticle(data, itemId).reduce((s, x) => s + x.reste, 0)), reste = round3(d.disponible - d.manque + enCommande);
      const maintenant = !!delai && jours(reste) <= delai.jours;
      const cible = Number(((data.catalog || []).find(c => c.id === itemId) || {}).stockCible) || 0, revenir = round3(cible - reste);
      const uneLivraison = maintenant ? Math.max(1, Math.ceil(rythme.parJour * delai.jours - enCommande - 1e-9)) : 0;
      return { jours: jours(d.disponible), disponible: d.disponible, sur: rythme.jours, parJour: rythme.parJour, delai, maintenant, pourLaLivraison: maintenant && uneLivraison >= revenir,
        aCommander: maintenant ? Math.max(uneLivraison, revenir) : 0 };
    });
  }
  // Les articles qui manqueront avant la prochaine livraison alors qu'aucune alerte ne propose encore de les commander (un dépôt à
  // remplir depuis un autre ne commande rien). Le plus pressé d'abord.
  function vontManquer(data, todayIso) {
    return enLot(() => {
      if (!delaisFournisseurs(data).size) return [];
      const deja = new Set(stockAlerts(data).filter(r => r.kind !== 'depotBas' || r.aCommander > 0).map(r => r.itemId));
      return trackedItems(data).filter(c => !c.archived && !deja.has(c.id)).map(c => ({ c, x: commandeATemps(data, c.id, todayIso) })).filter(({ x }) => x && x.maintenant)
        .map(({ c, x }) => ({ ...stockOf(data, c.id), kind: 'bientot', aCommander: x.aCommander, enCommande: commandesEnCoursDeLArticle(data, c.id), temps: x }))
        .sort((a, b) => a.temps.jours - b.temps.jours || (a.label || '').localeCompare(b.label || '', 'fr'));
    });
  }
  // (1.390.409 ; docs/scannette.md, « Les étiquettes d'un arrivage ») Ce qui se vend à la mesure n'a pas d'étiquette par pièce : une seule, sur son bac.
  const MESURES = /^(kg|kilos?|kilogrammes?|g|grammes?|tonnes?|quintal|quintaux|l|litres?|cl|dl|hl|ml|m|mètres?( linéaires?)?|cm|km|m²|m2|mètres? carrés?|m³|m3|mètres? cubes?)$/i;
  const seMesure = unite => MESURES.test(String(unite || '').trim());
  const entreEnRayon = m => m.qty > 0 && (m.source === 'reception' || m.source === 'achat');
  // Combien d'étiquettes pour ce qu'une réception, ou un achat entré sans elle, a mis en stock : lu dans les entrées, jamais dans les lignes. Une facture
  // tirée d'une réception n'étiquette donc rien deux fois, et le magasinier, qui n'a pas la pièce, compte pareil. `sans` : ses lignes hors du stock.
  // (1.390.508) D'un achat arrivé après sa facture : ce que toutes ses arrivées ont fait entrer.
  function etiquettesDeLArrivage(data, docId) {
    const recu = new Map(), piece = (data.receptions || []).concat(data.purchases || []).find(x => x.id === docId) || {}, siens = new Set([docId].concat((arriveesNotees(data).get(docId) || []).map(r => r.id)));
    stockMovements(data).filter(m => siens.has(m.docId) && entreEnRayon(m)).forEach(m => recu.set(m.itemId, round3((recu.get(m.itemId) || 0) + m.qty)));
    const lignes = [...recu].map(([itemId, qty]) => {
      const article = data.catalog.find(c => c.id === itemId), mesure = seMesure(article.unit);
      return { article, qty, mesure, combien: mesure ? 1 : Math.ceil(qty) };
    });
    return { lignes, sans: (piece.lines || []).filter(l => Number(l.qty) > 0 && !l.recue && (l.destination || 'stock') === 'stock' && !articleSuivi(l, data)).length };
  }
  // Ce qui est arrivé, du plus récent au plus ancien : une ligne par réception ou par achat, avec ses articles.
  function arrivagesDuStock(data) {
    const parPiece = new Map();
    stockMovements(data).filter(entreEnRayon).forEach(m => {
      const a = parPiece.get(m.docId) || { docId: m.docId, date: m.date, ref: m.ref, depotId: m.depotId, ts: m.ts, articles: [] };
      if (!a.articles.includes(m.label)) a.articles.push(m.label);
      parPiece.set(m.docId, a);
    });
    return [...parPiece.values()].sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
  }
  // Ce que valent ces commandes, toutes taxes comprises et en dinars, les acomptes déjà facturés de la même vente en moins
  // (ils sont dus, ou payés) ; jamais sous zéro pour une vente.
  function montantCommandesOuvertes(data, ouvertes, company) {
    if (!ouvertes.length) return 0;
    const co = company || data.company || {}, { racine } = facturesDesBons(data);
    const parVente = new Map();
    ouvertes.forEach(({ piece, lignes }) => {
      const reste = { ...piece, lines: lignes.map(x => ({ ...piece.lines[x.i], qty: x.reste })) }, r = racine(piece);
      parVente.set(r, (parVente.get(r) || 0) + toBase(piece, computeTotals(reste, co).totalTTC, co));
    });
    (data.documents || []).filter(d => d.type === 'facture' && d.deposit && d.status !== 'brouillon' && !pieceDefaite(d, data, co)).forEach(d => {
      const r = racine(d);
      if (parVente.has(r)) parVente.set(r, Math.max(0, parVente.get(r) - toBase(d, acompteRestantTtc(d, data, co), co)));
    });
    return round3(Array.from(parVente.values()).reduce((s, x) => s + x, 0));
  }
  // (1.390.422, constat 108) Une demande de prix reste une demande toute sa vie : écartée parce qu'on a commandé chez un
  // autre (`nonRetenue`), ou annulée, elle se relit, s'annonce et se réimprime comme telle, sans prix.
  function estDemandePrix(o) {
    if (!o) return false;
    return o.status === 'demande' || (/^annul/.test(o.status || '') && (!!o.nonRetenue || /^DP-/.test(o.number || '')));
  }
  // Une demande de prix envoyée à plusieurs fournisseurs (brique 89) : ses copies partagent un groupe (l'identifiant
  // de la première). Seules les demandes encore ouvertes comptent : une demande commandée ou écartée n'en est plus une.
  function demandesDuGroupe(data, d) {
    const g = d && (d.groupe || d.id);
    return (data.supplierOrders || []).filter(x => x.status === 'demande' && (x.groupe || x.id) === g);
  }
  // Comparer les réponses : ligne par ligne, le prix de chaque fournisseur ramené en dinars (une ligne sans prix
  // est sans réponse : elle ne gagne pas), et le total hors taxes de chaque demande entièrement répondue.
  function comparerDemandes(data, d) {
    const co = data.company || {};
    const ds = demandesDuGroupe(data, d);
    const n = Math.max(0, ...ds.map(x => (x.lines || []).length));
    const lignes = [];
    for (let i = 0; i < n; i++) {
      const ref = ds.map(x => (x.lines || [])[i]).find(Boolean) || {};
      const prix = ds.map(x => { const l = (x.lines || [])[i]; const pu = l ? Number(l.unitPrice) || 0 : 0; return pu > 0 ? toBase(x, pu, co) : null; });
      const vus = prix.filter(v => v !== null);
      const min = vus.length ? Math.min(...vus) : null;
      lignes.push({ label: ref.label || '', qty: Number(ref.qty) || 0, unit: ref.unit || '', prix, meilleur: min === null ? -1 : prix.indexOf(min) });
    }
    const totaux = ds.map(x => ({ id: x.id, supplierId: x.supplierId || '', number: x.number || '',
      complete: (x.lines || []).length > 0 && (x.lines || []).every(l => (Number(l.unitPrice) || 0) > 0),
      totalHT: toBase(x, computeTotals(x, co).netHT, co) }));
    const completes = totaux.filter(t => t.complete);
    const moinsCher = completes.length ? completes.reduce((a, b) => (b.totalHT < a.totalHT ? b : a)).id : null;
    return { demandes: ds, lignes, totaux, moinsCher };
  }

  // ---------- les commandes livrées en plusieurs fois (plateforme, brique 86 ; 14 § 3.2) ----------
  // Un grossiste livre une commande en plusieurs fois : le premier bon emporte ce qui est en stock, le
  // reliquat suit. Chaque ligne d'un bon tiré d'une commande garde le rang de SA ligne de commande
  // (`ligneCommande`) : ce qui est livré se compte ligne par ligne, par UNE fonction (`suiviCommande`),
  // que lisent le statut de la commande, son panneau « Livraisons », son menu et le bon suivant. Seul un
  // bon émis ou signé a livré ; un bon en brouillon est « en préparation » (le bon suivant ne le propose
  // pas une seconde fois) ; un bon annulé ne compte pas. Un bon tiré d'une commande avant ce rattachement
  // (aucune de ses lignes ne porte `ligneCommande`) se lit ligne à ligne : même rang, même désignation.
  const BON_LIVRE = ['émis', 'signé'];
  function bonsDeCommande(data, commande) {
    if (!commande || !commande.id) return [];
    const idx = duLot(data, 'bons-par-commande', () => {
      const m = new Map();
      (data.documents || []).forEach(d => {
        if (d.type !== 'livraison' || !d.fromDocId || /^annul/.test(d.status || '')) return;
        if (!m.has(d.fromDocId)) m.set(d.fromDocId, []);
        m.get(d.fromDocId).push(d);
      });
      return m;
    });
    return (idx.get(commande.id) || []).slice()
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));
  }
  // (1.390.490, constat P6-1) Une commande dont quelque chose est déjà parti (un bon émis ou signé, une facture émise tirée d'elle) est REÇUE, même si personne
  // n'a touché la case « Statut » : livrée en deux fois et facturée, elle restait « Brouillon », et « À livrer » disait zéro. UNE fonction, que lisent l'état
  // affiché, les commandes ouvertes et les promesses de stock. « Livrée » ou « annulée », choisi à la main, reste ce qu'on a choisi.
  function commandeRecue(data, d) {
    if (!d || d.type !== 'commande') return false;
    if (d.status === 'reçue') return true;
    if (!data || !d.id || (d.status && d.status !== 'brouillon')) return false;
    return bonsDeCommande(data, d).some(b => BON_LIVRE.includes(b.status))
      || duLot(data, 'pieces-facturees', () => new Set((data.documents || []).filter(f => f.type === 'facture' && f.fromDocId && f.number && !['brouillon', 'annulée'].includes(f.status)).map(f => f.fromDocId))).has(d.id);
  }
  // (1.390.490, constat P6-2) Les lignes d'une commande, aux quantités qui restent à partir : moins ses bons, moins ce qu'une facture sans bon en a sorti
  // (`commandesOuvertes`). Le stock se compare à ce reste : « 15 en stock, il en manque 5 » s'écrivait sur une commande de 20 dont 12 étaient livrés. Close ou
  // annulée, elle ne réclame plus rien. `commande` peut être celle qu'on modifie à l'écran : ce qui est parti se lit sur celle qui est rangée.
  function lignesALivrer(data, commande) {
    const lignes = (commande && commande.lines) || [], rangee = ((data || {}).documents || []).find(x => x.id === commande.id);
    if (commande.status === 'livrée' || /^annul/.test(commande.status || '')) return [];
    const parBons = suiviCommande(data, commande).lignes, recue = commandeRecue(data, rangee);
    const ouverte = recue ? commandesOuvertes(data).find(x => x.piece.id === commande.id) : null, reste = new Map(((ouverte && ouverte.lignes) || []).map(x => [x.i, x.reste]));
    return lignes.map((l, i) => {
      const r = recue ? (rangee.lines || [])[i] : null, parti = Math.max(parBons[i].livree, r ? (Number(r.qty) || 0) - (reste.get(i) || 0) : 0);
      return { ...l, qty: round3(Math.max(0, (Number(l.qty) || 0) - parti)) };
    });
  }
  function suiviCommande(data, commande) {
    const source = (commande && commande.lines) || [];
    const lignes = source.map((l, i) => ({ i, label: l.label || '', unit: l.unit || '', commandee: round3(Number(l.qty) || 0), livree: 0, enPreparation: 0 }));
    const bons = bonsDeCommande(data, commande);
    bons.forEach(b => {
      const rattache = (b.lines || []).some(l => Number.isInteger(l.ligneCommande));
      (b.lines || []).forEach((l, j) => {
        const i = rattache ? l.ligneCommande : (source[j] && (source[j].label || '') === (l.label || '') ? j : null);
        const x = Number.isInteger(i) ? lignes[i] : null;
        if (!x) return;
        const q = round3(Number(l.qty) || 0);
        if (BON_LIVRE.includes(b.status)) x.livree = round3(x.livree + q);
        else if (b.status === 'brouillon') x.enPreparation = round3(x.enPreparation + q);
      });
    });
    lignes.forEach(x => {
      x.reste = round3(Math.max(0, x.commandee - x.livree));
      x.enPlus = round3(Math.max(0, x.livree - x.commandee));
      x.aProposer = round3(Math.max(0, x.commandee - x.livree - x.enPreparation));
    });
    const utiles = lignes.filter(x => x.commandee > 0);
    const toutLivre = utiles.length > 0 && utiles.every(x => x.reste <= 0);
    return {
      lignes, bons, brouillons: bons.filter(b => b.status === 'brouillon'),
      livree: toutLivre, partielle: !toutLivre && lignes.some(x => x.livree > 0),
      aProposer: utiles.some(x => x.aProposer > 0)
    };
  }
  // (1.390.490, constat P6-6) Ce qu'on change à un bon que le client a SIGNÉ : les quantités, les lignes, le client. Le papier signé dit autre chose, et le stock
  // bouge : l'écran le dit avant d'enregistrer. Ni la note, ni la référence, ni l'ordre des lignes ne changent ce qu'il a reçu. Rend un bout de phrase par différence.
  function bonSigneChange(avant, apres) {
    if (!avant || !apres || avant.type !== 'livraison' || avant.status !== 'signé') return [];
    const nom = l => String(l.label || '').trim() || 'ligne sans désignation', n = q => String(q).replace('.', ',');
    const compter = d => (d.lines || []).filter(l => l && !estTitre(l)).reduce((m, l) => { const k = (l.itemId || '') + '|' + nom(l); return m.set(k, { nom: nom(l), qty: round3(((m.get(k) || {}).qty || 0) + (Number(l.qty) || 0)) }); }, new Map());
    const a = compter(avant), b = compter(apres), out = [];
    a.forEach((x, k) => { const y = b.get(k); if (!y) out.push(`« ${x.nom} » (${n(x.qty)}) n'y est plus`); else if (y.qty !== x.qty) out.push(`« ${x.nom} » passe de ${n(x.qty)} à ${n(y.qty)}`); });
    b.forEach((y, k) => { if (!a.has(k)) out.push(`« ${y.nom} » (${n(y.qty)}) s'ajoute`); });
    if ((avant.clientId || '') !== (apres.clientId || '')) out.push('le client change');
    if ((avant.date || '') !== (apres.date || '')) out.push('la date change');
    if ((avant.depotId || '') !== (apres.depotId || '')) out.push('le dépôt change');
    return out;
  }
  // « Reste à livrer : Ciment gris (40 sac) » : la même phrase dans le menu de la commande et sur son panneau.
  function resteALivrerDit(s) {
    const r = ((s && s.lignes) || []).filter(x => x.aProposer > 0);
    if (!r.length) return '';
    const une = x => `${x.label || 'ligne sans désignation'} (${String(x.aProposer).replace('.', ',')}${x.unit ? ' ' + x.unit : ''})`;
    return r.length === 1 ? `Reste à livrer : ${une(r[0])}` : `Reste à livrer sur ${r.length} lignes : ${une(r[0])}, …`;
  }
  // Le bon de livraison d'une commande : ce qui reste à livrer, et rien d'autre (une ligne déjà partie, ou
  // dans un bon en préparation, ne revient pas). Rien à livrer : null.
  function livraisonDeCommande(data, commande, company, todayIso, client) {
    const s = suiviCommande(data, commande);
    const out = convertDoc(commande, 'livraison', company, todayIso, client);
    out.lines = (out.lines || []).map((l, i) => ({ ...l, qty: s.lignes[i] ? s.lignes[i].aProposer : 0, ligneCommande: i }))
      .filter(l => l.qty > 0);
    return out.lines.length ? out : null;
  }
  // Les bons qu'une facture regroupe : ceux qu'elle nomme, ou le bon dont elle est tirée.
  function bonsDeFacture(f) {
    if (!f || f.type !== 'facture') return [];
    if (Array.isArray(f.bonsLivraison) && f.bonsLivraison.length) return f.bonsLivraison;
    return f.fromDocType === 'livraison' && f.fromDocId ? [{ id: f.fromDocId, number: f.fromDocNumber || '' }] : [];
  }
  // La facture qui couvre un bon de livraison : celle qui le nomme, sinon une facture de la même vente (la
  // même origine, comme `chaineDePieces`) qui ne vient d'aucun bon — tirée du devis, de la proforma ou de
  // la commande, elle facture toute la vente. Une facture d'acompte ne facture pas la marchandise ; une
  // facture annulée ne couvre rien. L'index se construit une fois par lot (une liste de cent bons ne relit
  // pas cent fois toutes les pièces).
  function facturesDesBons(data) {
    return duLot(data, 'factures-des-bons', () => {
      const docs = data.documents || [];
      const parId = new Map(docs.map(d => [d.id, d]));
      const parent = x => x.fromDocId || x.fromQuoteId || (x.deposit && x.deposit.quoteId) || '';
      const racine = d => { let r = d; for (let i = 0; i < 50; i++) { const p = parent(r) && parId.get(parent(r)); if (!p || p.id === d.id) break; r = p; } return r.id; };
      const parBon = new Map(), parVente = new Map();
      docs.forEach(f => {
        if (f.type !== 'facture' || effectiveStatus(f, data, data.company) === 'annulée') return;
        const bons = bonsDeFacture(f);
        if (bons.length) bons.forEach(b => { if (!parBon.has(b.id)) parBon.set(b.id, f); });
        else if (!f.deposit) { const r = racine(f); if (!parVente.has(r)) parVente.set(r, f); }
      });
      return { parBon, parVente, racine };
    });
  }
  function factureDuBon(data, bon) {
    if (!bon || !bon.id) return null;
    const x = facturesDesBons(data);
    return x.parBon.get(bon.id) || x.parVente.get(x.racine(bon)) || null;
  }
  // (1.390.395, Y41) La facture ÉMISE qu'on a tirée d'une proforma, ou d'une pièce tirée d'elle (son bon de livraison) : la
  // proforma est finie, qu'on ait noté son envoi ou non. Une facture annulée ne finit rien.
  function factureDeLaProforma(data, proforma) {
    if (!proforma || !proforma.id) return null;
    return duLot(data, 'factures-des-proformas', () => {
      const docs = data.documents || [], parId = new Map(docs.map(d => [d.id, d])), finies = new Map();
      docs.forEach(f => {
        if (f.type !== 'facture' || !f.number || f.deposit || ['brouillon', 'annulée'].includes(effectiveStatus(f, data, data.company))) return;
        [f.fromDocId, ...bonsDeFacture(f).map(b => b.id)].forEach(depart => {
          let p = parId.get(depart);
          for (let i = 0; p && i < 50; i++) { if (p.type === 'proforma' && !finies.has(p.id)) finies.set(p.id, f); p = parId.get(p.fromDocId); }
        });
      });
      return finies;
    }).get(proforma.id) || null;
  }
  // (1.390.84, revue indépendante CALCV-4) Ce qu'un bon a déjà facturé, ligne par ligne. Une facture tirée d'un bon dont
  // on baisse la quantité (4 poutrelles sur 10 livrées) le couvrait en entier : les 6 autres, parties chez le client,
  // n'étaient plus jamais réclamées. Chaque ligne d'une facture qui vient d'un bon le dit (`fromBon`, un ou plusieurs
  // numéros) ; sa quantité se répartit sur ces bons dans leur ordre, par article (sinon par désignation), sans dépasser
  // ce que chacun a livré. Une facture d'avant `fromBon`, ou une facture de la vente (tirée du devis, de la commande),
  // couvre le bon en entier : on ne réclame pas ce qu'on ne sait pas compter.
  const cleLigneBon = l => (l && l.itemId) ? 'i:' + l.itemId : 'l:' + String((l && l.label) || '').trim().toLowerCase();
  function facturesParLigneDeBon(data) {
    return duLot(data, 'facture-par-ligne-de-bon', () => {
      const docs = data.documents || [];
      const parNumero = new Map(docs.filter(d => d.type === 'livraison' && d.number).map(d => [d.number, d]));
      const livre = new Map();   // bon.id → Map(clé → quantité livrée)
      const livreDe = b => {
        if (!livre.has(b.id)) {
          const m = new Map();
          (b.lines || []).forEach(l => { if (!l || estTitre(l)) return; const k = cleLigneBon(l); m.set(k, round3((m.get(k) || 0) + (Number(l.qty) || 0))); });
          livre.set(b.id, m);
        }
        return livre.get(b.id);
      };
      const facture = new Map(); // bon.id → Map(clé → quantité facturée)
      const entier = new Set();  // bons couverts en entier
      docs.forEach(f => {
        if (f.type !== 'facture' || effectiveStatus(f, data, data.company) === 'annulée') return;
        const bons = bonsDeFacture(f);
        if (!bons.length) return;
        if (!(f.lines || []).some(l => l && l.fromBon)) { bons.forEach(b => entier.add(b.id)); return; }
        (f.lines || []).forEach(l => {
          if (!l || !l.fromBon || l.noDiscount) return;
          const k = cleLigneBon(l);
          let reste = round3(Number(l.qty) || 0);
          String(l.fromBon).split(', ').forEach(num => {
            const b = parNumero.get(num);
            if (!b || reste <= 0) return;
            if (!facture.has(b.id)) facture.set(b.id, new Map());
            const m = facture.get(b.id);
            const pris = Math.max(0, Math.min(reste, round3((livreDe(b).get(k) || 0) - (m.get(k) || 0))));
            m.set(k, round3((m.get(k) || 0) + pris));
            reste = round3(reste - pris);
          });
        });
      });
      return { facture, entier };
    });
  }
  // Le bon tel qu'il reste à facturer : une copie, ses lignes ramenées à ce qu'aucune facture n'a pris. Rien qui reste
  // (tout est facturé, ou aucune facture ne le couvre encore : c'est alors le bon entier qui attend) : null.
  function resteDuBon(data, bon) {
    if (!bon || !bon.id || !factureDuBon(data, bon)) return null;
    const x = facturesParLigneDeBon(data);
    if (x.entier.has(bon.id) || !x.facture.has(bon.id)) return null;
    const pris = new Map(x.facture.get(bon.id));
    const lignes = [];
    (bon.lines || []).forEach(l => {
      if (!l || estTitre(l)) return;
      const k = cleLigneBon(l);
      const q = round3(Number(l.qty) || 0);
      const deja = Math.min(q, pris.get(k) || 0);
      pris.set(k, round3((pris.get(k) || 0) - deja));
      if (round3(q - deja) > 0) lignes.push({ ...l, qty: round3(q - deja) });
    });
    return lignes.length ? { ...bon, lines: lignes, resteAFacturer: true } : null;
  }
  // « Reste à facturer : Poutrelle (6) » : la même phrase dans le menu du bon et sur sa page.
  function resteAFacturerDit(reste) {
    const r = (reste && reste.lines) || [];
    if (!r.length) return '';
    const une = l => `${l.label || 'ligne sans désignation'} (${String(l.qty).replace('.', ',')}${l.unit ? ' ' + l.unit : ''})`;
    return r.length === 1 ? `Reste à facturer : ${une(r[0])}` : `Reste à facturer sur ${r.length} lignes : ${une(r[0])}, …`;
  }
  // Les bons émis ou signés qu'aucune facture ne couvre : de la marchandise partie sans être facturée. Un bon facturé en
  // partie y reste, réduit à ce qui reste (1.390.84) : la tuile, « À faire » et « Facturer des bons… » le comptent et le
  // facturent pour ce reste seulement.
  function bonsAFacturer(data) {
    return enLot(() => (data.documents || []).filter(d => d.type === 'livraison' && BON_LIVRE.includes(d.status))
      .map(d => (!factureDuBon(data, d) ? d : resteDuBon(data, d))).filter(Boolean));
  }
  // Une facture pour plusieurs bons de livraison d'un même client, dans une même devise : leurs lignes à la
  // suite, aux prix qu'ils portent (ceux de la commande), et les bons qu'elle regroupe, imprimés sur elle.
  // Elle naît brouillon, comme toute pièce tirée d'une autre ; tirée d'un bon, elle ne sort pas le stock
  // une seconde fois (ce sont les bons qui l'ont sorti). Des bons de clients ou de devises différents : null.
  // Une même ligne de commande livrée en plusieurs fois se facture en UNE ligne, sa quantité totale au même
  // prix : 2,5 t livrées 1,25 + 1,25 se factureraient sinon deux fois 2 938,438 — un millime de plus que la
  // commande (chaque ligne s'arrondit). Une ligne changée sur un bon (un autre prix) reste à part.
  function factureDeBons(bons, company, todayIso, client) {
    if (!bons || !bons.length) return null;
    const devise = b => b.currency || (company || {}).currency || '';
    if (bons.some(b => b.clientId !== bons[0].clientId || devise(b) !== devise(bons[0]))) return null;
    const out = convertDoc(bons[0], 'facture', company, todayIso, client);
    const objets = Array.from(new Set(bons.map(b => String(b.subject || '').trim()).filter(Boolean)));
    const refs = Array.from(new Set(bons.map(b => String(b.reference || '').trim()).filter(Boolean)));
    const parCle = new Map();
    out.lines = [];
    bons.forEach(b => JSON.parse(JSON.stringify(b.lines || [])).forEach(l => {
      const rang = l.ligneCommande;
      delete l.ligneCommande;
      const cle = Number.isInteger(rang) && b.fromDocId ? JSON.stringify([b.fromDocId, rang, { ...l, qty: 0 }]) : '';
      const deja = cle ? parCle.get(cle) : null;
      // (1.316.0) Chaque ligne dit de quel bon elle vient (`fromBon`) : elle a déjà quitté l'entrepôt avec lui. Une ligne
      // qu'on ajoute ensuite sur la facture (dix sacs pris au comptoir) n'en a pas, et sort le stock comme toute vente.
      if (deja) { deja.qty = round3((Number(deja.qty) || 0) + (Number(l.qty) || 0)); if (b.number && !String(deja.fromBon || '').split(', ').includes(b.number)) deja.fromBon = [deja.fromBon, b.number].filter(Boolean).join(', '); return; }
      l.fromBon = b.number || '';
      if (cle) parCle.set(cle, l);
      out.lines.push(l);
    }));
    out.subject = objets.join(' ; ');
    out.reference = refs.join(', ');
    out.bonsLivraison = bons.map(b => ({ id: b.id, number: b.number || '' }));
    if (!livraisonCommune(bons)) delete out.livraisonA;
    delete out.hidePrices;
    return out;
  }

  // Clauses d'un contrat de prestation. Textes de départ, tous modifiables sur le document.
  // Ce sont des formulations courantes, pas un conseil juridique — À FAIRE RELIRE par un juriste ou le comptable.
  const DEFAULT_CLAUSES = {
    objet: 'Le prestataire s\'engage à réaliser pour le client les prestations décrites ci-dessus, dans les conditions définies au présent contrat.',
    duree: 'Le présent contrat est conclu pour une durée de douze (12) mois à compter de sa date de signature.',
    reconduction: 'À son terme, le contrat est reconduit tacitement pour des périodes successives de douze (12) mois, sauf dénonciation par l\'une des parties.',
    preavis: 'La dénonciation se fait par lettre recommandée avec accusé de réception, moyennant un préavis de trente (30) jours avant l\'échéance.',
    paiement: 'Les prestations sont facturées mensuellement et payables à trente (30) jours date de facture. Tout retard de paiement pourra entraîner la suspension des prestations.',
    confidentialite: 'Chaque partie s\'engage à garder confidentielle toute information de l\'autre partie dont elle aurait connaissance à l\'occasion du présent contrat.',
    litiges: 'En cas de litige, les parties s\'efforceront de trouver une solution amiable. À défaut, le différend sera porté devant les tribunaux compétents de Tunis.'
  };
  // (1.390.490, constat P6-7) Ce que la clause « Durée » dit : « douze (12) mois », « 24 mois », « un an », « two years ». Le chiffre d'abord, le mot sinon ; rien
  // de clair : 0, on ne devine pas une durée.
  const NOMBRES_DITS = { un: 1, une: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, neuf: 9, nine: 9, dix: 10, ten: 10, douze: 12, twelve: 12, 'dix-huit': 18, eighteen: 18, 'vingt-quatre': 24, 'twenty-four': 24, 'trente-six': 36, 'thirty-six': 36 };
  function dureeDeLaClause(texte) {
    const t = plier(texte), unite = '(mois|months?|ans?|annees?|years?)\\b';
    const c = t.match(new RegExp('(\\d+)\\s*\\)?\\s*' + unite)), m = c || t.match(new RegExp('\\b(' + Object.keys(NOMBRES_DITS).sort((a, b) => b.length - a.length).join('|') + ')\\s+' + unite));
    if (!m) return 0;
    const n = c ? Number(m[1]) : NOMBRES_DITS[m[1]];
    return n > 0 && n <= 600 ? n * (/^m/.test(m[2]) ? 1 : 12) : 0;
  }
  // Le terme d'un contrat : `mois` depuis sa signature (`signeLe`), ou depuis sa date quand le jour de la signature n'est pas noté. `reconduit` : ses clauses disent
  // qu'il continue après ce terme (la phrase proposée le dit) ; une facturation qui s'arrêterait là s'arrêterait trop tôt. Sans durée lisible : null.
  function termeDuContrat(contrat) {
    const c = (contrat && contrat.clauses) || {}, mois = dureeDeLaClause(c.duree), debut = contrat && (contrat.signeLe || contrat.date);
    if (!mois || !debut) return null;
    const r = plier(c.reconduction);
    return { mois, debut, signe: !!contrat.signeLe, fin: addDays(addMonths(debut, mois), -1),
      reconduit: /reconduit|reconduction|renouvel|renew/.test(r) && !/(\b(ne|sans|aucune?|not|no)\b|\bn['’])[^.]{0,60}(reconduit|reconduction|renouvel|renew)/.test(r) };
  }
  const CLAUSE_LABELS = [
    ['objet', 'Objet du contrat'], ['duree', 'Durée'], ['reconduction', 'Reconduction'], ['preavis', 'Résiliation et préavis'],
    ['paiement', 'Conditions de paiement'], ['confidentialite', 'Confidentialité'], ['litiges', 'Litiges']
  ];
  // (1.390.395, Y43) Les mêmes, pour un contrat en anglais : il se signait à Berlin avec ses sept clauses en français. À FAIRE
  // RELIRE aussi. La clause de paiement suit ce que le contrat vend : au mois, à l'année, sinon au prix de ses lignes (un
  // forfait déjà payé s'y disait « facturé mensuellement »).
  const CLAUSES_EN = {
    objet: 'The provider undertakes to perform for the client the services described above, under the terms of this agreement.',
    duree: 'This agreement is entered into for a term of twelve (12) months from the date of its signature.',
    reconduction: 'At the end of its term, this agreement is automatically renewed for successive periods of twelve (12) months, unless terminated by either party.',
    preavis: 'Termination is notified by registered letter with acknowledgement of receipt, at least thirty (30) days before the end of the term.',
    paiement: 'The services are invoiced monthly and payable within thirty (30) days of the invoice date. Any late payment may lead to the suspension of the services.',
    confidentialite: 'Each party undertakes to keep confidential any information about the other party that comes to its knowledge in connection with this agreement.',
    litiges: 'In the event of a dispute, the parties will endeavour to find an amicable solution. Failing that, the dispute will be brought before the competent courts of Tunis.'
  };
  const CLAUSE_LABELS_EN = { objet: 'Purpose of the agreement', duree: 'Term', reconduction: 'Renewal', preavis: 'Termination and notice', paiement: 'Payment terms', confidentialite: 'Confidentiality', litiges: 'Disputes' };
  const CLAUSES_PAIEMENT = {
    fr: { mois: DEFAULT_CLAUSES.paiement, an: DEFAULT_CLAUSES.paiement.replace('mensuellement', 'annuellement'),
      prix: DEFAULT_CLAUSES.paiement.replace('facturées mensuellement', 'facturées au prix indiqué ci-dessus, déduction faite des sommes déjà versées,') },
    en: { mois: CLAUSES_EN.paiement, an: CLAUSES_EN.paiement.replace('monthly', 'yearly'),
      prix: CLAUSES_EN.paiement.replace('invoiced monthly', 'invoiced at the price stated above, less any amounts already paid,') }
  };
  const langueDe = (doc, company) => ((doc && doc.lang) || (company || {}).defaultLang) === 'en' ? 'en' : 'fr';
  function clausesProposees(doc, company) {
    const lang = langueDe(doc, company);
    const unites = ((doc && doc.lines) || []).filter(l => l && !estTitre(l)).map(l => plier(l.unit).trim());
    const rythme = unites.includes('mois') ? 'mois' : unites.some(u => /^(an|annee)s?$/.test(u)) ? 'an' : 'prix';
    return { ...(lang === 'en' ? CLAUSES_EN : DEFAULT_CLAUSES), paiement: CLAUSES_PAIEMENT[lang][rythme] };
  }
  const estClauseProposee = (k, texte) => [DEFAULT_CLAUSES[k], CLAUSES_EN[k], ...(k === 'paiement' ? [...Object.values(CLAUSES_PAIEMENT.fr), ...Object.values(CLAUSES_PAIEMENT.en)] : [])].includes(String(texte).trim());
  // Les clauses qu'imprime un contrat. En brouillon, un texte proposé suit la langue et les lignes ; celui qu'une personne a
  // réécrit (ou vidé) reste le sien. Parti chez le client, plus rien ne change : il a ce texte entre les mains.
  function clausesDuContrat(doc, company) {
    const ecrites = (doc && doc.clauses) || {}, parti = !!(doc && doc.status) && doc.status !== 'brouillon';
    if (parti) return { ...DEFAULT_CLAUSES, ...ecrites };
    // (1.390.399) Celles qu'elle a tapées se retiennent (`clausesTapees`) : écrite de sa main, « facturées annuellement » est la
    // phrase de SkanFact mot pour mot, et repartait en « mensuellement ». Un brouillon d'avant n'a pas la marque : le texte décide.
    const out = clausesProposees(doc, company), tapees = (doc && doc.clausesTapees) || [];
    CLAUSE_LABELS.forEach(([k]) => { if (ecrites[k] != null && (tapees.includes(k) || !estClauseProposee(k, ecrites[k]))) out[k] = ecrites[k]; });
    return out;
  }
  // Un texte resté en français sur une pièce en anglais : deux mots que l'anglais n'a pas suffisent.
  const MOTS_FRANCAIS = /(^|[^a-zà-ÿ])(le|les|du|des|une|est|sont|dans|pour|avec|sans|aux|chaque|cette|ce|et|qui|que|sera|seront|par|sur|jours|mois|paiement|payées?|comptant|réception|règlement|prestations?|prestataire|facturée?s?)(?=[^a-zà-ÿ]|$)/gi;
  const resteEnFrancais = texte => (String(texte || '').match(MOTS_FRANCAIS) || []).length >= 2;
  function clausesEnFrancais(doc, company) {
    if (!doc || doc.type !== 'contrat' || langueDe(doc, company) !== 'en') return [];
    const c = clausesDuContrat(doc, company);
    return CLAUSE_LABELS.filter(([k]) => resteEnFrancais(c[k]));
  }

  // ---------- statistiques ----------
  // Bornes d'une période nommée. `kind` : 'annee' | 'trimestre' | 'mois'. `n` = numéro du trimestre (1-4)
  // ou du mois (1-12). Renvoie aussi la même période de l'année précédente, pour la comparaison.
  // (1.390.421) `jour` (aujourd'hui) : une période en cours se compare aux MÊMES jours de l'an dernier, pas à la période entière.
  // Les Statistiques disaient « ▼ 99 % sur la même période de 2026 » le 15 janvier : quinze jours contre douze mois. La fin d'un
  // mois répond à la fin du même mois (le 28/02/2025 au 29/02/2024, le 29/02/2028 au 28/02/2027).
  function periodBounds(kind, year, n, jour) {
    const y = Number(year);
    const last = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const make = (yy, m1, m2) => ({ from: `${yy}-${pad2(m1)}-01`, to: `${yy}-${pad2(m2)}-${pad2(last(yy, m2))}` });
    let cur, label;
    if (kind === 'mois') { const m = Math.min(12, Math.max(1, Number(n) || 1)); cur = make(y, m, m); label = `${MONTHS_FR[m - 1]} ${y}`; }
    else if (kind === 'trimestre') { const q = Math.min(4, Math.max(1, Number(n) || 1)); cur = make(y, q * 3 - 2, q * 3); label = `${q}ᵉ trimestre ${y}`; }
    else { cur = make(y, 1, 12); label = `année ${y}`; }
    const prev = kind === 'mois' ? make(y - 1, Number(n) || 1, Number(n) || 1)
      : kind === 'trimestre' ? make(y - 1, (Number(n) || 1) * 3 - 2, (Number(n) || 1) * 3)
        : make(y - 1, 1, 12);
    const enCours = /^\d{4}-\d{2}-\d{2}$/.test(String(jour || '')) && jour >= cur.from && jour <= cur.to;
    if (enCours) {
      const m = Number(jour.slice(5, 7)), j = Number(jour.slice(8, 10));
      prev.to = `${y - 1}-${pad2(m)}-${pad2(j === last(y, m) ? last(y - 1, m) : j)}`;
    }
    return { ...cur, label, prev, enCours, kind, year: y, n: Number(n) || 0 };
  }

  // Factures et avoirs émis d'une période, avoirs comptés en négatif. Base de tous les chiffres qui suivent.
  function issuedIn(data, fromIso, toIso) {
    return (data.documents || []).filter(d => (d.type === 'facture' || d.type === 'avoir')
      && d.status !== 'brouillon' && d.status !== 'annulée' && inPeriod(d.date, fromIso, toIso));
  }
  // (1.323.0) La facture qui revend un bien de l'entreprise et l'avoir qui la corrige (`estCession`), reconnus en une passe : un
  // avoir se reconnaît à sa facture, et chercher celle-ci pour chacun des mille avoirs d'un commerce relirait toutes les pièces.
  const facturesDeBiens = data => new Set((data.documents || []).filter(d => d.type === 'facture' && d.assetId).map(d => d.id));
  const estRevente = (d, biens) => (d.type === 'facture' ? !!d.assetId : d.type === 'avoir' && biens.has(d.creditOf));
  // (1.323.0) Les ventes du métier d'une période : les pièces émises sans la revente d'un bien. Son prix va aux produits des
  // cessions (775) chez le comptable (`ventes.ts`, le serveur), hors des comptes 70 que le Cabinet lit comme le chiffre
  // d'affaires du dossier : les Statistiques comptaient l'utilitaire revendu dans « Vendu HT », dans le meilleur client et
  // dans ce qui se vend le mieux, et la page Marges en faisait une marge sans coût connu. Deux chemins, un chiffre.
  function ventesDuMetier(data, fromIso, toIso) {
    const docs = issuedIn(data, fromIso, toIso);
    const biens = facturesDeBiens(data);
    return docs.some(d => estRevente(d, biens)) ? docs.filter(d => !estRevente(d, biens)) : docs;
  }
  // (1.323.0) Ce que la période a revendu de ses biens, dit à part : par bien (sa facture, l'avoir qui la corrige en moins), le
  // HT et la TVA en devise de base. La TVA d'une revente se reverse comme celle d'une vente : la TVA collectée la compte
  // (À VÉRIFIER avec le comptable : la revente d'un bien dont la TVA n'a pas été déduite à l'achat).
  function cessionsSur(data, company, fromIso, toIso) {
    const biens = facturesDeBiens(data);
    const noms = new Map((data.assets || []).map(a => [a.id, a.label || '']));
    const parBien = new Map();
    let ht = 0, tva = 0;
    issuedIn(data, fromIso, toIso).forEach(d => {
      if (!estRevente(d, biens)) return;
      const f = d.type === 'facture' ? d : (data.documents || []).find(x => x.id === d.creditOf) || {};
      const t = computeTotals(d, company), sign = d.type === 'avoir' ? -1 : 1;
      const v = round3(sign * toBase(d, t.netHT, company)), x = round3(sign * toBase(d, t.totalVAT, company));
      ht = round3(ht + v); tva = round3(tva + x);
      const b = parBien.get(f.assetId) || { assetId: f.assetId || '', label: noms.get(f.assetId) || ((t.lines || [])[0] || {}).label || 'Un bien', ht: 0, pieces: [] };
      b.ht = round3(b.ht + v); b.pieces.push({ id: d.id, number: d.number || '', date: d.date, type: d.type });
      parBien.set(f.assetId, b);
    });
    return { ht, tva, biens: [...parBien.values()] };
  }
  function salesTotals(data, company, fromIso, toIso) {
    const docs = ventesDuMetier(data, fromIso, toIso);
    let ht = 0, ttc = 0, vat = 0;
    docs.forEach(d => {
      const t = computeTotals(d, company), sign = d.type === 'avoir' ? -1 : 1;
      ht = round3(ht + sign * toBase(d, t.netHT, company));
      ttc = round3(ttc + sign * toBase(d, t.totalTTC, company));
      vat = round3(vat + sign * toBase(d, t.totalVAT, company));
    });
    const invoices = docs.filter(d => d.type === 'facture').length;
    const cession = cessionsSur(data, company, fromIso, toIso);
    // `vat` est celle des ventes du métier (ht + vat + timbres = ttc) ; la TVA collectée de la période y ajoute `cession.tva`.
    return { ht, ttc, vat, count: docs.length, invoices, avgTicket: invoices ? round3(ht / invoices) : 0, cession, tvaCollectee: round3(vat + cession.tva) };
  }

  // CA HT mois par mois sur une période quelconque (sert au graphique et à la saisonnalité).
  function revenueByMonth(data, company, fromIso, toIso) {
    const out = [];
    let y = Number(fromIso.slice(0, 4)), m = Number(fromIso.slice(5, 7));
    const endY = Number(toIso.slice(0, 4)), endM = Number(toIso.slice(5, 7));
    let guard = 0;
    while ((y < endY || (y === endY && m <= endM)) && guard++ < 240) {
      out.push({ month: `${y}-${pad2(m)}`, label: MONTHS_SHORT[m - 1], ht: 0, count: 0 });
      m++; if (m > 12) { m = 1; y++; }
    }
    const byKey = Object.fromEntries(out.map(x => [x.month, x]));
    ventesDuMetier(data, fromIso, toIso).forEach(d => {
      const k = (d.date || '').slice(0, 7);
      if (!byKey[k]) return;
      byKey[k].ht = round3(byKey[k].ht + (d.type === 'avoir' ? -1 : 1) * toBase(d, computeTotals(d, company).netHT, company));
      byKey[k].count++;
    });
    return out;
  }

  // Prestations les plus vendues sur la période, regroupées par libellé (les lignes de déduction d'acompte sont ignorées).
  function topItems(data, company, fromIso, toIso, limit) {
    const totals = {};
    ventesDuMetier(data, fromIso, toIso).forEach(d => {
      const sign = d.type === 'avoir' ? -1 : 1;
      const tt = computeTotals(d, company);
      // La remise globale ampute le prix de chaque prestation (10.14.0) : sans elle, le « top » des
      // Statistiques additionnait les lignes AVANT remise, et disait d'une prestation vendue sur une
      // facture remisée plus que la page Marges, qui la compte depuis la 3.4.0 (`documentMargin`).
      const factor = facteurRemise(tt);
      tt.lines.forEach(l => {
        // Un acompte facturé, et sa déduction sur la facture de solde, sont du chiffre d'affaires de
        // LEUR mois — la règle de `marginBy` (10.14.0). Les ignorer faisait dire au « top » de mars
        // 340 DT quand la carte d'à côté annonçait 1 509 DT, et à celui de mai la prestation entière
        // quand le mois n'en facturait que le solde. Une ligne à part, comme sur la page Marges.
        if (l.noDiscount) {
          const t = totals.__acomptes__ || (totals.__acomptes__ = { label: 'Acomptes facturés (repris au solde)', ht: 0, qty: 0, count: 0, acomptes: true });
          t.ht = round3(t.ht + sign * toBase(d, l.ht, company));
          return;
        }
        const key = (l.label || '').trim().toLowerCase();
        if (!key) return;
        const t = totals[key] || (totals[key] = { label: (l.label || '').trim(), ht: 0, qty: 0, count: 0 });
        t.ht = round3(t.ht + sign * toBase(d, round3(l.ht * factor), company));
        t.qty = round3(t.qty + sign * (Number(l.qty) || 0));
        t.count++;
      });
    });
    // Un acompte et sa déduction dans la même période s'annulent : une ligne à zéro n'apprend rien.
    return Object.values(totals).filter(t => !t.acomptes || Math.abs(t.ht) > 0.0005).sort((a, b) => b.ht - a.ht).slice(0, limit || 8);
  }

  // (1.284.0, revue du Stock S5) Ce qu'un article s'est vendu sur la période : la quantité et le chiffre HT (remise
  // globale comprise, en devise de base), factures émises moins avoirs — la règle de `topItems`, mais par article (son
  // identifiant), pas par libellé : un article renommé reste le même.
  function ventesDeLArticle(data, company, itemId, fromIso, toIso) {
    // (1.390.398, Skander) Une facture et son avoir ne font pas « 2 factures » : les avoirs se comptent à part.
    let ht = 0, qty = 0, pieces = 0, avoirs = 0;
    ventesDuMetier(data, fromIso, toIso).forEach(d => {
      const sign = d.type === 'avoir' ? -1 : 1;
      const tt = computeTotals(d, company);
      const factor = facteurRemise(tt);
      let vu = false;
      tt.lines.forEach(l => {
        if (l.noDiscount || l.itemId !== itemId) return;
        ht = round3(ht + sign * toBase(d, round3(l.ht * factor), company));
        qty = round3(qty + sign * (Number(l.qty) || 0));
        vu = true;
      });
      if (vu) { if (sign < 0) avoirs++; else pieces++; }
    });
    return { ht, qty, pieces, avoirs };
  }

  // Clients nouveaux sur la période (première facture dedans) et clients endormis (plus rien depuis `dormantDays`).
  function clientMovement(data, company, fromIso, toIso, dormantDays, todayIso) {
    const t = todayIso || today();
    const seuil = Number(dormantDays) || 180;
    const nouveaux = [], dormants = [];
    const inside = ventesDuMetier(data, fromIso, toIso);
    // Les pièces se rangent par client UNE fois (10.14.0) : relire toutes les pièces pour chacun des
    // mille cinq cents clients coûtait un tiers de seconde à chaque ouverture des Statistiques.
    const parClient = new Map(), dedans = new Map();
    // (1.323.0) Celui qui rachète l'utilitaire n'est pas un nouveau client du métier.
    const biens = facturesDeBiens(data);
    (data.documents || []).forEach(d => {
      if (!(d.type === 'facture' || d.type === 'avoir') || d.status === 'brouillon' || d.status === 'annulée' || !d.date || estRevente(d, biens)) return;
      if (!parClient.has(d.clientId)) parClient.set(d.clientId, []);
      parClient.get(d.clientId).push(d.date);
    });
    inside.forEach(d => { if (!dedans.has(d.clientId)) dedans.set(d.clientId, []); dedans.get(d.clientId).push(d); });
    (data.clients || []).forEach(c => {
      const dates = (parClient.get(c.id) || []).slice().sort();
      if (!dates.length) return;
      const first = dates[0], last = dates[dates.length - 1];
      const ht = round3((dedans.get(c.id) || [])
        .reduce((s, d) => s + (d.type === 'avoir' ? -1 : 1) * toBase(d, computeTotals(d, company).netHT, company), 0));
      if (inPeriod(first, fromIso, toIso)) nouveaux.push({ clientId: c.id, name: c.name, since: first, ht });
      const idle = daysBetween(last, t);
      if (idle >= seuil) dormants.push({ clientId: c.id, name: c.name, last, days: idle });
    });
    return {
      nouveaux: nouveaux.sort((a, b) => b.ht - a.ht),
      dormants: dormants.sort((a, b) => b.days - a.days)
    };
  }

  // Âge des impayés : ce qui reste dû, rangé par retard. Un bon indicateur de ce qui part en créance douteuse.
  // Les tranches d'âge vivent dans `compta.js` depuis la 9.5.0 : le Cabinet en a besoin et ne
  // charge pas core.js. Deux définitions donneraient deux balances âgées qui ne disent pas la
  // même chose — c'est exactement ce que ce module partagé existe pour empêcher.
  const AGING_BUCKETS = Compta.AGING_BUCKETS;
  function agedReceivables(data, company, todayIso) {
    const t = todayIso || today();
    const buckets = AGING_BUCKETS.map(([min, max, label]) => ({ label, min, max, amount: 0, count: 0 }));
    let total = 0;
    const ranger = (amount, late) => {
      const b = buckets.find(x => late >= x.min && late <= x.max) || buckets[0];
      b.amount = round3(b.amount + amount); b.count++;
      total = round3(total + amount);
    };
    (data.documents || []).filter(d => d.type === 'facture' && d.status !== 'brouillon' && d.status !== 'annulée').forEach(d => {
      const rest = invoiceBalance(d, data, company).remaining;
      if (rest <= 0.0005) return;
      ranger(round3(toBase(d, rest, company)), d.dueDate && d.dueDate < t ? daysBetween(d.dueDate, t) : 0);
    });
    // (1.390.497, constat 171) Celles d'avant SkanFact aussi : « Total dû aujourd'hui » les oubliait.
    ventesAvantOuvertes(data, t).liste.forEach(x => ranger(x.reste, x.retard));
    return { buckets, total };
  }

  // ---------- le relevé de compte d'un client (10.2.0) ----------
  // Le document qui manquait le plus au quotidien : « qu'est-ce que ce client me doit, en tout ? »
  // Une relance porte sur UNE facture ; un client qui en a six ouvertes reçoit six relances et
  // recompose le total lui-même — ou ne le fait pas. Le relevé est la pièce qu'on envoie à la
  // comptabilité d'en face pour qu'elle rapproche son compte du nôtre.
  //
  // Il ne se saisit pas et ne s'enregistre pas : il se DÉDUIT des pièces à l'instant où on
  // l'imprime, comme les statuts (règle « les statuts ne se saisissent jamais à la main »). Un
  // relevé rangé se périmerait à l'encaissement suivant.
  //
  // Le relevé qu'on ENVOIE (`opts.natif`, 10.14.1, DEV-12) parle la devise et la langue du client :
  // un client facturé en euros recevait « 3 190,202 DT » pour une facture de 952,30 €, en français,
  // et ne pouvait rapprocher aucune ligne de son compte. Quand toutes ses pièces sont dans UNE
  // devise, le relevé est dans cette devise ; quand elles en mêlent plusieurs, il reste dans celle de
  // la société et chaque pièce étrangère rappelle son montant d'origine. Sans `natif` (la fiche, le
  // menu), tout reste en devise de la société — c'est là qu'on additionne.
  // (1.390.388) Ce que les factures et avoirs émis laissent au compte 411, morceau par morceau : le reste à encaisser (le net),
  // plus la retenue que les clients garderont en payant, moins ce qu'on leur doit (trop-perçus, avoirs libres). Un trop-perçu
  // oublié faisait annoncer 194,593 DT de plus au 411 quand la balance en portait 191,599.
  // (1.390.390) Le solde se LIT dans les écritures (les ventes et les encaissements) : en euros, elles convertissent la facture et
  // chaque règlement à part, et le reste converti d'un coup tombait un millime à côté (32,835 pour 32,834). Le millime va à ce
  // qu'on leur doit, sinon à la retenue : les morceaux retombent toujours sur le solde.
  function compteClients(data, company) {
    let ouvert = 0, enLeurFaveur = 0, retenue = 0;
    // (1.390.497) Un règlement d'une facture d'avant SkanFact passe au 411 sans qu'aucune vente d'ici ne l'y ait mis : il se remet, sinon il se lisait « en leur faveur ».
    const avant = (data.ventesAvant || []).reduce((s, v) => s + (v.payments || []).reduce((x, p) => x + (Number(p.amount) || 0) + (Number(p.rs) || 0), 0), 0);
    const solde = round3(avant + journalEntries(data, company, {}, { sections: ['ventes', 'encaissements'] })
      .filter(e => e.role === 'clients').reduce((s, e) => s + e.debit - e.credit, 0));
    (data.documents || []).forEach(d => {
      if ((d.type !== 'facture' && d.type !== 'avoir') || d.status === 'brouillon' || d.status === 'annulée' || !d.number) return;
      retenue = round3(retenue + retenueASubir(d, data, company));
      if (d.type === 'facture' && Number(d.withholdingRate) > 0 && (d.payments || []).some(p => effetAVenir(p))) {
        const parts = retenueSubie(d, data, company).parts;
        (d.payments || []).forEach((p, i) => { if (effetAVenir(p)) retenue = round3(retenue + toBase(d, parts[cleReglement(p, i)] || 0, company)); });
      }
      const reste = d.type === 'facture' ? invoiceBalance(d, data, company).remaining : d.creditOf ? 0 : -computeTotals(d, company).netToPay;
      const enBase = round3(toBase(d, reste, company));
      if (enBase > 0) ouvert = round3(ouvert + enBase); else enLeurFaveur = round3(enLeurFaveur - enBase);
    });
    const ecart = round3(solde - ouvert);
    if (enLeurFaveur > 0.0005) enLeurFaveur = round3(retenue - ecart); else if (retenue > 0.0005) retenue = ecart;
    return { ouvert, retenue, enLeurFaveur, ecart, solde };
  }
  function releveClient(data, clientId, company, opts) {
    opts = opts || {};
    const t = opts.date || today();
    const client = (data.clients || []).find(c => c.id === clientId) || {};
    const lignes = [];
    const base = normCurrency(company.currency || 'DT');
    const pieces = (data.documents || [])
      .filter(d => d.clientId === clientId && (d.type === 'facture' || d.type === 'avoir')
        && d.status !== 'brouillon' && d.status !== 'annulée' && d.date <= t);
    // (1.390.497, constat 171) « Qu'est-ce que je vous dois, en tout ? » : ses factures d'avant SkanFact y sont, avec ce qui en restait dû ce jour-là.
    const avant = ventesAvantDuClient(data, clientId).liste.filter(v => !v.date || v.date <= t).map(v => ({ v, reste: round3((v.payments || [])
      .filter(q => t < today() && q.date > t).reduce((s, q) => s + (Number(q.amount) || 0) + (Number(q.rs) || 0), Number(v.reste) || 0)) })).filter(x => x.reste > 0.0005);
    const devises = [...new Set(pieces.map(d => normCurrency(d.currency || base)).concat(avant.length ? base : []))];
    const devise = opts.natif && devises.length === 1 ? devises[0] : base;
    const natif = devise !== base;
    const conv = (d, x) => natif ? round3(x) : toBase(d, x, company);
    const origine = (d, x) => opts.natif && !natif && normCurrency(d.currency || base) !== base ? money(x, normCurrency(d.currency), null, lang) : '';
    const lang = !opts.natif ? 'fr' : client.lang === 'en' || client.lang === 'fr' ? client.lang
      : pieces.length && pieces.every(d => d.lang === 'en') ? 'en' : (company.defaultLang === 'en' ? 'en' : 'fr');
    // (1.379.7, issue 15 V-4) Arrêté à une date PASSÉE, le relevé dit la situation de ce jour-là : les règlements et les
    // avoirs venus après ne comptent pas. Il ne montrait que ce qui reste ouvert aujourd'hui, et disait « soldé » d'un
    // client qui devait de l'argent à la date choisie.
    const passe = t < today();
    const vu = !passe ? data : { ...data, documents: (data.documents || []).filter(x => !x.date || x.date <= t)
      .map(x => x.clientId === clientId && Array.isArray(x.payments) ? { ...x, payments: x.payments.filter(q => !q || !q.date || q.date <= t) } : x) };
    pieces
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      .forEach(d => {
        if (d.type === 'avoir') {
          // Un avoir qui vient en déduction d'une facture est DÉJÀ compté dans le reste dû de cette
          // facture (`invoiceBalance`) : le remontrer ferait un relevé deux fois trop favorable.
          // Seul un avoir libre — non rattaché — est une somme que le client peut encore employer.
          if (d.creditOf) return;
          const natNet = computeTotals(d, company).netToPay;
          const net = round3(conv(d, natNet));
          if (net <= 0.0005) return;
          lignes.push({ id: d.id, type: 'avoir', date: d.date, number: d.number || '', dueDate: '',
            libelle: d.subject || '', montant: -net, regle: 0, reste: -net, retard: 0, origine: origine(d, -natNet) });
          return;
        }
        const b = invoiceBalance(passe ? vu.documents.find(x => x.id === d.id) || d : d, vu, company);
        // Une facture payée plus qu'elle ne vaut porte une somme due AU CLIENT (10.14.0) : le relevé
        // la sautait comme une facture soldée, et le total disait au client qu'il devait plus qu'en
        // réalité. Elle s'écrit comme un avoir libre : un montant qu'il peut encore employer.
        if (b.remaining < -0.0005) {
          const trop = round3(conv(d, -b.remaining));
          lignes.push({ id: d.id, type: 'tropPercu', date: d.date, number: d.number || '', dueDate: '',
            libelle: '', montant: -trop, regle: 0, reste: -trop, retard: 0, origine: origine(d, b.remaining) });
          return;
        }
        if (b.remaining <= 0.0005) return;
        const montant = round3(conv(d, b.totals.netToPay));
        const reste = round3(conv(d, b.remaining));
        lignes.push({
          // (1.390.392) Un ticket à crédit qui a sa facture : le client la connaît par son numéro à elle.
          id: d.id, type: 'facture', date: d.date, number: numeroPourLeClient(d, data), dueDate: d.dueDate || '',
          libelle: d.subject || '', ...(d.recurringId ? { contrat: true } : {}), montant, regle: round3(montant - reste), reste,
          retard: d.dueDate && d.dueDate < t ? daysBetween(d.dueDate, t) : 0, origine: origine(d, b.remaining)
        });
      });
    avant.forEach(({ v, reste }) => lignes.push({ id: v.id, type: 'facture', avant: true, date: v.date, number: v.number || '', dueDate: v.dueDate || '', libelle: v.subject || '',
      montant: round3(Number(v.ttc) || 0), regle: round3((Number(v.ttc) || 0) - reste), reste, retard: v.dueDate && v.dueDate < t ? daysBetween(v.dueDate, t) : 0, origine: '' }));
    if (avant.length) lignes.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const somme = k => round3(lignes.reduce((s, l) => s + l[k], 0));
    const echu = round3(lignes.filter(l => l.retard > 0).reduce((s, l) => s + l.reste, 0));
    // Le relevé dit ce que le client VERSERA (le net) ; son compte chez lui, comme le nôtre, porte
    // aussi la retenue qu'il gardera pour l'État en payant (10.14.0). Elle se dit à part, pour que sa
    // comptabilité rapproche son 401 du total sans deviner d'où vient l'écart.
    // (issue 15 V-4) La retenue encore à subir se lit, comme les restes dus, sur l'état du jour du relevé (`vu`).
    const rsASubir = round3((vu.documents || [])
      .filter(d => d.clientId === clientId && (d.type === 'facture' || d.type === 'avoir') && d.date <= t)
      .reduce((s, d) => s + retenueASubir(d, vu, company, natif), 0));
    return {
      client, date: t, currency: devise, lang, lignes, rsASubir,
      montant: somme('montant'), regle: somme('regle'), total: somme('reste'),
      echu, aVenir: round3(somme('reste') - echu),
      plusAncien: lignes.reduce((n, l) => Math.max(n, l.retard), 0)
    };
  }

  // Le relevé imprimable. Un document à part, comme les pièces du personnel (5.1.0) : ce n'est pas
  // une facture, il ne porte ni numéro, ni TVA, ni timbre — l'y faire passer par `documentHtml`
  // lui donnerait des mentions légales qui n'ont rien à y faire.
  // Le mail qui accompagne le relevé, dans la langue et la devise du relevé (10.14.1, DEV-12) : il
  // disait « Solde restant dû : 3 190,202 DT » en français à un client facturé 952,30 € en anglais.
  function mailReleve(r, company) {
    const en = r.lang === 'en', cur = r.currency, nom = (company || {}).name || '';
    const m = n => money(n, cur, null, en ? 'en' : 'fr');
    const d = fmtDateLangue(r.date, r.lang);
    if (en) {
      return {
        subject: `Statement of account as at ${d} — ${nom}`,
        body: `Hello,\n\nPlease find attached the statement of your account as at ${d}.\n\n`
          + (r.total > 0.0005 ? `Balance due: ${m(r.total)}${r.echu > 0.0005 ? `, of which ${m(r.echu)} overdue` : ''}.\n\n`
            : r.total < -0.0005 ? `Your account shows a balance in your favour of ${m(-r.total)}.\n\n` : 'Your account is settled. Thank you for your trust.\n\n')
          + `If a payment crossed with this message, please disregard it.\n\nBest regards,\n${nom}`
      };
    }
    return {
      subject: `Relevé de compte au ${d} — ${nom}`,
      body: `Bonjour,\n\nVous trouverez ci-joint le relevé de votre compte au ${d}.\n\n`
        + (r.total > 0.0005 ? `Solde restant dû : ${m(r.total)}${r.echu > 0.0005 ? `, dont ${m(r.echu)} échu` : ''}.\n\n`
          : r.total < -0.0005 ? `Votre compte présente un solde en votre faveur de ${m(-r.total)}.\n\n` : 'Votre compte est soldé. Merci de votre confiance.\n\n')
        + `Si un règlement s'est croisé avec cet envoi, merci de ne pas en tenir compte.\n\nCordialement,\n${nom}`
    };
  }
  // Les mots du relevé, dans les deux langues des pièces (10.14.1, DEV-12).
  const RELEVE_MOTS = {
    fr: { titre: 'Relevé de compte', asof: 'Situation arrêtée au', date: 'Date', piece: 'Pièce', objet: 'Objet', echeance: 'Échéance',
      montant: 'Montant', regle: 'Réglé', reste: 'Reste dû', retard: n => `${n} j de retard`, total: 'Total dû au', faveur: 'Solde en votre faveur au',
      echu: 'Échu', aVenir: 'À échoir', solde: 'Aucune pièce ouverte à cette date : le compte est soldé. Merci de votre confiance.',
      virement: 'Règlement par virement :', rappel: 'Ce relevé ne remplace pas les factures qu\'il récapitule. Si un règlement s\'est croisé avec son envoi, merci de ne pas en tenir compte.',
      avoir: 'Avoir', trop: 'Trop-perçu à rendre', origine: 'pièce en', mf: 'MF' },
    en: { titre: 'Statement of account', asof: 'Balance as at', date: 'Date', piece: 'Document', objet: 'Subject', echeance: 'Due date',
      montant: 'Amount', regle: 'Paid', reste: 'Balance due', retard: n => `${n} day${n > 1 ? 's' : ''} overdue`, total: 'Total due as at', faveur: 'Balance in your favour as at',
      echu: 'Overdue', aVenir: 'Not yet due', solde: 'No open item at this date: the account is settled. Thank you for your trust.',
      virement: 'Payment by bank transfer:', rappel: 'This statement does not replace the invoices it summarises. If a payment crossed with it, please disregard it.',
      avoir: 'Credit note', trop: 'Overpayment to refund', origine: 'document in', mf: 'Tax ID' }
  };
  function releveHtml(releve, company, opts) {
    opts = opts || {};
    const r = releve;
    const cur = r.currency;
    const lang = r.lang === 'en' ? 'en' : 'fr';
    const W = RELEVE_MOTS[lang];
    const fmt = n => money(n, null, decimalsFor(cur), lang);
    const dt = iso => fmtDateLangue(iso, lang);
    const libelle = l => dansSaLangue(l.libelle, lang, l.contrat) || (l.type === 'avoir' ? W.avoir : l.type === 'tropPercu' ? W.trop : '');
    const ink = company.primaryColor || '#1b2430';
    const accent = company.accentColor || '#0f9d8f';
    const hex = accent.replace('#', '');
    const [rr, gg, bb] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    const tint = a => `rgba(${rr}, ${gg}, ${bb}, ${a})`;
    const c = r.client || {};
    return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8">
<title>${W.titre} — ${escapeHtml(c.name || '')}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; color: ${ink}; font-size: 10pt; line-height: 1.55; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 210mm; min-height: 297mm; padding: 18mm 18mm; background: #fff; display: flex; flex-direction: column; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; padding-bottom: 14px; border-bottom: 2px solid ${tint(0.35)}; }
  .co-name { font-size: 14pt; font-weight: 700; }
  .co-sub { font-size: 8pt; color: #6a7480; line-height: 1.5; }
  h1 { font-size: 15pt; letter-spacing: 1.2px; text-transform: uppercase; color: ${accent}; margin: 24px 0 4px; }
  .asof { font-size: 9pt; color: #6a7480; margin: 0 0 18px; }
  .who { margin: 0 0 18px; padding: 10px 14px; background: ${tint(0.07)}; border-inline-start: 3px solid ${accent}; border-radius: 0 6px 6px 0; }
  .who b { font-size: 11pt; }
  table.l { width: 100%; border-collapse: collapse; }
  table.l th { font-size: 8pt; text-transform: uppercase; letter-spacing: .6px; color: #6a7480; text-align: start; padding: 6px 7px; border-bottom: 1.5px solid ${tint(0.4)}; }
  table.l td { padding: 6px 7px; border-bottom: 1px solid #eef1f4; vertical-align: top; }
  table.l td.n, table.l th.n { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.late td { background: rgba(214, 69, 65, .06); }
  .lateflag { color: #b4322e; font-size: 8pt; }
  tr.tot td { border-top: 1.5px solid ${ink}; border-bottom: none; font-weight: 700; font-size: 11.5pt; padding-top: 9px; }
  .recap { margin-top: 16px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
  .recap > div { border: 1px solid #e6eaee; border-radius: 8px; padding: 9px 12px; }
  .recap .k { font-size: 8pt; text-transform: uppercase; letter-spacing: .6px; color: #6a7480; }
  .recap .v { font-size: 12pt; font-weight: 700; font-variant-numeric: tabular-nums; }
  .pay { margin-top: 16px; font-size: 9pt; }
  .foot { margin-top: auto; padding-top: 10px; border-top: 1px solid #eef1f4; font-size: 7.5pt; color: #8b949e; text-align: center; }
</style></head>
<body><div class="page">
  <div class="head">
    <div><div class="co-name">${escapeHtml(company.name || '')}</div>
      <div class="co-sub">${escapeHtml(company.address || '').replace(/\n/g, '<br>')}
        ${company.matricule ? `<br>${W.mf} : ${escapeHtml(matriculeLisible(company.matricule))}` : ''}</div></div>
    <div class="co-sub" style="text-align:end">${company.phone ? escapeHtml(company.phone) + '<br>' : ''}${company.email ? escapeHtml(company.email) : ''}</div>
  </div>
  <h1>${W.titre}</h1>
  <p class="asof">${W.asof} ${dt(r.date)}${opts.stampText ? ' — ' + escapeHtml(opts.stampText) : ''}</p>
  <div class="who"><b>${escapeHtml(c.name || '')}</b>${c.matricule ? `<br>${W.mf} : ${escapeHtml(matriculeLisible(c.matricule))}` : ''}
    ${adresseImprimee(c) ? '<br>' + escapeHtml(adresseImprimee(c)).replace(/\n/g, '<br>') : ''}</div>
  ${r.lignes.length ? `<table class="l">
    <thead><tr><th>${W.date}</th><th>${W.piece}</th><th>${W.objet}</th><th>${W.echeance}</th><th class="n">${W.montant}</th><th class="n">${W.regle}</th><th class="n">${W.reste}</th></tr></thead>
    <tbody>
      ${r.lignes.map(l => `<tr class="${l.retard > 0 ? 'late' : ''}">
        <td>${dt(l.date)}</td>
        <td>${escapeHtml(l.number || '—')}</td>
        <td>${escapeHtml(libelle(l))}${l.origine ? `<div class="lateflag" style="color:#6a7480">${W.origine} ${escapeHtml(l.origine)}</div>` : ''}</td>
        <td>${l.dueDate ? dt(l.dueDate) : '—'}${l.retard > 0 ? `<div class="lateflag">${W.retard(l.retard)}</div>` : ''}</td>
        <td class="n">${fmt(l.montant)}</td>
        <td class="n">${l.regle ? fmt(l.regle) : '—'}</td>
        <td class="n">${fmt(l.reste)}</td></tr>`).join('')}
      ${/* Un compte qui penche en faveur du client le DIT (10.14.0) : « Total dû : −505,560 » se lit
         comme une faute de frappe, et c'est le client qui la lit. */''}<tr class="tot"><td colspan="6">${r.total < -0.0005 ? W.faveur : W.total} ${dt(r.date)}</td><td class="n">${fmt(Math.abs(r.total))} ${escapeHtml(deviseEcrite(cur, lang))}</td></tr>
    </tbody></table>
  ${r.total < -0.0005 ? '' : `<div class="recap">
    <div><div class="k">${W.echu}</div><div class="v">${fmt(r.echu)} ${escapeHtml(deviseEcrite(cur, lang))}</div></div>
    <div><div class="k">${W.aVenir}</div><div class="v">${fmt(r.aVenir)} ${escapeHtml(deviseEcrite(cur, lang))}</div></div>
  </div>`}`
    : `<p>${W.solde}</p>`}
  ${r.total > 0.0005 && company.rib ? `<p class="pay">${W.virement} <b>${lignesDuCompte(company, lang === 'en' || normCurrency(cur) !== normCurrency(company.currency || 'DT'), '').map(([k, v]) => escapeHtml([k, v].filter(x => x && x !== 'RIB').join(' '))).join(' · ')}</b>${company.bank ? ' — ' + escapeHtml(company.bank) : ''}</p>` : ''}
  <p class="pay">${W.rappel}</p>
  <div class="foot">${escapeHtml(company.name || '')}${company.matricule ? ` — ${W.mf} ` + escapeHtml(matriculeLisible(company.matricule)) : ''}</div>
</div></body></html>`;
  }

  // Classement des payeurs : délai moyen constaté par client, sur ses factures soldées.
  function payerRanking(data, company, limit) {
    const out = [];
    (data.clients || []).forEach(c => {
      const delays = [];
      (data.documents || []).filter(d => d.type === 'facture' && d.clientId === c.id && d.status !== 'brouillon' && d.status !== 'annulée').forEach(d => {
        if (effectiveStatus(d, data, company, '9999-12-31') !== 'payée' || !(d.payments || []).length) return;
        const last = dateDernierReglement(d);
        if (last && d.date) delays.push(delaiConstate(d.date, last));
      });
      if (delays.length) out.push({ clientId: c.id, name: c.name, delay: Math.round(delays.reduce((s, x) => s + x, 0) / delays.length), count: delays.length });
    });
    out.sort((a, b) => a.delay - b.delay);
    // 10.12.0 — un client ne peut pas être à la fois parmi les plus rapides et les plus lents : avec
    // un seul payeur, la page le rangeait dans les deux colonnes, « 0 j » des deux côtés. Les rapides
    // prennent la première moitié, les lents ce qui reste.
    const k = limit || 5;
    const rapides = out.slice(0, Math.min(k, Math.ceil(out.length / 2)));
    return { rapides, lents: out.slice(rapides.length).reverse().slice(0, k), tous: out };
  }

  // Devis de la période : issue de chacun, montants gagnés et perdus, délai moyen de réponse.
  function quoteFunnel(data, company, fromIso, toIso, todayIso) {
    const t = todayIso || today();
    const quotes = (data.documents || []).filter(d => d.type === 'devis' && d.status !== 'brouillon' && inPeriod(d.date, fromIso, toIso));
    const amount = d => toBase(d, computeTotals(d, company).totalTTC, company);
    const sum = list => round3(list.reduce((s, d) => s + amount(d), 0));
    const accepted = quotes.filter(d => d.status === 'accepté');
    const refused = quotes.filter(d => d.status === 'refusé');
    const expired = quotes.filter(d => effectiveStatus(d, data, company, t) === 'expiré');
    const pending = quotes.filter(d => d.status !== 'accepté' && d.status !== 'refusé' && effectiveStatus(d, data, company, t) !== 'expiré');
    // Délai de réponse : on n'a pas de date de décision, on prend la date de la facture qui en découle.
    const delays = [];
    accepted.forEach(q => {
      const inv = (data.documents || []).filter(d => d.type === 'facture' && d.fromQuoteId === q.id).map(d => d.date).filter(Boolean).sort()[0];
      if (inv && q.date) delays.push(delaiConstate(q.date, inv));
    });
    const decided = accepted.length + refused.length;
    return {
      total: quotes.length,
      accepted: accepted.length, refused: refused.length, expired: expired.length, pending: pending.length,
      acceptedAmount: sum(accepted), refusedAmount: sum(refused), expiredAmount: sum(expired), pendingAmount: sum(pending),
      rate: decided ? Math.round(accepted.length / decided * 100) : null,
      replyDelay: delays.length ? Math.round(delays.reduce((s, x) => s + x, 0) / delays.length) : null
    };
  }

  // Objectif annuel : où on en est, et où on devrait en être à cette date de l'année.
  // (1.390.480, constat 31) `debutIso` : le jour de la première facture, quand elle est de cette année-là. Un objectif vaut pour douze mois : la première année, le rythme se
  // compte depuis elle (née le 23 décembre, une entreprise se lisait « en retard » de tout ce qu'elle n'avait pas pu vendre avant d'exister). `fini` : l'année est passée.
  function objectiveProgress(target, ht, todayIso, year, debutIso) {
    const goal = Number(target) || 0;
    if (goal <= 0) return null;
    const t = todayIso || today();
    const y = Number(year) || Number(t.slice(0, 4)), fini = t > `${y}-12-31`;
    const debut = debutIso && String(debutIso).slice(0, 4) === String(y) && String(debutIso) > `${y}-01-31` && String(debutIso) <= t ? String(debutIso) : '';
    const elapsed = t < `${y}-01-01` ? 0 : daysBetween(debut || `${y}-01-01`, fini ? `${y}-12-31` : t) + 1;
    const yearDays = daysBetween(`${y}-01-01`, `${y}-12-31`) + 1;
    const part = Math.min(1, Math.max(0, elapsed / yearDays));
    const expected = round3(goal * part);
    const months = Math.max(1, Math.round((1 - part) * 12));
    return {
      goal, ht, pct: Math.round(ht / goal * 100), expected, expectedPct: Math.round(part * 100),
      ahead: round3(ht - expected), remaining: round3(Math.max(0, goal - ht)),
      perMonth: round3(Math.max(0, goal - ht) / months), monthsLeft: months, fini, debut
    };
  }
  // Le jour de la première facture d'une entreprise qui commence : vide si elle vendait déjà avant SkanFact.
  function premiereFacture(data) {
    if ((data.ventesAvant || []).length) return '';
    return (data.documents || []).reduce((d, x) => (x && x.type === 'facture' && isIssued(x) && x.date && (!d || x.date < d) ? x.date : d), '');
  }

  // ---------- (1.296.0) la revue des Statistiques ----------
  // Le chiffre d'affaires d'une période partagé entre les factures et le comptoir : la même assiette que `salesTotals`
  // (factures et avoirs émis, avoirs en moins, en devise de base), coupée en deux. Un ticket de caisse est une facture
  // marquée `ticket` ; l'avoir d'un retour au comptoir porte le ticket dans `creditOf` : il compte au comptoir. Le panier
  // moyen d'une épicerie se compte par ticket, celui d'un bureau d'études par facture : les deux ne se mélangent plus.
  function ventesParCanal(data, company, fromIso, toIso) {
    const tickets = new Set((data.documents || []).filter(estTicket).map(d => d.id));
    const z = () => ({ ht: 0, pieces: 0, avoirs: 0 });
    const out = { factures: z(), comptoir: z() };
    ventesDuMetier(data, fromIso, toIso).forEach(d => {
      const k = estTicket(d) || (d.type === 'avoir' && tickets.has(d.creditOf)) ? out.comptoir : out.factures;
      k.ht = round3(k.ht + (d.type === 'avoir' ? -1 : 1) * toBase(d, computeTotals(d, company).netHT, company));
      if (d.type === 'avoir') k.avoirs++; else k.pieces++;
    });
    out.factures.panier = out.factures.pieces ? round3(out.factures.ht / out.factures.pieces) : 0;
    out.comptoir.panier = out.comptoir.pieces ? round3(out.comptoir.ht / out.comptoir.pieces) : 0;
    return out;
  }

  // Ce qui est entré en caisse et en banque sur la période : les règlements des factures et des tickets DATÉS de la
  // période (l'argent rendu au comptoir, un règlement négatif, en moins), en dinars reçus. La même liste que le journal
  // des encaissements (`paymentsJournal`) : deux écrans qui montrent la même chose disent le même chiffre.
  function encaisseSur(data, company, fromIso, toIso) {
    const rows = paymentsJournal(data, company, { from: fromIso, to: toIso }).filter(r => !r.aVenir);
    return { montant: round3(rows.reduce((s, r) => s + r.amount, 0)), reglements: rows.length };
  }

  // Ce que l'entreprise a acheté sur la période, rangé par fournisseur et par catégorie : la répartition que la liste des
  // achats ne montre plus (Skander, 30/10/2026 : « les répartitions iront à la page Statistiques »). Le HT de chaque
  // pièce en devise de base, signé par `base` (un avoir en moins, règle 6.3.0). Un acompte versé n'est pas un achat :
  // sa facture le reprend en entier (la règle de `coutAchat`) ; le compter ferait acheter deux fois.
  function achatsRepartis(data, company, fromIso, toIso) {
    const noms = new Map((data.suppliers || []).map(s => [s.id, s.name || '—']));
    const parF = new Map(), parC = new Map();
    // (1.323.0) `immo` : la part du matériel gardé dans l'entreprise (une ligne « immobilisation ») : achetée, mais au bilan
    // chez le comptable (22), pas dans les charges de l'année.
    let ht = 0, pieces = 0, immo = 0;
    (data.purchases || []).forEach(p => {
      if (p.kind === 'acompte' || !inPeriod(p.date, fromIso, toIso)) return;
      const tp = purchaseTotals(p, company), v = tp.base.totalHT;
      ht = round3(ht + v); pieces++;
      immo = round3(immo + (tp.base.byDestination.immobilisation || 0));
      const kf = p.supplierId || '';
      const f = parF.get(kf) || { supplierId: kf, label: kf ? noms.get(kf) || '—' : 'Sans fournisseur', ht: 0, pieces: 0 };
      f.ht = round3(f.ht + v); f.pieces++; parF.set(kf, f);
      const cat = String(p.category || '').trim();
      const kc = cat.toLowerCase();
      const c = parC.get(kc) || { label: cat || 'Sans catégorie', ht: 0, pieces: 0 };
      c.ht = round3(c.ht + v); c.pieces++; parC.set(kc, c);
    });
    const tri = m => [...m.values()].sort((a, b) => b.ht - a.ht || a.label.localeCompare(b.label, 'fr'));
    return { ht, pieces, immo, fournisseurs: tri(parF), categories: tri(parC) };
  }

  // Pourquoi les devis de la période ont été refusés : le motif noté avec la réponse du client (« Trop cher », « Un
  // concurrent »… ou ce qu'on a écrit), regroupé sans tenir compte des majuscules ; un refus sans motif se compte à part.
  // Quatre « trop cher » sur six refus disent quelque chose du prix ; c'est ce que le taux d'acceptation ne dit pas.
  function motifsDeRefus(data, company, fromIso, toIso) {
    const m = new Map();
    (data.documents || []).filter(d => d.type === 'devis' && d.status === 'refusé' && inPeriod(d.date, fromIso, toIso)).forEach(d => {
      const brut = String((d.reponse && d.reponse.motif) || '').trim();
      const k = brut.toLowerCase();
      const x = m.get(k) || { label: brut || 'Sans motif noté', sans: !brut, count: 0, ttc: 0 };
      x.count++; x.ttc = round3(x.ttc + toBase(d, computeTotals(d, company).totalTTC, company));
      m.set(k, x);
    });
    return [...m.values()].sort((a, b) => (a.sans - b.sans) || b.count - a.count || b.ttc - a.ttc);
  }

  // ---------- relances ----------

  function reminderLevel(daysLate) { return daysLate > 45 ? 3 : daysLate > 15 ? 2 : 1; }
  const REMINDER_LABELS = { 1: 'Rappel', 2: 'Relance', 3: 'Dernière relance' };
  // (Skander, 23/12/2026 : l'inverse de la 1.359.1) Le ton de la relance à envoyer suit les messages DÉJÀ envoyés, un cran à la
  // fois, sans dépasser ce que dit le retard : jamais « Dernière relance » à qui n'a jamais été relancé. Il ne redescend pas
  // sous le ton déjà employé.
  function tonRelance(daysLate, reminders) {
    const faites = reminders || [];
    return Math.min(reminderLevel(daysLate), Math.max(faites.length + 1, ...faites.map(r => Number(r && r.level) || 1)));
  }

  function daysBetween(fromIso, toIso) { return Math.round((Date.parse(toIso + 'T00:00:00Z') - Date.parse(fromIso + 'T00:00:00Z')) / 86400000); }

  // Factures échues (ou partiellement payées et échues), avec jours de retard et dernière relance.
  // `snoozed` : l'utilisateur a demandé de ne pas relancer avant une date (doc.remindAfter).
  // (1.312.0) Une facture EN RETARD : émise, ni brouillon ni annulée, échue et pas soldée, payée en partie ou non. La règle
  // des Relances, lue aussi par la liste des factures : sa tuile « En retard » comptait la seule facture au statut « retard »
  // (1 064,860 DT) là où l'accueil, les Relances et les Clients en comptaient deux (1 800,916 DT) ; `reste` est celui de
  // `invoiceBalance`, dans la devise de la facture.
  function factureEnRetard(d, reste, todayIso) {
    return !!d && d.type === 'facture' && d.status !== 'brouillon' && d.status !== 'annulée' && !!d.dueDate && d.dueDate < (todayIso || today()) && reste > 0.0005;
  }
  // (1.390.469) La dernière date que le client a promise (« il paie le 31 »), notée avec l'appel. Elle met la facture de côté jusqu'au
  // lendemain ; passée sans paiement, elle se redit : on rappelle quelqu'un qui a donné sa parole, pas quelqu'un qui a oublié.
  function promesseDe(reminders, t) {
    const r = (reminders || []).filter(x => x && /^\d{4}-\d{2}-\d{2}/.test(String(x.promis || ''))).pop();
    return r ? { le: String(r.promis).slice(0, 10), manquee: String(r.promis).slice(0, 10) < t } : null;
  }
  function overdueInvoices(data, company, todayIso) {
    const t = todayIso || today();
    return (data.documents || [])
      .filter(d => d.type === 'facture' && d.dueDate && d.dueDate < t)
      .map(d => ({ doc: d, balance: invoiceBalance(d, data, company), status: effectiveStatus(d, data, company, t) }))
      .filter(x => factureEnRetard(x.doc, x.balance.remaining, t))
      .map(x => {
        const daysLate = daysBetween(x.doc.dueDate, t);
        const reminders = x.doc.reminders || [];
        const last = reminders.length ? reminders[reminders.length - 1] : null;
        const snoozed = !!(x.doc.remindAfter && x.doc.remindAfter > t);
        // (1.293.0) Relancée il y a moins de RELANCE_ATTENTE jours : on attend la réponse. La facture reste en retard, mais
        // elle sort de « À relancer » jusqu'au jour où on la remontre (le lendemain du délai) : relancer deux fois la même
        // semaine, c'est harceler un client qui a peut-être déjà payé. Un report (snoozed) l'emporte sur l'attente.
        const remontre = jourDeRetour(last, x.doc.remindAfter);
        const attente = !snoozed && !!remontre && remontre > t;
        return { doc: x.doc, remaining: x.balance.remaining, daysLate, level: tonRelance(daysLate, reminders), reminders, lastReminder: last, status: x.status, snoozed, remindAfter: x.doc.remindAfter || '', attente, remontre: attente ? remontre : '',
          promesse: promesseDe(reminders, t), litige: litigeDe(x.doc) };
      })
      .sort((a, b) => (a.snoozed ? 1 : 0) - (b.snoozed ? 1 : 0) || b.daysLate - a.daysLate);
  }
  // (1.390.497, constat 171) Tout ce que les clients doivent et dont la date est passée : les factures d'ici et celles d'avant SkanFact, dans le même ordre. La page
  // Relances réunissait les deux ; l'accueil, la liste des clients, leur fiche et l'état envoyé au comptable ne lisaient que les premières.
  function retardsClients(data, company, todayIso) {
    return overdueInvoices(data, company, todayIso).concat(relancesAvant(data, todayIso)).sort((a, b) => (a.snoozed ? 1 : 0) - (b.snoozed ? 1 : 0) || b.daysLate - a.daysLate);
  }
  const RELANCE_ATTENTE = 7;
  // (1.390.469) Le jour où l'on remontre une facture relancée : celui qu'on s'est donné avec cette relance (« rappeler le 30 », « il paie le 29 »),
  // sinon une semaine après. L'appel comptait comme une relance, et le client à rappeler dans deux jours n'était revenu qu'au bout de sept.
  const jourDeRetour = (last, apres) => (!last || !last.date ? '' : apres && apres > last.date ? apres : addDays(last.date, RELANCE_ATTENTE));
  // (1.390.316) Les factures d'AVANT SkanFact échues et impayées, à relancer comme les autres (même ton selon le retard,
  // même attente d'une semaine après une relance, même message) : sous la forme d'`overdueInvoices` (`doc` porte le numéro,
  // les dates, le client), pour que `relancesParClient` et `relanceGroupee` les prennent telles quelles. `avant` : la
  // facture d'avant elle-même, où la relance se note. Sans échéance, elle n'est pas en retard (rien n'invente une date).
  const pieceDAvant = v => ({ id: v.id, number: v.number || 'sans numéro', date: v.date, dueDate: v.dueDate, clientId: v.clientId, currency: v.currency, subject: v.subject || '' });
  function relancesAvant(data, todayIso) {
    const t = todayIso || today();
    return (data.ventesAvant || []).filter(v => Number(v.reste) > 0.0005 && v.dueDate && v.dueDate < t).map(v => {
      const daysLate = daysBetween(v.dueDate, t);
      const reminders = v.reminders || [];
      const last = reminders.length ? reminders[reminders.length - 1] : null;
      const remontre = jourDeRetour(last, v.remindAfter);
      // (1.390.469) Elle se reporte et se conteste comme une facture d'ici : un client qui a promis le 31 l'a promis pour les deux.
      const snoozed = !!(v.remindAfter && v.remindAfter > t), attente = !snoozed && !!remontre && remontre > t;
      return { doc: pieceDAvant(v), avant: v,
        remaining: round3(Number(v.reste)), daysLate, level: tonRelance(daysLate, reminders), reminders, lastReminder: last, snoozed, remindAfter: v.remindAfter || '', attente, remontre: attente ? remontre : '',
        promesse: promesseDe(reminders, t), litige: litigeDe(v) };
    }).sort((a, b) => b.daysLate - a.daysLate);
  }
  // Ce qu'il faut relancer AUJOURD'HUI : ni reporté, ni relancé il y a moins d'une semaine. Le chiffre du menu, celui de
  // la page et sa liste passent tous par ici (un compteur et la liste qu'il annonce : la même fonction).
  // (1.321.0) Une facture que le client CONTESTE ne se relance pas : on ne réclame pas ce qu'on discute. Elle reste due et en
  // retard ; la relancer, c'est fâcher le client sur un désaccord, et le comptable doit le savoir à la clôture.
  const aRelancer = x => !x.snoozed && !x.attente && !x.litige;
  function litigeDe(doc) {
    const l = doc && doc.litige;
    return l && typeof l === 'object' && String(l.note || '').trim() ? { depuis: String(l.depuis || '').slice(0, 10), note: String(l.note).trim() } : null;
  }

  // (1.390.469) Les factures qui arrivent à échéance dans la semaine (la ligne de « À faire » et l'onglet des Relances lisent cette liste), et les
  // devis partis depuis plus de dix jours sans réponse.
  // (1.390.497) Celles d'avant SkanFact dont l'échéance n'est pas passée : une fois échues, elles se relancent ; avant, rien ne les annonçait. `avant` : la facture d'avant.
  const avantAVenir = (data, t) => ventesAvantOuvertes(data, t).liste.map(x => x.v).filter(v => v.dueDate && v.dueDate >= t);
  function bientotEchues(data, company, todayIso) {
    const t = todayIso || today();
    return (data.documents || []).filter(d => d.type === 'facture' && ['envoyée', 'partielle'].includes(effectiveStatus(d, data, company, t))
      && d.dueDate && d.dueDate >= t && daysBetween(t, d.dueDate) <= 7)
      .concat(avantAVenir(data, t).filter(v => daysBetween(t, v.dueDate) <= 7).map(v => ({ ...pieceDAvant(v), avant: v })));
  }
  function devisSansReponse(data, company, todayIso) {
    const t = todayIso || today();
    return (data.documents || []).filter(d => d.type === 'devis' && ['envoyé', 'expiré'].includes(effectiveStatus(d, data, company, t)) && d.date && daysBetween(d.date, t) > 10)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }

  // (1.321.0) L'ÉTAT DES IMPAYÉS que l'entreprise envoie à son comptable pour la clôture : chaque facture en retard, ce qu'il
  // en reste (toutes taxes, et hors taxes au prorata de la facture), son retard, ses relances (appels notés compris) et, si
  // le client la conteste, depuis quand et pourquoi. Le reste, le comptable le lit dans ses livres ; ce qu'il n'y lit pas,
  // c'est ce que l'entreprise sait de son client — de quoi juger s'il faut une provision.
  // (1.390.245, essai A) `auLivre` : les règlements que le livre du cabinet porte déjà (par numéro, { montant } en dinars),
  // moins les paiements que la gérante a déjà notés « déjà au livre ». Une facture que le cabinet a lettrée n'est pas un
  // impayé : l'état ne la lui renvoie pas (il proposait de provisionner ce que son propre livre dit payé).
  function etatDesImpayes(data, company, todayIso, auLivre) {
    const co = company || data.company || {};
    const nom = d => String(((data.clients || []).find(c => c.id === d.clientId) || {}).name || (d.client && d.client.name) || '').trim();
    const dejaAuLivre = doc => {
      const a = auLivre && auLivre[doc.number];
      if (!a || (doc.currency || co.currency) !== co.currency) return 0;
      const marques = (doc.payments || []).filter(x => x && x.dejaAuLivre).reduce((t, x) => t + (Number(x.amount) || 0), 0);
      return Math.max(0, (Number(a.montant) || 0) - marques);
    };
    // (1.390.497, constat 171) Celles d'avant SkanFact aussi, marquées (`avant`) : elles sont au 411 par le solde repris. Leur hors taxes n'est connu que si l'ancien
    // fichier le disait ; sinon il reste vide, et c'est au comptable de le dire (jamais un chiffre inventé).
    const lignes = retardsClients(data, co, todayIso).map(x => ({ x, reste: round3(x.remaining - (x.avant ? 0 : Math.min(x.remaining, dejaAuLivre(x.doc)))) }))
      .filter(({ reste }) => reste > 0.0005).map(({ x, reste }) => {
      const t = x.avant ? { totalTTC: x.avant.ht == null ? 0 : Number(x.avant.ttc) || 0, netHT: Number(x.avant.ht) || 0 } : computeTotals(x.doc, co);
      const relances = (x.reminders || []).filter(r => r && r.date);
      return {
        numero: numeroPourLeClient(x.doc, data), date: x.doc.date || '', echeance: x.doc.dueDate || '', client: nom(x.doc), retard: x.daysLate,
        resteTTC: round3(toBase(x.doc, reste, co)),
        resteHT: t.totalTTC > 0 ? round3(toBase(x.doc, reste * t.netHT / t.totalTTC, co)) : 0,
        ...(x.avant ? { avant: true, ...(t.totalTTC > 0 ? {} : { resteHT: null }) } : {}),
        relances: relances.length, derniereRelance: relances.length ? String(relances[relances.length - 1].date).slice(0, 10) : '',
        litige: x.litige ? x.litige.note : '', litigeDepuis: x.litige ? x.litige.depuis : ''
      };
    }).sort((a, b) => (b.litige ? 1 : 0) - (a.litige ? 1 : 0) || b.retard - a.retard);
    return { lignes, total: round3(lignes.reduce((a, l) => a + l.resteTTC, 0)), contestees: lignes.filter(l => l.litige).length };
  }

  // (1.293.0) Les factures à relancer, rangées par client : un client qui en doit trois reçoit UN message, pas trois.
  // Chaque groupe : le client, ses factures (de la plus en retard à la moins), le reste dû en devise de base, le plus grand
  // retard et son ton, la dernière relance faite sur l'une d'elles.
  function relancesParClient(items, company) {
    const parClient = new Map();
    items.forEach(x => {
      // (1.390.389) Deux clients de passage ne se relancent pas ensemble : sans fiche, c'est leur nom qui les distingue.
      const k = x.doc.clientId || (x.doc.passage ? 'passage:' + String(x.doc.passage.nom || '').trim().toLowerCase() : '');
      if (!parClient.has(k)) parClient.set(k, []);
      parClient.get(k).push(x);
    });
    return [...parClient.values()].map(liste => {
      const clientId = liste[0].doc.clientId || '';
      const factures = liste.slice().sort((a, b) => b.daysLate - a.daysLate);
      const devises = [...new Set(factures.map(x => x.doc.currency || (company || {}).currency || 'DT'))];
      const derniere = factures.map(x => x.lastReminder).filter(Boolean).sort((a, b) => (a.date || '').localeCompare(b.date || '')).pop() || null;
      return {
        clientId, factures, devises,
        reste: round3(factures.reduce((s, x) => s + toBase(x.doc, x.remaining, company), 0)),
        retard: factures[0].daysLate, level: Math.max(...factures.map(x => x.level)), derniere
      };
    // (Skander, 23/12/2026) Le plus gros montant d'abord : c'est l'appel qui rapporte.
    }).sort((a, b) => b.reste - a.reste || b.retard - a.retard);
  }

  // (1.293.0) Le message d'une relance groupée : une ligne par facture (numéro, date, échéance, reste, retard), le total
  // quand elles sont dans la même devise, au ton de `tonRelance`. Jamais de taux ni de pénalité inventés : le texte
  // rappelle ce qui est dû, rien de plus.
  function relanceGroupee(factures, client, company, level, data) {
    const en = ((client || {}).lang || (company || {}).defaultLang) === 'en';
    const nom = (company || {}).name || '';
    const lang = en ? 'en' : 'fr';
    const devises = [...new Set(factures.map(x => x.doc.currency || (company || {}).currency || 'DT'))];
    // (1.390.393, Y37) Payée en partie : la ligne dit le reste ET ce que la facture vaut, et la phrase du haut ne dit plus « pas réglée ».
    const vaut = x => (x.avant ? round3(Number(x.avant.ttc) || 0) : computeTotals(x.doc, company || {}).netToPay), enPartie = x => x.remaining < vaut(x) - 0.0005, partiel = factures.some(enPartie);
    const somme = (x, v) => money(v, x.doc.currency || (company || {}).currency, null, lang);
    const m = x => enPartie(x) ? (en ? `${somme(x, x.remaining)} left of ${somme(x, vaut(x))}` : `il reste ${somme(x, x.remaining)} sur ${somme(x, vaut(x))}`) : somme(x, x.remaining);
    const lignes = factures.map(x => en
      ? `- ${numeroPourLeClient(x.doc, data)} of ${fmtDateLangue(x.doc.date, 'en')}, due ${fmtDateLangue(x.doc.dueDate, 'en')}: ${m(x)} (${x.daysLate} day${x.daysLate > 1 ? 's' : ''} overdue)`
      : `- ${numeroPourLeClient(x.doc, data)} du ${fmtDate(x.doc.date)}, échue le ${fmtDate(x.doc.dueDate)} : ${m(x)} (${x.daysLate} jour${x.daysLate > 1 ? 's' : ''} de retard)`).join('\n');
    const total = devises.length === 1 ? money(round3(factures.reduce((s, x) => s + x.remaining, 0)), devises[0], null, lang) : '';
    const n = factures.length;
    // « Malgré nos précédentes relances » ne se dit que s'il y en a eu : le ton ferme vient du retard, pas d'un historique
    // qu'on inventerait.
    const dejaRelance = factures.some(x => (x.reminders || []).length);
    if (en) {
      const intro = level >= 3 ? (dejaRelance ? `Despite our previous reminders, the following invoice${n > 1 ? 's remain' : ' remains'} ${partiel ? 'not fully paid' : 'unpaid'}:` : `The following invoice${n > 1 ? 's are' : ' is'} now long overdue and still ${partiel ? 'not fully paid' : 'unpaid'}:`)
        : level === 2 ? `Unless we are mistaken, the following invoice${n > 1 ? 's have' : ' has'} not been ${partiel ? 'fully ' : ''}paid yet:`
        : `This is a friendly reminder that the following invoice${n > 1 ? 's are' : ' is'} past due:`;
      const fin = level >= 3 ? 'Please settle this amount within 8 days, or contact us to agree on a date.'
        : 'Could you let us know when payment is planned?';
      return { subject: `${level >= 3 ? 'Final reminder' : level === 2 ? 'Reminder' : 'Payment reminder'}: ${n} unpaid invoice${n > 1 ? 's' : ''} — ${nom}`,
        body: `Hello,\n\n${intro}\n${lignes}\n${total ? `\nTotal due: ${total}.\n` : ''}\n${fin}\nIf a payment crossed with this message, please disregard it.\n\nBest regards,\n${nom}` };
    }
    const intro = level >= 3 ? (dejaRelance ? `Malgré nos précédentes relances, ${n > 1 ? (partiel ? 'ces factures ne sont pas soldées' : 'ces factures restent impayées') : partiel ? 'cette facture n\'est pas soldée' : 'cette facture reste impayée'} :` : `${n > 1 ? `Ces factures sont échues depuis longtemps et ${partiel ? 'ne sont pas soldées' : 'restent impayées'}` : `Cette facture est échue depuis longtemps et ${partiel ? 'n\'est pas soldée' : 'reste impayée'}`} :`)
      : level === 2 ? `Sauf erreur de notre part, ${n > 1 ? 'ces factures n\'ont' : 'cette facture n\'a'} pas encore été ${partiel ? 'entièrement ' : ''}réglée${n > 1 ? 's' : ''} :`
      : `Petit rappel : ${n > 1 ? 'ces factures sont arrivées' : 'cette facture est arrivée'} à échéance :`;
    const fin = level >= 3 ? 'Merci de procéder au règlement sous 8 jours, ou de nous contacter pour convenir d\'une date.'
      : 'Pouvez-vous nous indiquer la date de règlement prévue ?';
    return { subject: `${REMINDER_LABELS[Math.min(3, Math.max(1, level))]} : ${n} facture${n > 1 ? 's' : ''} en attente de règlement — ${nom}`,
      body: `Bonjour,\n\n${intro}\n${lignes}\n${total ? `\nTotal dû : ${total}.\n` : ''}\n${fin}\nSi un règlement s'est croisé avec ce message, merci de ne pas en tenir compte.\n\nCordialement,\n${nom}` };
  }

  // Les factures qui restent dues mais ne sont PAS encore en retard, de la plus proche échéance à la
  // plus lointaine (10.12.0). La page Relances vide disait comment elle se remplit, jamais POURQUOI
  // elle était vide ni QUAND elle cesserait de l'être — à une menuiserie qui attendait 4 530 DT. Une
  // phrase d'état vide dit sa raison et le jour où ça changera (E-06) : ce jour-là est ici. Même
  // filtre que `overdueInvoices`, de l'autre côté de l'échéance ; une facture sans échéance n'est
  // jamais « à venir » : elle ne sera jamais en retard non plus.
  function facturesAVenir(data, company, todayIso) {
    const t = todayIso || today();
    return (data.documents || [])
      .filter(d => d.type === 'facture' && d.status !== 'brouillon' && d.status !== 'annulée' && d.dueDate && d.dueDate >= t)
      .map(d => ({ doc: d, remaining: invoiceBalance(d, data, company).remaining, dueDate: d.dueDate }))
      .concat(avantAVenir(data, t).map(v => ({ doc: pieceDAvant(v), avant: v, remaining: round3(Number(v.reste)), dueDate: v.dueDate })))
      .filter(x => x.remaining > 0.0005)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.doc.number || '').localeCompare(b.doc.number || ''));
  }

  // Les sept chiffres d'un matricule fiscal, qui s'écrit de dix façons (« MF 1234567A », « 1234567/A/M/000 ») :
  // c'est par eux qu'un client importé se reconnaît (`memeClient`).
  const chiffresMatricule = s => { const m = String(s || '').toUpperCase().match(/\d{7}/); return m ? m[0] : ''; };

  // ---------- ce qui demande une action ----------

  // Le panneau « À faire » de l'accueil. Renvoie des groupes ordonnés du plus urgent au moins urgent.
  // Chaque groupe : { id, level (danger|warn|info), label, detail, count, amount, route, docs }
  // (1.390.388, Y26) Les factures qu'un contrat a émises SEULES et que le client n'a pas encore reçues. Le serveur les numérote à
  // leur date (leur identifiant dit le contrat, serveur/v10/contrats.ts), il ne les envoie pas : rien ne le disait, et
  // l'échéance courait. Un envoi noté, un paiement, un avoir ou « Je l'ai déjà remise » la retire ; après deux mois, c'est une
  // relance, plus un envoi oublié.
  function facturesSeulesAEnvoyer(data, company, todayIso) {
    const t = todayIso || today();
    return (data.documents || []).filter(d => d.type === 'facture' && d.number && d.recurringId && /^contrat-/.test(String(d.id))
      && d.status !== 'annulée' && !d.remiseLe && !(d.emails || []).length && !(d.payments || []).length && daysBetween(d.date, t) <= 60
      && invoiceBalance(d, data, company).remaining > 0.0005).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
  }
  function todoList(data, company, todayIso, opts) {
    const t = todayIso || today();
    const out = [];
    const cur = company.currency;
    const fmt = n => money(n, cur);

    // Une facture dont la relance est REPORTÉE reste en retard (la carte « Reste à encaisser » la
    // compte) mais n'est plus à relancer aujourd'hui. Dire « 3 factures en retard » ici et « 4 en
    // retard » sur la carte, à dix centimètres, c'est deux chiffres justes qui se contredisent :
    // quand un report existe, la ligne dit « à relancer » et nomme les autres (règle 6.8.1).
    const tousRetards = retardsClients(data, company, t);
    // (1.293.0) Même chose pour une facture relancée cette semaine : elle attend sa réponse, la page Relances la range à
    // part, et la ligne compte ce que la page compte (`aRelancer`).
    const overdue = tousRetards.filter(aRelancer);
    // (1.390.422, constat 109) Une facture que le client CONTESTE reste due et en retard sans se relancer : la carte de l'accueil
    // la comptait, la ligne non, et rien ne disait pourquoi (« 7 en retard » au-dessus de « 6 factures en retard »). Contestée
    // ET reportée, elle ne se compte qu'une fois, comme sur la page Relances.
    const contestees = tousRetards.filter(x => x.litige).length;
    const reportes = tousRetards.filter(x => x.snoozed && !x.litige).length;
    const enAttente = tousRetards.filter(x => x.attente && !x.litige).length;
    const overdueAmount = round3(overdue.reduce((s, x) => s + toBase(x.doc, x.remaining, company), 0));
    if (overdue.length) out.push({
      id: 'retards', level: 'danger', label: `${overdue.length} facture${overdue.length > 1 ? 's' : ''} en retard${reportes || enAttente || contestees ? ' à relancer' : ''}`,
      detail: `${fmt(overdueAmount)} à récupérer · plus ancienne : ${plFr(overdue[0].daysLate, 'jour')} de retard${reportes ? ` · ${reportes > 1 ? `${reportes} autres` : '1 autre'} en retard, relance reportée` : ''}${enAttente ? ` · ${enAttente > 1 ? `${enAttente} relancées` : '1 relancée'} cette semaine, en attente de réponse` : ''}${contestees ? ` · ${contestees > 1 ? `${contestees} autres contestées` : '1 autre contestée'} par le client, à régler avec lui` : ''}`,
      count: overdue.length, amount: overdueAmount, route: '#/relances', docs: overdue.map(x => x.doc)
    });

    // Les questions du comptable restées sans réponse (9.10.0). Une question attend une pièce, une
    // explication ou une confirmation : tant qu'elle attend, le comptable ne peut pas arrêter son
    // travail, et c'est le client qui bloque sans le savoir. (plateforme) 1.388.86 — la ligne dit depuis
    // combien de JOURS la plus ancienne attend, et monte à `danger` quand une date « pour le » est passée :
    // la même règle que le cabinet lit (questionsEnRetard), plus de « deux paquets ».
    const qsOuvertes = (data.questionsCabinet || []).filter(q => !(q.reponse && (String(q.reponse.texte || '').trim() || q.reponse.piece)));
    if (qsOuvertes.length) {
      const retard = questionsEnRetard(qsOuvertes, t);
      const plusAncienne = Math.min(...qsOuvertes.map(q => Number(q.recueLe) || Date.now()));
      const jours = Math.max(0, Math.floor((Date.now() - plusAncienne) / 86400000));
      out.push({
        id: 'questions', level: retard.length ? 'danger' : 'warn',
        label: `${plFr(qsOuvertes.length, 'question')} de ton comptable ${qsOuvertes.length > 1 ? 'attendent' : 'attend'} ta réponse`,
        detail: retard.length
          ? `${retard.length > 1 ? `${retard.length} sont attendues` : 'Une est attendue'} pour une date passée : ton comptable en a besoin pour finir ton mois.`
          : `${jours ? `La plus ancienne attend depuis ${plFr(jours, 'jour')}. ` : ''}Chacune est posée en face de la pièce qu'elle vise : réponds par écrit, avec une photo ou une pièce de ton dossier.`,
        count: qsOuvertes.length, route: '#/compta?onglet=cabinet', docs: []
      });
    }

    // Fiche société : sans raison sociale ni matricule, une facture n'est pas conforme ; sans RIB, le client ne sait pas où payer
    const missing = companyGaps(company);
    if (missing.length) out.push({
      id: 'societe', level: 'warn', label: 'Fiche société incomplète',
      detail: `Il manque : ${missing.join(', ')}. Ces informations s'impriment sur chaque document.`,
      count: missing.length, route: '#/parametres', docs: []
    });

    const seules = facturesSeulesAEnvoyer(data, company, t);
    if (seules.length) {
      const nom = d => ((data.clients || []).find(c => c.id === d.clientId) || {}).name || 'le client';
      out.push({
        id: 'emises-seules', level: 'warn', label: seules.length > 1 ? `${seules.length} factures émises toutes seules, à envoyer` : '1 facture émise toute seule, à envoyer',
        detail: seules.length > 1 ? `${seules.slice(0, 3).map(d => `${d.number} (${nom(d)})`).join(', ')}${seules.length > 3 ? '…' : ''} : tes contrats les ont émises, tes clients ne les ont pas encore reçues.`
          : `${seules[0].number} pour ${nom(seules[0])}, émise le ${fmtDate(seules[0].date)} par son contrat : il ne l'a pas encore reçue.`,
        count: seules.length, route: `#/doc/${seules[0].id}`, docs: seules
      });
    }
    const due = dueRecurrences(data, t);
    // Une par période échue (`periodesDues`), comme « Générer les brouillons » : trois mois d'un seul contrat font trois factures.
    const nbDues = due.reduce((n, r) => n + periodesDues(r, t), 0);
    if (due.length) out.push({
      id: 'contrats', level: 'warn', label: `${nbDues} facture${nbDues > 1 ? 's' : ''} de contrat à générer`,
      detail: due.map(r => fillTemplate(r.subject, { mois: monthLabel(r.nextDate) })).join(' · '),
      count: nbDues, route: '#/contrats', docs: []
    });

    // Plateforme (brique 90) : ce qui est livré sans être facturé, reçu sans la facture du fournisseur, commandé
    // et pas arrivé à la date souhaitée. Chaque ligne compte avec la fonction de la liste qu'elle ouvre.
    const bonsAF = bonsAFacturer(data);
    if (bonsAF.length) {
      const ht = round3(bonsAF.reduce((s, d) => s + toBase(d, computeTotals(d, company).netHT, company), 0));
      out.push({ id: 'bons-a-facturer', level: 'warn', label: `${plFr(bonsAF.length, 'bon de livraison', 'bons de livraison')} à facturer`,
        detail: `${fmt(ht)} HT livrés, pas encore facturés. « Facturer des bons… » en fait une facture par client.`,
        count: bonsAF.length, amount: ht, route: '#/autres/livraison', docs: bonsAF });
    }
    const recAF = receptionsAFacturer(data);
    if (recAF.length) {
      const noms = Array.from(new Set(recAF.map(r => ((data.suppliers || []).find(x => x.id === r.supplierId) || {}).name).filter(Boolean)));
      out.push({ id: 'receptions-a-facturer', level: 'info', label: `${plFr(recAF.length, 'réception attend', 'réceptions attendent')} la facture du fournisseur`,
        // (1.390.398, Skander) « En stock » seulement si tout ce qui est reçu y entre : des menus plastifiés, écrits à la main, non.
        detail: `${noms.join(', ')} : la marchandise est ${recAF.every(r => (r.lines || []).every(l => { const c = itemOfLine(l, data); return c && c.tracked; })) ? 'en stock' : 'arrivée'}, sa facture n'est pas saisie. Saisis-la depuis la réception.`,
        count: recAF.length, route: '#/commandesf/receptions', docs: [] });
    }
    // (1.390.405) Ce qu'on a promis à un client et qui n'est pas parti : la marchandise attendue du fournisseur vient après.
    const promises = commandesClientsEnRetard(data, t);
    if (promises.length) {
      const p0 = promises[0], qui = nomClientDe(p0, data);
      out.push({ id: 'commandes-a-livrer', level: 'warn', label: `${plFr(promises.length, 'commande à livrer', 'commandes à livrer')} en retard`,
        detail: `${promises.length > 1 ? 'La plus ancienne : ' : ''}${p0.number}${qui ? ` (${qui})` : ''}, promise le ${fmtDate(p0.dueDate)}. Livre-la, ou change la date promise.`,
        count: promises.length, route: '#/autres/commande', docs: promises });
    }
    const enRetard = commandesFournisseurEnRetard(data, t);
    if (enRetard.length) {
      const plusVieille = enRetard.slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
      out.push({ id: 'commandesf-retard', level: 'warn', label: `${plFr(enRetard.length, 'commande fournisseur', 'commandes fournisseurs')} en retard de livraison`,
        detail: `La plus ancienne : ${plusVieille.number} (${((data.suppliers || []).find(x => x.id === plusVieille.supplierId) || {}).name || 'fournisseur'}), attendue le ${fmtDate(plusVieille.dueDate)}. Relance le fournisseur.`,
        count: enRetard.length, route: '#/commandesf/commandes', docs: [] });
    }
    // (1.390.508) La marchandise facturée dont le jour annoncé est passé : arrivée sans qu'on l'ait dit (elle n'est pas en stock), ou en retard.
    const attendus = achatsAttendus(data, t);
    if (attendus.length) {
      const a0 = attendus[0].achat, qui = ((data.suppliers || []).find(x => x.id === a0.supplierId) || {}).name || '';
      out.push({ id: 'achats-en-route', level: 'warn', label: attendus.length > 1 ? `${attendus.length} achats devaient être arrivés` : '1 achat devait être arrivé',
        detail: `${attendus.length > 1 ? 'Le plus ancien : ' : ''}${nomAchat(a0)}${qui ? ` (${qui})` : ''}, attendu le ${fmtDate(attendus[0].attendueLe)}. Dis qu'il est arrivé : ses articles entrent en stock. Sinon, change le jour attendu.`,
        count: attendus.length, route: attendus.length > 1 ? '#/commandesf/receptions' : `#/achat/${a0.id}`, docs: [] });
    }

    // Les lots qui périment dans les 30 jours (plateforme, brique 97) : les vendre d'abord, ou les retirer.
    const aPerimer = lotsAPerimer(data, t, 30);
    if (aPerimer.length) {
      const perimes = aPerimer.filter(x => x.perime).length, p0 = aPerimer[0];
      out.push({ id: 'lots-peremption', level: perimes ? 'warn' : 'info',
        label: perimes ? `${plFr(perimes, 'lot périmé', 'lots périmés')} encore en stock` : `${plFr(aPerimer.length, 'lot périme', 'lots périment')} dans les 30 jours`,
        detail: `Le premier : ${p0.label}, lot ${p0.lot} (${round3(p0.qty)}), ${p0.perime ? 'périmé le' : 'périme le'} ${fmtDate(p0.peremption)}. Vends-le d'abord, ou sors-le du stock (casse).`,
        count: aPerimer.length, route: `#/article/${p0.itemId}`, docs: [] });
    }

    // Devis acceptés dont le montant n'a pas été facturé EN ENTIER (même en brouillon) : le travail
    // est vendu, pas facturé. Un ACOMPTE porte `fromQuoteId` lui aussi (7.29.0) : le compter comme la
    // facture du devis faisait disparaître de « À faire » un devis dont 30 % seulement étaient
    // facturés — et les 70 % restants n'étaient réclamés nulle part (10.12.0, une menuiserie qui
    // avait facturé son acompte). Seule une facture totale ou de solde ferme la ligne ; les acomptes,
    // eux, se retranchent du montant annoncé — sans leur timbre, que le devis ne portait pas.
    const tirees = (data.documents || []).filter(d => d.type === 'facture' && d.fromQuoteId);
    // (1.390.81, CALCV-1) Une facture défaite par ses avoirs ne ferme plus le devis, et un acompte compte pour ce qu'il porte encore.
    const billed = new Set(tirees.filter(d => !d.deposit && !pieceDefaite(d, data, company)).map(d => d.fromQuoteId));
    const acomptesDe = id => tirees.filter(d => d.deposit && d.fromQuoteId === id && !pieceDefaite(d, data, company));
    const accepted = (data.documents || []).filter(d => d.type === 'devis' && d.status === 'accepté' && !billed.has(d.id));
    const resteDe = q => Math.max(0, round3(toBase(q, computeTotals(q, company).totalTTC, company)
      - acomptesDe(q.id).reduce((s, a) => s + toBase(a, acompteRestantTtc(a, data, company), company), 0)));
    const acceptedAmount = round3(accepted.reduce((s, d) => s + resteDe(d), 0));
    const avecAcompte = accepted.filter(q => acomptesDe(q.id).length).length;
    if (accepted.length) out.push({
      id: 'devis-acceptes', level: 'warn', label: `${accepted.length} devis accepté${accepted.length > 1 ? 's' : ''} à facturer`,
      detail: avecAcompte
        ? `${fmt(acceptedAmount)} TTC vendus et pas encore facturés, acomptes déduits : pour un devis dont l'acompte est facturé, « Facturer le solde » est dans le menu de sa ligne.`
        : `${fmt(acceptedAmount)} TTC vendus et pas encore facturés : le bouton « Facturer » est sur chaque ligne.`,
      count: accepted.length, amount: acceptedAmount, route: '#/devis', docs: accepted
    });

    // Clôture : un mois terminé depuis plus de dix jours et jamais clôturé, c'est un mois qui peut
    // encore bouger sans que personne ne le voie. Dix jours, parce qu'avant ça il manque toujours
    // une facture d'achat qui arrive par la poste. Dite après ce qui est livré ou accepté et pas encore facturé (revue du
    // 23/12/2026, UE6) : à urgence égale, l'ordre du code décide, et 10 320 DT à facturer passent avant un rangement.
    const toClose = closableMonths(data, t).filter(m => daysBetween(m.to, t) >= 10);
    if (toClose.length) {
      const last = toClose[toClose.length - 1];
      out.push({
        id: 'cloture', level: toClose.length > 2 ? 'warn' : 'info',
        label: toClose.length === 1 ? `${last.label} est à clôturer` : `${toClose.length} mois à clôturer`,
        detail: toClose.length === 1
          ? 'Le mois est terminé et tout devrait être saisi. Clôturer, c\'est promettre à ton comptable que ce mois ne bougera plus.'
          : `${Compta.deMois(toClose[0].label).replace(/^d/, 'D')} à ${last.label}. Tant qu\'un mois n\'est pas clôturé, une saisie d\'aujourd\'hui peut en changer la TVA sans que personne ne le voie.`,
        count: toClose.length, route: '#/compta', docs: []
      });
    }

    const expired = (data.documents || []).filter(d => d.type === 'devis' && effectiveStatus(d, data, company, t) === 'expiré');
    if (expired.length) out.push({
      id: 'devis-expires', level: 'warn', label: `${expired.length} devis expiré${expired.length > 1 ? 's' : ''}`,
      detail: 'La date de validité est passée sans réponse : relance ou classe-les en refusés.',
      count: expired.length, route: '#/devis', docs: expired
    });

    // Devis envoyés, encore valables, mais sans nouvelle depuis plus de 15 jours
    const silent = (data.documents || []).filter(d => d.type === 'devis' && effectiveStatus(d, data, company, t) === 'envoyé' && d.date && daysBetween(d.date, t) > 15);
    if (silent.length) out.push({
      id: 'devis-sans-reponse', level: 'info', label: `${silent.length} devis sans réponse depuis plus de 15 jours`,
      detail: 'Un appel ou un email relance souvent une décision qui traîne.',
      count: silent.length, route: '#/devis', docs: silent
    });

    // Seulement ce que les clients ont DÉJÀ retenu en payant (10.14.0) : une facture pas encore réglée
    // n'a rien retenu, et son attestation n'existe pas encore. Le montant est celui des encaissements.
    const rsAttendues = attestationsARecevoir(data, company);
    const rsPending = rsAttendues.map(x => x.doc);
    const rsAmount = round3(rsAttendues.reduce((s, x) => s + x.amount, 0));
    if (rsPending.length) out.push({
      id: 'attestations', level: 'warn', label: `${rsPending.length} attestation${rsPending.length > 1 ? 's' : ''} de retenue à réclamer`,
      detail: `${fmt(rsAmount)} retenus par tes clients. Sans attestation, tu ne peux pas les déduire de ton impôt.`,
      count: rsPending.length, amount: rsAmount, route: '#/compta', docs: rsPending
    });

    // Côté sortant : ce qu'on doit soi-même. Un fournisseur impayé coûte la relation, pas seulement l'argent.
    const owed = payablesList(data, company, t);
    const owedLate = owed.filter(x => x.late > 0);
    if (owedLate.length) out.push({
      id: 'fournisseurs-retard', level: 'danger',
      label: `${owedLate.length} facture${owedLate.length > 1 ? 's' : ''} fournisseur en retard`,
      detail: `${fmt(round3(owedLate.reduce((s, x) => s + x.remaining, 0)))} à régler · la plus ancienne : ${plFr(owedLate[0].late, 'jour')} de retard`,
      count: owedLate.length, amount: round3(owedLate.reduce((s, x) => s + x.remaining, 0)), route: '#/achats', docs: []
    });
    const owedSoon = owed.filter(x => !x.late && x.dueDate && daysBetween(t, x.dueDate) <= 7);
    if (owedSoon.length) out.push({
      id: 'fournisseurs-echeances', level: 'info',
      label: `${owedSoon.length} règlement${owedSoon.length > 1 ? 's' : ''} fournisseur cette semaine`,
      detail: `${fmt(round3(owedSoon.reduce((s, x) => s + x.remaining, 0)))} à prévoir sur ton compte.`,
      count: owedSoon.length, route: '#/achats', docs: []
    });
    // Stock : d'abord l'impossible (on a vendu ce qu'on n'avait pas), ensuite ce qui va manquer.
    // (essai « stock », 14/12/2026) Un dépôt en négatif compte aussi, comme sur la page Stock : la même règle que son compteur.
    const negStock = stockList(data).filter(x => x.negative || (x.negatifDepots || []).length);
    const seulementDepots = negStock.every(x => !x.negative);
    if (negStock.length) out.push({
      id: 'stock-negatif', level: 'danger',
      label: `${negStock.length} article${negStock.length > 1 ? 's' : ''} en stock négatif`,
      detail: `${negStock.map(x => x.negative ? x.label : `${x.label} (${x.negatifDepots.map(d => d.nom).join(', ')})`).slice(0, 3).join(', ')}${negStock.length > 3 ? '…' : ''} : ${seulementDepots ? 'un dépôt a sorti plus qu\'il n\'avait. Un transfert ou un achat manque, ou une pièce a pris le mauvais dépôt.' : 'tu as vendu plus que tu n\'as acheté. Un achat manque, ou une quantité a été saisie de travers.'}`,
      count: negStock.length, route: '#/stock', docs: []
    });
    const lowStock = stockList(data).filter(x => x.low);
    if (lowStock.length) out.push({
      id: 'stock-bas', level: 'warn',
      label: `${lowStock.length} article${lowStock.length > 1 ? 's' : ''} à recommander`,
      // (1.390.400, Skander) « 14 paire » : l'unité s'accorde comme partout ailleurs, et la quantité s'écrit en français.
      detail: `${lowStock.map(x => `${x.label} (${[String(x.qty).replace('.', ','), uniteAccordee(x.qty, x.unit)].filter(Boolean).join(' ')}${x.promis ? `, ${x.promis <= x.qty ? 'dont ' : ''}${String(x.promis).replace('.', ',')} promis` : ''})`).slice(0, 3).join(' · ')}${lowStock.length > 3 ? '…' : ''} — ${lowStock.every(x => x.minStock > 0) ? 'sous le seuil d\'alerte' : 'sous le seuil d\'alerte, ou épuisé'}.`,
      count: lowStock.length, route: '#/stock', docs: []
    });
    // (1.390.408) Un dépôt sous son minimum quand l'article ne manque pas : il se remplit, il ne se recommande pas toujours.
    const depotsBas = stockAlerts(data).filter(x => x.kind === 'depotBas');
    if (depotsBas.length) out.push({
      id: 'stock-depot', level: 'warn',
      label: `${plFr(depotsBas.length, 'article')} sous le minimum d'un dépôt`,
      detail: `${depotsBas.slice(0, 3).map(x => `${x.label} (${x.depotsBas[0].nom} : ${String(x.depotsBas[0].qty).replace('.', ',')} pour un minimum de ${String(x.depotsBas[0].min).replace('.', ',')})`).join(' · ')}${depotsBas.length > 3 ? '…' : ''}. Un transfert ou une commande le remplit.`,
      count: depotsBas.length, route: '#/stock', docs: []
    });
    // (1.390.408) Ce qu'aucun seuil n'annonce : l'article part plus vite que son fournisseur ne livre.
    const bientot = vontManquer(data, t);
    if (bientot.length) out.push({
      id: 'stock-bientot', level: 'warn',
      label: `${plFr(bientot.length, 'article')} à commander maintenant`,
      detail: `${bientot.slice(0, 3).map(x => `${x.label} : ${x.temps.disponible > 0 ? `il en reste pour ${x.temps.jours ? plFr(x.temps.jours, 'jour') : 'moins d\'un jour'}` : 'il n\'en reste plus'}, et une livraison prend ${plFr(x.temps.delai.jours, 'jour')} environ`).join(' · ')}${bientot.length > 3 ? '…' : ''}.`,
      count: bientot.length, route: '#/stock', docs: []
    });
    // Déclarations sociales à déposer : la CNSS ne relance pas, elle pénalise.
    const soc = socialDue(data, t);
    if (soc.length) out.push({
      id: 'declarations-sociales', level: soc.some(x => x.late) ? 'danger' : 'warn',
      label: `${soc.length} déclaration${soc.length > 1 ? 's' : ''} sociale${soc.length > 1 ? 's' : ''} à déposer`,
      // Toutes les années sont regardées depuis la 10.14.1 : une ligne d'« À faire » ne s'allonge pas
      // pour autant d'une phrase par trimestre — les trois plus anciennes, et le compte du reste.
      detail: soc.slice(0, 3).map(x => `${x.label} — ${x.late ? 'échéance dépassée le ' : 'avant le '}${fmtDate(x.dueDate)}`).join(' · ')
        + (soc.length > 3 ? ` · et ${plFr(soc.length - 3, 'autre')}` : ''),
      count: soc.length, route: '#/paie', docs: []
    });
    // Paie : les bulletins du mois écoulé qui manquent, et le doublon avec un mouvement « Salaires ».
    if ((data.employees || []).length) {
      const prev = addMonths(`${t.slice(0, 7)}-01`, -1, 1);
      const py = Number(prev.slice(0, 4)), pm = Number(prev.slice(5, 7));
      const miss = missingPayslips(data, py, pm, { reclamer: true });
      if (miss.length) out.push({
        id: 'bulletins', level: 'warn',
        label: `${miss.length} bulletin${miss.length > 1 ? 's' : ''} de paie à établir pour ${monthLabel(prev)}`,
        detail: `${miss.map(e => e.name).slice(0, 4).join(', ')}${miss.length > 4 ? '…' : ''}. Un salarié en poste ce mois-là attend son bulletin.`,
        count: miss.length, route: '#/paie', docs: []
      });
      // E-04 : un bulletin impossible enregistré avant la garde. Rouge, parce qu'il fausse une
      // déclaration qu'on s'apprête à déposer ; et il NOMME qui, et quand.
      const imp = bulletinsImpossibles(data);
      if (imp.length) {
        const qui = x => `${((data.employees || []).find(e => e.id === x.employeeId) || {}).name || 'un salarié'} (${monthLabel(`${x.year}-${String(x.month).padStart(2, '0')}-01`)})`;
        out.push({
          id: 'bulletins-impossibles', level: 'danger',
          label: `${plFr(imp.length, 'bulletin')} au net négatif, à corriger avant de déclarer`,
          detail: `${imp.slice(0, 3).map(qui).join(', ')}${imp.length > 3 ? '…' : ''}. ${imp.length > 1 ? 'Ils ont été enregistrés' : 'Il a été enregistré'} avant que SkanFact ne refuse ce cas : l'écriture de paie est inversée, et la déclaration CNSS du trimestre ${imp.length > 1 ? 'les' : 'le'} compte. Corrige les absences ou les retenues.`,
          count: imp.length, route: '#/paie', docs: []
        });
      }
      // (plateforme) 1.232.0 — ce que la paie attend de l'entreprise (docs/revue-paie.md, P6) : une correction que le cabinet
      // propose, des bulletins à approuver avant de les payer (le cabinet tient la paie), une demande de congé sans réponse.
      const co = company || data.company || {};
      const ymP = p => `${p.year}-${String(p.month).padStart(2, '0')}`;
      const modeP = p => (co.paieModeDes && ymP(p) < co.paieModeDes ? (co.paieModeAvant || '') : (co.paieMode || ''));
      const corr = (data.payslips || []).filter(p => p.correction && !p.correction.reponse && !p.paidDate);
      if (corr.length) out.push({
        id: 'paie-correction', level: 'warn', mois: ymP(corr[0]),
        label: `${corr.length > 1 ? `${corr.length} corrections de bulletin proposées` : 'Une correction de bulletin proposée'} par ton comptable`,
        detail: 'Accepte-la ou refuse-la avant de payer : le bulletin garde écrit qui l\'a proposée et qui l\'a acceptée.',
        count: corr.length, route: '#/paie', docs: []
      });
      const bap = (data.payslips || []).filter(p => !p.paidDate && !p.bonAPayerLe && modeP(p) === 'tenue' && !(p.correction && !p.correction.reponse));
      if (bap.length) out.push({
        id: 'paie-bon-a-payer', level: 'warn', mois: ymP(bap[0]),
        label: `${plFr(bap.length, 'bulletin')} à approuver avant de payer`,
        detail: 'Ton cabinet les a préparés : ton accord les rend payables.',
        count: bap.length, route: '#/paie', docs: []
      });
      const dem = (data.leaves || []).filter(l => l.statut === 'demande');
      if (dem.length) out.push({
        id: 'conges-demandes', level: 'warn',
        label: `${dem.length > 1 ? `${dem.length} demandes de congé attendent` : 'Une demande de congé attend'} ta réponse`,
        detail: dem.slice(0, 3).map(l => `${((data.employees || []).find(e => e.id === l.employeeId) || {}).name || 'un salarié'}, du ${fmtDate(l.from)} au ${fmtDate(l.to)}`).join(' · '),
        count: dem.length, route: '#/paie', docs: []
      });
      // Le bulletin réglé produit déjà sa sortie d'argent : un mouvement « Salaires » du même mois ferait double.
      const paidMonths = new Set((data.payslips || []).filter(p => p.paidDate).map(p => (p.paidDate || '').slice(0, 7)));
      const dbl = (data.movements || []).filter(m => m.kind === 'salaire' && paidMonths.has((m.date || '').slice(0, 7)));
      if (dbl.length) out.push({
        id: 'salaires-double', level: 'warn',
        label: `${dbl.length} mouvement${dbl.length > 1 ? 's' : ''} « Salaires » compté${dbl.length > 1 ? 's' : ''} deux fois`,
        detail: 'Un bulletin réglé sort déjà l\'argent tout seul. Supprime ces mouvements libres, sinon ta trésorerie est fausse du montant des salaires.',
        count: dbl.length, route: '#/tresorerie', docs: []
      });
    }
    // (1.390.386, S2) L'argent d'une ouverture de caisse que personne n'a encore nommé : il est dans la Trésorerie, en attente.
    const fondsMuets = fondsADire(data);
    if (fondsMuets.length) out.push({
      id: 'fonds-caisse', level: 'warn',
      label: `${fondsMuets.length > 1 ? `${fondsMuets.length} ouvertures de caisse` : 'Une ouverture de caisse'} à préciser`,
      detail: fondsMuets.slice(0, 3).map(m => `« ${((data.accounts || []).find(a => a.id === m.accountId) || {}).name || 'La caisse'} », le ${fmtDate(m.date)} : ${fmt(Math.abs(Number(m.amount) || 0))} de ${m.kind === 'autre-entree' ? 'plus que prévu, d\'où viennent-ils' : 'moins que prévu, où sont-ils allés'} ?`).join(' · '),
      count: fondsMuets.length, route: '#/caisse', docs: []
    });
    // Garanties qui se terminent : une occasion de proposer un contrat, pas une mauvaise nouvelle.
    // (1.295.0) Une garantie déjà proposée (contrat ou devis) ne se compte plus : la page dit le même chiffre.
    const war = garantiesAProposer(data, 60, t);
    if (war.length) out.push({
      id: 'garanties', level: 'info',
      label: `${war.length} garantie${war.length > 1 ? 's' : ''} se termine${war.length > 1 ? 'nt' : ''} dans moins de deux mois`,
      detail: `${war.slice(0, 3).map(x => `${x.itemLabel} chez ${x.clientName || 'un client'} (${fmtDate(x.warrantyEndDate)})`).join(' · ')}${war.length > 3 ? '…' : ''} — le moment de proposer un contrat de maintenance.`,
      count: war.length, route: '#/garanties', docs: []
    });
    // Numéros de série et quantités qui ne disent plus la même chose
    // Sans date, comme la page Stock et la clôture : une facture datée de demain faisait dire un écart à l'accueil seul.
    const gaps = serialGaps(data);
    if (gaps.length) out.push({
      id: 'series-ecart', level: 'warn',
      label: `${gaps.length} article${gaps.length > 1 ? 's' : ''} dont les numéros de série ne collent pas au stock`,
      detail: gaps.map(g => `${g.label} : ${phraseEcartSeries(g)}`).join(' · ') + '. Un numéro n\'a pas été saisi à l\'entrée, ou pas attribué à la sortie.',
      count: gaps.length, route: '#/stock', docs: []
    });
    // Un bien créé avant l'avoir de son fournisseur (10.14.1) : sa fiche garde le montant d'avant, le
    // bilan le montant diminué, et la dotation se calcule sur le mauvais.
    const aDiminuer = biensADiminuer(data);
    if (aDiminuer.length && !(opts && opts.reserves || []).includes('immos')) out.push({
      id: 'immobilisations-avoir', level: 'warn',
      label: `${aDiminuer.length === 1 ? 'Un bien garde' : `${aDiminuer.length} biens gardent`} son montant d'avant l'avoir du fournisseur`,
      detail: aDiminuer.map(b => `${b.label} : ${fmt(b.montant)} sur la fiche, ${fmt(b.attendu)} après l'avoir`).join(' · ') + '. Corrige la valeur sur la fiche du bien : l\'amortissement se calcule dessus.',
      count: aDiminuer.length, route: '#/immo/' + aDiminuer[0].assetId, docs: []
    });
    // Lignes d'achat marquées « immobilisation » sans fiche : sans elles, aucune dotation n'est calculée
    // et le résultat de l'année est faussement bon (3.5.0).
    const toImmo = assetsToCreate(data);
    if (toImmo.length) {
      const montantImmo = fmt(round3(toImmo.reduce((sum, x) => sum + x.amount, 0)));
      // « Tant que la fiche manque, rien n'est déduit » est vrai quand on PEUT créer la fiche. Quand
      // l'offre ferme le module, c'est faux — et c'est un reproche adressé à quelqu'un à qui on n'a
      // rien offert (7.20.0). La ligne d'achat part au cabinet dans les écritures, au compte 22, et
      // c'est LUI qui crée la fiche depuis la 9.7.0 : rien n'est perdu, et l'app doit le dire.
      const immoFerme = (opts && opts.reserves || []).includes('immos');
      out.push({
        id: 'immobilisations', level: 'info',
        label: `${toImmo.length} achat${toImmo.length > 1 ? 's' : ''} à immobiliser`,
        detail: immoFerme
          ? `${montantImmo} achetés en immobilisation. Ton comptable les voit dans les écritures du paquet et établit leur plan d'amortissement : tu n'as rien à faire.`
          : `${montantImmo} achetés en immobilisation sans plan d'amortissement. Tant que la fiche manque, rien n'est déduit.`,
        count: toImmo.length, route: '#/immos', docs: []
      });
    }
    // Attestations de retenue que TU dois remettre à tes fournisseurs prestataires
    const wOut = withholdingsToIssue(data, company);
    // (1.356.8) Une attestation remise que la retenue a démentie depuis (un avoir) est de nouveau à remettre : la ligne le dit.
    const wCorr = wOut.filter(x => x.corrigee).length;
    if (wOut.length) out.push({
      id: 'attestations-fournisseurs', level: 'warn',
      label: `${wOut.length} attestation${wOut.length > 1 ? 's' : ''} de retenue à remettre${wCorr ? ` (dont ${wCorr} corrigée${wCorr > 1 ? 's' : ''})` : ''}`,
      detail: `${fmt(round3(wOut.reduce((s, x) => s + x.amount, 0)))} retenus à tes fournisseurs. Sans attestation de ta part, ils ne peuvent pas la déduire.${wCorr ? (wCorr > 1 ? ` Des avoirs ont changé la retenue de pièces dont l'attestation est déjà remise : celles que tes fournisseurs ont en main ne disent plus ce que tu as reversé.` : ` Un avoir a changé la retenue d'une pièce dont l'attestation est déjà remise : celle que ton fournisseur a en main ne dit plus ce que tu as reversé.`) : ''}`,
      count: wOut.length, route: '#/achats', docs: []
    });
    // Les attestations d'exonération de retenue qui finissent (10.15.0, H7) : la tienne — sans elle,
    // tes clients recommencent à te retenir — et celles de tes fournisseurs — sans elles, c'est toi
    // qui dois recommencer à leur retenir. Une ligne pour chaque côté : le geste n'est pas le même.
    const exos = exonerationsAFaire(data, company, t);
    const exoCo = exos.find(x => x.qui === 'entreprise');
    if (exoCo) out.push({
      id: 'exoneration-entreprise', level: 'warn',
      label: exoCo.etat === 'expiree' ? 'Ton attestation d\'exonération de retenue a expiré' : 'Ton attestation d\'exonération de retenue finit bientôt',
      detail: exoCo.etat === 'expiree'
        ? `Elle a pris fin le ${fmtDate(exoCo.au)} : tes factures ne portent plus la mention, et tes clients te retiennent de nouveau. Demande la suivante, puis saisis-la.`
        : `Elle finit le ${fmtDate(exoCo.au)}. Demande la suivante avant : sans elle, tes clients recommencent à te retenir.`,
      count: 1, route: '#/parametres', docs: []
    });
    const exoSup = exos.filter(x => x.qui === 'fournisseur');
    if (exoSup.length) out.push({
      id: 'exonerations-fournisseurs', level: 'info',
      label: `${exoSup.length} attestation${exoSup.length > 1 ? 's' : ''} d'exonération de fournisseur à renouveler`,
      detail: exoSup.map(x => `${x.nom || 'Fournisseur'} (${x.etat === 'expiree' ? 'expirée le' : 'finit le'} ${fmtDate(x.au)})`).join(', ') + ' : sans la suivante, la retenue de sa fiche s\'applique de nouveau à ses règlements.',
      count: exoSup.length, route: '#/fournisseurs', docs: []
    });

    const soon = bientotEchues(data, company, t);
    if (soon.length) out.push({
      id: 'echeances', level: 'info', label: `${soon.length} facture${soon.length > 1 ? 's' : ''} à échéance cette semaine`,
      detail: 'Un message avant l\'échéance évite souvent la relance après.',
      count: soon.length, route: '#/relances/bientot', docs: soon
    });

    // Un trou de trésorerie prévu passe avant tout le reste : une entreprise rentable peut en mourir.
    if ((data.accounts || []).length) {
      const f = cashForecast(data, company, 60, t, opts && opts.treso);
      // (1.266.0) Sous le seuil que l'entreprise s'est fixé (zéro par défaut) ; le chiffre dit est le point le plus bas.
      if (f.shortfall) out.unshift({
        id: 'tresorerie', level: 'danger',
        label: f.seuil ? `Trésorerie sous ton seuil le ${fmtDate(f.shortfall.date)}` : `Trou de trésorerie prévu le ${fmtDate(f.shortfall.date)}`,
        detail: `Après « ${f.shortfall.label} », ton solde descendrait jusqu'à ${fmt(f.shortfall.lowest.balance)} le ${fmtDate(f.shortfall.lowest.date)}. Relance tes impayés ou décale un règlement.`,
        count: 1, amount: f.shortfall.lowest.balance, route: '#/tresorerie', docs: []
      });
    }

    // Échéances fiscales des deux prochaines semaines. C'est un pense-bête réglé par l'utilisateur :
    // les dates et la périodicité relèvent du « À VÉRIFIER avec ton comptable ».
    // Une échéance du calendrier qui rappelle une déclaration déjà annoncée plus haut (« déclarations
    // sociales à déposer ») ne se compte pas deux fois (10.12.0).
    // (1.390.82, CALCV-2) Une déclaration de TVA échue et pas marquée déposée, avec son montant.
    // Un cabinet qui tient les déclarations les dépose depuis ses livres : l'écran le dit ailleurs (`tvaEchue: false`).
    // (1.390.284, essai A de novembre 2028) Des salaires établis et pas payés une semaine après la fin de leur mois : un
    // retard qui se dit en tête (« ça coûte maintenant »), pas un sous-titre de « Tu dois ». 28 jours passaient inaperçus.
    {
      const sd = salairesDus(data), salRetard = sd.mois.filter(x => daysBetween(`${x.year}-${pad2(x.month)}-${pad2(daysInMonth(x.year, x.month))}`, t) > 7);
      if (salRetard.length) {
        const premier = salRetard[0], jours = daysBetween(`${premier.year}-${pad2(premier.month)}-${pad2(daysInMonth(premier.year, premier.month))}`, t);
        const montant = round3(salRetard.reduce((a, x) => a + x.total, 0));
        out.push({ id: 'salaires-retard', level: 'danger',
          label: salRetard.length > 1 ? `Salaires de ${salRetard.length} mois pas encore payés` : `Salaires ${deLibelle(`${MONTHS_FR[premier.month - 1].toLowerCase()} ${premier.year}`)} pas encore payés`,
          detail: `${fmt(montant)} dus à ${plFr(salRetard.reduce((a, x) => a + x.n, 0), 'salarié', 'salariés')}, ${jours} jours après la fin du mois. Ils se paient dans la Paie.`,
          count: salRetard.length, amount: montant, route: '#/paie', docs: [] });
      }
    }
    const tvaRetard = opts && opts.tvaEchue === false ? [] : tvaEchue(data, company, t);
    if (tvaRetard.length) out.push({
      id: 'tva-retard', level: 'danger',
      label: `${plFr(tvaRetard.length, 'déclaration de TVA', 'déclarations de TVA')} en retard`,
      detail: tvaRetard.map(x => `${x.moisLabel} : ${fmt(x.amount)}, à déclarer avant le ${fmtDate(x.date)}`).join(' · ') + '. Déjà déposée ? « Marquer déposée » dans le calendrier.',
      count: tvaRetard.length, amount: round3(tvaRetard.reduce((a, x) => a + x.amount, 0)), route: '#/compta', docs: []
    });
    const annoncees = new Set(soc.map(x => x.id));
    const fisc = upcomingFiscal(data, t, 14, opts && opts.deposeeAilleurs).filter(x => !(x.socialId && annoncees.has(x.socialId)) && (x.id !== 'acompte' || acompteReclame(data, x.date)));
    if (fisc.length) out.push({
      id: 'fiscal', level: fisc[0].days <= 5 ? 'warn' : 'info',
      label: `${fisc.length} échéance${fisc.length > 1 ? 's' : ''} fiscale${fisc.length > 1 ? 's' : ''} sous 15 jours`,
      detail: fisc.map(x => `${x.nom} le ${fmtDate(x.date)}`).join(' · '),
      count: fisc.length, route: '#/compta', docs: []
    });

    // Deux lignes, pas une. La ligne unique comptait TOUS les brouillons — devis compris — et son
    // seul bouton ouvrait la liste des FACTURES filtrée sur « brouillon », où un devis ne peut pas
    // figurer : le rappel existait, et menait à une liste où la pièce annoncée était invisible.
    // La règle du projet : un compteur et la liste qu'il annonce se calculent avec la même fonction.
    const vieux = d => d.status === 'brouillon' && d.date && daysBetween(d.date, t) > 7;
    const draftInv = (data.documents || []).filter(d => vieux(d) && d.type !== 'devis');
    if (draftInv.length) out.push({
      id: 'brouillons', level: 'info', label: `${draftInv.length} brouillon${draftInv.length > 1 ? 's' : ''} de facture de plus de 7 jours`,
      detail: 'Un brouillon oublié, c\'est un travail non facturé.',
      count: draftInv.length, route: '#/factures', docs: draftInv
    });
    // Un devis en brouillon est plus insidieux : il porte déjà son numéro (attribué au premier
    // enregistrement), son PDF est indiscernable d'un devis envoyé, et tant qu'il reste brouillon
    // SkanFact ne le relance pas, ne le compte pas dans le taux de transformation, et ne le déclare
    // jamais expiré. Un devis parti par WhatsApp ou remis en main propre reste donc invisible.
    const draftQuotes = (data.documents || []).filter(d => vieux(d) && d.type === 'devis');
    if (draftQuotes.length) out.push({
      id: 'devis-brouillons', level: 'info', label: `${draftQuotes.length} devis en brouillon de plus de 7 jours`,
      detail: 'Tant qu\'un devis est en brouillon, il n\'est ni relancé, ni compté, ni jamais déclaré expiré. Si tu l\'as envoyé autrement (WhatsApp, main propre), passe-le à « envoyé ».',
      count: draftQuotes.length, route: '#/devis', docs: draftQuotes
    });

    // Les pièces en devise étrangère sans taux de change. Elles ne se signalaient nulle part et
    // faisaient compter 1 euro = 1 dinar dans le journal des ventes, la TVA à déclarer, le chiffre
    // d'affaires et le paquet envoyé au comptable. Depuis la 7.0.1 la saisie les refuse ; celles qui
    // existent déjà doivent se rattraper, sinon la déclaration part fausse.
    const sansTaux = (data.documents || []).filter(d => missingRate(d, company));
    if (sansTaux.length) out.push({
      id: 'taux-change', level: 'danger',
      label: `${sansTaux.length} pièce${sansTaux.length > 1 ? 's' : ''} en devise sans taux de change`,
      detail: 'Tant que le taux manque, ces montants comptent comme des dinars : ton chiffre d\'affaires et ta TVA sont faux.',
      count: sansTaux.length, route: '#/factures', docs: sansTaux
    });

    // Le JUMEAU côté achats (10.1.0). Un achat n'avait aucune devise avant cette version : ceux qui
    // en reçoivent une sans taux tombent dans le même trou, en pire — la TVA DÉDUCTIBLE part alors
    // fausse dans une déclaration qu'on ne refait pas. Une ligne à part, parce que le geste qui la
    // règle n'est pas au même endroit (règle 7.15.0 : ce qu'un écran nomme, il doit l'ouvrir).
    const achatsSansTaux = (data.purchases || []).filter(p => missingRate(p, company));
    if (achatsSansTaux.length) out.push({
      id: 'taux-achat', level: 'danger',
      label: `${plFr(achatsSansTaux.length, 'achat')} en devise sans taux de change`,
      detail: 'Tant que le taux manque, ces montants comptent comme des dinars : ta TVA déductible et tes charges sont fausses.',
      count: achatsSansTaux.length, route: '#/achats', purchases: achatsSansTaux
    });

    // Les avoirs et les acomptes qui n'ont pas trouvé leur facture (10.2.0). Un avoir non imputé est
    // de l'argent qu'on a déjà, un acompte non imputé est de l'argent déjà sorti : les deux sont
    // justes tant que la facture n'est pas arrivée, et faux le jour où elle est payée en entier.
    // Rien à l'écran ne le disait — d'où la ligne, avec le geste qui la règle.
    const nonImputes = (data.purchases || []).filter(p => aRattacherAchat(p, company, data));
    if (nonImputes.length) out.push({
      id: 'achat-impute', level: 'warn',
      label: `${plFr(nonImputes.length, 'pièce')} fournisseur à rattacher à sa facture`,
      detail: 'Un avoir ou un acompte qui ne pointe aucune facture ne vient en déduction de rien : tu risques de payer deux fois.',
      count: nonImputes.length, route: '#/achats', purchases: nonImputes
    });

    // Le commentaire en tête de cette fonction promet « du plus urgent au moins urgent » depuis la
    // 1.10.0, et l'ordre réel était celui du code — c'est-à-dire l'ordre dans lequel les modules ont
    // été écrits. Sur le jeu d'exemple, « 3 factures en retard » (rouge) se retrouvait au-dessus,
    // mais « 2 déclarations sociales en retard » (rouge aussi) arrivait NEUVIÈME, sous cinq lignes
    // orange et une bleue. Un tri stable : l'urgence décide, et à urgence égale l'ordre du code
    // (qui est thématique, donc lisible) est conservé.
    const rang = { danger: 0, warn: 1, info: 2 };
    return out
      .map((x, i) => [x, i])
      .sort((a, b) => (rang[a[0].level] - rang[b[0].level]) || (a[1] - b[1]))
      .map(p => p[0]);
  }

  // Ce qui manque à la fiche société pour que les documents soient complets.
  // (plateforme) La forme d'un matricule fiscal tunisien, telle que le serveur la porte à l'entreprise (lot facture,
  // 05/10/2026 ; serveur/v10/identite.ts) : sept chiffres, la lettre-clé (jamais I, O ni U : la règle du fichier El
  // Fatoora, teif.js), le code TVA, la catégorie et l'établissement ; les séparateurs n'y comptent pas (1234567A/A/M/000
  // comme 1234567 a a m 000). `matriculeLisible` l'écrit sous sa forme lisible ; ce qui n'en est pas un reste tel quel.
  const MF_FORME = /^[0-9]{7}[A-HJ-NP-TV-Z][A-Z]{2}[0-9]{3}$/;
  const mfCompact = (v) => String(v == null ? '' : v).toUpperCase().replace(/[\s/.\-_]/g, '');
  function matriculeBienForme(v) { return MF_FORME.test(mfCompact(v)); }
  // (1.390.172, V-10) Un numéro fiscal ÉTRANGER : deux lettres de pays, puis au moins quatre chiffres ou lettres
  // (« FR40123456789 », « DE 123456789 », « BE0123.456.789 »). Un matricule tunisien commence par sept chiffres, un CIN par
  // huit : la forme seule suffit à ne pas les confondre, même sur une fiche en dinars. « CIN… » et « PASS… » ne sont pas un pays.
  function numeroFiscalEtranger(v) { const c = mfCompact(v); return /^[A-Z]{2}[0-9A-Z]{4,}$/.test(c) && /\d/.test(c) && !/^(CIN|PASS)/.test(c); }
  function matriculeLisible(v) { const c = mfCompact(v); return MF_FORME.test(c) ? `${c.slice(0, 8)}/${c[8]}/${c[9]}/${c.slice(10)}` : String(v == null ? '' : v).trim(); }
  // (1.390.388, Y1) L'adresse d'un client ou d'un fournisseur telle qu'elle s'imprime : la case « Adresse », puis la ville et le
  // pays de leurs cases, s'ils n'y sont pas déjà (beaucoup écrivent « 1000 Tunis » dans l'adresse ET « Tunis » dans la ville).
  // Un code postal au bout de l'adresse prend la ville sur sa ligne : l'import d'un tableur les range ainsi. La Tunisie ne
  // s'écrit pas. UNE fonction pour la pièce, le relevé, l'attestation, le fichier El Fatoora et la copie scellée du serveur.
  function paysEtranger(fiche) {
    const p = String((fiche || {}).country || '').trim();
    return /^(tunisie|tunisia|tn|tun)?$/.test(plier(p).trim()) ? '' : p;
  }
  function adresseImprimee(fiche) {
    const f = fiche || {}, ville = String(f.city || '').trim(), pays = paysEtranger(f);
    if (typeof f.adresseFigee === 'string') return f.adresseFigee;   // celle d'une pièce émise (`identiteDeLaPiece`)
    let adresse = String(f.address || '').trim();
    const cp = /\b\d{4,5}\b/, cle = t => plier(t).replace(cp, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    // Un morceau de l'adresse EST ce mot (« Tunis », « 1000 Tunis »), ou la ligne finit par lui après son code postal. « 12
    // avenue de Sfax » ne dit pas Sfax. (1.390.391) La ville peut être suivie d'un quartier ou du pays (« 1002 Tunis Belvédère »,
    // « 1000 Tunis Tunisie ») : juste après le code, en mots entiers. « 1001 avenue de Paris » ne dit pas Paris.
    const y = mot => adresse.split(/[\n,;]|\s-\s/).some(m => cle(m) === cle(mot) || (cp.test(m) && !!cle(mot) && `${cle(m.slice(m.search(cp)))} `.startsWith(`${cle(mot)} `)));
    const codeDe = mot => (cp.exec(mot) || [''])[0], dite = mot => y(mot) && adresse.includes(codeDe(mot));
    // (1.390.392) « 10119 Berlin, Germany » dans la case « Ville » : chaque morceau se cherche à part, et seul ce que l'adresse ne
    // dit pas s'ajoute. Rien de dit : la case s'imprime telle qu'elle est écrite.
    const morceaux = ville.split(/[\n,;]/).map(x => x.trim()).filter(Boolean), reste = morceaux.filter(x => !dite(x));
    const aDire = reste.length === morceaux.length ? ville : reste.join(', ');
    if (aDire) {
      const code = /(^|[\s,;])([A-Za-z]{1,2}-)?\d{4,5}$/.test(adresse) && !codeDe(aDire);
      adresse += (adresse ? (code ? ' ' : '\n') : '') + aDire;
    }
    if (pays && !y(pays)) adresse += (adresse ? '\n' : '') + pays;
    return adresse;
  }
  // ── (1.390.412) L'adresse de livraison ──────────────────────────────────────────────────────────────────────────
  // L'adresse de la fiche est celle du siège, et de la facture. Un client peut en avoir d'autres (un chantier, une agence, un
  // dépôt) : `client.adresses`. La pièce garde une COPIE de celle qu'on choisit (`livraisonA`) : la fiche change, la pièce non.
  const LIVRABLES = ['devis', 'proforma', 'commande', 'livraison', 'facture'];
  const texteDe = v => String(v == null ? '' : v).trim();
  function adressesDuClient(client) {
    const l = (client || {}).adresses;
    return (Array.isArray(l) ? l : []).filter(a => a && a.id);
  }
  function copieDeLAdresse(a) {
    const r = { adresseId: a.id };
    ['nom', 'adresse', 'ville', 'contact', 'telephone'].forEach(k => { if (texteDe(a[k])) r[k] = texteDe(a[k]); });
    return r;
  }
  // Ce qui s'en lit : son nom, l'adresse et sa ville (écrite une seule fois, comme celle du siège), qui appeler sur place.
  function livraisonLue(l) {
    if (!l || typeof l !== 'object') return null;
    const nom = texteDe(l.nom), adresse = adresseImprimee({ address: texteDe(l.adresse), city: texteDe(l.ville) });
    return nom || adresse ? { nom, adresse, contact: [texteDe(l.contact), texteDe(l.telephone).replace(/ /g, '\u00a0')].filter(Boolean).join(' · ') } : null;
  }
  // En une ligne : « Chantier, route de La Marsa, La Marsa ».
  function livraisonCourte(l) {
    const x = livraisonLue(l);
    return x ? [x.nom, ...x.adresse.split('\n').map(texteDe)].filter(Boolean).join(', ') : '';
  }
  // Plusieurs bons, une facture : la même adresse partout s'imprime sur elle ; deux chantiers, aucune (les bons qu'elle cite les disent).
  function livraisonCommune(pieces) {
    const l = (pieces || []).map(p => livraisonCourte(p.livraisonA));
    return l.length && l[0] && l.every(x => x === l[0]) ? pieces[0].livraisonA : null;
  }
  // ── (1.390.413) Les contacts d'un client : qui reçoit quoi ──────────────────────────────────────────────────────
  // La fiche garde son contact principal (`contact`, `email`, `phone`) ; les autres sont dans `client.contacts`, chacun avec ce qu'il
  // reçoit. Un envoi va à ceux qui reçoivent cette sorte de pièce ; s'il n'y en a pas, au contact principal, comme toujours.
  const SORTES_ENVOI = ['factures', 'relances', 'devis', 'bons'];
  function contactsDuClient(client) {
    const l = (client || {}).contacts;
    return (Array.isArray(l) ? l : []).filter(c => c && c.id);
  }
  function sorteDEnvoi(kind) {
    const k = String(kind || '');
    return /^relance\d$/.test(k) || k === 'releve' ? 'relances' : /^(devis|proforma|relanceDevis|devisModifie)$/.test(k) ? 'devis'
      : /^(commande|livraison)$/.test(k) ? 'bons' : /^(facture|avoir)$/.test(k) ? 'factures' : '';
  }
  // La case d'une fiche porte parfois deux adresses (« a@x.tn, b@x.tn ») ou deux numéros (« 71 234 567 / 98 123 456 »).
  const adressesDites = v => texteDe(v).split(/[,;\s]+/).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  const numerosDits = v => texteDe(v).split('/').map(texteDe).filter(x => /\d/.test(x));
  // Tous ceux qu'on peut joindre, ceux qui reçoivent cette sorte d'abord, puis le contact principal ; `coche` dit à qui ça part si l'on
  // ne touche à rien. Un contact qui n'a rien demandé n'est jamais coché. `tel` : un numéro, un portable plutôt qu'un fixe (WhatsApp).
  function destinatairesPour(client, kind) {
    const cl = client || {}, sorte = sorteDEnvoi(kind);
    const contacts = contactsDuClient(cl).map(c => ({ nom: texteDe(c.nom), role: texteDe(c.role), email: c.email, phone: c.phone, recoit: !!sorte && Array.isArray(c.recoit) && c.recoit.includes(sorte) }));
    const principal = { nom: texteDe(cl.contact) || texteDe(cl.name), role: '', email: cl.email, phone: cl.phone, recoit: false, principal: true };
    const rang = [...contacts.filter(c => c.recoit), principal, ...contacts.filter(c => !c.recoit)];
    const ranger = (lire, champ) => {
      const vus = new Set(), l = [];
      rang.forEach(p => lire(p[champ]).forEach(valeur => {
        const cle = champ === 'phone' ? valeur.replace(/\D/g, '') : valeur.toLowerCase();
        if (vus.has(cle)) return;
        vus.add(cle); l.push({ valeur, nom: p.nom, role: p.role, recoit: p.recoit, principal: !!p.principal });
      }));
      const demande = l.some(x => x.recoit);
      return l.map(x => ({ ...x, coche: demande ? x.recoit : x.principal }));
    };
    const mails = ranger(adressesDites, 'email'), tels = ranger(numerosDits, 'phone');
    const cochesT = tels.filter(x => x.coche), lu = x => numeroWhatsApp(x.valeur);
    const tel = cochesT.find(x => lu(x).ok && !lu(x).fixe) || cochesT.find(x => lu(x).ok) || cochesT[0];
    return { sorte, mails, tels, to: mails.filter(x => x.coche).map(x => x.valeur).join(', '), tel: tel ? tel.valeur : '' };
  }
  // Ce qu'une recherche lit de ses contacts : « leïla » ou « 98 123 456 » retrouve le client.
  const texteContacts = client => contactsDuClient(client).map(c => [c.nom, c.role, c.email, c.phone, texteDe(c.phone).replace(/\s/g, '')].map(texteDe).filter(Boolean).join(' ')).join(' ');
  // (1.390.392, Y28) L'identité d'une facture ou d'un avoir est celle du jour de son émission : le client qui déménage, le téléphone
  // ou le slogan qu'on change ne réécrivent pas une pièce partie (« Un numéro ne désigne jamais deux contenus »). Le serveur la
  // range dans la pièce en l'émettant (`identiteALEmission`) ; tout ce qui imprime la lit par `identiteDeLaPiece`. Ce qui fait un
  // texte est ici ; la mise en forme (logo, cachet, couleurs, modèle, colonne des remises) suit le réglage du jour.
  const IDENTITE_SOCIETE = ['name', 'matricule', 'rc', 'capital', 'address', 'phone', 'email', 'website', 'bank', 'rib', 'bic', 'tagline', 'taglineEn', 'footer', 'footerEn',
    'paymentTerms', 'paymentTermsEn', 'activity', 'taxRegime', 'currency', 'defaultLang', 'formeJuridique', 'autorisationTimbre'];
  const IDENTITE_CLIENT = ['name', 'matricule', 'contact', 'email', 'phone', 'currency', 'country', 'adresseFigee'];
  // Rien n'est gardé d'une case vide : `entiere` dit qu'elle l'était à l'émission. Une pièce d'avant n'a que ce que sa copie
  // scellée sait (migration 0296) : le reste y suit la fiche du jour. Sans client (une facture de passage), son nom est sur elle.
  function identiteALEmission(client, company) {
    const prendre = (fiche, cles) => Object.fromEntries(cles.filter(k => fiche[k] !== undefined && fiche[k] !== null && String(fiche[k]).trim() !== '').map(k => [k, String(fiche[k])]));
    return { entiere: true, societe: prendre(company || {}, IDENTITE_SOCIETE), ...(client ? { client: prendre({ ...client, adresseFigee: adresseImprimee(client) }, IDENTITE_CLIENT) } : {}) };
  }
  // `combler` : le fichier El Fatoora fait après coup, qui ne peut pas exister sans le matricule qui manquait à l'émission, ou qui
  // était mal écrit : celui de la fiche, corrigée depuis.
  function identiteDeLaPiece(doc, client, company, combler) {
    const i = doc && ['facture', 'avoir'].includes(doc.type) && doc.number && doc.status && doc.status !== 'brouillon' ? doc.identite : null;
    if (!i) return { client, company };
    const poser = (jour, figee, cles) => {
      if (!figee) return jour;
      const r = { ...(jour || {}) };
      const corrige = combler && !matriculeBienForme(figee.matricule) && matriculeBienForme(r.matricule);
      cles.forEach(k => { if (corrige && k === 'matricule') return; if (figee[k]) r[k] = figee[k]; else if (i.entiere && !combler) r[k] = ''; });
      return r;
    };
    return { client: poser(client, i.client, IDENTITE_CLIENT), company: poser(company, i.societe, IDENTITE_SOCIETE) };
  }
  function companyGaps(company) {
    const c = company || {};
    const out = [];
    if (!(c.name || '').trim()) out.push('la raison sociale');
    if (!(c.matricule || '').trim()) out.push('le matricule fiscal');
    else if (!matriculeBienForme(c.matricule)) out.push('un matricule fiscal valide (sept chiffres, une lettre autre que I, O ou U, puis code TVA, catégorie et établissement : 1234567A/A/M/000)');
    // Le RIB ne manque que si on attend un virement (7.22.0). Voir `ribAttendu` : un commerce, un
    // restaurant ou un salon encaissent sur place.
    if (ribAttendu(c) && !(c.rib || '').trim()) out.push('le RIB');
    // Un RIB PRÉSENT et faux manque autant qu'un RIB absent (rapport QA, 10.12.0) : juger sur la
    // seule présence faisait écrire « tes documents sont en règle » sur un RIB de dix chiffres —
    // la faute du matricule inventé de la 7.6.0, un champ plus loin.
    else if (ribAttendu(c) && !verifRib(c.rib).ok) out.push(`un RIB valide (${verifRib(c.rib).court})`);
    // (1.356.4) L'adresse s'imprime en tête de chaque pièce. L'éditeur de facture l'ajoutait seul à cette liste : il disait
    // « il manque le matricule fiscal, le RIB et l'adresse » pendant que les Paramètres, ouverts par son « Compléter »,
    // disaient « Il manque 2 informations » — deux écrans, deux fiches. Elle vit ici, pour tous.
    if (!String(c.address || '').trim()) out.push('l\'adresse');
    return out;
  }

  // (1.390.380, demande de Skander) À l'étranger, on vire sur un IBAN et le code SWIFT (BIC) de la banque, jamais sur un RIB.
  // L'IBAN d'un compte tunisien se calcule (TN59 puis son RIB, voir `verifRib`) : rien à retaper. Un RIB faux ne donne pas
  // d'IBAN ; un IBAN déjà saisi à la place du RIB est rendu tel quel, par groupes de quatre.
  function ibanDe(rib) {
    const v = String(rib || '').replace(/[\s.\-]/g, '').toUpperCase(), r = verifRib(v);
    if (!r.ok || r.vide) return '';
    return (r.iban ? v : `TN59${v}`).replace(/(.{4})(?=.)/g, '$1 ');
  }
  // Huit caractères (banque 4, pays 2, ville 2), ou onze avec l'agence.
  const bicBienForme = v => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(String(v || '').replace(/\s/g, '').toUpperCase());
  // La pièce part-elle à l'étranger ? Une exportation, une autre devise que la nôtre, une pièce en anglais, ou un client au
  // numéro fiscal étranger : ce que la pièce porte, pour que l'espace du client dise la même chose que le PDF.
  const pieceALEtranger = (doc, client, company) => { const d = doc || {}, base = normCurrency((company || {}).currency || 'DT');
    return d.export === true || d.lang === 'en' || normCurrency(d.currency || base) !== base || numeroFiscalEtranger((client || {}).matricule); };
  // Les lignes du compte à imprimer : [ce que c'est, sa valeur].
  function lignesDuCompte(company, etranger, motRib) {
    const c = company || {}, rib = String(c.rib || '').trim(), iban = ibanDe(rib);
    if (!rib) return [];
    const lignes = [iban && (etranger || verifRib(rib).iban) ? ['IBAN', iban] : [motRib || 'RIB', rib]];
    if (etranger && String(c.bic || '').trim()) lignes.push(['SWIFT/BIC', String(c.bic).replace(/\s/g, '').toUpperCase()]);
    return lignes;
  }
  // Un RIB tunisien : 20 chiffres (banque 2, agence 3, compte 13, clé 2), et la clé fait des vingt
  // chiffres, pris comme un nombre, un multiple de 97 — c'est ce qui donne « TN59 » à TOUS les IBAN
  // tunisiens (règle vérifiée sur un RIB publié, 07040005810111129653). Un IBAN, tunisien ou non, se
  // vérifie par la règle ISO 13616 : reste 1 modulo 97. Rend une raison COURTE (pour une étiquette)
  // et une phrase. On AVERTIT, on ne refuse jamais : un compte à l'étranger peut avoir une forme
  // qu'on ne connaît pas, et « l'assistant prévient lui-même qu'une erreur ici, c'est un paiement qui
  // n'arrive jamais » — encore fallait-il le vérifier quelque part.
  // (1.390.445) `etranger` : en Chine ou aux États-Unis, un compte n'a ni vingt chiffres ni IBAN ; celui d'un fournisseur de là-bas
  // s'écrit tel quel. Un IBAN, lui, garde sa clé.
  function verifRib(valeur, etranger) {
    const v = String(valeur || '').replace(/[\s.\-]/g, '').toUpperCase();
    if (!v) return { ok: true, vide: true };
    if (etranger && !/^[A-Z]{2}\d{2}/.test(v)) return { ok: true, compte: true };
    const reste97 = chiffres => { let r = 0; for (const ch of chiffres) r = (r * 10 + Number(ch)) % 97; return r; };
    if (/^\d+$/.test(v)) {
      if (v.length !== 20) return { ok: false, court: `${v.length} chiffres sur 20`, raison: `Un RIB tunisien compte 20 chiffres ; celui-ci en a ${v.length}.` };
      if (reste97(v) !== 0) return { ok: false, court: 'clé incorrecte', raison: 'Les deux derniers chiffres du RIB (sa clé) ne correspondent pas aux dix-huit premiers : une faute de frappe, probablement.' };
      return { ok: true };
    }
    if (/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(v)) {
      if (v.startsWith('TN') && v.length !== 24) return { ok: false, court: `${v.length} caractères sur 24`, raison: `Un IBAN tunisien compte 24 caractères (TN59 puis les 20 chiffres du RIB) ; celui-ci en a ${v.length}.` };
      const deplace = (v.slice(4) + v.slice(0, 4)).replace(/[A-Z]/g, ch => String(ch.charCodeAt(0) - 55));
      if (reste97(deplace) !== 1) return { ok: false, court: 'IBAN incorrect', raison: 'La clé de cet IBAN ne correspond pas à ses chiffres : une faute de frappe, probablement.' };
      return { ok: true, iban: true };
    }
    return { ok: false, court: 'ni RIB ni IBAN', raison: 'Un RIB tunisien s\'écrit en 20 chiffres, un IBAN commence par le code de son pays (TN59…).' };
  }


  // ---------- « Ta facture à ton image » (10.14.0) ----------
  //
  // Le logo, le cachet et les deux couleurs se réglaient dans les Paramètres, et la page disait
  // « pour les voir, ouvre un document » : on choisissait une couleur à l'aveugle, puis on allait
  // chercher un devis pour voir ce qu'elle donnait. Ce qui suit est pur : la couleur se JUGE sur la
  // page blanche où elle s'imprime, et l'étape des premiers pas se lit dans la fiche société.
  //
  // Le contraste d'une couleur sur le blanc du papier (rapport WCAG, de 1 à 21). La couleur PRINCIPALE
  // est celle de TOUT le texte du document ; l'accent colore le numéro, les titres de rubrique et
  // « Net à payer ». Un jaune vif y serait illisible — sur la pièce qu'on envoie à son client.
  function contrasteSurBlanc(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex == null ? '' : hex).trim());
    if (!m) return null;
    const v = parseInt(m[1], 16);
    const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin((v >> 16) & 255) + 0.7152 * lin((v >> 8) & 255) + 0.0722 * lin(v & 255);
    return Math.round((1.05 / (L + 0.05)) * 100) / 100;
  }
  // Les seuils : 4,5 pour un texte courant, 3 pour un texte en gras ou en capitales (WCAG AA) — c'est
  // exactement ce que l'accent colore. On PRÉVIENT, on n'interdit pas : c'est son papier.
  const LISIBLE = { primaryColor: 4.5, accentColor: 3 };
  function lisibiliteMarque(co) {
    const c = co || {};
    const out = [];
    const p = contrasteSurBlanc(c.primaryColor || DEFAULT_COMPANY.primaryColor);
    // `court` se lit dans la ligne du titre de la couleur (il ne pousse rien) ; `texte` l'explique.
    const court = 'Trop claire pour être lue';
    if (p != null && p < LISIBLE.primaryColor) out.push({ champ: 'primaryColor', rapport: p, court, texte: 'Ta couleur du texte est très claire : c\'est celle de tout le texte de tes documents, et sur une page blanche il se lirait mal.' });
    const a = contrasteSurBlanc(c.accentColor || DEFAULT_COMPANY.accentColor);
    if (a != null && a < LISIBLE.accentColor) out.push({ champ: 'accentColor', rapport: a, court, texte: 'Ta couleur d\'accent est très claire : le numéro de la pièce, les titres de rubrique et « Net à payer » se liraient mal sur une page blanche.' });
    return out;
  }
  // Un nuancier PROPOSÉ, jamais imposé (le sélecteur de couleur reste là pour tout le reste) : chaque
  // teinte se lit sur le blanc — un test le vérifie, sinon la proposition ferait le défaut qu'elle évite.
  const ACCENTS_PROPOSES = [
    { nom: 'Vert d\'eau', hex: '#0f9d8f' }, { nom: 'Bleu', hex: '#2563eb' }, { nom: 'Indigo', hex: '#4f46e5' },
    { nom: 'Vert', hex: '#15803d' }, { nom: 'Ambre', hex: '#b45309' }, { nom: 'Brique', hex: '#b91c1c' },
    { nom: 'Prune', hex: '#86198f' }, { nom: 'Ardoise', hex: '#334155' }
  ];
  // (1.390.455) Ce qui se pose dans la case « Cachet et signature » : le cachet, puis la signature, l'un, l'autre ou les deux. Les
  // deux ensemble se superposent (on tamponne, puis on signe dessus), sauf qui les a voulus côte à côte.
  const imagesDeSignature = co => ['stampImage', 'signatureImage'].map(k => String((co && co[k]) || '').trim()).filter(Boolean);
  const htmlDesPoses = co => { const l = imagesDeSignature(co); return l.length ? `<span class="poses${l.length === 1 ? '' : co.poseCachet === 'cote' ? ' a-cote' : ' dessus'}">${l.map(src => `<img src="${escapeHtml(src)}" alt="">`).join('')}</span>` : ''; };
  // Une image de marque POSÉE : un logo, un cachet, ou une couleur qui n'est plus celle d'origine.
  // Se lit dans la fiche — une étape qu'on cocherait soi-même mentirait (7.0.0).
  function marquePersonnalisee(co) {
    const c = co || {};
    const autre = (v, def) => !!String(v || '').trim() && String(v).trim().toLowerCase() !== def.toLowerCase();
    return !!(String(c.logo || '').trim() || imagesDeSignature(c).length
      || autre(c.accentColor, DEFAULT_COMPANY.accentColor) || autre(c.primaryColor, DEFAULT_COMPANY.primaryColor));
  }

  // Les RÉUSSITES (10.14.0) : les premières fois qui comptent dans la vie d'une entreprise sur
  // SkanFact — le premier devis envoyé, la première facture émise, le premier paiement, le comptable
  // relié. Toutes DÉDUITES des données : une réussite qu'on cocherait soi-même
  // mentirait le jour où on l'a cochée par erreur (7.0.0). L'hôte ne les montre jamais sur l'exemple :
  // celles d'une entreprise inventée ne sont pas les tiennes.
  function reussites(data, company, opts) {
    const d = data || {};
    const o = opts || {};
    const docs = d.documents || [];
    const emise = x => x.number && x.status !== 'brouillon';
    const liste = [
      { id: 'fiche', titre: 'Fiche société complète', quoi: 'Tes pièces portent tout ce qu\'une pièce officielle doit porter.', fait: !companyGaps(company).length },
      { id: 'client', titre: 'Premier client', quoi: 'Ses coordonnées se reportent toutes seules sur chaque pièce.', fait: (d.clients || []).length > 0 },
      { id: 'devis', titre: 'Premier devis envoyé', quoi: 'Un prix annoncé avant de travailler : c\'est ainsi que presque tout commence.', fait: docs.some(x => x.type === 'devis' && x.status && x.status !== 'brouillon') },
      { id: 'facture', titre: 'Première facture émise', quoi: 'Numérotée, verrouillée, comptée dans ton chiffre d\'affaires et ta TVA.', fait: docs.some(x => x.type === 'facture' && emise(x)) },
      { id: 'paiement', titre: 'Premier paiement encaissé', quoi: 'La facture s\'est soldée toute seule, et l\'argent est arrivé dans ta trésorerie.', fait: docs.some(x => (x.payments || []).length > 0) },
      { id: 'achat', titre: 'Premier achat saisi', quoi: 'La TVA que tu récupères commence à compter.', fait: (d.purchases || []).length > 0 },
      // (1.387.76, issue 14 ENTSOCLE-10) Les données vivent sur le serveur (sauvegardé), et le cabinet lit les livres ici
      // même : ni copie à poser, ni paquet à envoyer.
      { id: 'abri', titre: 'Données à l\'abri', fait: true, quoi: 'Tes données vivent en ligne : un ordinateur perdu ne les emporte pas.' },
      { id: 'comptable', titre: 'Ton comptable relié', quoi: 'Ton cabinet lit tes écritures ici même, à jour : zéro ressaisie, rien à lui envoyer.', fait: !!o.comptable },
      { id: 'cloture', titre: 'Premier mois clôturé', quoi: 'Un mois déclaré, et qui ne bougera plus.', fait: !!d.closedUntil }
    ];
    return { liste, faites: liste.filter(x => x.fait).length, total: liste.length };
  }

  // « a », « a et b », « a, b et c » — parce qu'« il manque le matricule fiscal, le RIB » se voit.
  function liste(mots) {
    const m = (mots || []).filter(Boolean);
    if (m.length <= 1) return m[0] || '';
    return m.slice(0, -1).join(', ') + ' et ' + m[m.length - 1];
  }

  // Historique d'un document, reconstitué à partir de ce qui est déjà enregistré.
  // (1.390.480, constat 96) `qui` : le nom court du geste, le même que celui du serveur (serveur/v10/qui.ts) ; l'écran y pose le nom de la personne.
  function documentHistory(doc, data, company) {
    const ev = [];
    const dateOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    // `ts` : l'instant du geste quand la pièce le garde (l'écran en écrit l'heure, « 24/10 · 10 h 12 »).
    if (doc.createdAt) ev.push({ date: dateOf(doc.createdAt), ts: doc.createdAt, kind: 'cree', label: 'Brouillon créé', qui: 'creee' });
    if (doc.fromQuoteNumber) ev.push({ date: doc.date, kind: 'devis', label: `Établi à partir du devis ${doc.fromQuoteNumber}`, id: doc.fromQuoteId });
    // Une facture née d'un contrat récurrent le disait nulle part : on retrouve le contrat d'origine,
    // et la ligne est cliquable comme celle d'un devis.
    if (doc.recurringId) {
      const rec = (data.recurring || []).find(r => r.id === doc.recurringId);
      ev.push({
        date: doc.date, kind: 'contrat', contractId: doc.recurringId,
        label: 'Générée par un contrat récurrent',
        detail: rec ? fillTemplate(rec.subject, { mois: monthLabel(doc.date), annee: (doc.date || '').slice(0, 4) }) : 'contrat supprimé depuis'
      });
    }
    // Pièce née d'une autre (proforma d'un devis, bon de livraison d'une commande…) : on le dit et on y renvoie.
    // (la ligne « Établi à partir du devis » ci-dessus couvre déjà le cas devis → facture : on ne la double pas)
    if (doc.fromDocId && !(doc.fromQuoteId === doc.fromDocId && doc.fromQuoteNumber)) ev.push({
      date: doc.date, kind: 'source', id: doc.fromDocId,
      label: `Établi à partir du ${(TITLES[doc.fromDocType] || 'document').toLowerCase()} ${doc.fromDocNumber || '(brouillon)'}`
    });
    // Une facture de plusieurs bons de livraison (brique 86) : chacun des autres, cliquable comme le premier.
    (Array.isArray(doc.bonsLivraison) ? doc.bonsLivraison : []).filter(b => b.id !== doc.fromDocId).forEach(b => ev.push({
      date: doc.date, kind: 'source', id: b.id, label: `Établi à partir du bon de livraison ${b.number || '(brouillon)'}`
    }));
    // L'accord d'un responsable, gardé sur la pièce émise (docs/accords.md, A5 et R3) : qui l'a donné, à qui, quel jour.
    [['accordRemise', a => `Remise${Number(a.taux) > 0 ? ` de ${String(a.taux).replace('.', ',')}\u00a0%` : ''} accordée`, 'demandée par'], ['accordEncours', () => 'Encours dépassé avec un accord', 'accord demandé par']].forEach(([champ, dit, par]) => {
      const a = doc[champ], ts = a && a.accordePar ? Date.parse(a.le) : NaN;
      if (Number.isFinite(ts)) ev.push({ date: dateOf(ts), ts, kind: 'accord', label: dit(a), detail: a.demandePar ? `${par} ${a.demandePar}` : '', nom: a.accordePar });
    });
    const malgre = doc.emiseMalgre && Array.isArray(doc.emiseMalgre.avertissements) ? doc.emiseMalgre.avertissements.length : 0;
    if (doc.number && doc.status !== 'brouillon') ev.push({ date: doc.date, ...(doc.issuedTs ? { ts: doc.issuedTs } : {}), kind: 'emis', label: `${TITLES[doc.type]} ${doc.number} ${doc.type === 'facture' ? 'émise' : 'émis'}`,
      ...(malgre ? { detail: malgre > 1 ? `malgré ${malgre} avertissements` : 'malgré un avertissement' } : {}), qui: 'emise' });
    if (doc.signeLe && ['signé', 'terminé'].includes(doc.status)) ev.push({ date: doc.signeLe, kind: 'signe', label: 'Signé par le client' });
    // Ce qui en découle : la proforma tirée du devis, le bon de livraison tiré de la commande, etc.
    derivedDocs(doc, data).forEach(d => ev.push({
      date: d.date, kind: 'derive', id: d.id,
      label: `${TITLES[d.type]} ${d.number || '(brouillon)'} établi${d.type === 'facture' || d.type === 'proforma' ? 'e' : ''} à partir de cette pièce`,
      detail: d.status === 'brouillon' ? 'pas encore émis' : ''
    }));
    (doc.attachments || []).forEach(a => ev.push({ date: a.date || '', kind: 'piece', label: 'Pièce jointe : ' + a.name, file: a.file, qui: 'jointe:' + a.file }));
    // Côté devis : les factures qui en sont tirées (conversion, acompte, solde), même encore en brouillon
    if (doc.type === 'devis' && doc.id) (data.documents || []).filter(d => d.type === 'facture' && d.fromQuoteId === doc.id).forEach(inv => {
      const what = inv.deposit ? `Facture d'acompte ${acompteDit(inv.deposit, inv.currency)}` : inv.settles ? 'Facture de solde' : 'Facture';
      ev.push({ date: inv.date, kind: 'facture', label: `${what} ${inv.number || '(brouillon)'} établie`, detail: inv.status === 'brouillon' ? 'pas encore émise' : '', id: inv.id });
    });
    // Un envoi dit son CANAL : « par email » sur un message parti par WhatsApp serait une histoire fausse.
    (doc.emails || []).forEach((e, i) => {
      const par = e.canal === 'whatsapp' ? 'par WhatsApp' : 'par email';
      ev.push({
        date: e.date, kind: /^relance/.test(e.kind) ? 'relance' : 'email',
        label: /^relance/.test(e.kind) ? (REMINDER_LABELS[Number(e.kind.slice(-1))] || 'Relance') + ' ' + par : 'Envoyé ' + par,
        detail: e.to || '', qui: `envoi:${i}`
      });
    });
    (doc.reminders || []).forEach((r, i) => { if (r.channel && r.channel !== 'email') ev.push({
      date: r.date, kind: 'relance', label: (REMINDER_LABELS[r.level] || 'Relance') + ' par téléphone', detail: r.note || '', qui: `relance:${i}`
    }); });
    (doc.payments || []).forEach(p => {
      const m = PAYMENT_METHODS.find(x => x[0] === p.method);
      ev.push({ date: p.date, kind: 'paiement', label: estEcart(p) ? `Écart d'arrondi de ${money(Math.abs(p.amount), doc.currency || company.currency)} ${ecartDefaisant(doc, p) ? 'défait' : 'soldé'}` : estRejet(p) ? `${libelleImpaye(p.method)} : ${money(-p.amount, doc.currency || company.currency)} redeviennent dus` : estRemboursement(p) ? `Remboursement au client de ${money(-p.amount, doc.currency || company.currency)}` : `Paiement de ${money(p.amount, doc.currency || company.currency)}`, detail: [m ? m[1] : estEcart(p) ? '' : p.method, p.reference].filter(Boolean).join(' · '), qui: 'reglement:' + p.id });
    });
    if (doc.remindAfter) ev.push({ date: doc.remindAfter, kind: 'report', label: 'Ne pas relancer avant cette date', qui: 'report' });
    if (doc.type === 'facture') creditsFor(data, doc.id).forEach(a => ev.push({ date: a.date, kind: 'avoir', label: `Avoir ${a.number}`, detail: a.creditReason || '', id: a.id }));
    if (doc.withholdingCertificate) ev.push({ date: '', kind: 'attestation', label: 'Attestation de retenue à la source reçue', qui: 'attestation' });
    if (doc.status === 'annulée') ev.push({ date: '', kind: 'annule', label: 'Facture marquée annulée', qui: 'annulee' });
    return ev.filter(e => e.date !== undefined).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  }

  // ---------- emails ----------

  const DEFAULT_EMAIL_TEMPLATES = {
    devis: { subject: 'Devis {numero} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint notre devis {numero} ({montant} TTC) concernant : {objet}.\nIl est valable jusqu\'au {echeance}.\n\nNous restons à votre disposition pour toute question.\n\nCordialement,\n{societe}' },
    // (1.307.0) Un devis changé après l'envoi : le même numéro, une nouvelle version qui remplace la précédente.
    devisModifie: { subject: 'Nouvelle version du devis {numero} — {societe}', body: 'Bonjour,\n\nVoici la nouvelle version de notre devis {numero} ({montant} TTC) concernant : {objet}. Elle remplace celle que nous vous avions envoyée.\nElle est valable jusqu\'au {echeance}.\n\nNous restons à votre disposition pour toute question.\n\nCordialement,\n{societe}' },
    facture: { subject: 'Facture {numero} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint notre facture {numero}, d\'un montant net à payer de {montant}, à régler avant le {echeance}.\n\nMerci de votre confiance.\n\nCordialement,\n{societe}' },
    avoir: { subject: 'Avoir {numero} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint l\'avoir {numero} ({montant}) relatif à la facture {reference}.\n\nCordialement,\n{societe}' },
    relance1: { subject: 'Rappel — facture {numero}', body: 'Bonjour,\n\nSauf erreur de notre part, la facture {numero} ({montant}) arrivée à échéance le {echeance} reste en attente de règlement.\nSi le paiement a déjà été effectué, merci de ne pas tenir compte de ce message.\n\nCordialement,\n{societe}' },
    relance2: { subject: 'Relance — facture {numero} en retard de {jours} jours', body: 'Bonjour,\n\nNotre facture {numero} d\'un montant de {montant}, échue le {echeance}, n\'a pas été réglée à ce jour ({jours} jours de retard).\nMerci de procéder au règlement dans les meilleurs délais ou de nous indiquer la date prévue.\n\nCordialement,\n{societe}' },
    relance3: { subject: 'Dernière relance — facture {numero}', body: 'Bonjour,\n\nMalgré nos précédents rappels, la facture {numero} ({montant}, échue le {echeance}) reste impayée après {jours} jours.\nSans règlement sous 8 jours, nous serons contraints d\'engager une procédure de recouvrement.\n\nCordialement,\n{societe}' },
    relanceDevis: { subject: 'Notre devis {numero} — {objet}', body: 'Bonjour,\n\nNous vous avons adressé le devis {numero} ({montant} TTC) concernant : {objet}.\nAvez-vous pu l\'examiner ? Nous restons disponibles pour en discuter ou l\'ajuster si besoin.\n\nCordialement,\n{societe}' },
    comptable: { subject: 'Comptabilité {objet} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint le journal des ventes de {objet} : {numero} documents, {montant} de chiffre d\'affaires hors taxes.\n\nJe reste à votre disposition pour tout complément.\n\nCordialement,\n{societe}' },
    proforma: { subject: 'Facture proforma {numero} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint notre facture proforma {numero} d\'un montant de {montant}, concernant : {objet}.\nCe document est établi pour vos démarches : il n\'a pas de valeur comptable et sera suivi d\'une facture définitive.\n\nCordialement,\n{societe}' },
    commande: { subject: 'Bon de commande {numero} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint le bon de commande {numero} ({montant} TTC) reprenant votre demande concernant : {objet}.\nMerci de nous le retourner daté et signé pour que nous lancions l\'exécution.\n\nCordialement,\n{societe}' },
    livraison: { subject: 'Bon de livraison {numero} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint le bon de livraison {numero} concernant : {objet}.\nMerci de nous le retourner signé après réception.\n\nCordialement,\n{societe}' },
    contrat: { subject: 'Contrat de prestation {numero} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint notre contrat de prestation {numero} concernant : {objet}.\nAprès lecture, merci de nous le retourner daté, signé et revêtu de votre cachet.\n\nNous restons à votre disposition pour en discuter les termes.\n\nCordialement,\n{societe}' }
  };

  const DEFAULT_EMAIL_TEMPLATES_EN = {
    devis: { subject: 'Quote {numero} — {societe}', body: 'Hello,\n\nPlease find attached our quote {numero} ({montant} incl. VAT) for: {objet}.\nIt is valid until {echeance}.\n\nWe remain at your disposal for any question.\n\nBest regards,\n{societe}' },
    devisModifie: { subject: 'New version of quote {numero} — {societe}', body: 'Hello,\n\nHere is the new version of our quote {numero} ({montant} incl. VAT) for: {objet}. It replaces the one we sent you.\nIt is valid until {echeance}.\n\nWe remain at your disposal for any question.\n\nBest regards,\n{societe}' },
    facture: { subject: 'Invoice {numero} — {societe}', body: 'Hello,\n\nPlease find attached our invoice {numero} for {montant}, due by {echeance}.\n\nThank you for your trust.\n\nBest regards,\n{societe}' },
    avoir: { subject: 'Credit note {numero} — {societe}', body: 'Hello,\n\nPlease find attached credit note {numero} ({montant}) related to invoice {reference}.\n\nBest regards,\n{societe}' },
    relance1: { subject: 'Reminder — invoice {numero}', body: 'Hello,\n\nUnless we are mistaken, invoice {numero} ({montant}) due on {echeance} is still awaiting payment.\nIf you have already paid, please disregard this message.\n\nBest regards,\n{societe}' },
    relance2: { subject: 'Second reminder — invoice {numero} is {jours} days overdue', body: 'Hello,\n\nOur invoice {numero} for {montant}, due on {echeance}, remains unpaid ({jours} days overdue).\nPlease proceed with payment as soon as possible or let us know the expected date.\n\nBest regards,\n{societe}' },
    relance3: { subject: 'Final reminder — invoice {numero}', body: 'Hello,\n\nDespite our previous reminders, invoice {numero} ({montant}, due on {echeance}) remains unpaid after {jours} days.\nWithout payment within 8 days, we will have to start a recovery procedure.\n\nBest regards,\n{societe}' },
    relanceDevis: { subject: 'Our quote {numero} — {objet}', body: 'Hello,\n\nWe sent you quote {numero} ({montant} incl. VAT) for: {objet}.\nHave you had a chance to review it? We remain available to discuss or adjust it.\n\nBest regards,\n{societe}' },
    comptable: { subject: 'Accounting {objet} — {societe}', body: 'Hello,\n\nPlease find attached the sales journal for {objet}.\n\nBest regards,\n{societe}' }
  };
  // 10.14.1 (MR-09) — une profession libérale émet une NOTE D'HONORAIRES (7.22.0) : la pièce s'appelait
  // ainsi, et le mail qui l'emportait disait « Facture FAC-… » et « notre facture ». Mêmes phrases, le nom
  // de la pièce changé ; un modèle que la personne a RÉÉCRIT reste le sien (`modeleMail`).
  const MODELES_HONORAIRES = {
    facture: { subject: 'Note d\'honoraires {numero} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint notre note d\'honoraires {numero}, d\'un montant net à payer de {montant}, à régler avant le {echeance}.\n\nMerci de votre confiance.\n\nCordialement,\n{societe}' },
    avoir: { subject: 'Avoir {numero} — {societe}', body: 'Bonjour,\n\nVeuillez trouver ci-joint l\'avoir {numero} ({montant}) relatif à la note d\'honoraires {reference}.\n\nCordialement,\n{societe}' },
    relance1: { subject: 'Rappel — note d\'honoraires {numero}', body: 'Bonjour,\n\nSauf erreur de notre part, la note d\'honoraires {numero} ({montant}) arrivée à échéance le {echeance} reste en attente de règlement.\nSi le paiement a déjà été effectué, merci de ne pas tenir compte de ce message.\n\nCordialement,\n{societe}' },
    relance2: { subject: 'Relance — note d\'honoraires {numero} en retard de {jours} jours', body: 'Bonjour,\n\nNotre note d\'honoraires {numero} d\'un montant de {montant}, échue le {echeance}, n\'a pas été réglée à ce jour ({jours} jours de retard).\nMerci de procéder au règlement dans les meilleurs délais ou de nous indiquer la date prévue.\n\nCordialement,\n{societe}' },
    relance3: { subject: 'Dernière relance — note d\'honoraires {numero}', body: 'Bonjour,\n\nMalgré nos précédents rappels, la note d\'honoraires {numero} ({montant}, échue le {echeance}) reste impayée après {jours} jours.\nSans règlement sous 8 jours, nous serons contraints d\'engager une procédure de recouvrement.\n\nCordialement,\n{societe}' }
  };
  const MODELES_HONORAIRES_EN = {
    facture: { subject: 'Fee note {numero} — {societe}', body: 'Hello,\n\nPlease find attached our fee note {numero} for {montant}, due by {echeance}.\n\nThank you for your trust.\n\nBest regards,\n{societe}' },
    avoir: { subject: 'Credit note {numero} — {societe}', body: 'Hello,\n\nPlease find attached credit note {numero} ({montant}) related to fee note {reference}.\n\nBest regards,\n{societe}' },
    relance1: { subject: 'Reminder — fee note {numero}', body: 'Hello,\n\nUnless we are mistaken, fee note {numero} ({montant}) due on {echeance} is still awaiting payment.\nIf you have already paid, please disregard this message.\n\nBest regards,\n{societe}' },
    relance2: { subject: 'Second reminder — fee note {numero} is {jours} days overdue', body: 'Hello,\n\nOur fee note {numero} for {montant}, due on {echeance}, remains unpaid ({jours} days overdue).\nPlease proceed with payment as soon as possible or let us know the expected date.\n\nBest regards,\n{societe}' },
    relance3: { subject: 'Final reminder — fee note {numero}', body: 'Hello,\n\nDespite our previous reminders, fee note {numero} ({montant}, due on {echeance}) remains unpaid after {jours} days.\nWithout payment within 8 days, we will have to start a recovery procedure.\n\nBest regards,\n{societe}' }
  };
  // Les modèles par défaut de CETTE entreprise : ceux d'une profession libérale nomment sa pièce.
  // (1.390.393, essai de l'agence, Y37) Une facture payée EN PARTIE : « d'un montant de 5 253,493 DT… n'a pas été réglée » partait
  // au client qui en avait payé 5 000. Le rappel dit ce que la facture vaut, ce qui en est déduit, et ce qui reste.
  const MODELES_SOLDE = {
    relance1: 'Bonjour,\n\nSauf erreur de notre part, {deduction}, il reste {montant} à régler sur la {piece} {numero} de {total}, arrivée à échéance le {echeance}.\nSi ce solde a déjà été réglé, merci de ne pas tenir compte de ce message.\n\nCordialement,\n{societe}',
    relance2: 'Bonjour,\n\nNotre {piece} {numero} de {total}, échue le {echeance}, n\'est pas entièrement réglée : {deduction}, il reste {montant} ({jours} jours de retard).\nMerci de régler ce solde dans les meilleurs délais ou de nous indiquer la date prévue.\n\nCordialement,\n{societe}',
    relance3: 'Bonjour,\n\nMalgré nos précédents rappels, la {piece} {numero} de {total}, échue le {echeance}, n\'est pas soldée après {jours} jours : {deduction}, il reste {montant}.\nSans règlement de ce solde sous 8 jours, nous serons contraints d\'engager une procédure de recouvrement.\n\nCordialement,\n{societe}'
  };
  const MODELES_SOLDE_EN = {
    relance1: 'Hello,\n\nUnless we are mistaken, {deduction}, {montant} is still due on {piece} {numero} of {total}, which fell due on {echeance}.\nIf you have already paid this balance, please disregard this message.\n\nBest regards,\n{societe}',
    relance2: 'Hello,\n\nOur {piece} {numero} of {total}, due on {echeance}, is not fully paid: {deduction}, {montant} remains outstanding ({jours} days overdue).\nPlease settle this balance as soon as possible or let us know the expected date.\n\nBest regards,\n{societe}',
    relance3: 'Hello,\n\nDespite our previous reminders, {piece} {numero} of {total}, due on {echeance}, is still not fully paid after {jours} days: {deduction}, {montant} remains outstanding.\nWithout payment of this balance within 8 days, we will have to start a recovery procedure.\n\nBest regards,\n{societe}'
  };
  // Ce qui est déjà déduit d'une facture : les règlements reçus, les avoirs. '' quand rien ne l'est.
  function deductionDite(b, doc, cur, en) {
    const m = n => money(n, cur, undefined, en ? 'en' : 'fr');
    const nb = (doc.payments || []).filter(p => Number(p.amount) > 0 && !(doc.payments || []).some(r => estRejet(r) && r.rejetDe === p.id)).length;
    const paye = b.paid > 0.0005, avoir = b.credited > 0.0005;
    if (!paye && !avoir) return '';
    if (en) return `after ${[paye ? `your payment${nb > 1 ? 's' : ''} of ${m(b.paid)}` : '', avoir ? `our credit note${b.credits.length > 1 ? 's' : ''} of ${m(b.credited)}` : ''].filter(Boolean).join(' and ')}`;
    const l = [paye ? `${nb > 1 ? 'vos règlements' : 'votre règlement'} de ${m(b.paid)}` : '', avoir ? `${b.credits.length > 1 ? 'nos avoirs' : 'notre avoir'} de ${m(b.credited)}` : ''].filter(Boolean);
    return `une fois déduit${l.length > 1 || (paye ? nb > 1 : b.credits.length > 1) ? 's' : ''} ${l.join(' et ')}`;
  }
  function modelesParDefaut(company, en) {
    const base = en ? DEFAULT_EMAIL_TEMPLATES_EN : DEFAULT_EMAIL_TEMPLATES;
    return estLiberal(company) ? { ...base, ...(en ? MODELES_HONORAIRES_EN : MODELES_HONORAIRES) } : base;
  }
  // Le modèle d'un envoi. Les Paramètres rangent TOUS les modèles, y compris ceux qu'on n'a pas touchés :
  // un modèle resté identique au texte d'origine n'est pas un choix, il suit le métier. Un modèle réécrit
  // à la main, même d'un seul mot, reste celui de la personne.
  function modeleMail(company, kind, en) {
    const co = company || {};
    const base = en ? DEFAULT_EMAIL_TEMPLATES_EN : DEFAULT_EMAIL_TEMPLATES;
    const defs = modelesParDefaut(co, en);
    const perso = (en ? co.emailTemplatesEn : co.emailTemplates) || {};
    const k = defs[kind] ? kind : 'facture';
    const d = defs[k], b = base[k] || {}, p = perso[k] || {};
    const pick = f => (p[f] === undefined || p[f] === null || p[f] === b[f] || p[f] === d[f]) ? d[f] : p[f];
    return { subject: pick('subject'), body: pick('body') };
  }

  // `data` (10.14.1) : une RELANCE réclame ce qui reste dû, jamais le total — une facture de 1 190 DT
  // payée de 1 000 partait « d'un montant de 1 190,000 DT… n'a pas été réglée », au client qui venait
  // de verser 1 000. Et le montant s'écrit dans la langue du mail, comme sur le PDF joint : « 1,190.29
  // EUR » dans un mail anglais, jamais « 1 190,29 ».
  function emailFor(kind, doc, client, company, extra, data) {
    const en = (doc.lang || (client && client.lang) || company.defaultLang) === 'en';
    const relance = /^relance\d$/.test(kind) && doc.type === 'facture' && data;
    const t = computeTotals(doc, company);
    const cur = doc.currency || company.currency || 'DT';
    const solde = relance ? invoiceBalance(doc, data, company) : null, deduction = solde ? deductionDite(solde, doc, cur, en) : '';
    // Payée en partie : le modèle d'origine laisse la place à celui du solde ; un modèle que la personne a réécrit reste le sien,
    // et une phrase après la salutation dit ce qui est déduit (comme un chèque revenu impayé, `avecImpaye`).
    let origine = modelesParDefaut(company || {}, en)[kind], modeleRelance = modeleMail(company, kind, en);
    const sien = !origine || modeleRelance.body !== origine.body;
    if (deduction && !sien) { origine = { subject: origine.subject, body: (en ? MODELES_SOLDE_EN : MODELES_SOLDE)[kind] || origine.body }; modeleRelance = { subject: modeleRelance.subject, body: origine.body }; }
    const tpl = relance && !(doc.reminders || []).length ? sansRappelsInventes(modeleRelance, origine) : modeleRelance;
    const du = solde ? solde.remaining : (doc.type === 'devis' ? t.totalTTC : t.netToPay);
    const honoraires = modelesParDefaut(company || {}, en).facture !== (en ? DEFAULT_EMAIL_TEMPLATES_EN : DEFAULT_EMAIL_TEMPLATES).facture;
    const vars = {
      numero: (relance ? numeroPourLeClient(doc, data) : doc.number) || 'brouillon', objet: doc.subject || '', client: (client || {}).name || '', societe: company.name,
      montant: money(du, cur, undefined, en ? 'en' : 'fr'), echeance: fmtDateLangue(doc.dueDate, en ? 'en' : 'fr'), reference: doc.creditOfNumber || doc.reference || '',
      total: money(t.netToPay, cur, undefined, en ? 'en' : 'fr'), deduction, piece: en ? (honoraires ? 'fee note' : 'invoice') : (honoraires ? 'note d\'honoraires' : 'facture'),
      ...(extra || {})
    };
    const modele = s => sansEcheanceVide(doc, vars)(sansObjetVide(vars)(s));
    let corps = fillTemplate(modele(tpl.body), vars);
    if (deduction && sien) {
      const phrase = fillTemplate(en ? '{deduction}, {montant} remains due on {piece} {numero} of {total}.' : '{deduction}, il reste {montant} à régler sur la {piece} {numero} de {total}.', vars).replace(/^\p{L}/u, x => x.toUpperCase());
      const i = corps.indexOf('\n\n');
      corps = i < 0 ? `${phrase}\n\n${corps}` : `${corps.slice(0, i)}\n\n${phrase}${corps.slice(i)}`;
    }
    return { to: destinatairesPour(client, kind).to, subject: fillTemplate(modele(tpl.subject), vars), body: relance ? avecImpaye(corps, doc, cur, en) : corps };
  }
  // (1.359.1) « Malgré nos précédents rappels » (et « Second reminder ») racontent des rappels qui n'ont pas eu lieu quand la
  // facture n'a encore jamais été relancée : le modèle d'origine les tait alors, comme la relance groupée. Depuis le 23/12/2026,
  // le ton proposé suit les messages envoyés (`tonRelance`) ; ce filet reste pour qui choisit lui-même un ton plus ferme.
  // Un modèle réécrit par la personne reste le sien, mot pour mot.
  function sansRappelsInventes(tpl, origine) {
    if (!origine || tpl.body !== origine.body) return tpl;
    const maj = (m, c) => c.toUpperCase();
    return {
      subject: tpl.subject === origine.subject ? String(tpl.subject).replace(/^Second reminder\b/, 'Reminder') : tpl.subject,
      body: String(tpl.body).replace(/Malgré nos précédents rappels, (\p{L})/u, maj).replace(/Despite our previous reminders, (\p{L})/u, maj)
    };
  }
  // (1.359.0, bout en bout 21) Une relance après un chèque ou un effet revenu impayé le dit d'abord : c'est le fait que le
  // client doit lire (il croit peut-être avoir payé). La phrase s'ajoute en paragraphe après la salutation : le modèle, que
  // la personne a pu écrire elle-même, ne se réécrit pas. Le dernier rejet seulement, avec le paiement qu'il annule.
  function avecImpaye(corps, doc, cur, en) {
    const rj = (doc.payments || []).filter(estRejet).sort((a, b) => String(a.date).localeCompare(String(b.date))).pop();
    if (!rj) return corps;
    const p = (doc.payments || []).find(x => x.id === rj.rejetDe) || {};
    const lang = en ? 'en' : 'fr';
    const ref = p.reference ? ` ${p.reference}` : '';
    const phrase = en
      ? `Your ${rj.method === 'traite' ? 'bill of exchange' : rj.method === 'cheque' ? 'cheque' : 'payment'}${ref} of ${fmtDateLangue(p.date, 'en')} (${money(-rj.amount, cur, undefined, lang)}) was returned unpaid on ${fmtDateLangue(rj.date, 'en')}.`
      : `Votre ${rj.method === 'traite' ? 'effet' : rj.method === 'cheque' ? 'chèque' : 'paiement'}${ref} du ${fmtDate(p.date)} (${money(-rj.amount, cur, undefined, lang)}) nous est revenu impayé le ${fmtDate(rj.date)}.`;
    const i = String(corps).indexOf('\n\n');
    return i < 0 ? `${phrase}\n\n${corps}` : `${corps.slice(0, i)}\n\n${phrase}${corps.slice(i)}`;
  }

  // L'objet d'une pièce est FACULTATIF, et le modèle l'écrivait quand même : « notre devis DEV-2026-001
  // (1 011,500 DT TTC) concernant : . » partait chez le client, et « Notre devis DEV-2026-001 — » en
  // objet d'une relance (10.14.0, vu en faisant le premier envoi d'une entreprise neuve). Quand l'objet
  // est vide, on retire la proposition qui le porte — dans le MODÈLE, avant de le remplir : un texte que
  // la personne a écrit elle-même ne se réécrit jamais, et un « concernant : » qu'elle aurait tapé en
  // dehors de `{objet}` reste le sien. Un `{objet}` posé ailleurs dans un modèle personnel devient vide,
  // comme avant.
  function sansObjetVide(vars) {
    const vide = !String((vars && vars.objet) || '').trim();
    return s => !vide ? s : String(s || '')
      .replace(/,?[ \t]*(?:reprenant votre demande[ \t]+)?concernant[ \t]*:[ \t]*\{objet\}/g, '')
      .replace(/[ \t]*for:[ \t]*\{objet\}/g, '')
      .replace(/[ \t]*—[ \t]*\{objet\}/g, '');
  }
  // (1.390.422) L'échéance aussi peut manquer : une facture sans date partait « à régler avant le . », un devis « valable jusqu'au . ».
  // Datée du jour même, la facture dit « à réception », comme sa pièce imprimée.
  function sansEcheanceVide(doc, vars) {
    const vide = !String((vars && vars.echeance) || '').trim();
    const aReception = !vide && doc.type === 'facture' && doc.dueDate === doc.date;
    if (!vide && !aReception) return s => s;
    const facture = s => String(s || '')
      .replace(/,?[ \t]*à régler avant le[ \t]*\{echeance\}/g, aReception ? ', à régler à réception' : '')
      .replace(/,?[ \t]*due by[ \t]*\{echeance\}/g, aReception ? ', payable on receipt' : '');
    return s => aReception ? facture(s) : facture(s)
      .replace(/[ \t]*\n?(?:Il|Elle) est valable jusqu['’]au[ \t]*\{echeance\}[ \t]*\./g, '')
      .replace(/[ \t]*\n?It is valid until[ \t]*\{echeance\}[ \t]*\./g, '');
  }

  // ---------- WhatsApp (10.15.0, H2 de l'étude Hesabi) ----------
  // Le canal réel en Tunisie. WhatsApp veut le numéro au format international, sans « + » ni espace
  // (21698123456) : un numéro tunisien s'écrit de huit chiffres, on lui met l'indicatif ; un numéro
  // étranger se tape avec le sien (+33…, 0033…) — sans lui on ne devine pas le pays, on le DIT.
  // Un fixe tunisien commence par 7 et n'a en général pas WhatsApp : on le signale sans refuser
  // (un standard peut avoir WhatsApp Business) — À VÉRIFIER avec le client.
  function numeroWhatsApp(tel) {
    const brut = String(tel == null ? '' : tel).trim();
    if (!brut) return { ok: false, vide: true, motif: 'aucun numéro de téléphone' };
    let v = brut.replace(/[\s().\-/]/g, '');
    if (!/^\+?\d+$/.test(v)) return { ok: false, motif: `« ${brut} » n'est pas un numéro que WhatsApp reconnaît : huit chiffres pour la Tunisie, ou l'indicatif du pays devant (+33…)` };
    if (/^\+/.test(v)) v = v.slice(1);
    else if (/^00/.test(v)) v = v.slice(2);
    else if (/^\d{8}$/.test(v)) v = '216' + v;
    // (1.390.469) Un chiffre oublié n'est pas un numéro d'ailleurs : on le dit, au lieu de demander l'indicatif d'un pays.
    else if (/^\d{1,7}$/.test(v)) return { ok: false, motif: `« ${brut} » est trop court : un numéro tunisien a huit chiffres` };
    // Sans « + » ni « 00 », seul un numéro tunisien se reconnaît : « 06 12 34 56 78 » est un numéro
    // national d'un AUTRE pays, et l'envoyer tel quel ouvrirait une conversation avec personne.
    else if (/^216/.test(v) && v.length !== 11) return { ok: false, motif: `« ${brut} » : un numéro tunisien a huit chiffres après l'indicatif 216` };
    else if (!/^216\d{8}$/.test(v)) return { ok: false, motif: `« ${brut} » : ajoute l'indicatif du pays devant (+33…, 00216…) — sans lui, on ne sait pas à qui il appartient` };
    if (!/^\d{8,15}$/.test(v)) return { ok: false, motif: `« ${brut} » n'est pas un numéro que WhatsApp reconnaît : huit chiffres pour la Tunisie, ou l'indicatif du pays devant (+33…)` };
    if (/^216/.test(v) && v.length !== 11) return { ok: false, motif: `« ${brut} » : un numéro tunisien a huit chiffres après l'indicatif 216` };
    return { ok: true, numero: v, fixe: /^2167/.test(v) };
  }

  // ---------- montant en lettres (français) ----------

  const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix',
    'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  const TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

  // « Quatre-vingts » et « deux cents » ne prennent leur s qu'en FIN de nombre (10.14.1, MR-08) : devant
  // « mille », adjectif numéral, ils restent au singulier — « quatre-vingt mille », « deux cent mille ».
  // Devant « million » et « milliard », qui sont des noms, ils le gardent. `fin` le dit.
  function below100(n, fin = true) {
    if (n < 20) return UNITS[n];
    const t = Math.floor(n / 10), u = n % 10;
    if (t === 7 || t === 9) {
      const rest = UNITS[10 + u];
      return TENS[t] + (u === 1 && t === 7 ? ' et ' : '-') + rest;
    }
    if (u === 0) return TENS[t] + (t === 8 && fin ? 's' : '');
    if (u === 1 && t !== 8) return TENS[t] + ' et un';
    return TENS[t] + '-' + UNITS[u];
  }

  function below1000(n, fin = true) {
    const h = Math.floor(n / 100), r = n % 100;
    let s = '';
    if (h === 1) s = 'cent';
    else if (h > 1) s = UNITS[h] + ' cent' + (r === 0 && fin ? 's' : '');
    if (r) s += (s ? ' ' : '') + below100(r, fin);
    return s;
  }

  function intToWords(n) {
    n = Math.floor(Math.abs(n));
    if (n === 0) return 'zéro';
    const parts = [];
    const scales = [[1e9, 'milliard', 'milliards'], [1e6, 'million', 'millions'], [1e3, 'mille', 'mille']];
    for (const [val, sing, plur] of scales) {
      if (n >= val) {
        const q = Math.floor(n / val);
        n %= val;
        if (val === 1e3 && q === 1) parts.push('mille');
        else parts.push(below1000(q, val !== 1e3) + ' ' + (q > 1 ? plur : sing));
      }
    }
    if (n) parts.push(below1000(n));
    return parts.join(' ');
  }

  // ---------- montant en lettres (anglais) ----------

  const UNITS_EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS_EN = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function below1000En(n) {
    const h = Math.floor(n / 100), r = n % 100;
    let s = h ? UNITS_EN[h] + ' hundred' : '';
    if (r) s += (s ? ' and ' : '') + (r < 20 ? UNITS_EN[r] : TENS_EN[Math.floor(r / 10)] + (r % 10 ? '-' + UNITS_EN[r % 10] : ''));
    return s;
  }
  function intToWordsEn(n) {
    n = Math.floor(Math.abs(n));
    if (n === 0) return 'zero';
    const parts = [];
    [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']].forEach(([val, name]) => { if (n >= val) { parts.push(below1000En(Math.floor(n / val)) + ' ' + name); n %= val; } });
    if (n) parts.push(below1000En(n));
    return parts.join(' ');
  }

  function amountToWords(amount, currency, lang) {
    const cur = currency || 'DT', en = lang === 'en', m0 = MONNAIES[cur === 'TND' ? 'DT' : cur];
    // [singulier, pluriel, sous-unité au singulier, au pluriel, combien elle en compte]
    const w = m0 ? [...m0[en ? 'en' : 'fr'].split('|'), 10 ** decimalsFor(cur)] : [cur, cur, en ? 'cent' : 'centime', en ? 'cents' : 'centimes', 100];
    // On compte en SOUS-UNITÉS entières (10.14.1) : arrondi au centime d'abord, puis séparé. Séparer
    // puis arrondir écrivait « cent dix-neuf euros et cent centimes » sous « 120,00 EUR ».
    const total = Math.round(round3(Math.abs(amount)) * w[4] * (1 + 4 * Number.EPSILON));
    const d = Math.floor(total / w[4]);
    const m = total - d * w[4];
    const words = en ? intToWordsEn : intToWords;
    // « Un million DE dinars », « deux milliards D'euros » : un nombre qui finit par million ou milliard
    // (des noms) se lie à l'unité par « de » ; « un million deux cent mille dinars », non.
    const unite = d > 1 ? w[1] : w[0];
    const de = !en && d >= 1e6 && d % 1e6 === 0 ? (/^[aeiouéè]/i.test(unite) ? 'd\'' : 'de ') : '';
    let s = words(d) + ' ' + de + unite;
    if (m) s += (en ? ' and ' : ' et ') + words(m) + ' ' + (m > 1 ? w[3] : w[2]);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // ---------- template HTML (aperçu + PDF) ----------

  const I18N = {
    fr: {
      devis: 'Devis', facture: 'Facture', avoir: 'Avoir', issuedF: 'Émise le', issued: 'Émis le', dueBy: 'À régler avant le', payOnReceipt: 'À régler à réception', validUntil: 'Valable jusqu\'au',
      deposit: 'Acompte', depositOf: '% du devis', depositAmountOf: 'TTC du devis', balance: 'Solde', balanceOf: 'du devis', afterQuote: 'Suite au devis', reference: 'Référence', cancels: 'Annule / rectifie',
      billedTo: 'Facturé à', preparedFor: 'Préparé pour', client: 'Client', deliverTo: 'Adresse de livraison', subject: 'Objet', designation: 'Désignation', qty: 'Qté', unitPrice: 'Prix unit. HT', vat: 'TVA', lineTotal: 'Total HT', lineDiscount: 'Remise', exportMention: 'Vente à l\'exportation : exonérée de TVA (art. 18 du code de la TVA), sans droit de timbre.',
      payment: 'Règlement', bank: 'Banque', rib: 'RIB', motif: 'Motif', creditText: (n, nom) => `Cet avoir vient en déduction de ${nom || 'la facture'} ${n}`, creditFreeText: 'Cet avoir n\'est rattaché à aucune facture : il est à valoir sur une prochaine facture, ou remboursé', conditions: 'Conditions', validText: d => `Devis valable jusqu'au ${d}.`,
      subtotal: 'Total HT', discount: 'Remise', netHT: 'Net HT', on: 'sur', stamp: 'Timbre fiscal', totalTTC: 'Total TTC', withholding: 'Retenue à la source', exoRS: (n, d) => `Exonéré de la retenue à la source${n ? ` — attestation n°\u00a0${n}` : ''}, valable jusqu'au ${d}.`, netToPay: 'Net à payer', creditAmount: 'Montant de l\'avoir',
      wordsInvoice: 'Arrêtée la présente facture à la somme de', wordsFees: 'Arrêtée la présente note d\'honoraires à la somme de', wordsCredit: 'Arrêté le présent avoir à la somme de', wordsQuote: 'Arrêté le présent devis à la somme de', wordsDoc: 'Arrêté le présent document à la somme de',
      approve: 'Bon pour accord', approveSub: 'Date, signature et cachet du client', stampSign: 'Cachet et signature', provider: 'Le prestataire', draft: 'Brouillon', paid: 'Payée', cancelled: 'Annulée', mf: 'MF', mfCin: 'MF / CIN', taxId: 'N° fiscal', rate: 'Taux',
      proforma: 'Facture proforma', commande: 'Bon de commande', livraison: 'Bon de livraison', contrat: 'Contrat de prestation',
      established: 'Établi le', orderedOn: 'Commandé le', deliveredOn: 'Livré le', signedOn: 'Signé le', from: 'Suite à', deliveryNotes: 'Bons de livraison', deliveryNote1: 'Bon de livraison',
      commandeFournisseur: 'Bon de commande', supplier: 'Fournisseur', wantedBy: 'Livraison souhaitée le', expectedOn: 'Livraison prévue le',
      demandePrix: 'Demande de prix', askedOn: 'Demandé le',
      demandePrixNote: 'Merci de nous indiquer vos prix unitaires hors taxes et votre délai de livraison pour ces articles.',
      supplierOrderNote: 'Merci de nous confirmer cette commande, ses prix et sa date de livraison. Toute livraison est accompagnée de son bon de livraison.',
      proformaNote: 'Document sans valeur comptable. Il ne remplace pas une facture et ne donne lieu à aucune déclaration de TVA.',
      orderNote: 'Bon de commande établi d\'après votre demande. Merci de nous le retourner daté et signé pour lancer l\'exécution.',
      deliveryNote: 'Marchandises et prestations livrées au client. À signer à la réception.',
      received: 'Reçu conforme', receivedSub: 'Date, nom et signature du réceptionnaire',
      orderApprove: 'Bon pour commande', contractClient: 'Le client', contractProvider: 'Le prestataire',
      contractSub: 'Lu et approuvé, date et signature', contractIntro: 'Entre les soussignés', totalNoTax: 'Total HT'
    },
    en: {
      devis: 'Quote', facture: 'Invoice', avoir: 'Credit note', issuedF: 'Issued on', issued: 'Issued on', dueBy: 'Due by', payOnReceipt: 'Payable on receipt', validUntil: 'Valid until',
      deposit: 'Deposit', depositOf: '% of quote', depositAmountOf: 'incl. VAT, of quote', balance: 'Balance', balanceOf: 'of quote', afterQuote: 'Following quote', reference: 'Reference', cancels: 'Cancels / corrects',
      billedTo: 'Billed to', preparedFor: 'Prepared for', client: 'Client', deliverTo: 'Delivery address', subject: 'Subject', designation: 'Description', qty: 'Qty', unitPrice: 'Unit price', vat: 'VAT', lineTotal: 'Total excl. VAT', lineDiscount: 'Disc.', exportMention: 'Export sale: exempt from VAT (art. 18 of the Tunisian VAT code), no stamp duty.',
      payment: 'Payment', bank: 'Bank', rib: 'Account (RIB)', motif: 'Reference', creditText: (n, nom) => `This credit note is deducted from ${nom || 'invoice'} ${n}`, creditFreeText: 'This credit note is not attached to any invoice: it may be applied to a future invoice, or refunded', conditions: 'Terms', validText: d => `This quote is valid until ${d}.`,
      subtotal: 'Subtotal excl. VAT', discount: 'Discount', netHT: 'Net excl. VAT', on: 'on', stamp: 'Stamp duty', stampDeclared: 'paid on declaration', totalTTC: 'Total incl. VAT', withholding: 'Withholding tax', exoRS: (n, d) => `Exempt from withholding tax${n ? ` — certificate no.\u00a0${n}` : ''}, valid until ${d}.`, netToPay: 'Amount due', creditAmount: 'Credit amount',
      wordsInvoice: 'Total amount in words:', wordsFees: 'Total amount in words:', wordsCredit: 'Total amount in words:', wordsQuote: 'Total amount in words:', wordsDoc: 'Total amount in words:',
      approve: 'Approved — signature', approveSub: 'Date, signature and stamp of the client', stampSign: 'Stamp and signature', provider: 'Provider', draft: 'Draft', paid: 'Paid', cancelled: 'Cancelled', mf: 'Tax ID', mfCin: 'Tax ID', taxId: 'Tax ID', rate: 'Rate',
      proforma: 'Proforma invoice', commande: 'Purchase order', livraison: 'Delivery note', contrat: 'Service agreement',
      established: 'Issued on', orderedOn: 'Ordered on', deliveredOn: 'Delivered on', signedOn: 'Signed on', from: 'Following', deliveryNotes: 'Delivery notes', deliveryNote1: 'Delivery note',
      commandeFournisseur: 'Purchase order', supplier: 'Supplier', wantedBy: 'Delivery requested by', expectedOn: 'Expected delivery',
      demandePrix: 'Request for quotation', askedOn: 'Requested on',
      demandePrixNote: 'Please send us your unit prices excluding tax and your delivery lead time for these items.',
      supplierOrderNote: 'Please confirm this order, its prices and its delivery date. Every delivery comes with its delivery note.',
      proformaNote: 'This document has no accounting value. It does not replace an invoice and is not subject to VAT reporting.',
      orderNote: 'Purchase order drawn up from your request. Please return it dated and signed so we can proceed.',
      deliveryNote: 'Goods and services delivered to the client. To be signed on receipt.',
      received: 'Received in good order', receivedSub: 'Date, name and signature of the recipient',
      orderApprove: 'Approved — order', contractClient: 'The client', contractProvider: 'The provider',
      contractSub: 'Read and approved, date and signature', contractIntro: 'Between the undersigned', totalNoTax: 'Total excl. VAT'
    }
  };

  function documentHtml(doc, client, company, opts) {
    // Le client de passage (une facture sans fiche) : le nom et l'identifiant tapés sur la pièce.
    // (1.390.392) La facture d'un ticket s'imprime au nom scellé sur elle ; l'avoir d'un ticket facturé, au nom de sa facture.
    const dt = estFactureDeTicket(doc) ? doc.duTicket : null, citee = doc && doc.type === 'avoir' ? doc.factureDuTicket : null;
    const surTicket = !!doc && doc.type === 'avoir' && (doc.lines || []).some(l => l && l.ligneTicket != null);
    if (dt && doc.client) client = doc.client;
    if (citee && citee.client) client = citee.client;
    if (!client && doc && doc.passage) client = { name: doc.passage.nom || (langueDe(doc, company) === 'en' ? 'Walk-in client' : 'Client de passage'), matricule: doc.passage.matricule || '' };
    ({ client, company } = identiteDeLaPiece(doc, client, company));
    opts = opts || {};
    const t = computeTotals(doc, company);
    const lang = (doc.lang || company.defaultLang) === 'en' ? 'en' : 'fr';
    const dateDite = iso => fmtDateLangue(iso, lang);
    const L = I18N[lang];
    // (1.387.71, issue 15 V-16) En français, le pourcentage prend son espace (insécable) : « Remise 5 % », comme à l'écran.
    const pc = lang === 'en' ? '%' : '\u00a0%';
    const cur = doc.currency || company.currency || 'DT';
    const dec = decimalsFor(cur);
    const fmt = n => money(n, null, dec, lang);
    // (1.387.74, issue 15 V-16) Un prix unitaire plus fin que la devise (850,555 € pour une devise à deux décimales)
    // s'imprimait arrondi (« 850,56 ») : 2 × 850,56 = 1 701,12 quand le total dit 1 701,11. Il s'imprime tel qu'il compte.
    const fmtPu = n => { const v = Number(n) || 0; let d = dec; while (d < 4 && Math.abs(Math.round(v * 10 ** d) / 10 ** d - v) > 1e-9) d++; return money(v, null, d, lang); };
    const isInvoice = doc.type === 'facture';
    const isCredit = doc.type === 'avoir';
    const isQuote = doc.type === 'devis';
    const isProforma = doc.type === 'proforma';
    const isOrder = doc.type === 'commande';
    // La commande qu'on passe à un fournisseur (brique 87) : elle s'imprime comme un bon de commande, pour lui.
    const isSupplierOrder = doc.type === 'commandeFournisseur';
    // Une demande de prix (brique 89) : les mêmes lignes, sans prix ; c'est au fournisseur de les donner.
    const isDemandePrix = isSupplierOrder && estDemandePrix(doc);
    const isDelivery = doc.type === 'livraison';
    const isContract = doc.type === 'contrat';
    // Le bon de livraison accompagne la marchandise : par défaut il ne porte aucun prix.
    const noPrices = (isDelivery && doc.hidePrices !== false) || isDemandePrix;
    const clauses = isContract ? clausesDuContrat(doc, company) : null;
    // Un contrat parti avec ses clauses en français garde aussi leurs titres : il se réimprime tel qu'il a été signé.
    const titreClause = (k, label) => (lang === 'en' && !(doc.status && doc.status !== 'brouillon' && resteEnFrancais(clauses[k])) ? CLAUSE_LABELS_EN[k] : label);
    // (1.390.397) « contrat » : ce que l'espace du client reçoit à la place du numéro du contrat (serveur/ventes/espace.ts).
    const dit = texte => dansSaLangue(texte, lang, !!(doc.recurringId || doc.contrat));
    // Le titre imprimé. Pour une profession libérale, « Facture » devient « Note d'honoraires » —
    // même pièce, même numéro, même valeur comptable, le nom que le client attend.
    // (1.390.392) Un ticket enregistré en PDF depuis le bureau s'intitulait « Facture TIC-2026-003 » : une fausse facture.
    const title = estTicket(doc) ? titreDePiece(doc, company, lang) : (doc.type === 'facture' && estLiberal(company))
      ? docLabel('facture', company, lang) : isDemandePrix ? L.demandePrix : (L[doc.type] || 'Document');
    const cl = client || {};
    const ink = company.primaryColor || '#1b2430';
    const accent = company.accentColor || '#0f9d8f';
    const numberText = doc.number || L.draft;
    // (1.390.399, Skander) Un bon de livraison numéroté est « préparé » : c'est lui que le client signe, « BROUILLON » n'a rien à y faire.
    const provisoire = doc.status === 'brouillon' && !(doc.type === 'livraison' && doc.number);
    const stampKey = opts.stamp || ({ 'Payée': 'paid', 'Annulée': 'cancelled', 'Brouillon': 'draft' })[opts.stampText] || (opts.stampText ? 'custom' : (!isQuote && !isContract && provisoire ? 'draft' : null));
    const stampText = stampKey === 'custom' ? opts.stampText : (stampKey ? L[stampKey] : '');
    const multiVat = Object.keys(t.vatByRate).length > 1;
    // La colonne TVA (7.22.0). Elle tombe quand l'entreprise n'est pas assujettie — mais JAMAIS
    // quand la pièce en porte : une facture émise sous le régime réel garde sa colonne pour
    // toujours, même si l'entreprise passe au forfaitaire l'année suivante. Une pièce émise ne se
    // réécrit pas (règle 7.1.0), et le PDF chez le client ferait foi contre nous.
    const coTva = regimePourPiece(doc, company);
    const showVat = assujettiTVA(coTva) || t.totalVAT > 0;
    const mentionSansTva = showVat ? '' : mentionTVA(coTva, lang);
    // L'exonération de retenue de l'entreprise (10.15.0, H7), sur une facture qui n'en porte aucune.
    const exoRS = mentionExonerationRS(doc, company);
    const declare = mentionTimbre(doc, company, t.stamp);
    const pct = n => String(n).replace('.', lang === 'en' ? '.' : ',');
    const foreign = cur !== (company.currency || 'DT') && Number(doc.exchangeRate) > 0;

    // teinte claire dérivée de l'accent (mélange avec du blanc)
    const hex = accent.replace('#', '');
    const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    const tint = (a) => `rgba(${r}, ${g}, ${b}, ${a})`;

    // (1.155.0) Une colonne « Remise » quand une ligne a la sienne ; une ligne de titre ouvre une section et porte son
    // sous-total HT (maquette de la facture, « Lignes de titre et sous-totaux par section »).
    // (maquette des Réglages, 14/12/2026) L'habit de l'imprimé : la mise en page, la police, la place du logo, la colonne
    // Remise cachée. Rien n'y change un montant ; absents, la pièce est celle d'avant (Moderne, Nette, logo à gauche).
    const modele = ['classique', 'sobre'].includes(company.modeleFacture) ? company.modeleFacture : 'moderne';
    const police = ['elegante', 'bureau'].includes(company.policeFacture) ? company.policeFacture : 'nette';
    const logoPos = company.logo && ['centre', 'droite'].includes(company.logoPosition) ? company.logoPosition : 'gauche';
    const nomSousLogo = !(company.logo && company.logoPorteNom === true);
    const remiseCachee = company.masquerColonneRemise === true;
    const poses = htmlDesPoses(company);
    const habit = (modele !== 'moderne' ? ' m-' + modele : '') + (police !== 'nette' ? ' p-' + police : '') + (logoPos !== 'gauche' ? ' lg-' + logoPos : '');
    const remiseDesLignes = !noPrices && t.lines.some(l => !l.titre && Number(l.discount) > 0);
    const remiseLigne = remiseDesLignes && !remiseCachee;
    const sousTotaux = t.lines.some(l => l.titre) ? sousTotauxDeSections(doc, company) : {};
    const nbCols = 2 + (noPrices ? 0 : 2 + (showVat ? 1 : 0) + (remiseLigne ? 1 : 0));
    // (1.390.210, revue du 30/11, FISC-8) Quand seules certaines lignes portent la FODEC, l'imprimé dit lesquelles.
    const fodecPartielle = !!t.fodec && t.lines.some(l => !l.titre && l.fodec !== true);
    const linesHtml = t.lines.map((l, i) => l.titre ? `
      <tr class="titre">
        <td colspan="${nbCols - (noPrices ? 0 : 1)}"><div class="lbl">${escapeHtml(dit(l.label))}</div></td>
        ${noPrices ? '' : `<td class="r num strong">${fmt(sousTotaux[i] || 0)}</td>`}
      </tr>` : `
      <tr>
        <td>
          <div class="lbl">${escapeHtml(dit(l.label))}${fodecPartielle && l.fodec === true ? ' <span class="dim">· FODEC</span>' : ''}</div>
          ${l.description ? `<div class="desc">${nl2br(dit(l.description))}</div>` : ''}${remiseDesLignes && remiseCachee && Number(l.discount) > 0 ? `<div class="desc">${L.lineDiscount} ${pct(Number(l.discount))}${pc}</div>` : ''}
        </td>
        <td class="r num">${escapeHtml(String(l.qty).replace('.', lang === 'en' ? '.' : ','))}${l.unit ? `<span class="unit"> ${escapeHtml(lang === 'en' ? uniteAnglaise(l.qty, l.unit) : l.unit === 'u' ? 'u' : uniteAccordee(l.qty, l.unit))}</span>` : ''}</td>
        ${noPrices ? '' : `<td class="r num">${fmtPu(l.unitPrice)}</td>
        ${remiseLigne ? `<td class="r num dim">${Number(l.discount) > 0 ? pct(Number(l.discount)) + '%' : '—'}</td>` : ''}
        ${showVat ? `<td class="r num dim">${l.vatRate}${pc}</td>` : ''}
        ${dt ? `<td class="r num">${fmt(prixUnitaireTtc({ ...l, discount: 0 }, l.brut))}</td><td class="r num strong">${fmt(l.ttc)}</td>` : `<td class="r num strong">${fmt(l.ht)}</td>`}`}
      </tr>`).join('');
    // (1.390.392) La facture d'un ticket compte comme lui, prix d'étiquette d'abord : ses lignes et sa remise se lisent en TTC. En HT, la
    // somme des lignes imprimées et le total diffèrent d'un millime.
    const rt = dt ? reglementsDeLaFacture(doc, company) : null;
    const dtLignes = !dt ? '' : `<tr><td>Total des articles, TTC</td><td class="r num">${fmt(t.lines.reduce((s, l) => s + l.ttc, 0))}</td></tr>
          ${t.discount ? `<tr><td>${L.discount} ${pct(t.discountRate)}${pc}</td><td class="r num">− ${fmt(remiseTtc(t))}</td></tr><tr><td>${L.totalTTC}</td><td class="r num">${fmt(round3(t.netHT + t.totalVAT))}</td></tr>` : ''}
          <tr><td class="dim">dont HT</td><td class="r num dim">${fmt(t.netHT)}</td></tr>`;
    // Le total de la facture, moins ce qui a déjà été payé avec le ticket, moins le timbre : il ne reste rien, ou ce que le client doit encore.
    const dtReste = !dt ? '' : `<table class="totals regle">${!(rt.paye > 0) ? '' : `<tr><td>Déjà réglé${rt.payeLe ? ` le ${dateDite(rt.payeLe)}` : ''}${rt.modes.length ? ` <span class="dim">(${escapeHtml(rt.modes.join(', '))})</span>` : ''}</td><td class="r num">− ${fmt(rt.paye)}</td></tr>`}
          ${rt.deduit > 0 ? `<tr><td>Articles rendus, déduits</td><td class="r num">− ${fmt(rt.deduit)}</td></tr>` : ''}
          ${rt.timbre ? `<tr><td>Timbre réglé le ${dateDite(rt.timbrePaye.date)} <span class="dim">(${escapeHtml(nomDuMode(rt.timbrePaye.method).toLowerCase())})</span></td><td class="r num">− ${fmt(rt.timbre)}</td></tr>` : ''}
          <tr class="sub"><td><b>Reste à payer</b></td><td class="r num"><b>${fmt(rt.reste)}</b></td></tr></table>`;

    // 10.12.0 — un délai de 0 jour : « À régler avant le 24/09 » sous « Émise le 24/09 » se lit
    // comme un délai impossible. La mention d'usage est « à réception », et c'est la même date.
    // 10.14.1 (S-05) — et elle se lit dans le MÊME cadre que la date : deux cadres côte à côte,
    // « Émise le 24/09 » et « À régler : à réception », disaient deux fois la même chose, et le
    // second faisait chercher une seconde date qui n'existait pas.
    const aReception = d => !!(d.dueDate && d.dueDate === d.date);
    const dueCard = d => aReception(d) || !d.dueDate ? null : [L.dueBy, dateDite(d.dueDate)];
    const metaItems = dt ? [
      [L.issuedF, dateDite(doc.date)],
      ['Vente du', dateDite(dt.date), `ticket ${dt.number}${dt.numeroPoste ? ` (imprimé ${dt.numeroPoste})` : ''}`]
    ] : isInvoice ? [
      [L.issuedF, dateDite(doc.date), aReception(doc) ? L.payOnReceipt : ''],
      dueCard(doc),
      doc.deposit ? [L.deposit, doc.deposit.montant ? `${money(doc.deposit.montant, cur, undefined, lang)} ${L.depositAmountOf} ${doc.deposit.quoteNumber}` : `${pct(doc.deposit.percent)} ${L.depositOf} ${doc.deposit.quoteNumber}`] : (doc.settles ? [L.balance, `${L.balanceOf} ${doc.settles.quoteNumber}`] : (doc.fromQuoteNumber ? [L.afterQuote, doc.fromQuoteNumber] : null)),
      // Les bons de livraison qu'elle regroupe (brique 86) : le client rapproche la facture de ses bons signés.
      Array.isArray(doc.bonsLivraison) && doc.bonsLivraison.length
        ? [doc.bonsLivraison.length > 1 ? L.deliveryNotes : L.deliveryNote1, doc.bonsLivraison.map(b => b.number).filter(Boolean).join(', ')] : null,
      doc.reference ? [L.reference, doc.reference] : null
    ] : isCredit ? [
      [L.issued, dateDite(doc.date)],
      citee ? [L.cancels, `${docLabel('facture', company, lang)} ${citee.number}`, `ticket ${doc.creditOfNumber || ''}`.trim()]
        : doc.creditOfNumber ? [L.cancels, (surTicket ? titreDePiece({ type: 'facture', ticket: true }, company, lang) : docLabel('facture', company, lang)) + ' ' + doc.creditOfNumber] : null,
      doc.reference ? [L.reference, doc.reference] : null
    ] : isProforma ? [
      [L.established, dateDite(doc.date), aReception(doc) ? L.payOnReceipt : ''],
      doc.dueDate ? dueCard(doc) : null,
      doc.fromDocNumber ? [L.from, doc.fromDocNumber] : null,
      doc.reference ? [L.reference, doc.reference] : null
    ] : isOrder ? [
      [L.orderedOn, dateDite(doc.date)],
      doc.dueDate ? [L.expectedOn, dateDite(doc.dueDate)] : null,
      doc.fromDocNumber ? [L.from, doc.fromDocNumber] : null,
      doc.reference ? [L.reference, doc.reference] : null
    ] : isDelivery ? [
      [L.deliveredOn, dateDite(doc.date)],
      doc.fromDocNumber ? [L.from, doc.fromDocNumber] : null,
      doc.reference ? [L.reference, doc.reference] : null
    ] : isSupplierOrder ? [
      [isDemandePrix ? L.askedOn : L.orderedOn, dateDite(doc.date)],
      doc.dueDate ? [L.wantedBy, dateDite(doc.dueDate)] : null,
      // (1.390.422, constat 108) Le bon de commande cite la demande de prix à laquelle le fournisseur a répondu.
      !isDemandePrix && doc.demandeNumero ? [L.from, `${L.demandePrix} ${doc.demandeNumero}`] : null,
      doc.reference ? [L.reference, doc.reference] : null
    ] : isContract ? [
      [L.established, dateDite(doc.date)],
      doc.fromDocNumber ? [L.from, doc.fromDocNumber] : null,
      doc.reference ? [L.reference, doc.reference] : null
    ] : [
      [L.issued, dateDite(doc.date)],
      doc.dueDate ? [L.validUntil, dateDite(doc.dueDate)] : null,
      doc.reference ? [L.reference, doc.reference] : null
    ];
    // 10.12.0 — le taux s'écrivait à la française (« 3,350 DT ») au milieu d'un document anglais qui
    // écrit « 1,200.00 » : c'était le seul montant du modèle à oublier la langue de la pièce.
    if (foreign) metaItems.push([L.rate, `1 ${deviseEcrite(cur, lang)} = ${money(doc.exchangeRate, company.currency, null, lang)}`]);
    const meta = metaItems.filter(Boolean).map(([k, v, sous]) => `<div class="chip"><span class="ck">${escapeHtml(k)}</span><span class="cv">${escapeHtml(v)}</span>${sous ? `<span class="cs">${escapeHtml(sous)}</span>` : ''}</div>`).join('');

    // Sans TVA, la mention légale prend la PLACE de la ligne de TVA, là où le lecteur la cherche.
    // Une facture sans TVA et sans mention n'est pas une facture allégée, c'est une facture
    // incomplète — et c'est le client, ou son comptable, qui la refuse.
    // (1.155.0) Une vente à l'exportation dit sa mention à la place de la TVA (À VÉRIFIER : le libellé exact).
    const vatRows = doc.export === true ? `<tr><td colspan="2" class="dim">${escapeHtml(L.exportMention)}</td></tr>`
      : !showVat
      ? (mentionSansTva ? `<tr><td colspan="2" class="dim">${escapeHtml(mentionSansTva)}</td></tr>` : '')
      : multiVat ? Object.keys(t.vatByRate).sort((a, b) => a - b).map(rate =>
      `<tr><td>${L.vat} ${rate}${pc} <span class="dim">${L.on} ${fmt(t.vatByRate[rate].base)}</span></td><td class="r num">${fmt(t.vatByRate[rate].vat)}</td></tr>`).join('')
      : `<tr><td>${L.vat}</td><td class="r num">${fmt(t.totalVAT)}</td></tr>`;

    const contact = [company.phone, company.email, company.website].filter(Boolean).map(escapeHtml).join('<br>');
    // (issue 15 V-10) Un client à l'étranger a un numéro fiscal, pas un « MF / CIN » : il s'écrit tel quel.
    const livre = LIVRABLES.includes(doc.type) ? livraisonLue(doc.livraisonA) : null;
    const clientContact = [cl.contact ? escapeHtml(cl.contact) : '', cl.matricule ? (((paysEtranger(cl) || (cl.currency && normCurrency(cl.currency) !== normCurrency(company.currency || 'DT'))) && !matriculeBienForme(cl.matricule)) || numeroFiscalEtranger(cl.matricule) ? L.taxId : L.mfCin) + ' ' + escapeHtml(matriculeLisible(cl.matricule)) : '', cl.phone ? escapeHtml(cl.phone) : '', cl.email ? escapeHtml(cl.email) : ''].filter(Boolean).join('<br>');
    // Pied de page légal : le texte libre s'il est rempli, sinon composé du nom et du matricule
    // (1.390.388, Y8) Le slogan et le pied ont leur version anglaise ; vide, celle des pièces en français s'imprime.
    const enAnglais = (en, fr) => (lang === 'en' && String(en || '').trim()) || fr;
    const footerBase = enAnglais(company.footerEn, company.footer) || [company.name, company.matricule ? (lang === 'en' ? 'Tax ID ' : 'Matricule fiscal ') + matriculeLisible(company.matricule) : ''].filter(Boolean).join(' — ');
    // (1.387.74, issue 15 V-16) « Capital 1 000 DT » se coupait en deux lignes au pied : ses espaces ne se coupent plus.
    const legal = [footerBase, company.rc ? 'RC ' + company.rc : '', company.capital ? ((lang === 'en' ? 'Share capital ' : 'Capital ') + capitalAffiche(company.capital, company.currency, lang)).replace(/ /g, '\u00a0') : ''].filter(Boolean).join(' — ');
    const grandLabel = dt ? 'Total de la facture' : isInvoice || isProforma ? L.netToPay : isCredit ? L.creditAmount : L.totalTTC;
    const grandValue = isQuote || isOrder || isContract ? t.totalTTC : t.netToPay;
    const wordsIntro = isInvoice && !estTicket(doc) ? (estLiberal(company) ? L.wordsFees : L.wordsInvoice) : isCredit ? L.wordsCredit : isQuote ? L.wordsQuote : L.wordsDoc;
    // Un contrat porte un échéancier de prix, pas un montant à régler : la somme en toutes lettres n'y a pas sa place.
    const showWords = !isContract;
    // (1.390.171, V-9) La phrase PROPOSÉE par défaut (« Paiement par virement bancaire. ») ne s'imprime pas sans RIB : la
    // facture disait au client de virer sans dire où. Une phrase que l'entreprise a écrite elle-même s'imprime telle quelle
    // (une phrase de l'utilisateur se montre, elle ne se réécrit jamais) ; « Avant d'émettre » réclame le RIB.
    const termesBruts = lang === 'en' ? company.paymentTermsEn : company.paymentTerms;
    const termesParDefaut = String(termesBruts || '').trim() === (lang === 'en' ? DEFAULT_COMPANY.paymentTermsEn : DEFAULT_COMPANY.paymentTerms);
    const paymentTerms = termesParDefaut && !String(company.rib || '').trim() ? '' : termesBruts;
    const quoteTerms = lang === 'en' ? company.quoteTermsEn : company.quoteTerms;
    // Un IBAN porte des lettres : dans la police du texte, un B ne se lit pas comme un 8.
    const etrangere = pieceALEtranger(doc, cl, company);

    return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8">
<title>${title} ${escapeHtml(numberText)}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif; color: ${ink}; font-size: 9.5pt; line-height: 1.42; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 210mm; min-height: 296mm; padding: 0 0 12mm; position: relative; background: #fff; overflow: hidden; }
  /* une page par feuille : c'est paginate qui les fabrique, le navigateur ne coupe plus rien lui-même */
  .page + .page { break-before: page; page-break-before: always; }
  ${opts.preview ? 'html { zoom: ' + (opts.zoom || 0.5) + '; background: #e9edf1; } body { padding: 8mm 0; } .page { box-shadow: 0 4px 24px rgba(20,40,60,.12); margin: 0 auto; border-radius: 2mm; } .page + .page { margin-top: 8mm; }' : ''}

  .num { font-variant-numeric: tabular-nums; }
  .mono { font-family: "SF Mono", Menlo, Consolas, "Liberation Mono", monospace; font-size: 9pt; letter-spacing: .4px; }
  .dim { color: #8b95a3; }
  .strong { font-weight: 600; }
  .r { text-align: right; white-space: nowrap; }
  .k { font-size: 7pt; text-transform: uppercase; letter-spacing: 1.6px; color: ${accent}; font-weight: 700; }

  /* bandeau clair */
  .hero { background: linear-gradient(135deg, ${tint(.14)} 0%, ${tint(.05)} 60%, #fff 100%); padding: 10mm 18mm 8mm; position: relative; }
  .hero::after { content: ""; position: absolute; right: -30mm; top: -30mm; width: 90mm; height: 90mm; border-radius: 50%; background: ${tint(.08)}; }
  .hero > * { position: relative; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; }
  .brand .logo { max-height: 16mm; max-width: 52mm; display: block; margin-bottom: 2.5mm; }
  .brand .name { font-size: 12.5pt; font-weight: 700; letter-spacing: -.1px; }
  .brand .tag { font-size: 8.5pt; color: #6b7684; margin-top: .5mm; }
  .brand .addr { font-size: 8.5pt; color: #6b7684; margin-top: 2mm; line-height: 1.35; }
  .title { text-align: right; }
  .title .kind { font-size: 30pt; font-weight: 200; letter-spacing: -1px; line-height: 1; color: ${ink}; }
  .title .number { display: inline-block; margin-top: 3mm; background: #fff; color: ${accent}; font-weight: 700; font-size: 9.5pt; letter-spacing: .5px; padding: 1.6mm 3.5mm; border-radius: 99px; box-shadow: 0 1px 4px rgba(20,40,60,.08); }
  .chips { display: flex; gap: 3mm; margin-top: 5mm; flex-wrap: wrap; }
  .chip { background: #fff; border-radius: 3mm; padding: 2mm 3.5mm; box-shadow: 0 1px 4px rgba(20,40,60,.06); }
  .chip .ck { display: block; font-size: 7pt; color: #8b95a3; text-transform: uppercase; letter-spacing: 1.2px; font-weight: 600; }
  .chip .cv { display: block; font-size: 10pt; font-weight: 600; margin-top: .4mm; }
  .chip .cs { display: block; font-size: 7.5pt; font-weight: 700; margin-top: .6mm; color: ${accent}; }

  .inner { padding: 5mm 18mm 0; }

  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 12mm; }
  .party { padding-left: 4mm; border-left: .7mm solid ${tint(.55)}; }
  .party .k { margin-bottom: 1.5mm; display: block; }
  .party .pname { font-size: 11pt; font-weight: 700; margin-bottom: .8mm; }
  .party .addr { color: #4b5563; }
  .party .more { color: #8b95a3; font-size: 9pt; margin-top: 1mm; }
  .party .livre { margin-top: 4mm; }
  .party .livre .pname { font-size: 10pt; }

  table.lines { width: 100%; border-collapse: separate; border-spacing: 0; margin-top: 4mm; }
  table.lines thead th { font-size: 7pt; text-transform: uppercase; letter-spacing: 1.5px; color: #6b7684; font-weight: 700; text-align: left; padding: 2.4mm 3mm; background: ${tint(.09)}; }
  table.lines thead th:first-child { border-radius: 2.5mm 0 0 2.5mm; }
  table.lines thead th:last-child { border-radius: 0 2.5mm 2.5mm 0; }
  table.lines thead th.r { text-align: right; }
  table.lines tbody td { padding: 2mm 3mm; border-bottom: .2mm solid #eceff3; vertical-align: top; }
  table.lines tbody tr:last-child td { border-bottom: none; }
  table.lines .lbl { font-weight: 600; }
  table.lines tr.titre { break-after: avoid; page-break-after: avoid; }
  table.lines tr.titre td { background: ${tint(0.07)}; padding-top: 5px; padding-bottom: 5px; }
  table.lines tr.titre .lbl { font-weight: 700; text-transform: uppercase; letter-spacing: .04em; font-size: 8.5pt; }
  table.lines .desc { font-size: 8.8pt; color: #6b7684; margin-top: .6mm; line-height: 1.4; }
  table.lines .unit { color: #9aa3ae; font-size: 8.5pt; }

  .after { display: grid; grid-template-columns: ${noPrices ? '1fr' : '1fr 74mm'}; gap: 12mm; margin-top: 3mm; align-items: start; }
  .card { background: ${tint(.07)}; border-radius: 3.5mm; padding: 4mm 5mm; }
  table.totals { width: 100%; border-collapse: collapse; font-size: 9.4pt; }
  table.totals td { padding: .7mm 0; color: #4b5563; }
  table.totals td.r { color: ${ink}; }
  table.totals tr.sub td { border-top: .2mm solid ${tint(.35)}; padding-top: 1.6mm; font-weight: 600; }
  .grand { margin-top: 2mm; padding-top: 2.5mm; border-top: .3mm solid ${tint(.45)}; display: flex; justify-content: space-between; align-items: baseline; }
  .grand .gl { font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 1.4px; color: ${accent}; }
  .grand .gv { font-size: 17pt; font-weight: 700; letter-spacing: -.4px; }
  .grand .gv small { font-size: 8.5pt; color: ${accent}; margin-left: 1.2mm; letter-spacing: .8px; font-weight: 700; }
  .words { margin-top: 2.5mm; font-size: 8.2pt; color: #6b7684; line-height: 1.45; }
  .words strong { color: ${ink}; font-weight: 600; }

  .info { font-size: 9pt; color: #4b5563; }
  .info .k { margin-bottom: 1.5mm; display: block; }
  .info .row { display: flex; gap: 4mm; padding: .6mm 0; }
  .info .row span:first-child { color: #8b95a3; min-width: 16mm; }
  .info .terms { margin-top: 1.2mm; color: #6b7684; }
  .info + .info, .notes { margin-top: 5mm; }
  /* Les notes sont découpées ligne par ligne : c'est ce qui permet à paginate de les répartir sur
     plusieurs pages quand elles sont longues, au lieu de renoncer à toute la mise en page. */
  .notes { font-size: 9pt; color: #4b5563; line-height: 1.45; }
  .notes .n-l { min-height: 1.45em; white-space: pre-line; }

  .sign { display: flex; justify-content: ${isQuote || isOrder || isDelivery || isContract ? 'space-between' : 'flex-end'}; gap: 12mm; margin-top: 5mm; }
  /* clauses d'un contrat : de la lecture, pas un tableau — deux colonnes tiennent l'A4 sans rétrécir le texte */
  .clauses { column-count: 2; column-gap: 10mm; margin-top: 5mm; font-size: 8.5pt; color: #4b5563; line-height: 1.45; }
  .clauses .cl { break-inside: avoid; page-break-inside: avoid; margin-bottom: 3.5mm; }
  .clauses .cl-t { font-weight: 700; color: ${ink}; margin-bottom: .6mm; }
  .sign .s { width: 64mm; height: 15mm; border: .3mm dashed ${tint(.5)}; border-radius: 3.5mm; padding: 3mm 4mm; position: relative; }
  .sign .s small { display: block; color: #9aa3ae; font-size: 8pt; margin-top: .6mm; }
  /* (1.390.455) le cachet, la signature ou les deux, côte à côte ; l'encre se multiplie : le papier d'une photo ne fait pas de rectangle blanc */
  .sign .s .poses { position: absolute; right: 3mm; top: 0; bottom: 0; display: flex; align-items: center; gap: 2mm; }
  .sign .s .poses.dessus { display: grid; place-items: center; right: 5mm; } .sign .s .poses.dessus img { grid-area: 1 / 1; } .sign .s .poses.dessus img + img { max-width: 30mm; max-height: 9mm; transform: translate(12%, 18%); }
  .sign .s img { display: block; max-height: 12mm; max-width: 34mm; mix-blend-mode: multiply; }
  .sign .s.a-deux { width: 94mm; padding-right: 55mm; } .sign .s.a-deux img { max-width: 25mm; }
  .sign .s.a-cachet { width: 82mm; padding-right: 38mm; } .sign .s.a-cachet small, .sign .s.a-deux small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* (plateforme) Le tampon comme une encre (lot facture, 05/10/2026) : pâle, en travers du milieu de la page, il se
     multiplie avec ce qu'il couvre — un texte noir reste noir, le blanc prend sa couleur. Rien ne passe dessous. */
  .page { isolation: isolate; }
  .stamp { position: absolute; left: 50%; top: 150mm; transform: translate(-50%, -50%) rotate(-24deg); border: 1.4mm solid ${accent}; color: ${accent}; border-radius: 4mm; padding: 2mm 9mm; font-size: 52pt; font-weight: 800; letter-spacing: 3mm; text-transform: uppercase; white-space: nowrap; opacity: .16; mix-blend-mode: multiply; pointer-events: none; z-index: 2; }
  .stamp.draft { border-color: #6b7684; color: #6b7684; }

  .footer { position: absolute; left: 18mm; right: 18mm; bottom: 7mm; font-size: 7.6pt; color: #9aa3ae; display: flex; justify-content: space-between; gap: 6mm; border-top: .2mm solid #eceff3; padding-top: 2.5mm; }
  .footer .f-left { white-space: pre-line; }
  .footer .f-right { white-space: nowrap; text-align: right; }

  /* Pages suivantes : pas de bandeau d'en-tête (il appartient à la première), mais de quoi savoir de
     quel document et de quel client il s'agit si la feuille est lue seule. */
  .page.suite .inner { padding-top: 12mm; }
  .cont { display: flex; justify-content: space-between; align-items: baseline; gap: 6mm; padding-bottom: 2.5mm; margin-bottom: 4mm; border-bottom: .2mm solid #eceff3; }
  .cont .c-doc { font-size: 9.5pt; font-weight: 700; color: ${ink}; }
  .cont .c-cl { font-size: 8.5pt; color: #8b95a3; text-align: right; }

  /* documents longs : pas de ligne coupée entre deux pages, en-tête du tableau répété */
  table.lines thead { display: table-header-group; }
  table.lines tr, .after, .sign, .card, .parties { break-inside: avoid; page-break-inside: avoid; }

  /* mode compact (fitToPage) : marges resserrées quand le contenu dépasse d'un peu la page, même design */
  .page.compact .hero { padding: 8mm 18mm 6mm; }
  .page.compact .chips { margin-top: 4mm; }
  .page.compact .inner { padding-top: 4mm; }
  .page.compact .parties { gap: 10mm; }
  .page.compact .party .pname { margin-bottom: .4mm; }
  .page.compact table.lines { margin-top: 3mm; }
  .page.compact table.lines tbody td { padding: 1.4mm 3mm; }
  .page.compact .after { margin-top: 2mm; }
  .page.compact .card { padding: 3mm 5mm; }
  .page.compact .info + .info, .page.compact .notes { margin-top: 3mm; }
  .page.compact .words { margin-top: 1.8mm; }
  .page.compact .clauses { margin-top: 3.5mm; font-size: 8pt; }
  .page.compact .clauses .cl { margin-bottom: 2.6mm; }
  /* Un contrat porte un tableau de prix ET sept clauses ET deux cases de signature : quand il ne tient pas,
     on resserre les clauses d'un cran de plus plutôt que de déborder de quelques millimètres sur une page
     presque vide. Au-delà, il fait légitimement deux pages — un contrat de deux pages n'a rien d'anormal. */
  .page.compact.t-contrat .clauses { font-size: 7.6pt; column-gap: 8mm; line-height: 1.38; }
  .page.compact.t-contrat .clauses .cl { margin-bottom: 2.2mm; }
  .page.compact.t-contrat .card { padding: 3mm 4mm; }
  .page.compact.t-contrat .notes { margin-top: 2mm; }
  .page.compact .sign { margin-top: 3.5mm; }
  .page.compact .sign .s { height: 13mm; }
  /* (1.387.74, issue 15 V-16) Resserrée, la case de signature coupait le nom par son pointillé : moins de marge
     intérieure, le nom sur UNE ligne (coupé proprement s'il est long). Le libellé et sa consigne restent entiers. */
  .page.compact:not(.t-contrat) .sign .s { padding: 1.6mm 3.5mm; }
  .page.compact:not(.t-contrat) .sign .s small { font-size: 7.5pt; margin-top: .2mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* Seul le contrat a une légende longue (« Lu et approuvé, date et signature ») : sa case grandit pour
     ne pas déborder sur le pied de page. Les autres gardent une hauteur fixe, qui ne coûte rien en place. */
  .page.t-contrat .sign .s { height: auto; min-height: 15mm; }
  .page.compact.t-contrat .sign .s { height: auto; min-height: 13mm; }

  /* Second cran (dense) : il ne sert QUE s'il fait gagner une page entière — c'est paginate qui en
     décide. Resserrer un document qui fera deux pages de toute façon ne gagne rien et se lit moins bien. */
  .page.dense .hero { padding: 6mm 18mm 5mm; }
  .page.dense .brand .addr { line-height: 1.25; margin-top: 1.4mm; }
  .page.dense .chips { margin-top: 3mm; gap: 2.5mm; }
  .page.dense .chip { padding: 1.5mm 3mm; }
  .page.dense .inner { padding-top: 3mm; }
  .page.dense .parties { gap: 8mm; }
  .page.dense .party .addr, .page.dense .party .more { line-height: 1.3; }
  .page.compact .party .livre, .page.dense .party .livre { margin-top: 2.5mm; }
  .page.dense table.lines { margin-top: 2.5mm; }
  .page.dense table.lines thead th { padding: 1.8mm 3mm; }
  .page.dense table.lines tbody td { padding: 1.1mm 3mm; }
  .page.dense table.lines .desc { font-size: 8.2pt; line-height: 1.3; margin-top: .3mm; }
  .page.dense .after { margin-top: 1.5mm; }
  .page.dense .card { padding: 2.5mm 4mm; }
  .page.dense .words { margin-top: 1.4mm; }
  .page.dense .info + .info, .page.dense .notes { margin-top: 2.4mm; }
  .page.dense .sign { margin-top: 2.5mm; }
  .page.dense .sign .s { height: 11mm; }
  .page.dense .sign .s img { max-height: 9.5mm; } .page.dense .sign .s .poses.dessus img + img { max-height: 7.5mm; }
  .page.dense.t-contrat .sign .s { height: auto; min-height: 11mm; }
  /* (1.390.455) Quand la page a la place (« paginate » le mesure), le cachet s'imprime à une taille où il se lit. */
  .page.pose-large .sign .s { height: 26mm; } .page.pose-large.t-contrat .sign .s { height: auto; min-height: 26mm; }
  .page.pose-large .sign .s img { max-height: 21mm; max-width: 44mm; } .page.pose-large .sign .s .poses.dessus img + img { max-width: 38mm; max-height: 17mm; }
  .page.pose-large .sign .s.a-cachet { width: 92mm; padding-right: 50mm; } .page.pose-large .sign .s.a-cachet small, .page.pose-large .sign .s.a-deux small { white-space: normal; }
  .page.pose-large .sign .s.a-deux { width: 98mm; padding-right: 61mm; } .page.pose-large .sign .s.a-deux img { max-width: 27mm; }${declare ? `
  /* La mention du timbre (2,4 mm la ligne) prend sa hauteur sur les marges du total : la suite de la page ne descend pas. */
  table.totals tr.timbre td { vertical-align: top; }
  table.totals small { font-size: 8pt; color: #8b95a3; }
  table.totals .declare { display: block; width: 0; white-space: nowrap; font-size: 6.6pt; line-height: 2.4mm; color: #8b95a3; }
  .card.a-declare .grand { margin-top: 1.2mm; padding-top: 1.6mm; }
  .card.a-declare .words { margin-top: 1.8mm; }
  .page.compact .a-declare .words { margin-top: 1.1mm; }
  .page.dense .a-declare .words { margin-top: .7mm; }` : ''}${declare && declare.autorisation ? `
  /* (1.390.396) L'autorisation a sa ligne : 2,4 mm de plus à reprendre. Une facture de 19 lignes prenait une deuxième page. */
  table.totals tr.timbre td { padding-bottom: 0; }
  .card.a-declare { margin-bottom: -.5mm; }
  .card.a-declare .grand { margin-top: .9mm; padding-top: 1.2mm; }
  .card.a-declare .words { margin-top: 1.3mm; }
  .page.compact .card.a-declare { margin-bottom: -.7mm; }
  .page.compact .a-declare .words { margin-top: .8mm; }
  .page.dense .card.a-declare { margin-bottom: -.8mm; }
  .page.dense .a-declare .words { margin-top: .5mm; }` : ''}${habit ? `
  /* L'habit choisi dans Réglages › Modèle de facture. Les polices sont celles du poste qui imprime : rien ne se charge. */
  .page.p-elegante { font-family: Georgia, "Times New Roman", "Liberation Serif", serif; }
  .page.p-bureau { font-family: Arial, Helvetica, "Liberation Sans", sans-serif; }
  .page.lg-centre .logo-c { display: flex; justify-content: center; margin-bottom: 4mm; }
  .page.lg-centre .logo-c .logo { max-height: 16mm; max-width: 60mm; }
  .page.lg-droite .title .logo { max-height: 16mm; max-width: 52mm; display: block; margin: 0 0 3mm auto; }
  .page.m-classique .hero, .page.m-sobre .hero { background: #fff; }
  .page.m-classique .hero::after, .page.m-sobre .hero::after { display: none; }
  .page.m-classique .hero { border-bottom: .6mm solid ${accent}; }
  .page.m-classique .title .kind { font-size: 15pt; font-weight: 700; letter-spacing: 1.6mm; text-transform: uppercase; color: ${accent}; border: .4mm solid ${accent}; padding: 2mm 4mm; display: inline-block; }
  .page.m-classique .title .number, .page.m-sobre .title .number { box-shadow: none; padding: 0; background: none; border-radius: 0; display: block; }
  .page.m-classique .chip, .page.m-sobre .chip { box-shadow: none; border: .25mm solid #d5dbe1; border-radius: 1mm; }
  .page.m-classique table.lines { border-collapse: collapse; }
  .page.m-classique table.lines thead th { background: #f1f4f3; border: .25mm solid #cdd5d3; border-radius: 0; }
  .page.m-classique table.lines tbody td { border: .25mm solid #cdd5d3; }
  .page.m-classique .party { border-left: 0; border: .25mm solid #cdd5d3; padding: 3mm 4mm; }
  .page.m-classique .card { background: #fff; border: .4mm solid ${accent}; border-radius: 0; }
  .page.m-sobre .title .kind { font-weight: 300; letter-spacing: -.6mm; }
  .page.m-sobre .title .number { color: ${ink}; }
  .page.m-sobre table.lines thead th { background: none; border-bottom: .35mm solid ${ink}; border-radius: 0; padding-left: 0; }
  .page.m-sobre table.lines tbody td { padding-left: 0; }
  .page.m-sobre .party { border-left: 0; padding-left: 0; }
  .page.m-sobre .card { background: none; padding: 0; border-radius: 0; }
  .page.m-sobre .grand { border-top: .35mm solid ${ink}; }` : ''}${nomSousLogo ? '' : `
  .brand .name { display: none; }`}
</style></head>
<body><div class="page t-${escapeHtml(doc.type || 'devis')}${habit}">
  ${stampText ? `<div class="stamp${stampKey === 'draft' ? ' draft' : ''}">${escapeHtml(stampText)}</div>` : ''}
  <div class="hero">
    ${logoPos === 'centre' ? `<div class="logo-c"><img class="logo" src="${company.logo}" alt=""></div>` : ''}
    <div class="head">
      <div class="brand">
        ${company.logo && logoPos === 'gauche' ? `<img class="logo" src="${company.logo}" alt="">` : ''}
        <div class="name">${escapeHtml(company.name)}</div>
        ${enAnglais(company.taglineEn, company.tagline) ? `<div class="tag">${escapeHtml(enAnglais(company.taglineEn, company.tagline))}</div>` : ''}
        <div class="addr">${[company.address ? nl2br(company.address) : '', String(company.matricule || '').trim() ? `${L.mf} ${escapeHtml(matriculeLisible(company.matricule))}` : '', contact].filter(Boolean).join('<br>')}</div>
      </div>
      <div class="title">
        ${logoPos === 'droite' ? `<img class="logo" src="${company.logo}" alt="">` : ''}
        <div class="kind">${title}</div>
        <div class="number">${escapeHtml(numberText)}</div>
      </div>
    </div>
    <div class="chips">${meta}</div>
  </div>

  <div class="inner">
    <div class="parties">
      <div class="party">
        <span class="k">${isSupplierOrder ? L.supplier : isInvoice || isProforma ? L.billedTo : isCredit || isDelivery || isContract ? L.client : L.preparedFor}</span>
        <div class="pname">${escapeHtml(cl.name || (estTicket(doc) ? CLIENT_COMPTOIR : ''))}</div>
        ${adresseImprimee(cl) ? `<div class="addr">${nl2br(adresseImprimee(cl))}</div>` : ''}
        ${clientContact ? `<div class="more">${clientContact}</div>` : ''}
        ${livre ? `<div class="livre"><span class="k">${L.deliverTo}</span>${livre.nom ? `<div class="pname">${escapeHtml(livre.nom)}</div>` : ''}${livre.adresse ? `<div class="addr">${nl2br(livre.adresse)}</div>` : ''}${livre.contact ? `<div class="more">${escapeHtml(livre.contact)}</div>` : ''}</div>` : ''}
      </div>
      ${doc.subject ? `<div class="party"><span class="k">${L.subject}</span><div class="pname" style="font-weight:600;font-size:10.5pt">${escapeHtml(dit(doc.subject))}</div></div>` : ''}
    </div>

    <table class="lines">
      <thead><tr>
        <th>${L.designation}</th>
        <th class="r" style="width:16mm">${L.qty}</th>
        ${noPrices ? '' : `<th class="r" style="width:26mm">${L.unitPrice}</th>
        ${remiseLigne ? `<th class="r" style="width:14mm">${L.lineDiscount}</th>` : ''}
        ${showVat ? `<th class="r" style="width:12mm">${L.vat}</th>` : ''}${dt ? '<th class="r" style="width:24mm">Prix unit. TTC</th>' : ''}<th class="r" style="width:28mm">${dt ? L.totalTTC : L.lineTotal}</th>`}
      </tr></thead>
      <tbody>${linesHtml}</tbody>
    </table>

    <div class="after">
      <div>
        ${dt ? `
        <div class="info"><span class="k">${L.payment}</span>
          ${(dt.paiements || []).map(p => `<div class="row"><span>${escapeHtml(p.avoir ? `Article repris, avoir ${p.avoir}` : nomDuMode(p.mode))}${p.date ? `, le ${dateDite(p.date)}` : ''}</span><span class="num">${fmt(p.montant)}</span></div>`).join('')}
          ${rt.timbreDuTicket ? `<div class="terms">Timbre du ticket (${fmt(rt.timbreDuTicket)}) ${rt.reste ? 'compté sur le ticket, en plus de cette facture' : 'réglé au comptoir'}.</div>` : ''}
          ${rt.avoirs.map(a => `<div class="terms">Articles rendus : avoir ${escapeHtml(a.number)} du ${dateDite(a.date)}, ${fmt(a.net)}.</div>`).join('')}
          ${rt.reste ? `<div class="row"><span>Sur le compte du client</span><span class="num">${fmt(rt.reste)}</span></div>${company.bank ? `<div class="row"><span>${L.bank}</span><span>${escapeHtml(company.bank)}</span></div>` : ''}${lignesDuCompte(company, etrangere, L.rib).map(([k, v]) => `<div class="row"><span>${k}</span><span class="${etrangere ? 'num' : 'mono'}" style="white-space:nowrap">${escapeHtml(v)}</span></div>`).join('')}` : ''}
        </div>` : ''}
        ${isInvoice && !dt && (company.rib || company.bank || paymentTerms) ? `
        <div class="info"><span class="k">${L.payment}</span>
          ${company.bank ? `<div class="row"><span>${L.bank}</span><span>${escapeHtml(company.bank)}</span></div>` : ''}
          ${lignesDuCompte(company, etrangere, L.rib).map(([k, v]) => `<div class="row"><span>${k}</span><span class="${etrangere ? 'num' : 'mono'}" style="white-space:nowrap">${escapeHtml(v)}</span></div>`).join('')}
          ${doc.number ? `<div class="row"><span>${L.motif}</span><span>${escapeHtml(doc.number)}</span></div>` : ''}
          ${paymentTerms ? `<div class="terms">${nl2br(paymentTerms)}</div>` : ''}
        </div>` : ''}
        ${exoRS ? `<div class="info"><span class="k">${L.withholding}</span><div class="terms">${L.exoRS(escapeHtml(exoRS.numero || ''), dateDite(exoRS.au))}</div></div>` : ''}
        ${doc.ttn && doc.ttn.reference ? `<div class="info ttn"><span class="k">${lang === 'en' ? 'E-invoice' : 'Facture électronique'}</span><div style="display:flex;gap:3mm;align-items:center;margin-top:1mm">${doc.ttn.qr && typeof api.qrImage === 'function' ? api.qrImage(doc.ttn.qr) : ''}<div class="terms">${lang === 'en' ? 'Validated by TTN (El Fatoora)' : 'Validée par la TTN (El Fatoora)'}<br>${lang === 'en' ? 'Reference' : 'Référence'} <b>${escapeHtml(doc.ttn.reference)}</b></div></div></div>` : ''}
        ${isCredit ? `
        <div class="info"><span class="k">${L.avoir}</span>
          ${citee ? L.creditText(`${escapeHtml(citee.number)} (ticket ${escapeHtml(doc.creditOfNumber || '')})`) : surTicket && doc.creditOfNumber ? L.creditText(escapeHtml(doc.creditOfNumber), lang === 'en' ? 'receipt' : 'la vente du ticket') : doc.creditOfNumber ? L.creditText(escapeHtml(doc.creditOfNumber), estLiberal(company) ? (lang === 'en' ? 'fee note' : 'la note d\'honoraires') : '') : L.creditFreeText}${doc.creditReason ? ' — ' + escapeHtml(dit(doc.creditReason)) : ''}.
        </div>` : ''}
        ${isQuote && (doc.dueDate || String(quoteTerms || '').trim()) ? `
        <div class="info"><span class="k">${L.conditions}</span>
          ${doc.dueDate ? L.validText(dateDite(doc.dueDate)) : ''} ${escapeHtml(quoteTerms || '')}
        </div>` : ''}
        ${isProforma ? `
        <div class="info"><span class="k">${L.proforma}</span><div class="terms">${L.proformaNote}</div></div>
        ${company.rib || company.bank ? `<div class="info"><span class="k">${L.payment}</span>
          ${company.bank ? `<div class="row"><span>${L.bank}</span><span>${escapeHtml(company.bank)}</span></div>` : ''}
          ${lignesDuCompte(company, etrangere, L.rib).map(([k, v]) => `<div class="row"><span>${k}</span><span class="${etrangere ? 'num' : 'mono'}" style="white-space:nowrap">${escapeHtml(v)}</span></div>`).join('')}
        </div>` : ''}` : ''}
        ${isOrder ? `<div class="info"><span class="k">${L.commande}</span><div class="terms">${L.orderNote}</div></div>` : ''}
        ${isDelivery ? `<div class="info"><span class="k">${L.livraison}</span><div class="terms">${L.deliveryNote}</div></div>` : ''}
        ${isSupplierOrder ? `<div class="info"><span class="k">${isDemandePrix ? L.demandePrix : L.commandeFournisseur}</span><div class="terms">${isDemandePrix ? L.demandePrixNote : L.supplierOrderNote}</div></div>` : ''}
        ${doc.notes ? `<div class="notes">${String(doc.notes).split('\n').map(l => `<div class="n-l">${escapeHtml(l)}</div>`).join('')}</div>` : ''}
      </div>
      ${noPrices ? '' : `<div class="card${declare ? ' a-declare' : ''}">
        <table class="totals">
          ${dt ? dtLignes : `<tr><td>${L.subtotal}</td><td class="r num">${fmt(t.totalHT)}</td></tr>`}
          ${t.discount && !dt ? `<tr><td>${L.discount}${t.discountEnMontant ? '' : ` ${pct(t.discountRate)}${pc}`}${t.discountPartiel ? ` <span class="dim">${L.on} ${fmt(t.discountBase)}</span>` : ''}</td><td class="r num">− ${fmt(t.discount)}</td></tr><tr><td>${L.netHT}</td><td class="r num">${fmt(t.netHT)}</td></tr>` : ''}
          ${t.fodec ? `<tr><td>FODEC ${pct(t.fodecRate)}${pc}${t.fodecBase ? ` <span class="dim">${L.on} ${fmt(t.fodecBase)}</span>` : ''}</td><td class="r num">${fmt(t.fodec)}</td></tr>` : ''}
          ${vatRows}
          ${t.stamp ? `<tr${declare ? ' class="timbre"' : ''}><td>${L.stamp}${declare ? `${L.stampDeclared ? ` <small>${L.stampDeclared}</small>` : ''}<span class="declare">Droit de timbre payé sur déclaration${declare.autorisation ? `,<br>autorisation n° ${escapeHtml(declare.autorisation)}` : ''}</span>` : ''}</td><td class="r num">${fmt(t.stamp)}</td></tr>` : ''}
          ${t.withholding ? `<tr class="sub"><td>${L.totalTTC}</td><td class="r num">${fmt(t.totalTTC)}</td></tr><tr><td>${L.withholding} ${pct(t.withholdingRate)}${pc}${t.withholdingBase ? ` <span class="dim">${L.on} ${fmt(t.withholdingBase)}</span>` : ''}</td><td class="r num">− ${fmt(t.withholding)}</td></tr>` : ''}
        </table>
        <div class="grand"><span class="gl">${grandLabel}</span><span class="gv num">${fmt(grandValue)}<small>${escapeHtml(deviseEcrite(cur, lang))}</small></span></div>
        ${dtReste}
        ${showWords ? `<div class="words">${wordsIntro} <strong>${escapeHtml(amountToWords(grandValue, cur, lang).toLowerCase())}</strong>.</div>` : ''}
      </div>`}
    </div>

    ${isContract ? `<div class="clauses">
      ${CLAUSE_LABELS.filter(([k]) => (clauses[k] || '').trim()).map(([k, label], i) =>
        `<div class="cl"><div class="cl-t">${i + 1}. ${escapeHtml(titreClause(k, label))}</div><div class="cl-b">${nl2br(clauses[k])}</div></div>`).join('')}
    </div>` : ''}

    <div class="sign">
      ${isQuote ? `<div class="s"><span class="k">${L.approve}</span><small>${L.approveSub}</small></div>` : ''}
      ${isOrder ? `<div class="s"><span class="k">${L.orderApprove}</span><small>${L.approveSub}</small></div>` : ''}
      ${isDelivery ? `<div class="s"><span class="k">${L.received}</span><small>${L.receivedSub}</small></div>` : ''}
      ${isContract ? `<div class="s"><span class="k">${L.contractClient}</span><small>${escapeHtml(cl.name || '')} — ${L.contractSub}</small></div>` : ''}
      <div class="s${!poses ? '' : poses.includes('a-cote') ? ' a-deux' : ' a-cachet'}"><span class="k">${isQuote && ['commerce', 'restauration', 'artisanat'].includes(company.activity) ? (lang === 'en' ? 'The seller' : 'Le vendeur') : isQuote || isContract ? L.provider : L.stampSign}</span><small>${escapeHtml(company.name)}</small>${poses}</div>
    </div>
  </div>

  <div class="footer">
    <div class="f-left">${nl2br(legal)}</div>
    <div class="f-right">${title} ${escapeHtml(numberText)}</div>
  </div>
</div></body></html>`;
  }

  // À exécuter dans le document rendu (aperçu, fenêtre PDF) : si le contenu déborde de la page A4, passe en
  // mode compact (marges resserrées, même design) pour qu'un document de quatre ou cinq lignes tienne sur
  // une page. Renvoie true si le mode compact a été appliqué. Au-delà, le document fait légitimement deux pages.
  function fitToPage(d) {
    const page = d && d.querySelector && d.querySelector('.page');
    if (!page || page.classList.contains('compact')) return false;
    const probe = d.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;top:0;left:0;width:1px;height:296mm';
    page.appendChild(probe);
    let overflow = page.offsetHeight > probe.offsetHeight + 1;
    probe.remove();
    // Le pied de page est positionné en absolu : le contenu peut le chevaucher sans allonger la page.
    if (!overflow) {
      const foot = d.querySelector('.footer'), last = d.querySelector('.sign') || d.querySelector('.after');
      if (foot && last) overflow = last.getBoundingClientRect().bottom > foot.getBoundingClientRect().top;
    }
    if (overflow) page.classList.add('compact');
    return overflow;
  }

  // Distribue le document sur de VRAIES pages A4 : une <div class="page"> par feuille, chacune avec son
  // pied de page numéroté et, à partir de la deuxième, un bandeau qui rappelle le document et le client.
  //
  // Avant la 7.31.0 on laissait le navigateur découper un seul long bloc. Le pied de page, posé en
  // absolu à la fin de ce bloc, s'imprimait alors PAR-DESSUS les cases de signature ; la première page
  // n'en portait aucun (donc aucune mention légale) ; et un devis de neuf lignes finissait sur une
  // seconde page vide aux trois quarts. Mesuré, pas déduit : chromium + page.pdf.
  //
  // À exécuter dans le document rendu (aperçu, fenêtre PDF). AUTONOME : main.js la sérialise pour
  // l'exécuter dans la fenêtre PDF, elle ne peut donc appeler aucune autre fonction de ce fichier.
  // Renvoie le nombre de pages. Au moindre pépin, le document d'origine est restauré et on rend la
  // main au navigateur : on ne perd jamais une ligne d'une facture.
  function paginate(d) {
    const body = d && d.body;
    const depart = d && d.querySelector && d.querySelector('.page');
    if (!body || !depart || !depart.querySelector('.inner') || !depart.querySelector('.footer')) return 1;
    if (body.getAttribute('data-sf-pages')) return Number(body.getAttribute('data-sf-pages')) || 1;
    const secours = body.innerHTML;

    const sonde = d.createElement('div');
    sonde.style.cssText = 'position:absolute;visibility:hidden;top:0;left:0;width:1px;height:100mm';
    body.appendChild(sonde);
    const MM = sonde.offsetHeight / 100;
    sonde.remove();
    if (!(MM > 0)) return 1;
    const HAUT = 296 * MM;

    // Répartit le contenu de la page donnée sur autant de pages qu'il faut. Renvoie la liste des
    // pages, ou null si l'une déborde malgré tout (auquel cas l'appelant restaure l'original).
    function repartir(page) {
      const inner = page.querySelector('.inner');
      const footer = page.querySelector('.footer');
      const hero = page.querySelector('.hero');
      const stamp = page.querySelector('.stamp');
      // La bande basse réservée sur CHAQUE page : le pied lui-même, plus l'air qui le sépare du contenu.
      const UTILE = HAUT - (footer.offsetHeight + 10 * MM);
      const pages = [];
      const coquille = page.cloneNode(false);
      const titre = footer.querySelector('.f-right');
      const nomClient = page.querySelector('.party .pname');

      const bandeau = () => {
        const b = d.createElement('div');
        b.className = 'cont';
        const a = d.createElement('div'); a.className = 'c-doc'; a.textContent = titre ? titre.textContent : '';
        const c = d.createElement('div'); c.className = 'c-cl'; c.textContent = nomClient ? nomClient.textContent : '';
        b.appendChild(a); b.appendChild(c);
        return b;
      };
      const nouvelle = suite => {
        const p = coquille.cloneNode(false);
        if (suite) p.classList.add('suite');
        const zone = d.createElement('div');
        zone.className = 'inner';
        if (suite) zone.appendChild(bandeau());
        p.appendChild(zone);
        page.parentNode.insertBefore(p, page);
        const o = { el: p, zone, base: zone.children.length };
        pages.push(o);
        return o;
      };
      const tient = c => c.zone.offsetTop + c.zone.offsetHeight <= UTILE;
      // Vrai si la page portait déjà quelque chose avant le dernier élément posé : sans ce garde-fou,
      // un bloc plus haut qu'une page entière fabriquerait des pages vides à l'infini.
      const seul = c => c.zone.children.length <= c.base + 1;

      let cur = nouvelle(false);
      if (stamp) cur.el.insertBefore(stamp, cur.zone);
      if (hero) cur.el.insertBefore(hero, cur.zone);

      // Un bloc insécable : il descend entier plutôt que d'être coupé.
      const poser = el => {
        cur.zone.appendChild(el);
        if (!tient(cur) && !seul(cur)) {
          cur = nouvelle(true);
          cur.zone.appendChild(el);
        }
      };
      // Un bloc qu'on peut répartir morceau par morceau (les lignes d'un tableau, les clauses d'un
      // contrat) : on remplit la page, puis on repart avec un conteneur identique — donc l'en-tête
      // des colonnes se retrouve en tête de chaque page, là où on le cherche.
      const repandre = (el, dedans) => {
        const hote = dedans ? el.querySelector(dedans) : el;
        const morceaux = Array.prototype.slice.call(hote.children);
        const modele = el.cloneNode(true);
        const creux = dedans ? modele.querySelector(dedans) : modele;
        while (creux.firstChild) creux.removeChild(creux.firstChild);
        let boite = modele.cloneNode(true);
        let creux2 = dedans ? boite.querySelector(dedans) : boite;
        const neuve = () => {
          cur = nouvelle(true);
          boite = modele.cloneNode(true);
          creux2 = dedans ? boite.querySelector(dedans) : boite;
          cur.zone.appendChild(boite);
        };
        cur.zone.appendChild(boite);
        if (!tient(cur) && !seul(cur)) { boite.remove(); neuve(); }
        for (let i = 0; i < morceaux.length; i++) {
          creux2.appendChild(morceaux[i]);
          if (tient(cur)) continue;
          // Un morceau plus haut qu'une page entière : on le laisse déborder, le filet de sortie
          // tranchera. Attention, la condition porte sur la PAGE et pas sur le conteneur : un premier
          // morceau posé dans un conteneur neuf, sur une page déjà remplie, doit descendre.
          if (creux2.children.length === 1 && seul(cur)) continue;
          creux2.removeChild(morceaux[i]);
          // (1.388.63, MET2-8) Un titre de lot ne reste pas seul en bas de page : il descend avec sa
          // première ligne (« LOT 2 — MAÇONNERIE » au pied de la page 1, ses huit postes page 2).
          const avant = creux2.lastElementChild;
          const titreSeul = avant && avant.classList && avant.classList.contains('titre') && creux2.children.length > 1;
          if (titreSeul) creux2.removeChild(avant);
          neuve();
          if (titreSeul) creux2.appendChild(avant);
          creux2.appendChild(morceaux[i]);
        }
      };

      // Le bloc de fin (conditions, notes, totaux) est insécable : de longues notes le rendent plus
      // haut qu'une page, et plus rien ne tient nulle part. On sort alors la colonne de gauche du
      // bloc — ses paragraphes se répartissent — et la carte des totaux reste à sa place, à droite.
      const fin = inner.querySelector('.after');
      if (fin && fin.offsetHeight > UTILE) {
        const gauche = fin.firstElementChild;
        if (gauche && !gauche.classList.contains('card')) {
          while (gauche.firstElementChild) inner.insertBefore(gauche.firstElementChild, fin);
          gauche.remove();
          if (!fin.children.length) fin.remove();
          else fin.insertBefore(d.createElement('div'), fin.firstChild);
        }
      }

      const blocs = Array.prototype.slice.call(inner.children);
      for (let i = 0; i < blocs.length; i++) {
        const b = blocs[i];
        if (b.tagName === 'TABLE' && b.classList.contains('lines')) repandre(b, 'tbody');
        else if (b.classList.contains('clauses') || b.classList.contains('notes')) repandre(b, null);
        else poser(b);
        if (pages.length > 200) return null;
      }
      page.remove();
      // Filet : `overflow: hidden` masquerait un débordement au lieu de le montrer. Si une page
      // déborde malgré tout, on ne livre pas cette mise en page — mieux vaut le défaut d'hier qu'une
      // ligne invisible sur une facture.
      for (let i = 0; i < pages.length; i++) {
        if (pages[i].zone.offsetTop + pages[i].zone.offsetHeight > HAUT) return null;
      }
      // Le pied revient sur chaque page, numéroté. Il est posé en absolu : l'ajouter maintenant ne
      // change aucune mesure.
      for (let i = 0; i < pages.length; i++) {
        const f = footer.cloneNode(true);
        const droite = f.querySelector('.f-right');
        if (droite && pages.length > 1) droite.textContent = droite.textContent + ' — page ' + (i + 1) + ' sur ' + pages.length;
        pages[i].el.appendChild(f);
      }
      return pages;
    }

    const essai = classes => {
      body.innerHTML = secours;
      const p = d.querySelector('.page');
      p.classList.remove('compact', 'dense', 'pose-large');
      for (let i = 0; i < classes.length; i++) p.classList.add(classes[i]);
      return repartir(p);
    };

    // On rend la main au navigateur : il découpe moins bien, mais il ne perd jamais rien. On renvoie
    // le nombre de pages qu'il fera, pour que l'aperçu n'annonce pas « 1 page » sur un document long.
    const abandon = () => {
      body.innerHTML = secours;
      const p = d.querySelector('.page');
      return p ? Math.max(1, Math.ceil((p.offsetHeight - 2) / (297 * MM))) : 1;
    };

    try {
      // On applique le resserrement le plus LÉGER qui fasse gagner une page. Resserrer un document qui
      // fera deux pages de toute façon ne gagne rien et se lit moins bien (défaut de fitToPage seul).
      const niveaux = [[], ['compact'], ['compact', 'dense']];
      let meilleur = null;
      for (let i = 0; i < niveaux.length; i++) {
        const r = essai(niveaux[i]);
        if (!r) return abandon();
        if (!meilleur || r.length < meilleur.n) meilleur = { classes: niveaux[i], n: r.length };
        if (meilleur.n === 1) break;
      }
      // (1.390.455) Un cachet et une signature prennent leur vraie taille, tant que cela ne coûte pas une page.
      const large = d.querySelector('.sign .poses') ? essai(meilleur.classes.concat('pose-large')) : null;
      const final = large && large.length <= meilleur.n ? large : essai(meilleur.classes);
      if (!final) return abandon();
      body.setAttribute('data-sf-pages', String(final.length));
      return final.length;
    } catch (_) {
      return abandon();
    }
  }

  // La mise en page d'un aperçu, dans le même ordre que la fenêtre PDF de main.js : on resserre s'il
  // le faut, PUIS on découpe en vraies pages. Le resserrement final se lit sur le document une fois
  // `paginate` passé — c'est lui qui tranche, il peut retirer un resserrement qui ne gagnait rien.
  // (1.387.79) La mise en page se fait au zoom du PDF (1), jamais à celui de l'aperçu : à 50 % ou à 125 %, le texte ne
  // se coupe pas aux mêmes endroits, et la même facture se disait « 2 pages » dans la vignette et « 1 page (resserrée) »
  // dans le grand aperçu. Le zoom est remis tel qu'il était une fois les pages découpées.
  // (1.390.447) La page que reçoit le client passe par elle aussi : sans elle, dès huit lignes, le pied couvrait « Cachet et signature ».
  function mettreEnPage(docu) {
    const racine = docu && docu.documentElement;
    const zoomAvant = racine ? racine.style.zoom : '';
    if (racine) racine.style.zoom = '1';
    try {
      fitToPage(docu);
      const pages = paginate(docu);
      const p1 = docu.querySelector('.page');
      return { pages, compact: !!(p1 && p1.classList.contains('compact')) };
    } finally { if (racine) racine.style.zoom = zoomAvant; }
  }

  // ---------- unités de facturation ----------
  // Liste proposée dans les lignes de document et dans le catalogue. Elle couvre les métiers
  // courants ; une unité inhabituelle se saisit avec « Autre… » et rejoint ensuite la liste,
  // puisqu'on relit les unités déjà employées dans les données.
  const LINE_UNITS = [
    ['u', 'unité (u)'], ['h', 'heure (h)'], ['j', 'jour (j)'], ['demi-journée', 'demi-journée'],
    ['mois', 'mois'], ['an', 'année'], ['forfait', 'forfait'], ['intervention', 'intervention'],
    ['licence', 'licence'], ['abonnement', 'abonnement'], ['poste', 'poste'], ['lot', 'lot'],
    // (1.387.69, ENTACHATS-20) Les unités de la marchandise : un commerce ne vend ni « licence » ni « poste ».
    ['pièce', 'pièce'], ['carton', 'carton'], ['paquet', 'paquet'], ['sac', 'sac'], ['boîte', 'boîte'], ['bouteille', 'bouteille'],
    ['ml', 'mètre linéaire (ml)'], ['m²', 'mètre carré (m²)'], ['m³', 'mètre cube (m³)'],
    ['kg', 'kilogramme (kg)'], ['L', 'litre (L)'], ['km', 'kilomètre (km)'], ['page', 'page']
  ];
  // Celles qu'un métier d'articles (commerce, restauration, artisanat) lit en tête de liste.
  const UNITES_MARCHANDISE = ['u', 'pièce', 'carton', 'paquet', 'sac', 'boîte', 'bouteille', 'kg', 'L', 'lot'];
  // Unités déjà employées dans les documents et le catalogue, hors liste standard : elles restent
  // proposées d'une fois sur l'autre sans rien avoir à régler dans les paramètres.
  // Une quantité et son unité, accordées : « 29 postes », « 1 poste », « 3 kg », « 2 mois ». Une
  // abréviation (u, h, j, kg, m², ml, L…) ne prend jamais de « s » ; un mot déjà terminé par s, x ou z
  // non plus. Seul le nombre qui dépasse 1 (en valeur absolue) met le mot au pluriel, comme en français.
  // (1.390.400, Skander : « 24 u, j'aime pas ») « u » se lit mal : à l'écran, il s'écrit en toutes lettres. Le dossier garde « u »
  // (les listes, l'import, le fichier El Fatoora), et une pièce imprimée aussi : une facture déjà émise se réimprime telle quelle.
  const uniteDite = unite => { const u = String(unite == null ? '' : unite).trim(); return u === 'u' ? 'unité' : u; };
  function uniteAccordee(n, unite) {
    const u = uniteDite(unite);
    if (!u) return '';
    // Les abréviations de la liste sont celles dont le libellé porte la forme longue entre parenthèses.
    const abrev = LINE_UNITS.some(([code, lib]) => code === u && /\(/.test(lib));
    const connue = LINE_UNITS.some(([code]) => code === u);
    const mot = !abrev && (connue ? /^[a-zà-ÿ-]+$/.test(u) : /^[a-zà-ÿ][a-zà-ÿ-]{2,}$/.test(u)) && !/[sxz]$/.test(u);
    if (!mot || Math.abs(Number(n) || 0) < 2) return u;
    // (essai « stock », 14/12/2026) « 50 panneaus » : un mot en -eau, -au ou -eu prend un x (panneaux, tuyaux, jeux), un mot
    // en -al fait -aux (bocaux), sauf les exceptions d'usage (landaus, pneus, bleus, bals, festivals…).
    const pluriel = p => /^(demi|mi|semi)$/.test(p) ? p
      : /(eau|au|eu)$/.test(p) && !/^(landau|sarrau|bleu|pneu|émeu)$/.test(p) ? p + 'x'
        : /al$/.test(p) && !/^(bal|cal|carnaval|chacal|festival|récital|régal|cérémonial|choral|narval|pal)$/.test(p) ? p.slice(0, -2) + 'aux'
          : p + 's';
    return u.split('-').map(pluriel).join('-');
  }
  // (1.390.388, Y8) L'unité d'une ligne dans un document en anglais : celles de la liste, et leur mot entier. Elle se garde en
  // français dans le dossier (les listes, le fichier El Fatoora) ; une unité qu'on ne connaît pas s'imprime telle qu'écrite.
  const UNITES_EN = { u: 'unit', unite: 'unit', heure: 'hour', j: 'day', jour: 'day', 'demi-journee': 'half day', semaine: 'week', mois: 'month', an: 'year', annee: 'year',
    forfait: 'flat fee', intervention: 'service call', licence: 'licence', abonnement: 'subscription', poste: 'workstation', lot: 'lot', personne: 'person', seance: 'session',
    piece: 'piece', carton: 'carton', paquet: 'pack', sac: 'bag', boite: 'box', bouteille: 'bottle', ml: 'linear m', page: 'page' };
  function uniteAnglaise(n, unite) {
    const u = String(unite == null ? '' : unite).trim(), cle = plier(u), mot = UNITES_EN[cle] || UNITES_EN[cle.replace(/s$/, '')];
    if (!mot || Number(n) === 1 || / m$/.test(mot)) return mot || u;
    return mot === 'person' ? 'people' : mot === 'box' ? 'boxes' : mot + 's';
  }
  // (1.390.395, Y8) Les phrases que SkanFact écrit lui-même sur une pièce (l'objet et le motif d'un avoir, la ligne d'un
  // acompte, le mois d'une facture de contrat) se gardent en français dans le dossier, comme les unités : une pièce en anglais
  // les imprime en anglais. Ce qu'une personne a tapé ne se traduit jamais.
  const MOTIFS_AVOIR = [['Prestation non faite', 'Service not provided'], ['Remise accordée', 'Discount granted'], ['Retour de marchandise', 'Goods returned'], ['Erreur de prix', 'Pricing error'], ['Annulation totale', 'Full cancellation']];
  const MOIS_ANNEE = new RegExp(`(^|[^a-zà-ÿ])(${MONTHS_FR.join('|')})(?= \\d{4}(?!\\d))`, 'g');
  const PHRASES_EN = [
    [/^Avoir sur facture /, () => 'Credit note on invoice '],
    [/^Acompte de ([\d,]+) % sur le devis /, (m, n) => `Deposit of ${n.replace(',', '.')}% on quote `],
    [/^Acompte de ([\d\s,]+)([^\d\s]+) TTC sur le devis /, (m, n, cur) => `Deposit of ${money(Number(n.replace(/\s/g, '').replace(',', '.')), cur, null, 'en')} incl. VAT on quote `],
    [/^Acompte déjà facturé \(/, () => 'Deposit already invoiced ('],
    [/^Acomptes déjà facturés$/, () => 'Deposits already invoiced'],
    [/^Acompte déjà facturé$/, () => 'Deposit already invoiced'],
    [/ \(soumis à la FODEC\)$/, () => ' (subject to FODEC)'],
    [/^Contrat (?=\S*\d)/, () => 'Agreement '],
    [/^Cession : /, () => 'Sale of asset: '],
    [/^Maintenance : /, () => 'Maintenance: '],
    [/^N° de série (.+?)(?: · à partir du (\S+), à la fin de la garantie du constructeur)?\.$/, (m, n, jour) => `Serial no. ${n}${jour ? ` · from ${fmtDateLangue(String(jour).split('/').reverse().join('-'), 'en')}, when the manufacturer's warranty ends` : ''}.`]
  ];
  function dansSaLangue(texte, lang, contrat) {
    const t = String(texte == null ? '' : texte);
    if (lang !== 'en') return t;
    const motif = MOTIFS_AVOIR.find(([fr]) => fr === t.trim());
    if (motif) return motif[1];
    const dit = PHRASES_EN.reduce((s, [quoi, par]) => s.replace(quoi, par), t);
    return contrat ? dit.replace(MOIS_ANNEE, (m, avant, mois) => avant + MONTHS_EN[MONTHS_FR.indexOf(mois)]) : dit;
  }
  function usedUnits(data, extra) {
    const known = new Set(LINE_UNITS.map(u => u[0]));
    const out = [];
    const add = u => { u = (u || '').trim(); if (u && !known.has(u)) { known.add(u); out.push(u); } };
    (data && data.catalog || []).forEach(c => add(c.unit));
    // Une pièce en anglais écrit ses unités en anglais (« session », « package ») : elles ne se
    // proposent pas sur une pièce en français (1.390.49, DIR-24).
    (data && data.documents || []).forEach(d => { if (d.lang !== 'en') (d.lines || []).forEach(l => add(l.unit)); });
    (extra || []).forEach(add);
    return out.sort((a, b) => a.localeCompare(b, 'fr'));
  }

  // Taux de retenue à la source déjà employés et absents de la liste standard. Même principe que
  // `usedUnits` : un taux saisi une fois reste proposé partout ensuite, sans rien avoir à régler.
  // Sans ça, un taux libre saisi sur une facture disparaîtrait du menu de la suivante, et la fiche
  // du client le remettrait en silence à « par défaut » — c'est-à-dire changerait le montant.
  function usedWithholdingRates(data, extra) {
    const known = new Set(WITHHOLDING_RATES);
    const out = [];
    const add = r => {
      if (r === '' || r === null || r === undefined) return;
      const n = Number(r);
      if (!isFinite(n) || n <= 0 || known.has(n)) return;
      known.add(n); out.push(n);
    };
    const d = data || {};
    (d.documents || []).forEach(x => add(x.withholdingRate));
    (d.clients || []).forEach(x => add(x.withholdingRate));
    (d.suppliers || []).forEach(x => add(x.withholdingRate));
    achatsEtAvant(d).forEach(x => add(x.withholdingRate));
    (d.recurring || []).forEach(x => add(x.withholdingRate));
    add(d.company && d.company.defaultWithholdingRate);
    (extra || []).forEach(add);
    return out.sort((a, b) => a - b);
  }

  // ---------- dates saisies à la main ----------
  const pad2 = n => String(n).padStart(2, '0');
  function isRealDate(y, m, d) {
    if (!(y >= 1900 && y <= 2999) || !(m >= 1 && m <= 12) || !(d >= 1)) return false;
    return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
  }
  function fmtDateInput(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  }
  // Comprend ce que l'utilisateur tape : 12/03/2026, 12-3-26, 12032026, 12/03 (année en cours),
  // 12 (mois en cours), ou une date ISO collée. Renvoie '' si la date n'existe pas (31/02).
  // Le confort de frappe d'un champ date (10.15.0) : les barres s'écrivent toutes seules sur une suite
  // de chiffres (« 12032026 » → 12/03/2026), et celles qu'on TAPE se respectent. L'ancien masque
  // jetait les barres tapées et redécoupait les chiffres deux par deux : « 1/1/2026 », la façon la
  // plus naturelle d'écrire le premier janvier, devenait « 11/20/26 », puis « Date incomprise ». Vu à
  // la souris en saisissant une attestation ; un parcours qui pose la valeur ne passe jamais ici.
  // Rien d'autre que des chiffres et des barres : on ne touche pas (le départ du champ jugera).
  function masqueDate(v) {
    const txt = String(v == null ? '' : v);
    if (/[^\d/]/.test(txt)) return txt;
    const morceaux = txt.split('/');
    const segs = [];
    let cur = '';
    morceaux.forEach((m, i) => {
      for (const c of m) {
        if (segs.length < 2 && cur.length === 2) { segs.push(cur); cur = ''; }
        cur += c;
      }
      // Une barre tapée ferme le jour ou le mois en cours, même d'un seul chiffre.
      if (i < morceaux.length - 1 && segs.length < 2) { segs.push(cur); cur = ''; }
    });
    if (segs.length === 2) cur = cur.slice(0, 4);
    return segs.concat([cur]).join('/');
  }
  function parseDateInput(text, todayIso) {
    const s = String(text == null ? '' : text).trim();
    if (!s) return '';
    const ref = todayIso || today();   // date de référence pour les saisies partielles
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (iso) {
      const y = +iso[1], m = +iso[2], d = +iso[3];
      return isRealDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : '';
    }
    const digits = s.replace(/\D/g, '');
    let d, m, y;
    const parts = s.split(/[^\d]+/).filter(Boolean);
    if (parts.length >= 2) { d = +parts[0]; m = +parts[1]; y = parts.length > 2 ? +parts[2] : +ref.slice(0, 4); }
    else if (digits.length === 8) { d = +digits.slice(0, 2); m = +digits.slice(2, 4); y = +digits.slice(4); }
    else if (digits.length === 6) { d = +digits.slice(0, 2); m = +digits.slice(2, 4); y = 2000 + +digits.slice(4); }
    else if (digits.length === 4) { d = +digits.slice(0, 2); m = +digits.slice(2, 4); y = +ref.slice(0, 4); }
    else if (digits.length === 1 || digits.length === 2) { d = +digits; m = +ref.slice(5, 7); y = +ref.slice(0, 4); }
    else return '';
    if (y != null && y < 100) y += 2000;
    return isRealDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : '';
  }
  // Grille du mois pour le calendrier : six semaines de sept jours, lundi en tête.
  // Les jours débordant sur les mois voisins sont marqués `out` pour être affichés en gris.
  function monthMatrix(year, month) {
    const first = new Date(Date.UTC(year, month - 1, 1));
    const shift = (first.getUTCDay() + 6) % 7;          // lundi = 0
    const start = new Date(Date.UTC(year, month - 1, 1 - shift));
    const weeks = [];
    for (let w = 0; w < 6; w++) {
      const days = [];
      for (let i = 0; i < 7; i++) {
        const cur = new Date(start.getTime() + (w * 7 + i) * 86400000);
        const y = cur.getUTCFullYear(), m = cur.getUTCMonth() + 1, d = cur.getUTCDate();
        days.push({ iso: `${y}-${pad2(m)}-${pad2(d)}`, day: d, out: m !== month });
      }
      weeks.push(days);
    }
    return weeks;
  }

  // ---------- un client, un article : le modèle vierge (10.14.0) ----------
  // Un client ou un article naît en UN endroit : la fiche (`clientForm`, `catalogForm`), les
  // créations à la volée depuis une ligne (9.2.1) et l'import depuis un tableur partent du même
  // modèle. Écrit trois fois, un champ ajouté demain manquerait à l'un des trois.
  function clientVierge(extra) {
    return Object.assign({ id: uid(), name: '', contact: '', matricule: '', address: '', phone: '', email: '', notes: '', withholdingRate: '' }, extra || {});
  }
  // (plateforme) Un fournisseur : le modèle de sa fiche (`supplierForm`) et de l'import depuis un tableur.
  function fournisseurVierge(extra) {
    return Object.assign({ id: uid(), name: '', contact: '', matricule: '', address: '', phone: '', email: '', rib: '', bank: '', notes: '', paymentTermsDays: '', withholdingRate: '' }, extra || {});
  }
  function articleVierge(company, extra, jour) {
    return Object.assign({ id: uid(), label: '', description: '', code: '', unit: '', unitPrice: 0, unitCost: 0, vatRate: defaultVat(company),
      tracked: false, minStock: 0, location: '', initialQty: 0, initialCost: 0, initialDate: jour || today(),
      serialized: false, warrantyMonths: 0 }, extra || {});
  }

  // ---------- la caisse (10.15.0, H5 de l'étude Hesabi) ----------
  //
  // Vendre au comptoir : un article scanné ou cliqué, un panier, un paiement, un ticket de 80 mm.
  // Un ticket n'est PAS un nouveau type de pièce : c'est une facture (`type: 'facture'`) marquée
  // `ticket`, émise et réglée dans le même geste. C'est ce qui rend juste, sans une ligne de plus,
  // tout ce qui lit une vente : le journal des ventes, la TVA collectée, le chiffre d'affaires, les
  // statistiques, la sortie de stock au coût moyen, l'encaissement en caisse, les écritures et le
  // paquet du comptable. Un nouveau type aurait demandé de le nommer dans quatre-vingts lecteurs —
  // et le premier oublié aurait vendu sans déclarer (règle 10.2.0 : le sens d'une pièce se porte
  // dans ce que les lecteurs lisent déjà, jamais dans leur mémoire).
  //
  // Ce qui change : une SÉRIE à elle (TIC-AAAA-NNN) — un ticket ne consomme jamais un numéro de
  // facture, sinon la série légale des factures aurait des trous ; pas de client obligatoire (on
  // vend à un passant) ; pas de timbre par défaut (À VÉRIFIER : le droit de timbre porte sur les
  // factures, un réglage l'ajoute) ; jamais de retenue à la source ; et il ne se liste pas avec les
  // factures (cent tickets par jour noieraient la liste) — il vit dans la page Caisse.
  const CLIENT_COMPTOIR = 'Vente au comptoir';
  const MODES_CAISSE = [['especes', 'Espèces'], ['carte', 'Carte'], ['cheque', 'Chèque']];
  function estTicket(d) { return !!(d && d.type === 'facture' && d.ticket); }
  // (plateforme 1.314.0) La facture qui revend un bien de l'entreprise (née de sa fiche, `assetId`) et l'avoir qui la corrige :
  // leur prix n'est pas une vente du métier, c'est le produit d'une cession (775), hors du chiffre d'affaires du comptable.
  function estCession(d, data) {
    if (!d) return false;
    if (d.type === 'facture') return !!d.assetId;
    const f = d.type === 'avoir' && d.creditOf ? ((data && data.documents) || []).find(x => x.id === d.creditOf) : null;
    return !!(f && f.type === 'facture' && f.assetId);
  }
  // (1.313.0) Le retour d'un article de caisse : l'avoir d'un ticket. Il se nomme comme son ticket (« Vente au comptoir »
  // quand le ticket n'avait pas de client) : l'accueil, la liste des factures et le journal des ventes disaient « — ».
  function estRetourDeTicket(d, data) { return !!(d && d.type === 'avoir' && d.creditOf && estTicket(((data && data.documents) || []).find(x => x.id === d.creditOf))); }
  // (1.390.389) Le nom du client d'une PIÈCE, le même partout où une liste, un journal ou un classement le dit : celui de sa
  // fiche ; sans fiche, le nom tapé sur une facture de passage (l'avoir qui la corrige porte le nom de sa facture) ; « Vente
  // au comptoir » pour un ticket ou son retour ; sinon rien. Le journal des ventes et les encaissements montraient une case
  // VIDE pour un client de passage, et les statistiques le rangeaient au comptoir. `nomFiche` : la recherche déjà prête de
  // l'appelant (un journal qui lit huit mille pièces ne reparcourt pas les clients à chacune).
  function nomClientDe(d, data, nomFiche) {
    if (!d) return '';
    if (d.clientId) return (nomFiche ? nomFiche(d.clientId) : (((data && data.clients) || []).find(c => c.id === d.clientId) || {}).name) || '';
    const f = d.type === 'avoir' && d.creditOf ? ((data && data.documents) || []).find(x => x.id === d.creditOf) : null;
    const passage = d.passage || (f && !f.clientId ? f.passage : null);
    if (passage) return String(passage.nom || '').trim() || 'Client de passage';
    return d.caisse || estTicket(d) || estTicket(f) ? CLIENT_COMPTOIR : '';
  }
  // (1.390.392) La facture tirée d'un ticket déjà payé (`facturesDeTickets`, écrites par le serveur seul). Une liste À PART, jamais
  // `documents` : le ticket reste la vente, et tout ce qui additionne les pièces ne la compte pas une seconde fois. Seul son timbre
  // est neuf : zéro pour un client exonéré, ou quand le ticket le portait déjà. Ne jamais lui demander `invoiceBalance` ni
  // `effectiveStatus` : elle n'a pas de dette à elle, son état est celui du ticket.
  const facturesDeTickets = data => (data && data.facturesDeTickets) || [];
  const estFactureDeTicket = d => !!(d && d.type === 'facture' && d.duTicket);
  function factureDuTicket(data, ticketId) { return facturesDeTickets(data).find(f => (f.duTicket || {}).id === ticketId) || null; }
  function timbreDeLaFacture(f) { return f && f.applyStamp !== false && !(f.duTicket || {}).timbreRepris ? round3(Number(f.stampFee) || 0) : 0; }
  // Comment elle est réglée, telle qu'elle s'imprime : ce que le client avait payé pour la vente, le timbre, ce que ses retours ont ôté de
  // sa dette, ce qui reste sur son compte. Son total moins ces lignes fait toujours le reste. Le timbre propre du ticket (0,100) n'est pas
  // sur la facture : il se dit à part, pour que le client retrouve ce qu'il a payé.
  function reglementsDeLaFacture(f, company) {
    const dt = (f || {}).duTicket || {}, total = computeTotals(f, company || {}).netToPay, timbre = timbreDeLaFacture(f), paiements = dt.paiements || [];
    const vente = round3(total - timbre), reste = round3(Number(dt.reste) || 0);
    const paye = round3(Math.min(vente, paiements.reduce((s, p) => s + (Number(p.montant) || 0), 0)));
    return { total, vente, paye, reste, timbre, deduit: round3(vente - paye - reste), avoirs: dt.avoirs || [], timbrePaye: (f.payments || [])[0] || { date: f.date, method: '' },
      timbreDuTicket: dt.timbreRepris ? 0 : round3(Number(dt.timbre) || 0), payeLe: paiements.map(p => p.date || '').sort().pop() || '',
      modes: [...new Set(paiements.map(p => (p.avoir ? 'article repris' : nomDuMode(p.mode).toLowerCase())))] };
  }
  // Le numéro qu'un client reconnaît : sa facture si son ticket en a une (« FAC-2026-012 (ticket TIC-2026-045) »), sinon le numéro de la pièce.
  function numeroPourLeClient(d, data) {
    const f = estTicket(d) ? factureDuTicket(data, d.id) : null;
    return f ? `${f.number} (ticket ${d.number})` : (d || {}).number || '';
  }
  // Toute pièce par son identifiant, où qu'elle soit rangée.
  function pieceParId(data, id) { return ((data && data.documents) || []).find(d => d.id === id) || facturesDeTickets(data).find(f => f.id === id) || null; }
  // La série d'une pièce décide de son numéro : un ticket a la sienne.
  function serieDe(d) { return estTicket(d) ? 'ticket' : (d || {}).type; }
  function titreDePiece(d, company, lang) { return estTicket(d) ? (lang === 'en' ? 'Receipt' : 'Ticket') : docLabel((d || {}).type, company, lang); }
  // Un code-barres se compare sans ses espaces et sans la casse : une douchette tape « 6191234567890 »,
  // une étiquette imprimée « 619 1234 567890 », et une référence maison « ref-12 » vaut « REF-12 ».
  function normCode(v) { return String(v == null ? '' : v).replace(/\s+/g, '').toUpperCase(); }
  function articleParCode(data, code) {
    const k = normCode(code);
    if (!k) return null;
    return ((data || {}).catalog || []).find(c => normCode(c.code) === k) || null;
  }
  // (1.390.399, S38) Huit chiffres et plus ne sont pas une quantité : c'est un code-barres tombé dans la case (« 6 194 100 002 034 paires »).
  function quantiteImpossible(q) { return Math.abs(Number(q) || 0) >= 1e7; }
  // (1.390.368) L'étiquette d'une balance (fromage, fruits, viande au poids) : 13 chiffres qui commencent par 2, le code de
  // l'article sur 5 chiffres, son poids sur 5, une clé. L'article se reconnaît s'il se vend au kilo ou au gramme et porte ce
  // code (« 00123 », ou « 123 ») ; la quantité est le poids. Rien d'autre ne se devine : une étiquette qui porterait un prix
  // ne se lit pas ici (À VÉRIFIER avec des balances en service). Un code du catalogue écrit en entier passe toujours avant.
  function etiquetteDeBalance(data, code) {
    const k = normCode(code);
    if (!/^2\d{12}$/.test(k)) return null;
    const cle = (10 - [...k.slice(0, 12)].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0) % 10) % 10;
    if (cle !== Number(k[12])) return null;
    const lu = k.slice(2, 7), poids = Number(k.slice(7, 12));
    const it = ((data || {}).catalog || []).find(c => /^\d+$/.test(normCode(c.code)) && Number(normCode(c.code)) === Number(lu) && ['kg', 'g'].includes(uniteImport(c.unit)));
    return it && poids > 0 ? { article: it, qty: uniteImport(it.unit) === 'kg' ? round3(poids / 1000) : poids } : null;
  }
  // (1.390.400 ; docs/scannette.md) Ce que porte un code scanné, dans cet ordre : un article en vente, l'étiquette d'une balance, un numéro de série
  // (celui d'une unité en stock d'abord), un ticket par son numéro, un article archivé ; sinon rien.
  function lireUnCode(data, code) {
    const k = normCode(code), d = data || {};
    if (!k) return null;
    const porteurs = (d.catalog || []).filter(c => normCode(c.code) === k), vif = porteurs.find(c => !c.archived);
    if (vif) return { genre: 'article', article: vif, qty: 1 };
    const pese = etiquetteDeBalance(d, code);
    if (pese && !pese.article.archived) return { genre: 'article', article: pese.article, qty: pese.qty, pese: true };
    const series = (d.serials || []).filter(x => normCode(x.serial) === k);
    if (series.length) return { genre: 'serie', serie: series.find(x => x.status === 'stock') || series[0], autres: series.length - 1 };
    const ticket = (d.documents || []).find(x => estTicket(x) && x.number && normCode(x.number) === k);
    if (ticket) return { genre: 'ticket', ticket };
    return porteurs.length ? { genre: 'archive', article: porteurs[0] } : null;
  }
  // Le prix d'une unité, TTC et remise de la ligne déduite, tel que le client le lit. Au poids, il se tire du prix (35,700 le
  // kilo) et jamais du total arrondi (12,317 pour 0,345 kg redonnait 35,701).
  function prixUnitaireTtc(l, ttc) {
    const q = Number(l.qty) || 0;
    if (Number.isInteger(q)) return q ? round3(ttc / q) : 0;
    return round3(round3((Number(l.unitPrice) || 0) * (1 + (Number(l.vatRate) || 0) / 100)) * (1 - (Number(l.discount) || 0) / 100));
  }
  // Combien d'articles porte un ticket : un morceau pesé en est un, quel que soit son poids.
  function nombreDArticles(lignes) {
    return (lignes || []).reduce((n, l) => { const q = Number(l.qty) || 0; return n + (['kg', 'g'].includes(uniteImport(l.unit)) || !Number.isInteger(q) ? 1 : q); }, 0);
  }
  // Ce qu'on tape avant de scanner : « 3*6191234567890 » en prend trois, « 0,5* » vaut pour l'article d'après.
  function lireMultiple(texte) {
    const m = /^\s*(\d+(?:[.,]\d+)?)\s*[*×]\s*(.*)$/.exec(String(texte || ''));
    return m && Number(m[1].replace(',', '.')) > 0 ? { qty: round3(Number(m[1].replace(',', '.'))), reste: m[2].trim() } : { qty: 1, reste: String(texte || '').trim(), sans: true };
  }
  // La plus forte remise d'un panier, en % : celle d'une ligne et celle du ticket se cumulent. C'est elle que le plafond de
  // la caisse regarde (le serveur fait le même compte : serveur/caisse/remise.ts).
  function remiseLaPlusForte(lignes, remise) {
    const g = tauxRemise(remise);
    return Math.max(g, ...(lignes || []).map(l => round3(100 - (100 - (Number(l.discount) || 0)) * (100 - g) / 100)));
  }
  // Le compte où va chaque mode : les espèces dans la CAISSE, la carte et le chèque à la banque. Sans
  // compte de caisse, un paiement en espèces tomberait sur le compte par défaut — la banque — et le
  // solde de la Trésorerie ne retomberait jamais sur l'argent du tiroir. La page le dit, et propose
  // de créer la caisse avant la première vente.
  // (1.357.6, bout en bout 15) Un compte de caisse se COMPTE : le tiroir dit ce qu'il contient, il n'y a pas de relevé
  // à pointer ni de mouvement « en cours de traitement ». La Trésorerie le disait « relevé jamais pointé, 4 mouvements à
  // pointer » et le contrôle de clôture réclamait chaque ticket encaissé en espèces.
  function seCompte(a) { return !!(a && a.kind === 'caisse'); }
  // (1.390.376) Plusieurs caisses : chacune a son tiroir. L'écran dit laquelle ce poste tient (`tenirLaCaisse`) ; sinon, la première.
  let caisseDuPoste = '';
  function tenirLaCaisse(compte) { caisseDuPoste = compte || ''; }
  function comptesDeCaisse(data) {
    const acc = ((data || {}).accounts || []).filter(a => !a.archived);
    const caisse = acc.find(a => a.kind === 'caisse' && a.id === caisseDuPoste) || acc.find(a => a.kind === 'caisse');
    const banque = acc.find(a => a.isDefault && a.kind !== 'caisse') || acc.find(a => a.kind !== 'caisse');
    return { especes: caisse ? caisse.id : null, banque: banque ? banque.id : null };
  }
  // (1.390.386, S2 ; docs/caisse.md, « Le fond de l'ouverture entre dans la Trésorerie ») Les ouvertures dont l'argent reste à
  // dire (serveur/caisse/fond.ts) : une entrée ou une sortie du tiroir, sans contrepartie.
  const fondsADire = data => ((data || {}).movements || []).filter(m => m.ouverture === true && ['autre-entree', 'autre-sortie'].includes(m.kind) && !m.compte);
  // Celle qu'un mouvement qu'on tape explique peut-être déjà : le versement à la banque du soir, tapé le lendemain, sort une
  // seconde fois du tiroir ce que l'ouverture a déjà sorti. Même tiroir, même sens, même somme.
  function fondDejaSorti(data, v) {
    return fondsADire(data).find(m => Math.abs(Math.abs(Number(m.amount) || 0) - Math.abs(Number(v.amount) || 0)) < 0.0005
      && (m.kind === 'autre-sortie' ? ['virement', 'retrait'].includes(v.kind) && v.accountId === m.accountId
        : (v.kind === 'virement' && v.versAccountId === m.accountId) || (v.kind === 'apport' && v.accountId === m.accountId))) || null;
  }
  function compteDuMode(data, mode) {
    const c = comptesDeCaisse(data);
    // La carte et le chèque arrivent à la BANQUE, jamais dans le tiroir : sans compte bancaire, il
    // n'y a pas de compte, et l'encaissement le refuse (vu à la souris : un remboursement par carte
    // sortait de la caisse, et le tiroir annonçait 17,850 DT de moins que ce qu'il contenait).
    // (1.390.375) Un bon d'achat passe par la caisse : l'argent sort de l'ancien ticket et entre dans le nouveau, le tiroir ne bouge pas.
    return mode === 'especes' || mode === 'bon' ? c.especes : c.banque;
  }
  // Une ligne de panier tirée du catalogue : son prix HT et son taux, ramené à zéro sous un régime
  // qui ne facture pas de TVA (7.22.0).
  function ligneDePanier(item, company) {
    // (1.318.0) Le ticket porte la nature de sa ligne dès le panier (ce que l'article vend : le compte de sa vente) : le poste
    // de caisse le chaîne tel quel, même sans réseau, et le serveur la lit sans toucher au ticket.
    const nature = natureDeLArticle(item);
    return { itemId: item.id, label: item.label || '', unit: item.unit || '', qty: 1,
      unitPrice: Number(item.unitPrice) || 0, vatRate: tauxPourRegime(company, Number(item.vatRate) || 0), ...(nature ? { nature } : {}) };
  }
  // (1.317.0, la droguerie jouée) Le prix au comptoir est celui de la facture : la liste de prix du client choisi et le
  // palier de la quantité (`prixArticlePour`). Le plombier payait au comptoir 89 DT le pot que sa liste met à 78, et
  // 4,900 DT les douze boîtes de vis que le palier de 10 met à 4,200 pour tout le monde. Chaque ligne d'un article du
  // catalogue reprend ce prix, et d'où il vient (`prixSource`, `prixListe` : pour l'écran, le ticket ne les garde pas) ;
  // une ligne sans article (« Article divers ») garde le sien. Rend le panier, ses prix à jour.
  function prixDuPanier(data, panier, clientId, jour) {
    (panier || []).forEach(l => {
      if (!l || !l.itemId) return;
      // (1.390.386) Un prix changé ailleurs pendant la vente : la ligne garde celui qu'elle a montré, tant que le client est le même.
      // (1.390.390) Elle garde ce qui a fait ce prix (`figerLArticle`) : sa quantité compte toujours.
      const fige = l.gele && l.gele.article && l.gele.client === (clientId || '') ? l.gele : null;
      if (!fige) delete l.gele;
      const it = fige ? fige.article : ((data && data.catalog) || []).find(x => x.id === l.itemId);
      if (!it) return;
      const p = prixArticlePour(fige ? { ...data, clients: fige.clients, priceLists: fige.listes } : data, it, clientId || '', jour || today(), l.qty);
      // (1.390.386) Un prix TTC tapé se vend à ce prix : la ligne porte le HT à six décimales qui y retombe, pour toute quantité.
      // Au taux de la fiche seulement : un régime sans TVA vend au prix HT, comme avant.
      const auTaux = (Number(l.vatRate) || 0) === (Number(it.vatRate) || 0);
      l.unitPrice = p.etiquette && auTaux ? htDeTtc(p.etiquette, l.vatRate) : p.prix;
      l.prixSource = p.source === 'article' ? '' : p.source; l.prixListe = p.liste || '';
      if (p.source === 'promo') l.prixAvant = p.avantEtiquette && auTaux ? htDeTtc(p.avantEtiquette, l.vatRate) : p.avant; else delete l.prixAvant;
    });
    return panier;
  }
  // (1.390.390) Ce qui fait le prix d'un article pour ce client, photographié avant qu'un autre poste ne le change : sa fiche, les
  // listes qui en parlent, la catégorie du client. Garder le prix seul oubliait le prix par quantité : douze boîtes de vis restaient
  // à 4,900 quand leur palier les met à 4,200. Rien d'autre n'y entre : la ligne le porte le temps de la vente, sur ce poste.
  function figerLArticle(data, itemId, clientId) {
    const garder = (o, champs) => Object.fromEntries(champs.filter(k => o[k] !== undefined).map(k => [k, o[k]])), d = data || {}, client = clientId || '';
    const it = (d.catalog || []).find(x => x.id === itemId);
    return it ? { client, article: garder(it, ['id', 'unitPrice', 'prixEtiquette', 'vatRate', 'fodec', 'paliers']),
      clients: (d.clients || []).filter(c => c.id === client).map(c => garder(c, ['id', 'categorieTarif'])),
      listes: (d.priceLists || []).filter(l => (l.lignes || []).some(x => x.itemId === itemId)).map(l => ({ ...garder(l, ['nom', 'pourTous', 'categorie', 'depuis', 'jusquau']),
        clientIds: (l.clientIds || []).filter(id => id === client), lignes: l.lignes.filter(x => x.itemId === itemId) })) } : null;
  }
  // (1.390.386) Ce qu'une unité de cet article coûte au comptoir, TVA comprise, pour ce client : la tuile et la ligne du ticket
  // disent le même prix. `avant` : le prix sans la promotion en cours.
  function prixAuComptoir(data, item, company, clientId, jour) {
    const [l] = prixDuPanier(data, [ligneDePanier(item, company)], clientId, jour);
    const ttc = unitPrice => computeTotals({ type: 'facture', prixTtc: true, applyStamp: false, lines: [{ ...l, unitPrice }], currency: (company || {}).currency }, company || {}).totalTTC;
    return { ttc: ttc(l.unitPrice), avant: l.prixAvant == null ? null : ttc(l.prixAvant), source: l.prixSource || 'article' };
  }
  // Un montant TAPÉ au comptoir : « 50,5 », « 50.5 », « 1 000 » — la virgule est la décimale de
  // l'utilisateur (H-3, 10.12.0). Vide vaut null (rien de reçu n'est pas zéro reçu) ; illisible, NaN,
  // pour que le refus le dise au lieu de compter zéro.
  function montantTape(v) {
    if (v == null) return null;
    return typeof v === 'number' ? v : Compta.nombreStrict(v);
  }
  // Le panier, calculé par `computeTotals` — la même fonction que la facture : un total annoncé au
  // comptoir et un total déclaré ne peuvent pas diverger (règle 6.8.1).
  // (plateforme, brique 125) La remise du ticket : un pourcentage tapé (« 10 », « 7,5 ») ; vide, aucune.
  const tauxRemise = v => (v === '' || v == null ? 0 : Number(String(v).replace(',', '.').trim()));
  // La remise en TTC, comme les lignes du ticket : les lignes, moins elle, font le total avant timbre. La même pour le
  // panier à l'écran et pour le ticket imprimé (deux écrans, un chiffre).
  const remiseTtc = t => round3(t.lines.reduce((s, l) => s + l.ttc, 0) - t.netHT - t.totalVAT);
  // (1.390.367) Un ticket se paie en plusieurs fois (20 DT en espèces, le reste par carte) : `verses`, ce que le client a déjà
  // donné ({ mode, montant }) ; `reste`, ce que le dernier paiement couvre. La monnaie et le manque se comptent sur ce reste.
  const sommeVersee = verses => round3((verses || []).reduce((s, v) => s + (Number(v.montant) || 0), 0));
  // (1.390.392) Le timbre d'un ticket, si l'entreprise l'a allumé (`caisseTimbre`) : son propre tarif, la règle `timbre.ticket` lue au
  // serveur (0,100 DT ; le réglage prenait celui d'une facture, 1,000). Règle inconnue : zéro, celle qui ne fait rien.
  const timbreDuTicket = company => ((company || {}).caisseTimbre ? reglesDuJour.timbreTicket : 0);
  function totauxDuPanier(lignes, company, opts) {
    const o = opts || {};
    const co = company || {};
    const doc = { type: 'facture', ticket: true, prixTtc: true, lines: lignes || [], discountRate: tauxRemise(o.remise),
      applyStamp: !!co.caisseTimbre, stampFee: timbreDuTicket(co), currency: co.currency };
    const t = computeTotals(doc, co);
    const recu = montantTape(o.recu);
    const verse = sommeVersee(o.verses), reste = round3(t.netToPay - verse);
    const rendu = recu == null || !isFinite(recu) ? null : round3(recu - reste);
    return { ...t, remiseTtc: remiseTtc(t), verse, reste, recu, rendu, manque: rendu != null && rendu < 0 ? round3(-rendu) : 0 };
  }
  // Ce qui empêche d'encaisser — la MÊME fonction pour le bouton éteint et pour le refus (9.4.5).
  const MOTIF_SANS_BANQUE = 'Aucun compte bancaire : la carte et le chèque arrivent sur ta banque, pas dans le tiroir. Crée ton compte bancaire, ou encaisse en espèces.';
  // (1.390.378) La récompense de fidélité baisse le prix : la remise du ticket qui fait tomber son total de `valeur`, en plus de
  // celle du caissier. Une remise, jamais un paiement : la TVA suit ce que le client paie. Quatre décimales, comme le serveur la
  // garde ; elle ne vaut que sur une vente plus grande qu'elle.
  function remiseAvecFidelite(lignes, company, remise, valeur) {
    const r0 = tauxRemise(remise) || 0, v = Number(valeur) || 0;
    if (!(v > 0)) return r0;
    const ttc = totauxDuPanier(lignes, { ...(company || {}), caisseTimbre: false }, { remise: r0 }).netToPay;
    return ttc > v ? Math.round((100 - (100 - r0) * (1 - v / ttc)) * 1e4) / 1e4 : r0;
  }
  // Combien de récompenses cette vente peut prendre : les points du client, et un reste à payer.
  function recompensesPossibles(lignes, company, remise, programme) {
    const p = programme || {};
    if (!p.actif || !(p.solde >= p.seuil)) return 0;
    const ttc = totauxDuPanier(lignes, { ...(company || {}), caisseTimbre: false }, { remise }).netToPay;
    return Math.max(0, Math.min(Math.floor(p.solde / p.seuil), Math.ceil(ttc / p.valeur - 1e-9) - 1));
  }
  // (1.390.374) L'échange : l'article repris a son avoir (l'argent sort en espèces sur le papier) et le client choisit autre
  // chose ; ce qu'il a rapporté est la première part du ticket suivant, en espèces : le tiroir ne bouge que de la différence.
  // Rapporté plus que la vente (`couvre`) : le ticket est payé par ce qu'il a rapporté, et la monnaie se rend.
  function paiementDEchange(lignes, company, opts) {
    const o = opts || {}, verses = o.verses || [];
    const montant = round3(Number((o.echange || {}).montant) || 0);
    if (!(montant > 0)) return { verses, couvre: false, aRendre: 0 };
    const net = totauxDuPanier(lignes, company, { remise: o.remise }).netToPay;
    if (montant >= net && !verses.length) return { verses: [], couvre: true, recu: montant, aRendre: round3(montant - net) };
    return { verses: [{ mode: 'especes', montant, echange: true }].concat(verses), couvre: false, aRendre: 0 };
  }
  function motifEncaissement(data, company, lignes, opts) {
    const o = opts || {};
    const ls = (lignes || []).filter(l => (Number(l.qty) || 0) !== 0);
    if (!ls.length) return 'Le panier est vide : scanne ou choisis un article.';
    if (ls.some(l => !(Number(l.qty) > 0))) return 'Une quantité est négative : un retour se fait par un avoir, depuis la liste des tickets.';
    // Un article SANS PRIX partirait gratuitement : le stock sortirait, rien n'entrerait. C'est presque
    // toujours un prix oublié au catalogue (l'assistant en propose un sans prix), jamais un cadeau.
    const sansPrix = ls.find(l => !(Number(l.unitPrice) > 0));
    if (sansPrix) return `« ${String(sansPrix.label || 'Article').trim()} » n'a pas de prix : fixe-le au catalogue, puis rajoute-le.`;
    if (ls.some(l => l.discount && !(Number(l.discount) > 0 && Number(l.discount) <= 100))) return 'La remise d\'une ligne est un pourcentage entre 0 et 100.';
    const r = tauxRemise(o.remise);
    if (!(r >= 0 && r <= 100)) return 'La remise est un pourcentage entre 0 et 100 : tape-la comme 10 ou 7,5.';
    const verses = o.verses || [];
    if (verses.length) {
      const t = totauxDuPanier(ls, company, { remise: o.remise, verses });
      const cur = (company || {}).currency;
      if (t.reste < 0) return `Le client a déjà donné ${money(t.verse, cur)}, plus que le total (${money(t.netToPay, cur)}) : retire un paiement.`;
      if (!t.reste) return '';
    }
    const mode = o.mode || 'especes';
    // (1.390.371) Sur le compte du client : il faut savoir qui doit.
    if (mode === 'compte') return o.clientId ? '' : 'Choisis d\'abord le client : c\'est lui qui doit cette vente.';
    if (!MODES_CAISSE.some(m => m[0] === mode)) return 'Choisis le mode de paiement.';
    if (mode === 'especes' && !comptesDeCaisse(data).especes) return 'Aucun compte de caisse : crée-le pour que les espèces aillent dans le tiroir, pas à la banque.';
    if (mode !== 'especes' && !comptesDeCaisse(data).banque) return MOTIF_SANS_BANQUE;
    if (o.recu !== '' && o.recu != null) {
      const t = totauxDuPanier(ls, company, { recu: o.recu, remise: o.remise, verses });
      if (!isFinite(t.recu)) return `Le montant ${mode === 'especes' ? 'reçu' : 'tapé'} n'est pas un nombre : tape-le comme 50 ou 50,500.`;
      if (t.manque > 0) return `Il manque ${money(t.manque, (company || {}).currency)} : le montant ${mode === 'especes' ? 'reçu' : 'tapé'} est plus petit que ${verses.length ? 'le reste à payer' : 'le total'}.`;
      // (1.390.391) Mille de plus que la vente, en espèces : ce n'est pas un billet, c'est un code scanné dans la case du montant, ou un
      // chiffre de trop. (Un article repris paie parfois bien plus que ce qu'on prend à la place : l'échange a sa propre règle.)
      if (mode === 'especes' && !o.echange && t.rendu > 1000) return `Reçu ${money(t.recu, (company || {}).currency)} pour ${money(t.reste, (company || {}).currency)} : relis le montant, il ferait rendre ${money(t.rendu, (company || {}).currency)}.`;
      // Une carte ou un chèque ne rend pas de monnaie : le montant tapé ne dépasse pas ce qui reste à payer.
      if (mode !== 'especes' && t.rendu > 0) return `${money(t.recu, (company || {}).currency)}, c'est plus que ce qui reste à payer (${money(t.reste, (company || {}).currency)}) : une carte ou un chèque ne rend pas de monnaie.`;
    }
    return '';
  }
  // Le ticket, émis et réglé. Il PREND un numéro : l'appelant ne l'appelle qu'après ses garde-fous
  // (licence, clôture), comme `issue()` avant `nextNumber` (règle 6.0.0).
  // (1.390.423 ; docs/caisse.md, « La caisse vend depuis son magasin ») Ce que le comptoir peut vendre d'un article : le stock du dépôt de
  // SA caisse (`ici`), le seuil sous lequel il s'annonce, et les autres magasins qui en ont, le mieux fourni d'abord. Un camion n'est pas un
  // magasin où l'on envoie un client. Avec un seul dépôt, le stock de l'article, comme avant.
  function stockAuComptoir(data, article, depotId) {
    const deps = depotsDe(data), plusieurs = deps.length > 1, ici = deps.some(d => d.id === depotId) ? depotId : DEPOT_PRINCIPAL;
    if (!plusieurs) return { qty: stockOf(data, article.id).qty, seuil: Number(article.minStock) || 3, plusieurs, ailleurs: [] };
    const l = stockParDepot(data, article.id), magasins = new Set(deps.filter(d => !d.vehicule).map(d => d.id));
    return { qty: (l.find(x => x.depotId === ici) || { qty: 0 }).qty, seuil: Number((article.seuilsDepots || {})[ici]) || 3, plusieurs,
      ailleurs: l.filter(x => x.depotId !== ici && x.qty > 0 && magasins.has(x.depotId)).sort((a, b) => b.qty - a.qty) };
  }
  function ticketDeCaisse(data, company, lignes, opts) {
    const o = opts || {};
    const co = company || {};
    const jour = o.date || today();
    const mode = o.mode || 'especes';
    const ls = (lignes || []).filter(l => (Number(l.qty) || 0) > 0).map(l => ({
      itemId: l.itemId || '', label: String(l.label || '').trim() || 'Article', unit: l.unit || '',
      qty: Number(l.qty) || 0, unitPrice: Number(l.unitPrice) || 0, vatRate: Number(l.vatRate) || 0,
      // (1.318.0) La nature de la ligne, prise au panier (`ligneDePanier`) : le compte de sa vente.
      ...(Number(l.discount) > 0 ? { discount: Number(l.discount) } : {}),
      ...(l.nature === 'marchandises' || l.nature === 'produits' ? { nature: l.nature } : {}) }));
    const verses = (o.verses || []).filter(v => Number(v.montant) > 0);
    const t = totauxDuPanier(ls, co, { recu: o.recu, remise: o.remise, verses });
    // Chaque paiement est un règlement du ticket, dans l'ordre où le client l'a donné ; le dernier couvre le reste.
    // (1.390.371) « Sur son compte » : le reste n'est pas un paiement, le client le doit ; le ticket prend l'échéance de sa fiche.
    const surCompte = mode === 'compte' ? t.reste : 0;
    const parts = verses.map(v => ({ mode: v.mode, montant: round3(Number(v.montant)), ...(v.bon ? { bon: v.bon } : {}) })).concat(!surCompte && (t.reste > 0 || !verses.length) ? [{ mode, montant: t.reste }] : []);
    const maintenant = o.maintenant || Date.now();
    const doc = {
      id: uid(), type: 'facture', ticket: true, prixTtc: true, number: nextNumber(data, 'ticket', jour), date: jour,
      dueDate: surCompte ? echeancePour(jour, ((data || {}).clients || []).find(c => c.id === o.clientId), co) : jour,
      clientId: o.clientId || '', subject: '', reference: '', lines: ls, discountRate: tauxRemise(o.remise) || 0,
      ...(o.depotId && o.depotId !== DEPOT_PRINCIPAL ? { depotId: o.depotId } : {}),
      applyStamp: !!co.caisseTimbre, stampFee: timbreDuTicket(co),
      regimeTva: regimeOf(co).id, status: 'envoyée', notes: '', withholdingRate: 0,
      lang: 'fr', currency: co.currency, exchangeRate: '', createdAt: maintenant, issuedTs: maintenant,
      // Le reçu et le rendu ne se disent qu'en espèces : le montant tapé d'une carte est son paiement.
      caisse: { ...(o.fidelite ? { fidelite: { points: o.fidelite.points, valeur: o.fidelite.valeur, remise: tauxRemise(o.fidelite.remise) || 0 } } : {}), ...((o.echange || {}).avoir ? { echange: { avoir: o.echange.avoir, montant: round3(Number(o.echange.montant) || 0) } } : {}), ...(surCompte ? { surCompte, comptant: t.verse } : {}), mode: surCompte && !parts.length ? 'compte' : surCompte || parts.length > 1 ? 'mixte' : parts[0].mode, recu: mode === 'especes' && t.reste > 0 ? t.recu : null, rendu: mode === 'especes' && t.reste > 0 ? t.rendu : null },
      payments: parts.map((p, i) => ({ id: uid(), date: jour, amount: p.montant, method: p.mode, ...(p.bon ? { bon: p.bon } : {}), accountId: compteDuMode(data, p.mode) || '', reference: '', note: !i && (o.echange || {}).avoir ? `Échange, avoir ${o.echange.avoir}` : 'Encaissé en caisse' }))
    };
    return doc;
  }
  // Comment un ticket a été payé : ses paiements (jamais l'argent rendu plus tard sur un retour, un règlement négatif), et
  // leur nom (« Espèces + Carte »). Le ticket d'avant la 1.390.367 n'en a qu'un.
  function paiementsDuTicket(d) {
    let p = ((d || {}).payments || []).filter(x => Number(x.amount) > 0).map(x => ({ mode: x.method, montant: Number(x.amount) }));
    // (1.390.371) Un ticket mis sur le compte : ce que le client a réglé PLUS TARD n'est pas un paiement de ce ticket-là.
    const ca = (d || {}).caisse || {};
    if (Number(ca.surCompte) > 0) {
      let comptant = 0;
      p = p.filter(x => { const pris = round3(comptant + x.montant) <= Number(ca.comptant || 0) + 0.0005; if (pris) comptant = round3(comptant + x.montant); return pris; });
      return p.concat([{ mode: 'compte', montant: Number(ca.surCompte) }]);
    }
    return p.length ? p : [{ mode: ((d || {}).caisse || {}).mode || '', montant: null }];
  }
  const nomDuMode = m => m === 'compte' ? 'Sur son compte' : m === 'bon' ? 'Bon d\'achat' : (MODES_CAISSE.find(x => x[0] === m) || PAYMENT_METHODS.find(x => x[0] === m) || [null, ''])[1];
  function nomDuPaiement(d) { return [...new Set(paiementsDuTicket(d).map(p => nomDuMode(p.mode)).filter(Boolean))].join(' + '); }
  const enEspeces = d => paiementsDuTicket(d).some(p => p.mode === 'especes');
  // Le tiroir s'ouvre pour des espèces qui bougent vraiment : pas pour un échange dont la différence est nulle ou part en carte.
  const tiroirALaVente = d => {
    const ca = (d || {}).caisse || {};
    return !ca.echange ? enEspeces(d) : ca.recu != null && paiementsDuTicket(d).length === 1 ? Number(ca.rendu) > 0 : paiementsDuTicket(d).slice(1).some(p => p.mode === 'especes');
  };
  // Les tickets d'un jour, et ce que le tiroir doit contenir le soir : le bilan de fin de journée
  // (le « Z » des caisses enregistreuses). Un ticket remboursé par un avoir compte au jour du
  // remboursement : l'argent est sorti ce jour-là.
  function bilanCaisse(data, company, jour) {
    const j = jour || today();
    const docs = (data || {}).documents || [];
    const tickets = docs.filter(d => estTicket(d) && d.date === j && d.status !== 'brouillon');
    const parMode = {};
    MODES_CAISSE.forEach(m => { parMode[m[0]] = 0; });
    let total = 0, articles = 0, tva = 0, surCompte = 0;
    tickets.forEach(d => {
      surCompte += Number((d.caisse || {}).surCompte) || 0;
      const t = computeTotals(d, company);
      total += t.netToPay; tva += t.totalVAT;
      articles += (d.lines || []).reduce((s, l) => s + (Number(l.qty) || 0), 0);
    });
    // L'argent réellement encaissé ce jour, mode par mode — remboursements compris (montant négatif).
    let rembourse = 0, bons = 0, renduEspeces = 0;
    docs.filter(estTicket).forEach(d => (d.payments || []).forEach(p => {
      if (p.date !== j) return;
      // Un bon d'achat n'est pas de l'argent du jour : il dit seulement comment un ticket a été payé.
      if (p.method === 'bon') { bons = round3(bons + Math.max(0, Number(p.amount) || 0)); return; }
      const k = parMode[p.method] !== undefined ? p.method : 'especes';
      parMode[k] = round3(parMode[k] + (Number(p.amount) || 0));
      if (Number(p.amount) < 0) { rembourse = round3(rembourse - Number(p.amount)); if (k === 'especes') renduEspeces = round3(renduEspeces - Number(p.amount)); }
    }));
    // Ce que le tiroir doit contenir CE SOIR : le solde du compte de caisse au jour dit, par la même
    // fonction que la Trésorerie — fond de caisse, jours précédents, dépôts en banque compris. Les
    // seules espèces du jour ne disent pas ce qu'on doit compter en fermant.
    const caisseId = comptesDeCaisse(data).especes;
    const tiroir = caisseId ? accountBalance(data, company, caisseId, j).balance : null;
    // (plateforme) Les retours du jour : les avoirs émis ce jour-là sur des tickets (un retour compte au jour du retour,
    // comme l'argent rendu). Le bilan dit les ventes, ces retours, et le NET du jour.
    const idsTickets = new Set(docs.filter(estTicket).map(d => d.id));
    const avoirs = docs.filter(d => d.type === 'avoir' && d.date === j && d.status !== 'brouillon' && idsTickets.has(d.creditOf));
    let retoursTtc = 0, retoursTva = 0;
    avoirs.forEach(a => { const t = computeTotals(a, company); retoursTtc += t.netToPay; retoursTva += t.totalVAT; });
    return { jour: j, nombre: tickets.length, total: round3(total), tva: round3(tva), articles: round3(articles), surCompte: round3(surCompte),
      parMode, bons, rembourse, renduEspeces, especes: parMode.especes, tiroir, tickets,
      retours: avoirs.length, retoursTtc: round3(retoursTtc), avoirs: avoirs.map(a => a.number || ''),
      net: round3(round3(total) - round3(retoursTtc)), tvaNette: round3(round3(tva) - round3(retoursTva)) };
  }
  // (1.390.373 ; docs/caisse.md, « Les chiffres du comptoir ») Ce que la caisse a vendu d'un jour à l'autre, retours déduits : par
  // heure, par caissier, par article, par moyen de paiement. `auteurs` (du serveur) : qui a fait chaque ticket et chaque retour.
  // Les totaux sont ceux du bilan du jour (`bilanCaisse`) : deux écrans, un chiffre.
  function chiffresDuComptoir(data, company, du, au, auteurs) {
    const docs = ((data || {}).documents || []).filter(d => d.status !== 'brouillon' && d.date >= du && d.date <= au);
    const tickets = docs.filter(estTicket), ids = new Set(((data || {}).documents || []).filter(estTicket).map(d => d.id));
    const retours = docs.filter(d => d.type === 'avoir' && ids.has(d.creditOf));
    const heures = Array.from({ length: 24 }, (_, h) => ({ h, total: 0, nombre: 0 }));
    const caissiers = new Map(), articles = new Map(), modes = new Map();
    const de = (m, k, neuf) => { if (!m.has(k)) m.set(k, neuf); return m.get(k); };
    const caissier = d => { const nom = (auteurs || {})[d.id] || 'Inconnu'; return de(caissiers, nom, { nom, tickets: 0, total: 0, remises: 0, retours: 0, rendu: 0 }); };
    let total = 0, tva = 0, retoursTtc = 0, pieces = 0;
    const lignes = (d, t, sens) => (d.lines || []).forEach((l, i) => {
      const g = 1 - (Number(t.discountRate) || 0) / 100, qte = Number(l.qty) || 0;
      const a = de(articles, l.itemId || `libre:${l.label}`, { label: l.label, unit: l.unit || '', qte: 0, total: 0 });
      a.qte = round3(a.qte + sens * qte); a.total = round3(a.total + sens * ((t.lines[i] || {}).ttc || 0) * g);
      if (sens > 0) pieces += uniteImport(l.unit) === 'kg' || uniteImport(l.unit) === 'g' ? 1 : qte;
    });
    tickets.forEach(d => {
      const t = computeTotals(d, company), c = caissier(d), h = new Date(Number(d.issuedTs) || 0).getHours();
      total += t.netToPay; tva += t.totalVAT;
      if (Number(d.issuedTs)) { heures[h].total = round3(heures[h].total + t.netToPay); heures[h].nombre++; }
      c.tickets++; c.total = round3(c.total + t.netToPay);
      // Ce que le ticket aurait fait sans ses remises, celles des lignes et la sienne.
      const plein = computeTotals({ ...d, discountRate: 0, lines: (d.lines || []).map(l => ({ ...l, discount: 0 })) }, company).netToPay;
      c.remises = round3(c.remises + Math.max(0, plein - t.netToPay));
      lignes(d, t, 1);
      paiementsDuTicket(d).forEach(p => { const m = de(modes, p.mode || 'especes', { mode: p.mode || 'especes', nom: nomDuMode(p.mode) || 'Autre', total: 0 }); m.total = round3(m.total + (p.montant == null ? t.netToPay : p.montant)); });
    });
    retours.forEach(d => { const t = computeTotals(d, company), c = caissier(d); retoursTtc += t.netToPay; tva -= t.totalVAT; c.retours++; c.rendu = round3(c.rendu + t.netToPay); lignes(d, t, -1); });
    const tri = m => [...m.values()].sort((a, b) => b.total - a.total);
    return { nombre: tickets.length, total: round3(total), retours: retours.length, retoursTtc: round3(retoursTtc), net: round3(total - retoursTtc), tva: round3(tva),
      panier: tickets.length ? round3(total / tickets.length) : 0, articlesParTicket: tickets.length ? Math.round(pieces / tickets.length * 10) / 10 : 0,
      heures, caissiers: tri(caissiers), articles: tri(articles), modes: tri(modes) };
  }
  // (1.390.369) Retrouver un ticket d'un autre jour : le client revient avec un article et sans son ticket. On cherche par le
  // numéro (sa fin suffit : « 128 »), l'article, le client ou le montant payé (« 12,5 » trouve 12,500) ; chaque mot doit se
  // trouver, et les plus récents viennent d'abord.
  function chercherTickets(data, company, texte) {
    const mots = sansAccents(String(texte || '')).toLowerCase().split(/\s+/).filter(Boolean);
    if (!mots.length) return [];
    const clients = new Map(((data || {}).clients || []).map(c => [c.id, c.name || '']));
    const nombre = m => (/^\d+([.,]\d+)?$/.test(m) ? Number(m.replace(',', '.')) : null);
    return ((data || {}).documents || []).filter(d => estTicket(d) && d.status !== 'brouillon').filter(d => {
      const foin = sansAccents([d.number, clients.get(d.clientId) || '', ...(d.lines || []).map(l => l.label)].join(' ')).toLowerCase();
      let net = null;
      return mots.every(m => {
        if (foin.includes(m)) return true;
        const n = nombre(m);
        if (n === null) return false;
        if (net === null) net = computeTotals(d, company).netToPay;
        return Math.abs(net - n) < 0.0005;
      });
    }).sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.issuedTs || 0) - (a.issuedTs || 0));
  }
  // (1.390.369) Les gestes du tiroir d'une session, en phrases : l'écran et la bande du Z disent les mêmes.
  const NOMS_DU_TIROIR = { depense: 'Dépense', banque: 'Versé à la banque', retrait: 'Pris dans la caisse', monnaie: 'Monnaie apportée', apport: 'Apport' };
  function gestesDuTiroir(z) {
    const heure = x => new Date(x).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' });
    const tous = (z || {}).tiroir || [];
    const qui = g => `${heure(g.le)}, ${g.qui}${g.approuvePar ? `, accord ${Compta.deNom(g.approuvePar)}` : ''}`;
    // (1.390.399, S39) D'une caisse à l'autre : l'autre se nomme, que le geste ait été noté ici ou là-bas.
    const nom = g => (g.nature === 'vers_caisse' ? `Passé à « ${g.caisse} »` : g.nature === 'de_caisse' ? `Reçu de « ${g.caisse} »` : NOMS_DU_TIROIR[g.nature] || g.nature);
    return {
      // Ce qu'un client a réglé de son compte : déjà dans les espèces entrées, ou à la banque ; il se nomme à part.
      reglements: tous.filter(g => g.nature === 'reglement' || g.nature === 'timbre').map(g => ({ texte: g.nature === 'timbre' ? `Timbre de la facture ${g.motif}` : `Compte réglé : ${g.motif}`, qui: `${qui(g)}, ${g.mode === 'especes' ? 'en espèces' : g.mode === 'carte' ? 'par carte' : 'par chèque'}`, montant: g.montant })),
      argent: tous.filter(g => !['ouverture', 'reglement', 'timbre'].includes(g.nature)).map(g => ({ texte: `${nom(g)}${g.motif ? ` : ${g.motif}` : ''}`, qui: qui(g), montant: g.montant, entre: ['monnaie', 'apport', 'de_caisse'].includes(g.nature) })),
      ouvertures: tous.filter(g => g.nature === 'ouverture').map(g => ({ texte: g.motif, qui: qui(g) })),
    };
  }
  // Ce qu'un ticket peut encore rendre, article par article : ce qui a été vendu, moins ce que ses
  // avoirs ont déjà repris. On ne rend pas deux fois le même stylo.
  function resteARendre(data, ticket) {
    const repris = {};
    ((data || {}).documents || []).filter(d => d.type === 'avoir' && d.creditOf === ticket.id && d.status !== 'brouillon')
      .forEach(a => (a.lines || []).forEach((l, i) => {
        const k = l.ligneTicket != null ? l.ligneTicket : i;
        repris[k] = round3((repris[k] || 0) + (Number(l.qty) || 0));
      }));
    return (ticket.lines || []).map((l, i) => ({ i, label: l.label, unit: l.unit || '', vendu: Number(l.qty) || 0,
      rendu: repris[i] || 0, reste: round3(Math.max(0, (Number(l.qty) || 0) - (repris[i] || 0))) }));
  }
  // (1.390.386) Ce que vaut un retour : `net`, le montant de l'avoir ; `argent`, ce qui sort vraiment (un ticket que le client doit
  // encore voit d'abord sa dette diminuer). La fenêtre l'annonce et l'avoir le fait : une seule fonction, avec la règle de calcul
  // du ticket (`prixTtc`). La fenêtre comptait hors taxes d'abord : trois paquets à 1,200 DT s'annonçaient 3,599 et se rendaient 3,600.
  function montantDuRetour(data, company, ticket, lignes) {
    const co = company || {}, du = invoiceBalance(ticket, data, co).remaining;
    const net = computeTotals({ type: 'avoir', ...(ticket.prixTtc === true ? { prixTtc: true } : {}), discountRate: Number(ticket.discountRate) || 0, lines: lignes, applyStamp: false, regimeTva: ticket.regimeTva || regimeOf(co).id, currency: ticket.currency || co.currency }, co).netToPay;
    return { net, argent: du > 0 ? round3(Math.max(0, net - du)) : net };
  }
  // Rendre un article au comptoir : un AVOIR sur le ticket (la série légale des avoirs), et l'argent
  // rendu comme un règlement NÉGATIF sur le ticket — la règle du trop-perçu (10.14.0) : le reste du
  // ticket revient à zéro, la caisse voit une sortie, et l'article revient au stock par l'avoir.
  // `qtes` : { indexDeLigne: quantité rendue }. Prend un numéro : garde-fous d'abord (règle 6.0.0).
  function remboursementDeTicket(data, company, ticket, qtes, opts) {
    const o = opts || {};
    const co = company || {};
    const jour = o.date || today();
    const mode = o.mode || 'especes';
    const reste = resteARendre(data, ticket);
    const lignes = [];
    reste.forEach(r => {
      const q = Math.min(r.reste, Math.max(0, Number((qtes || {})[r.i]) || 0));
      if (!(q > 0)) return;
      const l = ticket.lines[r.i];
      lignes.push({ itemId: l.itemId || '', label: l.label, unit: l.unit || '', qty: q, unitPrice: Number(l.unitPrice) || 0, vatRate: Number(l.vatRate) || 0, ...(Number(l.discount) ? { discount: l.discount } : {}), ligneTicket: r.i });
    });
    if (!lignes.length) return { ok: false, motif: 'Choisis au moins un article à rendre.' };
    const { argent } = montantDuRetour(data, co, ticket, lignes);
    // Le compte d'où sort l'argent rendu, AVANT de prendre le numéro de l'avoir (6.0.0) : sans lui,
    // un avoir numéroté partirait sans que l'argent sorte d'aucun compte.
    if (argent && !compteDuMode(data, mode)) return { ok: false, motif: mode === 'especes' || mode === 'bon' ? 'Aucun compte de caisse : crée la caisse, ou rends l\'argent par carte ou par chèque.' : MOTIF_SANS_BANQUE };
    const maintenant = o.maintenant || Date.now();
    const avoir = {
      id: uid(), type: 'avoir', number: nextNumber(data, 'avoir', jour), status: 'émis', date: jour, dueDate: '',
      clientId: ticket.clientId || '', subject: `Retour sur le ticket ${ticket.number}`, reference: '',
      creditOf: ticket.id, creditOfNumber: ticket.number, creditReason: String(o.motif || '').trim(),
      ...(ticket.prixTtc === true ? { prixTtc: true } : {}),
      lines: lignes, discountRate: Number(ticket.discountRate) || 0, applyStamp: false, stampFee: 0, regimeTva: ticket.regimeTva || regimeOf(co).id,
      notes: '', withholdingRate: 0, lang: 'fr', currency: ticket.currency || co.currency, exchangeRate: '',
      payments: [], createdAt: maintenant, issuedTs: maintenant
    };
    const montant = computeTotals(avoir, co).netToPay;
    // En bon d'achat, rien ne sort : l'avoir est dû au client, qui le dépensera.
    const paiement = !argent || mode === 'bon' ? null : { id: uid(), date: jour, amount: -argent, method: mode, accountId: compteDuMode(data, mode), reference: avoir.number, note: `Rendu sur le ticket ${ticket.number}` };
    return { ok: true, avoir, paiement, montant, argent };
  }
  // L'heure d'un ticket : l'instant de l'encaissement, dans l'heure LOCALE du comptoir (un instant se
  // lit dans le calendrier de l'utilisateur, règle 5.2.3).
  function heureDuTicket(d) {
    const ts = Number((d || {}).issuedTs) || 0;
    if (ts < 1e11) return '';
    const t = new Date(ts);
    return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  }
  // Le ticket imprimé : une bande de 80 mm (ou 58 mm) de papier thermique. Tout y est TTC — c'est ce
  // que lit un client au comptoir — et la TVA se détaille par taux au pied, comme la loi le veut
  // d'une pièce de vente (À VÉRIFIER : les mentions exigées d'un ticket de caisse).
  // Les remises d'un ticket, nommées : celle du caissier, puis la récompense de fidélité (ce qu'elle a vraiment baissé).
  function remisesDuTicket(d, company) {
    const t = computeTotals(d, company || {}), tout = remiseTtc(t), f = ((d || {}).caisse || {}).fidelite;
    if (!t.discount) return [];
    if (!f || !f.valeur) return [[`Remise ${String(t.discountRate).replace('.', ',')} %`, tout]];
    const r0 = Number(f.remise) || 0, caissier = r0 ? remiseTtc(computeTotals({ ...d, discountRate: r0 }, company || {})) : 0;
    return [...(r0 ? [[`Remise ${String(r0).replace('.', ',')} %`, caissier]] : []), [`Fidélité (${f.utilises || f.points} points)`, round3(tout - caissier)]];
  }
  function ticketHtml(d, company, opts) {
    const o = opts || {};
    const co = company || {};
    const cur = d.currency || co.currency;
    const m = n => money(n, cur);
    const t = computeTotals(d, co);
    const largeur = Number(co.caisseLargeur) === 58 ? 58 : 80;
    const cl = (o.clientName || '').trim();
    const ca = d.caisse || {};
    // (1.390.386, S26) Qui a vendu, à quelle caisse s'il y en a plusieurs, et qui a accordé la remise ou le crédit : la fenêtre le
    // promettait (« le ticket portera son nom »), le ticket ne disait rien. Le prénom suffit au client ; un ticket d'avant n'en dit rien.
    const vendu = d.vendu || o.vendu || {}, prenom = nom => String(nom || '').trim().split(/\s+/)[0], accord = a => (a && a.approuvePar ? escapeHtml(prenom(a.approuvePar)) : '');
    // Chaque paiement sur sa ligne ; en espèces, ce que le client a donné, puis la monnaie rendue.
    const parts = paiementsDuTicket(d), dernier = parts.length - 1;
    const payes = parts.map((p, i) => [!i && ca.echange ? `Article repris (avoir ${ca.echange.avoir})` : nomDuMode(p.mode) || 'Payé', i === dernier && p.mode === 'especes' && ca.recu != null ? ca.recu : p.montant == null ? t.netToPay : p.montant]);
    const tva = Object.keys(t.vatByRate).map(Number).filter(r => t.vatByRate[r].base).sort((a, b) => a - b);
    const pied = String(co.caissePied || '').trim() || 'Merci de votre visite.';
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(d.number || 'Ticket')}</title><style>
      @page { size: ${largeur}mm auto; margin: 0; }
      * { box-sizing: border-box; }
      html, body { margin: 0; background: #fff; color: #000; }
      body { width: ${largeur}mm; padding: 4mm 3.5mm 6mm; font: 11px/1.35 "Helvetica Neue", Arial, sans-serif; }
      .c { text-align: center; }
      .co { font-weight: 700; font-size: 14px; }
      .muted { color: #333; }
      hr { border: 0; border-top: 1px dashed #000; margin: 2.5mm 0; }
      table { width: 100%; border-collapse: collapse; }
      td { vertical-align: top; padding: 0.4mm 0; }
      td.r { text-align: right; white-space: nowrap; padding-inline-start: 2mm; }
      .q { font-size: 10px; color: #333; }
      .tot td { font-size: 15px; font-weight: 700; padding-top: 1mm; }
      .exemple { border: 1px solid #000; text-align: center; font-weight: 700; margin-bottom: 2mm; padding: 1mm; }
    </style></head><body>
      ${o.exemple ? '<div class="exemple">EXEMPLE — pas un vrai ticket</div>' : ''}
      <div class="c co">${escapeHtml(co.name || '')}</div>
      <div class="c muted">${escapeHtml(co.address || '').replace(/\n/g, '<br>')}${co.phone ? '<br>Tél. ' + escapeHtml(co.phone) : ''}${co.matricule ? '<br>MF ' + escapeHtml(matriculeLisible(co.matricule)) : ''}</div>
      <hr>
      <table><tr><td><b>Ticket ${escapeHtml(d.number || '')}</b></td><td class="r">${escapeHtml(fmtDate(d.date))}${heureDuTicket(d) ? ' ' + heureDuTicket(d) : ''}</td></tr></table>
      ${vendu.par ? `<div>Servi par ${escapeHtml(prenom(vendu.par))}${vendu.caisse ? `, ${escapeHtml(vendu.caisse)}` : ''}</div>` : ''}
      ${cl ? `<div>Client : ${escapeHtml(cl)}</div>` : ''}
      <hr>
      <table>${t.lines.map(l => `<tr><td>${escapeHtml(l.label)}<div class="q">${escapeHtml(String(l.qty).replace('.', ','))}${uniteImport(l.unit) === 'kg' || uniteImport(l.unit) === 'g' ? ' ' + uniteImport(l.unit) : ''} × ${m(prixUnitaireTtc(l, l.ttc))}${Number(l.discount) ? ` (remise ${escapeHtml(String(l.discount).replace('.', ','))} %)` : ''}</div></td><td class="r">${m(l.ttc)}</td></tr>`).join('')}</table>
      <hr>
      <table>
        ${remisesDuTicket(d, co).map(([nom, montant]) => `<tr><td>${escapeHtml(nom)}</td><td class="r">− ${m(montant)}</td></tr>`).join('')}
        ${accord(d.remiseCaisse) ? `<tr><td colspan="2" class="q">Remise de ${escapeHtml(String(d.remiseCaisse.taux).replace('.', ','))} % accordée par ${accord(d.remiseCaisse)}</td></tr>` : ''}
        <tr><td>Total HT</td><td class="r">${m(t.netHT)}</td></tr>
        ${tva.map(r => `<tr><td>TVA ${r} % sur ${m(t.vatByRate[r].base)}</td><td class="r">${m(t.vatByRate[r].vat)}</td></tr>`).join('')}
        ${t.stamp ? `<tr><td>Timbre fiscal</td><td class="r">${m(t.stamp)}</td></tr>` : ''}
        <tr class="tot"><td>TOTAL TTC</td><td class="r">${m(t.netToPay)}</td></tr>
      </table>
      <hr>
      <table>
        ${payes.map(([nom, montant]) => `<tr><td>${escapeHtml(nom)}</td><td class="r">${m(montant)}</td></tr>`).join('')}
        ${ca.rendu ? `<tr><td>Rendu</td><td class="r">${m(ca.rendu)}</td></tr>` : ''}
        ${accord(d.creditCaisse) ? `<tr><td colspan="2" class="q">Crédit accordé par ${accord(d.creditCaisse)}</td></tr>` : ''}
      </table>
      <hr>
      ${o.facture ? `<div class="c"><b>Facturé : ${escapeHtml(o.facture.number)}</b>, le ${escapeHtml(fmtDate(o.facture.date))}</div><hr>` : ''}
      ${(ca.fidelite || {}).solde != null ? `<div class="c">Fidélité : ${ca.fidelite.gagnes ? `+${ca.fidelite.gagnes} points, ` : ''}<b>${ca.fidelite.solde} points</b> au total</div><hr>` : ''}
      <div class="c">${escapeHtml(pied).replace(/\n/g, '<br>')}</div>
    </body></html>`;
  }
  // (1.390.371) Le reçu d'un client qui règle son compte au comptoir, sur la même bande que le ticket.
  function recuDeCompteHtml(r, company) {
    // (1.390.395, Y8) Il parle la langue de la fiche du client, comme ses factures (`r.lang`).
    const en = r.lang === 'en', mot = (fr, anglais) => (en ? anglais : fr);
    const co = company || {}, m = v => money(Number(v), co.currency, null, r.lang), largeur = Number(co.caisseLargeur) === 58 ? 58 : 80;
    return `<!doctype html><html lang="${mot('fr', 'en')}"><head><meta charset="utf-8"><title>${mot('Reçu de', 'Receipt from')} ${escapeHtml(r.nom)}</title><style>
      @page { size: ${largeur}mm auto; margin: 0; } html, body { margin: 0; background: #fff; color: #000; }
      body { width: ${largeur}mm; padding: 4mm 3.5mm 6mm; font: 12px/1.45 "Helvetica Neue", Arial, sans-serif; box-sizing: border-box; }
      .c { text-align: center; } .co { font-weight: 700; font-size: 14px; } hr { border: 0; border-top: 1px dashed #000; margin: 2.5mm 0; }
      table { width: 100%; border-collapse: collapse; } td.r { text-align: right; white-space: nowrap; } .tot td { font-weight: 700; font-size: 14px; }
    </style></head><body><div class="c co">${escapeHtml(co.name || '')}</div>${co.matricule ? `<div class="c">${mot('MF', 'Tax ID')} ${escapeHtml(matriculeLisible(co.matricule))}</div>` : ''}
      <hr><div class="c"><b>${mot('Reçu', 'Receipt')}</b></div><div>${mot(`Le ${escapeHtml(fmtDate(r.date))}, de`, `${escapeHtml(fmtDateLangue(r.date, 'en'))}, from`)} ${escapeHtml(r.nom)}</div><hr>
      <table><tr class="tot"><td>${mot('Reçu', 'Received')} ${r.mode === 'especes' ? mot('en espèces', 'in cash') : r.mode === 'carte' ? mot('par carte', 'by card') : mot('par chèque', 'by cheque')}</td><td class="r">${m(r.montant)}</td></tr>
        ${(r.pieces || []).length ? `<tr><td colspan="2">${mot('Pour', 'For')} ${escapeHtml(en ? r.pieces.join(', ') : liste(r.pieces))}</td></tr>` : ''}
        <tr><td>${mot('Reste dû', 'Balance due')}</td><td class="r">${m(r.reste)}</td></tr></table></body></html>`;
  }
  // Le bilan de la journée, sur la même bande de papier : ce que le tiroir doit contenir.
  // (plateforme, brique 126) Le Z imprimé : la même bande que le ticket et le bilan (80 ou 58 mm). Ses chiffres sont
  // ceux que le serveur a figés à la fermeture, en texte : rien ne se recompte ici.
  // (1.390.397, essai S40) Le Z reconnaît un fond mal tapé : ce qui manque au tiroir est ce que son ouverture avait trouvé de plus (ou
  // l'inverse), à quelques pièces près. `reste` : le vrai écart. Une vendeuse était accusée de 90 DT que personne n'avait pris.
  function fondSansDouteMalTape(z) {
    const v = Number((z || {}).fondEcart) || 0, e = Number((z || {}).ecart) || 0, reste = round3(v + e);
    return v && e && (v > 0) !== (e > 0) && Math.abs(reste) < Math.min(1, Math.abs(v) / 2) ? { tape: v, reste } : null;
  }
  // Ce que le Z dit de son écart, à l'écran comme sur le rouleau ; vide, il n'a rien à rapprocher.
  function phraseDuFond(z, company) {
    const m = v => money(Math.abs(Number(v)), (company || {}).currency), doute = fondSansDouteMalTape(z), dit = (z || {}).fondMalTape;
    const vrai = r => (Math.abs(r) < 0.0005 ? 'le tiroir tombait juste' : r < 0 ? `il ne manquait que ${m(r)}` : `il n'y avait que ${m(r)} de trop`);
    if (dit) return `Le fond était mal tapé à l'ouverture (dit par ${dit.par} le ${fmtDate(dit.le)}) : ${vrai(round3((Number(z.fondEcart ?? dit.ecart) || 0) + (Number(z.ecart) || 0)))}.`; // un Z d'avant la 1.390.397 ne garde pas `fondEcart` : la réponse le porte
    return !doute ? '' : `${doute.tape > 0 ? 'Il ne manque sans doute rien' : 'Il n\'y a sans doute rien de trop'} : à l'ouverture, le fond tapé ${doute.tape > 0 ? 'dépassait' : 'était en dessous'} de ${m(doute.tape)} ${doute.tape > 0 ? 'ce' : 'de ce'} que SkanFact gardait.`;
  }
  // (1.390.397, revue UE2) L'écart à partir duquel la fermeture propose de recompter. Vide : 5 dinars, une valeur proposée et À RÉGLER par
  // chaque entreprise ; c'est la plus grosse pièce, donc la plus petite coupure dont l'oubli se voit. En dessous, une journée de
  // monnaie rendue suffit. Zéro : jamais.
  function recompterDes(company) {
    const v = (company || {}).caisseRecompterDes, n = Number(v);
    return v == null || v === '' || !(n >= 0) ? 5 : n;
  }
  // Un gros écart se recompte avant le Z, et s'explique s'il reste après. Pas celui que l'ouverture explique déjà (`fondSansDouteMalTape`).
  function grosEcart(z, company) {
    const des = recompterDes(company);
    return des > 0 && Math.abs(Number(z.ecart) || 0) >= des && !fondSansDouteMalTape(z);
  }
  function zHtml(z, company) {
    const co = company || {};
    const m = v => money(Number(v), co.currency);
    const largeur = Number(co.caisseLargeur) === 58 ? 58 : 80;
    const quand = x => (x ? new Date(x).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
    const MODES = { especes: 'Espèces', carte: 'Carte', cheque: 'Chèque', bon: 'Bons d\'achat' };
    const ligne = (l, v, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${l}</td><td class="r">${v}</td></tr>`;
    const tiroir = gestesDuTiroir(z);
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${z.enCours ? 'Relevé de caisse (X)' : 'Z de caisse'} ${escapeHtml(quand(z.enCours ? z.releveLe : z.fermeeLe))}</title><style>
      @page { size: ${largeur}mm auto; margin: 0; }
      html, body { margin: 0; background: #fff; color: #000; }
      body { width: ${largeur}mm; padding: 4mm 3.5mm 6mm; font: 11px/1.4 "Helvetica Neue", Arial, sans-serif; }
      .c { text-align: center; } .co { font-weight: 700; font-size: 14px; }
      hr { border: 0; border-top: 1px dashed #000; margin: 2.5mm 0; }
      table { width: 100%; border-collapse: collapse; } td.r { text-align: right; white-space: nowrap; }
      .tot td { font-weight: 700; font-size: 13px; }
    </style></head><body>
      <div class="c co">${escapeHtml(co.name || '')}</div>
      <div class="c"><b>${z.enCours ? 'Relevé en cours de journée (X)' : 'Z de caisse'}</b></div>
      <div>Ouverte le ${escapeHtml(quand(z.ouverteLe))} par ${escapeHtml(z.ouvertePar || '')}</div>
      <div>${z.enCours ? `Relevé le ${escapeHtml(quand(z.releveLe))}, caisse ouverte` : `Fermée le ${escapeHtml(quand(z.fermeeLe))} par ${escapeHtml(z.fermePar || '')}`}</div>
      <div>${z.caisse ? `Caisse : ${escapeHtml(z.caisse)}<br>` : ''}Poste : ${escapeHtml(z.appareil || '')}</div>
      <hr>
      <table>
        ${ligne('Tickets', z.nombre ? `${z.nombre} (${escapeHtml(z.premier || '')} à ${escapeHtml(z.dernier || '')})` : '0')}
        ${/* (1.390.386, S6) Le relevé d'un caissier, pendant sa session, ne porte aucun total : il compte son tiroir sans le voir. */''}${z.total == null ? '' : ligne('Dont TVA', m(z.tva)) + ligne('Ventes TTC', m(z.total), 'tot')}
        ${(z.avoirs || []).length ? ligne(`Retours : ${z.avoirs.map(a => escapeHtml(a.numero)).join(', ')}`, `− ${m(z.retoursTtc)}`) + ligne('Net des ventes', m(z.net), 'tot')
          + (z.tvaNette == null || !(Number(z.tva) || Number(z.tvaNette)) ? '' : ligne('TVA des retours', `− ${m(round3(z.tva - z.tvaNette))}`) + ligne('TVA nette, retours déduits', m(z.tvaNette))) : ''}
      </table>
      <hr>
      <table>
        ${Object.entries(z.parMode || {}).map(([k, v]) => ligne(MODES[k] || escapeHtml(k), m(v))).join('')}
        ${Number(z.surCompte) ? ligne('Sur le compte des clients (non payé)', m(z.surCompte)) : ''}
        ${tiroir.reglements.map(g => ligne(`${escapeHtml(g.texte)} (${escapeHtml(g.qui)})`, m(g.montant))).join('')}
        ${z.bons ? ligne(`Rendu en bons d'achat (${z.bons.nombre})`, m(z.bons.montant)) : ''}
        ${Object.entries(z.rendu || {}).map(([k, v]) => ligne(`Rendu (${(MODES[k] || escapeHtml(k)).toLowerCase()})`, `− ${m(v)}`)).join('')}
      </table>
      <hr>
      <table>
        ${Number(z.sorties) ? ligne('Payé du tiroir pour la paie', `− ${m(z.sorties)}`) : ''}
        ${Number(z.autresSorties) ? ligne('Sorti du tiroir hors ventes (versements, achats, mouvements)', `− ${m(z.autresSorties)}`) : ''}
        ${Number(z.autresEntrees) ? ligne('Entré dans le tiroir hors ventes (factures, apports)', `+ ${m(z.autresEntrees)}`) : ''}
        ${tiroir.argent.map(g => ligne(`&nbsp;&nbsp;${escapeHtml(g.texte)} (${escapeHtml(g.qui)})`, `${g.entre ? '+' : '−'} ${m(g.montant)}`)).join('')}
        ${ligne('Fond de caisse', m(z.fond))}
        ${(z.fondCorrige || []).map(c => ligne(`&nbsp;&nbsp;Corrigé le ${escapeHtml(quand(c.le))} par ${escapeHtml(c.qui)}${c.approuvePar ? `, accord ${escapeHtml(Compta.deNom(c.approuvePar))}` : ''} ; avant`, m(c.avant))).join('')}
        ${z.attendu == null ? '' : ligne(z.enCours ? 'Le tiroir doit contenir' : 'Le tiroir devait contenir', m(z.attendu), 'tot')}
        ${z.enCours ? '' : ligne('Espèces comptées', m(z.compte))}
        ${(z.comptage || []).map(x => ligne(`&nbsp;&nbsp;${Number(x.nombre)} × ${Number(x.valeur) >= 1 ? `${Number(x.valeur)} DT` : `${Math.round(Number(x.valeur) * 1000)} millimes`}`, m(x.total))).join('')}
        ${z.premierCompte ? ligne(`&nbsp;&nbsp;Premier compte, le ${escapeHtml(quand(z.premierCompte.le))} par ${escapeHtml(z.premierCompte.par)}`, m(z.premierCompte.compte)) : ''}
        ${z.enCours ? '' : ligne('Écart', m(z.ecart), 'tot')}
      </table>
      ${!z.enCours && phraseDuFond(z, co) ? `<div>${escapeHtml(phraseDuFond(z, co))}</div>` : ''}
      ${z.motifEcart ? `<div>Mot sur l'écart (${escapeHtml(z.motifEcart.par)}) : ${escapeHtml(z.motifEcart.motif)}</div>` : ''}
      ${tiroir.ouvertures.length ? `<hr><div><b>Tiroir ouvert sans vente : ${tiroir.ouvertures.length} fois</b></div>${tiroir.ouvertures.map(g => `<div>${escapeHtml(g.texte)} (${escapeHtml(g.qui)})</div>`).join('')}` : ''}
      <hr>
      <div class="c">${z.enCours ? 'La caisse reste ouverte : ces chiffres bougent jusqu\'au Z.' : 'Le Z est figé : il garde ces chiffres.'}</div>
    </body></html>`;
  }
  function bilanCaisseHtml(bilan, company) {
    const co = company || {};
    const cur = co.currency;
    const m = n => money(n, cur);
    const largeur = Number(co.caisseLargeur) === 58 ? 58 : 80;
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bilan de caisse ${escapeHtml(fmtDate(bilan.jour))}</title><style>
      @page { size: ${largeur}mm auto; margin: 0; }
      html, body { margin: 0; background: #fff; color: #000; }
      body { width: ${largeur}mm; padding: 4mm 3.5mm 6mm; font: 11px/1.4 "Helvetica Neue", Arial, sans-serif; }
      .c { text-align: center; } .co { font-weight: 700; font-size: 14px; }
      hr { border: 0; border-top: 1px dashed #000; margin: 2.5mm 0; }
      table { width: 100%; border-collapse: collapse; } td.r { text-align: right; white-space: nowrap; }
      .tot td { font-weight: 700; font-size: 14px; }
    </style></head><body>
      <div class="c co">${escapeHtml(co.name || '')}</div>
      <div class="c">Bilan de caisse du ${escapeHtml(fmtDate(bilan.jour))}</div>
      <hr>
      <table>
        <tr><td>Tickets</td><td class="r">${bilan.nombre}</td></tr>
        <tr><td>Articles vendus</td><td class="r">${String(bilan.articles).replace('.', ',')}</td></tr>
        <tr><td>Dont TVA</td><td class="r">${m(bilan.tva)}</td></tr>
        <tr class="tot"><td>Ventes TTC</td><td class="r">${m(bilan.total)}</td></tr>
        ${bilan.retours ? `<tr><td>Retours (${escapeHtml(bilan.avoirs.join(', '))})</td><td class="r">− ${m(bilan.retoursTtc)}</td></tr><tr class="tot"><td>Net du jour</td><td class="r">${m(bilan.net)}</td></tr>${bilan.tva || bilan.tvaNette ? `<tr><td>TVA des retours</td><td class="r">− ${m(round3(bilan.tva - bilan.tvaNette))}</td></tr><tr><td>TVA nette, retours déduits</td><td class="r">${m(bilan.tvaNette)}</td></tr>` : ''}` : ''}
      </table>
      <hr>
      <table>${MODES_CAISSE.map(([k, l]) => `<tr><td>${l}</td><td class="r">${m(bilan.parMode[k] || 0)}</td></tr>`).join('')}
        ${bilan.bons ? `<tr><td>Bons d'achat</td><td class="r">${m(bilan.bons)}</td></tr>` : ''}
        ${bilan.surCompte ? `<tr><td>Sur le compte des clients</td><td class="r">${m(bilan.surCompte)}</td></tr>` : ''}
        ${bilan.rembourse ? `<tr><td>Dont remboursé</td><td class="r">− ${m(bilan.rembourse)}</td></tr>` : ''}</table>
      <hr>
      ${/* (1.390.399, S18) Un jour passé : ce que ses Z disent, caisse par caisse. */''}${(bilan.z || []).map(z => `<table><tr class="tot"><td>Z${z.caisse ? ` de « ${escapeHtml(z.caisse)} »` : ''} : devait contenir</td><td class="r">${m(Number(z.attendu))}</td></tr><tr><td>Compté</td><td class="r">${m(Number(z.compte))}</td></tr></table>`).join('')}${bilan.z ? '' : bilan.tiroir != null ? `<table class="tot"><tr><td>Le tiroir doit contenir</td><td class="r">${m(bilan.tiroir)}</td></tr></table><div class="c">fond de caisse et jours précédents compris</div>` : `<div class="c">Espèces du jour : <b>${m(bilan.especes)}</b></div>`}
    </body></html>`;
  }
  // ---------- l'import depuis un tableur (10.14.0) ----------
  //
  // Quelqu'un qui démarre sur SkanFact a presque toujours DÉJÀ une liste : ses clients dans un
  // tableur, ses prix dans un fichier, ou ce que son ancien logiciel sait exporter. Les retaper un
  // à un dans un formulaire, personne ne le fait — et l'application reste vide le jour où l'on
  // voulait s'en servir. C'est la leçon du Cabinet (6.8.0 : « l'ajout se fait en collant une liste
  // depuis un tableur »), jamais portée à l'app entreprise.
  //
  // On COLLE : une sélection copiée dans Excel, LibreOffice ou Google Sheets arrive en tabulations.
  // Un fichier CSV s'ouvre aussi (point-virgule à la française, virgule à l'anglaise). Tout ce qui
  // DÉCIDE vit ici, pur : quelles colonnes, quelles lignes entrent, lesquelles existent déjà,
  // lesquelles sont refusées et pourquoi. L'écran montre le plan et l'applique, rien d'autre.
  //
  // Chaque champ porte les titres de colonne qu'on lui connaît (sans accents ni ponctuation) et le
  // séparateur qui joint deux colonnes du même champ (« Adresse 1 » et « Adresse 2 », « Nom » et
  // « Prénom »). Un champ NOMBRE ne se joint pas : la première colonne gagne.
  const IMPORT_CHAMPS = {
    clients: [
      { k: 'name', label: 'Nom / raison sociale', joint: ' ', noms: ['nom', 'noms', 'nom client', 'nom du client', 'client', 'clients', 'raison sociale', 'raison soc', 'denomination', 'denomination sociale', 'societe', 'entreprise', 'nom raison sociale', 'nom ou raison sociale', 'nom et prenom', 'nom prenom', 'prenom', 'nom complet', 'customer', 'customer name', 'name', 'company', 'company name', 'tiers', 'intitule'] },
      { k: 'contact', label: 'Personne à contacter', joint: ' ', noms: ['contact', 'personne a contacter', 'interlocuteur', 'responsable', 'nom du contact', 'contact name', 'gerant', 'representant'] },
      { k: 'matricule', label: 'Matricule fiscal / CIN', joint: ' ', noms: ['matricule', 'matricule fiscal', 'mf', 'm f', 'identifiant fiscal', 'id fiscal', 'identifiant unique', 'code tva', 'n tva', 'num tva', 'numero tva', 'cin', 'n cin', 'numero cin', 'mf cin', 'matricule fiscal cin', 'tax id', 'vat number', 'vat id'] },
      { k: 'phone', label: 'Téléphone', joint: ' / ', noms: ['telephone', 'telephones', 'tel', 'tel fixe', 'tel portable', 'portable', 'mobile', 'gsm', 'phone', 'telephone portable', 'telephone mobile', 'telephone fixe', 'numero de telephone', 'n telephone', 'num tel', 'fixe'] },
      { k: 'email', label: 'Email', joint: ', ', noms: ['email', 'e mail', 'emails', 'mail', 'courriel', 'adresse email', 'adresse e mail', 'adresse mail', 'email address', 'e mail address', 'mel'] },
      { k: 'address', label: 'Adresse', joint: '\n', noms: ['adresse', 'adresse postale', 'address', 'rue', 'siege', 'siege social', 'adresse 1', 'adresse ligne 1', 'adresse 2', 'adresse ligne 2', 'street'] },
      { k: 'complement', label: 'Code postal, ville, pays', joint: ' ', noms: ['code postal', 'cp', 'ville', 'localite', 'gouvernorat', 'delegation', 'pays', 'city', 'zip', 'zip code', 'postal code', 'country', 'region', 'cite'] },
      { k: 'notes', label: 'Notes internes', joint: '\n', noms: ['notes', 'note', 'remarque', 'remarques', 'commentaire', 'commentaires', 'observation', 'observations', 'memo', 'comment', 'comments'] }
    ],
    catalogue: [
      { k: 'label', label: 'Désignation', joint: ' ', noms: ['designation', 'libelle', 'intitule', 'produit', 'produits', 'article', 'articles', 'prestation', 'prestations', 'service', 'services', 'nom', 'nom du produit', 'nom produit', 'nom de l article', 'item', 'product', 'product name', 'name', 'titre', 'description courte'] },
      { k: 'description', label: 'Description', joint: '\n', noms: ['description', 'descriptif', 'detail', 'details', 'description longue', 'caracteristiques'] },
      { k: 'unitPrice', label: 'Prix unitaire HT', nombre: true, noms: ['prix', 'prix ht', 'prix unitaire', 'prix unitaire ht', 'pu', 'pu ht', 'p u', 'p u ht', 'prix de vente', 'prix de vente ht', 'pv', 'pv ht', 'tarif', 'tarif ht', 'price', 'unit price', 'montant', 'montant ht', 'prix hors taxe', 'prix hors taxes', 'prix unitaire hors taxe'] },
      { k: 'unitPriceTTC', label: 'Prix unitaire TTC', nombre: true, noms: ['prix ttc', 'pu ttc', 'p u ttc', 'prix unitaire ttc', 'prix de vente ttc', 'pv ttc', 'tarif ttc', 'montant ttc', 'prix toutes taxes', 'prix toutes taxes comprises'] },
      { k: 'unitCost', label: 'Coût de revient HT', nombre: true, noms: ['cout', 'cout ht', 'cout de revient', 'cout unitaire', 'cout d achat', 'prix d achat', 'prix d achat ht', 'prix achat', 'pa', 'pa ht', 'p a', 'prix de revient', 'cost', 'unit cost', 'purchase price'] },
      { k: 'vatRate', label: 'TVA (%)', nombre: true, noms: ['tva', 'tva %', 'taux tva', 'taux tva %', 'taux de tva', 'vat', 'vat %', 'taxe', 'tax', 'taux'] },
      { k: 'unit', label: 'Unité', joint: ' ', noms: ['unite', 'unites', 'u', 'unit', 'unite de vente', 'conditionnement', 'uv'] },
      { k: 'initialQty', label: 'Stock de départ', nombre: true, noms: ['stock', 'quantite', 'qte', 'qt', 'quantite en stock', 'qte en stock', 'stock initial', 'stock actuel', 'stock de depart', 'en stock', 'quantity', 'qty', 'inventaire'] },
      // (1.390.514) Le dépôt où se trouve cette quantité. À son titre exact seulement : « Stock magasin » est une quantité, « Prix magasin » un prix.
      { k: 'depot', label: 'Dépôt', joint: ' ', noms: ['depot', 'depots', 'nom du depot', 'depot de stockage', 'lieu de stockage', 'magasin', 'magasins', 'nom du magasin', 'entrepot', 'entrepots', 'point de vente', 'site', 'agence', 'warehouse', 'store', 'store name', 'branch'] },
      // (essai « stock », 14/12/2026) Ce que la fiche d'un article a, l'import le prend aussi : sa famille, son seuil d'alerte
      // et son emplacement. Cent cinq articles arrivaient sans classement ni seuil, à reprendre fiche par fiche.
      { k: 'famille', label: 'Famille', joint: ' ', noms: ['famille', 'famille d article', 'famille article', 'categorie', 'categorie article', 'categorie produit', 'rayon', 'gamme', 'category', 'product category'] },
      // (1.390.386, S4) Une robe a quatre tailles et trois couleurs : leurs colonnes tombaient sur « Ignorer » sans un mot, et douze
      // articles portaient le même nom. Reconnues à leur titre exact, elles s'ajoutent au nom (`nomDecline`) et se gardent à part.
      { k: 'taille', label: 'Taille (s\'ajoute au nom)', joint: ' ', noms: ['taille', 'tailles', 'pointure', 'pointures', 'size'] },
      { k: 'couleur', label: 'Couleur (s\'ajoute au nom)', joint: ' ', noms: ['couleur', 'couleurs', 'coloris', 'teinte', 'color', 'colour'] },
      { k: 'minStock', label: 'Seuil d\'alerte', nombre: true, noms: ['seuil', 'seuil d alerte', 'seuil alerte', 'stock minimum', 'stock mini', 'stock min', 'minimum', 'mini', 'stock d alerte', 'stock de securite', 'reorder point', 'min stock'] },
      { k: 'stockCible', label: 'Stock à atteindre', nombre: true, noms: ['stock max', 'stock maxi', 'stock maximum', 'maximum', 'maxi', 'stock a atteindre', 'stock cible', 'stock objectif', 'max stock'] },
      { k: 'location', label: 'Emplacement', joint: ' ', noms: ['emplacement', 'emplacement stock', 'casier', 'etagere', 'allee', 'localisation', 'location', 'bin', 'bin location'] }
    ]
  };
  // (plateforme) Des titres que d'autres logiciels écrivent (docs/etudes/FORMATS-REPRISE.md) : Odoo (en anglais
  // « Display Name », « Street2 » ; en français « Unité de mesure », « Quantité disponible » — « Nom affiché » et « Rue 2 »
  // se lisaient déjà par leurs mots), Sage (« N° identifiant »), un stock au coût moyen pondéré.
  const autresTitres = (type, k, noms) => { const c = IMPORT_CHAMPS[type].find(x => x.k === k); noms.forEach(n => { if (!c.noms.includes(n)) c.noms.push(n); }); };
  autresTitres('clients', 'name', ['display name']);
  autresTitres('clients', 'address', ['street2']);
  autresTitres('clients', 'matricule', ['matricule fiscale', 'n identifiant', 'numero identifiant', 'numero d identification fiscale', 'identification fiscale']);
  autresTitres('catalogue', 'unit', ['unite de mesure', 'udm']);
  autresTitres('catalogue', 'initialQty', ['quantite disponible', 'qte disponible', 'stock disponible', 'quantite en main']);
  autresTitres('catalogue', 'unitCost', ['cout moyen', 'cout moyen pondere', 'prix moyen pondere', 'pmp', 'cump']);
  autresTitres('catalogue', 'unitPrice', ['p v', 'prix passant', 'prix public', 'prix client']);
  // La référence d'un article : le code que la douchette lit à la caisse. Elle se reconnaît à son titre exact
  // seulement (« Code TVA » n'en est pas une).
  IMPORT_CHAMPS.catalogue.splice(1, 0, { k: 'code', label: 'Code-barres ou référence', joint: ' ', noms: ['code', 'code article', 'code produit', 'reference', 'ref', 'reference article', 'reference interne', 'ref interne', 'sku', 'code barre', 'code barres', 'code a barres', 'ean', 'barcode', 'internal reference'] });
  // (1.390.492) La référence de l'usine, à côté du code de l'entreprise : elle distingue deux articles du même nom. Elle se perdait sans un mot.
  IMPORT_CHAMPS.catalogue.splice(2, 0, { k: 'ref', label: 'Réf. fournisseur', joint: ' ', noms: ['reference fournisseur', 'ref fournisseur', 'reference du fournisseur', 'ref fourn', 'reference usine', 'reference fabricant', 'ref fabricant', 'supplier reference', 'supplier ref', 'vendor reference'] });
  // Les fournisseurs : les colonnes des clients, sans celles qui ne nomment qu'un client, plus leur banque et leur RIB.
  const SEULEMENT_CLIENT = ['client', 'clients', 'nom client', 'nom du client', 'customer', 'customer name'];
  IMPORT_CHAMPS.fournisseurs = IMPORT_CHAMPS.clients.flatMap(c => {
    if (c.k === 'name') return [{ ...c, noms: c.noms.filter(n => !SEULEMENT_CLIENT.includes(n)).concat(['fournisseur', 'fournisseurs', 'nom fournisseur', 'nom du fournisseur', 'raison sociale fournisseur', 'supplier', 'supplier name', 'vendor', 'vendor name']) }];
    if (c.k !== 'notes') return [c];
    return [
      { k: 'bank', label: 'Banque', joint: ' ', noms: ['banque', 'bank', 'nom de la banque', 'nom banque', 'etablissement bancaire', 'domiciliation', 'domiciliation bancaire', 'bank name'] },
      { k: 'rib', label: 'RIB', joint: ' ', noms: ['rib', 'r i b', 'rib bancaire', 'iban', 'releve d identite bancaire', 'compte bancaire', 'coordonnees bancaires', 'bank account', 'account number'] },
      c];
  });
  // (1.390.219, l'essai d'Amira et du grossiste de Sfax, 12/12/2026) Les conditions d'un client se reprennent aussi :
  // sa retenue à la source, son délai, son plafond de crédit, sa catégorie de prix — sans elles, chaque fiche était à
  // rouvrir une à une, et une liste de prix « Revendeurs » ne touchait personne. La ville a sa case sur la fiche : elle y
  // va (elle se collait au bout de l'adresse). Le fournisseur reprend sa retenue et son délai ; sa ville reste dans son
  // adresse (sa fiche n'a pas de case « ville »).
  const CONDITIONS_IMPORT = [
    { k: 'withholdingRate', label: 'Retenue à la source (%)', nombre: true, noms: ['retenue', 'retenue a la source', 'taux de retenue', 'taux retenue', 'taux rs', 'rs', 'rs %', 'ras', 'retenue %', 'taux de retenue a la source'] },
    { k: 'paymentTermsDays', label: 'Délai de paiement (jours)', nombre: true, noms: ['delai', 'delai de paiement', 'delai paiement', 'delai de reglement', 'delai reglement', 'conditions de paiement', 'echeance', 'jours', 'payment terms'] }
  ];
  const SEULEMENT_FICHE_CLIENT = [
    { k: 'creditLimit', label: 'Plafond de crédit', nombre: true, noms: ['plafond', 'plafond de credit', 'plafond credit', 'encours', 'encours autorise', 'encours maximum', 'credit autorise', 'credit maximum', 'limite de credit', 'credit limit'] },
    { k: 'categorieTarif', label: 'Catégorie de prix', joint: ' ', noms: ['categorie', 'categorie client', 'categorie de prix', 'categorie tarif', 'categorie tarifaire', 'type', 'type de client', 'type client', 'famille client', 'tarif client'] }
  ];
  const VILLES = ['ville', 'localite', 'city', 'cite'], PAYS = ['pays', 'country'];
  // (1.390.273, l'essai du comptable qui garde Sage, n° 10) Un ancien logiciel exporte SES tiers en une liste, clients et
  // fournisseurs mêlés, avec une colonne qui dit lequel. Cette colonne se lit : un fournisseur collé dans les clients est
  // laissé de côté, et le dit (« il va dans tes fournisseurs ») ; il devenait un client.
  const TYPE_TIERS = { k: 'tiersType', label: 'Client ou fournisseur', joint: ' ', noms: ['type de tiers', 'type tiers', 'nature du tiers', 'nature tiers', 'nature', 'genre de tiers', 'categorie de tiers', 'client fournisseur', 'client ou fournisseur', 'type de compte'] };
  IMPORT_CHAMPS.clients = IMPORT_CHAMPS.clients.flatMap(c => {
    // (1.390.388) Le pays aussi a sa case : collé au code postal (« 10969 Allemagne »), il s'imprimait avant la ville.
    if (c.k === 'complement') return [{ ...c, label: 'Code postal, région', noms: c.noms.filter(n => !VILLES.includes(n) && !PAYS.includes(n)) },
      { k: 'city', label: 'Ville', joint: ' ', noms: VILLES.slice() }, { k: 'country', label: 'Pays', joint: ' ', noms: PAYS.slice() }];
    if (c.k === 'notes') return [...CONDITIONS_IMPORT, ...SEULEMENT_FICHE_CLIENT, TYPE_TIERS, c];
    return [c];
  });
  // Chez les fournisseurs, « Type » n'est pas une catégorie de prix : c'est client ou fournisseur.
  IMPORT_CHAMPS.fournisseurs = IMPORT_CHAMPS.fournisseurs.flatMap(c => (c.k === 'notes' ? [...CONDITIONS_IMPORT, { ...TYPE_TIERS, noms: [...TYPE_TIERS.noms, 'type'] }, c] : [c]));
  // Quand le titre exact n'est pas connu, un MOT du titre peut décider — dans cet ordre, parce que
  // « Adresse email » est un email et « Prix TTC » un prix TTC, pas une adresse ni un prix HT. Les
  // mots LARGES (« client », « produit », « tva », « prix ») ne décident pas d'un titre qui parle
  // d'un code : « Code client » est un code, pas le nom du client, et joint au nom il donnerait
  // « Dupont C-0042 » sur chaque facture (le troisième élément d'une règle porte ce veto).
  const IMPORT_MOTS = {
    clients: [['email', /\b(e ?mail|courriel|mails?)\b/], ['phone', /\b(tel|telephone|portable|mobile|gsm|phone|fixe)\b/],
      ['matricule', /\b(matricule|mf|fiscal|cin)\b/], ['complement', /\b(ville|postal|pays|gouvernorat|localite|cp)\b/],
      ['address', /\b(adresse|address|rue)\b/], ['contact', /\b(contact|interlocuteur|responsable)\b/, true],
      ['notes', /\b(notes?|remarques?|commentaires?|observations?)\b/], ['name', /\b(nom|raison|societe|client|entreprise|denomination)\b/, true]],
    // (1.390.401) « Achat » seul ne dit pas un prix (« Compte achat », « Dernier achat »), « P.U.HT vente » en est un, et une unité
    // se dit en tête (« Unité stock ») : ailleurs, elle accompagne une quantité (« Stock en unités »).
    catalogue: [['famille', /\b(famille|rayon|gamme)\b/], ['location', /\b(emplacement|casier|etagere)\b/],
      ['unitPriceTTC', /\bttc\b/, true], ['unitCost', /\b(cout|revient)\b|^(?=.*\bachats?\b)(?=.*\b(prix|pu|p u|tarif|valeur|unitaire|ht|dt|tnd)\b)/], ['vatRate', /\b(tva|vat|taxe)\b/, true],
      ['unitPrice', /\b(prix|pu|p u|pv|p v|tarif|price|montant)\b/, true], ['unit', /^(type )?unites?\b/], ['initialQty', /\b(stock|quantite|qte|qty)\b/], ['unit', /\bunites?\b/],
      ['description', /\b(description|descriptif|details?)\b/], ['label', /\b(designation|libelle|produits?|articles?|prestations?|services?|nom|intitule)\b/, true]]
  };
  // (plateforme) Les fournisseurs : le RIB et la banque passent avant l'adresse (« Adresse de la banque » est une
  // banque) ; le nom se dit aussi « fournisseur ».
  IMPORT_MOTS.fournisseurs = [...IMPORT_MOTS.clients.filter(([k]) => ['email', 'phone', 'matricule'].includes(k)),
    ['rib', /\b(rib|iban)\b/], ['bank', /\b(banque|bank|domiciliation)\b/],
    ...IMPORT_MOTS.clients.filter(([k]) => !['email', 'phone', 'matricule', 'name'].includes(k)),
    ['name', /\b(nom|raison|societe|fournisseurs?|entreprise|denomination|supplier|vendor)\b/, true]];
  // (1.390.219) Les conditions se reconnaissent à un mot, avant l'adresse et le nom (« Type de client » est une
  // catégorie, pas un nom) ; la ville d'un client va dans sa case, celle d'un fournisseur reste dans son adresse.
  const MOTS_CONDITIONS = [['withholdingRate', /\b(retenue|rs|ras)\b/], ['paymentTermsDays', /\b(delai|echeance)\b/]];
  IMPORT_MOTS.clients = [...IMPORT_MOTS.clients.slice(0, 3), ...MOTS_CONDITIONS, ['creditLimit', /\b(plafond|encours|credit)\b/],
    ['categorieTarif', /\b(categorie|type)\b/], ['city', /\b(ville|localite|city)\b/], ['country', /\b(pays|country)\b/], ...IMPORT_MOTS.clients.slice(3)];
  IMPORT_MOTS.fournisseurs = [...IMPORT_MOTS.fournisseurs.slice(0, 3), ...MOTS_CONDITIONS, ...IMPORT_MOTS.fournisseurs.slice(3)];
  // (plateforme) 1.231.0 — les SALARIÉS par tableur (docs/revue-paie.md, M8) : une entreprise de vingt salariés qui arrive
  // ne retape pas vingt fiches. Les colonnes de la fiche, et ce qu'en écrivent les tableaux de paie (« Matricule CNSS »,
  // « Date d'embauche », « Salaire de base »).
  IMPORT_CHAMPS.salaries = [
    { k: 'name', label: 'Nom et prénom', joint: ' ', noms: ['nom', 'noms', 'nom et prenom', 'nom prenom', 'prenom nom', 'prenom', 'nom complet', 'salarie', 'salaries', 'employe', 'employes', 'nom du salarie', 'agent', 'personnel', 'name', 'employee', 'employee name', 'full name'] },
    { k: 'cin', label: 'CIN', joint: ' ', noms: ['cin', 'n cin', 'numero cin', 'num cin', 'carte d identite', 'piece d identite', 'id card'] },
    { k: 'cnss', label: 'N° CNSS', joint: ' ', noms: ['cnss', 'n cnss', 'numero cnss', 'num cnss', 'matricule cnss', 'n assure', 'numero assure', 'numero d assure', 'immatriculation cnss', 'n affiliation'] },
    { k: 'position', label: 'Poste', joint: ' ', noms: ['poste', 'fonction', 'emploi', 'qualification', 'metier', 'job', 'job title', 'position'] },
    { k: 'contract', label: 'Contrat', joint: ' ', noms: ['contrat', 'type de contrat', 'nature du contrat', 'type contrat', 'contract'] },
    { k: 'hireDate', label: 'Date d\'embauche', date: true, noms: ['date d embauche', 'embauche', 'date embauche', 'entree', 'date d entree', 'date entree', 'entre le', 'hire date', 'start date'] },
    { k: 'grossSalary', label: 'Salaire brut mensuel', nombre: true, noms: ['salaire', 'salaire brut', 'brut', 'salaire de base', 'salaire mensuel', 'brut mensuel', 'salaire brut mensuel', 'base', 'gross salary', 'salary', 'gross'] },
    { k: 'iban', label: 'RIB', joint: ' ', noms: ['rib', 'r i b', 'iban', 'compte bancaire', 'coordonnees bancaires', 'bank account'] },
    { k: 'email', label: 'Email', joint: ', ', noms: ['email', 'e mail', 'mail', 'courriel', 'adresse email', 'adresse e mail', 'adresse mail'] },
    { k: 'phone', label: 'Téléphone', joint: ' / ', noms: ['telephone', 'tel', 'portable', 'mobile', 'gsm', 'phone', 'numero de telephone'] },
    { k: 'address', label: 'Adresse', joint: '\n', noms: ['adresse', 'adresse postale', 'address', 'rue', 'domicile'] },
    { k: 'birthDate', label: 'Date de naissance', date: true, noms: ['date de naissance', 'naissance', 'ne le', 'nee le', 'ne e le', 'date naissance', 'birth date', 'date of birth'] },
    { k: 'children', label: 'Enfants à charge', nombre: true, noms: ['enfants', 'nombre d enfants', 'enfants a charge', 'nb enfants', 'nbre enfants', 'children'] },
    { k: 'headOfFamily', label: 'Chef de famille', joint: ' ', noms: ['chef de famille', 'chef famille', 'situation', 'situation familiale', 'etat civil', 'marie'] }
  ];
  IMPORT_MOTS.salaries = [['email', /\b(e ?mail|courriel|mails?)\b/], ['phone', /\b(tel|telephone|portable|mobile|gsm|phone)\b/], ['cnss', /\bcnss\b/],
    ['cin', /\bcin\b/], ['iban', /\b(rib|iban)\b/], ['birthDate', /\bnaissance\b/], ['hireDate', /\b(embauche|entree)\b/], ['grossSalary', /\b(salaire|brut)\b/],
    ['children', /\benfants?\b/], ['headOfFamily', /\b(chef|situation)\b/], ['position', /\b(poste|fonction|emploi|qualification)\b/], ['contract', /\bcontrat\b/],
    ['address', /\b(adresse|rue|domicile)\b/], ['name', /\b(nom|prenom|salaries?|employes?)\b/, true]];
  // Une date d'un tableur : « 02/01/2024 » (jour d'abord, l'usage tunisien), « 2024-01-02 », ou le numéro de jour
  // qu'Excel garde (45293). Illisible : NaN, jamais une date inventée. Vide : null.
  function dateImport(x) {
    const s = String(x == null ? '' : x).trim();
    if (!s) return null;
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    let y, mo, d;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; }
    else if (/^\d{5}$/.test(s)) { const t = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000); return t.toISOString().slice(0, 10); }
    else return NaN;
    const t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return NaN;
    return t.toISOString().slice(0, 10);
  }
  // (1.390.497 ; ici depuis la 1.390.515) Ce que les tableaux d'un ancien logiciel écrivent : les factures d'avant SkanFact et les biens d'avant se lisent avec la même règle.
  // « 1 200,500 DT », « 120,000- » et « (120,000) » (un avoir), « 350,000 C » (au crédit). null : vide ; NaN : illisible, jamais un zéro inventé. `us` : la virgule y sépare les milliers.
  function montantImport(v, us) {
    let s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().replace(/\u2212/g, '-');
    if (!s || /^[-–—./*]+$/.test(s)) return null;
    let moins = false;
    const par = /^\((.+)\)$/.exec(s); if (par) { s = par[1]; moins = true; }
    if (/\d\s*-$/.test(s)) { s = s.replace(/-$/, ''); moins = true; }
    const sens = /\d\s*(d|c|db|cr)\.?$/i.exec(s); if (sens) { s = s.slice(0, s.length - sens[0].length + 1); if (/^c/i.test(sens[1])) moins = true; }
    if (us) s = s.replace(/,/g, '');
    const n = nombreImport(s);
    return n === null || Number.isNaN(n) ? n : moins ? -Math.abs(n) : n;
  }
  const MOIS_ECRITS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'], MOIS_ANGLAIS = { feb: 2, apr: 4, may: 5, jun: 6, jul: 7, aug: 8 };
  // « 16/10/2026 », « 2026-10-16 00:00 », « 16 octobre 2026 ». null : vide ; NaN : illisible.
  function jourImport(v) {
    const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().replace(/[ T]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?Z?$/, '').replace(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/, '$1-$2-$3');
    if (!s || /^[-–—./]+$/.test(s)) return null;
    const m = /^(\d{1,2}) ([a-z]{3,9}) (\d{2,4})$/.exec(platTitre(s));
    if (!m) return dateImport(s);
    const i = MOIS_ECRITS.findIndex(x => m[2].startsWith(x)) + 1 || MOIS_ANGLAIS[m[2].slice(0, 3)] || 0;
    return i ? dateImport(`${m[1]}/${i}/${m[3]}`) : NaN;
  }
  // « Total », « Sous-total », « TOTAL GÉNÉRAL » : une ligne qui additionne les autres.
  const estTotalImport = v => /^(sous total|soustotal|sub total|subtotal|grand total|total|totaux|montant total|solde total)\b/.test(platTitre(v));
  const memeSalarie = (a, b) => {
    const ca = String(a.cin || '').replace(/\s/g, ''), cb = String(b.cin || '').replace(/\s/g, '');
    if (ca && cb) return ca === cb;
    return !!cleNom(a.name) && cleNom(a.name) === cleNom(b.name);
  };
  function salarieVierge(o) {
    return { id: uid(), name: o.name, cin: o.cin || '', cnss: o.cnss || '', position: o.position || '', contract: o.contract || 'cdi', hireDate: o.hireDate, endDate: '',
      grossSalary: o.grossSalary, headOfFamily: !!o.headOfFamily, children: o.children || 0, method: 'virement', iban: o.iban || '', notes: '',
      ...(o.email ? { email: o.email } : {}), ...(o.phone ? { phone: o.phone } : {}), ...(o.address ? { address: o.address } : {}), ...(o.birthDate ? { birthDate: o.birthDate } : {}), active: true };
  }
  const VETO_MOTS = /\b(code|ref|reference|id|identifiant|numero|num|no|n)\b/;
  const cleEntete = titre => plier(titre).replace(/[^a-z0-9%]+/g, ' ').trim();
  // (1.390.401, le logiciel d'un importateur) Un seul mot du titre faisait prendre une colonne pour une autre : « Stock max » 40
  // mettait 40 en stock, « Min achat » 500 donnait un coût de 500, « Prix après remise » devenait le prix, « Article parent » se
  // collait au nom. Une borne de stock va à sa case ; ce que la fiche n'a pas (une remise, un minimum de commande, un prix en
  // devise, la TVA d'achat, la valeur d'un stock, ce qui est réservé ou en commande) reste de côté, et l'aperçu le dit. Rend la
  // case, '' (de côté), ou null : les mots décident.
  function borneOuDeCote(t) {
    const a = re => re.test(t), compte = a(/\b(stock|quantites?|qtes?|qty)\b/), achat = a(/\bachats?\b/), geste = achat || a(/\b(commandes?|ventes?)\b/);
    const min = a(/\b(min|mini|minimum|minimale?)\b/), max = a(/\b(max|maxi|maximum|maximale?)\b/);
    if (a(/\bseuil\b/) || (compte && !geste && (min || a(/\b(alerte|securite)\b/)))) return 'minStock';
    if (compte && !geste && (max || a(/\b(cible|atteindre|objectif)\b/))) return 'stockCible';
    const deCote = min || max || a(/\b(remisee?s?|rabais|ristournes?|devises?|parente?s?|euros?|dollars?|yuans?|rmb)\b/) || t.split(' ').some(m => m !== 'dt' && MONNAIES[m.toUpperCase()])
      || a(/\bprix\b.*\b(promos?|promotions?|solde)\b/) || (achat && a(/\b(tva|vat|taxes?|ttc|unites?)\b/))
      || (compte && a(/\b(valeur|value|montant|prix|cout|par|colis|cartons?|reservee?s?|commandee?s?|transit|vendue?s?|achetee?s?|sortie?s?|livree?s?)\b/));
    return deCote ? '' : null;
  }
  // ---------- les titres d'un tableau d'usine (1.390.442 ; dans le moteur depuis la 1.390.492) ----------
  // « Importer les lignes de la facture » les lisait, « Importer mon catalogue » non : la même facture y donnait « 125 nouveaux articles », la quantité pour prix de
  // vente et TOTAL pour article. Une seule lecture, pour les deux.
  // Une facture de Chine titre ses colonnes « 品名 Description », ou en chinois seul : le mot se traduit quand rien d'autre ne le dit.
  const CHINOIS = [[/品名|名称|名稱|产品|產品|描述/g, 'description'], [/总?數量|总?数量/g, 'qty'], [/单价|單價/g, 'unit price'], [/金额|金額|总价|總價|总额|總額/g, 'amount'], [/单位|單位/g, 'uom'],
    [/型号|型號|货号|貨號|编号|編號|款号|款號/g, 'ref'], [/箱数|箱數|件数|件數/g, 'ctns'], [/合计|合計|总计|總計/g, 'total'], [/备注|備註/g, 'remarks'], [/序号|序號/g, 'line']];
  const platTitre = v => {
    const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(), mots = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim(), lu = mots(s);
    // « 单价(USD) » : une devise, une unité ne nomment pas la colonne.
    return !/[\u4e00-\u9fff]/.test(s) || /[a-z]/.test(lu.replace(/\b(usd|eur|rmb|cny|dt|tnd|pcs|kgs?|cbm|m)\b/g, '')) ? lu : mots(CHINOIS.reduce((x, [re, mot]) => x.replace(re, ` ${mot} `), s));
  };
  // Une facture dit sa devise dans un titre (« Unit price USD »), dans une case (« $12.50 ») ou en tête (« Currency: EUR »).
  // (1.390.504) Toutes celles que SkanFact tient (`MONNAIES`), les plus précises d'abord : [son code, ses noms et son signe, ce qu'elle prend avec elle, « en capitales »].
  // Ce qu'une monnaie prend ne se relit pas pour une autre : « 1 200 dinars algériens » n'est pas en dinars d'ici, « CA$ 40 » pas en dollars américains, « 50 dirhams (AED) »
  // pas en dirhams du Maroc. Un code qui est aussi un mot (« try », « cad ») ne vaut qu'en capitales, ou seul dans sa case.
  const DINARS = /\bdinars?\b/gi, DEVISES_ECRITES = [
    ['CAD', /\bCA?\$|\bdollars? canadiens?\b|\bcanadian dollars?\b/i, /\$|\bdollars?\b/gi, true], ['USD', /\$|\bus d\b|\bdollars?\b/i], ['EUR', /€|\beuros?\b/i],
    ['JPY', /\byens?\b/i, /¥/g], ['CNY', /¥|\b(rmb|yuans?|renminbi)\b/i],
    ['EGP', /\bE£|\blivres? [ée]gyptiennes?\b|\begyptian pounds?\b/i, /£/g], ['GBP', /£|\b(livres?|pounds?) sterling\b/i],
    ['CHF', /\bfrancs? suisses?\b|\bswiss francs?\b/i], ['TRY', /₺|\d\s?TL\b|\(TL\)|\bli[vr]+es? turques?\b|\bturkish liras?\b/i, null, true],
    ['DZD', /\bdinars? alg[ée]riens?\b|\balgerian dinars?\b/i, DINARS], ['LYD', /\bdinars? libyens?\b|\blibyan dinars?\b/i, DINARS],
    ['KWD', /\bdinars? kowe[ïi]tiens?\b|\bkuwaiti dinars?\b/i, DINARS], ['BHD', /\bdinars? de bahre[ïi]n\b|\bbahraini dinars?\b/i, DINARS], ['DT', /\b(tnd|dinars?)\b/i],
    ['AED', /\bdirhams? des [ée]mirats\b|\buae dirhams?\b/i, /\bdirhams?\b/gi], ['MAD', /\bdirhams?\b/i],
    ['SAR', /\bri[yi]als? saoudiens?\b|\bsaudi ri[yi]als?\b/i, null, true], ['QAR', /\bri[yi]als? (du qatar|qatariens?)\b|\bqatari ri[yi]als?\b/i], ['OMR', /\bri[yi]als? omanais\b|\bomani ri[yi]als?\b/i],
    ['MRU', /\bouguiyas?\b/i], ['SEK', /\bcouronnes? su[ée]doises?\b|\bswedish kron(a|or)\b/i], ['NOK', /\bcouronnes? norv[ée]giennes?\b|\bnorwegian kroner?\b/i, null, true],
    ['DKK', /\bcouronnes? danoises?\b|\bdanish kroner?\b/i]
  ].map(([code, noms, avec, capitales]) => ({ code, noms, avec, sigle: new RegExp(`\\b${code}\\b`, capitales ? '' : 'i') }));
  const devisesDans = v => {
    let t = String(v == null ? '' : v);
    const seul = t.trim().toUpperCase();
    if (seul === 'TND' || MONNAIES[seul]) return [seul === 'TND' ? 'DT' : seul];
    return DEVISES_ECRITES.filter(d => {
      if (!d.sigle.test(t) && !d.noms.test(t)) return false;
      if (d.avec) t = t.replace(d.avec, ' ');
      return true;
    }).map(d => d.code);
  };

  // Ce qu'un titre de colonne peut être : [[champ, force]…]. Plusieurs réponses quand le mot ne tranche pas : les chiffres décident (`accorder`). Vide : la
  // colonne reste de côté. Le français et l'anglais, tels que les écrivent les factures (« Item No. », « Q'ty », « U/Price(USD) », « Amount »).
  // (1.390.492, la liste d'arrivage d'un importateur) « REFERANCE », « Qut » : un titre tapé vite ne se lisait pas, et sa colonne restait de côté. Cent articles
  // entraient à l'unité, sans la référence de l'usine. Un mot long à une lettre d'un titre connu est ce titre ; un raccourci vaut son mot. Sur les titres seulement, jamais
  // sur ce qu'il y a dessous (« Paille » n'est pas une taille, « Peinture » n'est pas une pointure : ces mots-là ne sont pas dans la liste ; « Préférence » y est, pour elle).
  const RACCOURCIS = new Map([['qte', 'qut qnt qtt qtte qtee qant quant'], ['prix', 'px prx'], ['ref', 'reff'], ['designation', 'desig dsg'], ['commande', 'cde cmd cmde']].flatMap(([mot, courts]) => courts.split(' ').map(c => [c, mot])));
  const TITRES_ECRITS = ('quantite quantites quantity quantities reference references designation designations description descriptions libelle libelles article articles produit produits product products '
    + 'unitaire unitaires montant montants amount commande commandes facture factures invoice invoices client clients fournisseur fournisseurs supplier suppliers telephone adresse matricule famille categorie '
    + 'couleur couleurs emplacement echeance conteneur container preference preferences').split(' ');
  // Une lettre en trop, en moins, changée, ou deux lettres inversées.
  function aUneLettre(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    const x = a.slice(i), y = b.slice(i);
    return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
  }
  const sansFaute = titre => titre.split(' ').map(m => RACCOURCIS.get(m) || (m.length > 5 && !TITRES_ECRITS.includes(m) && TITRES_ECRITS.find(x => aUneLettre(m, x))) || m).join(' ');
  const TITRE_A_COTE = /\b(hs|sh|ngp|douan\w*|customs|origin\w*|photos?|pictures?|images?|poids|weights?|gw|nw|kgs?|cbm|volumes?|dimensions?|remisee?s?|rabais|discounts?|disc|remarks?|remarques?|notes?|lots?|batch|peremption|expiry|dates?|delai|lead|ligne|line|ventes?|retail|msrp|pv|p v|stock)\b|\b(g|n) w\b/;
  function lireTitre(brut) {
    const t = sansFaute(platTitre(brut)), a = re => re.test(t);
    // Une case qui porte une adresse ou un numéro est une donnée, jamais un titre.
    if (!t || String(brut).includes('@') || (String(brut).match(/\d/g) || []).length >= 5) return [];
    if (a(/\b(tva|vat|taxes?|tax)\b/) && !a(/\b(ht|hors|excl|without|unit|prix|price)\b/)) return a(/\b(montant|amount|valeur|value|total|dt|tnd)\b/) ? [] : [['taux', 3]];
    if (a(/\bttc\b|\bincl\w*\b/) && !a(/\bht\b/)) return [];
    const colis = a(/\b(ctns?|cartons?|colis|box(es)?|cases?|pallets?|palettes?|packs?|packages?|pkgs?|pack)\b/);
    const compte = a(/\b(quantites?|quantity|quantities|qtes?|qtys?|q ty|q te|pcs|pieces?|nombre|nbre?)\b/);
    if (compte && !a(/\b(prix|price|pu|usd|eur)\b/)) return a(/\b(stock|min|max|reste|restante?)\b/) ? [] : [['qty', colis ? 1 : a(/\b(total\w*|facture\w*|invoiced|shipped)\b/) ? 4 : a(/\b(commandee?s?|ordered)\b/) ? 2 : 3]];
    if (colis) return a(/\b(no|n|numero|number|marks?)\b/) ? [] : [['qty', 1]];
    if (a(TITRE_A_COTE)) return [];
    const unitaire = a(/\b(unitaires?|unit|pu|p u|u p|u price|each|per)\b/);
    if (a(/\b(montants?|amounts?|total|totaux|valeurs?|values?|extended|sous total|subtotal)\b/) && !unitaire) return [['total', 3]];
    if (a(/\b(prix|price|pu|p u|u p|tarif|cost|cout|fob|exw|cif|cfr|rate)\b/) || (unitaire && a(/\b(montant|amount|valeur|value|ht|usd|eur|dt)\b/))) return [['prix', a(/\bnet\b/) ? 4 : 3]];
    if (/^(type )?(unites?|units?|uom|u ?m|um|unite de mesure|unit of measure|mesure)$/.test(t)) return [['unit', 3], ['qty', 1], ['prix', 1]];
    if (a(/\b(factures?|invoices?|commandes?|orders?|po|clients?|customers?|contracts?|contrats?)\b/)) return [];
    if (a(/\b(designations?|descriptions?|libelles?|descriptifs?|denominations?|intitules?)\b/)) return [['label', 4]];
    if (a(/\b(barcodes?|code ?barres?|ean\d*|upc|gtin)\b/)) return [['code', 1]];
    if (a(/\b(refs?|references?|codes?|sku|p n|pn)\b/) || (a(/\b(item|items|art|articles?|parts?|styles?|products?|cat|model|piece)\b/) && a(/\b(no|n|nr|num|numero|number|id)\b/))) return [['code', 3]];
    if (a(/\b(models?|modeles?)\b/)) return [['code', 2], ['label', 1]];
    if (a(/\b(articles?|produits?|products?|goods|marchandises?|commodity|names?|noms?)\b/)) return [['label', 3]];
    if (a(/\b(items?|details?|spec\w*)\b/)) return [['label', 2], ['code', 1]];
    if (a(/\b(tailles?|sizes?|pointures?|couleurs?|colou?rs?)\b/)) return [['suite', 1]];
    return [];
  }

  // Une rangée de total, sur une facture ou un tarif.
  const EST_TOTAL = /^(total|totaux|sous total|soustotal|sub total|subtotal|grand total|montant total|total general|net a payer|net ht|amount due|balance|solde|a payer|total amount|timbre|tva|vat)\b/;
  // (1.390.492, constat 170) Un registre écrit une PIÈCE par rangée : son numéro, sa date, son client ou son fournisseur, ce qui reste dû. Ce n'est ni les lignes
  // d'une facture, ni un catalogue : une liste d'anciennes ventes devenait « une facture de 6 lignes », et six articles nommés par leur numéro de facture.
  const UNE_PIECE = /\b(factures?|invoices?|pieces?|avoirs?|bl)\b.*\b(n|no|num|numero|number)\b|\b(n|no|num|numero|number)\b.*\b(factures?|invoices?|pieces?|avoirs?|bl)\b/, UN_CLIENT = /\b(clients?|customers?)\b/;
  const UNE_FACTURE = /\b(factures?|invoices?|avoirs?)\b.*\b(n|no|num|numero|number)\b|\b(n|no|num|numero|number)\b.*\b(factures?|invoices?|avoirs?)\b/;
  const UN_FOURNISSEUR = /\b(fournisseurs?|suppliers?|vendors?)\b/, UN_JOUR = /\b(dates?|echeances?)\b/, UN_RESTE = /\b(restes?|solde|regle[es]*|payee?s?|encaissee?s?|impayee?s?|paid|outstanding|statut|status)\b/;
  const DE_REGISTRE = { test: titre => [UNE_PIECE, UN_CLIENT, UN_FOURNISSEUR, UN_JOUR].some(re => re.test(titre)) };
  // Sa rangée de titres (`rang`, -1 : ce n'en est pas un) et ceux qui le disent, tels qu'ils sont écrits (`titres`). Deux au moins, de deux sortes, sur une rangée sans chiffre, et des chiffres sur les
  // rangées d'après : l'en-tête d'une facture (« Invoice No. », « Date », « Customer ») est suivi, lui, d'une autre rangée de titres.
  function titresDeRegistre(rangees) {
    const dites = r => (r || []).map(c => String(c == null ? '' : c).trim()).filter(Boolean), chiffree = r => dites(r).some(c => /\d/.test(c));
    const sortes = c => [UNE_PIECE.test(c) || /^(factures?|invoices?)$/.test(c), UN_CLIENT.test(c) || UN_FOURNISSEUR.test(c), UN_JOUR.test(c), UN_RESTE.test(c)].map((x, i) => (x ? i : -1)).filter(i => i >= 0);
    const i = rangees.slice(0, 60).findIndex((r, k) => {
      const vues = dites(r).map(platTitre).map(sortes).filter(x => x.length), suite = rangees.slice(k + 1, k + 4);
      return dites(r).length > 2 && !chiffree(r) && vues.length > 1 && new Set(vues.flat()).size > 1 && suite.length > 0 && suite.every(chiffree);
    });
    return { rang: i, titres: i < 0 ? [] : dites(rangees[i]).filter(c => sortes(platTitre(c)).length) };
  }
  // (1.390.492) Une liste d'arrivage n'a ni « Montant », ni le mot « Facture » : elle répète sur chaque ligne sa commande, son conteneur ou son dossier. C'est ce qu'on a acheté
  // à un fournisseur, pas un catalogue avec son stock et ses prix de vente. Rend cette colonne (`i`, `titre`) et ce qu'elle porte (`valeurs`), ou null. Quelques commandes dans le
  // même conteneur font encore un arrivage ; un numéro différent à chaque ligne, non.
  const UNE_COMMANDE = /\b(commandes?|orders?|po|p o|contrats?|contracts?|proforma|conteneurs?|containers?|arrivages?|shipments?)\b/;
  function commandeDuTableau(titres, rangees) {
    if (rangees.length < 3) return null;
    for (let i = 0; i < titres.length; i++) {
      const t = sansFaute(platTitre(titres[i]));
      if (!UNE_COMMANDE.test(t) || lireTitre(titres[i]).length || UN_CLIENT.test(t)) continue;
      const v = rangees.map(r => String(r[i] == null ? '' : r[i]).replace(/\s+/g, ' ').trim()).filter(Boolean), valeurs = [...new Set(v)];
      if (v.length * 5 < rangees.length * 3 || valeurs.length > Math.max(1, Math.floor(rangees.length / 5))) continue;
      // « Commande » 12 sur chaque ligne est une quantité commandée, « N° commande » 12 est un numéro.
      if (!/\b(n|no|nr|num|numero|number|ref|reference|code|id)\b/.test(t) && !valeurs.every(x => /[a-z]/i.test(x) || x.length > 3)) continue;
      return { i, titre: String(titres[i]).trim(), valeurs };
    }
    return null;
  }
  // Ce tableau est-il d'ici ? « HT », « TVA », « DT » dans ses titres : ses prix sont des dinars, même s'il ne l'écrit pas ailleurs. Rien de tout cela : sa monnaie se demande.
  const PRIX_D_ICI = /\b(ht|h t|ttc|tva|hors taxes?|dt|tnd|dinars?|timbre)\b/, EN_FRANCAIS = /\b(quantites?|qtes?|prix|montants?|designations?|libelles?|articles?)\b/;
  const titresDIci = titres => titres.some(t => PRIX_D_ICI.test(platTitre(t)));
  // Un tableau d'achat qui n'écrit pas sa monnaie : 'demander' (un arrivage, des titres anglais), 'supposee' (la facture d'un fournisseur en français : des dinars, et ça se dit), '' (il est d'ici).
  const monnaieTue = (titres, arrivage) => (titresDIci(titres) ? '' : arrivage || !titres.some(t => EN_FRANCAIS.test(platTitre(t))) ? 'demander' : 'supposee');
  // « Commande C193 », « Conteneurs A1 et B2 » : ce que l'achat porte comme objet.
  const COMMANDE_ECRITE = [[/conteneur|container/, 'Conteneur'], [/contrat|contract/, 'Contrat'], [/proforma/, 'Proforma'], [/arrivage|shipment/, 'Arrivage']];
  const objetDeLaCommande = x => (x ? `${(COMMANDE_ECRITE.find(([re]) => re.test(sansFaute(platTitre(x.titre)))) || [0, 'Commande'])[1]}${x.valeurs.length > 1 ? 's' : ''} ${liste(x.valeurs.slice(0, 4))}${x.valeurs.length > 4 ? '…' : ''}` : '');
  // Deux colonnes de code : celle de l'entreprise (« Code article ») et celle du fournisseur (« Référence », « Modèle »). 1 : la sienne ; -1 : celle du fournisseur ; 0 : on ne sait pas.
  const deQuelCode = titre => { const t = sansFaute(platTitre(titre)); return /\b(fournisseurs?|suppliers?|vendors?|usines?|factory|fabricants?|manufacturer|modeles?|models?|styles?|mpn)\b/.test(t) ? -1 : /\b(codes?|sku|internes?|internal|notre|nos)\b/.test(t) ? 1 : 0; };
  // Ce qu'un titre d'usine dit au catalogue, quand ses mots à lui ne le connaissent pas (« Item No. », « Goods », « Size »). Une quantité, un montant, un prix en
  // devise se reconnaissent aussi, mais ne vont dans aucune case : `planImport` les traite à part.
  function champDUsine(titre) {
    const lu = lireTitre(titre)[0], k = lu && lu[0];
    if (k === 'suite') return /\b(tailles?|sizes?|pointures?)\b/.test(platTitre(titre)) ? 'taille' : 'couleur';
    return ({ code: 'code', label: 'label', unit: 'unit', taux: 'vatRate' })[k] || '';
  }
  // « FOB », « EXW », « CIF » : le prix d'une usine, dans une monnaie que le titre ne dit pas toujours.
  const PRIX_D_USINE = /\b(fob|exw|fca|cif|cfr|cnf|dap|ddp)\b/;
  // « TOTAL », « GRAND TOTAL USD », « TOTAL QTY » : rien d'autre que des mots de total. « Total Quartz 5W30 » est un bidon d'huile.
  const RIEN_QU_UN_TOTAL = /^((sub|sous|grand|net|say|total|totaux|montant|amount|general|generale|a payer|due|balance|solde|ht|ttc|tva|vat|timbre|qty|q ty|quantity|quantite|pcs|pieces?|ctns?|cartons?|colis|usd|us|eur|euros?|dollars?|rmb|cny|dt|tnd|dinars?|fob|exw|cif|cfr|price|value|valeur|prix|facture|invoice|page|de|du|la|of|the|in|en)\s*)+$/;
  function champDeEntete(type, titre) {
    const brut = String(titre == null ? '' : titre);
    // Une cellule qui porte un email ou un numéro n'est pas un titre de colonne : c'est une donnée.
    // Sans ce garde-fou, « contact@darelmarsa.tn » passait pour le titre « Contact », et la
    // première ligne d'une liste SANS titres disparaissait dans l'en-tête.
    if (brut.includes('@') || (brut.match(/\d/g) || []).length >= 5) return '';
    const t = cleEntete(brut);
    if (!t) return '';
    const exact = (IMPORT_CHAMPS[type] || []).find(c => c.noms.includes(t));
    if (exact) return exact.k;
    // (1.390.219) « P.A HT », « P.V. HT » : le titre connu, suivi de « HT ». Sans ce repli, « P.A HT » (le prix d'ACHAT)
    // tombait sur le mot « prix »… ou sur rien, et la colonne se devinait à sa place.
    const sansHT = t.replace(/ (ht|hors taxes?)$/, '');
    const exactHT = sansHT !== t && (IMPORT_CHAMPS[type] || []).find(c => c.noms.includes(sansHT));
    if (exactHT) return exactHT.k;
    const borne = type === 'catalogue' ? borneOuDeCote(t) : null;
    if (borne !== null) return borne;
    const mot = (IMPORT_MOTS[type] || []).find(([, re, veto]) => re.test(t) && !(veto && VETO_MOTS.test(t)));
    return mot ? mot[0] : '';
  }

  // Le découpage d'un texte collé : celui du moteur comptable (`rangeesBrutes`), sans les rangées vides. `toutes` : avec elles, pour dire
  // à quelle ligne du fichier se trouve la suivante.
  const decouperTableau = (texte, sep, toutes) => Compta.rangeesBrutes(texte, sep).filter(r => toutes || r.some(c => c.trim() !== ''));
  // Le séparateur se DÉDUIT : une tabulation vient d'un tableur, et elle gagne toujours. Sinon, le
  // point-virgule (un CSV à la française) puis la virgule — à condition que la moitié au moins des
  // lignes aient le même nombre de colonnes que la première : une liste de noms collée d'une seule
  // colonne (« Ben Salah, Ali ») ne se découpe pas sur ses virgules.
  // (1.390.358, essai C : « 53 pages à saisir à la main ») Un fichier de comptage — celui qu'on a rempli en rayon, ou la
  // feuille exportée par SkanFact et complétée — devient le comptage de l'inventaire. Chaque ligne se reconnaît par la
  // référence de l'article, sinon par son nom (sans accents ni majuscules) ; la quantité est celle de la colonne
  // « Compté » (ou « Quantité », « Qté »… ; « Stock » seulement s'il n'y a rien d'autre). Le même article sur deux lignes
  // (deux rayons) s'additionne. Rien n'est écrit ici : ce qui revient remplit le comptage à l'écran, qu'on relit.
  // (1.390.386, S4) Le nom d'une déclinaison : la désignation, sa taille, sa couleur, sans redire ce qui la termine déjà
  // (« Robe M Noir » reste « Robe M Noir » ; « Ceinture noir et blanc », en noir, devient « Ceinture noir et blanc Noir »).
  // L'import, le comptage et la liste de prix l'écrivent par ici : un même fichier retrouve les articles qu'il a créés.
  function nomDecline(nom, taille, couleur) {
    const base = String(nom || '').trim(), axes = [taille, couleur].map(x => String(x || '').trim()).filter(cleNom);
    const finit = (n, x) => ` ${cleNom(n)}`.endsWith(` ${cleNom(x)}`);
    if (!base || !axes.length || finit(base, axes.join(' ')) || finit(base, axes.slice().reverse().join(' '))) return base;
    return axes.reduce((n, x) => (finit(n, x) ? n : `${n} ${x}`), base);
  }
  // (1.390.486, le tarif d'un importateur) Un fichier d'usine nomme ses articles par leur TYPE (« Lanterne » deux cents fois) et ne les distingue que par leur
  // référence, qui ne se lit ni sur une facture ni sur un ticket. Le nom prend alors la référence, et le type devient la famille. Une seule règle pour tout ce qui
  // crée des articles en nombre : un tableau importé, les lignes d'un achat, et le catalogue qu'on remet en ordre après coup.
  // `articles` : [{ label, code, famille, ref }] (`ref` : une référence lue à côté du code-barres, elle nomme mieux que lui) ; `deja` : ceux du catalogue. Rend une
  // Map, pour chaque article dont un autre porte le nom : ce qui change, { label, famille }.
  const FAMILLE_DU_TYPE = 3;
  // Le type d'un article que cette règle a nommé : son nom sans sa référence. Quand la référence du nom est celle du fournisseur et le code celui de l'entreprise, la famille le dit.
  function typeDe(a) {
    const nom = cleNom(a.label), ref = cleNom(a.code), famille = cleNom(a.famille);
    if (ref && nom.endsWith(` ${ref}`)) return nom.slice(0, -ref.length - 1);
    return famille && nom.startsWith(`${famille} `) && /\d/.test(nom.slice(famille.length)) ? famille : '';
  }
  // `partout` (1.390.492) : la personne a dit que cette colonne s'ajoute au nom ; tous la prennent, même seuls de leur nom.
  function nomsDistincts(articles, deja, partout) {
    const groupes = new Map(), rendu = new Map(), codeDe = a => plier(String(a.code || '').trim()), pris = new Map();
    // (constat 174) « Vase V-101 », déjà au catalogue, est un « Vase » : celui de la commande suivante, seul de son nom dans son fichier, prend sa référence lui aussi.
    (deja || []).forEach(a => new Set([cleNom(a.label), typeDe(a)]).forEach(k => { if (k) pris.set(k, (pris.get(k) || []).concat(a)); }));
    (articles || []).forEach(a => { const k = cleNom(a.label); if (k) groupes.set(k, (groupes.get(k) || []).concat(a)); });
    groupes.forEach((liste, k) => {
      const autres = (pris.get(k) || []).filter(a => !liste.includes(a));
      if (new Set(liste.map(codeDe)).size < 2 && !autres.some(a => liste.some(b => codeDe(a) !== codeDe(b)))) return;
      // (1.390.492) Le type est la désignation sans la taille ni la couleur : « Lanterne Noir » et « Lanterne Doré » sont de la même famille.
      const type = String(liste[0].type || liste[0].label || '').trim(), pareils = (articles || []).filter(a => a.type && cleNom(a.type) === cleNom(type)).length;
      const enFamille = Math.max(pareils, liste.length + autres.length) >= FAMILLE_DU_TYPE && liste.every(a => !String(a.famille || '').trim());
      // Ceux qui sont déjà là ont leur famille, renommée peut-être : la leur, plutôt qu'une seconde à côté.
      const leurs = [...new Set(autres.map(a => String(a.famille || '').trim()).filter(Boolean))], famille = leurs.length === 1 ? leurs[0] : type;
      liste.forEach(a => {
        const ref = String(a.ref || a.code || '').trim();
        if (!ref) return;
        const label = nomDecline(a.label, '', ref);
        if (label !== String(a.label || '').trim() || enFamille) rendu.set(a, { label, ...(enFamille ? { famille } : {}) });
      });
    });
    // (1.390.492) Une liste qui nomme presque tout par son type (« Lanterne », « Miroir ») : l'article seul de son type suit la même règle, sa référence se perdait et il restait sans famille.
    const tous = articles || [];
    if (rendu.size >= 10 && rendu.size * 5 >= tous.length * 3 && [...rendu.values()].filter(x => x.famille).length * 2 > tous.length) tous.forEach(a => {
      const dit = rendu.get(a), type = String(a.type || a.label || '').trim(), label = dit ? dit.label : a.ref ? nomDecline(a.label, '', a.ref) : String(a.label || '').trim();
      if (type && !(dit && dit.famille) && !String(a.famille || '').trim()) rendu.set(a, { label, famille: type });
    });
    if (partout) tous.forEach(a => { if (a.ref) rendu.set(a, { ...(rendu.get(a) || {}), label: nomDecline(a.label, '', a.ref) }); });
    return rendu;
  }
  function comptageDepuisTableau(data, texte) {
    const quantite = v => { const t = String(v || '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
    // (1.390.401) « Stock max » et « Seuil » ne sont pas ce qu'on a compté : la même règle que l'import du catalogue.
    const quantiteRang = t => borneOuDeCote(cleEntete(t)) !== null ? 0 : /(compte|reel|physique|inventaire)/.test(t) ? 3 : /(quantite|qte|qty|nombre|^nb\b)/.test(t) ? 2 : /stock/.test(t) && !/(theorique|selon|livre)/.test(t) ? 1 : 0;
    const articles = trackedItems(data), lu = tableauDArticles(articles, texte, quantiteRang);
    const cQte = lu.titres ? lu.notes.indexOf(Math.max(...lu.notes)) : -1;
    const comptes = {}, lus = [], nonReconnus = [], refus = [];
    const n = new Map();
    lu.lignes.forEach(({ ligne, r, nomLu, article, homonymes }) => {
      // Sans titres, la quantité est dans la dernière colonne qui est un nombre.
      const qte = lu.titres ? quantite(r[cQte]) : dernierNombre(r, quantite);
      if (!nomLu && qte == null) return;
      if (homonymes) { refus.push({ ligne, texte: nomLu, motif: motifHomonymes(homonymes) }); return; }
      if (!article) { nonReconnus.push({ ligne, texte: nomLu || r.filter(Boolean).slice(0, 2).join(', ') }); return; }
      if (qte == null) { refus.push({ ligne, texte: article.label, motif: `la quantité « ${r[cQte] != null && lu.titres ? r[cQte] : r[r.length - 1]} » n'est pas un nombre` }); return; }
      comptes[article.id] = round3((comptes[article.id] || 0) + qte);
      n.set(article.id, (n.get(article.id) || 0) + 1);
      lus.push({ ligne, itemId: article.id });
    });
    const additionnes = [...n].filter(([, k]) => k > 1).map(([id]) => (articles.find(c => c.id === id) || {}).label || id);
    return { comptes, articles: Object.keys(comptes).length, lignes: lus.length, nonReconnus, refus, additionnes, titres: lu.titres };
  }
  const motifHomonymes = n => `${n} articles portent ce nom : ajoute leur référence à la ligne`;
  const dernierNombre = (r, lire) => { for (let j = r.length - 1; j > 0; j--) { const v = lire(r[j]); if (v != null) return v; } return null; };
  // Un tableau qui parle d'articles, ligne par ligne (le comptage d'un inventaire, les prix d'une liste) : les titres sont
  // la première ligne où l'on reconnaît une colonne d'article (référence ou nom) et une que `noter` retient (sa note, > 0).
  function tableauDArticles(articles, texte, noter) {
    const plier = plierTitre;
    // Chaque rangée garde son numéro dans le FICHIER (les lignes vides comprises) : c'est là qu'on la cherchera.
    const rangs = decouperTableau(texte, separateurTableau(texte), true).map((r, k) => Object.assign(r.map(c => String(c).trim()), { k })).filter(r => r.some(Boolean));
    const parCode = new Map(articles.filter(c => plier(c.code)).map(c => [plier(c.code), c]));
    // (1.390.386, S4) Trois robes du même nom comptées 3, 4 et 5 donnaient 12 sur une seule, et rien sur les autres : un nom que
    // plusieurs articles portent n'en désigne aucun, il faut sa référence.
    const parNom = new Map();
    articles.forEach(c => { const k = plier(c.label); parNom.set(k, (parNom.get(k) || []).concat(c)); });
    const axe = (rang, k) => rang.findIndex(x => IMPORT_CHAMPS.catalogue.find(c => c.k === k).noms.includes(cleEntete(x)));
    const estRef = t => /^(ref|reference|code|sku|code ?barre|ean)\b/.test(t);
    const estNom = t => /(article|designation|libelle|produit|nom|intitule)/.test(t);
    let titre = -1, cRef = -1, cNom = -1, notes = [];
    for (let i = 0; i < Math.min(rangs.length, 15) && titre < 0; i++) {
      const t = rangs[i].map(plier), q = t.map(noter);
      const ref = t.findIndex(estRef), seul = t.findIndex((x, j) => j !== ref && !q[j] && estNom(x));
      const nom = seul >= 0 ? seul : t.findIndex((x, j) => j !== ref && estNom(x));
      if (Math.max(0, ...q) && (ref >= 0 || nom >= 0)) { titre = i; cRef = ref; cNom = nom; notes = q; }
    }
    const cTaille = titre >= 0 ? axe(rangs[titre], 'taille') : -1, cCouleur = titre >= 0 ? axe(rangs[titre], 'couleur') : -1;
    const lignes = rangs.slice(titre + 1).map(r => {
      let article = null, nomLu = r[0], homonymes = 0;
      const nomme = n => { const tous = parNom.get(plier(n)) || [], vifs = tous.filter(c => !c.archived), l = vifs.length ? vifs : tous; if (l.length > 1) homonymes = l.length; return l.length === 1 ? l[0] : null; };
      if (titre >= 0) {
        const ref = cRef >= 0 ? r[cRef] : '', nom = cNom >= 0 ? r[cNom] : '', entier = nomDecline(nom, r[cTaille], r[cCouleur]);
        nomLu = entier || ref || '';
        // Un article qui porte la taille dans son nom d'abord ; sinon celui que la désignation seule désigne.
        article = (ref && parCode.get(plier(ref))) || (nom && (nomme(entier) || (entier !== nom && !homonymes && nomme(nom)) || parCode.get(plier(nom)))) || null;
      } else article = parCode.get(plier(r[0])) || nomme(r[0]) || null;
      return { ligne: r.k + 1, r, nomLu, article, homonymes: article ? 0 : homonymes };
    });
    return { lignes, notes, entetes: titre >= 0 ? rangs[titre].slice() : [], titres: titre >= 0 };
  }
  // (1.390.363, essai C : « les prix artisan et revendeur négociés article par article sont perdus ») Le tarif de l'ancien
  // logiciel remplit une liste de prix. Il porte souvent plusieurs prix (passant, artisan, revendeur) : `colonnes` les
  // rend toutes, et celle dont le titre nomme les clients de la liste (`groupe`) est prise d'office. Un prix d'achat n'en
  // est jamais une. Un prix TTC est ramené en HT à la TVA de l'article. Une case vide ou à 0 laisse le prix du catalogue.
  function prixDepuisTableau(articles, texte, opts) {
    const o = opts || {}, groupes = (o.groupes || []).map(plierTitre).filter(Boolean);
    const lu = tableauDArticles(articles, texte, t => /(achat|cout|revient|fournisseur|marge|remise)/.test(t) ? 0 : /(prix|tarif|\bpu\b|\bpv\b)/.test(t) || groupes.includes(t) ? 1 : 0);
    const colonnes = lu.notes.map((x, i) => ({ i, titre: lu.entetes[i], ttc: /\bttc\b/.test(plierTitre(lu.entetes[i])) && !/\bht\b/.test(plierTitre(lu.entetes[i])) })).filter(c => lu.notes[c.i]);
    const mots = plierTitre(o.groupe).split(/[^a-z]+/).filter(m => m.length > 3).map(m => m.replace(/[sx]$/, ''));
    const colonne = colonnes.find(c => c.i === o.colonne) || colonnes.find(c => mots.some(m => plierTitre(c.titre).includes(m))) || colonnes.find(c => !c.ttc) || colonnes[0] || null;
    const lire = v => { const x = nombreImport(v); return x === null || Number.isNaN(x) ? null : x; };
    const prix = {}, etiquettes = {}, ligneDe = {}, nonReconnus = [], refus = [];
    let sansPrix = 0;
    lu.lignes.forEach(({ ligne, r, nomLu, article, homonymes }) => {
      const brut = colonne ? r[colonne.i] : null, v = colonne ? nombreImport(brut) : dernierNombre(r, lire);
      if (!nomLu && !v) return;
      if (homonymes) { refus.push({ ligne, texte: nomLu, motif: motifHomonymes(homonymes) }); return; }
      if (!article) { nonReconnus.push({ ligne, texte: nomLu || r.filter(Boolean).slice(0, 2).join(', ') }); return; }
      if (Number.isNaN(v) || v < 0) { refus.push({ ligne, texte: article.label, motif: `« ${brut} » n'est pas un prix` }); return; }
      if (!v) { sansPrix++; return; }
      const p = round3(colonne && colonne.ttc ? htDeTtc(v, article.vatRate) : v);
      if (prix[article.id] != null) { if (prix[article.id] !== p) refus.push({ ligne, texte: article.label, motif: `un autre prix que la ligne ${ligneDe[article.id]}, qui est gardée` }); return; }
      prix[article.id] = p; ligneDe[article.id] = ligne;
      // (1.390.386) Un prix TTC du fichier se garde tel quel : c'est lui que la caisse vend.
      if (colonne && colonne.ttc) etiquettes[article.id] = round3(v);
    });
    return { prix, etiquettes, articles: Object.keys(prix).length, sansPrix, nonReconnus, refus, colonnes, colonne, titres: lu.titres };
  }
  const plierTitre = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  function separateurTableau(texte) {
    const s = String(texte == null ? '' : texte);
    if (s.includes('\t')) return '\t';
    // (1.390.219, l'essai du grossiste de Sfax) La largeur de RÉFÉRENCE est celle que partagent le plus de lignes, pas
    // celle de la première : l'export d'un ancien logiciel commence souvent par une ligne de titre d'une seule case
    // (« EXPORT GESTCOM 2019 - … »), et tout le fichier se lisait alors comme une seule colonne.
    for (const c of [';', ',']) {
      if (!s.includes(c)) continue;
      const rows = decouperTableau(s, c).slice(0, 30);
      const parLargeur = new Map();
      rows.forEach(r => { if (r.length >= 2) parLargeur.set(r.length, (parLargeur.get(r.length) || 0) + 1); });
      const pareilles = Math.max(0, ...parLargeur.values());
      if (pareilles && pareilles * 2 >= rows.length) return c;
    }
    return null;
  }

  // Un nombre tel qu'un tableur l'écrit : « 1 250,500 », « 25 DT », « 19 % ». Les unités se
  // retirent, le reste passe par la lecture stricte du moteur comptable (une cellule illisible
  // n'est jamais un zéro, 10.10.0 C-16) : `null` quand c'est vide, `NaN` quand ce n'est pas un nombre.
  const nombreImport = v => Compta.nombreStrict(String(v == null ? '' : v)
    .replace(/(?<![a-z])(dt|tnd|dinars?|millimes?|eur|euros?|usd|ht|ttc)(?![a-z])\.?/gi, '').replace(/[€$%]/g, '').trim());
  // Une unité telle qu'on l'écrit : « pièce », « Heure », « m2 ». Ce qui correspond à une unité de
  // la liste prend son code ; le reste est gardé tel quel (et rejoint la liste, comme une unité
  // saisie à la main, `usedUnits`).
  const UNITES_ECRITES = { unite: 'u', unites: 'u', un: 'u', pce: 'u', pc: 'u', piece: 'u', pieces: 'u', heure: 'h', heures: 'h', hr: 'h', hrs: 'h',
    jour: 'j', jours: 'j', m2: 'm²', 'metre carre': 'm²', m3: 'm³', 'metre cube': 'm³', 'metre lineaire': 'ml', litre: 'L', litres: 'L', l: 'L',
    kilogramme: 'kg', kilo: 'kg', kilos: 'kg', annee: 'an', ans: 'an' };
  function uniteImport(v) {
    const t = String(v == null ? '' : v).trim();
    if (!t) return '';
    const p = plier(t).replace(/\.$/, '').trim();
    const connue = LINE_UNITS.find(([code, lib]) => plier(code) === p || plier(lib) === p || plier(lib.replace(/\s*\(.*\)$/, '')) === p);
    if (connue) return connue[0];
    return UNITES_ECRITES[p] || t;
  }
  // Deviner une colonne à son CONTENU, quand aucun titre ne parle : un email se reconnaît, un
  // matricule tunisien aussi, un taux de TVA ne prend que quatre valeurs. Le reste est laissé à
  // « Ignorer » : l'écran montre la colonne et son contenu, la personne choisit.
  function devinerColonnes(type, lignes, largeur) {
    const out = new Array(largeur).fill('');
    const echantillon = lignes.slice(0, 50);
    const part = (i, test) => {
      const v = echantillon.map(r => String(r[i] == null ? '' : r[i]).trim()).filter(Boolean);
      return v.length ? v.filter(test).length / v.length : 0;
    };
    const estNombre = x => { const n = nombreImport(x); return n !== null && !Number.isNaN(n); };
    const libre = i => !out[i];
    if (type === 'salaries') {
      for (let i = 0; i < largeur; i++) {
        if (part(i, x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) >= 0.6) out[i] = 'email';
        else if (part(i, x => /^\d{20}$/.test(x.replace(/[\s.-]/g, ''))) >= 0.6) out[i] = 'iban';
        else if (part(i, x => /^\d{8}$/.test(x)) >= 0.6) out[i] = 'cin';
        else if (part(i, x => typeof dateImport(x) === 'string') >= 0.8) out[i] = out.includes('hireDate') ? (out.includes('birthDate') ? '' : 'birthDate') : 'hireDate';
      }
      const nom = [...out.keys()].find(i => libre(i) && part(i, x => !estNombre(x)) >= 0.6);
      if (nom != null) out[nom] = 'name';
      const brut = [...out.keys()].find(i => libre(i) && part(i, x => estNombre(x) && Number(nombreImport(x)) >= 100) >= 0.8);
      if (brut != null) out[brut] = 'grossSalary';
      return out;
    }
    if (type === 'clients' || type === 'fournisseurs') {
      for (let i = 0; i < largeur; i++) {
        if (part(i, x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) >= 0.6) out[i] = 'email';
        else if (part(i, x => /^\d{7}\s*[/-]?\s*[a-z]/i.test(x)) >= 0.6) out[i] = 'matricule';
        else if (type === 'fournisseurs' && part(i, x => /^\d{20}$/.test(x.replace(/[\s.-]/g, ''))) >= 0.6) out[i] = 'rib';
        else if (part(i, x => /^[+(\d][\d\s().\/-]{6,}$/.test(x) && (x.match(/\d/g) || []).length >= 8) >= 0.6) out[i] = 'phone';
      }
      const nom = [...out.keys()].find(i => libre(i) && part(i, x => !estNombre(x)) >= 0.6);
      if (nom != null) out[nom] = 'name';
    } else {
      const lab = [...out.keys()].find(i => part(i, x => !estNombre(x)) >= 0.6);
      if (lab != null) out[lab] = 'label';
      const nombres = [...out.keys()].filter(i => libre(i) && part(i, estNombre) >= 0.8);
      const tva = nombres.find(i => part(i, x => VAT_RATES.includes(Number(nombreImport(x)))) === 1);
      const prix = nombres.find(i => i !== tva);
      if (prix != null) out[prix] = 'unitPrice';
      if (tva != null && prix != null) out[tva] = 'vatRate';
    }
    return out;
  }

  // Une clé pour reconnaître un doublon : le matricule d'abord (sept chiffres, comme la console et le
  // Cabinet), le nom sinon — sans accents, sans ponctuation, sans espaces en trop. Deux homonymes
  // aux matricules DIFFÉRENTS ne sont pas le même client.
  const cleNom = nom => plier(nom).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function memeClient(a, b) {
    const ma = chiffresMatricule(a.matricule), mb = chiffresMatricule(b.matricule);
    if (ma && mb) return ma === mb;
    // (1.390.219) Deux « Taoufik Masmoudi » sans matricule, l'un à Sfax, l'autre à Gabès, sont deux clients.
    if (cleNom(a.city) && cleNom(b.city) && cleNom(a.city) !== cleNom(b.city)) return false;
    return !!cleNom(a.name) && cleNom(a.name) === cleNom(b.name);
  }

  // (1.390.514) Retrouver une fiche parmi des milliers : celles qui partagent une clé (`ranger` : les siennes, `chercher` : celles qu'on veut), et la première qui convient, comme
  // une recherche ligne à ligne. Celle-ci prenait douze secondes pour huit mille articles, à chaque choix fait dans la fenêtre.
  function annuaire(ranger, chercher, meme) {
    const par = new Map(); let n = 0;
    return {
      noter(fiche, x) { const e = { fiche, x, n: n++ }; ranger(fiche).forEach(k => { const l = par.get(k); if (l) l.push(e); else par.set(k, [e]); }); },
      trouver(obj) {
        const vues = chercher(obj).map(k => (par.get(k) || []).find(e => !meme || meme(e.fiche, obj))).filter(Boolean);
        return vues.length ? vues.reduce((a, b) => (a.n <= b.n ? a : b)).x : null;
      }
    };
  }
  // Le même article : le même code quand les deux en ont un, sinon le même nom.
  const codeDArticle = c => plier(String(c.code || '').trim());
  const ANNUAIRES = {
    catalogue: () => annuaire(c => { const k = codeDArticle(c), nom = cleNom(c.label); return k ? ['c' + k, 'n' + nom] : ['n' + nom, 's' + nom]; }, c => { const k = codeDArticle(c), nom = cleNom(c.label); return k ? ['c' + k, 's' + nom] : ['n' + nom]; }),
    tiers: () => { const cles = c => { const m = chiffresMatricule(c.matricule); return (m ? ['m' + m] : []).concat('n' + cleNom(c.name)); }; return annuaire(cles, cles, memeClient); },
    salaries: () => { const cles = c => { const m = String(c.cin || '').replace(/\s/g, ''); return (m ? ['m' + m] : []).concat('n' + cleNom(c.name)); }; return annuaire(cles, cles, memeSalarie); }
  };

  // (1.390.514) Les dépôts qu'une liste écrit. Un nom se retrouve tel quel ; sinon sans « magasin » ni « dépôt » (« Sfax » est « Magasin de Sfax »), quand un seul d'ici peut l'être.
  // Un nom inconnu se crée. Tant que l'entreprise n'a qu'un dépôt, sans nom à lui, un des noms de la liste le nomme : celui que la personne choisit (`choix.principal`, '' : aucun),
  // sinon le plus écrit. `choix.depots` à false : tout va au dépôt principal, et les quantités d'un même article s'additionnent. `ou(nom)` : où va une quantité ; « ?sfax », un dépôt à créer.
  // Un dépôt créé ne se supprime pas : au-delà de douze noms inconnus (une colonne d'emplacements prise pour des dépôts), rien ne se crée tant que la personne ne le demande pas.
  const nomCourtDepot = nom => cleNom(nom).replace(/\b(depots?|magasins?|entrepots?|boutiques?|de|du|d|la|le|les|l)\b/g, ' ').replace(/\s+/g, ' ').trim();
  function depotsDuTableau(data, noms, choix) {
    const ici = depotsDe(data), vus = new Map(), connus = new Map(ici.map(d => [cleNom(d.nom), d.id]));
    ['depot principal', 'principal'].forEach(k => { if (!connus.has(k)) connus.set(k, DEPOT_PRINCIPAL); });
    noms.forEach(nom => { const k = cleNom(nom); if (!k) return; if (vus.has(k)) vus.get(k).lignes++; else vus.set(k, { cle: k, nom: String(nom).trim(), lignes: 1, id: connus.get(k) || '' }); });
    const liste = [...vus.values()], pris = new Set(liste.map(x => x.id));
    liste.filter(x => !x.id).forEach(x => {
      const court = nomCourtDepot(x.nom), pareils = court ? ici.filter(d => nomCourtDepot(d.nom) === court && !pris.has(d.id)) : [];
      if (pareils.length === 1 && liste.filter(y => nomCourtDepot(y.nom) === court).length === 1) Object.assign(x, { id: pareils[0].id, dIci: pareils[0].nom });
    });
    const inconnus = liste.filter(x => !x.id), trop = inconnus.length > 12, range = choix.depots == null ? !trop : !!choix.depots;
    const peutNommer = ici.length === 1 && !String((data || {}).depotPrincipalNom || '').trim() && inconnus.length > 0 && inconnus.length === liste.length;
    const principal = !range || !peutNommer || choix.principal === '' ? null : inconnus.find(x => x.cle === choix.principal) || inconnus.reduce((a, b) => (b.lignes > a.lignes ? b : a));
    const ou = nom => { const x = vus.get(cleNom(nom)); return !x ? DEPOT_PRINCIPAL : x.id || (!range || x === principal ? DEPOT_PRINCIPAL : '?' + x.cle); };
    return { liste, inconnus, principal, peutNommer, trop, range, ou };
  }

  // Le PLAN d'un import. `choix` : { entete: bool (sinon deviné), champs: [clé par colonne] (sinon
  // déduits des titres, ou du contenu faute de titres) }. Chaque ligne rend son statut :
  //   nouveau   — elle entre ;
  //   existe    — elle désigne une fiche déjà là : on COMBLE ses cases vides (`complete`), jamais
  //               on ne remplace ce qui est rempli (10.9.1 — une fiche appartient à son auteur) ;
  //   remplace  — (catalogue) elle désigne une prestation d'EXEMPLE de l'assistant : ses prix sont
  //               les tiens, l'exemple devient ta prestation (10.12.0 — un prix posé par le
  //               logiciel n'est pas un prix décidé) ;
  //   doublon   — même fiche qu'une ligne plus haut dans la liste collée ;
  //   refus     — une cellule illisible ou un nom qui manque : la ligne n'entre pas, et le motif
  //               nomme la ligne et ce qui y est écrit (une cellule illisible n'est jamais un zéro).
  function planImport(type, texte, data, company, choix) {
    const champs = IMPORT_CHAMPS[type];
    if (!champs) throw new Error('Import : type inconnu « ' + type + ' »');
    const o = choix || {};
    const d = data || {};
    const co = company || d.company || {};
    const sep = separateurTableau(texte);
    // (1.390.450) Chaque rangée garde son numéro dans le fichier : une ligne vide au milieu décalait « Ligne 12 » d'autant.
    let brutes = decouperTableau(texte, sep, true).map((r, k) => Object.assign(r.map(String), { n: k + 1 })).filter(r => r.some(c => c.trim()));
    // Une ligne de TITRES : plus de la moitié de ses cases désignent une colonne connue. Un seul mot
    // reconnu dans une ligne de données (« Client Dupont », « Contact Pro SARL ») ne suffit pas à
    // la faire disparaître dans l'en-tête ; la case à cocher de l'écran tranche sinon. (1.390.386, S4) Ou deux titres exacts et
    // aucun nombre : « Désignation ; Marque ; Saison ; Prix TTC » créait un article nommé « Désignation » et perdait le prix.
    const usine = type === 'catalogue', estChiffre = c => { const v = nombreImport(String(c == null ? '' : c).replace(/us ?\$|[$£¥]/gi, '')); return v !== null && !Number.isNaN(v); };
    const lireTitres = (r, dessous) => {
      const reco = r.map(c => champDeEntete(type, c));
      const pleinesR = r.filter(c => String(c || '').trim()).length;
      const connus = reco.filter(Boolean).length;
      const exacts = r.filter(c => champs.some(x => x.noms.includes(cleEntete(c)))).length;
      const sansNombre = r.every(c => !estChiffre(c));
      // (1.390.492) Les titres d'une usine, que ces mots-là ne connaissent pas (« Item No. », « Goods », « U/Price(USD) ») : ce qu'on achète, et une colonne de
      // nombres dessous ; ou rien que des titres sûrs. Un article qui s'appelle « Produit rouge » n'a ni l'un ni l'autre.
      const lus = usine && sansNombre && !String(r).includes('@') ? r.map(lireTitre) : [], sur = (l, ks) => l.some(([k, rang]) => rang >= 3 && (!ks || ks.includes(k)));
      const chiffree = i => { const v = (dessous || []).map(x => String(x[i] || '').trim()).filter(Boolean); return v.length > 0 && v.filter(estChiffre).length >= v.length * 0.6; };
      const dUsine = lus.some(l => sur(l, ['label', 'code'])) && (lus.some((l, i) => l.some(([k]) => ['prix', 'total', 'qty'].includes(k)) && chiffree(i))
        || (pleinesR >= 2 && lus.every((l, i) => !String(r[i] || '').trim() || sur(l)) && !(dessous || []).slice(0, 3).some(x => x.filter(c => String(c || '').trim()).every(c => sur(lireTitre(c))))));
      // (1.390.492) « REFERANCE », « Telephonne » : reconnus à une lettre près, une fois la ligne des titres trouvée. Seuls, ils n'en font une que s'ils sont deux au moins, sans un nombre
      // sur leur rangée, avec des nombres dessous : « Eau potable » en tête d'une liste sans titres reste un client.
      const corriges = r.map((c, i) => { const t = cleEntete(c), juste = sansFaute(t); return reco[i] || juste === t || /\d/.test(t) ? '' : champDeEntete(type, juste); });
      const devines = connus + corriges.filter(Boolean).length, presque = devines >= 2 && devines * 2 > pleinesR && corriges.some(Boolean) && sansNombre && r.some((c, i) => String(c || '').trim() && chiffree(i));
      corriges.forEach((k, i) => { if (k) reco[i] = k; });
      if (usine) r.forEach((c, i) => { const k = reco[i] ? '' : champDUsine(c); if (k && !reco.includes(k)) reco[i] = k; });
      return { reco, pleinesR, connus: presque ? devines : connus, dUsine, titres: dUsine || presque || (connus > 0 && (connus * 2 > pleinesR || (exacts >= 2 && sansNombre))) };
    };
    // (1.390.219, l'essai du grossiste de Sfax) Les lignes AU-DESSUS des titres — « EXPORT GESTCOM 2019 - Quincaillerie
    // - le 08/12/2026 », une ligne vide, le nom de la société — ne sont ni des titres ni des données : quand la première
    // ligne n'est pas une ligne de titres et que l'une des quatre suivantes en est une (deux titres connus au moins), ce
    // qui la précède est laissé de côté, et le plan le DIT (`sautees`). Il fallait les effacer à la main.
    let sautees = [];
    if (o.entete !== false && brutes.length > 1 && !lireTitres(brutes[0], brutes.slice(1, 31)).titres) {
      // (1.390.492) Une usine met quinze lignes au-dessus de ses titres : son nom, son adresse, le numéro et la date. Elles devenaient des articles.
      const k = brutes.slice(1, usine ? 60 : 5).findIndex((r, i) => { const t = lireTitres(r, brutes.slice(i + 2, i + 32)); return t.dUsine || (i < 4 && t.titres && t.connus >= 2); });
      if (k >= 0) { sautees = brutes.slice(0, k + 1).map(r => r.map(c => c.trim()).filter(Boolean).join(' ')); brutes = brutes.slice(k + 1); }
    }
    const largeur = brutes.reduce((m, r) => Math.max(m, r.length), 0);
    const tete = brutes.length ? lireTitres(Array.from({ length: largeur }, (_, i) => brutes[0][i]), brutes.slice(1, 31)) : { reco: [], pleinesR: 0, connus: 0, titres: false };
    const reconnus = tete.reco;
    const pleines = tete.pleinesR;
    const entete = o.entete != null ? !!o.entete : tete.titres;
    // La MAUVAISE liste (vu à la souris) : un tarif collé dans l'import des CLIENTS annonçait
    // « 7 nouveaux clients », dont un nommé « Désignation » — aucun de ses titres n'est celui d'un
    // client, donc aucun n'était reconnu, donc chaque ligne devenait un client. Quand la première
    // ligne n'est PAS une ligne de titres de ce type mais qu'elle en est une, à plus de moitié, de
    // l'AUTRE, la liste a sans doute été collée dans la mauvaise fenêtre : le plan le DIT
    // (`autreListe`), et l'écran propose de l'importer là où elle va. Cocher « la première ligne
    // donne les titres » passe outre : c'est un choix, et il se respecte.
    // (1.390.492) Des clients collés chez les fournisseurs (et l'inverse) se disent aussi : « Client » y devenait un fournisseur.
    const ailleurs = { catalogue: ['clients', 'fournisseurs'], clients: ['catalogue', 'fournisseurs'], fournisseurs: ['catalogue', 'clients'] }[type] || ['catalogue'];
    const [autre, titresAutre] = brutes.length && o.entete == null && !entete
      ? ailleurs.map(k => [k, brutes[0].map(c => String(c || '').trim()).filter(c => champDeEntete(k, c))]).sort((a, b) => b[1].length - a[1].length)[0] : ['', []];
    // (1.390.492, constat 170) Une liste de FACTURES n'a sa place dans aucune de ces fenêtres. Chez les clients, « Client ; Solde » seuls restent une liste de clients.
    const tiers = type === 'clients' || type === 'fournisseurs', deFactures = o.entete == null && !entete ? titresDeRegistre(brutes).titres : [];
    const factures = deFactures.length && !(tiers && !deFactures.some(c => UN_JOUR.test(platTitre(c)) || UNE_PIECE.test(platTitre(c)))) ? deFactures : [];
    const autreListe = titresAutre.length && titresAutre.length * 2 > pleines ? autre : factures.length ? 'factures' : '';
    const titres = entete && brutes.length ? Array.from({ length: largeur }, (_, i) => String(brutes[0][i] || '').trim()) : [];
    let donnees = entete ? brutes.slice(1) : brutes;
    // (1.390.492) Une seconde rangée de titres (« (PCS) », « (USD) ») : des mots courts, aucun chiffre. Elle complète la première.
    if (tete.dUsine && donnees.length > 1 && donnees[0].filter(c => String(c || '').trim()).every(c => /^\(.{1,12}\)$/.test(String(c).trim()) && !/\d/.test(c))) {
      donnees[0].forEach((c, i) => { if (String(c || '').trim()) titres[i] = `${titres[i] || ''} ${String(c).trim()}`.trim(); });
      donnees = donnees.slice(1);
    }
    let colonnes, colonneRef = -1;
    if (Array.isArray(o.champs) && o.champs.length) colonnes = Array.from({ length: largeur }, (_, i) => champs.some(c => c.k === o.champs[i]) ? o.champs[i] : '');
    else if (entete) colonnes = reconnus.slice();
    else colonnes = devinerColonnes(type, donnees, largeur);
    // Un champ NOMBRE n'a qu'une colonne : la première gagne, les suivantes sont ignorées (et le
    // disent, puisque leur liste repasse sur « Ignorer »).
    champs.filter(c => c.nombre).forEach(c => { let vu = false; colonnes = colonnes.map(k => { if (k !== c.k) return k; if (vu) return ''; vu = true; return k; }); });
    // (essai « stock », 14/12/2026) Le code d'un article non plus : « Réf. » et « Code barres » se collaient en un seul code
    // (« DJ16 6191234567890 »), que la douchette ne retrouvait jamais. Une seule colonne le donne : celle du code-barres
    // quand son titre le dit (c'est lui que la douchette lit), sinon la première ; l'autre repasse sur « Ignorer ».
    if (type === 'catalogue' && colonnes.filter(k => k === 'code').length > 1) {
      const barres = colonnes.findIndex((k, i) => k === 'code' && /\b(barres?|ean|barcode|gencod)\b/.test(plier(titres[i] || '')));
      // (1.390.492) « Code article » et « Référence » : le sien est le code, celle de l'usine distingue. « Référence fournisseur » devant « Code article » ne prend pas sa place.
      // Un code que la moitié des lignes partagent est celui d'une famille.
      const valeurs = i => donnees.map(r => String(r[i] || '').trim()).filter(Boolean), aSoi = i => { const v = valeurs(i); return v.length > 0 && new Set(v).size * 2 > v.length; };
      const note = i => (aSoi(i) ? 0 : -9) + deQuelCode(titres[i]), siens = colonnes.map((k, i) => (k === 'code' ? i : -1)).filter(i => i >= 0).sort((a, b) => note(b) - note(a) || a - b);
      const garde = barres >= 0 ? barres : siens[0];
      // (1.390.486) Écartée au profit du code-barres, la référence sert encore : c'est elle qui distingue deux articles du même nom.
      const autres = siens.filter(i => i !== garde && aSoi(i));
      if (autres.length) colonneRef = autres[autres.length - 1];
      colonnes = colonnes.map((k, i) => (k === 'code' && i !== garde ? '' : k));
    }
    // (1.390.492) « Référence du fournisseur » : seule, elle est le code de l'article ; à côté d'un code, elle distingue les articles du même nom.
    if (type === 'catalogue' && colonnes.includes('ref')) {
      if (!colonnes.includes('code')) colonnes[colonnes.indexOf('ref')] = 'code'; else colonneRef = colonnes.indexOf('ref');
      if (!o.refPartout) colonnes = colonnes.map(k => (k === 'ref' ? '' : k));
    }
    // (1.390.401) Une seule unité aussi : « Unité » et « Unité stock » se collaient (« pièce carton »). Le titre exact d'abord.
    if (type === 'catalogue' && colonnes.filter(k => k === 'unit').length > 1) {
      const exacte = colonnes.findIndex((k, i) => k === 'unit' && champs.find(c => c.k === 'unit').noms.includes(cleEntete(titres[i] || '')));
      const garde = exacte >= 0 ? exacte : colonnes.indexOf('unit');
      colonnes = colonnes.map((k, i) => (k === 'unit' && i !== garde ? '' : k));
    }
    // (1.390.492) « Item » 1, 2, 3 compte les lignes : ce n'est le nom de personne.
    if (usine && entete && colonnes.includes('label') && colonnes.some(k => k === 'description' || k === 'code')) {
      const i = colonnes.indexOf('label'), v = donnees.map(r => String(r[i] || '').trim()).filter(Boolean);
      if (!Array.isArray(o.champs) && v.length > 1 && v.every((x, j) => /^\d{1,4}$/.test(x) && (!j || Number(x) > Number(v[j - 1]))) && Number(v[0]) <= 1) colonnes[i] = '';
    }
    // Un catalogue sans colonne « Désignation » mais avec une « Description » : c'est elle qui nomme
    // (« Description / Prix », l'usage anglais). Sans ça, chaque ligne serait refusée faute de nom.
    if (type === 'catalogue' && !colonnes.includes('label') && colonnes.includes('description')) colonnes[colonnes.indexOf('description')] = 'label';

    // (1.390.492) Une facture ouverte dans le catalogue : une quantité, un prix, et un montant qui est leur produit. Sa quantité est ce qu'on a acheté, pas un stock ;
    // son prix est un prix d'achat, pas un prix de vente. `choix.facture` : 'non', la liste se lit telle quelle.
    const lus = usine && entete ? titres.map(lireTitre) : [], estLu = (i, k) => (lus[i] || []).some(([x]) => x === k), decimal = v => { const n = nombreImport(String(v == null ? '' : v).replace(/us ?\$|[$£¥]/gi, '')); return n === null || Number.isNaN(n) ? null : n; };
    const colQte = lus.findIndex((l, i) => l.some(([k, rang]) => k === 'qty' && rang >= 2)), colPrix = lus.findIndex((l, i) => estLu(i, 'prix')), colTotal = lus.findIndex((l, i) => estLu(i, 'total'));
    // (constat 170) Un client, un fournisseur, un numéro de facture qui change d'une rangée à l'autre : un historique, pas UNE facture. La quantité y est vendue ou
    // achetée, ce n'est pas un stock ; chez un fournisseur, le prix est un coût. Une date ou un bon de livraison qui change est ordinaire (la facture du mois d'une carrière).
    const change = re => usine && entete && titres.some((x, i) => !colonnes[i] && i !== colonneRef && re.test(platTitre(x)) && new Set(donnees.map(r => String(r[i] || '').trim()).filter(Boolean)).size > 1);
    const parFournisseur = change(UN_FOURNISSEUR), parPiece = change(UN_CLIENT) || change(UNE_FACTURE), historique = (parPiece || (parFournisseur && change(UN_JOUR))) && colonnes.some(k => k === 'label' || k === 'code');
    let facture = null;
    if (colQte >= 0 && colPrix >= 0 && colTotal >= 0 && !parFournisseur && !parPiece) {
      const dites = donnees.map(r => [decimal(r[colQte]), decimal(r[colPrix]), decimal(r[colTotal])]).filter(([q, x, t]) => q > 0 && x > 0 && t > 0);
      if (dites.length >= 3 && dites.filter(([q, x, t]) => Math.abs(q * x - t) <= Math.max(0.011, q * 0.0051)).length >= dites.length * 0.6) facture = { lignes: dites.length, total: round3(dites.reduce((a, [, , t]) => a + t, 0)) };
    }
    const commande = usine && entete && !parFournisseur && !parPiece ? commandeDuTableau(titres, donnees) : null;
    if (!facture && commande && colQte >= 0 && colPrix >= 0) {
      const dites = donnees.map(r => [decimal(r[colQte]), decimal(r[colPrix])]).filter(([q, x]) => q > 0 && x > 0);
      if (dites.length >= 3) facture = { lignes: dites.length, total: round3(dites.reduce((a, [q, x]) => a + round3(q * x), 0)), commande: objetDeLaCommande(commande) };
    }
    if (historique && !(Array.isArray(o.champs) && o.champs.length)) {
      const achete = parFournisseur && !colonnes.includes('unitCost');
      colonnes = colonnes.map(k => (k === 'initialQty' ? '' : achete && k === 'unitPrice' ? 'unitCost' : k));
    } else if (facture && o.facture !== 'non' && !(Array.isArray(o.champs) && o.champs.length)) {
      colonnes = colonnes.map((k, i) => (k === 'initialQty' || i === colTotal ? '' : i === colPrix || k === 'unitPrice' ? '' : k));
      colonnes[colPrix] = 'unitCost';
    } else if (usine && entete && colQte >= 0 && colPrix < 0 && colTotal >= 0 && colonnes[colTotal] === 'unitPrice' && !(Array.isArray(o.champs) && o.champs.length)) colonnes[colTotal] = '';   // le montant d'une ligne n'est pas le prix d'une pièce
    // (1.390.492) Un prix en dollars n'est pas un prix en dinars : « 5,15 » y devenait 5,150 DT de prix de vente. La monnaie se lit dans le titre, sinon dans les cases,
    // sinon au-dessus des titres. Le prix reste alors de côté, et le plan le dit (`monnaie`) ; avec un cours (`choix.cours`), il entre converti, comme coût.
    let monnaie = null, supposee = false;
    if (usine && o.monnaie !== 'base') {
      const base = normCurrency(co.currency), PRIX = ['unitPrice', 'unitPriceTTC', 'unitCost'], dites = xs => [...new Set(xs.flatMap(devisesDans))];
      const dessus = tete.dUsine ? dites(sautees) : [];
      const ecrites = i => {
        const d = dites([titres[i]]);
        if (d.length) return d;
        const v = donnees.map(r => String(r[i] || '').trim()).filter(Boolean).slice(0, 60), avec = v.filter(x => devisesDans(x).length);
        return avec.length * 2 > v.length ? dites(avec) : dessus.length === 1 ? dessus : [];
      };
      // La monnaie étrangère de cette colonne ; '' : un prix d'usine, sans sa monnaie ; null : rien à dire, ce sont tes prix.
      // (1.390.492) Ce qu'on a acheté, sans un mot sur la monnaie ni « HT », ni « TVA » : 3,75 n'est pas forcément 3,750 DT. Un arrivage ou des titres anglais : le prix attend
      // qu'on le dise. La facture d'un fournisseur en français entre en dinars, et l'écran le dit (`supposee`) ; `choix.monnaie` : 'autre', la personne la corrige.
      const tue = facture && o.facture !== 'non' ? monnaieTue(titres, !!facture.commande) : '', muette = tue === 'demander' || (!!tue && o.monnaie === 'autre');
      const de = i => { const d = ecrites(i); return d.length ? (d.includes(base) ? null : d[0]) : muette || PRIX_D_USINE.test(platTitre(titres[i])) ? '' : null; };
      if (facture) { const d = ecrites(colPrix); facture.devise = d.length === 1 ? d[0] : ''; supposee = !!tue && !muette && !d.length && colonnes[colPrix] === 'unitCost'; }
      let i = colonnes.findIndex((k, j) => PRIX.includes(k) && de(j) !== null), champ = i >= 0 ? colonnes[i] : '';
      if (i < 0 && !colonnes.includes('unitCost') && !(Array.isArray(o.champs) && o.champs.length)) i = lus.findIndex((l, j) => !colonnes[j] && estLu(j, 'prix') && de(j) !== null);
      if (i >= 0) {
        // Une usine écrit ce qu'elle vend : son prix est un coût, sauf si la personne en décide autrement.
        if (!champ || !(Array.isArray(o.champs) && o.champs.length) || o.propose) champ = colonnes.some((k, j) => k === 'unitCost' && j !== i) ? champ || 'unitPrice' : 'unitCost';
        const ex = donnees.map(r => decimal(r[i])).find(v => v > 0), cours = Number(o.cours) > 0 ? Number(o.cours) : 0, voulue = Array.isArray(o.champs) && !!o.champs[i] && !o.propose;
        monnaie = { code: de(i), titre: titres[i] || '', colonne: i, champ, cours, voulue, exemple: ex == null ? null : ex, dUsine: PRIX_D_USINE.test(platTitre(titres[i])) };
        colonnes = colonnes.map((k, j) => (j === i ? (cours || voulue ? champ : '') : k === champ ? '' : k));
        // (1.390.504) Un tarif à deux prix : le sien en dinars entre quand même, l'écran ne dit pas « sans prix ».
        monnaie.autrePrix = colonnes.some((k, j) => j !== i && (k === 'unitPrice' || k === 'unitPriceTTC'));
      }
    }

    const lire = (r, k) => {
      const c = champs.find(x => x.k === k);
      // (1.390.450) Une case écrite sur plusieurs lignes n'en garde que là où la fiche en a (une adresse, une description).
      const propre = v => { const t = String(v == null ? '' : v).trim(); return c && c.joint === '\n' ? t : t.replace(/\s*\n\s*/g, ' '); };
      const vals = colonnes.map((kk, i) => kk === k ? propre(r[i]) : '').filter(Boolean);
      return c && c.nombre ? (vals[0] || '') : vals.join(c ? c.joint : ' ');
    };
    const assujetti = assujettiTVA(co);
    const vatDefaut = defaultVat(co);
    const existants = type === 'clients' ? (d.clients || []) : type === 'fournisseurs' ? (d.suppliers || []) : type === 'salaries' ? (d.employees || []) : (d.catalog || []);
    const sorte = type === 'clients' || type === 'fournisseurs' ? 'tiers' : type, dejaLus = ANNUAIRES[sorte](), dejaLa = ANNUAIRES[sorte](), parNomIci = new Map();
    existants.forEach(x => { dejaLa.noter(x, x); if (sorte === 'catalogue' && !x.archived) { const k = cleNom(x.label); if (!parNomIci.has(k)) parNomIci.set(k, x); } });
    // (1.390.492) « TOTAL », puis « SAY US DOLLARS… », les conditions, la banque de l'usine : rien de cela n'est un article.
    const totaux = [];
    if (usine) {
      const pleinesDe = r => r.map(c => String(c || '').trim()).filter(Boolean), dePrix = [colPrix, ...colonnes.map((k, i) => (['unitPrice', 'unitPriceTTC', 'unitCost'].includes(k) ? i : -1))].filter(i => i >= 0);
      let fini = false;
      donnees = donnees.filter(r => {
        const v = pleinesDe(r), mots = platTitre(v[0]), sansPrix = !dePrix.some(i => decimal(r[i]) !== null);
        const total = sansPrix && EST_TOTAL.test(mots) && RIEN_QU_UN_TOTAL.test(mots);
        if (!total && !(fini && sansPrix && v.length === 1 && largeur > 2)) return true;
        fini = true; totaux.push({ n: r.n, texte: v[0] });
        return false;
      });
    }
    // (1.390.514) Le dépôt de chaque quantité. Sans colonne de stock, il n'y a rien à y ranger.
    const enStock = type === 'catalogue' && colonnes.includes('initialQty'), depots = enStock && colonnes.includes('depot') && moduleOn(d, 'stock') ? depotsDuTableau(d, donnees.map(r => lire(r, 'depot')), o) : null;
    // Ce qui a déjà bougé, article par article et dépôt par dépôt, comme si tout était suivi : un stock de départ est une case vide tant qu'il n'y a rien.
    let bouges = null;
    const aBouge = (c, lieu) => {
      if (!bouges) { bouges = new Set(); stockMovements({ ...d, catalog: existants.map(x => (x.tracked || estKit(x) ? x : { ...x, tracked: true })) }).forEach(m => { bouges.add(m.itemId); bouges.add(`${m.itemId}|${m.depotId}`); }); }
      return bouges.has(lieu ? `${c.id}|${lieu}` : c.id);
    };
    const lignes = donnees.map(r => {
      const n = r.n;
      const extrait = r.map(c => String(c || '').trim()).filter(Boolean).slice(0, 3).join(', ');
      const ligne = { n, cellules: r, statut: 'nouveau', motifs: [], avert: [], complete: [], existant: null };
      const refus = m => { ligne.statut = 'refus'; ligne.motifs.push(`Ligne ${n}${extrait ? ` (${extrait})` : ''} : ${m}`); };
      if (type === 'salaries') {
        const num = (k, quoi) => { const b = lire(r, k); const v = nombreImport(b); if (v === null) return null; if (Number.isNaN(v) || v < 0) { refus(`« ${b} » n'est pas ${quoi}. Écris-le en chiffres.`); return null; } return v; };
        const dat = (k, quoi) => { const b = lire(r, k); const v = dateImport(b); if (v === null) return ''; if (Number.isNaN(v)) { refus(`« ${b} » n'est pas une date (${quoi}) : écris-la jour/mois/année, comme 02/01/2024.`); return ''; } return v; };
        const ctr = plier(lire(r, 'contract'));
        const contrat = !ctr ? 'cdi' : (CONTRACT_TYPES.find(([k]) => ctr === k || ctr.startsWith(k) || ctr.includes(k)) || [''])[0];
        const chef = plier(lire(r, 'headOfFamily'));
        const obj = { name: lire(r, 'name'), cin: lire(r, 'cin'), cnss: lire(r, 'cnss'), position: lire(r, 'position'), contract: contrat || 'cdi',
          hireDate: dat('hireDate', 'son embauche'), grossSalary: num('grossSalary', 'un salaire') || 0, iban: lire(r, 'iban').replace(/[\s.-]/g, ''), email: lire(r, 'email'),
          phone: lire(r, 'phone'), address: lire(r, 'address'), birthDate: dat('birthDate', 'sa naissance'), children: Math.round(num('children', 'un nombre d\'enfants') || 0),
          headOfFamily: /^(oui|o|x|1|vrai|yes|y|chef|chef de famille|marie|mariee)\b/.test(chef) };
        ligne.objet = obj;
        if (!obj.name) refus('le nom manque — c\'est lui qui s\'imprime sur son bulletin.');
        if (ligne.statut !== 'refus' && !obj.hireDate) refus('la date d\'embauche manque — sans elle, aucun bulletin.');
        if (ligne.statut !== 'refus' && !(obj.grossSalary > 0)) refus('le salaire brut manque — sans lui, aucun bulletin.');
        if (ctr && !contrat) ligne.avert.push(`contrat « ${lire(r, 'contract')} » inconnu : il entre en CDI, change-le sur sa fiche s'il le faut.`);
        if (obj.iban && !/^\d{20}$/.test(obj.iban)) ligne.avert.push(`le RIB « ${lire(r, 'iban')} » n'a pas les vingt chiffres d'un RIB tunisien : relis-le avant le premier virement.`);
        if (obj.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(obj.email)) ligne.avert.push(`l'email « ${obj.email} » n'a pas la forme d'une adresse.`);
        if (ligne.statut === 'refus') return ligne;
        const avant = dejaLus.trouver(obj);
        if (avant) { ligne.statut = 'doublon'; ligne.motifs.push(`même salarié que la ligne ${avant.n}`); return ligne; }
        const ex = dejaLa.trouver(obj);
        if (ex) { ligne.statut = 'existe'; ligne.existant = ex.id; ligne.complete = ['cin', 'cnss', 'position', 'iban', 'email', 'phone', 'address', 'birthDate'].filter(k => obj[k] && !String(ex[k] || '').trim()); }
        dejaLus.noter(obj, ligne);
        return ligne;
      }
      if (type === 'clients' || type === 'fournisseurs') {
        const fournisseur = type === 'fournisseurs';
        // Ce que dit la colonne du type : client, fournisseur, ou rien (« les deux », vide, autre chose) ; chez les
        // clients, « Type » se lit d'abord comme une catégorie de prix, sauf quand sa case dit « Client » ou « Fournisseur ».
        const genreTiers = v => { const t = plier(v).replace(/[^a-z0-9]+/g, ' ').trim(); return !t ? '' : /^(c|cl|cli|client|clients|customer|customers|411\d*)$/.test(t) ? 'clients' : /^(f|fr|frs|four|fourn|fournisseur|fournisseurs|supplier|suppliers|vendor|vendors|401\d*)$/.test(t) ? 'fournisseurs' : ''; };
        const typeEnCategorie = !fournisseur && !lire(r, 'tiersType') && genreTiers(lire(r, 'categorieTarif'));
        const genre = genreTiers(lire(r, 'tiersType')) || typeEnCategorie;
        const adr = [lire(r, 'address'), lire(r, 'complement')].filter(Boolean).join('\n');
        const obj = { name: lire(r, 'name'), contact: lire(r, 'contact'), matricule: lire(r, 'matricule'), phone: lire(r, 'phone'), email: lire(r, 'email'), address: adr, notes: lire(r, 'notes') };
        if (fournisseur) Object.assign(obj, { bank: lire(r, 'bank'), rib: lire(r, 'rib') });
        // (1.390.219) Les conditions : une case vide n'écrit rien (la fiche garde « celle de tes réglages ») ; une case
        // illisible ne refuse pas le client — elle se dit, et sa fiche se règle à la main.
        const condition = (k, quoi, lireV) => {
          const b = lire(r, k);
          if (!b) return;
          const v = lireV(b);
          if (v === null) ligne.avert.push(`${quoi} « ${b} » illisible : elle n'est pas reprise, règle-la sur sa fiche.`);
          else obj[k] = v;
        };
        condition('withholdingRate', 'retenue à la source', b => {
          let v = nombreImport(b);
          if (v === null || Number.isNaN(v) || v < 0 || v >= 100) return null;
          // « 0,015 » est 1,5 % écrit en fraction (Excel au format pourcentage) ; « 0,5 » reste 0,5 %, un taux de la liste.
          if (v > 0 && v < 0.5 && WITHHOLDING_RATES.includes(Math.round(v * 10000) / 100)) v = Math.round(v * 10000) / 100;
          return v;
        });
        condition('paymentTermsDays', 'le délai de paiement', b => {
          const t = plier(b).trim();
          if (/^(comptant|a reception|reception|immediat)$/.test(t)) return 0;
          const v = nombreImport(t.replace(/\s*(j|jours?)\.?$/, ''));
          return v === null || Number.isNaN(v) || v < 0 || v > 365 || !Number.isInteger(v) ? null : v;
        });
        if (!fournisseur) {
          condition('creditLimit', 'le plafond de crédit', b => { const v = nombreImport(b); return v === null || Number.isNaN(v) || v < 0 ? null : v; });
          const cat = typeEnCategorie ? '' : lire(r, 'categorieTarif'), ville = lire(r, 'city'), pays = lire(r, 'country');
          if (cat) obj.categorieTarif = cat;
          if (ville) obj.city = ville;
          if (pays) obj.country = pays;
        }
        ligne.objet = obj;
        if (genre && genre !== type) {
          ligne.statut = 'autre'; ligne.genre = genre;
          ligne.motifs.push(`${genre === 'fournisseurs' ? 'un fournisseur' : 'un client'} : il va dans tes ${genre}`);
          return ligne;
        }
        if (!obj.name) refus(fournisseur ? 'le nom manque — c\'est lui qui se lit sur chaque achat.' : 'le nom manque — c\'est lui qui s\'imprime sur chaque pièce.');
        if (obj.email && !obj.email.split(/\s*,\s*/).every(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))) ligne.avert.push(`l'email « ${obj.email} » n'a pas la forme d'une adresse : un envoi n'arriverait pas.`);
        // (issue 15 V-14) Un matricule de travers s'importait sans un mot. On prévient (un client étranger a une autre forme), on ne refuse pas.
        if (obj.matricule && !matriculeBienForme(obj.matricule) && !/^\d{8}$/.test(mfCompact(obj.matricule)) && !numeroFiscalEtranger(obj.matricule)) ligne.avert.push(`le matricule « ${obj.matricule} » n'a ni la forme d'un matricule fiscal (1234567A/A/M/000) ni celle d'un CIN (8 chiffres) : relis-le, sauf client à l'étranger.`);
        // Un RIB tunisien a vingt chiffres : un autre se garde tel quel (un IBAN étranger), et se dit avant le virement.
        if (obj.rib && !/^\d{20}$/.test(obj.rib.replace(/[\s.-]/g, ''))) ligne.avert.push(`le RIB « ${obj.rib} » n'a pas les vingt chiffres d'un RIB tunisien : relis-le avant le premier virement.`);
        if (ligne.statut === 'refus') return ligne;
        const avant = dejaLus.trouver(obj);
        if (avant) { ligne.statut = 'doublon'; ligne.motifs.push(`même ${fournisseur ? 'fournisseur' : 'client'} que la ligne ${avant.n}`); return ligne; }
        const ex = dejaLa.trouver(obj);
        if (ex) {
          ligne.statut = 'existe'; ligne.existant = ex.id;
          // Une condition posée (même 0 : « à réception ») comble une case vide, jamais une case remplie.
          const pose = k => obj[k] != null && obj[k] !== '';
          ligne.complete = ['contact', 'matricule', 'phone', 'email', 'address', 'notes'].concat(fournisseur ? ['bank', 'rib'] : ['city', 'country', 'categorieTarif']).filter(k => obj[k] && !String(ex[k] || '').trim())
            .concat(['withholdingRate', 'paymentTermsDays'].concat(fournisseur ? [] : ['creditLimit']).filter(k => pose(k) && (ex[k] == null || ex[k] === '')));
        }
        dejaLus.noter(obj, ligne);
        return ligne;
      }
      // Le catalogue. Chaque nombre dit ce qu'il est, et son refus aussi — accordé à la main :
      // « une quantité négatif » se lit.
      const nombre = (k, quoi, negatif) => {
        const brut = lire(r, k), autre = monnaie && monnaie.champ === k;
        if (autre && !monnaie.cours) return null;
        const lu = autre ? decimal(brut) : nombreImport(brut), v = autre && lu != null ? round3(lu * monnaie.cours) : autre && String(brut).trim() ? NaN : lu;
        if (v === null) return null;
        if (Number.isNaN(v)) { refus(`« ${brut} » n'est pas ${quoi}. Écris-le en chiffres.`); return null; }
        if (v < 0) { refus(`${negatif} (« ${brut} ») n'existe pas.`); return null; }
        return v;
      };
      // (1.390.386, S4) La désignation SEULE manque : une taille et une couleur ne nomment pas un article (« S Noir »).
      const designation = lire(r, 'label'), taille = lire(r, 'taille'), couleur = lire(r, 'couleur');
      if (!designation) refus('la désignation manque — c\'est elle qui s\'écrit sur la ligne du devis.');
      const label = nomDecline(designation, taille, couleur);
      ligne.designation = designation;
      let vat = null;
      const vBrut = lire(r, 'vatRate');
      if (vBrut) {
        let v = nombreImport(vBrut);
        if (v !== null && !Number.isNaN(v) && v > 0 && v < 1) v = Math.round(v * 10000) / 100;
        if (v === null || Number.isNaN(v) || !VAT_RATES.includes(v)) refus(`TVA « ${vBrut} » inconnue : SkanFact connaît ${liste(VAT_RATES.map(x => x + ' %'))}.`);
        else vat = v;
      }
      if (vat == null) vat = vatDefaut;
      if (!assujetti && vat > 0) { ligne.avert.push(`TVA mise à 0 % au lieu de ${vat} % : ton régime ne facture pas de TVA.`); vat = 0; }
      let prix = nombre('unitPrice', 'un prix', 'un prix négatif');
      const ttc = nombre('unitPriceTTC', 'un prix', 'un prix négatif');
      // (1.390.386) Le prix TTC du fichier est celui de l'étiquette : il se garde, et le HT est son arrondi. Les deux dans le
      // fichier : ils vont ensemble quand le HT écrit est l'arrondi du TTC, à SES décimales (« 71,43 » pour 85) ; sinon le HT reste,
      // et la ligne le dit. Jamais un seuil en dinars : 0,050 hors taxe n'est pas 0,055 TTC.
      let etiquette = 0;
      if (ttc > 0) {
        const exact = htDeTtc(ttc, vat), brut = lire(r, 'unitPrice').replace(/[^\d.,]/g, ''), dec = Math.min(6, (/[.,](\d+)$/.exec(brut) || ['', ''])[1].length);
        // (1.390.390) Un tableur perd ses zéros : 4,000 arrive « 4 », et l'arrondi « à ses décimales » laissait passer un demi-dinar (le
        // lait à 4,280 sans sa colonne TVA entrait à 3,597). Écrit à moins de trois décimales, le HT doit aussi tomber à 1 % près.
        const proche = Math.abs(exact - prix) <= 0.5 / Math.pow(10, dec) + 1e-6 && (dec >= 3 || Math.abs(exact - prix) <= 0.01 * exact);
        if (prix == null || proche) {
          etiquette = round3(ttc);
          if (prix != null && round3(exact) !== round3(prix)) ligne.avert.push(`prix HT ${money(prix, co.currency)} arrondi dans ton fichier : ${money(round3(exact), co.currency)} retenu, celui de ${money(ttc, co.currency)} TTC.`);
          prix = round3(exact);
        } else ligne.avert.push(`son prix HT (${money(prix, co.currency)}) et son prix TTC (${money(ttc, co.currency)}) ne vont pas ensemble à ${String(vat).replace('.', ',')} % de TVA : le HT est gardé, et il se vendra ${money(round3(prix * (1 + vat / 100)), co.currency)} TTC.`);
      }
      const cout = nombre('unitCost', 'un coût', 'un coût négatif');
      // (1.390.219, l'essai du grossiste de Sfax : 137 lignes refusées) Un stock NÉGATIF (« -2 », l'article vendu avant
      // d'être réceptionné) ne refuse plus l'article : il entre, suivi en stock, à zéro — et la ligne dit de le compter.
      // Refuser, c'était perdre l'article ET obliger à corriger le tableur puis à tout refaire.
      const qBrut = lire(r, 'initialQty'), qLu = nombreImport(qBrut);
      const negatif = qLu !== null && !Number.isNaN(qLu) && qLu < 0;
      const qte = negatif ? null : nombre('initialQty', 'une quantité', 'un stock de départ négatif');
      const seuil = nombre('minStock', 'un seuil', 'un seuil négatif'), cible = nombre('stockCible', 'un stock à atteindre', 'un stock à atteindre négatif');
      const obj = { label, code: lire(r, 'code'), description: lire(r, 'description'), unit: uniteImport(lire(r, 'unit')), unitPrice: prix || 0, unitCost: cout || 0, vatRate: vat };
      if (etiquette) obj.prixEtiquette = etiquette;
      const famille = lire(r, 'famille'), emplacement = lire(r, 'location');
      if (famille) obj.famille = famille;
      if (emplacement) obj.location = emplacement;
      if (taille) obj.taille = taille;
      if (couleur) obj.couleur = couleur;
      if (colonneRef >= 0 && String(r[colonneRef] || '').trim()) ligne.ref = String(r[colonneRef]).trim();
      if (seuil) obj.minStock = seuil;
      if (cible) obj.stockCible = cible;
      // (essai « stock », 14/12/2026) Un stock ÉCRIT à 0 est un article suivi, à zéro aujourd'hui : il devenait « non suivi »
      // (102 suivis sur 105). Seule une case vide laisse l'article hors du stock (une prestation).
      if (qte != null) Object.assign(obj, { tracked: true, initialQty: qte, initialCost: cout || 0 });
      if (negatif) {
        Object.assign(obj, { tracked: true, initialQty: 0, initialCost: 0 });
        ligne.avert.push(`stock « ${qBrut} » négatif : l'article entre suivi en stock, à zéro. Compte-le et pose sa quantité sur la page Stock.`);
      }
      // (1.390.488) Une liste sans colonne de stock : la personne peut demander que ses articles soient suivis, à zéro.
      if (o.suivre && !obj.tracked) Object.assign(obj, { tracked: true, initialQty: 0, initialCost: 0 });
      ligne.objet = obj;
      if (ligne.statut === 'refus') return ligne;
      const lieu = ligne.lieu = depots ? depots.ou(lire(r, 'depot')) : DEPOT_PRINCIPAL, place = depots && !depots.range ? cleNom(lire(r, 'depot')) : lieu, coutDuDepart = () => obj.initialCost || Number(ex && ex.unitCost) || 0;
      let ex = null;
      // Le stock de départ d'un article déjà là : sur sa fiche s'il n'a jamais bougé, sinon dans le dépôt où il n'a encore rien eu.
      const departIci = premier => {
        if (!obj.tracked || !(obj.initialQty > 0)) return;
        if (!estKit(ex) && (ex.tracked ? !aBouge(ex, lieu) : !aBouge(ex))) {
          ligne.depart = { qty: obj.initialQty, cout: coutDuDepart(), fiche: premier && !aBouge(ex) };
          ligne.complete.push('initialQty');
        } else ligne.avert.push(estKit(ex) ? 'c\'est un kit : ce sont ses composants qui ont un stock.' : ex.tracked ? 'le stock de départ n\'est pas repris sur une prestation qui existe déjà : passe par un mouvement sur la page Stock.'
          : 'le stock de départ n\'est pas repris : cet article a déjà servi sans être suivi en stock. Coche « Suivi en stock » sur sa fiche, puis compte-le dans Stock › Inventaire.');
      };
      // Un stock de départ SANS coût d'achat vaut zéro : la valeur du stock l'affiche, et chaque
      // vente le sort au coût nul — sa marge paraît trop belle, sans un mot (vu à la souris : un
      // tarif collé avec sa colonne « Stock » et sans colonne « Coût » annonçait 258 articles
      // valant 0,000 DT). On ne l'invente pas : on le DIT, là où l'on peut encore l'ajouter.
      const sansCout = () => ligne.avert.push(`stock de départ de ${qte} sans coût d'achat : il vaudra 0 dans ton stock, et la marge de ses ventes paraîtra trop belle tant que tu n'as pas renseigné ce coût (une colonne « Coût » dans ta liste, ou sa fiche).`);
      const avant = dejaLus.trouver(obj);
      // (1.390.514) Le même article, dans un autre dépôt : une autre quantité, pas un doublon. Elle se perdait.
      if (avant && depots && !avant.places.includes(place)) {
        avant.places.push(place);
        const siens = avant.objet;
        if (obj.unitPrice > 0 && siens.unitPrice > 0 && obj.unitPrice !== siens.unitPrice) ligne.avert.push(`son prix (${money(obj.unitPrice, co.currency)}) n'est pas celui de la ligne ${avant.n} (${money(siens.unitPrice, co.currency)}) : c'est celui-là qui reste. Un prix par dépôt n'existe pas.`);
        if (avant.statut === 'existe') { ligne.statut = 'existe'; ligne.existant = avant.existant; ex = existants.find(x => x.id === avant.existant); departIci(false); return ligne; }
        ligne.statut = 'depot'; ligne.avec = avant;
        if (negatif) ligne.avert = ligne.avert.filter(x => !x.startsWith('stock «')).concat(`stock « ${qBrut} » négatif : rien n'entre dans ce dépôt. Compte-le dans Stock › Inventaire.`);
        if (obj.tracked && !siens.tracked) Object.assign(siens, { tracked: true, initialQty: 0, initialCost: 0 });
        if (obj.initialQty > 0) { ligne.depart = { qty: obj.initialQty, cout: obj.initialCost || siens.initialCost || siens.unitCost || 0 }; if (!ligne.depart.cout && !(siens.initialQty > 0)) sansCout(); }
        return ligne;
      }
      // (1.390.219) « même prestation » se lisait sur des robinets ; le motif dit ce qui est pareil.
      const parCode = String(obj.code || '').trim() && String(avant ? avant.objet.code || '' : '').trim();
      if (avant) { ligne.statut = 'doublon'; ligne.motifs.push(parCode ? `même code que la ligne ${avant.n}` : `même désignation que la ligne ${avant.n}, sans deux codes différents pour les distinguer`); return ligne; }
      // (1.390.492) « Lanterne » et sa référence d'usine, quand le catalogue a « Lanterne LT-200 » sous un autre code : c'est lui, le nom porte cette référence.
      const nomme = [ligne.ref, obj.code].filter(Boolean).map(x => cleNom(nomDecline(label, '', x)));
      ex = dejaLa.trouver(obj) || nomme.map(k => parNomIci.get(k)).find(Boolean);
      if (ex && ex.fromSetup) { ligne.statut = 'remplace'; ligne.existant = ex.id; }
      else if (ex) {
        ligne.statut = 'existe'; ligne.existant = ex.id;
        ligne.complete = [['code', !String(ex.code || '').trim() && obj.code], ['description', !String(ex.description || '').trim() && obj.description], ['unit', !String(ex.unit || '').trim() && obj.unit],
          ['unitCost', !(Number(ex.unitCost) > 0) && obj.unitCost > 0], ['famille', !String(ex.famille || '').trim() && obj.famille],
          ['taille', !ex.taille && obj.taille], ['couleur', !ex.couleur && obj.couleur],
          ['location', !String(ex.location || '').trim() && obj.location], ['minStock', !(Number(ex.minStock) > 0) && obj.minStock > 0], ['stockCible', !(Number(ex.stockCible) > 0) && obj.stockCible > 0],
          // (1.390.386) Un article importé avant que le TTC ne se garde le retrouve, quand son HT en est l'arrondi et ne le redonne pas.
          ['prixEtiquette', etiquette > 0 && !(Number(ex.prixEtiquette) > 0) && etiquetteDe({ ...ex, prix: ex.unitPrice, prixEtiquette: etiquette }, ex, co) > 0 && Number(ex.vatRate) === vat && round3(Number(ex.unitPrice) * (1 + vat / 100)) !== etiquette]].filter(([, oui]) => oui).map(([k]) => k);
        // Le stock d'une prestation qui existe déjà a peut-être déjà bougé : un stock de départ
        // posé après coup réécrirait son histoire. On le DIT au lieu de l'avaler (règle 9.8.0).
        // (1.390.514) Jamais bougé, il entre : un catalogue se reprend souvent en deux fois, les articles, puis leurs quantités.
        departIci(true);
      }
      if (obj.tracked && obj.initialQty > 0 && !(ligne.depart ? ligne.depart.cout : ligne.statut !== 'existe' ? obj.initialCost : 1)) sansCout();
      ligne.places = [place];
      dejaLus.noter(obj, ligne);
      return ligne;
    });
    const compte = st => lignes.filter(l => l.statut === st).length, articlesDe = ls => new Set(ls.map(l => l.existant)).size;
    // Les dépôts où quelque chose entre : un nom qui n'est que sur des lignes refusées, ou déjà là, ne crée rien.
    if (depots) {
      depots.liste.forEach(x => { x.entrent = lignes.filter(l => l.objet && (l.statut === 'existe' ? l.depart : ['nouveau', 'remplace', 'depot'].includes(l.statut) && l.objet.tracked) && cleNom(lire(l.cellules, 'depot')) === x.cle).length; });
      Object.assign(depots, { liste: depots.liste.filter(x => x.entrent), creer: depots.inconnus.filter(x => depots.range && x !== depots.principal && x.entrent), principal: depots.principal && depots.principal.entrent ? depots.principal : null });
    }
    // Les exemples de l'assistant que la liste n'a pas repris : on propose de les retirer, s'ils ne
    // servent à aucune pièce — un catalogue de quarante prix réels n'a que faire de huit exemples.
    const repris = new Set(lignes.filter(l => l.statut === 'remplace').map(l => l.existant));
    const servi = c => [...(d.documents || []), ...(d.templates || []), ...(d.recurring || [])]
      .some(x => (x.lines || []).some(l => l.itemId === c.id || cleNom(l.label) === cleNom(c.label)));
    const exemples = type === 'catalogue' && lignes.some(l => ['nouveau', 'remplace'].includes(l.statut))
      ? (d.catalog || []).filter(c => c.fromSetup && !repris.has(c.id) && !servi(c)).map(c => ({ id: c.id, label: c.label }))
      : [];
    const parNom = new Map(), entrants = type === 'catalogue' ? lignes.filter(l => l.statut === 'nouveau') : [];
    // (1.390.486) Le même nom pour plusieurs références : la référence entre dans le nom, et le type devient la famille (`refDansNom` : la personne peut refuser).
    const candidats = new Map(entrants.map(l => [{ ...l.objet, type: l.designation, ...(l.ref ? { ref: l.ref } : {}) }, l]));
    const distincts = [...nomsDistincts([...candidats.keys()], existants.filter(c => !c.archived), !!o.refPartout)].map(([a, x]) => [candidats.get(a), x]);
    const types = [...new Set(distincts.map(([l]) => l.objet.label))], portent = new Map(), dejaPris = new Set(existants.filter(c => !c.archived).flatMap(c => [cleNom(c.label), typeDe(c)]));
    entrants.forEach(l => { const k = cleNom(l.objet.label); portent.set(k, (portent.get(k) || 0) + 1); });
    const partages = distincts.filter(([l]) => { const k = cleNom(l.objet.label); return portent.get(k) > 1 || dejaPris.has(k); }).length;
    if (o.refDansNom !== false) distincts.forEach(([l, x]) => Object.assign(l.objet, x));
    const distingues = distincts.length ? { n: partages || distincts.length, types, exemple: distincts[0][1].label, famille: distincts.some(([, x]) => x.famille), applique: o.refDansNom !== false } : null;
    // (1.390.492) La colonne qui vient d'entrer dans les noms le dit au-dessus d'elle ; refusée, elle reste de côté.
    if (colonneRef >= 0) colonnes[colonneRef] = o.refDansNom !== false && (o.refPartout || distincts.some(([l]) => l.ref)) ? 'ref' : '';
    // (1.390.386, S4) Ce que l'écran dit avant d'importer : les colonnes titrées qu'on laisse de côté, et les articles que rien ne
    // distinguera (deux codes, un seul nom, entre eux ou avec le catalogue). La commande d'un arrivage se lit dans la phrase d'en haut.
    const ignorees = titres.filter((t, i) => t && !colonnes[i] && !(monnaie && monnaie.colonne === i) && !(facture && facture.commande && commande.i === i) && donnees.some(r => String(r[i] || '').trim()));
    (entrants.length ? existants.filter(c => !c.archived).map(c => c.label) : []).concat(entrants.map(l => l.objet.label)).forEach(x => parNom.set(cleNom(x), (parNom.get(cleNom(x)) || 0) + 1));
    const memesNoms = entrants.filter(l => parNom.get(cleNom(l.objet.label)) > 1).map(l => l.objet.label);
    return {
      type, sep, entete, sautees, totaux, facture, monnaie, supposee, titres, ignorees, memesNoms, distingues, colonnes, largeur, lignes, exemples, autreListe, titresAutre: autreListe === 'factures' ? factures : autreListe ? titresAutre : [], historique,
      nouveaux: compte('nouveau'), remplaces: compte('remplace'), doublons: compte('doublon'), refus: compte('refus'),
      autres: compte('autre'), autreGenre: (lignes.find(l => l.statut === 'autre') || {}).genre || '',
      completes: articlesDe(lignes.filter(l => l.statut === 'existe' && l.complete.length)),
      inchanges: lignes.filter(l => l.statut === 'existe' && !l.complete.length).length,
      // `departs` : les articles déjà là qui prennent leur stock de départ, n'ayant encore rien bougé ; `ailleurs` : les quantités d'un article neuf dans un dépôt de plus.
      departs: articlesDe(lignes.filter(l => l.statut === 'existe' && l.depart)), depots, ailleurs: compte('depot'), depotSansStock: type === 'catalogue' && !enStock && colonnes.includes('depot'),
      // Un stock de départ EST un mouvement de stock : l'écran le passe par le garde-fou de l'offre,
      // comme la fiche d'un article (7.33.0).
      stock: lignes.some(l => l.depart || (['nouveau', 'remplace'].includes(l.statut) && l.objet && l.objet.tracked))
    };
  }

  // Appliquer un plan : les nouvelles fiches entrent, les existantes se COMPLÈTENT (jamais un champ
  // rempli ne change), les exemples repris deviennent tiens, et — si on l'a demandé — les exemples
  // restés sans usage partent (et le disent à l'autre poste d'un dossier partagé, `trackDeletion`).
  function appliquerImport(data, plan, company, opts) {
    const o = opts || {};
    const out = { crees: [], completes: 0, remplaces: 0, retires: 0, depots: [], departs: [] };
    const clients = plan.type === 'clients';
    const fournisseurs = plan.type === 'fournisseurs';
    const salaries = plan.type === 'salaries';
    if (fournisseurs && !Array.isArray(data.suppliers)) data.suppliers = [];
    if (salaries && !Array.isArray(data.employees)) data.employees = [];
    const liste = clients ? data.clients : fournisseurs ? data.suppliers : salaries ? data.employees : data.catalog;
    const jour = o.jour || today(), parId = new Map(liste.map(x => [x.id, x])), faits = new Map(), touches = new Set();
    // (1.390.514) Les dépôts d'abord : ceux qui manquent se créent, et le principal prend le nom qu'on lui donne.
    const lieux = new Map(), lieuDe = l => lieux.get(l.lieu) || l.lieu || DEPOT_PRINCIPAL;
    if (plan.depots) {
      if (plan.depots.principal) { out.principalAvant = String(data.depotPrincipalNom || ''); data.depotPrincipalNom = plan.depots.principal.nom; }
      plan.depots.creer.forEach(x => { const depot = { id: uid(), nom: x.nom }; data.depots = (data.depots || []).concat(depot); lieux.set('?' + x.cle, depot.id); out.depots.push(depot.id); });
    }
    // Un départ sur la fiche, ou un mouvement « Stock de départ » dans un dépôt de plus : le même coût, le même jour, et jamais une charge.
    const surLaFiche = (x, l, qty, cout) => { Object.assign(x, { tracked: true, initialQty: qty, initialCost: cout, initialDate: jour }); if (lieuDe(l) !== DEPOT_PRINCIPAL) x.depotInitial = lieuDe(l); else delete x.depotInitial; };
    const parMouvement = (x, l) => {
      const m = { id: uid(), createdAt: Date.now(), date: jour, itemId: x.id, qty: l.depart.qty, unitCost: l.depart.cout > 0 ? l.depart.cout : '', source: 'depart', reference: '', note: '', depotId: lieuDe(l) };
      x.tracked = true; data.stockAdjustments = (data.stockAdjustments || []).concat(m); out.departs.push(m.id);
    };
    plan.lignes.forEach(l => {
      if (l.statut === 'nouveau') {
        const x = clients ? clientVierge(l.objet) : fournisseurs ? fournisseurVierge(l.objet) : salaries ? salarieVierge(l.objet) : articleVierge(company, l.objet, jour);
        if (x.tracked && lieuDe(l) !== DEPOT_PRINCIPAL) x.depotInitial = lieuDe(l);
        liste.push(x); out.crees.push(x.id); faits.set(l, x);
      } else if (l.statut === 'depot') {
        const x = faits.get(l.avec);
        if (x && l.depart) parMouvement(x, l);
      } else if (l.statut === 'existe' && l.complete.length) {
        const x = parId.get(l.existant);
        if (!x) return;
        l.complete.forEach(k => { if (k !== 'initialQty') x[k] = l.objet[k]; });
        if (l.depart && l.depart.fiche) surLaFiche(x, l, l.depart.qty, l.depart.cout); else if (l.depart) parMouvement(x, l);
        if (!touches.has(x.id)) { touches.add(x.id); out.completes++; }
      } else if (l.statut === 'remplace') {
        const x = parId.get(l.existant);
        if (x) {
          ['label', 'unitPrice', 'vatRate'].forEach(k => { x[k] = l.objet[k]; });
          if (l.objet.prixEtiquette) x.prixEtiquette = l.objet.prixEtiquette; else delete x.prixEtiquette;
          ['code', 'description', 'unit', 'famille', 'location', 'minStock', 'stockCible', 'taille', 'couleur'].forEach(k => { if (l.objet[k]) x[k] = l.objet[k]; });
          if (l.objet.unitCost) x.unitCost = l.objet.unitCost;
          // Un exemple de l'assistant n'a jamais été suivi en stock (l'enregistrer lui retire son
          // repère d'exemple) : son stock de départ n'a pas d'histoire à réécrire.
          if (l.objet.tracked) surLaFiche(x, l, l.objet.initialQty, l.objet.initialCost);
          delete x.fromSetup;
          faits.set(l, x);
          out.remplaces++;
        }
      }
    });
    if (o.retirerExemples && plan.exemples && plan.exemples.length) {
      const ids = new Set(plan.exemples.map(e => e.id));
      data.catalog.filter(c => ids.has(c.id)).forEach(c => trackDeletion(data, 'catalog', c.id, c.label));
      const avant = data.catalog.length;
      data.catalog = data.catalog.filter(c => !ids.has(c.id));
      out.retires = avant - data.catalog.length;
    }
    return out;
  }

  // Déplacé dans compta.js (10.14.1) : le Cabinet lit les mêmes fichiers Excel (plan, balance,
  // écritures) et ne charge pas core.js. Réexporté à l'IDENTITÉ — une copie divergerait.
  const lireFichierTexte = Compta.lireFichierTexte;

  // ---------- pagination et tri des listes ----------
  // Découpage d'une liste en pages. `size` à 0 (ou moins) = tout afficher.
  // Renvoie des bornes déjà corrigées : une page hors limites est ramenée dans l'intervalle,
  // ce qui évite l'écran vide quand un filtre réduit la liste alors qu'on est en page 5.
  function pageInfo(total, page, size) {
    total = Math.max(0, Math.floor(Number(total) || 0));
    size = Math.floor(Number(size) || 0);
    if (size <= 0) return { page: 1, pages: 1, size: 0, start: 0, end: total, from: total ? 1 : 0, to: total, total };
    const pages = Math.max(1, Math.ceil(total / size));
    const p = Math.min(Math.max(1, Math.floor(Number(page) || 1)), pages);
    const start = (p - 1) * size;
    const end = Math.min(total, start + size);
    return { page: p, pages, size, start, end, from: total ? start + 1 : 0, to: end, total };
  }

  // Comparaison générique pour le tri d'une colonne : nombres en numérique, textes en français
  // (« Élan » avant « Zone »), les valeurs vides toujours en fin de tri croissant.
  function compareValues(x, y) {
    const xEmpty = x == null || x === '', yEmpty = y == null || y === '';
    if (xEmpty || yEmpty) return xEmpty && yEmpty ? 0 : (xEmpty ? 1 : -1);
    if (typeof x === 'number' && typeof y === 'number') return x - y;
    return TRI_FR.compare(String(x), String(y));
  }

  const api = {
    enLot, duLot,
    CLIENT_COMPTOIR, nomClientDe, facturesDeTickets, estFactureDeTicket, factureDuTicket, natureDuKit, timbreDeLaFacture, reglementsDeLaFacture, numeroPourLeClient, pieceParId, MODES_CAISSE, tenirLaCaisse, figerLArticle, fondsADire, fondDejaSorti, remiseAvecFidelite, recompensesPossibles, paiementDEchange, paiementsDuTicket, remisesDuTicket, tiroirALaVente, nomDuPaiement, enEspeces, estTicket, estRetourDeTicket, estCession, serieDe, titreDePiece, normCode, articleParCode, lireUnCode, quantiteImpossible, etiquetteDeBalance, prixUnitaireTtc, nombreDArticles, lireMultiple, remiseLaPlusForte, seCompte, comptesDeCaisse, compteDuMode, ligneDePanier, prixDuPanier, prixAuComptoir, htDeTtc, etiquetteDe, etiquetteProbable, montantDuRetour, totauxDuPanier, natureDeLArticle, natureProposee, motifEncaissement, MOTIF_SANS_BANQUE, stockAuComptoir, ticketDeCaisse, bilanCaisse, chiffresDuComptoir, chercherTickets, gestesDuTiroir, fondSansDouteMalTape, phraseDuFond, recompterDes, grosEcart, heureDuTicket, resteARendre, remboursementDeTicket, ticketHtml, recuDeCompteHtml, bilanCaisseHtml, zHtml,
    VAT_RATES, WITHHOLDING_RATES, PAYMENT_METHODS, PREFIX, TITLES, DEFAULT_DATA, DEFAULT_COMPANY, ACTIVITIES, STATUSES, STATUT_ENVOI, DISPLAY_STATUSES, STATUS_LABELS,
    REGIMES, regimeOf, regimeSuggere, tfpSuggere, assujettiTVA, mentionTVA, estLiberal, docLabel, ribAttendu,
    DOC_FILTRES, docFiltre,
    pageInfo, compareValues, LINE_UNITS, UNITES_MARCHANDISE, usedUnits, uniteDite, uniteAccordee, uniteAnglaise, usedWithholdingRates, parseDateInput, fmtDateInput, monthMatrix,
    uid, round3, money, fmtDate, fmtDateLangue, addDays, daysInMonth, today, jourDeLInstant, escapeHtml, nl2br, capitalAffiche, statusLabel,
    // (plateforme) 1.60.0 — le pointage.
    CODES_POINTAGE, CODES_REPOS, libellePointage, pointageEnregistre, pointageDuMois, poserPointage, poserHeuresSup, heuresSupDuJour: Compta.heuresSupDuJour, poserHeuresSupDuJour: Compta.poserHeuresSupDuJour, poserRetard: Compta.poserRetard, equipeDe: Compta.equipeDe, joursReposDe: Compta.joursReposDe, ferieDu: Compta.ferieDu, lireBadges: Compta.lireBadges, importerBadges: Compta.importerBadges, journeeBadges: Compta.journeeBadges, anomaliesPointage: Compta.anomaliesPointage, poserSortie: Compta.poserSortie, poserEntree: Compta.poserEntree, majorationsHs, heuresDuMoisDe: Compta.heuresDuMoisDe, ecartDeRappel: Compta.ecartDeRappel, lignesAuSalaire: Compta.lignesAuSalaire, salaireDuBulletin: Compta.salaireDuBulletin, heuresSupDuMois, retardsDuMois, heuresDeNuitDuMois, reprisePointage, pointageSurBulletin,
    plier, correspondRecherche, rangRecherche, classerRecherche, delaiJours, typoFr,
    CLOSURE_ACTIONS, closedUntil, isClosedDate, closedPeriodLabel, datesDesPieces, closableMonths, closedMonths, rienACloturer, closureChecks, closePeriod, reopenPeriod, closureLog,
    packPeriod, dossierDuPaquet, nomDansPaquet,
    // Les justificatifs (10.14.1, S-04)
    nomsJustificatifs, envoiDAchat, justificatifsDe, sansJustificatif, tvaSansPiece, referenceAchat, nomAchat,
    DEFAULT_ACCOUNTS, ACCOUNT_LABELS, ENTRY_JOURNALS, journalLabel, chartAccounts, DEFAULT_COMPTES_CHARGES, compteDeCharge, journalEntries,
    entriesBalance, entriesByAccount, entryCsvColumns, fecEntreprise, MOVE_ACCOUNTS, COMPTES_CONTREPARTIE, journalDeCompte, clotureValide,
    // Les questions du cabinet (9.10.0)
    QUESTION_ATTENDUS, questionsDeLaPiece, repondreQuestion, questionsEnRetard,
    numerosDuJournal, livreJournal, journalCentralisateur, centralisateurCsvColumns, centralisateurRows, inPeriod,
    odValide, odPiece, comptesProposes, lettrage, SECTIONS_ECRITURES,
    etatRapprochement, etatsFinanciers, pretSansDepart, reprendreUnPret, etatsCsvRows, etatsCsvColumns, employerChargesOf,
    PLAN_COMPTABLE, accountLabel, classeDe, compteDeGestion, auxiliairesActifs, codesAuxiliaires, numeroterAuxiliaires,
    debutExercice, soldesOuverture, balanceGenerale, grandLivre, grandLivreRows, balanceAuxiliaire,
    balanceCsvColumns, balanceAuxCsvColumns, grandLivreCsvColumns,
    salesCsvColumns, buyCsvColumns, payCsvColumns, supplierPayCsvColumns,
    estRemboursementAchat, avoirRembourse, aRattacherAchat, nextNumber, isLocked, isIssued, computeTotals, SANS_REMISE, remiseEnMontant, tauxDeRemise, remiseDe, totalVoulu, poserReglesDuJour, poserTimbreDuTicket, timbreDuTicket, creditsFor, invoiceBalance, apresAvoir, estRemboursement, estRejet, ttcNonTenu, ECART, LIMITE_ECART, estEcart, ecartASolder, ecartDefaisant, reglementEcart, porteurEcart, repartirEnsemble, paiementsTenus, rejetDuPaiement, recuAvantEcheance, effetAVenir, libelleImpaye, titreQuestion, gesteQuestion, dateDernierReglement, motifVerrou, delaisContradictoires, effectiveStatus,
    depositLines, depositLinesMontant, acompteDit, settlementLines, baseRestanteParTaux, acompteRestantTtc, pieceDefaite, salesJournal, vatSummary, paymentsJournal, toCsv, migrateData,
    PERIODS, MONTHS_FR, MONTHS_SHORT, monthLabel, deLibelle, deDevant: Compta.deDevant, deNom: Compta.deNom, queNom: Compta.queNom, addMonths, nextRecurrenceDate, dueRecurrences, periodesDues, contratTermine, catchUpRecurrence, fillTemplate, buildRecurringInvoice, echeancePour,
    estTitre, sousTotauxDeSections,
    numeroFiscalEtranger, resteParDevise, apprendreDevise, MENTION_VERIFIER, sansMention, apresMention, reminderLevel, tonRelance, bientotEchues, devisSansReponse, REMINDER_LABELS, daysBetween, factureEnRetard, overdueInvoices, retardsClients, facturesSeulesAEnvoyer, relancesAvant, RELANCE_ATTENTE, aRelancer, litigeDe, etatDesImpayes, relancesParClient, relanceGroupee, facturesAVenir, todoList, companyGaps, matriculeBienForme, matriculeLisible, adresseImprimee, paysEtranger, verifRib, ibanDe, bicBienForme, pieceALEtranger, documentHistory, DEFAULT_EMAIL_TEMPLATES, DEFAULT_EMAIL_TEMPLATES_EN, emailFor, numeroWhatsApp,
    CURRENCIES, DEVISES_NOMS, libelleDevise, nomDeDevise, nomsDeDevise, uneDevise, auPlusPres, noteDuCours, exempleFamilles, TYPES_NUMEROTES, etatNumerotation, poserNumerotation, premiereNumerotation, normCurrency, DEPOT_PRINCIPAL, depotsDe, nomDepot, stockParDepot, coutDeLArticle, transfertStock, estVehicule, bonDeSortie, annulationDuBon, bonDeTransfert, bonTransfertHtml, decimalsFor, listesPrixApplicables, prixArticlePour, prixDuClientPour, sansTauxAvantExport, arrondiDevise, prixDuCatalogue, prixCataloguePourQuantite, lirePaliers, paliersEnTexte, toBase, rateOf, missingRate, monthKeys, monthlySeries, topClients, quoteStats, avgPaymentDelay, clientSummary, I18N,
    EXTRA_TYPES, SALES_TYPES, CONVERSIONS, CONVERSION_LABELS, convertDoc, retenueDuClient, derivedDocs, chaineDePieces, DEFAULT_CLAUSES, CLAUSE_LABELS, clausesProposees, clausesDuContrat, clausesEnFrancais, MOTIFS_AVOIR, dansSaLangue,
    tvaEchueDuMois, BON_LIVRE, commandeRecue, bonSigneChange, termeDuContrat, suiviCommande, resteALivrerDit, livraisonDeCommande, repartirStock, bonDeLaPart, SORTES_ENVOI, contactsDuClient, destinatairesPour, texteContacts, LIVRABLES, adressesDuClient, copieDeLAdresse, livraisonLue, livraisonCourte, promessesDuStock, disponibilite, bonsDeFacture, factureDuBon, factureDeLaProforma, resteDuBon, resteAFacturerDit, bonsAFacturer, factureDeBons,
    STATUTS_COMMANDE_FOURNISSEUR, estDemandePrix, numeroSuivant, suiviCommandeFournisseur, montantResteCommandeFournisseur, resteARecevoirHT, lignesAchatDeCommande, aRattacherACetAchat, facturesPossibles, rattacherACetAchat, detacherDeSaCommande, commandesDeLAchat, ecartsAvecLaCommande, statutCommandeFournisseur, receptionDeCommande, receptionsAFacturer, lignesAchatDeReceptions, copieLigneAchat, ecartsAchatReceptions, demandesDuGroupe, comparerDemandes, commandesFournisseurEnRetard, montantCommandeFournisseur, encoursClient, depassementEncours, commandesOuvertes, commandesClientsEnRetard,
    PURCHASE_KINDS, PURCHASE_LIES, piecesLieesAchat, partImputee, acomptesLibres, LINE_DESTINATIONS, DEFAULT_EXPENSE_CATEGORIES, PURCHASE_STATUSES, expenseCategories, categorieDeCharge,
    vatReturn, vatChain, creditDuDepot, tvaDuDepot, aDeclarerDuMois, declarationsDuCabinet, limiteDeLaDeclaration, suiviDuCabinet, paiementTvaDe, POCHE, estPoche, avancesDuGerant, reportTvaDebut, DEFAULT_FISCAL_DEADLINES, fiscalDeadlines, nextDeadline, acompteReclame, upcomingFiscal, nomDeLaDeclaration, tvaEchue, versementDuMois, moisDeLAnnee, moisAOuvrir, leMois, declarationARecopier, numerosManquants, salairesDus, calendrierFiscal, dateLimiteSociale, dateLimiteDeclarationSociale, fiscalFilingId, cleDuDepot, fiscalDone, echeanceSociale, socialesDeposees, simpleResult,
    ACCOUNT_KINDS, MOVE_KINDS, interetsDeLEcheance, virementCotes, tauxDuReglement, montantRegle, ecartDuReglement, compteDepuisFiche, compteSansNom, poserCompteParDefaut, retirerCompte, compteAEcrire, compteTombe, porteursDesMouvements, especesALaBanque, compteAvantDepart, remiseEnBanqueDe, chequesARemettre, direLesCheques, remisesDeBanque, banqueDuDernierCheque, feuillesDeRemise, bordereauDeRemiseHtml, piecesAVirer, ribPourVirement, retenueDUnReglement, lignesDOrdre, ordresDeVirement, referenceDOrdre, cashMovements, mouvementsSansNoms, accountBalance, cashPosition, cashForecast, semainesTreso, delaiClient, portefeuilleEffets, natureDuReleve, apparierReleve, sommesPourLigne, facturesDuReleve, noterPaiementsDuReleve, moyenDuReleve, dejaAuLivreDe, reconciliation,
    lineCost, coutPourLigne, figerCouts, documentMargin, MODES_PRIX, ARRONDIS_PRIX, calculPrix, marginBy, PROJECT_STATUSES, projectMargin, projectList, avancementAffaire, etatDesChantiers, suiviAffaire, quantitesSortiesPourAffaire, achatDansAffaire, affaireDeLigne, partageEntreAffaires, coutAchatPourAffaire, coutHoraire, coutDesHeures, heuresDeLAffaire, margeMoisParMois, affaireHtml, recurringProfitability, piecesDuContrat, contratSuivi,
    DEFAULT_FIXED_CATEGORIES, isFixedCategory, breakEven,
    DEFAULT_ASSET_CLASSES, assetClassLabel, assetClassYears, familleDuBien, compteDeFamille, dureeLue, anneesDuTaux, tauxParAn, motTropVite, days360, assetSchedule, assetYear,
    assetCumulated, assetNBV, disposalResult, assetsList, entreeDuBien, amortissementsAnterieurs, debutDansSkanFact, assetTotals, assetsToCreate, immosEnAttente, immosHorsTableau, ligneDeFiche, biensADiminuer, depreciationFor,
    cappedCumulated,
    moisDePaie, anneesDePaie, paieDuMois, paieATraiter, controlesDuMois, montantSocial, initialesDe, couleurDe, MOVE_SOURCES, SOURCES_SORTIE, qteMouvement, moveSourceLabel, trackedItems, itemOfLine, refDeLigne, nomDeLigne, articlesLus, poserArticleLu, peutSeSuivre, articlesHorsStock, mettreEnStock, ligneDeFrais, stockParLot, lotConseille, lotsAPerimer, lotsDeLaPiece, stockMovements, runningStock, stockOf, estKit, composantsDe, lignesDeStock, kitsPossibles, coutDuKit,
    stockList, stockTotals, etatDuStock, rattacherFrais, partDesFraisAuStock, ligneAuCout, destinationsDe, destinationDe, poserDestination, fraisACompter, coutsDeRevient, attendSonArrivee, arriveeDeLAchat, factureDeLArrivee, achatsEnRoute, achatsAttendus, arriveeANoter, receptionsSansFactureAu, stockJournal, inventoryDiff, stockAlerts, quantiteACommander, rythmeDeSortie, delaiFournisseur, commandeATemps, seMesure, etiquettesDeLArrivage, arrivagesDuStock, vontManquer, fournisseurDeLArticle, prixPayes, prixDAvant, ecartDePrix, prixAchatPropose, articleDUneLigneAchat, ventesDeLArticle, commandesEnCoursDeLArticle, stockDeLaPiece, stockImpact, promessesEntamees, effetsDesAjustements, sortieAuBon, costOfGoodsSold, inventaireComptable, coutAchat,
    ocrNumber, ocrToPurchase, brancherLecture, lignePourTaux, planImportAchats, appliquerImportAchats, planImportVentesAvant, appliquerImportVentesAvant, trierDossier, moisDuChemin, ventesAvantDuClient, ventesAvantOuvertes, encaisserVenteAvant, annulerEncaissementVenteAvant, ajouterVenteAvant, modifierVenteAvant, retirerVenteAvant, achatsEtAvant, etatAchatAvant, achatsAvantDuFournisseur, ajouterAchatAvant, modifierAchatAvant, retirerAchatAvant,
    CONTRACT_TYPES, contractLabel, REGIME_TAUX: Compta.REGIME_TAUX, regimeDuContrat: Compta.regimeDuContrat, normaliserRegimes: Compta.normaliserRegimes, libelleRegime: Compta.libelleRegime,
    DEFAULT_PAYROLL, payrollSettings, irppAnnual, computePayslip, saisiePaieValide, primesDuMois, saisieDeLaFiche, tauxAvant2026,
    baremesNonRelus: Compta.baremesNonRelus, phraseBaremes: Compta.phraseBaremes, phraseCss: Compta.phraseCss,
    phraseSolidarite: Compta.phraseSolidarite, tauxSolidarite: Compta.tauxSolidarite, solidariteQuiChange: Compta.solidariteQuiChange,
    activeEmployees, payslipView, payslipsOf, payslipDate, payrollCost, payrollSummary, missingPayslips, bulletinsImpossibles, formeJuridique, timbreSurDeclaration, identiteALEmission, identiteDeLaPiece,
    payslipHtml,
    // (plateforme) 1.61.0 — le journal de paie et les états de la paie.
    joursPayesDuBulletin, COLONNES_JOURNAL, journalDePaie, colonnesCsvJournal, journalDePaieHtml, etatRecapitulatifCnss, etatRecapitulatifCnssHtml, declarationMensuelleSalaires,
    QUARTERS, quarterMonths, quarterLabel, cnssDeclaration, fichierCnssEntreprise, lireMatriculeCnss: Compta.lireMatriculeCnss, identiteCnss: Compta.identiteCnss, motifIdentiteCnss: Compta.motifIdentiteCnss, cnssNonDeclaree, employerAnnual, COLONNES_SALAIRES_ANNEE, salairesAPayer, ordreDeVirementHtml, socialDue, recuSalaireEspecesHtml,
    LEAVE_KINDS, leaveKindLabel, leaveIsPaid, workingDays, leaveDaysInMonth, leavesOf, leaveBalance,
    advancesOf, advanceBalance, payslipInputFor, congeRetenu: Compta.congeRetenu, brutDuMois: Compta.brutDuMois, saisiesOf: Compta.saisiesOf, regulsDuMois: Compta.regulsDuMois,
    // (plateforme) 1.256.0
    brutPourNet: Compta.brutPourNet, anneesAnciennete: Compta.anneesAnciennete, trancheAnciennete: Compta.trancheAnciennete, variablesDuMois: Compta.variablesDuMois, indemniteLicenciement: Compta.indemniteLicenciement, HR_DOCS, hrDocLabel, hrDocumentHtml, staffRegister,
    // (plateforme) 1.72.0 — du moteur commun : la civilité, l'indemnité de congés non pris, les lignes du solde.
    CIVILITES, indemniteConges, lignesDuSolde,
    SERIAL_STATUSES, serialStatusLabel, WARRANTY_CHOICES, serializedItems, warrantyEnd, serialView,
    serialList, availableSerials, clientFleet, warrantiesEnding, serialGap, serialGaps, phraseEcartSeries, numerosReserves, numeroDeLaVente, serieVendue,
    propositionsDeGarantie, garantiesAProposer, parcDesGaranties, garantiesParClient, ligneDeMaintenance, etatDesGaranties,
    mergeData, phrasesDeFusion, garderLesObjets, changesParLaFusion, reprendreLaFusion, trackDeletion, MERGE_LISTS, LIST_LABELS, LIST_PLURIELS, compteListe, piecesLiees,
    purchaseTotals, avancesDImpot, fraisDApproche, CLES_DE_PARTAGE, cleDePartage, partageDesFrais, sansMesure, repartitionApproche, facturesDeLArrivage, rangerDansLArrivage, sortirDeLArrivage, purchaseBalance, retenueDesReglements, retenueAOperer, retenueChrono, regularisationsRetenueAchats, retenueSubie, retenueASubir, regularisationsRetenueVentes, retenuesDeLaPeriode, attestationsARecevoir, purchaseStatus, achatEnRetard, achatDoublon, facturesDuDevis, payablesList, detteFournisseurs, purchaseJournal, purchaseSummary, supplierSummary, withholdingsToIssue, attestationCorrigee, assietteRetenueAchat, attestationsRS, exonerationRS, derniereAttestationRS, tauxRetenueFournisseur, etatExonerationRS, exonerationsAFaire, noteExonerationRS, masqueDate, appliquerAttestationRS, mentionExonerationRS, supplierPayments,
    remiseEffective,
    periodBounds, issuedIn, premiereFacture, ventesDuMetier, cessionsSur, salesTotals, revenueByMonth, topItems, clientMovement, AGING_BUCKETS, agedReceivables, compteClients, releveClient, releveHtml, mailReleve, payerRanking, quoteFunnel, objectiveProgress, ventesParCanal, encaisseSur, achatsRepartis, motifsDeRefus,
    amountToWords, intToWords, intToWordsEn, documentHtml, fitToPage, paginate, mettreEnPage,
    MODULES, PAGES, moduleById, pageById, pageTitle, moduleCount, moduleCounts, modulesRevenus, moduleOn, moduleWhy, navPages, pageDuMetier, FAMILLES_DU_MENU, vuesDePage,
    sousModuleOn, sousModuleById, sousModules,
    MODULES_PAR_ACTIVITE, modulesSuggeres, wipeData, rendreLesEmprunts, estDemo, reussites, liste, defaultVat, seuilRetenue, sousSeuilRetenue, newLine, tauxPourRegime, tvaRecuperable, tvaNonDeductible, achatsHorsRegime, tauxAchatArticle, fournisseurEtranger, vendeurDUnePiece, tauxAchatPropose, articlesSansTva, sourcesSansTva, factureSansTvaSuspecte, ligneFactureeSansTva, regimePourPiece, modelesParDefaut, modeleMail,
    contrasteSurBlanc, lisibiliteMarque, ACCENTS_PROPOSES, marquePersonnalisee, imagesDeSignature, htmlDesPoses,
    estBeta,
    // L'import depuis un tableur, et le modèle vierge d'une fiche (10.14.0)
    clientVierge, articleVierge, fournisseurVierge, IMPORT_CHAMPS, dateImport, nombreImport, montantImport, jourImport, estTotalImport, cleNom, memeClient, champDeEntete, decouperTableau, separateurTableau, comptageDepuisTableau, prixDepuisTableau, uniteImport,
    platTitre, lireTitre, devisesDans, EST_TOTAL, DE_REGISTRE, titresDeRegistre,
    planImport, appliquerImport, nomsDistincts, nomDecline, commandeDuTableau, objetDeLaCommande, monnaieTue, deQuelCode, lireFichierTexte,
    // (plateforme) Dessiner un code QR : `qrImage(texte)` rend un <svg>. Vide ici ; la page le branche (brique 83).
    qrImage: null,
    ...offertsParUnModule
  };
  // Les calculs qui LISENT beaucoup ouvrent leur propre lot : appelés d'un test, de la palette ou du
  // processus principal, ils profitent des index sans que l'appelant y pense. Aucun ne modifie les
  // données — un calcul qui écrit n'a rien à faire ici, il lirait ses propres index périmés.
  ['overdueInvoices', 'retardsClients', 'etatDesImpayes', 'todoList', 'journalEntries', 'livreJournal', 'journalCentralisateur', 'agedReceivables', 'compteClients',
    'cashForecast', 'cashMovements', 'payablesList', 'detteFournisseurs', 'stockList', 'stockTotals', 'stockJournal', 'stockAlerts',
    'inventoryDiff', 'costOfGoodsSold', 'salesTotals', 'revenueByMonth', 'topItems', 'clientMovement', 'payerRanking',
    'quoteFunnel', 'releveClient', 'closureChecks', 'simpleResult', 'breakEven',
    'marginBy', 'projectList', 'projectMargin', 'suiviAffaire', 'margeMoisParMois', 'affaireHtml', 'clientSummary', 'supplierSummary', 'balanceGenerale', 'grandLivre', 'etatsFinanciers', 'lettrage', 'reussites',
    'moisDeLAnnee', 'leMois', 'declarationARecopier']
    .forEach(n => { const f = api[n]; if (typeof f === 'function') api[n] = function () { return enLot(() => f.apply(this, arguments)); }; });
  return api;
});
