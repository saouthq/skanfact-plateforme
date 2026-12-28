// 1.390.470 — Deux constats de Skander (28/12/2026), à l'écran et à la date où il les a vus.
//   159 : Trésorerie › « Ce qui arrive » oubliait des dates (une seule par déclaration) et donnait à chacune un autre nom que la Comptabilité ;
//   156 : deux résultats pour la même année, l'un simplifié, l'autre des écritures : la marchandise reçue dont la facture n'est pas arrivée.
import type { Page } from 'playwright-core';
import { expect, it } from 'vitest';
import { monterStudio } from './atelier-mois.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { ouvrirLivre, ouvrirOnglet } from './livres.ts';

const a = atelier('constats-470');
const LE_24 = new Date('2026-12-24T10:00:00+01:00'), LE_15 = new Date('2027-01-15T10:00:00+01:00');
const texte = async (p: Page, quoi: string) => net(await p.locator(quoi).innerText());
const textes = async (p: Page, quoi: string) => (await p.locator(quoi).allInnerTexts()).map(net);

it('« Ce qui arrive » dit chaque déclaration de la période, sous le nom qu\'elle porte en Comptabilité', async () => {
  const e = await monterStudio(a, 'yasmine', { societe: { formeJuridique: 'morale' }, clos: '2026-07-31' });
  const { p, erreurs, cx, aller } = await e.ouvrir({ jour: LE_24 }, undefined, '#/tresorerie');
  await p.locator('#t-tabs button', { hasText: 'Ce qui arrive' }).click({ timeout: 20_000 });
  const periode = async (jours: number) => { await p.locator(`#t-days [data-days="${jours}"]`).click(); await expect.poll(() => p.locator(`#t-days [data-days="${jours}"]`).getAttribute('class')).toContain('active'); return textes(p, '.tr-fisc li'); };
  // Soixante jours : la déclaration de décembre, le 28 janvier, manquait à la liste alors que la courbe et le détail la comptaient.
  expect(await periode(60)).toEqual(['28/12/2026 Déclaration de novembre − 470,641 DT estimé', '28/12/2026 Acompte sur l\'impôt 2026 montant inconnu',
    '15/01/2027 CNSS du 4e trimestre − 2 142,135 DT estimé', '28/01/2027 Déclaration de décembre − 493,367 DT estimé']);
  expect((await periode(30)).map((x) => x.slice(0, 10))).toEqual(['28/12/2026', '28/12/2026', '15/01/2027']);
  expect((await periode(90)).at(-1)).toMatch(/^28\/02\/2027 Déclaration de janvier 2027 /);
  await p.locator('#t-tabs button', { hasText: 'Où j\'en suis' }).click();
  await expect.poll(() => texte(p, '#view')).toContain('Déclaration de novembre le 28/12/2026 estimée à 470,641 DT');
  // Les mêmes noms en Comptabilité (l'accueil, lui, est tenu par tests/moteur/echeances-periode-1390-470.test.ts).
  await aller('#/compta');
  await p.locator('#cm-arrive .cm-ec').first().waitFor({ timeout: 20_000 });
  const noms = (await textes(p, '#cm-arrive .cm-ec')).map((x) => x.replace(/^.*? (?=Déclaration|CNSS|Acompte)/, ''));
  for (const n of ['Déclaration de novembre', 'Acompte sur l\'impôt 2026', 'CNSS du 4e trimestre', 'Déclaration de décembre']) expect(noms).toContain(n);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('une marchandise reçue sans sa facture : « États financiers », « Résultat » et les écritures disent le même chiffre', async () => {
  const ligne = { label: 'Lampe murale', itemId: 'l', qty: 15, unit: 'pièce', unitPrice: 21, vatRate: 19, destination: 'stock', deductible: true };
  const recu: [string, Obj][] = [['catalog', { id: 'l', label: 'Lampe murale', unit: 'pièce', unitPrice: 60, unitCost: 21, vatRate: 19, tracked: true }],
    ['supplierOrders', { id: 'o1', type: 'commandeFournisseur', number: 'BCF-2026-001', status: 'envoyée', date: '2026-12-14', dueDate: '2026-12-20', supplierId: 's1', currency: 'DT', lines: [ligne] }],
    ['receptions', { id: 'r1', number: 'BR-2026-001', status: 'validée', date: '2026-12-20', supplierId: 's1', orderId: 'o1', orderNumber: 'BCF-2026-001', currency: 'DT', createdAt: 5, validatedTs: 6, lines: [{ ...ligne, ligneCommande: 0 }] }]];
  const e = await monterStudio(a, 'karim', { objets: recu });
  // Le 24 décembre, rien n'est encore écrit : la page le dit, refait le calcul, et mène au résultat simplifié.
  const v = await e.ouvrir({ jour: LE_24 });
  await v.p.locator('#c-tabs [data-tab="livres"]').click({ timeout: 20_000 });
  await v.p.locator('#c-plus').click();
  await v.p.locator('#modal-root .modal').last().getByRole('button', { name: 'Les ajouter', exact: true }).click();
  await ouvrirOnglet(v.p, 'etats');
  await v.p.locator('#c-year').selectOption('2026');
  await expect.poll(() => texte(v.p, '#et-attente'), { timeout: 15_000 }).toBe('Deux écritures d\'inventaire ne s\'écrivent qu\'au 31 décembre, et le résultat ci-dessus ne les compte pas encore : la variation du stock depuis le dernier inventaire'
    + ' (+ 315,000 DT : 315,000 DT sur l\'étagère, 0,000 DT au bilan) et la marchandise reçue dont la facture n\'est pas arrivée (315,000 DT). Le résultat simplifié les compte déjà : 2 531,671 DT + 315,000 DT − 315,000 DT = 2 531,671 DT.');
  await v.p.locator('#et-attente a').click();
  await expect.poll(() => v.p.locator('#c-sous [data-tab="resultat"]').getAttribute('class'), { timeout: 10_000 }).toContain('active');
  await expect.poll(() => texte(v.p, '#c-body')).toContain('2 531,671 DT');
  expect(v.erreurs).toEqual([]);
  // Le réglage part au serveur un instant après le clic : le poste du 15 janvier est un autre navigateur, il ne le lit que là.
  await expect.poll(async () => (await a.admin.query(`select contenu->'modules' ? 'compta.livres' ok from socle.dossier_v10 where entreprise = $1 and collection = '_racine' and cle = 'company'`, [e.ent])).rows[0]?.ok, { timeout: 20_000 }).toBe(true);
  await v.cx.close();

  // Le 15 janvier, l'exercice est fini et la facture n'est toujours pas là : les trois pages disent le même résultat.
  const { p, erreurs, cx } = await e.ouvrir({ jour: LE_15 });
  await ouvrirOnglet(p, 'etats');
  await p.locator('#c-year').selectOption('2026');
  await expect.poll(() => texte(p, '#et-resultat'), { timeout: 15_000 }).toBe('2 531,671 DT');
  expect(await p.locator('#et-attente').count()).toBe(0);
  expect(await texte(p, '#c-body')).toContain('408 Fournisseurs, factures non parvenues 315,000');
  await ouvrirOnglet(p, 'resultat');
  await expect.poll(() => texte(p, '#c-body')).toContain('2 531,671 DT');
  expect(await texte(p, '#c-body')).toContain('Sur un exercice terminé, ce résultat est celui des écritures, au millime.');
  await ouvrirLivre(p, 'ecritures', '2026-12');
  await expect.poll(() => texte(p, '#c-body')).toContain('FNP-2026 · Marchandise reçue sans facture au 31/12/2026');
  await ouvrirLivre(p, 'ecritures', '2027-01');
  await expect.poll(() => texte(p, '#c-body')).toContain('Reprise des factures non parvenues de 2026');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('en devise et en route : l\'arrondi a sa ligne, et l\'état du stock envoyé au cabinet porte ce qui arrive encore', async () => {
  const article: [string, Obj] = ['catalog', { id: 'l', label: 'Lampe murale', unit: 'pièce', unitPrice: 60, unitCost: 21, vatRate: 19, tracked: true }];
  const achat = (plus: Obj, ligne: Obj): [string, Obj] => ['purchases', { kind: 'facture', supplierId: 's1', fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [], ...plus, lines: [{ label: 'Lampe murale', itemId: 'l', vatRate: 19, destination: 'stock', deductible: true, ...ligne }] }];
  // 10 lampes à 11,174 € au cours de 3,41, arrivées ; 15 lampes à 21 facturées le 22 décembre, pas encore reçues.
  const e = await monterStudio(a, 'leila', { sansPaie: true, objets: [article, achat({ id: 'eur', number: 'EU-7', date: '2026-12-02', currency: 'EUR', exchangeRate: 3.41 }, { qty: 10, unitPrice: 11.174 }),
    achat({ id: 'route', number: 'PE-77', date: '2026-12-22', currency: 'DT', exchangeRate: 1, receptions: [] }, { qty: 15, unitPrice: 21, recue: true, origine: { commande: 'o9', ligne: 0 } })] });
  const cab = await a.personne('karim-cabinet'), cabinet = (await a.api('POST', '/cabinets', cab.jeton, { nom: 'Ben Salah Expertise' })).corps;
  const mandat = String((await a.api('POST', `/entreprises/${e.ent}/mandat`, e.moi.jeton, { codeCabinet: cabinet.code, perimetre: ['comptabilite'] })).corps.mandat);
  expect((await a.api('POST', `/cabinets/${String(cabinet.id)}/mandats/${mandat}/accepter`, cab.jeton)).statut).toBe(200);

  const { p, erreurs, cx, aller, toast } = await e.ouvrir({ jour: LE_15 });
  await ouvrirOnglet(p, 'resultat');
  await p.locator('#c-year').selectOption('2026');
  await expect.poll(() => texte(p, '#p-resultat')).toContain('Arrondis le coût d\'une pièce s\'arrête au millime − 0,004');
  const page = await texte(p, '#p-resultat'), resultat = /Résultat avant impôt.*?((?:− )?\d[\d ]*,\d{3}) DT/.exec(page)?.[1];
  expect(page).not.toContain('Marchandises sans article suivi');
  await p.locator('#c-plus').click();
  await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Les ajouter', exact: true }).click();
  await ouvrirOnglet(p, 'etats');
  await expect.poll(() => texte(p, '#et-resultat'), { timeout: 15_000 }).toBe(`${resultat} DT`);
  expect(await texte(p, '#c-body')).toContain('37 Stocks 696,030');

  await aller('#/stock');
  await p.locator('#st-tabs button[data-tab="inventaire"]').click({ timeout: 20_000 });
  await expect.poll(() => texte(p, '#etat-resume'), { timeout: 15_000 }).toBe('1 article en stock, 381,030 DT au coût moyen, et 315,000 DT facturés, encore en route');
  expect(await texte(p, '#etat-envoyer')).toBe('Envoyer l\'état du 31/12/2026');
  await p.locator('#etat-envoyer').click();
  await expect.poll(toast).toContain('est chez ton comptable : 1 article, 381,030 DT, et 315,000 DT facturés, encore en route.');
  // Son cabinet lit la même somme que ses livres, article par article puis facture par facture.
  const lu = async () => ((await a.api('GET', `/entreprises/${e.ent}/compta/inventaires/2026`, cab.jeton)).corps.duClient as Obj[] | undefined)?.[0];
  await expect.poll(async () => (await lu())?.total, { timeout: 15_000 }).toBe('696.03');
  expect(((await lu())?.lignes as Obj[]).map((l) => [l.libelle, l.quantite, l.valeur])).toEqual([['Lampe murale', '10', '381.03'], ['En route : facture PE-77 de Papeterie Essalem', '1', '315']]);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);
