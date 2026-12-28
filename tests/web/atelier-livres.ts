// Ce que les essais des « Livres » (Comptabilité, 1.390.463) partagent : une quincaillerie qui a tout vécu en octobre 2026 : deux taux de
// TVA, un client qui retient à la source, un avoir, des paiements de trois façons, un timbre sur une facture d'achat, une dépense dont la
// TVA ne se récupère pas, une retenue opérée. Des montants qui ne tombent pas ronds : une somme fausse se lit au millime.
import type { BrowserContextOptions, Page } from 'playwright-core';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import type { atelier, Obj } from './atelier-ventes.ts';

const C = ecranDeLaPlateforme('core.js') as Obj;
export const LE_18 = new Date('2026-11-18T10:00:00+01:00');
type Ligne = [string, number, number, number];
interface Piece { id: string; date: string; tiers: string; lignes: Ligne[]; rs?: number; paye?: [string, string, string]; type?: string }
const lignes = (L: Ligne[]) => L.map(([label, qty, unitPrice, vatRate]) => ({ label, description: '', qty, unit: '', unitPrice, vatRate }));

export const VENTES: Piece[] = [
  { id: 'f1', date: '2026-09-22', tiers: 'c1', lignes: [['Serrures à cylindre', 12, 48.65, 19]] },
  { id: 'f2', date: '2026-10-02', tiers: 'c1', lignes: [['Perceuse à percussion', 3, 312.45, 19], ['Notices et plans', 4, 6.5, 7]], rs: 1.5, paye: ['2026-10-20', 'virement', 'VIR 88120'] },
  { id: 'f3', date: '2026-10-09', tiers: 'c2', lignes: [['Peinture blanche 25 kg', 14, 87.3, 19]], paye: ['2026-10-12', 'cheque', '0021547'] },
  { id: 'f4', date: '2026-10-21', tiers: 'c3', lignes: [['Visserie inox, coffret', 6, 41.905, 19]] },
];
export const ACHATS: (Piece & { categorie: string; frais?: number; perdue?: boolean; kind?: string })[] = [
  { id: 'a1', date: '2026-10-01', tiers: 's1', lignes: [['Ciment 50 kg', 80, 14.215, 19]], frais: 1, categorie: 'Marchandises', rs: 1.5, paye: ['2026-10-15', 'virement', 'VIR 7741'] },
  { id: 'a2', date: '2026-10-08', tiers: 's2', lignes: [['Loyer du dépôt', 1, 950, 19]], frais: 1, categorie: 'Loyer' },
  { id: 'a3', date: '2026-10-17', tiers: 's3', lignes: [['Gasoil, camionnette', 1, 122.605, 19]], categorie: 'Carburant', perdue: true, kind: 'depense', paye: ['2026-10-17', 'especes', ''] },
];

export async function monterQuincaillerie(a: ReturnType<typeof atelier>, qui: string, o: { societe?: Obj; sans?: 'ventes' | 'achats' | 'tout'; objets?: [string, Obj][] } = {}) {
  const moi = await a.personne(qui), co = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1 };
  const ventes = o.sans === 'ventes' || o.sans === 'tout' ? [] : VENTES, achats = o.sans === 'achats' || o.sans === 'tout' ? [] : ACHATS;
  const facture = (f: Piece, i: number): Obj => ({ id: f.id, type: 'facture', number: '', status: 'brouillon', clientId: f.tiers, date: f.date, dueDate: f.date, createdAt: 10 + i, currency: 'DT', regimeTva: 'reel', applyStamp: true, stampFee: 1,
    discountRate: 0, withholdingRate: f.rs ?? 0, exchangeRate: '', payments: [], lines: lignes(f.lignes) });
  const achat = (x: (typeof ACHATS)[number]): Obj => {
    const p: Obj = { id: x.id, kind: x.kind ?? 'facture', number: `${x.id.toUpperCase()}-26`, date: x.date, dueDate: x.date, supplierId: x.tiers, currency: 'DT', exchangeRate: 1, fees: x.frais ?? 0, withholdingRate: x.rs ?? 0, category: x.categorie, attachments: [], payments: [],
      lines: lignes(x.lignes).map((l) => ({ ...l, destination: 'charge', deductible: !x.perdue })) };
    return x.paye ? { ...p, payments: [{ id: `p-${x.id}`, date: x.paye[0], amount: C.purchaseTotals(p, co).netToPay, method: x.paye[1], reference: x.paye[2], accountId: 'biat' }] } : p;
  };
  const e = await a.entreprise(moi.jeton, { societe: { name: 'Quincaillerie du Lac', formeJuridique: 'morale', ...o.societe }, objets: [
    ...[['c1', 'Hôtel Marhaba Palace'], ['c2', 'Clinique Les Oliviers'], ['c3', 'Café des Arts']].map(([id, name]) => ['clients', { id, name }] as [string, Obj]),
    ...[['s1', 'Ciments du Nord'], ['s2', 'Immobilière Carthage'], ['s3', 'Station El Kantaoui']].map(([id, name]) => ['suppliers', { id, name }] as [string, Obj]),
    ['accounts', { id: 'biat', name: 'BIAT', kind: 'banque', opening: 9000, openingDate: '2026-01-01', isDefault: true }],
    ...ventes.map((f, i) => ['documents', facture(f, i)] as [string, Obj]), ...achats.map((x) => ['purchases', achat(x)] as [string, Obj]), ...(o.objets ?? []),
  ] });
  for (const [i, f] of ventes.entries()) {
    const t = C.computeTotals(facture(f, i), co);
    await e.emettre(f.id, t.netToPay.toFixed(3));
    if (f.paye) await e.changer('documents', f.id, { payments: [{ id: `p-${f.id}`, date: f.paye[0], amount: t.netToPay, method: f.paye[1], reference: f.paye[2], accountId: 'biat' }] });
  }
  const ouvrir = (f: BrowserContextOptions & { avant?: (p: Page) => Promise<unknown> } = {}, jeton = moi.jeton, hash = '#/compta') => {
    const { avant, ...x } = f;
    return a.ouvrir(jeton, e.ent, hash, { ...x, avant: async (p) => { await p.context().clock.setFixedTime(LE_18); if (avant) await avant(p); } });
  };
  return { ...e, moi, ouvrir };
}
