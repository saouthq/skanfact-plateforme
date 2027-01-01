// Ce que l'écran dit doit être vrai (1.390.388) : l'aperçu du modèle suit la langue et la devise qu'on vient de choisir (Y2 à
// Y5, docs/facture-details.md), qui paie les salaires sans lire les comptes ne lit pas « aucun compte n'est créé » (Y16,
// docs/paie.md), et une pièce envoyée en partie laisse la demande du cabinet ouverte (Y25, docs/messagerie.md).

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const compta = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Obj; baremesPaie: (r: unknown) => unknown };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('1.390.388 : des phrases qui disent vrai', () => {
  const a = atelier('phrases-justes-1390-388');

  it('(Y2 à Y5) l\'aperçu du modèle parle la langue choisie avant d\'enregistrer, s\'ouvre plus grand, et les titres ne se posent pas sur les lignes', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, objet } = await a.entreprise(jeton, { objets: [['clients', { id: 'c1', name: 'Olive & Co', city: 'Tunis' }], ['catalog', { id: 'a1', label: 'Maintenance', unit: 'mois', unitPrice: 420, vatRate: 19 }]] });
    const { p, photo, erreurs } = await a.ouvrir(jeton, ent, '#/parametres/modele');
    const lire = async (cadre: string) => net(await p.frameLocator(cadre).locator('body').innerText().catch(() => ''));
    const feuille = () => lire('#rg-apercu');
    await expect.poll(feuille, { timeout: 15_000 }).toMatch(/Facture .*Net à payer/i);
    const langue = (l: string) => p.locator('#rg [data-rg-radios=defaultLang] label', { hasText: l });
    await langue('English').click();
    await expect.poll(feuille).toMatch(/Invoice .*Amount due/i);
    expect(await feuille()).not.toMatch(/Facture|Net à payer/i);
    await p.locator('#rg [data-rg-type=devis]').click();
    await expect.poll(feuille).toMatch(/Quote/i);
    // En grand : plus large que l'aperçu de la page, et la phrase ne promet que la mise en page.
    const largeur = (s: string) => p.locator(s).evaluate((e) => e.getBoundingClientRect().width);
    const petit = await largeur('#rg-apercu');
    await p.locator('#rg-grand').click();
    await expect.poll(() => lire('#rg-apercu-grand')).toMatch(/Quote/i);
    expect(await largeur('#rg-apercu-grand')).toBeGreaterThan(petit + 100);
    expect(net(await p.locator('#modal-root .modal').innerText())).toContain('Sa mise en page, avec les choix pas encore enregistrés. Dans le PDF, le dessin des lettres peut changer un peu.');
    await photo('grand');
    await p.locator('#modal-root .modal [data-close]').click();
    await p.locator('#rg [data-rg-type=facture]').click();
    await langue('Français').click();
    await expect.poll(feuille).toMatch(/Facture .*Net à payer/i);
    expect(((await objet('_racine', 'company'))?.contenu as Obj).defaultLang ?? 'fr').toBe('fr');
    // Les Réglages de facturation : la table des numéros défile avec ses titres.
    const r = await a.ouvrir(jeton, ent, '#/parametres/regles', { viewport: { width: 1440, height: 420 } });
    const titre = r.p.locator('#num-table thead th').first();
    await titre.waitFor({ timeout: 15_000 });
    const ecart = () => r.p.locator('#num-table').evaluate((t) => Math.round((t.querySelector('thead th') as HTMLElement).getBoundingClientRect().top - t.getBoundingClientRect().top));
    const avant = await ecart();
    // La deuxième ligne amenée en haut de l'écran : le titre est parti avec sa table.
    await r.p.locator('#num-table tbody tr').nth(1).evaluate((e) => { (document.querySelector('main') as HTMLElement).scrollTop += e.getBoundingClientRect().top; });
    await r.photo('regles');
    expect(await titre.evaluate((e) => e.getBoundingClientRect().top)).toBeLessThan(0);
    expect(await ecart()).toBe(avant);
    expect([...erreurs, ...r.erreurs]).toEqual([]);

    // Au téléphone, « Voir en grand » garde toute la largeur de l'écran.
    const tel = await a.ouvrir(jeton, ent, '#/parametres/modele', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await tel.p.locator('#rg-grand:visible, #rg-grand-tel:visible').first().click();
    await tel.p.locator('#rg-apercu-grand').waitFor();
    expect(await tel.p.locator('#modal-root .modal').evaluate((e) => e.getBoundingClientRect().width)).toBeGreaterThan(365);
    expect(await tel.p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await tel.photo('grand-telephone');
    expect(tel.erreurs).toEqual([]);
  }, 180_000);

  it('(Y16) qui n\'a que la paie lit que l\'argent sort du compte par défaut, pas qu\'aucun compte n\'existe', async () => {
    const youssef = await a.personne('youssef'), dorra = await a.personne('dorra');
    const [an, mois] = jourDe(0).split('-').map(Number) as [number, number];
    const karim: Obj = { id: 's1', name: 'Karim Zouari', grossSalary: 1200, contract: 'cdi', hireDate: '2025-01-06', active: true, headOfFamily: false, children: 0, method: 'virement', iban: '08100123456789012359', primes: [] };
    const saisie = { gross: 1200, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const { ent, objet } = await a.entreprise(youssef.jeton, { objets: [['employees', karim], ['accounts', { id: 'b1', name: 'BIAT', kind: 'banque', isDefault: true, initialBalance: 5000 }],
      ['payslips', { id: 'p1', employeeId: 's1', year: an, month: mois, ...saisie, computed: compta.computePayslip(karim, saisie, compta.baremesPaie({})), paidDate: '', accountId: '', method: 'virement', reference: '', issuedAt: jourDe(0) }]] });
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [dorra.email, ent, ['paie']]);
    const { p, photo, erreurs } = await a.ouvrir(dorra.jeton, ent, '#/paie');
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-payer').click();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fen.locator('#ps-comptes-caches').innerText().catch(() => ''))).toBe('L\'argent sortira du compte par défaut de l\'entreprise : ton rôle ne montre pas ses comptes. L\'ordre de virement ne dira pas quel compte débiter : complète-le à la main.');
    expect(net(await fen.innerText())).not.toMatch(/Aucun compte|Créer le compte de ta banque/);
    expect((await fen.locator('[name=accountId] option').allInnerTexts()).map(net)).toEqual(['Le compte par défaut de l\'entreprise']);
    await photo('payer');
    // Et c'est vrai : payé, Youssef le lit sorti de sa banque.
    await fen.locator('#ps-payer').click();
    await expect.poll(async () => ((await objet('payslips', 'p1'))?.contenu as Obj).paidDate, { timeout: 15_000 }).toBe(jourDe(0));
    expect(erreurs).toEqual([]);
    const y = await a.ouvrir(youssef.jeton, ent, '#/tresorerie');
    await expect.poll(y.vue, { timeout: 15_000 }).toMatch(/BIAT/);
    const solde = await y.p.evaluate(() => { const w = window as unknown as { SkanCore: { accountBalance: (d: Obj, c: Obj, id: string) => { balance: number } }; __data: Obj }; return w.SkanCore.accountBalance(w.__data, w.__data.company, 'b1').balance; });
    expect(solde).toBeLessThan(5000);
  }, 180_000);

  it('(Y25) une pièce envoyée en partie laisse la demande du cabinet ouverte ; sous son propre envoi, la phrase ne présume pas un achat', async () => {
    const nejla = await a.personne('nejla'), youssef = await a.personne('youssef');
    const cab = (await a.api('POST', '/cabinets', nejla.jeton, { nom: 'Fiduciaire Ennour' })).corps;
    const ent = String((await a.api('POST', '/entreprises', youssef.jeton, { raisonSociale: 'Studio Kairos SUARL' })).corps.id);
    const mandat = String((await a.api('POST', `/entreprises/${ent}/mandat`, youssef.jeton, { codeCabinet: cab.code })).corps.mandat);
    expect((await a.api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, nejla.jeton)).statut).toBe(200);
    expect((await a.api('POST', `/entreprises/${ent}/messages`, nejla.jeton, { cote: 'cabinet', texte: '', demande: 'Facture PF-88213, et la preuve de son paiement' })).statut).toBe(201);
    const demande = async () => ((await a.api('GET', `/entreprises/${ent}/messages?cote=cabinet`, nejla.jeton)).corps.messages as Obj[]).find((m) => m.demande) as Obj;

    const { p, photo, erreurs } = await a.ouvrir(youssef.jeton, ent, '#/comptable');
    const envoyer = async (nom: string, partiel: boolean, mot: string) => {
      await p.getByRole('button', { name: 'Envoyer la pièce…', exact: true }).click();
      const fen = p.getByRole('dialog', { name: 'Envoyer la pièce demandée' });
      const [choix] = await Promise.all([p.waitForEvent('filechooser'), fen.locator('[data-ep-choisir]').click()]);
      await choix.setFiles({ name: nom, mimeType: 'image/png', buffer: PNG });
      await fen.locator('[data-ep-mot]').fill(mot);
      if (partiel) { await fen.getByLabel('Il en manque une partie : la demande reste ouverte').check(); await photo('partie'); }
      await fen.getByRole('button', { name: 'Envoyer à mon cabinet', exact: true }).click();
      await expect.poll(() => fen.count(), { timeout: 15_000 }).toBe(0);
    };
    const ligne = (nom: string) => p.locator('[data-msg-fil] .msg-ligne').filter({ has: p.locator('.msg-fichier', { hasText: nom }) });
    await envoyer('facture-pf-88213.png', true, 'La preuve arrive le 4 mai.');
    await expect.poll(async () => net(await ligne('facture-pf-88213.png').innerText().catch(() => '')), { timeout: 15_000 }).toContain('Pour « Facture PF-88213, et la preuve de son paiement », une première partie. La preuve arrive le 4 mai.');
    expect((await demande()).demande.recueLe ?? null).toBe(null);
    expect(net(await ligne('facture-pf-88213.png').innerText())).toContain('Ton cabinet s\'en occupe : si c\'est un achat, il arrivera dans tes achats.');
    await photo('fil');
    // La preuve, elle, ferme la demande.
    await envoyer('preuve-virement.png', false, 'Voici la preuve.');
    await expect.poll(async () => !!(await demande()).demande.recueLe, { timeout: 15_000 }).toBe(true);
    await expect.poll(() => p.getByRole('button', { name: 'Envoyer la pièce…', exact: true }).count(), { timeout: 15_000 }).toBe(0);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
