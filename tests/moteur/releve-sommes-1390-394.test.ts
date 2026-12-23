// 1.390.394 (Y33) — une ligne du relevé pour plusieurs mouvements : ce que l'entreprise règle ENSEMBLE, la banque le montre
// en une ligne. Cinq salaires payés en un seul ordre de virement passaient pour « absents de SkanFact », et « Créer le
// mouvement » les comptait une seconde fois. Les montants sont ceux d'un vrai mois de paie : aucun ne tombe rond.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme, hasard } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const ids = (l: Obj[]) => l.map((x) => x.id).sort();
const NETS = [2248.863, 1187.402, 962.117, 948.305, 842.943];   // 6 189,630 : le virement de masse de mars
const salaire = (id: string, net: number, date: string, mois = 'mars 2029', plus: Obj = {}) => ({ id, date, amount: -net, method: 'virement', label: `Salaire ${mois}`, party: `Salarié ${id}`, reference: '', source: 'paie', reconciled: false, ...plus });
const achat = (id: string, montant: number, date: string, party: string, plus: Obj = {}) => ({ id, date, amount: -montant, method: 'virement', label: `Règlement ${id}`, party, reference: '', source: 'achat', reconciled: false, ...plus });
const vente = (id: string, montant: number, date: string, party: string, plus: Obj = {}) => ({ id, date, amount: montant, method: 'virement', label: `Encaissement ${id}`, party, reference: '', source: 'vente', reconciled: false, ...plus });
const mars = NETS.map((n, i) => salaire(`s${i + 1}`, n, '2029-04-07'));

describe('un groupe réglé ensemble retrouve sa ligne, sans limite de nombre', () => {
  it('cinq salaires d\'un même ordre de virement : proposés ensemble, avec leur mot, et la ligne n\'est plus absente', () => {
    const r = C.apparierReleve([{ date: '2029-04-09', montant: -6189.63, libelle: 'VIREMENT DE MASSE SALAIRES MARS' }], [...mars, achat('loyer', 1350, '2029-04-05', 'Bailleur')], 5);
    expect(r.remises).toHaveLength(1);
    expect(ids(r.remises[0].mouvements)).toEqual(['s1', 's2', 's3', 's4', 's5']);
    expect(r.remises[0].quoi).toBe('5 salaires payés le 07/04/2029');
    expect([r.absentes, r.aChoisir]).toEqual([[], []]);
    expect(ids(r.restants)).toEqual(['loyer']);
  });

  it('les salaires d\'un mois payés sur deux jours, l\'avance du même ordre, les factures d\'un fournisseur, plusieurs fournisseurs, les règlements d\'un client, une même référence', () => {
    const deuxJours = NETS.map((n, i) => salaire(`s${i + 1}`, n, i < 2 ? '2029-04-07' : '2029-04-08', 'avril 2029'));
    const un = (moves: Obj[], montant: number, date = '2029-04-09') => { const r = C.apparierReleve([{ date, montant }], moves, 5); return r.remises.length === 1 ? [ids(r.remises[0].mouvements).length, r.remises[0].quoi] : r; };
    expect(un(deuxJours, -6189.63)).toEqual([5, '5 salaires d\'avril 2029']);
    expect(un([...mars, { ...salaire('av', 150.255, '2029-04-07'), source: 'avance', label: 'Avance sur salaire' }], -6339.885)).toEqual([6, '6 versements aux salariés le 07/04/2029']);
    const cinq = [311.402, 127.913, 98.777, 54.309, 41.112];   // 633,513
    expect(un([...cinq.map((m, i) => achat(`a${i}`, m, '2029-04-06', 'Quincaillerie Sousse')), achat('x', 77.7, '2029-04-06', 'STEG')], -633.513)).toEqual([5, '5 règlements à Quincaillerie Sousse le 06/04/2029']);
    expect(un(cinq.map((m, i) => achat(`a${i}`, m, '2029-04-06', `Fournisseur ${i}`)), -633.513)).toEqual([5, '5 règlements de fournisseurs le 06/04/2029']);
    expect(un(cinq.map((m, i) => vente(`v${i}`, m, '2029-04-06', 'Hôtel Marhaba')), 633.513)).toEqual([5, '5 règlements de Hôtel Marhaba le 06/04/2029']);
    expect(un(cinq.map((m, i) => vente(`v${i}`, m, `2029-04-0${i + 1}`, `Client ${i}`, { reference: 'BORD 118' })), 633.513)).toEqual([5, '5 mouvements de référence BORD 118']);
  });

  it('six chèques reçus de jours d\'affilée, déposés ensemble : proposés ; six virements du même ordre de grandeur, jamais', () => {
    const six = [311.402, 127.913, 98.777, 54.309, 41.112, 1755.845];
    const recus = (method: string) => [vente('vieux', 500.5, '2029-04-01', 'A', { method }), ...six.map((m, i) => vente(`k${i}`, m, `2029-04-0${2 + Math.floor(i / 2)}`, `Client ${i}`, { method })), vente('apres', 91.05, '2029-04-06', 'B', { method })];
    const ligne = [{ date: '2029-04-08', montant: 2389.358 }];
    const r = C.apparierReleve(ligne, recus('cheque'), 5);
    expect(ids(r.remises[0]?.mouvements ?? [])).toEqual(['k0', 'k1', 'k2', 'k3', 'k4', 'k5']);
    expect(r.remises[0].quoi).toBe('6 chèques reçus du 02/04/2029 au 04/04/2029');
    // Une suite de jours prend des jours ENTIERS : la moitié des chèques du 4 ne fait pas une remise.
    expect(C.apparierReleve([{ date: '2029-04-08', montant: 633.513 }], recus('cheque'), 5).remises).toHaveLength(0);
    expect(C.apparierReleve(ligne, recus('virement'), 5).remises).toHaveLength(0);
  });

  it('un salaire déjà pointé, ou payé hors des vingt jours, casse le groupe : la ligne ne se devine plus', () => {
    const ligne = [{ date: '2029-04-09', montant: -6189.63 }];
    expect(C.apparierReleve(ligne, mars.map((m, i) => (i ? m : { ...m, reconciled: true })), 5).absentes).toHaveLength(1);
    expect(C.apparierReleve([{ date: '2029-04-28', montant: -6189.63 }], mars, 5).absentes).toHaveLength(1);
    expect(C.apparierReleve([{ date: '2029-04-27', montant: -6189.63 }], mars, 5).absentes).toHaveLength(0);
    // Le reste du groupe, lui, se retrouve : quatre salaires sur l'ordre, le cinquième payé à part.
    const reste = C.apparierReleve([{ date: '2029-04-08', montant: -2248.863 }, { date: '2029-04-09', montant: -3940.767 }], mars, 5);
    expect([reste.paires.length, ids(reste.remises[0]?.mouvements ?? [])]).toEqual([1, ['s2', 's3', 's4', 's5']]);
  });
});

describe('plusieurs réponses justes : la personne choisit', () => {
  it('deux ordres du même total : les deux se montrent, aucun ne se prend, et la ligne n\'est pas dite absente', () => {
    const avril = NETS.map((n, i) => salaire(`t${i + 1}`, n, '2029-04-12', 'avril 2029'));
    const r = C.apparierReleve([{ date: '2029-04-13', montant: -6189.63 }], [...mars, ...avril], 5);
    expect([r.remises, r.absentes]).toEqual([[], []]);
    expect(r.aChoisir).toHaveLength(1);
    expect(r.aChoisir[0].choix.map((x: Obj) => x.quoi)).toEqual(expect.arrayContaining(['5 salaires payés le 07/04/2029', '5 salaires payés le 12/04/2029']));
    expect(r.restants).toHaveLength(10);
  });

  it('une ligne qui en prend un départage l\'autre : le choix qui reste se propose', () => {
    // 300,250 se fait de deux façons (a+b, c+d) ; la ligne du 24, elle, ne peut être que « a » : il ne reste que c+d.
    const mv = (id: string, date: string, amount: number) => ({ id, date, amount, reconciled: false });
    const moves = [mv('a', '2029-04-20', 100.125), mv('b', '2029-04-21', 200.125), mv('c', '2029-04-22', 150.125), mv('d', '2029-04-23', 150.125), mv('e', '2029-04-24', 11.007)];
    const r = C.apparierReleve([{ date: '2029-04-23', montant: 300.25 }, { date: '2029-04-24', montant: 111.132 }], moves, 5);
    expect(r.aChoisir).toEqual([]);
    expect(r.remises.map((x: Obj) => ids(x.mouvements)).sort()).toEqual([['a', 'e'], ['c', 'd']]);
  });

  it('une entrée et une sortie ne se compensent pas dans une somme', () => {
    const mv = (id: string, date: string, amount: number) => ({ id, date, amount, reconciled: false });
    const r = C.apparierReleve([{ date: '2029-04-10', montant: 200.25 }], [mv('sortie', '2029-04-10', -200.125), mv('a', '2029-04-09', 100.125), mv('b', '2029-04-08', 300.25)], 5);
    expect([r.remises, r.aChoisir, r.absentes.length]).toEqual([[], [], 1]);
  });

  it('au-delà de quatre réponses, quatre se montrent et le reste se dit', () => {
    const moves = Array.from({ length: 6 }, (_, i) => ({ id: `m${i}`, date: '2029-04-10', amount: 50.005, reconciled: false }));
    const r = C.apparierReleve([{ date: '2029-04-10', montant: 100.01 }], moves, 5);
    expect([r.aChoisir[0].choix.length, r.aChoisir[0].autres]).toEqual([4, true]);
  });
});

describe('avant de créer un mouvement, on regarde si l\'argent est déjà là', () => {
  it('un seul mouvement du même montant loin de la date, ou un ordre de virement vieux de six semaines : la question les montre', () => {
    const seul = C.sommesPourLigne({ date: '2029-04-28', montant: -1350 }, [achat('loyer', 1350, '2029-04-05', 'Bailleur'), ...mars]);
    expect(seul.choix.map((x: Obj) => ids(x.mouvements))).toEqual([['loyer']]);
    const vieux = C.sommesPourLigne({ date: '2029-05-20', montant: -6189.63 }, mars);
    expect(vieux).toMatchObject({ deja: false, autres: false, choix: [{ quoi: '5 salaires payés le 07/04/2029' }] });
    expect(C.sommesPourLigne({ date: '2029-04-28', montant: -18.5 }, mars).choix).toEqual([]);
    expect(C.sommesPourLigne({ date: '2029-07-28', montant: -6189.63 }, mars).choix).toEqual([]);
  });

  it('le même relevé importé deux fois : la ligne des salaires est déjà pointée, pas absente ; et la question le dit encore', () => {
    const pointes = mars.map((m) => ({ ...m, reconciled: true }));
    const r = C.apparierReleve([{ date: '2029-04-09', montant: -6189.63 }], pointes, 5);
    expect([r.absentes.length, r.dejaPointees.length]).toEqual([0, 1]);
    const q = C.sommesPourLigne({ date: '2029-04-09', montant: -6189.63 }, pointes);
    expect([q.deja, q.choix.length]).toEqual([true, 1]);
    // Un loyer pointé il y a trois semaines pose la question ; celui du mois passé, au même montant, non.
    const loyer = (date: string) => [{ ...achat('loyer', 1350, date, 'Bailleur'), reconciled: true }];
    expect([C.sommesPourLigne({ date: '2029-04-28', montant: -1350 }, loyer('2029-04-05')).deja, C.sommesPourLigne({ date: '2029-04-05', montant: -1350 }, loyer('2029-03-05')).choix]).toEqual([true, []]);
  });
});

it('cinq cents lignes face à cinq mille mouvements : la recherche ne se sent pas, et tout ce qui est pris fait sa ligne', () => {
  const h = hasard(394), jour = (n: number) => new Date(Date.UTC(2029, 0, 1 + n)).toISOString().slice(0, 10);
  const montant = () => Math.round((20 + h.suivant() * 4000) * 1000) / 1000;
  const moves: Obj[] = Array.from({ length: 5000 }, (_, i) => {
    const d = jour(Math.floor(h.suivant() * 365)), m = montant();
    return i % 3 ? vente(`v${i}`, m, d, `Client ${i % 40}`, { method: i % 2 ? 'cheque' : 'virement' }) : achat(`a${i}`, m, d, `Fournisseur ${i % 25}`);
  });
  const lignes = Array.from({ length: 500 }, (_, i) => ({ date: jour(Math.floor(i * 0.73)), montant: (i % 2 ? 1 : -1) * montant(), libelle: `LIGNE ${i}` }));
  const t0 = performance.now();
  const r = C.apparierReleve(lignes, moves, 5);
  const duree = performance.now() - t0;
  expect(r.paires.length + r.dejaPointees.length + r.remises.length + r.remisesCarte.length + r.aChoisir.length + r.absentes.length).toBe(500);
  for (const x of r.remises) expect(C.round3(x.mouvements.reduce((s: number, m: Obj) => s + m.amount, 0))).toBe(x.ligne.montant);
  const pris = [...r.paires.map((x: Obj) => x.mouvement), ...r.remises.flatMap((x: Obj) => x.mouvements)].map((m: Obj) => m.id);
  expect(new Set(pris).size).toBe(pris.length);
  expect(duree, `${Math.round(duree)} ms`).toBeLessThan(3000);
}, 30_000);

describe('un lot de cartes fermé en cours de journée (1.390.396)', () => {
  const carte = (id: string, montant: number, date: string) => vente(id, montant, date, `Passant ${id}`, { method: 'carte' });
  const ligne = (montant: number, date = '2026-12-04') => ({ date, montant, libelle: 'REMISE TPE' });
  const JOUR = [carte('v1', 212.45, '2026-12-04'), carte('v2', 187.3, '2026-12-04'), carte('v3', 38.905, '2026-12-04')];

  it('deux ventes sur trois font la ligne, au millime : elles seules se proposent, sans commission inventée', () => {
    const r = C.apparierReleve([ligne(399.75)], JOUR);
    expect(r.remises.map((x: Obj) => [ids(x.mouvements), x.quoi])).toEqual([[['v1', 'v2'], '2 ventes par carte']]);
    expect([r.remisesCarte, r.absentes, r.aChoisir]).toEqual([[], [], []]);
    expect(ids(r.restants)).toEqual(['v3']);
  });

  it('un jour entier moins sa commission passe d\'abord ; une carte ne se mêle jamais à un virement', () => {
    const entier = C.apparierReleve([ligne(431.62)], JOUR);
    expect(entier.remisesCarte.map((x: Obj) => [ids(x.mouvements), x.commission])).toEqual([[['v1', 'v2', 'v3'], 7.035]]);
    const mele = C.apparierReleve([ligne(251.355)], [JOUR[0], { ...JOUR[2], method: 'virement' }]);
    expect([mele.remises, mele.remisesCarte, mele.absentes.length]).toEqual([[], [], 1]);
  });

  it('la vente laissée au lendemain pèse moins de 5 % du jour : le lot exact passe avant une commission inventée, et le lendemain se retrouve', () => {
    const v = [carte('v1', 212.45, '2026-12-04'), carte('v2', 187.3, '2026-12-04'), carte('v3', 18.5, '2026-12-04'), carte('v4', 120, '2026-12-05')];
    const r = C.apparierReleve([ligne(399.75), ligne(138.5, '2026-12-05')], v);
    expect(r.remises.map((x: Obj) => ids(x.mouvements))).toEqual([['v1', 'v2'], ['v3', 'v4']]);
    expect([r.remisesCarte, r.absentes, r.restants]).toEqual([[], [], []]);
  });

  it('avant de créer, deux virements d\'il y a un mois se retrouvent au milieu des ventes par carte, qui ne font pas une fausse question', () => {
    const cartes = Array.from({ length: 40 }, (_, i) => carte(`k${i}`, 20 + (i % 7) * 5, `2026-12-${String(5 + (i % 25)).padStart(2, '0')}`));
    const deux = [vente('A', 1250.35, '2026-12-01', 'Hôtel'), vente('B', 870.415, '2026-12-05', 'Hôtel')];
    expect(C.sommesPourLigne({ date: '2026-12-31', montant: 2120.765, libelle: 'VIR RECU' }, [...deux, ...cartes]).choix.map((c: Obj) => ids(c.mouvements))).toEqual([['A', 'B']]);
    // 95 DT reçus le 20 : quatre ventes prises dans deux mois les faisaient ; on ne regarde que les sept jours d'avant.
    const loin = [carte('l1', 45, '2026-11-20'), carte('l2', 50, '2026-11-25')];
    expect(C.sommesPourLigne({ date: '2026-12-20', montant: 95, libelle: 'VIR RECU' }, loin)).toEqual({ choix: [], autres: false, deja: false });
  });

  it('deux lots possibles : la personne choisit ; et avant de créer, la question montre les cartes', () => {
    const deux = [carte('a', 12.345, '2026-12-04'), carte('b', 45.678, '2026-12-04'), carte('c', 45.678, '2026-12-04'), carte('d', 90.12, '2026-12-04')];
    const r = C.apparierReleve([ligne(58.023)], deux);
    expect(r.aChoisir.map((x: Obj) => x.choix.map((c: Obj) => ids(c.mouvements)))).toEqual([[['a', 'b'], ['a', 'c']]]);
    expect(r.absentes).toEqual([]);
    expect(C.sommesPourLigne(ligne(58.023), deux.slice(0, 2)).choix.map((c: Obj) => ids(c.mouvements))).toEqual([['a', 'b']]);
  });
});
