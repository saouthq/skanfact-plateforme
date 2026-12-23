// La relecture des ventes (1.390.391) : le lien d'un devis attend la dernière frappe ; « Total à régler » compte ce qui
// s'ajoute à l'offre ; dans un contrat, le prix suit la quantité et le client, sans promotion du moment ; décocher
// « exportation » rend à chaque ligne son taux.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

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

  it('« Total à régler » compte ce qui s\'ajoute à l\'offre, comme la facture : la paie, les salariés en plus ; un prix qui manque ne ferme pas l\'onglet', async () => {
    const y = await a.personne('youssef');
    const ent = String((await a.api('POST', '/entreprises', y.jeton, { raisonSociale: 'Studio Kairos' })).corps.id);
    const jours = async (sql: string) => { expect((await a.admin.query(`update plateforme.abonnement set ${sql} where entreprise = $1`, [ent])).rowCount).toBe(1); };
    await jours("modules = '{paie}'");
    const { p, photo, erreurs } = await a.ouvrir(y.jeton, ent, '#/parametres/abonnement');
    const recap = p.locator('#abo-dialogue .abo-recap');
    // Ce que dit la fenêtre d'une offre, puis « Annuler ».
    const lire = async (choix: string, bouton = `[data-choisir="${choix}"]:not([data-verbe])`) => {
      await p.locator(bouton).click({ timeout: 20_000 });
      const dit = net(await recap.innerText()).replace(', aux taux ordinaires', '');
      await photo(`total-${choix.replace(':', '-')}`);
      await p.locator('#abo-dialogue').getByRole('button', { name: 'Annuler', exact: true }).click();
      return dit;
    };
    // (390 + 150) × 1,19 + 1,000 de timbre ; (39 + 15) × 1,19 + 1,000.
    expect(await lire('essentiel:annuel')).toBe('Abonnement Essentiel 390 DT HT par an Ce qui s\'ajoute La paie 150 DT HT par an Total à régler TVA et timbre fiscal compris 643,600 DT par an');
    expect(await lire('essentiel:mensuel')).toMatch(/Ce qui s'ajoute La paie 15 DT HT par mois Total à régler TVA et timbre fiscal compris 65,260 DT par mois$/);
    // Complet comprend la paie : rien ne s'ajoute.
    expect(await lire('complet:annuel')).toBe('Abonnement Complet 690 DT HT par an Total à régler TVA et timbre fiscal compris 822,100 DT par an');
    // Vingt-cinq salariés : cinq de plus que Complet (5 × 12), quinze de plus qu'Essentiel.
    const salaries = Array.from({ length: 25 }, (_, i) => ({ collection: 'employees', cle: `s${i}`, rang: i, revision: null, contenu: { id: `s${i}`, name: `Salarié ${i}`, grossSalary: 1200 } }));
    expect((await a.api('POST', `/entreprises/${ent}/dossier-v10`, y.jeton, { changements: salaries })).statut).toBe(200);
    await p.reload();
    expect(await lire('complet:annuel')).toBe('Abonnement Complet 690 DT HT par an Ce qui s\'ajoute 5 salariés en plus 60 DT HT par an Total à régler TVA et timbre fiscal compris 893,500 DT par an');
    expect(await lire('essentiel:annuel')).toContain('Ce qui s\'ajoute La paie ; 15 salariés en plus 330 DT HT par an');
    // Payé, à dix jours de l'échéance : la prochaine facture tombe juste, et « Renouveler maintenant » dit le même total.
    await jours("offre = 'complet', periodicite = 'annuel', modules = '{}', essai_jusqu_au = current_date - 356, paye_jusqu_au = current_date + 10");
    await p.reload();
    await expect.poll(async () => net(await p.locator('#abo-prochaine').innerText().catch(() => '')), { timeout: 20_000 }).toMatch(/^Prochaine facture : 750,000 DT HT, soit 893,500 DT TVA et timbre compris, pour la période/);
    expect(await lire('complet:annuel', '#abo-renouveler')).toMatch(/5 salariés en plus 60 DT HT par an Total à régler TVA et timbre fiscal compris 893,500 DT par an$/);
    // Un prix qui manque : l'onglet s'ouvre, et le total se dit « précisé sur la facture ».
    await a.admin.query("set session_replication_role = replica; update plateforme.prix_option set a_partir_du = a_partir_du + 36500 where option = 'salarie'");
    try {
      await p.reload();
      expect(await lire('complet:mensuel')).toMatch(/^Abonnement Complet 69 DT HT par mois Total à régler TVA et timbre fiscal compris précisé sur la facture$/);
      expect(await p.locator('#abo-prochaine').count()).toBe(0);
    } finally {
      await a.admin.query("update plateforme.prix_option set a_partir_du = a_partir_du - 36500 where option = 'salarie'; set session_replication_role = origin");
    }
    expect(erreurs).toEqual([]);
  }, 150_000);
});
