  // ---------- Paie (5.0.0) ----------
  // (plateforme, 17 § 3.2, lot P1b) L'écran du Personnel : rien de ce qui suit ne se voit du reste de la page.
  // (1.390.391, L23 ; docs/leger.md) Il partait avec la première ouverture de tout le monde ; il se charge à la première page de
  // la paie, ou au premier geste qui en a besoin (arrivee.js, sa boîte : ce que l'accueil en montre, et ce qu'il pose chez le
  // socle), et le service des écrans le garde pour le hors-ligne. L'application lui passe ses outils (`o`) ; `data` se relit à
  // chaque dessin, et quand une fusion la remplace.
  window.SkanPaie = function (o) {
  // (1.390.396) Cet écran est plus neuf que la page restée ouverte pendant une mise en ligne : ses gestes appelleraient un moteur qui
  // ne les connaît pas, et rien ne bougerait. La page se recharge une fois, là où l'on allait ; déjà fait, elle le dit.
  if (typeof o.C.compteAEcrire !== 'function' || typeof o.apercuDocument !== 'function') {
    // Une saisie en cours (`onbeforeunload`, posé par le pont) ne se recharge pas dans le dos de la personne : la phrase, et on continue.
    let deja = !!window.onbeforeunload;
    try { deja = deja || sessionStorage.getItem('skanfact.version_paie') === '1'; if (!deja) sessionStorage.setItem('skanfact.version_paie', '1'); } catch (_) { deja = true; }
    if (!deja) { location.reload(); return new Proxy({}, { get: () => () => undefined }); }
    o.toast('Une version neuve de SkanFact est en ligne : recharge la page avant de continuer.', true);
  }
  const {
    $, $$, accountFieldHtml, accountForm, allerParametres, apercuDocument, avertValideHtml, bindBack, bindCombo, bindPager, bindRowMenus, brancherAvantDepart = () => {}, bridge, C,
    chiffreLisible, clearGuard, closedBlock, combo, company, compteSuitLeMode, confirmDialog, dansUnLot, dateDansLaPeriodeValidee,
    dateFieldHtml, deepCopy, demoBlock, depotDuCabinet, direAuComptableApres, ecrireAuComptable, emailComptablePret, enLecture, enTete,
    etatVide, field, forget, formValues, frChiffre, h, ICONE_CHEVRON, importerTableau, info, infoDialog, joursDitCourt,
    justificatifsJoints, lbl, leaveOk, lfIc, licenceBlock, lireChiffre, lireMontant, majAvertValide, manqueDit, modal, montantU,
    navigate, nombreFr, ouvrirJustificatif, pagerBar, paginate, paieConfieeAuCabinet, paieState, panneauJustificatifs, pct,
    periodeValideeLue, peutEcrireAuCabinet, phraseAnnulationValidee, phrasePeriodeValidee, pl, plainError, poserApercu, poserDateField, poserGuideMoi,
    premierJourOuvert, refus, refusLecture, render, reportDirty, retirerJustificatif, routeOf, rowMenuCell, sansCabinetRelie, save,
    setGuard, sPl, toast, toastUndo, tvaChezCabinet = () => false, sansReseau = () => navigator.onLine === false
  } = o;
  let data = o.donnees();
  const relire = () => { data = o.donnees(); };
  const employeeById = id => data.employees.find(e => e.id === id);
  // (1.387.45, issue 16, constat 17) Un salaire ou une avance se paie par virement, chèque ou espèces : « Traite », « Carte » ou
  // « Paiement en ligne » n'ont pas de sens ici. Un mode déjà enregistré reste proposé (on ne l'efface pas en silence).
  const modesSalaire = actuel => C.PAYMENT_METHODS.filter(([v]) => ['virement', 'cheque', 'especes'].includes(v) || v === actuel);
  const payslipById = id => data.payslips.find(p => p.id === id);
  const MONTHS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  // (1.305.0) « d'Amel », « d'octobre 2026 », « de Karim » : ce qu'on écrit au comptable s'élide comme on le dirait.
  const deDit = x => window.SkanCompta.deMois(String(x || ''));
  // (1.390.394) Ce qu'un message prêt pour le cabinet dit d'UN salarié (son nom, son net) : seulement si le mandat a la paie.
  const siMandat = texte => (paieConfieeAuCabinet() ? texte : '');
  // (1.390.56, issue 16, GEST-22) « le bulletin d'Ahmed », pas « de Ahmed » : un prénom qui commence par une voyelle s'élide.
  const deNomP = C.deNom;
  // (1.390.426) PAYÉ À LA JOURNÉE OU À L'HEURE (docs/paie.md). `tauxDit` : le prix d'un jour ou d'une heure ; `salaireDit` : ce que la
  // fiche dit de son salaire, au mois ou au temps ; `auTempsLe` : le salarié tel que ce mois-là le paie, ou rien s'il est au mois ;
  // `prixDuJour` : ce que vaut une de ses journées ce mois-là.
  const uniteT = (u, n) => (u === 'heure' ? 'heure' : 'jour') + (Number(n) >= 2 ? 's' : '');
  const tauxDit = (e, cur) => `${C.money(e.taux, cur || company().currency)} par ${uniteT(e.payeAu)}`;
  const prixDit = (au, taux, brut, cur) => (au ? tauxDit({ payeAu: au, taux }, cur) : C.money(brut, cur || company().currency));
  const salaireDit = (e, cur) => (C.payeAuTemps(e) ? tauxDit(e, cur) : C.money(e.grossSalary, cur || company().currency));
  const payeAuTempsIci = () => data.employees.some(e => C.payeAuTemps(e) && e.active !== false && !(e.endDate && e.endDate < C.today()));
  const auTempsLe = (e, y, m) => { const x = e && C.employeAuMois(e, Number(y), Number(m)); return x && C.payeAuTemps(x) ? x : null; };
  const prixDuJour = (e, y, m) => C.prixDUneJournee(C.payrollSettings(data), C.employeAuMois(e, Number(y), Number(m)));
  // Ce que `n` jours d'absence coûtent : au mois, ils se retirent du brut ; à la journée ou à l'heure, ils ne se paient pas.
  // `comptePaye` : ce qu'un mois fait payer, en jours ou en heures (`u`), et les jours qu'il ne paie pas (`non`).
  // (1.390.457) `heures` : celles qu'il devait faire ce jour-là (un samedi matin en vaut quatre).
  const absenceCoute = (e, y, m, n, heures) => { const x = auTempsLe(e, y, m), mt = C.money(x && x.payeAu === 'heure' && heures != null ? C.brutAuTemps(x.taux, heures) : C.round3(prixDuJour(e, y, m) * n), company().currency); return x ? `pas payé${sPl(n)} : − ${mt}` : `− ${mt} sur son brut`; };
  const comptePaye = (e, y, m, p) => {
    const x = auTempsLe(e, y, m), t = x ? C.tempsPaye(data, x, y, m, p) : null, d = t && t.detail;
    return t ? { n: t.nombre, u: t.unite === 'heure' ? 'h' : 'j', non: C.round3(d.absences + d.maladieNonPayee + d.feriesNonPayes), t } : { n: p.payes, u: 'j', non: p.absences, t: null };
  };
  // Le salaire d'une fiche avant un changement, et de quoi l'y remettre (« Annuler »).
  const salaireAvant = e => ({ grossSalary: e.grossSalary, salaires: deepCopy(e.salaires || []), payeAu: e.payeAu, taux: e.taux });
  const remettreSalaire = (e, a) => { Object.assign(e, a); ['payeAu', 'taux'].forEach(k => { if (a[k] === undefined) delete e[k]; }); };
  // Deux salaires sont les mêmes quand ils se paient pareil, au même prix.
  const signeSalaire = e => (C.payeAuTemps(e) ? `${e.payeAu} ${C.round3(Number(e.taux))}` : `mois ${C.round3(Number(e.grossSalary) || 0)}`);
  // (1.257.0) Le minimum d'une équipe (« le fournil tient la nuit à deux ») : les jours d'un congé où, ce salarié parti,
  // il resterait moins de monde que le minimum réglé. Les autres absents se lisent sur leur pointage (congés saisis,
  // absences, maladies) ; une demande pas encore acceptée ne compte pas. Rien sans minimum réglé.
  const jjmmP = iso => C.fmtDate(iso).slice(0, 5);
  // (1.390.457) Ce qu'on change à partir d'un jour (une équipe, ses heures) ne se date pas dans un mois dont le pointage est validé : ce
  // mois a servi à ses bulletins. Vide : rien à redire.
  const moisFige = ym => (data.pointageVersions || []).some(v => v.ym === ym) && !(data.pointageOuverts || []).includes(ym);
  const dateFigee = iso => { let ym = String(iso || '').slice(0, 7); if (!moisFige(ym)) return ''; const mm = MONTHS_LONG[Number(ym.slice(5, 7)) - 1], [a, m] = ym.split('-').map(Number); let k = a * 12 + m;
    while (moisFige(ym = `${Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}`)) k++;
    return `Le pointage ${/^[aeiouyéè]/i.test(mm) ? "d'" : 'de '}${mm} est validé : au plus tôt, le ${C.fmtDate(`${ym}-01`)}.`; };
  function manqueEquipe(employeeId, du, au) {
    const st = C.payrollSettings(data), e = employeeById(employeeId);
    if (!e || !du || !au || au < du) return null;
    const jours = []; let q = null;
    for (let iso = du; iso <= au && jours.length < 62; iso = C.addDays(iso, 1)) {
      const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
      // (1.390.457) Son équipe et ce qui est prévu CE jour-là : posés semaine par semaine, ses jours ne sont plus ceux de l'équipe.
      const qJ = C.equipeDe(st, e, iso); if (!qJ || !(Number(qJ.minimum) > 0) || (q && q.id !== qJ.id) || !C.prevuDuJour(data, e, iso, st).blocs.length) continue;
      q = qJ;
      const autres = data.employees.filter(x => x.id !== e.id && x.active !== false && (C.equipeDe(st, x, iso) || {}).id === q.id), la = autres.filter(x => { const j = C.pointageDuMois(data, x, y, m).jours.find(k => k.jour === d); return j && j.code === 'P'; });
      if (la.length < Number(q.minimum)) jours.push({ iso, restent: la.map(x => String(x.name || '').split(' ')[0]) });
    }
    return jours.length ? { q, jours } : null;
  }

  // (plateforme) 1.230.0 — CORRIGER SANS RÉÉCRIRE (docs/revue-paie.md, lot R3). Un bulletin payé et remis ne se réécrit
  // plus : l'écart passe sur le premier mois suivant qui n'est pas encore payé, en régularisation. Le moteur commun
  // (compta.js, `regulsDuMois`) la reprend sur le bulletin de ce mois quand il s'établit ; s'il existe déjà, elle s'y ajoute.
  const ymDe = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
  // (1.390.87, revue indépendante CALCP-8) Les mois dont ce salarié a déjà un bulletin PAYÉ, et le premier mois de paie qui n'en
  // a pas : « Changer son salaire » et « Une saisie sur salaire » proposaient octobre, déjà payé, sans le dire.
  const moisPayesDe = e => new Set((data.payslips || []).filter(b => e && b.employeeId === e.id && b.paidDate).map(b => ymDe(b.year, b.month)));
  const premierMoisNonPaye = e => {
    const mp = C.moisDePaie(data), payes = moisPayesDe(e);
    let t = mp.year * 12 + mp.month - 1;
    for (let k = 0; k < 24 && payes.has(ymDe(Math.floor(t / 12), t % 12 + 1)); k++) t++;
    return ymDe(Math.floor(t / 12), t % 12 + 1);
  };
  function moisLibreApres(empId, y, m) {
    let yy = Number(y), mm = Number(m);
    for (let k = 0; k < 36; k++) {
      mm += 1; if (mm > 12) { mm = 1; yy += 1; }
      const b = (data.payslips || []).find(p => p.employeeId === empId && Number(p.year) === yy && Number(p.month) === mm);
      // (plateforme, 03/11/2026 — 16 § 10.1, point 7) Un mois clos n'est pas libre : le serveur refuse d'y refaire un bulletin.
      if ((!b || (!b.paidDate && !b.valideLe)) && !C.isClosedDate(data, C.payslipDate({ year: yy, month: mm }))) return { year: yy, month: mm, bulletin: b || null };
    }
    return null;
  }
  function recalculerBulletin(b, emp) {
    // (plateforme) 1.266.3 — chaque chemin qui enregistre un bulletin donne son mois au calcul (la CSS est datée).
    const input = { year: b.year, month: b.month, gross: b.gross, workedDays: b.workedDays, absentDays: b.absentDays, bonuses: b.bonuses || [], deductions: b.deductions || [], prorata: b.prorata || null, ...(b.temps ? { temps: b.temps } : {}) };
    b.computed = C.computePayslip(emp, input, C.payrollSettings(data));
    // Changé après son bon à payer : il se ré-approuve (1.227.0).
    delete b.bonAPayerLe;
  }
  // Porte une régularisation sur son mois ; rend de quoi la défaire (le toast « Annuler »).
  function porterRegularisation(emp, r) {
    emp.regularisations = [...(Array.isArray(emp.regularisations) ? emp.regularisations : []), r];
    const [yy, mm] = r.pourMois.split('-').map(Number);
    const b = (data.payslips || []).find(p => p.employeeId === emp.id && Number(p.year) === yy && Number(p.month) === mm && !p.paidDate && !p.valideLe);
    const avant = b ? { bonuses: deepCopy(b.bonuses || []), computed: b.computed, bonAPayerLe: b.bonAPayerLe } : null;
    if (b) { b.bonuses = [...(b.bonuses || []), { label: r.label, amount: r.amount, taxable: r.taxable, regulId: r.id }]; recalculerBulletin(b, emp); }
    return () => {
      const e2 = employeeById(emp.id); if (e2) e2.regularisations = (e2.regularisations || []).filter(x => x.id !== r.id);
      const b2 = b && payslipById(b.id);
      if (b2 && avant) { b2.bonuses = avant.bonuses; b2.computed = avant.computed; if (avant.bonAPayerLe) b2.bonAPayerLe = avant.bonAPayerLe; }
    };
  }
  function regularisationFenetre(slip, done, opts) {
    const b = payslipById(slip.id); if (!b) return;
    const emp = employeeById(b.employeeId); if (!emp) return;
    if (enLecture('payslips')) { toast(refusLecture('payslips'), true); return; }
    const cible = moisLibreApres(emp.id, b.year, b.month);
    if (!cible) { toast('Aucun mois libre dans les trois ans qui suivent : régularise sur un bulletin pas encore payé.', true); return; }
    const cur = company().currency, nomCible = `${MONTHS_LONG[cible.month - 1]} ${cible.year}`, nomDe = `${MONTHS_LONG[b.month - 1]} ${b.year}`;
    modal(`<h2>Régulariser le bulletin ${/^[aeiouyéè]/i.test(nomDe) ? 'd\'' : 'de '}${h(nomDe)}</h2>
      <p class="small muted">Ce bulletin est payé${b.remisLe ? ' et remis' : ''} : il ne change plus. Ce qui manquait (ou ce qui a été payé en trop) passe sur le bulletin ${C.deDevant(nomCible)}<b>${h(nomCible)}</b>, avec son motif${cible.bulletin ? ', qui se recalcule' : ', quand il s’établira'}.</p>
      <form id="rg" class="grid-2">
        <label class="field">${lbl('Sens', 'pay.regulSens')}<select name="sens"><option value="plus">Il lui manquait (à ajouter)</option><option value="moins">Il a reçu en trop (à retirer)</option></select></label>
        ${/* (1.387.43, issue 16, constat 23) L'étoile va sur ce qui peut manquer : le montant (le sens a toujours une valeur). */''}
        ${field(lbl(`Montant (${h(C.normCurrency(cur))})`, 'pay.regulMontant'), 'amount', '', 'text', 'inputmode="decimal" data-montant autocomplete="off" class="num" required').replace('class="field"', 'class="field obligatoire"')}
        ${field(lbl('Libellé sur le bulletin', 'pay.regulLabel'), 'label', `Régularisation ${nomDe}`, 'text', 'class="span-2"')}
        <label class="field span-2">${lbl('Motif', 'pay.regulMotif')}<input type="text" name="motif" placeholder="ex. heures supplémentaires oubliées"></label>
        <label class="check span-2"><input type="checkbox" name="taxable" checked> soumise à la CNSS et à l'impôt ${info('pay.regulImposable')}</label>
      </form>
      ${(() => {
        // (1.256.0) Des heures oubliées après la validation (la maquette, « Des heures oubliées après validation ») : le
        // montant se calcule au taux du mois payé (le brut du mois ÷ les heures d'un mois complet × les heures × la majoration).
        const st = C.payrollSettings(data), maj = C.majorationsHs(st), hm = C.heuresDuMoisDe(st, emp);
        if (!maj.length || !hm) return `<p class="small muted" id="rg-hs-non">Des heures sup oubliées ? Règle d'abord leurs majorations dans « Les horaires » : le montant se calculera ici.</p>`;
        return `<div class="rg-hs" id="rg-hs"><span class="small"><b>Des heures oubliées ?</b> Calcule le montant :</span><input type="text" inputmode="decimal" data-montant id="rg-hs-h" class="num" placeholder="4" aria-label="Le nombre d'heures"><span class="small">h à</span><select id="rg-hs-m" aria-label="La majoration">${maj.map(x => `<option value="${x}">+ ${pct(x)} %</option>`).join('')}</select><span class="small muted" id="rg-hs-r"></span></div>`;
      })()}
      ${/* (1.390.200, issue 16 GEST-23) Le refus garde sa place : apparu au-dessus des boutons, il poussait « Porter sur
            octobre » de 26 px sous le curseur. */''}
      <div class="small refus-stable"><p class="small warn-text" id="rg-refus" role="status" aria-live="polite" hidden></p></div>
      <div class="modal-actions">${opts && opts.rectificatif && peutEcrireAuCabinet() ? '<button type="button" class="btn" id="rg-rect" style="margin-inline-end:auto" title="Ton cabinet refait le bulletin du mois, au lieu d\'une ligne sur le mois suivant">Demander un rectificatif…</button>' : ''}<button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="rg-ok">Porter sur ${h(nomCible)}</button></div>`, (root, fermer) => {
      if ($('#rg-hs', root)) {
        const calc = () => {
          const hh = lireMontant($('#rg-hs-h', root).value), mj = Number($('#rg-hs-m', root).value) || 0, st = C.payrollSettings(data), hm = C.heuresDuMoisDe(st, emp) || 208;
          const brut = C.brutDuMois(emp, Number(b.year), Number(b.month)) || Number(emp.grossSalary) || 0, at = auTempsLe(emp, b.year, b.month);
          const mt = !(hh > 0) ? 0 : at ? C.prixDesHeures(st, at, hh, 100 + mj) : C.round3(brut / hm * hh * (100 + mj) / 100);
          $('#rg-hs-r', root).textContent = mt ? `${at ? `${C.money(at.taux, cur)}${at.payeAu === 'jour' ? ` ÷ ${pct(C.heuresDUnJour(st, at))} h` : ''}` : `${C.money(brut, cur)} ÷ ${pct(hm)} h`} × ${pct(hh)} h × ${pct((100 + mj) / 100)} = ${C.money(mt, cur)}` : '';
          if (mt) { $('#rg [name=amount]', root).value = C.money(mt, null, 3); $('#rg [name=sens]', root).value = 'plus'; $('#rg [name=label]', root).value = `${pct(hh)} h sup à + ${pct(mj)} % (${nomDe})`; if (!$('#rg [name=motif]', root).value) $('#rg [name=motif]', root).value = 'heures supplémentaires oubliées'; }
        };
        $('#rg-hs-h', root).oninput = calc; $('#rg-hs-m', root).onchange = calc;
      }
      if ($('#rg-rect', root)) $('#rg-rect', root).onclick = () => { fermer(); opts.rectificatif(b); };
      // (1.387.43, issue 16, constat 23) Le refus du montant manquant restait affiché une fois le montant tapé.
      $('#rg [name=amount]', root).addEventListener('input', () => { if (lireMontant($('#rg [name=amount]', root).value) > 0) $('#rg-refus', root).hidden = true; });
      $('#rg-ok', root).onclick = () => {
        const v = formValues($('#rg', root)), m = C.round3(Number(v.amount) || 0);
        const refus = $('#rg-refus', root);
        if (!(m > 0)) { refus.hidden = false; refus.textContent = 'Le montant de la régularisation manque : ce qui manquait, ou ce qui a été payé en trop.'; $('[name=amount]', root).focus(); return; }
        if (closedBlock(C.payslipDate({ year: cible.year, month: cible.month }), 'Cette régularisation')) return;
        const r = { id: C.uid(), pourMois: ymDe(cible.year, cible.month), label: String(v.label || '').trim() || `Régularisation ${nomDe}`, amount: v.sens === 'moins' ? -m : m,
          taxable: !!v.taxable, motif: String(v.motif || '').trim(), deBulletin: b.id, le: C.today() };
        const defaire = porterRegularisation(emp, r);
        save(true); fermer(); if (done) done();
        toastUndo(`${v.sens === 'moins' ? 'Retenue de ' : ''}${C.money(m, cur)} ${v.sens === 'moins' ? 'portée' : 'portés'} sur le bulletin ${deNomP(nomCible)}`, () => { defaire(); save(true); if (done) done(); });
      };
    });
  }
  // Une augmentation qui compte depuis un mois PASSÉ : les bulletins de ces mois-là pas encore payés se refont au nouveau
  // salaire ; ceux déjà payés ne changent pas, la différence se propose en RAPPEL sur le premier mois libre.
  // (1.256.0) Le calcul du rappel, à part : il sert à l'augmentation d'un salarié ET à l'augmentation en lot. Les bulletins
  // pas encore payés se refont au nouveau salaire (c'est son effet de bord) ; ceux déjà payés donnent l'écart à rappeler.
  function calculRappel(e, desM) {
    const st = C.payrollSettings(data);
    const concernes = (data.payslips || []).filter(p => p.employeeId === e.id && ymDe(p.year, p.month) >= desM);
    if (!concernes.length) return { refaits: 0, payes: [], total: 0, cible: null, aDire: [], lesMois: '' };
    const brutDe = p => { const f = C.brutDuMois(e, Number(p.year), Number(p.month)); return p.prorata ? C.round3(f * Number(p.prorata.jours) / Number(p.prorata.sur)) : f; };
    // (plateforme, 03/11/2026 — 16 § 10.1, point 7) Un bulletin d'un mois clos ne se refait pas (le serveur le refuse) : il
    // se tient comme un bulletin payé, et son écart part en rappel sur le premier mois ouvert.
    // (1.274.0, audit G05) Validé par le cabinet, il ne se refait pas non plus.
    const tenu = p => p.paidDate || p.valideLe || C.isClosedDate(data, C.payslipDate(p));
    let refaits = 0;
    // (1.390.426) Payé au temps : le nombre du bulletin au nouveau taux. Passé ce mois-là d'une façon d'être payé à l'autre, le
    // bulletin se refait en entier (les lignes tapées à la main restent) ; s'il faut dire ses jours et que le mois n'est pas
    // pointé, il ne se refait pas tout seul : `aDire` le nomme.
    const aDire = [];
    const auTempsRefait = p => {
      const em = auTempsLe(e, p.year, p.month);
      if (!em && !p.temps) return false;
      if (em && p.temps && p.temps.unite === em.payeAu) {
        if (C.round3(Number(p.temps.taux)) === C.round3(Number(em.taux))) return true;
        const avant = C.salaireDuBulletin(e, p);
        p.temps = { ...p.temps, taux: C.round3(Number(em.taux)) }; p.gross = C.brutAuTemps(em.taux, p.temps.nombre);
        p.bonuses = C.lignesAuSalaire(p.bonuses, avant, C.salaireDuBulletin(e, p), st);
      } else {
        const i = C.payslipInputFor(data, e, Number(p.year), Number(p.month));
        if (i.temps && i.temps.aConfirmer) { aDire.push(p); return true; }
        const tapees = (l, neuves) => (l || []).filter(b => b && !['hs', 'retard', 'nuit', 'anciennete', 'parJour', 'regulId', 'advanceId', 'saisieId'].some(k => b[k]) && !neuves.some(n => n.label === b.label));
        Object.assign(p, { gross: i.gross, workedDays: i.workedDays, absentDays: i.absentDays, prorata: i.prorata || null, bonuses: i.bonuses.concat(tapees(p.bonuses, i.bonuses)), deductions: i.deductions.concat(tapees(p.deductions, i.deductions)) });
        if (i.temps) p.temps = i.temps; else delete p.temps;
      }
      recalculerBulletin(p, e); refaits++;
      return true;
    };
    concernes.filter(p => !tenu(p)).forEach(p => {
      if (auTempsRefait(p)) return;
      const g = brutDe(p); if (C.round3(g - Number(p.gross)) === 0) return;
      const avant = C.salaireDuBulletin(e, p);
      p.gross = g; if (p.prorata) p.prorata = { ...p.prorata, brutFiche: C.brutDuMois(e, Number(p.year), Number(p.month)), brut: g };
      // (1.390.441) Ses heures sup, sa nuit, ses retards et son ancienneté suivent le salaire : ils restaient au prix d'avant.
      p.bonuses = C.lignesAuSalaire(p.bonuses, avant, C.salaireDuBulletin(e, p), st);
      recalculerBulletin(p, e); refaits++;
    });
    // (1.274.0, audit du 04/11/2026, G08) L'écart d'un mois payé se calcule au moteur (`ecartDeRappel`) : prorata refait au
    // nouveau salaire, moins ce qu'un rappel d'avant a déjà porté pour ce mois.
    const payes = concernes.filter(tenu).map(p => {
      return { p, ecart: C.ecartDeRappel(e, p, st) };
    }).filter(x => x.ecart !== 0).sort((a, b) => (a.p.year - b.p.year) || (a.p.month - b.p.month));
    const total = C.round3(payes.reduce((a, x) => a + x.ecart, 0));
    const der = payes.length ? payes[payes.length - 1].p : null, cible = der ? moisLibreApres(e.id, der.year, der.month) : null;
    return { refaits, payes, total, cible, aDire, lesMois: payes.map(x => MONTHS_LONG[x.p.month - 1]).join(', ') };
  }
  // (1.258.0) « Une augmentation qui compte depuis le 01/05 » (la maquette, O05) : avant de porter un rappel, la fenêtre
  // montre, salarié par salarié, l'écart par mois, le nombre de mois déjà payés, le rappel brut (un mois au prorata le dit),
  // et le mois qui le reçoit. Rend vrai si le rappel est accepté. La façon d'imposer un rappel sur plusieurs mois :
  // À VÉRIFIER avec le comptable.
  function rappelFenetre(liste, desM) {
    return new Promise(resolve => {
      const cur = company().currency, L = liste.filter(x => x.r && x.r.payes.length && x.r.total && x.r.cible);
      if (!L.length) { resolve(false); return; }
      const moisDes = `${MONTHS_LONG[Number(desM.slice(5, 7)) - 1]} ${desM.slice(0, 4)}`, dateDes = C.fmtDate(`${desM}-01`);
      const cibles = [...new Set(L.map(x => ymDe(x.r.cible.year, x.r.cible.month)))];
      const nomMois = ym => MONTHS_LONG[Number(ym.slice(5, 7)) - 1];
      const parMois = x => {
        const s = (x.e.salaires || []).find(v => v.des === desM); if (!s || !(Number(s.avant) > 0)) return null;
        return s.payeAu && s.payeAu === s.payeAuAvant ? `${C.money(C.round3(Number(s.taux) - Number(s.tauxAvant)), cur)} par ${uniteT(s.payeAu)}` : C.money(C.round3(Number(s.brut) - Number(s.avant)), cur);
      };
      const note = x => x.r.payes.filter(y => y.p.prorata).map(y => `${MONTHS_LONG[y.p.month - 1]} au prorata : ${y.p.prorata.jours} jours sur ${y.p.prorata.sur}`).join(' · ');
      const total = C.round3(L.reduce((a, x) => a + x.r.total, 0)), une = cibles.length === 1 ? nomMois(cibles[0]) : '';
      let fini = false;
      const finir = v => { if (fini) return; fini = true; resolve(v); };
      modal(`<h2>Une augmentation qui compte depuis le ${h(dateDes)}</h2>
        <p class="sous-f rp-intro">Les bulletins déjà payés${L.some(x => x.r.payes.some(y => !y.p.paidDate)) ? ' ou d\'une période clôturée' : ''} depuis ${h(moisDes)} ne changent pas : la différence se met sur le bulletin du premier mois ouvert pas encore payé, en une ligne « Rappel de salaire ». Les mois pas encore payés, eux, se refont au nouveau salaire.</p>
        <table class="mini lu rp-t" id="rp-t"><thead><tr><th>Salarié</th><th class="r">+ par mois</th><th class="r">Mois</th><th class="r">Rappel brut</th></tr></thead><tbody>
          ${L.map(x => { const pm = parMois(x), n = note(x); return `<tr data-rp="${h(x.e.id)}"><td><b>${h(x.e.name)}</b>${n ? `<small>${h(n)}</small>` : ''}${cibles.length > 1 ? `<small>sur ${h(nomMois(ymDe(x.r.cible.year, x.r.cible.month)))}</small>` : ''}</td><td class="r">${pm != null ? h(pm) : '—'}</td><td class="r">${x.r.payes.length}</td><td class="r"><b>${h(C.money(x.r.total, cur))}</b></td></tr>`; }).join('')}
        </tbody><tfoot><tr><td colspan="3"><b>${une ? `Rappel ${/^[aeiouyéè]/i.test(une) ? 'd\'' : 'de '}${h(une)}, brut` : 'Les rappels, brut'}</b></td><td class="r"><b>${h(C.money(total, cur))}</b></td></tr></tfoot></table>
        <p class="regle">${lfIc('aide', 14)} Le rappel est un salaire : il porte la CNSS et l'impôt du mois qui le reçoit. La façon d'imposer un rappel sur plusieurs mois : À VÉRIFIER\u2060 avec ton comptable.</p>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="rp-ok">${lfIc('coche', 15, 2.4)} ${une ? `Mettre le rappel sur ${h(une)}` : `Porter les ${L.length} rappels`}</button></div>`, (root, fermer) => {
        $('#rp-ok', root).onclick = () => { finir(true); fermer(); };
      }, () => finir(false));
    });
  }
  // Porter le rappel calculé sur le bulletin libre qui suit (une régularisation imposable). Rend la fonction qui le défait.
  function porterRappel(e, desM, r) {
    // (1.274.0, G08) Le rappel garde, mois par mois, ce qu'il rappelle : une augmentation suivante ne le rappelle pas encore.
    return porterRegularisation(e, { id: C.uid(), pourMois: ymDe(r.cible.year, r.cible.month), label: `Rappel de salaire (${r.lesMois})`, amount: r.total, taxable: true,
      motif: `Augmentation à partir ${deNomP(MONTHS_LONG[Number(desM.slice(5, 7)) - 1])} ${desM.slice(0, 4)}`, rappel: true, le: C.today(),
      rappelDe: r.payes.map(x => ({ mois: ymDe(x.p.year, x.p.month), brut: x.ecart })) });
  }
  async function rappelApresAugmentation(e, desM, done) {
    const cur = company().currency;
    const { refaits, payes, total, cible, lesMois, aDire } = calculRappel(e, desM);
    if (refaits) save(true);
    const reste = aDire.length ? `Son bulletin ${deNomP(aDire.map(p => MONTHS_LONG[p.month - 1]).join(', '))} n'est pas refait : ce mois n'est pas pointé. Ouvre-le, ou pointe le mois.` : '';
    if (!payes.length || !total) { if (refaits || reste) toast(`${refaits ? `${pl(refaits, 'bulletin')} pas encore ${refaits > 1 ? 'payés refaits' : 'payé refait'} au nouveau salaire.` : ''}${refaits && reste ? ' ' : ''}${reste}`); return; }
    if (!cible) return;
    const nomCible = `${MONTHS_LONG[cible.month - 1]} ${cible.year}`;
    const ok = await rappelFenetre([{ e, r: { payes, total, cible, lesMois } }], desM);
    if (!ok) return;
    const defaire = porterRappel(e, desM, { total, cible, lesMois });
    save(true); if (done) done();
    toastUndo(`Rappel de ${C.money(total, cur)} porté sur le bulletin ${deNomP(nomCible)}`, () => { defaire(); save(true); if (done) done(); });
  }
  // (1.256.0) LES PRIMES ET RETENUES DU MOIS (la maquette, « Ouvrir : Les primes et retenues du mois » ; les concurrents,
  // point 6) : ce qui change un bulletin ce mois-ci, au-delà de la fiche et du pointage. Une RUBRIQUE se règle une fois (son
  // nom, prime ou retenue, imposable ou non) ; chaque mois, une case par salarié et par rubrique. Les montants vivent sur
  // la fiche (`employee.variables`, compta.js `variablesDuMois`) : le bulletin du mois les reprend, et un bulletin déjà
  // établi, pas payé ni validé, les reçoit tout de suite. Un bulletin payé ne change plus : sa case se lit, sans s'écrire.
  // Les quatre rubriques proposées sont celles de la maquette ; qu'elles portent la CNSS et l'impôt : À VÉRIFIER.
  const RUBRIQUES_PROPOSEES = [{ id: 'exceptionnelle', label: 'Prime exceptionnelle', sorte: 'prime', taxable: true }, { id: 'panier', label: 'Indemnité de panier', sorte: 'prime', taxable: true },
    { id: 'commission', label: 'Commission sur les ventes', sorte: 'prime', taxable: true }, { id: 'retenue', label: 'Retenue diverse', sorte: 'retenue', taxable: true }];
  const rubriquesPaie = () => { const r = (data.payrollSettings || {}).rubriques; return Array.isArray(r) && r.length ? r : RUBRIQUES_PROPOSEES; };
  function variablesCarte(y, m) {
    const cur = company().currency, ym = ymDe(y, m), mois = MONTHS_LONG[m - 1];
    const L = C.activeEmployees(data).flatMap(e => (e.variables || []).filter(v => v.mois === ym && Number(v.amount) > 0).map(v => ({ e, v })));
    const pr = C.round3(L.filter(x => x.v.sorte !== 'retenue').reduce((a, x) => a + Number(x.v.amount), 0)), re = C.round3(L.filter(x => x.v.sorte === 'retenue').reduce((a, x) => a + Number(x.v.amount), 0));
    return `<section class="pa-carte" id="pv-carte"><div class="pa-carte-t"><b>Les primes et retenues ${/^[aeiouyéè]/i.test(mois) ? 'd\'' : 'de '}${h(mois)}</b><span class="mu">${L.length ? `${pl(L.length, 'montant')} · ${pr ? `${C.money(pr, cur)} de primes` : ''}${pr && re ? ' · ' : ''}${re ? `${C.money(re, cur)} retenus` : ''}` : 'rien de plus ce mois : les primes de chaque mois viennent de la fiche, les heures et les absences du pointage'}</span>
      <button type="button" class="btn btn-sm" id="pv-carte-ouvrir">${lfIc('ecriture', 14)} ${L.length ? 'Modifier…' : 'Ajouter…'}</button></div>
      ${L.length ? `<ul class="pv-l">${L.slice(0, 6).map(({ e, v }) => `<li><span class="pa-av" style="--c:${h(C.couleurDe(e.name || ''))}" aria-hidden="true">${h(C.initialesDe(e.name || ''))}</span><span><b>${h(e.name)}</b><small>${h(v.label)}</small></span><span class="num ${v.sorte === 'retenue' ? 'neg' : ''}">${v.sorte === 'retenue' ? '− ' : '+ '}${C.money(v.amount, cur)}</span></li>`).join('')}${L.length > 6 ? `<li class="muted small">et ${pl(L.length - 6, 'autre')}…</li>` : ''}</ul>` : ''}</section>`;
  }
  // (1.258.0, la maquette O28) « Le mois » avant ses bulletins : le pointage du mois en lecture (ce que chaque bulletin
  // reprendra : jours payés, heures sup, absences, retards) et ce qui reste à régler avant, chacun ouvrant le pointage.
  function moisPointageHtml(y, m) {
    const premier = `${y}-${String(m).padStart(2, '0')}-01`, dernier = C.addDays(premier, C.daysInMonth(y, m) - 1), mois = MONTHS_LONG[m - 1];
    const emps = data.employees.filter(e => (!e.hireDate || e.hireDate <= dernier) && (!e.endDate || e.endDate >= premier)).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
    if (!emps.length) return '';
    const an = C.anomaliesPointage(data, y, m, C.today());
    const resume = (e, p) => { const hs = C.round3(Object.values(p.hs || {}).reduce((a, v) => a + Number(v), 0)), cp = comptePaye(e, y, m, p); return [`${pct(cp.n)} ${cp.u}`, hs ? `${pct(hs)} h sup` : '', p.absences ? `${pct(p.absences)} A` : '', p.retards ? `${pct(p.retards)} min de retard` : ''].filter(Boolean).join(' · '); };
    const enCours = C.today() <= dernier;
    // (1.390.480, constat 44) Validé, il ne se lit plus « en cours » : les bulletins le reprennent tel quel.
    const ym = `${y}-${String(m).padStart(2, '0')}`, V = (data.pointageOuverts || []).includes(ym) ? null : (data.pointageVersions || []).filter(v => v.ym === ym).slice(-1)[0];
    const valideLe = V && V.le ? new Date(V.le).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }) : '';
    return `<section class="pa-carte" id="mp-pointage"><div class="pa-carte-t"><b>Le pointage ${/^[aeiouyéè]/i.test(mois) ? 'd\'' : 'de '}${h(mois)}</b><span class="mu">${valideLe ? `validé le ${h(C.fmtDate(valideLe))} : ce que les bulletins reprennent` : `${C.today() < premier ? `à partir du ${h(C.fmtDate(premier))} : ` : enCours ? `en cours, jusqu'au ${h(C.fmtDate(dernier))} : ` : ''}ce que les bulletins reprendront`}</span>
      <button type="button" class="btn btn-sm" data-mp-pointage>${lfIc('equipe', 14)} Ouvrir le pointage</button></div>
      ${an.length ? `<div class="bandeau ambre pa-bandeau pa-ambre mp-an" role="status">${lfIc('alerte', 18)}<span class="txt"><b>${an.length > 1 ? `${an.length} choses à régler` : 'Une chose à régler'} avant les bulletins</b><span>${h(an.slice(0, 2).map(a => { const e = emps.find(x => x.id === a.employeeId) || {}; return `${String(e.name || '').split(' ')[0]} : ${a.sorte === 'sortie' ? `une entrée sans sortie le ${a.jour}` : a.sorte === 'entree' ? `une sortie sans entrée le ${a.jour}` : `${pl((a.jours || []).length, 'jour')} sans badge ni justificatif`}`; }).join(' ; '))}${an.length > 2 ? '…' : ''}</span></span><button type="button" class="btn btn-sm" data-mp-pointage>Les régler…</button></div>` : ''}
      <table class="mini lu mp-t" id="mp-t"><tbody>${emps.map(e => { const p = C.pointageDuMois(data, e, y, m); return `<tr><td><span class="cl-i">${pmAvDe(e.name)}<b>${h(e.name)}</b></span></td><td class="r">${h(resume(e, p))}</td></tr>`; }).join('')}</tbody></table></section>`;
  }
  // Le bulletin établi d'un mois reçoit les variables de ce mois (celles d'avant s'en vont) ; payé ou validé, il ne bouge pas.
  function appliquerVariables(e, y, m) {
    const b = (data.payslips || []).find(p => p.employeeId === e.id && Number(p.year) === Number(y) && Number(p.month) === Number(m));
    if (!b || b.paidDate || b.valideLe || C.isClosedDate(data, C.payslipDate(b))) return false;
    const v = C.variablesDuMois(e, y, m);
    b.bonuses = [...(b.bonuses || []).filter(x => !x.variableId), ...v.bonuses];
    b.deductions = [...(b.deductions || []).filter(x => !x.variableId), ...v.deductions];
    recalculerBulletin(b, e); return true;
  }
  function variablesFenetre(y, m, done) {
    if (enLecture('employees')) { toast(refusLecture('employees'), true); return; }
    const cur = company().currency, ym = ymDe(y, m), mois = `${MONTHS_LONG[m - 1]} ${y}`;
    const emps = C.activeEmployees(data).filter(e => !(e.endDate && e.endDate < `${ym}-01`) && !(e.hireDate && e.hireDate > `${ym}-31`)).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
    if (!emps.length) { toast(`Aucun salarié en poste en ${mois}.`, true); return; }
    const rub = deepCopy(rubriquesPaie());
    // La grille : valeur[e.id][rubrique.id] (un nombre, ou '' pour vide).
    const val = {};
    emps.forEach(e => { val[e.id] = {}; (e.variables || []).filter(v => v.mois === ym).forEach(v => { val[e.id][v.rubrique || v.id] = Number(v.amount) || ''; }); });
    // (16 § 10.1, point 7) Un bulletin d'un mois clos ne change plus non plus, comme un bulletin payé : sa case se lit.
    const fige = e => { const b = (data.payslips || []).find(p => p.employeeId === e.id && Number(p.year) === y && Number(p.month) === m); return b && (b.paidDate || b.valideLe || C.isClosedDate(data, C.payslipDate(b))) ? (b.paidDate ? 'payé' : b.valideLe ? 'validé' : 'd\'une période clôturée') : ''; };
    modal(`<div class="pv-fen"><h2>Les primes et retenues ${/^[aeiouyéè]/i.test(mois) ? 'd\'' : 'de '}${h(mois)}</h2>
      <p class="small muted">Ce qui change un bulletin ce mois-ci, au-delà de la fiche et du pointage. Chaque rubrique est réglée une fois : elle sait si elle s'ajoute au salaire (et porte la CNSS et l'impôt) ou se retient du net. Une case vide : rien.</p>
      <div class="scroll-x"><table class="list compact pv-t" id="pv-t"></table></div>
      <div class="pv-actions"><button type="button" class="btn btn-sm" id="pv-rub">${lfIc('plus', 14)} Une autre rubrique…</button><button type="button" class="btn btn-sm" id="pv-coller">${lfIc('importer', 14)} Coller depuis un tableur…</button></div>
      <div id="pv-rub-f" class="pv-sous" hidden><input type="text" id="pv-rub-l" placeholder="Prime de rendement" aria-label="Le nom de la rubrique" maxlength="60"><select id="pv-rub-s" aria-label="Prime ou retenue"><option value="prime">s'ajoute au salaire</option><option value="retenue">se retient du net</option></select><label class="check small"><input type="checkbox" id="pv-rub-t" checked> porte la CNSS et l'impôt</label><button type="button" class="btn btn-sm btn-primary" id="pv-rub-ok">Ajouter la colonne</button></div>
      <div id="pv-coller-f" class="pv-sous" hidden><p class="small">Dans ton tableur, une ligne par salarié : son nom (ou son CIN) dans la première colonne, puis une colonne par rubrique, <b>avec la ligne des titres</b>. Copie, puis colle ici.</p><textarea id="pv-coller-t" rows="5" spellcheck="false" placeholder="Salarié&#9;Prime exceptionnelle&#9;Retenue diverse&#10;Mourad Trabelsi&#9;150,000&#9;&#10;Nadia Ben Salah&#9;&#9;20,000"></textarea><p class="small" id="pv-coller-r" role="status" aria-live="polite"></p><button type="button" class="btn btn-sm btn-primary" id="pv-coller-ok" disabled>Mettre dans la grille</button></div>
      <p class="small muted mt"><em>À VÉRIFIER\u2060 avec ton comptable : ce que chaque rubrique porte (CNSS, impôt), et ce qui peut se retenir sur un salaire.</em></p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="pv-ok">Enregistrer</button></div></div>`, (root, fermer) => {
      const dessiner = () => {
        $('#pv-t', root).innerHTML = `<thead><tr><th>Salarié</th>${rub.map(r => `<th class="r pv-th"><b>${h(r.label)}</b><small>${r.sorte === 'retenue' ? 'se retient du net' : r.taxable !== false ? 'porte la CNSS et l\'impôt' : 'sans CNSS ni impôt'}</small></th>`).join('')}</tr></thead>
          <tbody>${emps.map(e => { const f = fige(e); return `<tr data-pv="${h(e.id)}"><td class="nw"><b>${h(e.name)}</b>${f ? `<small class="muted"> bulletin ${f} : il ne change plus</small>` : ''}</td>${rub.map(r => `<td class="r"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num pv-c" data-pv-r="${h(r.id)}" value="${val[e.id][r.id] ? h(C.money(val[e.id][r.id], null, 3)) : ''}" placeholder="—" ${f ? 'disabled' : ''} aria-label="${h(e.name)} : ${h(r.label)}"></td>`).join('')}</tr>`; }).join('')}</tbody>
          <tfoot><tr class="total-row"><td><b>Total</b></td>${rub.map(r => `<td class="r nw" data-pv-tot="${h(r.id)}"></td>`).join('')}</tr></tfoot>`;
        totaux();
      };
      const totaux = () => rub.forEach(r => { const t = C.round3(emps.reduce((a, e) => a + (Number(val[e.id][r.id]) || 0), 0)); const c = $(`[data-pv-tot="${CSS.escape(r.id)}"]`, root); if (c) c.textContent = t ? C.money(t, cur) : '—'; });
      $('#pv-t', root).addEventListener('input', ev => { const c = ev.target.closest('[data-pv-r]'); if (!c) return; val[c.closest('tr').dataset.pv][c.dataset.pvR] = c.value.trim() === '' ? '' : lireMontant(c.value); totaux(); });
      // Entrée passe à la case du dessous, comme un tableur.
      $('#pv-t', root).addEventListener('keydown', ev => { if (ev.key !== 'Enter' || !ev.target.matches('.pv-c')) return; ev.preventDefault(); const td = ev.target.closest('td'), tr = td.closest('tr'), i = [...tr.children].indexOf(td); const nx = tr.nextElementSibling && tr.nextElementSibling.children[i]; const inp = nx && nx.querySelector('input:not([disabled])'); if (inp) { inp.focus(); inp.select(); } });
      dessiner();
      $('#pv-rub', root).onclick = () => { const f = $('#pv-rub-f', root); f.hidden = !f.hidden; $('#pv-coller-f', root).hidden = true; if (!f.hidden) $('#pv-rub-l', root).focus(); };
      $('#pv-rub-ok', root).onclick = () => {
        const l = $('#pv-rub-l', root).value.trim(); if (!l) { $('#pv-rub-l', root).focus(); return; }
        if (rub.some(r => r.label.toLowerCase() === l.toLowerCase())) { toast(`La rubrique « ${l} » existe déjà.`, true); return; }
        rub.push({ id: C.uid(), label: l, sorte: $('#pv-rub-s', root).value, taxable: $('#pv-rub-t', root).checked, cree: C.today() });
        $('#pv-rub-f', root).hidden = true; $('#pv-rub-l', root).value = ''; dessiner();
      };
      $('#pv-coller', root).onclick = () => { const f = $('#pv-coller-f', root); f.hidden = !f.hidden; $('#pv-rub-f', root).hidden = true; if (!f.hidden) $('#pv-coller-t', root).focus(); };
      let lu = null;
      const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
      $('#pv-coller-t', root).oninput = () => {
        const lignes = $('#pv-coller-t', root).value.split(/\r?\n/).filter(l => l.trim()).map(l => l.split('\t'));
        const r0 = $('#pv-coller-r', root); lu = null;
        if (lignes.length < 2) { r0.textContent = lignes.length ? 'Il faut la ligne des titres, puis une ligne par salarié.' : ''; $('#pv-coller-ok', root).disabled = true; return; }
        const cols = lignes[0].slice(1).map(t => rub.find(r => norm(r.label) === norm(t)) || null);
        const inconnues = lignes[0].slice(1).filter((t, i) => t.trim() && !cols[i]);
        const pris = [], absents = [], illisibles = [];
        lignes.slice(1).forEach(c => {
          const qui = norm(c[0]); const e = emps.find(x => norm(x.name) === qui || (x.cin && norm(x.cin) === qui));
          if (!e) { absents.push(c[0]); return; }
          cols.forEach((r, i) => { if (!r) return; const t = String(c[i + 1] || '').trim(); if (!t) return; const n = lireMontant(t); if (!(n > 0) || C.round3(n) !== n) illisibles.push(`${e.name} : « ${t} »`); else pris.push({ e, r, n }); });
        });
        lu = pris;
        r0.innerHTML = `${pris.length ? `<b>${pl(pris.length, 'montant lu', 'montants lus')}</b>` : 'Aucun montant lu'}${inconnues.length ? ` · <span class="warn-text">colonne${inconnues.length > 1 ? 's' : ''} sans rubrique : ${h(inconnues.join(', '))} (crée-la d'abord, ou renomme le titre)</span>` : ''}${absents.length ? ` · <span class="warn-text">pas en poste en ${h(MONTHS_LONG[m - 1])} : ${h(absents.join(', '))}</span>` : ''}${illisibles.length ? ` · <span class="warn-text">illisible : ${h(illisibles.join(' ; '))}</span>` : ''}`;
        $('#pv-coller-ok', root).disabled = !pris.length;
      };
      $('#pv-coller-ok', root).onclick = () => { if (!lu) return; lu.filter(x => !fige(x.e)).forEach(x => { val[x.e.id][x.r.id] = x.n; }); $('#pv-coller-f', root).hidden = true; dessiner(); toast(`${pl(lu.length, 'montant')} dans la grille : relis, puis « Enregistrer ».`); };
      $('#pv-ok', root).onclick = () => {
        const avant = emps.map(e => ({ id: e.id, variables: deepCopy(e.variables || []) })), rubAvant = deepCopy((data.payrollSettings || {}).rubriques);
        const avantBul = deepCopy((data.payslips || []).filter(p => Number(p.year) === y && Number(p.month) === m));
        data.payrollSettings = { ...(data.payrollSettings || {}), rubriques: rub };
        let refaits = 0;
        emps.forEach(e => {
          if (fige(e)) return;
          const garde = (e.variables || []).filter(v => v.mois !== ym);
          rub.forEach(r => { const n = Number(val[e.id][r.id]) || 0; if (n > 0) garde.push({ id: `${ym}-${r.id}`, rubrique: r.id, mois: ym, sorte: r.sorte, label: r.label, amount: C.round3(n), taxable: r.taxable !== false, le: C.today() }); });
          e.variables = garde;
          if (appliquerVariables(e, y, m)) refaits++;
        });
        save(true); fermer(); if (done) done();
        toastUndo(`Les primes et retenues ${/^[aeiouyéè]/i.test(mois) ? 'd\'' : 'de '}${mois} enregistrées${refaits ? ` · ${pl(refaits, 'bulletin')} refait${refaits > 1 ? 's' : ''}` : ''}`, () => {
          avant.forEach(a => { const e = employeeById(a.id); if (e) e.variables = a.variables; });
          data.payrollSettings = { ...(data.payrollSettings || {}), rubriques: rubAvant }; if (!rubAvant) delete data.payrollSettings.rubriques;
          avantBul.forEach(b => { const i = data.payslips.findIndex(p => p.id === b.id); if (i >= 0) data.payslips[i] = b; });
          save(true); if (done) done();
        });
      };
    }, null, { classe: 'pv-large' });
  }
  // (1.256.0) L'AUGMENTATION EN LOT (docs/etudes/paie-concurrents.md, point 2) : l'augmentation annuelle, une négociation, la
  // convention — pour tous ceux qu'on coche, + x % ou + x DT, dès un mois. Chaque fiche garde l'ancien salaire dans son
  // historique (comme « Changer son salaire »), les bulletins pas encore payés se refont, et ceux déjà payés donnent un
  // rappel sur le bulletin libre qui suit, montré avant d'être porté.
  function augmentationLot(done) {
    if (enLecture('employees')) { toast(refusLecture('employees'), true); return; }
    const cur = company().currency, mp = C.moisDePaie(data), defaut = ymDe(mp.year, mp.month);
    const emps = C.activeEmployees(data).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
    if (!emps.length) { toast('Aucun salarié en poste à augmenter.', true); return; }
    const mois = Array.from({ length: 25 }, (_, i) => { const t = (mp.year * 12 + mp.month - 1) - 12 + i; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; });
    modal(`<h2>Augmenter les salaires</h2>
      <p class="small muted">Pour ceux que tu coches, le même geste : un pourcentage ou une somme, à partir d'un mois. L'ancien salaire reste écrit sur chaque fiche ; un mois déjà payé reçoit un rappel sur le bulletin suivant.</p>
      <form id="al" class="al-form">
        <div class="pa-seg al-sens" role="radiogroup" aria-label="Pourcentage ou somme"><label><input type="radio" name="sorte" value="pct" checked><span>+ un pourcentage</span></label><label><input type="radio" name="sorte" value="dt"><span>+ une somme</span></label></div>
        <label class="field"><span id="al-lbl">${lbl('Augmentation (%)')}</span><input type="text" name="valeur" inputmode="decimal" data-montant autocomplete="off" class="num" placeholder="3,5"></label>
        <label class="field">${lbl('À partir de', 'pay.salaireDes')}<select name="des">${mois.map(v => `<option value="${v}" ${v === defaut ? 'selected' : ''}>${h(MONTHS_LONG[Number(v.slice(5, 7)) - 1])} ${v.slice(0, 4)}${v < defaut ? ' (passé)' : ''}</option>`).join('')}</select></label>
      </form>
      <div class="scroll-x"><table class="list compact pa-liste al-t" id="al-t"><thead><tr><th><input type="checkbox" id="al-tous" checked aria-label="Tous les salariés"></th><th>Salarié</th><th class="r">Salaire de base</th><th class="r">Nouveau</th><th class="r">Écart par mois</th></tr></thead><tbody>
        ${emps.map(e => `<tr data-al="${h(e.id)}"><td><input type="checkbox" data-al-c="${h(e.id)}" checked aria-label="${h(e.name)}"></td><td><b>${h(e.name)}</b><small class="muted"> ${h(e.position || '')}</small></td><td class="r nw" data-al-av></td><td class="r nw" data-al-ap></td><td class="r nw" data-al-ec></td></tr>`).join('')}
      </tbody><tfoot><tr class="total-row"><td></td><td><b id="al-n"></b></td><td></td><td></td><td class="r nw"><b id="al-tot"></b></td></tr></tfoot></table></div>
      <p class="small warn-text" id="al-refus" role="status" aria-live="polite" hidden></p>
      <p class="small muted"><em>À VÉRIFIER\u2060 avec ton comptable : une augmentation de la convention collective peut fixer un minimum par catégorie.</em></p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="al-ok" disabled>Augmenter</button></div>`, (root, fermer) => {
      const lire = () => { const v = formValues($('#al', root)); return { sorte: v.sorte || ($('[name=sorte]:checked', root) || {}).value || 'pct', val: Number(v.valeur) || 0, des: v.des || defaut }; };
      const nouveauDe = (e, o) => {
        const x = auTempsLe(e, o.des.slice(0, 4), o.des.slice(5, 7));
        // (1.390.426) Payé au temps : le pourcentage va sur le taux ; une somme par mois se répartit sur un mois complet.
        if (x) {
          const st = C.payrollSettings(data), un = C.equivalentMensuel(st, { ...x, taux: 1 }), taux = C.round3(o.sorte === 'pct' ? x.taux * (1 + o.val / 100) : x.taux + (un > 0 ? o.val / un : 0));
          const neuf = { payeAu: x.payeAu, taux, grossSalary: C.equivalentMensuel(st, { ...x, taux }) };
          return { av: C.equivalentMensuel(st, x), ap: neuf.grossSalary, avDit: tauxDit(x, cur), apDit: tauxDit(neuf, cur), neuf };
        }
        const av = C.brutDuMois(e, Number(o.des.slice(0, 4)), Number(o.des.slice(5, 7))) || C.round3(Number(e.grossSalary) || 0), ap = C.round3(o.sorte === 'pct' ? av * (1 + o.val / 100) : av + o.val);
        return { av, ap, avDit: C.money(av, cur), apDit: C.money(ap, cur), neuf: { grossSalary: ap } };
      };
      const coches = () => $$('[data-al-c]', root).filter(c => c.checked).map(c => employeeById(c.dataset.alC)).filter(Boolean);
      const maj = () => {
        const o = lire(); let tot = 0;
        $('#al-lbl', root).innerHTML = lbl(o.sorte === 'pct' ? 'Augmentation (%)' : `Augmentation (${h(C.normCurrency(cur))} par mois)`);
        emps.forEach(e => {
          const tr = $(`tr[data-al="${CSS.escape(e.id)}"]`, root), on = $('[data-al-c]', tr).checked, n = nouveauDe(e, o);
          $('[data-al-av]', tr).textContent = n.avDit;
          $('[data-al-ap]', tr).textContent = on && o.val > 0 ? n.apDit : '—';
          $('[data-al-ec]', tr).textContent = on && o.val > 0 ? `+ ${C.money(C.round3(n.ap - n.av), cur)}` : '';
          tr.classList.toggle('al-off', !on);
          if (on && o.val > 0) tot = C.round3(tot + n.ap - n.av);
        });
        const n = coches().length;
        $('#al-n', root).textContent = pl(n, 'salarié coché', 'salariés cochés');
        $('#al-tot', root).textContent = o.val > 0 && n ? `+ ${C.money(tot, cur)}` : '';
        $('#al-tous', root).checked = n === emps.length; $('#al-tous', root).indeterminate = n > 0 && n < emps.length;
        $('#al-ok', root).disabled = !(o.val > 0 && n);
        $('#al-ok', root).textContent = o.val > 0 && n ? `Augmenter ${pl(n, 'salarié')}` : 'Augmenter';
      };
      $('#al', root).oninput = $('#al', root).onchange = maj;
      $$('[data-al-c]', root).forEach(c => c.onchange = maj);
      $('#al-tous', root).onchange = ev => { $$('[data-al-c]', root).forEach(c => { c.checked = ev.target.checked; }); maj(); };
      maj(); setTimeout(() => { const c = $('#al [name=valeur]', root); if (c) c.focus(); }, 0);
      $('#al-ok', root).onclick = async () => {
        const o = lire(), L = coches();
        const refus = t => { const r = $('#al-refus', root); r.hidden = false; r.textContent = t; };
        if (!(o.val > 0)) return refus('L\'augmentation manque : un pourcentage ou une somme.');
        if (o.sorte === 'pct' && o.val > 100) return refus('Plus de 100 % : vérifie le chiffre (un pourcentage, pas une somme ?).');
        const avant = L.map(e => ({ id: e.id, salaire: salaireAvant(e) }));
        const avantBul = deepCopy((data.payslips || []).filter(p => L.some(e => e.id === p.employeeId)));
        L.forEach(e => C.poserSalaire(e, o.des, nouveauDe(e, o).neuf, { le: C.today(), lot: true }));
        const rappels = L.map(e => ({ e, r: calculRappel(e, o.des) }));
        save(true); fermer();
        const aRappeler = rappels.filter(x => x.r.payes.length && x.r.total && x.r.cible);
        let defaits = [];
        if (aRappeler.length && await rappelFenetre(aRappeler, o.des)) {
          defaits = aRappeler.map(x => porterRappel(x.e, o.des, x.r)); save(true);
        }
        if (done) done();
        toastUndo(`${pl(L.length, 'salaire augmenté', 'salaires augmentés')} à partir ${/^[aeiouyéè]/i.test(MONTHS_LONG[Number(o.des.slice(5, 7)) - 1]) ? 'd\'' : 'de '}${MONTHS_LONG[Number(o.des.slice(5, 7)) - 1]} ${o.des.slice(0, 4)}${defaits.length ? ` · ${pl(defaits.length, 'rappel')}` : ''}`, () => {
          defaits.forEach(f => f());
          avant.forEach(a => { const e = employeeById(a.id); if (e) remettreSalaire(e, a.salaire); });
          avantBul.forEach(b => { const i = data.payslips.findIndex(p => p.id === b.id); if (i >= 0) data.payslips[i] = b; });
          save(true); if (done) done();
        });
      };
    });
  }
  // (1.257.0) « Changer son salaire » (la maquette, « Mourad · ce qui change ») : le nouveau brut à partir d'un mois, le poste,
  // la catégorie, ce que ça coûte en plus par mois ; l'ancien salaire reste dans son historique, les bulletins pas payés se
  // refont, un mois déjà payé reçoit un rappel montré avant d'être porté ; l'avenant se prépare dans la foulée.
  function changerSalaireFenetre(e0, done) {
    if (!e0) return;
    if (enLecture('employees')) { toast(refusLecture('employees'), true); return; }
    const cur = company().currency, st = C.payrollSettings(data), mp = C.moisDePaie(data), defaut = premierMoisNonPaye(e0), payes = moisPayesDe(e0);
    const mois = Array.from({ length: 25 }, (_, i) => { const t = (mp.year * 12 + mp.month - 1) - 12 + i; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; });
    // (1.390.426) Payé au temps, la case tient le prix d'un jour ou d'une heure ; le coût se compte sur un mois complet.
    const temps = C.payeAuTemps(e0), actuel = C.round3(Number(temps ? e0.taux : e0.grossSalary) || 0);
    const neufDe = v => (temps ? { payeAu: e0.payeAu, taux: v, grossSalary: C.equivalentMensuel(st, { ...e0, taux: v }) } : { grossSalary: v });
    const coutDe = v => { const x = { ...e0, grossSalary: neufDe(v).grossSalary }; return C.computePayslip(x, C.saisieDeLaFiche(x, st), st).employerCost; };
    const ditS = v => `${C.money(v, cur)}${temps ? ` par ${uniteT(e0.payeAu)}` : ''}`;
    modal(`<h2>${h(e0.name || '')} · ce qui change</h2><p class="sous-f">un changement de salaire ou de poste se date, et se signe dans un avenant</p>
      <form id="cs" class="grid-2">
        <label class="field">${lbl(`${temps ? `Salaire brut d'une ${e0.payeAu === 'jour' ? 'journée' : 'heure'}` : 'Salaire de base'} (${h(C.normCurrency(cur))})`, 'pay.gross')}<small class="cs-avant" id="cs-avant"></small><input type="text" inputmode="decimal" data-montant autocomplete="off" name="brut" value="${h(C.money(actuel, null, 3))}" class="num"></label>
        <label class="field">${lbl('À partir de', 'pay.salaireDes')}<small class="muted" id="cs-des-d"></small><select name="des">${mois.map(v => `<option value="${v}" ${v === defaut ? 'selected' : ''}>${h(MONTHS_LONG[Number(v.slice(5, 7)) - 1])} ${v.slice(0, 4)}${payes.has(v) ? ' (payé)' : v < defaut ? ' (passé)' : ''}</option>`).join('')}</select></label>
        ${field(lbl('Poste', 'pay.position'), 'position', e0.position || '', 'text', 'placeholder="Chef boulanger"')}
        ${field(lbl('Catégorie et échelon', 'pay.categorie'), 'categorie', e0.categorie || '', 'text', 'placeholder="de la grille de ta convention"')}
      </form>
      <table class="mini lu" id="cs-t"></table>
      <p class="small warn-text" id="cs-refus" role="status" aria-live="polite" hidden></p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn" id="cs-ok">Enregistrer</button><button type="button" class="btn btn-primary" id="cs-av">${lfIc('pages', 15)} Enregistrer, préparer l'avenant</button></div>`, (root, fermer) => {
      const lire = () => { const v = formValues($('#cs', root)); return { brut: C.round3(Number(v.brut) || 0), des: v.des || defaut, position: String(v.position || '').trim(), categorie: String(v.categorie || '').trim() }; };
      const maj = () => {
        const o = lire(), d = C.round3(o.brut - actuel);
        $('#cs-avant', root).textContent = `aujourd'hui ${ditS(actuel)}${d ? ` · ${d > 0 ? '+' : '−'} ${C.money(Math.abs(d), cur)}` : ''}`;
        const mo = MONTHS_LONG[Number(o.des.slice(5, 7)) - 1], av = MONTHS_LONG[(Number(o.des.slice(5, 7)) + 10) % 12];
        $('#cs-des-d', root).textContent = o.des < defaut ? `déjà passé : les mois payés recevront un rappel` : `${mo} le prendra ; ${av} ne bouge pas`;
        const dc = o.brut > 0 ? C.round3(coutDe(o.brut) - coutDe(actuel)) : 0;
        $('#cs-t', root).innerHTML = `<tbody><tr><td>Son coût ${temps ? 'pour un mois complet' : 'par mois'}<small class="muted"> brut et charges</small></td><td class="r">${dc ? `${dc > 0 ? '+' : '−'} ${C.money(Math.abs(dc), cur)} environ` : '<span class="muted">inchangé</span>'}</td></tr>
          <tr><td>Le minimum de sa catégorie</td><td class="r muted">${o.categorie ? 'à comparer à la grille de ta convention (À VÉRIFIER\u2060)' : 'à saisir dans les réglages'}</td></tr></tbody>`;
      };
      $('#cs', root).oninput = $('#cs', root).onchange = maj; maj();
      const enregistrer = async avenant => {
        const o = lire(), refus = t => { const r = $('#cs-refus', root); r.hidden = false; r.textContent = t; };
        if (!(o.brut > 0)) return refus('Le salaire de base manque.');
        const x = employeeById(e0.id); if (!x) return fermer();
        const change = o.brut !== actuel;
        if (!change && o.position === (x.position || '') && o.categorie === (x.categorie || '')) { fermer(); return; }
        const avant = { salaire: salaireAvant(x), poste: { position: x.position, categorie: x.categorie } };
        const avantBul = deepCopy((data.payslips || []).filter(p => p.employeeId === x.id));
        x.position = o.position; x.categorie = o.categorie;
        let r = null;
        if (change) {
          C.poserSalaire(x, o.des, neufDe(o.brut), { le: C.today() });
          r = calculRappel(x, o.des);
        }
        save(true); fermer();
        let defait = null;
        if (r && r.payes.length && r.total && r.cible && await confirmDialog(`${x.name} est déjà payé${x.civilite === 'f' ? 'e' : ''} depuis ${MONTHS_LONG[Number(o.des.slice(5, 7)) - 1]} : + ${C.money(r.total, cur)}.\n\nPorter ce rappel de salaire sur son prochain bulletin ?`, 'Porter le rappel')) { defait = porterRappel(x, o.des, r); save(true); }
        if (done) done();
        toastUndo(change ? `${x.name} : ${ditS(o.brut)} à partir ${/^[aeiouyéè]/i.test(MONTHS_LONG[Number(o.des.slice(5, 7)) - 1]) ? 'd\'' : 'de '}${MONTHS_LONG[Number(o.des.slice(5, 7)) - 1]} ${o.des.slice(0, 4)}${defait ? ' · un rappel' : ''}` : `${x.name} : poste et catégorie enregistrés`, () => {
          if (defait) defait();
          const y = employeeById(e0.id); if (y) { remettreSalaire(y, avant.salaire); Object.assign(y, avant.poste); }
          avantBul.forEach(b => { const i = data.payslips.findIndex(p => p.id === b.id); if (i >= 0) data.payslips[i] = b; });
          save(true); if (done) done();
        });
        if (avenant) hrDocForm(employeeById(e0.id), done, 'avenant');
      };
      $('#cs-ok', root).onclick = () => enregistrer(false);
      $('#cs-av', root).onclick = () => enregistrer(true);
    });
  }
  // (1.257.0) « Compléter la fiche » (la maquette, « Salma · ce qui manque ») : seulement les cases vides qui bloquent (CIN,
  // n° CNSS, RIB), la clé du RIB contrôlée à la saisie ; « Le lui demander » prépare un petit papier à lui remettre.
  function completerFenetre(e0, done) {
    if (!e0) return;
    if (enLecture('employees')) { toast(refusLecture('employees'), true); return; }
    const manque = [!e0.cnss && 'cnss', !e0.iban && 'iban', !e0.cin && 'cin'].filter(Boolean);
    if (!manque.length) return employeeForm(e0, done);
    const prenom = (e0.name || '').split(/\s+/)[0] || 'lui';
    const sans = [manque.includes('iban') && 'payé' + (e0.civilite === 'f' ? 'e' : '') + ' en espèces', manque.includes('cnss') && 'absent' + (e0.civilite === 'f' ? 'e' : '') + ' du fichier CNSS du trimestre'].filter(Boolean);
    modal(`<h2>${h(e0.name || '')} · ce qui manque</h2>${sans.length ? `<p class="sous-f">sans eux : ${h(sans.join(', et '))}</p>` : ''}
      <form id="cf" class="grid-2">
        ${manque.includes('cnss') ? `<label class="field">${lbl('N° CNSS', 'pay.cnss')}<small class="muted">sur sa carte ; sinon, son immatriculation se demande à la CNSS (À VÉRIFIER\u2060 : le délai)</small><input type="text" name="cnss" placeholder="10 chiffres" autocomplete="off"></label>` : ''}
        ${manque.includes('iban') ? `<label class="field">${lbl('RIB', 'pay.iban')}<small class="muted">la clé est contrôlée à la saisie : un RIB faux est refusé</small><input type="text" name="iban" placeholder="20 chiffres" autocomplete="off" inputmode="numeric"><small id="cf-rib" aria-live="polite"></small></label>` : ''}
        ${manque.includes('cin') ? `<label class="field">${lbl('CIN', 'pay.cin')}<small class="muted">8 chiffres, sur sa carte d'identité</small><input type="text" name="cin" placeholder="8 chiffres" autocomplete="off" inputmode="numeric"></label>` : ''}
      </form>
      <p class="regle">${lfIc('aide', 14)} Tu ne l'as pas sous la main ? « Le lui demander » prépare un petit papier à remettre à ${h(prenom)}.</p>
      <p class="small warn-text" id="cf-refus" role="status" aria-live="polite" hidden></p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn" id="cf-dem">Le lui demander</button><button type="button" class="btn btn-primary" id="cf-ok" disabled>${lfIc('coche', 15, 2.4)} Enregistrer</button></div>`, (root, fermer) => {
      const lire = () => { const v = formValues($('#cf', root)); return { cnss: String(v.cnss || '').trim(), iban: String(v.iban || '').replace(/\s+/g, ''), cin: String(v.cin || '').trim() }; };
      $('#cf', root).oninput = () => {
        const o = lire();
        if ($('#cf-rib', root)) { const r = C.verifRib(o.iban); $('#cf-rib', root).className = r.vide ? '' : r.ok ? 'small ok-text' : 'small warn-text'; $('#cf-rib', root).textContent = r.vide ? '' : r.ok ? `✓ contrôlé · banque ${o.iban.slice(0, 2)}, agence ${o.iban.slice(2, 5)}` : r.raison; }
        $('#cf-ok', root).disabled = !(o.cnss || o.iban || o.cin);
      };
      $('#cf-ok', root).onclick = () => {
        const o = lire(), refus = t => { const r = $('#cf-refus', root); r.hidden = false; r.textContent = t; };
        if (o.iban && !C.verifRib(o.iban).ok) return refus(`Le RIB est refusé : ${C.verifRib(o.iban).raison}`);
        if (o.cin && !/^\d{8}$/.test(o.cin)) return refus('Le CIN compte 8 chiffres.');
        const x = employeeById(e0.id); if (!x) return fermer();
        const avant = { cnss: x.cnss, iban: x.iban, cin: x.cin, method: x.method };
        if (o.cnss) x.cnss = o.cnss; if (o.cin) x.cin = o.cin;
        let virement = false;
        if (o.iban) { x.iban = o.iban; if ((x.method || 'virement') === 'especes') { x.method = 'virement'; virement = true; } }
        save(true); fermer(); if (done) done();
        const faits = [o.cnss && 'n° CNSS', o.iban && 'RIB', o.cin && 'CIN'].filter(Boolean);
        toastUndo(`${x.name} : ${faits.join(', ')} enregistré${faits.length > 1 ? 's' : ''}${virement ? ' · son salaire passe par virement' : ''}`, () => { const y = employeeById(e0.id); if (y) { Object.assign(y, avant); save(true); if (done) done(); } });
      };
      $('#cf-dem', root).onclick = () => {
        const co = company(), quoi = { cnss: 'ton numéro d\'assuré CNSS (sur ta carte CNSS)', iban: 'ton RIB (20 chiffres, sur un relevé ou une attestation de ta banque)', cin: 'ta carte d\'identité (CIN)' };
        const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>body{font:14px/1.5 system-ui,sans-serif;color:#1d2b2a;padding:40px 48px}h1{font-size:18px;margin:0 0 18px}li{margin:6px 0}.sig{margin-top:40px;color:#555}</style></head><body>
          <h1>${h(co.name || '')} · pour ta fiche de paie</h1><p>Bonjour ${h(prenom)},</p><p>Pour que ton salaire et ta déclaration CNSS soient faits correctement, il nous manque :</p>
          <ul>${manque.map(k => `<li>${h(quoi[k])}</li>`).join('')}</ul><p>Merci de nous les apporter, ou d'envoyer une photo.</p>
          <p class="sig">${h(co.managerName || '')}${co.managerName ? ', ' : ''}le ${h(C.fmtDate(C.today()))}</p></body></html>`;
        apercuDocument({ titre: `Ce qui manque à la fiche ${deNomP(e0.name || '')}`, html, fichier: `a-fournir-${String(e0.name || 'salarie').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf` });
      };
    });
  }
  // (plateforme) 1.230.0 — la SAISIE SUR SALAIRE : la décision reçue (créancier, total, retenue du mois), puis chaque
  // versement au créancier. La retenue se fait toute seule sur les bulletins (compta.js, `saisiesDuMois`).
  function saisieFenetre(emp, saisie, done) {
    if (enLecture('employees')) { toast(refusLecture('employees'), true); return; }
    const cur = company().currency, x = saisie || { id: C.uid(), creancier: '', total: '', monthly: '', debut: premierMoisNonPaye(emp), reference: '', versements: [] };
    const etat = saisie ? C.saisiesOf(data, emp).find(s2 => s2.id === saisie.id) : null;
    // (1.257) La fenêtre de la maquette (O07) : ce qu'est une saisie en une phrase claire, le montant et le mois d'abord,
    // à qui elle se verse, puis ce que l'application tient en plus (le total, la référence) ; la règle en pied.
    modal(`<h2>${saisie ? 'La saisie sur salaire' : 'Une saisie sur salaire reçue'} · ${h(emp.name)}</h2>
      <p class="sz-intro">Une décision de justice (une pension alimentaire, une dette) te demande de retenir chaque mois une part de son salaire et de la verser à son bénéficiaire. SkanFact la pose sur ses bulletins comme une retenue à part, jusqu'au total fixé.</p>
      <form id="sz" class="grid-2">
        ${field(lbl(`Montant par mois (${h(C.normCurrency(cur))})`, 'pay.saisieMois'), 'monthly', x.monthly != null && x.monthly !== '' ? C.money(x.monthly, null, 3) : '', 'text', 'inputmode="decimal" data-montant autocomplete="off" class="num" required')}
        <label class="field">${lbl('À partir de', 'pay.saisieDebut')}<select name="debut" aria-label="Le mois de la première retenue">${(() => {
          // (1.255.0) Les mois en toutes lettres, comme l'avance : la case « mois » du navigateur écrivait « November 2026 ».
          const d0 = C.today(), y0 = Number(d0.slice(0, 4)), m0 = Number(d0.slice(5, 7));
          const mois = Array.from({ length: 13 }, (_, i) => { const t = (m0 - 1) + i; return `${y0 + Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; });
          if (x.debut && !mois.includes(x.debut)) mois.unshift(x.debut);
          return `<option value="" ${x.debut ? '' : 'selected'}>dès le prochain bulletin</option>` + mois.map(v => `<option value="${v}" ${x.debut === v ? 'selected' : ''}>${h(MONTHS_LONG[Number(v.slice(5, 7)) - 1])} ${v.slice(0, 4)}</option>`).join('');
        })()}</select></label>
        ${field(lbl('Versée à', 'pay.saisieCreancier'), 'creancier', x.creancier, 'text', 'required placeholder="le bénéficiaire du jugement"').replace('<label class="field">', '<label class="field span-2">')}
        ${field(lbl(`Total à retenir (${h(C.normCurrency(cur))})`, 'pay.saisieTotal'), 'total', x.total != null && x.total !== '' ? C.money(x.total, null, 3) : '', 'text', 'inputmode="decimal" data-montant autocomplete="off" class="num" required placeholder="celui que fixe la décision"')}
        ${field(lbl('Référence de la décision', 'pay.saisieRef'), 'reference', x.reference, 'text', 'placeholder="n° du jugement, tribunal"')}
      </form>
      <p class="small muted" id="sz-fin" role="status" aria-live="polite"></p>
      ${etat ? `<div class="pa-kv" id="sz-etat"><span>Retenu sur les bulletins</span><b>${C.money(etat.retenu, cur)}</b><span>Versé au créancier</span><b>${C.money(etat.verse, cur)}</b><span>À lui verser</span><b class="${etat.aVerser ? 'warn-text' : ''}">${C.money(etat.aVerser, cur)}</b><span>Reste à retenir</span><b>${C.money(etat.reste, cur)}</b></div>` : ''}
      <p class="small warn-text" id="sz-refus" role="status" aria-live="polite" hidden></p>
      <p class="regle small">${lfIc('aide', 13, 2)} La part du salaire qui peut être saisie, l'ordre entre une saisie et une avance, et le versement : À VÉRIFIER\u2060 avec ton comptable. Le jugement se range dans ses documents (onglet « Documents » de sa fiche).</p>
      <div class="modal-actions">${etat && etat.aVerser ? `<button type="button" class="btn" id="sz-verser" style="margin-inline-end:auto">Verser ${h(C.money(etat.aVerser, cur))} au créancier…</button>` : ''}<button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="sz-ok">${saisie ? 'Enregistrer' : `${lfIc('coche', 15, 2.4)} Poser la retenue`}</button></div>`, (root, fermer) => {
      // Combien de mois, et le dernier : dit pendant la saisie, d'après le total et le montant par mois.
      const fin = () => {
        const v = formValues($('#sz', root)), t = C.round3(Number(v.total) || 0), m = C.round3(Number(v.monthly) || 0), el = $('#sz-fin', root);
        if (!(t > 0 && m > 0 && m <= t)) { el.textContent = ''; return; }
        const n = Math.ceil(C.round3(t / m) - 1e-9), d0 = v.debut || ymDe(C.moisDePaie(data).year, C.moisDePaie(data).month);
        const k = Number(d0.slice(0, 4)) * 12 + Number(d0.slice(5, 7)) - 1 + n - 1;
        el.textContent = `${n} mois de retenue : la dernière sur le bulletin ${deNomP(MONTHS_LONG[k % 12])} ${Math.floor(k / 12)}${C.round3(t - m * (n - 1)) !== m ? ` (${C.money(C.round3(t - m * (n - 1)), cur)}, le reste)` : ''}.`;
      };
      $('#sz', root).addEventListener('input', fin); $('#sz', root).addEventListener('change', fin); fin();
      if ($('#sz-verser', root)) $('#sz-verser', root).onclick = () => { fermer(); verserSaisieFenetre(emp, saisie, done); };
      $('#sz-ok', root).onclick = () => {
        const v = formValues($('#sz', root)), refus = (el, t) => { const r = $('#sz-refus', root); r.hidden = false; r.textContent = t; if (el) el.focus(); };
        const total = C.round3(Number(v.total) || 0), monthly = C.round3(Number(v.monthly) || 0);
        if (!String(v.creancier || '').trim()) return refus($('[name=creancier]', root), 'Le créancier manque : à qui l’argent retenu sera versé.');
        if (!(total > 0)) return refus($('[name=total]', root), 'Le total à retenir manque : celui que fixe la décision.');
        if (!(monthly > 0)) return refus($('[name=monthly]', root), 'La retenue de chaque mois manque.');
        if (monthly > total) return refus($('[name=monthly]', root), 'La retenue d’un mois dépasse le total à retenir.');
        const e2 = employeeById(emp.id); if (!e2) return;
        const avant = deepCopy(e2.saisies || []);
        const nv = { ...x, creancier: String(v.creancier).trim(), total, monthly, debut: String(v.debut || ''), reference: String(v.reference || '').trim(), versements: x.versements || [] };
        e2.saisies = [...(e2.saisies || []).filter(s2 => s2.id !== nv.id), nv];
        save(true); fermer(); if (done) done();
        toastUndo(saisie ? 'Saisie sur salaire enregistrée' : `Saisie sur salaire notée : ${C.money(monthly, cur)} se retiendront chaque mois`, () => { const e3 = employeeById(emp.id); if (e3) { e3.saisies = avant; save(true); if (done) done(); } });
      };
    });
  }
  function verserSaisieFenetre(emp, saisie, done) {
    const cur = company().currency, etat = C.saisiesOf(data, emp).find(s2 => s2.id === saisie.id);
    if (!etat || !etat.aVerser) return;
    modal(`<h2>Verser au créancier</h2><p class="small muted">${h(String(etat.creancier || ''))} reçoit ce que les bulletins ont retenu à ${h(emp.name)}. L'argent sort de la trésorerie ce jour-là.</p>
      <form id="vs" class="grid-2">
        ${dateFieldHtml(lbl('Versé le', 'pay.saisieVerseLe'), 'date', C.today(), { obligatoire: true })}
        ${accountFieldHtml('')}
        <label class="field">${lbl('Mode', 'soc.mode')}<select name="method">${C.PAYMENT_METHODS.map(([v2, l]) => `<option value="${v2}">${l}</option>`).join('')}</select></label>
        <div class="field"><span class="fl">Montant</span><b class="num">${h(C.money(etat.aVerser, cur))}</b></div>
      </form>
      ${avertValideHtml('vs-valide')}${avertValideHtml('vs-avant')}
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="vs-ok">Marquer versé</button></div>`, (root, fermer) => {
      // (1.305.0) Versé à une date de la période que le cabinet a validée : la phrase pendant la saisie de la date.
      brancherAvantDepart($('#vs', root), $('#vs-avant', root), 'ce versement');
      const majValideVs = () => { const d = formValues($('#vs', root)).date; majAvertValide($('#vs-valide', root), d ? dateDansLaPeriodeValidee([d], majValideVs) : '', d, { sujet: 'Ce versement', fem: false, neuve: true, geste: 'En le marquant versé' }); };
      $('#vs', root).addEventListener('input', majValideVs);
      $('#vs', root).addEventListener('change', majValideVs);
      majValideVs();
      { const fV = $('#vs', root), mV = $('[name=method]', fV), suivreV = compteSuitLeMode(fV, false); mV.addEventListener('change', () => suivreV(mV.value)); suivreV(mV.value); }
      $('#vs-ok', root).onclick = () => {
        const v = formValues($('#vs', root));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.date || ''))) return;
        if (closedBlock(v.date, 'Ce versement')) return;
        const e2 = employeeById(emp.id), s2 = e2 && (e2.saisies || []).find(z => z.id === saisie.id); if (!s2) return;
        const vt = { id: C.uid(), date: v.date, amount: etat.aVerser, accountId: C.compteAEcrire(data, v.accountId, v.method || 'virement'), method: v.method || 'virement' };
        const dvVs = dateDansLaPeriodeValidee([v.date]);
        s2.versements = [...(s2.versements || []), vt];
        save(true); fermer(); if (done) done();
        if (dvVs) { direAuComptableApres(`${C.money(etat.aVerser, cur)} versés à ${etat.creancier}`, { fait: 'd\'enregistrer', fem: false, quoi: `un versement de saisie sur salaire daté du ${C.fmtDate(dvVs)} (${C.money(etat.aVerser, cur)})` }); return; }
        toastUndo(`${C.money(etat.aVerser, cur)} versés à ${etat.creancier}`, () => { const e3 = employeeById(emp.id), s3 = e3 && (e3.saisies || []).find(z => z.id === saisie.id); if (s3) { s3.versements = (s3.versements || []).filter(z => z.id !== vt.id); save(true); if (done) done(); } });
      };
    });
  }
  // (plateforme) 1.230.0 — « Combien coûte une embauche ? » : le brut, le contrat et la situation donnent le net du
  // salarié et ce que l'entreprise paie, par le même calcul que les bulletins. Rien ne s'enregistre.
  function simulationEmbauche() {
    const cur = company().currency, st = C.payrollSettings(data);
    // (1.256.0) On négocie souvent en net (« il veut 1 000 DT net ») : la fenêtre part du brut ou du net, au choix.
    // (1.257.0) « Comme » (la maquette) : partir d'un salarié qui existe — son brut, son contrat, sa situation, ses primes.
    const modeles = C.activeEmployees(data).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
    modal(`<h2 id="se-t">Combien coûte une embauche ?</h2><p class="small muted">Le même calcul que les bulletins, avec les taux de tes réglages. Rien ne s'enregistre.</p>
      <div class="pa-seg se-sens" role="radiogroup" aria-label="Partir du brut ou du net"><label><input type="radio" name="se-sens" value="brut" checked><span>Je connais le brut</span></label><label><input type="radio" name="se-sens" value="net"><span>Il veut un net</span></label></div>
      <form id="se" class="grid-2">
        ${modeles.length ? `<label class="field se-comme">${lbl('Partir d\'un salarié existant')}<select name="comme"><option value="">Non, je pars de zéro</option>${modeles.map(e => `<option value="${h(e.id)}">${h(e.name)}${e.position ? ` · ${h(e.position)}` : ''}</option>`).join('')}</select></label>` : ''}
        <label class="field"><span id="se-lbl">${lbl(`Salaire brut par mois (${h(C.normCurrency(cur))})`, 'pay.gross')}</span><input type="text" name="gross" value="${h(C.money(1200, null, 3))}" inputmode="decimal" data-montant autocomplete="off" class="num"></label>
        <label class="field">${lbl('Contrat', 'pay.contract')}<select name="contract">${C.CONTRACT_TYPES.map(([v, l]) => `<option value="${v}" title="${h(l)}">${h(l.split(' —')[0])}</option>`).join('')}</select></label>
        <label class="check se-chef"><input type="checkbox" name="headOfFamily"> chef de famille</label>
        ${field(lbl('Enfants à charge', 'pay.children'), 'children', '0', 'number', 'step="1" min="0" max="10" class="num"')}
      </form>
      <div id="se-res" class="mt"></div>
      <div class="modal-actions"><button type="button" class="btn" data-close>Fermer</button><button type="button" class="btn btn-primary" id="se-ok">${lfIc('ajout', 15, 2.2)} Ajouter ce salarié…</button></div>`, (root, fermer) => {
      const sens = () => ($('[name=se-sens]:checked', root) || {}).value || 'brut';
      let brutTrouve = 0;
      const calc = () => {
        const v = formValues($('#se', root)), mod = v.comme ? employeeById(v.comme) : null;
        const e0 = { id: 'simulation', name: '', grossSalary: 0, contract: v.contract || 'cdi', headOfFamily: !!v.headOfFamily, children: Math.max(0, Number(v.children) || 0), primes: mod ? deepCopy(mod.primes || []) : [] };
        const r = sens() === 'net' ? C.brutPourNet(e0, Number(v.gross) || 0, st, C.saisieDeLaFiche(e0, st)) : null;
        if (sens() === 'net' && !r) { $('#se-res', root).innerHTML = '<p class="small muted">Saisis le net qu\'il veut toucher chaque mois.</p>'; brutTrouve = 0; return; }
        const e = { ...e0, grossSalary: r ? r.gross : C.round3(Number(v.gross) || 0) };
        brutTrouve = e.grossSalary;
        const c = C.computePayslip(e, C.saisieDeLaFiche(e, st), st);
        $('#se-res', root).innerHTML = `<div class="vat-box" id="se-calc" style="max-width:520px">
          ${r ? `<div class="vat-line total se-brut" id="se-brut"><span><b>Le brut à mettre sur sa fiche</b></span><span class="num"><b>${C.money(r.gross, cur)}</b></span></div>` : ''}
          <div class="vat-line"><span>Salaire brut</span><span class="num">${C.money(c.gross, cur)}</span></div>
          <div class="vat-line total ok"><span>Il touche (net)</span><span class="num">${C.money(c.net, cur)}</span></div>
          <div class="vat-line"><span>Charges de l'entreprise ${info('pay.employerCost')}</span><span class="num">${C.money(C.employerChargesOf(c), cur)}</span></div>
          <div class="vat-line"><span><b>Coût par mois</b></span><span class="num"><b>${C.money(c.employerCost, cur)}</b></span></div>
          <div class="vat-line sub-line"><span class="muted">sur un an (12 mois, sans prime)</span><span class="num muted">${C.money(C.round3(c.employerCost * 12), cur)}</span></div></div>
          <p class="small muted mt">${c.regime ? h(C.libelleRegime(c.regime)) + ' · ' : ''}<em>À VÉRIFIER\u2060 avec ton comptable</em> : les taux viennent des réglages de la paie ; une prime, un 13e mois ou une convention collective changent ce coût.</p>`;
      };
      $$('#se input, #se select', root).forEach(el => { el.oninput = el.onchange = calc; });
      if ($('#se [name=comme]', root)) $('#se [name=comme]', root).onchange = () => {
        const mod = employeeById($('#se [name=comme]', root).value);
        $('#se-t', root).textContent = mod && mod.position ? `Combien coûte ${mod.civilite === 'f' ? 'une' : 'un'} ${mod.position.toLowerCase()} de plus ?` : 'Combien coûte une embauche ?';
        if (mod) {
          const brut = $('[name=se-sens][value=brut]', root); if (brut && !brut.checked) { brut.checked = true; $('#se-lbl', root).innerHTML = lbl(`Salaire brut par mois (${h(C.normCurrency(cur))})`, 'pay.gross'); }
          $('#se [name=gross]', root).value = C.money(C.round3(Number(mod.grossSalary) || 0), null, 3);
          $('#se [name=contract]', root).value = mod.contract || 'cdi';
          $('#se [name=headOfFamily]', root).checked = !!mod.headOfFamily;
          $('#se [name=children]', root).value = String(Number(mod.children) || 0);
        }
        calc();
      };
      $$('[name=se-sens]', root).forEach(r2 => r2.onchange = () => {
        const net = sens() === 'net', champ = $('#se [name=gross]', root);
        $('#se-lbl', root).innerHTML = lbl(net ? `Net voulu par mois (${h(C.normCurrency(cur))})` : `Salaire brut par mois (${h(C.normCurrency(cur))})`, 'pay.gross');
        // On garde la même somme d'un sens à l'autre : le net trouvé devient le brut de départ, et l'inverse.
        const c0 = C.computePayslip({ grossSalary: brutTrouve, contract: formValues($('#se', root)).contract || 'cdi', headOfFamily: !!formValues($('#se', root)).headOfFamily, children: Number(formValues($('#se', root)).children) || 0 }, C.saisieDeLaFiche({}, st), st);
        champ.value = C.money(net ? c0.net : brutTrouve, null, 3);
        calc(); champ.focus(); champ.select();
      });
      calc();
      $('#se-ok', root).onclick = () => { const v = formValues($('#se', root)); fermer(); const mod = v.comme ? employeeById(v.comme) : null; employeeForm(null, () => { paieState.tab = 'salaries'; render(); }, { preset: { grossSalary: brutTrouve || 0, contract: v.contract || 'cdi', headOfFamily: !!v.headOfFamily, children: Number(v.children) || 0, ...(mod ? { position: mod.position || '', primes: deepCopy(mod.primes || []) } : {}) } }); };
    });
  }

  function employeeForm(employee, done, opts) {
    if (!employee && licenceBlock('Créer une fiche de salarié', 'paie')) return;
    const e = employee || { id: C.uid(), name: '', cin: '', cnss: '', position: '', contract: 'cdi',
      hireDate: C.today(), endDate: '', grossSalary: 0, headOfFamily: false, children: 0,
      method: 'virement', iban: '', notes: '', ...((!employee && opts && opts.preset) || {}) };
    const cur = company().currency;
    // (plateforme) 1.59.0 — une COPIE des primes : « Annuler » ne doit rien garder de ce qu'on a tapé.
    const primes = deepCopy(e.primes || []);
    modal(`<h2>${employee ? 'Modifier le salarié' : 'Nouveau salarié'}</h2>
      <form id="ef" class="grid-2">
        <div class="span-2 pa-ef-sec pa-ef-sec1">Qui est-ce</div>
        <label class="field span-2 obligatoire">${lbl('Nom et prénom', 'pay.name')}<input type="text" name="name" value="${h(e.name)}" placeholder="Ahmed Ben Ali"></label>
        ${/* (1.330.0) Le navigateur proposait le CIN de l'autre salarié (son historique de la case « cin ») : ce qui dit QUI est le salarié ne se remplit pas de mémoire. */''}
        ${field(lbl('CIN', 'pay.cin'), 'cin', e.cin || '', 'text', 'autocomplete="off"')}
        ${field(lbl('Matricule CNSS', 'pay.cnss'), 'cnss', e.cnss || '', 'text', 'autocomplete="off"')}
        <label class="field span-2">${lbl('Identité CNSS (comme sur la carte d\'assuré)', 'pay.cnssName')}<input type="text" name="cnssName" value="${h(e.cnssName || '')}" autocomplete="off" placeholder="Prénom, prénom du père, nom"></label>
        ${/* (plateforme) 1.72.0 — la civilité : les documents du personnel la lisaient (`gender`), aucun écran ne l'écrivait —
             une salariée y était « employé », « l'intéressé ». */''}
        <label class="field">${lbl('Civilité', 'pay.gender')}<select name="gender"><option value="">— à préciser —</option>${C.CIVILITES.map(([v, l]) => `<option value="${v}" ${e.gender === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${field(lbl('Poste', 'pay.position'), 'position', e.position || '', 'text', 'placeholder="Technicien"')}
        ${/* (1.257.0) Sa famille à part, comme la maquette : elle compte dans son impôt. */''}
        <div class="span-2 pa-ef-sec">Sa famille <small>elle compte dans son impôt</small></div>
        <label class="check"><input type="checkbox" name="headOfFamily" ${e.headOfFamily ? 'checked' : ''}> Chef de famille ${info('pay.family')}</label>
        ${field(lbl('Enfants à charge', 'pay.children'), 'children', e.children || 0, 'number', 'step="1" min="0" max="10" class="num"')}
        <div class="span-2 pa-ef-sec">Son contrat</div>
        <label class="field">${lbl('Contrat', 'pay.contract')}<select name="contract">${C.CONTRACT_TYPES.map(([v, l]) => `<option value="${v}" ${e.contract === v ? 'selected' : ''} title="${h(l)}">${h(l.split(' —')[0])}</option>`).join('')}</select></label>
        ${dateFieldHtml(lbl('Date d\'embauche', 'pay.hireDate'), 'hireDate', e.hireDate || '', { clearable: true })}
        ${dateFieldHtml(lbl('Date de sortie', 'pay.endDate'), 'endDate', e.endDate || '', { clearable: true })}
        ${/* 10.14.1 — obligatoire (« Enregistrer » refuse un brut nul), et il ne le disait pas : l'étoile se pose. */''}
        <div class="span-2 pa-ef-sec">Son salaire et son paiement</div>
        ${/* (1.390.426) Au mois, à la journée ou à l'heure : le choix tient DANS la case du salaire, derrière le montant. */''}
        <label class="field obligatoire">${lbl(`<span id="ef-sal-l"></span> (${h(C.normCurrency(company().currency))})`, 'pay.gross')}<span class="ef-sal"><input type="text" inputmode="decimal" data-montant autocomplete="off" name="grossSalary" value="${h(C.money(C.payeAuTemps(e) ? Number(e.taux) : Number(e.grossSalary) || 0, null, 3))}" class="num"><select name="payeAu" aria-label="Payé par mois, par jour ou par heure" title="Par mois, par jour ou par heure">${[['mois', 'par mois'], ['jour', 'par jour'], ['heure', 'par heure']].map(([v, l]) => `<option value="${v}" ${(C.payeAuTemps(e) ? e.payeAu : 'mois') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></span><button type="button" class="lien small ef-net-b" id="ef-net-b" aria-expanded="false">À partir d'un net…</button></label>
        <div class="span-2 ef-net" id="ef-net" hidden><span class="small">Il veut toucher</span><input type="text" inputmode="decimal" data-montant autocomplete="off" id="ef-net-v" class="num" aria-label="Le net voulu par mois" placeholder="1 000,000"><span class="small">net par mois</span><span class="small muted" id="ef-net-r"></span><button type="button" class="btn btn-sm" id="ef-net-ok" disabled>Mettre ce brut</button></div>
        <label class="field">${lbl('Mode de paiement', 'pay.method')}<select name="method">${modesSalaire(e.method).map(([v, l]) => `<option value="${v}" ${e.method === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${/* (plateforme) 1.74.0 — sa clé se contrôle à la saisie, comme le RIB de la société : il s'imprime sur l'ordre de virement. */''}
        <label class="field"><span class="fl">RIB / IBAN ${info('pay.iban')}<span class="rib-note" aria-live="polite"></span></span><input type="text" name="iban" value="${h(e.iban || '')}" autocomplete="off" spellcheck="false"></label>
        ${/* (plateforme) 1.229.0 — ce que la fiche affichait sans pouvoir l'écrire (l'e-mail des bulletins), et ce que le
             registre, le contrat et la déclaration annuelle demandent (À VÉRIFIER\u2060 : la liste exacte). */''}
        ${/* (1.355.0) Le net s'annonce sous le brut qu'on tape : posé après les Notes, il était hors de la fenêtre pendant la frappe. */''}
        <div class="span-2 annonce-stable" id="ef-hint"></div>
        <div class="span-2 pa-ef-sec">Pour le joindre</div>
        ${field(lbl('E-mail', 'pay.email'), 'email', e.email || '', 'email', 'placeholder="prenom@exemple.tn" autocomplete="off"')}
        ${field(lbl('Téléphone', 'pay.phone'), 'phone', e.phone || '', 'tel', 'placeholder="20 123 456"')}
        <label class="field span-2">${lbl('Adresse', 'pay.address')}<input type="text" name="address" value="${h(e.address || '')}" placeholder="Rue, ville"></label>
        ${dateFieldHtml(lbl('Date de naissance', 'pay.birthDate'), 'birthDate', e.birthDate || '', { clearable: true })}
        <div class="span-2 pa-ef-sec">Son contrat, en détail</div>
        ${field(lbl('Catégorie, échelon', 'pay.categorie'), 'categorie', e.categorie || '', 'text', 'placeholder="Ouvrier qualifié, échelon 3"')}
        ${dateFieldHtml(lbl('Fin de la période d\'essai', 'pay.trialEnd'), 'trialEnd', e.trialEnd || '', { clearable: true })}
        ${field(lbl('Heures par semaine', 'pay.weeklyHours'), 'weeklyHours', e.weeklyHours || '', 'number', 'step="0.5" min="0" max="60" class="num" placeholder="temps plein"')}
        ${/* (1.257.0) Son équipe (ses horaires, ses jours de travail) et son n° de badge (la pointeuse le reconnaît par lui). */''}
        ${(() => { const L = C.equipesDe(C.payrollSettings(data)); return L.length ? `<label class="field">${lbl('Son équipe', 'pay.equipe')}<select name="equipeId"><option value="">— les horaires de l'entreprise —</option>${L.map(q => `<option value="${h(q.id)}" ${e.equipeId === q.id ? 'selected' : ''}>${h(q.nom || 'Équipe')}</option>`).join('')}</select></label>` : ''; })()}
        ${field(lbl('N° de badge', 'pay.badge'), 'badge', e.badge || '', 'text', 'placeholder="sur la pointeuse" autocomplete="off"')}
        ${/* (1.390.457) Un changement d'équipe vaut à partir d'un jour : les nuits d'avant restent des nuits. */''}
        <div id="ef-eq-l" hidden>${dateFieldHtml(lbl('Sa nouvelle équipe vaut à partir du', 'pay.equipeDes'), 'equipeDes', C.today(), {})}</div>
        <label class="field" id="ef-des-l" hidden>${lbl('Le nouveau salaire vaut à partir de', 'pay.salaireDes')}<input type="month" name="salaireDes" value="${h((() => { const mp = C.moisDePaie(data); return `${mp.year}-${String(mp.month).padStart(2, '0')}`; })())}"></label>
        <label class="field span-2">${lbl('Notes', 'pay.empNotes')}<input type="text" name="notes" value="${h(e.notes || '')}"></label>
      </form>
      ${/* (plateforme) 1.59.0 — les primes de chaque mois : posées une fois, reprises par chaque bulletin. */''}
      <div class="panel" id="ef-primes-p"><h2>Primes de chaque mois (${h(C.normCurrency(company().currency))}) ${info('pay.primesFiche')}</h2><div id="ef-primes"></div>
        <button type="button" class="btn btn-sm mt" id="ef-add-prime">+ Prime</button></div>
      <div class="modal-actions">
        ${employee ? '<button class="btn btn-danger" id="del-emp" style="margin-inline-end:auto">Supprimer</button>' : ''}
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        // (1.390.426) Ce que dit la case du salaire : un mois, ou le prix d'un jour ou d'une heure et ce que ferait un mois complet.
        const lireSalaire = v => {
          const m = C.round3(Number(v.grossSalary) || 0), au = v.payeAu === 'jour' || v.payeAu === 'heure' ? v.payeAu : '';
          if (!au || !(m > 0)) return { grossSalary: m };
          return { payeAu: au, taux: m, grossSalary: C.equivalentMensuel(C.payrollSettings(data), { ...e, weeklyHours: Number(v.weeklyHours) || 0, payeAu: au, taux: m }) };
        };
        const avecSalaire = v => ({ ...e, ...v, payeAu: undefined, taux: undefined, ...lireSalaire(v), children: Number(v.children) || 0 });
        const hint = () => {
          const v = formValues($('#ef', root)), sal = lireSalaire(v);
          const st = C.payrollSettings(data);
          const c = C.computePayslip(avecSalaire(v), C.saisieDeLaFiche({ primes }, st), st);
          const temps = v.payeAu === 'jour' || v.payeAu === 'heure';
          $('#ef-sal-l', root).textContent = temps ? `Salaire brut d'une ${v.payeAu === 'jour' ? 'journée' : 'heure'}` : 'Salaire brut mensuel';
          $('#ef-hint', root).classList.toggle('au-temps', temps);
          { const b = $('#ef-net-b', root); if (b.classList.contains('en-attente') !== temps) { b.classList.toggle('en-attente', temps); b.disabled = temps; if (temps) { $('#ef-net', root).hidden = true; b.setAttribute('aria-expanded', 'false'); } } }
          $('#ef-hint', root).innerHTML = temps
            ? `<span class="small muted">${sal.taux > 0 ? `Un mois complet (${v.payeAu === 'jour' ? pl(Number(st.workedDays) || 26, 'jour') : `${pct(C.heuresDuMoisDe(st, { ...e, weeklyHours: Number(v.weeklyHours) || 0 }))} heures`}) ferait <b>${C.money(sal.grossSalary, cur)}</b> brut${c.bonuses.length ? ' avant ses primes' : ''} : net d'environ <b>${C.money(c.net, cur)}</b>, coût de <b>${C.money(c.employerCost, cur)}</b>${c.regime ? ` (${h(C.contractLabel(c.contrat).split(' —')[0])} : ${h(C.libelleRegime(c.regime))})` : ''}. ` : ''}Chaque mois, son bulletin compte ses ${v.payeAu === 'jour' ? 'jours' : 'heures'} dans le pointage. Le SMIG n'est pas réglé dans SkanFact : vérifie que ce prix le respecte. <em>À VÉRIFIER\u2060 avec ton comptable.</em></span>`
            : Number(v.grossSalary) > 0
            ? `<span class="small muted">Sur ce brut${c.bonuses.length ? ' et ses primes' : ''} : net d'environ <b>${C.money(c.net, cur)}</b> pour le salarié, coût de <b>${C.money(c.employerCost, cur)}</b> pour l'entreprise${c.regime ? ` — ${h(C.contractLabel(c.contrat).split(' —')[0])} : ${h(C.libelleRegime(c.regime))} (Réglages de la paie)` : ''}. Le SMIG n'est pas réglé dans SkanFact : vérifie que ce brut le respecte. <em>À VÉRIFIER\u2060 avec ton comptable.</em></span>`
            : '<span class="small muted">Saisis le brut mensuel pour voir le net et le coût employeur.</span>';
        };
        // (plateforme) 1.59.0 — les primes de la fiche. Le tableau ne se redessine qu'à l'ajout ou au retrait
        // d'une ligne : pendant la frappe, seule la donnée change (le curseur reste dans sa case, 7.17.0).
        const dessinerPrimes = () => {
          $('#ef-primes', root).innerHTML = primes.length ? `<table class="lines-edit"><tbody>
            ${primes.map((x, i) => `<tr data-i="${i}">
              <td><input type="text" data-p="label" value="${h(x.label || '')}" placeholder="Prime de présence" aria-label="Prime ${i + 1} : libellé"></td>
              <td style="width:110px"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num montant" data-p="amount" value="${h(frChiffre(x.amount || ''))}" placeholder="0,000" aria-label="Prime ${i + 1} : montant du mois (${h(C.normCurrency(company().currency))})"></td>
              <td style="width:110px"><label class="check small" title="Décochée, la ligne sort de la CNSS, de l’impôt, de la TFP et du FOPROLOS. À VÉRIFIER\u2060 avec le comptable : ces assiettes ne se recouvrent pas toujours."><input type="checkbox" data-p="taxable" ${x.taxable !== false ? 'checked' : ''}> imposable</label></td>
              <td style="width:130px"><label class="check small" title="Au prorata des jours payés du mois : 19,5 jours sur 26 en donnent les 19,5 vingt-sixièmes"><input type="checkbox" data-p="parJour" ${x.parJour ? 'checked' : ''}> au jour</label></td>
              <td class="line-tools"><button type="button" class="btn btn-ghost btn-sm" data-px="${i}" aria-label="Retirer la prime ${i + 1}">✕</button></td></tr>`).join('')}
          </tbody></table>` : '<p class="small muted">Aucune prime chaque mois. Une prime de présence, de transport : pose-la ici une fois, chaque bulletin la reprendra.</p>';
          $$('[data-p]', $('#ef-primes', root)).forEach(el => el.oninput = el.onchange = () => {
            const i = Number(el.closest('tr').dataset.i);
            primes[i][el.dataset.p] = el.type === 'checkbox' ? el.checked : (el.type === 'number' || el.dataset.montant !== undefined ? (el.value.trim() === '' ? '' : lireChiffre(el)) : el.value);
            hint();
          });
          $$('[data-px]', $('#ef-primes', root)).forEach(b => b.onclick = () => { primes.splice(Number(b.dataset.px), 1); dessinerPrimes(); hint(); });
        };
        $('#ef-add-prime', root).onclick = () => {
          primes.push({ label: '', amount: '', taxable: true, parJour: true });
          dessinerPrimes();
          const l = $$('#ef-primes [data-p=label]', root).pop(); if (l) l.focus();
        };
        dessinerPrimes();
        const aDesBulletins = !!employee && data.payslips.some(p => p.employeeId === e.id);
        // (1.390.426) Un salaire déjà daté se date encore, même sans bulletin : sinon la fiche disait le nouveau et les mois suivants
        // prenaient l'ancien. Et un taux inchangé n'est pas un changement (l'équivalent d'un mois, lui, suit les heures du contrat).
        const aDater = !!employee && (aDesBulletins || (Array.isArray(e.salaires) && e.salaires.length > 0));
        const salaireChange = v => signeSalaire(lireSalaire(v)) !== signeSalaire(e);
        const suivreBrut = () => { const v = formValues($('#ef', root)); $('#ef-des-l', root).hidden = !(aDater && Number(v.grossSalary) > 0 && salaireChange(v)); $('#ef-eq-l', root).hidden = !equipeADater(v); };
        // Sa toute première équipe vaut depuis toujours : rien n'était dit avant elle. Tant que rien n'est validé ni payé, on règle encore.
        const equipeADater = v => !!employee && v.equipeId !== undefined && (v.equipeId || '') !== (e.equipeId || '') && !!(e.equipeId || (e.equipesDatees || []).length) && C.pointageAServi(data);
        // Passer du mois au jour ou à l'heure convertit le salaire de la fiche ; un montant tapé ici, lui, reste ce qu'on a tapé.
        let salaireTape = false;
        $('[name=grossSalary]', root).addEventListener('input', () => { salaireTape = true; });
        $('[name=payeAu]', root).addEventListener('change', () => {
          const v = formValues($('#ef', root)), st = C.payrollSettings(data), g = $('[name=grossSalary]', root);
          if (salaireTape || !(Number(e.grossSalary) > 0)) return;
          const mois = C.payeAuTemps(e) ? C.equivalentMensuel(st, e) : Number(e.grossSalary), sur = v.payeAu === 'jour' ? Number(st.workedDays) || 26 : v.payeAu === 'heure' ? C.heuresDuMoisDe(st, { ...e, weeklyHours: Number(v.weeklyHours) || 0 }) : 1;
          g.value = C.money(C.payeAuTemps(e) && v.payeAu === e.payeAu ? Number(e.taux) : sur > 0 ? C.round3(mois / sur) : 0, null, 3);
        });
        // (1.248.1) Un n° CNSS ou un RIB déjà sur la fiche d'un autre salarié en poste se dit sous sa case, pendant la frappe
        // (recette du 02/11 : la fiche l'acceptait sans un mot ; la déclaration du trimestre aurait mêlé deux salariés).
        const nuD = x => String(x || '').replace(/[\s-]/g, '');
        const doublon = () => ['cnss', 'iban'].forEach(k => {
          const champ = $(`[name=${k}]`, root); if (!champ) return;
          let note = champ.parentElement.querySelector(`[data-doublon="${k}"]`);
          const val = nuD(champ.value);
          const autre = val.length >= 6 ? (data.employees || []).find(x => x.id !== e.id && x.active !== false && !(x.endDate && x.endDate < C.today()) && nuD(x[k]) === val) : null;
          if (!autre) { if (note) note.remove(); return; }
          if (!note) { note = document.createElement('small'); note.className = 'warn-text'; note.dataset.doublon = k; note.setAttribute('role', 'status'); champ.insertAdjacentElement('afterend', note); }
          note.textContent = `${k === 'cnss' ? 'Ce n° CNSS' : 'Ce RIB'} est déjà sur la fiche ${deNomP(autre.name)} : vérifie avant d'enregistrer.`;
        });
        $('#ef', root).oninput = $('#ef', root).onchange = () => { hint(); suivreBrut(); doublon(); }; hint(); suivreBrut(); doublon();
        // (1.256.0) Net → brut sur la fiche : le net voulu donne le brut, par le calcul des bulletins (sa situation, ses primes).
        let netBrut = 0;
        const netCalc = () => {
          const v = formValues($('#ef', root)), st = C.payrollSettings(data), vise = lireMontant($('#ef-net-v', root).value);
          const r = vise > 0 ? C.brutPourNet({ ...avecSalaire(v), headOfFamily: !!v.headOfFamily }, vise, st, C.saisieDeLaFiche({ primes }, st)) : null;
          netBrut = r ? r.gross : 0;
          $('#ef-net-r', root).textContent = r ? `→ brut de ${C.money(r.gross, cur)}${r.net !== vise ? ` (net exact : ${C.money(r.net, cur)})` : ''}` : '';
          $('#ef-net-ok', root).disabled = !r;
        };
        $('#ef-net-b', root).onclick = () => { const z = $('#ef-net', root); z.hidden = !z.hidden; $('#ef-net-b', root).setAttribute('aria-expanded', String(!z.hidden)); if (!z.hidden) $('#ef-net-v', root).focus(); };
        $('#ef-net-v', root).oninput = netCalc;
        $('#ef-net-ok', root).onclick = () => { if (!netBrut) return; const g = $('[name=grossSalary]', root); g.value = C.money(netBrut, null, 3); g.dispatchEvent(new Event('input', { bubbles: true })); $('#ef-net', root).hidden = true; $('#ef-net-b', root).setAttribute('aria-expanded', 'false'); g.focus(); };
        // Ouverte pour UNE case (celle que le fichier CNSS du trimestre réclame), elle y met le curseur.
        // (plateforme) 1.72.0 — une date est un couple (le champ caché nommé, le champ visible) : le curseur va dans le visible.
        if (opts && opts.focus) {
          const c0 = $(`[name=${opts.focus}]`, root);
          const c = c0 && c0.type === 'hidden' && c0.closest('.datefield') ? $('.d-txt', c0.closest('.datefield')) : c0;
          if (c) c.focus();
        }
        $('#ok', root).onclick = async () => {
          if (enLecture('employees')) return refus('#ef input[name=name]', refusLecture('employees'));
          const v = formValues($('#ef', root));
          if (!v.name.trim()) return refus('#ef input[name=name]', 'Le nom du salarié est obligatoire : il figure sur chaque bulletin.');
          if (!(Number(v.grossSalary) > 0)) return refus($('[name=grossSalary]', root), 'Le salaire brut doit être supérieur à zéro.');
          if (v.endDate && v.hireDate && v.endDate < v.hireDate) return refus($('[name=endDate]', root), 'La sortie ne peut pas précéder l\'embauche.');
          // (1.387.28, issue 16, constat 17) Un CDD sans date de fin passait sans un mot : rien ne préviendrait de son terme. On
          // demande (un CDD en cours de renouvellement existe), une fois : pas à chaque modification d'une fiche déjà ainsi.
          if (v.contract === 'cdd' && !v.endDate && !(employee && employee.contract === 'cdd' && !employee.endDate)
            && !await confirmDialog('Un CDD a une date de fin : sans elle, SkanFact ne te préviendra pas de son terme ni du dernier bulletin qui solde ses congés. Enregistrer sans date de fin ?', 'Enregistrer sans date', undefined, { titre: 'Ce CDD n\'a pas de date de fin' })) return refus($('[name=endDate]', root), 'La date de fin du CDD : celle écrite sur son contrat.');
          // 1.382.2 (issue 10, CABPAIE-10, le jumeau du Cabinet) — « 99 » enfants, une CIN de chiffres qui n'en compte pas huit.
          { const en = String(v.children == null ? '' : v.children).trim(); const ce = $('#ef [name=children]', root);
            if (ce && en && (!/^\d{1,2}$/.test(en) || Number(en) > 20)) return refus(ce, 'Les enfants à charge s\'écrivent en chiffres, de 0 à 20.');
            const ci = String(v.cin || '').replace(/\s/g, ''); const cc = $('#ef [name=cin]', root);
            if (cc && ci && /^\d+$/.test(ci) && ci.length !== 8) return refus(cc, `Une carte d'identité compte huit chiffres : « ${ci} » en compte ${ci.length}. Pour un passeport ou une carte de séjour, écris le numéro avec ses lettres.`);
            // (1.387.37, issue 16, constat 9) « abc » passait pour un CIN : un numéro de pièce d'identité porte des chiffres.
            if (cc && ci && !/\d/.test(ci)) return refus(cc, `« ${ci} » n'est pas un numéro de pièce d'identité : une carte d'identité compte huit chiffres, un passeport porte des lettres et des chiffres.`); }
          // (1.387.37, issue 16, constat 9) 99 999 999 999 DT de brut s'enregistrait sans un mot : au-delà de 50 000 DT par
          // mois, c'est presque toujours un zéro de trop. On demande, on ne refuse pas (un dirigeant peut gagner beaucoup).
          const sal = lireSalaire(v);
          if (sal.payeAu && sal.grossSalary > 10000 && salaireChange(v)
            && !await confirmDialog(`${C.money(sal.taux, cur)} par ${uniteT(sal.payeAu)}, c'est ${C.money(sal.grossSalary, cur)} pour un mois complet : un salaire du mois resté dans la case, ou un zéro de trop ? Il entrera tel quel dans chaque bulletin.`, 'Enregistrer ce salaire', undefined, { titre: 'Ce salaire est très élevé', prudent: true })) return refus($('[name=grossSalary]', root), `Vérifie le salaire brut ${sal.payeAu === 'jour' ? 'd\'une journée' : 'd\'une heure'}.`);
          if (!sal.payeAu && Number(v.grossSalary) > 50000 && C.round3(Number(v.grossSalary)) !== C.round3(Number(e.grossSalary) || 0)
            && !await confirmDialog(`Un salaire brut de ${C.money(Number(v.grossSalary))} par mois, c'est inhabituel : un zéro de trop ? Il entrera tel quel dans chaque bulletin et dans le coût de l'équipe.`, 'Enregistrer ce salaire', undefined, { titre: 'Ce salaire est très élevé', prudent: true })) return refus($('[name=grossSalary]', root), 'Vérifie le salaire brut mensuel.');
          // Ce que le fichier CNSS refuserait se refuse ICI, où l'on peut le corriger (10.14.1) : le
          // découvrir au moment de déclarer, c'est rouvrir la fiche sous l'échéance.
          if (String(v.cnss || '').trim() && !C.lireMatriculeCnss(v.cnss).ok) return refus($('[name=cnss]', root), 'Le matricule CNSS s\'écrit 12345678-90 : huit chiffres au plus, puis la clé sur deux (comme sur la carte d\'assuré).');
          if (String(v.cnssName || '').trim()) { const idc = C.identiteCnss(v.cnssName); if (!idc.ok) return refus($('[name=cnssName]', root), C.motifIdentiteCnss(idc)); }
          if (!employee && licenceBlock('Créer une fiche de salarié', 'paie')) return;
          // (plateforme) 1.59.0 — une ligne vide (ni libellé ni montant) s'en va ; un libellé sans montant se
          // refuse sur sa case : une prime à zéro chaque mois n'est pas une prime.
          const gardees = [];
          for (let i = 0; i < primes.length; i++) {
            const x = primes[i];
            const label = String(x.label || '').trim(), m = Number(x.amount);
            if (!label && !(m > 0)) continue;
            const caseDe = f => $(`#ef-primes tr[data-i="${i}"] [data-p=${f}]`, root);
            if (!(m > 0)) return refus(caseDe('amount'), `La prime « ${label} » n'a pas de montant : saisis ce qu'elle vaut pour un mois plein, ou retire la ligne.`);
            if (C.round3(m) !== m) return refus(caseDe('amount'), 'Un montant se saisit au millime : trois décimales au plus.');
            gardees.push({ label: label || 'Prime', amount: m, taxable: x.taxable !== false, parJour: !!x.parJour });
          }
          if (String(v.email || '').trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v.email).trim())) return refus($('[name=email]', root), 'Cette adresse e-mail n\u2019est pas complète : prenom@exemple.tn.');
          if (v.weeklyHours !== '' && v.weeklyHours != null && !(Number(v.weeklyHours) > 0 && Number(v.weeklyHours) <= 60)) return refus($('[name=weeklyHours]', root), 'Entre 1 et 60 heures par semaine, ou laisse vide pour un temps plein.');
          // (plateforme) 1.229.0 — un brut changé sur un salarié déjà payé a une date d'effet ; l'ancien reste écrit.
          const change = salaireChange(v), dater = aDater && change;
          const desM = String(v.salaireDes || '');
          if (dater && !/^\d{4}-\d{2}$/.test(desM)) return refus($('[name=salaireDes]', root), 'Dis à partir de quel mois vaut le nouveau salaire.');
          const eqDes = equipeADater(v) ? String(v.equipeDes || '') : '', eqId = v.equipeId;
          if (equipeADater(v) && !eqDes) return refus($('#ef-eq-l .d-txt', root), 'Dis à partir de quel jour vaut sa nouvelle équipe.');
          if (dateFigee(eqDes)) return refus($('#ef-eq-l .d-txt', root), dateFigee(eqDes));
          delete v.salaireDes; delete v.payeAu; delete v.equipeDes; delete v.equipeId;
          if (v.weeklyHours === '' || v.weeklyHours == null) delete v.weeklyHours; else v.weeklyHours = Number(v.weeklyHours);
          // (1.330.0) Le RIB s'enregistre sans ses espaces (« 08 123 … 52 ») : sa fin se lisait « ··· 0 52 » sur les bulletins.
          Object.assign(e, v, { iban: String(v.iban || '').replace(/\s+/g, ''), grossSalary: dater ? e.grossSalary : sal.grossSalary, children: Number(v.children) || 0, headOfFamily: !!v.headOfFamily, primes: gardees });
          if (!v.weeklyHours) delete e.weeklyHours;
          if (eqId !== undefined) C.changerEquipe(e, eqId, eqDes);
          if (dater) C.poserSalaire(e, desM, sal, { le: C.today() });
          else {
            if (sal.payeAu) Object.assign(e, { payeAu: sal.payeAu, taux: sal.taux }); else { delete e.payeAu; delete e.taux; }
            // Ses heures ont changé, pas son taux : l'équivalent d'un mois suit, jusque dans son dernier salaire daté.
            const der = (e.salaires || [])[(e.salaires || []).length - 1];
            if (der && sal.payeAu) der.brut = sal.grossSalary;
          }
          // (1.390.103, UXE-10) Le jour où la fiche entre dans SkanFact : la paie n'est pas réclamée avant ce mois-là.
          if (!employee) { if (!e.saisiLe) e.saisiLe = C.today(); data.employees.push(e); }
          save(true); close(); if (done) done(e);
          // (plateforme) 1.230.0 — une augmentation datée d'un mois passé : les bulletins d'après se refont ou se rappellent.
          if (aDesBulletins && dater) rappelApresAugmentation(e, desM, done ? () => done(e) : null);
        };
        if ($('#del-emp', root)) $('#del-emp', root).onclick = async () => {
          if (enLecture('employees')) { toast(refusLecture('employees', 'supprimé'), true); return; }
          const n = data.payslips.filter(p => p.employeeId === e.id).length;
          if (n) return toast(`${pl(n, 'bulletin')} ${n > 1 ? 'existent' : 'existe'} pour ${e.name} : on ne supprime pas un salarié payé. Renseigne sa date de sortie.`, true);
          if (!await confirmDialog(`Supprimer ${e.name} ?`)) return;
          forget('employees', e.id, e.name);
          data.employees = data.employees.filter(x => x.id !== e.id);
          save(true); close(); navigate('#/paie');
        };
      });
  }

  // Établir ou modifier un bulletin. Le calcul est recalculé à chaque frappe et gardé dans le bulletin :
  // un barème changé l'an prochain ne doit pas réécrire un bulletin déjà remis.
  function payslipForm(slip, employee, year, month, done) {
    if (!slip && licenceBlock('Établir un nouveau bulletin', 'paie')) return;
    // (1.379.1, GEST-1) Aucun bulletin neuf pour un mois entièrement hors du contrat, d'où qu'on vienne.
    if (!slip && employee) {
      const ymB = `${year}-${String(month).padStart(2, '0')}`;
      if (employee.hireDate && ymB < employee.hireDate.slice(0, 7)) { toast(`${employee.name || 'Ce salarié'} est entré le ${C.fmtDate(employee.hireDate)} : pas de bulletin pour ${MONTHS_LONG[month - 1]} ${year}.`, true); return; }
      if (employee.endDate && ymB > employee.endDate.slice(0, 7)) { toast(`${employee.name || 'Ce salarié'} est sorti le ${C.fmtDate(employee.endDate)} : pas de bulletin pour ${MONTHS_LONG[month - 1]} ${year}.`, true); return; }
    }
    // (plateforme) 1.235.0 — un bulletin validé par le cabinet ne bouge plus : une correction passe par un mois suivant.
    if (slip && slip.valideLe) { toast('Ce bulletin est validé par ton cabinet : il ne change plus. Une correction passe par une régularisation sur un mois suivant ; demande-la à ton comptable.', true); return; }
    // (1.274.0, audit du 04/11/2026, G05) Payé, il ne change plus non plus (le serveur le refuse).
    if (slip && slip.paidDate) { toast('Ce bulletin est payé : il ne change plus. Ce qui manquait, ou a été payé en trop, passe par « Régulariser sur un mois suivant » (menu ⋯ du bulletin) ; un virement rejeté, par « Annuler le paiement ».', true); return; }
    const emp = employee || employeeById(slip.employeeId);
    const s = C.payrollSettings(data);
    const cur = company().currency;
    const auto = slip ? null : C.payslipInputFor(data, emp, year, month);
    const p = slip || { id: C.uid(), employeeId: emp.id, year, month, ...auto, paidDate: '', accountId: '',
      method: emp.method || 'virement', reference: '', issuedAt: C.today() };
    const bonuses = deepCopy(p.bonuses || []);
    const deductions = deepCopy(p.deductions || []);
    // (1.390.426) Payé au temps : le bulletin demande le NOMBRE (celui du pointage), son brut est ce nombre au taux. Le taux est
    // celui du bulletin, pas celui de la fiche d'aujourd'hui. Touché, le nombre se dit « tapé à la main ».
    const tps0 = p.temps || null, uT = tps0 ? tps0.unite : '', brut0 = p.gross, jours0 = p.workedDays;
    const empT = tps0 ? { ...C.employeAuMois(emp, Number(p.year), Number(p.month)), payeAu: uT, taux: tps0.taux } : null;
    const nomM = MONTHS_LONG[Number(p.month) - 1], leNomM = nomM.charAt(0).toUpperCase() + nomM.slice(1);

    // (1.249.0) Refaite sur deux colonnes (Skander, 02/11 : « regarde ce qui s'affiche, l'UI n'est pas à la hauteur ») : à
    // gauche le mois, ses primes, ses retenues, son paiement ; à droite, collé, ce que ça donne — le net en grand, le détail
    // dessous. Plus de grandes cartes vides ; un bulletin payé le dit, et ne se supprime pas d'ici.
    const dv = C.normCurrency(company().currency);
    modal(`<h2>Bulletin ${deNomP(h(emp.name))} — ${h(MONTHS_LONG[Number(p.month) - 1])} ${h(String(p.year))}</h2>
      ${slip && slip.paidDate ? `<div class="bandeau ambre pa-bandeau pa-ambre bf-paye" id="bf-paye">${lfIc('coche', 16, 2.4)}<span class="txt"><b>Payé le ${C.fmtDate(slip.paidDate)}</b><span>Le changer change ce qui a été versé. Un écart se corrige d'habitude sur un mois suivant : « Régulariser », dans le menu du bulletin.</span></span></div>` : ''}
      <div class="bf-c"><div class="bf-g">
      <form id="bf">
        <fieldset class="bf-s"><legend>Le mois</legend>${tps0 ? `<div class="bf-3">
        <label class="field obligatoire">${lbl(uT === 'heure' ? 'Heures payées' : 'Jours payés', 'pay.tempsNombre')}<input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" id="bf-nombre" value="${tps0.aConfirmer ? '' : h(frChiffre(tps0.nombre))}"></label>
        <label class="field">${lbl(`Une ${uT === 'heure' ? 'heure' : 'journée'} (${h(dv)})`, 'pay.tempsTaux')}<input type="text" class="num" id="bf-taux" value="${h(C.money(tps0.taux, null, 3))}" readonly tabindex="-1"></label>
        <label class="field">${lbl(`Salaire du mois (${h(dv)})`, 'pay.tempsBrut')}<input type="text" class="num" id="bf-brut" value="" readonly tabindex="-1"></label></div>
        <p class="small muted" id="bf-temps" role="status" aria-live="polite"></p>` : `<div class="bf-3">
        ${field(lbl(`Salaire de base (${h(dv)})`, 'pay.gross'), 'gross', C.money(p.gross != null ? p.gross : emp.grossSalary, null, 3), 'text', 'inputmode="decimal" data-montant autocomplete="off" class="num"')}
        ${field(lbl('Jours ouvrables', 'pay.workedDays'), 'workedDays', p.workedDays || 26, 'number', 'step="0.5" min="1" max="31" class="num"')}
        ${field(lbl('Absences non payées', 'pay.absent'), 'absentDays', p.absentDays || 0, 'number', 'step="0.5" min="0" class="num"')}</div>
        ${C.pointageFait(data, emp.id, Number(p.year), Number(p.month)) ? `<p class="small muted" id="bf-pointe">Les absences et les heures sup viennent du pointage ${h(deNomP(MONTHS_LONG[Number(p.month) - 1]))} : corrige-les plutôt dans le pointage, le bulletin suivra.</p>` : ''}
        ${p.prorata ? `<p class="small muted" id="bf-prorata">Brut proratisé — ${h(p.prorata.motif)} : ${pl(p.prorata.jours, 'jour')} sur ${pct(p.prorata.sur)}, pour un brut de ${C.money(p.prorata.brutFiche, cur)} sur la fiche. <em>À VÉRIFIER\u2060 avec ton comptable.</em></p>` : ''}`}
        </fieldset>
      </form>
      <section class="bf-s"><div class="bf-s-t"><b>Primes et indemnités</b> ${info('pay.bonus')}<button type="button" class="btn btn-sm btn-ghost" id="add-bon">${lfIc('croix', 13, 2.4)} Prime</button></div><div id="bf-bon"></div></section>
      <section class="bf-s"><div class="bf-s-t"><b>Retenues</b> ${info('pay.deduction')}<button type="button" class="btn btn-sm btn-ghost" id="add-ded">${lfIc('croix', 13, 2.4)} Retenue</button></div><div id="bf-ded"></div></section>
      <fieldset class="bf-s"><legend>Le paiement</legend><div class="bf-3" id="bf-pay">
        ${dateFieldHtml(lbl('Payé le', 'pay.paid'), 'paidDate', p.paidDate || '', { clearable: true })}
        <label class="field">${lbl('Compte', 'pay.account')}<select name="accountId"><option value="">${data.accounts.length ? '— selon le mode —' : sansCompte()}</option>${data.accounts.map(a => `<option value="${a.id}" ${(p.paidDate ? C.compteTombe(data, p) : p.accountId) === a.id ? 'selected' : ''}>${h(a.name)}</option>`).join('')}</select></label>
        <label class="field">${lbl('Mode', 'pay.slipMethod')}<select name="method">${modesSalaire(p.method).map(([v, l]) => `<option value="${v}" ${p.method === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      </fieldset>
      </div><aside class="bf-d"><div class="bf-resume" id="bf-resume" role="status" aria-live="polite"></div><div id="bf-calc"></div></aside></div>
      <p class="small warn-text" id="bf-refus" role="status" aria-live="polite" hidden></p>
      ${avertValideHtml('bf-valide')}${avertValideHtml('bf-avant')}
      <div class="modal-actions">
        ${slip && !slip.paidDate ? '<button class="btn btn-danger" id="del-slip" style="margin-inline-end:auto">Supprimer</button>' : ''}
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">Enregistrer</button></div>`,
      (root, close) => {
        // (1.357.6) Un salaire payé en espèces sort de la caisse : le compte suit le mode tant qu'on ne l'a pas choisi
        // (`compteSuitLeMode`) ; un bulletin neuf d'un salarié payé en espèces part donc de la caisse. Un bulletin rangé garde
        // le compte qu'il porte.
        { const fB = $('#bf', root), mB = fB && $('[name=method]', fB); if (mB) { const suivreB = compteSuitLeMode(fB, !!slip && !!p.accountId); mB.addEventListener('change', () => suivreB(mB.value)); if (!slip) suivreB(mB.value); } }
        const nombreT = () => { const t = $('#bf-nombre', root).value.trim(); return t === '' ? null : lireMontant(t); };
        const saisieT = () => {
          const n = nombreT();
          if (n != null && !tps0.aConfirmer && C.round3(n) === C.round3(Number(tps0.nombre))) return { gross: brut0, workedDays: jours0, temps: tps0 };
          const i = C.saisieAuTemps(data, empT, Number(p.year), Number(p.month), n == null ? 0 : n);
          return { gross: i.gross, workedDays: i.workedDays, temps: i.temps, anciennete: i.bonuses.find(b => b.anciennete) };
        };
        const input = () => {
          if (tps0) { const i = saisieT(); return { year: p.year, month: p.month, gross: i.gross, workedDays: i.workedDays, absentDays: 0, bonuses, deductions, prorata: null, temps: i.temps }; }
          const v = formValues($('#bf', root));
          return { year: p.year, month: p.month, gross: Number(v.gross) || 0, workedDays: Number(v.workedDays) || 26,
            absentDays: Number(v.absentDays) || 0, bonuses, deductions,
            // (plateforme) 1.62.0 — le prorata d'une entrée ou d'une sortie : l'absence se retire au taux du contrat.
            prorata: p.prorata || null };
        };
        const retapees = new WeakSet();   // (1.390.426) une prime d'ancienneté retapée ne suit plus le nombre de jours
        const drawSmall = (sel, list, kind) => {
          $(sel, root).innerHTML = list.length ? `<table class="lines-edit"><tbody>
            ${list.map((x, i) => `<tr data-i="${i}">
              <td><input type="text" data-f="label" value="${h(x.label || '')}" placeholder="${kind === 'bon' ? 'Prime de rendement' : 'Avance sur salaire'}">${kind === 'bon' && x.parJour ? `<div class="small muted" data-pj="${i}">au jour : ${pct(x.jours)} j payé${sPl(x.jours)} sur ${pct(x.sur)} · ${C.money(x.mensuel, cur)} pour un mois plein</div>` : ''}</td>
              <td style="width:130px"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-f="amount" value="${h(C.money(Number(x.amount) || 0, null, 3))}" aria-label="Montant (${h(C.normCurrency(company().currency))})"></td>
              ${kind === 'bon' ? `<td style="width:110px"><label class="check small" title="Décochée, la ligne sort de la CNSS, de l’impôt, de la TFP et du FOPROLOS. À VÉRIFIER\u2060 avec le comptable : ces assiettes ne se recouvrent pas toujours."><input type="checkbox" data-f="taxable" ${x.taxable !== false ? 'checked' : ''}> imposable</label></td>` : ''}
              <td class="line-tools"><button type="button" class="btn btn-ghost btn-sm" data-x="${i}">✕</button></td></tr>`).join('')}
          </tbody></table>` : `<p class="small muted bf-vide">${kind === 'bon' ? 'Aucune prime ce mois-ci.' : 'Aucune retenue ce mois-ci.'}</p>`;
          $$('[data-f]', $(sel, root)).forEach(el => el.oninput = el.onchange = () => {
            const i = Number(el.closest('tr').dataset.i);
            list[i][el.dataset.f] = el.type === 'checkbox' ? el.checked : el.dataset.montant !== undefined ? lireMontant(el.value) : (el.type === 'number' ? Number(el.value) : el.value);
            // (plateforme) 1.59.0 — un montant retapé à la main n'est plus proratisé : le bulletin ne le prétend plus.
            if (el.dataset.f === 'amount' && list[i].anciennete) retapees.add(list[i]);
            if (el.dataset.f === 'amount' && list[i].parJour) {
              ['parJour', 'mensuel', 'jours', 'sur'].forEach(k => { delete list[i][k]; });
              const n = $(`[data-pj="${i}"]`, $(sel, root)); if (n) n.remove();
            }
            calc();
          });
          $$('[data-x]', $(sel, root)).forEach(b => b.onclick = () => { list.splice(Number(b.dataset.x), 1); drawSmall(sel, list, kind); calc(); });
        };
        // 10.10.0 (C-11) — le moteur de paie est partagé avec le Cabinet, son garde-fou aussi : une
        // absence plus longue que le mois, ou une retenue plus grosse que le salaire, rendait un net
        // NÉGATIF que rien ne refusait. Le bouton s'éteint par la même fonction que le Cabinet, et
        // le motif se lit au-dessus de lui, pendant la frappe (9.4.2, 9.4.5).
        const verdict = () => C.saisiePaieValide(input(), emp, s);
        // (1.305.0) Le mois que le cabinet a validé : chez lui, la paie du mois s'écrit au premier jour encore ouvert (0018). La
        // phrase pendant la saisie, comme une facture ou un achat. Rouvert sans rien changer de ce qui fait ses montants (le
        // brut, les jours, les primes, les retenues), rien ; « Payé le » dans cette période se dit aussi (le salaire versé).
        const empreinteB = () => { const i = input(); return JSON.stringify([C.round3(i.gross), i.workedDays, i.absentDays, i.bonuses.filter(x => C.round3(Number(x.amount) || 0)).map(x => [C.round3(Number(x.amount) || 0), x.taxable !== false]), i.deductions.map(x => C.round3(Number(x.amount) || 0)).filter(Boolean)]); };
        const empreinteB0 = slip ? empreinteB() : null;
        const valideDuBulletin = quandLu => {
          const dB = !slip || empreinteB() !== empreinteB0 ? dateDansLaPeriodeValidee([C.payslipDate(p)], quandLu) : '';
          if (dB) return { d: dB, sujet: 'Ce bulletin', neuve: !slip };
          const paye = formValues($('#bf-pay', root)).paidDate;
          const dP = paye ? dateDansLaPeriodeValidee([paye], quandLu) : '';
          return dP ? { d: dP, sujet: 'Ce paiement', neuve: true } : null;
        };
        brancherAvantDepart($('#bf', root), $('#bf-avant', root), 'ce salaire');
        const majValideB = () => { const x = valideDuBulletin(majValideB); majAvertValide($('#bf-valide', root), x ? x.d : '', x ? x.d : '', { sujet: x ? x.sujet : '', fem: false, neuve: !!(x && x.neuve), geste: 'En l\'enregistrant' }); };
        // D'où vient le nombre : le pointage et ce qu'il compte, ou la main, avec le geste qui reprend ce que le pointage dit.
        const direTemps = () => {
          const n = nombreT(), pt = C.tempsPaye(data, empT, Number(p.year), Number(p.month)), mot = uT === 'heure' ? 'heures' : 'jours', x = pct(pt.nombre);
          $('#bf-brut', root).value = C.money(saisieT().gross, null, 3);
          const egal = n != null && C.round3(n) === pt.nombre, geste = l => ` <button type="button" class="lien" id="bf-reprendre">${l}</button>`;
          const note = $('#bf-temps', root), dit = !pt.pointe ? (n == null ? `${h(leNomM)} n'est pas pointé : tape ses ${mot}. Le calendrier en compte ${x}.${geste(`Mettre ${x}`)}` : `${h(leNomM)} n'est pas pointé : ce nombre est tapé à la main.`)
            : egal ? `Le pointage ${/^[aeiouyéè]/i.test(nomM) ? 'd\'' : 'de '}${h(nomM)} compte ${h(C.direLeDetail(pt))}.`
            : `${slip && !tps0.main && C.round3(n || 0) === C.round3(Number(tps0.nombre)) ? 'Le pointage a changé depuis : il' : 'Tapé à la main : le pointage'} en compte ${x}.${geste('Le reprendre')}`;
          // Redessinée seulement si elle change : quitter la case la redessinait entre l'appui et le relâché, et le geste se perdait.
          if (note.dataset.dit === dit) return;
          note.dataset.dit = dit; note.innerHTML = dit;
          const b = $('#bf-reprendre', root); if (b) b.onclick = () => { const c = $('#bf-nombre', root); c.value = frChiffre(pt.nombre); c.dispatchEvent(new Event('input', { bubbles: true })); c.focus(); };
        };
        const calc = () => {
          majValideB();
          if (tps0) direTemps();
          const v = verdict();
          const refus = $('#bf-refus', root);
          if (refus) { refus.hidden = v.ok; refus.textContent = v.ok ? '' : v.motif; }
          const okBtn = $('#ok', root);
          if (okBtn) { okBtn.disabled = !v.ok; okBtn.title = v.ok ? '' : v.motif; }
          // (1.390.426) Payé au temps et rien de tapé encore : il n'y a pas de net à montrer, et « 0,000 » en serait un faux.
          if (tps0 && nombreT() == null) {
            $('#bf-resume', root).innerHTML = '<span class="bf-net"><small>Net à payer</small><b>—</b></span><span><small>Brut</small><b>—</b></span><span><small>Coût pour l\'entreprise</small><b>—</b></span>';
            $('#bf-calc', root).innerHTML = `<p class="small muted">Le détail se calcule dès que tu tapes ses ${uT === 'heure' ? 'heures' : 'jours'}.</p>`;
            return;
          }
          const c = C.computePayslip(emp, input(), s);
          $('#bf-resume', root).innerHTML = `<span class="bf-net"><small>Net à payer</small><b>${C.money(c.net, cur)}</b></span><span><small>Brut</small><b>${C.money(c.gross, cur)}</b></span><span><small>Coût pour l'entreprise</small><b>${C.money(c.employerCost, cur)}</b></span>`;
          $('#bf-calc', root).innerHTML = `
            <div class="vat-box">
              <div class="vat-line"><span>Salaire brut</span><span class="num">${C.money(c.gross, cur)}</span></div>
              ${c.absenceCut ? `<div class="vat-line sub-line"><span class="muted">dont absence retirée</span><span class="num muted">− ${C.money(c.absenceCut, cur)}</span></div>` : ''}
              <div class="vat-line minus"><span>− CNSS salarié (${pct(c.rates.cnssEmployee)} %)</span><span class="num">${C.money(c.cnssEmployee, cur)}</span></div>
              <div class="vat-line minus"><span>− Impôt sur le revenu ${info('pay.irpp')}</span><span class="num">${C.money(c.irpp, cur)}</span></div>
              ${c.css ? `<div class="vat-line minus"><span>− Contribution sociale de solidarité (${pct(c.rates.solidarity)} %)</span><span class="num">${C.money(c.css, cur)}</span></div>` : ''}
              ${C.phraseCss(c) ? `<div class="vat-line" id="bf-css"><span>Contribution sociale de solidarité</span><span class="small muted">${h(C.phraseCss(c))}</span></div>` : ''}
              ${c.otherDeductions ? `<div class="vat-line minus"><span>− Autres retenues</span><span class="num">${C.money(c.otherDeductions, cur)}</span></div>` : ''}
              <div class="vat-line total ok"><span>Net à payer</span><span class="num">${C.money(c.net, cur)}</span></div>
              <div class="vat-line"><span>Charges patronales ${info('pay.employerCost')}</span><span class="num">${C.money(C.employerChargesOf(c), cur)}</span></div>
              ${c.tfp || c.foprolos ? `<div class="vat-line sub-line"><span class="muted">dont TFP ${C.money(c.tfp, cur)} et FOPROLOS ${C.money(c.foprolos, cur)} ${info('pay.tfp')}</span><span class="num muted"></span></div>` : ''}
              <div class="vat-line"><span><b>Coût pour l'entreprise</b></span><span class="num"><b>${C.money(c.employerCost, cur)}</b></span></div>
            </div>
            <p class="small muted mt">Barème appliqué : CNSS ${pct(c.rates.cnssEmployee)} % salarié / ${pct(c.rates.cnssEmployer)} % employeur, ${c.regime && c.regime.sansIrpp ? 'sans IRPP' : `IRPP progressif sur ${C.money(c.annualTaxable, cur)} imposables à l'année`}. <em>À VÉRIFIER\u2060 avec ton comptable</em> — ces taux se règlent dans les Réglages de la paie.</p>
            ${/* H4 — un taux qui s'écarte du barème sans explication se lit comme une erreur de calcul. */''}
            ${c.regime ? `<p class="small mt" id="bf-regime"><b>${h(C.contractLabel(c.contrat).split(' —')[0])}</b> : ${h(C.libelleRegime(c.regime))} — le régime réglé dans Réglages de la paie → Les contrats aux règles particulières.</p>` : ''}`;
        };
        drawSmall('#bf-bon', bonuses, 'bon'); drawSmall('#bf-ded', deductions, 'ded'); calc();
        $('#add-bon', root).onclick = () => { bonuses.push({ label: '', amount: 0, taxable: true }); drawSmall('#bf-bon', bonuses, 'bon'); calc(); };
        $('#add-ded', root).onclick = () => { deductions.push({ label: '', amount: 0 }); drawSmall('#bf-ded', deductions, 'ded'); calc(); };
        // (plateforme) 1.59.0 — les primes au jour suivent les jours payés : ceux du mois, moins ce que le
        // contrat ne couvre pas (l'entrée, la sortie), moins l'absence non payée.
        const suivreLesJours = () => {
          const v = input(), sur = tps0 ? Number(s.workedDays) || 26 : v.workedDays;
          const hors = p.prorata && !tps0 ? Math.max(0, Number(p.prorata.sur) - Number(p.prorata.jours)) : 0;
          const payes = Math.max(0, C.round3(v.workedDays - hors - v.absentDays));
          let change = false;
          bonuses.forEach(x => {
            if (!x.parJour) return;
            const j = Math.min(sur, payes);
            const m = C.round3(x.mensuel * j / sur);
            if (m !== x.amount || j !== x.jours || sur !== x.sur) { Object.assign(x, { amount: m, jours: j, sur }); change = true; }
          });
          // Payé au temps, son ancienneté est une part de ce qu'il a gagné ce mois-ci : elle suit le nombre.
          const an = tps0 && bonuses.find(x => x.anciennete && !retapees.has(x)), ap = an && saisieT().anciennete;
          if (ap && ap.amount !== an.amount) { an.amount = ap.amount; change = true; }
          if (change) drawSmall('#bf-bon', bonuses, 'bon');
        };
        $('#bf', root).oninput = $('#bf', root).onchange = () => { suivreLesJours(); calc(); };
        if (tps0 && tps0.aConfirmer) $('#bf-nombre', root).focus();
        $('#bf-pay', root).addEventListener('input', majValideB);
        $('#bf-pay', root).addEventListener('change', majValideB);
        const nomDuMois = `${MONTHS_LONG[Number(p.month) - 1]} ${p.year}`;
        $('#ok', root).onclick = () => {
          const v = { ...formValues($('#bf', root)), ...formValues($('#bf-pay', root)) };
          const i = input();
          const juge = verdict();
          if (!juge.ok) return toast(juge.motif, true);
          if (closedBlock(C.payslipDate(p), 'Ce bulletin')) return;
          if (!slip && licenceBlock('Établir un nouveau bulletin', 'paie')) return;
          // Lu AVANT de ranger : `p` est le bulletin rangé lui-même quand on le modifie.
          const dvB = valideDuBulletin();
          Object.assign(p, v, i, { gross: i.gross, computed: C.computePayslip(emp, i, s), issuedAt: p.issuedAt || C.today() });
          // (1.390.394) Payé, il écrit le compte d'où l'argent est sorti ; changer le compte par défaut ne le déplacera pas.
          if (p.paidDate) p.accountId = C.compteAEcrire(data, p.accountId, p.method || 'virement');
          // (plateforme) 1.227.0 — un bulletin changé après ton bon à payer se réapprouve : l'accord portait sur l'ancien.
          if (slip && p.bonAPayerLe) delete p.bonAPayerLe;
          // Un brut retouché à la main n'est plus « proratisé » : le bulletin ne doit pas le prétendre.
          if (p.prorata && C.round3(i.gross) !== C.round3(p.prorata.brut)) p.prorata = null;
          if (!slip) data.payslips.push(p);
          save(true); close();
          if (dvB) direAuComptableApres(dvB.sujet === 'Ce bulletin' ? (slip ? 'Bulletin modifié' : 'Bulletin enregistré') : 'Salaire marqué payé', { fait: slip && dvB.sujet === 'Ce bulletin' ? 'de modifier' : 'd\'enregistrer', fem: false,
            quoi: dvB.sujet === 'Ce bulletin' ? `le bulletin ${siMandat(`${deDit(emp.name)} `)}${deDit(nomDuMois)}, daté du ${C.fmtDate(dvB.d)}${siMandat(` (net ${C.money(p.computed.net, cur)})`)}` : `le paiement du salaire ${siMandat(`${deDit(emp.name)} `)}${deDit(nomDuMois)}, daté du ${C.fmtDate(dvB.d)}${siMandat(` (${C.money(p.computed.net, cur)})`)}` });
          if (done) done(p);
        };
        if ($('#del-slip', root)) $('#del-slip', root).onclick = async () => {
          // (1.305.0) D'un mois que le cabinet a validé : la question le dit, le message après offre de le lui dire.
          await periodeValideeLue();
          const dvSup = dateDansLaPeriodeValidee([C.payslipDate(p)]);
          if (!await confirmDialog(`Supprimer ce bulletin ? S'il a déjà été remis au salarié, mieux vaut le corriger que le faire disparaître.${dvSup ? ` ${phraseAnnulationValidee(dvSup, { sujet: 'Il', fem: false })}` : ''}`)) return;
          if (closedBlock(C.payslipDate(p), 'Ce bulletin')) return;
          forget('payslips', p.id, `${emp.name} ${p.month}/${p.year}`);
          data.payslips = data.payslips.filter(x => x.id !== p.id);
          save(true); close();
          if (dvSup) direAuComptableApres('Bulletin supprimé', { fait: 'de supprimer', fem: false, annule: true, quoi: `le bulletin ${siMandat(`${deDit(emp.name)} `)}${deDit(nomDuMois)}, daté du ${C.fmtDate(dvSup)}` });
          if (done) done(null);
        };
      }, null, { classe: 'pa-bf' });
  }

  // (plateforme) 1.61.0 — le journal de paie du mois (docs/paie.md) : une ligne par bulletin, les colonnes du journal de
  // paie réel, les totaux. Les chiffres sont ceux des bulletins établis.
  function journalDePaieFenetre(year, month) {
    const j = C.journalDePaie(data, year, month);
    const dec = C.decimalsFor(company().currency);
    const montant = v => Math.abs(v) < 0.0005 ? '<span class="muted">—</span>' : C.money(v, null, dec);
    const periode = `${MONTHS_LONG[month - 1]} ${year}`;
    const nom = `Journal_de_paie_${year}-${String(month).padStart(2, '0')}`;
    modal(`<h2>Journal de paie — ${h(periode)} ${info('pay.journal')}</h2>
      <p class="small muted mb">${pl(j.nombre, 'bulletin')}, dans l'ordre du registre du personnel. Les montants sont ceux des bulletins établis ; le total de chaque colonne est la somme de ses lignes. Une ligne s'ouvre sur son bulletin.</p>
      ${(() => { const L = C.missingPayslips(data, year, month); return L.length ? `<div class="warn-box mb" id="jp-manque">${L.length > 1 ? `${L.length} salariés en poste n'ont` : `${h(L[0].name)} n'a`} pas encore de bulletin ${/^[aeiouyéè]/i.test(MONTHS_LONG[month - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[month - 1])}${L.length > 1 ? ` : ${h(L.map(e => e.name).join(', '))} ; le journal ne les compte pas` : ' ; le journal ne compte que les bulletins établis'}.</div>` : ''; })()}
      <div class="scroll-x"><table class="list compact jp-table" id="jp-table"><thead><tr><th>N°</th><th>Salarié</th>
        ${/* Les en-têtes passent à la ligne (pas de `nw`) : sur une seule, ils élargissaient chaque colonne. */''}
        ${C.COLONNES_JOURNAL.map(([, l, court]) => `<th class="r" title="${h(l)}">${h(court)}</th>`).join('')}</tr></thead><tbody>
        ${j.lignes.map(l => `<tr class="clickable" tabindex="0" data-jp="${h(l.employeeId)}" title="Ouvrir le bulletin ${deNomP(h(l.name))}"><td class="nw muted">${l.n ? String(l.n).padStart(4, '0') : ''}</td><td class="nw"><strong>${h(l.name)}</strong></td>
          ${C.COLONNES_JOURNAL.map(([k]) => `<td class="r nw" data-col="${k}">${k === 'jours' ? pct(l[k]) : montant(l[k])}</td>`).join('')}</tr>`).join('')}
        <tr class="total-row" data-jp-total><td colspan="2"><strong>Totaux</strong></td>
          ${C.COLONNES_JOURNAL.map(([k]) => `<td class="r nw" data-col="${k}">${k === 'jours' ? '' : Math.abs(j.totaux[k]) < 0.0005 ? '<span class="muted">—</span>' : `<strong>${C.money(j.totaux[k], null, dec)}</strong>`}</td>`).join('')}</tr>
      </tbody></table></div>
      <p class="small muted jp-legende" id="jp-legende">${C.COLONNES_JOURNAL.filter(([, l, c]) => l !== c && !['Base', 'Brut', 'Indemnités', 'Retenues'].includes(c)).map(([, l, c]) => `<b>${h(c)}</b> ${h(/^[A-Z]{2,}/.test(l) ? l : l.charAt(0).toLowerCase() + l.slice(1))}`).join(' · ')}.</p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Fermer</button><button type="button" class="btn" id="jp-voir">${lfIc('oeil', 15)} Voir le document</button><button type="button" class="btn" id="jp-csv">Exporter en CSV</button><button type="button" class="btn btn-primary" id="jp-pdf">${lfIc('exporter', 15)} Exporter en PDF</button></div>`,
    (root) => {
      // (1.258.0, la maquette O19) Les documents du mois à côté du journal : l'ordre de virement et les reçus en espèces se
      // font dans « Payer les salaires » (ce qui reste à payer), le registre est la liste du personnel.
      const aPayer = C.salairesAPayer(data, year, month).length;
      $('#jp-voir', root).onclick = () => apercuDocument({ titre: `Journal de paie — ${periode}`, html: C.journalDePaieHtml(data, company(), year, month), fichier: nom + '.pdf', imprimer: true,
        docs: [{ label: 'Journal de paie', actif: true },
          { label: 'Ordre de virement', sous: aPayer ? `dans « Payer les salaires » : ${pl(aPayer, 'salaire')} à payer` : 'tous les salaires du mois sont payés', run: () => payerSalairesFenetre(year, month) },
          { label: 'Reçu de salaire en espèces', sous: 'pour qui est payé en espèces, dans « Payer les salaires »', run: () => payerSalairesFenetre(year, month) },
          { label: 'Registre du personnel', sous: 'la liste que l\'inspection du travail peut demander', run: () => { paieState.tab = 'registre'; if (location.hash === '#/paie') render(true); else location.hash = '#/paie'; } }],
        pret: `<b>Prêt</b><span>les montants viennent des ${pl(j.nombre, 'bulletin')}, jamais tapés</span><span>${h(periode)} · le total de chaque colonne est la somme de ses lignes</span>` });
      $('#jp-pdf', root).onclick = async () => {
        try {
          const f = await bridge.exportPdf(C.journalDePaieHtml(data, company(), year, month), nom + '.pdf');
          if (f) toast('PDF enregistré : ' + f.split(/[\\/]/).pop());
        } catch (e) { toast(e.message || 'Export impossible', true); }
      };
      $$('#jp-table tr[data-jp]', root).forEach(tr => { const ouvrir = () => { const x = (data.payslips || []).find(b => b.employeeId === tr.dataset.jp && Number(b.year) === year && Number(b.month) === month); if (x) apercuBulletin(x); }; tr.onclick = ouvrir; tr.onkeydown = ev => { if (ev.key === 'Enter') ouvrir(); }; });
      $('#jp-csv', root).onclick = async () => {
        const f = await bridge.saveText(nom + '.csv', C.toCsv(j.lignes.concat([{ name: 'Total', ...j.totaux, jours: '' }]), C.colonnesCsvJournal()));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
    });
  }

  // (plateforme) 1.74.0 — payer les salaires du mois (docs/paie.md) : les bulletins non payés, cochés ; le jour et le compte
  // du paiement ; ce qui manque se dit avant le geste, avec son bouton ; l'ordre de virement à remettre à la banque ;
  // « Marquer payés » d'un geste, qu'« Annuler » défait. SkanFact ne fait aucun virement. `garde` : ce que la fenêtre
  // tenait (les cases, le jour, le compte), quand elle se rouvre après la fiche d'un salarié ou d'un compte.
  // (plateforme) 1.227.0 — quand le cabinet tient la paie (un choix écrit, valable pour ce mois), un bulletin se paie après
  // le bon à payer de l'entreprise : la fenêtre ne propose que les bulletins approuvés, et dit pourquoi les autres manquent.
  const bapExige = (y, m) => { if (sansCabinetRelie()) return false; const co = company(), ym = `${y}-${String(m).padStart(2, '0')}`; return (co.paieModeDes && ym < co.paieModeDes ? (co.paieModeAvant || '') : (co.paieMode || '')) === 'tenue'; };
  // (1.268.0) Qui fait la paie d'un mois, lu ici aussi par les fenêtres (« seule » : tu la fais, ton cabinet la vérifie).
  const verifieeLe = (y, m) => { if (sansCabinetRelie()) return false; const co = company(), ym = `${y}-${String(m).padStart(2, '0')}`; return (co.paieModeDes && ym < co.paieModeDes ? (co.paieModeAvant || '') : (co.paieMode || '')) === 'seule'; };
  // (1.268.0 ; Skander, 04/11/2026 : 16 § 9, décision 3) En Essentiel, quand le cabinet tient la paie, un congé et une avance
  // se notent : le client lui donne les faits qu'il est seul à connaître (le serveur le vérifie : serveur/abonnement/offre.ts).
  // La lecture seule d'un abonnement retient toujours.
  const tenueCeMois = () => { const t = C.today(); return bapExige(Number(t.slice(0, 4)), Number(t.slice(5, 7))); };
  const faitBloque = what => licenceBlock(what, tenueCeMois() ? null : 'paie');
  // (1.390.388, Y16) Un rôle qui ne lit pas les comptes n'en voit aucun : ils existent, et l'argent sort du compte par défaut.
  // « Aucun compte de banque n'est créé » était faux, et « Créer le compte de ta banque… » finissait sur un refus.
  function comptesCaches() { return (bridge.droitsDossier().cachees || []).includes('accounts'); }
  // (1.390.396, essai de l'agence, Y46) « Aucune retenue sur un fournisseur » se lisait chez qui n'a que la paie : ses achats lui
  // sont cachés, l'état est incomplet, et l'écran l'affirmait complet.
  function achatsCaches() { return (bridge.droitsDossier().cachees || []).includes('purchases'); }
  function sansCompte() { return comptesCaches() ? 'Le compte par défaut de l\'entreprise' : 'Aucun compte créé : la banque'; }
  // Le compte d'un salaire ou d'une avance : payé en espèces, il sort de la caisse, même quand la fenêtre propose la banque.
  const compteSelonLeMode = (mode, choisi) => {
    const comptes = data.accounts || [], caisse = comptes.find(a => a.id === C.comptesDeCaisse(data).especes);
    return mode === 'especes' && caisse && (comptes.find(a => a.id === choisi) || {}).kind !== 'caisse' ? caisse.id : C.compteAEcrire(data, choisi, mode);
  };
  function payerSalairesFenetre(year, month, done, garde) {
    const tous = C.salairesAPayer(data, year, month);
    const lignes = bapExige(year, month) ? tous.filter(l => (payslipById(l.id) || {}).bonAPayerLe) : tous;
    if (!tous.length) { toast('Tous les bulletins du mois sont payés.'); if (done) done(); return; }
    if (!lignes.length) { toast(`${tous.length > 1 ? `Les ${tous.length} bulletins attendent` : 'Le bulletin attend'} ton bon à payer : approuve-${tous.length > 1 ? 'les' : 'le'} d'abord (le bouton en haut de « Le mois »).`, true); if (done) done(); return; }
    const g = garde || {};
    const coches = new Set(g.coches || lignes.map(l => l.id));
    const cur = company().currency;
    const comptes = data.accounts || [];
    // (1.390.394) Le compte proposé est une banque (l'ordre de virement en part), même quand la caisse est le compte par défaut ;
    // un salaire en espèces sort de la caisse, s'il y en a une, et la règle du bas le dit.
    const compteVu = g.accountId || C.compteAEcrire(data, '', 'virement') || (comptes[0] || {}).id || '';
    const laCaisse = comptes.find(a => a.id === C.comptesDeCaisse(data).especes) || null;
    const compteDuSalaire = (l, choisi) => compteSelonLeMode(l.mode, choisi);
    const periode = `${MONTHS_LONG[month - 1]} ${year}`;
    const modeDe = v => (C.PAYMENT_METHODS.find(x => x[0] === v) || [, v])[1];
    const ribNu = l => String(l.rib || '').replace(/\s/g, '');
    const ribDouble = l => l.mode === 'virement' && ribNu(l) && lignes.filter(x => x.mode === 'virement' && ribNu(x) === ribNu(l)).length > 1;
    // (1.256.0) La fenêtre de la maquette (« Payer les salaires ») : les deux champs, le tableau, la règle en bas, et le pied
    // Annuler · Ordre de virement · Reçu (des espèces) · Marquer payés.
    const avanceDe = l => C.round3(((payslipById(l.id) || {}).deductions || []).filter(d => d.advanceId).reduce((a, d) => a + (Number(d.amount) || 0), 0));
    const prenom = n => String(n || '').split(/\s+/)[0];
    const especesL = lignes.filter(l => l.mode === 'especes');
    modal(`<h2>Payer les salaires ${h(window.SkanCompta.deMois(periode))} ${info('pay.payerMois')}</h2>
      <form id="ps" class="grid-2">
        ${dateFieldHtml(lbl('Payés le', 'pay.paid'), 'date', g.date || C.today(), {})}
        <label class="field">${lbl('Depuis le compte', 'pay.account')}<select name="accountId">${comptes.length ? '' : `<option value="">${sansCompte()}</option>`}${comptes.map(a => `<option value="${h(a.id)}" ${compteVu === a.id ? 'selected' : ''}>${h(a.name)}</option>`).join('')}</select></label>
      </form>
      ${/* (plateforme) 1.234.0 — la fenêtre comme sa maquette : « Comment » (le mode, le RIB masqué et contrôlé), le détail
           des virements et des espèces au pied, le montant sur le bouton. */''}
      <div class="scroll-x"><table class="mini lu" id="ps-table"><thead><tr><th style="width:28px"><input type="checkbox" id="ps-tous" aria-label="Tout cocher"></th><th>Salarié</th><th>Comment</th><th class="r">Net à payer</th></tr></thead><tbody>
        ${lignes.map(l => `<tr data-ps="${h(l.id)}"><td><input type="checkbox" data-ps-c="${h(l.id)}" aria-label="Payer ${h(l.name)}" ${coches.has(l.id) ? 'checked' : ''}></td>
          <td><b>${h(l.name)}</b>${avanceDe(l) ? `<small>avance retenue : ${C.money(avanceDe(l), '')}</small>` : ''}</td>
          <td class="ps-comment"><span class="${l.mode === 'virement' ? '' : 'ambre'}">${h(modeDe(l.mode).toLowerCase())}${l.mode === 'especes' ? ', contre reçu' : ''}</span>${l.rib ? `<small class="mono">··· ${h(String(l.rib).replace(/\s/g, '').slice(-4))}${l.manque || ribDouble(l) ? '' : ' · contrôlé'}</small>` : ''}${!l.manque && ribDouble(l) ? '<small class="warn-text">le même RIB qu\'un autre salarié</small>' : ''}${l.manque ? `<small><button type="button" class="montant-lien warn-text small" data-ps-rib="${h(l.employeeId)}">${l.manque === 'rib' ? 'RIB à renseigner' : 'RIB à corriger'}</button></small>` : ''}${l.raison ? `<small class="warn-text">${h(l.raison)}</small>` : ''}</td>
          <td class="r"><b>${C.money(l.net, '')}</b></td></tr>`).join('')}</tbody>
        <tfoot><tr><td></td><td id="ps-compte"></td><td id="ps-detail"></td><td class="r"><span id="ps-total"></span></td></tr></tfoot></table></div>
      ${(() => { const nv = verifieeLe(year, month) ? lignes.filter(l => !(payslipById(l.id) || {}).verifieLe).length : 0;
        // (1.268.0 ; Skander, 04/11/2026 : 16 § 9) Ton cabinet vérifie ta paie : tu peux payer avant sa relecture ; la fenêtre le
        // dit avant le geste, et ce qu'il trouverait se corrige sur le bulletin suivant.
        return nv ? `<div class="bandeau ambre pa-bandeau" id="ps-pas-verifie" role="status">${lfIc('comptable', 18)}<span class="txt"><b>Ton cabinet n'a pas encore vérifié ${nv > 1 ? `${nv} de ces bulletins` : 'un de ces bulletins'}</b><span>Tu peux payer quand même. S'il trouve une erreur, elle se corrige sur le bulletin suivant.</span></span></div>` : ''; })()}
      <div id="ps-avert"></div>
      ${avertValideHtml('ps-valide')}${avertValideHtml('ps-avant')}
      <p class="regle">${lfIc('aide', 13, 2)} SkanFact ne fait aucun virement : l'ordre de virement se remet à ta banque (ou se téléverse sur son site). « Marquer payés » sort l'argent de la trésorerie au jour choisi ; la Banque le reconnaîtra sur ton relevé. Ne saisis pas en plus un mouvement « Salaires » : il compterait deux fois.${especesL.length ? ` Payé en espèces, chacun signe son reçu : ta caisse se justifie par lui.${laCaisse && comptes.length > 1 ? ` Ces espèces sortent de « ${h(laCaisse.name)} », pas de la banque.` : ''}` : ''}</p>
      <div class="modal-actions"><button type="button" class="btn" data-close style="margin-inline-end:auto">Annuler</button><button type="button" class="btn" id="ps-ordre">${lfIc('oeil', 15)} Ordre de virement</button>${especesL.length ? `<button type="button" class="btn" id="ps-recu">${lfIc('oeil', 15)} ${especesL.length > 1 ? 'Reçus des espèces' : `Reçu ${deNomP(h(prenom(especesL[0].name)))}`}</button>` : ''}<button type="button" class="btn btn-primary" id="ps-payer"></button></div>`,
    (root, close) => {
      const choisies = () => lignes.filter(l => $(`[data-ps-c="${l.id}"]`, root).checked);
      const compteChoisi = () => comptes.find(a => a.id === $('[name=accountId]', root).value) || null;
      const tenu = () => ({ coches: choisies().map(l => l.id), date: formValues($('#ps', root)).date, accountId: $('[name=accountId]', root).value });
      // L'ordre porte les lignes cochées payées par virement, au RIB valable ; les autres se disent avant le geste.
      const dansLOrdre = () => choisies().filter(l => l.mode === 'virement' && !l.manque);
      const maj = () => {
        const ch = choisies();
        $('#ps-tous', root).checked = ch.length === lignes.length;
        $('#ps-tous', root).indeterminate = ch.length > 0 && ch.length < lignes.length;
        $('#ps-compte', root).textContent = `${pl(ch.length, 'salaire')} sur ${lignes.length}`;
        const totalCh = C.money(C.round3(ch.reduce((s, l) => s + l.net, 0)), cur);
        $('#ps-total', root).textContent = totalCh;
        const vir = ch.filter(l => l.mode === 'virement'), aut = ch.filter(l => l.mode !== 'virement'), som = L => C.money(C.round3(L.reduce((s, l) => s + l.net, 0)), '');
        $('#ps-detail', root).textContent = [vir.length ? `${pl(vir.length, 'virement')} ${som(vir)}` : '', aut.length ? `${aut.length > 1 ? 'autres' : modeDe(aut[0].mode).toLowerCase()} ${som(aut)}` : ''].filter(Boolean).join(' · ');
        $('#ps-payer', root).innerHTML = `${lfIc('coche', 15, 2.4)} ${ch.length ? `Marquer payé${ch.length > 1 ? 's' : ''} · ${h(totalCh)}` : 'Marquer payés'}`;
        const compte = compteChoisi();
        // Tous ceux que l'ordre ne peut pas porter, cochés ou non (la phrase reste vraie) : cocher ou décocher une ligne ne
        // change rien à la hauteur de la fenêtre, et ne pousse pas ses boutons sous le curseur (vu à la souris).
        const horsOrdre = lignes.filter(l => l.mode !== 'virement' || l.manque);
        const motifs = [];
        // L'ordre dit qui l'envoie : sans le nom de la société, il ne vaut rien pour la banque (vu à la souris).
        const sansNom = !String(company().name || '').trim();
        if (sansNom) motifs.push(`<div class="ctrl-geste" id="ps-societe"><span>Le nom de ta société n'est pas sur ta fiche : l'ordre de virement ne dirait pas qui l'envoie.</span><button type="button" class="btn btn-sm" id="ps-societe-go">Renseigner ta fiche…</button></div>`);
        // (plateforme) 1.80.0 — chaque salarié au RIB manquant a son bouton, nommé (le seul bouton du cadre ouvrait le compte).
        if (horsOrdre.length) motifs.push(`<div class="ctrl-geste" id="ps-hors"><span>L'ordre de virement ne portera pas ${horsOrdre.map(l => `<b>${h(l.name)}</b> (${l.mode !== 'virement' ? h(modeDe(l.mode).toLowerCase()) : l.manque === 'rib' ? 'RIB à renseigner' : 'RIB à corriger'})`).join(', ')}.</span>${horsOrdre.filter(l => l.mode === 'virement' && l.manque).map(l => `<button type="button" class="btn btn-sm" data-ps-rib-cadre="${h(l.employeeId)}">${l.manque === 'rib' ? 'Renseigner' : 'Corriger'} le RIB ${deNomP(h(l.name))}…</button>`).join('')}</div>`);
        // (1.248.0) Deux salariés au même RIB : l'ordre enverrait deux salaires sur un seul compte (recette du 02/11 : chaque
        // ligne disait « contrôlé », le contrôle ne lisait que la clé du RIB).
        const parRib = {};
        lignes.filter(l => l.mode === 'virement' && l.rib && !l.manque).forEach(l => { const r = String(l.rib).replace(/\s/g, ''); (parRib[r] = parRib[r] || []).push(l); });
        Object.values(parRib).filter(l => l.length > 1).forEach(l => motifs.push(`<div class="ctrl-geste" data-ps-double><span>${l.map(x => `<b>${h(x.name)}</b>`).join(', ')} ont le même RIB (··· ${h(String(l[0].rib).replace(/\s/g, '').slice(-4))}) : vérifie leurs fiches avant de remettre l'ordre.</span></div>`));
        // (1.248.0) Sans compte de trésorerie, « — compte par défaut — » ne disait rien : on dit ce qui manque, et le bouton.
        if (!comptes.length && comptesCaches()) motifs.push('<div class="ctrl-geste" id="ps-comptes-caches"><span>L\'argent sortira du compte par défaut de l\'entreprise : ton rôle ne montre pas ses comptes. L\'ordre de virement ne dira pas quel compte débiter : complète-le à la main.</span></div>');
        else if (!comptes.length) motifs.push(`<div class="ctrl-geste" id="ps-sans-compte"><span>Aucun compte de banque n'est créé : l'ordre ne dira pas quel compte débiter, et la trésorerie ne saura pas d'où sort l'argent.</span><button type="button" class="btn btn-sm" id="ps-creer-compte">Créer le compte de ta banque…</button></div>`);
        if (compte && compte.kind === 'caisse') motifs.push(`<div class="ctrl-geste" id="ps-caisse"><span>« ${h(compte.name)} » est une caisse : un ordre de virement se donne à une banque.</span></div>`);
        else if (compte && !String(compte.rib || '').trim()) motifs.push(`<div class="ctrl-geste" id="ps-compte-rib"><span>Le compte « ${h(compte.name)} » n'a pas de RIB : l'ordre ne dira pas quel compte débiter.</span><button type="button" class="btn btn-sm" id="ps-compte-go">Renseigner le RIB du compte…</button></div>`);
        $('#ps-avert', root).innerHTML = motifs.length ? `<div class="warn-box">${motifs.join('')}</div>` : '';
        const so = $('#ps-societe-go', root);
        if (so) so.onclick = () => { close(); allerParametres('entreprise', 'p-identite:name'); };
        // Le bouton du cadre fait le geste de la pastille du tableau (la fiche du salarié, puis la fenêtre comme on l'a laissée).
        $$('[data-ps-rib-cadre]', root).forEach(b => { b.onclick = () => { const p = $$('[data-ps-rib]', root).find(x => x.dataset.psRib === b.dataset.psRibCadre); if (p) p.click(); }; });
        const cc = $('#ps-creer-compte', root);
        if (cc) cc.onclick = () => { const t = tenu(); close(); accountForm(null, () => payerSalairesFenetre(year, month, done, t)); };
        const go = $('#ps-compte-go', root);
        if (go) go.onclick = () => { const t = tenu(); close(); accountForm(compte, () => payerSalairesFenetre(year, month, done, t), null, { focus: 'rib' }); };
        const ordre = $('#ps-ordre', root);
        const pourquoi = !dansLOrdre().length ? 'Aucune ligne cochée n\'est payée par virement à un RIB valable.' : compte && compte.kind === 'caisse' ? 'Un ordre de virement se donne à une banque.' : sansNom ? 'Le nom de ta société manque : l\'ordre ne dirait pas qui l\'envoie.' : '';
        ordre.disabled = !!pourquoi; ordre.title = pourquoi;
        $('#ps-payer', root).disabled = !ch.length;
      };
      // (1.305.0) Payés à une date de la période que le cabinet a validée : la phrase pendant la saisie de la date.
      brancherAvantDepart($('#ps', root), $('#ps-avant', root), 'ce paiement');
      const majValidePs = () => { const d = formValues($('#ps', root)).date; majAvertValide($('#ps-valide', root), d ? dateDansLaPeriodeValidee([d], majValidePs) : '', d, { sujet: 'Ce paiement', fem: false, neuve: true, geste: 'En le marquant payé' }); };
      $('#ps', root).addEventListener('input', majValidePs);
      $('#ps', root).addEventListener('change', majValidePs);
      majValidePs();
      $$('[data-ps-c]', root).forEach(c => { c.onchange = maj; });
      $('#ps-tous', root).onchange = e => { $$('[data-ps-c]', root).forEach(c => { c.checked = e.target.checked; }); maj(); };
      $('[name=accountId]', root).onchange = maj;
      // Le RIB d'un salarié se renseigne sur sa fiche, sur la case ; enregistrée, la fenêtre revient comme on l'a laissée.
      $$('[data-ps-rib]', root).forEach(b => { b.onclick = () => {
        const emp = employeeById(b.dataset.psRib); if (!emp) return;
        const t = tenu(); close();
        employeeForm(emp, () => payerSalairesFenetre(year, month, done, t), { focus: 'iban' });
      }; });
      // (plateforme) 1.223.0 — l'ordre de virement s'ouvre en aperçu : la lettre elle-même, puis « Exporter en PDF ».
      $('#ps-ordre', root).onclick = () => {
        const compte = compteChoisi() || {};
        const L = dansLOrdre();
        const html = C.ordreDeVirementHtml(company(), { year, month, date: formValues($('#ps', root)).date || C.today(),
          compte: { bank: compte.bank || company().bank || '', rib: compte.rib || company().rib || '' },
          lignes: L.map(l => ({ name: l.name, rib: l.rib, net: l.net })) });
        apercuDocument({ titre: `Ordre de virement · salaires ${deNomP(MONTHS_LONG[month - 1])} ${year}`, html,
          fichier: `Ordre_de_virement_salaires_${year}-${String(month).padStart(2, '0')}.pdf`,
          cote: `<div class="pa-doc-i"><b>${pl(L.length, 'bénéficiaire')}</b><span>les salariés cochés, payés par virement à un RIB valable</span></div>
            <div class="pa-doc-i"><b>À VÉRIFIER\u2060</b><span>certaines banques demandent leur propre formulaire, ou un fichier.</span></div>` });
      };
      // Le reçu de chaque salarié payé en espèces (coché), à faire signer : l'aperçu, puis « Exporter en PDF ».
      if ($('#ps-recu', root)) $('#ps-recu', root).onclick = () => {
        const L = choisies().filter(l => l.mode === 'especes');
        if (!L.length) { toast('Coche au moins un salarié payé en espèces : son reçu se prépare pour lui.', true); return; }
        const html = C.recuSalaireEspecesHtml(company(), { year, month, date: formValues($('#ps', root)).date || C.today(),
          lignes: L.map(l => { const e = employeeById(l.employeeId) || {}; return { name: l.name, cin: e.cin || '', poste: e.position || '', net: l.net }; }) });
        apercuDocument({ titre: `${L.length > 1 ? 'Reçus' : 'Reçu'} de salaire en espèces · ${MONTHS_LONG[month - 1]} ${year}`, html,
          fichier: `Recu_salaire_especes_${year}-${String(month).padStart(2, '0')}.pdf`,
          cote: `<div class="pa-doc-i"><b>${pl(L.length, 'reçu')}</b><span>un par salarié payé en espèces, à faire signer le jour du paiement</span></div>
            <div class="pa-doc-i"><b>À VÉRIFIER\u2060</b><span>la durée de conservation du reçu, avec ton comptable.</span></div>` });
      };
      $('#ps-payer', root).onclick = async () => {
        const v = formValues($('#ps', root));
        if (!v.date) return refus($('[name=date]', root), 'Le jour du paiement est obligatoire.');
        if (closedBlock(v.date, 'Ce paiement de salaires')) return;
        // (1.387.25, issue 16, constat 4) Des salaires d'octobre notés payés le 05/09 passaient sans un mot : un salaire se paie
        // à la fin de son mois ou après. Avant le mois, ou dans le futur, on demande (une avance existe) ; on ne refuse pas.
        const debutMois = `${year}-${String(month).padStart(2, '0')}-01`;
        const bizarre = v.date < debutMois ? `est avant le mois payé (${MONTHS_LONG[month - 1]} ${year})` : v.date > C.today() ? 'est dans le futur' : '';
        if (bizarre && !await confirmDialog(`Le ${C.fmtDate(v.date)} ${bizarre}. Un salaire se note payé le jour où l'argent part : à la fin du mois, ou après. Noter quand même ce jour-là ?`, 'Noter ce jour-là', undefined, { titre: 'Ce jour de paiement surprend' })) return;
        const ids = choisies().map(l => l.id);
        if (!ids.length) return;
        const avant = ids.map(id => { const x = data.payslips.find(p => p.id === id); return { id, paidDate: x.paidDate || '', accountId: x.accountId || '' }; });
        const dvPs = dateDansLaPeriodeValidee([v.date]);
        ids.forEach(id => { const x = data.payslips.find(p => p.id === id); x.paidDate = v.date; x.accountId = compteDuSalaire(lignes.find(l => l.id === id) || {}, v.accountId); });
        save(true); close(); if (done) done();
        // (1.390.285, essai B n° 106) Tous les salaires du mois payés : la demande du cabinet qui les attendait est répondue.
        const tousPayes = (data.payslips || []).filter(x => Number(x.year) === Number(year) && Number(x.month) === Number(month)).every(x => x.paidDate);
        if (tousPayes && bridge.repondreDemandeSalaires) void bridge.repondreDemandeSalaires(MONTHS_LONG[month - 1], `Bonjour, les salaires ${window.SkanCompta.deMois(periode)} sont payés depuis le ${C.fmtDate(v.date)}.`); // le message d'« Annuler » reste à l'écran
        // (1.305.0) Dans la période validée : le message qui offre de le dire au comptable (le paiement se défait depuis le menu
        // de chaque bulletin, « Annuler le paiement »).
        if (dvPs) { direAuComptableApres(`${pl(ids.length, 'salaire')} ${window.SkanCompta.deMois(periode)} ${ids.length > 1 ? 'marqués payés' : 'marqué payé'}`, { fait: 'd\'enregistrer', fem: false,
          quoi: `le paiement des salaires ${window.SkanCompta.deMois(periode)}, daté du ${C.fmtDate(dvPs)} (${pl(ids.length, 'salarié')}, ${C.money(C.round3(lignes.filter(l => ids.includes(l.id)).reduce((s2, l) => s2 + l.net, 0)), cur)})` }); return; }
        toastUndo(`${pl(ids.length, 'salaire')} ${window.SkanCompta.deMois(periode)} ${ids.length > 1 ? 'marqués payés' : 'marqué payé'} le ${C.fmtDate(v.date)}`, () => {
          avant.forEach(a => { const x = data.payslips.find(p => p.id === a.id); if (x) { x.paidDate = a.paidDate; x.accountId = a.accountId; } });
          save(true); if (done) done();
        });
      };
      maj();
    });
  }

  // (1.249.0) Cliquer un bulletin l'ouvre ICI, en lecture (Skander, 02/11 : un clic ouvrait le formulaire, même payé) : ce qu'il
  // dit, la page elle-même, et les gestes qui lui vont — le modifier tant qu'il n'est pas payé, le régulariser sinon.
  // (1.256.0) Le bulletin « en grand » de la maquette : qui paie, qui est payé, la période, ce qu'il gagne, ce qui est retenu,
  // ce que paie l'entreprise, depuis janvier ; « Le document » ouvre l'A4 (l'aperçu fidèle, puis le PDF).
  function apercuBulletin(slip, done) {
    const emp = employeeById(slip.employeeId) || {}, v = C.payslipsOf(data, slip.year, slip.month).find(x => x.id === slip.id) || slip;
    const cur = company().currency, c = v.c || slip.computed || {}, co = company(), st = C.payrollSettings(data);
    const f = n => C.money(Number(n) || 0, ''), pc = n => String(C.round3(Number(n) || 0)).replace('.', ',');
    const y = Number(slip.year), m = Number(slip.month), mo = MONTHS_LONG[m - 1];
    const fin = C.addDays(`${y}-${String(m).padStart(2, '0')}-01`, C.daysInMonth(y, m) - 1);
    const l = (t, val, sous, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${t}${sous ? `<small>${sous}</small>` : ''}</td><td class="r">${val}</td></tr>`;
    const statut = v.valideLe ? `<span class="statut ok">validé par ton cabinet</span>` : v.paidDate ? `<span class="statut ok">payé le ${C.fmtDate(v.paidDate)}</span>` : correctionEnAttenteB(v) ? '<span class="statut alerte">à corriger</span>' : '<span class="statut">établi</span>';
    const sit = `${emp.headOfFamily ? 'chef de famille' : 'pas chef de famille'}${Number(emp.children) ? ` · ${pl(Number(emp.children), 'enfant')}` : ''}`;
    const base = Number(c.baseGross) || 0, total = Number(st.workedDays) || 26;
    const ytd = (data.payslips || []).filter(p => p.employeeId === slip.employeeId && Number(p.year) === y && Number(p.month) <= m)
      .reduce((a, p) => { const k = p.computed || {}; return { n: a.n + 1, gross: C.round3(a.gross + (k.gross || 0)), ret: C.round3(a.ret + (k.cnssEmployee || 0) + (k.irpp || 0) + (k.css || 0)), net: C.round3(a.net + (k.net || 0)) }; }, { n: 0, gross: 0, ret: 0, net: 0 });
    const cg = (() => { try { /* (1.387.51, constat 24) les congés acquis à la fin du mois du bulletin, pas au jour où on le relit */ const finM = new Date(Date.UTC(y, Number(slip.month), 0)).toISOString().slice(0, 10); return C.leaveBalance(data, slip.employeeId, y, finM < C.today() ? finM : C.today()); } catch (_) { return null; } })();
    const mode = (v.method || emp.method) === 'especes' ? 'espèces, contre reçu' : `virement${emp.iban ? `, ··· ${h(String(emp.iban).replace(/\s/g, '').slice(-4))}` : ''}`;
    const gestes = [];
    if (!v.paidDate && !v.valideLe) gestes.push(`<button type="button" class="btn" id="bg-mod">${lfIc('modifier', 15)} Modifier ses lignes…</button>`);
    if (v.paidDate) gestes.push(`<button type="button" class="btn" id="bg-reg" title="Un bulletin payé ne change plus : ce qui manquait se met sur un mois suivant">Régulariser…</button>`);
    modal(`<h2>${h(emp.name || v.employeeName || '')} · bulletin ${/^[aeiouyéè]/i.test(mo) ? 'd\'' : 'de '}${h(mo)} ${y} ${statut}</h2>
      <div class="bul-t"><div><b>${h(co.name || '')}</b><span>${co.matricule ? `MF ${h(co.matricule)}` : 'matricule fiscal <a href="#" class="ambre" data-bg-fiche="matricule">à renseigner</a>'} · CNSS employeur ${co.cnss ? h(co.cnss) : '<a href="#" class="ambre" data-bg-fiche="cnss">à renseigner</a>'}</span><span>accident du travail : ${pc((c.rates || {}).accidentRate)} % (le taux de ton dossier)</span></div>
        <div><b>${h(emp.name || '')}</b><span>${h(emp.position || 'poste à saisir')}${emp.categorie ? ` · ${h(emp.categorie)}` : ''}</span><span>${emp.cin ? `CIN ${h(emp.cin)}` : 'CIN à saisir'} · n° CNSS ${emp.cnss ? h(emp.cnss) : '<b class="ambre">à demander</b>'}</span><span>${h(String(C.contractLabel(emp.contract || 'cdi')).split(' —')[0])}${emp.hireDate ? ` · depuis ${C.fmtDate(emp.hireDate)}` : ''} · ${h(sit)}</span></div>
        <div><span>Période</span><b>du 01/${String(m).padStart(2, '0')} au ${C.fmtDate(fin)} · ${v.temps ? `${pct(v.temps.nombre)} ${uniteT(v.temps.unite, v.temps.nombre)} payé${v.temps.unite === 'heure' ? 'e' : ''}${sPl(v.temps.nombre)}` : `${pct(Number(v.workedDays) || Number(c.workedDays) || 0)} jours payés sur ${total}`}</b></div><div><span>${v.paidDate ? 'Payé le' : 'Paiement'}</span><b>${v.paidDate ? `${C.fmtDate(v.paidDate)} · ` : 'pas encore payé · '}${mode}</b></div></div>
      <div class="bul-2"><table class="mini lu"><thead><tr><th>Ce qu'il gagne</th><th class="r"></th></tr></thead><tbody>${v.temps ? l('Salaire', f(base), h(`${C.direLeTemps(v.temps, f)}${v.temps.detail ? ` : ${C.direLeDetail(v.temps)}` : ', tapé à la main'}`)) : l('Salaire de base', f(base))}${Number(c.absenceCut) ? l(`Absence (${nbJours(Number(c.absentDays) || 0)} sans solde)`, `− ${f(Math.abs(Number(c.absenceCut)))}`) : ''}${(c.bonuses || []).map(b => l(h(b.label || 'Prime'), f(b.amount), b.taxable === false ? 'non imposable' : '')).join('')}</tbody><tfoot><tr><td>Brut</td><td class="r">${f(c.gross)}</td></tr></tfoot></table>
        <table class="mini lu"><thead><tr><th>Ce qui est retenu</th><th class="r"></th></tr></thead><tbody>${l('CNSS, sa part', `− ${f(c.cnssEmployee)}`, `${pc((c.rates || {}).cnssEmployee)} % de ${f(c.cnssBase)}, le brut cotisable`)}${l('<i>Salaire imposable</i>', `<i>${f(c.afterCnss)}</i>`, 'brut moins CNSS ; frais professionnels et déductions de famille appliqués par le barème')}${l('Impôt sur le revenu (IRPP)', `− ${f(c.irpp)}`, `barème de l'année · ${h(sit)}`)}${Number(c.css) ? l('Contribution sociale de solidarité', `− ${f(c.css)}`, `${pc((c.rates || {}).solidarity)} %`) : C.phraseCss(c) ? l('Contribution sociale de solidarité', f(0), h(C.phraseCss(c))) : ''}${(c.deductions || []).map(d => l(h(d.label || 'Retenue'), `− ${f(d.amount)}`)).join('')}</tbody><tfoot><tr><td>Net à payer</td><td class="r">${montantU(Number(c.net) || 0, cur)}</td></tr></tfoot></table></div>
      <div class="bul-2"><table class="mini lu"><thead><tr><th>Ce que paie l'entreprise</th><th class="r"></th></tr></thead><tbody>${l('CNSS, sa part', f(c.cnssEmployer), `${pc((c.rates || {}).cnssEmployer)} % de ${f(c.cnssBase)}, le brut cotisable`)}${l('Accident du travail', f(c.accident), `${pc((c.rates || {}).accidentRate)} %`)}${l('TFP · FOPROLOS', f(C.round3((Number(c.tfp) || 0) + (Number(c.foprolos) || 0))), `${pc((c.rates || {}).tfpRate)} % · ${pc((c.rates || {}).foprolosRate)} %`)}</tbody><tfoot><tr><td>Coût total</td><td class="r">${montantU(Number(c.employerCost) || 0, cur)}</td></tr></tfoot></table>
        <table class="mini lu"><thead><tr><th>Depuis janvier</th><th class="r"></th></tr></thead><tbody>${l('Brut', f(ytd.gross), pl(ytd.n, 'mois', 'mois'))}${l('CNSS et impôt retenus', f(ytd.ret))}${l('Net des bulletins', f(ytd.net))}${cg ? l('Congés', `${pct(cg.remaining)} j restants`, `${pct(cg.acquired)} acquis, ${pct(cg.taken)} pris`) : ''}</tbody></table></div>
      <p class="regle">${lfIc('coche', 13, 2.4)} Calculé avec les taux de tes réglages et le pointage du mois. À garder sans limite de durée ; <em>À VÉRIFIER\u2060 avec ton comptable : les taux de tes réglages (CNSS, impôt) et les mentions obligatoires du bulletin.</em></p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Fermer</button><button type="button" class="btn" id="bg-doc">${lfIc('oeil', 15)} Le document</button>${gestes.join('')}</div>`, (root, fermer) => {
      $('#bg-doc', root).onclick = () => documentBulletin(slip, done);
      if ($('#bg-mod', root)) $('#bg-mod', root).onclick = () => { fermer(); payslipForm(payslipById(slip.id) || slip, emp, slip.year, slip.month, done); };
      if ($('#bg-reg', root)) $('#bg-reg', root).onclick = () => { fermer(); regularisationFenetre(payslipById(slip.id) || slip, done); };
      // Le bulletin s'ouvre aussi par-dessus « Remettre le bulletin » : partir vers la fiche referme TOUTE la pile (sinon la
      // fenêtre du dessous restait posée sur les Paramètres) ; une fenêtre qui pose sa question garde la main.
      $$('[data-bg-fiche]', root).forEach(a => a.onclick = ev => {
        ev.preventDefault(); fermer();
        [...document.querySelectorAll('#modal-root .modal-bg')].reverse().forEach(l => { const x = l.querySelector('[data-close]'); if (x) x.click(); });
        if (document.querySelector('#modal-root .modal')) return;
        allerParametres('entreprise', 'p-identite:' + a.dataset.bgFiche);
      });
    }, null, { classe: 'pa-bul' });
  }
  // (1.355.2) Un nombre de jours peut être décimal (un demi-jour) : « 1,5 jour », « 2 jours » — jamais « jour(s) ».
  function nbJours(n) { return `${String(n).replace('.', ',')} jour${Math.abs(n) >= 2 ? 's' : ''}`; }
  function correctionEnAttenteB(x) { return !!(x && x.correction && !x.correction.reponse && !x.paidDate); }
  // L'A4 du bulletin (« Le document ») : l'aperçu fidèle, puis le PDF.
  function documentBulletin(slip, done) {
    const emp = employeeById(slip.employeeId) || {}, v = C.payslipsOf(data, slip.year, slip.month).find(x => x.id === slip.id) || slip;
    const safe = s2 => String(s2).replace(/[^\w\-àâäéèêëïîôöùûüç ]/gi, '').trim().replace(/\s+/g, '_');
    const cur = company().currency, c = v.c || slip.computed || {};
    const ligne = (t, m, cls) => `<div class="vat-line${cls ? ' ' + cls : ''}"><span>${t}</span><span class="num">${C.money(Number(m) || 0, cur)}</span></div>`;
    const brut = Number(c.gross) || 0, net = Number(c.net) || 0;
    const gestes = [];
    if (!v.paidDate && !v.valideLe) gestes.push({ id: 'ad-mod', label: `${lfIc('modifier', 15)} Modifier le bulletin`, run: () => payslipForm(payslipById(slip.id) || slip, emp, slip.year, slip.month, done) });
    if (v.paidDate) gestes.push({ id: 'ad-reg', label: 'Régulariser…', run: () => regularisationFenetre(payslipById(slip.id) || slip, done) });
    // (1.258.0, la maquette O18) « Pour » : le bulletin du même mois d'un autre salarié ; les documents du salarié à côté de
    // son bulletin (chacun ouvre sa fenêtre) ; « Prêt » dit d'où viennent les montants ; « Le remettre » quand il est payé.
    const prenom = String(emp.name || '').split(' ')[0] || emp.name || '';
    const duMois = C.payslipsOf(data, slip.year, slip.month).slice().sort((a, b) => (a.employeeName || '').localeCompare(b.employeeName || '', 'fr'));
    const hr = (k, sous) => ({ label: C.hrDocLabel(k), sous, run: () => hrDocForm(emp, done, k) });
    const pied = v.paidDate && !v.remisLe ? [{ id: 'ad-remettre', label: `${lfIc('envoi', 15)} Le remettre à ${h(prenom)}`, run: async () => {
      const b = payslipById(slip.id); if (!b) return;
      b.remisLe = C.today(); save(true); if (done) done();
      await exportPayslip(b);
      toastUndo(`Bulletin remis à ${prenom} aujourd'hui`, () => { const x = payslipById(slip.id); if (x) delete x.remisLe; save(true); if (done) done(); });
    } }] : [];
    apercuDocument({ titre: `${emp.name || 'Bulletin'} · bulletin ${deNomP(MONTHS_LONG[slip.month - 1])} ${slip.year}`, html: C.payslipHtml(slip, data, company()),
      fichier: `Bulletin_${safe(emp.name)}_${slip.year}-${String(slip.month).padStart(2, '0')}.pdf`, gestes, pied, imprimer: true,
      pour: { liste: duMois.map(x => ({ id: x.id, name: x.employeeName || '' })), id: slip.id, choisir: id => { const x = payslipById(id); if (x) documentBulletin(x, done); } },
      docs: [{ label: 'Bulletin de paie', actif: true }, hr('attestation'), hr('salaire'), hr('annuelle'),
        hr('contrat', 'pour une arrivée'), hr('avenant', 'quand quelque chose change, ou un CDD qu\'on renouvelle'), hr('essai', 'pendant une période d\'essai'), hr('certificat', 'au départ'), hr('solde', 'au départ')],
      pret: `<b>Prêt</b><span>les montants viennent du bulletin ; il ne se modifie pas ici</span><span>${h(MONTHS_LONG[slip.month - 1])} ${slip.year}${v.issuedAt ? `, établi le ${h(C.fmtDate(v.issuedAt))}` : ''}${v.remisLe ? `, remis le ${h(C.fmtDate(v.remisLe))}` : ''} · rangé dans les documents ${deNomP(h(prenom))}</span>`,
      cote: `<div class="bf-resume ad-resume"><span class="bf-net"><small>Net ${v.paidDate ? 'versé' : 'à payer'}</small><b>${C.money(net, cur)}</b></span><span><small>Brut</small><b>${C.money(brut, cur)}</b></span><span><small>Coût pour l'entreprise</small><b>${C.money(Number(c.employerCost) || 0, cur)}</b></span></div>
        <div class="vat-box">${ligne('Salaire brut', brut)}${ligne('− CNSS salarié', c.cnssEmployee, 'minus')}${ligne('− Impôt sur le revenu', c.irpp, 'minus')}${c.css ? ligne('− Solidarité', c.css, 'minus') : ''}${c.otherDeductions ? ligne('− Autres retenues', c.otherDeductions, 'minus') : ''}${ligne('Net', net, 'total ok')}</div>
        <div class="pa-doc-i"><b>${v.paidDate ? 'Payé' : 'Établi'}</b><span>${v.paidDate ? `le ${C.fmtDate(v.paidDate)}` : 'pas encore payé'}${v.remisLe ? ` · remis le ${C.fmtDate(v.remisLe)}` : ''}${v.valideLe ? ` · validé par ton cabinet le ${C.fmtDate(v.valideLe)}` : ''}</span></div>
        <div class="pa-doc-i"><b>À VÉRIFIER\u2060</b><span>les mentions obligatoires du bulletin, avec ton comptable. À garder sans limite de durée.</span></div>` });
  }

  async function exportPayslip(slip) {
    const emp = employeeById(slip.employeeId) || {};
    const html = C.payslipHtml(slip, data, company());
    const safe = s2 => String(s2).replace(/[^\w\-àâäéèêëïîôöùûüç ]/gi, '').trim().replace(/\s+/g, '_');
    const name = `Bulletin_${safe(emp.name)}_${slip.year}-${String(slip.month).padStart(2, '0')}.pdf`;
    try {
      const f = await bridge.exportPdf(html, name);
      if (f) toast('PDF enregistré : ' + f.split(/[\\/]/).pop());
    } catch (e) { toast(e.message || 'Export impossible', true); }
  }

  // On ouvre sur le MOIS ÉCOULÉ, pas sur le mois en cours : c'est celui dont les bulletins sont à
  // établir, et c'est lui que le panneau « À faire » réclame.
  const lastMonth = C.addMonths(C.today().slice(0, 7) + '-01', -1, 1);
  // ---------- congés, absences, avances et documents (5.1.0) ----------
  // 10.12.0 — la fenêtre annonçait le solde AVANT la demande (« 0 jour »), jamais celui d'après :
  // on découvrait « −3 » en rouge dans les compteurs, une fois l'absence enregistrée. Un
  // avertissement se lit avant le geste (9.4.2). Et quand on modifie une absence déjà comptée, le
  // solde du moteur l'inclut déjà : « avant » la lui rend, sinon elle serait retranchée deux fois.
  function soldeApresConge(restant, jours, deja, v) {
    const dejaCompte = deja && deja.kind === 'conges' && (deja.from || '').slice(0, 4) === (v.from || '').slice(0, 4)
      ? C.workingDays(deja.from, deja.to, C.payrollSettings(data).offDays) : 0;
    const avant = restant + dejaCompte, apres = avant - jours;
    const j = n => `${pct(n)} jour${sPl(n)}`;
    // (1.257.0) Le solde en petit tableau, comme la maquette : avant, ce congé, après.
    return `</span><table class="mini lu lf-solde" id="lf-solde" aria-label="Solde de congés"><tbody>
        <tr><td>Son solde avant</td><td class="r">${j(avant)}</td></tr><tr><td>Ce congé</td><td class="r">− ${j(jours)}</td></tr>
        <tr><td><b>Son solde après</b></td><td class="r"><b class="${apres < 0 ? 'warn-text' : ''}">${j(apres)}</b></td></tr></tbody></table><span class="small lf-note">`
      + (apres < 0 ? `<span class="warn-text">Il prendrait ${j(-apres)} de plus qu'il n'en a acquis : ce n'est pas interdit, mais il faut le savoir.</span>` : '');
  }

  // (1.388.84, CE2-06) Les jours de repos se règlent (offDays) : la phrase les nomme, elle ne dit plus « dimanches » à une
  // entreprise fermée le samedi et le dimanche.
  const NOMS_JOURS = ['dimanches', 'lundis', 'mardis', 'mercredis', 'jeudis', 'vendredis', 'samedis'];
  function joursDeRepos() {
    const off = C.payrollSettings(data).offDays, l = (Array.isArray(off) ? off : [0]).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(i => NOMS_JOURS[i]).filter(Boolean);
    return !l.length ? '' : l.length === 1 ? l[0] : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`;
  }
  // (1.355.1) Ce que l'absence fait, en un tableau de la MÊME hauteur que le solde d'un congé : changer la nature ne fait plus
  // rapetisser la fenêtre (le bouton remontait de 82 px sous la souris), et une absence non payée dit combien elle retient.
  function effetAbsence(emp, jours, paid, v, bal) {
    const j = n => `${pct(n)} jour${sPl(n)}`;
    const t = (a, b, c) => `</span><table class="mini lu lf-solde" id="lf-solde" aria-label="Ce que l'absence change"><tbody>
        <tr><td>${a[0]}</td><td class="r">${a[1]}</td></tr><tr><td>${b[0]}</td><td class="r">${b[1]}</td></tr>
        <tr><td><b>${c[0]}</b></td><td class="r"><b>${c[1]}</b></td></tr></tbody></table><span class="small lf-note">`;
    if (!paid && emp) {
      const y = Number((v.from || C.today()).slice(0, 4)), m = Number((v.from || C.today()).slice(5, 7)), cur = company().currency;
      // (1.390.113, revue du 30/11, SOCIAL-6) Le brut du mois est celui de SON bulletin quand il existe (2 250 sur le
      // bulletin, 1 850 sur la fiche) ; et un bulletin déjà payé ne change pas : le tableau ne dit plus « Son brut après ».
      const bul = (data.payslips || []).find(p => p.employeeId === emp.id && Number(p.year) === y && Number(p.month) === m);
      const tenu = bulletinTenuDe(emp.id, v.from), auT = auTempsLe(emp, y, m);
      const brut = (bul && bul.computed && Number(bul.computed.gross)) || C.brutDuMois(emp, y, m) || Number(emp.grossSalary) || 0;
      // (1.388.84, CE2-05) Le bulletin répartit une absence mois par mois (leaveDaysInMonth) : l'annonce aussi. Une absence à
      // cheval sur deux mois ne retire du brut du premier que SES jours, et dit que le reste ira sur le mois suivant.
      const ici = v.to ? C.leaveDaysInMonth({ from: v.from, to: v.to }, y, m, C.payrollSettings(data).offDays) : jours, reste = Math.max(0, jours - ici);
      const retenu = C.round3((auT ? prixDuJour(emp, y, m) : brut / (Number(C.payrollSettings(data).workedDays) || 26)) * ici);
      // Le reste se dit DANS la ligne : une phrase de plus sous le tableau pousserait « Poser l'absence » sous le curseur.
      if (tenu) return t([`Son bulletin ${deNomP(MONTHS_LONG[m - 1])} ${y}`, tenu.paidDate ? 'déjà payé' : 'déjà arrêté'], [`${j(ici)} non payé${sPl(ici)}${reste ? ` · ${j(reste)} le mois suivant` : ''}`, `− ${C.money(retenu, cur)}`], ['À régulariser sur un prochain bulletin', `− ${C.money(retenu, cur)}`]);
      // (1.390.426) Payé au temps, rien ne se retire d'un brut : ces jours ne se comptent pas dans son mois.
      if (auT) return t(['Une de ses journées', C.money(prixDuJour(emp, y, m), cur)], [`${j(ici)} pas payé${sPl(ici)}${reste ? ` · ${j(reste)} le mois suivant` : ''}`, `− ${C.money(retenu, cur)}`], ['Comptés dans son bulletin', '0 jour']);
      return t(['Son brut du mois', C.money(brut, cur)], [`${j(ici)} non payé${sPl(ici)}${reste ? ` · ${j(reste)} le mois suivant` : ''}`, `− ${C.money(retenu, cur)}`], ['Son brut après', C.money(C.round3(brut - retenu), cur)]);
    }
    if (bal) return t(['Son solde de congés', j(bal.remaining)], ['Cette absence', 'n\'y touche pas'], ['Son solde après', j(bal.remaining)]);
    return '';
  }
  // (1.388.59 ; issue 20, SOCIAL-6) Une absence non payée sur un mois dont le bulletin est déjà payé, validé ou clôturé ne
  // retire rien : ce bulletin ne se refait pas. On le dit avant de la poser et dans les listes (« pas retenue : à
  // régulariser »), comme au Cabinet (CABPAIE-1), au lieu d'annoncer « retirée du salaire ».
  function bulletinTenuDe(empId, from) {
    const y = Number(String(from || '').slice(0, 4)), m = Number(String(from || '').slice(5, 7));
    if (!empId || !y || !m) return null;
    const b = (data.payslips || []).find(p => p.employeeId === empId && Number(p.year) === y && Number(p.month) === m);
    return b && (b.paidDate || b.valideLe || C.isClosedDate(data, C.payslipDate(b))) ? b : null;
  }
  // (1.390.113, revue du 30/11, SOCIAL-6) Une absence posée, changée ou retirée refait le bulletin ÉTABLI et encore ouvert
  // de ses mois (pas payé, pas validé, pas clôturé) : octobre restait à 1 850 pendant que la liste disait « retirée du
  // salaire ». Un bulletin payé ne bouge pas : sa fenêtre le dit (à régulariser).
  // Le nombre de jours ou d'heures d'un bulletin payé au temps, refait depuis le pointage à son taux, avec les lignes qui en
  // viennent (heures sup, retards, nuit, ancienneté) ; celles tapées à la main restent. Rend faux quand rien ne change.
  function refaireAuTemps(p, f) {
    if (!f || !f.temps || f.temps.unite !== p.temps.unite) return false;
    const posee = b => b.hs || b.retard || b.nuit || b.anciennete, sur = Number(C.payrollSettings(data).workedDays) || 26, j = Math.min(sur, Number(f.workedDays) || 0);
    const etat = () => JSON.stringify([p.gross, p.workedDays, p.temps, p.bonuses]), avant = etat();
    p.gross = C.brutAuTemps(p.temps.taux, f.temps.nombre); p.workedDays = f.workedDays; p.absentDays = 0; p.temps = { ...f.temps, taux: p.temps.taux };
    p.bonuses = (p.bonuses || []).filter(b => !posee(b)).map(b => (b.parJour ? { ...b, amount: C.round3(Number(b.mensuel) * j / sur), jours: j, sur } : b)).concat((f.bonuses || []).filter(posee));
    return etat() !== avant;
  }
  function refaireBulletinsAbsence(empIds, plages) {
    const mois = new Set();
    plages.filter(p => p && p.from).forEach(p => {
      let m = String(p.from).slice(0, 7);
      const fin = String(p.to || p.from).slice(0, 7);
      for (let k = 0; m <= fin && k < 24; k++) { mois.add(m); const [yy, mm] = m.split('-').map(Number); m = mm === 12 ? `${yy + 1}-01` : `${yy}-${String(mm + 1).padStart(2, '0')}`; }
    });
    const refaits = [];
    [...new Set(empIds.filter(Boolean))].forEach(id => {
      const emp = employeeById(id);
      if (!emp) return;
      (data.payslips || []).filter(p => p.employeeId === id && mois.has(`${p.year}-${String(p.month).padStart(2, '0')}`)
        && !p.paidDate && !p.valideLe && !C.isClosedDate(data, C.payslipDate(p))).forEach(p => {
        const f = C.payslipInputFor(data, emp, Number(p.year), Number(p.month));
        // (1.390.426) Payé au temps, l'absence change le nombre de jours ou d'heures ; un nombre tapé à la main reste.
        if (p.temps) { if (p.temps.main || !refaireAuTemps(p, f)) return; }
        else if (Number(p.absentDays || 0) === Number(f.absentDays || 0)) return;
        else p.absentDays = f.absentDays;
        recalculerBulletin(p, emp);
        refaits.push(p);
      });
    });
    return refaits;
  }
  const ditRefaits = r => (r.length ? ` Son bulletin ${deNomP(r.map(p => `${MONTHS_LONG[Number(p.month) - 1]} ${p.year}`).join(' et '))} est refait avec cette absence.` : '');
  const effetNonPayee = l => (bulletinTenuDe(l.employeeId, l.from) ? '<span class="warn-text" data-lv-regul>pas retenue : à régulariser</span>'
    : `<span class="warn-text">${auTempsLe(employeeById(l.employeeId), String(l.from).slice(0, 4), String(l.from).slice(5, 7)) ? 'pas payée' : 'retirée du salaire'}</span>`);
  const libellePoser = k => (k === 'conges' ? 'Poser le congé' : k === 'maladie' ? 'Poser l\'arrêt maladie' : 'Poser l\'absence');

  function leaveForm(leave, employeeId, done, jour, demande) {
    if (!leave && faitBloque('Créer une absence')) return;
    const emps = data.employees.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    if (!emps.length) return toast('Crée d\'abord la fiche d\'un salarié.', true);
    const l = leave || { id: C.uid(), employeeId: employeeId || emps[0].id, kind: 'conges',
      from: jour || C.today(), to: jour || C.today(), paid: null, note: '' };
    modal(`<h2>${leave ? 'Modifier l\'absence' : 'Un congé ou une absence'}</h2>
      <form id="lf" class="grid-2">
        <div class="field span-2 obligatoire">${lbl('Salarié', 'hr.leaveEmployee')}
          ${combo({ name: 'employeeId', value: l.employeeId, items: emps.map(e => ({ v: e.id, label: e.name, sub: e.position || '', text: e.name })), placeholder: '— Choisir —', search: 'Rechercher un salarié…' })}
        </div>
        <label class="field">${lbl('Nature', 'hr.leaveKind')}<select name="kind">${C.LEAVE_KINDS.map(([v, lab, paid]) => `<option value="${v}" ${l.kind === v ? 'selected' : ''}>${lab}${paid ? '' : ' (non payée)'}</option>`).join('')}</select></label>
        <label class="field">${lbl('Effet sur le salaire', 'hr.paid')}<select name="paid">
          <option value="">selon la nature</option><option value="1" ${l.paid === true ? 'selected' : ''}>payée</option><option value="0" ${l.paid === false ? 'selected' : ''}>non payée</option></select></label>
        ${dateFieldHtml(lbl('Du', 'hr.leaveDates'), 'from', l.from, { obligatoire: true })}
        ${dateFieldHtml(lbl('Au', 'hr.leaveDates'), 'to', l.to, { obligatoire: true })}
        <label class="field span-2">${lbl('Motif', 'hr.leaveNote')}<input type="text" name="note" value="${h(l.note || '')}" placeholder="Certificat médical, congé annuel…"></label>
        ${/* (plateforme) 1.231.0 — l'ARRÊT MALADIE a ses papiers (docs/revue-paie.md, M7) : le certificat reçu, la déclaration à
             la CNSS. Qui paie ces jours dépend de la convention : « Effet sur le salaire » le dit, rien n'est inventé. */''}
        <fieldset class="span-2 pa-maladie" id="lf-maladie" ${l.kind === 'maladie' ? '' : 'hidden'}><legend>L'arrêt maladie</legend>
          <div class="grid-2">${dateFieldHtml(lbl('Certificat médical reçu le', 'hr.certificat'), 'certificatLe', l.certificatLe || '', { clearable: true })}
          ${dateFieldHtml(lbl('Envoyé à la CNSS le', 'hr.cnssMaladie'), 'cnssLe', l.cnssLe || '', { clearable: true })}</div>
          ${/* (1.249.0) Le certificat lui-même se joint ici (Skander, 02/11 : « il manque pouvoir joindre le certificat médical ») : il
                se garde dix ans, se retrouve dans les documents du salarié, et sa date de réception se pose seule. */''}
          <div class="lf-pj" id="lf-pj"></div>
          <p class="small muted">« Payée » : l'entreprise maintient son salaire. « Non payée » : ces jours se retirent du brut, et c'est la CNSS qui l'indemnise sur le certificat. <em>À VÉRIFIER\u2060 avec ton comptable : ce que prévoit ta convention collective, les jours de carence, et le délai pour transmettre le certificat à la CNSS.</em></p>
        </fieldset>
        ${/* (plateforme) 1.226.0 — une demande du salarié : écrite, elle ne compte nulle part avant d'être acceptée. */''}
        <label class="check span-2 lf-demande"><input type="checkbox" name="demande" ${l.statut === 'demande' || demande ? 'checked' : ''}><span><b>C'est une demande du salarié, pas encore acceptée</b><small class="muted">Elle ne touche ni son solde ni son salaire avant ta réponse.</small></span></label>
        <div class="span-2 annonce-stable" id="lf-hint"></div>
      </form>
      <div class="modal-actions">
        ${leave ? '<button class="btn btn-danger" id="del-lv" style="margin-inline-end:auto">Supprimer</button>' : ''}
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">${leave ? 'Enregistrer' : `${lfIc('coche', 15, 2.4)} ${libellePoser(l.kind)}`}</button></div>`,
      (root, close) => {
        bindCombo($('[data-combo=employeeId]', root), { items: emps.map(e => ({ v: e.id, label: e.name, text: e.name })), placeholder: '— Choisir —' });
        const hint = () => {
          const v = formValues($('#lf', root));
          const days = C.workingDays(v.from, v.to, C.payrollSettings(data).offDays);
          const paid = C.congePaye(data, { ...v, paid: v.paid === '' ? null : v.paid === '1' });
          const auT = v.from && auTempsLe(employeeById(v.employeeId), v.from.slice(0, 4), v.from.slice(5, 7));
          const bal = v.employeeId ? C.leaveBalance(data, v.employeeId, Number((v.from || C.today()).slice(0, 4))) : null;
          $('#lf-hint', root).innerHTML = `<span class="small ${days ? 'muted' : 'warn-text'}">`
            + (days ? `<b>${pct(days)} jour${sPl(days)} ouvrable${sPl(days)}</b>${joursDeRepos() ? `, ${joursDeRepos()} exclus` : ', tous les jours de la semaine comptés'}. ` : 'Aucun jour ouvrable dans cette période — vérifie les dates. ')
            + (paid ? auT ? 'Payée : ces jours se comptent dans son salaire du mois.' : 'Payée : le salaire du mois n\'est pas réduit.' : (b => b ? `Non payée, mais son bulletin ${h(deNomP(`${MONTHS_LONG[Number(b.month) - 1]} ${b.year}`))} est déjà ${b.paidDate ? 'payé' : b.valideLe ? 'validé par ton cabinet' : 'dans une période clôturée'} : il ne change pas. La retenue est à régulariser sur un prochain bulletin (une retenue « Absence du … »). ` : auT ? `Pas payée : il est payé à ${auT.payeAu === 'heure' ? 'l\'heure' : 'la journée'}, ces jours ne se comptent pas${v.kind === 'maladie' && v.paid === '' ? ' (le réglage « Un arrêt maladie est payé », ou « Effet sur le salaire » ci-dessus, le change)' : ''}.` : 'Non payée : retenue sur le brut du mois.')(bulletinTenuDe(v.employeeId, v.from)))
            // (1.390.48) Sans jour ouvrable, rien ne se retranche : un tableau « Ce congé − 0 jour » n'apprend rien, et la
            // fenêtre changeait de hauteur en passant d'un congé à une absence (un dimanche, le jour proposé).
            + (!days ? '' : bal && v.kind === 'conges' ? soldeApresConge(bal.remaining, days, leave, v) : effetAbsence(employeeById(v.employeeId), days, paid, v, bal))
            + '</span>'
            + (() => { const r = v.employeeId ? manqueEquipe(v.employeeId, v.from, v.to) : null; return r ? `<span class="small warn-text lf-min" role="status">${lfIc('alerte', 13, 2)} ${h(manqueDit(r))} Tu peux le poser quand même.</span>` : ''; })();
        };
        $('#lf', root).oninput = $('#lf', root).onchange = () => {
          const k = formValues($('#lf', root)).kind;
          $('#lf-maladie', root).hidden = k !== 'maladie';
          if (!leave) $('#ok', root).innerHTML = `${lfIc('coche', 15, 2.4)} ${libellePoser(k)}`;
          hint();
        }; hint();
        const pjL = deepCopy(l.attachments || []);
        const dessinerPj = () => {
          $('#lf-pj', root).innerHTML = `${pjL.map(a => `<span class="lf-pj-f">${lfIc('piece', 14)}<b>${h(a.name || a.file)}</b><button type="button" class="btn btn-ghost btn-sm" data-lf-voir="${h(a.file)}">Ouvrir</button><button type="button" class="btn btn-ghost btn-sm" data-lf-x="${h(a.file)}" aria-label="Retirer ${h(a.name || a.file)}">✕</button></span>`).join('')}
            <button type="button" class="btn btn-sm" id="lf-pj-add">${lfIc('depot', 15)} ${pjL.length ? 'Joindre un autre fichier' : 'Joindre le certificat (photo ou PDF)'}</button>`;
          $('#lf-pj-add', root).onclick = async () => {
            try { const added = await bridge.addAttachments(l.id); if (added && added.length) { pjL.push(...added); dessinerPj(); } } catch (err) { toast(plainError(err), true); }
          };
          $$('[data-lf-voir]', root).forEach(b => b.onclick = () => { const a = pjL.find(x => x.file === b.dataset.lfVoir); if (a) ouvrirJustificatif(l.id, a, {}); });
          $$('[data-lf-x]', root).forEach(b => b.onclick = () => { const i = pjL.findIndex(x => x.file === b.dataset.lfX); if (i >= 0) { pjL.splice(i, 1); dessinerPj(); } });
        };
        dessinerPj();
        $('#ok', root).onclick = () => {
          const v = formValues($('#lf', root));
          const champ = n => $(`#lf [name=${n}]`, root);
          if (!v.employeeId) return refus($('[data-combo=employeeId] .combo-btn', root), 'Choisis le salarié.');
          if (!v.from) return refus(champ('from'), 'Indique le premier jour de l\'absence.');
          if (!v.to) return refus(champ('to'), 'Indique le dernier jour de l\'absence.');
          if (v.to < v.from) return refus(champ('to'), `La fin ne peut pas précéder le début (${C.fmtDate(v.from)}).`);
          // (plateforme) 1.70.0 — hors du contrat du salarié, une absence ne se pose sur aucun pointage ni aucun bulletin, mais
          // entamait son compteur : refusée, avec la date qui la borne (la règle de la fenêtre du Cabinet).
          const salarieLf = employeeById(v.employeeId) || {};
          if (salarieLf.hireDate && v.from < salarieLf.hireDate) return refus(champ('from'), `L'entrée ${deNomP(salarieLf.name)} est le ${C.fmtDate(salarieLf.hireDate)} : une absence ne commence pas avant.`);
          if (salarieLf.endDate && v.to > salarieLf.endDate) return refus(champ('to'), `La sortie ${deNomP(salarieLf.name)} est le ${C.fmtDate(salarieLf.endDate)} : une absence ne finit pas après.`);
          if (closedBlock([l.from, l.to, v.from, v.to], 'Cette absence')) return;
          if (!leave && faitBloque('Créer une absence')) return;
          const statut = v.demande ? 'demande' : (l.statut === 'demande' ? 'accepte' : l.statut);
          delete v.demande;
          if (v.kind !== 'maladie') { delete v.certificatLe; delete v.cnssLe; delete l.certificatLe; delete l.cnssLe; }
          else { if (!v.certificatLe) { delete v.certificatLe; delete l.certificatLe; } if (!v.cnssLe) { delete v.cnssLe; delete l.cnssLe; } }
          if (v.kind === 'maladie' && pjL.length && !v.certificatLe) v.certificatLe = C.today();
          const avantLv = leave ? { from: l.from, to: l.to, employeeId: l.employeeId } : null;
          Object.assign(l, v, { paid: v.paid === '' ? null : v.paid === '1' });
          if (v.kind === 'maladie' && pjL.length) l.attachments = pjL; else delete l.attachments;
          if (statut) l.statut = statut; else delete l.statut;
          if (statut === 'demande' && !l.demandeLe) l.demandeLe = C.today();
          if (!leave) data.leaves.push(l);
          const refaitsLv = refaireBulletinsAbsence([l.employeeId, avantLv && avantLv.employeeId], [avantLv, l]);
          save(true); close(); if (done) done(l);
          if (refaitsLv.length) toast(ditRefaits(refaitsLv).trim());
        };
        if ($('#del-lv', root)) $('#del-lv', root).onclick = async () => {
          if (!await confirmDialog('Supprimer cette absence ? Un bulletin déjà payé ou validé ne changera pas ; un bulletin encore ouvert se refait.')) return;
          if (closedBlock([l.from, l.to], 'Cette absence')) return;
          forget('leaves', l.id, C.leaveKindLabel(l.kind));
          data.leaves = data.leaves.filter(x => x.id !== l.id);
          const refaitsDel = refaireBulletinsAbsence([l.employeeId], [l]);
          save(true); close(); if (done) done();
          if (refaitsDel.length) toast(ditRefaits(refaitsDel).replace('avec cette absence', 'sans cette absence').trim());
        };
      });
  }

  // (1.390.414) L'avance de quinzaine : toute l'équipe dans une fenêtre. En face de chaque nom, ce qu'il a déjà gagné ce mois
  // (`C.gagneAuJour`, une estimation) ; une case vide ne lui donne rien. Chaque montant devient une avance ordinaire, retenue
  // en une fois sur son bulletin. Ce qu'une ligne a à dire (trop, déjà avancé, bulletin fait) tient dans une place réservée :
  // taper un montant ne pousse rien sous le curseur.
  function avanceEquipeFenetre(done) {
    if (faitBloque('Créer une avance sur salaire')) return;
    const cur = company().currency, comptes = data.accounts || [];
    let lignes = C.gagneAuJour(data, C.today());
    if (!lignes.length) { toast('Aucun salarié n\'est en poste aujourd\'hui.', true); return; }
    const compteVu = C.compteAEcrire(data, '', 'virement') || (comptes[0] || {}).id || '';
    const modeDe = v => (C.PAYMENT_METHODS.find(x => x[0] === v) || [, v])[1];
    const rond = n => C.money(n, cur, 0);
    const ecrit = n => frChiffre(n, C.decimalsFor(C.normCurrency(cur)));
    // Ce qui est tapé, par salarié : le texte de la case, et si c'est à la main (« Proposer à chacun » n'y touche plus).
    const saisis = new Map();
    const enEspeces = lignes.some(l => l.mode === 'especes');
    const comment = l => `<small class="${l.mode === 'virement' ? '' : 'ambre-t'}">${h(modeDe(l.mode).toLowerCase())}${l.mode === 'especes' ? ', contre reçu' : ''}${l.rib && !l.manque ? ` <span class="mono ae-rib">··· ${h(l.rib.replace(/\s/g, '').slice(-4))}</span>` : ''}</small>${l.manque ? `<small><button type="button" class="montant-lien warn-text small" data-ae-rib="${h(l.id)}">${l.manque === 'rib' ? 'RIB à renseigner' : 'RIB à corriger'}</button></small>` : ''}`;
    const rangee = l => `<tr data-ae="${h(l.id)}"><td><b>${h(l.name)}</b>${comment(l)}</td>
      <td class="r ae-g"><b data-ae-gagne></b><small data-ae-dit></small><small data-ae-deja></small></td>
      <td class="r"><input class="num montant" inputmode="decimal" data-montant autocomplete="off" data-ae-m aria-label="Avance pour ${h(l.name)}" value="${h((saisis.get(l.id) || {}).texte || '')}"></td></tr>`;
    modal(`<h2>L'avance de l'équipe ${info('hr.avanceEquipe')}</h2>
      <form id="ae" class="grid-2" onsubmit="return false">
        ${dateFieldHtml(lbl('Versée le', 'hr.advanceDate'), 'date', C.today(), { obligatoire: true })}
        <label class="field">${lbl('Depuis le compte', 'pay.account')}<select name="accountId">${comptes.length ? '' : `<option value="">${sansCompte()}</option>`}${comptes.map(a => `<option value="${h(a.id)}" ${compteVu === a.id ? 'selected' : ''}>${h(a.name)}</option>`).join('')}</select></label>
      </form>
      <div class="ae-pour" role="group" aria-label="Proposer le même calcul à chacun"><span>Proposer à chacun</span>
        <button type="button" class="btn btn-sm" id="ae-moitie">La moitié de ce qu'il a gagné</button><span>ou</span>
        <input id="ae-meme" class="num montant" inputmode="decimal" data-montant autocomplete="off" aria-label="Le même montant pour chacun" placeholder="200"><button type="button" class="btn btn-sm" id="ae-meme-go">Le même montant</button></div>
      <div class="scroll-x"><table class="mini lu" id="ae-table"><thead><tr><th>Salarié</th><th class="r" id="ae-au"></th><th class="r">Avance (${h(C.normCurrency(cur))})</th></tr></thead><tbody>${lignes.map(rangee).join('')}</tbody>
        <tfoot><tr><td><span id="ae-compte"></span><small id="ae-detail"></small></td><td class="r" colspan="2"><span id="ae-total"></span></td></tr></tfoot></table></div>
      <div class="ae-papiers"><button type="button" class="btn btn-sm" id="ae-ordre">${lfIc('oeil', 15)} Ordre de virement</button>${enEspeces ? `<button type="button" class="btn btn-sm" id="ae-recu">${lfIc('oeil', 15)} Reçus des espèces</button>` : ''}</div>
      ${avertValideHtml('ae-valide')}${avertValideHtml('ae-avant')}
      <p class="regle">${lfIc('aide', 13, 2)} <span id="ae-regle"></span>${enEspeces ? ' Une avance en espèces sort de ta caisse : fais signer le reçu.' : ''}</p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="ae-ok"></button></div>`,
    (root, close) => {
      const jour = () => formValues($('#ae', root)).date || C.today();
      const compte = () => $('[name=accountId]', root).value;
      const caseDe = id => $$('[data-ae]', root).find(tr => tr.dataset.ae === id);
      const montant = id => { const t = (saisis.get(id) || {}).texte; return t && String(t).trim() ? C.round3(lireMontant(t) || 0) : 0; };
      const donnees = () => lignes.map(l => ({ ...l, montant: montant(l.id) })).filter(l => l.montant > 0);
      const somme = L => C.round3(L.reduce((a, l) => a + l.montant, 0));
      const mois = (plus = 0) => { const [y, m] = jour().split('-').map(Number), t = m - 1 + plus; return `${MONTHS_LONG[t % 12]}${plus && t > 11 ? ` ${y + 1}` : ''}`; };
      const maj = () => {
        $('#ae-au', root).textContent = `Déjà gagné au ${C.fmtDate(jour()).slice(0, 5)}`;
        lignes.forEach(l => {
          const tr = caseDe(l.id), m = montant(l.id), dit = $('[data-ae-dit]', tr);
          $('[data-ae-gagne]', tr).textContent = l.paye ? '—' : rond(l.gagne);
          const trop = m > l.plafond + 0.0005, plus = !l.bulletin && m > l.reste + 0.0005;
          dit.textContent = l.paye ? `${mois()} est payé` : trop ? 'plus que son net du mois' : l.bulletin ? 'son bulletin est fait' : plus ? 'plus que gagné' : `${pct(l.jours)} jour${sPl(l.jours)} sur ${pct(l.sur)}`;
          dit.className = trop || plus || (l.bulletin && m) ? 'warn-text' : '';
          $('[data-ae-deja]', tr).textContent = [l.dejaCeMois ? `${rond(l.dejaCeMois)} déjà avancés` : '', l.avant ? `${rond(l.avant)} à retenir` : ''].filter(Boolean).join(' · ');
        });
        const D = donnees(), vir = D.filter(l => l.mode === 'virement'), aut = D.filter(l => l.mode !== 'virement'), total = C.money(somme(D), cur);
        $('#ae-compte', root).textContent = D.length ? pl(D.length, 'avance') : 'Aucune avance';
        $('#ae-detail', root).textContent = [vir.length ? `${pl(vir.length, 'virement')} ${C.money(somme(vir), '')}` : '', aut.length ? `${aut.every(l => l.mode === 'especes') ? 'espèces' : 'autres'} ${C.money(somme(aut), '')}` : ''].filter(Boolean).join(' · ');
        $('#ae-total', root).textContent = total;
        const faits = D.filter(l => l.bulletin).length;
        $('#ae-regle', root).textContent = `« Déjà gagné » est une estimation : son net du mois, partagé sur ses jours de travail. ${D.length && faits === D.length ? `Les bulletins ${window.SkanCompta.deMois(mois())} sont faits : l'avance se retient en ${mois(1)}.` : `Chaque avance se retient en une fois sur le bulletin ${window.SkanCompta.deMois(mois())}${faits ? `, ou en ${mois(1)} si ce bulletin est déjà fait` : ''}.`} Pour l'étaler, ou pour un prêt : « Une avance ou un prêt… ».`;
        const ok = $('#ae-ok', root);
        ok.disabled = !D.length;
        ok.innerHTML = `${lfIc('coche', 15, 2.4)} ${D.length ? `Enregistrer · ${h(total)}` : 'Enregistrer'}`;
      };
      const brancher = () => {
        const cases = $$('[data-ae-m]', root);
        cases.forEach((x, i) => {
          const id = x.closest('[data-ae]').dataset.ae;
          x.oninput = () => { saisis.set(id, { texte: x.value, main: !!x.value.trim() }); maj(); };
          // Entrée passe au suivant, comme on descend une liste ; à la dernière case, sur le bouton, sans l'appuyer.
          x.onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation(); const s = cases[i + 1] || $('#ae-ok', root); s.focus(); if (s.select) s.select(); };
        });
        // Le RIB d'un salarié se renseigne sur sa fiche, par-dessus : enregistrée ou refermée, les montants tapés sont toujours là.
        $$('[data-ae-rib]', root).forEach(b => { b.onclick = () => { const e = employeeById(b.dataset.aeRib); if (e) employeeForm(e, () => relire(true), { focus: 'iban' }); }; });
      };
      const proposer = combien => {
        lignes.forEach(l => {
          if ((saisis.get(l.id) || {}).main || l.bulletin) return;
          const m = combien(l), texte = m > 0 && m <= l.plafond + 0.0005 ? ecrit(m) : '';
          saisis.set(l.id, { texte, main: false });
          $('[data-ae-m]', caseDe(l.id)).value = texte;
        });
        maj();
      };
      $('#ae-moitie', root).onclick = () => proposer(l => C.partDeLAvance(l, 50));
      const meme = () => {
        const m = C.round3(lireMontant($('#ae-meme', root).value) || 0);
        if (!(m > 0)) return refus($('#ae-meme', root), 'Écris le montant à donner à chacun.');
        proposer(() => m);
      };
      $('#ae-meme-go', root).onclick = meme;
      $('#ae-meme', root).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); meme(); } };
      // La date change ce que chacun a gagné, et parfois qui est en poste : les cases tapées, elles, ne bougent pas.
      const relire = tout => {
        const avant = tout ? '' : lignes.map(l => l.id).join();
        lignes = C.gagneAuJour(data, jour());
        if (lignes.map(l => l.id).join() !== avant) { $('#ae-table tbody', root).innerHTML = lignes.map(rangee).join(''); brancher(); }
        maj();
      };
      brancherAvantDepart($('#ae', root), $('#ae-avant', root), 'ce versement');
      const majValide = () => { const d = jour(); majAvertValide($('#ae-valide', root), dateDansLaPeriodeValidee([d], majValide), d, { sujet: 'Ce versement', fem: false, neuve: true, geste: 'En l\'enregistrant' }); };
      ['input', 'change'].forEach(n => $('#ae', root).addEventListener(n, () => { relire(); majValide(); }));
      $('#ae-ordre', root).onclick = () => {
        const L = donnees().filter(l => l.mode === 'virement' && !l.manque), c = comptes.find(a => a.id === compte()) || {};
        if (!L.length) { toast('Aucune avance n\'est payée par virement à un RIB valable.', true); return; }
        if (c.kind === 'caisse') return refus($('[name=accountId]', root), 'Un ordre de virement se donne à une banque : choisis-la ici.');
        if (!String(company().name || '').trim()) { toast('Le nom de ta société manque sur ta fiche : l\'ordre ne dirait pas qui l\'envoie.', true); return; }
        const [y, m] = jour().split('-');
        const html = C.ordreDeVirementHtml(company(), { objet: `virement des avances sur salaire ${window.SkanCompta.deMois(`${mois()} ${y}`)}`, titre: `avances ${window.SkanCompta.deMois(`${mois()} ${y}`)}`, date: jour(),
          compte: { bank: c.bank || company().bank || '', rib: c.rib || company().rib || '' }, lignes: L.map(l => ({ name: l.name, rib: l.rib, net: l.montant })) });
        apercuDocument({ titre: `Ordre de virement · avances ${window.SkanCompta.deMois(`${mois()} ${y}`)}`, html, fichier: `Ordre_de_virement_avances_${y}-${m}.pdf`,
          cote: `<div class="pa-doc-i"><b>${pl(L.length, 'bénéficiaire')}</b><span>les avances payées par virement à un RIB valable</span></div>
            <div class="pa-doc-i"><b>À VÉRIFIER\u2060</b><span>certaines banques demandent leur propre formulaire, ou un fichier.</span></div>` });
      };
      if ($('#ae-recu', root)) $('#ae-recu', root).onclick = () => {
        const L = donnees().filter(l => l.mode === 'especes');
        if (!L.length) { toast('Écris le montant d\'au moins un salarié payé en espèces : son reçu se prépare pour lui.', true); return; }
        const [y, m] = jour().split('-').map(Number);
        const html = C.recuSalaireEspecesHtml(company(), { year: y, month: m, date: jour(), avance: true, lignes: L.map(l => { const e = employeeById(l.id) || {}; return { name: l.name, cin: e.cin || '', poste: e.position || '', net: l.montant }; }) });
        apercuDocument({ titre: `${L.length > 1 ? 'Reçus' : 'Reçu'} d'avance en espèces · ${mois()} ${y}`, html, fichier: `Recu_avance_especes_${jour()}.pdf`,
          cote: `<div class="pa-doc-i"><b>${pl(L.length, 'reçu')}</b><span>un par salarié payé en espèces, à faire signer le jour où tu lui donnes l'argent</span></div>
            <div class="pa-doc-i"><b>À VÉRIFIER\u2060</b><span>la durée de conservation du reçu, avec ton comptable.</span></div>` });
      };
      $('#ae-ok', root).onclick = () => {
        const v = formValues($('#ae', root));
        if (!v.date) return refus($('[name=date]', root), 'Le jour où l\'argent est donné est obligatoire.');
        const D = donnees();
        if (!D.length) return;
        const trop = D.find(l => l.montant > l.plafond + 0.0005);
        if (trop) return refus($('[data-ae-m]', caseDe(trop.id)), `${trop.name} : ${C.money(trop.plafond, cur)} au plus, sinon son bulletin serait négatif.`);
        if (closedBlock(v.date, 'Ces avances')) return;
        if (faitBloque('Créer une avance sur salaire')) return;
        const dv = dateDansLaPeriodeValidee([v.date]);
        const neuves = D.map(l => ({ id: C.uid(), employeeId: l.id, date: v.date, amount: l.montant, monthly: l.montant, method: l.mode, accountId: compteSelonLeMode(l.mode, v.accountId), note: '' }));
        data.advances.push(...neuves);
        save(true); close(); if (done) done();
        const total = C.money(somme(D), cur), dit = `${pl(D.length, 'avance enregistrée', 'avances enregistrées')} : ${total}`;
        if (dv) { direAuComptableApres(dit, { fait: 'd\'enregistrer', fem: false, quoi: `le versement ${D.length > 1 ? `de ${pl(D.length, 'avance')}` : 'd\'une avance'} sur salaire, daté du ${C.fmtDate(dv)} (${total})` }); return; }
        toastUndo(dit, () => {
          neuves.forEach(a => forget('advances', a.id, C.money(a.amount, cur)));
          data.advances = data.advances.filter(x => !neuves.some(a => a.id === x.id));
          save(true); if (done) done();
        });
      };
      brancher(); maj(); majValide();
    });
  }

  function advanceForm(advance, employeeId, done) {
    if (!advance && faitBloque('Créer une avance sur salaire')) return;
    const emps = data.employees.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    if (!emps.length) return toast('Crée d\'abord la fiche d\'un salarié.', true);
    const a = advance || { id: C.uid(), employeeId: employeeId || emps[0].id, date: C.today(), amount: 0, monthly: 0, note: '' };
    const cur = company().currency;
    // (1.390.389) Une avance neuve se donne comme on le paie : le mode de sa fiche, pas « Virement » d'office.
    const modeDe = id => { const m = (employeeById(id) || {}).method; return modesSalaire('').some(([v]) => v === m) ? m : 'virement'; };
    const mode0 = advance ? a.method || 'virement' : modeDe(a.employeeId);
    // (1.256.0) La fenêtre de la maquette : avance ou prêt en tête (deux boutons), les champs, la règle en bas.
    modal(`<h2>${advance ? (a.kind === 'pret' ? 'Modifier le prêt' : 'Modifier l\'avance') : 'Une avance ou un prêt'}</h2>
      <div class="segment petit" role="group" aria-label="Avance ou prêt" id="af2-sorte"><button type="button" data-sorte="avance" aria-pressed="${a.kind !== 'pret'}">Avance · rendue en quelques mois</button><button type="button" data-sorte="pret" aria-pressed="${a.kind === 'pret'}">Prêt · avec son échéancier</button></div>
      <form id="af2" class="grid-2">
        <div class="field span-2 obligatoire">${lbl('Salarié', 'hr.advanceEmployee')}
          ${combo({ name: 'employeeId', value: a.employeeId, items: emps.map(e => ({ v: e.id, label: e.name, sub: e.position || '', text: e.name })), placeholder: '— Choisir —', search: 'Rechercher un salarié…' })}
        </div>
        ${/* 10.12.0 — deux « 0 » proposés d'office (un zéro posé par le logiciel n'est pas un chiffre
             décidé), la phrase d'aide en gras parce qu'elle portait la classe d'un LIBELLÉ (« field »),
             et une demi-ligne vide à côté de la retenue. Les deux montants sont obligatoires : ils
             le disent avant qu'on appuie sur Enregistrer (7.20.0). */''}
        ${dateFieldHtml(lbl('Date de l\'avance', 'hr.advanceDate'), 'date', a.date, { obligatoire: true })}
        ${field(lbl(`Montant avancé (${h(C.normCurrency(company().currency))})`, 'hr.advanceAmount'), 'amount', a.amount ? C.money(a.amount, null, 3) : '', 'text', 'inputmode="decimal" data-montant autocomplete="off" class="num" placeholder="Ce que tu lui prêtes"').replace('class="field"', 'class="field obligatoire"')}
        ${field(lbl(`Retenue mensuelle (${h(C.normCurrency(company().currency))})`, 'hr.monthly'), 'monthly', a.monthly ? C.money(a.monthly, null, 3) : '', 'text', 'inputmode="decimal" data-montant autocomplete="off" class="num" placeholder="Vide : tout, en une fois"')}
        <label class="field">${lbl('Mode', 'hr.advanceMethod')}<select name="method">${modesSalaire(a.method).map(m => `<option value="${m[0]}" ${mode0 === m[0] ? 'selected' : ''}>${m[1]}</option>`).join('')}</select></label>
        ${accountFieldHtml(advance ? C.compteTombe(data, a) : a.accountId)}
        <label class="field">${lbl('Note', 'hr.advanceNote')}<input type="text" name="note" value="${h(a.note || '')}" placeholder="Pourquoi, et ce qui a été convenu"></label>
        ${/* (plateforme) 1.226.0 — un prêt (la maquette) : plus long qu'une avance, son échéancier commence au mois convenu. */''}
        <input type="hidden" name="kind" value="${a.kind === 'pret' ? 'pret' : 'avance'}">
        ${/* (1.248.1) Une liste de mois écrits en toutes lettres : la case « mois » du navigateur affichait « ---------- ---- »
              sur une avance neuve, qu'on prenait pour une case cassée (recette du 02/11). */''}
        <label class="field">${lbl('Première retenue')}<select name="debut" aria-label="Le mois de la première retenue">${(() => {
          const d0 = String(a.date || C.today()), y0 = Number(d0.slice(0, 4)), m0 = Number(d0.slice(5, 7));
          const mois = Array.from({ length: 13 }, (_, i) => { const t = (m0 - 1) + i; return `${y0 + Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; });
          if (a.debut && !mois.includes(a.debut)) mois.unshift(a.debut);
          return `<option value="" ${a.debut ? '' : 'selected'}>dès le mois où il est versé</option>` + mois.map(v => `<option value="${v}" ${a.debut === v ? 'selected' : ''}>${h(MONTHS_LONG[Number(v.slice(5, 7)) - 1])} ${v.slice(0, 4)}</option>`).join('');
        })()}</select></label>
        <div class="span-2 annonce-stable" id="af2-hint"></div>
      </form>
      ${avertValideHtml('af2-valide')}${avertValideHtml('af2-avant')}
      <p class="regle">${lfIc('aide', 13, 2)} La retenue se pose toute seule sur ses prochains bulletins, jusqu'à la dernière. Au-delà de 30 % de son net, la fenêtre le dit avant d'enregistrer (À VÉRIFIER\u2060 : la limite légale). Versée par la banque ou la caisse, elle se rapproche ensuite comme un paiement.</p>
      <div class="modal-actions">
        ${advance ? '<button class="btn btn-danger" id="del-av" style="margin-inline-end:auto">Supprimer</button>' : ''}
        <button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok">${lfIc('coche', 15, 2.4)} <span id="af2-ok">${a.kind === 'pret' ? 'Enregistrer le prêt' : 'Enregistrer l\'avance'}</span></button></div>`,
      (root, close) => {
        bindCombo($('[data-combo=employeeId]', root), { items: emps.map(e => ({ v: e.id, label: e.name, text: e.name })), placeholder: '— Choisir —' });
        // (1.357.6) Une avance donnée en espèces sort de la caisse (`compteSuitLeMode`, la règle des règlements).
        { const fA = $('#af2', root), mA = $('[name=method]', fA), suivreA = compteSuitLeMode(fA, !!advance && !!a.accountId); let choisiA = !!advance;
          mA.addEventListener('change', () => { choisiA = true; suivreA(mA.value); });
          if (!advance) suivreA(mA.value);
          // Un autre salarié, un autre mode : tant qu'on ne l'a pas choisi soi-même, il suit la fiche.
          fA.addEventListener('change', () => { const id = $('[name=employeeId]', fA).value; if (!choisiA && id && mA.value !== modeDe(id)) { mA.value = modeDe(id); suivreA(mA.value); } }); }
        const hint = () => {
          const v = formValues($('#af2', root));
          const amt = Number(v.amount) || 0, m = Number(v.monthly) || amt;
          const emp = employeeById(v.employeeId);
          const st = C.payrollSettings(data), net = emp ? C.computePayslip(emp, C.saisieDeLaFiche(emp, st), st).net : 0;
          $('#af2-hint', root).innerHTML = !amt || !m
            ? '<span class="small muted">Saisis le montant et la retenue mensuelle pour voir la durée du remboursement.</span>'
            : `<span class="small ${m > net * 0.3 ? 'warn-text' : 'muted'}">Remboursée en <b>${Math.ceil(amt / m)} mois</b> à ${C.money(m, cur)} par bulletin.`
              + (net ? ` Le net habituel de ce salarié est de ${C.money(net, cur)} : la retenue en représente ${pct(Math.round(m / net * 1000) / 10)} %.` : '')
              + (m > net * 0.3 ? ' C\'est beaucoup — une retenue trop lourde met le salarié en difficulté et se retourne contre toi. <em>À VÉRIFIER\u2060 : la loi encadre la part du salaire qui peut être saisie.</em>' : '') + '</span>';
        };
        $('#af2', root).oninput = $('#af2', root).onchange = hint; hint();
        // (1.305.0) Versée à une date de la période que le cabinet a validée : la phrase pendant la saisie. Rouverte sans rien
        // changer de ce qui s'écrit chez lui (la date, le montant, le compte, le mode), rien : la retenue ne touche que les bulletins.
        const empreinteAv = x => JSON.stringify([x.date, C.round3(Number(x.amount) || 0), C.compteTombe(data, x), x.method || 'virement']);
        // Une case que la fenêtre ne montre pas (le compte, quand il n'y en a qu'un) garde la valeur de l'avance, comme à l'enregistrement.
        const valideDeLAvance = (v, quandLu) => (!advance || empreinteAv({ ...advance, ...v }) !== empreinteAv(advance) ? dateDansLaPeriodeValidee([v.date, advance && advance.date], quandLu) : '');
        brancherAvantDepart($('#af2', root), $('#af2-avant', root), 'ce versement');
        const majValideAv = () => { const v = formValues($('#af2', root)); majAvertValide($('#af2-valide', root), valideDeLAvance(v, majValideAv), v.date, { sujet: v.kind === 'pret' ? 'Ce prêt' : 'Cette avance', fem: v.kind !== 'pret', neuve: !advance, geste: 'En l\'enregistrant' }); };
        $('#af2', root).addEventListener('input', majValideAv);
        $('#af2', root).addEventListener('change', majValideAv);
        majValideAv();
        // Un prêt a son échéancier : sa retenue est obligatoire, et la case le dit avant qu'on enregistre.
        const retenueDe = sorte => { const c = $('#af2 [name=monthly]', root); c.placeholder = sorte === 'pret' ? 'Retenue sur chaque bulletin' : 'Vide : tout, en une fois'; c.closest('.field').classList.toggle('obligatoire', sorte === 'pret'); };
        retenueDe(a.kind);
        $$('#af2-sorte [data-sorte]', root).forEach(b => b.onclick = () => {
          $$('#af2-sorte [data-sorte]', root).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
          retenueDe(b.dataset.sorte);
          $('#af2 [name=kind]', root).value = b.dataset.sorte;
          $('#af2-ok', root).textContent = b.dataset.sorte === 'pret' ? 'Enregistrer le prêt' : 'Enregistrer l\'avance';
        });
        $('#ok', root).onclick = () => {
          const v = formValues($('#af2', root));
          const champ = n => $(`#af2 [name=${n}]`, root);
          if (!v.employeeId) return refus($('[data-combo=employeeId] .combo-btn', root), 'Choisis le salarié.');
          if (!(Number(v.amount) > 0)) return refus(champ('amount'), 'Indique le montant avancé.');
          // (1.390.389) Un acompte se reprend souvent en une fois : la case vide le dit. Un prêt, lui, a son échéancier.
          if (v.kind === 'pret' && !(Number(v.monthly) > 0)) return refus(champ('monthly'), 'Indique la retenue mensuelle : c\'est elle qui rembourse le prêt, bulletin après bulletin.');
          if (!(Number(v.monthly) > 0)) v.monthly = Number(v.amount);
          // (1.387.35, issue 16, constat 10) Une retenue plus grande que le net du salarié ferait un bulletin négatif : la
          // fenêtre l'annonçait (« 207,8 % ») et enregistrait quand même. Elle se refuse, et propose d'étaler.
          { const empR = employeeById(v.employeeId), stR = C.payrollSettings(data), netR = empR ? C.computePayslip(empR, C.saisieDeLaFiche(empR, stR), stR).net : 0;
            if (netR > 0 && Number(v.monthly) > netR + 0.0005) {
              const nMois = Math.ceil(Number(v.amount) / netR), parMois = C.round3(Number(v.amount) / Math.max(1, nMois + 1));
              return refus(champ('monthly'), `La retenue (${C.money(Number(v.monthly), cur)}) dépasse le net habituel ${deNomP(empR.name)} (${C.money(netR, cur)}) : son bulletin serait négatif. Étale-la, par exemple ${C.money(parMois, cur)} par mois sur ${nMois + 1} mois.`);
            } }
          // (plateforme) 1.71.0 — les règles de la fenêtre du Cabinet, vérifiées ici aussi. Ce qui est remboursé se lit sur les
          // bulletins du salarié : une avance déjà retenue ne change plus de salarié (elle se lirait non remboursée chez
          // l'autre), et son montant ne descend pas sous ce qui a été retenu. Après la sortie, aucun bulletin ne la retiendrait.
          const retenu = advance ? (C.advancesOf(data, a.employeeId).find(x => x.id === a.id) || { repaid: 0 }).repaid : 0;
          if (retenu && v.employeeId !== a.employeeId) return refus($('[data-combo=employeeId] .combo-btn', root), `${C.money(retenu, cur)} ont déjà été retenus sur les bulletins ${deNomP((employeeById(a.employeeId) || {}).name || 'ce salarié')} : l'avance ne change plus de salarié.`);
          if (Number(v.amount) < retenu - 0.0005) return refus(champ('amount'), `${C.money(retenu, cur)} ont déjà été retenus sur des bulletins : le montant avancé ne descend pas en dessous.`);
          const sortie = (employeeById(v.employeeId) || {}).endDate;
          if (sortie && v.date > sortie) return refus(champ('date'), `La sortie ${deNomP(employeeById(v.employeeId).name)} est le ${C.fmtDate(sortie)} : aucun bulletin ne retiendrait une avance versée après.`);
          if (closedBlock([a.date, v.date], 'Cette avance')) return;
          if (!advance && faitBloque('Créer une avance sur salaire')) return;
          // Lu AVANT de ranger : `a` est l'avance rangée elle-même quand on la modifie.
          const dvAv = valideDeLAvance(v);
          Object.assign(a, v, { amount: Number(v.amount), monthly: Number(v.monthly), accountId: C.compteAEcrire(data, v.accountId || a.accountId, v.method || a.method || 'virement') });
          if (!a.debut) delete a.debut;
          if (a.kind !== 'pret') delete a.kind;
          if (!advance) data.advances.push(a);
          save(true); close();
          if (dvAv) { const pret = a.kind === 'pret'; direAuComptableApres(`${pret ? 'Prêt' : 'Avance'} ${advance ? (pret ? 'modifié' : 'modifiée') : (pret ? 'enregistré' : 'enregistrée')}`, { fait: advance ? 'de modifier' : 'd\'enregistrer', fem: !pret,
            quoi: `${pret ? 'un prêt' : 'une avance sur salaire'} versé${pret ? '' : 'e'} le ${C.fmtDate(dvAv)} à ${siMandat((employeeById(a.employeeId) || {}).name) || 'un salarié'} (${C.money(a.amount, cur)})` }); }
          if (done) done();
        };
        if ($('#del-av', root)) $('#del-av', root).onclick = async () => {
          const r = C.advancesOf(data, a.employeeId).find(x => x.id === a.id);
          // (1.305.0) Versée dans la période que le cabinet a validée : la question le dit, le message après.
          await periodeValideeLue();
          const dvSup = dateDansLaPeriodeValidee([a.date]);
          if (!await confirmDialog(`Supprimer cette avance ?${r && r.repaid ? ` ${C.money(r.repaid, cur)} ont déjà été retenus sur des bulletins : ces retenues resteront sur les bulletins concernés.` : ''}${dvSup ? ` ${phraseAnnulationValidee(dvSup, { sujet: 'Elle', fem: true })}` : ''}`)) return;
          if (closedBlock(a.date, 'Cette avance')) return;
          forget('advances', a.id, C.money(a.amount, cur));
          data.advances = data.advances.filter(x => x.id !== a.id);
          save(true); close();
          if (dvSup) direAuComptableApres('Avance supprimée', { fait: 'de supprimer', fem: true, annule: true, quoi: `une avance sur salaire versée le ${C.fmtDate(dvSup)} à ${siMandat((employeeById(a.employeeId) || {}).name) || 'un salarié'} (${C.money(a.amount, cur)})` });
          if (done) done();
        };
      });
  }

  // Générer un document du personnel : on montre ce qu'il contiendra avant de produire le PDF.
  // (plateforme) 1.72.0 — rouverte après une fiche renseignée (la civilité, la sortie), elle reprend le document choisi.
  // (1.248.0) Renouveler un CDD : la décision elle-même (prolonger jusqu'à une date, ou passer en CDI), puis l'avenant à
  // signer. « Renouveler son contrat… » ouvrait toute la fiche « Modifier le salarié » (recette du 02/11) : on y cherchait
  // la case, rien ne disait ce qu'un renouvellement change, et l'avenant ne venait pas.
  const MOTIFS_SORTIE = [['demission', 'Démission'], ['fin-cdd', 'Fin de CDD'], ['licenciement', 'Licenciement'], ['commun', 'Rupture d\'un commun accord'],
    ['essai', 'Fin de la période d\'essai'], ['retraite', 'Départ à la retraite'], ['autre', 'Autre motif']];
  const motifSortie = k => (MOTIFS_SORTIE.find(x => x[0] === k) || [])[1] || '';
  // (1.257.0) Ce que chaque motif demande, sous son nom (la maquette, « Un départ ») ; ce qui touche au droit : À VÉRIFIER.
  const MOTIFS_AIDE = { demission: 'sa lettre, datée ; son préavis (À VÉRIFIER\u2060 : ta convention)', 'fin-cdd': 'à sa date ; rien à envoyer', licenciement: 'motif, procédure, indemnité : à préparer avec ton comptable (À VÉRIFIER\u2060)',
    commun: 'un accord écrit et signé des deux côtés (À VÉRIFIER\u2060)', essai: 'par écrit, avant la fin de l\'essai', retraite: 'la date, les démarches à la CNSS (À VÉRIFIER\u2060)', autre: 'écris-le dans la note' };
  // L'ancienneté d'un salarié à une date, en années et mois (un jour de calendrier, jamais un instant).
  const ancienneteDe = (e, iso) => {
    if (!e.hireDate || !iso || iso < e.hireDate) return '';
    const [y1, m1, d1] = e.hireDate.split('-').map(Number), [y2, m2, d2] = iso.split('-').map(Number);
    let mois = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0); if (mois < 0) mois = 0;
    const a = Math.floor(mois / 12), r = mois % 12;
    return [a ? `${a} an${a > 1 ? 's' : ''}` : '', r ? `${r} mois` : ''].filter(Boolean).join(' et ') || 'moins d\'un mois';
  };
  // (1.256.0) La fin de la période d'essai (« À traiter », quinze jours avant) : le confirmer dans son poste — la date se
  // note, le courrier « Fin de période d'essai » s'ouvre en aperçu — ou préparer sa sortie, motif « fin de période d'essai ».
  function finEssaiFenetre(e, done) {
    if (!e || !e.trialEnd) return;
    const fini = e.trialEnd < C.today();
    modal(`<h2>La période d'essai ${deNomP(h(e.name || ''))}</h2>
      <p class="small muted">Entré${e.civilite === 'f' ? 'e' : ''} le ${e.hireDate ? C.fmtDate(e.hireDate) : '—'} · ${h(e.position || '')} · l'essai ${fini ? 'a fini' : 'finit'} le <b>${C.fmtDate(e.trialEnd)}</b>. À la fin de l'essai, il reste dans son poste, ou il part sans préavis (À VÉRIFIER\u2060 avec ton comptable : la durée, le renouvellement, ta convention).</p>
      <div class="pa-choix" id="fe">
        <button type="button" class="pa-choix-l" id="fe-ok"><span>${lfIc('coche', 18)}</span><span><b>Le confirmer dans son poste</b><small>la date se note sur sa fiche ; le courrier de confirmation s'ouvre, prêt à signer</small></span></button>
        <button type="button" class="pa-choix-l" id="fe-sortie"><span>${lfIc('retour', 18)}</span><span><b>Préparer sa sortie</b><small>fin de la période d'essai : son dernier jour, son dernier bulletin, ses documents</small></span></button>
      </div>
      <div class="modal-actions"><button type="button" class="btn" data-close>Plus tard</button></div>`, (root, fermer) => {
      $('#fe-ok', root).onclick = () => {
        const x = employeeById(e.id); if (!x) return fermer();
        x.essaiConfirmeLe = C.today(); save(true); fermer(); if (done) done();
        toastUndo(`${x.name} confirmé${x.civilite === 'f' ? 'e' : ''} dans son poste le ${C.fmtDate(x.essaiConfirmeLe)}`, () => { const y = employeeById(e.id); if (y) { delete y.essaiConfirmeLe; save(true); if (done) done(); } });
        hrDocForm(x, done, 'essai');
      };
      $('#fe-sortie', root).onclick = () => { fermer(); sortieFenetre(employeeById(e.id), done, { motif: 'essai', jour: e.trialEnd < C.today() ? C.today() : e.trialEnd }); };
    });
  }
  // (1.390.110, SOCIAL-1) Le bulletin du mois d'une date de sortie, s'il existe.
  function bulletinDuDepart(e, iso) {
    if (!e || !iso) return null;
    const yy = Number(String(iso).slice(0, 4)), mm = Number(String(iso).slice(5, 7));
    return (data.payslips || []).find(p => p.employeeId === e.id && Number(p.year) === yy && Number(p.month) === mm) || null;
  }
  function sortieFenetre(e, done, opts) {
    if (!e) return;
    const o = opts || {};
    const jour = e.endDate || o.jour || C.today(), motif = e.sortieMotif || o.motif || (e.contract === 'cdd' && e.endDate ? 'fin-cdd' : '');
    const stS = C.payrollSettings(data), preavis = Number(stS.preavisJours) || 0;
    modal(`<h2>La sortie ${deNomP(h(e.name || ''))}</h2>
      <p class="small muted">Entré le ${e.hireDate ? C.fmtDate(e.hireDate) : '— (date d\'embauche à saisir)'} · ${h(e.contract === 'cdd' ? 'CDD' : (C.contractLabel(e.contract || 'cdi') || '').split(' —')[0])}. Le dernier bulletin, le solde de tout compte et le certificat de travail se préparent ensuite dans « Son départ ».</p>
      <form id="so" class="grid-2">
        ${/* (1.257.0) Le motif en cartes, ce qu'il demande dessous (la maquette) ; obligatoire. */''}
        <div class="pa-choix span-2 so-motifs" role="radiogroup" aria-label="Le motif de la sortie">${MOTIFS_SORTIE.filter(([k]) => k !== 'fin-cdd' || e.contract === 'cdd' || motif === 'fin-cdd').map(([k, l]) => `<label class="pa-choix-l"><input type="radio" name="motif" value="${k}" ${motif === k ? 'checked' : ''}><span><b>${h(l)}</b><small>${h(MOTIFS_AIDE[k] || '')}</small></span></label>`).join('')}</div>
        ${preavis ? dateFieldHtml(lbl('Notifiée le', 'pay.notifie'), 'notifie', e.sortieNotifieeLe || '', { clearable: true }) : ''}
        ${dateFieldHtml(lbl('Dernier jour', 'pay.endDate'), 'endDate', jour, { obligatoire: true })}
        <label class="field span-2">${lbl('Note')}<input type="text" name="note" maxlength="200" value="${h(e.sortieNote || '')}" placeholder="ex. lettre de démission reçue le 28/10, préavis d'un mois"></label>
        <p class="small span-2" id="so-anc"></p>
      </form>
      <div id="so-bul"></div>
      <p class="small muted" id="so-regles">${preavis ? `Préavis de tes réglages : <b>${pct(preavis)} jours</b> ; la date de notification propose le dernier jour.` : 'Aucun préavis réglé : <button type="button" class="lien" id="so-reg">le régler</button>.'} ${Number(stS.indemniteJoursParAn) > 0 ? `Un licenciement compte ${pct(stS.indemniteJoursParAn)} jours de salaire par année d'ancienneté (tes réglages).` : 'L\'indemnité de licenciement n\'est pas réglée.'} <em>À VÉRIFIER\u2060 avec ton comptable : le Code du travail et ta convention collective.</em></p>
      <p class="small warn-text" id="so-refus" role="status" aria-live="polite" hidden></p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="so-ok">${lfIc('echeance', 15)} Préparer son départ</button></div>`, (root, fermer) => {
      // (1.257.0) Ce que le départ ajoute à son dernier bulletin, par le moteur des bulletins (« Son départ » fait le reste).
      const curS = company().currency;
      const bulletinDe = () => {
        const v = formValues($('#so', root)), d = v.endDate; if (!d) { $('#so-bul', root).innerHTML = ''; return; }
        const ic = C.indemniteConges(data, e.id, d);
        const il = v.motif === 'licenciement' ? C.indemniteLicenciement({ ...data, employees: data.employees.map(x => (x.id === e.id ? { ...x, sortieMotif: 'licenciement', endDate: d } : x)) }, e.id, d) : null;
        const mo = MONTHS_LONG[Number(d.slice(5, 7)) - 1], deMo = `${/^[aeiouyéè]/i.test(mo) ? 'd\'' : 'de '}${h(mo)}`;
        // (1.390.110, revue du 30/11, SOCIAL-1) Le bulletin du mois de sa sortie existe déjà : établi, il est REFAIT à
        // l'enregistrement (l'indemnité y entre, avec sa CNSS et son impôt) ; payé, validé ou clôturé, il ne bouge plus, et
        // la fenêtre ne promet plus de « l'ajouter » : l'indemnité part au solde, à régulariser — dit avant le geste.
        const b = bulletinDuDepart(e, d), fige = b && (b.paidDate || b.valideLe || C.isClosedDate(data, C.payslipDate(b)));
        const titreBul = !b ? `Ce que son départ ajoute au bulletin ${deMo}`
          : fige ? `Son bulletin ${deMo} est déjà ${b.paidDate ? 'payé' : b.valideLe ? 'validé' : 'dans une période clôturée'} : l'indemnité ne s'y ajoute plus`
          : `Ce que son départ ajoute à son bulletin ${deMo}, déjà établi : il est refait à l'enregistrement`;
        $('#so-bul', root).innerHTML = `<div class="sect" id="so-bul-titre">${titreBul}</div>
          <table class="mini lu" id="so-bul-t"><tbody>
            <tr><td>Congés pas pris : ${pct(ic.jours)} jour${ic.jours > 1 ? 's' : ''}<small class="muted"> · ${C.money(ic.journalier, curS)} par jour (le calcul au jour ou au dixième : À VÉRIFIER\u2060)</small></td><td class="r">${C.money(ic.montant, curS)}</td></tr>
          </tbody></table>
          ${il ? `<div class="sect">Dans son solde de tout compte</div><table class="mini lu" id="so-sol-t"><tbody><tr><td>${h(il.label)}</td><td class="r">${il.jpa > 0 ? C.money(il.montant, curS) : '<span class="muted">non réglée</span>'}</td></tr></tbody></table>` : ''}
          ${fige && ic.montant > 0 ? `<p class="small warn-text" id="so-bul-fige">Elle part dans son solde de tout compte, sans la CNSS ni l'impôt qu'un bulletin lui aurait retenus : à régulariser avec ton comptable (À VÉRIFIER\u2060).</p>` : ''}
          <p class="small muted">Son salaire du mois, au prorata de ses jours, vient du bulletin lui-même, avec ses primes et ses retenues.${il ? ' L\'indemnité de licenciement ne passe pas par le bulletin : elle se paie avec le solde de tout compte.' : ''}</p>`;
      };
      const anc = () => { const d = formValues($('#so', root)).endDate; $('#so-anc', root).textContent = d && e.hireDate ? `Ancienneté au dernier jour : ${ancienneteDe(e, d)}.` : ''; bulletinDe(); };
      let notifAvant = (formValues($('#so', root)).notifie || '');
      $('#so', root).oninput = $('#so', root).onchange = () => {
        const n = formValues($('#so', root)).notifie || '';
        if (preavis && n && n !== notifAvant) poserDateField($('#so', root), 'endDate', C.addDays(n, preavis));
        notifAvant = n; anc();
      };
      anc();
      if ($('#so-reg', root)) $('#so-reg', root).onclick = () => { fermer(); paieState.tab = 'baremes'; if (location.hash === '#/paie') render(); else location.hash = '#/paie'; };
      $('#so-ok', root).onclick = () => {
        const v = formValues($('#so', root)), refus = (t, el) => { const r = $('#so-refus', root); r.hidden = false; r.textContent = t; if (el) el.focus(); };
        if (!v.endDate) return refus('Le dernier jour manque : la date de sortie.', $('[name=endDate]', root));
        if (e.hireDate && v.endDate < e.hireDate) return refus(`Le dernier jour est avant son embauche (${C.fmtDate(e.hireDate)}).`, $('[name=endDate]', root));
        if (!v.motif) return refus('Le motif manque : choisis-le dans les cartes ci-dessus.', $('[name=motif]', root));
        const x = employeeById(e.id); if (!x) return fermer();
        const avant = { endDate: x.endDate, sortieMotif: x.sortieMotif, sortieNote: x.sortieNote, sortieNotifieeLe: x.sortieNotifieeLe };
        // (1.390.110, SOCIAL-1) Les bulletins encore ouverts du mois de la sortie (et de l'ancienne date, si elle change de
        // mois) sont refaits par le constructeur des bulletins : le prorata et l'indemnité de congés y entrent — ou en sortent.
        const touches = [bulletinDuDepart(x, v.endDate), x.endDate ? bulletinDuDepart(x, x.endDate) : null]
          .filter((p, i, t) => p && t.indexOf(p) === i && !p.paidDate && !p.valideLe && !C.isClosedDate(data, C.payslipDate(p)));
        const avantBul = touches.map(p => deepCopy(p));
        x.endDate = v.endDate; x.sortieMotif = v.motif; x.sortieNote = String(v.note || '').trim();
        if (v.notifie) x.sortieNotifieeLe = v.notifie; else delete x.sortieNotifieeLe;
        touches.forEach(p => {
          const f = C.payslipInputFor(data, x, Number(p.year), Number(p.month));
          if (p.temps) { if (!p.temps.main) refaireAuTemps(p, f); } else { p.gross = f.gross; p.workedDays = f.workedDays; p.prorata = f.prorata || null; }
          p.bonuses = (p.bonuses || []).filter(l => !(l && l.conges)).concat((f.bonuses || []).filter(l => l && l.conges));
          recalculerBulletin(p, x);
        });
        save(true); fermer(); if (done) done();
        const refaits = touches.map(p => MONTHS_LONG[Number(p.month) - 1]);
        toastUndo(`Sortie ${deNomP(x.name)} notée au ${C.fmtDate(v.endDate)} : ${motifSortie(v.motif).toLowerCase()}${refaits.length ? ` ; son bulletin ${refaits.length > 1 ? 'de ' : ''}${refaits.join(' et ')} est refait` : ''}`, () => {
          const y = employeeById(e.id); if (y) { Object.assign(y, avant); }
          avantBul.forEach(b0 => { const i = data.payslips.findIndex(p => p.id === b0.id); if (i >= 0) data.payslips[i] = b0; });
          save(true); if (done) done();
        });
      };
    });
  }
  function renouvelerCdd(e, done) {
    if (!e || e.contract !== 'cdd') return;
    const cur = company().currency;
    const fin = e.endDate || C.today();
    const propose = C.addMonths(fin, 12);
    // (1.390.426) Payé à la journée ou à l'heure, le salaire de l'avenant est le prix d'un jour ou d'une heure.
    const auT = auTempsLe(e, fin.slice(0, 4), fin.slice(5, 7));
    const actuel = C.round3(auT ? Number(auT.taux) : C.brutDuMois(e, Number(fin.slice(0, 4)), Number(fin.slice(5, 7))) || Number(e.grossSalary) || 0);
    const ditB = b => `${C.money(b, cur)}${auT ? ` par ${uniteT(auT.payeAu)}` : ''}`;
    const n = (e.renouvellements || []).filter(r => !r.cdi).length + 1;
    // (1.257) La fenêtre de la maquette (O15) : la fin actuelle et la nouvelle, le salaire (une hausse va dans le même
    // avenant), le jour où le lui dire, ses CDD bout à bout et le motif ; le choix « Passer en CDI » de l'application reste.
    const duree = (de, a) => {
      if (!de || !a) return '';
      // Le dernier jour compte : du 01/07/2025 au 31/12/2027, c'est jusqu'au 01/01/2028 exclu, 2 ans 6 mois.
      const [y1, m1, d1] = de.split('-').map(Number), [y2, m2, d2] = C.addDays(a, 1).split('-').map(Number);
      let mo = (y2 - y1) * 12 + (m2 - m1) + (d2 >= d1 ? 0 : -1); if (mo < 0) mo = 0;
      const an = Math.floor(mo / 12), r = mo % 12;
      return [an ? `${an} an${an > 1 ? 's' : ''}` : '', r ? `${r} mois` : ''].filter(Boolean).join(' ') || 'moins d\'un mois';
    };
    modal(`<h2 id="rc-t">Renouveler le CDD ${deNomP(h(e.name || ''))}</h2>
      <form id="rc">
        <div class="pa-choix rc-suite">
          <label class="pa-choix-l"><input type="radio" name="suite" value="cdd" checked> <span><b>Prolonger le CDD</b><small>une nouvelle date de fin</small></span></label>
          <label class="pa-choix-l"><input type="radio" name="suite" value="cdi"> <span><b>Passer en CDI</b><small>dès le ${C.fmtDate(C.addDays(fin, 1))}, sans date de fin</small></span></label>
        </div>
        <div class="grid-2 rc-g">
          <label class="field">Fin actuelle<input type="text" value="${C.fmtDate(fin)}" readonly tabindex="-1"></label>
          <div id="rc-date">${dateFieldHtml(lbl('Nouvelle fin', 'emp.end'), 'endDate', propose, {})}</div>
          <label class="field">${lbl(`${auT ? `Salaire brut d'une ${auT.payeAu === 'jour' ? 'journée' : 'heure'}` : 'Salaire de base'} (${h(C.normCurrency(cur))})`, 'pay.gross')}<small class="muted rc-aide">inchangé ; une hausse se met dans le même avenant</small><input type="text" inputmode="decimal" data-montant autocomplete="off" name="brut" value="${h(C.money(actuel, null, 3))}" class="num"></label>
          <div>${dateFieldHtml(`Le lui dire avant le <small class="muted rc-aide">délai de prévenance : À VÉRIFIER\u2060</small>`, 'prevenir', C.addMonths(fin, -1) < C.today() ? C.today() : C.addMonths(fin, -1), {})}</div>
        </div>
        <table class="mini lu rc-t">
          <tr><td>Ses CDD, bout à bout<small id="rc-bout-d"></small></td><td class="num"><b id="rc-bout"></b></td></tr>
          <tr><td>La durée maximale, renouvellements compris<small>au-delà, le contrat peut devenir un CDI</small></td><td class="num muted">À VÉRIFIER\u2060</td></tr>
          <tr><td>Le motif du CDD<small>les cas permis : À VÉRIFIER\u2060</small></td><td><input type="text" name="motif" maxlength="80" placeholder="surcroît d'activité, remplacement…" value="${h(e.cddMotif || '')}"></td></tr>
        </table>
      </form>
      <p class="small warn-text mt" id="rc-long" role="status" aria-live="polite" hidden></p>
      <p class="regle small" id="rc-regle"></p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="rc-ok">${lfIc('pages', 15)}<span>Préparer l'avenant n° ${n}</span></button></div>`,
    (root, close) => {
      const suite = () => ($('[name=suite]:checked', root) || {}).value;
      const brutLu = () => C.round3(Number(formValues($('#rc', root)).brut) || 0);
      const maj = () => {
        const v = formValues($('#rc', root)), cdd = suite() === 'cdd', d = cdd ? v.endDate : '';
        $('#rc-date', root).style.visibility = cdd ? '' : 'hidden';
        $('#rc-bout', root).textContent = cdd ? duree(e.hireDate, d) : duree(e.hireDate, fin);
        $('#rc-bout-d', root).textContent = e.hireDate ? `du ${C.fmtDate(e.hireDate)} au ${C.fmtDate(cdd ? d : fin)}${cdd ? '' : ', puis le CDI'}` : 'sa date d\'entrée manque sur sa fiche';
        const hausse = brutLu() && brutLu() !== actuel;
        $('#rc-regle', root).innerHTML = `${lfIc('aide', 13, 2)} ${cdd ? `L'avenant n° ${n}` : 'L\'avenant qui le passe en CDI'} se prépare ensuite, à signer par vous deux, et se range dans ses documents${hausse ? ` ; il dit aussi son nouveau salaire, ${h(ditB(brutLu()))} dès ${h(MONTHS_LONG[Number(C.addDays(fin, 1).slice(5, 7)) - 1])}` : ''}. Sa fiche prend la nouvelle ${cdd ? 'date' : 'situation'} dès maintenant.`;
        $('#rc-ok span', root).textContent = cdd ? `Préparer l'avenant n° ${n}` : 'Passer en CDI, préparer l\'avenant';
        // (1.248.1) Un CDD qui dépasserait quatre ans au total se dit avant le geste (la limite : À VÉRIFIER).
        const el = $('#rc-long', root), an = e.hireDate && d ? (Date.parse(d) - Date.parse(e.hireDate)) / (365.25 * 864e5) : 0;
        el.hidden = !(cdd && an > 4);
        el.textContent = el.hidden ? '' : `Avec cette date, ${e.name} serait en CDD depuis ${String(Math.floor(an * 10) / 10).replace('.', ',')} ans : au-delà de quatre ans, le contrat pourrait devoir passer en CDI (À VÉRIFIER\u2060 avec ton comptable).`;
      };
      $('#rc', root).oninput = $('#rc', root).onchange = maj; maj();
      $('#rc-ok', root).onclick = () => {
        const x = employeeById(e.id); if (!x) return close();
        const v = formValues($('#rc', root)), brut = brutLu();
        const avant = deepCopy(x), avantBul = deepCopy((data.payslips || []).filter(p => p.employeeId === x.id));
        if (!(brut > 0)) { toast('Le salaire de base manque.', true); const f = $('[name=brut]', root); if (f) f.focus(); return; }
        if (suite() === 'cdd') {
          const d = v.endDate;
          if (!d || d <= fin) { const f = $('[name=endDate]', root); toast(`La nouvelle date de fin doit venir après le ${C.fmtDate(fin)}.`, true); if (f) f.focus(); return; }
          x.endDate = d;
        } else { x.contract = 'cdi'; x.endDate = ''; }
        x.cddMotif = String(v.motif || '').trim().slice(0, 80) || x.cddMotif || '';
        // Une hausse dans le même avenant : le nouveau salaire vaut dès le mois qui suit l'ancienne fin.
        const des = C.addDays(fin, 1).slice(0, 7);
        if (brut !== actuel) {
          C.poserSalaire(x, des, auT ? { payeAu: auT.payeAu, taux: brut, grossSalary: C.equivalentMensuel(C.payrollSettings(data), { ...x, payeAu: auT.payeAu, taux: brut }) } : { grossSalary: brut }, { le: C.today() });
        }
        // (1.248.1) Le renouvellement laisse sa trace sur la fiche : l'historique la montre (recette du 02/11 : rien ne
        // disait qu'un CDD avait été prolongé).
        x.renouvellements = (x.renouvellements || []).concat([{ le: C.today(), ancienneFin: fin, ...(v.prevenir ? { prevenirLe: v.prevenir } : {}), ...(brut !== actuel ? { brut } : {}), ...(x.contract === 'cdi' ? { cdi: true } : { nouvelleFin: x.endDate }) }]);
        // Le bulletin du mois de l'ancienne fin, établi au prorata de la sortie : pas encore payé, il se refait au mois
        // complet (ses primes et retenues gardées) ; payé, il se régularise (recette du 02/11 : il restait à 18 j sur 26).
        const ymFin = fin.slice(0, 7);
        const touche = (data.payslips || []).filter(p => p.employeeId === x.id && ymDe(p.year, p.month) === ymFin && (p.prorata || (p.temps && !p.temps.main)));
        let refait = '', paye = '', clos = '';
        touche.forEach(p => {
          // Payé au temps, il ne change que si les jours d'après l'ancienne fin se comptent.
          const f = C.payslipInputFor(data, x, Number(p.year), Number(p.month)), autre = !p.temps || (f.temps && f.temps.nombre !== p.temps.nombre);
          if (!autre) return;
          if (p.paidDate || p.valideLe) { paye = MONTHS_LONG[Number(p.month) - 1]; return; }
          // (16 § 10.1, point 7) Dans une période clôturée, il ne se refait pas (le serveur le refuse) : il se régularise.
          if (C.isClosedDate(data, C.payslipDate(p))) { clos = MONTHS_LONG[Number(p.month) - 1]; return; }
          if (p.temps) refaireAuTemps(p, f); else { p.gross = f.gross; p.workedDays = f.workedDays; p.prorata = f.prorata || null; }
          recalculerBulletin(p, x); refait = MONTHS_LONG[Number(p.month) - 1];
        });
        save(true); close();
        // Ce qui se répare offre « Annuler » : la fiche et ses bulletins reviennent tels qu'avant.
        toastUndo(`${suite() === 'cdd' ? `CDD ${deNomP(x.name)} prolongé jusqu'au ${C.fmtDate(x.endDate)}` : `${x.name} passe en CDI`}${brut !== actuel ? ` ; ${ditB(brut)} dès ${MONTHS_LONG[Number(des.slice(5, 7)) - 1]}` : ''}${refait ? ` ; son bulletin ${deNomP(refait)} refait au mois complet` : ''}${paye ? ` ; son bulletin ${deNomP(paye)}, déjà payé au prorata, se régularise depuis son menu` : ''}${clos ? ` ; son bulletin ${deNomP(clos)}, dans une période clôturée, se régularise depuis son menu` : ''}`, () => {
          const y = employeeById(e.id); if (y) { Object.keys(y).forEach(k => { delete y[k]; }); Object.assign(y, avant); }
          avantBul.forEach(b => { const i = data.payslips.findIndex(p => p.id === b.id); if (i >= 0) data.payslips[i] = b; });
          save(true); if (done) done();
        });
        if (done) done();
        hrDocForm(x, done, 'avenant');
      };
    });
  }
  function hrDocForm(employee, done, kindDemande, dateDemande) {
    const e = employee;
    const cur = company().currency;
    // (plateforme) 1.72.0 — les lignes proposées et l'indemnité de congés non pris viennent du moteur commun (compta.js) :
    // celles que le document imprime, et que le Cabinet propose aussi.
    const lines = C.lignesDuSolde(data, e.id, C.today());
    const bal = { remaining: C.indemniteConges(data, e.id, C.today()).solde };
    const resteAvances = C.round3(C.advancesOf(data, e.id).filter(a => !a.done).reduce((t, a) => t + a.remaining, 0));
    // (1.390.210, revue du 30/11, SOCIAL-8) Le certificat et le solde d'un salarié déjà parti se datent du jour de son départ,
    // pas d'aujourd'hui (« Tunis, le 30/11 » pour une sortie au 13/11) ; tant qu'on n'a pas touché la date, elle suit le document.
    const depart = e.endDate && e.endDate < C.today() ? e.endDate : '';
    const dateDuDoc = k => (['certificat', 'solde'].includes(k) && depart) || C.today();
    let dateTouchee = !!dateDemande;
    let dateVue = dateDemande || dateDuDoc(C.HR_DOCS.some(x => x[0] === kindDemande) ? kindDemande : 'attestation');
    // (1.249.0) La fenêtre refaite (Skander, 02/11 : « je veux un vrai aperçu du document qui va être imprimé, et ce qui
    // manque ») : les documents en cartes à gauche, ce qui manque AVANT d'exporter avec le geste qui le renseigne, et la page
    // A4 entière à droite (ou à sa largeur). Chaque PDF exporté s'inscrit sur la fiche (« Documents faits »).
    const kind0 = C.HR_DOCS.some(x => x[0] === kindDemande) ? kindDemande : 'attestation';
    // (1.258.0, la maquette O08) Le numéro du document : AAAA-NNN, par année, sur tous les salariés de l'entreprise ; il
    // naît à l'export (un aperçu ne prend pas de numéro).
    const numeroSuivant = () => { const an = C.today().slice(0, 4); const n = data.employees.reduce((t, x) => t + (x.documentsFaits || []).filter(d => String(d.numero || '').startsWith(an + '-')).length, 0); return `${an}-${String(n + 1).padStart(3, '0')}`; };
    const autres = C.activeEmployees(data).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
    modal(`<h2>Document pour ${h(e.name)}</h2><p class="small muted pa-doc-sous">l'aperçu est la page elle-même, au format A4 : ce que tu vois est ce qui sortira en PDF</p>
      <div class="pa-doc-c hf-c"><div class="pa-doc-g">
      ${autres.length > 1 ? `<div class="hf-pour" role="group" aria-label="Pour quel salarié"><span class="small muted">Pour</span>${autres.map(x => `<button type="button" class="pa-av hf-pour-b" data-hf-pour="${h(x.id)}" aria-pressed="${x.id === e.id}" title="${h(x.name)}" style="--c:${h(C.couleurDe(x.name || ''))}">${h(C.initialesDe(x.name || ''))}</button>`).join('')}</div>` : ''}
      <form id="hf">
        <input type="hidden" name="kind" value="${h(kind0)}">
        <div class="hf-cartes" role="radiogroup" aria-label="Le document">${C.HR_DOCS.map(([v, lab]) => `<button type="button" role="radio" class="hf-carte" data-hf-kind="${v}" aria-checked="${v === kind0}"><b>${h(lab)}</b></button>`).join('')}</div>
        <div class="hf-champs">${dateFieldHtml(lbl('Daté du', 'hr.docDate'), 'date', dateVue, {})}
        <label class="check hf-salaire"><input type="checkbox" name="withSalary"> Mentionner le salaire ${info('hr.withSalary')}</label></div>
      </form>
      <p class="small muted" id="hf-desc"></p>
      <div class="hf-pret" id="hf-pret"></div>
      <div id="hf-manque"></div>
      <div class="panel" id="hf-solde" hidden><h2>Solde de tout compte (${h(C.normCurrency(company().currency))})</h2>
        <p class="small muted mb">Ce que tu dois encore au salarié à son départ. Les montants sont à toi : SkanFact propose l'indemnité de congés non pris, calculée sur son dernier salaire, et l'indemnité de licenciement quand le départ en est un (le barème des Réglages). <em>À VÉRIFIER\u2060 : les indemnités dépendent du motif de la rupture et de la convention collective.</em></p>
        <div id="hf-lines"></div>
        ${bal.remaining < 0 ? `<p class="small warn-text mt">Il a pris ${pct(-bal.remaining)} jour${sPl(-bal.remaining)} de congé de plus qu'il n'en a acquis : l'indemnité ci-dessus vaut donc zéro. <em>À VÉRIFIER\u2060 avec ton comptable : ces jours peuvent se retenir sur le solde.</em></p>` : ''}
        ${(() => {
          // (1.387.39, issue 16, constat 13) « Salaire du mois en cours 0,000 » pour un salarié encore là jusqu'au 16 : son
          // dernier mois se paie sur un BULLETIN (la CNSS et l'impôt s'y retiennent), pas dans le solde, qui est brut. On
          // dit lequel manque, au lieu d'un zéro qu'on lit comme « rien à payer ».
          const fin = String(e.endDate || '').slice(0, 7);
          if (!fin) return '';
          const fait = (data.payslips || []).some(b => b.employeeId === e.id && `${b.year}-${String(b.month).padStart(2, '0')}` === fin);
          return fait ? '' : `<p class="small warn-text mt" id="hf-dernier">Son bulletin ${h(deNomP(MONTHS_LONG[Number(fin.slice(5, 7)) - 1]))} ${fin.slice(0, 4)} n'est pas encore fait : établis-le (au prorata, jusqu'au ${C.fmtDate(e.endDate)}) depuis la paie du mois. Le salaire de ce mois va sur ce bulletin, pas dans le solde, qui est en brut.</p>`;
        })()}
        ${resteAvances > 0 ? `<p class="small mt" id="hf-avances">Il reste <b>${C.money(resteAvances, cur)}</b> à rembourser sur ses avances. Ce document ne les retient pas : un bulletin les rembourse, et ce qu'il ne peut pas retenir se règle avec lui. <em>À VÉRIFIER\u2060 avec ton comptable : ce qui peut se retenir au départ.</em></p>` : ''}
      </div>
      </div><div class="hf-droite"><div class="hf-zoom" role="group" aria-label="Taille de l'aperçu"><span class="small muted">Aperçu A4</span><button type="button" class="btn btn-sm" data-hf-zoom="page" aria-pressed="true">Page entière</button><button type="button" class="btn btn-sm" data-hf-zoom="largeur" aria-pressed="false">Pleine largeur</button></div>
        <div class="pa-apercu hf-apercu" id="hf-apercu"></div></div></div>
      <div class="modal-actions"><span class="small muted hf-pied" id="hf-pied"></span><button class="btn" data-close>Annuler</button><button type="button" class="btn" id="hf-imprimer">${lfIc('pages', 15)} Imprimer</button><button class="btn btn-primary" id="ok">${lfIc('exporter', 15)} Exporter en PDF</button></div>`,
      (root, close) => {
        const total = () => C.round3(lines.reduce((a, l) => a + (Number(l.amount) || 0), 0));
        let zoom = 'page';
        const drawLines = () => {
          $('#hf-lines', root).innerHTML = `<table class="lines-edit"><tbody>
            ${lines.map((l, i) => `<tr data-i="${i}">
              <td><input type="text" data-f="label" value="${h(l.label)}"></td>
              <td style="width:130px"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-f="amount" value="${C.money(Number(l.amount) || 0, null, 3)}" aria-label="Montant (${h(C.normCurrency(company().currency))})"></td>
              <td class="line-tools"><button type="button" class="btn btn-ghost btn-sm" data-x="${i}" aria-label="Retirer la ligne">✕</button></td></tr>`).join('')}
          </tbody></table>
          <div class="inline mt"><button type="button" class="btn btn-sm" id="hf-add">+ Ligne</button>
            <span class="small muted">Total du solde : <b id="hf-total">${C.money(total(), cur)}</b></span></div>`;
          // Seul le total se recalcule à la frappe ; le tableau ne bouge qu'à l'ajout ou au retrait d'une ligne.
          $$('[data-f]', $('#hf-lines', root)).forEach(el => el.oninput = () => {
            const i = Number(el.closest('tr').dataset.i);
            lines[i][el.dataset.f] = el.dataset.f === 'amount' ? lireMontant(el.value) : el.value;
            lines[i].touche = true;
            $('#hf-total', root).textContent = C.money(total(), cur);
            apercu();
          });
          $$('[data-x]', $('#hf-lines', root)).forEach(b => b.onclick = () => { lines.splice(Number(b.dataset.x), 1); drawLines(); apercu(); });
          $('#hf-add', root).onclick = () => { lines.push({ label: '', amount: 0 }); drawLines(); };
        };
        const docHtml = () => { const v = formValues($('#hf', root)); return C.hrDocumentHtml(v.kind, e, data, company(), { date: v.date, withSalary: !!v.withSalary, lines, numero: numeroSuivant() }); };
        // Noter le document fait (son numéro, sa date) : à l'export comme à l'impression.
        const noter = v => { const x = employeeById(e.id); if (x) { x.documentsFaits = (x.documentsFaits || []).concat([{ id: C.uid(), kind: v.kind, date: v.date || C.today(), le: C.today(), numero: numeroSuivant() }]); save(true); } };
        const apercu = () => poserApercu($('#hf-apercu', root), docHtml(), { zoom });
        // Ce qui manque au document choisi, chacun avec le geste qui le renseigne ; rien ne bloque l'export.
        const MANQUE = [
          { id: 'hf-gerant', si: () => !company().managerName, dit: 'Le document dira « Je soussigné » <b>sans nom</b> : le nom du gérant n\'est pas renseigné.', geste: 'Renseigner le gérant…', fait: () => { close(); allerParametres('entreprise', 'p-identite:managerName'); } },
          { id: 'hf-civ', si: () => !e.gender, dit: `Le document parlera ${deNomP(h(e.name))} au masculin, sans « Madame » ni « Monsieur » : sa civilité n'est pas renseignée.`, geste: 'Renseigner sa civilité…', champ: 'gender' },
          { id: 'hf-cin', si: k => !e.cin && ['contrat', 'avenant', 'attestation', 'certificat', 'salaire', 'annuelle', 'solde'].includes(k), dit: 'Sa CIN n\'est pas sur sa fiche : la ligne « CIN n° … » ne s\'imprime pas.', geste: 'Renseigner sa CIN…', champ: 'cin' },
          { id: 'hf-poste', si: () => !e.position, dit: 'Son poste n\'est pas renseigné : le document écrit « — ».', geste: 'Renseigner son poste…', champ: 'position' },
        ];
        const sync = () => {
          const v = formValues($('#hf', root));
          $$('[data-hf-kind]', root).forEach(b => b.setAttribute('aria-checked', String(b.dataset.hfKind === v.kind)));
          const desc = (C.HR_DOCS.find(x => x[0] === v.kind) || [])[2] || '';
          $('#hf-desc', root).textContent = desc;
          $('#hf-solde', root).hidden = v.kind !== 'solde';
          // (plateforme) 1.72.0 — sans date de sortie, la date du document arrête le compte des congés : la ligne proposée la
          // suit (celle que le document imprimera), tant qu'on n'y a pas touché.
          if (v.date && v.date !== dateVue) {
            dateVue = v.date;
            const l = lines.find(x => x.cle === 'conges' && !x.touche), n = C.lignesDuSolde(data, e.id, v.date).find(x => x.cle === 'conges');
            if (l && n) { Object.assign(l, { label: n.label, amount: n.amount }); drawLines(); }
          }
          $('.hf-salaire', root).hidden = v.kind !== 'attestation';
          // (1.248.1) Seuls le certificat et le solde portent la date de sortie.
          if (['certificat', 'solde'].includes(v.kind) && !e.endDate) {
            $('#hf-desc', root).innerHTML = h(desc) + ` <span class="warn-text">${h(e.name)} n'a pas de date de sortie : le document portera la date du jour.</span> <button type="button" class="btn btn-sm" id="hf-sortie-go">Renseigner sa sortie…</button>`;
            $('#hf-sortie-go', root).onclick = () => { close(); employeeForm(e, () => hrDocForm(e, done, v.kind), { focus: 'endDate' }); };
          }
          const L = MANQUE.filter(m => m.si(v.kind));
          $('#hf-manque', root).innerHTML = L.length ? `<div class="hf-manque"><b>À compléter avant d'exporter</b>${L.map(m => `<div class="warn-box" id="${m.id}"><span>${m.dit}</span> <button type="button" class="btn btn-sm" id="${m.id}-go">${m.geste}</button></div>`).join('')}</div>`
            : '<p class="small ok-text hf-ok">' + lfIc('coche', 13, 2.6) + ' Tout ce que ce document imprime est renseigné.</p>';
          L.forEach(m => { $(`#${m.id}-go`, root).onclick = m.fait || (() => { const k = formValues($('#hf', root)).kind; close(); employeeForm(e, () => hrDocForm(e, done, k), { focus: m.champ }); }); });
          const tires = ['salaire', 'annuelle'].includes(v.kind) ? 'les montants viennent des bulletins, jamais tapés' : v.kind === 'solde' ? 'les lignes du solde se relisent ci-dessous, chacune modifiable' : 'ce qu\'il dit vient de sa fiche';
          $('#hf-pret', root).innerHTML = `<b>Prêt</b><span>${tires}</span><span>numéroté (n° ${h(numeroSuivant())}), daté du ${h(C.fmtDate(v.date || C.today()))}, rangé dans les documents ${deNomP(h(e.name.split(' ')[0] || e.name))}</span>`;
          const faits = (e.documentsFaits || []).filter(x => x.kind === v.kind);
          $('#hf-pied', root).textContent = faits.length ? `déjà fait ${faits.length > 1 ? `${faits.length} fois, ` : ''}le ${C.fmtDate(faits[faits.length - 1].le)}` : '';
        };
        drawLines(); sync(); requestAnimationFrame(apercu);
        $$('[data-hf-kind]', root).forEach(b => b.onclick = () => {
          $('#hf [name=kind]', root).value = b.dataset.hfKind;
          if (!dateTouchee) poserDateField($('#hf', root), 'date', dateDuDoc(b.dataset.hfKind));
          sync(); apercu();
        });
        $$('[data-hf-zoom]', root).forEach(b => b.onclick = () => { zoom = b.dataset.hfZoom; $$('[data-hf-zoom]', root).forEach(x => x.setAttribute('aria-pressed', String(x === b))); apercu(); });
        $('#hf', root).onchange = ev => { if (ev.target instanceof Element && ev.target.closest('.datefield')) dateTouchee = true; sync(); apercu(); };
        $$('[data-hf-pour]', root).forEach(b => b.onclick = () => { if (b.dataset.hfPour === e.id) return; const o = employeeById(b.dataset.hfPour), v = formValues($('#hf', root)); if (!o) return; close(); hrDocForm(o, done, v.kind, v.date); });
        // « Imprimer » : la page dans la fenêtre d'impression du navigateur ; le document se note comme à l'export.
        $('#hf-imprimer', root).onclick = () => {
          const v = formValues($('#hf', root)), w = window.open('', '_blank');
          if (!w) { toast('Ton navigateur a bloqué la fenêtre d\'impression : autorise les fenêtres de ce site, puis recommence.', true); return; }
          w.document.write(docHtml()); w.document.close(); w.focus(); w.print();
          noter(v); toast(`${C.hrDocLabel(v.kind)} envoyée à l'impression · notée dans ses documents`); close(); if (done) done();
        };
        $('#ok', root).onclick = async () => {
          const v = formValues($('#hf', root));
          const html = docHtml();
          const safe = s2 => String(s2).replace(/[^\w\-àâäéèêëïîôöùûüç ]/gi, '').trim().replace(/\s+/g, '_');
          try {
            // (1.257.1) Vu par Skander sur dev.skanfact.tn le 02/11 : « j'ai exporté le document et rien n'a été pris en
            // compte ». Un serveur sans son outil de PDF rend la main à la fenêtre d'impression du navigateur (le point de
            // contact rend null) : le document n'était pas noté, la fenêtre restait ouverte. Il est noté dans les deux cas.
            const f = await bridge.exportPdf(html, `${safe(C.hrDocLabel(v.kind))}_${safe(e.name)}.pdf`);
            noter(v);
            toast(f ? `PDF enregistré : ${f.split(/[\\/]/).pop()} · noté dans ses documents`
              : 'Le document s\'ouvre pour l\'impression : choisis « Enregistrer en PDF » dans la fenêtre du navigateur. Il est noté dans ses documents.');
            close(); if (done) done();
          } catch (err) { toast(plainError(err), true); }
        };
      }, null, { classe: 'pa-doc' });
  }

  // (plateforme) 1.222.0 — la Paie telle que sa maquette (docs/maquettes/paie.html ; docs/paie.md, « La paie appliquée ») :
  // six vues ; les avances vivent sous « Congés et absences », le registre sous « Salariés », les réglages à droite.
  // (1.256.0) Quatre vues au lieu de six (décidé avec Skander le 02/11/2026) : les congés passent sous « Présences » avec le
  // pointage, les avances sous « Salariés », l'année sous « Déclarations ». Chaque vue garde ses sous-vues, nommées.
  // (1.267.0) Trois vues (16 § 2.2, la maquette docs/maquettes/paie-v2.html ; Skander, 04/11 : « je ne trouve rien ») :
  // « Aujourd'hui » (la journée, les demandes, ce qu'il ne faut pas oublier, les gestes), « Le mois » en quatre étapes qu'on
  // clique (pointer, les bulletins, payer, déclarer), « L'équipe ». L'onglet « Aujourd'hui » garde l'identifiant `pointage`
  // de l'ancien « Présences » (il ouvrait déjà la journée) ; la vue `pointage` elle-même, la grille du mois, est l'étape 1.
  const PAIE_VUES = [['pointage', 'Aujourd\'hui'], ['bulletins', 'Le mois'], ['salaries', 'L\'équipe']];
  // (plateforme) 1.234.0 — « Salariés » n'a plus de sous-onglets (la maquette) : le registre du personnel est dans le menu ⋯.
  // 1.234.0 — ni « Congés et absences » : les avances en cours sont sous les congés, la liste entière par « Toutes… ».
  // (1.249.0) Chaque sous-vue dit ce qu'elle montre (une icône, un mot) : trois mots gris soulignés « ne donnaient pas envie ».
  // « Le mois » n'a pas de sous-vues nommées : ses quatre étapes (`etapesDuMois`) en tiennent lieu.
  const PAIE_SOUS = {
    pointage: [['pt-jour', 'La journée', 'coche', 'qui est là, ce qui change, puis valider'], ['pt-semaine', 'La semaine', 'grille', 'qui travaille quand : les horaires de chacun, posés d\'avance'], ['conges', 'Congés et absences', 'echeance', 'calendrier, demandes, soldes']],
    salaries: [['salaries', 'L\'équipe', 'equipe', 'fiches, contrats, départs'], ['avances', 'Avances et prêts', 'carte', 'en cours, retenues']]
  };
  const PAIE_VUE_DE = { 'pt-jour': 'pointage', 'pt-semaine': 'pointage', conges: 'pointage', pointage: 'bulletins', 'pt-salarie': 'bulletins', 'pt-horaires': 'bulletins', payer: 'bulletins', declarations: 'bulletins', annee: 'bulletins', avances: 'salaries', registre: 'salaries' };
  // L'étape du mois que chaque vue ouvre (la grille, « Par salarié » et « Les horaires » sont sous « Pointer »).
  const ETAPE_DE = { pointage: 'pointage', 'pt-salarie': 'pointage', 'pt-horaires': 'pointage', bulletins: 'bulletins', payer: 'payer', declarations: 'declarations' };
  // Idem sur la Paie : la liste des salariés, les avances en cours et le registre du personnel sont
  // des états du jour, pas d'un exercice. Ils affichaient un sélecteur d'année qui ne faisait rien.
  const P_SANS_ANNEE = ['salaries', 'avances', 'registre', 'baremes', 'pt-horaires', 'pt-jour', 'pt-semaine'];
  // (1.390.458) « La semaine » (semaine.js et sa feuille), demandée à sa première ouverture. Ce qu'elle retient d'un dessin à l'autre : la
  // semaine ouverte, et ce qui peut s'annuler.
  const FEUILLE_SEMAINE = '../plateforme/semaine.css', semaineEtat = {}, semaineOutils = {};
  let ecranSemaine = null;

  // (1.256.0) La page Paie reprend la maquette telle quelle (Skander, 02/11 : « reprends ses écrans, elle est soignée ») :
  // ses classes (`web/public/plateforme/paie-maquette.css`, sous `.pm`), branchées sur les vraies données. L'avatar d'un
  // salarié : ses initiales sur un dégradé de sa couleur.
  const pmAv = (initiales, couleur, cl) => `<span class="av${cl ? ` ${cl}` : ''}" style="background:linear-gradient(145deg, color-mix(in srgb, ${h(couleur)} 70%, #fff), ${h(couleur)})">${h(initiales)}</span>`;
  const pmAvDe = (nom, cl) => pmAv(C.initialesDe(nom || ''), C.couleurDe(nom || ''), cl);
  // (plateforme) 1.234.0 — une avance ou un prêt en cours : une barre par retenue, sous les congés et sur la fiche du salarié.
  // (plateforme, 03/11/2026 — correction urgente du 16 § 10.1, point 6 ; à sortir avec le Personnel, 17 lot A1) « Retirer
  // déposée » d'une déclaration sociale : LA porte de la Paie › Déclarations et du calendrier fiscal. Notée payée (1.228.0),
  // elle porte son paiement : la sortie de trésorerie et l'écriture qui solde la CNSS ou la retenue naissent d'elle. On les
  // retirait sans le dire (le calendrier ne demandait même pas). La question dit ce qui part ; « Annuler » remet la même
  // ligne. Pointé sur un relevé, ou daté d'un mois clos, le paiement ne part pas (comme « Annuler le paiement » d'un salaire).
  async function retirerDeclarationSociale(id, label, apres) {
    const f = (data.socialFilings || []).find(x => x.id === id);
    if (!f) return;
    if (enLecture('socialFilings')) { toast(refusLecture('socialFilings'), true); return; }
    const paye = !!(f.paidDate && Number(f.amount));
    if (paye && f.reconciled) { toast('Le paiement de cette déclaration est pointé sur un relevé de banque : la mention ne se retire pas sans lui. Dépointe-le d’abord dans la trésorerie.', true); return; }
    if (paye && closedBlock(f.paidDate, 'Ce paiement')) return;
    const compte = paye ? ((data.accounts || []).find(a => a.id === f.accountId) || {}).name : '';
    // (1.305.0) Payée dans la période que le cabinet a validée : chez lui, l'annulation du paiement s'écrit au premier jour ouvert.
    if (paye) await periodeValideeLue();
    const dvRet = paye ? dateDansLaPeriodeValidee([f.paidDate]) : '';
    const oui = paye
      ? await confirmDialog(`Le paiement noté pour ${label} part avec la mention : ${C.money(Number(f.amount), company().currency)}, payés le ${C.fmtDate(f.paidDate)}${compte ? ` depuis ${compte}` : ''}${f.reference ? ` (réf. ${f.reference})` : ''}. Il sort de la trésorerie et des écritures, et la déclaration redevient à payer.${dvRet ? ` ${phraseAnnulationValidee(dvRet, { sujet: 'Il', fem: false })}` : ''}${f.parCabinet ? ' Le dépôt, lui, reste celui de ton cabinet : seul le paiement s\'en va.' : ''}`, f.parCabinet ? 'Retirer le paiement' : 'Retirer la mention et le paiement', true, { titre: f.parCabinet ? 'Retirer « payée » ?' : 'Retirer « déposée et payée » ?' })
      : await confirmDialog(`Retirer la mention « déposée » pour ${label} ?`);
    if (!oui) return;
    data.socialFilings = data.socialFilings.filter(x => x.id !== id);
    save(true); apres();
    if (dvRet) { direAuComptableApres('Mention et paiement retirés', { fait: 'de retirer', fem: false, annule: true, quoi: `un paiement daté du ${C.fmtDate(dvRet)} (${label}, ${C.money(Number(f.amount), company().currency)})` }); return; }
    toastUndo(paye ? `${f.parCabinet ? 'Paiement retiré' : 'Mention et paiement retirés'} : ${label}` : `${enTete(label)} n'est plus marquée déposée`, () => {
      data.socialFilings = (data.socialFilings || []).filter(x => x.id !== id).concat([f]);
      save(true); apres();
    });
  }
  function avanceLigneHtml(a, cur) {
    // L'année se dit dès qu'une retenue tombe hors de l'année en cours : « janvier » seul, à côté d'« octobre 2025 », tromperait.
    let avecAn = false;
    const mois = ym => `${MONTHS_LONG[Number(ym.slice(5, 7)) - 1]}${avecAn ? ' ' + ym.slice(0, 4) : ''}`;
    const e = employeeById(a.employeeId) || {}, n = a.monthly > 0 ? Math.ceil(C.round3(a.amount / a.monthly) - 1e-9) : 0;
    const faites = a.monthly > 0 ? Math.min(n, Math.round(a.repaid / a.monthly)) : 0;
    const debut = a.debut || (a.date || '').slice(0, 7); // sans début choisi, la retenue part du mois de l'avance (C.paieDuMois)
    const mk = k => debut ? mois(C.addMonths(debut + '-01', k).slice(0, 7)) : '';
    avecAn = !!debut && n > 0 && [0, n - 1].some(k => C.addMonths(debut + '-01', k).slice(0, 4) !== C.today().slice(0, 4));
    const resteN = n - faites, derniere = debut && n ? mk(n - 1) : '';
    // (1.248.1) La ligne s'ouvre au clic, mais rien ne le disait : « Modifier… » le dit (recette du 02/11).
    return `<li class="clickable" data-av="${h(a.id)}" tabindex="0" title="Modifier, ou supprimer si rien n'est retenu"><div class="av-t"><b>${a.kind === 'pret' ? 'Prêt' : 'Avance'} à ${h((e.name || '').split(' ')[0])} : ${C.money(a.amount, cur)}, versé${a.kind === 'pret' ? '' : 'e'} le ${C.fmtDate(a.date)}${n ? `, à rendre en ${pl(n, 'fois', 'fois')}` : ''}</b>
      <span class="mu">reste ${C.money(a.remaining, cur)}${resteN > 0 && derniere ? ` · la dernière retenue en ${h(derniere)}` : ''} · <span class="av-mod">Modifier…</span></span></div>
      ${n && n <= 12 ? `<div class="av-b">${Array.from({ length: n }, (_, k) => `<span class="${k < faites ? 'fait' : ''}"><i></i><small>${h(mk(k))} · ${C.money(Math.min(a.monthly, C.round3(a.amount - k * a.monthly)), '')}${k < faites ? ' retenu' : ''}</small></span>`).join('')}</div>`
        : n ? `<div class="pa-ech">${Array.from({ length: Math.min(24, n) }, (_, k) => `<i class="${k < faites ? 'fait' : ''}"></i>`).join('')}</div><small class="mu">${pl(n, 'retenue')} de ${C.money(a.monthly, cur)}${debut ? ` · de ${h(mk(0))} à ${h(derniere)}` : ''}</small>` : ''}</li>`;
  }
  const pagePaie = () => {
    const cur = company().currency;
    const s = paieState;
    // (Skander, 23/12/2026) Jusqu'à cinq salariés, quand l'entreprise n'a jamais pointé, la paie s'ouvre sur « Le mois » : qui veut
    // noter une absence et payer deux personnes lisait « aucune journée validée sur 20 ». Dès qu'on pointe, « Aujourd'hui » revient.
    const ongletDArrivee = () => {
      const enPoste = data.employees.filter(e => e.active !== false && !(e.endDate && e.endDate < C.today())).length;
      const pointe = !!C.payrollSettings(data).pointageRegle || (data.timesheets || []).some(t => t.jours && Object.keys(t.jours).length);
      return enPoste > 0 && enPoste <= 5 && !pointe ? 'bulletins' : 'pt-jour';
    };
    if (!s.tab) s.tab = ongletDArrivee();
    // Le mois s'ouvre là où il y a quelque chose à faire (`C.moisDePaie`) tant qu'on ne l'a pas
    // choisi : figé sur le mois précédent, un premier salarié embauché ce mois-ci n'avait nulle part
    // où recevoir son bulletin (10.12.0).
    // (1.251.0) Le pointage, tant qu'on n'a pas choisi de mois, s'ouvre sur le mois du jour (recette du 02/11, 1.249.0).
    // Le mois d'entrée se fixe en arrivant sur la page (établir les bulletins fait avancer le « mois à traiter » : recalculé
    // ensuite, la page sauterait au mois suivant sous les yeux). Le pointage, tant qu'aucun mois n'est choisi, montre le
    // mois du jour, et on retrouve le mois d'entrée en le quittant.
    const entree = C.moisDePaie(data);
    // (1.390.480, constat 160) Ce qui se dépose a son année à lui. En janvier, la CNSS du 4e trimestre et la déclaration annuelle sont de l'an passé, alors que le mois montré est
    // déjà de la nouvelle : l'onglet ouvrait « le 4e trimestre 2027 », sans un bulletin, et le client croyait n'avoir rien à déposer avant le 15 janvier. Tant qu'aucun mois ni
    // trimestre n'est choisi, c'est celui qu'il FAUT déposer (10.14.1). Fixé en arrivant, comme le mois : le noter déposé ne fait pas sauter la page au suivant.
    const duesEntree = C.socialDue(data), cnssDue = duesEntree.find(x => x.kind === 'cnss'), annuelleDue = duesEntree.find(x => x.kind === 'employeur');
    const trimDecl = () => (Number(s.quarter) ? { yq: Number(s.year), q: Number(s.quarter) } : cnssDue ? { yq: cnssDue.year, q: cnssDue.quarter }
      : { yq: Number(s.year), q: Math.ceil((Number(s.month) || Number(C.today().slice(5, 7))) / 3) });
    const anDecl = () => (s.moisTouche || !annuelleDue ? Number(s.year) : annuelleDue.year);
    // (1.267.0) « Le mois » et ses quatre étapes lisent le même mois, celui qui est à traiter ; seul « Aujourd'hui » vit au jour.
    const moisParDefaut = () => { if (!s.moisTouche) { const mp = ['pt-jour', 'conges'].includes(s.tab) ? { year: Number(C.today().slice(0, 4)), month: Number(C.today().slice(5, 7)) } : entree; s.year = String(mp.year); s.month = String(mp.month); } };
    moisParDefaut();
    // Chaque année où un salarié était en poste, pas seulement celles qui portent déjà un bulletin :
    // sinon les bulletins en retard d'une année passée n'avaient aucune porte (10.14.1).
    const years = C.anneesDePaie(data);
    if (!years.includes(s.year)) s.year = years[0];
    // (1.251.0) UN mois pour toute la page, choisi dans la bande des douze mois (Skander, 02/11 : quatre façons de choisir
    // un mois — une liste ici, des flèches là — qui ne se suivaient pas : octobre dans un onglet, novembre dans l'autre).
    // Le pointage, le calendrier des congés et la déclaration lisent ce mois-là.
    // (1.267.0) La journée n'a plus la bande : elle lit son jour (celui qu'on a ouvert, sinon aujourd'hui) et passe d'un mois à
    // l'autre par ‹ ›.
    const syncMois = () => {
      s.ptY = Number(s.year); s.ptM = Number(s.month); s.moisCal = String(s.month); s.moisDeclare = String(s.month);
      if (s.tab === 'pt-jour') { const iso = s.ptJourIso || C.today(); s.ptY = Number(iso.slice(0, 4)); s.ptM = Number(iso.slice(5, 7)); }
    };
    syncMois();

    // L'en-tête suit l'onglet ouvert. Il était écrit UNE fois, hors du redessin : sur « Congés »,
    // le gros bouton vert en haut à droite disait « + Salarié » pendant que le vrai geste de
    // l'onglet — « + Congé ou absence » — était un bouton vert plus petit, dans le panneau. Deux
    // boutons verts sur un écran, et le mauvais à la place canonique. Le Catalogue sait faire ça
    // depuis la 1.9.0 (`head()` redessiné à chaque onglet) : on reprend son mécanisme.
    const P_ACTION = {
      salaries: ['new-emp', 'Embaucher'],
      conges: ['new-lv', 'Un congé ou une absence'],
      avances: ['new-av', 'Une avance']
    };
    // Le geste suivant du mois, calculé : établir ce qui manque, puis payer, puis remettre (la maquette, « un seul bouton
    // principal »). Ailleurs, le geste de la vue. Sans aucun salarié, « Un salarié » n'est pas vert : la carte vide porte
    // déjà « Mon premier salarié » en vert (U-11, 10.12.0).
    // (1.267.0) Le mois en quatre étapes (la maquette paie-v2, « Le mois ») : pointer, les bulletins, payer (et remettre chaque
    // bulletin), déclarer. Chacune se lit des étapes du moteur (`C.paieDuMois`), les mêmes faits que l'ancienne frise ; une seule
    // est « en cours », la première qui n'est pas faite. Fonctions déclarées : l'en-tête les lit avant le corps de la route.
    function etapesDuMois(y, m) {
      // (1.355.7) La retenue que le cabinet a déposée et qu'il reste à verser se dit sur l'étape « Déclarer ».
      const [pt0, bu, pa, re, de] = C.paieDuMois(data, y, m, { bap: bapDuMois(y, m), depot: depotDeLaDeclaration(`dm-${y}-${String(m).padStart(2, '0')}`, relireDepotPaie) }).etapes;
      // (1.330.0) Le pointage validé (verrouillé) est une étape FAITE, même avant les bulletins ; et l'étape ne se dit pas
      // « facultatif » quand ses journées non validées retiennent les bulletins (joué à la souris : « facultatif » au-dessus de
      // « Les bulletins attendent : 1 chose à régler dans le pointage », puis encore « facultatif » une fois le mois validé).
      const nRetient = ptEnvoye(y, m) ? 0 : bloquantsDe(y, m).length;
      const pt = ptEnvoye(y, m) ? { ...pt0, fait: true, dit: 'le mois est validé' }
        : nRetient && !pt0.fait ? { ...pt0, dit: `${pl(nRetient, 'chose')} à régler avant les bulletins` } : pt0;
      const paye = { titre: 'Payer', fait: pa.fait && re.fait, dit: !pa.fait || re.fait ? pa.dit : `${pa.dit} · ${re.dit}` };
      let ici = false;
      // (1.268.0 ; Skander, 04/11/2026) Avec un cabinet, chaque étape dit qui la fait : en paie tenue, tu pointes et tu paies,
      // ton comptable prépare les bulletins et dépose la déclaration ; en paie vérifiée, tu fais tout, il relit tes bulletins.
      // Pendant son tour, l'étape dit où il en est, au lieu d'un compte de bulletins « à établir » qui n'est pas à toi.
      const mode = modeDuMois(y, m), QUI = { tenue: { pointage: 'toi', bulletins: 'ton comptable', payer: 'toi', declarations: 'ton comptable' },
        seule: { pointage: 'toi', bulletins: 'toi, ton comptable vérifie', payer: 'toi', declarations: 'toi' } }[mode] || {};
      const dits = {};
      if (mode === 'tenue' && C.missingPayslips(data, y, m).length) dits.bulletins = ptEnvoye(y, m) ? 'il les prépare, puis te les envoie' : moisFini(y, m) ? 'après l\'envoi de ton pointage' : 'après la fin du mois et ton pointage';
      return [['pointage', pt], ['bulletins', bu], ['payer', paye], ['declarations', de]].map(([id, e]) => {
        const etat = e.fait ? 'fait' : ici ? '' : 'ici'; if (!e.fait) ici = true;
        return { id, titre: e.titre, dit: e.fait ? e.dit : dits[id] || e.dit, etat, qui: QUI[id] || '' };
      });
    }
    // Ce que le mois attend de toi, et à quelle étape : la correction proposée, ton accord, établir, payer, remettre. Rien quand
    // ton cabinet prépare (il te les envoie) ni quand tout est fait.
    // (1.267.0, morceau C) Ce qui retient les bulletins d'un mois (16 § 3.7, décision 4) : ce qui change un montant, la liste
    // « À régler » du pointage (une journée pas validée, une sortie que la pointeuse n'a pas reçue, une demande sans réponse),
    // tant que le pointage du mois n'est pas validé. La même fonction donne la liste, son compteur et le refus.
    // L'en-tête se dessine une première fois avant que les outils du pointage soient posés (plus bas) : il lit alors une liste
    // vide, et le dessin qui suit aussitôt (draw) dit la vraie.
    function bloquantsDe(y, m) {
      // (1.390.105, revue du 30/11, UXE-11) Une entreprise qui n'a jamais réglé son pointage (« Le pointage se règle en 4
      // questions » sans réponse) et n'a rien pointé ce mois-là ne pointe pas : ses bulletins s'établissent sur le contrat. On
      // lui faisait valider vingt-cinq journées vides, puis « le pointage de novembre », avant d'établir deux bulletins. Une
      // absence notée dans la grille change un montant (les heures tapées d'un jour aussi, 1.390.426) : ce mois-là, il retient toujours.
      const rienPointe = !(data.timesheets || []).some(t => Number(t.year) === Number(y) && Number(t.month) === Number(m) && [t.jours, t.heures].some(o => o && Object.keys(o).length));
      if (!C.payrollSettings(data).pointageRegle && rienPointe) return [];
      try { return ptVerrouille(ymPt(y, m)) ? [] : aReglerMois(y, m); } catch (_) { return []; }
    }
    // (1.268.0) Le pointage d'un mois est envoyé au cabinet quand il est validé (verrouillé) ; un mois est fini après son
    // dernier jour. Comme « À régler », l'en-tête les lit avant que les outils du pointage soient posés.
    function ptEnvoye(y, m) { try { return ptVerrouille(ymPt(y, m)); } catch (_) { return false; } }
    function moisFini(y, m) { return C.today() > C.addDays(`${y}-${String(m).padStart(2, '0')}-01`, C.daysInMonth(y, m) - 1); }
    // Les bulletins du mois en cours sont le geste proposé à partir du 25 (16 § 3.7). (Skander, 23/12/2026) Avant, ils se préparent
    // quand même, d'un bouton ordinaire, en disant ce qui peut encore changer ; un mois à venir, jamais.
    function ceQuiPeutChanger(y, m) { const fin = C.daysInMonth(y, m); return `D'ici le ${fin}, une absence, des heures en plus, une prime, une avance ou un départ change un montant. Les jours qui restent sont comptés présents ; ce qui change ensuite se corrige sur le bulletin tant qu'il n'est pas payé, sinon sur le mois suivant.`; }
    function moisAVenir(y, m) { return `${y}-${String(m).padStart(2, '0')}` > C.today().slice(0, 7); }
    function avant25(y, m) {
      const auj = C.today(), ym = `${y}-${String(m).padStart(2, '0')}`;
      return ym > auj.slice(0, 7) || (ym === auj.slice(0, 7) && Number(auj.slice(8, 10)) < 25);
    }
    // (1.267.0, morceau C) « Plus tard » sur un rappel (la maquette) : il revient lundi prochain. Une commodité de ce poste,
    // par entreprise (rien ne part au serveur) ; « À ne pas oublier » et la pastille d'« Aujourd'hui » lisent la même liste.
    function tardCle() { return `skanfact.paie-tard.${new URLSearchParams(location.search).get('e') || ''}`; }
    function tardsLus() { try { return JSON.parse(localStorage.getItem(tardCle()) || '{}') || {}; } catch (_) { return {}; } }
    function cleRappel(x) { return [x.focus || '', x.salarie || '', x.essai ? 'essai' : '', x.conge || '', x.saisie || '', x.titre || ''].join('|'); }
    function lundiProchain() { const t = C.today(), wd = new Date(t + 'T00:00:00Z').getUTCDay(); return C.addDays(t, ((8 - wd) % 7) || 7); }
    function rappelsDuJour() { const T = tardsLus(), auj = C.today(); return C.paieATraiter(data, auj).filter(x => !x.demande && !(T[cleRappel(x)] > auj)); }
    function actionDuMois(y, m) {
      const mo = C.payslipsOf(data, y, m), miss = C.missingPayslips(data, y, m), nom = MONTHS_LONG[m - 1];
      const de = /^[aeiouyéè]/i.test(nom) ? `d'${nom}` : `de ${nom}`;
      const corr = mo.find(x => correctionEnAttente(x));
      if (!miss.length && corr) return { etape: 'bulletins', sorte: 'correction', ic: 'comptable', dit: `Voir la correction${corr.correction.par ? ` ${deNomP(corr.correction.par)}` : ''}` };
      if (!miss.length && aApprouverDe(mo, y, m).length) return { etape: 'bulletins', sorte: 'approuver', ic: 'coche', dit: `Approuver les bulletins ${de}` };
      if (!miss.length && enPreparationDe(mo, y, m).length) return null;
      // (1.268.0 ; Skander, 04/11/2026) Ton cabinet tient la paie : ton geste est d'envoyer le pointage d'un mois fini (le
      // valider) ; les bulletins, il les prépare. Le bouton vert ne propose que tes gestes : rien tant que c'est son tour.
      if (miss.length && modeDuMois(y, m) === 'tenue') {
        if (!moisFini(y, m) || ptEnvoye(y, m)) return null;
        return bloquantsDe(y, m).length ? { etape: 'pointage', sorte: 'regler', ic: 'alerte', dit: `Régler le pointage ${de}` }
          : { etape: 'pointage', sorte: 'envoyer', ic: 'envoi', dit: `Envoyer le pointage ${de} au cabinet` };
      }
      // (1.267.0, morceau C) Un mois dont les bulletins ne s'établissent pas encore (avant le 25) n'attend rien d'eux ; ceux
      // qui sont établis se paient et se remettent.
      if (miss.length && !avant25(y, m)) {
        if (bloquantsDe(y, m).length) return { etape: 'pointage', sorte: 'regler', ic: 'alerte', dit: `Régler le pointage ${de}` };
        return { etape: 'bulletins', sorte: 'etablir', ic: 'pages', dit: `Établir les bulletins ${de}` };
      }
      if (mo.some(x => !x.paidDate)) return { etape: 'payer', sorte: 'payer', ic: 'carte', dit: `Payer les salaires ${de}` };
      // (1.355.2) Un seul bulletin à remettre se dit au singulier : le bandeau disait « les bulletins » au-dessus de
      // « 1 bulletin à remettre », et le bouton de la page « Remettre le bulletin ».
      const aRem = mo.filter(x => x.paidDate && !x.remisLe).length;
      if (aRem) return { etape: 'payer', sorte: 'remettre', ic: 'envoi', dit: aRem > 1 ? `Remettre les ${aRem} bulletins ${de}` : `Remettre le bulletin ${de}` };
      return null;
    }
    // Le bouton vert d'« Aujourd'hui », selon le jour (la maquette, « principal ») : d'abord le mois d'avant s'il n'est pas fini
    // (`avant` : il se dit dans un bandeau) ; puis le mois en cours, dès que ses bulletins existent, ou à partir du 25 pour les
    // établir (16 § 3.7 : les bulletins se préparent dès le 25). Le mois d'avant se lit lui-même : `C.moisDePaie` passe au mois
    // en cours dès qu'il lui manque un bulletin, salaires d'avant payés ou non. Avant le premier bulletin fait dans SkanFact,
    // la paie était tenue ailleurs : le mois d'avant n'a rien à finir ici (la règle de la bande des mois).
    function principalDuJour() {
      if (enLecture('payslips')) return null;
      const auj = C.today(), yA = Number(auj.slice(0, 4)), mA = Number(auj.slice(5, 7)), yP = mA === 1 ? yA - 1 : yA, mP = mA === 1 ? 12 : mA - 1;
      if (`${yP}-${String(mP).padStart(2, '0')}` >= premierMoisPaie) { const a = actionDuMois(yP, mP); if (a) return { ...a, y: yP, m: mP, avant: true }; }
      const a = actionDuMois(yA, mA);
      if (a && (!['etablir', 'regler'].includes(a.sorte) || Number(auj.slice(8, 10)) >= 25)) return { ...a, y: yA, m: mA };
      return null;
    }
    const pHead = () => {
      const y = Number(s.year), m = Number(s.month);
      const enPoste = data.employees.filter(e => e.active !== false && !(e.endDate && e.endDate < C.today())).length;
      let prin = '';
      if (!data.employees.length) prin = `<button class="btn" id="new-emp">${lfIc('croix', 15, 2.4)} Embaucher</button>`;
      // (1.267.0) Sur « Le mois », le bouton vert est le geste suivant de l'étape ouverte : sur « Bulletins », établir ou
      // approuver, puis (les bulletins prêts) payer et remettre, l'étape suivante ; sur « Payer », payer puis remettre.
      // « Pointer » et « Déclarer » portent le leur dans leur carte (valider, déposer).
      else if (s.tab === 'bulletins' || s.tab === 'payer') {
        const miss = C.missingPayslips(data, y, m), mo = C.payslipsOf(data, y, m);
        const aPayer = mo.filter(x => !x.paidDate), aRemettre = mo.filter(x => x.paidDate && !x.remisLe);
        const corr = mo.find(x => correctionEnAttente(x)), aApprouver = aApprouverDe(mo, y, m), enPrep = enPreparationDe(mo, y, m);
        const avantPaie = !miss.length && corr ? `<button class="btn btn-primary" id="p-corr-ok">${lfIc('coche', 15, 2.4)} Accepter la correction${corr.correction.par ? ` ${/^[aeiouâàéèêîôû]/i.test(String(corr.correction.par).normalize('NFC')) ? 'd\'' : 'de '}${h(corr.correction.par)}` : ''}</button>`
          : !miss.length && enPrep.length && !aApprouver.length ? `<button class="btn btn-primary" id="p-prep" disabled title="Ton cabinet te les envoie quand ils sont prêts : tu les approuves alors">${lfIc('comptable', 15)} Ton cabinet prépare ${enPrep.length > 1 ? `les ${enPrep.length} bulletins` : 'le bulletin'}</button>`
            : !miss.length && aApprouver.length ? `<button class="btn btn-primary" id="p-bap">${lfIc('coche', 15, 2.4)} ${aApprouver.length > 1 ? `J'approuve les ${aApprouver.length} bulletins` : 'J’approuve le bulletin'}</button>`
              : miss.length && modeDuMois(y, m) === 'tenue' ? (ptEnvoye(y, m) ? `<button class="btn btn-primary" id="p-prep" disabled title="Ton cabinet te les envoie quand ils sont prêts : tu les approuves alors">${lfIc('comptable', 15)} Ton cabinet prépare ${miss.length > 1 ? `les ${miss.length} bulletins` : 'le bulletin'}</button>`
                : moisFini(y, m) ? `<button class="btn btn-primary" id="p-envoyer">${lfIc('envoi', 15)} Envoyer d'abord le pointage au cabinet</button>` : '')
              : miss.length && moisAVenir(y, m) ? ''
              : miss.length && bloquantsDe(y, m).length ? `<button class="btn${avant25(y, m) ? '' : ' btn-primary'}" id="p-regler">${lfIc('alerte', 15)} Régler d'abord ${pl(bloquantsDe(y, m).length, 'chose')} du pointage</button>`
              : miss.length ? `<button class="btn${avant25(y, m) ? '' : ' btn-primary'}" id="p-gen">${lfIc('croix', 15, 2.4)} ${miss.length > 1 ? `Établir les ${miss.length} bulletins` : 'Établir le bulletin'}</button>` : '';
        prin = avantPaie ? (s.tab === 'bulletins' ? avantPaie : '')
          : aPayer.length ? `<button class="btn btn-primary" id="p-payer">${lfIc('carte', 15)} Payer les salaires · ${C.money(C.round3(aPayer.reduce((a, x) => a + x.c.net, 0)), cur)}</button>`
            : aRemettre.length ? `<button class="btn btn-primary" id="p-remettre">${lfIc('envoi', 15)} ${aRemettre.length > 1 ? `Remettre les ${aRemettre.length} bulletins` : 'Remettre le bulletin'}</button>` : '';
      } else if (s.tab === 'pt-jour') {
        // (1.267.0) « Aujourd'hui » : le geste du mois, quand c'est son jour (la maquette, « principal ») ; celui d'un mois
        // passé pas fini est dans son bandeau, sous les yeux ; sinon, le vert est « Valider la journée », dans sa carte.
        const p = principalDuJour();
        if (p && !p.avant) prin = `<button class="btn btn-primary" id="p-jour-go">${lfIc(p.ic, 15, 2.2)} ${h(p.dit)}</button>`;
      } else if (P_ACTION[s.tab]) prin = `<button class="btn btn-primary" id="${P_ACTION[s.tab][0]}">${lfIc('croix', 15, 2.4)} ${P_ACTION[s.tab][1]}</button>`;
      // (1.267.0) « Embaucher » sur chaque vue (la maquette) ; sur « L'équipe », c'est le vert « Embaucher » (1.390.52, DIR-23 : un seul mot).
      const embaucher = data.employees.length && s.tab !== 'salaries' && s.tab !== 'baremes' && !enLecture('employees') ? `<button type="button" class="btn" id="p-embaucher">${lfIc('croix', 15, 2.4)} Embaucher</button>` : '';
      // (plateforme) 1.232.0 — un geste qu'on ne peut pas faire ne s'offre pas (docs/revue-paie.md, P4) : en lecture, aucun
      // bouton principal ; sans réseau, il se voit mais attend, et dit pourquoi (P5 : la paie reste en ligne, docs/hors-ligne.md).
      if (prin && enLecture('payslips')) prin = '';
      if (prin && sansReseau()) prin = prin.replace('<button class="btn btn-primary"', '<button class="btn btn-primary" disabled title="Pas de réseau : ce geste passe par le serveur, il attend la connexion"');
      // (1.248.0) « ton cabinet » seulement quand un cabinet est relié (recette du 02/11 : la phrase le disait sans cabinet).
      const qui = !sansCabinetRelie() ? { tenue: 'tenue par ton cabinet', seule: 'tu la fais, ton cabinet la vérifie', sans: 'tu la fais sans cabinet' }[modeDuMois(y, m)] : 'tu la fais, aucun cabinet n\'est relié';
      // (plateforme) 1.234.0 — le sous-titre de la maquette : l'effectif, qui tient la paie, le jour. Le même sur chaque vue.
      const jour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      const sous = data.employees.length ? `${pl(enPoste, 'salarié')}${qui ? ` · ${qui}` : ''} · ${jour}` : 'Tes salariés, leurs bulletins, ce que la paie te coûte';
      // (1.257.0) Les réglages ont leur titre, comme la maquette : « Accueil › Paie › Réglages », « Réglages de la paie ».
      const regl = s.tab === 'baremes';
      return `<div class="titre"><div class="chemin"><a href="#/dashboard">Accueil</a>${ICONE_CHEVRON}${regl ? `<a href="#/paie" id="p-chemin-paie">Paie</a>${ICONE_CHEVRON}<span>Réglages</span>` : '<span>Paie</span>'}</div><h1>${regl ? 'Réglages de la paie' : 'Paie'}${window.__pastilles && window.__pastilles.enBeta('paie') ? ' ' + window.__pastilles.beta : ''}</h1><p class="sous">${sous}</p></div>
        <div class="actions">${data.employees.length && peutEcrireAuCabinet() ? `<button type="button" class="btn" id="p-ecrire">${lfIc('message', 15)} Écrire à mon comptable</button>` : ''}${embaucher}${data.employees.length ? `<button type="button" class="btn btn-ghost pa-plus" id="p-plus" aria-haspopup="menu" aria-label="Autres gestes de la paie" title="Autres gestes de la paie">${lfIc('plus', 16)}</button>` : ''}${prin}</div>`;
    };
    // Le mois choisi, à gauche des vues : l'année partout où elle compte, le mois sur « Le mois ».
    // (plateforme) 1.233.0 — le pointage prend son mois ici, à côté de l'année : il avait un second sélecteur dans sa carte,
    // et les deux pouvaient se contredire (docs/revue-paie.md, U2).
    // (1.249.0) Le pointage a SON mois, celui du jour par défaut (recette du 02/11 : « j'atterris sur octobre alors qu'on
    // est en novembre » — il suivait le mois de paie, octobre tant qu'octobre n'est pas fini). On y passe d'un mois à
    // l'autre par ‹ ›, et « Ce mois-ci » y revient ; la largeur ne bouge pas (le bouton reste, grisé sur le mois du jour).
    const ptYm = () => `${s.ptY}-${String(s.ptM).padStart(2, '0')}`;
    // (1.390.393, essai de l'agence, Y45) La déclaration des salaires d'un mois, telle qu'elle reste à faire. UNE règle pour la frise,
    // la pastille du mois et « Ce que tu verses, et quand » : la frise disait « mars : non déclarée » et la liste passait mars.
    // La déclaration mensuelle est UNE (employeur et TVA, 1.390.337) : marquée déposée au calendrier fiscal (`tva@` du mois
    // suivant), elle l'est aussi ici ; déposée ET payée par le cabinet (1.390.235), elle est faite.
    const declarationDuMois = (y, m) => {
      const ym = `${y}-${String(m).padStart(2, '0')}`, suivant = C.addMonths(`${ym}-01`, 1, 1).slice(0, 7);
      if ((data.socialFilings || []).some(f => f.id === `dm-${ym}`)) return { etat: 'notee' };
      if ((data.fiscalFilings || []).some(f => String(f.id || '').startsWith(`tva@${suivant}`))) return { etat: 'calendrier' };
      const dE = C.declarationMensuelleSalaires(data, y, m);
      if (!dE.salaries) return { etat: 'sans-salaire', dE };
      const depot = depotDeLaDeclaration(`dm-${ym}`, relireDepotPaie);
      return depot && depot.payeeLe ? { etat: 'payee-cabinet', dE, depot } : { etat: 'a-faire', dE, depot, passee: dE.dueDate < C.today() };
    };
    // (1.251.0) L'état d'un mois de paie, lu des mêmes fonctions que « À traiter » et « Ce que tu verses » : fait (tout
    // payé, la retenue déclarée), à faire (un bulletin manque, un salaire reste à payer, la déclaration attend), en retard
    // (sa date de déclaration est passée), en cours (le mois du jour), à venir, ou rien (personne en poste).
    const etatMoisPaie = (y, m) => {
      const ym = `${y}-${String(m).padStart(2, '0')}`, mc = C.today().slice(0, 7);
      const premier = `${ym}-01`, dernier = C.addDays(premier, C.daysInMonth(y, m) - 1);
      const enPoste = data.employees.some(e => (!e.hireDate || e.hireDate <= dernier) && (!e.endDate || e.endDate >= premier));
      if (ym > mc) return ['vide', 'à venir'];
      if (!enPoste) return ['vide', '—'];
      // Avant le premier bulletin fait dans SkanFact, la paie était tenue ailleurs : rien à faire ici (un client arrivé en
      // octobre ne voit pas neuf mois « à faire »), comme la CNSS d'un trimestre sans bulletin (1.248.0).
      if (ym < premierMoisPaie) return ['vide', '—'];
      if (ym === mc) return ['', 'en cours'];
      if (C.missingPayslips(data, y, m).length) return ['ambre', 'à faire'];
      if (C.payslipsOf(data, y, m).some(b => !b.paidDate)) return ['ambre', 'à payer'];
      const d = declarationDuMois(y, m);
      if (d.etat === 'sans-salaire') return ['ok', 'payée'];
      if (d.etat !== 'a-faire') return ['ok', 'déclarée'];
      // (1.355.7, 1.390.48) Déposée par le cabinet, elle reste « à verser » (« en retard » après sa date limite), jamais « à
      // déclarer » ni « non déclarée ».
      return d.depot ? (d.passee ? ['rouge', 'en retard'] : ['ambre', 'à verser']) : d.passee ? ['rouge', 'non déclarée'] : ['ambre', 'à déclarer'];
    };
    const premierMoisPaie = (data.payslips || []).map(b => `${b.year}-${String(b.month).padStart(2, '0')}`).sort()[0] || C.today().slice(0, 7);
    const MOIS_CD = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    const pMois = () => {
      const y = Number(s.year), annee = s.tab === 'annee', i = years.indexOf(s.year);
      const cases = MOIS_CD.map((nom, k) => {
        const [ton, dit] = etatMoisPaie(y, k + 1), on = !annee && Number(s.month) === k + 1;
        return `<button type="button" class="cp-mo ${ton}${on ? ' on' : ''}" data-p-mois="${k + 1}" aria-pressed="${on}" title="${h(`${MONTHS_LONG[k]} ${y} : ${dit}`)}"><b>${h(nom)}</b><small>${h(dit)}</small></button>`;
      }).join('');
      // Les années : ‹ › autour de l'année (les plus récentes d'abord dans `years`).
      return `<div class="cp-an pa-bande" role="group" aria-label="Le mois de la paie, ${y}"><span class="cp-an-t pa-bande-an">`
        + `<button type="button" class="pt-nav-b" id="p-an-prec" aria-label="Année précédente" ${i >= years.length - 1 ? 'disabled' : ''}>${ICONE_CHEVRON}</button>`
        + `<b id="p-an">${y}</b><button type="button" class="pt-nav-b pt-nav-s" id="p-an-suiv" aria-label="Année suivante" ${i <= 0 ? 'disabled' : ''}>${ICONE_CHEVRON}</button></span>`
        + `${cases}<button type="button" class="cp-ex${annee ? ' on' : ''}" data-p-mois="" aria-pressed="${annee}">Toute l'année</button></div>`;
    };
    // (plateforme) 1.226.0 — « Qui fait ta paie ? » (la maquette) : trois façons, ce que chacune change ; le choix vaut à
    // partir du mois suivant, les bulletins passés ne bougent pas, et on peut revenir en arrière.
    const PAIE_MODES = [['tenue', 'Mon cabinet la tient', 'tu pointes et tu paies ; ton comptable prépare, tu approuves, il valide et déclare'],
      ['seule', 'Je la fais, mon cabinet la vérifie', 'tu prépares les bulletins ; ton comptable les vérifie et propose ses corrections, que tu acceptes'],
      ['sans', 'Je la fais sans cabinet', 'SkanFact contrôle tes bulletins ; tu déclares toi-même (déclaration du mois, fichier CNSS)']];
    // (plateforme) 1.227.0 — le mode qui vaut pour UN mois : le choix compte à partir de `paieModeDes`, avant c'est l'ancien.
    // Le bon à payer n'existe que si l'entreprise a dit que son cabinet tient la paie (un choix écrit, jamais déduit).
    // (1.355.6) Sans choix écrit, une mission qui confie la paie la fait « tenue » par le cabinet (le Cabinet le dit déjà) ; le bon
    // à payer, lui, reste exigé seulement quand il est choisi (`bapExige`, comme `accordRequis` au Cabinet).
    const modeDuMois = (y, m) => { if (sansCabinetRelie()) return 'sans'; const co = company(), ym = `${y}-${String(m).padStart(2, '0')}`; return (co.paieModeDes && ym < co.paieModeDes ? (co.paieModeAvant || '') : (co.paieMode || '')) || (paieConfieeAuCabinet() ? 'tenue' : ''); };
    const bapDuMois = (y, m) => bapExige(y, m);
    // (plateforme) 1.235.0 — le bon à payer attend l'envoi du cabinet (docs/revue-paie-cabinet.md, P1) : un bulletin qu'il
    // prépare encore (sans `pourAccordLe`) ne s'approuve pas ; ceux qu'il a envoyés, oui. Un bulletin validé au cabinet est figé.
    const aApprouverDe = (mo, y, m) => (bapDuMois(y, m) ? mo.filter(x => !x.paidDate && !x.bonAPayerLe && x.pourAccordLe) : []);
    const enPreparationDe = (mo, y, m) => (bapDuMois(y, m) ? mo.filter(x => !x.paidDate && !x.bonAPayerLe && !x.pourAccordLe) : []);
    const paieMode = () => { if (sansCabinetRelie()) return 'sans'; const co = company(); return co.paieMode && PAIE_MODES.some(x => x[0] === co.paieMode) ? co.paieMode : (paieConfieeAuCabinet() || (co.cabinet && co.cabinet.publicKey) ? 'tenue' : 'sans'); };
    function quiFaitLaPaie() {
      const avant = paieMode();
      const des = C.addMonths(C.today().slice(0, 7) + '-01', 1, 1).slice(0, 7);
      modal(`<h2>Qui fait ta paie ?</h2><p class="small muted">aujourd'hui : ${h((PAIE_MODES.find(x => x[0] === avant) || [])[1] || '')}</p>
        <form id="qf" class="pa-choix">${PAIE_MODES.map(([k, n, d]) => `<label class="pa-choix-l"><input type="radio" name="mode" value="${k}" ${k === avant ? 'checked' : ''}><span><b>${h(n)}</b><small>${h(d)}</small></span></label>`).join('')}</form>
        <p class="small muted">Le changement vaut à partir ${h(deNomP(MONTHS_LONG[Number(des.slice(5, 7)) - 1]))} : le mois en cours se finit comme il a commencé. Tes bulletins passés ne bougent pas, et tu peux revenir en arrière. Avec un cabinet, ce que dit ta lettre de mission compte (À VÉRIFIER\u2060 avec lui).</p>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="qf-ok">${lfIc('coche', 15, 2.4)} <span>Garder ainsi</span></button></div>`, (root, fermer) => {
        // (1.257.0) Le bouton dit ce qu'il fait (la maquette) : « Garder ainsi » tant que rien ne change, « Enregistrer » sinon.
        $('#qf', root).onchange = () => { const m = formValues($('#qf', root)).mode; $('#qf-ok span', root).textContent = m && m !== avant ? 'Enregistrer' : 'Garder ainsi'; };
        $('#qf-ok', root).onclick = () => {
          const m = formValues($('#qf', root)).mode;
          if (!m || m === avant) { fermer(); return; }
          const co = company(), prec = { paieMode: co.paieMode, paieModeDes: co.paieModeDes, paieModeAvant: co.paieModeAvant };
          co.paieModeAvant = co.paieMode || ''; co.paieMode = m; co.paieModeDes = des;
          save(true); fermer(); draw();
          toastUndo(`À partir ${deNomP(MONTHS_LONG[Number(des.slice(5, 7)) - 1])} : ${(PAIE_MODES.find(x => x[0] === m) || [])[1]}`, () => { Object.assign(co, prec); ['paieMode', 'paieModeDes', 'paieModeAvant'].forEach(k => { if (prec[k] == null) delete co[k]; }); save(true); draw(); });
        };
      });
    }
    // Une pastille ne compte que ce qui est à faire, jamais un effectif (la maquette, « pastilles »).
    const aFaireSalaries = () => new Set(C.paieATraiter(data, C.today()).filter(x => x.vue === 'salaries').map(x => x.salarie)).size;
    $('#view').innerHTML = `<div class="pm" id="p-page">
      <div class="page-head lf-tete pa-tete" id="p-head">${pHead()}</div>
      ${data.employees.length ? '' : etatVide('Les salariés que tu paies', [
        'Ce module calcule les bulletins de paie à partir de barèmes que <b>tu règles toi-même</b> : CNSS, impôt sur le revenu, contribution de solidarité. Les valeurs livrées sont celles couramment appliquées en Tunisie, mais elles changent à chaque loi de finances — <em>fais valider les premiers bulletins par ton comptable avant de les remettre.</em>',
        'Commence par créer la fiche d\'un salarié, avec son brut mensuel.'],
        [['emp-first', '+ Créer mon premier salarié', true], ['emp-imp', 'Importer depuis un tableur']],
        { pied: 'Tes salariés sont déjà dans un tableau de paie ? Colle-le : toutes les fiches entrent d\'un coup, et tu vois ce qui manque avant d\'importer.' })}
      ${/* (1.248.1) Le mois (ou l'année) se choisit APRÈS les onglets : posé devant, il apparaissait sur certaines vues, pas
            sur d'autres, et changeait de largeur (« Novembre 2026 », « 2026 ») — les onglets glissaient sous la souris et un
            clic sur « Déclarations » ouvrait « Congés et absences » (recette du 02/11). */''}
      <div class="pa-vues" ${data.employees.length ? '' : 'hidden'}>
        <div class="pa-onglets" id="p-tabs"><div class="pa-seg" role="tablist" aria-label="La paie">${PAIE_VUES.map(([id, label]) =>
          `<button role="tab" data-tab="${id}" class="${id === (PAIE_VUE_DE[s.tab] || s.tab) ? 'active' : ''}" aria-selected="${id === (PAIE_VUE_DE[s.tab] || s.tab)}">${label}<small class="pa-af" data-af="${id}" hidden></small></button>`).join('')}</div>
          <button type="button" role="tab" data-tab="baremes" class="btn pa-reg${s.tab === 'baremes' ? ' active' : ''}" aria-selected="${s.tab === 'baremes'}">${lfIc('reglages', 15)} Réglages</button></div></div>
      <div id="p-impayes"></div>
      <div class="pa-mois" id="p-mois"></div>
      <div id="p-sous"></div>
      <div id="p-body" class="pa"></div></div>`;

    // (plateforme) 1.222.0 — « Le mois », tel que la maquette : la frise du mois (pointer, établir, payer, remettre,
    // déclarer), « À traiter » (ce qui attend un geste), trois chiffres (le net à verser, le coût, l'État) et les bulletins,
    // ceux qui changent d'abord. Les chiffres de l'ANNÉE vivent dans « L'année ».
    // (plateforme) 1.227.0 — le bon à payer et la correction proposée par le cabinet (la maquette, lot 6).
    // Une correction vit sur le bulletin (`correction` : qui la propose, quand, pourquoi, les lignes avant/après, les champs
    // qu'elle change) ; elle ne s'applique que si l'entreprise l'accepte, et la trace reste écrite (qui, quand, la réponse).
    // Une fonction déclarée (et non une constante) : l'en-tête la lit avant que le corps de la route soit arrivé ici.
    function correctionEnAttente(x) { return !!(x && x.correction && !x.correction.reponse && !x.paidDate); }
    function bandeauxDuMois(month, y, m, bap) {
      const corr = month.find(x => correctionEnAttente(x));
      const mo = MONTHS_LONG[m - 1];
      if (corr) {
        const c = corr.correction, net0 = corr.c.net, lignes = Array.isArray(c.lignes) ? c.lignes : [];
        return `<div class="bandeau rouge pa-bandeau pa-rouge" id="p-corr" role="status">${lfIc('comptable', 18)}<span class="txt"><b>${h(c.par || 'Ton comptable')} propose une correction${c.titre ? ` : ${h(c.titre)}` : ` du bulletin ${h(deNomP(corr.employeeName))}`}</b><span>${c.le ? `Le ${h(C.fmtDate(C.jourDeLInstant(c.le)))}` : 'Proposée'}${c.motif ? ` : « ${h(c.motif)} »` : ''} Elle ne s'applique que si tu l'acceptes ; les autres bulletins ne bougent pas.</span></span><button type="button" class="btn" id="p-corr-non">Refuser, je m'en occupe</button></div>
          <section class="pa-carte" id="p-corr-detail"><div class="pa-carte-t"><b>La correction proposée · bulletin ${h(deNomP(corr.employeeName))}</b><span class="mu">avant, après</span></div>
          <div class="scroll-x"><table class="list compact"><thead><tr><th>Ligne</th><th class="r">Ton bulletin</th><th class="r">Corrigé</th></tr></thead><tbody>
          ${lignes.map(l => `<tr><td>${h(l.libelle || '')}</td><td class="r nw">${h(l.avant == null ? '—' : typeof l.avant === 'number' ? C.money(l.avant, cur) : l.avant)}</td><td class="r nw"><b>${h(l.apres == null ? '—' : typeof l.apres === 'number' ? C.money(l.apres, cur) : l.apres)}</b></td></tr>`).join('')}
          ${c.net != null ? `<tr><td>Net à payer</td><td class="r nw">${C.money(net0, cur)}</td><td class="r nw"><b>${C.money(Number(c.net), cur)}</b></td></tr>` : ''}
          </tbody></table></div><p class="small muted">Acceptée, la correction garde la trace de qui l'a proposée et de qui l'a acceptée, sur le bulletin.</p></section>`;
      }
      const acc = month.filter(x => x.correction && x.correction.reponse === 'acceptee').sort((a, b) => String(b.correction.reponduLe || '').localeCompare(String(a.correction.reponduLe || '')))[0];
      const aApprouver = aApprouverDe(month, y, m), enPrep = enPreparationDe(month, y, m);
      // (1.390.394) La demande porte le nom et le net du bulletin : elle ne se propose qu'à un cabinet qui a la paie.
      const demander = paieConfieeAuCabinet() && peutEcrireAuCabinet() ? '<button type="button" class="btn" id="p-dem-corr">Demander une correction…</button>' : '';
      if (enPrep.length && !aApprouver.length && !C.missingPayslips(data, y, m).length) return `<div class="bandeau info pa-bandeau" id="p-prep-b" role="status">${lfIc('comptable', 18)}<span class="txt"><b>${enPrep.length > 1 ? `Ton cabinet prépare tes ${enPrep.length} bulletins de ${h(mo)}` : `Ton cabinet prépare le bulletin ${h(deNomP(enPrep[0].employeeName))}`}</b><span>Il te les envoie quand ils sont prêts : tu les approuves alors (ton « bon à payer »), puis tu paies. Rien à faire d'ici là.</span></span>${demander}</div>`;
      if (aApprouver.length && !C.missingPayslips(data, y, m).length) return `<div class="bandeau info pa-bandeau" id="p-bap-b" role="status">${lfIc('comptable', 18)}<span class="txt"><b>${aApprouver.length > 1 ? `Tes ${aApprouver.length} bulletins de ${h(mo)} sont prêts : approuve-les avant de payer` : `Le bulletin ${h(deNomP(aApprouver[0].employeeName))} est prêt : approuve-le avant de payer`}</b><span>C'est ton « bon à payer » : tu regardes ce que chacun touchera et ce que la paie te coûte. Un bulletin changé après ton accord se réapprouve.${demander ? ' Un doute : demande une correction à ton comptable, il te répond dans votre conversation.' : ''}</span></span>${demander}</div>`;
      // (1.256.0) Un virement de salaire revenu (la maquette, « Un virement de salaire rejeté ») : qui, combien, pourquoi, et les
      // deux gestes — repayer (en espèces contre reçu, ou par un nouveau virement), saisir son nouveau RIB.
      const rev = month.find(x => !x.paidDate && Array.isArray(x.paiementsAnnules) && x.paiementsAnnules.length);
      if (rev) {
        const der = rev.paiementsAnnules[rev.paiementsAnnules.length - 1], e = employeeById(rev.employeeId) || {};
        return `<div class="bandeau rouge pa-bandeau pa-rouge" id="p-rev-b" role="status">${lfIc('alerte', 18)}<span class="txt"><b>Le salaire ${h(deNomP(rev.employeeName))} n'est pas arrivé : ${C.money(rev.c.net, cur)}</b><span>${h(der.raison || 'Paiement annulé')} le ${C.fmtDate(der.le)} (payé le ${C.fmtDate(der.paidDate)}). Son bulletin reste juste ; c'est le paiement qui est à refaire. Le retard se dit à ${h(String(rev.employeeName || '').split(' ')[0])} : c'est son salaire.</span></span>
          <button type="button" class="btn btn-sm" id="p-rev-rib">${lfIc('carte', 14)} ${e.iban ? 'Changer son RIB' : 'Saisir son RIB'}</button><button type="button" class="btn btn-sm btn-primary" id="p-rev-payer">Repayer ${h(String(rev.employeeName || '').split(' ')[0])} · ${C.money(rev.c.net, cur)}</button></div>`;
      }
      if (acc) return `<div class="bandeau info pa-bandeau" id="p-corr-acc" role="status">${lfIc('coche', 18)}<span class="txt"><b>Correction acceptée : le bulletin ${h(deNomP(acc.employeeName))}</b><span>Proposée par ${h(acc.correction.par || 'ton comptable')}${acc.correction.le ? ` le ${h(C.fmtDate(C.jourDeLInstant(acc.correction.le)))}` : ''}, acceptée par toi le ${h(C.fmtDate(C.jourDeLInstant(acc.correction.reponduLe || C.today())))} ; le bulletin le garde écrit.</span></span><button type="button" class="btn" id="p-corr-voir">Voir le bulletin</button></div>`;
      return '';
    }
    function lierBandeauxDuMois(month, y, m) {
      const corr = month.find(x => correctionEnAttente(x));
      if ($('#p-corr-non') && corr) $('#p-corr-non').onclick = () => refuserCorrection(corr);
      if ($('#p-dem-corr')) $('#p-dem-corr').onclick = () => demanderCorrection(month, y, m);
      const acc = $('#p-corr-voir') && month.find(x => x.correction && x.correction.reponse === 'acceptee');
      if (acc) $('#p-corr-voir').onclick = () => apercuBulletin(acc);
      const rev = month.find(x => !x.paidDate && Array.isArray(x.paiementsAnnules) && x.paiementsAnnules.length);
      if (rev && $('#p-rev-payer')) $('#p-rev-payer').onclick = () => payerSalairesFenetre(y, m, () => draw());
      if (rev && $('#p-rev-rib')) $('#p-rev-rib').onclick = () => { const e = employeeById(rev.employeeId); if (e) employeeForm(e, () => draw(), { focus: 'iban' }); };
    }
    function approuverBulletins(y, m) {
      const L = aApprouverDe(C.payslipsOf(data, y, m), y, m);
      if (!L.length) return;
      if (enLecture('payslips')) { toast(refusLecture('payslips'), true); return; }
      const jour = C.today(), ids = L.map(x => x.id);
      ids.forEach(id => { const p = payslipById(id); if (p) p.bonAPayerLe = jour; });
      save(true); draw();
      toastUndo(`${L.length > 1 ? `${L.length} bulletins approuvés` : 'Bulletin approuvé'} : tu peux payer · ${C.money(C.round3(L.reduce((a, x) => a + x.c.net, 0)), cur)}`, () => { ids.forEach(id => { const p = payslipById(id); if (p) delete p.bonAPayerLe; }); save(true); draw(); });
    }
    function accepterCorrection(x) {
      const p = payslipById(x.id), emp = employeeById(x.employeeId);
      if (!p || !emp || !correctionEnAttente(p)) return;
      if (closedBlock(C.payslipDate(p), 'Ce bulletin')) return;
      if (enLecture('payslips')) { toast(refusLecture('payslips'), true); return; }
      const st = C.payrollSettings(data), champs = p.correction.champs && typeof p.correction.champs === 'object' ? p.correction.champs : {};
      const avant = JSON.parse(JSON.stringify(p));
      const input = { year: p.year, month: p.month, gross: p.gross, workedDays: p.workedDays, absentDays: p.absentDays, bonuses: p.bonuses || [], deductions: p.deductions || [], prorata: p.prorata || null, ...(p.temps ? { temps: p.temps } : {}), ...champs };
      const juge = C.saisiePaieValide(input, emp, st);
      if (!juge.ok) { toast(`La correction ne s'applique pas : ${juge.motif}`, true); return; }
      Object.assign(p, champs, { computed: C.computePayslip(emp, input, st) });
      p.correction = { ...p.correction, reponse: 'acceptee', reponduLe: new Date().toISOString() };
      if (p.bonAPayerLe) delete p.bonAPayerLe;
      save(true); draw();
      toastUndo(`Correction acceptée : le bulletin ${deNomP(emp.name)} passe à ${C.money(p.computed.net, cur)} net`, () => { const q = payslipById(x.id); if (q) { Object.keys(q).forEach(k => { delete q[k]; }); Object.assign(q, avant); save(true); draw(); } });
    }
    function refuserCorrection(x) {
      modal(`<h2>Refuser la correction</h2><p class="small muted">Le bulletin ${h(deNomP(x.employeeName))} reste le tien ; ton comptable le saura.</p>
        <form id="rc"><label class="field">${lbl('Ta raison', 'pay.raisonRefus')}<textarea name="raison" rows="3" maxlength="500" placeholder="Par exemple : je lui ai déjà retenu l'avance en espèces."></textarea></label></form>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="rc-ok">Refuser la correction</button></div>`, (root, fermer) => {
        $('#rc-ok', root).onclick = () => {
          const p = payslipById(x.id); if (!p || !correctionEnAttente(p)) { fermer(); return; }
          if (enLecture('payslips')) { toast(refusLecture('payslips'), true); return; }
          const raison = String(formValues($('#rc', root)).raison || '').trim().slice(0, 500);
          const avant = { ...p.correction };
          p.correction = { ...p.correction, reponse: 'refusee', reponduLe: new Date().toISOString(), ...(raison ? { raison } : {}) };
          save(true); fermer(); draw();
          toastUndo(`Correction refusée : le bulletin ${deNomP(x.employeeName)} reste le tien${raison ? ', ta raison reste écrite' : ''}`, () => { const q = payslipById(x.id); if (q) { q.correction = avant; save(true); draw(); } });
        };
      });
    }
    function demanderCorrection(month, y, m) {
      if (!month.length) return;
      // (1.258.0, la maquette O25) La ligne du bulletin qui ne va pas (celles de CE bulletin), à côté du bulletin ; la règle
      // dit ce qui se passe ensuite : le comptable corrige, le bulletin revient à approuver, rien ne change sans toi.
      const lignesDe = x => { const c = x.c || {}; return ['Salaire de base', ...(c.bonuses || []).map(b => b.label || 'Prime'), 'Les jours payés (le pointage)', 'CNSS', 'Impôt sur le revenu (IRPP)', ...(Number(c.css) ? ['Contribution sociale de solidarité'] : []), ...(c.deductions || []).map(d => d.label || 'Retenue'), 'Autre chose'].filter((l, i, a) => a.indexOf(l) === i); };
      modal(`<h2>Demander une correction à ton comptable</h2><p class="small muted">ta demande part dans votre conversation, avec le bulletin concerné : tu la relis avant de l'envoyer</p>
        <form id="dco"><div class="grid-2"><label class="field">${lbl('Le bulletin', 'pay.bulletin')}<select name="bul">${month.map(x => `<option value="${h(x.id)}">${h(x.employeeName)} · ${h(MONTHS_LONG[m - 1])}</option>`).join('')}</select></label>
        <label class="field">${lbl('La ligne', 'pay.correctionLigne')}<select name="ligne" id="dco-ligne"></select></label></div>
        <label class="field obligatoire">${lbl('Ce qui ne va pas', 'pay.correction')}<textarea name="texte" rows="3" maxlength="800" placeholder="Par exemple : les 16 et 17 étaient des congés payés, pas sans solde."></textarea></label></form>
        <p class="regle">${lfIc('aide', 14)} Ton comptable corrige et te renvoie le bulletin à approuver. Rien ne change sans que tu le voies.</p>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="dco-ok">${lfIc('message', 15)} Écrire à mon comptable</button></div>`, (root, fermer) => {
        const bul = () => month.find(b => b.id === $('#dco [name=bul]', root).value) || month[0];
        const majLignes = () => { $('#dco-ligne', root).innerHTML = lignesDe(bul()).map(l => `<option>${h(l)}</option>`).join(''); };
        majLignes();
        $('#dco [name=bul]', root).onchange = majLignes;
        $('#dco-ok', root).onclick = () => {
          const v = formValues($('#dco', root)), x = bul();
          const texte = String(v.texte || '').trim();
          if (!texte) { const z = $('textarea[name=texte]', root); z.focus(); toast('Écris ce qui ne va pas : c’est ce que ton comptable lira.', true); return; }
          const message = `Bulletin ${deNomP(x.employeeName)}, ${MONTHS_LONG[m - 1]} ${y} (net ${C.money(x.c.net, cur)})${v.ligne && v.ligne !== 'Autre chose' ? `, la ligne « ${v.ligne} »` : ''} : ${texte}`;
          fermer(); ecrireAuComptable(message);
        };
      });
    }
    // (1.355.6) La déclaration du mois que le cabinet a DÉPOSÉE (lue dans ses livres, comme la Comptabilité) : quand il tient
    // la paie, l'entreprise ne la marque plus « déposée » — elle la paie. `null` sans cabinet, hors déclaration mensuelle,
    // ou tant que les livres ne sont pas lus (l'écran garde alors « déposée et payée », qui reste juste).
    function depotDeLaDeclaration(id, quandLu) {
      const x = /^dm-(\d{4})-(\d{2})$/.exec(id || '');
      // (1.390.235) Quel que soit celui qui fait la paie : la déclaration du mois est UNE (la TVA et les retenues sur les
      // salaires) ; déposée par le cabinet, sa part paie l'est aussi. Chez Amira, qui fait sa paie, le dépôt du cabinet était ignoré.
      return x ? depotDuCabinet(`${x[1]}-${x[2]}`, quandLu) : null;
    }
    // (1.355.7) Les livres du cabinet lus, la Paie se redessine — jamais par-dessus une fenêtre ouverte ni sous un champ en cours
    // de frappe (la frise, la pastille du mois et les déclarations lisent le même dépôt).
    function relireDepotPaie() {
      if (routeOf(location.hash) === 'paie' && !document.querySelector('#modal-root .modal-bg') && !(document.activeElement && document.activeElement.matches('input, textarea, select'))) draw();
    }
    // (plateforme) 1.228.0 — déposée ET payée : le montant de la déclaration (jamais retapé), le jour, le compte, le mode.
    function payerDeclarationFenetre(id, label) {
      const m = C.montantSocial(data, id);
      if (!m) return;
      if (enLecture('socialFilings')) { toast(refusLecture('socialFilings'), true); return; }
      if (!(m.montant > 0)) { toast('Cette déclaration ne fait rien payer : aucun bulletin n’y entre.', true); return; }
      const comptes = data.accounts || [];
      const propose = C.compteAEcrire(data, '', 'virement') || (comptes[0] || {}).id;
      // (1.258.0, la maquette O17) La déclaration du mois montre ce qu'elle reporte, ligne par ligne (les montants des
      // bulletins, la base de chacun), et son tableur ; le geste reste « Noter déposée et payée ».
      const dmYm = /^dm-(\d{4})-(\d{2})$/.exec(id), dmD = dmYm ? C.declarationMensuelleSalaires(data, Number(dmYm[1]), Number(dmYm[2])) : null;
      const pct = n => `${String(n).replace('.', ',')} %`;
      const dep = depotDeLaDeclaration(id), tenue = paieMode() !== 'sans';
      const sousLigne = r => r.bareme ? `base ${C.money(r.base, cur)}` : r.taux != null ? `${pct(r.taux)} de ${C.money(r.base, cur)}` : '';
      modal(`<h2>${dmD ? `Ta déclaration ${/^[aeiouyéè]/i.test(MONTHS_LONG[Number(dmYm[2]) - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[Number(dmYm[2]) - 1])}, la part paie` : 'Déposée et payée'}</h2><p class="small muted">${h(label.charAt(0).toUpperCase() + label.slice(1))} · à payer avant le ${h(C.fmtDate(m.echeance))} (À VÉRIFIER\u2060 : l'échéance de ton dossier)</p>
        ${dmD ? `<table class="mini lu pd-t" id="pd-t"><thead><tr><th>À reporter</th><th class="r">Montant</th></tr></thead><tbody>
          ${dmD.lignes.filter(r => Number(r.montant) > 0).map(r => `<tr><td>${h(r.libelle)}${sousLigne(r) ? `<small>${h(sousLigne(r))}</small>` : ''}</td><td class="r">${h(C.money(r.montant, cur))}</td></tr>`).join('')}
          </tbody><tfoot><tr><td><b>À verser avant le ${h(C.fmtDate(m.echeance))}</b></td><td class="r"><b id="pd-montant">${h(C.money(m.montant, cur))}</b></td></tr></tfoot></table>
          <p class="regle">${lfIc('aide', 14)} Ces montants vont sur la même déclaration que ta TVA du mois. ${dep ? `Ton cabinet l'a déposée le ${h(C.fmtDate(dep.le))}${dep.reference ? ` (réf. ${h(dep.reference)})` : ''} : il te reste à la payer sur le site des impôts (À VÉRIFIER\u2060 : la marche à suivre), puis à la marquer payée ici` : tenue ? 'Ton cabinet la dépose avec ta TVA ; tu la paies sur le site des impôts (À VÉRIFIER\u2060 : la marche à suivre), puis tu la marques ici' : 'Tu la déposes et tu la paies sur le site des impôts (À VÉRIFIER\u2060 : la marche à suivre), puis tu la marques ici'}, avec sa date et sa référence : la Banque reconnaîtra le paiement.</p>`
          : `<div class="pa-kv"><span>Montant</span><b id="pd-montant">${h(C.money(m.montant, cur))}</b></div>`}
        <p class="small muted">Le montant de la déclaration, calculé sur les bulletins : il ne se retape pas. Une pénalité de retard se note à part, en mouvement de trésorerie.</p>
        <form id="pd">${dateFieldHtml(lbl('Payée le', 'soc.payeLe'), 'paidDate', C.today(), { obligatoire: true })}
          <label class="field">${lbl('Depuis le compte', 'soc.compte')}<select name="accountId">${comptes.map(a => `<option value="${h(a.id)}" ${a.id === propose ? 'selected' : ''}>${h(a.name)}</option>`).join('') || `<option value="">${sansCompte()}</option>`}</select></label>
          <label class="field">${lbl('Mode', 'soc.mode')}<select name="method"><option value="virement">Virement</option><option value="cheque">Chèque</option><option value="especes">Espèces</option></select></label>
          <label class="field">${lbl('Référence', 'soc.ref')}<input name="reference" maxlength="80" placeholder="n° de quittance, de virement"></label></form>
        ${avertValideHtml('pd-valide')}${avertValideHtml('pd-avant')}
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button>${dmD ? `<button type="button" class="btn" id="pd-csv">${lfIc('exporter', 15)} Tableur</button>` : ''}<button type="button" class="btn btn-primary" id="pd-ok">${lfIc('coche', 15, 2.4)} ${dep ? 'Noter payée' : 'Noter déposée et payée'}</button></div>`, (root, fermer) => {
        if ($('#pd-csv', root)) $('#pd-csv', root).onclick = async () => {
          const cols = [{ key: 'libelle', label: 'Impôt ou taxe' }, { key: 'base', label: 'Base', type: 'money' },
            { key: 'taux', label: 'Taux (%)', get: r => r.bareme ? 'barème' : r.taux == null ? '' : String(r.taux).replace('.', ',') }, { key: 'montant', label: 'Montant', type: 'money' }];
          const f = await bridge.saveText(`declaration-mensuelle-salaires-${dmYm[1]}-${dmYm[2]}.csv`, C.toCsv(dmD.lignes.concat([{ libelle: 'À reverser au Trésor', base: '', taux: null, montant: dmD.total }]), cols));
          if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
        };
        // (1.305.0) Payée à une date de la période que le cabinet a validée : la phrase pendant la saisie de la date.
        brancherAvantDepart($('#pd', root), $('#pd-avant', root), 'ce paiement');
        const majValidePd = () => { const d = formValues($('#pd', root)).paidDate; majAvertValide($('#pd-valide', root), d ? dateDansLaPeriodeValidee([d], majValidePd) : '', d, { sujet: 'Ce paiement', fem: false, neuve: true, geste: 'En le notant' }); };
        $('#pd', root).addEventListener('input', majValidePd);
        $('#pd', root).addEventListener('change', majValidePd);
        majValidePd();
        $('#pd-ok', root).onclick = () => {
          const v = formValues($('#pd', root));
          if (!v.paidDate) { toast('Dis quel jour elle a été payée.', true); return; }
          if (closedBlock(v.paidDate, 'Ce paiement')) return;
          const dvPd = dateDansLaPeriodeValidee([v.paidDate]);
          if (!Array.isArray(data.socialFilings)) data.socialFilings = [];
          data.socialFilings = data.socialFilings.filter(x => x.id !== id);
          data.socialFilings.push({ id, filedAt: dep ? dep.le : C.today(), ...(dep ? { parCabinet: true } : {}), label, paidDate: v.paidDate, amount: m.montant, parts: m.parts, accountId: C.compteAEcrire(data, v.accountId, v.method || 'virement'), method: v.method || 'virement', reference: String(v.reference || '').trim() });
          save(true); fermer(); draw();
          if (dvPd) { direAuComptableApres('Déclaration notée payée', { fait: 'de noter', fem: false, quoi: `un paiement daté du ${C.fmtDate(dvPd)} (${label}, ${C.money(m.montant, cur)})` }); return; }
          toastUndo(`Noté : ${label} ${dep ? 'payée' : 'déposée et payée'} · ${C.money(m.montant, cur)} sortis de la trésorerie`, () => { data.socialFilings = (data.socialFilings || []).filter(x => x.id !== id); save(true); draw(); });
        };
      });
    }
    // (plateforme) 1.228.0 — un virement de salaire rejeté par la banque, des jours après : le bulletin redevient à payer,
    // la raison et l'ancien paiement restent écrits. Pointé sur un relevé, il se dépointe d'abord.
    async function annulerPaiementSalaire(x) {
      const p = payslipById(x.id); if (!p || !p.paidDate) return;
      if (enLecture('payslips')) { toast(refusLecture('payslips'), true); return; }
      if (p.reconciled) { toast('Ce salaire est pointé sur un relevé de banque : dépointe-le d’abord dans la trésorerie.', true); return; }
      if (closedBlock(p.paidDate, 'Ce paiement')) return;
      // (1.305.0) Payé dans la période que le cabinet a validée : chez lui, son annulation s'écrit au premier jour encore ouvert.
      await periodeValideeLue();
      const dvAp = dateDansLaPeriodeValidee([p.paidDate]);
      modal(`<h2>Annuler le paiement</h2><p class="small muted">Le salaire ${h(deNomP(x.employeeName))} (${h(C.money(x.c.net, cur))}, payé le ${h(C.fmtDate(p.paidDate))}) redevient à payer ; l'argent revient dans la trésorerie.</p>
        ${dvAp ? `<p class="cab-valide" id="ap-valide" role="status">${lfIc('aide', 15)}<span>${h(phraseAnnulationValidee(dvAp, { sujet: 'Il', fem: false }))}</span></p>` : ''}
        <form id="ap"><label class="field obligatoire">${lbl('Pourquoi', 'pay.annulePaiement')}<select name="raison"><option>Virement rejeté par la banque</option><option>RIB erroné</option><option>Payé par erreur</option><option>Autre</option></select></label></form>
        <div class="modal-actions"><button type="button" class="btn" data-close>Garder le paiement</button><button type="button" class="btn btn-primary" id="ap-ok">Annuler le paiement</button></div>`, (root, fermer) => {
        $('#ap-ok', root).onclick = () => {
          const q = payslipById(x.id); if (!q || !q.paidDate) { fermer(); return; }
          const avant = { paidDate: q.paidDate, accountId: q.accountId || '', paiementsAnnules: q.paiementsAnnules };
          q.paiementsAnnules = [...(Array.isArray(q.paiementsAnnules) ? q.paiementsAnnules : []), { paidDate: q.paidDate, accountId: q.accountId || '', le: C.today(), raison: String(formValues($('#ap', root)).raison || '') }];
          q.paidDate = ''; q.accountId = '';
          save(true); fermer(); draw();
          if (dvAp) { direAuComptableApres(`Paiement ${deDit(x.employeeName)} annulé`, { fait: 'd\'annuler', fem: false, annule: true, quoi: `le paiement du salaire ${siMandat(`${deDit(x.employeeName)} `)}${deDit(`${MONTHS_LONG[Number(q.month) - 1]} ${q.year}`)}, daté du ${C.fmtDate(dvAp)}${siMandat(` (${C.money(x.c.net, cur)})`)}` }); return; }
          toastUndo(`Paiement ${deNomP(x.employeeName)} annulé : son salaire est de nouveau à payer`, () => { const r = payslipById(x.id); if (r) { Object.assign(r, avant); if (!avant.paiementsAnnules) delete r.paiementsAnnules; save(true); draw(); } });
        };
      });
    }
    // (plateforme) 1.266.3 — un mois après la dernière loi de finances relue (cadrage 16 § 3.7, § 10.1 point 1) : la page et
    // la fenêtre « Établir » le disent avant le geste, sans bloquer. Une seule phrase pour les deux.
    const relusDit = (r, m) => { const x = C.phraseBaremes(r.annee, m, 'de tes réglages'); return `<b>${h(x.titre)}.</b> ${h(x.dit)} <em>À VÉRIFIER\u2060 avec ton comptable avant de payer.</em>`; };
    function drawSlips() {
      const y = Number(s.year), m = Number(s.month);
      const nonRelus = C.baremesNonRelus(y, m);
      const month = C.payslipsOf(data, y, m);
      const missing = C.missingPayslips(data, y, m), sansDit = sansPaieDit(y, m);
      const mp = C.moisDePaie(data);
      const ailleurs = !month.length && !missing.length && (mp.year !== y || mp.month !== m)
        && (C.missingPayslips(data, mp.year, mp.month).length || C.payslipsOf(data, mp.year, mp.month).length) ? mp : null;
      const vieuxTaux = C.tauxAvant2026(data);
      const bap = bapDuMois(y, m);
      const r = C.paieDuMois(data, y, m, { bap });
      // (1.267.0) La frise du mois est devenue les quatre étapes, au-dessus (`etapesDuMois`) ; « À traiter » est passé sur
      // « Aujourd'hui » (« À ne pas oublier »). Les contrôles s'y réfèrent encore.
      const traiter = C.paieATraiter(data, C.today());
      const ban = bandeauxDuMois(month, y, m, bap);
      // (plateforme) 1.227.0 — les contrôles des bulletins, tant qu'il reste à payer : ceux qui demandent un geste en tête,
      // trois justes ensuite, les autres à un clic (la maquette, « Ce que … a contrôlé »).
      // (plateforme) 1.234.0 — les contrôles servent à décider : avant l'accord (bon à payer), ou, sans bon à payer, tant que rien
      // n'est payé (la maquette : approuvés, les bulletins ne les montrent plus).
      const ctl = month.length && (bap ? month.some(x => !x.paidDate && !x.bonAPayerLe) : month.some(x => !x.paidDate) && !month.some(x => x.paidDate)) ? C.controlesDuMois(data, y, m) : [];
      const ctlKo = ctl.filter(c => !c.ok), ctlVus = s.ctlTout ? ctl : ctlKo.concat(ctl.filter(c => c.ok).slice(0, 3));
      // (1.256.0) Sans cabinet, personne ne vérifie les bulletins : SkanFact le dit en tête, et mène à ses contrôles (la maquette,
      // « Sans cabinet : le mois »).
      const sansCab = modeDuMois(y, m) === 'sans';
      const banSans = ctl.length && sansCab && !ban ? `<div class="bandeau gris pa-bandeau" id="p-sans-b" role="status">${lfIc('coche', 18)}<span class="txt"><b>Personne ne vérifie tes bulletins : SkanFact les a contrôlés</b><span>${pl(ctl.length, 'contrôle')} avant que tu les paies (net, écarts, avances, CNSS, RIB) : ${ctlKo.length ? `${pl(ctlKo.length, 'chose')} à savoir` : 'tout est juste'}. Un cabinet peut les vérifier pour toi, chaque mois.</span></span><button type="button" class="btn" id="p-sans-voir">Voir les contrôles</button></div>` : '';
      // (1.256.0) La carte des contrôles, dans la page, sert au bon à payer (la maquette, « Bon à payer : approuver ») ; sans
      // cabinet, le bandeau gris ouvre la fenêtre de tous les contrôles (« Les 12 contrôles »).
      const controles = ctl.length && !sansCab ? `<div class="apy carte" id="p-ctrl"><div class="apy-t"><b>Ce que SkanFact a contrôlé</b><span class="mu">${pl(ctl.length, 'contrôle')} · ${pl(ctl.length - ctlKo.length, 'juste', 'justes')}${ctlKo.length ? ` · ${ctlKo.length} à savoir` : ''}</span></div>
        <ul class="apy-l">${ctlVus.map(c => ligneControle(c, gesteDuControle(c, traiter), `data-ctl="${h(c.id)}"`)).join('')}</ul>
        ${ctl.length > ctlVus.length ? `<button type="button" class="apy-plus" id="p-ctrl-tout">${pl(ctl.length - ctlVus.length, 'autre contrôle juste', 'autres contrôles justes')} · tout voir</button>` : ''}</div>` : '';
      const tuile = (lbl, val, sub, aide) => `<div class="tuile fixe"><span class="tu-t">${lbl} ${info(aide)}</span><b class="tu-m">${montantU(val, cur)}</b><span class="tu-s">${sub}</span></div>`;
      const tuiles = month.length ? `<div class="tuiles t3" id="p-chiffres">${tuile(month.every(x => x.paidDate) ? 'Net versé' : 'Net à payer', r.net, r.netDit, 'pay.netVerse')}${tuile('Coût de la paie', r.cout, h(r.coutDit), 'pay.employerCost')}${tuile('Impôts et CNSS à verser', r.etat, h(r.etatDit), 'pay.impot')}</div>` : '';
      // Un statut que tous les bulletins partagent se dit une fois, en bas ; « Comment » s'appelle « Payé par ».
      const statut = x => correctionEnAttente(x) ? '<span class="statut alerte">correction proposée</span>' : bap && !x.paidDate && !x.bonAPayerLe ? (x.pourAccordLe ? '<span class="statut attire">à approuver</span>' : '<span class="statut">au cabinet</span>') : x.paidDate ? (x.remisLe ? `<span class="statut ok">payé, remis</span>` : `<span class="statut ok">payé le ${C.fmtDate(x.paidDate)}</span>`) : '<span class="statut bleu">à payer</span>';
      const uni = month.every(x => statut(x) === statut(month[0]));
      const paye = x => x.method === 'especes' ? '<span class="ambre">espèces</span><small>contre reçu</small>' : `virement${x.employee.iban ? `<small>··· ${h(String(x.employee.iban).replace(/\s/g, '').slice(-4))}</small>` : '<small class="ambre">RIB à renseigner</small>'}`;
      const ecart = x => { const a = r.avant[x.employeeId]; return a == null ? '<small>1er bulletin</small>' : Math.abs(x.c.net - a) < 0.0005 ? '' : `<small>${x.c.net > a ? '+' : '−'} ${C.money(Math.abs(C.round3(x.c.net - a)), cur)}</small>`; };
      // (plateforme) 1.234.0 — ce qui change ce mois, en étiquette sous le nom (la maquette) : les heures sup, l'absence non payée,
      // l'entrée ou la sortie au prorata, l'avance retenue, la saisie, la régularisation ; sinon « comme <mois d'avant> ».
      const nb = v => String(C.round3(v)).replace('.', ',');
      const quoi = x => {
        const L = [];
        const hs = (x.bonuses || []).filter(b => /suppl|h sup/i.test(b.label || ''));
        if (hs.length) L.push(['attire', hs.map(b => b.label).join(', ').replace(/^Heures supplémentaires/i, 'heures sup'), '']);
        if (Number(x.absentDays) > 0) L.push(['attire', `${nb(x.absentDays)} jour${Number(x.absentDays) > 1 ? 's' : ''} sans solde`, '']);
        if (x.prorata) L.push(['bleu', x.prorata.motif || 'prorata', `${nb(x.prorata.jours)} jours sur ${nb(x.prorata.sur)}`]);
        (x.deductions || []).filter(d => d.advanceId).forEach(d => L.push(['', 'avance retenue', C.money(d.amount, cur)]));
        (x.deductions || []).filter(d => d.saisieId).forEach(d => L.push(['', 'saisie sur salaire', C.money(d.amount, cur)]));
        (x.bonuses || []).filter(b => b.regulId).forEach(b => L.push(['bleu', 'régularisation', C.money(b.amount, cur)]));
        // (1.248.1) « comme octobre » ne se répète plus sur chaque ligne : le groupe « Comme octobre » le dit une fois.
        return L.slice(0, 2).map(([ton, t, d]) => `<small class="mu pa-quoi"><span class="statut ${ton}" style="font-size:11px;padding:1px 7px">${h(t)}</span>${d ? ` ${h(d)}` : ''}</small>`).join('');
      };
      // La retenue d'une avance se dit sous les retenues (« dont avance 100,000 »), comme la maquette.
      const avR = x => C.round3((x.deductions || []).filter(d => d.advanceId).reduce((a, d) => a + (Number(d.amount) || 0), 0));
      const lig = x => `<tr data-bul="${h(x.id)}"><td class="cl"><span class="cl-i">${pmAvDe(x.employeeName)}<span><b>${h(x.employeeName)}</b>${x.employee.position ? `<small>${h(x.employee.position)}</small>` : ''}${quoi(x)}</span></span></td>
        <td class="r m">${C.money(x.c.gross, '')}</td><td class="r m">${C.money(C.round3(x.c.gross - x.c.net), '')}${avR(x) ? `<small>dont avance ${C.money(avR(x), '')}</small>` : ''}</td><td class="r m"><b>${C.money(x.c.net, '')}</b>${ecart(x)}</td>
        <td class="nw pa-par">${paye(x)}</td>${uni ? '' : `<td>${statut(x)}</td>`}${rowMenuCell(x.id, `<button type="button" class="btn mini" data-voir-b="${h(x.id)}">${lfIc('oeil', 14)} Bulletin</button>`)}</tr>`;
      const change = month.filter(x => r.avant[x.employeeId] == null || Math.abs(x.c.net - r.avant[x.employeeId]) >= 0.0005), pareil = month.filter(x => !change.includes(x));
      // Une page à la fois, les deux groupes gardent leur titre (et leur compte entier) ; la barre dit où on est.
      const bulPage = paginate(change.concat(pareil), s.bul), chgP = bulPage.rows.filter(x => change.includes(x)), parP = bulPage.rows.filter(x => !change.includes(x));
      const nc = uni ? 6 : 7;
      $('#p-body').innerHTML = `
        ${vieuxTaux.length ? `<div class="warn-box mb" id="p-2026"><span>Tes barèmes gardent des taux d'avant 2026 (${vieuxTaux.map(x => `${h(x.libelle)} ${pct(x.garde)} %`).join(', ')}) : les bulletins que tu établis les appliquent.</span> <button type="button" class="btn btn-sm" id="p-2026-voir">Voir les réglages</button></div>` : ''}
        ${nonRelus ? `<div class="warn-box mb" id="p-relus"><span>${relusDit(nonRelus, m)}</span></div>` : ''}
        ${missing.length && avant25(y, m) && modeDuMois(y, m) !== 'tenue' ? `<div class="bandeau info pa-bandeau" id="p-25-b" role="status">${lfIc('echeance', 18)}<span class="txt">${moisAVenir(y, m)
          ? `<b>${h(MONTHS_LONG[m - 1].charAt(0).toUpperCase() + MONTHS_LONG[m - 1].slice(1))} n'a pas commencé</b><span>Ses bulletins se préparent quand le mois a commencé.</span>`
          : `<b>Tu peux déjà préparer les bulletins ${/^[aeiouyéè]/i.test(MONTHS_LONG[m - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[m - 1])}, mais ils peuvent encore changer</b><span>${ceQuiPeutChanger(y, m)}</span>`}</span></div>`
          : missing.length && bloquantsDe(y, m).length ? `<div class="bandeau ambre pa-bandeau pa-ambre" id="p-regler-b" role="status">${lfIc('alerte', 18)}<span class="txt"><b>Les bulletins attendent : ${pl(bloquantsDe(y, m).length, 'chose')} à régler dans le pointage</b><span>${bloquantsDe(y, m).length > 1 ? 'Chacune change un montant' : 'Elle change un montant'} : une journée pas validée, une sortie que la pointeuse n'a pas reçue, une demande sans réponse. L'étape « Pointer » les montre, chacune avec son bouton.</span></span></div>` : ''}
        ${ban}${banSans}${controles}${tuiles}
        ${!month.length && missing.length ? `${moisPointageHtml(y, m)}${variablesCarte(y, m)}` : ''}
        <div class="carte tab" id="p-bulletins">${month.length ? `<table class="liste list pa-liste"><thead><tr><th style="width:34%">Salarié</th><th class="r">Brut</th><th class="r">Retenues ${info('pay.impot')}</th><th class="r">Net à payer</th><th>Payé par</th>${uni ? '' : '<th>Statut</th>'}<th style="width:150px" class="row-actions-h"></th></tr></thead><tbody>
            ${chgP.length ? `<tr class="mois pa-groupe"><td colspan="${nc}"><b style="text-transform:none">Ce qui change ce mois</b> <span>${pl(change.length, 'salarié')}</span></td></tr>${chgP.map(lig).join('')}` : ''}
            ${parP.length ? `<tr class="mois pa-groupe"><td colspan="${nc}"><b style="text-transform:none">Comme ${h(MONTHS_LONG[r.moisAvant - 1])}</b> <span>${pl(pareil.length, 'salarié')}</span></td></tr>${parP.map(lig).join('')}` : ''}</tbody>
            <tfoot><tr class="pa-pied"><td><span class="pied-t"><b>${pl(month.length, 'bulletin')} ${/^[aeiouyéè]/i.test(MONTHS_LONG[m - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[m - 1])}</b>${(n => n ? `<span>${h(MONTHS_LONG[(m + 10) % 12])} : ${n}</span>` : '')(C.payslipsOf(data, m === 1 ? Number(s.year) - 1 : Number(s.year), m === 1 ? 12 : m - 1).length)}${missing.length ? `<span class="ambre">${pl(missing.length, 'bulletin')} encore à établir</span>` : ''}</span></td>
              <td class="r m">${C.money(C.round3(month.reduce((a, x) => a + x.c.gross, 0)), '')}</td>
              <td class="r m">${C.money(C.round3(month.reduce((a, x) => a + x.c.gross - x.c.net, 0)), '')}</td>
              <td class="r m"><b>${montantU(C.round3(month.reduce((a, x) => a + x.c.net, 0)), cur)}</b></td>
              <td colspan="${nc - 4}" class="nw">${uni ? `<span class="mu" style="font-size:12.5px;display:inline">${month.length > 1 ? `les ${month.length} :` : ''}</span> ${statut(month[0])}` : ''}</td></tr></tfoot>
          </table>${pagerBar(bulPage.pg, { noun: 'bulletin' })}`
            : `<div class="empty" id="p-vide">${missing.length
              ? modeDuMois(y, m) === 'tenue'
                ? `Aucun bulletin pour ${h(MONTHS_LONG[m - 1])} ${h(s.year)} : ton cabinet prépare les ${missing.length > 1 ? `${missing.length} bulletins` : 'bulletin'} ${ptEnvoye(y, m) ? (missing.length > 1 ? 'et te les envoie' : 'et te l\'envoie') : 'dès que tu lui envoies le pointage'}.`
                : `Aucun bulletin pour ${h(MONTHS_LONG[m - 1])} ${h(s.year)} : ${pl(missing.length, 'salarié')} à payer ce mois-là.${enLecture('payslips') || avant25(y, m) || bloquantsDe(y, m).length ? ''
                : `<div class="mt"><button class="btn" id="p-gen-vide">Établir ${missing.length > 1 ? `les ${missing.length} bulletins` : 'le bulletin'}</button></div>`}`
              : `${sansDit ? `Rien à établir : ${sansDit}` : `Aucun salarié en poste en ${h(MONTHS_LONG[m - 1])} ${h(s.year)} : il n'y a pas de bulletin à établir ce mois-là.`}${ailleurs
                ? `<div class="mt"><button class="btn btn-primary" id="p-vers-mois">Voir ${h(MONTHS_LONG[ailleurs.month - 1])} ${ailleurs.year}</button></div>` : ''}`}</div>`}
        </div>
        ${sansDit && (month.length || missing.length) ? `<p class="small" id="p-sans-paie">${sansDit}</p>` : ''}
        ${month.length ? `<p class="raccourcis">${lfIc('aide', 14)} Un bulletin marqué payé sort l'argent tout seul dans la <a href="#/tresorerie">trésorerie</a> : ne saisis pas en plus un mouvement « Salaires », il compterait deux fois. Le journal de paie du mois est dans le menu ⋯.</p>` : ''}`;
      if ($('#p-2026-voir')) $('#p-2026-voir').onclick = () => { const t = $('#p-tabs button[data-tab="baremes"]'); if (t) t.click(); };
      if ($('#p-gen-vide')) $('#p-gen-vide').onclick = () => etablirBulletins();
      if ($('#pv-carte-ouvrir')) $('#pv-carte-ouvrir').onclick = () => variablesFenetre(y, m, () => draw());
      $$('#p-body [data-mp-pointage]').forEach(b => b.onclick = () => { s.ptY = String(y); s.ptM = String(m); allerVue('pointage'); });
      if ($('#p-vers-mois')) $('#p-vers-mois').onclick = () => { const mp2 = C.moisDePaie(data); s.year = String(mp2.year); s.month = String(mp2.month); s.moisTouche = true; draw(); };
      lierBandeauxDuMois(month, y, m);
      if ($('#p-sans-voir')) $('#p-sans-voir').onclick = () => controlesFenetre(y, m, traiter);
      if ($('#p-ctrl-tout')) $('#p-ctrl-tout').onclick = () => { s.ctlTout = true; drawSlips(); };
      $$('#p-ctrl [data-ctl]').forEach(b => b.onclick = () => { const g = gesteDuControle(ctl.find(c => c.id === b.dataset.ctl), traiter); if (g) g.faire(() => draw()); });
      // (1.249.0) Une ligne s'ouvre en lecture (clic ou Entrée), avec les gestes du bulletin ; le formulaire n'est qu'un de ses gestes.
      if ($('#p-bulletins')) bindPager($('#p-bulletins'), s.bul, () => drawSlips(), '#p-bulletins');
      $$('#p-body tr[data-bul]').forEach(tr => {
        tr.tabIndex = 0; tr.classList.add('clickable');
        const ouvrir = () => { const x = payslipById(tr.dataset.bul); if (x) apercuBulletin(x, () => draw()); };
        tr.onkeydown = ev => { if (ev.key === 'Enter' && ev.target === tr) ouvrir(); };
        tr.onclick = ev => { if (!ev.target.closest('button, a, input, label, select')) ouvrir(); };
      });
      // (plateforme) 1.234.0 — « Bulletin » sur chaque ligne (la maquette) ; « Marquer payé » vit dans le menu de la ligne.
      $$('#p-body [data-voir-b]').forEach(b => b.onclick = ev => { ev.stopPropagation(); const x = payslipById(b.dataset.voirB); if (x) apercuBulletin(x, () => draw()); });
      const marquerPaye = id => {
        const x = payslipById(id); if (!x) return;
        const jour = C.today();
        if (closedBlock(jour, 'Ce paiement de salaire')) return;
        const compteAvant = x.accountId || '';
        x.paidDate = jour; x.accountId = C.compteAEcrire(data, compteAvant, x.method || 'virement');
        save(true); draw();
        const emp = employeeById(x.employeeId) || {};
        toastUndo(`Salaire ${deNomP(emp.name || 'ce salarié')} marqué payé aujourd'hui`, () => { const y2 = payslipById(x.id); if (y2) { y2.paidDate = ''; y2.accountId = compteAvant; save(true); draw(); } });
      };
      // (plateforme) 1.232.0 — en lecture, les gestes d'écriture du mois ne s'offrent pas ; sans réseau, ils attendent.
      const lectureP = enLecture('payslips'), horsLigneP = sansReseau();
      if (lectureP) $$('#p-body [data-payer], #p-body #p-corr-non, #p-body #p-dem-corr, #p-body #p-bap-ok').forEach(b => b.remove());
      const tete = lectureP ? `<div class="bandeau info pa-bandeau" id="p-lecture" role="status">${lfIc('oeil', 18)}<span class="txt"><b>Tu consultes la paie</b><span>Ton rôle te la montre sans la changer : approuver, payer et corriger se font par un membre qui a le droit d'écrire la paie.</span></span></div>`
        : horsLigneP ? `<div class="bandeau ambre pa-bandeau pa-ambre" id="p-hors-ligne" role="status">${lfIc('horsligne', 18)}<span class="txt"><b>Pas de réseau : la paie se consulte, ses gestes attendent</b><span>Établir, approuver, payer et accepter une correction passent par le serveur : ils reviennent avec la connexion. Rien de ce qui est enregistré n'est perdu.</span></span></div>` : '';
      if (tete && $('#p-body')) $('#p-body').insertAdjacentHTML('afterbegin', tete);
      if (horsLigneP) $$('#p-body [data-payer], #p-body #p-corr-non, #p-body #p-bap-ok').forEach(b => { b.disabled = true; b.title = 'Pas de réseau : ce geste attend la connexion'; });
      bindRowMenus($('#p-body'), id => {
        const x = payslipById(id); if (!x) return [];
        const emp = employeeById(x.employeeId);
        if (lectureP) return [
          { icon: 'loupe', label: 'Voir le bulletin', hint: 'la feuille elle-même', run: () => apercuBulletin(x) },
          { icon: 'pdf', label: 'Exporter le bulletin en PDF', run: () => exportPayslip(x) }];
        return [
          ...(!x.paidDate && !(bapDuMois(Number(x.year), Number(x.month)) && !x.bonAPayerLe) && !horsLigneP ? [{ icon: 'argent', label: 'Marquer payé', hint: 'aujourd\'hui, au compte et au mode de sa fiche', run: () => marquerPaye(x.id) }] : []),
          // (1.248.1) « Voir le bulletin » est déjà le bouton de la ligne : le menu ne le répète pas.
          { icon: 'pdf', label: 'Exporter le bulletin en PDF', hint: 'À remettre au salarié', run: () => exportPayslip(x) },
          ...(x.paidDate ? [{ icon: 'restaurer', label: 'Régulariser sur un mois suivant…', hint: 'ce qui manquait, ou ce qui a été payé en trop : le bulletin payé ne change pas', run: () => regularisationFenetre(x, () => draw(), { rectificatif: b0 => demanderCorrection(C.payslipsOf(data, Number(b0.year), Number(b0.month)), Number(b0.year), Number(b0.month)) }) },
            // (1.274.0, audit G05) « Modifier le bulletin payé » n'existe plus : le serveur le refuse ; on régularise, ou on
            // annule le paiement d'un virement qui n'a pas eu lieu.
            ]
            : [{ icon: 'modifier', label: 'Modifier le bulletin', hint: 'Primes, retenues, date et compte du paiement', run: () => payslipForm(x, emp, x.year, x.month, () => draw()) },
              // (1.248.1) Un bulletin pas encore payé se supprime d'ici (il fallait l'ouvrir pour trouver « Supprimer ») ; « Annuler » le rend.
              ...(x.valideLe || horsLigneP ? [] : [{ icon: 'annuler', label: 'Supprimer le bulletin…', hint: 'pas encore payé : « Établir » le refait ensuite', run: async () => {
                // (1.305.0) D'un mois que le cabinet a validé : la question le dit, le message après offre de le lui dire.
                await periodeValideeLue();
                const dvSupB = dateDansLaPeriodeValidee([C.payslipDate(x)]);
                // Le bulletin rangé ne porte pas le nom : celui de la fiche (« de undefined » jusqu'à la 1.305.0).
                const nomB = (emp && emp.name) || 'ce salarié';
                if (!await confirmDialog(`Supprimer le bulletin ${deDit(nomB)} pour ${MONTHS_LONG[Number(x.month) - 1]} ${x.year} ? Il n'est pas payé : il se rétablit ensuite d'un clic.${dvSupB ? ` ${phraseAnnulationValidee(dvSupB, { sujet: 'Il', fem: false })}` : ''}`, 'Supprimer', true, { titre: 'Supprimer ce bulletin ?' })) return;
                if (closedBlock(C.payslipDate(x), 'Ce bulletin')) return;
                const garde = deepCopy(payslipById(x.id));
                data.payslips = data.payslips.filter(z => z.id !== x.id); save(true); draw();
                if (dvSupB) direAuComptableApres(`Bulletin ${deDit(nomB)} supprimé`, { fait: 'de supprimer', fem: false, annule: true, quoi: `le bulletin ${siMandat(`${deDit(nomB)} `)}${deDit(`${MONTHS_LONG[Number(x.month) - 1]} ${x.year}`)}, daté du ${C.fmtDate(dvSupB)}` });
                else toastUndo(`Bulletin ${deDit(nomB)} supprimé`, () => { if (garde && !payslipById(garde.id)) { data.payslips.push(garde); save(true); draw(); } });
              } }])]),
          ...(x.paidDate ? [{ icon: 'annuler', label: 'Annuler le paiement…', hint: 'un virement rejeté par la banque : le salaire redevient à payer', run: () => annulerPaiementSalaire(C.payslipsOf(data, x.year, x.month).find(b => b.id === x.id) || x) }] : [])
        ];
      });
    }
    // (1.267.0) « À ne pas oublier » (la maquette paie-v2, « carteRappels » ; c'était « À traiter » sur « Le mois ») : ce qui
    // attend un geste sur les fiches (un RIB, un n° CNSS, une fin d'essai, un CDD qui finit), chacun avec son bouton. Les
    // fiches qui partagent un n° CNSS ou un RIB tiennent sur une ligne (1.253.0) : « Corriger » ouvre la première à reprendre.
    // (1.390.464) Ses lignes, telles qu'elles se montrent : la pastille d'« Aujourd'hui » les compte. Elle comptait les fiches (17) au-dessus
    // de trois lignes.
    function lignesARappeler(traiter) {
      const lignesT = [], doubles = {};
      traiter.forEach((x, i) => {
        if (!x.double) { lignesT.push({ x, i }); return; }
        const k = `${x.focus}|${x.double.de}`;
        if (doubles[k]) { doubles[k].noms.push(x.double.nom); return; }
        doubles[k] = { x, i, noms: [x.double.de, x.double.nom] }; lignesT.push(doubles[k]);
      });
      return lignesT;
    }
    function aNePasOublierHtml(traiter) {
      const lignesT = lignesARappeler(traiter);
      const nomsT = l => l.length > 4 ? `${l.slice(0, 3).join(', ')} et ${l.length - 3} autres` : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`;
      const ligneT = ({ x, i, noms }) => {
        if (!noms) return `<li>${pmAv(x.initiales, x.couleur)}<span class="apy-n"><b>${h(x.titre)}</b><small title="${h(x.dit)}">${h(x.dit)}</small></span><span class="pa-auj-g2"><button type="button" class="btn mini btn-ghost" data-tard="${i}" title="Le rappel revient lundi prochain" aria-label="Plus tard : ${h(x.titre)}, revient lundi">Plus tard</button><button type="button" class="btn mini" data-traiter="${i}">${h(x.geste)}</button></span></li>`;
        const titre = noms.length > 2 ? `Le même ${x.double.quoi} sur ${noms.length} fiches` : `${x.double.nom} : le même ${x.double.quoi} ${C.queNom(x.double.de)}`;
        const dit = `${noms.length > 2 ? `${nomsT(noms)} : ` : ''}${x.focus === 'cnss' ? `la déclaration du trimestre mettrait leurs salaires sur un seul assuré` : `leurs salaires partiraient sur un seul compte`}`;
        return `<li data-double="${h(x.focus)}">${pmAv(x.initiales, x.couleur)}<span class="apy-n"><b>${h(titre)}</b><small title="${h(dit)}">${h(dit)}</small></span><button type="button" class="btn mini" data-traiter="${i}" title="${h(`Ouvre la fiche ${deNomP(x.double.nom)}`)}">${h(x.geste)}</button></li>`;
      };
      return `<div class="apy carte pa-auj-c" id="p-traiter"><div class="apy-t"><b>À ne pas oublier</b><span class="mu">${lignesT.length ? `${pl(lignesT.length, 'chose')} qui attend${lignesT.length > 1 ? 'ent' : ''} un geste` : 'rien en ce moment'}</span></div>
        ${lignesT.length ? `<ul class="apy-l pa-auj-l">${lignesT.map(ligneT).join('')}</ul>` : `<div class="pa-auj-vide">${lfIc('coche', 18)}<span>Rien à surveiller : un RIB ou un n° CNSS qui manque, une fin d'essai, un CDD qui finit arrivent ici, avec leur bouton.</span></div>`}</div>`;
    }
    // Chaque ligne mène à son geste : la fiche sur la bonne case, la fenêtre qui complète, la fin d'essai.
    function lierANePasOublier(traiter, apres) {
      $$('#p-body [data-tard]').forEach(b => b.onclick = () => {
        const x = traiter[Number(b.dataset.tard)]; if (!x) return;
        const T = tardsLus(), cle = cleRappel(x), avant = T[cle], l = lundiProchain();
        const ecrire = v => { const U = tardsLus(); if (v) U[cle] = v; else delete U[cle]; try { localStorage.setItem(tardCle(), JSON.stringify(U)); } catch (_) { /* poste sans stockage : le rappel reste */ } apres(); };
        ecrire(l);
        toastUndo(`« ${x.titre} » revient le lundi ${l.slice(8, 10)}/${l.slice(5, 7)}`, () => ecrire(avant || ''));
      });
      $$('#p-body [data-traiter]').forEach(b => b.onclick = () => {
        const x = traiter[Number(b.dataset.traiter)]; if (!x) return;
        const e = employeeById(x.salarie);
        if (x.societe) return allerParametres('entreprise', 'p-identite:' + x.societe);
        if (x.demande) { s.tab = 'conges'; marquerVue(); return draw(); }
        if (x.essai && e) return finEssaiFenetre(e, apres);
        if (x.conge) return leaveForm((data.leaves || []).find(l => l.id === x.conge), null, apres);
        if (x.saisie && e) return saisieFenetre(e, (e.saisies || []).find(z => z.id === x.saisie), apres);
        if (x.focus && e && ['cnss', 'iban', 'cin'].includes(x.focus) && !(x.double)) return completerFenetre(e, apres);
        if (x.focus && e) return employeeForm(e, apres, { focus: x.focus });
        if (e) location.hash = `#/salarie/${encodeURIComponent(e.id)}`;
      });
    }
    // Aller au mois et à l'étape d'un geste (le bouton vert d'« Aujourd'hui »).
    function allerAuMois(p) {
      s.year = String(p.y); s.month = String(p.m); s.quarter = String(Math.ceil(p.m / 3)); s.moisTouche = true;
      s.tab = p.etape; marquerVue(); draw();
      // (1.355.2) Le bouton dit le geste (« Remettre le bulletin d'octobre », « Payer les salaires… ») : il le FAIT, au lieu
      // de déposer sur le mois où il fallait recliquer un bouton du même nom.
      const b = $({ payer: '#p-payer', etablir: '#p-gen', remettre: '#p-remettre' }[p.sorte] || '#rien');
      if (b && !b.disabled) b.click();
    }
    // (1.267.0) « Aujourd'hui » (la maquette paie-v2, « ongletJour ») : à gauche la journée (qui est là, ce qui change, la
    // valider) et les gestes de tous les jours ; à droite les demandes et ce qu'il ne faut pas oublier. Un mois passé qui n'est
    // pas fini se dit en tête, avec son bouton vert (il n'y en a qu'un sur la page).
    function drawAujourdhui() {
      const p = principalDuJour(), traiter = rappelsDuJour();
      let tete = '';
      if (p && p.avant) {
        const mo = C.payslipsOf(data, p.y, p.m), n = C.missingPayslips(data, p.y, p.m).length, nom = MONTHS_LONG[p.m - 1];
        const dE = C.declarationMensuelleSalaires(data, p.y, p.m), deposee = (data.socialFilings || []).some(f => f.id === `dm-${p.y}-${String(p.m).padStart(2, '0')}`);
        const quoi = { correction: 'une correction proposée par ton cabinet attend ta réponse, avant le paiement',
          approuver: `ton cabinet a préparé ${mo.length > 1 ? 'les bulletins : ils attendent' : 'le bulletin : il attend'} ton accord (ton « bon à payer »), puis tu paies`,
          etablir: `${pl(n, 'bulletin')} à établir, puis à payer`,
          regler: `${pl(bloquantsDe(p.y, p.m).length, 'chose')} à régler dans le pointage (${bloquantsDe(p.y, p.m).length > 1 ? 'elles changent' : 'elle change'} un montant), puis ${modeDuMois(p.y, p.m) === 'tenue' ? 'tu l\'envoies à ton cabinet, qui prépare les bulletins' : `${pl(n, 'bulletin')} à établir`}`,
          envoyer: 'son pointage attend d\'être validé : c\'est l\'envoyer à ton cabinet, qui prépare les bulletins',
          payer: `${mo.length > 1 ? 'les bulletins sont établis' : 'le bulletin est établi'} ; ${pl(mo.filter(x => !x.paidDate).length, 'salaire')} ${mo.filter(x => !x.paidDate).length > 1 ? 'ne sont' : 'n\'est'} pas encore payé${mo.filter(x => !x.paidDate).length > 1 ? 's' : ''}`,
          remettre: `${mo.length > 1 ? 'les salaires sont payés' : 'le salaire est payé'} ; ${pl(mo.filter(x => x.paidDate && !x.remisLe).length, 'bulletin')} à remettre` }[p.sorte];
        const decl = deposee || !dE.salaries ? '' : modeDuMois(p.y, p.m) === 'tenue' ? ` Sa déclaration, c'est ton cabinet qui la dépose, avant le ${C.fmtDate(dE.dueDate)}.` : ` Sa déclaration est à déposer avant le ${C.fmtDate(dE.dueDate)}.`;
        // (1.355.1) « Octobre n'est pas fini », lu le 11 novembre, disait que le mois n'était pas terminé : c'est sa PAIE.
        tete = `<div class="bandeau ambre pa-bandeau pa-ambre" id="pj-avant" role="status">${lfIc('alerte', 18)}<span class="txt"><b>${h(`La paie ${/^[aeiouyéè]/i.test(nom) ? `d'${nom}` : `de ${nom}`} n'est pas finie`)}</b><span>${h(capi(quoi))}.${h(decl)}</span></span><button type="button" class="btn btn-primary" id="pj-avant-go">${lfIc(p.ic, 15, 2.2)} ${h(p.dit)}</button></div>`;
      }
      const ecrit = !enLecture('employees');
      const gestes = ecrit ? [['pj-absence', 'echeance', 'Une absence prévue', 'congé, sur un ou plusieurs jours'], ['pj-avance', 'argent', 'Une avance', 'retenue sur la prochaine paie'],
        ['pj-document', 'pages', 'Un document', 'attestation, certificat…'], ['pj-depart', 'annuler', 'Un départ', 'fin de CDD, démission…']] : [];
      const dem = congesDemandes();
      $('#p-body').innerHTML = `${tete}<div class="pa-auj" id="p-auj"><div class="pa-auj-g"><div id="pj-jour"></div>
          ${gestes.length ? `<div class="pa-gestes" id="pj-gestes">${gestes.map(([id, ic, t, d]) => `<button type="button" class="pa-geste" id="${id}"><b>${lfIc(ic, 16)} ${t}</b><span>${d}</span></button>`).join('')}</div>` : ''}</div>
        <div class="pa-auj-d">${dem || `<section class="pa-carte pa-auj-c" id="cg-demandes-vide"><div class="pa-carte-t"><b>Les demandes</b><span class="mu">aucune en attente</span>${ecrit ? '<button type="button" class="btn btn-sm" id="pj-demande">Noter une demande…</button>' : ''}</div>
          <div class="pa-auj-vide">${lfIc('coche', 18)}<span>Rien en attente. Un salarié te demande un congé ? Note-le ici : il attend ta réponse sans se perdre, et rien ne compte avant.</span></div></section>`}${aNePasOublierHtml(traiter)}</div></div>`;
      drawPtJour();
      const apres = () => draw();
      if ($('#pj-avant-go')) $('#pj-avant-go').onclick = () => allerAuMois(p);
      if ($('#pj-absence')) $('#pj-absence').onclick = () => leaveForm(null, null, apres, s.ptJourIso || C.today());
      if ($('#pj-avance')) $('#pj-avance').onclick = () => advanceForm(null, null, apres);
      if ($('#pj-document')) $('#pj-document').onclick = () => choisirSalarie('Un document pour qui ?', e => hrDocForm(e, apres));
      if ($('#pj-depart')) $('#pj-depart').onclick = () => choisirSalarie('Qui part ?', e => sortieFenetre(e, apres));
      // « Noter une demande » : la fenêtre du congé, la case « c'est une demande » déjà cochée.
      if ($('#pj-demande')) $('#pj-demande').onclick = () => leaveForm(null, null, apres, s.ptJourIso || C.today(), true);   // (1.390.431) cochée après coup, la case faisait une saisie à abandonner d'une fenêtre intacte
      lierConges(apres);
      lierANePasOublier(traiter, apres);
    }
    // (1.267.0) L'étape « Payer » (la maquette paie-v2, « etapePayer ») : par virement (un seul ordre pour la banque, le RIB de
    // chacun), en espèces (contre un reçu), puis remettre à chacun son bulletin. Le bouton vert est en haut : payer, puis remettre.
    function drawPayer() {
      const y = Number(s.year), m = Number(s.month), cur = company().currency, mo = C.payslipsOf(data, y, m), nom = MONTHS_LONG[m - 1];
      const de = /^[aeiouyéè]/i.test(nom) ? `d'${nom}` : `de ${nom}`, bap = bapDuMois(y, m);
      const pasPrets = !mo.length || C.missingPayslips(data, y, m).length || mo.some(x => correctionEnAttente(x)) || (bap && mo.some(x => !x.paidDate && !x.bonAPayerLe));
      if (pasPrets && !mo.some(x => x.paidDate)) {
        $('#p-body').innerHTML = `<section class="pa-carte" id="p-payer-c"><div class="empty">${lfIc('argent', 18)} ${bap ? 'On paie après avoir approuvé les bulletins que ton cabinet prépare : c\'est l\'étape « Bulletins ».' : 'On paie après avoir établi les bulletins : c\'est l\'étape « Bulletins ».'}
          <div class="mt"><button type="button" class="btn" id="p-vers-bul">Aller aux bulletins</button></div></div></section>`;
        $('#p-vers-bul').onclick = () => allerVue('bulletins');
        return;
      }
      const somme = L => C.round3(L.reduce((a, x) => a + x.c.net, 0));
      const methode = x => x.method || (x.employee || {}).method || 'virement';
      const vir = mo.filter(x => methode(x) !== 'especes'), esp = mo.filter(x => methode(x) === 'especes');
      const sansRib = vir.filter(x => !x.paidDate && !String((x.employee || {}).iban || '').trim());
      const payes = mo.filter(x => x.paidDate), aRemettre = payes.filter(x => !x.remisLe);
      const jours = [...new Set(payes.map(x => x.paidDate))];
      const ban = bandeauxDuMois(mo, y, m, bap), rev = /id="p-rev-b"/.test(ban) ? ban : '';
      const prenoms = L => L.map(x => String(x.employeeName || '').split(' ')[0]).join(', ').replace(/, ([^,]*)$/, ' et $1');
      const ligne = (id, ic, titre, dit, gestes) => `<li id="${id}"><span class="apy-ic">${lfIc(ic, 18)}</span><span class="apy-n"><b>${titre}</b><small>${dit}</small></span><span class="pa-payer-g">${gestes}</span></li>`;
      $('#p-body').innerHTML = `${rev}<section class="apy carte" id="p-payer-c"><div class="apy-t"><b>Payer les salaires ${h(de)}</b><span class="mu">${payes.length === mo.length ? (jours.length === 1 ? `payé${mo.length > 1 ? 's' : ''} le ${C.fmtDate(jours[0])}` : 'tous payés') : `${C.money(somme(mo.filter(x => !x.paidDate)), cur)} à payer`}</span></div>
        <ul class="apy-l pa-payer-l">
          ${vir.length ? ligne('p-payer-vir', 'envoi', `Par virement · ${pl(vir.length, 'salarié')} · ${C.money(somme(vir), cur)}`, `un seul ordre de virement pour ta banque, avec le RIB de chacun${sansRib.length ? ` · <b class="warn-text">le RIB ${deNomP(h(prenoms(sansRib)))} manque</b>` : ''}`,
            `${sansRib.length ? `<button type="button" class="btn btn-sm" data-rib="${h(sansRib[0].employeeId)}">Compléter le RIB</button>` : ''}<button type="button" class="btn btn-sm" id="p-ordre">${lfIc('pages', 14)} L'ordre de virement</button>`) : ''}
          ${esp.length ? ligne('p-payer-esp', 'argent', `En espèces · ${pl(esp.length, 'salarié')} · ${C.money(somme(esp), cur)}`, `contre un reçu ${h(C.queNom(prenoms(esp)))} signe${esp.length > 1 ? 'nt' : ''} : il se prépare avec le paiement`, '') : ''}
          ${ligne('p-payer-rem', 'pages', aRemettre.length ? `Remettre ${aRemettre.length > 1 ? `les ${aRemettre.length} bulletins` : 'le bulletin'}` : payes.length === mo.length ? (mo.length > 1 ? 'Chacun a son bulletin' : 'Le bulletin est remis') : mo.length > 1 ? 'Remettre les bulletins' : 'Remettre le bulletin', aRemettre.length ? (aRemettre.length > 1 ? 'chacun en PDF, à donner en main propre ou à envoyer toi-même' : 'en PDF, à donner en main propre ou à envoyer toi-même') : payes.length === mo.length ? 'remis, avec la date' : mo.length > 1 ? 'une fois payés : chacun reçoit le sien, en PDF' : 'une fois payé : en PDF, à lui remettre', '')}
        </ul>
        <p class="pa-pied small muted">${lfIc('aide', 13)} Une fois l'argent parti, dis-le avec le bouton vert : la trésorerie et la comptabilité le voient, et le bulletin est marqué payé ; il ne se modifie plus (une erreur se corrige sur le bulletin suivant).${modeDuMois(y, m) === 'tenue' ? ' C\'est toi qui paies : ton cabinet n\'a pas ce geste.' : ''} Le journal de paie est dans le menu ⋯.</p></section>`;
      lierBandeauxDuMois(mo, y, m);
      if ($('#p-ordre')) $('#p-ordre').onclick = () => ordreVirementApercu(y, m);
      $$('#p-body [data-rib]').forEach(b => b.onclick = () => { const e = employeeById(b.dataset.rib); if (e) completerFenetre(e, () => draw()); });
    }
    // (1.256.0) Choisir le salarié d'un geste lancé du menu ⋯ (un document, une saisie, un départ) : ceux qui sont en poste.
    function choisirSalarie(titre, run) {
      const L = data.employees.filter(e => e.active !== false && !(e.endDate && e.endDate < C.today())).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'));
      if (!L.length) { toast('Aucun salarié en poste.', true); return; }
      modal(`<h2>${h(titre)}</h2><p class="sous-f">${pl(L.length, 'salarié')} en poste</p>
        <ul class="apy-l fen-l" id="cs-l">${L.map(e => `<li data-cs="${h(e.id)}" style="cursor:pointer">${pmAvDe(e.name)}<span class="apy-n"><b>${h(e.name || '')}</b><small>${h(e.position || '')}${e.hireDate ? ` · depuis ${C.fmtDate(e.hireDate)}` : ''}</small></span><button type="button" class="btn mini" data-cs-b="${h(e.id)}">Choisir</button></li>`).join('')}</ul>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button></div>`, (root, fermer) => {
        $$('[data-cs]', root).forEach(li => li.onclick = () => { const e = employeeById(li.dataset.cs); fermer(); if (e) run(e); });
      });
    }
    // L'ordre de virement du mois, depuis le menu ⋯ : les salaires payés (ou à payer) par virement, au RIB valable.
    function ordreVirementApercu(y, m) {
      const L = C.payslipsOf(data, y, m).filter(x => (x.method || (x.employee || {}).method || 'virement') === 'virement');
      const lignes = L.map(x => ({ name: x.employeeName, rib: String((x.employee || {}).iban || '').trim(), net: C.round3(Number((x.c || {}).net) || 0) })).filter(l => l.rib && C.verifRib(l.rib).ok);
      if (!lignes.length) { toast('Aucun salaire de ce mois ne part par virement à un RIB valable.', true); return; }
      const compte = (data.accounts || []).find(a => a.id === C.compteAEcrire(data, '', 'virement')) || {};
      const html = C.ordreDeVirementHtml(company(), { year: y, month: m, date: C.today(), compte: { bank: compte.bank || company().bank || '', rib: compte.rib || company().rib || '' }, lignes });
      apercuDocument({ titre: `Ordre de virement · salaires ${deNomP(MONTHS_LONG[m - 1])} ${y}`, html, fichier: `Ordre_de_virement_salaires_${y}-${String(m).padStart(2, '0')}.pdf`,
        cote: `<div class="pa-doc-i"><b>${pl(lignes.length, 'bénéficiaire')}</b><span>les salariés payés par virement à un RIB valable</span></div><div class="pa-doc-i"><b>À VÉRIFIER\u2060</b><span>certaines banques demandent leur propre formulaire, ou un fichier.</span></div>` });
    }
    // Le geste d'un contrôle qui n'est pas juste : la fiche à compléter, ou la case de l'entreprise. Une seule règle pour la carte de la page et pour la fenêtre (1.390.491).
    function gesteDuControle(c, traiter) {
      if (!c || c.ok) return null;
      if (c.id === 'cnss-employeur') return { libelle: 'Le renseigner', faire: () => allerParametres('entreprise', 'p-identite:cnss') };
      const t = (traiter || []).find(x => (c.id === 'cnss' && x.focus === 'cnss') || (c.id === 'rib' && x.focus === 'iban')), e = t && employeeById(t.salarie);
      return e ? { libelle: 'Compléter', faire: apres => employeeForm(e, apres, { focus: t.focus }) } : null;
    }
    // La ligne d'un contrôle, la même dans la page et dans la fenêtre. (1.390.491, constat 47) Son bouton est ICI : la page renvoyait à « À ne pas oublier », sur un autre
    // onglet, même pour le n° de l'employeur, qui n'est sur aucune fiche ; dans la fenêtre, deux cases vides l'envoyaient sous le texte.
    function ligneControle(c, g, marque) {
      return `<li class="${c.ok ? 'ok' : 'ko'}"><span class="apy-ok" style="justify-self:center;color:var(--${c.ok ? 'sarcelle-texte' : 'ambre-texte'})">${lfIc(c.ok ? 'coche' : 'aide', 16, 2.2)}</span><span class="apy-n"><b>${h(c.titre)}</b>${c.dit ? `<small>${h(c.dit)}</small>` : ''}</span>${g ? `<button type="button" class="btn mini" ${marque}>${h(g.libelle)}</button>` : '<span></span>'}</li>`;
    }
    // (1.256.0) « Les contrôles des bulletins » (la maquette, O22) : tous, ceux qui demandent un geste en tête, chacun avec son
    // bouton quand il en a un.
    function controlesFenetre(y, m, traiter) {
      const L = C.controlesDuMois(data, y, m), ko = L.filter(c => !c.ok), mo = MONTHS_LONG[m - 1];
      const lignes = ko.concat(L.filter(c => c.ok));
      modal(`<h2>Les ${L.length} contrôles des bulletins ${/^[aeiouyéè]/i.test(mo) ? 'd\'' : 'de '}${h(mo)}</h2><p class="sous-f">faits par SkanFact avant que tu les paies · ceux qui demandent un geste en tête</p>
        <ul class="apy-l fen-l" id="ctl-fen">${lignes.map((c, i) => ligneControle({ ...c, dit: c.dit || 'juste' }, gesteDuControle(c, traiter), `data-ctl-g="${i}"`)).join('')}</ul>
        <div class="modal-actions"><button type="button" class="btn btn-primary" data-close>Fermer</button></div>`, (root, fermer) => {
        $$('[data-ctl-g]', root).forEach(b => b.onclick = () => {
          const g = gesteDuControle(lignes[Number(b.dataset.ctlG)], traiter); if (!g) return;
          fermer(); g.faire(() => draw());
        });
      }, null, { classe: 'pv-large' });
    }
    // Établir les bulletins manquants : le bouton de l'en-tête (il était dans la carte avant 1.222.0).
    // (1.390.507) Ceux qui n'ont aucun jour payé ce mois-là : ils n'attendent pas de bulletin, et ça se dit au lieu de se taire.
    const sansPaieDit = (y, m) => { const L = C.missingPayslips(data, y, m, { sansPaie: true }); return L.length ? `<b>${h(L.map(e => e.name).join(', '))}</b> ${L.length > 1 ? 'n\'ont' : 'n\'a'} aucun jour payé en ${h(MONTHS_LONG[m - 1])} : pas de bulletin.` : ''; };
    async function etablirBulletins() {
      const y = Number(s.year), m = Number(s.month);
      const missing = C.missingPayslips(data, y, m);
      if (!missing.length) return;
      // Les contrôles AVANT la grande question (règle 7.6.0).
      // (1.267.0, morceau C) Le mois en cours à partir du 25, jamais un mois à venir ; ce qui change un montant d'abord.
      { const nom = MONTHS_LONG[m - 1], de = /^[aeiouyéè]/i.test(nom) ? `d'${nom}` : `de ${nom}`;
        if (moisAVenir(y, m)) { toast(`Les bulletins ${de} se préparent quand le mois a commencé.`, true); return; }
        const bl = bloquantsDe(y, m);
        if (bl.length) { toast(`Les bulletins ${de} attendent : ${pl(bl.length, 'chose')} à régler dans le pointage, qui ${bl.length > 1 ? 'changent' : 'change'} un montant. « Pointer » les montre, chacune avec son bouton.`, true); allerVue('pointage'); return; } }
      if (licenceBlock('Créer les bulletins du mois', 'paie')) return;
      // (1.248.0) La question montre CE qui va s'établir (recette du 02/11 : un mur de texte, aucun nom ni montant) :
      // chaque salarié, son brut et son net du mois, puis ce qui est repris, en une ligne.
      const stA = C.payrollSettings(data);
      // (1.390.426) Payé à la journée ou à l'heure et pas pointé (`t`) : le nombre se tape ici, sur sa ligne ; laissé vide, son bulletin
      // reste à établir (jamais un mois plein que personne n'a vérifié).
      const calculer = (e, i) => C.computePayslip(e, { ...i, year: y, month: m }, stA), saisieTapee = (e, n) => C.saisieAuTemps(data, C.employeAuMois(e, y, m), y, m, n);
      // (1.390.507) Un bulletin que le serveur refuserait (son brut tombe à zéro, ses retenues dépassent ce qu'il touche) reste à faire à la main, et la ligne dit pourquoi. Un
      // seul faisait refuser ceux de tout le monde : « Rien n'a été enregistré ».
      const juger = (e, i) => {
        const j = C.saisiePaieValide({ ...i, year: y, month: m }, e, stA), n = Number(i.absentDays) || 0;
        return j.ok ? '' : (n && n <= i.workedDays && !(calculer(e, i).gross > 0) ? `${pl(n, 'jour')} d'absence sans solde : son brut tombe à zéro.` : j.motif).replace(/ (?=[:;?!])/g, '\u00a0');
      };
      const apercu = missing.map(e => { const i = C.payslipInputFor(data, e, y, m), t = i.temps && i.temps.aConfirmer ? i.temps : null; return { e, c: calculer(e, i), t, n: null, refus: t ? '' : juger(e, i) }; });
      const refuses = () => apercu.filter(x => x.refus), aRefaire = x => `<small class="warn-text etab-refus">${h(x.refus)} <button type="button" class="lien" data-etab-main="${h(x.e.id)}">Faire son bulletin à la main</button></small>`;
      const sansDit = sansPaieDit(y, m), tiret = '<span class="muted">—</span>', surs = apercu.length - refuses().length;
      const pasPointes = apercu.filter(x => x.t), motT = t => (t.unite === 'heure' ? 'heures' : 'jours');
      const cur = data.settings && data.settings.currency, solidariteNeuve = C.solidariteQuiChange(y, m);
      // (1.305.0) Un mois que le cabinet a validé (des bulletins oubliés, établis après coup) : la question le dit avant, sans
      // rien bloquer ; chez lui, la paie du mois s'écrit au premier jour encore ouvert.
      await periodeValideeLue();
      const dvEtab = dateDansLaPeriodeValidee([C.payslipDate({ year: y, month: m })]);
      const phraseEtab = !dvEtab ? '' : missing.length > 1
        ? `Ces bulletins sont datés du ${C.fmtDate(dvEtab)}, dans la période que ton cabinet a validée (jusqu'au ${C.fmtDate(o.valide().jusqua)}) : chez lui, ils s'écriront au ${C.fmtDate(premierJourOuvert())}, le premier jour encore ouvert. En les établissant, tu pourras le lui dire.`
        : phrasePeriodeValidee(dvEtab, dvEtab, { sujet: 'Ce bulletin', fem: false, neuve: true, geste: 'En l\'établissant' });
      const ok = await new Promise(resolve => {
        let fini = false;
        modal(`<h2>Établir ${surs === missing.length ? (missing.length > 1 ? `les ${missing.length} bulletins` : 'le bulletin') : `${surs} bulletin${sPl(surs)} sur ${missing.length}`} ${/^[aeiouh]/i.test(MONTHS_LONG[m - 1]) ? 'd’' : 'de '}${h(MONTHS_LONG[m - 1])} ${h(s.year)}</h2>
          <div class="scroll-x"><table class="list compact" id="p-etab-liste"><thead><tr><th>Salarié</th><th class="r">Brut</th><th class="r">Net à payer</th></tr></thead><tbody>
          ${apercu.map(x => { const { e, c, t } = x; return `<tr><td>${h(e.name || '')}${e.endDate && e.endDate.slice(0, 7) === `${y}-${String(m).padStart(2, '0')}` ? ` <span class="small muted">· jusqu'au ${C.fmtDate(e.endDate)}</span>` : e.hireDate && e.hireDate.slice(0, 7) === `${y}-${String(m).padStart(2, '0')}` ? ` <span class="small muted">· depuis le ${C.fmtDate(e.hireDate)}</span>` : ''}${t ? `<span class="etab-n"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-etab-n="${h(e.id)}" aria-label="${t.unite === 'heure' ? 'Heures payées' : 'Jours payés'} ${deNomP(h(e.name || ''))}"> ${motT(t)} payé${t.unite === 'heure' ? 'e' : ''}s <button type="button" class="lien" data-etab-cal="${h(e.id)}">Mettre ${pct(t.nombre)}</button><small class="muted">le mois du calendrier</small></span>` : ''}<span data-etab-r="${h(e.id)}">${x.refus ? aRefaire(x) : ''}</span></td><td class="r nw"${t ? ` data-etab-b="${h(e.id)}"` : ''}>${t || x.refus ? tiret : C.money(c.gross, '')}</td><td class="r nw"${t ? ` data-etab-net="${h(e.id)}"` : ''}>${t || x.refus ? tiret : `<b>${C.money(c.net, cur)}</b>`}</td></tr>`; }).join('')}
          </tbody></table></div>
          ${sansDit ? `<p class="small mt" id="p-etab-sans">${sansDit}</p>` : ''}
          ${pasPointes.length ? `<p class="small mt" id="p-etab-pointe" role="status" aria-live="polite"></p>` : ''}
          ${`${y}-${String(m).padStart(2, '0')}` === C.today().slice(0, 7) ? `<div class="warn-box mt" id="p-etab-encours"><b>${h(MONTHS_LONG[m - 1].charAt(0).toUpperCase() + MONTHS_LONG[m - 1].slice(1))} n'est pas fini.</b> ${ceQuiPeutChanger(y, m)} Le bulletin le signalera, avec le bouton qui le met à jour.</div>` : ''}
          ${/* (1.390.421) Le mois où la loi change le taux : le net bouge sans que rien n'ait bougé chez le salarié. */''}
          ${solidariteNeuve && apercu.some(({ c }) => c.css > 0 && c.rates.solidarity === solidariteNeuve.taux) ? `<p class="small mt" id="p-etab-solidarite"><b>La contribution de solidarité passe à ${pct(solidariteNeuve.taux)} %</b> en ${h(MONTHS_LONG[m - 1])} ${y} (${pct(solidariteNeuve.avant)} % avant, loi de finances ${y}) : le net ${solidariteNeuve.taux > solidariteNeuve.avant ? 'baisse' : 'monte'} un peu.</p>` : ''}
          ${C.baremesNonRelus(y, m) ? `<div class="warn-box mt" id="p-etab-relus">${relusDit(C.baremesNonRelus(y, m), m)}</div>` : ''}
          <p class="small muted mt">Repris de chaque fiche : le brut (au prorata d'une entrée ou d'une sortie dans le mois), les primes, les absences non payées et les heures du pointage, les avances.${apercu.some(x => x.c.temps) ? ' À la journée ou à l\'heure : son prix, multiplié par ce que le pointage compte.' : ''} Rien n'est payé : tu pourras encore modifier chaque bulletin.</p>
          ${phraseEtab ? `<p class="cab-valide" id="p-etab-valide" role="status">${lfIc('aide', 15)}<span>${h(phraseEtab)}</span></p>` : ''}
          <div class="modal-actions"><button class="btn" data-close>Annuler</button><button class="btn btn-primary" id="ok"${surs ? '' : ' hidden'}>Établir</button></div>`,
          (root, close) => {
            const vides = () => pasPointes.filter(x => x.n == null);
            const aLaMain = () => $$('[data-etab-main]', root).forEach(b => { b.onclick = () => { fini = true; close(); resolve(false); payslipForm(null, employeeById(b.dataset.etabMain), y, m, () => draw()); }; });
            const dire = () => { const V = vides(), d = $('#p-etab-pointe', root); if (d) d.innerHTML = V.length ? `<b>${h(V.map(x => x.e.name).join(', '))}</b> : ${h(MONTHS_LONG[m - 1])} n'est pas pointé. Tape ${V.length > 1 ? 'leur nombre' : `ses ${motT(V[0].t)}`}, ou laisse vide : ${V.length > 1 ? 'leurs bulletins resteront' : 'son bulletin restera'} à établir.` : 'Ce que tu as tapé se lira « à la main » sur le bulletin.'; };
            const poser = x => {
              const c = $(`[data-etab-n="${x.e.id}"]`, root), n = c.value.trim() === '' ? NaN : nombreFr(c.value), bon = n >= 0 && n <= (x.t.unite === 'heure' ? 744 : 31);
              c.setAttribute('aria-invalid', String(c.value.trim() !== '' && !bon));
              x.n = bon ? C.round3(n) : null; x.refus = ''; if (x.n != null) { const i = saisieTapee(x.e, x.n); x.c = calculer(x.e, i); x.refus = juger(x.e, i); }
              $(`[data-etab-b="${x.e.id}"]`, root).innerHTML = x.n == null || x.refus ? tiret : C.money(x.c.gross, '');
              $(`[data-etab-net="${x.e.id}"]`, root).innerHTML = x.n == null || x.refus ? tiret : `<b>${C.money(x.c.net, cur)}</b>`;
              $(`[data-etab-r="${x.e.id}"]`, root).innerHTML = x.refus ? `<small class="warn-text etab-refus">${h(x.refus)}</small>` : '';
              dire();
            };
            aLaMain();
            pasPointes.forEach(x => { const c = $(`[data-etab-n="${x.e.id}"]`, root); c.oninput = () => poser(x); $(`[data-etab-cal="${x.e.id}"]`, root).onclick = () => { c.value = frChiffre(x.t.nombre); poser(x); c.focus(); }; });
            dire(); if (pasPointes.length) $(`[data-etab-n="${pasPointes[0].e.id}"]`, root).focus();
            $('#ok', root).onclick = () => {
              const mal = pasPointes.find(x => $(`[data-etab-n="${x.e.id}"]`, root).getAttribute('aria-invalid') === 'true');
              if (mal) return refus($(`[data-etab-n="${mal.e.id}"]`, root), mal.t.unite === 'heure' ? 'Un nombre d\'heures, entre 0 et 744.' : 'Un nombre de jours, entre 0 et 31.');
              if (vides().length === apercu.length) return refus($(`[data-etab-n="${pasPointes[0].e.id}"]`, root), `Tape ses ${motT(pasPointes[0].t)} payé${pasPointes[0].t.unite === 'heure' ? 'e' : ''}s : ${MONTHS_LONG[m - 1]} n'est pas pointé.`);
              if (!apercu.some(x => (!x.t || x.n != null) && !x.refus)) { const x = pasPointes.find(q => q.refus); return refus(x && $(`[data-etab-n="${x.e.id}"]`, root), x ? x.refus : refuses()[0].refus); }
              fini = true; close(); resolve(true);
            };
            $('[data-close]', root).onclick = () => { fini = true; close(); resolve(false); };
          },
          () => { if (!fini) resolve(false); });
      });
      if (!ok) return;
      const faits = apercu.filter(x => (!x.t || x.n != null) && !x.refus), aMain = refuses().map(x => x.e.name), restent = apercu.filter(x => x.t && x.n == null).map(x => x.e.name);
      const resteDit = (restent.length ? ` ; ${restent.join(', ')} : pas pointé${sPl(restent.length)}, ${restent.length > 1 ? 'leurs bulletins restent' : 'son bulletin reste'} à établir` : '')
        + (aMain.length ? ` ; ${aMain.join(', ')} : ${aMain.length > 1 ? 'leurs bulletins restent' : 'son bulletin reste'} à faire à la main` : '');
      const st = C.payrollSettings(data);
      if (closedBlock(C.payslipDate({ year: y, month: m }), 'Ces bulletins')) return;
      faits.forEach(({ e, t, n }) => {
        const input = { ...(t ? saisieTapee(e, n) : C.payslipInputFor(data, e, y, m)), year: y, month: m };
        data.payslips.push({ id: C.uid(), employeeId: e.id, ...input,
          computed: C.computePayslip(e, input, st), paidDate: '', accountId: '', method: e.method || 'virement',
          reference: '', issuedAt: C.today() });
      });
      save(true); draw();
      if (dvEtab) {
        // Le message dit la devise (l'aperçu de la fenêtre, en colonnes, la tait).
        const net = C.round3(faits.reduce((a, x) => a + (Number(x.c.net) || 0), 0)), dev = company().currency;
        direAuComptableApres(`${pl(faits.length, 'bulletin')} établi${sPl(faits.length)}${resteDit}`, { fait: 'd\'établir', fem: false, plur: faits.length > 1,
          quoi: faits.length > 1 ? `les ${faits.length} bulletins ${deDit(`${MONTHS_LONG[m - 1]} ${y}`)}${siMandat(` (${faits.map(x => x.e.name).join(', ')})`)}, datés du ${C.fmtDate(dvEtab)} (net ${C.money(net, dev)})`
            : `le bulletin ${siMandat(`${deDit(faits[0].e.name)} `)}${deDit(`${MONTHS_LONG[m - 1]} ${y}`)}, daté du ${C.fmtDate(dvEtab)}${siMandat(` (net ${C.money(net, dev)})`)}` });
      } else toast(`${pl(faits.length, 'bulletin')} établi${sPl(faits.length)}${resteDit}`);
    }
    // Remettre les bulletins payés : chacun en PDF, à donner ou envoyer ; la remise se garde sur le bulletin (un fait, avec
    // son jour), et « Annuler » la défait. SkanFact n'envoie rien tout seul : il prépare les PDF.
    function remettreBulletins() {
      const y = Number(s.year), m = Number(s.month);
      const L = C.payslipsOf(data, y, m).filter(x => x.paidDate && !x.remisLe);
      if (!L.length) return;
      // (1.248.1) Recette du 02/11 : « à envoyer à x » laissait croire que SkanFact envoyait ; on ne choisissait pas qui ;
      // « Voir » ne montrait que le premier. Une case et un « Voir » par salarié ; la phrase dit ce que fait SkanFact.
      const emailDe = x => String((employeeById(x.employeeId) || {}).email || '').trim();
      modal(`<h2>Remettre ${L.length > 1 ? `les ${L.length} bulletins` : 'le bulletin'} ${/^[aeiouh]/i.test(MONTHS_LONG[m - 1]) ? 'd’' : 'de '}${h(MONTHS_LONG[m - 1])}</h2>
        ${/* (1.257.0) La fenêtre de la maquette (O03) : une ligne par salarié, son moyen et le détail dessous, la règle en pied. */''}
        <div class="scroll-x"><table class="mini lu rm-t" id="rm-liste"><thead><tr><th class="nw"><input type="checkbox" id="rm-tous" checked aria-label="Tout cocher"></th><th>Salarié</th><th>Comment</th><th></th></tr></thead><tbody>${L.map(x => `<tr><td><input type="checkbox" data-rm="${h(x.id)}" checked aria-label="Remettre le bulletin ${h(deNomP(x.employeeName))}"></td><td><b>${h(x.employeeName)}</b></td><td>${emailDe(x) ? `par e-mail, par toi<small class="mono">${h(emailDe(x))}</small>` : 'imprimé, en main propre<small>pas d’e-mail sur sa fiche</small>'}</td><td class="r"><button type="button" class="btn btn-sm" data-rm-voir="${h(x.id)}">${lfIc('oeil', 14)} Voir</button></td></tr>`).join('')}</tbody></table></div>
        <p class="regle small">${lfIc('aide', 13, 2)} SkanFact prépare le PDF de chaque bulletin coché, celui de son salarié seulement, et note qu'il est remis, avec la date. Il n'envoie rien : tu le donnes en main propre, ou tu l'envoies toi-même. À VÉRIFIER\u2060 : la remise électronique, et la signature du salarié sur un registre.</p>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="rm-ok"></button></div>`, (root, fermer) => {
        const choisis = () => L.filter(x => $(`[data-rm="${x.id}"]`, root).checked);
        const maj = () => { const n = choisis().length; $('#rm-ok', root).disabled = !n; $('#rm-ok', root).innerHTML = `${lfIc('exporter', 15)} ${n ? `Préparer ${n > 1 ? `les ${n} PDF` : 'le PDF'} et marquer remis` : 'Coche au moins un bulletin'}`; $('#rm-tous', root).checked = n === L.length; $('#rm-tous', root).indeterminate = n > 0 && n < L.length; };
        $$('[data-rm]', root).forEach(c => c.onchange = maj);
        $('#rm-tous', root).onchange = () => { $$('[data-rm]', root).forEach(c => { c.checked = $('#rm-tous', root).checked; }); maj(); };
        $$('[data-rm-voir]', root).forEach(b => b.onclick = () => { const x = payslipById(b.dataset.rmVoir); if (x) apercuBulletin(x); });
        maj();
        $('#rm-ok', root).onclick = async () => {
          const C2 = choisis(); if (!C2.length) return;
          const jour = C.today();
          for (const x of C2) { const b = payslipById(x.id); if (b) b.remisLe = jour; }
          save(true); fermer(); draw();
          for (const x of C2) { const b = payslipById(x.id); if (b) await exportPayslip(b); }
          toastUndo(`${pl(C2.length, 'bulletin')} remis aujourd'hui`, () => { for (const x of C2) { const b = payslipById(x.id); if (b) delete b.remisLe; } save(true); draw(); });
        };
      });
    }
    // « L'année » : ce que la paie a coûté mois par mois, et ce que l'année a versé (les chiffres qui étaient en haut du mois).
    function drawAnnee() {
      const y = Number(s.year), sum = C.payrollSummary(data, y);
      const mois = Array.from({ length: 12 }, (_, i) => { const L = C.payslipsOf(data, y, i + 1); return { m: i + 1, n: L.length, brut: C.round3(L.reduce((a, x) => a + x.c.gross, 0)), cout: C.round3(L.reduce((a, x) => a + x.c.employerCost, 0)), payes: L.filter(x => x.paidDate).length }; });
      const max = Math.max(...mois.map(x => x.cout), 0.001), dernier = mois.reduce((a, x) => (x.n ? x.m : a), 0);
      $('#p-body').innerHTML = `<div class="pa-tuiles" id="p-annee-chiffres">
          <div class="pa-tuile"><span class="t">Coût de la paie ${h(s.year)} ${info('pay.employerCost')}</span><b class="m">${montantU(sum.cost, cur)}</b><span class="s">${sum.count ? `${pl(sum.count, 'bulletin')} pour ${pl(sum.employees, 'salarié')}` : `aucun bulletin établi en ${h(s.year)}`}</span></div>
          <div class="pa-tuile"><span class="t">Net versé ${info('pay.netVerse')}</span><b class="m">${montantU(sum.netPaid, cur)}</b><span class="s">${sum.net - sum.netPaid > 0.0005 ? `sur ${C.money(sum.net, cur)} de net dans l'année : ${C.money(C.round3(sum.net - sum.netPaid), cur)} encore à verser` : 'ce que touchent les salariés'}</span></div>
          <div class="pa-tuile"><span class="t">CNSS ${h(s.year)} ${info('pay.cnssTotal')}</span><b class="m">${montantU(C.round3(sum.cnssEmployee + sum.cnssEmployer + sum.accident), cur)}</b><span class="s">${(() => { const rr = C.cnssNonDeclaree(data, y); return !sum.count ? 'parts salarié et employeur' : rr > 0.0005 ? `dont ${C.money(rr, cur)} pas encore déclarés` : 'tout est déclaré'; })()}</span></div>
          <div class="pa-tuile"><span class="t">Impôt retenu ${info('pay.impot')}</span><b class="m">${montantU(C.round3(sum.irpp + sum.css), cur)}</b><span class="s">IRPP et solidarité, à reverser au Trésor</span></div></div>
        <section class="pa-carte" id="p-annee"><div class="pa-carte-t"><b>Le coût de la paie, mois par mois</b><span class="mu">brut et charges de l'employeur ; au survol, chaque mois</span></div>
          <div class="pa-graphe" role="img" aria-label="Coût de la paie de ${h(s.year)}, mois par mois">${mois.map(x => `<div class="pa-barre${x.m === dernier ? ' der' : ''}" title="${h(MONTHS_LONG[x.m - 1])} : ${x.n ? `${pl(x.n, 'bulletin')} · brut ${C.money(x.brut, cur)} · coût ${C.money(x.cout, cur)} · ${x.payes === x.n ? 'payé' : `${x.n - x.payes} à payer`}` : 'aucun bulletin'}"><span class="v">${x.m === dernier || (x.n && x.m === mois.find(z => z.n).m) ? C.money(x.cout, '') : ''}</span><i style="height:${Math.round(x.cout / max * 128)}px"></i><small>${h(['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][x.m - 1])}</small></div>`).join('')}</div>
          ${dernier ? (() => {
            // (plateforme) 1.227.0 — sous le graphique, ce qu'il additionne (la maquette) : le brut et le coût de l'année, mois faits.
            const premier = mois.find(z => z.n).m, brutAn = C.round3(mois.reduce((a, z) => a + z.brut, 0)), coutAn = C.round3(mois.reduce((a, z) => a + z.cout, 0));
            const de = premier === dernier ? MONTHS_LONG[dernier - 1] : `${MONTHS_LONG[premier - 1]} à ${MONTHS_LONG[dernier - 1]}`;
            return `<div class="pa-annee-w"><table class="list compact pa-annee-t"><tbody><tr><td>${h(de.charAt(0).toUpperCase() + de.slice(1))} : brut</td><td class="r nw">${C.money(brutAn, '')}</td></tr><tr><td>Coût (brut et charges de l'employeur)</td><td class="r nw"><b>${montantU(coutAn, cur)}</b></td></tr></tbody></table></div>`;
          })() : ''}</section>
        ${dernier ? (() => {
          // « Où va la paie du mois » : par poste (la fiche d'un salarié n'a pas d'équipe ; le poste en tient lieu), sa part du coût.
          // (1.253.0) Sur la page de l'année, l'année entière (elle disait « de novembre » sous « Coût de la paie 2026 ») ; un
          // salarié compte une fois par poste, même avec douze bulletins.
          const L = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap(mm => C.payslipsOf(data, y, mm)), tot = C.round3(L.reduce((a, x) => a + x.c.employerCost, 0)), G = {};
          // (1.257.0) Par ÉQUIPE quand il y en a (maquette « Où va la paie »), avec ce que le pointage de l'année en dit : les
          // heures sup payées, les jours sans solde, les retards ; sinon par poste, comme avant.
          const stA = C.payrollSettings(data), parEq = (stA.equipes || []).length > 0;
          const cle = e => { if (!parEq) return String(e.position || '').trim() || 'Sans poste'; const q = C.equipeDe(stA, e); return q ? q.nom : 'Sans équipe'; };
          L.forEach(x => { const k = cle(x.employee); (G[k] = G[k] || { n: new Set(), c: 0, hs: 0, abs: 0, ret: 0 }); G[k].n.add(x.employeeId); G[k].c = C.round3(G[k].c + x.c.employerCost); });
          // Les heures sup et les jours sans solde se lisent sur les bulletins (ce qui a été payé) ; les retards, sur le pointage.
          if (parEq) L.forEach(x => { const g = G[cle(x.employee)], e = employeeById(x.employeeId); g.abs = C.round3(g.abs + (Number(x.absentDays) || 0)); g.hs = C.round3(g.hs + (x.bonuses || []).filter(b => b.hs).reduce((a, b) => a + (Number(b.heures) || 0), 0)); if (e && C.pointageEnregistre(data, e.id, y, Number(x.month))) g.ret += C.pointageDuMois(data, e, y, Number(x.month)).jours.filter(j => j.retard).length; });
          const R = Object.entries(G).sort((a, b) => b[1].c - a[1].c);
          return `<section class="pa-carte" id="p-annee-postes"><div class="pa-carte-t"><b>Où va la paie de ${h(String(y))}</b><span class="mu">${parEq ? 'par équipe : son coût de l\'année, sa part, ce que ses bulletins ont payé et ses retards' : 'par poste, son coût de l\'année et sa part'}</span></div>
            <div class="scroll-x"><table class="list compact pa-liste"><thead><tr><th>${parEq ? 'Équipe' : 'Poste'}</th><th class="r">Salariés</th><th class="r">Coût en ${h(String(y))}</th><th class="r">Part</th>${parEq ? '<th class="r">Heures sup</th><th class="r">Sans solde</th><th class="r">Retards</th>' : ''}</tr></thead><tbody>
            ${R.map(([k, v]) => `<tr><td><b>${h(k)}</b></td><td class="r">${v.n.size}</td><td class="r nw">${C.money(v.c, '')}</td><td class="r">${tot ? Math.round(v.c / tot * 100) : 0} %</td>${parEq ? `<td class="r">${v.hs ? `${pct(v.hs)} h` : '—'}</td><td class="r">${v.abs ? `${pct(v.abs)} j` : '—'}</td><td class="r">${v.ret || '—'}</td>` : ''}</tr>`).join('')}</tbody></table></div></section>`;
        })() : ''}${finDAnnee(y)}`;
      $$('#p-fa [data-fa]').forEach(b => b.onclick = () => {
        const k = b.dataset.fa;
        if (k === 'prime') variablesFenetre(y, 12, () => draw());
        else if (k === 'decl') { s.tab = 'declarations'; s.decl = 'annee'; s.voirDecl = true; marquerVue(); draw(); }
        else if (k === 'conges') { s.tab = 'conges'; marquerVue(); draw(); }
        else if (k.startsWith('sal:')) location.hash = `#/salarie/${encodeURIComponent(k.slice(4))}`;
      });
    }
    // (1.256.0) LA FIN DE L'ANNÉE (la maquette, « L'année ») : ce que décembre et janvier demandent, daté, chacun avec son geste.
    // Rien ne se calcule tout seul : une prime de fin d'année, un report de congés, une régularisation de l'impôt dépendent de la
    // convention et de la loi (À VÉRIFIER) ; la carte les rappelle à temps.
    // (1.390.480, constat 50) Elle disparaissait le 1er janvier, au moment des attestations et de la déclaration annuelle : elle reste jusqu'au dernier jour de celle-ci, sur
    // l'année qu'on ferme comme sur la nouvelle, et ne redit pas ce que décembre a déjà payé.
    function finDAnnee(affichee) {
      const auj = C.today(), courant = Number(auj.slice(0, 4)), limite = a => C.dateLimiteSociale(data, 'employeur', a);
      const y = affichee === courant && auj <= limite(courant - 1) && (data.payslips || []).some(b => Number(b.year) === courant - 1) ? courant - 1 : affichee;
      if (auj > limite(y)) return '';
      const passe = y < courant, deDecembre = C.payslipsOf(data, y, 12), decembreFait = passe && deDecembre.length > 0 && deDecembre.every(b => b.paidDate);
      const fin = `${y}-12-31`, emps = C.activeEmployees(data);
      const departs = emps.filter(e => e.endDate && e.endDate >= (passe ? `${y}-12-01` : auj) && e.endDate <= fin).sort((a, b) => a.endDate.localeCompare(b.endDate));
      const reste = C.round3(emps.reduce((a, e) => a + Math.max(0, Number(C.leaveBalance(data, e.id, y).remaining) || 0), 0));
      const L = [
        ...(decembreFait ? [] : [['prime', 'Prime de fin d\'année', 'si ta convention en prévoit une : son montant et son mois (À VÉRIFIER\u2060) ; elle se pose dans les primes et retenues du mois', 'décembre', 'La poser…']]),
        ...departs.map(e => [`sal:${e.id}`, `Le départ ${deNomP(e.name)}`, 'son dernier bulletin, son solde de tout compte et son certificat de travail', `le ${C.fmtDate(e.endDate)}`, 'Sa fiche']),
        // (1.390.464) Décembre d'abord, puis janvier, puis avril : la régularisation de décembre se lisait après la déclaration d'avril.
        ['', 'Régularisation de l\'impôt', 'si le salaire a changé dans l\'année, l\'impôt retenu chaque mois peut s\'écarter du barème annuel : à voir avec ton comptable (À VÉRIFIER\u2060)', 'décembre', ''],
        ['conges', 'Les congés qui restent', reste > 0 ? passe ? `${pct(reste)} jours n'ont pas été pris en ${y} : à reporter, ou à payer (À VÉRIFIER\u2060 : ta convention)` : `${pct(reste)} jours à prendre avant la fin de l'année, ou à reporter (À VÉRIFIER\u2060 : ta convention)` : 'aucun jour ne reste à prendre', 'décembre', 'Les congés'],
        ['', `Attestations de salaires ${y}`, `une par salarié (${pl(emps.length, 'salarié')}) : ce qu'il a gagné et ce qui a été retenu, pour sa déclaration d'impôt ; elles se préparent sur chaque fiche`, 'janvier', ''],
        ['decl', 'Déclaration annuelle d\'employeur', 'un salarié par ligne, ses salaires et ses retenues ; SkanFact la prépare depuis les bulletins', `avant le ${C.fmtDate(C.dateLimiteSociale(data, 'employeur', y))}`, 'Les déclarations']
      ];
      return `<section class="pa-carte" id="p-fa"><div class="pa-carte-t"><b>La fin de l'année ${y}</b><span class="mu">ce que décembre et janvier demandent</span></div>
        <ul class="pa-fa">${L.map(([k, t, d, q, g]) => `<li><span class="pa-fa-q">${h(q)}</span><span class="pa-n"><b>${h(t)}</b><small>${h(d)}</small></span>${g ? `<button type="button" class="btn btn-sm" data-fa="${h(k)}">${h(g)}</button>` : '<span></span>'}</li>`).join('')}</ul></section>`;
    }

    // (plateforme) 1.224.0 — pointer à la main, sans pointeuse (la maquette de la paie, demande de Skander : « il faut pouvoir
    // faire le pointage manuellement si on n'a pas de pointeuse »). Chacun est présent par défaut ; on note ce qui change.
    const avPaie = e => `<span class="pa-av" style="--c:${h(C.couleurDe(e.name || ''))}">${h(C.initialesDe(e.name || ''))}</span>`;
    const JOURS_SEM = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
    const enPosteLe = (iso) => data.employees.filter(e => e.active !== false && (!e.hireDate || e.hireDate <= iso) && (!e.endDate || e.endDate >= iso))
      .slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
    // (1.257.0) LE POINTAGE VALIDÉ (maquette E20) : une version figée du mois (ce que chaque bulletin en reprend), le mois
    // verrouillé ; « Corriger : une nouvelle version » le rouvre, et la version suivante dit ce qui a changé.
    const ymPt = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
    const versionsPt = ym => (data.pointageVersions || []).filter(v => v.ym === ym);
    const ptVerrouille = ym => versionsPt(ym).length > 0 && !(data.pointageOuverts || []).includes(ym);
    // (1.355.5) Les bulletins du mois établis : ce que le pointage garde encore ne bloque plus rien. Il se RELIT (gris, « à relire »),
    // il ne se « règle » plus — une pastille orange « à régler » sur l'étape « Pointer » cochée disait le contraire de sa coche.
    const bulletinsEtablis = (y, m) => C.payslipsOf(data, y, m).length > 0 && !C.missingPayslips(data, y, m).length;
    const motRegler = (y, m) => (bulletinsEtablis(y, m) ? 'à relire' : 'à régler');
    // (1.258.0) LA JOURNÉE VALIDÉE (demande de Skander, 02/11 : « valider un pointage du jour ») : le soir, d'un geste, la
    // journée se valide ; elle ne se change plus sans être rouverte (« Rouvrir la journée », avec la date de la réouverture).
    // On règle un oubli le jour même, tant qu'on s'en souvient. Le mois se valide toujours à part (c'est lui que les
    // bulletins reprennent) ; un réglage (« Le mois se valide quand chaque journée l'est ») le fait attendre les journées.
    const joursValides = () => (Array.isArray(data.joursValides) ? data.joursValides : []);
    const jourValide = iso => joursValides().find(x => x.iso === String(iso || '').slice(0, 10) && !x.rouvertLe);
    const heureDe = le => { const d = new Date(le); return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')} h ${String(d.getMinutes()).padStart(2, '0')}`; };
    let ptRedessin = null;
    // Une période qui touche une journée validée se refuse, et dit lesquelles (une case de ce jour la rouvre).
    const refusJoursValides = isos => {
      const v = [...new Set(isos)].filter(i => jourValide(i)).sort();
      if (!v.length) return false;
      toast(`${v.length > 1 ? 'Les journées' : 'La journée'} du ${v.slice(0, 6).map(i => C.fmtDate(i).slice(0, 5)).join(', ')}${v.length > 6 ? '…' : ''} ${v.length > 1 ? 'sont validées' : 'est validée'} : un clic sur une de ses cases ${v.length > 1 ? 'les rouvre une à une' : 'la rouvre'}, puis recommence.`, true);
      return true;
    };
    // (plateforme, 03/11/2026 — 16 § 10.1, point 9) Toutes les journées validées se gardent (16 § 8) : la liste n'est plus
    // coupée aux 400 dernières (la plus ancienne redevenait « pas encore validée » et se changeait sans être rouverte).
    const validerJour = iso => { data.joursValides = [...joursValides().filter(x => x.iso !== iso), { iso, le: new Date().toISOString() }]; };
    const rouvrirJour = iso => { data.joursValides = joursValides().map(x => x.iso === iso && !x.rouvertLe ? { ...x, rouvertLe: new Date().toISOString() } : x); };
    const instantPt = (y, m) => {
      const st = C.payrollSettings(data), premier = `${ymPt(y, m)}-01`, dernier = C.addDays(premier, C.daysInMonth(y, m) - 1);
      const out = {};
      data.employees.filter(e => (!e.hireDate || e.hireDate <= dernier) && (!e.endDate || e.endDate >= premier)).forEach(e => {
        const p = C.pointageDuMois(data, e, y, m), cp = comptePaye(e, y, m, p);
        out[e.id] = { nom: e.name, payes: cp.n, ...(cp.u === 'h' ? { unite: 'heure' } : {}), absences: p.absences, retards: p.jours.filter(j => j.retard).length, minRetard: p.retards || 0,
          hs: C.heuresSupDuMois(data, e, y, m).map(b => [b.hs, b.heures]), conges: p.jours.filter(j => j.code === 'C').length, maladie: p.jours.filter(j => j.code === 'M').length,
          jours: p.jours.filter(j => j.code !== 'P' && j.code !== 'R' && j.code !== '-').map(j => [j.jour, j.code]) };
      });
      void st;
      return out;
    };
    const peutPointerLe = (iso) => {
      if (enLecture('timesheets')) { toast(refusLecture('timesheets'), true); return false; }
      if (iso && ptVerrouille(String(iso).slice(0, 7))) { const mm = MONTHS_LONG[Number(String(iso).slice(5, 7)) - 1]; toast(`Le pointage ${/^[aeiouyéè]/i.test(mm) ? 'd\'' : 'de '}${mm} est validé, donc verrouillé : « Corriger : une nouvelle version » le rouvre.`, true); return false; }
      const jv = iso && jourValide(iso);
      if (jv) {
        const j = String(iso).slice(0, 10);
        toastUndo(`La journée du ${C.fmtDate(j).slice(0, 5)} est validée (à ${heureDe(jv.le)}) : elle ne se change plus sans être rouverte.`, () => { rouvrirJour(j); save(true); if (ptRedessin) ptRedessin(); toast(`La journée du ${C.fmtDate(j).slice(0, 5)} est rouverte : tu peux la changer, puis la valider à nouveau.`); }, 'Rouvrir la journée');
        return false;
      }
      if (closedBlock(iso, 'Ce pointage')) return false;
      // (1.271.0) En Essentiel, le client dont le cabinet tient la paie pointe aussi (le serveur le permet : FAITS_DU_CLIENT).
      if (!(data.timesheets || []).length && faitBloque('Pointer les salariés')) return false;
      return true;
    };
    // (1.259.0) LA REFONTE DU POINTAGE (docs/maquettes/pointage.html, validée par Skander le 02/11/2026). Deux vues au lieu
    // de sept endroits : « La journée » (le soir, on note ce qui change et on la valide ; d'abord au téléphone) et « Le mois »
    // (on relit ses écarts, on règle « À régler », on le valide). UNE règle de validation, qui remplace le réglage « le mois
    // se valide quand chaque journée l'est » : ceux qui pointent à la main valident chaque journée ; ceux de la pointeuse
    // arrivent par leurs badges ; le mois est prêt quand « À régler » est vide et que sa dernière journée est passée.
    const ptALaMain = (e, iso) => { const q = C.equipeDe(C.payrollSettings(data), e, iso || C.today()); return !q || q.pointe !== 'pointeuse'; };
    const isoDe = (y, m, d) => `${ymPt(y, m)}-${String(d).padStart(2, '0')}`;
    const jjmm = iso => `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}`;
    const jourDit = iso => `${JOURS_SEM[new Date(iso + 'T00:00:00Z').getUTCDay()]} ${jjmm(iso)}`;
    const capi = t => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
    const deMois = mm => (/^[aeiouyéè]/i.test(mm) ? `d'${mm}` : `de ${mm}`);
    const datesDites = (L, m) => L.length > 4 ? `du ${String(L[0]).padStart(2, '0')} au ${String(L[L.length - 1]).padStart(2, '0')}/${String(m).padStart(2, '0')}` : `le${L.length > 1 ? 's' : ''} ${L.map(d => String(d).padStart(2, '0')).join(', ').replace(/, ([^,]*)$/, ' et $1')}/${String(m).padStart(2, '0')}`;
    // Le mois de chacun de ceux qui pointent à la main, calculé une fois (un calcul qui lit tout se fait en lot). (1.390.457) Passé à la
    // main le 20, ses jours d'avant sont ceux de la pointeuse : ils ne se valident pas.
    const moisALaMain = (y, m) => {
      const premier = `${ymPt(y, m)}-01`, dernier = C.addDays(premier, C.daysInMonth(y, m) - 1);
      return data.employees.filter(e => e.active !== false && (!e.hireDate || e.hireDate <= dernier) && (!e.endDate || e.endDate >= premier) && ((e.equipesDatees || []).length > 0 || ptALaMain(e))).map(e => {
        const p = C.pointageDuMois(data, e, y, m);
        return (e.equipesDatees || []).length ? { ...p, jours: p.jours.map(j => (ptALaMain(e, j.iso) ? j : { ...j, code: '-' })) } : p;
      }).filter(p => p.jours.some(j => j.code !== '-'));
    };
    const travailleLe = (P, d) => P.some(p => { const j = p.jours[d - 1]; return j && j.code !== '-' && !j.repos; });
    // Les journées passées du mois (jusqu'à aujourd'hui) où quelqu'un qui pointe à la main travaille, pas encore validées.
    function joursNonValides(y, m) {
      const auj = C.today(), n = C.daysInMonth(y, m), P = moisALaMain(y, m), out = [];
      for (let d = 1; d <= n; d++) {
        const iso = isoDe(y, m, d);
        if (iso > auj) break;
        if (!jourValide(iso) && travailleLe(P, d)) out.push(iso);
      }
      return out;
    }
    // La fenêtre qui les montre, et les valide d'un geste (après relecture).
    function joursAValiderFenetre(y, m, apres) {
      const L = joursNonValides(y, m), mois = MONTHS_LONG[m - 1];
      if (!L.length) return;
      modal(`<h2>${pl(L.length, 'journée', 'journées')} pas encore ${L.length > 1 ? 'validées' : 'validée'}</h2>
        <p class="sous-f">Ceux qui pointent à la main valident chaque journée ; le pointage ${h(deMois(mois))} attend qu'elles le soient. ${L.length > 1 ? 'Relis-les (chacune s\'ouvre dans « La journée »), puis valide-les' : 'Relis-la, puis valide-la'}.</p>
        <ul class="jav-l" id="jav-l">${L.map(iso => `<li>${h(jourDit(iso))}</li>`).join('')}</ul>
        <p class="regle">${lfIc('aide', 14)} Une journée validée ne se change plus sans être rouverte.</p>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="jav-ok">${lfIc('coche', 15, 2.4)} Valider ${L.length > 1 ? `ces ${L.length} journées` : 'cette journée'}</button></div>`, (root, fermer) => {
        $('#jav-ok', root).onclick = () => {
          if (enLecture('timesheets')) { toast(refusLecture('timesheets'), true); return; }
          const avant = JSON.stringify(joursValides());
          L.forEach(validerJour); save(true); fermer(); apres();
          toastUndo(`${pl(L.length, 'journée validée', 'journées validées')} ${deMois(mois)}`, () => { data.joursValides = JSON.parse(avant); save(true); apres(); });
        };
      });
    }
    // Le jour ouvert dans « La journée » : celui choisi s'il est dans le mois de la bande ; sinon aujourd'hui (le mois du
    // jour), le dernier jour (un mois passé) ou le 1er (un mois à venir).
    const ptJourOuvert = () => {
      const y = Number(s.ptY), m = Number(s.ptM), ym = ymPt(y, m), auj = C.today();
      if (s.ptJourIso && String(s.ptJourIso).startsWith(ym)) return s.ptJourIso;
      return auj.startsWith(ym) ? auj : ym < auj.slice(0, 7) ? isoDe(y, m, C.daysInMonth(y, m)) : `${ym}-01`;
    };
    // Ce que dit la journée d'un salarié (son code, son retard, ses heures sup du jour, ses badges) et ce que son bulletin en
    // fera, chiffré. `k` est le choix allumé de sa ligne.
    function etatJour(e, iso) {
      const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
      const st = C.payrollSettings(data), p = C.pointageDuMois(data, e, y, m), j = p.jours[d - 1];
      if (!j || j.code === '-') return null;
      const cur = company().currency, em = C.employeAuMois(e, y, m), t = C.pointageEnregistre(data, e.id, y, m);
      // (1.390.426) Payé au temps : ce que ce jour-là fait payer, et les heures qu'on y a tapées.
      const tj = C.payeAuTemps(em) ? C.tempsPaye(data, em, y, m, { ...p, jours: [j] }) : null, heure = !!tj && tj.unite === 'heure';
      const tapees = t && t.heures && t.heures[String(d)] !== undefined ? Number(t.heures[String(d)]) || 0 : null;
      const venuRepos = !tj ? 'venu un jour de repos : ses heures se notent en heures sup'
        : `venu un jour de repos : ${tj.nombre > 0 ? `payé ${pct(tj.nombre)} ${uniteT(tj.unite, tj.nombre)}` : 'payé par ses heures sup'}`;
      const b = C.journeeBadges(data, e, iso), hsj = C.heuresSupDuJour(data, e, y, m, d);
      const an = C.anomaliesPointage(data, y, m, null).find(a => a.employeeId === e.id && a.sorte !== 'sansBadge' && a.jour === d) || null;
      const k = j.code === 'P' ? (hsj ? 'hs' : j.retard ? 'retard' : 'P') : j.code;
      const reste = () => { try { return Number(C.leaveBalance(data, e.id, y).remaining) || 0; } catch (_) { return null; } };
      const hJour = heure ? heuresPrevues(e, iso) : null, hPerdues = !heure ? null : j.code === 'A' ? hJour : j.code === 'D' ? (j.manque ? C.round3(hJour - (j.mn || 0) / 60) : hJour / 2) : 0;
      let ton = '', dit = '';
      if (an) { ton = 'alerte'; dit = an.sorte === 'entree' ? 'pas d\'entrée : à régler' : 'pas de sortie : à régler'; }
      else if (j.repos) dit = j.code === 'P' ? venuRepos : 'jour de repos';
      else if (k === 'A') { ton = 'alerte'; dit = absenceCoute(e, y, m, 1, hPerdues); }
      else if (k === 'D') { ton = 'alerte'; dit = `demi-journée : ${absenceCoute(e, y, m, 0.5, hPerdues)}`; }
      else if (k === 'C') { const r = reste(); dit = `congé payé : ${tj ? 'sa journée compte' : 'son salaire ne bouge pas'}${r != null ? ` · il lui reste ${pct(r)} j` : ''}`; }
      else if (k === 'M') dit = `malade${tj ? `, ${tj.detail.maladie ? 'payé' : 'pas payé'}` : ''} : certificat à joindre (À VÉRIFIER\u2060 : la CNAM)`;
      else if (k === 'F') dit = `férié : ${tj && !tj.detail.feries ? 'pas payé' : 'payé'}${j.ferie ? ` (${j.ferie})` : ''}`;
      else if (k === 'hs') { ton = 'attire'; const mt = C.prixDesHeures(st, em, hsj.heures, 100 + hsj.majoration); dit = `+ ${pct(hsj.heures)} h à +${pct(hsj.majoration)} %${mt ? ` · + ${C.money(mt, cur)}` : ''}`; }
      else if (k === 'retard') { const mt = st.retenirRetards || heure ? C.prixDesHeures(st, em, j.retard / 60, 100) : 0; dit = `${j.retard} min · ${heure ? (tapees != null ? 'compris dans ses heures' : `pas payées : − ${C.money(mt, cur)}`) : st.retenirRetards ? (mt ? `retenu : − ${C.money(mt, cur)}` : 'retenu (ton réglage)') : 'noté, pas retenu (ton réglage)'}`; }
      else if (tapees != null) dit = `${pct(tapees)} ${uniteT('heure', tapees)}`;
      else if (b && b.auDela) dit = `${hDit(b.auDela)} au-delà de son horaire, sur ses badges : pas compté`;
      return { j, p, b, hsj, an, k, ton, dit, y, m, d, em, tj, heure, tapees, venuRepos, hPerdues };
    }
    // (1.267.0, morceau B) La journée de la maquette (16 § 2.2) : quatre choix qui se posent d'un clic, sans fenêtre (Là,
    // Absent, Congé, Malade) ; le retard et les heures sup s'AJOUTENT à « Là » (« + Retard », « + H. sup ») ; ce que le
    // bulletin en fera se lit sous la ligne, en dinars, avec ce qui se règle sur place (la demi-journée, les minutes, les
    // heures). Au clavier : ↑ ↓ d'un salarié à l'autre, puis L, A, C, M, R, H.
    const CHOIX_J = [['P', 'Là'], ['A', 'Absent'], ['C', 'Congé'], ['M', 'Malade']];
    const TOUCHE_J = { l: 'P', a: 'A', c: 'C', m: 'M', r: 'retard', h: 'hs' };
    // Le congé ou l'arrêt saisi d'avance qui couvre ce jour (celui que lit le pointage, source « conge »).
    const congePrevu = (e, iso) => (data.leaves || []).find(l => l.employeeId === e.id && l.from <= iso && iso <= l.to && (!l.statut || l.statut === 'accepte')) || null;
    const prenomDe = e => String((e && e.name) || '').split(' ')[0];
    // (1.271.0 ; Skander, 04/11/2026 : « décide pour moi et donne la liberté à l'utilisateur, faut pas le bloquer ») Pourquoi
    // une absence : une note du jour, facultative, jamais exigée ; elle ne change aucun montant. Vide, elle s'efface. Rangée
    // dans le pointage du mois (`motifs`), qu'une absence a toujours ; le moteur l'efface avec l'absence (poserPointage).
    const motifAbsence = (eId, y, m, d) => { const t = C.pointageEnregistre(data, eId, y, m); return (t && t.motifs && t.motifs[String(d)]) || ''; };
    const poserMotifAbsence = (e, y, m, d, texte) => {
      const t = C.pointageEnregistre(data, e.id, y, m), v = String(texte == null ? '' : texte).replace(/\s+/g, ' ').trim().slice(0, 120);
      if (!t) return !v;
      t.motifs = t.motifs || {};
      if (v) t.motifs[String(d)] = v; else delete t.motifs[String(d)];
      if (!Object.keys(t.motifs).length) delete t.motifs;
      return true;
    };
    function detailJourHtml(e, iso, x, fige, ouvre) {
      const st = C.payrollSettings(data), cur = company().currency, id = h(e.id), L = [], dis = fige ? ' disabled' : '';
      const { em, tj, heure } = x, c = x.j.code;
      const du = l => l.from === l.to ? `le ${jjmm(l.from)}` : `du ${jjmm(l.from)} au ${jjmm(l.to)}`;
      if (x.an && x.an.sorte === 'entree') L.push(`<span class="ptj-ef alerte">sorti à ${h(x.an.sortie)} le lendemain, pas d'entrée : à régler</span>${fige || !x.an.proposee ? ''
        : `<button type="button" class="btn btn-sm" data-an-entree="${id}" data-j="${x.d}" data-h="${h(x.an.proposee)}">${lfIc('coche', 13, 2.4)} Mettre l'entrée à ${h(x.an.proposee)}</button>`}`);
      else if (x.an) L.push(`<span class="ptj-ef alerte">pas de sortie : à régler</span>${fige ? '' : x.an.proposee
        ? `<button type="button" class="btn btn-sm" data-an-sortie="${id}" data-j="${x.d}" data-h="${h(x.an.proposee)}">${lfIc('coche', 13, 2.4)} Mettre la sortie à ${h(x.an.proposee)}</button>`
        : `<button type="button" class="btn btn-sm" data-ptj-sortie="${id}">Mettre sa sortie…</button>`}`);
      if (x.j.repos) L.push(`<span class="mu">${c === 'P' ? h(x.venuRepos) : 'jour de repos'}</span>`);
      else if (c === 'A' || c === 'D') {
        L.push(`<span class="ptj-mini" role="group" aria-label="${h(prenomDe(e))} : combien de temps">${[['A', 'Toute la journée'], ['D', 'Une demi-journée']].map(([k, t]) => `<button type="button" data-ptj-demi="${id}:${k}" aria-pressed="${c === k}"${dis}>${t}</button>`).join('')}</span>`);
        L.push(`<span class="ptj-ef alerte">${absenceCoute(e, x.y, x.m, c === 'D' ? 0.5 : 1, x.hPerdues)}</span><span class="mu">(${tj ? (heure ? `${pct(C.round3(x.hPerdues))} h à ${C.money(em.taux, cur)}` : `${c === 'D' ? 'la moitié d\'' : ''}une journée à ${C.money(em.taux, cur)}`)
          : `${c === 'D' ? 'la moitié d\'un jour' : 'un jour'} : son brut ÷ ${pct(Number(x.p.total) || 26)}`}${x.j.source === 'conge' ? ' · une absence sans solde saisie d\'avance' : ''})</span>`);
        // (1.271.0 ; Skander, 04/11/2026 : « donne la liberté à l'utilisateur ») Pourquoi : une note facultative, jamais exigée.
        if (x.j.source !== 'conge') L.push(`<label class="ptj-in ptj-pourquoi">Pourquoi ? <input type="text" class="ptj-txt" data-ptj-motif="${id}" maxlength="120" value="${h(motifAbsence(e.id, x.y, x.m, x.d))}" placeholder="si tu veux le noter" aria-label="Pourquoi ${h(prenomDe(e))} est absent (facultatif)"${dis}></label>`);
      } else if (c === 'C') {
        const l = x.j.source === 'conge' ? congePrevu(e, iso) : null;
        if (l) L.push(`<span>Prévu : congé ${du(l)}${l.note ? ` (${h(l.note)})` : ''}</span><span class="mu">tu n'as rien à faire</span>`);
        else {
          const r = (() => { try { return Number(C.leaveBalance(data, e.id, x.y).remaining) || 0; } catch (_) { return null; } })();
          L.push(`<span>Congé payé, pris sur ses jours${r != null ? ` : il lui en reste <b>${pct(r)}</b>` : ''}</span><span class="mu">${tj ? 'sa journée compte' : 'son salaire ne bouge pas'} · plusieurs jours ?</span><button type="button" class="btn btn-sm btn-ghost" data-ptj-periode="${id}"${dis}>Une absence prévue…</button>`);
        }
      } else if (c === 'M') {
        const l = x.j.source === 'conge' ? congePrevu(e, iso) : null;
        const paye = !tj ? 'payé ou non selon ta convention (À VÉRIFIER\u2060)' : tj.detail.maladie ? 'sa journée compte' : 'pas payé : le réglage est dans « Les horaires » (À VÉRIFIER\u2060)';
        if (l) L.push(`<span>Arrêt maladie ${du(l)}</span><span class="mu">${tj ? `${tj.detail.maladie ? 'sa journée compte' : 'pas payé'} · ` : ''}${l.certificatLe ? 'certificat reçu' : 'certificat pas encore joint : il ne retient pas les bulletins'}</span>`);
        else L.push(`<span>Malade</span><button type="button" class="btn btn-sm" data-ptj-arret="${id}"${dis}>${lfIc('depot', 14)} Noter l'arrêt et son certificat…</button><span class="mu">ou plus tard : il ne retient pas les bulletins · ${paye}</span>`);
      } else if (c === 'F') L.push(`<span>Férié : ${tj && !tj.detail.feries ? 'pas payé' : 'payé'}${x.j.ferie ? ` (${h(x.j.ferie)})` : ''}</span><span class="mu">la liste des fériés : À VÉRIFIER\u2060</span>`);
      // (1.390.426) À l'heure : ses heures du jour se tapent sur sa ligne ; vide, la case montre celles de son horaire ou de ses badges.
      if (heure && (c === 'P' || c === 'D') && !(x.j.repos && x.hsj)) L.push(`<label class="ptj-in">Heures travaillées <input type="text" inputmode="decimal" data-montant autocomplete="off" class="num ptj-num" data-ptj-h="${id}" value="${x.tapees != null ? h(frChiffre(x.tapees)) : ''}" placeholder="${h(frChiffre(tj.heures))}" aria-label="Heures travaillées ${deNomP(h(e.name))}"${dis}></label><span class="ptj-ef">${C.money(C.brutAuTemps(em.taux, tj.heures), cur)}</span><span class="mu">${x.tapees != null ? 'tapées par toi' : x.b ? 'lues sur ses badges' : 'selon ses horaires'}${x.hsj ? ' ; ses heures sup se comptent à part' : ''}</span>`);
      if (c === 'P' && !x.j.repos && (x.j.retard || ouvre === 'retard')) {
        if (x.j.retardBadge) L.push(`<span>En retard de ${x.j.retard} minutes, lu sur ses badges${x.b ? ` (arrivé à ${h(x.b.arrivee)})` : ''}</span><span class="mu">${heure ? (x.tapees != null ? 'compris dans ses heures' : 'ces minutes ne sont pas payées') : st.retenirRetards ? 'retenu (ton réglage)' : 'noté, rien ne se retient'}</span>`);
        else {
          const mt = (st.retenirRetards || heure) && x.j.retard ? C.prixDesHeures(st, em, x.j.retard / 60, 100) : 0;
          L.push(`<label class="ptj-in">En retard de <input type="number" class="num ptj-num" data-ptj-min="${id}" min="0" max="600" step="5" value="${x.j.retard || ''}" placeholder="15" aria-label="Minutes de retard ${deNomP(h(e.name))}"${dis}> minutes</label><span class="ptj-ef">${heure ? (x.tapees != null ? 'compris dans ses heures' : mt ? `pas payées : − ${C.money(mt, cur)}` : 'ces minutes ne sont pas payées') : st.retenirRetards ? (mt ? `retenu : − ${C.money(mt, cur)}` : 'retenu sur son salaire (ton réglage)') : 'noté, rien ne se retient'}</span>${st.retenirRetards || heure ? '' : '<span class="mu">(la retenue des retards est éteinte dans tes réglages)</span>'}`);
        }
      }
      if (c === 'P' && !x.j.repos && (x.hsj || ouvre === 'hs')) {
        const majs = C.majorationsHs(st), maj = x.hsj ? x.hsj.majoration : majs[0], hh = x.hsj ? x.hsj.heures : 0;
        const mt = hh && maj != null ? C.prixDesHeures(st, em, hh, 100 + maj) : 0;
        L.push(`<label class="ptj-in"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num ptj-num" data-ptj-hs="${id}" value="${hh ? h(frChiffre(hh)) : ''}" placeholder="2" aria-label="Heures sup ${deNomP(h(e.name))}"${dis}> heures sup</label><span class="ptj-ef attire">${mt ? `+ ${C.money(mt, cur)} sur son brut` : tj || C.heuresDuMoisDe(st, e) > 0 ? 'combien d\'heures ? elles s\'ajoutent à son brut' : 'le prix d\'une heure attend « Les horaires »'}</span>${maj != null ? `<span class="mu">à +${pct(maj)} % (À VÉRIFIER\u2060 selon ton secteur)</span>` : ''}`);
      }
      if (c === 'P' && !x.j.repos && x.b && x.b.auDela && !x.hsj) L.push(`<span class="mu">${h(hDit(x.b.auDela))} au-delà de son horaire, sur ses badges : pas compté</span>`);
      return L.join('');
    }
    // (1.390.456) Les heures d'une journée badgée, moment par moment : « 11:00 → 15:00 · 18:30 → 22:30 ». `manque` : la sortie qu'on attend.
    const badgesDits = (b, manque = '?') => [...b.plages.map(([x, f]) => `${hDe(x)} → ${hDe(f)}`), ...(b.attend ? [`${h(b.attend)} → ${manque}`] : [])].map(x => `<span class="ptj-mo">${x}</span>`).join(' ');
    const hDe = mn => `${String(Math.floor(((mn + 1440) % 1440) / 60)).padStart(2, '0')}:${String((mn + 1440) % 60).padStart(2, '0')}`;
    // (1.390.457) Ce qui est prévu pour lui CE jour-là : l'horaire de son équipe, ou ceux posés dans « La semaine » (« Midi · 11:00 – 15:00,
    // Soir · 18:30 – 23:00 »). Un jour où rien n'est prévu dit son équipe et ses heures de d'habitude, comme avant.
    const plagesDites = L => L.map(([a, b]) => `${hDe(a)} – ${hDe(b)}`).join(' et ');
    function prevuDit(e, iso, sep = ' · ') {
      const st = C.payrollSettings(data), q = C.equipeDe(st, e, iso), v = C.prevuDuJour(data, e, iso, st), B = v.blocs.filter(b => b.plages.length);
      if (B.length) return B.map(b => `${b.nom}${sep}${plagesDites(b.plages)}`).join(', ');
      if (!q) return v.source === 'entreprise' ? '' : 'rien de prévu ce jour';
      return `${q.nom}${v.source === 'equipe' && q.debut && q.fin ? `${sep}${q.debut} – ${q.fin}` : v.source === 'equipe' ? '' : `${sep}rien de prévu ce jour`}`;
    }
    // Les heures d'une journée de ce salarié : celles de ses horaires de ce jour-là, sinon une journée moyenne.
    const heuresPrevues = (e, iso) => C.heuresPrevuesLe(data, e, iso);
    // (1.390.464) Sous le nom, seulement ce qui diffère du titre de son équipe : « La boutique · 09:00 – 18:00 » et « à la main » se lisaient
    // une fois au titre, puis une fois par salarié.
    function sousLeNomDuJour(e, iso) {
      const q = C.equipeDe(C.payrollSettings(data), e, iso), dit = prevuDit(e, iso);
      if (q && dit === `${q.nom} · ${q.debut} – ${q.fin}`) return e.position || '';
      return dit || e.position || (q ? '' : 'les horaires de l\'entreprise');
    }
    function ligneJourHtml(e, iso, fige) {
      const x = etatJour(e, iso); if (!x) return '';
      const id = h(e.id);
      const src = x.b ? `<span class="ptj-badw"><span class="mono ptj-bad">${lfIc('importer', 12)} ${badgesDits(x.b, '<b class="warn-text">?</b>')}</span>${x.b.sortieMain ? '<small class="mu">sortie mise par toi</small>' : ''}</span>`
        : ptALaMain(e, iso) ? '' : `<span class="mu ptj-bad">${iso >= C.today() ? 'badges pas encore lus' : 'aucun badge ce jour'}</span>`;
      const fam = x.j.code === 'D' ? 'A' : x.j.code;
      const ouvre = s.ptjOuvre && s.ptjOuvre.id === e.id && s.ptjOuvre.iso === iso ? s.ptjOuvre.quoi : '';
      const fin = x.j.repos
        ? `<button type="button" class="btn btn-sm" data-ptj-repos="${id}"${fige ? ' disabled' : ''}>${x.j.code === 'P' ? 'Il était au repos…' : 'Il est venu travailler…'}</button>`
        : `<span class="ptj-fin"><span class="ptj-seg" role="group" aria-label="${h(e.name)}, ${h(jourDit(iso))}">${CHOIX_J.map(([c, l]) => `<button type="button" data-ptj="${id}:${c}" aria-pressed="${fam === c}"${fige ? ' disabled' : ''}>${l}</button>`).join('')}</span>${
          [['retard', x.j.retard ? `Retard ${x.j.retard} min` : '+ Retard', !!x.j.retard, 'Arrivé en retard : combien de minutes'], ['hs', x.hsj ? `${pct(x.hsj.heures)} h sup` : '+ H. sup', !!x.hsj, 'Resté plus tard : combien d\'heures en plus']]
            .map(([k, l, on, t]) => `<button type="button" class="ptj-aj${on || ouvre === k ? ' on' : ''}" data-ptj-plus="${id}:${k}" title="${h(t)}"${fige || x.j.code !== 'P' ? ' disabled' : ''}>${l}</button>`).join('')}</span>`;
      const pastille = { P: 'Là', A: 'Absent', C: 'Congé', M: 'Malade', D: '½ journée', F: 'Férié', R: 'Repos', retard: 'Retard', hs: '+ h sup' }[x.an ? '' : x.k] || (x.an ? 'À régler' : '');
      return `<li class="ptj-l${x.an ? ' a-regler' : ''}" data-ptj-e="${id}"${fige ? '' : ' tabindex="0"'}>${avPaie(e)}<span class="ptj-n"><b>${h(e.name)}</b>${(d => (d ? `<small>${h(d)}</small>` : ''))(sousLeNomDuJour(e, iso))}</span>${src}${fin}
        <div class="ptj-e">${detailJourHtml(e, iso, x, fige, ouvre)}</div>
        <button type="button" class="ptj-tel" data-ptj-tel="${id}"${fige || x.j.repos ? ' hidden' : ''} aria-label="${h(e.name)} : changer ce jour">${pastille ? `<span class="ptj-pas ${x.ton}">${h(pastille)}</span>` : ''}<span class="ptj-fl" aria-hidden="true">›</span></button></li>`;
    }
    function drawPtJour() {
      const iso = ptJourOuvert(), y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10)), auj = C.today();
      s.ptJourIso = iso;
      const st = C.payrollSettings(data), mois = MONTHS_LONG[m - 1], verrou = ptVerrouille(ymPt(y, m)), n = C.daysInMonth(y, m);
      const L = enPosteLe(iso), jv = jourValide(iso), fige = !!jv || verrou;
      // (1.267.0) La journée vit dans la colonne de gauche d'« Aujourd'hui » ; son bouton n'est vert que si rien d'autre ne l'est.
      const cible = $('#pj-jour') || $('#p-body'), vert = principalDuJour() ? 'btn' : 'btn btn-primary';
      if (!enPosteLe(isoDe(y, m, n)).length && !L.length) { cible.innerHTML = `<div class="empty">Aucun salarié en poste le ${h(C.fmtDate(iso))}.</div>`; return; }
      const P = moisALaMain(y, m);
      const Q = st.equipes || [], eqLe = new Map(L.map(e => [e.id, C.equipeDe(st, e, iso)]));
      const groupes = [...Q.map(q => { const siens = L.filter(e => (eqLe.get(e.id) || {}).id === q.id); return { q: siens.length ? eqLe.get(siens[0].id) : q, L: siens }; }), { q: null, L: L.filter(e => !eqLe.get(e.id)) }].filter(g => g.L.length);
      const im = dernierImport();
      const eqT = g => g.q ? `<b>${h(g.q.nom || 'Équipe')}</b><span class="mu">${g.q.auPlanning ? 'ses jours se posent dans « La semaine » · ' : g.q.debut && g.q.fin ? `${h(g.q.debut)} – ${h(g.q.fin)} · ` : ''}${g.q.pointe === 'pointeuse' ? `la pointeuse${im ? ` : badges lus le ${h(jjmm(C.jourDeLInstant(im.le)))} à ${h(heureDe(im.le))}` : ' : aucun badge importé'}` : 'à la main'}</span>`
        : `<b>${Q.length ? 'Sans équipe' : 'Toute l\'entreprise'}</b><span class="mu">${C.prevuDuJour(data, g.L[0], iso, st).source === 'aPoser' ? 'leurs jours se posent dans « La semaine »' : 'les horaires de l\'entreprise'} · à la main</span>`;
      const deb = Math.max(1, Math.min(d - 5, n - 6));
      const nav = Array.from({ length: Math.min(7, n) }, (_, k) => deb + k).map(dd => {
        const i2 = isoDe(y, m, dd), wd = new Date(i2 + 'T00:00:00Z').getUTCDay(), v = jourValide(i2);
        const repos = !enPosteLe(i2).some(e => { const j = C.pointageDuMois(data, e, y, m).jours[dd - 1]; return j && j.code !== '-' && !j.repos; });
        const t = v ? 'ok' : i2 > auj ? 'fu' : i2 === auj ? 'auj' : repos ? 'repos' : travailleLe(P, dd) ? 'nv' : '';
        const dit = v ? lfIc('coche', 11, 3) : t === 'auj' ? 'aujourd\'hui' : t === 'repos' ? 'repos' : t === 'nv' ? 'à valider' : '';
        return `<button type="button" class="ptj-d ${t}" data-ptj-d="${i2}" aria-pressed="${dd === d}" aria-label="${h(jourDit(i2))}${v ? ', validée' : t === 'nv' ? ', pas encore validée' : ''}"><small>${['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][wd]}</small><b>${dd}</b><i>${dit}</i></button>`;
      }).join('');
      const passes = Array.from({ length: n }, (_, k) => k + 1).filter(dd => isoDe(y, m, dd) <= auj && travailleLe(P, dd));
      const nValides = passes.filter(dd => jourValide(isoDe(y, m, dd))).length;
      const navDit = !P.length ? 'tout le monde pointe à la pointeuse : les journées arrivent par les badges, rien à valider'
        : passes.length ? `${nValides ? pl(nValides, 'journée validée', 'journées validées') : 'aucune journée validée'} sur ${passes.length}, depuis le 1er${passes.includes(Number(auj.slice(8, 10))) && auj.startsWith(ymPt(y, m)) && !jourValide(auj) ? ' · celle d\'aujourd\'hui attend' : ''}` : 'aucune journée passée à valider ce mois-ci';
      const etats = L.map(e => etatJour(e, iso)).filter(Boolean);
      const change = etats.filter(x => x.dit && !(x.j.repos && x.j.code === 'R')).length;
      const attendus = etats.filter(x => !x.j.repos).length;
      const manque = L.filter(e => { const x = etatJour(e, iso); return x && x.an; }), queSortie = manque.every(e => etatJour(e, iso).an.sorte === 'sortie');
      const aValider = travailleLe(P, d);
      const vuQ = (() => { try { return localStorage.getItem('skanfact.pt-q-vu') === '1'; } catch { return false; } })();
      // (1.267.0, morceau B) Le pied résume la journée comme la maquette : « 4 là · Karim : absent · Nadia : retard 15 min ».
      const libJ = x => ({ A: 'absent', D: 'demi-journée', C: 'congé', M: 'malade', F: 'férié', retard: `retard ${x.j.retard} min`, hs: `${pct(x.hsj ? x.hsj.heures : 0)} h sup` })[x.k] || '';
      const notes = L.map(e => [e, etatJour(e, iso)]).filter(([, x]) => x && !x.j.repos && libJ(x));
      const nLa = attendus - notes.filter(([, x]) => ['A', 'C', 'M', 'F'].includes(x.k)).length;
      const resume = `${nLa} là${notes.length ? ` · ${notes.slice(0, 3).map(([e, x]) => `${prenomDe(e)} : ${libJ(x)}`).join(' · ')}${notes.length > 3 ? ` · et ${pl(notes.length - 3, 'autre')}` : ''}` : ' · rien de noté'}`;
      const pied = verrou ? `<span class="mu">Le pointage ${h(deMois(mois))} est validé, donc verrouillé : il se corrige depuis « Le mois ».</span>`
        : jv ? '' : iso > auj ? `<span class="mu">${lfIc('aide', 13)} Ce jour est à venir : un congé ou une absence se notent d'avance ; la journée se valide le soir venu.</span>`
          : !attendus ? `<span class="mu">${lfIc('aide', 13)} Jour de repos pour toute l'équipe : rien à valider.</span>`
            : !aValider ? `<span class="mu">${lfIc('aide', 13)} Ceux qui pointent à la pointeuse n'ont pas de journée à valider : leurs anomalies se règlent dans « Le mois ».</span>`
              : `<span class="ptj-resume" title="Valider fige la journée : elle part telle quelle dans le mois.">${h(resume)}</span>
                <button type="button" class="${vert}" id="ptj-valider"${manque.length ? ` aria-disabled="true" title="${queSortie ? 'La sortie' : 'Un badge'} ${h(deNomP(manque.map(e => String(e.name || '').split(' ')[0]).join(', ')))} manque : règle-la d'abord"` : ''}>${lfIc('coche', 15, 2.4)} ${manque.length ? `Régler ${queSortie ? 'la sortie' : 'le badge'} ${h(deNomP(manque.map(e => String(e.name || '').split(' ')[0]).join(', ')))}, puis valider` : `Valider la journée${iso === auj ? '' : ` du ${jjmm(iso)}`}`}</button>`;
      cible.innerHTML = `${ptValideHtml(y, m)}
        ${st.pointageRegle || vuQ ? '' : `<div class="bandeau info pa-bandeau" id="ptj-q">${lfIc('reglages', 18)}<span class="txt"><b>Le pointage se règle en 4 questions</b><span>Comment ton équipe pointe, tes jours de travail, les retards, la nuit : une seule fois ; tout se change ensuite dans « Les horaires ».</span></span><span class="pa-bandeau-g"><button type="button" class="btn btn-sm" id="ptj-q-go">Répondre aux 4 questions</button><button type="button" class="btn btn-sm btn-ghost" id="ptj-q-non">Plus tard</button></span></div>`}
        ${jv && !verrou ? `<div class="bandeau info pa-bandeau" id="ptj-valide">${lfIc('cadenas', 18)}<span class="txt"><b>Journée ${iso === auj ? 'd\'aujourd\'hui' : `du ${h(jourDit(iso))}`} validée à ${h(heureDe(jv.le))}</b><span>Elle ne bouge plus : un choix de ce jour refuse et propose « Rouvrir la journée ». Elle part dans le mois telle quelle.</span></span><button type="button" class="btn btn-sm" id="ptj-rouvrir">${lfIc('cadenas', 14)} Rouvrir la journée</button></div>` : ''}
        <div class="ptj-barre"><div class="ptj-nav" role="group" aria-label="Le jour"><button type="button" class="pt-nav-b" id="ptj-prec" aria-label="Le jour d'avant">${ICONE_CHEVRON}</button>${nav}<button type="button" class="pt-nav-b pt-nav-s" id="ptj-suiv" aria-label="Le jour d'après" ${C.addDays(iso, 1) <= C.addDays(auj, 62) ? '' : 'disabled'}>${ICONE_CHEVRON}</button></div>
          <span class="mu ptj-nav-t">${h(navDit)}</span>
          <span class="ptj-gestes">${iso !== auj ? '<button type="button" class="btn btn-sm" id="ptj-auj">Revenir à aujourd\'hui</button>' : ''}<button type="button" class="btn btn-sm" id="pt-periode" ${verrou ? 'disabled' : ''}>${lfIc('echeance', 14)} Une absence sur plusieurs jours</button>${aLaPointeuse().length && !verrou ? `<button type="button" class="btn btn-sm" id="pt-import">${lfIc('importer', 14)} ${im ? 'Importer à nouveau…' : 'Importer la pointeuse…'}</button>` : ''}</span></div>
        <section class="pa-carte ptj-c" id="ptj"><div class="pa-carte-t"><b>${iso === auj ? 'Qui est là aujourd\'hui ?' : iso > auj ? `Qui sera là ${h(jourDit(iso))} ?` : `Qui était là ${h(jourDit(iso))} ?`}</b><span class="mu">${attendus ? `${pl(attendus, 'salarié')} attendu${attendus > 1 ? 's' : ''}` : 'personne n\'est attendu'} · ${change ? `${pl(change, 'chose')} qui change${change > 1 ? 'nt' : ''} ce que dit le bulletin` : 'rien ne change le bulletin'}${fige ? ' · figée' : ''}</span></div>
          ${fige ? '' : '<p class="ptj-sous"><span>Tout le monde est là par défaut : note seulement ce qui change, c\'est enregistré aussitôt.</span><span class="ptj-kbd">au clavier : <kbd>↑</kbd> <kbd>↓</kbd> puis <kbd>L</kbd> là <kbd>A</kbd> absent <kbd>C</kbd> congé <kbd>M</kbd> malade <kbd>R</kbd> retard <kbd>H</kbd> h. sup</span></p>'}
          ${L.length >= 12 ? `<div class="ptj-cherche"><input type="search" id="ptj-q-s" placeholder="Chercher un salarié : nom, poste…" aria-label="Chercher un salarié" value="${h(s.ptjCherche || '')}" autocomplete="off"><span class="mu">${pl(L.length, 'salarié')}${Q.length ? ` · ${pl(Q.length, 'équipe')}` : ''}</span></div>` : ''}
          ${groupes.map(g => `<div class="ptj-eq"><div class="ptj-eq-t">${eqT(g)}</div><ul class="ptj-ll">${g.L.map(e => ligneJourHtml(e, iso, fige)).join('')}</ul></div>`).join('')}
          ${L.length >= 12 ? '<div class="pa-auj-vide" id="ptj-rien" hidden><span>Personne ne s\'appelle « <b></b> ».</span><button type="button" class="btn btn-sm btn-ghost" id="ptj-tout">Tout montrer</button></div>' : ''}
          ${pied ? `<div class="ptj-pied" id="ptj-pied">${pied}</div>` : ''}</section>`;
      const redessin = () => drawPtJour();
      ptRedessin = redessin;
      majNbSous();
      lierValide(y, m, redessin);
      lierPointeuse(y, m, redessin);
      // (1.267.0) ‹ › passent d'un mois à l'autre (la journée n'a plus la bande des mois) : un autre mois redessine la page.
      const aller = i2 => { s.ptJourIso = i2; s.ptjOuvre = null; if (i2.slice(0, 7) !== iso.slice(0, 7)) draw(); else drawPtJour(); const b = $(`#p-body [data-ptj-d="${i2}"]`); if (b) b.focus(); };
      $$('#p-body [data-ptj-d]').forEach(b => b.onclick = () => aller(b.dataset.ptjD));
      $('#ptj-prec').onclick = () => aller(C.addDays(iso, -1));
      $('#ptj-suiv').onclick = () => { if (C.addDays(iso, 1) <= C.addDays(auj, 62)) aller(C.addDays(iso, 1)); };
      if ($('#ptj-auj')) $('#ptj-auj').onclick = () => aller(auj);
      $('#pt-periode').onclick = () => ptPeriodeFenetre(null, redessin, iso);
      if ($('#ptj-q-go')) $('#ptj-q-go').onclick = () => premiereFenetre(redessin);
      if ($('#ptj-q-non')) $('#ptj-q-non').onclick = () => { try { localStorage.setItem('skanfact.pt-q-vu', '1'); } catch { /* poste sans stockage */ } $('#ptj-q').remove(); };
      $$('#ptj [data-ptj]').forEach(b => b.onclick = () => { const [id, c] = b.dataset.ptj.split(':'), e = employeeById(id); if (e) choisirJour(e, iso, c, redessin); });
      // (1.267.0, morceau B) Les ajouts, la demi-journée, les cases de la ligne, le clavier, la recherche.
      const poserEtDire = (e, faire, dit) => {
        const avant = JSON.stringify(data.timesheets || []);
        if (faire() === false) return;
        s.ptjOuvre = null; s.ptjFocus = e.id; save(); redessin();
        toastUndo(`${e.name}, ${jourDit(iso)} : ${dit}`, () => { data.timesheets = JSON.parse(avant); save(); redessin(); });
      };
      $$('#ptj [data-ptj-plus]').forEach(b => b.onclick = () => {
        const [id, k] = b.dataset.ptjPlus.split(':'), e = employeeById(id); if (!e) return;
        if (s.ptjOuvre && s.ptjOuvre.id === id && s.ptjOuvre.quoi === k) { const i = $(`#ptj [data-ptj-${k === 'retard' ? 'min' : 'hs'}="${CSS.escape(id)}"]`); if (i) i.focus(); return; }
        ouvrirAjout(e, iso, k, redessin);
      });
      $$('#ptj [data-ptj-demi]').forEach(b => b.onclick = () => {
        const [id, k] = b.dataset.ptjDemi.split(':'), e = employeeById(id);
        if (!e || b.getAttribute('aria-pressed') === 'true' || !peutPointerLe(iso)) return;
        poserEtDire(e, () => C.poserPointage(data, e, y, m, d, k), k === 'D' ? 'absent une demi-journée' : 'absent toute la journée');
      });
      const toucheCase = (i, id) => ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); i.blur(); }
        else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); s.ptjOuvre = null; s.ptjFocus = id; redessin(); }
      };
      const nombre = v => lireMontant(v);
      $$('#ptj [data-ptj-min]').forEach(i => {
        i.onkeydown = toucheCase(i, i.dataset.ptjMin);
        i.onchange = () => {
          const e = employeeById(i.dataset.ptjMin); if (!e || !peutPointerLe(iso)) return;
          const min = Math.max(0, Math.min(600, Math.round(nombre(i.value))));
          poserEtDire(e, () => C.poserRetard(data, e, y, m, d, min), min ? `${min} min de retard` : 'retard retiré');
        };
      });
      $$('#ptj [data-ptj-motif]').forEach(i => {
        i.onkeydown = toucheCase(i, i.dataset.ptjMotif);
        i.onchange = () => {
          const e = employeeById(i.dataset.ptjMotif); if (!e || !peutPointerLe(iso)) return;
          const v = String(i.value).replace(/\s+/g, ' ').trim().slice(0, 120);
          poserEtDire(e, () => poserMotifAbsence(e, y, m, d, v), v ? `noté : « ${v} »` : 'la note est retirée');
        };
      });
      $$('#ptj [data-ptj-h]').forEach(i => {
        i.onkeydown = toucheCase(i, i.dataset.ptjH);
        i.onchange = () => {
          const e = employeeById(i.dataset.ptjH), v = i.value.trim(); if (!e || !peutPointerLe(iso)) return;
          if (v !== '' && !(nombreFr(v) >= 0 && nombreFr(v) <= 24)) return refus(i, 'Les heures d\'une journée se tapent en chiffres, de 0 à 24 : 8, ou 7,5.');
          poserEtDire(e, () => C.poserHeures(data, e, y, m, d, v === '' ? '' : nombre(v)), v === '' ? 'ses heures reprennent son horaire' : `${pct(nombre(v))} ${uniteT('heure', nombre(v))}`);
        };
      });
      $$('#ptj [data-ptj-hs]').forEach(i => {
        i.onkeydown = toucheCase(i, i.dataset.ptjHs);
        i.onchange = () => {
          const e = employeeById(i.dataset.ptjHs); if (!e || !peutPointerLe(iso)) return;
          const x = etatJour(e, iso), majs = C.majorationsHs(C.payrollSettings(data)), maj = x && x.hsj ? x.hsj.majoration : majs[0];
          if (maj == null) return;
          const hh = C.round3(Math.max(0, Math.min(16, nombre(i.value))));
          poserEtDire(e, () => !!C.poserHeuresSupDuJour(data, e, y, m, d, maj, hh), hh ? `${pct(hh)} h sup à +${pct(maj)} %` : 'heures sup du jour retirées');
        };
      });
      $$('#ptj [data-ptj-periode]').forEach(b => b.onclick = () => ptPeriodeFenetre(b.dataset.ptjPeriode, redessin, iso));
      $$('#ptj [data-ptj-arret]').forEach(b => b.onclick = () => {
        const e = employeeById(b.dataset.ptjArret); if (!e) return;
        leaveForm(null, e.id, redessin, iso);
        const k = $('#lf [name=kind]'); if (k) { k.value = 'maladie'; k.dispatchEvent(new Event('change', { bubbles: true })); }
      });
      // Au clavier (la maquette) : ↑ ↓ d'un salarié à l'autre, puis une lettre pose son choix ; R et H ouvrent leur case.
      if ($('#ptj') && !fige) $('#ptj').addEventListener('keydown', ev => {
        const li = ev.target; if (!li.classList || !li.classList.contains('ptj-l')) return;
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          ev.preventDefault();
          const R = $$('#ptj .ptj-l[tabindex]').filter(r => !r.closest('[hidden]'));
          const n = R[R.indexOf(li) + (ev.key === 'ArrowDown' ? 1 : -1)]; if (n) n.focus();
          return;
        }
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const c = TOUCHE_J[String(ev.key).toLowerCase()], e = c && employeeById(li.dataset.ptjE);
        if (!e) return;
        ev.preventDefault(); s.ptjFocus = e.id; choisirJour(e, iso, c, redessin);
      });
      // À partir de 12 salariés, une recherche (nom, poste) ; une équipe sans personne de trouvé se cache.
      const filtrer = () => {
        const q = String(s.ptjCherche || '').trim().toLowerCase();
        let vus = 0;
        $$('#ptj .ptj-eq').forEach(g => {
          let n = 0;
          $$('.ptj-l', g).forEach(li => { const e = employeeById(li.dataset.ptjE), ok = !q || `${e ? e.name : ''} ${e ? e.position || '' : ''}`.toLowerCase().includes(q); li.hidden = !ok; if (ok) n++; });
          g.hidden = !n; vus += n;
        });
        const r = $('#ptj-rien'); if (r) { r.hidden = !!vus; $('b', r).textContent = String(s.ptjCherche || '').trim(); }
      };
      if ($('#ptj-q-s')) { $('#ptj-q-s').oninput = ev => { s.ptjCherche = ev.target.value; filtrer(); }; filtrer(); }
      if ($('#ptj-tout')) $('#ptj-tout').onclick = () => { s.ptjCherche = ''; $('#ptj-q-s').value = ''; filtrer(); $('#ptj-q-s').focus(); };
      if (s.ptjOuvre && s.ptjOuvre.iso === iso) {
        const i = $(`#ptj [data-ptj-${s.ptjOuvre.quoi === 'retard' ? 'min' : 'hs'}="${CSS.escape(s.ptjOuvre.id)}"]`);
        if (i) { i.focus(); i.select(); }
      } else if (s.ptjFocus) { const r = $(`#ptj [data-ptj-e="${CSS.escape(s.ptjFocus)}"]`); if (r) r.focus({ preventScroll: true }); }
      s.ptjFocus = null;
      $$('#ptj [data-ptj-tel]').forEach(b => b.onclick = () => { const e = employeeById(b.dataset.ptjTel); if (e) jourChoixFenetre(e, iso, redessin); });
      // Au téléphone, toute la carte du salarié s'ouvre au doigt (ses choix en grand).
      $$('#ptj .ptj-l').forEach(li => li.addEventListener('click', ev => { if (fige || ev.target.closest('button, input, label') || !window.matchMedia('(max-width: 760px)').matches) return; const e = employeeById(li.dataset.ptjE), x = e && etatJour(e, iso); if (x && !x.j.repos) jourChoixFenetre(e, iso, redessin); }));
      $$('#ptj [data-ptj-repos]').forEach(b => b.onclick = () => { const e = employeeById(b.dataset.ptjRepos); if (e) caseFenetre(e, y, m, d, redessin); });
      $$('#ptj [data-ptj-sortie]').forEach(b => b.onclick = () => { const e = employeeById(b.dataset.ptjSortie); if (e) heureSortieFenetre(e, iso, redessin); });
      if ($('#ptj-valider')) $('#ptj-valider').onclick = () => {
        const b = $('#ptj-valider');
        if (b.getAttribute('aria-disabled') === 'true') { toast(`${b.title}.`, true); const c = $('#ptj [data-an-sortie], #ptj [data-ptj-sortie], #ptj [data-an-entree]'); if (c) c.focus(); return; }
        if (enLecture('timesheets')) { toast(refusLecture('timesheets'), true); return; }
        validerJour(iso); save(true); redessin();
        toastUndo(`Journée ${iso === auj ? 'd\'aujourd\'hui' : `du ${jjmm(iso)}`} validée : elle part telle quelle dans le mois`, () => { data.joursValides = joursValides().filter(x => x.iso !== iso || x.rouvertLe); save(true); redessin(); });
      };
      if ($('#ptj-rouvrir')) $('#ptj-rouvrir').onclick = () => {
        if (enLecture('timesheets')) { toast(refusLecture('timesheets'), true); return; }
        rouvrirJour(iso); save(true); redessin();
        toast(`La journée du ${jjmm(iso)} est rouverte : tu peux la changer, puis la valider à nouveau.`);
      };
    }
    // (1.267.0, morceau B) Un choix d'une ligne se pose d'un clic, sans fenêtre, et se défait d'« Annuler » : « Là » remet le
    // jour à la normale, Absent, Congé, Malade le notent ; le retard et les heures sup s'ouvrent sous la ligne. Un jour de
    // repos garde sa fenêtre (il ne passe que de « Repos » à « Présent »).
    function choisirJour(e, iso, c, apres) {
      const x = etatJour(e, iso); if (!x) return;
      const { y, m, d } = x;
      if (!peutPointerLe(iso)) return;
      if (c === 'retard' || c === 'hs') return ouvrirAjout(e, iso, c, apres);
      if (x.j.repos) return caseFenetre(e, y, m, d, apres);
      const fam = x.j.code === 'D' ? 'A' : x.j.code;
      if (fam === c) return;
      const avant = JSON.stringify(data.timesheets || []);
      if (!C.poserPointage(data, e, y, m, d, c)) return;
      if (c !== 'P') { C.poserRetard(data, e, y, m, d, 0); C.poserHeuresSupDuJour(data, e, y, m, d, 0, 0); }
      if (s.ptjOuvre && s.ptjOuvre.id === e.id) s.ptjOuvre = null;
      s.ptjFocus = e.id;
      save(); apres();
      const dit = { P: 'là, à ses horaires', A: `absent : ${absenceCoute(e, y, m, 1)}`, C: 'en congé payé', M: 'malade' }[c] || C.libellePointage(c).toLowerCase();
      toastUndo(`${e.name}, ${jourDit(iso)} : ${dit}`, () => { data.timesheets = JSON.parse(avant); save(); apres(); });
    }
    // « + Retard », « + H. sup » : la ligne s'ouvre sur sa case (minutes, heures) ; rien ne s'écrit avant qu'un nombre soit tapé.
    function ouvrirAjout(e, iso, quoi, apres) {
      const x = etatJour(e, iso); if (!x || !peutPointerLe(iso)) return;
      if (x.j.code !== 'P' || x.j.repos) { toast(`${e.name} n'est pas noté « Là » ce jour-là : ${quoi === 'retard' ? 'un retard ne s\'ajoute' : 'des heures sup ne s\'ajoutent'} qu'à une journée de présence.`, true); return; }
      // (1.387.36, issue 16, constats 6 et 7) Le refus mène au réglage qui le lève : une bulle sans bouton laissait chercher
      // « Les horaires », et les quatre questions du pointage ne parlent pas des majorations.
      if (quoi === 'hs' && !C.majorationsHs(C.payrollSettings(data)).length) {
        confirmDialog('Pour noter des heures sup, règle d\'abord leur majoration (le pourcentage ajouté à l\'heure normale) dans « Les horaires ». À VÉRIFIER\u2060 : le Code du travail et ta convention.', 'Régler les majorations', false, { titre: 'Les heures sup n\'ont pas encore de majoration' })
          .then(async ok => { if (!ok) return; await allerVue('pt-horaires'); const c = $('#pt-h input[name="hsMaj1"]'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); c.select(); } });
        return;
      }
      if (quoi === 'retard' && x.j.retardBadge) { toast(`Le retard ${deNomP(e.name)} vient de ses badges (arrivée à ${x.b ? x.b.arrivee : '—'}) : ${x.heure ? 'ces minutes ne sont pas payées' : 'il reste noté ; il ne se retient que si ton réglage le dit'}.`, true); return; }
      s.ptjOuvre = { id: e.id, iso, quoi }; apres();
    }
    // Au téléphone : un nom touché ouvre sa feuille (la maquette, « feuilleTel ») : quatre gros boutons, puis le retard et les
    // heures sup, chacun avec ce qu'il fait sur le bulletin ; un choix se pose et la feuille se ferme, « C'est noté » la ferme.
    function jourChoixFenetre(e, iso, apres) {
      const x = etatJour(e, iso); if (!x) return;
      if (!peutPointerLe(iso)) return;
      const st = C.payrollSettings(data), fam = x.j.code === 'D' ? 'A' : x.j.code;
      const reste = (() => { try { return Number(C.leaveBalance(data, e.id, x.y).remaining) || 0; } catch (_) { return null; } })();
      const majs = C.majorationsHs(st);
      const sous = { P: 'à ses horaires', A: absenceCoute(e, x.y, x.m, 1, x.heure ? heuresPrevues(e, iso) : null), C: reste != null ? `il lui reste ${pct(reste)} j` : x.tj ? 'sa journée compte' : 'son salaire ne bouge pas', M: `${x.tj && !st.maladieAuTemps ? 'pas payé, ' : ''}certificat plus tard` };
      modal(`<div class="ptj-feuille" id="ptjc"><div class="ptj-fq">${avPaie(e)}<div><b>${h(e.name)}</b><small>${h(jourDit(iso))} · ${h(prevuDit(e, iso) || e.position || 'les horaires de l\'entreprise')}</small></div></div>
        <div class="ptj-gros">${CHOIX_J.map(([c, l]) => `<button type="button" class="ptj-g${fam === c ? ' on' : ''}" data-ptjc="${c}"><b>${l}</b><small>${h(sous[c])}</small></button>`).join('')}</div>
        <div class="ptj-gros ptj-gros2"><button type="button" class="ptj-g${x.j.retard ? ' on' : ''}" data-ptjc="retard"${x.j.code !== 'P' ? ' disabled' : ''}><b>${x.j.retard ? `Retard ${x.j.retard} min` : '+ Retard'}</b><small>${x.heure ? 'pas payé' : st.retenirRetards ? 'retenu (ton réglage)' : 'noté, pas retenu'}</small></button><button type="button" class="ptj-g${x.hsj ? ' on' : ''}" data-ptjc="hs"${x.j.code !== 'P' ? ' disabled' : ''}><b>${x.hsj ? `${pct(x.hsj.heures)} h sup` : '+ Heures sup'}</b><small>${majs.length ? `à +${pct(x.hsj ? x.hsj.majoration : majs[0])} %` : 'leur majoration se règle d\'abord'}</small></button></div>
        ${fam === 'A' && x.j.source !== 'conge' ? `<label class="field ptj-pourquoi-f">${lbl('Pourquoi ? (facultatif)')}<input type="text" id="ptjc-motif" maxlength="120" value="${h(motifAbsence(e.id, x.y, x.m, x.d))}" placeholder="si tu veux le noter"></label>` : ''}
        <button type="button" class="btn btn-primary ptj-note" data-close>${lfIc('coche', 15, 2.4)} C'est noté</button></div>`, (root, fermer) => {
        $$('[data-ptjc]', root).forEach(b => b.onclick = () => { fermer(); choisirJour(e, iso, b.dataset.ptjc, apres); });
        // (1.271.0) La note de l'absence, au pouce : elle s'écrit en quittant la case, sans rien exiger.
        const mo = $('#ptjc-motif', root);
        if (mo) mo.onchange = () => { if (poserMotifAbsence(e, x.y, x.m, x.d, mo.value)) { save(); if (apres) apres(); } };
      });
    }
    // Une entrée sans sortie, sans horaire d'équipe pour la proposer : l'heure se tape. (plateforme, 03/11/2026, 16 § 10.1
    // point 11) Jamais « sortieFenetre » : ce nom, déclaré ici, cachait la fenêtre du départ dans toute la page Paie.
    function heureSortieFenetre(e, iso, apres) {
      const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
      modal(`<h2>${h(e.name)} · ${h(jourDit(iso))}</h2><p class="sous-f">une entrée badgée, pas de sortie : à quelle heure est-il parti ?</p>
        <form id="sof"><label class="field">${lbl('Sa sortie')}<input type="time" name="h" required></label></form>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="sof-ok">${lfIc('coche', 15, 2.4)} Mettre la sortie</button></div>`, (root, fermer) => {
        $('#sof-ok', root).onclick = () => {
          const v = String(formValues($('#sof', root)).h || '');
          if (!/^\d{2}:\d{2}$/.test(v)) { toast('L\'heure de sortie manque : par exemple 11:00.', true); $('#sof [name=h]', root).focus(); return; }
          if (!peutPointerLe(iso)) return;
          const avant = JSON.stringify(data.timesheets || []);
          if (!C.poserSortie(data, e, y, m, d, v)) return;
          save(); fermer(); apres();
          toastUndo(`${e.name} : sortie du ${jjmm(iso)} mise à ${v}`, () => { data.timesheets = JSON.parse(avant); save(); apres(); });
        };
      });
    }
    // « À régler » : TOUT ce qui bloque le mois, au même endroit, chacune avec son bouton — les anomalies de la pointeuse,
    // les journées à la main pas encore validées, les demandes de congé sans réponse. Un compteur et la liste qu'il annonce
    // se calculent avec cette fonction-là.
    function aReglerMois(y, m) {
      const auj = C.today(), ym = ymPt(y, m), premier = `${ym}-01`, dernier = C.addDays(premier, C.daysInMonth(y, m) - 1), out = [];
      C.anomaliesPointage(data, y, m, auj).forEach(a => { const html = anomalieLigneHtml(a, y, m); if (html) out.push({ cle: `an:${a.employeeId}:${a.sorte}`, html }); });
      const J = joursNonValides(y, m);
      if (J.length) {
        const der = J[J.length - 1], seul = J.length === 1;
        out.push({ cle: 'jours', html: `<li><span class="pa-av ptj-av-j" aria-hidden="true">${lfIc('echeance', 15)}</span><span class="pt-an-n"><b>${seul ? `La journée ${der === auj ? `d'aujourd'hui, ${h(jourDit(der))},` : `du ${h(jourDit(der))}`} n'est pas encore validée` : `${J.length} journées pas encore validées : ${h(J.length > 6 ? `${J.slice(0, 5).map(jjmm).join(', ')}…` : J.map(jjmm).join(', ').replace(/, ([^,]*)$/, ' et $1'))}`}</b><small>ceux qui pointent à la main : le soir, on relit la journée et on la valide</small></span><span class="pa-dem-g"><button type="button" class="btn btn-sm" data-pt-ouvrir-j="${der}">Ouvrir la journée${seul ? '' : ` du ${jjmm(der)}`}</button>${seul ? '' : '<button type="button" class="btn btn-sm" id="pt-jav">Les relire et les valider…</button>'}</span></li>` });
      }
      const D = (data.leaves || []).filter(l => l.statut === 'demande' && l.from <= dernier && l.to >= premier);
      if (D.length) out.push({ cle: 'demandes', html: `<li><span class="pa-av ptj-av-j" aria-hidden="true">${lfIc('message', 15)}</span><span class="pt-an-n"><b>${pl(D.length, 'demande')} de congé sans réponse</b><small>${h(D.map(l => `${String((employeeById(l.employeeId) || {}).name || '').split(' ')[0]}, du ${jjmm(l.from)} au ${jjmm(l.to)}`).slice(0, 3).join(' ; '))}${D.length > 3 ? '…' : ''} : ta réponse pose le congé (ou pas) sur le pointage</small></span><button type="button" class="btn btn-sm" data-pt-conges>Y répondre</button></li>` });
      return out;
    }
    // Le chiffre de l'onglet « Le mois » suit la liste à chaque dessin (un compteur et la liste qu'il annonce disent le même chiffre).
    function majNbSous() {
      const b = $('#p-sous [data-sous="pointage"]'); if (!b) return;
      const n = ptVerrouille(ymPt(s.ptY, s.ptM)) ? 0 : aReglerMois(Number(s.ptY), Number(s.ptM)).length;
      let x = b.querySelector('.pm-nb');
      if (!n) { if (x) x.remove(); return; }
      if (!x) { x = document.createElement('span'); x.className = 'pm-nb'; b.appendChild(x); }
      x.textContent = String(n); x.title = `${pl(n, 'chose')} ${motRegler(Number(s.ptY), Number(s.ptM))}`;
      x.classList.toggle('gris', bulletinsEtablis(Number(s.ptY), Number(s.ptM)));
    }
    function lierARegler(y, m, apres) {
      $$('#p-body [data-pt-ouvrir-j]').forEach(b => b.onclick = () => { s.ptJourIso = b.dataset.ptOuvrirJ; allerVue('pt-jour'); });
      if ($('#pt-jav')) $('#pt-jav').onclick = () => joursAValiderFenetre(y, m, apres);
      $$('#p-body [data-pt-conges]').forEach(b => b.onclick = () => allerVue('conges'));
    }
    // (1.390.457) Les réglages du pointage et l'équipe de chacun, ses équipes d'avant comprises : ce qu'un « Annuler » remet.
    const instantEquipes = () => ({ ps: deepCopy(data.payrollSettings || {}), eq: data.employees.map(e => [e.id, e.equipeId, e.equipesDatees && deepCopy(e.equipesDatees)]) });
    const remettreEquipes = av => { data.payrollSettings = av.ps;
      av.eq.forEach(([id, q, L]) => { const e = employeeById(id); if (!e) return; if (q) e.equipeId = q; else delete e.equipeId; if (L) e.equipesDatees = L; else delete e.equipesDatees; }); };
    // (1.259.0) LA PREMIÈRE FOIS : le pointage se règle en 4 questions (comment l'équipe pointe, les jours de travail, les
    // retards, la nuit), une seule fois ; tout se change ensuite dans « Les horaires ». Rien n'est écrit avant « C'est réglé »,
    // et tout se défait d'un geste. Les valeurs proposées sont celles qui ne font rien (aucune plage de nuit inventée).
    function premiereFenetre(apres) {
      if (enLecture('timesheets')) { toast(refusLecture('timesheets'), true); return; }
      const st = C.payrollSettings(data), Q = C.equipesDe(st);
      const r = {
        pointe: !Q.length ? 'main' : Q.every(q => q.pointe === 'pointeuse') ? 'pointeuse' : Q.every(q => q.pointe !== 'pointeuse') ? 'main' : 'deux',
        jours: [1, 2, 3, 4, 5, 6, 0].filter(i => !(Array.isArray(st.offDays) ? st.offDays : [0]).includes(i)),
        retards: st.retenirRetards ? 'retenir' : 'noter', nuit: st.nuitDebut && st.nuitFin ? 'oui' : 'non', nuitDebut: st.nuitDebut || '', nuitFin: st.nuitFin || ''
      };
      let q = 0;
      const T = ['Comment ton équipe pointe ?', 'Tes jours de travail et tes équipes', 'Les retards', 'Le travail de nuit'];
      const R = (cle, L) => `<div class="pa-choix pc-choix">${L.map(([v, b, sm]) => `<label class="pa-choix-l"><input type="radio" name="${cle}" value="${v}" ${r[cle] === v ? 'checked' : ''}> <span><b>${b}</b><small>${sm}</small></span></label>`).join('')}</div>`;
      const corps = () => q === 0 ? R('pointe', [['main', 'À la main, le soir', 'tu notes ce qui change, chaque soir ; personne n\'a de badge'], ['pointeuse', 'À la pointeuse', 'tu importes son fichier ; tu règles ce qui manque'], ['deux', 'Les deux, selon l\'équipe', 'par exemple le fournil à la pointeuse, la boutique à la main : chaque équipe le dit dans « Les horaires »']])
        : q === 1 ? `<fieldset class="pt-h-jours"><legend>Les jours de travail de l'entreprise <span class="muted small">(les autres sont des jours de repos)</span></legend><div class="pt-h-js">${[1, 2, 3, 4, 5, 6, 0].map(i => `<button type="button" class="pt-h-j" data-pqj="${i}" aria-pressed="${r.jours.includes(i)}">${capi(JOURS_SEM[i])}</button>`).join('')}</div></fieldset>
            <div class="ptj-eqs">${Q.map(x => `<div class="ptj-eqc"><b>${h(x.nom || 'Équipe')}</b><span class="mono">${x.debut && x.fin ? `${h(x.debut)} – ${h(x.fin)}` : '—'}</span><span class="mu">${h(joursDit(x.jours))} · ${x.pointe === 'pointeuse' ? 'la pointeuse' : 'à la main'}</span></div>`).join('') || '<p class="small muted">Une seule équipe pour l\'instant : tout le monde suit les jours de l\'entreprise. Des horaires différents (le fournil la nuit, la boutique le matin) ? Les équipes se créent dans « Les horaires », juste après.</p>'}</div>`
          : q === 2 ? R('retards', [['noter', 'Ils se notent, rien ne se retient', 'le plus courant ; tu en parles avec le salarié'], ['retenir', 'Ils se retiennent sur le salaire', 'au prix d\'une heure de sa fiche · À VÉRIFIER\u2060 : ce qui peut se retenir, avec ton comptable']])
            : `${R('nuit', [['non', 'Personne ne travaille la nuit', 'rien ne se compte'], ['oui', 'Oui, la nuit se compte', 'sa plage ci-dessous ; sa majoration se règle ensuite dans « Les horaires » (À VÉRIFIER\u2060 : la plage légale, la majoration)']])}
              <div class="grid-2" id="pq-nuit"${r.nuit === 'oui' ? '' : ' hidden'}><label class="field">${lbl('La nuit commence à')}<input type="time" name="nuitDebut" value="${h(r.nuitDebut)}"></label><label class="field">${lbl('Elle finit à')}<small class="muted">le lendemain matin si elle passe minuit</small><input type="time" name="nuitFin" value="${h(r.nuitFin)}"></label></div>`;
      modal(`<h2>Régler le pointage</h2><p class="sous-f">4 questions, une seule fois ; tout se change ensuite dans « Les horaires »</p>
        <ol class="ptj-et" id="pq-et"></ol><div class="ptj-qc" id="pq-c"></div>
        <div class="modal-actions"><button type="button" class="btn" id="pq-ret">Retour</button><button type="button" class="btn btn-primary" id="pq-ok"></button></div>`, (root, fermer) => {
        const lireEtape = () => {
          const v = formValues($('#pq-f', root) || document.createElement('form'));
          if (q === 0 && v.pointe) r.pointe = v.pointe;
          if (q === 2 && v.retards) r.retards = v.retards;
          if (q === 3) { if (v.nuit) r.nuit = v.nuit; r.nuitDebut = String(v.nuitDebut || '').trim(); r.nuitFin = String(v.nuitFin || '').trim(); }
        };
        const dessiner = () => {
          $('#pq-et', root).innerHTML = T.map((t, i) => `<li class="${i < q ? 'fait' : i === q ? 'ici' : ''}"${i === q ? ' aria-current="step"' : ''}><span>${i < q ? lfIc('coche', 12, 3) : i + 1}</span><b>${t}</b></li>`).join('');
          $('#pq-c', root).innerHTML = `<span class="pq-sur">Question ${q + 1} sur 4</span><h3>${T[q]}</h3><form id="pq-f">${corps()}</form>`;
          $('#pq-ret', root).disabled = q === 0;
          $('#pq-ok', root).innerHTML = q === 3 ? `${lfIc('coche', 15, 2.4)} C'est réglé : ouvrir la journée` : 'Suivant';
          $$('[data-pqj]', root).forEach(b => b.onclick = () => { const i = Number(b.dataset.pqj); r.jours = r.jours.includes(i) ? r.jours.filter(x => x !== i) : r.jours.concat([i]); b.setAttribute('aria-pressed', String(r.jours.includes(i))); });
          $('#pq-f', root).onchange = () => { lireEtape(); if ($('#pq-nuit', root)) $('#pq-nuit', root).hidden = r.nuit !== 'oui'; };
        };
        $('#pq-ret', root).onclick = () => { lireEtape(); if (q > 0) { q--; dessiner(); } };
        $('#pq-ok', root).onclick = () => {
          lireEtape();
          if (q === 1 && !r.jours.length) { toast('Choisis au moins un jour de travail.', true); return; }
          if (q < 3) { q++; dessiner(); return; }
          if (r.nuit === 'oui' && !(r.nuitDebut && r.nuitFin)) { toast('La plage de nuit va par deux : son début et sa fin.', true); const c = $(`#pq-f [name=${r.nuitDebut ? 'nuitFin' : 'nuitDebut'}]`, root); if (c) c.focus(); return; }
          const avant = instantEquipes();
          const ps = data.payrollSettings = data.payrollSettings || {};
          C.poserJoursEntreprise(data, { offDays: [0, 1, 2, 3, 4, 5, 6].filter(i => !r.jours.includes(i)) }, C.pointageAServi(data) ? C.today() : '');
          ps.retenirRetards = r.retards === 'retenir';
          ps.nuitDebut = r.nuit === 'oui' ? r.nuitDebut : ''; ps.nuitFin = r.nuit === 'oui' ? r.nuitFin : '';
          if (r.pointe !== 'deux') {
            let L = Array.isArray(ps.equipes) ? ps.equipes : [];
            if (!C.equipesDe(ps).length && r.pointe === 'pointeuse') {
              const nq = { id: C.uid(), nom: 'Toute l\'entreprise', debut: '', fin: '', jours: r.jours.slice(), pointe: 'pointeuse', minimum: 0 };
              L = [...L, nq];
              data.employees.filter(e => e.active !== false && !(e.endDate && e.endDate < C.today()) && !e.equipeId).forEach(e => C.changerEquipe(e, nq.id, C.today()));
            } else L = L.map(x => (x.retiree ? x : { ...x, pointe: r.pointe }));
            ps.equipes = L;
          }
          ps.pointageRegle = C.today();
          save(true); fermer();
          s.ptJourIso = '';
          if (s.tab === 'pt-jour') apres(); else allerVue('pt-jour');
          toastUndo('Le pointage est réglé : tout se change ensuite dans « Les horaires »', () => {
            remettreEquipes(avant);
            save(true); draw();
          });
        };
        dessiner();
      });
    }
    // (1.259.0) « Une absence sur plusieurs jours » (la maquette) : un congé, une maladie, des jours d'absence, pour un ou
    // plusieurs salariés d'un coup, jours à venir compris ; ce que chacun en aura sur son bulletin se lit avant de noter
    // (le solde de congé, ce que coûte un jour sans solde, le minimum d'une équipe). Les jours de repos restent du repos.
    // (1.330.0) Le jour proposé quand on note depuis un mois : aujourd'hui dans le mois en cours, sinon son 1er (joué à la
    // souris : ouverte depuis octobre, la fenêtre proposait le 09/11, et l'absence d'octobre partait en novembre).
    const jourDuMoisRegarde = (y, m) => { const auj = C.today(), ym = ymPt(y, m); return auj.slice(0, 7) === ym ? auj : `${ym}-01`; };
    function ptPeriodeFenetre(employeeId, apres, du0) {
      const emps = data.employees.filter(e => e.active !== false && !(e.endDate && e.endDate < C.today())).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
      if (!emps.length) return;
      const choisis = new Set(employeeId ? [employeeId] : emps.length === 1 ? [emps[0].id] : []);
      const CODES_P = [['C', 'Congé', 'payé, sur son solde'], ['A', 'Absent', 'sans solde'], ['M', 'Malade', 'certificat à joindre'], ['D', 'Demi-journées', 'la moitié, sans solde']];
      modal(`<h2>Une absence sur plusieurs jours</h2><p class="sous-f">un congé, une maladie, des jours d'absence : pour un ou plusieurs salariés, d'un coup, jours à venir compris ; les jours de repos restent du repos</p>
        <div class="ptj-qui" id="pp-qui" role="group" aria-label="Qui"><span class="mu">Qui</span>${emps.map(e => `<button type="button" class="ptj-pq" data-pp-e="${h(e.id)}" aria-pressed="${choisis.has(e.id)}">${avPaie(e)}${h(String(e.name || '').split(' ')[0])}</button>`).join('')}</div>
        <form id="pp" class="grid-2"><div class="span-2 ptj-grands" role="radiogroup" aria-label="Ce qui se note">${CODES_P.map(([c, l, d]) => `<label class="ptj-g"><input type="radio" name="code" value="${c}" ${c === 'C' ? 'checked' : ''}><b>${l}</b><small>${d}</small></label>`).join('')}</div>
          ${dateFieldHtml(lbl('Du'), 'du', du0 || C.today(), {})}
          ${dateFieldHtml(lbl('Au'), 'au', du0 || C.today(), {})}
        </form>
        <div class="ptj-res" id="pp-dit" role="status" aria-live="polite"></div>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="pp-ok">${lfIc('coche', 15, 2.4)} <span>Noter</span></button></div>`, (root, fermer) => {
        const joursDe = (e, v) => {
          const L = [];
          if (!v.du || !v.au || v.au < v.du) return L;
          for (let iso = v.du; iso <= v.au && L.length < 400; iso = C.addDays(iso, 1)) {
            const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
            const j = C.pointageDuMois(data, e, y, m).jours[d - 1];
            if (j && j.code !== '-' && !j.repos) L.push({ iso, y, m, d });
          }
          return L;
        };
        const lire = () => { const v = formValues($('#pp', root)); return { v, E: emps.filter(e => choisis.has(e.id)) }; };
        const dire = () => {
          const { v, E } = lire(), code = v.code || 'C';
          if (!v.du || !v.au || v.au < v.du) { $('#pp-dit', root).innerHTML = '<span class="warn-text">La date de fin vient avant la date de début.</span>'; $('#pp-ok', root).disabled = true; return; }
          if (!E.length) { $('#pp-dit', root).innerHTML = '<span class="mu">Choisis qui, ci-dessus : un ou plusieurs salariés.</span>'; $('#pp-ok', root).disabled = true; return; }
          let total = 0;
          $('#pp-dit', root).innerHTML = E.map(e => {
            const L = joursDe(e, v), n = L.length; total += n;
            const y = Number(v.du.slice(0, 4)), m = Number(v.du.slice(5, 7)), auT = auTempsLe(e, y, m);
            const reste = (() => { try { return Number(C.leaveBalance(data, e.id, y).remaining) || 0; } catch (_) { return null; } })();
            const effet = code === 'C' ? `${auT ? `sa journée compte${n >= 2 ? ' à chaque fois' : ''}` : 'son salaire ne bouge pas'}${reste != null ? ` · il lui reste ${pct(reste)} jour${reste > 1 ? 's' : ''} ; après, ${pct(Math.max(0, C.round3(reste - n)))}` : ''}${reste != null && reste < n ? ' — son solde ne couvre pas tout (À VÉRIFIER\u2060 : le reste, sans solde)' : ''}`
              : code === 'A' ? absenceCoute(e, y, m, n) : code === 'D' ? absenceCoute(e, y, m, n / 2) : auT && !C.payrollSettings(data).maladieAuTemps ? `${absenceCoute(e, y, m, n)} ; un certificat à joindre, la CNAM indemnise (À VÉRIFIER\u2060)` : 'un certificat à joindre ; la CNAM indemnise (À VÉRIFIER\u2060)';
            const mq = n ? manqueEquipe(e.id, L[0].iso, L[n - 1].iso) : null;
            return `<div><b>${h(String(e.name || '').split(' ')[0])} · ${h(C.libellePointage(code).toLowerCase())} ${v.du === v.au ? `le ${h(jjmm(v.du))}` : `du ${h(jjmm(v.du))} au ${h(jjmm(v.au))}`} : ${n ? pl(n, 'jour') : 'aucun jour de travail'}</b><span>${n ? h(effet) : 'que des jours de repos ou hors contrat'}${mq ? ` · <span class="warn-text">${h(manqueDit(mq))}</span>` : ''}</span></div>`;
          }).join('');
          $('#pp-ok', root).disabled = !total;
          $('#pp-ok span', root).textContent = total ? `Noter ${total > 1 ? `les ${total} jours` : 'le jour'}` : 'Noter';
        };
        $$('[data-pp-e]', root).forEach(b => b.onclick = () => { const id = b.dataset.ppE; if (choisis.has(id)) choisis.delete(id); else choisis.add(id); b.setAttribute('aria-pressed', String(choisis.has(id))); dire(); });
        $('#pp', root).onchange = dire; $('#pp', root).oninput = dire; dire();
        $('#pp-ok', root).onclick = () => {
          const { v, E } = lire(), code = v.code || 'C';
          if (!E.length || !peutPointerLe(v.au)) return;
          const tous = E.map(e => ({ e, L: joursDe(e, v) })).filter(x => x.L.length);
          if (refusJoursValides(tous.flatMap(x => x.L.map(j => j.iso)))) return;
          const avant = JSON.stringify(data.timesheets || []);
          let n = 0;
          tous.forEach(({ e, L }) => L.forEach(j => { if (C.poserPointage(data, e, j.y, j.m, j.d, code)) { n++; C.poserHeuresSupDuJour(data, e, j.y, j.m, j.d, 0, 0); } }));
          if (!n) return;
          save(); fermer(); apres();
          toastUndo(`${tous.map(x => String(x.e.name || '').split(' ')[0]).join(', ')} : ${pl(n, 'jour')} « ${C.libellePointage(code).toLowerCase()} »`, () => { data.timesheets = JSON.parse(avant); save(); apres(); });
        };
      });
    }
    // Le bouton qui valide le mois (1.259.0, une seule règle) : avant sa dernière journée, il attend ; tant que « À régler »
    // n'est pas vide, il dit combien de choses restent ; sinon il est le bouton principal.
    function ptValiderBoutonHtml(y, m) {
      const mois = MONTHS_LONG[m - 1], v = versionsPt(ymPt(y, m)).length, fin = isoDe(y, m, C.daysInMonth(y, m));
      if (fin > C.today()) return `<button type="button" class="btn btn-sm" id="pt-valider" aria-disabled="true" data-pas-fini="1" title="Ses journées jusqu'au ${jjmm(fin)} restent à vivre">${lfIc('cadenas', 14)} Valider le mois le ${Number(fin.slice(8, 10))}, après sa dernière journée</button>`;
      const n = aReglerMois(y, m).length;
      // (1.355.5) Le bouton dit le mot de sa carte : « À relire » quand les bulletins du mois sont établis.
      const rel = bulletinsEtablis(y, m);
      if (n) return `<button type="button" class="btn btn-sm" id="pt-valider" aria-disabled="true" title="${rel ? 'Relis' : 'Règle'} d'abord ${n > 1 ? `les ${n} choses` : 'la chose'} de « ${rel ? 'À relire' : 'À régler'} »">${lfIc('cadenas', 14)} ${rel ? 'Relire' : 'Régler'} ${n > 1 ? `les ${n} choses` : 'la dernière chose'}, puis valider le mois</button>`;
      const env = modeDuMois(y, m) === 'tenue' ? ' et l\'envoyer au cabinet' : '';
      return `<button type="button" class="btn btn-sm btn-primary" id="pt-valider">${lfIc(env ? 'envoi' : 'coche', 14, 2.4)} ${v ? `Valider la version ${v + 1}${env}` : `Valider le pointage ${h(deMois(mois))}${env}`}</button>`;
    }
    function ptValideHtml(y, m) {
      const ym = ymPt(y, m), V = versionsPt(ym); if (!V.length) return '';
      const v = V[V.length - 1], ouvert = !ptVerrouille(ym), mois = MONTHS_LONG[m - 1], cab = sansCabinetRelie() ? '' : 'Ton cabinet';
      const quand = `le ${C.fmtDate(C.jourDeLInstant(v.le)).slice(0, 5)} à ${new Date(v.le).toTimeString().slice(0, 5).replace(':', ' h ')}`;
      return ouvert
        ? `<div class="bandeau ambre pa-bandeau" id="pt-valide">${lfIc('ecriture', 18)}<span class="txt"><b>Correction en cours : la version ${V.length + 1} du pointage ${/^[aeiouyéè]/i.test(mois) ? 'd\'' : 'de '}${h(mois)}</b><span>La version ${V.length} (validée ${quand}) reste gardée ; valide à nouveau quand c'est fait : SkanFact dira ce qui a changé.</span></span><button type="button" class="btn btn-sm" id="pt-voir-v">Voir la version ${V.length}</button></div>`
        : `<div class="bandeau info pa-bandeau" id="pt-valide">${lfIc('cadenas', 18)}<span class="txt"><b>Validé ${quand} : le pointage ${/^[aeiouyéè]/i.test(mois) ? 'd\'' : 'de '}${h(mois)} est verrouillé</b><span>Version ${V.length}${v.note ? `, ${h(v.note)}` : ''}.${cab ? ` ${h(cab)} le lit tel quel.` : ''} Une correction fait une version ${V.length + 1}, avec ce qui a changé.</span></span><span class="pa-bandeau-g"><button type="button" class="btn btn-sm" id="pt-voir-v">Voir la version validée</button><button type="button" class="btn btn-sm" id="pt-corriger">${lfIc('ecriture', 14)} Corriger : une nouvelle version</button></span></div>`;
    }
    const diffPt = (a, b) => {
      const L = [];
      Object.keys({ ...a, ...b }).forEach(id => {
        const x = a[id], y2 = b[id]; if (!x || !y2) { L.push(`${(x || y2).nom} : ${x ? 'retiré' : 'ajouté'}`); return; }
        if (x.unite !== y2.unite) L.push(`${x.nom} : ${pct(x.payes)} ${uniteT(x.unite, x.payes)} → ${pct(y2.payes)} ${uniteT(y2.unite, y2.payes)}`);
        else if (x.payes !== y2.payes) L.push(`${x.nom} : ${pct(x.payes)} → ${pct(y2.payes)} ${x.unite === 'heure' ? 'heures payées' : 'jours payés'}`);
        const hx = x.hs.reduce((s2, [, v2]) => s2 + v2, 0), hy = y2.hs.reduce((s2, [, v2]) => s2 + v2, 0);
        if (hx !== hy) L.push(`${x.nom} : ${pct(hx)} → ${pct(hy)} h sup`);
        if (x.conges !== y2.conges) L.push(`${x.nom} : ${x.conges} → ${y2.conges} jours de congé`);
      });
      return L;
    };
    function versionPtFenetre(y, m) {
      const V = versionsPt(ymPt(y, m)), v = V[V.length - 1]; if (!v) return;
      const maint = instantPt(y, m), d = diffPt(v.instant, maint), avant = V.length > 1 ? diffPt(V[V.length - 2].instant, v.instant) : [];
      modal(`<h2>Le pointage ${/^[aeiouyéè]/i.test(MONTHS_LONG[m - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[m - 1])} · version ${V.length}</h2>
        <p class="sous-f">validée le ${h(C.fmtDate(C.jourDeLInstant(v.le)))}${v.par ? ` par ${h(v.par)}` : ''} : ce que chaque bulletin en reprend</p>
        <table class="mini lu"><thead><tr><th>Salarié</th><th class="r">Payés</th><th class="r">H. sup</th><th class="r">Sans solde</th><th class="r">Retards</th></tr></thead><tbody>
          ${Object.values(v.instant).map(x => `<tr><td>${h(x.nom)}</td><td class="r">${pct(x.payes)} ${x.unite === 'heure' ? 'h' : 'j'}</td><td class="r">${x.hs.length ? x.hs.map(([k, h2]) => `${pct(h2)} h (+${pct(k)} %)`).join(', ') : '—'}</td><td class="r">${x.absences ? `${pct(x.absences)} j` : '—'}</td><td class="r">${x.retards || '—'}</td></tr>`).join('')}</tbody></table>
        ${avant.length ? `<p class="small"><b>Ce qui a changé depuis la version ${V.length - 1}</b> : ${avant.map(h).join(' ; ')}.</p>` : ''}
        ${d.length ? `<p class="small warn-text"><b>Depuis cette version</b> : ${d.map(h).join(' ; ')}.</p>` : '<p class="small muted">Rien n\'a changé depuis.</p>'}
        <div class="modal-actions"><button type="button" class="btn btn-primary" data-close>Fermer</button></div>`);
    }
    function lierValide(y, m, apres) {
      const ym = ymPt(y, m), mois = MONTHS_LONG[m - 1];
      if ($('#pt-voir-v')) $('#pt-voir-v').onclick = () => versionPtFenetre(y, m);
      if ($('#pt-corriger')) $('#pt-corriger').onclick = () => {
        if (enLecture('timesheets')) { toast(refusLecture('timesheets'), true); return; }
        data.pointageOuverts = [...new Set([...(data.pointageOuverts || []), ym])]; save(true); apres();
        toastUndo(`Le pointage ${/^[aeiouyéè]/i.test(mois) ? 'd\'' : 'de '}${mois} est rouvert : la version ${versionsPt(ym).length + 1} se prépare`, () => { data.pointageOuverts = (data.pointageOuverts || []).filter(x => x !== ym); save(true); apres(); });
      };
      if ($('#pt-valider')) $('#pt-valider').onclick = () => {
        const fin = isoDe(y, m, C.daysInMonth(y, m));
        if ($('#pt-valider').dataset.pasFini) { toast(`Le mois n'est pas fini : ses journées jusqu'au ${jjmm(fin)} restent à vivre. Il se valide après la dernière.`, true); return; }
        const aR = aReglerMois(y, m);
        if (aR.length) { const rel = bulletinsEtablis(y, m); toast(`${rel ? 'Relis' : 'Règle'} d'abord ${aR.length > 1 ? `les ${aR.length} choses` : 'la chose'} de « ${rel ? 'À relire' : 'À régler'} » : chacune a son bouton.`, true); const c = $('#pt-aregler'); if (c) { c.scrollIntoView({ block: 'center' }); const b = c.querySelector('button'); if (b) b.focus(); } return; }
        if (enLecture('timesheets')) { toast(refusLecture('timesheets'), true); return; }
        const V = versionsPt(ym), inst = instantPt(y, m);
        if (V.length && !diffPt(V[V.length - 1].instant, inst).length) { toast('Rien n\'a changé depuis la version validée : elle reste telle quelle.', true); return; }
        const avant = { v: JSON.stringify(data.pointageVersions || []), o: JSON.stringify(data.pointageOuverts || []) };
        const reglees = (data.badgeImports || []).length ? 'avec ses anomalies réglées' : '';
        data.pointageVersions = (data.pointageVersions || []).concat([{ id: C.uid(), ym, le: new Date().toISOString(), note: reglees, instant: inst }]);
        data.pointageOuverts = (data.pointageOuverts || []).filter(x => x !== ym);
        save(true); apres();
        toastUndo(`Pointage ${/^[aeiouyéè]/i.test(mois) ? 'd\'' : 'de '}${mois} validé : version ${V.length + 1}, verrouillé${modeDuMois(y, m) === 'tenue' ? ' ; ton cabinet le reçoit et prépare les bulletins' : ''}`, () => { data.pointageVersions = JSON.parse(avant.v); data.pointageOuverts = JSON.parse(avant.o); save(true); apres(); });
      };
    }
    // (maquette E20) Les totaux du mois, ce que les bulletins reprendront ; et les compteurs, pour ne pas découvrir un
    // dépassement en fin d'année. Rien n'est inventé : un plafond vide se dit vide.
    function ptTotauxHtml(y, m, seulCompteurs) {
      const inst = instantPt(y, m), st = C.payrollSettings(data), majs = C.majorationsHs(st), L = Object.entries(inst);
      if (!L.length) return '';
      const presents = id => { const e = employeeById(id); return e ? C.pointageDuMois(data, e, y, m).jours.filter(j => !j.repos && (j.code === 'P' || j.code === 'D')).length : 0; };
      const aSavoir = (id, x) => [x.retards ? `${pl(x.retards, 'retard')}${x.minRetard ? ` (${x.minRetard} min en tout)` : ''}` : '', x.conges ? `${pl(x.conges, 'jour')} de congé` : '', x.maladie ? `${pl(x.maladie, 'jour')} de maladie` : '',
        (() => { const e = employeeById(id); const t = e && C.pointageEnregistre(data, e.id, y, m); const n = t && t.badges ? Object.values(t.badges).filter(b => b.sortieMain).length : 0; return n ? `${pl(n, 'sortie posée', 'sorties posées')} à la main` : ''; })()].filter(Boolean).join(' · ');
      const anHs = id => { const e = employeeById(id); if (!e) return 0; let t = 0; for (let k = 1; k <= m; k++) t += C.heuresSupDuMois(data, e, y, k).reduce((a, b) => a + b.heures, 0); return C.round3(t); };
      const plafond = Number(st.hsPlafondAn) || 0;
      const topHs = L.map(([id, x]) => [x.nom, anHs(id)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
      const nbRetards = L.reduce((a, [, x]) => a + x.retards, 0);
      const nuit = L.reduce((a, [id]) => { const e = employeeById(id); if (!e) return a; const n = C.heuresDeNuitDuMois(data, e, y, m); return { reglee: n.reglee, minutes: a.minutes + n.minutes }; }, { reglee: false, minutes: 0 });
      return `${seulCompteurs ? '' : `<section class="pa-carte" id="pt-totaux"><div class="pa-carte-t"><b>Les totaux ${/^[aeiouyéè]/i.test(MONTHS_LONG[m - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[m - 1])}</b><span class="mu">ce que les bulletins reprendront</span></div>
        <div class="scroll-x"><table class="list compact pa-liste pt-tot-t"><thead><tr><th>Salarié</th><th class="r">Présent</th><th class="r">Payés</th>${majs.map(x => `<th class="r">H. sup +${pct(x)} %</th>`).join('')}<th class="r">Sans solde</th><th class="r">Retards</th><th>À savoir</th></tr></thead><tbody>
          ${L.map(([id, x]) => `<tr><td class="nw"><span class="pa-av" style="--c:${h(C.couleurDe(x.nom || ''))}" aria-hidden="true">${h(C.initialesDe(x.nom || ''))}</span> <b>${h(x.nom)}</b></td><td class="r">${presents(id)} j</td><td class="r">${pct(x.payes)} ${x.unite === 'heure' ? 'h' : 'j'}</td>${majs.map(k => { const f = x.hs.find(([a]) => a === k); return `<td class="r">${f ? `${pct(f[1])} h` : '—'}</td>`; }).join('')}<td class="r">${x.absences ? `${pct(x.absences)} j` : '—'}</td><td class="r">${x.retards || '—'}</td><td class="small muted">${h(aSavoir(id, x)) || '—'}</td></tr>`).join('')}
        </tbody></table></div></section>`}
        <section class="pa-carte" id="pt-compteurs"><div class="pa-carte-t"><b>Les compteurs</b><span class="mu">pour ne pas découvrir un dépassement en fin d'année</span></div>
          <div class="pt-cpt-c"><table class="mini pt-cpt"><tbody>
            <tr><td>Heures sup de ${y}${topHs.length ? `, ${h(topHs[0][0])}` : ''}</td><td class="r">${topHs.length ? `${pct(topHs[0][1])} h` : '0'} <small>${plafond ? `plafond réglé : ${pct(plafond)} h par an${topHs.length && topHs[0][1] > plafond ? ' — dépassé' : ''}` : 'aucun plafond réglé (À VÉRIFIER\u2060 : le Code du travail)'}</small></td></tr>
            <tr><td>Retards du mois</td><td class="r">${nbRetards} <small>${st.retenirRetards ? 'retenus sur le salaire (ton réglage)' : 'aucun n\'est retenu sur le salaire (À VÉRIFIER\u2060 : ce qui peut l\'être)'}</small></td></tr>
            ${/* (1.390.464) Sans plage réglée, il n'y a rien à compter : la ligne ne portait qu'un tiret. */''}${nuit.reglee ? `<tr><td>Heures de nuit du mois</td><td class="r">${pct(C.round3(nuit.minutes / 60))} h <small>de ${h(st.nuitDebut)} à ${h(st.nuitFin)}${Number(st.nuitMajoration) > 0 ? `, majorées de ${pct(st.nuitMajoration)} % sur le bulletin` : ', comptées, sans majoration réglée'}</small></td></tr>` : ''}
          </tbody></table></div></section>`;
    }
    // (1.257.0) LA POINTEUSE (maquette O06 et E17). Le fichier de badges se lit chez toi (rien ne part ailleurs) ; ce qu'il
    // donnerait se dit avant d'importer : les badges lus, rattachés à une fiche par leur n°, déjà importés (ignorés), les
    // badges qu'aucune fiche ne porte, et les anomalies. Un import se défait d'un geste ; il ne touche jamais une case
    // pointée à la main.
    // (1.390.458) « La semaine » : son écran s'ouvre avec les gestes d'ici (valider une journée, la rouvrir, une équipe, une case).
    function drawSemaine() {
      Object.assign(semaineOutils, { $$, C, h, pl, pct, lbl, lfIc, toast, toastUndo, modal, confirmDialog, refus, company, dateFieldHtml, formValues, MONTHS_LONG, avPaie, deNomP, enLecture, refusLecture, save, apercuDocument, hDit,
        etat: semaineEtat, donnees: () => data, jourValide, ptVerrouille, joursNonValides, validerJour, rouvrirJour, peutPointerLe, congePrevu, caseFenetre, equipeFenetre, dateFigee, allerVue,
        ouvrirJour: iso => { s.ptJourIso = iso; s.ptY = String(Number(iso.slice(0, 4))); s.ptM = String(Number(iso.slice(5, 7))); return allerVue('pt-jour'); },
        allerAuMois: iso => { s.year = iso.slice(0, 4); s.month = String(Number(iso.slice(5, 7))); s.quarter = String(Math.ceil(Number(s.month) / 3)); s.moisTouche = true; return allerVue('pointage'); } });
      ptRedessin = () => { if (s.tab === 'pt-semaine') drawSemaine(); };
      if (ecranSemaine) return ecranSemaine.dessiner($('#p-body'));
      $('#p-body').innerHTML = '<p class="muted" role="status">Un instant…</p>';
      Promise.all([window.SkanSemaine ? true : o.chargerScript('semaine.js'), o.chargerFeuille(FEUILLE_SEMAINE, '../plateforme/paie-maquette.css')]).then(([script, feuille]) => {
        if (script && feuille && window.SkanSemaine && !ecranSemaine) ecranSemaine = window.SkanSemaine(semaineOutils);
        if (s.tab !== 'pt-semaine' || !$('#p-body')) return;
        if (ecranSemaine) return ecranSemaine.dessiner($('#p-body'));
        $('#p-body').innerHTML = `<div class="empty" id="ls-pas-la">${h(o.pasCharge('« La semaine » n\'est pas encore sur ce poste, et le réseau manque.'))}<br><button type="button" class="btn" id="ls-reessayer">Réessayer</button></div>`;
        $('#ls-reessayer').onclick = drawSemaine;
      });
    }
    const aLaPointeuse = () => C.equipesDe(C.payrollSettings(data)).filter(q => q.pointe === 'pointeuse');
    function dernierImport() { return (data.badgeImports || []).slice(-1)[0] || null; }
    function importBadgesFenetre(apres) {
      if (enLecture('timesheets')) { toast(refusLecture('timesheets'), true); return; }
      const Q = aLaPointeuse(), sansBadge = data.employees.filter(e => e.active !== false && Q.some(q => q.id === e.equipeId) && !String(e.badge || '').trim());
      let lu = null, fichier = '';
      modal(`<h2>Importer la pointeuse</h2>
        <div class="grid-2 ib-g">
          <label class="field">${lbl('Le fichier')}<small class="muted ib-aide">export de la pointeuse (texte ou tableur)</small><input type="file" id="ib-f" accept=".txt,.csv,.dat,.tsv,text/plain,text/csv"></label>
          <label class="field">${lbl('Période')}<small class="muted ib-aide">lue dans le fichier</small><input type="text" id="ib-per" readonly tabindex="-1" placeholder="—"></label>
        </div>
        <table class="mini lu ib-t" id="ib-t"><tbody><tr><td colspan="2" class="muted">Choisis le fichier : SkanFact dit ce qu'il contient avant d'importer.</td></tr></tbody></table>
        ${sansBadge.length ? `<p class="small warn-text">${sansBadge.map(e => h(e.name)).join(', ')} ${sansBadge.length > 1 ? 'n\'ont' : 'n\'a'} pas de n° de badge sur ${sansBadge.length > 1 ? 'leur' : 'sa'} fiche : leurs passages ne se rattacheront à personne.</p>` : ''}
        <p class="regle small">${lfIc('aide', 13, 2)} Un badge n'écrase jamais une case que tu as changée à la main : la case garde ta main, et le badge se montre à côté. Un import se défait d'un geste.</p>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="ib-ok" disabled>${lfIc('coche', 15, 2.4)} <span>Importer</span></button></div>`, (root, fermer) => {
        const montrer = () => {
          const r = C.importerBadges(data, lu.passages, false);
          const copie = { ...data, timesheets: deepCopy(data.timesheets || []) };
          C.importerBadges(copie, lu.passages, true);
          const mois = new Set(lu.passages.map(p => p.iso.slice(0, 7)));
          const an = [...mois].flatMap(ym => C.anomaliesPointage(copie, Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), C.today()));
          const sorties = an.filter(a => a.sorte === 'sortie').length, entrees = an.filter(a => a.sorte === 'entree').length, sans = an.filter(a => a.sorte === 'sansBadge').reduce((x, a) => x + a.jours.length, 0);
          $('#ib-per', root).value = r.du ? `du ${C.fmtDate(r.du).slice(0, 5)} au ${C.fmtDate(r.au).slice(0, 5)}` : '—';
          $('#ib-t', root).innerHTML = `<tbody>
            <tr><td>Badges lus</td><td class="num">${lu.passages.length}${lu.illisibles ? ` <small class="warn-text">${pl(lu.illisibles, 'ligne illisible', 'lignes illisibles')}</small>` : ''}</td></tr>
            <tr><td>Rattachés à un salarié<small>par le n° de badge de sa fiche</small></td><td class="num">${r.rattaches}</td></tr>
            <tr><td>Déjà importés${dernierImport() ? `<small>le ${h(C.fmtDate(C.jourDeLInstant(dernierImport().le)))}</small>` : ''}, ignorés</td><td class="num">${r.deja}</td></tr>
            ${r.inconnus.length ? `<tr><td>Badges qu'aucune fiche ne porte<small>pose leur n° sur la fiche du salarié, puis importe à nouveau</small></td><td class="num warn-text">${h(r.inconnus.join(', '))}</td></tr>` : ''}
            <tr><td>Anomalies</td><td class="num"><b>${an.length}</b> <small>${[sorties ? pl(sorties, 'sortie manquante', 'sorties manquantes') : '', entrees ? pl(entrees, 'entrée manquante', 'entrées manquantes') : '', sans ? pl(sans, 'jour sans badge', 'jours sans badge') : ''].filter(Boolean).join(' · ') || 'aucune'}</small></td></tr></tbody>`;
          const neuf = r.rattaches - r.deja;
          $('#ib-ok', root).disabled = !(neuf > 0);
          $('#ib-ok span', root).textContent = neuf > 0 ? `Importer les ${neuf} badge${neuf > 1 ? 's' : ''}` : 'Rien de neuf à importer';
          return r;
        };
        $('#ib-f', root).onchange = async ev => {
          const f = ev.target.files && ev.target.files[0]; if (!f) return;
          if (f.size > 5 * 1024 * 1024) { toast('Ce fichier dépasse 5 Mo : est-ce bien l\'export de la pointeuse ?', true); return; }
          fichier = f.name; lu = C.lireBadges(await f.text());
          if (!lu.passages.length) { $('#ib-t', root).innerHTML = `<tbody><tr><td colspan="2" class="warn-text">Aucun passage lu dans ce fichier : une ligne s'écrit « badge ; date ; heure » (par exemple « 1001;19/10/2026;03:02 »).</td></tr></tbody>`; $('#ib-ok', root).disabled = true; return; }
          montrer();
        };
        $('#ib-ok', root).onclick = () => {
          if (!lu) return;
          // (16 § 10.1, point 7) Des badges neufs dans une période clôturée : le refus se dit avant le geste, pas à l'envoi.
          const clos = C.importerBadges(data, lu.passages.filter(p => C.isClosedDate(data, p.iso)), false);
          if (clos.rattaches - clos.deja > 0 && closedBlock(clos.du, 'Cet import de badges')) return;
          const avant = { ts: JSON.stringify(data.timesheets || []), im: JSON.stringify(data.badgeImports || []) };
          const r = C.importerBadges(data, lu.passages, true);
          data.badgeImports = (data.badgeImports || []).concat([{ id: C.uid(), le: new Date().toISOString(), fichier: fichier.slice(0, 120), du: r.du, au: r.au, lus: lu.passages.length, rattaches: r.rattaches, deja: r.deja, inconnus: r.inconnus.slice(0, 20) }]).slice(-24);
          save(true); fermer(); apres();
          toastUndo(`${r.rattaches - r.deja} badge${r.rattaches - r.deja > 1 ? 's' : ''} importé${r.rattaches - r.deja > 1 ? 's' : ''}, du ${C.fmtDate(r.du)} au ${C.fmtDate(r.au)}`, () => { data.timesheets = JSON.parse(avant.ts); data.badgeImports = JSON.parse(avant.im); save(true); apres(); });
        };
      });
    }
    // (1.259.0) Une anomalie de la pointeuse, une ligne de « À régler » avec son bouton.
    function anomalieLigneHtml(a, y, m) {
      const e = employeeById(a.employeeId); if (!e) return '';
      const av = `<span class="pa-av" style="--c:${h(C.couleurDe(e.name || ''))}" aria-hidden="true">${h(C.initialesDe(e.name || ''))}</span>`;
      const prenom = h(String(e.name || '').split(' ')[0]);
      if (a.sorte === 'sortie') return `<li>${av}<span class="pt-an-n"><b>${prenom}, le ${String(a.jour).padStart(2, '0')}/${String(m).padStart(2, '0')} : une entrée à ${h(a.entree)}, pas de sortie</b><small>oubli de badge ?${a.proposee ? ` Sur le planning, il finit à ${h(a.proposee)}` : ''}</small></span>${a.proposee ? `<button type="button" class="btn btn-sm" data-an-sortie="${h(e.id)}" data-j="${a.jour}" data-h="${h(a.proposee)}">Mettre la sortie à ${h(a.proposee)}</button>` : `<button type="button" class="btn btn-sm" data-an-case="${h(e.id)}" data-j="${a.jour}">Voir la case…</button>`}</li>`;
      if (a.sorte === 'entree') return `<li>${av}<span class="pt-an-n"><b>${prenom}, le ${String(a.jour).padStart(2, '0')}/${String(m).padStart(2, '0')} : une sortie à ${h(a.sortie)} le lendemain, pas d'entrée</b><small>oubli de badge ?${a.proposee ? ` Sur le planning, il commence à ${h(a.proposee)}` : ''}</small></span>${a.proposee ? `<button type="button" class="btn btn-sm" data-an-entree="${h(e.id)}" data-j="${a.jour}" data-h="${h(a.proposee)}">Mettre l'entrée à ${h(a.proposee)}</button>` : `<button type="button" class="btn btn-sm" data-an-case="${h(e.id)}" data-j="${a.jour}">Voir la case…</button>`}</li>`;
      const cout = C.round3(prixDuJour(e, y, m) * a.jours.length);
      const bal = (() => { try { return C.leaveBalance(data, e.id, y); } catch (_) { return null; } })();
      const dits = a.jours.length > 3 ? `${a.jours.length} jours` : `les ${a.jours.map(d => String(d).padStart(2, '0')).join(', ').replace(/, ([^,]*)$/, ' et $1')}/${String(m).padStart(2, '0')}`;
      return `<li>${av}<span class="pt-an-n"><b>${prenom}, ${dits} : aucun badge, aucun justificatif</b><small>absence sans solde (${pl(a.jours.length, 'jour')}, − ${C.money(cout, company().currency)}), ou congé payé${bal ? ` (il lui reste ${pct(Number(bal.remaining) || 0)} jours)` : ''}</small></span><button type="button" class="btn btn-sm" data-an-sans="${h(e.id)}" data-j="${a.jours.join(',')}">Choisir…</button></li>`;
    }
    // Le bandeau de la pointeuse et « À régler avant d'envoyer » (maquette E17), au-dessus de la grille du mois.
    function ptPointeuseHtml(y, m) {
      const Q = aLaPointeuse(); if (!Q.length) return '';
      const im = dernierImport();
      return `<div class="bandeau gris pa-bandeau pa-gris" id="pt-pointeuse">${lfIc('importer', 18)}<span class="txt"><b>${im ? `La pointeuse, lue le ${h(C.fmtDate(C.jourDeLInstant(im.le)))} à ${h(new Date(im.le).toTimeString().slice(0, 5).replace(':', ' h '))} : ${pl(im.rattaches, 'badge')}` : `${h(Q.map(q => q.nom).join(', '))} : à la pointeuse`}</b><span>${im ? `Chaque badge va au salarié qui a ce n° de badge sur sa fiche ; les congés et absences saisis se posent d'eux-mêmes. Tu peux aussi pointer à la main, case par case.` : `Importe le fichier de la pointeuse : chaque badge va au salarié qui a ce n° sur sa fiche, et SkanFact dit ce qui manque.`}</span></span><button type="button" class="btn btn-sm" id="pt-import">${im ? 'Importer à nouveau…' : 'Importer la pointeuse…'}</button></div>
`;
    }
    function lierPointeuse(y, m, apres) {
      if ($('#pt-import')) $('#pt-import').onclick = () => importBadgesFenetre(apres);
      $$('[data-an-sortie]').forEach(b => b.onclick = () => {
        const e = employeeById(b.dataset.anSortie); if (!e || !peutPointerLe(`${y}-${String(m).padStart(2, '0')}-01`)) return;
        const avant = JSON.stringify(data.timesheets || []);
        if (!C.poserSortie(data, e, y, m, Number(b.dataset.j), b.dataset.h)) return;
        save(); apres();
        toastUndo(`${e.name} : sortie du ${String(b.dataset.j).padStart(2, '0')}/${String(m).padStart(2, '0')} mise à ${b.dataset.h}`, () => { data.timesheets = JSON.parse(avant); save(); apres(); });
      });
      $$('[data-an-entree]').forEach(b => b.onclick = () => {
        const e = employeeById(b.dataset.anEntree); if (!e || !peutPointerLe(`${y}-${String(m).padStart(2, '0')}-01`)) return;
        const avant = JSON.stringify(data.timesheets || []);
        if (!C.poserEntree(data, e, y, m, Number(b.dataset.j), b.dataset.h)) return;
        save(); apres();
        toastUndo(`${e.name} : entrée du ${String(b.dataset.j).padStart(2, '0')}/${String(m).padStart(2, '0')} mise à ${b.dataset.h}`, () => { data.timesheets = JSON.parse(avant); save(); apres(); });
      });
      $$('[data-an-case]').forEach(b => b.onclick = () => { const e = employeeById(b.dataset.anCase); if (e) caseFenetre(e, y, m, Number(b.dataset.j), apres); });
      $$('[data-an-sans]').forEach(b => b.onclick = () => { const e = employeeById(b.dataset.anSans); if (e) sansBadgeFenetre(e, y, m, b.dataset.j.split(',').map(Number), apres); });
    }
    // (maquette O26) Des jours sans badge ni justificatif : sans solde ou congé payé, ce que chacun fait sur son bulletin.
    function sansBadgeFenetre(e, y, m, jours, apres) {
      const n = jours.length, auT = auTempsLe(e, y, m), stS = C.payrollSettings(data);
      const bal = (() => { try { return C.leaveBalance(data, e.id, y); } catch (_) { return null; } })(), reste = bal ? Number(bal.remaining) || 0 : null;
      const dits = jours.map(d => `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`).join(', ').replace(/, ([^,]*)$/, ' et $1');
      modal(`<h2>${h(e.name)} · ${h(dits)}</h2>
        <p class="sous-f">aucun badge, aucun justificatif : choisis ce que ${n > 1 ? 'ces jours deviennent' : 'ce jour devient'} ; c'est ce que son bulletin dira</p>
        <form id="sb"><div class="pa-choix pc-choix">
          <label class="pa-choix-l"><input type="radio" name="code" value="A" checked> <span><b>Absence sans solde</b><small>${absenceCoute(e, y, m, n)} (${pl(n, 'jour')})</small></span></label>
          <label class="pa-choix-l"><input type="radio" name="code" value="C"> <span><b>Congé payé</b><small>${auT ? `sa journée compte${n >= 2 ? ' à chaque fois' : ''}` : 'son salaire ne bouge pas'}${reste != null ? ` · il lui reste ${pct(reste)} jour${reste > 1 ? 's' : ''}, ${pct(Math.max(0, reste - n))} après` : ''}</small></span></label>
          <label class="pa-choix-l"><input type="radio" name="code" value="M"> <span><b>Malade</b><small>${auT && !stS.maladieAuTemps ? `pas payé${sPl(n)}, ` : ''}un certificat à joindre ; la CNAM indemnise (À VÉRIFIER\u2060)</small></span></label>
          <label class="pa-choix-l"><input type="radio" name="code" value="P"> <span><b>Il était là</b><small>la pointeuse l'a manqué : présent, payé normalement</small></span></label>
        </div></form>
        ${reste != null && reste < n ? `<p class="small warn-text">Son solde ne couvre pas ${pl(n, 'jour')} de congé : le reste serait une absence sans solde.</p>` : ''}
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="sb-ok">${lfIc('coche', 15, 2.4)} Noter</button></div>`, (root, fermer) => {
        $('#sb-ok', root).onclick = () => {
          const code = (formValues($('#sb', root)).code) || 'A';
          if (!peutPointerLe(`${y}-${String(m).padStart(2, '0')}-${String(jours[jours.length - 1]).padStart(2, '0')}`)) return;
          if (refusJoursValides(jours.map(d => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`))) return;
          const avant = JSON.stringify(data.timesheets || []);
          let k = 0;
          jours.forEach(d => { if (code === 'P') { const t = C.pointageEnregistre(data, e.id, y, m); if (t) { t.jours = t.jours || {}; t.jours[String(d)] = 'P'; k++; } } else if (C.poserPointage(data, e, y, m, d, code)) k++; });
          save(); fermer(); apres();
          toastUndo(`${e.name} : ${pl(k, 'jour')} « ${C.libellePointage(code).toLowerCase()} »`, () => { data.timesheets = JSON.parse(avant); save(); apres(); });
        };
      });
    }
    // (1.257.0) « Pointer une case » (maquette O20) : un clic sur une case de la grille ouvre ce que chaque choix fait,
    // sur la grille ET sur son bulletin (un jour sans solde se chiffre, un congé dit le solde qui reste), avec le retard du
    // jour et « Au » pour noter plusieurs jours d'un coup. Les lettres au clavier posent toujours le code sans fenêtre.
    function caseFenetre(e, y, m, jour, apres, opt = {}) {
      const st = C.payrollSettings(data), p = C.pointageDuMois(data, e, y, m), j = p.jours.find(x => x.jour === Number(jour));
      if (!j || j.code === '-') return;
      if (!peutPointerLe(j.iso)) return; // (1.258.0) une journée validée refuse avant d'ouvrir la fenêtre
      const iso = j.iso, auT = auTempsLe(e, y, m), heure = !!auT && auT.payeAu === 'heure', pv = C.prevuDuJour(data, e, iso, st), pose = pv.source === 'pose' || pv.source === 'rythme';
      // (1.390.426) À l'heure : les heures tapées sur ce jour, et celles qu'il compterait sans elles.
      const tC = C.pointageEnregistre(data, e.id, y, m), hTapees = tC && tC.heures && tC.heures[String(jour)] !== undefined ? tC.heures[String(jour)] : '', hJour = heuresPrevues(e, iso), hAbs = heure ? hJour : null;
      const ferieNon = !!auT && (st.feries || []).some(f => f && f.date === iso && f.paye === false);
      const bal = (() => { try { return C.leaveBalance(data, e.id, y); } catch (_) { return null; } })();
      const reste = bal ? Number(bal.remaining) || 0 : null;
      const jourDit = `${JOURS_SEM[j.wd]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
      const planning = h(prevuDit(e, iso, ' : ')) || (j.repos ? 'son jour de repos' : 'selon ses jours de travail');
      const choix = j.repos
        ? [['R', 'Repos', 'son jour de repos de la semaine'], ['P', 'Présent', auT ? 'travaillé : sa journée compte, sauf si ses heures sont notées en heures sup' : 'travaillé : ses heures se notent en heures sup, dans la colonne « HS » de la grille']]
        : [['P', 'Présent', pose ? 'ses horaires de ce jour-là' : pv.blocs.some(b => b.plages.length) ? 'ses horaires d\'équipe' : 'payé normalement'],
          ['A', 'Absent, sans solde', absenceCoute(e, y, m, 1, hAbs)],
          ['D', 'Demi-journée', absenceCoute(e, y, m, 0.5, hAbs && hAbs / 2)],
          ['C', 'Congé payé', `${auT ? 'sa journée compte' : 'son salaire ne bouge pas'}${reste != null ? ` · il lui reste ${pct(reste)} jour${reste > 1 ? 's' : ''}` : ''}`],
          ['M', 'Malade', `${auT && !st.maladieAuTemps ? 'pas payé, ' : ''}certificat à joindre ; la CNAM indemnise (À VÉRIFIER\u2060)`],
          ['F', 'Jour férié', `${ferieNon ? 'pas payé' : 'payé'}${j.ferie ? ` · ${h(j.ferie)}` : ''} ; la liste des fériés : À VÉRIFIER\u2060`]];
      modal(`<h2>${h(e.name)} · ${h(jourDit)}</h2>
        <p class="sous-f">planning : ${planning} · ce que tu choisis se voit dans la grille et sur son bulletin</p>
        <form id="pc">
          <div class="pa-choix pc-choix">${choix.map(([c, t, d]) => `<label class="pa-choix-l"><input type="radio" name="code" value="${c}" ${(opt.code && choix.some(x => x[0] === opt.code) ? opt.code : j.code) === c ? 'checked' : ''}> <span><b>${t}</b><small>${d}</small></span></label>`).join('')}</div>
          <div class="grid-2 pc-g">
            <label class="field" id="pc-retard-l">${lbl('Retard')}<small class="muted pc-aide">${heure ? 'en minutes ; elles ne sont pas payées' : st.retenirRetards ? 'en minutes ; retenu sur son salaire (ton réglage)' : 'en minutes ; noté, il ne se retient pas (réglage : À VÉRIFIER\u2060)'}</small><input type="number" class="num" name="retard" min="0" max="600" step="5" value="${j.retard || ''}" placeholder="0"></label>
            <div>${dateFieldHtml(`Au <small class="muted pc-aide">pour une semaine de congé, d'un coup</small>`, 'au', '', { placeholder: 'un seul jour' })}</div>
            ${heure ? `<label class="field" id="pc-heures-l">${lbl('Heures travaillées')}<small class="muted pc-aide">vide : ${pct(hJour)} h, selon ses horaires ; les heures sup se notent à part</small><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" name="heures" value="${h(frChiffre(hTapees))}" placeholder="${h(frChiffre(hJour))}"></label>` : ''}
          </div>
        </form>
        <p class="small muted" id="pc-dit" role="status" aria-live="polite"></p>
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="pc-ok">${lfIc('coche', 15, 2.4)} Noter</button></div>`, (root, fermer) => {
        const lire = () => { const v = formValues($('#pc', root)); return { code: v.code || j.code, retard: Number(v.retard) || 0, au: v.au && v.au > iso ? v.au : '', heures: v.heures }; };
        const maj = () => {
          const o = lire();
          $('#pc-retard-l', root).style.visibility = o.code === 'P' && !o.au ? '' : 'hidden';
          if (heure) $('#pc-heures-l', root).style.visibility = (o.code === 'P' || o.code === 'D') && !o.au ? '' : 'hidden';
          $('#pc-dit', root).textContent = o.au ? `Du ${C.fmtDate(iso)} au ${C.fmtDate(o.au)} : les jours de travail seulement, les jours de repos restent du repos.` : '';
        };
        $('#pc', root).addEventListener('input', maj); $('#pc', root).addEventListener('change', maj); maj();
        if (opt.focus === 'retard') { const r = $('#pc [name=retard]', root); if (r) { r.focus(); r.select(); } }
        $('#pc-ok', root).onclick = () => {
          const o = lire(), fin = o.au || iso;
          if (!peutPointerLe(fin)) return;
          const tapeH = heure && (o.code === 'P' || o.code === 'D') && !o.au;
          if (tapeH && o.heures !== '' && !(o.heures >= 0 && o.heures <= 24)) return refus($('#pc [name=heures]', root), 'Les heures d\'une journée se tapent en chiffres, de 0 à 24 : 8, ou 7,5.');
          { const L = []; for (let d = iso; d <= fin && L.length < 400; d = C.addDays(d, 1)) L.push(d); if (refusJoursValides(L)) return; }
          const avant = JSON.stringify(data.timesheets || []);
          let n = 0;
          for (let d = iso; d <= fin && n < 400; d = C.addDays(d, 1)) {
            const yy = Number(d.slice(0, 4)), mm = Number(d.slice(5, 7)), dd = Number(d.slice(8, 10));
            const jj = C.pointageDuMois(data, e, yy, mm).jours.find(x => x.jour === dd);
            if (!jj || jj.code === '-' || (d !== iso && jj.repos)) continue;
            if (C.poserPointage(data, e, yy, mm, dd, o.code)) { n++; if (o.code !== 'P') C.poserHeuresSupDuJour(data, e, yy, mm, dd, 0, 0); }
            if (d === iso) C.poserRetard(data, e, yy, mm, dd, o.code === 'P' && !o.au ? o.retard : 0);
            if (d === iso && tapeH) C.poserHeures(data, e, yy, mm, dd, o.heures);
          }
          if (!n) { toast(j.repos ? `Le ${jourDit} est un jour de repos : il se pointe « Repos », ou « Présent » s'il a été travaillé.` : 'Rien à noter sur ces jours.', true); return; }
          save(); fermer(); apres();
          const lib = C.libellePointage(o.code).toLowerCase();
          toastUndo(`${e.name} : ${n > 1 ? `${pl(n, 'jour')} « ${lib} »` : `${jourDit}, ${lib}`}${o.code === 'P' && o.retard && !o.au ? `, ${o.retard} min de retard` : ''}`, () => { data.timesheets = JSON.parse(avant); save(); apres(); });
        };
      });
    }
    // « Par salarié » : son mois en calendrier (recette du 02/11 : une liste de 30 menus déroulants « ne donne pas envie »).
    // Une case par jour, sa couleur dit le code ; on choisit un jour (clic, ou les flèches), et la barre dessous le change
    // d'un clic ou d'une lettre. D'où vient chaque code (le calendrier, un congé saisi, un pointage) se lit sous la case.
    function drawPtSalarie(garderFocus) {
      const y = Number(s.ptY), m = Number(s.ptM), mois = MONTHS_LONG[m - 1];
      const premier = `${y}-${String(m).padStart(2, '0')}-01`, dernier = C.addDays(premier, C.daysInMonth(y, m) - 1);
      const emps = data.employees.filter(e => (!e.hireDate || e.hireDate <= dernier) && (!e.endDate || e.endDate >= premier)).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
      if (!emps.length) { $('#p-body').innerHTML = `<div class="empty">Aucun salarié en poste en ${h(mois)} ${y}.</div>`; return; }
      if (!emps.some(e => e.id === s.ptSal)) s.ptSal = emps[0].id;
      const k = emps.findIndex(x => x.id === s.ptSal), e = emps[k], p = C.pointageDuMois(data, e, y, m), st = C.payrollSettings(data);
      const SOURCE = { calendrier: 'selon ses jours de travail', conge: 'un congé ou une absence saisis', pointe: 'pointé à la main' };
      const SOURCE_C = { conge: 'saisi', pointe: 'pointé' };
      const auj = C.today();
      if (!p.jours.some(j => j.jour === s.ptJour)) s.ptJour = auj.slice(0, 7) === premier.slice(0, 7) ? Number(auj.slice(8, 10)) : 1;
      const sel = p.jours.find(j => j.jour === s.ptJour) || p.jours[0];
      // (1.257.0) Les heures sup que le bulletin paiera : celles des majorations réglées (heuresSupDuMois), pas une autre.
      const hsL = C.heuresSupDuMois(data, e, y, m).map(b => [b.hs, b.heures]);
      const hsTot = hsL.reduce((a, [, v]) => a + Number(v || 0), 0);
      const conges = p.jours.filter(j => j.code === 'C' || j.code === 'M').length;
      // (1.390.426) Payé au temps : ses jours ou ses heures ; à l'heure, celles d'un jour se tapent au-dessus du calendrier.
      const cp = comptePaye(e, y, m, p), heure = cp.u === 'h', malNon = cp.t ? cp.t.detail.maladieNonPayee : 0;
      const tH = ((C.pointageEnregistre(data, e.id, y, m) || {}).heures) || {}, hDe = j => (tH[String(j.jour)] !== undefined ? Number(tH[String(j.jour)]) || 0 : null);
      const peutHeures = j => (j.code === 'P' || j.code === 'D') && !(j.repos && C.heuresSupDuJour(data, e, y, m, j.jour));
      const hSel = heure && peutHeures(sel) ? C.tempsPaye(data, auTempsLe(e, y, m), y, m, { ...p, jours: [sel] }).heures : 0;
      const decal = (p.jours[0].wd + 6) % 7; // lundi en premier
      const court = c => ({ P: '', D: '½ journée', A: 'Absent', C: 'Congé', M: 'Maladie', F: 'Férié', R: 'Repos', '-': 'hors contrat' })[c] || c;
      const nomJour = j => `${JOURS_SEM[j.wd]} ${j.jour} ${mois}`;
      const tuile = (t, v, d, cls = '') => `<div class="pa-tuile${cls}"><span class="t">${t}</span><b class="m">${v}</b><span class="s">${d}</span></div>`;
      const codesDe = j => j.code === '-' ? [] : (j.repos ? C.CODES_REPOS : C.CODES_POINTAGE.map(x => x[0]).filter(c => c !== 'R'));
      $('#p-body').innerHTML = `<section class="pa-carte" id="pt-sal">
          <div class="pt-sal-tete">
            <div class="pt-sal-qui"><button type="button" class="pt-nav-b" id="pt-sal-prec" aria-label="Salarié précédent${k > 0 ? ` : ${h(emps[k - 1].name)}` : ''}" ${k > 0 ? '' : 'disabled'}>${ICONE_CHEVRON}</button>
              ${avPaie(e)}<span class="pt-sal-sel"><select id="pt-sal-e" aria-label="Le salarié">${emps.map(x => `<option value="${h(x.id)}" ${x.id === e.id ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select><small>${h(e.position || 'poste à préciser')} · ${k + 1} sur ${emps.length}</small></span>
              <button type="button" class="pt-nav-b pt-nav-s" id="pt-sal-suiv" aria-label="Salarié suivant${k < emps.length - 1 ? ` : ${h(emps[k + 1].name)}` : ''}" ${k < emps.length - 1 ? '' : 'disabled'}>${ICONE_CHEVRON}</button></div>
            <button type="button" class="btn btn-sm" id="pt-sal-periode">${lfIc('echeance', 14)} Noter une période…</button></div>
          <div class="pa-tuiles pt-sal-chiffres" id="pt-sal-tot">
            ${tuile(heure ? 'Heures payées' : 'Jours payés', cp.t ? pct(cp.n) : `${pct(p.payes)} <small>sur ${pct(p.total)}</small>`, cp.t ? `${tauxDit(auTempsLe(e, y, m))} : ${C.money(C.brutAuTemps(cp.t.taux, cp.n), company().currency)}` : 'ce que reprendra le bulletin')}
            ${tuile(heure ? 'Jours non payés' : 'Non payés', pct(cp.non), cp.non ? (malNon || (cp.t && cp.t.detail.feriesNonPayes) ? 'absences, maladie, fériés' : 'absences et demi-journées') : 'aucune absence non payée', cp.non ? ' pt-t-alerte' : '')}
            ${tuile('Congés et maladie', String(conges), conges ? (malNon ? `dont ${pl(malNon, 'jour')} de maladie pas payé${sPl(malNon)}` : `${pl(conges, 'jour')} payé${conges > 1 ? 's' : ''}`) : 'aucun ce mois')}
            ${tuile('Heures sup', hsTot ? `${pct(hsTot)} h` : '0', hsTot ? hsL.map(([x, v]) => `${pct(v)} h à +${pct(x)} %`).join(', ') : 'elles se notent dans la grille du mois')}
          </div>
          <div class="pt-edit" id="pt-sal-edit" aria-live="polite">
            <div class="pt-edit-t"><b>${h(nomJour(sel).charAt(0).toUpperCase() + nomJour(sel).slice(1))}</b><span class="mu">${sel.code === '-' ? 'hors contrat : avant son entrée ou après sa sortie, rien ne se pointe' : `${h(C.libellePointage(sel.code))} · ${h(SOURCE[sel.source] || '')}${sel.repos ? ' · jour de repos' : ''}`}</span></div>
            ${codesDe(sel).length ? `<div class="pt-seg" role="group" aria-label="Ce jour-là">${codesDe(sel).map(c => `<button type="button" data-ptc="${c}" aria-pressed="${c === sel.code}" title="Touche ${c}">${h(C.libellePointage(c))}<kbd>${c}</kbd></button>`).join('')}</div>` : ''}
            ${heure ? `<label class="ptj-in pt-sal-h">Heures travaillées <input type="text" inputmode="decimal" data-montant autocomplete="off" class="num ptj-num" id="pt-sal-h" value="${hDe(sel) != null && peutHeures(sel) ? h(frChiffre(hDe(sel))) : ''}" placeholder="${peutHeures(sel) ? h(frChiffre(hSel)) : '—'}" ${peutHeures(sel) && !ptVerrouille(ymPt(y, m)) ? '' : 'disabled'}><span class="mu">Entrée passe au jour de travail suivant ; vide : les heures de son horaire</span></label>` : ''}
          </div>
          <div class="pt-cal" id="pt-sal-t" role="grid" aria-label="${h(e.name)}, ${h(mois)} ${y}">
            ${['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map(x => `<span class="pt-cal-h" role="columnheader">${x}</span>`).join('')}
            ${'<span class="pt-cal-v" aria-hidden="true"></span>'.repeat(decal)}
            ${p.jours.map(j => `<button type="button" role="gridcell" class="pt-jour pt-k-${j.code === '-' ? 'hors' : j.code}${j.repos ? ' pt-jour-repos' : ''}${`${premier.slice(0, 8)}${String(j.jour).padStart(2, '0')}` === auj ? ' pt-jour-auj' : ''}" data-ptj="${j.jour}" aria-selected="${j.jour === sel.jour}" tabindex="${j.jour === sel.jour ? 0 : -1}" aria-label="${h(nomJour(j))} : ${h(C.libellePointage(j.code))}${j.code !== '-' && SOURCE[j.source] ? `, ${h(SOURCE[j.source])}` : ''}"><span class="n">${j.jour}</span><span class="c">${heure && peutHeures(j) && hDe(j) != null ? `${h(pct(hDe(j)))} h` : j.code === 'P' || (j.code === 'R' && j.source !== 'pointe') ? '' : h(court(j.code))}</span>${SOURCE_C[j.source] && j.code !== '-' ? `<small>${SOURCE_C[j.source]}</small>` : ''}</button>`).join('')}
          </div>
          <p class="small muted pa-note"><span class="touche-ecrite">Les flèches passent d'un jour à l'autre, une lettre pose son code (P, D, A, C, M, F). </span>${p.jours.some(j => ['pose', 'rythme', 'aPoser'].includes(C.prevuDuJour(data, e, j.iso, st).source)) ? 'Ses jours de travail se posent dans « La semaine »' : `Ses jours de travail : ${h([1, 2, 3, 4, 5, 6, 0].filter(i => !C.joursReposDe(st, e, dernier).includes(i)).map(i => JOURS_SEM[i]).join(', '))}${C.equipeDe(st, e, dernier) ? ` (${h(C.equipeDe(st, e, dernier).nom)})` : ''}`} ; un mois complet compte ${pct(Number(st.workedDays) || 26)} jours payés.</p></section>
        ${ptSemaineHtml(e, y, m, sel.jour, p)}`;
      const aller = id => { s.ptSal = id; drawPtSalarie(); };
      $('#pt-sal-e').onchange = ev => aller(ev.target.value);
      $('#pt-sal-prec').onclick = () => { if (k > 0) aller(emps[k - 1].id); };
      $('#pt-sal-suiv').onclick = () => { if (k < emps.length - 1) aller(emps[k + 1].id); };
      $('#pt-sal-periode').onclick = () => ptPeriodeFenetre(e.id, () => drawPtSalarie(), jourDuMoisRegarde(y, m));
      const choisir = (n, focus) => { s.ptJour = n; drawPtSalarie(focus); };
      const poser = code => {
        if (!codesDe(sel).includes(code) || code === sel.code) return;
        if (!peutPointerLe(dernier) || !peutPointerLe(`${ymPt(y, m)}-${String(sel.jour).padStart(2, '0')}`)) return;
        const avant = JSON.stringify(data.timesheets || []);
        if (!C.poserPointage(data, e, y, m, sel.jour, code)) return;
        save(); drawPtSalarie('jour');
        toastUndo(`${e.name}, ${nomJour(sel)} : ${C.libellePointage(code).toLowerCase()}`, () => { data.timesheets = JSON.parse(avant); save(); drawPtSalarie(); });
      };
      $$('#pt-sal-t [data-ptj]').forEach(b => {
        b.onclick = () => choisir(Number(b.dataset.ptj), 'jour');
        b.onkeydown = ev => {
          const pas = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
          if (pas) { ev.preventDefault(); const n = Math.min(p.jours.length, Math.max(1, sel.jour + pas)); if (n !== sel.jour) choisir(n, 'jour'); return; }
          if (ev.key === 'Home' || ev.key === 'End') { ev.preventDefault(); choisir(ev.key === 'Home' ? 1 : p.jours.length, 'jour'); return; }
          const c = ev.key.length === 1 ? ev.key.toUpperCase() : '';
          if (c && !ev.ctrlKey && !ev.metaKey && !ev.altKey && codesDe(sel).includes(c)) { ev.preventDefault(); poser(c); }
        };
      });
      $$('#pt-sal-edit [data-ptc]').forEach(b => b.onclick = () => poser(b.dataset.ptc));
      { const c = $('#pt-sal-h');
        if (c) {
          let suite = false;
          const garder = () => {
            const v = c.value.trim(), avantV = hDe(sel);
            if (v !== '' && !(nombreFr(v) >= 0 && nombreFr(v) <= 24)) { refus(c, 'Les heures d\'une journée se tapent en chiffres, de 0 à 24 : 8, ou 7,5.'); return false; }
            if ((v === '' ? null : C.round3(lireMontant(v))) === avantV) return true;
            if (!peutPointerLe(`${ymPt(y, m)}-${String(sel.jour).padStart(2, '0')}`)) return false;
            const avant = JSON.stringify(data.timesheets || []);
            if (!C.poserHeures(data, e, y, m, sel.jour, v === '' ? '' : lireMontant(v))) return false;
            save();
            toastUndo(`${e.name}, ${nomJour(sel)} : ${v === '' ? 'les heures de son horaire' : `${pct(lireMontant(v))} ${uniteT('heure', lireMontant(v))}`}`, () => { data.timesheets = JSON.parse(avant); save(); drawPtSalarie(); });
            return true;
          };
          c.onkeydown = ev => { if (ev.key !== 'Enter') return; ev.preventDefault(); suite = true; if (!garder()) { suite = false; return; } const k2 = p.jours.find(x => x.jour > sel.jour && peutHeures(x) && !x.repos); choisir(k2 ? k2.jour : sel.jour, 'heures'); };
          c.onchange = () => { if (!suite && garder()) setTimeout(() => { if ($('#pt-sal-h') === c) drawPtSalarie(document.activeElement === c ? 'heures' : ''); }, 0); };
          if (garderFocus === 'heures' && !c.disabled) { c.focus(); c.select(); }
        } }
      if (garderFocus === 'jour') { const c = $(`#pt-sal-t [data-ptj="${s.ptJour}"]`); if (c) c.focus(); }
      lierSemaine(e, y, m, () => drawPtSalarie());
      majTeteDuMois();
    }
    // (1.257.0) « La semaine de Mourad, heure par heure » (maquette) : lue sur ses badges, la semaine du jour choisi —
    // l'arrivée, le départ, le temps passé, ce qui va au bulletin (au-delà du planning, un retard). Les heures sup des
    // badges se reprennent dans la grille d'un geste : jamais d'elles-mêmes (la main gagne).
    const hDit = mn => mn == null ? '—' : mn < 60 ? `${mn} min` : `${Math.floor(mn / 60)} h${mn % 60 ? ` ${String(mn % 60).padStart(2, '0')}` : ''}`;
    function ptSemaineHtml(e, y, m, jour, p) {
      if (!p.jours.some(j => j.badge)) return '';
      const st = C.payrollSettings(data), j0 = p.jours.find(j => j.jour === jour) || p.jours[0];
      const lundi = j0.jour - ((j0.wd + 6) % 7), J = p.jours.filter(j => j.jour >= lundi && j.jour < lundi + 7), q = C.equipeDe(st, e, J[0].iso), auPlanning = J.some(j => ['pose', 'rythme', 'aPoser'].includes(C.prevuDuJour(data, e, j.iso, st).source));
      const L = J.map(j => ({ j, b: C.journeeBadges(data, e, j.iso) }));
      const tot = L.reduce((a, x) => a + ((x.b && x.b.travaille) || 0), 0), hs = L.reduce((a, x) => a + ((x.b && x.b.auDela) || 0), 0);
      const mois = p.jours.map(j => C.journeeBadges(data, e, j.iso)).filter(Boolean).reduce((a, b) => a + (b.auDela || 0), 0);
      const maj = C.majorationsHs(st)[0];
      const dejaHs = Number((p.hs || {})[String(maj)]) || 0, viseHs = C.round3(mois / 60);
      const jj = j => `${['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][j.wd]} ${String(j.jour).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
      const auBul = ({ j, b }) => j.repos ? '<span class="mu">repos</span>' : j.code !== 'P' ? `<span class="statut">${h(C.libellePointage(j.code).toLowerCase())}</span>` : !b ? '<span class="statut alerte">aucun badge</span>'
        : [b.auDela ? `<span class="statut attire">+ ${hDit(b.auDela)}</span>` : '', b.retard ? `<span class="statut">retard ${b.retard} min, ${auTempsLe(e, y, m) && auTempsLe(e, y, m).payeAu === 'heure' ? 'pas payé' : st.retenirRetards ? 'retenu' : 'non retenu'}</span>` : '', b.sortieMain ? '<span class="mu">sortie posée à la main</span>' : ''].filter(Boolean).join(' ') || '<span class="mu">normal</span>';
      return `<section class="pa-carte" id="pt-sem"><div class="pa-carte-t"><b>${h(e.name)} · semaine du ${J[0].jour} au ${J[J.length - 1].jour} ${h(MONTHS_LONG[m - 1])}</b><span class="mu">${auPlanning ? 'planning : ses horaires de « La semaine »' : q && q.debut ? `planning : ${h(q.debut)} – ${h(q.fin)}, ${h(joursDitCourt(q.jours))}` : 'lue sur ses badges'}</span>
          <span class="pt-sem-nav"><button type="button" class="pt-nav-b" data-sem="${Math.max(1, lundi - 7)}" ${lundi > 1 ? '' : 'disabled'} aria-label="La semaine d'avant">${ICONE_CHEVRON}</button><button type="button" class="pt-nav-b pt-nav-s" data-sem="${lundi + 7}" ${lundi + 7 <= p.jours.length ? '' : 'disabled'} aria-label="La semaine d'après">${ICONE_CHEVRON}</button></span></div>
        <div class="pt-sem-c"><table class="mini pt-sem-t"><thead><tr><th>Jour</th><th>Arrivée</th><th>Départ</th><th class="r">Travaillé</th><th>Au bulletin</th></tr></thead><tbody>
          ${L.map(x => `<tr><td>${jj(x.j)}</td><td class="mono">${x.b ? h(x.b.arrivee) : '—'}</td><td class="mono">${x.b && x.b.depart ? h(x.b.depart) : '—'}</td><td class="r">${x.b ? hDit(x.b.travaille) : x.j.repos ? 'repos' : '—'}${x.b && x.b.plages.length > 1 ? `<small class="mu ptj-coupe">${badgesDits(x.b)}</small>` : ''}</td><td>${auBul(x)}</td></tr>`).join('')}
        </tbody><tfoot><tr><td colspan="3">La semaine</td><td class="r">${hDit(tot)}</td><td>${hs ? `${hDit(hs)} au-delà du planning` : 'rien au-delà du planning'}</td></tr></tfoot></table></div>
        <div class="pt-sem-pied"><span class="mu">Les heures sup se comptent après la fin du planning de son équipe, ${Number(st.hsArrondi) > 0 ? `arrondies à ${Number(st.hsArrondi)} min inférieures (ton réglage)` : 'à la minute (aucun arrondi n\'est réglé)'}  ; un retard se note${st.retenirRetards ? ' et se retient (ton réglage)' : ', il ne se retient pas'}. Ces règles : À VÉRIFIER\u2060 avec ton comptable.</span>
          ${mois ? (maj ? `<button type="button" class="btn btn-sm" id="pt-sem-hs" ${C.round3(dejaHs) === viseHs ? 'disabled' : ''}>${C.round3(dejaHs) === viseHs ? `${pct(viseHs)} h sup du mois déjà dans la grille` : `Mettre ses ${pct(viseHs)} h sup du mois dans la grille (+${pct(maj)} %)`}</button>` : '<span class="small warn-text">Ses badges donnent des heures sup : règle d\'abord leur majoration dans « Les horaires ».</span>') : ''}</div></section>`;
    }
    function lierSemaine(e, y, m, apres) {
      $$('#pt-sem [data-sem]').forEach(b => b.onclick = () => { s.ptJour = Number(b.dataset.sem); apres(); });
      if ($('#pt-sem-hs')) $('#pt-sem-hs').onclick = () => {
        if (!peutPointerLe(`${y}-${String(m).padStart(2, '0')}-01`)) return;
        const st = C.payrollSettings(data), maj = C.majorationsHs(st)[0], p = C.pointageDuMois(data, e, y, m);
        const mn = p.jours.map(j => C.journeeBadges(data, e, j.iso)).filter(Boolean).reduce((a, b) => a + (b.auDela || 0), 0);
        const avant = JSON.stringify(data.timesheets || []);
        C.poserHeuresSup(data, e, y, m, maj, C.round3(mn / 60)); save(); apres();
        toastUndo(`${e.name} : ${pct(C.round3(mn / 60))} h sup à +${pct(maj)} % dans la grille ${/^[aeiouyéè]/i.test(MONTHS_LONG[m - 1]) ? 'd\'' : 'de '}${MONTHS_LONG[m - 1]}`, () => { data.timesheets = JSON.parse(avant); save(); apres(); });
      };
    }
    // « Les horaires » : ce qui fait le pointage par défaut (les jours de travail, le mois complet, les heures du mois, les
    // majorations). (1.249.0) Ils se changent ICI (recette du 02/11 : le bandeau disait « Les horaires », la page ne
    // laissait rien changer et renvoyait aux Réglages) ; les Réglages de la paie lisent les mêmes cases. Rien n'est
    // inventé : une majoration vide ne paraît pas dans la grille. Les bulletins déjà établis ne bougent pas.
    // (1.257.0) Les jours d'une équipe, dits comme on les dit : « du lundi au samedi », « lundi, mercredi, vendredi ».
    const joursDit = L => {
      const o = [1, 2, 3, 4, 5, 6, 0].filter(i => (L || []).includes(i));
      if (!o.length) return '—';
      const idx = o.map(i => [1, 2, 3, 4, 5, 6, 0].indexOf(i)), suite = idx.every((v, k) => !k || v === idx[k - 1] + 1);
      return suite && o.length > 2 ? `du ${JOURS_SEM[o[0]]} au ${JOURS_SEM[o[o.length - 1]]}` : o.map(i => JOURS_SEM[i]).join(', ');
    };
    // Les fériés à date fixe du calendrier civil, proposés d'un geste (jamais posés d'eux-mêmes) : À VÉRIFIER chaque année.
    // Les fêtes religieuses changent de date chaque année : elles s'ajoutent une par une.
    const FERIES_FIXES = [['01-01', 'Jour de l\'an'], ['03-20', 'Fête de l\'Indépendance'], ['04-09', 'Journée des Martyrs'], ['05-01', 'Fête du Travail'],
      ['07-25', 'Fête de la République'], ['08-13', 'Fête de la Femme'], ['10-15', 'Fête de l\'Évacuation'], ['12-17', 'Fête de la Révolution']];
    function ptEquipesHtml(st) {
      const Q = C.equipesDe(st), an = Number(s.ptY) || Number(C.today().slice(0, 4)), eqAuj = e => (C.equipeDe(st, e, C.today()) || {}).id;
      const membres = q => data.employees.filter(e => e.active !== false && eqAuj(e) === q.id && !(e.endDate && e.endDate < C.today()));
      const av = e => `<span class="pa-av" style="--c:${h(C.couleurDe(e.name || ''))}" title="${h(e.name)}" aria-label="${h(e.name)}">${h(C.initialesDe(e.name || ''))}</span>`;
      const sansEq = data.employees.filter(e => e.active !== false && !(e.endDate && e.endDate < C.today()) && !Q.some(q => q.id === eqAuj(e)));
      // (1.390.457) Ses heures d'avant, quand elles ont changé : les jours d'avant les gardent.
      const avantDit = q => { const v = (q.avant || []).slice(-1)[0]; return v ? `<small class="muted" style="display:block">jusqu'au ${jjmm(v.jusqua)} : ${v.debut && v.fin ? `${h(v.debut)} – ${h(v.fin)}` : h(joursDitCourt(v.jours))}</small>` : ''; };
      const F = (st.feries || []).filter(f => f && String(f.date).startsWith(String(an))).sort((x, y) => x.date.localeCompare(y.date));
      const manquent = FERIES_FIXES.filter(([md]) => !F.some(f => f.date === `${an}-${md}`)).length;
      return `<section class="pa-carte" id="pt-eq"><div class="pa-carte-t"><b>Les horaires d'équipe</b><span class="mu">ils servent à compter les jours de repos, les heures sup et les retards</span><button type="button" class="btn btn-sm" id="pt-eq-add">${lfIc('croix', 14, 2.4)} Une équipe…</button></div>
          ${Q.length ? `<table class="list compact pa-liste pt-eq-t"><thead><tr><th>Équipe</th><th>Horaires</th><th>Jours</th><th>Qui</th><th>Elle pointe</th><th></th></tr></thead><tbody>
            ${Q.map(q => `<tr data-eq="${h(q.id)}"><td><b>${h(q.nom || 'Équipe')}</b>${Number(q.minimum) > 0 ? `<small class="muted" style="display:block">tient à ${Number(q.minimum)} au moins</small>` : ''}</td><td class="mono">${q.debut && q.fin ? `${h(q.debut)} – ${h(q.fin)}` : '<span class="muted">—</span>'}${q.debut && q.fin && Number(q.pause) > 0 ? `<small class="muted" style="display:block">pause ${hDit(Number(q.pause))}</small>` : ''}${avantDit(q)}</td><td>${q.auPlanning ? 'posés chaque semaine' : h(joursDit(q.jours))}</td><td><span class="pt-eq-qui">${membres(q).map(av).join('') || '<span class="muted">personne</span>'}</span></td><td>${q.pointe === 'pointeuse' ? 'la pointeuse' : 'à la main'}</td><td class="r"><button type="button" class="btn btn-sm" data-eq-mod="${h(q.id)}">Modifier</button></td></tr>`).join('')}
          </tbody></table>${sansEq.length ? `<p class="small muted pa-note">Sans équipe, les horaires de l'entreprise : ${sansEq.map(e => h(e.name)).join(', ')}.</p>` : ''}`
          : `<div class="empty pt-eq-vide"><b>Une seule équipe pour l'instant</b><span>Tout le monde suit les horaires de l'entreprise, ci-dessus. Le fournil la nuit, la boutique le matin ? Crée une équipe par horaire : chacun y trouve ses jours de repos, et ses heures sup et ses retards se comptent sur son planning.</span></div>`}
        </section>
        <section class="pa-carte" id="pt-hor"><div class="pa-carte-t"><b>Comment chaque équipe pointe</b><span class="mu">une pointeuse n'est pas obligatoire : sans elle, tu notes seulement ce qui change</span></div>
          <div class="pj">${(Q.length ? Q : [{ nom: 'Toute l\'entreprise', pointe: 'main' }]).map(q => `<div class="pj-l"><span><b>${h(q.nom || 'Équipe')}</b> · ${q.pointe === 'pointeuse' ? 'la pointeuse' : 'à la main'}<small class="mu" style="display:block">${q.pointe === 'pointeuse' ? 'ses badges s\'importent (chaque salarié est reconnu par son n° de badge) ; tu règles les anomalies' : 'présent par défaut ; le soir, « La journée » note ce qui change et se valide ; « Une absence sur plusieurs jours » fait le reste'}</small></span></div>`).join('')}</div></section>
        <section class="pa-carte" id="pt-fer"><div class="pa-carte-t"><b>Les jours fériés de ${an}</b><span class="mu">posés d'eux-mêmes dans la grille${payeAuTempsIci() ? '' : ', payés'} ; la liste des fériés chômés et payés : À VÉRIFIER\u2060 chaque année</span>${manquent ? `<button type="button" class="btn btn-sm" id="pt-fer-fixes">Proposer les ${manquent} fériés à date fixe</button>` : ''}</div>
          ${F.length ? `<table class="list compact pa-liste"><tbody>${F.map(f => `<tr><td class="nw">${h(JOURS_SEM[new Date(f.date + 'T00:00:00Z').getUTCDay()])} ${h(C.fmtDate(f.date))}</td><td>${h(f.nom || '')}</td>${payeAuTempsIci() ? `<td class="nw"><label class="check"><input type="checkbox" data-fer-p="${h(f.date)}" ${f.paye === false ? '' : 'checked'}> payé</label></td>` : ''}<td class="r"><button type="button" class="btn btn-sm btn-ghost" data-fer-x="${h(f.date)}" aria-label="Retirer le férié du ${h(C.fmtDate(f.date))}">Retirer</button></td></tr>`).join('')}</tbody></table>`
            : `<p class="small muted pa-note">Aucun férié n'est posé pour ${an} : rien ne s'invente. Propose ceux à date fixe, ou ajoute-les un par un ; les fêtes religieuses changent de date chaque année.</p>`}
          <form class="pt-fer-add" id="pt-fer-f">${dateFieldHtml(lbl('Un férié'), 'date', '', {})}<label class="field">${lbl('Son nom')}<input type="text" name="nom" maxlength="60" placeholder="Aïd el-Fitr"></label><button type="button" class="btn btn-sm" id="pt-fer-ok">Ajouter</button></form>
          <p class="small muted pa-note">${payeAuTempsIci() ? '« Payé » vaut pour ceux que tu paies à la journée ou à l\'heure : décoché, ce jour-là ne leur est pas payé s\'ils ne travaillent pas. Au mois, un férié ne retire rien. ' : ''}Un férié travaillé se paie avec sa majoration, s'il y en a une (À VÉRIFIER\u2060 : le Code du travail, ta convention).</p></section>`;
    }
    function lierEquipes(redessin) {
      const reglages = () => (data.payrollSettings = data.payrollSettings || {});
      const instant = instantEquipes, remettre = av => { remettreEquipes(av); save(true); redessin(); };
      if ($('#pt-eq-add')) $('#pt-eq-add').onclick = () => equipeFenetre(null, redessin);
      $$('[data-eq-mod]').forEach(b => b.onclick = () => equipeFenetre(C.equipesDe(C.payrollSettings(data)).find(q => q.id === b.dataset.eqMod), redessin));
      const an = Number(s.ptY) || Number(C.today().slice(0, 4));
      if ($('#pt-fer-fixes')) $('#pt-fer-fixes').onclick = () => {
        const av = instant(), L = (reglages().feries || []).slice();
        FERIES_FIXES.forEach(([md, nom]) => { if (!L.some(f => f.date === `${an}-${md}`)) L.push({ date: `${an}-${md}`, nom }); });
        reglages().feries = L.sort((x, y) => x.date.localeCompare(y.date)); save(true); redessin();
        toastUndo(`Les fériés à date fixe de ${an} posés : relis la liste (À VÉRIFIER\u2060)`, () => remettre(av));
      };
      $$('[data-fer-x]').forEach(b => b.onclick = () => {
        const av = instant(); reglages().feries = (reglages().feries || []).filter(f => f.date !== b.dataset.ferX); save(true); redessin();
        toastUndo(`Férié du ${C.fmtDate(b.dataset.ferX)} retiré`, () => remettre(av));
      });
      $$('[data-fer-p]').forEach(c => c.onchange = () => {
        const av = instant(), f0 = (reglages().feries || []).find(f => f.date === c.dataset.ferP); if (!f0) return;
        reglages().feries = reglages().feries.map(f => { if (f !== f0) return f; const { paye: _p, ...reste } = f; return c.checked ? reste : { ...reste, paye: false }; }); save(true);
        toastUndo(`${f0.nom || 'Le férié'} : ${c.checked ? 'payé' : 'pas payé'} à la journée et à l'heure ; les bulletins déjà établis ne changent pas`, () => remettre(av));
      });
      if ($('#pt-fer-ok')) $('#pt-fer-ok').onclick = () => {
        const v = formValues($('#pt-fer-f')), nom = String(v.nom || '').trim();
        if (!v.date) { toast('La date du férié manque.', true); const f = $('#pt-fer-f .d-txt'); if (f) f.focus(); return; }
        if (!nom) { toast('Le nom du férié manque : il se lit dans la grille.', true); $('#pt-fer-f [name=nom]').focus(); return; }
        const av = instant(), deja = (reglages().feries || []).find(f => f.date === v.date); reglages().feries = (reglages().feries || []).filter(f => f.date !== v.date).concat([{ ...(deja || {}), date: v.date, nom: nom.slice(0, 60) }]).sort((x, y) => x.date.localeCompare(y.date));
        save(true); redessin(); toastUndo(`${nom} : férié le ${C.fmtDate(v.date)}`, () => remettre(av));
      };
    }
    // Une équipe : son nom, ses horaires, ses jours, comment elle pointe, son minimum, qui en est.
    function equipeFenetre(q0, redessin) {
      const q = q0 || { id: C.uid(), nom: '', debut: '', fin: '', jours: [1, 2, 3, 4, 5, 6], pointe: 'main', minimum: 0 };
      const emps = data.employees.filter(e => e.active !== false && !(e.endDate && e.endDate < C.today())).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
      const Q = C.equipesDe(C.payrollSettings(data)), auj = C.today(), eqAuj = e => C.equipeDe(C.payrollSettings(data), e, auj);
      // Qui en est, et depuis (ou jusqu'à) quand s'il en change.
      const quandDit = e => { const la = eqAuj(e), L = (e.equipesDatees || []).slice(-1)[0], suite = L && L.des > auj ? L : null;
        return e.equipeId === q.id ? (suite ? `à partir du ${jjmm(suite.des)}` : '') : la && la.id === q.id && suite ? `jusqu'au ${jjmm(C.addDays(suite.des, -1))}` : la && la.id !== q.id && !la.retiree ? `aujourd'hui : ${la.nom}` : ''; };
      modal(`<h2>${q0 ? `L'équipe ${h(q.nom)}` : 'Une équipe'}</h2>
        <p class="sous-f">ses horaires font le pointage par défaut de ceux qui en sont : leurs jours de repos, leurs heures sup, leurs retards</p>
        <form id="eq" class="grid-2">
          <label class="field span-2 obligatoire">${lbl('Son nom', 'pay.equipeNom')}<input type="text" name="nom" maxlength="60" value="${h(q.nom || '')}" placeholder="Le fournil, la nuit"></label>
          <div class="span-2 eq-hr"><label class="field">${lbl('Elle commence à')}<input type="text" name="debut" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="03:00" value="${h(q.debut || '')}"></label>
          <label class="field">${lbl('Elle finit à')}<input type="text" name="fin" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="11:00" value="${h(q.fin || '')}"></label>
          <label class="field">${lbl('Pause pas comptée', 'pay.pause')}<select name="pause">${q.pause == null ? '<option value="" selected>à dire</option>' : ''}${[...new Set([0, 15, 30, 45, 60, 90, 120, Number(q.pause) || 0])].sort((x, y) => x - y).map(n => `<option value="${n}"${q.pause != null && n === Number(q.pause) ? ' selected' : ''}>${n ? hDit(n) : 'aucune'}</option>`).join('')}</select></label></div>
          <fieldset class="span-2 pt-h-jours"><legend>Ses jours de travail <span class="muted small">(les autres sont ses jours de repos)</span></legend>
            <div class="pt-h-js">${[1, 2, 3, 4, 5, 6, 0].map(i => `<button type="button" class="pt-h-j" data-eqj="${i}" aria-pressed="${(q.jours || []).includes(i)}">${JOURS_SEM[i].charAt(0).toUpperCase() + JOURS_SEM[i].slice(1)}</button>`).join('')}</div>
            <label class="pt-h-case eq-plan"><input type="checkbox" name="auPlanning" ${q.auPlanning ? 'checked' : ''}><span><b>Ses jours changent chaque semaine</b><small class="muted">on les pose dans « La semaine » : rien ne se compte d'avance, un jour où rien n'est posé est un repos</small></span></label></fieldset>
          <p class="span-2 small muted eq-dit" id="eq-dit" role="status" aria-live="polite"></p>
          ${/* (1.390.457) Un changement vaut à partir d'un jour : les jours d'avant gardent leurs heures, leurs retards et leurs nuits. */''}
          <div class="span-2 eq-des" id="eq-des">${dateFieldHtml(lbl('Ce que tu changes vaut à partir du', 'pay.equipeDes'), 'des', auj, {})}<label class="check"><input type="checkbox" name="toujours" ${C.pointageAServi(data) ? '' : 'checked'}> depuis toujours : je règle encore, ou je corrige une erreur</label></div>
          <div class="span-2 pa-choix eq-pointe"><label class="pa-choix-l"><input type="radio" name="pointe" value="main" ${q.pointe !== 'pointeuse' ? 'checked' : ''}> <span><b>À la main</b><small>présent par défaut, tu notes ce qui change</small></span></label><label class="pa-choix-l"><input type="radio" name="pointe" value="pointeuse" ${q.pointe === 'pointeuse' ? 'checked' : ''}> <span><b>À la pointeuse</b><small>ses badges s'importent, par n° de badge</small></span></label></div>
          <label class="field">${lbl('Elle tient à', 'pay.equipeMin')}<input type="number" class="num" name="minimum" min="0" max="50" step="1" value="${Number(q.minimum) > 0 ? Number(q.minimum) : ''}" placeholder="—"></label><span></span>
          <fieldset class="span-2 eq-qui"><legend>Qui en est</legend>${emps.map(e => { const note = quandDit(e); return `<label class="check"><input type="checkbox" name="m_${h(e.id)}" ${e.equipeId === q.id ? 'checked' : ''}> ${h(e.name)}${note ? ` <small class="muted">(${h(note)})</small>` : ''}</label>`; }).join('') || '<span class="muted small">Aucun salarié en poste.</span>'}</fieldset>
        </form>
        <div class="modal-actions">${q0 ? '<button type="button" class="btn btn-danger" id="eq-del" style="margin-inline-end:auto">Supprimer l\'équipe</button>' : ''}<button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" id="eq-ok">${lfIc('coche', 15, 2.4)} Enregistrer l'équipe</button></div>`, (root, fermer) => {
        const jours = () => $$('[data-eqj]', root).filter(b => b.getAttribute('aria-pressed') === 'true').map(b => Number(b.dataset.eqj));
        const hh = x => { const m = /^(\d{1,2})[:h.]?(\d{2})$/.exec(String(x || '').trim()); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : ''; };
        const memeListe = (A, B) => A.length === B.length && A.every(x => B.includes(x));
        const dire = () => {
          const v = formValues($('#eq', root)), J = jours();
          const dur = /^\d{1,2}:\d{2}$/.test(v.debut || '') && /^\d{1,2}:\d{2}$/.test(v.fin || '') ? (() => { const [a1, a2] = v.debut.split(':').map(Number), [b1, b2] = v.fin.split(':').map(Number); let m = (b1 * 60 + b2) - (a1 * 60 + a2); if (m <= 0) m += 1440; return Math.max(0, m - (Number(v.pause) || 0)); })() : 0;
          // La pause pas encore dite : à l'heure, on ne paie pas un déjeuner sans le savoir.
          const ph = v.pause === '' && dur ? emps.find(e => v[`m_${e.id}`] && e.payeAu === 'heure' && C.heuresDUnJour(C.payrollSettings(data), e) * 60 < dur) : null, sansPause = ph ? ` Dis sa pause : tant qu'elle manque, une journée payée à l'heure compte ${pct(C.heuresDUnJour(C.payrollSettings(data), ph))} h au plus.` : '';
          // Ce que devient un jour passé se lit avant d'enregistrer ; « depuis toujours » n'a pas de premier jour.
          const bouge = !memeListe(J, q.jours || []) || !!v.auPlanning !== !!q.auPlanning || hh(v.debut) !== (q.debut || '') || hh(v.fin) !== (q.fin || '') || v.pause !== (q.pause == null ? '' : String(q.pause));
          $('#eq-des', root).classList.toggle('en-attente', !!q0 && !bouge && !emps.some(e => !!v[`m_${e.id}`] !== (e.equipeId === q.id)));
          $('#eq-des .datefield', root).classList.toggle('en-attente', !!v.toujours);
          $('#eq .pt-h-js', root).classList.toggle('en-attente', !!v.auPlanning);
          const avantLe = q0 && !v.toujours && v.des && bouge ? ` Les jours d'avant le ${C.fmtDate(v.des)} gardent leurs horaires.` : '';
          $('#eq-dit', root).textContent = !J.length ? 'Choisis au moins un jour de travail.' : v.auPlanning ? `Ses jours se posent dans « La semaine ». Ceux d'ici ne servent plus qu'à compter un congé pris sur une semaine pas encore remplie.${avantLe}` : `${joursDit(J)}${dur ? ` · ${Math.floor(dur / 60)} h${dur % 60 ? ` ${String(dur % 60).padStart(2, '0')}` : ''} par jour, ${Math.round(dur * J.length / 6) / 10} h par semaine` : ''} ; repos : ${[0, 1, 2, 3, 4, 5, 6].filter(i => !J.includes(i)).map(i => JOURS_SEM[i]).join(', ') || 'aucun'}.${sansPause}${avantLe}`;
        };
        $$('[data-eqj]', root).forEach(b => b.onclick = () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); dire(); });
        $('#eq', root).oninput = $('#eq', root).onchange = dire; dire();
        const av = instantEquipes(), remettre = () => { remettreEquipes(av); save(true); redessin(); };
        // (1.390.457) Le jour à partir duquel vaut ce qu'on change ; vide, depuis toujours ; `null`, il manque ou son mois est déjà validé.
        const desDit = () => {
          const v = formValues($('#eq', root)); if (v.toujours) return '';
          const pb = !v.des ? 'Dis à partir de quel jour ça vaut.' : dateFigee(v.des); if (!pb) return v.des;
          toast(pb, true); const c = $('#eq-des .d-txt', root); if (c) { c.focus(); c.select(); }
          return null;
        };
        if ($('#eq-del', root)) $('#eq-del', root).onclick = () => {
          const des = desDit(); if (des === null) return;
          C.retirerEquipe(data, q.id, des);
          save(true); fermer(); redessin(); toastUndo(`L'équipe ${q.nom} est supprimée : ${des ? `à partir du ${jjmm(des)}, ` : ''}les siens suivent les horaires de l'entreprise`, remettre);
        };
        $('#eq-ok', root).onclick = () => {
          const v = formValues($('#eq', root)), J = jours(), nom = String(v.nom || '').trim();
          if (!nom) { toast('Le nom de l\'équipe manque.', true); $('#eq [name=nom]', root).focus(); return; }
          if (!J.length) { toast('Choisis au moins un jour de travail.', true); return; }
          for (const k of ['debut', 'fin']) { if (v[k] && !hh(v[k])) { toast('Une heure s\'écrit comme 03:00 ou 14:30.', true); $(`#eq [name=${k}]`, root).focus(); return; } v[k] = v[k] ? hh(v[k]) : ''; }
          if ((v.debut && !v.fin) || (!v.debut && v.fin)) { toast('Les horaires vont par deux : le début et la fin.', true); $(`#eq [name=${v.debut ? 'fin' : 'debut'}]`, root).focus(); return; }
          const des = desDit(); if (des === null) return;
          const neuf = { ...(q0 || {}), id: q.id, nom: nom.slice(0, 60), debut: v.debut || '', fin: v.fin || '', jours: memeListe(J, q.jours || []) ? q.jours : J, auPlanning: !!v.auPlanning, pointe: v.pointe === 'pointeuse' ? 'pointeuse' : 'main', minimum: Math.max(0, Math.round(Number(v.minimum) || 0)) };
          if (!neuf.auPlanning && !(q0 && q0.auPlanning !== undefined)) delete neuf.auPlanning;
          if (v.pause !== '') neuf.pause = Number(v.pause);
          const CHAMPS = ['debut', 'fin', 'pause', 'jours', 'auPlanning'], change = !q0 || CHAMPS.some(k => JSON.stringify(neuf[k] ?? '') !== JSON.stringify(q0[k] ?? '') && !(k === 'auPlanning' && !neuf[k] && !q0[k]));
          const nv = !change ? neuf : C.dater(q0, neuf, des, CHAMPS);
          data.payrollSettings = data.payrollSettings || {};
          const L = (data.payrollSettings.equipes || []).filter(x => x.id !== q.id); L.push(nv);
          data.payrollSettings.equipes = q0 ? (data.payrollSettings.equipes || []).map(x => x.id === q.id ? nv : x) : L;
          emps.forEach(e => { const x = employeeById(e.id), y = !!v[`m_${e.id}`]; if (x && y !== (x.equipeId === q.id)) C.changerEquipe(x, y ? q.id : '', des); });
          save(true); fermer(); redessin();
          const n = data.employees.filter(e => e.equipeId === q.id).length;
          toastUndo(`${nom} : ${n ? pl(n, 'salarié') : 'personne encore'}${nv.debut ? `, ${nv.debut} – ${nv.fin}` : ''}`, remettre);
        };
      });
    }
    function drawPtHoraires() {
      const st = C.payrollSettings(data), off = Array.isArray(st.offDays) ? st.offDays : [0];
      const val = k => (Number(st[k]) > 0 ? String(st[k]) : '');
      // (1.356.9) Un nombre à virgule (un pas qui n'est pas « 1 ») s'écrit en français : une case de texte, que `formValues` relit.
      const chiffre = attrs => !/\bstep="1"/.test(attrs);
      const champ = (k, t, aide, unite, attrs) => `<label class="field pt-h-f">${lbl(t)}<span class="pt-h-u"><input ${chiffre(attrs) ? 'type="text" inputmode="decimal" data-montant autocomplete="off"' : 'type="number"'} class="num" name="${k}" data-t="${h(t)}" value="${h(chiffre(attrs) ? frChiffre(val(k)) : val(k))}" ${chiffre(attrs) ? attrs.replace(/\s*\b(?:step|min|max)="[^"]*"/g, '') : attrs} placeholder="—"><span>${unite}</span></span><small class="muted">${aide}</small></label>`;
      $('#p-body').innerHTML = `<section class="pa-carte" id="pt-hor-r"><div class="pa-carte-t"><b>Les horaires de l'entreprise</b><span class="mu">ils font le pointage par défaut, les jours payés et le prix d'une heure sup</span><button type="button" class="btn btn-sm" id="pt-h-q">${lfIc('reglages', 14)} Régler en 4 questions…</button></div>
          <form id="pt-h" class="pt-h">
            <fieldset class="pt-h-jours"><legend>Les jours de travail <span class="muted small">(les autres sont des jours de repos)</span></legend>
              <div class="pt-h-js">${[1, 2, 3, 4, 5, 6, 0].map(i => `<button type="button" class="pt-h-j" data-jour="${i}" aria-pressed="${!off.includes(i)}">${JOURS_SEM[i].charAt(0).toUpperCase() + JOURS_SEM[i].slice(1)}</button>`).join('')}</div>
              <p class="small muted" id="pt-h-dit"></p>
              ${/* (1.390.457) Ceux qui n'ont pas d'équipe : leurs jours se posent dans « La semaine », ou suivent ceux-ci. Changés après
                   coup, ils valent à partir d'un jour ; une absence du 5 ne redevient pas un repos parce qu'on ferme le samedi en janvier. */''}
              <label class="pt-h-case eq-plan"><input type="checkbox" name="auPlanning" ${st.auPlanning ? 'checked' : ''}><span><b>Les jours changent chaque semaine</b><small class="muted">pour ceux qui n'ont pas d'équipe : on pose leurs jours dans « La semaine », rien ne se compte d'avance</small></span></label>
              <div class="eq-des" id="pt-h-des"${C.pointageAServi(data) ? '' : ' hidden'}>${dateFieldHtml(lbl('Si tu changes ces jours, à partir du', 'pay.equipeDes'), 'joursDes', C.today(), {})}<label class="check"><input type="checkbox" name="joursToujours" ${C.pointageAServi(data) ? '' : 'checked'}> depuis toujours : je corrige une erreur</label></div></fieldset>
            <div class="pt-h-g pt-h-g3">
              ${champ('workedDays', 'Un mois complet', 'le salaire d\'un mois entier, sans absence', 'jours payés', 'min="1" max="31" step="0.5"')}
              ${champ('heuresMois', 'Heures d\'un mois complet', 'le prix d\'une heure sup se calcule sur elles', 'h', 'min="1" max="400" step="0.01"')}
              ${champ('retardMinimum', 'Un retard compte dès', `vide : dès la première minute ; ${st.retenirRetards ? 'retenu sur le salaire (la case ci-dessous)' : 'il se note, il ne se retient pas du salaire'}`, 'min', 'min="0" max="120" step="1"')}
              ${champ('hsArrondi', 'Heures sup des badges, arrondies à', 'vide : à la minute ; sinon au pas inférieur (15 : au quart d\'heure)', 'min', 'min="0" max="60" step="1"')}
            </div>
            <label class="pt-h-case" id="pt-h-ret"><input type="checkbox" name="retenirRetards" ${st.retenirRetards ? 'checked' : ''}><span><b>Retenir les retards sur le salaire</b><small class="muted">les minutes de retard du mois, au prix d'une heure de sa fiche (son brut divisé par les heures d'un mois complet), en une ligne du bulletin : le brut baisse, la CNSS et l'impôt suivent. Éteint : le retard se note, rien ne se retient. À VÉRIFIER\u2060 : ce qui peut se retenir, avec ton comptable.</small></span></label>
            ${payeAuTempsIci() ? `<label class="pt-h-case" id="pt-h-mal"><input type="checkbox" name="maladieAuTemps" ${st.maladieAuTemps ? 'checked' : ''}><span><b>Payer les jours de maladie à la journée et à l'heure</b><small class="muted">pour ceux que tu ne paies pas au mois. Éteint : un jour malade ne leur est pas payé, la CNAM les indemnise. Au mois, rien ne change. À VÉRIFIER\u2060 : ta convention collective.</small></span></label>` : ''}
            <fieldset class="pt-h-maj"><legend>Les majorations des heures sup <span class="muted small">À VÉRIFIER\u2060 : le Code du travail et ta convention collective</span></legend>
              <div class="pt-h-g pt-h-g3">${[1, 2, 3].map(n => champ(`hsMaj${n}`, `Majoration ${n}`, n === 1 ? 'vide : pas d\'heures sup' : 'facultative', '%', 'min="0" max="300" step="1"')).join('')}</div></fieldset>
            ${/* (1.258.0) Les heures de nuit : vides, rien ne se compte ; la majoration à 0, elles se comptent sans rien ajouter. */''}
            <fieldset class="pt-h-maj" id="pt-h-nuit"><legend>Les heures de nuit <span class="muted small">À VÉRIFIER\u2060 : la plage légale et la majoration (Code du travail, ta convention collective)</span></legend>
              <div class="pt-h-g pt-h-g3"><label class="field pt-h-f">${lbl('La nuit commence à')}<span class="pt-h-u"><input type="time" name="nuitDebut" data-t="La nuit commence à" value="${h(st.nuitDebut || '')}"></span><small class="muted">vide : les heures de nuit ne se comptent pas</small></label><label class="field pt-h-f">${lbl('Elle finit à')}<span class="pt-h-u"><input type="time" name="nuitFin" data-t="Elle finit à" value="${h(st.nuitFin || '')}"></span><small class="muted">le lendemain matin si elle passe minuit</small></label>
              ${champ('nuitMajoration', 'Leur majoration', 'vide : comptées, rien ne s\'ajoute au bulletin', '%', 'min="0" max="300" step="1"')}</div></fieldset>
            <div class="pt-h-pied"><span class="small muted" id="pt-h-etat">Les bulletins déjà établis ne changent pas ; ceux établis ensuite suivent ces horaires.</span><button type="button" class="btn" id="pt-h-annuler" disabled>Annuler</button><button type="button" class="btn btn-primary" id="pt-h-ok" disabled>${lfIc('coche', 15, 2.4)} Enregistrer les horaires</button></div>
          </form></section>
        ${ptEquipesHtml(st)}`;
      lierEquipes(() => drawPtHoraires());
      $('#pt-h-q').onclick = async () => { if (!await leaveOk()) return; clearGuard(); premiereFenetre(() => drawPtHoraires()); };
      const f = $('#pt-h');
      const lire = () => {
        const v = formValues(f), jours = $$('#pt-h [data-jour]').filter(b => b.getAttribute('aria-pressed') === 'true').map(b => Number(b.dataset.jour));
        const out = { offDays: [0, 1, 2, 3, 4, 5, 6].filter(i => !jours.includes(i)), auPlanning: !!v.auPlanning };
        ['workedDays', 'heuresMois', 'retardMinimum', 'hsArrondi', 'hsMaj1', 'hsMaj2', 'hsMaj3', 'nuitMajoration'].forEach(k => { out[k] = String(v[k] || '').trim() === '' ? 0 : Number(v[k]); });
        out.retenirRetards = !!($('#pt-h [name=retenirRetards]') || {}).checked;
        if ($('#pt-h-mal')) out.maladieAuTemps = $('#pt-h [name=maladieAuTemps]').checked;
        ['nuitDebut', 'nuitFin'].forEach(k => { out[k] = String(v[k] || '').trim(); });
        return { out, jours, des: v.joursToujours ? '' : String(v.joursDes || ''), toujours: !!v.joursToujours };
      };
      const joursChanges = o => !egal([o.offDays, o.auPlanning], [initial.offDays, initial.auPlanning]);
      const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      const initial = lire().out;
      const majDit = () => {
        const { out, jours, des, toujours } = lire(), change = !egal(out, initial);
        const bad = $$('#pt-h input').find(x => !x.checkValidity()) || (!(out.workedDays > 0) && $('#pt-h [name=workedDays]'));
        $('#pt-h-des').classList.toggle('en-attente', !joursChanges(out)); $('#pt-h-des .datefield').classList.toggle('en-attente', toujours);
        const pbDes = !joursChanges(out) || toujours ? '' : !des ? 'Dis à partir de quel jour valent ces jours de travail.' : dateFigee(des);
        $('#pt-h-dit').textContent = !jours.length ? 'Choisis au moins un jour de travail.'
          : `${pl(jours.length, 'jour')} de travail par semaine ; repos : ${out.offDays.map(i => JOURS_SEM[i]).join(', ') || 'aucun'}.${joursChanges(out) && des && !toujours && !pbDes ? ` Les jours d'avant le ${C.fmtDate(des)} ne changent pas.` : ''}`;
        $('#pt-h-ok').disabled = !change || !jours.length || !!bad || !!pbDes;
        $('#pt-h-annuler').disabled = !change;
        $('#pt-h-etat').textContent = bad ? (bad.name === 'workedDays' && !(out.workedDays > 0) ? 'Un mois complet compte au moins un jour.' : `${bad.dataset.t} : ${bad.validationMessage}`)
          : pbDes || (change ? 'Pas encore enregistré. Les bulletins déjà établis ne changeront pas.' : 'Les bulletins déjà établis ne changent pas ; ceux établis ensuite suivent ces horaires.');
        $('#pt-h-etat').classList.toggle('pt-h-mal', !!bad || !!pbDes);
        if (change) reportDirty();
      };
      const garde = { dirty: () => !egal(lire().out, initial), what: 'les horaires', save: () => { if ($('#pt-h-ok').disabled) { toast($('#pt-h-etat').textContent, true); return false; } enregistrer(); return true; } };
      setGuard(garde);
      const enregistrer = () => {
        const { out, des } = lire(), avant = data.payrollSettings ? JSON.parse(JSON.stringify(data.payrollSettings)) : undefined, { offDays, auPlanning, ...autres } = out;
        data.payrollSettings = { ...(data.payrollSettings || {}), ...autres };
        if (joursChanges(out) || !Array.isArray(data.payrollSettings.offDays)) C.poserJoursEntreprise(data, { offDays, auPlanning }, joursChanges(out) ? des : '');
        save(true); clearGuard(garde);
        return avant;
      };
      $$('#pt-h [data-jour]').forEach(b => b.onclick = () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); majDit(); });
      f.oninput = f.onchange = majDit;
      f.onsubmit = ev => ev.preventDefault();
      $('#pt-h-annuler').onclick = () => { clearGuard(garde); drawPtHoraires(); };
      $('#pt-h-ok').onclick = () => {
        if ($('#pt-h-ok').disabled) return;
        const avant = enregistrer();
        drawPtHoraires();
        toastUndo('Horaires enregistrés : le pointage les suit', () => { if (avant === undefined) delete data.payrollSettings; else data.payrollSettings = avant; save(true); drawPtHoraires(); });
      };
      majDit();
    }

    // (1.259.0) « Le mois » en relecture (la maquette) : où en est le mois, ce qui le bloque, ce qui change pour chacun.
    function ptProgresHtml(y, m) {
      const auj = C.today(), n = C.daysInMonth(y, m), st = C.payrollSettings(data), ym = ymPt(y, m), mois = MONTHS_LONG[m - 1];
      const off = Array.isArray(st.offDays) ? st.offDays : [0];
      const feries = (st.feries || []).filter(f => f && String(f.date).startsWith(ym));
      const ouvrables = Array.from({ length: n }, (_, k) => isoDe(y, m, k + 1)).filter(i => !off.includes(new Date(i + 'T00:00:00Z').getUTCDay()) && !feries.some(f => f.date === i)).length;
      // (1.390.491, constat 43) « 27 jours ouvrables » ici, « 26 jours payés sur 26 » sur le bulletin : un salaire au mois se paie sur une base fixe, celle des réglages.
      const baseDuMois = Number(C.payrollSettings(data).workedDays) || 26;
      const P = moisALaMain(y, m), J = Array.from({ length: n }, (_, k) => k + 1);
      const main = J.filter(d => travailleLe(P, d)), passes = main.filter(d => isoDe(y, m, d) <= auj), valides = passes.filter(d => jourValide(isoDe(y, m, d))).length;
      const avenir = (main.length ? main : J).filter(d => isoDe(y, m, d) > auj).length, nR = ptVerrouille(ym) ? 0 : aReglerMois(y, m).length;
      const ecoules = J.filter(d => isoDe(y, m, d) <= auj).length;
      const part = main.length ? Math.round(valides / main.length * 100) : Math.round(ecoules / n * 100);
      return `<section class="ptj-prog" id="pt-prog"><div class="ptj-prog-t"><b>${h(capi(mois))} ${y}</b><span class="mu">du 1er au ${n}${feries.length ? ` · ${h(feries.map(f => `le ${Number(f.date.slice(8, 10))} férié`).join(', '))}` : ''} · ${pl(ouvrables, 'jour ouvrable', 'jours ouvrables')}${ouvrables !== baseDuMois ? ` · un mois complet en paie toujours ${baseDuMois}` : ''}</span></div>
        <div class="ptj-barre-p" role="progressbar" aria-label="Journées du mois" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${part}"><i style="width:${part}%"></i></div>
        <span class="mu ptj-prog-d">${main.length ? `${valides ? pl(valides, 'journée validée', 'journées validées') : 'aucune journée validée'} sur ${main.length}` : 'à la pointeuse : les journées arrivent par les badges'}${avenir ? ` · ${avenir} à venir` : ''} · ${ptVerrouille(ym) ? 'validé' : nR ? `${pl(nR, 'chose')} ${motRegler(y, m)}` : 'rien à régler'}</span>
        <span class="ptj-gestes"><button type="button" class="btn btn-sm" id="pt-periode" ${ptVerrouille(ym) ? 'disabled' : ''}>${lfIc('echeance', 14)} Une absence sur plusieurs jours</button>${ptVerrouille(ym) ? '' : ptValiderBoutonHtml(y, m)}</span></section>`;
    }
    function ptAReglerHtml(y, m) {
      const aR = aReglerMois(y, m), fin = isoDe(y, m, C.daysInMonth(y, m)), fini = fin <= C.today(), mois = MONTHS_LONG[m - 1];
      return aR.length ? `<section class="pa-carte" id="pt-aregler"><div class="pa-carte-t"><b>${bulletinsEtablis(y, m) ? 'À relire' : 'À régler'}</b><span class="mu">${pl(aR.length, 'chose')} · ${bulletinsEtablis(y, m) ? `les bulletins ${h(deMois(mois))} sont établis : plus rien ne bloque le mois` : 'tout ce qui bloque le mois, au même endroit'} · chacune avec son bouton</span></div><ul class="apy-l pt-an">${aR.map(x => x.html).join('')}</ul></section>`
        : `<div class="bandeau ok pa-bandeau" id="pt-aregler-ok">${lfIc('coche', 18, 2.4)}<span class="txt"><b>${fini ? `Rien à régler : le pointage ${h(deMois(mois))} est prêt` : 'Rien à régler pour l\'instant'}</b><span>${fini ? 'Valider le mois fige ce que ses bulletins reprendront ; une correction fera une nouvelle version.' : `Les journées jusqu'au ${h(jjmm(fin))} restent à vivre, chaque soir ; le mois se valide après sa dernière journée.`}</span></span></div>`;
    }
    // Ce qui change en un mois, salarié par salarié : seulement les écarts (le reste est présent, à ses horaires), et ce
    // que le bulletin en fera. Une ligne ouvre son mois jour par jour (« Par salarié »).
    function ptEcartsHtml(y, m, lignes) {
      if (!lignes.length) return `<div class="empty">Aucun salarié en poste en ${h(MONTHS_LONG[m - 1])} ${y}.</div>`;
      const st = C.payrollSettings(data), cur = company().currency, ym = ymPt(y, m), an = C.anomaliesPointage(data, y, m, C.today());
      const puces = (e, p) => {
        const L = [], un = prixDuJour(e, y, m), cp = comptePaye(e, y, m, p);
        const de = c => p.jours.filter(j => !j.repos && j.code === c).map(j => j.jour);
        // (1.355.0) Entré le 1er (ou parti le dernier jour), le mois est payé en entier : « au prorata » disait le contraire.
        const entier = Number(p.payes) >= Number(p.total);
        // (1.387.40, issue 16, constat 11) Entré ET parti dans le mois, la ligne s'écrivait deux fois ; et « 11 jours payés sur
        // 26 » ne disait pas d'où venait le 11. Une seule ligne, et le compte se lit : les jours hors de son contrat se retranchent.
        const entre = e.hireDate && e.hireDate.startsWith(ym), part = e.endDate && e.endDate.startsWith(ym);
        if (entre || part) {
          const hors = Math.max(0, C.round3(Number(p.total) - Number(p.payes)));
          const quand = [entre ? `entrée le ${jjmm(e.hireDate)}` : '', part ? `départ le ${jjmm(e.endDate)}` : ''].filter(Boolean).join(', ');
          if (cp.t) L.push(['', quand, 'seuls ses jours travaillés se paient', '']);
          else L.push(['', quand, entier ? `${pct(p.payes)} jours payés sur ${pct(p.total)}` : `${pct(p.payes)} jours payés : ${pct(p.total)} moins ${pct(hors)} hors de son contrat`, entier ? 'mois entier' : 'au prorata']);
        }
        an.filter(a => a.employeeId === e.id).forEach(a => L.push(['alerte', a.sorte === 'sortie' ? 'sortie oubliée' : a.sorte === 'entree' ? 'entrée oubliée' : 'jours sans badge', a.sorte !== 'sansBadge' ? `le ${String(a.jour).padStart(2, '0')}/${String(m).padStart(2, '0')}` : datesDites(a.jours, m), 'à régler']));
        const A = de('A'), D = de('D'), Co = de('C'), Ma = de('M');
        if (A.length) L.push(['', `absent ${pl(A.length, 'jour')}`, datesDites(A, m), `− ${C.money(C.round3(un * A.length), cur)}`]);
        if (D.length) L.push(['', pl(D.length, 'demi-journée', 'demi-journées'), datesDites(D, m), `− ${C.money(C.round3(un * D.length / 2), cur)}`]);
        if (Co.length) L.push(['', `congé ${pl(Co.length, 'jour')}`, datesDites(Co, m), 'payé']);
        if (Ma.length) L.push(['', `malade ${pl(Ma.length, 'jour')}`, datesDites(Ma, m), cp.t && cp.t.detail.maladieNonPayee ? `− ${C.money(C.round3(un * cp.t.detail.maladieNonPayee), cur)}` : 'certificat (À VÉRIFIER\u2060 : la CNAM)']);
        if (cp.t && cp.t.detail.feriesNonPayes) L.push(['', `férié ${pl(cp.t.detail.feriesNonPayes, 'jour')}`, datesDites(p.jours.filter(j => j.code === 'F' && (st.feries || []).some(f => f.date === j.iso && f.paye === false)).map(j => j.jour), m), `pas payé${sPl(cp.t.detail.feriesNonPayes)}`]);
        // (1.390.426) Les heures tapées d'un jour, et le jour de repos travaillé : joué, 6,5 h tapées le 10, et la ligne disait « rien ne change ».
        if (cp.t) {
          const ts = C.pointageEnregistre(data, e.id, y, m) || {}, eM = auTempsLe(e, y, m), hj = cp.t.heuresParJour, tap = j => (ts.heures || {})[String(j.jour)], sup = j => Number(((ts.hsJours || {})[String(j.jour)] || {}).heures) > 0;
          const T = cp.u === 'h' ? p.jours.filter(j => !j.repos && (j.code === 'P' || j.code === 'D') && tap(j) !== undefined) : [];
          const ec = C.round3(T.reduce((a, j) => a + (Number(tap(j)) || 0) - hj * (j.code === 'D' ? 0.5 : 1), 0));
          if (T.length) L.push([ec > 0 ? 'attire' : '', T.length === 1 ? `${pct(Number(tap(T[0])) || 0)} h dans la journée` : `${T.length} journées aux heures tapées`, datesDites(T.map(j => j.jour), m), ec ? `${ec > 0 ? '+' : '−'} ${C.money(C.prixDesHeures(st, eM, Math.abs(ec), 100), cur)}` : 'comme d\'habitude']);
          const Rp = p.jours.filter(j => j.repos && (j.code === 'P' || j.code === 'D') && !sup(j));
          if (Rp.length) L.push(['attire', `${pl(Rp.length, 'jour')} de repos travaillé${sPl(Rp.length)}`, datesDites(Rp.map(j => j.jour), m), `+ ${C.money(cp.u === 'h' ? C.prixDesHeures(st, eM, Rp.reduce((a, j) => a + (tap(j) !== undefined ? Number(tap(j)) || 0 : hj * (j.code === 'D' ? 0.5 : 1)), 0), 100) : C.round3(un * Rp.reduce((a, j) => a + (j.code === 'D' ? 0.5 : 1), 0)), cur)}`]);
        }
        const R = p.jours.filter(j => j.retard);
        if (R.length) { const rt = st.retenirRetards ? C.retardsDuMois(data, e, y, m, p) : []; L.push(['', `${pl(R.length, 'retard')} · ${R.reduce((a, j) => a + j.retard, 0)} min`, datesDites(R.map(j => j.jour), m), cp.u === 'h' ? (cp.t.detail.retards ? `− ${C.money(C.prixDesHeures(st, auTempsLe(e, y, m), cp.t.detail.retards / 60, 100), cur)}` : 'compris dans ses heures') : rt.length ? `− ${C.money(Math.abs(rt[0].amount), cur)}` : 'pas retenus']); }
        C.heuresSupDuMois(data, e, y, m).forEach(b => L.push(['attire', `+ ${pct(b.heures)} h sup`, `à +${pct(b.hs)} %`, `+ ${C.money(b.amount, cur)}`]));
        const nt = C.heuresDeNuitDuMois(data, e, y, m, p);
        if (nt.reglee && nt.minutes) L.push(['', `${pct(C.round3(nt.minutes / 60))} h de nuit`, `de ${st.nuitDebut} à ${st.nuitFin}`, nt.lignes.length ? `+ ${C.money(nt.lignes[0].amount, cur)}` : 'comptées']);
        const t = C.pointageEnregistre(data, e.id, y, m), sm = t && t.badges ? Object.values(t.badges).filter(b => b.sortieMain).length : 0;
        if (sm) L.push(['', `${pl(sm, 'sortie posée', 'sorties posées')} à la main`, 'un oubli de badge', '']);
        return L;
      };
      // (1.390.464) La carte promet « seulement les écarts » : ceux pour qui rien ne change tiennent sur une ligne, qui s'ouvre. Chacun
      // avait la sienne, avec « rien ne change » : sept lignes pour en trouver deux.
      const T = lignes.map(x => ({ ...x, L: puces(x.e, x.p), cp: comptePaye(x.e, y, m, x.p) })), bougent = T.filter(x => x.L.length), memes = T.filter(x => !x.L.length), n = memes.length;
      const payes = cp => (cp.u === 'h' ? 'payées' : 'payés');
      const liste = R => `<ul class="ptj-ex">${R.map(({ e, L, cp }) => { const q = C.equipeDe(st, e); return `<li class="clickable" data-pt-son="${h(e.id)}" tabindex="0" title="Son mois, jour par jour">${avPaie(e)}<span class="ptj-n"><b>${h(e.name)}</b><small>${h(q ? q.nom : (e.position || '—'))}</small></span>
          <span class="ptj-chips">${L.map(([tn, b, sm, i]) => `<span class="ptj-chip ${tn}"><b>${h(b)}</b><small>${h(sm)}</small>${i ? `<i>${h(i)}</i>` : ''}</span>`).join('')}</span>
          <span class="ptj-payes"><b>${pct(cp.n)} ${cp.u}</b><small>${payes(cp)}</small></span></li>`; }).join('')}</ul>`;
      const noms = memes.map(x => x.e.name), pareils = n > 0 && memes.every(x => x.cp.n === memes[0].cp.n && x.cp.u === memes[0].cp.u);
      const memesDit = `${n > 4 ? `${noms.slice(0, 3).join(', ')} et ${n - 3} autres` : noms.join(', ').replace(/, ([^,]*)$/, ' et $1')}${pareils ? ` · ${pct(memes[0].cp.n)} ${memes[0].cp.u} ${payes(memes[0].cp)}${n > 1 ? ' chacun' : ''}` : ''}`;
      return `<section class="pa-carte" id="pt-exc"><div class="pa-carte-t"><b>Ce qui change en ${h(MONTHS_LONG[m - 1])}</b><span class="mu">${bougent.length ? 'seulement les écarts, et ce que le bulletin en fera' : 'rien pour l\'instant'}</span><button type="button" class="btn btn-sm" id="pt-vue-grille">${lfIc('grille', 14)} Vue grille</button></div>
        ${bougent.length ? liste(bougent) : ''}${n ? `<details class="pa-replie ptj-memes" id="pt-memes"${s.ptMemes ? ' open' : ''}><summary><span class="ptj-n"><b>${pl(n, 'salarié')} présent${sPl(n)}, à ${n > 1 ? 'leurs' : 'ses'} horaires : rien ne change</b><small>${h(memesDit)}</small></span></summary>${liste(memes)}</details>` : ''}</section>`;
    }
    // (plateforme) 1.60.0 — le pointage du mois. Une case par salarié et par jour : un clic change le code (dans l'ordre
    // de la légende), une lettre le pose, les flèches passent d'une case à l'autre. Les jours payés et les absences se
    // recalculent à chaque geste ; un bulletin déjà établi qui ne suit plus le pointage le dit, et se met à jour d'un geste.
    function drawPointage(focus) {
      const y = Number(s.ptY), m = Number(s.ptM);
      const st = C.payrollSettings(data);
      const n = C.daysInMonth(y, m);
      const premier = `${y}-${String(m).padStart(2, '0')}-01`;
      const dernier = C.addDays(premier, n - 1);
      const emps = data.employees.filter(e => (!e.hireDate || e.hireDate <= dernier) && (!e.endDate || e.endDate >= premier))
        .slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
      const majorations = C.majorationsHs(st);
      const INITIALES = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
      const lignes = emps.map(e => { const p = C.pointageDuMois(data, e, y, m); return { e, p, cp: comptePaye(e, y, m, p) }; });
      const affiche = c => c === 'D' ? '½' : c === '-' ? '·' : c;
      const ecarts = C.payslipsOf(data, y, m).map(x => ({ x, r: C.pointageSurBulletin(data, x) })).filter(o => o.r && o.r.change);
      const mois = MONTHS_LONG[m - 1];
      const estAuj = j => `${y}-${String(m).padStart(2, '0')}-${String(j.jour).padStart(2, '0')}` === C.today();
      // « Aujourd'hui : qui n'est pas là ? » ne vaut que sur le mois du jour : ailleurs, il parlait d'un autre mois.
      // Le mois du jour s'ouvre ; si la paie en cours est celle d'un autre mois (octobre, le 2 novembre), on y va d'un clic.
      const mp = C.moisDePaie(data), ymPaie = `${mp.year}-${String(mp.month).padStart(2, '0')}`;
      // (issue 16, GEST-20) Des bulletins encore à établir reprennent le pointage ; des bulletins établis ne le suivent plus seuls.
      const manquePaie = C.missingPayslips(data, mp.year, mp.month).length > 0;
      const versPaie = ymPaie !== ptYm() && (C.payslipsOf(data, mp.year, mp.month).some(x => !x.paidDate) || C.missingPayslips(data, mp.year, mp.month).length > 0)
        ? `<div class="bandeau gris pa-bandeau pa-gris pt-vers-paie" id="pt-paie">${lfIc('echeance', 18)}<span class="txt"><b>La paie en cours est celle ${/^[aeiouyéè]/i.test(MONTHS_LONG[mp.month - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[mp.month - 1])}</b><span>${manquePaie ? 'Ses bulletins reprennent son pointage : vérifie-le avant de les établir.' : 'Ses bulletins sont établis, pas encore payés : ce que tu changes au pointage ne s\'y reporte pas tout seul, le bulletin le signale et se reprend d\'un clic.'}</span></span><button type="button" class="btn btn-sm" id="pt-paie-go" data-ym="${ymPaie}">Voir le pointage ${/^[aeiouyéè]/i.test(MONTHS_LONG[mp.month - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[mp.month - 1])}</button></div>` : '';
      const verrou = ptVerrouille(ymPt(y, m));
      const ecartsBox = ecarts.length ? `<div class="warn-box" id="pt-ecarts">${ecarts.map(({ x, r }) => `<div class="ctrl-geste"><span>Le bulletin ${C.deDevant(x.employeeName)}<b>${h(x.employeeName)}</b> ne suit plus le pointage : ${ecartDit(r)}.${x.paidDate ? ' Il est déjà payé : son net changera.' : ''}</span><button type="button" class="btn btn-sm" data-pt-reprendre="${h(x.id)}">Reprendre le pointage dans le bulletin</button></div>`).join('')}</div>` : '';
      const grilleHtml = `<div class="bandeau gris pa-bandeau pa-gris" id="pt-grille-b">${lfIc('grille', 18)}<span class="txt"><b>La vue grille : pour relire d'un coup d'œil, ou pour ton cabinet</b><span>Le soir, on pointe dans « La journée » ; ici, une case ouvre ce jour-là pour ce salarié<span class="touche-ecrite">, et sa lettre au clavier le pose d'un coup</span>.</span></span><button type="button" class="btn btn-sm" id="pt-vue-ecarts">Revenir aux écarts</button></div>
        <section class="pa-carte" id="pt-panneau"><div class="pa-carte-t"><b>Le pointage ${/^[aeiouyéè]/i.test(mois) ? 'd\'' : 'de '}${h(mois)} ${info('pay.pointage')}</b><span class="mu">un clic sur une case dit ce que chaque choix fait ; <span class="touche-ecrite">sa lettre au clavier la pose d'un coup ; les flèches passent d'une case à l'autre ; </span>une case vide : présent</span>
</div>
          ${/* (plateforme) 1.234.0 — la grille comme sa maquette : une case vide est un jour de présence (la lettre reste, pour le
               clavier et les lecteurs d'écran), le repos en colonne grise, l'avatar devant le nom, les totaux à droite, la légende
               dessous. Les heures sup restent avant les jours : Tab y passe au 1er du mois, comme dans un tableur. */''}
          ${lignes.length ? `<div class="scroll-x"><table class="list compact pt-grille pt-grille-m" id="pt-grille"><thead><tr><th>Salarié</th>
            ${majorations.map(x => `<th class="r nw pt-hs-h">HS +${pct(x)} %</th>`).join('')}
            ${/* (1.251.0) Aujourd'hui se voit : sa colonne porte « auj. » et une teinte de haut en bas (Skander, 02/11 : « on ne sait
                 pas quel jour on est »). */''}${lignes[0].p.jours.map(j => estAuj(j) ? `<th class="pt-j pt-auj-j${j.repos ? ' pt-repos' : ''}${jourValide(`${ymPt(y, m)}-${String(j.jour).padStart(2, '0')}`) ? ' pt-jv' : ''}" aria-current="date" title="Aujourd'hui${jourValide(`${ymPt(y, m)}-${String(j.jour).padStart(2, '0')}`) ? ', journée validée' : ''}"><span>auj.</span><b>${j.jour}</b></th>` : `<th class="pt-j${j.repos ? ' pt-repos' : ''}${jourValide(`${ymPt(y, m)}-${String(j.jour).padStart(2, '0')}`) ? ' pt-jv' : ''}"${jourValide(`${ymPt(y, m)}-${String(j.jour).padStart(2, '0')}`) ? ' title="Journée validée"' : ''}><span>${INITIALES[j.wd]}</span>${j.jour}</th>`).join('')}
            <th class="r pt-tot" title="Le mois complet des barèmes, moins les jours hors contrat et les absences non payées : les jours du bulletin">Payés</th><th class="r nw">Non payés</th></tr></thead><tbody>
            ${lignes.map(({ e, p, cp }) => `<tr data-pe="${h(e.id)}"><td class="nw pt-nom"><span class="pa-av" style="--c:${h(C.couleurDe(e.name || ''))}" data-ini="${h(C.initialesDe(e.name || ''))}" aria-hidden="true"></span><strong>${h(e.name)}</strong></td>
              ${majorations.map(x => `<td class="r"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num pt-hs" data-hs="${x}" value="${p.hs[String(x)] ? h(frChiffre(p.hs[String(x)])) : ''}" placeholder="0" ${ptVerrouille(ymPt(y, m)) ? 'readonly title="Le pointage est validé : « Corriger : une nouvelle version » le rouvre"' : ''} aria-label="${h(e.name)} : heures supplémentaires à +${pct(x)} %"></td>`).join('')}
              ${p.jours.map(j => `<td class="pt-td${j.repos ? ' pt-rep' : ''}${estAuj(j) ? ' pt-auj-td' : ''}"><button type="button" class="pt-c pt-${j.code === '-' ? 'hors' : j.code}${j.source === 'pointe' ? ' pt-main' : ''}${j.retard ? ' pt-retard' : ''}" data-pt="${j.jour}"${j.repos ? ' data-repos="1"' : ''} ${j.code === '-' ? 'disabled' : ''} title="${h(libellePt(j))}" aria-label="${h(e.name)}, ${j.jour} ${h(mois)} : ${h(libellePt(j))}">${affiche(j.code)}</button></td>`).join('')}
              <td class="r nw pt-tot"><strong data-pt-payes>${pct(cp.n)}</strong> ${cp.u}</td><td class="r nw" data-pt-abs>${cp.non ? pct(cp.non) : '<span class="muted">—</span>'}</td>
            </tr>`).join('')}</tbody></table></div>`
            : `<div class="empty">Aucun salarié en poste en ${h(mois)} ${y}.</div>`}
          ${lignes.length ? `<ul class="pt-tel" id="pt-tel">${lignes.map(({ e, cp }) => `<li><span class="pa-av" style="--c:${h(C.couleurDe(e.name || ''))}" aria-hidden="true">${h(C.initialesDe(e.name || ''))}</span><span class="pt-tel-n"><b>${h(e.name)}</b><small>${pct(cp.n)} ${cp.u === 'h' ? 'h payées' : 'j payés'}${cp.non ? ` · ${pct(cp.non)} ${cp.u === 'h' ? 'j ' : ''}non payé${cp.non > 1 ? 's' : ''}` : ''}</small></span><button type="button" class="btn btn-sm" data-pt-tel="${h(e.id)}">Son mois</button></li>`).join('')}</ul>` : ''}
          <div class="pt-legende">${C.CODES_POINTAGE.filter(([c]) => c !== 'P').map(([c, l]) => `<span class="pt-cle"><span class="pt-c pt-${c}" aria-hidden="true">${affiche(c)}</span>${h(l)}</span>`).join('')}<span class="pt-cle"><span class="pt-c pt-P pt-vide" aria-hidden="true"></span>Présent (case vide)</span><span class="pt-cle"><span class="pt-c pt-hors" aria-hidden="true">·</span>Hors contrat</span><span class="pt-cle"><span class="pt-c pt-P pt-vide pt-retard" aria-hidden="true"></span>Un retard</span></div>
          ${/* Sous la grille : apparue au-dessus, l'alerte poussait toutes les cases sous la souris (vu à l'écran). */''}
          ${majorations.length ? '' : `<p class="small muted mt" id="pt-sans-hs">Pour pointer des heures supplémentaires, règle d'abord leurs majorations dans les horaires. <em>À VÉRIFIER\u2060 : le Code du travail et ta convention collective.</em> <button type="button" class="btn btn-sm" id="pt-baremes">Régler les heures sup</button></p>`}
          <p class="small muted pa-note-c">Un bulletin établi après le pointage reprend ses absences non payées et ses heures supplémentaires ; les primes au jour suivent les jours payés.</p>
        </section>${ecartsBox}${ptTotauxHtml(y, m)}`;
      $('#p-body').innerHTML = `${versPaie}${ptValideHtml(y, m)}${verrou ? '' : ptPointeuseHtml(y, m)}${ptProgresHtml(y, m)}${verrou ? '' : ptAReglerHtml(y, m)}${s.ptGrille ? grilleHtml : `${ptEcartsHtml(y, m, lignes)}${ecartsBox}${ptTotauxHtml(y, m, true)}`}${variablesCarte(y, m)}`;
      lierValide(y, m, () => drawPointage());
      lierARegler(y, m, () => drawPointage());
      majNbSous();
      ptRedessin = () => drawPointage();
      if ($('#pt-vue-grille')) $('#pt-vue-grille').onclick = () => { s.ptGrille = true; drawPointage(); const c = $('#pt-grille .pt-c[data-pt]:not([disabled])'); if (c) c.focus(); };
      if ($('#pt-vue-ecarts')) $('#pt-vue-ecarts').onclick = () => { s.ptGrille = false; drawPointage(); };
      if ($('#pt-memes')) $('#pt-memes').ontoggle = ev => { s.ptMemes = ev.target.open; };
      $$('#pt-exc [data-pt-son]').forEach(li => { const go = () => { s.ptSal = li.dataset.ptSon; allerVue('pt-salarie'); }; li.onclick = go; li.onkeydown = ev => { if (ev.key === 'Enter') go(); }; });
      $$('#pt-tel [data-pt-tel]').forEach(b2 => b2.onclick = () => { s.ptSal = b2.dataset.ptTel; allerVue('pt-salarie'); });
      if ($('#pv-carte-ouvrir')) $('#pv-carte-ouvrir').onclick = () => variablesFenetre(y, m, () => drawPointage());
      lierPointeuse(y, m, () => drawPointage());
      $('#pt-periode').onclick = () => ptPeriodeFenetre(null, () => drawPointage(), jourDuMoisRegarde(y, m));
      // « Ouvrir les Barèmes » amène à la case à remplir, pas en haut d'une longue page (vu à l'écran).
      // Le changement d'onglet attend (une saisie à garder ?) : le curseur se pose une fois les Barèmes dessinés.
      // (1.249.0) Les majorations se règlent dans « Les horaires », juste à côté : le curseur s'y pose.
      if ($('#pt-baremes')) $('#pt-baremes').onclick = async () => {
        await allerVue('pt-horaires');
        const c = $('#pt-h input[name="hsMaj1"]'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); c.select(); }
      };
      if ($('#pt-paie-go')) $('#pt-paie-go').onclick = () => { const ym = $('#pt-paie-go').dataset.ym; s.year = ym.slice(0, 4); s.month = String(Number(ym.slice(5, 7))); s.moisTouche = true; draw(); };
      const peutPointer = () => {
        // (1.259.0) Le mois verrouillé refuse ici ; la journée validée, chaque case la vérifie pour SON jour (cliquer le 01
        // disait « la journée du 31 est validée »).
        if (ptVerrouille(ymPt(y, m)) && !peutPointerLe(dernier)) return false;
        if (enLecture('timesheets')) { toast(refusLecture('timesheets'), true); return false; }
        if (closedBlock(dernier, 'Ce pointage')) return false;
        if (!(data.timesheets || []).length && faitBloque('Pointer les salariés')) return false;
        return true;
      };
      const poser = (b, code) => {
        const e = employeeById(b.closest('tr').dataset.pe);
        if (!e || !peutPointer() || !peutPointerLe(`${ymPt(y, m)}-${String(b.dataset.pt).padStart(2, '0')}`)) return;
        if (!C.poserPointage(data, e, y, m, Number(b.dataset.pt), code)) {
          if (b.dataset.repos) toast(`Le ${b.dataset.pt} ${mois} est un jour de repos : il se pointe « Repos », ou « Présent » s'il a été travaillé (ses heures vont en heures supplémentaires).`, true);
          return;
        }
        save();
        drawPointage({ e: e.id, d: Number(b.dataset.pt) });
      };
      const ORDRE = C.CODES_POINTAGE.map(x => x[0]);
      $$('#pt-grille .pt-c[data-pt]').forEach(b => {
        // Un jour de repos ne passe que de « Repos » à « Présent » et retour : sa case n'offre que ces deux-là, et une
        // lettre d'absence tapée dessus se refuse dans `poser`, qui le dit.
        // (1.257.0) Un clic ouvre la case (ce que chaque choix fait) ; les lettres au clavier posent le code d'un coup.
        b.onclick = () => { const e = employeeById(b.closest('tr').dataset.pe); if (!e || !peutPointer()) return; caseFenetre(e, y, m, Number(b.dataset.pt), () => drawPointage({ e: e.id, d: Number(b.dataset.pt) })); };
        b.onkeydown = ev => {
          const k = ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
          if (ORDRE.includes(k)) { ev.preventDefault(); poser(b, k); return; }
          const pas = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[ev.key];
          if (!pas) return;
          ev.preventDefault();
          const tr = b.closest('tr');
          const ligne = pas[0] ? (pas[0] < 0 ? tr.previousElementSibling : tr.nextElementSibling) : tr;
          if (!ligne) return;
          const cases = [...ligne.querySelectorAll('.pt-c[data-pt]')];
          let d = Number(b.dataset.pt) + pas[1];
          let cible = cases.find(x => Number(x.dataset.pt) === d);
          // Un jour hors contrat ne se pointe pas : on le saute.
          while (cible && cible.disabled) { d += pas[1] || 1; cible = cases.find(x => Number(x.dataset.pt) === d); }
          if (cible) cible.focus();
        };
      });
      $$('#pt-grille .pt-hs').forEach(i => i.onchange = () => {
        const e = employeeById(i.closest('tr').dataset.pe);
        if (!e || !peutPointer()) { drawPointage(); return; }
        if (i.value.trim() !== '' && !(nombreFr(i.value) >= 0)) return refus(i, 'Un nombre d\'heures se tape en chiffres : 6, ou 7,5.');
        C.poserHeuresSup(data, e, y, m, Number(i.dataset.hs), i.value.trim() === '' ? '' : lireMontant(i.value));
        save();
        // La grille se redessine APRÈS que Tab a posé le curseur, et le lui rend : sinon la case suivante disparaissait
        // sous les doigts, et ce qu'on tapait ensuite n'allait nulle part (vu à l'écran).
        setTimeout(() => drawPointage(ouEstLeCurseur()), 0);
      });
      // Comme dans un tableur : Entrée ou ↓ passe au salarié suivant, dans la même colonne ; ↑ au précédent.
      $$('#pt-grille .pt-hs').forEach(i => i.onkeydown = ev => {
        const pas = ev.key === 'ArrowDown' || ev.key === 'Enter' ? 1 : ev.key === 'ArrowUp' ? -1 : 0;
        if (!pas) return;
        ev.preventDefault();
        const tr = i.closest('tr'), autre = pas > 0 ? tr.nextElementSibling : tr.previousElementSibling;
        const c = autre && autre.querySelector(`.pt-hs[data-hs="${i.dataset.hs}"]`);
        if (c) { c.focus(); c.select(); } else i.blur();
      });
      $$('#p-body [data-pt-reprendre]').forEach(b => b.onclick = async () => {
        const x = payslipById(b.dataset.ptReprendre); if (!x) return;
        const emp = employeeById(x.employeeId); if (!emp) return;
        if (closedBlock(C.payslipDate(x), 'Ce bulletin')) return;
        if (enLecture('payslips')) { toast(refusLecture('payslips'), true); return; }
        if (x.paidDate && !await confirmDialog(`Le bulletin ${deNomP(emp.name)} est déjà payé. Reprendre le pointage change son net : continuer ?`, 'Reprendre le pointage')) return;
        const r = C.pointageSurBulletin(data, x); if (!r) return;
        // (1.390.426) Payé au temps, ce sont ses jours ou ses heures qui changent, au taux du bulletin.
        const neuf = { absentDays: r.absentDays, bonuses: r.bonuses, ...(r.temps ? { gross: r.gross, workedDays: r.workedDays, temps: r.temps } : {}) };
        const input = { year: x.year, month: x.month, gross: x.gross, workedDays: x.workedDays, deductions: x.deductions || [], prorata: x.prorata || null, ...neuf };
        const juge = C.saisiePaieValide(input, emp, st);
        if (!juge.ok) return toast(juge.motif, true);
        Object.assign(x, { ...neuf, computed: C.computePayslip(emp, input, st) });
        save(true);
        toast(`Bulletin ${deNomP(emp.name)} mis à jour sur le pointage`);
        drawPointage();
      });
      if (focus) {
        const c = $(`#pt-grille tr[data-pe="${focus.e}"] ${focus.hs ? `.pt-hs[data-hs="${focus.hs}"]` : `.pt-c[data-pt="${focus.d}"]`}`);
        if (c) { c.focus(); if (focus.hs) c.select(); }
      }
      majTeteDuMois();
    }
    // La case de la grille où est le curseur, pour la lui rendre après un redessin.
    const ouEstLeCurseur = () => {
      const a = document.activeElement, tr = a && a.closest && a.closest('#pt-grille tr[data-pe]');
      if (!tr) return null;
      return a.dataset.hs ? { e: tr.dataset.pe, hs: a.dataset.hs } : a.dataset.pt ? { e: tr.dataset.pe, d: Number(a.dataset.pt) } : null;
    };
    const ecartDit = r => [r.compte ? `${pct(r.avant)} ${uniteT(r.temps.unite, r.avant)} au bulletin, ${pct(r.temps.nombre)} au pointage` : '', r.absences ? `${pct(r.avant)} jour${sPl(r.avant)} non payé${sPl(r.avant)} au bulletin, ${pct(r.absentDays)} au pointage` : '',
      r.heures ? 'pas les mêmes heures supplémentaires' : '', !r.absences && !r.heures && !r.compte ? 'ses primes au jour ne suivent plus les jours payés' : ''].filter(Boolean).join(' ; ');
    const libellePt = j => C.libellePointage(j.code) + (j.source === 'conge' ? ' (Congés et absences)' : j.source === 'pointe' ? ' (pointé)' : j.source === 'ferie' ? ` (${j.ferie || 'la liste des fériés'})` : '') + (j.retard ? `, ${j.retard} min de retard` : '');

    // (plateforme) 1.225.0 — la liste des salariés telle que sa maquette : en poste ou partis, une recherche (nom, CIN, CNSS,
    // poste), ce qui manque dit sur la ligne (CNSS, RIB), le CDD qui finit en bandeau, la ligne ouvre la fiche.
    function drawEmployees() {
      const st = C.payrollSettings(data), auj = C.today();
      const parti = e => !!(e.endDate && e.endDate < auj) || e.active === false;
      const filtre = s.fsal || 'poste', q = (s.qsal || '').trim().toLowerCase();
      const tous = data.employees.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
      const enPoste = tous.filter(e => !parti(e)), partis = tous.filter(parti);
      const txt = e => [e.name, e.cin, e.cnss, e.position].filter(Boolean).join(' ').toLowerCase();
      const list = (filtre === 'sortis' ? partis : enPoste).filter(e => !q || txt(e).includes(q));
      const salPage = paginate(list, s.salaries);
      const traiter = C.paieATraiter(data, auj).filter(x => x.vue === 'salaries');
      const cdd = traiter.find(x => /CDD/.test(x.titre));
      // Le net et le coût s'estiment avec les primes de la fiche (comme le bulletin qu'elle établirait).
      const estime = e => C.computePayslip(e, C.saisieDeLaFiche(e, st), st);
      const contrat = e => { const k = (C.contractLabel(e.contract || 'cdi') || '').split(' —')[0]; return e.contract === 'cdd' && e.endDate ? `${k} · jusqu'au ${C.fmtDate(e.endDate)}` : k; };
      const aDemander = '<span class="statut attire">à demander</span>';
      // (1.390.201, issue 16 GEST-22) Le RIB se renseigne (le mot du contrôle de paiement, « RIB à renseigner ») ; le n° CNSS
      // se demande à la CNSS.
      const aRenseigner = '<span class="statut attire">à renseigner</span>';
      // (1.248.1) Le même n° CNSS ou le même RIB sur deux fiches en poste se voit dans la liste (recette du 02/11).
      const nu = v => String(v || '').replace(/[\s-]/g, '');
      const enDouble = (e, k) => nu(e[k]) && enPoste.filter(x => nu(x[k]) === nu(e[k]) && (k !== 'iban' || (x.method || 'virement') !== 'especes')).length > 1;
      const double = ' <span class="statut alerte" title="Le même numéro que sur une autre fiche : à vérifier">en double</span>';
      const lig = e => `<tr class="clickable" data-eid="${h(e.id)}" tabindex="0"><td class="pa-cl">${avPaie(e)}<span><b>${h(e.name)}</b><small>${h([e.position, e.hireDate ? `depuis le ${C.fmtDate(e.hireDate)}` : ''].filter(Boolean).join(' · ') || 'poste à préciser')}</small></span></td>
        <td>${h(contrat(e))}</td>
        <td class="nw mono">${e.cnss ? h(e.cnss) + (enDouble(e, 'cnss') ? double : '') : aDemander}</td>
        <td class="nw mono">${(e.method || 'virement') === 'especes' ? '<span class="muted">espèces</span>' : e.iban ? `··· ${h(String(e.iban).replace(/\s/g, '').slice(-4))}${enDouble(e, 'iban') ? double : ''}` : aRenseigner}</td>
        ${(c => `<td class="r nw">${C.payeAuTemps(e) ? `${C.money(e.taux, '')}<small>par ${uniteT(e.payeAu)} · le mois ${C.money(e.grossSalary, '')}</small>` : C.money(e.grossSalary, '')}${c.bonuses.length ? `<small>+ ${C.money(C.round3(c.bonuses.reduce((a, b) => a + b.amount, 0)), '')} de primes</small>` : ''}</td><td class="r nw"><b>${C.money(c.employerCost, '')}</b><small>${C.payeAuTemps(e) ? 'un mois complet' : 'par mois'} · net ${C.money(c.net, '')}</small></td></tr>`)(estime(e))}`;
      const ligP = e => `<tr class="clickable" data-eid="${h(e.id)}" tabindex="0"><td class="pa-cl">${avPaie(e)}<span><b>${h(e.name)}</b><small>${h(e.position || '—')}</small></span></td>
        <td>${h(contrat(e))}</td><td class="nw">${e.endDate ? `parti le ${C.fmtDate(e.endDate)}` : 'n\'est plus en poste'}</td>
        <td class="small muted">${pl(C.payslipsOf(data).filter(x => x.employeeId === e.id).length, 'bulletin')} gardé${C.payslipsOf(data).filter(x => x.employeeId === e.id).length > 1 ? 's' : ''}, sans limite de durée</td></tr>`;
      $('#p-body').innerHTML = `
        <div class="pa-filtres"><div class="pa-seg filtre pa-seg-p" role="group" aria-label="Quels salariés">${[['poste', 'En poste', enPoste.length], ['sortis', 'Partis', partis.length]].map(([k, n, nb]) => `<button type="button" data-fsal="${k}" aria-pressed="${filtre === k}" class="${filtre === k ? 'active' : ''}">${n} <small>${nb}</small></button>`).join('')}</div>
          <label class="pa-rech">${lfIc('recherche', 15)}<input type="search" id="sal-q" value="${h(s.qsal || '')}" placeholder="Un nom, un CIN, un n° CNSS, un poste" aria-label="Chercher un salarié"></label></div>
        ${filtre === 'poste' && cdd ? `<div class="bandeau ambre pa-bandeau pa-ambre" id="sal-cdd">${lfIc('echeance', 18)}<span class="txt"><b>${h(cdd.titre)}</b><span>Le renouveler, ou préparer sa sortie : son solde de tout compte et son certificat de travail se font sur sa fiche.</span></span><button type="button" class="btn btn-sm" data-eid-go="${h(cdd.salarie)}">Ouvrir sa fiche</button></div>` : ''}
        <section class="pa-carte" id="sal-liste">${list.length ? `<div class="scroll-x"><table class="list compact pa-liste"><thead><tr>
          ${filtre === 'sortis' ? '<th>Salarié</th><th>Contrat</th><th>Son départ</th><th>Son dossier</th>'
            : `<th>Salarié</th><th>Contrat</th><th>N° CNSS</th><th>RIB</th><th class="r">Brut de base</th><th class="r">Coût ${info('pay.employerCost')}</th>`}</tr></thead><tbody>
          ${salPage.rows.map(filtre === 'sortis' ? ligP : lig).join('')}</tbody>
          ${filtre === 'sortis' ? '' : `<tfoot><tr class="total-row pa-pied"><td colspan="4"><b>${enPoste.length} en poste</b><span class="mu">${traiter.length ? `${pl(new Set(traiter.map(x => x.salarie)).size, 'fiche')} à compléter` : 'rien à compléter'} · ${(n => n ? `${pl(n, 'départ')} en ${auj.slice(0, 4)}` : `aucun départ en ${auj.slice(0, 4)}`)(partis.filter(e => (e.endDate || '').slice(0, 4) === auj.slice(0, 4)).length)}</span></td>
            <td class="r nw"><b>${C.money(C.round3(enPoste.reduce((a, e) => a + (Number(e.grossSalary) || 0), 0)), '')}</b></td><td class="r nw"><b>${montantU(C.round3(enPoste.reduce((a, e) => a + estime(e).employerCost, 0)), cur)}</b></td></tr></tfoot>`}</table></div>${pagerBar(salPage.pg, { noun: 'salarié' })}`
          : `<div class="empty">${q ? `Aucun salarié ne répond à « ${h(s.qsal)} ».` : filtre === 'sortis' ? 'Aucun salarié parti.' : 'Aucun salarié en poste.'}</div>`}</section>
        <p class="small muted pa-note">Le coût est ce que le salarié coûte vraiment : le brut plus les charges de l'employeur. Le registre du personnel (la liste que l'inspection du travail peut demander) est dans le menu ⋯, et les documents de chacun sur sa fiche.</p>`;
      $$('#p-body tr[data-eid]').forEach(tr => { tr.onclick = () => navigate('#/salarie/' + tr.dataset.eid); tr.onkeydown = ev => { if (ev.key === 'Enter') navigate('#/salarie/' + tr.dataset.eid); }; });
      $$('#p-body [data-eid-go]').forEach(b => b.onclick = () => navigate('#/salarie/' + b.dataset.eidGo));
      $$('#p-body [data-fsal]').forEach(b => b.onclick = () => { s.fsal = b.dataset.fsal; s.salaries.page = 1; drawEmployees(); });
      $('#sal-q').oninput = ev => { s.qsal = ev.target.value; s.salaries.page = 1; const pos = ev.target.selectionStart; drawEmployees(); const i2 = $('#sal-q'); i2.focus(); i2.setSelectionRange(pos, pos); };
      bindPager($('#p-body'), s.salaries, () => drawEmployees(), '#p-body');
    }

    // (plateforme) 1.226.0 — les demandes de congé à répondre, et le calendrier du mois : qui est absent, quel jour.
    function congesDemandes() {
      const D = (data.leaves || []).filter(l => l.statut === 'demande').sort((a, b) => (a.from || '').localeCompare(b.from || ''));
      if (!D.length) return '';
      const st = C.payrollSettings(data);
      return `<section class="pa-carte" id="cg-demandes"><div class="pa-carte-t"><b>${pl(D.length, 'demande')} de congé à répondre</b><span class="mu">ta réponse reste écrite ici, avec sa date ; rien ne compte avant</span></div>
        <ul class="pa-l">${D.map(l => { const e = employeeById(l.employeeId) || {}, j = C.workingDays(l.from, l.to, st.offDays), b = C.leaveBalance(data, l.employeeId, Number(String(l.from).slice(0, 4)));
          const sans = l.kind === 'conges' ? Math.max(0, C.round3(j - Math.max(0, b.remaining))) : 0;
          return `<li data-dem="${h(l.id)}">${avPaie(e)}<span class="pa-n"><b>${h(e.name || '')} : du ${C.fmtDate(l.from)} au ${C.fmtDate(l.to)} · ${pl(j, 'jour')}</b><small>${l.demandeLe ? `demandé le ${C.fmtDate(l.demandeLe)} · ` : ''}${(() => { const r = manqueEquipe(l.employeeId, l.from, l.to); return r ? `<span class="warn-text pa-dem-min">${h(manqueDit(r))}</span> · ` : ''; })()}${l.kind === 'conges' ? `il lui reste ${pct(b.remaining)} jour${sPl(b.remaining)}${sans > 0 ? ` : ${pct(sans)} jour${sPl(sans)} seraient sans solde, soit − ${C.money(C.round3((C.brutDuMois(e, Number(String(l.from).slice(0, 4)), Number(String(l.from).slice(5, 7))) || Number(e.grossSalary) || 0) / (Number(st.workedDays) || 26) * sans), cur)} sur son bulletin ${h(deNomP(MONTHS_LONG[Number(String(l.from).slice(5, 7)) - 1]))}` : ''}` : h(l.note || '')}</small></span>
            <span class="pa-dem-g"><button type="button" class="btn btn-sm" data-dem-non="${h(l.id)}">Refuser…</button><button type="button" class="btn btn-sm" data-dem-mod="${h(l.id)}">D'autres dates…</button><button type="button" class="btn btn-sm pa-oui" data-dem-oui="${h(l.id)}">${lfIc('coche', 14, 2.4)} ${sans > 0 ? (sans >= j ? 'Accepter sans solde' : `Accepter : ${pct(C.round3(j - sans))} payés, ${pct(sans)} sans solde`) : 'Accepter'}</button></span></li>`; }).join('')}</ul></section>`;
    }
    function congesCalendrier(y, m) {
      const n = C.daysInMonth(y, m), premier = `${y}-${String(m).padStart(2, '0')}-01`, dernier = C.addDays(premier, n - 1);
      const emps = data.employees.filter(e => (!e.hireDate || e.hireDate <= dernier) && (!e.endDate || e.endDate >= premier)).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
      if (!emps.length) return '';
      const dem = (data.leaves || []).filter(l => l.statut === 'demande');
      const L = 'DLMMJVS';
      const cel = (e, j) => {
        if (j.code === '-') return '<td class="cg-h"></td>';
        const d = dem.find(l => l.employeeId === e.id && l.from <= j.iso && j.iso <= l.to);
        if (d && !j.repos) return '<td><i class="cg-d" title="demandé, pas encore accepté">D</i></td>';
        if (j.repos) return '<td class="cg-r"></td>';
        const t = { C: ['cg-c', 'congé payé'], M: ['cg-m', 'maladie'], A: ['cg-a', 'absent, non payé'], D: ['cg-a', 'demi-journée'], F: ['cg-c', 'jour férié'] }[j.code];
        // (1.250.0) Une case libre se clique : la fenêtre du congé s'ouvre à ce jour, pour ce salarié.
        return t ? `<td><i class="${t[0]}" title="${t[1]}">${j.code === 'D' ? '½' : j.code}</i></td>`
          : `<td class="cg-libre"><button type="button" data-cg-j="${h(e.id)}|${j.iso}" aria-label="${h(e.name)}, ${j.jour} ${h(MONTHS_LONG[m - 1])} : noter une absence" title="Noter une absence le ${C.fmtDate(j.iso)}"></button></td>`;
      };
      const rows = emps.map(e => ({ e, p: C.pointageDuMois(data, e, y, m) }));
      return `<section class="pa-carte" id="cg-cal"><div class="pa-carte-t"><b>${h(MONTHS_LONG[m - 1].charAt(0).toUpperCase() + MONTHS_LONG[m - 1].slice(1))} ${y} : qui est absent</b><span class="mu">congés et absences posés, demandes en attente</span>
          </div>
        <div class="scroll-x"><table class="cg-t"><thead><tr><th></th>${rows[0].p.jours.map(j => j.iso === C.today() ? `<th class="cg-auj${j.repos ? ' cg-r' : ''}" aria-current="date" title="Aujourd'hui"><small>auj.</small><b>${j.jour}</b></th>` : `<th class="${j.repos ? 'cg-r' : ''}"><small>${L[j.wd]}</small>${j.jour}</th>`).join('')}</tr></thead>
          <tbody>${rows.map(({ e, p }) => `<tr><td class="nw cg-n">${avPaie(e)}<b>${h(e.name)}</b></td>${p.jours.map(j => j.iso === C.today() ? cel(e, j).replace('<td', '<td data-auj="1"') : cel(e, j)).join('')}</tr>`).join('')}</tbody></table></div>
        <div class="cg-leg"><span><i class="cg-c">C</i>congé payé</span><span><i class="cg-m">M</i>maladie</span><span><i class="cg-a">A</i>absent, non payé</span><span><i class="cg-d">D</i>demandé</span><span class="muted">les jours fériés ne se posent pas d'eux-mêmes (À VÉRIFIER\u2060 chaque année)</span></div></section>`;
    }
    let calVu = null;
    function lierConges(apres) {
      // (1.390.435, constat 20) Un mois plus large que l'écran s'ouvre sur aujourd'hui, et reste où il a été glissé quand la page se redessine.
      const cal = $('#cg-cal .scroll-x'), auj = $('#cg-cal .cg-auj');
      if (cal) {
        const mois = $('#cg-cal .pa-carte-t > b').textContent;
        if (calVu && calVu.mois === mois) cal.scrollLeft = calVu.x;
        else if (auj) cal.scrollLeft = auj.offsetLeft - cal.clientWidth / 2;
        cal.onscroll = () => { calVu = { mois, x: cal.scrollLeft }; };
      }
      $$('#cg-cal [data-cg-j]').forEach(b => b.onclick = () => { const [id, iso] = b.dataset.cgJ.split('|'); leaveForm(null, id, apres, iso); });
      const lv = id => (data.leaves || []).find(x => x.id === id);
      $$('#p-body [data-dem-oui]').forEach(b => b.onclick = () => {
        const l = lv(b.dataset.demOui); if (!l) return;
        // (16 § 10.1, point 7) Une demande d'une période clôturée : le refus se dit avant le geste, pas à l'envoi.
        if (closedBlock([l.from, l.to], 'Cette demande')) return;
        // (1.256.0) Une demande plus longue que le solde (la maquette, « Une demande de congé (solde trop court) ») : les jours
        // du solde restent un congé payé, la suite devient une absence sans solde, notée comme telle. Rien n'est perdu au défaire.
        const st = C.payrollSettings(data), jours = C.workingDays(l.from, l.to, st.offDays);
        const reste = l.kind === 'conges' ? Math.max(0, Math.floor(Number(C.leaveBalance(data, l.employeeId, Number(String(l.from).slice(0, 4))).remaining) || 0)) : jours;
        const avant = { ...l };
        let ajout = null;
        if (l.kind === 'conges' && reste < jours) {
          if (reste <= 0) { l.kind = 'sans-solde'; l.note = [l.note, 'au-delà du solde de congés'].filter(Boolean).join(' · '); }
          else {
            let d = l.from, n = 0;
            while (d <= l.to) { if (C.workingDays(d, d, st.offDays) > 0) { n++; if (n === reste) break; } d = C.addDays(d, 1); }
            ajout = { id: C.uid(), employeeId: l.employeeId, kind: 'sans-solde', from: C.addDays(d, 1), to: l.to, paid: false, statut: 'accepte', reponduLe: C.today(), note: 'au-delà du solde de congés', deDemande: l.id };
            l.to = d;
            data.leaves.push(ajout);
          }
        }
        l.statut = 'accepte'; l.reponduLe = C.today(); save(true); apres();
        toastUndo(ajout || l.kind !== avant.kind ? `Demande acceptée : ${ajout ? `${pct(reste)} jours payés, la suite sans solde` : 'en absence sans solde'}, sur le pointage et le bulletin` : 'Demande acceptée : le congé se pose sur le pointage et le bulletin', () => {
          Object.keys(l).forEach(k => delete l[k]); Object.assign(l, avant);
          if (ajout) data.leaves = data.leaves.filter(x => x.id !== ajout.id);
          save(true); apres();
        });
      });
      $$('#p-body [data-dem-mod]').forEach(b => b.onclick = () => { const l = lv(b.dataset.demMod); if (l) leaveForm(l, null, apres); });
      $$('#p-body [data-dem-non]').forEach(b => b.onclick = () => {
        const l = lv(b.dataset.demNon); if (!l) return;
        if (closedBlock([l.from, l.to], 'Cette demande')) return;
        modal(`<h2>Refuser la demande</h2><p class="small muted">Ta raison reste écrite avec la demande, et sa date.</p><form id="dr"><label class="field">${lbl('Pourquoi')}<input type="text" name="raison" placeholder="ex. le fournil ne tiendrait pas la nuit"></label></form>
          <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-danger" id="dr-ok">Refuser la demande</button></div>`, (root, fermer) => {
          $('#dr-ok', root).onclick = () => {
            const r = formValues($('#dr', root)).raison;
            l.statut = 'refuse'; l.reponduLe = C.today(); if (r) l.raisonRefus = r;
            save(true); fermer(); apres();
            toastUndo('Demande refusée : ta raison reste écrite', () => { l.statut = 'demande'; delete l.reponduLe; delete l.raisonRefus; save(true); apres(); });
          };
        });
      });
    }
    // (plateforme) 1.234.0 — « Les congés » comme la maquette : une carte, une ligne par salarié (avatar), Acquis, Pris, Reste,
    // Sans solde, et le total de ce qui reste à prendre (ou à payer au départ). Le report et la maladie se disent sous le chiffre.
    function congesCompteurs(y, emps, cptPage) {
      const st = C.payrollSettings(data), auj = C.today(), dj = Number(st.leaveDaysPerYear) || 0;
      const B = emps.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr')).map(e => ({ e, b: C.leaveBalance(data, e.id, y) }));
      const tot = k => C.round3(B.reduce((a, x) => a + (Number(x.b[k]) || 0), 0));
      const vide = '<span class="muted">—</span>', jj = n => `${pct(n)} j`;
      const lig = ({ e, b }) => {
        const futur = e.hireDate && e.hireDate > auj, ss = b.byKind['sans-solde'] || 0;
        return `<tr class="clickable ${b.remaining < 0 ? 'row-warn' : ''}" data-eid="${h(e.id)}" tabindex="0"><td class="pa-cl">${avPaie(e)}<span><b>${h(e.name)}</b>${/* (1.390.464) Au téléphone, le solde se lit à droite du nom ; ce qui l'explique, dessous. */''}<small class="cg-tel">${h([`acquis ${jj(b.acquired)}`, `pris ${jj(b.taken)}`, ss ? `${jj(ss)} sans solde` : '', b.byKind.maladie ? `${jj(b.byKind.maladie)} de maladie` : ''].filter(Boolean).join(' · '))}</small></span></td>
          <td class="r nw">${b.acquired ? `<b>${jj(b.acquired)}</b>` : vide}${b.carry ? `<small>dont ${jj(b.carry)} reporté${sPl(b.carry)}</small>` : ''}</td>
          <td class="r nw">${b.taken ? `<b>${jj(b.taken)}</b>` : vide}${b.byKind.maladie ? `<small>+ ${jj(b.byKind.maladie)} de maladie</small>` : ''}</td>
          <td class="r nw">${futur ? `<b>dès ${h(MONTHS_LONG[Number(e.hireDate.slice(5, 7)) - 1])}</b>` : `<b class="${b.remaining < 0 ? 'warn-text' : ''}">${jj(b.remaining)}</b>${b.remaining < 0 ? '<small>pris en avance</small>' : ''}`}</td>
          <td class="r nw">${ss ? `<span class="statut alerte">${jj(ss)}</span>` : vide}</td></tr>`;
      };
      return `<section class="pa-carte" id="p-compteurs"><div class="pa-carte-t"><b>Les congés ${info('hr.balance')}</b><span class="mu">au ${C.fmtDate(auj)} · ${pct(dj)} ${dj > 1 ? 'jours ouvrables' : 'jour ouvrable'} par an, acquis chaque mois (À VÉRIFIER\u2060 : ta convention collective) · le droit se règle dans les Réglages</span></div>
        ${emps.length ? `<div class="scroll-x"><table class="list compact pa-liste"><thead><tr><th>Salarié</th><th class="r">Acquis en ${y}</th><th class="r">Pris</th><th class="r">Reste</th><th class="r">Sans solde</th></tr></thead>
          <tbody>${cptPage.rows.map(e => lig(B.find(x => x.e.id === e.id))).join('')}</tbody>
          <tfoot><tr class="total-row"><td><b>${pct(tot('remaining'))} jour${sPl(tot('remaining'))} restant${sPl(tot('remaining'))}</b><small>à prendre, ou à payer au départ</small></td><td class="r nw"><b>${jj(tot('acquired'))}</b></td><td class="r nw"><b>${jj(tot('taken'))}</b></td><td class="r nw"><b>${jj(tot('remaining'))}</b></td><td></td></tr></tfoot></table></div>${B.some(x => x.b.pointes.conges || x.b.pointes.maladie || x.b.pointes.sansSolde) ? '<p class="small muted pa-note" id="p-cpt-pointes">Les jours notés « Congé », « Malade » ou « Absent » dans « La journée » et « La semaine » comptent ici avec les absences saisies.</p>' : ''}${pagerBar(cptPage.pg, { noun: 'salarié' })}`
          : '<div class="empty">Aucun salarié en poste.</div>'}</section>`;
    }
    // (1.256.0) Ce que chaque sorte d'absence fait au bulletin (la maquette, « Un arrêt maladie ») : la règle de SkanFact, et ce
    // qui reste À VÉRIFIER. Une carte qu'on replie : on la lit une fois.
    function absencesRegles() {
      const R = [['maladie', 'Arrêt maladie', 'payé par défaut ; la CNAM indemnise selon ses règles (jours de carence, montant), le certificat se garde'],
        ['maternite', 'Congé de maternité', 'payé par défaut ; indemnisé par la CNAM (sa durée : À VÉRIFIER\u2060)'],
        ['accident', 'Accident du travail', 'à déclarer à la CNSS dans un délai court (À VÉRIFIER\u2060) ; se note en arrêt maladie, avec sa note'],
        ['autorisation', 'Congés exceptionnels (mariage, naissance, décès)', 'payés ; leurs durées : celles du Code du travail et de ta convention (À VÉRIFIER\u2060)'],
        ['sans-solde', 'Absence sans solde', 'retirée du brut, au jour (brut ÷ jours ouvrables)'],
        ['abandon', 'Absence injustifiée', 'retirée du brut, comme une absence sans solde']];
      return `<details class="pa-carte pa-replie" id="cg-regles"><summary class="pa-carte-t"><b>Les autres absences et ce qu'elles font</b><span class="mu">chacune a sa règle, À VÉRIFIER\u2060 avec ton comptable</span></summary>
        <ul class="pa-regles">${R.map(([k, t, d]) => `<li><b>${h(t)}</b><span>${h(d)}</span></li>`).join('')}</ul></details>`;
    }
    // Les avances et les prêts en cours, sous les congés (la maquette) : une barre par retenue, la dernière dite.
    function avancesEnCours() {
      const tout = C.advancesOf(data), open = tout.filter(a => !a.done);
      return `<section class="pa-carte" id="cg-avances"><div class="pa-carte-t"><b>Les avances et les prêts ${info('hr.advance')}</b><span class="mu">${open.length ? `${open.length} en cours · ${C.money(C.round3(open.reduce((x, a) => x + a.remaining, 0)), cur)} à récupérer` : 'aucune en cours'}</span>
          <span class="pa-carte-g">${C.activeEmployees(data).length > 1 ? '<button type="button" class="btn btn-sm" id="cg-av-equipe">Pour toute l\'équipe…</button>' : ''}<button type="button" class="btn btn-sm" id="cg-new-av">Une avance ou un prêt…</button></span></div>
        ${open.length ? `<ul class="pa-av-l">${open.map(a => avanceLigneHtml(a, cur)).join('')}</ul>` : ''}
        <p class="small muted pa-note-c">Chaque retenue se pose toute seule sur son bulletin. Au départ, ce qui reste se règle avec le solde de tout compte (À VÉRIFIER\u2060 avec ton comptable : ce qui peut se retenir).${tout.length > open.length ? ` <button type="button" class="lien" id="cg-av-tout">Toutes, avec les ${pl(tout.length - open.length, 'soldée')}…</button>` : tout.length ? ' <button type="button" class="lien" id="cg-av-tout">La liste…</button>' : ''}</p></section>`;
    }
    function drawLeaves() {
      const y = Number(s.year);
      // (1.390.464) Avec celles qu'on a notées au pointage : « Aucun congé ni absence enregistré cette année » se lisait sous un solde qui en
      // comptait trois.
      const all = C.leavesOf(data, '', y).concat(C.absencesNotees(data, y).map(l => ({ ...l, notee: true }))).sort((a, b) => (b.from || '').localeCompare(a.from || ''));
      const absPage = paginate(all, s.absences);
      const emps = C.activeEmployees(data);
      const cptPage = paginate(emps.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr')), s.compteurs);
      const mc = Number(s.moisCal || (String(y) === C.today().slice(0, 4) ? Number(C.today().slice(5, 7)) : 1));
      $('#p-body').innerHTML = `${congesDemandes()}${congesCalendrier(y, mc)}
        ${congesCompteurs(y, emps, cptPage)}${absencesRegles()}
        ${/* 10.12.0 — « 0 enregistrement » au-dessus d'un état vide qui dit déjà qu'il n'y a rien : un
             compte n'a rien à faire au-dessus du vide (7.0.0). */''}
        <section class="pa-carte" id="cg-annee"><div class="pa-carte-t"><b>Congés et absences de ${h(s.year)}</b>${all.length ? `<span class="mu">${pl(all.length, 'ligne')}, les plus récentes d'abord</span>` : ''}</div>
          ${all.length ? `<div class="scroll-x"><table class="list compact pa-liste"><thead><tr>
            <th>Salarié</th><th>Nature</th><th>Du</th><th>Au</th><th class="r">Jours</th><th>Effet</th><th>Motif</th></tr></thead><tbody>
            ${/* 10.12.0 — la seule liste de la Paie dont la ligne ne s'ouvrait pas au clic : il fallait
                 viser un « Modifier » au bout de la ligne. Une absence s'ouvre comme une facture. */''}
            ${absPage.rows.map(l => { const e = employeeById(l.employeeId) || {};
              return `<tr class="clickable" ${l.notee ? `data-note="${h(l.employeeId)}|${h(l.from)}" title="Notée au pointage : elle se change sur son mois, jour par jour"` : `data-lv="${h(l.id)}" title="Modifier cette absence"`} tabindex="0"><td><strong>${h(e.name || '')}</strong><small class="cg-tel">${h(`${l.kindLabel}, ${l.from === l.to ? `le ${C.fmtDate(l.from)}` : `du ${C.fmtDate(l.from)} au ${C.fmtDate(l.to)}`}`)}</small></td><td>${h(l.kindLabel)}</td>
                <td class="nw">${C.fmtDate(l.from)}</td><td class="nw">${C.fmtDate(l.to)}</td>
                <td class="r nw">${pct(l.days)}</td>
                <td>${l.statut === 'demande' ? '<span class="statut attire">demandée</span>' : l.statut === 'refuse' ? `<span class="statut">refusée${l.reponduLe ? ` le ${C.fmtDate(l.reponduLe)}` : ''}</span>${l.raisonRefus ? `<small class="muted"> ${h(l.raisonRefus)}</small>` : ''}` : l.paid ? '<span class="ok-text">payée</span>' : effetNonPayee(l)}</td>
                <td>${l.notee ? '<span class="muted">notée au pointage</span>' : h(l.note || '')}</td></tr>`;
            }).join('')}
          </tbody></table></div>${pagerBar(absPage.pg, { noun: 'ligne' })}`
            : '<div class="empty">Aucun congé ni absence cette année. Une absence non payée se retire toute seule du bulletin du mois concerné.</div>'}
        </section>`;
      const ouvrirLigne = (sel, ouvrir) => $$(`#cg-annee ${sel}`).forEach(b => { b.onclick = () => ouvrir(b); b.onkeydown = ev => { if (ev.key === 'Enter') ouvrir(b); }; });
      ouvrirLigne('[data-lv]', b => leaveForm(data.leaves.find(x => x.id === b.dataset.lv), null, () => draw()));
      ouvrirLigne('[data-note]', b => { const [id, iso] = b.dataset.note.split('|'); s.year = iso.slice(0, 4); s.month = String(Number(iso.slice(5, 7))); s.moisTouche = true; s.ptSal = id; allerVue('pt-salarie'); });
      if (all.length) bindPager($('#cg-annee'), s.absences, () => drawLeaves(), '#cg-annee');
      $$('#p-body tr[data-eid]').forEach(tr => tr.onclick = e2 => { if (e2.target.closest('button')) return; navigate('#/salarie/' + tr.dataset.eid); });
      if ($('#p-compteurs')) bindPager($('#p-compteurs'), s.compteurs, () => drawLeaves(), '#p-compteurs');
      lierConges(() => draw());
    }

    function drawAdvances() {
      const all = C.advancesOf(data);
      const open = all.filter(a => !a.done);
      const avPage = paginate(all, s.av);
      // (1.256.0) Les avances en cours (la frise des retenues) en tête, puis toutes : la sous-vue « Avances et prêts » des salariés.
      $('#p-body').innerHTML = `${avancesEnCours()}
        <div class="panel"><h2>Toutes les avances et les prêts ${info('hr.advance')}</h2>
          ${/* 10.12.0 — « 0 en cours sur 0 » au-dessus d'un état vide (même faute que les absences). */''}
          ${all.length ? `<div class="filters"><span class="small muted">${open.length} en cours sur ${all.length}${open.length ? ` · ${C.money(C.round3(open.reduce((a, x) => a + x.remaining, 0)), cur)} restant à récupérer` : ''}</span></div>` : ''}
          ${all.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
            <th>Salarié</th><th>Date</th><th class="r">Avancé</th><th class="r">Par mois</th><th class="r">Remboursé</th><th class="r">Reste</th><th>Note</th></tr></thead><tbody>
            ${/* 10.12.0 — une avance EN COURS se peignait en orange : c'est son état normal, jusqu'à la
                 dernière retenue (8.0.1 : du rouge sur une situation normale apprend à ignorer le
                 rouge). La ligne s'ouvre au clic, comme toute liste ; l'explication vit dans la bulle
                 du titre — la phrase sous le tableau la recopiait mot pour mot (9.4.9). */''}
            ${avPage.rows.map(a => { const e = employeeById(a.employeeId) || {};
              return `<tr class="clickable" data-av="${h(a.id)}" title="Modifier cette avance">
                <td><strong>${h(e.name || '')}</strong><small class="muted"> ${a.kind === 'pret' ? 'prêt' : 'avance'}</small>${!a.done && a.monthly > 0 ? `<div class="pa-ech" title="${pl(Math.ceil(a.amount / a.monthly), 'retenue')} de ${C.money(a.monthly, cur)}">${Array.from({ length: Math.min(24, Math.ceil(a.amount / a.monthly)) }, (_, k) => `<i class="${k < Math.round(a.repaid / a.monthly) ? 'fait' : ''}"></i>`).join('')}</div>` : ''}</td><td class="nw">${C.fmtDate(a.date)}${a.debut ? `<small class="muted"> retenues dès ${h(MONTHS_LONG[Number(a.debut.slice(5, 7)) - 1])} ${h(a.debut.slice(0, 4))}</small>` : ''}</td>
                <td class="r nw">${C.money(a.amount, cur)}</td><td class="r nw">${C.money(a.monthly, cur)}</td>
                <td class="r nw">${C.money(a.repaid, cur)}</td>
                <td class="r nw">${a.done ? '<span class="ok-text">soldée</span>' : `<strong>${C.money(a.remaining, cur)}</strong>`}</td>
                <td>${h(a.note || '')}</td></tr>`;
            }).join('')}
          </tbody></table></div>${pagerBar(avPage.pg, { noun: 'avance' })}`
            : '<div class="empty">Aucune avance. Une avance sur salaire se rembourse par retenues mensuelles sur les bulletins suivants.</div>'}
        </div>`;
      $$('#p-body [data-av]').forEach(b => { b.onclick = () => advanceForm(data.advances.find(x => x.id === b.dataset.av), null, () => draw()); b.onkeydown = ev => { if (ev.key === 'Enter') b.click(); }; });
      if ($('#cg-new-av')) $('#cg-new-av').onclick = () => advanceForm(null, null, () => draw());
      if ($('#cg-av-equipe')) $('#cg-av-equipe').onclick = () => avanceEquipeFenetre(() => draw());
      if ($('#cg-av-tout')) $('#cg-av-tout').hidden = true;
      bindPager($('#p-body'), s.av, () => drawAdvances(), '#p-body');
    }

    function drawRegister() {
      const reg = C.staffRegister(data);
      const regPage = paginate(reg, s.reg), docsTous = data.employees.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr')), docsPage = paginate(docsTous, s.regDocs);
      $('#p-body').innerHTML = `
        <div class="panel"><h2>Registre du personnel ${info('hr.register')}</h2>
          <p class="small muted mb">La liste que l'inspection du travail peut demander : qui a travaillé chez toi, à quel poste, sous quel contrat, et entre quelles dates. <em>À VÉRIFIER\u2060 : la forme exacte du registre et son mode de tenue relèvent du code du travail.</em></p>
          ${reg.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
            <th>N°</th><th>Nom</th><th>CIN</th><th>CNSS</th><th>Emploi</th><th>Contrat</th><th>Entrée</th><th>Sortie</th><th class="r">Brut</th></tr></thead><tbody>
            ${regPage.rows.map(r => `<tr class="clickable${r.active ? '' : ' muted'}" data-eid="${h(r.id)}" title="Ouvrir la fiche ${deNomP(h(r.name))}">
              <td>${r.n}</td><td><strong>${h(r.name)}</strong></td><td class="nw">${h(r.cin) || '—'}</td><td class="nw">${h(r.cnss) || '—'}</td>
              <td>${h(r.position)}</td><td>${h(r.contract)}</td>
              <td class="nw">${r.hireDate ? C.fmtDate(r.hireDate) : '—'}</td>
              <td class="nw">${r.endDate ? C.fmtDate(r.endDate) : '<span class="ok-text">en poste</span>'}</td>
              <td class="r nw">${salaireDit(r, cur)}</td></tr>`).join('')}
          </tbody></table></div><div id="reg-pg">${pagerBar(regPage.pg, { noun: 'salarié' })}</div>
          <div class="inline mt"><button class="btn" id="reg-csv">Exporter en CSV</button></div>`
            : '<div class="empty">Aucun salarié.</div>'}
        </div>
        <div class="panel"><h2>Documents à remettre ${info('hr.doc')}</h2>
          <p class="small muted mb">Attestation de travail, certificat de travail, solde de tout compte : générés au même format que tes autres documents, et prêts à signer.</p>
          ${data.employees.length ? `<div>${docsPage.rows.map(e => `
            <div class="inline mb"><strong style="min-width:200px;display:inline-block">${h(e.name)}</strong>
              <button class="btn btn-sm" data-hr="${h(e.id)}">Établir un document…</button></div>`).join('')}</div><div id="reg-docs-pg">${pagerBar(docsPage.pg, { noun: 'salarié' })}</div>`
            : '<div class="empty">Aucun salarié.</div>'}
        </div>`;
      $$('#p-body [data-hr]').forEach(b => b.onclick = () => hrDocForm(employeeById(b.dataset.hr), () => draw()));
      if ($('#reg-pg')) bindPager($('#reg-pg'), s.reg, () => drawRegister(), '#p-body');
      if ($('#reg-docs-pg')) bindPager($('#reg-docs-pg'), s.regDocs, () => drawRegister(), '#reg-docs-pg');
      // Le registre NOMME des personnes : chaque ligne ouvre sa fiche, comme la liste des Salariés
      // (7.15.0 — un écran qui nomme un ensemble doit pouvoir l'ouvrir).
      $$('#p-body tr[data-eid]').forEach(tr => tr.onclick = () => navigate('#/salarie/' + tr.dataset.eid));
      if ($('#reg-csv')) $('#reg-csv').onclick = async () => {
        const cols = [{ key: 'n', label: 'N°' }, { key: 'name', label: 'Nom' }, { key: 'cin', label: 'CIN' },
          { key: 'cnss', label: 'N° CNSS' }, { key: 'position', label: 'Emploi' }, { key: 'contract', label: 'Contrat' },
          { key: 'hireDate', label: 'Entrée', type: 'date' }, { label: 'Sortie', get: r => r.endDate ? C.fmtDate(r.endDate) : '' },
          { key: 'grossSalary', label: 'Brut mensuel', type: 'money' },
          // (1.390.426) Payé à la journée ou à l'heure : son prix, à côté de ce que ferait un mois complet.
          ...(reg.some(r => r.payeAu) ? [{ label: 'Payé', get: r => (r.payeAu ? `${C.money(r.taux, '')} par ${uniteT(r.payeAu)}` : 'par mois') }] : [])];
        const f = await bridge.saveText(`registre-personnel-${C.today()}.csv`, C.toCsv(reg, cols));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
    }

    // Le fichier CNSS du trimestre : ce qui l'empêche de sortir, nommé case par case avec le geste qui
    // le lève (le matricule de l'entreprise se renseigne déjà par « Le renseigner » au-dessus) ; les
    // avertissements, une ligne par salarié ; puis le bouton. Même mise en page que le Cabinet.
    function blocFichierCnss(f, enCours) {
      if (!f) return '';
      const fiche = (id, champ, lab) => `<button type="button" class="btn btn-sm" data-cn-sal="${h(id)}" data-cn-champ="${h(champ)}">${h(lab)}</button>`;
      const champDe = { cnss: 'cnss', cin: 'cin', identite: 'cnssName' };
      // Le matricule VIDE est déjà dit par #cn-employeur, avec « Le renseigner » ; mal écrit, il se dit ici.
      const refus = f.refus.filter(r => !(r.champ === 'employeur' && !(company().cnss || '').trim()));
      // (1.387.14, issue 10, CABPAIE-30) Une ligne par salarié, ses motifs à la suite (le moteur les range) : un n° CNSS
      // et un CIN faux faisaient deux lignes et deux boutons vers la même fiche.
      const lignesRefus = (f.refusParSalarie || f.refus).filter(r => !(r.champ === 'employeur' && !(company().cnss || '').trim()));
      const court = { identite: 'identité reprise du nom de la fiche', cin: 'CIN absent (la case part vide)' };
      const par = [];
      f.avertissements.forEach(a => { let g = par.find(x => x.id === a.salarieId); if (!g) par.push(g = { id: a.salarieId, nom: a.nom, champs: [] }); g.champs.push(a.champ); });
      return `<div class="mt" id="cn-fichier-bloc">
        ${refus.length ? `<div class="warn-box mb"><div><b>Le fichier CNSS attend ${h(pl(refus.length, 'correction'))}</b> — il ne sort pas tant qu'une ligne est fausse : le portail le refuserait.</div>
          ${lignesRefus.map(r => `<div class="ctrl-geste"><span>${r.nom ? `<b>${h(r.nom)}</b> — ` : ''}${h((r.motifs || [r.motif]).join(' '))}</span>${r.salarieId && champDe[r.champ] ? fiche(r.salarieId, champDe[r.champ], `Ouvrir la fiche ${deNomP(r.nom)}…`) : r.champ === 'code' || r.champ === 'employeur' ? `<button type="button" class="btn btn-sm" data-cn-regl="${r.champ === 'code' ? 'cnssCode' : 'cnss'}">${r.champ === 'code' ? 'Corriger le code d\'exploitation…' : 'Corriger le matricule CNSS…'}</button>` : ''}</div>`).join('')}</div>` : ''}
        ${/* (1.248.1) Les fiches au même manque se disent en UNE phrase, un bouton par personne : cinq lignes presque pareilles
              noyaient le refus qui, lui, bloque (recette du 02/11). */''}
        ${par.length ? `<div class="small mb" id="cn-avert">${[...new Set(par.map(g => g.champs.join('+')))].map(sig => {
          const gs = par.filter(g => g.champs.join('+') === sig), quoi = h(gs[0].champs.map(c => court[c] || c).join(' · '));
          return gs.length === 1 ? `<div class="ctrl-geste"><span><b>${h(gs[0].nom)}</b> — ${quoi}</span>${fiche(gs[0].id, gs[0].champs.includes('identite') ? 'cnssName' : 'cin', 'Compléter sa fiche…')}</div>`
            : (boutons => (gs.length > 3
              // (1.390.465) Au-delà de trois, un bouton par salarié faisait une page de boutons au-dessus du fichier : ils s'ouvrent d'un clic.
              ? `<details class="cn-groupe"><summary><b>${gs.length} fiches</b> — ${quoi} <span class="cn-voir">Voir lesquelles</span></summary><div class="ctrl-geste">${boutons}</div></details>`
              : `<div class="ctrl-geste cn-groupe"><span><b>${gs.length} fiches</b> — ${quoi} :</span>${boutons}</div>`))(gs.map(g => fiche(g.id, g.champs.includes('identite') ? 'cnssName' : 'cin', `${g.nom}…`)).join(''));
        }).join('')}
          <div class="muted">Le fichier sort quand même. <b>À VÉRIFIER\u2060</b> : la CNSS demande l'identité « prénom, prénom du père, nom » comme sur la carte d'assuré (le nom de jeune fille pour une femme mariée), et le portail peut refuser un CIN vide.</div></div>` : ''}
        ${/* Un trimestre en cours n'a pas encore tous ses bulletins : le fichier se fabrique une fois le
              trimestre TERMINÉ, par la même règle que « Marquer déposée » (10.12.0) — la raison est dite
              juste au-dessus (#cn-en-cours). */''}
        <div class="ctrl-geste"><button type="button" class="btn btn-sm" id="cn-fichier" ${f.ok && !enCours ? '' : `disabled title="${h(enCours || 'Corrige d\'abord ce qui est signalé au-dessus.')}"`}>Fabriquer le fichier CNSS…</button>
          <span class="small muted">Au format ${h(f.format)} de la télédéclaration des salaires. <b>À VÉRIFIER\u2060</b> : contrôle-le sur le portail CNSS avant de valider le dépôt — SkanFact ne dépose rien.</span>${info('soc.fichierCnss')}</div>
      </div>`;
    }

    // (1.390.465) La déclaration montrée sous la liste : celle du mois, la CNSS du trimestre, ou l'année. Une à la fois : les trois s'empilaient,
    // salarié par salarié, quatre écrans à l'ordinateur et quatorze au téléphone pour en préparer une.
    const vueDeclaration = () => (['mois', 'cnss', 'annee'].includes(s.decl) ? s.decl : 'mois');
    function drawDeclarations() {
      const y = Number(s.year);
      const { yq, q } = trimDecl(), ya = anDecl(), anDit = a => (a === Number(C.today().slice(0, 4)) ? '' : ` ${a}`);
      const cn = C.cnssDeclaration(data, yq, q);
      // (plateforme) 1.61.0 — l'état récapitulatif des salaires déclarés du trimestre, et ce que la paie du mois choisi
      // ajoute à la déclaration mensuelle.
      const etat = C.etatRecapitulatifCnss(data, company(), yq, q);
      // La déclaration mensuelle s'ouvre sur le mois qu'on déclare maintenant (le mois écoulé, dû le 28 de ce mois-ci),
      // pas sur celui des bulletins : vu à l'écran le 19 octobre, elle s'ouvrait sur octobre, vide, quand celle de
      // septembre était à déposer.
      const auj = C.today(), ty = Number(auj.slice(0, 4)), tm = Number(auj.slice(5, 7));
      const dmChoisi = Number(s.moisDeclare) || (y === ty ? Math.max(1, tm - 1) : y < ty ? 12 : 1);
      // (1.257.0) La bande des douze mois choisit le mois en cours (novembre) : sans bulletin, il n'a rien à déclarer ;
      // la carte montre alors le mois qu'on déclare maintenant (octobre, dû le 28/11), et le dit.
      // (1.390.480) En janvier, celle à faire maintenant est de décembre, l'an passé.
      const [ya1, ma1] = dmChoisi > 1 ? [y, dmChoisi - 1] : [y - 1, 12];
      const dmRepli = y === ty && dmChoisi >= tm && !C.payslipsOf(data, y, dmChoisi).length && C.payslipsOf(data, ya1, ma1).length > 0;
      const [yd, dmMois] = dmRepli ? [ya1, ma1] : [y, dmChoisi];
      const dm = C.declarationMensuelleSalaires(data, yd, dmMois);
      // 10.14.1 (DECL D2) — le fichier de télédéclaration du trimestre, par le moteur du Cabinet.
      // Ses refus se lisent AVANT le geste (9.4.2) et le bouton s'éteint par le même verdict (9.4.5).
      const fichier = cn.rows.length ? C.fichierCnssEntreprise(data, company(), yq, q) : null;
      const an = C.employerAnnual(data, ya, company());
      const due = C.socialDue(data);
      const filed = id => (data.socialFilings || []).find(f => f.id === id);
      // E-04 (rapport QA) — un trimestre qui compte un bulletin IMPOSSIBLE (net négatif, enregistré
      // avant la garde de la 10.10.0) additionnait ses cotisations négatives et proposait « Marquer
      // déposée » à côté de « − 168,970 DT ». Le bouton s'éteint en disant pourquoi, et le motif se lit
      // au-dessus des boutons (9.4.5), avec le nom du salarié et le mois à rouvrir.
      const impossibles = C.bulletinsImpossibles(data);
      const raisonCnss = (yy, qq) => {
        const l = impossibles.filter(b => Number(b.year) === yy && Math.ceil(Number(b.month) / 3) === qq);
        if (!l.length) return '';
        const qui = l.map(b => `${(employeeById(b.employeeId) || {}).name || 'un salarié'} (${C.monthLabel(`${b.year}-${String(b.month).padStart(2, '0')}-01`)})`).join(', ');
        return `Ce trimestre compte ${pl(l.length, 'bulletin')} au net négatif — ${qui} : ${l.length > 1 ? 'corrige-les' : 'corrige-le'} avant de déposer, sinon la déclaration porte des cotisations fausses.`;
      };
      const raisonDe = id => { const m = /^cnss-(\d{4})-T(\d)$/.exec(id || ''); return m ? raisonCnss(Number(m[1]), Number(m[2])) : ''; };
      // 10.12.0 — « Marquer déposée » en VERT sur le trimestre en cours et sur l'année en cours : on
      // déclare une période TERMINÉE (règle de la même version pour le rappel), sinon il manquerait ses
      // derniers bulletins — et la mention « déposée » figerait une déclaration incomplète. Le bouton
      // s'éteint en disant jusqu'à quand, et le motif se lit au-dessus des boutons (9.4.5).
      const finTrimestre = (yy, qq) => qq >= 4 ? `${yy}-12-31` : C.addDays(`${yy}-${String(qq * 3 + 1).padStart(2, '0')}-01`, -1);
      const pasFini = (fin, quoi, fem) => C.today() <= fin ? `${quoi} se termine le ${C.fmtDate(fin)} : on ${fem ? 'la' : 'le'} déclare une fois ${fem ? 'terminée' : 'terminé'}, sinon il manquerait ses derniers bulletins.` : '';
      const enCoursCnss = pasFini(finTrimestre(yq, q), `Le ${C.quarterLabel(q)} ${yq}`, false);
      const enCoursDm = pasFini(C.addDays(`${yd}-${String(dmMois).padStart(2, '0')}-01`, C.daysInMonth(yd, dmMois) - 1), `${MONTHS_LONG[dmMois - 1].charAt(0).toUpperCase()}${MONTHS_LONG[dmMois - 1].slice(1)} ${yd}`, false);
      const enCoursAnnee = pasFini(`${ya}-12-31`, `L'année ${ya}`, true);
      // Noter une déclaration déposée est un clic sans question — et c'est bien ainsi, on le fait
      // douze fois par an. Mais la ligne quitte aussitôt le panneau « À déposer », donc le bouton
      // qui retire la mention n'est plus là où on vient de cliquer : il faut descendre au bon
      // panneau et retrouver le bon trimestre. D'où le « Annuler » sous la main.
      const mark = async (id, label) => {
        const f = filed(id);
        // (plateforme) 1.228.0 — la CNSS d'un trimestre et les retenues d'un mois se notent DÉPOSÉES ET PAYÉES : le montant
        // sort de la trésorerie et solde la dette du grand livre. La déclaration annuelle, elle, ne fait rien payer.
        if (!f && /^(cnss|dm)-/.test(id)) return payerDeclarationFenetre(id, label);
        if (f) return retirerDeclarationSociale(id, label, draw);
        data.socialFilings.push({ id, filedAt: C.today(), label });
        save(true); draw();
        toastUndo(`Noté : ${label} est déposée.`, () => {
          data.socialFilings = (data.socialFilings || []).filter(x => x.id !== id);
          save(true); draw();
        });
      };
      const modeD = paieMode();
      // (1.355.6) La déclaration que le cabinet a déposée se lit dans ses livres : quand ils arrivent, l'onglet se redessine —
      // jamais sous une fenêtre ni pendant une saisie (1.355.7 : la même fonction que la frise et la pastille du mois).
      const relireDepot = relireDepotPaie;
      // (plateforme) 1.227.0 — « Ce que tu verses, et quand » (la maquette) : le trimestre CNSS passé, la déclaration du mois
      // écoulé, le trimestre en cours, la déclaration annuelle. Les montants viennent des mêmes fonctions que les panneaux
      // en dessous (deux écrans, un chiffre) ; les dates sont celles des réglages, À VÉRIFIER.
      const verses = (() => {
        const cq = Math.ceil(tm / 3), pq = cq === 1 ? 4 : cq - 1, py = cq === 1 ? ty - 1 : ty;
        const me = tm === 1 ? 12 : tm - 1, ye = tm === 1 ? ty - 1 : ty;
        const cP = C.cnssDeclaration(data, py, pq), cC = C.cnssDeclaration(data, ty, cq), dE = C.declarationMensuelleSalaires(data, ye, me), dC = C.declarationMensuelleSalaires(data, ty, tm);
        const fP = filed(`cnss-${py}-T${pq}`), fE = filed(`dm-${ye}-${String(me).padStart(2, '0')}`);
        const dit = f => f.paidDate ? `payée le ${C.fmtDate(f.paidDate)}` : `déposée le ${C.fmtDate(f.date || f.filedAt || '')}`.replace(/ le $/, '');
        const idP = `cnss-${py}-T${pq}`, idE = `dm-${ye}-${String(me).padStart(2, '0')}`;
        const depE = !fE ? depotDeLaDeclaration(idE, relireDepot) : null, payeE = !!(depE && depE.payeeLe);
        // (1.248.1) Une ligne notée payée garde sa référence et son geste de retour : le « Annuler » du message s'efface en
        // six secondes, et une date ou un compte faux ne se corrigeait plus que trois panneaux plus bas (recette du 02/11).
        const refDe = (f, d0) => f && f.reference ? `réf. ${f.reference}` : d0;
        const retirer = (id, lab) => `<button type="button" class="btn btn-sm btn-ghost" data-file-v="${h(id)}" data-lab="${h(lab)}">${(filed(id) || {}).parCabinet ? 'Retirer le paiement…' : 'Retirer la mention…'}</button>`;
        // (plateforme) 1.234.0 — plus de panneau « À déposer » (la maquette) : le geste vit sur la ligne de ce qu'on verse.
        // Ce qui reste dû d'avant (un trimestre oublié, l'année passée) s'ajoute en tête, avec le même geste.
        const geste = (id, lab, payer) => `<button type="button" class="btn btn-sm" data-file="${h(id)}" data-lab="${h(lab)}"${raisonDe(id) ? ` disabled title="${h(raisonDe(id))}"` : ''}>${/^employeur-/.test(id) ? 'Marquer déposée' : payer ? 'Marquer payée…' : 'Marquer déposée et payée…'}</button>`;
        // (1.390.349, essai comptable T42) La déclaration annuelle annonce « un salarié par ligne » : « Voir l'état » le montre,
        // l'année de la déclaration choisie et son panneau à l'écran. Seul « Marquer déposée » y menait.
        const voirEtat = an2 => `<button type="button" class="btn btn-sm btn-ghost" data-dc-voir="annee:${h(an2)}">Voir l'état</button>`;
        // (1.390.465) Chaque ligne ouvre SA déclaration, dessous : son mois, son trimestre. Ce qui court encore se regarde, le reste se prépare.
        const preparer = (cle, enCours) => `<button type="button" class="btn btn-sm${enCours ? ' btn-ghost' : ''}" data-dc-voir="${h(cle)}">${enCours ? 'Voir' : 'Préparer'}</button>`;
        const deMois = m => `${/^[aeiouyéè]/i.test(MONTHS_LONG[m - 1]) ? 'd\'' : 'de '}${MONTHS_LONG[m - 1]}`;
        // (1.390.393, Y45) Les déclarations des mois d'avant, échues et pas faites, douze mois en arrière : la liste sautait mars, en
        // retard depuis le 28 avril. Qui la dépose se dit comme à la Comptabilité : le cabinet, quand les déclarations lui sont confiées.
        const auCabinet = tvaChezCabinet();
        const moisDus = [];
        for (let k = 13; k >= 2; k--) {
          const ym = C.addMonths(`${ty}-${String(tm).padStart(2, '0')}-01`, -k, 1).slice(0, 7), yy = Number(ym.slice(0, 4)), mm = Number(ym.slice(5, 7));
          if (ym < premierMoisPaie) continue;
          const d = declarationDuMois(yy, mm);
          if (d.etat !== 'a-faire' || !d.passee) continue;
          moisDus.push(['echeance', `Déclaration ${deMois(mm)}${yy === ty ? '' : ` ${yy}`} : retenues et taxes sur les salaires`, d.depot ? `déposée le ${C.fmtDate(d.depot.le)} par ton cabinet · il te reste à la verser` : auCabinet ? 'pas encore déposée par ton cabinet · tu verses le montant' : 'pas encore notée déposée',
            `avant le ${C.fmtDate(d.dE.dueDate)}`, d.dE.total, true, preparer(`mois:${yy}:${mm}`) + geste(`dm-${ym}`, `les retenues et taxes sur les salaires ${deMois(mm)} ${yy}`, !!d.depot || auCabinet).replace(/ data-file=/, ' data-file-v='), d.dE.dueDate]);
        }
        const avant = due.filter(x => x.id !== idP && x.id !== idE).map(x => ['echeance', x.label, x.kind === 'employeur' ? 'un salarié par ligne, ses salaires et ses retenues' : 'pas encore notée déposée', `avant le ${C.fmtDate(x.dueDate)}`, x.amount || null, !!x.late, (x.kind === 'employeur' ? voirEtat(x.year) : preparer(`cnss:${x.year}:${x.quarter}`)) + geste(x.id, x.label), x.dueDate]);
        // (1.355.6) Personne n'était encore embauché (ou tous étaient partis) sur ce trimestre : il n'y a rien à verser, et
        // « la paie était tenue ailleurs ? » serait une fausse question — la boulangerie qui embauche Hédi le 1er octobre lisait
        // la CNSS du 3e trimestre sous ce doute. Le Cabinet dit déjà « il n'y a rien à déclarer » ; la ligne disparaît.
        const presentsDu = (y, q) => { const d = `${y}-${String(q * 3 - 2).padStart(2, '0')}-01`, f = `${y}-${String(q * 3).padStart(2, '0')}-31`; return (data.employees || []).some(e => (!e.hireDate || e.hireDate <= f) && (!e.endDate || e.endDate >= d)); };
        const L = avant.concat(moisDus).concat([
          // (1.248.0) Un trimestre sans aucun bulletin dans SkanFact n'est pas « 0,000 DT en retard » : la paie était tenue
          // ailleurs (ou pas encore saisie) ; on le dit, sans montant ni retard (recette du 02/11).
          ...(!fP && !cP.slips ? (!presentsDu(py, pq) ? [] : [['echeance', `CNSS du ${C.quarterLabel(pq)} ${py}`, 'aucun bulletin dans SkanFact pour ce trimestre : la paie était tenue ailleurs ?', `avant le ${C.fmtDate(cP.dueDate)}`, null, false, '', cP.dueDate]]) : [[fP ? 'coche' : 'echeance', `CNSS du ${C.quarterLabel(pq)} ${py}`, refDe(fP, `${pl(cP.employees, 'salarié')} · ${pl(cP.slips, 'bulletin')}`), fP ? dit(fP) : `avant le ${C.fmtDate(cP.dueDate)}`, cP.total, !fP && cP.dueDate < auj, preparer(`cnss:${py}:${pq}`, !!fP) + (fP ? retirer(idP, `la déclaration CNSS du ${C.quarterLabel(pq)} ${py}`) : due.some(x => x.id === idP) ? geste(idP, `la déclaration CNSS du ${C.quarterLabel(pq)} ${py}`) : ''), cP.dueDate]]),
          [fE || payeE ? 'coche' : 'echeance', `Déclaration ${/^[aeiouyéè]/i.test(MONTHS_LONG[me - 1]) ? 'd\'' : 'de '}${MONTHS_LONG[me - 1]} : retenues et taxes sur les salaires`, refDe(fE, fE && fE.parCabinet ? `déposée le ${C.fmtDate(fE.filedAt)} par ton cabinet` : payeE ? `déposée le ${C.fmtDate(depE.le)} et payée par ton cabinet` : depE ? `déposée le ${C.fmtDate(depE.le)} par ton cabinet · il te reste à la verser` : auCabinet && modeD === 'sans' ? 'ton cabinet la dépose avec la TVA du mois · tu verses le montant' : modeD === 'sans' ? 'tu la déposes avec la TVA du mois' : 'ton cabinet la prépare · tu verses le montant'), fE ? dit(fE) : payeE ? `payée le ${C.fmtDate(depE.payeeLe)}` : `avant le ${C.fmtDate(dE.dueDate)}`, dE.total, !fE && !payeE && dE.dueDate < auj, (dE.salaries ? preparer(`mois:${ye}:${me}`, !!fE || payeE) : '') + (payeE && !fE ? '' : fE ? retirer(idE, `les retenues et taxes sur les salaires ${/^[aeiouyéè]/i.test(MONTHS_LONG[me - 1]) ? 'd\'' : 'de '}${MONTHS_LONG[me - 1]} ${ye}`) : dE.salaries ? geste(idE, `les retenues et taxes sur les salaires ${/^[aeiouyéè]/i.test(MONTHS_LONG[me - 1]) ? 'd\'' : 'de '}${MONTHS_LONG[me - 1]} ${ye}`, !!depE || auCabinet).replace(/ data-file=/, ' data-file-v=') : ''), dE.dueDate],
          // (1.251.0) Le mois en cours, comme le trimestre en cours : ce que ses bulletins déjà établis ajouteront.
          ['echeance', `Déclaration ${/^[aeiouyéè]/i.test(MONTHS_LONG[tm - 1]) ? 'd\'' : 'de '}${MONTHS_LONG[tm - 1]} : retenues et taxes sur les salaires`, `en cours : ${pl(dC.salaries, 'bulletin')} jusqu'ici`, `avant le ${C.fmtDate(dC.dueDate)}`, dC.salaries ? dC.total : null, false, dC.salaries ? preparer(`mois:${ty}:${tm}`, true) : '', dC.dueDate],
          ['echeance', `CNSS du ${C.quarterLabel(cq)} ${ty}`, `en cours : ${pl(cC.slips, 'bulletin')} jusqu'ici`, `avant le ${C.fmtDate(cC.dueDate)}`, cC.total, false, cC.slips ? preparer(`cnss:${ty}:${cq}`, true) : '', cC.dueDate],
          ['echeance', `Déclaration annuelle d'employeur ${ty}`, 'un salarié par ligne, ses salaires et ses retenues', `avant le ${C.fmtDate(C.dateLimiteSociale(data, 'employeur', ty))}`, null, false, C.employerAnnual(data, ty, company()).rows.length ? voirEtat(ty) : '', C.dateLimiteSociale(data, 'employeur', ty)]])
          // (1.390.480) Dans l'ordre des dates : de janvier à avril, la déclaration annuelle de l'année finie (avant le 30 avril) passait avant la CNSS du 15 janvier.
          .sort((a, b) => a[7].localeCompare(b[7]));
        return `<section class="pa-carte" id="dc-verses"><div class="pa-carte-t"><b>Ce que tu verses, et quand ${info('soc.due')}</b><span class="mu">les dates : celles de tes réglages</span></div>
          <ul class="pa-ctl">${L.map(([ic, t2, d, q2, mt, tard, g]) => `<li class="${ic === 'coche' ? 'ok' : ''}${g ? ' pa-ctl-g' : ''}">${lfIc(ic, 16, 2)}<span><b>${h(t2).replace(/ : retenues et taxes sur les salaires$/, '<i class="dc-suite"> : retenues et taxes sur les salaires</i>')}</b><small>${h(d)}</small></span><span class="pa-q${tard ? ' ambre' : ''}">${h(q2)}</span><b class="pa-mt">${mt == null ? '—' : montantU(mt, cur)}</b>${/* (1.390.422, constat 112) Les gestes d'une ligne tiennent dans UNE case : la déclaration annuelle en porte deux, et le second, sixième enfant d'une grille à cinq colonnes, tombait à la ligne sous l'icône et sortait du cadre par la gauche. */''}${g ? `<div class="dc-gestes">${g}</div>` : ''}</li>`).join('')}</ul>
          <p class="small muted pa-note-c">SkanFact ne dépose rien et ne se connecte à aucune administration : il prépare les chiffres et te rappelle la date. <em>À VÉRIFIER\u2060 avec ton comptable, pour tout cet écran : les dates, les taux et le barème des réglages, la base et le mois où se déclare une paie, la forme des formulaires et les modalités de dépôt.</em></p></section>`;
      })();
      const vueD = vueDeclaration(), cachee = v => (v === vueD ? '' : ' hidden');
      $('#p-body').innerHTML = `${modeD === 'sans' ? `<div class="bandeau info pa-bandeau" id="dc-qui">${lfIc('pages', 18)}<span class="txt"><b>${tvaChezCabinet() ? 'Ton cabinet dépose la déclaration du mois ; la CNSS reste à toi' : 'Tu déclares toi-même : SkanFact prépare, tu déposes'}</b><span>${tvaChezCabinet() ? 'Tu fais la paie. Les retenues sur les salaires partent avec la TVA, dans la déclaration que ton cabinet dépose : tu verses le montant. L\'état CNSS du trimestre se prépare ici, et c\'est toi qui le déposes.' : 'Tu déposes chaque déclaration sur son site officiel, puis tu le notes ici :'} SkanFact ne se connecte à aucune administration.</span></span><button type="button" class="btn btn-sm" id="dc-mode">Qui fait ma paie</button></div>`
        : `<div class="bandeau info pa-bandeau" id="dc-qui">${lfIc('comptable', 18)}<span class="txt"><b>Tes déclarations de paie sont faites par ton cabinet</b><span>Ici, tu vois ce que tu dois verser et quand ; le cabinet les dépose. SkanFact ne dépose rien et ne se connecte à aucune administration.</span></span><button type="button" class="btn btn-sm" id="dc-mode">Qui fait ma paie</button></div>`}
        ${verses}
        <div class="pa-seg dc-vues" id="dc-vues" role="group" aria-label="La déclaration à préparer">${[['mois', 'Le mois', MONTHS_LONG[dmMois - 1] + anDit(yd)], ['cnss', 'La CNSS', C.quarterLabel(q) + anDit(yq)], ['annee', 'L\'année', String(ya)]].map(([k, t2, d]) => `<button type="button" data-dc="${k}" aria-pressed="${k === vueD}">${t2} <small>${h(d)}</small></button>`).join('')}</div>
        <section class="pa-carte" id="dm-panneau"${cachee('mois')}><div class="pa-carte-t"><b>La déclaration ${/^[aeiouyéè]/i.test(MONTHS_LONG[dmMois - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[dmMois - 1])}${anDit(yd)}, sa part paie ${info('soc.mensuelle')}</b><span class="mu">${dmRepli ? `${h(MONTHS_LONG[dmChoisi - 1])} n'a pas encore de bulletin : voici celle à faire maintenant · ` : ''}${dm.salaries ? `ce que ${dm.salaries > 1 ? `les ${dm.salaries} bulletins y ajoutent` : 'le bulletin y ajoute'} · ` : ''}taux et barème des réglages de ta paie</span>
            <div class="filters pa-dm-f">
            <span class="small muted">Échéance usuelle : ${C.fmtDate(dm.dueDate)}, avec la TVA du mois</span></div></div>
          ${dm.salaries ? `<div class="scroll-x"><table class="list compact pa-liste pa-une" id="dm-table"><thead><tr>
            <th>Impôt ou taxe</th><th class="r">Base</th><th class="r">Taux</th><th class="r">Montant</th></tr></thead><tbody>
            ${dm.lignes.map(l => `<tr data-dm="${l.cle}"><td>${h(l.libelle)}${l.cle === 'tfp' ? '<small>son taux dépend de ton activité</small>' : ''}<small class="pa-tel">${l.bareme ? 'barème' : l.taux === null ? 'plusieurs taux' : `${pct(l.taux)} %`} sur ${C.money(l.base, cur)}</small></td><td class="r nw">${C.money(l.base, '')}</td>
              <td class="r nw">${l.bareme ? '<span class="muted">barème</span>' : l.taux === null ? '<span class="muted" title="Le taux n\'est pas le même sur tous les bulletins du mois">—</span>' : pct(l.taux) + ' %'}</td>
              <td class="r nw pa-dit"><b>${C.money(l.montant, '')}</b></td></tr>`).join('')}</tbody>
            <tfoot><tr class="total-row"><td colspan="3"><b>À verser au Trésor</b> <span class="small muted">&nbsp; avant le ${h(C.fmtDate(dm.dueDate).slice(0, 5))}</span></td><td class="r nw pa-dit" id="dm-total"><b>${montantU(dm.total, cur)}</b></td></tr></tfoot></table></div>
          <p class="small muted pa-note-c">${/* (1.355.6) « Les 1 bulletin de octobre » : un seul bulletin parle au singulier, et octobre s'élide. */''}${dm.salaries > 1 ? `Les ${dm.salaries} bulletins` : 'Le bulletin'} ${/^[aeiouyéè]/i.test(MONTHS_LONG[dmMois - 1]) ? 'd\'' : 'de '}${h(MONTHS_LONG[dmMois - 1])} ${yd}, à reporter sur la déclaration mensuelle d'employeur et de TVA. SkanFact ne dépose rien.</p>
          <div class="inline pa-dm-g"><button type="button" class="btn btn-sm" id="dm-csv">Exporter en CSV</button>${(() => {
            const fm = filed(`dm-${yd}-${String(dmMois).padStart(2, '0')}`), depM = !fm ? depotDeLaDeclaration(`dm-${yd}-${String(dmMois).padStart(2, '0')}`, relireDepot) : null;
            return fm ? `<span class="small muted" id="dm-paye">${fm.paidDate ? `${fm.parCabinet ? `déposée le ${h(C.fmtDate(fm.filedAt))} par ton cabinet · payée le` : 'déposée et payée le'} ${h(C.fmtDate(fm.paidDate))} · ${h(C.money(Number(fm.amount) || 0, cur))}` : 'déposée'}</span><button type="button" class="btn btn-sm" id="dm-file">${fm.parCabinet ? 'Retirer le paiement' : 'Retirer la mention'}</button>`
              : depM && depM.payeeLe ? `<span class="small muted" id="dm-depot">déposée le ${h(C.fmtDate(depM.le))} et payée le ${h(C.fmtDate(depM.payeeLe))} par ton cabinet</span>`
              : `${depM ? `<span class="small muted" id="dm-depot">déposée le ${h(C.fmtDate(depM.le))} par ton cabinet</span>` : ''}<button type="button" class="btn btn-sm" id="dm-file"${enCoursDm ? ` disabled title="${h(enCoursDm)}"` : ''}>${lfIc('coche', 15, 2.4)} ${depM ? 'Marquer payée…' : 'Marquer déposée et payée…'}</button>${enCoursDm ? `<span class="small muted" id="dm-encours">${h(enCoursDm)}</span>` : ''}`;
          })()}</div>`
            : `<div class="empty" id="dm-vide">Aucun bulletin en ${h(MONTHS_LONG[dmMois - 1])} ${yd} : la paie n'ajoute rien à la déclaration de ce mois-là.</div>`}
        </section>

        <section class="pa-carte" id="cn-panneau"${cachee('cnss')}><div class="pa-carte-t"><b>La CNSS du ${h(C.quarterLabel(q))} ${yq} ${info('soc.cnss')}</b>
            <span class="mu">Échéance usuelle : ${C.fmtDate(cn.dueDate)}${filed(`cnss-${yq}-T${q}`) ? ` · <span class="ok-text">déposée le ${C.fmtDate(filed(`cnss-${yq}-T${q}`).filedAt)}</span>` : ''}</span>
            <div class="filters pa-dm-f"><select id="d-quarter" aria-label="Le trimestre">${C.QUARTERS.map(([n2, lab]) => `<option value="${n2}" ${q === n2 ? 'selected' : ''}>${lab}</option>`).join('')}</select></div></div>
          ${cn.rows.length ? `<div class="dc-corps">
          <div id="cn-etat">
            <h3 class="sub-h">État récapitulatif des salaires déclarés ${info('soc.etatCnss')}</h3>
            <div class="scroll-x"><table class="list compact" style="max-width:760px"><thead><tr><th>Régime</th><th class="r">Taux</th><th class="r">Montant</th></tr></thead><tbody>
              <tr><td>Salaires déclarés</td><td></td><td class="r nw" data-etat="salaires"><strong>${C.money(etat.salaires, cur)}</strong></td></tr>
              ${etat.lignes.map(l => `<tr><td>${h(l.libelle)}</td><td class="r nw">${l.taux === null ? '<span class="muted" title="Le taux n\'est pas le même sur tous les bulletins du trimestre : le montant est leur somme">—</span>' : pct(l.taux) + ' %'}</td><td class="r nw" data-etat="${l.cle}">${C.money(l.montant, cur)}</td></tr>`).join('')}
              <tr class="total-row"><td colspan="2"><strong>Total des cotisations</strong></td><td class="r nw" data-etat="total"><strong>${C.money(etat.total, cur)}</strong></td></tr>
            </tbody></table></div>
            ${/* (1.387.37, issue 16, constat 15) Posée sous « Total des cotisations », « Arrêtée à la somme de » se lisait comme
                 ces cotisations, alors que la déclaration de salaires s'arrête au montant des SALAIRES déclarés : on le nomme. */''}
            <p class="small mt" id="cn-arrete">Déclaration arrêtée au montant des salaires déclarés (${C.money(etat.salaires, cur)}) : <em data-etat="lettres">${h(etat.enLettres)}</em>. Les cotisations à payer sont le total ci-dessus.</p>
            ${Math.abs(etat.ecart) > 0.0005 ? `<p class="small muted" id="cn-ecart">Les bulletins du trimestre retiennent ${C.money(etat.bulletins, cur)} : l'état, calculé sur le total des salaires, dit ${C.money(etat.total, cur)}. L'écart (${C.money(Math.abs(etat.ecart), cur)}) vient des arrondis de chaque bulletin.</p>` : ''}
          </div>
          ${raisonCnss(yq, q) && !filed(`cnss-${yq}-T${q}`) ? `<p class="small danger-text mt" id="cn-impossible">${h(raisonCnss(yq, q))}</p>` : ''}
          ${enCoursCnss && !raisonCnss(yq, q) && !filed(`cnss-${yq}-T${q}`) ? `<p class="small muted mt" id="cn-en-cours">${h(enCoursCnss)}</p>` : ''}
          ${/* 10.12.0 — le matricule CNSS de l'ENTREPRISE manquait sans un mot : la déclaration le
               demande autant que celui de chaque salarié, et le bulletin l'imprime. Les deux manques
               se lisent AVANT les boutons (9.4.2), et nomment qui. */''}
          ${cn.rows.some(r => !r.cnss) ? `<p class="small warn-text mt" id="cn-sans-numero">Le matricule CNSS manque sur ${cn.rows.filter(r => !r.cnss).length > 1 ? 'les fiches de' : 'la fiche de'} ${h(cn.rows.filter(r => !r.cnss).map(r => r.name).join(', '))} : la déclaration ne peut pas être déposée sans lui.</p>` : ''}
          ${(company().cnss || '').trim() ? '' : `<p class="small warn-text mt" id="cn-employeur">Le matricule CNSS de l'entreprise n'est pas renseigné : la déclaration et les bulletins le portent. <a href="#" id="cn-mat" class="warn-link">Le renseigner</a></p>`}
          ${blocFichierCnss(fichier, enCoursCnss)}
          <div class="inline mt">
            <button type="button" class="btn" id="cn-etat-pdf">Imprimer l'état récapitulatif</button>
            <button class="btn" id="cn-csv">Exporter en CSV</button>
            <button class="btn" id="cn-mail">Envoyer au comptable</button>
            <button class="btn ${filed(`cnss-${yq}-T${q}`) || raisonCnss(yq, q) || enCoursCnss ? '' : 'btn-primary'}" id="cn-file"${(raisonCnss(yq, q) || enCoursCnss) && !filed(`cnss-${yq}-T${q}`) ? ` disabled title="${h(raisonCnss(yq, q) || enCoursCnss)}"` : ''}>${filed(`cnss-${yq}-T${q}`) ? 'Retirer « déposée »' : 'Marquer déposée'}</button>
          </div>
          <h3 class="sub-h mt">Salarié par salarié</h3></div>
          <div class="scroll-x"><table class="list compact pa-liste pa-une" id="cn-table"><thead><tr>
            <th>Salarié</th><th>N° CNSS</th><th class="r">Mois</th><th class="r">Jours</th><th class="r">Assiette</th>
            <th class="r">Part salarié</th><th class="r">Part employeur</th><th class="r">Accident</th><th class="r">Total</th></tr></thead><tbody>
            ${cn.rows.map(r => `<tr><td><strong>${h(r.name)}</strong><small class="pa-tel">${r.cnss ? '' : '<span class="warn-text">n° CNSS manquant</span> · '}${pl(Number(r.months), 'mois', 'mois')} · ${pl(Number(r.days), 'jour')} · assiette ${C.money(r.base, cur)}</small></td><td class="nw">${h(r.cnss) || '<span class="warn-text">manquant</span>'}</td>
              <td class="r nw">${r.months}</td><td class="r nw">${pct(r.days)}</td>
              <td class="r nw">${C.money(r.base, '')}</td><td class="r nw">${C.money(r.employee, '')}</td>
              <td class="r nw">${C.money(r.employer, '')}</td><td class="r nw">${C.money(r.accident, '')}</td>
              <td class="r nw pa-dit"><strong>${C.money(r.total, '')}</strong><small class="pa-tel">à verser</small></td></tr>`).join('')}</tbody>
            <tfoot><tr class="total-row"><td colspan="4"><strong>${pl(cn.employees, 'salarié')}</strong></td>
              <td class="r nw"><strong>${C.money(cn.base, '')}</strong></td>
              <td class="r nw"><strong>${C.money(cn.employee, '')}</strong></td>
              <td class="r nw"><strong>${C.money(cn.employer, '')}</strong></td>
              <td class="r nw"><strong>${C.money(cn.accident, '')}</strong></td>
              <td class="r nw pa-dit"><strong>${montantU(cn.total, cur)}</strong></td></tr></tfoot></table></div>`
            : `<div class="empty">Aucun bulletin sur ce trimestre.</div>`}
        </section>

        <section class="pa-carte" id="an-panneau"${cachee('annee')}><div class="pa-carte-t"><b>Déclaration annuelle d'employeur ${ya} ${info('soc.annual')}</b><span class="mu">Échéance usuelle : ${C.fmtDate(an.dueDate)}${filed('employeur-' + ya) ? ` · <span class="ok-text">déposée le ${C.fmtDate(filed('employeur-' + ya).filedAt)}</span>` : ''}</span></div>
          <div class="dc-corps"><p class="small muted">Elle porte sur deux choses distinctes : les <b>salaires</b> versés, et les <b>retenues à la source</b> faites à tes fournisseurs.</p>
          <h3 class="sub-h mt">Salaires versés</h3></div>
          ${an.rows.length ? `<div class="scroll-x"><table class="list compact pa-liste pa-une" id="an-table"><thead><tr>
            <th>Salarié</th><th>CIN</th><th class="r">Mois payés</th><th class="r">Brut annuel</th>
            <th class="r">CNSS retenue</th><th class="r">IRPP retenu</th><th class="r">Solidarité</th><th class="r">Net des bulletins</th></tr></thead><tbody>
            ${an.rows.map(r => `<tr><td><strong>${h(r.name)}</strong>${r.position ? `<div class="small muted">${h(r.position)}</div>` : ''}<small class="pa-tel">${pl(Number(r.months), 'mois payé', 'mois payés')} · impôt ${C.money(r.irpp, '')} · net ${C.money(r.net, cur)}</small></td>
              <td class="nw">${h(r.cin) || '—'}</td><td class="r nw">${r.months}</td>
              <td class="r nw pa-dit">${C.money(r.gross, '')}<small class="pa-tel">brut</small></td><td class="r nw">${C.money(r.cnss_, '')}</td>
              <td class="r nw">${C.money(r.irpp, '')}</td><td class="r nw">${C.money(r.css, '')}</td>
              <td class="r nw"><strong>${C.money(r.net, '')}</strong></td></tr>`).join('')}</tbody>
            <tfoot><tr class="total-row"><td colspan="3"><strong>Total</strong></td>
              <td class="r nw pa-dit"><strong>${C.money(an.gross, '')}</strong></td>
              <td class="r nw"><strong>${C.money(an.cnss, '')}</strong></td>
              <td class="r nw"><strong>${C.money(an.irpp, '')}</strong></td>
              <td class="r nw"><strong>${C.money(an.css, '')}</strong></td>
              <td class="r nw"><strong>${montantU(an.net, cur)}</strong></td></tr></tfoot></table></div>` : '<div class="empty">Aucun bulletin cette année.</div>'}
          <div class="dc-corps">
          <h3 class="sub-h mt">Retenues à la source sur fournisseurs ${info('soc.held')}</h3>
          ${an.heldBySupplier.length ? `<div class="scroll-x"><table class="list compact"><thead><tr>
            <th>Fournisseur</th><th>Matricule</th><th class="r">Pièces</th><th class="r">Base</th><th class="r">Retenu</th><th>Attestations</th></tr></thead><tbody>
            ${an.heldBySupplier.map(r => `<tr class="${r.missing ? 'row-warn' : ''}">
              <td><strong>${h(r.supplier)}</strong></td><td class="nw">${h(r.matricule) || '<span class="warn-text">manquant</span>'}</td>
              <td class="r nw">${r.count}</td><td class="r nw">${C.money(r.base, cur)}</td>
              <td class="r nw"><strong>${C.money(r.amount, cur)}</strong></td>
              <td>${r.missing ? `<span class="warn-text">${r.missing} à remettre</span>` : '<span class="ok-text">toutes remises</span>'}</td></tr>`).join('')}
            <tr class="total-row"><td colspan="4"><strong>Total retenu</strong></td>
              <td class="r"><strong>${C.money(an.heldTotal, cur)}</strong></td><td></td></tr>
          </tbody></table></div>
          ${an.heldMissing ? `<p class="small warn-text mt">${pl(an.heldMissing, 'attestation')} de retenue ${an.heldMissing > 1 ? 'ne sont pas encore remises' : "n'est pas encore remise"} à tes fournisseurs. Sans elles, ils ne peuvent pas déduire ce que tu leur as retenu.</p>` : ''}`
            : achatsCaches() ? '<p class="small warn-text" id="an-achats-caches">Ton rôle ne montre pas les achats : les retenues opérées sur les fournisseurs ne sont pas dans cet état. Ne le dépose pas tel quel ; qui voit les achats l\'a en entier.</p>'
            : '<p class="small muted">Aucune retenue à la source opérée sur un fournisseur cette année.</p>'}
          ${enCoursAnnee && !filed('employeur-' + ya) ? `<p class="small muted mt" id="an-en-cours">${h(enCoursAnnee)}</p>` : ''}
          <div class="inline mt">
            <button class="btn" id="an-csv">Exporter en CSV</button>
            <button class="btn ${filed('employeur-' + ya) || enCoursAnnee ? '' : 'btn-primary'}" id="an-file"${enCoursAnnee && !filed('employeur-' + ya) ? ` disabled title="${h(enCoursAnnee)}"` : ''}>${filed('employeur-' + ya) ? 'Retirer « déposée »' : 'Marquer déposée'}</button>
          </div></div>
        </section>`;
      if ($('#dc-mode')) $('#dc-mode').onclick = () => quiFaitLaPaie();
      // Un trimestre de l'année qu'il montre : quand ce n'est pas celle de la bande, elle le suit (jamais un mois à venir).
      $('#d-quarter').onchange = e2 => { if (yq !== y) { s.year = String(yq); s.month = String(yq === ty ? Math.min(tm, e2.target.value * 3) : e2.target.value * 3); s.moisTouche = true; }
        s.quarter = e2.target.value; draw(); };
      const PANNEAUX = { mois: '#dm-panneau', cnss: '#cn-panneau', annee: '#an-panneau' };
      $$('#dc-vues [data-dc]').forEach(b => b.onclick = () => {
        s.decl = b.dataset.dc;
        $$('#dc-vues [data-dc]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        Object.entries(PANNEAUX).forEach(([k, sel]) => { $(sel).hidden = k !== s.decl; });
      });
      $$('#p-body [data-dc-voir]').forEach(b => b.onclick = () => {
        const [v, an2, n2] = b.dataset.dcVoir.split(':');
        s.decl = v; s.year = an2; s.moisTouche = true;
        if (v === 'mois') { s.month = n2; s.quarter = String(Math.ceil(Number(n2) / 3)); }
        if (v === 'cnss') s.quarter = n2;
        s.voirDecl = true; draw();
      });
      // (plateforme) 1.61.0 — la déclaration mensuelle garde son mois ; elle s'exporte ; l'état CNSS s'imprime.

      if ($('#dm-file')) $('#dm-file').onclick = () => mark(`dm-${yd}-${String(dmMois).padStart(2, '0')}`, `les retenues et taxes sur les salaires ${/^[aeiouyéè]/i.test(MONTHS_LONG[dmMois - 1]) ? 'd\'' : 'de '}${MONTHS_LONG[dmMois - 1]} ${yd}`);
      if ($('#dm-csv')) $('#dm-csv').onclick = async () => {
        const cols = [{ key: 'libelle', label: 'Impôt ou taxe' }, { key: 'base', label: 'Base', type: 'money' },
          { key: 'taux', label: 'Taux (%)', get: r => r.bareme ? 'barème' : r.taux == null ? '' : String(r.taux).replace('.', ',') },
          { key: 'montant', label: 'Montant', type: 'money' }];
        const f = await bridge.saveText(`declaration-mensuelle-salaires-${yd}-${String(dmMois).padStart(2, '0')}.csv`,
          C.toCsv(dm.lignes.concat([{ libelle: 'À reverser au Trésor', base: '', taux: null, montant: dm.total }]), cols));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
      if ($('#cn-etat-pdf')) $('#cn-etat-pdf').onclick = async () => {
        try {
          const f = await bridge.exportPdf(C.etatRecapitulatifCnssHtml(data, company(), yq, q), `Etat_recapitulatif_CNSS_${yq}-T${q}.pdf`);
          if (f) toast('PDF enregistré : ' + f.split(/[\\/]/).pop());
        } catch (e) { toast(e.message || 'Export impossible', true); }
      };
      $$('#p-body [data-file]').forEach(b => b.onclick = () => mark(b.dataset.file, b.dataset.lab));
      // Demandée par « Préparer » (d'ici, ou de la Comptabilité), la déclaration vient à l'écran avec son choix au-dessus. D'une autre page, le
      // socle remet la page neuve en haut une fois dessinée : on redescend après lui.
      if (s.voirDecl) {
        const voir = () => { const v = $('#dc-vues'); if (v) v.scrollIntoView({ block: 'start' }); };
        delete s.voirDecl; voir(); setTimeout(voir, 0);
      }
      $$('#p-body [data-file-v]').forEach(b => b.onclick = () => mark(b.dataset.fileV, b.dataset.lab));
      if ($('#cn-file')) $('#cn-file').onclick = () => mark(`cnss-${yq}-T${q}`, `la déclaration CNSS ${C.quarterLabel(q)} ${yq}`);
      if ($('#an-file')) $('#an-file').onclick = () => mark('employeur-' + ya, `la déclaration d'employeur ${ya}`);
      const cnCols = [
        { key: 'name', label: 'Salarié' }, { key: 'cnss', label: 'N° CNSS' }, { key: 'months', label: 'Mois' },
        { key: 'days', label: 'Jours' }, { key: 'base', label: 'Assiette', type: 'money' },
        { key: 'employee', label: 'Part salarié', type: 'money' }, { key: 'employer', label: 'Part employeur', type: 'money' },
        { key: 'accident', label: 'Accident du travail', type: 'money' }, { key: 'total', label: 'Total', type: 'money' }
      ];
      if ($('#cn-mat')) $('#cn-mat').onclick = e => { e.preventDefault(); allerParametres('entreprise', 'p-identite:cnss'); };
      $$('[data-cn-regl]').forEach(b => { b.onclick = () => allerParametres('entreprise', 'p-identite:' + b.dataset.cnRegl); });
      $$('[data-cn-sal]').forEach(b => { b.onclick = () => {
        const emp = employeeById(b.dataset.cnSal);
        if (emp) employeeForm(emp, () => draw(), { focus: b.dataset.cnChamp });
      }; });
      if ($('#cn-fichier')) $('#cn-fichier').onclick = async () => {
        if (enCoursCnss) return toast(enCoursCnss, true);
        const f = C.fichierCnssEntreprise(data, company(), yq, q);
        if (!f.ok) return toast((f.refus[0] || {}).motif || 'Le fichier n\'a pas pu être fabriqué.', true);
        const chemin = await bridge.saveText(f.nom, f.contenu);
        if (!chemin) return;
        const renomme = chemin.split(/[\\/]/).pop() !== f.nom;
        infoDialog('Fichier CNSS enregistré', `Le fichier ${f.nom} est prêt : ${pl(f.lignes, 'salarié')}, ${C.money(f.total, cur)} de salaires déclarés.\n\n${renomme ? `Tu l'as renommé : le portail CNSS refuse un fichier dont le nom n'est pas celui du format. Remets « ${f.nom} ».\n\n` : ''}Dépose-le sur le portail CNSS (télédéclaration des salaires), puis vérifie que le nombre de salariés et le total que le portail affiche sont ceux-ci.`);
      };
      if ($('#cn-csv')) $('#cn-csv').onclick = async () => {
        const f = await bridge.saveText(`cnss-${yq}-T${q}.csv`, C.toCsv(cn.rows, cnCols));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
      if ($('#cn-mail')) $('#cn-mail').onclick = async () => {
        if (await demoBlock('Envoyer une déclaration au comptable')) return;
        const acc = (company().accountantEmail || '').trim();
        const name = `cnss-${yq}-T${q}.csv`;
        const att = await bridge.saveTextSilent(name, C.toCsv(cn.rows, cnCols));
        await bridge.composeMail({
          to: acc, subject: `Déclaration CNSS ${C.quarterLabel(q)} ${yq} — ${company().name}`,
          body: `Bonjour,\n\nCi-joint le détail de la déclaration CNSS du ${C.quarterLabel(q).toLowerCase()} ${yq} :\n`
            + `${pl(cn.employees, 'salarié')}, assiette ${C.money(cn.base, cur)}, part salarié ${C.money(cn.employee, cur)}, `
            + `part employeur ${C.money(cn.employer, cur)}, accident du travail ${C.money(cn.accident, cur)}.\n`
            + `Total dû : ${C.money(cn.total, cur)}. Échéance : ${C.fmtDate(cn.dueDate)}.\n\nMerci de vérifier avant dépôt.\n`
        });
        emailComptablePret(acc, att ? 'le fichier CNSS' : null);
      };
      if ($('#an-csv')) $('#an-csv').onclick = async () => {
        // (plateforme) 1.73.0 — les colonnes du moteur commun (le Cabinet exporte le même état pour ses clients), et le total.
        const cols = C.COLONNES_SALAIRES_ANNEE.map(([key, label, montant]) => (montant ? { key, label, type: 'money' } : { key, label }));
        const total = { name: 'Total', cin: '', cnss: '', months: '', gross: an.gross, cnss_: an.cnss, irpp: an.irpp, css: an.css, net: an.net };
        const f = await bridge.saveText(`declaration-employeur-${ya}.csv`, C.toCsv(an.rows.concat([total]), cols));
        if (f) toast('Exporté : ' + f.split(/[\\/]/).pop());
      };
    }

    function drawRates() {
      const st = { ...C.payrollSettings(data) };
      // (1.390.421) La solidarité au taux de la loi du mois : la case, et les cases grises des contrats, disent celui que les
      // bulletins de ce mois prennent. Un taux que l'entreprise a choisi autre que la loi se voit tel quel, et se dit.
      const moisDuJour = C.today().slice(0, 7).split('-').map(Number), deLaLoi = C.tauxSolidarite(null, ...moisDuJour);
      st.solidarity = C.tauxSolidarite(st.solidarity, ...moisDuJour);
      const solidariteALui = st.solidarity !== deLaLoi;
      // La TFP proposée par le métier (9.1.1). La ligne n'apparaît QUE si le métier en porte une :
      // écrire « Proposé : — » à côté d'un champ serait un bruit permanent pour quatorze métiers
      // sur quinze. Aujourd'hui aucun n'en porte, tant que le comptable n'a pas tranché.
      const tfpPropose = C.tfpSuggere(company().activity);
      // (1.248.1) Un montant s'écrit comme partout (« 2 000,000 »), pas « 2000 » d'une case numérique.
      const num = (k, lab, key, montant) => `<label class="field">${lbl(lab, key)}${montant ? `<input type="text" inputmode="decimal" data-montant autocomplete="off" name="${k}" value="${C.money(Number(st[k]) || 0, null, 3)}" class="num montant">` : `<input type="text" inputmode="decimal" data-montant autocomplete="off" name="${k}" value="${h(String(st[k] == null ? '' : st[k]).replace('.', ','))}" class="num">`}</label>`;
      // (1.253.0) Un taux s'écrit comme partout ailleurs, à la française (« 9,68 ») : la case du navigateur affichait « 9.68 »
      // à côté du tableau des contrats qui disait « 9,68 ».
      // Un montant porte son unité à côté de son libellé (9.4.8) : « Plafond annuel des frais : 2000 »
      // ne disait ni dinars ni par an, et « Déduction chef de famille (par an) » pas davantage.
      // (plateforme) 1.226.0 — ce qui est réglé et ce qui ne l'est pas, d'un coup d'œil (la maquette, « Réglages »).
      // (1.248.1) Chaque ligne mène à sa case (recette du 02/11 : « non réglé » sans geste ; il fallait chercher plus bas).
      const etatR = (t, v, ok, d, champ) => `<tr><td><b>${t}</b></td><td>${v}</td><td><span class="statut ${ok ? 'ok' : 'attire'}">${ok ? 'réglé' : 'non réglé'}</span>${d ? `<small class="muted"> ${d}</small>` : ''}</td><td class="r">${champ ? `<button type="button" class="btn btn-sm${ok ? ' btn-ghost' : ''}" data-rf-go="${champ}">${ok ? 'Voir' : 'Régler'}</button>` : ''}</td></tr>`;
      const majR = C.majorationsHs(st), offR = st.offDays || [0];
      const resumeR = `<section class="pa-carte" id="rf-etat"><div class="pa-carte-t"><b>Ta paie, réglage par réglage</b><span class="mu">ce qui sert au calcul ; ce qui n'est pas réglé le dit</span></div>
        <table class="list compact pa-liste"><thead><tr><th>Réglage</th><th>Dans ta paie</th><th>État</th><th></th></tr></thead><tbody>
          ${etatR('CNSS', `${pct(st.cnssEmployee)} % salarié · ${pct(st.cnssEmployer)} % employeur`, Number(st.cnssEmployee) > 0, 'À VÉRIFIER\u2060 chaque année', 'cnssEmployee')}
          ${etatR('Accident du travail', `${pct(st.accidentRate)} %`, Number(st.accidentRate) > 0, 'il dépend de ton activité', 'accidentRate')}
          ${etatR('Impôt sur le revenu', 'barème annuel par tranches', true, 'À VÉRIFIER\u2060 : la loi de finances', 'upTo')}
          ${etatR('Congés', `${pct(st.leaveDaysPerYear)} jours ouvrables par an`, Number(st.leaveDaysPerYear) > 0, 'ta convention peut en donner plus', 'leaveDaysPerYear')}
          ${etatR('Jours de travail', `repos : ${h(offR.map(i2 => ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][i2]).join(', ') || 'aucun')} · un mois complet : ${pct(Number(st.workedDays) || 26)} jours`, true, '', 'workedDays')}
          ${etatR('Heures sup', majR.length ? majR.map(x => `+${pct(x)} %`).join(', ') : '—', majR.length > 0, 'À VÉRIFIER\u2060 : le Code du travail', 'hsMaj1')}
          ${(() => { const anc = (st.anciennete || []).filter(t => Number(t.ans) > 0 && Number(t.taux) > 0); return etatR('Prime d\'ancienneté', anc.length ? anc.map(t => `${pct(t.ans)} ans : ${pct(t.taux)} %`).join(' · ') : '—', anc.length > 0, 'ta convention collective', 'anc-add'); })()}
          ${etatR('Convention collective', st.convention ? h(st.convention) : '—', !!String(st.convention || '').trim(), 'elle peut fixer une prime d\'ancienneté, un minimum par catégorie, la nuit et le férié (À VÉRIFIER\u2060 : son texte)', 'convention')}
          ${etatR('Préavis et licenciement', `${Number(st.preavisJours) > 0 ? `préavis ${pct(st.preavisJours)} jours` : 'préavis —'} · ${Number(st.indemniteJoursParAn) > 0 ? `${pct(st.indemniteJoursParAn)} jours par année` : 'indemnité —'}`, Number(st.preavisJours) > 0 && Number(st.indemniteJoursParAn) > 0, 'À VÉRIFIER\u2060 : le Code du travail', 'preavisJours')}
        </tbody></table></section>`;
      // Les boutons du résumé : la case du réglage, à l'écran, le curseur dedans (posé une fois sur le conteneur).
      if (!$('#p-body').dataset.rfGo) { $('#p-body').dataset.rfGo = '1'; $('#p-body').addEventListener('click', ev => {
        const b = ev.target.closest('[data-rf-go]'); if (!b) return;
        const c = $(`#p-body [name="${b.dataset.rfGo}"], #p-body [data-b="${b.dataset.rfGo}"]`); if (!c) return;
        c.scrollIntoView({ block: 'center', behavior: 'smooth' }); c.focus({ preventScroll: true }); if (c.select) c.select();
      }); }
      // (1.257.0) Tant que la convention n'est pas écrite, la page le dit en tête (la maquette, « Réglages et convention »).
      const cab = (company().accountantName || '').trim();
      const convB = String(st.convention || '').trim() ? '' : `<div class="bandeau ambre pa-bandeau" id="rf-conv-b">${lfIc('aide', 18)}<span class="txt"><b>Ta convention collective n'est pas encore réglée dans ta paie</b>Elle peut demander une prime d'ancienneté, un minimum par catégorie, une majoration de nuit ou de férié. Tant qu'elle n'est pas saisie, tes bulletins appliquent seulement le Code du travail et tes réglages : vérifie-la${cab ? ` avec ${h(cab)}` : ' avec ton comptable'} (À VÉRIFIER\u2060 : son nom et son texte).</span><button type="button" class="btn btn-sm" data-rf-go="convention">Écrire son nom</button></div>`;
      $('#p-body').innerHTML = `${convB}${resumeR}
        <div class="panel" style="border-inline-start:3px solid var(--warning)"><h2>Ces chiffres sont à toi ${info('pay.rates')}</h2>
          <p class="small">Aucun taux n'est écrit en dur dans SkanFact : tout ce que tu vois ici sert au calcul, et rien d'autre. Les valeurs livrées sont celles couramment appliquées en Tunisie <b>au moment où cette version a été écrite</b> — elles changent à chaque loi de finances.
          <em>À VÉRIFIER\u2060 avec ton comptable, et à corriger ici dès qu'un taux bouge.</em></p>
        </div>
        ${(() => {
          // (plateforme) 1.59.0 — des barèmes enregistrés avant les taux de 2026 les gardent : on le dit.
          const vieux = C.tauxAvant2026(data);
          return vieux.length ? `<div class="warn-box mb" id="rf-2026"><div><b>Tes barèmes gardent des taux d'avant 2026</b> : ${vieux.map(x => `${h(x.libelle)} ${pct(x.garde)} % au lieu de ${pct(x.livre)} %`).join(', ')} (les taux des documents de paie de 2026). <em>À VÉRIFIER\u2060 avec ton comptable.</em></div>
            <div class="mt"><button type="button" class="btn btn-sm" id="rf-2026-prendre">Prendre les taux de 2026</button> <span class="small muted">Ils s'écrivent dans les cases ci-dessous ; rien n'est gardé avant « Enregistrer les barèmes ».</span></div></div>` : '';
        })()}
        <form id="rf">
          <div class="panel"><h2>Cotisations sociales</h2>
            <div class="grid-3">
              ${num('cnssEmployee', 'CNSS part salarié (%)', 'pay.cnssEmployee')}
              ${num('cnssEmployer', 'CNSS part employeur (%)', 'pay.cnssEmployerRate')}
              ${num('accidentRate', 'Accident du travail (%)', 'pay.accident')}
              ${num('tfpRate', 'Taxe de formation professionnelle — TFP (%)', 'pay.tfp')}${tfpPropose !== null ? `<div class="small muted" style="grid-column:auto;margin-top:-8px">Proposé pour ton métier : ${pct(tfpPropose)} % <em>(À VÉRIFIER\u2060)</em></div>` : ''}
              ${num('foprolosRate', 'FOPROLOS (%)', 'pay.foprolos')}
            </div>
            <p class="small muted mt">La TFP et le FOPROLOS sont des taxes patronales sur la masse salariale, déclarées chaque mois avec la TVA. <em>À VÉRIFIER\u2060 avec ton comptable : 1 % de TFP pour les industries manufacturières, 2 % ailleurs.</em></p>
          </div>
          ${/* H4 (10.15.0) — un CIVP, un contrat Karama, un saisonnier peuvent être exonérés d'une
                partie des charges ou de l'impôt. Aucune de ces règles n'est écrite : la table part
                vide, une case vide veut dire « le taux ci-dessus », et chaque bulletin du contrat
                suit ce qui est réglé ici — figé avec son calcul. */''}
          <div class="panel"><h2>Les contrats aux règles particulières ${info('pay.regimes')}</h2>
            <p class="small">Laisse une case <b>vide</b> pour appliquer le taux général ci-dessus ; mets <b>0</b> pour une exonération. Chaque bulletin d'un salarié sous ce contrat suivra la ligne. <em>À VÉRIFIER\u2060 avec ton comptable : SkanFact ne connaît aucune de ces exonérations, elles changent d'un dispositif et d'une année à l'autre.</em></p>
            <div class="scroll-x"><table class="list compact" id="rf-rc"><thead><tr><th>Contrat</th>${C.REGIME_TAUX.map(([, lab]) => `<th class="r nw">${h(lab)} (%)</th>`).join('')}<th class="nw">Sans IRPP</th></tr></thead>
              <tbody>${C.CONTRACT_TYPES.filter(([k]) => k !== 'cdi').map(([k, lab]) => {
                const r = C.regimeDuContrat(st, k); if (r.solidarity !== undefined) r.solidarity = C.tauxSolidarite(r.solidarity, ...moisDuJour);
                const nom = lab.split(' —')[0];
                return `<tr><td class="nw" title="${h(lab)}">${h(nom)}</td>${C.REGIME_TAUX.map(([t, tl]) => `<td class="r"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-rc="${k}" data-k="${t}" value="${r[t] != null ? h(frChiffre(r[t])) : ''}" placeholder="${h(pct(st[t]))}" style="width:78px" aria-label="${h(nom)} : ${h(tl)} (%)"></td>`).join('')}
                  <td><input type="checkbox" data-rc-irpp="${k}" ${r.sansIrpp ? 'checked' : ''} aria-label="${h(nom)} : exonéré d'IRPP"></td></tr>`;
              }).join('')}</tbody></table></div>
          </div>
          <div class="panel"><h2>Impôt sur le revenu</h2>
            <div class="grid-3">
              ${num('solidarity', 'Contribution de solidarité (%)', 'pay.solidarity')}
              ${num('solidariteSeuil', `Pas de solidarité jusqu'à (${h(cur)} imposables par an)`, 'pay.solidarity', true)}
              ${num('proRate', 'Frais professionnels (%)', 'pay.pro')}
              ${num('proCap', `Plafond annuel des frais (${h(cur)})`, 'pay.proCap', true)}
              ${num('headOfFamily', `Déduction chef de famille (${h(cur)} par an)`, 'pay.family', true)}
              ${num('perChild', `Déduction par enfant (${h(cur)} par an)`, 'pay.children', true)}
              ${num('maxChildren', 'Nombre maximum d\'enfants comptés', 'pay.children')}
            </div>
            <p class="small muted mt" id="rf-solidarite">Contribution de solidarité, ce que dit la loi : ${C.phraseSolidarite(...moisDuJour)}. ${solidariteALui ? 'Tu en as réglé un autre taux : tes bulletins le gardent.' : 'Chaque bulletin prend le taux de son mois, tout seul.'}</p>
          </div>
          <div class="panel"><h2>Congés et jours ouvrables</h2>
            <div class="grid-3">
              ${num('leaveDaysPerYear', 'Congés payés par an (jours ouvrables)', 'hr.perYear')}
              ${num('workedDays', 'Jours ouvrables d\'un mois complet', 'pay.workedDays')}
            </div>
            <p class="small muted mt">Ces deux chiffres servent au calcul des congés acquis et à la réduction d'une absence non payée. <em>À VÉRIFIER\u2060 avec ton comptable : la convention collective de ton secteur peut prévoir davantage de congés.</em></p>
          </div>
          ${/* (plateforme) 1.60.0 — les heures supplémentaires du pointage. Aucune majoration n'est écrite d'avance. */''}
          <div class="panel" id="rf-hs"><h2>Heures supplémentaires ${info('pay.hs')}</h2>
            <div class="grid-2">
              ${num('heuresMois', 'Heures d\'un mois complet', 'pay.heuresMois')}
              ${num('hsMaj1', 'Majoration 1 (%)', 'pay.hs')}
              ${num('hsMaj2', 'Majoration 2 (%)', 'pay.hs')}
              ${num('hsMaj3', 'Majoration 3 (%)', 'pay.hs')}
            </div>
            <p class="small muted mt">Une heure supplémentaire vaut le brut de la fiche divisé par les heures d'un mois complet, majoré ; chaque majoration réglée a sa colonne dans le Pointage, une majoration à 0 n'y paraît pas. <em>À VÉRIFIER\u2060 avec ton comptable : les majorations dépendent du régime horaire, du moment (nuit, repos, jour férié) et de ta convention collective.</em></p>
          </div>
          ${/* (1.256.0) La sortie et l'ancienneté : rien n'est écrit d'avance (0 et une liste vide ne font rien). */''}
          <div class="panel" id="rf-sortie"><h2>La convention, la sortie et l'ancienneté</h2>
            <label class="field">${lbl('Convention collective (son nom)', 'pay.convention')}<input type="text" name="convention" value="${h(st.convention || '')}" maxlength="120" placeholder="Convention collective de la boulangerie" autocomplete="off"></label>
            <div class="grid-2">
              ${num('preavisJours', 'Préavis d\'une démission ou d\'un licenciement (jours)', 'pay.preavis')}
              ${num('indemniteJoursParAn', 'Indemnité de licenciement (jours de salaire par année d\'ancienneté)', 'pay.indemnite')}
            </div>
            <h3 class="sub-h">Prime d'ancienneté ${info('pay.anciennete')}</h3>
            <table class="list compact rf-anc"><thead><tr><th class="r">Dès (années)</th><th class="r">Taux du salaire de base</th><th></th></tr></thead><tbody id="rf-anc"></tbody></table>
            <button type="button" class="btn btn-sm mt" id="anc-add" data-b="anc-add">+ Une tranche</button>
            <p class="small muted mt">0 jour, ou aucune tranche : rien ne se calcule. La prime d'ancienneté s'ajoute aux bulletins (au jour, imposable) dès la tranche atteinte ; le préavis propose le dernier jour d'une sortie ; l'indemnité entre au solde de tout compte d'un licenciement. <em>À VÉRIFIER\u2060 avec ton comptable : le Code du travail et ta convention collective (la base de la prime, les tranches, le barème).</em></p>
          </div>
          <div class="panel"><h2>Barème progressif annuel ${info('pay.brackets')}</h2>
            <table class="list compact"><thead><tr><th class="r">De</th><th class="r">Jusqu'à (${h(cur)})</th><th class="r" style="width:140px">Taux</th><th></th></tr></thead>
              <tbody id="rf-br"></tbody></table>
            <button type="button" class="btn btn-sm mt" id="add-br">+ Tranche</button>
            <p class="small muted mt">La dernière tranche doit rester ouverte (« au-delà ») : c'est elle qui s'applique aux revenus les plus élevés.</p>
            <div class="mt" id="rf-demo"></div>
          </div>
          <div class="inline">
            <button type="button" class="btn" id="rf-reset">Revenir aux valeurs livrées</button>
          </div>
          <div class="save-bar" id="rf-bar" hidden>
            <span>Modifications non enregistrées</span>
            <button type="button" class="btn" id="rf-cancel">Abandonner les modifications</button>
            <button type="button" class="btn btn-primary" id="rf-save">Enregistrer les barèmes</button>
          </div>
        </form>`;
      const brackets = deepCopy(st.brackets);
      const anciennete = deepCopy(Array.isArray(st.anciennete) ? st.anciennete : []);
      const drawAnc = () => {
        $('#rf-anc').innerHTML = anciennete.length ? anciennete.map((t, i) => `<tr data-ai="${i}"><td class="r"><input type="number" class="num" data-anc="ans" value="${t.ans === '' || t.ans == null ? '' : t.ans}" min="1" max="50" step="1" style="width:90px" aria-label="Tranche ${i + 1} : dès combien d'années"></td>
          <td class="r"><input type="text" inputmode="decimal" data-montant class="num" data-anc="taux" value="${t.taux === '' || t.taux == null ? '' : pct(t.taux)}" style="width:90px" aria-label="Tranche ${i + 1} : taux en %"> %</td>
          <td class="r"><button type="button" class="btn btn-ghost btn-sm" data-anc-x="${i}" aria-label="Retirer la tranche ${i + 1}">✕</button></td></tr>`).join('')
          : '<tr><td colspan="3" class="muted small">Aucune tranche : pas de prime d\'ancienneté.</td></tr>';
        $$('[data-anc-x]', $('#rf-anc')).forEach(b => b.onclick = () => { anciennete.splice(Number(b.dataset.ancX), 1); marquer(); drawAnc(); });
      };
      // 10.12.0 — une tranche ne se modifiait PAS. Le formulaire entier redessinait les lignes du
      // barème à chaque frappe (`#rf.oninput`), alors que la valeur tapée n'était lue qu'au `change` :
      // le premier chiffre détruisait le champ, le curseur tombait dans la page, et la ligne revenait
      // à son ancienne valeur. Les lignes ne se redessinent plus qu'à l'ajout ou au retrait d'une
      // tranche ; pendant la frappe, on met à jour la DONNÉE, la cellule « De » qui en dépend et
      // l'exemple — le remède de la 7.17.0 (le solde de tout compte), un écran plus loin.
      const drawRows = () => {
        $('#rf-br').innerHTML = brackets.map((b, i) => `<tr data-i="${i}"><td class="nw r" data-de="${i}"></td>
            <td class="r">${b.upTo == null ? '<span class="muted">au-delà</span>' : `<input type="text" inputmode="decimal" data-montant autocomplete="off" class="num montant" data-b="upTo" value="${C.money(b.upTo, null, 3)}" style="width:130px" aria-label="Tranche ${i + 1} : jusqu'à">`}</td>
            <td class="r"><input type="text" inputmode="decimal" data-montant autocomplete="off" class="num" data-b="rate" value="${h(frChiffre(b.rate))}" style="width:90px" aria-label="Tranche ${i + 1} : taux"> %</td>
            <td class="r">${brackets.length > 1 ? `<button type="button" class="btn btn-ghost btn-sm" data-brm="${i}" title="Retirer cette tranche" aria-label="Retirer la tranche ${i + 1}">✕</button>` : ''}</td></tr>`).join('');
        $$('[data-brm]', $('#rf-br')).forEach(b => b.onclick = () => { brackets.splice(Number(b.dataset.brm), 1); marquer(); drawRows(); });
        majDe(); drawDemo();
      };
      const majDe = () => {
        let from = 0;
        brackets.forEach((b, i) => { const c = $(`#rf-br [data-de="${i}"]`); if (c) c.textContent = C.money(from, cur); from = b.upTo == null ? from : b.upTo; });
      };
      // Un exemple vaut mieux qu'un barème : on montre ce que ça donne sur un salaire courant.
      const drawDemo = () => {
        const demo = [1000, 1500, 2500, 4000].map(g => {
          const c = C.computePayslip({ grossSalary: g, children: 0, headOfFamily: false }, C.saisieDeLaFiche({}, {}), { ...readRates(), brackets });   // au mois du jour, comme un bulletin
          return `<tr><td>${C.money(g, cur)}</td><td class="r">${C.money(c.cnssEmployee, cur)}</td><td class="r">${C.money(C.round3(c.irpp + c.css), cur)}</td><td class="r"><strong>${C.money(c.net, cur)}</strong></td><td class="r">${C.money(c.employerCost, cur)}</td></tr>`;
        }).join('');
        $('#rf-demo').innerHTML = `<h3 class="sub-h">Ce que ça donne, pour un célibataire sans enfant</h3>
          <table class="list compact"><thead><tr><th>Brut</th><th class="r">CNSS</th><th class="r">Impôt</th><th class="r">Net</th><th class="r">Coût employeur</th></tr></thead><tbody>${demo}</tbody></table>`;
      };
      const readRates = () => {
        const v = formValues($('#rf'));
        const out = {};
        ['cnssEmployee', 'cnssEmployer', 'accidentRate', 'tfpRate', 'foprolosRate', 'solidarity', 'solidariteSeuil', 'proRate', 'proCap', 'headOfFamily', 'perChild', 'maxChildren', 'leaveDaysPerYear', 'workedDays', 'heuresMois', 'hsMaj1', 'hsMaj2', 'hsMaj3', 'preavisJours', 'indemniteJoursParAn']
          .forEach(k => { out[k] = Number(v[k]) || 0; });
        out.convention = String(v.convention || '').trim().slice(0, 120);
        out.anciennete = anciennete.map(t => ({ ans: Number(t.ans) || 0, taux: Number(t.taux) || 0 })).filter(t => t.ans > 0 && t.taux > 0).sort((a, b) => a.ans - b.ans);
        // Les régimes des contrats (H4) : une case vide n'est pas un zéro — elle laisse le taux général.
        const rc = {};
        $$('#rf-rc [data-rc]').forEach(i => { if (chiffreLisible(i)) (rc[i.dataset.rc] = rc[i.dataset.rc] || {})[i.dataset.k] = lireChiffre(i); });
        $$('#rf-rc [data-rc-irpp]').forEach(i => { if (i.checked) (rc[i.dataset.rcIrpp] = rc[i.dataset.rcIrpp] || {}).sansIrpp = true; });
        out.regimesContrat = C.normaliserRegimes(rc);
        return out;
      };
      // Le garde-fou des Paramètres (7.30.0), porté ici : le bouton « Enregistrer » vivait trois
      // écrans sous le premier taux, vert au repos (U-11), et changer d'onglet jetait en silence ce
      // qu'on venait de régler. La barre n'apparaît qu'après une modification, reste collée au bas
      // de l'écran, et quitter la page ou l'onglet pose la question.
      let modifie = false;
      const marquer = () => { if (modifie) return; modifie = true; $('#rf-bar').hidden = false; reportDirty(); };
      const enregistrer = () => {
        const b = brackets.filter(x => x.upTo == null || Number(x.upTo) > 0);
        if (!b.some(x => x.upTo == null)) b.push({ upTo: null, rate: b.length ? b[b.length - 1].rate : 0 });
        // `tfpTouche` (9.1.1) : enregistrer ces barèmes, c'est avoir décidé. Sans ce drapeau, la
        // proposition du métier reviendrait écraser le taux le jour où quelqu'un change d'activité
        // dans l'assistant — le défaut exact de `regimeTouche` en 7.30.0, qui n'était pas enregistré
        // et repartait à `undefined` au rejeu.
        // (1.390.456) Ce qui se règle ailleurs reste : les équipes, les fériés, la nuit, les retards, les rubriques. Enregistrer les
        // barèmes les effaçait tous, sauf les jours de repos (1.249.0) ; « Revenir aux valeurs livrées » aussi.
        data.payrollSettings = { ...(data.payrollSettings || {}), ...readRates(), brackets: b, tfpTouche: true };
        save(true); modifie = false; clearGuard(garde);
        return true;
      };
      const garde = { dirty: () => modifie, what: 'les barèmes de paie', save: enregistrer };
      setGuard(garde);
      drawRows(); drawAnc();
      $('#anc-add').onclick = () => { const der = anciennete[anciennete.length - 1]; anciennete.push({ ans: der ? Number(der.ans) + 5 : 2, taux: '' }); marquer(); drawAnc(); const c = $$('#rf-anc [data-anc=taux]').pop(); if (c) c.focus(); };
      $('#rf').oninput = $('#rf').onchange = e => {
        const el = e.target;
        if (el && el.dataset && el.dataset.anc) {
          const i = Number(el.closest('tr').dataset.ai);
          if (anciennete[i]) anciennete[i][el.dataset.anc] = el.value.trim() === '' ? '' : (el.dataset.anc === 'taux' ? lireMontant(el.value) : Number(el.value));
        }
        if (el && el.dataset && el.dataset.b) {
          const i = Number(el.closest('tr').dataset.i);
          // Un champ vidé pour retaper n'est pas un zéro (7.19.0) : on n'écrit rien tant qu'il est vide.
          if (el.value.trim() !== '' && !el.validity.badInput) brackets[i][el.dataset.b] = 'montant' in el.dataset ? lireMontant(el.value) : Number(el.value);
          majDe();
        }
        marquer(); drawDemo();
      };
      $('#add-br').onclick = () => {
        const last = brackets[brackets.length - 1];
        const prev = brackets.length > 1 ? brackets[brackets.length - 2].upTo : 0;
        brackets.splice(brackets.length - 1, 0, { upTo: (Number(prev) || 0) + 10000, rate: last.rate });
        marquer(); drawRows();
      };
      if ($('#rf-2026-prendre')) $('#rf-2026-prendre').onclick = () => {
        C.tauxAvant2026(data).forEach(x => { const i = $(`#rf [name=${x.cle}]`); if (i) i.value = x.livre; });
        marquer(); drawDemo();
        toast('Les taux de 2026 sont dans leurs cases : « Enregistrer les barèmes » les garde.');
      };
      $('#rf-save').onclick = () => { enregistrer(); toast('Barèmes enregistrés — les bulletins déjà établis ne changent pas'); draw(); };
      $('#rf-cancel').onclick = async () => {
        if (!await confirmDialog('Abandonner les modifications des barèmes ?\n\nCe qui vient d\'être saisi et pas encore enregistré sera perdu.', 'Abandonner', true)) return;
        modifie = false; clearGuard(garde); draw();
      };
      $('#rf-reset').onclick = async () => {
        // Le bouton dit le geste, pas « Confirmer » : on REMPLACE des taux qu'on avait décidés.
        if (!await confirmDialog('Revenir aux valeurs livrées avec SkanFact ?\n\nLes taux et le barème réglés ici seront remplacés. Tes équipes, tes horaires et tes jours fériés ne bougent pas. Les bulletins déjà établis gardent leur propre calcul et ne changeront pas.', 'Revenir aux valeurs livrées', true)) return;
        modifie = false; clearGuard(garde);
        const reste = { ...(data.payrollSettings || {}) }; [...Object.keys(readRates()), 'brackets', 'tfpTouche'].forEach(k => delete reste[k]);
        data.payrollSettings = reste; save(true); toast('Barèmes réinitialisés'); draw();
      };
    }

    // L'en-tête se redessine AVEC le corps : c'est ce qui manquait, et c'est pour ça que le bouton
    // vert contredisait l'onglet. `bindHead` rearme le bouton du moment — sans quoi il serait
    // visible et inerte, ce qui est pire qu'absent.
    // (1.267.0) Les quatre étapes du mois, en tête de « Le mois » (la maquette, « chemin-m ») : chacune dit où elle en est, la
    // première qui n'est pas faite est « en cours », celle qu'on regarde est ouverte. Un clic l'ouvre. « Pointer » porte ce qui
    // reste à régler, « Déclarer » les déclarations proches ; « Par salarié » et « Les horaires » sont sous « Pointer ».
    const etapesHtml = () => {
      const y = Number(s.year), m = Number(s.month), ouverte = ETAPE_DE[s.tab] || '';
      // Le compte de « À régler » se dit même sur une étape faite : un compteur dit le chiffre de sa liste (1.259.0).
      const ET = etapesDuMois(y, m), nbReg = ptVerrouille(ymPt(y, m)) ? 0 : aReglerMois(y, m).length;
      const dues = C.socialDue(data, C.today()).filter(x => x.late || x.dueDate <= C.addDays(C.today(), 31)).length;
      const nb = { pointage: nbReg ? [nbReg, `${pl(nbReg, 'chose')} ${motRegler(y, m)}`, bulletinsEtablis(y, m)] : null, declarations: dues ? [dues, `${pl(dues, 'déclaration')} à déposer bientôt`] : null };
      return `<div class="pa-chemin" role="tablist" aria-label="${h(capi(MONTHS_LONG[m - 1]))} ${y} en quatre étapes">${ET.map((e, i) =>
        `<button type="button" role="tab" class="pa-etape${e.etat === 'fait' ? ' fait' : e.etat === 'ici' ? ' cours' : ''}${ouverte === e.id ? ' ouverte' : ''}" data-sous="${e.id}" data-etat="${e.etat}" aria-selected="${ouverte === e.id}"><span class="n">${e.etat === 'fait' ? lfIc('coche', 13, 3) : i + 1}</span><b>${h(e.titre)}</b>${e.qui ? `<small class="pa-qui">${h(e.qui)}</small>` : ''}<span class="d">${h(e.dit)}</span>${nb[e.id] ? `<span class="pm-nb${nb[e.id][2] ? ' gris' : ''}" title="${h(nb[e.id][1])}">${nb[e.id][0]}</span>` : ''}</button>`).join('')}</div>
        ${(() => { const ici = ET.find(e => e.etat === 'ici'), vue = ET.find(e => e.id === ouverte);
          // (1.330.0) L'étape affichée n'est pas celle du moment (une étape faite qu'on relit, une à venir) : la ligne le dit et
          // y mène — un seul repère dans la frise, et plus de doute sur « où j'en suis ».
          return ici && vue && ici.id !== vue.id ? `<p class="pa-ou" id="pa-ou">${lfIc(vue.etat === 'fait' ? 'coche' : 'aide', 14)}<span>Tu regardes <b>${h(vue.titre)}</b>${vue.etat === 'fait' ? ', fait' : ''}. L'étape du moment : <b>${h(ici.titre)}</b> — ${h(ici.dit)}.</span><button type="button" class="btn btn-sm" data-aller-sous="${h(ici.id)}">Aller à « ${h(ici.titre)} »</button></p>`
            // (1.390.465) Au téléphone, ce que dit l'étape ouverte se lit sous la frise : dans sa colonne, un mot par ligne en faisait six.
            : vue ? `<p class="pa-vue-dit">${h(vue.dit)}</p>` : ''; })()}
        ${ouverte === 'pointage' ? `<div class="pa-sous-l" role="group" aria-label="Le pointage du mois"><button type="button" data-sous="pt-salarie" aria-pressed="${s.tab === 'pt-salarie'}">${lfIc('personne', 14)} Par salarié</button><button type="button" data-sous="pt-horaires" aria-pressed="${s.tab === 'pt-horaires'}">${lfIc('horloge', 14)} Les horaires</button></div>` : ''}`;
    };
    // (1.330.0) La frise du mois et l'en-tête suivent ce que le pointage vient de changer (mois validé, journées validées,
    // mois rouvert) : sous un mois validé, ils disaient encore « 1 chose à régler » jusqu'au clic suivant. Redessinés
    // seulement quand la frise a changé : le pointage se redessine à chaque case.
    let friseVue = '';
    const majTeteDuMois = () => { if (!$('#p-sous .pa-chemin') || etapesHtml() === friseVue) return; $('#p-head').innerHTML = pHead(); bindHead(); };
    const bindHead = () => {
      $('#p-mois').innerHTML = pMois(); $('#p-mois').hidden = (P_SANS_ANNEE.includes(s.tab) && s.tab !== 'pt-horaires') || !data.employees.length;
      $('#p-mois').classList.toggle('pa-mois-inerte', s.tab === 'pt-horaires'); $('#p-mois').inert = s.tab === 'pt-horaires';
      $('#p-mois').title = s.tab === 'pt-horaires' ? 'Les horaires valent pour tous les mois' : '';
      // Au téléphone, la bande défile au doigt : le mois choisi vient au milieu (sinon on voyait janvier).
      { const on = $('#p-mois .cp-mo.on'), rangee = on && on.parentElement; if (rangee && rangee.scrollWidth > rangee.clientWidth) rangee.scrollLeft = on.offsetLeft - (rangee.clientWidth - on.offsetWidth) / 2; }
      // (1.251.0) Un mois de la bande : toute la page passe à ce mois (le trimestre CNSS suit) ; « Toute l'année » ouvre l'année.
      $$('#p-mois [data-p-mois]').forEach(b2 => b2.onclick = () => {
        const m2 = b2.dataset.pMois;
        if (!m2) { s.tab = 'annee'; marquerVue(); draw(); return; }
        s.month = m2; s.quarter = String(Math.ceil(Number(m2) / 3)); s.moisTouche = true; s.decl = 'mois';
        // (1.387.31, issue 16, constat 20) « Payer » ne suit pas dans un mois où il n'y a encore rien à payer : emmené d'octobre
        // en novembre, il ouvrait un écran vide (« Tu regardes Payer. L'étape du moment : Pointer »). Les autres étapes suivent :
        // à venir, elles disent ce qu'il reste à faire (« Établir », « la paie n'ajoute rien à la déclaration »).
        const ET2 = etapesDuMois(Number(s.year), Number(m2)), vue2 = ET2.find(e => e.id === ETAPE_DE[s.tab]);
        if (s.tab === 'annee' || (s.tab === 'payer' && vue2 && vue2.etat !== 'fait' && vue2.etat !== 'ici')) s.tab = (ET2.find(e => e.etat === 'ici') || { id: 'bulletins' }).id;
        draw(); const f = $(`#p-mois [data-p-mois="${m2}"]`); if (f) f.focus();
      });
      // (1.390.480) De décembre, la flèche ouvrait décembre prochain, et la CNSS d'un trimestre qui n'a pas commencé : l'année en cours s'arrête au mois du jour.
      $$('#p-an-prec, #p-an-suiv').forEach(b2 => b2.onclick = () => { const k = years.indexOf(s.year) + (b2.id === 'p-an-prec' ? 1 : -1); if (years[k]) { s.year = years[k]; if (s.year === C.today().slice(0, 4)) s.month = String(Math.min(Number(s.month) || 12, Number(C.today().slice(5, 7)))); s.quarter = String(Math.ceil((Number(s.month) || 12) / 3)); s.moisTouche = true; draw(); const f = $(`#${b2.id}`); if (f && !f.disabled) f.focus(); } });


      if ($('#p-gen')) $('#p-gen').onclick = () => etablirBulletins();
      if ($('#p-regler')) $('#p-regler').onclick = () => allerVue('pointage');
      if ($('#p-envoyer')) $('#p-envoyer').onclick = () => allerVue('pointage');
      if ($('#p-ecrire')) $('#p-ecrire').onclick = () => navigate('#/comptable');
      if ($('#p-bap')) $('#p-bap').onclick = () => approuverBulletins(Number(s.year), Number(s.month));
      if ($('#p-corr-ok')) $('#p-corr-ok').onclick = () => { const x = C.payslipsOf(data, Number(s.year), Number(s.month)).find(b => correctionEnAttente(b)); if (x) accepterCorrection(x); };
      if ($('#p-payer')) $('#p-payer').onclick = () => payerSalairesFenetre(Number(s.year), Number(s.month), () => draw());
      if ($('#p-remettre')) $('#p-remettre').onclick = () => remettreBulletins();
      // (1.267.0) Le vert d'« Aujourd'hui » mène au mois et à l'étape de son geste ; « Embaucher » ouvre la fiche d'un salarié.
      if ($('#p-jour-go')) $('#p-jour-go').onclick = () => { const p = principalDuJour(); if (p) allerAuMois(p); };
      if ($('#p-embaucher')) $('#p-embaucher').onclick = () => employeeForm(null, () => { paieState.tab = 'salaries'; render(); });
      // (1.256.0) Le menu ⋯ de la maquette : quatre groupes (ce mois, les salariés, calculer, réglages).
      if ($('#p-plus')) $('#p-plus').onclick = ev => { const y0 = Number(s.year), m0 = Number(s.month), mo0 = MONTHS_LONG[m0 - 1], du = C.payslipsOf(data, y0, m0); RowMenu.ouvrir(ev.currentTarget, [
        { titre: 'Ce mois' },
        ...(du.length ? [{ icon: 'loupe', label: 'Journal de paie', hint: `${mo0} ${y0} : une ligne par salarié, les totaux · aperçu, PDF`, run: () => journalDePaieFenetre(y0, m0) },
          { icon: 'loupe', label: 'Ordre de virement', hint: `les salaires ${deNomP(mo0)} payés par virement · aperçu, PDF`, run: () => ordreVirementApercu(y0, m0) }] : []),
        { icon: 'texte', label: 'Les primes et retenues du mois…', hint: `${mo0} : prime exceptionnelle, panier, commission, retenue ; ou collées d'un tableur`, run: () => variablesFenetre(y0, m0, () => draw()) },
        { titre: 'Les salariés' },
        // (1.390.465) Au téléphone, « Embaucher » vit ici (et en vert sur « L'équipe ») : il prenait une ligne entière en haut de chaque vue.
        ...($('#p-embaucher') && !$('#p-embaucher').getClientRects().length ? [{ icon: 'nouveau', label: 'Embaucher', hint: 'la fiche d\'un nouveau salarié', run: () => $('#p-embaucher').click() }] : []),
        { icon: 'dossier', label: 'Registre du personnel', hint: 'la liste que l\'inspection du travail peut demander', run: () => allerVue('registre') },
        { icon: 'pdf', label: 'Un document pour un salarié', hint: 'bulletin, attestations, contrat, avenant, certificat, solde', run: () => choisirSalarie('Un document pour qui ?', e => hrDocForm(e, () => draw())) },
        { icon: 'extraire', label: 'Importer des salariés', hint: 'depuis un tableur ou ton ancien logiciel de paie', run: () => importerTableau('salaries', () => { paieState.tab = 'salaries'; render(); }) },
        { titre: 'Calculer' },
        { icon: 'argent', label: 'Combien coûte une embauche ?', hint: 'le net et le coût d\'un salaire, à partir du brut ou du net', run: () => simulationEmbauche() },
        { icon: 'argent', label: 'Augmenter les salaires…', hint: 'plusieurs salariés d\'un coup, ou un seul depuis un mois passé : le rappel se calcule', run: () => augmentationLot(() => draw()) },
        { icon: 'pdf', label: 'Une saisie sur salaire reçue', hint: 'la retenue d\'un jugement, chaque mois', run: () => choisirSalarie('Une saisie sur le salaire de qui ?', e => saisieFenetre(e, null, () => draw())) },
        { icon: 'annuler', label: 'Un départ…', hint: 'démission, fin de contrat, licenciement, retraite', run: () => choisirSalarie('Qui part ?', e => sortieFenetre(e, () => draw())) },
        { titre: 'Réglages' },
        { icon: 'modifier', label: 'Réglages de la paie', hint: 'taux, horaires, convention : ce qui est réglé et ce qui ne l\'est pas', run: () => allerVue('baremes') },
        { icon: 'client', label: 'Qui fait ma paie', hint: `${(PAIE_MODES.find(x => x[0] === paieMode()) || [])[1] || ''} · changer…`, run: () => quiFaitLaPaie() }
      ], { titre: 'La paie', classe: 'gestes-menu', label: 'Autres gestes de la paie' }); };
      // (1.256.0) La pastille des présences : les demandes de congé qui attendent une réponse.
      const dem = (data.leaves || []).filter(l => l.statut === 'demande').length, bp = $('#p-tabs [data-af="pointage"]');
      // (1.267.0, morceau C) « Aujourd'hui » compte les demandes et « À ne pas oublier » (la maquette) ; « Le mois », ce qui
      // retient les bulletins du mois choisi (la même liste que l'étape « Pointer »).
      const rap = lignesARappeler(rappelsDuJour()).length, nAuj = dem + rap;
      if (bp) { bp.hidden = !nAuj; bp.textContent = nAuj ? String(nAuj) : ''; bp.title = nAuj ? [dem ? `${pl(dem, 'demande')} de congé à répondre` : '', rap ? `${pl(rap, 'chose')} à ne pas oublier` : ''].filter(Boolean).join(' · ') : ''; }
      const nMo = C.missingPayslips(data, Number(s.year), Number(s.month)).length ? bloquantsDe(Number(s.year), Number(s.month)).length : 0, bmo = $('#p-tabs [data-af="bulletins"]');
      if (bmo) { bmo.hidden = !nMo; bmo.textContent = nMo ? String(nMo) : ''; bmo.title = nMo ? `${pl(nMo, 'chose')} à régler avant les bulletins` : ''; }
      const af = aFaireSalaries(), b = $('#p-tabs [data-af="salaries"]');
      if (b) { b.hidden = !af; b.textContent = af ? String(af) : ''; b.title = af ? `${pl(af, 'fiche')} à compléter` : ''; }
      // (plateforme) 1.234.0 — la pastille des déclarations (la maquette) : celles dont l'échéance est passée ou proche, pas encore déposées.
      // (1.256.0) Les sous-vues comme la maquette : une rangée d'onglets soulignés (l'icône, le nom ; ce qu'il montre au survol).
      const vueP = PAIE_VUE_DE[s.tab] || s.tab;
      // (1.355.0) Sans salarié, ni « La journée » ni « Congés et absences » : deux onglets sous l'état vide s'allumaient sur rien.
      $('#p-sous').innerHTML = (friseVue = vueP === 'bulletins' && s.tab !== 'annee' && data.employees.length ? etapesHtml() : '') || (PAIE_SOUS[vueP] && data.employees.length ? `<div class="onglets-f pa-sous pm-sous" role="tablist" aria-label="${h((PAIE_VUES.find(v => v[0] === (PAIE_VUE_DE[s.tab] || s.tab)) || [])[1] || '')}">${PAIE_SOUS[PAIE_VUE_DE[s.tab] || s.tab].map(([id, l, ic, d]) => `<button type="button" role="tab" data-sous="${id}" aria-selected="${s.tab === id}" title="${h(d || '')}">${ic ? lfIc(ic, 15) : ''}<b>${l}</b>${id === 'pointage' && !ptVerrouille(ymPt(s.ptY, s.ptM)) ? (n => n ? ` <span class="pm-nb" title="${pl(n, 'chose')} à régler">${n}</span>` : '')(aReglerMois(Number(s.ptY), Number(s.ptM)).length) : ''}</button>`).join('')}</div>` : '');
      $$('#p-sous [data-sous]').forEach(b2 => b2.onclick = async () => { if (b2.dataset.sous === s.tab || !await leaveOk()) return; clearGuard(); s.tab = b2.dataset.sous; draw(); });
      // (1.330.0) « Aller à « Bulletins » » : son propre attribut, pour qu'une étape de la frise reste UN élément.
      $$('#p-sous [data-aller-sous]').forEach(b2 => b2.onclick = async () => { if (!await leaveOk()) return; clearGuard(); s.tab = b2.dataset.allerSous; draw(); });
      const ouvrirSalarie = () => employeeForm(null, () => { paieState.tab = 'salaries'; render(); });
      if ($('#new-emp')) $('#new-emp').onclick = ouvrirSalarie;
      if ($('#emp-first')) $('#emp-first').onclick = ouvrirSalarie;
      if ($('#emp-imp')) $('#emp-imp').onclick = () => importerTableau('salaries', () => { paieState.tab = 'salaries'; render(); });
      // (DIR-17, issue 8) Un congé posé hors du mois affiché ne se voyait pas : la page va au mois de son début.
      if ($('#new-lv')) $('#new-lv').onclick = () => leaveForm(null, null, l => {
        if (l && /^\d{4}-\d{2}/.test(l.from || '')) { const m2 = String(Number(l.from.slice(5, 7))); s.year = l.from.slice(0, 4); s.month = m2; s.quarter = String(Math.ceil(Number(m2) / 3)); s.moisTouche = true; }
        draw();
      });
      if ($('#new-av')) $('#new-av').onclick = () => advanceForm(null, null, () => draw());
    };
    // (1.390.233, essai B du 10/07/2028) Les salaires d'un mois passé, établis et jamais payés : l'Accueil annonçait
    // « 3 379,646 de salaires établis à payer » (quatre bulletins de décembre 2026), et la Paie s'ouvrait sur juin 2028,
    // payé, sans un mot. Le bandeau dit le plus ancien de ces mois, combien, et mène à lui ; une fois dessus, son bouton
    // paie. Il reste en place d'un mois à l'autre (rien ne glisse sous la souris) et s'en va quand tout est payé.
    function poserImpayes() {
      const el = $('#p-impayes');
      if (!el) return;
      const avant = `${entree.year}-${String(entree.month).padStart(2, '0')}`;
      const vieux = (PAIE_VUE_DE[s.tab] || s.tab) === 'bulletins' ? C.salairesDus(data).mois.filter(x => x.ym < avant) : [];
      if (!vieux.length) { el.innerHTML = ''; return; }
      const x = vieux[0], nom = `${MONTHS_LONG[x.month - 1]} ${x.year}`, de = C.deLibelle(nom), cur = company().currency;
      const dessus = Number(s.year) === x.year && Number(s.month) === x.month, autres = vieux.length - 1;
      el.innerHTML = `<div class="bandeau ambre pa-bandeau" id="p-impayes-b" role="status">${lfIc('argent', 18)}<span class="txt"><b>Les salaires ${h(de)} ne sont pas payés : ${C.money(x.total, cur)}</b><span>${x.n > 1 ? `${x.n} bulletins établis, jamais payés` : 'Un bulletin établi, jamais payé'}${autres ? ` ; et ${autres > 1 ? `${autres} autres mois` : 'un autre mois'} après lui` : ''}. Payés hors de SkanFact ? Note-les payés, à leur date : tes écritures et l'Accueil suivront.</span></span>
        <button type="button" class="btn btn-sm" id="p-impayes-go" data-ym="${x.ym}">${dessus ? `${lfIc('carte', 14)} Payer les salaires ${h(de)}` : `Voir ${h(nom)}`}</button></div>`;
      $('#p-impayes-go').onclick = () => {
        if (Number(s.year) === x.year && Number(s.month) === x.month) { payerSalairesFenetre(x.year, x.month, () => draw()); return; }
        s.year = String(x.year); s.month = String(x.month); s.quarter = String(Math.ceil(x.month / 3)); s.moisTouche = true; s.tab = 'payer'; marquerVue(); draw();
      };
    }
    const draw = dansUnLot(() => {
      // (1.256.0) Un rôle à qui les salaires sont cachés (la maquette, « Une vendeuse sans le droit Paie ») : la page le dit,
      // et à qui demander son bulletin ; aucun montant ne s'affiche.
      const dr = bridge.droitsDossier();
      if (dr && Array.isArray(dr.cachees) && (dr.cachees.includes('payslips') || dr.cachees.includes('employees'))) {
        const qui = company().managerName || 'la direction';
        $('#p-head').innerHTML = `<div class="ph-t"><h1>Paie</h1></div>`;
        $('#p-body').innerHTML = `<div class="empty pa-droit" id="p-droit">${lfIc('cadenas', 28)}<b>La paie se voit avec le droit « Paie »</b><span>Les salaires de chacun ne se montrent qu'à qui a ce droit : ${h(qui)} et, s'il y en a un, le cabinet qui tient la paie. Ton rôle ne l'a pas.</span><span>Ton bulletin, un congé, une attestation : demande-les à ${h(qui)}. Ton bulletin t'est remis chaque mois.</span></div>`;
        return;
      }
      syncMois(); // chaque dessin relit le mois de la bande (un clic sur la bande ne repasse pas par la route)
      $('#p-head').innerHTML = pHead(); bindHead(); poserGuideMoi();
      if (!data.employees.length) { $('#p-body').innerHTML = ''; return; }
      poserImpayes();
      if (s.tab === 'salaries') return drawEmployees();
      if (s.tab === 'conges') return drawLeaves();
      if (s.tab === 'avances') return drawAdvances();
      if (s.tab === 'declarations') return drawDeclarations();
      if (s.tab === 'registre') return drawRegister();
      if (s.tab === 'baremes') return drawRates();
      if (s.tab === 'pt-jour') return drawAujourdhui();
      if (s.tab === 'pt-semaine') return drawSemaine();
      if (s.tab === 'payer') return drawPayer();
      if (s.tab === 'pointage') return drawPointage();
      if (s.tab === 'pt-salarie') return drawPtSalarie();
      if (s.tab === 'pt-horaires') return drawPtHoraires();
      if (s.tab === 'annee') return drawAnnee();
      drawSlips();
    });
    // Aller à une vue (ou sous-vue) depuis un geste : la question des réglages non enregistrés se pose ici aussi.
    async function allerVue(v) { if (v === s.tab || !await leaveOk()) return; clearGuard(); s.tab = v; marquerVue(); draw(); }
    const marquerVue = () => $$('#p-tabs [data-tab]').forEach(x => { const on = x.dataset.tab === (PAIE_VUE_DE[s.tab] || s.tab); x.classList.toggle('active', on); x.setAttribute('aria-selected', String(on)); });
    // Changer d'onglet quitte les Barèmes : la question « modifications non enregistrées » se pose
    // ici comme à la sortie de la page (10.12.0), et le garde-fou des Barèmes ne survit pas à
    // l'onglet qu'il protégeait.
    $$('#p-tabs [data-tab]').forEach(b => b.onclick = async () => {
      // (1.267.0) Un clic sur ce qu'on regarde déjà ne fait rien : « Aujourd'hui » sur la journée, « Le mois » sur une de ses
      // quatre étapes. L'onglet « Aujourd'hui » porte le nom `pointage` ; la vue `pointage`, elle, est l'étape « Pointer ».
      const deja = b.dataset.tab === 'pointage' ? s.tab === 'pt-jour' : b.dataset.tab === 'bulletins' ? !!ETAPE_DE[s.tab] : b.dataset.tab === s.tab;
      if (deja) return;
      if (!await leaveOk()) return;
      clearGuard();
      // (1.259.0) « Présences » ouvre « La journée » : le geste du soir. (1.267.0) « Aujourd'hui » l'ouvre sur le jour même ;
      // « Le mois » s'ouvre sur l'étape en cours du mois à traiter (la maquette : « clique celle que tu veux faire »).
      s.tab = b.dataset.tab === 'pointage' ? 'pt-jour' : b.dataset.tab;
      if (s.tab === 'pt-jour') delete s.ptJourIso;
      // (1.251.0) Le mois par défaut se choisit en changeant de vue, jamais à chaque dessin : établir les bulletins du mois
      // fait avancer le « mois à traiter », et la page aurait sauté au mois suivant sous les yeux.
      moisParDefaut();
      // (1.267.0) L'étape qui attend un geste (payer, établir, régler), sinon la première qui n'est pas faite : un mois en cours
      // aux bulletins établis s'ouvrait sur « Pointer », qui dure jusqu'à son dernier jour.
      if (s.tab === 'bulletins') { const yy = Number(s.year), mo = Number(s.month), a = actionDuMois(yy, mo); s.tab = a ? a.etape : (etapesDuMois(yy, mo).find(e => e.etat === 'ici') || { id: 'bulletins' }).id; }
      marquerVue();
      draw();
    });
    draw();
    // (plateforme) 1.232.0 — un geste demandé depuis la recherche (Ctrl K) : le bouton principal du mois, s'il est celui-là.
    if (s.geste) {
      const g = s.geste; delete s.geste;
      const b = $({ payer: '#p-payer', etablir: '#p-gen', remettre: '#p-remettre', approuver: '#p-bap' }[g] || '#rien');
      if (b && !b.disabled) b.click();
      else toast({ payer: 'Rien à payer ce mois-ci', etablir: 'Tous les bulletins du mois sont établis', remettre: 'Rien à remettre ce mois-ci', approuver: 'Aucun bulletin à approuver ce mois-ci' }[g] || 'Rien à faire ici', false);
    }
    // Le réseau qui part ou revient redessine la paie : son bandeau « Pas de réseau » suit la vérité du moment.
    if (!pagePaie.ecoute) {
      pagePaie.ecoute = true;
      const suivre = () => { if (routeOf(location.hash) === 'paie' && !document.querySelector('#modal-root .modal-bg')) render(true); };
      window.addEventListener('online', suivre);
      window.addEventListener('offline', suivre);
    }
  };

  // (plateforme) 1.225.0 — la fiche d'un salarié telle que sa maquette : un en-tête (chemin, état, le geste principal
  // calculé), ce qui manque en bandeau, à gauche ses onglets (bulletins, congés, avances, documents, son départ,
  // l'historique), à droite son contrat, son identité, comment le payer.
  const ficheSal = { onglet: 'bulletins' };
  const ficheDuSalarie = (parts) => {
    const e = employeeById(parts[0]);
    if (!e) return navigate('#/paie');
    if (ficheSal.id !== e.id) { ficheSal.id = e.id; ficheSal.onglet = e.hireDate && !(e.endDate && e.endDate < C.today()) && e.hireDate >= C.addDays(C.today(), -62) ? 'arrivee' : 'bulletins'; }
    const cur = company().currency;
    const st = C.payrollSettings(data), auj = C.today();
    const c = C.computePayslip(e, C.saisieDeLaFiche(e, st), st);
    const slips = C.payslipsOf(data).filter(p => p.employeeId === e.id).sort((a, b) => (b.year - a.year) || (b.month - a.month));
    const year = auj.slice(0, 4);
    const parti = !!(e.endDate && e.endDate < auj);
    const virement = (e.method || 'virement') === 'virement';
    const nuF = v => String(v || '').replace(/[\s-]/g, ''), auF = C.today();
    const memeQue = k => nuF(e[k]) ? (data.employees || []).filter(x => x.id !== e.id && x.active !== false && !(x.endDate && x.endDate < auF) && nuF(x[k]) === nuF(e[k]) && (k !== 'iban' || (x.method || 'virement') !== 'especes')).map(x => x.name).join(', ') : '';
    const finCdd = e.contract === 'cdd' && e.endDate && !parti && C.addDays(auj, 60) >= e.endDate;
    const manques = [!e.cnss && 'son n° CNSS', virement && !e.iban && 'son RIB'].filter(Boolean);
    const av = (n, g) => `<span class="pa-av${g ? ' pa-av-g' : ''}" aria-hidden="true" style="--c:${h(C.couleurDe(n || ''))}">${h(C.initialesDe(n || ''))}</span>`;
    const pastille = parti ? `<span class="statut">parti le ${C.fmtDate(e.endDate)}</span>` : manques.length ? `<span class="statut attire" title="Ce qu'il faut pour le payer et le déclarer">${h((m0 => m0.charAt(0).toUpperCase() + m0.slice(1))(manques.join(' et ')))} manque${manques.length > 1 ? 'nt' : ''}</span>`
      : finCdd ? `<span class="statut attire">CDD · finit le ${C.fmtDate(e.endDate)}</span>` : '<span class="statut ok">en poste</span>';
    const prin = parti ? `<button type="button" class="btn btn-primary" data-fs="doc" data-kind="certificat">${lfIc('pages', 15)} Son certificat de travail</button>`
      : manques.length ? `<button type="button" class="btn btn-primary" data-fs="completer">${lfIc('ecriture', 15)} Compléter : ${h(manques.join(' et '))}</button>`
        : finCdd ? `<button type="button" class="btn btn-primary" data-fs="renouveler">${lfIc('pages', 15)} Renouveler son contrat…</button>`
          : `<button type="button" class="btn btn-primary" data-fs="conge">${lfIc('croix', 15, 2.4)} Un congé…</button>`;
    const bandeaux = [];
    if (!parti && !e.cnss) bandeaux.push(`<div class="bandeau ambre pa-bandeau pa-ambre">${lfIc('aide', 18)}<span class="txt"><b>Son n° CNSS manque</b><span>Son bulletin se fait sans lui ; la déclaration du trimestre l'attendra. L'affiliation se fait à la CNSS (À VÉRIFIER\u2060 : le délai).</span></span><button type="button" class="btn btn-sm" data-fs="focus" data-focus="cnss">Le renseigner</button></div>`);
    if (!parti && virement && !e.iban) bandeaux.push(`<div class="bandeau ambre pa-bandeau pa-ambre">${lfIc('carte', 18)}<span class="txt"><b>Son RIB manque : son salaire ne peut pas partir par virement</b><span>Paie-le en espèces contre un reçu, ou ajoute son RIB : il passera dans l'ordre de virement.</span></span><button type="button" class="btn btn-sm" data-fs="focus" data-focus="iban">Ajouter son RIB</button></div>`);
    if (!parti && !virement && !e.iban) bandeaux.push(`<div class="bandeau info pa-bandeau" id="fs-especes">${lfIc('carte', 18)}<span class="txt"><b>Pas de RIB : son salaire se paie en espèces</b><span>Contre un reçu qu'il signe (il se prépare avec le paiement), pour que ta caisse se justifie. Avec son RIB, il passera dans l'ordre de virement.</span></span><button type="button" class="btn btn-sm" data-fs="focus" data-focus="iban">Ajouter son RIB</button></div>`);
    if (finCdd) bandeaux.push(`<div class="bandeau ambre pa-bandeau pa-ambre">${lfIc('echeance', 18)}<span class="txt"><b>Son CDD finit le ${C.fmtDate(e.endDate)}</b><span>Le renouveler (un avenant, une nouvelle date de fin), ou le laisser finir : son solde de tout compte et son certificat de travail se préparent dans « Son départ ». À VÉRIFIER\u2060 : le délai de prévenance.</span></span></div>`);
    const b = C.leaveBalance(data, e.id, Number(year));
    const avs = C.advancesOf(data, e.id), ouvertes = avs.filter(x => !x.done);
    const lvs = C.leavesOf(data, e.id, Number(year));
    // L'historique : ce qui s'est passé, déduit de ce que la paie garde (aucune trace inventée).
    const histo = () => {
      const E = [];
      if (e.hireDate) E.push([e.hireDate, 'Entrée', `${(C.contractLabel(e.contract || 'cdi') || '').split(' —')[0]}, ${e.position || 'poste à préciser'}`]);
      const asc = slips.slice().reverse();
      // (1.253.0) Le salaire de BASE qui change, au premier jour de son mois : « Brut de novembre » (une absence retirée), daté
      // du 30/11, se lisait le 2 novembre comme une hausse ou une baisse à venir.
      // (1.390.426) Payé à la journée ou à l'heure, sa base est son prix : le brut du mois suit ce qu'il a travaillé.
      const baseDe = x => (x.temps ? `${C.money(x.temps.taux, cur)} par ${uniteT(x.temps.unite)}` : C.money(C.round3(Number(x.prorata ? x.prorata.brutFiche : x.gross) || 0), cur));
      asc.forEach((x, k) => { if (k && baseDe(x) !== baseDe(asc[k - 1])) E.push([`${x.year}-${String(x.month).padStart(2, '0')}-01`, `Salaire de base dès ${MONTHS_LONG[x.month - 1]} ${x.year}`, `${baseDe(asc[k - 1])} → ${baseDe(x)}`]); });
      asc.forEach(x => { if (x.paidDate) E.push([x.paidDate, `Salaire ${deNomP(MONTHS_LONG[x.month - 1])} ${x.year} payé`, C.money(x.c.net, cur)]); if (x.remisLe) E.push([x.remisLe, `Bulletin ${deNomP(MONTHS_LONG[x.month - 1])} remis`, '']); });
      (data.leaves || []).filter(l => l.employeeId === e.id).forEach(l => E.push([l.from, C.leaveKindLabel ? C.leaveKindLabel(l.kind) : 'Congé ou absence', `du ${C.fmtDate(l.from)} au ${C.fmtDate(l.to)}`]));
      avs.forEach(a => E.push([a.date, 'Avance versée', C.money(a.amount, cur)]));
      (e.regularisations || []).forEach(x => E.push([x.le || `${x.pourMois}-01`, x.rappel ? 'Rappel de salaire' : 'Régularisation', `${C.money(x.amount, cur)} sur le bulletin ${deNomP(MONTHS_LONG[Number(x.pourMois.slice(5, 7)) - 1])} ${x.pourMois.slice(0, 4)}${x.motif ? ` · ${x.motif}` : ''}`]));
      C.saisiesOf(data, e).forEach(x => (x.versements || []).forEach(v => E.push([v.date, `Saisie sur salaire versée à ${x.creancier || 'son créancier'}`, C.money(v.amount, cur)])));
      (e.salaires || []).forEach(x => E.push([`${x.des}-01`, `Salaire changé, à partir ${deNomP(MONTHS_LONG[Number(x.des.slice(5, 7)) - 1])} ${x.des.slice(0, 4)}`, `${prixDit(x.payeAuAvant, x.tauxAvant, x.avant, cur)} → ${prixDit(x.payeAu, x.taux, x.brut, cur)}${x.le ? ` · noté le ${C.fmtDate(x.le)}` : ''}`]));
      slips.forEach(x => (x.paiementsAnnules || []).forEach(pa => E.push([pa.le, `Paiement ${deNomP(MONTHS_LONG[x.month - 1])} annulé`, pa.raison || ''])));
      (e.renouvellements || []).forEach(r => E.push([r.le, r.cdi ? 'Passé en CDI' : `CDD prolongé jusqu'au ${C.fmtDate(r.nouvelleFin)}`, `il finissait le ${C.fmtDate(r.ancienneFin)}`]));
      if (e.endDate) E.push([e.endDate, parti ? 'Sortie' : 'Fin de contrat prévue', '']);
      return E.sort((x, y) => String(y[0]).localeCompare(String(x[0])));
    };
    // (plateforme) 1.227.0 — « Son arrivée » (la maquette) : tant que l'entrée a moins de deux mois, ce qu'il faut avant et
    // autour de son premier bulletin, lu sur sa fiche ; deux points restent À VÉRIFIER (essai, visite médicale).
    const arrive = !!(e.hireDate && !parti && e.hireDate >= C.addDays(auj, -62));
    const premier = e.hireDate ? slips.find(x => Number(x.year) === Number(e.hireDate.slice(0, 4)) && Number(x.month) === Number(e.hireDate.slice(5, 7))) : null;
    const ARR = arrive ? [
      [true, 'Inscrit au registre du personnel', `entré le ${C.fmtDate(e.hireDate)}`],
      [!!e.contract, 'Son contrat', `${(C.contractLabel(e.contract || 'cdi') || '').split(' —')[0]}${e.contract === 'cdd' && e.endDate ? `, jusqu'au ${C.fmtDate(e.endDate)}` : ''} · le contrat se prépare dans « Documents »`],
      [!!e.cin, 'CIN', e.cin ? e.cin : 'à saisir sur sa fiche'],
      [Number(e.grossSalary) > 0, 'Salaire et primes', `${salaireDit(e, cur)}${C.payeAuTemps(e) ? '' : ' de base'}${(e.primes || []).length ? ` · ${e.primes.map(x => x.label).join(', ')}` : ''}`],
      [!!(premier && (premier.prorata || e.hireDate.slice(8, 10) === '01')), 'Premier bulletin au prorata', premier ? (premier.prorata || e.hireDate.slice(8, 10) === '01' ? `${MONTHS_LONG[premier.month - 1]} ${premier.year}` : `${MONTHS_LONG[premier.month - 1]} est au mois plein : à reprendre au prorata de son entrée`) : 'pas encore établi'],
      [!!e.cnss, 'N° CNSS', e.cnss ? e.cnss : 's\u2019il n\u2019en a pas, son immatriculation se demande à la CNSS (le délai : À VÉRIFIER\u2060)'],
      [!!e.iban, 'RIB', e.iban ? 'virement' : 'sans lui, son salaire se paie en espèces, contre reçu'],
      [e.trialEnd ? true : null, 'Période d\u2019essai', e.trialEnd ? `jusqu'au ${C.fmtDate(e.trialEnd)}` : 'sa durée et sa fin : celles du contrat, à noter sur sa fiche (À VÉRIFIER\u2060 : le Code du travail)'],
      [null, 'Visite médicale d\u2019embauche', 'À VÉRIFIER\u2060 : l\u2019obligation pour ton activité']] : [];
    const ONG = [...(arrive ? [['arrivee', 'Son arrivée', ARR.filter(x => x[0] === false).length]] : []), ['bulletins', 'Bulletins', slips.length], ['conges', 'Congés', lvs.length], ['avances', 'Avances', ouvertes.length], ['documents', 'Documents', ((e.documentsFaits || []).length + (e.attachments || []).length) || ''], ['depart', 'Son départ', ''], ['historique', 'Historique', '']];
    const og = ficheSal.onglet;
    const szs = C.saisiesOf(data, e);
    // (1.249.0) Toute liste de la fiche se pagine (Skander, 02/11 : 50 bulletins, un historique sans fin) ; une page par onglet,
    // qui repart à la première quand on change d'onglet ou de salarié.
    if (ficheSal.pgDe !== `${e.id}:${og}`) { ficheSal.pgDe = `${e.id}:${og}`; ficheSal.pg = { page: 1 }; }
    const pag = (L, noun, pluriel) => { const r = paginate(L, ficheSal.pg); return { rows: r.rows, bar: pagerBar(r.pg, { noun, pluriel }) }; };
    const docsFaits = (e.documentsFaits || []).slice().reverse();
    const pjArrets = (data.leaves || []).filter(l => l.employeeId === e.id).flatMap(l => (l.attachments || []).map(a => ({ a, l })));
    // (1.253.0) Les jours « absent » posés à la main au pointage de l'année (un congé saisi se lit déjà dans le tableau).
    const pointesDe = c => (og !== 'conges' ? [] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap(mm => C.pointageEnregistre(data, e.id, Number(year), mm)
      ? C.pointageDuMois(data, e, Number(year), mm).jours.filter(j => j.code === c && j.source === 'pointe' && !j.repos && !lvs.some(l => l.retenu && l.from <= j.iso && j.iso <= l.to)).map(j => `${year}-${String(mm).padStart(2, '0')}-${String(j.jour).padStart(2, '0')}`) : [])), pointesAn = pointesDe('A'), pointesC = pointesDe('C');
    // (1.390.457) Un congé noté dans « La journée » se retire de son solde : la fiche dit lesquels, « Pris » les compte.
    const datesP = L => `${h(L.slice(0, 6).map(d => C.fmtDate(d).slice(0, 5)).join(', '))}${L.length > 6 ? '…' : ''}`;
    const corps = og === 'conges' ? `<div class="pa-kv"><span>Acquis en ${h(year)}</span><b>${pct(b.acquired)} jour${sPl(b.acquired)}</b><span>Pris</span><b>${pct(b.taken)} jour${sPl(b.taken)}</b><span>Il lui reste</span><b class="${b.remaining < 0 ? 'warn-text' : ''}">${pct(b.remaining)} jour${sPl(b.remaining)}</b></div>
        ${lvs.length ? (P => `<table class="list compact pa-liste"><thead><tr><th>Nature</th><th>Du</th><th>Au</th><th class="r">Jours</th><th>Effet</th></tr></thead><tbody>${P.rows.map(l => `<tr class="clickable" data-lv="${h(l.id)}"><td>${h(l.kindLabel)}${(l.attachments || []).length ? ` <span class="small muted" title="${h(l.attachments.map(a => a.name).join(', '))}">· ${lfIc('piece', 12)} ${pl(l.attachments.length, 'fichier')}</span>` : l.kind === 'maladie' && !l.certificatLe ? ' <span class="statut attire">certificat ?</span>' : ''}</td><td class="nw">${C.fmtDate(l.from)}</td><td class="nw">${C.fmtDate(l.to)}</td><td class="r">${pct(l.days)}</td><td>${l.paid ? '<span class="ok-text">payée</span>' : effetNonPayee(l)}</td></tr>`).join('')}</tbody></table>${P.bar}`)(pag(lvs, 'absence'))
          : `<div class="empty">Aucun congé ni absence ${pointesAn.length ? 'saisi' : ''} en ${h(year)}.</div>`}${pointesC.length ? `<p class="small muted" id="fs-pointes-c">Notés au pointage de ${h(year)}, pris sur ses jours : ${pl(pointesC.length, 'jour')} de congé (${datesP(pointesC)}).</p>` : ''}${pointesAn.length ? `<p class="small muted" id="fs-pointes">Au pointage de ${h(year)} : ${pl(pointesAn.length, 'jour')} d'absence non payée (${h(pointesAn.slice(0, 6).map(d => C.fmtDate(d).slice(0, 5)).join(', '))}${pointesAn.length > 6 ? '…' : ''}) ; ${pointesAn.length > 1 ? 'ils se retirent du bulletin de leur mois' : 'il se retire du bulletin de son mois'}.</p>` : ''}<div class="pa-pied-o"><button type="button" class="btn btn-sm" id="add-lv">${lfIc('croix', 14, 2.4)} Un congé ou une absence</button></div>`
      : og === 'avances' ? (avs.length ? `${ouvertes.length ? `<ul class="pa-av-l" id="fs-av-cours">${ouvertes.map(x => avanceLigneHtml(x, cur)).join('')}</ul>` : ''}${avs.some(x => x.done) ? `<table class="list compact pa-liste"><thead><tr><th>Soldée${avs.filter(x => x.done).length > 1 ? 's' : ''} · versée le</th><th class="r">Avancé</th><th class="r">Il reste</th></tr></thead><tbody>${avs.filter(x => x.done).map(x => `<tr class="clickable" data-av="${h(x.id)}"><td class="nw">${C.fmtDate(x.date)}</td><td class="r nw">${C.money(x.amount, cur)}</td><td class="r nw">${x.done ? '<span class="ok-text">soldée</span>' : `<b>${C.money(x.remaining, cur)}</b>`}</td></tr>`).join('')}</tbody></table>` : ''}${ouvertes.length ? `<p class="small muted pa-note">${C.money(C.round3(ouvertes.reduce((a2, x) => a2 + x.remaining, 0)), cur)} se retiennent d'eux-mêmes sur les prochains bulletins.</p>` : ''}`
          : '<div class="empty">Aucune avance ni aucun prêt. Une avance se retient toute seule, mois après mois, sur ses bulletins.</div>')
          + (szs.length ? `<h3 class="pa-h3">Saisies sur salaire</h3><table class="list compact pa-liste" id="fs-saisies"><thead><tr><th>Créancier</th><th class="r">Retenu</th><th class="r">À lui verser</th><th class="r">Reste</th></tr></thead><tbody>${szs.map(x => `<tr class="clickable" data-sz="${h(x.id)}"><td><b>${h(x.creancier || '')}</b><small class="muted"> ${C.money(x.monthly, cur)} par mois</small></td><td class="r nw">${C.money(x.retenu, cur)}</td><td class="r nw">${x.aVerser ? `<b class="warn-text">${C.money(x.aVerser, cur)}</b>` : '—'}</td><td class="r nw">${x.done ? '<span class="ok-text">soldée</span>' : C.money(x.reste, cur)}</td></tr>`).join('')}</tbody></table>` : '')
          + `<div class="pa-pied-o"><button type="button" class="btn btn-sm" id="add-av">${lfIc('croix', 14, 2.4)} Une avance</button><button type="button" class="btn btn-sm" id="add-sz">${lfIc('croix', 14, 2.4)} Une saisie sur salaire</button></div>`
      : og === 'documents' ? (() => {
          // (1.249.0) Tous SES documents au même endroit (Skander, 02/11 : « on ne voit pas tous ses documents ») : ses fichiers
          // (CIN, contrat signé, diplôme…) et les certificats de ses arrêts, ses bulletins, les documents faits, puis préparer.
          const P = pag(slips, 'bulletin');
          return `<section class="fs-doc-s" id="fs-pj-s"><div class="fs-doc-t"><b>Ses fichiers</b><span class="mu">la copie de sa CIN, son contrat signé, un diplôme, un certificat… gardés 10 ans</span></div><div id="fs-pj"></div>
            ${pjArrets.length ? `<ul class="fs-doc-l" id="fs-pj-arrets">${pjArrets.map(({ a, l }) => `<li><span class="pjp-ic">${lfIc('piece', 15)}</span><span><b>${h(a.name || a.file)}</b><small>certificat de l'arrêt du ${C.fmtDate(l.from)} au ${C.fmtDate(l.to)}</small></span><button type="button" class="btn btn-sm" data-pj-arret="${h(l.id)}:${h(a.file)}">${lfIc('oeil', 14)} Ouvrir</button></li>`).join('')}</ul>` : ''}</section>
          <section class="fs-doc-s" id="fs-bul-s"><div class="fs-doc-t"><b>Ses bulletins</b><span class="mu">${pl(slips.length, 'bulletin')} · chacun se voit et s'exporte en PDF</span></div>
            ${slips.length ? `<table class="list compact pa-liste" id="fs-docs-bul"><tbody>${P.rows.map(x => `<tr class="clickable" data-voir-l="${h(x.id)}"><td><b>Bulletin ${h(deNomP(MONTHS_LONG[x.month - 1]))} ${x.year}</b><small>net ${C.money(x.c.net, cur)} · ${x.paidDate ? `payé le ${C.fmtDate(x.paidDate)}` : 'à payer'}${x.remisLe ? ` · remis le ${C.fmtDate(x.remisLe)}` : ''}</small></td><td class="r nw"><button type="button" class="btn btn-sm" data-voir="${h(x.id)}">${lfIc('oeil', 14)} Voir</button><button type="button" class="btn btn-sm btn-ghost" data-pdf-b="${h(x.id)}">${lfIc('exporter', 14)} PDF</button></td></tr>`).join('')}</tbody></table>${P.bar}` : '<div class="empty">Aucun bulletin encore.</div>'}</section>
          <section class="fs-doc-s" id="fs-faits-s"><div class="fs-doc-t"><b>Les documents faits</b><span class="mu">chaque PDF exporté depuis SkanFact, avec sa date</span></div>
            ${docsFaits.length ? `<table class="list compact pa-liste" id="fs-faits"><tbody>${docsFaits.slice(0, 20).map(x => `<tr><td><b>${h(C.hrDocLabel(x.kind))}</b><small>daté du ${C.fmtDate(x.date)} · exporté le ${C.fmtDate(x.le)}</small></td><td class="r"><button type="button" class="btn btn-sm" data-refaire="${h(x.id)}">${lfIc('oeil', 14)} Revoir…</button></td></tr>`).join('')}</tbody></table>${docsFaits.length > 20 ? `<p class="small muted">les 20 derniers sur ${docsFaits.length}</p>` : ''}` : '<p class="small muted fs-vide">Aucun document exporté encore : ceux que tu prépares ci-dessous s\'inscrivent ici.</p>'}</section>
          <section class="fs-doc-s" id="fs-prep-s"><div class="fs-doc-t"><b>Préparer un document</b><span class="mu">il se voit tel qu'il sortira, avant l'export · modèles et mentions : À VÉRIFIER\u2060 avec ton comptable</span></div>
            <div class="fs-prep" id="fs-docs">${C.HR_DOCS.filter(([k]) => k !== 'essai' || (e.trialEnd && e.trialEnd >= C.addDays(auj, -31))).map(([k, n, d]) => `<button type="button" class="fs-prep-c" data-fs="doc" data-kind="${h(k)}"><b>${h(n)}</b><small>${h(d)}</small></button>`).join('')}</div></section>`;
        })()
      : og === 'depart' ? (e.endDate ? (() => {
          const L = C.lignesDuSolde(data, e.id, e.endDate);
          return `<div class="pa-kv" id="fs-dep-kv"><span>${parti ? 'Parti le' : 'Fin prévue le'}</span><b>${C.fmtDate(e.endDate)}</b>${e.sortieMotif ? `<span>Motif</span><b>${h(motifSortie(e.sortieMotif))}</b>` : ''}${e.hireDate ? `<span>Ancienneté</span><b>${h(ancienneteDe(e, e.endDate))}</b>` : ''}<span>Congés pas pris</span><b>${nbJours(C.indemniteConges(data, e.id, e.endDate).solde)}</b>${ouvertes.length ? `<span>Avance qui reste</span><b>${C.money(C.round3(ouvertes.reduce((a2, x) => a2 + x.remaining, 0)), cur)}</b>` : ''}</div>
            ${/* (1.387.47, issue 16 constat 12) Le dernier bulletin se voit et s'établit ici : le salaire de son dernier mois n'est pas dans le solde. */''}${(() => { const fy = e.endDate.slice(0, 7), der = slips.find(x => `${x.year}-${String(x.month).padStart(2, '0')}` === fy), moisD = `${MONTHS_LONG[Number(fy.slice(5, 7)) - 1]} ${fy.slice(0, 4)}`;
              return der ? `<p class="small pa-note" id="fs-dep-bul">Son dernier bulletin, ${h(deDit(moisD))} : net ${C.money(der.c.net, cur)} · ${der.paidDate ? `payé le ${C.fmtDate(der.paidDate)}` : 'à payer'}. <button type="button" class="btn btn-sm" data-voir="${h(der.id)}">${lfIc('oeil', 14)} Voir</button></p>`
                : `<p class="small warn-text" id="fs-dep-bul">Son dernier bulletin, ${h(deDit(moisD))}, n'est pas encore fait : il paie ses jours jusqu'au ${C.fmtDate(e.endDate)}, au prorata. Le salaire de ce mois va sur ce bulletin, pas dans le solde. <button type="button" class="btn btn-sm" id="fs-dep-etablir">${lfIc('croix', 14, 2.4)} Établir son dernier bulletin…</button></p>`; })()}
            ${ouvertes.length ? `<p class="small pa-note" id="fs-dep-avance">Le solde ne retient pas l'avance : ses bulletins la remboursent, et ce qu'ils ne peuvent pas retenir se règle avec lui. <em>À VÉRIFIER\u2060 avec ton comptable : ce qui peut se retenir au départ.</em></p>` : ''}
            <table class="list compact pa-liste"><thead><tr><th>Son solde de tout compte, proposé</th><th class="r"></th></tr></thead><tbody>${L.map(l => `<tr><td>${h(l.label)}</td><td class="r nw">${l.amount || l.cle ? C.money(l.amount, cur) : '<span class="muted">à compléter dans le solde</span>'}</td></tr>`).join('')}</tbody></table>
            <div class="pa-pied-o">${/* (1.257.0) Une sortie notée par erreur, ou une démission reprise : tant que son dernier bulletin n'est pas payé, elle se retire. */''}${e.sortieMotif && e.contract !== 'cdd' && !slips.some(x => x.paidDate && `${x.year}-${String(x.month).padStart(2, '0')}` >= e.endDate.slice(0, 7)) ? `<button type="button" class="btn btn-sm" data-fs="reste" id="fs-reste">${lfIc('retour', 14)} Annuler ce départ</button>` : ''}<button type="button" class="btn btn-sm" data-fs="sortie" id="fs-sortie-mod">${lfIc('modifier', 14)} ${e.sortieMotif ? 'Modifier sa sortie…' : 'Le motif de sa sortie…'}</button><button type="button" class="btn btn-sm" data-fs="doc" data-kind="solde">${lfIc('oeil', 14)} Le solde de tout compte</button><button type="button" class="btn btn-sm" data-fs="doc" data-kind="certificat">${lfIc('oeil', 14)} Le certificat de travail</button></div>
            <p class="small muted pa-note">À VÉRIFIER\u2060 avec ton comptable : les indemnités de fin de contrat dépendent du motif de la rupture et de la convention collective.</p>`;
        })() : `<div class="empty"><b>Aucun départ prévu</b><br>Une démission, une fin de contrat, un licenciement : pose sa date de sortie, et le solde de tout compte et le certificat se préparent ici.</div><div class="pa-pied-o"><button type="button" class="btn btn-sm" data-fs="sortie">${lfIc('echeance', 14)} Préparer sa sortie…</button></div>`)
      : og === 'arrivee' && arrive ? `<div class="pa-carte-t"><b>L'arrivée ${deNomP(h(e.name.split(/\s+/)[0]))}, le ${C.fmtDate(e.hireDate)}</b><span class="mu">${pl(ARR.filter(x => x[0]).length, 'fait')} · ${ARR.filter(x => x[0] === false).length} à demander · ${ARR.filter(x => x[0] === null).length} à vérifier</span></div>
          <ul class="pa-ctl" id="fs-arrivee">${ARR.map(([ok, t2, d]) => `<li class="${ok ? 'ok' : ok === false ? 'ko' : ''}">${lfIc(ok ? 'coche' : ok === false ? 'aide' : 'echeance', 16, 2.2)}<span><b>${h(t2)}</b><small>${h(d)}</small></span></li>`).join('')}</ul>
          <p class="small muted pa-note">Un jeune diplômé en premier emploi peut entrer par un contrat aidé (le CIVP). Ses règles (montants, CNSS, durée) sont À VÉRIFIER\u2060 avec ton comptable avant de le choisir.</p>`
      : og === 'historique' ? (() => { const H = histo(), P = pag(H, 'événement'); return H.length ? `<ul class="pa-histo">${P.rows.map(([d, t, x]) => `<li><span class="nw muted small">${C.fmtDate(d)}</span><b>${h(t)}</b>${x ? `<span class="small muted">${h(x)}</span>` : ''}</li>`).join('')}</ul>${P.bar}` : '<div class="empty">Rien encore.</div>'; })()
      : (slips.length ? (P => `<table class="list compact pa-liste"><thead><tr><th>Mois</th><th class="r">Brut</th><th class="r">Net</th><th>Payé</th><th></th></tr></thead><tbody>
          ${P.rows.map(x => `<tr class="clickable" data-ed="${h(x.id)}"><td><b>${h(MONTHS_LONG[x.month - 1])} ${x.year}</b></td><td class="r nw">${C.money(x.c.gross, cur)}</td><td class="r nw"><b>${C.money(x.c.net, cur)}</b></td>
            <td class="nw">${x.paidDate ? `<span class="statut ok">le ${C.fmtDate(x.paidDate)}</span>` : '<span class="statut attire">à payer</span>'}</td><td class="r nw">${x.paidDate ? `<button type="button" class="btn btn-sm btn-ghost" data-regul="${h(x.id)}" title="Le bulletin payé ne change pas : l'écart passe sur un mois suivant">Régulariser…</button>` : ''}<button type="button" class="btn btn-sm" data-voir="${h(x.id)}">${lfIc('oeil', 14)} Voir</button></td></tr>`).join('')}</tbody></table>${P.bar}`)(pag(slips, 'bulletin'))
          : '<div class="empty">Aucun bulletin pour ce salarié.</div>') + `<div class="pa-pied-o"><button type="button" class="btn btn-sm" id="new-slip">${lfIc('croix', 14, 2.4)} Un bulletin</button></div>`;
    const dl = (t, v, sous) => `<dt>${t}</dt><dd>${v}${sous ? `<small>${sous}</small>` : ''}</dd>`;
    const manque = t => `<span class="manque">${t}</span>`;
    $('#view').innerHTML = `
      <div class="page-head lf-tete pa-tete" id="fs-head"><div class="titre"><div class="chemin"><a href="#/paie">Paie</a>${ICONE_CHEVRON}<a href="#/paie" id="fs-sal">Salariés</a>${ICONE_CHEVRON}<span>${h(e.name)}</span></div>
          <h1 class="pa-h1-av">${av(e.name, true)}${h(e.name)} ${pastille}</h1><p class="sous">${h([e.position, (C.contractLabel(e.contract || 'cdi') || '').split(' —')[0] + (e.hireDate ? ` depuis le ${C.fmtDate(e.hireDate)}` : ''), /* (1.387.48, constat 12) le départ se dit en tête */ e.endDate ? (parti ? `parti le ${C.fmtDate(e.endDate)}` : `sortie prévue le ${C.fmtDate(e.endDate)}`) : '', parti ? '' : `coût ${C.money(c.employerCost, cur)} ${C.payeAuTemps(e) ? 'pour un mois complet' : 'par mois'}`].filter(Boolean).join(' · '))}</p></div>
        <div class="actions">${finCdd ? `<button type="button" class="btn" data-fs="sortie">${lfIc('retour', 15)} Préparer sa sortie…</button>` : `<button type="button" class="btn" data-fs="doc">${lfIc('pages', 15)} Un document…</button>`}<button type="button" class="btn btn-ghost pa-plus" id="fs-plus" aria-haspopup="menu" aria-label="Autres gestes pour ce salarié" title="Autres gestes pour ce salarié">${lfIc('plus', 16)}</button>${prin}</div></div>
      ${bandeaux.join('')}
      <div class="pa-fiche"><div class="pa-fiche-g"><section class="pa-carte"><div class="pa-sous pa-sous-f" role="tablist" aria-label="Sa fiche">${ONG.map(([id, n, nb]) => `<button type="button" role="tab" data-onglet="${id}" aria-selected="${og === id}">${n}${nb ? ` <small>${nb}</small>` : ''}</button>`).join('')}</div><div class="pa-onglet-c" id="fs-corps">${corps}</div></section></div>
        <div class="pa-fiche-d">
          <section class="pa-carte pa-bloc"><div class="pa-carte-t"><b>Son contrat</b><button type="button" class="btn btn-sm" id="edit-emp">Modifier</button></div><dl class="pa-dl">
            ${dl('Contrat', `${h((C.contractLabel(e.contract || 'cdi') || '').split(' —')[0])}${e.contract === 'cdd' && e.endDate ? ` · fin le ${C.fmtDate(e.endDate)}` : ''}`)}
            ${dl('Poste', e.position ? h(e.position) : manque('à préciser'), e.categorie ? h(e.categorie) : '')}
            ${dl('Salaire de base', C.payeAuTemps(e) ? tauxDit(e, cur) : `${C.money(e.grossSalary, cur)} par mois`, (() => { const L = (e.salaires || []).slice().sort((a, b) => b.des.localeCompare(a.des)); return L.length ? `depuis ${h(MONTHS_LONG[Number(L[0].des.slice(5, 7)) - 1])} ${h(L[0].des.slice(0, 4))} (avant : ${h(prixDit(L[0].payeAuAvant, L[0].tauxAvant, L[0].avant, cur))})` : C.payeAuTemps(e) ? `un mois complet : ${h(C.money(e.grossSalary, cur))}` : ''; })())}
            ${dl('Temps de travail', e.weeklyHours ? `${String(e.weeklyHours).replace('.', ',')} h par semaine` : 'temps plein', e.weeklyHours && !C.payeAuTemps(e) ? 'temps partiel : le brut de la fiche est déjà celui de ces heures' : '')}
            ${(() => { const st = C.payrollSettings(data), q = C.equipeDe(st, e, auj), L = (e.equipesDatees || []).slice().sort((a, b) => a.des.localeCompare(b.des)), nomE = id => ((st.equipes || []).find(x => x.id === id) || {}).nom || 'sans équipe';
              const suite = L.find(x => x.des > auj), der = L.filter(x => x.des <= auj).pop(), quand = suite ? ` · à partir du ${jjmmP(suite.des)} : ${h(nomE(suite.equipe))}` : der ? ` · depuis le ${jjmmP(der.des)} (avant : ${h(nomE(der.avant))})` : '';
              return q || quand ? dl('Son équipe', h(q ? q.nom : 'Sans équipe'), `${!q ? 'les horaires de l\'entreprise' : `${q.debut && q.fin ? `${h(q.debut)} – ${h(q.fin)}, ` : ''}${q.auPlanning ? 'ses jours se posent dans « La semaine »' : h(joursDitCourt(q.jours))}`}${quand}${e.badge ? ` · badge ${h(e.badge)}` : ''}`) : e.badge ? dl('Badge', h(e.badge), 'la pointeuse le reconnaît par ce numéro') : ''; })()}
            ${e.trialEnd ? dl('Période d\'essai', e.trialEnd >= auj ? `jusqu'au ${C.fmtDate(e.trialEnd)}` : `finie le ${C.fmtDate(e.trialEnd)}`) : ''}
            ${(e.primes || []).length ? dl('Primes de chaque mois', e.primes.map(x => `${h(x.label)} ${C.money(x.amount, cur)}${x.parJour ? ' au jour' : ''}`).join(' · ')) : ''}
            ${dl('Net estimé', C.money(c.net, cur), (e.primes || []).length ? 'primes de la fiche comprises, hors retenues du mois' : 'hors primes et retenues du mois')}
            ${dl('Situation', `${e.headOfFamily ? 'chef de famille' : 'pas chef de famille'}${Number(e.children) ? ` · ${pl(e.children, 'enfant')}` : ''}`, 'elle compte dans son impôt')}
          </dl></section>
          ${/* (1.248.1) La fiche dit le doublon que la liste montre : « contrôlé, clé juste » rassurait sur un RIB qui était aussi
                celui de trois collègues (recette du 02/11). */''}
          <section class="pa-carte pa-bloc"><div class="pa-carte-t"><b>Identité</b></div><dl class="pa-dl">
            ${dl('CIN', e.cin ? `<span class="mono">${h(e.cin)}</span>` : manque('à saisir'))}
            ${dl('N° CNSS', e.cnss ? `<span class="mono">${h(e.cnss)}</span>` : manque('à demander'), e.cnss ? (memeQue('cnss') ? `<span class="warn-text" id="fs-cnss-double">le même ${h(C.queNom(memeQue('cnss')))} : chacun a le sien</span>` : '') : 'la déclaration du trimestre l\'attend')}
            ${e.birthDate ? dl('Né le', C.fmtDate(e.birthDate)) : ''}
            ${e.address ? dl('Adresse', h(e.address)) : ''}
            ${e.phone ? dl('Téléphone', h(e.phone)) : ''}
            ${dl('E-mail', e.email ? h(e.email) : '<span class="muted">—</span>', e.email ? '' : 'pour lui envoyer ses bulletins')}
          </dl></section>
          <section class="pa-carte pa-bloc"><div class="pa-carte-t"><b>Pour le payer</b></div><dl class="pa-dl">
            ${dl('Mode', virement ? 'virement' : 'espèces, contre reçu')}
            ${dl('RIB', e.iban ? `<span class="mono">··· ${h(String(e.iban).replace(/\s/g, '').slice(-4))}</span>` : manque('à renseigner'), e.iban ? (virement && memeQue('iban') ? `<span class="warn-text" id="fs-rib-double">le même ${h(C.queNom(memeQue('iban')))} : son salaire partirait sur un autre compte</span>` : `${lfIc('coche', 12, 2.6)} contrôlé (20 chiffres, clé juste)`) : virement ? '20 chiffres, contrôlés à la saisie' : 'sans lui, il est payé en espèces')}
          </dl></section>
          ${e.notes ? `<section class="pa-carte pa-bloc"><div class="pa-carte-t"><b>Notes</b></div><p class="small pa-note">${h(e.notes)}</p></section>` : ''}
        </div></div>`;
    bindBack('#/paie');
    // (plateforme) 1.232.0 — en lecture, la fiche se consulte : ses gestes d'écriture ne s'offrent pas (docs/revue-paie.md, P4).
    if (enLecture('employees')) $$('#edit-emp, #fs-head .actions .btn-primary, #fs-plus, #add-lv, #add-av, #add-sz, #new-slip, #view [data-regul], #view .pa-bandeau button').forEach(b => b.remove());
    const rouvrir = () => render();
    $('#fs-sal').onclick = ev => { ev.preventDefault(); paieState.tab = 'salaries'; navigate('#/paie'); };
    if ($('#edit-emp')) $('#edit-emp').onclick = () => employeeForm(e, rouvrir);
    $$('#fs-head [data-fs], #view [data-fs]').forEach(bt => bt.onclick = () => {
      const k = bt.dataset.fs;
      if (k === 'doc') hrDocForm(e, rouvrir, bt.dataset.kind);
      else if (k === 'completer') employeeForm(e, rouvrir, { focus: !e.cnss ? 'cnss' : 'iban' });
      else if (k === 'focus') employeeForm(e, rouvrir, { focus: bt.dataset.focus });
      // (1.248.0) Renouveler a sa fenêtre ; « Préparer sa sortie » mène à l'onglet « Son départ » (la date, le solde, le certificat).
      else if (k === 'renouveler') renouvelerCdd(e, rouvrir);
      else if (k === 'sortie') { ficheSal.onglet = 'depart'; sortieFenetre(e, rouvrir); }
      else if (k === 'reste') {
        const x = employeeById(e.id); if (!x) return;
        const avant = { endDate: x.endDate, sortieMotif: x.sortieMotif, sortieNote: x.sortieNote, sortieNotifieeLe: x.sortieNotifieeLe };
        ['endDate', 'sortieMotif', 'sortieNote', 'sortieNotifieeLe'].forEach(c => delete x[c]);
        save(true); rouvrir();
        toastUndo(`${x.name} reste en poste : sa sortie est retirée`, () => { const y = employeeById(e.id); if (y) { Object.assign(y, avant); save(true); rouvrir(); } });
      }
      else if (k === 'conge') leaveForm(null, e.id, rouvrir);
    });
    if ($('#fs-plus')) $('#fs-plus').onclick = ev => RowMenu.ouvrir(ev.currentTarget, [
      { icon: 'modifier', label: 'Modifier sa fiche', hint: 'contrat, salaire, identité, RIB', run: () => employeeForm(e, rouvrir) },
      { icon: 'modifier', label: 'Changer son salaire', hint: 'le nouveau brut dès un mois, le poste, la catégorie ; l\'avenant se prépare', run: () => changerSalaireFenetre(e, rouvrir) },
      ...(e.contract === 'cdd' ? [{ icon: 'modifier', label: 'Renouveler son CDD', hint: 'une nouvelle date de fin, et l\'avenant à signer', run: () => renouvelerCdd(e, rouvrir) }] : []),
      // (1.248.1) « oeil » n'est pas une icône du menu : trois lignes sans icône ni phrase, au milieu des autres (recette du 02/11).
      { icon: 'horloge', label: 'Un congé ou une absence', hint: 'payé ou non, il se reporte sur le bulletin du mois', run: () => leaveForm(null, e.id, rouvrir) },
      { icon: 'argent', label: 'Une avance', hint: 'ou un prêt, retenu mois après mois sur ses bulletins', run: () => advanceForm(null, e.id, rouvrir) },
      { icon: 'contrat', label: 'Une saisie sur salaire', hint: 'une décision de justice : la retenue se fait sur chaque bulletin', run: () => saisieFenetre(e, null, rouvrir) },
      { icon: 'pdf', label: 'Un document', hint: 'attestation, contrat, certificat…', run: () => hrDocForm(e, rouvrir) },
      { icon: 'dossier', label: parti ? 'Son départ' : 'Préparer sa sortie', hint: 'date de sortie, solde de tout compte, certificat', run: () => { ficheSal.onglet = 'depart'; rouvrir(); } }
    ], { titre: e.name, classe: 'gestes-menu', label: 'Autres gestes pour ce salarié' });
    $$('#view [data-onglet]').forEach(bt => bt.onclick = () => { ficheSal.onglet = bt.dataset.onglet; rouvrir(); });
    // (1.379.1, issue 16, GEST-1) « Un bulletin » visait toujours le mois dernier : pour un salarié entré ce mois-ci, il
    // établissait un mois plein AVANT son embauche. Le mois proposé reste dans le contrat (son premier mois, ou son dernier).
    if ($('#new-slip')) $('#new-slip').onclick = () => {
      let ym = C.addMonths(auj.slice(0, 7) + '-01', -1, 1).slice(0, 7);
      if (e.hireDate && e.hireDate.slice(0, 7) > auj.slice(0, 7)) { toast(`${e.name || 'Ce salarié'} entre le ${C.fmtDate(e.hireDate)} : son premier bulletin sera celui de ce mois-là.`, true); return; }
      if (e.hireDate && ym < e.hireDate.slice(0, 7)) ym = e.hireDate.slice(0, 7);
      if (e.endDate && ym > e.endDate.slice(0, 7)) ym = e.endDate.slice(0, 7);
      // (1.390.87, revue indépendante CALCP-2) Le mois proposé n'a pas déjà son bulletin : « Un bulletin » ouvrait octobre, déjà
      // établi et payé ; le serveur refusait, et le doublon restait à l'écran avec « Payer les salaires » une seconde fois.
      const aSonBulletin = x => (data.payslips || []).some(b => b.employeeId === e.id && `${b.year}-${String(b.month).padStart(2, '0')}` === x);
      const fin = e.endDate ? e.endDate.slice(0, 7) : auj.slice(0, 7);
      while (aSonBulletin(ym) && ym < fin) ym = C.addMonths(ym + '-01', 1, 1).slice(0, 7);
      if (aSonBulletin(ym)) { toast(`${e.name || 'Ce salarié'} a déjà son bulletin ${deNomP(C.monthLabel(ym))} : ouvre-le dans la liste pour le corriger.`, true); return; }
      payslipForm(null, e, Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), rouvrir);
    };
    $$('#view [data-voir]').forEach(bt => bt.onclick = ev => { ev.stopPropagation(); apercuBulletin(payslipById(bt.dataset.voir), rouvrir); });
    if ($('#fs-dep-etablir')) $('#fs-dep-etablir').onclick = () => payslipForm(null, e, Number(e.endDate.slice(0, 4)), Number(e.endDate.slice(5, 7)), rouvrir);
    // (1.249.0) Les pièces de l'onglet Documents, et la pagination de chaque onglet.
    $$('#view [data-voir-l]').forEach(tr => tr.onclick = ev => { if (!ev.target.closest('button')) apercuBulletin(payslipById(tr.dataset.voirL), rouvrir); });
    $$('#view [data-pdf-b]').forEach(bt => bt.onclick = ev => { ev.stopPropagation(); exportPayslip(payslipById(bt.dataset.pdfB)); });
    $$('#view [data-refaire]').forEach(bt => bt.onclick = () => { const x = (e.documentsFaits || []).find(y => y.id === bt.dataset.refaire); if (x) hrDocForm(e, rouvrir, x.kind, x.date); });
    $$('#view [data-pj-arret]').forEach(bt => bt.onclick = () => { const [lid, f] = bt.dataset.pjArret.split(':'); const l = (data.leaves || []).find(y => y.id === lid); const a = l && (l.attachments || []).find(y => y.file === f); if (a) ouvrirJustificatif(lid, a, {}); });
    if ($('#fs-corps')) bindPager($('#fs-corps'), ficheSal.pg, rouvrir, '#fs-corps');
    if ($('#fs-pj')) {
      const etatPj = ficheSal.etatPj || (ficheSal.etatPj = {});
      const dessinerPj = () => {
        const x = employeeById(e.id) || e;
        panneauJustificatifs($('#fs-pj'), {
          ownerId: e.id, list: x.attachments || [], etat: etatPj, compteVide: 'gardés 10 ans',
          vide: `<button type="button" class="ed-zone" id="add-att">${lfIc('depot', 20)}<span>${matchMedia('(max-width: 760px), (pointer: coarse)').matches ? 'La copie de sa CIN, son contrat signé, un certificat… <b>Touche pour joindre</b>' : 'Glisse la copie de sa CIN, son contrat signé, un certificat… <b>ou clique</b>'}</span><small>Une photo ou un PDF, 10 Mo au plus</small></button>`,
          joindre: async glisses => {
            try {
              const added = await bridge.addAttachments(e.id, glisses);
              if (!added.length) return;
              const y = employeeById(e.id); if (!y) return;
              y.attachments = (y.attachments || []).concat(added); save(true);
              justificatifsJoints(etatPj, added); dessinerPj();
              toast(added.length > 1 ? `${added.length} fichiers ajoutés à la fiche ${deNomP(e.name)}` : `Ajouté à la fiche ${deNomP(e.name)} : ${added[0].name || 'le fichier'}`);
            } catch (err) { toast(plainError(err), true); }
          },
          retirer: async a => {
            if (!await retirerJustificatif(e.id, a)) return;
            const y = employeeById(e.id); if (y) { y.attachments = (y.attachments || []).filter(z => z.file !== a.file); save(true); }
            dessinerPj();
          },
        });
      };
      dessinerPj();
    }
    $$('#view [data-regul]').forEach(bt => bt.onclick = ev => { ev.stopPropagation(); regularisationFenetre(payslipById(bt.dataset.regul), rouvrir); });
    // (1.249.0) Un clic sur un bulletin l'ouvre en lecture, avec ses gestes (Skander, 02/11 : il ouvrait le formulaire, même payé).
    $$('#view [data-ed]').forEach(tr => tr.onclick = ev => { if (ev.target.closest('button')) return; apercuBulletin(payslipById(tr.dataset.ed), rouvrir); });
    if ($('#add-lv')) $('#add-lv').onclick = () => leaveForm(null, e.id, rouvrir);
    if ($('#add-av')) $('#add-av').onclick = () => advanceForm(null, e.id, rouvrir);
    if ($('#add-sz')) $('#add-sz').onclick = () => saisieFenetre(e, null, rouvrir);
    $$('#view tr[data-sz]').forEach(tr => tr.onclick = () => saisieFenetre(e, (e.saisies || []).find(x => x.id === tr.dataset.sz), rouvrir));
    $$('#view [data-lv]').forEach(tr => tr.onclick = () => leaveForm(data.leaves.find(x => x.id === tr.dataset.lv), null, rouvrir));
    $$('#view [data-av]').forEach(tr => tr.onclick = () => advanceForm(data.advances.find(x => x.id === tr.dataset.av), null, rouvrir));
  };

  const frais = f => (...a) => { relire(); return f(...a); };
  return { relire, pagePaie: frais(pagePaie), ficheDuSalarie: frais(ficheDuSalarie), employeeForm: frais(employeeForm), simulationEmbauche: frais(simulationEmbauche),
    payslipForm: frais(payslipForm), advanceForm: frais(advanceForm), retirerDeclarationSociale: frais(retirerDeclarationSociale) };
  }; // l'écran du Personnel se ferme ici
