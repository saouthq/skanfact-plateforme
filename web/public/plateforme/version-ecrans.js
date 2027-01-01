// @ts-check
// (1.390.393 ; docs/leger.md, « Une page d'avant, un écran d'après ») La seule porte des écrans à la demande (la caisse, la paie,
// la lecture, les visites, l'aide…), dans l'entreprise et au Cabinet. Une page ouverte AVANT une mise en ligne recevait l'écran
// d'APRÈS, qui appelle des outils qu'elle n'a pas : la caisse s'ouvrait vide, sans un mot.
//
// La page porte l'empreinte de chaque écran à la demande de SA version (`skanfact-ecrans`, posée par serveur/ecrans.ts) ; le
// navigateur la vérifie en chargeant (`integrity`) et ne joue jamais un autre contenu ; le service des écrans, qui fait la même
// demande, rend alors celui qui est gardé sur ce poste s'il est bien celui de la page. Refusé, on demande au serveur :
//   - sans réseau, l'écran gardé sur ce poste sert, comme avant ;
//   - la page servie attend le même écran : le chargement a raté, le prochain geste réessaie ;
//   - elle en attend un autre : SkanFact a été mis à jour. Rien en saisie, la page se recharge d'elle-même, une fois, et revient
//     où l'on était ; sinon elle le dit, avec le bouton, et rien ne se perd. Un chargement que personne n'a demandé (`fond`) ne
//     recharge rien et ne dit rien.
// Jamais deux rechargements de suite pour un même écran : un serveur qui rendrait la même page d'avant tournerait en rond.
// (1.390.397) Et jamais sur ce que la personne a tapé, compté ou coché (`enMemoire`, plus bas) : la page le dit, avec le bouton, et
// le bouton demande.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  /** @param {string | null | undefined} t @returns {Map<string, string>} */
  const lire = (t) => new Map(/** @type {[string, string][]} */ (String(t || '').split(' ').filter((x) => x.includes(':')).map((x) => x.split(':'))));
  const DE_LA_PAGE = lire(document.querySelector('meta[name="skanfact-ecrans"]')?.getAttribute('content'));
  // Ce que chaque écran permet : « recharge pour ouvrir la caisse ».
  /** @type {Record<string, string>} */
  const POUR = {
    'compta-mois.js': 'voir ton mois', 'accords.js': 'voir les demandes d\'accord', 'immos.js': 'voir tes immobilisations', 'catalogue.js': 'ouvrir le catalogue', 'images-articles.js': 'choisir une icône', 'relances.js': 'voir tes relances', 'avant.js': 'voir tes factures d\'avant SkanFact', 'biens-tableau.js': 'reprendre tes biens', 'defaire-import.js': 'revenir sur un import', 'garanties.js': 'voir les garanties', 'caisse.js': 'ouvrir la caisse', 'facture-ticket.js': 'faire la facture du ticket', 'remise.js': 'remettre tes chèques à la banque', 'releve.js': 'retrouver les factures de ton relevé', 'lignes-achat.js': 'importer les lignes de ta facture', 'modeles.js': 'télécharger le modèle', 'zip.js': 'télécharger le modèle', 'arrivage.js': 'calculer le coût de ton arrivage', 'en-route.js': 'noter une arrivée', 'commandes.js': 'voir tes commandes fournisseurs', 'semaine.js': 'ouvrir « La semaine »', 'virement.js': 'payer par virement', 'scannette.js': 'voir ce que porte ce code', 'scanner-photo.js': 'scanner avec l\'appareil photo', 'lire-codes.js': 'scanner avec l\'appareil photo', 'paie.js': 'ouvrir la paie', 'lecture.js': 'lire la pièce', 'lecture-piece.js': 'lire la pièce', 'teif.js': 'lire ou contrôler la facture électronique',
    'visite.js': 'suivre la visite', 'visites.js': 'suivre la visite', 'guide-textes.js': 'lire l\'aide', 'messagerie.js': 'écrire à ton cabinet', 'compte.js': 'ouvrir ton compte', 'equipe.js': 'ouvrir l\'équipe',
    'assistant.js': 'ouvrir l\'assistant', 'dossier.js': 'importer le dossier', 'tableur.js': 'lire le tableau', 'photos-fichier.js': 'mettre les photos du fichier', 'sauvegardes.js': 'voir tes sauvegardes', 'dossier-du-mois.js': 'préparer le dossier du mois',
    'lien-du-mois-carte.js': 'ouvrir le lien du mois', 'abonnement-page.js': 'ouvrir ton abonnement', 'support-page.js': 'ouvrir tes demandes', 'convertir.js': 'lire ce fichier', 'core.js': 'ouvrir ce document', 'exemple-cabinet.js': 'ouvrir l\'exemple',
  };
  const MARQUE = 'skanfact.ecran_recharge';
  // Au-delà, un nouveau rechargement vient d'une autre mise en ligne, pas de la même.
  const DE_SUITE = 10 * 60_000;
  // `chemin` : l'écran refusé. Lui seul, une fois venu, efface la marque : un autre, inchangé, l'effaçait, et la page se rechargeait
  // sans fin (1.390.397).
  /** @returns {{ t: number, geste: string, chemin: string } | null} */
  const marque = () => { try { return JSON.parse(sessionStorage.getItem(MARQUE) || 'null'); } catch { return null; } };
  /** @param {{ t: number, geste: string, chemin: string } | null} m @returns {boolean} */
  const marquer = (m) => { try { if (m) sessionStorage.setItem(MARQUE, JSON.stringify(m)); else sessionStorage.removeItem(MARQUE); return true; } catch { return false; } };

  // Un écran ne se joue jamais deux fois : celui qu'un réseau muet a fait abandonner (plus bas) finit souvent par arriver.
  /** @type {Map<string, Promise<boolean>>} */ const poses = new Map();
  /** @param {string} adresse @param {string} [attendue] @returns {Promise<boolean>} */
  const poser = (adresse, attendue) => {
    const p = poses.get(adresse) || new Promise((ok) => {
      const s = document.createElement('script');
      s.src = adresse;
      if (attendue) s.integrity = `sha256-${attendue}`;
      s.onload = () => ok(true);
      s.onerror = () => { poses.delete(adresse); s.remove(); ok(false); };
      document.head.appendChild(s);
    });
    poses.set(adresse, p);
    return p;
  };
  // (01/01/2027 ; docs/hors-ligne.md, H20) Le réseau peut être là et ne plus rien donner : la page restait sur « Un instant… », et un geste ne disait rien, jusqu'à
  // l'abandon du navigateur. Six secondes sans l'écran (celui que le poste garde est venu avant) : le serveur répond-il ? S'il se tait, c'est comme sans réseau
  // (`null`), et chacun a sa phrase ; l'écran continue de venir. S'il répond, la connexion est lente : on attend, et on le redemande.
  /** @template T @param {Promise<T>} demande @returns {Promise<T | null>} */
  const sansAttendre = (demande) => new Promise((ok) => {
    let venu = false;
    const veiller = async () => { if (venu) return; if (await w.SkanPoste.repond()) setTimeout(veiller, 6_000); else ok(null); };
    setTimeout(veiller, 6_000);
    void demande.then((x) => { venu = true; ok(x); });
  });
  // Les écrans qu'attend la page servie maintenant ; `null` sans réseau (l'adresse porte « ? » : rien n'en est gardé).
  /** @returns {Promise<Map<string, string> | null>} */
  async function pageServie() {
    try {
      const r = await fetch(`${location.pathname}?ecrans`, { cache: 'no-store', credentials: 'same-origin' });
      const m = r.ok ? /<meta name="skanfact-ecrans" content="([^"]*)">/.exec(await r.text()) : null;
      return m ? lire(m[1]) : null;
    } catch { return null; }
  }
  /** @param {string} chemin */
  const garde = async (chemin) => { try { return !!(await caches.match(chemin)); } catch { return false; } };

  let autre = ''; // l'écran que la mise à jour a fait refuser en dernier ('' : le réseau, ou rien)
  let enRoute = false; // la page se recharge
  /** @param {string} adresse @param {{ fond?: boolean }} [o] @returns {Promise<boolean>} */
  async function charger(adresse, o) {
    const url = new URL(adresse, document.baseURI).href;
    const chemin = new URL(url).pathname;
    const attendue = DE_LA_PAGE.get(chemin);
    const venu = await (o && o.fond ? poser(url, attendue) : sansAttendre(poser(url, attendue)));
    if (venu) {
      if (autre === chemin) autre = '';
      if (!enRoute && marque()?.chemin === chemin) marquer(null);
      return true;
    }
    if (!attendue || venu === null) return false;
    const servie = await pageServie();
    autre = servie && servie.get(chemin) !== attendue ? chemin : '';
    if (!servie) return (await garde(chemin)) && poser(url);
    if (!autre || (o && o.fond)) return false;
    return recharger(POUR[chemin.replace(/^.*\//, '')] || 'continuer', chemin);
  }
  // (1.390.397) Ce qu'un rechargement effacerait. Un inventaire qu'on compte, un tiroir, des lignes cochées ne vivent que dans la
  // page, même quand on en change : l'écran qui les tient le dit ici (sa phrase, « le comptage de ton tiroir », ou rien). Une case
  // où l'on vient d'écrire se voit toute seule, tant qu'elle est à l'écran ; une recherche ne compte pas.
  /** @type {Map<string, () => string | false>} */ const tenus = new Map();
  /** @param {string} nom @param {() => string | false} lire */
  const enMemoire = (nom, lire) => { tenus.set(nom, lire); };
  /** @type {WeakSet<EventTarget>} */ const touchees = new WeakSet();
  for (const quand of ['input', 'change']) document.addEventListener(quand, (e) => { if (e.target) touchees.add(e.target); }, true);
  /** @param {Element} c */
  const ecrite = (c) => (c instanceof HTMLTextAreaElement ? c.value !== c.defaultValue
    : !touchees.has(c) ? false
      : c instanceof HTMLSelectElement ? [...c.options].some((x) => x.selected !== x.defaultSelected)
        : c instanceof HTMLInputElement && (/^(checkbox|radio)$/.test(c.type) ? c.checked !== c.defaultChecked : c.type !== 'search' && c.value !== c.defaultValue));
  // `sansCases` : la question de l'application a déjà parlé des cases à l'écran. Ce qui a son nom passe avant « ce que tu viens d'écrire ».
  /** @param {boolean} [sansCases] @returns {string[]} */
  const aPerdre = (sansCases) => {
    const l = [...tenus.values()].map((lire) => lire() || '').filter(Boolean);
    return l.length || sansCases || ![...document.querySelectorAll('input, textarea, select')].some(ecrite) ? l : ['ce que tu viens d\'écrire dans cette page'];
  };
  /** La question d'avant un rechargement demandé, vide quand rien ne se perd. @param {boolean} [sansCases] */
  const question = (sansCases) => {
    const l = aPerdre(sansCases), fin = l.pop();
    return fin ? `Recharger maintenant efface ${l.length ? `${l.join(', ')} et ${fin}` : fin}. Enregistre ou termine d'abord, puis recharge.` : '';
  };
  // Une fenêtre ouverte, une saisie que l'application n'a pas gardée, une case active où l'on a écrit ; l'application ajoute ce
  // qu'elle seule connaît (`__rechargeable`) : sa pièce en cours, ce qui part encore au serveur.
  const enSaisie = () => {
    const a = /** @type {HTMLInputElement | null} */ (document.activeElement);
    return !!document.querySelector('#modal-root .modal') || !!window.onbeforeunload || aPerdre().length > 0
      || !!(a && a.matches('input:not([type=checkbox]):not([type=radio]), textarea') && a.value);
  };
  const libre = async () => !enSaisie() && typeof w.__rechargeable === 'function' && await w.__rechargeable() && !enSaisie();
  // Le bouton « Recharger », ici et partout où SkanFact le propose (la barre, le message d'une nouvelle version) : la question d'abord.
  // `imposee` : le serveur ne prend plus rien de cette page, il n'y a pas d'envoi à attendre.
  /** @param {boolean} [imposee] */
  const rechargerSurDemande = async (imposee) => {
    if (typeof w.__avantDeRecharger === 'function' && !(await w.__avantDeRecharger(!!imposee))) return;
    location.reload();
  };
  /** @param {string} pour @param {string} chemin @returns {Promise<boolean>} */
  async function recharger(pour, chemin) {
    const m = marque();
    const deSuite = !!m && Date.now() - m.t < DE_SUITE;
    // Une page qui attend son écran se rouvre seule ; un geste, lui, est à refaire : la page rechargée le dit (`redire`).
    if (enRoute || (!deSuite && await libre() && marquer({ t: Date.now(), chemin, geste: document.querySelector('[data-attente-page]') ? '' : pour }))) {
      if (!enRoute) { enRoute = true; location.reload(); }
      return new Promise(() => {}); // la page s'en va : personne n'a de phrase à dire
    }
    dire(`<b>SkanFact a été mis à jour</b> : recharge pour ${pour}.`, () => { void rechargerSurDemande(); });
    return false;
  }
  /** @param {string} html @param {(() => void) | null} geste */
  function dire(html, geste) {
    document.getElementById('maj-ecran')?.remove();
    const b = document.createElement('div');
    b.id = 'maj-ecran';
    b.className = 'banner info maj-ecran';
    b.setAttribute('role', 'alert');
    b.innerHTML = `<span>${html}</span>${geste ? '<button type="button" class="btn" data-recharger>Recharger</button>' : ''}<button type="button" class="btn btn-ghost" data-plus-tard>${geste ? 'Plus tard' : 'Compris'}</button>`;
    /** @type {HTMLButtonElement} */ (b.querySelector('[data-plus-tard]')).onclick = () => b.remove();
    const r = /** @type {HTMLButtonElement | null} */ (b.querySelector('[data-recharger]'));
    if (r) r.onclick = geste;
    document.body.appendChild(b);
  }
  // Rechargée pour un geste (« Nouveau salarié », lire une photo) : rien ne s'est ouvert, la page dit pourquoi, une fois.
  const redire = () => {
    const m = marque();
    if (!m || !m.geste) return;
    marquer({ ...m, geste: '' });
    dire(`<b>SkanFact vient d'être mis à jour.</b> Refais ton geste pour ${m.geste}.`, null);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', redire); else redire();

  // Un écran qui n'est pas venu : la phrase de qui l'attendait, sauf quand c'est la mise à jour (le réseau n'y est pour rien).
  /** @param {string} phrase */
  const pourquoi = (phrase) => (autre ? 'SkanFact a été mis à jour : recharge la page, puis réessaie.' : phrase);
  w.SkanEcrans = { charger, sansAttendre, pourquoi, enMemoire, question, recharger: rechargerSurDemande };
})();
