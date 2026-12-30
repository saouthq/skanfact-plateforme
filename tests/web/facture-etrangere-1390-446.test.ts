// (1.390.446, l'essai d'un importateur, 26/12/2026) La facture d'un fournisseur de Chine, lue par l'IA, jusqu'à l'enregistrement, à la souris :
//   - en dollars et sans TVA écrite, rien ne demande un taux ; l'acompte déjà versé se dit et se confirme d'un clic ;
//   - la référence du fournisseur retrouve l'article, même sous un autre nom ; les autres se créent d'un clic avec elle pour code ; le fret reste
//     en charge ;
//   - (1.390.504) une facture en yuans entre en yuans, et n'attend que son cours ; une monnaie que SkanFact ne tient pas se dit avant d'entrer en dinars,
//     au téléphone aussi ; choisir le dollar ne l'éteint pas, ses prix sont encore dans l'autre.
// L'IA est jouée : aucun appel réel ne part. Les règles se prouvent sans écran dans tests/achats/facture-etrangere-1390-446.test.ts.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import type { AppelIA, ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

type L = [string | null, string, string, string, string];
const facture = (lignes: L[], o: Partial<ReponseIA> = {}): ReponseIA => ({
  estUneFacture: true, vu: 'une facture', nature: 'facture', fournisseur: 'Ningbo Sunrise Trading', matricules: [], numero: 'NB-26118', date: '2026-12-10', echeance: null, objet: null, refFacture: null, devise: 'USD', prixLignes: '',
  lignes: lignes.map(([reference, designation, quantite, prixUnitaire, montant]) => ({ reference, designation, quantite, prixUnitaire, montant, tauxTva: null, remise: null })),
  totalHT: null, totalTVA: null, tvas: [], remiseTotale: null, timbre: null, fodec: null, retenue: null, totalTTC: null, netAPayer: null, ou: [], doutes: [], ...o,
});
// 1 250 + 340 + 500 + 640 de marchandise et 300 de fret : 3 030 dollars, dont 909 versés à la commande.
const CHINE = facture([['PL-1001', 'PULLEY 80MM', '100', '12.50', '1250.00'], ['BT-22', 'Courroie', '40', '8.50', '340.00'], ['LED-1001', 'Ampoule LED', '100', '5.00', '500.00'],
  ['LED-1002', 'Ampoule LED', '100', '6.40', '640.00'], [null, 'OCEAN FREIGHT', '1', '300.00', '300.00']], { totalTTC: '3030.00', netAPayer: '2121.00' });
const YUANS = facture([['PL-1001', 'PULLEY 80MM', '100', '90.00', '9000.00']], { devise: 'CNY', totalTTC: '9000.00', netAPayer: '9000.00' });

describe('la facture d\'un fournisseur étranger, lue par l\'IA', () => {
  let reponse = CHINE;
  let retenir: Promise<void> | null = null;
  const ia: AppelIA = async () => { if (retenir) await retenir; return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reponse) }] }; };
  const a = atelier('facture-etrangere', null, { ia });

  const objets: [string, Obj][] = [['suppliers', { id: 'cn', name: 'Ningbo Sunrise Trading', country: 'Chine' }],
    ['catalog', { id: 'poulie', code: 'PL-1001', label: 'Poulie de 80', tracked: true, unitPrice: 60, unitCost: 0, vatRate: 19 }]];
  async function lire(p: Page) {
    await p.locator('#photo').waitFor({ timeout: 15_000 });
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#photo').click()]);
    await choix.setFiles({ name: 'NB-26118.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
    await p.locator('#modal-root .modal').getByRole('button', { name: 'Lire avec l\'IA' }).click();
  }
  const ligneLue = (p: Page, nom: string) => p.locator('#ac-lecture .ac-lec-l').filter({ has: p.locator('.n', { hasText: nom }) });
  const comprise = (p: Page) => p.locator('#ac-lecture').getByText('Ce que SkanFact a compris').waitFor({ timeout: 30_000 });

  it('en dollars : aucun taux à trancher, l\'acompte se confirme, l\'article connu se retrouve, les autres se créent avec leur référence', async () => {
    const { jeton } = await a.personne('hedi');
    const e = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets });
    const { p, erreurs, photo } = await a.ouvrir(jeton, e.ent, '#/achat/new');
    let ouvrir = () => {};
    retenir = new Promise((ok) => { ouvrir = ok; });
    reponse = CHINE;
    await lire(p);
    // Un PDF de cent lignes prend une à deux minutes : la page le dit au lieu de promettre « quelques secondes ».
    await expect.poll(async () => net(await p.locator('.ac-lec-etapes').innerText()), { timeout: 15_000 }).toContain('jusqu\'à deux minutes pour cent lignes');
    ouvrir(); retenir = null;
    await comprise(p);
    // Le cours du dollar, et l'acompte : rien d'autre à vérifier sur ces cinq lignes sans TVA.
    expect(net(await p.locator('.ed-tete .ed-pill').innerText())).toBe('2 cases à vérifier');
    expect(net(await ligneLue(p, 'Net à payer').innerText())).toMatch(/^! Net à payer La pièce demande 2 121,00 \$ sur un total de 3 030,00 \$ : les 909,00 \$ de moins sont sans doute un acompte déjà versé\./);
    expect(await ligneLue(p, 'Net à payer').getAttribute('class')).toContain('douteux');
    expect(net(await ligneLue(p, 'Total').innerText())).toMatch(/^Total recalculé 3 030,00 = total de la pièce, au centime/);
    expect(net(await ligneLue(p, 'TVA').first().innerText())).toMatch(/^TVA 0 % sur toutes les lignes/);
    expect(net(await ligneLue(p, 'PL-1001').innerText())).toMatch(/^PL-1001 PULLEY 80MM 100 × 12,50 = 1 250,00 · TVA 0 % lue · en stock, ton article « Poulie de 80 »$/);
    // Une marchandise encore inconnue le dit, au lieu de se dire « en charge » ; le fret, lui, l'est bien.
    expect(net(await ligneLue(p, 'BT-22').innerText())).toMatch(/lue · pas encore dans tes articles$/);
    expect(net(await ligneLue(p, 'OCEAN FREIGHT').innerText())).toMatch(/lue · en charge$/);
    expect(net(await p.locator('#ac-lecture').innerText())).not.toMatch(/TVA à trancher|proposé|TTC sur la pièce/);
    await photo('1-comprise');
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    expect(await p.locator('[name=currency]').first().inputValue()).toBe('USD');
    expect(await p.locator('#b-lines input[data-k=label]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual(['Poulie de 80', 'BT-22 Courroie', 'LED-1001 Ampoule LED', 'LED-1002 Ampoule LED', 'OCEAN FREIGHT']);
    // L'acompte : une ligne à confirmer, qui s'éteint d'un clic. Le fret ne se propose pas comme article.
    const avant = p.locator('#ac-avant');
    expect(net(await avant.innerText())).toContain('909,00 $ déjà versés, sans doute un acompte C\'est bien un acompte');
    await photo('2-remplie');
    await avant.getByRole('button', { name: 'C\'est bien un acompte' }).click();
    await expect.poll(async () => net(await avant.innerText())).not.toContain('acompte');
    expect(net(await p.locator('#b-sans-article').innerText())).toMatch(/^3 lignes/);
    await p.locator('[data-creer-tout]').first().click();
    await expect.poll(() => p.locator('#b-lines input[data-k=label]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual(['Poulie de 80', 'Courroie', 'Ampoule LED LED-1001', 'Ampoule LED LED-1002', 'OCEAN FREIGHT']);
    // Deux articles du même nom prennent leur référence dans leur nom (1.390.486) : dessous, rien à redire.
    await expect.poll(() => p.locator('#b-lines [data-stk]').evaluateAll((l) => l.map((x) => String(x.textContent)))).toEqual(['en stock : 0 → 100', 'en stock : 0 → 40', 'en stock : 0 → 100', 'en stock : 0 → 100', '']);
    const cours = p.locator('[name=exchangeRate]').first();
    await cours.fill('3,1'); await cours.press('Tab');
    await expect.poll(async () => net(await p.locator('#ac-lu-ia').innerText())).toBe('Lue par l\'IA, et tout a été vérifié Les cases douteuses ont été tranchées ; les totaux tombent juste au centime ; ce que la pièce ne demande plus se déduit dans ses règlements.');
    await photo('3-articles');
    await p.locator('#save').click();
    await expect.poll(async () => (await e.lire()).filter((x) => x.collection === 'purchases').length, { timeout: 20_000 }).toBe(1);
    const tout = await e.lire(), achat = tout.find((x) => x.collection === 'purchases')?.contenu as Obj, cat = tout.filter((x) => x.collection === 'catalog').map((x) => x.contenu as Obj);
    const de = (id: string) => cat.find((c) => c.id === id);
    expect((achat.lines as Obj[]).map((l) => [de(l.itemId)?.code ?? null, l.destination, l.ref ?? null])).toEqual([['PL-1001', 'stock', null], ['BT-22', 'stock', null], ['LED-1001', 'stock', null], ['LED-1002', 'stock', null], [null, 'charge', null]]);
    expect(cat.filter((c) => c.code.startsWith('LED')).map((c) => [c.label, c.code])).toEqual([['Ampoule LED LED-1001', 'LED-1001'], ['Ampoule LED LED-1002', 'LED-1002']]);
    expect([achat.currency, achat.supplierId, (achat.lines as Obj[]).map((l) => Number(l.vatRate))]).toEqual(['USD', 'cn', [0, 0, 0, 0, 0]]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('deux articles du catalogue portent déjà le même nom : sous leur ligne, la référence les distingue', async () => {
    const { jeton } = await a.personne('hedi');
    const led = (id: string, code: string): [string, Obj] => ['catalog', { id, code, label: 'Ampoule LED', tracked: true, unitPrice: 9, unitCost: 5, vatRate: 19 }];
    const e = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets: [...objets, led('l1', 'LED-1001'), led('l2', 'LED-1002'), ['purchases', { id: 'deux', kind: 'facture', supplierId: 'cn', number: 'NB-7', date: jourDe(-2), dueDate: jourDe(28), currency: 'USD', exchangeRate: 3.1, subject: '', payments: [], fees: 0,
      lines: [['l1', 'Ampoule LED', 100], ['l2', 'Ampoule LED', 60], ['poulie', 'Poulie de 80', 10]].map(([itemId, label, qty]) => ({ itemId, label, qty, unit: '', unitPrice: 5, vatRate: 0, destination: 'stock', deductible: true })) }]] });
    const { p, erreurs } = await a.ouvrir(jeton, e.ent, '#/achat/deux/modifier');
    await expect.poll(async () => (await p.locator('#b-lines [data-stk]').evaluateAll((l) => l.map((x) => String(x.textContent)))).map((x) => x.split(' · ').length > 1 ? x.split(' · ')[0] : '')).toEqual(['LED-1001', 'LED-1002', '']);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('dans une monnaie inconnue, au téléphone : elle se dit avant d\'entrer en dinars, et seule la personne dit que ses prix sont convertis', async () => {
    const { jeton } = await a.personne('hedi');
    const e = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets });
    const { p, erreurs, photo } = await a.ouvrir(jeton, e.ent, '#/achat/new', { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
    reponse = { ...YUANS, devise: 'autre' };
    await lire(p); await comprise(p);
    const devise = ligneLue(p, 'Devise');
    expect(net(await devise.innerText())).toMatch(/^! Devise La pièce est dans une monnaie que SkanFact ne tient pas : demande-la en dollars ou en euros, ou convertis ses prix/);
    expect(await devise.getAttribute('class')).toContain('douteux');
    await devise.scrollIntoViewIfNeeded(); await photo('4-inconnue-tel');
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#ac-lu-ia').innerText())).toMatch(/^Lue par l'IA : 1 case à vérifier La pièce est dans une monnaie que SkanFact ne tient pas/);
    expect(await p.locator('#ac-avant [data-lu=monnaie]').innerText()).toBe('Ses prix sont convertis');
    await p.evaluate(() => { const s = document.querySelector('[name=currency]') as HTMLSelectElement; s.value = 'USD'; for (const t of ['input', 'change']) s.dispatchEvent(new Event(t, { bubbles: true })); });
    await expect.poll(() => p.locator('[name=exchangeRate]').first().count()).toBe(1);
    await p.locator('[name=exchangeRate]').first().fill('3,1'); await p.locator('[name=exchangeRate]').first().press('Tab');
    // Le dollar choisi ne convertit rien : 9 000 francs CFA s'enregistreraient en dollars.
    await expect.poll(async () => net(await p.locator('#ac-lu-ia').innerText())).toMatch(/^Lue par l'IA : 1 case à vérifier La pièce est dans une monnaie que SkanFact ne tient pas/);
    await p.locator('#ac-avant [data-lu=monnaie]').click();
    await expect.poll(async () => net(await p.locator('#ac-lu-ia').innerText())).toMatch(/^Lue par l'IA, et tout a été vérifié .* net à payer compris\.$/);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('(1.390.504) en yuans : l\'achat prend sa monnaie, n\'attend que son cours, et se compte en dinars', async () => {
    const { jeton } = await a.personne('hedi');
    const e = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets });
    const { p, erreurs, photo, toast } = await a.ouvrir(jeton, e.ent, '#/achat/new');
    reponse = YUANS;
    await lire(p); await comprise(p);
    expect(net(await ligneLue(p, 'Devise').innerText())).toMatch(/^! Devise la facture est en yuans chinois \(CNY\) le taux de change se saisit sur la pièce, avant de l'enregistrer$/);
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#ac-lu-ia').innerText())).toMatch(/^Lue par l'IA : 1 case à vérifier Le taux de change est à saisir\./);
    expect(await p.locator('select[name=currency]').inputValue()).toBe('CNY');
    expect(net(await p.locator('#b-rate-field').innerText())).toMatch(/^· 1 CNY = DT/);
    // Sans son cours, rien ne s'enregistre ; avec lui, le total se lit dans les deux monnaies.
    await p.locator('#save').click();
    await expect.poll(async () => net(await toast())).toMatch(/taux de change/i);
    await p.locator('[name=exchangeRate]').first().fill('0,4634'); await p.locator('[name=exchangeRate]').first().press('Tab');
    await expect.poll(async () => net(await p.locator('#ac-lu-ia').innerText())).toMatch(/^Lue par l'IA.* les totaux tombent juste au centime, net à payer compris\.$/);
    await photo('5-yuans');
    await p.locator('#save').click();
    await expect.poll(async () => (await e.lire()).filter((x) => x.collection === 'purchases').length, { timeout: 20_000 }).toBe(1);
    const achat = (await e.lire()).find((x) => x.collection === 'purchases')?.contenu as Obj;
    expect([achat.currency, Number((achat.exchangeRate as { '~n': string })['~n'] ?? achat.exchangeRate)]).toEqual(['CNY', 0.4634]);
    const base = (await a.admin.query('select devise, net_a_payer::text net, cours::text cours from achats.piece where entreprise = $1', [e.ent])).rows;
    expect(base).toEqual([{ devise: 'CNY', net: '900000', cours: '463400' }]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un fournisseur qu\'on ne connaît pas encore reste à choisir : la liste ne le coche pas parce que la pièce est en dollars', async () => {
    const { jeton } = await a.personne('hedi');
    const e = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets });
    const { p, erreurs } = await a.ouvrir(jeton, e.ent, '#/achat/new');
    reponse = { ...CHINE, fournisseur: 'Shenzhen Lumiere Export' };
    await lire(p); await comprise(p);
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    const dit = p.locator('#ac-avant li').filter({ hasText: 'Le fournisseur est à choisir' });
    await expect.poll(() => dit.count()).toBe(1);
    expect(await dit.getAttribute('class')).toBe('alerte');
    expect(erreurs).toEqual([]);
  }, 180_000);
});
