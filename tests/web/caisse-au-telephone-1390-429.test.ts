// (1.390.429, affichage au téléphone et à la tablette, constats 7 et 14) Vendre et encaisser avec un téléphone, du petit Android au grand
// iPhone, dans le navigateur (l'adresse prend de la hauteur) comme dans l'application installée. « Valider » flottait sur les billets et le
// pavé, « Carte » et « Chèque » disparaissaient dessous, la monnaie à rendre sortait de l'écran, qui s'ouvrait à mi-hauteur ; et un ticket
// sans article prenait 40 % de la page.
//
// L'essai mesure ce que le doigt atteint : chaque bouton de l'écran, amené sous les yeux, se touche en son milieu.

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { monterTelephone, net, photo, type Artisan, type Ecran } from './outils-telephone.ts';

const TAILLES: Record<string, Ecran> = {
  'petit Android': { largeur: 320, hauteur: 568, doigt: true }, 'Android, navigateur': { largeur: 360, hauteur: 640, doigt: true },
  'iPhone, navigateur': { largeur: 390, hauteur: 664, doigt: true }, 'iPhone, application': { largeur: 390, hauteur: 844, doigt: true },
};

// Ce qui se voit sans défiler, et ce qu'un doigt atteint : chaque bouton du cadre, amené sous les yeux, répond en son milieu et sur ses bords.
const couverts = (cadre: string) => {
  const mal: string[] = [];
  for (const b of document.querySelectorAll<HTMLElement>(`${cadre} button, ${cadre} input, ${cadre} label`)) {
    if (!b.getBoundingClientRect().width || !b.checkVisibility({ visibilityProperty: true })) continue;
    b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect(), mot = (b.textContent || b.getAttribute('aria-label') || b.id).replace(/\s+/g, ' ').trim().slice(0, 30);
    if (r.left < -1 || r.right > document.documentElement.clientWidth + 1) { mal.push(`« ${mot} » sort de l'écran`); continue; }
    for (const [x, y] of [[.5, .5], [.1, .5], [.9, .5], [.5, .15], [.5, .85]] as const) {
      const t = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
      if (!t || !(b.contains(t) || t.contains(b))) { mal.push(`« ${mot} » couvert par « ${(t?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30)} »`); break; }
    }
  }
  return mal;
};
// Sans défiler : rien ne flotte sur la page que le pied de « Valider ». Une touche du pavé qu'on voit répond ; ce qui la couvre n'est que lui.
const flotte = () => {
  const mal: string[] = [];
  for (const b of document.querySelectorAll<HTMLElement>('#cs-paiement button, #cs-paiement input')) {
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (!r.width || y < 0 || y > innerHeight || b.closest('.ct-pied-colle')) continue;
    const t = document.elementFromPoint(x, y);
    if (t && !b.contains(t) && !t.contains(b) && !t.closest('.ct-pied-colle, .ct-tete')) mal.push(`« ${(b.textContent || b.id).trim().slice(0, 24)} » couvert par « ${(t.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30)} »`);
  }
  return mal;
};
// Une chose se voit en entier sans défiler, et rien ne la couvre.
const seVoit = (p: Page, sel: string) => p.locator(sel).first().evaluate((e) => {
  const r = e.getBoundingClientRect(), nu = [.12, .5, .88].every((y) => { const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * y); return !!t && (e.contains(t) || t.contains(e)); });
  return r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= document.documentElement.clientWidth + 1 && nu && (e as HTMLElement).scrollWidth <= (e as HTMLElement).clientWidth + 1;
});
const haut = (p: Page, sel: string) => p.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().height));

describe('la caisse au téléphone', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  beforeAll(async () => {
    t = await monterTelephone('caisse-tel');
    const article = (id: string, label: string, prix: number, rang: number) => ['catalog', { id, label, unit: 'unité', unitPrice: prix, vatRate: 19, tracked: true, initialQty: 400, createdAt: rang }] as [string, Record<string, unknown>];
    const compte = (id: string, name: string, kind: string, isDefault: boolean) => ['accounts', { id, name, kind, bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault }] as [string, Record<string, unknown>];
    a = await t.artisan([compte('k-caisse', 'Caisse', 'caisse', false), compte('k-banque', 'Banque de l\'Habitat', 'banque', true),
      article('baguette', 'Baguette', .21, 1), article('beurre', 'Beurre doux 250 g', 5.2, 2), article('clim', 'Climatiseur 24 000 BTU', 1088.235, 3), article('eau', 'Eau minérale 1,5 L', .8, 4),
      article('huile', 'Huile d\'olive 1 L', 21.5, 5), article('lait', 'Lait demi-écrémé 1 L', 1.35, 6), article('savon', 'Savon vert', 1.9, 7), article('the', 'Thé vert 250 g', 3.4, 8)]);
    await t.societe(a, { setupDone: true });
    expect((await t.api('POST', `/entreprises/${a.ent}/caisse/ouvrir`, a.jeton, { fond: '50' })).motif).toBeUndefined();
  }, 180_000);
  afterAll(async () => { await t?.fermer(); });

  const tuile = (p: Page, nom: string) => p.locator('.cs-art').filter({ hasText: nom });

  it('le ticket replié garde sa taille, vide ou non : deux touchers au même endroit font deux articles, et on voit ce qu\'on vend', async () => {
    const mal: string[] = [];
    for (const [nom, e] of Object.entries(TAILLES)) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/caisse', e);
      await p.locator('.cs-art').first().waitFor();
      const vide = await haut(p, '#cs-ticket');
      if (vide > e.hauteur * .3) mal.push(`${nom} : le ticket vide prend ${Math.round(vide / e.hauteur * 100)} % de l'écran`);
      const entieres = await p.locator('.cs-art').evaluateAll((l) => {
        const bas = document.querySelector('#cs-ticket')?.getBoundingClientRect().top ?? 0;
        return l.map((x) => x.getBoundingClientRect()).filter((r) => r.bottom <= bas + 1).sort((m, n) => n.bottom - m.bottom).map((r) => ({ x: r.left + r.width / 2, y: r.bottom - 12 }));
      });
      if (entieres.length < 2) mal.push(`${nom} : ${entieres.length} article en entier au-dessus du ticket`);
      await photo(p, `429-vente-vide-${e.largeur}-${e.hauteur}`);
      // Le même article deux fois, du même doigt, sur la tuile la plus basse : le second toucher ne tombe pas sur le ticket.
      const doigt = entieres[0];
      if (doigt) {
        for (let i = 0; i < 2; i++) { await p.touchscreen.tap(doigt.x, doigt.y); await p.waitForTimeout(150); }
        const dit = net(await p.locator('#cs-ticket-tirer').innerText().catch(() => 'un autre écran'));
        if (!dit.includes('2 articles') || await p.locator('#modal-root .modal').count()) mal.push(`${nom} : deux touchers au même endroit donnent « ${dit} »`);
      }
      // Trois articles différents : le ticket replié ne grandit pas d'une ligne à chacun.
      for (const x of ['Beurre', 'Savon']) if (await p.locator('.cs-art').count()) await tuile(p, x).evaluate((b) => { (b as HTMLElement).click(); });
      const plein = await p.locator('#cs-ticket').count() ? await haut(p, '#cs-ticket') : 0;
      if (Math.abs(plein - vide) > 1) mal.push(`${nom} : le ticket replié passe de ${vide} à ${plein} points de haut`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(mal).toEqual([]);
  }, 240_000);

  it('le ticket dit la dernière ligne et le total ; déplié, tout y est', async () => {
    const mal: string[] = [];
    for (const [nom, e] of Object.entries(TAILLES)) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/caisse', e);
      await p.locator('.cs-art').first().waitFor();
      for (const x of ['Baguette', 'Beurre', 'Eau minérale', 'Huile', 'Savon']) await tuile(p, x).evaluate((b) => { (b as HTMLElement).click(); });
      expect(net(await p.locator('#cs-ticket-tirer').innerText()), nom).toContain('Ticket · 5 articles');
      if (!await seVoit(p, '#cs-zone .ct-ligne:last-child .ct-ligne-nom')) mal.push(`${nom} : la dernière ligne ne se lit pas`);
      expect([await seVoit(p, '#cs-total'), await seVoit(p, '#cs-encaisser')], `${nom} : le total, « Encaisser »`).toEqual([true, true]);
      expect(net(await p.locator('#cs-total').innerText())).toBe('35,236 DT');
      await photo(p, `429-vente-${e.largeur}-${e.hauteur}`);
      await p.locator('#cs-ticket-tirer').tap();
      for (const s of ['#cs-client-bouton', '#cs-remise-bouton', '#cs-vider', '[data-plus="0"]']) expect(await p.locator(s).isVisible(), `${nom} : ${s}`).toBe(true);
      expect(net(await p.locator('#cs-encaisser').innerText())).toBe('Encaisser 35,236 DT');
      for (const y of [0, 9999]) {
        await p.evaluate((n) => { scrollTo(0, n); }, y);
        for (const s of ['#cs-ticket-tirer', '#cs-encaisser']) if (!await seVoit(p, s)) mal.push(`${nom}, déplié, ${y ? 'en bas' : 'en haut'} de page : ${s} ne se voit pas en entier`);
      }
      mal.push(...(await p.evaluate(couverts, '#cs-ticket')).map((y) => `${nom}, déplié : ${y}`));
      await photo(p, `429-ticket-${e.largeur}-${e.hauteur}`);
      // Replié de nouveau, c'est encore la dernière ligne qui se lit, pas la première.
      await p.locator('#cs-ticket-tirer').tap();
      await p.locator('#cs-ticket:not(.ouvert)').waitFor();
      if (!await seVoit(p, '#cs-zone .ct-ligne:last-child .ct-ligne-nom')) mal.push(`${nom}, replié de nouveau : la dernière ligne ne se lit pas`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(mal).toEqual([]);
  }, 240_000);

  it('encaisser : tout se touche, « Valider » reste en bas sans rien couvrir, la monnaie se lit en entier', async () => {
    const mal: string[] = [];
    for (const [nom, e] of Object.entries(TAILLES)) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/caisse', e);
      await tuile(p, 'Climatiseur').tap();
      await p.evaluate(() => { scrollTo(0, 400); });
      await p.locator('#cs-encaisser').tap();
      await p.locator('#cs-paiement').waitFor();
      if (await p.evaluate(() => scrollY)) mal.push(`${nom} : l'encaissement s'ouvre à mi-hauteur`);
      for (const s of ['#cs-a-payer', '[data-mode="especes"]', '[data-mode="carte"]', '[data-mode="cheque"]', '[data-mode="compte"]', '#cs-bon', '#cs-valider']) if (await p.locator(s).count() && !await seVoit(p, s)) mal.push(`${nom} : ${s} ne se voit pas en arrivant`);
      await photo(p, `429-payer-${e.largeur}-${e.hauteur}`);
      mal.push(...(await p.evaluate(flotte)).map((x) => `${nom}, en arrivant : ${x}`));
      mal.push(...(await p.evaluate(couverts, '#cs-paiement')).map((x) => `${nom} : ${x}`));
      await photo(p, `429-payer-bas-${e.largeur}-${e.hauteur}`);
      // Une part se prend, sans rien pousser sous le doigt.
      const place = () => p.locator('#cs-pave [data-touche="5"]').evaluate((x) => { const r = x.getBoundingClientRect(); return Math.round(r.top + scrollY); });
      const avant = await place();
      for (const k of ['5', '0', '0']) await p.locator(`#cs-pave [data-touche="${k}"]`).tap();
      expect(await place(), `${nom} : le pavé a bougé`).toBe(avant);
      expect(net(await p.locator('#cs-partie').innerText())).toBe('Prendre 500,000 DT, puis le reste');
      expect(await p.locator('#cs-partie').isEnabled()).toBe(true);
      // 1 295,000 DT, payés avec 2 000 : 705,000 à rendre.
      for (let i = 0; i < 3; i++) await p.locator('#cs-pave [data-touche="⌫"]').tap();
      for (const k of ['2', '0', '0', '0']) await p.locator(`#cs-pave [data-touche="${k}"]`).tap();
      expect(net(await p.locator('#cs-valider').innerText())).toBe('Valider · rendre 705,000 DT');
      expect(await seVoit(p, '#cs-valider'), `${nom} : « Valider »`).toBe(true);
      await p.locator('#cs-valider').tap();
      await p.locator('#cs-rendu-ecran').waitFor();
      if (await p.evaluate(() => scrollY)) mal.push(`${nom} : la monnaie s'ouvre à mi-hauteur`);
      expect(net(await p.locator('#cs-a-rendre').innerText())).toBe('705,000 DT');
      for (const s of ['#cs-a-rendre', '#cs-nouvelle']) if (!await seVoit(p, s)) mal.push(`${nom} : ${s} ne se voit pas en entier`);
      if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) mal.push(`${nom} : la monnaie est plus large que l'écran`);
      await photo(p, `429-rendu-${e.largeur}-${e.hauteur}`);
      mal.push(...(await p.evaluate(couverts, '#cs-rendu-ecran')).map((x) => `${nom}, la monnaie : ${x}`));
      await p.locator('#cs-nouvelle').tap();
      await p.locator('.cs-art').first().waitFor();
      // Une grosse vente, payée juste : 12 950,000 DT se lisent en entier, de la première étape à la dernière.
      for (let i = 0; i < 10; i++) await tuile(p, 'Climatiseur').evaluate((b) => { (b as HTMLElement).click(); });
      if (!await seVoit(p, '#cs-total')) mal.push(`${nom} : le total d'une grosse vente ne se lit pas en entier`);
      const reste = await p.evaluate(() => (document.querySelector('#cs-encaisser')?.getBoundingClientRect().left ?? 0) - (document.querySelector('#cs-total')?.getBoundingClientRect().right ?? 0));
      if (reste < 4) mal.push(`${nom} : le total d'une grosse vente passe sous « Encaisser » (${Math.round(reste)})`);
      await photo(p, `429-grosse-${e.largeur}-${e.hauteur}`);
      await p.locator('#cs-encaisser').tap();
      await p.locator('#cs-paiement').waitFor();
      if (!await seVoit(p, '#cs-a-payer')) mal.push(`${nom} : 12 950,000 DT à payer ne se lisent pas en entier`);
      await p.locator('#cs-valider').tap();
      await p.locator('#cs-rendu-ecran').waitFor();
      expect(net(await p.locator('#cs-paye').innerText())).toBe('12 950,000 DT');
      if (!await seVoit(p, '#cs-paye')) mal.push(`${nom} : 12 950,000 DT payés ne se lisent pas en entier`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(mal).toEqual([]);
  }, 240_000);
});
