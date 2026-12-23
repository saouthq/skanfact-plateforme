// 1.390.394 (Y33, quatrième essai) — à la souris, une ligne du relevé pour plusieurs mouvements.
//   - cinq salaires payés d'un clic depuis la Paie ; le relevé montre un seul virement : « 5 salaires payés le … », pointés
//     ensemble, et rien ne se crée en double ;
//   - le loyer d'il y a trois semaines, débité hier : « Créer le mouvement » montre d'abord celui qui existe ;
//   - deux ordres du même total : la personne choisit, et ce qu'elle prend ici ne se prend plus ailleurs ;
//   - le même relevé importé une seconde fois : la ligne des salaires est déjà pointée, pas absente.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Banc = Awaited<ReturnType<typeof monterTelephone>>;
type Objet = { collection: string; cle: string; contenu: Record<string, unknown> };
type Compta = { computePayslip: (e: unknown, i: unknown, s: unknown) => { net: number }; baremesPaie: (x: unknown) => unknown };
const compta = ecranDeLaPlateforme('compta.js') as Compta;
const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const enCsv = (n: number) => n.toFixed(3).replace('.', ',');
const dinars = (n: number) => n.toFixed(3).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, ' ');
const EQUIPE: [string, string, number][] = [['e1', 'Karim Ayadi', 2950.5], ['e2', 'Sonia Mejri', 1480.25], ['e3', 'Walid Trabelsi', 1190.7], ['e4', 'Amel Jaziri', 1175.35], ['e5', 'Hatem Bouzid', 1022.15]];
const biat = { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: 60000.5, openingDate: jour(-90), isDefault: true, statementBalance: '', notes: '' };

describe('1.390.394 : le relevé retrouve ce que l\'entreprise a réglé ensemble', () => {
  let b: Banc;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'releve-sommes-'));
  beforeAll(async () => { b = await monterTelephone('releve-sommes'); }, 120_000);
  afterAll(async () => { await b?.fermer(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const objets = async (a: Artisan, collection: string) => ((await b.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Objet[]).filter((o) => o.collection === collection);
  const salaries = EQUIPE.map(([id, name, grossSalary]) => ({ id, name, grossSalary, hireDate: '2024-01-01', contract: 'cdi', active: true, method: 'virement' }));
  const bulletin = (e: Record<string, unknown>, decalage: number, plus: Record<string, unknown> = {}) => {
    const [year, month] = jour(decalage).split('-').map(Number), saisie = { gross: e.grossSalary, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    return { id: `${String(e.id)}-${year}-${month}`, employeeId: e.id, year, month, ...saisie, computed: compta.computePayslip(e, saisie, compta.baremesPaie({})), paidDate: '', accountId: '', method: 'virement', reference: '', issuedAt: jour(-5), ...plus };
  };
  const total = (l: { computed: { net: number } }[]) => Math.round(l.reduce((s, x) => s + x.computed.net, 0) * 1000) / 1000;
  const fenetre = (p: Page, titre: string) => p.locator('#modal-root .modal', { hasText: titre }).last();
  const importer = async (p: Page, nom: string, lignes: string[]) => {
    await p.locator('#t-tabs [data-tab="rapprochement"]').click();
    const csv = path.join(dossier, nom);
    fs.writeFileSync(csv, ['Date;Libellé;Débit;Crédit', ...lignes, ''].join('\n'));
    const [choix] = await Promise.all([p.waitForEvent('filechooser', { timeout: 8_000 }), p.locator('#t-import').click()]);
    await choix.setFiles(csv);
    const revue = fenetre(p, 'Le relevé de');
    await revue.waitFor({ timeout: 10_000 });
    return revue;
  };
  const pointes = async (a: Artisan) => (await objets(a, 'payslips')).filter((o) => o.contenu.reconciled === true).map((o) => o.cle).sort();

  it('cinq salaires payés ensemble font une ligne du relevé, un loyer déjà noté ne se crée pas deux fois, et le relevé relu ne double rien', async () => {
    const bulletins = salaries.map((e) => bulletin(e, -35)), masse = total(bulletins);
    const loyer = { id: 'loyer', date: jour(-24), kind: 'autre-sortie', amount: 1350.4, accountId: 'biat', label: 'Loyer du local', reference: '', method: 'virement' };
    const a = await b.artisan([['accounts', biat], ...salaries.map((e): [string, Record<string, unknown>] => ['employees', e]), ...bulletins.map((x): [string, Record<string, unknown>] => ['payslips', x]), ['movements', loyer]]);
    const { cx, p, erreurs } = await b.ouvrir(a, '#/paie', ORDINATEUR);

    // La Paie : les cinq d'un clic, comme le mois de mars de l'essai.
    if (await p.locator('#p-mois').isHidden()) await p.locator('#p-tabs [data-tab="bulletins"]').click();
    const [annee, mois] = jour(-35).split('-').map(Number) as [number, number];
    for (let i = 0; i < 3 && Number(await p.locator('#p-an').innerText()) !== annee; i++) await p.locator('#p-an-prec').click();
    await p.locator(`#p-mois [data-p-mois="${mois}"]`).click();
    await p.locator('#p-sous [data-sous="payer"]').click();
    await p.locator('#p-payer').click();
    await p.locator('#modal-root #ps-payer').click();
    await expect.poll(async () => (await objets(a, 'payslips')).filter((o) => o.contenu.paidDate === jour(0) && o.contenu.accountId === 'biat').length, { timeout: 15_000 }).toBe(5);

    // Le relevé : un virement de masse, le loyer débité hier, et des frais.
    await p.evaluate(() => { location.hash = '#/tresorerie'; });
    const releve = [`${fr(jour(0))};VIREMENT DE MASSE SALAIRES;${enCsv(masse)};`, `${fr(jour(-1))};VIR PERMANENT LOYER;1350,400;`, `${fr(jour(-1))};FRAIS TENUE DE COMPTE;12,500;`];
    let revue = await importer(p, 'releve.csv', releve);
    expect(net(await revue.locator('.tr-imp-res').innerText())).toBe('1 retrouvée dans SkanFact dont 1 en plusieurs mouvements 2 absentes de SkanFact 1 mouvement de SkanFact pas sur ce relevé');
    const ligne = revue.locator('#imp-remises tbody tr');
    expect(net(await ligne.locator('.tr-imp-quoi').innerText())).toBe(`5 salaires payés le ${fr(jour(0))}`);
    expect(await ligne.locator('.tr-imp-m').count()).toBe(5);
    expect(await ligne.locator('[data-remise]').isChecked()).toBe(true);
    await photo(p, 'releve-salaires');

    // Le loyer existe déjà, trois semaines plus tôt : la question le montre avant de créer quoi que ce soit.
    const creer = (libelle: string) => revue.locator('#imp-absentes tr', { hasText: libelle }).locator('[data-absente]');
    await creer('LOYER').click();
    const question = fenetre(p, 'Cet argent est peut-être déjà dans SkanFact');
    expect(net(await question.locator('#deja-liste').innerText())).toBe(`${fr(jour(-24))} Loyer du local — Autre sortie − 1 350,400 DT`);
    await photo(p, 'releve-question');
    await question.locator('#deja-pointer').click();
    expect(await creer('LOYER').innerText()).toBe('Ne plus les pointer');
    expect(await revue.locator('#ok').innerText()).toBe('Pointer 6 mouvements');
    // Les frais, eux, n'ont rien en face : la fenêtre du mouvement s'ouvre tout de suite.
    await creer('FRAIS').click();
    await fenetre(p, 'Nouveau mouvement').locator('#ok').click();
    await expect.poll(() => creer('FRAIS').innerText(), { timeout: 10_000 }).toBe('Créé, pointé');
    await revue.locator('#ok').click();
    await expect.poll(async () => (await pointes(a)).length, { timeout: 15_000 }).toBe(5);
    expect((await objets(a, 'movements')).map((o) => [o.contenu.label, o.contenu.reconciled])).toEqual([['Loyer du local', true], ['FRAIS TENUE DE COMPTE', true]]);

    // Le même relevé une seconde fois : les salaires et les frais sont déjà pointés ; le loyer, noté trois semaines plus tôt, ne
    // se devine pas, mais « Créer le mouvement » le montre, déjà pointé, avant d'en faire un second.
    revue = await importer(p, 'releve.csv', releve);
    expect(net(await revue.locator('.tr-imp-res').innerText())).toMatch(/^0 retrouvée dans SkanFact 2 déjà pointées 1 absente de SkanFact/);
    await creer('LOYER').click();
    const deja = fenetre(p, 'Cette ligne a peut-être déjà été pointée');
    expect(net(await deja.innerText())).toContain('Ce mouvement est du même montant, et il est déjà pointé.');
    expect(await deja.locator('#deja-pointer').count()).toBe(0);
    await deja.getByRole('button', { name: 'Fermer', exact: true }).click();
    expect((await objets(a, 'movements')).length).toBe(2);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('deux ordres du même total : rien ne se pointe seul, la personne choisit, et chaque salaire ne se prend qu\'une fois', async () => {
    const [un, deux] = [salaries.map((e) => bulletin(e, -65, { paidDate: jour(-9), accountId: 'biat' })), salaries.map((e) => bulletin(e, -35, { paidDate: jour(-5), accountId: 'biat' }))];
    expect(total(un)).toBe(total(deux));
    const a = await b.artisan([['accounts', biat], ...salaries.map((e): [string, Record<string, unknown>] => ['employees', e]), ...[...un, ...deux].map((x): [string, Record<string, unknown>] => ['payslips', x])]);
    const { cx, p, erreurs } = await b.ouvrir(a, '#/tresorerie', ORDINATEUR);
    const revue = await importer(p, 'deux.csv', [`${fr(jour(-4))};VIR MASSE 1;${enCsv(total(un))};`, `${fr(jour(-3))};VIR MASSE 2;${enCsv(total(un))};`]);
    expect(net(await revue.locator('.tr-imp-res').innerText())).toBe('0 retrouvée dans SkanFact 2 à choisir 0 absente de SkanFact 10 mouvements de SkanFact pas sur ce relevé');
    const rang = (i: number) => revue.locator('#imp-choix tbody tr').nth(i), choix = (i: number, quand: string) => rang(i).locator('label', { hasText: `payés le ${fr(quand)}` }).locator('input');
    expect(await rang(0).locator('.tr-imp-choix').count()).toBe(3);
    expect(await revue.locator('#ok').isDisabled()).toBe(true);
    await choix(0, jour(-9)).check();
    // Ce que la première ligne a pris ne se prend plus sur la seconde.
    expect([await choix(1, jour(-9)).isDisabled(), await choix(1, jour(-5)).isDisabled()]).toEqual([true, false]);
    await photo(p, 'releve-choix');
    // « Créer le mouvement » sur la seconde : la question ne montre que l'ordre encore libre.
    await rang(1).locator('[data-absente]').click();
    const question = fenetre(p, 'Cet argent est peut-être déjà dans SkanFact');
    expect(net(await question.innerText())).toContain(`VIR MASSE 2, ${fr(jour(-3))} : − ${dinars(total(un))} DT. Ces 5 mouvements font exactement cette somme.`);
    expect(net(await question.locator('.tr-imp-quoi').innerText())).toBe(`5 salaires payés le ${fr(jour(-5))}`);
    await question.getByRole('button', { name: 'Pointer les 5', exact: true }).click();
    expect(await revue.locator('#ok').innerText()).toBe('Pointer 10 mouvements');
    // Il se ravise, et choisit sur la ligne même.
    await rang(1).getByRole('button', { name: 'Ne plus les pointer' }).click();
    expect(await revue.locator('#ok').innerText()).toBe('Pointer 5 mouvements');
    await choix(1, jour(-5)).check();
    await revue.locator('#ok').click();
    await expect.poll(async () => (await pointes(a)).length, { timeout: 15_000 }).toBe(10);
    expect((await objets(a, 'movements'))).toEqual([]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);
});
