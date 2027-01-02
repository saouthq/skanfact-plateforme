// L'adresse de livraison, à l'écran (1.390.412 ; docs/livraisons.md). Un hôtel a son siège à Tunis et un chantier à La Marsa.
//   - la fiche du client tient ses autres adresses ; une adresse incomplète, en double ou au téléphone faux est refusée sur son champ ;
//   - la pièce propose « Livrer à », garde une copie, la suit jusqu'à la facture ; un client à une seule adresse ne voit rien de plus
//     sur son devis et sa facture, un bon et une commande proposent d'en ajouter une ;
//   - changer de client retire l'adresse de l'ancien ; la fiche corrigée ne change pas une pièce déjà faite ;
//   - « À livrer » dit où ; une facture émise ne change plus ; au téléphone, rien ne dépasse.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { boite, immobile, IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, touchable, type Artisan } from './outils-telephone.ts';

type Obj = Record<string, unknown>;
type Objet = { collection: string; cle: string; contenu: Obj };
const an = jour().slice(0, 4);
const MARSA = { id: 'a1', nom: 'Chantier La Marsa', adresse: '12 route de la Plage', ville: 'La Marsa', contact: 'Sami, chef de chantier', telephone: '22 333 444' };
const COPIE = { adresseId: 'a1', nom: MARSA.nom, adresse: MARSA.adresse, ville: 'La Marsa', contact: MARSA.contact, telephone: MARSA.telephone };

describe('livrer un client ailleurs qu\'à son adresse, à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  const piece = (id: string, type: string, plus: Obj = {}): [string, Obj] => ['documents', { id, type, status: 'brouillon', number: '', date: jour(-2), dueDate: type === 'commande' ? jour(5) : '', clientId: 'dar', createdAt: 10, subject: 'Portes', discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [],
    lines: [{ label: 'Porte en hêtre', description: '', qty: 2, unit: '', unitPrice: 400, vatRate: 19 }], ...plus }];
  const hotel = async (pieces: [string, Obj][] = [], adresses: Obj[] = []) => t.artisan([
    ['clients', { id: 'dar', name: 'Hôtel Dar El Marsa', address: '3 rue de Marseille', city: 'Tunis', phone: '71 000 000', ...(adresses.length ? { adresses } : {}) }],
    ['clients', { id: 'zar', name: 'Quincaillerie Zarrouk', address: 'Avenue Bourguiba', city: 'Nabeul' }], ...pieces]);
  const objet = async (a: Artisan, collection: string, cle: string) => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Objet[]).find((o) => o.collection === collection && o.cle === cle)?.contenu;
  const toast = async (p: Page) => net(await p.locator('#toast').innerText().catch(() => ''));
  const etiquette = (p: Page) => p.locator('#ed-puces [data-etq="livr"]');
  const feuille = async (p: Page) => net(await p.locator('#ed-apercu iframe, .ed-feuille iframe, iframe').first().contentFrame().locator('body').innerText().catch(() => ''));
  beforeAll(async () => { t = await monterTelephone('adresse-livraison'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  it('la fiche du client tient ses autres adresses, et refuse celle qui ne sert à rien', async () => {
    const a = await hotel([piece('bl1', 'livraison', { status: 'émis', number: `BL-${an}-001`, livraisonA: { ...COPIE, adresseId: 'x' } })]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/client/dar', ORDINATEUR);
    expect(await p.locator('#cf-livraison').count()).toBe(0);
    await p.locator('[data-modifier]').first().click();
    const bloc = p.locator('#cf-adresses');
    await expect.poll(async () => net(await bloc.innerText())).toContain('Un chantier, une agence, un dépôt où tu livres ce client.');
    await bloc.scrollIntoViewIfNeeded();
    await photo(p, 'livraison-1-fiche-vide');
    await p.locator('#cf-adr-plus').click();
    const af = p.locator('#af'), ok = p.locator('.modal').last().locator('#ok');
    await af.waitFor();
    await ok.click();
    await expect.poll(() => toast(p)).toContain('Donne-lui un nom');
    await af.locator('[name=nom]').fill('Chantier La Marsa');
    await ok.click();
    await expect.poll(() => toast(p)).toContain('Écris au moins la rue ou la ville');
    await af.locator('[name=adresse]').fill('12 route de la Plage');
    await af.locator('[name=ville]').fill('La Marsa');
    await af.locator('[name=contact]').fill('Sami, chef de chantier');
    await af.locator('[name=telephone]').fill('Sami');
    await ok.click();
    await expect.poll(() => toast(p)).toContain('n\'est pas un numéro de téléphone');
    await af.locator('[name=telephone]').fill('22 333 444');
    await photo(p, 'livraison-2-fenetre');
    await ok.click();
    await af.waitFor({ state: 'detached' });
    expect(net(await bloc.innerText())).toContain('Chantier La Marsa 12 route de la Plage, La Marsa · Sami, chef de chantier · 22 333 444 Modifier Retirer');
    // Le même nom deux fois : on ne saurait plus laquelle choisir.
    await p.locator('#cf-adr-plus').click();
    await af.locator('[name=nom]').fill('CHANTIER la marsa ');
    await af.locator('[name=ville]').fill('Sfax');
    await ok.click();
    await expect.poll(() => toast(p)).toContain('Ce client a déjà une adresse « CHANTIER la marsa »');
    await af.locator('[name=nom]').fill('Agence de Sfax');
    await p.keyboard.press('Enter');
    await af.waitFor({ state: 'detached' });
    await photo(p, 'livraison-3-fiche');
    // Rien n'est écrit avant « Enregistrer » ; quitter le demande.
    expect(await objet(a, 'clients', 'dar')).not.toHaveProperty('adresses');
    await p.keyboard.press('Escape');
    await expect.poll(async () => net(await p.locator('.modal').last().innerText())).toContain('Abandonner cette saisie ?');
    await p.getByRole('button', { name: 'Continuer la saisie' }).click();
    await p.locator('.modal').last().locator('#ok').click();
    await p.locator('#cf-livraison').waitFor();
    await photo(p, 'livraison-4-page-client');
    expect(net(await p.locator('#cf-livraison').innerText())).toBe('Chantier La Marsa 12 route de la Plage, La Marsa · Sami, chef de chantier · 22 333 444 Agence de Sfax Sfax');
    await expect.poll(async () => ((await objet(a, 'clients', 'dar'))?.adresses as Obj[] | undefined)?.map((x) => x.nom)).toEqual(['Chantier La Marsa', 'Agence de Sfax']);
    const [marsa] = (await objet(a, 'clients', 'dar'))?.adresses as Obj[];
    expect({ ...marsa, id: 'a1' }).toEqual(MARSA);

    // Retirée puis rendue ; modifiée ; la dernière retirée, la fiche redevient comme avant.
    await p.locator('[data-modifier]').first().click();
    await p.locator('[data-adr-x]').first().click();
    await expect.poll(() => toast(p)).toContain('« Chantier La Marsa » est retirée');
    expect(net(await bloc.innerText())).not.toContain('Chantier La Marsa');
    await p.locator('#toast button').first().click();
    await expect.poll(async () => net(await bloc.innerText())).toContain('Chantier La Marsa');
    await p.locator('[data-adr-mod]').nth(1).click();
    expect(await af.locator('[name=ville]').inputValue()).toBe('Sfax');
    await af.locator('[name=ville]').fill('Sakiet Ezzit');
    await ok.click();
    await af.waitFor({ state: 'detached' });
    expect(net(await bloc.innerText())).toContain('Agence de Sfax Sakiet Ezzit');
    await p.locator('[data-adr-x]').first().click();
    await p.locator('[data-adr-x]').first().click();
    await p.locator('.modal').last().locator('#ok').click();
    await expect.poll(async () => 'adresses' in ((await objet(a, 'clients', 'dar')) ?? {})).toBe(false);
    await expect.poll(() => p.locator('#cf-livraison').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('le devis la propose, elle suit jusqu\'à la facture ; un autre client la retire', async () => {
    const a = await hotel([piece('dv1', 'devis', { status: 'accepté', number: `DEV-${an}-001` })], [MARSA, { id: 'a2', nom: 'Agence de Sfax', ville: 'Sfax' }]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/dv1', ORDINATEUR);
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à son adresse');
    await etiquette(p).click();
    await p.locator('.ed-pop [data-lv]').first().waitFor();
    await photo(p, 'livraison-5-bulle');
    expect((await p.locator('.ed-pop [data-lv]').allInnerTexts()).map(net)).toEqual(['Son adresse 3 rue de Marseille, Tunis', 'Chantier La Marsa 12 route de la Plage, La Marsa · Sami, chef de chantier · 22 333 444', 'Agence de Sfax Sfax']);
    await p.locator('.ed-pop [data-lv="a1"]').click();
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à Chantier La Marsa');
    await expect.poll(() => feuille(p), { timeout: 10_000 }).toContain('Chantier La Marsa');
    await photo(p, 'livraison-6-devis');
    // Un autre client : l'adresse de l'hôtel part avec lui, et la page le dit. Annulé, tout revient.
    const changer = async (nom: string) => { await p.locator('#cl-changer').click(); await p.locator('#ed-pq-q').fill(nom); await p.keyboard.press('Enter'); };
    await changer('Zarrouk');
    await expect.poll(() => toast(p)).toBe('L\'adresse de livraison était celle d\'Hôtel Dar El Marsa : elle est retirée.');
    await expect.poll(() => etiquette(p).count()).toBe(0);
    await p.locator('#save').click();
    await expect.poll(async () => (await objet(a, 'documents', 'dv1'))?.clientId, { timeout: 10_000 }).toBe('zar');
    expect(await objet(a, 'documents', 'dv1')).not.toHaveProperty('livraisonA');
    await changer('Dar El Marsa');
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à son adresse');
    await etiquette(p).click();
    await p.locator('.ed-pop [data-lv="a1"]').click();
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à Chantier La Marsa');
    await p.locator('#save').click();
    await expect.poll(async () => (await objet(a, 'documents', 'dv1'))?.livraisonA, { timeout: 10_000 }).toEqual(COPIE);

    // « Son adresse » la retire ; remise, elle suit la commande, le bon et la facture nés de ce devis.
    await etiquette(p).click();
    await p.locator('.ed-pop [data-lv=""]').click();
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à son adresse');
    await etiquette(p).click();
    await p.locator('.ed-pop [data-lv="a1"]').click();
    await p.locator('#save').click();
    await expect.poll(async () => (await objet(a, 'documents', 'dv1'))?.livraisonA, { timeout: 10_000 }).toEqual(COPIE);
    const nee = async (type: string) => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Objet[]).filter((o) => o.collection === 'documents' && o.contenu.type === type).map((o) => o.contenu.livraisonA);
    await p.locator('#ed-geste #ed-transformer').click();
    await p.getByRole('menuitem').filter({ hasText: 'Bon de livraison' }).first().click();
    await p.locator('#view h1').filter({ hasText: /bon de livraison/i }).waitFor();
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à Chantier La Marsa');
    await expect.poll(() => feuille(p), { timeout: 10_000 }).toContain('Chantier La Marsa');
    await photo(p, 'livraison-7-bon');
    await p.locator('#save').click();
    await expect.poll(() => nee('livraison'), { timeout: 10_000 }).toEqual([COPIE]);
    await t.aller(p, '#/doc/dv1', new RegExp(`DEV-${an}-001`));
    await p.locator('#ed-geste #convert').click();
    await p.locator('#view h1').filter({ hasText: /facture/i }).waitFor();
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à Chantier La Marsa');
    await p.locator('#save').click();
    await expect.poll(() => nee('facture'), { timeout: 10_000 }).toEqual([COPIE]);
    // Sur la facture, l'adresse du client reste la sienne.
    await etiquette(p).click();
    expect(net(await p.locator('.ed-pop .pop-n').innerText())).toBe('Elle s\'imprime sous le nom du client, avec la personne à appeler. La facture reste au nom et à l\'adresse de sa fiche.');
    await photo(p, 'livraison-8-facture');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('un client à une seule adresse ne voit rien de plus ; une adresse neuve se garde sur sa fiche', async () => {
    const a = await hotel([piece('dv1', 'devis'), piece('fa1', 'facture'), piece('bc1', 'commande'), piece('bl1', 'livraison')]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/dv1', ORDINATEUR);
    await p.locator('#ed-puces [data-etq=ref]').waitFor();
    expect(await etiquette(p).count()).toBe(0);
    await t.aller(p, '#/doc/fa1', /facture/i);
    await p.locator('#ed-puces [data-etq=ref]').waitFor();
    expect(await etiquette(p).count()).toBe(0);
    await t.aller(p, '#/doc/bc1', /commande/i);
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Adresse de livraison');
    await t.aller(p, '#/doc/bl1', /livraison/i);
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Adresse de livraison');
    await photo(p, 'livraison-9-bon-une-adresse');
    await etiquette(p).click();
    expect((await p.locator('.ed-pop [data-lv]').allInnerTexts()).map(net)).toEqual(['Son adresse 3 rue de Marseille, Tunis']);
    await p.locator('#pop-lv-nv').click();
    await p.locator('#af [name=nom]').fill('Dépôt de Rades');
    await p.locator('#af [name=ville]').fill('Radès');
    await p.keyboard.press('Enter');
    await p.locator('#af').waitFor({ state: 'detached' });
    await expect.poll(() => toast(p)).toBe('« Dépôt de Rades » est ajoutée à la fiche d\'Hôtel Dar El Marsa.');
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à Dépôt de Rades');
    await p.locator('#save').click();
    await expect.poll(async () => ((await objet(a, 'documents', 'bl1'))?.livraisonA as Obj | undefined)?.ville, { timeout: 10_000 }).toBe('Radès');
    expect(((await objet(a, 'clients', 'dar'))?.adresses as Obj[]).map((x) => [x.nom, x.ville])).toEqual([['Dépôt de Rades', 'Radès']]);

    // La faute corrigée sur la fiche : le bon garde ce qu'il disait, et le dit ; la fiche se reprend d'un choix.
    await t.aller(p, '#/client/dar', /Dar El Marsa/);
    await p.locator('[data-modifier]').first().click();
    await p.locator('[data-adr-mod]').click();
    await p.locator('#af [name=nom]').fill('Dépôt de Radès');
    await p.locator('.modal').last().locator('#ok').click();
    await p.locator('#af').waitFor({ state: 'detached' });
    await p.locator('.modal').last().locator('#ok').click();
    await expect.poll(async () => net(await p.locator('#cf-livraison').innerText())).toBe('Dépôt de Radès Radès');
    await t.aller(p, '#/doc/bl1', /livraison/i);
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à Dépôt de Rades');
    await etiquette(p).click();
    expect((await p.locator('.ed-pop [data-lv]').allInnerTexts()).map(net)).toEqual(['Son adresse 3 rue de Marseille, Tunis', 'Dépôt de Rades Radès · telle qu\'écrite sur cette pièce', 'Dépôt de Radès Radès']);
    await photo(p, 'livraison-10-corrigee');
    await p.locator('.ed-pop [data-lv="="]').click();
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à Dépôt de Rades');
    await etiquette(p).click();
    await p.locator('.ed-pop [data-lv]').last().click();
    await expect.poll(async () => net(await etiquette(p).innerText())).toBe('Livrer à Dépôt de Radès');
    await p.locator('#save').click();
    await expect.poll(async () => ((await objet(a, 'documents', 'bl1'))?.livraisonA as Obj | undefined)?.nom, { timeout: 10_000 }).toBe('Dépôt de Radès');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('« À livrer » dit où ; une pièce émise ne change plus ; qui lit ne choisit rien', async () => {
    const a = await hotel([piece('bc1', 'commande', { status: 'reçue', number: `BC-${an}-001`, livraisonA: COPIE }), piece('bc2', 'commande', { status: 'reçue', number: `BC-${an}-002` })], [MARSA]);
    const client = { id: 'dar', name: 'Hôtel Dar El Marsa', address: '3 rue de Marseille', city: 'Tunis' };
    const n1 = await t.emettre(a, { ...piece('fa1', 'facture')[1], livraisonA: COPIE }, client, '952.000'), n2 = await t.emettre(a, piece('fa2', 'facture')[1], client, '952.000');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/autres/commande', ORDINATEUR);
    await p.locator('#a-resume [data-aller="a-livrer"]').click();
    await p.locator('.al-ou').first().waitFor();
    expect((await p.locator('.al-ou').allInnerTexts()).map(net)).toEqual(['Livrer à Chantier La Marsa, 12 route de la Plage, La Marsa']);
    await photo(p, 'livraison-11-a-livrer');
    await t.aller(p, '#/doc/fa1', new RegExp(n1));
    const resume = async (page: Page) => (await page.locator('#lecture-piece .lp-ligne').allInnerTexts()).map(net);
    await expect.poll(() => resume(p)).toContain('Livraison Chantier La Marsa, 12 route de la Plage, La Marsa · Sami, chef de chantier · 22 333 444');
    expect(await etiquette(p).isVisible()).toBe(false);
    await expect.poll(() => feuille(p), { timeout: 10_000 }).toContain('Chantier La Marsa');
    await photo(p, 'livraison-12-emise');
    await t.aller(p, '#/doc/fa2', new RegExp(n2));
    await expect.poll(async () => (await resume(p)).length).toBeGreaterThan(3);
    expect((await resume(p)).filter((x) => x.startsWith('Livraison'))).toEqual([]);
    expect(erreurs).toEqual([]);
    await cx.close();
    // La lecture seule : l'adresse se voit sur la fiche et la pièce, rien ne s'y ajoute.
    const email = `livraison-lecture-${Date.now()}@exemple.tn`, motDePasse = 'Un-bon-mot-de-passe';
    await t.api('POST', '/inscription', undefined, { email, nom: 'Hela Lecture', motDePasse });
    const jeton = String((await t.api('POST', '/connexion', undefined, { email, motDePasse, appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
    await t.api('POST', '/invitations/accepter', jeton, { jeton: String((await t.api('POST', `/entreprises/${a.ent}/invitations`, a.jeton, { email, roles: ['lecture'] })).jeton) });
    const lit = await t.ouvrir({ jeton, ent: a.ent }, '#/client/dar', ORDINATEUR);
    await expect.poll(async () => net(await lit.p.locator('#cf-livraison').innerText())).toContain('Chantier La Marsa');
    await t.aller(lit.p, '#/doc/bc1', new RegExp(`BC-${an}-001`));
    await expect.poll(async () => net(await etiquette(lit.p).innerText())).toBe('Livrer à Chantier La Marsa');
    await photo(lit.p, 'livraison-13-lecture');
    if (await etiquette(lit.p).isEnabled()) {
      await etiquette(lit.p).click();
      await lit.p.locator('.ed-pop').waitFor();
      await photo(lit.p, 'livraison-14-lecture-bulle');
      expect(await lit.p.locator('#pop-lv-nv').count()).toBe(0);
    }
    expect(lit.erreurs).toEqual([]);
    await lit.cx.close();
  }, 150_000);

  it('au téléphone : rien ne dépasse, tout se touche, même avec une très longue adresse', async () => {
    const long = { id: 'a3', nom: 'Résidence Les Jardins de Carthage, bloc C, deuxième tranche', adresse: 'Angle de l\'avenue de la République et de la rue du Lac Biwa', ville: '2046 Les Jardins de Carthage', contact: 'Mohamed Amine Ben Abdelkader, conducteur de travaux', telephone: '+216 98 765 432' };
    const sansId = { nom: long.nom, adresse: long.adresse, ville: long.ville, contact: long.contact, telephone: long.telephone };
    const a = await hotel([piece('bl1', 'livraison'), piece('bl2', 'livraison', { livraisonA: { ...sansId, adresseId: 'a3' } })], [MARSA, long]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/bl2', IPHONE);
    const tient = async (quoi: string) => expect([quoi, await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]).toEqual([quoi, 0]);
    await etiquette(p).evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await tient('le bon');
    expect((await boite(etiquette(p))).droite).toBeLessThanOrEqual(IPHONE.largeur - 14);
    await photo(p, 'livraison-t1-bon');
    await etiquette(p).tap();
    await p.locator('.ed-pop #pop-lv-nv').waitFor();
    for (const x of [...await p.locator('.ed-pop [data-lv]').all(), p.locator('#pop-lv-nv')]) expect((await boite(x)).grand).toBeGreaterThanOrEqual(43.5);
    await photo(p, 'livraison-t2-bulle');
    await p.locator('#pop-lv-nv').tap();
    await p.locator('#af').waitFor();
    await tient('la fenêtre');
    await photo(p, 'livraison-t3-fenetre');
    await p.locator('.modal [data-close]').first().tap();
    await t.aller(p, '#/client/dar', /Dar El Marsa/);
    await p.locator('#cf-livraison').scrollIntoViewIfNeeded();
    await tient('la fiche');
    await photo(p, 'livraison-t4-client');
    await p.locator('[data-modifier]').first().tap();
    await p.locator('#cf-adresses').scrollIntoViewIfNeeded();
    for (const x of [p.locator('[data-adr-mod]').first(), p.locator('[data-adr-x]').first(), p.locator('#cf-adr-plus')]) expect((await boite(x)).grand).toBeGreaterThanOrEqual(43.5);
    expect(await p.locator('#modal-root .modal').last().evaluate((e) => [...e.querySelectorAll<HTMLElement>('*')].filter((x) => x.offsetParent && x.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((x) => x.className || x.tagName))).toEqual([]);
    // Ajoutée, elle se voit : le bouton reste au-dessus du pied de la fenêtre (deux rangées de boutons ici), même quand il en touchait le bord.
    const auBord = await p.locator('#cf-adr-plus').evaluate((e) => {
      const pied = e.closest('.modal')?.querySelector('.modal-actions') as HTMLElement;
      let d = e.parentElement as HTMLElement;
      while (d.parentElement && (d.scrollHeight <= d.clientHeight || getComputedStyle(d).overflowY === 'visible')) d = d.parentElement;
      d.scrollTop -= pied.getBoundingClientRect().top - 8 - e.getBoundingClientRect().bottom;
      return Math.round(pied.getBoundingClientRect().top - e.getBoundingClientRect().bottom);
    });
    expect(auBord).toBe(8);
    await p.locator('#cf-adr-plus').tap();
    await p.locator('#af [name=nom]').fill('Agence de Sfax');
    await p.locator('#af [name=ville]').fill('Sfax');
    await p.locator('.modal').last().locator('#ok').tap();
    await p.locator('#af').waitFor({ state: 'detached' });
    await immobile(p.locator('#cf-adr-plus'));
    expect(await touchable(p.locator('#cf-adr-plus'))).toBe(true);
    await photo(p, 'livraison-t5-fiche');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);
});
