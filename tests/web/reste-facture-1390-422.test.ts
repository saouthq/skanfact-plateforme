// L'encadré vert d'une facture de VENTE, au bureau (1.390.422, la jumelle du constat 106) : après un acompte reçu ou un avoir, il
// annonçait encore « Net à payer 238,000 » à côté du reste de 68,000 DT. Il dit le chemin et le chiffre qui reste, le même que
// partout ; une facture que rien n'a touchée, et une pièce qu'on écrit, gardent leur « Net à payer ».

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { jour, monterTelephone, net, ORDINATEUR, photo } from './outils-telephone.ts';

const texte = async (p: Page, ou: string) => net((await p.locator(ou).textContent()) ?? '');
const encadre = async (p: Page) => ({ mot: await texte(p, '#totals .ed-net .k'), montant: await texte(p, '#totals .ed-net .v b'),
  moins: (await p.locator('#totals tr.ed-moins').evaluateAll((l) => l.map((tr) => [...tr.children].map((c) => c.textContent).join(' ')))).map(net) });

// Le client, choisi à la souris sur une facture neuve (« Pour qui ? »).
const choisirClient = async (p: Page, nom: string) => {
  await p.locator('#ed-pq-q').fill(nom);
  await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
  await expect.poll(() => p.locator('#ed-pourqui').isHidden(), { timeout: 5_000 }).toBe(true);
};

describe('l\'encadré d\'une facture dit ce qui reste', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { t = await monterTelephone('reste'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const rafika = { id: 'c-rafika', name: 'Rafika Khelil', address: 'Rue de Marseille, Ben Arous' };
  const ligne = (label: string, qty: number, unitPrice: number) => ({ label, description: '', qty, unit: 'h', unitPrice, vatRate: 19 });

  it('l\'acompte reçu et l\'avoir viennent en moins, chacun à sa ligne ; une facture neuve garde son net', async () => {
    const a = await t.artisan([['clients', rafika]]);
    const facture = (id: string, qte: number) => t.emettre(a, { id, type: 'facture', date: jour(), clientId: 'c-rafika', lines: [ligne('Dépannage', qte, 25)] }, rafika, (qte * 29.75).toFixed(3));
    await facture('neuve', 4); await facture('acompte', 8); await facture('soldee', 2);
    const corrigee = await facture('corrigee', 5);
    await t.regler(a, 'acompte', 170); await t.regler(a, 'soldee', 59.5);
    const avoir = await t.emettre(a, { id: 'av1', type: 'avoir', date: jour(), clientId: 'c-rafika', creditOf: 'corrigee', creditOfNumber: corrigee, creditReason: 'Erreur', lines: [ligne('Dépannage', 3, 25)] }, rafika, '89.250');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/neuve', ORDINATEUR);
    const lu = async (id: string) => { await t.aller(p, `#/doc/${id}`, /^FAC-/); await p.locator('#totals .ed-net').waitFor(); await p.waitForTimeout(300); return encadre(p); };
    expect(await lu('neuve')).toEqual({ mot: 'Net à payer', montant: '119,000', moins: [] });
    await photo(p, 'reste-1-neuve');
    const x = await lu('acompte');
    await photo(p, 'reste-2-acompte');
    expect(x).toEqual({ mot: 'Reste à payer', montant: '68,000', moins: ['Déjà reçu − 170,000'] });
    const y = await lu('corrigee');
    await photo(p, 'reste-3-avoir');
    expect(y).toEqual({ mot: 'Reste à payer', montant: '59,500', moins: [`Avoir ${avoir} − 89,250`] });
    const z = await lu('soldee');
    await photo(p, 'reste-4-soldee');
    expect(z).toEqual({ mot: 'Reste à payer', montant: '0,000', moins: ['Déjà reçu − 59,500'] });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('une facture écrite à la main dit l\'acompte déjà facturé à ce client sur un devis ouvert, et mène au devis', async () => {
    const devis = { id: 'dv1', type: 'devis', number: 'DEV-2026-001', status: 'accepté', date: jour(-3), clientId: 'c-rafika', subject: 'Salle d\'eau', createdAt: 1, discountRate: 0, withholdingRate: 0, payments: [], lines: [ligne('Carrelage posé', 10, 100)] };
    const sidi = { id: 'c-autre', name: 'Hôtel Sidi', address: 'Sousse' };
    const a = await t.artisan([['clients', rafika], ['clients', sidi], ['documents', devis], ['documents', { ...devis, id: 'dv2', number: 'DEV-2026-002', clientId: 'c-autre' }]]);
    const acompte = await t.emettre(a, { id: 'fa1', type: 'facture', date: jour(-2), clientId: 'c-rafika', fromQuoteId: 'dv1', fromQuoteNumber: 'DEV-2026-001', deposit: { percent: 30, quoteId: 'dv1', quoteNumber: 'DEV-2026-001' },
      lines: [{ ...ligne('Acompte 30 % sur le devis DEV-2026-001', 1, 300), noDiscount: true }] }, rafika, '357.000');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/facture', ORDINATEUR);
    const bandeau = p.locator('#ed-bandeaux .bandeau');
    await choisirClient(p, 'Rafika Khelil');
    await expect.poll(async () => net((await bandeau.allTextContents()).join(' | ')), { timeout: 10_000 })
      .toContain(`Rafika Khelil a déjà un acompte facturé : 357,000 DT${acompte}, sur le devis DEV-2026-001. Cette facture ne le déduit pas.`);
    await photo(p, 'reste-5-acompte-client');
    await bandeau.getByRole('button', { name: 'Voir le devis' }).click();
    await p.getByRole('button', { name: 'Quitter sans enregistrer' }).click();
    await p.locator('#view h1').filter({ hasText: /DEV-2026-001/ }).first().waitFor({ timeout: 15_000 });
    // De là, le geste vert est le solde, acompte déduit ; et la facture de solde, elle, n'a plus rien à signaler.
    await p.locator('#view .ed-geste #settle, #view .ed-geste #settle2').first().click();
    await p.locator('#modal-root .modal .btn-primary').click();
    await expect.poll(async () => net((await bandeau.allTextContents()).join(' | ')), { timeout: 10_000 }).toContain('Solde du devis DEV-2026-001');
    expect(net((await bandeau.allTextContents()).join(' | '))).not.toContain('a déjà un acompte facturé');
    expect(erreurs).toEqual([]);
    await cx.close();
    // Un autre client, dont le devis est déjà facturé en entier après son acompte, n'a plus rien d'ouvert : aucun bandeau.
    await t.emettre(a, { id: 'fa2', type: 'facture', date: jour(-2), clientId: 'c-autre', fromQuoteId: 'dv2', fromQuoteNumber: 'DEV-2026-002', deposit: { percent: 30, quoteId: 'dv2', quoteNumber: 'DEV-2026-002' },
      lines: [{ ...ligne('Acompte 30 % sur le devis DEV-2026-002', 1, 300), noDiscount: true }] }, sidi, '357.000');
    await t.emettre(a, { id: 'fa3', type: 'facture', date: jour(-1), clientId: 'c-autre', fromQuoteId: 'dv2', fromQuoteNumber: 'DEV-2026-002', lines: [ligne('Carrelage posé', 10, 100)] }, sidi, '1190.000');
    const autre = await t.ouvrir(a, '#/doc/new/facture', ORDINATEUR);
    await choisirClient(autre.p, 'Hôtel Sidi');
    await autre.p.waitForTimeout(400);
    expect(await autre.p.locator('#ed-bandeaux .bandeau').count()).toBe(0);
    await autre.cx.close();
  }, 150_000);
});
