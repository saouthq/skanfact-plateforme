// Le fond d'une ouverture, à l'écran (1.390.386, S2 ; docs/caisse.md, « Le fond de l'ouverture entre dans la Trésorerie »). Rania,
// caissière, ouvre l'étage avec cent dinars de monnaie ; Salma lit à l'accueil qu'il reste à dire d'où ils viennent, le dit d'un
// geste, et la Trésorerie est les tiroirs. La recette portée à la banque, tapée le lendemain, ne sort pas deux fois.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('le fond d\'une ouverture, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-fond-'));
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
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/[\s\u202f]+/g, ' ').trim();
  const jour = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

  it('Rania ouvre l\'étage avec cent dinars ; Salma dit d\'où ils viennent ; le versement tapé le lendemain ne sort pas deux fois', async () => {
    const inscrire = async (nom: string, appareil: string) => {
      const email = `${nom.toLowerCase()}-fond-${Date.now()}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
      return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
    };
    const s = await inscrire('Salma', 'Premier');
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', s.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email: s.email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Salma', type: 'navigateur' } });
    const salma = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', salma, { raisonSociale: 'Maison Yasmine' })).corps.id);
    const fiche = ((await api('GET', `/entreprises/${ent}/dossier-v10`, salma)).corps.objets as { collection: string; cle: string; revision: number; contenu: object }[]).find((o) => o.collection === '_racine' && o.cle === 'company');
    const compte = (id: string, name: string, kind: string, rang: number, opening: number) => ({ collection: 'accounts', cle: id, rang, revision: null, contenu: { id, name, kind, bank: '', rib: '', opening, openingDate: jour, isDefault: kind === 'banque', statementBalance: '', notes: '' } });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, salma, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, name: 'Maison Yasmine', managerName: 'Salma', city: 'Tunis' } },
      compte('k-bas', 'Rez-de-chaussée', 'caisse', 0, 150), compte('k-biat', 'BIAT', 'banque', 1, 0),
      { collection: 'catalog', cle: 'foulard', rang: 0, revision: null, contenu: { id: 'foulard', label: 'Foulard', unit: 'u', unitPrice: 30, vatRate: 0 } },
    ] })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/caisse/caisses`, salma, { nom: 'Étage' })).statut).toBe(200);
    const caissiere = async (nom: string, poste: string) => {
      const p = await inscrire(nom, poste);
      const inv = String((await api('POST', `/entreprises/${ent}/invitations`, salma, { email: p.email, roles: ['caissier'] })).corps.jeton);
      expect((await api('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
      return p.jeton;
    };
    // Ines tient déjà le rez-de-chaussée, ouvert avec ses 150 DT.
    const ines = await caissiere('Ines', 'Comptoir du bas');
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, ines, { fond: '150', origine: 'a_preciser' })).corps).not.toHaveProperty('aPreciser');
    const rania = await caissiere('Rania', 'Comptoir du haut');

    const erreurs: string[] = [];
    const ouvrir = async (jeton: string, ancre: string) => {
      const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
      await cx.addInitScript((j) => { if (!location.protocol.startsWith('http')) return; if (!sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); }, jeton);
      const p = await cx.newPage();
      p.on('pageerror', (e) => erreurs.push(e.message));
      await p.goto(`${serveur.adresse}/v10/?e=${ent}${ancre}`);
      return { cx, p, texte: async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => '')) };
    };
    const plusTard = async (p: Awaited<ReturnType<typeof ouvrir>>['p']) => { for (let k = 0; k < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); k++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };

    // Rania ouvre l'étage : la phrase dit ce qui se passe, sans lui demander ce qu'elle ne sait pas.
    const h = await ouvrir(rania, '#/caisse');
    await expect.poll(() => h.texte('#cs-fermee h2'), { timeout: 20_000 }).toBe('Quelle caisse ouvrir ici ?');
    await plusTard(h.p);
    await h.p.locator('#cs-fond').fill('100');
    await expect.poll(() => h.texte('#cs-fond-ecart')).toBe('C\'est 100,000 DT de plus que ce que SkanFact garde pour « Étage » (0,000 DT). L\'ouverture les note, et Salma dira d\'où ils viennent.');
    await h.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fond-1-rania.png') });
    await h.p.locator('#cs-ouvrir').click();
    await expect.poll(() => h.texte('#toast'), { timeout: 10_000 }).toBe('« Étage » ouverte, fond de caisse 100,000 DT ; 100,000 DT de plus, notés : Salma dira d\'où ils viennent');
    expect(await h.p.locator('#cs-fonds').count()).toBe(0);
    await h.cx.close();

    // Salma : l'accueil le lui dit, la page Caisse le demande.
    const b = await ouvrir(salma, '#/dashboard');
    await expect.poll(() => b.texte('#view'), { timeout: 20_000 }).toContain('Une ouverture de caisse à préciser');
    await plusTard(b.p);
    expect(await b.texte('#view')).toContain(`« Étage », le ${jour.split('-').reverse().join('/')} : 100,000 DT de plus que prévu, d'où viennent-ils ?`);
    await b.p.evaluate(() => { location.hash = '#/caisse'; });
    await expect.poll(() => b.texte('#cs-fonds'), { timeout: 15_000 }).toMatch(/Rania a ouvert « Étage » avec 100,000 DT de plus que ce que SkanFact gardait/);
    await b.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fond-2-avis.png') });
    await b.p.locator('#cs-fonds [data-fond]').click();
    await b.p.locator('#modal-root #cs-fond-ok').click();
    expect(await b.texte('#modal-root #cs-fond-refus')).toBe('Choisis d\'où vient cet argent.');
    expect((await b.p.locator('#modal-root #cs-fond-dit option').allInnerTexts()).map(net)).toEqual(['Choisis…', 'apportés par le gérant', 'retirés de « BIAT »', 'pris à la caisse « Rez-de-chaussée »', 'mal tapés à l\'ouverture : le tiroir était vide']);
    await b.p.locator('#modal-root #cs-fond-dit').selectOption('compte:k-bas');
    await b.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fond-3-dire.png') });
    await b.p.locator('#modal-root #cs-fond-ok').click();
    await expect.poll(() => b.p.locator('#cs-fonds').count(), { timeout: 10_000 }).toBe(0);
    // La Trésorerie est les deux tiroirs, sans recharger : 150 − 100 en bas, 100 en haut.
    await b.p.evaluate(() => { location.hash = '#/tresorerie'; });
    const solde = async (nom: string) => net(await b.p.locator('#tr-comptes .tr-compte', { hasText: nom }).first().locator('.tr-c-solde > b').innerText().catch(() => ''));
    await expect.poll(() => solde('Étage'), { timeout: 10_000 }).toBe('100,000 DT');
    expect(await solde('Rez-de-chaussée')).toBe('50,000 DT');

    // Le soir, Ines ferme à 50 ; elle rouvre avec 20 : trente dinars sont partis, elle ne sait pas où. Salma tape son versement à
    // la banque : le même argent, une seule fois.
    expect(((await api('POST', `/entreprises/${ent}/caisse/fermer`, ines, { compte: '50' })).corps.z as { ecart: string }).ecart).toBe('0.000');
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, ines, { fond: '20', origine: 'a_preciser' })).corps.aPreciser).toBe(true);
    await b.p.reload();
    await b.p.locator('#new-move').waitFor({ timeout: 20_000 });
    await plusTard(b.p);
    expect(await solde('Rez-de-chaussée')).toBe('20,000 DT');
    await b.p.locator('#new-move').click();
    const f = b.p.locator('#modal-root #mf2');
    await f.locator('[name=kind]').selectOption('virement');
    await f.locator('[name=amount]').fill('30');
    await f.locator('[name=accountId]').selectOption('k-bas');
    await f.locator('[name=versAccountId]').selectOption('k-biat');
    await b.p.locator('#modal-root #ok').last().click();
    // Trente sur vingt : l'écran reconnaît l'argent, et ne parle pas d'un compte dans le rouge.
    await expect.poll(async () => net(await b.p.locator('#modal-root .modal-bg').last().innerText().catch(() => '')), { timeout: 5_000 }).toContain('Ces 30,000 DT sont déjà notés');
    await b.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fond-4-meme-argent.png') });
    await b.p.locator('#modal-root .modal-bg').last().locator('#ok').click();
    await expect.poll(() => solde('BIAT'), { timeout: 10_000 }).toBe('30,000 DT');
    expect(await solde('Rez-de-chaussée')).toBe('20,000 DT');
    // Et le Z d'Ines ne le retire pas de son tiroir.
    await expect.poll(async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, salma)).corps.objets as { collection: string; contenu: { kind: string } }[]).filter((o) => o.collection === 'movements').map((o) => o.contenu.kind), { timeout: 10_000 }).toEqual(['virement', 'virement']);
    expect(((await api('POST', `/entreprises/${ent}/caisse/fermer`, ines, { compte: '20' })).corps.z as { ecart: string }).ecart).toBe('0.000');
    await b.cx.close();

    // (1.390.390) Une sortie tapée de travers : la Trésorerie dit 15, le tiroir comptait 20. Ines ne se voit proposer ni l'un ni
    // l'autre (accepter 15 en aurait fait cinq de trop au Z du soir) : elle compte, et l'écart se note.
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, salma, { changements: [{ collection: 'movements', cle: 'faux', rang: 50, revision: null, contenu: { id: 'faux', date: jour, kind: 'retrait', amount: 5, accountId: 'k-bas', method: 'especes', label: 'Retrait' } }] })).statut).toBe(200);
    const i = await ouvrir(ines, '#/caisse');
    await expect.poll(() => i.texte('#cs-fond-z'), { timeout: 20_000 }).toMatch(/^Compté au dernier Z \(.+\) : 20,000 DT\. SkanFact y garde aujourd'hui 15,000 DT\.$/);
    await plusTard(i.p);
    expect(await i.p.locator('#cs-fond').inputValue()).toBe('');
    expect(await i.texte('#cs-fond-ecart')).toBe('Ces deux chiffres ne sont pas les mêmes : compte le tiroir, et tape ce qu\'il contient.');
    await i.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fond-5-a-compter.png') });
    await i.p.locator('#cs-ouvrir').click();
    await i.p.waitForTimeout(800);
    expect(await i.p.locator('#cs-ouverte').count()).toBe(0);
    await i.p.locator('#cs-fond').fill('20');
    await expect.poll(() => i.texte('#cs-fond-ecart')).toBe('C\'est 5,000 DT de plus que ce que SkanFact garde pour « Rez-de-chaussée » (15,000 DT). L\'ouverture les note, et Salma dira d\'où ils viennent.');
    await i.p.locator('#cs-ouvrir').click();
    await i.p.locator('#modal-root #ok').click();
    await expect.poll(() => i.texte('#toast'), { timeout: 10_000 }).toContain('« Rez-de-chaussée » ouverte, fond de caisse 20,000 DT ; 5,000 DT de plus, notés');
    await i.cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
