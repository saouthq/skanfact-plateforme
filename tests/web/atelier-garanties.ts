// L'atelier des garanties : un installateur de climatiseurs et ses clients. À l'hôtel, trois appareils finissent ensemble et un quatrième plus tard ; le café
// finit le premier ; un onduleur est parti sans client noté. L'école a reçu un contrat, la résidence attend un devis pas encore envoyé, le promoteur a
// signé. À la pharmacie et au restaurant, c'est fini ; le bureau d'études a acheté d'occasion, sans garantie ; un appareil n'est que réservé sur un brouillon.
import type { BrowserContextOptions, Page } from 'playwright-core';
import { jourDe, type atelier } from './atelier-ventes.ts';

type Obj = Record<string, unknown>;
// Une date de livraison comptée depuis la fin de sa garantie : finie dans `jours`, après `mois` de garantie.
export const livre = (mois: number, jours: number) => { const [a, m, j] = jourDe(jours + 1).split('-').map(Number) as [number, number, number];
  const fin = new Date(Date.UTC(a, m - 1 - mois, 1)), dernier = new Date(Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth(), Math.min(j, dernier))).toISOString().slice(0, 10); };
const CLIENTS: Obj[] = [
  { id: 'golfe', name: 'Hôtel Le Golfe', phone: '71 740 118' }, { id: 'cafe', name: 'Café de la Médina', phone: '29 118 760' }, { id: 'pins', name: 'Clinique Les Pins', phone: '71 960 335' },
  { id: 'ecole', name: 'École Les Petits Pas', phone: '71 220 904' }, { id: 'resid', name: 'Résidence Les Jasmins', phone: '55 318 204' }, { id: 'promo', name: 'Promotion Ezzahra', phone: '98 412 630' },
  { id: 'trab', name: 'Mme Trabelsi', phone: '22 905 471' }, { id: 'phar', name: 'Pharmacie des Orangers', phone: '71 338 020' }, { id: 'resto', name: 'Restaurant La Voile', phone: '54 077 912' }, { id: 'atlas', name: 'Bureau d\'études Atlas', phone: '' },
];
const article = (id: string, label: string, prix: number, mois: number): Obj => ({ id, label, unit: 'pièce', unitPrice: prix, vatRate: 19, tracked: true, serialized: true, warrantyMonths: mois });
const ARTICLES = [article('clim', 'Climatiseur split 12 000 BTU', 1450.5, 24), article('armoire', 'Armoire froide 700 L', 3890.4, 24), article('ond', 'Onduleur 1500 VA', 389.9, 12), article('rideau', 'Rideau d\'air chaud', 912.7, 12)];
export const serie = (id: string, itemId: string, serial: string, clientId: string, outDate: string, warrantyMonths: number, plus: Obj = {}): Obj =>
  ({ id, itemId, serial, status: outDate ? 'vendu' : 'stock', inDate: '2024-01-02', inPurchaseId: '', clientId, outDate, outDocId: '', warrantyMonths, notes: '', ...plus });
const SERIES = (): Obj[] => [
  ...['0117', '0118', '0119'].map((n, i) => serie(`g${i + 1}`, 'clim', `CL-24-${n}`, 'golfe', livre(24, 13), 24, { outDocId: 'bl1' })), serie('g4', 'clim', 'CL-24-0144', 'golfe', livre(24, 38), 24),
  serie('c1', 'armoire', 'AF-24-2207', 'cafe', livre(24, 6), 24), serie('n1', 'ond', 'UPS-25-8890', '', livre(12, 9), 12),
  serie('p1', 'ond', 'UPS-25-8812', 'pins', livre(12, 24), 12), serie('p2', 'rideau', 'RA-25-0341', 'pins', livre(12, 51), 12),
  serie('e1', 'clim', 'CL-24-0201', 'ecole', livre(24, 17), 24), serie('e2', 'clim', 'CL-24-0202', 'ecole', livre(24, 17), 24),
  serie('r1', 'rideau', 'RA-25-0377', 'resid', livre(12, 29), 12), serie('m1', 'clim', 'CL-24-0088', 'promo', livre(24, -20), 24),
  serie('t1', 'clim', 'CL-26-0502', 'trab', livre(24, 580), 24), serie('t2', 'armoire', 'AF-26-2301', 'trab', livre(24, 610), 24),
  serie('f1', 'clim', 'CL-23-0310', 'phar', livre(24, -64), 24), serie('f2', 'ond', 'UPS-24-7702', 'phar', livre(12, -410), 12), serie('f3', 'armoire', 'AF-24-1950', 'resto', livre(24, -5), 24),
  serie('a1', 'clim', 'OCC-19-0042', 'atlas', jourDe(-75), 0), serie('v1', 'clim', 'CL-26-0640', 'cafe', jourDe(0), 24, { outDocId: 'br1' }),
  serie('s1', 'clim', 'CL-26-0611', '', '', 24), serie('s2', 'clim', 'CL-26-0612', '', '', 24),
];
const piece = (id: string, type: string, clientId: string, date: string, plus: Obj): Obj => ({ id, type, number: '', date, dueDate: '', clientId, subject: '', status: 'brouillon', lines: [], discountRate: 0, applyStamp: false, withholdingRate: 0,
  currency: 'DT', exchangeRate: '', payments: [], stampFee: 0, regimeTva: 'reel', ...plus });
const ligne = (label: string, qty: number, unitPrice: number, itemId = ''): Obj => ({ label, description: '', qty, unit: '', unitPrice, vatRate: 19, itemId });
const PIECES = (): Obj[] => [
  piece('bl1', 'livraison', 'golfe', livre(24, 13), { number: 'BL-2024-031', status: 'livré', lines: [ligne('Climatiseur split 12 000 BTU', 3, 1450.5, 'clim')] }),
  piece('ct1', 'contrat', 'ecole', jourDe(-12), { number: 'CTR-2026-004', status: 'envoyé', subject: 'Maintenance de 2 appareils', garanties: ['e1', 'e2'], lines: [ligne('Maintenance', 2, 35.5)] }),
  piece('dv1', 'devis', 'resid', jourDe(-3), { number: 'DEV-2026-041', dueDate: jourDe(27), subject: 'Maintenance du rideau d\'air', garanties: ['r1'], lines: [ligne('Maintenance', 1, 28.4)] }),
  piece('ct2', 'contrat', 'promo', jourDe(-40), { number: 'CTR-2026-002', status: 'signé', signedDate: jourDe(-31), subject: 'Maintenance', garanties: ['m1'], lines: [ligne('Maintenance', 1, 35.5)] }),
  piece('br1', 'facture', 'cafe', jourDe(0), { lines: [ligne('Climatiseur split 12 000 BTU', 1, 1450.5, 'clim')] }),
];

export async function monterClimat(a: ReturnType<typeof atelier>, qui: string, o: { societe?: Obj; series?: Obj[]; pieces?: Obj[]; objets?: [string, Obj][] } = {}) {
  const moi = await a.personne(qui);
  const e = await a.entreprise(moi.jeton, { societe: { name: 'Froid du Lac SARL', formeJuridique: 'SARL', activity: 'Installation et entretien de climatisation', city: 'Tunis', address: '18 rue du Lac, Tunis', managerName: 'Nadia Belhaj', ...o.societe },
    objets: [...CLIENTS.map((c): [string, Obj] => ['clients', c]), ...ARTICLES.map((c): [string, Obj] => ['catalog', c]), ...(o.pieces ?? PIECES()).map((c): [string, Obj] => ['documents', c]),
      ...(o.series ?? SERIES()).map((c): [string, Obj] => ['serials', c]), ...(o.objets ?? [])] });
  const ouvrir = (hash = '#/garanties', f: BrowserContextOptions & { avant?: (p: Page) => Promise<unknown> } = {}, jeton = moi.jeton) => a.ouvrir(jeton, e.ent, hash, f);
  return { ...e, moi, ouvrir };
}
