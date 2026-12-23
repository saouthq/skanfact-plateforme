// Le catalogue et le taux de change (1.390.388, docs/facture-details.md) : une ligne posée avant le taux prend son prix quand
// il arrive (Y12), sur une vente, un achat, une commande fournisseur et un contrat ; un prix tapé ne bouge jamais ; le dernier
// taux se propose, il ne se pose pas. Un contrat récurrent propose le catalogue, au prix de son client (Y11).

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.388 : le catalogue et le taux de change', () => {
  const a = atelier('catalogue-et-taux-1390-388');
  const site: Obj = { id: 'a-site', label: 'Site vitrine', description: 'Cinq pages, un formulaire', unit: 'forfait', unitPrice: 1200, unitCost: 600, vatRate: 19 };
  const serenite: Obj = { id: 'a-ser', label: 'Maintenance Sérénité', description: 'Mises à jour et sauvegardes', unit: 'mois', unitPrice: 420, unitCost: 100, vatRate: 7, paliers: [{ min: 3, prix: 400 }] };
  const onduleur: Obj = { id: 'a-ond', label: 'Onduleur 650 VA', unit: 'u', unitPrice: 300, unitCost: 220, vatRate: 19, tracked: true, serialized: true };
  const lyon: Obj = { id: 'c-lyon', name: 'Maison Olivier', city: 'Lyon', country: 'France', currency: 'EUR' };
  const olive: Obj = { id: 'c-olive', name: 'Olive & Co', matricule: '1472583B/A/M/000', city: 'Tunis' };
  const devis = (id: string, plus: Obj): Obj => ({ id, type: 'devis', number: '', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c-lyon', subject: 'Site', lines: [], discountRate: 0, applyStamp: false,
    withholdingRate: 0, currency: 'EUR', exchangeRate: '', regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [], ...plus });
  const prixDes = (p: Page, table: string) => () => p.locator(`${table} input[data-k=unitPrice]`).evaluateAll((l) => l.map((x) => { const v = (x as HTMLInputElement).value.replace(/\s/g, '').replace(',', '.'); return v === '' ? '' : String(Number(v)); }));

  it('(Y12) le devis en euros : la ligne posée sans taux prend son prix quand la bulle se ferme, sans déranger le prix tapé ni le curseur', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent } = await a.entreprise(jeton, { objets: [['clients', lyon], ['catalog', site],
      ['documents', devis('d-avant', { number: 'DEV-2026-001', status: 'envoyé', date: jourDe(-20), exchangeRate: 3.385, lines: [{ label: 'Logo', description: '', qty: 1, unit: '', unitPrice: 300, vatRate: 19 }] })],
      ['documents', devis('d1', { number: 'DEV-2026-002' })], ['documents', devis('d2', { number: 'DEV-2026-003' })]] });
    const { p, erreurs, photo, toast, aller } = await a.ouvrir(jeton, ent, '#/doc/d1');
    const ajouter = async () => { await p.locator('#ed-ajout').press('Enter', { timeout: 20_000 }); return p.locator('#lines tr').last(); };
    const l1 = await ajouter();
    await l1.locator('input[data-k=label]').pressSequentially('site');
    await p.locator('.sugg-pop:not([hidden]) .sugg-it', { hasText: 'Site vitrine' }).click();
    expect(await toast()).toContain('Saisis d\'abord le taux de change de la pièce');
    const l2 = await ajouter();
    await l2.locator('input[data-k=label]').fill('Réunion');
    await l2.locator('input[data-k=unitPrice]').fill('300');
    expect(await prixDes(p, '#lines')()).toEqual(['', '300']);
    // La bulle : le dernier taux se propose, avec sa pièce et son jour ; il n'est pas posé.
    await p.locator('[data-etq=devise]').click();
    const bulle = p.locator('.ed-pop');
    expect(await bulle.locator('#pop-taux').inputValue()).toBe('');
    expect(net(await bulle.locator('#pop-dernier').innerText())).toBe(`Reprendre 3,385, le taux de DEV-2026-001 du ${jourDe(-20).split('-').reverse().join('/')}`);
    expect(net(await bulle.innerText())).not.toMatch(/se choisit dans les réglages/);
    await photo('bulle');
    // « 3 » puis « 3,4 » : rien ne se pose avant la fin de la frappe.
    await bulle.locator('#pop-taux').pressSequentially('3,4');
    expect(await prixDes(p, '#lines')()).toEqual(['', '300']);
    await l2.locator('input[data-k=qty]').click();
    await expect.poll(prixDes(p, '#lines')).toEqual(['352.94', '300']);
    expect(await l2.locator('input[data-k=qty]').evaluate((e) => e === document.activeElement)).toBe(true);
    expect(await toast()).toBe('La ligne sans prix prend celui de son article.');
    await expect.poll(async () => net(await p.locator('#totals').innerText())).toContain('652,94');
    // Un taux corrigé ensuite ne refait pas un prix déjà posé.
    await p.locator('[data-etq=devise]').click();
    expect(await bulle.locator('#pop-dernier').count()).toBe(0);
    await bulle.locator('#pop-taux').fill('3,5');
    await p.keyboard.press('Escape');
    expect(await prixDes(p, '#lines')()).toEqual(['352.94', '300']);
    await p.locator('#save').click();
    await photo('devis');

    // « Reprendre », puis Échap : le même chemin.
    await aller('#/doc/d2');
    await expect.poll(async () => net(await p.locator('#view h1').innerText())).toContain('DEV-2026-003');
    const l3 = await ajouter();
    await l3.locator('input[data-k=label]').pressSequentially('site');
    await p.locator('.sugg-pop:not([hidden]) .sugg-it', { hasText: 'Site vitrine' }).click();
    await p.locator('[data-etq=devise]').click();
    // Le taux de la pièce la plus récente : celle qu'on vient d'enregistrer.
    expect(net(await bulle.locator('#pop-dernier').innerText())).toContain('Reprendre 3,500, le taux de DEV-2026-002');
    await bulle.locator('#pop-dernier').click();
    expect(await bulle.locator('#pop-taux').inputValue()).toBe('3,500');
    await p.keyboard.press('Escape');
    await expect.poll(prixDes(p, '#lines')).toEqual(['342.86']);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('(Y12) l\'achat et la commande fournisseur en euros : le coût en dinars se convertit, il ne se recopie pas', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent } = await a.entreprise(jeton, { objets: [['suppliers', { id: 's1', name: 'Hetzner', currency: 'EUR' }], ['catalog', { ...onduleur, serialized: false }]] });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/commandef/new/s1');
    await p.locator('#cf-head select[name=currency]').selectOption('EUR');
    const designation = p.locator('#cf-lines input[data-k=label]').first();
    if (!await designation.count()) await p.locator('#cf-add').click();
    await designation.pressSequentially('onduleur');
    await p.locator('.sugg-pop:not([hidden]) .sugg-it').first().click();
    // 220 DT ne sont pas 220 € : sans taux, la case attend.
    expect(await prixDes(p, '#cf-lines')()).toEqual(['']);
    await p.locator('#cf-head input[name=exchangeRate]').fill('3,4');
    await p.locator('#cf-head input[name=exchangeRate]').press('Tab');
    await expect.poll(prixDes(p, '#cf-lines')).toEqual(['64.71']);
    await photo('commande');
    const ach = await a.ouvrir(jeton, ent, '#/achat/new');
    const q = ach.p;
    await q.locator('#ac-main').click({ timeout: 20_000 });
    if (!await q.locator('#b-lines input[data-k=label]').count()) await q.locator('#add-line').click();
    await q.locator('#b-head select[name=currency]').selectOption('EUR');
    await q.locator('#b-lines input[data-k=label]').first().pressSequentially('onduleur');
    await q.locator('.sugg-pop:not([hidden]) .sugg-it').first().click();
    expect(await prixDes(q, '#b-lines')()).toEqual(['']);
    await q.locator('#b-head input[name=exchangeRate]').fill('3,4');
    await q.locator('#b-head input[name=exchangeRate]').press('Tab');
    await expect.poll(prixDes(q, '#b-lines')).toEqual(['64.71']);
    expect([...erreurs, ...ach.erreurs]).toEqual([]);
  }, 180_000);

  it('(Y11) un contrat propose le catalogue au prix de son client, garde l\'article, et dit ce qu\'une facture émise seule ne choisira pas', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, lire } = await a.entreprise(jeton, { objets: [['clients', olive], ['clients', lyon], ['catalog', site], ['catalog', serenite], ['catalog', onduleur],
      ...['Serveur', 'Poste'].flatMap((mot, k) => Array.from({ length: k ? 8 : 4 }, (_, i): [string, Obj] => ['catalog', { id: `a-${mot}-${i}`, label: `${mot} n° ${i + 1}`, description: 'Location au mois', unit: 'mois', unitPrice: 50, vatRate: 19 }])),
      ['priceLists', { id: 'lp1', nom: 'Olive 2026', categorie: '', clientIds: ['c-olive'], depuis: '', jusquau: '', lignes: [{ itemId: 'a-ser', prix: 380 }] }]] });
    const { p, erreurs, photo, toast, aller } = await a.ouvrir(jeton, ent, '#/contrats');
    const nouveau = async (client: string) => {
      await aller('#/contrats');
      await p.locator('#new, #rec-first').first().click();
      const f = p.locator('#modal-root .modal').last();
      await f.locator('[data-combo=clientId] .combo-btn').click();
      await f.locator('.combo-it', { hasText: client }).click();
      return f;
    };
    let f = await nouveau('Olive & Co');
    await f.locator('input[name=subject]').fill('Maintenance — {mois}');
    const l1 = f.locator('#rl tr').first();
    // « seren », sans accent : l'article, au prix de la liste d'Olive.
    await l1.locator('input[data-k=label]').pressSequentially('seren');
    const pop = p.locator('.sugg-pop:not([hidden])');
    expect(net(await pop.innerText())).toBe('Maintenance Sérénité Mises à jour et sauvegardes 380,000 DT HT');
    // La liste se voit en entier : ni la fenêtre ni son pied ne la coupent.
    const entiere = () => pop.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.top + 6, r.bottom - 6].every((y) => e.contains(document.elementFromPoint(r.left + 30, y))); });
    expect(await entiere()).toBe(true);
    await photo('contrat-liste');
    // Quatre articles : la liste dépasse le bas de la fenêtre. Huit : elle passerait sous l'écran, elle s'ouvre au-dessus.
    for (const [mot, combien, dessus] of [['serveur', 4, false], ['poste', 8, true]] as const) {
      await l1.locator('input[data-k=label]').fill(mot);
      expect(await pop.locator('.sugg-it').count()).toBe(combien);
      expect(await entiere(), mot).toBe(true);
      const [liste, saisie] = await Promise.all([pop.boundingBox(), l1.locator('input[data-k=label]').boundingBox()]);
      expect((liste?.y ?? 0) < (saisie?.y ?? 0), mot).toBe(dessus);
      await photo(`contrat-liste-${mot}`);
    }
    await l1.locator('input[data-k=label]').fill('seren');
    await p.keyboard.press('Enter');
    await expect.poll(prixDes(p, '#rl')).toEqual(['380']);
    expect([await l1.locator('select[data-k=unit]').inputValue(), await l1.locator('select[data-k=vatRate]').inputValue(), await l1.locator('textarea[data-k=description]').inputValue()]).toEqual(['mois', '7', 'Mises à jour et sauvegardes']);
    await l1.locator('input[data-k=label]').press('End');
    await l1.locator('input[data-k=label]').pressSequentially(' — {mois}');
    // Un titre ne propose rien ; un article à numéros de série se dit, une fois « Émise seule » cochée.
    await f.locator('#rl-add').click();
    await f.locator('#rl tr').nth(1).locator('input[data-k=label]').pressSequentially('ondul');
    await pop.locator('.sugg-it').first().click();
    expect(await f.locator('#rl-series').isVisible()).toBe(false);
    await f.locator('input[name=emettreSeul]').check();
    expect(net(await f.locator('#rl-series').innerText())).toBe('« Onduleur 650 VA » se vend avec ses numéros de série : sur une facture émise seule, personne ne les choisit. Laisse « Émise seule » décochée pour les choisir avant d\'émettre.');
    // Il se lit : la fenêtre pleine ne le laisse pas sous son pied.
    expect(await f.locator('#rl-series').evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + 20, r.bottom - 4)); })).toBe(true);
    await photo('contrat-series');
    await f.locator('#rl [data-rm="1"]').click();
    expect(await f.locator('#rl-series').isVisible()).toBe(false);
    await f.locator('#ok').click();
    const contrat = async (client: string) => (await lire()).find((o) => o.collection === 'recurring' && o.contenu.clientId === client)?.contenu as Obj | undefined;
    await expect.poll(async () => (await contrat('c-olive'))?.lines?.length, { timeout: 15_000 }).toBe(1);
    const ligne = (await contrat('c-olive'))?.lines[0] as Obj;
    expect([ligne.label, ligne.itemId, Number(ligne.unitPrice)]).toEqual(['Maintenance Sérénité — {mois}', 'a-ser', 380]);

    // En euros : sans taux, la ligne attend ; le taux donné, elle prend le prix, au palier de sa quantité. L'export décoché rend la TVA.
    f = await nouveau('Maison Olivier');
    await f.locator('input[name=subject]').fill('Maintenance — {mois}');
    await f.locator('#rl input[data-k=label]').first().pressSequentially('seren');
    await p.keyboard.press('Enter');
    expect(await toast()).toContain('Indique d\'abord le taux de change du contrat');
    await f.locator('#rl input[data-k=qty]').first().fill('3');
    await f.locator('input[name=exchangeRate]').fill('3,2');
    await f.locator('input[name=exchangeRate]').press('Tab');
    await expect.poll(prixDes(p, '#rl')).toEqual(['125']);
    await f.locator('input[name=export]').check();
    expect(await f.locator('#rl select[data-k=vatRate]').inputValue()).toBe('0');
    await f.locator('input[name=export]').uncheck();
    expect(await f.locator('#rl select[data-k=vatRate]').inputValue()).toBe('7');
    expect(erreurs).toEqual([]);
  }, 180_000);
});
