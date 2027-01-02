// Payé à la journée ou à l'heure (1.390.426 ; docs/paie.md), à la souris, écran ET serveur :
//   - la fiche dit « par jour », ce que ferait un mois complet, et garde le prix ;
//   - la journée se pointe : une absence dit ce qu'elle ne paie pas, les heures d'un jour se tapent ;
//   - « Établir » demande les jours d'un salarié que personne n'a pointé ; laissé vide, son bulletin reste à établir ;
//   - le bulletin montre le nombre, le prix et le brut ; un autre nombre tapé se dit « à la main », et se reprend ;
//   - un férié se décoche « payé », un jour de maladie se paie sur réglage ;
//   - au téléphone, rien ne déborde.
// Novembre 2026, lu le 27 : trente jours, les dimanches 1, 8, 15, 22 et 29 ; vingt-cinq jours de travail.

import path from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boutonTenu } from './outils-bouton.ts';
import { IPHONE, ORDINATEUR, PHOTOS, monterTelephone, net, type Artisan, type Ecran } from './outils-telephone.ts';

let t: Awaited<ReturnType<typeof monterTelephone>>;
beforeAll(async () => { t = await monterTelephone('au-temps'); }, 180_000);
afterAll(async () => { await t?.fermer(); });

const LE_27 = new Date('2026-11-27T09:00:00Z');
const fiche = (id: string, name: string, plus: Record<string, unknown>) => ['employees', { id, name, hireDate: '2025-03-10', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', position: '', ...plus }] as [string, Record<string, unknown>];
const SALARIES = [
  fiche('karim', 'Karim Jaziri', { position: 'Menuisier', payeAu: 'jour', taux: 45.123, grossSalary: 1173.198 }),
  fiche('ibrahim', 'Ibrahim Zouari', { position: 'Plongeur', payeAu: 'heure', taux: 2.667, grossSalary: 554.736 }),
  fiche('nadia', 'Nadia Ben Salah', { position: 'Vendeuse', grossSalary: 880.125 }),
  fiche('salma', 'Salma Gharbi', { position: 'Serveuse', payeAu: 'jour', taux: 38.25, grossSalary: 994.5 }),
];
const pointage = (employeeId: string, plus: Record<string, unknown>) => ['timesheets', { id: `pt-${employeeId}`, employeeId, year: 2026, month: 11, jours: {}, hs: {}, ...plus }] as [string, Record<string, unknown>];
const photo = (p: Page, nom: string) => p.screenshot({ path: path.join(PHOTOS, `au-temps-${nom}.png`), animations: 'disabled' });

const monter = async (pieces: [string, Record<string, unknown>][] = []): Promise<Artisan> => {
  const a = await t.artisan();
  await t.ecrire(a, [...SALARIES, ...pieces]);
  await t.societe(a, { setupDone: true, managerName: 'Sarra Ayed', paieMode: 'sans' });
  return a;
};
const ouvrir = async (a: Artisan, hash: string, e: Ecran = ORDINATEUR) => {
  const cx = await t.navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: e.doigt, hasTouch: e.doigt });
  await cx.clock.setFixedTime(LE_27);
  await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, a.jeton);
  await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
  const p = await cx.newPage();
  const erreurs: string[] = [];
  p.on('pageerror', (x) => erreurs.push(x.message));
  await p.goto(`${t.serveur.adresse}/v10/?e=${a.ent}${hash}`);
  await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
  await t.plusTard(p);
  return { cx, p, erreurs };
};
const auServeur = async (a: Artisan, collection: string) => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as { collection: string; cle: string; contenu: Record<string, unknown> }[]).filter((o) => o.collection === collection).map((o) => o.contenu);
const nombre = (v: unknown) => (v && typeof v === 'object' ? Number((v as Record<string, unknown>)['~n']) : Number(v));
const lu = (p: Page, sel: string) => p.locator(sel).first().textContent().then((x) => net(x ?? ''));
// La page ne se pousse pas de côté.
const deborde = (p: Page) => p.evaluate(() => { const m = document.querySelector('#modal-root .modal'); return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, m ? m.scrollWidth - m.clientWidth : 0); });

describe('payé à la journée ou à l\'heure', () => {
  it('la fiche : « par jour », ce que fait un mois complet, et la liste de l\'équipe qui dit son prix', async () => {
    const a = await monter();
    const { cx, p, erreurs } = await ouvrir(a, '#/salarie/nadia');
    await p.locator('#edit-emp').click();
    const brut = p.locator('#ef [name=grossSalary]'), au = p.locator('#ef [name=payeAu]');
    await photo(p, 'fiche-mois');
    // 880,125 pour 26 journées : la case propose 33,851 avant qu'on tape.
    await au.selectOption('jour');
    await expect.poll(() => brut.inputValue()).toBe('33,851');
    await brut.fill('36,425');
    await expect.poll(() => lu(p, '#ef-hint')).toContain('Un mois complet (26 jours) ferait 947,050');
    // Ce que fait un mois complet se lit sans faire défiler, juste sous la case (10 points, 41 sans sa règle), et ne touche ni la case ni le RIB.
    const place = () => p.evaluate(() => {
      const b = (s: string) => document.querySelector(s)?.getBoundingClientRect(), dit = b('#ef-hint > span'), pied = b('.modal:has(#ef) .modal-actions');
      const cases = ['[name=grossSalary]', '[name=method]', '[name=iban]'].map((s) => b(`#ef ${s}`)?.bottom ?? 0);
      return dit && pied ? { lu: dit.bottom <= pied.top, dessous: dit.top >= Math.max(...cases), contre: dit.top - Math.max(...cases) <= 20 } : null;
    });
    expect(await place()).toEqual({ lu: true, dessous: true, contre: true });
    await photo(p, 'fiche-jour');
    await p.locator('.modal:has(#ef) #ok').click();
    await expect.poll(async () => { const e = (await auServeur(a, 'employees')).find((x) => x.id === 'nadia'); return [e?.payeAu, nombre(e?.taux), nombre(e?.grossSalary)]; }).toEqual(['jour', 36.425, 947.05]);
    await expect.poll(() => lu(p, '.pa-fiche-d')).toContain('36,425 DT par jour');
    await photo(p, 'fiche-lue');
    await p.evaluate(() => { location.hash = '#/paie'; });
    await p.locator('#p-tabs [data-tab="salaries"]').click();
    await expect.poll(() => lu(p, '#sal-liste')).toContain('45,123par jour · le mois 1 173,198');
    await photo(p, 'equipe');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la journée se pointe : l\'absence dit ce qu\'elle ne paie pas, les heures d\'un jour se tapent, le mois compte', async () => {
    const a = await monter();
    const { cx, p, erreurs } = await ouvrir(a, '#/paie');
    await p.locator('#p-tabs [data-tab="pointage"]').click();
    await p.locator('#ptj [data-ptj="karim:A"]').click();
    await expect.poll(() => lu(p, '#ptj')).toContain('pas payé : − 45,123 DT');
    const h = p.locator('#ptj [data-ptj-h="ibrahim"]');
    await h.fill('6,5'); await h.press('Tab');
    await expect.poll(() => lu(p, '#ptj')).toContain('17,336 DTtapées par toi');
    await photo(p, 'journee');
    await expect.poll(async () => (await auServeur(a, 'timesheets')).map((x) => [x.employeeId, x.jours, nombre((x.heures as Record<string, unknown> | undefined)?.['27'])])).toEqual([['karim', { 27: 'A' }, NaN], ['ibrahim', {}, 6.5]]);
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await photo(p, 'mois');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('sans pointage, « Établir » demande les jours et les heures ; vide, son bulletin reste à établir', async () => {
    const a = await monter();
    const { cx, p, erreurs } = await ouvrir(a, '#/paie');
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-sous [data-sous="bulletins"]').click();
    const fen = p.locator('.modal:has(#p-etab-liste)');
    const ligne = (nom: string) => p.locator('#p-etab-liste tbody tr').filter({ hasText: nom }).textContent().then((x) => net(x ?? ''));
    await p.locator('#p-gen, #p-gen-vide').first().click();
    await fen.waitFor();
    expect(await ligne('Nadia Ben Salah')).toContain('880,125');
    expect(await ligne('Karim Jaziri')).toMatch(/jours payés ?Mettre 25 ?le mois du calendrier——$/);
    expect(await ligne('Ibrahim Zouari')).toMatch(/heures payées ?Mettre 200 ?le mois du calendrier——$/);
    expect(await lu(p, '#p-etab-pointe')).toBe('Karim Jaziri, Ibrahim Zouari, Salma Gharbi : novembre n\'est pas pointé. Tape leur nombre, ou laisse vide : leurs bulletins resteront à établir.');
    await photo(p, 'etablir-vide');
    const n = p.locator('[data-etab-n=salma]');
    await n.fill('45'); await fen.locator('#ok').click();
    await expect.poll(() => fen.textContent().then((x) => net(x ?? ''))).toContain('Un nombre de jours, entre 0 et 31.');
    // 22,5 × 38,250 = 860,625 ; 200 × 2,667 = 533,400.
    await n.fill('22,5');
    await expect.poll(() => ligne('Salma Gharbi')).toContain('860,625');
    await p.locator('[data-etab-cal=ibrahim]').click();
    await expect.poll(() => ligne('Ibrahim Zouari')).toContain('533,400');
    expect(await lu(p, '#p-etab-pointe')).toBe('Karim Jaziri : novembre n\'est pas pointé. Tape ses jours, ou laisse vide : son bulletin restera à établir.');
    await photo(p, 'etablir-tape');
    await fen.locator('#ok').click();
    await expect.poll(() => lu(p, '#toast')).toContain('3 bulletins établis ; Karim Jaziri : pas pointé, son bulletin reste à établir');
    await expect.poll(async () => (await auServeur(a, 'payslips')).map((x) => [x.employeeId, nombre(x.gross), (x.temps as Record<string, unknown> | undefined)?.main]).sort()).toEqual([['ibrahim', 533.4, true], ['nadia', 880.125, undefined], ['salma', 860.625, true]]);
    await photo(p, 'mois-etabli');
    // « Un bulletin », depuis sa fiche : octobre n'est pas pointé non plus. La case attend, elle ne propose pas le calendrier comme un fait.
    await p.evaluate(() => { location.hash = '#/salarie/karim'; });
    await p.locator('#new-slip').click();
    await p.locator('#bf-nombre').waitFor();
    expect([await p.locator('#bf-nombre').inputValue(), await lu(p, '#bf-resume'), await p.locator('.modal:has(#bf) #ok').isDisabled()]).toEqual(['', 'Net à payer—Brut—Coût pour l\'entreprise—', true]);
    await photo(p, 'bulletin-vide');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('le mois pointé et ses journées validées, rien ne se demande ; le bulletin montre le nombre, le prix et le brut', async () => {
    const a = await monter([pointage('karim', { jours: { 12: 'A', 17: 'D' }, motifs: { 12: 'malade, sans certificat' } }), pointage('ibrahim', { heures: { 10: 6.5 } })]);
    const jours = Array.from({ length: 27 }, (_, i) => ({ iso: `2026-11-${String(i + 1).padStart(2, '0')}`, le: '2026-11-27T08:00:00Z' }));
    await t.api('POST', `/entreprises/${a.ent}/dossier-v10`, a.jeton, { changements: [{ collection: '_racine', cle: 'joursValides', rang: null, revision: null, contenu: jours }] });
    const { cx, p, erreurs } = await ouvrir(a, '#/paie');
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-sous [data-sous="pointage"]').click();
    await photo(p, 'mois-pointe');
    await p.locator('#p-sous [data-sous="bulletins"]').click();
    await photo(p, 'avant-etablir');
    await p.locator('#p-gen, #p-gen-vide').first().click();
    const fen = p.locator('.modal:has(#p-etab-liste)');
    const ligne = (nom: string) => p.locator('#p-etab-liste tbody tr').filter({ hasText: nom }).textContent().then((x) => net(x ?? ''));
    await fen.waitFor();
    // 25 jours de travail, une absence et une demie : 23,5 × 45,123 = 1 060,390 5 ; 200 h − 1,5 = 198,5 h × 2,667 = 529,399 5 ; 25 × 38,250.
    expect(await ligne('Karim Jaziri')).toContain('1 060,391');
    expect(await ligne('Ibrahim Zouari')).toContain('529,400');
    expect(await ligne('Salma Gharbi')).toContain('956,250');
    expect(await fen.locator('[data-etab-n], #p-etab-pointe').count()).toBe(0);
    await photo(p, 'etablir-pointe');
    await fen.locator('#ok').click();
    await expect.poll(async () => (await auServeur(a, 'payslips')).map((x) => [x.employeeId, nombre(x.gross)]).sort()).toEqual([['ibrahim', 529.4], ['karim', 1060.391], ['nadia', 880.125], ['salma', 956.25]]);
    await p.locator('#p-body tr').filter({ hasText: 'Karim Jaziri' }).first().click();
    await expect.poll(() => lu(p, '.modal .bul-2')).toContain('Salaire23,5 journées à 45,123 : 23,5 journées travaillées ; pas payé : 1,5 jour d\'absence1 060,391');
    await photo(p, 'papier');
    // Un autre nombre se tape : le brut suit, l'écran dit d'où il vient, et « Le reprendre » rend celui du pointage.
    await p.locator('#bg-mod').click();
    const nb = p.locator('#bf-nombre');
    expect([await nb.inputValue(), await p.locator('#bf-taux').inputValue(), net(await p.locator('#bf-brut').inputValue())]).toEqual(['23,5', '45,123', '1 060,391']);
    expect(await lu(p, '#bf-temps')).toBe('Le pointage de novembre compte 23,5 journées travaillées ; pas payé : 1,5 jour d\'absence.');
    await photo(p, 'bulletin');
    await nb.fill('20');
    await expect.poll(() => p.locator('#bf-brut').inputValue().then(net)).toBe('902,460');
    expect(await lu(p, '#bf-temps')).toBe('Tapé à la main : le pointage en compte 23,5. Le reprendre');
    await photo(p, 'bulletin-main');
    // Le geste répond au premier clic, tout de suite après la frappe : la phrase ne se refait pas sous la main. Une case vidée ne montre pas un net à zéro.
    expect(await boutonTenu(p.locator('#bf-reprendre'), (b) => b.click())).toBe(true);
    expect(await nb.inputValue()).toBe('23,5');
    await nb.fill('');
    expect(await lu(p, '#bf-resume')).toBe('Net à payer—Brut—Coût pour l\'entreprise—');
    expect(await lu(p, '#bf-calc')).toBe('Le détail se calcule dès que tu tapes ses jours.');
    expect(await p.locator('.modal:has(#bf) #ok').isDisabled()).toBe(true);
    await nb.fill('20');
    const garder = () => p.locator('.modal:has(#bf) #ok').click();
    const karim = async () => { const b = (await auServeur(a, 'payslips')).find((x) => x.employeeId === 'karim') ?? {}, tp = b.temps as Record<string, unknown>; return [nombre(b.gross), nombre(tp.nombre), !!tp.main]; };
    await garder();
    await expect.poll(karim).toEqual([902.46, 20, true]);
    await p.locator('#p-body tr').filter({ hasText: 'Karim Jaziri' }).first().click();
    await p.locator('#bg-mod').click();
    await p.locator('#bf-reprendre').click();
    expect(await nb.inputValue()).toBe('23,5');
    await garder();
    await expect.poll(karim).toEqual([1060.391, 23.5, false]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('le mois dit ce qui change : les heures tapées, le dimanche travaillé, le férié décoché, la maladie réglée', async () => {
    const a = await monter([pointage('karim', { jours: { 9: 'M' } }), pointage('ibrahim', { jours: { 8: 'P' }, heures: { 10: 6.5, 11: 9 } }), pointage('salma', { jours: { 15: 'P' } })]);
    await t.societe(a, { setupDone: true, managerName: 'Sarra Ayed', paieMode: 'sans' });
    const { cx, p, erreurs } = await ouvrir(a, '#/paie');
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-sous [data-sous="pointage"]').click();
    const ligne = (id: string) => lu(p, `#pt-exc [data-pt-son="${id}"]`);
    // 6,5 et 9 h au lieu de 16 : une demi-heure de moins, 1,334 ; le dimanche, 8 h de plus : 21,336. 25 jours : 200 − 0,5 + 8 = 207,5 h.
    expect(await ligne('ibrahim')).toMatch(/2 journées aux heures tapéesles 10 et 11\/11− 1,334 DT.*1 jour de repos travaillé.*08\/11\+ 21,336 DT.*207,5 h/);
    expect(await ligne('salma')).toMatch(/1 jour de repos travaillé.*15\/11\+ 38,250 DT.*26 j/);
    expect(await ligne('karim')).toMatch(/malade 1 jour.*09\/11− 45,123 DT.*24 j/);
    // (1.390.464) Celle pour qui rien ne change n'est plus une ligne à lire : la phrase du bas la compte, et la nomme quand on l'ouvre.
    expect(await lu(p, '#pt-memes summary')).toContain('1 salarié présent, à ses horaires : rien ne change');
    expect(await lu(p, '#pt-memes [data-pt-son="nadia"]')).toContain('26 j');
    await photo(p, 'mois-ecarts');
    // Par salarié : Entrée passe au jour de travail suivant.
    await p.locator('#pt-exc [data-pt-son="ibrahim"]').click();
    await p.locator('#pt-sal-t [data-ptj="12"]').click();
    const h = p.locator('#pt-sal-h');
    await photo(p, 'par-salarie');
    await h.fill('7,25'); await h.press('Enter');
    await expect.poll(() => lu(p, '#pt-sal-edit .pt-edit-t')).toContain('Vendredi 13 novembre');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('pt-sal-h');
    await h.fill('30'); await h.press('Enter');
    await expect.poll(() => lu(p, '#toast')).toContain('Les heures d\'une journée se tapent en chiffres, de 0 à 24');
    await h.fill('8'); await h.press('Enter');
    await expect.poll(async () => { const x = (await auServeur(a, 'timesheets')).find((y) => y.employeeId === 'ibrahim')?.heures as Record<string, unknown>; return Object.entries(x).map(([k, v]) => [k, nombre(v)]); }).toEqual([['10', 6.5], ['11', 9], ['12', 7.25], ['13', 8]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('un férié se décoche « payé », la maladie se paie sur réglage, et le mois suit', async () => {
    const a = await monter([pointage('karim', { jours: { 9: 'M' } })]);
    await t.api('POST', `/entreprises/${a.ent}/dossier-v10`, a.jeton, { changements: [{ collection: '_racine', cle: 'payrollSettings', rang: null, revision: null, contenu: { feries: [{ date: '2026-11-12', nom: 'Fermeture de l\'essai' }] } }] });
    const { cx, p, erreurs } = await ouvrir(a, '#/paie');
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-sous [data-sous="pointage"]').click();
    expect(await lu(p, '#pt-exc [data-pt-son="karim"]')).toMatch(/24 j/);   // 25 jours, dont le férié payé, moins un malade
    await p.locator('button').filter({ hasText: 'Les horaires' }).first().click();
    const feries = p.locator('#pt-fer');
    await feries.scrollIntoViewIfNeeded();
    await photo(p, 'feries');
    await p.locator('[data-fer-p="2026-11-12"]').click();
    await expect.poll(() => lu(p, '#toast')).toContain('Fermeture de l\'essai : pas payé à la journée et à l\'heure ; les bulletins déjà établis ne changent pas');
    const reglage = async () => { const o = ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as { collection: string; cle: string; contenu: Record<string, unknown> }[]).find((x) => x.collection === '_racine' && x.cle === 'payrollSettings')?.contenu ?? {}; return [(o.feries as { paye?: boolean }[])[0]?.paye, o.maladieAuTemps]; };
    await expect.poll(async () => (await reglage())[0]).toBe(false);
    await p.locator('#pt-h-mal input, #pt-h [name=maladieAuTemps]').first().check();
    await p.locator('#pt-h-ok').click();
    await expect.poll(reglage).toEqual([false, true]);
    await p.locator('#p-sous [data-sous="pointage"]').click();
    // La maladie payée rend son jour, le férié décoché en retire un : 24 encore, mais pas pour les mêmes raisons.
    await expect.poll(() => lu(p, '#pt-exc [data-pt-son="karim"]')).toMatch(/férié 1 jour.*12\/11pas payé.*24 j/);
    expect(await lu(p, '#pt-exc [data-pt-son="salma"]')).toMatch(/férié 1 jour.*pas payé.*24 j/);
    await photo(p, 'mois-ferie');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('au téléphone : la journée, « Établir », le bulletin et la fiche tiennent dans la largeur', async () => {
    const a = await monter();
    const { cx, p, erreurs } = await ouvrir(a, '#/paie', IPHONE);
    const tient = async (nom: string) => { await photo(p, `tel-${nom}`); expect([nom, await deborde(p)]).toEqual([nom, 0]); };
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-sous [data-sous="bulletins"]').click();
    await p.locator('#p-gen, #p-gen-vide').first().click();
    await p.locator('#p-etab-liste').waitFor();
    await tient('etablir');
    for (const id of ['karim', 'ibrahim', 'salma']) await p.locator(`[data-etab-cal=${id}]`).click();
    await p.locator('.modal:has(#p-etab-liste) #ok').click();
    await expect.poll(async () => (await auServeur(a, 'payslips')).length).toBe(4);
    await p.goto(`${t.serveur.adresse}/v10/?e=${a.ent}#/salarie/karim`);
    await p.locator('#edit-emp').click();
    await p.locator('#ef [name=payeAu]').waitFor();
    await p.locator('#ef [name=grossSalary]').scrollIntoViewIfNeeded();
    await tient('fiche');
    await t.ecrire(a, [pointage('ibrahim', { heures: { 27: 6.5 } }), pointage('karim', { jours: { 27: 'A' } })]);
    await p.goto('about:blank');
    await p.goto(`${t.serveur.adresse}/v10/?e=${a.ent}#/paie`);
    await p.locator('[data-ptj-h]').first().scrollIntoViewIfNeeded();
    await p.locator('[data-ptj-h]').first().evaluate((x) => x.scrollIntoView({ block: 'center' }));
    await tient('journee');
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-sous [data-sous="bulletins"]').click();
    await p.locator('#p-body').getByText('Karim Jaziri').first().click();
    await p.locator('#bg-mod').click();
    await p.locator('#bf-nombre').waitFor();
    await tient('bulletin');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);
});
