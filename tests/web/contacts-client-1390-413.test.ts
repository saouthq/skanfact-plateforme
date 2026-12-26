// Plusieurs contacts par client, à l'écran (1.390.413 ; docs/clients.md). Un hôtel : son directeur sur la fiche, sa comptable, son
// responsable des achats, son magasinier.
//   - la fiche tient ses autres contacts et ce que chacun reçoit ; un contact sans nom, sans moyen de le joindre, à l'adresse ou au numéro
//     mal écrit est refusé sur son champ ; retirer s'annule ; quitter sans enregistrer le demande ;
//   - la facture part à la comptable, le devis aux achats, le bon au magasinier par WhatsApp ; on change au moment d'envoyer ;
//   - la relance d'une facture, celle d'un client et son relevé suivent la même règle ;
//   - un client sans e-mail sur sa fiche : un contact que rien ne désigne se propose, jamais coché ;
//   - la recherche le trouve par sa comptable ; au téléphone, rien ne dépasse.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { boite, immobile, IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Obj = Record<string, unknown>;
type Objet = { collection: string; cle: string; contenu: Obj };
const LEILA = { id: 'k1', nom: 'Mme Leïla Mansour', role: 'Comptable', email: 'compta@exemple.tn', phone: '98 111 222', recoit: ['factures', 'relances'] };
const SAMI = { id: 'k2', nom: 'Sami Trabelsi', role: 'Achats', email: 'achats@exemple.tn', recoit: ['devis'] };
const NEJI = { id: 'k3', nom: 'Néji', role: 'Magasinier', phone: '22 333 444', recoit: ['bons'] };
const HOTEL = { id: 'dar', name: 'Hôtel Dar El Marsa', contact: 'M. Karim', address: '3 rue de Marseille', city: 'Tunis', email: 'direction@exemple.tn', phone: '71 000 000' };

describe('plusieurs contacts chez un client, à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  const lignes = [{ label: 'Porte en hêtre', description: '', qty: 2, unit: '', unitPrice: 400, vatRate: 19 }];
  const piece = (id: string, type: string, plus: Obj = {}): [string, Obj] => ['documents', { id, type, status: 'brouillon', number: '', date: jour(-2), dueDate: type === 'commande' ? jour(5) : '', clientId: 'dar', createdAt: 10, subject: 'Portes', discountRate: 0,
    applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', regimeTva: 'reel', calcul: 2, notes: '', payments: [], emails: [], lines: lignes, ...plus }];
  const facture = (a: Artisan, client: Obj, plus: Obj = {}) => t.emettre(a, { id: 'f1', type: 'facture', date: jour(), dueDate: jour(30), clientId: client.id, applyStamp: false, lines: lignes, ...plus }, client, '952.000');
  const objet = async (a: Artisan, collection: string, cle: string) => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Objet[]).find((o) => o.collection === collection && o.cle === cle)?.contenu;
  const toast = async (p: Page) => net(await p.locator('#toast').innerText().catch(() => ''));
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  // Ce que la page ouvrirait (la messagerie, WhatsApp) se lit au lieu de s'ouvrir.
  const ouverts = async (p: Page) => p.evaluate(() => (window as unknown as { __ouverts: string[] }).__ouverts);
  const guetter = (p: Page) => p.evaluate(() => {
    const w = window as unknown as { __ouverts: string[] };
    w.__ouverts = [];
    const clic = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { if (this.href.startsWith('mailto:')) { w.__ouverts.push(this.href); return; } clic.call(this); };
    window.open = ((adresse?: string | URL) => {
      if (adresse) w.__ouverts.push(String(adresse));
      return { closed: false, opener: null, close() { /* rien */ }, location: { set href(v: string) { w.__ouverts.push(v); }, get href() { return ''; } } } as unknown as Window;
    }) as typeof window.open;
  });
  const parMenu = async (p: Page, quoi: RegExp) => { await p.locator('#more-btn').click(); await p.getByRole('menuitem', { name: quoi }).first().click(); await fenetre(p).locator('#ok').waitFor(); return fenetre(p); };
  const cochees = async (p: Page) => fenetre(p).locator('[data-adresse]').evaluateAll((l) => (l as HTMLInputElement[]).filter((x) => x.checked).map((x) => x.dataset.adresse));
  beforeAll(async () => { t = await monterTelephone('contacts-client'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  it('la fiche tient ses autres contacts et ce que chacun reçoit', async () => {
    const a = await t.artisan([['clients', HOTEL], ['clients', { id: 'zar', name: 'Quincaillerie Zarrouk', city: 'Nabeul' }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/client/dar', ORDINATEUR);
    expect(await p.locator('#cf-contacts').count()).toBe(0);
    await p.locator('[data-modifier]').first().click();
    const bloc = p.locator('#cf-contacts-saisie'), f = p.locator('#ctf'), ok = p.locator('.modal').last().locator('#ok');
    await expect.poll(async () => net(await bloc.innerText())).toContain('Sa comptable pour les factures, son responsable des achats pour les devis.');
    await p.locator('#cf-ct-plus').click();
    await f.waitFor();
    await ok.click();
    await expect.poll(() => toast(p)).toContain('Écris son nom');
    await f.locator('[name=nom]').fill('Mme Leïla Mansour');
    await f.locator('[name=role]').fill('Comptable');
    await ok.click();
    await expect.poll(() => toast(p)).toContain('Écris son e-mail ou son téléphone');
    await f.locator('[name=email]').fill('compta chez exemple.tn');
    await ok.click();
    await expect.poll(() => toast(p)).toContain('n\'a pas la forme d\'une adresse e-mail');
    await f.locator('[name=email]').fill('compta@exemple.tn');
    await f.locator('[name=phone]').fill('Leïla');
    await ok.click();
    await expect.poll(() => toast(p)).toContain('n\'est pas un numéro de téléphone');
    await f.locator('[name=phone]').fill('98 111 222');
    await f.getByLabel('Les factures et les avoirs').check();
    await f.getByLabel('Les relances et le relevé de compte').check();
    await photo(p, 'contacts-1-fenetre');
    await ok.click();
    await f.waitFor({ state: 'detached' });
    expect(net(await bloc.innerText())).toContain('Mme Leïla Mansour · Comptable compta@exemple.tn · 98 111 222 reçoit les factures et les relances Modifier Retirer');
    // Un second, sans e-mail : ce qu'il reçoit ne part que par WhatsApp, et la liste le dit. Un troisième, qui ne reçoit rien d'office.
    await p.locator('#cf-ct-plus').click();
    await f.locator('[name=nom]').fill('Néji');
    await f.locator('[name=phone]').fill('22 333 444');
    await f.getByLabel('Les commandes et les bons de livraison').check();
    await ok.click();
    await f.waitFor({ state: 'detached' });
    await p.locator('#cf-ct-plus').click();
    await f.locator('[name=nom]').fill('Alia');
    await f.locator('[name=email]').fill('alia@exemple.tn');
    await p.keyboard.press('Enter');
    await f.waitFor({ state: 'detached' });
    expect(net(await bloc.innerText())).toMatch(/Néji 22 333 444 reçoit les bons, par WhatsApp seulement .*Alia alia@exemple\.tn ne reçoit rien sans que tu le choisisses/);
    // Retirer s'annule ; modifier garde le même contact.
    await bloc.getByRole('button', { name: 'Retirer « Alia »' }).click();
    await expect.poll(async () => bloc.locator('li').count()).toBe(2);
    await p.locator('#toast-undo').click();
    await expect.poll(async () => bloc.locator('li').count()).toBe(3);
    await bloc.getByRole('button', { name: 'Modifier « Alia »' }).click();
    expect(await f.locator('[name=email]').inputValue()).toBe('alia@exemple.tn');
    await f.locator('[name=role]').fill('Réception');
    await ok.click();
    await f.waitFor({ state: 'detached' });
    expect(await bloc.locator('li').count()).toBe(3);
    await photo(p, 'contacts-2-fiche');
    // Rien n'est écrit avant « Enregistrer » ; quitter le demande.
    expect(await objet(a, 'clients', 'dar')).not.toHaveProperty('contacts');
    await p.keyboard.press('Escape');
    await expect.poll(async () => net(await fenetre(p).innerText())).toContain('Abandonner cette saisie ?');
    await p.getByRole('button', { name: 'Continuer la saisie' }).click();
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => ((await objet(a, 'clients', 'dar'))?.contacts as Obj[] | undefined)?.map((x) => ({ ...x, id: '' }))).toEqual([
      { id: '', nom: 'Mme Leïla Mansour', role: 'Comptable', email: 'compta@exemple.tn', phone: '98 111 222', recoit: ['factures', 'relances'] },
      { id: '', nom: 'Néji', phone: '22 333 444', recoit: ['bons'] },
      { id: '', nom: 'Alia', role: 'Réception', email: 'alia@exemple.tn' }]);
    // Sa page les montre ; un e-mail s'écrit d'un clic, à cette personne.
    await guetter(p);
    expect(net(await p.locator('#cf-contacts').innerText())).toContain('Mme Leïla Mansour · Comptable 98 111 222 compta@exemple.tn');
    await p.locator('#cf-contacts').scrollIntoViewIfNeeded();
    await photo(p, 'contacts-3-page');
    await p.locator('[data-ct-mail="alia@exemple.tn"]').click();
    expect((await ouverts(p))[0]).toMatch(/^mailto:alia%40exemple\.tn\?/);
    // La liste retrouve l'hôtel par sa comptable, et par son numéro.
    await t.aller(p, '#/clients', /^Clients/);
    const lignesListe = p.locator('#view tbody tr');
    for (const q of ['leila', '98111222', 'alia@']) {
      await p.locator('#view input[type=search]').first().fill(q);
      await expect.poll(async () => (await lignesListe.allInnerTexts()).map(net).join(' | '), { message: q }).toMatch(/^(HD )?Hôtel Dar El Marsa[^|]*$/);
    }
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la facture part à la comptable, le devis aux achats, le bon au magasinier ; on change au moment d\'envoyer', async () => {
    const hotel = { ...HOTEL, contacts: [LEILA, SAMI, NEJI] };
    const a = await t.artisan([['clients', hotel], piece('d1', 'devis', { status: 'envoyé', number: 'DEV-9001', dueDate: jour(20) }), piece('b1', 'livraison', { number: 'BL-9001' })]);
    await facture(a, hotel);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f1', ORDINATEUR);
    await guetter(p);
    const fen = await parMenu(p, /^Par e-mail/);
    expect(await cochees(p)).toEqual(['compta@exemple.tn']);
    expect(net(await fen.locator('.env-a').innerText())).toBe('Mme Leïla Mansour · Comptable compta@exemple.tn · reçoit les factures M. Karim direction@exemple.tn Sami Trabelsi · Achats achats@exemple.tn');
    expect(net(await fen.locator('#ok').innerText())).toBe('Envoyer à 1 contact');
    await photo(p, 'contacts-4-facture');
    // Le directeur en plus : deux adresses, séparées par une virgule que la messagerie comprend.
    await fen.locator('[data-adresse="direction@exemple.tn"]').check();
    expect(net(await fen.locator('#ok').innerText())).toBe('Envoyer à 2 contacts');
    await fen.locator('#ok').click();
    await expect.poll(async () => (await ouverts(p)).length, { timeout: 15_000 }).toBe(1);
    expect((await ouverts(p))[0]).toMatch(/^mailto:compta%40exemple\.tn,direction%40exemple\.tn\?/);
    await fenetre(p).locator('#mf-envoye').click();
    await expect.poll(async () => ((await objet(a, 'documents', 'f1'))?.emails as Obj[] | undefined)?.[0]?.to).toBe('compta@exemple.tn, direction@exemple.tn');
    // La fiche garde son adresse : celle d'un contact ne la remplace jamais.
    expect((await objet(a, 'clients', 'dar'))?.email).toBe('direction@exemple.tn');

    await t.aller(p, '#/doc/d1', /DEV-9001/);
    await parMenu(p, /^Envoyer par e-mail/);
    expect(await cochees(p)).toEqual(['achats@exemple.tn']);
    await fenetre(p).locator('[data-close]').first().click();

    // Le bon s'envoie depuis lui-même (seule la liste le proposait), et son menu ne l'appelle plus « brouillon ».
    // Néji n'a pas d'e-mail ; par e-mail il part à la fiche, et l'on voit à qui ; par WhatsApp, à lui.
    await t.aller(p, '#/doc/b1', /BL-9001|livraison/i);
    await p.locator('#more-btn').click();
    const menu = net(await p.locator('.row-menu').last().innerText());
    expect(menu).toContain('PDF tel que le client le reçoit');
    expect(menu).toContain('Supprimer ce bon de livraison son numéro ne sera pas réutilisé');
    expect(menu).not.toContain('brouillon »');
    await p.keyboard.press('Escape');
    await parMenu(p, /^Par e-mail/);
    expect(await cochees(p)).toEqual(['direction@exemple.tn']);
    await fenetre(p).locator('[data-adresse="direction@exemple.tn"]').uncheck();
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => toast(p)).toContain('Choisis au moins une adresse');
    await photo(p, 'contacts-5-bon');
    // Remise comme elle s'est ouverte : une fenêtre changée demande « Abandonner cette saisie ? ».
    await fenetre(p).locator('[data-adresse="direction@exemple.tn"]').check();
    await fenetre(p).locator('[data-close]').first().click();
    const wa = await parMenu(p, /^Par WhatsApp/);
    const tel = wa.locator('[name=tel]');
    expect(await tel.inputValue()).toBe('22 333 444');
    expect(net(await wa.locator('.env-c.on').innerText())).toBe('Néji · Magasinier 22 333 444 · reçoit les bons');
    expect(net(await wa.locator('#wf-num').innerText())).toContain('+21622333444');
    // Un numéro tapé n'est à personne : plus rien n'est choisi ; en choisir un le remet.
    await tel.fill('55 000 111');
    expect(await wa.locator('.env-c.on').count()).toBe(0);
    await wa.getByLabel(/Mme Leïla Mansour/).check();
    expect(await tel.inputValue()).toBe('98 111 222');
    expect(net(await wa.locator('#wf-num').innerText())).toContain('+21698111222');
    await photo(p, 'contacts-6-whatsapp');
    await wa.locator('#ok').click();
    await expect.poll(async () => (await ouverts(p)).at(-1), { timeout: 15_000 }).toMatch(/^https:\/\/wa\.me\/21698111222\?/);
    expect((await objet(a, 'clients', 'dar'))?.phone).toBe('71 000 000');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la relance d\'une facture, celle d\'un client et son relevé suivent la même règle', async () => {
    const hotel = { ...HOTEL, contacts: [LEILA, SAMI] };
    const a = await t.artisan([['clients', hotel]]);
    await facture(a, hotel, { date: jour(-60), dueDate: jour(-30) });
    await facture(a, hotel, { id: 'f2', date: jour(-50), dueDate: jour(-20) });
    const { cx, p, erreurs } = await t.ouvrir(a, '#/relances', ORDINATEUR);
    await guetter(p);
    await p.locator('[data-rl-vue=client]').click();
    await p.locator('[data-rel-client=dar][data-par=email]').click();
    expect(await cochees(p)).toEqual(['compta@exemple.tn']);
    expect(await fenetre(p).locator('[data-tel]').first().isVisible()).toBe(false);
    await photo(p, 'contacts-7-relance-client');
    await fenetre(p).locator('[data-canal=wa]').click();
    expect(await fenetre(p).locator('[data-adresse]').first().isVisible()).toBe(false);
    expect(net(await fenetre(p).locator('.env-c.on').filter({ visible: true }).innerText())).toBe('Mme Leïla Mansour · Comptable 98 111 222 · reçoit les relances');
    expect(await fenetre(p).locator('[name=tel]').inputValue()).toBe('98 111 222');
    await fenetre(p).locator('[data-close]').first().click();
    // Son relevé : la messagerie s'ouvre adressée à la comptable, pas au directeur.
    await p.locator('tr[data-groupe=dar] [data-rowmenu]').click();
    await p.locator('.rm-l').getByText('Relevé de compte du client').click();
    await fenetre(p).locator('#rv-mail').click();
    await expect.poll(async () => (await ouverts(p)).at(-1), { timeout: 15_000 }).toMatch(/^mailto:compta%40exemple\.tn\?/);
    await fenetre(p).locator('[data-close]').first().click();
    await t.aller(p, '#/doc/f1', /FAC-/);
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem', { name: /^Relancer/ }).first().click();
    await fenetre(p).locator('#ok').waitFor();
    expect(net(await fenetre(p).locator('h2').innerText())).toMatch(/^Relancer/);
    expect(await cochees(p)).toEqual(['compta@exemple.tn']);
    expect(await fenetre(p).locator('.env-a').isVisible()).toBe(true);
    await fenetre(p).locator('[data-close]').first().click();
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('sans e-mail sur sa fiche, un contact que rien ne désigne se propose sans être coché', async () => {
    const { email: _e, phone: _t, ...sans } = HOTEL; void _e; void _t;
    const hotel = { ...sans, contacts: [{ id: 'k4', nom: 'Alia', email: 'alia@exemple.tn', phone: '55 444 333' }] };
    const a = await t.artisan([['clients', hotel], piece('b1', 'livraison', { status: 'émis', number: 'BL-9001' })]);
    await facture(a, hotel, { date: jour(-60), dueDate: jour(-30) });
    await facture(a, hotel, { id: 'f2', date: jour(-50), dueDate: jour(-20) });
    const { cx, p, erreurs } = await t.ouvrir(a, '#/relances', ORDINATEUR);
    await p.locator('[data-rl-vue=client]').click();
    await p.locator('[data-rel-client=dar][data-par=email]').click();
    expect(await cochees(p)).toEqual([]);
    expect(net(await fenetre(p).locator('.env-a').first().innerText())).toBe('Alia alia@exemple.tn');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => toast(p)).toContain('Choisis au moins une adresse');
    await fenetre(p).locator('[data-close]').first().click();
    await t.aller(p, '#/doc/b1', /BL-9001|livraison/i);
    await parMenu(p, /^Par e-mail/);
    expect(await cochees(p)).toEqual([]);
    expect(await fenetre(p).locator('[data-adresse="alia@exemple.tn"]').isVisible()).toBe(true);
    await fenetre(p).locator('[data-close]').first().click();
    const wa = await parMenu(p, /^Par WhatsApp/);
    expect(await wa.locator('[name=tel]').inputValue()).toBe('');
    expect(net(await wa.locator('#wf-num').innerText())).toBe('Choisis à qui l\'envoyer, ou tape un autre numéro.');
    await wa.getByLabel(/Alia/).check();
    expect(await wa.locator('[name=tel]').inputValue()).toBe('55 444 333');
    await wa.locator('[data-close]').first().click();
    // Sa ligne, dans la liste, ne le dit plus « pas d'e-mail » : on peut le joindre.
    await t.aller(p, '#/clients', /^Clients/);
    await expect.poll(async () => net(await p.locator('#view tbody tr').filter({ hasText: 'Hôtel' }).first().innerText())).toContain('alia@exemple.tn');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone, ajouter un contact et choisir à qui envoyer tiennent sous le doigt', async () => {
    const hotel = { ...HOTEL, contacts: [LEILA, SAMI, NEJI] };
    const a = await t.artisan([['clients', hotel]]);
    await facture(a, hotel);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/client/dar', IPHONE);
    const largeur = () => p.evaluate(() => document.documentElement.scrollWidth);
    const mail = p.locator('[data-ct-mail]').first();
    await mail.scrollIntoViewIfNeeded();
    await immobile(mail);
    expect((await boite(mail)).grand).toBeGreaterThanOrEqual(44);
    await photo(p, 'contacts-8-tel-page');
    await p.locator('[data-modifier]').first().tap();
    const plus = p.locator('#cf-ct-plus');
    await plus.scrollIntoViewIfNeeded();
    await photo(p, 'contacts-9-tel-fiche');
    await plus.tap();
    await p.locator('#ctf').waitFor();
    await immobile(p.locator('#ctf'));
    for (const c of await p.locator('#ctf .ct-recoit .check').all()) { const b = await boite(c); expect(b.grand).toBeGreaterThanOrEqual(44); expect(b.droite).toBeLessThanOrEqual(IPHONE.largeur); }
    await photo(p, 'contacts-10-tel-fenetre');
    expect(await largeur()).toBeLessThanOrEqual(IPHONE.largeur);
    await fenetre(p).locator('[data-close]').first().tap();
    await expect.poll(() => p.locator('#ctf').count()).toBe(0);
    await fenetre(p).locator('[data-close]').first().tap();
    await t.aller(p, '#/doc/f1', /FAC-/);
    await p.getByRole('button', { name: 'Autres actions' }).tap();
    await p.getByRole('menuitem', { name: /^Par e-mail/ }).tap();
    await fenetre(p).locator('.env-a').waitFor();
    expect(await cochees(p)).toEqual(['compta@exemple.tn']);
    expect(await largeur()).toBeLessThanOrEqual(IPHONE.largeur);
    await photo(p, 'contacts-11-tel-envoi');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
