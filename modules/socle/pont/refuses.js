// @ts-check
// Ce que le serveur ne prend pas de ce qui attendait le réseau (01/01/2027 ; docs/hors-ligne.md, H21).
//
// Un changement fait sans réseau peut être refusé au retour : le comptable a clos le mois entre-temps, un fournisseur n'existe plus, un droit est parti. Tout
// repartait d'un bloc : ce seul refus retenait le reste, et l'application ne s'ouvrait plus sur cet appareil. Le serveur juge donc les changements par moitiés,
// jusqu'à celui qu'il refuse : le reste est enregistré, et lui se garde à part sur ce poste, avec sa raison. La page s'ouvre sur ce que le serveur a ; le bandeau
// le dit, la fenêtre (app-2.js, `skanfact-refuses`) le montre, et la personne réessaie ou abandonne. Rien ne se perd sans elle.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  if (!w.skanfact || !w.Socle || !w.SkanPoste) return;
  const pont = w.Socle.porte('pont'), dossier = pont.dossier, poste = w.SkanPoste, CLE = `${pont.ent}#refuses`;
  /** @typedef {{ collection: string, cle: string, rang: number | null, revision: number | null, contenu: any, motif: string }} Refuse */

  // Une panne, une maintenance, un écran trop ancien, un autre poste qui enregistre sans cesse : ça passera. Un refus ne passe pas mieux au second essai. (404 :
  // l'entreprise n'est plus ouverte à cette personne, et le pont en décide.)
  /** @param {any} e */
  const passager = (e) => !(e.statut < 500) || [404, 409, 429].includes(e.statut) || !!e.lectureSeule || !!e.versionTropAncienne;
  /** @returns {Promise<Refuse[]>} */
  const lire = async () => { const a = await poste.lireAttente(CLE).catch(() => null); return a ? a.contenu.changements : []; };
  /** @param {Refuse[]} l */
  const garder = (l) => (l.length ? poste.ecrireAttente(CLE, { changements: l }) : poste.effacerAttente(CLE));
  /** @param {any[]} changements @param {any} [data] */
  const envoyer = async (changements, data) => dossier.recevoir(changements, await pont.appel('POST', '/dossier-v10', { changements }, true), data);

  // L'objet reprend dans les données ce que le serveur en a ; absent là-bas, il en sort.
  /** @param {any} data @param {Refuse} c */
  const remettre = (data, c) => {
    const su = dossier.vu(`${c.collection}\u0000${c.cle}`), contenu = su ? dossier.decoder(JSON.parse(su.json)) : undefined;
    if (c.collection === '_racine') { data[c.cle] = contenu; return; }
    const l = data[c.collection] = data[c.collection] || [], i = l.findIndex((/** @type {any} */ x) => x && x.id === c.cle);
    l.splice(i < 0 ? l.length : i, i < 0 ? 0 : 1, ...(su ? [contenu] : []));
  };

  // `e` : le refus de l'ensemble. Les données gardent ce qui est passé, et ce qui a changé ailleurs (la réunion en décide juste après). Rend ce qui est mis à part.
  /** @param {any} e @param {any} data @returns {Promise<Refuse[]>} */
  async function trier(e, data) {
    if (passager(e)) throw e;
    /** @type {Refuse[]} */ let refuses = [];
    /** @param {any[]} lot */
    const juger = async (lot) => {
      try { await envoyer(lot, data); } catch (x) {
        const err = /** @type {any} */ (x);
        if (err.statut !== 409 && passager(err)) throw x;
        if (lot.length > 1) await moities(lot);
        else if (err.statut !== 409) refuses.push({ ...lot[0], motif: err.message });
      }
    };
    /** @param {any[]} lot */
    const moities = async (lot) => { const m = Math.ceil(lot.length / 2); await juger(lot.slice(0, m)); if (m < lot.length) await juger(lot.slice(m)); };
    await moities(dossier.changements(data));
    // Un achat jugé avant son fournisseur, créé lui aussi sans réseau : une fois le reste passé, chacun se représente une fois.
    const premiers = refuses; refuses = [];
    for (const c of premiers) await juger([c]);
    refuses.forEach((c) => remettre(data, c));
    // Le même, déjà à part (le réseau avait coupé juste après un premier tri) : il ne se compte qu'une fois.
    const meme = (/** @type {Refuse} */ x) => refuses.some((c) => c.collection === x.collection && c.cle === x.cle && JSON.stringify(c.contenu) === JSON.stringify(x.contenu));
    if (refuses.length) await garder([...(await lire()).filter((x) => !meme(x)), ...refuses]);
    return refuses;
  }

  // Ce qu'est un changement, en clair : « Client « Café des Arts » ajouté ». Supprimé, il se nomme par ce que le serveur en avait ; ce qui est à un salarié, par lui
  // et par son mois. « + » : un nom féminin, qui accorde ce qui lui est arrivé.
  /** @type {Record<string, string>} */
  const NOMS = {
    clients: 'Client', suppliers: 'Fournisseur', catalog: 'Article', serials: 'Numéro de série', documents: 'Pièce+', purchases: 'Achat', supplierOrders: 'Commande+',
    receptions: 'Réception+', stockAdjustments: 'Mouvement de stock', employees: 'Salarié', payslips: 'Bulletin', leaves: 'Congé', advances: 'Avance+', timesheets: 'Pointage',
    projects: 'Projet', assets: 'Immobilisation+', movements: 'Mouvement de banque', ecrituresOD: 'Écriture+', recurring: 'Facturation récurrente+', _racine: 'Réglage du dossier',
  };
  /** @param {any} c */
  const decrire = (c) => {
    const su = c.contenu ? null : dossier.vu(`${c.collection}\u0000${c.cle}`), o = c.contenu || (su ? JSON.parse(su.json) : {});
    const lui = ((w.__data || {}).employees || []).find((/** @type {any} */ x) => x.id === o.employeeId);
    const mois = o.year && o.month ? new Date(Date.UTC(o.year, o.month - 1, 1)).toLocaleDateString('fr-FR', { timeZone: 'UTC', month: 'long', year: 'numeric' }) : '';
    const nom = o.name || o.number || o.serial || o.label || o.designation || o.ref || [lui && lui.name, mois].filter(Boolean).join(', ');
    const [quoi, e] = (NOMS[c.collection] || 'Élément').split('+');
    return `${quoi}${nom ? ` « ${nom} »` : ''} ${c.contenu === null ? 'supprimé' : c.revision === null ? 'ajouté' : 'modifié'}${e === undefined ? '' : 'e'}`;
  };

  // La page est ouverte sur ce qui attend, et le serveur ne le prend pas : gardé ici avec ce qui s'y est ajouté (`copie` : ce que la page a du serveur). Une panne
  // passera toute seule ; un refus se trie en rouvrant, et la fenêtre dit alors ce qui n'est pas passé. D'ici là, il ne se représente pas toutes les trente secondes.
  let refuseLe = 0;
  const enPause = () => Date.now() - refuseLe < 300_000;
  /** @param {any} e @param {any} data @param {any} copie @param {number} n @param {() => void} relancer */
  async function retenir(e, data, copie, n, relancer) {
    const passe = passager(e);
    e.garde = passe ? 'passe' : 'refuse';
    refuseLe = passe ? 0 : Date.now();
    await poste.ecrireAttente(pont.ent, { data, copie }).catch(() => undefined);   // sans place, la page l'a encore
    poste.retenus(n, passe ? (n === 1 ? ', et partira tout seul' : ', et partiront tout seuls') : '', passe ? 'Réessayer' : 'Voir', passe ? relancer : rouvrir);
  }

  // Réessayer : la période est rouverte, le droit rendu. Ce qui passe entre dans la page par la relecture (H19). `panne` : ce qui a empêché d'essayer.
  async function reessayer() {
    const avant = await lire(), /** @type {Refuse[]} */ restent = [];
    let panne = '';
    for (const c of avant) {
      try { await pont.appel('POST', '/dossier-v10', { changements: [c] }); } catch (x) {
        const e = /** @type {any} */ (x), change = e.statut === 409;
        if (!change && passager(e)) panne = e.message;
        restent.push({ ...c, motif: change ? 'Changé sur le serveur depuis : c\'est sa version qui est gardée.' : passager(e) ? c.motif : e.message });
      }
    }
    await garder(restent);
    if (restent.length < avant.length) w.__relireQuestions();
    if (restent.length) await montrer();
    return { passes: avant.length - restent.length, panne };
  }
  async function montrer() {
    const l = await lire();
    // « Rien n'a été enregistré » vaut pour lui seul, et la page montre déjà ce que le serveur a.
    const raison = (/** @type {string} */ m) => m.replace(/( :|\.| —) rien n'a été enregistré/i, '').replace(', ou recharge la page pour reprendre ce que le serveur a', '');
    w.dispatchEvent(new CustomEvent('skanfact-refuses', { detail: { refuses: l.map((c) => ({ quoi: decrire(c), motif: raison(c.motif) })), reessayer, abandonner: () => garder([]) } }));
  }
  // À l'ouverture, tant qu'il en reste. La page déjà ouverte se rouvre pour trier (`rouvrir`), et la fenêtre suit.
  const VOIR = 'skanfact.voir_refuses';
  async function dire() {
    const n = (await lire()).length;
    let voir = false;
    try { voir = !!sessionStorage.getItem(VOIR); sessionStorage.removeItem(VOIR); } catch { /* sans stockage : le bandeau */ }
    if (n) { if (voir) await montrer(); else poste.retenus(n, '', 'Voir', montrer); }
  }
  const rouvrir = () => { try { sessionStorage.setItem(VOIR, '1'); } catch { /* sans stockage : le bandeau dira */ } location.reload(); };

  w.SkanRefuses = { lire, trier, dire, retenir, enPause, decrire };
})();
