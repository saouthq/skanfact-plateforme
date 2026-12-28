// « À VÉRIFIER » à l'écran de l'entreprise (Skander, 23/12/2026) : la mention reste dans nos textes, l'écran la retire et dit UNE
// phrase au bas de la page, « Montre cette page à ton comptable » (« avant de déposer » là où une déclaration se prépare), avec le bouton pour la lui envoyer quand il
// est relié (modules/socle/ecrans/entreprise/montrer-comptable.js). Ce qu'une personne a écrit ne change pas.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jour, monterTelephone, net, ORDINATEUR, photo } from './outils-telephone.ts';
import { ouvrirOnglet } from './livres.ts';

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
const PHRASE = 'Montre cette page à ton comptable avant de déposer.', PHRASE_SIMPLE = 'Montre cette page à ton comptable.';

// Un achat sans pièce jointe : « TVA à payer » a quelque chose d'incertain à montrer. (1.390.463 : sans rien à déclarer, elle n'a plus de phrase à dire.)
const ACHAT: [string, Record<string, unknown>][] = [['suppliers', { id: 's1', name: 'Bois du Sahel' }], ['purchases', { id: 'p1', kind: 'facture', number: 'BS-118', supplierId: 's1', date: jour(), dueDate: jour(), createdAt: 1, currency: 'DT', payments: [], attachments: [],
  lines: [{ label: 'Panneaux de contreplaqué', description: '', qty: 6, unit: '', unitPrice: 41.35, vatRate: 19, destination: 'charge', deductible: true }] }]];

describe('« Montre cette page à ton comptable »', () => {
  let t: Outil;
  beforeAll(async () => { t = await monterTelephone('montrer-comptable'); }, 180_000);
  afterAll(async () => { await t?.fermer(); });

  it('une phrase par page, plus aucune mention à l\'écran ; le bouton quand le comptable est relié ; ce qu\'on a écrit reste', async () => {
    const a = await t.artisan([['clients', { id: 'c1', name: 'À VÉRIFIER avec Ahmed (dépôt)', city: 'Tunis' }], ...ACHAT]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/compta', ORDINATEUR);
    const page = async () => net(await p.locator('#view').innerText());
    const phrase = p.locator('#montrer-comptable');
    // (1.390.462) Les échéances disent dans leur carte que le comptable confirme les dates : la phrase d'à côté s'en va, puis revient avec la TVA.
    for (const [onglet, n] of [['tva', 1], ['calendrier', 0], ['tva', 1]] as const) {
      await ouvrirOnglet(p, onglet);
      if (onglet === 'calendrier') await p.locator('#ec-page').waitFor({ timeout: 15_000 });
      await expect.poll(async () => (await page()).split(PHRASE).length - 1, { timeout: 10_000 }).toBe(n);
      expect(await page()).not.toContain('VÉRIFIER');
    }
    // (1.390.463) Un résultat se montre au comptable, il ne se dépose pas : la phrase s'arrête là.
    await ouvrirOnglet(p, 'resultat');
    await expect.poll(() => phrase.locator('span').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe(PHRASE_SIMPLE);
    await ouvrirOnglet(p, 'tva');
    // Les phrases d'à côté sont entières : une majuscule, un point, pas de parenthèse vide.
    expect(await page()).toContain('un simple ticket ne suffit pas. Voir cet achat');
    expect(await page()).not.toMatch(/\(\s*\)|\.\s*\.|:\s*\.(\s|$)/);
    // Elle est la dernière chose de la page ; sans comptable relié, pas de bouton.
    expect(await phrase.evaluate((e) => e.parentElement?.id === 'view' && !e.nextElementSibling)).toBe(true);
    expect(await phrase.locator('button').count()).toBe(0);
    await photo(p, 'montrer-comptable');
    // Une page où rien n'est incertain ne la dit pas ; ce qu'une personne a écrit s'y lit tel quel.
    await t.aller(p, '#/clients', /Clients/);
    await expect.poll(page).toContain('À VÉRIFIER avec Ahmed (dépôt)');
    expect(await phrase.count()).toBe(0);
    // Une fenêtre la dit aussi, une fois, au-dessus de ses boutons, dès l'ouverture.
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('bilan d\'ouverture');
    await p.locator('#pal-res .res').first().click();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(async () => (net(await fen.innerText().catch(() => ''))).split(PHRASE_SIMPLE).length - 1).toBe(1);
    expect(net(await fen.innerText())).not.toContain('avant de déposer');
    expect(net(await fen.innerText())).not.toContain('VÉRIFIER');
    expect(await fen.locator('.verif-fenetre + .modal-actions').count()).toBe(1);
    await p.keyboard.press('Escape');
    expect(erreurs).toEqual([]);
    await cx.close();

    // Le comptable relié : le bouton lui écrit, en nommant la page.
    await t.comptable(a);
    const o = await t.ouvrir(a, '#/compta', ORDINATEUR);
    await ouvrirOnglet(o.p, 'tva');
    await o.p.locator('#montrer-comptable button').click({ timeout: 15_000 });
    await expect.poll(() => o.p.evaluate(() => location.hash)).toBe('#/comptable');
    await expect.poll(() => o.p.locator('.msg-page textarea, .cpt-page textarea, textarea').first().inputValue().catch(() => ''), { timeout: 15_000 })
      .toBe('Bonjour, peux-tu regarder ma page « Comptabilité › TVA à payer » avant que je dépose ?');
    expect(o.erreurs).toEqual([]);
    await o.cx.close();
  }, 180_000);

  it('dans les Réglages : seulement la page qui a quelque chose d\'incertain, dans sa colonne ; au petit téléphone, la phrase à côté de sa marque', async () => {
    const a = await t.artisan(ACHAT);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/parametres/efacture', { largeur: 820, hauteur: 1180, doigt: true });
    const phrase = p.locator('#montrer-comptable');
    await expect.poll(() => phrase.count(), { timeout: 15_000 }).toBe(1);
    // Dans la colonne de la page, jamais derrière le menu.
    const ou = await p.evaluate(() => { const b = (s: string) => document.querySelector(s)?.getBoundingClientRect(); const f = b('#montrer-comptable'), c = b('.rg-page .carte, .rg-page [data-pane]:not([hidden])'); return { f: f?.left ?? 0, c: c?.left ?? 9999 }; });
    expect(ou.f).toBeGreaterThanOrEqual(ou.c - 1);
    // (1.390.441) Rien ne se dépose depuis les Réglages : la phrase s'arrête au comptable.
    expect(net(await phrase.locator('span').innerText())).toBe(PHRASE_SIMPLE);
    // « Équipe » n'a rien d'incertain : les champs vérifiés à la saisie des autres pages (matricule, e-mail) n'en sont pas.
    await p.locator('#set-tabs [data-tab="equipe"]').tap();
    await expect.poll(() => p.locator('#rg-tete h1').innerText()).toBe('Équipe');
    await expect.poll(() => phrase.count()).toBe(0);
    await p.locator('#set-tabs [data-tab="efacture"]').tap();
    await expect.poll(() => phrase.count()).toBe(1);
    expect(erreurs).toEqual([]);
    await cx.close();

    const o = await t.ouvrir(a, '#/compta', { largeur: 320, hauteur: 568, doigt: true });
    await ouvrirOnglet(o.p, 'tva');
    await o.p.locator('#montrer-comptable').waitFor({ timeout: 15_000 });
    const l = await o.p.locator('#montrer-comptable').evaluate((e) => { const i = e.querySelector('svg')?.getBoundingClientRect(), m = e.querySelector('span')?.getBoundingClientRect(); return i && m ? { marque: i.top + i.height / 2, haut: m.top, bas: m.bottom, apres: m.left - i.right } : null; });
    expect(l && l.marque > l.haut && l.marque < l.bas && l.apres >= 0).toBe(true);
    await o.cx.close();
  }, 180_000);
});
