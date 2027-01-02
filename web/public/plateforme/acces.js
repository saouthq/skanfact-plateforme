// @ts-check
// L'accès du support de SkanFact au dossier (Support S2 ; docs/support.md ; serveur/support/acces.ts ; base 0096), dans
// l'application de l'entreprise. Deux côtés, deux objets :
//
//   - `SkanAcces`, chez le client : le propriétaire ou un administrateur voit la demande de l'équipe (qui, pourquoi), en
//     haut de chaque page ; il l'ACCORDE pour quelques heures, ou la refuse ; un accès qui court se voit de même, avec
//     sa fin, et se RETIRE d'un clic. Le panneau « Le support de SkanFact » (Réglages › Confidentialité) garde tout : les
//     demandes, les accès, et chaque page que le support a lue (« Qui a regardé mes données »).
//   - `SkanLecture`, chez le support : la même application, ouverte depuis la console en LECTURE (« ?support=… ») ; un
//     bandeau en haut de chaque page dit à qui est ce dossier, jusqu'à quand, et que rien ne s'enregistre ; un accès qui
//     ne court plus ferme la page sur sa raison. (1.390.484 ; 0328 ; Skander, 29/12/2026) Ou pour MODIFIER, quand le client
//     l'a accordé (« &modifier=1 ») : l'application s'ouvre alors par une session à cette entreprise, sous le nom de la
//     personne du support, et la bande le dit en rouge.
//
// Les gestes passent par le point de contact (pont.js) ; la base refait chaque contrôle. Chargé AVANT lui : il demande ici s'il
// ouvre une modification.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  /** @param {unknown} x */
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const TZ = 'Africa/Tunis';
  const RELIRE_MS = 60_000;
  /** @param {string} iso */
  const heure = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  /** @param {string | number} d */
  const jourCle = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
  // « 14:32 » aujourd'hui, « demain à 09:10 », sinon « le 15/10 à 09:10 ».
  /** @param {string} iso */
  function quand(iso) {
    const j = jourCle(iso), auj = jourCle(Date.now());
    if (j === auj) return `à ${heure(iso)}`;
    if (j === jourCle(Date.now() + 86_400_000)) return `demain à ${heure(iso)}`;
    if (j === jourCle(Date.now() - 86_400_000)) return `hier à ${heure(iso)}`;
    return `le ${j.slice(8, 10)}/${j.slice(5, 7)} à ${heure(iso)}`;
  }
  // La fin d'un accès : « jusqu'à 14:32 », « jusqu'à demain, 09:10 », « jusqu'au 15/10, 09:10 ».
  /** @param {string} iso */
  function jusqua(iso) {
    const j = jourCle(iso);
    if (j === jourCle(Date.now())) return `jusqu'à ${heure(iso)}`;
    if (j === jourCle(Date.now() + 86_400_000)) return `jusqu'à demain, ${heure(iso)}`;
    return `jusqu'au ${j.slice(8, 10)}/${j.slice(5, 7)}, ${heure(iso)}`;
  }
  // Ce qui reste : « 1 h 20 », « 12 min », « moins d'une minute ».
  /** @param {string} fin */
  function reste(fin) {
    const m = Math.floor((Date.parse(fin) - Date.now()) / 60_000);
    if (m < 1) return 'moins d\'une minute';
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
  }
  /** @param {number} n */
  const duree = (n) => (n === 1 ? '1 heure' : `${n} heures`);
  const ref = (/** @type {number} */ n) => `S-${String(n).padStart(4, '0')}`;
  /** @param {unknown} x */
  const motif = (x) => (x instanceof Error ? x.message : String(x));
  // Une phrase : sa majuscule, et un seul point au bout (le serveur peut l'avoir déjà mis).
  /** @param {string} m */
  const phrase = (m) => { const t = m.trim().replace(/[.\s]+$/, ''); return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : ''; };
  const CLE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 20 3M16 7l3 3M14 9l2 2"/></svg>';
  const OEIL = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const CRAYON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z"/><path d="M13.5 7l3.5 3.5"/></svg>';

  // ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
  // Chez le client : la demande, l'accès qui court, le panneau.
  // ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
  /** @type {{ acces: any[], durees: number[] } | null} */ let lu = null;
  // La personne ne décide pas de l'accès (ni propriétaire ni administrateur) : on ne redemande plus.
  let pasPourMoi = false;
  /** @type {ReturnType<typeof setInterval> | null} */ let minuterie = null;
  /** @type {{ toast?: (t: string, erreur?: boolean) => void, nomDePage?: (p: string) => string }} */ let options = {};
  const api = () => (w.skanfact && w.skanfact.accesSupport) || null;

  async function relire() {
    const a = api();
    if (!a || pasPourMoi) return;
    try {
      const r = await a.lire();
      lu = { acces: Array.isArray(r.acces) ? r.acces : [], durees: Array.isArray(r.durees) && r.durees.length ? r.durees : [2, 24, 48] };
    } catch (e) {
      if (/** @type {any} */ (e).statut === 403) { pasPourMoi = true; lu = null; }
      return;
    }
    poser(document.getElementById('view'));
    const p = document.querySelector('[data-acces-panneau]');
    if (p) dessinerPanneau(/** @type {HTMLElement} */ (p));
  }
  function demarrer() {
    if (minuterie || !api()) return;
    void relire();
    minuterie = setInterval(() => { if (document.visibilityState === 'visible') void relire(); }, RELIRE_MS);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void relire(); });
  }

  /** @param {string} id @param {boolean} accorder @param {number | null} heures @param {HTMLElement | null} bouton @param {boolean} [lecture] n'accorder que la lecture */
  async function repondre(id, accorder, heures, bouton, lecture = false) {
    const a = api();
    if (!a) return;
    const demande = lu ? lu.acces.find((x) => x.id === id) : null;
    if (bouton) bouton.setAttribute('disabled', '');
    try {
      await a.repondre(id, accorder, heures, lecture);
      const t = options.toast;
      if (t) t(accorder ? `Accès accordé pour ${duree(Number(heures))}${demande && demande.modifier ? (lecture ? ', en lecture seulement' : ', pour modifier') : ''}. Tu le retires quand tu veux : Réglages › Confidentialité.` : 'Demande refusée : l\'équipe SkanFact le voit, et ne lit rien.');
    } catch (e) {
      if (options.toast) options.toast(motif(e), true);
    } finally { if (bouton) bouton.removeAttribute('disabled'); }
    await relire();
  }
  /** @param {string} id @param {HTMLElement | null} bouton */
  async function retirer(id, bouton) {
    const a = api();
    if (!a) return;
    if (bouton) bouton.setAttribute('disabled', '');
    try {
      await a.retirer(id);
      if (options.toast) options.toast('Accès retiré : ton dossier est refermé pour l\'équipe SkanFact.');
    } catch (e) {
      if (options.toast) options.toast(motif(e), true);
    } finally { if (bouton) bouton.removeAttribute('disabled'); }
    await relire();
  }

  // Les boutons d'une demande : une durée par bouton (la plus courte d'abord, elle suffit souvent), puis « Refuser ». Pour MODIFIER, les deux
  // durées les plus courtes, puis n'accorder que la lecture.
  /** @param {any} a */
  const boutonsDemande = (a, petit = false) => {
    const t = petit ? ' btn-sm' : '', durees = lu ? lu.durees : [2, 24, 48];
    const accorder = (/** @type {number} */ h, /** @type {string} */ mots, premier = false, lecture = false) => `<button type="button" class="btn${premier ? ' btn-primary' : ''}${t}" data-acces-accorder="${esc(a.id)}" data-heures="${h}"${lecture ? ' data-lecture' : ''}>${mots}</button>`;
    return (a.modifier ? durees.slice(0, 2) : durees).map((h, i) => accorder(h, `Accorder ${i === 0 ? `pour ${duree(h)}` : duree(h)}`, i === 0)).join('')
      + (a.modifier ? accorder(Number(durees[0]), `Lire seulement, ${duree(Number(durees[0]))}`, false, true) : '')
      + `<button type="button" class="btn${t}" data-acces-refuser="${esc(a.id)}">Refuser</button>`;
  };
  // Ce qui a changé, en mots : « 248 articles ajoutés », « un client changé ». Le nom de chaque partie du dossier, et son genre.
  /** @type {Record<string, [string, string, boolean?]>} */
  const PARTIES = {
    catalog: ['article', 'articles'], clients: ['client', 'clients'], suppliers: ['fournisseur', 'fournisseurs'], purchases: ['achat', 'achats'],
    aVerifier: ['facture à vérifier', 'factures à vérifier', true], expenseCategories: ['catégorie de dépense', 'catégories de dépense', true],
    documents: ['pièce de vente', 'pièces de vente', true], recurring: ['contrat', 'contrats'], templates: ['modèle', 'modèles'], projects: ['affaire', 'affaires', true],
    snippets: ['texte prédéfini', 'textes prédéfinis'], ventesAvant: ['facture d\'avant SkanFact', 'factures d\'avant SkanFact', true],
    achatsAvant: ['facture de fournisseur d\'avant SkanFact', 'factures de fournisseur d\'avant SkanFact', true],
    priceLists: ['liste de prix', 'listes de prix', true], supplierOrders: ['commande fournisseur', 'commandes fournisseurs', true], receptions: ['réception', 'réceptions', true],
    accounts: ['compte de trésorerie', 'comptes de trésorerie'], movements: ['mouvement de trésorerie', 'mouvements de trésorerie'],
    stockAdjustments: ['mouvement de stock', 'mouvements de stock'], serials: ['numéro de série', 'numéros de série'], depots: ['dépôt', 'dépôts'],
    employees: ['salarié', 'salariés'], payslips: ['bulletin de paie', 'bulletins de paie'], timesheets: ['feuille de pointage', 'feuilles de pointage', true],
    leaves: ['congé ou absence', 'congés et absences'], advances: ['avance sur salaire', 'avances sur salaire', true],
    socialFilings: ['déclaration sociale notée', 'déclarations sociales notées', true], fiscalFilings: ['échéance fiscale notée', 'échéances fiscales notées', true],
    assets: ['immobilisation', 'immobilisations', true], ecrituresOD: ['écriture', 'écritures', true], _racine: ['réglage', 'réglages'],
  };
  /** @type {Record<string, string>} */ const FAIT = { ajoute: 'ajouté', change: 'changé', retire: 'retiré' };
  /** @param {{ collection: string, quoi: string, n: number }} c */
  const unChangement = (c) => {
    const [un, plusieurs, elle] = PARTIES[c.collection] || ['autre élément', 'autres éléments'];
    return `${c.n === 1 ? (elle ? 'une' : 'un') : c.n} ${c.n === 1 ? un : plusieurs} ${FAIT[c.quoi] || FAIT.change}${elle ? 'e' : ''}${c.n > 1 ? 's' : ''}`;
  };
  const changements = (/** @type {any} */ a) => (Array.isArray(a.changements) ? a.changements : []);
  const nChangements = (/** @type {any} */ a) => changements(a).reduce((/** @type {number} */ s, /** @type {any} */ c) => s + c.n, 0);
  // Les trois premiers, et le nombre des autres : le détail est dans les Réglages.
  const enBref = (/** @type {any} */ a) => { const l = changements(a), reste3 = l.slice(3).reduce((/** @type {number} */ s, /** @type {any} */ c) => s + c.n, 0); return l.slice(0, 3).map(unChangement).join(', ') + (reste3 ? `, et ${reste3 === 1 ? 'un autre changement' : `${reste3} autres changements`}` : ''); };
  const maj1 = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);
  const pagesLues = (/** @type {any} */ a) => { const n = Array.isArray(a.lectures) ? a.lectures.length : 0; return n === 0 ? 'Aucune page ouverte' : n === 1 ? 'Une page ouverte' : `${n} pages ouvertes`; };
  /** @param {HTMLElement} racine */
  function brancher(racine) {
    racine.querySelectorAll('[data-acces-accorder]').forEach((n) => {
      const b = /** @type {HTMLElement} */ (n);
      b.onclick = () => { void repondre(String(b.dataset.accesAccorder), true, Number(b.dataset.heures), b, 'lecture' in b.dataset); };
    });
    racine.querySelectorAll('[data-acces-refuser]').forEach((n) => {
      const b = /** @type {HTMLElement} */ (n);
      b.onclick = () => { void repondre(String(b.dataset.accesRefuser), false, null, b); };
    });
    racine.querySelectorAll('[data-acces-voir]').forEach((n) => {
      /** @type {HTMLElement} */ (n).onclick = () => { if (typeof w.__allerParametres === 'function') w.__allerParametres('equipe', 'p-acces-support'); };
    });
    racine.querySelectorAll('[data-acces-retirer]').forEach((n) => {
      const b = /** @type {HTMLElement} */ (n);
      b.onclick = () => { void retirer(String(b.dataset.accesRetirer), b); };
    });
    racine.querySelectorAll('[data-acces-vu]').forEach((n) => {
      /** @type {HTMLElement} */ (n).onclick = () => { vus = [...vus, String(/** @type {HTMLElement} */ (n).dataset.accesVu)].slice(-20); try { localStorage.setItem(VUS, JSON.stringify(vus)); } catch { /* il se redira à la prochaine ouverture */ } poser(document.getElementById('view')); };
    });
  }
  // Le support a fini de modifier : ce qui a été fait se dit une fois, sur ce poste (« J'ai vu »), pendant une semaine. Retiré par le client
  // lui-même, il le sait déjà.
  const VUS = 'skanfact.acces.vus';
  /** @type {string[]} */ let vus = [];
  try { const x = JSON.parse(localStorage.getItem(VUS) || '[]'); if (Array.isArray(x)) vus = x.map(String); } catch { /* illisible : rien de vu */ }
  /** @param {any} a */
  const vientDeFinir = (a) => ['fini', 'echu'].includes(a.etat) && nChangements(a) > 0 && !vus.includes(a.id) && Date.now() - Date.parse(a.closLe || a.fin || 0) < 7 * 86_400_000;

  // Le bandeau, en haut de chaque page : la demande qui attend (décider tout de suite), ou l'accès qui court (le voir,
  // le retirer). Rien quand il n'y a rien.
  /** @param {HTMLElement | null} view */
  function poser(view) {
    if (!view) return;
    const deja = /** @type {HTMLElement | null} */ (view.querySelector(':scope > .acc-bandeau'));
    const liste = lu ? lu.acces : [];
    const demande = liste.find((a) => a.etat === 'demande');
    const actif = liste.find((a) => a.etat === 'actif');
    const a = demande || actif || liste.find(vientDeFinir);
    if (!a) { if (deja) deja.remove(); return; }
    const cle = `${a.id}:${a.etat}:${a.fin || ''}:${(lu ? lu.durees : []).join(',')}:${(a.lectures || []).length}:${nChangements(a)}`;
    if (deja && deja.dataset.cle === cle) return;
    if (deja) deja.remove();
    const el = document.createElement('div');
    el.className = `banner acc-bandeau${demande ? ' acc-demande' : actif ? ' acc-actif' : ' acc-fait'}`;
    el.setAttribute('role', demande ? 'alert' : 'status');
    el.dataset.cle = cle;
    const qui = esc(a.demandeur || 'L\'équipe');
    const aToi = 'Ton équipe, ton abonnement, ton RIB et ta signature restent à toi';
    el.innerHTML = demande
      ? `<span class="acc-ic">${a.modifier ? CRAYON : CLE}</span>
        <span class="acc-texte"><b>L'équipe SkanFact demande à ${a.modifier ? 'modifier' : 'lire'} ton dossier</b>
          <span>${qui}, du support : « ${esc(a.motif)} »${a.demande ? ` (ta demande ${esc(ref(a.demande.numero))})` : ''}.</span>
          <span class="acc-sous">${a.modifier ? `Pour le temps que tu choisis, cette personne travaille dans ton dossier à ta place, paie comprise ; chaque changement est noté à son nom. ${aToi}, et tu retires l'accès quand tu veux.`
    : 'En lecture seulement, pour le temps que tu choisis : chaque page ouverte est notée, et tu retires l\'accès quand tu veux.'}</span></span>
        <span class="acc-gestes">${boutonsDemande(a, true)}</span>`
      : actif
        ? `<span class="acc-ic">${a.modifierAccorde ? CRAYON : OEIL}</span>
        <span class="acc-texte"><b>${qui}, du support SkanFact, peut ${a.modifierAccorde ? 'modifier' : 'lire'} ton dossier ${esc(jusqua(a.fin))}</b>
          <span class="acc-sous">${pagesLues(a)} jusqu'ici${a.modifierAccorde ? `, ${nChangements(a) ? enBref(a) : 'aucun changement'}. ${aToi}.` : '. En lecture seulement.'}</span></span>
        <span class="acc-gestes"><button type="button" class="btn btn-sm" data-acces-voir>${a.modifierAccorde ? 'Voir ce qui a été fait' : 'Voir ce qui a été lu'}</button><button type="button" class="btn btn-sm" data-acces-retirer="${esc(a.id)}">Retirer l'accès</button></span>`
        : `<span class="acc-ic">${CRAYON}</span>
        <span class="acc-texte"><b>${qui}, du support SkanFact, a fini dans ton dossier</b>
          <span class="acc-sous">${maj1(enBref(a))}. L'accès est refermé.</span></span>
        <span class="acc-gestes"><button type="button" class="btn btn-sm" data-acces-voir>Voir le détail</button><button type="button" class="btn btn-sm" data-acces-vu="${esc(a.id)}">J'ai vu</button></span>`;
    brancher(el);
    view.insertBefore(el, view.firstChild);
    tenir(view, poser);
  }
  // (1.390.483, vu par Skander sur le Catalogue d'un client) Une page qui se dessine en deux temps (un écran chargé à la demande, les
  // Réglages qui attendent le serveur) réécrit la vue, et emportait la bande : elle revient d'elle-même. `poser` ne touche à rien
  // quand la bande est à sa place.
  /** @type {WeakSet<HTMLElement>} */ const tenues = new WeakSet();
  /** @param {HTMLElement} view @param {(v: HTMLElement) => void} poserLa @param {boolean} [profond] */
  function tenir(view, poserLa, profond = false) {
    if (tenues.has(view)) return;
    tenues.add(view);
    new MutationObserver(() => poserLa(view)).observe(view, { childList: true, subtree: profond });
  }

  // Le panneau « Le support de SkanFact » : la demande qui attend, l'accès qui court, et l'historique, chacun avec les
  // pages lues (« Qui a regardé mes données »).
  /** @param {any} a */
  function etatEnMots(a) {
    switch (a.etat) {
      case 'demande': return { cle: 'demande', texte: 'Attend ta réponse' };
      case 'actif': return { cle: 'actif', texte: `Accès en cours, ${jusqua(a.fin)}` };
      case 'echu': return { cle: 'fini', texte: `Fini ${a.fin ? quand(a.fin) : ''}`.trim() };
      case 'retire': return { cle: 'fini', texte: `Retiré ${a.retireLe ? quand(a.retireLe) : ''}${a.retirePar ? ` par ${a.retirePar}` : ''}`.trim() };
      case 'fini': return { cle: 'fini', texte: `Rendu par le support ${a.closLe ? quand(a.closLe) : ''}`.trim() };
      case 'refuse': return { cle: 'refuse', texte: `Refusé ${a.refuseLe ? quand(a.refuseLe) : ''}${a.refusePar ? ` par ${a.refusePar}` : ''}`.trim() };
      default: return { cle: 'fini', texte: '' };
    }
  }
  /** @param {HTMLElement} el */
  function dessinerPanneau(el) {
    if (!lu) { el.innerHTML = '<p class="small muted">Lecture…</p>'; return; }
    const nom = options.nomDePage || ((/** @type {string} */ p) => p);
    if (!lu.acces.length) {
      el.innerHTML = `<p class="small">Le support de SkanFact ne lit jamais ton dossier sans ton accord, et n'y change rien. Quand il en a besoin pour t'aider, il te le demande ici, avec son motif : pour lire, ou pour faire un travail à ta place. Tu l'accordes pour quelques heures, ou tu refuses.</p>
        <p class="small muted">Aucune demande pour l'instant.</p>`;
      return;
    }
    const ligne = (/** @type {any} */ a) => {
      const e = etatEnMots(a);
      const lectures = Array.isArray(a.lectures) ? a.lectures : [];
      return `<li class="acc-l acc-l-${e.cle}">
        <span class="acc-l-haut"><b>${esc(a.demandeur || 'L\'équipe')}</b><span class="acc-etat acc-etat-${e.cle}">${esc(e.texte)}</span></span>
        <span class="acc-l-motif">« ${esc(a.motif)} » · demandé ${esc(quand(a.demandeLe))}${a.modifier ? ', pour modifier' : ', pour lire'}${a.heures ? ` · accordé pour ${esc(duree(a.heures))}${a.accordePar ? ` par ${esc(a.accordePar)}` : ''}${a.modifier && !a.modifierAccorde ? ', en lecture seulement' : ''}` : ''}</span>
        ${a.etat === 'demande' ? `<span class="acc-gestes">${boutonsDemande(a)}</span>` : ''}
        ${a.etat === 'actif' ? `<span class="acc-gestes"><button type="button" class="btn" data-acces-retirer="${esc(a.id)}">Retirer l'accès</button><span class="small muted">Il reste ${esc(reste(a.fin))}.</span></span>` : ''}
        ${a.etat !== 'demande' && a.etat !== 'refuse' ? `<details class="acc-lu"${a.etat === 'actif' ? ' open' : ''}><summary>${a.modifierAccorde ? pagesLues(a) : lectures.length ? `${lectures.length === 1 ? 'Une page lue' : `${lectures.length} pages lues`}` : 'Aucune page lue'}</summary>
          ${lectures.length ? `<ol>${lectures.map((/** @type {any} */ l) => `<li><span>${esc(nom(l.page))}</span><span class="small muted">${esc(quand(l.le))}</span></li>`).join('')}</ol>` : ''}</details>` : ''}
        ${a.modifierAccorde ? (nChangements(a) ? `<div class="acc-fait-l"><b class="small">Ce qui a changé</b><ul>${changements(a).map((/** @type {any} */ c) => `<li>${esc(maj1(unChangement(c)))}</li>`).join('')}</ul></div>` : '<p class="small muted">Rien n\'a changé dans ton dossier.</p>') : ''}
      </li>`;
    };
    el.innerHTML = `<p class="small">Le support ne lit ton dossier, et n'y change quelque chose, qu'avec ton accord, pour le temps que tu choisis. Chaque page ouverte et ce qui a changé sont notés ici ; en lecture, jamais la paie.</p>
      <ul class="acc-liste">${lu.acces.slice(0, 20).map(ligne).join('')}</ul>`;
    brancher(el);
  }
  /** @param {HTMLElement} el @param {{ toast?: (t: string, erreur?: boolean) => void, nomDePage?: (p: string) => string }} o */
  function panneau(el, o) {
    options = { ...options, ...o };
    el.setAttribute('data-acces-panneau', '');
    dessinerPanneau(el);
    void relire();
  }

  w.SkanAcces = {
    /** @param {HTMLElement | null} view @param {{ toast?: (t: string, erreur?: boolean) => void, nomDePage?: (p: string) => string }} [o] */
    poser: (view, o) => { if (o) options = { ...options, ...o }; demarrer(); poser(view); },
    panneau,
    relire,
  };

  // ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
  // Chez le support : la lecture.
  // ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
  // (1.390.484 ; 0328) MODIFIER, avec l'accord du client : « ?support=<accès>&modifier=1 ». L'application s'ouvre alors par une session à
  // cette entreprise et pour cet accès, sous le nom de la personne du support, que la console lui rend une fois. Elle vit dans l'onglet, jamais
  // dans l'adresse, ni sur le poste (poste.js) ; elle tombe avec l'accès. Tant qu'elle n'est pas là, rien ne s'ouvre.
  const GARDE = 'skanfact.intervention', q = new URLSearchParams(location.search), accesDemande = q.get('support') || '';
  const modifie = !!accesDemande && q.get('modifier') === '1';
  /** @type {{ acces: string, entreprise: string, jeton: string | null, fin: string, nom: string, moi: string } | null} */ let entree = null;
  // La page fermée, avec sa raison ; et le support dans ce dossier (pont.js, `duSupport`), qu'il lise ou qu'il modifie.
  let fermee = /** @type {string | null} */ (null);
  const cote = () => (w.skanfact && w.skanfact.duSupport) || null;
  async function entrer() {
    /** @type {string | null} */ let console1 = null;
    try { console1 = sessionStorage.getItem('skanfact.console.jeton'); } catch { /* stockage refusé : la console le dira */ }
    if (!console1) { location.replace('/console/'); return; }
    try {
      const r = await fetch(`/v1/console/support/acces/${encodeURIComponent(accesDemande)}/entrer`, { method: 'POST', headers: { authorization: `Bearer ${console1}` }, cache: 'no-store' });
      if (r.status === 401) { location.replace('/console/'); return; }
      const x = await r.json().catch(() => ({}));
      if (r.status !== 201 || !x.jeton) { fermer(typeof x.motif === 'string' ? x.motif : 'le serveur a rencontré une erreur : réessaie dans un instant'); return; }
      // Une adresse retouchée à la main : cet accès ouvre un autre dossier.
      if (x.entreprise !== q.get('e')) { fermer('cette adresse ne correspond pas à l\'accès accordé'); return; }
      sessionStorage.setItem(GARDE, JSON.stringify({ acces: accesDemande, entreprise: x.entreprise, jeton: x.jeton, fin: x.fin, nom: x.nom, moi: x.moi }));
      location.reload();
    } catch { fermer('le serveur ne répond pas : vérifie ta connexion, puis réessaie'); }
  }
  const oublier = () => { try { sessionStorage.removeItem(GARDE); } catch { /* rien à retirer */ } };
  // La session ne répond plus : l'accès retiré, rendu, échu, ou une heure sans rien faire (celui-là se rouvre d'un clic, tant qu'il court).
  /** @param {any} r */
  function finie(r) {
    oublier();
    fermer(r && typeof r.motif === 'string' && r.intervention ? r.motif : 'ta session s\'est refermée', { rouvrir: !r || !r.intervention || r.intervention === 'inactif' });
  }

  /** @param {string} m @param {{ titre?: string, sous?: string, rouvrir?: boolean }} [o] */
  function fermer(m, o = {}) {
    if (fermee !== null) return;
    fermee = m;
    if (!document.body) { document.addEventListener('DOMContentLoaded', () => { fermee = null; fermer(m, o); }, { once: true }); return; }
    const l = cote(), ent = (l && l.entreprise) || (entree && entree.entreprise) || q.get('e') || '';
    const retour = /^[0-9a-f-]{36}$/.test(ent) ? `/console/#/clients/${encodeURIComponent(ent)}?onglet=support` : '/console/';
    // Une saisie en cours ne retient plus la page : elle ne peut plus s'enregistrer ici.
    window.onbeforeunload = null;
    const el = document.createElement('div');
    el.className = 'lec-ferme';
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'lec-ferme-titre');
    const titre = o.titre || (o.rouvrir ? 'Ce dossier s\'est refermé' : modifie ? 'L\'accès à ce dossier est fermé' : 'La lecture de ce dossier est fermée');
    const sous = o.sous || (o.rouvrir ? 'Ce que tu as enregistré est chez le client, noté à ton nom. Son accord court encore : tu peux y revenir.'
      : modifie ? 'Ce que tu as enregistré est chez le client, noté à ton nom. Pour y revenir, demande-lui un nouvel accès depuis la console.'
        : 'Rien n\'a été écrit chez le client. Pour le relire, demande-lui un nouvel accès depuis la console.');
    el.innerHTML = `<div class="lec-ferme-carte"><span class="acc-ic">${CLE}</span>
      <h2 id="lec-ferme-titre">${esc(titre)}</h2>
      ${m ? `<p>${esc(phrase(m))}</p>` : ''}
      <p class="small muted">${esc(sous)}</p>
      <span class="acc-gestes">${o.rouvrir ? '<button type="button" class="btn btn-primary" data-rouvrir>Rouvrir le dossier</button>' : ''}<a class="btn${o.rouvrir ? '' : ' btn-primary'}" href="${esc(retour)}">Revenir à la console</a></span></div>`;
    document.body.appendChild(el);
    const rouvrir = /** @type {HTMLElement | null} */ (el.querySelector('[data-rouvrir]'));
    if (rouvrir) rouvrir.onclick = () => location.reload();
    // Ce que la page montrait ne reste pas derrière la fenêtre : l'accès ne court plus, le dossier ne se lit plus.
    const v = document.getElementById('view');
    if (v) {
      const vider = () => { if (v.firstChild) v.replaceChildren(); };
      vider();
      v.setAttribute('inert', '');
      // Le routeur de l'application peut encore dessiner une page après la fermeture (celle qu'on venait de demander, ou
      // la suivante) : ce qui s'y dessine s'efface aussi. Vu sur GitHub, sur une machine lente (1.6.0).
      new MutationObserver(vider).observe(v, { childList: true });
    }
    const premier = /** @type {HTMLElement | null} */ (rouvrir || el.querySelector('a'));
    if (premier) premier.focus();
  }
  // « J'ai fini » demande une fois : pour revenir, il faudra redéranger le client. Le bouton qui rend l'accès n'est pas sous le doigt.
  let rendre = false;
  /** @param {HTMLElement | null} view */
  function poserLecture(view) {
    const l = cote();
    if (!view || !l || fermee !== null) return;
    laBarreDuSupport(l);
    const fin = l.fin();
    let el = /** @type {HTMLElement | null} */ (view.querySelector(':scope > .lec-bandeau'));
    if (!el) {
      el = document.createElement('div');
      el.className = `banner lec-bandeau${l.modifie ? ' lec-modifie' : ''}`;
      el.setAttribute('role', 'status');
      view.insertBefore(el, view.firstChild);
      tenir(view, poserLecture, true);
    }
    // (1.390.483) « Lecture seule : ton rôle te laisse lire les achats… » est la phrase d'un membre de l'entreprise : la bande a déjà tout dit.
    if (!l.modifie) view.querySelectorAll('.banner, .bandeau').forEach((b) => { if (b !== el && /^\s*Lecture seule/.test(b.textContent || '')) b.remove(); });
    // Le nom que la console montre (lu avec le dossier), sinon celui de la fiche société.
    const nomClient = String((l.nom && l.nom()) || (((w.__data) || {}).company || {}).name || 'ce client');
    const accorde = fin ? `Accordé ${esc(jusqua(fin))} (il reste ${esc(reste(fin))}). ` : '';
    const versConsole = `<a class="btn btn-sm" href="/console/#/clients/${encodeURIComponent(l.entreprise)}?onglet=support">Revenir à la console</a>`;
    const html = !l.modifie ? `<span class="acc-ic">${OEIL}</span>
      <span class="acc-texte"><b>Lecture pour le support : le dossier ${esc(w.SkanCompta.deNom(nomClient))}</b>
        <span class="acc-sous">${accorde}Rien de ce que tu fais ici ne s'enregistre ; chaque page que tu ouvres est notée, et le client la voit.</span></span>
      <span class="acc-gestes">${versConsole}</span>`
      : rendre ? `<span class="acc-ic">${CLE}</span>
      <span class="acc-texte"><b>Rendre l'accès au dossier ${esc(w.SkanCompta.deNom(nomClient))} ?</b>
        <span class="acc-sous">Ce que tu as enregistré reste chez le client. Pour revenir ici, il faudra lui redemander un accès.</span></span>
      <span class="acc-gestes"><button type="button" class="btn btn-sm" data-lec-rendre>Rendre l'accès</button><button type="button" class="btn btn-sm" data-lec-rester>Rester ici</button></span>`
        : `<span class="acc-ic">${CRAYON}</span>
      <span class="acc-texte"><b>Tu modifies le dossier ${esc(w.SkanCompta.deNom(nomClient))}</b>
        <span class="acc-sous">${accorde}Chaque changement est noté à ton nom, et le client le voit. Son équipe, son abonnement, son RIB et sa signature restent à lui.</span></span>
      <span class="acc-gestes">${versConsole}<button type="button" class="btn btn-sm" data-lec-fini>J'ai fini</button></span>`;
    // Redessinée seulement quand ce qu'elle dit a changé (la bande tient la page : elle se relit à chaque dessin).
    if (posee.get(el) === html) return;
    posee.set(el, html); el.innerHTML = html;
    const surClic = (/** @type {string} */ s, /** @type {(b: HTMLElement) => void} */ faire) => { const b = /** @type {HTMLElement | null} */ (el && el.querySelector(s)); if (b) b.onclick = () => faire(b); };
    surClic('[data-lec-fini]', () => { rendre = true; poserLecture(view); });
    surClic('[data-lec-rester]', () => { rendre = false; poserLecture(view); });
    surClic('[data-lec-rendre]', (b) => { void rendreLAcces(l, nomClient, b); });
  }
  /** @type {WeakMap<HTMLElement, string>} */ const posee = new WeakMap();
  /** @param {any} l @param {string} nomClient @param {HTMLElement} bouton */
  async function rendreLAcces(l, nomClient, bouton) {
    bouton.setAttribute('disabled', '');
    try {
      // Ce qui vient d'être changé part d'abord : après, rien ne s'enregistre plus ici.
      if (typeof w.__enregistrerMaintenant === 'function') await w.__enregistrerMaintenant();
      await l.rendre();
      oublier();
      fermer('', { titre: `Tu as rendu l'accès au dossier ${w.SkanCompta.deNom(nomClient)}`, sous: 'Ce que tu as enregistré est chez le client, noté à ton nom. Pour y revenir, demande-lui un nouvel accès depuis la console.' });
    } catch (e) {
      bouton.removeAttribute('disabled');
      const s = bouton.closest('.lec-bandeau')?.querySelector('.acc-sous');
      if (s) s.textContent = phrase(motif(e));
    }
  }
  // La barre pendant la lecture : ce qui parle à la personne de l'entreprise (changer d'entreprise, les nouvelles, « Me guider »)
  // s'efface ; le nom du client reste, et le pied dit qui lit, ou qui modifie.
  let barrePrete = false;
  /** @param {any} l */
  function laBarreDuSupport(l) {
    if (barrePrete) return;
    barrePrete = true;
    document.body.classList.add('du-support', l.modifie ? 'support-modifie' : 'lecture-support');
    const b = /** @type {HTMLButtonElement | null} */ (document.getElementById('brand-btn'));
    if (b) b.disabled = true;
  }
  // La fin de l'accès ferme la page à l'heure dite, sans attendre une lecture.
  setInterval(() => {
    const l = cote();
    if (!l || fermee !== null) return;
    const fin = l.fin();
    if (fin && Date.parse(fin) <= Date.now()) { oublier(); fermer('cet accès est fini : ses heures sont passées'); } else poserLecture(document.getElementById('view'));
  }, 30_000);
  // À l'ouverture : la session déjà rendue à cet onglet, sinon on la demande.
  if (modifie) {
    try { const x = JSON.parse(sessionStorage.getItem(GARDE) || 'null'); if (x && x.acces === accesDemande && x.entreprise === q.get('e') && x.jeton) entree = x; } catch { /* illisible : on redemande */ }
    if (!entree) { entree = { acces: accesDemande, entreprise: '', jeton: null, fin: '', nom: '', moi: '' }; void entrer(); }
  }
  w.SkanLecture = { poser: poserLecture, fermer, intervention: () => entree, finie };
})();
