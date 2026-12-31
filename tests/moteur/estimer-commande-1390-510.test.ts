// (1.390.510, manque n° 7 des vidéos ; docs/commandes-fournisseurs.md, C13) Ce qu'une commande à l'usine te reviendra, avant de la passer. Ce que ce fichier tient :
//   - le chiffre proposé part du COURS de la commande et de la part que les frais ont prise la dernière fois : jamais du coefficient d'alors, qui porte un vieux cours ;
//   - il est celui que la page de l'arrivage a montré, au millime, sur des arrivages tirés au hasard ;
//   - une marchandise en mer dont la douane n'est pas saisie ne dit rien ; une autre monnaie non plus ;
//   - des frais tapés tombent juste : la somme fait la marchandise plus ces frais, sans l'arrondi du coefficient ;
//   - rien n'est écrit : ni la commande, ni le dossier.
// Chiffres et noms inventés, refaits à la main.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj, A = ecranDeLaPlateforme('arrivage.js') as Obj;
const societe = { ...C.DEFAULT_COMPANY, currency: 'DT', activity: 'commerce' };
const article = (itemId: string, qty: number, prix: number, plus: Obj = {}): Obj => ({ itemId, label: NOM[itemId], qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const frais = (label: string, prix: number, plus: Obj = {}): Obj => ({ label, qty: 1, unit: '', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
const piece = (id: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, kind: 'facture', number: id.toUpperCase(), date: '2026-09-10', supplierId: 'yiwu', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [], lines, ...plus });
const NOM: Record<string, string> = { lan: 'Lanterne', pot: 'Pot en terre', mir: 'Miroir' };
const dossier = (purchases: Obj[], plus: Obj = {}): Obj => ({ company: societe, clients: [], receptions: [], stockAdjustments: [], movements: [], accounts: [], supplierOrders: [], documents: [], suppliers: [{ id: 'yiwu', name: 'Yiwu Trade' }, { id: 'tra', name: 'Maritime du Lac' }],
  catalog: [{ id: 'lan', code: 'LN-1', label: 'Lanterne', unit: 'pièce', unitPrice: 60, tracked: true, vatRate: 19 }, { id: 'pot', code: 'PT-4', label: 'Pot en terre', unit: 'pièce', unitPrice: 9, tracked: true, vatRate: 19 }, { id: 'mir', label: 'Miroir', tracked: true, vatRate: 19 }], purchases: structuredClone(purchases), ...plus });
// 1 500 $ à 3 : 4 500 DT de marchandise, et 900 DT de frais : un cinquième du prix de l'usine. Sur sa page, 1 $ revient à 3,600.
const venu = (id: string, date: string, transport: number, droits: number, plus: Obj = {}): Obj[] => [piece(id, [article('lan', 100, 10), article('pot', 200, 2.5)], { date, currency: 'USD', exchangeRate: 3, ...plus }),
  piece(`t-${id}`, [frais('Transport', transport, { frais: 'transport' })], { approchePour: id, supplierId: 'tra', date }), ...(droits ? [piece(`d-${id}`, [frais('Droits de douane', droits, { frais: 'droits', douane: 'droits' })], { approchePour: id, supplierId: 'tra', date })] : [])];
const SEPTEMBRE = venu('yt-88', '2026-09-10', 590, 310);
const voulu = (itemId: string, qty: number, unitPrice: number): Obj => ({ itemId, label: NOM[itemId], description: '', qty, unit: 'pièce', unitPrice, vatRate: 0 });
// 680 $ à 3,5 : 40 lanternes à 12 $, 10 miroirs à 20 $.
const commande = (plus: Obj = {}, lines: Obj[] = [voulu('lan', 40, 12), voulu('mir', 10, 20)]): Obj => ({ id: 'c1', type: 'commandeFournisseur', number: 'BCF-4', status: 'brouillon', date: '2026-12-20', supplierId: 'yiwu', currency: 'USD', exchangeRate: 3.5, lines, ...plus });
const estimer = (d: Obj, c: Obj): Obj => A.estimer(d, c, 0, A.dernierePart(d, C.normCurrency(c.currency)));
const deQui = (d: Obj, dev = 'USD') => { const x = A.dernierePart(d, dev); return x && [x.achat.id, C.round3(x.part)]; };
const couts = (r: Obj) => r.lignes.map((l: Obj) => l.cout);

describe('ce qu\'une commande à l\'usine te reviendra (1.390.510)', () => {
  it('le cours d\'aujourd\'hui et la part des frais d\'hier : 1 $ à 4,200, pas les 3,600 du dernier arrivage', () => {
    const d = dossier(SEPTEMBRE), r = estimer(d, commande());
    expect([r.coef, r.propose, r.frais, r.total, couts(r)]).toEqual([4.2, 4.2, 476, 2856, [50.4, 84]]);
    const p = d.purchases[0], sa = A.calculer(d, p, A.lire(d, p, p.date));
    expect([sa.coef, sa.total]).toEqual([3.6, 5400]);
  });

  it('au même cours, c\'est le chiffre que la page de l\'arrivage a montré, sur trois cents arrivages au hasard', () => {
    let graine = 20261231;
    const hasard = (n: number) => { graine = (graine * 48271) % 2147483647; return graine % n; }, ecarts: string[] = [];
    let vus = 0;
    for (let i = 0; i < 300; i++) {
      const cours = 2.5 + hasard(2000) / 1000, lignes = [article('lan', 1 + hasard(300), (1 + hasard(4000)) / 100), article('pot', 1 + hasard(900), (1 + hasard(900)) / 1000), article('mir', 1 + hasard(40), 1 + hasard(90))].slice(0, 1 + hasard(3));
      const extra = hasard(3) ? [frais('Ocean freight', 1 + hasard(700), { approche: true })] : [], d = dossier([piece('p', lignes.concat(extra), { currency: 'USD', exchangeRate: cours }),
        piece('t', [frais('Transport', hasard(9000) / 10, { frais: 'transport' })], { approchePour: 'p', supplierId: 'tra' }),
        piece('d', [frais('Droits de douane', hasard(5000) / 10, { frais: 'droits', douane: 'droits' })], { approchePour: 'p', supplierId: 'tra', avanceImpot: hasard(400) / 10 })]);
      d.purchases[0].arrivage = { avanceDansPrix: hasard(2) === 1 };
      const p = d.purchases[0], sa = A.calculer(d, p, A.lire(d, p, p.date)), r = estimer(d, commande({ exchangeRate: cours }));
      if (r.propose == null) { if (sa.total > sa.marchandise) ecarts.push(`${i} : rien de proposé`); continue; }
      vus += 1;
      if (Math.abs(r.propose - sa.coef) > 0.0011) ecarts.push(`${i} : ${r.propose} au lieu de ${sa.coef}`);
    }
    expect([ecarts, vus > 250]).toEqual([[], true]);
  });

  it('le dernier arrivage dans cette monnaie qui a porté des frais, pas le plus gros ni le premier saisi', () => {
    const juin = venu('yt-61', '2026-06-02', 1800, 0), sansFrais = piece('yt-95', [article('lan', 10, 10)], { date: '2026-11-02', currency: 'USD', exchangeRate: 3.1 });
    const euros = [piece('fr-9', [article('mir', 10, 20)], { date: '2026-11-20', currency: 'EUR', exchangeRate: 3.5 }), piece('t-fr', [frais('Transport', 350)], { approchePour: 'fr-9', supplierId: 'tra', date: '2026-11-20' })];
    const d = dossier([...juin, ...SEPTEMBRE, sansFrais, ...euros]);
    expect([deQui(d), deQui(d, 'EUR'), deQui(d, 'CNY')]).toEqual([['yt-88', 0.2], ['fr-9', 0.5], null]);
    // Une facture de loyer en dollars, un acompte et un avoir ne sont pas des arrivages.
    const autres = [piece('l', [frais('Loyer', 900)], { currency: 'USD', exchangeRate: 3 }), piece('a', [article('lan', 1, 5)], { kind: 'acompte', currency: 'USD', exchangeRate: 3 }), piece('v', [article('lan', 1, 5)], { kind: 'avoir', achatLie: 'l', currency: 'USD', exchangeRate: 3 })];
    expect(deQui(dossier(autres))).toBeNull();
  });

  it('un conteneur en mer ne dit rien tant que sa douane n\'est pas saisie ; il compte dès qu\'elle l\'est', () => {
    const enMer = { enRoute: true, attendueLe: '2027-01-12' };
    expect(deQui(dossier([...SEPTEMBRE, ...venu('yt-99', '2026-12-15', 225, 0, enMer)]))).toEqual(['yt-88', 0.2]);
    expect(deQui(dossier([...SEPTEMBRE, ...venu('yt-99', '2026-12-15', 225, 1125, enMer)]))).toEqual(['yt-99', 0.3]);
    // Arrivé, son seul transport suffit : personne n'a payé de douane.
    expect(deQui(dossier([...SEPTEMBRE, ...venu('yt-99', '2026-12-15', 225, 0)]))).toEqual(['yt-99', 0.05]);
  });

  it('un arrivage de deux monnaies donne la part de chacune, frais communs compris', () => {
    // 4 500 DT de dollars, 700 DT d'euros, 520 DT de transport commun et 70 DT d'emballage écrits sur la facture en euros.
    const d = dossier([piece('yt', [article('lan', 150, 10)], { currency: 'USD', exchangeRate: 3 }), piece('fr', [article('mir', 10, 20), frais('Emballage', 20, { approche: true })], { currency: 'EUR', exchangeRate: 3.5, arrivageDe: 'yt' }),
      piece('t', [frais('Transport', 520)], { approchePour: 'yt', supplierId: 'tra' })]);
    expect([deQui(d), deQui(d, 'EUR')]).toEqual([['yt', 0.1], ['fr', 0.2]]);
  });

  it('premier arrivage : rien ne se propose, et des frais tapés tombent juste', () => {
    const d = dossier([]), sans = estimer(d, commande()), r = estimer(d, commande({ estimation: { frais: 1000 } }));
    expect([sans.coef, sans.propose, sans.total, couts(sans), sans.montant]).toEqual([null, null, null, [null, null], 680]);
    // 2 380 DT de marchandise et 1 000 DT de frais : 3 380 DT, au millime ; le coefficient, 4,970588…, ne s'arrondit qu'à l'écran.
    expect([r.total, r.frais, couts(r), Math.round(r.coef * 1e6) / 1e6, r.tape]).toEqual([3380, 1000, [59.647, 99.412], 4.970588, 'frais']);
    // Aucun frais est une réponse : le cours, rien de plus.
    expect(estimer(dossier(SEPTEMBRE), commande({ estimation: { frais: 0 } })).coef).toBe(3.5);
  });

  it('un coefficient tapé passe devant la proposition, et les frais s\'en déduisent', () => {
    const d = dossier(SEPTEMBRE), r = estimer(d, commande({ estimation: { coef: 4.5 } }));
    expect([r.coef, r.propose, r.frais, r.tape, couts(r)]).toEqual([4.5, 4.2, 680, 'coef', [54, 90]]);
    // Sans le cours, le coefficient tapé suffit au coût ; les frais, eux, ne se savent pas, et rien ne se propose.
    const muet = estimer(d, commande({ exchangeRate: '', estimation: { coef: 4.5 } }));
    expect([muet.total, muet.frais, muet.part, muet.propose]).toEqual([3060, null, null, null]);
    expect(estimer(d, commande({ exchangeRate: '', estimation: { frais: 1000 } })).coef).toBeNull();
  });

  it('le transport écrit sur la commande n\'est pas un article : il compte dans le coût des autres, une seule fois', () => {
    const port = (prix: number, plus: Obj = {}) => commande(plus, [voulu('lan', 40, 12), voulu('mir', 10, 20), { label: 'Ocean freight', qty: 1, unit: '', unitPrice: prix, vatRate: 0 }]);
    const vierge = dossier([]), r = estimer(vierge, port(68, { estimation: { frais: 1000 } }));
    // 748 $ à 3,5 et 1 000 DT : 3 618 DT pour les deux articles.
    expect([r.lignes.length, r.montant, r.port, r.total, r.frais]).toEqual([2, 680, 68, 3618, 1000]);
    // Proposé : le cinquième d'hier couvre déjà ces 68 $ ; il reste 238 DT à prévoir.
    const p = estimer(dossier(SEPTEMBRE), port(68));
    expect([p.coef, p.total, p.frais]).toEqual([4.2, 2856, 238]);
    // Un transport plus cher que toute la part d'hier : elle ne peut pas être plus petite que lui.
    expect([estimer(dossier(SEPTEMBRE), port(204)).coef, estimer(dossier(SEPTEMBRE), port(204)).frais]).toEqual([4.55, 0]);
  });

  it('la marge que laisse le prix d\'aujourd\'hui, et le prix à donner pour celle qu\'on veut, arrondi au-dessus', () => {
    const d = dossier(SEPTEMBRE), r = estimer(d, commande({ estimation: { marge: 35, arrondi: 0.5 } }, [voulu('lan', 40, 12), voulu('mir', 10, 20), voulu('pot', 100, 2.5), { label: 'Sac à main', qty: 5, unit: '', unitPrice: 4, vatRate: 0 }]));
    // La lanterne se vend 60 DT hors taxe : 9,600 de plus que ses 50,400. Le pot, à 9 DT, perd 1,500 sur 10,500.
    expect(r.lignes.map((l: Obj) => [l.label, l.cout, l.actuel, l.marge == null ? null : Math.round(l.marge * 10) / 10, l.vise])).toEqual([['Lanterne', 50.4, 71.4, 19, 81], ['Miroir', 84, 0, null, 135], ['Pot en terre', 10.5, 10.71, -14.3, 17], ['Sac à main', 16.8, 0, null, null]]);
    // Sans marge tapée, celle des réglages ; sans réglage, aucun prix ne s'invente.
    expect(estimer(d, commande()).lignes[0].vise).toBeNull();
    d.company = { ...societe, calculPrix: { mode: 'marge', valeur: 35, arrondi: 0.5 } };
    expect([estimer(d, commande()).lignes[0].vise, estimer(d, commande({ estimation: { marge: 10, arrondi: 0 } })).lignes[0].vise]).toEqual([81, 65.974]);
  });

  it('une monnaie qui vaut moins d\'un dinar garde quatre chiffres : 1 ¥ à 0,02532 DT, pas à 0,025', () => {
    const d = dossier([piece('jp', [article('lan', 100, 1000)], { currency: 'JPY', exchangeRate: 0.02 }), piece('t', [frais('Transport', 532)], { approchePour: 'jp', supplierId: 'tra' })]);
    expect(estimer(d, commande({ currency: 'JPY', exchangeRate: 0.02 }, [voulu('lan', 10, 1500)])).propose).toBe(0.02532);
  });

  it('rien ne s\'écrit : ni la commande, ni le dossier', () => {
    const d = dossier(SEPTEMBRE), c = commande({ estimation: { frais: 1000, marge: 35 } }), avant = JSON.stringify([d, c]);
    estimer(d, c);
    expect(JSON.stringify([d, c])).toBe(avant);
  });
});
