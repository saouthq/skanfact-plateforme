// Scanner sur une pièce qu'on écrit (1.390.400, demande de Skander ; docs/scannette.md) : facture, achat, commande. L'article s'ajoute, ou un de plus sur
// SA ligne, où que soit le curseur ; la case où il était garde ce qu'elle disait. Une pièce émise ne s'écrit plus : le code y ouvre sa fiche.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, scannette, type Obj } from './atelier-ventes.ts';

const FOULARD = '6194100001001', SAVON = '6194100001018', VIEUX = '6194100001025', INCONNU = '6190000000017';

describe('la scannette sur une pièce', () => {
  const a = atelier('scan-piece-1390-400');
  const jour = jourDe(0);
  const objets: [string, Obj][] = [
    ['clients', { id: 'c1', name: 'Hôtel Les Palmiers' }], ['suppliers', { id: 'f1', name: 'Textile du Sahel' }],
    ['catalog', { id: 'foulard', label: 'Foulard de soie', code: FOULARD, unit: 'u', unitPrice: 35, unitCost: 12, vatRate: 19, tracked: true, initialQty: 20, initialDate: jourDe(-9), paliers: [{ min: 3, prix: 30 }] }],
    ['catalog', { id: 'savon', label: 'Savon d\'Alep', code: SAVON, unit: 'u', unitPrice: 9, unitCost: 4, vatRate: 19 }],
    ['catalog', { id: 'olives', label: 'Olives', code: '00123', unit: 'kg', unitPrice: 20, vatRate: 7 }],
    ['catalog', { id: 'vieux', label: 'Sac d\'avant', code: VIEUX, unit: 'u', unitPrice: 50, vatRate: 19, archived: jourDe(-3) }],
  ];
  // L'étiquette d'une balance : 345 grammes d'olives.
  const OLIVES = (() => { const s = '200012300345'; return s + String((10 - ([...s].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0) % 10)) % 10); })();
  // Une ligne, telle qu'elle se lit : la désignation, la quantité, le prix (« 35.000 » et « 35 » sont le même).
  const lignes = (p: Page, corps: string) => async () => (await p.locator(`${corps} tr:has([data-k=qty])`).evaluateAll((l) => l.map((tr) => ['label', 'qty', 'unitPrice'].map((k) => (tr.querySelector(`input[data-k=${k}]`) as HTMLInputElement | null)?.value ?? ''))))
    .map(([nom, ...n]) => [nom, ...n.map((x) => Number(x.replace(',', '.')))].join(' | '));

  it('une facture : deux articles en alternance font deux lignes, la note qu\'on écrivait reste, et le palier suit', async () => {
    const { jeton } = await a.personne('salma');
    const { ent, objet } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets });
    const { p, cx, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/doc/new/facture');
    const scanner = await scannette(cx, p), lire = lignes(p, '#lines');
    await p.locator('#ed-ajout').waitFor({ timeout: 20_000 });
    // Le curseur dans les notes, une phrase commencée.
    await p.locator('#notes').click(); await p.locator('#notes').fill('Livraison avant midi');
    for (const c of [FOULARD, SAVON, FOULARD]) await scanner(c);
    expect(await lire()).toEqual(['Foulard de soie | 2 | 35', 'Savon d\'Alep | 1 | 9']);
    expect([await p.locator('#notes').inputValue(), await p.evaluate(() => document.activeElement?.id)]).toEqual(['Livraison avant midi', 'notes']);
    // Le troisième foulard passe au prix du palier ; l'étiquette de la balance donne son poids.
    await scanner(FOULARD); await scanner(OLIVES);
    expect(await lire()).toEqual(['Foulard de soie | 3 | 30', 'Savon d\'Alep | 1 | 9', 'Olives | 0.345 | 20']);
    // Dans la quantité d'une ligne : elle ne change pas, le savon compte un de plus.
    await p.locator('#lines tr[data-i="0"] input[data-k=qty]').click();
    await scanner(SAVON);
    expect(await lire()).toEqual(['Foulard de soie | 3 | 30', 'Savon d\'Alep | 2 | 9', 'Olives | 0.345 | 20']);
    await photo('1-facture');
    // Inconnu, puis archivé : dits, avec le geste.
    await scanner(INCONNU);
    expect(await toast()).toBe(`Aucun article ne porte le code ${INCONNU} : rien n'est ajouté. Créer l'article`);
    await scanner(VIEUX);
    expect(await toast()).toContain('« Sac d\'avant » est archivé : il ne se propose plus sur une pièce.');
    await p.locator('#toast-undo').click();
    expect((await lire()).at(-1)).toBe('Sac d\'avant | 1 | 50');
    await expect.poll(async () => (await objet('catalog', 'vieux'))?.contenu.archived, { timeout: 10_000 }).toBe('');
    // Un prix de huit chiffres se tape encore, et Entrée n'y lit pas un code.
    await p.locator('#lines tr[data-i="1"] input[data-k=unitPrice]').click();
    await p.keyboard.press('Control+A'); await p.keyboard.type('12500000', { delay: 70 }); await p.keyboard.press('Tab');
    expect((await lire())[1]).toBe('Savon d\'Alep | 2 | 12500000');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un achat, une commande : la même règle, au prix d\'achat ; une pièce émise ouvre la fiche', async () => {
    const { jeton } = await a.personne('ines');
    const { ent, emettre } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets: [...objets,
      ['documents', { id: 'fac1', type: 'facture', number: '', date: jour, dueDate: jour, clientId: 'c1', subject: '', status: 'brouillon', currency: 'DT', applyStamp: true, stampFee: 1, discountRate: 0, withholdingRate: 0, createdAt: 1, lines: [{ itemId: 'savon', label: 'Savon d\'Alep', qty: 1, unitPrice: 9, vatRate: 19 }], payments: [] }],
    ] });
    await emettre('fac1', '11.710');
    const { p, cx, aller, photo, erreurs } = await a.ouvrir(jeton, ent, '#/achat/new/-/facture');
    const scanner = await scannette(cx, p);
    // L'écran demande encore comment saisir cet achat : le premier code répond.
    await p.locator('#ac-main').waitFor({ timeout: 20_000 });
    for (const c of [FOULARD, SAVON, FOULARD]) await scanner(c);
    const achat = lignes(p, '#view .buy-editor');
    expect((await achat()).map((l) => l.split(' | ').slice(0, 2))).toEqual([['Foulard de soie', '2'], ['Savon d\'Alep', '1']]);
    // La pièce se montre : le premier code a répondu à « Comment arrive cette pièce ? ».
    expect([await p.locator('#ac-main').count(), await p.locator('#b-cat').isVisible()]).toEqual([0, true]);
    await photo('2-achat');
    await aller('#/commandef/new');
    if (await p.locator('#modal-root .modal').count()) await p.locator('#modal-root .modal-actions button', { hasText: /abandonner|quitter|sans enregistrer/i }).first().click();
    await p.locator('#cf-cat').waitFor({ timeout: 10_000 });
    for (const c of [SAVON, FOULARD, SAVON]) await scanner(c);
    expect(await lignes(p, '#cf-lines')()).toEqual(['Savon d\'Alep | 2 | 4', 'Foulard de soie | 1 | 12']);
    await cx.close();
    expect(erreurs).toEqual([]);

    const b = await a.ouvrir(jeton, ent, '#/doc/fac1');
    const scannerB = await scannette(b.cx, b.p);
    await scannerB(SAVON);
    await expect.poll(async () => net(await b.p.locator('#modal-root .scan-fiche h2').innerText().catch(() => '')), { timeout: 10_000 }).toBe('Savon d\'Alep');
    // « Facturer » : la facture naît avec l'article.
    await b.p.locator('#sf-facturer').click();
    await b.p.locator('#ed-ajout').waitFor({ timeout: 10_000 });
    expect(await lignes(b.p, '#lines')()).toEqual(['Savon d\'Alep | 1 | 9']);
    await b.cx.close();
    expect(b.erreurs).toEqual([]);
  }, 120_000);
});
