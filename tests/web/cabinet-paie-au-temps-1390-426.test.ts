// Payé à la journée ou à l'heure, vu du Cabinet (1.390.426 ; docs/paie.md), à la souris, écran ET serveur :
//   - un client sur SkanFact : l'équipe dit le prix d'une journée, la grille compte les jours et les heures payés, « Préparer »
//     établit ceux qui sont pointés et nomme l'autre, dont le nombre se tape ; un jour d'absence de plus, et le bulletin se reprend ;
//   - un dossier tenu : la fiche se remplit « par jour » ou « par heure », ce que ferait un mois complet se lit avant d'enregistrer.
// Novembre 2026, lu le 27 : vingt-cinq jours de travail (les dimanches 1, 8, 15, 22 et 29).

import path from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boutonTenu } from './outils-bouton.ts';
import { IPHONE, ORDINATEUR, PHOTOS, monterTelephone, net, type Ecran } from './outils-telephone.ts';

let t: Awaited<ReturnType<typeof monterTelephone>>;
beforeAll(async () => { t = await monterTelephone('cab-au-temps'); }, 180_000);
afterAll(async () => { await t?.fermer(); });

const LE_27 = new Date('2026-11-27T09:00:00Z');
const fiche = (id: string, name: string, plus: Record<string, unknown>) => ['employees', { id, name, hireDate: '2025-03-10', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', position: 'Ouvrier', primes: [], ...plus }] as [string, Record<string, unknown>];
const photo = (p: Page, nom: string) => p.screenshot({ path: path.join(PHOTOS, `cab-au-temps-${nom}.png`), animations: 'disabled' });
const lu = (p: Page, sel: string) => p.locator(sel).first().textContent().then((x) => net(x ?? ''));
const nombre = (v: unknown) => (v && typeof v === 'object' ? Number((v as Record<string, unknown>)['~n']) : Number(v));

const ouvrir = async (jeton: string, cabinet: string, ent: string, e: Ecran = ORDINATEUR) => {
  const cx = await t.navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: e.doigt, hasTouch: e.doigt });
  await cx.clock.setFixedTime(LE_27);
  await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
  const p = await cx.newPage();
  const erreurs: string[] = [];
  p.on('pageerror', (x) => erreurs.push(x.message));
  await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/paie/2026`);
  await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
  await t.plusTard(p);
  await p.locator('#pa-mois').waitFor({ timeout: 15_000 });
  await p.locator('#pa-mois').selectOption('11');
  return { cx, p, erreurs };
};
// Le pointage s'ouvre de la frise du mois.
const allerAuPointage = async (p: Page) => { await p.locator('.pa-so [data-pa-vue="mois"]').click(); await p.locator('#pa-frise li[data-pa-vue="pointage"]').click(); await p.locator('#pt-grille').waitFor(); };
const paie = async (jeton: string, ent: string, collection: string) => ((await t.api('GET', `/entreprises/${ent}/paie/dossier`, jeton)).objets as { collection: string; contenu: Record<string, unknown> }[]).filter((o) => o.collection === collection).map((o) => o.contenu);

describe('payé à la journée ou à l\'heure, au Cabinet', () => {
  it('un client sur SkanFact : la grille compte, « Préparer » établit les pointés et nomme l\'autre, le bulletin suit le pointage', async () => {
    const a = await t.artisan();
    const pt = (employeeId: string, plus: Record<string, unknown>) => ['timesheets', { id: `pt-${employeeId}`, employeeId, year: 2026, month: 11, jours: {}, hs: {}, ...plus }] as [string, Record<string, unknown>];
    await t.ecrire(a, [fiche('karim', 'Karim Jaziri', { payeAu: 'jour', taux: 45.123, grossSalary: 1173.198 }), fiche('ibrahim', 'Ibrahim Zouari', { payeAu: 'heure', taux: 2.667, grossSalary: 554.736 }),
      fiche('nadia', 'Nadia Ben Salah', { grossSalary: 880.125 }), fiche('salma', 'Salma Gharbi', { payeAu: 'jour', taux: 38.25, grossSalary: 994.5 }),
      pt('karim', { jours: { 12: 'A', 17: 'D' } }), pt('ibrahim', { heures: { 10: 6.5 } })]);
    const c = await t.comptable(a, true, ['comptabilite', 'declarations', 'paie']);
    await t.api('POST', `/entreprises/${a.ent}/compta/exercices`, c.jeton, { annee: 2026, ouverture: [] });
    const { cx, p, erreurs } = await ouvrir(c.jeton, c.cabinet, a.ent);

    await p.locator('.pa-so [data-pa-vue="salaries"]').click();
    await expect.poll(() => lu(p, '#pa-sal-liste')).toContain('45,123 DTpar jour · le mois 1 173,198 DT');
    expect(await lu(p, '#pa-sal-liste')).toContain('2,667 DTpar heure · le mois 554,736 DT');
    await photo(p, 'equipe');

    // Octobre, que personne n'a pointé : d'un geste, la salariée au mois ; les trois autres attendent leur nombre, dit avant.
    await p.locator('.pa-so [data-pa-vue="mois"]').click();
    await p.locator('#pa-mois').selectOption('10');
    await p.locator('#pa-sans-pt').click();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(() => fen.textContent().then((x) => net(x ?? ''))).toContain('à la journée ou à l\'heure, et le mois n\'est pas pointé. Pointe-les, ou tape leur nombre sur « + Un bulletin… ».');
    await photo(p, 'preparer');
    await fen.locator('.btn-primary').click();
    await expect.poll(async () => (await paie(c.jeton, a.ent, 'payslips')).map((x) => [x.employeeId, x.month]), { timeout: 15_000 }).toEqual([['nadia', 10]]);
    await p.locator('#pa-mois').selectOption('11');

    await allerAuPointage(p);
    const ligne = (nom: string) => p.locator('#pt-grille tr', { hasText: nom });
    await expect.poll(() => ligne('Karim').locator('[data-pt-payes]').textContent()).toBe('23,5');
    expect(await ligne('Ibrahim').locator('[data-pt-payes]').textContent()).toBe('198,5');
    await ligne('Karim').locator('.pt-c[data-pt="19"]').focus();
    await p.keyboard.press('a');
    await expect.poll(() => ligne('Karim').locator('[data-pt-payes]').textContent()).toBe('22,5');
    await photo(p, 'grille');

    // Les bulletins de novembre, l'un après l'autre : chacun part de ce que son mois compte.
    const bulletins = async () => (await paie(c.jeton, a.ent, 'payslips')).filter((x) => x.month === 11).map((x) => [x.employeeId, nombre(x.gross), nombre((x.temps as Record<string, unknown> | undefined)?.nombre)]).sort();
    await p.locator('#pa-bulletin').first().click();
    const ok = p.locator('.modal:has(#bf) #ok'), qui = p.locator('#bf [name=salarieId]'), nb = p.locator('#bf-nombre');
    await qui.selectOption({ label: 'Karim Jaziri' });
    await expect.poll(() => nb.inputValue()).toBe('22,5');
    expect([await p.locator('#bf-taux-t').inputValue(), net(await p.locator('#bf-brut-t').inputValue())]).toEqual(['45,123', '1 015,268']);   // 22,5 × 45,123 = 1 015,267 5
    expect(await lu(p, '#bf-mois-note')).toContain('Le pointage de novembre compte 22,5 journées travaillées');
    expect(await p.locator('#bf [name=brut]').isVisible()).toBe(false);
    await photo(p, 'bulletin');
    await nb.fill('20');
    await expect.poll(() => p.locator('#bf-brut-t').inputValue().then(net)).toBe('902,460');
    expect(await lu(p, '#bf-mois-note')).toBe('Tapé à la main : le pointage en compte 22,5. Le reprendre');
    expect(await boutonTenu(p.locator('#bf-reprendre'), (b) => b.click())).toBe(true);   // la case quittée se relit : la phrase ne se refait pas sous la main
    await expect.poll(() => nb.inputValue()).toBe('22,5');
    await ok.click();
    await expect.poll(bulletins, { timeout: 15_000 }).toEqual([['karim', 1015.268, 22.5]]);
    // Personne n'a pointé Salma : la case est vide, le calendrier se met d'un geste, un nombre qui ne se lit pas ne s'enregistre pas.
    await p.locator('#pa-bulletin').first().click();
    await qui.selectOption({ label: 'Salma Gharbi' });
    await expect.poll(() => nb.inputValue()).toBe('');
    expect(await lu(p, '#bf-mois-note')).toBe('Novembre n\'est pas pointé : tape ses jours. Le calendrier en compte 25. Mettre 25');
    expect(await ok.isDisabled()).toBe(true);
    expect(await lu(p, '#bf-apercu')).toBe('Net à payer — — il se calcule dès que tu tapes ses jours.');
    await photo(p, 'bulletin-vide');
    await nb.fill('trois');
    expect(await ok.isDisabled()).toBe(true);
    await nb.fill('');
    await p.locator('#bf-reprendre').click();
    await expect.poll(() => p.locator('#bf-brut-t').inputValue().then(net)).toBe('956,250');
    // À la main, une salariée payée au mois retrouve ses trois cases.
    await qui.selectOption({ label: 'Nadia Ben Salah' });
    expect([await nb.isVisible(), await p.locator('#bf [name=brut]').inputValue()]).toEqual([false, '880,125']);
    await qui.selectOption({ label: 'Salma Gharbi' });
    await p.locator('#bf-reprendre').click();
    await ok.click();
    await expect.poll(async () => (await bulletins()).at(-1), { timeout: 15_000 }).toEqual(['salma', 956.25, 25]);

    // Un jour d'absence de plus : le bulletin ne suit plus le pointage, et le reprend d'un geste.
    await allerAuPointage(p);
    await ligne('Karim').locator('.pt-c[data-pt="24"]').focus();
    await p.keyboard.press('a');
    await expect.poll(() => lu(p, '#pt-ecarts')).toContain('Karim Jaziri');
    await photo(p, 'ecart');
    await p.locator('#pt-ecarts [data-pt-reprendre]').click();
    // 21,5 × 45,123 = 970,144 5.
    await expect.poll(async () => (await bulletins()).find((x) => x[0] === 'karim'), { timeout: 15_000 }).toEqual(['karim', 970.145, 21.5]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('un dossier tenu : la fiche « par jour », « par heure », ce que fait un mois complet ; au téléphone, rien ne dépasse', async () => {
    const a = await t.artisan();
    const c = await t.comptable(a, false);
    const ent = String((await t.api('POST', `/cabinets/${c.cabinet}/dossiers`, c.jeton, { raisonSociale: 'Café des Arts' })).entreprise);
    await t.api('POST', `/entreprises/${ent}/compta/exercices`, c.jeton, { annee: 2026, ouverture: [] });
    await t.api('POST', `/entreprises/${ent}/paie/dossier`, c.jeton, { changements: [{ collection: 'employees', cle: 's1', rang: null, revision: null, contenu: { id: 's1', name: 'Ibrahim Zouari', grossSalary: 520, hireDate: '2025-01-01', contract: 'cdi', active: true } }] });
    const { cx, p, erreurs } = await ouvrir(c.jeton, c.cabinet, ent);
    await p.locator('.pa-so [data-pa-vue="salaries"]').click();
    await p.locator('#pa-sal-liste tr[data-sal]').first().click();
    await p.locator('#pa-sal-modifier').click();
    const au = p.locator('#sf [name=payeAu]'), brut = p.locator('#sf [name=brut]');
    expect(await lu(p, '#sf-sal-dit')).toBe('Le même brut chaque mois ; une absence non payée s\'en retire.');
    await au.selectOption('jour');
    // 520 sur 26 jours : 20 la journée, proposés ; le reste se tape.
    expect(await brut.inputValue()).toBe('20,000');
    await brut.fill('45,123');
    await expect.poll(() => lu(p, '#sf-sal-dit')).toContain('1 173,198');
    await photo(p, 'fiche-jour');
    await au.selectOption('heure');
    await brut.fill('2,667');
    await expect.poll(() => lu(p, '#sf-sal-dit')).toContain('554,736');
    await photo(p, 'fiche-heure');
    await p.locator('.modal:has(#sf) .btn-primary').last().click();
    await expect.poll(async () => { const s = (await paie(c.jeton, ent, 'employees'))[0]; return [s?.payeAu, nombre(s?.taux), nombre(s?.grossSalary)]; }, { timeout: 15_000 }).toEqual(['heure', 2.667, 554.736]);
    expect(erreurs).toEqual([]);
    await cx.close();

    const tel = await ouvrir(c.jeton, c.cabinet, ent, IPHONE);
    await tel.p.locator('.pa-so [data-pa-vue="salaries"]').click();
    await photo(tel.p, 'tel-equipe');
    await tel.p.locator('#pa-sal-liste tr[data-sal]').first().click();
    await tel.p.locator('#pa-sal-modifier').click();
    await tel.p.locator('#sf').waitFor();
    await tel.p.locator('#sf [name=payeAu]').scrollIntoViewIfNeeded();
    await photo(tel.p, 'tel-fiche');
    expect(await tel.p.evaluate(() => { const m = document.querySelector('#modal-root .modal'); return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, m ? m.scrollWidth - m.clientWidth : 0); })).toBeLessThanOrEqual(1);
    expect(tel.erreurs).toEqual([]);
    await tel.cx.close();
  }, 200_000);
});
