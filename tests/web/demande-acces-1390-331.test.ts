// Demander l'accès à une entreprise déjà sur SkanFact, à la souris (1.390.331 ; base 0267). Skander, le 17/12/2026 : son
// père a créé l'entreprise de la famille ; s'il la crée aussi de son côté, que se passe-t-il ? Ce que le parcours vérifie :
//   - le fils tape le même matricule à la porte : le refus dit le chemin, et propose « Demander l'accès » ; un clic, et
//     la demande part (rien d'autre n'est créé) ;
//   - le père (le propriétaire) a reçu l'e-mail ; il trouve la demande dans Réglages › L'équipe, l'accepte en cochant
//     « Administrateur », et l'invitation du fils attend dans la même liste ;
//   - le fils qui avait créé un double SANS matricule, puis tape le matricule dans sa fiche, voit le même chemin
//     (« Demander l'accès » dans la fenêtre du matricule refusé).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { motif, rendre, t, typoFr } from '../../textes/index.ts';
import '../../web/src/textes.ts';
import type { Courriel } from '../../serveur/courriel.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const titre = (cle: string, v: Record<string, string | number> = {}) => { const s = rendre(t(cle, v), 'fr'); return s.charAt(0).toUpperCase() + s.slice(1); };
const phrase = (cle: string, v: Record<string, string | number> = {}) => typoFr(rendre(motif(cle, v), 'fr'));
const aplatir = (s: string) => s.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('demander l\'accès à une entreprise déjà sur SkanFact, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const partis: Courriel[] = [];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-acces-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 },
      { courriel: { envoyer: async (m) => { partis.push(m); } } });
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
  const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const personne = async (prenom: string, nom: string) => {
    const email = `${prenom.toLowerCase()}-${unique()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: `${prenom} ${nom}`, motDePasse: 'Un-bon-mot-de-passe' });
    let c = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } });
    if (c.corps.etat === 'code') {
      const code = /(\d{6})$/.exec(partis.filter((m) => m.a === email).at(-1)?.objet ?? '')?.[1] ?? '';
      c = await api('POST', '/connexion/code', undefined, { defi: c.corps.defi, code });
    }
    return { email, jeton: String(c.corps.jeton) };
  };
  const erreurs: string[] = [];
  const page = async (jeton: string) => {
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    return p;
  };
  const champ = (p: Page, cle: string) => p.locator('label.field').filter({ hasText: titre(cle) }).locator('input');
  const bouton = (p: Page, cle: string) => p.getByRole('button', { name: titre(cle), exact: true });
  const matricule = () => `${String(1000000 + Math.floor(Math.random() * 8999999))}${'ABCDEFGHJKLMNPQRSTVWXYZ'[Math.floor(Math.random() * 23)]}/A/M/000`;
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };

  it('le fils tape le matricule à la porte, demande l\'accès ; le père l\'accepte dans L\'équipe, comme administrateur', async () => {
    const pere = await personne('Hedi', 'Ben Amor');
    const mf = matricule();
    const ent = String((await api('POST', '/entreprises', pere.jeton, { raisonSociale: 'Sécurité Ben Amor', matriculeFiscal: mf })).corps.id);
    const fils = await personne('Skander', 'Ben Amor');

    // 1. La porte : le refus dit le chemin, et propose la demande.
    const p = await page(fils.jeton);
    await p.goto(serveur.adresse);
    await bouton(p, 'ecran.porte.demarrer_bouton').click();
    await champ(p, 'ecran.porte.raison').fill('Sécurité Ben Amor');
    await champ(p, 'ecran.porte.matricule').fill(mf.replace(/\//g, ' ').toLowerCase());
    await bouton(p, 'ecran.porte.creer').click();
    await p.locator('#porte-acces').waitFor({ timeout: 15_000 });
    expect(aplatir(await p.locator('form').innerText())).toContain(aplatir(phrase('base.entreprise.matricule_pris')));
    expect(aplatir(await p.locator('#porte-acces').innerText())).toContain(aplatir(phrase('ecran.porte.acces_texte')));
    await p.screenshot({ path: path.join(PHOTOS, 'demande-acces-1-porte.png') });
    partis.length = 0;
    await p.locator('#porte-demander-acces').click();
    await expect.poll(async () => aplatir(await p.locator('#porte-acces').innerText()), { timeout: 15_000 }).toBe(aplatir(phrase('ecran.porte.acces_envoye')));
    await p.screenshot({ path: path.join(PHOTOS, 'demande-acces-2-envoyee.png') });
    // Aucune entreprise de plus pour le fils ; le père a l'e-mail.
    expect(((await api('GET', '/moi', fils.jeton)).corps.entreprises as unknown[]).length).toBe(0);
    await expect.poll(() => partis.filter((m) => m.a === pere.email).map((m) => m.objet)).toEqual(['Skander Ben Amor demande à rejoindre Sécurité Ben Amor sur SkanFact']);

    // 2. Le père : la demande dans L'équipe ; il l'accepte comme administrateur.
    const q = await page(pere.jeton);
    await q.goto(`${serveur.adresse}/v10/?e=${ent}#/parametres`);
    await q.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await plusTard(q);
    await q.locator('#set-tabs [data-tab="equipe"]').click();
    await q.locator('#eqp-demandes').waitFor({ timeout: 15_000 });
    expect(aplatir(await q.locator('#eqp-demandes').innerText())).toContain(`Skander Ben Amor ${fils.email}`);
    await q.screenshot({ path: path.join(PHOTOS, 'demande-acces-3-equipe.png') });
    await q.locator('#eqp-demandes [data-eqp-accepter]').click();
    const fenetre = q.locator('#modal-root .modal').filter({ hasText: 'Accepter Skander Ben Amor' });
    await fenetre.locator('input[name="eqp-role"][value="administrateur"]').check();
    await fenetre.locator('#eqp-accepter-ok').click();
    await expect.poll(() => q.locator('#eqp-demandes').count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(async () => aplatir(await q.locator('#eqp-invitations').innerText().catch(() => '')), { timeout: 15_000 }).toContain(fils.email);
    await q.screenshot({ path: path.join(PHOTOS, 'demande-acces-4-acceptee.png') });
    await expect.poll(() => partis.filter((m) => m.a === fils.email).map((m) => m.objet)).toContain('Hedi Ben Amor t\'invite à rejoindre Sécurité Ben Amor sur SkanFact');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('le double créé sans matricule : la fiche société refuse le matricule, et propose la même demande', async () => {
    const pere = await personne('Mounir', 'Trabelsi');
    const mf = matricule();
    await api('POST', '/entreprises', pere.jeton, { raisonSociale: 'Atelier Trabelsi', matriculeFiscal: mf });
    const fille = await personne('Ines', 'Trabelsi');
    const double = String((await api('POST', '/entreprises', fille.jeton, { raisonSociale: 'Atelier Trabelsi' })).corps.id);
    const p = await page(fille.jeton);
    await p.goto(`${serveur.adresse}/v10/?e=${double}#/parametres/entreprise`);
    const mfChamp = p.locator('#pf [name="matricule"]');
    await mfChamp.waitFor({ timeout: 20_000 });
    await plusTard(p);
    await mfChamp.fill(mf);
    await p.locator('#save').click();
    const fenetre = p.locator('#modal-root .modal').filter({ hasText: 'Ton matricule fiscal n\'a pas changé' });
    await fenetre.waitFor({ timeout: 20_000 });
    expect(aplatir(await fenetre.innerText())).toContain(aplatir(phrase('base.entreprise.matricule_pris')));
    await p.screenshot({ path: path.join(PHOTOS, 'demande-acces-5-fiche.png') });
    partis.length = 0;
    await fenetre.locator('#mf-acces-demander').click();
    await expect.poll(async () => aplatir(await fenetre.locator('#mf-acces').innerText()), { timeout: 15_000 }).toContain('Ta demande est partie');
    await expect.poll(() => partis.filter((m) => m.a === pere.email).length).toBe(1);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
