  // ---------- LA SEMAINE (1.390.457 ; docs/paie.md « La semaine ») ----------
  // Qui doit faire quoi, jour par jour. Quatre réponses, de la plus précise à la plus générale : ce qui est posé pour cette personne ce
  // jour-là (`timesheets[].prevu`), son rythme (`employees[].rythmes`), l'horaire de son équipe, celui de l'entreprise. Tout ce qui lit
  // une journée passe par `prevuDuJour` : le pointage, la pointeuse, les heures de nuit, les heures payées, et l'écran de la semaine.
  // Un HORAIRE (`payrollSettings.horaires`) : { id, nom, plages: [['11:00', '15:00'], …], pause (minutes pas comptées), couleur,
  // minimum }. Changé, il garde ses anciennes heures pour les jours d'avant (`avant`). Avec `du` et `au`, il ne vaut que pour une
  // période (Ramadan, la séance unique) ; avec `remplace`, il y prend d'office la place d'un autre.
  const TEINTES_HORAIRE = ['v', 'j', 'i', 'o', 'r', 'c', 'g'];
  // Ce qui valait un jour passé : la version la plus proche dont le dernier jour n'est pas avant lui.
  const valableLe = (L, iso) => (Array.isArray(L) ? L : []).filter(v => v && v.jusqua && iso <= v.jusqua).sort((a, b) => a.jusqua.localeCompare(b.jusqua))[0] || null;
  // Des heures écrites, en minutes depuis minuit du jour où l'on commence : ce qui finit avant de commencer finit le lendemain (8:00 –
  // 8:00, une garde de 24 heures), et le second moment vient après le premier.
  function plagesDe(L) {
    let fin = null;
    return (Array.isArray(L) ? L : []).map(p => {
      let a = minutesDe(p && p[0]), b = minutesDe(p && p[1]);
      if (a == null || b == null) return null;
      if (b <= a) b += 1440;
      if (fin != null && a < fin) { a += 1440; b += 1440; }
      fin = b;
      return [a, b];
    }).filter(Boolean);
  }
  const horairesDe = s => (Array.isArray(s && s.horaires) ? s.horaires : []).filter(x => x && x.id);
  // Une chose datée (un horaire, une équipe) qui change à partir d'un jour : elle garde ce qu'elle valait la veille. `des` vide : elle
  // valait ça depuis toujours (une erreur corrigée), rien ne se garde.
  function dater(ancien, neuf, des, champs) {
    const out = { ...neuf }, lire = x => Object.fromEntries(champs.map(k => [k, x[k]])), signe = x => JSON.stringify(champs.map(k => x[k] ?? null));
    delete out.avant;
    if (!ancien || !des) return out;
    const veille = ajouterJoursIso(des, -1), H = (Array.isArray(ancien.avant) ? ancien.avant : []).filter(v => v && v.jusqua && v.jusqua < veille), v = valableLe(ancien.avant, veille) || ancien;
    if (signe(v) !== signe(neuf)) H.push({ jusqua: veille, ...lire(v) });
    if (H.length) out.avant = H;
    return out;
  }
  // Changer quelqu'un d'équipe à partir d'un jour (`equipesDatees`, comme un salaire). La toute première équipe vaut depuis toujours :
  // rien n'était dit avant elle. `equipe`, pas `id` : la fusion de deux postes reconnaît un élément d'une liste à son `id`.
  function changerEquipe(employee, id, des) {
    const neuf = id || '', avant = employee.equipeId || '', H = (Array.isArray(employee.equipesDatees) ? employee.equipesDatees : []).filter(x => x && x.des).sort((a, b) => a.des.localeCompare(b.des));
    if (neuf === avant) return employee;
    const reste = des ? H.filter(x => x.des < des) : [], refait = H.find(x => x.des === des);
    const veille = reste.length ? reste[reste.length - 1].equipe : refait ? refait.avant : H.length ? H[0].avant : avant;
    if (des && neuf !== veille && (veille || H.length)) reste.push({ des, equipe: neuf, avant: veille });
    if (reste.length) employee.equipesDatees = reste; else delete employee.equipesDatees;
    if (neuf) employee.equipeId = neuf; else delete employee.equipeId;
    return employee;
  }
  // Les équipes d'aujourd'hui. Une équipe supprimée reste rangée (`retiree`) tant qu'un jour se lit avec elle : effacée pour de bon, ses
  // nuits du mois redevenaient des journées de l'entreprise.
  const equipesDe = s => (Array.isArray(s && s.equipes) ? s.equipes : []).filter(q => q && !q.retiree);
  // Supprimer une équipe à partir d'un jour : les siens suivent alors les jours de l'entreprise. `des` vide : elle n'aurait jamais dû
  // exister, et personne ne garde un jour avec elle.
  function retirerEquipe(data, id, des) {
    const ps = data.payrollSettings = data.payrollSettings || {}, E = data.employees || [];
    E.forEach(e => {
      if (des) { if (e.equipeId === id) changerEquipe(e, '', des); return; }
      const H = (Array.isArray(e.equipesDatees) ? e.equipesDatees : []).filter(x => x && x.des).sort((a, b) => a.des.localeCompare(b.des)), sans = x => (x === id ? '' : x || '');
      if (e.equipeId !== id && !H.some(x => x.equipe === id || x.avant === id)) return;
      let veille = H.length ? sans(H[0].avant) : '';
      const reste = [];
      H.forEach(x => { const equipe = sans(x.equipe); if (equipe !== veille) reste.push({ des: x.des, equipe, avant: veille }); veille = equipe; });
      if (reste.length) e.equipesDatees = reste; else delete e.equipesDatees;
      if (e.equipeId === id) delete e.equipeId;
    });
    const h = `eq:${id}`, garde = E.some(e => (e.equipesDatees || []).some(x => x.equipe === id || x.avant === id) || (e.rythmes || []).some(r => (r.jours || []).some(L => (L || []).includes(h))))
      || (data.timesheets || []).some(t => Object.values(t.prevu || {}).some(L => (L || []).includes(h)));
    ps.equipes = (ps.equipes || []).flatMap(q => (q.id !== id ? [q] : garde ? [{ ...q, retiree: true }] : []));
  }
  // Les jours de travail de l'entreprise, pour ceux qui n'ont pas d'équipe : à partir d'un jour, ou depuis toujours (`des` vide).
  // `auPlanning` : ils changent chaque semaine, on les pose dans « La semaine ».
  function poserJoursEntreprise(data, jours, des) {
    const ps = data.payrollSettings = data.payrollSettings || {}, s = baremesPaie(ps), neuf = { offDays: jours.offDays || s.offDays, auPlanning: jours.auPlanning === undefined ? !!s.auPlanning : !!jours.auPlanning };
    const { avant, ...reste } = dater({ offDays: s.offDays, auPlanning: !!s.auPlanning, avant: s.joursAvant }, neuf, des, ['offDays', 'auPlanning']);
    Object.assign(ps, reste);
    if (avant) ps.joursAvant = avant; else delete ps.joursAvant;
  }
  // Le pointage a déjà servi : une journée ou un mois validés, un bulletin. Avant, on règle encore ; après, un changement se date.
  const pointageAServi = data => (data.payslips || []).length > 0 || (data.joursValides || []).some(x => x && !x.rouvertLe) || (data.pointageVersions || []).length > 0;
  // UN horaire, un jour donné : ses heures de ce jour-là, ou celles de la période qui prend sa place. `eq:…` : l'horaire d'une équipe ;
  // `ent` : celui de l'entreprise, dont on ne connaît pas les heures. Un horaire retiré se lit encore dans les jours qui le portent.
  function horaireLe(s, id, iso) {
    const cle = String(id), H = horairesDe(s), Q = Array.isArray(s && s.equipes) ? s.equipes : [], k = cle.startsWith('eq:') ? Q.findIndex(q => q && `eq:${q.id}` === cle) : -1;
    const per = H.find(x => x.remplace === cle && x.du && x.au && x.du <= iso && iso <= x.au), soi = H.find(x => x.id === cle), x = per || soi, q = k >= 0 ? Q[k] : null;
    let nom = 'Horaire retiré', couleur = 'g', L = [], pause = 0, pauseInconnue = false;
    if (x) { const v = valableLe(x.avant, iso) || x; nom = x.nom || 'Horaire'; couleur = x.couleur || 'g'; L = v.plages; pause = Math.max(0, Number(v.pause) || 0); }
    else if (q) { const v = valableLe(q.avant, iso) || q; nom = q.nom || 'Équipe'; couleur = q.couleur || TEINTES_HORAIRE[k % TEINTES_HORAIRE.length]; pause = Math.max(0, Number(v.pause) || 0); if (v.debut && v.fin) { L = [[v.debut, v.fin]]; pauseInconnue = v.pause == null; } }
    else if (cle === 'ent') nom = 'Journée';
    const plages = plagesDe(L), brut = plages.reduce((a, [d, f]) => a + f - d, 0), minimum = Number((soi || q || x || {}).minimum) || 0;
    return { h: cle, nom, couleur, plages, pause, minutes: plages.length ? Math.max(0, brut - pause) : null, minimum, ...(pauseInconnue ? { pauseInconnue } : {}), ...(per ? { periode: per.id } : {}) };
  }
  // Ce qu'un horaire se paie, en minutes, à qui est payé à l'heure. Une équipe dont personne n'a dit la pause (`pauseInconnue`) ne compte
  // jamais plus qu'une journée moyenne : 8:00 – 17:00 cache sans doute une heure de déjeuner.
  function minutesPayees(s, employee, iso, b) {
    const moyenne = heuresDUnJour(s, employee, iso) * 60;
    return b.pauseInconnue && moyenne > 0 ? Math.min(b.minutes, moyenne) : b.minutes;
  }
  // Les heures prévues d'un jour pour ce salarié, telles qu'elles se paient : ses horaires, sinon une journée moyenne.
  function heuresPrevuesLe(data, employee, iso) {
    const s = baremesPaie((data && data.payrollSettings) || {}), B = prevuDuJour(data, employee, iso, s).blocs;
    return B.length && B.every(b => b.minutes != null) ? round3(B.reduce((a, b) => a + minutesPayees(s, employee, iso, b), 0) / 60) : heuresDUnJour(s, employee, iso);
  }
  const rythmesDe = e => (e && Array.isArray(e.rythmes) ? e.rythmes : []).filter(r => r && r.des).sort((a, b) => a.des.localeCompare(b.des));
  // Son rythme ce jour-là : le dernier commencé, relu en boucle depuis son premier jour (une semaine, trois semaines qui tournent, un
  // jour de garde sur trois). `null` : aucun, ou arrêté (`jours` vide).
  function rythmeLe(employee, iso) {
    const r = rythmesDe(employee).filter(x => x.des <= iso).pop();
    return r && Array.isArray(r.jours) && r.jours.length ? r.jours[joursEntre(r.des, iso) % r.jours.length] || [] : null;
  }
  // Ce que cette personne doit faire ce jour-là : { source, blocs }. Aucun bloc : repos. `aPoser` : son équipe (ou l'entreprise) pose ses
  // jours dans la semaine (`auPlanning`), et rien n'y est encore pour lui.
  function prevuDuJour(data, employee, iso, s0, t0) {
    const s = s0 || baremesPaie((data && data.payrollSettings) || {}), t = t0 === undefined ? pointageEnregistre(data, employee.id, Number(iso.slice(0, 4)), Number(iso.slice(5, 7))) : t0;
    const debut = b => (b.plages.length ? b.plages[0][0] : 9999), blocs = L => L.map(id => horaireLe(s, id, iso)).sort((a, b) => debut(a) - debut(b));
    const pose = t && t.prevu ? t.prevu[String(Number(iso.slice(8, 10)))] : null;
    if (Array.isArray(pose)) return { source: 'pose', blocs: blocs(pose) };
    const r = rythmeLe(employee, iso);
    if (r) return { source: 'rythme', blocs: blocs(r) };
    const q = equipeDe(s, employee, iso);
    if ((q || entrepriseLe(s, iso)).auPlanning) return { source: 'aPoser', blocs: [] };
    const travaille = !joursReposDe(s, employee, iso).includes(new Date(iso + 'T00:00:00Z').getUTCDay());
    return { source: q ? 'equipe' : 'entreprise', blocs: travaille ? blocs([q && q.debut && q.fin ? `eq:${q.id}` : 'ent']) : [] };
  }
  // Les moments attendus d'un jour, à la suite : ce que la pointeuse compare à ses passages.
  const attendusLe = (data, employee, iso, s, t) => prevuDuJour(data, employee, iso, s, t).blocs.flatMap(b => b.plages).sort((a, b) => a[0] - b[0]);
  // Où finit la journée de la veille et où commence celle-ci, en minutes après minuit : au milieu du repos entre les deux. Après une
  // soirée suivie d'un repos, ce qui se badge jusqu'à six heures après la fin est encore à elle. Sans horaire connu, à minuit.
  function coupeEntre(veille, jour) {
    const fin = veille.length ? Math.max(...veille.map(p => p[1])) - 1440 : null, debut = jour.length ? jour[0][0] : null;
    if (debut == null) return fin == null ? 0 : Math.max(0, fin + 360);
    const tot = debut < 180 ? -120 : 0;
    return fin == null ? tot : Math.max(tot, Math.round((fin + debut) / 2));
  }

  // CE QUI S'EST PASSÉ, quand ce n'est pas ce qui était prévu : `faits[jour][horaire]` = { absent: true } ou { de, a }, les heures faites.
  // Le moins d'un tour de cadran entre deux heures : 18:45 pour 18:30, un quart d'heure ; 1:00 pour 23:00, deux heures.
  const ecartHeures = (mn, ref) => ((mn - ref + 720) % 1440 + 1440) % 1440 - 720;
  function ecartDuBloc(b, f) {
    const P = b.plages, d = minutesDe(f && f.de), a = minutesDe(f && f.a);
    if (!P.length) return { retard: 0, tot: 0, plus: 0 };
    const x = d == null ? 0 : ecartHeures(d, P[0][0]), y = a == null ? 0 : ecartHeures(a, P[P.length - 1][1]);
    return { retard: Math.max(0, x), tot: Math.max(0, -y), plus: Math.max(0, -x) + Math.max(0, y) };
  }
  // Ce que les heures notées d'un jour changent, tous horaires ensemble. `absents` : combien d'horaires il n'a pas faits.
  function ecartsDuJour(blocs, F) {
    return blocs.reduce((r, b) => {
      const f = F && F[b.h]; if (!f) return r;
      if (f.absent) return { ...r, absents: r.absents + 1 };
      const e = ecartDuBloc(b, f);
      return { ...r, retard: r.retard + e.retard, tot: r.tot + e.tot, plus: r.plus + e.plus };
    }, { retard: 0, tot: 0, plus: 0, absents: 0 });
  }
  const faitsDuJour = (t, jour) => (t && t.faits && t.faits[String(jour)]) || null;
  // Un choix posé ailleurs pour le jour entier (« La journée », la grille) remplace les heures notées horaire par horaire.
  function oublierFaits(t, jour, garderAbsents) {
    const F = faitsDuJour(t, jour); if (!F) return;
    const reste = garderAbsents ? Object.fromEntries(Object.entries(F).filter(([, f]) => f && f.absent)) : {};
    if (Object.keys(reste).length) t.faits[String(jour)] = reste; else delete t.faits[String(jour)];
    if (!Object.keys(t.faits).length) delete t.faits;
  }
  // Un pointage qui ne porte que des horaires posés d'avance n'est pas un mois pointé : rien n'y est encore arrivé.
  const PREVU_SEUL = new Set(['id', 'employeeId', 'year', 'month', 'prevu']);
  const planSeul = t => !!(t && t.prevu) && !Object.keys(t).some(k => !PREVU_SEUL.has(k) && t[k] && (typeof t[k] !== 'object' || Object.keys(t[k]).length > 0));
  const pointageFait = (data, employeeId, year, month) => { const t = pointageEnregistre(data, employeeId, year, month); return t && !planSeul(t) ? t : null; };

  const memesHoraires = (A, B) => A.length === B.length && A.every(x => B.includes(x));
  const horsContrat = (employee, iso) => !!((employee.hireDate && iso < employee.hireDate) || (employee.endDate && iso > employee.endDate));
  const partsDuJour = iso => [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10))];
  // Poser ce qu'il fait un jour : une liste d'horaires, vide pour un repos, `null` pour reprendre son rythme ou l'horaire de son équipe.
  // Seul ce qui diffère se garde. Un jour férié travaillé, si : sans rien de posé, il se lirait « férié ».
  function poserPrevu(data, employee, iso, ids) {
    if (!employee || horsContrat(employee, iso)) return false;
    const [y, m, n] = partsDuJour(iso), d = String(n), s = baremesPaie((data && data.payrollSettings) || {}), L = ids == null ? null : [...new Set(ids.map(String))];
    const nu = prevuDuJour(data, employee, iso, s, null).blocs.map(b => b.h), rien = L == null || (memesHoraires(L, nu) && !(L.length && ferieDu(s, iso)));
    let t = pointageEnregistre(data, employee.id, y, m);
    if (!t) {
      if (rien) return true;
      if (!Array.isArray(data.timesheets)) data.timesheets = [];
      t = { id: idPointage(employee.id, y, m), employeeId: employee.id, year: y, month: m, jours: {}, hs: {}, prevu: {} };
      data.timesheets.push(t);
    }
    if (rien) { if (t.prevu) delete t.prevu[d]; } else (t.prevu = t.prevu || {})[d] = L;
    // Ce qui était noté ce jour-là suit : plus rien de prévu, plus rien à noter ; un horaire parti emporte ses heures.
    const prevus = prevuDuJour(data, employee, iso, s, t).blocs.map(b => b.h), F = faitsDuJour(t, n);
    if (!prevus.length) {
      if (t.retards && t.retards[d]) poserRetard(data, employee, y, m, n, 0);
      if (t.hsJours && t.hsJours[d]) poserHeuresSupDuJour(data, employee, y, m, n, 0, 0);
      ['jours', 'heures', 'motifs'].forEach(k => { if (t[k]) delete t[k][d]; });
      if (t.motifs && !Object.keys(t.motifs).length) delete t.motifs;
      oublierFaits(t, n);
    } else if (F && Object.keys(F).some(h => !prevus.includes(h))) poserLesFaits(data, employee, iso, Object.fromEntries(Object.entries(F).filter(([h]) => prevus.includes(h))));
    else if (!F && t.jours && (t.jours[d] === 'R' || t.jours[d] === 'P')) poserPointage(data, employee, y, m, n, 'P');
    return true;
  }
  // Noter ce qui s'est passé pour UN horaire d'un jour : { absent: true }, { de, a } (ses heures), ou `null` : comme prévu. Le reste suit
  // par les mêmes portes que « La journée » : absent partout, le jour est « absent » ; à un seul de ses deux services, une demi-journée ;
  // le retard se note, les heures en plus se paient à la majoration réglée (la première, ou celle déjà notée ce jour-là).
  function poserFait(data, employee, iso, h, fait) {
    if (!employee || horsContrat(employee, iso) || !prevuDuJour(data, employee, iso).blocs.some(b => b.h === String(h))) return false;
    const [y, m, n] = partsDuJour(iso), F = { ...(faitsDuJour(pointageEnregistre(data, employee.id, y, m), n) || {}) };
    if (fait && fait.absent) F[h] = { absent: true };
    else if (fait && (fait.de || fait.a)) F[h] = { ...(fait.de ? { de: fait.de } : {}), ...(fait.a ? { a: fait.a } : {}) };
    else delete F[h];
    return poserLesFaits(data, employee, iso, F);
  }
  function poserLesFaits(data, employee, iso, F) {
    const [y, m, n] = partsDuJour(iso), s = baremesPaie((data && data.payrollSettings) || {}), blocs = prevuDuJour(data, employee, iso, s).blocs, e = ecartsDuJour(blocs, F);
    if (!poserPointage(data, employee, y, m, n, !e.absents ? 'P' : e.absents >= blocs.length ? 'A' : 'D')) return false;
    poserRetard(data, employee, y, m, n, e.retard);
    const maj = (heuresSupDuJour(data, employee, y, m, n) || {}).majoration || majorationsHs(s)[0] || 0;
    poserHeuresSupDuJour(data, employee, y, m, n, maj, maj ? e.plus / 60 : 0);
    const t = pointageEnregistre(data, employee.id, y, m);
    if (t) { if (Object.keys(F).length) (t.faits = t.faits || {})[String(n)] = F; else oublierFaits(t, n); }
    return true;
  }

  // UNE CASE DE LA SEMAINE, telle que l'écran la montre : ses horaires, ce qui s'est passé pour chacun, et le temps fait en minutes.
  // `etat` d'un horaire : absent, conge, malade, ferie, demi (une demi-journée d'absence notée sans dire laquelle), ou rien.
  function caseDuJour(data, employee, iso, p0) {
    const [y, m, n] = partsDuJour(iso), s = baremesPaie((data && data.payrollSettings) || {}), t = pointageEnregistre(data, employee.id, y, m), j = (p0 || pointageDuMois(data, employee, y, m)).jours[n - 1];
    if (!j || j.code === '-') return { iso, code: '-', repos: true, source: '', blocs: [], faites: 0, retard: 0, plus: 0, tot: 0, badge: null, hs: null };
    const pv = prevuDuJour(data, employee, iso, s, t), F = faitsDuJour(t, n) || {}, badge = j.badge ? journeeBadges(data, employee, iso) : null, hs = heuresSupDuJour(data, employee, y, m, n);
    const jour = { A: 'absent', C: 'conge', M: 'malade', F: 'ferie' }[j.code] || '', la = pv.blocs.filter(b => !(F[b.h] && F[b.h].absent)), notees = Object.values(F).some(f => f && (f.de || f.a));
    // Autant de moments badgés que de moments attendus : chacun se lit en face du sien.
    const rangs = pv.blocs.reduce((a, b) => a + b.plages.length, 0), suivis = !!badge && !notees && rangs > 0 && badge.plages.length === rangs, r = { retard: 0, plus: 0, tot: 0 };
    let k = 0;
    const blocs = pv.blocs.map(b => {
      const P = b.plages, nP = P.length, f = F[b.h] || {}, rang = k; k += nP;
      const etat = jour || (f.absent ? 'absent' : j.code === 'D' && !j.manque && b === la[la.length - 1] ? 'demi' : '');
      const x = { ...b, etat, de: nP ? heureDe(P[0][0]) : '', a: nP ? heureDe(P[nP - 1][1]) : '', retard: 0, plus: 0, tot: 0, faites: 0 };
      if (etat && etat !== 'demi') return x;
      let e = { retard: 0, plus: 0, tot: 0 };
      if (suivis) { const B = badge.plages; e = ecartDuBloc(b, { de: heureDe(B[rang][0] + 1440), a: heureDe(B[rang + nP - 1][1]) }); x.de = heureDe(B[rang][0] + 1440); x.a = heureDe(B[rang + nP - 1][1]); }
      else if (f.de || f.a) { e = ecartDuBloc(b, f); x.de = f.de || x.de; x.a = f.a || x.a; }
      else if (!badge && !notees) {
        if (j.retard && b === la[0]) { e.retard = j.retard; if (nP) x.de = heureDe(P[0][0] + j.retard); }
        if (hs && b === la[la.length - 1]) { e.plus = Math.round(hs.heures * 60); if (nP) x.a = heureDe(P[nP - 1][1] + e.plus); }
      }
      Object.keys(r).forEach(c => { r[c] += e[c]; });
      const plein = b.minutes == null ? Math.round(heuresDUnJour(s, employee, iso) * 60 / pv.blocs.length) : payeAuTemps(employee) ? minutesPayees(s, employee, iso, b) : b.minutes;
      return Object.assign(x, e, { faites: Math.max(0, Math.round((etat === 'demi' ? plein / 2 : plein) - e.retard - e.tot + e.plus)) });
    });
    const tapees = t && t.heures && t.heures[String(n)] !== undefined ? Math.round((Number(t.heures[String(n)]) || 0) * 60) : null, venu = j.code === 'P' && !pv.blocs.length;
    const faites = jour ? 0 : tapees != null ? tapees : badge && !notees && badge.travaille != null ? badge.travaille
      : venu ? Math.round((hs ? hs.heures : heuresDUnJour(s, employee, iso)) * 60) : blocs.reduce((a, b) => a + b.faites, 0);
    return { iso, code: j.code, repos: j.repos, source: pv.source, blocs, faites, ...r, retard: r.retard || j.retard || 0, badge, hs, ...(venu ? { venu: true } : {}), ...(j.ferie ? { ferie: j.ferie } : {}) };
  }

  // RECOPIER. Un horaire de période (Ramadan) ne se recopie pas hors de sa période, un horaire retiré non plus.
  const seRecopie = (s, id, iso) => { const x = horairesDe(s).find(z => z.id === id); return !x || (!x.retire && !(x.du && x.au && !x.remplace && (iso < x.du || iso > x.au))); };
  const identifiants = blocs => blocs.map(b => b.h);
  // Ce qui, un jour, ne se remplace pas : un congé, une maladie (saisis d'avance ou posés sur le jour).
  const occupeLe = (data, employee, iso) => { const [y, m, n] = partsDuJour(iso), t = pointageEnregistre(data, employee.id, y, m), c = t && t.jours && t.jours[String(n)];
    return c === 'C' || c === 'M' || (data.leaves || []).some(l => l.employeeId === employee.id && congeRetenu(l) && l.from <= iso && iso <= l.to); };
  // Les horaires de la semaine du lundi `du`, reposés sur celle du lundi `vers`. `opts` : { aujourdhui, fige(iso), sec }. Ne bougent
  // pas : une journée validée, un congé, un jour passé déjà rempli, un jour férié (il reste férié, et se dit). `sec` : compter sans
  // écrire, pour dire avant ce qui serait remplacé.
  function recopierSemaine(data, gens, du, vers, opts) {
    const { aujourdhui = '', fige = () => false, sec = false } = opts || {}, s = baremesPaie((data && data.payrollSettings) || {}), r = { poses: 0, remplace: 0, feries: [] };
    gens.forEach(e => {
      const sources = [0, 1, 2, 3, 4, 5, 6].map(z => identifiants(prevuDuJour(data, e, ajouterJoursIso(du, z), s).blocs));
      sources.forEach((L0, z) => {
        const iso = ajouterJoursIso(vers, z), av = prevuDuJour(data, e, iso, s), L = L0.filter(h => seRecopie(s, h, iso));
        if (horsContrat(e, iso) || fige(iso) || occupeLe(data, e, iso) || (iso <= aujourdhui && av.source !== 'aPoser')) return;
        if (memesHoraires(L, identifiants(av.blocs))) return;
        if (ferieDu(s, iso) && av.source !== 'pose') { if (L.length && !r.feries.includes(iso)) r.feries.push(iso); return; }
        if ((av.source === 'pose' || av.source === 'rythme') && av.blocs.length) r.remplace++;
        r.poses++;
        if (!sec) poserPrevu(data, e, iso, L);
      });
    });
    r.feries.sort();
    return r;
  }
  // Poser un rythme à partir d'un jour : `cycles` (id → la liste des jours, relue en boucle ; vide : le rythme s'arrête). Il remplace ce
  // qui était posé jour par jour ensuite, et le dit (`remplace`). S'il redonne exactement l'horaire de son équipe, rien ne se garde :
  // l'équipe pourra changer sans lui.
  function poserRythme(data, gens, des, cycles, opts) {
    const { fige = () => false, sec = false } = opts || {}, s = baremesPaie((data && data.payrollSettings) || {}), r = { poses: 0, remplace: 0, repete: 0 };
    gens.forEach(e => {
      const jours = cycles[e.id]; if (!Array.isArray(jours)) return;
      const n = jours.length, nu = { ...e, rythmes: [] }, normal = iso => identifiants(prevuDuJour(data, nu, iso, s, null).blocs);
      const pareil = n === 7 && jours.every((L, z) => memesHoraires(L, normal(ajouterJoursIso(des, z)))), voulu = iso => (n && !pareil ? jours[joursEntre(des, iso) % n] : normal(iso));
      (data.timesheets || []).filter(t => t.employeeId === e.id && t.prevu).forEach(t => Object.keys(t.prevu).forEach(d => {
        const iso = `${t.year}-${String(t.month).padStart(2, '0')}-${d.padStart(2, '0')}`;
        if (iso < des || fige(iso) || ferieDu(s, iso)) return;   // un férié où il vient reste posé
        if ((t.prevu[d] || []).length && !memesHoraires(t.prevu[d], voulu(iso))) r.remplace++;
        if (!sec) delete t.prevu[d];
      }));
      const H = rythmesDe(e), avant = H.filter(x => x.des < des), suite = H.filter(x => x.des >= des), actif = avant.length > 0 && avant[avant.length - 1].jours.length > 0;
      if (actif || suite.some(x => x.jours.length)) r.repete++;
      r.poses++;
      if (sec) return;
      if (n && !pareil) avant.push({ des, jours }); else if (actif) avant.push({ des, jours: [] });
      if (avant.length) e.rythmes = avant; else delete e.rythmes;
    });
    return r;
  }
  // « Cette semaine, sur toutes les suivantes » : la semaine de chacun, relue chaque semaine.
  const cyclesDeLaSemaine = (data, gens, du) => { const s = baremesPaie((data && data.payrollSettings) || {});
    return Object.fromEntries(gens.map(e => [e.id, [0, 1, 2, 3, 4, 5, 6].map(z => identifiants(prevuDuJour(data, e, ajouterJoursIso(du, z), s).blocs).filter(h => { const x = horairesDe(s).find(y => y.id === h); return !x || (!x.retire && (!x.du || !!x.remplace)); }))])); };
  // Les équipes qui TOURNENT : dans cette semaine, des horaires qui se suivent (la fin de l'un est le début d'un autre), chacun tenu la
  // semaine entière par quelqu'un. Rend l'ordre (matin, après-midi, nuit) et le cycle de chacun à partir du lundi d'après : l'horaire
  // suivant chaque lundi. `null` : rien ne tourne ici.
  function equipesQuiTournent(data, gens, du) {
    const s = baremesPaie((data && data.payrollSettings) || {}), semaine = cyclesDeLaSemaine(data, gens, du), tenu = {};
    gens.forEach(e => { const u = [...new Set(semaine[e.id].flat())]; if (u.length === 1 && u[0] !== 'ent') tenu[e.id] = u[0]; });
    const bouts = [...new Set(Object.values(tenu))].map(id => horaireLe(s, id, du)).filter(b => b.plages.length === 1 && b.minutes != null).map(b => ({ b, d: b.plages[0][0] % 1440, f: b.plages[0][1] % 1440 }));
    const proche = (x, y) => Math.abs(ecartHeures(x, y)) <= 60;
    const suite = bouts.filter(x => bouts.some(z => z !== x && (proche(z.f, x.d) || proche(x.f, z.d)))).sort((x, y) => x.d - y.d);
    if (suite.length < 2) return null;
    const ordre = suite.map(x => x.b.h), n = ordre.length;
    return { ordre, noms: suite.map(x => x.b.nom), cycles: Object.fromEntries(gens.map(e => { const k = ordre.indexOf(tenu[e.id]);
      return [e.id, k < 0 ? semaine[e.id] : Array.from({ length: n }, (_, w) => semaine[e.id].map(L => L.map(h => (h === ordre[k] ? ordre[(k + w + 1) % n] : h)))).flat()]; })) };
  }
  // Un RYTHME qui ne suit pas la semaine : un jour de garde et deux de repos, quatre jours et deux de repos. Il se lit sur ce qui est posé
  // (cette semaine, et la précédente si elle l'est) quand au moins deux tours y tiennent, le même pour tous. Rend le cycle de chacun à
  // partir du lundi d'après.
  function rythmeLu(data, gens, du) {
    const s = baremesPaie((data && data.payrollSettings) || {}), suite = ajouterJoursIso(du, 7), lire = (e, lundi) => [0, 1, 2, 3, 4, 5, 6].map(z => prevuDuJour(data, e, ajouterJoursIso(lundi, z), s));
    const vus = gens.map(e => { const ici = lire(e, du), av = lire(e, ajouterJoursIso(du, -7)); return { e, L: (av.every(x => x.source === 'pose' || x.source === 'rythme' || x.source === 'aPoser') && av.some(x => x.blocs.length) ? av.concat(ici) : ici).map(x => identifiants(x.blocs).join('+')) }; })
      .filter(x => x.L.some(Boolean) && x.L.some(y => !y));
    if (!vus.length) return null;
    for (let n = 2; n <= 6; n++) {
      if (!vus.every(({ L }) => L.length >= 2 * n && L.every((x, i) => i < n || x === L[i - n]) && L.slice(0, n).some(Boolean) && L.slice(0, n).some(x => !x))) continue;
      const travail = vus[0].L.slice(-n).filter(Boolean).length;
      return { n, travail, repos: n - travail, cycles: Object.fromEntries(vus.map(({ e, L }) => [e.id, Array.from({ length: n }, (_, z) => { const x = L[L.length - n + z]; return x ? x.split('+') : []; })])), des: suite };
    }
    return null;
  }
  Object.assign(ajoutsDesModules, { plagesDe, horairesDe, horaireLe, dater, changerEquipe, equipesDe, retirerEquipe, poserJoursEntreprise, pointageAServi, prevuDuJour, heuresPrevuesLe, poserPrevu, poserFait, caseDuJour, recopierSemaine, poserRythme, cyclesDeLaSemaine, equipesQuiTournent, rythmeLu, planSeul, pointageFait, moisPointe, ecartDuBloc });
