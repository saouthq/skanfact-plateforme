// 1.390.457 — ce qu'on change dans une équipe vaut à partir d'un jour (docs/paie.md, « La semaine ») :
//   - passer quelqu'un d'une équipe à l'autre, sur sa fiche, garde ses jours d'avant (sa majoration de nuit s'effaçait) ;
//   - changer les heures d'une équipe, la supprimer, ou fermer le samedi, aussi ; « depuis toujours » corrige une erreur ;
//   - « La journée » montre l'horaire de CE jour-là ; tout se défait.
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('equipes-1390-457');
const TOUS = [0, 1, 2, 3, 4, 5, 6];
const J = (n: number) => jourDe(n), jj = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const REGLES: Obj = {
  pointageRegle: '2026-01-05', heuresMois: 208, hsMaj1: 25, offDays: [],
  equipes: [{ id: 'nuit', nom: 'La nuit', debut: '22:00', fin: '06:00', jours: TOUS, pointe: 'main' }, { id: 'jour', nom: 'La boutique', debut: '08:00', fin: '16:00', jours: TOUS, pointe: 'main' }],
};
const fiche = (id: string, name: string, x: Obj = {}): Obj => ({ id, name, position: 'Boulanger', grossSalary: 1200, hireDate: '2024-03-10', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', cnss: `1234567-${id === 'ka' ? 11 : 12}`, ...x });

describe('les équipes datées (1.390.457)', () => {
  const monter = async (qui: string, servi = true) => {
    const moi = await a.personne(qui);
    const e = await a.entreprise(moi.jeton, { objets: [['employees', fiche('ka', 'Karim Zouari', { equipeId: 'nuit' })], ['employees', fiche('am', 'Amel Riahi')]] });
    // Une journée déjà validée : le pointage a servi, un changement se date.
    const racine: [string, unknown][] = [['payrollSettings', REGLES], ...(servi ? [['joursValides', [{ iso: J(-9), le: `${J(-9)}T20:00:00.000Z` }]] as [string, unknown]] : [])];
    const r = await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, moi.jeton, { changements: racine.map(([cle, contenu]) => ({ collection: '_racine', cle, rang: null, revision: null, contenu })) });
    expect(r.statut).toBe(200);
    const reglages = async () => ((await e.objet('_racine', 'payrollSettings')) as Obj).contenu as Obj, salarie = async (id: string) => ((await e.objet('employees', id)) as Obj).contenu as Obj;
    return { ...moi, ...e, reglages, salarie };
  };

  it('changer quelqu\'un d\'équipe sur sa fiche garde ses jours d\'avant, et « La journée » dit l\'horaire de ce jour-là', async () => {
    const e = await monter('equipefiche');
    const { p, erreurs, photo } = await a.ouvrir(e.jeton, e.ent, '#/salarie/ka');
    await p.locator('#edit-emp').click();
    await p.locator('#ef [name=equipeId]').selectOption('jour');
    await p.locator('#ef-eq-l').waitFor({ state: 'visible' });
    expect(await p.locator('#ef-eq-l [name=equipeDes]').inputValue()).toBe(J(0));
    await p.locator('#ef-eq-l .d-txt').scrollIntoViewIfNeeded();
    await photo('fiche');
    await p.locator('#ok').click();
    await expect.poll(async () => (await e.salarie('ka')).equipesDatees, { timeout: 15_000 }).toEqual([{ des: J(0), equipe: 'jour', avant: 'nuit' }]);
    expect((await e.salarie('ka')).equipeId).toBe('jour');
    // La fiche le dit ; la journée d'hier garde la nuit, celle d'aujourd'hui a la boutique.
    await expect.poll(async () => net(await p.locator('.pa-dl').first().innerText()), { timeout: 15_000 }).toContain(`depuis le ${jj(J(0))} (avant : La nuit)`);
    await p.evaluate(() => { location.hash = '#/paie'; });
    await p.locator('#p-tabs [data-tab="pointage"]').click();
    // (1.390.464) L'horaire de l'équipe se lit à son titre ; il ne se redit plus sous chaque nom.
    const equipe = p.locator('#ptj .ptj-eq', { has: p.locator('[data-ptj-e="ka"]') }).locator('.ptj-eq-t');
    await expect.poll(async () => net(await equipe.innerText()), { timeout: 15_000 }).toBe('La boutique 08:00 – 16:00 · à la main');
    await p.locator('#ptj-prec').click();
    await expect.poll(async () => net(await equipe.innerText())).toBe('La nuit 22:00 – 06:00 · à la main');
    expect(net(await p.locator('#ptj').innerText())).toContain('La nuit 22:00 – 06:00 · à la main');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('les heures d\'une équipe, sa suppression et les jours de l\'entreprise se datent ; « depuis toujours » corrige une erreur', async () => {
    const e = await monter('equipefenetre');
    const { p, erreurs, photo, toast } = await a.ouvrir(e.jeton, e.ent, '#/paie');
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('[data-sous="pointage"]').first().click();
    await p.locator('[data-sous="pt-horaires"]').first().click();
    const ouvrir = async (id: string) => { await p.locator(`[data-eq-mod="${id}"]`).click(); await p.locator('#eq').waitFor(); };
    await ouvrir('nuit');
    expect(await p.locator('#eq [name=toujours]').isChecked()).toBe(false);
    await p.locator('#eq [name=debut]').fill('21:00');
    await expect.poll(async () => net(await p.locator('#eq-dit').innerText())).toContain(`Les jours d'avant le ${jj(J(0))}/${J(0).slice(0, 4)} gardent leurs horaires.`);
    await photo('equipe');
    await p.locator('#eq-ok').click();
    const nuit = async () => ((await e.reglages()).equipes as Obj[]).find((q) => q.id === 'nuit') as Obj;
    await expect.poll(async () => [(await nuit()).debut, ((await nuit()).avant as Obj[] | undefined)?.map((v) => [v.jusqua, v.debut])], { timeout: 15_000 }).toEqual(['21:00', [[J(-1), '22:00']]]);
    await expect.poll(async () => net(await p.locator('tr[data-eq="nuit"]').innerText())).toContain(`jusqu'au ${jj(J(-1))} : 22:00 – 06:00`);
    // Un nom changé seul ne date rien ; « depuis toujours » efface les heures d'avant.
    await ouvrir('nuit');
    await p.locator('#eq [name=nom]').fill('Le fournil');
    await p.locator('#eq-ok').click();
    await expect.poll(async () => [(await nuit()).nom, ((await nuit()).avant as Obj[]).length]).toEqual(['Le fournil', 1]);
    await ouvrir('nuit');
    await p.locator('#eq [name=debut]').fill('20:30');
    await p.locator('#eq [name=toujours]').check();
    await p.locator('#eq-ok').click();
    await expect.poll(async () => [(await nuit()).debut, (await nuit()).avant ?? null]).toEqual(['20:30', null]);
    // Supprimée : elle ne se propose plus, et les jours d'avant se lisent encore avec elle. « Annuler » la remet.
    await ouvrir('nuit');
    await p.locator('#eq-del').click();
    await expect.poll(async () => [(await nuit()).retiree, (await e.salarie('ka')).equipesDatees]).toEqual([true, [{ des: J(0), equipe: '', avant: 'nuit' }]]);
    expect([await p.locator('tr[data-eq="nuit"]').count(), await toast()]).toEqual([0, expect.stringContaining(`à partir du ${jj(J(0))}, les siens suivent les horaires de l'entreprise`)]);
    await p.locator('#toast button').first().click();
    await expect.poll(async () => [(await nuit()).retiree ?? null, (await e.salarie('ka')).equipeId, (await e.salarie('ka')).equipesDatees ?? null]).toEqual([null, 'nuit', null]);
    // L'entreprise ferme un jour de plus : les semaines d'avant ne changent pas.
    const demain = new Date(`${J(1)}T00:00:00Z`).getUTCDay();
    await p.locator(`#pt-h [data-jour="${demain}"]`).click();
    await expect.poll(async () => net(await p.locator('#pt-h-dit').innerText())).toContain(`Les jours d'avant le ${jj(J(0))}/${J(0).slice(0, 4)} ne changent pas.`);
    await photo('entreprise');
    await p.locator('#pt-h-ok').click();
    await expect.poll(async () => { const r = await e.reglages(); return [r.offDays, r.joursAvant]; }, { timeout: 15_000 }).toEqual([[demain], [{ jusqua: J(-1), offDays: [], auPlanning: false }]]);
    expect(erreurs).toEqual([]);
  }, 240_000);

  it('tant que rien n\'est validé ni payé, on règle encore : rien ne se date', async () => {
    const e = await monter('equipeneuve', false);
    const { p, erreurs } = await a.ouvrir(e.jeton, e.ent, '#/salarie/ka');
    await p.locator('#edit-emp').click();
    await p.locator('#ef [name=equipeId]').selectOption('jour');
    expect(await p.locator('#ef-eq-l').isVisible()).toBe(false);
    await p.locator('#ok').click();
    await expect.poll(async () => [(await e.salarie('ka')).equipeId, (await e.salarie('ka')).equipesDatees ?? null], { timeout: 15_000 }).toEqual(['jour', null]);
    await p.evaluate(() => { location.hash = '#/paie'; });
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('[data-sous="pointage"]').first().click();
    await p.locator('[data-sous="pt-horaires"]').first().click();
    expect(await p.locator('#pt-h-des').isVisible()).toBe(false);
    await p.locator('[data-eq-mod="jour"]').click();
    expect(await p.locator('#eq [name=toujours]').isChecked()).toBe(true);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
