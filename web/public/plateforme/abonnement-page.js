// @ts-check
// (1.390.361, L19 ; docs/leger.md) La page « Ton abonnement » des Paramètres : l'état, les offres et leurs prix, ce qui
// se passe à l'échéance, l'histoire de l'abonnement, ses factures et ses modules. Chargée par abonnement.js quand on
// l'ouvre (elle partait avec la première ouverture de toute l'application) ; ce qu'elle partage avec la pastille et le
// bandeau (les mots, les montants, les offres) vit dans abonnement.js, une seule fois.
(function () {
  'use strict';
  const w = /** @type {any} */ (window);
  const { A_VENIR, DOIT, EN_PLUS, ETATS_FACTURE, ICONE_COCHE, ICONE_MAIL, MODULES, NATURES, OFFRES, apresEnClair, avecMillimes, caisseAVenir, ceQuiNEstPasDansLOffre, changementEnClair, core, decoder, enListe, enMots, esc, etatEnClair, inclusDe, jour, jourIso, joursEntre, jourDeTunis, majuscule, montant, nomOffre, pl, quandCommence, relancesEnMots, somme } = w.SkanAbonnement._;
  // Les types que la page partage avec abonnement.js (un script ne voit pas ceux d'un autre) : recopiés, sans effet au chargement.
  /** @typedef {{ aujourdhui?: string, etat: 'essai' | 'actif' | 'en_retard' | 'lecture_seule' | 'hors', jusquAu?: string, jours?: number,
   *   offre?: string, periodicite?: string, resilie?: boolean, echeance?: string, lectureSeuleLe?: string, apresEssai?: boolean,
   *   depuis?: string, raison?: string, fermes?: string[] }} Etat */
  /** @typedef {{ caisses?: number | null, etablissements?: number | null, salaries?: number | null, paie?: number | null, compta?: number | null, stock?: number | null, pilotage?: number | null }} Contenu */
  /** @typedef {{ essentiel?: Contenu, complet?: Contenu }} Contenus */

  /**
   * @typedef {{ appel: (methode: string, chemin: string, corps?: unknown) => Promise<any>, ecrire?: (() => unknown) | null }} Outils
   * @typedef {{ type: 'facture' | 'avoir', numero: string, date: string, echeance: string | null, devise: string, net: string,
   *   paye: string | null, credite: string | null, reste: string | null, statut: string | null, payable: boolean, document: any,
   *   periode: { debut: string, fin: string, offre: string, periodicite: string } | null }} PieceAbo
   * @typedef {{ entreprise: any, client: any, pieces: PieceAbo[] }} FacturesAbo
   */

  /** @param {FacturesAbo} fa @param {PieceAbo} p */
  const titreDe = (fa, p) => `${core().titreDePiece(p.document, fa.entreprise)} ${p.numero}`;
  // Un numéro de pièce ne se coupe pas à son tiret (au téléphone, « FAC-2026- » puis « 003 » ne se lit plus).
  /** @param {string} n */
  const num = (n) => `<span class="abo-num">${esc(n)}</span>`;
  // Ce qu'une facture a déjà reçu : ses paiements, et ce que ses avoirs en ont retiré (de quoi relire le reste).
  /** @param {PieceAbo} p */
  const recu = (p) => [Number(p.paye) > 0 ? `payé ${somme(p.paye, p.devise)}` : '', Number(p.credite) > 0 ? `avoirs ${somme(p.credite, p.devise)}` : ''].filter(Boolean).join(' · ');
  // Sous le montant, ce qui reste à savoir pour cette pièce (l'état, lui, est dans sa pastille : il ne se redit pas). En
  // HTML, déjà échappé.
  // (1.389.5, CONS3-5) Ce que la facture a reçu au-delà de ce qu'elle doit encore, ses avoirs déduits : une facture
  // réglée puis annulée par son avoir. La pastille dit « Payée » (la règle de toutes les factures) ; ceci dit ce qu'on doit
  // au client — la console le dit « à rendre », l'application « trop-perçu ».
  /** @param {PieceAbo} p */
  const enTrop = (p) => {
    if (p.type !== 'facture' || !(Number(p.paye) > 0)) return 0;
    const t = Number(p.paye) - Math.max(0, Number(p.net) - Number(p.credite || 0));
    return t > 0.0005 ? t : 0;
  };
  /** @param {PieceAbo} p */
  // (1.390.102, NCONS-7) « après l'avoir » seulement quand un avoir a crédité la facture : un simple trop-perçu n'en a pas.
  const tropEnMots = (p) => `${somme(String(enTrop(p)), p.devise)} payés en trop${Number(p.credite || 0) > 0 ? ' après l\'avoir' : ''} : SkanFact te les doit`;
  /** @param {PieceAbo} p */
  function ouEnEst(p) {
    if (enTrop(p)) return esc(tropEnMots(p));
    if (p.type === 'avoir') return p.document && p.document.creditOfNumber ? `corrige la facture ${num(String(p.document.creditOfNumber))}` : '';
    if (p.statut === 'a_payer') return p.echeance ? esc(`à régler au plus tard le ${jour(p.echeance)}`) : '';
    if (p.statut === 'en_retard') return esc(`échue le ${jour(p.echeance || '')} · reste ${somme(p.reste, p.devise)}`);
    if (p.statut === 'partielle') return esc(`reste ${somme(p.reste, p.devise)} · ${recu(p)}`);
    return '';
  }

  // (1.389.2, CONS3-1) « Ses coordonnées sont sur la facture » ne se dit que si le RIB de SkanFact y est : une facture
  // émise sans lui ne porte que « Paiement par virement bancaire », et le client cherchait où virer.
  /** @param {any} societe */
  const aideReglement = (societe) => (societe && typeof societe.rib === 'string' && societe.rib.trim()
    ? 'Règle-la par virement ou par chèque : les coordonnées de SkanFact sont sur la facture.'
    : 'Ses coordonnées de virement ne sont pas sur la facture : demande-les à SkanFact (Aide, « Écrire au support ») avant de virer.');

  // « Tes factures » : celles que l'entreprise SkanFact a émises pour l'abonnement, la plus récente d'abord ; « Voir » sur
  // chacune, « Payer en ligne » sur celle qui doit encore — le vert sur la plus ancienne, l'étape suivante (un seul vert).
  // Sans paiement en ligne, une facture qui doit encore dit comment la régler (`aideReglement`).
  /** @param {FacturesAbo} fa */
  function sesFactures(fa) {
    const aPayer = fa.pieces.filter((p) => p.payable);
    const verte = aPayer[aPayer.length - 1];
    const lignes = fa.pieces.map((p, i) => {
      const periode = p.periode ? `${nomOffre(p.periode.offre)} ${p.periode.periodicite === 'mensuel' ? 'au mois' : 'à l\'année'} · du ${jour(p.periode.debut)} au ${jour(p.periode.fin)}` : '';
      const doit = !!p.statut && DOIT.includes(p.statut);
      return `<li class="abo-facture${doit ? ' doit' : ''}" data-numero="${esc(p.numero)}">
        <div class="abo-fa-quoi"><b>${esc(core().titreDePiece(p.document, fa.entreprise))} ${num(p.numero)}</b><span>${esc(periode)}</span></div>
        <div class="abo-fa-montant"><b>${esc(somme(p.net, p.devise))}</b>${ouEnEst(p) ? `<span>${ouEnEst(p)}</span>` : ''}</div>
        ${p.statut ? `<span class="abo-fa-etat ${esc(p.statut)}">${esc(ETATS_FACTURE[p.statut] || '')}</span>` : '<span class="abo-fa-etat avoir">Avoir</span>'}
        <div class="abo-fa-gestes">
          ${p.payable ? `<button type="button" class="btn btn-sm${p === verte ? ' btn-primary' : ''}" data-payer="${i}">Payer ${esc(somme(p.reste, p.devise))} en ligne</button>` : ''}
          <button type="button" class="btn btn-sm" data-voir="${i}">Voir</button>
        </div>
        ${doit && !p.payable ? `<p class="abo-fa-aide">${aideReglement(fa.entreprise)}</p>` : ''}
      </li>`;
    }).join('');
    return `<div class="abo-section" id="abo-factures">
      <div class="abo-section-tete"><h3>Tes factures</h3><p>Les factures de SkanFact pour ton abonnement, telles qu'elles s'impriment.${aPayer.length ? ' Tu les règles ici, en ligne : ton abonnement suit dès que le paiement est confirmé.' : ''}</p></div>
      <ul class="abo-factures">${lignes}</ul>
      <p class="small abo-refus" role="alert" hidden></p>
    </div>`;
  }

  // « Payer en ligne » : le serveur ouvre le paiement chez le prestataire de l'entreprise SkanFact, pour le RESTE (le
  // chiffre du serveur : le navigateur ne décide d'aucun montant) ; on y paie, puis la page de retour de l'espace client
  // dit ce que le prestataire a confirmé, et ramène ici (« Ton abonnement » de CETTE entreprise, jamais un espace client
  // ouvert avant dans l'onglet).
  /** @param {Outils} o @param {PieceAbo} p @param {HTMLButtonElement} b @param {HTMLElement} refus */
  async function payer(o, p, b, refus) {
    /** @param {string} texte */
    const dire = (texte) => { refus.textContent = texte; refus.hidden = false; b.disabled = false; };
    b.disabled = true;
    refus.hidden = true;
    /** @type {any} */
    let r;
    try { r = await o.appel('POST', '/abonnement/payer', { numero: p.numero }); } catch (x) { dire(x instanceof Error ? x.message : String(x)); return; }
    if (!r || typeof r.adresse !== 'string') { dire('Le paiement en ligne ne répond pas : réessaie dans un instant.'); return; }
    try {
      sessionStorage.setItem('skanfact.abonnement.retour', new URLSearchParams(location.search).get('e') || '');
      sessionStorage.removeItem('skanfact.espace');
    } catch { /* sans stockage, la page de retour propose de la fermer */ }
    location.assign(r.adresse);
  }

  // « Imprimer ou enregistrer en PDF » : une page à part, mise en page comme la v10 le fait pour son PDF. La pièce
  // n'exécute rien (« sandbox ») : elle s'affiche, et s'imprime (« allow-modals »).
  /** @param {FacturesAbo} fa @param {PieceAbo} p @param {string | undefined} tampon */
  function imprimer(fa, p, tampon) {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-same-origin allow-modals');
    f.className = 'abo-impression';
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px';
    f.onload = () => {
      const d = f.contentDocument;
      if (d) { try { core().fitToPage(d); core().paginate(d); } catch { /* la page s'imprime telle quelle */ } }
      if (f.contentWindow) f.contentWindow.print();
      setTimeout(() => f.remove(), 60_000);
    };
    f.srcdoc = core().documentHtml(p.document, fa.client, fa.entreprise, { stampText: tampon });
    document.body.appendChild(f);
  }

  // Une pièce, telle que SkanFact l'imprime, à la place de l'onglet ; « ← Ton abonnement » y ramène (relu au serveur).
  // Le vert : « Payer en ligne » si elle doit encore et se règle en ligne, sinon « Imprimer ».
  /** @param {HTMLElement} el @param {Outils} o @param {FacturesAbo} fa @param {PieceAbo} p */
  function voir(el, o, fa, p) {
    const tampon = p.statut === 'payee' ? 'Payée' : p.statut === 'annulee' ? 'Annulée' : undefined;
    const reste = p.reste === null ? '' : Number(p.reste) > 0 ? `Reste à payer : <b>${esc(somme(p.reste, p.devise))}</b>`
      : enTrop(p) ? `Rien à payer sur cette facture · <b>${esc(tropEnMots(p))}</b>` : 'Rien à payer sur cette facture';
    el.innerHTML = `<div class="abo abo-vue-piece">
      <div class="abo-piece-barre">
        <button type="button" class="btn btn-sm" id="abo-retour">← Ton abonnement</button>
        <span class="abo-piece-reste">${reste}${recu(p) ? `<span class="muted"> · ${esc(recu(p))}</span>` : ''}</span>
        <span class="abo-piece-gestes">${p.payable ? `<button type="button" class="btn btn-primary" id="abo-payer-piece">Payer ${esc(somme(p.reste, p.devise))} en ligne</button>` : ''}<button type="button" class="btn${p.payable ? '' : ' btn-primary'}" id="abo-imprimer">Imprimer ou enregistrer en PDF</button></span>
      </div>
      <p class="small abo-refus" role="alert" hidden></p>
      <iframe class="abo-piece" sandbox="allow-same-origin" title="${esc(titreDe(fa, p))}"></iframe>
    </div>`;
    const cadre = /** @type {HTMLIFrameElement} */ (el.querySelector('iframe.abo-piece'));
    const zoom = Math.max(0.3, Math.min(1, Math.floor((cadre.clientWidth - 2) / 794 * 100) / 100));
    cadre.srcdoc = core().documentHtml(p.document, fa.client, fa.entreprise, { preview: true, stampText: tampon, zoom });
    /** @type {HTMLElement} */ (el.querySelector('#abo-retour')).onclick = () => { void dessiner(el, o); };
    /** @type {HTMLElement} */ (el.querySelector('#abo-imprimer')).onclick = () => imprimer(fa, p, tampon);
    const bp = /** @type {HTMLButtonElement | null} */ (el.querySelector('#abo-payer-piece'));
    if (bp) bp.onclick = () => { void payer(o, p, bp, /** @type {HTMLElement} */ (el.querySelector('.abo-refus'))); };
    // Le haut de la facture, sous la barre de l'écran (au téléphone, elle reste en haut : la marge la laisse voir).
    /** @type {HTMLElement} */ (el.querySelector('.abo-vue-piece')).scrollIntoView({ block: 'start' });
  }

  // La remise de sa prochaine période (0106 ; docs/abonnement.md C17) : laquelle, et pourquoi. Jamais le nom d'une autre
  // société (la base ne le rend pas) ; les prix des cartes restent ceux de la grille, avant la remise.
  /** @typedef {{ nature: 'groupe' | 'cabinet', taux: number, groupe: string | null, cabinet: string | null, jusquAu: string | null }} Remise */
  /** @param {Remise} r */
  function remiseEnClair(r) {
    const pourquoi = r.nature === 'groupe'
      ? `Remise de groupe${r.groupe ? ` (${r.groupe})` : ''} : la première société abonnée du groupe paie le prix normal, les suivantes ont la remise.`
      : `Ton entreprise est venue par son cabinet${r.cabinet ? `, ${r.cabinet}` : ''} : la remise vaut pour chaque période qui commence${r.jusquAu ? ` au plus tard le ${jour(r.jusquAu)}` : ' dans sa première année'}.`;
    return `<div class="abo-remise" id="abo-remise"><b>−${r.taux} % sur ta prochaine facture</b><span>${esc(pourquoi)}</span>
      <span>Elle porte sur tout le hors taxes de la facture, l'offre et ce qui s'ajoute. Les prix ci-dessous sont ceux d'avant la remise.</span></div>`;
  }

  // L'année contre douze mois (revue du 22/10/2026 : « deux mois offerts », que l'écran ne disait pas). Calculé sur les
  // prix du jour, en millimes : des mois entiers offerts se disent en mois, sinon l'économie se dit en dinars ; rien quand
  // l'année ne coûte pas moins.
  /** @param {string | undefined} an @param {string | undefined} mois */
  function aLAnnee(an, mois) {
    const enMillimes = (/** @type {string} */ t) => { const [e = '0', d = ''] = String(t).split('.'); return BigInt(e) * 1000n + BigInt((d + '000').slice(0, 3)); };
    if (!an || !mois) return '';
    const a = enMillimes(an), m = enMillimes(mois), economie = m * 12n - a;
    if (m <= 0n || economie <= 0n) return '';
    if (economie % m === 0n) { const n = Number(economie / m); return `À l'année, ${n === 1 ? 'un mois offert' : `${enMots(n)} mois offerts`}.`; }
    const t = `${economie / 1000n}.${String(economie % 1000n).padStart(3, '0')}`;
    return `À l'année, ${montant(t)} d'économie sur douze mois.`;
  }

  // Le choix d'une offre (1.84.0 ; 1.118.0 : un bouton par offre et par durée, dans sa carte). Le bouton ouvre le
  // récapitulatif (1.121.0 : le prix, la remise, le total à régler, ce qui se passe ensuite) avec « Annuler » et la
  // confirmation : rien ne part au premier clic. Envoyé, l'onglet se redessine et dit ce qui a été choisi. Un refus se dit
  // dans le récapitulatif.
  /** @typedef {{ prixHt: string, enPlus: { option: string, quantite: number, montantHt: string }[], net: string }} FactureDeLOffre */
  // (1.390.391) Ce qui s'ajoute à l'offre sur cette facture, en toutes lettres : « la paie, 5 salariés en plus » ; et sa somme.
  /** @param {FactureDeLOffre['enPlus']} lignes */
  function ceQuiSAjoute(lignes) {
    const noms = lignes.map((l) => {
      const [genre = '', module = ''] = l.option.split('_'), dit = MODULES[module];
      if (genre === 'module') return dit || module;
      if (genre === 'rattrapage') return `${dit || module}, ouverte pendant la période en cours`;
      const mot = (EN_PLUS.find((/** @type {any} */ x) => x.option === l.option) || {}).mot || [l.option];
      return `${pl(l.quantite, mot[0], mot[1])} en plus`;
    });
    const somme = lignes.reduce((s, l) => { const [e = '0', d = ''] = l.montantHt.split('.'); return s + BigInt(e) * 1000n + BigInt((d + '000').slice(0, 3)); }, 0n);
    return { noms: majuscule(noms.join(' ; ')), ht: `${somme / 1000n}.${String(somme % 1000n).padStart(3, '0')}`, uneFois: lignes.some((l) => l.option.startsWith('rattrapage_')) };
  }
  /** @typedef {{ prixDe: (offre: string, periodicite: string) => string | undefined, factureDe: (offre: string, periodicite: string) => FactureDeLOffre | null, estime: boolean, remise: Remise | null, etat: Etat, enLigne: boolean, auto: boolean }} InfosChoix */
  /** @param {HTMLElement} el @param {Outils} o @param {InfosChoix} infos */
  function brancherChoix(el, o, infos) {
    const offres = /** @type {HTMLElement | null} */ (el.querySelector('.abo-offres'));
    const tete = /** @type {HTMLElement | null} */ (el.querySelector('#abo-aller-offres'));
    if (tete && offres) tete.onclick = () => {
      /** @type {HTMLElement} */ (el.querySelector('#abo-offres')).scrollIntoView({ block: 'start', behavior: 'smooth' });
      /** @type {HTMLElement | null} */ (offres.querySelector('[data-choisir]'))?.focus({ preventScroll: true });
    };
    const re = /** @type {HTMLButtonElement | null} */ (el.querySelector('#abo-rechoisir'));
    if (re && offres) re.onclick = () => {
      offres.classList.remove('abo-replie'); re.disabled = true;
      /** @type {HTMLElement} */ (el.querySelector('#abo-offres')).scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    // Une seule confirmation ouverte à la fois ; pendant qu'elle l'est, son bouton est le seul vert de l'onglet.
    const fermer = () => {
      el.querySelectorAll('[data-choisir]').forEach((b) => b.removeAttribute('aria-pressed'));
      if (tete) tete.classList.add('btn-primary');
    };
    el.querySelectorAll('[data-choisir]').forEach((x) => {
      const b = /** @type {HTMLButtonElement} */ (x);
      b.onclick = () => {
        const [offre = '', periodicite = ''] = String(b.dataset.choisir).split(':');
        const facture = infos.factureDe(offre, periodicite), ht = facture ? facture.prixHt : infos.prixDe(offre, periodicite);
        if (!ht) return;
        fermer();
        b.setAttribute('aria-pressed', 'true');
        if (tete) tete.classList.remove('btn-primary');
        const nom = (OFFRES[offre] || { nom: offre }).nom, dit = periodicite === 'annuel' ? 'à l\'année' : 'au mois';
        const actif = infos.etat.etat === 'actif';
        // (1.390.388, Y23) Le total que la facture demandera : (1.390.391) la pièce entière, avec ce qui s'ajoute et la remise,
        // aux taux ordinaires tant que l'entreprise SkanFact n'est pas désignée. Inconnu (un prix manque) : la facture le précise.
        const ttc = facture ? facture.net : undefined, plus = facture && facture.enPlus.length ? ceQuiSAjoute(facture.enPlus) : null;
        const par = periodicite === 'annuel' ? 'par an' : 'par mois', parTotal = plus && plus.uneFois ? 'pour cette facture' : par;
        // (1.122.0) Le renouvellement de l'état (« Renouveler maintenant ») se dit comme tel, dans le même récapitulatif.
        const renouvelle = b.dataset.verbe === 'renouveler';
        const d = dialogue(el, {
          titre: renouvelle ? `Renouveler ${esc(nom)}, ${dit}` : `${esc(nom)}, ${dit}`,
          corps: `<dl class="abo-recap">
              <div><dt>Abonnement ${esc(nom)}</dt><dd>${esc(montant(ht))} HT ${par}</dd></div>
              ${plus ? `<div class="abo-recap-plus"><dt>Ce qui s'ajoute<span>${esc(plus.noms)}</span></dt><dd>${esc(montant(plus.ht))} HT ${parTotal}</dd></div>` : ''}
              ${infos.remise ? `<div><dt>Remise de ${esc(String(infos.remise.taux))} %</dt><dd>${ttc ? 'déduite du total' : 'déduite sur la facture'}</dd></div>` : ''}
              ${ttc ? `<div class="abo-recap-total"><dt>Total à régler<span>TVA et timbre fiscal compris${infos.estime ? ', aux taux ordinaires' : ''}</span></dt><dd>${esc(montant(ttc, true))} ${parTotal}</dd></div>`
                // (1.390.34, issue 4 ENTREE-25) Sans le total connu, la ligne le dit au lieu de disparaître : on ne paie pas un HT.
                : '<div class="abo-recap-total"><dt>Total à régler<span>TVA et timbre fiscal compris</span></dt><dd>précisé sur la facture</dd></div>'}
            </dl>
            <ul class="abo-suite">
              <li>${actif ? 'Pour la période qui suit celle qui est payée. ' : ''}${infos.auto ? 'Ta facture est faite tout de suite : elle arrive ici, dans « Tes factures », et un e-mail te la confirme.' : 'SkanFact prépare ta facture sur ce choix : elle arrive ici, dans « Tes factures », et un e-mail te prévient quand elle est prête.'}</li>
              <li>Rien n'est payé avant que tu la règles${infos.enLigne ? ', en ligne ou par virement' : ', par virement ou par chèque'}.</li>
              ${/* (1.390.105, revue du 30/11, UXE-12) La conséquence se dit AVANT le geste : une fois la facture faite, le choix
                   ne se change plus d'ici. Sonia voulait comparer avec l'annuel, et l'apprenait après. */''}
              ${renouvelle ? '' : `<li><b>Une fois ta facture faite, ce choix ne se change plus d'ici</b> : pour passer ${periodicite === 'annuel' ? 'au mois' : 'à l\'année'} ou changer d'offre, il faudra nous écrire à contact@skanfact.tn. Compare avant de choisir.</li>`}
              <li>${esc(quandCommence(infos.etat))}</li>
            </ul>`,
          gestes: `<button type="button" class="btn" data-annuler>Annuler</button><button type="button" class="btn btn-primary" data-confirmer>${renouvelle ? 'Renouveler' : `Je choisis ${esc(nom)}, ${dit}`}</button>`,
          fermee: () => { fermer(); b.focus(); },
        });
        const refus = /** @type {HTMLElement} */ (d.querySelector('.abo-refus'));
        const ok = /** @type {HTMLButtonElement} */ (d.querySelector('[data-confirmer]'));
        ok.onclick = async () => {
          ok.disabled = true; refus.hidden = true;
          try { await o.appel('POST', '/abonnement/choisir', { offre, periodicite }); } catch (e) {
            refus.textContent = e instanceof Error ? e.message : String(e); refus.hidden = false; ok.disabled = false; return;
          }
          d.close();
          await dessiner(el, o);
          /** @type {HTMLElement | null} */ (el.querySelector('#abo-payer'))?.scrollIntoView({ block: 'nearest' });
        };
      };
    });
  }

  // (1.121.0) Le récapitulatif d'un geste qui engage (choisir une offre, ouvrir un module), dans une fenêtre au-dessus de
  // l'onglet. Ouvert dans la carte de l'offre (recette du 23/10/2026), il poussait sa liste vers le bas et laissait un
  // trou dans la carte voisine ; le total à régler, TVA et timbre compris, n'y était pas redit. « Annuler », Échap ou un
  // clic à côté la referment sans rien faire.
  /** @param {HTMLElement} el @param {{ titre: string, corps: string, gestes: string, fermee: () => void }} d */
  function dialogue(el, d) {
    let dlg = /** @type {HTMLDialogElement | null} */ (el.querySelector('#abo-dialogue'));
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'abo-dialogue'; dlg.className = 'abo-dialogue'; el.appendChild(dlg); }
    const f = dlg;
    f.setAttribute('aria-labelledby', 'abo-dialogue-titre');
    f.innerHTML = `<h3 id="abo-dialogue-titre">${d.titre}</h3>${d.corps}<p class="small abo-refus" role="alert" hidden></p>
      <div class="abo-confirmer-gestes">${d.gestes}</div>`;
    f.onclose = () => d.fermee();
    f.onclick = (e) => { if (e.target === f) f.close(); };
    /** @type {HTMLElement} */ (f.querySelector('[data-annuler]')).onclick = () => f.close();
    if (!f.open) f.showModal();
    return f;
  }

  // « Ne pas renouveler » (1.119.0 ; 0171) : ce qui se passera, avant le geste ; « Garder mon abonnement »
  // referme sans rien faire. « Reprendre mon abonnement » : d'un clic, tant que la période court.
  /** @param {HTMLElement} el @param {Outils} o @param {Etat} etat */
  function brancherRenouvellement(el, o, etat) {
    /** @param {boolean} renouveler @param {HTMLButtonElement} b @param {HTMLElement | null} refus */
    const poser = async (renouveler, b, refus) => {
      b.disabled = true; if (refus) refus.hidden = true;
      try { await o.appel('POST', '/abonnement/renouvellement', { renouveler }); } catch (e) {
        if (refus) { refus.textContent = e instanceof Error ? e.message : String(e); refus.hidden = false; }
        b.disabled = false; return;
      }
      const ouverte = /** @type {HTMLDialogElement | null} */ (el.querySelector('#abo-dialogue'));
      if (ouverte && ouverte.open) ouverte.close();
      await dessiner(el, o);
    };
    const reprendre = /** @type {HTMLButtonElement | null} */ (el.querySelector('#abo-reprendre'));
    if (reprendre) reprendre.onclick = () => { void poser(true, reprendre, null); };
    const arreter = /** @type {HTMLButtonElement | null} */ (el.querySelector('#abo-arreter'));
    if (!arreter) return;
    // (1.121.0) Dans la même fenêtre que les autres gestes qui engagent : ouverte dans la page, elle poussait les offres.
    arreter.onclick = () => {
      const d = dialogue(el, {
        titre: 'Ne pas renouveler ton abonnement ?',
        corps: `<ul class="abo-suite">
            <li>Ton abonnement va jusqu'au <b>${esc(jour(etat.jusquAu))}</b>, puis l'entreprise passe en lecture seule.</li>
            <li>Tout se lira, s'imprimera et s'exportera ; rien de nouveau ne se créera.</li>
            <li>Tu pourras le reprendre d'un clic jusqu'à cette date.</li>
          </ul>`,
        gestes: '<button type="button" class="btn" data-arreter>Ne pas renouveler</button><button type="button" class="btn btn-primary" data-annuler>Garder mon abonnement</button>',
        fermee: () => arreter.focus(),
      });
      const ok = /** @type {HTMLButtonElement} */ (d.querySelector('[data-arreter]'));
      // Posé, la fenêtre se referme et l'onglet se redessine ; refusé, elle reste ouverte et dit pourquoi.
      ok.onclick = () => { void poser(false, ok, /** @type {HTMLElement} */ (d.querySelector('.abo-refus'))); };
    };
  }

  // Ouvrir la paie ou la comptabilité complète tout de suite (1.119.0 ; 0171) : la confirmation dit ce que la prochaine
  // facture rattrapera, lu au serveur (rien n'est compté ici), puis le geste.
  /** @param {HTMLElement} el @param {Outils} o */
  function brancherModules(el, o) {
    el.querySelectorAll('[data-module]').forEach((x) => {
      const b = /** @type {HTMLButtonElement} */ (x);
      b.onclick = async () => {
        const module = String(b.dataset.module);
        /** @type {any} */
        let ap;
        try { ap = await o.appel('POST', '/abonnement/module', { module, apercu: true }); } catch (e) {
          dialogue(el, { titre: 'Impossible pour l\'instant', corps: `<p class="abo-refus" role="alert">${esc(e instanceof Error ? e.message : e)}</p>`,
            gestes: '<button type="button" class="btn" data-annuler>Fermer</button>', fermee: () => b.focus() });
          return;
        }
        const nom = MODULES[module] || module;
        const par = ap.periodicite === 'annuel' ? 'par an' : 'par mois';
        const d = dialogue(el, {
          titre: `${esc(majuscule(nom))} s'ouvre aujourd'hui`,
          corps: `<dl class="abo-recap">
              <div><dt>Prix ${esc(/** @type {any} */ (window).SkanCompta.deNom(nom))}</dt><dd>${esc(montant(String(ap.prixHt), true))} HT ${par}</dd></div>
              ${Number(ap.jours) > 0 ? `<div class="abo-recap-total"><dt>Rattrapé sur ta prochaine facture<span>du ${esc(jour(ap.du))} au ${esc(jour(ap.au))}, ${esc(pl(Number(ap.jours), 'jour'))} sur ${esc(String(ap.sur))}</span></dt><dd>${esc(montant(String(ap.rattrapageHt), true))} HT</dd></div>` : ''}
            </dl>
            <ul class="abo-suite"><li>${Number(ap.jours) > 0
              ? 'Ensuite, chaque facture la compte, tant que tu la gardes.'
              : 'Rien à rattraper pour les jours qui restent : ta prochaine facture la compte, puis chaque période, tant que tu la gardes.'}</li></ul>`,
          gestes: `<button type="button" class="btn" data-annuler>Annuler</button><button type="button" class="btn btn-primary" data-ouvrir>Ouvrir ${esc(nom)}</button>`,
          fermee: () => b.focus(),
        });
        const ok = /** @type {HTMLButtonElement} */ (d.querySelector('[data-ouvrir]'));
        const refus = /** @type {HTMLElement} */ (d.querySelector('.abo-refus'));
        ok.onclick = async () => {
          ok.disabled = true; refus.hidden = true;
          try { await o.appel('POST', '/abonnement/module', { module }); } catch (e) {
            refus.textContent = e instanceof Error ? e.message : String(e); refus.hidden = false; ok.disabled = false; return;
          }
          d.close();
          await dessiner(el, o);
        };
      };
    });
  }

  /** @param {HTMLElement} el @param {Outils} o */
  async function dessiner(el, o) {
    /** @type {{ aujourdhui: string, etat: Etat, prix: { offre: string, periodicite: string, montantHt: string, net?: string | null, facture?: FactureDeLOffre | null, netEstime?: boolean }[], options?: { option: string, periodicite: string, montantHt: string }[], aVenir?: { quoi: string, periodicite: string, aPartirDu: string, montantHt: string }[], compte?: { offre: string, comptes: Record<string, number>, inclus: Record<string, number | null> } | null, historique: { le: string, nature: string, apres: any }[], factures: FacturesAbo | null, enLigne?: boolean, modules?: string[], regles?: { essai?: number | null, grace?: number | null, relances?: number[] }, contenu?: { duJour?: Contenus, aVenir?: { offre: string, quoi: string, nombre: number, aPartirDu: string }[] }, fermes?: string[], remise?: Remise | null, choix?: { offre: string, periodicite: string, le: string, par: string | null, refuse?: boolean } | null, peutChoisir?: boolean, auto?: boolean, prochaine?: { debut: string, offre: string, periodicite: string, montantHt: string, net?: string, remise: number | null } | null, rappels?: { rang: string, le: string }[] }} */
    let a;
    try { a = await o.appel('GET', '/abonnement'); } catch (x) {
      el.innerHTML = `<p class="small" role="alert">${esc(x instanceof Error ? x.message : x)}</p><button type="button" class="btn btn-sm" id="abo-relire">Réessayer</button>`;
      /** @type {HTMLElement} */ (el.querySelector('#abo-relire')).onclick = () => { void dessiner(el, o); };
      return;
    }
    const regles = a.regles || {};
    // Une facture qui doit encore passe juste sous l'état : c'est ce qu'il y a à faire (calculé ici, avant l'état, qui le dit).
    const aFaire = !!a.factures && a.factures.pieces.some((p) => !!p.statut && DOIT.includes(p.statut));
    const aRegler = a.factures ? a.factures.pieces.find((p) => !!p.statut && DOIT.includes(p.statut) && !!p.periode) : undefined;
    // (1.390.366) Le jour où le choix a été fait, et si sa facture se fait seule : la lecture seule dit depuis quand on attend.
    const demandeeLe = a.choix ? jourIso(String(a.choix.le)) : '', seule = !!a.auto && !!a.choix && !a.choix.refuse;
    const c = etatEnClair(a.etat, regles, { aFaire: aFaire ? 'payer' : a.choix ? 'attendre' : null, demandeeLe, enLigne: !!a.enLigne, auto: seule,
      prolonge: a.historique.some((v) => v.nature === 'essai_prolonge'), rappels: a.rappels || [], periode: aRegler ? aRegler.periode : null });
    // Choisir son offre ici (1.84.0, 0158 ; 1.118.0 : un bouton par offre) : qui peut payer l'abonnement, quand aucune
    // facture n'attend son paiement, et pour une entreprise qui a un abonnement que SkanFact n'a pas suspendu.
    const suspendue = a.etat.etat === 'lecture_seule' && a.etat.raison === 'suspendu';
    const resilie = a.etat.etat === 'actif' && !!a.etat.resilie;
    // Résilié pendant sa période payée, l'abonnement se reprend d'abord (1.119.0) : un choix n'y aurait pas de facture.
    const peutChoisirIci = !!a.peutChoisir && !aFaire && a.etat.etat !== 'hors' && !suspendue && !resilie;
    /** @param {string} offre @param {string} periodicite */
    const prixDe = (offre, periodicite) => (a.prix.find((p) => p.offre === offre && p.periodicite === periodicite) || {}).montantHt;
    // Ce que chaque offre comprend aujourd'hui, et ce qui changera (0105).
    const contenus = (a.contenu && a.contenu.duJour) || {};
    const changements = ((a.contenu && a.contenu.aVenir) || []).filter((/** @type {any} */ v) => !!changementEnClair(v));
    // Les prix à venir (0103) : chacun se dit sous le prix d'aujourd'hui dès qu'il est préparé, à l'année puis au mois ;
    // sur la carte d'une offre, ensuite, ce qu'elle comprendra (0105), par date.
    /** @param {string} quoi */
    const annonces = (quoi) => ['annuel', 'mensuel'].flatMap((p) => (a.aVenir || []).filter((v) => v.quoi === quoi && v.periodicite === p)
      .map((v) => `À partir du ${jour(v.aPartirDu)} : ${montant(v.montantHt)} HT ${p === 'annuel' ? 'par an' : 'par mois'}.`))
      .concat(changements.filter((v) => v.offre === quoi).map(changementEnClair).filter(Boolean));
    // Chaque carte a les mêmes lignes, dans le même ordre, même vides : la grille les aligne d'une carte à l'autre
    // (abonnement.css). Quand une offre annonce un changement, l'autre dit à la même place que rien ne change pour elle.
    const avecAnnonces = ['essentiel', 'complet'].some((k) => annonces(k).length > 0);
    // Ce que la facture d'une offre coûtera, TVA et timbre compris (1.119.0) : calculé au serveur par le moteur de
    // l'entreprise SkanFact ; rien quand il ne le sait pas.
    /** @param {string} k */
    const ttcDe = (k) => {
      const net = (/** @type {string} */ p) => (a.prix.find((x) => x.offre === k && x.periodicite === p) || {}).net;
      const an = net('annuel'), mois = net('mensuel');
      if (!an && !mois) return '';
      return `TVA et timbre compris : ${[an ? `${montant(an, true)} par an` : '', mois ? `${an ? 'ou ' : ''}${montant(mois, true)} par mois` : ''].filter(Boolean).join(', ')}.`;
    };
    const offres = ['essentiel', 'complet'].map((k) => {
      const o = OFFRES[k];
      if (!o) return '';
      const an = prixDe(k, 'annuel'), mois = prixDe(k, 'mensuel');
      const mm = avecMillimes(an, mois);
      const courante = a.etat.etat === 'actif' && a.etat.offre === k;
      // (1.122.0) L'offre choisie dont la facture attend (ou se prépare) se reconnaît dans sa carte (recette du 23/10/2026).
      const choisie = !courante && ((a.choix && a.choix.offre === k) || (aRegler && aRegler.periode && aRegler.periode.offre === k));
      const aVenir = annonces(k);
      const pas = courante ? ceQuiNEstPasDansLOffre(k, contenus, a.modules, a.fermes) : '';
      // Les boutons de la carte : à l'année d'abord (ce qui coûte le moins), au mois ensuite. Pendant un abonnement payé,
      // le choix vaut pour la période suivante. (1.122.0) La carte de son offre ne propose plus de « Renouveler » ce qui se
      // renouvelle déjà (« Renouveler à l'année » d'un abonnement à l'année payé 150 jours encore, recette du 23/10/2026) :
      // elle propose l'autre durée ; le renouvellement est dans l'état, quand son échéance approche.
      const verbe = a.etat.etat === 'actif' ? (courante ? 'Passer' : `Passer à ${o.nom}`) : `Choisir ${o.nom}`;
      const gestes = peutChoisirIci ? [['annuel', an, 'à l\'année'], ['mensuel', mois, 'au mois']].filter((x) => !!x[1])
        .filter(([p]) => !(courante && p === a.etat.periodicite))
        .map(([p, , dit], i) => `<button type="button" class="btn${i ? ' abo-ou' : ''}" data-choisir="${k}:${p}">${i ? `ou ${esc(String(dit))}` : `${esc(verbe)} ${esc(String(dit))}`}</button>`).join('') : '';
      // Ouvrir tout de suite ce que son offre ne contient pas (1.119.0 ; 0171) : sur la carte de son offre, pendant une
      // période payée qui court et se renouvelle.
      const ouvrir = courante && !resilie && !aFaire && a.peutChoisir ? (a.fermes || []).filter((m) => m === 'paie' || m === 'compta')
        .map((m) => `<button type="button" class="btn btn-sm" data-module="${m}">Ouvrir ${esc(MODULES[m])} maintenant…</button>`).join('') : '';
      const boutons = gestes + ouvrir;
      return `<article class="abo-offre${courante || choisie ? ' courante' : ''}" data-offre="${k}">
        <header class="abo-offre-tete"><h4>${esc(o.nom)}</h4>${courante ? '<span class="abo-badge">Ton offre</span>' : choisie ? '<span class="abo-badge">Ton choix</span>' : ''}</header>
        <p class="abo-pour">${esc(o.pour)}</p>
        <p class="abo-prix">${an ? `<b>${esc(montant(an, mm).replace(/\u00a0DT$/, ''))}</b><span>DT HT par an</span>` : ''}</p>
        <p class="abo-mois">${mois ? `ou ${esc(montant(mois, mm))} HT par mois` : ''}</p>
        <p class="abo-annee">${esc(aLAnnee(an, mois))}</p>
        <p class="abo-ttc">${esc(ttcDe(k))}</p>
        ${avecAnnonces ? `<div class="abo-avenir-bloc">${aVenir.length ? aVenir.map((t) => `<p class="abo-avenir">${esc(t)}</p>`).join('')
          : '<p class="abo-avenir-rien">Aucun changement annoncé.</p>'}</div>` : ''}
        <div class="abo-offre-gestes">${boutons ? `<div class="abo-offre-boutons">${boutons}</div>` : ''}</div>
        <div class="abo-offre-corps"><ul class="abo-inclus">${inclusDe(k, contenus[/** @type {'essentiel' | 'complet'} */ (k)] || {}, contenus.essentiel).map((/** @type {string} */ i) => (i.endsWith(A_VENIR) ? `<li class="abo-pas-encore">${ICONE_COCHE}<span>${esc(i.slice(0, -A_VENIR.length))} <em class="abo-tag">à venir</em></span></li>` : `<li>${ICONE_COCHE}<span>${esc(i)}</span></li>`)).join('')}</ul>
        ${pas ? `<p class="abo-pas">${esc(pas)}</p>` : ''}</div>
      </article>`;
    }).join('');
    /** @param {string} option @param {string} periodicite */
    const prixOption = (option, periodicite) => ((a.options || []).find((p) => p.option === option && p.periodicite === periodicite) || {}).montantHt;
    // Chez l'entreprise, aujourd'hui (14c ; 0100) : ce qu'elle utilise sur ce que son offre comprend, compté par la
    // fonction que la facture lit ; un module acheté seul le dit. Rien pendant l'essai ou un abonnement offert.
    /** @param {typeof EN_PLUS[number]} l @returns {{ texte: string, plus: boolean }} */
    const aujourdhui = (l) => {
      const module = l.option === 'module_paie' ? 'paie' : l.option === 'module_compta' ? 'compta' : null;
      if (module) return { texte: (a.modules || []).includes(module) && a.compte ? 'Achetée pour ton abonnement.' : '', plus: false };
      const c = a.compte;
      if (!c || !l.compte || !l.mot) return { texte: '', plus: false };
      const n = Number(c.comptes[l.compte] || 0), inclus = c.inclus[l.compte];
      if (inclus === null || inclus === undefined) return { texte: '', plus: false };
      return n > inclus ? { texte: `Aujourd'hui : ${pl(n, l.mot[0], l.mot[1])}, ${n - inclus} de plus que ton offre.`, plus: true }
        : { texte: `Aujourd'hui : ${pl(n, l.mot[0], l.mot[1])} sur ${inclus} compris${l.feminin ? (inclus > 1 ? 'es' : 'e') : ''}.`, plus: false };
    };
    const enPlus = EN_PLUS.map((/** @type {any} */ l) => {
      const an = prixOption(l.option, 'annuel'), mois = prixOption(l.option, 'mensuel');
      const mm = avecMillimes(an, mois);
      const compris = l.compris(contenus);
      // Un module que les deux offres contiennent ne s'achète pas seul : sa ligne se tait.
      if ((!an && !mois) || (!l.compte && !compris)) return '';
      const auj = aujourdhui(l);
      // Pas encore ouverte, la caisse ne se propose pas ; celle qui se compterait déjà en plus, elle, se dit toujours.
      if (l.option === 'caisse' && caisseAVenir() && !auj.plus) return '';
      return `<li data-option="${l.option}"><span class="abo-plus-quoi"><b>${esc(l.nom)}</b>${compris ? `<span>${esc(compris)}</span>` : ''}${auj.texte ? `<span class="abo-plus-auj${auj.plus ? ' en-plus' : ''}">${esc(auj.texte)}</span>` : ''}</span>
        <span class="abo-plus-prix">${an ? `<b>${esc(montant(an, mm))} HT par an</b>` : ''}${mois ? `<span>${an ? 'ou ' : ''}${esc(montant(mois, mm))} HT par mois</span>` : ''}${annonces(l.option).map((t) => `<span class="abo-plus-avenir">${esc(t)}</span>`).join('')}</span></li>`;
    }).join('');
    const histoire = a.etat.etat === 'hors' && a.etat.raison === 'bac_a_sable' ? '' : a.historique.map((v) => `<li><span class="abo-quand">${esc(jourDeTunis(String(v.le)))}</span><span>${esc(NATURES[v.nature] || v.nature)}${apresEnClair(v) ? ` <span class="muted">(${esc(apresEnClair(v))})</span>` : ''}</span></li>`).join('');
    const sujet = encodeURIComponent(a.etat.etat === 'actif' ? 'Mon abonnement SkanFact' : 'M\'abonner à SkanFact');
    // Les factures, lues comme la pièce les imprime : la fiche de l'entreprise SkanFact complétée de ses valeurs par défaut
    // par la même fonction que la v10 (`migrateData`), comme l'espace client.
    /** @type {FacturesAbo | null} */
    const fa = a.factures ? { entreprise: core().migrateData({ company: decoder(a.factures.entreprise) }).company, client: decoder(a.factures.client),
      pieces: a.factures.pieces.map((p) => ({ ...p, document: decoder(p.document) })) } : null;
    const factures = fa ? sesFactures(fa) : '';
    const contact = `<a href="mailto:contact@skanfact.tn?subject=${sujet}">contact@skanfact.tn</a>`;
    // « Tu as choisi… » (1.84.0) : l'état de son choix, juste sous l'état, tant que sa facture se prépare ; « Changer de
    // choix » rouvre les boutons des offres.
    // Le lendemain de la demande, une facture qui n'est pas là se relance d'un clic (elle se fait d'habitude dans la minute).
    const tarde = !!a.choix && !aFaire && !suspendue && !!o.ecrire && joursEntre(demandeeLe, a.aujourdhui) >= 1;
    const choisi = a.choix ? `<section class="abo-payer abo-choisi" id="abo-payer">
        <span class="abo-payer-ico">${ICONE_MAIL}</span>
        <div class="abo-payer-txt">
          <h4>Tu as choisi ${esc((OFFRES[a.choix.offre] || { nom: a.choix.offre }).nom)}, ${a.choix.periodicite === 'annuel' ? 'à l\'année' : 'au mois'}</h4>
          <p>Le ${esc(jourDeTunis(String(a.choix.le)))}${a.choix.par ? `, par ${esc(a.choix.par)}` : ''}. ${a.auto && !a.choix.refuse
            ? 'Ta facture se prépare : elle arrive ici, dans « Tes factures », dans un instant.'
            : 'SkanFact prépare ta facture sur ce choix : elle arrive ici, dans « Tes factures », et un e-mail te prévient quand elle est prête.'} ${a.enLigne ? 'Tu la règles en ligne, ou par virement ou par chèque.' : 'Tu la règles par virement ou par chèque.'} ${esc(quandCommence(a.etat))}</p>
          ${tarde ? `<p id="abo-tarde"><b>Demandée il y a ${esc(pl(joursEntre(demandeeLe, a.aujourdhui), 'jour'))}, elle n'est pas encore là.</b> Relance-nous : on te répond ici, dans SkanFact.</p>` : ''}
          ${peutChoisirIci || tarde ? `<p>${tarde ? '<button type="button" class="btn btn-primary btn-sm" id="abo-ecrire">Relancer SkanFact</button> ' : ''}${peutChoisirIci ? '<button type="button" class="btn btn-sm" id="abo-rechoisir">Changer de choix</button>' : ''}</p>` : ''}
        </div>
      </section>` : '';
    // Sous les offres, ce qui empêche de choisir : une facture qui attend son paiement, ou un rôle qui ne choisit pas.
    const pasDeChoix = a.etat.etat === 'hors' || suspendue ? ''
      : aFaire && a.peutChoisir ? `<p class="abo-note">Ta facture attend son paiement, juste au-dessus : règle-la d'abord. Pour changer d'offre ensuite, écris-nous à ${contact}.</p>`
        : !a.peutChoisir ? `<p class="abo-note">Ton offre se choisit par la propriétaire ou l'administratrice de l'entreprise. Une question ? ${contact}.</p>` : '';
    // Le bouton de l'état (revue du 22/10/2026 : l'état ne proposait rien, le choix était tout en bas) : choisir son offre
    // quand c'est l'étape suivante (il mène aux offres) ; nous écrire pour une entreprise suspendue. Rien pendant un
    // abonnement payé, ni quand une facture attend (elle est juste dessous, avec son bouton).
    // (1.122.0) Suspendue : écrire au support dans SkanFact (le lien d'e-mail ne faisait rien sur un poste sans logiciel de
    // courrier, recette du 23/10/2026). Payé, à l'approche de l'échéance (quinze jours, comme la pastille) : renouveler
    // tout de suite, la même offre, par le même récapitulatif que les cartes. « Ne pas renouveler » quitte l'état pour le
    // bas de l'onglet, discret, comme chez les grands éditeurs : il était le seul bouton d'un abonnement payé.
    const renouveler = a.etat.etat === 'actif' && !resilie && peutChoisirIci && !a.choix && Number(a.etat.jours) <= 15 && !!prixDe(String(a.etat.offre), String(a.etat.periodicite));
    const boutonTete = suspendue ? (o.ecrire ? '<button type="button" class="btn abo-tete-btn" id="abo-ecrire">Écrire au support</button>'
      : `<a class="btn abo-tete-btn" href="mailto:contact@skanfact.tn?subject=${sujet}">Écrire à SkanFact</a>`)
      : peutChoisirIci && !a.choix && a.etat.etat !== 'actif' ? '<button type="button" class="btn btn-primary abo-tete-btn" id="abo-aller-offres">Choisir mon offre</button>'
        // « Ne pas renouveler » et le reprendre (1.119.0 ; 0171) : qui gère l'abonnement, pendant une période payée.
        : resilie && a.peutChoisir ? '<button type="button" class="btn btn-primary abo-tete-btn" id="abo-reprendre">Reprendre mon abonnement</button>'
          : renouveler ? `<button type="button" class="btn btn-primary abo-tete-btn" id="abo-renouveler" data-choisir="${esc(String(a.etat.offre))}:${esc(String(a.etat.periodicite))}" data-verbe="renouveler">Renouveler maintenant</button>` : '';
    const arret = a.etat.etat === 'actif' && !resilie && a.peutChoisir && !aFaire ? `<div class="abo-section abo-arret-bas" id="abo-arret-bas">
        <div class="abo-section-tete"><h3>Ne pas renouveler</h3><p>L'abonnement va au bout de la période payée, jusqu'au ${esc(jour(a.etat.jusquAu))}, puis l'entreprise passe en lecture seule. Tes données restent à toi, et tu peux le reprendre d'un clic jusque-là.</p></div>
        <p><button type="button" class="btn btn-sm" id="abo-arreter">Ne pas renouveler…</button></p>
      </div>` : '';
    // La prochaine facture d'un abonnement payé qui se renouvelle (1.118.0) : son montant, par la règle de la facture,
    // et sa période. Elle arrive ici, et un e-mail le dit.
    const p = a.prochaine;
    // (1.122.0) Ce qu'elle compte, en entier (« 540 DT HT … (Essentiel à l'année) » quand la carte dit 390 : la paie, en
    // plus, ne se disait pas). Recette du 23/10/2026. (1.390.391) TVA et timbre compris : la pièce entière, avec ce qui
    // s'ajoute et la remise ; le total de la carte, l'offre seule, ne tombait pas juste avec cinq salariés de plus.
    const modulesEnPlus = (a.modules || []).filter((m) => m === 'paie' || m === 'compta');
    const prochaine = p && a.etat.etat === 'actif' && !a.etat.resilie && !aFaire && !a.choix
      ? `Prochaine facture : ${montant(p.montantHt, true)} HT${p.net ? `, soit ${montant(p.net, true)} TVA et timbre compris` : ''}, pour la période qui commence le ${jour(p.debut)} (${nomOffre(p.offre)} ${p.periodicite === 'annuel' ? 'à l\'année' : 'au mois'}${modulesEnPlus.length && p.offre !== 'complet' ? `, avec ${enListe(modulesEnPlus)}` : ''}${p.remise ? `, remise de ${p.remise} % déduite` : ''}). Elle arrivera ici, et un e-mail te préviendra.` : '';
    el.innerHTML = `<div class="abo">
      <section class="abo-tete ${c.ton}" id="abo-etat">
        <div class="abo-tete-txt">
          <span class="abo-pastille">${esc(c.pastille)}</span>
          <h3>${esc(c.titre)}</h3>
          <p>${esc(c.texte)}</p>
          ${prochaine ? `<p class="abo-prochaine" id="abo-prochaine">${esc(prochaine)}</p>` : ''}
          ${boutonTete}
        </div>
        ${c.jauge ? `<div class="abo-jauge"><span class="abo-jauge-txt">${esc(c.jauge.texte)}</span><span class="abo-barre" aria-hidden="true"><i style="width:${Math.round(c.jauge.part * 100)}%"></i></span></div>` : ''}
      </section>
      ${choisi}
      ${aFaire ? factures : ''}
      ${a.etat.etat === 'hors' ? '' : `<div class="abo-section" id="abo-offres">
        <div class="abo-section-tete"><h3>Les offres</h3><p>Un prix par entreprise, jamais par utilisateur. Hors taxes : la TVA s'ajoute.${(a.aVenir || []).length || changements.length ? ' Un changement annoncé vaut pour les périodes qui commencent à sa date : celle qui court garde son prix et ce qu\'elle comprend.' : ''}</p></div>
        ${a.remise ? remiseEnClair(a.remise) : ''}
        <div class="abo-offres${avecAnnonces ? ' avec-avenir' : ''}${a.choix ? ' abo-replie' : ''}">${offres}</div>
        ${pasDeChoix}
        ${enPlus ? `<details class="abo-plus" id="abo-plus"${/class="abo-plus-auj en-plus"/.test(enPlus) ? ' open' : ''}>
          <summary class="abo-plus-tete"><h4>Ce qui peut s'ajouter à l'offre</h4>
            <p>${caisseAVenir() ? 'Un' : 'Une caisse, un'} établissement ou un salarié de plus, un module acheté seul : compté le jour où ta facture se prépare, pour la période qu'elle paie. Ton équipe, elle, n'a pas de limite.</p></summary>
          <ul class="abo-plus-liste">${enPlus}</ul>
        </details>` : ''}
      </div>
      <div class="abo-section">
        <div class="abo-section-tete"><h3>À l'échéance</h3><p>Tes données restent à toi : tu peux tout télécharger à tout moment (Réglages › Sauvegardes).</p></div>
        <ol class="abo-etapes">
          ${regles.relances && regles.relances.length ? `<li><b>Les rappels</b><span>Un e-mail ${esc(relancesEnMots(regles.relances))}.</span></li>` : ''}
          ${typeof regles.grace === 'number' ? (regles.grace > 0
            ? `<li><b>${esc(pl(regles.grace, 'jour'))} de grâce</b><span>Après l'échéance, tout marche encore.</span></li>`
            : '<li><b>Pas de grâce</b><span>La lecture seule commence dès le lendemain de l\'échéance.</span></li>') : ''}
          <li><b>La lecture seule</b><span>Tout se lit, s'imprime et s'exporte ; rien de nouveau ne se crée.</span></li>
        </ol>
      </div>`}
      ${fa && !aFaire ? factures : ''}
      ${histoire ? `<div class="abo-section"><div class="abo-section-tete"><h3>L'histoire de l'abonnement</h3></div><ul class="abo-histoire">${histoire}</ul></div>` : ''}
      ${arret}
    </div>`;
    brancherChoix(el, o, { prixDe, factureDe: (/** @type {string} */ k, /** @type {string} */ p) => (a.prix.find((x) => x.offre === k && x.periodicite === p) || {}).facture || null,
      estime: a.prix.some((x) => x.netEstime === true), remise: a.remise || null, etat: a.etat, enLigne: !!a.enLigne, auto: !!a.auto });
    brancherRenouvellement(el, o, a.etat);
    brancherModules(el, o);
    const ecrire = /** @type {HTMLElement | null} */ (el.querySelector('#abo-ecrire'));
    if (ecrire && o.ecrire) ecrire.onclick = () => { if (o.ecrire) void o.ecrire(); };
    // (1.122.0) Le bouton du bandeau de l'accueil qui nomme un endroit (« Choisir mon offre ») y mène : l'onglet s'ouvrait
    // en haut, où le même bouton attendait un second clic (recette du 23/10/2026).
    const vers = w.SkanAbonnement && w.SkanAbonnement.aAmener;
    if (vers) {
      w.SkanAbonnement.aAmener = '';
      const cible = /** @type {HTMLElement | null} */ (el.querySelector(`#abo-${vers}`));
      if (cible) { cible.scrollIntoView({ block: 'start' }); /** @type {HTMLElement | null} */ (cible.querySelector('[data-choisir]'))?.focus({ preventScroll: true }); }
    }
    // Le choix se facture seul (1.119.0) : l'onglet se relit jusqu'à ce que sa facture soit là (une minute au plus).
    if (a.auto && a.choix && !a.choix.refuse) {
      const essais = Number(el.dataset.attenteFacture || 0);
      if (essais < 20) {
        el.dataset.attenteFacture = String(essais + 1);
        setTimeout(() => { if (el.isConnected && el.querySelector('#abo-payer.abo-choisi')) void dessiner(el, o); }, 3000);
      }
    } else delete el.dataset.attenteFacture;
    if (!fa) return;
    const refus = /** @type {HTMLElement} */ (el.querySelector('#abo-factures .abo-refus'));
    el.querySelectorAll('#abo-factures [data-voir]').forEach((b) => {
      /** @type {HTMLElement} */ (b).onclick = () => { const p = fa.pieces[Number(/** @type {HTMLElement} */ (b).dataset.voir)]; if (p) voir(el, o, fa, p); };
    });
    el.querySelectorAll('#abo-factures [data-payer]').forEach((b) => {
      const bouton = /** @type {HTMLButtonElement} */ (b);
      bouton.onclick = () => { const p = fa.pieces[Number(bouton.dataset.payer)]; if (p) void payer(o, p, bouton, refus); };
    });
  }

  w.SkanAbonnementPage = { dessiner };
})();
