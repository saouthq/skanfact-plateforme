// (1.390.508, manque n° 4 des vidéos ; docs/achats.md) La facture de l'usine arrive des semaines avant le conteneur. Dite « pas encore arrivée », elle n'entre rien en stock ;
// « Elle est arrivée » fait l'entrée au jour dit, au prix de la facture, ses frais compris. La charge, la TVA et la dette restent à la date de la facture. Des cas refaits à
// la main, puis des tirages au hasard : ce qui est en route, le livre, le résultat et l'état du stock disent le même chiffre, et tout arrivé, plus rien ne distingue la
// facture d'un achat reçu d'emblée.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as unknown as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const moteur = (nom: string, ...a: unknown[]): Obj => { const f = C[nom]; if (!f) throw new Error(`core.js n'a pas ${nom}`); return f(...a) as Obj; };
const societe = { name: 'Lumières du Lac', currency: 'DT', taxRegime: 'reel', stampFee: 0 };
const instant = (d: string) => Date.parse(d);
const article = (id: string, plus: Obj = {}): Obj => ({ id, label: `Article ${id}`, unit: 'pièce', unitPrice: 60, unitCost: 0, vatRate: 19, tracked: true, ...plus });
const ligne = (itemId: string, qty: number, unitPrice: number, plus: Obj = {}): Obj => ({ label: `Article ${itemId}`, itemId, qty, unitPrice, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const achat = (id: string, date: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, kind: 'facture', number: `LX-${id}`, date, supplierId: 'cn', currency: 'USD', exchangeRate: 3.15, fees: 0, withholdingRate: 0,
  createdAt: instant(date), payments: [], lines, ...plus });
const frais = (id: string, date: string, montant: number, achatId: string): Obj => achat(id, date, [{ label: 'Transport', qty: 1, unitPrice: montant, vatRate: 0, destination: 'charge', deductible: true }],
  { supplierId: 'tr', currency: 'DT', exchangeRate: 1, approchePour: achatId });
const vente = (id: string, date: string, lines: Obj[]): Obj => ({ id, type: 'facture', status: 'envoyée', number: `V-${id}`, date, clientId: 'c', currency: 'DT', exchangeRate: 1, stampFee: 0, createdAt: instant(date), issuedTs: instant(date), lines, payments: [] });
const dossier = (plus: Obj): Obj => ({ company: societe, catalog: [article('l'), article('m')], clients: [{ id: 'c', name: 'Hôtel du Port' }], suppliers: [{ id: 'cn', name: 'Shenzhen Light', currency: 'USD' }, { id: 'tr', name: 'Transit Radès' }],
  documents: [], purchases: [], receptions: [], stockAdjustments: [], movements: [], accounts: [], ...plus });
const AUJOURDHUI = '2028-01-20';
const an = (y: number) => ({ from: `${y}-01-01`, to: `${y}-12-31` });
const resultat = (d: Obj, y: number) => moteur('simpleResult', d, societe, an(y), AUJOURDHUI).resultat as number;
const etats = (d: Obj, y: number) => moteur('etatsFinanciers', d, societe, y, '', { todayIso: AUJOURDHUI });
const au37 = (d: Obj, y: number) => ((etats(d, y).lignes as Obj[]).find((l) => String(l.account).startsWith('37')) || { montant: 0 }).montant as number;
const arrive = (d: Obj, id: string, date: string, plus: Obj = {}) => {
  const p = (d.purchases as Obj[]).find((x) => x.id === id), r = moteur('arriveeANoter', d, p, { date, ...plus });
  d.receptions.push({ ...r, id: `arr-${d.receptions.length}`, number: `BR-${d.receptions.length}`, createdAt: instant(date), validatedTs: instant(date) });
  return r;
};
const stock = (d: Obj, item: string, jour?: string) => { const s = moteur('stockOf', d, item, jour); return [s.qty, s.cmp]; };
// Ce que revient chaque ligne d'un achat, tel que l'écran « Coût de revient » le dit.
const revient = (d: Obj) => (moteur('coutsDeRevient', d, d.purchases[0]) as unknown as Obj[]).map((x) => x.apres);
const attendu = (d: Obj, item: string) => (moteur('commandesEnCoursDeLArticle', d, item) as unknown as Obj[]).map((x) => [x.number, x.reste, x.date, x.achat === true]);

describe('1.390.508 : la marchandise en route', () => {
  // 100 lampes et 50 lustres facturés le 20 novembre, 1 000 et 2 000 dollars au cours de 3,15 ; le transport, 630 dinars le 10 décembre ; le conteneur arrive le 15 janvier.
  const conteneur = (plus: Obj = {}) => dossier({ purchases: [achat('231', '2026-11-20', [ligne('l', 100, 10), ligne('m', 50, 40)], { enRoute: true, attendueLe: '2027-01-15', ...plus }), frais('t', '2026-12-10', 630, '231')] });

  it('avant l\'arrivée, rien en stock : c\'est annoncé avec sa date ; à l\'arrivée, tout entre au prix de la facture et du transport', () => {
    const d = conteneur();
    expect([stock(d, 'l'), stock(d, 'm')]).toEqual([[0, 0], [0, 0]]);
    expect([attendu(d, 'l'), attendu(d, 'm')]).toEqual([[['LX-231', 100, '2027-01-15', true]], [['LX-231', 50, '2027-01-15', true]]]);
    expect(moteur('disponibilite', d, 'l')).toMatchObject({ disponible: 0, attendu: 100 });
    expect(revient(d)).toEqual([33.6, 134.4]); // de quoi fixer ses prix avant que le conteneur soit là
    arrive(d, '231', '2027-01-18');
    // 630 dinars pour 9 450 de marchandise : 6,667 %. La lampe à 31,500 revient à 33,600, le lustre à 126 à 134,400.
    expect([stock(d, 'l', '2027-01-17'), stock(d, 'l', '2027-01-18'), stock(d, 'm', '2027-01-18')]).toEqual([[0, 0], [100, 33.6], [50, 134.4]]);
    expect([attendu(d, 'l'), moteur('achatsEnRoute', d)]).toEqual([[], []]);
  });

  it('au 31 décembre, ce qui est en mer est à l\'entreprise, son transport compris : l\'état du stock, le livre et le résultat disent 10 080 ; la charge et la dette, elles, n\'attendent pas', () => {
    const d = conteneur();
    arrive(d, '231', '2027-01-18');
    const etat = moteur('etatDuStock', d, '2026-12-31');
    expect((etat.lignes as Obj[]).map((l) => [l.libelle, l.valeur, l.enRoute])).toEqual([['En route : facture LX-231 de Shenzhen Light', 10080, true]]);
    expect([etat.total, etat.sansFacture.total, au37(d, 2026), resultat(d, 2026), etats(d, 2026).resultat]).toEqual([10080, 0, 10080, 0, 0]);
    // Au résultat, le transport se lit à sa ligne (« Frais d'approche passés au stock »), pas parmi des marchandises sans article.
    expect(moteur('simpleResult', d, societe, an(2026), AUJOURDHUI)).toMatchObject({ fraisAuStock: 630 });
    // La même facture sans le dire en route : la même charge, la même dette, au même jour.
    const direct = conteneur({ enRoute: false });
    const ecritures = (x: Obj) => (moteur('journalEntries', x, societe, an(2026), { sections: ['achats'] }) as unknown as Obj[]).map((e) => [e.date, e.account, e.debit, e.credit]);
    expect(ecritures(d)).toEqual(ecritures(direct));
    // Un an plus tard, tout est là : le stock vaut ce qu'il valait en mer.
    expect([au37(d, 2027), resultat(d, 2027)]).toEqual([10080, 0]);
  });

  it('deux conteneurs : ce qui manque reste annoncé ; « le reste ne viendra pas » le solde, et ce qui est là porte tout le transport', () => {
    const d = conteneur();
    arrive(d, '231', '2027-01-18', { quantites: new Map([[0, 60], [1, 50]]) });
    expect([stock(d, 'l'), attendu(d, 'l'), attendu(d, 'm')]).toEqual([[60, 33.6], [['LX-231', 40, '2027-01-15', true]], []]);
    expect(moteur('arriveeDeLAchat', d, d.purchases[0])).toMatchObject({ reste: 40, recu: 110, soldee: false, lignes: [{ qty: 100, recu: 60, manque: 40, reste: 40 }, { qty: 50, recu: 50, manque: 0, reste: 0 }] });
    const suite = structuredClone(d) as Obj;
    arrive(suite, '231', '2027-02-03');
    expect([stock(suite, 'l'), attendu(suite, 'l')]).toEqual([[100, 33.6], []]);
    // 38 des 40 attendues, et c'est tout : 98 lampes portent la part des 100 (210 dinars), les deux autres sont une perte.
    arrive(d, '231', '2027-02-03', { quantites: new Map([[0, 38]]), solde: true });
    expect([stock(d, 'l'), attendu(d, 'l'), moteur('arriveeDeLAchat', d, d.purchases[0]).lignes[0]]).toEqual([[98, 33.643], [], { i: 0, itemId: 'l', label: 'Article l', unit: 'pièce', qty: 100, recu: 98, manque: 2, reste: 0 }]);
    expect(revient(d)).toEqual([33.643, 134.4]);
    // On ne l'apprend que plus tard : jusque-là, les deux dernières restent en mer, et ce qui est là ne porte pas leur transport.
    const apres = structuredClone(d) as Obj;
    apres.receptions[1].soldeLe = '2027-03-10';
    expect(['2027-03-09', '2027-03-10'].map((j) => [stock(apres, 'l', j), moteur('etatDuStock', apres, j).lignes.length])).toEqual([[[98, 33.6], 3], [[98, 33.643], 2]]);
    // Au soir du premier conteneur, on attendait encore les 40.
    expect((moteur('etatDuStock', d, '2027-01-31').lignes as Obj[]).map((l) => [l.libelle, l.quantite, l.valeur])).toEqual([['Article l', 60, 2016], ['Article m', 50, 6720], ['En route : facture LX-231 de Shenzhen Light', 1, 1344]]);
  });

  it('une arrivée n\'est ni une réception à facturer, ni une facture non parvenue ; le dernier prix payé reste celui de la facture, même corrigé après', () => {
    const d = conteneur();
    arrive(d, '231', '2027-01-18');
    expect([moteur('receptionsAFacturer', d), moteur('receptionsSansFactureAu', d, '2027-12-31').receptions]).toEqual([[], []]);
    expect(moteur('factureDeLArrivee', d, d.receptions[0]).id).toBe('231');
    d.purchases[0].lines[0].unitPrice = 11;
    expect(moteur('fournisseurDeLArticle', d, 'l')).toMatchObject({ prix: 11, ref: 'LX-231' });
    // La marchandise arrivée avant la facture de l'année suivante attend sa facture au 31 décembre, comme toute réception.
    const avant = dossier({ purchases: [achat('9', '2027-01-05', [ligne('l', 10, 10)], { enRoute: true })] });
    arrive(avant, '9', '2026-12-28');
    expect(moteur('receptionsSansFactureAu', avant, '2026-12-31').total).toBe(315);
  });

  it('un même article sur deux lignes, un article non suivi, un dépôt : l\'arrivée sait quoi faire de chacun', () => {
    const d = dossier({ catalog: [article('l'), article('n', { tracked: false })], depots: [{ id: 'sfax', nom: 'Sfax' }],
      purchases: [achat('7', '2026-11-20', [ligne('l', 30, 10), ligne('n', 5, 100), ligne('l', 20, 12)], { enRoute: true })] });
    expect(moteur('arriveeDeLAchat', d, d.purchases[0]).lignes.map((l: Obj) => [l.i, l.qty])).toEqual([[0, 30], [2, 20]]);
    arrive(d, '7', '2027-01-18', { quantites: new Map([[0, 30], [2, 5]]), depotId: 'sfax' });
    expect(moteur('arriveeDeLAchat', d, d.purchases[0]).lignes.map((l: Obj) => [l.recu, l.reste])).toEqual([[30, 0], [5, 15]]);
    expect(moteur('stockParDepot', d, 'l').map((x: Obj) => [x.depotId, x.qty])).toEqual([['principal', 0], ['sfax', 35]]);
    expect(moteur('arriveeANoter', d, d.purchases[0], { date: '2027-02-01', quantites: new Map([[2, 0]]) })).toBeNull();
    expect(moteur('achatsAttendus', d, '2027-03-01')).toEqual([]); // aucun jour annoncé : personne n'est en retard
    d.purchases[0].attendueLe = '2027-02-20';
    expect([moteur('achatsAttendus', d, '2027-02-20'), moteur('achatsAttendus', d, '2027-02-21').map((x: Obj) => x.achat.id)]).toEqual([[], ['7']]);
  });

  it('le conteneur perdu en mer : la facture dit elle-même qu\'on ne l\'attend plus ; plus rien n\'est en route, et sa valeur passe en charge ce jour-là', () => {
    const d = conteneur({ soldeLe: '2027-03-10' });
    expect(['2027-03-09', '2027-03-10'].map((j) => (moteur('etatDuStock', d, j).lignes as Obj[]).map((l) => l.valeur))).toEqual([[10080], []]);
    expect([attendu(d, 'l'), moteur('achatsEnRoute', d), moteur('arriveeDeLAchat', d, d.purchases[0]).lignes.map((l: Obj) => [l.manque, l.reste])]).toEqual([[], [], [[100, 0], [50, 0]]]);
    expect([resultat(d, 2026), resultat(d, 2027), etats(d, 2027).resultat, au37(d, 2027)]).toEqual([0, -10080, -10080, 0]);
  });

  it('l\'avoir du fournisseur sur ce qui n\'est jamais venu ne ressort rien du stock ; sur ce qui est venu, si', () => {
    const d = conteneur();
    arrive(d, '231', '2027-01-18', { quantites: new Map([[0, 98], [1, 50]]), solde: true });
    const avoir = (id: string, plus: Obj) => achat(id, '2027-02-01', [ligne('l', 2, 10, plus)], { kind: 'avoir', achatLie: '231' });
    d.purchases.push(avoir('a1', { sansRetour: true }));
    // Les deux lampes perdues sont remboursées : 63 dinars de moins en charge, et toujours 98 en rayon. (98 à 33,643 font 3 297,014 : le coût d'une pièce s'arrête au millime.)
    expect([stock(d, 'l')[0], resultat(d, 2027), etats(d, 2027).resultat]).toEqual([98, 0.014, 0.014]);
    d.purchases.push(avoir('a2', {}));
    expect(stock(d, 'l')[0]).toBe(96);
  });

  it('une arrivée notée sur une facture qui ne se dit plus en route n\'entre pas deux fois ; les étiquettes d\'une facture sont celles de ses arrivées', () => {
    const d = conteneur();
    arrive(d, '231', '2027-01-18', { quantites: new Map([[0, 60], [1, 0]]) });
    arrive(d, '231', '2027-02-03');
    const etiquettes = (id: string) => (moteur('etiquettesDeLArrivage', d, id).lignes as Obj[]).map((l) => [l.article.id, l.combien]).sort();
    expect([etiquettes('231'), etiquettes('arr-0')]).toEqual([[['l', 100], ['m', 50]], [['l', 60]]]);
    delete d.purchases[0].enRoute;
    expect([stock(d, 'l')[0], stock(d, 'm')[0]]).toEqual([100, 50]);
  });

  it('« À faire » le jour passé seulement : la facture qu\'on attendait, puis la liste quand il y en a plusieurs', () => {
    const d = conteneur(), lignes = (jour: string) => (moteur('todoList', d, societe, jour) as unknown as Obj[]).filter((x) => x.id === 'achats-en-route').map((x) => [x.label, x.count, x.route, x.detail]);
    expect(lignes('2027-01-15')).toEqual([]);
    expect(lignes('2027-01-16')).toEqual([['1 achat devait être arrivé', 1, '#/achat/231', 'LX-231 (Shenzhen Light), attendu le 15/01/2027. Dis qu\'il est arrivé : ses articles entrent en stock. Sinon, change le jour attendu.']]);
    d.purchases.push(achat('232', '2026-12-01', [ligne('l', 5, 10)], { enRoute: true, attendueLe: '2027-01-10' }));
    expect(lignes('2027-01-16')).toEqual([['2 achats devaient être arrivés', 2, '#/commandesf/receptions', expect.stringContaining('Le plus ancien : LX-232 (Shenzhen Light), attendu le 10/01/2027')]]);
    arrive(d, '231', '2027-01-16'); arrive(d, '232', '2027-01-16');
    expect(lignes('2027-01-20')).toEqual([]);
  });

  it('« Revenir sur un import » : la facture part avec ses arrivées, et tout revient avec « Annuler » ; une arrivée d\'un mois clôturé la retient', () => {
    const I = ecranDeLaPlateforme('defaire-import.js') as unknown as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const jouer = (nom: string, ...x: unknown[]): any => { const f = I[nom]; if (!f) throw new Error(`defaire-import.js n'a pas ${nom}`); return f(...x); }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const d = { ...conteneur(), closedUntil: '' } as Obj;
    d.purchases.pop(); // le transport : une facture qui en porte une autre reste, c'est déjà éprouvé ailleurs
    arrive(d, '231', '2027-01-18', { quantites: new Map([[0, 60]]) });
    const facture = { liste: 'purchases', id: '231', objet: d.purchases[0] }, plan = () => jouer('prevoir', d, [facture], {});
    expect([plan().partent.map((f: Obj) => f.id), plan().restent]).toEqual([['231', 'arr-0'], []]);
    const remettre = jouer('retirer', d, plan().partent);
    expect([d.purchases, d.receptions, stock(d, 'l')[0], d.deleted.map((x: Obj) => x.id).sort()]).toEqual([[], [], 0, ['231', 'arr-0']]);
    remettre(d);
    expect([d.purchases.length, d.receptions.length, stock(d, 'l')[0], d.deleted]).toEqual([1, 1, 60, []]);
    d.closedUntil = '2027-01-31'; d.purchases[0].date = '2027-02-05';
    expect([plan().partent, plan().restent.map((f: Obj) => [f.id, f.raison])]).toEqual([[], [['231', 'sur une réception'], ['arr-0', 'son mois est clôturé']]]);
  });

  // Un tirage toujours le même (mulberry32).
  const hasard = (graine: number) => { let a = graine; const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return { r, entier: (min: number, max: number) => min + Math.floor(r() * (max - min + 1)) }; };
  const jourDe = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10);

  it('sur 200 dossiers au hasard : le livre, le résultat et l\'état du stock disent le même chiffre chaque année, en route ou arrivé', () => {
    let enMer = 0, perdus = 0, rendus = 0;
    for (let g = 1; g <= 200; g++) {
      const { r, entier } = hasard(g), d = dossier({});
      for (let k = 0; k < entier(1, 4); k++) {
        const jour = entier(0, 640), lignes = Array.from({ length: entier(1, 3) }, () => ligne(r() < 0.5 ? 'l' : 'm', entier(1, 80), entier(100, 9000) / 100));
        d.purchases.push(achat(`${k}`, jourDe(jour), lignes, r() < 0.75 ? { enRoute: true, exchangeRate: entier(300, 330) / 100 } : { exchangeRate: entier(300, 330) / 100 }));
        for (let f = 0; f < entier(0, 2); f++) d.purchases.push(frais(`${k}-t${f}`, jourDe(jour + entier(0, 120)), entier(500, 90000) / 100, `${k}`));
        const p = (d.purchases as Obj[]).find((x) => x.id === `${k}`) as Obj;
        for (let a = 0; p.enRoute && a < entier(0, 3); a++) {
          const reste = moteur('arriveeDeLAchat', d, p), solde = r() < 0.2;
          if (!reste.reste) break;
          const q = new Map((reste.lignes as Obj[]).map((l) => [l.i, r() < 0.6 ? l.reste : Math.floor(l.reste * r())]));
          if ([...q.values()].some((n) => n > 0)) { arrive(d, `${k}`, jourDe(jour + entier(-10, 90) + a * 95), { quantites: q, solde }); if (solde) perdus++; }
        }
        if (p.enRoute && r() < 0.15) { p.soldeLe = jourDe(jour + entier(5, 300)); perdus++; }
        if (r() < 0.3) {
          const absents = p.enRoute ? new Set((moteur('arriveeDeLAchat', d, p).lignes as Obj[]).filter((l) => l.manque > 0).map((l) => l.i)) : new Set();
          d.purchases.push(achat(`${k}-av`, jourDe(jour + entier(0, 200)), (p.lines as Obj[]).map((l, i) => ({ ...l, qty: entier(1, l.qty), ...(absents.has(i) ? { sansRetour: true } : {}) })), { kind: 'avoir', achatLie: `${k}`, exchangeRate: p.exchangeRate }));
          rendus++;
        }
      }
      for (let v = 0; v < entier(0, 5); v++) d.documents.push(vente(`v${v}`, jourDe(entier(30, 720)), [ligne(r() < 0.5 ? 'l' : 'm', entier(1, 40), entier(3000, 20000) / 100, { vatRate: 19 })]));
      for (const y of [2026, 2027]) {
        const etat = moteur('etatDuStock', d, `${y}-12-31`);
        expect([g, y, etat.total]).toEqual([g, y, au37(d, y)]);
        expect(resultat(d, y), `dossier ${g}, ${y}`).toBe(etats(d, y).resultat);
        if ((etat.lignes as Obj[]).some((l) => l.enRoute)) enMer++;
      }
    }
    expect(Math.min(enMer, perdus, rendus)).toBeGreaterThan(20);
  });

  it('sur 100 dossiers au hasard : arrivée en entier le jour de sa facture, une marchandise dite en route ne se distingue plus d\'un achat ordinaire', () => {
    for (let g = 1; g <= 100; g++) {
      const { r, entier } = hasard(1000 + g), d = dossier({});
      for (let k = 0; k < entier(1, 4); k++) {
        const jour = entier(0, 640);
        d.purchases.push(achat(`${k}`, jourDe(jour), [ligne('l', entier(1, 80), entier(100, 9000) / 100), ligne('m', entier(1, 80), entier(100, 9000) / 100)], { currency: r() < 0.3 ? 'DT' : 'USD', exchangeRate: entier(300, 330) / 100 }));
        if (r() < 0.6) d.purchases.push(frais(`${k}-t`, jourDe(jour + entier(0, 120)), entier(500, 90000) / 100, `${k}`));
      }
      for (let v = 0; v < entier(1, 5); v++) d.documents.push(vente(`v${v}`, jourDe(entier(30, 720)), [ligne(r() < 0.5 ? 'l' : 'm', entier(1, 40), entier(3000, 20000) / 100, { vatRate: 19 })]));
      const enRoute = structuredClone(d) as Obj;
      (enRoute.purchases as Obj[]).filter((p) => !p.approchePour).forEach((p) => { p.enRoute = true; arrive(enRoute, p.id, p.date); });
      const lu = (x: Obj) => [2026, 2027].map((y) => [resultat(x, y), etats(x, y).resultat, moteur('etatDuStock', x, `${y}-12-31`).lignes, stock(x, 'l', `${y}-12-31`), stock(x, 'm', `${y}-12-31`)]);
      expect(lu(enRoute), `dossier ${g}`).toEqual(lu(d));
    }
  });
});
