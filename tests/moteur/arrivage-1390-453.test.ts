// Le coût de revient d'un arrivage (1.390.453 ; docs/achats.md) : le calcul de l'écran, sur les chiffres du dessin approuvé par Skander le
// 27/12/2026 (inventés). Ce que l'écran annonce est ce que le stock comptera une fois les pièces écrites : les deux se comparent ici.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Ligne = { cle: string; k: string; nom: string; qui: string; ht: number; taux: number; piece: string; fige: string };
type Etat = { declaration: string; date: string; dateAvant: string; cours: number | ''; lignes: Ligne[]; ailleurs: { piece: string; montant: number }[]; tvaDouane: number; avance: number; douaneFigee: string;
  avanceDansPrix: boolean; arrondi: number; marge: number | ''; prix: Record<string, { mode: string; valeur: number }> };
type LigneAchat = { label: string; unitPrice: number; vatRate: number; frais: string; douane?: string; tvaDouane?: number };
type Piece = { id: string; exchangeRate?: number; supplierId: string; number: string; date: string; dueDate: string; approchePour: string; category: string; subject: string; avanceImpot?: number; payments: Obj[]; lines: LigneAchat[]; attachments: Obj[] };
type Plan = { ecrire: { piece: Piece; avant: Piece | null; change: boolean }[]; retirer: Piece[] };
type Article = { cle: string; item: Obj; label: string; code: string; qty: number; prix: number; revient: number | null; cout: number | null; suivi: boolean; attend: boolean };
type Calcul = { plan: Plan; montant: number; marchandise: number | null; frais: number; avance: number; total: number | null; coef: number | null; coefLivres: number | null; lignes: Article[]; tvaFrais: number; ailleursFacture: number };
type Donnees = { company: Obj; suppliers: Obj[]; catalog: Obj[]; purchases: Piece[]; receptions: Obj[]; closures?: Obj[] };
type Naitre = (qui: string, date: string) => Obj;
const A = ecranDeLaPlateforme('arrivage.js') as { DOUANE: string; lire: (d: Donnees, p: Piece, j: string) => Etat; autreFrais: (e: Etat) => Ligne; pieces: (d: Donnees, p: Piece, e: Etat, n: Naitre) => Plan;
  calculer: (d: Donnees, p: Piece, e: Etat, n: Naitre) => Calcul; prixDe: (a: Article, e: Etat, co: Obj, f?: number) => { ok: boolean; ht: number; ttc: number; marge: number; actuel: number; change: boolean; mode: string };
  poserPrix: (i: Obj, r: Obj, co: Obj) => Obj };
const C = ecranDeLaPlateforme('core.js') as { stockOf: (d: unknown, id: string) => { cmp: number }; purchaseTotals: (p: unknown, c: unknown) => { totalTTC: number; withholding: number; deductibleVAT: number; base: { avanceImpot: number; cout: { charge: number } } };
  etiquetteDe: (a: Obj, b: Obj, c: Obj) => number; addDays: (d: string, n: number) => string };

const JOUR = '2026-12-14';
const stock = (itemId: string, label: string, qty: number, prix: number, plus: Obj = {}) => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const base = (plus: Obj = {}): Donnees => ({
  company: { currency: 'DT', regime: 'reel', country: 'Tunisie' }, receptions: [], stockAdjustments: [], documents: [], clients: [],
  suppliers: [{ id: 'el', name: 'Éclat Lyon', country: 'France', currency: 'EUR' }, { id: 'fm', name: 'Fret Méditerranée' }, { id: 'tr', name: 'Transit Radès' }, { id: 'lc', name: 'Laboratoire Central' }, { id: 'ts', name: 'Transports du Sahel' }],
  catalog: [{ id: 'lt', code: 'LT-210', label: 'Lampe de table', tracked: true, vatRate: 19, unitPrice: 0 }, { id: 'sp', code: 'SP-118', label: 'Spot LED', tracked: true, vatRate: 19, unitPrice: 0 }, { id: 'am', code: 'AM-402', label: 'Applique murale', tracked: true, vatRate: 19, unitPrice: 0 }],
  purchases: [{ id: 'p1', kind: 'facture', number: 'EL-4417', date: '2026-12-10', supplierId: 'el', currency: 'EUR', exchangeRate: 3.35, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [],
    lines: [stock('lt', 'Lampe de table', 600, 4), stock('sp', 'Spot LED', 1000, 5.2), stock('am', 'Applique murale', 550, 8)], ...plus }],
} as unknown as Donnees);
let suite = 0;
const naitre: Naitre = (qui, date) => ({ id: `n${++suite}`, kind: 'facture', supplierId: qui, number: '', date, dueDate: C.addDays(date, qui === 'tr' ? 15 : 30), fees: 0, withholdingRate: qui === 'tr' ? 1 : 0, tvaRecuperable: true, currency: 'DT', exchangeRate: 1, payments: [], attachments: [], lines: [], createdAt: suite });
const p1 = (d: Donnees) => d.purchases[0] as Piece;
const taper = (e: Etat, k: string, ht: number, qui?: string, taux?: number) => { const l = e.lignes.find((x) => x.k === k) as Ligne; l.ht = ht; if (qui != null) l.qui = qui; if (taux != null) l.taux = taux; return l; };
// Les frais du dessin : 18 200,000 hors taxe, 357,200 de TVA récupérée, 10 465,200 de TVA et 5 508,000 d'avance d'impôt à la douane.
function dessin(d: Donnees) {
  const e = A.lire(d, p1(d), JOUR);
  Object.assign(e, { declaration: 'IM4 · 2026/118204', cours: 3.4, tvaDouane: 10465.2, avance: 5508, arrondi: 0.1, marge: 30 });
  taper(e, 'droits', 14280); taper(e, 'transport', 2040, 'fm'); taper(e, 'transitaire', 680, 'tr', 19); taper(e, 'analyses', 820, 'lc', 19); taper(e, 'livraison', 380, 'ts', 19);
  return e;
}
// Enregistrer, comme la page : les pièces écrites, les vides enlevées, le cours sur l'achat, la déclaration sur l'arrivage.
function ranger(d: Donnees, e: Etat) {
  const plan = A.pieces(d, p1(d), e, naitre), out = new Set(plan.retirer.map((x) => x.id)), deja = new Set(d.purchases.map((x) => x.id));
  const ecrites = new Map(plan.ecrire.map((x) => [x.piece.id, x.piece]));
  d.purchases = d.purchases.filter((x) => !out.has(x.id)).map((x) => ecrites.get(x.id) || x).concat(plan.ecrire.filter((x) => !deja.has(x.piece.id)).map((x) => x.piece));
  Object.assign(p1(d), { exchangeRate: e.cours, arrivage: { declaration: e.declaration, date: e.date, avanceDansPrix: e.avanceDansPrix, arrondi: e.arrondi, marge: e.marge, prix: e.prix } });
  return plan;
}

describe('le coût de revient d\'un arrivage (1.390.453)', () => {
  it('les chiffres du dessin : 12 000 euros à 3,400 et 18 200 de frais font 4,917 dinars l\'euro', () => {
    const d = base(), e = dessin(d), c = A.calculer(d, p1(d), e, naitre);
    expect({ montant: c.montant, marchandise: c.marchandise, frais: c.frais, total: c.total, coef: c.coef, tva: c.tvaFrais, avance: c.avance }).toEqual({ montant: 12000, marchandise: 40800, frais: 18200, total: 59000, coef: 4.917, tva: 357.2, avance: 5508 });
    expect(c.lignes.map((x) => [x.code, x.qty, x.prix, x.revient])).toEqual([['LT-210', 600, 4, 19.667], ['SP-118', 1000, 5.2, 25.567], ['AM-402', 550, 8, 39.333]]);
    expect(p1(d).exchangeRate).toBe(3.35);
  });

  it('une pièce par personne payée, chacune à sa place : la TVA de la douane et l\'avance d\'impôt restent hors du coût', () => {
    const d = base(), e = dessin(d);
    taper(e, 'assurance', 150, 'tr', 0);
    const plan = ranger(d, e), par = (q: string) => plan.ecrire.filter((x) => x.piece.supplierId === q).map((x) => x.piece);
    expect(plan.ecrire.map((x) => x.piece.supplierId)).toEqual([A.DOUANE, 'fm', 'tr', 'lc', 'ts']);
    const douane = par(A.DOUANE)[0] as Piece, transit = par('tr')[0] as Piece;
    expect([douane.number, douane.date, douane.approchePour, douane.category, douane.subject]).toEqual(['IM4 · 2026/118204', JOUR, 'p1', 'Douane et transit', 'Frais de l\'arrivage EL-4417']);
    expect(douane.lines.map((l) => [l.label, l.unitPrice, l.douane, l.tvaDouane])).toEqual([['Droits de douane', 14280, 'droits', undefined], ['TVA à la douane', 0, 'tva', 10465.2]]);
    const t = C.purchaseTotals(douane, d.company);
    expect([t.totalTTC, t.deductibleVAT, t.base.avanceImpot, t.base.cout.charge, t.withholding]).toEqual([30253.2, 10465.2, 5508, 14280, 0]);
    // Le transitaire a deux lignes sur UNE facture, son échéance et sa retenue à lui, aucun numéro inventé.
    expect([transit.lines.map((l) => [l.label, l.unitPrice, l.vatRate]), transit.dueDate, transit.number]).toEqual([[['Transitaire', 680, 19], ['Assurance', 150, 0]], '2026-12-29', '']);
    expect(C.purchaseTotals(transit, d.company).withholding).toBe(9.592); // 1 % de 959,200
  });

  it('ce que l\'écran annonce est ce que le stock compte une fois enregistré, et le rouvrir ne change rien', () => {
    const d = base(), e = dessin(d), c = A.calculer(d, p1(d), e, naitre);
    ranger(d, e);
    expect(['lt', 'sp', 'am'].map((id) => C.stockOf(d, id).cmp)).toEqual(c.lignes.map((x) => x.revient));
    const e2 = A.lire(d, p1(d), '2027-03-01'), plan = A.pieces(d, p1(d), e2, naitre);
    expect([e2.declaration, e2.date, e2.cours, e2.tvaDouane, e2.avance, e2.marge, e2.arrondi]).toEqual(['IM4 · 2026/118204', JOUR, 3.4, 10465.2, 5508, 30, 0.1]);
    expect(e2.lignes.map((l) => [l.k, l.ht])).toEqual([['droits', 14280], ['transport', 2040], ['transitaire', 680], ['assurance', 0], ['analyses', 820], ['magasinage', 0], ['livraison', 380]]);
    expect([plan.ecrire.map((x) => x.change), plan.retirer]).toEqual([[false, false, false, false, false], []]);
  });

  it('un montant corrigé corrige sa pièce, une case remise à zéro l\'enlève, une personne changée la garde', () => {
    const d = base();
    ranger(d, dessin(d));
    const avant = new Map(d.purchases.map((x) => [x.supplierId, x])), fret = avant.get('fm') as Piece;
    Object.assign(fret, { number: 'BL-77', attachments: [{ file: 'bl.pdf' }] });
    const e = A.lire(d, p1(d), JOUR);
    taper(e, 'transitaire', 700); taper(e, 'analyses', 0); taper(e, 'transport', 2040, 'ts2'); taper(e, 'magasinage', 90, 'ts', 7);
    const plan = A.pieces(d, p1(d), e, naitre), dit = plan.ecrire.map((x) => [x.piece.supplierId, x.piece.id === (x.avant || {} as Piece).id, x.change]);
    expect(dit).toEqual([[A.DOUANE, true, false], ['tr', true, true], ['ts', true, true], ['ts2', true, true]]);
    expect(plan.retirer.map((x) => x.supplierId)).toEqual(['lc']);
    const change = plan.ecrire.find((x) => x.piece.supplierId === 'ts2')?.piece as Piece, sahel = plan.ecrire.find((x) => x.piece.supplierId === 'ts')?.piece as Piece;
    expect([change.id, change.number, change.attachments]).toEqual([fret.id, 'BL-77', [{ file: 'bl.pdf' }]]);
    expect(sahel.lines.map((l) => [l.label, l.unitPrice, l.vatRate])).toEqual([['Livraison en camion', 380, 19], ['Magasinage au port', 90, 7]]);
  });

  it('une pièce réglée, d\'un mois clôturé ou saisie sur sa page se lit sans se retoucher, et compte', () => {
    const d = base();
    ranger(d, dessin(d));
    const de = (q: string) => d.purchases.find((x) => x.supplierId === q) as Piece;
    de('fm').payments = [{ id: 'r', date: '2026-12-15', amount: 2040 }];
    de(A.DOUANE).payments = [{ id: 'r2', date: '2026-12-14', amount: 30253.2 }];
    d.purchases.push({ ...(naitre('lc', '2026-12-16') as Obj), id: 'main', number: 'F-9', approchePour: 'p1', lines: [{ label: 'Certificat', qty: 2, unitPrice: 50, vatRate: 19, destination: 'charge', deductible: true }] } as unknown as Piece);
    const e = A.lire(d, p1(d), JOUR);
    expect(e.lignes.filter((l) => l.fige).map((l) => [l.k, l.fige, l.ht])).toEqual([['droits', 'réglée', 14280], ['transport', 'réglée', 2040]]);
    expect([e.douaneFigee, e.ailleurs.map((x) => [x.piece, x.montant])]).toEqual(['réglée', [['main', 100]]]);
    e.tvaDouane = 1; e.avance = 1;
    const plan = A.pieces(d, p1(d), e, naitre);
    expect([plan.ecrire.map((x) => [x.piece.supplierId, x.change]), plan.retirer]).toEqual([[['tr', false], ['lc', false], ['ts', false]], []]);
    expect(A.calculer(d, p1(d), e, naitre)).toMatchObject({ frais: 18300, avance: 5508 });
  });

  it('changer la date de la déclaration déplace les pièces nées ce jour-là, pas celle qu\'on a redatée', () => {
    const d = base();
    ranger(d, dessin(d));
    (d.purchases.find((x) => x.supplierId === 'ts') as Piece).date = '2026-12-18';
    const e = A.lire(d, p1(d), JOUR);
    e.date = '2026-12-12';
    expect(A.pieces(d, p1(d), e, naitre).ecrire.map((x) => [x.piece.supplierId, x.piece.date, x.piece.dueDate])).toEqual([[A.DOUANE, '2026-12-12', '2027-01-11'], ['fm', '2026-12-12', '2027-01-11'], ['tr', '2026-12-12', '2026-12-27'], ['lc', '2026-12-12', '2027-01-11'], ['ts', '2026-12-18', '2027-01-13']]);
  });

  it('compter l\'avance d\'impôt dans le coût ne touche que les prix : le stock et les pièces restent les mêmes', () => {
    const d = base(), e = dessin(d), sans = A.calculer(d, p1(d), e, naitre);
    e.avanceDansPrix = true;
    const c = A.calculer(d, p1(d), e, naitre);
    // 59 000 + 5 508 = 64 508, soit 5,376 l'euro ; la lampe à 4,000 : 21,503 pour ses prix, 19,667 dans les livres.
    expect([c.total, c.coef, c.coefLivres, c.lignes[0]?.cout, c.lignes[0]?.revient]).toEqual([64508, 5.376, 4.917, 21.503, 19.667]);
    expect(c.plan.ecrire.map((x) => x.piece.lines)).toEqual(sans.plan.ecrire.map((x) => x.piece.lines));
    ranger(d, e);
    expect(C.stockOf(d, 'lt').cmp).toBe(19.667);
  });

  it('les prix : la marge demandée, le TTC arrondi au-dessus, la marge relue ; un prix d\'aujourd\'hui se lit sans bouger', () => {
    const d = base(), e = dessin(d), co = d.company;
    const [lampe, spot, applique] = A.calculer(d, p1(d), e, naitre).lignes as [Article, Article, Article];
    e.prix.am = { mode: 'marge', valeur: 25 };
    expect([lampe, spot, applique].map((a) => { const r = A.prixDe(a, e, co); return [r.ht, r.ttc, r.marge]; })).toEqual([[25.63, 30.5, 30.3], [33.277, 39.6, 30.2], [49.244, 58.6, 25.2]]);
    // Un prix TTC tapé reste celui-là, et dit la marge qu'il laisse.
    e.prix.lt = { mode: 'ttc', valeur: 28 };
    expect(A.prixDe(lampe, e, co)).toMatchObject({ ttc: 28, ht: 23.529, marge: 19.6, change: true });
    Object.assign(spot.item, { unitPrice: 31, prixEtiquette: 0 });
    expect(A.prixDe(spot, e, co)).toMatchObject({ mode: 'ttc', ttc: 36.89, marge: 21.3, actuel: 36.89, change: false });
    const pose = A.poserPrix({ ...lampe.item, sansEtiquette: true }, A.prixDe(lampe, e, co), co);
    expect([pose.prixEtiquette, pose.unitPrice, 'sansEtiquette' in pose, C.etiquetteDe(pose, pose, co)]).toEqual([28, 23.529, false, 28]);
    expect(A.prixDe(lampe, { ...e, prix: {} }, { ...co, taxRegime: 'forfaitaire' })).toMatchObject({ ht: 25.6, ttc: 25.6 });
  });

  it('le deuxième arrivage retrouve les personnes et les taux du premier ; le premier n\'invente rien', () => {
    const d = base(), neuf = A.lire(d, p1(d), JOUR);
    expect(neuf.lignes.map((l) => [l.k, l.qui, l.ht, l.taux])).toEqual([['droits', A.DOUANE, 0, 0], ['transport', '', 0, 0], ['transitaire', '', 0, 19], ['assurance', '', 0, 0], ['analyses', '', 0, 19], ['magasinage', '', 0, 19], ['livraison', '', 0, 19]]);
    ranger(d, dessin(d));
    d.purchases.unshift({ ...p1(d), id: 'p2', number: 'EL-4500', date: '2027-01-20', arrivage: undefined } as unknown as Piece);
    const e = A.lire(d, p1(d), '2027-01-22');
    expect(e.lignes.map((l) => [l.k, l.qui, l.ht, l.taux])).toEqual([['droits', A.DOUANE, 0, 0], ['transport', 'fm', 0, 0], ['transitaire', 'tr', 0, 19], ['assurance', '', 0, 0], ['analyses', 'lc', 0, 19], ['magasinage', '', 0, 19], ['livraison', 'ts', 0, 19]]);
    expect([e.declaration, e.tvaDouane, A.pieces(d, p1(d), e, naitre).ecrire]).toEqual(['', 0, []]);
  });

  it('une facture en dinars, un cours qui manque, un transport écrit sur la facture elle-même', () => {
    const d = base({ currency: 'DT', exchangeRate: 1 }), e = A.lire(d, p1(d), JOUR);
    taper(e, 'transport', 3000, 'fm');
    expect(A.calculer(d, p1(d), e, naitre)).toMatchObject({ marchandise: 12000, total: 15000, coef: 1.25 });
    const f = base({ exchangeRate: '' }), g = A.lire(f, p1(f), JOUR);
    taper(g, 'transport', 3000, 'fm');
    expect(A.calculer(f, p1(f), g, naitre)).toMatchObject({ marchandise: null, total: null, coef: null, frais: 3000 });
    const x = base(); p1(x).lines.push({ label: 'Fret maritime', qty: 1, unitPrice: 500, vatRate: 0, destination: 'charge', deductible: true } as unknown as LigneAchat);
    const c = A.calculer(x, p1(x), dessin(x), naitre);
    expect([c.montant, c.ailleursFacture, c.marchandise, c.coef]).toEqual([12000, 500, 40800, 4.917]);
  });
});
