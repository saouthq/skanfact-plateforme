// Les étiquettes de tout un arrivage, à l'écran (1.390.409 ; docs/scannette.md). Le geste de tous les jours d'une boutique : la marchandise
// arrive, on valide la réception, on étiquette. Vingt-quatre jus, douze biscuits, cinq kilos de café : trente-sept étiquettes en une fois.
//   - depuis la réception, dès qu'elle est validée ; depuis un achat entré en stock ; depuis Stock, pour le magasinier ;
//   - la fenêtre dit ce qui manquera sur l'étiquette, la promotion qui la fera refaire, et où reprendre une feuille entamée ;
//   - le magasinier imprime le prix de la caisse, sans lire ni le fournisseur ni les numéros ; deux mille étiquettes ne figent rien.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { scannette } from './atelier-ventes.ts';
import { IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Piece = [string, Record<string, unknown>];

describe('les étiquettes d\'un arrivage, à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  const article = (id: string, label: string, unit: string, plus: Record<string, unknown> = {}): Piece => ['catalog', { id, label, unit, unitPrice: 10, vatRate: 19, tracked: true, code: '', ...plus }];
  const l = (itemId: string, label: string, qty: number, unit: string, plus: Record<string, unknown> = {}) => ({ itemId, label, qty, unit, unitPrice: 5, vatRate: 19, ...plus });
  const jus = (qty: number, plus = {}) => l('jus', 'Jus d\'orange 1 L', qty, 'bouteille', plus);
  const dossier: Piece[] = [['suppliers', { id: 'f1', name: 'Grossiste de Sousse' }],
    article('jus', 'Jus d\'orange 1 L', 'bouteille', { unitPrice: 12.5, code: '6194100001001' }), article('bis', 'Biscuits au sésame', 'paquet', { unitPrice: 3.2, code: '6194100001018' }),
    article('cafe', 'Café en grains', 'kg', { unitPrice: 23.529412, prixEtiquette: 28, code: 'CAFE-01' }), article('sac', 'Sac en toile', 'pièce', { unitPrice: 0 }),
    ['priceLists', { id: 'fetes', nom: 'Fêtes de fin d\'année', pourTous: true, clientIds: [], categorie: '', depuis: jour(-5), jusquau: jour(5), lignes: [{ itemId: 'bis', prix: 2.8 }] }],
    ['receptions', { id: 'br1', number: '', status: 'brouillon', supplierId: 'f1', date: jour(0), currency: 'DT', notes: '', createdAt: 5, lines: [jus(24), l('bis', 'Biscuits au sésame', 12, 'paquet'), l('cafe', 'Café en grains', 5, 'kg'), { label: 'Palette consignée', qty: 1, unitPrice: 8, vatRate: 19 }] }],
    ['purchases', { id: 'fa1', kind: 'facture', number: 'FF-0917', supplierId: 'f1', date: jour(-3), currency: 'DT', status: 'à payer', payments: [], createdAt: 2, lines: [l('sac', 'Sac en toile', 3, 'pièce', { destination: 'stock' }), jus(6, { destination: 'stock' })] }],
    ['purchases', { id: 'fa2', kind: 'facture', number: 'FF-0920', supplierId: 'f1', date: jour(-9), currency: 'DT', status: 'à payer', payments: [], createdAt: 1, lines: [jus(2000, { destination: 'stock' })] }]];
  beforeAll(async () => { t = await monterTelephone('etiquettes'); a = await t.artisan(dossier); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const F = '#modal-root .modal ';
  const titre = (p: Page) => expect.poll(async () => net(await p.locator(`${F}h2`).innerText().catch(() => '')), { timeout: 15_000 });
  const lignes = (p: Page) => p.locator(`${F}.et-ligne`).evaluateAll((x) => x.map((e) => [(e.querySelector('span') as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), (e.querySelector('input[type=number]') as HTMLInputElement).value]));
  const bilan = async (p: Page) => [net(await p.locator('#et-imprimer').innerText()), net(await p.locator('#et-bilan').innerText())];
  // La fenêtre d'impression, la vraie : ce qu'elle porte, feuille par feuille.
  const imprimer = async (p: Page) => { const [w] = await Promise.all([p.waitForEvent('popup'), p.locator('#et-imprimer').click()]); await w.locator('.page').last().waitFor({ state: 'attached' }); return w; };
  const feuilles = (w: Page) => w.locator('.page').evaluateAll((x) => x.map((f) => [f.querySelectorAll('.e').length, f.querySelectorAll('.e .n').length]));
  const noms = (w: Page) => w.locator('.e').evaluateAll((x) => x.map((e) => [...e.querySelectorAll('.n, .p')].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ')).join(' ')));
  const membre = async (role: string): Promise<Artisan> => {
    const email = `etiquettes-${role}-${Date.now()}@exemple.tn`, motDePasse = 'Un-bon-mot-de-passe';
    await t.api('POST', '/inscription', undefined, { email, nom: `Hela ${role}`, motDePasse });
    const jeton = String((await t.api('POST', '/connexion', undefined, { email, motDePasse, appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
    const inv = String((await t.api('POST', `/entreprises/${a.ent}/invitations`, a.jeton, { email, roles: [role] })).jeton);
    await t.api('POST', '/invitations/accepter', jeton, { jeton: inv });
    return { jeton, ent: a.ent };
  };
  const RECU = [['Jus d\'orange 1 L 14,875 DT · reçu : 24 bouteilles', '24'], ['Biscuits au sésame 3,332 DT · reçu : 12 paquets En promotion : 3,808 DT ensuite.', '12'], ['Café en grains 28,000 DT / kg · reçu : 5 kg · une étiquette pour le bac', '1']];

  it('la réception validée propose ses étiquettes : trente-sept sur deux feuilles, et la feuille entamée se reprend', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/reception/br1', ORDINATEUR);
    expect(await p.locator('#rec-etiquettes, [data-frise=rec-etiquettes]').count()).toBe(0);
    await p.locator('#rec-valider').click();
    await p.locator('#toast-undo', { hasText: 'Imprimer les étiquettes' }).click();
    await titre(p).toMatch(/^Étiquettes de BR-/);
    expect(await lignes(p)).toEqual(RECU);
    // Le plus souvent, il n'y a rien à changer : Entrée imprime.
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('et-imprimer');
    expect(net(await p.locator(`${F}`).innerText())).toContain('1 ligne n\'est pas un article suivi en stock : pas d\'étiquette.');
    // Le rouleau d'abord : pas de feuille à reprendre.
    expect([await bilan(p), await p.locator('#et-debut-f').isVisible()]).toEqual([['Imprimer 37 étiquettes', ''], false]);
    await p.locator('#et-format').selectOption('a4');
    expect(await bilan(p)).toEqual(['Imprimer 37 étiquettes', '2 feuilles. La prochaine fois, commence à l\'étiquette 14.']);
    await photo(p, 'etiquettes-1-reception');
    const w = await imprimer(p);
    expect(await feuilles(w)).toEqual([[24, 24], [13, 13]]);
    expect((await noms(w)).filter((x, i, tous) => tous.indexOf(x) === i)).toEqual(['Jus d\'orange 1 L 14,875 DT', 'Biscuits au sésame 3,332 DT', 'Café en grains 28,000 DT / kg']);
    await w.setViewportSize({ width: 800, height: 1125 });
    await photo(w, 'etiquettes-2-feuille');
    await w.close();
    expect(await p.locator(`${F}`).count()).toBe(0);

    // Une étiquette abîmée : la même réception, un seul paquet de biscuits, sur la feuille entamée.
    await p.locator('[data-frise=rec-etiquettes]').click();
    await titre(p).toMatch(/^Étiquettes de BR-/);
    expect((await bilan(p))[1]).toBe('2 feuilles. La prochaine fois, commence à l\'étiquette 14. Ta dernière feuille s\'est arrêtée à la 13 : reprendre à la 14.');
    await p.locator('[data-et="0"]').uncheck();
    await p.locator('[data-et-n="2"]').fill('0');
    expect(await p.locator('[data-et="2"]').isChecked()).toBe(false);
    await p.locator('[data-et-n="1"]').fill('1');
    expect(net(await p.locator('#et-apercu').innerText())).toMatch(/^Biscuits au sésame 3,332 DT/);
    await p.locator('#et-reprendre').click();
    expect(await bilan(p)).toEqual(['Imprimer 1 étiquette', '1 feuille. La prochaine fois, commence à l\'étiquette 15.']);
    await photo(p, 'etiquettes-3-reprise');
    const w2 = await imprimer(p);
    expect([await feuilles(w2), (await noms(w2)).slice(12)]).toEqual([[[14, 1]], ['', 'Biscuits au sésame 3,332 DT']]);
    await w2.setViewportSize({ width: 800, height: 1125 });
    await photo(w2, 'etiquettes-4-feuille-reprise');
    await w2.close();

    // Ce qui n'a pas de sens se refuse sur sa case, sans rien ouvrir.
    await p.locator('#more-btn').click();
    await p.locator('#rec-etiquettes').click();
    await titre(p).toMatch(/^Étiquettes de BR-/);
    for (const [ou, v, dit] of [['[data-et-n="0"]', '2,5', 'Le nombre d\'étiquettes est un nombre entier.'], ['[data-et-n="0"]', '2500', '2 513 étiquettes d\'un coup, c\'est trop'], ['#et-debut', '25', 'Une feuille porte 24 étiquettes']] as const) {
      await p.locator(ou).fill(v.replace(',', '.'));
      await p.locator('#et-imprimer').click();
      await expect.poll(async () => net(await p.locator(`${F}`).innerText()) + net(await p.locator('#toast, .toast').first().innerText().catch(() => '')), { timeout: 5_000 }).toContain(dit);
      await p.locator(ou).fill(ou === '#et-debut' ? '1' : '24');
    }
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un achat entré en stock : ses étiquettes au menu, et ce qui y manquera se lit avant', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/fa1', ORDINATEUR);
    await p.locator('#more-btn').click();
    await photo(p, 'etiquettes-5-menu-achat');
    await p.getByText('Imprimer les étiquettes', { exact: true }).click();
    await titre(p).toBe('Étiquettes de FF-0917');
    expect(await lignes(p)).toEqual([['Sac en toile reçu : 3 pièces Pas de prix de vente : l\'étiquette sort sans prix. Sans code : elle ne se scannera pas.', '3'], ['Jus d\'orange 1 L 14,875 DT · reçu : 6 bouteilles', '6']]);
    await photo(p, 'etiquettes-6-achat');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('le magasinier, depuis Stock : l\'arrivage se reconnaît sans fournisseur ni numéro, au prix de la caisse', async () => {
    const mag = await membre('magasinier');
    const { cx, p, erreurs } = await t.ouvrir(mag, '#/stock', ORDINATEUR);
    await p.locator('#st-tabs button[data-tab=mouvements]').click();
    await p.locator('#st-etiqueter').click();
    await titre(p).toBe('Étiqueter un arrivage');
    const arrivages = await p.locator(`${F}[data-arrivage]`).evaluateAll((x) => x.map((b) => (b as HTMLElement).innerText.replace(/\s+/g, ' ')));
    const dit = (j: number) => jour(j).split('-').reverse().join('/');
    expect(arrivages).toEqual([`${dit(0)} Jus d'orange 1 L, Biscuits au sésame et 1 autre`, `${dit(-3)} Sac en toile, Jus d'orange 1 L`, `${dit(-9)} Jus d'orange 1 L`]);
    await photo(p, 'etiquettes-7-magasinier');
    await p.locator(`${F}[data-arrivage]`).first().click();
    await titre(p).toBe(`Étiquettes de l'arrivage du ${dit(0)}`);
    expect(await lignes(p)).toEqual(RECU);
    const w = await imprimer(p);
    expect(await feuilles(w)).toHaveLength(37);
    await w.close();
    // Un seul article, au scan : le même prix de promotion.
    const scanner = await scannette(cx, p);
    await scanner('6194100001018');
    await p.locator('#modal-root .scan-fiche').waitFor();
    await p.getByRole('button', { name: 'Imprimer l\'étiquette' }).click();
    await titre(p).toBe('Étiquettes de « Biscuits au sésame »');
    expect([net(await p.locator('#et-apercu').innerText()).startsWith('Biscuits au sésame 3,332 DT'), await bilan(p)]).toEqual([true, ['Imprimer 1 étiquette', '']]);
    await photo(p, 'etiquettes-8-un-article');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('deux mille étiquettes d\'un coup : la fenêtre se remplit sans figer l\'écran', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/fa2', ORDINATEUR);
    await p.locator('#more-btn').click();
    await p.getByText('Imprimer les étiquettes', { exact: true }).click();
    await titre(p).toBe('Étiquettes de FF-0920');
    const debut = Date.now(), w = await imprimer(p);
    expect((await feuilles(w)).length).toBe(2000);
    expect(Date.now() - debut).toBeLessThan(8_000);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('au téléphone, rien ne dépasse et chaque case se touche', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/stock', { ...IPHONE, largeur: 360 });
    await p.locator('#st-tabs button[data-tab=mouvements]').click();
    await p.locator('#st-etiqueter').click();
    await titre(p).toBe('Étiqueter un arrivage');
    await photo(p, 'etiquettes-9-tel-arrivages');
    await p.locator(`${F}[data-arrivage]`).nth(1).click();
    await titre(p).toBe('Étiquettes de FF-0917');
    await p.locator('#et-format').selectOption('a4');
    await photo(p, 'etiquettes-10-tel');
    const boites = await p.locator(`${F}input:visible, ${F}select:visible, ${F}.modal-actions .btn`).evaluateAll((x) => x.map((e) => { const b = ((e as HTMLInputElement).type === 'checkbox' ? e.closest('label') as HTMLElement : e).getBoundingClientRect(); return [Math.round(b.left) >= 0 && Math.round(b.right) <= document.documentElement.clientWidth, Math.round(b.height) >= ((e as HTMLInputElement).type === 'checkbox' ? 44 : 40)]; }));
    expect(boites.length).toBeGreaterThan(6);
    expect(boites.filter((b) => !b[0] || !b[1])).toEqual([]);
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);
});
