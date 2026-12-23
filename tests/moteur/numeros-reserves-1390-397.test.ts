// 1.390.397 (Skander, 23/12/2026) — « Numéros de série choisis sur un brouillon » : la facture attend, rien n'a quitté l'entrepôt, et
// l'accueil disait que les numéros ne collaient pas au stock. Le numéro est réservé ; à l'émission, la quantité et le numéro
// sortent ensemble ; un vrai écart se dit toujours.
import { expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const T = '2026-12-23';
const co = { ...C.DEFAULT_COMPANY, name: 'Informatique Ben Yedder', currency: 'DT' };
const ligne = (qty: number, plus: Obj = {}) => ({ label: 'Ordinateur portable', itemId: 'pc', unit: 'unité', qty, unitPrice: 2150, vatRate: 19, ...plus });
const facture = (id: string, status: string, lines: Obj[], plus: Obj = {}) => ({ id, type: 'facture', status, number: status === 'brouillon' ? '' : `FAC-2026-${id}`, date: T, clientId: 'c1', createdAt: 1, lines, payments: [], ...plus });
const base = (documents: Obj[], vendus: Record<string, string>): Obj => ({
  company: co, purchases: [], clients: [{ id: 'c1', name: 'Lycée Ibn Rachiq' }], documents,
  catalog: [{ id: 'pc', label: 'Ordinateur portable', unit: 'unité', unitPrice: 2150, vatRate: 19, tracked: true, serialized: true, initialQty: 3, initialCost: 1700, initialDate: '2026-12-01' }],
  serials: ['A1', 'A2', 'A3'].map((n) => ({ id: n, itemId: 'pc', serial: n, inDate: '2026-12-01', status: vendus[n] ? 'vendu' : 'stock', outDocId: vendus[n] ?? '', outDate: vendus[n] ? T : '', clientId: vendus[n] ? 'c1' : '' })),
});
const accueil = (d: Obj) => C.todoList(d, co, T).filter((x: Obj) => x.id === 'series-ecart').map((x: Obj) => x.detail);
const cloture = (d: Obj) => C.closureChecks(d, co, '2026-12-01', '2026-12-31').filter((x: Obj) => x.id === 'series' && x.count).length;

it('un numéro choisi sur un brouillon est réservé : ni l\'accueil ni la clôture ne parlent d\'écart', () => {
  const d = base([facture('f1', 'brouillon', [ligne(1)])], { A1: 'f1' });
  expect(C.serialGaps(d, T)).toEqual([]);
  expect([accueil(d), cloture(d)]).toEqual([[], 0]);
  // Réservé, il ne se propose pas à une autre facture.
  expect(C.availableSerials(d, 'pc').map((x: Obj) => x.id)).toEqual(['A2', 'A3']);
  // Émise : la quantité et le numéro sortent ensemble.
  expect(C.serialGaps(base([facture('f1', 'envoyée', [ligne(1)])], { A1: 'f1' }), T)).toEqual([]);
});

it('les vrais écarts se disent toujours', () => {
  // Émise sans numéro choisi.
  expect(C.serialGaps(base([facture('f1', 'envoyée', [ligne(1)])], {}), T)).toMatchObject([{ itemId: 'pc', qty: 2, serials: 3, gap: -1 }]);
  // Un numéro tenu par une pièce qui n'existe plus, ou par un brouillon qui ne porte plus l'article.
  expect(C.serialGaps(base([], { A1: 'partie' }), T)).toMatchObject([{ qty: 3, serials: 2, gap: 1 }]);
  expect(C.serialGaps(base([facture('f1', 'brouillon', [ligne(1, { itemId: '', label: 'Installation' })])], { A1: 'f1' }), T)).toMatchObject([{ qty: 3, serials: 2 }]);
  // Une facture tirée d'un bon de livraison : la marchandise est partie avec le bon, son numéro aussi.
  const bon = { ...facture('b1', 'livré', [ligne(1)]), type: 'livraison', number: 'BL-2026-001' };
  expect(C.serialGaps(base([bon, facture('f1', 'brouillon', [ligne(1, { fromBon: 'b1' })], { fromDocType: 'livraison' })], { A1: 'f1' }), T)).toEqual([]);
});

it('(1.390.398) réservé, l\'appareil n\'est ni chez le client ni sous garantie ; émise, il y est', () => {
  const garanti = (status: string) => { const d = base([facture('f1', status, [ligne(1)])], { A1: 'f1' }); d.serials[0].warrantyMonths = 1; return d; };
  const vu = (d: Obj) => [C.clientFleet(d, 'c1', T).length, C.warrantiesEnding(d, 60, T).length, C.etatDesGaranties(d, '2026-12-31', co).nombre];
  expect(vu(garanti('brouillon'))).toEqual([0, 0, 0]);
  expect(vu(garanti('envoyée'))).toEqual([1, 1, 1]);
});

it('(1.390.398) un numéro de trop est un écart, dit avec ce qui est libre et ce qui est réservé', () => {
  const d = base([facture('f1', 'brouillon', [ligne(1)])], { A1: 'f1', A2: 'f1' });
  expect(C.serialGaps(d, T)).toMatchObject([{ qty: 3, serials: 2, reserves: 1 }]);
  expect(accueil(d)).toEqual(['Ordinateur portable : 3 en stock, 1 numéro disponible et 1 réservé sur un brouillon. Un numéro n\'a pas été saisi à l\'entrée, ou pas attribué à la sortie.']);
  // L'accueil, la page Stock et la clôture lisent le même écart, même d'une pièce datée de demain.
  const demain = base([facture('f1', 'envoyée', [ligne(1)], { date: '2026-12-24' })], { A1: 'f1' });
  expect([accueil(demain), C.serialGaps(demain)]).toEqual([[], []]);
});

it('(1.390.398) la facture tirée d\'un bon tient les numéros du bon', () => {
  const f = facture('f1', 'brouillon', [ligne(1, { fromBon: 'BL-1' })], { fromDocType: 'livraison', fromDocId: 'b1', fromDocNumber: 'BL-1' });
  const d = base([{ ...facture('b1', 'livré', [ligne(1)]), type: 'livraison', number: 'BL-1' }, f], { A1: 'b1', A2: 'autre' });
  expect(d.serials.filter((x: Obj) => C.numeroDeLaVente(f, x)).map((x: Obj) => x.id)).toEqual(['A1']);
});
