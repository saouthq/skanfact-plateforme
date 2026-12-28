// Ce que les essais de « Le mois » (Comptabilité, 1.390.460) partagent : un studio qui tient ses comptes seul, douze mois à des états
// différents, deux salariés. L'horloge du navigateur est au 27/12/2026 : l'essai dit la même chose toute l'année.
import type { BrowserContextOptions, Page } from 'playwright-core';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import type { atelier, Obj } from './atelier-ventes.ts';

const C = ecranDeLaPlateforme('core.js') as Obj;
export const LE_27 = new Date('2026-12-27T10:00:00+01:00');
const r3 = (n: number) => Math.round(n * 1000 + 1e-6) / 1000;

// Les ventes et les achats, hors taxes : des montants qui ne tombent pas ronds, une somme fausse se lit au millime.
const VENTES: [string, string, number][] = [['0109', '2026-01-09', 1840.5], ['0312', '2026-03-12', 2210.25], ['0608', '2026-06-08', 1975.4], ['0811', '2026-08-11', 3200], ['0910', '2026-09-10', 4120.75], ['1008', '2026-10-08', 5230.4],
  ['1103', '2026-11-03', 640], ['1109', '2026-11-09', 585.5], ['1118', '2026-11-18', 719.5], ['1125', '2026-11-25', 520], ['1205', '2026-12-05', 980.4]];
const ACHATS: [string, string, number, number, boolean][] = [['a08', '2026-08-06', 610.3, 19, true], ['a10', '2026-10-06', 840.2, 19, true], ['a1', '2026-11-04', 1000, 19, false], ['a2', '2026-11-12', 420, 19, false], ['a3', '2026-11-19', 200, 19, false],
  ['a4', '2026-11-21', 500.224, 0, true], ['a5', '2026-11-27', 210, 0, true]];
export const SALARIES: [string, string, number][] = [['e1', 'Amel Jaziri', 1450], ['e2', 'Hatem Sfar', 1180]];
const PAIE = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];

export interface Studio { societe?: Obj; objets?: [string, Obj][]; clos?: string; deposees?: string[]; sansPaie?: boolean; sansPieces?: boolean; ventes?: typeof VENTES; achats?: typeof ACHATS }
type Fenetre = BrowserContextOptions & { jour?: Date; avant?: (p: Page) => Promise<unknown> };

// `clos` : le dernier jour clôturé ; `deposees` : les dates limites des déclarations marquées déposées.
export async function monterStudio(a: ReturnType<typeof atelier>, qui: string, o: Studio = {}) {
  const moi = await a.personne(qui), ventes = o.sansPieces ? [] : o.ventes ?? VENTES, achats = o.sansPieces ? [] : o.achats ?? ACHATS, paie = o.sansPaie || o.sansPieces ? [] : PAIE, reglages = C.payrollSettings({ payrollSettings: { tfpRate: 1, foprolosRate: 1 } });
  // Hors du régime réel, ses factures partent sans TVA.
  const regime = String(o.societe?.taxRegime ?? 'reel'), taux = regime === 'reel' ? 19 : 0;
  const gens = SALARIES.map(([id, name, grossSalary]) => ({ id, name, grossSalary, hireDate: '2026-07-01', active: true }));
  const e = await a.entreprise(moi.jeton, { ...(o.societe ? { societe: o.societe } : {}), objets: [
    ['clients', { id: 'c1', name: 'Hôtel Marhaba' }], ['suppliers', { id: 's1', name: 'Papeterie Essalem' }], ['accounts', { id: 'biat', name: 'BIAT', kind: 'banque', opening: 5000, openingDate: '2026-01-01', isDefault: true }],
    ...ventes.map(([id, date, ht], i) => ['documents', { id: `f${id}`, type: 'facture', number: '', status: 'brouillon', clientId: 'c1', date, dueDate: date, createdAt: 10 + i, currency: 'DT', regimeTva: regime, applyStamp: true, stampFee: 1, discountRate: 0,
      withholdingRate: 0, exchangeRate: '', payments: [], lines: [{ label: 'Création graphique', description: '', qty: 1, unit: '', unitPrice: ht, vatRate: taux }] }] as [string, Obj]),
    ...achats.map(([id, date, ht, vatRate, joint]) => ['purchases', { id, kind: 'facture', number: `PE-${id}`, date, dueDate: date, supplierId: 's1', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [],
      attachments: joint ? [{ id: `j-${id}`, name: `${id}.pdf`, file: `${id}.pdf` }] : [], lines: [{ label: 'Fournitures', qty: 1, unitPrice: ht, vatRate, destination: 'charge', deductible: vatRate > 0 }] }] as [string, Obj]),
    ...(paie.length ? [['_racine', { id: 'payrollSettings', tfpRate: 1, foprolosRate: 1 }] as [string, Obj]] : []),
    ...(paie.length ? gens.map((g) => ['employees', g] as [string, Obj]) : []),
    ...paie.flatMap((m) => gens.map((g) => { const saisie = { gross: g.grossSalary, year: Number(m.slice(0, 4)), month: Number(m.slice(5)) }; return ['payslips', { id: `b-${m}-${g.id}`, employeeId: g.id, ...saisie, computed: C.computePayslip(g, saisie, reglages), paidDate: '', method: 'virement', issuedAt: 1 }] as [string, Obj]; })),
    ...(o.deposees ?? []).map((j) => ['fiscalFilings', { id: `tva@${j}`, at: 1 }] as [string, Obj]), ...(o.objets ?? []),
  ] });
  for (const [id, , ht] of ventes) await e.emettre(`f${id}`, r3(ht + r3(ht * taux / 100) + 1).toFixed(3));
  if (o.clos) await a.admin.query(`insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, '_racine', 'closedUntil', to_jsonb($2::text)) on conflict (entreprise, collection, cle) do update set contenu = excluded.contenu`, [e.ent, o.clos]);
  const ouvrir = (f: Fenetre = {}, jeton = moi.jeton, hash = '#/compta') => {
    const { jour, avant, ...x } = f;
    return a.ouvrir(jeton, e.ent, hash, { ...x, avant: async (p) => { await p.context().clock.setFixedTime(jour ?? LE_27); if (avant) await avant(p); } });
  };
  // La page ouverte sur « Le mois », son écran arrivé.
  const mois = async (f: Fenetre = {}, jeton = moi.jeton) => { const v = await ouvrir(f, jeton); await v.p.locator('.cm-bande').waitFor({ timeout: 20_000 }); return v; };
  return { ...e, moi, ouvrir, mois };
}
