// 1.390.400 — trois détails vus au téléphone en dessinant « Scanner » : à l'inventaire, la rangée de boutons collée en bas cachait
// les articles qu'on compte ; sur Android, le clavier fermé laissait le bas de l'écran vide ; en sombre, la case de la recherche se peignait d'un rectangle plus foncé que sa boîte.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boite, IPHONE, monterTelephone, ORDINATEUR, photo, touchable, type Artisan } from './outils-telephone.ts';

describe('deux détails du téléphone', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  beforeAll(async () => {
    t = await monterTelephone('tel-details');
    const e = await t.artisan();
    a = { jeton: e.jeton, ent: String((await t.api('POST', '/entreprises', e.jeton, { raisonSociale: 'Quincaillerie Ferchichi' })).id) };
    await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton);
    await t.ecrire(a, Array.from({ length: 12 }, (_, i) => ['catalog', { id: `a${i}`, label: `Article ${String(i + 1).padStart(2, '0')}`, unit: 'u', unitPrice: 10, vatRate: 19, tracked: true, buyPrice: 6, initialStock: 31 }] as [string, Record<string, unknown>]));
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  it('à l\'inventaire, les articles se voient ; « Scanner » et « Enregistrer » tiennent sur une ligne, au-dessus des onglets', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/stock', { ...IPHONE, hauteur: 844 });
    await p.locator('#st-tabs button[data-tab="inventaire"]').click();
    await p.locator('#st-body .inv-in').first().waitFor();
    // Une carte d'article au milieu de l'écran, et ce que le doigt touche juste au-dessus des onglets.
    await p.locator('#st-body tr[data-ligne]').nth(2).evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().top - 300));
    const onglets = (await boite(p.locator('.sb-onglets'))).haut;
    const dessous = (au: number) => p.evaluate(([x, y]) => { const e = document.elementFromPoint(x as number, y as number); return e?.closest('.inv-barre') ? 'barre' : e?.closest('#st-body table.list') ? 'article' : e?.className ?? ''; }, [195, onglets - au]);
    const barre = async () => { const [s, e] = [await boite(p.locator('#inv-scanner')), await boite(p.locator('#inv-apply'))]; return [s.haut === e.haut, s.grand >= 44 && e.grand >= 44, e.bas <= onglets, await touchable(p.locator('#inv-scanner'))]; };
    await photo(p, 'tel-details-inventaire');
    expect([await dessous(30), await dessous(100), await dessous(170), await barre()]).toEqual(['barre', 'article', 'article', [true, true, true, true]]);

    // Le temps de taper un nombre, la barre laisse la place au clavier ; le clavier fermé, elle revient (Android le ferme sans quitter le champ).
    await p.locator('#st-body .inv-in').nth(2).tap();
    await p.keyboard.type('30');
    expect(await dessous(30)).toBe('article');
    const clavier = (haut: number) => p.evaluate((h) => { const v = window.visualViewport as VisualViewport; Object.defineProperty(v, 'height', { value: h, configurable: true }); v.dispatchEvent(new Event('resize')); }, haut);
    await clavier(500);
    expect(await p.evaluate(() => (document.activeElement as HTMLElement).className)).toContain('inv-in');
    await clavier(844);
    await expect.poll(() => dessous(30)).toBe('barre');
    expect([await p.locator('#inv-apply').innerText(), await barre(), await touchable(p.locator('#inv-apply'))]).toEqual(['Enregistrer 1 écart', [true, true, true, true], true]);
    await photo(p, 'tel-details-inventaire-compte');
    // Les deux autres gestes sont sous « ⋯ », à côté du titre.
    await p.locator('#inv-plus').tap();
    for (const de of ['inv-clear', 'inv-import']) expect([de, await touchable(p.locator(`[data-geste-de="${de}"]`))]).toEqual([de, true]);
    await photo(p, 'tel-details-inventaire-fin');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('en sombre, la case de la recherche a la couleur de sa boîte, au téléphone comme à l\'ordinateur', async () => {
    for (const ecran of [IPHONE, ORDINATEUR]) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/stock', ecran, { sombre: true });
      if (ecran.doigt) { await p.locator('.sb-onglets [data-tel="plus"]').tap(); await p.locator('[data-plus="chercher"]').tap(); } else await p.keyboard.press('Control+k');
      await p.locator('#pal-q').waitFor();
      expect(await p.locator('#pal-q').evaluate((e) => [document.body.classList.contains('dark'), document.activeElement === e, getComputedStyle(e).backgroundColor])).toEqual([true, true, 'rgba(0, 0, 0, 0)']);
      await photo(p, `tel-details-recherche-${ecran.largeur}`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);
});
