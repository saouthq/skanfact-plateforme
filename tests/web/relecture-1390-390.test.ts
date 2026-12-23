// Ce que la relecture du lot des ventes a trouvé (1.390.390), lu à l'écran : un avoir fournisseur suit la retenue de sa facture ;
// le coût en dinars d'un article s'en va avec lui ; le seuil par mois se compte sur les mois terminés ; la page des
// immobilisations dit la part déjà comptée ; la retenue d'un achat en euros ne se convertit qu'une fois. Chaque montant
// attendu est compté à la main (docs/facture-details.md).

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.390 : la relecture', () => {
  const a = atelier('relecture-1390-390');
  const ligne = (label: string, prix: number, plus: Obj = {}): Obj => ({ label, description: '', qty: 1, unit: '', unitPrice: prix, vatRate: 19, ...plus });
  const achat = (id: string, plus: Obj): Obj => ({ id, kind: 'facture', supplierId: 's1', number: id.toUpperCase(), date: jourDe(-40), dueDate: jourDe(-10), subject: 'Papier', category: '', notes: '', fees: 0, withholdingRate: 1,
    currency: 'DT', exchangeRate: 1, tvaRecuperable: true, payments: [], attachments: [], createdAt: 1, lines: [ligne('Papier', 5000, { destination: 'charge', deductible: true })], ...plus });
  const fournisseur: Obj = { id: 's1', name: 'Papeterie du Lac', withholdingRate: 1 };

  it('un avoir fournisseur suit la retenue de sa facture, créé depuis elle ou rattaché après coup', async () => {
    const { jeton } = await a.personne('achats');
    const e = await a.entreprise(jeton, { regles: { 'retenue.seuil': '1000000' }, objets: [['suppliers', fournisseur], ['purchases', achat('b1', {})]] });
    const { p, photo, erreurs, aller } = await a.ouvrir(jeton, e.ent, '#/achat/new/s1/avoir/b1');
    const prix = p.locator('#b-lines input[data-k=unitPrice]').first(), retenue = () => p.locator('#ac-rs-fiche').innerText().then(net);
    await prix.waitFor({ timeout: 15_000 });
    // 500,000 HT, 595,000 TTC : sous les 1 000 DT, mais la facture (5 950,000) a retenu 1 % ; l'avoir en rend 5,950.
    await prix.fill('500');
    await p.locator('#b-head input[name=number]').fill('AV-1');
    expect(await retenue()).not.toMatch(/sous/);
    await photo('avoir');
    await p.locator('#save').click();
    const chiffres = async (num: string) => p.evaluate((x) => {
      const w = window as unknown as { SkanCore: Obj; __data: Obj }, C = w.SkanCore, d = w.__data, av = d.purchases.find((y: Obj) => y.number === x), f = d.purchases.find((y: Obj) => y.id === 'b1');
      return av ? [av.seuilRetenue ?? null, C.purchaseTotals(av, d.company).withholding, C.purchaseTotals(av, d.company).netToPay, C.purchaseBalance(f, d.company, d).remaining, C.retenueAOperer(f, d.company, d)] : [];
    }, num);
    await expect.poll(() => chiffres('AV-1')).toEqual([null, 5.95, 589.05, 5301.45, 53.55]);
    await expect.poll(async () => (await e.lire()).filter((o) => o.collection === 'purchases').length, { timeout: 15_000 }).toBe(2);

    // Un avoir libre prend le seuil du jour ; rattaché à la facture, il la suit.
    await aller('#/achat/new/s1/avoir');
    await prix.waitFor({ timeout: 15_000 });
    await p.locator('#b-lines input[data-k=label]').first().fill('Retour papier');
    await prix.fill('200');
    await expect.poll(retenue).toMatch(/sous 1 000,000 DT TTC : aucune/);
    await p.locator('[data-combo=achatLie] .combo-btn').click();
    await p.locator('.combo-pop:not([hidden]) .combo-it', { hasText: 'B1' }).click();
    await expect.poll(retenue).not.toMatch(/sous/);
    await p.locator('#b-head input[name=number]').fill('AV-2');
    await p.locator('#save').click();
    // 200 × 1,19 × 1 % = 2,380.
    await expect.poll(async () => (await chiffres('AV-2')).slice(0, 2)).toEqual([null, 2.38]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un article choisi à la place d\'un autre apporte son coût : celui d\'avant, en dinars, ne reste pas', async () => {
    const { jeton } = await a.personne('youssef');
    const e = await a.entreprise(jeton, { objets: [['clients', { id: 'c1', name: 'Olive & Co', city: 'Tunis' }],
      ['catalog', { id: 'a-site', label: 'Site complet', unit: '', unitPrice: 3000, unitCost: 1900, vatRate: 19 }], ['catalog', { id: 'a-logo', label: 'Logo', unit: '', unitPrice: 300, unitCost: 200, vatRate: 19 }],
      ['documents', { id: 'd1', type: 'devis', number: 'DEV-2026-001', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c1', subject: 'Site', lines: [], discountRate: 0, applyStamp: false, withholdingRate: 0,
        currency: 'EUR', exchangeRate: 3.4, regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [] }]] });
    const { p, photo, erreurs } = await a.ouvrir(jeton, e.ent, '#/doc/d1');
    await p.locator('#ed-ajout').press('Enter', { timeout: 20_000 });
    const nom = p.locator('#lines input[data-k=label]').first(), prendre = async (mot: string) => { await nom.fill(''); await nom.pressSequentially(mot); await p.locator('.sugg-pop:not([hidden]) .sugg-it').first().click(); };
    await prendre('site');
    await p.locator('[data-etq=devise]').click();
    await p.locator('.ed-pop [data-cur]', { hasText: 'Dinar' }).first().click();
    await prendre('logo');
    // 300,000 − 200,000 = 100,000, soit 33,3 % ; avec le coût du site, « tu vends à perte ».
    await expect.poll(() => p.locator('#lines [data-marge="0"]').innerText().then(net)).toBe('marge 33 %');
    expect(net(await p.locator('#view').innerText())).not.toMatch(/à perte/);
    await photo('cout');
    await p.locator('#save').click();
    await expect.poll(async () => { const l = ((await e.objet('documents', 'd1'))?.contenu as Obj).lines[0] ?? {}; return [l.itemId, l.coutBase ?? null, Number(l.unitCost)]; }, { timeout: 15_000 }).toEqual(['a-logo', null, 200]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('le seuil par mois se compte sur les mois terminés, et la dotation dit sa part courue', async () => {
    const { jeton } = await a.personne('nejla');
    const an = jourDe(0).slice(0, 4);
    const loyer = (m: string) => achat(`l${m}`, { number: `L-${m}`, date: `${an}-${m}-05`, dueDate: `${an}-${m}-05`, withholdingRate: 0, subject: 'Loyer', category: 'Loyer et charges locatives', lines: [ligne('Loyer', 1000, { vatRate: 0, destination: 'charge', deductible: true })] });
    const e = await a.entreprise(jeton, { objets: [['clients', { id: 'c1', name: 'Olive & Co', city: 'Tunis' }], ['suppliers', fournisseur], ['purchases', loyer('01')], ['purchases', loyer('02')], ['purchases', loyer('03')],
      ['assets', { id: 'im1', label: 'Ordinateur', amount: 4200, date: `${an}-04-02`, years: 3, method: 'lineaire', createdAt: 1 }],
      ['documents', { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: `${an}-01-15`, dueDate: `${an}-02-14`, clientId: 'c1', subject: 'Site', lines: [ligne('Site', 9000)], discountRate: 0, applyStamp: true, withholdingRate: 0,
        currency: 'DT', exchangeRate: '', payments: [], regimeTva: 'reel', calcul: 2 }]] });
    await e.emettre('f1', '10711.000');
    const seuilAu = async (jour: string) => {
      const o = await a.ouvrir(jeton, e.ent, '#/marges', { avant: (q) => q.clock.setFixedTime(new Date(`${an}-${jour}T09:00:00Z`)) });
      await o.p.locator('#mg-tabs [data-tab=seuil]').click({ timeout: 20_000 });
      await o.p.locator('.mg-point').waitFor({ timeout: 15_000 });
      return o;
    };
    // Un loyer de 1 000 par mois : c'est ce qu'il faut vendre par mois, le 1er février (un mois terminé) comme le 6 avril (trois).
    const fev = await seuilAu('02-01');
    expect(net(await fev.p.locator('.mg-par').innerText())).toBe('1 000,000 DT par mois, sur le mois terminé 54,545 DT par jour ouvré');
    await fev.photo('par-mois');
    const avr = await seuilAu('04-06');
    expect(net(await avr.p.locator('.mg-par').innerText())).toBe('1 000,000 DT par mois, sur 3 mois terminés 54,545 DT par jour ouvré');
    // En janvier, aucun mois n'est terminé : rien ne s'invente.
    const jan = await seuilAu('01-20');
    expect(await jan.p.locator('.mg-par').count()).toBe(0);
    expect(net(await jan.p.locator('#mg-par-attend').innerText())).toBe('Le seuil par mois se lira dès février, sur les mois terminés.');
    // 4 200 sur trois ans : 1 400 par an, 3,889 par jour ; 1 046,111 pour l'année, 19,444 du 2 au 6 avril.
    await avr.aller('#/immos');
    await expect.poll(avr.vue, { timeout: 15_000 }).toContain('1 046,111');
    expect(await avr.vue()).toContain('le résultat simplifié et le seuil de rentabilité en comptent la part courue jusqu\'à aujourd\'hui (19,444 DT), et l\'année entière une fois l\'exercice terminé');
    expect(await avr.vue()).not.toContain('elle est déjà comptée');
    await avr.photo('immos');
    expect([...fev.erreurs, ...avr.erreurs, ...jan.erreurs]).toEqual([]);
  }, 180_000);

  it('la retenue d\'un achat en euros se dit une fois convertie : l\'accueil, la fiche du fournisseur et la pièce', async () => {
    const { jeton } = await a.personne('youssef');
    const e = await a.entreprise(jeton, { objets: [['suppliers', { ...fournisseur, name: 'Hetzner', currency: 'EUR' }],
      ['purchases', achat('h1', { currency: 'EUR', exchangeRate: 3.4, lines: [ligne('Serveur', 1000, { vatRate: 0, destination: 'charge', deductible: true })] })]] });
    const { p, vue, aller, photo, erreurs } = await a.ouvrir(jeton, e.ent, '#/dashboard');
    // 1 % de 1 000,00 € = 10,00 €, soit 34,000 DT à 3,400 ; reconvertie, elle s'annonçait 115,600.
    await expect.poll(() => p.locator('[data-stat=dois]').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/3 366,000 .*retenue de 34,000 déduite/);
    await photo('tu-dois');
    await aller('#/fournisseur/s1');
    await expect.poll(() => p.locator('#ff-retard').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain('En payant, tu garderas 34,000 DT de retenue pour l\'État.');
    await aller('#/achat/h1');
    await expect.poll(() => p.locator('#ac-phrase-regler').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Tu paies 990,00 EUR et tu retiens 10,00 EUR/);
    expect(await vue()).not.toMatch(/115,6/);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
