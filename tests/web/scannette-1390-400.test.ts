// La fiche compacte de la scannette (1.390.400, demande de Skander ; docs/scannette.md). Un code scanné hors d'une pièce, d'un comptage et de la caisse
// dit ce qu'il porte, sans quitter la page : le prix, le stock par dépôt, ce qui est réservé et attendu, les numéros de série, et les gestes que le
// rôle permet. Le scan suivant remplace la fiche ; Échap la ferme et rend la page telle quelle.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, scannette, type Obj } from './atelier-ventes.ts';

const BABOUCHE = '6194100002034', ECRAN = '6194100002041', INCONNU = '6190000000017';

describe('la scannette partout : la fiche compacte', () => {
  const a = atelier('scannette-1390-400');
  const jour = jourDe(0);
  const objets: [string, Obj][] = [
    ['suppliers', { id: 'f1', name: 'Textile du Sahel' }], ['clients', { id: 'c1', name: 'Hôtel Les Palmiers' }], ['clients', { id: 'c2', name: 'Yasmine Déco' }],
    ['depots', { id: 'etage', nom: 'Réserve' }],
    ['catalog', { id: 'babouche', label: 'Babouche Nour, cuir naturel', code: BABOUCHE, famille: 'Babouches', photo: 'ph-babouche', unit: 'paire', unitPrice: 50, vatRate: 19, tracked: true, initialQty: 14, initialCost: 21, initialDate: jourDe(-30), minStock: 20, stockCible: 40 }],
    ['catalog', { id: 'ecran', label: 'Écran 27 pouces', code: ECRAN, unit: 'u', unitPrice: 600, vatRate: 19, tracked: true, serialized: true, warrantyMonths: 24, initialQty: 3, initialCost: 400, initialDate: jourDe(-30) }],
    ['catalog', { id: 'foulard', label: 'Foulard de soie', code: '', unit: 'u', unitPrice: 35, vatRate: 19 }],
    ['catalog', { id: 'vieux', label: 'Sac d\'avant', code: '6194100009999', unit: 'u', unitPrice: 35, vatRate: 19, archived: jourDe(-3) }],
    ...['SN-2026-001', 'SN-2026-002', 'SN-2026-003'].map((serial, i): [string, Obj] => ['serials', { id: `s${i}`, itemId: 'ecran', serial, status: 'stock', inDate: jourDe(-30), warrantyMonths: 24, clientId: '', outDate: '', outDocId: '' }]),
    ['stockAdjustments', { id: 't1-sortie', transfertId: 't1', date: jourDe(-2), itemId: 'babouche', qty: -5, unitCost: '', source: 'transfert', reference: '', note: '', createdAt: 1 }],
    ['stockAdjustments', { id: 't1-entree', transfertId: 't1', date: jourDe(-2), itemId: 'babouche', qty: 5, unitCost: '', source: 'transfert', reference: '', note: '', createdAt: 2, depotId: 'etage' }],
    ['supplierOrders', { id: 'bcf1', number: 'BCF-2026-001', status: 'envoyée', date: jour, supplierId: 'f1', currency: 'DT', lines: [{ itemId: 'babouche', label: 'Babouche Nour', qty: 12, unit: 'paire', unitPrice: 21, vatRate: 19 }] }],
  ];
  const lireFiche = (p: Page) => async (sel = '') => net(await p.locator(`#modal-root .scan-fiche ${sel}`).first().innerText().catch(() => ''));

  it('sur la liste des clients : la fiche dit le prix et le stock, la suivante la remplace, Échap rend la recherche telle quelle', async () => {
    const { jeton } = await a.personne('salma');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets });
    const { p, cx, photo, erreurs } = await a.ouvrir(jeton, ent, '#/clients');
    const scanner = await scannette(cx, p), fiche = lireFiche(p);
    // Sa photo, comme le serveur la rend.
    const dessin = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><rect width="60" height="60" fill="#f3e6d3"/><path d="M8 40c0-9 7-13 14-13 5 0 7-7 14-7 9 0 17 9 17 20 0 4-3 6-7 6H15c-4 0-7-2-7-6z" fill="#b5652b"/><path d="M22 27c4 5 10 6 15 1" fill="none" stroke="#7d3f14" stroke-width="2"/></svg>';
    await p.route('**/catalogue/photos*', (r) => r.fulfill({ json: { photos: [{ photo: 'ph-babouche', type: 'image/svg+xml', contenu: Buffer.from(dessin).toString('base64') }] } }));
    await p.locator('#q').fill('yas');
    await expect.poll(() => p.locator('#list-wrap tr.clickable').count(), { timeout: 10_000 }).toBe(1);
    await scanner(BABOUCHE);
    await expect.poll(() => fiche('h2'), { timeout: 10_000 }).toBe('Babouche Nour, cuir naturel');
    expect(await p.locator('#q').inputValue()).toBe('yas');
    expect(await fiche('.sf-tete .sous')).toBe(`${BABOUCHE} · Babouches`);
    expect(await fiche('.sf-etats')).toMatch(/^sous le seuil$/i);
    expect(await fiche('.sf-chiffres')).toBe('Prix TTC 59,500 DT 50,000 DT HT · paire En stock 14 paires seuil d\'alerte : 20');
    expect(await fiche('.sf-lignes')).toBe('Par dépôt 9 Dépôt principal · 5 Réserve Attendu 12 paires en commande (BCF-2026-001) À commander 14 paires, pour en avoir 40 (14 en stock, 12 déjà en commande)');
    // Quarante voulus, quatorze en stock, douze en route : il en manque quatorze, et c'est l'étape suivante.
    expect(await fiche('.modal-actions')).toBe('Fermer Commander 14 paires');
    expect(await p.locator('.sf-gestes button').evaluateAll((l) => l.map((b) => (b as HTMLElement).innerText.trim()))).toEqual(['Facturer', 'Mouvement de stock', 'Imprimer l\'étiquette', 'Ouvrir la fiche']);
    // Ni le coût, ni la marge : ce n'est pas ce que cette fiche dit, à personne.
    expect(await fiche()).not.toMatch(/21,000|marge|coût/i);
    await expect.poll(() => p.locator('.sf-photo img').count(), { timeout: 5_000 }).toBe(1);
    await photo('1-article');
    await p.evaluate(() => document.body.classList.add('dark'));
    await p.waitForTimeout(500);
    await photo('2-sombre');
    await p.evaluate(() => document.body.classList.remove('dark'));

    // Un second scan, fiche ouverte : la sienne à la place, une seule fenêtre.
    await scanner(ECRAN);
    await expect.poll(() => fiche('h2'), { timeout: 5_000 }).toBe('Écran 27 pouces');
    expect(await p.locator('#modal-root .modal').count()).toBe(1);
    expect(await fiche('.sf-lignes')).toBe('Par dépôt 3 Dépôt principal · 0 Réserve Numéros SN-2026-001 SN-2026-002 SN-2026-003');
    expect(await fiche('.modal-actions')).toBe('Fermer Facturer');
    // Un numéro de série : sa fiche à lui.
    await scanner('SN-2026-002');
    await expect.poll(() => fiche('h2'), { timeout: 5_000 }).toBe('N° SN-2026-002');
    expect(await fiche('.sf-lignes')).toMatch(/^Entré le \d\d\/\d\d\/\d{4} Garantie 24 mois à partir de la vente$/);
    await photo('3-serie');
    await p.keyboard.press('Escape');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect([await p.locator('#q').inputValue(), await p.locator('#list-wrap tr.clickable').count(), await p.evaluate(() => location.hash)]).toEqual(['yas', 1, '#/clients']);
    // Une main qui tape et valide sa recherche n'ouvre rien.
    await p.locator('#q').fill('');
    await p.locator('#q').pressSequentially('Hotel2026', { delay: 70 });
    await p.keyboard.press('Enter');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    await p.locator('#q').fill('');
    await scanner('hotel');
    expect([await p.locator('#modal-root .modal').count(), await p.locator('#q').inputValue()]).toEqual([0, 'hotel']);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un code inconnu : créer l\'article avec, ou le donner à un article qui n\'en a pas ; un article archivé revient', async () => {
    const { jeton } = await a.personne('ines');
    const { ent, objet } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets });
    const { p, cx, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/dashboard');
    const scanner = await scannette(cx, p), fiche = lireFiche(p);
    // L'accueil accorde l'unité, comme la fiche.
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 10_000 }).toContain('Babouche Nour, cuir naturel (14 paires) — sous le seuil d\'alerte.');
    await scanner(INCONNU);
    await expect.poll(() => fiche('h2'), { timeout: 10_000 }).toBe('Aucun article ne porte ce code');
    expect(await fiche('.sf-tete .sous')).toBe(INCONNU);
    await photo('4-inconnu');
    // Le donner au foulard, qui n'en a pas ; « Annuler » le lui reprend.
    await p.locator('#sf-donner').click();
    await p.locator('#modal-root .combo-btn').click();
    await p.locator('#modal-root .combo-list [role=option]', { hasText: 'Foulard' }).click();
    await p.locator('#sf-donner-ok').click();
    await expect.poll(() => fiche('h2'), { timeout: 5_000 }).toBe('Foulard de soie');
    expect(await fiche('#sf-plus')).toBe('Ce code est le sien maintenant.');
    expect(await toast()).toContain(`« Foulard de soie » porte maintenant le code ${INCONNU}.`);
    await expect.poll(async () => (await objet('catalog', 'foulard'))?.contenu.code, { timeout: 10_000 }).toBe(INCONNU);
    await scanner('6190000000024');
    await expect.poll(() => fiche('h2'), { timeout: 5_000 }).toBe('Aucun article ne porte ce code');
    // Créer : la fiche neuve porte le code, et l'article créé se montre.
    await p.locator('#sf-creer').click();
    expect(await p.locator('#cat-code').inputValue()).toBe('6190000000024');
    await p.locator('#kf [name=label]').fill('Coussin brodé'); await p.locator('#kf [name=unitPrice]').fill('20');
    await p.locator('#modal-root .modal-actions .btn-primary').last().click();
    await expect.poll(() => fiche('h2'), { timeout: 10_000 }).toBe('Coussin brodé');
    // Un article archivé le dit, et revient d'un geste.
    await scanner('6194100009999');
    await expect.poll(() => fiche('#sf-plus'), { timeout: 5_000 }).toContain('Cet article est archivé');
    expect(await fiche('.modal-actions')).toBe('Fermer Le remettre au catalogue');
    await p.locator('#sf-remettre').click();
    await expect.poll(async () => (await objet('catalog', 'vieux'))?.contenu.archived, { timeout: 10_000 }).toBe('');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);
});
