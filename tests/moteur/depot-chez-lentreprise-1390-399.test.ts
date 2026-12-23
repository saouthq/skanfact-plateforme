// 1.390.399 (relecture du lot N49) — Le mois que le cabinet a déposé, lu chez l'entreprise.
//
//   - Déposé avec 99,000 DT à décaisser et pas payé, il disparaissait de la prévision le lendemain de l'échéance quand les pièces
//     de l'entreprise le mettaient à zéro : la banque prévue était trop belle de 99,000 DT.
//   - Déposé en crédit, il se disait « à payer 19,000 » ET « 100,000 de crédit » : la première somme venait des pièces, la
//     seconde du dépôt. Les deux bouts viennent maintenant de la déclaration déposée.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
// Une entreprise sans salarié : des ventes et des achats à 19 %, sans timbre, tous réglés le jour même.
const entreprise = (ventes: [string, number][], achats: [string, number][] = []): Obj => ({
  company: { ...C.DEFAULT_COMPANY, name: 'Studio', currency: 'DT', stampFee: 0, regime: 'reel' }, clients: [{ id: 'c1', name: 'Hôtel' }], suppliers: [{ id: 's1', name: 'Bureau' }],
  accounts: [{ id: 'b1', name: 'BIAT', kind: 'banque', opening: 40000, openingDate: '2028-01-01', isDefault: true }], movements: [], recurring: [], fiscalFilings: [], socialFilings: [], advances: [], payslips: [], employees: [],
  documents: ventes.map(([date, ht], i) => ({ id: `f${i}`, type: 'facture', status: 'payée', number: `FAC-${i}`, clientId: 'c1', date, dueDate: date, issuedTs: 1, applyStamp: false, stampFee: 0, lines: [{ label: 'Site', qty: 1, unitPrice: ht, vatRate: 19 }], payments: [{ id: `p${i}`, date, amount: Math.round(ht * 1190) / 1000, accountId: 'b1' }] })),
  purchases: achats.map(([date, ht], i) => ({ id: `a${i}`, kind: 'facture', number: `A-${i}`, date, dueDate: date, supplierId: 's1', currency: 'DT', fees: 0, payments: [], lines: [{ label: 'Papier', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge' }] })),
  fiscalDeadlines: C.DEFAULT_FISCAL_DEADLINES.map((r: Obj) => ({ ...r, active: r.id === 'tva' })),
});
const depot = (periode: string, cases: Record<string, string | null>) => ({ type: 'mensuelle', periode, deposee: { le: '2029-03-20' }, payee: { le: '' }, cases });
// Ce que l'écran donne à la prévision (`optsTreso`) quand le cabinet tient les déclarations.
const options = (d: Obj, declarations: Obj[], jour: string): Obj => {
  const reste = (mois: string) => { const x = (C.declarationsDuCabinet(d, d.company, mois.slice(0, 4), declarations, jour) as Obj[]).find((l) => l.periode === mois); return x?.deposee && x.aDecaisser !== null ? x.resteAVerser as number : null; };
  return { creditDepose: (m: string) => C.tvaDuDepot(declarations, m), tvaEchue: (m: string) => reste(m) ?? true, tvaPayeeAilleurs: (m: string) => reste(m) ?? false };
};
const fiscales = (d: Obj, jour: string, o: Obj) => ((C.cashForecast(d, d.company, 60, jour, o) as Obj).events as Obj[]).filter((x) => x.kind === 'fiscal' && /février/.test(x.label)).map((x) => [x.date, x.amount, !!x.late]);

describe('1.390.399 — le mois déposé par le cabinet, chez l\'entreprise', () => {
  it('l\'échéance passée, la TVA déposée et pas payée reste dans la prévision, même quand nos pièces la mettent à zéro', () => {
    // Le cabinet a déposé janvier avec 100,000 de crédit, puis février : 199,000 collectés, 99,000 à décaisser. Ici, février
    // n'en collecte que 80,000 : le crédit les couvre.
    const d = entreprise([['2029-02-08', 421.053]]);
    const declarations = [depot('2029-01', { tvaCollectee: '19.000', netAPayer: '0.000', creditAReporter: '100.000', aDecaisser: '0.000' }),
      depot('2029-02', { tvaCollectee: '199.000', tvaDeductible: '0.000', creditReporte: '100.000', netAPayer: '99.000', creditAReporter: '0.000', timbre: '0.000', retenuesOperees: '0.000', aDecaisser: '99.000' })];
    expect(fiscales(d, '2029-03-25', options(d, declarations, '2029-03-25'))).toEqual([['2029-03-28', -99, false]]);
    expect(fiscales(d, '2029-03-30', options(d, declarations, '2029-03-30'))).toEqual([['2029-03-30', -99, true]]);
    // Un dépôt dont le cabinet n'a écrit que le total se demande aussi à lui.
    const total = [declarations[0] as Obj, depot('2029-02', { aDecaisser: '99.000' })];
    expect(fiscales(d, '2029-03-30', options(d, total, '2029-03-30'))).toEqual([['2029-03-30', -99, true]]);
    // Payée, elle sort de la prévision ; et un mois à zéro partout n'y entre pas.
    expect(fiscales(d, '2029-03-30', { ...options(d, declarations, '2029-03-30'), tvaEchue: () => 0 })).toEqual([]);
    expect(fiscales(d, '2029-03-30', { creditDepose: (m: string) => C.tvaDuDepot([declarations[0]], m) })).toEqual([]);
  });

  it('un mois déposé en crédit n\'est pas « à payer » : les deux bouts du solde viennent du dépôt', () => {
    // Le cabinet a repris un crédit de 119,000 : janvier déposé à 0,000 avec 100,000 à reporter ; nos pièces collectent 19,000.
    const d = entreprise([['2029-01-10', 100], ['2029-02-08', 1000]]);
    const lu = (m: string) => C.tvaDuDepot([depot('2029-01', { tvaCollectee: '19.000', tvaDeductible: '0.000', creditReporte: '119.000', netAPayer: '0.000', creditAReporter: '100.000', timbre: '2.000', retenuesOperees: null, aDecaisser: '2.000' })], m);
    const [janvier, fevrier] = C.vatChain(d, d.company, '2029', 2, lu) as Obj[];
    // Nos pièces restent la soustraction de nos pièces ; ce qui se déclare vient du dépôt, une case vide exceptée.
    expect([janvier?.toPay, janvier?.carryOut]).toEqual([19, 0]);
    expect(C.aDeclarerDuMois(janvier)).toEqual({ tva: 0, timbres: 2, retenues: 0, fodec: 0, total: 2, credit: 100 });
    expect([C.aDeclarerDuMois(fevrier).tva, fevrier?.carryIn]).toEqual([90, 100]);
    expect(C.versementDuMois(d, d.company, 2029, 1, lu)).toMatchObject({ tva: 0, timbres: 2, total: 2 });
    // « Néant » : zéro à payer, sans crédit écrit ; février part de nos pièces.
    const neant = (m: string) => C.tvaDuDepot([depot('2029-01', { tvaCollectee: '0.000', tvaDeductible: '0.000', netAPayer: '0.000', aDecaisser: '0.000' })], m);
    expect([C.versementDuMois(d, d.company, 2029, 1, neant).total, (C.vatChain(d, d.company, '2029', 2, neant) as Obj[])[1]?.carryIn]).toEqual([0, 0]);
    // Sans dépôt lu : nos pièces, comme avant.
    expect([C.versementDuMois(d, d.company, 2029, 1).total, C.aDeclarerDuMois(null).total]).toEqual([19, 0]);
  });
});
