// L'accueil d'une entreprise tenue par un cabinet, qui note ses achats et n'a encore rien facturé (revue du 23/12/2026, UE11) :
// ce que le cabinet attend passe avant la bienvenue et le mode d'emploi, à l'ordinateur comme au téléphone, où la feuille de
// style range elle-même les morceaux de la page.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boite, IPHONE, jour, monterTelephone, net, ORDINATEUR, photo } from './outils-telephone.ts';

describe('l\'accueil, quand le cabinet attend une pièce', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { t = await monterTelephone('cabinet-attend'); }, 180_000);
  afterAll(async () => { await t?.fermer(); });

  it('une boulangerie qui n\'a que des achats : la demande du cabinet, puis la bienvenue, puis les premiers pas', async () => {
    const essai = await t.artisan();
    const a = { jeton: essai.jeton, ent: String((await t.api('POST', '/entreprises', essai.jeton, { raisonSociale: 'Boulangerie El Amel' })).id) };
    await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton);
    await t.ecrire(a, [['suppliers', { id: 's1', name: 'Minoterie du Sahel' }], ['purchases', { id: 'p1', kind: 'facture', number: 'MS-71', supplierId: 's1', date: jour(-6), dueDate: jour(24), createdAt: 1, payments: [],
      lines: [{ label: 'Farine', description: '', qty: 10, unit: 'sac', unitPrice: 48, vatRate: 7, destination: 'charge' }] }]]);
    const c = await t.comptable(a);
    await t.api('POST', `/entreprises/${a.ent}/messages`, c.jeton, { cote: 'cabinet', texte: '', demande: 'La facture STEG d\'août' });
    for (const [ecran, nom] of [[ORDINATEUR, 'ordinateur'], [IPHONE, 'telephone']] as const) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard', ecran);
      const attend = p.locator('#todo-list li:not(.af-gt)').first(), bienvenue = p.locator('#view .pp-accueil'), pas = p.locator('#view .premiers-pas');
      await expect.poll(async () => net(await attend.innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^Ton cabinet attend 1 pièce/);
      const [x, y, z] = [await boite(attend), await boite(bienvenue), await boite(pas)];
      expect([x.bas < ecran.hauteur, x.bas < y.haut, y.bas < z.haut]).toEqual([true, true, true]);
      // Aucune carte n'en touche une autre.
      const dessus = await p.evaluate(() => { const b = document.querySelector('#view .pp-accueil')?.getBoundingClientRect(); return Math.min(...[...document.querySelectorAll('#view .panel, #view .stats .stat')].map((e) => e.getBoundingClientRect()).filter((r) => r.height && b && r.top < b.top).map((r) => (b?.top ?? 0) - r.bottom)); });
      expect(dessus).toBeGreaterThanOrEqual(12);
      await photo(p, `cabinet-attend-${nom}`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);
});
