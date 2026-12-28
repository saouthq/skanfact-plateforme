// « La semaine » (1.390.458 ; docs/paie.md, « La semaine ») : qui travaille quand. Une ligne par personne, une case par jour, et des
// horaires nommés (« Midi », « Nuit », « Villa La Marsa ») qu'on pose dedans. Ce qui est prévu compte tout seul ; on ne note que ce qui
// s'est passé autrement. Le calcul est dans compta-semaine.js : ici, ce qui se voit et ce qui se touche. Chargé à la demande.
//
// Les règles de l'écran (arrêtées avec Skander le 28/12/2026, après l'essai de la maquette sur son téléphone) :
//   1. toucher un horaire posé l'OUVRE, toujours ; il ne part que par « Retirer », dans sa fenêtre ;
//   2. au doigt, pas de mode : une case vide demande quels jours et quel horaire, un horaire demande qui vient ;
//   3. à la souris, on glisse, ou on choisit un horaire et on peint ; le trait ne pose que dans les cases VIDES ; une case prise demande ;
//   4. toucher à côté d'une fenêtre changée ne perd rien ;
//   5. « Annuler » dit ce qu'il annule, et offre « Refaire » ;
//   6. « Recopier » dit d'avance combien de cases déjà remplies il remplace.
window.SkanSemaine = function (o) {
  const { $$, C, h, pl, pct, lbl, lfIc, toast, toastUndo, modal, confirmDialog, refus, company, dateFieldHtml, formValues, MONTHS_LONG, avPaie, deNomP, etat: V } = o;
  const data = () => o.donnees(), reglages = () => C.payrollSettings(data()), salarie = id => data().employees.find(e => e.id === id);
  const lecture = () => o.enLecture('timesheets');
  V.pile = V.pile || []; V.refait = V.refait || [];
  let hote = null, racine = null, K = new Map();

  // ---------- les jours et les heures ----------
  const JL = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], JC = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'], J1 = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const wd = iso => new Date(iso + 'T00:00:00Z').getUTCDay(), dans = (iso, n) => C.addDays(iso, n), lundiDe = iso => dans(iso, -((wd(iso) + 6) % 7));
  const nJ = iso => Number(iso.slice(8, 10)), jourN = iso => (nJ(iso) === 1 ? '1er' : String(nJ(iso))), moisDe = iso => MONTHS_LONG[Number(iso.slice(5, 7)) - 1], jjmm = iso => `${iso.slice(8)}/${iso.slice(5, 7)}`;
  const jourLong = iso => `${JL[wd(iso)]} ${jourN(iso)} ${moisDe(iso)}`, court = iso => `${JL[wd(iso)]} ${jourN(iso)}`, maj = t => t.charAt(0).toUpperCase() + t.slice(1);
  const semaineDe = lundi => [0, 1, 2, 3, 4, 5, 6].map(z => dans(lundi, z)), parts = iso => [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10))];
  const anDe = iso => (iso.slice(0, 4) === C.today().slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`);
  const titre = L => { const f = dans(L, 6); return moisDe(L) === moisDe(f) ? `Du ${jourN(L)} au ${jourN(f)} ${moisDe(f)}${anDe(f)}` : `Du ${jourN(L)} ${moisDe(L)} au ${jourN(f)} ${moisDe(f)}${anDe(f)}`; };
  const MC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], mc = iso => MC[Number(iso.slice(5, 7)) - 1];
  const titreCourt = L => { const f = dans(L, 6); return `${nJ(L)}${mc(L) === mc(f) ? '' : ` ${mc(L)}`} – ${nJ(f)} ${mc(f)}`; };
  const quelle = L => { const n = Math.round(C.daysBetween(lundiDe(C.today()), L) / 7); return n === 0 ? 'cette semaine' : n === 1 ? 'la semaine prochaine' : n === -1 ? 'la semaine d\'avant' : n > 1 ? `dans ${n} semaines` : `il y a ${-n} semaines`; };
  const hm = mn => { const x = ((mn % 1440) + 1440) % 1440; return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; }, h2 = mn => hm(mn).padStart(5, '0');
  const mnDe = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  // « 11 – 15 h » dans une case, « 11:00 – 15:00 » quand la place est là.
  const h1 = mn => (mn % 60 ? hm(mn) : String(Math.floor((((mn % 1440) + 1440) % 1440) / 60))), hCourt = (a, b) => `${h1(a)}\u2009–\u2009${h1(b)}\u00a0h`, hLong = (a, b) => `${hm(a)} – ${hm(b)}`;
  const heures = (P, f) => P.map(([a, b]) => (f || hLong)(a, b)).join(', ');
  const duree = mn => o.hDit(Math.round(mn));
  // Une heure qui se tape : la roulette du téléphone au doigt ; au clavier, vingt-quatre heures partout (un navigateur en anglais montrait
  // « 06:30 PM » à côté de « 18:30 »). « 23 », « 23h », « 2330 » et « 23:30 » se lisent ; 24 h, c'est minuit.
  const lireHeure = t => { const m = /^(\d{1,2})(?:\s*[:h.]?\s*(\d{2})|\s*h)?$/i.exec(String(t || '').trim()), b = m ? Number(m[1]) : 99, n = m ? Number(m[2] || 0) : 0; return b < 24 && n < 60 ? h2(b * 60 + n) : b === 24 && !n ? '00:00' : ''; };
  const heureHtml = (attrs, v, eteint) => `<input ${tactile() ? 'type="time"' : 'type="text" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="18:30"'} data-heure ${attrs} value="${h(v)}"${eteint ? ' disabled' : ''}>`;
  const croise = (A, B) => A.some(([x, y]) => B.some(([z, w]) => x < w && z < y));
  const prenom = e => String((e && e.name) || '').split(' ')[0];
  const dinars = n => C.money(n, company().currency);

  // ---------- la page : ordinateur ou téléphone ----------
  const tactile = () => window.matchMedia('(pointer: coarse)').matches;
  const etroit = () => (racine ? racine.clientWidth : window.innerWidth) < 800;
  const doigt = () => tactile() || etroit();

  // ---------- les horaires qui se posent ----------
  const ho = (id, iso) => C.horaireLe(reglages(), id, iso);
  const aPeriode = x => !!(x.du && x.au);
  // Ceux de cette semaine : les horaires nommés, ceux des équipes ; ni un horaire retiré, ni celui d'une période qui n'y est pas. Une
  // période qui prend la place d'un autre ne se pose pas : elle s'applique toute seule.
  function horaires(L) {
    const st = reglages(), f = dans(L, 6), H = C.horairesDe(st).filter(x => !x.retire && !(aPeriode(x) && (x.remplace || x.au < L || x.du > f))).map(x => x.id);
    const ids = [...H, ...C.equipesDe(st).filter(q => q.debut && q.fin).map(q => `eq:${q.id}`)];
    return ids.length ? ids : ['ent'];
  }
  // Les périodes en cours ou à venir (Ramadan, l'été) : elles se montrent et s'ouvrent, elles ne se posent pas.
  const periodes = L => C.horairesDe(reglages()).filter(x => !x.retire && aPeriode(x) && x.au >= L && x.du <= dans(L, 120) && !horaires(L).includes(x.id));
  // « Midi et soir » : deux horaires que la même personne fait souvent dans la journée. Un seul couple possible, sinon rien.
  function duo(L) {
    const H = horaires(L).filter(x => x !== 'ent').map(id => ho(id, L)).filter(x => x.plages.length === 1), C2 = [];
    H.forEach(a => H.forEach(b => { if (a !== b && b.plages[0][0] - a.plages[0][1] >= 60 && a.minutes + b.minutes <= 720) C2.push([a, b]); }));
    return C2.length === 1 ? { ids: C2[0].map(x => x.h), nom: `${C2[0][0].nom} et ${C2[0][1].nom.charAt(0).toLowerCase()}${C2[0][1].nom.slice(1)}`, plages: C2[0].flatMap(x => x.plages), c: C2[0].map(x => x.couleur) } : null;
  }
  const nomH = (id, iso) => (id === '*' ? (duo(lundiDe(iso)) || {}).nom || '' : ho(id, iso).nom);
  const heuresDites = x => (x.plages.length ? heures(x.plages) : 'sans heures');

  // ---------- les gens, et leurs cases ----------
  // Lus une fois par dessin : les gens d'une semaine, et les journées qui restent à valider.
  let lus = { gens: new Map(), valider: new Map() };
  const enPoste = L => { if (!lus.gens.has(L)) lus.gens.set(L, lireLesGens(L)); return lus.gens.get(L); };
  function lireLesGens(L) {
    const st = reglages(), f = dans(L, 6), Q = C.equipesDe(st).map(q => q.id), eq = e => { const q = C.equipeDe(st, e, e.hireDate && e.hireDate > L ? e.hireDate : L); return q && Q.includes(q.id) ? q : null; };
    const E = data().employees.filter(e => e.active !== false && (!e.hireDate || e.hireDate <= f) && (!e.endDate || e.endDate >= L)).map(e => ({ e, q: eq(e) }));
    const rang = x => (x.q ? Q.indexOf(x.q.id) : Q.length);
    return E.sort((a, b) => rang(a) - rang(b) || String(a.e.name || '').localeCompare(String(b.e.name || ''), 'fr'));
  }
  function lireSemaine(L) {
    const d = data(), m = new Map();
    enPoste(L).forEach(({ e }) => { const P = {}; semaineDe(L).forEach(iso => { const [y, mo] = parts(iso), ym = iso.slice(0, 7); P[ym] = P[ym] || C.pointageDuMois(d, e, y, mo); m.set(`${e.id}|${iso}`, C.caseDuJour(d, e, iso, P[ym])); }); });
    return m;
  }
  const la = (id, iso) => K.get(`${id}|${iso}`) || C.caseDuJour(data(), salarie(id), iso);
  const JOUR = { C: 'conge', M: 'malade', A: 'absent', F: 'ferie' }, ENTIER = ['conge', 'malade', 'ferie', 'absent'];
  // Ce que la case montre : ses horaires ; un congé, une maladie ou un férié d'une journée entière n'en fait qu'un.
  function blocsDe(id, iso) {
    const k = la(id, iso);
    if (k.code === '-') return [];
    if (!k.blocs.length) return JOUR[k.code] ? [{ h: '', nom: '', couleur: 'g', plages: [], etat: JOUR[k.code], seul: true }] : k.venu ? [{ h: '', nom: 'Venu travailler', couleur: 'g', plages: [], etat: '', venu: true, seul: true }] : [];
    const e0 = k.blocs[0].etat;
    return k.blocs.length > 1 && ENTIER.includes(e0) && k.blocs.every(b => b.etat === e0) ? [{ ...k.blocs[0], nom: k.blocs.map(b => b.nom).join(' et '), ensemble: true }] : k.blocs;
  }
  const estLa = b => !ENTIER.includes(b.etat);
  const viennent = (id, iso) => enPoste(lundiDe(iso)).filter(({ e }) => la(e.id, iso).blocs.some(b => b.h === id && estLa(b))).length;
  const nbPers = iso => enPoste(lundiDe(iso)).filter(({ e }) => { const k = la(e.id, iso); return k.venu || k.blocs.some(estLa); }).length;
  // Il en manque à cet horaire : jamais un jour passé, un férié, un jour où personne ne vient, ni un jour où cette équipe ne travaille pas.
  const ferie = iso => (reglages().feries || []).find(x => x && x.date === iso);
  const seTient = (id, iso) => { const q = id.startsWith('eq:') ? C.equipesDe(reglages()).find(z => `eq:${z.id}` === id) : null; return !ferie(iso) && (!q || !!q.auPlanning || (q.jours || []).includes(wd(iso))); };
  const ilEnManque = (x, iso, n) => !!x.minimum && iso >= C.today() && n < x.minimum && seTient(x.h, iso);
  const fige = iso => !!o.jourValide(iso) || o.ptVerrouille(iso.slice(0, 7)) || C.isClosedDate(data(), iso);
  const etatJour = iso => { const a = C.today(); return iso === a ? 'aujourd\'hui' : iso > a ? 'prévu' : fige(iso) ? 'validé' : aValider(lundiDe(iso)).includes(iso) ? 'à valider' : ''; };
  // Les journées de la semaine à valider : celles, passées, où quelqu'un qui pointe à la main travaille. La même liste que « La journée ».
  const aValider = L => { if (!lus.valider.has(L)) lus.valider.set(L, lireAValider(L)); return lus.valider.get(L); };
  const lireAValider = L => { const J = semaineDe(L); return [...new Set(J.map(i => i.slice(0, 7)))].filter(ym => !o.ptVerrouille(ym)).flatMap(ym => o.joursNonValides(Number(ym.slice(0, 4)), Number(ym.slice(5)))).filter(i => J.includes(i)); };

  // ---------- faire, annuler, refaire ----------
  // Une photo de ce que cet écran peut changer, objet par objet : annuler ne remet que ce que le geste a changé, jamais le travail d'un
  // autre poste arrivé entre-temps sur autre chose.
  const CHAMPS_E = ['equipeId', 'equipesDatees', 'rythmes'];
  function photo() {
    const d = data(), m = new Map(); lus = { gens: new Map(), valider: new Map() };
    (d.timesheets || []).forEach(t => m.set(`t:${t.id}`, JSON.stringify(t)));
    d.employees.forEach(e => m.set(`e:${e.id}`, JSON.stringify(CHAMPS_E.map(c => e[c] ?? null))));
    m.set('r:payrollSettings', JSON.stringify(d.payrollSettings || {})); m.set('r:joursValides', JSON.stringify(d.joursValides || []));
    return m;
  }
  const ecarts = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter(c => a.get(c) !== b.get(c)).map(c => ({ c, avant: a.get(c), apres: b.get(c) }));
  // Champ par champ, et jour par jour : `v` ce qu'il faut remettre, `autre` ce que le geste avait mis. Ce qui est pareil des deux côtés ne
  // se touche pas : un autre poste y a peut-être écrit depuis.
  const estObjet = x => !!x && typeof x === 'object' && !Array.isArray(x);
  function rendre(ici, v, autre) {
    const out = { ...ici };
    new Set([...Object.keys(v), ...Object.keys(autre)]).forEach(k => {
      const a = v[k], b = autre[k]; if (JSON.stringify(a) === JSON.stringify(b)) return;
      if ((estObjet(a) || estObjet(b)) && (a === undefined || estObjet(a)) && (b === undefined || estObjet(b))) { out[k] = rendre(estObjet(out[k]) ? out[k] : {}, a || {}, b || {}); if (a === undefined && !Object.keys(out[k]).length) delete out[k]; }
      else if (a === undefined) delete out[k]; else out[k] = a;
    });
    return out;
  }
  const parJour = L => Object.fromEntries((L || []).map(x => [x.iso, x]));
  function remettre(L, quoi) {
    const d = data(), lire = t => (t === undefined ? undefined : JSON.parse(t));
    L.forEach(x => {
      const v = lire(x[quoi]), autre = lire(x[quoi === 'avant' ? 'apres' : 'avant']), sorte = x.c.slice(0, 1), id = x.c.slice(2);
      if (id === 'joursValides') { d[id] = Object.values(rendre(parJour(d[id]), parJour(v), parJour(autre))); return; }
      if (sorte === 'r') { d[id] = rendre(d[id] || {}, v, autre); return; }
      if (sorte === 'e') { const e = salarie(id); if (e) CHAMPS_E.forEach((c, i) => { if (v && v[i] != null) e[c] = v[i]; else delete e[c]; }); return; }
      const T = d.timesheets || (d.timesheets = []), k = T.findIndex(t => t.id === id);
      if (k < 0) { if (v) T.push(v); return; }
      // Une feuille née de ce geste s'en va, sauf si un autre poste y a posé quelque chose entre-temps.
      const { id: i, employeeId, year, month } = T[k], reste = rendre(T[k], v || { id: i, employeeId, year, month }, autre || {});
      if (!v && !Object.keys(reste).some(c => estObjet(reste[c]) && Object.keys(reste[c]).length)) T.splice(k, 1); else T[k] = reste;
    });
  }
  function retenir(texte, avant) {
    const L = ecarts(avant, photo());
    if (!L.length) { dessiner(); return false; }
    V.pile.push({ texte, L }); if (V.pile.length > 30) V.pile.shift(); V.refait.length = 0;
    o.save(true); dessiner(); toastUndo(texte, annuler);
    return true;
  }
  function faire(texte, geste) {
    if (!o.peutPointerLe('')) return false;
    const avant = photo(); geste();
    return retenir(texte, avant);
  }
  // « Annulé : semaine validée. », mais « Annulé : Amel… » : un prénom garde sa majuscule.
  const suite = t => (/^(Semaine|Journée|Échangé|Recopiée|Les|Le|La|Tu)(?=\s)/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
  function revenir(de, vers, quoi, mot, apres, bouton) {
    const x = de.pop(); if (!x) return;
    remettre(x.L, quoi); vers.push(x); o.save(true); dessiner();
    toastUndo(`${mot} ${suite(x.texte)}`, apres, bouton);
  }
  const annuler = () => revenir(V.pile, V.refait, 'avant', 'Annulé :', refaire, 'Refaire');
  const refaire = () => revenir(V.refait, V.pile, 'apres', 'Refait :', annuler);

  // ---------- poser ----------
  function ajouter(e, iso, id) {
    if (id === '*') { const d = duo(lundiDe(iso)); if (d) d.ids.forEach(x => ajouter(e, iso, x)); return; }
    const B = C.prevuDuJour(data(), e, iso).blocs, neuf = ho(id, iso);
    if (!B.some(b => b.h === id)) C.poserPrevu(data(), e, iso, [...B.filter(b => b.h !== 'ent' && !croise(b.plages, neuf.plages)).map(b => b.h), id]);
  }
  const retirer = (e, iso, id) => C.poserPrevu(data(), e, iso, C.prevuDuJour(data(), e, iso).blocs.map(b => b.h).filter(x => x !== id));
  // Une case libre : rien de prévu, ou seulement « il travaille », sans horaire. Un férié où rien n'est posé l'est aussi.
  const libre = (id, iso) => { const k = la(id, iso); return k.code !== '-' && !['C', 'M', 'A', 'D'].includes(k.code) && !k.venu && (!k.blocs.length || k.blocs.every(b => b.h === 'ent')); };
  const poser = (e, iso, id) => { if (o.peutPointerLe(iso)) faire(`${prenom(e)} : « ${nomH(id, iso)} » ${court(iso)}.`, () => ajouter(e, iso, id)); };

  // ---------- la paie d'un jour ----------
  // Ce que ce jour change sur sa paie, calculé comme son bulletin : le brut du mois avec, moins le brut du mois sans. Au mois, « sans »,
  // c'est comme prévu ; à la journée et à l'heure, c'est sans venir. Les deux copies se lisent comme un mois pointé.
  function brutSelon(e, iso, geste) {
    const d = data(), [y, m] = parts(iso), ym = iso.slice(0, 7), t = C.pointageEnregistre(d, e.id, y, m);
    const copie = { ...d, employees: [e], payslips: [], pointageOuverts: [], pointageVersions: [{ ym }], timesheets: (d.timesheets || []).filter(x => x.employeeId === e.id).map(x => (x === t ? JSON.parse(JSON.stringify(x)) : x)) };
    geste(copie);
    return C.computePayslip(C.employeAuMois(e, y, m), C.payslipInputFor(copie, e, y, m), reglages()).gross;
  }
  const comprendre = (e, iso, f) => d => noter(d, e, iso, f);
  function surSaPaie(e, iso, f) {
    const [y, m] = parts(iso), em = C.employeAuMois(e, y, m), temps = C.payeAuTemps(em), st = reglages();
    let montant = 0;
    try { montant = C.round3(brutSelon(e, iso, comprendre(e, iso, f)) - brutSelon(e, iso, temps ? d => C.poserPrevu(d, e, iso, []) : comprendre(e, iso, { h0: f.h0, h: f.h0, etat: '' }))); } catch { montant = 0; }
    const x = ho(f.h, iso), r = C.ecartDuBloc(x, f), n = Math.max(1, la(e.id, iso).blocs.length), hs = C.majorationsHs(st)[0], retenu = st.retenirRetards || em.payeAu === 'heure';
    if (f.etat === 'absent') return { montant, dit: n > 1 ? 'un de ses horaires, pas payé' : 'une absence, pas payée' };
    if (f.etat === 'conge') { const b = C.leaveBalance(data(), e.id, y), deja = la(e.id, iso).code === 'C' ? 0 : 1; return { montant, dit: `${temps ? 'sa journée compte' : 'payé'}, il lui reste ${pct(C.round3(b.remaining - deja))} j de congé` }; }
    if (f.etat === 'malade') return { montant, dit: temps ? (st.maladieAuTemps ? 'sa journée compte' : 'pas payé, la CNAM indemnise') : 'payé ou non selon ta convention (À VÉRIFIER\u2060)' };
    const L = [];
    if (r.plus) L.push(`${duree(r.plus)} en plus${hs ? ` à +${pct(hs)} %` : em.payeAu === 'heure' ? '' : ', pas encore payées'}`);
    if (r.retard) L.push(`${duree(r.retard)} de retard${retenu ? '' : ', rien de retiré'}`);
    if (r.tot) L.push(`parti ${duree(r.tot)} plus tôt${em.payeAu === 'heure' ? '' : ', noté'}`);
    return { montant, dit: L.join(', ') || (temps ? (em.payeAu === 'jour' ? 'un jour' : 'ses heures de ce jour') : 'rien ne change'), majoration: r.plus > 0 && !hs && em.payeAu !== 'heure' };
  }
  // Écrire ce que dit la fenêtre d'un horaire : `h0` celui qu'elle a ouvert, `h` celui choisi, puis ce qui s'est passé.
  function noter(d, e, iso, f) {
    const [y, m, n] = parts(iso);
    // Une sortie jamais badgée se met par la même porte que « La journée » : la pointeuse a sa réponse, et la semaine peut se valider.
    if (f.sortie && !f.etat && f.h === f.h0) { C.poserSortie(d, e, y, m, n, f.a || f.sortie); if (!f.de) return; }
    if (f.h !== f.h0) C.poserPrevu(d, e, iso, [...new Set(C.prevuDuJour(d, e, iso).blocs.map(b => (b.h === f.h0 ? f.h : b.h)))]);
    if (f.etat === 'conge' || f.etat === 'malade') {
      C.poserPointage(d, e, y, m, n, f.etat === 'conge' ? 'C' : 'M');
      C.poserRetard(d, e, y, m, n, 0); C.poserHeuresSupDuJour(d, e, y, m, n, 0, 0);
    } else C.poserFait(d, e, iso, f.h, f.etat === 'absent' ? { absent: true } : f.de || f.a ? { de: f.de, a: f.a } : null);
  }

  // ---------- la page ----------
  function dessiner(cible) {
    if (cible) hote = cible;
    if (!hote || !hote.isConnected) return;
    if (!racine || racine.parentElement !== hote) { hote.innerHTML = '<div class="ls" id="ls"></div>'; racine = hote.firstElementChild; brancher(); }
    lus = { gens: new Map(), valider: new Map() };
    const auj = C.today();
    if (!V.lundi) V.lundi = lundiDe(auj);
    const L = V.lundi, J = semaineDe(L);
    if (!V.jour || !J.includes(V.jour)) V.jour = J.includes(auj) ? auj : L;
    if (doigt()) V.pinceau = '';
    K = lireSemaine(L);
    racine.classList.toggle('ls-tel', etroit());
    racine.classList.toggle('ls-peint', !!V.pinceau);
    if (!enPoste(L).length) { racine.innerHTML = `${barre(L)}<div class="empty">Personne en poste cette semaine-là.</div>`; return; }
    if (jamaisRegle()) { racine.innerHTML = modeles(); return; }
    const G = enPoste(L), vide = V.main !== L && !V.pinceau && G.every(({ e }) => J.every(iso => !blocsDe(e.id, iso).length));
    racine.innerHTML = `${barre(L)}${vide ? rien(L) : etroit() ? telephone(L, G) : ordinateur(L, G)}${vide ? '' : pied(L)}`;
    mesurer();
  }
  // La barre : quelle semaine, les flèches qui ne bougent pas quand le titre change, « Annuler » à l'écart, les gestes à droite.
  function barre(L) {
    const E = etroit(), cette = L === lundiDe(C.today());
    const fl = (id, sens, dit) => `<button type="button" class="btn ls-fl" id="${id}" aria-label="${dit}">${sens}</button>`;
    return `<div class="ls-barre"><span class="ls-nav">${fl('ls-prec', '‹', 'La semaine d\'avant')}${fl('ls-suiv', '›', 'La semaine d\'après')}</span>
      <h2 class="ls-titre">${E ? `${h(titreCourt(L))}<small>${h(quelle(L))}</small>` : h(titre(L))}</h2>
      ${cette || E ? '' : '<button type="button" class="btn btn-sm" id="ls-cette">Cette semaine</button>'}
      ${lecture() ? '' : `<button type="button" class="btn ls-annuler" id="ls-annuler" title="${V.pile.length ? `Annuler : ${h(V.pile[V.pile.length - 1].texte)}` : 'Rien à annuler'}" aria-label="Annuler le dernier geste"${V.pile.length ? '' : ' disabled'}>${lfIc('annuler', 15, 2.2)}<span>Annuler</span></button>`}
      ${E ? '' : `<span class="ls-droite">${outils()}${boutonValider(L)}</span>`}</div>`;
  }
  const outils = () => `${lecture() ? '' : `<button type="button" class="btn" id="ls-recopier">${lfIc('copier', 15)} Recopier…</button>`}<button type="button" class="btn" id="ls-partager">${lfIc('envoi', 15)} Partager</button>`;
  function boutonValider(L) {
    if (lecture() || L > C.today()) return '';
    const A = aValider(L), fait = semaineDe(L).some(iso => iso <= C.today() && o.jourValide(iso));
    if (A.length) return `<button type="button" class="btn btn-primary" id="ls-valider">${lfIc('coche', 15, 2.4)} Valider la semaine</button>`;
    return fait ? `<span class="ls-validee" role="status">${lfIc('coche', 15, 2.4)} ${dans(L, 6) > C.today() ? 'Validée jusqu\'à aujourd\'hui' : 'Semaine validée'}</span>` : '';
  }
  function puce(id, L, nb) {
    const x = ho(id, L), t = nb != null, mq = t && nbPers(V.jour) > 0 && ilEnManque(x, V.jour, nb);
    return `<button type="button" class="ls-pu k-${x.couleur}${doigt() ? ' ls-pq' : ''}" data-q="${h(id)}"${doigt() ? '' : ` aria-pressed="${V.pinceau === id}"`}><b>${h(x.nom)}${t ? `<em class="${mq ? 'mq' : ''}">${nb}${mq ? ` sur ${x.minimum}` : ''}</em>` : ''}</b><small>${h(heuresDites(x))}</small></button>`;
  }
  const pucePeriode = x => `<button type="button" class="ls-pu ls-per k-${x.couleur || 'g'}" data-per="${h(x.id)}" title="${x.remplace ? 'Il s\'applique tout seul pendant ces jours' : 'Il se posera à partir de son premier jour'}"><b>${h(x.nom)}</b><small>du ${jjmm(x.du)} au ${jjmm(x.au)}</small></button>`;
  const plusUn = '<button type="button" class="ls-pu ls-nv" data-nv>+ Un horaire</button>';
  const chercher = G => (G.length > 15 ? `<input type="search" class="ls-cherche" id="ls-cherche" placeholder="Chercher quelqu'un" aria-label="Chercher quelqu'un" value="${h(V.cherche || '')}">` : '');
  const seVoit = e => !V.cherche || String(e.name || '').toLowerCase().includes(String(V.cherche).toLowerCase());
  // Les lignes, un titre par équipe dès qu'il y en a deux.
  function lignes(G, f) {
    const eq = new Set(G.map(x => (x.q ? x.q.id : ''))); let avant = null;
    return G.filter(x => seVoit(x.e)).map(x => { const q = x.q ? x.q.id : '', t = eq.size > 1 && q !== avant ? `<div class="ls-eq">${h(x.q ? x.q.nom || 'Équipe' : 'Sans équipe')}</div>` : ''; avant = q; return t + f(x); }).join('') || '<p class="ls-note ls-tout">Personne ne porte ce nom.</p>';
  }

  // ---------- une case ----------
  const NOMS_ETAT = { conge: 'Congé', malade: 'Malade', ferie: 'Férié', demi: '½ journée' };
  function bloc(e, iso, b, n) {
    const fu = iso > C.today(), E = etroit(), k = la(e.id, iso), hors = ENTIER.includes(b.etat), nom = b.etat === 'absent' ? (fu ? 'Ne vient pas' : 'Pas venu') : NOMS_ETAT[b.etat] || b.nom;
    const change = !hors && b.plages.length && (b.de !== h2(b.plages[0][0]) || b.a !== h2(b.plages[b.plages.length - 1][1]));
    const attend = !!(k.badge && k.badge.attend) && !fu, f = E ? hLong : hCourt;
    const texteH = hors ? (b.seul ? '' : h(b.nom)) : !b.plages.length ? '' : change && b.plages.length === 1 ? f(mnDe(b.de), mnDe(b.a)) : heures(b.plages, f).replace(', ', '<br>');
    const ligne = hors ? '' : b.plus ? `<u class="pl">+ ${duree(b.plus)}</u>` : b.retard ? `<u class="rt">retard ${duree(b.retard)}</u>` : b.tot ? `<u class="rt">${duree(b.tot)} en moins</u>` : attend ? '<u class="rt">sortie ?</u>' : '';
    const co = !E && n > 1 && !ligne, valide = !fu && fige(iso);
    const dit = `${e.name}, ${jourLong(iso)} : ${hors ? nom : `${b.nom}${b.plages.length ? `, ${heures(b.plages)}` : ''}`}${valide ? ', validé' : ''}`;
    return `<button type="button" class="ls-bk${co ? ' co' : ''} k-${b.couleur}${b.etat ? ` ${b.etat}` : ''}${fu && !hors ? ' fu' : ''}" data-b="${h(`${e.id}|${iso}|${b.h}`)}" title="${h(dit)}" aria-label="${h(dit)}"><b><em>${h(nom)}</em>${valide && !co ? `<i>${lfIc('coche', 12, 3)}</i>` : ''}</b>${texteH ? `<span>${texteH}</span>` : ''}${ligne}</button>`;
  }
  function cellule(e, iso) {
    const k = la(e.id, iso), B = blocsDe(e.id, iso), cle = h(`${e.id}|${iso}`), cl = `ls-cel${iso === C.today() ? ' au' : ''}`;
    if (k.code === '-') return `<div class="${cl} ls-hors" title="${h(prenom(e))} n'est pas en poste ce jour-là"></div>`;
    return `<div class="${cl}" data-c="${cle}">${B.map(b => bloc(e, iso, b, B.length)).join('') || `<button type="button" class="ls-rep" data-r aria-label="${h(`${e.name}, ${jourLong(iso)}, repos : choisir un horaire`)}">${C.payeAuTemps(e) ? '—' : 'Repos'}</button>`}</div>`;
  }
  // Le total de la semaine : le temps fait, et ce qui sort de l'ordinaire ; à la journée ou à l'heure, ce que ça fait payer.
  function total(e, J) {
    let t = 0, plus = 0, ret = 0, ab = 0, co = 0, ma = 0, nj = 0, nh = 0, brut = 0; const d = data(), P = {};
    J.forEach(iso => { const k = la(e.id, iso); t += k.faites; plus += k.plus; ret += k.retard; ab += k.code === 'A' ? 1 : k.code === 'D' ? 0.5 : 0; co += k.code === 'C' ? 1 : 0; ma += k.code === 'M' ? 1 : 0; });
    [...new Set(J.map(i => i.slice(0, 7)))].forEach(ym => {
      const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5)), em = C.employeAuMois(e, y, m); if (!C.payeAuTemps(em)) return;
      P[ym] = C.pointageDuMois(d, e, y, m); const x = C.tempsPaye(d, em, y, m, { ...P[ym], jours: P[ym].jours.filter(j => J.includes(j.iso)) }); if (em.payeAu === 'heure') nh += x.heures; else nj += x.jours; brut += C.brutAuTemps(em.taux, x.nombre);
    });
    const L = [];
    // Un férié ou un congé payé se compte sans avoir été travaillé : ce nombre-là se dit quand il diffère du temps fait.
    if (nj) L.push([`${pct(C.round3(nj))} j ${nj > 1 ? 'payés' : 'payé'}`, '']);
    if (nh && Math.round(nh * 60) !== t) L.push([`${pct(C.round3(nh))} h payées`, '']);
    if (Object.keys(P).length && brut) L.push([dinars(C.round3(brut)), '']);
    if (plus) L.push([`+ ${duree(plus)}`, 'p']);
    if (ab) L.push([ab === 0.5 ? '½ j d\'absence' : pl(ab, 'absence'), 'd']);
    if (co) L.push([pl(co, 'congé'), '']);
    if (ma) L.push([ma > 1 ? `malade ${ma} j` : 'malade', '']);
    if (ret) L.push([`retard ${duree(ret)}`, '']);
    return { t, L };
  }
  const sousNom = e => (C.payeAuTemps(e) ? `<small>${h(`${pct(Number(e.taux) || 0)} ${C.normCurrency(company().currency)} par ${e.payeAu === 'heure' ? 'heure' : 'jour'}`)}</small>` : '');

  // ---------- l'ordinateur ----------
  const combien = (L, iso) => horaires(L).filter(id => id !== 'ent').map(id => { const x = ho(id, iso), n = viennent(id, iso); return { id, x, n, mq: nbPers(iso) > 0 && ilEnManque(x, iso, n) }; }).filter(z => z.n || z.mq);
  function ordinateur(L, G) {
    const J = semaineDe(L), auj = C.today(), D = duo(L), pi = V.pinceau;
    return `${lecture() || J.every(fige) ? '' : `<div class="ls-hor" id="ls-hor"><span>${doigt() ? 'Touche un horaire pour dire qui vient :' : 'Glisse un horaire sur une case :'}</span>${horaires(L).map(id => puce(id, L)).join('')}${D && !doigt() ? `<button type="button" class="ls-pu ls-duo k1-${D.c[0]} k2-${D.c[1]}" data-q="*" aria-pressed="${pi === '*'}"><b>${h(D.nom)}</b></button>` : ''}${periodes(L).map(pucePeriode).join('')}${plusUn}${chercher(G)}</div>`}
      <div class="ls-g" id="ls-g"><span class="ls-tj"></span>${J.map(iso => { const s = etatJour(iso), f = ferie(iso); return `<span class="ls-tj${iso === auj ? ' au' : ''}"><b>${JC[wd(iso)]} ${nJ(iso)}</b><small class="${s === 'validé' ? 'v' : s === 'à valider' ? 'a' : ''}"${f ? ` title="Jour férié : ${h(f.nom || '')}"` : ''}>${f && s !== 'à valider' ? `férié${s === 'validé' ? ', validé' : ''}` : s}</small></span>`; }).join('')}<span class="ls-tj to">Total</span>
      ${lignes(G, ({ e }) => { const t = total(e, J); return `<span class="ls-nm">${avPaie(e)}<span>${h(e.name)}${sousNom(e)}</span></span>${J.map(iso => cellule(e, iso)).join('')}<span class="ls-tt">${t.t ? duree(t.t) : '—'}${t.L.map(([a, c]) => `<small class="${c}">${h(a)}</small>`).join('')}</span>`; })}
      <span class="ls-pd g0">Combien ce jour-là</span>${J.map(iso => `<span class="ls-pd${iso === auj ? ' au' : ''}">${combien(L, iso).map(z => `<button type="button" class="ls-cb${z.mq ? ' mq' : ''}" data-qui="${h(`${z.id}|${iso}`)}" title="Voir et choisir qui vient">${h(z.x.nom)} <b>${z.n}</b>${z.mq ? ` sur ${z.x.minimum}` : ''}</button>`).join('')}</span>`).join('')}<span class="ls-pd"></span></div>
      ${pi ? `<div class="ls-aide" id="ls-aide" role="status">Clique ou glisse sur les cases vides pour poser « ${h(nomH(pi, L))} ».${pi !== '*' && pi !== 'ent' ? '<button type="button" class="btn btn-sm" data-mod>Modifier cet horaire</button>' : ''}<button type="button" class="btn btn-sm btn-primary" data-fin>Terminé</button></div>` : ''}`;
  }

  // ---------- le téléphone ----------
  function telephone(L, G) {
    const J = semaineDe(L), auj = C.today(), j = V.jour, n = nbPers(j), s = j === auj ? '' : etatJour(j);
    return `<div class="ls-colle" id="ls-colle"><div class="ls-js">${J.map(iso => `<button type="button" data-j="${iso}" class="${iso === j ? 'on' : ''}${iso === auj ? ' au' : ''}" aria-pressed="${iso === j}" aria-label="${h(jourLong(iso))}"><small>${iso === auj ? 'Auj.' : J1[wd(iso)]}</small>${nJ(iso)}<u>${nbPers(iso) || '·'}</u></button>`).join('')}</div>
      <p class="ls-jj"><b>${h(maj(jourLong(j)))}</b><span>${[n ? pl(n, 'personne') : 'personne', s].filter(Boolean).join(' · ')}</span></p></div>
      ${lecture() ? '' : `<div class="ls-hor">${horaires(L).map(id => puce(id, j, viennent(id, j))).join('')}${periodes(L).map(pucePeriode).join('')}${plusUn}</div>`}${chercher(G)}
      ${lignes(G, ({ e }) => { const t = total(e, J); return `<div class="ls-rg" data-l="${h(e.id)}"><span class="ls-nm">${avPaie(e)}<span>${h(e.name)}<small>${t.t ? duree(t.t) : '—'}</small></span></span>${cellule(e, j)}</div>`; })}`;
  }
  function pied(L) {
    const v = etroit() ? boutonValider(L) : '';
    return `${etroit() ? `<div class="ls-fin">${outils()}</div>${v ? `<div class="ls-fin ls-fin-v">${v}</div>` : ''}` : ''}
      <p class="ls-note">Sans rien noter, les heures prévues comptent. ${doigt() ? 'Touche' : 'Clique sur'} un horaire seulement si ça s'est passé autrement. <button type="button" class="ls-lien" data-reglages>Les équipes, les fériés et les majorations</button></p>`;
  }
  function rien(L) {
    const avant = dans(L, -7), plein = enPoste(avant).some(({ e }) => semaineDe(avant).some(iso => C.prevuDuJour(data(), e, iso).blocs.length)), G = enPoste(avant).map(x => x.e), tourne = plein && avant >= lundiDe(C.today()) && (C.equipesQuiTournent(data(), G, avant) ? 'Faire tourner les équipes…' : C.rythmeLu(data(), G, avant) ? 'Continuer le rythme…' : '');
    return `<div class="ls-vide"><b>Rien de prévu cette semaine</b><p>${plein ? 'Repars de la semaine d\'avant, puis change seulement ce qui bouge.' : 'Pose les horaires de chacun : une case, un horaire.'}</p><div>${plein ? `<button type="button" class="btn btn-primary" data-rec="avant">${lfIc('copier', 15)} Recopier la semaine d'avant</button>` : ''}${tourne ? `<button type="button" class="btn" data-tourne>${tourne}</button>` : ''}<button type="button" class="btn${plein ? '' : ' btn-primary'}" data-main>Remplir à la main</button></div></div>`;
  }
  // Ce qui reste en haut quand on descend : sous la barre du téléphone, ou sous la rangée des horaires.
  function mesurer() {
    const b = document.getElementById('barre'), haut = b && getComputedStyle(b).position === 'sticky' ? b.offsetHeight : 0, p = racine.querySelector('.ls-hor');
    racine.style.setProperty('--ls-haut', `${haut}px`); racine.style.setProperty('--ls-hor', `${etroit() || !p ? 0 : p.offsetHeight}px`);
  }

  // ---------- la première fois ----------
  const jamaisRegle = () => { const st = reglages(); return !lecture() && !st.semaineReglee && !C.horairesDe(st).length && !C.equipesDe(st).some(q => q.debut && q.fin); };
  const X = (id, nom, plages, couleur, x) => ({ id, nom, plages, pause: 0, couleur, ...(x || {}) });
  const MODELES = [
    ['resto', 'Restaurant, café', 'Midi et Soir : chacun fait l\'un, l\'autre, ou les deux.', () => [X('midi', 'Midi', [['11:00', '15:00']], 'j'), X('soir', 'Soir', [['18:30', '23:00']], 'i')]],
    ['trois', 'Équipes qui tournent', 'Matin, après-midi, nuit : l\'usine, l\'atelier. Les équipes changent chaque semaine.', () => [X('matin', 'Matin', [['06:00', '14:00']], 'j'), X('aprem', 'Après-midi', [['14:00', '22:00']], 'v'), X('nuit', 'Nuit', [['22:00', '06:00']], 'i')]],
    ['bureau', 'Bureau', 'De 8 h à 17 h, le samedi matin : la semaine se remplit toute seule.', () => [X('journee', 'Journée', [['08:00', '17:00']], 'v', { pause: 60 }), X('matinee', 'Matinée', [['08:00', '12:00']], 'j')]],
    ['chantier', 'Chantiers', 'Un horaire par chantier : tu poses ceux qui travaillent, jour par jour.', () => [X('chantier1', 'Chantier 1', [['07:00', '16:00']], 'j', { pause: 60 }), X('chantier2', 'Chantier 2', [['07:00', '16:00']], 'i', { pause: 60 })]],
    ['boutique', 'Boutique', 'Ouvert toute la semaine : chacun a son jour de repos.', () => [X('magasin', 'Au magasin', [['09:00', '18:00']], 'v', { pause: 60 })]],
    ['garde', 'Gardiennage', 'Des gardes de 24 heures, puis des jours de repos.', () => [X('garde', 'Garde', [['08:00', '08:00']], 'i')]]];
  const modeles = () => `<div class="ls-modeles"><h2>Qui travaille quand ?</h2><p>Choisis ce qui ressemble le plus à chez toi : ses horaires sont prêts, tu changes les heures et les noms ensuite.</p>
    <div class="ls-mo-l">${MODELES.map(([id, nom, dit, f]) => `<button type="button" class="ls-mo-c" data-modele="${id}"><b>${h(nom)}</b><span>${h(dit)}</span><i>${f().map(x => `<u class="k-${x.couleur}">${h(x.nom)}</u>`).join('')}</i></button>`).join('')}</div>
    <div class="ls-mo-p"><button type="button" class="btn" data-modele="mien">Je crée les miens</button><button type="button" class="btn btn-ghost" data-modele="non">Garder les jours de l'entreprise</button></div></div>`;
  // Le modèle vaut à partir d'aujourd'hui si le pointage a déjà servi : les jours d'avant gardent ce qu'ils disaient.
  function choisirModele(id) {
    if (!o.peutPointerLe('')) return;
    const m = MODELES.find(x => x[0] === id), auj = C.today(), des = C.pointageAServi(data()) ? auj : '', avant = photo(), d = data(), ps = d.payrollSettings = d.payrollSettings || {};
    ps.semaineReglee = auj;
    if (m) {
      ps.horaires = [...(ps.horaires || []), ...m[3]()];
      if (id === 'bureau') {
        const debut = des || lundiDe(auj), sem = [['journee'], ['journee'], ['journee'], ['journee'], ['journee'], ['matinee'], []], dec = (wd(debut) + 6) % 7, cycle = [...sem.slice(dec), ...sem.slice(0, dec)];
        C.poserRythme(d, enPoste(V.lundi).filter(x => !x.q).map(x => x.e), debut, Object.fromEntries(enPoste(V.lundi).map(({ e }) => [e.id, cycle])), { fige });
      } else {
        C.poserJoursEntreprise(d, { auPlanning: true }, des);
        ps.equipes = (ps.equipes || []).map(q => (q.retiree || q.auPlanning || (q.debut && q.fin) ? q : C.dater(q, { ...q, auPlanning: true }, des, ['debut', 'fin', 'pause', 'jours', 'auPlanning'])));
      }
    }
    if (id === 'mien') { o.save(true); dessiner(); ouvrirHoraire(''); return; }
    retenir(m ? `« ${m[1]} » : tes horaires sont prêts.${id === 'bureau' ? '' : ' Pose-les dans la semaine.'}` : 'Tu gardes les jours de l\'entreprise.', avant);
  }

  // ---------- les fenêtres ----------
  // La fenêtre de l'application, posée à côté de ce qu'on a touché (au téléphone, en bas) ; son contenu se redessine sans se refermer.
  // `sale` : quelque chose a changé ; toucher à côté ne le perd pas, la fenêtre le dit et montre « Enregistrer ».
  let ouverte = null;
  function fenetre(ancre, contenu, g) {
    const x = g || {}; let fermer = null, fen = null, layer = null;
    const montrer = () => {
      const a = document.activeElement, cle = a && fen.contains(a) && a !== fen ? (a.id ? `#${CSS.escape(a.id)}` : [...a.attributes].filter(z => z.name.startsWith('data-')).map(z => `[${z.name}="${CSS.escape(z.value)}"]`).join('')) : '', l = fen.querySelector('.ls-qls'), haut = l ? l.scrollTop : 0, croix = fen.querySelector('.fen-x');
      fen.innerHTML = contenu(); if (croix) fen.prepend(croix);
      const l2 = fen.querySelector('.ls-qls'); if (l2) l2.scrollTop = haut;
      const c = cle && fen.querySelector(cle); if (c) c.focus({ preventScroll: true });
      tenir();
    };
    // Une fenêtre posée à côté d'une case, et qui grandit, remonte juste assez pour montrer ses boutons.
    const tenir = () => { if (!layer || !layer.classList.contains('ls-pres')) return; const m = mesures(fen), r = fen.getBoundingClientRect(), trop = r.bottom - m.H + 10; if (trop > 0) fen.style.top = `${Math.round(Math.max(10, r.top - trop) / m.k)}px`; };
    const rappeler = () => {
      const b = fen.querySelector('.modal-actions .btn-primary');
      if (!fen.querySelector('.ls-rap')) fen.querySelector('.modal-actions').insertAdjacentHTML('beforebegin', '<p class="ls-rap" role="alert">Tu as changé quelque chose : enregistre, ou annule.</p>');
      if (b) { b.classList.remove('ls-sec'); void b.offsetWidth; b.classList.add('ls-sec'); }
      tenir();
    };
    // Échap aussi garde ce qu'on a changé, même quand le curseur est sorti de la fenêtre (on vient de toucher à côté).
    const garder = ev => { if (ev.key === 'Escape' && layer && !layer.nextElementSibling && x.sale && x.sale()) { ev.preventDefault(); ev.stopImmediatePropagation(); rappeler(); } };
    modal(contenu(), (root, close) => {
      layer = root; fen = root.querySelector('.modal'); fermer = close; root.classList.add('ls-fond');
      fen.tabIndex = -1; if (!x.curseur) fen.focus({ preventScroll: true });
      root.addEventListener('click', ev => { if ((ev.target === root || ev.target.closest('[data-fen-x]')) && x.sale && x.sale()) { ev.preventDefault(); ev.stopImmediatePropagation(); rappeler(); } }, true);
      document.addEventListener('keydown', garder, true);
      root.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b || b.disabled) return; if ('non' in b.dataset) return void close(); if (x.clic) x.clic(b, b.dataset); });
      ['input', 'change'].forEach(t => root.addEventListener(t, ev => {
        if (t === 'change' && ev.target.dataset.heure !== undefined && lireHeure(ev.target.value)) ev.target.value = lireHeure(ev.target.value);
        if (x.change) x.change(ev.target, t);
      }));
      if (x.monte) x.monte(fen);
      if (ancre && !etroit() && window.innerWidth > 760) placer(root, fen, ancre, x.grandit || 0);
    }, () => { ouverte = null; document.removeEventListener('keydown', garder, true); }, { classe: `ls-fen${x.classe ? ` ${x.classe}` : ''}`, garde: false });
    ouverte = { montrer, fermer: () => fermer && fermer(), fen, layer, rappeler };
    return ouverte;
  }
  // `grandit` : la place gardée en bas pour ce qui peut encore s'ouvrir dedans, pour que rien ne bouge sous la souris.
  function placer(root, fen, ancre, grandit) {
    root.classList.add('ls-pres');
    const m = mesures(fen), r = ancre.getBoundingClientRect(), f = fen.getBoundingClientRect(), w = f.width, ht = f.height; let g = r.right + 10;
    if (g + w > m.W - 10) g = r.left - w - 10;
    if (g < 10) g = Math.min(Math.max(10, r.left), m.W - w - 10);
    fen.style.left = `${Math.round(g / m.k)}px`; fen.style.top = `${Math.round(Math.max(10, Math.min(r.top - 60, m.H - ht - grandit - 10)) / m.k)}px`;
  }
  // SkanFact s'affiche à 80, 90 ou 108 % (charte.css) : `k`, un pixel de la fenêtre dans les mesures du navigateur, et l'écran dans ces
  // mêmes mesures (un navigateur plus ancien rend les siennes avant l'échelle).
  function mesures(fen) {
    const k = fen.offsetWidth ? fen.getBoundingClientRect().width / fen.offsetWidth : 1, z = Number(getComputedStyle(fen).zoom) || 1;
    return { k, W: window.innerWidth * k / z, H: window.innerHeight * k / z };
  }
  // Après un geste, le curseur revient sur la case touchée : au clavier, on continue d'où l'on était.
  const revenirSur = cle => { const c = racine && racine.querySelector(`[data-c="${CSS.escape(cle)}"] button`); if (c && !tactile()) c.focus({ preventScroll: true }); };
  const tete = (e, sous) => `<div class="ls-q">${avPaie(e)}<div><b>${h(e.name)}</b><span>${sous}</span></div></div>`;
  const actions = (g, principal, eteint) => `<div class="modal-actions">${g || ''}<button type="button" class="btn" data-non>${principal ? 'Annuler' : 'Fermer'}</button>${principal ? `<button type="button" class="btn btn-primary" data-oui${eteint ? ' disabled' : ''}>${principal}</button>` : ''}</div>`;

  // Un horaire posé : ce qui était prévu, ce qui s'est passé, ce que sa paie en fait.
  function ouvrirBloc(id, iso, hid, ancre) {
    const e = salarie(id), k = la(id, iso), B = blocsDe(id, iso), b = B.find(x => x.h === hid) || B[0]; if (!e || !b) return;
    const cle = `${id}|${iso}`, conge = o.congePrevu(e, iso), sous = `${maj(jourLong(iso))}${etatJour(iso) ? ` · ${etatJour(iso)}` : ''}`;
    if (fige(iso) || lecture()) return ouvrirFige(e, iso, b, ancre, sous);
    if (conge && k.code !== 'P') return void fenetre(ancre, () => `${tete(e, sous)}<p class="ls-dit">${h(C.leaveKindLabel(conge.kind))} du ${h(C.fmtDate(conge.from))} au ${h(C.fmtDate(conge.to))}, saisi d'avance : ce jour en fait partie.</p>${actions('<button type="button" class="btn" data-conges>Voir ses congés</button>', '')}`, { clic: (x, dd) => { if ('conges' in dd) { ouverte.fermer(); o.allerVue('conges'); } } });
    if (b.etat === 'ferie') return void fenetre(ancre, () => `${tete(e, sous)}<p class="ls-dit">Jour férié${k.ferie ? ` : ${h(k.ferie)}` : ''}. ${h(prenom(e))} ne travaille pas ce jour-là.</p>${actions('', 'Il travaille ce jour-là')}`, { clic: (x, dd) => { if ('oui' in dd) { ouverte.fermer(); faire(`${prenom(e)} travaille ${court(iso)}, jour férié.`, () => C.poserPrevu(data(), e, iso, k.blocs.map(z => z.h))); revenirSur(cle); } } });
    if (b.seul) return void o.caseFenetre(e, ...parts(iso), () => dessiner());
    const F = () => (k.badge ? {} : (((C.pointageEnregistre(data(), id, ...parts(iso).slice(0, 2)) || {}).faits || {})[String(nJ(iso))] || {})[b.h] || {}), f0 = F(), x0 = ho(b.h, iso), P0 = x0.plages, dep = P0.length ? h2(P0[0][0]) : '', fin = P0.length ? h2(P0[P0.length - 1][1]) : '';
    // La pointeuse attend sa sortie, dans cet horaire-là : la fenêtre la demande, et propose la fin prévue.
    const at = k.badge && k.badge.attend && iso <= C.today() ? mnDe(k.badge.attend) : null, ouvert = at == null ? null : k.blocs.find(x => x.plages.some(([, z]) => at < z)) || k.blocs[k.blocs.length - 1], sortie = ouvert && ouvert.h === b.h && fin ? fin : '';
    const f = { h0: b.h, h: b.h, etat: b.etat === 'demi' ? '' : b.etat, de: f0.de || (sortie ? '' : b.de && b.de !== dep ? b.de : ''), a: f0.a || (b.a && b.a !== fin ? b.a : ''), sortie }, depart = JSON.stringify(f), sale = () => JSON.stringify(f) !== depart, fu = iso > C.today();
    const autres = () => horaires(lundiDe(iso)).filter(z => z !== 'ent' && !k.blocs.some(y => y.h === z || croise(y.plages, ho(z, iso).plages)));
    const contenu = () => {
      const x = ho(f.h, iso), P = x.plages, s = surSaPaie(e, iso, f), ids = [...new Set([f.h0, ...horaires(lundiDe(iso))])].filter(z => z === f.h0 || !k.blocs.some(y => y.h === z)), A = f.etat || sale() ? [] : autres();
      return `${tete(e, h(sous))}
        <div class="ls-li"><b id="ls-lpr">Prévu</b><select id="ls-h" aria-labelledby="ls-lpr">${ids.map(z => { const y = ho(z, iso); return `<option value="${h(z)}"${z === f.h ? ' selected' : ''}>${h(y.nom)}, ${h(heuresDites(y))}</option>`; }).join('')}</select></div>
        <div class="ls-li"><b id="ls-lpv">${fu ? 'Ne viendra pas' : 'N\'est pas venu'}</b><button type="button" class="ls-sw" role="switch" aria-checked="${!!f.etat}" aria-labelledby="ls-lpv" data-sw></button></div>
        ${f.etat ? `<div class="ls-mo">${[['absent', 'Sans solde'], ['conge', 'Congé'], ['malade', 'Malade']].map(([z, t]) => `<button type="button" class="${z}" data-k="${z}" aria-pressed="${f.etat === z}">${t}</button>`).join('')}</div>` : ''}
        ${P.length ? `<div class="ls-li${f.etat ? ' off' : ''}"><b>${fu ? 'Autres heures' : 'Heures faites'}</b><span class="ls-ty ls-hf">${heureHtml('id="ls-de" aria-label="Arrivée"', f.de || h2(P[0][0]), f.etat)}à${heureHtml('id="ls-a" aria-label="Départ"', f.a || h2(P[P.length - 1][1]), f.etat)}</span></div>` : '<p class="ls-dit ls-petit">Choisis un horaire pour noter ses heures.</p>'}
        ${sortie && !f.etat && f.h === f.h0 ? `<p class="ls-dit ls-petit ls-sortie">Badgé à ${h(k.badge.attend)}, mais pas sa sortie : dis à quelle heure sa journée a fini.</p>` : ''}
        ${A.length ? `<div class="ls-li"><b>Ajouter le même jour</b><span class="ls-ty">${A.map(z => { const y = ho(z, iso); return `<button type="button" class="ls-pu k-${y.couleur}" data-aj="${h(z)}"><b>+ ${h(y.nom)}</b></button>`; }).join('')}</span></div>` : ''}
        <div class="ls-ef" id="ls-ef"><span>Sur sa paie<small id="ls-et">${h(s.dit)}</small></span><b id="ls-em" class="${s.montant > 0 ? 'p' : s.montant < 0 ? 'd' : ''}">${argent(s.montant)}</b></div>
        <button type="button" class="ls-lien" id="ls-maj" data-majoration${s.majoration ? '' : ' hidden'}>Régler le prix de ses heures en plus</button>
        ${actions('<button type="button" class="btn ls-dg" data-ret>Retirer</button>', 'Enregistrer')}`;
    };
    const relire = () => {
      const x = ho(f.h, iso), de = ouverte.fen.querySelector('#ls-de'), aa = ouverte.fen.querySelector('#ls-a'); if (!de) return;
      const lu = (c, prevu) => { const t = lireHeure(c.value); return t && t !== h2(prevu) ? t : ''; };
      f.de = lu(de, x.plages[0][0]); f.a = lu(aa, x.plages[x.plages.length - 1][1]);
      const s = surSaPaie(e, iso, f), m = ouverte.fen.querySelector('#ls-em');
      ouverte.fen.querySelector('#ls-et').textContent = s.dit; m.textContent = argent(s.montant); m.className = s.montant > 0 ? 'p' : s.montant < 0 ? 'd' : ''; ouverte.fen.querySelector('#ls-maj').hidden = !s.majoration;
    };
    const lisibles = () => { const faux = [...ouverte.fen.querySelectorAll('[data-heure]:not([disabled])')].find(c => !lireHeure(c.value)); if (faux) refus(faux, 'Une heure s\'écrit comme 18:30.'); return !faux; };
    const dire = () => { const r = C.ecartDuBloc(ho(f.h, iso), f); return f.etat ? { absent: 'absence notée', conge: 'en congé', malade: 'malade' }[f.etat] : f.sortie && f.h === f.h0 ? `sortie mise à ${f.a || f.sortie}` : r.plus ? `${duree(r.plus)} en plus` : r.retard ? `${duree(r.retard)} de retard` : r.tot ? `parti ${duree(r.tot)} plus tôt` : f.h !== f.h0 ? `« ${ho(f.h, iso).nom} »` : 'comme prévu'; };
    // Ce que dit la fenêtre s'écrit, avec ce qu'on y ajoute du même geste : rien de tapé ne se perd, et tout s'annule d'un coup.
    const noterEt = (mot, aussi) => { const dit = dire(); ouverte.fermer(); faire(`${prenom(e)}, ${court(iso)} : ${dit}${mot || ''}.`, () => { noter(data(), e, iso, f); if (aussi) aussi(); }); };
    fenetre(ancre, contenu, { sale, grandit: f.etat ? 50 : 100,
      clic: (x, dd) => {
        if ('sw' in dd) { f.etat = f.etat ? '' : 'absent'; f.de = ''; f.a = ''; ouverte.montrer(); }
        else if (dd.k) { f.etat = dd.k; ouverte.montrer(); }
        else if (dd.aj) {
          if (!lisibles()) return;
          if (sale()) noterEt(`, et « ${nomH(dd.aj, iso)} » en plus`, () => ajouter(e, iso, dd.aj)); else { ouverte.fermer(); poser(e, iso, dd.aj); }
          revenirSur(cle);
        } else if ('majoration' in dd) { if (!lisibles()) return; if (sale()) noterEt(); else ouverte.fermer(); o.allerVue('pt-horaires'); }
        else if ('ret' in dd) { ouverte.fermer(); faire(`${prenom(e)} : « ${ho(f.h0, iso).nom} » retiré ${court(iso)}.`, () => retirer(e, iso, f.h0)); revenirSur(cle); }
        else if ('oui' in dd) {
          if (!lisibles()) return;
          if (!sale() && !f.sortie) { ouverte.fermer(); return; }
          noterEt(); revenirSur(cle);
        }
      },
      change: t => { if (t.id === 'ls-h') { f.h = t.value; f.de = ''; f.a = ''; ouverte.montrer(); } else if (t.id === 'ls-de' || t.id === 'ls-a') relire(); } });
  }
  const argent = n => (n ? `${n > 0 ? '+ ' : '− '}${C.money(Math.abs(n), company().currency)}` : C.money(0, company().currency));
  // Une journée validée, ou un mois : on lit, et on dit comment rouvrir.
  function ouvrirFige(e, iso, b, ancre, sous) {
    const jv = o.jourValide(iso), mois = o.ptVerrouille(iso.slice(0, 7)), nom = NOMS_ETAT[b.etat] || (b.etat === 'absent' ? 'Pas venu' : b.nom);
    const dit = lecture() ? o.refusLecture('timesheets') : mois ? `Le pointage ${deNomP(moisDe(iso))} est validé : il se corrige depuis « Le mois ».` : jv ? 'Cette journée est validée : elle ne se change plus sans être rouverte.' : 'Ce jour est dans une période clôturée.';
    fenetre(ancre, () => `${tete(e, h(sous))}<p class="ls-dit"><b>${h(nom)}</b>${b.plages.length && estLa(b) ? ` · ${h(b.de || '')} – ${h(b.a || '')}` : ''}</p><p class="ls-dit ls-petit">${h(dit)}</p>${actions(mois && !lecture() ? '<button type="button" class="btn" data-lemois>Ouvrir « Le mois »</button>' : '', jv && !mois && !lecture() ? 'Rouvrir ce jour' : '')}`, { clic: (x, dd) => {
      if ('lemois' in dd) { ouverte.fermer(); o.allerAuMois(iso); }
      else if ('oui' in dd) { ouverte.fermer(); if (faire(`Journée du ${jjmm(iso)} rouverte.`, () => o.rouvrirJour(iso)) && blocsDe(e.id, iso).length) ouvrirBloc(e.id, iso, b.h, trouver(`${e.id}|${iso}|${b.h}`)); }
    } });
  }
  const trouver = cle => (racine ? racine.querySelector(`[data-b="${CSS.escape(cle)}"]`) : null);

  // Une case vide : quels jours, puis quel horaire. Un geste pose et ferme.
  function ouvrirRepos(id, iso, ancre) {
    const e = salarie(id); if (!e || !o.peutPointerLe(iso)) return;
    V.pinceau = ''; const L = lundiDe(iso), S = new Set([iso]), pris = z => z !== iso && (!libre(id, z) || fige(z)), D = duo(L), cle = `${id}|${iso}`;
    const contenu = () => {
      const J = semaineDe(L), n = S.size;
      return `${tete(e, `${h(maj(jourLong(iso)))} · repos`)}
        ${J.every(z => z === iso || pris(z)) ? '' : `<p class="ls-ti">Quels jours ?</p><div class="ls-jrs">${J.map(z => `<button type="button" data-aussi="${z}" aria-pressed="${S.has(z)}"${pris(z) || z === iso ? ' disabled' : ''} class="${pris(z) ? 'pris' : ''}" aria-label="${h(jourLong(z))}${pris(z) ? ', déjà pris' : ''}"><small>${z === C.today() ? 'Auj.' : J1[wd(z)]}</small>${nJ(z)}</button>`).join('')}</div>${J.some(pris) ? `<p class="ls-petit ls-gris">En gris : les jours où ${h(prenom(e))} a déjà quelque chose.</p>` : ''}`}
        <p class="ls-ti">Quel horaire${n > 1 ? ` pour ces ${n} jours` : ''} ?</p><div class="ls-ch">${horaires(L).map(z => { const x = ho(z, iso); return `<button type="button" class="ls-ch-h k-${x.couleur}" data-po="${h(z)}"><b>${h(x.nom)}</b><span>${h(heuresDites(x))}</span></button>`; }).join('')}${D ? `<button type="button" class="ls-ch-h ls-duo k1-${D.c[0]} k2-${D.c[1]}" data-po="*"><b>${h(D.nom)}</b><span>${h(heures(D.plages))}</span></button>` : ''}</div>
        ${actions('', '')}`;
    };
    fenetre(ancre, contenu, { clic: (b, dd) => {
      if (dd.aussi) { if (S.has(dd.aussi)) S.delete(dd.aussi); else S.add(dd.aussi); ouverte.montrer(); }
      else if (dd.po) { const J = [...S].sort(); ouverte.fermer(); faire(`${prenom(e)} : « ${nomH(dd.po, iso)} » ${J.length > 1 ? `${J.length} jours` : court(J[0])}.`, () => J.forEach(z => ajouter(e, z, dd.po))); revenirSur(cle); }
    } });
  }
  // Deux horaires le même jour, et on a touché son nom : lequel ?
  function ouvrirLequel(id, iso) {
    const e = salarie(id);
    fenetre(null, () => `${tete(e, `${h(maj(jourLong(iso)))}${etatJour(iso) ? ` · ${etatJour(iso)}` : ''}`)}<p class="ls-ti">Lequel ?</p><div class="ls-ch">${blocsDe(id, iso).map(b => `<button type="button" class="ls-ch-h k-${b.couleur}" data-lq="${h(b.h)}"><b>${h(NOMS_ETAT[b.etat] || b.nom)}</b><span>${h(heures(b.plages))}</span></button>`).join('')}</div>${actions('', '')}`,
      { clic: (b, dd) => { if (dd.lq) { ouverte.fermer(); ouvrirBloc(id, iso, dd.lq, null); } } });
  }

  // Un horaire : qui vient ? Des noms à cocher, jour par jour, et un seul « Enregistrer ».
  function ouvrirQui(hid, iso0) {
    V.pinceau = ''; const L = lundiDe(iso0), J = semaineDe(L), G = enPoste(L), S = { d: iso0, c: '', j: {}, o: {} };
    J.forEach(iso => { const v = G.filter(({ e }) => la(e.id, iso).blocs.some(b => b.h === hid && estLa(b))).map(({ e }) => e.id); S.j[iso] = new Set(v); S.o[iso] = new Set(v); });
    const ecart = () => { let p = 0, m = 0; J.forEach(iso => { S.j[iso].forEach(i => { p += S.o[iso].has(i) ? 0 : 1; }); S.o[iso].forEach(i => { m += S.j[iso].has(i) ? 0 : 1; }); }); return { p, m }; };
    const contenu = () => {
      const d = S.d, x = ho(hid, d), n = S.j[d].size, mq = ilEnManque(x, d, n), { p, m } = ecart(), ferme = fige(d);
      return `<div class="ls-qh k-${x.couleur}"><i></i><div><b>${h(x.nom)}</b><span>${h(heuresDites(x))}</span></div>${hid === 'ent' ? '' : '<button type="button" class="btn btn-sm" data-mod2>Modifier l\'horaire</button>'}</div>
        <div class="ls-jrs">${J.map(z => `<button type="button" data-qd="${z}" aria-pressed="${z === d}" aria-label="${h(`${jourLong(z)}, ${pl(S.j[z].size, 'personne')}`)}"><small>${z === C.today() ? 'Auj.' : J1[wd(z)]}</small>${nJ(z)}<u>${S.j[z].size || '·'}</u></button>`).join('')}</div>
        <p class="ls-qt"><b>${h(maj(jourLong(d)))} : qui vient ?</b><span class="${mq ? 'mq' : ''}">${n ? pl(n, 'personne') : 'personne'}${mq ? `, il en faut ${x.minimum}` : ''}</span></p>
        ${ferme ? `<p class="ls-rap ls-calme">${o.jourValide(d) ? 'Cette journée est validée. <button type="button" class="ls-lien" data-rouvrir>Rouvrir ce jour</button>' : 'Ce jour ne se change plus.'}</p>` : ''}
        ${G.length > 12 ? `<input type="search" id="ls-qc" class="ls-cherche" placeholder="Chercher un nom" aria-label="Chercher un nom" value="${h(S.c)}">` : ''}
        <div class="ls-qls">${G.filter(({ e }) => !S.c || String(e.name || '').toLowerCase().includes(S.c.toLowerCase())).map(({ e }) => {
          const k = la(e.id, d), oui = S.j[d].has(e.id), pas = k.code === '-' || ['C', 'M', 'A'].includes(k.code), F = k.blocs.filter(b => b.h !== hid && b.h !== 'ent'), g = F.find(b => croise(b.plages, x.plages));
          const mot = k.code === '-' ? 'pas en poste' : k.code === 'C' ? 'en congé' : k.code === 'M' ? 'malade' : k.code === 'A' ? 'pas venu' : g ? `${oui ? 'à la place de' : 'déjà'} « ${h(g.nom)} »` : F.length ? `${oui ? 'aussi' : 'déjà'} « ${h(F.map(b => b.nom).join(', '))} »` : oui ? '' : k.code === 'F' ? 'férié' : C.payeAuTemps(e) ? '' : 'repos';
          return `<button type="button" role="checkbox" aria-checked="${oui}" data-co1="${h(e.id)}"${pas || ferme ? ' disabled' : ''}><i class="cx">${lfIc('coche', 15, 3)}</i>${avPaie(e)}<b>${h(e.name)}</b><span class="${g && oui ? 'mq' : ''}">${mot}</span></button>`; }).join('') || '<p class="ls-petit ls-gris">Personne ne porte ce nom.</p>'}</div>
        ${actions('', 'Enregistrer', !(p + m))}`;
    };
    fenetre(null, contenu, { classe: 'ls-qui', sale: () => { const x = ecart(); return x.p + x.m > 0; },
      clic: (b, dd) => {
        if (dd.qd) { S.d = dd.qd; ouverte.montrer(); }
        else if (dd.co1) { const s = S.j[S.d]; if (s.has(dd.co1)) s.delete(dd.co1); else s.add(dd.co1); ouverte.montrer(); }
        else if ('rouvrir' in dd) { const iso = S.d; if (faire(`Journée du ${jjmm(iso)} rouverte.`, () => o.rouvrirJour(iso))) ouverte.montrer(); }
        else if ('mod2' in dd) { const x = ecart(); if (x.p + x.m) return void ouverte.rappeler(); ouverte.fermer(); modifierHoraire(hid); }
        else if ('oui' in dd) {
          const { p, m } = ecart(), nom = ho(hid, S.d).nom; ouverte.fermer();
          faire(`« ${nom} » : ${[p ? pl(p, 'personne ajoutée', 'personnes ajoutées') : '', m ? pl(m, 'enlevée', 'enlevées') : ''].filter(Boolean).join(', ')}.`, () => J.forEach(iso => { S.j[iso].forEach(i => { if (!S.o[iso].has(i)) ajouter(salarie(i), iso, hid); }); S.o[iso].forEach(i => { if (!S.j[iso].has(i)) retirer(salarie(i), iso, hid); }); }));
        }
      },
      change: t => { if (t.id !== 'ls-qc') return; S.c = t.value; const p = t.selectionStart; ouverte.montrer(); const z = ouverte.fen.querySelector('#ls-qc'); z.focus(); z.setSelectionRange(p, p); } });
  }

  // Une case déjà prise ne se remplace jamais toute seule : on demande. `de` : la case d'où vient l'horaire qu'on a glissé.
  function ouvrirPlein(id, iso, hid, ancre, de) {
    const e = salarie(id), k = la(id, iso), nom = prenom(e), non = t => { toast(`${nom} ${t} ${court(iso)}. Rien n'a changé.`, 'info'); dessiner(); };
    if (['C', 'M', 'A'].includes(k.code)) return non({ C: 'est en congé', M: 'est malade', A: 'est noté absent' }[k.code]);
    const ids = hid === '*' ? (duo(lundiDe(iso)) || { ids: [] }).ids : [hid];
    if (ids.every(z => k.blocs.some(b => b.h === z))) return non(`a déjà « ${nomH(hid, iso)} »`);
    if (hid === '*') return poser(e, iso, hid);
    const B = k.blocs.filter(b => b.h !== 'ent'), x = ho(hid, iso), g = B.some(b => croise(b.plages, x.plages)), noms = B.map(b => `« ${b.nom} »`).join(' et '), src = de && salarie(de[0]);
    fenetre(ancre, () => `${tete(e, `${h(maj(jourLong(iso)))} · a déjà ${h(noms)}`)}<div class="ls-ch">${g ? '' : `<button type="button" data-pl="a"><b>Ajouter « ${h(x.nom)} »</b><span>${h(nom)} fait les deux ce jour-là.</span></button>`}${de && B.length === 1 ? `<button type="button" data-pl="e"><b>Échanger</b><span>${h(src.id === id ? `${maj(court(de[1]))} : ${noms}, ${court(iso)} : « ${x.nom} ».` : `${prenom(src)} prend ${noms}, ${nom} prend « ${x.nom} ».`)}</span></button>` : ''}<button type="button" data-pl="r"><b>Remplacer ${h(noms)}</b><span>${h(nom)} ne fait plus que « ${h(x.nom)} » ce jour-là.</span></button></div>${actions('', '').replace('>Fermer<', '>Ne rien changer<')}`,
      { clic: (b, dd) => {
        if (!dd.pl) return;
        ouverte.fermer(); if (!o.peutPointerLe(iso) || (de && !o.peutPointerLe(de[1]))) return;
        faire(dd.pl === 'e' ? `Échangé : ${src.id === id ? `${court(de[1])} et ${court(iso)}` : `${prenom(src)} et ${nom}`}.` : dd.pl === 'a' ? `${nom} : « ${x.nom} » en plus ${court(iso)}.` : `${nom} : « ${x.nom} » ${court(iso)}, à la place.`, () => {
          if (de) retirer(src, de[1], hid);
          if (dd.pl !== 'a') C.poserPrevu(data(), e, iso, []);
          ajouter(e, iso, hid);
          if (dd.pl === 'e') B.forEach(b2 => ajouter(src, de[1], b2.h));
        });
      } });
  }

  // ---------- recopier ----------
  const optsR = sec => ({ aujourdhui: C.today(), fige, sec });
  // Ce qu'on peut recopier depuis la semaine affichée, chaque choix avec ce qu'il remplace, compté d'avance.
  function choixDeRecopie(L) {
    const d = data(), G = enPoste(L).map(x => x.e), prochain = dans(lundiDe(C.today()), 7), suite = dans(L, 7), des = suite > prochain ? suite : prochain, R = [], av = dans(L, -7), plein = (l, E) => E.some(e => semaineDe(l).some(iso => C.prevuDuJour(d, e, iso).blocs.length));
    const poseR = (k, t, dit, E, a, b) => { const r = C.recopierSemaine(d, E, a, b, optsR(true)); R.push({ k, t, dit, r, fait: () => C.recopierSemaine(data(), E, a, b, optsR(false)) }); };
    const poseT = (k, t, dit, E, j, cy) => { const r = C.poserRythme(d, E, j, cy, optsR(true)); R.push({ k, t, dit, r, fait: () => C.poserRythme(data(), E, j, cy, optsR(false)) }); };
    if (plein(av, G)) poseR('avant', 'La semaine d\'avant, ici', L <= C.today() && dans(L, 6) >= C.today() ? 'Remplit les jours qui restent.' : `Reprend les horaires ${titre(av).charAt(0).toLowerCase()}${titre(av).slice(1)}.`, G, av, L);
    if (plein(L, G)) {
      const G2 = enPoste(suite).map(x => x.e);
      if (dans(suite, 6) > C.today()) poseR('suiv', 'Cette semaine, sur la suivante', `${titre(suite)}.`, G2, L, suite);
      poseT('toutes', 'Cette semaine, sur toutes les suivantes', `Chaque semaine pareil à partir du ${jourN(des)} ${moisDe(des)}, jusqu'à ce que tu changes.`, G, des, C.cyclesDeLaSemaine(d, G, L));
      const T = suite >= prochain ? C.equipesQuiTournent(d, G, L) : null, Y = !T && suite >= prochain ? C.rythmeLu(d, G, L) : null;
      if (T) poseT('rot', `Ça tourne : ${T.noms.map(n => n.charAt(0).toLowerCase() + n.slice(1)).join(', ')}`, 'Chaque lundi, chacun prend l\'horaire suivant, jusqu\'à ce que tu changes.', G, suite, T.cycles);
      if (Y) poseT('rythme', `Continuer le rythme : ${pl(Y.travail, 'jour')} de travail, ${pl(Y.repos, 'jour')} de repos`, 'Sans jamais s\'arrêter, jusqu\'à ce que tu changes.', G.filter(e => Y.cycles[e.id]), Y.des, Y.cycles);
    }
    const A = G.filter(e => (e.rythmes || []).some(r => (r.jours || []).length) && C.prevuDuJour(d, { ...e }, des, null, null).source === 'rythme');
    if (A.length) poseT('arret', 'Arrêter la répétition', `À partir du ${jourN(des)} ${moisDe(des)}, plus rien ne se remplit tout seul.`, A, des, Object.fromEntries(A.map(e => [e.id, []])));
    return R;
  }
  const effetR = r => `${r.remplace ? `<span class="mq">Remplace ${pl(r.remplace, 'case déjà remplie', 'cases déjà remplies')}.</span>` : ''}${r.feries && r.feries.length ? `<span>${h(r.feries.map(f => court(f)).join(', '))} : férié, il le reste.</span>` : ''}`;
  function recopier(R, k) {
    const x = R.find(z => z.k === k); if (!x) return;
    const L = V.lundi, dit = { avant: 'Semaine recopiée. Change seulement ce qui bouge.', suiv: 'Recopiée. Tu regardes maintenant la semaine suivante.', toutes: 'Recopiée sur toutes les semaines suivantes.', rot: 'Les équipes tournent. Avance avec › pour le voir.', rythme: 'Le rythme continue. Avance avec › pour le voir.', arret: 'La répétition s\'arrête : tu poses les semaines à la main.' }[k];
    if (k !== 'avant' && k !== 'arret') V.lundi = dans(L, 7);
    if (!faire(dit, x.fait)) { V.lundi = L; dessiner(); toast('Rien à recopier : ces jours sont déjà pareils.', 'info'); }
  }
  function ouvrirRecopier() {
    V.pinceau = ''; const R = choixDeRecopie(V.lundi);
    fenetre(null, () => `<h2>Recopier</h2>${R.length ? `<div class="ls-ch">${R.map(x => `<button type="button" data-rec="${x.k}"><b>${h(x.t)}</b><span>${h(x.dit)}</span>${effetR(x.r)}</button>`).join('')}</div><p class="ls-petit ls-gris">Les absences et les retards ne se recopient pas. Un congé déjà posé et une journée validée restent en place.</p>` : '<p class="ls-dit">Rien à recopier : cette semaine et celle d\'avant sont vides.</p>'}${actions('', '')}`,
      { clic: (b, dd) => { if (dd.rec) { ouverte.fermer(); recopier(R, dd.rec); } } });
  }

  // ---------- un horaire : le créer, le changer ----------
  const TEINTES = ['j', 'i', 'v', 'o', 'r', 'c', 'g'], DITES = { j: 'jaune', i: 'bleu', v: 'vert', o: 'orange', r: 'rose', c: 'turquoise', g: 'gris' };
  function modifierHoraire(id) {
    if (id.startsWith('eq:')) { const q = C.equipesDe(reglages()).find(x => `eq:${x.id}` === id); if (q) o.equipeFenetre(q, () => dessiner()); return; }
    ouvrirHoraire(id);
  }
  function ouvrirHoraire(id) {
    if (lecture()) return void toast(o.refusLecture('timesheets'), true);
    const st = reglages(), H = C.horairesDe(st), x0 = id ? H.find(z => z.id === id) : null; if (id && !x0) return;
    const pris = H.filter(z => !z.retire).map(z => z.couleur), x = x0 || { nom: '', plages: [['08:00', '16:00']], pause: 0, couleur: TEINTES.find(c => !pris.includes(c)) || 'g' }, z = x.plages[1], auj = C.today();
    const S = { c: x.couleur || 'g' }, hh = t => h2(mnDe(t) || 0), autres = H.filter(y => !y.retire && y.id !== id && !aPeriode(y)).concat(C.equipesDe(st).filter(q => q.debut && q.fin).map(q => ({ id: `eq:${q.id}`, nom: q.nom })));
    let depart = '';
    const lire = fen => { const v = formValues(fen.querySelector('form')); ['de', 'a', 'de2', 'a2'].forEach(c => { v[c] = lireHeure(v[c]); }); return { ...v, c: S.c }; };
    const contenu = () => `<h2>${x0 ? 'Modifier cet horaire' : 'Un nouvel horaire'}</h2><form class="ls-fo" onsubmit="return false"><label class="field">${lbl('Son nom', 'pay.horaireNom')}<input type="text" name="nom" maxlength="24" autocomplete="off" value="${h(x.nom)}" placeholder="Matin, Ramadan, Villa La Marsa…"></label>
      <div class="ls-rg3"><label class="field">${lbl('De')}${heureHtml('name="de"', hh(x.plages[0][0]))}</label><label class="field">${lbl('À')}${heureHtml('name="a"', hh(x.plages[0][1]))}</label><label class="field">${lbl('Pause pas comptée', 'pay.pause')}<select name="pause">${[...new Set([0, 15, 30, 45, 60, 90, 120, Number(x.pause) || 0])].sort((p, q) => p - q).map(n => `<option value="${n}"${n === (Number(x.pause) || 0) ? ' selected' : ''}>${n ? duree(n) : 'aucune'}</option>`).join('')}</select></label></div>
      <label class="check"><input type="checkbox" name="coupure"${z ? ' checked' : ''}> Une coupure, puis il reprend</label><div class="ls-rg3" data-si="coupure"${z ? '' : ' hidden'}><label class="field">${lbl('Reprend à')}${heureHtml('name="de2"', hh(z ? z[0] : '18:30'))}</label><label class="field">${lbl('Finit à')}${heureHtml('name="a2"', hh(z ? z[1] : '23:00'))}</label></div>
      <label class="check"><input type="checkbox" name="periode"${aPeriode(x) ? ' checked' : ''}> Seulement pour une période (Ramadan, été)</label><div class="ls-rg3" data-si="periode"${aPeriode(x) ? '' : ' hidden'}>${dateFieldHtml(lbl('Du'), 'du', x.du || '', {})}${dateFieldHtml(lbl('Au'), 'au', x.au || '', {})}${autres.length ? `<label class="field">${lbl('À la place de', 'pay.remplace')}<select name="remplace"><option value="">aucun : je le pose moi-même</option>${autres.map(y => `<option value="${h(y.id)}"${x.remplace === y.id ? ' selected' : ''}>${h(y.nom)}</option>`).join('')}</select></label>` : ''}</div>
      <div class="ls-rg3 ls-mc"><label class="field">${lbl('Il en faut au moins', 'pay.horaireMin')}<span class="ls-un"><input type="number" class="num" name="minimum" min="0" max="99" step="1" value="${Number(x.minimum) > 0 ? Number(x.minimum) : ''}" placeholder="—"><span>personnes</span></span></label>
        <div class="field">${lbl('Sa couleur')}<div class="ls-cs" role="group" aria-label="Sa couleur">${TEINTES.map(c => `<button type="button" class="ls-co k-${c}" data-co="${c}" aria-label="${DITES[c]}" aria-pressed="${c === S.c}"></button>`).join('')}</div></div></div>
      ${x0 ? `<div class="ls-des" id="ls-des">${dateFieldHtml(lbl('Ces heures valent à partir du', 'pay.equipeDes'), 'des', auj, {})}<label class="check"><input type="checkbox" name="toujours"> depuis toujours : je corrige une erreur</label></div>` : '<p class="ls-petit ls-gris">Il s\'ajoute à côté des autres, prêt à poser.</p>'}</form>
      ${actions(x0 ? '<button type="button" class="btn ls-dg" data-sup>Retirer cet horaire</button>' : '', 'Enregistrer')}`;
    const bouge = v => v.de !== hh(x.plages[0][0]) || v.a !== hh(x.plages[0][1]) || Number(v.pause) !== (Number(x.pause) || 0) || !!v.coupure !== !!z || (!!v.coupure && (v.de2 !== hh(z[0]) || v.a2 !== hh(z[1])));
    const suivre = fen => { const v = lire(fen); fen.querySelectorAll('[data-si]').forEach(y => { y.hidden = !v[y.dataset.si]; }); const q = fen.querySelector('#ls-des'); if (q) { q.classList.toggle('en-attente', !bouge(v)); q.querySelector('.datefield').classList.toggle('en-attente', !!v.toujours); } };
    fenetre(null, contenu, { classe: 'ls-form', curseur: !x0 && !tactile(), sale: () => JSON.stringify(lire(ouverte.fen)) !== depart,
      monte: fen => { suivre(fen); setTimeout(() => { if (fen.isConnected) depart = JSON.stringify(lire(fen)); }, 0); },
      change: () => suivre(ouverte.fen),
      clic: async (b, dd) => {
        const fen = ouverte.fen;
        if (dd.co) { S.c = dd.co; fen.querySelectorAll('.ls-co').forEach(y => y.setAttribute('aria-pressed', String(y === b))); return; }
        if ('sup' in dd) return void retirerHoraire(x0);
        if (!('oui' in dd)) return;
        const v = lire(fen), nom = String(v.nom || '').trim(), champ = n => fen.querySelector(`[name="${n}"]`);
        if (!nom) return void refus(champ('nom'), 'Donne-lui un nom, par exemple « Matin ».');
        if (!v.de || !v.a) return void refus(champ(v.de ? 'a' : 'de'), 'Dis de quelle heure à quelle heure, comme 08:00.');
        if (v.coupure && (!v.de2 || !v.a2)) return void refus(champ(v.de2 ? 'a2' : 'de2'), 'Dis à quelle heure il reprend, et à quelle heure il finit.');
        const neuf = { ...(x0 || { id: C.uid() }), nom, plages: [[v.de, v.a], ...(v.coupure ? [[v.de2, v.a2]] : [])], pause: Number(v.pause) || 0, couleur: S.c, minimum: Math.max(0, Math.round(Number(v.minimum) || 0)) }, P = C.plagesDe(neuf.plages), long = P.length ? P[P.length - 1][1] - P[0][0] : 0;
        if (long > 1440) return void refus(champ('a2'), 'La journée dépasse 24 heures : vérifie les heures de la reprise.');
        if (P.reduce((q, [i, j]) => q + j - i, 0) <= neuf.pause) return void refus(champ('pause'), 'La pause est plus longue que la journée.');
        if (v.periode) {
          if (!v.du || !v.au) return void refus(champ(v.du ? 'au' : 'du').closest('.datefield').querySelector('.d-txt'), 'Dis le premier et le dernier jour de la période.');
          if (v.au < v.du) return void refus(champ('au').closest('.datefield').querySelector('.d-txt'), 'La période finit avant de commencer.');
          Object.assign(neuf, { du: v.du, au: v.au }); if (v.remplace) neuf.remplace = v.remplace; else delete neuf.remplace;
        } else ['du', 'au', 'remplace'].forEach(c => delete neuf[c]);
        const change = !!x0 && bouge(v), pb = change && !v.toujours ? (!v.des ? 'Dis à partir de quel jour valent ces heures.' : o.dateFigee(v.des)) : '';
        if (pb) return void refus(champ('des').closest('.datefield').querySelector('.d-txt'), pb);
        const dans2 = change ? C.dater(x0, neuf, v.toujours ? '' : v.des, ['plages', 'pause']) : neuf; if (!dans2.minimum) delete dans2.minimum;
        ouverte.fermer();
        faire(!x0 ? `« ${nom} » est prêt. Pose-le où tu veux.` : `« ${nom} » est changé${change && !v.toujours ? ` à partir du ${jjmm(v.des)}` : ''}.`, () => { const ps = data().payrollSettings = data().payrollSettings || {}; ps.semaineReglee = ps.semaineReglee || auj; ps.horaires = x0 ? (ps.horaires || []).map(y => (y.id === id ? dans2 : y)) : [...(ps.horaires || []), dans2]; });
      } });
  }
  // Retirer un horaire : il ne se propose plus ; les jours où il est posé le gardent.
  async function retirerHoraire(x) {
    const n = (data().timesheets || []).reduce((a, t) => a + Object.values(t.prevu || {}).filter(L => (L || []).includes(x.id)).length, 0), rep = data().employees.filter(e => (e.rythmes || []).some(r => (r.jours || []).some(L => (L || []).includes(x.id)))).length, sert = n > 0 || rep > 0;
    if (sert && !await confirmDialog(`${n ? `Il est posé sur ${pl(n, 'jour')}` : `Il se répète chez ${pl(rep, 'personne')}`} : ces jours le gardent, avec ses heures. Il ne se propose plus.`, 'Retirer cet horaire', false, { titre: `Retirer « ${x.nom} » ?` })) return;
    if (ouverte) ouverte.fermer();
    faire(`« ${x.nom} » est retiré.`, () => { const ps = data().payrollSettings; ps.horaires = sert ? ps.horaires.map(y => (y.id === x.id ? { ...y, retire: true } : y)) : ps.horaires.filter(y => y.id !== x.id); });
  }

  // ---------- valider ----------
  function valider() {
    const L = V.lundi, J = aValider(L), d = data(); if (!J.length) return;
    // Un badge qui manque se règle d'abord, comme dans « La journée ».
    const A = [...new Set(J.map(i => i.slice(0, 7)))].flatMap(ym => { const [y, m] = [Number(ym.slice(0, 4)), Number(ym.slice(5))]; return C.anomaliesPointage(d, y, m, null).filter(a => a.sorte !== 'sansBadge').map(a => ({ ...a, iso: `${ym}-${String(a.jour).padStart(2, '0')}` })); }).find(a => J.includes(a.iso));
    if (A) { const e = salarie(A.employeeId); return void toastUndo(`${e ? prenom(e) : 'Quelqu\'un'} n'a pas badgé sa ${A.sorte === 'entree' ? 'prise de poste' : 'sortie'} ${court(A.iso)} : règle-le d'abord, puis valide.`, () => o.ouvrirJour(A.iso), 'Ouvrir ce jour'); }
    faire(`Semaine validée${dans(L, 6) > C.today() ? ' jusqu\'à aujourd\'hui' : ''}. Tu peux encore corriger jusqu'aux bulletins.`, () => J.forEach(o.validerJour));
  }

  // ---------- partager : une image et une feuille, sans aucun salaire ----------
  const FONDS = { j: '#fff0c4', i: '#e0e4fb', v: '#d6f0e2', g: '#e7ecf1', o: '#fde6d3', r: '#fae0ec', c: '#d7eef3' };
  const caseEcrite = (e, iso) => (la(e.id, iso).code === '-' ? null : blocsDe(e.id, iso).map(b => ({ nom: b.etat === 'absent' || b.etat === 'malade' ? 'Absent' : NOMS_ETAT[b.etat] || b.nom, heures: estLa(b) ? heures(b.plages, hCourt) : '', fond: estLa(b) ? FONDS[b.couleur] || FONDS.g : '#edf0f4' })));
  function image(L) {
    const G = enPoste(L), J = semaineDe(L), k = 2, W = 1180, nomL = 190, col = (W - nomL - 48) / 7, lig = 34, R = G.map(({ e }) => ({ e, c: J.map(iso => caseEcrite(e, iso)) })).map(r => ({ ...r, ht: Math.max(1, ...r.c.map(c => (c ? c.length : 0))) * lig + 12 })), H = 118 + R.reduce((a, r) => a + r.ht, 0) + 34;
    const t = document.createElement('canvas'); t.width = W * k; t.height = H * k; const g = t.getContext('2d'); g.scale(k, k);
    const police = (p, n) => { g.font = `${p} ${n}px Inter, system-ui, sans-serif`; }, coupe = (s, w) => { let x = String(s); while (x.length > 1 && g.measureText(x).width > w) x = x.slice(0, -1); return x === String(s) ? x : `${x.slice(0, -1)}…`; };
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#1b2430'; police(700, 24); g.fillText(coupe(company().name || 'Le planning', W - 48), 24, 40); g.fillStyle = '#5d6976'; police(500, 16); g.fillText(`Planning ${titre(L).charAt(0).toLowerCase()}${titre(L).slice(1)}`, 24, 66);
    let y = 104; g.textAlign = 'center'; police(700, 14); g.fillStyle = '#1b2430'; J.forEach((iso, z) => g.fillText(`${JC[wd(iso)]} ${nJ(iso)}`, 24 + nomL + col * z + col / 2, y - 8));
    R.forEach(r => {
      g.strokeStyle = '#e4e9ef'; g.beginPath(); g.moveTo(24, y); g.lineTo(W - 24, y); g.stroke();
      g.textAlign = 'left'; g.fillStyle = '#1b2430'; police(600, 15); g.fillText(coupe(r.e.name || '', nomL - 14), 24, y + r.ht / 2 + 5); g.textAlign = 'center';
      r.c.forEach((c, z) => { const x = 24 + nomL + col * z;
        if (!c) return;
        if (!c.length) { g.fillStyle = '#8a96a3'; police(500, 13); g.fillText('Repos', x + col / 2, y + r.ht / 2 + 5); return; }
        c.forEach((b, i) => { const yy = y + (r.ht - c.length * lig) / 2 + i * lig; g.fillStyle = b.fond; g.beginPath(); if (g.roundRect) g.roundRect(x + 3, yy, col - 6, lig - 3, 6); else g.rect(x + 3, yy, col - 6, lig - 3); g.fill(); g.fillStyle = '#1b2430'; police(700, 12.5); g.fillText(coupe(b.nom, col - 14), x + col / 2, yy + (b.heures ? 13 : 20)); if (b.heures) { police(500, 11.5); g.fillText(coupe(b.heures, col - 10), x + col / 2, yy + 26); } }); });
      y += r.ht;
    });
    g.textAlign = 'left'; g.fillStyle = '#8a96a3'; police(500, 12); g.fillText('Un changement ? Vois avec ton responsable.', 24, H - 14);
    return t;
  }
  const nomFichier = L => `Planning_${L}`;
  function feuille(L) {
    const G = enPoste(L), J = semaineDe(L);
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${h(titre(L))}</title><style>@page{size:A4 landscape;margin:12mm}body{font-family:Inter,system-ui,sans-serif;color:#1b2430;margin:0;padding:24px;font-size:12px}h1{font-size:20px;margin:0}p{margin:2px 0 14px;color:#5d6976}table{width:100%;border-collapse:collapse;table-layout:fixed}th{font-size:12px;padding:6px 3px}td{border-top:1px solid #dfe5ec;padding:4px 3px;text-align:center;vertical-align:middle}th:first-child,td:first-child{text-align:left;font-weight:600;width:17%}tr{break-inside:avoid}em{display:block;font-style:normal;border-radius:5px;padding:3px 2px;margin:2px 0;line-height:1.3;-webkit-print-color-adjust:exact;print-color-adjust:exact}em b{display:block}i{color:#8a96a3;font-style:normal}</style></head><body><h1>${h(company().name || 'Le planning')}</h1><p>Planning ${h(titre(L).charAt(0).toLowerCase() + titre(L).slice(1))}</p>
      <table><thead><tr><th></th>${J.map(iso => `<th>${JC[wd(iso)]} ${nJ(iso)}</th>`).join('')}</tr></thead><tbody>${G.map(({ e }) => `<tr><td>${h(e.name)}</td>${J.map(iso => { const c = caseEcrite(e, iso); return `<td>${!c ? '' : c.map(b => `<em style="background:${b.fond}"><b>${h(b.nom)}</b>${h(b.heures)}</em>`).join('') || '<i>Repos</i>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></body></html>`;
  }
  function ouvrirPartager() {
    V.pinceau = ''; const L = V.lundi, t = image(L), envoie = tactile() && typeof navigator.share === 'function', copie = !tactile() && !!window.ClipboardItem && !!(navigator.clipboard && navigator.clipboard.write), blob = () => new Promise(r => t.toBlob(r, 'image/png'));
    const telecharger = async () => { const b = await blob(); if (!b) return void toast('L\'image ne s\'est pas faite : réessaie.', true); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${nomFichier(L)}.png`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); if (!envoie) toast('Image enregistrée : envoie-la à ton équipe, par WhatsApp par exemple.'); };
    fenetre(null, () => `<h2>Envoyer le planning à l'équipe</h2><div class="ls-apercu" id="ls-apercu"></div><p class="ls-petit ls-gris">C'est toi qui l'envoies, par WhatsApp par exemple. Aucun salaire n'y apparaît, ni qui est malade.</p><div class="modal-actions"><button type="button" class="btn" data-non>Fermer</button><button type="button" class="btn" data-impr>${lfIc('pages', 15)} Imprimer</button>${copie ? `<button type="button" class="btn" data-copier>${lfIc('copier', 15)} Copier l'image</button>` : ''}<button type="button" class="btn btn-primary" data-image>${lfIc('envoi', 15)} ${envoie ? 'Envoyer l\'image' : 'Enregistrer l\'image'}</button></div>`,
      { classe: 'ls-xl', monte: fen => fen.querySelector('#ls-apercu').appendChild(t), clic: async (b, dd) => {
        if ('impr' in dd) { ouverte.fermer(); o.apercuDocument({ titre: `Planning ${titre(L).charAt(0).toLowerCase()}${titre(L).slice(1)}`, html: feuille(L), fichier: `${nomFichier(L)}.pdf`, imprimer: true }); }
        else if ('copier' in dd) { try { await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob() })]); toast('Image copiée : colle-la dans WhatsApp Web avec Ctrl + V.'); } catch { await telecharger(); } }
        else if ('image' in dd) await telecharger();
      } });
  }

  // ---------- la souris et le doigt ----------
  let tir = null, trait = null, avale = false, yy = 0, defile = 0;
  const sous = ev => { const x = document.elementFromPoint(ev.clientX, ev.clientY), c = x && x.closest('.ls [data-c]'); return c && racine.contains(c) ? c : null; };
  const deCle = c => c.split('|');
  function cliquer(ev) {
    if (avale) { avale = false; return; }
    const t = ev.target, b = t.closest('button'), dd = b ? b.dataset : {}, c = t.closest('[data-c]');
    if (c && !lecture() && V.pinceau) { const [id, iso] = deCle(c.dataset.c), hid = V.pinceau; if (libre(id, iso)) return poser(salarie(id), iso, hid); if (!dd.b) return; V.pinceau = ''; dessiner(); }
    if (dd.b) { const [id, iso, ...r] = deCle(dd.b); return ouvrirBloc(id, iso, r.join('|'), trouver(dd.b) || b); }
    if (c) { const [id, iso] = deCle(c.dataset.c); if (lecture()) return; return ouvrirRepos(id, iso, c); }
    const l = t.closest('[data-l]');
    if (l && !b) { const id = l.dataset.l, B = blocsDe(id, V.jour); if (la(id, V.jour).code === '-' || (lecture() && !B.length)) return; return B.length > 1 ? ouvrirLequel(id, V.jour) : B.length ? ouvrirBloc(id, V.jour, B[0].h, null) : ouvrirRepos(id, V.jour, null); }
    if (!b) return;
    if (dd.modele) return choisirModele(dd.modele);
    if (dd.per) { V.pinceau = ''; dessiner(); return modifierHoraire(dd.per); }
    if (dd.q) { if (doigt()) return ouvrirQui(dd.q, etroit() ? V.jour : V.lundi <= C.today() && dans(V.lundi, 6) >= C.today() ? C.today() : V.lundi); V.pinceau = V.pinceau === dd.q ? '' : dd.q; return dessiner(); }
    if (dd.qui) { const i = dd.qui.lastIndexOf('|'); return ouvrirQui(dd.qui.slice(0, i), dd.qui.slice(i + 1)); }
    // Ouvrir une fenêtre repose l'horaire choisi : il ne reste jamais armé derrière elle.
    const choisi = V.pinceau, reposer = () => { if (V.pinceau) { V.pinceau = ''; dessiner(); } };
    if ('nv' in dd) { reposer(); return ouvrirHoraire(''); }
    if ('mod' in dd) { reposer(); return modifierHoraire(choisi); }
    if ('fin' in dd) return reposer();
    if ('main' in dd) { V.main = V.lundi; return dessiner(); }
    if (dd.rec) return recopier(choixDeRecopie(V.lundi), dd.rec);
    // Une semaine vide derrière une semaine remplie : faire tourner part de celle d'avant.
    if ('tourne' in dd) { V.lundi = dans(V.lundi, -7); dessiner(); return ouvrirRecopier(); }
    if ('reglages' in dd) return o.allerVue('pt-horaires');
    if (dd.j) { V.jour = dd.j; dessiner(); const x = racine.querySelector(`[data-j="${dd.j}"]`); if (x) x.focus({ preventScroll: true }); return; }
    const G = { 'ls-prec': () => aller(-7), 'ls-suiv': () => aller(7), 'ls-cette': () => { V.lundi = lundiDe(C.today()); V.main = ''; dessiner(); }, 'ls-annuler': annuler, 'ls-recopier': ouvrirRecopier, 'ls-partager': ouvrirPartager, 'ls-valider': valider };
    if (G[b.id]) G[b.id]();
  }
  function aller(n) { V.lundi = dans(V.lundi, n); V.main = ''; dessiner(); const b = racine.querySelector(n > 0 ? '#ls-suiv' : '#ls-prec'); if (b) b.focus({ preventScroll: true }); }
  function appuyer(ev) {
    avale = false;
    if (ev.button || ev.pointerType !== 'mouse' || lecture() || ouverte) return;
    const c = ev.target.closest('[data-c]'), q = ev.target.closest('.ls-pu[data-q]'), b = ev.target.closest('[data-b]');
    if (c && V.pinceau) trait = { c, n: 0, vus: new Set(), pris: 0 };
    else if (q) tir = { q: q.dataset.q, x: ev.clientX, y: ev.clientY };
    else if (b) { const [id, iso, ...r] = deCle(b.dataset.b); if (r.join('|')) tir = { de: [id, iso], q: r.join('|'), x: ev.clientX, y: ev.clientY }; }
    if (!trait && !tir) return;
    window.addEventListener('pointermove', bouger); window.addEventListener('pointerup', lacher); window.addEventListener('pointercancel', lacher);
    defile = setInterval(suivreLeBord, 16);
  }
  // Le trait ne pose que dans les cases vides ; les autres ne bougent pas, et leur nombre se dit.
  function teinter(cle) { const [id, iso] = deCle(cle); trait.vus.add(cle); if (!libre(id, iso) || fige(iso)) trait.pris++; else { ajouter(salarie(id), iso, V.pinceau); K.set(cle, C.caseDuJour(data(), salarie(id), iso)); const c = racine.querySelector(`[data-c="${CSS.escape(cle)}"]`); if (c) c.outerHTML = cellule(salarie(id), iso); } }
  function bouger(ev) {
    yy = ev.clientY;
    if (trait) { const c = sous(ev); if ((c && c.dataset.c !== trait.c.dataset.c) || trait.n) { if (!trait.n) { trait.avant = photo(); trait.n = 1; teinter(trait.c.dataset.c); } if (c && !trait.vus.has(c.dataset.c)) teinter(c.dataset.c); } return; }
    if (!tir) return;
    if (!tir.f && Math.hypot(ev.clientX - tir.x, ev.clientY - tir.y) > 6) {
      const x = tir.q === '*' ? { couleur: 'j' } : ho(tir.q, V.lundi); tir.f = document.createElement('div'); tir.f.className = `ls ls-fant k-${x.couleur}`; tir.f.textContent = nomH(tir.q, V.lundi); document.body.append(tir.f); document.body.classList.add('ls-tire');
    }
    if (!tir.f) return;
    tir.f.style.left = `${ev.clientX}px`; tir.f.style.top = `${ev.clientY}px`;
    racine.querySelectorAll('.ls-cel.vise').forEach(x => x.classList.remove('vise')); tir.c = sous(ev); if (tir.c) tir.c.classList.add('vise');
  }
  function lacher(ev) {
    clearInterval(defile); window.removeEventListener('pointermove', bouger); window.removeEventListener('pointerup', lacher); window.removeEventListener('pointercancel', lacher);
    const p = trait, t = tir; trait = null; tir = null; document.body.classList.remove('ls-tire');
    if (p) {
      if (!p.n) return; avale = true; setTimeout(() => { avale = false; }, 60);
      const n = p.vus.size - p.pris, dit = p.pris ? ` ${pl(p.pris, 'case déjà prise n\'a', 'cases déjà prises n\'ont')} pas bougé.` : '';
      if (n) retenir(`« ${nomH(V.pinceau, V.lundi)} » posé sur ${pl(n, 'case')}.${dit}`, p.avant); else toast(dit.trim(), 'info');
      return;
    }
    if (!t || !t.f) return;
    t.f.remove(); racine.querySelectorAll('.ls-cel.vise').forEach(x => x.classList.remove('vise')); avale = true; setTimeout(() => { avale = false; }, 60);
    if (!t.c || ev.type === 'pointercancel') return;
    const cle = t.c.dataset.c, [id, iso] = deCle(cle), e = salarie(id), ancre = t.c;
    if (!t.de) return libre(id, iso) ? poser(e, iso, t.q) : o.peutPointerLe(iso) && ouvrirPlein(id, iso, t.q, ancre);
    const [id0, iso0] = t.de; if (id0 === id && iso0 === iso) return;
    if (!o.peutPointerLe(iso0) || !o.peutPointerLe(iso)) return;
    const b = la(id0, iso0).blocs.find(x => x.h === t.q);
    if (!b || ENTIER.includes(b.etat)) return void toast('Une absence ne se déplace pas. Clique dessus pour la changer.', 'info');
    if (!libre(id, iso)) return ouvrirPlein(id, iso, t.q, ancre, t.de);
    faire(`« ${b.nom} » déplacé : ${prenom(e)}, ${court(iso)}.`, () => { retirer(salarie(id0), iso0, t.q); ajouter(e, iso, t.q); });
  }
  // En glissant vers le bord, la page suit.
  function suivreLeBord() {
    if (!(tir && tir.f) && !(trait && trait.n)) return;
    const v = document.getElementById('view'), x = v && v.scrollHeight > v.clientHeight + 1 && getComputedStyle(v).overflowY !== 'visible' ? v : document.scrollingElement, haut = racine.querySelector('.ls-hor'), h0 = haut ? haut.getBoundingClientRect().bottom + 40 : 80;
    if (yy > window.innerHeight - 64) x.scrollTop += 12; else if (yy < h0 && yy > h0 - 60 && !(tir && !tir.de)) x.scrollTop -= 12;
  }
  function brancher() {
    racine.addEventListener('click', cliquer);
    racine.addEventListener('pointerdown', appuyer);
    racine.addEventListener('selectstart', ev => { if (tir || trait) ev.preventDefault(); });
    racine.addEventListener('dragstart', ev => ev.preventDefault());
    racine.addEventListener('input', ev => { if (ev.target.id !== 'ls-cherche') return; V.cherche = ev.target.value; const p = ev.target.selectionStart; dessiner(); const z = racine.querySelector('#ls-cherche'); if (z) { z.focus(); z.setSelectionRange(p, p); } });
    let large = etroit(); const r = racine;
    if (window.ResizeObserver) new ResizeObserver(() => { if (!r.isConnected) return; if (large !== etroit()) { large = etroit(); if (!tir && !trait) dessiner(); } else mesurer(); }).observe(r);
  }
  // Ctrl + Z annule, tant qu'aucune fenêtre n'est ouverte et qu'on n'écrit pas dans une case.
  document.addEventListener('keydown', ev => {
    if (!racine || !racine.isConnected || !racine.offsetParent || ouverte) return;
    if (ev.key === 'Escape' && V.pinceau) { ev.preventDefault(); V.pinceau = ''; dessiner(); return; }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !(ev.target.closest && ev.target.closest('input, textarea, select'))) { ev.preventDefault(); if (ev.shiftKey) refaire(); else annuler(); }
  });
  return { dessiner };
};
