// Les tailles et les couleurs d'un tableur (1.390.386, S4 ; docs/reprise-fiches.md). Une boutique de robes
// importe une ligne par taille : l'import disait tout entrer, et douze articles portaient le même nom. Il reconnaît les deux colonnes,
// compose le nom, dit ce qu'il laisse de côté ; le comptage et la liste de prix retrouvent les mêmes articles ; et le coût d'une
// ligne est celui de SON article, pas du premier du même nom.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { statut: string; motifs: string[]; objet: Record<string, unknown> };
type Plan = { entete: boolean; lignes: Ligne[]; ignorees: string[]; memesNoms: string[]; nouveaux: number; colonnes: string[] };
type Lu = { comptes: Record<string, number>; prix: Record<string, number>; refus: { ligne: number; motif: string }[]; nonReconnus: unknown[] };
const C = ecranDeLaPlateforme('core.js') as {
  planImport: (type: string, texte: string, data: unknown, company: unknown, choix?: unknown) => Plan;
  appliquerImport: (data: unknown, plan: Plan, company: unknown) => { crees: string[] };
  comptageDepuisTableau: (data: unknown, texte: string) => Lu;
  prixDepuisTableau: (articles: unknown[], texte: string) => Lu;
  lineCost: (line: unknown, data: unknown) => number;
};
const societe = { currency: 'DT', regimeTva: 'reel' };
const vide = () => ({ clients: [], suppliers: [], catalog: [] as Record<string, unknown>[], company: societe });
const lire = (texte: string, data = vide(), choix = {}) => C.planImport('catalogue', texte, data, societe, choix);
const noms = (p: Plan) => p.lignes.filter((l) => l.statut === 'nouveau').map((l) => l.objet.label);

describe('les tailles et les couleurs d\'un tableur', () => {
  it('elles s\'ajoutent au nom, se gardent à part, et ne se redisent pas', () => {
    const p = lire(['Référence;Désignation;Taille;Coloris;Prix TTC;Stock', '6194100001679;Robe longue Yasmine;S;Noir;129;3', '6194100001686;Robe longue Yasmine;M;Noir;129;4',
      '6194100001693;Robe longue Yasmine;M;Rouge;129;2', '6194100001700;Sandale Fleur 38;38;;49;5', '6194100001717;Ceinture noir et blanc;;Noir;25;1'].join('\n'));
    expect(noms(p)).toEqual(['Robe longue Yasmine S Noir', 'Robe longue Yasmine M Noir', 'Robe longue Yasmine M Rouge', 'Sandale Fleur 38', 'Ceinture noir et blanc Noir']);
    expect(p.lignes[1]?.objet).toMatchObject({ code: '6194100001686', taille: 'M', couleur: 'Noir', prixEtiquette: 129, initialQty: 4 });
    expect([p.ignorees, p.memesNoms]).toEqual([[], []]);
    // Ni taille ni couleur ne nomment un article : la désignation vide d'une cellule fusionnée se refuse.
    const fusion = lire('Désignation;Taille;Couleur;Prix TTC\nRobe;S;Noir;129\n;M;Noir;129');
    expect([noms(fusion), fusion.lignes[1]?.statut, fusion.lignes[1]?.motifs[0]]).toEqual([['Robe S Noir'], 'refus', expect.stringContaining('la désignation manque')]);
    // Un titre qui parle d'autre chose reste une désignation.
    expect(lire('Article (taille, couleur);Prix HT\nRobe M Noir;100').colonnes).toEqual(['label', 'unitPrice']);
  });

  it('un petit tableur aux titres à moitié connus garde ses titres et ses prix ; ce qui reste de côté se dit', () => {
    const p = lire('Désignation;Marque;Saison;Prix TTC\nRobe Yasmine;El Ons;Été;129\nJupe Lina;El Ons;Hiver;79');
    expect(p.entete).toBe(true);
    expect(p.lignes.map((l) => [l.objet.label, l.objet.prixEtiquette])).toEqual([['Robe Yasmine', 129], ['Jupe Lina', 79]]);
    expect(p.ignorees).toEqual(['Marque', 'Saison']);
    // Une ligne de données qui porte un nombre n'est jamais une ligne de titres.
    expect(lire('Service;Prestation;80;12').entete).toBe(false);
  });

  it('deux codes et un seul nom : l\'import le dit, entre les lignes comme avec le catalogue', () => {
    // (1.390.486) La référence entre d'office dans le nom ; qui la refuse lit encore ce que rien ne distinguera.
    const telsQuels = { refDansNom: false };
    expect(lire('Code;Désignation;Prix HT\n111;Robe Yasmine;100\n222;Robe Yasmine;100\n333;Jupe;50', vide(), telsQuels).memesNoms).toEqual(['Robe Yasmine', 'Robe Yasmine']);
    const avec = { ...vide(), catalog: [{ id: 'r1', label: 'Robe Yasmine', code: '111', unitPrice: 100 }] };
    expect(lire('Code;Désignation;Prix HT\n222;Robe Yasmine;100\n333;Jupe;50', avec, telsQuels).memesNoms).toEqual(['Robe Yasmine']);
  });

  it('le même fichier compte les mêmes articles ; un nom porté par trois robes demande la référence', () => {
    const data = vide(), texte = 'Désignation;Taille;Couleur;Prix TTC;Stock\nRobe Yasmine;S;Noir;129;3\nRobe Yasmine;M;Noir;135;4\nJupe Lina;;;79;2';
    C.appliquerImport(data, lire(texte, data), societe);
    const id = (nom: string) => String(data.catalog.find((c) => c.label === nom)?.id);
    const compte = C.comptageDepuisTableau(data, 'Désignation;Taille;Couleur;Compté\nRobe Yasmine;S;Noir;2\nRobe Yasmine;M;Noir;4\nJupe Lina;T2;;1');
    expect([compte.comptes, compte.nonReconnus, compte.refus]).toEqual([{ [id('Robe Yasmine S Noir')]: 2, [id('Robe Yasmine M Noir')]: 4, [id('Jupe Lina')]: 1 }, [], []]);
    expect(C.prixDepuisTableau(data.catalog, 'Désignation;Taille;Couleur;Prix HT\nRobe Yasmine;M;Noir;90').prix).toEqual({ [id('Robe Yasmine M Noir')]: 90 });
    // Trois robes du même nom, entrées avant : 3, 4 et 5 en faisaient 12 sur une seule.
    const robe = (n: number) => ({ id: `r${n}`, label: 'Robe', code: `11${n}`, tracked: true, vatRate: 19 });
    const trois = { ...vide(), catalog: [robe(1), robe(2), robe(3)] };
    const lu = C.comptageDepuisTableau(trois, 'Code;Désignation;Compté\n;Robe;3\n;Robe;4\n113;Robe;5');
    expect([lu.comptes, lu.refus.map((x) => [x.ligne, x.motif])]).toEqual([{ r3: 5 }, [[2, '3 articles portent ce nom : ajoute leur référence à la ligne'], [3, '3 articles portent ce nom : ajoute leur référence à la ligne']]]);
    // Un seul des deux se vend encore : c'est lui.
    expect(C.comptageDepuisTableau({ ...vide(), catalog: [{ ...robe(1), archived: true }, robe(2)] }, 'Désignation;Compté\nRobe;3').comptes).toEqual({ r2: 3 });
  });

  it('le coût d\'une ligne est celui de son article, pas du premier du même nom', () => {
    const data = { ...vide(), catalog: [{ id: 'r1', label: 'Robe', unitCost: 52.3 }, { id: 'r2', label: 'Robe', unitCost: 60 }] };
    expect([C.lineCost({ itemId: 'r2', label: 'Robe', qty: 2 }, data), C.lineCost({ label: 'Robe', qty: 1 }, data)]).toEqual([120, 52.3]);
  });
});
