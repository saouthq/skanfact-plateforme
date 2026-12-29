// 1.390.394 (N49, essai du Cabinet) — Une pièce arrivée après le dépôt de son mois.
//
// Mars était noté déposé avec un crédit de 410,463 DT ; les relevés de janvier à mars importés ensuite portaient 8,550 DT de
// TVA. La page d'avril montrait 419,013 de « Crédit du mois précédent » et 411,218 de TVA déductible : le solde tombait juste,
// les deux cases à recopier étaient fausses, et rien ne le disait.
//
// La règle (10.14.0) : un mois déposé ne se réécrit pas. Le crédit reporté est celui qui a été déposé ; ce qui lui est arrivé
// depuis se déclare dans le premier mois pas encore déposé, nommé à part. Un tirage la tient contre un calcul fait à la main,
// en millimes entiers, hors du moteur.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; statut: string; piece?: string; lignes: Ligne[]; valideeLe?: number };
type Case = { montant: number | null; note?: string };
type Declaration = { periode: string; type: string; cases: Record<string, Case>; deposee: { le: string } };
type Livre = { ecritures: Ecriture[]; plan: { compte: string; role?: string }[]; declarations: Declaration[] };
type Decl = { cases: Record<string, Case>; calcul: Record<string, Case>; complement: Ligne[]; rienAEcrire: boolean; ecritureExistante: string; ecart: { cle: string }[];
  retard: { cases: Record<string, number>; deMois: string[] }; controles: { id: string; ok: boolean; detail: string }[] };
type LigneF = { cle: string; libelle: string; montant: number | null; note: string };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  declarationMensuelle: (livre: Livre, periode: string) => Decl;
  ecritureDeclaration: (livre: Livre, decl: Decl) => { date: string; piece: string; lignes: Ligne[] };
  ecritureComplementDeclaration: (livre: Livre, decl: Decl) => { date: string; piece: string; lignes: Ligne[] } | null;
  formulaireMensuel: (livre: Livre, decl: Decl) => { rubriques: { id: string; lignes: LigneF[] }[]; recap: { cle: string; montant: number | null }[]; total: number };
  poserDeclaration: (livre: Livre, decl: Decl, qui: string, quand: number) => { ok: boolean; motif?: string };
  pointerDeclaration: (livre: Livre, periode: string, quoi: string, valeur: { le: string } | null, qui: string, quand: number) => { ok: boolean; motif?: string };
  controlesCloture: (livre: Livre, opts?: { aujourdhui: string }) => { id: string; ok: boolean; detail: string }[];
};
let rang = 0;
const e = (date: string, journal: string, lignes: [string, number, number][], valideeLe?: number): Ecriture =>
  ({ id: `e${rang += 1}`, date, journal, statut: 'validee', ...(valideeLe === undefined ? {} : { valideeLe }), lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) });
const PLAN = ['101000', '401000', '411000', '432100', '435200', '436400', '436500', '436600', '436700', '436800', '532000', '607000', '613000', '627000', '706000'];
const livreAvec = (ecritures: Ecriture[]): Livre => {
  const l = KC.livreVide('d', 2029);
  l.ecritures = ecritures; l.declarations = [];
  l.plan = PLAN.map((compte) => ({ compte }));
  return l;
};
const M = (n: number) => `2029-${String(n).padStart(2, '0')}`;
const mille = (v: number | null | undefined) => Math.round((v ?? 0) * 1000);
const solde = (l: Livre, prefixe: string) => l.ecritures.filter((x) => x.statut !== 'brouillard').flatMap((x) => x.lignes)
  .filter((x) => x.compte.startsWith(prefixe)).reduce((t, x) => t + mille(x.debit) - mille(x.credit), 0);
const vente = (m: string, t: number) => e(`${m}-10`, 'VT', [['411000', t * 2, 0], ['706000', 0, t], ['436700', 0, t]]);
const achat = (m: string, t: number) => e(`${m}-12`, 'AC', [['607000', t, 0], ['436600', t, 0], ['401000', 0, t * 2]]);
const frais = (m: string, t: number) => e(`${m}-28`, 'BQ', [['627000', 15, 0], ['436600', t, 0], ['532000', 0, 15 + t]]);
const loyer = (m: string, t: number) => e(`${m}-25`, 'BQ', [['613000', t * 10, 0], ['435200', 0, t], ['532000', 0, t * 9]]);
const timbre = (m: string, t: number) => e(`${m}-20`, 'VT', [['411000', t, 0], ['436800', 0, t]]);
const ouverture = (t: number) => e('2029-01-01', 'AN', [['436400', t, 0], ['101000', 0, t]]);
const CINQ = ['tvaCollectee', 'tvaDeductible', 'creditReporte', 'netAPayer', 'creditAReporter'];
const lire = (l: Livre, m: string) => { const c = KC.declarationMensuelle(l, m).cases; return CINQ.map((k) => c[k]?.montant); };
const echecs = (l: Livre, m: string) => KC.declarationMensuelle(l, m).controles.filter((c) => !c.ok).map((c) => `${c.id} : ${c.detail}`);
const ecrire = (l: Livre, m: string) => {
  const d = KC.declarationMensuelle(l, m), p = d.ecritureExistante ? KC.ecritureComplementDeclaration(l, d) : d.rienAEcrire ? null : KC.ecritureDeclaration(l, d);
  if (p?.lignes.length) l.ecritures.push({ id: `d${rang += 1}`, date: p.date, journal: 'OD', piece: p.piece, statut: 'validee', lignes: p.lignes });
};
const deposer = (l: Livre, m: string, le = '2029-12-31', ecriture = true) => {
  if (ecriture) ecrire(l, m);
  expect(KC.poserDeclaration(l, KC.declarationMensuelle(l, m), 'Anis', 1).ok).toBe(true);
  expect(KC.pointerDeclaration(l, m, 'deposee', { le }, 'Anis', 1).ok).toBe(true);
};
const tva = (l: Livre, m: string) => (KC.formulaireMensuel(l, KC.declarationMensuelle(l, m)).rubriques.find((r) => r.id === 'tva') as { lignes: LigneF[] }).lignes;
const rubrique = (l: Livre, m: string, id: string) => (KC.formulaireMensuel(l, KC.declarationMensuelle(l, m)).rubriques.find((r) => r.id === id) as { lignes: LigneF[] }).lignes;
// L'épicerie de l'essai : 846,215 DT de crédit à l'ouverture, trois mois déposés, puis avril.
const epicerie = () => {
  const l = livreAvec([ouverture(846.215), vente(M(1), 532.368), achat(M(1), 370.4), vente(M(2), 493.182), achat(M(2), 385.805), vente(M(3), 563.45), achat(M(3), 397.043),
    vente(M(4), 546.238), achat(M(4), 408.368)]);
  for (const m of [M(1), M(2), M(3)]) deposer(l, m, '2029-05-02');
  return l;
};
const releves = (l: Livre) => { for (const m of [1, 2, 3, 4]) l.ecritures.push({ ...frais(M(m), 2.85), valideeLe: Date.UTC(2029, 4, 3) }); };

describe('1.390.394 — une pièce arrivée après le dépôt de son mois', () => {
  it('avril reporte le crédit déposé en mars, et déduit la TVA des relevés sur sa ligne', () => {
    const l = epicerie();
    releves(l);
    expect(lire(l, M(4))).toEqual([546.238, 419.768, 410.463, 0, 283.993]);
    expect(tva(l, M(4)).map((x) => [x.libelle, x.montant])).toEqual([['TVA due sur le chiffre d\'affaires', 546.238], ['TVA déductible sur les achats', 419.768],
      ['Dont la TVA de janvier à mars, saisie après le dépôt', 8.55], ['Crédit du mois précédent', 410.463], ['Solde : crédit à reporter', 283.993]]);
    expect(tva(l, M(4))[2]?.note).toMatch(/^Un mois déposé ne se réécrit pas : .*À VÉRIFIER/);
    ecrire(l, M(4));
    expect([lire(l, M(4)), echecs(l, M(4)), lire(l, M(5))]).toEqual([[546.238, 419.768, 410.463, 0, 283.993], [], [0, 0, 283.993, 0, 283.993]]);
    expect(['4364', '4366', '4367', '4365'].map((c) => solde(l, c))).toEqual([283993, 0, 0, 0]);
  });

  it('le mois déposé montre ce qui a été déposé, dit ce qui lui est arrivé, et où cela se déclare', () => {
    const l = epicerie(), avant = lire(l, M(1));
    releves(l);
    expect(lire(l, M(1))).toEqual(avant);
    expect(lire(l, M(3))).toEqual([563.45, 397.043, 576.87, 0, 410.463]);
    // Février et mars ne redisent pas la pièce de janvier : chacun la sienne.
    for (const [m, ded] of [[1, '370,400.DT → 373,250.DT'], [2, '385,805.DT → 388,655.DT'], [3, '397,043.DT → 399,893.DT']] as const) {
      expect(echecs(l, M(m))).toEqual([expect.stringMatching(new RegExp(`^depot-perime : Déposée le 02/05/2029 avec d'autres chiffres \\(TVA déductible : ${ded} ; Crédit à reporter : [^)]*\\) : une pièce a été saisie ou corrigée après le dépôt\\. Ce qui est déposé ne se réécrit pas : la différence se déclare en avril 2029, le premier mois pas encore déposé, sur une ligne à part\\. À VÉRIFIER\u2060 avec le client : une déclaration rectificative à la place\\.$`))]);
      expect(KC.declarationMensuelle(l, M(m)).complement).toEqual([]);
    }
    const cloture = () => KC.controlesCloture(l, { aujourdhui: '2029-06-02' }).find((c) => c.id === 'declarations');
    expect(cloture()?.detail).toMatch(/^3 déclarations déposées ne correspondent plus au livre : .*La différence se déclare en avril 2029/);
    // Avril déposé avec elle : plus rien à faire, et janvier garde ses chiffres.
    deposer(l, M(4), '2029-05-14');
    expect([echecs(l, M(1)), cloture()?.ok, lire(l, M(1)), lire(l, M(4))]).toEqual([[], true, avant, [546.238, 419.768, 410.463, 0, 283.993]]);
    // Une pièce de janvier de plus : elle attend mai, et avril ne bouge pas.
    l.ecritures.push(achat(M(1), 10.111));
    expect([echecs(l, M(4)), lire(l, M(4))]).toEqual([[], [546.238, 419.768, 410.463, 0, 283.993]]);
    expect(lire(l, M(5))).toEqual([0, 10.111, 283.993, 0, 294.104]);
    expect(tva(l, M(5)).map((x) => x.libelle)).toContain('Dont la TVA des mois déjà déposés, saisie après le dépôt');
  });

  it('un mois déposé qui payait : la TVA retrouvée baisse le mois suivant, sans complément ni double compte', () => {
    const l = livreAvec([vente(M(1), 532.368), achat(M(1), 370.4), vente(M(2), 493.182), achat(M(2), 385.805)]);
    deposer(l, M(1), '2029-02-20');
    l.ecritures.push(achat(M(1), 7.333));
    expect([lire(l, M(1)), KC.declarationMensuelle(l, M(1)).complement]).toEqual([[532.368, 370.4, 0, 161.968, 0], []]);
    expect(lire(l, M(2))).toEqual([493.182, 393.138, 0, 100.044, 0]);
    expect(tva(l, M(2))[2]?.libelle).toBe('Dont la TVA de janvier, saisie après le dépôt');
    ecrire(l, M(2));
    expect(['4366', '4367', '4365'].map((c) => solde(l, c))).toEqual([0, 0, -262012]);
  });

  it('une vente, un timbre et une retenue arrivés après le dépôt se déclarent le mois suivant, chacun sur sa ligne', () => {
    const l = livreAvec([vente(M(1), 532.368), achat(M(1), 370.4), timbre(M(1), 3), loyer(M(1), 120), vente(M(2), 493.182), achat(M(2), 385.805), timbre(M(2), 2), loyer(M(2), 120)]);
    deposer(l, M(1), '2029-02-20');
    l.ecritures.push(vente(M(1), 19.019), timbre(M(1), 1), loyer(M(1), 45.5));
    // Janvier garde ses chiffres : ni complément, ni compte de TVA « pas soldé ».
    expect([lire(l, M(1)), KC.declarationMensuelle(l, M(1)).complement]).toEqual([[532.368, 370.4, 0, 161.968, 0], []]);
    expect(echecs(l, M(1)).map((x) => x.split(' :')[0])).toEqual(['depot-perime']);
    const d = KC.declarationMensuelle(l, M(2));
    expect([lire(l, M(2)), d.cases.timbre?.montant, d.cases.retenuesOperees?.montant, d.cases.aDecaisser?.montant]).toEqual([[512.201, 385.805, 0, 126.396, 0], 3, 165.5, 294.896]);
    expect(rubrique(l, M(2), 'rs').map((x) => [x.libelle.slice(0, 26), x.montant])).toEqual([['Autres retenues opérées (h', 120], ['Retenues de janvier, saisi', 45.5]]);
    expect(rubrique(l, M(2), 'timbre').map((x) => [x.libelle, x.montant])).toEqual([['Droit de timbre sur les factures', 3], ['Dont le timbre de janvier, saisi après le dépôt', 1]]);
    expect(KC.formulaireMensuel(l, d).recap.slice(0, 1).map((x) => x.montant)).toEqual([165.5]);
    ecrire(l, M(2));
    expect([['4366', '4367', '4368', '4352'].map((c) => solde(l, c)), solde(l, '4365'), echecs(l, M(2))]).toEqual([[0, 0, 0, 0], -(161968 + 123000 + 294896), []]);
  });

  it('un avoir arrivé après le dépôt reprend sa TVA le mois suivant ; la ligne dit « corrigée »', () => {
    const l = epicerie();
    l.ecritures.push(e('2029-02-27', 'AC', [['401000', 47.6, 0], ['607000', 0, 40], ['436600', 0, 7.6]]));
    expect(lire(l, M(4))).toEqual([546.238, 400.768, 410.463, 0, 264.993]);
    expect(tva(l, M(4))[2]).toMatchObject({ libelle: 'Dont la TVA de février, corrigée après le dépôt', montant: -7.6 });
  });

  it('un mois déposé sans son écriture : elle s\'écrit avec les chiffres déposés, et le reste attend le mois ouvert', () => {
    const l = livreAvec([vente(M(1), 532.368), achat(M(1), 370.4), vente(M(2), 493.182), achat(M(2), 385.805)]);
    deposer(l, M(1), '2029-02-20', false);
    l.ecritures.push(vente(M(1), 19.019), achat(M(1), 7.333));
    const avant = lire(l, M(2));
    expect(avant).toEqual([512.201, 393.138, 0, 119.063, 0]);
    ecrire(l, M(1));
    expect([solde(l, '4365'), solde(l, '4367'), lire(l, M(2))]).toEqual([-161968, -(19019 + 493182), avant]);
    ecrire(l, M(2));
    expect(['4366', '4367', '4365'].map((c) => solde(l, c))).toEqual([0, 0, -281031]);
  });

  it('avril déposé par la version d\'avant (la TVA retrouvée comptée dans son crédit) : elle ne se déduit pas deux fois', () => {
    const l = epicerie();
    releves(l);
    ecrire(l, M(4));
    const d = KC.declarationMensuelle(l, M(4)), cases = Object.fromEntries(Object.entries(d.cases).filter(([k]) => !/Retard$/.test(k)));
    l.declarations.push({ periode: M(4), type: 'mensuelle', deposee: { le: '2029-05-14' }, cases: { ...cases, tvaDeductible: { montant: 411.218 }, creditReporte: { montant: 419.013 } } });
    expect([lire(l, M(4)), KC.declarationMensuelle(l, M(4)).ecart, lire(l, M(5))]).toEqual([[546.238, 411.218, 419.013, 0, 283.993], [], [0, 0, 283.993, 0, 283.993]]);
  });

  it('l\'entreprise compare ses pièces à ce que le cabinet a déclaré de CE mois, sans la part des mois d\'avant', () => {
    const C = ecranDeLaPlateforme('core.js') as { DEFAULT_DATA: object; DEFAULT_COMPANY: object; declarationsDuCabinet: (d: object, c: object, a: string, l: unknown[], j: string) => { periode: string; ecarts: { cle: string; ecart: number }[] }[] };
    const data = { ...C.DEFAULT_DATA, movements: [], fiscalDeadlines: [] }, avril = (cases: object) => C.declarationsDuCabinet(data, { ...C.DEFAULT_COMPANY, vatRegime: 'reel' }, '2029',
      [{ type: 'mensuelle', periode: '2029-04', cases, deposee: { le: '2029-05-14', reference: '' }, payee: { le: '' } }], '2029-06-02').find((x) => x.periode === '2029-04')?.ecarts.map((x) => [x.cle, x.ecart]);
    expect(avril({ tvaCollectee: '0.000', tvaDeductible: '8.550', tvaDeductibleRetard: '8.550' })).toEqual([]);
    expect(avril({ tvaCollectee: '0.000', tvaDeductible: '8.550' })).toEqual([['tvaDeductible', -8.55]]);
  });

  it('un dépôt noté sans déclaration préparée ici ne change rien au calcul', () => {
    const l = livreAvec([vente(M(1), 532.368), achat(M(1), 370.4), vente(M(2), 493.182), achat(M(2), 585.805)]);
    const avant = [lire(l, M(1)), lire(l, M(2)), lire(l, M(3))];
    l.declarations.push({ periode: M(1), type: 'mensuelle', deposee: { le: '2029-02-20' }, cases: { aDecaisser: { montant: 50 } } });
    expect([lire(l, M(1)), lire(l, M(2)), lire(l, M(3))]).toEqual(avant);
  });

  // Chaque dossier : cinq mois de ventes, d'achats, d'avoirs et de timbres, déposés l'un après l'autre (certains sans leur
  // écriture, passée plus tard) ; des pièces arrivent n'importe quand, dans un mois déposé ou non. L'attendu se tient à la
  // main : ce qui a été déposé ne bouge plus, et ce qui est arrivé depuis entre dans le premier mois ouvert.
  it('un tirage de cent cinquante dossiers : chaque dépôt garde ses chiffres, et rien ne se perd ni ne se compte deux fois', () => {
    let g = Number(process.env.GRAINE) || 394;
    const alea = (n: number) => { g = (g * 1103515245 + 12345) % 2147483648; return Math.floor((g / 2147483648) * n); };
    const de = (max: number) => (1 + alea(max)) / 1000;
    for (let k = 0; k < (Number(process.env.TIRAGES) || 150); k += 1) {
      const depart = alea(3) ? 0 : de(400000), l = livreAvec(depart ? [ouverture(depart)] : []);
      // Un crédit repris au 436700, rangé un jour ou l'autre, dans un mois déposé ou non : il compte dès le premier mois ouvert.
      let repris = alea(2) ? de(400000) : 0;
      if (repris) l.ecritures.push(e('2029-01-01', 'AN', [['436700', repris, 0], ['101000', 0, repris]]));
      const vu = Array.from({ length: 6 }, () => ({ coll: 0, ded: 0, timbre: 0 })); // ce que le livre porte, en millimes
      const piece = (m: number) => {
        const v = vu[m] as { coll: number; ded: number; timbre: number }, t = de(300000), sens = alea(6) ? 1 : -1;
        if (alea(4) === 0) { l.ecritures.push(timbre(M(m), 1)); v.timbre += 1000; }
        if (alea(2)) { l.ecritures.push(sens > 0 ? achat(M(m), t) : e(`${M(m)}-27`, 'AC', [['401000', t * 2, 0], ['607000', 0, t], ['436600', 0, t]])); v.ded += sens * mille(t); }
        else { l.ecritures.push(sens > 0 ? vente(M(m), t) : e(`${M(m)}-27`, 'VT', [['411000', 0, t * 2], ['706000', t, 0], ['436700', t, 0]])); v.coll += sens * mille(t); }
      };
      let credit = mille(depart), paye = 0;
      const pris = { coll: 0, ded: 0, timbre: 0 }, deposes: { m: string; cases: (number | null | undefined)[] }[] = [], aEcrire: string[] = [];
      for (let m = 1; m <= 5; m += 1) {
        for (let i = alea(4); i > 0; i -= 1) piece(m);
        for (let i = alea(3); i > 0; i -= 1) piece(1 + alea(m)); // et en retard, dans n'importe quel mois commencé
        if (repris && alea(3) === 0) {
          l.ecritures.push(e(`${M(1 + alea(m))}-${['01', '15', '28'][alea(3)]}`, 'OD', [['436400', repris, 0], ['436700', 0, repris]]));
          credit += mille(repris); repris = 0;
        }
        // L'attendu : tout ce que le livre porte jusqu'ici, moins ce que les dépôts d'avant ont pris.
        const jusque = (c: 'coll' | 'ded' | 'timbre') => vu.slice(0, m + 1).reduce((t, x) => t + x[c], 0) - pris[c];
        const [coll, ded, tb] = [jusque('coll'), jusque('ded'), jusque('timbre')], net = coll - ded - credit;
        const attendu = [coll, ded, credit, Math.max(0, net), Math.max(0, -net)];
        const ou = `dossier ${k}, ${M(m)}`, d = KC.declarationMensuelle(l, M(m));
        expect(CINQ.map((c) => mille(d.cases[c]?.montant)), ou).toEqual(attendu);
        expect(mille(d.cases.timbre?.montant), ou).toBe(tb);
        const tard = alea(3) === 0;
        deposer(l, M(m), '2029-12-31', !tard);
        if (tard) aEcrire.push(M(m));
        deposes.push({ m: M(m), cases: attendu });
        pris.coll += coll; pris.ded += ded; pris.timbre += tb;
        credit = Math.max(0, -net); paye += Math.max(0, net) + tb;
        if (alea(2)) for (const x of aEcrire.splice(0)) ecrire(l, x);
        // Ce qui a été déposé ne bouge plus, quoi qu'il arrive ensuite, et aucun complément ne se redemande.
        for (const x of deposes) {
          const relu = KC.declarationMensuelle(l, x.m);
          expect([CINQ.map((c) => mille(relu.cases[c]?.montant)), relu.complement], `${ou}, relu ${x.m}`).toEqual([x.cases, []]);
        }
      }
      for (const x of aEcrire) ecrire(l, x);
      expect([solde(l, '4367'), solde(l, '4368'), solde(l, '4366') + solde(l, '4364'), 0 - solde(l, '4365')], `dossier ${k}`).toEqual([mille(repris), 0, credit, paye]);
    }
  });
});
