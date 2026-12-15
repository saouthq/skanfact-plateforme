// (1.390.239, essai A du 12 et 14/09/2028) Chez Électro Nour Sud, la Trésorerie d'Amira était vide (« Crée ton compte
// bancaire ») pendant que son cabinet lisait le solde au relevé qu'il rapprochait ; et son onglet Rapprochement s'offrait tel
// quel, sans un mot du pointage du cabinet. La gérante lit désormais ce que le cabinet suit, et son compte part de ce solde.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la banque que le cabinet suit, vue chez la gérante (1.390.239)', () => {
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

  it('la trésorerie vide part du solde du relevé du cabinet ; le rapprochement dit le pointage du cabinet', async () => {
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

    // La fiche de l'entreprise posée (sans assistant), sans banque.
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, client)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const fiche = objets.find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, client, { changements: [{ collection: '_racine', cle: 'company', rang: null,
      revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Amira Trabelsi' } }] })).statut).toBe(200);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    // Le cabinet s'apprend APRÈS le premier dessin de la Trésorerie, à coup sûr : sur une machine lente comme sur une
    // rapide (la preuve « appris après le dessin » restait verte quand la réponse arrivait avant le dessin).
    await p.route('**/messages/attente*', async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue().catch(() => undefined); });
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, client);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/tresorerie`);
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
    const espace = (x: string) => x.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
    // 1. La trésorerie vide : le solde du cabinet, et le compte qui en part (le lendemain de la fin du relevé).
    await expect.poll(async () => espace(await p.locator('#tre-cabinet').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain('Ton cabinet suit déjà ta banque : 11 238,350 DT à la fin du 20/03/2026, d\'après le relevé BIAT qu\'il a importé.');
    expect(espace(await p.locator('#first-acc').innerText())).toContain('Créer mon compte avec ce solde');
    await p.locator('#first-acc').click();
    await p.locator('#modal-root [name=opening]').waitFor({ timeout: 10_000 });
    expect(Number((await p.locator('#modal-root [name=opening]').inputValue()).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'))).toBe(11238.35);
    expect(await p.locator('#modal-root .modal').last().innerHTML()).toContain('21/03/2026');
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    // 2. Le rapprochement : le pointage du cabinet se dit au-dessus du sien.
    await p.locator('#t-tabs [data-tab="rapprochement"]').click({ timeout: 20_000 });
    await expect.poll(async () => espace(await p.locator('#tr-rappro-cabinet').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain('Ton cabinet rapproche aussi ta banque : relevés jusqu\'au 20/03/2026, 1 ligne rapprochée sur 3.');
    expect(erreurs).toEqual([]);
  }, 240_000);
});
