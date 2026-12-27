// Les lignes d'un tableur dans une facture d'achat (1.390.442 ; docs/achats.md) : le calcul. Les tableaux sont inventés, à l'image de ceux que
// des fournisseurs envoient (en-tête de quinze lignes, titres en anglais, prix à quatre décimales, « TOTAL » en bas).
import { describe, it, expect } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Ligne = { n: number; code: string; label: string; qty: number; unit: string; prix: number | ''; total: number | null; taux: number | null; frais: boolean; itemId?: string; neuf?: string; homonymes?: number; tauxInconnu: string };
type Cote = { ligne: number; texte: string; motif: string };
type Plan = { lignes: Ligne[]; cote: Cote[]; refus: Cote[]; totaux: { ligne: number; texte: string; montant: number | null }[]; champs: string[]; titres: string[]; ignorees: string[]; forme: string;
  devise: string; cur: string; deviseConnue: boolean; ecarts: Ligne[]; parPrix: number; parTotaux: number; selon: string; total: number; neufs: { label: string; code: string; codePris: string }[]; sansPrix: number; annonce: { montant: number } | null; ligneTitres: number };
type LigneAchat = { ref?: string; label: string; qty: number; unit: string; unitPrice: number | ''; vatRate: number; itemId?: string; destination: string };
const L = ecranDeLaPlateforme('lignes-achat.js') as { plan: (t: string, d: Obj, p: Obj, c: Obj, o?: Obj) => Plan;
  construire: (p: Plan, piece: Obj, c: Obj, s: Obj | null, creer: string) => { articles: Obj[]; lignes: LigneAchat[] }; lireNombre: (v: unknown, f: string) => { n: number | null; reste: string };
  meilleureFeuille: (t: string[], d: Obj, p: Obj, c: Obj) => number;
  articlesDesLignes: (l: Obj[], rangs: number[], p: Obj, d: Obj, c: Obj, s: Obj | null) => { articles: Obj[]; liens: { rang: number; article: Obj }[] } };
const C = ecranDeLaPlateforme('core.js') as { purchaseTotals: (p: Obj, c: Obj) => { totalHT: number; totalTTC: number } };

const CO = { currency: 'DT', regime: 'reel', country: 'Tunisie' };
const USD = { currency: 'USD', exchangeRate: 3.1, kind: 'facture', date: '2026-12-20' };
const CHINE = { id: 'f', name: 'Ningbo', country: 'Chine', currency: 'USD' };
const vide = { catalog: [] };
const tsv = (rows: unknown[][]) => rows.map(r => r.join('\t')).join('\n');
const total = (l: LigneAchat[], cur: string) => C.purchaseTotals({ currency: cur, lines: l }, CO).totalHT;

describe('lire la facture d\'un fournisseur', () => {
  it('une facture chinoise de 120 lignes : l\'en-tête passé, les colonnes reconnues, le total qui tombe juste', () => {
    const rows: unknown[][] = [['NINGBO SUNRISE AUTO PARTS CO., LTD'], ['No. 88 Changjiang Road, Ningbo, China', '', 'Tel: 0574-8888 1234'], [], ['COMMERCIAL INVOICE'], ['To:', 'SOTRADIM SARL, Tunis', '', 'Invoice No.:', 'NB-2026-118'],
      ['', '', '', 'Date:', '2026-12-02'], [], ['No.', 'Item No.', 'Description of goods', 'CTNS', 'QTY/CTN', 'Total QTY', 'U/Price(USD)', 'Amount(USD)', 'G.W.(KGS)']];
    let somme = 0;
    for (let i = 1; i <= 120; i++) { const q = (i % 7 + 1) * 24, p = [0.35, 1.2, 12.5, 0.0125][i % 4] ?? 0, m = Math.round(q * p * 100) / 100; somme += m; rows.push([i, `SR-${1000 + i}`, `Brake pad set type ${i}`, i % 7 + 1, 24, q, p, m, 12.4]); }
    somme = Math.round(somme * 100) / 100;
    rows.push(['TOTAL', '', '', 480, '', 11500, '', somme, 1488]);
    const p = L.plan(tsv(rows), vide, USD, CO);
    expect(p.champs).toEqual(['', 'code', 'label', '', '', 'qty', 'prix', 'total', '']);
    expect(p.lignes).toHaveLength(120);
    expect(p.lignes[0]).toMatchObject({ n: 9, code: 'SR-1001', label: 'Brake pad set type 1', qty: 48, prix: 1.2 });
    expect([p.refus, p.cote, p.ecarts]).toEqual([[], [], []]);
    expect(p.total).toBe(somme);
    expect(p.annonce).toMatchObject({ montant: somme });
    expect([p.devise, p.neufs.length]).toEqual(['USD', 120]);
    const w = L.construire(p, USD, CO, CHINE, 'stock');
    expect(w.articles).toHaveLength(120);
    expect(w.articles[0]).toMatchObject({ label: 'Brake pad set type 1', code: 'SR-1001', tracked: true, unitCost: 3.72, vatRate: 19, unitPrice: 0, initialQty: 0 });
    expect(w.lignes[0]).toMatchObject({ label: 'Brake pad set type 1', qty: 48, unitPrice: 1.2, vatRate: 0, destination: 'stock', itemId: w.articles[0]?.id });
    expect(total(w.lignes, 'USD')).toBe(somme);
  });

  // (1.390.450) Une case de tableur sur plusieurs lignes (« Brake pad », une ligne vide, « front ») : une seule désignation, propre, et
  // le numéro de ligne reste celui du tableur, lignes vides comprises.
  it('une case sur plusieurs lignes, même avec une ligne vide, fait une désignation d\'une ligne ; les numéros restent ceux du tableur', () => {
    const t = 'Item No.\t"Description\n(EN)"\tQTY\tU/Price\tAmount\nA1\t"Brake pad\n\nfront, 24"" set"\t10\t2\t20\n\n\t\t\t\t\nA2\t"Oil filter\n\t\nModel X"\t5\t4\t20\nTOTAL\t\t15\t\t40';
    for (const texte of [t, t.replace(/\n/g, '\r\n')]) {
      const p = L.plan(texte, vide, USD, CO);
      expect(p.lignes.map(l => [l.n, l.code, l.label, l.qty, l.prix])).toEqual([[2, 'A1', 'Brake pad front, 24" set', 10, 2], [5, 'A2', 'Oil filter Model X', 5, 4]]);
      expect([p.titres[1], p.totaux[0]?.ligne, p.refus, p.cote]).toEqual(['Description (EN)', 6, [], []]);
    }
  });

  it('un prix à quatre décimales reste entier, et un prix affiché arrondi laisse la place au montant quand le total du fichier le dit', () => {
    const p = L.plan(tsv([['Désignation', 'Qté', 'P.U.', 'Montant'], ['Vis 4x40', 10000, '0.0125', '125.00'], ['Rondelle', 5000, 0.004, 20], ['TOTAL', '', '', 145]]), vide, USD, CO);
    expect(p.lignes.map(l => l.prix)).toEqual([0.0125, 0.004]);
    expect([p.selon, p.total]).toEqual(['prix', 145]);
    // La même facture, imprimée à deux décimales : 0,01 × 10 000 fait 100, la ligne dit 125.
    const t = [['Désignation', 'Qté', 'P.U.', 'Montant'], ['Vis 4x40', 10000, '0.01', '125.00'], ['Rondelle', 5000, '0.01', '20.00'], ['Écrou', 100, '0.50', '50.00']];
    const q = L.plan(tsv([...t, ['TOTAL', '', '', 195]]), vide, USD, CO);
    expect([q.ecarts.length, q.selon, q.parPrix, q.parTotaux, q.total]).toEqual([2, 'totaux', 200, 195, 195]);
    expect(q.lignes.map(l => l.prix)).toEqual([0.0125, 0.004, 0.5]);
    // Sans total dans le fichier, rien ne tranche : les prix écrits, et c'est à la personne de choisir.
    const r = L.plan(tsv(t), vide, USD, CO);
    expect([r.selon, r.total, r.lignes[0]?.prix]).toEqual(['prix', 200, 0.01]);
    expect(L.plan(tsv(t), vide, USD, CO, { selon: 'totaux' }).total).toBe(195);
  });

  it('les nombres à l\'américaine, à la française, collés à leur devise ou à leur unité', () => {
    const lire = (v: string, f = 'auto') => L.lireNombre(v, f).n;
    expect(['1,250.50', '1.250,50', '1 250,500', '1\u202f250,500', 'US$ 12.50', '$1,250.00', '12,50 €', '240PCS', "1'250.00", '0.0125', '.35'].map(v => lire(v))).toEqual([1250.5, 1250.5, 1250.5, 1250.5, 12.5, 1250, 12.5, 240, 1250, 0.0125, 0.35]);
    expect([lire('1,250', 'us'), lire('1.250', 'fr'), lire('1,250'), lire('1.250'), lire('0.125', 'fr')]).toEqual([1250, 1250, 1.25, 1.25, 0.125]);
    expect([lire('(25.00)'), lire('-25'), lire('−25,5')]).toEqual([-25, -25, -25.5]);
    expect([lire(''), lire('-'), lire('N/A'), lire('FOC')]).toEqual([null, null, null, 0]);
    expect([lire('12 x 6'), lire('A12-6B4'), lire('SR-12')].every(Number.isNaN)).toBe(true);
    // « 1,250 » en quantité et « 12.50 » en prix : le fichier est américain, mille deux cent cinquante pièces.
    const us = L.plan('Description,Qty,Unit price\nBolt M8,"1,250",12.50\nNut M8,"3,000",4.75', vide, USD, CO);
    expect(us.lignes.map(l => [l.qty, l.prix])).toEqual([[1250, 12.5], [3000, 4.75]]);
    // Rien que des « 1,250 » : le montant de la ligne tranche.
    const parMontant = L.plan('Description;Qty;Unit price;Amount\nMotor;1,250;1,200;1,500,000\nPump;3,000;2,400;7,200,000', vide, USD, CO);
    expect(parMontant.lignes.map(l => [l.qty, l.prix, l.total])).toEqual([[1250, 1200, 1500000], [3000, 2400, 7200000]]);
    // Le tableau tunisien, au millime : « 1,250 » est un dinar deux cent cinquante.
    const tn = L.plan('Désignation;Qté;PU HT;Montant HT\nCiment;12;1,250;15,000\nSable;2;18,500;37,000', vide, { currency: 'DT' }, CO);
    expect(tn.lignes.map(l => [l.qty, l.prix])).toEqual([[12, 1.25], [2, 18.5]]);
  });

  it('le total, les titres de section, les titres répétés, le fret et une remise : chacun à sa place, et tout se dit', () => {
    const p = L.plan(tsv([['Ref', 'Désignation', 'Qté', 'Unité', 'Prix unitaire', 'Montant'], ['', 'FREINAGE', '', '', '', ''], ['A1', 'Plaquette', 10, 'PCS', 5, 50], ['Ref', 'Désignation', 'Qté', 'Unité', 'Prix unitaire', 'Montant'],
      ['T5', 'Total Quartz 5W30', 4, 'PCS', 20, 80], ['A2', 'Disque', 0, 'PCS', 9, 0], ['A3', 'Étrier', 'douze', 'PCS', 9, 108], ['', '', 3, '', 7, 21], ['', 'Remise', '', '', '', -10], ['', 'Sous-total', '', '', '', 130],
      ['', 'Fret maritime', '', '', '', 300], ['', 'TOTAL', '', '', '', 430]]), vide, USD, CO);
    expect(p.lignes.map(l => [l.label, l.qty, l.prix, l.frais])).toEqual([['Plaquette', 10, 5, false], ['Total Quartz 5W30', 4, 20, false], ['Fret maritime', 1, 300, true]]);
    expect(p.cote.map(x => [x.ligne, x.texte, x.motif])).toEqual([[2, 'FREINAGE', 'texte'], [6, 'Disque', 'zéro']]);
    expect(p.refus.map(x => [x.ligne, x.motif])).toEqual([[7, '« douze » n\'est pas une quantité'], [8, 'elle n\'a ni désignation ni référence'], [9, 'son montant est négatif (une remise, un retour)']]);
    expect(p.totaux.map(x => x.montant)).toEqual([130, 430]);
    expect(p.annonce).toMatchObject({ montant: 430 });
    // Le fret n'est pas un article : une ligne libre, en charge.
    expect(p.neufs.map(n => n.label)).toEqual(['Plaquette', 'Total Quartz 5W30']);
    expect(L.construire(p, USD, CO, CHINE, 'stock').lignes[2]).toMatchObject({ label: 'Fret maritime', destination: 'charge' });
  });

  it('deux colonnes de prix : celle de la devise de la pièce ; une autre devise se dit', () => {
    const t = tsv([['Item', 'Description', 'Quantity', 'Unit price USD', 'Unit price EUR'], [1, 'Pump', 2, 110, 100], [2, 'Valve', 3, 55, 50]]);
    expect(L.plan(t, vide, USD, CO).lignes.map(l => l.prix)).toEqual([110, 55]);
    expect(L.plan(t, vide, { ...USD, currency: 'EUR' }, CO).lignes.map(l => l.prix)).toEqual([100, 50]);
    const un = tsv([['Description', 'Qty', 'Price (RMB)'], ['Pump', 2, 110]]);
    expect(L.plan(un, vide, USD, CO)).toMatchObject({ devise: 'CNY', deviseConnue: false });
    expect(L.plan(tsv([['Currency: EUR'], ['Description', 'Qty', 'Price'], ['Pump', 2, 110]]), vide, USD, CO)).toMatchObject({ devise: 'EUR', deviseConnue: true });
  });

  it('une facture de Chine, titrée en chinois, seul ou devant l\'anglais', () => {
    const rows = [['A-1', '水泵 Pump', 'PCS', 1200, 3.5, 4200], ['A-2', '阀门 Valve', 'PCS', 300, 2, 600]];
    const seul = L.plan(tsv([['序号', '货号', '品名', '单位', '数量', '单价(USD)', '金额'], ...rows.map((r, i) => [i + 1, ...r]), ['', '合计', '', '', 1500, '', 4800]]), vide, USD, CO);
    expect(seul.champs).toEqual(['', 'code', 'label', 'unit', 'qty', 'prix', 'total']);
    expect([seul.lignes.map(l => [l.code, l.label, l.qty, l.prix]), seul.annonce?.montant, seul.devise]).toEqual([[['A-1', '水泵 Pump', 1200, 3.5], ['A-2', '阀门 Valve', 300, 2]], 4800, 'USD']);
    // Un article nommé en chinois seul garde son nom, et n'est pas pris pour un autre.
    const noms = L.plan(tsv([['品名', '数量', '单价'], ['水泵', 2, 5], ['阀门', 3, 6]]), vide, USD, CO);
    expect(noms.neufs.map(n => n.label)).toEqual(['水泵', '阀门']);
    const deux = L.plan(tsv([['货号 Item No.', '品名 Description', '数量 QTY', '单位 Unit', '单价 Unit price', '金额 Amount'], ['A-1', 'Pump', 2, 'PCS', 3, 6]]), vide, USD, CO);
    expect(deux.champs).toEqual(['code', 'label', 'qty', 'unit', 'prix', 'total']);
  });

  it('un prix de vente, une remise, un poids ou une TTC ne passent jamais pour le prix d\'achat', () => {
    const p = L.plan(tsv([['Code', 'Désignation', 'Qté', 'Prix de vente', 'Remise %', 'Poids', 'PU TTC', 'Prix d\'achat HT'], ['A', 'Pompe', 2, 250, 5, 3.2, 119, 100]]), vide, { currency: 'DT' }, CO);
    expect(p.champs).toEqual(['code', 'label', 'qty', '', '', '', '', 'prix']);
    expect(p.lignes[0]?.prix).toBe(100);
    expect(p.ignorees).toEqual(['Prix de vente', 'Remise %', 'Poids', 'PU TTC']);
    // Rien que le prix de vente : aucun prix, et la ligne l'attend.
    const v = L.plan(tsv([['Désignation', 'Qté', 'Prix de vente'], ['Pompe', 2, 250]]), vide, { currency: 'DT' }, CO);
    expect([v.lignes[0]?.prix, v.sansPrix]).toEqual(['', 1]);
  });

  it('les colonnes choisies à la main l\'emportent, et des lignes sans titres se lisent quand même', () => {
    const t = tsv([['Désignation', 'Qté', 'Prix de vente'], ['Pompe', 2, 250]]);
    expect(L.plan(t, vide, { currency: 'DT' }, CO, { champs: ['label', 'qty', 'prix'] }).lignes[0]?.prix).toBe(250);
    const nu = L.plan(tsv([['SR-1', 'Pompe à eau', 2, 110.5, 221], ['SR-2', 'Vanne', 3, 55, 165]]), vide, USD, CO);
    expect(nu.champs).toEqual(['code', 'label', 'qty', 'prix', 'total']);
    expect(nu.lignes.map(l => [l.code, l.label, l.qty, l.prix])).toEqual([['SR-1', 'Pompe à eau', 2, 110.5], ['SR-2', 'Vanne', 3, 55]]);
  });
});

describe('les articles', () => {
  const cat = { catalog: [{ id: 'a', code: 'SR-1', label: 'Pompe', tracked: true, unit: 'u', vatRate: 19 }, { id: 'b', code: '', label: 'Vanne', tracked: false, vatRate: 7 },
    { id: 'c', label: 'Joint', tracked: true }, { id: 'd', label: 'joint', tracked: true }, { id: 'e', label: 'Vieux filtre', archived: true, tracked: true }] };
  const t = tsv([['Ref', 'Désignation', 'Qté', 'Prix'], ['sr-1', 'Water pump', 2, 10], ['', 'VANNE', 1, 5], ['', 'Joint', 1, 1], ['N1', 'Filtre', 3, 4], ['N1', 'Filtre', 1, 4], ['', 'Vieux filtre', 1, 4]]);

  it('reconnus par leur référence, sinon par leur nom ; un nom porté deux fois ne désigne personne ; un article neuf naît une fois', () => {
    const p = L.plan(t, cat, USD, CO);
    expect(p.lignes.map(l => l.itemId || l.neuf || `${l.homonymes} homonymes`)).toEqual(['a', 'b', '2 homonymes', 'c:n1', 'c:n1', 'n:vieux filtre']);
    const w = L.construire(p, USD, CO, CHINE, 'stock');
    expect(w.articles.map(a => [a.label, a.code, a.tracked])).toEqual([['Filtre', 'N1', true], ['Vieux filtre', '', true]]);
    expect(w.lignes.map(l => [l.label, l.destination])).toEqual([['Pompe', 'stock'], ['Vanne', 'charge'], ['Joint', 'charge'], ['Filtre', 'stock'], ['Filtre', 'stock'], ['Vieux filtre', 'stock']]);
    expect(w.lignes[3]?.itemId).toBe(w.lignes[4]?.itemId);
  });

  it('(1.390.446) deux références du même nom font deux articles, même quand le catalogue porte déjà ce nom', () => {
    const p = L.plan(tsv([['Ref', 'Désignation', 'Qté', 'Prix'], ['SR-2', 'Pompe', 2, 10], ['SR-1', 'Pompe', 1, 8], ['N2', 'Vanne', 1, 5]]), cat, USD, CO);
    // « Vanne » n'a pas de référence au catalogue : c'est elle.
    expect(p.lignes.map(l => l.itemId || l.neuf)).toEqual(['c:sr-2', 'a', 'b']);
  });

  it('sans suivi, ou pas du tout : c\'est la personne qui le dit', () => {
    const p = L.plan(t, cat, USD, CO);
    const sans = L.construire(p, USD, CO, CHINE, 'sans'), non = L.construire(p, USD, CO, CHINE, 'non');
    expect([sans.articles.map(a => a.tracked), sans.lignes[3]?.destination]).toEqual([[false, false], 'charge']);
    expect([non.articles, non.lignes[3]?.itemId, non.lignes[0]?.itemId]).toEqual([[], undefined, 'a']);
  });

  it('une ligne sans article garde sa référence, et l\'article créé ensuite la prend', () => {
    const p = L.plan(tsv([['Ref', 'Désignation', 'Qté', 'Prix'], ['SR-7', 'Pompe à eau', 2, 10], ['SR-8', 'SR-8 Vanne', 1, 8], ['SR-9', '', 1, 5], ['', 'Joint torique', 4, 1]]), vide, USD, CO);
    const { lignes } = L.construire(p, USD, CO, CHINE, 'non');
    expect(lignes.map((l) => [l.label, l.ref])).toEqual([['SR-7 Pompe à eau', 'SR-7'], ['SR-8 Vanne', 'SR-8'], ['SR-9', 'SR-9'], ['Joint torique', undefined]]);
    const r = L.articlesDesLignes(lignes, [0, 1, 2, 3], USD, vide, CO, CHINE);
    expect(r.articles.map((a) => [a.code, a.label])).toEqual([['SR-7', 'Pompe à eau'], ['SR-8', 'Vanne'], ['SR-9', 'SR-9'], ['', 'Joint torique']]);
    // Avec l'article, c'est lui qui porte la référence : la ligne n'en répète rien.
    expect(L.construire(p, USD, CO, CHINE, 'stock').lignes.map((l) => [l.label, l.ref])).toEqual([['Pompe à eau', undefined], ['SR-8 Vanne', undefined], ['SR-9', undefined], ['Joint torique', undefined]]);
  });

  it('la même référence pour trois couleurs fait trois articles, et la première garde la référence', () => {
    const p = L.plan(tsv([['Model', 'Item', 'Color', 'Qty', 'Price'], ['X9', 'Chair', 'Black', 5, 10], ['X9', 'Chair', 'White', 5, 10], ['X9', 'Chair', 'Black', 2, 10]]), vide, USD, CO);
    expect(p.lignes.map(l => l.label)).toEqual(['Chair Black', 'Chair White', 'Chair Black']);
    expect(p.neufs.map(n => [n.label, n.code, n.codePris])).toEqual([['Chair Black', 'X9', ''], ['Chair White', '', 'X9']]);
  });

  it('la TVA : celle du fichier chez un fournisseur d\'ici, jamais chez un fournisseur étranger ; sans colonne, celle qu\'on propose', () => {
    const f = tsv([['Désignation', 'Qté', 'PU HT', 'TVA'], ['Papier', 10, 4, '7%'], ['Encre', 1, 30, 0.19], ['Colle', 1, 3, '']]);
    const p = L.plan(f, vide, { currency: 'DT' }, CO), ici = { id: 'x', name: 'SOTUP', country: 'Tunisie' };
    expect(L.construire(p, { currency: 'DT' }, CO, ici, 'sans').lignes.map(l => l.vatRate)).toEqual([7, 19, 19]);
    expect(L.construire(p, USD, CO, CHINE, 'sans').lignes.map(l => l.vatRate)).toEqual([0, 0, 0]);
    // Une fiche sans devise (la plupart, au premier achat) : c'est la pièce, en dollars, qui dit qu'il est à l'étranger.
    expect(L.construire(p, USD, CO, { id: 'y', name: 'Ningbo' }, 'sans').lignes.map(l => l.vatRate)).toEqual([0, 0, 0]);
  });

  it('des références qui se suivent restent des références ; un numéro de ligne n\'en est pas une', () => {
    const lue = (titre: string, refs: string[]) => L.plan(tsv([[titre, 'Description', 'QTY', 'U/Price(USD)'], ...refs.map((r, i) => [r, `Pump ${'abc'[i]}`, 24 + 5 * i, 3])]), vide, USD, CO).lignes.map((l) => l.code);
    expect(lue('Référence', ['0012', '0013', '0014'])).toEqual(['0012', '0013', '0014']);
    expect(lue('Item No.', ['1201', '1202', '1203'])).toEqual(['1201', '1202', '1203']);
    expect(lue('Code', ['41', '42', '43'])).toEqual(['41', '42', '43']);
    // « 1, 2, 3 », même écrits « 001 », et la suite d'une page (« 26, 27 ») sous un titre qui ne dit pas « référence ».
    for (const [titre, refs] of [['Item No.', ['1', '2', '3']], ['Référence', ['001', '002', '003']], ['Item No.', ['26', '27', '28']]] as [string, string[]][]) expect(lue(titre, refs)).toEqual(['', '', '']);
  });

  it('un classeur à plusieurs feuilles : celle qui porte les prix, jamais la liste de colisage', () => {
    const colis = tsv([['Item No.', 'Description', 'CTNS', 'QTY'], ['A', 'Pump', 1, 24], ['B', 'Valve', 1, 24], ['C', 'Hose', 1, 24]]);
    const facture = tsv([['Item No.', 'Description', 'QTY', 'U/Price(USD)'], ['A', 'Pump', 24, 3], ['B', 'Valve', 24, 4]]);
    expect(L.meilleureFeuille([colis, facture, ''], vide, USD, CO)).toBe(1);
    expect(L.meilleureFeuille([colis, ''], vide, USD, CO)).toBe(0);
  });

  it('les lignes déjà dans la pièce (lues sur un PDF) : un article par nom, au coût en dinars, et ce qui prête à confusion attend la personne', () => {
    const l = [{ label: 'Pompe', qty: 2, unitPrice: 10 }, { label: 'Filtre à huile', qty: 3, unitPrice: 4 }, { label: 'FILTRE À HUILE ', qty: 1, unitPrice: 4 }, { label: 'Joint', qty: 1, unitPrice: 1 },
      { label: 'Vanne', qty: 1, unitPrice: 5 }, { label: '', qty: 1, unitPrice: 5 }];
    const r = L.articlesDesLignes(l, [0, 1, 2, 3, 4, 5], USD, cat, CO, CHINE);
    expect(r.articles.map(a => [a.label, a.tracked, a.unitCost])).toEqual([['Filtre à huile', true, 12.4]]);
    expect(r.liens.map(x => [x.rang, x.article.id === 'a' ? 'a' : x.article.label])).toEqual([[0, 'a'], [1, 'Filtre à huile'], [2, 'Filtre à huile']]);
  });
});
