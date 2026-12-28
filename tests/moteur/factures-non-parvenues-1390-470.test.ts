// 1.390.470 (constat 156 de Skander, 28/12/2026) : deux résultats pour décembre, 6 179,467 et 6 494,467. L'écart, 315,000, est une marchandise
// reçue dont la facture n'était pas arrivée : elle comptait dans le stock du 31 décembre, sans sa charge ni sa dette. La page « Résultat » écrit
// que, sur un exercice terminé, son chiffre est celui des écritures, au millime : ce fichier le tient, pièce par pièce, puis au hasard.
//
// La règle est celle de la Norme comptable générale (compte 408) : à la clôture, la facture imputable à l'exercice et pas encore parvenue
// s'inscrit au crédit du 408 par le débit du 607 ; à l'ouverture suivante, l'écriture est contre-passée.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const societe = { ...C.DEFAULT_COMPANY, name: 'Lumières du Lac', currency: 'DT', taxRegime: 'reel', stampFee: 0 };
const ligne = (qty: number, unitPrice: number, plus: Obj = {}): Obj => ({ label: 'Lampe', itemId: 'l', qty, unitPrice, vatRate: 19, destination: 'stock', deductible: true, ...plus });
const reception = (id: string, date: string, qty: number, prix: number, plus: Obj = {}): Obj => ({ id, number: `BR-${id}`, status: 'validée', date, supplierId: 'gros', orderId: `o-${id}`, currency: 'DT', exchangeRate: 1, createdAt: 1, validatedTs: 1, lines: [ligne(qty, prix, { ligneCommande: 0 })], ...plus });
// Une facture d'achat : sa marchandise est entrée par les réceptions qu'elle couvre.
const facture = (id: string, date: string, qty: number, prix: number, receptions: string[], plus: Obj = {}): Obj => ({ id, kind: 'facture', number: `F-${id}`, date, supplierId: 'gros', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, createdAt: 1, payments: [],
  lines: [ligne(qty, prix, { recue: true, origine: { commande: `o-${receptions[0]}`, ligne: 0 } })], receptions: receptions.map((r) => ({ id: r })), ...plus });
const vente = (id: string, date: string, ht: number, qty = 0): Obj => ({ id, type: 'facture', status: 'envoyée', number: `V-${id}`, date, dueDate: date, clientId: 'c', currency: 'DT', exchangeRate: 1, stampFee: 0, createdAt: 1, issuedTs: 2, payments: [],
  lines: [{ label: 'Pose', qty: 1, unitPrice: ht, vatRate: 19 }, ...(qty ? [{ label: 'Lampe', itemId: 'l', qty, unitPrice: 60, vatRate: 19 }] : [])] });
const dossier = (plus: Obj): Obj => ({ company: societe, catalog: [{ id: 'l', label: 'Lampe', unit: 'pièce', unitPrice: 60, unitCost: 21, vatRate: 19, tracked: true }], clients: [{ id: 'c', name: 'Hôtel du Port' }],
  suppliers: [{ id: 'gros', name: 'Grossiste Sfax' }, { id: 'nord', name: 'Quincaillerie du Nord' }], documents: [vente('1', '2026-12-09', 9000)], purchases: [], receptions: [], stockAdjustments: [], movements: [], accounts: [], assets: [], payslips: [], employees: [], ecrituresOD: [], ...plus });
const an = (y: number) => ({ from: `${y}-01-01`, to: `${y}-12-31` });
const ecritures = (d: Obj, y: number, jour: string) => C.journalEntries(d, societe, an(y), { todayIso: jour }) as Obj[];
const duLivre = (d: Obj, y: number, jour: string) => C.etatsFinanciers(d, societe, String(y), `${y}-12-31`, { todayIso: jour }) as Obj;
const simple = (d: Obj, y: number, jour: string) => (C.simpleResult(d, societe, an(y), jour) as Obj).resultat as number;
const lignes = (l: Obj[], piece: string) => l.filter((e) => e.piece === piece).map((e) => [e.date, e.account, e.label, e.debit, e.credit]);

describe('1.390.470 : la facture qui n\'est pas arrivée au 31 décembre', () => {
  it('reçue en décembre, facturée en janvier : la charge et la dette au 31, contre-passées le 1er, et le même résultat partout', () => {
    // 15 lampes à 21 de Sfax, et 4 à 12,500 du Nord ; la facture de Sfax arrive le 8 janvier.
    const d = dossier({ receptions: [reception('a', '2026-12-20', 15, 21), reception('b', '2026-12-28', 4, 12.5, { supplierId: 'nord' })], purchases: [facture('p', '2027-01-08', 15, 21, ['a'])] }), jour = '2027-01-15';
    expect(lignes(ecritures(d, 2026, jour), 'FNP-2026')).toEqual([['2026-12-31', '607', 'Marchandise reçue sans facture au 31/12/2026', 365, 0],
      ['2026-12-31', '408', 'Facture non parvenue — Grossiste Sfax', 0, 315], ['2026-12-31', '408', 'Facture non parvenue — Quincaillerie du Nord', 0, 50]]);
    expect(lignes(ecritures(d, 2027, jour), 'FNP-2026')).toEqual([['2027-01-01', '607', 'Reprise des factures non parvenues de 2026', 0, 365],
      ['2027-01-01', '408', 'Reprise, facture non parvenue — Grossiste Sfax', 315, 0], ['2027-01-01', '408', 'Reprise, facture non parvenue — Quincaillerie du Nord', 50, 0]]);
    // 9 000 de ventes : rien n'est consommé, ni d'une façon, ni de l'autre. Le livre disait 9 365.
    expect([simple(d, 2026, jour), duLivre(d, 2026, jour).resultat, duLivre(d, 2026, jour).equilibre]).toEqual([9000, 9000, true]);
    // La même marchandise que l'état du stock remis au comptable, et que son cabinet passe de son côté.
    expect((C.receptionsSansFactureAu(d, '2026-12-31') as Obj).total).toBe(365);
  });

  it('l\'inverse : facturée en décembre, reçue en janvier, elle est à nous et n\'est pas consommée', () => {
    const d = dossier({ receptions: [reception('a', '2027-01-05', 15, 21)], purchases: [facture('p', '2026-12-22', 15, 21, ['a'])] }), jour = '2027-01-15';
    expect([simple(d, 2026, jour), duLivre(d, 2026, jour).resultat]).toEqual([9000, 9000]);
    // Le stock du 31 dit ce qui est sur l'étagère (rien) et ce qui est en route.
    expect(lignes(ecritures(d, 2026, jour), 'INVENTAIRE-2026').map((l) => [l[1], l[3], l[4]])).toEqual([['37', 315, 0], ['603', 0, 315]]);
    expect(String(lignes(ecritures(d, 2026, jour), 'INVENTAIRE-2026')[0]?.[2]).replace(/\s/g, ' ')).toBe('Stock au 31/12/2026 : 0,000, et 315,000 facturés encore en route');
    // L'état du stock remis au comptable porte la même somme : une ligne par facture, à la suite des articles.
    const etat = C.etatDuStock(d, '2026-12-31') as Obj;
    expect([etat.total, etat.lignes]).toEqual([315, [{ itemId: '', ref: '', libelle: 'En route : facture F-p de Grossiste Sfax', unite: '', quantite: 1, cout: 315, valeur: 315, enRoute: true }]]);
    // Arrivée le 5 janvier, elle est un article comme les autres.
    expect((C.etatDuStock(d, '2027-01-05') as Obj).lignes.map((l: Obj) => [l.libelle, l.quantite, l.valeur, l.enRoute])).toEqual([['Lampe', 15, 315, undefined]]);
    expect(lignes(ecritures(d, 2026, jour), 'FNP-2026')).toEqual([]);
    // Le 2 janvier, rien n'est encore entré : aucun mouvement de stock, et la marchandise payée d'avance n'est pas une perte.
    const avant = dossier({ receptions: [], purchases: [facture('p', '2026-12-22', 15, 21, [])] });
    expect([simple(avant, 2026, '2027-01-02'), duLivre(avant, 2026, '2027-01-02').resultat]).toEqual([9000, 9000]);
  });

  it('en devise, le millime que la conversion laisse a sa ligne, et ne se dit plus « sans article suivi »', () => {
    // 10 lampes à 11,174 € au cours de 3,41 : 381,0334. L'écriture prend le total moins la TVA (381,034), le stock dix fois 38,103 (381,030).
    const d = dossier({ purchases: [{ id: 'p', kind: 'facture', number: 'F-p', date: '2026-12-02', supplierId: 'gros', currency: 'EUR', exchangeRate: 3.41, fees: 0, withholdingRate: 0, createdAt: 1, payments: [], lines: [ligne(10, 11.174)] }] }), jour = '2027-01-15';
    const r = C.simpleResult(d, societe, an(2026), jour) as Obj;
    expect([r.stock, r.horsSuivi, r.arrondis, r.charges, r.resultat]).toEqual([381.033, 0, 0.004, 0, 8999.996]);
    // Le livre, et « Marges », disent le même.
    expect([duLivre(d, 2026, jour).resultat, (C.breakEven(d, societe, an(2026), jour) as Obj).result]).toEqual([8999.996, 8999.996]);
    // Deux lampes facturées et jamais reçues ne sont pas un arrondi : elles restent une charge, sous leur nom.
    const manque = dossier({ receptions: [reception('a', '2026-12-05', 8, 21)], purchases: [facture('p', '2026-12-08', 10, 21, ['a'])] }), m = C.simpleResult(manque, societe, an(2026), jour) as Obj;
    expect([m.horsSuivi, m.arrondis, m.resultat, duLivre(manque, 2026, jour).resultat]).toEqual([42, 0, 8958, 8958]);
  });

  it('en cours d\'année, rien ne s\'écrit encore ; la page « États » sait ce qui attend, et le calcul tombe juste', () => {
    const d = dossier({ receptions: [reception('a', '2026-12-20', 15, 21), reception('c', '2027-01-05', 6, 21)], purchases: [facture('p', '2026-12-22', 6, 21, ['c'])], documents: [vente('1', '2026-12-09', 9000), vente('2', '2026-12-23', 0, 5)] }), jour = '2026-12-24';
    const e = C.etatsFinanciers(d, societe, '2026', jour, { todayIso: jour }) as Obj, s = (C.simpleResult(d, societe, { from: '2026-01-01', to: jour }, jour) as Obj).resultat as number;
    expect(ecritures(d, 2026, jour).filter((x) => /^(FNP|INVENTAIRE)/.test(String(x.piece)))).toEqual([]);
    // 10 lampes sur l'étagère (210) et 6 en route (126) ; 15 reçues sans facture (315).
    expect([e.variationStockEnAttente, e.enRoute, e.nonParvenuesEnAttente]).toEqual([336, 126, 315]);
    expect(C.round3(e.resultat + e.variationStockEnAttente - e.nonParvenuesEnAttente)).toBe(s);
  });

  it('au hasard, d\'une année sur l\'autre : le résultat simplifié est celui des écritures, et le bilan est équilibré', () => {
    let graine = 1390470; const h = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
    const entre = (a: number, b: number) => a + Math.floor(h() * (b - a + 1)), jours = (n: number) => C.addDays('2026-11-15', n) as string;
    let aCheval = 0;
    for (let k = 0; k < 120; k++) {
      const R: Obj[] = [], P: Obj[] = [];
      for (let i = 0; i < entre(1, 4); i++) {
        const id = `${k}-${i}`, qte = entre(1, 20), prix = entre(8000, 40000) / 1000, recu = entre(0, 80), facturee = h() < 0.8 ? entre(0, 80) : null;
        R.push(reception(id, jours(recu), qte, prix, h() < 0.4 ? { supplierId: 'nord' } : {}));
        if (facturee !== null) P.push(facture(id, jours(facturee), qte, h() < 0.5 ? prix : entre(8000, 40000) / 1000, [id]));
        if (facturee !== null && (jours(recu) <= '2026-12-31') !== (jours(facturee) <= '2026-12-31')) aCheval++;
      }
      const d = dossier({ receptions: R, purchases: P, documents: [vente('1', '2026-12-09', 900), ...(h() < 0.6 ? [vente('2', jours(entre(40, 80)), 0, entre(1, 6))] : [])] }), jour = '2028-01-10';
      for (const y of [2026, 2027]) {
        const l = duLivre(d, y, jour);
        expect(l.resultat, `tirage ${k}, ${y}`).toBe(simple(d, y, jour));
        expect(l.equilibre, `tirage ${k}, ${y}`).toBe(true);
      }
    }
    // Sans facture ni marchandise à cheval sur le 31 décembre, ce tirage ne prouverait rien.
    expect(aCheval).toBeGreaterThan(60);
  });
});
