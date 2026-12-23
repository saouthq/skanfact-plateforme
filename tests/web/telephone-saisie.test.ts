// Le quatrième essai, sur un iPhone (1.390.389 ; docs/telephone.md, « Le plombier ») : ce qu'on tape au doigt.
//   - un prix tapé dans une case préremplie la remplace : « Prix HT » avait oublié son étiquette, 500 y donnait 5 000 ;
//   - « Valider » répond au premier toucher après un prix tapé (la feuille se redessinait sous le doigt) ;
//   - la désignation d'une ligne, et le titre d'une section, se corrigent au téléphone ;
//   - l'acompte déduit d'une facture de solde reste négatif, au millime, même quand on ouvre sa ligne ;
//   - un avoir dit que la quantité écrite est celle qu'on RETIRE, et ce qui restera.
// Tout se joue avec le doigt et le clavier (outils-telephone.ts dit pourquoi).

import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppelIA } from '../../serveur/achats/lecture-ia.ts';
import { QUINCAILLERIE } from '../donnees/lecture/ia-quincaillerie.ts';
import { boite, choisirClient, IPHONE, jour, ligneLibre, monterTelephone, net, ORDINATEUR, photo, RACINE, taper } from './outils-telephone.ts';

// La facture d'essai, sans le numéro : l'IA n'en a lu aucun, la page le demande.
const iaSansNumero: AppelIA = async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ ...QUINCAILLERIE, numero: null, ou: [] }) }] });

describe('la saisie au doigt, sur un iPhone', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { t = await monterTelephone('saisie', { ia: iaSansNumero }); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const rafika = { id: 'c-rafika', name: 'Rafika Khelil', address: 'Rue de Marseille, Ben Arous' };
  const ligne = (label: string, qty: number, unitPrice: number, plus = {}) => ({ label, description: '', qty, unit: 'h', unitPrice, vatRate: 19, ...plus });
  const feuille = '.t-feuille[aria-label="Modifier la ligne"]';

  it('un prix tapé dans sa case la remplace, et « Valider » répond au premier toucher', async () => {
    const a = await t.artisan([['clients', rafika]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/devis');
    await choisirClient(p, 'Rafika');
    await ligneLibre(p, 'Pose du chauffe-eau');
    const prix = p.locator(`${feuille} [data-tf="unitPrice"]`);
    expect(net(await prix.inputValue())).toBe('0,000');
    await taper(prix, '500');
    // Le total suit la frappe : on n'attend pas d'avoir quitté la case.
    expect(net(await p.locator('.tf-tot b').innerText())).toBe('500,000 HT');
    await photo(p, 'ligne-prix');
    // UN toucher, le curseur encore dans la case.
    await p.locator(`${feuille} [data-tf-ok]`).tap();
    await expect.poll(() => p.locator(feuille).count(), { timeout: 3_000 }).toBe(0);
    expect(net(await p.locator('#ed-tel-l .t-l .m').first().innerText())).toBe('500,000');
    // Un prix déjà juste se remplace aussi, sans se mélanger ; et « + » compte sur la quantité qu'on vient de taper.
    await p.locator('#ed-tel-l .t-l').first().tap();
    await taper(prix, '145,5');
    await taper(p.locator(`${feuille} [data-tf="qty"]`), '3');
    await p.locator(`${feuille} [data-pas="1"]`).tap();
    expect(await p.locator(`${feuille} [data-tf="qty"]`).inputValue()).toBe('4');
    expect(net(await prix.inputValue())).toBe('145,500');
    // Le prix TTC se remplace de même ; la remise tapée éteint « Aucune ».
    await p.locator(`${feuille} [data-rem="autre"]`).tap();
    await p.keyboard.type('15');
    expect(await p.locator(`${feuille} [data-rem].on:visible`).count()).toBe(0);
    await p.locator(`${feuille} [data-tf-ok]`).tap();
    await expect.poll(() => p.locator(feuille).count(), { timeout: 3_000 }).toBe(0);
    expect(net(await p.locator('#ed-tel-l .t-l small').first().innerText())).toBe('4 × 145,500 · remise 15 %');
    // Safari n'enlève pas le curseur de la case quand on touche un bouton : « Valider » prend quand même le nombre tapé.
    await p.locator('#ed-tel-l .t-l').first().tap();
    await taper(prix, '38,475');
    await p.locator(`${feuille} [data-tf-ok]`).evaluate((b) => (b as HTMLButtonElement).click());
    expect(net(await p.locator('#ed-tel-l .t-l small').first().innerText())).toBe('4 × 38,475 · remise 15 %');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une lettre ou un nombre illisible ne se compte pas à la place de ce qu\'on voit', async () => {
    const a = await t.artisan([['clients', rafika]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/devis');
    await choisirClient(p, 'Rafika');
    await ligneLibre(p, 'Déplacement');
    const prix = p.locator(`${feuille} [data-tf="unitPrice"]`);
    // « 42a » s'affiche 42 : il se compte 42 (il se comptait 0, lu avant d'être nettoyé).
    await taper(prix, '42a');
    expect(await prix.inputValue()).toBe('42');
    expect(net(await p.locator('.tf-tot b').innerText())).toBe('42,000 HT');
    // « 12,,5 » ne se lit pas : « Valider » montre la case au lieu d'écrire zéro.
    await taper(prix, '12,,5');
    await p.locator(`${feuille} [data-tf-ok]`).tap();
    expect(await prix.evaluate((e) => e.classList.contains('champ-faute'))).toBe(true);
    expect(await p.locator('#toast').innerText()).toContain('Ce nombre ne se lit pas');
    expect(await p.locator(feuille).count()).toBe(1);
    expect(erreurs).toEqual([]);
    await cx.close();
    // La même règle à l'ordinateur, sur une case qui se lit à la frappe : la remise « 5a » s'affiche 5 et retire 5 %.
    await t.ecrire(a, [['documents', { id: 'dr', type: 'devis', number: 'DEV-2026-001', status: 'brouillon', date: jour(), clientId: 'c-rafika', createdAt: 1, discountRate: 0, withholdingRate: 0, payments: [], lines: [ligne('Dépannage', 4, 25)] }]]);
    const o = await t.ouvrir(a, '#/doc/dr', ORDINATEUR);
    await o.p.locator('#ed-remise').click();
    await o.p.keyboard.type('5a');
    expect(await o.p.locator('#ed-remise').inputValue()).toBe('5');
    expect(net(await o.p.locator('#totals').innerText())).toMatch(/Remise 5 % − 5,000/);
    expect(o.erreurs).toEqual([]);
    await o.cx.close();
  }, 120_000);

  it('la désignation et un titre de section se corrigent au téléphone, sans toucher au prix ni à l\'article', async () => {
    const a = await t.artisan([['clients', rafika], ['catalog', { id: 'cu', label: 'Tube cuivre 16', unit: 'm', unitPrice: 9.25, vatRate: 19 }],
      ['documents', { id: 'dv', type: 'devis', number: 'DEV-2026-001', status: 'brouillon', date: jour(), clientId: 'c-rafika', createdAt: 1, discountRate: 0, withholdingRate: 0, payments: [],
        lines: [{ kind: 'titre', label: 'Sale de bain' }, ligne('deplacement', 1, 30), { ...ligne('Tube cuivre 16', 12, 9.25), unit: 'm', itemId: 'cu' }] }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/dv');
    await p.locator('#ed-tel-l .t-l').first().tap();
    const nom = p.locator('.t-feuille [data-tf-nom]');
    // Ouvrir la feuille ne sort pas le clavier : il la couvrirait.
    expect(await nom.evaluate((e) => e === document.activeElement)).toBe(false);
    expect((await boite(p.locator('.t-feuille [data-tf-ok]'))).bas).toBeLessThanOrEqual(IPHONE.hauteur);
    await photo(p, 'ligne-nom');
    await nom.tap(); await p.keyboard.press('Control+A'); await p.keyboard.type('Déplacement à Ben Arous');
    await p.locator('.t-feuille [data-tf-ok]').tap();
    await expect.poll(() => p.locator('.t-feuille').count(), { timeout: 3_000 }).toBe(0);
    expect(net(await p.locator('#ed-tel-l .t-l').first().innerText())).toBe('Déplacement à Ben Arous 30,000 1 h × 30,000');
    // Une ligne sans nom se refuse, en montrant la case : son prix partirait sur la facture sans dire ce qu'il paie.
    await p.locator('#ed-tel-l .t-l').nth(1).tap();
    await nom.tap(); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete');
    await p.locator('.t-feuille [data-tf-ok]').tap();
    expect(await nom.evaluate((e) => e.classList.contains('champ-faute') && e === document.activeElement)).toBe(true);
    await p.keyboard.type('Cuivre 16 mm');
    await p.locator('.t-feuille [data-tf-ok]').tap();
    await expect.poll(() => p.locator('.t-feuille').count(), { timeout: 3_000 }).toBe(0);
    // Le titre de la section : sa feuille n'a que son nom.
    await p.locator('#ed-tel-l .t-titre').tap();
    expect(await p.locator('.t-feuille [data-tf]').count()).toBe(0);
    await nom.tap(); await p.keyboard.press('Control+A'); await p.keyboard.type('Salle de bain');
    // Toucher à côté range d'abord le clavier ; une seconde fois, la feuille se ferme et garde ce qu'on a tapé.
    await p.touchscreen.tap(195, 40);
    expect(await p.locator('.t-feuille').count()).toBe(1);
    await p.touchscreen.tap(195, 40);
    await expect.poll(() => p.locator('.t-feuille').count(), { timeout: 3_000 }).toBe(0);
    expect(await p.locator('#ed-tel-l .t-titre').innerText()).toBe('Salle de bain');
    await p.locator('#ed-geste #save').tap();
    await expect.poll(async () => JSON.stringify(await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)), { timeout: 15_000 }).toContain('Cuivre 16 mm');
    await p.reload();
    await p.locator('#ed-tel-l .t-l').first().waitFor({ timeout: 20_000 });
    expect((await p.locator('#ed-tel-l').innerText()).split('\n').map(net).filter(Boolean).slice(0, 8)).toEqual(['Salle de bain', 'Déplacement à Ben Arous', '30,000', '1 h × 30,000', 'Cuivre 16 mm', '111,000', '12 m × 9,250', 'Ajouter une ligne']);
    // L'article du catalogue reste relié à sa ligne, sous son nouveau nom.
    expect(JSON.stringify(await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton))).toMatch(/"itemId":"cu"/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('l\'acompte déduit d\'une facture de solde reste négatif quand on ouvre sa ligne', async () => {
    const a = await t.artisan([['clients', rafika], ['documents', { id: 'fs', type: 'facture', number: '', status: 'brouillon', date: jour(), clientId: 'c-rafika', createdAt: 1, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [],
      lines: [ligne('Chauffe-eau posé', 1, 480), { label: 'Acompte déjà facturé (FAC-2026-001)', description: '', qty: 1, unit: '', unitPrice: -170.555, vatRate: 19, noDiscount: true }] }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/fs');
    await p.locator('#ed-tel-l .t-l').nth(1).tap();
    expect(await p.locator(`${feuille} [data-tf="unitPrice"]`).evaluate((e) => (e as HTMLInputElement).readOnly)).toBe(true);
    const nom = p.locator('.t-feuille [data-tf-nom]');
    await nom.tap(); await p.keyboard.press('End'); await p.keyboard.type(' du 3 mars');
    await p.locator(`${feuille} [data-tf-ok]`).tap();
    await expect.poll(() => p.locator(feuille).count(), { timeout: 3_000 }).toBe(0);
    expect(net(await p.locator('#ed-tel-l .t-l').nth(1).innerText())).toBe('Acompte déjà facturé (FAC-2026-001) du 3 mars − 170,555 1 × − 170,555');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un avoir demande la quantité à RETIRER et dit ce qui restera, les avoirs déjà émis comptés', async () => {
    const a = await t.artisan([['clients', rafika]]);
    const lignes = [ligne('Dépannage', 5, 25), ligne('Déplacement', 1, 30)];
    const fac = await t.emettre(a, { id: 'f1', type: 'facture', date: jour(), clientId: 'c-rafika', lines: lignes }, rafika, '184.450');
    await t.emettre(a, { id: 'a1', type: 'avoir', date: jour(), clientId: 'c-rafika', creditOf: 'f1', creditOfNumber: fac, creditReason: 'Erreur', lines: [ligne('Dépannage', 1, 25)] }, rafika, '29.750');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/avoir/f1');
    await p.locator('#ed-tel-l .t-l').first().tap();
    expect(net(await p.locator(feuille).innerText())).toContain('Quantité à retirer');
    // 5 heures facturées, une déjà retirée : il en reste 4 à retirer, et l'avoir les propose.
    expect(net(await p.locator('#tf-reste').innerText())).toBe('Sur la facture : 5 h (un avoir en a déjà retiré 1). Il n\'en restera rien.');
    await taper(p.locator(`${feuille} [data-tf="qty"]`), '2');
    expect(net(await p.locator('#tf-reste').innerText())).toBe('Sur la facture : 5 h (un avoir en a déjà retiré 1). Il en restera 2.');
    await photo(p, 'avoir-ligne');
    await taper(p.locator(`${feuille} [data-tf="qty"]`), '6');
    expect(net(await p.locator('#tf-reste').innerText())).toContain('C\'est plus que ce qu\'elle porte encore : 4.');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('le numéro tapé sur une photo lue, puis « Remplir la pièce » : un seul toucher', async () => {
    const a = await t.artisan();
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/new');
    await p.locator('#photo:not([hidden])').waitFor({ timeout: 15_000 });
    const choix = p.waitForEvent('filechooser');
    await p.locator('#photo').tap();
    await (await choix).setFiles(path.join(RACINE, 'tests/donnees/lecture/quincaillerie-photo.jpg'));
    await p.locator('#ac-ia-lire').tap({ timeout: 15_000 });
    await p.locator('#lec-num').waitFor({ timeout: 60_000 });
    await taper(p.locator('#lec-num'), 'FV-77');
    // Le bouton est sous le doigt au moment d'appuyer ; il y est encore au moment de lever.
    await p.locator('#lec-remplir').scrollIntoViewIfNeeded();
    await p.locator('#lec-remplir').tap();
    await expect.poll(() => p.locator('#lec-remplir').count(), { timeout: 5_000 }).toBe(0);
    // La photo se joint d'abord : la pièce se remplit juste après.
    await expect.poll(() => p.locator('#view [name=number]').inputValue(), { timeout: 10_000 }).toBe('FV-77');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
