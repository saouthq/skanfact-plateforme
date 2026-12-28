// L'atelier des relances : une menuiserie et ses clients. L'hôtel doit trois factures et se fait vieux, le promoteur a déjà été relancé, la pharmacie
// n'a pas d'adresse, le café pas de téléphone, le cabinet dentaire ni l'un ni l'autre ; la résidence a promis, la clinique est reportée, l'école
// conteste ; une agence de Lyon doit des euros ; deux factures arrivent à échéance, deux devis attendent.
import type { BrowserContextOptions, Page } from 'playwright-core';
import { jourDe, type atelier } from './atelier-ventes.ts';

type Obj = Record<string, unknown>;
export const CLIENTS: Obj[] = [
  { id: 'hotel', name: 'Hôtel Le Golfe', email: 'compta@hotel-legolfe.example', phone: '71 740 118', contact: 'Sonia Mabrouk' },
  { id: 'promo', name: 'Promotion Ezzahra', email: 'achats@promotion-ezzahra.example', phone: '98 412 630' },
  { id: 'pharma', name: 'Pharmacie des Orangers', email: '', phone: '22 905 471' },
  { id: 'cafe', name: 'Café de la Médina', email: 'cafe.medina@exemple.tn', phone: '' },
  { id: 'dent', name: 'Cabinet dentaire Mansour', email: '', phone: '' },
  { id: 'resid', name: 'Résidence Les Jasmins', email: 'syndic@les-jasmins.example', phone: '55 318 204' },
  { id: 'clin', name: 'Clinique du Lac', email: 'fournisseurs@clinique-lac.example', phone: '71 960 335' },
  { id: 'ecole', name: 'École Les Petits Pas', email: 'direction@petits-pas.example', phone: '29 118 760' },
  { id: 'lyon', name: 'Agencement Lyon Sud', email: 'compta@agencement-lyon.example', phone: '', currency: 'EUR' },
  { id: 'resto', name: 'Restaurant La Voile', email: 'contact@lavoile.example', phone: '54 077 912' },
  { id: 'bureau', name: 'Bureau d\'études Atlas', email: 'atlas@exemple.tn', phone: '97 660 025' },
];
// id, client, échue depuis (jours ; négatif : à venir), HT, objet, et ce qui s'est déjà passé
export type Due = [string, string, number, number, string, Obj?];
export const DUES: Due[] = [
  ['h1', 'hotel', 62, 10420.168, 'Portes des chambres, 2e étage', { reminders: [{ date: jourDe(-40), level: 1, channel: 'email' }, { date: jourDe(-18), level: 2, channel: 'email' }] }],
  ['h2', 'hotel', 31, 4084.454, 'Comptoir de la réception'],
  ['h3', 'hotel', 9, 2500, 'Plinthes du restaurant'],
  ['p1', 'promo', 22, 7500, 'Placards, résidence Yasmine', { reminders: [{ date: jourDe(-10), level: 1, channel: 'whatsapp' }] }],
  ['o1', 'pharma', 4, 1250, 'Rayonnages'],
  ['m1', 'cafe', 17, 900, 'Tables, terrasse'],
  ['m2', 'cafe', 3, 540, 'Réparation du bar'],
  ['d1', 'dent', 12, 500, 'Meuble de rangement'],
  ['l1', 'lyon', 27, 3200, 'Façades de cuisine', { currency: 'EUR', exchangeRate: 3.38, regimeTva: 'export' }],
  ['r1', 'resid', 26, 3150, 'Portes du hall', { reminders: [{ date: jourDe(-13), level: 1, channel: 'email' }, { date: jourDe(-2), level: 2, channel: 'tel', note: 'le syndic promet un virement jeudi, rappeler Karim' }] }],
  ['c1', 'clin', 38, 5600, 'Mobilier de l\'accueil', { remindAfter: jourDe(9), reminders: [{ date: jourDe(-15), level: 1, channel: 'tel', note: 'paiement après leur clôture' }] }],
  ['e1', 'ecole', 33, 1890, 'Portes des classes', { litige: { depuis: jourDe(-6), note: 'deux portes rayées à la livraison' } }],
  ['s1', 'promo', -3, 3000, 'Placards, 2e tranche'],
  ['s2', 'hotel', -6, 5000, 'Bibliothèque du salon'],
];
const piece = (type: string, id: string, clientId: string, echue: number, ht: number, objet: string, plus: Obj = {}): Obj => ({ id, type, number: '', date: jourDe(-echue - 30), dueDate: jourDe(-echue), clientId, subject: objet, status: 'brouillon',
  lines: [{ label: objet, description: '', qty: 1, unit: '', unitPrice: ht, vatRate: plus.regimeTva === 'export' ? 0 : 19 }], discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 0, regimeTva: 'reel', ...plus });
// Le net à payer que l'écran montre : trois décimales en dinars, deux en euros.
export const netDe = ([, , , ht, , plus]: Due) => (plus?.regimeTva === 'export' ? ht.toFixed(2) : (Math.round(ht * 1190) / 1000).toFixed(3));

export async function monterMenuiserie(a: ReturnType<typeof atelier>, qui: string, o: { societe?: Obj; dues?: Due[]; clients?: Obj[]; objets?: [string, Obj][]; devis?: boolean } = {}) {
  const moi = await a.personne(qui), dues = o.dues ?? DUES;
  const devis: [string, Obj][] = o.devis === false ? [] : [
    ['documents', piece('devis', 'q1', 'resto', -9, 12300, 'Agencement de la salle', { number: 'DEV-2026-014', status: 'envoyé', date: jourDe(-21) })],
    ['documents', piece('devis', 'q2', 'bureau', 5, 2760, 'Bureaux et rangements', { number: 'DEV-2026-011', status: 'envoyé', date: jourDe(-35) })],
  ];
  const e = await a.entreprise(moi.jeton, { societe: { name: 'Menuiserie du Sahel', formeJuridique: 'morale', activity: 'services', city: 'Sousse', address: '14 rue des Artisans, Sousse', managerName: 'Nadia Chérif', ...o.societe },
    objets: [...(o.clients ?? CLIENTS).map((c): [string, Obj] => ['clients', c]), ...dues.map(([id, c, echue, ht, objet, plus]): [string, Obj] => ['documents', piece('facture', id, c, echue, ht, objet, plus)]), ...devis, ...(o.objets ?? [])] });
  const numeros: Record<string, string> = {};
  // Dans l'ordre des dates : la numérotation suit le calendrier.
  for (const d of [...dues].sort((x, y) => y[2] - x[2])) numeros[d[0]] = await e.emettre(d[0], netDe(d));
  const ouvrir = (hash = '#/relances', f: BrowserContextOptions & { avant?: (p: Page) => Promise<unknown> } = {}, jeton = moi.jeton) => a.ouvrir(jeton, e.ent, hash, f);
  return { ...e, moi, numeros, ouvrir };
}
