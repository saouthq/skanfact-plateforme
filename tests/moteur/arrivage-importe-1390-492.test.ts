// 1.390.492 : la liste d'arrivage d'un importateur. Son tableau écrit « REFERANCE » et « Qut », nomme ses articles par leur seul type, met son code à lui à côté de la référence
// de l'usine, répète sa commande sur chaque ligne, et ne dit ni « Montant », ni « Facture », ni la monnaie. Cent articles entraient à l'unité, sans leur
// référence, et le prix de l'usine devenait un prix de vente. Tableaux inventés.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
interface Ligne { statut: string; objet: Obj; existant: string | null; complete: string[] }
interface Plan { colonnes: string[]; nouveaux: number; ignorees: string[]; historique: boolean; supposee: boolean; lignes: Ligne[]; distingues: { n: number; types: string[]; exemple: string; famille: boolean } | null;
  facture: { lignes: number; total: number; commande?: string; devise: string } | null; monnaie: { code: string; champ: string; dUsine: boolean; exemple: number | null } | null }
interface PlanLignes { champs: string[]; lignes: Obj[]; total: number; pieces: number; unite: string; commande: { titre: string; valeurs: string[] } | null; monnaieTue: string; ignorees: string[]; neufs: { label: string; code: string; famille?: string }[] }
const C = ecranDeLaPlateforme('core.js') as unknown as {
  planImport: (type: string, texte: string, data: unknown, company: unknown, choix?: unknown) => Plan; DEFAULT_COMPANY: object; lireTitre: (t: string) => [string, number][];
  objetDeLaCommande: (x: unknown) => string; articlesLus: (data: unknown, lignes: Obj[], tous?: boolean) => (l: Obj) => Obj | null };
const L = ecranDeLaPlateforme('lignes-achat.js') as unknown as {
  plan: (texte: string, data: unknown, piece: unknown, company: unknown, choix?: unknown) => PlanLignes; construire: (p: PlanLignes, piece: unknown, company: unknown, s: unknown, creer: string, suivre: boolean) => { articles: Obj[]; lignes: Obj[] };
  reconnaitre: (textes: string[], data: unknown, company: unknown, o?: unknown) => { facture: boolean; commande: string; lignes: number; total: number; texte: string } | null };
const co = { ...C.DEFAULT_COMPANY, currency: 'DT' };
const T = (rangees: (string | number)[][]) => rangees.map((r) => r.join('\t')).join('\n');
const catalogue = (rangees: (string | number)[][], choix = {}, articles: Obj[] = []) => C.planImport('catalogue', T(rangees), { catalog: articles, company: co }, co, choix);
const achat = (rangees: (string | number)[][], choix = {}, articles: Obj[] = [], piece: Obj = {}) => L.plan(T(rangees), { catalog: articles }, { currency: 'DT', exchangeRate: 1, ...piece }, co, choix);
const reconnaitre = (rangees: (string | number)[][], o?: unknown) => L.reconnaitre([T(rangees)], { catalog: [] }, co, o);
const premier = (p: Plan) => p.lignes[0]?.objet ?? {};

// Vingt-trois articles : douze lanternes, dix miroirs, un seul plateau.
const LIGNES = Array.from({ length: 23 }, (_, i) => ({ code: `00${18_100 + i}`, nom: i < 12 ? 'Lanterne' : i < 22 ? 'Miroir' : 'Plateau', ref: i % 2 ? `LT-${200 + i}` : String(700 + i), prix: i % 3 ? 3.75 : 1.5, qty: 12 * (1 + (i % 4)) }));
const ARRIVAGE: (string | number)[][] = [['CODE ARTICLE', 'DESIGNATION ', 'REFERANCE', 'PRIX', 'Qut', 'N COMMANDE'], ...LIGNES.map((l) => [l.code, l.nom, l.ref, l.prix, l.qty, 'C2207'])];
const TOTAL = LIGNES.reduce((s, l) => s + l.prix * l.qty, 0), PIECES = LIGNES.reduce((s, l) => s + l.qty, 0);

describe('1.390.492 : la liste d\'arrivage d\'un importateur', () => {
  it('dans un achat : la quantité, le prix, son code, et la référence de l\'usine dans le nom', () => {
    const p = achat(ARRIVAGE);
    expect(p.champs).toEqual(['code', 'label', 'ref', 'prix', 'qty', '']);
    expect([p.lignes.length, p.pieces, p.total, p.ignorees]).toEqual([23, PIECES, TOTAL, []]);
    const { articles, lignes } = L.construire(p, { currency: 'DT', exchangeRate: 1 }, co, null, 'stock', true);
    expect(articles.slice(0, 2).map((a) => [a['label'], a['code'], a['famille'], a['unitPrice'], a['tracked']])).toEqual([['Lanterne 700', '0018100', 'Lanterne', 0, true], ['Lanterne LT-201', '0018101', 'Lanterne', 0, true]]);
    expect(lignes.slice(0, 2).map((l) => [l['label'], l['qty'], l['unitPrice'], l['destination']])).toEqual([['Lanterne 700', 12, 1.5, 'stock'], ['Lanterne LT-201', 24, 3.75, 'stock']]);
  });

  it('l\'article seul de son type suit la même règle : sa référence ne se perd pas, et il a sa famille', () => {
    expect(achat(ARRIVAGE).neufs.at(-1)).toMatchObject({ label: 'Plateau 722', code: '0018122', famille: 'Plateau' });
    const p = catalogue(ARRIVAGE), dernier = p.lignes.at(-1)?.objet;
    expect([dernier?.['label'], dernier?.['famille']]).toEqual(['Plateau 722', 'Plateau']);
    // Le compte dit ceux qui partagent leur nom, pas lui.
    expect(p.distingues).toMatchObject({ n: 22, exemple: 'Lanterne 700', famille: true });
    // Un vrai catalogue, où deux articles seulement portent le même nom : les autres gardent le leur.
    const noms = ['Vis', 'Vis', 'Clou', 'Écrou', 'Rondelle', 'Cheville', 'Boulon', 'Crochet', 'Piton', 'Goupille', 'Rivet', 'Agrafe'];
    const quincaillerie = catalogue([['Code article', 'Désignation', 'Référence', 'Prix'], ...noms.map((n, i) => [`Q${i}`, n, `R-${i}`, 5 + i])]);
    expect(quincaillerie.lignes.map((l) => l.objet['label']).slice(0, 4)).toEqual(['Vis R-0', 'Vis R-1', 'Clou', 'Écrou']);
    expect(quincaillerie.lignes.map((l) => l.objet['famille'] ?? '').slice(2)).toEqual(Array(10).fill(''));
  });

  it('dans le catalogue : c\'est un achat, son prix n\'est pas un prix de vente et sa quantité n\'est pas un stock', () => {
    const p = catalogue(ARRIVAGE);
    expect(p.facture).toMatchObject({ lignes: 23, total: TOTAL, commande: 'Commande C2207' });
    expect([p.nouveaux, p.colonnes, p.ignorees]).toEqual([23, ['code', 'label', 'ref', '', '', ''], ['Qut']]);
    expect([premier(p)['unitPrice'], premier(p)['unitCost'], premier(p)['tracked']]).toEqual([0, 0, undefined]);
    // Rien ne dit la monnaie : 1,5 n'entre pas comme 1,500 DT. Un cours la donne, ou la personne dit que ce sont des dinars.
    expect(p.monnaie).toMatchObject({ code: '', champ: 'unitCost', dUsine: false, exemple: 1.5 });
    expect(premier(catalogue(ARRIVAGE, { cours: 3 }))['unitCost']).toBe(4.5);
    expect([premier(catalogue(ARRIVAGE, { monnaie: 'base' }))['unitCost'], premier(catalogue(ARRIVAGE, { monnaie: 'base' }))['unitPrice']]).toEqual([1.5, 0]);
    // « Lire la liste telle quelle » : c'était un inventaire, avec ses prix de vente.
    expect(catalogue(ARRIVAGE, { facture: 'non' }).colonnes).toEqual(['code', 'label', 'ref', 'unitPrice', 'initialQty', '']);
  });

  it('un titre tapé vite se lit ; un mot qui ressemble à un titre reste ce qu\'il est', () => {
    const lu = (t: string) => C.lireTitre(t).map(([k]) => k)[0] ?? '';
    expect(['REFERANCE', 'Refrence', 'Qut', 'Qnt', 'Quantitee', 'Quatité', 'Desigantion', 'Designaton', 'Prx', 'Montat', 'Px unitaire'].map(lu)).toEqual(['code', 'code', 'qty', 'qty', 'qty', 'qty', 'label', 'label', 'prix', 'total', 'prix']);
    expect(['Paille', 'Peinture', 'Saison', 'Préférence', 'Facteur', 'Marque', 'Potable'].map(lu)).toEqual(['', '', '', '', '', '', '']);
    // Les autres listes aussi, une fois la ligne des titres trouvée.
    const clients = C.planImport('clients', T([['Nom', 'Telephonne', 'Adrese'], ['Hôtel du Lac', '71 234 567', 'Rue du Lac'], ['Garage', '72 111 222', 'Rue de Sfax']]), { clients: [] }, co);
    expect(clients.colonnes).toEqual(['name', 'phone', 'address']);
    // Sans titres, une liste garde sa première ligne : « Eau potable » n'est pas « Portable ».
    const sans = C.planImport('clients', 'Eau potable du Nord\nGarage Central', { clients: [] }, co);
    expect(sans.lignes.map((l) => l.objet['name'])).toEqual(['Eau potable du Nord', 'Garage Central']);
  });

  it('deux colonnes de code : la sienne est le code, celle du fournisseur distingue, dans un sens comme dans l\'autre', () => {
    const inverse = [['Réf. fournisseur', 'Désignation', 'Code article', 'Prix', 'Qté', 'PO'], ...LIGNES.map((l) => [l.ref, l.nom, l.code, l.prix, l.qty, 'PO-88'])];
    expect([achat(inverse).champs, catalogue(inverse).colonnes]).toEqual([['ref', 'label', 'code', 'prix', 'qty', ''], ['ref', 'label', 'code', '', '', '']]);
    // « Référence » ne dit pas laquelle ; « Code article », si : il est le sien, même en troisième colonne.
    const muet = inverse.map((r, i) => (i ? r : ['Référence', ...r.slice(1)]));
    expect([achat(muet).champs.slice(0, 3), catalogue(muet).colonnes.slice(0, 3)]).toEqual([['ref', 'label', 'code'], ['ref', 'label', 'code']]);
    // Un code que la moitié des lignes partagent est celui d'une famille : la référence reprend sa place.
    const famille = [['Code', 'Désignation', 'Référence', 'Prix', 'Qté', 'N° commande'], ...LIGNES.map((l) => [l.nom === 'Lanterne' ? 'F1' : 'F2', l.nom, l.ref, l.prix, l.qty, 88])];
    expect([achat(famille).champs[2], catalogue(famille).colonnes[2]]).toEqual(['code', 'code']);
    // Seule, la référence du fournisseur est celle de l'article.
    const seule = catalogue([['Référence fournisseur', 'Désignation', 'Prix'], ['A1', 'Lanterne', 5], ['A2', 'Miroir', 6]]);
    expect([seule.colonnes, premier(seule)['code']]).toEqual([['code', 'label', 'unitPrice'], 'A1']);
    // Des noms qui se suffisent : la référence reste de côté et ça se dit ; choisie à la main, elle s'ajoute à tous.
    const propres: (string | number)[][] = [['Code article', 'Désignation', 'Référence', 'Prix'], ['Q1', 'Poulie de 80', 'DJ-16', 5], ['Q2', 'Courroie', 'DJ-17', 6], ['Q3', 'Tendeur', 'DJ-18', 7]];
    expect([catalogue(propres).colonnes[2], catalogue(propres).ignorees, premier(catalogue(propres))['label']]).toEqual(['', ['Référence'], 'Poulie de 80']);
    // « Réf. fournisseur » qui change à chaque ligne n'en fait ni un registre d'achats, ni un historique.
    const facture: (string | number)[][] = [['Code article', 'Désignation', 'Réf. fournisseur', 'Prix HT', 'Qté', 'Montant HT'], ['Q1', 'Poulie de 80', 'DJ-16', 5, 2, 10], ['Q2', 'Courroie', 'DJ-17', 6, 1, 6], ['Q3', 'Tendeur', 'DJ-18', 7, 3, 21]];
    expect([(achat(facture) as unknown as { registre: string[] }).registre, reconnaitre(facture)?.lignes, catalogue(facture).historique, catalogue(facture).facture?.lignes]).toEqual([[], 3, false, 3]);
    const choisie = { entete: true, champs: ['code', 'label', 'ref', 'unitPrice'], refPartout: true };
    expect(catalogue(propres, choisie).lignes.map((l) => l.objet['label'])).toEqual(['Poulie de 80 DJ-16', 'Courroie DJ-17', 'Tendeur DJ-18']);
    // Refusée, elle ne s'ajoute à rien, et sa colonne le dit.
    expect([premier(catalogue(ARRIVAGE, { refDansNom: false }))['label'], catalogue(ARRIVAGE, { refDansNom: false }).ignorees]).toEqual(['Lanterne', ['REFERANCE', 'Qut']]);
  });

  it('la monnaie : demandée quand rien n\'est d\'ici, supposée en dinars pour une facture en français, tue quand le tableau est d\'ici', () => {
    const facture = (titres: string[]) => [titres, ...[['Lanterne', 10, 5, 50], ['Plateau', 4, 12.5, 50], ['Miroir', 3, 7, 21]]] as (string | number)[][];
    const fr = facture(['Désignation', 'Quantité', 'Prix', 'Montant']), en = facture(['Goods', 'Quantity', 'Unit price', 'Amount']), ici = facture(['Désignation', 'Quantité', 'Prix HT', 'Montant HT']);
    expect([fr, en, ici, ARRIVAGE].map((x) => achat(x).monnaieTue)).toEqual(['supposee', 'demander', '', 'demander']);
    expect([fr, en, ici].map((x) => { const p = catalogue(x); return [p.supposee, p.monnaie?.code ?? null, premier(p)['unitCost']]; })).toEqual([[true, null, 5], [false, '', 0], [false, null, 5]]);
    // « Ils sont dans une autre monnaie » : le prix attend son cours.
    expect([catalogue(fr, { monnaie: 'autre' }).supposee, catalogue(fr, { monnaie: 'autre' }).monnaie?.code, premier(catalogue(fr, { monnaie: 'autre', cours: 3 }))['unitCost']]).toEqual([false, '', 15]);
    // Écrite, elle ne se demande pas.
    expect(achat(facture(['Goods', 'Quantity', 'Unit price (USD)', 'Amount'])).monnaieTue).toBe('');
  });

  it('la commande : un numéro répété, ou quelques-uns ; ni une quantité commandée, ni un numéro par ligne, ni la commande d\'un client', () => {
    const avec = (titre: string, valeur: (i: number) => string | number) => achat([['Désignation', 'Réf', 'Prix', 'Qté', titre], ...LIGNES.map((l, i) => [l.nom, l.ref, l.prix, l.qty, valeur(i)])]);
    const dit = (titre: string, valeur: (i: number) => string | number) => C.objetDeLaCommande(avec(titre, valeur).commande);
    expect([dit('N° commande', () => 12), dit('Conteneur', () => 'TGHU 220714'), dit('PO', (i) => (i < 12 ? 'PO-1' : 'PO-2')), dit('Contract No.', () => 'K-9')]).toEqual(['Commande 12', 'Conteneur TGHU 220714', 'Commandes PO-1 et PO-2', 'Contrat K-9']);
    expect([avec('Commande', () => 12).commande, avec('N° commande', (i) => `C${i}`).commande, avec('Commande client', () => 'C-1').commande]).toEqual([null, null, null]);
    // Elle ne se dit plus « laissée de côté » : elle devient l'objet de l'achat.
    expect(avec('N° commande', () => 'C-12').ignorees).toEqual([]);
  });

  it('sans IA : une commande répétée suffit à reconnaître un achat ; des titres seuls, seulement depuis Achats', () => {
    expect(reconnaitre(ARRIVAGE)).toMatchObject({ facture: false, commande: 'Commande C2207', lignes: 23, total: TOTAL });
    expect(reconnaitre(ARRIVAGE)?.texte.split('\n')[0]).toBe('Désignation\tRéférence\tRéférence fournisseur\tUnité');
    const nue = ARRIVAGE.map((r) => r.slice(0, 5));
    expect([reconnaitre(nue), reconnaitre(nue, { achats: true })?.lignes]).toEqual([null, 23]);
    // Un registre d'achats (une rangée par pièce) n'en devient pas un.
    const registre: (string | number)[][] = [['Fournisseur', 'Désignation', 'Quantité', 'Prix'], ['Sopal', 'Robinets', 1, 140], ['Ciment du Sud', 'Sacs', 1, 90], ['Sopal', 'Vannes', 1, 100], ['Bois du Nord', 'Planches', 1, 75]];
    expect(reconnaitre(registre, { achats: true })).toBeNull();
  });

  it('un article déjà là sous son code à lui se retrouve à la référence que porte son nom', () => {
    const articles = [{ id: 'a1', label: 'Lanterne LT-201', code: '0018101', unitPrice: 30, unitCost: 0, tracked: true }, { id: 'a2', label: 'Lanterne LT-203', code: '0018103', unitPrice: 0, unitCost: 0, tracked: true }];
    // La facture suivante de l'usine ne connaît que sa référence.
    const usine: (string | number)[][] = [['Item No.', 'Goods', 'Q\'ty', 'Unit price', 'Amount'], ['LT-201', 'Lanterne', 10, 4, 40], ['LT-203', 'Lanterne', 5, 4, 20], ['LT-299', 'Lanterne', 5, 4, 20]];
    expect(achat(usine, {}, articles).lignes.map((l) => l['itemId'] ?? '')).toEqual(['a1', 'a2', '']);
    expect(catalogue(usine, {}, articles).lignes.map((l) => [l.statut, l.existant])).toEqual([['existe', 'a1'], ['existe', 'a2'], ['nouveau', null]]);
    // Lue sur un PDF, la même référence désigne le même article.
    const lue = { label: 'LT-201 Lanterne', ref: 'LT-201', qty: 10, unitPrice: 4 };
    expect(C.articlesLus({ catalog: articles }, [lue])(lue)?.['id']).toBe('a1');
  });

  it('sans créer d\'articles, la ligne garde les deux : son code, et la référence dans le nom', () => {
    const r = L.construire(achat(ARRIVAGE), { currency: 'DT', exchangeRate: 1 }, co, null, 'non', false);
    expect([r.articles.length, r.lignes[1]?.['label'], r.lignes[1]?.['ref']]).toEqual([0, '0018101 Lanterne LT-201', '0018101']);
  });
});
