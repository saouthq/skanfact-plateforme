// 1.390.394 (M51, quatrième essai) — les vrais gestes d'un artisan qui n'a que sa caisse.
//   - au téléphone, il crée son compte en banque depuis la fenêtre d'un chèque reçu : la caisse reste le compte par défaut, ses
//     espèces d'hier n'en bougent pas, le chèque écrit la banque, et le paiement suivant, en espèces, écrit la caisse ;
//   - à l'ordinateur, il change le compte par défaut, crée puis supprime un compte vide : les soldes et le livre du serveur
//     restent les mêmes ;
//   - un dossier déjà touché : la Trésorerie le dit, montre les deux soldes, et range ce qu'il décide ; « Annuler » défait ;
//   - un salaire noté payé par qui ne voit pas les comptes : le serveur écrit d'où l'argent sort.
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { jour, monterTelephone, net, ORDINATEUR, photo, taper, type Artisan } from './outils-telephone.ts';

type Banc = Awaited<ReturnType<typeof monterTelephone>>;
type Objet = { collection: string; cle: string; revision: number; rang: number | null; contenu: Record<string, unknown> };
type Paiement = { id: string; method: string; accountId?: string };
type Compta = { computePayslip: (e: unknown, i: unknown, s: unknown) => { net: number }; baremesPaie: (x: unknown) => unknown };
const compta = ecranDeLaPlateforme('compta.js') as Compta;
const nejla = { id: 'c-nejla', name: 'Nejla Chaouch', address: 'Ezzahra' };
const lignes = [{ label: 'Dépannage', description: '', qty: 1, unit: 'u', unitPrice: 100, vatRate: 19 }];
const compte = (id: string, name: string, kind: string, plus: Record<string, unknown> = {}) => ({ id, name, kind, bank: '', rib: '', opening: 400, openingDate: jour(-60), isDefault: false, statementBalance: '', notes: '', ...plus });

describe('1.390.394 : changer de compte par défaut ne déplace pas le passé', () => {
  let b: Banc;
  beforeAll(async () => { b = await monterTelephone('compte-defaut'); }, 120_000);
  afterAll(async () => { await b?.fermer(); });

  const objets = async (a: Artisan) => (await b.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Objet[];
  const comptes = async (a: Artisan) => (await objets(a)).filter((o) => o.collection === 'accounts').map((o) => [o.contenu.name, o.contenu.isDefault, o.contenu.sansCompte === true]);
  const idDe = async (a: Artisan, nom: string) => String((await objets(a)).find((o) => o.collection === 'accounts' && o.contenu.name === nom)?.cle);
  const paiements = async (a: Artisan) => (await objets(a)).filter((o) => o.collection === 'documents').flatMap((o) => (o.contenu.payments ?? []) as Paiement[]);
  // Le livre que le serveur tient : le journal de chaque encaissement (CA, la caisse ; BQ, la banque).
  const journaux = async (a: Artisan) => ((await b.api('GET', `/entreprises/${a.ent}/compta/ecritures?limite=200`, a.jeton)).ecritures as { journal: string; origine: { type: string } }[])
    .filter((e) => e.origine.type === 'encaissement').map((e) => e.journal).sort().join(' ');
  const soldes = async (p: Page) => Object.fromEntries(await p.locator('#tr-comptes [data-acc]').evaluateAll((l) => l.map((x) => [x.querySelector('.tr-c-nom b')?.textContent ?? '', (x.querySelector('.tr-c-solde b')?.textContent ?? '').replace(/[\s\u202f\u00a0]+/g, ' ')])));
  const facture = (a: Artisan, id: string) => b.emettre(a, { id, type: 'facture', date: jour(-3), clientId: nejla.id, lines: lignes, applyStamp: false }, nejla, '119.000');
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();

  it('la banque créée depuis un paiement, puis le compte par défaut changé, puis un compte vide supprimé : la caisse, la banque et le livre du serveur ne bougent pas', async () => {
    const a = await b.artisan([['clients', nejla], ['accounts', compte('caisse', 'Caisse', 'caisse', { isDefault: true })]]);
    for (const id of ['f1', 'f2', 'f3']) await facture(a, id);
    await b.regler(a, 'f1', 119); // hier : en espèces, sans compte écrit
    await expect.poll(() => journaux(a), { timeout: 15_000 }).toBe('CA');

    // Au téléphone : un chèque, et la banque créée par-dessus la fenêtre.
    const tel = await b.ouvrir(a, '#/doc/f2'), t = tel.p;
    await t.locator('#ed-geste #pay').tap();
    await fenetre(t).locator('.pf-modes [data-mode="cheque"]').tap();
    await fenetre(t).locator('#pf-compte').tap();
    const nom = fenetre(t).locator('[name=name]');
    await nom.waitFor();
    if (!(await nom.inputValue()).trim()) await taper(nom, 'BIAT');
    expect(await fenetre(t).locator('[name=isDefault]').isChecked()).toBe(false);
    await fenetre(t).locator('#ok').tap();
    await expect.poll(async () => net(await fenetre(t).locator('#pf-sans-compte').innerText())).toBe('Ce paiement sera rattaché au compte « BIAT ».');
    await fenetre(t).locator('#ok').tap();
    await expect.poll(async () => (await paiements(a)).length, { timeout: 15_000 }).toBe(2);
    expect(await comptes(a)).toEqual([['Caisse', true, false], ['BIAT', false, false]]);
    const biat = await idDe(a, 'BIAT');
    // Un second client paie en espèces : la case suit le mode, et le paiement écrit la caisse.
    await t.evaluate(() => { location.hash = '#/doc/f3'; });
    await t.locator('#ed-geste #pay').tap();
    await fenetre(t).locator('.pf-modes [data-mode="especes"]').tap();
    await expect.poll(() => fenetre(t).locator('[name=accountId]').inputValue()).toBe('caisse');
    await fenetre(t).locator('#ok').tap();
    await expect.poll(async () => (await paiements(a)).map((x) => [x.method, x.accountId ?? '']), { timeout: 15_000 }).toEqual([['especes', ''], ['cheque', biat], ['especes', 'caisse']]);
    expect(tel.erreurs).toEqual([]);
    await tel.cx.close();

    // À l'ordinateur : la Trésorerie dit ce que la main compte.
    const pc = await b.ouvrir(a, '#/tresorerie', ORDINATEUR), p = pc.p;
    const attendu = { Caisse: '638,000 DT', BIAT: '119,000 DT' };
    await expect.poll(() => soldes(p), { timeout: 15_000 }).toEqual(attendu);
    expect(await p.locator('#tr-especes-banque').count()).toBe(0);
    await expect.poll(() => journaux(a), { timeout: 15_000 }).toBe('BQ CA CA');
    // « Compte par défaut » coché sur la banque : la suite change, pas le passé.
    await p.locator('#tr-comptes [data-acc]', { hasText: 'BIAT' }).locator('[data-rowmenu]').click();
    await p.getByRole('menuitem', { name: 'Modifier le compte' }).click();
    await fenetre(p).locator('[name=isDefault]').check();
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => comptes(a), { timeout: 15_000 }).toEqual([['Caisse', false, true], ['BIAT', true, false]]);
    expect(await soldes(p)).toEqual(attendu);
    // Un troisième compte, vide, créé puis supprimé.
    await p.locator('#new-acc').click();
    await fenetre(p).locator('[name=name]').fill('Compte de trop');
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => (await comptes(a)).length, { timeout: 15_000 }).toBe(3);
    await p.locator('#tr-comptes [data-acc]', { hasText: 'Compte de trop' }).locator('[data-rowmenu]').click();
    await p.getByRole('menuitem', { name: 'Modifier le compte' }).click();
    await fenetre(p).locator('#del-acc').click();
    expect(net(await fenetre(p).innerText())).toContain('Supprimer « Compte de trop » ?');
    await fenetre(p).getByRole('button', { name: 'OK', exact: true }).or(fenetre(p).locator('#ok')).first().click();
    await expect.poll(() => comptes(a), { timeout: 15_000 }).toEqual([['Caisse', false, true], ['BIAT', true, false]]);
    expect(await soldes(p)).toEqual(attendu);
    expect(await journaux(a)).toBe('BQ CA CA');
    // Le paiement d'hier se relit sur son compte, qui n'est plus « par défaut ».
    await p.evaluate(() => { location.hash = '#/doc/f1'; });
    await expect.poll(async () => net(await p.locator('#pay-body').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/Espèces Caisse /);
    expect(pc.erreurs).toEqual([]);
    await pc.cx.close();
  }, 240_000);

  it('un dossier déjà touché : la Trésorerie le dit avec les deux soldes, la personne décide, « Annuler » défait', async () => {
    const a = await b.artisan([['clients', nejla], ['accounts', compte('caisse', 'Caisse', 'caisse')], ['accounts', compte('biat', 'BIAT', 'banque', { opening: 301, isDefault: true })]]);
    for (const id of ['f1', 'f2']) { await facture(a, id); await b.regler(a, id, id === 'f1' ? 61.5 : 100.25); }
    await expect.poll(() => journaux(a), { timeout: 15_000 }).toBe('BQ BQ');
    const { cx, p, erreurs } = await b.ouvrir(a, '#/tresorerie', ORDINATEUR);
    const bandeau = p.locator('#tr-especes-banque');
    await expect.poll(async () => net(await bandeau.innerText().catch(() => '')), { timeout: 15_000 }).toBe('2 mouvements en espèces sont comptés sur « BIAT », pas dans « Caisse » Leur compte n\'était pas écrit. Remis dans la caisse, elle passerait de 400,000 DT à 561,750 DT ; ton disponible en tout ne change pas. Voir et décider…');
    await photo(p, 'especes-bandeau');
    await bandeau.locator('#tr-especes-voir').click();
    await expect.poll(async () => net(await fenetre(p).locator('#esp-soldes').innerText())).toBe('Compte Aujourd\'hui Remis dans la caisse Caisse 400,000 DT 561,750 DT BIAT 462,750 DT 301,000 DT');
    expect(await fenetre(p).locator('#esp-lignes tr').count()).toBe(2);
    await photo(p, 'especes-fenetre');
    // Rien ne se range tout seul : « Plus tard » laisse tout.
    await fenetre(p).getByRole('button', { name: 'Plus tard' }).click();
    expect((await paiements(a)).map((x) => x.accountId ?? '')).toEqual(['', '']);
    await bandeau.locator('#tr-especes-voir').click();
    await fenetre(p).locator('#esp-caisse').click();
    await expect.poll(() => soldes(p), { timeout: 15_000 }).toEqual({ Caisse: '561,750 DT', BIAT: '301,000 DT' });
    expect(await bandeau.count()).toBe(0);
    await expect.poll(async () => (await paiements(a)).map((x) => x.accountId), { timeout: 15_000 }).toEqual(['caisse', 'caisse']);
    await expect.poll(() => journaux(a), { timeout: 15_000 }).toBe('CA CA');
    await p.locator('#toast-undo').click();
    await expect.poll(() => soldes(p), { timeout: 15_000 }).toEqual({ Caisse: '400,000 DT', BIAT: '462,750 DT' });
    await expect.poll(() => bandeau.count()).toBe(1);
    // Elles sont vraiment à la banque : écrit, la question ne revient plus.
    await bandeau.locator('#tr-especes-voir').click();
    await fenetre(p).locator('#esp-banque').click();
    await expect.poll(async () => (await paiements(a)).map((x) => x.accountId), { timeout: 15_000 }).toEqual(['biat', 'biat']);
    expect(await bandeau.count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('un salaire noté payé par le cabinet, qui ne voit pas les comptes : le serveur écrit d\'où il sort, et le garde', async () => {
    const [annee, mois] = jour(-35).split('-').map(Number) as [number, number];
    const bilel = { id: 'e1', name: 'Bilel Mejri', grossSalary: 900.5, hireDate: '2024-01-01', contract: 'cdi', active: true, method: 'especes' }, saisie = { gross: 900.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const bulletin = { id: 'p1', employeeId: 'e1', year: annee, month: mois, ...saisie, computed: compta.computePayslip(bilel, saisie, compta.baremesPaie({})), paidDate: '', accountId: '', method: 'especes', reference: '', issuedAt: jour(-5) };
    const a = await b.artisan([['accounts', compte('caisse', 'Caisse', 'caisse')], ['accounts', compte('biat', 'BIAT', 'banque', { isDefault: true })], ['employees', bilel], ['payslips', bulletin]]);
    const cab = await b.comptable(a, true, ['comptabilite', 'paie']);
    const lire = async () => (await objets(a)).find((o) => o.collection === 'payslips') as Objet;
    const envoyer = async (plus: Record<string, unknown>) => {
      const o = await lire();
      const r = await b.api('POST', `/entreprises/${a.ent}/paie/dossier`, cab.jeton, { changements: [{ collection: 'payslips', cle: 'p1', rang: o.rang, revision: o.revision, contenu: { ...o.contenu, ...plus } }] });
      expect(r.motif).toBeUndefined();
    };
    await envoyer({ paidDate: jour(-2) });
    expect((await lire()).contenu.accountId).toBe('caisse');
    await envoyer({ accountId: '', reference: 'reçu 12' });
    expect([(await lire()).contenu.accountId, (await lire()).contenu.reference]).toEqual(['caisse', 'reçu 12']);
  }, 60_000);
});
