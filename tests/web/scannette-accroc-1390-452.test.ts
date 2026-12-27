// Une scannette sans fil, ou un poste chargé, laisse parfois passer plus de 50 ms entre deux touches d'un même code (1.390.452 ; docs/scannette.md).
// Coupé là, la moitié du code restait dans la case, et le code suivant se collait au bout. Les heures des touches sont données au navigateur.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, net, scannette, type Obj } from './atelier-ventes.ts';

const FARINE = '6190000000200', HUILE = '6190000000201', INCONNU = '6190000000999';

describe('la scannette qui marque un accroc', () => {
  const a = atelier('scannette-accroc-1390-452');
  const objets: [string, Obj][] = [
    ['clients', { id: 'c1', name: 'Saïda Ben Salah' }],
    ['catalog', { id: 'farine', label: 'Farine 1 kg', code: FARINE, unit: 'u', unitPrice: 1.2, vatRate: 7 }],
    ['catalog', { id: 'huile', label: 'Huile d\'olive 1 L', code: HUILE, unit: 'u', unitPrice: 13.866, vatRate: 19 }],
  ];
  const lignes = (p: Page) => p.locator('#lines tr:has([data-k=qty])').evaluateAll((l) => l.map((tr) => ['label', 'qty']
    .map((k) => (tr.querySelector(`input[data-k=${k}]`) as HTMLInputElement | null)?.value ?? '').join(' | ')));
  const barre = (p: Page) => p.evaluate(() => [document.activeElement?.id, (document.getElementById('ed-ajout') as HTMLInputElement).value]);

  it('un code coupé par un accroc se lit en entier, et le suivant ne se colle pas au bout', async () => {
    const { jeton } = await a.personne('hichem');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Épicerie du Port' }, objets });
    const { p, cx, erreurs, toast } = await a.ouvrir(jeton, ent, '#/doc/new/facture');
    const scanner = await scannette(cx, p);
    await p.locator('#ed-ajout').waitFor({ timeout: 20_000 });
    await p.locator('#ed-ajout').click();
    // Dans la barre d'ajout : un arrêt au milieu du code, puis un code sans accroc.
    await scanner(FARINE); await scanner(FARINE, { 6: 120 }); await scanner(HUILE);
    expect(await lignes(p)).toEqual(['Farine 1 kg | 2', 'Huile d\'olive 1 L | 1']);
    expect(await barre(p)).toEqual(['ed-ajout', '']);
    // Un début lent, une fin rapide : le code entier, jamais sa fin.
    await scanner(HUILE, { 1: 70, 2: 70, 3: 70, 4: 70, 5: 70, 6: 70, 7: 70 });
    expect(await lignes(p)).toEqual(['Farine 1 kg | 2', 'Huile d\'olive 1 L | 2']);
    expect(await barre(p)).toEqual(['ed-ajout', '']);
    // Un code que le catalogue n'a pas se dit en entier.
    await scanner(INCONNU, { 7: 150 });
    expect(await toast()).toBe(`Aucun article ne porte le code ${INCONNU} : rien n'est ajouté. Créer l'article`);
    expect(await barre(p)).toEqual(['ed-ajout', '']);
    // Le curseur dans une quantité : elle garde ce qu'elle disait, sans un morceau de code.
    await p.locator('#lines tr[data-i="0"] input[data-k=qty]').click();
    await scanner(HUILE, { 5: 200 });
    expect(await lignes(p)).toEqual(['Farine 1 kg | 2', 'Huile d\'olive 1 L | 3']);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('ce qu\'une main tape juste avant n\'est pas du code, et sa frappe n\'en est jamais un', async () => {
    const { jeton } = await a.personne('hichem');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Épicerie du Port' }, objets });
    const { p, cx, erreurs, aller, toast } = await a.ouvrir(jeton, ent, '#/doc/new/facture');
    const scanner = await scannette(cx, p);
    await p.locator('#ed-ajout').waitFor({ timeout: 20_000 });
    await p.locator('#ed-ajout').click();
    await scanner(FARINE);
    // « 5 » tapé dans la quantité, l'huile scannée aussitôt : cinq farines, une huile.
    await p.locator('#lines tr[data-i="0"] input[data-k=qty]').click();
    await p.keyboard.press('Control+A');
    await scanner(`5${HUILE}`, { 1: 250 });
    expect(await lignes(p)).toEqual(['Farine 1 kg | 5', 'Huile d\'olive 1 L | 1']);
    // La case suivante, puis un code que le catalogue n'a pas : il se dit en entier et seul, et la quantité reste celle qu'on a tapée.
    await p.locator('#lines tr[data-i="0"] input[data-k=qty]').click();
    await p.keyboard.press('Control+A');
    await scanner(`7\t${INCONNU}`, { 1: 90, 2: 90 });
    expect(await toast()).toBe(`Aucun article ne porte le code ${INCONNU} : rien n'est ajouté. Créer l'article`);
    expect(await lignes(p)).toEqual(['Farine 1 kg | 7', 'Huile d\'olive 1 L | 1']);
    // La même chose à la souris : une quantité tapée, un clic ailleurs, un code.
    await p.locator('#lines tr[data-i="0"] input[data-k=qty]').click();
    await p.keyboard.press('Control+A');
    await scanner('8', { 0: 3000 }, false);
    await p.locator('#lines tr[data-i="1"] input[data-k=qty]').click();
    await scanner(`${INCONNU.slice(0, -1)}8`);
    expect(await toast()).toBe(`Aucun article ne porte le code ${INCONNU.slice(0, -1)}8 : rien n'est ajouté. Créer l'article`);
    expect(await lignes(p)).toEqual(['Farine 1 kg | 8', 'Huile d\'olive 1 L | 1']);
    // Une référence tapée à la main dans la barre, puis Entrée : la ligne libre, comme toujours.
    await p.locator('#ed-ajout').click();
    await scanner('REF2026X', Object.fromEntries([...'REF2026X'].map((_, i) => [i, 120])));
    expect((await lignes(p)).at(-1)).toBe('REF2026X | 1');
    // Hors d'une pièce : la fiche de l'article, son code entier lu malgré l'accroc.
    await aller('#/clients');
    if (await p.locator('#modal-root .modal').count()) await p.locator('#modal-root .modal-actions button', { hasText: /abandonner|quitter|sans enregistrer/i }).first().click();
    await p.locator('#view h1', { hasText: 'Clients' }).waitFor({ timeout: 10_000 });
    await scanner(HUILE, { 9: 180 });
    await expect.poll(async () => net(await p.locator('#modal-root .scan-fiche h2').innerText().catch(() => '')), { timeout: 10_000 }).toBe('Huile d\'olive 1 L');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);
});
