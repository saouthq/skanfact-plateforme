// @ts-check
// L'abonnement de l'entreprise (lot « les fonctions qui manquent », 12/10/2026 ; migration 0082, docs/abonnement.md ;
// skanfact docs/cadrage/07-offres-et-prix.md). Le serveur DÉDUIT l'état (essai, actif, en retard, lecture seule) ; cette
// page ne fait que le dire, à trois endroits de la v10 qui existaient pour sa licence :
//   - la pastille du bas de la barre (`licenceBanner`), calme pendant l'essai, orange la dernière semaine, rouge quand
//     l'échéance est passée (8.0.1 : une échéance qui ferme quelque chose se voit dès le premier jour) ;
//   - la carte de l'essai, sur l'accueil (`carteEssai`) ;
//   - la porte de création (`licenceBlock`), sur chaque point de création de la v10 : en lecture seule, la création est
//     refusée AVANT le geste, en le disant. Lire, imprimer, exporter, corriger : toujours (6.4.0, jamais de données en
//     otage).
// Et l'onglet « Ton abonnement » des Paramètres, pour qui le gère (le propriétaire, un administrateur) : l'état, les
// offres et leurs prix (ceux du jour, lus au serveur), ce qui se passe à l'échéance, l'histoire de l'abonnement, et ses
// factures (14b ; docs/abonnement.md B5) : celles que l'entreprise SkanFact lui a émises, chacune telle qu'elle
// s'imprime, et « Payer en ligne » pour celle qui doit encore.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);

  /** @typedef {{ aujourdhui?: string, etat: 'essai' | 'actif' | 'en_retard' | 'lecture_seule' | 'hors', jusquAu?: string, jours?: number,
   *   offre?: string, periodicite?: string, resilie?: boolean, echeance?: string, lectureSeuleLe?: string, apresEssai?: boolean, attend?: boolean,
   *   depuis?: string, raison?: string, fermes?: string[] }} Etat */

  /** @param {unknown} v */
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c] || c);
  // Un jour de calendrier tel qu'on le lit : 19/11/2026.
  /** @param {string | undefined} j */
  const jour = (j) => (j && /^\d{4}-\d{2}-\d{2}$/.test(j) ? `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}` : '');
  // Le jour de Tunis d'un instant (un instant n'est pas un jour : passé 23 h en UTC, c'est déjà le lendemain à Tunis).
  /** @param {string} instant */
  const jourIso = (instant) => {
    const d = new Date(instant);
    if (Number.isNaN(d.getTime())) return String(instant).slice(0, 10);
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  };
  /** @param {string} instant */
  const jourDeTunis = (instant) => jour(jourIso(instant));
  /** @param {number} n @param {string} un @param {string} [plusieurs] */
  const pl = (n, un, plusieurs) => `${n}\u00a0${n > 1 ? (plusieurs || `${un}s`) : un}`;
  // Un montant du serveur (« 390.000 ») : 390 DT ; 39,500 DT s'il a des millimes, ou si un montant voisin en a
  // (`millimes`) : « 12 DT par an ou 1,200 DT par mois » se lisait « mille deux cents » (recette du 20/10/2026).
  /** @param {string} t @param {boolean} [millimes] */
  function montant(t, millimes = false) {
    const [e = '0', d = ''] = String(t).split('.');
    const entier = e.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
    return `${entier}${/^0*$/.test(d) && !millimes ? '' : `,${d.padEnd(3, '0')}`}\u00a0DT`;
  }
  // Deux prix lus côte à côte (par an, par mois) s'écrivent de la même façon : avec leurs millimes dès que l'un en a.
  /** @param {...(string | undefined)} prix */
  const avecMillimes = (...prix) => prix.some((x) => x && !/^0*$/.test(String(x).split('.')[1] || ''));

  // Les factures de l'abonnement (14b ; docs/abonnement.md B5) : la pièce telle que SkanFact l'imprime, par le gabarit de
  // la v10 (`SkanCore`, chargé avec l'application), comme l'espace client la montre à tout client.
  /** @returns {any} */
  const core = () => /** @type {any} */ (window).SkanCore;
  // Les nombres non entiers d'une pièce arrivent en texte exact ({ "~n": "39.5" }), comme le dossier les garde.
  /** @param {unknown} v @returns {any} */
  function decoder(v) {
    if (Array.isArray(v)) return v.map(decoder);
    if (v && typeof v === 'object') {
      const cles = Object.keys(v);
      if (cles.length === 1 && cles[0] === '~n') return Number(/** @type {any} */ (v)['~n']);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decoder(x)]));
    }
    return v;
  }
  // Un montant de pièce, comme la pièce l'écrit (« 47,410 DT ») : la même fonction que la facture imprimée.
  /** @param {string | null} x @param {string} d */
  const somme = (x, d) => core().money(Number(x), d === 'TND' ? 'DT' : d);
  const ETATS_FACTURE = /** @type {Record<string, string>} */ ({ a_payer: 'À payer', en_retard: 'En retard', partielle: 'Payée en partie', payee: 'Payée', annulee: 'Annulée' });
  const DOIT = ['a_payer', 'en_retard', 'partielle'];

  // Ce que chaque offre contient (skanfact docs/cadrage/07-offres-et-prix.md) : une phrase par ligne, comme on lit une
  // offre — pas un paragraphe qu'on ne relit pas. Les fonctions sont celles de l'application ; les nombres (caisses,
  // établissements, salariés) et les modules (la paie, la comptabilité complète) viennent du serveur, que la direction
  // règle dans la console (0105) : aucun nombre n'est écrit ici.
  /** @typedef {{ caisses?: number | null, etablissements?: number | null, salaries?: number | null, paie?: number | null, compta?: number | null, stock?: number | null, pilotage?: number | null }} Contenu */
  const OFFRES = /** @type {Record<string, { nom: string, pour: string, de: string }>} */ ({
    essentiel: { nom: 'Essentiel', pour: 'Tout ce qu\'il faut pour vendre, encaisser et déclarer.', de: 'd\'Essentiel' },
    complet: { nom: 'Complet', pour: 'Pour une entreprise qui paie des salariés et tient sa comptabilité.', de: 'de Complet' },
  });
  const MOTS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze',
    'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf', 'vingt'];
  // Un nombre comme on l'écrit dans une phrase : en lettres jusqu'à vingt (« une caisse », « deux établissements »), en
  // chiffres au-delà.
  /** @param {number} n @param {boolean} [feminin] */
  const enMots = (n, feminin) => (n === 1 && feminin ? 'une' : MOTS[n] || String(n));
  /** @param {string} t */
  const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  /** @param {number} n @param {string} un @param {string} plusieurs @param {boolean} [feminin] */
  const compte = (n, un, plusieurs, feminin) => `${enMots(n, feminin)} ${n > 1 ? plusieurs : un}`;
  /** @param {unknown} v @returns {number | null} */
  const nombreDe = (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);
  const MODULES = /** @type {Record<string, string>} */ ({ paie: 'la paie', compta: 'la comptabilité complète', stock: 'le stock', pilotage: 'la trésorerie et les affaires' });
  // (1.388.78) Ceux qui s'achètent seuls ; le stock et la trésorerie, eux, viennent avec l'offre qui les comprend.
  const ACHETABLES = ['paie', 'compta'];
  /** @param {string[]} ms */
  // (1.390.99, NCONS-4) « la paie, la comptabilité complète et le stock » : une virgule avant le dernier, jamais « et … et ».
  const enListe = (ms) => { const n = ms.map((m) => MODULES[m] || m); return n.length > 1 ? `${n.slice(0, -1).join(', ')} et ${n[n.length - 1]}` : n.join(''); };

  // (1.390.364, décision de Skander du 22/12/2026) L'offre ne vend pas ce que l'écran dit « arrive bientôt » : tant que la
  // caisse n'est pas ouverte (`__aVenir`, l'état des modules réglé dans la console), ni les cartes, ni les ajouts, ni les
  // changements annoncés n'en parlent. Le jour où elle s'ouvre, elle y revient d'elle-même.
  const caisseAVenir = () => (Array.isArray(w.__aVenir) ? w.__aVenir : []).includes('caisse');
  // (1.390.388, Y23) La facture électronique et le paiement en ligne restent dans l'offre (l'une est une obligation qui vient,
  // l'autre se branche), mais la carte dit « à venir » tant que l'écran le dit : elle les cochait comme déjà là. La ligne
  // porte cette fin, que la page rend en étiquette.
  const A_VENIR = ' (à venir)';
  /** @param {string} module */
  const plusTard = (module) => (Array.isArray(w.__aVenir) ? w.__aVenir : []).includes(module);

  // Les lignes d'une carte : les fonctions de l'offre, puis ce qu'elle compte. Un nombre inconnu ne se dit pas.
  /** @param {string} k @param {Contenu} c @param {Contenu} [essentiel] */
  function inclusDe(k, c, essentiel) {
    const caisses = nombreDe(c.caisses), etab = nombreDe(c.etablissements), salaries = nombreDe(c.salaries);
    const paie = c.paie === 1 ? `La paie${salaries !== null ? `, jusqu'à ${compte(salaries, 'salarié', 'salariés')}` : ''}` : '';
    const compta = c.compta === 1 ? 'La comptabilité complète' : '';
    const lesCaisses = caisses === null || caisseAVenir() ? '' : caisses === 0 ? 'Pas de caisse au comptoir' : majuscule(`${compte(caisses, 'caisse', 'caisses', true)} au comptoir`);
    const equipe = `Des utilisateurs sans limite${etab === null ? '' : `, ${etab === 0 ? 'sans établissement' : compte(etab, 'établissement', 'établissements')}`}`;
    // (1.388.78) Le stock et la trésorerie se règlent par offre : une offre qui ne les comprend pas ne les annonce pas, et
    // Complet les nomme quand Essentiel ne les a pas.
    const sansStock = c.stock === 0, sansTreso = c.pilotage === 0;
    if (k === 'complet') {
      const e = essentiel || {};
      return ['Tout Essentiel', paie, compta, !sansStock && e.stock === 0 ? 'Le stock' : '', !sansTreso && e.pilotage === 0 ? 'La banque, la trésorerie et les affaires' : '',
        lesCaisses, equipe].filter(Boolean);
    }
    return ['Devis, factures, avoirs, clients et catalogue', sansStock ? 'Achats et fournisseurs' : 'Achats, fournisseurs et stock', lesCaisses, sansTreso ? '' : 'La banque et la trésorerie',
      ...(plusTard('efacture') ? ['La retenue à la source et la déclaration du mois', `La facture électronique${A_VENIR}`] : ['La facture électronique, la retenue à la source et la déclaration du mois']),
      ...(plusTard('paiement') ? ['L\'espace client', `Le paiement en ligne${A_VENIR}`] : ['L\'espace client et le paiement en ligne']),
      'Ton comptable dans les mêmes données', paie, compta, equipe].filter(Boolean);
  }

  // Ce qui changera à une date (0105), comme on l'annonce sous le prix : « À partir du 01/12/2026 : trois caisses
  // comprises. »
  /** @param {{ quoi: string, nombre: number, aPartirDu: string }} v */
  function changementEnClair(v) {
    const n = v.nombre;
    const quoi = v.quoi === 'caisses' ? (caisseAVenir() ? '' : n === 0 ? 'plus aucune caisse comprise' : `${compte(n, 'caisse', 'caisses', true)} comprise${n > 1 ? 's' : ''}`)
      : v.quoi === 'etablissements' ? (n === 0 ? 'plus aucun établissement compris' : `${compte(n, 'établissement', 'établissements')} compris`)
        : v.quoi === 'salaries' ? `la paie compte jusqu'à ${compte(n, 'salarié', 'salariés')}`
          : v.quoi === 'stock' ? (n === 1 ? 'le stock compris' : 'le stock n\'est plus compris')
            : v.quoi === 'pilotage' ? (n === 1 ? 'la trésorerie et les affaires comprises' : 'la trésorerie et les affaires ne sont plus comprises')
              : MODULES[v.quoi] ? (n === 1 ? `${MODULES[v.quoi]} comprise` : `${MODULES[v.quoi]} n'est plus comprise : elle s'achète seule`) : '';
    return quoi ? `À partir du ${jour(v.aPartirDu)} : ${quoi}.` : '';
  }

  // Ce qui s'ajoute à l'offre (14c ; skanfact docs/cadrage/07-offres-et-prix.md, « Au-delà de l'offre ») : ce que chaque
  // ligne compte, et ce que chaque offre en comprend déjà (le contenu du jour). Les prix sont ceux du jour, lus au
  // serveur ; une ligne sans prix ne s'affiche pas, ni un module que les deux offres contiennent.
  // `compte` : ce que l'entreprise en utilise (0100, plateforme.comptes_de_l_entreprise), et comment le dire.
  /** @typedef {{ essentiel?: Contenu, complet?: Contenu }} Contenus */
  const EN_PLUS = /** @type {{ option: string, nom: string, compris: (c: Contenus) => string, compte?: string, mot?: [string, string], feminin?: boolean }[]} */ ([
    { option: 'caisse', nom: 'Une caisse de plus', compris: (c) => comprend(c, 'caisses', true), compte: 'caisses', mot: ['caisse', 'caisses'], feminin: true },
    { option: 'etablissement', nom: 'Un établissement de plus', compris: (c) => comprend(c, 'etablissements'), compte: 'etablissements', mot: ['établissement', 'établissements'] },
    { option: 'salarie', nom: 'Un salarié de plus dans la paie', compris: (c) => {
      const e = nombreDe(c.essentiel?.salaries), x = nombreDe(c.complet?.salaries);
      return e === null || x === null ? '' : `La paie en comprend ${enMots(e)} sur Essentiel, ${enMots(x)} sur Complet.`;
    }, compte: 'salaries', mot: ['salarié', 'salariés'] },
    { option: 'module_paie', nom: 'La paie, seule', compris: (c) => seule(c, 'paie') },
    { option: 'module_compta', nom: 'La comptabilité complète, seule', compris: (c) => seule(c, 'compta') },
  ]);
  /** @param {Contenus} c @param {'caisses' | 'etablissements'} quoi @param {boolean} [feminin] */
  function comprend(c, quoi, feminin) {
    const e = nombreDe(c.essentiel?.[quoi]), x = nombreDe(c.complet?.[quoi]);
    if (e === null || x === null) return '';
    const aucun = feminin ? 'aucune' : 'aucun';
    return `Essentiel ${e === 0 ? `n'en comprend ${aucun}` : `en comprend ${enMots(e, feminin)}`} ; Complet, ${x === 0 ? aucun : enMots(x, feminin)}.`;
  }
  // Un module acheté seul : sur l'offre qui ne le contient pas. Vide quand les deux le contiennent (la ligne se tait).
  /** @param {Contenus} c @param {'paie' | 'compta'} m */
  function seule(c, m) {
    const e = c.essentiel?.[m], x = c.complet?.[m];
    if (e === 1 && x === 1) return '';
    if (e === 0 && x === 1) return 'Sur Essentiel ; Complet la contient.';
    if (e === 1 && x === 0) return 'Sur Complet ; Essentiel la contient.';
    return e === 0 && x === 0 ? 'Sur Essentiel comme sur Complet : aucune offre ne la contient.' : '';
  }
  /** @param {string | undefined} o */
  const nomOffre = (o) => (o && OFFRES[o] ? OFFRES[o].nom : 'Abonnement');

  // Sur la carte de son offre (14c) : les modules achetés en plus, et ceux qu'elle ne contient pas (`fermes`, la même
  // fonction que la porte du serveur) — ce qui existe s'y lit, rien de nouveau ne s'y crée.
  /** @param {string} k @param {Contenus} contenus @param {unknown} modules @param {unknown} fermes */
  function ceQuiNEstPasDansLOffre(k, contenus, modules, fermes) {
    const o = OFFRES[k], autre = k === 'essentiel' ? 'complet' : 'essentiel';
    if (!o) return '';
    const ici = contenus[/** @type {'essentiel' | 'complet'} */ (k)] || {};
    const achetes = (Array.isArray(modules) ? modules : []).filter((m) => MODULES[m] && ici[/** @type {'paie' | 'compta'} */ (m)] === 0);
    const ferme = (Array.isArray(fermes) ? fermes : []).filter((m) => MODULES[m]);
    const phrases = [];
    if (achetes.length) phrases.push(`${majuscule(enListe(achetes))} ${achetes.length > 1 ? 'sont achetées' : 'est achetée'} en plus ${o.de}.`);
    if (ferme.length) {
      const la = contenus[/** @type {'essentiel' | 'complet'} */ (autre)] || {};
      const ailleurs = ferme.every((m) => la[/** @type {'paie' | 'compta'} */ (m)] === 1);
      const sujet = majuscule(enListe(ferme)), plus = ferme.length > 1;
      // (1.388.78) « s'achète seule » ne se dit que de ce qui s'achète seul (la paie, la comptabilité complète).
      const achetable = ferme.every((m) => ACHETABLES.includes(m));
      phrases.push(ailleurs ? `${sujet} ${plus ? 'sont' : 'est'} dans ${nomOffre(autre)} : ce qui existe se lit, mais rien de nouveau ne s'y crée.`
        : `${sujet} ${plus ? 'ne sont pas' : 'n\'est pas'} dans ${o.nom} : ce qui existe se lit, mais rien de nouveau ne s'y crée${achetable ? ` ; ${plus ? 'elles s\'achètent seules' : 'elle s\'achète seule'}` : ''}.`);
    }
    return phrases.join(' ');
  }

  // Pourquoi l'entreprise est en lecture seule, en une phrase.
  /** @param {Etat} e */
  const pourquoi = (e) => ({
    essai_termine: 'L\'essai est terminé.', non_renouvele: 'L\'abonnement n\'a pas été renouvelé.',
    resilie: 'L\'abonnement a été résilié.', suspendu: 'SkanFact a suspendu l\'abonnement : écris-nous à contact@skanfact.tn.',
  })[e.raison || ''] || '';

  // Ce que la v10 attend de sa licence (sa pastille, sa carte d'essai, sa porte de création), tiré de l'état.
  /** @param {Etat | null} e */
  function licence(e) {
    // Ce que l'offre ne contient pas (14c ; serveur/abonnement/offre.ts, qui refuse lui-même) : la paie (le module « paie »
    // de la v10) et la comptabilité complète (le module « immos », et l'option « compta » : le grand livre, la balance, les
    // états financiers). Les portes de la v10 retiennent la création AVANT le geste, et disent ce qui reste ouvert.
    const fermes = e && Array.isArray(e.fermes) ? e.fermes : [];
    // (1.388.78) Le stock et la trésorerie fermés par l'offre : les portes « stock » et « pilotage » de la v10.
    const reserves = [...(fermes.includes('paie') ? ['paie'] : []), ...(fermes.includes('compta') ? ['immos'] : []),
      ...(fermes.includes('stock') ? ['stock'] : []), ...(fermes.includes('pilotage') ? ['pilotage'] : [])];
    const base = { state: 'libre', locked: false, label: '', detail: '', offre: 'entreprise', offreLabel: e && e.offre ? nomOffre(e.offre) : '',
      reserves, options: fermes.includes('compta') ? [] : ['compta'], editeur: false };
    if (!e || e.etat === 'hors') return base;
    if (e.etat === 'essai') return { ...base, state: 'essai', daysLeft: e.jours, label: 'Essai gratuit', detail: `L'essai court jusqu'au ${jour(e.jusquAu)}, tout ouvert.` };
    if (e.etat === 'actif') return { ...base, state: 'active', daysLeft: e.jours, label: `${nomOffre(e.offre)} jusqu'au ${jour(e.jusquAu)}`, detail: e.resilie ? 'Résilié : il s\'arrête à cette date.' : '' };
    if (e.etat === 'en_retard') {
      return { ...base, state: e.apresEssai ? 'finessai' : 'retard', daysLeft: e.jours, label: e.apresEssai ? 'Ton essai est terminé' : 'Ton abonnement n\'est plus payé',
        detail: e.attend ? 'Ta facture se prépare : tout marche en attendant.' : `Tout marche encore jusqu'au ${jour(e.lectureSeuleLe ? plusJours(e.lectureSeuleLe, -1) : '')} ; ensuite, la lecture seule.` };
    }
    return { ...base, state: e.raison === 'essai_termine' ? 'finessai' : 'expiree', locked: true, label: `Lecture seule depuis le ${jour(e.depuis)}`, detail: pourquoi(e) };
  }
  /** @param {string} j @param {number} n */
  function plusJours(j, n) {
    const d = new Date(Date.UTC(Number(j.slice(0, 4)), Number(j.slice(5, 7)) - 1, Number(j.slice(8, 10)) + n));
    return d.toISOString().slice(0, 10);
  }
  /** @param {string} de @param {string} a */
  const joursEntre = (de, a) => Math.round((Date.UTC(Number(a.slice(0, 4)), Number(a.slice(5, 7)) - 1, Number(a.slice(8, 10)))
    - Date.UTC(Number(de.slice(0, 4)), Number(de.slice(5, 7)) - 1, Number(de.slice(8, 10)))) / 86_400_000);
  // Les relances dites en mots, de la plus lointaine à la plus proche : « 15 jours et 7 jours avant l'échéance, puis la
  // veille », sans jamais un nombre écrit ici (0104 : ce sont des règles que SkanFact règle).
  /** @param {string[]} m */
  const enumerer = (m) => (m.length > 1 ? `${m.slice(0, -1).join(', ')} et ${m[m.length - 1]}` : (m[0] || ''));
  /** @param {number[]} r */
  const relancesEnMots = (r) => {
    const avant = r.filter((n) => n !== 1).map((n) => pl(n, 'jour'));
    const debut = avant.length ? `${enumerer(avant)} avant l'échéance` : '';
    return r.includes(1) ? (debut ? `${debut}, puis la veille` : 'la veille de l\'échéance') : debut;
  };

  // La pastille de la barre : rien quand il n'y a rien à dire (pas d'échéance, ou une échéance lointaine payée).
  // (1.122.0) Une ligne courte, au pied du menu : « Essentiel jusqu'au 01/11/2026 — pense à le renouveler » y tenait sur
  // trois lignes (recette du 23/10/2026). Le détail est dans le bandeau de l'accueil et dans l'onglet, où elle mène. Le
  // dernier jour de l'essai prend le rouge, comme la grâce : c'est le jour où il faut agir.
  /** @param {Etat | null} e @returns {{ show: boolean, ton: string, texte: string, raison?: string | undefined }} */
  function pastille(e) {
    const rien = { show: false, ton: '', texte: '' };
    if (!e || e.etat === 'hors') return rien;
    const j = Number(e.jours);
    if (e.etat === 'essai') {
      if (j > 7) return { show: true, ton: 'calme', texte: `Essai : ${pl(j, 'jour')}` };
      return j <= 0 ? { show: true, ton: 'alerte', texte: 'Essai : dernier jour' } : { show: true, ton: 'attire', texte: `Essai : encore ${pl(j, 'jour')}` };
    }
    if (e.etat === 'actif') {
      if (j > 15) return rien;
      return { show: true, ton: 'attire', texte: e.resilie ? `S'arrête le ${jour(e.jusquAu)}` : `Échéance le ${jour(e.jusquAu)}` };
    }
    // (1.390.377) Son offre est choisie, sa facture n'est pas encore partie : rien ne presse de son côté.
    if (e.etat === 'en_retard' && e.attend) return { show: true, ton: 'attire', texte: 'Ta facture se prépare' };
    if (e.etat === 'en_retard') return { show: true, ton: 'alerte', texte: `Lecture seule le ${jour(e.lectureSeuleLe)}` };
    // (1.388.58) La raison voyage : une entreprise que SkanFact a suspendue ne se fait pas dire « règle ta facture ».
    return { show: true, ton: 'alerte', texte: 'Lecture seule', raison: e.raison };
  }

  // L'état en tête de l'onglet : une pastille, un titre, ce qu'il veut dire, et la jauge des jours quand ils comptent.
  // `regles` : la durée de son essai et ses relances (0104), quand on les connaît. `suite` (1.118.0 ; la revue du
  // 22/10/2026) : ce qui attend (une facture à régler, un choix dont la facture se prépare), si l'essai a été prolongé
  // (sa durée n'est plus celle de la règle), et les rappels déjà partis pour l'échéance qui vient.
  /** @typedef {{ aFaire?: 'payer' | 'attendre' | null, demandeeLe?: string, enLigne?: boolean, auto?: boolean, prolonge?: boolean, rappels?: { rang: string, le: string }[], periode?: { debut: string, offre: string, periodicite: string } | null }} Suite */
  /** @param {Etat} e @param {{ essai?: number | null, relances?: number[] }} [regles] @param {Suite} [suite] @returns {{ ton: string, pastille: string, titre: string, texte: string, jauge: { texte: string, part: number } | null }} */
  function etatEnClair(e, regles = {}, suite = {}) {
    if (e.etat === 'hors') {
      // (1.122.0) Le titre dit ce que c'est (« Rien ne s'arrête ici » ne disait rien, recette du 23/10/2026).
      return { ton: 'calme', pastille: ({ bac_a_sable: 'Entreprise d\'exemple', tenu_par_cabinet: 'Tenue par ton cabinet', offert: 'Offert' })[e.raison || ''] || 'Sans échéance',
        titre: ({ bac_a_sable: 'Une entreprise pour apprendre', tenu_par_cabinet: 'Ton cabinet tient ce dossier', offert: 'Abonnement offert par SkanFact' })[e.raison || ''] || 'Pas d\'abonnement ici',
        jauge: null, texte: ({ bac_a_sable: 'C\'est une entreprise d\'exemple : elle ne s\'arrête jamais, et rien n\'y est facturé.',
        tenu_par_cabinet: 'C\'est lui qui le paie : rien ne s\'arrête ici, et rien ne t\'est facturé.', offert: 'SkanFact t\'offre cet abonnement, sans échéance : rien ne s\'arrête, et rien ne t\'est facturé.',
        inconnu: 'Cette entreprise n\'a pas encore d\'abonnement : rien ne s\'y ferme.' })[e.raison || ''] || '' };
    }
    if (e.etat === 'essai') {
      const j = Number(e.jours);
      return { ton: j <= 0 ? 'alerte' : j <= 7 ? 'attire' : 'calme', pastille: 'Essai gratuit', titre: j <= 0 ? 'Dernier jour de ton essai' : `Encore ${pl(j, 'jour')} d'essai`,
        // (1.121.0) L'offre choisie, l'état le dit (recette du 23/10/2026) : il répétait « Ce que tu crées… » comme si rien
        // n'était fait, la facture en attente plus bas.
        texte: `Jusqu'au ${jour(e.jusquAu)}, tout est ouvert, sans carte. ${suite.aFaire === 'payer' && suite.periode
          ? `Ensuite : ${nomOffre(suite.periode.offre)}, ${suite.periode.periodicite === 'mensuel' ? 'au mois' : 'à l\'année'}, dès le ${jour(suite.periode.debut)}. Ta facture t'attend juste en dessous : réglée d'ici là, rien ne s'arrête.`
          : suite.aFaire === 'attendre' ? 'Ta facture se prépare sur l\'offre que tu as choisie : un e-mail te prévient quand elle est prête.'
            : 'Ce que tu crées pendant l\'essai reste quand tu t\'abonnes : rien à ressaisir.'}`,
        // La part de l'essai qui reste : sur sa durée (celle de sa création), ou plus s'il a été prolongé ; sans elle, la
        // jauge ne dit que les jours qui restent.
        // Prolongé, l'essai ne dure plus « 30 jours » : la jauge dit les jours qui restent, sans un total faux (« 19 jours
        // sur 30 » d'un essai de 44 jours, revue du 22/10/2026).
        jauge: (() => {
          const sur = regles.essai && !suite.prolonge ? Math.max(regles.essai, j) : null;
          const part = sur ? Math.max(0, Math.min(1, j / sur)) : regles.essai ? Math.max(0, Math.min(1, j / Math.max(regles.essai, j))) : 1;
          // (essai en production du 14/12/2026) « 30 jours sur 30 », la barre pleine, se lisait « l'essai est fini » : la jauge
          // dit les jours qui RESTENT, en toutes lettres.
          return { texte: j <= 0 ? 'Dernier jour' : sur ? `Il te reste ${pl(j, 'jour')} sur ${sur}` : `Il te reste ${pl(j, 'jour')}`, part };
        })() };
    }
    if (e.etat === 'actif') {
      const j = Number(e.jours);
      // (1.122.0) Un abonnement qui ne se renouvelle pas s'arrêtera : l'ambre, jamais le vert du calme.
      return { ton: j <= 15 || e.resilie ? 'attire' : 'calme', pastille: e.resilie ? 'Ne se renouvelle pas' : `${nomOffre(e.offre)} · ${e.periodicite === 'mensuel' ? 'au mois' : 'à l\'année'}`,
        titre: `Payé jusqu'au ${jour(e.jusquAu)}`, jauge: null,
        texte: e.resilie ? `${nomOffre(e.offre)}, ${e.periodicite === 'mensuel' ? 'au mois' : 'à l\'année'}. L'abonnement s'arrête à cette date, puis l'entreprise passe en lecture seule. Tu peux le reprendre d'un clic jusque-là.`
          // (1.122.0) Renouvelé, sa facture attend : l'état la montre plutôt qu'un rappel qui ne sert plus.
          : suite.aFaire === 'payer' ? `Encore ${pl(j, 'jour')}. Ta facture du renouvellement t'attend juste en dessous : réglée d'ici le ${jour(e.jusquAu)}, rien ne s'arrête.`
            : j <= 0 ? 'C\'est le dernier jour de la période payée.'
              : `Encore ${pl(j, 'jour')}.${rappelEnClair(j, regles.relances || [], suite.rappels || [])}` };
    }
    if (e.etat === 'en_retard' && e.attend) {
      return { ton: 'attire', pastille: 'Facture en préparation', titre: 'Ton offre est choisie, ta facture se prépare', jauge: null,
        texte: `${suite.demandeeLe ? `Demandée le ${jour(suite.demandeeLe)} : un` : 'Un'} e-mail te prévient quand elle est prête. Tout marche en attendant ; tu auras alors sept jours pour la régler.` };
    }
    if (e.etat === 'en_retard') {
      const j = Number(e.jours);
      // La grâce de cette échéance : du lendemain de l'échéance à la veille de la lecture seule.
      const grace = Math.max(1, joursEntre(String(e.echeance), String(e.lectureSeuleLe)) - 1);
      // « À régler » quand une facture attend son paiement ; sinon il n'y a rien à régler : il faut d'abord choisir.
      // (1.122.0) « échu » est un mot de juriste : l'état dit ce qui se passe (recette du 23/10/2026).
      return { ton: 'alerte', pastille: suite.aFaire === 'payer' ? 'À régler' : e.apresEssai ? 'Essai terminé' : 'Non renouvelé',
        titre: e.apresEssai ? `L'essai est terminé depuis le ${jour(plusJours(String(e.echeance), 1))}` : `L'abonnement n'est plus payé depuis le ${jour(plusJours(String(e.echeance), 1))}`,
        texte: `Tout marche encore jusqu'au ${jour(plusJours(String(e.lectureSeuleLe), -1))}. Le ${jour(e.lectureSeuleLe)}, l'entreprise passe en lecture seule : tout se lit, s'imprime et s'exporte, mais rien de nouveau ne se crée.${pourRouvrir(suite, true)}`,
        jauge: { texte: `Encore ${pl(j, 'jour')} de grâce, sur ${grace}`, part: Math.max(0, Math.min(1, j / grace)) } };
    }
    // Suspendue par SkanFact, s'abonner ne la rouvre pas : il faut nous écrire (revue du 22/10/2026).
    if (e.raison === 'suspendu') {
      return { ton: 'alerte', pastille: 'Suspendu', titre: `En lecture seule depuis le ${jour(e.depuis)}`, jauge: null,
        texte: 'SkanFact a suspendu l\'abonnement. Tout se lit, s\'imprime et s\'exporte ; tes données restent à toi. Pour rouvrir l\'entreprise, écris-nous à contact@skanfact.tn.' };
    }
    return { ton: 'alerte', pastille: 'Lecture seule', titre: `En lecture seule depuis le ${jour(e.depuis)}`, jauge: null,
      texte: `${pourquoi(e)} Tout se lit, s'imprime et s'exporte ; tes données restent à toi.${pourRouvrir(suite, false)}` };
  }

  // Ce qui rouvre, dit tel que ça se passe : choisir son offre, régler sa facture, puis tout se rouvre (« abonne-toi :
  // tout se rouvre aussitôt » n'était pas vrai, revue du 22/10/2026). `grace` : rien n'est encore fermé.
  /** @param {Suite} suite @param {boolean} grace */
  function pourRouvrir(suite, grace) {
    if (grace) {
      if (suite.aFaire === 'payer') return ' Règle ta facture, juste en dessous, avant cette date : rien ne se fermera.';
      if (suite.aFaire === 'attendre') return ' Ta facture se prépare sur l\'offre que tu as choisie : un e-mail te prévient quand elle est prête. Réglée avant cette date, rien ne se ferme.';
      return ' Choisis ton offre : ta facture arrive ici, et réglée avant cette date, rien ne se ferme.';
    }
    // (1.390.366, essai A : « la sortie de la lecture seule reste sans date ») Elle n'a pas de date au calendrier : c'est le
    // paiement qui l'arrête. On dit donc ce qui l'arrête et quand, selon le moyen ; et, tant que la facture n'est pas là,
    // depuis quand elle est demandée.
    if (suite.aFaire === 'payer') return ` Règle ta facture, juste en dessous : la lecture seule s'arrête ${suite.enLigne ? 'dès que ton paiement en ligne est confirmé ; par virement ou par chèque, ' : ''}dès que SkanFact ${suite.enLigne ? 'l\'a reçu' : 'a reçu ton virement ou ton chèque'}. Tu retrouves tout, tel que tu l'as laissé.`;
    if (suite.aFaire === 'attendre') return suite.auto ? ' Ta facture arrive ici dans un instant : réglée, elle arrête la lecture seule.'
      : ` SkanFact prépare ta facture${suite.demandeeLe ? `, demandée le ${jour(suite.demandeeLe)}` : ''} : un e-mail te prévient quand elle est prête. La lecture seule s'arrête dès qu'elle est réglée.`;
    return ' Choisis ton offre : ta facture arrive ici, et dès qu\'elle est réglée, tout se rouvre, tel que tu l\'as laissé.';
  }

  // Le rappel de l'échéance qui vient, tel qu'il est : déjà parti (avec son jour), ou celui qui partira — jamais
  // « un rappel part 15 jours avant » quand il est parti il y a cinq jours (revue du 22/10/2026). `j` : les jours qui
  // restent ; `relances` : les jours de la règle (0104) ; `partis` : ceux déjà envoyés (0170).
  /** @param {number} j @param {number[]} relances @param {{ rang: string, le: string }[]} partis */
  function rappelEnClair(j, relances, partis) {
    const avant = partis.filter((p) => p.rang !== 'lecture_seule').map((p) => p.le).sort();
    const dernier = avant[avant.length - 1];
    const prochain = relances.filter((n) => n < j).sort((a, b) => b - a)[0];
    const suivant = prochain === undefined ? '' : prochain === 1 ? 'la veille de l\'échéance' : `${pl(prochain, 'jour')} avant l'échéance`;
    if (dernier) return ` Un rappel t'a été envoyé par e-mail le ${jour(dernier)}${suivant ? ` ; le prochain partira ${suivant}` : ''}.`;
    return suivant ? ` Un rappel partira par e-mail ${suivant}.` : '';
  }

  // Quand commence la période qu'on paie : la même règle que le serveur (prochainePeriode, serveur/abonnement/etat.ts).
  /** @param {Etat} e */
  function quandCommence(e) {
    if (e.etat === 'essai') return 'L\'abonnement commence à la fin de ton essai : les jours d\'essai qui restent ne se perdent pas.';
    if (e.etat === 'actif') return 'La nouvelle période prend la suite de celle qui est payée : aucun jour ne se perd.';
    if (e.etat === 'en_retard' && e.attend) return 'L\'abonnement prend la suite de l\'échéance, sans interruption.';
    if (e.etat === 'en_retard') return `Réglé avant le ${jour(e.lectureSeuleLe)}, l'abonnement prend la suite de l'échéance, sans interruption.`;
    return 'L\'abonnement commence le jour du paiement : tout se rouvre dès qu\'il est confirmé.';
  }

  const NATURES = /** @type {Record<string, string>} */ ({
    essai_commence: 'Essai commencé', essai_prolonge: 'Essai prolongé', paye: 'Paiement reçu', resilie: 'Résilié', resiliation_annulee: 'Résiliation annulée',
    suspendu: 'Suspendu par SkanFact', repris: 'Repris', offert: 'Offert par SkanFact', offert_retire: 'Ce n\'est plus offert',
    module_ouvert: 'Module acheté', module_ferme: 'Module retiré',
  });
  // Les modules achetés seuls sur Essentiel (14c), comme on les nomme.
  const NOMS_MODULES = /** @type {Record<string, string>} */ ({ paie: 'la paie', compta: 'la comptabilité complète' });
  // Ce qu'un événement a changé, en quelques mots (jamais le motif : c'est une note de SkanFact).
  /** @param {{ nature: string, apres: any }} v */
  function apresEnClair(v) {
    const a = v.apres || {};
    if ((v.nature === 'essai_commence' || v.nature === 'essai_prolonge') && (a.essaiJusquAu || a.essai_jusqu_au)) return `jusqu'au ${jour(a.essaiJusquAu || a.essai_jusqu_au)}`;
    // Payé par une facture de SkanFact (14b) : elle se nomme, on la retrouve dans « Tes factures ».
    if (v.nature === 'paye' && a.paye_jusqu_au) return `${nomOffre(a.offre)}, jusqu'au ${jour(a.paye_jusqu_au)}${a.facture ? `, facture ${a.facture}` : ''}`;
    if ((v.nature === 'module_ouvert' || v.nature === 'module_ferme') && NOMS_MODULES[a.module]) return NOMS_MODULES[a.module];
    return '';
  }

  // Les dessins de l'onglet, au trait (la DA de l'entrée) : une enveloppe, une coche.
  const ICONE_MAIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M4 7.5l8 6 8-6"/></svg>';
  const ICONE_COCHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';

  // Le bandeau de l'accueil (1.118.0 ; revue du 22/10/2026 : en grâce ou en lecture seule, l'accueil ne disait rien,
  // seule une pastille en bas du menu le montrait). Il parle quand la pastille de la barre attire ou alerte (la même
  // fonction : les deux disent la même chose), avec un seul bouton — choisir son offre, régler sa facture, renouveler,
  // nous écrire pour une entreprise suspendue ; à qui ne gère pas l'abonnement, « Qui le règle ? ». `principal` : le
  // bouton est l'étape suivante de l'écran (la grâce et la lecture seule). `gere` : la personne règle l'abonnement.
  /** @param {(Etat & { aFaire?: 'payer' | 'attendre' | null, demandeeLe?: string }) | null} e @param {boolean} gere
   *  @returns {{ ton: string, titre: string, texte: string, bouton: string, principal: boolean, ecrire: boolean, vers: string | null } | null} */
  function bandeau(e, gere) {
    const p = pastille(e);
    if (!e || !p.show || p.ton === 'calme') return null;
    const suspendue = e.etat === 'lecture_seule' && e.raison === 'suspendu';
    const aFaire = e.aFaire || null;
    const ferme = e.etat === 'lecture_seule';
    const facture = aFaire === 'payer' ? ` Ta facture t'attend dans « Ton abonnement »${ferme ? ' : la lecture seule s\'arrête dès qu\'elle est réglée' : ''}.`
      : aFaire === 'attendre' ? ` Ta facture${ferme && e.demandeeLe ? `, demandée le ${jour(e.demandeeLe)},` : ''} se prépare sur l'offre choisie : un e-mail te prévient quand elle est prête.${ferme ? ' La lecture seule s\'arrête dès qu\'elle est réglée.' : ''}` : '';
    let titre, texte;
    if (e.etat === 'essai') {
      // (1.157.0, maquette « Accueil ») Le compte des jours d'abord : « dans 3 jours, le 27/10 ».
      titre = Number(e.jours) <= 0 ? 'Ton essai se termine aujourd\'hui' : Number(e.jours) === 1 ? `Ton essai se termine demain, le ${jour(e.jusquAu)}`
        : `Ton essai se termine dans ${Number(e.jours)} jours, le ${jour(e.jusquAu)}`;
      texte = `${facture || ' Choisis ton offre pour continuer sans interruption.'} Tout ce que tu as créé reste.`;
    } else if (e.etat === 'actif') {
      // (1.122.0) Une échéance n'est pas une fin (« se termine » laissait croire à une résiliation, recette du 23/10/2026).
      titre = e.resilie ? `Ton abonnement s'arrête le ${jour(e.jusquAu)}` : `Ton abonnement arrive à échéance le ${jour(e.jusquAu)}`;
      texte = e.resilie ? ' Il ne se renouvelle pas : ensuite, l\'entreprise passe en lecture seule. Tes données restent à toi.'
        : facture || ' Renouvelle-le dès maintenant : ta facture arrive dans « Ton abonnement », et réglée d\'ici là, rien ne s\'arrête.';
    } else if (e.etat === 'en_retard' && e.attend) {
      titre = 'Ton offre est choisie, ta facture se prépare';
      texte = ' Tout marche en attendant. Un e-mail te prévient quand elle est prête ; tu auras alors sept jours pour la régler.';
    } else if (e.etat === 'en_retard') {
      titre = e.apresEssai ? 'Ton essai est terminé' : 'Ton abonnement n\'est plus payé';
      texte = ` Tout marche encore jusqu'au ${jour(plusJours(String(e.lectureSeuleLe), -1))} ; le ${jour(e.lectureSeuleLe)}, l'entreprise passe en lecture seule.${facture || ' Choisis ton offre avant cette date.'}`;
    } else {
      titre = `Lecture seule depuis le ${jour(e.depuis)}`;
      texte = suspendue ? ' SkanFact a suspendu l\'abonnement : écris-nous pour rouvrir l\'entreprise. Tout se lit, s\'imprime et s\'exporte.'
        : ` ${pourquoi(e)} Tout se lit, s'imprime et s'exporte, mais rien de nouveau ne se crée.${facture || ' Choisis ton offre : dès que sa facture est réglée, tout se rouvre.'}`;
    }
    if (!gere) texte += ' C\'est le propriétaire de l\'entreprise, ou un administrateur, qui règle l\'abonnement.';
    const bouton = !gere ? 'Qui le règle ?' : suspendue ? 'Écrire à SkanFact' : aFaire === 'payer' ? 'Régler ma facture'
      : aFaire === 'attendre' || (e.etat === 'actif' && e.resilie) ? 'Voir mon abonnement' : e.etat === 'actif' ? 'Renouveler' : 'Choisir mon offre';
    return { ton: p.ton, titre, texte: texte.trim(), bouton, principal: (e.etat === 'en_retard' && !e.attend) || e.etat === 'lecture_seule', ecrire: gere && suspendue,
      vers: bouton === 'Choisir mon offre' ? 'offres' : null };
  }

  // (1.388.73, 0228) Les nouveautés en avant-première (Paramètres › L'application) : une entreprise se déclare volontaire,
  // et une partie que SkanFact ouvre « en bêta pour les volontaires » s'ouvre chez elle, avec la pastille « Bêta ». La
  // propriétaire ou un administrateur coche ; les autres lisent. Décocher referme la bêta chez soi, sans rien effacer.
  // Le menu se redessine au prochain chargement : on le dit, avec un bouton qui recharge tout de suite.
  /** @param {HTMLElement} el @param {{ appel: (m: string, c: string, corps?: unknown) => Promise<any>, moi: any, ent: string | null }} o */
  function volontaire(el, o) {
    const ici = ((o.moi && o.moi.entreprises) || []).find((/** @type {any} */ e) => e.id === o.ent);
    if (!ici) { el.innerHTML = ''; return; }
    const peut = (ici.roles || []).some((/** @type {string} */ r) => r === 'proprietaire' || r === 'administrateur');
    let oui = ici.volontaire === true;
    const dessin = (/** @type {string} */ dit, /** @type {boolean} */ recharger) => {
      el.innerHTML = `<p class="small muted mb">Essaie avant tout le monde les parties que l'équipe SkanFact ouvre en bêta : elles s'affichent dans ton menu avec la pastille « Bêta ». Une bêta peut encore changer ; tes données restent les tiennes, et décocher referme la bêta chez toi tout de suite, sans rien effacer.</p>
        <label class="check" id="vol-beta-libelle"><input type="checkbox" id="vol-beta"${oui ? ' checked' : ''}${peut ? '' : ' disabled'}> <span>Essayer les nouveautés en avant-première</span></label>
        ${peut ? '' : '<p class="small muted" id="vol-beta-qui">C\'est la propriétaire de l\'entreprise, ou un administrateur, qui en décide.</p>'}
        <p class="small" role="status" id="vol-beta-dit">${esc(dit)}${recharger ? ' <button type="button" class="btn btn-sm" id="vol-beta-recharger">Recharger maintenant</button>' : ''}</p>`;
      const r = el.querySelector('#vol-beta-recharger');
      if (r) /** @type {HTMLElement} */ (r).onclick = () => location.reload();
      const c = /** @type {HTMLInputElement | null} */ (el.querySelector('#vol-beta'));
      if (!c || !peut) return;
      c.onchange = async () => {
        const voulu = c.checked;
        c.disabled = true;
        try {
          await o.appel('PUT', '/volontaire-beta', { volontaire: voulu });
          oui = voulu;
          dessin(voulu ? 'C\'est noté : ton entreprise reçoit les nouveautés en avant-première. Elles apparaîtront dans ton menu au prochain chargement.'
            : 'C\'est noté : les parties en bêta se referment chez toi au prochain chargement. Rien de ce que tu y as saisi n\'est perdu.', true);
        } catch (x) { c.checked = !voulu; c.disabled = false; const d = el.querySelector('#vol-beta-dit'); if (d) d.textContent = x instanceof Error ? x.message : String(x); }
      };
    };
    dessin('', false);
  }

  // `aAmener` : l'endroit de l'onglet qu'un bouton d'ailleurs a demandé (« offres »), lu au prochain dessin.
  // (1.390.361, L19 ; docs/leger.md) La page « Ton abonnement » (abonnement-page.js : les offres, les factures, les
  // modules) ne part plus avec la première ouverture : elle se charge quand on l'ouvre. La pastille, le bandeau de
  // l'accueil et la porte de création restent ici : ils se posent dès l'ouverture. Ce que la page partage avec eux vit
  // ici, une seule fois (`_`). Sans réseau, la page le dit et la suivante réessaie.
  // (Lu aussi sans navigateur, par les tests des textes : ni `document` ni `location` n'y existent.)
  const ICI = typeof document !== 'undefined' && document.currentScript instanceof HTMLScriptElement ? document.currentScript.src
    : typeof location !== 'undefined' ? location.href : '';
  /** @type {Promise<boolean> | null} */ let chargement = null;
  const charger = () => (w.SkanAbonnementPage ? Promise.resolve(true) : (chargement = chargement || new Promise((ok) => {
    const s = document.createElement('script');
    s.src = new URL('abonnement-page.js', ICI).href;
    s.onload = () => ok(!!w.SkanAbonnementPage);
    s.onerror = () => { s.remove(); ok(false); };
    document.head.appendChild(s);
  }).then((ok) => { if (!ok) chargement = null; return ok; })));
  /** @param {HTMLElement} el @param {any} o */
  async function dessiner(el, o) {
    if (!w.SkanAbonnementPage) {
      el.innerHTML = '<div class="abo"><p class="small muted" role="status">Ouverture de ton abonnement…</p></div>';
      if (!(await charger())) {
        if (el.isConnected) el.innerHTML = '<div class="abo"><div class="panel"><b>Ton abonnement ne s\'est pas ouvert.</b><p>Vérifie la connexion, puis rouvre cette page.</p></div></div>';
        return;
      }
    }
    return w.SkanAbonnementPage.dessiner(el, o);
  }

  w.SkanAbonnement = { licence, pastille, bandeau, dessiner, etatEnClair, montant, OFFRES, volontaire, aAmener: '',
    _: { A_VENIR, DOIT, EN_PLUS, ETATS_FACTURE, ICONE_COCHE, ICONE_MAIL, MODULES, NATURES, OFFRES, apresEnClair, avecMillimes, caisseAVenir, ceQuiNEstPasDansLOffre, changementEnClair, core, decoder, enListe, enMots, esc, etatEnClair, inclusDe, jour, jourIso, joursEntre, jourDeTunis, majuscule, montant, nomOffre, pl, quandCommence, relancesEnMots, somme } };
})();
