// Le quatrième essai (1.390.389 ; docs/telephone.md, « Le plombier ») : des gestes qui se souviennent, et rien de perdu.
//   - le mode d'un paiement reprend celui du dernier paiement de ce client, de ce fournisseur (M48) ; une avance, celui de la
//     fiche du salarié, et une retenue vide la reprend en une fois (M33) ;
//   - une photo prise sans réseau attend, et se joint quand il revient (M32) ;
//   - le dossier confié, la bonne nouvelle est à l'écran (M46) ;
//   - le ticket demandé par le comptable se range sur SA dépense, une photo choisie d'avance (M49, M50).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { boite, jour, monterTelephone, net, ORDINATEUR, photo, taper } from './outils-telephone.ts';

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
const slim = { id: 'c-slim', name: 'Slim Gargouri', address: 'Radès' };
const rafika = { id: 'c-rafika', name: 'Rafika Khelil', address: 'Ben Arous' };
const port = { id: 's-port', name: 'Quincaillerie du Port' };
const lignes = [{ label: 'Dépannage', description: '', qty: 1, unit: 'u', unitPrice: 100, vatRate: 19 }];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const ticket = (name = 'ticket-gasoil.png') => ({ name, mimeType: 'image/png', buffer: PNG });
const achat = (id: string, plus: Record<string, unknown>) => ({
  id, kind: 'facture', supplierId: port.id, number: `FF-${id}`, date: jour(-3), currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [],
  lines: [{ label: 'Tubes', qty: 1, unitPrice: 100, vatRate: 19, destination: 'charge', deductible: true }], ...plus,
});

describe('des gestes qui se souviennent, et rien de perdu', () => {
  let t: Outil;
  beforeAll(async () => { t = await monterTelephone('gestes-tel'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });
  const facture = (a: Awaited<ReturnType<Outil['artisan']>>, id: string, client: Record<string, unknown>, plus: Record<string, unknown> = {}) =>
    t.emettre(a, { id, type: 'facture', date: jour(), clientId: client.id, lines: lignes, applyStamp: false, ...plus }, client, '119.000');
  const mode = (p: Page) => p.locator('#modal-root .modal').last().locator('.pf-modes button.on').getAttribute('data-mode', { timeout: 2_000 }).catch(() => '');
  const achatsAuServeur = async (a: Awaited<ReturnType<Outil['artisan']>>) => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as { collection: string; cle: string; contenu: { attachments?: unknown[] } }[]).filter((o) => o.collection === 'purchases');

  it('un paiement neuf propose le mode du dernier paiement de ce client, sinon le dernier noté', async () => {
    const a = await t.artisan([['clients', slim], ['clients', rafika], ['suppliers', port],
      ['purchases', achat('a1', { date: jour(-9), payments: [{ id: 'r1', date: jour(-9), amount: 119, method: 'cheque' }] })], ['purchases', achat('a2', {})],
      ['accounts', { id: 'k-banque', name: 'Attijari', kind: 'banque', opening: 0, openingDate: jour(-60), isDefault: true }], ['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: jour(-60), isDefault: false }]]);
    await facture(a, 'f1', slim, { date: jour(-10) });
    await t.regler(a, 'f1', 119); // en espèces
    await facture(a, 'f2', slim);
    await facture(a, 'f3', rafika);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f2');
    for (const id of ['f2', 'f3']) { // le même client ; puis une autre, jamais payée : le dernier mode noté ici
      await p.evaluate((x) => { location.hash = `#/doc/${x}`; }, id);
      await p.locator('#ed-geste #pay').tap();
      await expect.poll(() => mode(p), { timeout: 10_000 }).toBe('especes');
      // Les espèces vont à la caisse, pas au compte de la banque : le compte a suivi le mode.
      expect(await p.locator('#modal-root .modal').last().locator('[name="accountId"]').inputValue()).toBe('k-caisse');
      if (id === 'f2') await photo(p, 'paiement-especes');
      await p.locator('#modal-root .modal [data-close]').first().tap();
      await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    }
    await p.evaluate(() => { location.hash = '#/achat/a2'; });
    await p.locator('#ed-geste #pay').tap();
    await expect.poll(() => mode(p), { timeout: 10_000 }).toBe('cheque');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une avance se donne comme on paie le salarié ; sans retenue mensuelle, elle se reprend en une fois', async () => {
    const a = await t.artisan([
      ['employees', { id: 'e-bilel', name: 'Bilel Mejri', grossSalary: 900, method: 'especes', hireDate: '2024-01-01', active: true, contract: 'cdi' }],
      ['employees', { id: 'e-amine', name: 'Amine Sassi', grossSalary: 1200, method: 'virement', hireDate: '2024-01-01', active: true, contract: 'cdi' }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/salarie/e-bilel');
    await t.aller(p, '#/paie', /Paie/);
    await p.locator('#p-tabs [data-tab="salaries"], #p-tabs button').filter({ hasText: 'équipe' }).first().tap();
    await p.locator('#p-sous button').filter({ hasText: /Avances/ }).first().tap();
    await p.locator('#new-av').tap();
    const fen = p.locator('#modal-root .modal').last();
    const choisir = async (nom: string) => { await fen.locator('[data-combo="employeeId"] .combo-btn').tap(); await p.locator('.combo-pop:visible [role=option], .combo-pop:visible li').filter({ hasText: nom }).first().tap(); };
    await choisir('Amine');
    await expect.poll(() => fen.locator('[name="method"]').inputValue()).toBe('virement');
    await choisir('Bilel');
    await expect.poll(() => fen.locator('[name="method"]').inputValue()).toBe('especes');
    await taper(fen.locator('[name="amount"]'), '150');
    // Un prêt a son échéancier : la case vide n'y suffit pas.
    const obligatoire = () => fen.locator('.field:has([name="monthly"])').evaluate((e) => e.classList.contains('obligatoire'));
    expect(await obligatoire()).toBe(false);
    await fen.locator('[data-sorte="pret"]').tap();
    expect(await obligatoire()).toBe(true);
    await fen.locator('.modal-actions .btn-primary').tap();
    await expect.poll(() => fen.innerText().then(net)).toContain('c\'est elle qui rembourse le prêt');
    await fen.locator('[data-sorte="avance"]').tap();
    await photo(p, 'avance');
    await fen.locator('.modal-actions .btn-primary').tap();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as { collection: string; contenu: Record<string, unknown> }[]).filter((o) => o.collection === 'advances')
      .map((o) => [o.contenu.employeeId, o.contenu.method, Number(o.contenu.amount), Number(o.contenu.monthly)]), { timeout: 15_000 }).toEqual([['e-bilel', 'especes', 150, 150]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une photo prise sans réseau attend, et se joint quand il revient : à l\'écran, puis à l\'achat déjà quitté', async () => {
    const a = await t.artisan([['suppliers', port], ['purchases', achat('a1', {})], ['purchases', achat('a2', {})]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/a1');
    let choix = 0;
    p.on('filechooser', (f) => { void f.setFiles(ticket(`ticket-${++choix}.png`)); });
    const joindre = p.locator('#ed-geste, #ac-band-justif, #ed-frise').locator('[data-frise="attach-top"], button:has-text("Joindre")').first();
    const fichiers = () => p.locator('#attachments [data-open]').count();
    await joindre.waitFor();
    await cx.setOffline(true);
    await joindre.tap();
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 15_000 }).toContain('Pas de réseau : la photo se joindra toute seule dès qu\'il revient.');
    expect(await fichiers()).toBe(0);
    await cx.setOffline(false);
    await p.evaluate(() => { window.dispatchEvent(new Event('online')); });
    await expect.poll(fichiers, { timeout: 25_000 }).toBeGreaterThan(0);
    const auServeur = async (id: string) => (await achatsAuServeur(a)).filter((o) => o.cle === id).map((o) => o.contenu.attachments?.length);
    await expect.poll(() => auServeur('a1'), { timeout: 15_000 }).toEqual([1]);
    // L'achat quitté pendant la coupure : la photo s'y joint quand même, et SkanFact le dit.
    await p.evaluate(() => { location.hash = '#/achat/a2'; });
    await expect.poll(() => p.locator('#view h1').first().innerText()).toContain('FF-a2');
    await cx.setOffline(true);
    await joindre.tap();
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 15_000 }).toContain('Pas de réseau');
    await p.evaluate(() => { location.hash = '#/clients'; });
    await p.locator('#view h1').filter({ hasText: 'Clients' }).waitFor();
    await cx.setOffline(false);
    await p.evaluate(() => { window.dispatchEvent(new Event('online')); });
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 25_000 }).toBe('Le réseau est revenu : ticket-2.png est jointe à FF-a2.');
    await expect.poll(() => auServeur('a2'), { timeout: 15_000 }).toEqual([1]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('le dossier confié : la bonne nouvelle est à l\'écran', async () => {
    const a = await t.artisan();
    const { code } = await t.comptable(a, false);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/comptable');
    await p.locator('#mandat-code').first().waitFor({ timeout: 15_000 });
    await taper(p.locator('#mandat-code').first(), code);
    await p.locator('#mandat-confier').first().tap();
    const dit = p.locator('#mandat-propose');
    await dit.waitFor({ timeout: 15_000 });
    await expect.poll(async () => { const b = await boite(dit); return b.haut >= 0 && b.bas <= 580; }, { timeout: 5_000 }).toBe(true);
    expect(net(await dit.innerText())).toContain('Tu as confié ton dossier à Cabinet Ennour');
    await photo(p, 'dossier-confie');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('le ticket demandé se range sur SA dépense : une photo choisie d\'avance, aucun achat de plus', async () => {
    const le = jour(-3), fr = `${le.slice(8, 10)}/${le.slice(5, 7)}`;
    const depense = (id: string, prix: number) => achat(id, { kind: 'depense', number: '', supplierId: '', date: le, category: 'Carburant', subject: 'Gasoil', payments: [{ id: `r-${id}`, date: le, amount: prix, method: 'especes' }], lines: [{ label: 'Gasoil', qty: 1, unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true }] });
    const a = await t.artisan([['purchases', depense('d50', 50)], ['purchases', depense('d70', 70)]]);
    const { jeton } = await t.comptable(a);
    expect((await t.api('POST', `/entreprises/${a.ent}/messages`, jeton, { cote: 'cabinet', texte: '', demande: `Ticket de la dépense de 50,000 du ${fr} (sans numéro)` })).id).toBeTruthy();
    const { cx, p, erreurs } = await t.ouvrir(a, '#/comptable');
    await p.getByRole('button', { name: 'Envoyer la pièce…', exact: true }).first().tap();
    const fen = p.locator('.msg-fenetre');
    expect(net(await fen.locator('h2').innerText())).toBe('Envoyer la pièce demandée');
    expect(await fen.locator('input[name="facon"][value="fichier"]').isChecked()).toBe(true);
    await photo(p, 'ticket-demande');
    p.on('filechooser', (f) => { void f.setFiles(ticket()); });
    await fen.locator('[data-ep-fichier] button, [data-ep-fichier] label').first().tap();
    await expect.poll(() => fen.locator('[data-ep-fichier]').innerText().then(net), { timeout: 10_000 }).toContain('ticket-gasoil');
    await fen.locator('[data-ep-envoyer]').tap();
    const joindre = p.locator('[data-msg-joindre-achat]');
    await joindre.waitFor({ timeout: 20_000 });
    expect(await joindre.getAttribute('data-msg-achat')).toBe('d50');
    await joindre.tap();
    await expect.poll(async () => (await achatsAuServeur(a)).map((o) => [o.cle, o.contenu.attachments?.length ?? 0]).sort(), { timeout: 15_000 }).toEqual([['d50', 1], ['d70', 0]]);
    // Un numéro, lui, s'écrit : « Je l'écris » reste choisi d'avance.
    await t.api('POST', `/entreprises/${a.ent}/messages`, jeton, { cote: 'cabinet', texte: '', demande: 'Le n° CNSS de Bilel Mejri' });
    await p.reload();
    await p.getByRole('button', { name: /^(Répondre…|Envoyer la pièce…)$/ }).first().tap();
    expect(await p.locator('.msg-fenetre input[name="facon"][value="ecrit"]').isChecked()).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('l\'article « SkanFact sur ton téléphone » se trouve, et mène à la taille du texte', async () => {
    const a = await t.artisan();
    const { cx, p, erreurs } = await t.ouvrir(a, '#/aide');
    for (const q of ['installer iphone', 'sans réseau', 'hors ligne']) {
      await p.locator('#help-q, #view input[type=search]').first().fill(q);
      await expect.poll(() => p.locator('#view').innerText().then(net), { timeout: 5_000 }).toContain('SkanFact sur ton téléphone, et sans réseau');
    }
    await p.getByText('SkanFact sur ton téléphone, et sans réseau').first().tap();
    await expect.poll(() => p.locator('#view').innerText().then(net)).toContain('Sur l\'écran d\'accueil');
    await photo(p, 'aide-telephone');
    await p.getByRole('button', { name: 'Régler la taille du texte' }).first().tap();
    await p.locator('[data-rg-densite="grand"]').waitFor({ timeout: 10_000 });
    expect(erreurs).toEqual([]);
    await cx.close();
    // À l'ordinateur aussi, l'article se lit.
    const o = await t.ouvrir(a, '#/aide', ORDINATEUR);
    await expect.poll(() => o.p.locator('#view').innerText().then(net)).toContain('SkanFact sur ton téléphone, et sans réseau');
    await o.cx.close();
  }, 90_000);
});
