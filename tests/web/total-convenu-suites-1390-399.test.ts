// Ce qui suit un total convenu, un arrondi soldé, un contrat retouché (1.390.399 ; docs/facture-details.md). L'avoir d'une facture en
// euros la rend au centime ; on ne rend au client que ce qu'il a donné, et le compte retombe à zéro ; la clause tapée reste ; une
// proforma dit le timbre que la facture ajoutera ; un seul paiement pour deux factures solde le millime de chacune.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, enc, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.399 : après le total convenu', () => {
  const a = atelier('total-convenu-suites-1390-399');
  const lotfi: Obj = { id: 'c-lot', name: 'Lotfi', currency: 'DT', matricule: '1472583B/A/M/000' };
  const berlin: Obj = { id: 'c-ber', name: 'Studio Berlin', currency: 'EUR', country: 'Allemagne', matricule: 'DE123456789' };
  const caisse: Obj = { id: 'caisse', kind: 'caisse', name: 'Caisse', opening: 0, currency: 'DT' };
  const piece = (id: string, type: string, prix: number, plus: Obj = {}): Obj => ({ id, type, number: '', status: 'brouillon', date: jourDe(-2), dueDate: jourDe(28), clientId: 'c-lot', subject: 'Vidange', reference: '',
    lines: [{ label: 'Vidange', description: '', qty: 1, unit: '', unitPrice: prix, vatRate: 19 }], discountRate: 0, applyStamp: type === 'facture', withholdingRate: 0, currency: 'DT', exchangeRate: '',
    regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [], createdAt: Date.now(), ...plus });
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  const nombre = (x: unknown) => (x && typeof x === 'object' ? Number((x as Obj)['~n']) : x);
  const lu = async (p: Page, s: string) => net(await p.locator(s).innerText());
  const regles = (o: Obj | undefined) => ((o?.contenu.payments ?? []) as Obj[]).map((x) => [x.accountId === '@ecart' ? 'écart' : x.method, nombre(x.amount)]);

  it('un avoir neuf qui choisit une facture en euros à total convenu fait le même total qu\'elle', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, lire, emettre } = await a.entreprise(jeton, { objets: [['clients', berlin], ['documents', piece('f1', 'facture', 52990, { clientId: 'c-ber', currency: 'EUR', exchangeRate: 3.4, applyStamp: false, discountAmount: 2569.83, discountOn: 52990 })]] });
    const numero = await emettre('f1', '60000.00');
    const { p, photo, toast, erreurs } = await a.ouvrir(jeton, ent, '#/doc/new/avoir');
    // Sans choisir le client d'abord : l'avoir est encore en dinars quand il prend sa facture. Ses montants sont déjà ceux de la
    // facture : il dit les avoir repris, pas de les vérifier.
    await p.locator('[data-combo=creditOf] .combo-btn').click({ timeout: 15_000 });
    await p.locator('[data-combo=creditOf] .combo-it').filter({ hasText: numero }).first().click();
    await expect.poll(toast).toBe(`Les lignes de ${numero} sont reprises : retire ou baisse ce que cet avoir n'annule pas.`);
    await expect.poll(() => lu(p, '#totals .ed-net'), { timeout: 15_000 }).toMatch(/60 000,00 €/);
    await photo('avoir-en-euros');
    await p.locator('#save').click();
    const avoir = async () => (await lire()).find((x) => x.contenu?.type === 'avoir')?.contenu as Obj | undefined;
    await expect.poll(avoir, { timeout: 15_000 }).toBeTruthy();
    const x = await avoir();
    expect([x?.currency, nombre(x?.discountRate), nombre(x?.discountAmount), nombre(x?.discountOn)]).toEqual(['EUR', 0, 2569.83, 52990]);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('il a donné 86 pour 86,001 et rapporte tout : on lui rend 86, l\'arrondi se défait, son compte est à zéro', async () => {
    const { jeton } = await a.personne('mongi');
    const p1 = { id: 'p1', date: jourDe(-1), amount: 86, method: 'especes', accountId: 'caisse', reference: '', note: '' };
    const { ent, objet, changer, emettre } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi' }, objets: [['accounts', caisse], ['clients', lotfi], ['documents', piece('f1', 'facture', 71.429)]] });
    const numero = await emettre('f1', '86.001');
    await changer('documents', 'f1', { payments: [p1, { ...p1, id: 'e1', amount: 0.001, method: 'ecart', accountId: '@ecart', ecartDe: 'p1' }] });
    const r = await a.api('POST', `/entreprises/${ent}/dossier-v10/emettre-avoir`, jeton, { document: enc(piece('a1', 'avoir', 71.429, { applyStamp: true, stampFee: 1, creditOf: 'f1', creditOfNumber: numero, creditReason: 'Marchandise rendue' })), client: lotfi, revision: null, rang: 1, netAPayer: '86.001' });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);

    const { p, photo, aller, vue, erreurs } = await a.ouvrir(jeton, ent, '#/doc/f1');
    await p.locator('#pay-panel').waitFor({ timeout: 15_000 });
    expect(await lu(p, '#pay-panel')).toMatch(/REÇU 86,000.*TROP-PERÇU.* 86,000/i);
    expect(net(await p.locator('#rembourser').innerText())).toBe('Rembourser 86,000 DT au client…');
    await p.locator('#rembourser').click();
    await fenetre(p).locator('[name=amount]').waitFor({ timeout: 15_000 });
    expect(await fenetre(p).locator('[name=amount]').inputValue()).toBe('86,000');
    await photo('rendre');
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => regles(await objet('documents', 'f1')), { timeout: 15_000 }).toEqual([['especes', 86], ['écart', 0.001], ['especes', -86], ['écart', -0.001]]);
    await expect.poll(() => lu(p, '#pay-panel')).toContain('l\'arrondi soldé est défait');
    expect(await p.locator('#rembourser').count()).toBe(0);
    expect(await lu(p, '#pay-panel')).not.toMatch(/Trop-perçu/i);
    await photo('rendu');
    // Le livre du serveur : la facture, l'avoir, les deux règlements et les deux arrondis laissent le client à zéro.
    const livre = async () => (await a.admin.query(`select coalesce(sum(l.debit - l.credit), 0)::text s, count(*)::int n from compta.ligne l join compta.ecriture e on e.id = l.ecriture where e.entreprise = $1 and l.compte like '411%'`, [ent])).rows[0] as { s: string; n: number };
    expect(await livre()).toEqual({ s: '0', n: 6 });
    await aller('#/client/c-lot');
    await expect.poll(vue, { timeout: 15_000 }).toContain('ne te doit rien');

    // Le remboursement retiré emporte son arrondi : les 86 redeviennent à rendre.
    await aller('#/doc/f1');
    await p.locator('#pay-panel tbody tr').filter({ hasText: 'rendu au client' }).locator('[data-rowmenu]').click({ timeout: 15_000 });
    await p.getByRole('menuitem', { name: /^Supprimer ce remboursement/ }).click();
    expect(net(await fenetre(p).innerText())).toContain('86,000 DT redeviendront à rendre au client.');
    await fenetre(p).locator('.btn-primary, .btn-danger').last().click();
    await expect.poll(async () => regles(await objet('documents', 'f1')), { timeout: 15_000 }).toEqual([['especes', 86], ['écart', 0.001]]);
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('la clause de paiement qu\'on corrige reste corrigée, après une ligne changée et une page rouverte ; « Revenir aux textes proposés » la rend', async () => {
    const { jeton } = await a.personne('youssef');
    const contrat = piece('k1', 'contrat', 300, { number: 'CTR-2026-001', lines: [{ label: 'Maintenance', description: '', qty: 12, unit: 'mois', unitPrice: 300, vatRate: 19 }] });
    const { ent, objet } = await a.entreprise(jeton, { objets: [['clients', lotfi], ['documents', contrat]] });
    const { p, photo, erreurs } = await a.ouvrir(jeton, ent, '#/doc/k1');
    const clause = p.locator('#f-clauses textarea[name=paiement]');
    await clause.waitFor({ timeout: 15_000 });
    const proposee = await clause.inputValue(), annuelle = proposee.replace('mensuellement', 'annuellement');
    expect(annuelle).not.toBe(proposee);
    await clause.fill(annuelle);
    // Elle sort de la case et change un prix : l'aperçu se redessine, la case ne repart pas.
    await p.locator('#lines input[data-k=unitPrice]').first().fill('310');
    await expect.poll(async () => net(await p.frameLocator('#preview').locator('body').innerText()), { timeout: 15_000 }).toMatch(/310,000[\s\S]*facturées annuellement/);
    expect(await clause.inputValue()).toBe(annuelle);
    await clause.scrollIntoViewIfNeeded();
    await photo('clause-corrigee');
    await p.locator('#save').click();
    await expect.poll(async () => (await objet('documents', 'k1'))?.contenu.clauses?.paiement, { timeout: 15_000 }).toBe(annuelle);
    await p.reload();
    await clause.waitFor({ timeout: 15_000 });
    expect(await clause.inputValue()).toBe(annuelle);
    await p.locator('#reset-clauses').click();
    await fenetre(p).locator('.btn-primary').click();
    await expect.poll(() => clause.inputValue()).toBe(proposee);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('sur une proforma sans timbre, « Total voulu » dit ce que la facture fera ; avec le timbre, il n\'y a rien à dire', async () => {
    const { jeton } = await a.personne('mongi');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi' }, objets: [['clients', lotfi], ['documents', piece('p1', 'proforma', 530)], ['documents', piece('p2', 'proforma', 530, { applyStamp: true })]] });
    const demander = async (cle: string) => {
      const x = await a.ouvrir(jeton, ent, `#/doc/${cle}`);
      await x.p.locator('#ed-voulu').click({ timeout: 15_000 });
      await fenetre(x.p).locator('[name=total]').fill('600');
      return x;
    };
    const sans = await demander('p1');
    expect(await lu(sans.p, '#tv-dit')).toBe('Une remise de 25,798 DT, soit 4,8675 % La proforma fera 600,000 DT. Sur la facture, ton client paiera 601,000 DT, avec le timbre (1,000 DT).');
    await sans.photo('proforma');
    const avec = await demander('p2');
    expect(await lu(avec.p, '#tv-dit')).toBe('Une remise de 26,639 DT, soit 5,0262 % La proforma fera 600,000 DT, timbre compris.');
    expect([...sans.erreurs, ...avec.erreurs]).toEqual([]);
  }, 120_000);

  it('un paiement de 86 pour une facture entière et une autre restée due d\'un millime : chacune a le sien, les deux sont payées', async () => {
    const { jeton } = await a.personne('mongi');
    const { ent, objet, changer, emettre } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi' }, objets: [['accounts', caisse], ['clients', lotfi],
      ['documents', piece('f1', 'facture', 71.429, { date: jourDe(-40), dueDate: jourDe(-20) })], ['documents', piece('f2', 'facture', 71.429, { date: jourDe(-30), dueDate: jourDe(-10) })]] });
    await emettre('f1', '86.001'); await emettre('f2', '86.001');
    await changer('documents', 'f2', { payments: [{ id: 'q1', date: jourDe(-5), amount: 86, method: 'especes', accountId: 'caisse', reference: '', note: '' }] });
    const { p, photo, toast, erreurs } = await a.ouvrir(jeton, ent, '#/client/c-lot');
    await p.locator('#view .cf-tete [data-rowmenu]').click({ timeout: 15_000 });
    await p.getByRole('menuitem', { name: /^Un paiement pour plusieurs factures…/ }).click();
    const f = fenetre(p), part = async (id: string) => net(await f.locator(`#ee-l tr[data-id="${id}"] [data-part]`).innerText());
    await f.locator('#ee [name=amount]').waitFor({ timeout: 15_000 });
    await f.locator('[name=amount]').fill('86');
    expect(net(await f.locator('#ee-ecart').innerText())).toMatch(/^Solder les 0,002 DT qui restent/);
    expect([await part('f1'), await part('f2')]).toEqual(['86,000 DT et 0,001 DT d\'arrondi', '0,001 DT d\'arrondi']);
    expect(net(await f.locator('#ok').innerText())).toBe('Enregistrer sur 2 factures · toutes soldées');
    await photo('deux-factures');
    await f.locator('#ok').click();
    await expect.poll(async () => regles(await objet('documents', 'f1')), { timeout: 15_000 }).toEqual([['especes', 86], ['écart', 0.001]]);
    await expect.poll(async () => regles(await objet('documents', 'f2')), { timeout: 15_000 }).toEqual([['especes', 86], ['écart', 0.001]]);
    expect(((await objet('documents', 'f2'))?.contenu.payments as Obj[])[1]).toMatchObject({ ecartDe: 'q1', date: jourDe(0) });
    expect(await toast()).toBe('Paiement de 86,000 DT enregistré sur 2 factures · toutes soldées');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
