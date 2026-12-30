// 1.390.492 : « Importer mon catalogue » lit les titres d'une usine (constats 167 à 169 de la session des vidéos). La même facture se lisait bien dans Achats et
// donnait ici « 125 nouveaux articles », la quantité pour prix de vente et TOTAL pour article ; 5,15 dollars entraient à 5,150 DT ; douze références d'un même nom n'en
// faisaient qu'un. Une seule lecture des titres désormais (`C.lireTitre`), pour les deux. Fichiers inventés.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { statut: string; objet?: Record<string, unknown>; motifs: string[]; n: number };
interface Plan { autreListe: string; titresAutre: string[]; historique: boolean; entete: boolean; colonnes: string[]; nouveaux: number; doublons: number; refus: number; ignorees: string[]; sautees: string[]; totaux: { n: number; texte: string }[]; lignes: Ligne[];
  facture: { lignes: number; total: number; devise: string } | null; monnaie: { code: string; titre: string; colonne: number; champ: string; cours: number; exemple: number | null } | null }
const C = ecranDeLaPlateforme('core.js') as unknown as { planImport: (type: string, texte: string, data: unknown, company: unknown, choix?: unknown) => Plan; appliquerImport: (d: unknown, p: Plan, co: unknown) => { crees: string[] }; DEFAULT_COMPANY: object; lireTitre: (t: string) => [string, number][] };
const co = { ...C.DEFAULT_COMPANY, currency: 'DT' };
const T = (rangees: (string | number)[][]) => rangees.map((r) => r.join('\t')).join('\n');
const plan = (rangees: (string | number)[][], choix = {}, societe: object = co) => C.planImport('catalogue', T(rangees), { catalog: [], company: societe }, societe, choix);
const lus = (p: Plan) => p.lignes.filter((l) => l.statut === 'nouveau').map((l) => [l.objet?.label, l.objet?.code, l.objet?.unitPrice, l.objet?.unitCost]);

const L = Array.from({ length: 12 }, (_, i) => ({ ref: `LT-${100 + i}`, nom: i % 3 ? 'Lantern' : 'Copper tray', qty: 24 + i * 6, prix: 1.25 + i / 4 }));
const TITRES = ['Item No.', 'Description of goods', 'QTY', 'U/Price(USD)', 'Amount(USD)'];
const FACTURE = [TITRES, ...L.map((l) => [l.ref, l.nom, l.qty, l.prix, Math.round(l.qty * l.prix * 100) / 100]), ['TOTAL', '', 684, '', 2052], ['SAY US DOLLARS TWO THOUSAND ONLY', '', '', '', '']];

describe('1.390.492 : le catalogue lit un tableau d\'usine', () => {
  it('la facture d\'une usine se reconnaît : ses articles entrent seuls, ni quantité pour prix, ni TOTAL pour article', () => {
    const p = plan(FACTURE);
    expect(p.colonnes).toEqual(['code', 'label', '', '', '']);
    expect([p.nouveaux, p.doublons, p.refus]).toEqual([12, 0, 0]);
    expect(p.facture).toEqual({ lignes: 12, total: Math.round(L.reduce((s, l) => s + Math.round(l.qty * l.prix * 100) / 100, 0) * 1000) / 1000, devise: 'USD' });
    expect(p.totaux.map((x) => x.texte)).toEqual(['TOTAL', 'SAY US DOLLARS TWO THOUSAND ONLY']);
    expect(lus(p)[0]).toEqual(['Copper tray LT-100', 'LT-100', 0, 0]);
    expect(p.lignes.every((l) => !l.objet?.tracked)).toBe(true);
  });

  it('quinze lignes au-dessus des titres (l\'adresse de l\'usine, son numéro, la date) ne deviennent pas des articles, et une seconde rangée « (USD) » complète la première', () => {
    const entete = ['NINGBO SUNRISE LIGHTING CO.,LTD', 'No. 12 Industrial Road', 'Tel', 'COMMERCIAL INVOICE', 'To: Import du Cap', 'Date', 'Port', 'Terms', 'Bank', 'Marks'].map((x) => [x, '', '', '', '']);
    const p = plan([...entete, ...FACTURE]);
    expect([p.nouveaux, p.sautees.length, p.colonnes[0]]).toEqual([12, 10, 'code']);
    const deux = plan([['Item No.', 'Goods', 'Q\'ty', 'Unit price', 'Amount'], ['', '', '(PCS)', '(USD)', '(USD)'], ...FACTURE.slice(1)]);
    expect([deux.nouveaux, deux.monnaie?.code]).toEqual([12, 'USD']);
  });

  it('« Lire la liste telle quelle » : la quantité redevient un stock ; un inventaire (« Qté en stock ») n\'est pas une facture', () => {
    const rangees = [['Désignation', 'Quantité', 'Prix HT', 'Montant HT'], ['Lanterne', 10, '5,000', '50,000'], ['Plateau', 4, '12,500', '50,000'], ['Miroir', 3, '7,000', '21,000']];
    const facture = plan(rangees);
    expect([facture.facture?.lignes, facture.facture?.devise, facture.colonnes]).toEqual([3, '', ['label', '', 'unitCost', '']]);
    expect(lus(facture)[1]).toEqual(['Plateau', '', 0, 12.5]);
    const telle = plan(rangees, { facture: 'non' });
    expect(telle.colonnes).toEqual(['label', 'initialQty', 'unitPrice', '']);
    const inventaire = plan([['Désignation', 'Qté en stock', 'P.A. HT', 'Valeur du stock'], ['Lanterne', 10, '5,000', '50,000'], ['Plateau', 4, '12,500', '50,000'], ['Miroir', 3, '7,000', '21,000']]);
    expect([inventaire.facture, inventaire.colonnes]).toEqual([null, ['label', 'initialQty', 'unitCost', '']]);
  });

  it('un prix en dollars n\'entre pas en dinars : sans cours il reste de côté et se dit, avec un cours il entre converti, comme coût', () => {
    const rangees = [['Désignation', 'Prix USD'], ['Lanterne', '5.15'], ['Plateau', '12.50'], ['Miroir', '7.00']];
    const sans = plan(rangees);
    expect(sans.monnaie).toMatchObject({ code: 'USD', titre: 'Prix USD', colonne: 1, champ: 'unitCost', cours: 0, exemple: 5.15 });
    expect([sans.nouveaux, lus(sans)[0], sans.ignorees]).toEqual([3, ['Lanterne', '', 0, 0], []]);
    expect(lus(plan(rangees, { cours: 3.1 })).map((x) => x.slice(2))).toEqual([[0, 15.965], [0, 38.75], [0, 21.7]]);
    // La personne dit que ce sont des dinars : la liste se lit telle quelle.
    expect(lus(plan(rangees, { monnaie: 'base', champs: ['label', 'unitPrice'], entete: true }))[0]).toEqual(['Lanterne', '', 5.15, 0]);
    // « Prix d'achat (USD) » et une seule autre colonne : la ligne des titres ne devient pas un article nommé « Désignation ».
    expect(plan([['Désignation', 'Prix d\'achat (USD)'], ['Lanterne', '5.15'], ['Plateau', '6.15']]).lignes.map((l) => l.objet?.label)).toEqual(['Lanterne', 'Plateau']);
  });

  it('la monnaie se lit aussi dans les cases, au-dessus des titres, et « FOB » sans monnaie se dit ; dans une entreprise en dollars, rien à convertir', () => {
    expect(plan([['Désignation', 'Prix'], ['Lanterne', '$5.15'], ['Plateau', 'US$ 12.50']], { cours: 3 }).lignes.map((l) => l.objet?.unitCost)).toEqual([15.45, 37.5]);
    expect(plan([['Currency: EUR', '', ''], ['Item No.', 'Goods', 'Unit price'], ['A-1', 'Lantern', 4], ['A-2', 'Tray', 5]]).monnaie?.code).toBe('EUR');
    expect(plan([['Item No.', 'Goods', 'FOB price'], ['A-1', 'Lantern', 4], ['A-2', 'Tray', 5]]).monnaie).toMatchObject({ code: '', titre: 'FOB price' });
    expect(plan([['Désignation', 'Prix'], ['Lanterne', '5,150'], ['Plateau', '6,000']]).monnaie).toBeNull();
    expect(plan([['Désignation', 'Prix DT'], ['Lanterne', '5,150'], ['Plateau', '6,000']]).monnaie).toBeNull();
    const enDollars = { ...co, currency: 'USD' };
    expect([plan([['Item No.', 'Goods', 'Price (USD)'], ['A-1', 'Lantern', 4], ['A-2', 'Tray', 5]], {}, enDollars).monnaie]).toEqual([null]);
  });

  it('un tarif d\'usine : « Item No. » est la référence, douze références font douze articles, de la même famille quelle que soit la couleur', () => {
    const p = plan([['Item No.', 'Description', 'Color', 'MOQ', 'Price (USD)'], ...Array.from({ length: 12 }, (_, i) => [`LT-${200 + i}`, 'Lantern', i % 2 ? 'Black' : 'Gold', 500, 2 + i / 4])]);
    expect([p.nouveaux, p.doublons, p.colonnes, p.ignorees]).toEqual([12, 0, ['code', 'label', 'couleur', '', ''], ['MOQ']]);
    expect(p.lignes.slice(0, 2).map((l) => [l.objet?.label, l.objet?.famille])).toEqual([['Lantern Gold LT-200', 'Lantern'], ['Lantern Black LT-201', 'Lantern']]);
  });

  it('« Total Quartz 5W30 » reste un bidon d\'huile, « Item » 1, 2, 3 n\'est le nom de rien, et une liste sans titres garde sa première ligne', () => {
    const huile = plan([['Désignation', 'Prix HT'], ['Total Quartz 5W30', ''], ['Filtre', '12,000'], ['Total', '']]);
    expect([huile.lignes.map((l) => l.objet?.label), huile.totaux.map((x) => x.texte)]).toEqual([['Total Quartz 5W30', 'Filtre'], ['Total']]);
    const rangs = plan([['Item', 'Description', 'Unit price'], [1, 'Lantern', 4], [2, 'Tray', 5], [3, 'Mirror', 6]]);
    expect(rangs.lignes.map((l) => l.objet?.label)).toEqual(['Lantern', 'Tray', 'Mirror']);
    for (const r of [[['Service de table', 'pièce'], ['Nappe', 'pièce']], [['Produit rouge', '12,500'], ['Produit vert', '14,000']], [['Pose de carrelage', 'Dépannage'], ['Peinture', 'Vernis']]]) expect(plan(r).nouveaux, JSON.stringify(r)).toBe(2);
  });

  // (constat 170) Les ventes d'un ancien logiciel donnaient « 6 nouveaux articles », nommés par leur numéro de facture.
  const VENTES = [['N° facture', 'Date', 'Client', 'Montant TTC', 'Reste à payer', 'Échéance'], ['F-41', '12/09/2026', 'Hôtel du Lac', 1190, 1190, '12/10/2026'], ['F-44', '18/09/2026', 'Garage Belvédère', 595, 200, '18/10/2026'], ['F-50', '02/10/2026', 'Pharmacie Centrale', 2380, 0, '02/11/2026']];
  const ou = (type: string, rangees: (string | number)[][], choix = {}) => { const p = C.planImport(type, T(rangees), { catalog: [], clients: [], suppliers: [], employees: [], company: co }, co, choix); return [p.autreListe, p.titresAutre]; };

  it('une liste de factures se dit dans chaque fenêtre, avec ses titres ; cocher « la première ligne donne les titres » passe outre', () => {
    const dits = ['N° facture', 'Date', 'Client', 'Reste à payer', 'Échéance'];
    expect(ou('catalogue', VENTES)).toEqual(['factures', dits]);
    expect(ou('catalogue', [['Export des factures 2026'], ...VENTES])).toEqual(['factures', dits]);
    expect(ou('fournisseurs', VENTES)).toEqual(['factures', dits]);
    expect(ou('salaries', VENTES)).toEqual(['factures', dits]);
    expect(ou('catalogue', [['Client', 'Total', 'Payé', 'Reste'], ['Hôtel du Lac', 1000, 10, 990], ['Garage', 500, 20, 480]])).toEqual(['factures', ['Client', 'Payé', 'Reste']]);
    expect(ou('catalogue', VENTES, { entete: true })).toEqual(['', []]);
    expect(plan(VENTES, { entete: true }).historique).toBe(false);   // aucun article à y prendre
    // Chez les clients, ses clients se prennent : chacun une fois.
    const clients = C.planImport('clients', T(VENTES), { clients: [], company: co }, co);
    expect([clients.autreListe, clients.nouveaux, clients.lignes[0]?.objet?.name]).toEqual(['', 3, 'Hôtel du Lac']);
    // Une date et un numéro écrits dans un en-tête de facture ne sont pas ses titres.
    expect(ou('catalogue', [['Invoice No.', 'Date', 'Customer'], ['SR-88', '2026-11-02', 'C-204'], ['Kod', 'Ad', 'Adet'], ['A-1', 'Kayis', 40]])).toEqual(['', []]);
  });

  it('des clients collés chez les fournisseurs se disent, et l\'inverse ; « Client, Solde » reste une liste de clients', () => {
    const clients = [['Client', 'Téléphone', 'Solde'], ['Hôtel du Lac', '71 000 111', 1190], ['Garage', '71 000 222', 0]], fournisseurs = [['Fournisseur', 'Téléphone'], ['Sopal', '71 000 333'], ['Ciment du Sud', '71 000 444']];
    expect([ou('fournisseurs', clients), ou('catalogue', clients), ou('clients', clients)]).toEqual([['clients', ['Client', 'Téléphone']], ['clients', ['Client', 'Téléphone']], ['', []]]);
    expect([ou('clients', fournisseurs), ou('catalogue', fournisseurs), ou('fournisseurs', fournisseurs)]).toEqual([['fournisseurs', ['Fournisseur', 'Téléphone']], ['fournisseurs', ['Fournisseur', 'Téléphone']], ['', []]]);
    expect(ou('fournisseurs', [['Désignation', 'Prix HT', 'TVA'], ['Ramette A4', '12,500', 19]])[0]).toBe('catalogue');
    // Des clients et ce qu'ils doivent, sans date ni numéro : chez les clients, ce n'est pas une liste de factures.
    expect(ou('clients', [['Client', 'Total', 'Payé', 'Reste'], ['Hôtel du Lac', 1000, 10, 990], ['Garage', 500, 20, 480]])).toEqual(['', []]);
  });

  it('un historique n\'est pas une facture : ses quantités ne font pas un stock, et chez un fournisseur son prix est un coût', () => {
    const ligne = (qui: string, r: (string | number)[][]) => [['Date', qui, 'Article', 'Quantité', 'Prix unitaire', 'Montant'], ...r];
    const ventes = plan(ligne('Client', [['01/09/2026', 'Hôtel du Lac', 'Lanterne', 4, 35, 140], ['02/09/2026', 'Garage', 'Plateau', 2, 50, 100], ['05/09/2026', 'Café', 'Miroir', 3, 88, 264]]));
    expect([ventes.facture, ventes.historique, ventes.colonnes, ventes.ignorees]).toEqual([null, true, ['', '', 'label', '', 'unitPrice', ''], ['Date', 'Client', 'Quantité', 'Montant']]);
    const achats = plan(ligne('Fournisseur', [['01/09/2026', 'Sopal', 'Robinet', 4, 35, 140], ['02/09/2026', 'Sopal', 'Vanne', 2, 50, 100], ['05/09/2026', 'Ciment du Sud', 'Sac', 10, 9, 90]]));
    expect([achats.facture, achats.historique, lus(achats)[0]]).toEqual([null, true, ['Robinet', '', 0, 35]]);
    // Un inventaire chiffré garde ses quantités, même avec le fournisseur de chaque article.
    const inventaire = plan([['Référence', 'Désignation', 'Fournisseur', 'Quantité', 'Prix d\'achat', 'Valeur'], ['A1', 'Robinet', 'Sopal', 4, 35, 140], ['A2', 'Vanne', 'Sopal', 2, 50, 100], ['A3', 'Sac', 'Ciment du Sud', 10, 9, 90]]);
    expect([inventaire.facture, inventaire.historique, inventaire.colonnes]).toEqual([null, false, ['code', 'label', '', 'initialQty', 'unitCost', '']]);
    // La facture du mois d'une carrière : une date et un bon de livraison par ligne, mais UNE facture.
    const mois = plan([['Date', 'N° BL', 'Désignation', 'Quantité', 'Prix unitaire', 'Montant'], ['01/09/2026', 'BL-1', 'Gravier', 4, 35, 140], ['02/09/2026', 'BL-2', 'Sable', 2, 50, 100], ['05/09/2026', 'BL-3', 'Gravillon', 10, 9, 90]]);
    expect([mois.facture?.lignes, mois.historique, lus(mois)[0]]).toEqual([3, false, ['Gravier', '', 0, 35]]);
  });
});
