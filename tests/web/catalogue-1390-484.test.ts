// Le Catalogue (1.390.484) : l'onglet compte ce que sa liste montre. Importer, archiver, écrire un texte redessinent la liste seule ; l'onglet
// gardait son ancien chiffre jusqu'au rechargement de la page (« Articles 4 » au-dessus de « 10 articles »).
import type { Page } from 'playwright-core';
import { expect, it } from 'vitest';
import { atelier, net } from './atelier-ventes.ts';
import { ARTICLES, monterQuincaillerie } from './atelier-catalogue.ts';

const MODELE: [string, Record<string, unknown>] = ['templates', { id: 't1', name: 'Commande du mois', type: 'facture', subject: 'Livraison mensuelle', lines: [], discountRate: 0, notes: '' }];
const a = atelier('catalogue-484');
const onglet = async (p: Page, id: string) => net(await p.locator(`#cat-tabs [data-tab=${id}]`).innerText());
const pied = async (p: Page) => net(await p.locator('#list-wrap .pied-t b').innerText());

it('l\'onglet compte ce que sa liste montre, après un import, un archivage, un texte ajouté ou un modèle supprimé, sans recharger la page', async () => {
  const e = await monterQuincaillerie(a, 'olfa', { nu: true, articles: ARTICLES.slice(0, 4), objets: [MODELE] }), v = await e.ouvrir(), { p } = v;
  await p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
  expect([await onglet(p, 'presta'), await pied(p)]).toEqual(['Articles 4', '4 articles']);
  await p.locator('#imp-catalogue').click();
  await p.locator('#imp-texte').fill(['Désignation\tRéférence\tPrix HT', 'Bougeoir\tB-1\t12', 'Coussin\tC-2\t30', 'Tapis\tT-3\t240'].join('\n'));
  await p.locator('#imp-ok:not([disabled])').click();
  await p.locator('#imp-texte').waitFor({ state: 'detached', timeout: 15_000 });
  await expect.poll(() => pied(p), { timeout: 15_000 }).toBe('7 articles');
  expect(await onglet(p, 'presta')).toBe('Articles 7');
  // Archivé, il ne se vend plus : la liste et l'onglet le retirent ensemble. « Annuler » le rend aux deux.
  await p.locator('#list-wrap tr', { hasText: 'Bougeoir' }).locator('[data-rowmenu]').click();
  await p.locator('.row-menu').getByText('Archiver').click();
  await expect.poll(() => pied(p), { timeout: 15_000 }).toBe('6 articles');
  expect(await onglet(p, 'presta')).toBe('Articles 6');
  // Les textes prédéfinis, qui n'en avaient aucun.
  expect(await onglet(p, 'textes')).toBe('Textes prédéfinis');
  await p.locator('#cat-tabs [data-tab=textes]').click();
  await p.locator('#new-snip').click();
  await p.locator('#sf input[name=name]').fill('Garantie');
  await p.locator('#sf textarea[name=text]').fill('Garanti douze mois.');
  await p.locator('.modal #ok').click();
  await p.locator('#snip-wrap tbody tr').waitFor({ timeout: 10_000 });
  expect(await onglet(p, 'textes')).toBe('Textes prédéfinis 1');
  // Le seul modèle, supprimé : l'onglet ne dit plus « 1 » au-dessus de « Aucun modèle ».
  expect(await onglet(p, 'modeles')).toBe('Modèles de documents 1');
  await p.locator('#cat-tabs [data-tab=modeles]').click();
  await p.locator('#tpl-wrap tr[data-modele=t1]').click();
  await p.locator('#tf-del').click();
  await p.locator('#modal-root .modal').last().locator('#ok').click();
  await p.locator('#tpl-wrap').getByText('Aucun modèle').waitFor({ timeout: 10_000 });
  expect(await onglet(p, 'modeles')).toBe('Modèles de documents');
  expect(v.erreurs).toEqual([]);
  await v.cx.close();
}, 90_000);

it('un catalogue vide qui se remplit : « Nouvel article » devient le bouton de la page', async () => {
  const e = await monterQuincaillerie(a, 'rania', { nu: true, articles: [] }), v = await e.ouvrir(), { p } = v;
  const principal = () => p.locator('#new').evaluate((b) => b.classList.contains('btn-primary'));
  await p.locator('#cat-vide-imp').waitFor({ timeout: 20_000 });
  expect(await principal()).toBe(false);
  await p.locator('#cat-vide-imp').click();
  await p.locator('#imp-texte').fill(['Désignation\tRéférence\tPrix HT', 'Bougeoir\tB-1\t12'].join('\n'));
  await p.locator('#imp-ok:not([disabled])').click();
  await p.locator('#list-wrap tfoot').waitFor({ timeout: 15_000 });
  expect([await principal(), await p.locator('#ca .btn-primary, #cat-head .btn-primary').count()]).toEqual([true, 1]);
  await v.cx.close();
}, 60_000);
