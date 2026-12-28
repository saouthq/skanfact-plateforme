// Les articles vendus à un millime de leur étiquette (1.390.399, essai de Salma, S1 ; docs/caisse.md, « Le prix tapé est le prix payé »).
// « Veste Carthage M toujours à 189,001 à la caisse, et rien ne me le dit. » Le catalogue le dit, et corrige d'un geste, article par
// article, avec « Annuler » ; un prix qui vient du hors taxe se garde, et la question ne revient pas. La fiche le dit aussi, sous le prix.

import { describe, expect, it } from 'vitest';
import { atelier, net, type Obj } from './atelier-ventes.ts';

describe('les articles vendus à un millime de leur étiquette', () => {
  const a = atelier('etiquettes-1390-399');

  it('le catalogue les compte et les corrige ; la fiche aussi ; sans caisse, rien ne se dit', async () => {
    const { jeton } = await a.personne('salma');
    const article = (id: string, label: string, unitPrice: number): [string, Obj] => ['catalog', { id, label, code: '', unit: 'u', unitPrice, vatRate: 19, tracked: false }];
    // 189 et 85 DT, à 19 %, arrondis au millime hors taxe : 189,001 et 85,001. La robe à 119 DT tombe juste.
    const { ent, objet, changer } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets: [article('veste', 'Veste Carthage', 158.824), article('pantalon', 'Pantalon Rym', 71.429), article('robe', 'Robe Sfax', 100)] });
    const { p, cx, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/catalogue');
    const bandeau = async () => net(await p.locator('#cat-etiquettes').innerText({ timeout: 2_000 }).catch(() => 'absent'));
    const garde = async (id: string) => { const c = (await objet('catalog', id))?.contenu as Obj; return [c.prixEtiquette ?? null, c.sansEtiquette ?? null, (c.unitPrice as Obj)['~n']]; };
    const deux = '2 articles se vendent à un millime de leur étiquette. « Veste Carthage » passe à 189,001 DT à la caisse : son étiquette dit sans doute 189,000 DT. Voir et corriger…';
    await expect.poll(bandeau, { timeout: 20_000 }).toBe(deux);
    await photo('1-catalogue');

    // L'étiquette de la veste dit bien 189 ; le pantalon, lui, se calcule depuis son hors taxe.
    await p.locator('#cat-etiquettes-voir').click();
    expect((await p.locator('#et-liste tbody tr').allInnerTexts()).map(net)).toEqual(['Veste Carthage 189,001 DT 189,000 DT', 'Pantalon Rym 85,001 DT 85,000 DT']);
    expect(await p.locator('#et-ok').innerText()).toBe('Corriger 2 articles');
    await p.locator('[data-et="1"]').uncheck();
    expect(await p.locator('#et-ok').innerText()).toBe('Corriger 1 article');
    await photo('2-fenetre');
    await p.locator('#et-ok').click();
    await expect.poll(toast, { timeout: 5_000 }).toContain('1 article au prix de son étiquette.');
    expect(await bandeau()).toBe('');
    await expect.poll(() => garde('veste'), { timeout: 10_000 }).toEqual([189, null, '158.824']);
    await expect.poll(() => garde('pantalon'), { timeout: 10_000 }).toEqual([null, true, '71.429']);
    // « Annuler » : les deux reviennent, la question aussi.
    await p.locator('#toast-undo').click();
    await expect.poll(bandeau, { timeout: 5_000 }).toBe(deux);
    await expect.poll(async () => [await garde('veste'), await garde('pantalon')], { timeout: 10_000 }).toEqual([[null, null, '158.824'], [null, null, '71.429']]);

    // La fiche le dit sous le prix, et le remet juste d'un clic ; rien ne s'écrit avant « Enregistrer ».
    await p.locator('#list-wrap tr[data-ouvrir=veste]').click();
    expect(await p.locator('#cat-ttc').inputValue()).toBe('189,001');
    expect(net(await p.locator('#cat-ttc-ecart').innerText())).toBe('À la caisse : 189,001 DT. Ton étiquette dit 189,000 ? Vendre à 189,000');
    await photo('3-fiche');
    await p.locator('#cat-etiquette').click();
    expect(await p.locator('#cat-ttc').inputValue()).toBe('189,000');
    expect(net(await p.locator('#cat-ttc-ecart').innerText())).toContain('À la caisse : 189,000 DT, exactement. Sur une facture, une unité fait 189,001 DT');
    expect(await garde('veste')).toEqual([null, null, '158.824']);
    await p.locator('#modal-root .modal-actions .btn-primary').click();
    await expect.poll(() => garde('veste'), { timeout: 10_000 }).toEqual([189, null, '158.824']);
    expect(await bandeau()).toContain('Un article se vend à un millime de son étiquette. « Pantalon Rym »');
    // Un article qui tombe juste ne dit rien.
    await p.locator('#list-wrap tr[data-ouvrir=robe]').click();
    expect(await p.locator('#cat-etiquette').count()).toBe(0);
    await p.locator('#modal-root [data-close]').first().click();
    expect(erreurs).toEqual([]);
    await cx.close();

    // Une entreprise qui n'ouvre pas de caisse : une facture s'écrit au hors taxe, il n'y a rien à corriger.
    await changer('_racine', 'company', { modules: ['stock'] });
    const sans = await a.ouvrir(jeton, ent, '#/catalogue');
    await expect.poll(async () => net(await sans.p.locator('#list-wrap tfoot').innerText().catch(() => '')), { timeout: 20_000 }).toContain('3 articles');
    expect(await sans.p.locator('#cat-etiquettes').innerText()).toBe('');
    await sans.p.locator('#list-wrap tr[data-ouvrir=pantalon]').click();
    expect(await sans.p.locator('#cat-etiquette').count()).toBe(0);
    await sans.cx.close();
  }, 180_000);
});
