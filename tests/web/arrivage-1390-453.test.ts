// « Coût de revient de l'arrivage » (1.390.453 ; dessin approuvé par Skander le 27/12/2026). Un importateur tape la douane, le transport
// et le transitaire sur un seul écran ; SkanFact écrit une pièce d'achat par personne payée, et les prix de vente se règlent à côté.
// Le calcul se prouve à part (tests/moteur/arrivage-1390-453.test.ts) : ici, les gestes, à la souris et au clavier.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('arrivage-1390-453');
const ligne = (itemId: string, label: string, qty: number, prix: number) => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true });
const article = (id: string, code: string, label: string, plus: Obj = {}) => ({ id, code, label, unit: 'pièce', unitPrice: 0, vatRate: 19, tracked: true, ...plus });
const facture = (plus: Obj = {}): [string, Obj] => ['purchases', { id: 'p1', kind: 'facture', number: 'EL-4417', date: jourDe(-4), supplierId: 'el', currency: 'EUR', exchangeRate: 3.35, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [],
  lines: [ligne('lt', 'Lampe de table', 600, 4), ligne('sp', 'Spot LED', 1000, 5.2), ligne('am', 'Applique murale', 550, 8)], ...plus }];
const FICHES: [string, Obj][] = [
  ...[['el', 'Éclat Lyon', { country: 'France', currency: 'EUR' }], ['fm', 'Fret Méditerranée', {}], ['tr', 'Transit Radès', {}], ['lc', 'Laboratoire Central', {}], ['ts', 'Transports du Sahel', {}]].map(([id, name, plus]) => ['suppliers', { id, name, ...(plus as Obj) }] as [string, Obj]),
  ['catalog', article('lt', 'LT-210', 'Lampe de table')], ['catalog', article('sp', 'SP-118', 'Spot LED')], ['catalog', article('am', 'AM-402', 'Applique murale')]];
const frais = (p: Page, nom: string) => p.locator('.arr-frais tbody tr').filter({ hasText: nom });
async function choisir(p: Page, nom: string, qui: string) {
  await frais(p, nom).locator('.combo-btn').click();
  await frais(p, nom).locator('.combo-it').filter({ hasText: qui }).click();
}
async function taper(p: Page, nom: string, montant: string, qui?: string) {
  if (qui) await choisir(p, nom, qui);
  await frais(p, nom).locator('[data-ht]').fill(montant);
}
async function remplirLeDessin(p: Page) {
  await p.locator('[name=declaration]').fill('IM4 · 2026/118204');
  await p.locator('[name=cours]').fill('3,4');
  await taper(p, 'Droits de douane', '14280'); await taper(p, 'Transport', '2040', 'Fret'); await taper(p, 'Transitaire', '680', 'Transit');
  await taper(p, 'Analyses', '820', 'Laboratoire'); await taper(p, 'Livraison en camion', '380', 'Transports du Sahel');
  await p.locator('[name=tvaDouane]').fill('10465,2'); await p.locator('[name=avance]').fill('5508');
}
const coef = async (p: Page) => net(await p.locator('.arr-coef strong').innerText());
const pieces = async (e: { lire: () => Promise<Obj[]> }) => (await e.lire()).filter((x) => x.collection === 'purchases' && x.contenu.approchePour === 'p1').map((x) => x.contenu as Obj);
const nombre = (v: unknown) => Number(v && typeof v === 'object' ? (v as Obj)['~n'] : v);
const enregistrer = (p: Page) => p.locator('#save').click();
const entree = async (objets: [string, Obj][] = [...FICHES, facture()], societe: Obj = {}) => {
  const moi = await a.personne('importateur');
  return { moi, ...(await a.entreprise(moi.jeton, { objets, societe })) };
};

describe('le coût de revient de l\'arrivage, à l\'écran (1.390.453)', () => {
  it('le dessin tapé à la main : 4,917 DT l\'euro, puis une pièce d\'achat par personne payée, et « Annuler » rend tout', async () => {
    const e = await entree();
    const { p, erreurs, photo, toast } = await a.ouvrir(e.moi.jeton, e.ent, '#/achat/p1', { deviceScaleFactor: 2, viewport: { width: 1440, height: 1050 } });
    await p.locator('#ac-arrivage').click();
    await p.locator('#arr').waitFor();
    // Rien de tapé : le cours est celui de la facture, et rien n'est à enregistrer.
    expect(await coef(p)).toBe('3,350');
    expect(await p.locator('#dirty-dot').isVisible()).toBe(false);
    await remplirLeDessin(p);
    // (1.390.492) « Modifications non enregistrées » se range au bout du chemin de la page : étirée sur toute la ligne, elle le cachait.
    expect(await p.locator('.arr-tete').evaluate((x) => { const bord = (sel: string) => (x.querySelector(sel) as HTMLElement).getBoundingClientRect(); return bord('.ed-chemin > :last-child').right < bord('#dirty-dot').left && bord('#dirty-dot').width < 260; })).toBe(true);
    await p.locator('[data-arrondi="0.1"]').click();
    await p.locator('[name=marge]').fill('30');
    await p.locator('h1').click();
    expect(await coef(p)).toBe('4,917');
    expect(await p.locator('[name=cours]').inputValue()).toBe('3,400');
    expect(net(await p.locator('.arr-total').innerText())).toMatch(/18 200,000 357,200$/);
    expect(await p.locator('.arr-prix [data-cout]').allInnerTexts()).toEqual(['19,667', '25,567', '39,333']);
    expect(await p.locator('.arr-prix [data-ttc]').evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value))).toEqual(['30,500', '39,600', '60,900']);
    await photo('dessin');
    await enregistrer(p);
    await expect.poll(toast, { timeout: 10_000 }).toContain('Enregistré : 5 pièces d\'achat, 1 € te revient à 4,917 DT');
    await expect.poll(async () => (await pieces(e)).length, { timeout: 15_000 }).toBe(5);
    const ecrites = await pieces(e), fiches = (await e.lire()).filter((x) => x.collection === 'suppliers').map((x) => x.contenu as Obj), douane = fiches.find((s) => s.douane) as Obj;
    expect(douane.name).toBe('Recette des douanes');
    const quittance = ecrites.find((f) => f.supplierId === douane.id) as Obj;
    expect([quittance.number, quittance.category, nombre(quittance.avanceImpot), quittance.lines.length]).toEqual(['IM4 · 2026/118204', 'Douane et transit', 5508, 2]);
    expect(nombre((quittance.lines as Obj[])[1]?.tvaDouane)).toBe(10465.2);
    // Le cours de la déclaration devient celui de la facture ; les prix du catalogue n'ont pas bougé.
    expect(nombre((await e.objet('purchases', 'p1') as Obj).contenu.exchangeRate)).toBe(3.4);
    expect(nombre((await e.objet('catalog', 'lt') as Obj).contenu.unitPrice)).toBe(0);
    // La page relue montre ce qui est écrit, et ne redemande rien.
    expect(await coef(p)).toBe('4,917');
    expect(await p.locator('#dirty-dot').isVisible()).toBe(false);
    expect(await p.locator('#arr-pieces a').count()).toBe(5);
    await p.locator('#toast button', { hasText: 'Annuler' }).click();
    await expect.poll(async () => (await pieces(e)).length, { timeout: 15_000 }).toBe(0);
    expect(nombre((await e.objet('purchases', 'p1') as Obj).contenu.exchangeRate)).toBe(3.35);
    expect(await coef(p)).toBe('3,350');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('l\'écran rouvert corrige ses pièces : un montant retapé, une case vidée, un second frais à la même personne', async () => {
    const e = await entree();
    const { p, erreurs, aller, vue } = await a.ouvrir(e.moi.jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr').waitFor();
    await remplirLeDessin(p);
    await enregistrer(p);
    await expect.poll(async () => (await pieces(e)).length, { timeout: 15_000 }).toBe(5);
    const avant = await pieces(e), transit = avant.find((f) => f.supplierId === 'tr') as Obj;
    // La fiche de l'achat dit le coût, et rouvre l'écran.
    await aller('#/achat/p1');
    await expect.poll(vue, { timeout: 10_000 }).toContain('Ouvrir le coût de revient');
    await p.locator('#ac-arrivage').click();
    await p.locator('#arr').waitFor();
    expect(net(await frais(p, 'Transitaire').innerText())).toContain('Transit Radès');
    await taper(p, 'Transitaire', '700'); await taper(p, 'Analyses', ''); await taper(p, 'Magasinage au port', '150', 'Transit');
    await p.locator('#arr-autre').click();
    await p.locator('.arr-frais [data-nom]').fill('Gardiennage');
    const autre = p.locator('.arr-frais tbody tr').nth(7);
    await autre.locator('.combo-btn').click(); await autre.locator('.combo-it').filter({ hasText: 'Transports du Sahel' }).click();
    await autre.locator('[data-ht]').fill('60');
    await enregistrer(p);
    await expect.poll(async () => (await pieces(e)).map((f) => f.supplierId).filter((x) => x === 'lc').length, { timeout: 15_000 }).toBe(0);
    const apres = await pieces(e), sien = apres.find((f) => f.supplierId === 'tr') as Obj, camion = apres.find((f) => f.supplierId === 'ts') as Obj;
    expect(apres.length).toBe(4);
    expect(sien.id).toBe(transit.id);
    expect((sien.lines as Obj[]).map((l) => [l.label, nombre(l.unitPrice), nombre(l.vatRate)])).toEqual([['Transitaire', 700, 19], ['Magasinage au port', 150, 19]]);
    expect((camion.lines as Obj[]).map((l) => l.label)).toEqual(['Livraison en camion', 'Gardiennage']);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('ce qui manque se dit à côté de la case, et rien ne s\'écrit : la personne, le cours, le nom d\'un autre frais', async () => {
    const e = await entree();
    const { p, erreurs, toast, aller } = await a.ouvrir(e.moi.jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr').waitFor();
    await p.locator('[name=cours]').fill('');
    expect(await coef(p)).toBe('—');
    expect(net(await p.locator('.arr-coef').innerText())).toContain('Tape le cours de la déclaration.');
    await taper(p, 'Assurance', '90');
    await enregistrer(p);
    await expect.poll(toast).toContain('Tape le cours de la déclaration : combien vaut 1 € en dinars');
    expect(await p.locator('[name=cours]').evaluate((x) => x === document.activeElement)).toBe(true);
    await p.keyboard.type('3,4');
    await enregistrer(p);
    await expect.poll(toast).toContain('À qui as-tu payé « Assurance » ?');
    // Quitter la page demande d'abord, et dit ce qui manque pour enregistrer.
    await aller('#/achats');
    await expect.poll(async () => net(await p.locator('#modal-root').innerText())).toContain('dis à qui tu as payé « Assurance »');
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#arr').count()).toBe(1);
    expect(await frais(p, 'Assurance').locator('[data-ht]').inputValue()).toBe('90,000');
    expect((await pieces(e)).length).toBe(0);
    await choisir(p, 'Assurance', 'Fret');
    await enregistrer(p);
    await expect.poll(async () => (await pieces(e)).length, { timeout: 15_000 }).toBe(1);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('les prix de vente : Entrée descend dans la colonne, « Appliquer ces prix » écrit le catalogue, « Annuler » le rend', async () => {
    const e = await entree([...FICHES.filter(([, x]) => x.id !== 'am'), ['catalog', article('am', 'AM-402', 'Applique murale', { unitPrice: 50, prixEtiquette: 59.5 })], facture()]);
    const { p, erreurs, photo, toast } = await a.ouvrir(e.moi.jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr').waitFor();
    await remplirLeDessin(p);
    await p.locator('[data-arrondi="0.1"]').click();
    const marge = p.locator('.arr-prix [data-marge]'), ttc = p.locator('.arr-prix [data-ttc]');
    // Un article qui a déjà un prix le garde, et dit la marge qu'il laisse sur ce nouveau coût.
    expect([await marge.nth(2).inputValue(), await ttc.nth(2).inputValue()]).toEqual(['27,1', '59,500']);
    expect(await p.locator('#arr-appliquer').isDisabled()).toBe(true);
    await marge.nth(0).click();
    await p.keyboard.type('30'); await p.keyboard.press('Enter');
    await p.keyboard.type('30'); await p.keyboard.press('Enter');
    expect(await marge.nth(2).evaluate((x) => x === document.activeElement)).toBe(true);
    await ttc.nth(2).fill('45'); await p.locator('h1').click();
    expect(net(await p.locator('.arr-prix tbody tr').nth(2).innerText())).toContain('tu vends à perte');
    await ttc.nth(2).fill('62'); await p.locator('h1').click();
    expect(net(await p.locator('.arr-prix tbody tr').nth(2).innerText())).toContain('aujourd\'hui 59,500');
    expect(net(await p.locator('#arr-dit-prix').innerText())).toBe('3 prix changent dans ton catalogue');
    await photo('prix');
    await p.locator('#arr-appliquer').click();
    await expect.poll(toast, { timeout: 10_000 }).toContain('3 prix de vente changés dans ton catalogue');
    const prix = async (id: string) => { const c = (await e.objet('catalog', id) as Obj).contenu; return [nombre(c.unitPrice), nombre(c.prixEtiquette)]; };
    await expect.poll(() => prix('lt'), { timeout: 15_000 }).toEqual([25.63, 30.5]);
    expect(await prix('am')).toEqual([52.101, 62]);
    // Appliquer enregistre aussi l'arrivage : les pièces y sont.
    expect((await pieces(e)).length).toBe(5);
    expect(await p.locator('#arr-appliquer').isDisabled()).toBe(true);
    await p.locator('#toast button', { hasText: 'Annuler' }).click();
    await expect.poll(() => prix('am'), { timeout: 15_000 }).toEqual([50, 59.5]);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('une pièce réglée ne se retouche plus d\'ici : son montant se lit, sa page s\'ouvre', async () => {
    const e = await entree();
    const { p, erreurs, aller, photo, toast } = await a.ouvrir(e.moi.jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr').waitFor();
    await remplirLeDessin(p);
    await enregistrer(p);
    await expect.poll(async () => (await pieces(e)).length, { timeout: 15_000 }).toBe(5);
    const camion = (await pieces(e)).find((f) => f.supplierId === 'ts') as Obj;
    await aller(`#/achat/${String(camion.id)}`);
    await p.locator('#pay').click();
    await p.locator('#modal-root .btn-primary').click();
    await expect.poll(async () => ((await e.objet('purchases', String(camion.id)) as Obj).contenu.payments as Obj[]).length, { timeout: 15_000 }).toBe(1);
    await aller('#/arrivage/p1');
    await p.locator('#arr').waitFor();
    const r = frais(p, 'Livraison en camion');
    expect(net(await r.innerText())).toContain('réglée : ça se corrige sur sa page');
    expect(await r.locator('[data-ht]').count()).toBe(0);
    expect(net(await r.innerText())).toContain('380,000');
    // Une seconde livraison du même camion fait sa propre pièce : la première, réglée, ne bouge pas.
    await taper(p, 'Magasinage au port', '100', 'Transports du Sahel');
    await photo('reglee');
    await enregistrer(p);
    await expect.poll(toast, { timeout: 10_000 }).toContain('Enregistré');
    await expect.poll(async () => (await pieces(e)).filter((f) => f.supplierId === 'ts').map((f) => (f.lines as Obj[]).map((l) => l.label).join()).sort(), { timeout: 15_000 }).toEqual(['Livraison en camion', 'Magasinage au port']);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('un mois clôturé refuse la date de la déclaration, et une facture clôturée garde son cours', async () => {
    const e = await entree([...FICHES, facture({ date: jourDe(-40) })]);
    await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, e.moi.jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: jourDe(-20) }] });
    const { p, erreurs, photo } = await a.ouvrir(e.moi.jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr').waitFor();
    expect(await p.locator('[name=cours]').isDisabled()).toBe(true);
    expect(net(await p.locator('#arr-1').innerText())).toContain('Le mois de cette facture est clôturé : son cours ne change plus.');
    await taper(p, 'Transport', '2040', 'Fret');
    const date = p.locator('#arr-1 .d-txt'), [annee, mois, jour] = jourDe(-25).split('-');
    await date.fill(`${jour}/${mois}/${annee}`); await p.keyboard.press('Tab');
    await enregistrer(p);
    await expect.poll(async () => net(await p.locator('#modal-root').innerText())).toMatch(/clôturé/);
    await photo('cloture');
    expect((await pieces(e)).length).toBe(0);
    await p.keyboard.press('Escape');
    const [an, mo, jo] = jourDe(-2).split('-');
    await date.fill(`${jo}/${mo}/${an}`); await p.keyboard.press('Tab');
    await enregistrer(p);
    await expect.poll(async () => (await pieces(e)).map((f) => f.date), { timeout: 15_000 }).toEqual([jourDe(-2)]);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('une facture en dinars et une entreprise qui ne récupère pas la TVA : « 1 DT d\'achat te revient à », sans cours, la TVA dans le coût', async () => {
    const e = await entree([...FICHES, facture({ currency: 'DT', exchangeRate: 1 })], { taxRegime: 'forfaitaire' });
    const { p, erreurs, photo } = await a.ouvrir(e.moi.jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr').waitFor();
    expect(await p.locator('[name=cours]').count()).toBe(0);
    expect(net(await p.locator('.arr-coef').innerText())).toContain('1 DT d\'achat te revient à 1,000 DT');
    await taper(p, 'Transitaire', '1000', 'Transit');
    await frais(p, 'Transitaire').locator('[data-taux]').selectOption('19');
    await p.locator('[name=tvaDouane]').fill('1810');
    // 12 000 de marchandise, 1 000 + 190 de transitaire, 1 810 de TVA à la douane : 15 000 ÷ 12 000.
    expect(await coef(p)).toBe('1,250');
    expect(net(await p.locator('#arr-hors').innerText())).toContain('Tu ne récupères pas la TVA : elle entre dans le coût.');
    expect(net(await p.locator('.arr-prix thead').innerText())).toBe('Article Prix d\'achat Te revient à Marge sur le coût Prix de vente');
    await photo('dinars');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('l\'avance d\'impôt reste hors du coût ; cochée, elle entre dans les prix de cet écran, jamais dans le stock', async () => {
    const e = await entree();
    const { p, erreurs, vue, aller } = await a.ouvrir(e.moi.jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr').waitFor();
    await remplirLeDessin(p);
    await p.locator('[name=avanceDansPrix]').check();
    expect(await coef(p)).toBe('5,376');
    expect(net(await p.locator('[data-livres]').innerText())).toBe('Pour tes prix, avec l\'avance d\'impôt. Dans ton stock et ta comptabilité : 4,917 DT, sans elle.');
    await enregistrer(p);
    await expect.poll(async () => (await pieces(e)).length, { timeout: 15_000 }).toBe(5);
    await aller('#/achat/p1');
    await expect.poll(vue, { timeout: 10_000 }).toContain('Lampe de table : 13,600 DT → 19,667 DT l\'unité');
    await aller('#/arrivage/p1');
    await p.locator('#arr').waitFor();
    expect(await p.locator('[name=avanceDansPrix]').isChecked()).toBe(true);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('qui lit les achats sans pouvoir les écrire lit l\'écran sans une seule case ouverte', async () => {
    const e = await entree(), sonia = await a.personne('sonia');
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [sonia.email, e.ent, ['lecture']]);
    const { p, erreurs, photo } = await a.ouvrir(sonia.jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr').waitFor();
    expect(await p.locator('#arr :is(input, select, .combo-btn)').evaluateAll((xs) => xs.filter((x) => x.checkVisibility() && !(x as HTMLInputElement).disabled).map((x) => x.outerHTML.slice(0, 120)))).toEqual([]);
    expect(await p.locator('#arr input:visible').count()).toBeGreaterThan(10);
    // Une seule annonce, celle de toutes les pages ; et rien n'invite à choisir une personne.
    expect(await p.locator('#view .banner:visible').count()).toBe(1);
    expect(await p.locator('#arr').innerText()).not.toContain('À qui ?');
    expect(await p.locator('#save, #arr-autre, #arr-appliquer').count()).toBe(0);
    await photo('lecture');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('cent vingt articles : soixante d\'abord, le reste au clic, et une frappe se lit sans attendre', async () => {
    const xs = Array.from({ length: 120 }, (_, i) => i + 1);
    const e = await entree([...FICHES.slice(0, 5), ...xs.map((i) => ['catalog', article(`a${i}`, `R-${i}`, `Article ${i}`)] as [string, Obj]), facture({ lines: xs.map((i) => ligne(`a${i}`, `Article ${i}`, 10 + i, 1 + i / 10)) })]);
    const { p, erreurs } = await a.ouvrir(e.moi.jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr').waitFor();
    expect(await p.locator('.arr-prix tbody tr').count()).toBe(60);
    await taper(p, 'Transport', '2040', 'Fret');
    await p.locator('#arr-tout').click();
    await expect.poll(() => p.locator('.arr-prix tbody tr').count()).toBe(120);
    expect(net(await frais(p, 'Transport').locator('[data-ht]').inputValue())).toBe('2 040,000');
    const ms = await p.locator('[name=marge]').evaluate((x) => { const d = performance.now(); (x as HTMLInputElement).value = '30'; x.dispatchEvent(new Event('input', { bubbles: true })); return performance.now() - d; });
    expect(ms).toBeLessThan(400);
    expect(net(await p.locator('#arr-dit-prix').innerText())).toBe('120 prix changent dans ton catalogue');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('au téléphone et à la tablette : rien ne déborde, et le coût d\'un euro reste sous le pouce avec « Enregistrer »', async () => {
    const e = await entree();
    for (const [largeur, hauteur] of [[320, 568], [390, 664], [768, 1024], [1024, 768]] as const) {
      const { cx, p, erreurs, photo } = await a.ouvrir(e.moi.jeton, e.ent, '#/arrivage/p1', { viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2, ...(largeur < 768 ? { isMobile: true, hasTouch: true } : {}) });
      await p.locator('#arr').waitFor();
      await p.locator('[name=cours]').fill('3,4'); await taper(p, 'Droits de douane', '14280'); await taper(p, 'Transport', '2040', 'Fret');
      await p.locator('[name=marge]').fill('30'); await p.locator('[name=declaration]').focus();
      const mesure = await p.evaluate(() => {
        const large = document.documentElement.clientWidth, dehors = [...document.querySelectorAll('#view *')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.right > large + 1; }).map((x) => x.className || x.tagName);
        return { defile: document.documentElement.scrollWidth - large, dehors: dehors.slice(0, 5), petites: [...document.querySelectorAll('#arr :is(input:not([type=checkbox]), .combo-btn, .btn)')].filter((x) => { const r = x.getBoundingClientRect(); return r.height > 0 && r.height < 43.5; }).map((x) => `${x.getAttribute('name') || x.className} ${Math.round(x.getBoundingClientRect().height)}`) };
      });
      expect([largeur, mesure.defile, mesure.dehors]).toEqual([largeur, 0, []]);
      await photo(`${largeur}`);
      await p.screenshot({ path: `dist/photos/arrivage-1390-453-${largeur}-entier.png`, fullPage: true });
      // En une colonne, tout ce qui se tape vient avant le résultat, et le résultat avant les prix de vente.
      const haut = await p.evaluate(() => ['arr-1', 'arr-2', 'arr-hors', 'arr-tot', 'arr-3', 'arr-ecrit'].sort((x, y) => (document.getElementById(x)?.getBoundingClientRect().top ?? 0) - (document.getElementById(y)?.getBoundingClientRect().top ?? 0)));
      expect([largeur, haut]).toEqual([largeur, ['arr-1', 'arr-2', 'arr-hors', 'arr-tot', 'arr-3', 'arr-ecrit']]);
      if (largeur < 768) {
        expect([largeur, mesure.petites]).toEqual([largeur, []]);
        const bas = await p.locator('#save').boundingBox(), dit = await p.locator('.arr-tel').boundingBox();
        expect([bas && dit && bas.y >= dit.y && bas.y + bas.height <= dit.y + dit.height, net(await p.locator('.arr-tel').innerText())]).toEqual([true, '1 € te revient à 4,760']);
      }
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 90_000);
});
