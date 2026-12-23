// (1.390.320) Le lien du mois, à la souris (décidé avec Skander le 13/12/2026 ; docs/cadrage/00-les-trois-parcours.md
// § 4 ter). Ce que le parcours vérifie, écran ET serveur :
//   - Réglages › Tes clients et ton comptable : la carte dit ce que le lien portera pour le mois choisi (le mois fini) ;
//   - « Créer le lien » prépare les fichiers (les PDF des pièces, imprimés par le serveur ; les journaux), les dépose, publie,
//     et montre l'adresse avec « Copier le lien », « Par WhatsApp », « Par e-mail » ;
//   - le comptable ouvre l'adresse SANS compte : le nom de l'entreprise, le mois, la fin du lien, les fichiers ; il télécharge
//     le journal des ventes (le même texte que l'export) et tout d'un coup ;
//   - la gérante voit qu'il l'a ouvert ; « Retirer » (avec sa question) le ferme : le comptable lit « plus valable ».

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Courriel } from '../../serveur/courriel.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('le lien du mois, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  // (1.390.324) Un second serveur, qui envoie des e-mails (un relais d'essai : rien ne part) : l'envoi automatique.
  let relais: Awaited<ReturnType<typeof demarrer>>;
  const partis: Courriel[] = [];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-lien-mois-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    relais = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 },
      { courriel: { envoyer: async (m) => { partis.push(m); } } });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await relais?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown, ou = serveur.adresse) => {
    const r = await fetch(`${ou}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (x: string) => x.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };

  // Novembre (le mois fini) : deux factures émises au Café du Port, et un achat ; `plus`, des réglages de la fiche société.
  async function novembre(jeton: string, ent: string, ou: string, plus: Record<string, unknown>) {
      const auj0 = new Date();
      const moisFini = new Date(Date.UTC(auj0.getUTCFullYear(), auj0.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
      type Obj = { collection: string; cle: string; revision: number; rang: number | null; contenu: Record<string, unknown> };
      const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton, undefined, ou)).corps.objets as Obj[];
      const fiche = (await objets()).find((o) => o.collection === '_racine' && o.cle === 'company');
      const pose = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
        { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Amira Ben Salah',
          name: 'Quincaillerie El Amen', city: 'Sfax', address: '12 rue de la Liberté, Sfax', activity: 'commerce', ...plus } },
        { collection: 'clients', cle: 'c-port', rang: 0, revision: null, contenu: { id: 'c-port', name: 'Café du Port', city: 'La Goulette' } },
        { collection: 'suppliers', cle: 's-steg', rang: 0, revision: null, contenu: { id: 's-steg', name: 'STEG' } },
        { collection: 'purchases', cle: 'a-1', rang: 0, revision: null, contenu: { id: 'a-1', kind: 'facture', number: 'STEG-884512', date: `${moisFini}-16`, supplierId: 's-steg',
          currency: 'DT', fees: 0, withholdingRate: 0, createdAt: 1, lines: [{ label: 'Électricité', qty: 1, unitPrice: { '~n': '312.4' }, vatRate: 19, destination: 'charge' }] } },
      ] }, ou);
      expect(pose.statut, JSON.stringify(pose.corps)).toBe(200);
      const client = (await objets()).find((o) => o.cle === 'c-port')?.contenu;
      for (const [i, [jour, qte, net]] of ([['10', 1, '29.750'], ['20', 4, '119.000']] as const).entries()) {
        const r = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, jeton, { document: { id: `f${i}`, type: 'facture', number: '', status: 'brouillon', date: `${moisFini}-${jour}`,
          dueDate: `${moisFini}-28`, clientId: 'c-port', createdAt: i + 1, lines: [{ label: 'Ciment gris 50 kg', description: '', qty: qte, unit: 'sac', unitPrice: 25, vatRate: 19 }],
          discountRate: 0, withholdingRate: 0, applyStamp: false, currency: 'DT', payments: [] }, client, revision: null, rang: i + 1, netAPayer: net }, ou);
        expect(r.statut, JSON.stringify(r.corps)).toBe(200);
      }
    return moisFini;
  }

  it('Amira envoie le lien du mois fini à son comptable ; il l\'ouvre sans compte ; elle le voit, puis le retire', async () => {
    const email = `amira-lien-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Amira', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const ent = String((await api('POST', '/entreprises-essai', jeton)).corps.id);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    await novembre(jeton, ent, serveur.adresse, {});

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', acceptDownloads: true });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await cn.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    await cn.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/parametres/comptable`);
    const carte = p.locator('#p-lien-mois');
    await expect.poll(() => carte.isVisible(), { timeout: 20_000 }).toBe(true);
    await plusTard(p);
    // Le mois choisi d'office : le mois fini ; et ce que le lien portera.
    const mois = await carte.locator('#lm-mois').inputValue();
    const auj = new Date();
    const attendu = new Date(Date.UTC(auj.getUTCFullYear(), auj.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
    expect(mois).toBe(attendu);
    const contenu = net(await carte.locator('#lm-contenu').innerText());
    await expect.poll(async () => net(await carte.locator('#lm-liste').innerText())).toBe('Aucun lien envoyé pour l\'instant.');
    await carte.scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(PHOTOS, 'lien-du-mois-1.png') });
    // Deux factures en PDF, et les tableaux : journal des ventes, des achats, écritures, impayés (les deux sont échues).
    expect(contenu).toMatch(/^Il portera 2 factures et avoirs en PDF, \d+ tableaux \(journaux, écritures, impayés\)/);
    const nPdf = 2;

    await carte.locator('#lm-creer').click();
    const pret = p.locator('#modal-root .modal').filter({ has: p.locator('#lm-adresse') });
    await expect.poll(() => pret.isVisible(), { timeout: 90_000 }).toBe(true);
    expect(net(await pret.locator('h2').innerText())).toMatch(/^Le lien (de|d') \S+ \d{4} est prêt$/);
    const adresse = await pret.locator('#lm-adresse').inputValue();
    expect(adresse).toMatch(new RegExp(`^${serveur.adresse.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/lien-du-mois/#[A-Za-z0-9_-]{40,}$`));
    expect(await pret.getByRole('button').allInnerTexts()).toEqual(['Fermer', 'Par WhatsApp', 'Par e-mail', 'Copier le lien']);
    await p.screenshot({ path: path.join(PHOTOS, 'lien-du-mois-2.png') });
    await pret.getByRole('button', { name: 'Fermer' }).click();
    await expect.poll(async () => net(await carte.locator('#lm-liste').innerText())).toMatch(/pas encore ouvert/);

    // Le comptable, dans un autre navigateur, sans compte.
    const compta = await navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', acceptDownloads: true });
    const c = await compta.newPage();
    const erreursC: string[] = [];
    c.on('pageerror', (e) => erreursC.push(e.message));
    await c.goto(adresse);
    await expect.poll(async () => net(await c.locator('main').innerText()), { timeout: 15_000 }).toMatch(/^.+ — \S+ \d{4} Les fichiers du mois que .+ vous envoie par SkanFact\. Ce lien vaut jusqu'au \d+ \S+ \d{4}\./);
    const noms = await c.locator('ul.fichiers .nom').evaluateAll((els) => els.map((e) => (e.firstChild?.textContent ?? '').trim()));
    expect(noms).toContain(`journal-ventes-${mois}.csv`);
    expect(noms.filter((n) => n.endsWith('.pdf'))).toHaveLength(nPdf);
    await c.screenshot({ path: path.join(PHOTOS, 'lien-du-mois-3-comptable.png'), fullPage: true });
    const [dl] = await Promise.all([c.waitForEvent('download'), c.locator('ul.fichiers li').filter({ hasText: `journal-ventes-${mois}.csv` }).getByRole('button').click()]);
    expect(dl.suggestedFilename()).toBe(`journal-ventes-${mois}.csv`);
    const csv = fs.readFileSync(String(await dl.path()), 'utf8');
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(csv.split('\r\n').filter(Boolean).length).toBeGreaterThan(1);
    const [tout] = await Promise.all([c.waitForEvent('download'), c.locator('#tout').click()]);
    expect(tout.suggestedFilename()).toMatch(new RegExp(`-${mois}\\.zip$`));
    const zip = fs.readFileSync(String(await tout.path()));
    expect(zip.readUInt16LE(zip.length - 12)).toBe(noms.length);
    expect(erreursC).toEqual([]);

    // Amira voit qu'il l'a ouvert, puis le retire.
    await p.reload();
    await expect.poll(() => carte.isVisible(), { timeout: 20_000 }).toBe(true);
    await plusTard(p);
    await expect.poll(async () => net(await carte.locator('#lm-liste').innerText()), { timeout: 15_000 }).toMatch(/ouvert 1 fois, la dernière le \d{2}\/\d{2}\/\d{4} à \d{2}:\d{2} · 2 téléchargements/);
    await carte.scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(PHOTOS, 'lien-du-mois-4-vu.png') });
    await carte.locator('[data-lm-retirer]').click();
    const question = p.locator('#modal-root .modal').filter({ hasText: 'Retirer ce lien ?' });
    expect(net(await question.innerText())).toMatch(/ne s'ouvrira plus, et ses fichiers s'effacent/);
    await question.getByRole('button', { name: 'Retirer le lien' }).click();
    await expect.poll(async () => net(await carte.locator('#lm-liste').innerText())).toMatch(/· ses fichiers sont effacés · retiré le \d{2}\/\d{2}\/\d{4}/);
    expect(await carte.locator('[data-lm-retirer]').count()).toBe(0);
    await c.reload();
    await expect.poll(async () => net(await c.locator('main').innerText())).toMatch(/^Ce lien n'est plus valable Ce lien n'est plus valable \(retiré, ou passé ses 30 jours\)/);
    expect(erreurs).toEqual([]);
    await cn.close(); await compta.close();
  }, 240_000);

  it('(1.390.324) chaque mois, tout seul : à l\'ouverture de SkanFact, le lien du mois fini part à son comptable, une fois', async () => {
    const ou = relais.adresse;
    const email = `amira-auto-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Amira', motDePasse: 'Un-bon-mot-de-passe' }, ou);
    // Ce serveur envoie des e-mails : l'adresse se vérifie par le code reçu (« Ton code SkanFact : 482913 »).
    const defi = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } }, ou)).corps.defi);
    const code = /(\d{6})$/.exec(partis.filter((m) => m.a === email).at(-1)?.objet ?? '')?.[1] ?? '';
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi, code }, ou)).corps.jeton);
    const ent = String((await api('POST', '/entreprises-essai', jeton, undefined, ou)).corps.id);
    const comptable = `cabinet-karim-${Date.now()}@exemple.tn`;
    const moisFini = await novembre(jeton, ent, ou, { accountantEmail: comptable, lienMoisAuto: true });
    const avant = partis.length;

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await cn.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    await cn.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${ou}/v10/?e=${ent}#/dashboard`);
    await expect.poll(async () => net((await p.locator('#toast').textContent()) ?? ''), { timeout: 60_000 }).toMatch(new RegExp(`^Le lien (de|d') \\S+ \\d{4} est parti tout seul à ${comptable.replace(/[.]/g, '\\.')}`));
    await p.screenshot({ path: path.join(PHOTOS, 'lien-du-mois-auto-1.png') });
    // Ce qui est parti : un e-mail au comptable, le lien seul.
    const recus = partis.slice(avant).filter((m) => m.a === comptable);
    expect(recus).toHaveLength(1);
    const lien = /(https?:\/\/\S+\/lien-du-mois\/#[A-Za-z0-9_-]+)/.exec(recus[0]?.texte ?? '')?.[1] ?? '';
    expect(lien).not.toBe('');
    expect(`${recus[0]?.objet} ${recus[0]?.texte}`).not.toMatch(/Quincaillerie|El Amen|Amira|novembre|Café du Port/);
    // Le comptable l'ouvre : les fichiers de novembre.
    const c = await (await navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' })).newPage();
    await c.goto(lien.replace(/^https?:\/\/[^/]+/, ou));
    await expect.poll(async () => (await c.locator('ul.fichiers .nom').allInnerTexts()).join(' '), { timeout: 15_000 }).toContain(`journal-ventes-${moisFini}.csv`);
    // Une seconde ouverture ne renvoie rien.
    await p.reload();
    await p.waitForTimeout(7_000);
    expect(partis.slice(avant).filter((m) => m.a === comptable)).toHaveLength(1);
    // La carte le dit, et la case se décoche.
    await p.goto(`${ou}/v10/?e=${ent}#/parametres/comptable`);
    const carte = p.locator('#p-lien-mois');
    await expect.poll(() => carte.isVisible(), { timeout: 20_000 }).toBe(true);
    await expect.poll(async () => net(await carte.locator('#lm-liste').innerText()), { timeout: 15_000 }).toMatch(new RegExp(`parti par e-mail à ${comptable.replace(/[.]/g, '\\.')} le \\d{2}/\\d{2}/\\d{4}`));
    expect(await carte.locator('#lm-auto-c').isChecked()).toBe(true);
    await carte.scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(PHOTOS, 'lien-du-mois-auto-2.png') });
    await carte.locator('#lm-auto-c').uncheck();
    await expect.poll(async () => {
      const o = ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton, undefined, ou)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown> }[]);
      return o.find((x) => x.collection === '_racine' && x.cle === 'company')?.contenu.lienMoisAuto;
    }, { timeout: 15_000 }).toBe(false);
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 240_000);
});
