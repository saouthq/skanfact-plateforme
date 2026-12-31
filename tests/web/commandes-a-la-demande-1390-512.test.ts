// Les pages des commandes fournisseurs et des réceptions se demandent à leur première ouverture (1.390.512 ; docs/leger.md) : 113 Ko que chacun téléchargeait pour la page de quelques-uns.
// Ce qu'elles font est tenu par leurs essais (commandes, réceptions, étiquettes, brouillons) ; ici, seulement quand elles viennent, et sans réseau.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('commandes-512');
const FICHES: [string, Obj][] = [['suppliers', { id: 'sfax', name: 'Dépôt de Sfax' }], ['catalog', { id: 'pot', code: 'PT-4', label: 'Pot en terre', type: 'article', unit: 'pièce', unitPrice: 9, vatRate: 19, tracked: true, openingQty: 0 }]];
const COMMANDE: [string, Obj] = ['supplierOrders', { id: 'c1', type: 'commandeFournisseur', number: 'BCF-7', status: 'envoyée', date: jourDe(-6), dueDate: jourDe(2), supplierId: 'sfax',
  lines: [{ itemId: 'pot', label: 'Pot en terre', qty: 40, unit: 'pièce', unitPrice: 5, vatRate: 19 }] }];
const RECUE: [string, Obj] = ['receptions', { id: 'r1', orderId: 'c1', orderNumber: 'BCF-7', supplierId: 'sfax', status: 'brouillon', date: jourDe(0), lines: [{ itemId: 'pot', label: 'Pot en terre', qty: 40, unit: 'pièce', ligneCommande: 0, unitPrice: 5, vatRate: 19 }] }];
const gardes = (p: Page) => p.evaluate(async () => { const c = await caches.open('skanfact-ecrans-2'); return Promise.all(['relances.js', 'commandes.js'].map(async (f) => !!(await c.match(`/v10/${f}`, { ignoreSearch: true })))); });
const chez = async (qui: string, objets: [string, Obj][], hash = '#/dashboard') => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets: [...FICHES, ...objets], societe: { activity: 'commerce' } }), x = await a.ouvrir(jeton, e.ent, hash);
  const vus: string[] = []; x.p.on('request', (r) => { const m = /\/v10\/(commandes\.js)/.exec(r.url()); if (m?.[1]) vus.push(m[1]); });
  return { ...e, ...x, vus };
};

describe('1.390.512 : les commandes fournisseurs, demandées à leur page', () => {
  it('qui n\'a rien commandé ne les télécharge pas ; la page les demande une fois, puis ses trois écrans s\'ouvrent', async () => {
    const x = await chez('mehdi', []), { p } = x;
    // Les écrans que l'aide promet hors ligne viennent d'eux-mêmes ; celui-ci, seulement s'il y a une commande.
    await expect.poll(async () => (await gardes(p))[0], { timeout: 30_000 }).toBe(true);
    expect([(await gardes(p))[1], x.vus.length]).toEqual([false, 0]);
    await x.aller('#/commandesf');
    await p.locator('#view h1').filter({ hasText: 'Commandes fournisseurs' }).waitFor({ timeout: 20_000 });
    await x.aller('#/commandef/new');
    await p.locator('#cf-head').waitFor();
    expect(net(await p.locator('#view h1').innerText())).toContain('Nouvelle commande');
    expect(x.vus.length).toBe(1);
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);

  it('au dépôt, sans réseau, la livraison attendue se reçoit : la page est venue d\'elle-même sur l\'appareil', async () => {
    const x = await chez('hedi', [COMMANDE, RECUE]), { p } = x;
    await expect.poll(async () => (await gardes(p))[1], { timeout: 30_000 }).toBe(true);
    await x.cx.setOffline(true);
    await x.aller('#/reception/r1');
    await p.locator('#rec-valider').click({ timeout: 20_000 });
    await expect.poll(() => p.evaluate(() => (window as unknown as { __data: { receptions: { status: string }[] } }).__data.receptions[0]?.status)).toBe('validée');
    await x.aller('#/commandef/c1');
    await expect.poll(async () => net(await p.locator('#cf-frise').innerText().catch(() => ''))).toContain('40 sur 40');
    await x.cx.setOffline(false);
    await expect.poll(async () => (await x.lire()).filter((o) => o.collection === 'receptions').map((o) => o.contenu.status), { timeout: 40_000 }).toEqual(['validée']);
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);
});
