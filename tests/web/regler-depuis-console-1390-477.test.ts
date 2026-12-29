// « Noter le règlement », depuis la console (1.390.477 ; docs/console.md) : l'adresse d'une facture finit par « /regler » ou « /rembourser », et la fenêtre du
// geste s'ouvre d'elle-même, une fois. L'équipe n'a plus à chercher le bouton dans la facture d'un client qu'elle ne connaît pas.
//   - la fenêtre s'ouvre sur le reste à payer ; l'adresse a repris sa forme : recharger, ou revenir en arrière, ne la rouvre pas ;
//   - déjà réglée, la facture s'ouvre comme d'habitude ;
//   - payée en trop, « /rembourser » propose ce qu'il y a à rendre.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, enc, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.477 : le règlement d\'une facture, ouvert depuis la console', () => {
  const a = atelier('regler-depuis-console-1390-477');
  const azur: Obj = { id: 'c-azur', name: 'Clinique Azur', currency: 'DT', matricule: '1472583B/A/M/000' };
  const banque: Obj = { id: 'banque', kind: 'banque', name: 'BIAT', opening: 0, currency: 'DT' };
  const piece = (id: string, type: string, plus: Obj = {}): Obj => ({ id, type, number: '', status: 'brouillon', date: jourDe(-6), dueDate: jourDe(-4), clientId: 'c-azur', subject: 'Abonnement SkanFact', reference: '',
    lines: [{ label: 'Essentiel, un mois', description: '', qty: 1, unit: '', unitPrice: 39, vatRate: 19 }], discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '',
    regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [], createdAt: Date.now(), ...plus });
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  const hash = (p: Page) => p.evaluate(() => location.hash);

  it('la fenêtre s\'ouvre sur le reste à payer, une fois ; le règlement noté, la facture est payée', async () => {
    const { jeton } = await a.personne('skander-regler');
    const { ent, emettre, objet } = await a.entreprise(jeton, { societe: { name: 'SkanFact' }, objets: [['accounts', banque], ['clients', azur], ['documents', piece('f1', 'facture')]] });
    await emettre('f1', '47.410');
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/doc/f1/regler');
    await expect.poll(() => fenetre(p).locator('h2').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Enregistrer un paiement/);
    expect(await hash(p)).toBe('#/doc/f1');
    expect(net(await fenetre(p).locator('[name=amount]').inputValue())).toBe('47,410');
    // Fermée sans rien noter : recharger la page ne la rouvre pas.
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await p.reload();
    await p.locator('#pay').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(400);
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    // Par le lien, de nouveau : on note, et la facture est payée.
    await p.evaluate(() => { location.hash = '#/doc/f1/regler'; });
    await expect.poll(() => fenetre(p).locator('h2').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Enregistrer un paiement/);
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => ((await objet('documents', 'f1'))?.contenu as Obj).payments?.length, { timeout: 15_000 }).toBe(1);
    // Déjà réglée : la même adresse ouvre la facture, sans fenêtre.
    await p.evaluate(() => { location.hash = '#/factures'; });
    await expect.poll(() => hash(p)).toBe('#/factures');
    await p.evaluate(() => { location.hash = '#/doc/f1/regler'; });
    await expect.poll(() => hash(p), { timeout: 10_000 }).toBe('#/doc/f1');
    await expect.poll(() => p.locator('#view').innerText().then(net)).toMatch(/Payée/);
    await p.waitForTimeout(400);
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('payée puis annulée par un avoir : « /rembourser » propose ce qu\'il y a à rendre', async () => {
    const { jeton } = await a.personne('skander-rembourser');
    const { ent, emettre, changer } = await a.entreprise(jeton, { societe: { name: 'SkanFact' }, objets: [['accounts', banque], ['clients', azur], ['documents', piece('f2', 'facture')]] });
    const numero = await emettre('f2', '47.410');
    await changer('documents', 'f2', { payments: [{ id: 'p-azur', date: jourDe(-3), amount: 47.41, method: 'virement', accountId: 'banque', reference: '', note: '' }] });
    const r = await a.api('POST', `/entreprises/${ent}/dossier-v10/emettre-avoir`, jeton, { document: enc(piece('a2', 'avoir', { creditOf: 'f2', creditOfNumber: numero, creditReason: 'Offre jamais choisie', stampFee: 1 })), client: azur, revision: null, rang: 9, netAPayer: '47.410' });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/doc/f2/rembourser');
    await expect.poll(() => fenetre(p).locator('h2').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Rembourser le client/);
    expect(net(await fenetre(p).locator('[name=amount]').inputValue())).toBe('47,410');
    expect(await hash(p)).toBe('#/doc/f2');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
