// 1.390.158 — La revue indépendante (PONT-7) : la pièce que le client DÉSIGNE en l'envoyant (« Une pièce » › son achat
// FA-1001) se perdait en route : au Cabinet elle arrivait « à saisir », bouton « Saisir l'achat ». Et la copie d'un chèque
// jointe à une VENTE arrivait comme un achat. Désignée, elle arrive avec la carte de l'achat ; jointe à une vente, elle se range.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('la pièce désignée par le client arrive avec ce qu\'il a désigné (1.390.158)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-pieces-designees-'));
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
    const email = `${nom.split(' ')[0]}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  it('« FA-1001 » se vérifie au lieu de se saisir, le chèque d\'une vente se range,', async () => {
    const associe = await personne('Anis Gharbi');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Jlassi Conseil' })).corps as { id: string; code: string };
    const j = await personne('Sarra Mansour');
    const ent = String((await api('POST', '/entreprises', j, { raisonSociale: 'Boulangerie El Amal' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, j, { codeCabinet: cab.code })).corps.mandat);
    expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    const envoyer = async (nom: string, corps: Record<string, unknown>) => {
      const f = await api('POST', `/entreprises/${ent}/messages/fichiers`, j, { cote: 'entreprise', nom, contenu: PNG });
      expect((await api('POST', `/entreprises/${ent}/messages`, j, { cote: 'entreprise', texte: '', fichier: f.corps.id, ...corps })).statut).toBe(201);
    };
    await envoyer('cheque-hotel.png', { piece: { genre: 'facture', id: 'd-1', libelle: 'FAC-2026-001 · Hôtel Dar El Marsa' } });
    await envoyer('facture-fa-1001.png', { texte: 'Le justificatif de FA-1001.', piece: { genre: 'achat', id: 'p-1001', libelle: 'FA-1001 · Minoterie du Cap Bon · 4,500 DT' } });
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((x) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', x); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cab.id}#/pieces`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(600);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    const lignes = p.locator('#page-pieces .pc-r[data-piece]');
    await expect.poll(() => lignes.count(), { timeout: 15_000 }).toBe(2);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    // La plus récente d'abord : la facture désignée, « à vérifier », sans « Saisir l'achat ».
    await lignes.filter({ hasText: 'facture-fa-1001.png' }).click();
    const voir = p.locator('#pc-voir');
    await expect.poll(() => voir.locator('.pc-mot').innerText().then(net).catch(() => '')).toMatch(/^Sarra Mansour l'a rangée dans ses achats : FA-1001 · Minoterie du Cap Bon · 4,500 DT\. Rien à saisir : vérifie et classe\./);
    expect(net(await lignes.filter({ hasText: 'facture-fa-1001.png' }).innerText())).not.toMatch(/à saisir/);
    expect(await voir.getByRole('button', { name: 'Saisir l\'achat', exact: true }).count()).toBe(0);
    // Le chèque d'une vente : il se range, ce n'est pas un achat.
    await lignes.filter({ hasText: 'cheque-hotel.png' }).click();
    await expect.poll(() => voir.locator('.pc-mot').innerText().then(net).catch(() => '')).toMatch(/^Sarra Mansour l'a jointe à sa vente : FAC-2026-001 · Hôtel Dar El Marsa\. Ce n'est pas un achat : range-la avec sa vente\./);
    expect(net(await lignes.filter({ hasText: 'cheque-hotel.png' }).innerText())).not.toMatch(/à saisir/);
    expect(await voir.getByRole('button', { name: 'Saisir l\'achat', exact: true }).count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
