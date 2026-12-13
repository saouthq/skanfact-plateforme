// (1.390.242, essai B point 101) Deux factures ouvertes au même montant : la référence de la facture au libellé de la
// banque départage ; sans elle, l'écran dit « 2 factures au même montant », les met en tête et laisse cocher la bonne.


import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la Banque : deux factures au même montant', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-bq-meme-'));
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
  const personne = async (nom: string) => {
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  type Ligne = { compte: string; debit: string; credit: string; tiers: string | null; lettre: string | null; libelle: string };
  type Ecriture = { id: string; journal: string; piece: string; statut: string; lignes: Ligne[] };

  it('la référence au libellé propose sa facture ; sans référence, « 2 factures au même montant » à cocher', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Hôtel Dar Jerba' })).corps.entreprise);
    const ecrire = async (date: string, journal: string, piece: string, lignes: { compte: string; debit?: string; credit?: string; tiers?: string }[]) =>
      String((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date, journal, piece, libelle: piece, lignes })).corps.id);
    // Deux paires de factures d'agences, chaque paire au même montant (qui discrimine), validées, encore ouvertes.
    const factures: [string, string, string][] = [['K-2704-021', 'Agence Ulysse', '1486,215'], ['K-2704-022', 'Agence Lotos', '1486,215'],
      ['K-2704-023', 'Agence Zarzis', '639,407'], ['K-2704-024', 'Agence Kerkennah', '639,407']];
    const ventes: string[] = [];
    for (const [i, [piece, tiers, m]] of factures.entries()) ventes.push(await ecrire(`2027-04-0${i + 1}`, 'VT', piece, [{ compte: '411', tiers, debit: m }, { compte: '7061', credit: m }]));
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: ventes })).statut).toBe(200);
    const lignes = [{ date: '2027-04-20', libelle: 'VIR RECU INSTANCE TUN', reference: '', montant: '1486,215' },
      { date: '2027-04-21', libelle: 'VIR RECU FACT K-2704-024', reference: '', montant: '639,407' }];
    expect((await api('POST', `/entreprises/${ent}/compta/releves`, associe, { annee: 2027, compte: '532', banque: 'BIAT', fichier: 'avril.csv', empreinte: 'd'.repeat(64),
      soldeDebut: '0', soldeFin: '2125,622', lignes })).statut).toBe(201);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/banque/2027`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    const ligne = (txt: string) => p.locator('table.bq-t tr[data-bq-ligne]', { hasText: txt });
    await ligne('INSTANCE').waitFor({ timeout: 15_000 });
    const net = (s: string) => s.replace(/\s+/g, ' ');
    // La ligne qui nomme sa facture : proposée, et l'écran dit pourquoi (la référence, pas « même montant » seul).
    expect(await ligne('K-2704-024').getAttribute('data-groupe')).toBe('prop');
    expect(net(await ligne('K-2704-024').innerText())).toContain('réf. K-2704-024 au libellé');
    // Sans référence ni tiers : deux factures au même montant, à cocher ; rien ne se rapproche tout seul.
    expect(await ligne('INSTANCE').getAttribute('data-groupe')).toBe('dec');
    expect(net(await ligne('INSTANCE').innerText())).toContain('2 factures au même montant');
    await ligne('INSTANCE').locator('td.bq-d').click();
    const livre = p.locator('.bq-livre');
    await expect.poll(async () => net(await livre.innerText()), { timeout: 10_000 }).toContain('2 factures non réglées portent ce montant');
    const t = net(await livre.innerText());
    expect(t).not.toContain('Rien dans le livre');
    expect(t).toMatch(/K-2704-021[\s\S]*K-2704-022|K-2704-022[\s\S]*K-2704-021/);
    expect(await p.locator('#bq-principal').count()).toBe(0);
    await livre.locator('tr[data-bq-piece]', { hasText: 'K-2704-022' }).locator('td.bq-c').click();
    await expect.poll(() => p.locator('#bq-principal').innerText().catch(() => ''), { timeout: 10_000 }).toMatch(/Écrire et rapprocher|Rapprocher et lettrer/);
    await p.locator('#bq-principal').click();
    await expect.poll(() => ligne('INSTANCE').count(), { timeout: 15_000 }).toBe(0);
    // Au serveur : le règlement solde K-2704-022 (Agence Lotos), pas l'autre.
    const ecr = (await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as Ecriture[];
    const reg = ecr.filter((e) => e.journal === 'BQ' && e.lignes.some((l) => l.compte === '411'));
    expect(reg.length).toBe(1);
    expect(reg[0]?.lignes.find((l) => l.compte === '411')?.tiers).toBe('Agence Lotos');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
