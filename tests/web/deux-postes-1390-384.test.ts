// (1.390.384, essai du 23/12/2026 : Mongi au téléphone, Emna au bureau ; docs/hors-ligne.md, H11 et H16) Deux postes sur la même
// entreprise, à la souris. Le téléphone est un navigateur ORDINAIRE (pas installé, rien promis). Ce qui est tenu, écran ET serveur :
//   - un paiement noté sans réseau arrive, même si l'autre poste a enregistré autre chose et encaissé la même facture : les deux
//     paiements y sont, aucune fenêtre n'annonce un conflit, et rien ne dit « Rien n'a été enregistré » ;
//   - la page fermée puis rouverte au retour du réseau : pareil ;
//   - en ligne aussi : deux paiements au même moment s'ajoutent ; payée deux fois en entier, le second paiement est nommé ;
//   - un devis commencé sans réseau, au numéro qu'un autre a pris entre-temps : il prend le suivant, et l'écran le dit.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('deux postes sur le même dossier', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-deux-postes-'));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), web: dossier, livreurMs: 60_000, port: 0 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const nb = (n: string) => ({ '~n': n });
  type Paiement = { id: string; amount: unknown };
  type Objet = { collection: string; cle: string; rang: number | null; revision: number; contenu: { id?: string; name?: string; type?: string; number?: string; status?: string; payments?: Paiement[] } };
  const jour = new Date().toISOString().slice(0, 10), an = jour.slice(0, 4);
  // Une entreprise, sa caisse d'espèces, un client et une facture émise à 341,000 DT.
  const mongi = async () => {
    const email = `mongi-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Mongi', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Plomberie Mongi' })).corps.id);
    await admin.query(`insert into socle.regle_entreprise (entreprise, code, valeur, debut, motif, cree_par)
      select $1, 'timbre.facture', '1000', '2000-01-01', 'Timbre de l''essai', id from socle.utilisateur where email = $2`, [ent, email]);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const client = { id: 'c1', name: 'Hatem Zouari', address: 'Rue de Marseille, Ariana' };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: client },
      { collection: 'accounts', cle: 'k1', rang: 0, revision: null, contenu: { id: 'k1', name: 'Espèces', kind: 'caisse', bank: '', rib: '', opening: nb('0'), openingDate: `${an}-01-01`, isDefault: true, statementBalance: '', notes: '' } },
    ] })).statut).toBe(200);
    const emise = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, jeton, { client, revision: null, rang: 0, netAPayer: '341.000',
      document: { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: jour, dueDate: jour, clientId: 'c1', createdAt: 1, applyStamp: true, discountRate: nb('0'), withholdingRate: nb('0'), currency: 'DT', payments: [],
        lines: [{ id: 'l1', label: 'Chauffe-eau posé', qty: nb('1'), unit: 'u', unitPrice: nb('285.714'), vatRate: nb('19'), discount: nb('0') }] } });
    expect(emise.statut, JSON.stringify(emise.corps)).toBe(200);
    return { jeton, ent };
  };
  const objets = async (jeton: string, ent: string) => (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
  const nombre = (v: unknown) => Number(v && typeof v === 'object' ? (v as { '~n': string })['~n'] : v);
  const encaisses = async (jeton: string, ent: string) => ((await objets(jeton, ent)).find((o) => o.collection === 'documents' && o.cle === 'f1')?.contenu.payments ?? []).map((x) => nombre(x.amount)).sort((a, b) => a - b);
  // Ce que fait l'autre poste : un client de plus, et un paiement sur la même facture.
  const ailleurs = async (jeton: string, ent: string, id: string, montant: string) => {
    // Le premier poste peut écrire entre sa lecture et son écriture : comme une vraie page, il relit et refait.
    let r: Awaited<ReturnType<typeof api>> = { statut: 409, corps: {} };
    for (let essai = 0; essai < 5 && r.statut === 409; essai++) {
      const l = await objets(jeton, ent), f = l.find((o) => o.collection === 'documents' && o.cle === 'f1');
      r = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
        { collection: 'clients', cle: `c-${id}`, rang: 5, revision: null, contenu: { id: `c-${id}`, name: `Client de ${id}` } },
        { collection: 'documents', cle: 'f1', rang: f?.rang ?? 0, revision: f?.revision ?? null, contenu: { ...f?.contenu, payments: [...(f?.contenu.payments ?? []), { id, date: jour, amount: nb(montant), method: 'especes', accountId: 'k1', reference: '', note: '' }] } },
      ] });
    }
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  };
  const telephone = async (jeton: string) => {
    const c = await navigateur.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
    await c.addInitScript((j) => { if (!location.protocol.startsWith('http') || localStorage.getItem('test.pose')) return; localStorage.setItem('test.pose', '1'); localStorage.setItem('skanfact.jeton', j); }, jeton);
    return c;
  };
  const ouvrir = async (c: BrowserContext, ent: string, ou: string) => {
    const p = await c.newPage();
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#${ou}`);
    await p.locator('#view').first().waitFor({ timeout: 20_000 });
    await expect.poll(() => p.evaluate(() => !!(window as unknown as { __data?: unknown }).__data), { timeout: 20_000 }).toBe(true);
    await p.waitForTimeout(600);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    return p;
  };
  const surLePoste = (p: Page) => expect.poll(() => p.evaluate(async () => (await indexedDB.databases()).some((b) => b.name === 'skanfact-poste')), { timeout: 15_000 }).toBe(true);
  const encaisser = async (p: Page, montant: string) => {
    await p.evaluate(() => { (document.querySelector('#pay, [data-act=pay], #ed-pay') as HTMLElement | null)?.click(); });
    const f = p.locator('#modal-root .modal').last();
    await f.locator('[name=amount]').waitFor({ timeout: 10_000 });
    await f.locator('[name=amount]').fill(montant);
    await f.locator('#ok').click();
    await expect.poll(() => p.locator('#modal-root [name=amount]').count(), { timeout: 10_000 }).toBe(0);
  };
  const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
  const fenetres = async (p: Page) => net(await p.locator('#modal-root').innerText().catch(() => ''));

  it('sans réseau, dans un navigateur ordinaire : le paiement est gardé, et il arrive à côté de celui de l\'autre poste, page ouverte ou rouverte', async () => {
    const { jeton, ent } = await mongi();
    const c = await telephone(jeton);
    let p = await ouvrir(c, ent, '/doc/f1');
    await surLePoste(p);
    await c.setOffline(true);
    await encaisser(p, '25');
    // Gardé, et dit : ni « Rien n'a été enregistré », ni une fausse promesse.
    await expect.poll(async () => net(await p.locator('#poste-bandeau').textContent() ?? ''), { timeout: 10_000 })
      .toMatch(/Un changement attend le réseau : gardé sur ce poste, il partira seul à son retour\. D'ici là, ne vide pas les données de ce navigateur : elles y sont\.$/);
    expect(await fenetres(p)).toBe('');
    await p.screenshot({ path: path.join(PHOTOS, 'deux-postes-1-sans-reseau.png') });
    await ailleurs(jeton, ent, 'p-emna', '20');
    await c.setOffline(false);
    await expect.poll(() => encaisses(jeton, ent), { timeout: 45_000 }).toEqual([20, 25]);
    expect(await fenetres(p)).not.toMatch(/Modifications des deux côtés|Rien n'a été enregistré/);
    await expect.poll(() => p.evaluate(() => (window as unknown as { __data: { documents: { id: string; payments: { amount: number }[] }[] } }).__data.documents.find((d) => d.id === 'f1')?.payments.map((x) => x.amount).sort((a, b) => a - b)), { timeout: 10_000 }).toEqual([20, 25]);
    // Fermée sans réseau, rouverte plus tard : ce qui attendait part, à côté de ce que l'autre a noté entre-temps.
    await c.setOffline(true);
    await encaisser(p, '7');
    await expect.poll(async () => net(await p.locator('#poste-bandeau').textContent() ?? ''), { timeout: 10_000 }).toContain('Un changement attend le réseau');
    // (01/01/2027) Par une page blanche : fermée telle quelle, le navigateur d'essai lui rend le réseau un instant, et ce qui attend part à ce moment-là.
    await p.goto('about:blank');
    await p.close();
    await ailleurs(jeton, ent, 'p-emna-2', '3');
    await c.setOffline(false);
    p = await ouvrir(c, ent, '/doc/f1');
    // Dès qu'elle s'ouvre : la réunion se fait avant le premier dessin.
    expect(await encaisses(jeton, ent)).toEqual([3, 7, 20, 25]);
    expect(await fenetres(p)).not.toMatch(/Modifications des deux côtés|Rien n'a été enregistré/);
    await c.close();
  }, 180_000);

  it('en ligne : deux paiements au même moment s\'ajoutent ; la facture payée deux fois en entier, le second est nommé', async () => {
    const { jeton, ent } = await mongi();
    const c = await telephone(jeton), p = await ouvrir(c, ent, '/doc/f1');
    await ailleurs(jeton, ent, 'p-emna', '20');
    await encaisser(p, '7');
    await expect.poll(() => encaisses(jeton, ent), { timeout: 20_000 }).toEqual([7, 20]);
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 }).toBe(`Facture FAC-${an}-001 : changé aussi sur l'autre poste, les deux changements sont gardés.`);
    expect(await fenetres(p)).toBe('');
    // Le reste (314,000) noté par les deux : il n'entre qu'une fois, et la fenêtre dit lequel n'est pas entré.
    await ailleurs(jeton, ent, 'p-emna-reste', '314');
    await encaisser(p, '314');
    await expect.poll(() => fenetres(p), { timeout: 20_000 }).toContain(`Ton paiement de 314,000 DT du ${jour.split('-').reverse().join('/')} sur Facture FAC-${an}-001 n'est pas entré`);
    expect(await fenetres(p)).not.toContain('ton travail a été conservé');
    await p.screenshot({ path: path.join(PHOTOS, 'deux-postes-2-paiement-de-trop.png') });
    expect(await encaisses(jeton, ent)).toEqual([7, 20, 314]);
    await c.close();
  }, 180_000);

  it('sans réseau depuis plus de 72 heures : l\'enregistrement échoue, et le succès déjà affiché se tait', async () => {
    const { jeton, ent } = await mongi();
    const c = await telephone(jeton), p = await ouvrir(c, ent, '/doc/f1');
    await surLePoste(p);
    await c.setOffline(true);
    await p.evaluate(() => localStorage.setItem('skanfact.dernier_contact', String(Date.now() - 73 * 3600 * 1000)));
    await encaisser(p, '25');
    // La pièce ouverte dit l'échec dans sa page ; « ✓ Paiement enregistré » ne reste pas à côté.
    await expect.poll(async () => net(await p.locator('body').innerText()), { timeout: 10_000 }).toMatch(/Plus de 72 heures sans contact avec le serveur/);
    expect(await p.locator('#toast').getAttribute('class') ?? '').not.toContain('show');
    expect(await encaisses(jeton, ent)).toEqual([]);
    await p.screenshot({ path: path.join(PHOTOS, 'deux-postes-4-echec.png') });
    await c.close();
  }, 120_000);

  it('un devis fait sans réseau, au numéro que l\'autre poste a pris : il prend le suivant, et l\'écran le dit', async () => {
    const { jeton, ent } = await mongi();
    const c = await telephone(jeton), p = await ouvrir(c, ent, '/devis');
    await surLePoste(p);
    await c.setOffline(true);
    const devis = (id: string) => ({ id, type: 'devis', number: `DEV-${an}-001`, status: 'brouillon', date: jour, dueDate: jour, clientId: 'c1', createdAt: 2, applyStamp: false, discountRate: 0, withholdingRate: 0, currency: 'DT', payments: [],
      lines: [{ id: 'l1', label: 'Robinet', qty: 1, unit: 'u', unitPrice: 100, vatRate: 19, discount: 0 }] });
    // Le devis du téléphone, enregistré par la page comme l'éditeur le fait.
    await p.evaluate(async ([d, cle]) => { const w = window as unknown as { __data: { documents: unknown[]; counters: Record<string, number> }; __enregistrerMaintenant: () => Promise<void> };
      w.__data.documents.push(d); w.__data.counters[cle as string] = 1; await w.__enregistrerMaintenant(); }, [devis('d-tel'), `devis-${an}`] as const);
    const encode = (o: unknown): unknown => (typeof o === 'number' ? nb(String(o)) : Array.isArray(o) ? o.map(encode) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, encode(v)])) : o);
    const compteurs = (await objets(jeton, ent)).find((o) => o.collection === '_racine' && o.cle === 'counters');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'documents', cle: 'd-emna', rang: 3, revision: null, contenu: encode(devis('d-emna')) },
      { collection: '_racine', cle: 'counters', rang: null, revision: compteurs?.revision ?? null, contenu: { ...(compteurs?.contenu as object), [`devis-${an}`]: nb('1') } },
    ] })).statut).toBe(200);
    await c.setOffline(false);
    const numeros = async () => (await objets(jeton, ent)).filter((o) => o.contenu.type === 'devis').map((o) => `${o.cle} ${o.contenu.number}`).sort();
    await expect.poll(numeros, { timeout: 45_000 }).toEqual([`d-emna DEV-${an}-001`, `d-tel DEV-${an}-002`]);
    await expect.poll(() => fenetres(p), { timeout: 10_000 }).toContain(`Devis DEV-${an}-001 devient DEV-${an}-002 : l'autre poste avait pris le même numéro entre-temps.`);
    await p.screenshot({ path: path.join(PHOTOS, 'deux-postes-3-devis.png') });
    await c.close();
  }, 180_000);
});
