// « Revenir sur un import » (1.390.500 ; docs/revenir-sur-un-import.md) : ce qui est entré d'un coup se retrouve, se retire, et revient. Ce que ce fichier tient :
//   - un import déjà fait se retrouve à l'heure où ses fiches sont nées, sans qu'il ait laissé de trace ; ce qu'on tape une fiche après l'autre n'en est pas un ;
//   - ce qui sert ailleurs reste, où que ce soit dans le dossier, et la raison le nomme ; un achat réglé, d'un mois clôturé ou validé par le cabinet reste, et garde ses articles ;
//   - retirer laisse la marque pour les autres postes ; « Annuler » remet chaque fiche à sa place, et retire la marque.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const I = ecranDeLaPlateforme('defaire-import.js') as Obj;
const LA = Date.UTC(2026, 11, 29, 12, 42, 10), T = LA + 86_400_000;
// L'identifiant que le moteur aurait donné à cet instant.
let n = 0;
const uid = (ms: number) => ms.toString(36) + (n += 1).toString(36).padStart(6, 'z');
const article = (ms: number, label: string, plus: Obj = {}): Obj => ({ id: uid(ms), label, unitPrice: 10, vatRate: 19, unit: 'u', ...plus });
const ligne = (a: Obj, plus: Obj = {}): Obj => ({ label: a.label, itemId: a.id, qty: 2, unitPrice: 5, vatRate: 19, destination: 'charge', ...plus });
const dossier = (plus: Obj = {}): Obj => ({ clients: [], documents: [], suppliers: [], catalog: [], purchases: [], ventesAvant: [], achatsAvant: [], employees: [], accounts: [], deleted: [], ...plus });
const o = { maintenant: T };
const dit = (R: Obj[]) => R.map((r) => I.compter(r.fiches));
const noms = (l: Obj[]) => l.map((f) => f.objet.label || f.objet.name || f.objet.number);
const fiches = (d: Obj, liste: string): Obj[] => d[liste].map((x: Obj) => ({ liste, id: x.id, objet: x }));

describe('revenir sur un import : le calcul (1.390.500)', () => {
  it('un import déjà fait se retrouve à l\'heure où ses fiches sont nées, le plus récent d\'abord', () => {
    // Deux cent quarante-huit articles en une seconde et demie ; trois clients la veille ; deux articles tapés à la main, une minute l'un de l'autre.
    const articles = Array.from({ length: 248 }, (_, i) => article(LA + i * 6, `Article ${i + 1}`));
    const clients = [0, 1, 2].map((i) => ({ id: uid(LA - 90_000_000 + i), name: `Client ${i + 1}` }));
    const d = dossier({ catalog: [article(LA - 3_600_000, 'Tapé un'), article(LA - 3_540_000, 'Tapé deux'), ...articles], clients });
    const R = I.entrees(d, o);
    expect(dit(R)).toEqual(['248 articles', '3 clients']);
    expect([R[0].le, I.ne(articles[0]?.id, T), I.quand(LA, T)]).toEqual([LA, LA, `hier à ${new Date(LA).toTimeString().slice(0, 5)}`]);
    // Ce que la personne n'écrit pas ne s'offre pas.
    expect(dit(I.entrees(d, { ...o, peut: (l: string) => l !== 'catalog' }))).toEqual(['3 clients']);
  });

  it('deux fiches ensemble, un exemple de l\'assistant, un identifiant d\'ailleurs, l\'exemple rempli : rien à reprendre', () => {
    const trois = [0, 1, 2].map((i) => article(LA + i, `A${i}`));
    expect(I.entrees(dossier({ catalog: trois.slice(0, 2) }), o)).toEqual([]);
    expect(I.entrees(dossier({ catalog: trois.map((a) => ({ ...a, fromSetup: true })) }), o)).toEqual([]);
    expect(I.entrees(dossier({ catalog: ['art-1', 'art-2', 'art-3'].map((id) => ({ id, label: id })) }), o)).toEqual([]);
    expect(I.entrees(dossier({ catalog: trois, demo: true }), o)).toEqual([]);
    expect(dit(I.entrees(dossier({ catalog: trois }), o))).toEqual(['3 articles']);
    // Une date impossible (l'an 2059) n'est pas une heure de naissance.
    expect(I.ne('zzzzzzzzabcdef', T)).toBe(0);
  });

  it('un achat de vingt lignes et plus se propose seul, pendant deux mois', () => {
    const achat = (id: string, lignes: number, createdAt: number): Obj => ({ id, kind: 'facture', number: id.toUpperCase(), date: '2026-12-29', createdAt, lines: Array.from({ length: lignes }, (_, i) => ({ label: `L${i}`, qty: 1, unitPrice: 1 })), payments: [] });
    const d = dossier({ purchases: [achat('p1', 254, LA), achat('p2', 19, LA), achat('p3', 20, T - 59 * 86_400_000), achat('p4', 80, T - 61 * 86_400_000)] });
    expect(I.entrees(d, o).map((r: Obj) => r.fiches[0].id)).toEqual(['p1', 'p3']);
  });

  it('ce qui sert ailleurs reste, où que ce soit dans le dossier, et la raison dit où', () => {
    const [vendu, nomme, commande, compte, coffret, libre] = ['Vendu', 'Nommé', 'Commandé', 'Compté', 'En coffret', 'Libre'].map((l, i) => article(LA + i, l)) as [Obj, Obj, Obj, Obj, Obj, Obj];
    const autre = article(LA - 9_000_000, 'Coffret cadeau', { composants: [{ itemId: coffret.id, qty: 2 }] });
    const d = dossier({ catalog: [autre, vendu, nomme, commande, compte, coffret, libre],
      documents: [{ id: 'd1', type: 'facture', number: 'FAC-2026-012', lines: [ligne(vendu)] }, { id: 'd2', type: 'devis', lines: [{ label: '  nommé ', qty: 1 }] }],
      supplierOrders: [{ id: 'cf1', lines: [ligne(commande)] }], stockAdjustments: [{ id: 'aj1', itemId: compte.id, qty: 3 }] });
    const plan = I.prevoir(d, fiches(d, 'catalog').slice(1), o);
    expect(noms(plan.partent)).toEqual(['Libre']);
    expect(plan.restent.map((f: Obj) => [f.objet.label, f.raison])).toEqual([['Vendu', 'sur FAC-2026-012'], ['Nommé', 'sur une pièce en brouillon'], ['Commandé', 'sur une commande à un fournisseur'],
      ['Compté', 'son stock a été compté ou corrigé'], ['En coffret', 'dans « Coffret cadeau »']]);
    // Une marque de suppression, ou une version écartée d'un conflit, ne retient personne ; une liste que ce fichier ne connaît pas, si ; un réglage rangé par identifiant aussi.
    const e = dossier({ catalog: [vendu, libre, commande], deleted: [{ id: libre.id, kind: 'catalog' }], conflictArchive: [{ id: 'v1', kind: 'documents', contenu: { lines: [ligne(libre)] } }], demain: [{ id: 'x', lie: vendu.id }], reglages: { epingles: { [commande.id]: true } } });
    expect(I.prevoir(e, fiches(e, 'catalog'), o).restent.map((f: Obj) => [f.objet.label, f.raison])).toEqual([['Vendu', 'ailleurs dans ton dossier'], ['Commandé', 'ailleurs dans ton dossier']]);
  });

  it('un achat et ses articles partent ensemble ; réglé, d\'un mois clôturé ou validé, il reste et garde ses articles', () => {
    const arts = [0, 1, 2].map((i) => article(LA + i, `Lanterne ${i}`)), four = { id: 'f1', name: 'Yiwu Trade' };
    const achat = (plus: Obj = {}): Obj => ({ id: 'p1', kind: 'facture', supplierId: 'f1', number: 'YT-88', date: '2026-12-20', createdAt: LA, lines: arts.map((a) => ligne(a)), payments: [], ...plus });
    const prevoir = (p: Obj, plus: Obj = {}, regles: Obj = o) => { const d = dossier({ catalog: arts, suppliers: [four], purchases: [p], ...plus }); return I.prevoir(d, [...fiches(d, 'purchases').slice(0, 1), ...fiches(d, 'catalog')], regles); };
    expect(I.compter(prevoir(achat()).partent)).toBe('1 achat et 3 articles');
    const raisons = (x: Obj) => [I.compter(x.partent), x.restent.map((f: Obj) => f.raison)];
    const retenus = (r: string) => ['', [r, 'sur l\'achat YT-88', 'sur l\'achat YT-88', 'sur l\'achat YT-88']];
    expect(raisons(prevoir(achat({ payments: [{ id: uid(LA + 5_000_000), amount: 10 }] })))).toEqual(retenus('un règlement y est noté'));
    expect(raisons(prevoir(achat({ payments: [1, 2].map((i) => ({ id: uid(LA + i * 5_000_000), amount: 10 })) })))).toEqual(retenus('des règlements y sont notés'));
    expect(raisons(prevoir(achat(), { closedUntil: '2026-12-31' }))).toEqual(retenus('son mois est clôturé'));
    expect(raisons(prevoir(achat(), {}, { ...o, validee: (j: string) => j <= '2026-12-20' }))).toEqual(retenus('ton cabinet a validé son mois'));
    // Une facture de transport s'y rattache : elle le retient, et le dit.
    expect(raisons(prevoir(achat(), { purchases: [achat(), { id: 'p2', kind: 'depense', number: 'TR-12', date: '2026-12-21', approchePour: 'p1', lines: [], payments: [] }] }))).toEqual(retenus('la dépense TR-12 y est rattachée'));
  });

  it('un règlement entré avec la pièce part avec elle, sauf pointé au relevé ou parti en virement', () => {
    const reste = (r: Obj) => { const d = dossier({ purchases: [{ id: uid(LA), kind: 'facture', number: 'A1', date: '2026-12-20', lines: [], payments: [{ id: uid(LA + 3), amount: 10, ...r }] }] }); return I.prevoir(d, fiches(d, 'purchases'), o).restent.length; };
    expect([reste({}), reste({ reconciled: true }), reste({ ordre: { id: 'v1' } })]).toEqual([0, 1, 1]);
  });

  it('le stock de départ d\'un mois clôturé retient l\'article ; après la clôture, non', () => {
    const d = dossier({ closedUntil: '2026-11-30', catalog: [article(LA, 'Compté', { tracked: true, initialQty: 12, initialDate: '2026-11-30' }), article(LA, 'Après', { tracked: true, initialQty: 12, initialDate: '2026-12-01' }), article(LA, 'Zéro', { initialQty: 0, initialDate: '2026-11-30' })] });
    const plan = I.prevoir(d, fiches(d, 'catalog'), o);
    expect([noms(plan.partent), plan.restent.map((f: Obj) => f.raison)]).toEqual([['Après', 'Zéro'], ['son stock de départ est dans un mois clôturé']]);
  });

  it('l\'achat qui retient des articles se nomme, sauf s\'il ne peut pas partir', () => {
    const arts = [0, 1, 2, 3].map((i) => article(LA + i, `Plateau ${i}`));
    const d = dossier({ catalog: arts, purchases: [{ id: 'p1', kind: 'facture', number: 'YT-88', date: '2026-12-20', lines: arts.slice(0, 3).map((a) => ligne(a)), payments: [] }, { id: 'p2', kind: 'facture', number: 'YT-90', date: '2026-12-21', lines: arts.slice(2, 3).map((a) => ligne(a)), payments: [] }],
      documents: [{ id: 'd1', type: 'facture', number: 'F1', lines: [ligne(arts[3] as Obj)] }] });
    const qui = (x: Obj) => I.quiRetient(x, I.prevoir(x, fiches(x, 'catalog'), o), o).map((q: Obj) => [q.achat.number, noms(q.fiches)]);
    expect(qui(d)).toEqual([['YT-88', ['Plateau 0', 'Plateau 1', 'Plateau 2']], ['YT-90', ['Plateau 2']]]);
    d.purchases[0].payments = [{ id: 'r1', amount: 1 }];
    expect(qui(d)).toEqual([]);
  });

  it('avec un achat part ce que son import a créé, et rien d\'autre', () => {
    const arts = [0, 1, 2].map((i) => article(LA + i, `Miroir ${i}`)), four = { id: uid(LA + 4), name: 'Yiwu Trade' };
    const p: Obj = { id: 'p1', kind: 'facture', supplierId: four.id, number: 'YT-88', date: '2026-12-20', lines: [ligne(arts[0] as Obj), ligne(arts[1] as Obj), { label: 'miroir 2', qty: 1, unitPrice: 5 }], payments: [] };
    const avec = (plus: Obj = {}, q = p) => I.avecLui(dossier({ catalog: arts, suppliers: [four], purchases: [q], ...plus }), q, o).map((r: Obj) => I.compter(r.fiches));
    expect(avec()).toEqual(['3 articles et 1 fournisseur']);
    // Un article de plus dans le même import, étranger à cette facture : l'import du catalogue n'est pas le sien.
    expect(avec({ catalog: [...arts, article(LA + 9, 'Étranger')] })).toEqual([]);
    // Réglé, il ne se supprime pas ; vendus, ses articles restent : rien à emporter.
    expect(avec({}, { ...p, payments: [{ id: 'r1', amount: 1 }] })).toEqual([]);
    expect(avec({ suppliers: [four, { id: 'x', lie: four.id }], documents: [{ id: 'd1', number: 'F1', lines: arts.map((a) => ligne(a)) }] })).toEqual([]);
  });

  it('retirer laisse la marque pour les autres postes ; « Annuler » remet chacun à sa place et retire la marque', () => {
    const [un, deux, trois, quatre] = ['Un', 'Deux', 'Trois', 'Quatre'].map((l, i) => article(LA + i, l)) as [Obj, Obj, Obj, Obj];
    const d = dossier({ catalog: [un, deux, trois, quatre], purchases: [{ id: 'p1', kind: 'facture', number: 'YT-88', date: '2026-12-20', lines: [], payments: [] }], deleted: [{ id: 'vieux', kind: 'clients' }] });
    const partent = [...fiches(d, 'purchases'), ...fiches(d, 'catalog').filter((f) => f.id !== un.id && f.id !== trois.id)];
    const remettre = I.retirer(d, partent);
    expect([noms(fiches(d, 'catalog')), d.purchases.length, d.deleted.map((m: Obj) => [m.kind, m.label])]).toEqual([['Un', 'Trois'], 0, [['clients', undefined], ['purchases', 'L\'achat YT-88'], ['catalog', 'Deux'], ['catalog', 'Quatre']]]);
    // Un article est entré entre-temps : il garde sa place, et rien ne double.
    d.catalog.push(article(LA + 99_000, 'Neuf'));
    remettre(d); remettre(d);
    expect([noms(fiches(d, 'catalog')), d.purchases.length, d.deleted.map((m: Obj) => m.id)]).toEqual([['Un', 'Deux', 'Trois', 'Quatre', 'Neuf'], 1, ['vieux']]);
  });

  it('les mots suivent ce qu\'on compte, et le métier', () => {
    const f = (liste: string, k: number) => Array.from({ length: k }, () => ({ liste, id: 'x', objet: {} })), presta = { catalog: ['prestation', 'prestations'], feminin: true };
    expect(I.compter([...f('catalog', 1248), ...f('purchases', 1), ...f('clients', 2)])).toBe('1 achat, 1 248 articles et 2 clients');
    expect([I.compter(f('catalog', 3), presta), I.accord(f('catalog', 3), presta), I.accord(f('catalog', 3)), I.accord(f('ventesAvant', 1)), I.accord([...f('catalog', 3), ...f('purchases', 1)], presta)]).toEqual(['3 prestations', 'es', 's', 'e', 's']);
    expect([I.quand(T, T).slice(0, 13), I.quand(T - 3 * 86_400_000, T).slice(0, 15)]).toEqual(['aujourd\'hui à', 'le 27/12/2026 à']);
  });
});
