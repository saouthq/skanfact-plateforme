// La paie d'une petite équipe (Skander, 23/12/2026 ; docs/cadrage/16-module-personnel.md § 3.7) :
//   - jusqu'à cinq salariés, quand l'entreprise n'a jamais pointé, la page s'ouvre sur « Le mois » ; à six, ou dès qu'on pointe,
//     sur « Aujourd'hui » ;
//   - les bulletins du mois en cours se préparent avant le 25, d'un bouton ordinaire, en disant ce qui peut encore changer ; un
//     mois à venir, jamais.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
const [AN = '', MOIS = ''] = jour().split('-');
const salarie = (n: number) => ({ id: `e${n}`, name: ['Ahmed Trabelsi', 'Ines Gharbi', 'Walid Ben Ali', 'Sana Jlassi', 'Karim Riahi', 'Nour Hamdi'][n - 1], position: 'Vendeur', hireDate: `${AN}-${MOIS}-01`, grossSalary: 1234.567, contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', createdAt: n });

describe('la paie d\'une petite équipe', () => {
  let t: Outil;
  beforeAll(async () => { t = await monterTelephone('paie-petite'); }, 180_000);
  afterAll(async () => { await t?.fermer(); });
  // La paie ouverte le 10 du mois : l'horloge de la page est posée, l'essai dit la même chose quel que soit le jour.
  const paie = async (a: Artisan) => {
    const o = await t.ouvrir(a, '#/dashboard', ORDINATEUR);
    await o.p.clock.setFixedTime(new Date(`${AN}-${MOIS}-10T10:00:00+01:00`));
    await o.p.evaluate(() => { location.hash = '#/paie'; });
    await o.p.locator('#p-tabs').waitFor({ timeout: 30_000 });
    return o;
  };
  const actif = (p: Awaited<ReturnType<typeof paie>>['p']) => p.locator('#p-tabs .active, #p-tabs [aria-selected="true"], #p-tabs .on').first().innerText().then(net);

  it('deux salariés jamais pointés : la page s\'ouvre sur « Le mois », et les bulletins se préparent le 10', async () => {
    const a = await t.artisan([['employees', salarie(1)], ['employees', salarie(2)]]);
    const { cx, p, erreurs } = await paie(a);
    expect(await actif(p)).toMatch(/^Le mois/);
    await expect.poll(async () => net(await p.locator('#p-25-b').innerText().catch(() => '')), { timeout: 15_000 })
      .toMatch(/^Tu peux déjà préparer les bulletins (de |d')\S+, mais ils peuvent encore changer D'ici le \d\d, une absence, des heures en plus, une prime, une avance ou un départ change un montant\./);
    // Le geste est là, sans être le bouton vert.
    const etablir = p.locator('#p-gen');
    expect([net(await etablir.innerText()), (await etablir.getAttribute('class'))?.includes('btn-primary')]).toEqual(['Établir les 2 bulletins', false]);
    await photo(p, 'paie-avant-25');
    await etablir.click();
    // La question le redit, avec les salariés et leurs montants.
    await expect.poll(async () => net(await p.locator('#p-etab-encours').innerText().catch(() => ''))).toMatch(/n'est pas fini\. D'ici le \d\d, une absence, .* Le bulletin le signalera, avec le bouton qui le met à jour\.$/);
    expect(await p.locator('#p-etab-liste tbody tr').count()).toBe(2);
    await photo(p, 'paie-avant-25-question');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as { collection: string }[]).filter((o) => o.collection === 'payslips').length, { timeout: 15_000 }).toBe(2);
    // Un mois à venir ne se prépare pas.
    if (Number(MOIS) < 12) {
      await p.locator(`#p-mois [data-p-mois="${Number(MOIS) + 1}"]`).click({ timeout: 5_000 }).catch(() => undefined);
      expect(await p.locator('#p-gen').count()).toBe(0);
    }
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('à six salariés, ou dès qu\'on a pointé une fois, elle s\'ouvre sur « Aujourd\'hui »', async () => {
    const six = await t.artisan([1, 2, 3, 4, 5, 6].map((n) => ['employees', salarie(n)] as [string, Record<string, unknown>]));
    const o6 = await paie(six);
    expect(await actif(o6.p)).toMatch(/^Aujourd'hui/);
    await o6.cx.close();
    const pointe = await t.artisan([['employees', salarie(1)], ['timesheets', { id: 't1', employeeId: 'e1', year: Number(AN), month: Number(MOIS), jours: { 3: { s: 'P' } } }]]);
    const op = await paie(pointe);
    expect(await actif(op.p)).toMatch(/^Aujourd'hui/);
    expect([...o6.erreurs, ...op.erreurs]).toEqual([]);
    await op.cx.close();
  }, 120_000);
});
