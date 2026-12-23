// La relecture des ventes (1.390.391) : le lien d'un devis attend la dernière frappe ; dans un contrat, le prix suit la
// quantité et le client, sans promotion du moment ; décocher « exportation » rend à chaque ligne son taux.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, type Obj } from './atelier-ventes.ts';

describe('1.390.391 : la relecture des ventes', () => {
  const a = atelier('relecture-1390-391');
  const olive: Obj = { id: 'c-olive', name: 'Olive & Co', matricule: '1472583B/A/M/000', city: 'Tunis' };
  const devis = (id: string, plus: Obj): Obj => ({ id, type: 'devis', number: '', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c-olive', subject: 'Site', lines: [], discountRate: 0, applyStamp: false,
    withholdingRate: 0, currency: 'DT', exchangeRate: '', regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [], ...plus });

  it('le lien d\'un devis part avec la dernière frappe : il attend l\'enregistrement en cours', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent } = await a.entreprise(jeton, { objets: [['clients', olive], ['documents', devis('d1', { number: 'DEV-2026-001', lines: [{ label: 'Logo', description: '', qty: 1, unit: '', unitPrice: 300, vatRate: 19 }] })]] });
    const { p, erreurs, toast } = await a.ouvrir(jeton, ent, '#/doc/d1');
    // Une liaison lente : l'enregistrement est encore en route quand le lien se demande.
    await p.route('**/dossier-v10', async (route) => {
      if (route.request().method() === 'POST') await new Promise((ok) => { setTimeout(ok, 1500); });
      await route.continue();
    });
    await p.locator('#lines input[data-k=unitPrice]').first().fill('250');
    await p.locator('#save').click();
    await expect.poll(toast, { timeout: 15_000 }).toMatch(/enregistré/i);
    const lien = await p.evaluate(() => (window as unknown as { skanfact: { ajouterLien: (...x: unknown[]) => Promise<string> } }).skanfact
      .ajouterLien({ id: 'd1', type: 'devis', clientId: 'c-olive' }, 'email', '', false, false));
    await p.waitForTimeout(2500);   // l'enregistrement retardé a fini, même parti après le lien
    const vu = (await a.api('POST', '/espace', undefined, { jeton: lien.split('#')[1] })).corps;
    expect((vu.devis as Obj[]).map((d) => [d.numero, Number(d.document.lines[0].unitPrice?.['~n'] ?? d.document.lines[0].unitPrice)])).toEqual([['DEV-2026-001', 250]]);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
