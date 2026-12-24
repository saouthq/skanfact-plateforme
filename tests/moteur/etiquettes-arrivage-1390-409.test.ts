// Les étiquettes de tout un arrivage (1.390.409 ; docs/scannette.md, « Les étiquettes d'un arrivage »). Combien d'étiquettes pour ce qui vient
// d'entrer en stock, à quel prix, et comment elles se rangent sur le papier. Le compte se lit dans les entrées du stock, jamais dans les lignes
// de la pièce : une facture tirée d'une réception n'étiquette pas deux fois, et le magasinier, qui n'ouvre pas la pièce, compte pareil.

import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { filtrer, promotionsFinies } from '../../serveur/v10/droits.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Ligne = { article: Obj & { id: string }; qty: number; mesure: boolean; combien: number };
type Prix = { ttc: number; avant: number | null; source: string };
const C = ecranDeLaPlateforme('core.js') as unknown as {
  etiquettesDeLArrivage: (d: Obj, piece: string) => { lignes: Ligne[]; sans: number };
  arrivagesDuStock: (d: Obj) => { docId: string; date: string; ref: string; depotId: string; articles: string[] }[];
  prixAuComptoir: (d: Obj, article: unknown, co: Obj, client: string, jour: string) => Prix;
  seMesure: (unite: unknown) => boolean;
  migrateData: (d: Obj) => Obj;
  today: () => string;
};
const co: Obj = { name: 'Épicerie d\'essai', currency: 'DT', regime: 'reel' };
const article = (id: string, label: string, unit: string, plus: Obj = {}) => ({ id, label, unit, unitPrice: 10, vatRate: 19, tracked: true, code: id.toUpperCase(), ...plus });
const jus = article('jus', 'Jus d\'orange 1 L', 'bouteille', { unitPrice: 12.5, code: '6194100001001' });
const bis = article('bis', 'Biscuits au sésame', 'paquet', { unitPrice: 3.2 });
const cafe = article('cafe', 'Café en grains', 'kg', { unitPrice: 23.529412, prixEtiquette: 28 });
const ruban = article('ruban', 'Ruban', 'rouleau'), livraison = { id: 'liv', label: 'Livraison', unit: 'forfait', unitPrice: 30, vatRate: 19 };
const l = (itemId: string, qty: number, plus: Obj = {}) => ({ itemId, label: itemId, qty, unitPrice: 5, vatRate: 19, ...plus });
const recue = (id: string, date: string, ts: number, lines: Obj[], plus: Obj = {}) => ({ id, number: id.toUpperCase(), status: 'validée', supplierId: 'f1', date, validatedTs: ts, createdAt: ts, currency: 'DT', lines, ...plus });
const facture = (id: string, date: string, ts: number, lines: Obj[], plus: Obj = {}) => ({ id, kind: 'facture', number: id.toUpperCase(), supplierId: 'f1', date, createdAt: ts, currency: 'DT', status: 'à payer', lines, payments: [], ...plus });
const dossier = (plus: Obj = {}) => C.migrateData({
  company: co, catalog: [jus, bis, cafe, ruban, livraison], suppliers: [{ id: 'f1', name: 'Grossiste de Sousse' }], depots: [{ id: 'sfax', nom: 'Sfax' }],
  receptions: [
    recue('br1', '2026-12-20', 1, [l('jus', 18), l('bis', 12), l('jus', 6), l('cafe', 5), l('liv', 1), { label: 'Palette consignée', qty: 1, unitPrice: 8, vatRate: 19 }]),
    recue('br2', '2026-12-21', 3, [l('ruban', 2.5)], { depotId: 'sfax' }), recue('br3', '2026-12-21', 9, [l('bis', 4)], { status: 'brouillon' }), recue('br4', '2026-12-21', 9, [l('bis', 4)], { status: 'annulée' })],
  purchases: [
    facture('fa1', '2026-12-22', 4, [l('jus', 24, { recue: true, destination: 'stock' }), l('bis', 12, { recue: true, destination: 'stock' })], { receptions: [{ id: 'br1' }] }),
    facture('fa2', '2026-12-21', 5, [l('bis', 7, { destination: 'stock' }), l('liv', 1, { destination: 'charge' })]), facture('av1', '2026-12-23', 6, [l('bis', 2, { destination: 'stock' })], { kind: 'avoir' })],
  documents: [], stockAdjustments: [], ...plus,
});
const compte = (d: Obj, piece: string) => { const x = C.etiquettesDeLArrivage(d, piece); return [x.lignes.map((y) => [y.article.id, y.qty, y.combien]), x.sans]; };

describe('combien d\'étiquettes pour un arrivage', () => {
  it('une par pièce reçue, une seule pour ce qui se pèse ; un article en deux lignes se compte une fois ; ce qui n\'est pas suivi se dit', () => {
    const d = dossier();
    expect(compte(d, 'br1')).toEqual([[['jus', 24, 24], ['bis', 12, 12], ['cafe', 5, 1]], 2]);
    // Deux rouleaux et demi : trois pièces à étiqueter, jamais 2,5.
    expect(compte(d, 'br2')).toEqual([[['ruban', 2.5, 3]], 0]);
  });

  it('une facture tirée d\'une réception, un brouillon, une réception annulée, un avoir : rien ; un achat entré en stock : comme une réception', () => {
    const d = dossier();
    for (const piece of ['fa1', 'br3', 'br4', 'av1', 'inconnue']) expect([piece, compte(d, piece)]).toEqual([piece, [[], 0]]);
    expect(compte(d, 'fa2')).toEqual([[['bis', 7, 7]], 0]);
  });

  it('les arrivages, du plus récent au plus ancien, avec leurs articles et leur dépôt', () => {
    expect(C.arrivagesDuStock(dossier()).map((a) => [a.docId, a.date, a.ref, a.depotId, a.articles])).toEqual([
      ['fa2', '2026-12-21', 'FA2', 'principal', ['Biscuits au sésame']], ['br2', '2026-12-21', 'BR2', 'sfax', ['Ruban']],
      ['br1', '2026-12-20', 'BR1', 'principal', ['Jus d\'orange 1 L', 'Biscuits au sésame', 'Café en grains']]]);
  });

  it('ce qui se vend à la mesure : le poids, le volume, la longueur, la surface ; jamais une pièce', () => {
    for (const u of ['kg', 'Kg ', 'g', 'litre', 'Litres', 'l', 'm', 'mètre', 'mètres linéaires', 'm²', 'm³', 'tonne']) expect([u, C.seMesure(u)]).toEqual([u, true]);
    for (const u of ['', undefined, 'pièce', 'sac de 25 kg', 'bidon 5 l', 'lot', 'boîte', 'gant', 'sac', 'malle', 'u', 'mois', 'mg-paquet']) expect([u, C.seMesure(u)]).toEqual([u, false]);
  });
});

describe('le prix de l\'étiquette, chez le magasinier', () => {
  const JOUR = '2026-12-24';
  const listes = [
    { id: 'noel', nom: 'Fêtes de fin d\'année', pourTous: true, clientIds: [], categorie: '', depuis: '2026-12-15', jusquau: '2026-12-31', notes: 'Accord du grossiste', lignes: [{ itemId: 'bis', prix: 2.8, marge: 12 }] },
    { id: 'hotels', nom: 'Hôtels de Hammamet', clientIds: ['c1'], depuis: '2026-01-01', lignes: [{ itemId: 'jus', prix: 9.9 }] },
  ];
  const objets = (l0: Obj[] = listes) => Object.entries(dossier({ priceLists: l0 })).flatMap(([collection, v]) => (Array.isArray(v) && v.length ? v.map((contenu: Obj) => ({ collection, cle: String(contenu.id), contenu })) : []));
  const lu = (roles: string[], l0?: Obj[]) => { const d: Obj = {}; for (const o of filtrer(roles, objets(l0)).objets) ((d[o.collection] ??= []) as unknown[]).push(o.contenu); return C.migrateData({ ...d, company: co }); };

  it('celui de la caisse, promotion comprise ; d\'une liste, ni le nom, ni les prix négociés', () => {
    const chef = lu(['proprietaire']), mag = lu(['magasinier']);
    for (const [it0, prix] of [[jus, 14.875], [bis, 3.332], [cafe, 28]] as const) for (const d of [chef, mag]) expect(C.prixAuComptoir(d, it0, co, '', JOUR).ttc).toBe(prix);
    expect(C.prixAuComptoir(mag, bis, co, '', JOUR)).toMatchObject({ avant: 3.808, source: 'promo' });
    expect(filtrer(['magasinier'], objets()).objets.filter((o) => o.collection === 'priceLists').map((o) => o.contenu)).toEqual([
      { id: 'noel', pourTous: true, depuis: '2026-12-15', jusquau: '2026-12-31', lignes: [{ itemId: 'bis', prix: 2.8 }] }]);
    // Écrites comme un champ de la racine (une liste vidée, un vieux dossier), la même règle ; et qui ne voit pas le stock n'en reçoit rien.
    const racine = [{ collection: '_racine', cle: 'priceLists', contenu: listes }];
    expect(filtrer(['magasinier'], racine).objets).toEqual([{ ...racine[0], contenu: [{ id: 'noel', pourTous: true, depuis: '2026-12-15', jusquau: '2026-12-31', lignes: [{ itemId: 'bis', prix: 2.8 }] }] }]);
    expect(filtrer(['paie'], objets()).objets.filter((o) => o.collection === 'priceLists')).toEqual([]);
  });

  it('il compte les étiquettes de l\'arrivage comme la gérante, sans le fournisseur ni les numéros', () => {
    const chef = lu(['proprietaire']), mag = lu(['magasinier']);
    for (const piece of ['br1', 'br2', 'fa1', 'fa2']) expect([piece, compte(mag, piece)]).toEqual([piece, compte(chef, piece)]);
    expect(C.arrivagesDuStock(mag).map((a) => [a.docId, a.ref || ''])).toEqual([['fa2', ''], ['br2', ''], ['br1', '']]);
  });

  it('une promotion qui devient la liste d\'un client se retire de sa copie ; qui lit les listes les garde', () => {
    const changee = [{ collection: 'priceLists', cle: 'noel', contenu: { ...listes[0], pourTous: false, clientIds: ['c1'] } }, { collection: 'priceLists', cle: 'ete', contenu: { id: 'ete', pourTous: true, lignes: [] } }, { collection: 'catalog', cle: 'jus', contenu: jus }];
    expect(promotionsFinies(['magasinier'], changee)).toEqual([{ collection: 'priceLists', cle: 'noel' }]);
    expect([promotionsFinies(['proprietaire'], changee), promotionsFinies(['paie'], changee)]).toEqual([[], []]);
  });
});

describe('le papier', () => {
  type Fiche = { etiquettesHtml(lignes: { article: Obj; combien: number }[], format: string, debut?: number | string): string };
  const fenetre: { SkanScannette?: (o: Obj) => Fiche } = {};
  new Function('window', lireEcran('v10/scannette.js'))(fenetre);
  const h = (t: unknown) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const fiche = (fenetre.SkanScannette as (o: Obj) => Fiche)({ C, company: () => co, donnees: () => dossier(), h });
  const arrivage = [{ article: jus, combien: 24 }, { article: bis, combien: 12 }, { article: cafe, combien: 1 }];
  const pages = (html: string) => (html.split('<body>')[1] ?? '').split('<div class="page">').slice(1).map((p) => (p.match(/<div class="e">(<b class="n">[^<]*)?/g) ?? []).map((e) => e.split('class="n">')[1] ?? ''));

  it('tout l\'arrivage à la suite, trente-sept sur deux feuilles ; une feuille entamée reprend à sa première étiquette libre', () => {
    const neuve = pages(fiche.etiquettesHtml(arrivage, 'a4', 1));
    expect(neuve.map((p) => p.length)).toEqual([24, 13]);
    expect([neuve[0]?.[0], neuve[0]?.[23], neuve[1]?.[0], neuve[1]?.[11], neuve[1]?.[12]]).toEqual(['Jus d\'orange 1 L', 'Jus d\'orange 1 L', 'Biscuits au sésame', 'Biscuits au sésame', 'Café en grains']);
    const entamee = pages(fiche.etiquettesHtml(arrivage, 'a4', 14));
    expect(entamee.map((p) => p.length)).toEqual([24, 24, 2]);
    expect([entamee[0]?.slice(0, 13).join(''), entamee[0]?.[13], entamee[2]]).toEqual(['', 'Jus d\'orange 1 L', ['Biscuits au sésame', 'Café en grains']]);
    // Le rouleau, lui, n'a pas de feuille : une étiquette par page, sans blanc devant.
    expect(pages(fiche.etiquettesHtml(arrivage, 'rouleau', 14)).map((p) => p.length)).toEqual(Array(37).fill(1));
  });

  it('au poids, le prix du kilo ; sans prix de vente, pas de prix ; chaque code dessiné une seule fois, deux mille étiquettes légères', () => {
    const html = fiche.etiquettesHtml([...arrivage, { article: { ...ruban, unitPrice: 0 }, combien: 1 }], 'a4', 1);
    expect(html.replace(/\s/g, ' ')).toContain('Café en grains</b><b class="p">28,000 DT / kg</b>');
    expect(html).toContain('Ruban</b><div class="b">');
    expect([html.match(/<path /g)?.length, html.match(/<use /g)?.length]).toEqual([4, 38]);
    expect(fiche.etiquettesHtml([{ article: jus, combien: 2000 }], 'rouleau').length).toBeLessThan(700_000);
  });
});
