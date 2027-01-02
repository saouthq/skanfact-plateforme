  // ---------- Réglages (maquette validée par Skander le 14/12/2026) ----------
  //
  // La maquette : docs/maquettes/reglages/reglages.html. Ce qui n'allait pas, mesuré par l'essai en production du
  // 14/12/2026 (Yasmine) et l'inventaire du code : pas d'accueil (on arrivait sur un onglet, sous huit onglets et cinq
  // rangées de pastilles), cinq portes sous cinq noms (« Paramètres », « Réglages de l'entreprise », « Ton compte »,
  // « Mon équipe », « Ton abonnement »), et l'image de marque réglée dans une fenêtre à part.
  //
  // Une porte, un nom : « Réglages ». Une page d'accueil en cartes (chacune dit l'état), cinq groupes, seize pages, et la
  // recherche en tête. Le formulaire reste UN (#pf) : passer d'une page à l'autre ne perd rien de ce qui est tapé, et
  // « Enregistrer » enregistre tout. Chaque panneau garde son identifiant (p-identite, p-banque…) : c'est par lui que les
  // liens d'ailleurs (« Compléter ma fiche », la palette, les visites) mènent au bon endroit.
  //
  // Ce que cette page ne fait pas : changer une règle de calcul, un format de données, un prix. Les seuls champs neufs de
  // la fiche (modeleFacture, policeFacture, logoPosition, logoPorteNom, masquerColonneRemise) habillent l'imprimé ;
  // absents, la facture est celle d'avant (le modèle « Moderne »).

  const RG_IC = {
    coche: 'M20 6 9 17l-5-5',
    building: 'M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M3 21h18M8 7h4M8 11h4M8 15h4',
    palette: 'M12 3a9 9 0 1 0 0 18c.9 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.3-4-7.8-9-7.8zM7.5 11.5h.01M10.5 7.5h.01M15 8h.01',
    regles: 'M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17M11 6h10M11 12h10M11 18h10',
    envoi: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
    caisse: 'M5 3v18l2-1.5L9 21l2-1.5 2 1.5 2-1.5 2 1.5 2-1.5V3l-2 1.5L15 3l-2 1.5L11 3 9 4.5 7 3zM9 8h6M9 12h6M9 16h3',
    mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
    carte: 'M2 6h20v12H2zM2 10h20M6 15h4',
    mallette: 'M3 8h18v12H3zM8 8V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v3M3 13h18',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3',
    etoile: 'M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z',
    base: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
    cadenas: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
    grille: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    ecran: 'M3 4h18v12H3zM8 20h8M12 16v4',
    bouee: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.9 4.9l4.3 4.3M14.8 14.8l4.3 4.3M14.8 9.2l4.3-4.3M4.9 19.1l4.3-4.3',
    loupe: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
    chd: 'M9 6l6 6-6 6', chg: 'M15 6l-6 6 6 6', chb: 'M6 9l6 6 6-6',
    alerte: 'M12 3 2 20h20zM12 10v4M12 17h.01', refus: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM5 5l14 14',
    depot: 'M12 16V4M7 9l5-5 5 5M4 20h16', plus: 'M12 5v14M5 12h14', oeil: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    agrandir: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7', fleche: 'M5 12h14M13 6l6 6-6 6', stat: 'M4 20V11M10 20V4M16 20v-6M3 20h18',
    facture: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4', sac: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2',
    boite: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10', livre: 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z'
  };
  const rgIc = (n, t, w) => `<svg class="ic" width="${t || 18}" height="${t || 18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${RG_IC[n] || ''}"/></svg>`;

  // Les cinq groupes et les seize pages, dans les mots d'un commerçant (la maquette, « L'organisation »). Une page
  // qui n'a rien à montrer (la caisse ou la facture électronique pas encore ouvertes, l'équipe pour qui ne la gère
  // pas) n'existe pas : ni carte, ni ligne du menu des réglages, ni résultat de recherche.
  const REG_GROUPES = [
    { id: 'commerce', titre: 'Ton commerce', c: 'g1', pages: ['entreprise', 'modele', 'regles', 'efacture', 'caisse'] },
    { id: 'clients', titre: 'Tes clients et ton comptable', c: 'g2', pages: ['emails', 'paiement', 'comptable'] },
    { id: 'equipe', titre: 'Toi et ton équipe', c: 'g3', pages: ['compte', 'equipe', 'abonnement'] },
    { id: 'donnees', titre: 'Tes données', c: 'g4', pages: ['sauvegardes', 'confidentialite'] },
    { id: 'app', titre: 'Ton SkanFact', c: 'g5', pages: ['modules', 'affichage', 'aide'] }
  ];
  const REG_PAGES = {
    entreprise: { ic: 'building', d: 'Ce qui s\'imprime en haut de chaque pièce : ton nom, ton matricule, ta TVA, ton RIB.' },
    modele: { ic: 'palette', d: 'Ton logo, ta couleur et ta mise en page, réglés en regardant ta prochaine facture.' },
    regles: { ic: 'regles', d: 'Timbre, délais, retenue à la source et numéros : ce que SkanFact applique à chaque pièce.' },
    efacture: { ic: 'envoi', d: 'El Fatoora : tes factures signées avec DigiGo, puis envoyées à la TTN par SkanFact.' },
    caisse: { ic: 'caisse', d: 'Tes tickets de caisse et l\'imprimante du comptoir.' },
    emails: { ic: 'mail', d: 'Les messages qui accompagnent tes devis, factures et relances.' },
    paiement: { ic: 'carte', d: 'Tes clients règlent ta facture par carte, depuis le lien qu\'ils reçoivent.' },
    comptable: { ic: 'mallette', d: 'Ton cabinet comptable dans tes données, ou tes écritures envoyées par e-mail.' },
    compte: { ic: 'user', d: 'Ce qui est à toi seul : ton nom, ton adresse, ton mot de passe, tes appareils.' },
    equipe: { ic: 'users', d: 'Qui travaille dans ton entreprise, et ce que chacun peut faire.' },
    abonnement: { ic: 'etoile', d: 'Ton offre, ce qu\'elle comprend, et ce qui se passe à l\'échéance.' },
    sauvegardes: { ic: 'base', d: 'La copie de chaque nuit, le retour en arrière, et toutes tes données à emporter.' },
    confidentialite: { ic: 'cadenas', d: 'Ce qui sort de chez toi, vers qui, et comment le couper.' },
    modules: { ic: 'grille', d: 'Ce qui apparaît dans ton menu. Masquer ne supprime rien.' },
    affichage: { ic: 'ecran', d: 'Le thème et la taille du texte, sur cet appareil.' },
    aide: { ic: 'bouee', d: 'Signaler un problème, proposer une idée, découvrir sans risque.' }
  };
  const regGroupeDe = id => REG_GROUPES.find(g => g.pages.includes(id)) || REG_GROUPES[0];
  const regTitre = id => (SETTINGS_TABS.find(t => t[0] === id) || [id, id])[1];
  const regPages = () => REG_GROUPES.flatMap(g => g.pages).filter(pageReglageVisible);
  // Les noms d'avant (les huit onglets, et les liens écrits avec eux) mènent à la page qui a repris leur contenu.
  const REG_ALIAS = { societe: 'entreprise', documents: 'regles', envois: 'emails', donnees: 'sauvegardes', app: 'affichage', marque: 'modele', parametres: 'accueil' };
  const regPageDe = id => { const p = REG_ALIAS[id] || id; return p === 'accueil' || pageReglageVisible(p) ? p : 'accueil'; };

  // Les accents proposés (les mêmes que la fenêtre d'avant, `C.ACCENTS_PROPOSES`) et le nom de la couleur choisie.
  const regAccentNom = hex => { const a = (C.ACCENTS_PROPOSES || []).find(x => String(x.hex).toLowerCase() === String(hex || '').toLowerCase()); return a ? a.nom.toLowerCase() : 'couleur à toi'; };
  const REG_MODELES = [['classique', 'Classique'], ['moderne', 'Moderne'], ['sobre', 'Sobre']];
  const REG_POLICES = [['nette', 'Nette', 'Moderne, très lisible', '-apple-system, "Segoe UI", Helvetica, Arial, sans-serif'], ['elegante', 'Élégante', 'Avec empattements', 'Georgia, "Times New Roman", serif'], ['bureau', 'Bureau', 'Classique, partout', 'Arial, Helvetica, sans-serif']];
  const REG_TEXTES = [['#1b2430', 'Encre'], ['#111111', 'Noir'], ['#1e293b', 'Bleu nuit']];

  // Ce qui reste à faire pour que « tout soit réglé » : calculé sur la fiche, chaque geste disparaît de lui-même quand
  // il est fait. Le compte est celui de la liste, par la même fonction (un compteur et sa liste disent le même chiffre).
  function regGestes(c) {
    const vide = v => !String(v || '').trim();
    return [
      { fait: !vide(c.name), texte: 'Écris la raison sociale de ton entreprise.', page: 'entreprise', vers: 'p-identite:name', bouton: 'Écrire' },
      { fait: !vide(c.matricule) && C.matriculeBienForme(c.matricule), texte: 'Indique ton matricule fiscal : il est obligatoire sur une facture.', page: 'entreprise', vers: 'p-identite:matricule', bouton: 'Indiquer' },
      { fait: !vide(c.address), texte: 'Ajoute l\'adresse de ton siège.', page: 'entreprise', vers: 'p-identite:address', bouton: 'Ajouter' },
      { fait: !vide(c.phone) || !vide(c.email), texte: 'Dis où ton client te joint : un téléphone ou un e-mail.', page: 'entreprise', vers: 'p-identite:phone', bouton: 'Ajouter' },
      ...(C.ribAttendu && C.ribAttendu(c) ? [{ fait: !vide(c.rib), texte: 'Ajoute ton RIB : ton client le copie pour te payer.', page: 'entreprise', vers: 'p-banque:rib', bouton: 'Ajouter' }] : []),
      { fait: !vide(c.logo), texte: 'Ajoute ton logo : il se pose sur chaque facture.', page: 'modele', vers: 'p-marque', bouton: 'Ajouter' },
      { fait: !vide(c.stampImage) || !vide(c.signatureImage), texte: 'Pose ton cachet, ta signature ou les deux dans la case du bas.', page: 'modele', vers: 'p-cachet', bouton: 'Poser' },
      { fait: cabinetRelie() || !vide(c.accountantEmail), texte: 'Relie ton comptable, ou donne son e-mail.', page: 'comptable', vers: 'p-cabinet', bouton: 'Relier' }
    ];
  }

  // L'état de chaque page, en une ligne, pour sa carte de l'accueil. Rien d'inventé : ce que la fiche dit, ou ce que
  // la page fait quand l'état vit sur le serveur.
  function regEtat(id, c) {
    const cur = C.normCurrency(c.currency);
    const manque = C.companyGaps(c);
    switch (id) {
      case 'entreprise': return manque.length ? { t: `Il manque ${manque.length > 1 ? pl(manque.length, 'information') : manque[0]}`, att: true } : { t: [c.name, c.matricule ? 'MF ' + c.matricule : ''].filter(Boolean).join(' · ') };
      case 'modele': return { t: `${(REG_MODELES.find(m => m[0] === (c.modeleFacture || 'moderne')) || REG_MODELES[1])[1]} · ${regAccentNom(c.accentColor || C.DEFAULT_COMPANY.accentColor)} · ${c.logo ? 'logo ajouté' : 'sans logo'}`, att: !c.logo };
      case 'regles': return { t: `Timbre ${C.money(Number(c.stampFee) || 0, cur)} · paiement à ${pl(C.delaiJours(c.paymentTermsDays, 30), 'jour')} · prochaine ${C.etatNumerotation(data, 'facture', C.today().slice(0, 4)).prochaine.replace(/-/g, '-\u2060')}` }; // un numéro ne se coupe pas en deux lignes
      case 'efacture': return c.efacture ? { t: 'Soumise : signature DigiGo, puis envoi à la TTN' } : { t: 'Pas soumise pour l\'instant' };
      case 'caisse': return { t: `Ticket ${Number(c.caisseLargeur) === 58 ? 58 : 80} mm${c.caisseTimbre ? ' · timbre sur le ticket' : ''}` };
      case 'emails': return { t: '9 modèles de messages · en français et en anglais' };
      case 'paiement': return { t: 'Konnect : ton client paie depuis le lien de sa facture' };
      case 'comptable': return cabinetRelie() ? { t: 'Ton cabinet travaille dans ton dossier' } : c.accountantEmail ? { t: `Écritures envoyées à ${c.accountantEmail}` } : { t: 'Pas encore de comptable relié', att: true };
      case 'compte': return { t: nomDuCompte || 'Ton nom, ton mot de passe, tes appareils' };
      case 'equipe': return { t: 'Inviter quelqu\'un, les rôles de chacun' };
      case 'abonnement': return { t: licence.label || 'Ton offre et son échéance' };
      case 'sauvegardes': return { t: 'La copie de chaque nuit, et toutes tes données' };
      case 'confidentialite': return { t: 'Le support, la lecture par l\'IA, les services reliés' };
      case 'modules': { const PA = window.__pastilles || { moduleAVenir: () => false }; const ms = C.MODULES.filter(m => !PA.moduleAVenir(m)); return { t: `${ms.filter(m => C.moduleOn(data, m.id)).length} modules affichés sur ${ms.length}` }; }
      case 'affichage': { const t = themePerso() || c.theme || 'auto'; return { t: `${({ light: 'Clair', dark: 'Sombre' })[t] || 'Comme l\'appareil'} · ${{ grand: 'texte grand', compact: 'compact' }[regTaille()] || 'confortable'}` }; }
      default: return { t: 'Signaler, proposer, découvrir' };
    }
  }
  const regTaille = () => { const l = document.documentElement.classList; return l.contains('grand') ? 'grand' : l.contains('compact') && l.contains('echelle') ? 'compact' : 'confortable'; };

  // Les gestes que la recherche connaît en plus des titres et des libellés (la maquette, « IDX ») : ce qu'on tape quand on
  // VEUT faire quelque chose. Chacun mène au panneau qui le fait ; « objectif » mène hors des réglages, aux Statistiques.
  const REG_GESTES_CHERCHES = [
    ['Changer mon e-mail', 'p-compte', 'changer mon email e-mail adresse courriel connexion'],
    ['Changer mon mot de passe', 'p-compte', 'mot passe changer securite'],
    ['Code de connexion', 'p-compte', 'code connexion double authentification securite'],
    ['Supprimer mon compte', 'p-compte', 'supprimer mon compte effacer fermer'],
    ['Céder la propriété, quitter l\'entreprise', 'p-compte', 'ceder propriete quitter'],
    ['Inviter quelqu\'un dans l\'équipe', 'p-equipe', 'inviter equipe collaborateur vendeur caissier personne role'],
    ['Mode sombre', 'p-apparence', 'mode sombre theme clair nuit dark'],
    ['Taille du texte', 'p-densite', 'compact confortable grand agrandir gros lunettes lire taille texte densite'],
    ['Revenir en arrière', 'p-mes-sauvegardes', 'revenir arriere restaurer annuler erreur efface'],
    ['Revenir sur un import', 'p-revenir-import', 'revenir import importer annuler defaire supprimer retirer effacer catalogue articles clients facture erreur'],
    ['Télécharger toutes mes données', 'p-export', 'telecharger donnees export tout partir'],
    ['Signaler un problème', 'p-depannage', 'signaler probleme bug support aide'],
    ['Raccourcis clavier', 'p-depannage', 'raccourcis clavier touches'],
    ['Installer SkanFact', 'p-depannage', 'installer application icone ecran accueil telephone tablette ordinateur raccourci'],
    ['Langue des documents', 'p-textes', 'langue anglais english francais etrangers'],
    ['Objectifs de chiffre d\'affaires', '#stats', 'objectif chiffre affaires client endormi statistiques']
  ];

  // Un champ à la charte : son libellé, sa bulle, un suffixe (« DT », « jours ») posé DANS la case.
  const rgSuff = (input, suffixe) => suffixe ? `<div class="suff">${input}<span>${suffixe}</span></div>` : input;
  // Un interrupteur qui reste une case à cocher (le formulaire la lit comme avant) : le rôle « switch » le dit au lecteur
  // d'écran, la forme vient de la feuille.
  const rgOpt = (o) => `<div class="opt"${o.id ? ` id="${o.id}"` : ''}><div><div class="ot">${o.t}${o.i ? ' ' + o.i : ''}${o.av ? ' <span class="averif">À VÉRIFIER\u2060</span>' : ''}</div>${o.d ? `<div class="od">${o.d}</div>` : ''}</div>
    <input type="checkbox" class="sw" role="switch"${o.name ? ` name="${o.name}"` : ''}${o.data || ''} aria-label="${h(o.aria || o.t.replace(/<[^>]+>/g, ''))}"${o.on ? ' checked' : ''}${o.dis ? ' disabled' : ''}></div>`;
  // Des tuiles (un choix parmi quelques-uns) : de vrais boutons radio, que le formulaire lit comme avant.
  const rgTuiles = (name, choix, val, o) => `<div class="tuiles${(o && o.cl) ? ' ' + o.cl : ''}" role="radiogroup" data-rg-radios="${name}"${(o && o.min) ? ` style="grid-template-columns:repeat(auto-fit,minmax(min(${o.min}px,100%),1fr))"` : ''}>${choix.map(x => `<label class="tuile"><input type="radio" class="rg-radio" name="${name}" value="${h(x.v)}"${String(x.v) === String(val) ? ' checked' : ''}${(o && o.dis) ? ' disabled' : ''}>${x.ill ? `<div class="ill ${x.illc || ''}">${x.ill}</div>` : ''}<b>${x.t}</b>${x.s ? `<small>${x.s}</small>` : ''}</label>`).join('')}</div>`;
  const rgPuces = (name, choix, val, dis) => `<div class="puces" role="radiogroup" data-rg-radios="${name}">${choix.map(([v, t]) => `<label class="puce"><input type="radio" class="rg-radio" name="${name}" value="${h(v)}"${String(v) === String(val) ? ' checked' : ''}${dis ? ' disabled' : ''}>${t}</label>`).join('')}</div>`;
  const rgRepli = (id, t, s, corps, ouvert) => `<details class="repli" id="${id}"${ouvert ? ' open' : ''}><summary><span><b>${t}</b><small>${s}</small></span><span class="ch">${rgIc('chb', 20)}</span></summary><div class="corps">${corps}</div></details>`;
  const rgLig = (l, v, b, id) => `<div class="lig"${id ? ` id="${id}"` : ''}><div class="ll">${l}</div><div class="lv">${v}</div><div class="la">${b || ''}</div></div>`;
  // Une carte : un panneau d'avant (son identifiant, ses mots de recherche, son titre) avec la phrase de la maquette.
  const rgCarte = (id, extra, cd, droite) => {
    const p = SETTINGS_PANNEAUX[id] || { titre: id, mots: '' };
    return `<div class="panel" id="${id}" data-mots="${h(p.mots)}"><div class="carte-tete"><div><h2>${h(p.titre)}${extra ? ' ' + extra : ''}</h2>${cd ? `<p class="cd">${cd}</p>` : ''}</div>${droite || ''}</div>`;
  };
  const RG_AVERIF = '<span class="averif">À VÉRIFIER\u2060</span>';
  const FEUILLE_REGLAGES = '../plateforme/reglages.css';

  // L'aperçu d'une pièce pour le modèle : la prochaine facture (ou le prochain devis), avec ses vrais numéros, tes
  // articles et ton premier client — comme la fenêtre « Ta facture à ton image » d'avant. Rien n'est enregistré.
  // (1.390.455, remarque de Skander) Sa première ligne porte 10 % de remise : sans remise, ni la colonne ni la phrase qui la
  // remplace ne s'impriment, et l'interrupteur « Remise » ne changeait rien à l'aperçu.
  const REMISE_APERCU = 10;
  function regPieceApercu(co, type) {
    const ex = factureDApercu(co);
    ex.doc.lines[0].discount = REMISE_APERCU;
    if (type === 'devis') {
      const d = newDocument('devis');
      d.lines = ex.doc.lines; d.clientId = ex.doc.clientId; d.status = 'envoyé'; d.lang = ex.doc.lang; d.currency = ex.doc.currency;
      d.number = C.etatNumerotation(data, 'devis', C.today().slice(0, 4)).prochaine;
      return { doc: d, client: ex.client };
    }
    return ex;
  }

  // ---------- les pages ----------
  // Chaque page rend deux morceaux : ce qui vit DANS le formulaire (des champs qu'« Enregistrer » range), et ce qui vit
  // hors de lui (des panneaux d'action, dont les boutons soumettraient le formulaire). Les deux portent `data-pane`.
  function regPageEntreprise(c) {
    const manques = C.companyGaps(c);
    const morale = c.formeJuridique === 'morale';
    const paie = C.moduleOn(data, 'paie') || !!(c.cnss || c.cnssCode);
    return `${rgCarte('p-identite', '', 'Ce qui s\'imprime en haut de chaque devis et facture. Le matricule fiscal est obligatoire sur une facture.')}
        <div id="set-manque-zone">${regBandeauManques(manques)}</div>
        <div class="grid-2">
          <label class="field span-2">${lbl('Raison sociale', 'co.name')}<input type="text" name="name" value="${h(c.name || '')}"></label>
          <div class="champ span-2" id="z-forme"><div class="etiq">Forme juridique ${info('co.forme')}</div>
            ${rgTuiles('formeJuridique', [{ v: 'physique', t: 'En nom propre', s: 'Personne physique, patente' }, { v: 'morale', t: 'Société', s: 'SARL, SUARL, SA…' }], c.formeJuridique || '')}</div>
          ${field(lblVerif('Matricule fiscal', 'co.matricule'), 'matricule', c.matricule, 'text', 'placeholder="1234567X/A/M/000" data-verif="matricule" class="chiffres"')}
          ${field(lbl('Téléphone', 'co.phone'), 'phone', c.phone, 'text', 'inputmode="tel"')}
          <label class="field span-2">${lbl('Adresse', 'co.address')}<textarea name="address" rows="2">${h(c.address)}</textarea></label>
          <label class="field span-2">${lblVerif('E-mail de l\'entreprise', 'co.email')}<input type="email" name="email" value="${h(c.email || '')}" data-verif="email"></label>
        </div>
        ${rgRepli('rg-plus', morale ? 'Parce que ton entreprise est une société' : 'Plus d\'informations', 'Registre de commerce, capital, gérant, site web' + (morale ? '' : ' : facultatif en nom propre'), `<div class="grid-2">
          ${field(lbl('Registre de commerce (RC)', 'co.rc'), 'rc', c.rc || '', 'text', 'placeholder="facultatif, ex. B123456789" class="chiffres"')}
          ${field(lbl('Capital social', 'co.capital'), 'capital', c.capital || '', 'text', 'placeholder="facultatif, ex. 1 000 DT"')}
          ${field(lbl('Gérant (qui signe)', 'co.managerName'), 'managerName', c.managerName || '', 'text', 'placeholder="Prénom et nom"')}
          ${field(lbl('Site web', 'co.website'), 'website', c.website || '', 'text', 'placeholder="www.…"')}</div>`, morale)}
      </div>
      ${/* La CNSS de l'employeur ne parle qu'à qui paie des salariés : la carte se montre avec le module (ou ce qui est rempli). */''}
      ${rgCarte('p-cnss', '', 'Imprimé sur les bulletins de paie.', paie ? '<span class="pas sar">Salariés et paie</span>' : '').replace('class="panel"', `class="panel"${paie ? '' : ' hidden'}`)}
        <div class="grid-2">
          ${field(lbl('Matricule CNSS employeur', 'pay.cnssEmployerId'), 'cnss', c.cnss || '', 'text', 'placeholder="s\'il y a des salariés" class="chiffres"')}
          ${field(lbl('Code d\'exploitation CNSS', 'pay.cnssCode'), 'cnssCode', c.cnssCode || '', 'text', 'placeholder="0000" inputmode="numeric" class="chiffres"')}
        </div></div>
      ${rgCarte('p-regime', `${info('co.taxRegime')} ${RG_AVERIF}`, 'C\'est ton régime fiscal, pas ton métier, qui décide si tes factures portent la TVA.')}
        ${rgTuiles('taxRegime', C.REGIMES.map(r => ({ v: r.id, t: ({ reel: 'Réel', forfaitaire: 'Forfaitaire', exonere: 'Exonéré' })[r.id] || r.court, s: ({ reel: 'Je facture la TVA et je la déclare', forfaitaire: 'Pas de TVA ; une mention sur la facture', exonere: 'Mon activité est exonérée' })[r.id] || '' })), C.regimeOf(c).id)}
        <div class="champ mt" id="z-tva"><div class="etiq">TVA des nouvelles lignes ${info('doc.defaultVat')} ${RG_AVERIF}</div>
          ${rgPuces('defaultVatRate', C.VAT_RATES.map(v => [v, `${v} %`]), C.defaultVat(c), !C.assujettiTVA(c))}</div>
        <div id="regime-note">${noteRegime(c)}</div>
        <div id="regime-achats"></div>
        <div id="regime-catalogue"></div>
        <div id="regime-sources"></div>
        <p class="aide-l">Changer de régime ne réécrit <b>aucune</b> pièce déjà émise : une facture qui porte de la TVA la garde pour toujours. Un achat déjà saisi non plus.</p>
        ${rgRepli('rg-tva-av', 'Réglages avancés', 'FODEC, attestation d\'exonération de retenue : pour les fabricants et ceux qui en ont une', `
          ${rgOpt({ t: 'Je fabrique ce que je vends', d: 'Mes factures portent la FODEC.', name: 'fodec', on: c.fodec === true, i: info('co.fodec'), av: true })}
          <div class="grid-2 mt">${champsAttestationRS(c, 'entreprise')}</div>`, c.fodec === true || !!(c.exonerationsRS && c.exonerationsRS.length))}
      </div>
      ${rgCarte('p-banque', '', 'Imprimé dans le bloc « Règlement » de chaque facture. C\'est ce que ton client copie pour te payer : relis-le deux fois.')}
        <div class="grid-2">
          ${field(lbl('Banque', 'pay.bank'), 'bank', c.bank)}
          ${ribField('RIB', c.rib)}
          ${field(lblVerif('Code SWIFT (BIC)', 'pay.bic'), 'bic', c.bic || '', 'text', 'placeholder="pour tes clients étrangers, facultatif" data-verif="bic" autocomplete="off" spellcheck="false" class="chiffres"')}
          <div class="champ"><div class="etiq">IBAN ${info('pay.ibanSociete')}</div><div class="rg-iban"><span class="chiffres" id="rg-iban"></span><button type="button" class="btn btn-sm" id="rg-iban-copier">Copier</button></div></div>
        </div>
        <p class="aide-l">Un client tunisien reçoit ton RIB ; un client à l'étranger, ton IBAN et ton code SWIFT.</p>
        <p class="aide-l">Les conditions de paiement s'impriment près du RIB : elles se règlent en les voyant, dans <button type="button" class="lien" data-vers-champ="p-textes:paymentTerms">Modèle de facture › Textes</button>.</p></div>`;
  }
  // `frappe` : pendant la frappe, le bandeau garde sa place même quand plus rien ne manque ; sans elle, la page remontait
  // sous le champ qu'on remplit. Il s'en va à l'enregistrement.
  const regBandeauManques = (m, frappe) => !m.length && frappe ? '<div class="set-manque plein mb"><b>Il ne manque plus rien.</b><div class="small mt">Enregistre pour que ces informations s\'impriment sur tes documents.</div></div>' : m.length ? `<div class="set-manque mb"><b>Il manque ${pl(m.length, 'information')} :</b> ${h(m.join(', '))}.
            <div class="small mt">Ces informations s'impriment sur chaque document. Tant qu'elles manquent, SkanFact prévient avant chaque émission.</div></div>` : '';

  // Les images de la facture : une seule façon de les montrer, de les choisir et de les retirer.
  const RG_IMAGES = {
    logo: { id: 'rg-logo', alt: 'Ton logo', oui: 'Ton logo est posé', non: 'Pas encore de logo' },
    stampImage: { id: 'rg-cachet', alt: 'Ton cachet', oui: 'Ton cachet est posé', non: 'Pas encore de cachet' },
    signatureImage: { id: 'rg-signature', alt: 'Ta signature', oui: 'Ta signature est posée', non: 'Pas encore de signature' }
  };
  const rgDepot = (c, k, dit) => {
    const o = RG_IMAGES[k], src = c[k];
    return `<input type="hidden" name="${k}" value="${h(src || '')}">
          <div class="depot"><div class="vign" id="${o.id}-vue">${src ? `<img src="${h(src)}" alt="${o.alt}">` : rgIc('depot', 24)}</div><div><b id="${o.id}-dit">${src ? o.oui : o.non}</b><div class="small muted">${dit}</div>
            <div class="rg-act"><button type="button" class="btn btn-sm" id="${o.id}">${rgIc('depot', 16)}<span>${src ? 'Changer' : 'Choisir une image'}</span></button><button type="button" class="btn btn-sm btn-ghost" id="${o.id}-rm"${src ? '' : ' hidden'}>Retirer</button></div></div></div>`;
  };

  // (1.390.455, Skander) Les deux ensemble : comment ils se posent, dessiné avec ses propres images.
  const rgPoses = c => {
    const deux = ['stampImage', 'signatureImage'], img = deux.map(k => `<img data-rg-ill="${k}"${c[k] ? ` src="${h(c[k])}"` : ''} alt="">`).join('');
    return `<div class="champ mt" id="rg-poses"${deux.every(k => c[k]) ? '' : ' hidden'}><div class="etiq">Les deux ensemble</div>
          ${rgTuiles('poseCachet', [{ v: 'dessus', t: 'Signature sur le cachet', s: 'Comme à la main', ill: img, illc: 'poses dessus' }, { v: 'cote', t: 'Côte à côte', s: 'Le cachet, puis la signature', ill: img, illc: 'poses' }], c.poseCachet === 'cote' ? 'cote' : 'dessus', { min: 130 })}</div>`;
  };

  function regPageModele(c) {
    const modele = c.modeleFacture || 'moderne', police = c.policeFacture || 'nette';
    const accent = (c.accentColor || C.DEFAULT_COMPANY.accentColor).toLowerCase();
    const encre = (c.primaryColor || C.DEFAULT_COMPANY.primaryColor).toLowerCase();
    const mini = m => `<div class="mini-tpl" style="${m === 'moderne' ? `background:linear-gradient(${accent}22 0 34%,#fff 0)` : ''}"><i style="width:${m === 'sobre' ? 60 : 40}%;height:${m === 'sobre' ? 9 : 6}px;background:${m === 'sobre' ? '#333' : accent};${m === 'classique' ? `outline:1.5px solid ${accent};background:none;` : ''}"></i><i style="width:70%"></i><i style="width:85%;${m === 'classique' ? 'outline:1px solid #ccd' : ''}"></i><i style="width:85%"></i></div>`;
    const tva = C.assujettiTVA(c);
    // (1.390.455) Les phrases de départ ne comptent pas : l'interrupteur était allumé chez tout le monde.
    const etrangers = c.defaultLang === 'en' || ['paymentTermsEn', 'quoteTermsEn', 'taglineEn', 'footerEn'].some(k => { const t = String(c[k] || '').trim(); return !!t && t !== String(C.DEFAULT_COMPANY[k] || '').trim(); });
    return `<div class="mod-grid"><div>
        <div id="rg-tete-modele"></div>
        ${rgCarte('p-modele', info('mq.modele'))}
          <input type="hidden" name="modeleFacture" value="${h(modele)}">
          <div class="tuiles" role="radiogroup" style="grid-template-columns:repeat(auto-fit,minmax(min(110px,100%),1fr))">${REG_MODELES.map(([v, t]) => `<button type="button" class="tuile" role="radio" aria-checked="${v === modele}" data-rg-champ="modeleFacture" data-v="${v}"><div class="ill">${mini(v)}</div><b>${t}</b></button>`).join('')}</div></div>
        ${rgCarte('p-marque', info('co.logo'))}
          ${rgDepot(c, 'logo', 'PNG, JPG ou SVG. Il se pose en haut de chaque pièce ; sans logo, ta raison sociale s\'écrit à sa place.')}
          <div id="rg-logo-plus"${c.logo ? '' : ' hidden'}>
            <div class="champ mt"><div class="etiq">Position</div>${rgPuces('logoPosition', [['gauche', 'À gauche'], ['centre', 'Au centre'], ['droite', 'À droite']], c.logoPosition || 'gauche')}</div>
            <div class="mt">${rgOpt({ t: 'Mon logo porte déjà le nom', d: 'Le nom de l\'entreprise ne se répète pas sous le logo.', name: 'logoPorteNom', on: c.logoPorteNom === true })}</div></div></div>
        ${rgCarte('p-couleur', info('mq.accent'))}
          <input type="hidden" name="accentColor" value="${h(accent)}"><input type="hidden" name="primaryColor" value="${h(encre)}">
          <div class="nuancier" role="radiogroup" aria-label="Couleur des documents">${(C.ACCENTS_PROPOSES || []).map(a => `<button type="button" class="teinte" role="radio" aria-checked="${a.hex.toLowerCase() === accent}" aria-label="${h(a.nom)}" title="${h(a.nom)}" style="background:${h(a.hex)}" data-rg-teinte="accentColor" data-v="${h(a.hex.toLowerCase())}"></button>`).join('')}
            <label class="teinte-autre" title="Une autre couleur">${rgIc('plus', 16)}<input type="color" id="rg-accent" value="${h(accent)}" aria-label="Une autre couleur d'accent"></label></div>
          <div id="rg-contraste"></div>
          ${rgRepli('rg-encre', 'Couleur du texte', 'Presque noir par défaut : le plus lisible sur papier', `<div class="nuancier" role="radiogroup" aria-label="Couleur du texte">${REG_TEXTES.map(([hex, nom]) => `<button type="button" class="teinte" role="radio" aria-checked="${hex === encre}" aria-label="${nom}" title="${nom}" style="background:${hex}" data-rg-teinte="primaryColor" data-v="${hex}"></button>`).join('')}
            <label class="teinte-autre" title="Une autre couleur">${rgIc('plus', 16)}<input type="color" id="rg-encre-libre" value="${h(encre)}" aria-label="Une autre couleur du texte"></label></div>`)}</div>
        ${rgCarte('p-police', info('mq.police'))}
          <input type="hidden" name="policeFacture" value="${h(police)}">
          <div class="tuiles" role="radiogroup" style="grid-template-columns:repeat(auto-fit,minmax(min(120px,100%),1fr))">${REG_POLICES.map(([v, t, s, f]) => `<button type="button" class="tuile" role="radio" aria-checked="${v === police}" data-rg-champ="policeFacture" data-v="${v}"><b><span style="font-family:${h(f)};font-size:20px;font-weight:600">Aa</span> ${t}</b><small>${s}</small></button>`).join('')}</div></div>
        ${rgCarte('p-colonnes', info('mq.colonnes'))}
          ${rgOpt({ t: 'Remise', d: `Elle ne s'imprime que si une ligne a une remise (dans l'aperçu : ${REMISE_APERCU} % sur la première). Cachée, la remise s'écrit sous la désignation.`, data: ' data-rg-colonne="remise"', on: c.masquerColonneRemise !== true, aria: 'Colonne Remise' })}
          <input type="hidden" name="masquerColonneRemise" value="${c.masquerColonneRemise === true ? '1' : ''}">
          ${rgOpt({ id: 'rg-col-tva', t: 'TVA', d: tva ? 'Le taux de chaque ligne.' : 'Sans objet : ton entreprise ne facture pas de TVA, la mention s\'imprime à la place.', data: ' data-rg-colonne="tva"', on: tva, aria: 'Colonne TVA' })}
          <div id="rg-col-refus"></div></div>
        ${rgCarte('p-cachet', info('co.stampImage'))}
          <p class="cd mb">L'un, l'autre ou les deux, dans la case en bas de tes pièces. Avec les deux, tu choisis comment ils se posent.</p>
          ${rgDepot(c, 'stampImage', 'Tamponne une feuille blanche et prends-la en photo : SkanFact garde l\'encre et enlève le papier.')}
          ${rgDepot(c, 'signatureImage', 'Signe sur une feuille blanche et prends-la en photo : SkanFact garde l\'encre et enlève le papier.')}
          ${rgPoses(c)}</div>
        ${rgCarte('p-textes', info('doc.footer'))}
          <div class="grid-2">
            <label class="field span-2">${lbl('Slogan, sous ton nom', 'co.tagline')}<input type="text" name="tagline" value="${h(c.tagline || '')}" placeholder="Ce que fait ton entreprise, en quelques mots"></label>
            <label class="field span-2">${lbl('Conditions de paiement', 'pay.terms')}<textarea name="paymentTerms" rows="2">${h(c.paymentTerms || '')}</textarea></label>
            <label class="field span-2">${lbl('Conditions des devis', 'doc.quoteTerms')}<textarea name="quoteTerms" rows="2">${h(c.quoteTerms || '')}</textarea></label>
            <label class="field span-2">${lbl('Pied de page', 'doc.footer')}<textarea name="footer" rows="2">${h(c.footer || '')}</textarea></label>
          </div>
          <div class="champ mt"><div class="etiq">Langue des nouvelles pièces ${info('ap.defaultLang')}</div>${rgPuces('defaultLang', [['fr', 'Français'], ['en', 'English']], c.defaultLang === 'en' ? 'en' : 'fr')}</div>
          <div class="mt">${rgOpt({ id: 'rg-etrangers', t: 'J\'ai des clients étrangers', d: 'Montre les textes en anglais à remplir.', data: ' data-rg-etrangers', on: etrangers })}</div>
          <div class="grid-2" id="rg-textes-en"${etrangers ? '' : ' hidden'}>
            <label class="field span-2">${lbl('Slogan, en anglais', 'doc.en')}<input type="text" name="taglineEn" value="${h(c.taglineEn || '')}" placeholder="${h(c.tagline || '')}"></label>
            <label class="field span-2">${lbl('Conditions de paiement, en anglais', 'doc.en')}<textarea name="paymentTermsEn" rows="2">${h(c.paymentTermsEn || '')}</textarea></label>
            <label class="field span-2">${lbl('Conditions des devis, en anglais', 'doc.en')}<textarea name="quoteTermsEn" rows="2">${h(c.quoteTermsEn || '')}</textarea></label>
            <label class="field span-2">${lbl('Pied de page, en anglais', 'doc.en')}<textarea name="footerEn" rows="2" placeholder="${h(c.footer || '')}">${h(c.footerEn || '')}</textarea></label>
          </div></div>
      </div>
      <div class="ap-col">
        <div class="ap-mini"><div class="ap-vign"><iframe id="rg-apercu-mini" title="Aperçu réduit de ta prochaine facture" tabindex="-1"></iframe></div><div class="apt"><b>Ce que voit ton client</b><small>Chaque choix se voit ici, tout de suite.</small><button type="button" class="btn btn-sm" id="rg-grand-tel">${rgIc('agrandir', 16)}<span>Voir en grand</span></button></div></div>
        <div class="ap-barre"><b id="rg-apercu-t">Aperçu de ta prochaine facture</b><div style="display:flex;gap:8px;align-items:center"><div class="seg" role="group" aria-label="Pièce"><button type="button" data-rg-type="facture" aria-pressed="true">Facture</button><button type="button" data-rg-type="devis" aria-pressed="false">Devis</button></div><button type="button" class="ib" id="rg-grand" aria-label="Voir en grand" title="Voir en grand">${rgIc('agrandir', 18)}</button></div></div>
        <div class="feuille"><iframe id="rg-apercu" title="Aperçu de ta prochaine facture" tabindex="-1"></iframe></div>
      </div></div>`;
  }

  function regPageRegles(c) {
    const cur = C.normCurrency(c.currency), resp = estResponsable();
    const nonResp = resp ? '' : ' disabled title="Réglé par le propriétaire ou un administrateur"';
    const annee = C.today().slice(0, 4);
    return `${rgCarte('p-facturation', '', 'Ce que SkanFact applique sans te le redemander.')}
        <div class="grid-2">
          <label class="field">${lbl(`<span>Timbre fiscal par facture ${RG_AVERIF}</span>`, 'doc.stampFee')}${rgSuff(`<input type="text" inputmode="decimal" data-montant autocomplete="off" name="stampFee" value="${h(frChiffre(c.stampFee))}" step="0.001" min="0" class="num montant">`, `<span data-unite-timbre>${h(cur)}</span>`)}</label>
          <label class="field">${lbl('Délai de paiement', 'doc.paymentDays')}${rgSuff(`<input type="number" name="paymentTermsDays" value="${h(c.paymentTermsDays)}" min="0" class="num">`, 'jours')}</label>
          <label class="field">${lbl('Validité des devis', 'doc.quoteValidity')}${rgSuff(`<input type="number" name="quoteValidityDays" value="${h(c.quoteValidityDays)}" min="0" class="num">`, 'jours')}</label>
          <label class="field">${lbl(`<span>Retenue à la source, par défaut ${RG_AVERIF}</span>`, 'doc.withholdingDefault')}${withholdingSelect('defaultWithholdingRate', c.defaultWithholdingRate)}</label>
          ${/* (1.390.392) Une société seulement : c'est elle dont les factures portent la mention. */''}
          <label class="field span-2" id="z-timbre-declare"${C.timbreSurDeclaration(c) ? '' : ' hidden'}>${lbl(`<span>Autorisation de payer le timbre sur déclaration ${RG_AVERIF}</span>`, 'doc.autorisationTimbre')}<input type="text" name="autorisationTimbre" maxlength="40" value="${h(c.autorisationTimbre || '')}" placeholder="facultatif, ex. 1234 du 12/03/2024"></label>
        </div>
        <p class="aide-l">La retenue se calcule sur le total TTC, timbre non compris ; elle se change sur chaque facture et pour chaque client.</p></div>
      ${rgCarte('p-numerotation', info('doc.numerotation'), `Tu facturais déjà ailleurs ? Indique ta dernière pièce de ${annee} : la suivante continue, au lieu de repartir à 001.`)}
          ${/* Le motif d'un refus vit dans une place RÉSERVÉE au-dessus du tableau (règle H-E1 : rien ne pousse sous le curseur). */''}
          <p class="small num-motif" id="num-motif" aria-live="polite"></p>
          <table class="list compact" id="num-table"><thead><tr><th>Pièces de ${annee}</th><th class="r">Dernière émise ${info('doc.numDerniere')}</th><th>La prochaine portera</th></tr></thead>
          <tbody>${C.TYPES_NUMEROTES.map(type => {
            const e = C.etatNumerotation(data, type, annee);
            const nom = { facture: 'Factures', avoir: 'Avoirs', devis: 'Devis' }[type];
            return `<tr><td>${nom}</td><td class="r">${e.verrouillee
              ? `<span class="mono">${h(e.derniereNumero)}</span>`
              : `<input type="number" class="num num-derniere" data-num="${type}" data-nom="${nom}" data-avant="${e.derniere || ''}" value="${e.derniere || ''}" min="0" step="1" placeholder="aucune" aria-label="${({ facture: 'Dernière facture émise', avoir: 'Dernier avoir émis', devis: 'Dernier devis émis' })[type]} en ${e.annee}">`}</td>
              <td><span class="mono" data-num-prochaine="${type}">${h(e.prochaine)}</span>${e.verrouillee ? ' <span class="pas">tenue par SkanFact</span>' : ''}</td></tr>`;
          }).join('')}</tbody></table>
          <p class="aide-l">Une facture et un avoir reçoivent leur numéro à l'émission ; leur série d'une année reste continue — <em>À VÉRIFIER\u2060 avec ton comptable</em>. Une fois une facture de l'année numérotée ici, sa suite ne se change plus.</p></div>
      ${rgCarte('p-avance', '', 'Pour une équipe, ou des clients à l\'étranger. Rien à changer pour une petite boutique.')}
        ${rgRepli('rg-regles-av', 'Devise, seuil de retenue, accords du propriétaire', 'Ouvre si tu factures en devises, ou si une équipe vend pour toi', `<div class="grid-2">
          ${/* La devise : une liste fermée (decimalsFor ne reconnaît que les sept codes). */''}
          <label class="field">${lbl('Devise des nouvelles pièces', 'doc.currency')}<select name="currency">${C.CURRENCIES.map(x => `<option value="${x}" ${cur === x ? 'selected' : ''}>${h(C.libelleDevise(x))}</option>`).join('')}</select></label>
          ${field(lbl(`Seuil de retenue à la source (${cur})`, 'doc.withholdingThreshold'), 'withholdingThreshold', Number(c.withholdingThreshold) > 0 ? c.withholdingThreshold : '', 'number', `step="0.001" min="0" class="num" placeholder="${(Number(bridge.seuilRetenue()) > 0) ? h(`règle commune : ${C.money(Number(bridge.seuilRetenue()), c.currency)}`) : 'aucun seuil'}"`)}
        </div>
        <p class="sec-t">Accords du propriétaire ou d'un administrateur ${info('doc.encoursAccord')}</p>
        ${rgOpt({ t: 'Au-delà de l\'encours d\'un client', d: 'Il faut l\'accord du propriétaire ou d\'un administrateur.', name: 'encoursAccord', on: !!c.encoursAccord, dis: !resp })}
        <div class="grid-2 mt">
          ${field(lbl(`Commande fournisseur sans accord, jusqu'à (HT, ${h(cur)})`, 'doc.commandeAccord'), 'commandeAccordAuDela', Number(c.commandeAccordAuDela) > 0 ? c.commandeAccordAuDela : '', 'number', `step="0.001" min="0" class="num" placeholder="aucun seuil"${nonResp}`)}
          ${field(lbl('Remise sans accord, jusqu\'à (%)', 'doc.remiseAccord'), 'remiseAccordAuDela', Number(c.remiseAccordAuDela) > 0 ? c.remiseAccordAuDela : '', 'number', `step="0.01" min="0" max="100" class="num" placeholder="aucun seuil"${nonResp}`)}
        </div>`, false)}</div>`;
  }

  // La facture électronique (maquette : « Trois étapes, et tes factures partent seules »). Les étapes 2 et 3 lisent
  // ce que le serveur a dessiné dans les deux panneaux du pont (signataire, compte El Fatoora) ; leur bouton y mène.
  function regEtapesEf(c) {
    const fiche = !!(String(c.name || '').trim() && C.matriculeBienForme(c.matricule || '') && String(c.address || '').trim());
    const sg = document.querySelector('#sg-etat strong'), tt = document.querySelector('#ttn-etat strong');
    const pas = (ok, t) => `<span class="pas ${ok ? 'ok' : 'att'}"><i></i>${t}</span>`;
    const n = (fait, k) => `<span class="n${fait ? ' fait' : ''}">${fait ? rgIc('coche', 16) : k}</span>`;
    const suivante = !fiche ? 1 : !sg ? 2 : !tt ? 3 : 0;
    const bt = (k, t, vers) => `<button type="button" class="btn s${suivante === k ? ' p' : ''}" data-rg-vers="${vers}">${t}</button>`;
    return `<ol class="etapes">
      <li>${n(fiche, 1)}<div><div class="et">Ta fiche est conforme</div><div class="ed">${fiche ? `Matricule ${h(c.matricule)}, adresse et raison sociale complets.` : 'La raison sociale, un matricule fiscal bien formé et l\'adresse.'}</div></div>${fiche ? pas(true, 'Fait') : bt(1, 'Compléter', 'p-identite')}</li>
      <li>${n(!!sg, 2)}<div><div class="et">Qui signe tes factures (DigiGo)</div><div class="ed">${sg ? `${h(sg.textContent)} : un code lui arrive à chaque signature.` : 'La personne qui signe avec DigiGo, en général le gérant.'}</div></div>${sg ? pas(true, 'Désigné') : bt(2, 'Désigner le signataire', 'signataire-panel')}</li>
      <li>${n(!!tt, 3)}<div><div class="et">Le compte El Fatoora de l'entreprise</div><div class="ed">${tt ? 'Branché : les pièces signées partent à la TTN.' : 'L\'identifiant que la TTN t\'a remis.'}</div></div>${tt ? pas(true, 'Branché') : bt(3, 'Brancher', 'ttn-panel')}</li></ol>`;
  }

  function regPageEfacture(c) {
    return `<div class="panel" id="rg-ef-etapes"><div class="carte-tete"><div><h2>Trois étapes, et tes factures partent seules</h2><div class="cd">À l'émission, SkanFact écrit le fichier TEIF ; tu signes avec DigiGo ; la pièce part à la TTN avec le compte El Fatoora de l'entreprise.</div></div></div><div id="rg-ef-liste">${regEtapesEf(c)}</div></div>
      ${rgCarte('p-efacture', `${info('set.efacture')} ${RG_AVERIF}`, 'Soumise, ton entreprise n\'émet pas une pièce dont le fichier serait refusé : SkanFact le dit avant de prendre le numéro, avec le bouton qui corrige.')}
        ${rgOpt({ t: 'Mon entreprise est soumise à la facture électronique', d: 'SkanFact écrit le fichier TEIF de chaque facture et de chaque avoir à l\'émission. Chaque pièce émise se signe avec DigiGo (« Signer (DigiGo)… », dans son menu « Plus ») ; signée, elle part d\'elle-même à la TTN, avec le compte El Fatoora de l\'entreprise. Qui est soumis, et depuis quand : À VÉRIFIER\u2060 avec ton comptable (loi de finances 2026, art. 53).', name: 'efacture', on: !!c.efacture })}
      </div>
      <div class="panel rg-pont" id="rg-ef-comptes"><div class="carte-tete"><div><h2>Le signataire et le compte El Fatoora</h2><div class="cd">Posés par le propriétaire ou un administrateur ; le mot de passe est scellé par le serveur.</div></div></div>
        <div id="signataire-panel"></div><div id="ttn-panel"></div></div>`;
  }

  function regPageCaisse(c) {
    const resp = estResponsable();
    return `${rgCarte('p-caisse', '', 'Ces réglages ne servent qu\'aux tickets de la page Caisse : tes devis et tes factures n\'en dépendent pas.')}
        <div class="caisse-grille"><div>
          <div class="champ"><div class="etiq">Largeur du papier ${info('cs.largeur')}</div>${rgTuiles('caisseLargeur', [{ v: 80, t: '80 mm', s: 'La plus courante' }, { v: 58, t: '58 mm', s: 'Petites imprimantes' }], Number(c.caisseLargeur) === 58 ? 58 : 80)}</div>
          <div class="mt">${rgOpt({ t: 'Timbre fiscal sur chaque ticket', name: 'caisseTimbre', on: !!c.caisseTimbre, i: info('cs.timbre'), av: true })}</div>
          <div class="grid-2 mt">
            <label class="field span-2">${lbl('Message en bas du ticket', 'cs.pied')}<textarea name="caissePied" rows="2" placeholder="Merci de votre visite.">${h(c.caissePied || '')}</textarea></label>
            ${field(lbl('Remise sans code, jusqu\'à (%)', 'cs.plafond'), 'remiseCaisseAuDela', Number(c.remiseCaisseAuDela) > 0 ? c.remiseCaisseAuDela : '', 'number', `step="0.01" min="0" max="100" class="num" placeholder="0"${resp ? '' : ' disabled title="Réglé par le propriétaire ou un administrateur"'}`)}
            ${field(lbl(`Écart qui fait recompter le tiroir (${h(C.normCurrency(c.currency))})`, 'cs.recompter') + (c.caisseRecompterDes == null || c.caisseRecompterDes === '' ? ' <span class="averif">À RÉGLER</span>' : ''), 'caisseRecompterDes', c.caisseRecompterDes == null ? '' : c.caisseRecompterDes, 'number', `step="0.001" min="0" class="num" placeholder="${C.recompterDes()}"${resp ? '' : ' disabled title="Réglé par le propriétaire ou un administrateur"'}`)}
          </div>
          <div class="mt" id="rg-fidelite">${rgOpt({ t: 'Fidélité : tes clients gagnent des points', name: 'fideliteActive', on: c.fideliteActive === true, dis: !resp, i: info('cs.fidelite'), d: 'Un client nommé gagne des points à chaque ticket ; assez de points baissent le prix d\'une prochaine vente. Changer ces chiffres ne touche pas aux points déjà gagnés.' })}
          <div class="grid-2 mt">
            ${field('Points par dinar dépensé', 'fideliteParDinar', c.fideliteParDinar || 1, 'number', `step="0.1" min="0.1" class="num"${resp ? '' : ' disabled'}`)}
            ${field('Points pour une récompense', 'fideliteSeuil', c.fideliteSeuil || 100, 'number', `step="1" min="1" class="num"${resp ? '' : ' disabled'}`)}
            ${field(`Ce qu'elle vaut (${h(C.normCurrency(c.currency))})`, 'fideliteValeur', c.fideliteValeur || 5, 'number', `step="0.001" min="0.001" class="num"${resp ? '' : ' disabled'}`)}
          </div></div></div>
          <div id="rg-ticket"></div></div></div>`;
  }
  // Le ticket tel qu'il sortira : le nom, l'adresse, le message du pied, la largeur choisie. Les deux lignes sont un exemple.
  function regTicket(co) {
    const cur = C.normCurrency(co.currency), t = C.timbreDuTicket(co), tot = 17.7;
    const m = n => C.money(n, null, 3);
    return `<div class="ticket" style="width:${Number(co.caisseLargeur) === 58 ? 184 : 250}px" aria-label="Exemple de ticket"><div class="c"><b>${h(String(co.name || 'Ton entreprise').toUpperCase())}</b>${co.address ? '<br>' + h(String(co.address).split('\n')[0]) : ''}${co.matricule ? '<br>MF ' + h(co.matricule) : ''}</div><hr>
      <div class="l"><span>Article d'exemple x2</span><span>${m(13.5)}</span></div><div class="l"><span>Autre article</span><span>${m(4.2)}</span></div><hr>
      ${t ? `<div class="l"><span>Timbre</span><span>${m(t)}</span></div>` : ''}<div class="l"><b>TOTAL TTC</b><b>${m(tot + t)} ${h(cur)}</b></div><hr>
      <div class="c">${h(co.caissePied || 'Merci de votre visite.')}</div></div>`;
  }

  function regPageEmails(c) {
    const modeles = lg => [['devis', lg === 'fr' ? 'Envoi d\'un devis' : 'Quote'], ['devisModifie', lg === 'fr' ? 'Nouvelle version d\'un devis' : 'New version of a quote'], ['facture', lg === 'fr' ? 'Envoi d\'une facture' : 'Invoice'], ['avoir', lg === 'fr' ? 'Envoi d\'un avoir' : 'Credit note'], ['relance1', lg === 'fr' ? 'Rappel (1er message)' : 'Reminder (1st message)'], ['relance2', lg === 'fr' ? 'Relance (2e message, après 15 jours de retard)' : 'Second reminder (2nd message, more than 15 days late)'], ['relance3', lg === 'fr' ? 'Dernière relance (3e message, après 45 jours)' : 'Final reminder (3rd message, more than 45 days late)'], ['relanceDevis', lg === 'fr' ? 'Relance d\'un devis sans réponse' : 'Quote follow-up'], ['comptable', lg === 'fr' ? 'Envoi au comptable' : 'To the accountant']];
    const VARS = [['{numero}', 'N° de la pièce'], ['{client}', 'Client'], ['{montant}', 'Montant'], ['{echeance}', 'Échéance'], ['{jours}', 'Jours de retard'], ['{societe}', 'Ton entreprise'], ['{objet}', 'Objet'], ['{reference}', 'Référence']];
    // Les modèles se replient : un modèle de message se modifie une fois par an. Ses champs restent dans le formulaire,
    // ouverts ou non : « Enregistrer » les range tous, comme avant.
    const jeu = ([lg, prefix]) => `<div data-rg-msgs="${lg}"${lg === 'fr' ? '' : ' hidden'}>${modeles(lg).map(([k, label]) => {
      const t = C.modeleMail(c, k, lg === 'en');
      return `<div class="msg-l"><div><div class="mt-l">${label}</div><div class="mo2">${h(t.subject)}</div></div><button type="button" class="btn btn-sm" data-rg-msg="${prefix}_${k}" aria-expanded="false">Modifier</button>
        <div class="msg-ed" hidden><label class="field">${lbl('Objet', 'mail.modeleObjet')}<input type="text" name="${prefix}_${k}_subject" value="${h(t.subject)}"></label><label class="field">${lbl('Message', 'mail.modeleMessage')}<textarea name="${prefix}_${k}_body" rows="5">${h(t.body)}</textarea></label>
        <div class="vars">${VARS.map(([v, n]) => `<button type="button" data-rg-var="${v}" title="Insérer ${v}">+ ${n}</button>`).join('')}</div></div></div>`;
    }).join('')}</div>`;
    return `${rgCarte('p-modeles', info('mail.templates'), 'Les mots entre accolades se remplissent seuls. Les documents en anglais utilisent les modèles en anglais.')}
        <div class="mb"><div class="seg" role="group" aria-label="Langue des modèles"><button type="button" data-rg-lang="fr" aria-pressed="true">En français</button><button type="button" data-rg-lang="en" aria-pressed="false">In English</button></div></div>
        ${[['fr', 'et'], ['en', 'eten']].map(jeu).join('')}</div>`;
  }

  function regPageComptableForm(c) {
    return `${rgCarte('p-comptable', '', 'Pour un comptable qui n\'est pas sur SkanFact.')}
        <div class="grid-2">${field(lbl('E-mail du comptable', 'compta.comptable'), 'accountantEmail', c.accountantEmail || '', 'email', 'placeholder="comptable@cabinet.tn"')}</div>
        <p class="aide-l" id="email-comptable-note">${h(phraseEmailComptable())}</p></div>`;
  }

  // (1.390.320, 324) Le lien du mois : chargé à la demande (plateforme/lien-du-mois-carte.js ; docs/leger.md).
  const lienDuMois = fond => chargerScript('../plateforme/lien-du-mois-carte.js', fond).then(ok => (ok && window.SkanLienDuMois ? window.SkanLienDuMois({
    $, $$, h, pl, lbl, C, bridge, toast, modal, confirmDialog, copierTexte, plainError, company, save, donnees: () => data,
    clientById, stampFor, pageCachee, paieCachee, auLivre: () => auLivreImpayes }) : null));
  // Sa feuille vient avec elle : la carte s'ouvre aussi depuis la Comptabilité, loin des Réglages (1.390.470, constat 157).
  function dessinerLiensDuMois(el) {
    return Promise.all([lienDuMois(), chargerFeuille('../plateforme/lien-du-mois-carte.css')]).then(([L]) => (L ? L.dessiner(el) : (el.innerHTML = `<p class="small warn-text">${pasCharge('Le lien du mois ne s\'est pas chargé : rouvre cette page.')}</p>`)));
  }
  let lienDuMoisAutoVu = false;
  function lienDuMoisAuto() {
    if (lienDuMoisAutoVu || !company().lienMoisAuto || !exportVisible()) return;
    lienDuMoisAutoVu = true;
    setTimeout(() => { void lienDuMois(true).then(L => L && L.auto()); }, 4000);
  }

  function regPageModules() {
    const PA = window.__pastilles || { moduleAVenir: () => false, enBeta: () => false, beta: '' };
    const icones = { ventes: 'facture', fichiers: 'users', pieces: 'regles', achats: 'sac', stock: 'boite', immos: 'base', paie: 'user', pilotage: 'stat', compta: 'livre' };
    const choisis = Array.isArray(company().modules);
    const tuiles = C.MODULES.filter(m => !PA.moduleAVenir(m)).map(m => {
      const n = C.moduleCount(data, m.id), on = C.moduleOn(data, m.id);
      const pages = C.PAGES.filter(p => p.module === m.id && !p.horsMenu).map(p => p.vueDe && C.pageById(p.vueDe) ? `${p.titre} (dans ${C.pageById(p.vueDe).titre})` : p.titre).join(' · ');
      const reserve = (licence.reserves || []).includes(m.id) ? ' <span class="pas info">offre Complet : tu peux lire, pas créer</span>' : '';
      return `<div class="mo${on ? '' : ' off'}"><div class="mh"><span class="gi g1">${rgIc(icones[m.id] || 'grille', 18)}</span><b>${h(m.label)}${(m.pages || []).some(PA.enBeta) ? ' ' + PA.beta : ''}</b>${m.toujours
        ? `<span class="verrou" title="Le cœur du métier ne se masque pas">${rgIc('cadenas', 13)}Toujours là</span>`
        : `<input type="checkbox" class="sw" role="switch" data-mod="${h(m.id)}" data-n="${n}" aria-label="${h(m.label)} dans le menu"${on ? ' checked' : ''}>`}</div>
        <p>${h(m.quoi)}${reserve}</p><div class="mp">${on ? 'Dans le menu : ' : 'Masqué : '}${h(pages)}${n ? ` · ${pl(n, 'élément')}` : ''}${on && pages ? ` <button type="button" class="lien" data-open="${h(m.id)}">Ouvrir</button>` : ''}</div></div>`;
    }).join('');
    const sous = C.MODULES.flatMap(m => m.sousModules || []).map(sm => {
      const aOption = (licence.options || []).includes(sm.option);
      return `${rgCarte('p-compta-livres', '', 'Grand livre, balance et états financiers, dans la page Comptabilité.', `<span class="pas info">${aOption ? 'dans ton offre' : 'offre Complet'}</span>`)}
        ${rgOpt({ t: 'Afficher les trois onglets', d: aOption ? h(sm.quoi) : `Ils ne sont pas dans ton offre ${h(licence.offreLabel || 'Essentiel')} : les trois onglets s'affichent avec un cadenas et disent quoi faire.`, data: ` data-sousmod="${h(sm.id)}"`, on: C.sousModuleOn(data, sm.id), aria: sm.label })}</div>`;
    }).join('');
    return `${rgCarte('p-modules', '', `Retirer un module du menu ne supprime rien et ne désactive aucun calcul : ses pages restent atteignables par la recherche<span class="touche-ecrite"> (${MOD}+K)</span>, et un module masqué revient tout seul le jour où tu y enregistres quelque chose.`, choisis ? '<button type="button" class="btn btn-sm" id="mod-all">Tout afficher</button>' : '')}
        <div class="mods" id="mod-list">${tuiles}</div></div>${sous}
      ${C.MODULES.some(m => PA.moduleAVenir(m)) ? '<p class="aide-l">La caisse apparaîtra ici le jour où elle ouvrira. D\'ici là, elle ne se montre nulle part.</p>' : ''}`;
  }

  function regPageAffichage(c) {
    const t = themePerso() || c.theme || 'auto';
    return `${rgCarte('p-apparence', info('ap.theme'), 'Sur cet appareil : il se garde ici, sans rien enregistrer. Tes documents restent sur papier blanc.')}
        <div class="tuiles themes" role="radiogroup" aria-label="Thème, sur cet appareil" id="set-theme" style="grid-template-columns:repeat(auto-fit,minmax(min(120px,100%),1fr))">${[['light', 'Clair', ''], ['dark', 'Sombre', 'sombre'], ['auto', 'Comme l\'appareil', 'auto']].map(([v, n, cl]) => `<button type="button" class="tuile" role="radio" aria-checked="${v === t}" data-rg-theme="${v}"><div class="ill ${cl}"><i></i><i></i></div><b>${n}</b></button>`).join('')}</div></div>
      ${rgCarte('p-densite', info('ap.densite'))}
        <div class="tuiles" role="radiogroup" aria-label="Taille du texte">${/* (1.390.389) « Grand », et « Compact » seulement là où il agit : sur un écran qu'on touche, il ne changeait rien. */
  [['confortable', 'Confortable', 'La taille normale.'], ['grand', 'Grand', 'Tout s\'écrit plus gros, pour lire sans lunettes.'], ...(document.documentElement.classList.contains('echelle') ? [['compact', 'Compact', 'Plus de lignes à l\'écran, rien ne change de place.']] : [])].map(([v, n, s]) => `<button type="button" class="tuile" role="radio" aria-checked="${v === regTaille()}" data-rg-densite="${v}"><b>${n}</b><small>${s}</small></button>`).join('')}</div></div>
      ${rgCarte('p-volontaire')}<div id="volontaire-panel"></div></div>`;
  }

  function regPageAide() {
    const version = (($('#app-version') || {}).textContent || '').trim();
    return `${rgCarte('p-depannage', '', 'Le journal de l\'écran vaut mieux qu\'une description : tu le lis avant, et il ne part avec ta demande que si tu le coches.')}
        ${rgLig('Signaler un problème', 'Deux questions, et tu vois ce qui est joint.', '<button type="button" class="btn btn-sm" id="set-support">Écrire…</button>')}
        ${rgLig('Proposer une amélioration', 'Ce sont tes retours qui décident de la suite.', '<button type="button" class="btn btn-sm" id="set-idee">Proposer…</button>')}
        ${rgLig('Le journal de cet écran', 'Où l\'écran s\'est arrêté, à lire avant d\'envoyer.', '<button type="button" class="btn btn-sm btn-ghost" id="set-log">Voir</button>')}
        ${rgLig('Raccourcis clavier', `${MOD} K pour tout chercher, « ? » pour les voir tous.`, '<button type="button" class="btn btn-sm btn-ghost" id="set-raccourcis">Voir</button>')}
        ${rgLig('Découvrir la barre', 'Trois étapes, une minute.', '<button type="button" class="btn btn-sm btn-ghost" id="set-visite">Commencer</button>')}
        ${rgLig('Installer SkanFact', 'Une icône sur l\'écran d\'accueil, tout l\'écran, et elle s\'ouvre même sans réseau.', '<button type="button" class="btn btn-sm btn-ghost" id="set-installer">Installer</button>')}
        ${rgLig('L\'aide', 'Chaque réglage y est expliqué.', '<button type="button" class="btn btn-sm btn-ghost" id="set-aide">Ouvrir l\'aide</button>')}</div>
      ${rgCarte('p-exemple', info('data.demo'))}
        <div class="vide" style="grid-template-columns:120px minmax(0,1fr)"><svg width="120" height="100" viewBox="0 0 120 100" aria-hidden="true"><rect x="14" y="18" width="92" height="64" rx="14" fill="var(--doux)"/><rect x="28" y="34" width="40" height="7" rx="3.5" fill="var(--sar)" opacity=".45"/><rect x="28" y="49" width="64" height="7" rx="3.5" fill="var(--sar)" opacity=".25"/><rect x="28" y="64" width="30" height="7" rx="3.5" fill="var(--sar)" opacity=".25"/></svg>
          <div><h3>L'entreprise d'essai</h3><p class="muted" style="margin:6px 0 12px">Cinq ans d'activité inventée, pour cliquer partout sans rien risquer. Elle vit à part : rien de ce que tu y fais ne touche ton entreprise, et rien n'est remplacé ici.</p>
          <div class="rg-act"><button type="button" class="btn" id="load-demo">Ouvrir l'exemple</button><button type="button" class="btn btn-ghost" id="redo-setup">Revoir l'assistant de démarrage…</button></div></div></div></div>
      <p class="version">SkanFact${version ? ' ' + h(version) : ''} · hébergé en France (conforme au RGPD)</p>`;
  }

  // ---------- la route ----------
  routes.parametres = async (args) => {
    // (1.390.82) La page se dessine APRÈS que `render` a remis le défilement en haut : le panneau visé y descend ensuite.
    await Promise.resolve();
    // (docs/leger.md) La feuille des Réglages (la charte, ses polices) ne part pas avec la première ouverture : elle se charge
    // ici, une fois. Sans réseau, la page se dessine quand même, avec la feuille de l'application.
    await chargerFeuille(FEUILLE_REGLAGES, '../plateforme/charte.css');
    if (routeOf(location.hash) !== 'parametres') return;
    const c = company();
    // La page ouverte : celle de l'adresse (#/parametres/modele), sinon celle qu'un lien a demandée, sinon l'accueil.
    let page = regPageDe((args && args[0]) || settingsTab || 'accueil');
    settingsTab = page;
    const lecture = !peutEcrireDossier('company');
    const depuisPiece = ['doc', 'achat'].includes(routeOf(navStack[navStack.length - 1] || ''));
    const visibles = regPages();
    const avecEfacture = visibles.includes('efacture'), avecCaisse = visibles.includes('caisse');
    const sec = (id, corps, ordre) => `<section data-pane="${id}" style="order:${ordre}" hidden>${corps}</section>`;
    // Le retour vers la pièce d'où l'on vient. UNE tête pour toutes les pages (#rg-tete, redessinée par ouvrirPage) : un
    // seul titre visible, un seul h1, un seul #back, et « Guide-moi » qui y reste d'une page à l'autre.
    const retour = () => depuisPiece ? backButton('#/dashboard') : '';
    const descDe = id => id === 'modele' ? 'Chaque choix se voit tout de suite sur ta prochaine facture. Il s\'enregistre avec « Enregistrer », en bas.' : REG_PAGES[id].d;
    const tete = id => id === 'accueil'
      ? `<div><h1>Réglages</h1><p class="desc">Tout ce qui règle ${h(c.name || 'ton entreprise')}, au même endroit. Cherche un mot ou ouvre une carte.</p></div><div class="droite">${retour()}</div>`
      : `<div><div class="fil"><a href="#/parametres" data-rg-page="accueil">Réglages</a>${rgIc('chd', 14)}<span>${h(regGroupeDe(id).titre)}</span></div><h1>${h(regTitre(id))}</h1><p class="desc">${h(descDe(id))}</p></div><div class="droite">${retour()}</div>`;
    const ordre = id => 2 * (visibles.indexOf(id) + 1);
    $('#view').innerHTML = `<div class="rg" id="rg">
      <aside class="rg-nav" aria-label="Les réglages"><h2>Réglages</h2>
        <button type="button" class="pal-btn" id="rg-chercher-nav">${rgIc('loupe', 16)}<span>Chercher…</span><span class="kbd">${MOD} K</span></button>
        <nav id="set-tabs" class="tabs" role="tablist" aria-label="Les pages des réglages">
          <button type="button" class="rn" role="tab" data-tab="accueil"><span class="gi g1">${rgIc('grille', 16)}</span><span>Vue d'ensemble</span></button>
          ${REG_GROUPES.map(g => { const ps = g.pages.filter(p => visibles.includes(p)); return ps.length ? `<div class="rn-g">${h(g.titre)}</div>${ps.map(p => `<button type="button" class="rn" role="tab" data-tab="${p}"><span class="gi ${g.c}">${rgIc(REG_PAGES[p].ic, 16)}</span><span>${h(regTitre(p))}</span>${regEtat(p, c).att ? '<span class="pt" aria-label="à compléter"></span>' : ''}</button>`).join('')}` : ''; }).join('')}
        </nav></aside>
      <div class="rg-main">
        <div class="tel-tete"><button type="button" class="ret" id="rg-retour">${rgIc('chg', 20)}<span>Réglages</span></button><span class="tt" id="rg-tt">Réglages</span><button type="button" class="ib" id="rg-chercher-tel" aria-label="Chercher un réglage">${rgIc('loupe', 20)}</button></div>
        <div class="rg-page">
        <div class="page-head ptete" id="rg-tete"></div>
        <section data-pane="accueil" hidden>
          <div class="acc-haut"><div><div class="cherche"><div class="champ-c">${rgIc('loupe', 20)}<input type="search" id="set-q" placeholder="Cherche un réglage ou une action : logo, timbre, mode sombre…" autocomplete="off" spellcheck="false" aria-label="Chercher un réglage"><span class="kbd">${MOD} K</span></div><div class="res" id="set-res" role="listbox" hidden></div></div>
            <div class="sugg">Essaie : ${['logo', 'timbre', 'mode sombre', ...(pageReglageVisible('compte') ? ['changer mon e-mail', 'RIB', 'supprimer mon compte'] : ['RIB'])].map(s => `<button type="button" data-rg-sugg="${h(s)}">${h(s)}</button>`).join('')}</div></div>
            <div id="rg-acompl"></div></div>
          <div id="rg-groupes"></div>
        </section>
        ${lecture ? '<div class="set-manque mb" data-lecture id="rg-lecture" hidden><b>Tu lis ces réglages sans pouvoir les changer :</b> ton rôle ne règle pas l\'entreprise. Ils se règlent par le propriétaire ou un administrateur.</div>' : ''}
        <div id="set-corps" style="display:flex;flex-direction:column">
        <form id="pf" style="display:contents">
          ${sec('entreprise', regPageEntreprise(c), ordre('entreprise'))}
          ${sec('modele', regPageModele(c), ordre('modele'))}
          ${sec('regles', regPageRegles(c), ordre('regles'))}
          ${avecEfacture ? sec('efacture', regPageEfacture(c), ordre('efacture')) : ''}
          ${avecCaisse ? sec('caisse', regPageCaisse(c), ordre('caisse')) : ''}
          ${sec('emails', `<p class="muted mb" id="mail-fixe">Tes e-mails s'ouvrent dans ta messagerie, sans pièce jointe : tu relis, puis tu envoies. Pour une facture ou un avoir émis, le message porte le lien de la pièce : ton client y voit la pièce telle que tu l'imprimes, et ce qu'il en doit ; il la règle en ligne si tu as branché le paiement en ligne.</p>${regPageEmails(c)}`, ordre('emails'))}
          ${sec('comptable', regPageComptableForm(c), ordre('comptable') + 1)}
        </form>
        ${/* Hors du formulaire : les panneaux d'action, dont les boutons n'ont pas l'attribut type=button. */''}
        ${avecCaisse && bridge.dessinerImprimante ? sec('caisse', `${rgCarte('p-imprimante', '', 'Le poste du comptoir imprime les tickets et ouvre le tiroir.')}<div id="imprimante-panel"></div></div>`, ordre('caisse') + 1) : ''}
        ${visibles.includes('paiement') ? sec('paiement', `${rgCarte('p-paiement')}<div id="paiement-panel"></div></div>`, ordre('paiement')) : ''}
        ${sec('comptable', `${rgCarte('p-cabinet', '', 'Ton cabinet se relie, et ton dossier se confie, dans Comptabilité › Cabinet : c\'est là aussi que tu lis ses questions et que tu y réponds.')}
          <div class="voies"><div class="role"><b>Ce qu'il peut faire</b>Lire tes pièces, passer tes écritures, préparer tes déclarations, te poser des questions.</div><div class="role"><b>Ce qu'il ne fait jamais</b>Émettre une facture ou modifier une pièce validée sans ton accord.</div></div>
          <p class="small muted mt" id="cab-renvoi">${cabinetRelie() ? 'Ton cabinet est relié : il travaille dans tes pièces.' : 'Pas encore de cabinet relié.'}</p>
          ${pageCachee('compta') ? '' : `<div class="mt"><button type="button" class="btn" id="go-cabinet">Ouvrir Comptabilité › Cabinet ${rgIc('fleche', 16)}</button></div>`}</div>`, ordre('comptable'))}
        ${exportVisible() ? sec('comptable', `${rgCarte('p-lien-mois', info('lienmois.quoi'), 'Pour un comptable qui n\'est pas sur SkanFact : il ouvre le lien sans compte et télécharge les fichiers du mois. Le lien vaut 30 jours, et tu vois quand il l\'ouvre.')}<div id="lien-mois-panel"></div></div>`, ordre('comptable') + 2) : ''}
        ${sec('compte', `${rgCarte('p-compte')}<div id="compte-panel"></div></div>${rgCarte('p-appareils', '', 'Retire un appareil perdu : il est déconnecté tout de suite.')}<div id="appareils-panel"></div></div>`, ordre('compte'))}
        ${visibles.includes('equipe') ? sec('equipe', `${rgCarte('p-equipe', info('set.equipe'))}<div id="equipe-panel"></div></div>`, ordre('equipe')) : ''}
        ${visibles.includes('abonnement') ? sec('abonnement', `${rgCarte('p-abonnement', info('set.abonnement'))}<div id="abonnement-panel"></div></div>`, ordre('abonnement')) : ''}
        ${sec('sauvegardes', `${exportVisible() ? `${rgCarte('p-mes-sauvegardes', info('data.mes-sauvegardes'))}<div id="mes-sauvegardes-panel"></div></div>${rgCarte('p-export', info('data.export'), 'Un seul fichier avec tout : pièces, clients, articles, écritures, réglages. Tu le gardes, ou tu le donnes à un autre logiciel.')}<div id="export-panel"></div></div>` : '<div class="panel"><p class="muted">Les sauvegardes et le téléchargement de toutes les données se règlent par le propriétaire ou un administrateur. Elles se font chaque nuit, pour toute l\'entreprise.</p></div>'}
          ${peutRevenir() ? `${rgCarte('p-revenir-import', info('imp.revenir'), 'Un fichier mal lu a rempli ton catalogue, tes clients ou tes achats ? Retire d\'un coup ce qu\'il a créé, puis refais l\'import.')}<div class="mt"><button type="button" class="btn" id="go-revenir">Voir mes imports</button></div></div>` : ''}
          ${bridge.quarantaine() ? `${rgCarte('p-quarantaine', '', 'Ce bloc n\'apparaît que s\'il y a quelque chose à décider.')}<div id="quarantaine-panel"></div></div>` : ''}`, ordre('sauvegardes'))}
        ${sec('confidentialite', `${equipeVisible() && bridge.accesSupport ? `${rgCarte('p-acces-support', info('set.accesSupport'), 'Pour t\'aider, l\'équipe peut ouvrir ton dossier, si tu le permets.')}<div id="acces-panel"></div></div>` : ''}
          ${rgCarte('p-ocr', info('ocr.ia'), 'Une photo de facture, même écrite à la main, se lit pour toi ; tu vérifies chaque case.')}<div id="ocr-panel"></div></div>
          ${equipeVisible() ? `${rgCarte('p-services')}<div id="services-panel"></div></div>` : ''}`, ordre('confidentialite'))}
        ${sec('modules', regPageModules(), ordre('modules'))}
        ${sec('affichage', regPageAffichage(c), ordre('affichage'))}
        ${sec('aide', regPageAide(), ordre('aide'))}
        </div>
        <div class="save-bar" id="save-bar" hidden>
          <span>Modifications non enregistrées<small>Elles valent pour tes prochaines pièces.</small></span>
          <button type="button" class="btn" id="cancel-set">Abandonner</button>
          <button type="button" class="btn btn-primary" id="save">Enregistrer</button>
        </div>
        </div></div></div>`;
    const rg = $('#rg');

    // --- l'accueil : ce qui reste à faire, et une carte par page, qui dit son état
    const dessinerAccueil = () => {
      const co = { ...company() };
      const gestes = regGestes(co), aFaire = gestes.filter(g => !g.fait), fait = gestes.length - aFaire.length;
      const r = 26, tour = 2 * Math.PI * r, part = gestes.length ? fait / gestes.length : 1;
      // (1.390.481) Qui ne règle pas l'entreprise ne lit pas « Encore 1 geste et tout est réglé » : ce geste n'est pas le sien.
      $('#rg-acompl').innerHTML = lecture ? `<div class="acompl" data-lecture><span class="gi g3">${rgIc('user', 20)}</span><div>${bridge.lecture ? '<h2>Les réglages de ce client</h2><p class="ad">Ils se lisent, sans se changer d\'ici : c\'est au propriétaire ou à un administrateur, dans son application.</p>' : '<h2>Ici, tu règles ce qui est à toi</h2><p class="ad">Ton compte, tes appareils, l\'affichage. Les réglages de l\'entreprise se lisent : le propriétaire ou un administrateur les change.</p>'}</div></div>` : `<div class="acompl"><svg class="anneau" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="7"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--menthe)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(tour * part).toFixed(1)} ${tour.toFixed(1)}" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle" fill="#fff" font-family="Bricolage Grotesque Variable,sans-serif" font-weight="700" font-size="16">${fait}/${gestes.length}</text></svg>
        <div><h2>${aFaire.length ? `Encore ${pl(aFaire.length, 'geste')} et tout est réglé` : 'Tout est réglé'}</h2><p class="ad">${aFaire.length ? 'Calculé sur ta fiche : ce qui est fait disparaît de lui-même.' : 'Ta fiche, ta facture et ton comptable sont en place.'}</p></div>
        ${aFaire.length ? `<ul>${aFaire.slice(0, 3).map((g, k) => `<li><span>${h(g.texte)}</span><button type="button" class="btn${k === 0 ? ' p' : ''}" data-rg-vers="${h(g.vers)}">${h(g.bouton)}</button></li>`).join('')}</ul>${aFaire.length > 3 ? `<p class="ad" id="rg-afaire-reste">Et ${pl(aFaire.length - 3, 'autre geste')} après ceux-ci : chacun se fait dans sa carte, plus bas.</p>` : ''}` : ''}</div>`;
      $('#rg-groupes').innerHTML = REG_GROUPES.map(g => {
        const ps = g.pages.filter(p => visibles.includes(p));
        return ps.length ? `<div class="grp"><h2><i class="${g.c}"></i>${h(g.titre)}</h2><div class="cartes">${ps.map(p => { const e = regEtat(p, co); return `<button type="button" class="cr" data-rg-page="${p}"><span class="gi ${g.c}">${rgIc(REG_PAGES[p].ic, 20)}</span><span><b>${h(regTitre(p))}</b><span class="cv${e.att && !lecture ? ' att' : ''}">${h(e.t)}</span></span></button>`; }).join('')}</div></div>` : '';
      }).join('');
      $$('[data-rg-vers]', rg).forEach(b => b.onclick = () => amenerChamp(b.dataset.rgVers));
      $$('#rg-groupes [data-rg-page]', rg).forEach(b => b.onclick = () => ouvrirPage(b.dataset.rgPage));
    };

    // --- les pages : une seule se montre ; l'adresse la nomme (#/parametres/modele), le titre du téléphone aussi
    const ouvrirPage = (id, garder) => {
      id = regPageDe(id);
      settingsTab = id;
      $$('#set-tabs [data-tab]', rg).forEach(b => { const ici = b.dataset.tab === id; b.classList.toggle('active', ici); b.setAttribute('aria-selected', String(ici)); });
      $$('#rg [data-pane]').forEach(p => { p.hidden = p.dataset.pane !== id; });
      rg.classList.toggle('large', id === 'modele');
      // La tête commune : son contenu suit la page ; elle se range dans la colonne de « Modèle de facture » (l'aperçu à
      // côté), sinon en haut. L'élément reste le même : « Guide-moi », posé dedans, le suit.
      const tt = $('#rg-tete'), place = id === 'modele' ? $('#rg-tete-modele') : null;
      $$(':scope > :not(.guide-moi)', tt).forEach(x => x.remove());
      tt.insertAdjacentHTML('afterbegin', tete(id));
      if (place && tt.parentNode !== place) place.appendChild(tt);
      else if (!place && tt.parentNode !== $('#rg .rg-page')) $('#rg .rg-page').insertBefore(tt, $('#rg .rg-page').firstChild);
      $$('[data-rg-page]', tt).forEach(b => b.onclick = e => { e.preventDefault(); ouvrirPage(b.dataset.rgPage); });
      // « Guide-moi » posé tout de suite, pas après coup par l'observateur : la page ne glisse pas sous les yeux.
      poserGuideMoi();
      const lec = $('#rg-lecture'); if (lec) lec.hidden = id === 'accueil' || !['entreprise', 'modele', 'regles', 'efacture', 'caisse', 'emails', 'comptable'].includes(id);
      $('#rg-tt').textContent = id === 'accueil' ? 'Réglages' : regTitre(id);
      $('#rg-retour').hidden = id === 'accueil';
      const voulu = '#/parametres' + (id === 'accueil' ? '' : '/' + id);
      if (location.hash !== voulu) { try { history.replaceState(history.state, '', voulu); } catch (_) { /* une adresse qui ne se réécrit pas */ } currentHash = voulu; }
      if (id === 'accueil') dessinerAccueil();
      if (id === 'modele') apercu();
      if (!garder) { $('#view').scrollTop = 0; try { window.scrollTo(0, 0); } catch (_) { /* rien à remonter */ } }
    };
    $$('#set-tabs [data-tab]', rg).forEach(b => b.onclick = () => { settingsFocus = ''; ouvrirPage(b.dataset.tab); });
    $$('[data-rg-page]', rg).forEach(b => b.onclick = e => { e.preventDefault(); ouvrirPage(b.dataset.rgPage); });
    $('#rg-retour').onclick = () => ouvrirPage('accueil');
    if ($('#go-revenir')) $('#go-revenir').onclick = () => revenirSurImport();

    // --- amener un panneau (et un champ) : LA porte des liens d'ailleurs, de la recherche et des renvois internes
    const montrer = pid => {
      const cible = document.getElementById(pid);
      if (!cible || !rg.contains(cible)) return false;
      const s = cible.closest('[data-pane]');
      if (s && s.dataset.pane !== settingsTab) ouvrirPage(s.dataset.pane, true);
      const repli = cible.closest('details'); if (repli) repli.open = true;
      try { cible.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { /* rien à faire défiler */ }
      // Un volet que dessine le serveur (le compte El Fatoora) arrive vide : il se remontre une fois dessiné, sans quoi sa
      // case restait sous l'écran, poussée par ce qui se dessine au-dessus.
      if (!cible.firstElementChild && typeof MutationObserver !== 'undefined') {
        const obs = new MutationObserver(() => { if (!cible.firstElementChild) return; obs.disconnect(); try { cible.scrollIntoView({ block: 'center' }); } catch (_) { /* rien à faire défiler */ } });
        obs.observe(cible, { childList: true });
        setTimeout(() => obs.disconnect(), 8000);
      }
      const carte = cible.classList.contains('panel') ? cible : cible.closest('.panel');
      if (carte) { carte.classList.add('flash'); setTimeout(() => carte.classList.remove('flash'), 2200); }
      return true;
    };
    const amenerChamp = spec => {
      const [vise, champ] = String(spec).split(':');
      if (vise === '#stats') { regVersObjectifs(); return; }
      // Un champ qui a changé de carte (la maquette du 14/12/2026) s'amène là où il vit maintenant.
      const ou = champ && $(`#pf [name="${champ}"]`), sa = ou && ou.closest('.panel[id]');
      montrer(sa ? sa.id : vise);
      // Le champ visé reçoit le curseur, et ce qu'il contient déjà est sélectionné (10.15.0, H7).
      if (champ) setTimeout(() => { const el = $(`#pf [name="${champ}"]`); if (el) { const d = el.closest('details'); if (d) d.open = true; el.focus(); if (el.value && typeof el.select === 'function') el.select(); } }, 80);
    };
    amenerDansParametres = (spec, tab) => { if (spec) amenerChamp(spec); else if (tab) ouvrirPage(tab); };
    $$('#rg [data-vers-champ]').forEach(b => b.onclick = () => amenerChamp(b.dataset.versChamp));

    // --- la recherche : les panneaux de la page (titres, libellés, prose, mots cachés), et les gestes qu'on tape
    const champQ = $('#set-q'), res = $('#set-res');
    let index = null, choix = 0;
    const lireIndex = () => {
      if (index) return index;
      const panneaux = Reglages.indexer(rg).filter(p => p.pane && p.pane !== 'accueil').map(p => ({ ...p, page: p.pane }));
      const gestes = REG_GESTES_CHERCHES.filter(([, pid]) => pid === '#stats' || panneaux.some(p => p.id === pid)).map(([titre, pid, mots]) => {
        const p = panneaux.find(x => x.id === pid);
        return { id: pid, page: p ? p.page : '', titre, champs: [], prose: '', aTitre: Reglages.sansAccents(titre + ' ' + mots), aChamps: Reglages.sansAccents(titre + ' ' + mots), aTout: Reglages.sansAccents(titre + ' ' + mots) };
      });
      index = [...gestes, ...panneaux];
      return index;
    };
    const chercher = () => {
      const brut = champQ.value.trim();
      res.hidden = !brut;
      if (!brut) { res.innerHTML = ''; return; }
      const mots = brut.toLowerCase().split(/\s+/).filter(m => m && !['le', 'la', 'les', 'de', 'des', 'du', 'mon', 'ma', 'mes', 'un', 'une', 'et', 'a', 'l', 'd'].includes(Reglages.sansAccents(m).replace(/['’]$/, '')));
      const cles = (mots.length ? mots : [brut.toLowerCase()]).map(Reglages.sansAccents);
      const trouves = lireIndex()
        .filter(p => cles.every(m => p.aTout.includes(m)))
        .map(p => ({ p, rang: cles.every(m => p.aTitre.includes(m)) ? 0 : cles.every(m => p.aChamps.includes(m)) ? 1 : 2 }))
        .sort((a, b) => a.rang - b.rang).slice(0, 8).map(x => x.p);
      choix = 0;
      res.innerHTML = trouves.length ? trouves.map((p, k) => {
        const stat = p.id === '#stats', g = stat ? null : regGroupeDe(p.page);
        return `<button type="button" class="re" role="option" aria-selected="${k === 0}" data-go="${h(p.id)}"><span class="gi ${stat ? 'g2' : g.c}">${rgIc(stat ? 'stat' : REG_PAGES[p.page].ic, 16)}</span><span><span class="rt">${Reglages.surligner(p.titre, mots.length ? mots : [brut])}</span><span class="rc">${stat ? 'Statistiques › Objectifs (hors des réglages)' : `${h(g.titre)} › ${h(regTitre(p.page))}`}</span></span><span class="ch">${rgIc('chd', 16)}</span></button>`;
      }).join('') : `<div class="rien">Rien pour « ${h(brut)} ». Essaie « logo », « timbre », « mot de passe », ou regarde dans <button type="button" class="lien" id="set-vers-aide">l'Aide</button>.</div>`;
      $$('[data-go]', res).forEach(b => b.onclick = () => { const id = b.dataset.go; champQ.value = ''; chercher(); amenerChamp(id); });
      if ($('#set-vers-aide', res)) $('#set-vers-aide', res).onclick = () => navigate('#/aide');
    };
    champQ.oninput = chercher;
    champQ.onkeydown = e => {
      const lignes = $$('[data-go]', res);
      if (e.key === 'Escape' && champQ.value) { e.stopPropagation(); champQ.value = ''; chercher(); return; }
      if (!lignes.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); choix = (choix + (e.key === 'ArrowDown' ? 1 : -1) + lignes.length) % lignes.length; lignes.forEach((b, k) => b.setAttribute('aria-selected', String(k === choix))); }
      else if (e.key === 'Enter') { e.preventDefault(); lignes[choix].click(); }
    };
    champQ.onblur = () => setTimeout(() => { if (document.activeElement && res.contains(document.activeElement)) return; res.hidden = true; }, 150);
    champQ.onfocus = () => { if (champQ.value.trim()) chercher(); };
    $$('[data-rg-sugg]', rg).forEach(b => b.onclick = () => { champQ.value = b.dataset.rgSugg; champQ.focus(); chercher(); });
    const allerChercher = () => { ouvrirPage('accueil'); setTimeout(() => { champQ.focus(); champQ.select(); }, 30); };
    $('#rg-chercher-nav').onclick = allerChercher;
    $('#rg-chercher-tel').onclick = allerChercher;
    regChercher = allerChercher;

    // --- la barre « Enregistrer » : elle n'apparaît que s'il y a quelque chose à enregistrer, et garde sa place ensuite
    let setDirty = false;
    const markSet = () => { if (setDirty) return; setDirty = true; const sb = $('#save-bar'); sb.classList.remove('save-bar-repos'); sb.hidden = false; degager(); };
    // (1.390.379) La barre reste en bas de l'écran : le champ qu'on remplit remonte au-dessus d'elle, jamais dessous.
    const degager = () => {
      const sb = $('#save-bar'), el = document.activeElement;
      if (!sb || sb.hidden || !el || !pf.contains(el) || sb.contains(el)) return;
      // Un bouton ou une coche qu'on presse à la souris ne bouge pas : la page partait entre l'appui et le relâchement, et le
      // clic se perdait. Un champ où l'on écrit, ou ce qu'on atteint au clavier, si.
      if (!el.matches(':focus-visible')) return;
      // Dessous aussi : la bande qui dépasse sous la barre ne montre pas un champ.
      const dessous = () => el.getBoundingClientRect().bottom - sb.getBoundingClientRect().top;
      if (dessous() <= 0) return;
      let page = el.parentElement;
      while (page && !(page.scrollHeight > page.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(page).overflowY))) page = page.parentElement;
      page = page || document.scrollingElement;
      // On avance, on remesure : l'écran est à l'échelle (90 %), et les navigateurs ne comptent pas tous un pixel pareil.
      for (let i = 0; i < 8 && dessous() > -12; i++) {
        const avant = page.scrollTop;
        page.scrollTo({ top: avant + Math.ceil(dessous() + 12), behavior: 'instant' });
        if (page.scrollTop === avant) break;
      }
    };
    const suivreManques = () => {
      const z = $('#set-manque-zone'); if (!z || !(z.firstElementChild || z.dataset.frappe)) return;
      if (!z.dataset.frappe) { z.dataset.frappe = '1'; z.style.minHeight = `${z.offsetHeight}px`; }
      z.innerHTML = regBandeauManques(C.companyGaps(coChoisie()), true);
    };
    const pf = $('#pf');
    pf.addEventListener('input', markSet);
    pf.addEventListener('change', markSet);
    pf.addEventListener('input', suivreManques);
    // L'IBAN se calcule sur le RIB, pendant la frappe : rien à taper, rien à se tromper.
    const majIban = () => { const z = $('#rg-iban'), el = $('#pf [name="rib"]'); if (!z || !el) return; const v = C.ibanDe(el.value); z.textContent = v || 'il se calcule sur ton RIB'; z.classList.toggle('muted', !v); $('#rg-iban-copier').disabled = !v; };
    pf.addEventListener('input', majIban); majIban();
    $('#rg-iban-copier').onclick = async () => { try { await navigator.clipboard.writeText($('#rg-iban').textContent.replace(/\s/g, '')); toast('IBAN copié'); } catch (_) { toast('Copie impossible : sélectionne l\'IBAN et copie-le à la main', true); } };
    pf.addEventListener('change', suivreManques);
    pf.addEventListener('focusin', () => degager());
    pf.addEventListener('input', () => degager());
    pf.addEventListener('submit', e => e.preventDefault());
    // Le timbre se règle dans la devise de l'entreprise : son unité suit la liste pendant qu'on la change (9.4.8).
    pf.addEventListener('change', e => {
      if (e.target && e.target.name === 'currency') { const u = $('#pf [data-unite-timbre]'); if (u) u.textContent = C.normCurrency(e.target.value); }
      if (e.target && /^(formeJuridique|name)$/.test(e.target.name)) { const z = $('#z-timbre-declare'); if (z) z.hidden = !C.timbreSurDeclaration(coChoisie()); }
      if (e.target && e.target.name === 'formeJuridique') { const d = $('#rg-plus'); if (d) { d.open = e.target.value === 'morale'; $('summary b', d).textContent = e.target.value === 'morale' ? 'Parce que ton entreprise est une société' : 'Plus d\'informations'; } }
    });

    // --- la numérotation (10.14.0) : la prochaine pièce se lit PENDANT la frappe, par la même fonction que l'enregistrement
    const anneeNum = C.today().slice(0, 4);
    const numEssai = el => C.poserNumerotation({ documents: data.documents, counters: { ...data.counters } }, el.dataset.num, anneeNum, el.value);
    const majNumerotation = () => {
      let motif = '';
      $$('#pf [data-num]').forEach(el => {
        const r = numEssai(el);
        if (r.ok) { $(`#pf [data-num-prochaine="${el.dataset.num}"]`).textContent = r.etat.prochaine; el.classList.remove('champ-doute'); }
        else { el.classList.add('champ-doute'); if (!motif) motif = `${el.dataset.nom} : ${/^[A-ZÀ-Ý][a-zà-ÿ]/.test(r.motif) ? r.motif[0].toLowerCase() + r.motif.slice(1) : r.motif}`; }
      });
      $('#num-motif').textContent = motif;
    };
    $$('#pf [data-num]').forEach(el => el.addEventListener('input', () => { majNumerotation(); markSet(); }));

    const applySettings = () => {
      if (!peutEcrireDossier('company')) { toast('Ton rôle ne permet pas de modifier les réglages de l\'entreprise : ils se règlent par le propriétaire ou un administrateur. Rien n\'a été enregistré.', true); return false; }
      // La numérotation d'abord : un refus n'écrit RIEN du reste — le contrôle passe avant l'écriture (6.0.0).
      const nums = $$('#pf [data-num]').filter(el => el.value.trim() !== (el.dataset.avant || ''));
      for (const el of nums) { const r = numEssai(el); if (!r.ok) { montrer('p-numerotation'); refus(el, r.motif); return false; } }
      nums.forEach(el => { C.poserNumerotation(data, el.dataset.num, anneeNum, el.value); el.dataset.avant = el.value.trim(); });
      const v = formValues($('#pf'));
      // (plateforme, 1.87.13) Un matricule mal formé se refuse ici comme dans « Compléter ma fiche ». Le champ refusé se MONTRE.
      const mfEl = $('#pf [name="matricule"]');
      if (mfEl && String(v.matricule || '').trim() && !C.matriculeBienForme(v.matricule)) {
        montrer('p-identite');
        refus(mfEl, `« ${String(v.matricule).trim()} » n'a pas la forme d'un matricule fiscal : sept chiffres, une lettre (jamais I, O ni U), puis code TVA, catégorie et établissement (1234567A/A/M/000), tels qu'ils figurent sur ta carte d'identification fiscale.`);
        return false;
      }
      // (1.387.75, issue 14 ENTSOCLE-7) Une adresse e-mail mal formée se refuse avant l'écriture ; un champ vide reste permis.
      const emEl = $('#pf [name="email"]'), emFaute = emEl && VERIFS.email(String(v.email || '').trim());
      if (emFaute) { montrer('p-identite'); refus(emEl, emFaute.raison); return false; }
      const telEl = $('#pf [name="phone"]');
      if (telEl && telephoneRefuse(v.phone)) { montrer('p-identite'); refus(telEl, telephoneRefuse(v.phone)); return false; }
      // (1.387.29, issue 16, constat 18) Un nombre sous son minimum se refuse ici, avant d'écrire. Le champ refusé se MONTRE.
      for (const el of $$('#pf input[type=number]:not([disabled])')) {
        if (el.validity && el.validity.badInput) { montrer(el.closest('.panel').id); refus(el, 'Ce nombre ne se lit pas : retape-le avec des chiffres (la virgule ou le point pour les décimales).'); return false; }
        if (el.value.trim() !== '' && el.min !== '' && Number(el.value) < Number(el.min)) { montrer(el.closest('.panel').id); refus(el, `Ce nombre ne peut pas être inférieur à ${String(el.min).replace('.', ',')} : un montant ou un délai négatif n'a pas de sens ici. Corrige-le, ou vide la case pour revenir à la valeur proposée.`); return false; }
      }
      const exosCo = lireAttestationRS(data.company, v, $('#pf'));
      if (!exosCo) { montrer('p-regime'); return false; }
      // Le taux des nouvelles lignes d'une entreprise qui ne facture pas de TVA est AFFICHÉ à 0 %, grisé : le ranger
      // écraserait son vrai taux (10.14.0).
      if (!C.assujettiTVA({ ...data.company, ...v })) delete v.defaultVatRate;
      const et = {}, eten = {};
      Object.keys(v).forEach(k => { const m = k.match(/^(et|eten)_(\w+)_(subject|body)$/); if (m) { const bag = m[1] === 'et' ? et : eten; bag[m[2]] = bag[m[2]] || {}; bag[m[2]][m[3]] = v[k]; delete v[k]; } });
      // L'habit de l'imprimé (maquette du 14/12/2026) : des choix fermés, relus ici ; absents, la facture d'avant.
      if (v.modeleFacture !== undefined && !REG_MODELES.some(m => m[0] === v.modeleFacture)) v.modeleFacture = 'moderne';
      if (v.policeFacture !== undefined && !REG_POLICES.some(m => m[0] === v.policeFacture)) v.policeFacture = 'nette';
      if (v.masquerColonneRemise !== undefined) v.masquerColonneRemise = v.masquerColonneRemise === '1';
      if (v.bic !== undefined) v.bic = String(v.bic || '').replace(/\s/g, '').toUpperCase();
      const regimeAvant = C.regimeOf(data.company);
      Object.assign(data.company, v, { emailTemplates: et, emailTemplatesEn: eten, exonerationsRS: exosCo });
      // Un champ `type=number` vidé rend la CHAÎNE VIDE, pas zéro : chaque réglage retombe sur sa valeur qui ne fait rien.
      data.company.defaultWithholdingRate = Number(data.company.defaultWithholdingRate) || 0;
      data.company.stampFee = Math.max(0, Number(data.company.stampFee) || 0);
      data.company.currency = C.normCurrency(data.company.currency);
      // 0 est un délai (« à réception ») : seule une case VIDE reprend les 30 jours (10.12.0).
      data.company.quoteValidityDays = C.delaiJours(data.company.quoteValidityDays, 30);
      data.company.paymentTermsDays = C.delaiJours(data.company.paymentTermsDays, 30);
      data.company.withholdingThreshold = Math.max(0, Number(data.company.withholdingThreshold) || 0);
      data.company.caisseLargeur = Number(data.company.caisseLargeur) === 58 ? 58 : 80;
      data.company.remiseCaisseAuDela = Math.min(100, Math.max(0, Number(data.company.remiseCaisseAuDela) || 0));
      // (1.390.397) L'écart qui fait recompter : vide, la valeur proposée ; zéro, jamais.
      { const des = data.company.caisseRecompterDes; data.company.caisseRecompterDes = des == null || des === '' ? '' : Math.max(0, C.round3(Number(des) || 0)); }
      // (1.390.378) La fidélité : un chiffre vidé ou nul reprend la règle de départ (1 point par dinar, 100 points, 5 DT).
      if (data.company.fideliteActive !== undefined) {
        data.company.fideliteActive = data.company.fideliteActive === true;
        data.company.fideliteParDinar = Number(data.company.fideliteParDinar) > 0 ? Number(data.company.fideliteParDinar) : 1;
        data.company.fideliteSeuil = Math.max(1, Math.round(Number(data.company.fideliteSeuil) || 100));
        data.company.fideliteValeur = Number(data.company.fideliteValeur) > 0 ? C.round3(Number(data.company.fideliteValeur)) : 5;
      }
      data.company.encoursAccord = data.company.encoursAccord === true;
      data.company.remiseAccordAuDela = Math.min(100, Math.max(0, Number(data.company.remiseAccordAuDela) || 0));
      data.company.commandeAccordAuDela = Math.max(0, Number(data.company.commandeAccordAuDela) || 0);
      save(true); applyTheme(); $('#brand-company').textContent = data.company.name || 'Ton entreprise';
      // La licence est attachée au matricule fiscal : une fiche société modifiée se revérifie.
      rafraichirLicence().then(() => { redessinerBarre(); });
      // (1.327.0) Enregistré, la barre se tait mais garde sa place : rien ne remonte sous la souris.
      setDirty = false; $('#save-bar').classList.add('save-bar-repos');
      // (01/01/2027) Ce qui vient de s'enregistrer n'est plus une saisie : si l'autre poste a changé la même fiche, la page se relit (docs/hors-ligne.md, H18).
      casesDe(pf).forEach(x => { x.defaultValue = x.value; });
      const zm = $('#set-manque-zone'); if (zm) { delete zm.dataset.frappe; zm.style.minHeight = ''; }
      if ($('#set-manque-zone')) $('#set-manque-zone').innerHTML = regBandeauManques(C.companyGaps(company()));
      dessinerAchatsHorsRegime();
      $$('#set-tabs [data-tab]', rg).forEach(b => { const pt = $('.pt', b), att = b.dataset.tab !== 'accueil' && regEtat(b.dataset.tab, company()).att; if (pt && !att) pt.remove(); });
      const regimeApres = C.regimeOf(data.company);
      if ($('#regime-note')) $('#regime-note').innerHTML = noteRegime(data.company);
      if (regimeApres.id !== regimeAvant.id && peutEcrireAuCabinet()) {
        toastUndo(`Régime enregistré : ${regimeApres.label}. Ton cabinet fait tes déclarations.`,
          () => ecrireAuComptable(`Bonjour, j'ai changé mon régime fiscal dans SkanFact le ${C.fmtDate(C.today())} : « ${regimeApres.label} » (avant : « ${regimeAvant.label} »). Mes prochaines factures suivent ce régime. Est-ce juste pour mes déclarations ?`),
          'Le dire à mon comptable');
        return 'dit';   // le message passager est posé : « Réglages enregistrés » ne le remplace pas
      }
      return true;
    };

    // Le régime choisi se lit tout de suite, AVANT d'enregistrer (9.4.2) : la phrase qui dit ce qu'il fait, et le taux des
    // nouvelles lignes, grisé quand il ne facture pas de TVA.
    $$('#pf input[name=taxRegime]').forEach(r => r.addEventListener('change', () => {
      const co = regimeChoisi();
      if ($('#regime-note')) $('#regime-note').innerHTML = noteRegime(co) + noteRegimeCabinet(co);
      const sansTva = !C.assujettiTVA(co);
      $$('#pf input[name=defaultVatRate]').forEach(x => { x.disabled = sansTva || lecture; x.checked = Number(x.value) === C.defaultVat(co); });
      dessinerCatalogueSansTva(); dessinerSourcesSansTva(); dessinerAchatsHorsRegime(); majColonneTva();
    }));
    $$('#pf input[name=defaultVatRate]').forEach(r => r.addEventListener('change', () => {
      if ($('#regime-note')) $('#regime-note').innerHTML = noteRegime(regimeChoisi()) + noteRegimeCabinet(regimeChoisi());
      dessinerCatalogueSansTva(); dessinerSourcesSansTva();
    }));
    dessinerCatalogueSansTva(); dessinerSourcesSansTva();
    dessinerAchatsHorsRegime();

    // --- le modèle de facture : chaque choix se voit tout de suite sur la prochaine facture
    let typeApercu = 'facture', langueApercu = '', minuteur = null;
    const montrerType = t => { typeApercu = t; $$('[data-rg-type]', rg).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.rgType === t))); };
    const coChoisie = () => {
      const v = formValues($('#pf'));
      const co = { ...company() };
      ['name', 'address', 'phone', 'email', 'website', 'matricule', 'rc', 'capital', 'tagline', 'bank', 'rib', 'bic', 'paymentTerms', 'paymentTermsEn', 'quoteTerms', 'quoteTermsEn', 'footer', 'taglineEn', 'footerEn', 'defaultLang', 'logo', 'stampImage', 'signatureImage', 'poseCachet', 'accentColor', 'primaryColor', 'modeleFacture', 'policeFacture', 'logoPosition', 'taxRegime', 'currency', 'formeJuridique', 'autorisationTimbre'].forEach(k => { if (v[k] !== undefined) co[k] = v[k]; });
      if (v.logoPorteNom !== undefined) co.logoPorteNom = v.logoPorteNom === true;
      if (v.masquerColonneRemise !== undefined) co.masquerColonneRemise = v.masquerColonneRemise === '1';
      if (v.defaultVatRate !== undefined) co.defaultVatRate = String(v.defaultVatRate);
      if (v.stampFee !== undefined && v.stampFee !== '') co.stampFee = Number(v.stampFee) || 0;
      return co;
    };
    // La feuille entière, à la largeur du cadre (la vignette du téléphone est une page A4 réduite par sa feuille de style).
    // (1.390.379) La feuille suivante se dessine à côté, cachée, et ne prend la place de l'autre qu'une fois prête (mise en page
    // et polices) : l'aperçu devenait tout blanc à chaque choix. Un choix de plus pendant ce temps remplace celle qui attend.
    const poserApercu = (f, co, ex, zoom) => {
      if (!f) return;
      const z = zoom || Math.max(0.2, Math.floor(((f.clientWidth || 600) - 2) / 794 * 1000) / 1000);
      const html = C.documentHtml(ex.doc, ex.client, co, { preview: true, stampText: stampFor(ex.doc), zoom: z });
      // La marge grise autour de la feuille la rendait plus haute que son cadre : une barre verticale, qui prenait sa largeur, et
      // une barre horizontale avec elle. La feuille remplit le cadre ; à deux pages, elle laisse la place de la barre verticale.
      const finir = g => {
        const d = g.contentDocument; if (!d || !d.body) return;
        if (!zoom) d.body.style.padding = '0';
        try { mettreEnPage(d); } catch (_) { /* aperçu indisponible */ }
        if (!zoom) ajusterAuCadre(d);
      };
      if (!f.srcdoc) { f.onload = () => finir(f); f.srcdoc = html; return; }
      const g = f.cloneNode(false), place = f.parentNode;
      $$('iframe[data-attend]', place).forEach(x => x.remove());
      g.removeAttribute('id'); g.removeAttribute('srcdoc'); g.dataset.attend = '1'; g.setAttribute('aria-hidden', 'true');
      g.onload = async () => {
        finir(g);
        try { await Promise.race([g.contentDocument.fonts.ready, new Promise(r => setTimeout(r, 800))]); } catch (_) { /* sans polices à attendre */ }
        if (!g.isConnected || !f.isConnected) return;
        const haut = f.contentWindow ? f.contentWindow.scrollY : 0;
        if (haut && g.contentWindow) g.contentWindow.scrollTo(0, haut);
        g.id = f.id; g.removeAttribute('data-attend'); g.removeAttribute('aria-hidden');
        f.remove();
      };
      g.srcdoc = html;
      place.appendChild(g);
    };
    const pieceApercu = co => regPieceApercu(langueApercu ? { ...co, defaultLang: langueApercu } : co, typeApercu);
    const apercu = () => {
      clearTimeout(minuteur);
      minuteur = setTimeout(() => {
        if (settingsTab !== 'modele') return;
        const co = coChoisie(), ex = pieceApercu(co);
        const f = $('#rg-apercu');
        if (f && f.offsetParent) poserApercu(f, co, ex);
        const mini = $('#rg-apercu-mini');
        if (mini && mini.offsetParent) poserApercu(mini, co, ex, 1);
        // Une couleur trop claire se DIT avant d'enregistrer, jamais après (9.4.2) — et ne s'interdit pas.
        const alertes = C.lisibiliteMarque(co), a = alertes.find(x => x.champ === 'accentColor') || alertes.find(x => x.champ === 'primaryColor');
        $('#rg-contraste').innerHTML = a ? `<div class="prev">${rgIc('alerte', 18)}<div><b>${h(a.court)}</b><br>${h(a.texte)}</div></div>` : '';
        $('#rg-apercu-t').textContent = `Aperçu de ${typeApercu === 'devis' ? 'ton prochain devis' : 'ta prochaine facture'}${ex.doc.lang === 'en' ? ', en anglais' : ''}`;
      }, 120);
    };
    // (1.390.455) L'aperçu montre la pièce qui porte le texte qu'on écrit : les conditions d'un devis sur le devis, un texte en
    // anglais sur la pièce en anglais. Sans cela, on écrivait et rien ne bougeait à droite.
    pf.addEventListener('focusin', e => {
      const n = (e.target && e.target.name) || '';
      if (settingsTab !== 'modele' || !/^(tagline|paymentTerms|quoteTerms|footer)(En)?$/.test(n)) return;
      const type = /^quoteTerms/.test(n) ? 'devis' : /^paymentTerms/.test(n) ? 'facture' : typeApercu, langue = /En$/.test(n) ? 'en' : 'fr';
      const avant = typeApercu + (langueApercu || (coChoisie().defaultLang === 'en' ? 'en' : 'fr'));
      langueApercu = langue; montrerType(type);
      if (type + langue !== avant) apercu();
    });
    $$('#rg input[name="defaultLang"]').forEach(x => x.addEventListener('change', () => { langueApercu = ''; }));
    pf.addEventListener('input', () => { if (settingsTab === 'modele') apercu(); });
    pf.addEventListener('change', () => { if (settingsTab === 'modele') apercu(); });
    window.addEventListener('resize', apercu);
    // La place de la feuille change aussi sans que la fenêtre change (la colonne de gauche s'allonge, la page prend sa barre) :
    // une feuille restée à l'ancienne largeur prenait une barre horizontale.
    const cadre = $('#rg .feuille');
    if (cadre && window.ResizeObserver) { let l = 0; new ResizeObserver(() => { const n = cadre.clientWidth; if (n && n !== l) { if (l) apercu(); l = n; } }).observe(cadre); }
    // Un champ caché ne dit rien quand on le change : le changement se dit au formulaire, qui allume la barre et l'aperçu.
    const poserCache = (nom, valeur) => { const el = $(`#pf input[name="${nom}"]`); if (!el || lecture) return; el.value = valeur; el.dispatchEvent(new Event('change', { bubbles: true })); };
    $$('[data-rg-champ]', rg).forEach(b => b.onclick = () => {
      if (lecture) return;
      $$(`[data-rg-champ="${b.dataset.rgChamp}"]`, rg).forEach(x => x.setAttribute('aria-checked', String(x === b)));
      poserCache(b.dataset.rgChamp, b.dataset.v);
    });
    const poserTeinte = (k, hex) => {
      $$(`[data-rg-teinte="${k}"]`, rg).forEach(x => x.setAttribute('aria-checked', String(x.dataset.v === hex.toLowerCase())));
      poserCache(k, hex.toLowerCase());
    };
    $$('[data-rg-teinte]', rg).forEach(b => b.onclick = () => { if (!lecture) poserTeinte(b.dataset.rgTeinte, b.dataset.v); });
    if ($('#rg-accent')) $('#rg-accent').oninput = e => { e.stopPropagation(); poserTeinte('accentColor', e.target.value); };
    if ($('#rg-encre-libre')) $('#rg-encre-libre').oninput = e => { e.stopPropagation(); poserTeinte('primaryColor', e.target.value); };
    const poserImage = (k, src) => {
      poserCache(k, src || '');
      const o = RG_IMAGES[k];
      $(`#${o.id}-vue`).innerHTML = src ? `<img src="${h(src)}" alt="${o.alt}">` : rgIc('depot', 24);
      $(`#${o.id}-dit`).textContent = src ? o.oui : o.non;
      $(`#${o.id}-rm`).hidden = !src;
      $(`#${o.id} span`).textContent = src ? 'Changer' : 'Choisir une image';
      if (k === 'logo') $('#rg-logo-plus').hidden = !src;
      $$(`[data-rg-ill="${k}"]`, rg).forEach(x => { if (src) x.src = src; else x.removeAttribute('src'); });
      $('#rg-poses').hidden = !['stampImage', 'signatureImage'].every(n => $(`#pf input[name="${n}"]`).value);
    };
    // Un cachet et une signature se prennent en photo sur du papier : le papier s'enlève, l'encre reste (plateforme/convertir.js).
    const choisirImage = async k => {
      if (lecture) return;
      try {
        const l = await bridge.pickLogo({ encre: k !== 'logo' });
        if (!l) return;
        poserImage(k, l);
        // Une image posée avant la 1.390.455 pesait jusqu'à 1 Mo : à côté d'une deuxième, la fiche ne partait plus. Elle s'allège.
        for (const n of Object.keys(RG_IMAGES)) {
          const v = $(`#pf input[name="${n}"]`).value;
          if (v.length > 300000) poserImage(n, await bridge.pickLogo({ src: v }));
        }
      } catch (e) { toast(plainError(e), true); }
    };
    if ($('#rg-logo')) Object.keys(RG_IMAGES).forEach(k => {
      $(`#${RG_IMAGES[k].id}`).onclick = () => choisirImage(k);
      $(`#${RG_IMAGES[k].id}-rm`).onclick = () => poserImage(k, '');
    });
    // Les colonnes : la remise se cache (elle s'écrit alors sous la désignation) ; la TVA reste tant qu'on la facture.
    const majColonneTva = () => {
      const sw = $('#rg [data-rg-colonne="tva"]'); if (!sw) return;
      const tva = C.assujettiTVA(regimeChoisi());
      sw.checked = tva; sw.disabled = !tva;
      $('#rg-col-tva .od').textContent = tva ? 'Le taux de chaque ligne.' : 'Sans objet : ton entreprise ne facture pas de TVA, la mention s\'imprime à la place.';
    };
    majColonneTva();
    if ($('#rg [data-rg-colonne="remise"]')) $('#rg [data-rg-colonne="remise"]').onchange = e => { e.stopPropagation(); poserCache('masquerColonneRemise', e.target.checked ? '' : '1'); };
    if ($('#rg [data-rg-colonne="tva"]')) $('#rg [data-rg-colonne="tva"]').onchange = e => {
      e.stopPropagation();
      if (e.target.checked) { $('#rg-col-refus').innerHTML = ''; return; }
      // Un refus dit quoi, pourquoi, et le bouton qui débloque ; la case revient où elle était.
      e.target.checked = true;
      $('#rg-col-refus').innerHTML = `<div class="refus" role="alert">${rgIc('refus', 20)}<div><b>Refusé : la colonne TVA reste sur tes factures.</b><p>Pourquoi : ton entreprise est au régime réel, chaque ligne doit dire son taux (<em>À VÉRIFIER\u2060 avec ton comptable</em>).</p></div><div class="rg-act"><button type="button" class="btn btn-sm" data-vers-champ="p-regime">Voir mon régime fiscal</button><button type="button" class="btn btn-sm btn-ghost" id="rg-col-ok">Compris</button></div></div>`;
      $('#rg-col-refus [data-vers-champ]').onclick = () => { $('#rg-col-refus').innerHTML = ''; amenerChamp('p-regime'); };
      $('#rg-col-ok').onclick = () => { $('#rg-col-refus').innerHTML = ''; };
    };
    const etr = $('#rg [data-rg-etrangers]');
    if (etr) etr.onchange = e => { e.stopPropagation(); $('#rg-textes-en').hidden = !e.target.checked; };
    $$('[data-rg-type]', rg).forEach(b => b.onclick = () => { montrerType(b.dataset.rgType); apercu(); });
    const enGrand = () => {
      const co = coChoisie(), ex = pieceApercu(co);
      modal(`<h2>${typeApercu === 'devis' ? 'Ton prochain devis' : 'Ta prochaine facture'}</h2><p class="small muted">Sa mise en page, avec les choix pas encore enregistrés. Dans le PDF, le dessin des lettres peut changer un peu.</p><iframe id="rg-apercu-grand" title="Aperçu en grand" style="width:100%;height:70vh;border:0;border-radius:8px;background:#e9edf1"></iframe><div class="modal-actions"><button class="btn btn-primary" data-close>Fermer</button></div>`, layer => {
        const f = $('#rg-apercu-grand', layer);
        setTimeout(() => poserApercu(f, co, ex), 30);
      });
    };
    if ($('#rg-grand')) { $('#rg-grand').onclick = enGrand; $('#rg-grand-tel').onclick = enGrand; }

    // --- la caisse : le ticket suit la largeur, le timbre et le message
    const ticket = () => { const z = $('#rg-ticket'); if (z) z.innerHTML = regTicket({ ...company(), ...formValues($('#pf')) }); };
    if ($('#rg-ticket')) { ticket(); pf.addEventListener('input', ticket); pf.addEventListener('change', ticket); }

    // --- les e-mails : un modèle s'ouvre sur sa ligne ; les mots entre accolades s'insèrent au curseur
    $$('[data-rg-msg]', rg).forEach(b => b.onclick = () => {
      const ed = b.nextElementSibling, ouvrir = ed.hidden;
      ed.hidden = !ouvrir; b.setAttribute('aria-expanded', String(ouvrir)); b.textContent = ouvrir ? 'Fermer' : 'Modifier';
      b.classList.toggle('btn-ghost', ouvrir);
      if (ouvrir) { const t = $('input', ed); if (t) t.focus(); }
    });
    let dernierChampMsg = null;
    $$('.msg-ed input, .msg-ed textarea', rg).forEach(el => el.addEventListener('focus', () => { dernierChampMsg = el; }));
    $$('[data-rg-var]', rg).forEach(b => b.onclick = () => {
      const el = (dernierChampMsg && b.closest('.msg-ed').contains(dernierChampMsg)) ? dernierChampMsg : $('textarea', b.closest('.msg-ed'));
      if (!el || el.disabled) return;
      const d = el.selectionStart ?? el.value.length, f = el.selectionEnd ?? el.value.length;
      el.value = el.value.slice(0, d) + b.dataset.rgVar + el.value.slice(f);
      el.focus(); el.selectionStart = el.selectionEnd = d + b.dataset.rgVar.length;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    $$('[data-rg-lang]', rg).forEach(b => b.onclick = () => {
      $$('[data-rg-lang]', rg).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      $$('[data-rg-msgs]', rg).forEach(x => { x.hidden = x.dataset.rgMsgs !== b.dataset.rgLang; });
    });

    // --- l'affichage : le thème et la taille du texte valent sur cet appareil, tout de suite, sans « Enregistrer »
    // (COLLAB-21) Le thème se range sur cet appareil : il ne part pas dans la fiche de l'entreprise.
    $$('[data-rg-theme]', rg).forEach(b => b.onclick = () => {
      try { localStorage.setItem('skanfact.theme_perso', b.dataset.rgTheme); } catch (_) { /* sans stockage : le défaut de l'entreprise */ }
      applyTheme();
      $$('[data-rg-theme]', rg).forEach(x => x.setAttribute('aria-checked', String(x === b)));
    });
    $$('[data-rg-densite]', rg).forEach(b => b.onclick = () => {
      window.SkanBarre.taille(b.dataset.rgDensite);
      $$('[data-rg-densite]', rg).forEach(x => x.setAttribute('aria-checked', String(x === b)));
    });

    // --- les modules du menu (l'ancienne page « Tous les modules », 7.0.0) : masquer ne supprime rien
    const dessinerModules = () => {
      const z = $('#rg section[data-pane="modules"]'); if (!z) return;
      z.innerHTML = regPageModules();
      lierModules();
    };
    const lierModules = () => {
      $$('#rg [data-mod]').forEach(cb => cb.onchange = async () => {
        const id = cb.dataset.mod, n = Number(cb.dataset.n) || 0;
        // Masquer un module qui contient quelque chose est légitime, mais mérite une phrase avant : rien n'est supprimé.
        if (!cb.checked && n) {
          const ok = await confirmDialog(`Retirer « ${C.moduleById(id).label} » du menu ?\n\nIl contient ${pl(n, 'élément')} : rien n'est supprimé et aucun calcul ne change. Ses pages restent atteignables par la recherche${auDoigt() ? '' : ` (${MOD}+K)`} et par leur adresse, et le module revient tout seul dans le menu le jour où tu y enregistres quelque chose de nouveau.`, 'Retirer du menu', false);
          if (!ok) { cb.checked = true; return; }
        }
        const liste = Array.isArray(company().modules) ? company().modules.slice() : C.MODULES.map(m => m.id);
        const i = liste.indexOf(id);
        if (cb.checked && i < 0) liste.push(id);
        if (!cb.checked && i >= 0) liste.splice(i, 1);
        company().modules = liste;
        save(); dessinerModules(); drawNav();
        // Le panneau se redessine : sans ce rappel, le focus retombait sur le corps de la page.
        const encore = $(`#rg [data-mod="${id}"]`); if (encore) encore.focus();
        // Où le module vient d'apparaître : une ligne du menu (et sa famille), ou l'onglet d'une page qui y est déjà.
        const pm = C.PAGES.filter(x => x.module === id && !x.horsMenu), directe = pm.find(x => !x.vueDe), vue = pm.find(x => x.vueDe && C.pageById(x.vueDe));
        const ou = directe ? `Affiché dans le menu${directe.famille ? ` : ${directe.titre}, dans « ${directe.famille} »` : ''}` : vue ? `Affiché : ${vue.titre} est dans ${C.pageById(vue.vueDe).titre}, onglet « ${vue.vueNom || vue.titre} »` : 'Affiché dans le menu';
        toast(cb.checked ? ou : 'Retiré du menu — rien n\'est supprimé, et la case reste là pour revenir en arrière');
      });
      $$('#rg [data-sousmod]').forEach(cb => cb.onchange = () => {
        poserSousModule(cb.dataset.sousmod, cb.checked);
        dessinerModules();
        toast(cb.checked ? 'Affiché dans la page Comptabilité' : 'Retiré — rien n\'est supprimé, et la case reste là');
      });
      $$('#rg [data-open]').forEach(b => b.onclick = () => { const p = C.PAGES.find(x => x.module === b.dataset.open && !x.horsMenu); if (p) navigate('#/' + p.id); });
      if ($('#mod-all')) $('#mod-all').onclick = () => { company().modules = null; save(); drawNav(); dessinerModules(); toast('Toutes les pages sont affichées'); };
    };
    lierModules();

    // (1.327.0) Les droits (grille A.6) : un rôle qui ne règle pas l'entreprise lit ses réglages sans les changer, et le
    // refus se dit AVANT le geste (9.4.2). Son compte, lui, reste à lui. Le serveur refuse de toute façon.
    if (lecture) {
      $$('#pf input, #pf select, #pf textarea').forEach(el => { el.disabled = true; });
      $$('#rg [data-rg-champ], #rg [data-rg-teinte], #rg-logo, #rg-cachet, #rg-signature, #rg-logo-rm, #rg-cachet-rm, #rg-signature-rm, #rg [data-rg-colonne], #rg [data-mod], #rg [data-sousmod], #mod-all').forEach(el => { el.disabled = true; });
    } else if (bridge.duSupport) {
      // (1.390.484) Le support travaille ici avec l'accord du client : ce qui l'engage (le compte où il est payé, son cachet, sa signature) se
      // change par lui seul. Dit avant le geste ; le serveur le refuse aussi.
      $$('#pf [name="bank"], #pf [name="rib"], #pf [name="bic"]').forEach(el => { el.readOnly = true; });
      $$('#p-cachet button').forEach(el => { el.disabled = true; });
      for (const [id, quoi] of [['p-banque', 'Le compte où ce client est payé se change par lui seul'], ['p-cachet', 'Le cachet et la signature de ce client se posent par lui seul']]) {
        const tete = $(`#${id} .carte-tete`);
        if (tete) tete.insertAdjacentHTML('afterend', `<p class="au-client" data-au-client><b>${quoi},</b> dans son application : le support ne le fait jamais à sa place.</p>`);
      }
    }
    setGuard({ dirty: () => setDirty, what: 'les réglages', save: applySettings, discard: applyTheme });
    $('#save').onclick = () => { if (applySettings() === true) toast('Réglages enregistrés'); };
    // « Abandonner » jetait sans un mot ce qui venait d'être tapé : il demande.
    $('#cancel-set').onclick = async () => {
      if (!await confirmDialog('Abandonner les modifications en cours des réglages ?\n\nCe qui vient d\'être saisi et pas encore enregistré sera perdu.', 'Abandonner', true)) return;
      setDirty = false; applyTheme(); render(true);
    };

    // --- les panneaux que dessinent les autres fichiers (le compte, l'équipe, l'abonnement, les sauvegardes…)
    // (1.390.179, DIR-10) Le mandat du cabinet ne se dessine qu'une fois, dans Comptabilité › Cabinet : ici, le chemin.
    if ($('#go-cabinet')) $('#go-cabinet').onclick = () => { comptaState.tab = 'cabinet'; navigate('#/compta'); };
    if ($('#quarantaine-panel')) bridge.dessinerQuarantaine($('#quarantaine-panel'));
    // (1.390.397) Ceux dont l'écran se charge à la demande attendent la page, pas un geste : rechargée pour l'un d'eux, elle les
    // redessine seule (plateforme/version-ecrans.js), sans demander de refaire ce que personne n'a fait.
    const aLOuverture = (id, dessiner) => {
      const el = $(id);
      if (!el) return;
      el.dataset.attentePage = '';
      void Promise.resolve(dessiner(el)).finally(() => { delete el.dataset.attentePage; });
    };
    if (pageReglageVisible('compte')) aLOuverture('#compte-panel', el => bridge.dessinerCompte(el, { modal, toast }));
    aLOuverture('#equipe-panel', el => bridge.dessinerEquipe(el, { modal, toast, confirmDialog, nom: company().name }));
    if (bridge.accesSupport && $('#acces-panel')) bridge.accesSupport.dessiner($('#acces-panel'), { toast: (t, erreur) => toast(t, erreur), nomDePage: p => PAGE_LABELS[p] || p });
    if ($('#abonnement-panel')) void Promise.resolve(bridge.dessinerAbonnement($('#abonnement-panel'), { ecrire: bridge.support ? () => ecrireAuSupport('question') : null })).then(() => regOffreConseillee($('#abonnement-panel')), () => {});
    if ($('#appareils-panel') && pageReglageVisible('compte')) void bridge.dessinerAppareils($('#appareils-panel'));
    if ($('#export-panel')) bridge.dessinerExport($('#export-panel'), { ecrire: bridge.support ? () => ecrireAuSupport('question', { sujet: 'Remettre en place ou effacer les données de l\'entreprise' }) : null });
    aLOuverture('#mes-sauvegardes-panel', el => bridge.dessinerSauvegardes(el, { modal, toast }));
    aLOuverture('#lien-mois-panel', dessinerLiensDuMois);
    if ($('#services-panel')) void bridge.dessinerServices($('#services-panel'));
    if ($('#volontaire-panel')) void bridge.dessinerVolontaire($('#volontaire-panel'));
    if ($('#paiement-panel')) void bridge.dessinerPaiement($('#paiement-panel'));
    if ($('#signataire-panel')) void bridge.dessinerSignataire($('#signataire-panel'));
    if ($('#ttn-panel')) void bridge.dessinerTtn($('#ttn-panel'));
    // Les trois étapes de la facture électronique suivent ce que le serveur dessine (signataire, compte El Fatoora).
    const efListe = $('#rg-ef-liste');
    if (efListe) {
      const majEf = () => { const t = regEtapesEf(company()); if (efListe.innerHTML !== t) efListe.innerHTML = t; };
      const obs = new MutationObserver(majEf);
      ['#signataire-panel', '#ttn-panel'].forEach(q => { const el = $(q); if (el) obs.observe(el, { childList: true, subtree: true }); });
      efListe.onclick = e => { const b = e.target.closest('[data-rg-vers]'); if (!b) return; amenerChamp(b.dataset.rgVers); setTimeout(() => { const ch = $(`#${b.dataset.rgVers} input:not([type=hidden])`); if (ch && !ch.closest('[hidden]')) ch.focus({ preventScroll: true }); }, 300); };
    }
    if (bridge.dessinerImprimante && $('#imprimante-panel')) void bridge.dessinerImprimante($('#imprimante-panel'));
    drawOcrPanel();
    // « Revoir l'assistant de démarrage » : un seul bouton, dans l'Aide ; il ne se montre qu'à qui règle l'entreprise.
    $$('#redo-setup').forEach(b => { b.onclick = rejouerAssistant; b.hidden = !peutEcrireDossier('company'); });
    $('#set-support').onclick = supportForm;
    $('#set-idee').onclick = ideeForm;
    $('#set-log').onclick = () => voirJournal(bridge.journalDeLEcran());
    $('#set-aide').onclick = () => navigate('#/aide');
    $('#set-raccourcis').onclick = () => { if (window.SkanBarre && window.SkanBarre.raccourcis) window.SkanBarre.raccourcis(); };
    $('#set-visite').onclick = () => { if (window.SkanBarre && window.SkanBarre.lancerVisite) window.SkanBarre.lancerVisite(1); };
    $('#set-visite').closest('.lig').hidden = !(window.SkanBarre && window.SkanBarre.lancerVisite) || !!(window.SkanBarre.telephone && window.SkanBarre.telephone());
    // (1.390.440) « Installer » ne se montre que là où il fait quelque chose (plateforme/installer.js, `poser`).
    $('#set-installer').onclick = () => { void window.SkanInstaller.installer(); };
    $('#set-installer').closest('.lig').dataset.installer = '';
    window.SkanInstaller.poser();
    $('#load-demo').onclick = loadDemo;

    ouvrirPage(page, true);
    if (settingsFocus) { const spec = settingsFocus; settingsFocus = ''; amenerChamp(spec); }
  };

  // Ctrl K, dans les réglages, cherche un réglage (la maquette : « Ctrl K écrit dans la colonne des réglages et dans le champ
  // de l'accueil ») ; ailleurs, la palette de toute l'application. Posée par la page, effacée en la quittant.
  let regChercher = null;
  window.addEventListener('hashchange', () => { if (routeOf(location.hash) !== 'parametres') { regChercher = null; settingsTab = 'accueil'; } });

  // L'offre conseillée (maquette : « Complet conseillée »), DITE seulement : aucun prix ni aucune offre ne change. Elle se
  // déduit de ce que l'entreprise fait déjà — des salariés payés, la comptabilité complète affichée.
  function regOffreConseillee(el) {
    if (!el) return;
    const salaries = (data.employees || []).length, livres = C.sousModuleOn(data, 'compta.livres');
    const raison = salaries ? `Tu paies ${pl(salaries, 'salarié')} : la paie y est comprise.` : livres ? 'Tu affiches la comptabilité complète : elle y est comprise.' : '';
    const poser = () => {
      const carte = el.querySelector('article.abo-offre[data-offre="complet"]');
      if (!raison || !carte || carte.classList.contains('courante') || carte.querySelector('.rg-conseil')) return;
      const tete = carte.querySelector('.abo-offre-tete');
      if (tete) tete.insertAdjacentHTML('beforeend', `<span class="abo-badge rg-conseil" title="${h(raison)}">Conseillée pour toi</span>`);
      // (1.390.391) À la suite de « pour qui », jamais une ligne de plus : les cartes partagent leurs lignes (abonnement.css), et
      // la liste de ce que l'offre comprend passait par-dessus « Choisir Complet à l'année ».
      const pour = carte.querySelector('.abo-pour');
      if (pour) pour.insertAdjacentHTML('beforeend', ` <span class="rg-conseil-raison">${h(raison)}</span>`);
    };
    poser();
    try { new MutationObserver(poser).observe(el, { childList: true, subtree: true }); } catch (_) { /* sans observateur : posée une fois */ }
  }

  // « Objectifs de chiffre d'affaires » : sortis des réglages (ils ne règlent aucun document), ils vivent aux Statistiques.
  function regVersObjectifs() {
    navigate('#/stats');
    let essais = 0;
    const attendre = () => { const b = $('#s-goal'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); } else if (++essais < 30) setTimeout(attendre, 100); };
    setTimeout(attendre, 50);
  }

  // L'ancienne page « Tous les modules » est la page Modules des réglages : son adresse y mène.
  routes.modules = () => { location.replace('#/parametres/modules'); };
