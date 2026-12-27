// (1.390.422, constats 105 et 106 de Skander) Un acompte est déjà parti chez le fournisseur et n'est déduit d'aucune facture :
//   - la facture qu'on saisit le dit avant d'enregistrer, « Le déduire » l'ôte du reste à payer, et l'enregistrement le rattache ;
//   - une facture déjà rangée le dit en bandeau, et la fenêtre du règlement aussi : le déduire la rouvre sur ce qui reste ;
//   - plusieurs acomptes se choisissent (celui d'une autre commande reste libre) ;
//   - l'encadré vert, le bouton et le pied du téléphone disent le même chiffre : ce qui reste à payer, chaque déduction en ligne.
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Obj = Record<string, unknown>;
let t: Awaited<ReturnType<typeof monterTelephone>>;
beforeAll(async () => { t = await monterTelephone('acompte-oublie'); }, 120_000);
afterAll(async () => { await t?.fermer(); });

const ligne = (ht: number) => ({ label: 'Peaux tannées', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge' });
const piece = (id: string, kind: string, number: string, ht: number, plus: Obj = {}): [string, Obj] => ['purchases', { id, kind, number, date: jour(-5), supplierId: 's-cuir', currency: 'DT', fees: 0,
  withholdingRate: 0, createdAt: Date.now(), payments: [], achatLie: '', lines: [ligne(ht)], ...plus }];
const verse = (id: string, amount: number) => ({ payments: [{ id, date: jour(-5), amount, method: 'virement' }] });
const tannerie: [string, Obj] = ['suppliers', { id: 's-cuir', name: 'Tannerie du Cap Bon', matricule: '1234567L/A/M/000' }];
const texte = async (p: Page, sel: string) => net((await p.locator(sel).first().innerText().catch(() => '')) || '');
const achats = async (a: Artisan) => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Array<{ collection: string; cle: string; contenu: Obj }>)
  .filter((o) => o.collection === 'purchases').map((o) => ({ ...o.contenu, id: o.cle }) as Obj);
const encadre = async (p: Page) => ({ mot: net((await p.locator('#b-totals .ed-net .k').textContent()) ?? ''), montant: await texte(p, '#b-totals .ed-net .v b'),
  moins: (await p.locator('#b-totals tr.ac-neg').allInnerTexts()).map(net) });

describe('1.390.422 : l\'acompte déjà versé ne se paie pas une seconde fois', () => {
  it('la facture neuve le dit, le déduit, et l\'enregistrement le rattache', async () => {
    const a = await t.artisan([tannerie, piece('ac-1', 'acompte', 'AC-88', 268.5, verse('r1', 319.515))]);
    const { p, cx, erreurs } = await t.ouvrir(a, '#/achat/new', ORDINATEUR);
    await p.locator('#ac-main').click();
    await p.locator('[data-combo=supplierId] .combo-btn').click();
    await p.locator('[data-combo=supplierId] .combo-q').fill('Tannerie');
    await p.locator('[data-combo=supplierId] .combo-list [role=option]').first().click();
    await p.locator('[name=number]').first().fill('TCB-2041');
    await p.locator('#b-lines input[data-k=label]').first().fill('Peaux tannées');
    await p.locator('#b-lines input[data-k=unitPrice]').first().fill('895');
    await p.locator('#b-lines input[data-k=unitPrice]').first().press('Tab');
    await expect.poll(() => texte(p, '#ac-avant')).toContain('Tu lui as déjà versé 319,515 DT d\'acompte (AC-88), pas encore déduit');
    await expect.poll(() => encadre(p)).toEqual({ mot: 'Net à payer au fournisseur', montant: '1 065,050', moins: [] });
    await photo(p, 'acompte-oublie-1-neuve');
    await p.locator('[data-avant=acompte]').click();
    await expect.poll(() => encadre(p)).toEqual({ mot: 'Reste à payer au fournisseur', montant: '745,535', moins: ['Acompte AC-88 déduit − 319,515'] });
    expect(await texte(p, '#ac-avant')).toContain('Acompte AC-88 déduit : 319,515 DT en moins');
    // On peut revenir dessus, puis le déduire pour de bon.
    await p.locator('[data-avant=pas-acompte]').click();
    await expect.poll(async () => (await encadre(p)).montant).toBe('1 065,050');
    await p.locator('[data-avant=acompte]').click();
    await photo(p, 'acompte-oublie-2-deduit');
    await p.locator('#save').click();
    await expect.poll(() => texte(p, '#ac-phrase-regler')).toContain('Tu paies 745,535 DT');
    expect(await encadre(p)).toEqual({ mot: 'Reste à payer au fournisseur', montant: '745,535', moins: ['Acompte AC-88 déduit − 319,515'] });
    expect(await p.locator('#ac-band-acompte').count()).toBe(0);
    await photo(p, 'acompte-oublie-3-rangee');
    await expect.poll(async () => { const l = await achats(a); const f = l.find((x) => x.number === 'TCB-2041'); return !!f && l.find((x) => x.id === 'ac-1')?.achatLie === f.id && !('deduire' in f); }).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une facture déjà rangée : le bandeau, la fenêtre du règlement qui se rouvre sur le reste, et « Annuler »', async () => {
    const a = await t.artisan([tannerie, piece('ac-1', 'acompte', 'AC-88', 268.5, verse('r1', 319.515)), piece('ff', 'facture', 'TCB-2041', 895, { dueDate: jour(20) })]);
    const { p, cx, erreurs } = await t.ouvrir(a, '#/achat/ff', ORDINATEUR);
    await expect.poll(() => texte(p, '#ac-band-acompte')).toContain('Tu lui as déjà versé 319,515 DT d\'acompte');
    await photo(p, 'acompte-oublie-4-bandeau');
    await p.locator('#pay').click();
    await expect.poll(() => texte(p, '#spf-acompte')).toContain('sinon tu paies deux fois');
    expect(await p.locator('#spf [name=amount]').inputValue()).toMatch(/^1\s065,050$/);
    await photo(p, 'acompte-oublie-5-reglement');
    await p.locator('#spf-deduire').click();
    await expect.poll(async () => net(await p.locator('#spf [name=amount]').inputValue().catch(() => ''))).toBe('745,535');
    expect(await p.locator('#spf-acompte').count()).toBe(0);
    expect(await p.locator('#modal-root .modal').count()).toBe(1);
    await photo(p, 'acompte-oublie-6-reste');
    await p.locator('#modal-root [data-close]').first().click();
    // « Annuler » rend l'acompte libre ; le même geste existe depuis le bandeau.
    await p.locator('#toast-undo').click();
    await expect.poll(() => p.locator('#ac-band-acompte').count()).toBe(1);
    await expect.poll(async () => (await achats(a)).find((x) => x.id === 'ac-1')?.achatLie).toBe('');
    await p.locator('#ac-deduire').click();
    await expect.poll(async () => (await encadre(p)).montant).toBe('745,535');
    await expect.poll(async () => (await achats(a)).find((x) => x.id === 'ac-1')?.achatLie).toBe('ff');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un acompte et un avoir déduits : l\'encadré, le bouton et le téléphone disent le même reste', async () => {
    const a = await t.artisan([tannerie, piece('ff', 'facture', 'TCB-2041', 895, { dueDate: jour(20) }),
      piece('ac-1', 'acompte', 'AC-88', 268.5, { ...verse('r1', 319.515), achatLie: 'ff' }), piece('av-1', 'avoir', 'AV-12', 47.5, { achatLie: 'ff' })]);
    const { p, cx } = await t.ouvrir(a, '#/achat/ff', ORDINATEUR);
    await expect.poll(() => encadre(p)).toEqual({ mot: 'Reste à payer au fournisseur', montant: '689,010', moins: ['Acompte AC-88 déduit − 319,515', 'Avoir AV-12 déduit − 56,525'] });
    expect(await texte(p, '#ac-phrase-regler')).toContain('Tu paies 689,010 DT');
    // (1.390.441) La fenêtre du règlement le dit avec les mêmes mots que la page (elle disait « imputés »).
    await p.locator('#pay').click();
    await expect.poll(() => texte(p, '#modal-root .modal')).toContain('avoirs et acomptes déduits 376,040 DT · reste 689,010 DT');
    await p.locator('#modal-root [data-close]').first().click();
    await photo(p, 'acompte-oublie-7-reste');
    await cx.close();
    const tel = await t.ouvrir(a, '#/achat/ff', IPHONE);
    await expect.poll(() => texte(tel.p, '#ed-geste')).toContain('Reste à payer');
    expect(await texte(tel.p, '#ed-geste')).toContain('689,010');
    await tel.cx.close();
  }, 120_000);

  it('deux acomptes : on choisit celui de cette facture, l\'autre reste libre', async () => {
    const a = await t.artisan([tannerie, piece('ac-1', 'acompte', 'AC-88', 268.5, verse('r1', 319.515)), piece('ac-2', 'acompte', 'AC-91', 100, { subject: 'Commande de janvier' }),
      piece('ff', 'facture', 'TCB-2041', 895, { dueDate: jour(20) })]);
    const { p, cx } = await t.ouvrir(a, '#/achat/ff', ORDINATEUR);
    await expect.poll(() => texte(p, '#ac-band-acompte')).toContain('Tu lui as déjà versé 319,515 DT sur 2 acomptes');
    await p.locator('#ac-deduire').click();
    await p.locator('#ada-l').waitFor();
    expect(net((await p.locator('#ada-ok').textContent()) ?? '')).toBe('Déduire 438,515 DT');
    await photo(p, 'acompte-oublie-8-choix');
    await p.locator('#ada-l label').nth(1).click();
    await expect.poll(async () => net((await p.locator('#ada-ok').textContent()) ?? '')).toBe('Déduire 319,515 DT');
    await p.locator('#ada-ok').click();
    await expect.poll(async () => (await encadre(p)).montant).toBe('745,535');
    // L'autre reste libre : le bandeau le dit encore.
    expect(await texte(p, '#ac-band-acompte')).toContain('Un acompte de 119,000 DT est déjà saisi chez lui');
    await cx.close();
  }, 120_000);
});
