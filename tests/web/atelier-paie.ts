// Ce que les essais de la Paie partagent depuis la 1.390.464 : une boutique de neuf salariés en trois équipes, quatre mois de bulletins payés,
// un mois de décembre où deux d'entre eux ne sont pas là comme d'habitude. L'horloge du navigateur est au lundi 28/12/2026 : l'essai dit la
// même chose toute l'année.
import type { BrowserContextOptions, Page } from 'playwright-core';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { net, type atelier, type Obj } from './atelier-ventes.ts';

const C = ecranDeLaPlateforme('core.js') as Obj;
export const LE_28 = new Date('2026-12-28T10:00:00+01:00');
const deux = (n: number) => String(n).padStart(2, '0');
// Un RIB à la bonne clé, chacun le sien.
const rib = (n: number) => { const b = `0810012345678901${n}`; return b + String(97n - (BigInt(`${b}00`) % 97n)).padStart(2, '0'); };

// Des salaires qui ne tombent pas ronds une fois divisés : un jour d'absence se lit au millime.
export const GENS: [string, string, string, number, string][] = [
  ['ah', 'Ahmed Jlassi', 'Vendeur', 1100, 'q1'], ['in', 'Ines Gharbi', 'Vendeuse', 980, 'q1'], ['ka', 'Karim Belhaj', 'Vendeur', 1050, 'q1'], ['no', 'Nour Mansouri', 'Caissière', 950, 'q1'],
  ['mo', 'Mourad Trabelsi', 'Magasinier', 1200, 'q2'], ['sa', 'Sami Khelifi', 'Livreur', 1000, 'q2'], ['ya', 'Yassine Dridi', 'Chauffeur livreur', 1150, 'q2'],
  ['le', 'Leila Ferchichi', 'Comptable', 1800, 'q3'], ['ri', 'Rim Bouazizi', 'Assistante', 1300, 'q3']];
export const EQUIPES: Obj[] = [{ id: 'q1', nom: 'La boutique', debut: '09:00', fin: '18:00', jours: [1, 2, 3, 4, 5, 6], pointe: 'main' },
  { id: 'q2', nom: 'Dépôt et livraison', debut: '08:00', fin: '17:00', jours: [1, 2, 3, 4, 5, 6], pointe: 'main' }, { id: 'q3', nom: 'Bureau', debut: '08:30', fin: '17:30', jours: [1, 2, 3, 4, 5], pointe: 'main' }];
// Décembre : Karim absent deux jours et en retard un matin, Yassine malade un mardi et resté plus tard un vendredi.
export const DECEMBRE: Obj[] = [{ id: 't-ka', employeeId: 'ka', year: 2026, month: 12, jours: { 3: 'A', 4: 'A' }, hs: {}, retards: { 10: 20 } }, { id: 't-ya', employeeId: 'ya', year: 2026, month: 12, jours: { 15: 'M' }, hs: { 25: 6 } }];

export interface Boutique { gens?: typeof GENS; fiches?: Record<string, Obj>; societe?: Obj; feuilles?: Obj[]; regles?: Obj; mois?: number[]; objets?: [string, Obj][]; valides?: number }
type Fenetre = BrowserContextOptions & { jour?: Date; avant?: (p: Page) => Promise<unknown> };

export async function monterBoutique(a: ReturnType<typeof atelier>, qui: string, o: Boutique = {}) {
  const moi = await a.personne(qui), gens = o.gens ?? GENS;
  const fiches = gens.map(([id, name, position, grossSalary, equipeId], i): Obj => ({ id, name, position, grossSalary, equipeId, hireDate: '2023-03-10', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'virement', gender: 'm',
    iban: rib(20 + i), cnss: `${12345670 + i}-${10 + i}`, cin: `0511820${i}`, ...(o.fiches?.[id] ?? {}) }));
  const reglages = C.payrollSettings({ payrollSettings: {} });
  const bulletin = (e: Obj, m: number): Obj => {
    const s = { gross: e.grossSalary, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] }, le = `2026-${deux(m)}-28`;
    return { id: `p-${String(e.id)}-${m}`, employeeId: e.id, year: 2026, month: m, ...s, computed: C.computePayslip(e, s, reglages), paidDate: le, accountId: '', method: 'virement', reference: '', issuedAt: le, remisLe: le };
  };
  const e = await a.entreprise(moi.jeton, { ...(o.societe ? { societe: o.societe } : {}), objets: [...fiches.map((f) => ['employees', f] as [string, Obj]),
    ...(o.mois ?? [8, 9, 10, 11]).flatMap((m) => fiches.map((f) => ['payslips', bulletin(f, m)] as [string, Obj])),
    ...(o.feuilles ?? DECEMBRE).map((t) => ['timesheets', t] as [string, Obj]), ...(o.objets ?? [])] });
  const racine: [string, unknown][] = [['payrollSettings', { hsMaj1: 25, heuresMois: 208, pointageRegle: '2026-01-05', equipes: EQUIPES, ...(o.regles ?? {}) }],
    ['joursValides', Array.from({ length: o.valides ?? 19 }, (_, i) => ({ iso: `2026-12-${deux(i + 1)}`, le: `2026-12-${deux(i + 1)}T17:10:00.000Z` }))]];
  const r = await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, moi.jeton, { changements: racine.map(([cle, contenu]) => ({ collection: '_racine', cle, rang: null, revision: null, contenu })) });
  if (r.statut !== 200) throw new Error(`les réglages de la paie : ${String(r.statut)}`);
  // La page de la Paie ouverte sur un onglet, puis sur une de ses vues.
  const paie = async (onglet: string, vue = '', f: Fenetre = {}, jeton = moi.jeton) => {
    const { jour, avant, ...x } = f;
    // Par l'aide d'abord : l'atelier ferme les invitations d'un « Plus tard », et les rappels de la Paie portent le même mot.
    const v = await a.ouvrir(jeton, e.ent, '#/aide', { ...x, avant: async (p) => { await p.context().clock.setFixedTime(jour ?? LE_28); if (avant) await avant(p); } });
    await v.p.evaluate(() => { location.hash = '#/paie'; });
    const { p } = v, lu = async (s: string) => net(await p.locator(s).innerText());
    const aller = async (o2: string, v2 = '') => {
      await p.locator('#p-tabs').waitFor({ timeout: 30_000 });
      if (await p.locator(`#p-tabs [data-tab="${o2}"]`).getAttribute('aria-selected') !== 'true') await p.locator(`#p-tabs [data-tab="${o2}"]`).click();
      if (v2) await p.locator(`#p-sous [data-sous="${v2}"]`).click();
    };
    await aller(onglet, vue);
    return { ...v, lu, aller };
  };
  return { ...e, moi, paie };
}
