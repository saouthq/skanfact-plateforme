// 1.390.399 — Ce que Skander a trouvé en filmant (parties 6 et 7) : le bon de livraison « à faire signer » s'imprimait avec
// « BROUILLON » en travers (19) ; une caisse demandait une banque et un RIB (21) ; la page qui compte le tiroir parlait du Z à
// qui n'a pas la caisse (22) ; le solde d'un relevé se recopiait à la main alors que le fichier a sa colonne « Solde » (23) ;
// « Voir ce qui arrive » ne faisait rien sur « Ce qui arrive » (24) ; l'essai d'une date ne montrait pas ce qu'il change (25).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';
import { pdfTelecharge } from '../pdf-telecharge.ts';

describe('1.390.399 : la trésorerie et le bon de livraison, vus en vidéo', () => {
  const a = atelier('video-tresorerie-1390-399');
  const fr = (iso: string) => iso.split('-').reverse().join('/');
  const biat = (plus: Obj = {}): Obj => ({ id: 'a-biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', opening: 1000.437, openingDate: jourDe(-60), isDefault: true, statementBalance: '', ...plus });
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  const visible = (p: Page, sel: string) => p.locator(sel).first().evaluate((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).catch(() => false);

  it('le bon de livraison à faire signer s\'imprime sans tampon et sans question ; la proforma, elle, demande toujours', async () => {
    const { jeton } = await a.personne('youssef');
    const bon: Obj = { id: 'b1', type: 'livraison', number: 'BL-2026-001', status: 'brouillon', date: jourDe(0), clientId: 'c-pn', subject: 'Livraison', reference: '', lines: [{ label: 'Farine T55', description: '', qty: 3, unit: 'u', unitPrice: 41.25, vatRate: 19 }],
      discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', payments: [], createdAt: Date.now() };
    const { ent, objet } = await a.entreprise(jeton, { objets: [['clients', { id: 'c-pn', name: 'Pâtisserie Nesrine' }], ['documents', bon]] });
    const { p, photo, erreurs } = await a.ouvrir(jeton, ent, '#/doc/b1');
    const geste = p.locator('#ed-geste .btn-primary');
    expect(net(await geste.innerText())).toBe('Imprimer le bon à faire signer');
    await photo('19-bon');
    const [demande, { nom }] = await Promise.all([p.waitForRequest((r) => r.url().endsWith('/v1/pdf')), pdfTelecharge(p, () => geste.click())]);
    const html = String((JSON.parse(demande.postData() ?? '{}') as Obj).html);
    expect(html).toContain('BL-2026-001');
    expect(html).not.toMatch(/class="stamp/);
    expect(nom).toBe('BL-2026-001_Patisserie_Nesrine.pdf');
    // Préparé, pas livré : l'impression ne change pas son statut.
    expect(((await objet('documents', 'b1')) as Obj).contenu.status).toBe('brouillon');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('une caisse ne demande ni banque ni RIB, et la compter ne parle du Z qu\'à qui a la caisse', async () => {
    const { jeton } = await a.personne('sarra');
    const caisse: Obj = { id: 'a-caisse', name: 'Caisse du bureau', kind: 'caisse', opening: 50, openingDate: jourDe(-30) };
    const { ent, lire, changer } = await a.entreprise(jeton, { societe: { modules: ['ventes', 'achats', 'tresorerie'] }, objets: [['accounts', biat()], ['accounts', caisse]] });
    const { p, photo, erreurs, aller } = await a.ouvrir(jeton, ent, '#/tresorerie');
    await p.locator('#new-acc').click();
    const f = fenetre(p);
    const champs = async () => [await f.locator('[name=bank]').isVisible(), await f.locator('[name=rib]').isVisible()];
    await f.locator('[name=kind]').selectOption('banque');
    expect(await champs()).toEqual([true, true]);
    expect(net(await f.locator('#af-intro').innerText())).toMatch(/banque/i);
    await f.locator('[name=bank]').fill('Zitouna');
    await photo('21-banque');
    // Le type change : les deux cases partent, ce qu'on y avait tapé avec elles.
    await f.locator('[name=kind]').selectOption('caisse');
    expect(await champs()).toEqual([false, false]);
    expect(net(await f.locator('#af-intro').innerText())).not.toMatch(/RIB|relevé/);
    await f.locator('[name=name]').fill('Caisse du dépôt');
    await photo('21-caisse');
    await f.locator('#ok').click();
    const neuve = async () => (await lire()).find((x) => x.collection === 'accounts' && x.contenu.name === 'Caisse du dépôt')?.contenu as Obj | undefined;
    await expect.poll(async () => (await neuve())?.kind, { timeout: 15_000 }).toBe('caisse');
    expect([(await neuve())?.bank, (await neuve())?.rib]).toEqual(['', '']);

    // Le tiroir, sans la caisse puis avec : la phrase du Z ne paraît que là où un Z existe.
    const pied = async () => net(await p.locator('#t-body .tr-sec > p.muted').last().innerText());
    await p.locator('#tr-comptes [data-compter="a-caisse"]').click();
    await p.locator('#t-compte').waitFor({ timeout: 10_000 });
    expect(await pied()).toMatch(/Verser des espèces à la banque/);
    expect(await pied()).not.toMatch(/\bZ\b/);
    await photo('22-tiroir');
    await expect.poll(async () => { await changer('_racine', 'company', { modules: ['ventes', 'achats', 'tresorerie', 'caisse'] }); return true; }).toBe(true);
    await aller('#/dashboard');
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await aller('#/tresorerie');
    await p.locator('#tr-comptes [data-compter="a-caisse"]').click();
    await p.locator('#t-compte').waitFor({ timeout: 10_000 });
    expect(await pied()).toMatch(/\bZ\b/);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('sur « Ce qui arrive », le bouton descend à l\'échéance en cause ; l\'essai dit ce qu\'il change ; le solde du relevé vient de sa colonne', async () => {
    const { jeton } = await a.personne('mongi');
    // Trente petites dépenses qui reviennent, puis le loyer du dépôt (900) qui fait passer sous zéro : il est loin dans la liste.
    const petites = Array.from({ length: 30 }, (_, i): [string, Obj] => ['movements', { id: `m${i}`, date: jourDe(-29 + Math.floor(i / 3)), kind: 'autre-sortie', amount: 1.125, accountId: 'a-biat', label: `Abonnement ${i + 1}`, reference: '', method: 'virement', repete: 'mois' }]);
    const loyer: Obj = { id: 'm-loyer', date: jourDe(-10), kind: 'autre-sortie', amount: 480, accountId: 'a-biat', label: 'Loyer du dépôt', reference: '', method: 'virement', repete: 'mois' };
    const { ent, objet } = await a.entreprise(jeton, { objets: [['accounts', biat()], ...petites, ['movements', loyer]] });
    const { p, photo, erreurs } = await a.ouvrir(jeton, ent, '#/tresorerie');
    const bouton = p.locator('#tr-voir-trou');
    expect(net(await bouton.innerText())).toBe('Voir ce qui arrive');
    await bouton.click();
    await p.locator('#t-prev').waitFor({ timeout: 10_000 });
    expect(net(await bouton.innerText())).toBe('Voir l\'échéance en cause');
    await p.locator('#t-tabs [data-tab="position"]').click();
    await expect.poll(async () => net(await bouton.innerText())).toBe('Voir ce qui arrive');
    await p.locator('#t-tabs [data-tab="prevision"]').click();
    await expect.poll(async () => net(await bouton.innerText())).toBe('Voir l\'échéance en cause');
    expect(await p.evaluate(() => (document.activeElement as HTMLElement).dataset.tab)).toBe('prevision');

    await p.locator('#t-days [data-days="30"]').click();

    // Le clic descend à l'échéance, avec son geste à portée de main.
    const cause = p.locator('#t-prev tr.tr-cause');
    expect(await visible(p, '#t-prev tr.tr-cause')).toBe(false);
    await bouton.click();
    await expect.poll(() => visible(p, '#t-prev tr.tr-cause'), { timeout: 10_000 }).toBe(true);
    expect(net(await cause.innerText())).toMatch(/Loyer du dépôt après elle, ton solde passe sous zéro Décaler \(essai\)…/);
    expect(await p.evaluate(() => (document.activeElement as HTMLElement).hasAttribute('data-decaler'))).toBe(true);
    await p.waitForTimeout(500);
    await photo('24-echeance');

    // Au téléphone, la même descente : l'échéance et son geste tiennent dans la largeur.
    const tel = await a.ouvrir(jeton, ent, '#/tresorerie', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await tel.p.locator('#t-tabs [data-tab="prevision"]').click();
    await tel.p.locator('#t-prev').waitFor({ timeout: 10_000 });
    await expect.poll(async () => net(await tel.p.locator('#tr-voir-trou').innerText())).toBe('Voir l\'échéance en cause');
    await tel.p.locator('#tr-voir-trou').click();
    await expect.poll(() => visible(tel.p, '#t-prev tr.tr-cause [data-decaler]'), { timeout: 10_000 }).toBe(true);
    await tel.p.waitForTimeout(500);
    await tel.photo('24-telephone');
    expect(await tel.p.locator('#t-prev tr.tr-cause [data-decaler]').evaluate((x) => x.getBoundingClientRect().right <= document.documentElement.clientWidth)).toBe(true);
    expect(tel.erreurs).toEqual([]);
    await tel.cx.close();

    // L'essai : la page remonte, et la phrase dit que le trou a disparu ; le bouton n'a plus rien à montrer.
    const essayer = async (jour: string) => {
      const c = fenetre(p).locator('.datefield input[type=text]').first();
      await c.fill(fr(jour)); await c.press('Tab');
      await fenetre(p).locator('#ok').click();
    };
    await cause.locator('[data-decaler]').click();
    await essayer(jourDe(400));
    await expect.poll(async () => net(await p.locator('.tr-essai').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Essai : 1 échéance décalée, rien n'est enregistré Avec cet essai, ton solde ne passe plus sous zéro\. Sans l'essai, /);
    await expect.poll(() => visible(p, '.tr-essai'), { timeout: 10_000 }).toBe(true);
    expect(await bouton.isVisible()).toBe(false);
    await p.waitForTimeout(500);
    await photo('25-essai');
    await p.locator('#t-essai-fin').click();
    await expect.poll(() => bouton.isVisible()).toBe(true);
    // Un essai qui ne suffit pas le dit aussi.
    await bouton.click();
    await cause.locator('[data-decaler]').click();
    await essayer(jourDe(27));
    await expect.poll(async () => net(await p.locator('.tr-essai').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Avec cet essai, ton solde passe encore sous zéro le ');
    await p.locator('#t-essai-fin').click();

    // Le relevé avec sa colonne « Solde », du plus récent au plus ancien : le solde de la dernière opération est proposé.
    await p.locator('#t-tabs [data-tab="rapprochement"]').click();
    await p.locator('#t-import').waitFor({ timeout: 10_000 });
    const csv = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'releve-solde-')), 'releve.csv');
    fs.writeFileSync(csv, `Date;Libellé;Débit;Crédit;Solde\n${fr(jourDe(-9))};FRAIS TENUE DE COMPTE;12,500;;507,937\n${fr(jourDe(-10))};PRLV LOYER DEPOT;480,000;;520,437\n`);
    const [choix] = await Promise.all([p.waitForEvent('filechooser', { timeout: 8_000 }), p.locator('#t-import').click()]);
    await choix.setFiles(csv);
    await expect.poll(async () => net(await fenetre(p).innerText()), { timeout: 10_000 }).toContain(`Solde final du relevé : 507,937 DT, celui de sa dernière opération (le ${fr(jourDe(-9))}). Il sera recopié comme solde de ton relevé.`);
    await photo('23-releve');
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => JSON.stringify(((await objet('accounts', 'a-biat')) as Obj).contenu.statementBalance), { timeout: 15_000 }).toContain('507.937');
    expect(erreurs).toEqual([]);
  }, 240_000);
});
