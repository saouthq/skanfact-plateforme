// Le stock de départ entre dans son dépôt (1.390.514, manque n° 13 de la session vidéos ; docs/depots.md, « Un catalogue qui dit ses dépôts »).
// La colonne « Dépôt » d'un catalogue restait de côté : tout tombait au dépôt principal, et la seconde quantité d'un article écrit une fois par dépôt se perdait.
process.env.SKANFACT_A_VENIR = 'caisse,efacture,paiement';

import fs from 'node:fs';
import type { Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { classeurAvecPhotos, dezip, png } from '../classeur.ts';
import { atelier, enc, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('depots-514');
afterAll(() => { process.env.SKANFACT_A_VENIR = ''; });

const TEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const T = (rangees: (string | number)[][]) => rangees.map((r) => r.join('\t')).join('\n');
const TITRES = ['Référence', 'Désignation', 'Prix HT', 'Coût HT', 'Stock', 'Dépôt'];
const LISTE = T([TITRES, ['LN-1', 'Lanterne', 20, 8, 12, 'Tunis'], ['LN-1', 'Lanterne', 20, 8, 5, 'Sfax'], ['PT-4', 'Pot en terre', 6, 2, 30, 'Tunis'], ['MR-7', 'Miroir', 40, 15, 3, 'Sfax']]);
const article = (id: string, label: string, plus: Obj = {}): [string, Obj] => ['catalog', { id, code: '', label, unitPrice: 20, unitCost: 4, vatRate: 19, unit: 'pièce', tracked: true, initialQty: 0, initialCost: 0, initialDate: jourDe(-40), minStock: 0, nature: 'marchandises', ...plus }];
const chez = async (qui: string, objets: [string, Obj][], hash: string, opts: Record<string, unknown> = {}) => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets });
  return { ...e, jeton, ...await a.ouvrir(jeton, e.ent, hash, opts) };
};
type Chez = Awaited<ReturnType<typeof chez>>;
// Une casse d'une pièce, notée depuis un autre poste : un mouvement au dépôt dit.
const casser = async (x: Chez, itemId: string, depotId: string) => {
  const deja = (await x.lire()).find((o) => o.cle === 'casse'), contenu = { id: 'casse', createdAt: 1, date: jourDe(0), itemId, qty: -1, unitCost: '', source: 'casse', reference: '', note: '', depotId };
  expect((await a.api('POST', `/entreprises/${x.ent}/dossier-v10`, x.jeton, { changements: [{ collection: 'stockAdjustments', cle: 'casse', rang: deja?.rang ?? 900, revision: deja?.revision ?? null, contenu: enc(contenu) }] })).statut).toBe(200);
};
const vu = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
const coller = async (p: Page, texte: string) => { await p.locator('#imp-catalogue').click({ timeout: 20_000 }); await p.locator('#imp-texte').fill(texte); };
// Ce que le serveur garde : les dépôts et le nom du principal, puis chaque quantité, dite par son article et son dépôt.
const garde = async (x: Chez) => {
  const o = await x.lire(), de = (l: string) => o.filter((y) => y.collection === l).map((y) => y.contenu), depots = de('depots'), nom = (id: unknown) => String(depots.find((d) => d.id === id)?.nom ?? 'principal'), arts = de('catalog');
  return { principal: String(o.find((y) => y.collection === '_racine' && y.cle === 'depotPrincipalNom')?.contenu ?? ''), depots: depots.map((d) => String(d.nom)),
    stock: [...arts.filter((c) => c.initialQty).map((c) => `${String(c.label)} ${String(c.initialQty)} ${nom(c.depotInitial)}`), ...de('stockAdjustments').map((m) => `${String(arts.find((c) => c.id === m.itemId)?.label)} ${String(m.qty)} ${nom(m.depotId)} (${String(m.source)})`)].sort() };
};
const TOUT = { principal: 'Tunis', depots: ['Sfax'], stock: ['Lanterne 12 principal', 'Lanterne 5 Sfax (depart)', 'Miroir 3 Sfax', 'Pot en terre 30 principal'] };

describe('Le stock de départ dans son dépôt (1.390.514)', () => {
  it('la liste dit Tunis et Sfax : les dépôts se nomment et se créent, chaque quantité est au sien, et « Annuler » reprend tout', async () => {
    const x = await chez('leila', [], '#/catalogue'), { p } = x;
    await coller(p, LISTE);
    await p.locator('#imp-depots').waitFor();
    expect(await vu(p, '#modal-root .imp-bilan')).toBe('3 nouveaux articles · 1 ligne ajoute à son article la quantité d\'un autre dépôt');
    expect(await p.locator('#modal-root .imp-table tbody .badge').allInnerTexts()).toEqual(['entre', 'autre dépôt', 'entre', 'entre']);
    expect(await vu(p, '#imp-depots-z .check')).toBe('Ranger chaque quantité dans son dépôt : Tunis (2 lignes) et Sfax (2).');
    expect([await p.locator('#imp-principal').inputValue(), await vu(p, '#imp-depots-dit')]).toEqual(['tunis', 'Ton dépôt principal s\'appellera « Tunis » ; « Sfax » se crée. Tu les retrouves dans Stock › « Dépôts… ».']);
    await x.photo('1-import');
    await p.locator('#imp-ok').click();
    await expect.poll(x.toast).toContain('3 articles importés et 1 dépôt créé');
    await expect.poll(() => garde(x), { timeout: 20_000 }).toEqual(TOUT);
    await p.locator('#toast button').first().click();
    await expect.poll(x.toast).toContain('Import annulé');
    await expect.poll(() => garde(x), { timeout: 20_000 }).toEqual({ principal: '', depots: [], stock: [] });
    // Rouvert, l'écran dit le stock de chaque article, dépôt par dépôt.
    await coller(p, LISTE);
    await p.locator('#imp-ok').click();
    await expect.poll(() => garde(x), { timeout: 20_000 }).toEqual(TOUT);
    const id = (await x.lire()).find((o) => o.collection === 'catalog' && o.contenu.label === 'Lanterne')?.cle;
    await x.aller(`#/article/${id}`);
    await expect.poll(() => vu(p, '#art-depots')).toContain('Tunis 12');
    expect(await vu(p, '#art-depots')).toContain('Sfax 5');
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);

  it('le dépôt principal se choisit, ou aucun ; décochée, tout va au même endroit et les quantités s\'additionnent ; sans colonne de stock, elle le dit', async () => {
    const x = await chez('karim', [], '#/catalogue'), { p } = x;
    await coller(p, LISTE);
    await p.locator('#imp-principal').selectOption('sfax');
    await expect.poll(() => vu(p, '#imp-depots-dit')).toBe('Ton dépôt principal s\'appellera « Sfax » ; « Tunis » se crée. Tu les retrouves dans Stock › « Dépôts… ».');
    await p.locator('#imp-principal').selectOption('');
    await expect.poll(() => vu(p, '#imp-depots-dit')).toBe('« Tunis » et « Sfax » se créent. Tu les retrouves dans Stock › « Dépôts… ».');
    await p.locator('#imp-depots').uncheck();
    await expect.poll(() => vu(p, '#imp-depots-dit')).toBe('Tout va à ton dépôt principal, et les quantités d\'un même article s\'additionnent.');
    expect([await p.locator('#imp-principal').count(), await vu(p, '#imp-ok')]).toEqual([0, 'Importer 3 articles']);
    await p.locator('#imp-ok').click();
    await expect.poll(x.toast).toContain('3 articles importés');
    await expect.poll(() => garde(x), { timeout: 20_000 }).toEqual({ principal: '', depots: [], stock: ['Lanterne 12 principal', 'Lanterne 5 principal (depart)', 'Miroir 3 principal', 'Pot en terre 30 principal'] });
    await coller(p, T([['Désignation', 'Prix HT', 'Magasin'], ['Tapis', 90, 'Tunis']]));
    await expect.poll(() => vu(p, '#imp-depot-seul')).toBe('La colonne « Dépôt » dit où se trouve une quantité : sans colonne de stock, elle ne range rien.');
    await x.cx.close();
  }, 120_000);

  it('des articles déjà là, des dépôts déjà là : ce qui n\'a rien bougé prend son stock, le reste se dit', async () => {
    const x = await chez('nour', [['depots', { id: 'dsfax', nom: 'Magasin de Sfax' }], article('lan', 'Lanterne', { tracked: false }), article('pot', 'Pot en terre', { initialQty: 10, initialCost: 2 })], '#/catalogue'), { p } = x;
    // Le modèle à remplir demande le dépôt, et propose ceux d'ici.
    await p.locator('#imp-catalogue').click({ timeout: 20_000 });
    const [modele] = await Promise.all([p.waitForEvent('download'), p.locator('#imp-modele').click()]);
    const feuille = dezip(fs.readFileSync(await modele.path()))['xl/worksheets/sheet1.xml'] ?? '';
    expect([feuille.includes('>Dépôt<'), feuille.includes('Dépôt principal,Magasin de Sfax')]).toEqual([true, true]);
    await p.locator('#modal-root [data-close]').first().click();
    await coller(p, T([['Désignation', 'Stock', 'Dépôt'], ['Lanterne', 12, 'Dépôt principal'], ['Lanterne', 5, 'Sfax'], ['Pot en terre', 30, 'Dépôt principal'], ['Pot en terre', 7, 'Sfax']]));
    await expect.poll(() => vu(p, '#modal-root .imp-bilan')).toBe('2 articles existants : leurs cases vides seront remplies, stock de départ compris ; rien de rempli ne change · 1 ligne déjà dans ton catalogue, sans rien à ajouter');
    expect(await vu(p, '#imp-depots-z')).toBe('Chaque quantité va dans son dépôt : Dépôt principal (1 ligne) et Sfax (2). « Sfax » est ton « Magasin de Sfax ».');
    expect(await vu(p, '#modal-root .imp-notes')).toContain('Ligne 4 (Pot en terre) : le stock de départ n\'est pas repris');
    expect(await vu(p, '#imp-ok')).toBe('Mettre à jour 2 articles');
    await p.locator('#imp-ok').click();
    await expect.poll(x.toast).toContain('2 articles complétés');
    await expect.poll(() => garde(x), { timeout: 20_000 }).toEqual({ principal: '', depots: ['Magasin de Sfax'],
      stock: ['Lanterne 12 principal', 'Lanterne 5 Magasin de Sfax (depart)', 'Pot en terre 10 principal', 'Pot en terre 7 Magasin de Sfax (depart)'] });
    // « Annuler » rend les fiches comme elles étaient : la lanterne n'est plus suivie, et le dépôt d'avant reste.
    await p.locator('#toast button').first().click();
    await expect.poll(() => garde(x), { timeout: 20_000 }).toEqual({ principal: '', depots: ['Magasin de Sfax'], stock: ['Pot en terre 10 principal'] });
    expect((await x.lire()).find((o) => o.cle === 'lan')?.contenu.tracked).toBe(false);
    await x.cx.close();
  }, 120_000);

  it('sur la fiche d\'un article : son stock de départ dit son dépôt, et ne bouge plus une fois utilisé ; avec un seul dépôt, elle n\'en parle pas', async () => {
    const x = await chez('sami', [['depots', { id: 'dsfax', nom: 'Sfax' }], article('lan', 'Lanterne')], '#/article/lan'), { p } = x;
    await p.locator('#edit-item').click({ timeout: 20_000 });
    await p.locator('#kf [name=initialQty]').fill('9');
    expect(await p.locator('#kf [name=depotInitial] option').allInnerTexts()).toEqual(['Dépôt principal', 'Sfax']);
    await p.locator('#kf [name=depotInitial]').selectOption('dsfax');
    await p.locator('#kf [name=depotInitial]').evaluate((s) => { s.scrollIntoView({ block: 'center' }); });
    await x.photo('2-fiche');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => garde(x), { timeout: 20_000 }).toEqual({ principal: '', depots: ['Sfax'], stock: ['Lanterne 9 Sfax'] });
    await expect.poll(() => vu(p, '#art-depots')).toContain('Sfax 9');
    // Remis au dépôt principal, la fiche n'en garde pas la trace ; puis à Sfax de nouveau.
    const mettre = async (depot: string) => {
      await p.locator('#edit-item').click();
      await p.locator('#kf [name=depotInitial]').selectOption(depot);
      await p.locator('#modal-root #ok').click();
      await expect.poll(async () => (await x.lire()).find((o) => o.cle === 'lan')?.contenu.depotInitial ?? 'aucun', { timeout: 20_000 }).toBe(depot === 'principal' ? 'aucun' : depot);
    };
    await mettre('principal');
    await mettre('dsfax');
    await casser(x, 'lan', 'principal');
    const q = await x.cx.newPage(); await q.goto(p.url());
    await q.locator('#edit-item').click({ timeout: 20_000 });
    expect([await q.locator('#kf [name=depotInitial]').inputValue(), await q.locator('#kf [name=depotInitial]').isDisabled(), await q.locator('#kf [name=initialQty]').isDisabled()]).toEqual(['dsfax', true, true]);
    await q.locator('#kf [name=location]').fill('Étagère A');
    await q.locator('#modal-root #ok').click();
    await expect.poll(async () => (await x.lire()).find((o) => o.cle === 'lan')?.contenu.location, { timeout: 20_000 }).toBe('Étagère A');
    expect((await garde(x)).stock).toEqual(['Lanterne -1 principal (casse)', 'Lanterne 9 Sfax']);
    await x.cx.close();
    const seul = await chez('ines', [article('pot', 'Pot en terre')], '#/article/pot');
    await seul.p.locator('#edit-item').click({ timeout: 20_000 });
    await seul.p.locator('#kf [name=initialQty]').waitFor();
    expect(await seul.p.locator('#kf [name=depotInitial]').count()).toBe(0);
    await seul.cx.close();
  }, 120_000);

  it('« Revenir sur un import » : les quantités partent avec leurs articles, le dépôt aussi tant qu\'il ne sert pas', async () => {
    const x = await chez('rania', [article('deja', 'Tapis', { code: 'TP-9' })], '#/catalogue'), { p } = x;
    await coller(p, LISTE);
    await p.locator('#imp-ok').click();
    await expect.poll(async () => (await garde(x)).depots, { timeout: 20_000 }).toEqual(['Sfax']);
    const revenir = async () => { const q = await x.cx.newPage(); await q.goto(p.url()); await q.locator('#imp-catalogue').click({ timeout: 20_000 }); await q.locator('#imp-revenir').click(); await q.locator('#di-ok').waitFor(); return q; };
    // Une casse notée au dépôt de Sfax : le dépôt reste, avec ce qui l'y retient ; le tapis d'avant n'est pas de cet import.
    const sfax = (await x.lire()).find((o) => o.collection === 'depots')?.cle;
    await casser(x, 'deja', String(sfax));
    const un = await revenir();
    await expect.poll(() => vu(un, '#di-ok')).toBe('Retirer 3 articles');
    expect(await vu(un, '#di-restent')).toBe('1 dépôt reste : Sfax : des mouvements de stock y sont notés');
    await un.close();
    await casser(x, 'deja', 'principal');
    const deux = await revenir();
    await expect.poll(() => vu(deux, '#di-ok')).toBe('Retirer 3 articles et 1 dépôt');
    await deux.locator('#di-ok').click();
    await expect.poll(() => garde(x), { timeout: 20_000 }).toEqual({ principal: 'Tunis', depots: [], stock: ['Tapis -1 principal (casse)'] });
    await deux.locator('#toast button').first().click();
    await expect.poll(async () => { const g = await garde(x); return [g.depots, g.stock.length]; }, { timeout: 20_000 }).toEqual([['Sfax'], 5]);
    await x.cx.close();
  }, 120_000);

  // (1.390.513) Une cellule par article ou une par ligne : l'usine met la photo où elle veut.
  it('la photo d\'un article peut être sur la ligne de son second dépôt', async () => {
    const x = await chez('yosr', [], '#/catalogue'), { p } = x;
    await p.locator('#imp-catalogue').click({ timeout: 20_000 });
    const [f] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#imp-fichier').click()]);
    await f.setFiles({ name: 'stock.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: classeurAvecPhotos([['Désignation', 'Photo', 'Prix HT', 'Stock', 'Dépôt'], ['Lanterne', null, 20, 12, 'Tunis'], ['Lanterne', null, 20, 5, 'Sfax']], [{ r: 3, image: png([200, 60, 50]) }]) });
    await expect.poll(async () => net(await p.locator('#imp-photos-z').innerText()), { timeout: 20_000 }).toBe('Un article a sa photo dans ce fichier : la mettre sur sa fiche.');
    await p.locator('#imp-ok').click();
    await expect.poll(async () => { const c = (await x.lire()).filter((o) => o.collection === 'catalog').map((o) => o.contenu); return [c.length, !!c[0]?.photo]; }, { timeout: 30_000 }).toEqual([1, true]);
    await x.cx.close();
  }, 120_000);

  it('au téléphone : l\'encadré des dépôts tient dans l\'écran, et le choix se touche', async () => {
    const x = await chez('hedi', [], '#/catalogue', TEL), { p } = x;
    await p.locator('#imp-catalogue').tap({ timeout: 20_000 });
    await p.locator('#imp-texte').fill(LISTE);
    await p.locator('#imp-depots-z').waitFor();
    await p.locator('#imp-depots-z').scrollIntoViewIfNeeded();
    const boite = await p.evaluate(() => { const z = document.querySelector('#imp-depots-z') as HTMLElement, s = document.querySelector('#imp-principal') as HTMLElement, b = s.getBoundingClientRect(); return [z.scrollWidth - z.clientWidth, b.right <= document.documentElement.clientWidth, b.height]; });
    expect([Number(boite[0]) <= 1, boite[1], Number(boite[2]) >= 40]).toEqual([true, true, true]);
    await x.photo('3-telephone');
    await p.locator('#imp-ok').scrollIntoViewIfNeeded();
    await p.locator('#imp-ok').tap();
    await expect.poll(() => garde(x), { timeout: 20_000 }).toEqual(TOUT);
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);
});
