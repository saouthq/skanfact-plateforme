// (1.390.401) Le coût d'une marchandise importée : le prix et le cours de sa facture, sa douane et son transit, que l'achat soit saisi
// directement ou reçu d'abord. Trois chiffres disent la même chose (le résultat simplifié de l'année, le livre, l'état du stock), et
// un mois passé ne change pas quand une pièce datée d'après arrive. Des cas refaits à la main, puis des tirages au hasard.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as unknown as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const moteur = (nom: string, ...a: unknown[]): Obj => { const f = C[nom]; if (!f) throw new Error(`core.js n'a pas ${nom}`); return f(...a) as Obj; };
const nombre = (nom: string, ...a: unknown[]) => moteur(nom, ...a) as unknown as number;
const societe = { name: 'Lumières du Lac', currency: 'DT', taxRegime: 'reel', stampFee: 0 };
const instant = (d: string) => Date.parse(d);
const article = (id: string, plus: Obj = {}): Obj => ({ id, label: `Article ${id}`, unit: 'pièce', unitPrice: 60, unitCost: 0, vatRate: 19, tracked: true, ...plus });
const ligne = (itemId: string, qty: number, unitPrice: number, plus: Obj = {}): Obj => ({ label: `Article ${itemId}`, itemId, qty, unitPrice, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const achat = (id: string, date: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, kind: 'facture', number: `F-${id}`, date, supplierId: 'cn', currency: 'USD', exchangeRate: 3.15, fees: 0, withholdingRate: 0,
  createdAt: instant(date), payments: [], lines, ...plus });
const frais = (id: string, date: string, montant: number, achatId: string, plus: Obj = {}): Obj => achat(id, date, [{ label: 'Transit', qty: 1, unitPrice: montant, vatRate: 19, destination: 'charge', deductible: true }],
  { supplierId: 'tr', currency: 'DT', exchangeRate: 1, approchePour: achatId, ...plus });
const reception = (id: string, date: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, number: `BR-${id}`, status: 'validée', date, supplierId: 'cn', orderId: 'o1', currency: 'USD', exchangeRate: 3.1, createdAt: instant(date), validatedTs: instant(date), lines, ...plus });
const recue = (l: Obj, rang: number): Obj => ({ ...l, recue: true, origine: { commande: 'o1', ligne: rang } });
const vente = (id: string, date: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, type: 'facture', status: 'envoyée', number: `V-${id}`, date, clientId: 'c', currency: 'DT', exchangeRate: 1, stampFee: 0, createdAt: instant(date), issuedTs: instant(date) + 1, lines, payments: [], ...plus });
const dossier = (plus: Obj): Obj => ({ company: societe, catalog: [article('l')], clients: [{ id: 'c', name: 'Hôtel du Port' }], suppliers: [{ id: 'cn', name: 'Shenzhen Light', currency: 'USD' }, { id: 'tr', name: 'Transit Radès' }],
  documents: [], purchases: [], receptions: [], stockAdjustments: [], movements: [], accounts: [], ...plus });
const AUJOURDHUI = '2028-01-20';
const mois = (y: number, m: number) => ({ from: `${y}-${String(m).padStart(2, '0')}-01`, to: `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` });
const resultat = (d: Obj, p: { from: string; to: string }) => moteur('simpleResult', d, societe, p, AUJOURDHUI);
const etats = (d: Obj, y: number) => moteur('etatsFinanciers', d, societe, y, '', { todayIso: AUJOURDHUI });
const livre = (d: Obj, y: number) => etats(d, y).resultat as number;
// Le stock au bilan : ce que le compte 37 porte après l'écriture d'inventaire du 31 décembre.
const inventaire = (d: Obj, y: number) => ((etats(d, y).lignes as Obj[]).find((l) => String(l.account).startsWith('37')) || { montant: 0 }).montant as number;

// 100 lampes à 10 dollars commandées au cours de 3,10, reçues le 15/10 ; facturées 10,40 au cours de 3,15 le 20/10 ; 60 vendues le
// 25/10 ; le transit arrive le 5/11. Refait à la main : 32,760 la lampe, puis 38,760.
const parReception = (plus: Obj[] = []) => dossier({ receptions: [reception('r1', '2026-10-15', [ligne('l', 100, 10, { ligneCommande: 0 })])],
  purchases: [achat('p1', '2026-10-20', [recue(ligne('l', 100, 10.4), 0)], { receptions: [{ id: 'r1', number: 'BR-r1' }] }), ...plus], documents: [vente('v1', '2026-10-25', [ligne('l', 60, 60, { vatRate: 19 })])] });
const direct = (plus: Obj[] = []) => dossier({ purchases: [achat('p1', '2026-10-15', [ligne('l', 100, 10.4)]), ...plus], documents: [vente('v1', '2026-10-25', [ligne('l', 60, 60, { vatRate: 19 })])] });

describe('1.390.401 : le coût d\'une marchandise importée', () => {
  it('reçue puis facturée : le prix et le cours de la facture, puis les frais, chacun à sa date', () => {
    const d = parReception([frais('t1', '2026-11-05', 600, 'p1')]);
    expect(['2026-10-15', '2026-10-31', '2026-11-30'].map((j) => moteur('stockOf', d, 'l', j).cmp)).toEqual([31, 32.76, 38.76]);
    expect(moteur('stockOf', d, 'l', '2026-10-31').value).toBe(1310.4);
    expect(moteur('stockOf', d, 'l', '2026-12-31').value).toBe(1550.4);
    // L'année : 3 600 de ventes, 3 276 de marchandise et 600 de transit, dont 1 550,400 restent. Le livre dit la même chose.
    expect(resultat(d, { from: '2026-01-01', to: '2026-12-31' })).toMatchObject({ resultat: 1274.4, cogs: 2325.6, charges: 600, fraisAuStock: 600, horsSuivi: 0 });
    expect(livre(d, 2026)).toBe(1274.4);
  });

  it('le transit de novembre ne change pas octobre : novembre porte sa part des lampes déjà vendues', () => {
    [parReception, direct].forEach((faire) => {
      const avant = faire(), apres = faire([frais('t1', '2026-11-05', 600, 'p1')]);
      const oct = mois(2026, 10), nov = mois(2026, 11);
      expect(nombre('costOfGoodsSold', avant, oct)).toBe(1965.6);
      expect(resultat(apres, oct)).toEqual(resultat(avant, oct));
      expect(resultat(apres, nov)).toMatchObject({ cogs: 360, charges: 600, fraisAuStock: 600, horsSuivi: 0, resultat: -360 });
      expect(moteur('breakEven', apres, societe, nov, AUJOURDHUI).result).toBe(-360);
    });
  });

  it('l\'écriture d\'inventaire et l\'état du stock au 31/12 disent le même chiffre : la douane de janvier n\'entre dans aucun', () => {
    const d = direct([frais('t1', '2027-01-08', 600, 'p1')]);
    expect(moteur('etatDuStock', d, '2026-12-31').total).toBe(1310.4);
    expect([inventaire(d, 2026), inventaire(d, 2027)]).toEqual([1310.4, 1550.4]);
  });

  it('un stock de départ saisi au 31 décembre, avant la première pièce, est repris au 1er janvier', () => {
    const d = dossier({ catalog: [article('l', { initialQty: 40, initialCost: 32.76, initialDate: '2025-12-31' })], documents: [vente('v1', '2026-02-10', [ligne('l', 10, 60, { vatRate: 19 })])] });
    expect(moteur('etatDuStock', d, '2026-12-31').total).toBe(982.8);
    expect([inventaire(d, 2026), inventaire(d, 2027)]).toEqual([982.8, 982.8]);
    expect(etats(d, 2026).equilibre).toBe(true);
    expect(livre(d, 2026)).toBe(272.4);
    // Reçue en décembre, facturée en janvier : la première pièce est de janvier, le stock de décembre se reprend aussi.
    const r = dossier({ receptions: [reception('r1', '2026-12-12', [ligne('l', 10, 10, { ligneCommande: 0 })])], purchases: [achat('p1', '2027-01-05', [recue(ligne('l', 10, 10), 0)], { receptions: [{ id: 'r1' }] })] });
    expect([inventaire(r, 2026), inventaire(r, 2027)]).toEqual([310, 315]);
  });

  it('un stock ne vaut jamais moins que zéro : rendu plus cher que ce qui reste, ou après un avoir du transitaire', () => {
    const rows = moteur('runningStock', [{ qty: 10, unitCost: 10 }, { qty: -2, unitCost: 60 }, { qty: -9, unitCost: null }]).rows as Obj[];
    expect(rows.map((x) => [x.qtyAfter, x.valueAfter, x.cmpAfter])).toEqual([[10, 100, 10], [8, 0, 0], [-1, 0, 0]]);
    const trop = frais('a1', '2026-10-20', 9000, 'p1', { kind: 'avoir' });
    expect([direct([trop]), parReception([trop])].map((d) => moteur('stockMovements', d, 'l').find((m: Obj) => m.qty > 0).unitCost)).toEqual([0, 0]);
  });

  it('98 reçues pour 100 facturées : les 98 portent tous les frais, les 2 manquantes sont une charge', () => {
    const d = dossier({ receptions: [reception('r1', '2026-10-15', [ligne('l', 98, 10, { ligneCommande: 0 })])],
      purchases: [achat('p1', '2026-10-20', [recue(ligne('l', 100, 10), 0)], { exchangeRate: 3, receptions: [{ id: 'r1' }] }), frais('t1', '2026-10-28', 294, 'p1')] });
    expect(moteur('stockOf', d, 'l', '2026-10-31')).toMatchObject({ qty: 98, cmp: 33, value: 3234 });
    expect(resultat(d, mois(2026, 10))).toMatchObject({ horsSuivi: 60, fraisAuStock: 294, cogs: 0, resultat: -60 });
    expect(livre(d, 2026)).toBe(-60);
  });

  it('deux réceptions pour une facture : la seconde attend sa part, la première ne porte pas tout', () => {
    const d = dossier({ receptions: [reception('r1', '2026-10-15', [ligne('l', 60, 10, { ligneCommande: 0 })]), reception('r2', '2026-11-20', [ligne('l', 40, 10, { ligneCommande: 0 })])],
      purchases: [achat('p1', '2026-10-20', [recue(ligne('l', 100, 10), 0)], { exchangeRate: 3, receptions: [{ id: 'r1' }, { id: 'r2' }] }), frais('t1', '2026-10-28', 500, 'p1')] });
    expect([moteur('stockOf', d, 'l', '2026-10-31').value, moteur('stockOf', d, 'l', '2026-11-30').value]).toEqual([2100, 3500]);
    // Les 40 encore en mer sont payées, pas consommées : octobre n'en fait pas une charge, ni de leur part de transit (1.390.508 : elle attend avec elles).
    expect(resultat(d, mois(2026, 10))).toMatchObject({ horsSuivi: 0, fraisAuStock: 500, resultat: 0 });
    expect(resultat(d, mois(2026, 11))).toMatchObject({ horsSuivi: 0, fraisAuStock: 0, resultat: 0 });
  });

  it('une ligne ajoutée à la facture d\'une réception ne porte que sa part ; un article non suivi garde la sienne en charge', () => {
    const d = dossier({ catalog: [article('l'), article('m'), article('n', { tracked: false })], receptions: [reception('r1', '2026-10-15', [ligne('l', 100, 10, { ligneCommande: 0 })])],
      purchases: [achat('p1', '2026-10-20', [recue(ligne('l', 100, 10), 0), ligne('m', 10, 50), ligne('n', 1, 500)], { exchangeRate: 3, receptions: [{ id: 'r1' }] }), frais('t1', '2026-10-28', 800, 'p1')] });
    // 1 000, 500 et 500 dollars : 400 de frais pour les lampes, 200 pour chacun des deux autres.
    expect([moteur('stockOf', d, 'l').cmp, moteur('stockOf', d, 'm').cmp]).toEqual([34, 170]);
    expect(resultat(d, mois(2026, 10))).toMatchObject({ charges: 800, fraisAuStock: 600, horsSuivi: 1500 });
  });

  it('rattachés quand leur mois est déjà clôturé, les frais comptent au premier jour ouvert', () => {
    const f = frais('t1', '2026-10-28', 600, '');
    const d = { ...direct([f]), closedUntil: '2026-10-31' };
    const avant = resultat(d, mois(2026, 10));
    moteur('rattacherFrais', d, f, 'p1');
    expect([f.approchePour, f.approcheDepuis]).toEqual(['p1', '2026-11-01']);
    expect(resultat(d, mois(2026, 10))).toEqual(avant);
    expect(['2026-10-31', '2026-11-01'].map((j) => moteur('stockOf', d, 'l', j).cmp)).toEqual([32.76, 38.76]);
    // Détachée, elle ne garde rien ; dans un mois ouvert, sa date suffit.
    moteur('rattacherFrais', d, f, '');
    expect([f.approchePour, 'approcheDepuis' in f]).toEqual(['', false]);
    const g = frais('t2', '2026-11-05', 100, '');
    moteur('rattacherFrais', d, g, 'p1');
    expect('approcheDepuis' in g).toBe(false);
  });

  it('une affaire qui porte l\'achat, ses frais et ses ventes ne compte les frais qu\'une fois', () => {
    const affaire = (d: Obj) => { [...d.purchases, ...d.documents].forEach((x: Obj) => { x.projectId = 'a'; }); return moteur('projectMargin', { ...d, projects: [{ id: 'a', name: 'Conteneur 12' }] }, societe, 'a'); };
    // 60 lampes sorties à 38,760 ; les 40 autres sont encore au stock, avec leur part des frais.
    expect(affaire(direct([frais('t1', '2026-11-05', 600, 'p1')]))).toMatchObject({ revenue: 3600, achats: 0, stockSorti: 2325.6, enStock: 3876, enStockReste: 1550.4, margin: 1274.4 });
    // Un achat dont aucun article n'est suivi : rien n'est entré au stock, les frais restent une charge de l'affaire.
    const sans = direct([frais('t1', '2026-11-05', 600, 'p1')]);
    sans.catalog[0].tracked = false;
    expect(affaire(sans)).toMatchObject({ achats: 3876, enStock: 0 });
  });
});

// ── Le filet ─────────────────────────────────────────────────────────────────────────────────────────────────────
function hasard(graine: number) {
  let a = graine >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const entier = (min: number, max: number) => min + Math.floor(r() * (max - min + 1));
  const parmi = <T,>(l: T[]): T => l[entier(0, l.length - 1)] as T;
  return { r, entier, parmi };
}
const jourDe = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10);

function tirage(graine: number) {
  const { r, entier, parmi } = hasard(graine);
  const d = dossier({ catalog: ['x', 'y', 'z'].map((id) => article(id, { initialQty: r() < 0.3 ? entier(5, 40) : 0, initialCost: entier(5, 60), initialDate: jourDe(entier(0, 20)) })).concat([article('n', { tracked: false })]) });
  const devises: [string, number][] = [['USD', 3.1], ['EUR', 3.4], ['DT', 1]];
  const cours = (t: number) => (t === 1 ? 1 : Math.round((t + (r() - 0.5) * 0.2) * 1000) / 1000);
  for (let k = 0; k < entier(1, 4); k++) {
    const id = `p${k}`, [currency, taux] = parmi(devises), t = cours(taux), jour = entier(5, 600);
    const lines = Array.from({ length: entier(1, 3) }, () => ligne(parmi(['x', 'y', 'z', 'x', 'n']), entier(1, 120), entier(100, 9000) / 100, { vatRate: currency === 'DT' ? 19 : 0, deductible: r() > 0.15 }));
    if (r() < 0.6) {
      // Par une ou deux réceptions, avant ou après la facture, au prix et au cours de la commande, parfois avec des manquants.
      const deux = r() < 0.4, suivies = lines.filter((l) => l.itemId !== 'n');
      const recs = (deux ? [0, 1] : [0]).map((n) => reception(`r${k}-${n}`, jourDe(Math.max(0, jour + entier(-40, 60))), suivies.map((l, i) => {
        const part = deux ? (n ? l.qty - Math.floor(l.qty / 2) : Math.floor(l.qty / 2)) : l.qty;
        return { ...ligne(l.itemId, Math.max(0, part - (r() < 0.2 ? 1 : 0)), Math.round(l.unitPrice * (0.9 + r() * 0.2) * 100) / 100), ligneCommande: i };
      }), { orderId: id, currency, exchangeRate: cours(taux) }));
      d.receptions.push(...recs);
      const facture = suivies.map((l, i): Obj => ({ ...l, recue: true, origine: { commande: id, ligne: i } })).concat(r() < 0.3 ? [ligne(parmi(['x', 'y']), entier(1, 20), entier(100, 5000) / 100)] : [], lines.filter((l) => l.itemId === 'n'));
      if (facture.length) d.purchases.push(achat(id, jourDe(jour), facture, { currency, exchangeRate: t, receptions: recs.map((x) => ({ id: x.id })) }));
    } else d.purchases.push(achat(id, jourDe(jour), lines, { currency, exchangeRate: t, fees: r() < 0.2 ? 1 : 0 }));
    if (!d.purchases.some((p: Obj) => p.id === id)) continue;
    for (let f = 0; f < entier(0, 3); f++) {
      const q = frais(`${id}-t${f}`, jourDe(Math.max(0, jour + entier(-30, 150))), entier(500, 200000) / 100, id, { kind: r() < 0.15 ? 'avoir' : 'facture' });
      // Rattachée après la clôture de son mois : elle compte au premier jour alors ouvert.
      if (r() < 0.3) moteur('rattacherFrais', { closedUntil: mois(Number(q.date.slice(0, 4)), Number(q.date.slice(5, 7))).to }, q, id);
      d.purchases.push(q);
    }
    if (r() < 0.2) d.purchases.push(achat(`${id}-av`, jourDe(jour + entier(1, 40)), [ligne(parmi(['x', 'y', 'z']), entier(1, 5), entier(100, 5000) / 100)], { kind: 'avoir', currency, exchangeRate: t }));
  }
  for (let v = 0; v < entier(2, 10); v++) {
    const id = `v${v}`, jour = entier(10, 700), l = ligne(parmi(['x', 'y', 'z']), entier(1, 60), entier(1000, 12000) / 100, { vatRate: 19 });
    d.documents.push(vente(id, jourDe(jour), [l]));
    if (r() < 0.2) d.documents.push(vente(`${id}-a`, jourDe(jour + entier(1, 30)), [{ ...l, qty: entier(1, l.qty) }], { type: 'avoir' }));
  }
  // Deux achats du même jour sont entrés l'un après l'autre.
  d.purchases.forEach((p: Obj, i: number) => { p.createdAt += i * 1000; });
  if (r() < 0.3) d.stockAdjustments.push({ id: 'casse', date: jourDe(entier(30, 600)), itemId: 'x', qty: -entier(1, 5), unitCost: '', source: 'casse', createdAt: 1 });
  return d;
}
// Le dossier tel qu'il était le soir du `jour` : rien de ce qui est daté d'après, ni un rattachement fait depuis.
const auSoirDu = (d: Obj, jour: string): Obj => {
  const avant = (l: Obj[]) => l.filter((x) => x.date <= jour);
  return { ...d, documents: avant(d.documents), receptions: avant(d.receptions), stockAdjustments: avant(d.stockAdjustments), catalog: d.catalog.map((c: Obj) => (c.initialDate > jour ? { ...c, initialQty: 0 } : c)),
    purchases: avant(d.purchases).map((p) => (p.approcheDepuis > jour ? { ...p, approchePour: '', approcheDepuis: undefined } : p)) };
};
// Ce que l'entreprise a payé et qui n'est pas arrivé au 31/12 : à elle, en route, et pas consommé. Chaque pièce y porte sa part des frais d'approche facturés ce
// soir-là (1.390.508), partagés selon la valeur des lignes mises en stock.
const fraisAuSoir = (d: Obj, p: Obj, jour: string) => (d.purchases as Obj[]).filter((f) => f.approchePour === p.id && (f.approcheDepuis || f.date) <= jour && f.date <= jour)
  .reduce((s, f) => s + (f.kind === 'avoir' ? -1 : 1) * (f.lines as Obj[]).reduce((x, l) => x + l.qty * l.unitPrice, 0), 0);
const enMer = (d: Obj, jour: string) => (d.purchases as Obj[]).filter((p) => p.date <= jour && p.receptions).reduce((somme, p) => {
  const recs = (d.receptions as Obj[]).filter((x) => p.receptions.some((y: Obj) => y.id === x.id));
  if (recs.every((x) => x.date <= jour)) return somme;
  return somme + (p.lines as Obj[]).filter((l) => l.recue).reduce((s, l) => {
    const la = recs.filter((x) => x.date <= jour).reduce((q, x) => q + Number(x.lines[l.origine.ligne].qty), 0);
    const enStock = (p.lines as Obj[]).filter((x) => x.destination === 'stock').reduce((x, y) => x + y.qty * y.unitPrice, 0);
    return s + Math.max(0, l.qty - la) * Math.max(0, nombre('toBase', p, l.unitPrice * (l.deductible ? 1 : 1 + l.vatRate / 100), societe) + fraisAuSoir(d, p, jour) * l.unitPrice / enStock);
  }, 0);
}, 0);
// Et ce qui est arrivé sans facture : le livre l'attend au 408 (1.390.470), l'état du stock le dit au comptable.
const sansFacture = (d: Obj, jour: string) => moteur('etatDuStock', d, jour).sansFacture.total as number;

describe('1.390.401 : le filet des importations', () => {
  it('sur 300 dossiers au hasard, le résultat simplifié de l\'année, le livre et l\'état du stock disent le même chiffre', () => {
    let avecReception = 0, avecFrais = 0, enRoute = 0, attendues = 0;
    for (let g = 1; g <= 300; g++) {
      const d = tirage(g);
      const [m0, m1, m2] = [0, enMer(d, '2026-12-31'), enMer(d, '2027-12-31')], [s1, s2] = [sansFacture(d, '2026-12-31'), sansFacture(d, '2027-12-31')];
      ([[2026, m1 - m0, s1], [2027, m2 - m1, s2 - s1]] as [number, number, number][]).forEach(([y, mer, sans]) => {
        const e = moteur('etatDuStock', d, `${y}-12-31`), etat = e.total, r = resultat(d, { from: `${y}-01-01`, to: `${y}-12-31` });
        expect([g, y, etat]).toEqual([g, y, inventaire(d, y)]);
        // (1.390.470) L'état remis au comptable porte ce qui est en mer, refait ici à part, facture par facture.
        expect(Math.abs((e.lignes as Obj[]).filter((l) => l.enRoute).reduce((t, l) => t + l.valeur, 0) - (y === 2026 ? m1 : m2)), `dossier ${g}, ${y} : en mer`).toBeLessThan(0.01);
        // Le livre et le résultat simplifié, au millime, quoi qu'il y ait en mer ou sans facture (1.390.470, constat 156 : ils s'écartaient d'autant).
        expect(r.resultat, `dossier ${g}, ${y} : simplifié, puis livre ; en mer ${mer}, sans facture ${sans}`).toBe(livre(d, y));
        expect(moteur('breakEven', d, societe, { from: `${y}-01-01`, to: `${y}-12-31` }).result, `dossier ${g}, ${y} : « Marges »`).toBe(r.resultat);
        const parMois = Array.from({ length: 12 }, (_, m) => resultat(d, mois(y, m + 1)).resultat as number);
        expect(Math.abs(parMois.reduce((s, x) => s + x, 0) - r.resultat), `dossier ${g}, ${y} : les douze mois`).toBeLessThan(0.01);
      });
      if (d.receptions.length) avecReception++;
      if (d.purchases.some((p: Obj) => p.approchePour)) avecFrais++;
      if (m1) enRoute++;
      if (s1) attendues++;
    }
    // Le tirage a bien joué ce qu'il annonce.
    expect(Math.min(avecReception, avecFrais)).toBeGreaterThan(100);
    expect(Math.min(enRoute, attendues)).toBeGreaterThan(5);
  });

  it('sur 120 dossiers au hasard, aucun mois passé ne change quand une pièce datée d\'après arrive', () => {
    let compares = 0;
    for (let g = 1; g <= 120; g++) {
      const d = tirage(g);
      for (let m = 1; m <= 24; m += 1) {
        const p = mois(2026 + Math.floor((m - 1) / 12), ((m - 1) % 12) + 1), alors = auSoirDu(d, p.to);
        if (!alors.purchases.length && !alors.documents.length) continue;
        const aujourdhui = resultat(d, p), hier = resultat(alors, p);
        expect({ g, mois: p.to, ...aujourdhui }).toEqual({ g, mois: p.to, ...hier });
        expect([g, p.to, moteur('stockTotals', d, p.to).value]).toEqual([g, p.to, moteur('stockTotals', alors).value]);
        compares++;
      }
    }
    expect(compares).toBeGreaterThan(1000);
  });

  it('reçue et facturée le même jour, une marchandise coûte ce que coûte l\'achat saisi directement', () => {
    let compares = 0;
    for (let g = 1; g <= 200; g++) {
      const d = tirage(g);
      d.purchases.filter((p: Obj) => p.receptions).forEach((p: Obj) => {
        // Une seule réception, complète, le jour de la facture.
        d.receptions = d.receptions.filter((x: Obj) => !p.receptions.some((y: Obj) => y.id === x.id));
        const lines = p.lines.filter((l: Obj) => l.recue).map((l: Obj) => ({ ...ligne(l.itemId, l.qty, 1), ligneCommande: l.origine.ligne }));
        d.receptions.push(reception(`${p.id}-r`, p.date, lines, { orderId: p.id, validatedTs: p.createdAt - 1 }));
        p.receptions = [{ id: `${p.id}-r` }];
        compares++;
      });
      const droit = { ...d, receptions: [], purchases: d.purchases.map((p: Obj) => (p.receptions ? { ...p, receptions: undefined, lines: p.lines.map((l: Obj) => moteur('copieLigneAchat', l)) } : p)) };
      for (const jour of ['2026-06-30', '2026-12-31', '2027-12-31']) {
        const lu = (x: Obj) => (moteur('stockTotals', x, jour).rows as Obj[]).map((r) => [r.itemId, r.qty, r.value]);
        expect([g, jour, lu(d)]).toEqual([g, jour, lu(droit)]);
      }
      const an = { from: '2026-01-01', to: '2027-12-31' };
      expect([g, resultat(d, an).resultat]).toEqual([g, resultat(droit, an).resultat]);
    }
    expect(compares).toBeGreaterThan(100);
  });
});
