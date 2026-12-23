// 1.390.394 (N44) — la Banque du Cabinet reconnaît le paiement de ce que le livre doit : la déclaration du mois (plusieurs
// comptes), la CNSS du trimestre, le net des salaires. Les montants sont ceux de l'essai d'une collaboratrice de cabinet, sur
// un plan à six chiffres ; aucun ne tombe rond.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; piece: string; libelle: string; statut: string; contrepasseDe?: string; lignes: Ligne[] };
type Dette = { sorte: string; periode: string; nom: string; partie?: boolean; bulletins?: string[]; lignes: { compte: string; montant: number }[] };
type Livre = { plan: unknown[]; ecritures: Ecriture[]; bulletins?: unknown[] };
type DeReleve = { date: string; libelle: string; montant: number; reference?: string };
const KC = ecranDeLaPlateforme('compta.js') as {
  dettesDuLivre: (l: Livre) => Dette[];
  dettesDeLigne: (l: Livre, ligne: DeReleve, o?: { dettes?: Dette[]; prises?: Set<string> }) => Dette[];
  ecritureDeDette: (ligne: DeReleve, d: Dette, o: { compte: string }) => { piece: string; libelle: string; lignes: (Ligne & { libelle: string })[] };
};
let n = 0;
const ecr = (date: string, journal: string, piece: string, lignes: [string, number, number][], plus: Partial<Ecriture> = {}): Ecriture => ({ id: `e${++n}`, date, journal, piece, libelle: piece, statut: 'validee',
  lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })), ...plus });
// Le mois d'un dossier tenu : la paie, puis l'écriture de la déclaration (la TVA soldée contre la TVA à payer).
const mois = (m: string, irpp: number, tfp: number, cnss: number, net: number, tva: number): Ecriture[] => [
  ecr(`${m}-28`, 'PAIE', `PAIE-${m}`, [['640000', irpp + tfp + cnss + net, 0], ['432100', 0, irpp], ['437100', 0, tfp], ['453100', 0, cnss], ['425000', 0, net]]),
  ecr(`${m}-28`, 'OD', `DECL-${m}`, [['436700', tva + 100.1, 0], ['436600', 0, 100.1], ['436510', 0, tva]]),
];
const janvier = mois('2029-01', 868.123, 237.104, 2160.555, 6124.261, 927.626);
const fevrier = mois('2029-02', 868.123, 237.104, 2160.555, 6124.261, 511.402);
const mars = mois('2029-03', 870.7, 238.001, 2160.555, 6130.9, 100.007);
const livre = (ecritures: Ecriture[], plus: Partial<Livre> = {}): Livre => ({ plan: [], ecritures, ...plus });
const ligne = (date: string, libelle: string, montant: number): DeReleve => ({ date, libelle, montant });
const dit = (l: Dette[]) => l.map((d) => [d.nom, d.lignes.map((x) => `${x.compte} ${x.montant.toFixed(3)}`).join(' + ')]);

describe('ce que le livre doit, retrouvé par la ligne qui le paie', () => {
  it('la déclaration du mois, avec ses trois comptes ; et l\'écriture les solde chacun', () => {
    const l = ligne('2029-02-28', 'TELEPAIEMENT DECLARATION MENSUELLE 01/2029', -2032.853);
    const r = KC.dettesDeLigne(livre([...janvier, ...fevrier]), l);
    expect(dit(r)).toEqual([['la déclaration de janvier 2029', '432100 868.123 + 436510 927.626 + 437100 237.104']]);
    const e = KC.ecritureDeDette(l, r[0] as Dette, { compte: '532100' });
    expect(e.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['532100', 0, 2032.853], ['432100', 868.123, 0], ['436510', 927.626, 0], ['437100', 237.104, 0]]);
    expect(e.lignes[1]?.libelle).toBe('Déclaration de janvier 2029');
  });

  it('un seul de ses comptes, versé à part, se reconnaît aussi ; un montant qui ne tombe pas juste, jamais', () => {
    const L = livre(janvier);
    expect(KC.dettesDeLigne(L, ligne('2029-02-15', 'RS SALAIRES', -868.123))).toMatchObject([{ periode: '2029-01', partie: true, lignes: [{ compte: '432100', montant: 868.123 }] }]);
    expect(KC.dettesDeLigne(L, ligne('2029-02-28', 'TELEPAIEMENT', -2032.854))).toEqual([]);
    expect(KC.dettesDeLigne(L, ligne('2029-02-28', 'VIR RECU', 2032.853))).toEqual([]);
    // Une dette ne se paie pas avant le mois où elle naît.
    expect(KC.dettesDeLigne(L, ligne('2028-12-31', 'TELEPAIEMENT', -2032.853))).toEqual([]);
  });

  it('la CNSS du trimestre et le net des salaires d\'un mois', () => {
    const L = livre([...janvier, ...fevrier, ...mars]);
    expect(dit(KC.dettesDeLigne(L, ligne('2029-04-15', 'PRLV CNSS', -6481.665)))).toEqual([['la CNSS du 1er trimestre 2029', '453100 6481.665']]);
    expect(dit(KC.dettesDeLigne(L, ligne('2029-04-02', 'VIR MASSE', -6130.9)))).toEqual([['les salaires de mars 2029', '425000 6130.900']]);
  });

  it('deux mois au même montant : les deux réponses se rendent, le libellé départage, et ce qu\'une autre ligne paie ne revient pas', () => {
    const L = livre([...janvier, ...fevrier]), l = (libelle: string) => ligne('2029-03-02', libelle, -6124.261), noms = (r: Dette[]) => r.map((d) => d.nom);
    expect(noms(KC.dettesDeLigne(L, l('VIR MASSE')))).toEqual(['les salaires de janvier 2029', 'les salaires de février 2029']);
    for (const t of ['VIREMENT SALAIRES FEVRIER', 'SALAIRES 02/2029', 'SAL 02-29', 'PAIE 2029-02']) expect(noms(KC.dettesDeLigne(L, l(t))), t).toEqual(['les salaires de février 2029']);
    expect(noms(KC.dettesDeLigne(L, l('VIR MASSE'), { prises: new Set(['salaires|2029-01']) }))).toEqual(['les salaires de février 2029']);
  });

  it('ce qui est payé ne se propose plus ; un paiement solde le mois de son montant, pas le plus ancien', () => {
    const paye = ecr('2029-03-28', 'BQ', 'BQ-0328', [['436510', 511.402, 0], ['432100', 868.123, 0], ['437100', 237.104, 0], ['532100', 0, 1616.629]], { statut: 'brouillard' });
    const L = livre([...janvier, ...fevrier, paye]);
    expect(KC.dettesDeLigne(L, ligne('2029-03-29', 'TELEPAIEMENT', -1616.629))).toEqual([]);
    // Janvier garde sa TVA entière (511,402 n'est pas la sienne), et ses retenues sont soldées d'abord : même montant, plus ancien.
    const reste = KC.dettesDuLivre(L).filter((d) => d.sorte === 'declaration').map((d) => [d.periode, d.lignes.map((x) => x.compte).join(' ')]);
    expect(reste).toEqual([['2029-01', '436510'], ['2029-02', '432100 437100']]);
    // Contre-passé, le paiement ne compte plus.
    const annule = [...janvier, { ...paye, statut: 'contrepassee' }, { ...paye, id: 'x', contrepasseDe: paye.id }];
    expect(KC.dettesDeLigne(livre(annule), ligne('2029-03-29', 'TELEPAIEMENT', -2032.853))).toHaveLength(1);
  });

  it('une avance versée plus tôt ne cache pas les salaires du mois ; la paie tenue ici se lit sur ses bulletins pas encore payés', () => {
    const avance = ecr('2029-01-12', 'CA', 'AVANCE', [['425000', 150, 0], ['541000', 0, 150]]);
    expect(KC.dettesDeLigne(livre([avance, ...janvier]), ligne('2029-01-31', 'VIR MASSE', -6124.261))).toHaveLength(1);
    const b = (id: string, net: number, payeLe = '') => ({ id, annee: 2029, mois: 1, calcul: { net }, payeLe });
    const L = livre([avance, ...janvier], { bulletins: [b('b1', 3000.111), b('b2', 2974.15)] });
    expect(KC.dettesDeLigne(L, ligne('2029-01-31', 'VIR MASSE', -5974.261))).toMatchObject([{ bulletins: ['b1', 'b2'], lignes: [{ compte: '425000', montant: 5974.261 }] }]);
    expect(KC.dettesDeLigne(L, ligne('2029-01-31', 'VIR MASSE', -6124.261))).toEqual([]);
  });

  it('l\'ouverture : ce que l\'exercice d\'avant devait reste ensemble ; ni la TVA du mois, ni l\'impôt sur les bénéfices, ni une créance n\'est une dette du mois', () => {
    const an = ecr('2029-01-01', 'AN', 'AN-2029', [['436510', 0, 700.007], ['432100', 0, 300.3], ['453100', 0, 6000.123], ['431100', 0, 5000], ['435800', 250.5, 0], ['532100', 12250.93, 0]]);
    const vente = ecr('2029-01-10', 'VT', 'F-1', [['411000', 119, 0], ['706000', 0, 100], ['436700', 0, 19]]);
    expect(dit(KC.dettesDuLivre(livre([an, vente])))).toEqual([[undefined, '453100 6000.123'], [undefined, '432100 300.300 + 436510 700.007']]);
    expect(dit(KC.dettesDeLigne(livre([an, vente]), ligne('2029-01-28', 'TELEPAIEMENT DECLARATION 12/2028', -1000.307)))).toEqual([['la déclaration reprise à l\'ouverture', '432100 300.300 + 436510 700.007']]);
  });
});
