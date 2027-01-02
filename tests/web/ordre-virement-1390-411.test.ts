// « Payer par virement », à l'écran (1.390.411 ; docs/tresorerie.md). La fin du mois d'une menuiserie : on coche les factures des fournisseurs, la banque
// reçoit une seule feuille, une ligne par fournisseur. Jusqu'ici, « Régler ensemble » n'allait qu'à un fournisseur, et rien ne sortait pour la banque.
//   - un règlement par pièce, et la feuille à côté : la retenue reste chez soi, un RIB qui manque se complète sans quitter la fenêtre ;
//   - l'ordre se regarde avant d'enregistrer, se retrouve dans la Trésorerie et sur chaque pièce, se défait, sort en fichier ;
//   - une pièce réglée ailleurs ne se paie pas deux fois ; pointé, clôturé, en lecture ou sans réseau : le refus le dit.

import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { boite, IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Piece = [string, Record<string, unknown>];
type Reglement = Record<string, unknown> & { ordre?: Record<string, unknown> };
type Objet = { collection: string; cle: string; rang: number; revision: number; contenu: Record<string, unknown> & { payments?: Reglement[] } };
const fr = (iso: string) => iso.split('-').reverse().join('/');
const nombre = (v: unknown) => Number(v && typeof v === 'object' ? (v as { '~n': string })['~n'] : v);
const rib = (n: string) => { let r = 0; for (const c of `${n}00`) r = (r * 10 + Number(c)) % 97; return n + String(97 - r).padStart(2, '0'); };
const RIB_PAP = rib('080060001234567890'), RIB_BOIS = rib('070400058101111296'), RIB_GAZ = rib('100040051046222788'), RIB_CO = '08006000671234567890';
const ref = (iso: string) => `VIR-${iso.replace(/-/g, '')}`;

describe('payer plusieurs fournisseurs par virement, à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  const objets = async (a: Artisan) => (await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Objet[];
  const reglements = async (a: Artisan) => Object.fromEntries((await objets(a)).filter((o) => o.collection === 'purchases').map((o) => [o.cle, (o.contenu.payments ?? []).map((x): Reglement => ({ ...x, amount: nombre(x.amount) }))]));
  const achat = (id: string, supplierId: string, ht: number, echeance: number, plus: Record<string, unknown> = {}): Piece => ['purchases', { id, kind: 'facture', number: `FA-${id}`, supplierId, date: jour(-30), dueDate: jour(echeance), subject: 'Fourniture',
    currency: 'DT', fees: 1, withholdingRate: 0, createdAt: 10, payments: [], attachments: [{ name: `${id}.pdf`, file: `f-${id}`, size: 2000, date: jour(-30) }], lines: [{ label: 'Fourniture', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge' }], ...plus }];
  // La menuiserie : quatre fournisseurs, dont un sans RIB et un en euros. 1 179,100 et 3 535,300 gardent 1 % pour l'État.
  const menuiserie = async (plus: Piece[] = [], ouvert = 2500) => {
    const a = await t.artisan();
    const exemples = (await objets(a)).filter((o) => ['purchases', 'suppliers', 'accounts'].includes(o.collection));
    if (exemples.length) await t.api('POST', `/entreprises/${a.ent}/dossier-v10`, a.jeton, { changements: exemples.map((o) => ({ collection: o.collection, cle: o.cle, rang: null, revision: o.revision, contenu: null })) });
    await t.ecrire(a, [
      ['accounts', { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: RIB_CO, opening: ouvert, openingDate: '2020-01-01', isDefault: true, statementBalance: '', notes: '' }],
      ['accounts', { id: 'att', name: 'Attijari', kind: 'banque', bank: 'Attijari', rib: '', opening: 9000, openingDate: '2020-01-01', isDefault: false, statementBalance: '', notes: '' }],
      ['suppliers', { id: 's1', name: 'Papeterie du Lac', rib: RIB_PAP, bank: 'BIAT' }], ['suppliers', { id: 's2', name: 'Bois et Dérivés', rib: RIB_BOIS, bank: 'Amen Bank' }],
      ['suppliers', { id: 's3', name: 'Gaz Service', rib: '' }], ['suppliers', { id: 's4', name: 'Holz GmbH', rib: '' }],
      achat('1', 's1', 1000, -4, { withholdingRate: 1 }), achat('2', 's1', 500, 6), achat('3', 's2', 3000, 22, { withholdingRate: 1 }), achat('4', 's3', 100, -1), achat('5', 's4', 200, -2, { currency: 'EUR', exchangeRate: 3.4 }), ...plus]);
    return a;
  };
  beforeAll(async () => { t = await monterTelephone('virement'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const M = '#modal-root .modal:last-of-type ';
  const titre = (p: Page) => expect.poll(async () => net(await p.locator('#modal-root .modal h2').last().innerText().catch(() => '')), { timeout: 15_000 });
  const toast = (p: Page) => expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 });
  const dit = (p: Page) => expect.poll(async () => net(await p.locator('#modal-root .modal').last().innerText()), { timeout: 10_000 });
  const lignes = (p: Page) => p.locator('[data-vi]:not([hidden])').evaluateAll((x) => x.map((e) => [e.querySelector('.check span') as HTMLElement, e.querySelector('[data-vi-m]') as HTMLElement, e.querySelector('.rm-b') as HTMLElement]
    .map((y) => y.innerText.replace(/[\s\u202f\u00a0]+/g, ' ').trim()).concat((e.querySelector('input') as HTMLInputElement).checked ? 'x' : '')));
  const total = async (p: Page) => net(await p.locator('#vi-tot').innerText());
  const ligne = (p: Page, quoi: string) => p.locator('[data-vi]').filter({ hasText: quoi });
  const coche = (p: Page, quoi: string) => ligne(p, quoi).locator('input[type=checkbox]');
  const feuille = async (p: Page) => net(await p.frameLocator('#ad-apercu iframe').locator('body').innerText());
  const fermer = async (p: Page, reste = 0) => { await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Fermer' }).click(); await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(reste); };
  const menu = async (p: Page, rangee: string, geste: RegExp) => { await p.locator(rangee).first().locator('[data-rowmenu]').click(); await p.getByRole('menuitem', { name: geste }).click(); };
  const ordres = async (p: Page) => (await p.locator('#tr-ordres tbody tr').allInnerTexts()).map((x) => net(x).replace(/ Actions$/, ''));

  it('la fin du mois : on coche, un RIB se complète sans quitter la fenêtre, l\'ordre se regarde, s\'enregistre, se défait', async () => {
    const a = await menuiserie();
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achats', ORDINATEUR);
    await p.locator('#la-virer').waitFor();
    await photo(p, 'virement-1-achats');
    await p.locator('#la-virer').click();
    await titre(p).toBe('Payer par virement');
    // Ce qui presse est coché ; le reste attend ; sans RIB, la case ne se coche pas et le dit.
    expect(await lignes(p)).toEqual([
      [`Bois et Dérivés · FA-3 échéance ${fr(jour(22))} · RIB ··· ${RIB_BOIS.slice(-4)} · tu gardes 35,700 pour l'État`, '3 535,300 DT', 'Virer une partie…', ''],
      ['Gaz Service · FA-4 en retard de 1 jour', '120,000 DT', 'RIB à compléter : sans lui, la banque ne peut pas virer Compléter le RIB…', ''],
      [`Papeterie du Lac · FA-1 en retard de 4 jours · RIB ··· ${RIB_PAP.slice(-4)} · tu gardes 11,900 pour l'État`, '1 179,100 DT', 'Virer une partie…', 'x'],
      [`Papeterie du Lac · FA-2 échéance ${fr(jour(6))} · RIB ··· ${RIB_PAP.slice(-4)}`, '596,000 DT', 'Virer une partie…', 'x']]);
    expect([await total(p), await coche(p, 'Gaz Service').isDisabled(), net(await p.locator('#vi-devises').innerText())]).toEqual(['2 pièces, 1 fournisseur · 1 775,100 DT', true, 'Une pièce en devise n\'est pas ici : elle se règle seule, au taux du jour.']);
    expect(await p.locator('#vi-avert').innerText()).toBe('');
    await photo(p, 'virement-2-fenetre');

    // Le RIB de Gaz Service : sa fiche s'ouvre au bon champ, la fenêtre revient telle qu'on l'a laissée, la pièce cochée.
    await p.locator(`${M}[name=reference]`).fill('Loyers et bois');
    await ligne(p, 'Gaz Service').locator('[data-vi-rib]').click();
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).toBe('rib');
    await p.keyboard.type(RIB_GAZ, { delay: 5 });
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    await titre(p).toBe('Payer par virement');
    await expect.poll(() => total(p)).toBe('3 pièces, 2 fournisseurs · 1 895,100 DT');
    expect([await p.locator('#modal-root .modal').count(), await p.locator(`${M}[name=reference]`).inputValue(), (await lignes(p))[1]?.[0]]).toEqual([1, 'Loyers et bois', `Gaz Service · FA-4 en retard de 1 jour · RIB ··· ${RIB_GAZ.slice(-4)}`]);

    // Une partie du bois seulement : la retenue suit, le compte ne porte pas tout, et la fenêtre le dit avant le geste.
    await ligne(p, 'Bois et Dérivés').locator('[data-vi-ouvre]').click();
    await p.keyboard.type('1767,65', { delay: 10 });
    await expect.poll(async () => (await lignes(p))[0]?.slice(0, 2)).toEqual([`Bois et Dérivés · FA-3 échéance ${fr(jour(22))} · RIB ··· ${RIB_BOIS.slice(-4)} · sur 3 535,300 · tu gardes 17,850 pour l'État`, '1 767,650 DT']);
    expect([await total(p), await coche(p, 'Bois').isChecked(), net(await p.locator('#ok').innerText())]).toEqual(['4 pièces, 3 fournisseurs · 3 662,750 DT', true, 'Enregistrer les 4 règlements']);
    expect(net(await p.locator('#vi-rs').innerText())).toContain('Tu gardes 29,750 DT pour l\'État (retenue à la source)');
    expect(net(await p.locator('#vi-avert').innerText())).toBe('« BIAT » porte 2 500,000 DT aujourd\'hui : après ce virement, \u2212 1 162,750 DT.');
    await photo(p, 'virement-3-une-partie');
    // L'ordre se regarde avant : rien n'est écrit, et la fenêtre attend derrière.
    await p.locator('#vi-voir').click();
    await titre(p).toBe(`Ordre de virement · ${fr(jour())}`);
    expect(net(await p.locator('#modal-root .modal').last().innerText())).toContain('rien n\'est encore enregistré');
    expect(await p.locator('#vi-defaire').count()).toBe(0);
    await fermer(p, 1);
    expect(Object.values(await reglements(a)).flat()).toEqual([]);
    await p.locator(`${M}#ok`).click();

    // La feuille : trois lignes, une par fournisseur, le motif, le compte débité, la somme en lettres.
    await titre(p).toBe(`Ordre de virement · ${fr(jour())}`);
    await toast(p).toContain('4 règlements enregistrés : 3 662,750 DT, à remettre à ta banque');
    const f = await feuille(p);
    for (const x of ['règlement de nos fournisseurs', 'Loyers et bois', RIB_CO.slice(0, 2), 'Papeterie du Lac', '1 775,100', 'FA-1, FA-2', 'Bois et Dérivés', '1 767,650', 'Gaz Service', 'Total (3 virements) 3 662,750']) expect(f).toContain(x);
    expect(f).not.toContain('salaires');
    await photo(p, 'virement-4-ordre');
    const [fichier] = await Promise.all([p.waitForEvent('download'), p.locator('#vi-csv').click()]);
    expect(fichier.suggestedFilename()).toMatch(/^ordre-de-virement-Loyers.et.bois\.csv$/);
    const csv = fs.readFileSync(await fichier.path(), 'utf8');
    expect(csv).toMatch(/Bénéficiaire[;,]RIB[;,]Banque[;,]Montant[;,]Motif[;,]Date[;,]Référence/);
    expect(csv.split(/\r?\n/).filter((x) => x.trim()).length).toBe(4);
    await titre(p).toBe(`Ordre de virement · ${fr(jour())}`);
    await fermer(p);

    // Un règlement par pièce, du bon montant, et ce que la banque a signé rangé à côté.
    const r = await reglements(a);
    expect(['1', '2', '3', '4', '5'].map((k) => (r[k] ?? []).map((x) => [x.amount, x.method, x.accountId, x.reference, x.date]))).toEqual([
      [[1179.1, 'virement', 'biat', 'Loyers et bois', jour()]], [[596, 'virement', 'biat', 'Loyers et bois', jour()]], [[1767.65, 'virement', 'biat', 'Loyers et bois', jour()]], [[120, 'virement', 'biat', 'Loyers et bois', jour()]], []]);
    const o = ['1', '2', '3', '4'].map((k) => r[k]?.[0]?.ordre ?? {});
    expect([new Set(o.map((x) => x.id)).size, o.map((x) => [x.nom, x.rib, nombre(x.total)])]).toEqual([1, [['Papeterie du Lac', RIB_PAP, 3662.75], ['Papeterie du Lac', RIB_PAP, 3662.75], ['Bois et Dérivés', RIB_BOIS, 3662.75], ['Gaz Service', RIB_GAZ, 3662.75]]]);

    // La Trésorerie le garde ; le défaire rend les pièces, « Annuler » le remet tel quel.
    await t.aller(p, '#/tresorerie', /Trésorerie/);
    const attendu = `${fr(jour())} Loyers et bois BIAT Bois et Dérivés, Gaz Service et 1 autre 3 662,750 DT`;
    expect(await ordres(p)).toEqual([attendu]);
    await p.locator('#tr-ord').scrollIntoViewIfNeeded();
    await photo(p, 'virement-5-tresorerie');
    await menu(p, '#tr-ordres tbody tr', /Défaire l'ordre/);
    await toast(p).toContain('4 pièces sont de nouveau à payer');
    await expect.poll(async () => Object.values(await reglements(a)).flat().length, { timeout: 10_000 }).toBe(0);
    expect(await p.locator('#tr-ordres').count()).toBe(0);
    await p.locator('#toast-undo').click();
    await expect.poll(async () => Object.values(await reglements(a)).flat().length, { timeout: 10_000 }).toBe(4);
    expect(await reglements(a)).toEqual(r);
    expect(await ordres(p)).toEqual([attendu]);

    // Depuis la pièce : son règlement ouvre l'ordre ; payé en fait par chèque, il le quitte, et la feuille dit qu'elle a changé.
    await t.aller(p, '#/achat/4', /FA-4/);
    const reglement = '.ac-paie-t [data-rowmenu]';
    await p.locator(reglement).last().click();
    await p.getByRole('menuitem', { name: /Voir l'ordre de virement/ }).click();
    await titre(p).toBe(`Ordre de virement · ${fr(jour())}`);
    await fermer(p);
    await p.locator(reglement).last().click();
    await p.getByRole('menuitem', { name: /Modifier ce règlement/ }).click();
    await p.locator(`${M}[name=method]`).waitFor({ state: 'attached' });
    if (await p.locator(`${M}[data-mode=cheque]`).count()) await p.locator(`${M}[data-mode=cheque]`).click(); else await p.locator(`${M}[name=method]`).selectOption('cheque');
    await p.locator('#modal-root .modal').last().locator('.btn-primary').click();
    await expect.poll(async () => (await reglements(a))['4']?.[0]?.method, { timeout: 10_000 }).toBe('cheque');
    expect((await reglements(a))['4']?.[0]?.ordre).toBeUndefined();
    await t.aller(p, '#/tresorerie', /Trésorerie/);
    expect(await ordres(p)).toEqual([`${fr(jour())} Loyers et bois BIAT Bois et Dérivés, Papeterie du Lac un règlement a changé depuis 3 542,750 DT`]);
    await p.locator('#tr-ordres tbody tr').first().click();
    await titre(p).toBe(`Ordre de virement · ${fr(jour())}`);
    expect(net(await p.locator('#vi-change').innerText())).toBe(`Un règlement a changé depuis la feuille du ${fr(jour())} portait 3 662,750 DT ; celle-ci dit 3 542,750 DT`);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('depuis la liste choisie : les pièces cochées, les autres derrière un bouton ; ce qui ne va pas se dit au bon endroit', async () => {
    const a = await menuiserie([['suppliers', { id: 's5', name: 'Vernis du Cap', rib: RIB_BOIS, bank: 'Amen Bank' }], achat('6', 's5', 50, 40)]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achats', ORDINATEUR);
    const choisir = (id: string) => p.locator(`#list-wrap tr[data-id="${id}"] input[data-x]`).click();
    await choisir('3'); await choisir('6');
    await expect.poll(async () => net(await p.locator('#la-choix .barre-choix').innerText().catch(() => ''))).toBe('2 pièces choisies reste 3 595,800 DT Régler ensemble 2 Payer par virement 2 Exporter 2 Ne plus rien choisir');
    expect(await p.locator('#bc-regler').getAttribute('title')).toBe('« Régler ensemble » va à un seul fournisseur : pour plusieurs, « Payer par virement »');
    await photo(p, 'virement-6-barre');
    await p.locator('#bc-virer').click();
    await titre(p).toBe('Payer par virement');
    expect([(await lignes(p)).map((x) => [x[0]?.split(' échéance')[0], x[3]]), await total(p)]).toEqual([[['Bois et Dérivés · FA-3', 'x'], ['Vernis du Cap · FA-6', 'x']], '2 pièces, 2 fournisseurs · 3 595,800 DT']);
    // Deux fournisseurs au même RIB : la feuille irait deux fois au même compte.
    expect(net(await p.locator('#vi-avert').innerText())).toContain(`Bois et Dérivés et Vernis du Cap ont le même RIB (··· ${RIB_BOIS.slice(-4)}) : vérifie leurs fiches avant de remettre l'ordre.`);
    // Les autres restent cachées, et « Tout cocher » ne coche que ce qui se voit.
    await p.locator('#vi-tout').uncheck();
    expect(await total(p)).toBe('Rien de coché.');
    await p.locator(`${M}#ok`).click();
    await dit(p).toContain('Coche au moins une pièce à payer.');
    await p.locator('#vi-tout').check();
    expect(await total(p)).toBe('2 pièces, 2 fournisseurs · 3 595,800 DT');
    await p.locator('#vi-autres').click();
    expect([(await lignes(p)).length, await total(p)]).toEqual([5, '2 pièces, 2 fournisseurs · 3 595,800 DT']);
    // Un compte sans RIB : la feuille ne dirait pas quel compte débiter ; la fiche s'ouvre au bon champ, et la fenêtre revient.
    await p.locator(`${M}[name=accountId]`).selectOption('att');
    await dit(p).toContain('Le compte « Attijari » n\'a pas de RIB : l\'ordre ne dira pas quel compte débiter.');
    await p.locator('#vi-a-rib').click();
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).toBe('rib');
    await p.keyboard.type(rib('040000000000000123'), { delay: 5 });
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    await titre(p).toBe('Payer par virement');
    await expect.poll(() => p.locator(`${M}[name=accountId]`).inputValue()).toBe('att');
    await expect.poll(async () => net(await p.locator('#vi-avert').innerText())).not.toContain('n\'a pas de RIB');
    expect([await total(p), (await lignes(p)).length]).toEqual(['2 pièces, 2 fournisseurs · 3 595,800 DT', 5]);
    // Une partie : ni vide, ni plus que ce qui reste, ni au dixième de millime.
    await ligne(p, 'FA-6').locator('[data-vi-ouvre]').click();
    const montant = ligne(p, 'FA-6').locator('[data-montant]');
    for (const [ecrit, refus] of [['', 'Écris le montant à virer en chiffres, plus grand que zéro'], ['61', 'Il ne reste que 60,500 DT à payer sur FA-6'], ['10,0005', 'Un montant en DT se compte à 3 décimales au plus.']] as const) {
      await montant.fill(ecrit);
      await p.locator(`${M}#ok`).click();
      await dit(p).toContain(refus);
    }
    await photo(p, 'virement-7-refus');
    // Refermée, « une partie » rend la pièce à son reste entier.
    await ligne(p, 'FA-6').locator('[data-vi-ouvre]').click();
    expect(await total(p)).toBe('2 pièces, 2 fournisseurs · 3 595,800 DT');
    // Réglée entre-temps depuis un autre poste : elle se décoche, et le refus la nomme. Rien ne s'écrit.
    await p.evaluate((d) => { const x = (window as unknown as { __data: { purchases: Array<{ id: string; payments: unknown[] }> } }).__data.purchases.find((y) => y.id === '6'); x?.payments.push({ id: 'ailleurs', date: d, amount: 60.5, method: 'cheque', accountId: 'biat' }); }, jour());
    await p.locator(`${M}#ok`).click();
    await dit(p).toContain('FA-6 (Vernis du Cap) vient d\'être réglée ailleurs : elle est décochée. Vérifie le total, puis enregistre.');
    expect([await total(p), await coche(p, 'FA-6').isDisabled(), (await reglements(a))['3']]).toEqual(['1 pièce, 1 fournisseur · 3 535,300 DT', true, []]);
    await p.locator(`${M}#ok`).click();
    await titre(p).toBe(`Ordre de virement · ${fr(jour())}`);
    await fermer(p);
    expect(await p.locator('#la-choix .barre-choix').count()).toBe(0);
    await expect.poll(async () => (await reglements(a))['3'], { timeout: 10_000 }).toMatchObject([{ amount: 3535.3, accountId: 'att', reference: ref(jour()) }]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('pointé, clôturé, sans réseau, en lecture : le geste est retenu, et la raison est dite', async () => {
    const ordre = (id: string, le: string) => ({ id, le, nom: 'Papeterie du Lac', rib: RIB_PAP, banque: 'BIAT', compteRib: RIB_CO, compteBanque: 'BIAT', total: 60.5 });
    const paye = (id: string, le: string, plus: Record<string, unknown> = {}) => [{ id: `r-${id}`, date: le, amount: 60.5, method: 'virement', accountId: 'biat', reference: ref(le), ordre: ordre(`o-${id}`, le), ...plus }];
    const mois = `${jour(-35).slice(0, 7)}-15`;
    const a = await menuiserie([achat('7', 's1', 50, -3, { payments: paye('7', jour(-3), { reconciled: true }) }), achat('8', 's1', 50, -2, { payments: paye('8', mois) })]);
    const fin = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).toISOString().slice(0, 10);
    expect((await t.api('POST', `/entreprises/${a.ent}/dossier-v10`, a.jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: fin }] })).motif).toBeUndefined();
    const { cx, p, erreurs } = await t.ouvrir(a, '#/tresorerie', ORDINATEUR);
    expect(await ordres(p)).toEqual([`${fr(jour(-3))} ${ref(jour(-3))} BIAT Papeterie du Lac 60,500 DT`, `${fr(mois)} ${ref(mois)} BIAT Papeterie du Lac 60,500 DT`]);
    await menu(p, '#tr-ordres tbody tr', /Défaire l'ordre/);
    await toast(p).toContain('Le règlement de FA-7 est déjà pointé sur ton relevé : la banque a fait ce virement. Dépointe-le d\'abord');
    await menu(p, '#tr-ordres tbody tr:nth-child(2)', /Défaire l'ordre/);
    await titre(p).toBe('Période clôturée');
    await dit(p).toContain(`Cet ordre de virement porte la date du ${fr(mois)}`);
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Compris' }).click();
    expect((await ordres(p)).length).toBe(2);
    // Un jour d'un mois clôturé : les règlements n'y entrent pas non plus.
    await t.aller(p, '#/achats', /Achats/);
    await p.locator('#la-virer').click();
    await titre(p).toBe('Payer par virement');
    await p.locator(`${M}.d-txt`).fill(fr(mois));
    await p.locator(`${M}.d-txt`).blur();
    await expect.poll(() => p.locator(`${M}[name=reference]`).inputValue()).toBe(`${ref(mois)}-2`);
    await p.locator(`${M}#ok`).click();
    await titre(p).toBe('Période clôturée');
    // « Changer la date » rend la fenêtre, le curseur sur le jour.
    await p.locator('#chg-date').click();
    await titre(p).toBe('Payer par virement');
    await p.keyboard.type(fr(jour()), { delay: 10 });
    await p.keyboard.press('Tab');
    await expect.poll(() => p.locator(`${M}[name=reference]`).inputValue()).toBe(ref(jour()));
    // Sans réseau : le règlement attend, pour ne jamais payer deux fois.
    await cx.setOffline(true);
    await p.locator(`${M}#ok`).click();
    await dit(p).toContain('Un règlement attend le réseau, pour ne jamais payer deux fois');
    await cx.setOffline(false);
    const r = await reglements(a);
    expect(['1', '2', '7', '8'].map((k) => r[k]?.length)).toEqual([0, 0, 1, 1]);
    expect(erreurs).toEqual([]);
    await cx.close();

    // Qui lit les achats sans les écrire : l'ordre se regarde, rien ne se paie ni ne se défait.
    const email = `virement-lecture-${Date.now()}@exemple.tn`, motDePasse = 'Un-bon-mot-de-passe';
    await t.api('POST', '/inscription', undefined, { email, nom: 'Hela Lecture', motDePasse });
    const jeton = String((await t.api('POST', '/connexion', undefined, { email, motDePasse, appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
    await t.api('POST', '/invitations/accepter', jeton, { jeton: String((await t.api('POST', `/entreprises/${a.ent}/invitations`, a.jeton, { email, roles: ['lecture'] })).jeton) });
    const lit = await t.ouvrir({ jeton, ent: a.ent }, '#/tresorerie', ORDINATEUR);
    await lit.p.locator('#tr-ordres tbody tr').first().click();
    await titre(lit.p).toBe(`Ordre de virement · ${fr(jour(-3))}`);
    expect([await lit.p.locator('#vi-defaire').count(), await lit.p.locator('#vi-csv').count()]).toEqual([0, 1]);
    await fermer(lit.p);
    await t.aller(lit.p, '#/achats', /Achats/);
    expect([await lit.p.locator('#payables').count(), await lit.p.locator('#la-virer').count()]).toEqual([1, 0]);
    expect(lit.erreurs).toEqual([]);
    await lit.cx.close();
  }, 180_000);

  it('au téléphone : tout se touche, rien ne dépasse', async () => {
    const a = await menuiserie();
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achats', IPHONE);
    await p.locator('#la-virer').scrollIntoViewIfNeeded();
    const virer = await boite(p.locator('#la-virer'));
    expect(virer.grand).toBeGreaterThanOrEqual(43.5);
    expect(virer.large).toBeGreaterThan(IPHONE.largeur * 0.8);
    await photo(p, 'virement-8-telephone-achats');
    await p.locator('#la-virer').tap();
    await titre(p).toBe('Payer par virement');
    await photo(p, 'virement-9-telephone');
    await coche(p, 'Bois').tap();
    await ligne(p, 'Bois').locator('[data-vi-ouvre]').tap();
    for (const v of [p.locator('[data-vi] .check').first(), p.locator('[data-vi-ouvre]').first(), p.locator('[data-vi-rib]').first(), p.locator(`${M}#ok`), p.locator('#vi-voir')]) expect((await boite(v)).grand).toBeGreaterThanOrEqual(43.5);
    expect(await p.locator('#modal-root .modal').last().evaluate((e) => [...e.querySelectorAll<HTMLElement>('*')].filter((x) => x.offsetParent && x.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((x) => x.className || x.tagName))).toEqual([]);
    await photo(p, 'virement-10-telephone-partie');
    await p.locator(`${M}#ok`).scrollIntoViewIfNeeded();
    await photo(p, 'virement-11-telephone-bas');
    await p.locator(`${M}#ok`).tap();
    await titre(p).toBe(`Ordre de virement · ${fr(jour())}`);
    await photo(p, 'virement-12-telephone-ordre');
    await fermer(p);
    await expect.poll(async () => Object.values(await reglements(a)).flat().length, { timeout: 10_000 }).toBe(3);
    await t.aller(p, '#/tresorerie', /Trésorerie/);
    await p.locator('#tr-ord').scrollIntoViewIfNeeded();
    await photo(p, 'virement-13-telephone-liste');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
