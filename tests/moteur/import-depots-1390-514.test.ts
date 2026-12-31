// Le stock de départ entre dans son dépôt (1.390.514, manque n° 13 de la session vidéos ; docs/depots.md, « Un catalogue qui dit ses dépôts »).
// La colonne « Dépôt » d'un tableau restait de côté, et un article écrit une fois par dépôt passait pour « en double » : sa seconde quantité se perdait. Listes inventées.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
interface Article extends Obj { id: string; label: string; code?: string; tracked?: boolean; initialQty?: number; initialCost?: number; initialDate?: string; depotInitial?: string; unitCost?: number }
interface Ligne { n: number; statut: string; objet: Article; motifs: string[]; avert: string[]; complete: string[]; existant: string | null; depart?: { qty: number; cout: number; fiche?: boolean } }
interface Lieu { cle: string; nom: string; lignes: number; id: string; dIci?: string }
interface Plan { colonnes: string[]; ignorees: string[]; lignes: Ligne[]; nouveaux: number; completes: number; departs: number; ailleurs: number; doublons: number; inchanges: number; stock: boolean; depotSansStock: boolean;
  depots: { liste: Lieu[]; creer: Lieu[]; principal: Lieu | null; peutNommer: boolean; range: boolean } | null }
interface Donnees extends Obj { catalog: Article[]; stockAdjustments: Obj[]; depots?: { id: string; nom: string }[]; depotPrincipalNom?: string }
const C = ecranDeLaPlateforme('core.js') as unknown as {
  planImport: (type: string, texte: string, d: Donnees, co: unknown, choix?: Obj) => Plan; appliquerImport: (d: Donnees, p: Plan, co: unknown, o?: Obj) => { crees: string[]; completes: number; depots: string[]; departs: string[] };
  stockParDepot: (d: Donnees, id: string, au?: string) => { nom: string; qty: number }[]; stockOf: (d: Donnees, id: string) => { qty: number; cmp: number; value: number };
  inventaireComptable: (d: Donnees, jour?: string) => { departs: { date: string; montant: number }[] }; cleNom: (s: unknown) => string; memeClient: (a: Obj, b: Obj) => boolean; DEFAULT_COMPANY: Obj };
const JOUR = '2027-03-10', co = { ...C.DEFAULT_COMPANY, currency: 'DT', vatRegime: 'reel' };
const T = (rangees: (string | number)[][]) => rangees.map((r) => r.join('\t')).join('\n');
const dits = (l: Ligne | undefined) => (l?.avert ?? []).join(' ').replace(/\s/g, ' ');
const vide = (plus: Obj = {}): Donnees => ({ company: co, catalog: [], stockAdjustments: [], documents: [], purchases: [], receptions: [], ...plus } as Donnees);
const article = (id: string, label: string, plus: Obj = {}): Article => ({ id, label, code: '', unit: 'pièce', unitPrice: 10, unitCost: 4, vatRate: 19, tracked: true, initialQty: 0, initialCost: 0, initialDate: '2027-01-05', ...plus });
const importer = (d: Donnees, rangees: (string | number)[][], choix: Obj = {}) => { const p = C.planImport('catalogue', T(rangees), d, co, choix); return { p, r: C.appliquerImport(d, p, co, { jour: JOUR }) }; };
// Où se trouve chaque article, dépôt par dépôt : « Lanterne : Tunis 12, Sfax 5 ».
const ou = (d: Donnees) => d.catalog.map((c) => `${c.label} : ${c.tracked ? C.stockParDepot(d, c.id).map((x) => `${x.nom} ${x.qty}`).join(', ') : 'pas suivi'}`);

const TITRES = ['Référence', 'Désignation', 'Prix HT', 'Coût HT', 'Stock', 'Dépôt'];
const LISTE = [TITRES, ['LN-1', 'Lanterne', '20', '8', '12', 'Tunis'], ['LN-1', 'Lanterne', '20', '9', '5', 'Sfax'], ['PT-4', 'Pot en terre', '6', '2', '30', 'Tunis'], ['MR-7', 'Miroir', '40', '15', '3', 'Sfax'], ['TP-9', 'Tapis', '90', '50', '', 'Tunis']];

// Un tirage toujours le même, et ce que rendait une recherche ligne à ligne : la première fiche qui convient, dans la liste puis chez soi.
const tirage = (graine: number) => { let x = graine; return (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); }; };
const ligneALigne = (liste: Obj[], ici: Obj[], meme: (a: Obj, b: Obj) => boolean) => { const vus: Obj[] = []; return liste.map((o) => { if (vus.some((v) => meme(v, o))) return 'doublon'; vus.push(o); return ici.find((c) => meme(c, o))?.id ?? 'nouveau'; }); };
const trouves = (p: Plan) => p.lignes.map((l) => (l.statut === 'existe' ? l.existant : l.statut));

describe('un catalogue qui dit ses dépôts (1.390.514)', () => {
  it('Tunis et Sfax : le plus écrit nomme le dépôt principal, l\'autre se crée, et chaque quantité est au sien', () => {
    const d = vide(), { p, r } = importer(d, LISTE);
    expect([p.colonnes, p.ignorees]).toEqual([['code', 'label', 'unitPrice', 'unitCost', 'initialQty', 'depot'], []]);
    expect([p.nouveaux, p.ailleurs, p.doublons, p.lignes.map((l) => l.statut).join()]).toEqual([4, 1, 0, 'nouveau,depot,nouveau,nouveau,nouveau']);
    expect([p.depots?.principal?.nom, p.depots?.creer.map((x) => x.nom), p.depots?.peutNommer]).toEqual(['Tunis', ['Sfax'], true]);
    expect([d.depotPrincipalNom, d.depots?.map((x) => x.nom), r.depots, r.departs.length]).toEqual(['Tunis', ['Sfax'], [d.depots?.[0]?.id], 1]);
    // Le tapis n'a pas de quantité : il n'est pas suivi, comme sans la colonne « Dépôt ».
    expect(ou(d)).toEqual(['Lanterne : Tunis 12, Sfax 5', 'Pot en terre : Tunis 30, Sfax 0', 'Miroir : Tunis 0, Sfax 3', 'Tapis : pas suivi']);
    // Chaque quantité à son coût : 12 × 8 + 5 × 9 = 141, soit 8,294 l'une. Le tout est un stock d'ouverture, jamais une charge.
    const s = C.stockOf(d, d.catalog[0]?.id ?? '');
    expect([s.qty, s.value, C.inventaireComptable(d, JOUR).departs]).toEqual([17, 141, [{ date: JOUR, montant: 141 + 60 + 45 }]]);
    expect([d.stockAdjustments[0]?.source, d.stockAdjustments[0]?.date, d.catalog[2]?.depotInitial]).toEqual(['depart', JOUR, d.depots?.[0]?.id]);
    // Donné une seconde fois, le même fichier ne double rien et ne crée rien. Le tapis n'a toujours pas de quantité.
    const bis = importer(d, LISTE);
    expect([bis.p.nouveaux, bis.p.completes, bis.p.inchanges, bis.r.depots, bis.r.departs, d.depots?.length]).toEqual([0, 0, 5, [], [], 1]);
    expect(ou(d)[0]).toBe('Lanterne : Tunis 12, Sfax 5');
  });

  it('le dépôt principal se choisit ; aucun des deux, et tous se créent à côté ; sans les dépôts, les quantités s\'additionnent', () => {
    const sfax = vide(); importer(sfax, LISTE, { principal: 'sfax' });
    expect([sfax.depotPrincipalNom, sfax.depots?.map((x) => x.nom), ou(sfax)[0]]).toEqual(['Sfax', ['Tunis'], 'Lanterne : Sfax 5, Tunis 12']);
    // Le plus écrit, pas le premier : trois lignes de Tunis derrière une de Sfax.
    expect(C.planImport('catalogue', T([TITRES, ['A', 'Lanterne', '20', '8', '1', 'Sfax'], ['B', 'Pot', '6', '2', '1', 'Tunis'], ['C', 'Miroir', '40', '15', '1', 'Tunis']]), vide(), co, {}).depots?.principal?.nom).toBe('Tunis');
    const aucun = vide(); importer(aucun, LISTE, { principal: '' });
    expect([aucun.depotPrincipalNom, aucun.depots?.map((x) => x.nom), ou(aucun)[0]]).toEqual([undefined, ['Tunis', 'Sfax'], 'Lanterne : Dépôt principal 0, Tunis 12, Sfax 5']);
    const tout = vide(), { p } = importer(tout, LISTE, { depots: false });
    expect([p.depots?.creer, p.depots?.principal, tout.depots, tout.depotPrincipalNom, ou(tout)[0], C.stockOf(tout, tout.catalog[0]?.id ?? '').value]).toEqual([[], null, undefined, undefined, 'Lanterne : Dépôt principal 17', 141]);
    // Le même article deux fois au même endroit reste « en double », rangé ou non.
    const deux = [TITRES, ['LN-1', 'Lanterne', '20', '8', '12', 'Tunis'], ['LN-1', 'Lanterne', '20', '8', '4', 'TUNIS '], ['LN-1', 'Lanterne', '20', '8', '5', 'Sfax'], ['LN-1', 'Lanterne', '20', '8', '6', 'sfax']];
    [{}, { depots: false }].forEach((choix) => expect(C.planImport('catalogue', T(deux), vide(), co, choix).lignes.map((l) => l.statut)).toEqual(['nouveau', 'doublon', 'depot', 'doublon']));
  });

  it('les dépôts d\'ici se retrouvent, avec ou sans « magasin » ; deux noms qui se ressemblent dans la liste ne se confondent pas', () => {
    const ici = (): Donnees => vide({ depotPrincipalNom: 'Tunis', depots: [{ id: 'sf', nom: 'Magasin de Sfax' }] });
    const d = ici(), { p } = importer(d, [TITRES, ['A', 'Lanterne', '20', '8', '1', 'SFAX'], ['A', 'Lanterne', '20', '8', '2', 'Sousse'], ['A', 'Lanterne', '20', '8', '3', ''], ['A', 'Lanterne', '20', '8', '9', 'Dépôt principal']]);
    expect([p.depots?.liste.map((x) => [x.nom, x.id, x.dIci]), p.depots?.creer.map((x) => x.nom), p.depots?.peutNommer]).toEqual([[['SFAX', 'sf', 'Magasin de Sfax'], ['Sousse', '', undefined]], ['Sousse'], false]);
    // Sans dépôt écrit, la quantité est au principal ; « Dépôt principal » est le même endroit, sa ligne est en double.
    expect([ou(d), p.lignes.map((l) => l.statut).join()]).toEqual([['Lanterne : Tunis 3, Magasin de Sfax 1, Sousse 2'], 'nouveau,depot,depot,doublon']);
    const deux = ici(), x = importer(deux, [TITRES, ['A', 'Lanterne', '20', '8', '1', 'Boutique Sfax'], ['A', 'Lanterne', '20', '8', '2', 'Dépôt Sfax']]);
    expect([x.p.depots?.creer.map((y) => y.nom), ou(deux)]).toEqual([['Boutique Sfax', 'Dépôt Sfax'], ['Lanterne : Tunis 0, Magasin de Sfax 0, Boutique Sfax 1, Dépôt Sfax 2']]);
  });

  it('un article déjà là prend son stock de départ tant qu\'il n\'a rien bougé ; dans un dépôt de plus, tant qu\'il n\'y a rien eu', () => {
    const facture = (itemId: string, qty: number) => ({ id: 'f-' + itemId, type: 'facture', status: 'envoyée', number: 'FAC-1', date: '2027-02-01', issuedTs: 1, lines: [{ itemId, label: 'x', qty, unitPrice: 10, vatRate: 19 }] });
    const d = vide({ depotPrincipalNom: 'Tunis', depots: [{ id: 'sf', nom: 'Sfax' }], documents: [facture('vendu', 2), facture('libre', 1)],
      catalog: [article('neuf', 'Lanterne'), article('vendu', 'Pot en terre', { initialQty: 10, initialCost: 3 }), article('libre', 'Miroir', { tracked: false }), article('prest', 'Tapis', { tracked: false, initialDate: undefined }),
        article('kit', 'Coffret', { tracked: false, composants: [{ itemId: 'neuf', qty: 2 }] })] });
    const L = [['Désignation', 'Stock', 'Dépôt'], ['Lanterne', '7', 'Sfax'], ['Pot en terre', '40', 'Tunis'], ['Pot en terre', '6', 'Sfax'], ['Miroir', '3', 'Tunis'], ['Tapis', '5', 'Tunis'], ['Tapis', '4', 'Sfax'], ['Coffret', '2', 'Tunis']];
    const { p, r } = importer(d, L);
    expect([p.nouveaux, p.completes, p.departs, p.stock, r.completes, r.departs.length]).toEqual([0, 3, 3, true, 3, 2]);
    expect(ou(d)).toEqual(['Lanterne : Tunis 0, Sfax 7', 'Pot en terre : Tunis 8, Sfax 6', 'Miroir : pas suivi', 'Tapis : Tunis 5, Sfax 4', 'Coffret : pas suivi']);
    // Son coût connu sert quand la liste n'en dit pas ; le jour est celui de l'import, le passé ne bouge pas.
    expect([d.catalog[0]?.initialCost, d.catalog[0]?.initialDate, d.stockAdjustments.map((m) => [m.itemId, m.qty, m.unitCost, m.date])]).toEqual([4, JOUR, [['vendu', 6, 4, JOUR], ['prest', 4, 4, JOUR]]]);
    // Ce qui n'entre pas se dit, avec ce qu'il faut faire.
    expect(dits(p.lignes[1])).toContain('passe par un mouvement sur la page Stock');
    expect(dits(p.lignes[3])).toContain('a déjà servi sans être suivi en stock. Coche « Suivi en stock » sur sa fiche');
    expect(dits(p.lignes[6])).toContain('c\'est un kit');
    expect([0, 2, 4, 5].map((i) => dits(p.lignes[i]))).toEqual(['', '', '', '']);
  });

  it('un catalogue repris en deux fois, les articles puis leurs quantités, sans un mot des dépôts', () => {
    const d = vide(); importer(d, [['Désignation', 'Prix HT'], ['Lanterne', '20'], ['Pot en terre', '6']]);
    expect(ou(d)).toEqual(['Lanterne : pas suivi', 'Pot en terre : pas suivi']);
    const { p } = importer(d, [['Désignation', 'Coût HT', 'Stock'], ['Lanterne', '8', '12'], ['Pot en terre', '2', '0']]);
    // Zéro n'est pas un stock de départ : l'article dont on n'écrit rien de plus reste tel qu'il était.
    expect([p.depots, p.departs, ou(d), d.catalog[0]?.initialCost, d.stockAdjustments]).toEqual([null, 1, ['Lanterne : Dépôt principal 12', 'Pot en terre : pas suivi'], 8, []]);
  });

  it('un nom qui ne sert à rien ne crée rien : ligne refusée, colonne sans stock, stock éteint ; et « Stock magasin » reste une quantité', () => {
    const d = vide({ depotPrincipalNom: 'Tunis' }), { p } = importer(d, [TITRES, ['A', 'Lanterne', '20', '8', '1', 'Tunis'], ['B', '', '20', '8', '4', 'Sousse'], ['C', 'Tapis', 'cher', '8', '4', 'Gabès']]);
    expect([p.lignes.map((l) => l.statut).join(), p.depots?.creer, d.depots]).toEqual(['nouveau,refus,refus', [], undefined]);
    const sans = C.planImport('catalogue', T([['Désignation', 'Prix HT', 'Dépôt'], ['Lanterne', '20', 'Tunis'], ['Lanterne', '20', 'Sfax']]), vide(), co, {});
    expect([sans.depots, sans.depotSansStock, sans.lignes.map((l) => l.statut).join()]).toEqual([null, true, 'nouveau,doublon']);
    const eteint = { ...co, modules: ['ventes', 'achats'] };
    expect(C.planImport('catalogue', T(LISTE), vide({ company: eteint }), eteint, {}).depots).toBeNull();
    expect(C.planImport('catalogue', T([['Désignation', 'Prix magasin', 'Stock magasin'], ['Lanterne', '20', '3']]), vide(), co, {}).colonnes).toEqual(['label', 'unitPrice', 'initialQty']);
  });

  it('trois cents emplacements pris pour des dépôts : rien ne se crée sans qu\'on le demande', () => {
    const L = [TITRES, ...Array.from({ length: 13 }, (_, i) => [`R-${i}`, `Article ${i}`, '10', '4', '2', `Casier ${i}`])], d = vide({ depotPrincipalNom: 'Tunis' }), { p } = importer(d, L);
    expect([p.depots?.range, p.depots?.creer, d.depots, ou(d)[12]]).toEqual([false, [], undefined, 'Article 12 : Tunis 2']);
    expect(C.planImport('catalogue', T(L), vide({ depotPrincipalNom: 'Tunis' }), co, { depots: true }).depots?.creer.length).toBe(13);
    expect(C.planImport('catalogue', T(L.slice(0, 13)), vide({ depotPrincipalNom: 'Tunis' }), co, {}).depots?.creer.length).toBe(12);
  });

  it('un prix différent d\'un dépôt à l\'autre se dit ; une quantité négative n\'entre pas ; un article suivi seulement dans le second dépôt l\'est', () => {
    const d = vide(), { p } = importer(d, [TITRES, ['LN-1', 'Lanterne', '20', '', '', 'Tunis'], ['LN-1', 'Lanterne', '22', '9', '5', 'Sfax'], ['PT-4', 'Pot', '6', '2', '4', 'Tunis'], ['PT-4', 'Pot', '6', '2', '-3', 'Sfax'], ['TP-9', 'Tapis', '90', '50', '', 'Tunis'], ['TP-9', 'Tapis', '90', '50', '0', 'Sfax']]);
    expect(dits(p.lignes[1])).toBe('son prix (22,000 DT) n\'est pas celui de la ligne 2 (20,000 DT) : c\'est celui-là qui reste. Un prix par dépôt n\'existe pas.');
    expect(dits(p.lignes[3])).toBe('stock « -3 » négatif : rien n\'entre dans ce dépôt. Compte-le dans Stock › Inventaire.');
    expect([ou(d), d.catalog[0]?.unitPrice, C.stockOf(d, d.catalog[0]?.id ?? '').value]).toEqual([['Lanterne : Tunis 0, Sfax 5', 'Pot : Tunis 4, Sfax 0', 'Tapis : Tunis 0, Sfax 0'], 20, 45]);
  });

  it('l\'index retrouve ce qu\'une recherche ligne à ligne retrouvait, et huit mille articles se lisent en un instant', () => {
    const tire = tirage(41);
    const plier = (s: unknown) => String(s ?? '').trim().toLowerCase();
    const meme = (a: Obj, b: Obj) => (plier(a.code) && plier(b.code) ? plier(a.code) === plier(b.code) : C.cleNom(a.label) === C.cleNom(b.label));
    for (let tour = 0; tour < 60; tour++) {
      const un = () => [tire(3) ? `C${tire(9)}` : '', ['Lanterne', 'lanterne ', 'Pot', 'Miroir', 'Tapis'][tire(5)] ?? '', '5'];
      const ici = Array.from({ length: 8 }, (_, i) => { const [code, label] = un(); return article(`a${i}`, String(label), { code }); }), L = Array.from({ length: 14 }, un);
      const p = C.planImport('catalogue', T([['Code', 'Désignation', 'Prix HT'], ...L]), vide({ catalog: ici }), co, { refDansNom: false });
      expect(trouves(p)).toEqual(ligneALigne(L.map(([code, label]) => ({ code, label })), ici, meme));
    }
    const gros = [['Code', 'Désignation', 'Prix HT', 'Stock'], ...Array.from({ length: 8000 }, (_, i) => [`R-${i}`, `Article ${i} en cuivre`, 10, i % 30])], d = vide(), t = performance.now();
    importer(d, gros); expect(importer(d, gros).p.inchanges).toBeGreaterThan(7000);
    // Mesuré : 12 s la première fois et 22 s la seconde, ligne à ligne ; moins d'une seconde avec l'index. Large, pour une machine lente.
    expect([d.catalog.length, performance.now() - t < 9000]).toEqual([8000, true]);
  }, 60_000);

  it('un client se retrouve à son matricule, sinon à son nom et sa ville ; un salarié à son CIN, sinon à son nom : comme ligne à ligne', () => {
    const tire = tirage(7), nom = () => ['Amel Trabelsi', 'amel  TRABELSI', 'Sonia Gharbi', 'Hédi Jaziri'][tire(4)] ?? '';
    const cin = (o: Obj) => String(o.cin ?? ''), memeSalarie = (a: Obj, b: Obj) => (cin(a) && cin(b) ? cin(a) === cin(b) : C.cleNom(a.name) === C.cleNom(b.name));
    for (let tour = 0; tour < 60; tour++) {
      const client = (id: string): Obj => ({ id, name: nom(), matricule: tire(2) ? `${1000001 + tire(4)}A/A/M/000` : '', city: ['', 'Sfax', 'Gabès'][tire(3)] ?? '' }), salarie = (id: string): Obj => ({ id, name: nom(), cin: tire(2) ? `0123456${tire(4)}` : '' });
      const [ici, L] = [Array.from({ length: 6 }, (_, i) => client(`c${i}`)), Array.from({ length: 12 }, () => client(''))], [eux, S] = [Array.from({ length: 6 }, (_, i) => salarie(`s${i}`)), Array.from({ length: 12 }, () => salarie(''))];
      const texte = (titres: string[], l: Obj[], cles: string[]) => T([titres, ...l.map((o) => cles.map((k) => String(o[k] ?? '')))]);
      expect(trouves(C.planImport('clients', texte(['Nom', 'Matricule fiscal', 'Ville'], L, ['name', 'matricule', 'city']), vide({ clients: ici }), co))).toEqual(ligneALigne(L, ici, C.memeClient));
      const embauches = S.map((o) => ({ ...o, jour: '02/01/2024', brut: '1000' }));
      expect(trouves(C.planImport('salaries', texte(['Nom et prénom', 'CIN', 'Date d\'embauche', 'Salaire brut'], embauches, ['name', 'cin', 'jour', 'brut']), vide({ employees: eux }), co))).toEqual(ligneALigne(S, eux, memeSalarie));
    }
  });
});
