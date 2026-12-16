// @ts-check
// Le pont du module Déclarations, côté entreprise (docs/cadrage/17-rangement.md § 3.3 : ce qu'un module demande de neuf
// au pont s'écrit dans son dossier, assemblé à la suite du pont ; posé au lot 1.301.0, le 07/11/2026). Il parle au
// serveur par la porte que le pont pose au socle (`Socle.porte('pont').appel`) et ajoute ses gestes à `window.skanfact`.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  if (!w.skanfact || !w.Socle) return;
  /** @type {(methode: string, chemin: string, corps?: unknown) => Promise<any>} */
  const appel = w.Socle.porte('pont').appel;
  // (1.301.0) Ce que le cabinet a fait des livres : ses déclarations de l'année (déposée le…, sa référence, ses cases) et la
  // période qu'il a validée. La Comptabilité de l'entreprise le dit à côté de ses propres chiffres ; sans le droit de lire
  // les livres, ou hors ligne, `null` : la page dit ce qu'elle sait, sans inventer.
  w.skanfact.livresDuCabinet = async (/** @type {number} */ annee) => {
    try {
      const [d, c] = await Promise.all([appel('GET', `/compta/declarations?annee=${Number(annee)}`), appel('GET', '/compta/cloture')]);
      return { annee: Number(annee), declarations: Array.isArray(d.declarations) ? d.declarations : [], valideJusqua: typeof c.jusqua === 'string' ? c.jusqua.slice(0, 10) : '' };
    } catch { return null; }
  };
  // (1.390.239, essai A du 12 et 14/09/2028) La banque que le cabinet suit : ses relevés de l'année (sinon de l'année d'avant),
  // ce qu'ils disent du solde et combien de leurs lignes il a rapprochées. La Trésorerie de la gérante était vide, et son
  // Rapprochement offert tel quel, pendant que le cabinet lisait le solde au relevé. `null` sans droit de lire, ou hors ligne.
  w.skanfact.banqueDuCabinet = async (/** @type {number} */ annee) => {
    try {
      for (const a of [Number(annee), Number(annee) - 1]) {
        const r = await appel('GET', `/compta/releves?annee=${a}`);
        const releves = (Array.isArray(r.releves) ? r.releves : []).map((/** @type {any} */ x) => ({
          banque: String(x.banque || ''), compte: String(x.compte || ''), du: String(x.du || ''), au: String(x.au || ''), soldeFin: Number(x.soldeFin) || 0,
          lignes: (x.lignes || []).length, rapprochees: (x.lignes || []).filter((/** @type {any} */ l) => l.rapprochement).length,
        }));
        if (releves.length) return { annee: a, releves };
      }
      return { annee: Number(annee), releves: [] };
    } catch { return null; }
  };
  // (1.390.255, essai A du 08/01/2029) L'état du stock envoyé depuis la page Stock (pas par le bouton de la demande) répond
  // AUSSI à la demande du cabinet qui l'attend : elle restait ouverte, une relance partait vers une cliente qui avait
  // répondu, et son accueil lui reprochait treize jours de retard. La plus ancienne demande d'état du stock encore ouverte,
  // à cette date (ou sans date) ; `true` si une demande a reçu la réponse, `false` s'il n'y en avait pas. Hors ligne : `false`.
  w.skanfact.repondreDemandeEtatDuStock = async (/** @type {string} */ date, /** @type {string} */ texte) => {
    try {
      const fil = await appel('GET', '/messages?cote=entreprise');
      const jour = String(date || '').split('-').reverse().join('/');
      const ouverte = (Array.isArray(fil.messages) ? fil.messages : [])
        .filter((/** @type {any} */ m) => m && m.demande && !m.demande.recueLe && /état (?:de (?:ton|son|mon) |du )stock/i.test(String(m.demande.texte || '')))
        .filter((/** @type {any} */ m) => { const j = /(\d{2}\/\d{2}\/\d{4})/.exec(String(m.demande.texte)); return !j || j[1] === jour; })
        .sort((/** @type {any} */ x, /** @type {any} */ y) => String(x.ecritLe).localeCompare(String(y.ecritLe)))[0];
      if (!ouverte) return false;
      await appel('POST', '/messages', { cote: 'entreprise', texte, repondA: ouverte.id, ecrite: true });
      return true;
    } catch { return false; }
  };
  // (1.390.285, essai B n° 106) Les salaires d'un mois marqués payés répondent aussi à la demande du cabinet qui les attend
  // (« Payer les salaires d'octobre ») : elle restait « En attente de toi », relancée, et l'accueil de la gérante lui
  // reprochait une pièce en retard. La plus ancienne demande ouverte qui parle de salaires (ou de paie) de ce mois, ou sans mois.
  w.skanfact.repondreDemandeSalaires = async (/** @type {string} */ moisNom, /** @type {string} */ texte) => {
    try {
      const fil = await appel('GET', '/messages?cote=entreprise');
      const mois = String(moisNom || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
      const ouverte = (Array.isArray(fil.messages) ? fil.messages : [])
        .filter((/** @type {any} */ m) => m && m.demande && !m.demande.recueLe && /\b(salaires?|paie)\b/i.test(String(m.demande.texte || '')))
        .filter((/** @type {any} */ m) => { const t = String(m.demande.texte).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); const nomme = MOIS.filter(x => new RegExp(`\\b${x}\\b`).test(t)); return !nomme.length || nomme.includes(mois); })
        .sort((/** @type {any} */ x, /** @type {any} */ y) => String(x.ecritLe).localeCompare(String(y.ecritLe)))[0];
      if (!ouverte) return false;
      await appel('POST', '/messages', { cote: 'entreprise', texte, repondA: ouverte.id, ecrite: true });
      return true;
    } catch { return false; }
  };
  // (1.390.320) Le lien du mois, pour un comptable qui n'est pas sur SkanFact (00 § 4 ter ; serveur/lien-du-mois.ts). Les
  // fichiers sont faits ici, par les exports que la gérante a déjà (l'écran les prépare : `fichiersDuMois`) ; les PDF des
  // pièces, imprimés par le serveur comme « Exporter les PDF ». Le lien se crée, reçoit ses fichiers un à un, puis se
  // publie : c'est là seulement qu'il rend son adresse. Une étape qui échoue retire le lien commencé (rien ne reste à moitié).
  /** @type {(methode: string, chemin: string, corps?: unknown) => Promise<any>} */
  const appelCompte = w.Socle.porte('pont').appelCompte;
  const enBase64 = (/** @type {string} */ t) => {
    const o = new TextEncoder().encode(t);
    let b = '';
    for (let i = 0; i < o.length; i += 0x8000) b += String.fromCharCode.apply(null, Array.from(o.subarray(i, i + 0x8000)));
    return btoa(b);
  };
  w.skanfact.liensDuMois = async () => (await appel('GET', '/liens-du-mois')).liens || [];
  w.skanfact.retirerLienDuMois = async (/** @type {string} */ id) => appel('DELETE', `/liens-du-mois/${encodeURIComponent(id)}`);
  w.skanfact.creerLienDuMois = async (/** @type {string} */ mois, /** @type {{ nom: string, texte?: string, html?: string }[]} */ fichiers, /** @type {(fait: number, total: number) => void} */ avance) => {
    const { id } = await appel('POST', '/liens-du-mois', { mois });
    try {
      let fait = 0;
      for (const f of fichiers) {
        const pdf = f.html != null ? await appelCompte('POST', '/pdf', { html: f.html, nom: f.nom }) : null;
        await appel('POST', `/liens-du-mois/${id}/fichiers`, pdf
          ? { nom: f.nom, type: 'application/pdf', contenu: String(pdf.pdf) }
          : { nom: f.nom, type: /\.csv$/i.test(f.nom) ? 'text/csv' : 'text/plain', contenu: enBase64(String(f.texte || '')) });
        if (avance) avance(++fait, fichiers.length);
      }
      return await appel('POST', `/liens-du-mois/${id}/publier`);
    } catch (e) {
      await appel('DELETE', `/liens-du-mois/${id}`).catch(() => null);
      throw e;
    }
  };
})();
