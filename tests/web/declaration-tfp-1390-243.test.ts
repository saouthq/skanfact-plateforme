// (1.390.243, essai A) La paie faite chez la gérante, portée au 4335 sans bulletin au cabinet : la déclaration du mois
// compte « TFP et FOPROLOS ensemble » dans son total ; ils étaient « — · à vérifier » et hors du total.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
// « 1 234,567 DT » : le montant affiché, en millimes.
const millimes = (t: string) => Math.round(Number(t.replace(/[\s\u00a0\u202f]|DT/g, '').replace(',', '.')) * 1000);

describe('la déclaration du cabinet : la TFP et le FOPROLOS portés ensemble', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-decl-tfp-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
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

  it('la paie portée au 4335 sans bulletin : « TFP et FOPROLOS ensemble » au formulaire et dans le total ; le dépôt se pointe', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Quincaillerie El Amen' })).corps.entreprise);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: 2026, ouverture: [] })).statut).toBe(201);
    // La paie de mars, établie ailleurs (chez la gérante) : le livre porte la retenue au 4321 et les deux taxes au 4335.
    const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2026-03-31', journal: 'OD', piece: 'PAIE-03', libelle: 'Salaires de mars', lignes: [
      { compte: '641', debit: '4650,000' }, { compte: '661', debit: '139,517' }, { compte: '4321', credit: '508,709' }, { compte: '4335', credit: '139,517' }, { compte: '421', credit: '4141,291' }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: [String(r.corps.id)] })).statut).toBe(200);
    const rs = 508709, tfp = 139517;

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/declaration/2026`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#dc-mois').waitFor({ timeout: 15_000 });
    await p.locator('#dc-mois').selectOption('2026-03');
    const total = p.locator('tr.dc-total');
    await total.waitFor({ timeout: 15_000 });
    const texte = (await p.locator('#view').innerText()).replace(/[\u00a0\u202f]/g, ' ');
    const enDt = (m: number) => `${Math.floor(m / 1000).toLocaleString('fr-FR').replace(/[\u00a0\u202f]/g, ' ')},${String(m % 1000).padStart(3, '0')}`;
    expect(texte).toContain('TFP et FOPROLOS ensemble (compte 4335)');
    expect(texte).toContain('Compris avec la TFP, ligne au-dessus');
    expect(texte).toContain(enDt(tfp));
    // Le total compte la retenue et les deux taxes ; il ne dit plus qu'il les laisse de côté.
    const cellule = (await total.locator('td.r').last().innerText()).replace(/[\u00a0\u202f]/g, ' ');
    expect(millimes((/\d[\d ]*,\d{3}/.exec(cellule) ?? [''])[0])).toBe(rs + tfp);
    expect(await total.innerText()).not.toMatch(/FOPROLOS|formation professionnelle/);
    // Préparer, puis marquer déposé : le pointage relit le même livre (avec la paie), sans faux écart.
    await p.locator('#dc-preparer').click();
    await expect.poll(() => p.locator('#dc-deposee').count(), { timeout: 15_000 }).toBe(1);
    await p.locator('#dc-deposee').click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#dc-deposee').innerText(), { timeout: 15_000 }).toMatch(/^✓?\s*Déposée le /);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
