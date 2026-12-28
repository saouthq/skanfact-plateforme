// Ce que les essais de « La semaine » (1.390.458) partagent : une petite équipe, ses horaires, ses semaines posées d'avance, et de quoi
// lire une case. Tout part de la semaine d'aujourd'hui : l'essai dit la même chose un lundi, un dimanche ou un 1er janvier.
import type { BrowserContextOptions, Locator, Page } from 'playwright-core';
import { expect } from 'vitest';
import { jourDe, net, type atelier, type Obj } from './atelier-ventes.ts';

export const plus = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const lundiDe = (iso: string) => plus(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
export const LUNDI = lundiDe(jourDe(0));
export const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const court = (iso: string) => `${JOURS[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${iso.slice(8) === '01' ? '1er' : Number(iso.slice(8))}`;
export const jj = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

export const MIDI: Obj = { id: 'M', nom: 'Midi', plages: [['11:00', '15:00']], pause: 0, couleur: 'j' };
export const SOIR: Obj = { id: 'S', nom: 'Soir', plages: [['18:30', '23:00']], pause: 0, couleur: 'i' };
export const REGLES: Obj = { heuresMois: 208, hsMaj1: 25, offDays: [], auPlanning: true, semaineReglee: '2026-01-05', pointageRegle: '2026-01-05', horaires: [MIDI, SOIR] };
// Quatre personnes d'un restaurant. Des salaires qui ne tombent pas ronds une fois divisés : un jour d'absence se lit au millime.
export const GENS: [string, string, Obj?][] = [['am', 'Amel Riahi', { grossSalary: 900 }], ['ch', 'Chokri Ben Salah', { grossSalary: 1500 }], ['ho', 'Houssem Dridi', { grossSalary: 1000 }], ['ta', 'Tarek Jaziri', { grossSalary: 1100 }]];
export const fiche = (id: string, name: string, x: Obj = {}): Obj => ({ id, name, position: 'Serveur', grossSalary: 1000, hireDate: '2024-03-10', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', cnss: `1234567-${10 + [...id].reduce((n, c) => (n + c.charCodeAt(0)) % 89, 0)}`, ...x });

export type Poses = Record<string, Record<string, string[]>>;
// Ce que chacun fait : { personne: { jour: [horaires] } }, rangé dans sa feuille du mois, comme l'écran l'écrit.
export function feuilles(poses: Poses): Obj[] {
  const m = new Map<string, Obj>();
  Object.entries(poses).forEach(([id, J]) => Object.entries(J).forEach(([iso, L]) => {
    const [y, mm, d] = iso.split('-') as [string, string, string], cle = `pt-${id}-${y}-${mm}`;
    const t = m.get(cle) ?? { id: cle, employeeId: id, year: Number(y), month: Number(mm), jours: {}, hs: {}, prevu: {} };
    (t.prevu as Obj)[String(Number(d))] = L; m.set(cle, t);
  }));
  return [...m.values()];
}
// Une semaine à partir d'un lundi : sept listes, lundi d'abord.
export const semaine = (lundi: string, L: string[][]): Record<string, string[]> => Object.fromEntries(L.map((x, z) => [plus(lundi, z), x]));

export async function monter(a: ReturnType<typeof atelier>, qui: string, o: { gens?: [string, string, Obj?][]; regles?: Obj; poses?: Poses; objets?: [string, Obj][]; valides?: string[] } = {}) {
  const moi = await a.personne(qui);
  const e = await a.entreprise(moi.jeton, { objets: [...(o.gens ?? GENS).map(([id, nom, x]) => ['employees', fiche(id, nom, x ?? {})] as [string, Obj]), ...feuilles(o.poses ?? {}).map((t) => ['timesheets', t] as [string, Obj]), ...(o.objets ?? [])] });
  const racine: [string, unknown][] = [['payrollSettings', { ...REGLES, ...(o.regles ?? {}) }], ...(o.valides ? [['joursValides', o.valides.map((iso) => ({ iso, le: `${iso}T20:00:00.000Z` }))] as [string, unknown]] : [])];
  const r = await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, moi.jeton, { changements: racine.map(([cle, contenu]) => ({ collection: '_racine', cle, rang: null, revision: null, contenu })) });
  expect(r.statut).toBe(200);
  const reglages = async () => ((await e.objet('_racine', 'payrollSettings')) as Obj).contenu as Obj;
  // Ce que le serveur garde d'une journée : l'horaire posé, ce qui s'est passé, le code pointé.
  const jour = async (id: string, iso: string) => {
    const t = (await e.objet('timesheets', `pt-${id}-${iso.slice(0, 7)}`))?.contenu as Obj | undefined, d = String(Number(iso.slice(8)));
    return { prevu: t?.prevu?.[d] as string[] | undefined, fait: t?.faits?.[d] as Obj | undefined, code: t?.jours?.[d] as string | undefined };
  };
  const prevus = async (id: string, lundi: string) => { const L: (string[] | undefined)[] = []; for (let z = 0; z < 7; z++) L.push((await jour(id, plus(lundi, z))).prevu); return L; };
  const ouvrir = async (opts: BrowserContextOptions = {}, jeton = moi.jeton) => {
    const v = await a.ouvrir(jeton, e.ent, '#/paie', opts);
    await v.p.locator('#p-tabs [data-tab="pointage"]').click();
    await v.p.locator('#p-sous [data-sous="pt-semaine"]').click();
    await v.p.locator('#ls').waitFor({ timeout: 15_000 });
    return { ...v, ...gestes(v.p) };
  };
  return { ...moi, ...e, reglages, jour, prevus, ouvrir };
}

// Une case, ce qu'elle dit ; la fenêtre ouverte ; glisser d'un endroit à l'autre comme à la main.
export function gestes(p: Page) {
  const la = (id: string, iso: string) => p.locator(`#ls [data-c="${id}|${iso}"]`);
  const dit = async (id: string, iso: string) => net(await la(id, iso).innerText());
  const attendre = (id: string, iso: string, texte: string) => expect.poll(() => dit(id, iso), { timeout: 10_000, message: `${id}, ${iso}` }).toBe(texte);
  const fen = p.locator('.modal.ls-fen');
  const milieu = async (x: Locator) => { const b = await x.boundingBox(); if (!b) throw new Error('rien à cet endroit'); return [b.x + b.width / 2, b.y + b.height / 2] as [number, number]; };
  const glisser = async (de: Locator, ...vers: Locator[]) => {
    const [x, y] = await milieu(de); await p.mouse.move(x, y); await p.mouse.down();
    for (const v of vers) { const [u, w] = await milieu(v); await p.mouse.move(u, w, { steps: 8 }); }
    await p.mouse.up();
  };
  return { la, dit, attendre, fen, glisser };
}
