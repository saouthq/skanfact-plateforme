// @ts-check
// Le pont du socle, côté Cabinet (1.332.0 ; docs/cadrage/17-rangement.md § 3.3 : ce qu'un module demande de neuf au pont
// s'écrit dans son dossier, assemblé à la suite du pont). Le support de SkanFact : le cabinet écrit à l'équipe, relit SES
// demandes et leurs réponses (serveur/support/routes.ts, base 0206). Il parle au serveur par la porte que le pont pose au
// socle (`Socle.porte('pont').appel`) et ajoute `supportEnLigne` à `window.cabinet` : l'écran sait par lui qu'il est en
// ligne (sur le bureau, la même clé n'existe pas, et « Signaler un problème » garde son rapport).
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  // (1.362.5) Un mois que le client a CLÔTURÉ chez lui sans une écriture est un mois vide, pas un mois qui manque. Le cabinet lui
  // réclamait « juillet, août et septembre · rien reçu » et « 8 mois sans écriture » le jour où il venait de les déclarer finis.
  // Le portefeuille porte sa clôture (`clotureClient`, base 0213) ; le pont (`moisVersPaquets`) passe ici ses paquets, et ces
  // mois-là reviennent avec `vide` et le jour de la clôture : du premier mois de ses livres jusqu'au dernier mois clos EN ENTIER,
  // jamais le mois en cours, jamais avant ses livres. Pur : il ne parle à personne, et il sert avant la vérification du cabinet.
  w.SkanMoisClos = Object.freeze({
    /** @param {any} K @param {any[]} paquets @param {{ jusqua: string, le: string | null } | undefined} cloture @returns {any[]} */
    completer(K, paquets, cloture) {
      const premier = paquets.map((p) => p.month).sort()[0];
      const jusqua = cloture && cloture.jusqua ? cloture.jusqua.slice(0, 7) : '';
      // Un mois n'est clos en entier que si la clôture va jusqu'à son dernier jour.
      const finDe = (/** @type {string} */ m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
      const dernierClos = !jusqua ? '' : finDe(jusqua) === cloture?.jusqua ? jusqua : K.addMonth(jusqua, -1);
      const fini = K.addMonth(K.today().slice(0, 7), -1);
      const fin = dernierClos < fini ? dernierClos : fini;
      if (!premier || !fin || premier > fin) return paquets;
      const vus = new Set(paquets.map((p) => p.month));
      /** @type {any[]} */ const vides = [];
      for (const m of K.monthsBetween(premier, fin)) {
        if (vus.has(m)) continue;
        vides.push({ month: m, label: K.monthLabel(m), definitive: true, receivedAt: Date.parse(String(cloture?.le || '')) || null,
          figures: { ca: 0, devise: 'DT' }, vide: true, closLe: cloture?.le || null });
      }
      return paquets.concat(vides);
    },
  });
  // (1.390.399) Ce qui arrive à un mois déposé se déclare dans le premier mois pas encore déposé, d'une année à l'autre : le livre
  // d'une année connaît les déclarations de la suivante (`suivant`), et ce que celle d'avant, déposée jusqu'en décembre, laisse à
  // déclarer (`avant`, compta.js `etatEnFinDExercice`). L'année d'avant ne se lit que si une pièce y est arrivée après un dépôt,
  // et se garde une minute : ouvrir un dossier ne lit pas deux ans d'écritures pour rien. Pur : le pont donne de quoi lire.
  /** @type {Map<string, { gestes: number, le: number, etat: any }>} */ const finsLues = new Map();
  w.SkanExercices = Object.freeze({
    /** @param {any} KC @param {{ cle: string, livre: any, annee: number, d: any, suivantOuvert: boolean, comptesChoisis: boolean, gestes: () => number, lire: (annee: number) => Promise<any> }} o @param {number} [loin] */
    async lier(KC, o, loin = 0) {
      const { livre, annee, d } = o, deposee = (/** @type {any} */ x) => !!(x.deposee && x.deposee.le);
      livre.declarations = d.ici;
      if (o.suivantOuvert || d.apres.length) livre.suivant = { declarations: d.apres };
      if (!(d.tardives || o.comptesChoisis) || !d.avant.some((/** @type {any} */ x) => x.periode === `${annee - 1}-12` && deposee(x))) return;
      // Plus loin en arrière, seulement si cette année-là a repris quelque chose de la précédente.
      if (loin && !d.ici.some((/** @type {any} */ x) => deposee(x) && Object.keys(x.cases).some((k) => /Retard$/.test(k)))) return;
      if (loin > 1) { livre.avantNonLu = true; return; }
      const cle = `${o.cle}:${annee - 1}`, garde = finsLues.get(cle);
      if (garde && garde.gestes === o.gestes() && Date.now() - garde.le < 60000) { livre.avant = garde.etat; return; }
      const lue = await o.lire(annee - 1);
      await w.SkanExercices.lier(KC, { ...o, livre: lue.livre, annee: annee - 1, d: lue.d, suivantOuvert: true }, loin + 1);
      livre.avant = KC.etatEnFinDExercice(lue.livre);
      finsLues.set(cle, { gestes: o.gestes(), le: Date.now(), etat: livre.avant });
    },
  });
  if (!w.cabinet || !w.Socle) return;
  /** @type {(methode: string, chemin: string, corps?: unknown) => Promise<any>} */
  const appel = w.Socle.porte('pont').appel;
  const cabinet = new URLSearchParams(location.search).get('c') || '';
  if (!/^[0-9a-f-]{36}$/.test(cabinet)) return;
  const base = `/cabinets/${cabinet}`;
  w.cabinet.supportEnLigne = Object.freeze({
    // La page « Tes demandes au support » (plateforme/support.js) appelle des chemins `/support…` : ceux du cabinet.
    appel: (/** @type {string} */ methode, /** @type {string} */ chemin, /** @type {unknown} */ corps) => appel(methode, `${base}${chemin}`, corps),
    ecrire: (/** @type {{ sujet: string, texte: string, version?: string | null, page?: string | null }} */ d) => appel('POST', `${base}/support`, d),
    attente: () => appel('GET', `${base}/support/attente`),
  });
  // (1.390.415) La demande du mois : ce qui manque à chaque dossier pour ce mois (serveur/cabinet/manques.ts). Une lecture ;
  // la demande, elle, part par la conversation (`relancerDossier`).
  w.cabinet.manques = (/** @type {string} */ mois) => appel('GET', `${base}/manques?mois=${mois}`);
  // (1.333.0) Réglages › Données et sécurité › Tes données : ce que la veille du serveur a vu des copies (base 0207), dit par
  // le module partagé avec l'entreprise (plateforme/sauvegardes.js). Une lecture refusée se dit à la place du panneau.
  w.cabinet.dessinerSauvegardes = async (/** @type {HTMLElement} */ el) => {
    /** @type {any} */ let s;
    try { s = await appel('GET', `${base}/sauvegardes`); } catch (x) {
      const p = document.createElement('p');
      p.className = 'small';
      p.setAttribute('role', 'alert');
      p.textContent = x instanceof Error ? x.message : String(x);
      el.replaceChildren(p);
      return;
    }
    el.innerHTML = w.SkanSauvegardes.etat(s);
  };
})();
