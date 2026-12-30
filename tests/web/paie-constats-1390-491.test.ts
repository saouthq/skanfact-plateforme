// La paie, comme les vidéos l'ont montrée (1.390.491) : les jours ouvrables à côté des 26 que la paie paie toujours (43), un contrôle qui manque porte
// son bouton (47), un salaire daté d'avant l'ouverture du compte le dit avant (58). Données inventées, l'horloge au lundi 28/12/2026.
import { describe, expect, it } from 'vitest';
import { GENS, monterBoutique } from './atelier-paie.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const COMPTE: [string, Obj] = ['accounts', { id: 'biat', name: 'BIAT', kind: 'banque', opening: 5000, openingDate: '2026-12-10', isDefault: true }];

describe('la paie, comme les vidéos l\'ont montrée (1.390.491)', () => {
  const a = atelier('paie-constats-491');

  // Novembre n'est pas payé : un salarié sans n° CNSS, un autre sans RIB, et l'entreprise sans n° d'employeur.
  const aPayer = async (qui: string, plus: Obj = {}) => {
    const b = await monterBoutique(a, qui, { societe: { activity: 'commerce', cnss: '', ...plus }, fiches: { ka: { cnss: '' }, sa: { iban: '' } }, objets: [COMPTE] });
    for (const g of GENS) await b.changer('payslips', `p-${g[0]}-11`, { paidDate: '', remisLe: '', ...(plus.paieMode === 'tenue' ? { pourAccordLe: '2026-11-27' } : {}) });
    return b;
  };

  it('le mois dit ses jours ouvrables, et les 26 jours que la paie paie toujours, seulement quand ils diffèrent', async () => {
    const b = await monterBoutique(a, 'Sonia', { mois: [8] });
    const { cx, p, erreurs } = await b.paie('bulletins', 'pointage');
    const dit = async (m: number) => { await p.locator(`.pa-bande [data-p-mois="${m}"]`).click(); await expect.poll(async () => net(await p.locator('#pt-prog .ptj-prog-t b').innerText())).toMatch(m === 11 ? /^Novembre/ : /^Septembre/); return net(await p.locator('#pt-prog .ptj-prog-t .mu').innerText()); };
    expect(await dit(11)).toBe('du 1er au 30 · 25 jours ouvrables · un mois complet en paie toujours 26');
    expect(await dit(9)).toBe('du 1er au 30 · 26 jours ouvrables');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('sans cabinet, la fenêtre des contrôles porte le bouton de ce qui manque, sur sa ligne : l\'employeur mène à sa case, le salarié à sa fiche', async () => {
    const b = await aPayer('Nadia');
    const { cx, p, erreurs } = await b.paie('bulletins', 'bulletins');
    const ouvrir = async () => { await p.locator('#p-sans-voir').click(); await p.locator('#ctl-fen').waitFor(); };
    await ouvrir();
    const ko = p.locator('#ctl-fen li.ko');
    expect((await ko.allInnerTexts()).map(net)).toEqual([
      'N° CNSS de l\'employeur à renseigner sur la fiche de l\'entreprise : chaque bulletin et la déclaration du trimestre le portent Le renseigner',
      'N° CNSS de chaque salarié Karim Belhaj : à demander, avant la déclaration du trimestre Compléter',
      'RIB de chaque salarié payé par virement Sami Khelifi : à demander Compléter']);
    // Le bouton au bout de sa ligne, pas dessous.
    const places = await ko.evaluateAll((l) => l.map((x) => { const t = x.querySelector('.apy-n')?.getBoundingClientRect(), g = x.querySelector('button')?.getBoundingClientRect(); return !!t && !!g && g.left >= t.right - 1 && g.top < t.bottom; }));
    expect(places).toEqual([true, true, true]);
    await ko.nth(1).locator('button').click();
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).toBe('cnss');
    expect(net(await p.locator('#modal-root .modal h2').first().innerText())).toMatch(/^Modifier le salarié/);
    await p.keyboard.press('Escape');
    await p.locator('#modal-root .modal').waitFor({ state: 'detached' });
    await ouvrir();
    await ko.nth(0).locator('button').click();
    await expect.poll(() => p.evaluate(() => `${location.hash} ${(document.activeElement as HTMLInputElement | null)?.name ?? ''}`), { timeout: 15_000 }).toBe('#/parametres/entreprise cnss');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('avec un cabinet, la carte des contrôles a les mêmes boutons, et son explication se lit entière', async () => {
    const b = await aPayer('Karima', { paieMode: 'tenue', paieModeDes: '2020-01' });
    const { cx, p, erreurs } = await b.paie('bulletins', 'bulletins', { viewport: { width: 1180, height: 900 } });
    const ko = p.locator('#p-ctrl li.ko');
    await ko.first().waitFor({ timeout: 20_000 });
    expect((await ko.locator('button').allInnerTexts()).map(net)).toEqual(['Le renseigner', 'Compléter', 'Compléter']);
    expect(net(await p.locator('#p-ctrl').innerText())).not.toContain('À ne pas oublier');
    expect(await ko.locator('small').evaluateAll((l) => l.filter((x) => x.scrollWidth > x.clientWidth + 1).length)).toBe(0);
    await ko.nth(2).locator('button').click();
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).toBe('iban');
    expect(erreurs).toEqual([]);
    await cx.close();
    // Une tablette debout : la phrase de l'employeur y est plus longue que sa ligne, c'est là qu'elle se coupait (mesuré : 541 points pour 492).
    const t = await b.paie('bulletins', 'bulletins', { viewport: { width: 780, height: 1000 } });
    const petites = t.p.locator('#p-ctrl li small');
    await petites.first().waitFor({ timeout: 20_000 });
    expect(await petites.evaluateAll((l) => l.filter((x) => x.scrollWidth > x.clientWidth + 1).length)).toBe(0);
    await t.cx.close();
  }, 120_000);

  it('payer les salaires à une date d\'avant le solde de départ du compte : la fenêtre le dit avant, et se tait à la bonne date', async () => {
    const b = await aPayer('Ines');
    const { cx, p, erreurs } = await b.paie('bulletins', 'payer');
    await p.locator('#p-payer').first().click();
    const dit = p.locator('#ps-avant'), jour = p.locator('#ps .d-txt').first();
    await p.locator('#ps').waitFor();
    expect(await dit.isHidden()).toBe(true);
    await jour.fill('30/11/2026'); await jour.press('Tab');
    await expect.poll(async () => net(await dit.innerText())).toBe('Daté avant le solde de départ de « BIAT » (5 000,000 DT au 10/12/2026) : ce paiement y est déjà compris, et ne le fera pas bouger. Passé après ton relevé de départ ? Corrige sa date.');
    await jour.fill('28/12/2026'); await jour.press('Tab');
    await expect.poll(() => dit.isHidden()).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
