// (1.390.421) Un client repris avec deux ans à rattraper alignait vingt-quatre noms de mois en rouge, sans leur année, « janvier »
// deux fois. Trois mois se nomment, avec leur année quand ce n'est pas celle du jour ; au-delà, ils se comptent, et le retard dit
// depuis quand. Au 15 février 2027 : décembre 2026 est échu depuis le 28 janvier, janvier 2027 se dépose avant la fin du mois.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('(1.390.421) les mois en retard d\'un dossier : nommés jusqu\'à trois, comptés au-delà', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-retards-'));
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
    if (!r.ok) throw new Error(`${methode} ${chemin} : ${r.status} ${texte.slice(0, 200)}`);
    return (texte ? JSON.parse(texte) : {}) as Record<string, unknown>;
  };

  it('la fiche, la comptabilité, la liste des dossiers et les messages disent le même retard', async () => {
    const personne = async (nom: string) => {
      const email = `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
      const j = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
      await api('POST', '/moi/code', j, { methode: 'application' });
      return j;
    };
    const jeton = await personne('Leïla');
    const cab = (await api('POST', '/cabinets', jeton, { nom: 'Cabinet Ennour' })) as { id: string; code: string };
    const cabinet = cab.id;
    // Un dossier tenu au cabinet, ou un client sur SkanFact qui a donné son mandat : lui seul a une conversation.
    const repris = async (raisonSociale: string, from: string, gerante?: string) => {
      const ent = gerante ? String((await api('POST', '/entreprises', gerante, { raisonSociale })).id)
        : String((await api('POST', `/cabinets/${cabinet}/dossiers`, jeton, { raisonSociale })).entreprise);
      if (gerante) {
        const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, gerante, { codeCabinet: cab.code })).mandat);
        await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, jeton);
      }
      await api('PUT', `/cabinets/${cabinet}/fiches/${ent}`, jeton, { contenu: { contact: 'Yasmine Dridi', from }, revision: null });
      // Ses livres sont ouverts (un mois sans livre ne se dit pas en retard), et son année a commencé.
      for (let annee = Number(from.slice(0, 4)); annee <= 2027; annee++) await api('POST', `/entreprises/${ent}/compta/exercices`, jeton, { annee, ouverture: [] });
      await api('POST', `/entreprises/${ent}/compta/ecritures`, jeton, { date: '2027-01-20', journal: 'OD', piece: 'OD-1', libelle: 'Loyer de janvier', lignes: [{ compte: '613', debit: '850' }, { compte: '401', credit: '850' }] });
      return ent;
    };
    const deuxAns = await repris('Menuiserie Ben Salah', '2025-01');
    const deuxMois = await repris('Pharmacie Dridi', '2026-11');
    const troisMois = await repris('Garage Ennasr', '2026-10', await personne('Yasmine Dridi'));

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(new Date('2027-02-15T10:00:00+01:00'));
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    const aller = async (route: string) => { await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#${route}`); };
    const dit = (sel: string) => p.locator(sel).first().innerText({ timeout: 500 }).then(net).catch(() => '');

    // La fiche : le retard en une phrase courte.
    for (const [ent, phrase, titre, detail] of [
      [deuxAns, '24 mois en retard, depuis janvier 2025', '24 mois · à saisir, en retard', 'Le premier est en retard depuis le 28/02/2025'],
      [deuxMois, 'Novembre et décembre 2026 en retard', 'Novembre et décembre 2026 · à saisir, en retard', 'Le premier est en retard depuis le 28/12/2026'],
      // Un client relié n'a pas « à saisir » : rien n'est arrivé de lui, et chaque mois dit depuis quand.
      [troisMois, 'Octobre, novembre et décembre 2026 en retard', 'Octobre, novembre et décembre 2026 · rien reçu', 'Octobre est en retard depuis le 28/11/2026, novembre depuis le 28/12/2026, décembre depuis le 28/01.'],
    ]) {
      await aller(`/dossier/${ent}`);
      await expect.poll(() => dit('.fd-phrase'), { timeout: 30_000 }).toContain(phrase);
      await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 15_000 }).toContain(titre);
      expect(net(await p.locator('#view').innerText())).toContain(detail);
      if (ent === deuxAns) await p.screenshot({ path: path.join(PHOTOS, 'cabinet-retards-1-fiche.png') });
    }

    // Sa comptabilité.
    await aller(`/dossier/${deuxAns}/comptabilite`);
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 30_000 }).toContain('24 mois en retard, depuis janvier 2025');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-retards-2-compta.png') });

    // La liste des dossiers : court, et trois mois s'y nomment. (1.390.488) L'essai ouvrait le tableau de bord, qui ne dit pas ce retard : il lisait
    // « 24 mois en retard » sur la page qu'il quittait, et tombait quand la nouvelle arrivait plus vite.
    await aller('/dossiers');
    const enListe = (nom: string) => p.locator('#view tr[data-id]').filter({ hasText: nom }).locator('.cd-mo-c').innerText({ timeout: 500 }).then(net).catch(() => '');
    await expect.poll(() => enListe('Menuiserie Ben Salah'), { timeout: 30_000 }).toBe('24 mois en retard');
    expect([await enListe('Pharmacie Dridi'), await enListe('Garage Ennasr')]).toEqual(['nov. et déc. 2026 en retard', 'oct., nov. et déc. 2026 en retard']);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-retards-3-liste.png'), fullPage: true });

    // La conversation : le dossier à côté, et le message proposé, qui ne récite pas vingt-quatre mois.
    await aller('/messages');
    await expect.poll(() => dit('.msg-cote-mois b'), { timeout: 30_000 }).toBe('Octobre, novembre et décembre 2026 en retard');
    expect(await dit('.msg-cote-mois small')).toMatch(/^octobre 2026 : échu, pas encore déclaré · novembre 2026 : échu, pas encore déclaré · décembre 2026 : /);
    await cx.clock.setFixedTime(new Date('2027-03-30T10:00:00+01:00'));
    await p.goto('about:blank');
    await aller('/messages');
    await expect.poll(() => dit('.msg-cote-mois b'), { timeout: 30_000 }).toBe('4 mois en retard, depuis novembre 2026');
    expect(await dit('.msg-cote-mois small')).toBe('échus, pas encore déclarés');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-retards-4-message.png') });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
});
