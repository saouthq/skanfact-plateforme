import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();
describe('(1.390.222) ce que coûte la marchandise, à qui le voit, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-couts-1390-222-'));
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
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Obj };
  };
  const personne = async (qui: string) => {
    const email = `${qui}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: qui, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  const contexte = async (jeton: string, largeur = 1440, hauteur = 900): Promise<BrowserContext> => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    return cx;
  };
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };
  const enc = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) } : Array.isArray(v) ? v.map(enc) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v);
  const jourDe = (decalage: number) => new Date(Date.now() + decalage * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

  it('le magasinier ne voit ni coût, ni marge, ni valeur ; le propriétaire valide son inventaire à sa vraie valeur', async () => {
    const nadia = await personne('nadia');
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Quincaillerie El Amal' })).corps.id);
    const membre = async (qui: string, role: string) => {
      const j = await personne(qui);
      const email = (await api('GET', '/moi', j)).corps.email as string;
      const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email, roles: [role] })).corps.jeton);
      expect((await api('POST', '/invitations/accepter', j, { jeton: inv })).statut).toBe(200);
      return j;
    };
    const hela = await membre('hela', 'magasinier');
    const objets = async (j = nadia) => (await api('GET', `/entreprises/${ent}/dossier-v10`, j)).corps.objets as Obj[];
    const fiche = (await objets()).find((o) => o.collection === '_racine' && o.cle === 'company');
    // En stock depuis le 2 janvier ; le 1er janvier, depuis aujourd'hui : un stock de demain n'existe pas encore.
    const auj = jourDe(0), annee = auj.slice(0, 4), depuis = auj < `${annee}-01-02` ? auj : `${annee}-01-02`;
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null,
        contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Nadia Ferchichi', name: 'Quincaillerie El Amal', city: 'Sousse', activity: 'commerce' } },
      { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: enc({ id: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 21, unitCost: 14.253, vatRate: 19,
        tracked: true, initialQty: 40, initialCost: 13.871, initialDate: depuis }) },
    ] })).statut).toBe(200);
    const erreurs: string[] = [];
    const ouvrir = async (j: string, qui: string) => {
      const cx = await contexte(j);
      await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
      const p = await cx.newPage();
      p.on('pageerror', (e) => erreurs.push(`${qui} : ${e.message}`));
      return { cx, p };
    };
    // Aucun des coûts (13,871 au départ, 14,253 sur la fiche) ni la valeur du stock (40 × 13,871 = 554,840) ne s'affiche.
    const sansCout = async (p: Page) => {
      const t = net(await p.locator('#main, main, body').first().innerText());
      for (const x of ['13,871', '14,253', '554,840']) expect(t).not.toContain(x);
      return t;
    };

    // A. Hela, magasinière : le catalogue sans « Coût » ni « Marge », le stock sans « Valeur », la fiche sans coût moyen.
    const { cx, p } = await ouvrir(hela, 'magasinier');
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/catalogue`);
    await p.locator('#list-wrap thead').waitFor({ timeout: 20_000 });
    await plusTard(p);
    const entetes = async () => (await p.locator('#list-wrap thead th').allInnerTexts()).map((x) => net(x.replace(/[⇅↑↓]/g, '')));
    expect(await entetes()).toEqual(expect.arrayContaining(['Article', 'Stock']));
    expect((await entetes()).join(' | ')).not.toMatch(/Coût|Marge/);
    await sansCout(p);
    await p.screenshot({ path: path.join(PHOTOS, 'couts-1390-222-1-catalogue-magasinier.png') });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await p.locator('#st-body table thead').waitFor({ timeout: 20_000 });
    const tStock = await sansCout(p);
    expect(tStock).toContain('Prix de vente');
    expect(net(await p.locator('#st-body table thead').innerText())).not.toMatch(/Coût moyen|Valeur/);
    expect(net(await p.locator('#st-resume').innerText())).not.toContain('Valeur du stock');
    await p.screenshot({ path: path.join(PHOTOS, 'couts-1390-222-2-stock-magasinier.png') });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/article/ciment`);
    await p.locator('#art-resume').waitFor({ timeout: 20_000 });
    expect(net(await p.locator('#art-resume').innerText())).not.toMatch(/Coût moyen|Valeur du stock|Marge/);
    await sansCout(p);
    // Il compte 34 sacs (40 attendus) : ni la colonne ni la question ne parlent d'argent.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await p.locator('#st-tabs button[data-tab="inventaire"]').click();
    await p.locator('#st-body .inv-in[data-iid="ciment"]').fill('34');
    expect(net(await p.locator('#st-body table thead').first().innerText())).not.toContain('Valeur');
    await p.locator('#inv-apply').click();
    const q = p.locator('#modal-root .modal').last();
    await q.locator('#ok').waitFor({ timeout: 10_000 });
    expect(net(await q.locator('p').innerText())).not.toMatch(/coût moyen|DT/);
    await q.locator('#ok').click();
    await p.locator('#inv-fait').waitFor({ timeout: 10_000 });
    await expect.poll(async () => (await objets(nadia)).filter((o) => o.collection === 'stockAdjustments').map((o) => o.contenu.aValider), { timeout: 15_000 }).toEqual([true]);
    await sansCout(p);
    // (1.390.284, essai A) Une facture en brouillon chez Nadia : l'accueil d'Hela, qui ne lit pas les factures, ne lui fait
    // pas de « On te doit » ni de « Facturé en » (il les reçoit sans montant : l'accueil en faisait 50,000 DT pour 50 factures).
    const docs = await objets(nadia);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [{ collection: 'documents', cle: 'f1', rang: docs.filter((o) => o.collection === 'documents').length, revision: null,
      contenu: enc({ id: 'f1', type: 'facture', status: 'brouillon', date: jourDe(0), clientId: '', lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 2, unitPrice: 21, vatRate: 19 }] }) }] })).statut).toBe(200);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/`);
    await p.locator('#a-bonjour').waitFor({ timeout: 20_000 });
    await expect.poll(async () => (await objets(hela)).some((o) => o.collection === 'documents'), { timeout: 10_000 }).toBe(true);
    await p.reload();
    await p.locator('#a-bonjour').waitFor({ timeout: 20_000 });
    const accueil = net(await p.locator('#view').innerText());
    expect(accueil).not.toMatch(/On te doit|Facturé en|Tu dois|Meilleurs clients|Dernières pièces|échu est payé/);
    await p.screenshot({ path: path.join(PHOTOS, 'couts-1390-284-accueil-magasinier.png') });

    // B. Nadia, propriétaire : ses colonnes sont là, et l'écart compté sans les coûts vaut 6 sacs au coût moyen (83,226).
    const { cx: cx2, p: p2 } = await ouvrir(nadia, 'propriétaire');
    await p2.goto(`${serveur.adresse}/v10/?e=${ent}#/catalogue`);
    await p2.locator('#list-wrap thead').waitFor({ timeout: 20_000 });
    await plusTard(p2);
    expect((await p2.locator('#list-wrap thead th').allInnerTexts()).map((x) => net(x.replace(/[⇅↑↓]/g, '')))).toEqual(expect.arrayContaining(['Coût HT', 'Marge']));
    await p2.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await p2.locator('#st-tabs button[data-tab="inventaire"]').click();
    const decider = p2.locator('#inv-passes [data-inv-decider]').first();
    await decider.waitFor({ timeout: 10_000 });
    expect(net(await p2.locator('#inv-passes tbody tr').first().innerText())).toContain('83,226');
    await decider.click();
    const q2 = p2.locator('#modal-root .modal').last();
    await q2.locator('#a').waitFor({ timeout: 10_000 });
    expect(net(await q2.locator('p').innerText())).toMatch(/Ciment gris 50 kg : −6, −\s?83,226/);
    await p2.screenshot({ path: path.join(PHOTOS, 'couts-1390-222-3-valider-proprietaire.png') });
    expect(erreurs).toEqual([]);
    await cx.close(); await cx2.close();
  }, 180_000);
});
