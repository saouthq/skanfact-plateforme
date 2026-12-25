// @ts-check
// Le pont du module Caisse, côté entreprise (docs/cadrage/17-rangement.md § 3.3 : ce qu'un module demande au pont s'écrit dans
// son dossier, assemblé à la suite du pont ; posé à la 1.390.369). L'imprimante de tickets et le tiroir de l'application de
// bureau : ses gestes s'ajoutent à `window.skanfact` seulement quand l'agent local est là.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  if (!w.skanfact) return;
  // (1.390.370 ; docs/caisse.md, « Les photos ») La photo d'un article : réduite ICI à un carré de 240 points (quelques Ko, au
  // lieu des 4 Mo d'un téléphone), puis déposée. Les tuiles les demandent par lots ; une photo lue se garde le temps de la page,
  // et sur « mon ordinateur » dans la réserve du navigateur : elle revient sans réseau.
  const COTE = 240;
  /** @type {Map<string, string>} */ const photosLues = new Map();
  const RESERVE = 'skanfact-photos';
  const reserve = async () => (w.SkanPoste?.garde?.() && 'caches' in window ? caches.open(RESERVE).catch(() => null) : null);
  /** @param {string} photo */
  const cleDePhoto = (photo) => new URL(`/photo-article/${photo}`, location.origin).href;
  w.skanfact.choisirPhotoArticle = () => new Promise((ok, ko) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp'; i.hidden = true;
    i.oncancel = () => { i.remove(); ok(null); };
    i.onchange = async () => {
      const f = i.files?.[0]; i.remove();
      if (!f) { ok(null); return; }
      try {
        const img = await createImageBitmap(f).catch(() => { throw new Error(`« ${f.name} » ne se lit pas comme une photo : choisis une image JPEG, PNG ou WebP.`); });
        const c = document.createElement('canvas'); c.width = COTE; c.height = COTE;
        const cote = Math.min(img.width, img.height), dessin = c.getContext('2d');
        if (!dessin) throw new Error('Ce navigateur ne sait pas réduire la photo.');
        // Un fond blanc : un détourage transparent deviendrait noir en JPEG.
        dessin.fillStyle = '#fff'; dessin.fillRect(0, 0, COTE, COTE);
        dessin.drawImage(img, (img.width - cote) / 2, (img.height - cote) / 2, cote, cote, 0, 0, COTE, COTE);
        const blob = await new Promise((fait) => c.toBlob(fait, 'image/jpeg', 0.82));
        const [fiche] = await w.skanfact.addAttachments('', [new File([/** @type {Blob} */ (blob)], 'photo-article.jpg', { type: 'image/jpeg' })]);
        photosLues.set(fiche.file, c.toDataURL('image/jpeg', 0.82));
        ok(fiche.file);
      } catch (e) { ko(e); }
    };
    document.body.append(i);
    i.click();
  });
  // Les photos de ces articles, par identifiant de photo ; celles qui ne viennent pas (sans réseau) manquent, sans erreur.
  w.skanfact.photosArticles = async (/** @type {{ id: string, photo?: string }[]} */ articles) => {
    const avec = articles.filter((a) => a.photo);
    let manquent = avec.filter((a) => !photosLues.has(String(a.photo)));
    const r = manquent.length ? await reserve() : null;
    if (r) {
      await Promise.all(manquent.map(async (a) => { const lue = await r.match(cleDePhoto(String(a.photo))).catch(() => null); if (lue) photosLues.set(String(a.photo), await lue.text()); }));
      manquent = manquent.filter((a) => !photosLues.has(String(a.photo)));
    }
    if (manquent.length) {
      const lues = await appel('GET', `/caisse/photos?articles=${manquent.map((a) => encodeURIComponent(a.id)).join(',')}`).catch(() => ({ photos: [] }));
      for (const l of lues.photos) {
        const adresse = `data:${l.type};base64,${l.contenu}`;
        photosLues.set(l.photo, adresse);
        if (r) void r.put(cleDePhoto(l.photo), new Response(adresse)).catch(() => undefined);
      }
    }
    return Object.fromEntries(avec.filter((a) => photosLues.has(String(a.photo))).map((a) => [a.photo, photosLues.get(String(a.photo))]));
  };
  /** @type {(methode: string, chemin: string, corps?: unknown) => Promise<any>} */
  const appel = (methode, chemin, corps) => w.Socle.porte('pont').appel(methode, chemin, corps);
  Object.assign(w.skanfact, {
    // (1.390.369) L'argent mis ou pris dans le tiroir, et le tiroir ouvert sans vente ; le relevé en cours de journée (X).
    mouvementTiroir: async (/** @type {any} */ o) => {
      const r = await appel('POST', '/caisse/tiroir', o);
      await w.skanfact.tenirMouvement(r.mouvement);
      // (1.390.399) Le même argent qu'un comptage avait déjà vu : l'écart que le serveur en a repris.
      if (r.suite) tenirLesMouvements(r.suite);
      return r;
    },
    releveX: async () => (await appel('GET', '/caisse/x')).x,
    // Les Z passés (brique 126), par pages : `avant`, la `suite` de la page précédente.
    listeZ: async (/** @type {string | undefined} */ avant) => appel('GET', `/caisse/z${avant ? `?avant=${encodeURIComponent(avant)}` : ''}`),
    // (1.390.399) Ceux d'un jour, dans l'ordre où ils se sont faits.
    zDuJour: async (/** @type {string} */ jour) => (await appel('GET', `/caisse/z?jour=${encodeURIComponent(jour)}`)).z.reverse(),
    responsables: async () => (await appel('GET', '/caisse/responsables')).responsables,
    poserCodeResponsable: async (/** @type {string} */ code) => appel('PUT', '/caisse/code-responsable', { code }),
    caissiers: async () => (await appel('GET', '/caisse/caissiers')).caissiers,
    poserCodeCaisse: async (/** @type {string} */ code) => appel('PUT', '/caisse/mon-code', { code }),
  });
  // (1.390.386 ; docs/caisse.md, « Une caisse ouverte suit le catalogue ») Ce qui a changé ailleurs dans ce que la caisse vend : le
  // catalogue, les listes de prix, les comptes, les clients. Lu depuis la dernière marque, un seul à la fois ; `neuve` : une lecture
  // qui commence maintenant (un code qu'on vient de scanner). `adopter` met à jour ce que la page tient, sans rechargement, et rend
  // le nombre d'objets changés : la caisse l'appelle quand elle peut (jamais une fiche ouverte). Un objet que CE poste a changé et
  // pas encore envoyé reste le sien : l'enregistrement le dira comme toujours.
  let marqueDuComptoir = '';
  /** @type {Promise<any> | null} */ let lectureDuComptoir = null;
  async function lireNouveautes() {
    const dossier = w.Socle.porte('pont').dossier, depuis = marqueDuComptoir || dossier.etat().marque;
    if (!depuis) return { adopter: () => 0, clients: false, magasin: undefined };
    const r = await appel('GET', `/caisse/nouveautes?depuis=${encodeURIComponent(depuis)}`);
    const adopter = () => {
      const data = w.__data;
      if (!data || dossier.etat().occupe) return -1;
      const cle = (/** @type {any} */ o) => `${o.collection}\u0000${o.cle}`;
      const connu = (/** @type {any} */ o) => { const v = dossier.vu(cle(o)); return v && v.revision === o.revision; };
      if (!r.retires.length && r.objets.every(connu)) { marqueDuComptoir = r.marque; return 0; }
      const ici = new Set(dossier.changes(data).filter((/** @type {any} */ c) => { const v = dossier.vu(cle(c)); return !v || c.contenu === null || JSON.stringify(c.contenu) !== v.json; }).map(cle));
      /** @type {Set<string>} */ const listes = new Set();
      let n = 0;
      const repris = new Set(r.objets.map(cle));
      for (const x of r.retires) {
        if (repris.has(cle(x)) || ici.has(cle(x)) || !dossier.vu(cle(x)) || !Array.isArray(data[x.collection])) continue;
        const i = data[x.collection].findIndex((/** @type {any} */ y) => y && y.id === x.cle);
        if (i >= 0) data[x.collection].splice(i, 1);
        dossier.oublier(cle(x)); n++;
      }
      for (const o of r.objets) {
        if (ici.has(cle(o)) || connu(o)) continue;
        const l = data[o.collection] = Array.isArray(data[o.collection]) ? data[o.collection] : [];
        const i = l.findIndex((/** @type {any} */ y) => y && y.id === o.cle), neuf = dossier.decoder(o.contenu);
        if (i >= 0) l[i] = neuf; else l.push(neuf);
        dossier.tenir(o.collection, o); listes.add(o.collection); n++;
      }
      // Dans l'ordre du serveur : sinon l'enregistrement suivant lui renverrait des rangs.
      const rang = (/** @type {string} */ c, /** @type {any} */ x) => { const v = dossier.vu(`${c}\u0000${x.id}`); return v && v.rang != null ? v.rang : Infinity; };
      for (const c of listes) data[c].sort((/** @type {any} */ a, /** @type {any} */ b) => (rang(c, a) === rang(c, b) ? 0 : rang(c, a) - rang(c, b)));
      // La marque n'avance qu'une fois tout adopté ; la copie du poste suit, pour une page rouverte sans réseau.
      if (!ici.size || !r.objets.some((/** @type {any} */ o) => ici.has(cle(o)))) marqueDuComptoir = r.marque;
      if (n) dossier.garder();
      return n;
    };
    return { adopter, clients: r.clients, magasin: r.magasin };
  }
  w.skanfact.nouveautesDeCaisse = async (/** @type {boolean | undefined} */ neuve) => {
    if (neuve && lectureDuComptoir) await lectureDuComptoir.catch(() => null);
    if (!lectureDuComptoir) lectureDuComptoir = lireNouveautes().finally(() => { lectureDuComptoir = null; });
    return lectureDuComptoir;
  };
  // (1.390.386, S23) Un ticket encaissé par quelqu'un d'autre, par son numéro entier. Qui lit les ventes le reçoit dans ses pièces (il
  // venait d'une autre caisse, depuis son ouverture) ; un caissier, à part : ce n'est pas une de ses ventes.
  w.skanfact.ticketParNumero = async (/** @type {string} */ numero) => {
    const r = await appel('GET', `/caisse/ticket?numero=${encodeURIComponent(numero)}`), dossier = w.Socle.porte('pont').dossier;
    const pieces = [r.ticket, ...r.avoirs], docs = pieces.map((/** @type {any} */ x) => dossier.decoder(x.contenu)), l = (w.__data || {}).documents;
    const siennes = !(w.skanfact.droitsDossier().cachees || []).includes('documents') && Array.isArray(l);
    if (siennes) pieces.forEach((/** @type {any} */ x, /** @type {number} */ i) => {
      const ici = l.findIndex((/** @type {any} */ y) => y && y.id === x.cle);
      dossier.tenir('documents', x);
      if (ici >= 0) l[ici] = docs[i]; else l.push(docs[i]);
    });
    // (1.390.392) Sa facture vient avec lui : dans les siennes, elle se tient comme les autres ; à quelqu'un d'autre, elle se lit d'ici.
    const facture = !r.facture ? null : siennes ? adopter('facturesDeTickets', r.facture) : dossier.decoder(r.facture.contenu);
    return { docs, qui: r.qui, caisse: r.caisse, siennes, facture };
  };
  // (1.390.386, S25) Le code d'un responsable présent, vérifié au moment où il approuve ; le geste l'envoie, le serveur le relit.
  w.skanfact.accordDeCaisse = async (/** @type {{ utilisateur: string, code: string }} */ responsable) => appel('POST', '/caisse/accord', { responsable });
  // (1.390.386, S10) « Invite ceux qui vendent avec toi » : les premiers pas d'une boutique disent si quelqu'un est déjà là, ou invité.
  const demarrage = w.skanfact.etatDuDemarrage;
  w.skanfact.etatDuDemarrage = async () => {
    const [e, q] = await Promise.all([demarrage(), (async () => appel('GET', '/equipe'))().catch(() => null)]);
    return q ? { ...e, equipe: (q.membres || []).length + (q.invitations || []).length - 1 } : e;
  };
  // (1.390.386, S24) Qui a pris la caisse avec son code n'a pas ouvert son compte ici : le serveur ne donne pas « Mon compte » à ce
  // poste, et l'accueil disait « Bonjour » à personne. La caisse, elle, sait qui la tient.
  const profilDuCompte = w.skanfact.profil;
  w.skanfact.profil = async () => {
    try { return await profilDuCompte(); } catch (e) {
      const c = await appel('GET', '/caisse').catch(() => null);
      if (!c || !c.moi) throw e;
      return { nom: String(c.moi), email: '', roles: ['caissier'] };
    }
  };
  // (1.390.392 ; docs/caisse.md, « La facture d'un ticket ») Ce que la fenêtre dit avant qu'on tape, puis la facture : le serveur la numérote
  // et l'écrit, la page tient ce qu'il a écrit (la facture, et la fiche du client créée ou complétée).
  const adopter = (/** @type {string} */ collection, /** @type {any} */ x) => {
    const dossier = w.Socle.porte('pont').dossier, d = w.__data, neuf = dossier.decoder(x.contenu);
    dossier.tenir(collection, { cle: x.cle, rang: x.rang, revision: x.revision, contenu: x.contenu });
    if (d) { const l = d[collection] = Array.isArray(d[collection]) ? d[collection] : [], i = l.findIndex((/** @type {any} */ y) => y && y.id === x.cle); if (i >= 0) l[i] = neuf; else l.push(neuf); }
    dossier.garder();
    return neuf;
  };
  w.skanfact.preparerFacture = async (/** @type {string} */ ticket, /** @type {{ client?: string, matricule?: string }} */ o = {}) => {
    const r = await appel('GET', `/dossier-v10/facturer?ticket=${encodeURIComponent(ticket)}${o.client ? `&client=${encodeURIComponent(o.client)}` : ''}${o.matricule ? `&matricule=${encodeURIComponent(o.matricule)}` : ''}`);
    return { ...r, ...(r.facture ? { facture: adopter('facturesDeTickets', r.facture) } : {}) };
  };
  w.skanfact.facturerTicket = async (/** @type {any} */ o) => {
    const r = await appel('POST', '/dossier-v10/facturer-ticket', o);
    for (const c of r.clients || []) adopter('clients', c);
    return { facture: adopter('facturesDeTickets', r.facture), dejaFaite: r.dejaFaite === true };
  };
  // (1.390.391) Ce que SkanFact garde pour les tiroirs fermés, pour la carte d'ouverture seulement.
  w.skanfact.gardeDesTiroirs = async () => appel('GET', '/caisse/garde');
  // (1.390.386, S2) D'où vient l'argent d'une ouverture : le serveur complète son mouvement (ou l'efface, s'il était déjà noté) ;
  // la page tient ce qu'il a écrit.
  w.skanfact.direLeFond = async (/** @type {string} */ session, /** @type {string} */ origine) => tenirLesMouvements((await appel('PUT', `/caisse/fond/${encodeURIComponent(session)}`, { origine })).mouvements);
  // (1.390.397) Un fond mal tapé, corrigé la caisse ouverte : le mouvement de l'ouverture suit, chez qui lit la Trésorerie.
  w.skanfact.corrigerLeFond = async (/** @type {string} */ fond, /** @type {{ utilisateur: string, code: string } | undefined} */ responsable) => {
    const r = await appel('POST', '/caisse/corriger-fond', { fond, ...(responsable ? { responsable } : {}) });
    if (r.mouvement) tenirLesMouvements([r.mouvement]);
    return r;
  };
  // (1.390.397) Fermer : les ventes gardées sans réseau partent d'abord, sinon le Z ne les compte pas et accuse un compte juste. Il en reste
  // de cette session (le serveur en refuse une) : la page dit combien, et ferme sans elles si on le confirme (`sansElles`). Sans réseau, rien
  // n'a changé : la fermeture le dit.
  const fermer = w.skanfact.fermerCaisse;
  w.skanfact.fermerCaisse = async (/** @type {string} */ compte, /** @type {any} */ comptage, /** @type {string | undefined} */ session, /** @type {string | undefined} */ recompte, /** @type {boolean | undefined} */ sansElles) => {
    const remise = sansElles ? { restent: [], refus: '' } : await w.skanfact.remettreLesVentes(), restent = remise.restent.filter((/** @type {any} */ t) => !session || t.poste.session === session);
    if (restent.length && await appel('GET', '/caisse').then(() => true, (/** @type {any} */ e) => !e.horsLigne)) {
      const especes = restent.flatMap((/** @type {any} */ t) => w.Socle.porte('pont').dossier.decoder(t.document).payments || []).filter((/** @type {any} */ p) => p.method === 'especes');
      return { enAttente: { nombre: restent.length, numero: remise.restent[0].poste.numero, refus: remise.refus.replace(/\.$/, ''), especes: especes.reduce((/** @type {number} */ s, /** @type {any} */ p) => s + (Number(p.amount) || 0), 0) } };
    }
    return fermer(compte, comptage, session, recompte);
  };
  // (1.390.397) Le mot de qui a fermé, quand l'écart reste au Z.
  w.skanfact.motifEcart = async (/** @type {string} */ session, /** @type {string} */ mot) => appel('POST', '/caisse/motif-ecart', { session, motif: mot });
  const tenirLesMouvements = (/** @type {any[]} */ mouvements) => {
    const dossier = w.Socle.porte('pont').dossier, l = (w.__data || {}).movements;
    for (const m of mouvements) {
      const i = Array.isArray(l) ? l.findIndex((/** @type {any} */ x) => x && x.id === m.cle) : -1;
      if (m.contenu) { dossier.tenir('movements', m); if (i >= 0) l[i] = dossier.decoder(m.contenu); else if (Array.isArray(l)) l.push(dossier.decoder(m.contenu)); }
      else { dossier.oublier(`movements\u0000${m.cle}`); if (i >= 0) l.splice(i, 1); }
    }
    dossier.garder();
  };
  // (1.390.399 ; docs/caisse.md, « Un tiroir compté ne bouge plus ») Un mouvement corrigé dans la Trésorerie après un comptage : le serveur a
  // repris l'écart de ce comptage. La page le tient, sinon elle gardait l'ancien solde de la caisse jusqu'au rechargement, et elle le dit.
  w.skanfact.suiteDesMouvements = (/** @type {any[]} */ mouvements) => { tenirLesMouvements(mouvements); window.dispatchEvent(new CustomEvent('skanfact-mouvements-suivis')); };
  // (1.390.371 ; docs/caisse.md, « Sur le compte du client ») Ce qu'un client doit, et l'encaisser au comptoir : le serveur
  // répartit sur ses pièces les plus anciennes, l'écran reçoit celles qui ont changé.
  // (1.390.373) Qui a fait chaque ticket, pour les chiffres du comptoir.
  w.skanfact.auteursDesTickets = async (/** @type {string} */ du, /** @type {string} */ au) => (await appel('GET', `/caisse/auteurs?du=${du}&au=${au}`)).auteurs;
  w.skanfact.clientsDeCaisse = async () => JSON.parse(JSON.stringify(await appel('GET', '/caisse/clients')), (_, x) => (x && typeof x === 'object' && '~n' in x ? Number(x['~n']) : x));
  w.skanfact.compteClient = async (/** @type {string} */ client) => appel('GET', `/caisse/compte/${encodeURIComponent(client)}`);
  // (1.390.375) Un bon d'achat : ce qu'il en reste (`code`), et tous ceux qui restent à dépenser.
  w.skanfact.bonDeCaisse = async (/** @type {string} */ code) => appel('GET', `/caisse/bon/${encodeURIComponent(code)}`);
  w.skanfact.bonsDeCaisse = async () => appel('GET', '/caisse/bons');
  // (1.390.378) La fidélité : les points d'un client et la règle du jour ; un client créé au comptoir (le sien, si son téléphone
  // est déjà connu).
  w.skanfact.fideliteClient = async (/** @type {string} */ client) => appel('GET', `/caisse/fidelite/${encodeURIComponent(client)}`);
  w.skanfact.creerClientCaisse = async (/** @type {{ id: string, nom: string, telephone?: string }} */ o) => { const r = await appel('POST', '/caisse/clients', o); if (r.client && !(w.skanfact.droitsDossier().cachees || []).includes('clients')) await w.skanfact.tenirMouvement(r.client, 'clients'); return r; };
  // (1.390.376) Les caisses de l'entreprise : en ajouter une (son compte rejoint la Trésorerie), la renommer, la retirer.
  w.skanfact.lesCaisses = async () => appel('GET', '/caisse/caisses');
  // (1.390.423) Son magasin : `depot`, un dépôt du dossier ; le principal quand rien n'est dit.
  w.skanfact.ajouterCaisse = async (/** @type {string} */ nom, /** @type {string | undefined} */ depot) => { const r = await appel('POST', '/caisse/caisses', { nom, ...(depot ? { depot } : {}) }); await w.skanfact.tenirMouvement(r.compte, 'accounts'); return r; };
  w.skanfact.changerCaisse = async (/** @type {string} */ id, /** @type {{ nom?: string, depot?: string, retirer?: boolean }} */ o) => {
    const r = await appel('PUT', `/caisse/caisses/${encodeURIComponent(id)}`, o), l = (w.__data || {}).accounts;
    // (1.390.386, S7) Son compte renommé avec elle : la page le tient à sa révision, sinon le Z suivant le disait « changé ailleurs ».
    if (r.compte && Array.isArray(l)) {
      const dossier = w.Socle.porte('pont').dossier, i = l.findIndex((/** @type {any} */ x) => x && x.id === r.compte.cle);
      dossier.tenir('accounts', r.compte);
      if (i >= 0) l[i] = dossier.decoder(r.compte.contenu);
      dossier.garder();
    }
    return r;
  };
  w.skanfact.reglerCompte = async (/** @type {string} */ client, /** @type {{ id: string, montant: string, mode: string }} */ o) => {
    const r = await appel('POST', `/caisse/compte/${encodeURIComponent(client)}/regler`, o);
    await w.skanfact.tenirDocuments(r.documents);
    return { du: r.du, pieces: r.documents.map((/** @type {any} */ d) => d.numero) };
  };
  /** @param {unknown} x */
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  /** @param {string} iso */
  const quand = (iso) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' });
  // ── L'application de bureau (brique 138 ; docs/bureau.md, C) : avec l'agent local, le ticket part droit à
  // l'imprimante de tickets, sans fenêtre d'impression ; un ticket payé en espèces ouvre le tiroir. Dans un
  // navigateur (pas d'agent), rien ne change. Un échec se dit en clair, avec ce qu'il faut vérifier.
  const bureau = /** @type {any} */ (window).skanfactBureau;
  const VERS_REGLAGE = 'Réglages → Caisse → Imprimante de ce poste';
  /** @type {Record<string, string>} */
  const RAISONS_IMPRIMANTE = {
    injoignable: `l'imprimante de tickets ne répond pas : vérifie qu'elle est allumée et branchée, et son adresse (${VERS_REGLAGE})`,
    trop_lente: 'l\'imprimante de tickets n\'a pas pris le ticket : vérifie le papier et le capot, puis réessaie',
    chemin_inconnu: `le port de l'imprimante de tickets n'existe pas sur ce poste : vérifie son câble et le port réglé (${VERS_REGLAGE})`,
    refusee: `ce poste ne peut pas écrire sur le port de l'imprimante de tickets : vérifie le port réglé (${VERS_REGLAGE})`,
    sans_imprimante: `aucune imprimante de tickets n'est réglée sur ce poste (${VERS_REGLAGE})`,
  };
  /** @param {string} r */
  const phraseImprimante = (r) => RAISONS_IMPRIMANTE[r] ?? 'l\'imprimante de tickets n\'a pas répondu comme prévu : réessaie';
  /** @param {unknown} l */
  const rouleau = (l) => (Number(l) === 58 ? 58 : 80);
  // La largeur du rouleau : le réglage « Caisse et tickets » de l'entreprise, lu au moment du geste.
  const largeurCaisse = () => rouleau((/** @type {any} */ (window).__societe?.() ?? {}).caisseLargeur);
  // « Imprimer » un ticket déjà encaissé : par l'agent ; sans imprimante réglée, la fenêtre d'impression, comme avant.
  /** @param {string} html @param {unknown} largeur */
  async function imprimerParAgent(html, largeur) {
    const r = await bureau.imprimerTicket(html, rouleau(largeur), { tiroir: false });
    if (r.ok) return { ok: true };
    if (r.raison !== 'sans_imprimante') return { ok: false, raison: phraseImprimante(r.raison) };
    const w = window.open('', '_blank');
    if (!w) return { ok: false, raison: phraseImprimante('sans_imprimante') };
    w.document.write(html); w.document.close(); w.print();
    return { ok: true };
  }
  // (1.390.369) Le tiroir s'ouvre hors d'une vente, une fois le geste noté. `siReglee` : sans imprimante sur ce poste, rien ne se
  // dit (l'argent noté se met ou se prend à la clé, comme avant).
  /** @param {{ siReglee?: boolean }} [options] */
  async function ouvrirTiroirParAgent(options) {
    if (options?.siReglee && !(await bureau.imprimante())) return;
    const r = await bureau.ouvrirTiroir();
    if (!r.ok) throw new Error(`C'est noté, mais le tiroir n'a pas reçu l'impulsion : ${phraseImprimante(r.raison)}. Ouvre-le avec sa clé.`);
  }
  // Un ticket vient d'être encaissé : il sort tout seul, et le tiroir s'ouvre pour des espèces. Sans imprimante
  // réglée sur ce poste, rien (le ticket reste à l'écran, avec « Imprimer »).
  /** @param {string} html @param {unknown} largeur @param {boolean} especes */
  async function ticketEncaisse(html, largeur, especes) {
    if (!(await bureau.imprimante())) return { ok: true };
    const r = await bureau.imprimerTicket(html, rouleau(largeur), { tiroir: especes === true });
    return r.ok ? { ok: true } : { ok: false, raison: `Ticket encaissé, mais pas imprimé : ${phraseImprimante(r.raison)}.` };
  }
  /** @param {number} l */
  const ticketDEssai = (l) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>@page { size: ${l}mm auto; margin: 0 }
    html, body { margin: 0; background: #fff; color: #000 } body { width: ${l}mm; padding: 4mm 3.5mm 6mm; box-sizing: border-box;
    font: 12px/1.45 Arial, sans-serif; text-align: center } b { font-size: 16px }</style></head><body>
    <b>SkanFact</b><br>Essai d'impression<br>le ${esc(quand(new Date().toISOString()))}
    <br><br>Rouleau de ${l} mm.<br>Si ce ticket se lit en entier, de bord à bord, l'imprimante est bien réglée.</body></html>`;
  // Le panneau « Imprimante de tickets » : le réglage de CE poste (il reste sur le poste, jamais sur le serveur).
  /** @param {HTMLElement} el */
  async function dessinerImprimante(el) {
    const reglee = await bureau.imprimante();
    const parPort = reglee && reglee.branchement === 'port';
    el.innerHTML = `<p class="small muted mb">L'imprimante de tickets de ce comptoir : le ticket encaissé sort tout seul, et le tiroir-caisse (branché sur l'imprimante) s'ouvre quand le client paie en espèces. Ce réglage reste sur ce poste.</p>
      <div class="grid-2">
        <label class="field">Branchement<select id="imp-branchement"><option value="reseau">Par le réseau (adresse IP de l'imprimante)</option><option value="port"${parPort ? ' selected' : ''}>Par un port de ce poste (câble USB)</option></select></label>
        <label class="field" id="imp-champ-hote"${parPort ? ' hidden' : ''}>Adresse de l'imprimante<input type="text" id="imp-hote" placeholder="192.168.1.50" value="${esc(reglee && reglee.hote ? reglee.hote : '')}"></label>
        <label class="field" id="imp-champ-port"${parPort ? ' hidden' : ''}>Port réseau<input type="text" inputmode="numeric" id="imp-port" value="${esc(String(reglee && reglee.port ? reglee.port : 9100))}"></label>
        <label class="field" id="imp-champ-chemin"${parPort ? '' : ' hidden'}>Port de ce poste<input type="text" id="imp-chemin" placeholder="/dev/usb/lp0" value="${esc(reglee && reglee.chemin ? reglee.chemin : '')}"></label>
      </div>
      <div class="row gap">
        <button type="button" class="btn btn-primary" id="imp-enregistrer">Enregistrer</button>
        <button type="button" class="btn" id="imp-essai">Imprimer un essai</button>
        <button type="button" class="btn" id="imp-tiroir">Ouvrir le tiroir</button>
        ${reglee ? '<button type="button" class="btn btn-sm" id="imp-oublier">Ne plus imprimer depuis ce poste</button>' : ''}
      </div>
      <p class="small" role="alert">${reglee ? '' : 'Aucune imprimante de tickets n\'est réglée sur ce poste : les tickets s\'impriment par la fenêtre d\'impression.'}</p>`;
    // Ce réglage est celui du poste, pas des Paramètres de l'entreprise. (maquette du 14/12/2026) Son panneau vit HORS du
    // formulaire des Paramètres (reglages.js) : ses frappes ne proposent pas « Enregistrer » les Paramètres.
    /** @param {string} s */
    const champ = (s) => /** @type {HTMLInputElement} */ (el.querySelector(s));
    /** @param {string} x */
    const dire = (x) => { const a = el.querySelector('[role=alert]'); if (a) a.textContent = x; };
    const branchement = champ('#imp-branchement');
    branchement.onchange = () => {
      const port = branchement.value === 'port';
      for (const s of ['#imp-champ-hote', '#imp-champ-port']) /** @type {HTMLElement} */ (el.querySelector(s)).hidden = port;
      /** @type {HTMLElement} */ (el.querySelector('#imp-champ-chemin')).hidden = !port;
    };
    /** @param {string} s @param {() => Promise<void>} f */
    const geste = (s, f) => {
      const b = /** @type {HTMLButtonElement | null} */ (el.querySelector(s));
      if (b) b.onclick = async () => { b.disabled = true; try { await f(); } finally { b.disabled = false; } };
    };
    geste('#imp-enregistrer', async () => {
      const r = branchement.value === 'port'
        ? { branchement: 'port', chemin: champ('#imp-chemin').value.trim() }
        : { branchement: 'reseau', hote: champ('#imp-hote').value.trim(), port: Number(champ('#imp-port').value.trim() || 9100) };
      const res = await bureau.reglerImprimante(r);
      if (!res.ok) {
        champ(r.branchement === 'port' ? '#imp-chemin' : (r.hote ? '#imp-port' : '#imp-hote')).focus();
        dire(r.branchement === 'port' ? 'Le port de ce poste manque : écris le chemin de l\'imprimante (par exemple /dev/usb/lp0).'
          : 'L\'adresse de l\'imprimante manque, ou le port réseau n\'est pas un nombre de 1 à 65535.');
        return;
      }
      await dessinerImprimante(el);
      dire('Imprimante enregistrée sur ce poste. Imprime un essai pour vérifier qu\'elle répond.');
    });
    geste('#imp-essai', async () => {
      const l = largeurCaisse();
      const r = await bureau.imprimerTicket(ticketDEssai(l), l, { tiroir: false });
      dire(r.ok ? `L'essai est parti à l'imprimante (rouleau de ${l} mm) : s'il est sorti entier, de bord à bord, c'est réglé.` : `L'essai n'est pas parti : ${phraseImprimante(r.raison)}.`);
    });
    geste('#imp-tiroir', async () => {
      const r = await bureau.ouvrirTiroir();
      dire(r.ok ? 'L\'impulsion du tiroir est partie à l\'imprimante.' : `Le tiroir n'a pas reçu l'impulsion : ${phraseImprimante(r.raison)}.`);
    });
    geste('#imp-oublier', async () => {
      await bureau.reglerImprimante(null);
      await dessinerImprimante(el);
    });
  }
  if (bureau) Object.assign(w.skanfact, { dessinerImprimante, imprimerTicket: imprimerParAgent, ticketEncaisse, ouvrirTiroir: ouvrirTiroirParAgent });
})();
