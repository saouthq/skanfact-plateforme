// (1.390.363, essai C : « les prix artisan et revendeur négociés article par article sont perdus » ; « transfert sans bon »)
// Le tarif de l'ancien logiciel remplit une liste de prix ; un transfert entre dépôts donne son bon.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Lu = { prix: Record<string, number>; articles: number; sansPrix: number; nonReconnus: { ligne: number; texte: string }[]; refus: { ligne: number; texte: string; motif: string }[]; colonnes: { i: number; titre: string; ttc: boolean }[]; colonne: { titre: string } | null };
type Bon = { date: string; de: string; vers: string; note: string; lignes: { code: string; label: string; unit: string; qty: number }[] };
const C = ecranDeLaPlateforme('core.js') as {
  prixDepuisTableau: (articles: unknown[], texte: string, o?: unknown) => Lu;
  transfertStock: (d: unknown, t: unknown) => { erreur?: string; ajustements: Record<string, unknown>[] };
  bonDeTransfert: (d: unknown, id: string) => Bon | null; bonTransfertHtml: (b: Bon, co: unknown) => string;
};
const articles = [
  { id: 'dj', label: 'Disjoncteur 16 A', code: 'DJ-16', unitPrice: 21, vatRate: 19 },
  { id: 'cab', label: 'Câble électrique 2,5 mm²', code: '', unitPrice: 2.35, vatRate: 7 },
  { id: 'vis', label: 'Vis inox', code: 'V200', unitPrice: 9, vatRate: 19 },
];
const TARIF = [
  'TARIF GESTCOM', '',
  'Réf;Désignation;Prix d\'achat;Prix passant;Prix artisan;Prix revendeur;Prix passant TTC',
  'DJ-16;Disjoncteur;12,000;21,000;18,765;17,335;24,990',
  ';CABLE ELECTRIQUE 2,5 MM²;1,100;2,350;2,115;;2,515',
  'V200;Vis;5;9;à voir;7,455;10,710',
  'V200;Vis (doublon);5;9;8,100;7,900;10,710',
  'ZZ;Ampoule;1;2;1,5;1,2;2,4',
].join('\n');

describe('(1.390.363) remplir une liste de prix depuis un fichier', () => {
  it('prend la colonne qui nomme les clients de la liste, jamais le prix d\'achat, et dit ce qu\'il laisse', () => {
    const r = C.prixDepuisTableau(articles, TARIF, { groupe: 'Revendeurs Revendeurs 2027', groupes: ['Artisan'] });
    expect(r.colonnes.map((c) => c.titre)).toEqual(['Prix passant', 'Prix artisan', 'Prix revendeur', 'Prix passant TTC']);
    expect(r.colonne?.titre).toBe('Prix revendeur');
    expect(r.prix).toEqual({ dj: 17.335, vis: 7.455 });
    expect(r.sansPrix).toBe(1); // le câble n'a pas de prix revendeur : il garde celui du catalogue
    expect(r.refus).toEqual([{ ligne: 7, texte: 'Vis inox', motif: 'un autre prix que la ligne 6, qui est gardée' }]);
    expect(r.nonReconnus).toEqual([{ ligne: 8, texte: 'Ampoule' }]);
  });

  it('une autre colonne se choisit ; un prix illisible se dit ; un TTC revient au HT à la TVA de l\'article', () => {
    const artisan = C.prixDepuisTableau(articles, TARIF, { colonne: 4 });
    expect(artisan.prix).toEqual({ dj: 18.765, cab: 2.115, vis: 8.1 });
    expect(artisan.refus).toEqual([{ ligne: 6, texte: 'Vis inox', motif: '« à voir » n\'est pas un prix' }]);
    expect(C.prixDepuisTableau(articles, TARIF, { colonne: 6 }).prix).toEqual({ dj: 21, cab: 2.35, vis: 9 });
    // Sans rien qui la désigne, la première colonne HT ; un titre « Artisan » seul est un prix s'il est une catégorie connue.
    expect(C.prixDepuisTableau(articles, TARIF).colonne?.titre).toBe('Prix passant');
    expect(C.prixDepuisTableau(articles, 'Article;Artisan\nVis inox;8,100', { groupes: ['artisan'] }).prix).toEqual({ vis: 8.1 });
  });
});

describe('(1.390.363) le bon de transfert', () => {
  const data = { depots: [{ id: 'sfax', nom: 'Magasin Sfax' }], catalog: articles.map((a) => ({ ...a, unit: 'pièce', tracked: true, initialQty: 50 })), purchases: [], documents: [], receptions: [], stockAdjustments: [] as Record<string, unknown>[] };
  const partir = (id: string, itemId: string, qty: number, createdAt: number, note = '') => {
    const r = C.transfertStock(data, { id, itemId, de: 'principal', vers: 'sfax', qty, date: '2026-12-22', note, createdAt });
    expect(r.erreur).toBeUndefined();
    data.stockAdjustments.push(...r.ajustements);
  };
  partir('a', 'dj', 12, 1000, 'Réassort de Noël'); partir('b', 'cab', 2.5, 1000, 'Réassort de Noël'); partir('c', 'vis', 3, 9000);

  it('réunit ce qui est parti ensemble, et rien d\'un autre transfert du même jour', () => {
    const bon = C.bonDeTransfert(data, 'b') as Bon;
    expect(bon).toEqual({ date: '2026-12-22', de: 'Dépôt principal', vers: 'Magasin Sfax', note: 'Réassort de Noël', lignes: [
      { code: 'DJ-16', label: 'Disjoncteur 16 A', unit: 'pièce', qty: 12 }, { code: '', label: 'Câble électrique 2,5 mm²', unit: 'pièce', qty: 2.5 }] });
    expect(C.bonDeTransfert(data, 'c')?.lignes.map((l) => l.label)).toEqual(['Vis inox']);
    expect(C.bonDeTransfert(data, 'absent')).toBeNull();
    // Ni coût ni prix : le papier voyage, et le rôle Magasinier ne les voit pas. Ce qui est saisi est échappé.
    const html = C.bonTransfertHtml({ ...bon, note: '<b>x</b>' }, { name: 'Électro & Fils', address: 'Sfax' }).replace(/<style>[\s\S]*<\/style>/, '');
    expect(html).toContain('Électro &amp; Fils');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('<td class="n">2,5</td>');
    expect(html).not.toMatch(/21,000|DT/);
  });
});
