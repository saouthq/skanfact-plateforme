// (1.390.275, l'essai du comptable qui garde Sage, n° 3 et 4) Chaque client et chaque fournisseur a son code dans Sage
// (CHOTELULY, FSEMOULE…). La balance des tiers le donne, colonne « N° compte tiers » : la fiche du dossier le garde au
// « Créer le livre », et le FEC exporté le porte en compte auxiliaire — Sage reprend le fichier sur SES tiers, au lieu
// d'en créer un « 411HOTELULYSSE » à côté de celui qui existe déjà.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('les codes des tiers de Sage, gardés et portés par le FEC (1.390.275)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-codes-'));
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

  it('le plan du cabinet : ses comptes et leurs noms entrent au plan du dossier, la fiche le garde, un compte repris se saisit sans question', async () => {
    const associe = await personne('Sonia');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Trabelsi' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Hôtel Dar Jerba' })).corps.entreprise);
    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', acceptDownloads: true })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    const choisir = async (bouton: ReturnType<Page['locator']>, nom: string, lignes: string[]) => {
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), bouton.click()]);
      await fc.setFiles({ name: nom, mimeType: 'text/csv', buffer: Buffer.from(lignes.join('\r\n'), 'latin1') });
    };
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/saisie`);
    await p.locator('#lv-reprendre').waitFor({ timeout: 30_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();

    // La balance générale de Sage : les collectifs à huit chiffres, sans le nom de qui doit quoi.
    await p.locator('#lv-reprendre').click();
    const f = p.locator('#modal-root .modal').first();
    await choisir(f.locator('#rf-csv'), 'BAL_GEN_DARJER.csv', ['Compte;Intitulé;Solde débiteur;Solde créditeur',
      '10100000;Capital social;;20 000,000', '41100000;Clients;8 200,250;', '40100000;Fournisseurs;;3 100,500', '53200000;BIAT;14 900,250;']);
    await p.getByRole('button', { name: 'Reprendre ces soldes', exact: true }).click();
    await expect.poll(async () => net(await f.locator('#rf-ecart').innerText()), { timeout: 10_000 }).toContain('Équilibrée : 23 100,500 de chaque côté');

    // Le plan comptable de Sage : les noms du cabinet, un compte sans solde, et ce qui ne se lit pas.
    await choisir(f.locator('#rf-plan'), 'PLAN_DARJER.csv', ['N° compte;Intitulé;Type', '10100000;Capital souscrit appelé versé;Total', '41100000;Clients ordinaires;Total',
      '40100000;Fournisseurs d\'exploitation;Total', '53200000;BIAT agence Djerba;Total', '60610000;Électricité STEG;Détail', 'TOTAL;Total classe 6;', '60610000;Électricité (doublon);Détail', '70610000;;Détail']);
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fen.innerText()), { timeout: 10_000 }).toMatch(/« PLAN_DARJER\.csv » donne 5 comptes avec leur intitulé : ils entreront au plan de ce dossier sous ces noms, et 4 lignes de la balance ci-dessous les prendront\./);
    expect(net(await fen.locator('#rf-plan-ecartees').innerText())).toBe('3 lignes écartées : ligne 7 — « TOTAL » n\'est pas un numéro de compte ; ligne 8 — le compte 60610000 est déjà plus haut ; ligne 9 — le compte 70610000 n\'a pas d\'intitulé');
    // (1.390.282) Les comptes que SkanFact écrira à la place des siens, proposés et modifiables : la banque passe au 53200001.
    expect(await fen.locator('#rf-roles [data-role]').evaluateAll((xs) => xs.map((x) => `${(x as HTMLInputElement).dataset.role}=${(x as HTMLInputElement).value}`)))
      .toEqual(['clients=41100000', 'fournisseurs=40100000', 'banque=53200000']);
    // (1.390.399) Un compte ne tient qu'un rôle : la banque écrite au compte des clients se refuse, la fenêtre reste ouverte.
    await fen.locator('#rf-roles [data-role="banque"]').fill('41100000');
    await fen.getByRole('button', { name: 'Reprendre 5 comptes', exact: true }).click();
    await expect.poll(async () => net(await p.locator('#toast').innerText()), { timeout: 10_000 }).toMatch(/Le 41100000 sert déjà à « .+ » : un compte ne tient qu'un rôle/);
    expect(await fen.locator('#rf-roles [data-role="banque"]').getAttribute('aria-invalid')).toBe('true');
    await fen.locator('#rf-roles [data-role="banque"]').fill('53200001');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-plan-1-apercu.png') });
    await fen.getByRole('button', { name: 'Reprendre 5 comptes', exact: true }).click();
    await expect.poll(() => f.locator('#rf-lignes input[name^="l"]').evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value)), { timeout: 10_000 })
      .toEqual(['Capital souscrit appelé versé', 'Clients ordinaires', 'Fournisseurs d\'exploitation', 'BIAT agence Djerba']);
    await expect.poll(async () => net(await f.locator('#rf-ecart').innerText())).toContain('Équilibrée : 23 100,500 de chaque côté');
    await f.getByRole('button', { name: 'Créer le livre', exact: true }).click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 20_000 }).toMatch(/Livre de \d{4} créé/);

    // La fiche du cabinet garde le plan ; rien n'est écrit chez le client.
    const plan = async () => ((await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: { planCabinet?: Record<string, string> } }[])
      .find((x) => x.entreprise === ent)?.contenu.planCabinet;
    const roles = async () => ((await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: { rolesCabinet?: Record<string, string> } }[])
      .find((x) => x.entreprise === ent)?.contenu.rolesCabinet;
    await expect.poll(roles, { timeout: 15_000 }).toEqual({ clients: '41100000', fournisseurs: '40100000', banque: '53200001' });
    await expect.poll(plan, { timeout: 15_000 }).toEqual({ '10100000': 'Capital souscrit appelé versé', '41100000': 'Clients ordinaires', '40100000': 'Fournisseurs d\'exploitation', '53200000': 'BIAT agence Djerba', '60610000': 'Électricité STEG' });

    // Rechargé, le livre nomme ses comptes du nom du cabinet, et 60610000 (sans solde) se saisit sans « Créer le compte ? ».
    await p.reload();
    await p.locator('#sa-lignes').waitFor({ timeout: 30_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#sa-journal').selectOption('BQ');
    await p.locator('#sa-libelle').fill('Facture STEG janvier');
    await p.locator('#sa-piece').fill('STEG-01');
    await p.locator('#sa-lignes input[data-k="compte"]').nth(0).fill('60610000');
    await p.locator('#sa-lignes input[data-k="debit"]').nth(0).fill('120,450');
    await p.locator('#sa-lignes input[data-k="compte"]').nth(1).fill('53200000');
    await p.locator('#sa-lignes input[data-k="credit"]').nth(1).fill('120,450');
    await p.locator('#sa-lignes input[data-k="credit"]').nth(1).press('Tab');
    await p.locator('#sa-ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/STEG-01|enregistrée|brouillard/i);
    expect(net(await p.locator('#modal-root').innerText().catch(() => ''))).not.toMatch(/Créer le compte/);
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/comptabilite/balance`);
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 20_000 }).toMatch(/41100000 Clients ordinaires/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-plan-2-balance.png') });
    // Le lettrage s'ouvre sur le compte clients du cabinet, pas sur 411.
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/comptabilite/lettrage`);
    await expect.poll(async () => net(await p.locator('#lv-compte option').first().innerText().catch(() => '')), { timeout: 20_000 }).toBe('41100000 — Clients ordinaires');
    expect(erreurs).toEqual([]);
  }, 180_000);
});
