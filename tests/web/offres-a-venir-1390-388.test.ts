// La page Abonnement ne coche pas comme déjà là ce que l'écran dit « à venir », et on lit ce qu'on paiera avant de s'engager
// (1.390.388, Y23). Ni un prix ni le contenu d'une offre ne changent : les états viennent des modules réglés dans la console.

import { describe, expect, it } from 'vitest';
import { atelier, net } from './atelier-ventes.ts';

describe('1.390.388 : ce que les offres promettent', () => {
  const a = atelier('offres-a-venir-1390-388');

  it('« à venir » sur la facture électronique et le paiement en ligne tant qu\'ils ne sont pas ouverts, et le total avant le bouton', async () => {
    const y = await a.personne('youssef');
    // Une vraie entreprise, dans son mois d'essai : une entreprise d'exemple n'a pas d'offre à choisir.
    const ent = String((await a.api('POST', '/entreprises', y.jeton, { raisonSociale: 'Studio Kairos' })).corps.id);
    const par = String((await a.admin.query('select id from socle.utilisateur where email = $1', [y.email])).rows[0].id);
    const poser = async (etat: string) => {
      for (const m of ['efacture', 'paiement']) {
        await a.admin.query('delete from plateforme.module_etat where module = $1 and entreprise = $2', [m, ent]);
        await a.admin.query('insert into plateforme.module_etat (module, entreprise, etat, motif, le, par) values ($1, $2, $3, \'Essai\', now(), $4)', [m, ent, etat, par]);
      }
    };
    await poser('a_venir');
    const { p, photo, erreurs } = await a.ouvrir(y.jeton, ent, '#/parametres/abonnement');
    const lignes = async (offre: string) => (await p.locator(`[data-offre="${offre}"] .abo-inclus li`).allInnerTexts()).map(net);
    await expect.poll(() => lignes('essentiel').then((l) => l.length).catch(() => 0), { timeout: 20_000 }).toBeGreaterThan(4);
    const l = await lignes('essentiel');
    expect(l).toContain('La facture électronique à venir');
    expect(l).toContain('Le paiement en ligne à venir');
    expect(l).toContain('La retenue à la source et la déclaration du mois');
    expect(l).toContain('L\'espace client');
    expect(l.join(' ')).not.toContain('(à venir)');
    expect(await p.locator('[data-offre="essentiel"] .abo-pas-encore .abo-tag').count()).toBe(2);
    await p.locator('[data-offre="essentiel"]').scrollIntoViewIfNeeded();
    await photo('offres');
    // Le total que la facture demandera, avant le bouton : 690 × 1,19 + 1,000 de timbre.
    const recap = p.locator('#abo-dialogue');
    await p.locator('[data-choisir="complet:annuel"]').click();
    await expect.poll(async () => net(await recap.locator('.abo-recap-total').innerText().catch(() => ''))).toMatch(/^Total à régler TVA et timbre fiscal compris(, aux taux ordinaires)? 822,100 DT par an$/);
    await photo('total');
    await recap.getByRole('button', { name: 'Annuler', exact: true }).click();

    // Ouverts : les deux lignes reviennent telles quelles.
    await poser('ouvert');
    await p.reload();
    await expect.poll(() => lignes('essentiel').catch(() => []), { timeout: 20_000 }).toContain('L\'espace client et le paiement en ligne');
    expect(await lignes('essentiel')).toContain('La facture électronique, la retenue à la source et la déclaration du mois');
    expect(await p.locator('.abo-tag').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
