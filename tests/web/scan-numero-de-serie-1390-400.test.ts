// Scanner un numéro de série (1.390.400, demande de Skander ; docs/scannette.md). Sa fiche propose « Facturer cet appareil » à qui vend, le commercial
// comme le propriétaire ; sur une facture ou un bon qu'on écrit, l'article s'ajoute et cette unité-là part avec la pièce. Et ce que chaque rôle lit de la
// fiche d'un article : jamais un coût, ni un geste que son rôle n'a pas.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, scannette, type Obj } from './atelier-ventes.ts';

const ECRAN = '6194100002041';

describe('un numéro de série scanné', () => {
  const a = atelier('scan-serie-1390-400');
  const objets: [string, Obj][] = [
    ['clients', { id: 'c1', name: 'Hôtel Les Palmiers' }], ['clients', { id: 'c2', name: 'Yasmine Déco' }], ['suppliers', { id: 'f1', name: 'Informatique du Sahel' }],
    ['catalog', { id: 'ecran', label: 'Écran 27 pouces', code: ECRAN, unit: 'u', unitPrice: 600, unitCost: 413, vatRate: 19, tracked: true, serialized: true, warrantyMonths: 24, initialQty: 4, initialCost: 413, initialDate: jourDe(-30), minStock: 6 }],
    ...['SN-2026-001', 'SN-2026-002', 'SN-2026-003', 'SN-2026-004'].map((serial, i): [string, Obj] => ['serials', { id: `s${i + 1}`, itemId: 'ecran', serial, status: 'stock', inDate: jourDe(-30), warrantyMonths: 0, clientId: '', outDate: '', outDocId: '' }]),
  ];
  const fiche = (p: Page) => async (sel = '') => net(await p.locator(`#modal-root .scan-fiche ${sel}`).first().innerText().catch(() => ''));
  const gestes = (p: Page) => p.locator('#modal-root .scan-fiche .sf-gestes button, #modal-root .scan-fiche .modal-actions .btn-primary').evaluateAll((l) => l.map((b) => (b as HTMLElement).innerText.trim()));
  const series = (p: Page) => async () => net(await p.locator('#lines .ed-series').first().innerText().catch(() => ''));
  const quantites = (p: Page) => p.locator('#lines input[data-k=qty]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value));
  const pour = async (p: Page, nom: string) => { await p.locator('#ed-pq-q').fill(nom); await p.locator('#ed-pq-liste [role=option][data-cl]').filter({ hasText: nom }).first().click(); };
  const decor = async (qui: string) => {
    const { jeton } = await a.personne(qui);
    const e = await a.entreprise(jeton, { societe: { name: 'Bureautique Yasmine' }, objets });
    const membre = async (nom: string, role: string) => {
      const m = await a.personne(nom), inv = String((await a.api('POST', `/entreprises/${e.ent}/invitations`, jeton, { email: m.email, roles: [role] })).corps.jeton);
      expect((await a.api('POST', '/invitations/accepter', m.jeton, { jeton: inv })).statut).toBe(200);
      return m.jeton;
    };
    const unite = async (id: string) => { const x = (await e.objet('serials', id))?.contenu as Obj; return [x.status, x.clientId, x.warrantyMonths]; };
    return { jeton, ...e, membre, unite };
  };

  it('« Facturer cet appareil », puis scanner les autres : chacun part avec la facture, une fois', async () => {
    const { jeton, ent, unite, objet } = await decor('ines');
    const { p, cx, aller, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/clients');
    const scanner = await scannette(cx, p), lue = fiche(p), numeros = series(p);
    await scanner('SN-2026-001');
    await expect.poll(() => lue('h2'), { timeout: 10_000 }).toBe('N° SN-2026-001');
    expect(await gestes(p)).toEqual(['Voir l\'article', 'Modifier ce numéro', 'Facturer cet appareil']);
    // L'unité n'en dit rien ; elle prendra la garantie de son article le jour de la vente.
    expect(await lue('.sf-lignes')).toMatch(/Garantie 24 mois à partir de la vente$/);
    await photo('1-fiche');
    await p.locator('#sf-facturer').click();
    await expect.poll(numeros, { timeout: 10_000 }).toBe('Numéros de série · 1 choisi sur 1 SN-2026-001 Changer…');
    expect(await quantites(p)).toEqual(['1']);
    // Un deuxième appareil : la ligne en compte deux. Le même, relu : dit, et rien ne change.
    await scanner('SN-2026-002');
    expect([await quantites(p), await numeros()]).toEqual([['2'], 'Numéros de série · 2 choisis sur 2 SN-2026-001 SN-2026-002 Changer…']);
    await scanner('SN-2026-002');
    expect([await toast(), await quantites(p)]).toEqual(['Le numéro SN-2026-002 est déjà sur cette pièce.', ['2']]);
    // Le code de l'article, puis son numéro : l'appareil attendu prend la place, il ne s'en ajoute pas un quatrième.
    await scanner(ECRAN);
    expect([await quantites(p), await numeros()]).toEqual([['3'], 'Numéros de série · 2 choisis sur 3 SN-2026-001 SN-2026-002 Choisir celui qui manque…']);
    await scanner('SN-2026-003');
    expect([await quantites(p), await numeros()]).toEqual([['3'], 'Numéros de série · 3 choisis sur 3 SN-2026-001 SN-2026-002 SN-2026-003 Changer…']);
    // Le curseur est dans la barre : la liste que le code y a ouverte ne reste pas sur la ligne.
    expect([await p.evaluate(() => document.activeElement?.id), await p.locator('.aj-pop').count()]).toEqual(['ed-ajout', 0]);
    await photo('2-facture');
    // Tout s'enregistre avec le client : la facture, et ses trois appareils, sous la garantie de l'article.
    await pour(p, 'Hôtel Les Palmiers');
    await expect.poll(async () => [await unite('s1'), await unite('s2'), await unite('s3')], { timeout: 15_000 }).toEqual([1, 2, 3].map(() => ['vendu', 'c1', 24]));
    const facture = String((await objet('serials', 's1'))?.contenu.outDocId);
    expect((await objet('documents', facture))?.contenu.lines).toMatchObject([{ itemId: 'ecran', qty: 3 }]);
    expect(await numeros()).toContain('3 choisis sur 3');

    // Ailleurs, il est pris : un bon de livraison ne le prend pas, et sa fiche mène à la facture.
    await aller('#/doc/new/livraison');
    await p.locator('#ed-ajout').waitFor({ timeout: 10_000 });
    await scanner('SN-2026-001');
    expect([await toast(), await quantites(p)]).toEqual(['Le numéro SN-2026-001 est réservé sur un brouillon (Hôtel Les Palmiers) : rien n\'est ajouté.', []]);
    // Un devis ne fait partir aucun appareil : l'article seul.
    await aller('#/doc/new/devis');
    await p.locator('#ed-ajout').waitFor({ timeout: 10_000 });
    await scanner('SN-2026-004');
    expect(await quantites(p)).toEqual(['1']);
    await p.waitForTimeout(300);
    expect(await unite('s4')).toEqual(['stock', '', 0]);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('le commercial aussi : l\'appareil part avec sa facture, et avec son bon de livraison', async () => {
    const { ent, unite, membre } = await decor('salma');
    const { p, cx, aller, photo, erreurs, toast } = await a.ouvrir(await membre('sami', 'commercial'), ent, '#/clients');
    const scanner = await scannette(cx, p), lue = fiche(p), numeros = series(p);
    await scanner('SN-2026-001');
    await expect.poll(() => lue('h2'), { timeout: 10_000 }).toBe('N° SN-2026-001');
    // La fiche de l'unité n'est pas à lui ; la vendre, si.
    expect(await gestes(p)).toEqual(['Voir l\'article', 'Facturer cet appareil']);
    await photo('3-commercial');
    await p.locator('#sf-facturer').click();
    await expect.poll(numeros, { timeout: 10_000 }).toBe('Numéros de série · 1 choisi sur 1 SN-2026-001 Changer…');
    await pour(p, 'Yasmine Déco');
    await expect.poll(() => unite('s1'), { timeout: 15_000 }).toEqual(['vendu', 'c2', 24]);
    expect(await toast()).not.toMatch(/refus|pas pris|n'a pas/i);
    // Un bon de livraison : l'appareil sort quand le bon s'enregistre.
    await aller('#/doc/new/livraison');
    await p.locator('#ed-ajout').waitFor({ timeout: 10_000 });
    await scanner('SN-2026-002');
    await expect.poll(numeros, { timeout: 5_000 }).toBe('Numéros de série · 1 choisi sur 1 SN-2026-002 Changer…');
    expect(await unite('s2')).toEqual(['stock', '', 0]);
    await pour(p, 'Hôtel Les Palmiers');
    await p.locator('#save').click();
    await expect.poll(() => unite('s2'), { timeout: 15_000 }).toEqual(['vendu', 'c1', 24]);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('chaque rôle lit de la fiche ce que ses pages montrent : le prix pour tous, jamais le coût', async () => {
    const { ent, membre } = await decor('hela');
    const vus: Record<string, unknown> = {};
    for (const [nom, role] of [['sami', 'commercial'], ['walid', 'magasinier'], ['mouna', 'caissier']] as const) {
      const { p, cx, photo, erreurs } = await a.ouvrir(await membre(nom, role), ent, '#/dashboard');
      const scanner = await scannette(cx, p), lue = fiche(p);
      await p.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
      await scanner(ECRAN);
      await expect.poll(() => lue('h2'), { timeout: 10_000 }).toBe('Écran 27 pouces');
      expect(await lue(), role).not.toMatch(/413|marge|coût|achat/i);
      vus[role] = [await lue('.sf-chiffres'), await lue('.sf-lignes'), await gestes(p)];
      await photo(`4-${role}`);
      expect(erreurs, role).toEqual([]);
      await cx.close();
    }
    // La même fiche pour tous ; les gestes sont ceux que le rôle a sur ses pages, l'étape suivante en dernier.
    const dit = ['Prix TTC 714,000 DT 600,000 DT HT · l\'unité En stock 4 unités seuil d\'alerte : 6', 'Numéros SN-2026-001 SN-2026-002 SN-2026-003 SN-2026-004'];
    expect(vus).toEqual({
      commercial: [...dit, ['Imprimer l\'étiquette', 'Ouvrir la fiche', 'Facturer']],
      magasinier: [...dit, ['Imprimer l\'étiquette', 'Ouvrir la fiche', 'Mouvement de stock']],
      caissier: [...dit, ['Imprimer l\'étiquette', 'Ouvrir la fiche']],
    });
  }, 120_000);
});
