// 1.390.396 (N33 et N43, essai du Cabinet) — Un seul compte par rôle, à la souris, dans un dossier au plan repris (six chiffres).
//   - le paramétrage de la paie dit le compte de chaque rôle, et celui qui manque : le 437100 (TFP et FOPROLOS) n'est pas sous le
//     4335 de SkanFact ;
//   - la première écriture de paie le demande, une fois ; l'avance et le bulletin s'écrivent ensuite aux comptes du dossier ;
//   - ce que l'ancienne version a écrit à côté (425, 4321, 4335, 4531) se dit à la clôture, et se réunit d'une écriture au
//     brouillard, datée du premier mois encore à déposer ; le personnel ne doit plus que son avance.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
type Ligne = { compte: string; debit: string; credit: string };
type Ecriture = { id: string; journal: string; date: string; piece: string; statut: string; lignes: Ligne[] };

describe('1.390.396 — les comptes d\'un dossier au plan repris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-comptes-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();

  it('la paie demande le compte qui manque, une fois, écrit aux comptes du dossier, et réunit ceux d\'avant', async () => {
    const email = `associe-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Associe', motDePasse: 'Un-bon-mot-de-passe' });
    const associe = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', associe, { methode: 'application' });
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const clinique = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Clinique Dentarel' })).corps.entreprise);
    // Le plan repris de l'ouverture, à six chiffres.
    expect((await api('POST', `/entreprises/${clinique}/compta/exercices`, associe, { annee: 2025, ouverture: [
      { compte: '101000', libelle: 'Capital', credit: '19186,273' }, { compte: '401000', libelle: 'Fournisseurs', credit: '500' }, { compte: '411000', libelle: 'Clients', debit: '1000' },
      { compte: '425000', libelle: 'Personnel, rémunérations dues', credit: '1200' }, { compte: '432100', libelle: 'État, retenues sur salaires', credit: '868,123' },
      { compte: '437100', libelle: 'TFP et FOPROLOS à payer', credit: '237,104' }, { compte: '453100', libelle: 'CNSS', credit: '2008,500' },
      { compte: '532000', libelle: 'Banque', debit: '20000' }, { compte: '541000', libelle: 'Caisse', debit: '3000' }] })).statut).toBe(201);
    expect((await api('POST', `/entreprises/${clinique}/paie/dossier`, associe, { changements: [
      { collection: 'employees', cle: 's1', rang: null, revision: null, contenu: { id: 's1', name: 'Aymen Salhi', grossSalary: 1200, hireDate: '2025-01-01', endDate: '', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'virement', iban: '' } }] })).statut).toBe(200);
    const url = `/entreprises/${clinique}/compta`;
    const ecritures = async () => (await api('GET', `${url}/ecritures?limite=500`, associe)).corps.ecritures as Ecriture[];
    const lignes = (e?: Ecriture) => (e?.lignes ?? []).map((l) => `${l.compte} ${Number(l.debit) ? 'D' : 'C'}`);
    // Ce que l'ancienne version a écrit en août : la paie à ses comptes ; la banque a réglé ceux du dossier.
    const saisir = async (date: string, journal: string, piece: string, L: [string, string, string][]) => {
      const r = await api('POST', `${url}/ecritures`, associe, { date, journal, piece, libelle: piece, lignes: L.map(([compte, debit, credit]) => ({ compte, debit, credit })) });
      expect([r.statut, r.corps.motif]).toEqual([201, undefined]);
      expect((await api('POST', `${url}/ecritures/valider`, associe, { ids: [String(r.corps.id)] })).statut).toBe(200);
    };
    await saisir('2025-08-31', 'OD', 'PAIE-08', [['640000', '7800', ''], ['645000', '1292,460', ''], ['661000', '237,104', ''], ['425', '', '6123,837'], ['4531', '', '2008,500'], ['4321', '', '960,123'], ['4335', '', '237,104']]);
    await saisir('2025-08-31', 'BQ', 'VIR-08', [['425000', '6273,837', ''], ['532000', '', '6273,837']]);
    await saisir('2025-09-15', 'BQ', 'DECL-08', [['432100', '960,123', ''], ['437100', '237,104', ''], ['453100', '2008,500', ''], ['532000', '', '3205,727']]);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const plusTard = async () => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined); };
    const fenetre = p.locator('#modal-root .modal').last(), titre = () => fenetre.locator('h2').innerText().then(net).catch(() => ''), toast = () => p.locator('#toast').innerText().then(net).catch(() => '');

    // ── Le paramétrage : chaque compte, et celui qui manque ──────────────────────────────────────────────
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${clinique}/comptabilite/paie/2025`);
    await p.locator('#pa-mois').waitFor({ timeout: 20_000 });
    await plusTard();
    await p.locator('#pa-mois').selectOption('10');
    await p.locator('[data-pa-vue="param"]').first().click();
    const comptes = p.locator('#pa-param tr', { hasText: 'Comptes de la paie' });
    await expect.poll(async () => net(await comptes.innerText()), { timeout: 15_000 }).toBe('Comptes de la paie 425000 · 453100 · 432100 · 4335 · 640000 · 645000 · 661000 ; à choisir : TFP et FOPROLOS à payer non réglé');
    await p.locator('#pa-comptes').click();
    await expect.poll(titre).toBe('Les comptes de la paie');
    const case_ = (role: string) => fenetre.locator(`#dcc-t [data-role="${role}"]`);
    expect(net(await fenetre.locator('#dcc-t tr', { has: p.locator('[data-role="irpp"]') }).innerText())).toBe('IRPP retenu sur les salaires le compte de ton plan');
    expect(net(await fenetre.locator('#dcc-t tr', { has: p.locator('[data-role="tfpFoprolos"]') }).innerText())).toBe('TFP et FOPROLOS à payer à choisir · dans ton plan : 437100');
    expect([await case_('irpp').inputValue(), await case_('tfpFoprolos').inputValue()]).toEqual(['432100', '437100']);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-comptes-1-paie.png') });
    await fenetre.getByRole('button', { name: 'Annuler', exact: true }).click();

    // ── Une avance en espèces : la question vient avant l'écriture, une seule fois ──────────────────────
    await p.locator('.pa-so [data-pa-vue="conges"]').click();
    await p.locator('#av-ajouter').click();
    await expect.poll(titre).toBe('Avance sur salaire');
    await fenetre.locator('[name=date]').fill('05/10/2025');
    await fenetre.locator('[name=amount]').fill('300');
    await fenetre.locator('[name=monthly]').fill('150');
    await fenetre.locator('[name=method]').selectOption('especes');
    await fenetre.locator('#ok').click();
    await expect.poll(titre, { timeout: 15_000 }).toBe('Quel compte, dans ce dossier ?');
    expect(await fenetre.locator('#dcc-t [data-role]').evaluateAll((xs) => xs.map((x) => `${(x as HTMLInputElement).dataset.role}=${(x as HTMLInputElement).value}`))).toEqual(['tfpFoprolos=437100']);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-comptes-2-question.png') });
    await fenetre.getByRole('button', { name: 'Retenir et continuer', exact: true }).click();
    await expect.poll(toast, { timeout: 15_000 }).toMatch(/^L'avance d'Aymen Salhi est enregistrée\.$/);
    await expect.poll(async () => lignes((await ecritures()).find((e) => e.date === '2025-10-05')), { timeout: 10_000 }).toEqual(['425000 D', '541000 C']);

    // ── Le bulletin : aucune question, et chaque part à son compte ──────────────────────────────────────
    await p.locator('.pa-so [data-pa-vue="mois"]').click();
    await expect.poll(async () => { if (!await p.locator('#bf').count()) await p.locator('#pa-bulletin').first().click({ timeout: 2_000 }).catch(() => {}); return p.locator('#bf').count(); }, { timeout: 20_000 }).toBe(1);
    // (N12) Établir un bulletin relit les écritures de l'année une fois, après l'avoir écrit ; elles se relisaient aussi avant.
    const relus: string[] = [];
    p.on('request', (r) => { if (/\/compta\/ecritures\?/.test(r.url())) relus.push(r.url()); });
    await fenetre.locator('#ok').click();
    await expect.poll(toast, { timeout: 15_000 }).toMatch(/^(Bulletin enregistré|Le bulletin d'octobre est fait)/);
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    expect(relus.length).toBe(1);
    const paie = async () => (await ecritures()).find((e) => e.journal === 'PAIE');
    await expect.poll(async () => [...new Set(lignes(await paie()))].sort(), { timeout: 10_000 }).toEqual(['425000 C', '432100 C', '437100 C', '453100 C', '640000 D', '645000 D', '661000 D']);
    const fiche = ((await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: { rolesCabinet?: Record<string, string> } }[]).find((f) => f.entreprise === clinique)?.contenu.rolesCabinet;
    expect(fiche).toMatchObject({ personnel: '425000', irpp: '432100', tfpFoprolos: '437100', cnss: '453100', caisse: '541000', salairesBruts: '640000' });

    // ── La clôture : ce que l'ancienne version a écrit à côté se dit, et se réunit ──────────────────────
    const exercice = async () => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${clinique}/comptabilite/exercice/2025`);
      await p.locator('#cl-sec-controles').waitFor({ timeout: 20_000 });
      await plusTard();
      await expect.poll(() => p.locator('#cl-sec-controles').innerText().then(net), { timeout: 20_000 }).toMatch(/Un seul compte par rôle/);
    };
    const controle = async (nom: string) => net(await p.locator('#cl-sec-controles tr', { hasText: nom }).first().innerText());
    await exercice();
    await expect.poll(() => controle('Un seul compte par rôle')).toMatch(/4 rôles sont tenus par deux comptes : celui de SkanFact et celui de ce dossier\. Personnel, rémunérations dues : 6 123,837 DT au crédit au 425, 5 073,837 DT au débit au 425000 ; .* Le bilan compte \d ?\d{3},\d{3} DT de trop de chaque côté\. Les réunir…$/);
    await p.locator('[data-ctrl="comptes"]').click();
    await expect.poll(titre, { timeout: 15_000 }).toBe('Réunir ces comptes ?');
    expect((await fenetre.locator('#rc-t tbody tr').allInnerTexts()).map((x) => net(x).replace(/ \d.*$/, ''))).toEqual(['Personnel, rémunérations dues', 'CNSS à payer', 'IRPP retenu sur les salaires', 'TFP et FOPROLOS à payer']);
    // Rien n'est déposé : le premier jour ouvert est en janvier ; l'écriture attend pourtant la dernière du 425, fin août.
    expect(await fenetre.locator('#rc-jour').inputValue()).toBe('2025-08-31');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-comptes-3-reunir.png') });
    await fenetre.getByRole('button', { name: 'Écrire au brouillard', exact: true }).click();
    await expect.poll(toast, { timeout: 15_000 }).toMatch(/^L'écriture qui réunit ces comptes est au brouillard : relis-la, puis valide-la\.$/);
    const od = (await ecritures()).find((e) => e.piece === 'RECLASSEMENT');
    expect([od?.statut, od?.date, od?.lignes.length]).toEqual(['brouillard', '2025-08-31', 8]);
    // Un second clic ne la refait pas ; validée, le contrôle se tait et le personnel ne doit que son avance.
    await exercice();
    expect(await controle('Un seul compte par rôle')).toMatch(/L'écriture qui réunit les comptes en double attend au brouillard : elle compte une fois validée\./);
    expect((await api('POST', `${url}/ecritures/valider`, associe, { ids: [String(od?.id)] })).statut).toBe(200);
    await exercice();
    expect(await controle('Un seul compte par rôle')).toMatch(/rien à signaler$/);
    const solde = async (compte: string) => (await ecritures()).filter((e) => e.statut !== 'brouillard').flatMap((e) => e.lignes).filter((l) => l.compte === compte).reduce((t, l) => t + Math.round(Number(l.debit) * 1000) - Math.round(Number(l.credit) * 1000), 0);
    expect([await solde('425'), await solde('4321'), await solde('4335'), await solde('4531')]).toEqual([0, 0, 0, 0]);
    expect([await solde('432100'), await solde('437100'), await solde('453100')]).toEqual([-868123, -237104, -2008500]);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
