  // ---------- la fiche d'une pièce part de ce que la pièce dit (1.390.387 ; docs/cabinet.md, « La fiche part de ce que la pièce dit ») ----------
  // L'IA lit le timbre, la TVA de chaque taux et la nature de la pièce ; le serveur les vérifie et les garde
  // (serveur/cabinet/detail-lecture.ts). Un essai comptable (23/12/2026) : la fiche refaisait la TVA en partant du total, timbre
  // compris (1 661,824 pour 1 661,664), proposait « 9,9 % » (le rapport d'une facture à trois taux) et le numéro d'un autre
  // fournisseur. Ici : ce que la fiche prend de la pièce, ce qu'elle en dit, et ce que l'enregistrement redemande.
  // (Ces fonctions servent la Saisie du Cabinet, app-2.js ; elles sortiront du socle avec le lot Achats.)
  const piedSx = x => (x && x.lu && x.lu.source !== 'teif' && x.lu.detail) || null;
  const pctSx = t => `${String(t).replace('.', ',')} %`;
  const enumererSx = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}` : l[0] || '');

  // ---- les taux ----
  // Seuls de VRAIS taux se proposent : ceux que SkanFact propose partout, et un taux entier écrit sur une ligne de TVA du
  // dossier (« TVA 12 % »). Le rapport TVA / hors taxes d'une écriture n'en est pas un : une facture d'épicerie à plusieurs
  // taux, importée sur une seule ligne de TVA, faisait « 9,9 % », et la fiche le proposait. Un taux à virgule se tape.
  function tauxDuLibelleSx(l) {
    const t = [...new Set((String((l && l.libelle) || '').match(/\d+(?:[.,]\d+)?(?=\s*%)/g) || []))];
    return t.length === 1 && /^\d{1,2}$/.test(t[0]) && Number(t[0]) > 0 ? String(Number(t[0])) : '';
  }
  // Le taux d'une ligne de TVA : celui qu'elle écrit, sinon le taux connu qui retombe sur elle. La charge porte aussi ce qui
  // n'a pas de TVA (le timbre) : un reste d'un dinar au plus n'y change rien ; plus, la facture a une autre part, et son taux
  // ne se dit pas (« mixte »).
  function tauxReconnuSx(ligne, charge, tva) {
    const base = t => Math.round(tva * 100 / Number(t)), marge = t => Math.ceil(100 / Number(t)) + Math.round(charge * 0.05 / Number(t));
    const ecrit = tauxDuLibelleSx(ligne);
    if (ecrit && base(ecrit) <= charge + marge(ecrit)) return ecrit;
    return TAUX_PROPOSES_SX.map(t => ({ t, reste: charge - base(t) })).filter(o => o.reste >= -marge(o.t) && o.reste <= Math.max(1000, marge(o.t)))
      .sort((a, b) => Math.abs(a.reste) - Math.abs(b.reste)).map(o => o.t)[0] || 'mixte';
  }

  // ---- la pièce ----
  // Le même fournisseur, écrit de deux façons (« STATION PETROLIA MÉGRINE », « Station Petrolia ») : une suite n'est celle du
  // journal que si elle sert à plusieurs fournisseurs, et un nom en capitales comptait pour un second.
  const cleTiersSx = nom => sansAccentsCl(nom).replace(/\b(sarl|suarl|sa|ste|societe|ets|etablissements|cie)\b/g, ' ').replace(/[^a-z0-9]/g, '');
  const tiersDistinctsSx = noms => noms.map(cleTiersSx).filter(Boolean).reduce((vus, k) => (vus.some(v => v.startsWith(k) || k.startsWith(v)) ? vus : [...vus, k]), []);
  // Le numéro d'une facture d'achat vient du fournisseur : celui que la pièce porte. Deux exceptions, où c'est le cabinet qui
  // numérote : la série des tickets du dossier, et la suite du journal quand les pièces d'avant de CE fournisseur la portent
  // (et que la facture n'est pas elle-même numérotée de la même façon). Pas lue : la suite, sous sa garde.
  function pieceProposeeSx(f, h) {
    const suite = numeroSuivantSx(f.journal, f.serie), lu = String(f.numero || '').trim();
    if (!lu || (f.serie && suite)) return { piece: suite, src: suite ? 'calc' : '' };
    const forme = n => { const m = /^(.*?)(\d+)$/.exec(String(n || '')); return m ? `${m[1].toUpperCase()}|${m[2].length}` : ''; };
    const auCabinet = !!suite && forme(suite) !== forme(lu) && (h.es || []).some(e => e.source !== 'skanfact' && e.source !== 'an' && forme(e.piece) === forme(suite));
    return auCabinet ? { piece: suite, src: 'calc' } : { piece: lu, src: 'lu' };
  }

  // ---- ce que la fiche prend de la pièce ----
  // Le timbre lu, toujours. La TVA lue, quand tout retombe (net à payer compris) : sinon la fiche garde ce qu'elle proposait et
  // l'écart se dit. Trois « sans TVA » tiennent : un dossier qui ne la récupère pas (1.390.390 : au forfait, la facture d'un
  // nouveau fournisseur écrivait 19,000 au 4366), un ticket (il n'est pas une facture : À VÉRIFIER), et un fournisseur dont la
  // dernière pièce est sans TVA récupérable ; « Celle de la pièce » reste au choix.
  const sansTvaSx = () => sansTvaCd((S.dossiers || []).find(d => d.id === livresState.dossierId));
  function partirDuPiedSx(f, x) {
    const P = piedSx(x);
    if (!P) return;
    Object.assign(f, { pied: P, piedTotal: x.lu.total || '', avoir: !!P.avoir });
    if (millimesSx(P.timbre) > 0) { f.timbre = dtSx(millimesSx(P.timbre)); f.timbreSrc = 'lu'; }
    if (P.juste !== true || f.tva === 'sans') return;
    if ((P.tva || []).length) { f.tva = 'piece'; f.tvaSrc = 'lu'; }
    else if (P.taux === 'ecrit' || P.taux === 'nulle') { f.tva = 'sans'; f.tvaSrc = 'nulle'; }
  }
  // Le total corrigé n'est plus celui de la pièce : à un seul taux, la TVA se recalcule ; à plusieurs, celle de la pièce reste
  // (rien ne dit quel taux a changé), et la fiche le dit.
  const totalChangeSx = f => !!f.pied && !!f.piedTotal && millimesSx(f.ttc) > 0 && millimesSx(f.ttc) !== millimesSx(f.piedTotal);
  const suitLaPieceSx = f => f.tva !== 'piece' || f.pied.tva.length > 1 || !totalChangeSx(f);

  // « Plusieurs taux… » : un taux et sa TVA par ligne, comme la facture les écrit. Remplies de ce qui est lu, sinon des taux
  // de sa dernière facture, les montants à taper.
  function lignesDeTauxSx(f, h) {
    const L = f.pied && f.pied.tva.length ? f.pied.tva.map(t => ({ taux: t.taux.replace('.', ','), m: dtSx(millimesSx(t.montant)) })) : (h.tauxes || []).map(t => ({ taux: t, m: '' }));
    while (L.length < 2) L.push({ taux: '', m: '' });
    return L;
  }
  const tvasHtml = f => `<div class="sx-tvas" id="sx-tvas" role="group" aria-label="La TVA de chaque taux">${f.tvas.map((t, i) => `<div class="sx-tvas-l"><input class="sx-in" data-sx-tt="${i}" inputmode="decimal" autocomplete="off" value="${esc(t.taux)}" placeholder="Taux" aria-label="Taux ${i + 1}, en %"><span>%</span><input class="sx-in montant" data-sx-tm="${i}" inputmode="decimal" autocomplete="off" value="${esc(t.m)}" placeholder="Sa TVA" aria-label="TVA du taux ${i + 1}, en dinars">${f.tvas.length > 1 ? `<button type="button" class="btn btn-sm sx-fl" data-sx-tx="${i}" aria-label="Retirer le taux ${i + 1}">${CL_IC.croix}</button>` : ''}</div>`).join('')}<button type="button" class="cp-plus" id="sx-tvas-plus">+ Un taux</button></div>`;

  // Les lignes de TVA de l'écriture, et ce qui manque pour l'écrire : celles du fichier, de la pièce, ou tapées taux par taux.
  function tvasDeLaFicheSx(f) {
    if (f.tva !== 'lignes') return { tvas: ((f.tva === 'piece' ? f.pied : f.teif).tva || []).map(t => ({ taux: String(t.taux), m: millimesSx(t.montant) })).filter(t => t.m > 0), refus: null };
    const L = f.tvas.map(t => ({ taux: String(t.taux).trim().replace(',', '.'), dit: String(t.m).trim(), m: millimesSx(t.m) }))
      .filter(t => (t.taux || t.dit) && !(t.taux && Number(t.taux) === 0 && !(t.m > 0))); // la part exonérée n'a pas de ligne de TVA
    const sans = L.find(t => t.taux && !t.dit), seule = L.find(t => !(Number(t.taux) > 0 && Number(t.taux) < 100)), fausse = L.find(t => t.dit && !(t.m >= 0));
    return { tvas: L.filter(t => t.m > 0),
      refus: seule ? ['tvas', `Un taux de TVA manque${seule.dit ? ` à côté de ${seule.dit}` : ''}.`] : fausse ? ['tvas', `Le montant de TVA « ${fausse.dit} » ne se lit pas.`]
        : sans ? ['tvas', `La TVA à ${pctSx(sans.taux)} manque : son montant sur la pièce (0 si elle n'en a pas).`] : L.some(t => t.m > 0) ? null : ['tvas', 'La TVA manque : le montant de chaque taux, ou « Sans TVA récupérable ».'] };
  }

  // ---- ce que la fiche en dit ----
  const DOUTE_SX = { fournisseur: 'le fournisseur', numero: 'le numéro', date: 'la date', tauxTva: 'un taux de TVA', totalHT: 'le hors taxes', totalTVA: 'la TVA', totalTTC: 'le total' };
  // Un doute reste tant que sa case n'a pas été corrigée à la main.
  const doutesPiedSx = f => (f.pied.doutes || []).filter(d => !((d.champ === 'fournisseur' && f.fourSrc !== 'lu') || (d.champ === 'date' && f.dateSrc !== 'lu') || (d.champ === 'totalTTC' && f.ttcSrc !== 'lu') || (d.champ === 'numero' && !f.pieceSrc)))
    .map(d => ({ quoi: DOUTE_SX[d.champ] || d.champ, dit: `${d.valeurs.map(v => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtJourCourt(v) : v)).join(' ou ')} ?` }));
  // Une case que la lecture hésite à lire, ou un montant qui ne retombe pas, n'a pas la coche de ce qui est lu sûrement.
  const srcLuSx = (f, champ, html) => (f.pied && ((f.pied.juste === false && !totalChangeSx(f) && /^(totalTTC|timbre)$/.test(champ)) || (f.pied.doutes || []).some(d => d.champ === champ)) ? '<span class="sx-src ambre">! lu : à vérifier</span>' : html);
  // Le total (ou le net à payer) d'abord : le hors taxes et la TVA d'une pièce qui ne tombe pas n'en sont que la suite.
  function ecartsPiedSx(P) {
    const L = P.ecarts || [], T = L.filter(e => e.quoi === 'total' || e.quoi === 'net'), m = v => dtCd(Number(v));
    return (T.length ? T : L).map(e => (e.acompte ? `elle demande ${m(e.lu)} sur un total de ${m(e.calcule)} : ${m(e.acompte)} déjà versés, sans doute un acompte ou une retenue ; l'écriture garde le total`
      : e.quoi === 'net' ? `le net à payer écrit est ${m(e.lu)}, ses lignes font ${m(e.calcule)}`
      : `${e.quoi === 'total' ? 'le total' : e.quoi === 'ht' ? 'le hors taxes' : e.quoi === 'tva' ? 'la TVA' : `la TVA à ${pctSx(e.taux)}`} écrit${/^(tva|taux)$/.test(e.quoi) ? 'e' : ''} est ${m(e.lu)}, ses lignes font ${m(e.calcule)}`));
  }
  // « HT 8 745,600 + TVA 1 661,664 + timbre 1,000 = 10 408,264 » : ne s'écrit que si l'addition est vraie.
  function sommePiedSx(P, total) {
    const parts = [['HT', P.ht], ['TVA', P.totalTva], ['FODEC', P.fodec], ['timbre', P.timbre]].map(([n, v]) => [n, v == null ? 0 : millimesSx(v)]).filter(([, v]) => v > 0);
    const T = millimesSx(total || '');
    for (const q of [parts, parts.filter(([n]) => n !== 'FODEC')]) if (q.length > 1 && P.ht != null && q.reduce((t, [, v]) => t + v, 0) === T) return `${q.map(([n, v]) => `${n} ${dtSx(v)}`).join(' + ')} = ${dtSx(T)}`;
    return P.totalTva && millimesSx(P.totalTva) > 0 ? `total ${dtSx(T)}, dont ${dtSx(millimesSx(P.totalTva))} de TVA` : `total ${dtSx(T)}`;
  }
  function controlesPiedSx(f) {
    const P = f.pied, L = [];
    if (!P || f.devise) return '';
    if (P.avoir) {
      L.push(f.avoir ? ['info', 'La pièce se lit comme un avoir : l\'écriture est à l\'envers', `${P.refFacture ? `il diminue la facture ${P.refFacture}` : 'il diminue une facture'} ; la charge et la TVA se reprennent`, 'C\'est une facture']
        : ['att', 'Écrite comme une facture', 'la pièce se lit comme un avoir', 'C\'est un avoir']);
    }
    if (totalChangeSx(f)) {
      L.push(['att', `Le total n'est plus celui lu sur la pièce (${dtSx(millimesSx(f.piedTotal))})`, f.tva !== 'piece' ? 'compare-le avec la pièce'
        : P.tva.length > 1 ? `la TVA reste celle de la pièce (${dtSx(millimesSx(P.totalTva))}) : « Plusieurs taux… » la corrige` : `sa TVA se recalcule à ${pctSx(P.tva[0].taux)}`]);
    } else if (P.juste === true) L.push(['ok', 'Les montants de la pièce se retrouvent, au millime', sommePiedSx(P, f.piedTotal)]);
    else if (P.juste === false && (P.ecarts || []).some(e => e.acompte)) L.push(['att', 'La pièce demande moins que son total', ecartsPiedSx(P).join(' ; ')]);
    else if (P.juste === false) L.push(['att', 'Les montants lus ne se retrouvent pas', `${ecartsPiedSx(P).join(' ; ')} : compare avec la pièce`]);
    else if (!(millimesSx(f.ttc) > 0)) L.push(['att', 'Le total ne se lit pas sur la pièce', 'écris celui que tu y lis']);
    if (P.taux === 'absent' && f.tva !== 'sans') L.push(['att', 'La pièce n\'écrit pas sa TVA', f.tvaSrc === 'hab' && f.tva !== 'lignes' ? `${pctSx(f.tva)} vient de ses factures d'avant, pas de la pièce : à trancher` : 'son taux est à trancher']);
    if (P.juste === true && P.taux === 'deduit') L.push(['info', 'La pièce écrit sa TVA, pas son taux', `${enumererSx(P.tva.map(t => pctSx(t.taux)))} se déduit des montants`]);
    if (P.juste === true && f.tva === 'sans' && P.tva.length) L.push(['info', `La pièce porte ${dtSx(millimesSx(P.totalTva))} de TVA`, `${f.tvaSrc === 'ticket' ? 'un ticket n\'est pas une facture (À VÉRIFIER\u2060)' : f.tvaSrc === 'regime' ? 'ce dossier ne récupère pas la TVA, elle reste dans la charge' : 'l\'écriture ne la récupère pas'} : « Celle${P.tva.length > 1 ? 's' : ''} de la pièce » la reprend`]);
    doutesPiedSx(f).forEach(d => L.push(['att', `La lecture hésite sur ${d.quoi}`, d.dit]));
    const ic = { ok: CL_IC.ok, info: 'i', att: '!', ko: '!' };
    return L.length ? `<ul class="sx-ck" id="sx-pied-ck">${L.map(([t, titre, sous, geste]) => `<li class="${t}"><i>${ic[t]}</i><span><b>${esc(titre)}</b><small>${esc(sous)}</small></span>${geste ? `<button type="button" class="cp-plus" id="sx-avoir">${esc(geste)}</button>` : ''}</li>`).join('')}</ul>` : '';
  }
  // D'où vient la TVA de la fiche, à côté de sa case.
  function srcTvaSx(f, h, habT) {
    const D = f.teif || null, dit = L => L.map(t => `${pctSx(t.taux)} : ${dtSx(millimesSx(t.montant))}`).join(' · ');
    if (f.tva === 'fichier' && D) return srcSx('lu', dit(D.tva));
    if (f.tva === 'piece') return suitLaPieceSx(f) ? srcSx('lu', dit(f.pied.tva)) : `<span class="sx-src ambre">recalculée à ${esc(pctSx(f.pied.tva[0].taux))} : le total a changé</span>`;
    if (f.tva === 'lignes') return f.tvaSrc === 'hab' ? srcSx('hab', 'comme sa dernière facture : leurs montants à taper') : '<span class="sx-src">un montant par taux, comme sur la pièce</span>';
    if (f.tvaSrc === 'regime' && f.tva === 'sans') return srcSx('hab', 'ce dossier ne récupère pas la TVA');
    if (f.tvaSrc === 'nulle' && f.tva === 'sans') return srcSx('lu', 'la pièce n\'en porte aucune');
    if (f.tvaSrc === 'hab' && f.tva === h.taux) return srcSx('hab', habT);
    if (f.tvaSrc === 'ticket' && f.tva === 'sans') return '<span class="sx-src ambre">un ticket n\'est pas une facture : À VÉRIFIER\u2060</span>';
    return f.tva === '' && h.taux === 'mixte' ? '<span class="sx-src ambre">sa dernière facture n\'a pas un seul taux</span>' : '<span class="sx-src"></span>';
  }

  // Pendant la frappe : ce que la fiche dit de la pièce, et d'où vient sa TVA, suivent le total.
  function majPiedSx(dossier, zone, f) {
    const dit = $('#sx-pied-dit', zone), h = habitudesSx(f.four), r = $('#sx-tva', zone);
    if (dit && f.pied) { dit.innerHTML = controlesPiedSx(f); brancherAvoirSx(dossier, zone, f); }
    if (r && f.tva === 'piece') { const src = r.closest('.sx-fi-r').querySelector('.sx-src'); if (src) src.outerHTML = srcTvaSx(f, h, ''); }
  }
  // Le numéro corrigé dans la case « Pièce » est celui de la facture : le libellé de l'écriture le suit.
  function numeroSuitSx(f) {
    if (f.pieceSrc === 'lu') f.numeroSuit = true;
    if (f.numeroSuit) f.numero = String(f.piece || '').trim();
  }
  function brancherAvoirSx(dossier, zone, f) {
    const b = $('#sx-avoir', zone);
    if (b) b.onclick = () => { f.avoir = !f.avoir; f.touchee = true; redessinerSx(dossier, true, '#sx-avoir'); };
  }
  // Les cases de « Plusieurs taux… ».
  const caseTvaVideSx = f => { const i = (f.tvas || []).findIndex(t => (String(t.taux).trim() && !String(t.m).trim()) || (!String(t.taux).trim() && String(t.m).trim())); const t = (f.tvas || [])[i]; return t && !String(t.taux).trim() ? `[data-sx-tt="${i}"]` : `[data-sx-tm="${Math.max(0, i)}"]`; };
  function brancherTvasSx(dossier, zone, f, maj) {
    brancherAvoirSx(dossier, zone, f);
    const lire = (attr, k) => $$(`[${attr}]`, zone).forEach(c => c.addEventListener('input', () => { f.tvas[Number(c.getAttribute(attr))][k] = c.value; f.tvaSrc = ''; c.classList.remove('sx-ko'); c.removeAttribute('aria-invalid'); maj(); }));
    lire('data-sx-tt', 'taux'); lire('data-sx-tm', 'm');
    $$('[data-sx-tx]', zone).forEach(b => { b.onclick = () => { f.tvas.splice(Number(b.dataset.sxTx), 1); f.touchee = true; redessinerSx(dossier, true, '[data-sx-tt="0"]'); }; });
    const plus = $('#sx-tvas-plus', zone);
    if (plus) plus.onclick = () => { f.tvas.push({ taux: '', m: '' }); f.touchee = true; redessinerSx(dossier, true, `[data-sx-tt="${f.tvas.length - 1}"]`); };
  }

  // ---- ce que l'enregistrement redemande ----
  // La TVA que la pièce porte (millimes), quand la lecture la connaît : comparée à celle de l'écriture, ici, dans la grille, et
  // sur une pièce que le client a saisie lui-même.
  function tvaLueSx(lu) {
    const D = lu && lu.detail;
    if (!D || (lu.devise && lu.devise !== 'TND')) return null;
    if (lu.source !== 'teif' && D.totalTva != null) return millimesSx(D.totalTva);
    if (lu.source !== 'teif' && (D.juste !== true || D.taux === 'absent')) return null;
    return (D.tva || []).reduce((t, l) => t + millimesSx(l.montant), 0);
  }
  const tvaDesLignesSx = L => Math.abs(L.filter(l => String(l.compte || '').startsWith(tvaCompteSx().slice(0, 4))).reduce((t, l) => t + mtSx(l.debit) - mtSx(l.credit), 0));
  // Le numéro que l'écriture portera : celui de la case « Pièce », qu'on compare au numéro lu, sauf quand c'est la suite du
  // cabinet (le numéro du fournisseur est alors dans le libellé). Une case fausse passait, le libellé portant toujours le lu.
  const numerosFicheSx = f => { const n = f.piece && f.piece !== numeroSuivantSx(f.journal, f.serie) ? f.piece : f.numero || ''; return { numeros: n, piece: n }; };
  // La TVA d'un achat que le client a saisi lui-même, face à celle de sa pièce (S1) : une ligne de contrôle.
  function controleTvaSx(e, lu, lueAussi) {
    const tva = Math.abs(tvaSx(e)), lue = tvaLueSx(lu), t = tauxDeSx(e), L = lignesTvaSx(e), aVoir = lueAussi ? '' : ' · à comparer à la pièce';
    if (!tva) return ['info', 'Sans TVA', lue ? `la pièce porte ${dtSx(lue)} de TVA, l'écriture n'en récupère pas` : 'aucune TVA récupérable n\'est écrite', ''];
    if (lue != null && lue !== tva) return ['att', 'La TVA lue n\'est pas la TVA écrite', `la pièce dit ${dtSx(lue)}, l'écriture ${dtSx(tva)}`, dtSx(tva)];
    const titre = lue != null ? 'La TVA lue = la TVA écrite' : 'La TVA écrite';
    // (1.390.453) Payée à la douane, elle ne suit aucun taux de la pièce : elle se lit sur la déclaration.
    if (L.length && L.every(l => /à la douane/i.test(l.libelle || ''))) return ['ok', titre, `payée à la douane : elle se lit sur la déclaration, pas sur un taux${aVoir}`, dtSx(tva)];
    if (L.length > 1) return ['ok', lue != null ? titre : 'La TVA écrite, à plusieurs taux', `${L.map(l => l.libelle || l.compte).join(' · ')}${aVoir}`, dtSx(tva)];
    // Une seule ligne de TVA qu'aucun taux connu n'explique : on le dit, sans lui inventer un taux.
    return t === 'mixte' ? [lue != null ? 'ok' : 'att', titre, `sur ${dtSx(htSx(e))} : aucun taux seul n'y retombe, la facture en a sans doute plusieurs${aVoir}`, dtSx(tva)]
      : ['ok', titre, `${pctSx(t)} de ${dtSx(htSx(e))}${aVoir}`, dtSx(tva)];
  }
  function restesPiedSx(f) {
    const P = f.pied;
    if (!P || f.devise) return [];
    return [...(P.juste === false && !totalChangeSx(f) ? ecartsPiedSx(P).map(t => `les montants : ${esc(t)}`) : []),
      ...(P.taux === 'absent' && f.tvaSrc === 'hab' && !['sans', 'lignes'].includes(f.tva) ? [`la TVA : la pièce ne l'écrit pas, <b>${esc(pctSx(f.tva))}</b> vient de ses factures d'avant`] : []),
      ...doutesPiedSx(f).map(d => `${d.quoi} : la lecture hésite, <b>${esc(d.dit)}</b>`)];
  }
  // La question avant d'écrire : ce qui ne correspond pas, et ce que la lecture n'a pas su dire.
  function confirmerRestesSx(nom, ecarts, restes) {
    return confirmDialog('La lecture n\'est pas sûre', `<p>Avant d'écrire, compare avec <b>${esc(nom || 'la pièce')}</b> :</p><ul>${[...ecarts, ...restes].map(x => `<li>${x}</li>`).join('')}</ul><p class="small muted">Si l'écriture est juste, enregistre-la ; sinon, corrige avant d'écrire.</p>`,
      'L\'enregistrer quand même', false, 'Vérifier');
  }

  // Ce que la pièce lue pose dans la grille « Au kilomètre » : la charge (le compte de ses pièces d'avant), une ligne de TVA par
  // taux et le fournisseur, quand tout retombe et que rien n'y est tapé. Un avoir, à l'envers.
  function lignesDuPiedSx(x) {
    const P = piedSx(x), lu = x.lu, total = millimesSx(lu.total || ''), h = habitudesSx(lu.fournisseur || '');
    if (!P || P.juste !== true || P.taux === 'absent' || !(total > 0)) return null;
    const sans = sansTvaSx() || motPiecesSx(x)[0] === 'ticket' || h.taux === 'sans', tvas = sans ? [] : P.tva.map(t => ({ taux: t.taux, m: millimesSx(t.montant) }));
    const charge = total - tvas.reduce((t, l) => t + l.m, 0), four = lu.fournisseur || '', lib = [four, lu.numero].filter(Boolean).join(' · ');
    const l = (compte, libelle, m, debit) => ({ compte, libelle, debit: debit === !P.avoir ? montantChamp(m / 1000) : '', credit: debit === !P.avoir ? '' : montantChamp(m / 1000) });
    return [l(h.compte || '', lib, charge, true), ...tvas.map(t => l(tvaCompteSx(), `TVA ${pctSx(t.taux)}${four ? ` · ${four}` : ''}`, t.m, true)),
      { ...l(h.c40 || c401Sx(), four, total, false), ...(four ? { tiers: four, tiersId: null, lettre: '' } : {}) }];
  }
