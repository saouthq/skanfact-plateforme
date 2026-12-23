// 1.390.391 — La déclaration sur PLUSIEURS mois (relecture du chantier « cabinet »). Les essais de la 1.390.385 ne jouaient
// qu'un mois : le complément qui remet la TVA au bon compte reprenait aussi les mois d'avant, et trois compléments écrits
// ensemble déplaçaient 5 107,072 DT de trop, sans qu'aucun contrôle le voie.
//
// Deux chemins, un chiffre : ce que les écritures laissent sur les comptes, et le même enchaînement refait à la main, en
// millimes entiers, hors du moteur (collectée − déductible − crédit d'avant, mois par mois). Les mois se déclarent dans les
// deux ordres et dans un ordre mêlé, au brouillard puis validés ensemble, ou validés un par un ; avec et sans crédit repris ;
// sur un plan à quatre ou à six chiffres. À la fin, chaque compte de TVA est à zéro, sauf le crédit à reporter.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; statut: string; piece?: string; lignes: Ligne[] };
type Livre = { ecritures: Ecriture[]; plan: { compte: string; role?: string }[] };
type Decl = { cases: Record<string, { montant: number | null }>; complement: Ligne[]; rienAEcrire: boolean; ecritureExistante: string;
  comptesNonLus: { compte: string; debit: number; ouverture?: boolean }[]; controles: { id: string; ok: boolean; detail: string }[] };
type Preparee = { date: string; piece: string; lignes: Ligne[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  declarationMensuelle: (livre: Livre, periode: string) => Decl;
  ecritureDeclaration: (livre: Livre, decl: Decl) => Preparee;
  ecritureComplementDeclaration: (livre: Livre, decl: Decl) => Preparee | null;
  formulaireMensuel: (livre: Livre, decl: Decl) => { total: number };
  piecesDeCase: (livre: Livre, cle: string, c: unknown) => { montant: number | null; juste: boolean };
};
const e = (id: string, date: string, journal: string, lignes: [string, number, number][], statut = 'validee'): Ecriture =>
  ({ id, date, journal, statut, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) });
const livreAvec = (ecritures: Ecriture[]): Livre => {
  const l = KC.livreVide('d', 2029);
  l.ecritures = ecritures;
  l.plan = [...new Set(ecritures.flatMap((x) => x.lignes.map((y) => y.compte)))].map((compte) => ({ compte }));
  return l;
};
const finDe = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
const de = <T>(liste: T[], i: number): T => liste[i] as T;
const mille = (v: number) => Math.round(v * 1000);
const solde = (l: Livre, compte: string) => l.ecritures.filter((x) => x.statut !== 'brouillard').flatMap((x) => x.lignes)
  .filter((x) => x.compte === compte).reduce((t, x) => t + mille(x.debit) - mille(x.credit), 0) / 1000;
const poser = (l: Livre, p: Preparee, statut: string) => { l.ecritures.push({ id: p.piece, date: p.date, journal: 'OD', piece: p.piece, statut, lignes: p.lignes }); };
const valider = (l: Livre) => l.ecritures.forEach((x) => { x.statut = 'validee'; });
const montants = (d: Decl, ...cles: string[]) => cles.map((k) => d.cases[k]?.montant);
const enEchec = (d: Decl) => d.controles.filter((c) => !c.ok).map((c) => c.detail);
const ORDRES: Record<string, number[]> = { 'dans l\'ordre': [0, 1, 2], 'à rebours': [2, 1, 0], 'mars d\'abord': [2, 0, 1] };
const MOIS = ['2029-01', '2029-02', '2029-03'];

describe('1.390.391 — le complément ne reprend que son mois', () => {
  // Le dossier de N33 : trois mois déclarés par des écritures qui créditent le 4366, quand les achats sont au 436600.
  const DED = [1661.664, 1783.744, 2795.129], COLL = [3800, 2510.75, 4102.333];
  const dossier = (): Livre => livreAvec(MOIS.flatMap((m, i) => [
    e(`v${m}`, `${m}-10`, 'VT', [['411000', de(COLL, i) * 2, 0], ['706000', 0, de(COLL, i)], ['436700', 0, de(COLL, i)]]),
    e(`a${m}`, `${m}-12`, 'AC', [['606000', de(DED, i) * 2, 0], ['436600', de(DED, i), 0], ['401000', 0, de(DED, i) * 3]]),
    e(`DECL-${m}`, finDe(m), 'OD', [['436700', de(COLL, i), 0], ['4366', 0, de(DED, i)], ['4365', 0, (mille(de(COLL, i)) - mille(de(DED, i))) / 1000]]),
  ]));
  const complements = (l: Livre, i: number) => KC.ecritureComplementDeclaration(l, KC.declarationMensuelle(l, de(MOIS, i)));

  it('trois compléments, dans les trois ordres, au brouillard puis validés ensemble ou validés un par un : 4366 et 436600 à zéro', () => {
    for (const [nom, ordre] of Object.entries(ORDRES)) for (const facon of ['au brouillard, validés ensemble', 'validés un par un']) {
      const l = dossier();
      const poses = ordre.map((i) => {
        const p = complements(l, i);
        expect(p?.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['4366', DED[i], 0], ['436600', 0, DED[i]]]);
        // La phrase dit ce que l'écriture de CE mois a posé, pas le cumul.
        const dit = enEchec(KC.declarationMensuelle(l, de(MOIS, i))).join(' ');
        expect(dit.replace(/[\s  ]/g, '')).toContain(`asoldéle4366pour${de(DED, i).toFixed(3).replace('.', ',')}DT`);
        poser(l, p as Preparee, facon.startsWith('au') ? 'brouillard' : 'validee');
        return p;
      });
      expect(poses).toHaveLength(3);
      valider(l);
      expect(['4366', '436600', '436700'].map((c) => solde(l, c)), `${nom}, ${facon}`).toEqual([0, 0, 0]);
      for (const m of MOIS) { const d = KC.declarationMensuelle(l, m); expect([d.complement, enEchec(d)]).toEqual([[], []]); }
    }
  });
});

describe('1.390.391 — plusieurs mois déclarés, chaque compte de TVA finit à zéro', () => {
  // L'épicerie de N39 (crédit de 846,215 à l'ouverture) et trois mois à crédit, puis un quatrième qui le consomme en entier.
  const mois4 = ['2029-01', '2029-02', '2029-03', '2029-04'];
  const V = [532.368, 493.182, 563.45, 1210.777], A = [370.4, 385.805, 397.043, 402.119];
  const PLANS = { six: { coll: '436700', ded: '436600', cred: '4364' }, quatre: { coll: '4367', ded: '4366', cred: '4364' } };
  const REPRISES: Record<string, (p: { coll: string; ded: string; cred: string }) => Ecriture[]> = {
    'sans crédit repris': () => [],
    'le crédit au 4364': (p) => [e('an', '2029-01-01', 'AN', [[p.cred, 846.215, 0], ['101000', 0, 846.215]])],
    'le crédit au compte de la TVA déductible': (p) => [e('an', '2029-01-01', 'AN', [[p.ded, 846.215, 0], ['101000', 0, 846.215]])],
    'le crédit à la collectée, rangé par une OD du 01/01': (p) => [e('an', '2029-01-01', 'AN', [[p.coll, 846.215, 0], ['101000', 0, 846.215]]),
      e('range', '2029-01-01', 'OD', [[p.cred, 846.215, 0], [p.coll, 0, 846.215]])],
    'le crédit à la collectée, rangé par une OD du 31/01': (p) => [e('an', '2029-01-01', 'AN', [[p.coll, 846.215, 0], ['101000', 0, 846.215]]),
      e('range', '2029-01-31', 'OD', [[p.cred, 846.215, 0], [p.coll, 0, 846.215]])],
  };
  const ordres: Record<string, number[]> = { 'dans l\'ordre': [0, 1, 2, 3], 'à rebours': [3, 2, 1, 0], 'mêlés': [2, 0, 3, 1] };

  it('quatre mois dans trois ordres, au brouillard ou validés, sur deux plans et cinq reprises du crédit', () => {
    for (const [plan, p] of Object.entries(PLANS)) for (const [reprise, ouverture] of Object.entries(REPRISES)) {
      const repris = reprise === 'sans crédit repris' ? 0 : 846215;
      // Le même enchaînement, à la main, en millimes.
      let r = repris;
      const attendu = V.map((v, i) => { const n = mille(v) - mille(de(A, i)) - r; r = Math.max(0, -n); return { du: Math.max(0, n), credit: r }; });
      expect(attendu[3]?.credit).toBe(0);
      for (const ordre of Object.values(ordres)) for (const ensemble of [true, false]) {
        const l = livreAvec([...ouverture(p), ...mois4.flatMap((m, i) => [
          e(`v${m}`, `${m}-15`, 'VT', [['411000', de(V, i) * 2, 0], ['707000', 0, de(V, i)], [p.coll, 0, de(V, i)]]),
          e(`a${m}`, `${m}-20`, 'AC', [['607000', de(A, i) * 2, 0], [p.ded, de(A, i), 0], ['401000', 0, de(A, i) * 3]])])]);
        // Avant toute écriture, chaque mois dit déjà le bon chiffre.
        const lus = () => mois4.map((m) => montants(KC.declarationMensuelle(l, m), 'netAPayer', 'creditAReporter').map((x) => mille(Number(x))));
        const justes = attendu.map((x) => [x.du, x.credit]);
        expect(lus(), `plan à ${plan} chiffres, ${reprise}`).toEqual(justes);
        for (const i of ordre) {
          poser(l, KC.ecritureDeclaration(l, KC.declarationMensuelle(l, de(mois4, i))), ensemble ? 'brouillard' : 'validee');
          // Sitôt écrite, elle n'est jamais dite incomplète.
          expect(KC.declarationMensuelle(l, de(mois4, i)).complement).toEqual([]);
        }
        valider(l);
        expect(lus(), `plan à ${plan} chiffres, ${reprise}`).toEqual(justes);
        expect([p.coll, p.ded, p.cred, '4366', '4364', '436400'].map((c) => solde(l, c))).toEqual([0, 0, 0, 0, 0, 0]);
        expect(['4365', '436500'].reduce((t, c) => t + mille(solde(l, c)), 0)).toBe(0 - attendu.reduce((t, x) => t + x.du, 0));
        for (const m of mois4) { const d = KC.declarationMensuelle(l, m); expect([d.complement, enEchec(d), d.comptesNonLus]).toEqual([[], [], []]); }
      }
    }
  });

  it('une pièce de janvier arrivée après les quatre écritures : les compléments, dans les deux ordres, soldent tout', () => {
    // L'achat oublié (100,019 de TVA) grossit le crédit, qu'avril consomme ; la vente oubliée le réduit d'autant.
    for (const [quoi, sens] of [['achat', -1], ['vente', 1]] as const) for (const ordre of [[0, 1, 2, 3], [3, 2, 1, 0]]) {
      const l = livreAvec([e('an', '2029-01-01', 'AN', [['436400', 846.215, 0], ['101000', 0, 846.215]]), ...mois4.flatMap((m, i) => [
        e(`v${m}`, `${m}-15`, 'VT', [['411000', de(V, i) * 2, 0], ['707000', 0, de(V, i)], ['436700', 0, de(V, i)]]),
        e(`a${m}`, `${m}-20`, 'AC', [['607000', de(A, i) * 2, 0], ['436600', de(A, i), 0], ['401000', 0, de(A, i) * 3]])])]);
      for (const m of mois4) poser(l, KC.ecritureDeclaration(l, KC.declarationMensuelle(l, m)), 'validee');
      const du = mille(solde(l, '436500'));
      l.ecritures.push(quoi === 'achat' ? e('tard', '2029-01-28', 'AC', [['607000', 100.019, 0], ['436600', 100.019, 0], ['401000', 0, 200.038]])
        : e('tard', '2029-01-28', 'VT', [['411000', 200.038, 0], ['707000', 0, 100.019], ['436700', 0, 100.019]]));
      for (const i of ordre) { const p = KC.ecritureComplementDeclaration(l, KC.declarationMensuelle(l, de(mois4, i))); if (p) poser(l, p, 'validee'); }
      expect(['436700', '436600', '436400'].map((c) => solde(l, c)), quoi).toEqual([0, 0, 0]);
      expect(mille(solde(l, '436500')) - du, quoi).toBe(-100019 * sens);
      for (const m of mois4) expect(enEchec(KC.declarationMensuelle(l, m)), `${quoi}, ${m}`).toEqual([]);
    }
  });

  it('un tirage de trois cents dossiers : avoirs, deux comptes déductibles, mois sans vente, écritures d\'avant au mauvais compte, pièce tardive', () => {
    let g = 20291;
    const h = () => { g = (g * 48271) % 2147483647; return g / 2147483647; };
    const m3 = (max: number) => Math.round(h() * max * 1000) / 1000;
    const N = 5, noms = Array.from({ length: N }, (_, i) => `2029-0${i + 1}`);
    const auHasard = () => noms.map((_, i) => ({ i, t: h() })).sort((a, b) => a.t - b.t).map((x) => x.i);
    // Le même enchaînement, à la main : ce que chaque mois doit, et le crédit qu'il laisse.
    const enchaine = (nets: number[], repris: number) => { let r = repris; return nets.map((x) => { const n = x - r; r = Math.max(0, -n); return { du: Math.max(0, n), credit: r }; }); };
    for (let k = 0; k < 300; k++) {
      const repris = h() < 0.5 ? m3(1500) : 0, ecr: Ecriture[] = [], colls: number[] = [], nets: number[] = [];
      if (repris) ecr.push(e('an', '2029-01-01', 'AN', [[h() < 0.5 ? '436400' : '436600', repris, 0], ['101000', 0, repris]]));
      noms.forEach((m, i) => {
        const v = i < N - 1 && h() < 0.15 ? 0 : m3(2500), av = h() < 0.2 ? m3(1200) : 0, a1 = m3(1500), a2 = h() < 0.4 ? m3(400) : 0, aa = h() < 0.3 ? m3(1300) : 0;
        if (v) ecr.push(e(`v${m}`, `${m}-10`, 'VT', [['411000', v * 2, 0], ['707000', 0, v], ['436700', 0, v]]));
        if (av) ecr.push(e(`w${m}`, `${m}-11`, 'VT', [['707000', av, 0], ['436700', av, 0], ['411000', 0, av * 2]]));
        ecr.push(e(`a${m}`, `${m}-12`, 'AC', [['607000', a1, 0], ['436600', a1, 0], ['401000', 0, a1 * 2]]));
        if (a2) ecr.push(e(`b${m}`, `${m}-13`, 'AC', [['224000', a2, 0], ['436620', a2, 0], ['404000', 0, a2 * 2]]));
        if (aa) ecr.push(e(`c${m}`, `${m}-14`, 'AC', [['401000', aa * 2, 0], ['607000', 0, aa], ['436610', 0, aa]]));
        colls.push(mille(v) - mille(av)); nets.push(mille(v) - mille(av) - mille(a1) - mille(a2) + mille(aa));
      });
      let attendu = enchaine(nets, mille(repris));
      // Une écriture passée avant la 1.390.385 imputait au 4366 du plan type.
      noms.forEach((m, i) => {
        const coll = de(colls, i), imputee = coll - de(attendu, i).du;
        if (i < N - 1 && h() < 0.3 && coll > 0 && imputee > 0) ecr.push(e(`DECL-${m}`, finDe(m), 'OD', ([['436700', coll / 1000, 0], ['4366', 0, imputee / 1000], ['436500', 0, de(attendu, i).du / 1000]] as [string, number, number][]).filter((x) => x[1] || x[2])));
      });
      const l = livreAvec(ecr);
      const declarer = (ensemble: boolean) => {
        for (const i of auHasard()) {
          const m = de(noms, i), d = KC.declarationMensuelle(l, m);
          expect(montants(d, 'netAPayer', 'creditAReporter').map((x) => mille(Number(x))), `tirage ${k}, ${m}`).toEqual([de(attendu, i).du, de(attendu, i).credit]);
          if (d.rienAEcrire) continue;
          const p = d.ecritureExistante ? KC.ecritureComplementDeclaration(l, d) : KC.ecritureDeclaration(l, d);
          if (p) poser(l, p, ensemble ? 'brouillard' : 'validee');
          expect(KC.declarationMensuelle(l, m).complement, `tirage ${k}, ${m}`).toEqual([]);
        }
        valider(l);
      };
      const juste = () => {
        for (const m of noms) expect(KC.declarationMensuelle(l, m).complement, `tirage ${k}, ${m}`).toEqual([]);
        const tva = ['436600', '436610', '436620', '4366', '436400', '4364'].map((c) => mille(solde(l, c)));
        expect([mille(solde(l, '436700')), tva.reduce((t, x) => t + x, 0)], `tirage ${k}`).toEqual([0, de(attendu, N - 1).credit]);
        expect(mille(solde(l, '436500')) + mille(solde(l, '4365')), `tirage ${k}`).toBe(0 - attendu.reduce((t, x) => t + x.du, 0));
        // Le dernier mois a des ventes : son écriture solde aussi l'avoir d'un mois sans vente. Aucun compte ne reste créditeur.
        expect([Math.min(...tva), solde(l, '4366')], `tirage ${k}`).toEqual([0, 0]);
      };
      declarer(h() < 0.5);
      juste();
      // Une vente ou un achat arrivé après coup : ses compléments, dans un autre ordre encore.
      const i = Math.floor(h() * N), x = m3(900), vente = h() < 0.5;
      l.ecritures.push(vente ? e('tard', `${noms[i]}-21`, 'VT', [['411000', x * 2, 0], ['707000', 0, x], ['436700', 0, x]])
        : e('tard', `${noms[i]}-21`, 'AC', [['607000', x, 0], ['436600', x, 0], ['401000', 0, x * 2]]));
      nets[i] = de(nets, i) + (vente ? mille(x) : -mille(x));
      attendu = enchaine(nets, mille(repris));
      // Tant que le mois de la pièce n'a pas son complément, sa TVA se lit au mois suivant : un complément en appelle un autre,
      // et l'ensemble retombe juste.
      for (let tour = 0; tour < 4; tour++) for (const j of auHasard()) {
        const p = KC.ecritureComplementDeclaration(l, KC.declarationMensuelle(l, de(noms, j))) ?? (KC.declarationMensuelle(l, de(noms, j)).ecritureExistante ? null : KC.ecritureDeclaration(l, KC.declarationMensuelle(l, de(noms, j))));
        if (p?.lignes.length) poser(l, p, 'validee');
      }
      juste();
    }
  }, 90_000);   // trois cents dossiers : quinze secondes seul, plus de vingt sur une machine chargée
});

describe('1.390.391 — un compte ne nourrit qu\'une case, et l\'à-payer reste au compte de l\'année', () => {
  const role = (l: Livre, roles: Record<string, string>) => {
    for (const [r, compte] of Object.entries(roles)) { const c = l.plan.find((x) => x.compte === compte); if (c) c.role = r; else l.plan.push({ compte, role: r }); }
    return l;
  };
  // Le transporteur de N24 : son timbre au 437500, la retenue de son loyer au 432100.
  const fevrier = (): Ecriture[] => [
    e('v', '2029-02-10', 'VT', [['411000', 11901, 0], ['706000', 0, 10000], ['436700', 0, 1900], ['437500', 0, 1]]),
    e('loyer', '2029-02-25', 'BQ', [['401000', 1200, 0], ['532000', 0, 1080], ['432100', 0, 120]]),
  ];

  it('la retenue opérée choisie au 432100 se compte une fois : 120,000, et un total de 2 021,000', () => {
    const l = role(livreAvec(fevrier()), { rsOperee: '432100', timbre: '437500' });
    const d = KC.declarationMensuelle(l, '2029-02');
    expect(montants(d, 'retenuesOperees', 'irpp', 'timbre', 'aDecaisser')).toEqual([120, 0, 1, 2021]);
    expect(KC.formulaireMensuel(l, d).total).toBe(2021);
    expect(KC.piecesDeCase(l, 'retenuesOperees', d.cases.retenuesOperees)).toMatchObject({ montant: 120, juste: true });
    poser(l, KC.ecritureDeclaration(l, d), 'validee');
    expect(['436700', '437500', '432100', '436500'].map((c) => solde(l, c))).toEqual([0, 0, 0, -2021]);
    // Sans ce choix, le 432100 reste l'IRPP des salaires, comme avant.
    expect(montants(KC.declarationMensuelle(livreAvec(fevrier()), '2029-02'), 'retenuesOperees', 'irpp')).toEqual([0, 120]);
    // L'IRPP a son compte à lui (432110) : chacun le sien.
    const deux = role(livreAvec([...fevrier(), e('paie', '2029-02-28', 'PA', [['640000', 1000, 0], ['425000', 0, 912.27], ['432110', 0, 87.73]])]), { rsOperee: '432100', timbre: '437500', irpp: '432110' });
    expect(montants(KC.declarationMensuelle(deux, '2029-02'), 'retenuesOperees', 'irpp')).toEqual([120, 87.73]);
  });

  it('janvier écrit et payé au 4365 : février continue au 4365 ; un dossier neuf écrit au 436500 ; le choix du cabinet l\'emporte', () => {
    const vente = (m: string) => e(`v${m}`, `${m}-10`, 'VT', [['411000', 11900, 0], ['706000', 0, 10000], ['436700', 0, 1900]]);
    const avant = [vente('2029-01'), e('DECL-2029-01', '2029-01-31', 'OD', [['436700', 1900, 0], ['4365', 0, 1900]]),
      e('paye', '2029-02-20', 'BQ', [['4365', 1900, 0], ['532000', 0, 1900]]), vente('2029-02')];
    const compteEcrit = (l: Livre, m: string) => KC.ecritureDeclaration(l, KC.declarationMensuelle(l, m)).lignes.filter((x) => x.credit).map((x) => x.compte);
    expect(compteEcrit(livreAvec(avant), '2029-02')).toEqual(['4365']);
    // Le plan repris a son 436500, resté vide : l'année continue où elle a commencé.
    const repris = livreAvec(avant); repris.plan.push({ compte: '436500' });
    expect(compteEcrit(repris, '2029-02')).toEqual(['4365']);
    // Repris d'une balance au 4365, ou seulement payé cette année : le même compte encore.
    expect(compteEcrit(livreAvec([e('an', '2029-01-01', 'AN', [['101000', 700, 0], ['4365', 0, 700]]), vente('2029-02')]), '2029-02')).toEqual(['4365']);
    expect(compteEcrit(livreAvec([vente('2029-02')]), '2029-02')).toEqual(['436500']);
    expect(compteEcrit(role(livreAvec(avant), { tvaAPayer: '437000' }), '2029-02')).toEqual(['437000']);
  });

  it('un mois où les avoirs des fournisseurs dépassent les achats : une seule écriture solde le 436600 et le 4364', () => {
    const l = livreAvec([e('an', '2029-01-01', 'AN', [['436400', 231.636, 0], ['101000', 0, 231.636]]),
      e('v', '2029-01-10', 'VT', [['411000', 14091, 0], ['707000', 0, 11841.18], ['436700', 0, 2249.82]]),
      e('a', '2029-01-12', 'AC', [['607000', 1222, 0], ['436600', 232.206, 0], ['401000', 0, 1454.206]]),
      e('av', '2029-01-20', 'AC', [['401000', 7628.147, 0], ['607000', 0, 6410.208], ['436600', 0, 1217.939]])]);
    const p = KC.ecritureDeclaration(l, KC.declarationMensuelle(l, '2029-01'));
    expect(p.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['436700', 2249.82, 0], ['436600', 985.733, 0], ['436400', 0, 231.636], ['436500', 0, 3003.917]]);
    poser(l, p, 'validee');
    const d = KC.declarationMensuelle(l, '2029-01');
    expect([d.complement, enEchec(d)]).toEqual([[], []]);
  });
});
