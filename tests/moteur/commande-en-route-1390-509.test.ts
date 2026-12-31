// (1.390.509 ; docs/commandes-fournisseurs.md, C12) De la commande à l'usine à sa facture en route. La facture arrive avant la marchandise : elle se saisit depuis la commande,
// ligne à ligne (`origine`), ou s'y rattache après coup. Ce qui est facturé ne s'attend plus sur la commande : le conteneur s'annonçait deux fois, et l'article paraissait
// commandé au double. Des cas refaits à la main, puis des tirages au hasard où ce qui est attendu se recompte d'une autre façon, pièce par pièce.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as unknown as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const moteur = (nom: string, ...a: unknown[]): Obj => { const f = C[nom]; if (!f) throw new Error(`core.js n'a pas ${nom}`); return f(...a) as Obj; };
const liste = (nom: string, ...a: unknown[]) => moteur(nom, ...a) as unknown as Obj[];
const societe = { name: 'Lumières du Lac', currency: 'DT', taxRegime: 'reel', stampFee: 0 };
const instant = (d: string) => Date.parse(d);
const article = (id: string, plus: Obj = {}): Obj => ({ id, label: `Article ${id}`, unit: 'pièce', unitPrice: 60, unitCost: 0, vatRate: 19, tracked: true, ...plus });
const voulu = (itemId: string, qty: number, unitPrice: number, plus: Obj = {}): Obj => ({ label: `Article ${itemId}`, description: '', itemId, qty, unit: 'pièce', unitPrice, vatRate: 0, ...plus });
const commande = (id: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, type: 'commandeFournisseur', number: `BCF-${id}`, status: 'envoyée', date: '2026-10-01', dueDate: '2026-12-15', supplierId: 'cn', currency: 'USD', exchangeRate: 3.15, lines, ...plus });
const achat = (id: string, date: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, kind: 'facture', number: `CI-${id}`, date, supplierId: 'cn', currency: 'USD', exchangeRate: 3.15, fees: 0, withholdingRate: 0, createdAt: instant(date), payments: [], lines, ...plus });
const dossier = (plus: Obj): Obj => ({ company: societe, catalog: [article('l'), article('m'), article('moule', { tracked: false })], clients: [], suppliers: [{ id: 'cn', name: 'Shenzhen Light', currency: 'USD' }, { id: 'tr', name: 'Transit Radès' }],
  documents: [], purchases: [], receptions: [], supplierOrders: [], stockAdjustments: [], movements: [], accounts: [], ...plus });
const AUJOURDHUI = '2026-12-20';

// 300 lampes à 4,20 dollars et 120 lustres à 11 dollars.
const seule = (plus: Obj = {}, lignes: Obj[] = [voulu('l', 300, 4.2), voulu('m', 120, 11)]) => dossier({ supplierOrders: [commande('4', lignes)], ...plus });
const cf = (d: Obj, i = 0) => (d.supplierOrders as Obj[])[i] as Obj;
const suivi = (d: Obj, i = 0) => moteur('suiviCommandeFournisseur', d, cf(d, i));
const compte = (d: Obj, i = 0) => (suivi(d, i).lignes as Obj[]).map((x) => [x.facturee, x.recue, x.enRoute, x.reste, x.aProposer]);
const statut = (d: Obj, i = 0) => moteur('statutCommandeFournisseur', d, cf(d, i)) as unknown as string;
const attendu = (d: Obj, item: string) => liste('commandesEnCoursDeLArticle', d, item).map((x) => [x.number, x.reste, x.achat === true]);
// La facture tirée de la commande, telle que l'écran la prépare ; `q` : ce que l'usine facture vraiment.
const facturer = (d: Obj, id: string, date: string, plus: Obj = {}, q?: number[], i = 0) => {
  const lines = liste('lignesAchatDeCommande', d, cf(d, i)).map((l, k) => ({ ...l, qty: q ? q[k] : l.qty })).filter((l) => l.qty > 0), p = achat(id, date, lines, { enRoute: true, attendueLe: '2027-01-12', ...plus });
  d.purchases.push(p);
  return p;
};
const arrive = (d: Obj, id: string, date: string, plus: Obj = {}) => {
  const p = (d.purchases as Obj[]).find((x) => x.id === id);
  d.receptions.push({ ...moteur('arriveeANoter', d, p, { date, ...plus }), id: `arr-${d.receptions.length}`, number: `BR-${d.receptions.length}`, createdAt: instant(date), validatedTs: instant(date) });
};
// La réception de ce que la commande attend encore, validée.
const recevoir = (d: Obj, date: string, i = 0, q?: number[]) => {
  const r = moteur('receptionDeCommande', d, cf(d, i), date);
  d.receptions.push({ ...r, lines: (r.lines as Obj[]).map((l, k) => ({ ...l, qty: q ? q[k] : l.qty })), id: `rec-${d.receptions.length}`, number: `BR-${d.receptions.length}`, status: 'validée', validatedTs: instant(date) });
};
const stock = (d: Obj, item: string) => { const s = moteur('stockOf', d, item); return [s.qty, s.cmp]; };

describe('1.390.509 : de la commande à sa facture en route', () => {
  it('facturée avant d\'arriver, la marchandise ne s\'attend qu\'une fois : sur la facture', () => {
    const d = seule();
    expect([attendu(d, 'l'), compte(d)]).toEqual([[['BCF-4', 300, false]], [[0, 0, 0, 300, 300], [0, 0, 0, 120, 120]]]);
    const p = facturer(d, '88', '2026-11-20');
    // La facture reprend ce que la commande attend, à son prix, et chaque ligne dit d'où elle vient.
    expect(p.lines).toEqual([['l', 300, 4.2, 0], ['m', 120, 11, 1]].map(([itemId, qty, unitPrice, k]) => ({ label: `Article ${itemId}`, qty, unit: 'pièce', unitPrice, vatRate: 0, destination: 'stock', deductible: true, itemId, origine: { commande: '4', ligne: k } })));
    expect([attendu(d, 'l'), attendu(d, 'm')]).toEqual([[['CI-88', 300, true]], [['CI-88', 120, true]]]);
    expect([compte(d), statut(d), suivi(d).enRoute, suivi(d).aProposer]).toEqual([[[300, 0, 300, 0, 0], [120, 0, 120, 0, 0]], 'envoyée', true, false]);
    // Plus rien à recevoir ni à facturer depuis la commande : c'est l'arrivée de la facture qu'on note.
    expect([moteur('receptionDeCommande', d, cf(d), AUJOURDHUI), liste('lignesAchatDeCommande', d, cf(d)), moteur('disponibilite', d, 'l').attendu]).toEqual([null, [], 300]);
    // Un avoir, un acompte, la copie d'une ligne ne facturent rien de la commande ; la facture supprimée la rend.
    d.purchases.push({ ...structuredClone(p), id: 'av', kind: 'avoir' }, { ...structuredClone(p), id: 'ac', kind: 'acompte' }, { ...structuredClone(p), id: 'copie', lines: (p.lines as Obj[]).map((l) => moteur('copieLigneAchat', l)) });
    expect(compte(d)).toEqual([[300, 0, 300, 0, 0], [120, 0, 120, 0, 0]]);
    d.purchases = [];
    expect([attendu(d, 'l'), compte(d)[0]]).toEqual([[['BCF-4', 300, false]], [0, 0, 0, 300, 300]]);
  });

  it('elle arrive en deux fois, et l\'usine n\'en avait facturé qu\'une partie : la commande sait ce qui est là, en route, et encore à venir', () => {
    const d = seule();
    facturer(d, '88', '2026-11-20', {}, [200, 120]);
    expect([compte(d), attendu(d, 'l')]).toEqual([[[200, 0, 200, 100, 100], [120, 0, 120, 0, 0]], [['BCF-4', 100, false], ['CI-88', 200, true]]]);
    arrive(d, '88', '2027-01-12', { quantites: new Map([[0, 150], [1, 120]]) });
    expect([compte(d), statut(d), attendu(d, 'l')]).toEqual([[[200, 150, 50, 100, 100], [120, 120, 0, 0, 0]], 'partielle', [['BCF-4', 100, false], ['CI-88', 50, true]]]);
    // Ce que la facture n'a pas pris arrive par une réception de la commande ; le reste de la facture, par la facture.
    recevoir(d, '2027-01-20');
    expect([compte(d)[0], statut(d)]).toEqual([[200, 250, 50, 0, 0], 'partielle']);
    arrive(d, '88', '2027-02-02');
    expect([compte(d)[0], statut(d), attendu(d, 'l'), stock(d, 'l')[0]]).toEqual([[200, 300, 0, 0, 0], 'reçue', [], 300]);
  });

  it('ce qui ne viendra pas ne s\'attend plus nulle part ; tout perdu, elle ne se dit ni envoyée ni reçue', () => {
    const d = seule();
    facturer(d, '88', '2026-11-20');
    arrive(d, '88', '2027-01-12', { quantites: new Map([[0, 280], [1, 120]]), solde: true });
    // 20 lampes cassées : facturées, jamais arrivées. La commande ne les réclame pas une seconde fois.
    expect([compte(d), statut(d), attendu(d, 'l')]).toEqual([[[300, 280, 0, 0, 0], [120, 120, 0, 0, 0]], 'reçue', []]);
    const perdue = seule(), p = facturer(perdue, '88', '2026-11-20');
    p.soldeLe = '2027-02-01';
    expect([compte(perdue), statut(perdue), attendu(perdue, 'l')]).toEqual([[[300, 0, 0, 0, 0], [120, 0, 0, 0, 0]], 'soldée', []]);
  });

  it('la facture venue avec la marchandise la reçoit aussitôt ; plus que commandé, le surplus se dit', () => {
    const d = seule();
    facturer(d, '88', '2026-11-20', { enRoute: false, attendueLe: '' }, [320, 120]);
    expect([compte(d), suivi(d).lignes[0].enPlus, statut(d), stock(d, 'l')]).toEqual([[[320, 320, 0, 0, 0], [120, 120, 0, 0, 0]], 20, 'reçue', [320, 13.23]]);
  });

  it('arrivée, elle entre au prix de sa facture et du transport, comme si aucune commande ne l\'avait précédée', () => {
    const d = seule();
    facturer(d, '88', '2026-11-20');
    d.purchases.push(achat('t', '2026-12-10', [{ label: 'Transport', qty: 1, unitPrice: 812.7, vatRate: 0, destination: 'charge', deductible: true }], { supplierId: 'tr', currency: 'DT', exchangeRate: 1, approchePour: '88' }));
    const sansCommande = structuredClone(d) as Obj;
    (sansCommande.purchases as Obj[]).forEach((p) => (p.lines as Obj[]).forEach((l) => { delete l.origine; }));
    [d, sansCommande].forEach((x) => arrive(x, '88', '2027-01-12'));
    // 812,700 dinars pour 2 580 dollars de marchandise à 3,15, soit 8 127 dinars : 10 %. La lampe à 13,230 revient à 14,553 ; le lustre à 34,650, à 38,115.
    expect([stock(d, 'l'), stock(d, 'm')]).toEqual([[300, 14.553], [120, 38.115]]);
    expect([stock(sansCommande, 'l'), stock(sansCommande, 'm')]).toEqual([[300, 14.553], [120, 38.115]]);
  });

  it('une ligne hors stock (le moule de l\'usine) suit le sort de sa facture', () => {
    const d = seule({}, [voulu('l', 300, 4.2), voulu('moule', 1, 500)]);
    facturer(d, '88', '2026-11-20');
    expect(compte(d)).toEqual([[300, 0, 300, 0, 0], [1, 0, 1, 0, 0]]);
    arrive(d, '88', '2027-01-12');
    expect([compte(d), statut(d)]).toEqual([[[300, 300, 0, 0, 0], [1, 1, 0, 0, 0]], 'reçue']);
    // Rien de suivi sur la facture : personne ne notera d'arrivée, la commande est reçue avec elle.
    const service = seule({}, [voulu('moule', 1, 500)]);
    facturer(service, '89', '2026-11-20');
    expect([compte(service), statut(service)]).toEqual([[[1, 1, 0, 0, 0]], 'reçue']);
  });

  it('le reste à recevoir se compte dans la devise de la commande ; ce qui est facturé ne s\'engage plus, mais s\'attend toujours', () => {
    const d = seule(), reste = (avec = false) => moteur('resteARecevoirHT', d, cf(d), societe, avec) as unknown as number, engage = () => moteur('montantResteCommandeFournisseur', d, cf(d), societe) as unknown as number;
    expect([reste(), reste(true), engage()]).toEqual([2580, 2580, 8127]);
    facturer(d, '88', '2026-11-20', {}, [200, 120]);
    expect([reste(), reste(true), engage()]).toEqual([420, 2580, 1323]);
    arrive(d, '88', '2027-01-12');
    expect([reste(), reste(true)]).toEqual([420, 420]);
  });

  it('« À faire » : une commande dont tout est en route n\'est pas en retard, sa facture le dira ; s\'il en manque une part, si', () => {
    const d = seule(), retard = () => liste('commandesFournisseurEnRetard', d, AUJOURDHUI).map((o) => o.id);
    expect(retard()).toEqual(['4']);
    facturer(d, '88', '2026-11-20');
    expect(retard()).toEqual([]);
    d.purchases[0].lines[0].qty = 200;
    expect(retard()).toEqual(['4']);
    // Une partie est arrivée, le reste est en route : toujours rien à relancer.
    d.purchases[0].lines[0].qty = 300;
    arrive(d, '88', '2026-12-18', { quantites: new Map([[0, 100], [1, 120]]) });
    expect([statut(d), retard()]).toEqual(['partielle', []]);
  });

  it('le délai de l\'usine se mesure à l\'arrivée du conteneur, pas à la facture', () => {
    const d = dossier({ supplierOrders: [['a', '2026-01-05', '2026-02-24'], ['b', '2026-03-02', '2026-04-23'], ['c', '2026-05-04', '2026-06-20']].map(([id, date]) => commande(String(id), [voulu('l', 100, 4)], { date })) });
    ['2026-02-24', '2026-04-23'].forEach((jour, i) => { facturer(d, `f${i}`, cf(d, i).date, {}, undefined, i); arrive(d, `f${i}`, jour); });
    facturer(d, 'f2', '2026-05-04', {}, undefined, 2);
    expect(moteur('delaiFournisseur', d, 'cn')).toBeNull(); // la troisième est encore en mer : rien à mesurer
    arrive(d, 'f2', '2026-06-20');
    // 50, 52 et 47 jours.
    expect(moteur('delaiFournisseur', d, 'cn')).toEqual({ jours: 50, sur: 3 });
  });

  it('une facture importée sans passer par sa commande la retrouve : le même article d\'abord, la plus ressemblante en tête', () => {
    const d = dossier({ supplierOrders: [commande('1', [voulu('m', 40, 11)], { date: '2026-09-01' }), commande('2', [voulu('l', 300, 4.2), voulu('m', 120, 11), { label: 'Notice en français', qty: 400, unit: 'pièce', unitPrice: 0.05, vatRate: 0 }]),
      commande('3', [voulu('l', 50, 4)], { date: '2026-12-01' }), commande('4', [voulu('l', 50, 4)], { status: 'demande', number: 'DP-4' }), commande('5', [voulu('l', 50, 4)], { status: 'soldée' }), commande('6', [voulu('l', 50, 4)], { supplierId: 'tr' })] });
    const p = achat('90', '2026-11-20', [voulu('l', 180, 4.2), voulu('l', 140, 4.2), voulu('m', 100, 11), { label: 'notice en français ', qty: 400, unitPrice: 0.05, vatRate: 0, destination: 'charge' }, voulu('moule', 1, 500)].map((l) => ({ destination: 'stock', ...l })));
    const trouvees = liste('aRattacherACetAchat', d, p);
    // Ni celle d'après la facture, ni une demande de prix, ni une soldée, ni celle d'un autre fournisseur.
    expect(trouvees.map((x) => [x.number, [...x.rangs]])).toEqual([['BCF-2', [[0, 0], [1, 0], [2, 1], [3, 2]]], ['BCF-1', [[2, 0]]]]);
    moteur('rattacherACetAchat', p, trouvees[0]);
    d.purchases.push(p);
    expect((p.lines as Obj[]).map((l) => l.origine || null)).toEqual([{ commande: '2', ligne: 0 }, { commande: '2', ligne: 0 }, { commande: '2', ligne: 1 }, { commande: '2', ligne: 2 }, null]);
    expect([compte(d, 1), moteur('commandesDeLAchat', d, p), liste('aRattacherACetAchat', d, p)]).toEqual([[[320, 320, 0, 0, 0], [100, 100, 0, 20, 20], [400, 400, 0, 0, 0]], ['2'], []]);
    // La commande, elle, cherche sa facture : aucune autre, tant que celle-ci est la sienne.
    const possibles = () => liste('facturesPossibles', d, cf(d, 1)).map((x) => [x.achat.number, x.number, x.rangs.size]);
    expect(possibles()).toEqual([]);
    moteur('detacherDeSaCommande', p);
    expect([compte(d, 1)[0], (p.lines as Obj[]).some((l) => 'origine' in l || 'recue' in l)]).toEqual([[0, 0, 0, 300, 300], false]);
    d.purchases.push(achat('70', '2026-09-20', [{ ...voulu('l', 5, 4), destination: 'stock' }]), achat('95', '2026-12-02', [{ ...voulu('m', 5, 11), destination: 'stock' }]), achat('96', '2026-12-03', [{ ...voulu('m', 5, 11), destination: 'stock' }], { supplierId: 'tr' }));
    // Ni celle d'avant la commande, ni celle d'un autre ; la plus ressemblante d'abord.
    expect(possibles()).toEqual([['CI-90', 'BCF-2', 4], ['CI-95', 'BCF-2', 1]]);
  });

  it('un article commandé sur deux lignes : la facture remplit la première, puis la seconde', () => {
    const d = seule({}, [voulu('l', 100, 4.2), voulu('l', 50, 4)]);
    const p = achat('90', '2026-11-20', [100, 30, 40].map((q) => ({ ...voulu('l', q, 4.2), destination: 'stock' })));
    expect(liste('aRattacherACetAchat', d, p).map((x) => [...x.rangs])[0]).toEqual([[0, 0], [1, 1], [2, 1]]);
  });

  it('la marchandise déjà reçue n\'entre pas une seconde fois en stock avec la facture importée ensuite', () => {
    const d = seule();
    recevoir(d, '2026-11-10', 0, [290, 120]);
    const p = achat('90', '2026-11-20', [voulu('l', 300, 4.3), voulu('m', 120, 11)].map((l) => ({ ...l, destination: 'stock' })), { enRoute: false });
    d.purchases.push(p);
    expect(stock(d, 'l')[0]).toBe(590); // 290 par la réception, 300 par la facture : le défaut
    const x = liste('aRattacherACetAchat', d, p)[0] as Obj;
    expect([x.number, (x.receptions as Obj[]).map((r) => r.number), [...x.rangs]]).toEqual(['BCF-4', ['BR-0'], [[0, 0], [1, 1]]]);
    moteur('rattacherACetAchat', p, x);
    expect([stock(d, 'l'), stock(d, 'm')[0], p.receptions, liste('receptionsAFacturer', d)]).toEqual([[290, 13.545], 120, [{ id: 'rec-0', number: 'BR-0' }], []]);
    // Reçue une fois, facturée une fois : dix lampes manquent encore, que la commande attend toujours.
    expect(compte(d)).toEqual([[0, 290, 0, 10, 10], [0, 120, 0, 0, 0]]);
    // Les écarts se disent comme pour une facture saisie depuis la réception.
    expect(liste('ecartsAchatReceptions', d, p)).toEqual([{ label: 'Article l', unit: 'pièce', genre: 'quantite', recu: 290, facture: 300 }, { label: 'Article l', unit: 'pièce', genre: 'prix', commande: 4.2, facture: 4.3 }]);
    expect(moteur('commandesDeLAchat', d, p)).toEqual(['4']);
    // Une arrivée déjà notée sur la facture dit d'où vient sa marchandise : la réception de la commande ne s'y ajoute pas.
    const notee = seule();
    recevoir(notee, '2026-11-10');
    const q = achat('90', '2026-11-20', [{ ...voulu('l', 300, 4.2), destination: 'stock' }], { enRoute: true });
    notee.purchases.push(q);
    expect(liste('aRattacherACetAchat', notee, q)).toHaveLength(1);
    arrive(notee, '90', '2027-01-12');
    expect(liste('aRattacherACetAchat', notee, q)).toEqual([]);
  });

  it('un achat sans fournisseur, un ticket, un avoir, une facture déjà rattachée : rien à proposer', () => {
    const d = seule(), lignes = [{ ...voulu('l', 300, 4.2), destination: 'stock' }];
    const n = (plus: Obj) => liste('aRattacherACetAchat', d, achat('90', '2026-11-20', lignes.map((l) => ({ ...l })), plus)).length;
    expect([n({}), n({ supplierId: '' }), n({ kind: 'depense' }), n({ kind: 'avoir' }), n({ kind: 'acompte' }), n({ receptions: [{ id: 'x' }] }), n({ lines: [{ ...lignes[0], recue: true }] })]).toEqual([1, 0, 0, 0, 0, 0, 0]);
  });

  it('les écarts avec la commande : facturé plus que commandé, toutes ses factures comptées, ou à un autre prix ; en envoyer une partie n\'en est pas un', () => {
    const d = seule(), ecarts = (p: Obj) => liste('ecartsAvecLaCommande', d, p).map((e) => [e.label, e.genre, e.genre === 'prix' ? e.commande : e.recu, e.facture]);
    const p = facturer(d, '88', '2026-11-20', {}, [200, 120]);
    expect(ecarts(p)).toEqual([]);
    const q = facturer(d, '89', '2026-12-02', {}, [130]);
    q.lines[0].unitPrice = 4.35;
    // 200 et 130 pour 300 commandées ; 4,35 au lieu de 4,20.
    expect(ecarts(q)).toEqual([['Article l', 'quantite', 300, 330], ['Article l', 'prix', 4.2, 4.35]]);
    // La facture se relit pendant la saisie : celle de l'écran compte, pas celle qui est rangée.
    expect(ecarts({ ...q, lines: [{ ...q.lines[0], qty: 100, unitPrice: 4.2 }] })).toEqual([]);
    // Dans une autre devise, un prix ne se compare pas.
    expect(ecarts({ ...q, currency: 'EUR' })).toEqual([['Article l', 'quantite', 300, 330]]);
  });

  // Un tirage toujours le même (mulberry32).
  const hasard = (graine: number) => { let a = graine; const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return { r, entier: (min: number, max: number) => min + Math.floor(r() * (max - min + 1)) }; };
  it('sur 300 dossiers au hasard : ce qui est attendu de chaque article, recompté pièce par pièce, est ce que l\'écran annonce ; rien ne s\'attend deux fois, rien n\'entre deux fois', () => {
    let enRoute = 0, partielles = 0, recues = 0;
    for (let g = 1; g <= 300; g++) {
      const { r, entier } = hasard(g), d = dossier({}), prises = new Map<string, number>(), parReception = new Map<string, number>(), entres: Record<string, number> = { l: 0, m: 0 }, restes: Record<string, number> = { l: 0, m: 0 };
      const plus = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) || 0) + n), ajoute = (o: Record<string, number>, k: string, n: number) => { o[k] = (o[k] || 0) + n; };
      for (let k = 0; k < entier(1, 4); k++) d.supplierOrders.push(commande(`${k}`, Array.from({ length: entier(1, 3) }, () => voulu(r() < 0.5 ? 'l' : 'm', entier(1, 60), entier(100, 900) / 100))));
      for (let n = 0; n < entier(1, 7); n++) {
        const k = entier(0, d.supplierOrders.length - 1), o = cf(d, k), a = r();
        if (a < 0.45) {
          // Une facture de ce qui reste, en tout ou partie, parfois un peu plus ; en route deux fois sur trois.
          const reste = liste('lignesAchatDeCommande', d, o);
          if (!reste.length) continue;
          const p = facturer(d, `${n}`, '2026-11-20', r() < 0.66 ? {} : { enRoute: false }, reste.map((l) => (r() < 0.5 ? l.qty : entier(0, l.qty + 3))), k);
          (p.lines as Obj[]).forEach((l) => { plus(prises, `${o.id}/${l.origine.ligne}`, l.qty); if (!p.enRoute) ajoute(entres, l.itemId, l.qty); });
        } else if (a < 0.7) {
          const p = (d.purchases as Obj[]).filter((x) => x.enRoute)[0], e = p && moteur('arriveeDeLAchat', d, p);
          if (!p || !e || !e.reste) continue;
          const q = new Map((e.lignes as Obj[]).map((x) => [x.i, r() < 0.6 ? x.reste : Math.floor(x.reste * r())]));
          if (![...q.values()].some((x) => x > 0)) continue;
          arrive(d, p.id, '2027-01-12', { quantites: q });
          (e.lignes as Obj[]).forEach((x) => { ajoute(entres, x.itemId, q.get(x.i) || 0); });
        } else {
          const e = moteur('receptionDeCommande', d, o, '2026-12-01');
          if (!e) continue;
          const q = (e.lines as Obj[]).map((l) => entier(0, l.qty));
          recevoir(d, '2026-12-01', k, q);
          (e.lines as Obj[]).forEach((l, i) => { plus(parReception, `${o.id}/${l.ligneCommande}`, q[i] as number); ajoute(entres, l.itemId, q[i] as number); });
        }
      }
      // D'un autre côté : ce qu'aucune facture ni aucune réception n'a pris, et ce qui manque à chaque facture en route.
      (d.supplierOrders as Obj[]).forEach((o) => (o.lines as Obj[]).forEach((l, i) => { ajoute(restes, l.itemId, Math.max(0, l.qty - (prises.get(`${o.id}/${i}`) || 0) - (parReception.get(`${o.id}/${i}`) || 0))); }));
      const factures: Record<string, number> = { l: 0, m: 0 }, parBons: Record<string, number> = { l: 0, m: 0 }, de = (o: Record<string, number>, k: string) => o[k] || 0;
      (d.purchases as Obj[]).forEach((p) => (p.lines as Obj[]).forEach((l) => ajoute(factures, l.itemId, l.qty)));
      parReception.forEach((q, k) => { const [id, i] = k.split('/'), o = (d.supplierOrders as Obj[]).find((x) => x.id === id) as Obj; ajoute(parBons, o.lines[Number(i)].itemId, q); });
      for (const it of ['l', 'm']) {
        const annonce = liste('commandesEnCoursDeLArticle', d, it).reduce((s, x) => s + x.reste, 0);
        // En route : tout ce qui est facturé, moins ce qui en est entré (le stock, sans les réceptions des commandes).
        expect([g, it, annonce, stock(d, it)[0]]).toEqual([g, it, de(restes, it) + de(factures, it) - (de(entres, it) - de(parBons, it)), entres[it]]);
      }
      (d.supplierOrders as Obj[]).forEach((o, i) => {
        const s = suivi(d, i), st = statut(d, i), lignes = s.lignes as Obj[];
        lignes.forEach((x) => expect([g, x.recue >= 0, x.enRoute >= 0, x.reste >= 0, x.facturee - x.enRoute + x.parReception]).toEqual([g, true, true, true, x.recue]));
        expect([g, o.id, st]).toEqual([g, o.id, lignes.every((x) => !x.reste && !x.enRoute) ? 'reçue' : lignes.some((x) => x.recue) ? 'partielle' : 'envoyée']);
        if (s.enRoute) enRoute++; if (st === 'partielle') partielles++; if (st === 'reçue') recues++;
      });
    }
    expect(Math.min(enRoute, partielles, recues)).toBeGreaterThan(50);
  });
});
