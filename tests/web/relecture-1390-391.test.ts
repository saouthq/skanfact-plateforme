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
    // Une liaison lente : l'enregistrement est encore en route quand le lien se demande. (1.390.412) Tant qu'on le retient, la page
    // ne demande pas le lien : c'est elle qu'on regarde, pas la réponse du serveur, qu'une machine lente donnait trop tard.
    // (1.390.418) L'envoi se retient DANS la page. Retenu par `route`, un envoi qui survit à la page (`keepalive`) ne lui rendait pas
    // toujours sa réponse sur GitHub : elle l'attendait sans fin.
    type Porte = Window & { porte: { ouvrir: () => void; envois: number } };
    await p.evaluate(() => {
      const vrai = window.fetch.bind(window), porte = { ouvrir: () => {}, envois: 0 };
      const ouverte = new Promise<void>((ok) => { porte.ouvrir = ok; });
      (window as unknown as Porte).porte = porte;
      window.fetch = async (u, o) => { if (o?.method === 'POST' && String(u).endsWith('/dossier-v10')) { porte.envois++; await ouverte; } return vrai(u, o); };
    });
    const liens: string[] = [];
    p.on('request', (r) => { if (r.url().endsWith('/espace/liens')) liens.push(r.method()); });
    await p.locator('#lines input[data-k=unitPrice]').first().fill('250');
    await p.locator('#save').click();
    await expect.poll(toast, { timeout: 15_000 }).toMatch(/enregistré/i);
    await expect.poll(() => p.evaluate(() => (window as unknown as Porte).porte.envois), { timeout: 15_000 }).toBeGreaterThan(0);
    const demande = p.evaluate(() => (window as unknown as { skanfact: { ajouterLien: (...x: unknown[]) => Promise<string> } }).skanfact
      .ajouterLien({ id: 'd1', type: 'devis', clientId: 'c-olive' }, 'email', '', false, false));
    await p.waitForTimeout(1_000);
    expect(liens).toEqual([]);
    await p.evaluate(() => { (window as unknown as Porte).porte.ouvrir(); });
    await expect.poll(async () => JSON.stringify((await a.admin.query("select contenu -> 'lines' -> 0 -> 'unitPrice' p from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and cle = 'd1'", [ent])).rows[0]?.p), { timeout: 30_000 }).toContain('250');
    const lien = await demande;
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

  it('un contrat : le prix de l\'article suit la quantité et le client, un prix tapé ne bouge pas, et la promotion du moment n\'y entre pas', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, lire } = await a.entreprise(jeton, { objets: [['clients', olive], ['clients', { id: 'c-sans', name: 'Sans Liste SARL', city: 'Sfax' }],
      ['clients', { id: 'c-lyon', name: 'Maison Olivier', city: 'Lyon', country: 'France', currency: 'EUR' }],
      ['catalog', { id: 'a-ser', label: 'Maintenance Sérénité', unit: 'mois', unitPrice: 420, vatRate: 19, paliers: [{ min: 3, prix: 400 }] }],
      ['priceLists', { id: 'l-olive', nom: 'Olive', clientIds: ['c-olive'], lignes: [{ itemId: 'a-ser', prix: 380 }] }],
      ['priceLists', { id: 'l-promo', nom: 'Printemps', pourTous: true, depuis: jourDe(-5), jusquau: jourDe(70), lignes: [{ itemId: 'a-ser', prix: 336 }] }],
      ['documents', devis('f1', { type: 'facture', clientId: 'c-sans', lines: [{ label: 'Maintenance Sérénité', itemId: 'a-ser', description: '', qty: 1, unit: 'mois', unitPrice: 336, vatRate: 19 }, { label: 'Déplacement', description: '', qty: 1, unit: '', unitPrice: 50, vatRate: 19 }] })]] });
    const { p, erreurs, toast, photo } = await a.ouvrir(jeton, ent, '#/contrats');
    const f = p.locator('#modal-root .modal').last();
    const choisir = async (client: string) => { await f.locator('[data-combo=clientId] .combo-btn').click(); await f.locator('.combo-it', { hasText: client }).click(); };
    const l1 = f.locator('#rl tr').first(), qte = l1.locator('input[data-k=qty]'), pu = l1.locator('input[data-k=unitPrice]');
    const prix = async () => { const v = (await pu.inputValue()).replace(/\s/g, '').replace(',', '.'); return v === '' ? '' : Number(v); };
    const poser = async () => { await l1.locator('input[data-k=label]').pressSequentially('seren'); await p.locator('.sugg-pop:not([hidden]) .sugg-it').first().click(); };

    const abandonner = async () => { await f.locator('[data-close]').first().click(); await p.getByRole('button', { name: 'Abandonner la saisie', exact: true }).click(); };

    // L'article, puis la quantité, où le curseur passe tout seul : 3 × 400, le palier. La liste et la ligne disent 420, pas 336.
    await p.locator('#rec-first').click();
    await choisir('Sans Liste SARL');
    await l1.locator('input[data-k=label]').pressSequentially('seren');
    expect(net(await p.locator('.sugg-pop:not([hidden])').innerText())).toContain('420,000 DT HT');
    await p.locator('.sugg-pop:not([hidden]) .sugg-it').first().click();
    expect(await prix()).toBe(420);
    await p.keyboard.type('3');
    expect([await qte.inputValue(), await prix()]).toEqual(['3', 400]);
    expect(await qte.evaluate((e) => e === document.activeElement)).toBe(true);
    expect(net(await f.locator('#rl-total').innerText())).toBe('1 200,000 DT HT · 1 429,000 DT TTC par facture');
    await photo('contrat-palier');
    // Un prix tapé est une décision, même égal à celui du catalogue : ni la quantité ni le client ne le changent.
    await pu.fill('400');
    await qte.fill('1');
    await choisir('Olive & Co');
    expect(await prix()).toBe(400);
    await abandonner();

    // L'article avant le client : la ligne prend le prix de sa liste, et l'écran le dit. En euros, elle attend le taux.
    await p.locator('#rec-first').click();
    await poser();
    expect(await prix()).toBe(420);
    await choisir('Olive & Co');
    expect(await prix()).toBe(380);
    expect(await toast()).toBe('1 ligne prend le prix convenu avec Olive & Co ; un prix que tu as tapé ne change pas.');
    await qte.fill('3');
    await choisir('Maison Olivier');
    expect(await prix()).toBe('');
    expect(await toast()).toContain('Indique d\'abord le taux de change du contrat');
    await f.locator('input[name=exchangeRate]').fill('3,2');
    await f.locator('input[name=exchangeRate]').press('Tab');
    expect(await prix()).toBe(125);
    await abandonner();

    // D'une facture vendue au prix de la promotion : le contrat reprend le prix du client, et le dit ; le reste ne bouge pas.
    await p.locator('#rec-depuis').click();
    await p.locator('#rec-depuis-ok').click();
    expect(await prix()).toBe(420);
    expect(await toast()).toBe('La promotion « Printemps » a une fin : le contrat prend le prix de ce client.');
    await f.locator('input[name=subject]').fill('Maintenance — {mois}');
    await f.locator('#ok').click();
    const contrat = async () => (await lire()).find((o) => o.collection === 'recurring')?.contenu as Obj | undefined;
    await expect.poll(async () => (await contrat())?.lines?.map((l: Obj) => Number(l.unitPrice)), { timeout: 15_000 }).toEqual([420, 50]);
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('la copie d\'une facture « déjà remise » n\'a encore été remise à personne', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, lire, emettre, changer } = await a.entreprise(jeton, { objets: [['clients', olive],
      ['documents', devis('f3', { type: 'facture', applyStamp: true, lines: [{ label: 'Logo', description: '', qty: 1, unit: '', unitPrice: 300, vatRate: 19 }] })]] });
    await emettre('f3', '358.000');
    await changer('documents', 'f3', { remiseLe: jourDe(-3) });
    const { p, erreurs, vue, aller } = await a.ouvrir(jeton, ent, '#/doc/f3');
    await expect.poll(vue, { timeout: 20_000 }).toContain('Remise au client, notée le');
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem', { name: /^Dupliquer/ }).or(p.getByRole('button', { name: /^Dupliquer/ })).first().click();
    const copie = async () => (await lire()).find((o) => o.collection === 'documents' && o.cle !== 'f3');
    await expect.poll(async () => !!await copie(), { timeout: 15_000 }).toBe(true);
    const cle = String((await copie())?.cle);
    await emettre(cle, '358.000');
    await aller('#/factures');
    await p.reload();
    await aller(`#/doc/${cle}`);
    await expect.poll(vue, { timeout: 20_000 }).toContain('Pas encore envoyée');
    expect(await vue()).not.toContain('Remise au client');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('décocher « Vente à l\'exportation » rend à chaque ligne son taux, sur un devis et dans un contrat, et l\'écran le dit', async () => {
    const lyon: Obj = { id: 'c-lyon', name: 'Maison Olivier', city: 'Lyon', country: 'France', currency: 'EUR' };
    const ligne = (label: string, unitPrice: number, vatRate: number): Obj => ({ label, description: '', qty: 1, unit: '', unitPrice, vatRate });
    const enEuros: Obj = { clientId: 'c-lyon', currency: 'EUR', exchangeRate: 3.4 };
    const { jeton } = await a.personne('youssef');
    const { ent, lire, emettre } = await a.entreprise(jeton, { objets: [['clients', lyon],
      ['documents', devis('d2', { ...enEuros, number: 'DEV-2026-002', lines: [ligne('Hébergement groupe', 1000, 7), ligne('Débours', 100, 0)] })],
      ['documents', devis('f2', { ...enEuros, type: 'facture', applyStamp: true, lines: [ligne('Hébergement', 1000, 7)] })]] });
    await emettre('f2', '1070.29');
    const { p, erreurs, toast, aller, photo } = await a.ouvrir(jeton, ent, '#/doc/d2');
    const total = async () => net(await p.locator('#totals').innerText());
    const taux = () => p.locator('#lines select[data-k=vatRate]').evaluateAll((l) => l.map((x) => Number((x as HTMLSelectElement).value)));
    const garde = async (id: string) => (await lire()).find((o) => o.cle === id)?.contenu.lines.map((l: Obj) => [Number(l.vatRate), l.vatAvantExport]);
    await expect.poll(total, { timeout: 20_000 }).toContain('Total du devis TTC 1 170,00 EUR');
    await p.locator('#ed-avant [data-avant=export]').click();
    await expect.poll(total).toContain('Total du devis TTC 1 100,00 EUR');
    // Enregistré en export, fermé, rouvert : chaque ligne a gardé son taux. Une copie ne l'emporte pas.
    await p.locator('#save').click();
    await expect.poll(() => garde('d2'), { timeout: 15_000 }).toEqual([[0, 7], [0, 0]]);
    await p.reload();
    await p.locator('[data-etq=devise]').click({ timeout: 20_000 });
    await p.locator('#pop-export').uncheck();
    await expect.poll(total).toContain('Total du devis TTC 1 170,00 EUR');
    expect(await taux()).toEqual([7, 0]);
    expect(await toast()).toBe('Ce n\'est plus une vente à l\'exportation : ses lignes reprennent leur TVA.');
    await photo('export-decoche');
    // Une ligne ajoutée pendant l'export garde le taux qu'elle apportait, celui de l'entreprise.
    await p.locator('#pop-export').check();
    await p.keyboard.press('Escape');
    await p.locator('#ed-ajout').press('Enter');
    await p.locator('#lines tr').last().locator('input[data-k=label]').fill('Réunion');
    await p.locator('[data-etq=devise]').click();
    await p.locator('#pop-export').uncheck();
    await expect.poll(taux).toEqual([7, 0, 19]);
    await p.keyboard.press('Escape');
    await p.locator('#save').click();
    await expect.poll(() => garde('d2'), { timeout: 15_000 }).toEqual([[7, undefined], [0, undefined], [19, undefined]]);

    // Le contrat tiré de la facture à 7 % : coché puis décoché, il revient à 7 %.
    await aller('#/contrats');
    await p.locator('#rec-depuis').click();
    await p.locator('#rec-depuis-ok').click();
    const f = p.locator('#modal-root .modal').last(), tva = f.locator('#rl select[data-k=vatRate]');
    await f.locator('input[name=export]').check();
    expect(await tva.inputValue()).toBe('0');
    await f.locator('input[name=export]').uncheck();
    expect(await tva.inputValue()).toBe('7');
    expect(await toast()).toBe('Ce n\'est plus une vente à l\'exportation : ses lignes reprennent leur TVA.');
    expect(erreurs).toEqual([]);
  }, 150_000);
});
