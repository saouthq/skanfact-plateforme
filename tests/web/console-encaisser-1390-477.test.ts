// L'argent au même endroit (1.390.477 ; le dessin du 25/12/2026 ; docs/console.md ; ecrans/Encaisser.tsx, ARendre.tsx, Comptable.tsx), à la souris :
//   - qui nous doit, et où ça en est : quatre pas alignés d'une ligne à l'autre, le prochain se voit ; un seul bouton principal ;
//   - appeler, puis le noter, sans quitter la ligne : elle avance. Le message part d'un brouillon qui raconte la facture ;
//   - confier la ligne ; un départ se règle avant de réclamer ; un règlement noté dans SkanFact se voit au retour ;
//   - le classeur du comptable se télécharge, et ce qu'il contient est ce que la page montre ; sans motif, il ne part pas ;
//   - « À rendre » dit qui, pourquoi et avec quels mots ;
//   - en clair, en sombre, au téléphone et en langue factice, l'instrument ne trouve rien.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { lireClasseur } from '../../serveur/import/classeur.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const dinars = (n: number) => net(n.toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
type Obj = Record<string, unknown>;

describe('l\'argent au même endroit', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-encaisser-'));
  const erreurs: string[] = [];
  const k = Date.now().toString(36), jour = aujourdhuiATunis(), appareil = { nom: 'Poste', type: 'navigateur' };
  const AZUR = `Clinique Azur ${k}`, PATIO = `Café Le Patio ${k}`, DEMAIN = `Boutique Demain ${k}`, WIDED = `Wided K${k}`;
  let jD = '', jApp = '', jHedi = '', jWided = '', editeur = '';
  // Ce que d'autres essais laissent dans la même base (un départ à régler, un coût noté ce mois-ci) : on part de là, sans la supposer à nous seuls.
  const avant = { clients: 0, montant: null as string | null, couts: 0 };
  const factures: Record<string, { ent: string; cle: string; numero: string }> = {};

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Obj };
  };
  const inscrire = async (email: string, nom: string) => {
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    return String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  };
  const membre = async (nom: string, role: 'direction' | 'support') => {
    const email = `encaisser-${nom.slice(0, 4).toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}-${k}@exemple.tn`, appli = await inscrire(email, nom);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', appli, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de l\'argent à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil });
    return { appli, console: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
  };
  const dossierV10 = async () => (await api('GET', `/entreprises/${editeur}/dossier-v10`, jApp)).corps.objets as { collection: string; cle: string; rang: number | null; contenu: Obj; revision: number }[];
  // Une abonnée, et sa facture d'un mois, émise dans SkanFact ; en retard de tant de jours s'il le faut.
  const abonnee = async (nom: string, proprio: string, telephone: string | null, retard = 0) => {
    const email = `encaisser-${nom.slice(0, 4).toLowerCase().replace(/\W/g, 'x')}-${k}@exemple.tn`, jeton = await inscrire(email, proprio);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: nom })).corps.id);
    if (telephone) await admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = now() where email = $1', [email, telephone]);
    await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + 3 where entreprise = $1', [ent, jour]);
    expect((await api('POST', `/console/entreprises/${ent}/factures`, jD, { offre: 'essentiel', periodicite: 'mensuel', motif: 'Abonnement mensuel' })).statut).toBe(201);
    const objets = await dossierV10(), brouillon = objets.find((o) => o.collection === 'documents' && o.cle.startsWith(`abonnement-${ent}-`));
    const client = objets.find((o) => o.collection === 'clients' && o.cle === brouillon?.contenu.clientId)?.contenu;
    const e = await api('POST', `/entreprises/${editeur}/dossier-v10/emettre`, jApp, { document: brouillon?.contenu, client, revision: brouillon?.revision, rang: brouillon?.rang ?? null, netAPayer: '47.410' });
    expect(e.statut, JSON.stringify(e.corps)).toBe(200);
    const cle = brouillon?.cle ?? '';
    if (retard) {
      await admin.query('begin'); await admin.query('set local session_replication_role = replica');
      await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date - $3::int where entreprise = $1', [ent, jour, retard]);
      await admin.query('update plateforme.facture_abonnement set debut = $2::date - $3::int + 1, fin = $2::date - $3::int + 30 where entreprise = $1', [ent, jour, retard]);
      await admin.query('update ventes.piece set echeance = $2::date - $3::int where entreprise = $4 and ref_v10 = $1', [cle, jour, retard, editeur]);
      await admin.query('commit');
    }
    factures[nom] = { ent, cle, numero: String(((e.corps.contenu ?? {}) as Obj).number) };
  };
  const regler = async (nom: string) => {
    const d = (await dossierV10()).find((o) => o.collection === 'documents' && o.cle === factures[nom]?.cle);
    const r = await api('POST', `/entreprises/${editeur}/dossier-v10`, jApp, { changements: [{ collection: 'documents', cle: d?.cle, rang: d?.rang ?? null, revision: d?.revision,
      contenu: { ...d?.contenu, payments: [{ id: `v-${k}`, date: jour, amount: { '~n': '47.41' }, method: 'virement' }] } }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  };
  const ouvrir = async (o: { largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean; qui?: string } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', acceptDownloads: true, ...(largeur < 600 ? { hasTouch: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [o.qui ?? jD, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? '#/paiements'}`);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const ligne = (p: Page, nom: string) => p.locator('.c-en-due', { hasText: nom });
  const lue = (p: Page) => expect.poll(() => p.locator('.c-en-due').count(), { timeout: 20_000 }).toBeGreaterThan(0);
  const ici = (p: Page, nom: string) => ligne(p, nom).locator('[aria-current="step"]').innerText().then(net).catch(() => '');
  const toast = (p: Page) => p.locator('#c-toast').innerText().then(net).catch(() => '');

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    const d = await membre('Skander Direction', 'direction');
    jD = d.console; jApp = d.appli;
    jWided = (await membre(WIDED, 'support')).console;
    jHedi = (await membre('Hédi Direction', 'direction')).console;
    await admin.query('delete from plateforme.facture_abonnement');
    await admin.query('delete from plateforme.editeur');
    editeur = String((await api('POST', '/entreprises', jApp, { raisonSociale: `SkanFact ${k} SARL` })).corps.id);
    expect((await api('POST', '/console/reglages/factures/editeur', jD, { entreprise: editeur, motif: 'Nos factures naissent ici' })).statut).toBe(200);
    const deja = (await api('GET', '/console/a-encaisser', jD)).corps as { rendre: { clients: number; montant: string | null } | null; mois: { mois: string; couts: string | null }[] };
    Object.assign(avant, { clients: deja.rendre?.clients ?? 0, montant: deja.rendre?.montant ?? null, couts: Number(deja.mois.find((m) => m.mois === jour.slice(0, 7))?.couts ?? 0) });
    await abonnee(AZUR, 'Dr Ines Hamdi', `+216${10_000_000 + (Date.now() % 80_000_000)}`, 4);
    await abonnee(PATIO, 'Mehdi Patio', null, 2);
    await abonnee(DEMAIN, 'Lina Demain', null);
    expect((await api('POST', `/console/entreprises/${factures[PATIO]?.ent}/sorties`, jD, { cause: 'prix', dit: 'Trop cher pour un café' })).statut).toBe(201);
    expect((await api('POST', '/console/paiements/couts', jD, { mois: jour.slice(0, 7), libelle: 'Serveurs en Tunisie', montant: '1 180', dApres: 'Facture hébergeur 118' })).statut).toBe(201);
  }, 240_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  it('chaque facture due dit où elle en est : les pas s\'alignent d\'une ligne à l\'autre, le prochain se voit, un seul bouton est principal', async () => {
    const p = await ouvrir();
    await lue(p);
    expect((await p.locator('.c-en-due .c-en-qui b').allInnerTexts()).map(net)).toEqual([AZUR, PATIO, DEMAIN]);
    expect(await ici(p, AZUR)).toMatch(/^Contact à faire/);
    expect(await ici(p, DEMAIN)).toMatch(/^Relance |^Échéance /);
    expect(net(await ligne(p, AZUR).locator('.c-en-reste').innerText())).toBe('47,410 DT 4 j de retard');
    // Un client qui s'en va : sa ligne le dit, et mène à son départ avant de lui réclamer quoi que ce soit.
    expect(net(await ligne(p, PATIO).locator('.c-en-qui').innerText())).toBe(`${PATIO} ${factures[PATIO]?.numero}, veut partir`);
    expect(await ligne(p, PATIO).getByRole('link', { name: 'Régler son départ', exact: true }).getAttribute('href')).toBe(`#/clients/${factures[PATIO]?.ent}`);
    expect(await p.locator('.c-au-fil .c-btn-principal').count()).toBe(1);
    expect(await ligne(p, AZUR).locator('.c-btn-principal').count()).toBe(1);
    // Les mêmes pas, à la même place : un coup d'œil suffit pour comparer trois lignes.
    const places = await p.locator('.c-en-chemin').evaluateAll((l) => l.map((c) => [...c.querySelectorAll('li')].map((x) => Math.round(x.getBoundingClientRect().left)).join()));
    expect(new Set(places).size).toBe(1);
    // Moins large, le chemin prend sa ligne ; rien ne sort jamais de la page, et chaque pas garde ses mots entiers.
    for (const largeur of [1440, 1280, 1024, 820, 390]) {
      await p.setViewportSize({ width: largeur, height: 900 });
      await expect.poll(() => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), { timeout: 5_000 }).toBe(true);
      const coupes = await p.locator('.c-en-chemin b, .c-en-chemin span:not(.c-cache), .c-en-gestes .c-btn').evaluateAll((l) => l.filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline').map((x) => x.textContent));
      expect(coupes, `${largeur}`).toEqual([]);
      const chevauche = await p.locator('.c-en-chemin').evaluateAll((l) => l.flatMap((c) => { const b = [...c.querySelectorAll('li')].map((x) => Math.max(...[...x.querySelectorAll('b, span:not(.c-cache)')].map((y) => { const r = document.createRange(); r.selectNodeContents(y); return r.getBoundingClientRect().right; })));
        const g = [...c.querySelectorAll('li')].map((x) => x.getBoundingClientRect().left); return b.slice(0, -1).filter((d, i) => d > (g[i + 1] ?? Infinity)); }));
      expect(chevauche, `${largeur}`).toEqual([]);
    }
    await fermer(p);
  }, 90_000);

  it('qui n\'est pas dans l\'entreprise SkanFact lit d\'avance chez qui la facture s\'ouvre, et à qui le demander', async () => {
    const [moi, hedi] = [await ouvrir(), await ouvrir({ qui: jHedi })], sous = (p: Page) => p.locator('section[aria-labelledby="en-dus"] .c-en-tete p').innerText().then(net).catch(() => '');
    await expect.poll(() => sous(moi), { timeout: 20_000 }).toBe('Un règlement se note sur sa facture, dans SkanFact.');
    await expect.poll(() => sous(hedi), { timeout: 20_000 }).toBe(`Un règlement se note sur sa facture, dans SkanFact, chez SkanFact ${k} SARL. Si elle ne s'ouvre pas, demande à son propriétaire de t'y inviter comme administrateur.`);
    await fermer(moi); await fermer(hedi);
  }, 60_000);

  it('appeler depuis la ligne : son nom et son numéro d\'abord ; sans réponse, c\'est à refaire ; on s\'est parlé, la ligne passe au pas suivant', async () => {
    const p = await ouvrir();
    await lue(p);
    const appeler = ligne(p, AZUR).getByRole('button', { name: `Appeler ${AZUR} et noter l'appel`, exact: true }), f = p.getByRole('dialog');
    await cliquer(appeler);
    await expect.poll(() => f.locator('.c-ed-joindre').innerText().then(net).catch(() => '')).toMatch(/^Dr Ines Hamdi \d{2} \d{3} \d{3}$/);
    expect(await f.locator('.c-ed-joindre a').getAttribute('href')).toMatch(/^tel:\+216\d{8}$/);
    await cliquer(f.getByRole('radio', { name: 'Pas de réponse', exact: true }));
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => ici(p, AZUR), { timeout: 10_000 }).toMatch(/^Appel sans réponse À faire\. Skander Direction a appelé à \d\d:\d\d, sans réponse : à refaire\.$/);
    await cliquer(appeler);
    await f.getByLabel('Ce qui s\'est dit, en deux lignes', { exact: true }).fill('Elle fait le virement ce soir.');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => ici(p, AZUR), { timeout: 10_000 }).toMatch(/^Lecture seule /);
    expect(net(await ligne(p, AZUR).locator('[data-pas="contact"]').innerText())).toMatch(/^Appel aujourd'hui Fait\./);
    // Sans numéro vérifié, la fenêtre le dit au lieu de laisser chercher.
    await cliquer(ligne(p, DEMAIN).locator('.c-en-rond').first());
    await expect.poll(() => f.locator('.c-ed-joindre').innerText().then(net).catch(() => '')).toBe('Lina Demain Son numéro n\'est pas connu : il se prouve dans son compte.');
    await fermer(p);
  }, 90_000);

  it('écrire : le brouillon raconte la facture, et la ligne garde qui a écrit ; la confier d\'ici tient au rechargement', async () => {
    const p = await ouvrir(), f = p.getByRole('dialog');
    await lue(p);
    await cliquer(ligne(p, DEMAIN).getByRole('button', { name: `Écrire un message de relance à ${DEMAIN}`, exact: true }));
    await expect.poll(() => f.locator('textarea').inputValue().then(net).catch(() => '')).toMatch(new RegExp(`^Bonjour Lina, Ta facture ${factures[DEMAIN]?.numero}, 47,410 DT, est à régler le \\d+(er)? \\S+\\. Tu peux la régler depuis « Ton abonnement »\\.`));
    expect(await f.locator('textarea').inputValue()).not.toMatch(/ {2}|\.\.|\{/);
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    // Un message d'avant l'échéance ne compte pas comme une relance : le pas reste « si besoin ».
    await expect.poll(() => ligne(p, DEMAIN).locator('[data-pas="contact"]').innerText().then(net), { timeout: 10_000 }).toMatch(/^Contact si besoin/);
    await cliquer(ligne(p, AZUR).locator('.c-au-confier'));
    await cliquer(p.locator('.c-menu-liste button', { hasText: WIDED }));
    await expect.poll(() => toast(p), { timeout: 10_000 }).toContain(WIDED);
    await p.reload();
    await lue(p);
    expect(net(await ligne(p, AZUR).locator('.c-au-confier').innerText())).toBe('WK');
    await fermer(p);
  }, 90_000);

  it('le classeur du comptable : sans motif il ne part pas ; téléchargé, il contient ce que la page montre', async () => {
    const p = await ouvrir(), f = p.getByRole('dialog');
    await lue(p);
    await cliquer(p.getByRole('button', { name: 'Exporter pour le comptable…', exact: true }));
    // Le mois dernier est proposé : c'est un mois fini qu'un comptable attend. On prend celui-ci, qui a des pièces.
    await expect.poll(() => f.getByLabel('Au mois', { exact: true }).count()).toBe(1);
    expect(await f.getByLabel('Du mois', { exact: true }).inputValue()).not.toBe(jour.slice(0, 7));
    await f.getByLabel('Du mois', { exact: true }).selectOption(jour.slice(0, 7));
    expect(await f.getByLabel('Au mois', { exact: true }).inputValue()).toBe(jour.slice(0, 7));
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => f.getByLabel('Motif', { exact: true }).getAttribute('aria-invalid')).toBe('true');
    await f.getByLabel('Motif', { exact: true }).fill('Comptable, déclaration du mois');
    const [t] = await Promise.all([p.waitForEvent('download', { timeout: 15_000 }), cliquer(f.locator('.c-dialogue-pied .c-btn-principal'))]);
    expect(t.suggestedFilename()).toBe(`skanfact-comptable-${jour.slice(0, 7)}.xlsx`);
    await expect.poll(() => toast(p)).toBe('Le classeur est téléchargé.');
    const ou = path.join(dossier, 'classeur.xlsx');
    await t.saveAs(ou);
    const feuilles = new Map(lireClasseur(fs.readFileSync(ou)).onglets.map((o) => [o.nom, o.lignes.map((l) => l.cases.map((c) => c.valeur))]));
    expect([...feuilles.keys()]).toEqual(['Factures et avoirs', 'Règlements', 'Reste dû', 'Abonnements', 'Coûts']);
    const du = (feuilles.get('Reste dû') ?? []).slice(1);
    expect(du.map((l) => l[0])).toEqual([AZUR, PATIO, DEMAIN]);
    const somme = du.reduce((s, l) => s + Number(l.at(-2)), 0);
    expect(net(await p.locator('.c-en-chiffre[data-chiffre="du"] b').innerText())).toBe(`${somme.toFixed(3).replace('.', ',')} DT`);
    expect((feuilles.get('Factures et avoirs') ?? []).slice(1).map((l) => l[1]).sort()).toEqual([AZUR, PATIO, DEMAIN].map((x) => factures[x]?.numero).sort());
    await fermer(p);
  }, 90_000);

  it('depuis la liste des clients, « Pointer son paiement » mène la direction ici ; au support, dont ce n\'est pas la page, il n\'est pas proposé', async () => {
    for (const [qui, attendu] of [[jD, 1], [jWided, 0]] as const) {
      expect((await api('GET', '/console/entreprises?frais=1&limite=1', qui)).statut).toBe(200);
      const p = await ouvrir({ qui, hash: `#/clients?q=${encodeURIComponent(AZUR)}` });
      await cliquer(p.locator('.c-table-clients tbody tr', { hasText: AZUR }).locator('.c-menu-btn'));
      const menu = p.locator('.c-menu-liste');
      await menu.getByRole('button', { name: /Noter un appel/ }).waitFor();
      const pointer = menu.getByRole('button', { name: /Pointer son paiement/ });
      expect(await pointer.count()).toBe(attendu);
      if (attendu) { await cliquer(pointer); await expect.poll(() => ligne(p, AZUR).count(), { timeout: 20_000 }).toBe(1); }
      await fermer(p);
    }
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('« À rendre » : qui, pourquoi, avec ses mots ; et l\'argent du mois, dit en une phrase sous ses barres', async () => {
    const p = await ouvrir({ hash: '#/paiements?vue=a-rendre' });
    const l = p.locator('.c-en-rendre li', { hasText: PATIO });
    await expect.poll(() => l.innerText().then(net).catch(() => ''), { timeout: 20_000 }).toMatch(new RegExp(`^${PATIO} Il s'en va, son contrat finit le \\d\\d/\\d\\d/\\d{4}, et son compte n'est pas réglé : Trop cher pour un café Montant à décider Régler son départ$`));
    expect(await p.locator('.c-nav a[aria-current="page"]').allInnerTexts().then((t) => t.map(net))).toContain('À rendre');
    await cliquer(p.locator('.c-nav').getByRole('link', { name: 'À encaisser', exact: true }));
    await lue(p);
    // Seul, son nom ; à plusieurs, leur nombre.
    expect(net(await p.locator('.c-en-chiffre[data-chiffre="rendre"]').innerText())).toBe(`À rendre ${avant.montant ? `${dinars(Number(avant.montant))} DT` : 'À décider'} ${avant.clients ? `${avant.clients + 1} clients` : PATIO}`);
    // 1 180 DT de coûts et rien d'encaissé : ce qui manque, et ce qui manquerait encore une fois les 142,230 DT dus rentrés.
    const manque = 1180 + avant.couts;
    expect(net(await p.locator('section[aria-labelledby="en-mois"] .c-au-note').innerText())).toMatch(new RegExp(`^\\S+ : il manque ${dinars(manque)} DT pour couvrir ses coûts\\. Avec ce qu'on nous doit, il manquerait encore ${dinars(manque - 142.23)} DT\\.$`));
    await fermer(p);
  }, 60_000);

  it('les pages de l\'argent, en clair et en sombre, à l\'ordinateur et au téléphone : l\'instrument ne trouve rien, tout vient du catalogue', async () => {
    const pret = async (p: Page) => { await p.locator('.c-en-due').first().waitFor({ timeout: 20_000 }); }, dialogue = async (p: Page) => { await p.getByRole('dialog').waitFor(); };
    const ECRANS: EcranConsole[] = [
      { nom: 'encaisser', hash: '#/paiements', geste: pret },
      { nom: 'encaisser-appel', hash: '#/paiements', geste: async (p) => { await pret(p); await cliquer(p.locator('.c-en-rond').first()); await dialogue(p); } },
      { nom: 'encaisser-message', hash: '#/paiements', geste: async (p) => { await pret(p); await cliquer(p.locator('.c-en-rond').nth(1)); await dialogue(p); } },
      { nom: 'encaisser-comptable', hash: '#/paiements', geste: async (p) => { await pret(p); await cliquer(p.locator('.c-au-tete .c-btn').first()); await dialogue(p); } },
      { nom: 'a-rendre', hash: '#/paiements?vue=a-rendre', geste: async (p) => { await p.locator('.c-en-rendre li').first().waitFor({ timeout: 20_000 }); } },
      { nom: 'encaisse-et-couts', hash: '#/paiements?vue=mois', geste: async (p) => { await p.locator('.c-pa-couts').first().waitFor({ timeout: 20_000 }); } },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: (e, o) => ouvrir({ hash: e.hash, ...o }), photos: PHOTOS });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
  }, 240_000);

  it('un règlement noté dans SkanFact se voit au retour sur la page, sans recharger ; tout réglé, personne ne doit plus rien', async () => {
    const p = await ouvrir();
    await lue(p);
    await regler(AZUR);
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => ligne(p, AZUR).count(), { timeout: 10_000 }).toBe(0);
    expect(net(await p.locator('.c-en-chiffre[data-chiffre="du"]').innerText())).toMatch(/^On nous doit 94,820 DT 2 clients/);
    expect(net(await p.locator('.c-en-chiffre[data-chiffre="encaisse"] b').innerText())).toBe('47,410 DT');
    // Une fenêtre ouverte : la page derrière attend qu'elle se ferme pour se relire, rien ne bouge sous les doigts.
    await cliquer(ligne(p, DEMAIN).locator('.c-en-rond').first());
    await p.getByRole('dialog').locator('textarea').fill('Elle rappelle demain.');
    const relues: string[] = [];
    p.on('request', (r) => { if (r.url().endsWith('/console/a-encaisser')) relues.push(r.url()); });
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForTimeout(500);
    expect(relues).toEqual([]);
    expect(await p.getByRole('dialog').locator('textarea').inputValue()).toBe('Elle rappelle demain.');
    await p.keyboard.press('Escape');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);
});
