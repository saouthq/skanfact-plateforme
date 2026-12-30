// Quel fichier me donne-t-on ? (1.390.486 ; docs/achats.md) La facture d'un fournisseur, cent lignes d'articles, donnée à « Importer avec l'IA », devenait UN achat d'une
// ligne. Elle se reconnaît sur l'ordinateur, sans IA ; un registre (une rangée par pièce), un catalogue ou une liste de clients n'en sont pas une. Tableaux inventés.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Vu = { rang: number; lignes: number; articles: number; total: number; devise: string; texte: string } | null;
const L = ecranDeLaPlateforme('lignes-achat.js') as { reconnaitre: (textes: string[], data: unknown, company: unknown) => Vu;
  plan: (texte: string, data: unknown, piece: unknown, company: unknown, choix: unknown) => { titres: string[]; champs: string[]; avant: unknown[]; refus: unknown[]; ligneTitres: number } };
const C = ecranDeLaPlateforme('core.js') as { planImport: (type: string, texte: string, data: unknown, company: unknown) => { nouveaux: number; lignes: { objet: Record<string, unknown> }[] } };
const CO = { currency: 'DT', regime: 'reel', country: 'Tunisie' }, DATA = { catalog: [] };
const tsv = (rows: unknown[][]) => rows.map((r) => r.join('\t')).join('\n');
const lire = (...feuilles: unknown[][][]) => L.reconnaitre(feuilles.map(tsv), DATA, CO);
const USINE: unknown[][] = [['NINGBO SUNRISE LIGHTING CO., LTD'], ['COMMERCIAL INVOICE'], ['Invoice No.: SR-88', '', 'Date: 2026-12-02'], [], ['Item No.', 'Description of goods', 'Total QTY', 'U/Price(USD)', 'Amount(USD)', 'G.W.(KGS)'],
  ['L-204', 'Lantern', 40, 4.2, 168, 22], ['L-205', 'Lantern', 60, 3.5, 210, 31], ['L-206', 'Lantern', 24, 5, 120, 18], ['P-11', 'Copper tray', 10, 12.4, 124, 9], ['TOTAL', '', 134, '', 622, 80]];

// (constat 170) Les ventes d'un ancien logiciel, une facture par rangée.
const VENTES: unknown[][] = [['N° facture', 'Date', 'Client', 'Montant TTC', 'Reste à payer', 'Échéance'], ['F-41', '12/09/2026', 'Hôtel du Lac', 1190, 1190, '12/10/2026'], ['F-44', '18/09/2026', 'Garage Belvédère', 595, 200, '18/10/2026'],
  ['F-50', '02/10/2026', 'Pharmacie Centrale', 2380, 0, '02/11/2026'], ['F-52', '07/10/2026', 'Café Medina', 357, 357, '07/11/2026']];

describe('reconnaître la facture d\'un fournisseur', () => {
  it('ses lignes, son total, sa monnaie et ses articles se lisent sans IA ; en dollars, les articles entrent sans coût', () => {
    const x = lire(USINE);
    expect(x).toMatchObject({ rang: 0, lignes: 4, articles: 4, total: 622, devise: 'USD' });
    // (1.390.504) En yuans, elle est en yuans : jamais comptée comme des dinars.
    expect(lire(USINE.map((r) => r.map((c) => String(c).replace('USD', 'RMB'))))).toMatchObject({ lignes: 4, total: 622, devise: 'CNY' });
    const p = C.planImport('catalogue', x?.texte ?? '', { ...DATA, clients: [], suppliers: [] }, CO);
    expect([p.nouveaux, p.lignes.map((l) => [l.objet.label, l.objet.code, l.objet.unitCost])]).toEqual([4, [['Lantern L-204', 'L-204', 0], ['Lantern L-205', 'L-205', 0], ['Lantern L-206', 'L-206', 0], ['Copper tray', 'P-11', 0]]]);
    // Dans la monnaie de l'entreprise, ils prennent leur coût.
    const ici = lire([['Référence', 'Désignation', 'Quantité', 'Prix unitaire HT', 'Montant HT'], ['A1', 'Clé plate', 4, '2,500', '10,000'], ['A2', 'Pince', 2, '8,000', '16,000'], ['A3', 'Marteau', 1, '12,750', '12,750']]);
    expect(ici).toMatchObject({ lignes: 3, total: 38.75, devise: 'DT' });
    expect(C.planImport('catalogue', ici?.texte ?? '', { ...DATA, clients: [], suppliers: [] }, CO).lignes.map((l) => l.objet.unitCost)).toEqual([2.5, 8, 12.75]);
  });

  it('dans un classeur à plusieurs feuilles, celle qui porte les prix', () => {
    const colisage = [['PACKING LIST'], ['Item No.', 'Description', 'CTNS', 'Total QTY'], ['L-204', 'Lantern', 2, 40], ['L-205', 'Lantern', 3, 60], ['L-206', 'Lantern', 1, 24]];
    expect(lire(colisage, USINE)).toMatchObject({ rang: 1, lignes: 4, total: 622 });
  });

  it.each<[string, unknown[][]]>([
    ['un registre d\'achats, une rangée par facture', [['Date', 'Fournisseur', 'N° facture', 'HT', 'TVA', 'TTC'], ['02/01/2026', 'Sopal', 'F-12', 100, 19, 119], ['05/01/2026', 'STEG', '8841', 200, 38, 238], ['09/01/2026', 'Sopal', 'F-19', 50, 9.5, 59.5]]],
    ['un historique d\'achats, une rangée par ligne de plusieurs factures', [['Date', 'Fournisseur', 'Article', 'Quantité', 'Prix unitaire', 'Montant'], ['02/01/2026', 'Sopal', 'Robinet', 2, 50, 100], ['05/01/2026', 'Ciment', 'Sac', 10, 9, 90], ['09/01/2026', 'Sopal', 'Vanne', 1, 30, 30]]],
    ['un catalogue avec son stock', [['Désignation', 'Référence', 'Prix de vente HT', 'Stock'], ['Lanterne', 'L-1', 45, 4], ['Plateau', 'P-1', 80, 2], ['Miroir', 'M-1', 60, 9]]],
    ['un inventaire sans montant', [['Article', 'Quantité', 'Prix'], ['Lanterne', 4, 45], ['Plateau', 2, 80], ['Miroir', 9, 60]]],
    ['une liste de clients', [['Nom', 'Téléphone', 'Ville'], ['Café Medina', '71 000 111', 'Tunis'], ['Hôtel Azur', '72 000 222', 'Hammamet'], ['Atelier Kram', '71 000 333', 'Le Kram']]],
    ['une liste d\'anciennes ventes, dont aucun titre ne nomme une ligne', VENTES],
    ['la même, sous le nom de l\'export', [['Export des factures 2026'], ...VENTES]],
    ['une liste de factures où une colonne de 1 fait tomber le calcul juste', [['N° facture', 'Date', 'Client', 'Relances', 'Montant TTC', 'Reste à payer'], ['F-1', '12/09/2026', 'Hôtel du Lac', 1, 1190, 1190], ['F-2', '18/09/2026', 'Garage', 1, 595, 595], ['F-3', '02/10/2026', 'Pharmacie', 1, 2380, 2380]]],
    ['un tableau aux titres inconnus, où quantité × prix ne donne rien, même sous « INVOICE »', [['INVOICE'], ['Kod', 'Ad', 'Adet', 'Tutar'], ['A-1', 'Kayis', 40, 94], ['A-2', 'Kasnak', 12, 102], ['A-3', 'Gergi', 6, 84]]],
    ['deux lignes', [['Référence', 'Désignation', 'Quantité', 'Prix unitaire', 'Montant'], ['A1', 'Clé', 4, 2, 8], ['A2', 'Pince', 2, 8, 16]]],
  ])('%s n\'en est pas une', (_nom, rows) => { expect(lire(rows)).toBeNull(); });

  it('des lignes sans titres, sous un en-tête chiffré, restent une facture : le calcul le dit, et « Date : … » n\'est pas un titre', () => {
    const lignes = [['SR-101', 'Poulie', 40, '2,35', 94], ['SR-102', 'Courroie', 12, '8,5', 102], ['SR-103', 'Tendeur', 6, 14, 84]];
    expect(lire([['INVOICE'], ['Invoice No.: SR-88', 'Date: 2026-11-02', 'Customer: C-204'], ...lignes])).toMatchObject({ lignes: 3, total: 280 });
    expect(lire(lignes)).toMatchObject({ lignes: 3, total: 280 });
    // Une première ligne qui n'a que son montant est une ligne, pas l'en-tête.
    expect(lire([['', 'Transport', '', '', 50], ...lignes])).toMatchObject({ lignes: 4, total: 330 });
    // Des titres qu'on ne connaît pas (une usine turque), sous un bloc « Invoice No., Date, Customer » : les colonnes se lisent sur les lignes, jamais sur l'en-tête.
    const turque = [['INVOICE'], ['Invoice No.', 'Date', 'Customer'], ['SR-88', '2026-11-02', 'C-204'], ['Kod', 'Ad', 'Adet', 'Birim fiyat (USD)', 'Tutar'], ...lignes];
    expect(lire(turque)).toMatchObject({ lignes: 3, total: 280, devise: 'USD' });
    const p = L.plan(tsv(turque), DATA, { currency: 'DT', exchangeRate: 1 }, CO, {});
    expect([p.titres, p.champs, p.avant.length, p.refus, p.ligneTitres]).toEqual([['Kod', 'Ad', 'Adet', 'Birim fiyat (USD)', 'Tutar'], ['code', 'label', 'qty', 'prix', 'total'], 3, [], 0]);
  });

  it('sans montants, l\'en-tête « Facture » suffit ; la même date répétée sur chaque ligne reste une seule facture', () => {
    expect(lire([['FACTURE N° 2026-14'], [], ['Désignation', 'Quantité', 'Prix unitaire'], ['Clé', 4, 2], ['Pince', 2, 8], ['Marteau', 1, 12]])).toMatchObject({ lignes: 3, total: 36 });
    expect(lire([['Date', 'Désignation', 'Quantité', 'Prix unitaire', 'Montant'], ['02/01/2026', 'Clé', 4, 2, 8], ['02/01/2026', 'Pince', 2, 8, 16], ['02/01/2026', 'Marteau', 1, 12, 12]])).toMatchObject({ lignes: 3, total: 36 });
  });
});
