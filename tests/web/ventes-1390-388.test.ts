// Les faux chiffres vus par une agence web qui facture à Tunis, à Lyon et à Berlin (1.390.388) : le brouillon d'un contrat
// (Y9), les deux résultats de la même page (Y20), la phrase du 411 (Y19), la dépense en euros marquée DT (Y14), le net estimé
// d'un salarié (Y17) et le total de la fiche client (M38). Les calculs se vérifient au moteur (tests/moteur/*-1390-388) ;
// ici, ce que la personne lit à l'écran. Chaque montant attendu est compté à la main.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';
import { ouvrirOnglet } from './livres.ts';

describe('1.390.388 : les mêmes chiffres partout', () => {
  const a = atelier('ventes-1390-388');
  const carthage = { id: 'c-car', name: 'Carthage Textile', matricule: '1472583B/A/M/000', city: 'Tunis', withholdingRate: 3 };
  const ligne = (label: string, prix: number, plus: Obj = {}) => ({ label, description: '', qty: 1, unit: '', unitPrice: prix, vatRate: 19, ...plus });
  const facture = (id: string, plus: Obj = {}) => ({ id, type: 'facture', number: '', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c-car', subject: 'Site web', lines: [ligne('Site web', 100)],
    discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], regimeTva: 'reel', calcul: 2, ...plus });
  const contrat = { id: 'k-car', clientId: 'c-car', every: 'month', day: 1, nextDate: jourDe(0), active: true, subject: 'Maintenance — {mois}', lines: [ligne('Maintenance Sérénité', 420, { unit: 'mois' })],
    discountRate: 0, withholdingRate: 3, notes: '', currency: 'DT', exchangeRate: '', createdAt: 1 };

  it('(Y9) le brouillon d\'un contrat dit le même net dans la liste, à l\'accueil et à l\'émission, même quand la règle arrive tard', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent } = await a.entreprise(jeton, { regles: { 'retenue.seuil': '1000000' }, objets: [['clients', carthage], ['recurring', contrat]] });
    // Le seuil arrive après le premier dessin, comme sur une connexion lente.
    let lente = false;
    const { p, vue, aller, erreurs, photo } = await a.ouvrir(jeton, ent, '#/contrats', { avant: (q) => q.route((u) => u.pathname.endsWith('/regles/retenue.seuil'), async (r) => { if (lente) await new Promise((ok) => setTimeout(ok, 3_000)); await r.continue(); }) });
    await p.locator('#c-a-generer button, #c-a-generer').first().getByText('Générer', { exact: false }).last().click();
    const oui = p.locator('#modal-root .modal .btn-primary').last();
    if (await oui.isVisible({ timeout: 2_000 }).catch(() => false)) await oui.click();
    await aller('#/factures');
    // 420 × 1,19 = 499,800, sous les 1 000 DT : pas de retenue ; + 1,000 de timbre. Sans la règle, la liste disait 485,806.
    await expect.poll(vue, { timeout: 15_000 }).toContain('500,800');
    expect(await vue()).not.toContain('485,806');
    await photo('y9-factures');
    lente = true;
    await p.reload();
    await expect.poll(vue, { timeout: 20_000 }).toContain('500,800');
    await expect.poll(async () => (await vue()).includes('485,806')).toBe(false);
    await aller('#/dashboard');
    await expect.poll(vue).toContain('500,800');
    expect(await vue()).not.toContain('485,806');
    // La pièce ouverte dit la même chose, et pourquoi.
    await aller('#/factures');
    await p.locator('tr[data-id]').first().click();
    await expect.poll(async () => net(await p.locator('#totals .ed-net').innerText().catch(() => ''))).toContain('500,800');
    await expect.poll(async () => net(await p.locator('#ed-avant').innerText())).toContain('Sous 1 000,000 DT TTC hors timbre (499,800 DT) : pas de retenue sur la facture');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(M38) le total de la fiche client ne compte que les pièces émises', async () => {
    const { jeton } = await a.personne('mongi');
    const e = await a.entreprise(jeton, { objets: [['clients', { ...carthage, withholdingRate: 0 }], ['documents', facture('f1', { lines: [ligne('Pose', 285.714)] })], ['documents', facture('f2', { lines: [ligne('Vis', 8.403)] })],
      ['documents', facture('d1', { type: 'devis', number: 'DEV-2026-009', status: 'envoyé', lines: [ligne('Terrasse', 5000)] })]] });
    await e.emettre('f1', '341.000');
    const { p, photo, erreurs } = await a.ouvrir(jeton, e.ent, '#/client/c-car');
    // 285,714 × 1,19 = 340,000 ; + 1,000 de timbre. Le brouillon (8,403 HT, 11,000) et le devis ne s'y ajoutent pas.
    await expect.poll(async () => net(await p.locator('#cl-docs tfoot').innerText().catch(() => '')), { timeout: 15_000 }).toContain('3 documents · factures et avoirs émis : 285,714 DT HT');
    expect(net(await p.locator('#cl-docs tfoot').innerText())).toContain('341,000');
    await photo('m38-client');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(Y20) le résultat de l\'année est le cumul du dernier mois, et (Y19) la phrase du 411 compte le trop-perçu', async () => {
    const { jeton } = await a.personne('nejla');
    const mois1 = `${jourDe(0).slice(0, 4)}-01-01`;
    const e = await a.entreprise(jeton, { objets: [['clients', carthage],
      ['documents', facture('f1', { lines: [ligne('Site', 2000)], withholdingRate: 3 })], ['documents', facture('f2')],
      ['assets', { id: 'a1', label: 'Ordinateur', amount: 4200, date: mois1, years: 3, method: 'lineaire', createdAt: 1 }]] });
    await e.emettre('f1', '2309.600');           // 2 380 + 1 − 71,400 de retenue
    await e.emettre('f2', '120.000');            // 119 + 1
    await e.changer('documents', 'f2', { payments: [{ id: 'p1', date: jourDe(0), amount: 122.994, method: 'virement' }] });
    const { p, vue, aller, photo, erreurs } = await a.ouvrir(jeton, e.ent, '#/marges');
    await p.locator('#mg-tabs [data-tab=seuil]').click();
    await p.locator('.mg-cascade').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('.mg-cascade .mg-st').innerText())).toMatch(/^Le résultat de \d{4}, à ce jour/);
    const resultat = net(await p.locator('.mg-cascade .mg-c.total b').innerText());
    const lignes = await p.locator('.mg-mois-t tbody tr:not(.mu)').allInnerTexts();
    const cumul = net((lignes[lignes.length - 1] as string).split('\t').pop() as string);
    // Une année entière d'amortissement ferait 1 400,000 ; un jour de moins fait 3,889 de moins : le résultat le discrimine
    // tous les jours de l'année, sauf le 31 décembre.
    expect(resultat.replace(' DT', '')).toBe(cumul);
    await photo('y20-seuil');
    await aller('#/compta');
    await ouvrirOnglet(p, 'ventes');
    await expect.poll(vue).toContain('pour ces pièces, le compte 411 porte 68,406 DT de plus : 71,400 DT de retenue que tes clients garderont en payant, moins 2,994 DT en leur faveur (trop-perçus, avoirs)');
    await photo('y19-compta');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(Y9) un achat copié d\'une pièce ancienne prend le seuil du jour : sous 1 000 DT, rien ne se retient', async () => {
    const { jeton } = await a.personne('stocks');
    // 668,141 × 1,19 = 795,088 TTC ; 1 % en retiendrait 7,951. La pièce d'avant garde ce qu'elle avait ; sa copie est une pièce neuve.
    const e = await a.entreprise(jeton, { regles: { 'retenue.seuil': '1000000' }, objets: [['suppliers', { id: 's1', name: 'Papeterie du Lac', withholdingRate: 1 }],
      ['purchases', { id: 'b1', kind: 'facture', supplierId: 's1', number: 'P-77', date: jourDe(-40), dueDate: jourDe(-10), subject: 'Papier', category: '', notes: '', fees: 0, withholdingRate: 1, currency: 'DT', exchangeRate: 1,
        tvaRecuperable: true, payments: [], attachments: [], createdAt: 1, lines: [ligne('Papier', 668.141, { destination: 'charge', deductible: true })] }]] });
    const { p, erreurs } = await a.ouvrir(jeton, e.ent, '#/achats');
    await p.locator('#list-wrap [data-rowmenu]').first().click();
    await p.getByRole('menuitem').filter({ hasText: 'Dupliquer' }).click();
    const copie = async () => (await e.lire()).filter((o) => o.collection === 'purchases' && o.cle !== 'b1').map((o) => (o.contenu as Obj).seuilRetenue);
    await expect.poll(copie, { timeout: 15_000 }).toEqual([1000]);
    expect((await e.objet('purchases', 'b1'))?.contenu.seuilRetenue).toBeUndefined();
    await expect.poll(async () => net(await p.locator('#view').innerText())).toContain('795,088');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(Y14) une dépense en euros se tape en euros, et la note dit combien cela fait en dinars', async () => {
    const { jeton } = await a.personne('achats');
    const { ent } = await a.entreprise(jeton, {});
    const { p, photo, erreurs } = await a.ouvrir(jeton, ent, '#/achat/new/depense');
    await p.locator('#b-ttc').waitFor({ timeout: 15_000 });
    expect(await p.locator('#b-ttc-dev').innerText()).toBe('DT');
    await p.locator('#b-head select[name=currency]').selectOption('EUR');
    expect(await p.locator('#b-ttc-dev').innerText()).toBe('EUR');
    expect(net(await p.locator('#b-ttc-note').innerText())).toBe('Tape le montant du ticket, en EUR (pas celui de ton relevé de banque) : SkanFact en déduit le hors taxes et la TVA, au centime.');
    await p.locator('#b-lines select[data-k=vatRate]').first().selectOption('0');
    await p.locator('#b-ttc').fill('89,40');
    await p.locator('#b-head input[name=exchangeRate]').fill('3,41');
    // 89,40 × 3,41 = 304,854 DT.
    await expect.poll(async () => net(await p.locator('#b-ttc-note').innerText())).toBe('SkanFact en déduit le hors taxes (89,40) et la TVA à 0 % (0,00), au centime : 89,40 EUR, soit 304,854 DT au taux 3,41.');
    await photo('y14-depense');
    await p.locator('#b-head select[name=currency]').selectOption('DT');
    expect(await p.locator('#b-ttc-dev').innerText()).toBe('DT');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(Y17) en 2029, le net estimé de la fiche est celui du bulletin : la solidarité y est à 1 %', async () => {
    const { jeton } = await a.personne('dorra');
    const { ent } = await a.entreprise(jeton, { objets: [['employees', { id: 's1', name: 'Karim Zouari', grossSalary: 2850, contract: 'cdi', hireDate: '2025-01-06', active: true, headOfFamily: true, children: 2, method: 'virement', primes: [] }]] });
    const { vue, photo, erreurs } = await a.ouvrir(jeton, ent, '#/salarie/s1', { avant: (q) => q.clock.setFixedTime(new Date('2029-04-06T09:00:00Z')) });
    // 2 850 − 275,880 de CNSS − 480,569 d'impôt = 2 093,551, moins 23,658 de solidarité à 1 % (loi de finances 2027) ; à
    // 0,5 %, comme en 2026, ce serait 2 081,722.
    await expect.poll(vue, { timeout: 20_000 }).toMatch(/Net estimé 2 069,893/i);
    expect(await vue()).not.toContain('2 081,722');
    await photo('y17-fiche');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
