// Paie › « Déclarer » (1.390.465 ; annoncé à Skander le 27/12/2026 : « Déclarer met tout sur une seule page interminable ») :
//   - une déclaration à la fois sous la liste : le mois, la CNSS du trimestre, l'année ;
//   - « Préparer », sur une ligne, ouvre la déclaration de CETTE ligne, et les deux disent le même montant ;
//   - chaque chemin qui mène à une déclaration (l'accueil, les Échéances, la fin de l'année) ouvre la bonne ;
//   - au téléphone, un salarié et un impôt tiennent sur une ligne, et la page n'a plus quatorze écrans.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, net } from './atelier-ventes.ts';
import { monterBoutique } from './atelier-paie.ts';
import { ouvrirLivre } from './livres.ts';

const a = atelier('paie-465');
const TEL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const PANNEAUX = '#dm-panneau, #cn-panneau, #an-panneau';
const ouverts = (p: Page) => p.locator(PANNEAUX).evaluateAll((L) => L.filter((x) => (x as HTMLElement).offsetHeight > 0).map((x) => x.id));
const titre = async (p: Page) => net(await p.locator(PANNEAUX).locator('.pa-carte-t b').locator('visible=true').first().innerText()).replace(/ i$/, '');
const choisi = async (p: Page) => net(await p.locator('#dc-vues [aria-pressed="true"]').innerText());
const enVue = (p: Page) => p.locator('#dc-vues').evaluate((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
const ligne = (p: Page, quoi: string) => p.locator('#dc-verses li').filter({ hasText: quoi });
const montant = (t: string) => net(t).replace(/ DT$/, '');

describe('Paie › « Déclarer », une déclaration à la fois (1.390.465)', () => {
  it('sous la liste, une seule déclaration, qu\'on choisit ; un mois de la bande rouvre la sienne', async () => {
    const e = await monterBoutique(a, 'une'), v = await e.paie('bulletins', 'declarations'), { p } = v;
    await p.locator('#dc-vues').waitFor({ timeout: 15_000 });
    expect([await ouverts(p), await titre(p), await choisi(p)]).toEqual([['dm-panneau'], 'La déclaration de novembre, sa part paie', 'Le mois novembre']);
    expect((await p.locator('#dc-vues button').allInnerTexts()).map(net)).toEqual(['Le mois novembre', 'La CNSS 3e trimestre', 'L\'année 2026']);
    // (1.390.480, constat 160) Tant que rien n'est choisi, la CNSS s'ouvre sur le trimestre à déposer (le 3e), pas sur celui du mois montré.
    await p.locator('#dc-vues [data-dc="cnss"]').click();
    expect([await ouverts(p), await titre(p), await choisi(p)]).toEqual([['cn-panneau'], 'La CNSS du 3e trimestre 2026', 'La CNSS 3e trimestre']);
    // Le total d'abord, le détail salarié par salarié ensuite.
    const place = async (s: string) => (await p.locator(s).boundingBox())?.y ?? 0;
    expect(await place('#cn-etat')).toBeLessThan(await place('#cn-file')); expect(await place('#cn-file')).toBeLessThan(await place('#cn-table'));
    // À l'ordinateur, chaque chiffre a sa colonne : le résumé du téléphone ne les redit pas sous le nom.
    expect(net(await p.locator('#cn-table tbody td').first().innerText())).toBe('Ahmed Jlassi');
    expect(await p.locator('#dm-table small.pa-tel, #cn-table small.pa-tel, #an-table small.pa-tel').evaluateAll((L) => [L.length > 20, L.filter((x) => getComputedStyle(x).display !== 'none').length])).toEqual([true, 0]);
    // Un autre trimestre redessine la page : on reste sur la CNSS.
    await p.locator('#d-quarter').selectOption('4');
    await expect.poll(() => titre(p)).toBe('La CNSS du 4e trimestre 2026');
    expect([await ouverts(p), await choisi(p)]).toEqual([['cn-panneau'], 'La CNSS 4e trimestre']);
    await p.locator('#dc-vues [data-dc="annee"]').click();
    expect([await ouverts(p), await titre(p)]).toEqual([['an-panneau'], 'Déclaration annuelle d\'employeur 2026']);
    await p.locator('#p-mois [data-p-mois="9"]').click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toBe('La déclaration de septembre, sa part paie');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('« Préparer » ouvre la déclaration de sa ligne, au même montant ; ce qui court encore se regarde', async () => {
    const e = await monterBoutique(a, 'ligne'), v = await e.paie('bulletins', 'declarations'), { p } = v;
    await ligne(p, 'Déclaration d\'août').waitFor({ timeout: 15_000 });
    const gestes = async (quoi: string) => (await ligne(p, quoi).locator('button').allInnerTexts()).map(net);
    expect([await gestes('Déclaration d\'août'), await gestes('CNSS du 3e trimestre'), await gestes('CNSS du 4e trimestre'), await gestes('Déclaration annuelle'), await gestes('Déclaration de décembre')])
      .toEqual([['Préparer', 'Marquer déposée et payée…'], ['Préparer', 'Marquer déposée et payée…'], ['Voir'], ['Voir l\'état'], []]);
    const du = async (quoi: string) => montant(await ligne(p, quoi).locator('.pa-mt').innerText());
    const aout = await du('Déclaration d\'août'), t3 = await du('CNSS du 3e trimestre'), t4 = await du('CNSS du 4e trimestre');
    await ligne(p, 'Déclaration d\'août').getByRole('button', { name: 'Préparer' }).click();
    await expect.poll(() => titre(p)).toBe('La déclaration d\'août, sa part paie');
    expect([montant(await p.locator('#dm-total').innerText()), await p.locator('#p-mois [aria-pressed="true"]').getAttribute('data-p-mois'), await enVue(p)]).toEqual([aout, '8', true]);
    await ligne(p, 'CNSS du 3e trimestre').getByRole('button', { name: 'Préparer' }).click();
    await expect.poll(() => titre(p)).toBe('La CNSS du 3e trimestre 2026');
    expect([montant(await p.locator('#cn-etat [data-etat=total]').innerText()), await enVue(p)]).toEqual([t3, true]);
    await ligne(p, 'CNSS du 4e trimestre').getByRole('button', { name: 'Voir' }).click();
    await expect.poll(() => titre(p)).toBe('La CNSS du 4e trimestre 2026');
    expect([montant(await p.locator('#cn-etat [data-etat=total]').innerText()), await p.locator('#cn-file').isDisabled()]).toEqual([t4, true]);
    await ligne(p, 'Déclaration annuelle').getByRole('button', { name: 'Voir l\'état' }).click();
    await expect.poll(() => ouverts(p)).toEqual(['an-panneau']);
    expect(await enVue(p)).toBe(true);
    // Notée payée d'ici, elle reste ouverte, et sa ligne offre de la regarder.
    await ligne(p, 'Déclaration d\'août').getByRole('button', { name: 'Préparer' }).click();
    await expect.poll(() => ouverts(p)).toEqual(['dm-panneau']);
    await p.locator('#dm-file').click(); await p.locator('#pd-ok').click();
    await expect.poll(() => v.lu('#dm-paye'), { timeout: 15_000 }).toMatch(/^déposée et payée le /);
    expect([await ouverts(p), await titre(p)]).toEqual([['dm-panneau'], 'La déclaration d\'août, sa part paie']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('l\'accueil, les Échéances et la fin de l\'année ouvrent chacun la bonne déclaration', async () => {
    const e = await monterBoutique(a, 'chemins'), v = await e.paie('bulletins'), { p } = v;
    await p.locator('#p-mois [data-p-mois=""]').click();
    await p.locator('#p-fa li', { hasText: 'Déclaration annuelle d\'employeur' }).getByRole('button').click();
    await expect.poll(async () => [await ouverts(p), await enVue(p)], { timeout: 10_000 }).toEqual([['an-panneau'], true]);
    // « Préparer » la CNSS due le 15/10, depuis la Comptabilité.
    await p.evaluate(() => { location.hash = '#/compta'; });
    await p.locator('#c-tabs button[data-tab="calendrier"]').click();
    await p.locator('[data-ec="cnss-2026-T3"] .btn').first().click();
    await expect.poll(async () => [await ouverts(p), await titre(p), await enVue(p)], { timeout: 15_000 }).toEqual([['cn-panneau'], 'La CNSS du 3e trimestre 2026', true]);
    // La TVA d'août, dans la Comptabilité : « Voir la part paie » ouvre la déclaration de ce mois-là.
    await p.evaluate(() => { location.hash = '#/compta'; });
    await ouvrirLivre(p, 'tva', '2026-08');
    await p.locator('#vat-paie-voir').click({ timeout: 15_000 });
    await expect.poll(async () => [await ouverts(p), await titre(p), await enVue(p)], { timeout: 15_000 }).toEqual([['dm-panneau'], 'La déclaration d\'août, sa part paie', true]);
    // « À faire », sur l'accueil : la plus ancienne CNSS à déposer.
    await p.evaluate(() => { location.hash = '#/dashboard'; });
    await p.getByRole('button', { name: 'Voir les déclarations' }).first().click({ timeout: 15_000 });
    await expect.poll(async () => [await ouverts(p), await titre(p)], { timeout: 15_000 }).toEqual([['cn-panneau'], 'La CNSS du 3e trimestre 2026']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('au téléphone, une ligne par déclaration, par impôt et par salarié ; la page tient en cinq écrans', async () => {
    const e = await monterBoutique(a, 'tel', { fiches: { in: { cnss: '' } } }), v = await e.paie('bulletins', 'declarations', TEL), { p } = v;
    await p.locator('#dc-vues').waitFor({ timeout: 15_000 });
    const haut = async (s: string) => (await p.locator(s).first().boundingBox())?.height ?? 999;
    // En haut, quatre étapes d'un mot : ce que dit celle du moment se lit une fois, en toute largeur ; « Embaucher » a rejoint « … ».
    expect([(await p.locator('#p-sous .pa-etape').allInnerTexts()).map(net), await p.locator('#p-embaucher').isVisible(), await v.lu('#pa-ou')]).toEqual([['1 Pointer 1', '2 Bulletins', '3 Payer', '4 Déclarer 1'], false, "Tu regardes Déclarer. L'étape du moment : Pointer — 1 chose à régler avant les bulletins. Aller à « Pointer »"]);
    await p.locator('#p-sous [data-sous="pointage"]').first().tap();
    await expect.poll(async () => (await p.locator('.pa-vue-dit:visible').allInnerTexts()).map(net)).toEqual(['1 chose à régler avant les bulletins']);
    await p.locator('#p-plus').tap(); await p.locator('.row-menu [role=menuitem]').filter({ hasText: 'Embaucher' }).tap();
    await expect.poll(() => p.locator('.modal').count(), { timeout: 10_000 }).toBeGreaterThan(0);
    await p.keyboard.press('Escape'); await v.aller('bulletins', 'declarations'); await p.locator('#dc-vues').waitFor({ timeout: 15_000 });
    // Une déclaration : son nom court, son montant et sa date à droite, ses gestes dessous.
    expect(net(await ligne(p, 'Déclaration d\'août').innerText())).toBe('Déclaration d\'août pas encore notée déposée avant le 28/09/2026 1 197,932 DT Préparer Marquer déposée et payée…');
    expect(await haut('#dc-verses li')).toBeLessThan(130);
    // Le choix tient dans la largeur, ses trois boutons entiers : un nom et ce qu'il désigne, sur deux lignes sous le pouce.
    const choix = await p.locator('#dc-vues button').evaluateAll((L) => L.map((x) => { const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= document.documentElement.clientWidth && r.height >= 47.5; }));
    expect(choix).toEqual([true, true, true]);
    // Le tableau se replie juste après s'être dessiné : on attend sa forme de téléphone.
    await expect.poll(async () => (await p.locator('#dm-table tr[data-dm="irpp"] td:visible').allInnerTexts()).map(net), { timeout: 10_000 }).toEqual(['Retenue à la source sur les salaires (IRPP) barème sur 9 510,696 DT', '839,234']);
    await p.locator('#dc-vues [data-dc="cnss"]').tap();
    await expect.poll(() => ouverts(p)).toEqual(['cn-panneau']);
    await expect.poll(async () => (await p.locator('#cn-table tbody tr').nth(1).locator('td:visible').allInnerTexts()).map(net), { timeout: 10_000 }).toEqual(['Ines Gharbi n° CNSS manquant · 2 mois · 52 jours · assiette 1 960,000 DT', '532,140 à verser']);
    expect(await haut('#cn-table tbody tr')).toBeLessThan(72);
    // Neuf fiches au même manque : une phrase, et les noms à la demande.
    expect(net(await p.locator('#cn-avert summary').innerText())).toBe('9 fiches — identité reprise du nom de la fiche Voir lesquelles');
    expect(await p.locator('#cn-avert [data-cn-sal]').locator('visible=true').count()).toBe(0);
    await p.locator('#cn-avert summary').tap();
    await expect.poll(() => p.locator('#cn-avert [data-cn-sal]').locator('visible=true').count()).toBe(9);
    await p.locator('#cn-avert summary').tap();
    expect(await p.evaluate(() => document.querySelector('#view')?.scrollHeight ?? 99_999)).toBeLessThan(844 * 5 + 200);
    await p.locator('#dc-vues [data-dc="annee"]').tap();
    await expect.poll(async () => (await p.locator('#an-table tbody tr').first().locator('td:visible').allInnerTexts()).map(net), { timeout: 10_000 }).toEqual(['Ahmed Jlassi 4 mois payés · impôt 310,836 · net 3 645,360 DT', '4 400,000 brut']);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
    // À la tablette couchée, une ligne garde ses deux boutons sans grandir.
    const w = await e.paie('bulletins', 'declarations', { viewport: { width: 1024, height: 768 } });
    await w.p.locator('#dc-verses li').first().waitFor({ timeout: 15_000 });
    expect((await w.p.locator('#dc-verses li').first().boundingBox())?.height ?? 999).toBeLessThan(64);
    await w.cx.close();
  }, 180_000);
});
