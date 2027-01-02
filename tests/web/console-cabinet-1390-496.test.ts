// La fiche d'un cabinet en une page, à la souris (1.390.496 ; docs/console.md ; web/console/src/ecrans/Cabinet.tsx et cabinet.ts) :
//   - la même page que celle d'une entreprise : son histoire au milieu, ce qu'il paie et qui y travaille à gauche, son argent et ses dossiers à droite ;
//   - « et avec vingt dossiers ? » se répond sur place, par le calcul de sa facture ;
//   - une note, un appel, un rappel et un mot épinglé se posent comme sur une entreprise ; sur « Aujourd'hui », son rappel et sa demande mènent à SA fiche ;
//   - ses gestes sont dans le menu, et à côté de la règle qu'ils changent ; l'histoire les redit en français ;
//   - ses dossiers se filtrent par place et disent lesquels se paient ; sa facture dit où elle en est ; les adresses d'avant mènent encore ;
//   - le support lit tout et ne change rien à son abonnement ;
//   - au téléphone, trois chiffres d'abord ; en clair, en sombre et en langue factice, l'instrument ne trouve rien.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { jourCourt, jourProche, plusJours } from '../../web/console/src/temps.ts';
import '../../web/console/src/textes.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const lu = (l: { innerText: () => Promise<string> }) => l.innerText().then(net).catch(() => '');

describe('la fiche d\'un cabinet, en une page', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-cab-'));
  const erreurs: string[] = [];
  const k = Date.now().toString(36), nom = `Cabinet de la Page ${k}`, jour = aujourdhuiATunis();
  let jD = '', jS = '', cab = '', numero = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const exiger = (r: { statut: number; corps: Record<string, unknown> }, statut: number) => { expect(r.statut, JSON.stringify(r.corps)).toBe(statut); return r.corps; };
  const inscrire = async (qui: string, nomComplet: string) => {
    const email = `cab496-${qui}-${k}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: nomComplet, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    return { email, jeton, id: String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0]?.id) };
  };
  const equipe = async (qui: string, nomComplet: string, role: 'direction' | 'support') => {
    const p = await inscrire(qui, nomComplet);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', p.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, p.email, role, 'essai de la fiche d\'un cabinet');
    const r = await api('POST', '/console/connexion', undefined, { email: p.email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return { ...p, console: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
  };
  const ouvrir = async (jeton: string, o: { largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(largeur < 600 ? { hasTouch: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? `#/cabinets/${cab}`}`);
    return p;
  };
  const fermer = async (p: Page) => { expect(erreurs).toEqual([]); await p.context().close(); };
  const faits = (p: Page) => p.locator('.c-hi-fait');
  const premierFait = (p: Page) => lu(faits(p).first());
  const bloc = (p: Page, cle: string) => p.locator(`section[aria-labelledby="fiche-${cle}"]`);
  const toast = (p: Page) => lu(p.locator('#c-toast'));
  const lue = (p: Page) => p.locator('.c-fc-onglets').waitFor({ timeout: 20_000 });
  const courant = (p: Page) => lu(p.locator('.c-fc-onglets [aria-current="page"]'));

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_FACTURE_AU_CHOIX: '1' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    const amira = await equipe('amira', 'Amira Matin', 'direction'), n = await equipe('nour', 'Nour Ayari', 'support');
    jD = amira.console; jS = n.console;
    // L'entreprise SkanFact, avec son RIB : la facture d'un cabinet y naît et s'y émet toute seule.
    await admin.query('delete from plateforme.facture_abonnement; delete from plateforme.facture_cabinet; delete from plateforme.editeur');
    const editeur = String(exiger(await api('POST', '/entreprises', amira.jeton, { raisonSociale: `Société éditrice ${k}` }), 201).id);
    exiger(await api('POST', '/console/reglages/factures/editeur', jD, { entreprise: editeur, motif: 'nos factures naissent ici' }), 200);
    exiger(await api('GET', `/entreprises/${editeur}/dossier-v10`, amira.jeton), 200);
    await admin.query(`update socle.dossier_v10 set contenu = contenu || '{"rib": "10006012345678901234"}'::jsonb where entreprise = $1 and collection = '_racine' and cle = 'company'`, [editeur]);
    // Un cabinet : son associée et un collaborateur, cinq dossiers tenus (trois gratuits, deux payants), un client qui l'a mandaté, un autre qui le lui propose.
    const salma = await inscrire('salma', 'Salma Ennour'), hedi = await inscrire('hedi', 'Hedi Brik');
    exiger(await api('POST', '/moi/code', salma.jeton, { methode: 'application' }), 200);
    const c = exiger(await api('POST', '/cabinets', salma.jeton, { nom }), 201);
    cab = String(c.id);
    await admin.query('insert into socle.membre (utilisateur, organisation, roles) values ($1, $2, \'{revision}\')', [hedi.id, cab]);
    await admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = now() where id = $1', [salma.id, `+216${10_000_000 + (Date.now() % 80_000_000)}`]);
    for (const d of ['Pharmacie', 'Cordonnerie', 'Librairie', 'Menuiserie', 'Quincaillerie']) exiger(await api('POST', `/cabinets/${cab}/dossiers`, salma.jeton, { raisonSociale: `${d} ${k}` }), 201);
    for (const [quoi, accepte] of [['Hôtel du Lac', true], ['Boulangerie du Port', false]] as const) {
      const p = await inscrire(quoi.slice(0, 3).toLowerCase().normalize('NFD').replace(/\W/g, ''), `Gérant ${quoi}`), ent = String(exiger(await api('POST', '/entreprises', p.jeton, { raisonSociale: `${quoi} ${k}` }), 201).id);
      const m = exiger(await api('POST', `/entreprises/${ent}/mandat`, p.jeton, { codeCabinet: String(c.code) }), 201);
      if (accepte) exiger(await api('POST', `/cabinets/${cab}/mandats/${String(m.mandat)}/accepter`, salma.jeton), 200);
    }
    // Sa facture se prépare et s'émet seule, juste après son quatrième dossier (deux payants : elle attend le cinquième, posé dans la foulée).
    for (let i = 0; i < 150 && !numero; i++) {
      numero = String((await admin.query('select p.numero_texte n from plateforme.facture_cabinet f join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.statut = \'emise\' where f.cabinet = $1', [cab])).rows[0]?.n ?? '');
      if (!numero) await new Promise((r) => setTimeout(r, 200));
    }
    const d = (await admin.query(`insert into plateforme.demande_support (cabinet, demandeur, canal, sujet, ouverte_le) values ($1, $2, 'application', $3, now() - interval '30 hours') returning id`, [cab, salma.id, `Mes clients ne me voient pas ${k}`])).rows[0] as { id: string };
    await admin.query('insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, \'client\', $2, \'Aucun ne me trouve.\', now() - interval \'30 hours\')', [d.id, salma.id]);
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter();
    await admin.query('delete from plateforme.facture_cabinet; delete from plateforme.editeur'); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('d\'un coup d\'œil : ce qui attend et son histoire au milieu, ce qu\'il paie à gauche, son argent et ses dossiers à droite ; plus étroit, rien ne déborde', async () => {
    const p = await ouvrir(jD);
    await lue(p);
    expect(net(await p.locator('.c-fc-tete').innerText())).toMatch(new RegExp(`^\\p{L}{2} Cabinets ${nom} Actif Facture à régler avant le [\\d/]{10} C-\\d{4,} Cabinet comptable Inscrit le ${jourCourt(jour)} \\d\\d \\d{3} \\d{3} Écrire Gestes$`, 'u'));
    // Son associée s'appelle d'un clic, ou reçoit un e-mail.
    expect(await p.locator('.c-fc-tete .c-entete-actions a').evaluateAll((l) => l.map((x) => [x.getAttribute('href'), x.getAttribute('aria-label')?.replace(/[\s\u202f\u00a0]+/g, ' ')]))).toEqual([
      [expect.stringMatching(/^tel:\+216\d{8}$/), expect.stringMatching(/^Appeler Salma Ennour, \d\d \d{3} \d{3}$/)], [`mailto:cab496-salma-${k}@exemple.tn`, 'Écrire à Salma Ennour']]);
    const blocs = (ou: string) => p.locator(`.c-fc-${ou} h2`).allInnerTexts().then((x) => x.map(net));
    expect([await blocs('gauche'), await blocs('droite')]).toEqual([['Son abonnement', 'Qui y travaille'], ['Son argent', 'Ses dossiers']]);
    // Ce qu'il paie, dans l'ordre où sa facture le compte ; ce qu'il doit ; ses dossiers, les derniers arrivés d'abord, chaque place vers sa liste.
    expect(net(await bloc(p, 'abonnement').locator('dl').innerText())).toMatch(/^Dossiers tenus 5 Gratuits Les 3 premiers Payants 2 Prix d'un dossier 60,000 DT HT par an Prochaine facture 120,000 DT HT le [\d/]{10}$/);
    expect(net(await bloc(p, 'argent').innerText())).toMatch(new RegExp(`^Son argent 1 facture \\d+,\\d{3} DT À régler, ${numero}$`));
    expect((await bloc(p, 'dossiers').locator('h3').allInnerTexts()).map(net)).toEqual(['Clients abonnés 1', 'Dossiers tenus 5', 'En attente 1']);
    expect(await bloc(p, 'dossiers').locator('h3 a').nth(1).getAttribute('href')).toBe(`#/cabinets/${cab}?onglet=dossiers&place=tenu`);
    expect((await bloc(p, 'dossiers').locator('.c-cab-place').nth(1).locator('li').count())).toBe(3);
    // Son associée d'abord, avec son adresse.
    expect((await bloc(p, 'entre').locator('li b').allInnerTexts()).map(net)).toEqual(['Salma Ennour', 'Hedi Brik']);
    // Un seul bouton en avant sur toute la page : répondre à sa demande.
    expect(net(await p.locator('.c-fiche-attend').innerText())).toContain(`Mes clients ne me voient pas ${k}`);
    expect((await p.locator('main .c-btn-principal').allInnerTexts()).map(net)).toEqual(['Répondre']);
    // Trois colonnes, deux, puis une : jamais l'une sur l'autre, et la page ne déborde pas.
    const poses = () => p.evaluate(() => {
      const r = (s: string) => { const b = document.querySelector(s)?.getBoundingClientRect(); return b ? { g: Math.round(b.left), d: Math.round(b.right), h: Math.round(b.top), b: Math.round(b.bottom) } : { g: 0, d: 0, h: 0, b: 0 }; };
      const f = r('.c-fc-fil'), a = r('.c-fc-bloc-abonnement'), z = r('.c-fc-bloc-dossiers');
      return { abonnement: a.d <= f.g ? 'à gauche' : a.h >= f.b ? 'dessous' : 'sur l\'histoire', dossiers: z.g >= f.d ? 'à droite' : z.d <= f.g && z.h >= a.b ? 'à gauche, dessous' : z.h >= f.b && z.h >= a.b ? 'dessous' : 'sur l\'histoire', deborde: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });
    for (const [largeur, attendu] of [[1440, { abonnement: 'à gauche', dossiers: 'à droite', deborde: false }], [1280, { abonnement: 'à gauche', dossiers: 'à gauche, dessous', deborde: false }], [820, { abonnement: 'dessous', dossiers: 'dessous', deborde: false }]] as const) {
      await p.setViewportSize({ width: largeur, height: 900 });
      await expect.poll(poses, { message: `à ${largeur}` }).toEqual(attendu);
    }
    await fermer(p);
  }, 60_000);

  it('« et avec vingt dossiers ? » : le nombre se tape, et la réponse suit la règle de sa facture', async () => {
    const p = await ouvrir(jS), calcul = p.locator('.c-cab-calcul'), combien = calcul.locator('input');
    await lue(p);
    // Il en tient cinq : la dizaine au-dessus est déjà proposée.
    expect([await combien.inputValue(), net(await calcul.locator('p').innerText())]).toEqual(['10', '7 dossiers payants, 420,000 DT HT par an.']);
    for (const [n, dit] of [['20', '17 dossiers payants, 1 020,000 DT HT par an.'], ['4', 'Un dossier payant, 60,000 DT HT par an.'], ['3', 'Il ne paierait rien.'], ['', 'Écris un nombre de dossiers.'], ['deux', 'Écris un nombre de dossiers.'], ['60', '57 dossiers payants, 1 990,000 DT HT par an, au plafond.']] as const) {
      await combien.fill(n);
      await expect.poll(() => lu(calcul.locator('p')), { message: n }).toBe(dit);
    }
    await fermer(p);
  }, 60_000);

  it('une note, un appel, un rappel et un mot épinglé se posent comme sur une entreprise ; son rappel vient sur « Aujourd\'hui » et mène à SA fiche', async () => {
    const p = await ouvrir(jS), barre = p.locator('.c-hi-barre input'), f = p.getByRole('dialog');
    await lue(p);
    await barre.fill(`Il amène quatre clients ${k}`);
    await p.keyboard.press('Enter');
    await expect.poll(() => toast(p), { timeout: 10_000 }).toBe('C\'est noté dans son histoire.');
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toMatch(new RegExp(`^\\d\\d:\\d\\d Nour Ayari a laissé une note à l'équipe Il amène quatre clients ${k}$`));
    await barre.fill(`Il veut une démonstration ${k}`);
    await cliquer(p.getByRole('button', { name: 'Appel…', exact: true }));
    await expect.poll(() => f.locator('textarea').inputValue().catch(() => '')).toBe(`Il veut une démonstration ${k}`);
    await cliquer(f.getByRole('button', { name: 'Ranger la note', exact: true }));
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toMatch(new RegExp(`Nour Ayari a appelé, on s'est parlé Il veut une démonstration ${k}$`));
    await cliquer(p.getByRole('button', { name: 'Épingler un mot pour l\'équipe', exact: true }));
    await p.locator('.c-fc-epingle textarea').fill('Passer par Hedi.');
    await cliquer(p.locator('.c-fc-epingle').getByRole('button', { name: 'Épingler', exact: true }));
    await expect.poll(() => lu(p.locator('.c-fc-epingle')), { timeout: 10_000 }).toMatch(/^Passer par Hedi\. Épinglé par Nour, \d+(er)? \S+ ?Changer$/);
    // Demain : le rappel s'annonce sous la ligne, il n'attend pas encore.
    await barre.fill(`Sont-ils entrés ? ${k}`);
    await cliquer(p.getByRole('button', { name: 'Rappeler…', exact: true }));
    await expect.poll(() => f.locator('textarea').inputValue().catch(() => '')).toBe(`Sont-ils entrés ? ${k}`);
    await cliquer(f.getByRole('button', { name: 'Poser le rappel', exact: true }));
    const prevu = p.locator('.c-fc-rappels li').filter({ hasText: `Sont-ils entrés ? ${k}` });
    await expect.poll(() => lu(prevu), { timeout: 10_000 }).toBe(net(`Rappel prévu ${jourProche(plusJours(jour, 1), jour)} Sont-ils entrés ? ${k} C'est fait Retirer`));
    // Son jour venu : il est sur l'accueil de toute l'équipe, où son nom ouvre la fiche du cabinet ; la demande aussi.
    await admin.query('update plateforme.rappel_client set le = $2 where cabinet = $1', [cab, jour]);
    await p.goto(`${serveur.adresse}/console/#/`);
    const lignes = p.locator('main li').filter({ hasText: nom });
    await expect.poll(() => lignes.filter({ hasText: `Sont-ils entrés ? ${k}` }).count(), { timeout: 15_000 }).toBe(1);
    expect(await lignes.filter({ hasText: `Mes clients ne me voient pas ${k}` }).getByRole('link', { name: nom }).getAttribute('href')).toBe(`#/cabinets/${cab}`);
    await cliquer(lignes.filter({ hasText: `Sont-ils entrés ? ${k}` }).getByRole('link', { name: nom }));
    const attend = p.locator('.c-fiche-attend li').filter({ hasText: `Sont-ils entrés ? ${k}` });
    await expect.poll(() => lu(attend), { timeout: 15_000 }).toMatch(/^Rappel prévu aujourd'hui, posé par Nour Ayari Sont-ils entrés \? \S+ C'est fait$/);
    await cliquer(attend.getByRole('button', { name: 'C\'est fait', exact: true }));
    await expect.poll(() => attend.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toMatch(/Nour Ayari a fait le rappel prévu aujourd'hui/);
    await fermer(p);
  }, 90_000);

  it('un geste se fait du menu ou à côté de la règle qu\'il change ; la page le dit tout de suite, l\'histoire en français ; le support n\'en a aucun', async () => {
    const p = await ouvrir(jD), f = p.getByRole('dialog'), menu = p.getByRole('button', { name: 'Gestes', exact: true });
    await lue(p);
    await cliquer(menu);
    expect((await p.locator('.c-menu-liste button').allInnerTexts()).map(net)).toEqual(['Dossiers gratuits…', 'Prix par dossier…', 'Plafond annuel…', 'Offrir l\'abonnement…', 'Accorder un délai…', 'Reporter la prochaine facture…', 'Noter un appel…', 'Suspendre…']);
    await cliquer(p.locator('.c-menu-liste button').filter({ hasText: 'Dossiers gratuits' }));
    await f.locator('input[inputmode="numeric"]').fill('4');
    await f.locator('input[type="date"]').fill(plusJours(jour, 90));
    await f.locator('textarea').fill('Il amène ses clients');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    const fin = jourCourt(plusJours(jour, 90));
    await expect.poll(() => lu(bloc(p, 'abonnement').locator('dl')), { timeout: 10_000 }).toContain(`Gratuits Les 4 premiers jusqu'au ${fin}, au lieu de 3 Payants 1`);
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toMatch(new RegExp(`Amira Matin lui a donné 4 dossiers gratuits Jusqu'au ${fin}\\. Il amène ses clients$`));
    // Le détail met sa règle à côté de celle de tout le monde, chacune avec son geste.
    await cliquer(bloc(p, 'abonnement').getByRole('link', { name: 'Détail', exact: true }));
    await expect.poll(() => courant(p)).toBe('Abonnement');
    const regles = p.locator('.c-cab-regles li');
    expect(net(await regles.first().innerText())).toBe(`Dossiers gratuits 4 Changé pour lui jusqu'au ${fin}. Tout le monde : 3. Revenir à la règle Changer…`);
    expect(net(await regles.nth(1).innerText())).toBe('Prix d\'un dossier, par an 60,000 DT HT Comme tout le monde. Changer…');
    await cliquer(regles.nth(1).getByRole('button', { name: 'Lui donner son prix par dossier', exact: true }));
    await f.locator('input[inputmode="decimal"]').fill('45,500');
    await f.locator('textarea').fill('Prix de lancement');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => lu(regles.nth(1)), { timeout: 10_000 }).toBe('Prix d\'un dossier, par an 45,500 DT HT Changé pour lui. Tout le monde : 60,000 DT HT. Revenir à la règle Changer…');
    expect(net(await bloc(p, 'abonnement').locator('dl').innerText())).toContain('Prix d\'un dossier 45,500 DT HT par an, au lieu de 60,000 DT');
    await cliquer(p.locator('.c-fc-onglets a').first());
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toMatch(/Amira Matin lui a fait un prix, 45,500 DT HT par dossier Prix de lancement$/);
    // Suspendu : la puce, la phrase et la facture le disent, et le geste contraire prend sa place.
    await cliquer(menu);
    await cliquer(p.locator('.c-menu-liste button').filter({ hasText: 'Suspendre' }));
    await f.locator('textarea').fill('Essai de la suspension');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-danger'));
    await expect.poll(() => lu(p.locator('.c-fc-tete .c-titre-ligne')), { timeout: 10_000 }).toBe(`${nom} Lecture seule Suspendu : dossiers tenus en lecture seule depuis le ${jourCourt(jour)}`);
    await cliquer(menu);
    await cliquer(p.locator('.c-menu-liste button').filter({ hasText: 'Reprendre' }));
    await f.locator('textarea').fill('Fin de l\'essai');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => lu(p.locator('.c-fc-tete .c-titre-ligne')), { timeout: 10_000 }).toMatch(/Actif Facture à régler/);
    await fermer(p);
    const s = await ouvrir(jS, { hash: `#/cabinets/${cab}?onglet=abonnement` });
    await lue(s);
    await expect.poll(() => s.locator('.c-cab-regles li').count()).toBe(3);
    expect([await s.locator('main .c-cab-regles button, main .c-cab-ab-corps ~ * button').count(), net(await s.locator('section[aria-labelledby="cab-abonnement"]').innerText())]).toEqual([0, expect.stringContaining('Les gestes sur l\'abonnement d\'un cabinet sont réservés à la direction.')]);
    await cliquer(s.getByRole('button', { name: 'Gestes', exact: true }));
    expect((await s.locator('.c-menu-liste button').allInnerTexts()).map(net)).toEqual(['Noter un appel…']);
    await fermer(s);
  }, 120_000);

  it('ses dossiers : une place filtre, un dossier tenu dit s\'il se paie ; sa facture dit où elle en est ; les adresses d\'avant mènent encore', async () => {
    const p = await ouvrir(jD, { hash: `#/cabinets/${cab}?onglet=dossiers&place=tenu` }), lignes = p.locator('.c-cab-dossiers li'), pilule = (n: string) => p.locator('section[aria-labelledby="cab-dossiers"] .c-pilule').filter({ hasText: n });
    await lue(p);
    await expect.poll(() => lignes.count(), { timeout: 10_000 }).toBe(5);
    expect([await courant(p), await pilule('Dossiers tenus').getAttribute('aria-pressed')]).toEqual(['Dossiers 7', 'true']);
    // Quatre gratuits, posés à l'essai d'avant : seul le cinquième créé se paie. (Le début d'un mandat est le jour de la base.)
    const tenuLe = String((await admin.query("select to_char(current_date, 'DD/MM/YYYY') j")).rows[0]?.j);
    expect((await lignes.allInnerTexts()).map(net).filter((t) => / Payant /.test(t))).toEqual([expect.stringMatching(new RegExp(`Quincaillerie ${k} Tenu depuis le ${tenuLe} Payant Jamais ouvert$`))]);
    await cliquer(pilule('Tous'));
    await expect.poll(() => lignes.count()).toBe(7);
    await cliquer(pilule('En attente'));
    await expect.poll(async () => (await lignes.allInnerTexts()).map(net)).toEqual([expect.stringMatching(new RegExp(`Boulangerie du Port ${k} Mandat proposé le [\\d/]{10} Essai .* Vu aujourd'hui$`))]);
    await cliquer(p.locator('.c-fc-onglets a').filter({ hasText: 'Factures' }));
    await expect.poll(() => lu(p.locator('.c-fa-liste li')), { timeout: 10_000 }).toMatch(new RegExp(`^${numero} À payer Du ${jourCourt(jour)} au [\\d/]{10} 2 dossiers payants · 120,000 DT HT À régler avant le [\\d/]{10} [\\d,]+ DT L'ouvrir dans SkanFact$`));
    expect(await p.locator('.c-fa-liste li a').getAttribute('href')).toMatch(/^\/v10\/\?e=[0-9a-f-]{36}#\/doc\/cabinet-/);
    // Dans l'histoire, le numéro de la facture ouvre cet onglet, sur cette fiche.
    await p.goBack(); await p.goto(`${serveur.adresse}/console/#/cabinets/${cab}`);
    const emise = faits(p).filter({ hasText: `Facture ${numero} émise` });
    await expect.poll(() => emise.locator('a').first().getAttribute('href').catch(() => ''), { timeout: 10_000 }).toBe(`#/cabinets/${cab}?onglet=factures`);
    expect(net(await faits(p).filter({ hasText: 'dossiers, dont' }).innerText())).toMatch(/Il a ouvert 5 dossiers, dont (\S+ \S+, ){2}\S+ \S+$/);
    // Le filtre « Dossiers » relit SON histoire : ses cinq dossiers en une ligne, un mandat reçu, un mandat proposé ; le compte est celui du bouton.
    const filtre = p.locator('.c-hi .c-pilule').filter({ hasText: 'Dossiers' });
    expect(net(await filtre.innerText())).toBe('Dossiers 3');
    const reponse = p.waitForResponse((r) => r.url().includes('/histoire?famille=dossiers'));
    await cliquer(filtre);
    expect([(await reponse).status(), new URL((await reponse).url()).pathname]).toEqual([200, `/v1/console/cabinets/${cab}/histoire`]);
    await expect.poll(async () => (await faits(p).allInnerTexts()).map(net), { timeout: 10_000 }).toEqual(expect.arrayContaining([
      expect.stringContaining(`Boulangerie du Port ${k} lui propose son mandat`), expect.stringContaining(`Hôtel du Lac ${k} lui a donné son mandat`)]));
    expect([await faits(p).count(), await p.locator('.c-hi .c-alerte').count()]).toEqual([3, 0]);
    for (const [onglet, texte] of [['collaborateurs', 'Équipe 2'], ['support', 'Demandes 1'], ['apercu', 'Histoire']] as const) {
      await p.goto(`${serveur.adresse}/console/#/cabinets/${cab}?onglet=${onglet}`);
      await expect.poll(() => courant(p), { message: onglet }).toBe(texte);
    }
    await fermer(p);
  }, 90_000);

  it('au téléphone : trois chiffres d\'abord, puis ce qui attend et son histoire ; les colonnes suivent dans l\'ordre', async () => {
    const p = await ouvrir(jS, { largeur: 390 }), trois = p.locator('.c-fc-trois');
    await lue(p);
    expect((await trois.locator(':scope > *').allInnerTexts()).map(net)).toEqual([expect.stringMatching(/^Reste à régler \d+,\d{3} DT$/), 'Demandes 1 ouverte', 'Dossiers tenus 5']);
    const haut = (s: string) => p.locator(s).first().evaluate((x) => Math.round(x.getBoundingClientRect().top + scrollY));
    const ordre = [await haut('.c-fc-tete'), await haut('.c-fc-trois'), await haut('.c-fiche-attend'), await haut('.c-hi-barre'), await haut('.c-hi'), await haut('.c-fc-bloc-abonnement'), await haut('.c-fc-bloc-argent'), await haut('.c-fc-bloc-entre'), await haut('.c-fc-bloc-dossiers')];
    expect(ordre).toEqual([...ordre].sort((a, b) => a - b));
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Un numéro ne se coupe jamais à son trait d'union, quelle que soit la largeur de l'écran.
    const numeros = p.locator('.c-hi-dit p > a').filter({ hasText: /^\S+-\d+$/ }), coupes: string[] = [];
    await cliquer(p.getByRole('button', { name: 'Voir toute son histoire', exact: true }));
    await expect.poll(() => numeros.count(), { timeout: 10_000 }).toBeGreaterThan(1);
    for (let l = 320; l <= 460; l += 7) {
      await p.setViewportSize({ width: l, height: 844 });
      coupes.push(...await numeros.evaluateAll((x, large) => x.filter((a) => a.getClientRects().length > 1).map((a) => `${large} : ${a.textContent ?? ''}`), l));
    }
    expect(coupes).toEqual([]);
    await p.setViewportSize({ width: 390, height: 844 });
    await cliquer(trois.locator('a').last());
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/cabinets/${cab}?onglet=dossiers&place=tenu`);
    await fermer(p);
  }, 60_000);

  it('l\'instrument de la console ne trouve rien, en clair, en sombre, au téléphone et en langue factice', async () => {
    const pret = async (p: Page) => { await p.locator('.c-fc-onglets').waitFor({ timeout: 20_000 }); };
    const ecrans: EcranConsole[] = [{ nom: 'cabinet', hash: `#/cabinets/${cab}`, geste: pret }, { nom: 'cabinet-dossiers', hash: `#/cabinets/${cab}?onglet=dossiers`, geste: pret }, { nom: 'cabinet-factures', hash: `#/cabinets/${cab}?onglet=factures`, geste: pret },
      { nom: 'cabinet-demandes', hash: `#/cabinets/${cab}?onglet=support`, geste: pret }, { nom: 'cabinet-equipe', hash: `#/cabinets/${cab}?onglet=collaborateurs`, geste: pret }, { nom: 'cabinet-abonnement', hash: `#/cabinets/${cab}?onglet=abonnement`, geste: pret }];
    const { faux, vus } = await mesurerLaConsole({ ecrans, ouvrir: (e, o) => ouvrir(jD, { hash: e.hash, ...o }), ...(process.env.PHOTOS_1496 ? { photos: path.join(RACINE, 'dist/photos') } : {}) });
    expect({ faux, vus }).toEqual({ faux: [], vus: ecrans.length * 4 });
    expect(erreurs).toEqual([]);
  }, 180_000);
});
