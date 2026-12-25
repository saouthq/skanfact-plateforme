// (1.390.237, essai B du 14/07/2028) La paie au cabinet : en janvier 2027, les quatre salariés de Samia, payés en décembre
// 2026, se disaient « nouveau ce mois » (« 4 embauches ce mois ») ; et des bulletins validés dans un exercice clos
// laissaient l'étape « Écriture de paie » orange, sans phrase ni geste.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la paie au cabinet : janvier comparé à décembre, l\'écriture d\'un exercice clos (1.390.237)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-paie-cab-1390237-'));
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
  // Ce que le point de contact envoie : un nombre non entier en texte exact (web/public/plateforme/pont.js).
  const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
    : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
  const personne = async (nom: string) => {
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  const page = async (jeton: string, erreurs: string[]) => {
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    return p;
  };

  const plusTard = async (p: import('playwright-core').Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const espace = (x: string) => x.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

  it('janvier ne dit pas « nouveau » des salariés payés en décembre ; un exercice clos dit pourquoi l\'écriture n\'est pas là', async () => {
    const associe = await personne('associe');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Cabinet Hatem Ben Youssef' })).corps;
    const cabinet = String(cab.id);
    const patron = await personne('client');
    const ent = String((await api('POST', '/entreprises', patron, { raisonSociale: 'Dar Jerba SARL' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, patron, { codeCabinet: cab.code, perimetre: ['comptabilite', 'declarations', 'paie'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    for (const an of [2025, 2026]) expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: an, ouverture: [] })).statut).toBe(201);
    const cloture = await api('POST', `/entreprises/${ent}/compta/exercices/2025/cloturer`, associe, {});
    expect(cloture.statut, JSON.stringify(cloture.corps)).toBe(200);
    // La fiche de Dar Jerba porte son matricule CNSS ; celle du dossier au Cabinet en porte un autre.
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, patron)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const fiche = objets.find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, patron, { changements: [{ collection: '_racine', cle: 'company', rang: null,
      revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Nadia Ben Salah', cnss: '654321-11' } }] })).statut).toBe(200);
    expect((await api('PUT', `/cabinets/${cabinet}/fiches/${ent}`, associe, { contenu: { cnssEmployeur: '123456-72' }, revision: null })).statut).toBe(200);
    const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
    const sal = (id: string, name: string, brut: number) => ({ id, name, grossSalary: brut, hireDate: '2022-03-01', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] });
    const S = [sal('s1', 'Sami Gharbi', 1234.5), sal('s2', 'Mouna Jaziri', 987.25)];
    const bul = (x: ReturnType<typeof sal>, y: number, m: number) => {
      const saisie = { gross: x.grossSalary, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
      return { id: `b-${x.id}-${y}-${m}`, employeeId: x.id, year: y, month: m, ...saisie, computed: ecran.computePayslip(x, saisie, ecran.baremesPaie({})), accountId: '', method: 'especes', reference: '', issuedAt: `${y}-${String(m).padStart(2, '0')}-28`, valideLe: `${y}-${String(m).padStart(2, '0')}-28` };
    };
    const ecrire = async (changements: { collection: string; cle: string; contenu: unknown }[]) => api('POST', `/entreprises/${ent}/paie/dossier`, associe,
      { changements: changements.map((c) => ({ ...c, rang: null, revision: null, contenu: encoder(c.contenu) })) });
    expect((await ecrire(S.map((x) => ({ collection: 'employees', cle: x.id, contenu: x })))).statut).toBe(200);
    const poses = await ecrire(S.flatMap((x) => [{ ...bul(x, 2025, 11), valideLe: null }, bul(x, 2025, 12), bul(x, 2026, 1)]).map((b) => ({ collection: 'payslips', cle: b.id, contenu: b })));
    expect(poses.statut, JSON.stringify(poses.corps)).toBe(200);

    const erreurs: string[] = [];
    const p = await page(associe, erreurs);
    const paieDe = async (an: number, mois: number) => {
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/paie/${an}`);
      await p.reload();
      await p.locator('#pa-mois').waitFor({ timeout: 20_000 });
      await plusTard(p);
      await p.locator('#pa-mois').selectOption(String(mois));
    };
    // 1. Janvier 2026 se compare à décembre 2025 : ni « nouveau », ni « 2 embauches ce mois ».
    await paieDe(2026, 1);
    await expect.poll(async () => espace(await p.locator('#pa-bulletins').innerText().catch(() => '')), { timeout: 20_000 }).toContain('Sami Gharbi');
    const tableau = espace(await p.locator('#pa-bulletins').innerText());
    expect(tableau).not.toContain('nouveau');
    // Depuis la 1.390.385, un salarié sans mois d'avant ne se dit plus « nouveau » mais « pas de bulletin en décembre » ou « premier
    // bulletin fait ici » : décembre bien lu, aucun des deux, et la carte du brut compte ses deux bulletins.
    expect(tableau).not.toMatch(/pas de bulletin en décembre|premier bulletin fait ici/);
    expect(espace(await p.locator('.cp-pa-tuiles').innerText())).toContain('2 bulletins · décembre : 2');
    expect(espace(await p.locator('#view').innerText())).not.toContain('embauches ce mois');
    // 2. Décembre 2025, exercice clos : l'étape dit pourquoi l'écriture n'est pas là, et le bandeau mène à « Rouvrir ».
    await paieDe(2025, 12);
    await expect.poll(async () => espace(await p.locator('#pa-clos').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain('L\'exercice 2025 est clos : l\'écriture de paie de décembre ne peut pas s\'y écrire.');
    expect(espace(await p.locator('#pa-frise').innerText())).toContain('l\'exercice 2025 est clos : à rouvrir pour l\'écrire');
    // (1.390.238, essai B du 14/09/2028) Valider des bulletins dans l'exercice clos : le toast ne dit plus l'écriture « au brouillard ».
    await paieDe(2025, 11);
    await p.locator('#pa-valider-bul').click({ timeout: 20_000 });
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    await expect.poll(async () => espace(await p.locator('#toast').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain('L\'exercice 2025 est clos : l\'écriture de paie de novembre ne s\'y écrit pas tant qu\'il n\'est pas rouvert.');
    expect(espace(await p.locator('#toast').innerText())).not.toContain('au brouillard');
    await paieDe(2025, 12);
    await p.locator('#pa-vers-exercice').click();
    await expect.poll(() => p.url(), { timeout: 10_000 }).toContain(`/dossier/${ent}/comptabilite/exercice/2025`);
    // 3. Le fichier CNSS : les deux matricules sont dits avant le fichier ; vidé au dossier, c'est celui du client qui sert.
    await paieDe(2026, 1);
    await p.locator('.pa-so [data-pa-vue="cnss"]').click();
    await expect.poll(async () => espace(await p.locator('#pa-cnss-deux').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain('Deux matricules CNSS employeur — la fiche du dossier porte 123456-72, celle de Dar Jerba SARL porte 654321-11.');
    await p.locator('#pa-cnss-deux [data-pa-emp="employeur"]').click();
    await p.locator('#f-cnss').waitFor();
    await p.locator('#f-cnss').fill('');
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    await expect.poll(() => p.locator('#pa-cnss-deux').count(), { timeout: 20_000 }).toBe(0);
    await expect.poll(async () => ((await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: { cnssEmployeur?: string } }[])
      .find((f) => f.entreprise === ent)?.contenu.cnssEmployeur ?? '', { timeout: 20_000 }).toBe('');
    await expect.poll(async () => espace(await p.locator('#pa-fichier-bloc').innerText().catch(() => '')), { timeout: 20_000 }).toContain('Sami Gharbi');
    expect(espace(await p.locator('#pa-fichier-bloc').innerText())).not.toContain('Le matricule CNSS de l\'employeur');
    expect(erreurs).toEqual([]);
  }, 240_000);

  // (1.390.385, essai du cabinet « Nejla » ; 1.390.421) N8 : la contribution de solidarité prend le taux de la loi du mois (1 %
  // en janvier 2027) ; à qui n'en doit pas, elle dit pourquoi, jamais « 0 % ». N6 : une embauche de 2025 dont on fait le premier bulletin n'est pas « nouveau
  // ce mois ». N7 : ce que SkanFact ne sait pas contrôler ne se compte pas « juste ». N11 : tous les bulletins faits, le
  // pointage mène au mois.
  it('janvier 2027 au cabinet : la solidarité à 1 %, et pourquoi elle n\'est pas due sous 5 000 DT par an, chaque premier bulletin sa raison, et ce qui reste à vérifier n\'est pas « juste »', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Boutique Ennour' })).corps.entreprise);
    for (const an of [2026, 2027]) expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: an, ouverture: [] })).statut).toBe(201);
    const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
    const sal = (id: string, name: string, brut: number, embauche: string, contrat = 'cdi') => ({ id, name, grossSalary: brut, hireDate: embauche, contract: contrat, headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] });
    const latifa = sal('s1', 'Latifa Ayari', 510, '2025-02-01', 'cdd'), mouna = sal('s2', 'Mouna Jaziri', 987.25, '2022-03-01'), bilel = sal('s3', 'Bilel Gharbi', 1234.5, '2027-01-11');
    const bul = (x: ReturnType<typeof sal>, y: number, m: number) => {
      const saisie = { gross: x.grossSalary, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
      return { id: `b-${x.id}-${y}-${m}`, employeeId: x.id, year: y, month: m, ...saisie, computed: ecran.computePayslip(x, { ...saisie, year: y, month: m }, ecran.baremesPaie({})), accountId: '', method: 'especes', reference: '', issuedAt: `${y}-${String(m).padStart(2, '0')}-28` };
    };
    const ecrire = async (l: { collection: string; cle: string; contenu: unknown }[]) => {
      const r = await api('POST', `/entreprises/${ent}/paie/dossier`, associe, { changements: l.map((c) => ({ ...c, rang: null, revision: null, contenu: encoder(c.contenu) })) });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    };
    await ecrire([latifa, mouna, bilel].map((x) => ({ collection: 'employees', cle: x.id, contenu: x })));
    // Mouna a été payée ici en novembre, pas en décembre ; Latifa jamais ; Bilel entre le 11 janvier.
    await ecrire([bul(mouna, 2026, 11), bul(latifa, 2027, 1), bul(mouna, 2027, 1)].map((b) => ({ collection: 'payslips', cle: b.id, contenu: b })));

    const erreurs: string[] = [];
    const p = await page(associe, erreurs);
    await p.context().clock.setFixedTime(new Date('2027-02-10T10:00:00+01:00'));
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/paie/2027`);
    await p.locator('#pa-mois').waitFor({ timeout: 25_000 });
    await plusTard(p);
    await p.locator('#pa-mois').selectOption('1');
    const lire = async (sel: string) => espace(await p.locator(sel).first().innerText({ timeout: 2_000 }).catch(() => ''));

    // N11 et N8 : depuis le pointage, le bulletin de Bilel, le dernier du mois. L'aperçu lui retient 1 %, sans phrase.
    await p.locator('#pa-frise li[data-pa-vue="pointage"]').click();
    await p.locator('#pa-pt-preparer').click({ timeout: 15_000 });
    const fenetre = p.locator('#modal-root .modal').last();
    await expect.poll(() => fenetre.innerText().then(espace), { timeout: 10_000 }).toContain('Bilel Gharbi');
    expect(await p.locator('#bf-css').count()).toBe(0);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-paie-421-fenetre.png') });
    await fenetre.locator('#ok').click();
    await expect.poll(() => lire('#toast'), { timeout: 15_000 }).toMatch(/^Les 3 bulletins de janvier sont faits\. Ensuite : /);
    await expect.poll(() => p.locator('#pa-bulletins').count(), { timeout: 10_000 }).toBe(1);

    // N6 : chacun sa raison, et « nouveau » pour personne.
    const tableau = async () => lire('#pa-bulletins');
    await expect.poll(tableau).toContain('premier bulletin fait ici');
    expect((await tableau()).match(/premier bulletin fait ici/g)).toHaveLength(1);
    expect(await tableau()).toMatch(/Bilel Gharbi entrée le 11\/01\/2027 · 18 jours sur 26 854,654 DT 723,266 DT entrée /);
    expect(await tableau()).toContain('pas de bulletin en décembre');
    expect(await tableau()).not.toContain('nouveau');
    // N7 : le SMIG, que SkanFact ne connaît pas, se compte à part, sans coche.
    expect(await lire('#pa-controles')).toMatch(/\d+ contrôles · \d+ justes?.* · \d+ à vérifier toi-même/);
    const smig = p.locator('#pa-controles [data-ctl="pasfait"]').filter({ hasText: 'SMIG' });
    expect(espace(await smig.innerText())).toMatch(/^\? Le SMIG · SkanFact ne connaît pas le SMIG de 2027 : compare-le toi-même au plus bas, Latifa Ayari, 510,000/);
    // La loi de finances 2027 est lue : les taux du dossier se comptent justes, avec celui de la solidarité du mois.
    expect(await p.locator('#pa-relus').count()).toBe(0);
    expect(espace(await p.locator('#pa-controles').innerText())).not.toContain('pas encore relue');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-paie-385-mois.png') });
    // N8, sur le bulletin : la ligne de la contribution porte sa raison, pas un taux.
    await p.locator('#pa-bulletins tr[data-bul]').filter({ hasText: 'Latifa Ayari' }).first().click();
    await expect.poll(() => lire('#view'), { timeout: 10_000 }).toMatch(/Contribution sociale de solidarité\s*non due, l'imposable de l'année ne dépasse pas 5 000 DT/);
    expect(await lire('#view')).not.toMatch(/0 % de l'imposable/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-paie-385-bulletin.png') });
    // N11 : revenu au pointage, tous les bulletins faits, la page a sa suite.
    await p.locator('#pa-frise li[data-pa-vue="pointage"]').click();
    await p.locator('#pa-pt-suite').click({ timeout: 15_000 });
    await expect.poll(() => p.locator('#pa-bulletins').count(), { timeout: 10_000 }).toBe(1);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
