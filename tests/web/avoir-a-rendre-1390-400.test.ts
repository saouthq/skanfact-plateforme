// Payée, puis annulée par son avoir (1.390.400 ; docs/facture-details.md) : la facture disait « plus rien n'est dû » alors que le
// client attendait son argent, et sa propre page lui annonçait un « Reste à payer −86,001 DT ». L'avoir neuf qui prend sa facture
// demandait toujours « Pour qui ? ».

import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { atelier, enc, jourDe, net, PHOTOS, type Obj } from './atelier-ventes.ts';

describe('1.390.400 : l\'argent à rendre après un avoir', () => {
  const a = atelier('avoir-a-rendre-1390-400');
  const lotfi: Obj = { id: 'c-lot', name: 'Lotfi', currency: 'DT', matricule: '1472583B/A/M/000' };
  const salma: Obj = { id: 'c-sal', name: 'Salma', currency: 'DT', matricule: '1472583C/A/M/000' };
  const caisse: Obj = { id: 'caisse', kind: 'caisse', name: 'Caisse', opening: 0, currency: 'DT' };
  const piece = (id: string, type: string, prix: number, plus: Obj = {}): Obj => ({ id, type, number: '', status: 'brouillon', date: jourDe(-2), dueDate: jourDe(28), clientId: 'c-lot', subject: 'Vidange', reference: '',
    lines: [{ label: 'Vidange', description: '', qty: 1, unit: '', unitPrice: prix, vatRate: 19 }], discountRate: 0, applyStamp: type === 'facture', withholdingRate: 0, currency: 'DT', exchangeRate: '',
    regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [], createdAt: Date.now(), ...plus });

  it('la facture dit l\'argent à rendre avant « plus rien n\'est dû », et la page du client dit son argent, pas l\'arrondi', async () => {
    const { jeton } = await a.personne('mongi');
    const p1 = { id: 'p1', date: jourDe(-1), amount: 86, method: 'especes', accountId: 'caisse', reference: '', note: '' };
    const { ent, changer, emettre } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi' }, objets: [['accounts', caisse], ['clients', lotfi],
      ['documents', piece('f1', 'facture', 71.429)], ['documents', piece('f2', 'facture', 100, { applyStamp: false })]] });
    const n1 = await emettre('f1', '86.001'), n2 = await emettre('f2', '119.000');
    await changer('documents', 'f1', { payments: [p1, { ...p1, id: 'e1', amount: 0.001, method: 'ecart', accountId: '@ecart', ecartDe: 'p1' }] });
    const crediter = async (cle: string, de: string, numero: string, prix: number, plus: Obj, total: string) => {
      const r = await a.api('POST', `/entreprises/${ent}/dossier-v10/emettre-avoir`, jeton, { document: enc(piece(cle, 'avoir', prix, { creditOf: de, creditOfNumber: numero, creditReason: 'Marchandise rendue', ...plus })), client: lotfi, revision: null, rang: 9, netAPayer: total });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    };
    await crediter('a1', 'f1', n1, 71.429, { applyStamp: true, stampFee: 1 }, '86.001');

    const { p, photo, aller, erreurs } = await a.ouvrir(jeton, ent, '#/doc/f1');
    const geste = async () => net(await p.locator('#ed-geste').innerText()), frise = async () => net(await p.locator('#ed-frise').innerText());
    await expect.poll(geste, { timeout: 15_000 }).toMatch(/Annulée par AV\S+ après son paiement : 86,000 DT à rendre au client/);
    expect(await geste()).not.toContain('plus rien n\'est dû');
    expect(await frise()).toMatch(/Annulée par AV\S+ · 86,000 DT à rendre/);
    await photo('facture-payee-annulee');

    // La page du client : son argent, et ce qu'il doit sur l'autre facture, sans que l'un cache l'autre.
    const lien = await a.api('POST', `/entreprises/${ent}/espace/liens`, jeton, { client: 'c-lot' });
    expect(lien.statut, JSON.stringify(lien.corps)).toBe(201);
    const q = await p.context().newPage();
    await q.goto(new URL(String((lien.corps as Obj).adresse), p.url()).href);
    const page = async () => net(await q.locator('body').innerText());
    await expect.poll(page, { timeout: 15_000 }).toMatch(/Vous devez 119,000 DT/i);
    expect(await page()).toContain('86,000 DT à votre crédit');
    await q.locator('tr').filter({ hasText: n1 }).filter({ hasNotText: 'Avoir AV' }).getByRole('button').click();
    await expect.poll(async () => net(await q.locator('.reste-carte').innerText())).toMatch(/À vous rendre 86,000 DT Garage Mongi vous le rend, ou le déduit d'une prochaine facture\./i);
    expect(await q.locator('.reste-carte').innerText()).not.toMatch(/[-−]/);
    await q.screenshot({ path: path.join(PHOTOS, 'avoir-a-rendre-1390-400-page-du-client.png'), fullPage: true });

    // Jamais payée, annulée par son avoir : là, plus rien n'est dû.
    await crediter('a2', 'f2', n2, 100, { applyStamp: false }, '119.000');
    await aller('#/doc/f2');
    await p.reload();
    await expect.poll(geste, { timeout: 15_000 }).toMatch(/Annulée par AV\S+ : plus rien n'est dû\./);
    expect(await frise()).not.toContain('à rendre');
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('un avoir neuf qui prend sa facture prend son client : sa carte s\'affiche, et la liste ne propose plus que ses factures', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, emettre } = await a.entreprise(jeton, { objets: [['clients', lotfi], ['clients', salma], ['documents', piece('f1', 'facture', 100)], ['documents', piece('f2', 'facture', 200, { clientId: 'c-sal' })]] });
    const n1 = await emettre('f1', '120.000'), n2 = await emettre('f2', '239.000');
    const { p, photo, erreurs } = await a.ouvrir(jeton, ent, '#/doc/new/avoir');
    await p.locator('#ed-pourqui').waitFor({ timeout: 15_000 });
    await p.locator('[data-combo=creditOf] .combo-btn').click();
    await p.locator('[data-combo=creditOf] .combo-it').filter({ hasText: n1 }).first().click();
    await expect.poll(async () => net(await p.locator('#ed-client').innerText()), { timeout: 10_000 }).toContain('Lotfi');
    expect(await p.locator('#ed-pourqui').isVisible()).toBe(false);
    await p.locator('[data-combo=creditOf] .combo-btn').click();
    const proposees = async () => (await p.locator('[data-combo=creditOf] .combo-it').allInnerTexts()).map(net).join(' | ');
    await expect.poll(proposees).toContain(n1);
    expect(await proposees()).not.toContain(n2);
    await photo('avoir-son-client');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
