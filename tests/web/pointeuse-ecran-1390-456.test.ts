// 1.390.456 — la pointeuse à l'écran, et les réglages que les barèmes effaçaient (docs/paie.md) :
//   - une journée coupée se lit moment par moment (« 11:00 → 15:00 18:30 → 22:30 »), une nuit au soir où l'on prend son poste ;
//   - l'entrée oubliée d'une nuit se met d'un geste, qui se défait ;
//   - enregistrer les barèmes, ou revenir aux valeurs livrées, garde les équipes, les fériés, la nuit et les rubriques.
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('pointeuse-1390-456');
const TOUS = [0, 1, 2, 3, 4, 5, 6];
const REGLES: Obj = {
  pointageRegle: '2026-01-05', heuresMois: 208, hsMaj1: 25, nuitDebut: '21:00', nuitFin: '05:00', nuitMajoration: 20, retenirRetards: true, offDays: [5],
  equipes: [{ id: 'salle', nom: 'La salle', debut: '11:00', fin: '23:00', jours: TOUS, pointe: 'pointeuse' }, { id: 'nuit', nom: 'La nuit', debut: '22:00', fin: '06:00', jours: TOUS, pointe: 'pointeuse' }],
  feries: [{ date: '2027-05-01', nom: 'Fête du Travail' }], rubriques: { prime: 'Prime de panier' },
};
// Avant-hier et hier : une journée coupée ; une nuit dont l'entrée manque ; un service du soir qui finit après minuit. La nuit d'encore avant est entière : le 2 du
// mois, avant-hier est du mois d'avant, et un mois sans un seul badge n'a rien à régler (la pointeuse n'y était pas encore).
const J3 = jourDe(-3), J2 = jourDe(-2), J1 = jourDe(-1);
const fiche = (id: string, name: string, equipeId: string, badge: string): Obj => ({ id, name, equipeId, badge, position: 'Serveur', grossSalary: 1200, hireDate: '2024-03-10', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', cnss: `1234567-${badge}` });
const pointages = (eid: string, jours: [string, string[]][]): [string, Obj][] => {
  const mois = new Map<string, Obj>();
  for (const [iso, h] of jours) {
    const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), k = `pt-${eid}-${iso.slice(0, 7)}`;
    const t = mois.get(k) ?? { id: k, employeeId: eid, year: y, month: m, jours: {}, hs: {}, badges: {} };
    t.badges[String(Number(iso.slice(8, 10)))] = { h }; mois.set(k, t);
  }
  return [...mois.values()].map((t) => ['timesheets', t]);
};

describe('la pointeuse à l\'écran (1.390.456)', () => {
  const monter = async (qui: string) => {
    const moi = await a.personne(qui);
    const e = await a.entreprise(moi.jeton, { objets: [
      ['employees', fiche('am', 'Amel Riahi', 'salle', '11')], ['employees', fiche('ri', 'Riadh Louati', 'nuit', '12')],
      ...pointages('am', [[J2, ['11:00', '15:00', '18:30', '22:30']], [J1, ['11:04', '15:02', '18:30', '23:45']]]),
      ...pointages('ri', [[J3, ['22:01']], [J2, ['06:02']], [J1, ['06:03', '22:05']], [jourDe(0), ['06:00']]]),
    ] });
    const r = await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, moi.jeton, { changements: [{ collection: '_racine', cle: 'payrollSettings', rang: null, revision: null, contenu: REGLES }] });
    expect(r.statut).toBe(200);
    return { ...moi, ...e };
  };

  it('la journée se lit moment par moment, et l\'entrée oubliée d\'une nuit se met d\'un geste', async () => {
    const e = await monter('pointeuse');
    const { p, erreurs, photo, toast } = await a.ouvrir(e.jeton, e.ent, '#/paie');
    await p.locator('#p-tabs [data-tab="pointage"]').click();
    await p.locator('#ptj-prec').click(); await p.locator('#ptj-prec').click();
    const ligne = (id: string) => p.locator(`#ptj [data-ptj-e="${id}"]`);
    const badges = async (id: string) => net(await ligne(id).locator('.ptj-badw, .ptj-bad').first().innerText());
    await expect.poll(() => badges('am'), { timeout: 15_000 }).toBe('11:00 → 15:00 18:30 → 22:30');
    // Riadh est sorti hier à 6:03 : la nuit d'avant-hier n'a pas son entrée. Le bouton du bas nomme un badge, pas une sortie.
    expect(net(await ligne('ri').innerText())).toContain('sorti à 06:03 le lendemain, pas d\'entrée : à régler');
    await photo('ordinateur');
    await ligne('ri').locator('[data-an-entree]').click();
    await expect.poll(toast).toContain(`Riadh Louati : entrée du ${J2.slice(8)}/${J2.slice(5, 7)} mise à 22:00`);
    await expect.poll(() => badges('ri')).toBe('22:00 → 06:03');
    await p.locator('#toast button').first().click();
    await expect.poll(async () => net(await ligne('ri').innerText())).toContain('pas d\'entrée : à régler');
    // Hier : la nuit commence le soir et finit ce matin ; le service du soir a débordé de 45 minutes.
    await p.locator('#ptj-suiv').click();
    await expect.poll(() => badges('ri')).toBe('22:05 → 06:00');
    expect(await badges('am')).toBe('11:04 → 15:02 18:30 → 23:45');
    expect(erreurs).toEqual([]);
    const tel = await a.ouvrir(e.jeton, e.ent, '#/paie', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await tel.p.locator('#p-tabs [data-tab="pointage"]').click();
    await tel.p.locator('#ptj-prec').click(); await tel.p.locator('#ptj-prec').click();
    await tel.p.locator('#ptj [data-ptj-e="am"]').scrollIntoViewIfNeeded();
    await tel.photo('telephone');
    expect(await tel.p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(tel.erreurs).toEqual([]);
  }, 180_000);

  it('enregistrer les barèmes garde les équipes, les fériés, la nuit et les rubriques ; revenir aux valeurs livrées aussi', async () => {
    const e = await monter('baremes');
    const { p, erreurs } = await a.ouvrir(e.jeton, e.ent, '#/paie');
    const reglages = async () => ((await e.objet('_racine', 'payrollSettings')) as Obj).contenu as Obj;
    const AILLEURS = ['equipes', 'feries', 'nuitDebut', 'nuitFin', 'nuitMajoration', 'retenirRetards', 'offDays', 'rubriques', 'pointageRegle'];
    const ailleurs = (r: Obj) => Object.fromEntries(AILLEURS.map((k) => [k, r[k]]));
    await p.locator('#p-tabs [data-tab="baremes"]').click();
    await p.locator('#rf input[name=leaveDaysPerYear]').fill('21');
    await p.locator('#rf-save').click();
    await expect.poll(async () => (await reglages()).leaveDaysPerYear, { timeout: 15_000 }).toBe(21);
    expect(ailleurs(await reglages())).toEqual(ailleurs(REGLES));
    await p.locator('#rf-reset').click();
    await expect.poll(() => p.locator('#modal-root .modal').last().innerText().then(net)).toContain('Tes équipes, tes horaires et tes jours fériés ne bougent pas.');
    await p.getByRole('button', { name: 'Revenir aux valeurs livrées' }).last().click();
    await expect.poll(async () => (await reglages()).leaveDaysPerYear, { timeout: 15_000 }).toBeUndefined();
    expect(ailleurs(await reglages())).toEqual(ailleurs(REGLES));
    expect(erreurs).toEqual([]);
  }, 120_000);
});
