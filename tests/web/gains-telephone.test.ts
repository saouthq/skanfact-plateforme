// Les gains rapides de la revue de l'entreprise (23/12/2026), au téléphone (390 × 664), au doigt :
//   - « Factures » : la première facture se voit sans faire défiler ; « Guide-moi » en dessin seul, « Exporter… » dans « ⋯ »,
//     la synthèse sur une ligne (UE8, UE21) ; l'accueil pareil ;
//   - « Photo d'un achat » toujours dans « + », la dépense à l'ordinateur (UE15).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { boite, IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
const rafika = { id: 'c-rafika', name: 'Rafika Khelil', address: 'Ben Arous', phone: '98 123 456' };
const lignes = [{ label: 'Remplacement du chauffe-eau', description: '', qty: 1, unit: 'u', unitPrice: 575, vatRate: 19 }];

describe('les gains rapides de la revue, au téléphone', () => {
  let t: Outil;
  let a: Artisan;
  beforeAll(async () => {
    t = await monterTelephone('gains-telephone');
    const essai = await t.artisan();
    // Une vraie entreprise, sans la bande de l'exemple, qui n'a pas dit son métier.
    a = { jeton: essai.jeton, ent: String((await t.api('POST', '/entreprises', essai.jeton, { raisonSociale: 'Mongi Plomberie' })).id) };
    await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton);
    await t.ecrire(a, [['clients', rafika]]);
    for (const id of ['f1', 'f2', 'f3']) await t.emettre(a, { id, type: 'facture', date: jour(), clientId: rafika.id, lines: lignes, applyStamp: false }, rafika, '684.250');
  }, 180_000);
  afterAll(async () => { await t?.fermer(); });
  // « Guide-moi » : son dessin seul (44 × 44), son nom toujours lu, sur la rangée du titre.
  const guideEnDessin = async (p: Page, bord = 340) => {
    const g = p.locator('#view .page-head').getByRole('button', { name: 'Guide-moi', exact: true });
    await g.waitFor();
    const b = await boite(g), h1 = await boite(p.locator('#view h1').first());
    expect([b.large, b.grand, await g.locator('span').isVisible()]).toEqual([44, 44, false]);
    expect(b.haut).toBeLessThan(h1.bas);
    expect(b.droite).toBeGreaterThan(bord);
    expect(h1.droite).toBeLessThanOrEqual(b.gauche);
  };

  for (const sombre of [false, true]) {
    it(`« Factures » : la première facture se voit sans défiler, les outils tiennent sur la rangée du titre${sombre ? ' (sombre)' : ''}`, async () => {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', IPHONE, { sombre });
      const premiere = p.locator('#list-wrap tr[data-id]').first();
      await premiere.waitFor({ timeout: 20_000 });
      await guideEnDessin(p, 300); // « ⋯ » est à sa droite (le dessin validé le 23/12/2026)
      await photo(p, `gains-tel-factures${sombre ? '-sombre' : ''}`);
      const onglets = (await boite(p.locator('.sb-onglets'))).haut, f = await boite(premiere);
      expect(f.haut).toBeLessThan(onglets - 60);
      // La synthèse : une ligne, le nombre et l'argent.
      const tuile = p.locator('#lf-tuiles .tuile.large');
      expect((await boite(tuile)).grand).toBeLessThanOrEqual(48);
      expect(net(await tuile.innerText())).toBe('À encaisser · 3 factures 2 052,750 DT');
      // « ⋯ » porte ce qui a quitté l'en-tête, et le fait.
      expect(await p.locator('#lf-exporter').isVisible()).toBe(false);
      await p.locator('#lf-plus').tap();
      expect((await p.locator('.gestes-menu [role=menuitem]').allInnerTexts()).map((x) => net(x).split(' Le ')[0]?.split(' Choisis')[0])).toEqual(['Exporter…', 'Nouvel avoir']);
      await p.getByRole('menuitem', { name: /^Exporter…/ }).tap();
      await expect.poll(() => p.locator('#modal-root .modal h2').count()).toBe(1);
      expect(erreurs).toEqual([]);
      await cx.close();
    }, 90_000);
  }

  it('l\'accueil garde « Guide-moi » en dessin seul, à côté du bonjour', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    await guideEnDessin(p);
    await photo(p, 'gains-tel-accueil');
    // Il ouvre toujours ce qu'il ouvrait.
    await p.locator('#guide-moi').tap();
    await expect.poll(() => p.locator('.guide-menu').count()).toBe(1);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('« Photo d\'un achat » est toujours dans « + » au téléphone, en premier ; à l\'ordinateur la dépense reste', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    await p.locator('.sb-onglets [data-tel="creer"]').tap();
    const tuiles = p.locator('.sb-feuille [data-action]');
    await tuiles.first().waitFor();
    expect(await tuiles.evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.titre))).toEqual(['Photo d’un achat', 'Facture', 'Devis', 'Client']);
    await photo(p, 'gains-tel-creer');
    expect(erreurs).toEqual([]);
    await cx.close();
    const o = await t.ouvrir(a, '#/dashboard', ORDINATEUR);
    expect(await o.p.evaluate(() => (window as unknown as { __creer: () => { actions: { titre: string }[] } }).__creer().actions.map((x) => x.titre))).toEqual(['Facture', 'Devis', 'Dépense', 'Client']);
    await o.cx.close();
  }, 90_000);
});
