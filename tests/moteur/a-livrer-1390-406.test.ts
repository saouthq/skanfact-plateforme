// « À livrer » (1.390.406 ; docs/livraisons.md, B-406). Le stock se partage entre les commandes des clients dans l'ordre des
// dates promises : ce qui est donné à l'un n'est plus proposé à l'autre. L'exemple est celui du plan : 40 sacs au rayon, promis
// 20 le 28/12, 15 le 30/12 et 10 le 05/01 ; le troisième en reçoit 5, il lui en manque 5.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Ligne = { i: number; label: string; reste: number; demande: number; donne: number; manque: number; auStock: boolean; perimes: number };
type Part = { piece: { id: string }; client: string; etat: string; lignes: Ligne[]; brouillons: { id: string }[] };
const C = ecranDeLaPlateforme('core.js') as unknown as {
  repartirStock: (d: Obj, jour: string, depot?: string) => Part[];
  bonDeLaPart: (d: Obj, part: Part, co: Obj, jour: string, client: Obj | undefined, depot?: string) => (Obj & { lines: Obj[] }) | null;
  suiviCommande: (d: Obj, c: Obj) => { lignes: { enPreparation: number; aProposer: number }[] };
  migrateData: (d: Obj) => Obj;
};

const JOUR = '2026-12-24';
const co: Obj = { name: 'Essai', currency: 'DT', regime: 'reel', paymentTermsDays: 30 };
const sac = (qty: number, plus: Obj = {}) => ({ itemId: 'sac', label: 'Ciment gris 50 kg', qty, unit: 'sac', unitPrice: 21, vatRate: 19, ...plus });
const piece = (id: string, type: string, status: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, type, status, number: status === 'brouillon' ? '' : id.toUpperCase(), date: '2026-12-10', clientId: 'cap', createdAt: 1, lines, discountRate: 0, withholdingRate: 0, payments: [], ...plus });
const cde = (id: string, qty: number, dueDate: string, plus: Obj = {}) => piece(id, 'commande', 'reçue', [sac(qty)], { dueDate, ...plus });
const entree = (itemId: string, qty: number, plus: Obj = {}) => ({ id: `e-${itemId}-${qty}-${String(plus.depotId ?? '')}`, itemId, qty, date: '2026-12-01', unitCost: 15, createdAt: 1, source: 'manuel', note: '', ...plus });
const article = (id: string, plus: Obj = {}) => ({ id, label: id, unit: 'pièce', unitPrice: 10, vatRate: 19, tracked: true, ...plus });
const dossier = (documents: Obj[], stock: Obj[], plus: Obj = {}): Obj => C.migrateData({ company: co, clients: [{ id: 'cap', name: 'Matériaux du Cap' }], documents, stockAdjustments: stock,
  catalog: [article('sac', { label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 21 }), article('fer', { label: 'Fer de 12', unit: 'barre' })], ...plus });
const dit = (parts: Part[]) => parts.map((x) => [x.piece.id, x.etat, ...x.lignes.map((l) => `${l.donne}/${l.demande}`)].join(' '));
const partage = (documents: Obj[], stock: Obj[], plus: Obj = {}, depot?: string) => dit(C.repartirStock(dossier(documents, stock, plus), JOUR, depot));

describe('le stock partagé entre les commandes', () => {
  it('dans l\'ordre des dates promises, pas des numéros ; sans date, après toutes les autres', () => {
    expect(partage([cde('c1', 10, '2027-01-05'), cde('c2', 20, '2026-12-28'), cde('c3', 15, '2026-12-30')], [entree('sac', 40)]))
      .toEqual(['c2 pret 20/20', 'c3 pret 15/15', 'c1 partiel 5/10']);
    expect(partage([cde('c1', 30, ''), cde('c2', 20, '2026-12-28')], [entree('sac', 40)])).toEqual(['c2 pret 20/20', 'c1 partiel 20/30']);
    // Sans date, la plus ancienne commande d'abord, puis le numéro.
    expect(partage([cde('c10', 30, ''), cde('c9', 30, ''), cde('c1', 30, '', { date: '2026-12-12' })], [entree('sac', 40)])).toEqual(['c9 pret 30/30', 'c10 partiel 10/30', 'c1 attend 0/30']);
  });

  it('ce qui est déjà parti, avec un bon ou avec une facture, n\'est plus à donner', () => {
    const bon = piece('bl', 'livraison', 'émis', [sac(6, { ligneCommande: 0 })], { fromDocId: 'c1', fromDocType: 'commande' });
    expect(partage([cde('c1', 10, '2026-12-28'), bon], [entree('sac', 40)])).toEqual(['c1 pret 4/4']);
    const facture = piece('f1', 'facture', 'envoyée', [sac(7)], { fromDocId: 'c1', fromDocType: 'commande' });
    expect(partage([cde('c1', 10, '2026-12-28'), facture], [entree('sac', 40)])).toEqual(['c1 pret 3/3']);
  });

  it('un bon en brouillon garde sa marchandise pour sa commande, avant une commande promise plus tôt', () => {
    const bon = piece('bl', 'livraison', 'brouillon', [sac(15, { ligneCommande: 0 })], { fromDocId: 'tard', fromDocType: 'commande' });
    const docs = [cde('tot', 20, '2026-12-28'), cde('tard', 20, '2026-12-30'), bon];
    expect(partage(docs, [entree('sac', 30)])).toEqual(['tot partiel 15/20', 'tard attend 0/5']);
    // Tout est dans le bon en brouillon : il n'y a plus rien à préparer, on le relit et on l'émet.
    const p = C.repartirStock(dossier([cde('tard', 15, '2026-12-30'), bon], [entree('sac', 30)]), JOUR);
    expect(dit(p)).toEqual(['tard prepare 0/0']);
    expect(p[0]?.brouillons.map((b) => b.id)).toEqual(['bl']);
  });

  it('une ligne libre est toujours prête, mais elle ne part pas seule quand la marchandise manque', () => {
    const transport = { label: 'Transport', qty: 1, unitPrice: 50, vatRate: 19 };
    const c = (lines: Obj[]) => piece('c1', 'commande', 'reçue', lines, { dueDate: '2026-12-28' });
    expect(partage([c([transport])], [])).toEqual(['c1 pret 1/1']);
    expect(partage([c([sac(10), transport])], [entree('sac', 4)])).toEqual(['c1 partiel 4/10 1/1']);
    expect(partage([c([sac(10), transport])], [])).toEqual(['c1 attend 0/10 1/1']);
    const d = dossier([c([sac(10), transport])], []);
    expect(C.bonDeLaPart(d, C.repartirStock(d, JOUR)[0] as Part, co, JOUR, undefined)).toBeNull();
  });

  it('un kit prend ses composants, par kits entiers', () => {
    const plus = { catalog: [article('sac'), article('fer'), article('kit', { tracked: false, composants: [{ itemId: 'sac', qty: 3 }, { itemId: 'fer', qty: 2 }] })] };
    const kits = piece('c1', 'commande', 'reçue', [{ itemId: 'kit', label: 'kit', qty: 5, unitPrice: 90, vatRate: 19 }], { dueDate: '2026-12-28' });
    // 11 sacs font 3 kits (il en reste 2), 40 barres suffisent : la commande suivante reçoit les 2 sacs.
    expect(partage([kits, cde('c2', 8, '2026-12-30')], [entree('sac', 11), entree('fer', 40)], plus)).toEqual(['c1 partiel 3/5', 'c2 partiel 2/8']);
  });

  it('un lot périmé ne se promet pas, et se dit', () => {
    const stock = [entree('sac', 4, { lot: 'L1', peremption: '2026-12-23' }), entree('sac', 6, { lot: 'L2', peremption: JOUR })];
    const p = C.repartirStock(dossier([cde('c1', 10, '2026-12-28')], stock, { catalog: [article('sac', { label: 'Ciment gris 50 kg', parLot: true })] }), JOUR);
    expect(dit(p)).toEqual(['c1 partiel 6/10']);
    expect(p[0]?.lignes[0]).toMatchObject({ manque: 4, perimes: 4 });
  });

  it('avec deux dépôts, le stock est celui du dépôt d\'où l\'on part, et le bon le garde', () => {
    const plus = { depots: [{ id: 'sfax', nom: 'Dépôt de Sfax' }] };
    const stock = [entree('sac', 12), entree('sac', 7, { depotId: 'sfax' })];
    const bon = piece('bl', 'livraison', 'brouillon', [sac(5, { ligneCommande: 0 })], { fromDocId: 'c2', fromDocType: 'commande', depotId: 'sfax' });
    const docs = [cde('c1', 10, '2026-12-28'), cde('c2', 5, '2026-12-30'), bon];
    expect(partage(docs, stock, plus)).toEqual(['c1 pret 10/10', 'c2 prepare 0/0']);
    expect(partage(docs, stock, plus, 'sfax')).toEqual(['c1 partiel 2/10', 'c2 prepare 0/0']);
    const d = dossier(docs, stock, plus);
    expect(C.bonDeLaPart(d, C.repartirStock(d, JOUR, 'sfax')[0] as Part, co, JOUR, undefined, 'sfax')).toMatchObject({ depotId: 'sfax', lines: [{ qty: 2 }] });
    expect(C.bonDeLaPart(d, C.repartirStock(d, JOUR)[0] as Part, co, JOUR, undefined)).toMatchObject({ depotId: 'principal', lines: [{ qty: 10 }] });
  });

  it('le bon préparé : en brouillon, sans prix imprimé, rattaché à sa commande, aux quantités données ; relu, il n\'y a plus rien à préparer', () => {
    const titre = { kind: 'titre', label: 'Gros œuvre', qty: 0, unitPrice: 0 };
    const c = piece('c1', 'commande', 'reçue', [titre, sac(10), { itemId: 'fer', label: 'Fer de 12', qty: 6, unitPrice: 9, vatRate: 19 }], { dueDate: '2026-12-28' });
    const d = dossier([c], [entree('sac', 4)]);
    const bon = C.bonDeLaPart(d, C.repartirStock(d, JOUR)[0] as Part, co, JOUR, undefined);
    expect(bon).toMatchObject({ type: 'livraison', status: 'brouillon', number: '', date: JOUR, dueDate: '', fromDocId: 'c1', hidePrices: true, clientId: 'cap' });
    expect(bon?.depotId).toBeUndefined();
    expect(bon?.lines).toMatchObject([{ itemId: 'sac', qty: 4, ligneCommande: 1 }]);
    const apres = dossier([c, bon as Obj], [entree('sac', 4)]);
    expect(partage([c, bon as Obj], [entree('sac', 4)])).toEqual(['c1 attend 0/6 0/6']);
    expect(C.suiviCommande(apres, c).lignes[1]).toMatchObject({ enPreparation: 4, aProposer: 6 });
  });

  it('en brouillon, annulée, livrée à la main ou à l\'état de devis accepté, rien n\'est à livrer ici', () => {
    expect(partage([...['brouillon', 'annulée', 'livrée'].map((status, i) => cde(`c${i}`, 5, '2026-12-28', { status })), piece('d1', 'devis', 'accepté', [sac(5)])], [entree('sac', 40)])).toEqual([]);
  });
});
