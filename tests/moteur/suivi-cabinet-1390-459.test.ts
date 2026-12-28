// 1.390.459 — « Où en est ton cabinet » : l'onglet « Cabinet » de la Comptabilité, mois par mois.
//
// Skander, le 27/12/2026 : l'onglet disait qui tient le dossier, et rien de ce que le cabinet en a fait. Ce qu'on lit ici vient des livres du
// serveur (`mois`) et des déclarations du cabinet (`declarations`) ; ce qui n'a pas été lu vaut `null`, et ne s'invente pas.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const JOUR = '2026-12-20';
// Des ventes seulement, à 19 % et sans timbre : [date, hors taxe].
const entreprise = (ventes: [string, number][], plus: Obj = {}): Obj => ({
  company: { ...C.DEFAULT_COMPANY, name: 'Menuiserie', currency: 'DT', stampFee: 0, regime: 'reel' }, clients: [{ id: 'c1', name: 'Hôtel' }], suppliers: [], purchases: [], movements: [], accounts: [], recurring: [], fiscalFilings: [],
  documents: ventes.map(([date, ht], i) => ({ id: `f${i}`, type: 'facture', status: 'envoyée', number: `FAC-${i}`, clientId: 'c1', date, dueDate: date, issuedTs: 1, applyStamp: false, stampFee: 0, payments: [], lines: [{ label: 'Meuble', qty: 1, unitPrice: ht, vatRate: 19 }] })),
  fiscalDeadlines: C.DEFAULT_FISCAL_DEADLINES.map((r: Obj) => ({ ...r, active: r.id === 'tva' })), ...plus,
});
const CINQ: [string, number][] = [['2026-08-09', 1000], ['2026-09-09', 1100], ['2026-10-09', 1200], ['2026-11-09', 1300], ['2026-12-09', 1400]];
const livres = (validees: number, brouillard: number, valideeLe = '') => ({ validees, brouillard, valideeLe });
const depot = (periode: string, collectee: string, le = '', aDecaisser = collectee) => ({ type: 'mensuelle', periode, deposee: { le }, payee: { le: '' }, cases: { tvaCollectee: collectee, netAPayer: collectee, aDecaisser } });
const suivi = (d: Obj, lu: Obj, jour = JOUR) => C.suiviDuCabinet(d, d.company, { mois: null, declarations: null, debut: '2026-01-05', ...lu }, jour) as Obj[];

describe('1.390.459 — où en est le cabinet, mois par mois', () => {
  it('ses livres : le mois en cours, ce qui attend sa validation, ce qu\'il a validé et le jour, et un mois où rien n\'est écrit', () => {
    const d = entreprise(CINQ);
    const L = suivi(d, { mois: { '2026-08': livres(3, 0, '2026-09-17'), '2026-10': livres(2, 0), '2026-11': livres(1, 14), '2026-12': livres(0, 5) } });
    expect(L.map((x) => [x.periode, x.label, x.annee, x.livres, x.tva])).toEqual([
      ['2026-12', 'décembre', '2026', { etat: 'en-cours' }, null],
      // Une seule écriture de validée n'est pas un mois validé : les quatorze autres attendent.
      ['2026-11', 'novembre', '2026', { etat: 'a-valider', n: 14 }, null],
      ['2026-10', 'octobre', '2026', { etat: 'valides', le: '' }, null],
      ['2026-09', 'septembre', '2026', { etat: 'rien' }, null],
      ['2026-08', 'août', '2026', { etat: 'valides', le: '2026-09-17' }, null],
    ]);
  });

  it('sa déclaration de TVA : à venir, prête, à préparer, en retard, déposée avec ce qui reste à verser, ou avant lui', () => {
    const d = entreprise(CINQ);
    const tva = (lu: Obj, jour?: string) => suivi(d, lu, jour).map((x) => x.tva);
    // Août : 190,000 déposés, 90,000 versés ; septembre : déposé à 180,500 quand ses pièces font maintenant 209,000 ; octobre : rien de préparé.
    const D = { 2026: [depot('2026-08', '190.000', '2026-09-25'), depot('2026-09', '180.500', '2026-10-27'), depot('2026-11', '247.000')] };
    d.movements = [{ id: 'm1', kind: 'tva', sens: 'sortie', type: 'sortie', amount: 90, date: '2026-09-28', tvaPeriode: '2026-08' }];
    expect(tva({ declarations: D })).toEqual([
      { etat: 'a-venir', limite: '2027-01-28' },
      { etat: 'prete', limite: '2026-12-28' },
      { etat: 'retard', limite: '2026-11-28', preparee: false },
      { etat: 'deposee', le: '2026-10-27', resteAVerser: 180.5, change: true, limite: '2026-10-28' },
      { etat: 'deposee', le: '2026-09-25', resteAVerser: 100, change: false, limite: '2026-09-28' },
    ]);
    // Pas encore préparée, et le jour limite n'est pas passé : à préparer.
    expect(tva({ declarations: { 2026: [] } }, '2026-11-20')[1]).toEqual({ etat: 'a-preparer', limite: '2026-11-28' });
    // Le jour limite lui-même n'est pas un retard ; le lendemain, si.
    expect(tva({ declarations: D }, '2026-12-28')[1]?.etat).toBe('prete');
    expect(tva({ declarations: D }, '2026-12-29')[1]).toEqual({ etat: 'retard', limite: '2026-12-28', preparee: true });
    // Un cabinet choisi le 10 novembre n'est pas en retard des mois dont le jour limite était passé ; celui d'octobre tombe après, il est à lui.
    expect(tva({ declarations: { 2026: [] }, debut: '2026-11-10' }).map((x) => x.etat)).toEqual(['a-venir', 'a-preparer', 'retard', 'avant', 'avant']);
    // Il l'a déposée quand même : elle se dit déposée.
    expect(tva({ declarations: D, debut: '2026-11-10' }).map((x) => x.etat)).toEqual(['a-venir', 'prete', 'retard', 'deposee', 'deposee']);
  });

  it('un mois sans vente ni achat n\'a rien à déclarer ; ce qui ne lui est pas confié n\'est pas lu', () => {
    const d = entreprise([['2026-09-09', 1100], ['2026-12-09', 1400]]);
    expect(suivi(d, { declarations: { 2026: [] } }).map((x) => [x.periode, x.livres, x.tva.etat])).toEqual([
      ['2026-12', null, 'a-venir'], ['2026-11', null, 'rien'], ['2026-10', null, 'rien'], ['2026-09', null, 'retard']]);
    // Lus tous les deux absents : chaque case reste vide, aucune n'est inventée.
    expect(suivi(d, {}).map((x) => [x.livres, x.tva])).toEqual([[null, null], [null, null], [null, null], [null, null]]);
  });

  it('en janvier, il remonte dans l\'année d\'avant, douze mois au plus, et le jour limite suit le calendrier de l\'entreprise', () => {
    const d = entreprise([['2024-03-05', 500], ['2025-12-09', 1400], ['2026-01-06', 300]]);
    const L = suivi(d, { mois: {}, declarations: { 2025: [], 2026: [] }, debut: '2024-01-01' }, '2026-01-15');
    expect(L.map((x) => x.periode)).toEqual(['2026-01', '2025-12', '2025-11', '2025-10', '2025-09', '2025-08', '2025-07', '2025-06', '2025-05', '2025-04', '2025-03', '2025-02']);
    expect(L.slice(0, 2).map((x) => [x.label, x.annee, x.tva])).toEqual([['janvier', '2026', { etat: 'a-venir', limite: '2026-02-28' }], ['décembre', '2025', { etat: 'a-preparer', limite: '2026-01-28' }]]);
    // Le 15 du mois suivant pour cette entreprise-là ; et le 31, un mois qui n'en a que 28, tombe le 28.
    const le = (day: number) => entreprise([['2025-12-09', 1400]], { fiscalDeadlines: [{ id: 'tva', label: 'TVA', day, active: true }] });
    expect(C.limiteDeLaDeclaration(le(15), '2025-12')).toBe('2026-01-15');
    expect(C.limiteDeLaDeclaration(le(31), '2026-01')).toBe('2026-02-28');
  });

  it('une entreprise neuve a une ligne, son mois en cours ; les livres d\'avant ses premières pièces comptent aussi', () => {
    const d = entreprise([]);
    expect(suivi(d, { mois: {}, declarations: { 2026: [] } }).map((x) => [x.periode, x.livres.etat, x.tva.etat])).toEqual([['2026-12', 'en-cours', 'a-venir']]);
    // Le cabinet a saisi octobre dans ses livres : la première ligne part de là. Un mois à venir n'y entre pas.
    expect(suivi(d, { mois: { '2026-10': livres(0, 3), '2027-02': livres(0, 1) } }).map((x) => [x.periode, x.livres.etat])).toEqual([['2026-12', 'en-cours'], ['2026-11', 'rien'], ['2026-10', 'a-valider']]);
  });
});
