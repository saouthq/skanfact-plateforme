// Un importateur de Chine et de France joue ses gestes à la souris (1.390.401 ; docs/revue-modules.md) : commander en dollars,
// compléter un bon depuis les alertes, créer un article depuis la ligne d'une facture, rattacher la douane et le transit (même
// d'un mois clôturé, même quand la marchandise est entrée par une réception), copier ses pièces, et lire une marge vraie.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const nombre = (v: unknown) => Number(v && typeof v === 'object' ? (v as Obj)['~n'] : v);
const enClair = (jour: string) => jour.split('-').reverse().join('/');

describe('1.390.401 : une importation à l\'écran', () => {
  const a = atelier('importation-1390-401');
  const lampe: Obj = { id: 'lampe', label: 'Lampe de table', unit: 'pièce', unitPrice: 60, unitCost: 20, vatRate: 19, tracked: true, minStock: 120, stockCible: 200 };
  const spot: Obj = { id: 'spot', label: 'Spot encastré', unit: 'pièce', unitPrice: 25, unitCost: 0, vatRate: 19, tracked: true, stockCible: 50 };
  const fournisseurs: [string, Obj][] = [['suppliers', { id: 'cn', name: 'Shenzhen Light', currency: 'USD' }], ['suppliers', { id: 'tr', name: 'Transit Radès', currency: 'DT' }], ['suppliers', { id: 'tn', name: 'Câbles de Sfax', currency: 'DT' }]];
  const ligne = (label: string, itemId: string, qty: number, unitPrice: number, plus: Obj = {}): Obj => ({ label, itemId, qty, unit: 'pièce', unitPrice, vatRate: 0, destination: 'stock', deductible: true, ...plus });
  const achat = (id: string, number: string, date: string, supplierId: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, kind: 'facture', number, date, dueDate: '', supplierId, currency: 'USD', exchangeRate: 3.1, category: '', fees: 0,
    withholdingRate: 0, tvaRecuperable: true, createdAt: Date.parse(date), payments: [], attachments: [], notes: '', lines, ...plus });
  const transit = (id: string, number: string, date: string, montant: number, plus: Obj = {}): Obj => achat(id, number, date, 'tr', [{ label: 'Transit et manutention', qty: 1, unit: '', unitPrice: montant, vatRate: 19, destination: 'charge', deductible: true }],
    { currency: 'DT', exchangeRate: 1, ...plus });
  const cases = (p: Page, table: string, k: string) => p.locator(`${table} [data-k=${k}]`).evaluateAll((l) => l.map((x) => { const v = (x as HTMLInputElement).value.replace(/\s/g, '').replace(',', '.'); return v === '' ? '' : Number(v); }));
  const choisir = async (p: Page, conteneur: string, cherche: string) => {
    await p.locator(`${conteneur} .combo-btn`).click();
    await p.locator(`${conteneur} .combo-q`).fill(cherche);
    await p.locator(`${conteneur} .combo-list [role=option]`).first().click();
  };

  it('la commande prend la devise du fournisseur, le dernier prix en dollars et 0 % de TVA ; sans taux, elle attend', async () => {
    const { jeton } = await a.personne('walid');
    const { ent, lire } = await a.entreprise(jeton, { objets: [...fournisseurs, ['catalog', lampe], ['purchases', achat('p1', 'SZ-101', jourDe(-40), 'cn', [ligne('Lampe de table', 'lampe', 100, 10)])],
      ['purchases', transit('t1', 'TR-7', jourDe(-30), 600, { approchePour: 'p1' })]] });
    const fiche = await a.ouvrir(jeton, ent, '#/commandef/new/cn');
    // Depuis la fiche du fournisseur : le dollar est posé, le prix est celui de sa facture (ni 31 ni 37 dinars).
    expect(await fiche.p.locator('#cf-head select[name=currency]').inputValue()).toBe('USD');
    await choisir(fiche.p, '#cf-cat', 'Lampe');
    await expect.poll(() => cases(fiche.p, '#cf-lines', 'unitPrice')).toEqual([10]);
    expect(await cases(fiche.p, '#cf-lines', 'vatRate')).toEqual([0]);
    expect(net(await fiche.p.locator('#cf-avant').innerText())).toContain('Le taux de change manque : 1 USD = ? DT');
    await fiche.photo('commande-dollars');
    await fiche.cx.close();
    // Une commande ouverte sans fournisseur naît en dinars ; Shenzhen choisi, la devise, le prix et la TVA suivent.
    const { p, erreurs, photo, aller } = await a.ouvrir(jeton, ent, '#/commandef/new');
    await expect.poll(() => p.locator('#cf-head select[name=currency]').inputValue()).toBe('DT');
    await choisir(p, '#cf-cat', 'Lampe');
    await expect.poll(() => cases(p, '#cf-lines', 'unitPrice')).toEqual([31]);
    expect(await cases(p, '#cf-lines', 'vatRate')).toEqual([19]);
    await choisir(p, '[data-combo=supplierId]', 'Shenzhen');
    await expect.poll(() => p.locator('#cf-head select[name=currency]').inputValue()).toBe('USD');
    await expect.poll(() => cases(p, '#cf-lines', 'unitPrice')).toEqual([10]);
    expect(await cases(p, '#cf-lines', 'vatRate')).toEqual([0]);
    await p.locator('#cf-head input[name=exchangeRate]').fill('3,2');
    await p.locator('#cf-head input[name=exchangeRate]').press('Tab');
    expect(net(await p.locator('#cf-avant').innerText())).toContain('Le taux de change est saisi : 1 USD = 3,200 DT');
    await p.locator('#save').click();
    await expect.poll(async () => (await lire()).filter((x) => x.collection === 'supplierOrders').map((x) => [x.contenu.currency, nombre(x.contenu.exchangeRate), nombre(x.contenu.lines[0].unitPrice), x.contenu.lines[0].vatRate]), { timeout: 15_000 })
      .toEqual([['USD', 3.2, 10, 0]]);
    // La fiche de l'article dit le prix de sa facture, dans sa devise.
    await aller('#/article/lampe');
    await expect.poll(async () => net(await p.locator('#art-dernier-achat').innerText().catch(() => '')), { timeout: 15_000 }).toContain('Shenzhen Light · 10,00 USD HT l\'unité');
    await photo('dernier-achat');
    expect([...fiche.erreurs, ...erreurs]).toEqual([]);
  }, 180_000);

  it('« Commander tout ce qui manque » complète le bon en dollars en dollars ; un stock à atteindre sans seuil se propose à zéro', async () => {
    const { jeton } = await a.personne('walid');
    const { ent, objet } = await a.entreprise(jeton, { objets: [...fournisseurs, ['catalog', lampe], ['catalog', spot], ['purchases', achat('p1', 'SZ-101', jourDe(-40), 'cn', [ligne('Lampe de table', 'lampe', 100, 10)])],
      ['purchases', transit('t1', 'TR-7', jourDe(-30), 600, { approchePour: 'p1' })],
      ['supplierOrders', { id: 'o1', type: 'commandeFournisseur', number: `BCF-${jourDe(0).slice(0, 4)}-001`, status: 'brouillon', date: jourDe(-1), dueDate: '', supplierId: 'cn', reference: '', currency: 'USD', exchangeRate: 3.2, discountRate: 0, notes: '',
        createdAt: Date.now(), lines: [{ label: 'Abat-jour', description: '', qty: 10, unit: 'pièce', unitPrice: 4, vatRate: 0 }] }]] });
    const { p, erreurs, photo, vue } = await a.ouvrir(jeton, ent, '#/stock');
    expect(await vue()).toContain('À recommander i 2 sous le seuil ou épuisé — voir lesquels');
    await p.locator('#st-resume [data-stat=low]').click();
    await expect.poll(async () => net(await p.locator('#st-body').innerText())).toMatch(/Spot encastré Rupture : il n'en reste plus\. 0 pièces? — 50/);
    await photo('alertes');
    await p.locator('#st-cmd-tout').click();
    await expect.poll(async () => (((await objet('supplierOrders', 'o1'))?.contenu.lines ?? []) as Obj[]).map((l) => [l.label, nombre(l.qty), nombre(l.unitPrice), l.vatRate]), { timeout: 15_000 })
      .toEqual([['Abat-jour', 10, 4, 0], ['Lampe de table', 100, 10, 0]]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('l\'article créé depuis une ligne en dollars : son coût en dinars, sa TVA de vente, et la ligne garde son prix', async () => {
    const { jeton } = await a.personne('walid');
    const { ent } = await a.entreprise(jeton, { objets: fournisseurs });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achat/new/cn');
    await p.locator('#ac-main, #b-lines').first().waitFor({ timeout: 20_000 });
    if (await p.locator('#ac-main').count()) await p.locator('#ac-main').click();
    await expect.poll(() => p.locator('#b-head select[name=currency]').inputValue()).toBe('USD');
    await p.locator('#b-head input[name=exchangeRate]').fill('3,1');
    await p.locator('#b-head input[name=exchangeRate]').press('Tab');
    if (!await p.locator('#b-lines input[data-k=label]').count()) await p.locator('#add-line').click();
    const l1 = p.locator('#b-lines tr[data-i="0"]');
    await l1.locator('select[data-k=destination]').selectOption('stock');
    await l1.locator('input[data-k=unitPrice]').fill('20');
    await l1.locator('input[data-k=label]').pressSequentially('Suspension laiton');
    await l1.locator('input[data-k=label]').press('ArrowDown');
    await p.locator('.sugg-pop:not([hidden]) .sugg-add').click();
    const fiche = p.locator('.modal').filter({ hasText: 'Nouvel article' });
    await fiche.waitFor({ timeout: 10_000 });
    expect([await fiche.locator('input[name=unitCost]').inputValue(), await fiche.locator('select[name=vatRate]').inputValue(), await fiche.locator('input[name=tracked]').isChecked()]).toEqual(['62,000', '19', true]);
    await photo('article-cree');
    await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => cases(p, '#b-lines', 'unitPrice'), { timeout: 10_000 }).toEqual([20]);
    expect(await cases(p, '#b-lines', 'vatRate')).toEqual([0]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('la marchandise reçue porte ses frais ; ceux d\'un mois clôturé comptent au premier jour ouvert, et l\'écran le dit', async () => {
    const { jeton } = await a.personne('walid');
    // Le mois d'avant-hier est clôturé : la facture du transitaire y est datée, son rattachement vient après.
    const aujourdhui = jourDe(0), debut = `${aujourdhui.slice(0, 7)}-01`, fin = new Date(Date.parse(debut) - 86_400_000).toISOString().slice(0, 10), clos = `${fin.slice(0, 7)}-20`;
    const recue = { ...ligne('Lampe de table', 'lampe', 100, 10.4), recue: true, origine: { commande: 'o1', ligne: 0 } };
    const { ent, objet } = await a.entreprise(jeton, { objets: [...fournisseurs, ['catalog', lampe], ['catalog', { ...spot, id: 'pose', label: 'Vitrine de présentation', tracked: false }],
      ['receptions', { id: 'r1', number: 'BR-1', status: 'validée', date: `${fin.slice(0, 7)}-10`, supplierId: 'cn', orderId: 'o1', orderNumber: 'BCF-1', currency: 'USD', exchangeRate: 3.1, notes: '', createdAt: 1, validatedTs: 2, lines: [{ ...ligne('Lampe de table', 'lampe', 100, 10), ligneCommande: 0 }] }],
      ['purchases', achat('p1', 'SZ-101', `${fin.slice(0, 7)}-15`, 'cn', [recue], { exchangeRate: 3.15, receptions: [{ id: 'r1', number: 'BR-1' }] })],
      ['purchases', achat('p2', 'SZ-102', aujourdhui, 'cn', [ligne('Vitrine de présentation', 'pose', 1, 500)])],
      ['purchases', transit('t1', 'TR-7', clos, 600)], ['purchases', transit('t2', 'TR-8', aujourdhui, 90)]] });
    const fait = await a.api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: fin }] });
    expect(fait.statut).toBe(200);
    const { p, erreurs, photo, toast, aller } = await a.ouvrir(jeton, ent, '#/achat/t1');
    const mois = new Date(`${fin}T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }), Mois = mois.charAt(0).toUpperCase() + mois.slice(1);
    await p.locator('#lp-appr-b').click({ timeout: 20_000 });
    expect(net(await p.locator('.pop-n').last().innerText())).toContain(`${Mois} est clôturé : ses frais compteront au ${enClair(debut)}.`);
    await photo('rattacher-clos');
    await p.locator('[data-appr]').filter({ hasText: 'SZ-101' }).first().click();
    await expect.poll(toast, { timeout: 10_000 }).toBe(`Rattachée à l'achat SZ-101 : ses articles la portent dans leur coût de revient. ${Mois} est clôturé : elle compte au ${enClair(debut)}.`);
    expect(net(await p.locator('#lp-approche').innerText())).toContain(`SZ-101 (compte au ${enClair(debut)}) · Changer`);
    await expect.poll(async () => { const c = (await objet('purchases', 't1'))?.contenu; return [c?.approchePour, c?.approcheDepuis]; }, { timeout: 15_000 }).toEqual(['p1', debut]);
    // La page de l'achat : 10,40 dollars à 3,15 font 32,760 ; 600 DT sur 100 lampes, 38,760.
    await aller('#/achat/p1');
    const recu = p.locator('#ac-approche-recue');
    await expect.poll(async () => net(await recu.innerText().catch(() => '')), { timeout: 15_000 })
      .toBe(`Frais d'approche : 600,000 DT, TR-7 (Transit Radès, 600,000 DT, comptés au ${enClair(debut)}). Ils entrent dans le coût de revient de ses articles, au prorata de leur valeur : Lampe de table : 32,760 DT → 38,760 DT l'unité Ouvrir le coût de revient`); // (1.390.453) la porte de l'écran « Coût de revient de l'arrivage »
    await photo('achat-recu');
    await aller('#/article/lampe');
    await expect.poll(async () => net(await p.locator('#art-resume').innerText().catch(() => '')), { timeout: 15_000 }).toContain('38,760 DT');
    // Un achat dont aucun article n'est suivi : rien ne se répartit, et rien ne le promet.
    await aller('#/achat/t2');
    await p.locator('#lp-appr-b').click({ timeout: 20_000 });
    await p.locator('[data-appr]').filter({ hasText: 'SZ-102' }).first().click();
    await expect.poll(toast, { timeout: 10_000 }).toBe('Rattachée à l\'achat SZ-102, mais aucun de ses articles n\'est suivi en stock : elle reste une charge, sans entrer dans un coût de revient.');
    await aller('#/achat/p2');
    await expect.poll(async () => net(await recu.innerText().catch(() => '')), { timeout: 15_000 })
      .toBe('Frais d\'approche : 90,000 DT, TR-8 (Transit Radès, 90,000 DT). Aucun article de cet achat n\'est suivi en stock : ils restent une charge, sans entrer dans un coût de revient. Ouvrir le coût de revient');
    await photo('achat-non-suivi');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('dupliquer la facture du transitaire ne recharge pas le conteneur ; son avoir le suit ; rendre des lampes reçues les sort du stock', async () => {
    const { jeton } = await a.personne('walid');
    const recue = { ...ligne('Lampe de table', 'lampe', 100, 10), recue: true, origine: { commande: 'o1', ligne: 0 } };
    const { ent, lire } = await a.entreprise(jeton, { objets: [...fournisseurs, ['catalog', lampe],
      ['receptions', { id: 'r1', number: 'BR-1', status: 'validée', date: jourDe(-3), supplierId: 'cn', orderId: 'o1', orderNumber: 'BCF-1', currency: 'USD', exchangeRate: 3.1, notes: '', createdAt: 1, validatedTs: 2, lines: [{ ...ligne('Lampe de table', 'lampe', 100, 10), ligneCommande: 0 }] }],
      ['purchases', achat('p1', 'SZ-101', jourDe(-2), 'cn', [recue], { receptions: [{ id: 'r1', number: 'BR-1' }] })], ['purchases', transit('t1', 'TR-7', jourDe(-1), 600, { approchePour: 'p1' })]] });
    const { p, erreurs, aller, vue } = await a.ouvrir(jeton, ent, '#/achats');
    const achats = async () => (await lire()).filter((x) => x.collection === 'purchases').map((x) => x.contenu);
    await p.locator('tr', { hasText: 'TR-7' }).locator('.row-menu-btn').click({ timeout: 20_000 });
    await p.getByRole('menuitem', { name: /^Dupliquer/ }).click();
    await expect.poll(async () => (await achats()).filter((x) => x.supplierId === 'tr' && x.id !== 't1').map((x) => [nombre(x.lines[0].unitPrice), x.approchePour || '']), { timeout: 15_000 }).toEqual([[600, '']]);
    // L'avoir du transitaire garde l'achat qu'il allège.
    await aller('#/achat/new/tr/avoir/t1');
    await p.locator('#b-head input[name=number]').fill('AV-TR-7', { timeout: 20_000 });
    await p.locator('#save').click();
    await expect.poll(async () => (await achats()).filter((x) => x.number === 'AV-TR-7').map((x) => [x.kind, x.approchePour]), { timeout: 15_000 }).toEqual([['avoir', 'p1']]);
    // 100 lampes reçues ; l'avoir de la facture en rend 100 : il n'en reste plus.
    await aller('#/achat/new/cn/avoir/p1');
    await expect.poll(async () => await p.locator('#view h1').innerText()).toMatch(/avoir/i);
    await p.locator('#b-head input[name=number]').fill('AV-SZ-1', { timeout: 20_000 });
    await p.locator('#save').click();
    await expect.poll(async () => (await achats()).filter((x) => x.number === 'AV-SZ-1').map((x) => ('recue' in x.lines[0])), { timeout: 15_000 }).toEqual([false]);
    await aller('#/article/lampe');
    await expect.poll(vue, { timeout: 15_000 }).toMatch(/En stock i 0 pièces?/);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('l\'achat qui porte la douane ne se supprime pas : la question nomme la facture de frais, l\'ouvre, et une fois détachée il part', async () => {
    const { jeton } = await a.personne('walid');
    const { ent, lire } = await a.entreprise(jeton, { objets: [...fournisseurs, ['catalog', lampe],
      ['purchases', achat('p1', 'SZ-101', jourDe(-2), 'cn', [ligne('Lampe de table', 'lampe', 100, 10)])], ['purchases', transit('t1', 'TR-7', jourDe(-1), 600, { approchePour: 'p1' })]] });
    const { p, erreurs, aller, vue, photo } = await a.ouvrir(jeton, ent, '#/achat/p1');
    const supprimer = async () => { await p.locator('#more-btn').click({ timeout: 20_000 }); await p.getByRole('menuitem', { name: /^Supprimer/ }).click(); };
    await p.locator('#more-btn').click({ timeout: 20_000 });
    expect(net(await p.getByRole('menuitem', { name: /^Supprimer/ }).innerText())).toContain('une facture de frais s\'ajoute à son coût');
    await p.getByRole('menuitem', { name: /^Supprimer/ }).click();
    const question = p.locator('.modal').last();
    expect(net(await question.innerText())).toContain('Cet achat n\'est pas supprimé La facture TR-7 ajoute ses frais (600,000 DT) au coût de ses articles. Détache-la d\'abord : « Frais d\'approche », sur sa page.');
    await photo('achat-porte-la-douane');
    await question.locator('#a').click();
    await expect.poll(vue, { timeout: 15_000 }).toContain('TR-7');
    await p.locator('#lp-appr-b').click();
    await p.locator('#pop-appr-l [data-appr=""]').click();
    await expect.poll(async () => (await lire()).filter((x) => x.cle === 't1').map((x) => x.contenu.approchePour || ''), { timeout: 15_000 }).toEqual(['']);
    await aller('#/achat/p1');
    await supprimer();
    await p.locator('.modal').last().locator('.btn-primary, .btn-danger').first().click();
    await expect.poll(async () => (await lire()).filter((x) => x.collection === 'purchases').map((x) => x.cle), { timeout: 15_000 }).toEqual(['t1']);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('la marge part du coût moyen : la fiche le dit, le calcul du prix aussi, et la ligne d\'une facture ne recopie plus la fiche', async () => {
    const { jeton } = await a.personne('walid');
    const { ent, objet } = await a.entreprise(jeton, { objets: [...fournisseurs, ['clients', { id: 'c1', name: 'Hôtel du Port' }], ['catalog', lampe], ['purchases', achat('p1', 'SZ-101', jourDe(-40), 'cn', [ligne('Lampe de table', 'lampe', 100, 10)])],
      ['purchases', transit('t1', 'TR-7', jourDe(-30), 600, { approchePour: 'p1' })],
      ['documents', { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c1', subject: 'Lampes', lines: [], discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: 1, regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [] }]] });
    const { p, erreurs, photo, aller } = await a.ouvrir(jeton, ent, '#/article/lampe');
    await p.locator('#edit-item').click({ timeout: 20_000 });
    const fiche = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fiche.locator('#marge-hint').innerText())).toContain('Marge : 23,000 DT par unité, soit 38,3 % du prix de vente, au coût moyen : 37,000 DT');
    expect(await fiche.locator('input[name=unitCost]').inputValue()).toBe('20,000');
    await photo('fiche-marge');
    // « Calculer le prix… » part de 37, et laisse la case de la fiche.
    await fiche.locator('#cat-calc').click();
    const calcul = p.locator('#modal-root .modal').last();
    expect(nombre((await calcul.locator('input[name=cout]').inputValue()).replace(',', '.'))).toBe(37);
    expect(net(await calcul.innerText())).toContain('Pour « Lampe de table », à son coût moyen en stock, frais d\'approche compris.');
    await photo('calcul');
    await p.keyboard.press('Escape');
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await aller('#/doc/f1');
    await p.locator('#ed-ajout').press('Enter', { timeout: 20_000 });
    const l1 = p.locator('#lines tr').last();
    await l1.locator('input[data-k=label]').pressSequentially('lampe');
    await p.locator('.sugg-pop:not([hidden]) .sugg-it', { hasText: 'Lampe de table' }).click();
    await l1.locator('input[data-k=qty]').fill('10');
    await p.locator('#save').click();
    await expect.poll(async () => { const l = ((await objet('documents', 'f1'))?.contenu.lines ?? [])[0]; return l ? [l.itemId, nombre(l.qty), l.unitCost] : []; }, { timeout: 15_000 }).toEqual(['lampe', 10, '']);
    await photo('facture');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('le catalogue d\'un autre logiciel : « Stock max » n\'entre pas en stock, et ce qui reste de côté se dit', async () => {
    const { jeton } = await a.personne('walid');
    const { ent, lire } = await a.entreprise(jeton);
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/catalogue');
    await p.locator('#cat-vide-imp, #imp-catalogue').first().click({ timeout: 20_000 });
    const f = p.locator('#modal-root .modal').last();
    await f.locator('#imp-texte').fill(['Code article', 'Désignation', 'P.U.HT achat', 'P.U.HT vente', 'TVA vente', 'TVA achat', 'Remise achat', 'Stock min', 'Stock max', 'Quantité', 'Unité stock', 'Montant devise'].join('\t')
      + '\n' + ['LMP-01', 'Lampe de table', '31,000', '60,000', '19', '0', '5', '10', '40', '12', 'pièce', '10'].join('\t'));
    await expect.poll(async () => net(await f.locator('#imp-ignorees').innerText().catch(() => ''))).toMatch(/^Colonnes laissées de côté : « TVA achat », « Remise achat » et « Montant devise »/);
    await photo('import');
    await f.locator('#imp-ok').click();
    await expect.poll(async () => (await lire()).filter((x) => x.collection === 'catalog' && x.contenu.code === 'LMP-01').map(({ contenu: c }) => [c.label, nombre(c.unitCost), nombre(c.unitPrice), c.vatRate, c.minStock, c.stockCible, c.initialQty, c.unit]), { timeout: 15_000 })
      .toEqual([['Lampe de table', 31, 60, 19, 10, 40, 12, 'pièce']]);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
