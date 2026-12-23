// La relecture du chantier téléphone (1.390.391 ; docs/telephone.md, « Le plombier ») :
//   - la quantité tapée dans la feuille d'une ligne, ou montée au scan, suit le prix par quantité, comme à l'ordinateur ;
//   - une vente à l'exportation n'offre ni TVA ni prix TTC ; une remise de 150 % se refuse en le disant ;
//   - une photo prise sans réseau suit la dépense commencée, quittée et gardée sur l'appareil ; seule, elle compte déjà.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, taper } from './outils-telephone.ts';

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
const rafika = { id: 'c-rafika', name: 'Rafika Khelil', address: 'Ben Arous' };
const VIS = { id: 'vis', label: 'Boîte de vis', unit: 'boîte', unitPrice: 4.9, vatRate: 19, code: 'VIS1', paliers: [{ min: 10, prix: 4.2 }] };
const COLLIER = { id: 'collier', label: 'Collier', unit: 'u', unitPrice: 2, vatRate: 19, code: 'COL1', paliers: [{ min: 2, prix: 1.5 }] };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('la relecture du téléphone', () => {
  let t: Outil;
  beforeAll(async () => { t = await monterTelephone('relecture-tel'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });
  const feuille = '.t-feuille[aria-label="Modifier la ligne"]';
  const cases = (p: Page) => p.evaluate((f) => ['[data-tf="unitPrice"]', '[data-tf-ttc]'].map((s) => (document.querySelector(`${f} ${s}`) as HTMLInputElement | null)?.value ?? '—'), feuille);
  // Une pièce jointe a deux gestes qui l'ouvrent (son image, son nom) : on compte les fichiers.
  const jointes = (p: Page) => p.locator('#attachments [data-open]').evaluateAll((l) => new Set(l.map((x) => (x as HTMLElement).dataset.open)).size);
  const total = (p: Page) => p.locator('.tf-tot b').innerText().then(net);
  const valider = async (p: Page) => { await p.locator(`${feuille} [data-tf-ok]`).tap(); await expect.poll(() => p.locator(feuille).count(), { timeout: 5_000 }).toBe(0); };

  it('la quantité tapée dans la feuille suit le prix par quantité ; un prix tapé reste, un avoir garde celui de sa facture', async () => {
    const a = await t.artisan([['clients', rafika], ['catalog', VIS]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/devis');
    await p.locator('#ed-tel-ajout').tap();
    await p.locator('.t-feuille [data-tf-art="0"]').tap();
    const qte = p.locator(`${feuille} [data-tf="qty"]`);
    expect(await cases(p)).toEqual(['4,900', '5,831']);
    await taper(qte, '12');
    expect([await cases(p), await total(p)]).toEqual([['4,200', '4,998'], '50,400 HT']);
    // Trois de moins : sous dix, le prix d'une boîte revient.
    for (let i = 0; i < 3; i++) await p.locator(`${feuille} [data-pas="-1"]`).tap();
    expect([await cases(p), await total(p)]).toEqual([['4,900', '5,831'], '44,100 HT']);
    await taper(qte, '12');
    await valider(p);
    expect(net(await p.locator('#ed-tel-l .t-l small').first().innerText())).toBe('12 boîtes × 4,200');
    // Un prix tapé est une décision : la quantité ne le change plus.
    await p.locator('#ed-tel-l .t-l').first().tap();
    await taper(p.locator(`${feuille} [data-tf="unitPrice"]`), '4,5');
    await taper(qte, '3');
    expect((await cases(p))[0]).toBe('4,500');
    await valider(p);
    expect(net(await p.locator('#ed-tel-l .t-l small').first().innerText())).toBe('3 boîtes × 4,500');
    expect(erreurs).toEqual([]);
    await cx.close();
    // Douze boîtes facturées à 4,200 ; l'avoir en reprend deux, au prix qu'elles ont coûté. À l'ordinateur aussi.
    const vendue = [{ label: 'Boîte de vis', description: '', qty: 12, unit: 'boîte', unitPrice: 4.2, vatRate: 19, itemId: 'vis' }];
    const numero = await t.emettre(a, { id: 'f1', type: 'facture', date: jour(-2), clientId: rafika.id, lines: vendue, applyStamp: false }, rafika, '59.976');
    await t.ecrire(a, [['documents', { id: 'av1', type: 'avoir', number: '', status: 'brouillon', date: jour(), clientId: rafika.id, creditOf: 'f1', creditReason: 'Retour', createdAt: 9, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], lines: vendue }]]);
    expect(numero).toMatch(/^FAC-/);
    const o = await t.ouvrir(a, '#/doc/av1', ORDINATEUR);
    await o.p.locator('#lines input[data-k=qty]').first().fill('2');
    expect(Number(await o.p.locator('#lines input[data-k=unitPrice]').first().inputValue())).toBe(4.2);
    await o.cx.close();
    const m = await t.ouvrir(a, '#/doc/av1', IPHONE);
    await m.p.locator('#ed-tel-l .t-l').first().tap();
    await taper(m.p.locator(`${feuille} [data-tf="qty"]`), '3');
    expect((await cases(m.p))[0]).toBe('4,200');
    expect([...o.erreurs, ...m.erreurs]).toEqual([]);
    await m.cx.close();
  }, 150_000);

  it('au scan, la quantité qui monte prend le prix par quantité', async () => {
    const a = await t.artisan([['clients', rafika], ['catalog', COLLIER]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    // La caméra est jouée : le lecteur lit deux fois le même code, comme on passe deux colliers.
    await p.evaluate(() => {
      const w = window as unknown as { BarcodeDetector: unknown; __codes: string[] };
      w.__codes = [];
      w.BarcodeDetector = class { async detect() { const c = w.__codes.shift(); return c ? [{ rawValue: c }] : []; } };
      navigator.mediaDevices.getUserMedia = async () => new MediaStream();
      location.hash = '#/doc/new/devis';
    });
    await p.locator('#ed-tel-ajout').tap();
    await p.locator('.t-feuille [data-tf-scan]').tap();
    const scanner = async (dit: string) => {
      await p.evaluate(() => { (window as unknown as { __codes: string[] }).__codes.push('COL1'); });
      await expect.poll(() => p.locator('.ts-art').innerText().then(net), { timeout: 5_000 }).toBe(dit);
      return net(await p.locator('.ts-sous').innerText());
    };
    expect(await scanner('Collier · ajouté')).toContain('2,000');
    await p.waitForTimeout(1_700); // le même code, relu tout de suite, ne compte pas
    expect(await scanner('Collier · quantité 2')).toContain('1,500');
    await p.locator('[data-ts-ok]').tap();
    await expect.poll(() => p.locator('#ed-tel-l .t-l small').first().innerText().then(net), { timeout: 5_000 }).toBe('2 u × 1,500');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.390.392, relecture) Au second passage, le prix de la ligne, déjà en euros, se divisait encore par le taux : 29,41 pour 100.
  it('sur une pièce en euros, le second scan dit le même prix que le premier', async () => {
    const lampe = { id: 'lampe', label: 'Lampe', code: 'LAMP1', kind: 'produit', unit: 'u', unitPrice: 340, vatRate: 19 };
    const a = await t.artisan([['clients', rafika], ['catalog', lampe], ['documents', { id: 'eu', type: 'devis', number: '', status: 'brouillon', date: jour(), dueDate: jour(30), clientId: rafika.id, createdAt: 1, discountRate: 0, withholdingRate: 0, applyStamp: false, currency: 'EUR', exchangeRate: 3.4, payments: [], lines: [] }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    await p.evaluate(() => {
      const w = window as unknown as { BarcodeDetector: unknown; __codes: string[] };
      w.__codes = [];
      w.BarcodeDetector = class { async detect() { const c = w.__codes.shift(); return c ? [{ rawValue: c }] : []; } };
      navigator.mediaDevices.getUserMedia = async () => new MediaStream();
      location.hash = '#/doc/eu';
    });
    await p.locator('#ed-tel-ajout').tap();
    await p.locator('.t-feuille [data-tf-scan]').tap();
    for (const dit of ['Lampe · ajouté', 'Lampe · quantité 2']) {
      await p.evaluate(() => { (window as unknown as { __codes: string[] }).__codes.push('LAMP1'); });
      await expect.poll(() => p.locator('.ts-art').innerText().then(net), { timeout: 5_000 }).toBe(dit);
      expect(net(await p.locator('.ts-sous').innerText())).toMatch(/^100,00 EUR HT/);
      await p.waitForTimeout(1_700);
    }
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('à l\'exportation, ni TVA ni prix TTC ; une remise de 150 % se refuse en le disant', async () => {
    const piece = (id: string, plus: Record<string, unknown>): [string, Record<string, unknown>] => ['documents', { id, type: 'facture', number: '', status: 'brouillon', date: jour(), dueDate: jour(30), clientId: rafika.id, createdAt: 1, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [],
      lines: [{ label: 'Étude', description: '', qty: 1, unit: 'u', unitPrice: 100, vatRate: 0 }], ...plus }];
    const a = await t.artisan([['clients', rafika], piece('ex', { export: true, currency: 'EUR', exchangeRate: 3.4 }), piece('tn', {})]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/ex');
    await p.locator('#ed-tel-l .t-l').first().tap();
    expect(net(await p.locator(feuille).innerText())).toContain('Vente à l\'exportation : sans TVA.');
    expect(await p.locator(`${feuille} [data-tva], ${feuille} [data-tf-ttc]`).count()).toBe(0);
    await taper(p.locator(`${feuille} [data-tf="unitPrice"]`), '119');
    expect(await total(p)).toBe('119,00');
    await photo(p, 'ligne-export');
    await valider(p);
    expect(net(await p.locator('#ed-tel-l .t-l .m').first().innerText())).toBe('119,00');
    await p.evaluate(() => { location.hash = '#/doc/tn'; });
    await expect.poll(() => p.locator('#ed-tel-l .t-l .m').first().innerText().then(net), { timeout: 10_000 }).toBe('100,000');
    await p.locator('#ed-tel-l .t-l').first().tap();
    await p.locator(`${feuille} [data-rem="autre"]`).tap();
    await p.keyboard.type('150');
    const remise = p.locator(`${feuille} [data-tf-rem]`);
    expect(await remise.evaluate((e) => e.classList.contains('champ-faute'))).toBe(true);
    await p.locator(`${feuille} [data-tf-ok]`).tap();
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 5_000 }).toContain('Une remise va de 0 à 100 %.');
    expect(await p.locator(feuille).count()).toBe(1);
    await taper(remise, '15');
    await valider(p);
    expect(net(await p.locator('#ed-tel-l .t-l small').first().innerText())).toBe('1 u × 100,000 · remise 15 %');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une photo prise sans réseau suit la dépense commencée, quittée et gardée sur l\'appareil', async () => {
    const a = await t.artisan();
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/new/-/depense', IPHONE, { garde: true });
    p.on('filechooser', (f) => { void f.setFiles({ name: 'ticket.png', mimeType: 'image/png', buffer: PNG }); });
    const dit = () => p.locator('#toast').innerText().then(net);
    const quitter = async () => { await p.evaluate(() => { location.hash = '#/clients'; }); await p.locator('#view h1').filter({ hasText: 'Clients' }).waitFor(); };
    const revenir = async () => { await p.evaluate(() => { location.hash = '#/achat/new/-/depense'; }); await p.locator('#ac-reprendre').waitFor({ timeout: 10_000 }); };
    await cx.setOffline(true);
    // Rien d'écrit encore : la photo seule est déjà une saisie, la dépense se garde.
    await p.locator('#attach-top').evaluate((b) => { (b as HTMLButtonElement).click(); });
    await expect.poll(dit, { timeout: 15_000 }).toContain('Pas de réseau : la photo se joindra toute seule');
    await quitter();
    await expect.poll(dit, { timeout: 10_000 }).toContain('gardée sur cet appareil');
    await cx.setOffline(false);
    await p.evaluate(() => { window.dispatchEvent(new Event('online')); });
    await expect.poll(dit, { timeout: 25_000 }).toBe('Le réseau est revenu : ticket.png est jointe à l\'achat que tu as commencé, gardé sur cet appareil.');
    await revenir();
    expect(net(await p.locator('#ac-reprendre').innerText())).toContain('le justificatif joint');
    await p.locator('#ac-reprendre-ok').tap();
    await expect.poll(() => jointes(p), { timeout: 10_000 }).toBe(1);
    // Quittée puis reprise encore : la photo y est une fois, pas deux.
    await p.waitForTimeout(1_800);
    await quitter();
    await revenir();
    await p.locator('#ac-reprendre-ok').tap();
    await expect.poll(() => jointes(p), { timeout: 10_000 }).toBe(1);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un règlement que le cabinet a déjà écrit à la banque se propose en virement, même chez un client qui paie en espèces', async () => {
    const lignes = [{ label: 'Dépannage', description: '', qty: 1, unit: 'u', unitPrice: 100, vatRate: 19 }];
    const a = await t.artisan([['clients', rafika],
      ['accounts', { id: 'k-banque', name: 'Attijari', kind: 'banque', opening: 0, openingDate: jour(-60), isDefault: true }], ['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: jour(-60), isDefault: false }]]);
    const emettre = (id: string, date: string) => t.emettre(a, { id, type: 'facture', date, clientId: rafika.id, lines: lignes, applyStamp: false }, rafika, '119.000');
    await emettre('f1', jour(-2));
    await t.regler(a, 'f1', 119); // en espèces
    const numero = await emettre('f2', jour(-1));
    const { jeton } = await t.comptable(a);
    await t.api('POST', `/entreprises/${a.ent}/compta/exercices`, jeton, { annee: Number(jour().slice(0, 4)), ouverture: [] });
    const ecriture = async (journal: string, compte: string, id: string) => {
      const e = await t.api('POST', `/entreprises/${a.ent}/compta/ecritures`, jeton, { date: jour(), journal, piece: id, libelle: 'VIR RECU KHELIL',
        lignes: [{ compte, libelle: 'VIR RECU KHELIL', debit: '119.000' }, { compte: '411', libelle: `Rafika Khelil · lettre ${id}`, credit: '119.000' }] });
      const v = await t.api('POST', `/entreprises/${a.ent}/compta/ecritures/valider`, jeton, { ids: [String(e.id)] });
      expect((v.validees as unknown[] | undefined)?.length, JSON.stringify([e, v])).toBe(1);
    };
    await ecriture('BQ', '532', numero);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f2');
    await p.locator('#ed-geste #pay').tap();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(() => fen.innerText().then(net), { timeout: 10_000 }).toContain('Ton cabinet a déjà écrit ce règlement au livre');
    expect([await fen.locator('.pf-modes button.on').getAttribute('data-mode'), await fen.locator('[name=accountId]').inputValue()]).toEqual(['virement', 'k-banque']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('sur un appareil qui ne garde rien, une photo qui attend se dit avant de quitter', async () => {
    const a = await t.artisan();
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/new/-/depense');
    p.on('filechooser', (f) => { void f.setFiles({ name: 'ticket.png', mimeType: 'image/png', buffer: PNG }); });
    await cx.setOffline(true);
    await p.locator('#attach-top').evaluate((b) => { (b as HTMLButtonElement).click(); });
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 15_000 }).toContain('Pas de réseau');
    await p.evaluate(() => { location.hash = '#/clients'; });
    await expect.poll(() => p.locator('#modal-root .modal').innerText().then(net), { timeout: 10_000 }).toContain('Quitter sans enregistrer ?');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);
});
