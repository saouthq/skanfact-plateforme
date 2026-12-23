// Le prix TTC tapé est le prix payé, au millime (1.390.386 ; docs/caisse.md, « Le prix tapé est le prix payé »). À 19 %, un prix
// sur six n'a AUCUN hors taxe au millime qui le redonne (85 : 71,429 donne 85,001) : l'article garde son prix d'étiquette, et la
// caisse le vend par un hors taxe à six décimales. La facture, elle, garde le hors taxe au millime.

import { describe, expect, it } from 'vitest';
import { calculerPiece } from '../../moteur/piece.ts';
import { convertir, ecranDeLaPlateforme, type DocV10 } from './v10.ts';

type Fiche = Record<string, unknown>;
type Prix = { prix: number; source: string; liste: string; etiquette?: number; avant?: number; avantEtiquette?: number };
type Plan = { lignes: { statut: string; objet: Fiche; avert: string[]; complete: string[] }[] };
const C = ecranDeLaPlateforme('core.js') as {
  computeTotals(d: unknown, c: unknown): { netToPay: number; totalHT: number };
  figerLArticle(d: Fiche, id: string, client: string): Fiche | null;
  ligneDePanier(it: Fiche, c: Fiche): Fiche; prixDuPanier(d: Fiche, p: Fiche[], client: string, jour: string): Fiche[];
  prixArticlePour(d: Fiche, it: Fiche, client: string, jour: string, q: number): Prix;
  prixAuComptoir(d: Fiche, it: Fiche, c: Fiche, client: string, jour: string): { ttc: number; avant: number | null; source: string };
  etiquetteDe(porteur: Fiche, it: Fiche, c: Fiche): number; htDeTtc(ttc: number, taux: number): number;
  totauxDuPanier(l: Fiche[], c: Fiche, o?: Fiche): { netToPay: number; manque: number; rendu: number | null };
  motifEncaissement(d: Fiche, c: Fiche, l: Fiche[], o: Fiche): string;
  ticketDeCaisse(d: Fiche, c: Fiche, l: Fiche[], o: Fiche): Fiche & { lines: Fiche[]; payments: { amount: number }[] };
  remboursementDeTicket(d: Fiche, c: Fiche, t: Fiche, q: Fiche, o?: Fiche): { ok: boolean; montant: number; argent: number };
  montantDuRetour(d: Fiche, c: Fiche, t: Fiche, l: Fiche[]): { net: number; argent: number };
  calculPrix(o: Fiche): { ht: number; ttc: number; exact: boolean; cible: number | null };
  planImport(type: string, texte: string, d: Fiche, c: Fiche): Plan; appliquerImport(d: Fiche, p: Plan, c: Fiche): Fiche;
  prixDepuisTableau(a: Fiche[], t: string, o?: Fiche): { prix: Record<string, number>; etiquettes: Record<string, number> };
};
const JOUR = '2026-12-23';
const societe: Fiche = { taxRegime: 'reel', currency: 'DT', stampFee: 1, defaultVat: 19 };
const m3 = (x: number) => Math.round(x * 1000) / 1000;
// Un article comme la fiche l'enregistre : le prix TTC tapé, et le hors taxe au millime à côté.
const article = (id: string, ttc: number, vatRate: number, plus: Fiche = {}): Fiche => ({ id, label: id, vatRate, unitPrice: m3(C.htDeTtc(ttc, vatRate)), prixEtiquette: ttc, ...plus });
const dossier = (catalog: Fiche[], plus: Fiche = {}): Fiche => ({ company: societe, catalog, clients: [], priceLists: [], documents: [], counters: {}, accounts: [{ id: 'k', kind: 'caisse', name: 'Caisse' }], ...plus });
const panier = (d: Fiche, it: Fiche, qty: number, co: Fiche = societe) => C.prixDuPanier(d, [{ ...C.ligneDePanier(it, co), qty }], '', JOUR);

describe('le prix d\'étiquette à la caisse', () => {
  it('chaque prix tapé se vend à ce prix, pour toute quantité, à l\'écran et au serveur', () => {
    let essais = 0; const faux: string[] = [];
    for (const taux of [7, 13, 19]) for (const pas of [500, 37]) for (let ttcM = pas; ttcM <= (pas === 500 ? 500_000 : 20_000); ttcM += pas) {
      const it = article('a', ttcM / 1000, taux), d = dossier([it]);
      for (const qty of [1, 2, 3, 7, 12]) {
        const doc = { type: 'facture', currency: 'DT', prixTtc: true, applyStamp: false, lines: panier(d, it, qty) } as unknown as DocV10;
        const p = convertir(doc, societe as never);
        if (typeof p === 'string') throw new Error(p);
        if (Math.round(C.computeTotals(doc, societe).netToPay * 1000) !== qty * ttcM || calculerPiece(p).netAPayer !== BigInt(qty * ttcM)) faux.push(`${qty} × ${ttcM} à ${taux} %`);
        essais++;
      }
    }
    expect(faux.slice(0, 5)).toEqual([]);
    expect(essais).toBe(3 * 5 * (1000 + 540));
  });

  it('85 DT donnés pour un article à 85 : rien ne manque, et le ticket fait 85', () => {
    for (const [ttc, donne] of [[85, '85'], [189, '189'], [49, '49'], [4.5, '4,5']] as [number, string][]) {
      const it = article('a', ttc, 19), d = dossier([it]), l = panier(d, it, 1);
      expect(C.totauxDuPanier(l, societe, { recu: donne })).toMatchObject({ netToPay: ttc, manque: 0, rendu: 0 });
      expect(C.motifEncaissement(d, societe, l, { mode: 'especes', recu: donne })).toBe('');
      expect(C.ticketDeCaisse(d, societe, l, { mode: 'especes', recu: donne, date: JOUR }).payments.map((x) => x.amount)).toEqual([ttc]);
      // La tuile dit le même prix que le ticket.
      expect(C.prixAuComptoir(d, it, societe, '', JOUR)).toEqual({ ttc, avant: null, source: 'article' });
    }
  });

  it('un article d\'avant, un hors taxe changé, une autre TVA, un régime sans TVA, un produit fabriqué : le hors taxe décide', () => {
    const it = article('a', 49, 19);
    const vend = (x: Fiche, co: Fiche = societe) => C.totauxDuPanier(panier({ ...dossier([x]), company: co }, x, 1, co), co).netToPay;
    expect(vend(it)).toBe(49);
    expect(vend({ ...it, prixEtiquette: undefined })).toBe(48.999);
    expect(vend({ ...it, unitPrice: 41.177 })).toBe(49.001); // un millime de plus au hors taxe : l'étiquette se tait
    expect(vend({ ...it, vatRate: 7 })).toBe(44.058);
    expect(vend(it, { ...societe, taxRegime: 'forfaitaire' })).toBe(41.176);
    // Le produit fabriqué porte la FODEC sur sa facture, jamais sur un ticket : pas d'étiquette, même quand l'arrondi tomberait juste.
    const fabricant = { ...societe, fodec: true };
    expect(C.etiquetteDe({ ...it, fodec: true }, { ...it, fodec: true }, fabricant)).toBe(0);
    const f = { ...it, fodec: true };
    expect(C.etiquetteDe(f, f, fabricant)).toBe(0);
    expect(C.etiquetteDe(f, f, societe)).toBe(49);
  });

  it('la facture garde le hors taxe au millime', () => {
    const it = article('a', 49, 19);
    expect(C.prixArticlePour(dossier([it]), it, '', JOUR, 1)).toEqual({ prix: 41.176, source: 'article', liste: '', etiquette: 49 });
  });

  it('une promotion tapée 35 TTC se vend 35, dit « au lieu de 49 », et le prix d\'avant revient ; un palier garde le sien', () => {
    const it = article('a', 49, 19, { paliers: [{ min: 10, prix: 20 }] });
    const promo = { id: 'p', nom: 'Soldes', pourTous: true, depuis: JOUR, jusquau: '2026-12-31', lignes: [{ itemId: 'a', prix: m3(C.htDeTtc(35, 19)), prixEtiquette: 35 }] };
    const d = dossier([it], { priceLists: [promo] });
    expect(C.prixAuComptoir(d, it, societe, '', JOUR)).toEqual({ ttc: 35, avant: 49, source: 'promo' });
    expect(C.totauxDuPanier(panier(d, it, 3), societe).netToPay).toBe(105);
    expect(C.prixAuComptoir(d, it, societe, '', '2027-01-02')).toEqual({ ttc: 49, avant: null, source: 'article' });
    expect(C.totauxDuPanier(panier(d, it, 10), societe).netToPay).toBe(238); // dix : le palier, 20 HT
    // La liste d'un client porte aussi son prix TTC tapé.
    const l = dossier([it], { clients: [{ id: 'c', name: 'Leila', categorieTarif: 'fidele' }], priceLists: [{ id: 'l', nom: 'Fidèles', categorie: 'fidele', lignes: [{ itemId: 'a', prix: m3(C.htDeTtc(46, 19)), prixEtiquette: 46 }] }] });
    expect(C.prixAuComptoir(l, it, societe, 'c', JOUR).ttc).toBe(46);
    expect(C.prixArticlePour(l, it, 'c', JOUR, 1).prix).toBe(38.655);
  });

  it('un prix changé pendant la vente : la ligne garde le sien, et son prix par quantité', () => {
    // Vis à 4,900 hors taxe, 4,200 à partir de dix. Une boîte est sur le ticket ; au bureau, 4,900 devient 5,000.
    const vis: Fiche = { id: 'vis', label: 'Vis', vatRate: 19, unitPrice: 4.9, paliers: [{ min: 10, prix: 4.2 }] };
    const d = dossier([vis], { clients: [{ id: 'z', categorieTarif: 'Artisans' }], priceLists: [{ id: 'l', nom: 'Artisans', categorie: 'Artisans', lignes: [{ itemId: 'vis', prix: 4.6 }, { itemId: 'x', prix: 1 }] }] });
    const l: Fiche = { ...panier(d, vis, 1)[0], gele: C.figerLArticle(d, 'vis', '') };
    const apres = dossier([{ ...vis, unitPrice: 5, paliers: [{ min: 10, prix: 4.3 }] }], { clients: d.clients, priceLists: d.priceLists });
    const a = (client: string, qty: number) => { l.qty = qty; C.prixDuPanier(apres, [l], client, JOUR); return [l.unitPrice, m3(C.totauxDuPanier([l], societe, { recu: '' }).netToPay)]; };
    expect(a('', 1)).toEqual([4.9, 5.831]);
    expect(a('', 12)).toEqual([4.2, 59.976]);
    expect(a('', 1)).toEqual([4.9, 5.831]);
    // Un autre client : ses prix à lui, ceux du jour, et ils le restent.
    expect(a('z', 1)[0]).toBe(4.6);
    expect(l).not.toHaveProperty('gele');
    expect(a('', 1)[0]).toBe(5);
    // Le client d'une liste, dont le prix passe de 4,600 à 4,500 : la ligne garde 4,600, et le palier de tout le monde à douze.
    const z: Fiche = { ...C.prixDuPanier(d, [{ ...C.ligneDePanier(vis, societe), qty: 1 }], 'z', JOUR)[0], gele: C.figerLArticle(d, 'vis', 'z') };
    const liste = dossier([vis], { clients: d.clients, priceLists: [{ id: 'l', nom: 'Artisans', categorie: 'Artisans', lignes: [{ itemId: 'vis', prix: 4.5 }] }] });
    expect(C.prixDuPanier(liste, [z], 'z', JOUR)[0]?.unitPrice).toBe(4.6);
    expect(C.prixDuPanier(liste, [{ ...z, qty: 12 }], 'z', JOUR)[0]?.unitPrice).toBe(4.2);
    // Ce que la ligne porte : l'article et les listes qui en parlent, rien du reste.
    expect(C.figerLArticle(d, 'vis', 'z')).toEqual({ client: 'z', article: { id: 'vis', unitPrice: 4.9, vatRate: 19, paliers: [{ min: 10, prix: 4.2 }] },
      clients: [{ id: 'z', categorieTarif: 'Artisans' }], listes: [{ nom: 'Artisans', categorie: 'Artisans', clientIds: [], lignes: [{ itemId: 'vis', prix: 4.6 }] }] });
    expect(C.figerLArticle(d, 'disparu', '')).toBeNull();
  });
  it('le calculateur dit le prix visé, même quand aucun hors taxe ne le redonne', () => {
    expect(C.calculPrix({ mode: 'ttc', valeur: 49, tva: 19 })).toMatchObject({ ht: 41.176, ttc: 48.999, exact: false, cible: 49 });
    expect(C.calculPrix({ mode: 'coef', valeur: 1.6, cout: 10, tva: 19 }).cible).toBeNull();
  });
});

describe('le retour : l\'annonce et l\'avoir disent le même montant', () => {
  it('trois paquets à 1,200 rendent 3,600 ; un article à 49 rend 49 ; un ticket d\'avant garde son calcul', () => {
    const vendre = (it: Fiche, qty: number) => { const d = dossier([it]), t = C.ticketDeCaisse(d, societe, panier(d, it, qty), { mode: 'especes', recu: '', date: JOUR }); (d.documents as Fiche[]).push(t); return { d, t }; };
    const paquets = vendre({ id: 'b', label: 'Biscuits', unitPrice: 1.008, vatRate: 19 }, 3);
    expect(C.montantDuRetour(paquets.d, societe, paquets.t, [{ ...paquets.t.lines[0], qty: 3 }])).toEqual({ net: 3.6, argent: 3.6 });
    expect(C.remboursementDeTicket(paquets.d, societe, paquets.t, { 0: 3 })).toMatchObject({ ok: true, montant: 3.6, argent: 3.6 });
    const robe = vendre(article('r', 49, 19), 3);
    expect(C.montantDuRetour(robe.d, societe, robe.t, [{ ...robe.t.lines[0], qty: 1 }]).net).toBe(49);
    expect(C.remboursementDeTicket(robe.d, societe, robe.t, { 0: 1 }).montant).toBe(49);
    const avant = { ...paquets.t, prixTtc: undefined };
    expect(C.montantDuRetour(paquets.d, societe, avant, [{ ...paquets.t.lines[0], qty: 3 }]).net).toBe(3.599);
  });
});

describe('l\'import d\'un tableur garde le prix TTC', () => {
  const lire = (texte: string, catalog: Fiche[] = []) => C.planImport('catalogue', texte, dossier(catalog), societe).lignes;
  it('la colonne TTC seule : l\'étiquette et son hors taxe', () => {
    const d = dossier([]), plan = C.planImport('catalogue', 'Désignation;Prix TTC;TVA\nPantalon Rym;85,000;19\nVeste Carthage;189;19', d, societe);
    C.appliquerImport(d, plan, societe);
    expect((d.catalog as Fiche[]).map((c) => [c.unitPrice, c.prixEtiquette, C.prixAuComptoir(d, c, societe, '', JOUR).ttc])).toEqual([[71.429, 85, 85], [158.824, 189, 189]]);
  });
  it('les deux colonnes : elles vont ensemble quand le hors taxe est l\'arrondi du TTC ; sinon le hors taxe reste, et la ligne le dit', () => {
    const l = lire('Désignation;Prix HT;Prix TTC;TVA\nA;71,43;85;19\nB;71,429;85;19\nC;0,050;0,055;19\nD;60;85;19\nE;41,18;49;19');
    expect(l.map((x) => [x.objet.unitPrice, x.objet.prixEtiquette ?? null, x.avert.length])).toEqual([[71.429, 85, 1], [71.429, 85, 0], [0.05, null, 1], [60, null, 1], [41.176, 49, 1]]);
    expect(String(l[3]?.avert[0]).replace(/\s+/g, ' ')).toBe('son prix HT (60,000 DT) et son prix TTC (85,000 DT) ne vont pas ensemble à 19 % de TVA : le HT est gardé, et il se vendra 71,400 DT TTC.');
  });
  it('un hors taxe écrit sans ses zéros, par un tableur : à plus de 1 % du TTC, il reste, et la ligne le dit', () => {
    // Le lait est à 7 %, le fichier ne le dit pas : à 19 %, 4 et 4,280 ne vont pas ensemble, et c'est ce qui montre la TVA manquante.
    const l = lire('Désignation;Prix HT;Prix TTC\nLait;4;4,280\nStylo;2;2,5\nVis;0,05;0,055\nPantalon;71,43;85\nCeinture;41;49\nClou;0,004;0,005');
    expect(l.map((x) => [x.objet.unitPrice, x.objet.prixEtiquette ?? null])).toEqual([[4, null], [2, null], [0.05, null], [71.429, 85], [41.176, 49], [0.004, 0.005]]);
    expect(l.slice(0, 3).map((x) => String(x.avert[0]).includes('ne vont pas ensemble à 19 % de TVA : le HT est gardé'))).toEqual([true, true, true]);
  });
  it('réimporter le fichier rend son étiquette à un article d\'avant, sans annoncer les autres', () => {
    const catalog = [{ id: 'p', label: 'Pantalon', unitPrice: 71.429, vatRate: 19 }, { id: 'r', label: 'Rond', unitPrice: 4.202, vatRate: 19 }, { id: 'c', label: 'Changé', unitPrice: 70, vatRate: 19 }];
    const l = lire('Désignation;Prix TTC;TVA\nPantalon;85;19\nRond;5;19\nChangé;85;19', catalog);
    expect(l.map((x) => x.complete)).toEqual([['prixEtiquette'], [], []]);
  });
  it('le tarif TTC d\'une liste de prix garde ses prix', () => {
    expect(C.prixDepuisTableau([{ id: 'a', label: 'Robe', vatRate: 19 }], 'Article;Prix TTC\nRobe;49')).toMatchObject({ prix: { a: 41.176 }, etiquettes: { a: 49 } });
    expect(C.prixDepuisTableau([{ id: 'a', label: 'Robe', vatRate: 19 }], 'Article;Prix HT\nRobe;41,176').etiquettes).toEqual({});
  });
});
