// (1.390.484 ; docs/support.md, « Modifier ») Le support de SkanFact modifie le dossier d'un client, avec son accord, à la souris des deux
// côtés (Skander, 29/12/2026 : « j'aimerais aussi pouvoir choisir si j'ai accès en lecture ou en modification, car je vais devoir aider des
// gens, je pense à importer leurs trucs […] je dois choisir »). Ce que les écrans garantissent :
//   - la direction choisit à chaque demande, rien n'est coché d'avance ; le support demande à lire ;
//   - le client lit qu'on demande à MODIFIER, ce qui restera à lui, et peut n'accorder que la lecture ;
//   - la même application s'ouvre alors sous une bande rouge ; ce qui gouverne l'entreprise n'y est pas proposé ;
//   - le client lit ce qui a changé, et par qui ; « J'ai fini » rend l'accès ; retiré ou échu, la page se ferme sur sa raison ;
//   - rien du client ne reste sur l'ordinateur du support, dont la propre session n'est pas touchée.
import type { Page } from 'playwright-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { atelier, net } from './atelier-ventes.ts';

const a = atelier('acces-modifier-484'), MDP = 'Un-bon-mot-de-passe';
type Client = { ent: string; jeton: string; nom: string };
let direction = '', support = '', n = 0;

const membre = async (nom: string, role: 'direction' | 'support') => {
  const email = `${role}-484-${Date.now()}@exemple.tn`;
  await a.api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
  const j = String((await a.api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  const secret = /secret=([A-Z2-7]+)/.exec(String((await a.api('POST', '/moi/code', j, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
  await ajouterALEquipe(a.admin, email, role, 'l\'accès en modification, 1.390.484');
  const r = await a.api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
  return String((await a.api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
};
// Une vraie entreprise (la console ne montre pas un essai), sa fiche remplie et deux articles : chaque essai a la sienne.
const client = async (nom: string): Promise<Client> => {
  const jeton = (await a.personne(`salma${++n}`)).jeton, ent = String((await a.api('POST', '/entreprises', jeton, { raisonSociale: nom })).corps.id);
  const fiche = ((await a.api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown>; revision: number }[]).find((x) => x.collection === '_racine' && x.cle === 'company');
  const range = await a.api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
    { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Salma Zarrouk', name: nom, city: 'Tunis', rib: '08006000123456789012' } },
    ...['Lanterne', 'Plateau'].map((label, i) => ({ collection: 'catalog', cle: `a${i}`, rang: i, revision: null, contenu: { id: `a${i}`, label, unit: 'u', unitPrice: 24 } }))] });
  expect(range.statut).toBe(200);
  return { ent, jeton, nom };
};
const demander = async (c: Client, modifier = true) => {
  const r = await a.api('POST', '/console/support/acces', direction, { entreprise: c.ent, demande: null, motif: 'Importer tes articles depuis ton fichier', modifier });
  expect(r.statut, JSON.stringify(r.corps)).toBe(201);
  return String(r.corps.id);
};
const accorder = async (c: Client, acces: string) => { expect((await a.api('POST', `/entreprises/${c.ent}/acces-support/${acces}/repondre`, c.jeton, { accorder: true, heures: 2 })).statut).toBe(200); return acces; };
// Le client accorde dans son application, comme pour de vrai : elle a rangé son dossier en s'ouvrant, avant que le support n'y entre.
const accorderChezLui = async (c: Client) => {
  const acces = await demander(c), cl = await a.ouvrir(c.jeton, c.ent, '#/dashboard'), bande = cl.p.locator('#view > .acc-bandeau');
  await cliquer(bande.getByRole('button', { name: 'Accorder pour 2 heures' }));
  await cl.p.locator('.acc-bandeau.acc-actif').waitFor({ timeout: 15_000 });
  await expect.poll(async () => (await a.admin.query('select count(*)::int n from socle.dossier_v10 where entreprise = $1 and collection = \'_racine\' and cle in (\'version\', \'counters\')', [c.ent])).rows[0].n, { timeout: 15_000 }).toBe(2);
  return { acces, cl, bande };
};
// Le navigateur du support : sa session de la console, dans l'onglet (l'adresse ne la porte jamais).
const poste = async (jeton: string) => {
  const p = await a.visiteur({ viewport: { width: 1280, height: 860 } });
  await p.context().addInitScript((x) => { if (!sessionStorage.getItem('skanfact.console.jeton')) sessionStorage.setItem('skanfact.console.jeton', x); }, jeton);
  return p;
};
const laFiche = async (jeton: string, c: Client) => {
  const p = await poste(jeton);
  await p.goto(`${a.adresse()}/console/#/clients/${c.ent}?onglet=support`);
  await p.locator('.c-sp-acces').first().waitFor({ timeout: 20_000 });
  return p;
};
const entrer = async (c: Client, acces: string, hash = '#/dashboard') => {
  const p = await poste(direction);
  await p.goto(`${a.adresse()}/v10/?e=${c.ent}&support=${acces}&modifier=1${hash}`);
  await p.locator('.lec-bandeau').waitFor({ timeout: 25_000 });
  return p;
};
const aller = async (p: Page, hash: string) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.locator('#view h1').first().waitFor({ timeout: 15_000 }); };
const catalogue = async (c: Client) => (await a.admin.query('select contenu->>\'label\' nom, cree_par from socle.dossier_v10 where entreprise = $1 and collection = \'catalog\' order by 1', [c.ent])).rows as { nom: string; cree_par: string }[];
// Importer à la souris : la liste collée, telle qu'un tableur la donne.
const importer = async (p: Page, lignes: string[]) => {
  await aller(p, '#/catalogue');
  await cliquer(p.getByRole('button', { name: 'Importer…' }).first());
  await p.locator('#imp-texte').fill(['Désignation\tRéférence\tPrix HT', ...lignes].join('\n'));
  await cliquer(p.locator('#imp-ok:not([disabled])'));
  await p.locator('#imp-texte').waitFor({ state: 'detached', timeout: 15_000 });
};

describe('le support modifie le dossier d\'un client, avec son accord', () => {
  beforeAll(async () => { direction = await membre('Amira Gharbi', 'direction'); support = await membre('Karim Gharbi', 'support'); }, 120_000);

  it('la direction choisit lire ou modifier, rien n\'est coché d\'avance ; le support ne demande qu\'à lire', async () => {
    const c = await client('Maison Zarrouk Décoration'), p = await laFiche(direction, c), bloc = p.locator('.c-sp-acces').first();
    await cliquer(bloc.getByRole('button', { name: /Demander l'accès/ }));
    const fenetre = p.getByRole('dialog');
    await fenetre.locator('textarea').fill('Importer tes articles depuis ton fichier');
    expect(await fenetre.locator('input[type="radio"]').evaluateAll((l) => l.map((x) => [(x as HTMLInputElement).value, (x as HTMLInputElement).checked]))).toEqual([['lire', false], ['modifier', false]]);
    // Les deux cartes se lisent à la même hauteur, quelle que soit la longueur de leur phrase.
    expect(new Set(await fenetre.locator('.c-mod-carte-tete b').evaluateAll((l) => l.map((x) => Math.round(x.getBoundingClientRect().top)))).size).toBe(1);
    await cliquer(fenetre.getByRole('button', { name: 'Envoyer la demande' }));
    expect(net(await fenetre.locator('.c-alerte-danger').innerText())).toBe('Choisis d\'abord ce que tu veux faire : lire, ou modifier.');
    expect((await a.admin.query('select count(*)::int n from plateforme.acces_support where entreprise = $1', [c.ent])).rows[0].n).toBe(0);
    await cliquer(fenetre.locator('.c-mod-carte', { hasText: 'Modifier' }));
    expect(net(await fenetre.locator('.c-mod-carte-on').innerText())).toMatch(/^Modifier Tu travailles dans son dossier à sa place, paie comprise.*Son équipe, son abonnement, son RIB et sa signature restent à lui\.$/);
    await cliquer(fenetre.getByRole('button', { name: 'Envoyer la demande' }));
    await expect.poll(async () => net(await bloc.innerText()), { timeout: 15_000 }).toMatch(/En attente Accès pour modifier demandé aujourd'hui, \d\d:\d\d/);
    expect((await a.admin.query('select modifier, modifier_accorde from plateforme.acces_support where entreprise = $1', [c.ent])).rows).toEqual([{ modifier: true, modifier_accorde: null }]);
    await p.context().close();
    // Le support : la même fenêtre, sans le choix.
    const q = await laFiche(support, c);
    await cliquer(q.locator('.c-sp-acces').first().getByRole('button', { name: /Demander l'accès/ }));
    expect(await q.getByRole('dialog').locator('input[type="radio"]').count()).toBe(0);
    expect(net(await q.getByRole('dialog').innerText())).toContain('en lecture : ce que lit un membre « Lecture », jamais la paie');
    await q.context().close();
  }, 90_000);

  it('le client lit qu\'on demande à modifier, l\'accorde, et la console ouvre le dossier sous une bande rouge', async () => {
    const c = await client('Verrerie Gammarth'); await demander(c);
    const f = await laFiche(direction, c), cl = await a.ouvrir(c.jeton, c.ent, '#/dashboard');
    const bande = cl.p.locator('#view > .acc-bandeau');
    await bande.waitFor({ timeout: 20_000 });
    expect(net(await bande.innerText())).toMatch(/^L'équipe SkanFact demande à modifier ton dossier Amira, du support : « Importer tes articles depuis ton fichier ». Pour le temps que tu choisis, cette personne travaille dans ton dossier à ta place, paie comprise ; chaque changement est noté à son nom\. Ton équipe, ton abonnement, ton RIB et ta signature restent à toi, et tu retires l'accès quand tu veux\. Accorder pour 2 heures Accorder 24 heures Lire seulement, 2 heures Refuser$/);
    await cliquer(bande.getByRole('button', { name: 'Accorder pour 2 heures' }));
    await expect.poll(async () => net(await bande.innerText()), { timeout: 15_000 }).toMatch(/^Amira, du support SkanFact, peut modifier ton dossier jusqu'à .*\d\d:\d\d Aucune page ouverte jusqu'ici, aucun changement\./);
    expect(net(await cl.p.locator('#toast').innerText())).toContain('Accès accordé pour 2 heures, pour modifier.');
    expect(cl.erreurs).toEqual([]);
    // La console le voit sans qu'on la recharge, et n'offre plus « en lecture ».
    const ouvrir = f.locator('.c-sp-acces').first().getByRole('button', { name: 'Ouvrir et modifier' });
    await ouvrir.waitFor({ timeout: 25_000 });
    expect(net(await f.locator('#c-toast').innerText())).toMatch(/^Verrerie Gammarth te laisse modifier son dossier jusqu'à \d\d:\d\d\.$/);
    const [m] = await Promise.all([f.context().waitForEvent('page'), cliquer(ouvrir)]);
    await m.locator('#view > .lec-bandeau.lec-modifie').waitFor({ timeout: 25_000 });
    expect(net(await m.locator('.lec-bandeau').innerText())).toMatch(/^Tu modifies le dossier de Verrerie Gammarth Accordé jusqu'à .*\(il reste 1 h 59\)\. Chaque changement est noté à ton nom, et le client le voit\. Son équipe, son abonnement, son RIB et sa signature restent à lui\. Revenir à la console J'ai fini$/);
    // Le trait rouge reste en haut de la fenêtre quand la page défile ; la bande, elle, défile.
    expect(await m.evaluate(() => { const s = getComputedStyle(document.body, '::before'); return [s.position, s.height, s.backgroundColor]; })).toEqual(['fixed', '3px', 'rgb(180, 35, 24)']);
    expect(await m.evaluate(() => location.search.includes('jeton'))).toBe(false);
    for (const x of [f, cl.p]) await x.context().close();
  }, 120_000);

  it('l\'import fait à la place du client porte le nom de qui l\'a fait ; le client lit ce qui a changé', async () => {
    const c = await client('Poterie Nabeul'), { acces, cl, bande } = await accorderChezLui(c), p = await entrer(c, acces);
    await importer(p, ['Bougeoir\tB-1\t12', 'Coussin\tC-2\t30', 'Tapis\tT-3\t240']);
    await expect.poll(async () => (await catalogue(c)).map((x) => x.nom), { timeout: 15_000 }).toEqual(['Bougeoir', 'Coussin', 'Lanterne', 'Plateau', 'Tapis']);
    const amira = (await a.admin.query('select demandeur from plateforme.acces_support where id = $1', [acces])).rows[0].demandeur;
    expect((await catalogue(c)).filter((x) => x.cree_par === amira).map((x) => x.nom)).toEqual(['Bougeoir', 'Coussin', 'Tapis']);
    await cl.aller('#/catalogue');
    await cl.p.reload();
    await expect.poll(async () => net(await bande.innerText()), { timeout: 20_000 }).toMatch(/peut modifier ton dossier jusqu'à .* 2 pages ouvertes jusqu'ici, 3 articles ajoutés\. Ton équipe/);
    await cl.p.getByText('Bougeoir').first().waitFor({ timeout: 15_000 });
    // Une facture que le serveur a lue pour elle se dit par son nom.
    await a.admin.query(`insert into plateforme.changement_support (acces, collection, cle, avant, apres, le) values ($1, 'aVerifier', 'f1', false, true, now())`, [acces]);
    // « Voir ce qui a été fait » : les Réglages, avec le détail et les pages.
    await cliquer(bande.getByRole('button', { name: 'Voir ce qui a été fait' }));
    const panneau = cl.p.locator('#acces-panel');
    await expect.poll(async () => net(await panneau.innerText()), { timeout: 15_000 }).toMatch(/« Importer tes articles depuis ton fichier » · demandé à \d\d:\d\d, pour modifier · accordé pour 2 heures par salma\d+.* 2 pages ouvertes .*Ce qui a changé 3 articles ajoutés Une facture à vérifier ajoutée/);
    expect(cl.erreurs).toEqual([]);
    for (const x of [p, cl.p]) await x.context().close();
  }, 120_000);

  // (1.390.500, Skander, 30/12/2026 : « l'effacer tout ça d'un seul clic […] pour l'aider à la supprimer et remettre de nouveau »)
  it('un import raté du client se retire d\'un coup, à sa place ; il lit ce qui est parti, sans le bruit de la corbeille', async () => {
    const c = await client('Vannerie Nabeul'), hier = (Date.now() - 86_400_000).toString(36);
    // Il l'a fait hier, chez lui : trois articles nés à la même seconde.
    const range = await a.api('POST', `/entreprises/${c.ent}/dossier-v10`, c.jeton, { changements: ['Bougeoir', 'Coussin', 'Tapis'].map((label, i) => ({ collection: 'catalog', cle: `${hier}abc00${i}`, rang: 2 + i, revision: null, contenu: { id: `${hier}abc00${i}`, label, unit: 'u', unitPrice: 0 } })) });
    expect(range.statut, JSON.stringify(range.corps)).toBe(200);
    const { acces, cl, bande } = await accorderChezLui(c), p = await entrer(c, acces);
    await aller(p, '#/catalogue');
    await cliquer(p.getByRole('button', { name: 'Importer…' }).first());
    await cliquer(p.locator('#imp-revenir'));
    await expect.poll(async () => net(await p.locator('#di-ok').innerText())).toBe('Retirer 3 articles');
    await cliquer(p.locator('#di-ok'));
    await expect.poll(async () => (await catalogue(c)).map((x) => x.nom), { timeout: 15_000 }).toEqual(['Lanterne', 'Plateau']);
    await cl.p.reload();
    await expect.poll(async () => net(await bande.innerText()), { timeout: 20_000 }).toMatch(/jusqu'ici, 3 articles retirés\. Ton équipe/);
    // La trace, elle, garde la marque de chaque suppression.
    expect((await a.admin.query(`select collection, count(*)::int n from plateforme.changement_support where acces = $1 and collection in ('catalog', 'deleted') group by 1 order by 1`, [acces])).rows).toEqual([{ collection: 'catalog', n: 3 }, { collection: 'deleted', n: 3 }]);
    expect(cl.erreurs).toEqual([]);
    for (const x of [p, cl.p]) await x.context().close();
  }, 120_000);

  // (1.390.501) L'accueil du propriétaire et de l'administrateur est le même ; le support, lui, n'a pas de premiers pas, et ne lit pas une page vide.
  it('une entreprise où rien n\'est encore noté : le support le lit, sans les premiers pas de son client', async () => {
    const c = await client('Atelier Vide'), p = await entrer(c, await accorder(c, await demander(c)));
    await p.locator('#a-debut').waitFor({ timeout: 20_000 });
    expect(net(await p.locator('#a-debut').innerText())).toBe('Rien n\'est encore noté ici.');
    expect(await p.locator('.premiers-pas, .pp-accueil, #accueil-role, #start-devis').count()).toBe(0);
    await p.context().close();
  }, 90_000);

  it('ce qui gouverne l\'entreprise n\'est pas proposé au support, et le RIB se lit sans se changer', async () => {
    const c = await client('Couture Rades'), p = await entrer(c, await accorder(c, await demander(c)));
    const refus: string[] = [];
    p.on('response', (r) => { if (r.status() >= 400) refus.push(`${r.status()} ${r.url().replace(/^.*\/v1/, '')}`); });
    expect(await p.locator('#a-bonjour').innerText()).toBe('Accueil');
    expect(await p.locator('#modal-root .modal, .guide-moi, #guide-appel').count()).toBe(0);
    expect(net(await p.locator('body').innerText())).not.toMatch(/Essai : \d+ jours|Inviter mon comptable|Bienvenue dans SkanFact/);
    expect(await p.locator('#b-cloche').isVisible()).toBe(false);
    expect(await p.locator('#brand-btn').isDisabled()).toBe(true);
    // Le pied dit qui travaille, et son menu ramène à la console : ni « Se déconnecter », ni un compte qui n'est pas ici.
    expect(net(await p.locator('#barre').innerText())).toContain('Amira Gharbi Support SkanFact');
    await aller(p, '#/parametres');
    await p.locator('#rg-groupes [data-rg-page]').first().waitFor();
    const pages = await p.locator('[data-rg-page]').evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.rgPage));
    expect(pages).toEqual(expect.arrayContaining(['entreprise', 'modele', 'regles']));
    expect(pages.filter((x) => ['compte', 'equipe', 'abonnement'].includes(String(x)))).toEqual([]);
    expect(net(await p.locator('.sugg').innerText())).not.toMatch(/supprimer mon compte|changer mon e-mail/);
    await p.evaluate(() => { (window as unknown as { __allerParametres: (x: string, y: string) => void }).__allerParametres('entreprise', 'p-banque'); });
    await p.locator('#p-banque [data-au-client]').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#p-banque [data-au-client]').innerText())).toBe('Le compte où ce client est payé se change par lui seul, dans son application : le support ne le fait jamais à sa place.');
    expect(await p.locator('#p-banque').locator('[name="rib"], [name="bank"], [name="bic"]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).readOnly))).toEqual([true, true, true]);
    expect(await p.locator('#p-banque [name="rib"]').inputValue()).toContain('0800');
    // La fiche se corrige quand même : un téléphone s'enregistre, le RIB n'a pas bougé.
    await p.locator('#pf [name="phone"]').fill('71 000 111');
    await cliquer(p.locator('#save'));
    const fiche = async () => (await a.admin.query('select contenu->>\'phone\' tel, contenu->>\'rib\' rib from socle.dossier_v10 where entreprise = $1 and collection = \'_racine\' and cle = \'company\'', [c.ent])).rows[0];
    await expect.poll(fiche, { timeout: 15_000 }).toEqual({ tel: '71 000 111', rib: '08006000123456789012' });
    expect(refus).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('rien du client ne reste sur l\'ordinateur du support, et sa propre session n\'est pas touchée', async () => {
    const c = await client('Café des Nattes'), acces = await accorder(c, await demander(c)), p = await poste(direction);
    await p.goto(`${a.adresse()}/manifest.webmanifest`);
    await p.evaluate(() => { localStorage.setItem('skanfact.jeton', 'la-sienne'); localStorage.setItem('skanfact.entreprise', 'la-sienne'); });
    await p.goto(`${a.adresse()}/v10/?e=${c.ent}&support=${acces}&modifier=1#/clients`);
    await p.locator('.lec-modifie').waitFor({ timeout: 25_000 });
    await importer(p, ['Bougeoir\tB-1\t12']);
    await expect.poll(async () => (await catalogue(c)).length, { timeout: 15_000 }).toBe(3);
    const garde = () => p.evaluate(async (ent) => {
      const bases = (await indexedDB.databases()).map((x) => x.name), cles = Object.entries(localStorage);
      return { jeton: localStorage.getItem('skanfact.jeton'), entreprise: localStorage.getItem('skanfact.entreprise'), bases, duClient: cles.filter(([k, v]) => `${k} ${v}`.includes(ent) || /Bougeoir|Nattes/.test(v)).map(([k]) => k) };
    }, c.ent);
    expect(await garde()).toEqual({ jeton: 'la-sienne', entreprise: 'la-sienne', bases: [], duClient: [] });
    await cliquer(p.locator('.lec-bandeau').getByRole('button', { name: 'J\'ai fini' }));
    await cliquer(p.locator('.lec-bandeau').getByRole('button', { name: 'Rendre l\'accès' }));
    await p.locator('.lec-ferme').waitFor({ timeout: 15_000 });
    expect(await garde()).toEqual({ jeton: 'la-sienne', entreprise: 'la-sienne', bases: [], duClient: [] });
    expect(await p.evaluate(() => sessionStorage.getItem('skanfact.intervention'))).toBeNull();
    await p.context().close();
  }, 120_000);

  it('« J\'ai fini » demande une fois, rend l\'accès, et le client lit une fois ce qui a été fait', async () => {
    const c = await client('Bijouterie Médenine'), { acces, cl, bande: sienne } = await accorderChezLui(c), p = await entrer(c, acces), bande = p.locator('.lec-bandeau');
    await importer(p, ['Bougeoir\tB-1\t12']);
    const etat = async () => (await a.admin.query('select clos_le is not null rendu from plateforme.acces_support where id = $1', [acces])).rows[0].rendu;
    await cliquer(bande.getByRole('button', { name: 'J\'ai fini' }));
    expect(net(await bande.innerText())).toBe('Rendre l\'accès au dossier de Bijouterie Médenine ? Ce que tu as enregistré reste chez le client. Pour revenir ici, il faudra lui redemander un accès. Rendre l\'accès Rester ici');
    await cliquer(bande.getByRole('button', { name: 'Rester ici' }));
    expect(net(await bande.innerText())).toMatch(/^Tu modifies le dossier/);
    expect(await etat()).toBe(false);
    await cliquer(bande.getByRole('button', { name: 'J\'ai fini' }));
    await cliquer(bande.getByRole('button', { name: 'Rendre l\'accès' }));
    await p.locator('.lec-ferme').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('.lec-ferme').innerText())).toBe('Tu as rendu l\'accès au dossier de Bijouterie Médenine Ce que tu as enregistré est chez le client, noté à ton nom. Pour y revenir, demande-lui un nouvel accès depuis la console. Revenir à la console');
    expect(await etat()).toBe(true);
    expect(await p.locator('#view').evaluate((v) => v.childElementCount)).toBe(0);
    await cl.p.reload();
    await cl.p.locator('.acc-bandeau.acc-fait').waitFor({ timeout: 20_000 });
    expect(net(await sienne.innerText())).toBe('Amira, du support SkanFact, a fini dans ton dossier Un article ajouté. L\'accès est refermé. Voir le détail J\'ai vu');
    await cliquer(sienne.getByRole('button', { name: 'J\'ai vu' }));
    await sienne.waitFor({ state: 'detached', timeout: 10_000 });
    const relu = cl.p.waitForResponse((r) => r.url().endsWith('/acces-support'));
    await cl.p.reload();
    await relu;
    await cl.p.locator('#a-bonjour').waitFor({ timeout: 15_000 });
    expect(await sienne.count()).toBe(0);
    for (const x of [p, cl.p]) await x.context().close();
  }, 120_000);

  it('retiré par le client, le dossier se ferme sur sa raison ; une heure sans rien faire, il se rouvre d\'un clic', async () => {
    const c = await client('Librairie Sfax'), acces = await accorder(c, await demander(c)), p = await entrer(c, acces);
    await a.admin.query('update socle.session set derniere_activite = now() - interval \'2 hours\' where intervention = $1', [acces]);
    await p.evaluate(() => { location.hash = '#/clients'; });
    await p.locator('.lec-ferme').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('.lec-ferme').innerText())).toMatch(/^Ce dossier s'est refermé .*après une heure sans rien faire.*Son accord court encore : tu peux y revenir\. Rouvrir le dossier Revenir à la console$/);
    await cliquer(p.locator('.lec-ferme').getByRole('button', { name: 'Rouvrir le dossier' }));
    await p.locator('.lec-modifie').waitFor({ timeout: 25_000 });
    expect(await p.locator('.lec-ferme').count()).toBe(0);
    expect((await a.api('POST', `/entreprises/${c.ent}/acces-support/${acces}/retirer`, c.jeton)).statut).toBe(200);
    await p.evaluate(() => { location.hash = '#/catalogue'; });
    await p.locator('.lec-ferme').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('.lec-ferme').innerText())).toMatch(/^L'accès à ce dossier est fermé L'entreprise a retiré cet accès\. Ce que tu as enregistré est chez le client, noté à ton nom\..* Revenir à la console$/);
    expect(await p.locator('.lec-ferme').getByRole('button', { name: 'Rouvrir le dossier' }).count()).toBe(0);
    await p.context().close();
  }, 120_000);

  it('le client n\'accorde que la lecture : la console le dit, et le dossier ne s\'ouvre qu\'en lecture', async () => {
    const c = await client('Épicerie Voisine'), acces = await demander(c), cl = await a.ouvrir(c.jeton, c.ent, '#/dashboard'), bande = cl.p.locator('#view > .acc-bandeau');
    await cliquer(bande.getByRole('button', { name: 'Lire seulement, 2 heures' }));
    await expect.poll(async () => net(await bande.innerText()), { timeout: 15_000 }).toMatch(/peut lire ton dossier jusqu'à .*En lecture seulement\./);
    const f = await laFiche(direction, c), bloc = f.locator('.c-sp-acces').first();
    await expect.poll(async () => net(await bloc.innerText()), { timeout: 15_000 }).toMatch(/Accès au dossier Jusqu'(à|au .{1,20} à) \d\d:\d\d .*lecture seulement, au choix du client · aucune page lue/);
    const [l] = await Promise.all([f.context().waitForEvent('page'), cliquer(bloc.getByRole('button', { name: 'Ouvrir en lecture' }))]);
    await l.locator('.lec-bandeau').waitFor({ timeout: 25_000 });
    expect([await l.locator('.lec-modifie').count(), net(await l.locator('.lec-bandeau').innerText()).startsWith('Lecture pour le support')]).toEqual([0, true]);
    // L'adresse retouchée à la main n'ouvre pas davantage : elle dit quoi faire.
    const p = await poste(direction);
    await p.goto(`${a.adresse()}/v10/?e=${c.ent}&support=${acces}&modifier=1#/dashboard`);
    await p.locator('.lec-ferme').waitFor({ timeout: 25_000 });
    expect(net(await p.locator('.lec-ferme').innerText())).toContain('L\'entreprise n\'a accordé que la lecture : ouvre son dossier en lecture.');
    for (const x of [f, p, cl.p]) await x.context().close();
  }, 120_000);

  it('le fichier du support ne s\'est pas chargé : l\'application du client s\'ouvre et travaille quand même', async () => {
    const c = await client('Savonnerie Kef');
    const cl = await a.ouvrir(c.jeton, c.ent, '#/catalogue', { serviceWorkers: 'block', avant: (p: Page) => p.route(/\/plateforme\/acces\.js/, (r) => r.abort()) });
    await cl.p.locator('#list-wrap tfoot').waitFor({ timeout: 25_000 });
    expect(await cl.p.evaluate(() => typeof (window as unknown as { SkanAcces?: unknown }).SkanAcces)).toBe('undefined');
    await importer(cl.p, ['Savon noir\tS-1\t9']);
    await expect.poll(async () => (await catalogue(c)).map((x) => x.nom), { timeout: 15_000 }).toEqual(['Lanterne', 'Plateau', 'Savon noir']);
    await cl.aller('#/parametres');
    await cl.p.locator('#view').getByText('Réglages').first().waitFor({ timeout: 15_000 });
    expect(cl.erreurs).toEqual([]);
    await cl.cx.close();
  }, 90_000);
});
