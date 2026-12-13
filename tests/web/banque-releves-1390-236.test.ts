// (1.390.236, essai A du 12/07/2028) Un relevé d'une ligne, importé et rapproché d'office après celui du 10/07 resté à
// traiter : la Banque du cabinet disait « Juillet 2028 est rapproché — 1 mouvement sur 1 », et le Tableau de bord
// « Banque rapprochée au 12/07 ». Le relevé d'avant disparaissait derrière la coche verte.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('un mois de banque n\'est rapproché que si tous ses relevés le sont (1.390.236)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-banque-1390236-'));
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

  type Releve = { id: string; lignes: { id: string; niveau: string; rapprochement: { ecriture: string; rang: number; niveau: string; auto: boolean } | null }[] };
  const releves = async (ent: string, jeton: string) => (await api('GET', `/entreprises/${ent}/compta/releves?annee=2026`, jeton)).corps.releves as Releve[];

  it('le relevé traité ne cache pas celui d\'avant : l\'écran le montre, le Tableau de bord s\'arrête à la veille de sa première ligne', async () => {
    const client = await personne('client');
    const associe = await personne('associe');
    const ent = String((await api('POST', '/entreprises', client, { raisonSociale: 'Électro Wafa SARL' })).corps.id);
    const cab = await api('POST', '/cabinets', associe, { nom: 'Cabinet Ben Salah' });
    const cabinet = String(cab.corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: String(cab.corps.code) })).corps.mandat);
    expect((await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    const saisir = async (date: string, journal: string, piece: string, libelle: string, lignes: [string, string, string, string?][]) => {
      const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date, journal, piece, libelle, lignes: lignes.map(([compte, debit, credit, tiers]) => ({ compte, debit, credit, ...(tiers ? { tiers } : {}) })) });
      expect(r.statut, JSON.stringify(r.corps)).toBe(201);
      return String(r.corps.id);
    };
    const ids = [
      await saisir('2026-01-01', 'AN', 'AN-1', 'Solde de la banque repris', [['532', '10000', ''], ['101', '', '10000']]),
      await saisir('2026-03-20', 'BQ', 'VIR-2', 'Virement Plastimed', [['532', '1000,250', ''], ['411', '', '1000,250', 'Plastimed Câbles']]),
    ];
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids })).statut).toBe(200);
    // Le relevé du 02 au 05/03, pas traité ; puis celui du 20/03, d'une ligne, rapprochée.
    expect([200, 201]).toContain((await api('POST', `/entreprises/${ent}/compta/releves`, associe, { annee: 2026, compte: '532', banque: 'BIAT', fichier: 'mars-a.csv', empreinte: 'c'.repeat(64), soldeDebut: '10000', soldeFin: '10238,100',
      lignes: [{ date: '2026-03-02', libelle: 'FRAIS TENUE DE COMPTE', reference: 'R1', montant: '-11,900' }, { date: '2026-03-05', libelle: 'VIR RECU SOTUFIL', reference: 'R2', montant: '250' }] })).statut);
    expect([200, 201]).toContain((await api('POST', `/entreprises/${ent}/compta/releves`, associe, { annee: 2026, compte: '532', banque: 'BIAT', fichier: 'mars-b.csv', empreinte: 'd'.repeat(64), soldeDebut: '10238,100', soldeFin: '11238,350',
      lignes: [{ date: '2026-03-20', libelle: 'VIR PLASTIMED CABLES', reference: 'R3', montant: '1000,250' }] })).statut);
    const rel = (await releves(ent, associe)).find((r) => r.lignes.length === 1);
    const ecr = ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as { id: string; lignes: { id: string; compte: string }[] }[]).find((x) => x.id === ids[1]);
    const l532 = ecr?.lignes.find((l) => l.compte === '532');
    expect((await api('POST', `/entreprises/${ent}/compta/releves/${rel?.id}/rapprochements`, associe, { poses: [{ ligne: rel?.lignes[0]?.id, ecritureLigne: l532?.id, niveau: 'certain' }] })).corps).toEqual({ poses: 1 });

    // Le Tableau de bord : rapprochée au 01/03, la veille de la première ligne sans écriture (et non au 20/03).
    const revue = JSON.stringify((await api('GET', `/cabinets/${cabinet}/revue?annee=2026`, associe)).corps);
    expect(revue).toContain('"rapproche":"2026-03-01"');
    expect(revue).not.toContain('"rapproche":"2026-03-20"');

    const erreurs: string[] = [];
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/banque/2026`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('[data-cp-mois="2026-03"]').click();
    // Le relevé du 20/03 choisi (comme juste après son import) : il est rapproché, mais pas mars.
    await p.locator('#bq-releve').selectOption(String(rel?.id));
    // Le relevé du 20/03 est rapproché, mais pas mars : l'écran nomme le relevé d'avant et y mène.
    await expect.poll(async () => (await p.locator('#bq-autre-releve').innerText().catch(() => '')).replace(/\s+/g, ' '), { timeout: 15_000 })
      .toMatch(/Ce relevé est rapproché, pas encore mars 2026 Le relevé du \d{2}\/03\/2026 au \d{2}\/03\/2026 a encore 2 lignes sans écriture\./);
    expect(await p.locator('.bq-fini2').count()).toBe(0);
    // (1.390.243, essai A) Une ligne rapprochée de ce relevé choisie : « Traiter ce relevé » mène à l'autre relevé, sans
    // ouvrir la fenêtre d'écriture de cette ligne (le bandeau portait l'id du bouton « Écrire autre chose »).
    await p.locator('.bq-f [data-bq-filtre="ok"]').click();
    await p.locator('table.bq-t tr[data-bq-ligne] td.bq-d').first().click();
    await p.locator('[data-bq-autre]').click();
    await p.waitForTimeout(600);
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    await expect.poll(() => p.locator('.bq-f').innerText().then((t) => t.replace(/\s+/g, ' ')), { timeout: 15_000 }).toMatch(/^2 Toutes 0 Rapprochées/);
    expect(await p.locator('#bq-autre-releve').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await ctx.close();
  }, 120_000);
});
