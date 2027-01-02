// (01/01/2027 ; docs/hors-ligne.md, H20) Le réseau est là et ne donne plus rien : une antenne saturée, un tunnel. Mesuré avant : l'application rouverte attendait
// devant un écran vide, et ce qu'on venait d'enregistrer n'était gardé nulle part. Ce qui est tenu, à l'écran ET au serveur :
//   - ce qu'on enregistre se garde sur l'appareil au bout de quelques secondes, se dit, et part une seule fois au retour, même si la réponse s'est perdue ;
//   - l'application se rouvre sur ce que l'appareil garde, et prend d'elle-même, au retour, ce que les autres ont fait depuis : rien à recharger ;
//   - la page dit la même chose que sa puce « Hors ligne », et s'aperçoit toute seule que le réseau repasse ;
//   - une connexion lente qui avance n'est pas un silence ; au Cabinet, ce que l'appareil n'a jamais lu attend encore ;
//   - une page ou un geste dont l'écran n'est pas sur l'appareil le dit, au lieu d'attendre sans fin.
import type { Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { type ReseauFige, reseauFige } from '../reseau-fige.ts';
import { atelier, enc, jourDe, net } from './atelier-ventes.ts';

// Comme en production : la caisse n'est pas encore ouverte.
process.env.SKANFACT_A_VENIR = 'caisse';
type Objet = Record<string, unknown>;
type Fenetre = {
  __data: Record<string, (Objet & { id: string; name?: string })[]>; __enregistrerMaintenant: () => Promise<unknown>; __relireQuestions: () => Promise<unknown>; temoin?: string;
  SkanPoste: { etat: () => { hors: boolean; attente: number; texte: string }; lireAttente: (id: string) => Promise<unknown>; lireCopie: (id: string) => Promise<unknown> };
};
const a = atelier('silence');

describe('un réseau qui ne répond plus (01/01/2027)', () => {
  let relais: ReseauFige | null = null;
  afterEach(async () => { await relais?.fermer(); relais = null; });

  const TELEPHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
  // Une entreprise, et l'appareil de la personne (« mon ordinateur » : il garde), derrière un réseau qu'on fige.
  const monter = async (nom: string, objets: [string, Objet][] = [], appareil: object = {}) => {
    const r = relais = await reseauFige(a.adresse());
    const qui = await a.personne(nom);
    const e = await a.entreprise(qui.jeton, { objets: [['clients', { id: 'c1', name: 'Boulangerie du Lac', phone: '71 000 001' }], ...objets] });
    const premiere = await a.visiteur(appareil), cx = premiere.context(), erreurs: string[] = [];
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) { localStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', '{"proposer":false}'); } }, qui.jeton);
    await cx.addInitScript((ent) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.essai_tel_quel', ent); }, e.ent);
    cx.on('page', (p) => p.on('pageerror', (x) => erreurs.push(x.message)));
    await premiere.close();
    const ecrire = async (changement: Objet) => expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, qui.jeton, { changements: [changement] })).statut).toBe(200);
    const auServeur = async (name: string) => (await e.lire()).filter((o) => o.collection === 'clients' && (o.contenu as Objet).name === name).length;
    // `entree` : par l'application installée. La première ouverture laisse à l'appareil ses écrans et une copie du dossier.
    const ouvrir = async (hash: string, entree = false) => {
      const p = await cx.newPage();
      await p.goto(entree ? `${r.adresse}/` : `${r.adresse}/v10/?e=${e.ent}${hash}`, { waitUntil: 'commit' });
      await p.waitForURL(/\/v10\/\?e=/, { timeout: 30_000, waitUntil: 'commit' });
      await p.locator('#view h1, #view .ed-tete').first().waitFor({ timeout: 30_000 });
      return p;
    };
    const gardee = (p: Page) => expect.poll(() => p.evaluate(async (ent) => {
      const k = await caches.open('skanfact-ecrans-2');
      return !!navigator.serviceWorker.controller && !!(await k.match('/')) && !!(await k.match('/v10/')) && !!(await (window as unknown as Fenetre).SkanPoste.lireCopie(ent));
    }, e.ent), { timeout: 20_000 }).toBe(true);
    const attend = (p: Page) => p.evaluate(async (ent) => !!(await (window as unknown as Fenetre).SkanPoste.lireAttente(ent)), e.ent);
    return { r, ent: e.ent, jeton: qui.jeton, cx, erreurs, objet: e.objet, ecrire, auServeur, ouvrir, gardee, attend };
  };
  // Hors ligne, et combien de changements attendent.
  const etatDuPoste = (p: Page) => p.evaluate(() => { const e = (window as unknown as Fenetre).SkanPoste.etat(); return [e.hors, e.attente]; });
  const puce = async (p: Page) => net(await p.locator('[data-puce="hors"]:visible').first().innerText().catch(() => ''));
  const bandeau = async (p: Page) => net(await p.locator('#poste-bandeau:not([hidden])').innerText({ timeout: 500 }).catch(() => ''));
  const nouveauClient = async (p: Page, nom: string) => {
    await p.locator('#view').getByRole('button', { name: 'Nouveau client', exact: true }).click();
    const f = p.locator('#modal-root .modal').last();
    await f.locator('input[name=name]').fill(nom);
    await f.locator('#ok').click();
    await f.waitFor({ state: 'detached' });
  };

  it('un client enregistré se garde sur l\'appareil, se dit hors ligne, et part une seule fois au retour', async () => {
    const m = await monter('silence-garde', [], TELEPHONE);
    const p = await m.ouvrir('#/clients');
    await m.gardee(p);
    m.r.figer();
    await nouveauClient(p, 'Épicerie de la Gare');
    // D'abord gardé, sans rien en dire : la réponse peut encore venir.
    await expect.poll(() => m.attend(p), { timeout: 9_000 }).toBe(true);
    expect(await etatDuPoste(p)).toEqual([false, 0]);
    // Puis dit : la puce compte ce qui attend.
    await expect.poll(() => puce(p), { timeout: 15_000 }).toBe('Hors ligne · 1');
    m.r.relacher();
    await expect.poll(() => bandeau(p), { timeout: 20_000 }).toBe('Le réseau est revenu : ton changement fait hors ligne est enregistré.');
    expect(await m.auServeur('Épicerie de la Gare')).toBe(1);
    expect([await m.attend(p), await puce(p)]).toEqual([false, '']);
    expect(await p.evaluate(() => ((window as unknown as Fenetre).__data.conflictArchive || []).length)).toBe(0);
    // Il n'y a rien à faire : le bandeau s'en va tout seul.
    await expect.poll(() => bandeau(p), { timeout: 12_000 }).toBe('');
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it('la réponse perdue en route ne crée pas le client deux fois', async () => {
    const m = await monter('silence-perdue');
    const p = await m.ouvrir('#/clients');
    await m.gardee(p);
    m.r.figer('retour');
    await nouveauClient(p, 'Café du Port');
    await expect.poll(() => m.auServeur('Café du Port')).toBe(1);   // le serveur l'a, la page ne le sait pas
    await expect.poll(() => etatDuPoste(p), { timeout: 20_000 }).toEqual([true, 1]);
    m.r.perdre();
    m.r.relacher();
    await expect.poll(() => bandeau(p), { timeout: 20_000 }).toBe('Le réseau est revenu : ton changement fait hors ligne est enregistré.');
    expect(await m.auServeur('Café du Port')).toBe(1);
    expect(await p.evaluate(() => { const d = (window as unknown as Fenetre).__data; return [(d.clients || []).filter((x) => x.name === 'Café du Port').length, (d.conflictArchive || []).length]; })).toEqual([1, 0]);
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it.each([['rien n\'était arrivé', 'tout', 0], ['le serveur l\'avait déjà', 'retour', 1]] as const)('l\'application fermée avant la réponse ne perd rien, et n\'en fait pas une histoire (%s)', async (_, sens, recus) => {
    const m = await monter(`silence-fermee-${sens}`, [], TELEPHONE);
    const p = await m.ouvrir('#/clients');
    await m.gardee(p);
    m.r.figer(sens);
    await nouveauClient(p, 'Pâtisserie Nour');
    // On passe à une autre application : ce qui est en route se garde tout de suite, sans attendre trois secondes.
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    await expect.poll(() => m.attend(p), { timeout: 2_500 }).toBe(true);
    await p.close();
    // Coupé net, et le temps d'y renoncer : ce qu'une connexion coupée n'a pas rendu, le navigateur le redemande de lui-même, page fermée ou non.
    m.r.couper();
    await new Promise((ok) => setTimeout(ok, 500));
    m.r.relacher();
    expect(await m.auServeur('Pâtisserie Nour')).toBe(recus);
    const q = await m.ouvrir('#/clients');
    await expect.poll(async () => net(await q.locator('#view').innerText())).toContain('Pâtisserie Nour');
    await expect.poll(() => m.auServeur('Pâtisserie Nour'), { timeout: 15_000 }).toBe(1);
    await expect.poll(() => m.attend(q), { timeout: 10_000 }).toBe(false);
    await q.waitForTimeout(500);
    expect([await bandeau(q), await m.auServeur('Pâtisserie Nour'), await q.evaluate(() => ((window as unknown as Fenetre).__data.conflictArchive || []).length)]).toEqual(['', 1, 0]);
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it('l\'application se rouvre sur ce que l\'appareil garde, et prend toute seule au retour ce que l\'autre a fait', async () => {
    const m = await monter('silence-rouverte');
    const avant = await m.ouvrir('#/clients');
    await m.gardee(avant);
    await avant.close();
    // Le silence constaté une fois ne se paie pas à chaque étape : l'entrée, prévenue par sa propre page, laisse trois secondes au réseau au lieu de huit, et
    // l'entreprise deux. Compté dans les pages : la machine de l'essai peut être lente.
    await m.cx.addInitScript(() => {
      const noter = (k: string) => { if (!sessionStorage.getItem(k)) sessionStorage.setItem(k, String(performance.now() - (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).responseStart)); };
      if (location.pathname === '/') window.addEventListener('pagehide', () => { noter('essai.entree'); });
      window.addEventListener('skanposte', (e) => { if ((e as CustomEvent).detail.hors) noter('essai.entreprise'); });
    });
    m.r.figer();
    const p = await m.ouvrir('', true);
    const [entree, entreprise] = await p.evaluate(() => ['essai.entree', 'essai.entreprise'].map((k) => Number(sessionStorage.getItem(k))));
    expect(entree).toBeGreaterThan(2_900); expect(entree).toBeLessThan(6_500);
    expect(entreprise).toBeGreaterThan(1_900); expect(entreprise).toBeLessThan(5_500);
    await expect.poll(async () => (await p.evaluate(() => (window as unknown as Fenetre).SkanPoste.etat().texte))).toMatch(/^Hors ligne depuis \d\d:\d\d\. Tu consultes la copie de ce poste/);
    // Ce qui n'est pas encore ouvert le reste : la page qui le disait n'a pas pu se relire.
    await p.evaluate(() => { location.hash = '#/caisse'; });
    await expect.poll(async () => net(await p.locator('#view').innerText())).toMatch(/à venir|bientôt/i);
    await p.evaluate(() => { location.hash = '#/clients'; (window as unknown as Fenetre).temoin = 'même page'; });
    await expect.poll(async () => net(await p.locator('#view').innerText())).toContain('Boulangerie du Lac');
    // Un changement d'ici, et un client créé ailleurs.
    await p.evaluate(async () => { const w = window as unknown as Fenetre, c = w.__data.clients?.find((x) => x.id === 'c1'); if (c) c.phone = '22 333 444'; await w.__enregistrerMaintenant(); });
    await expect.poll(() => etatDuPoste(p), { timeout: 20_000 }).toEqual([true, 1]);
    await m.ecrire({ collection: 'clients', cle: 'c7', rang: 7, revision: null, contenu: enc({ id: 'c7', name: 'Menuiserie Zarrouk' }) });
    m.r.relacher();
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 25_000 }).toContain('Menuiserie Zarrouk');
    await expect.poll(async () => ((await m.objet('clients', 'c1'))?.contenu as Objet | undefined)?.phone).toBe('22 333 444');
    expect(await p.locator('#poste-recharger').count()).toBe(0);
    expect(await p.evaluate(() => (window as unknown as Fenetre).temoin)).toBe('même page');
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it('une connexion lente qui avance n\'est pas un silence : la page attend le dossier du jour', async () => {
    const m = await monter('silence-lente');
    const avant = await m.ouvrir('#/clients');
    await m.gardee(avant);
    await avant.close();
    // Ce que les autres ont fait pèse lourd, et ne se comprime pas : plus de huit secondes à ce débit.
    const bruit = () => Array.from({ length: 60 }, () => Math.random().toString(36).slice(2)).join('');
    for (let i = 0; i < 2; i++) {
      const changements = Array.from({ length: 300 }, (_, j) => ({ collection: 'clients', cle: `l${i}-${j}`, rang: 100 + i * 300 + j, revision: null, contenu: { id: `l${i}-${j}`, name: `Client lent ${i}-${j}`, notes: bruit() } }));
      expect((await a.api('POST', `/entreprises/${m.ent}/dossier-v10`, m.jeton, { changements })).statut).toBe(200);
    }
    const coupures: string[] = [];
    await m.cx.exposeFunction('noterCoupure', (x: string) => { coupures.push(x); });
    await m.cx.addInitScript(() => { window.addEventListener('skanposte', (e) => { const d = (e as CustomEvent).detail; if (d.hors) void (window as unknown as { noterCoupure: (x: string) => void }).noterCoupure(d.texte); }); });
    m.r.ralentir(32_000);
    const debut = Date.now(), p = await m.ouvrir('#/clients');
    expect(Date.now() - debut).toBeGreaterThan(8_300);   // au-delà de la patience (huit secondes) : c'est bien la lenteur qui se joue
    await expect.poll(() => p.evaluate(() => (window as unknown as Fenetre).__data.clients?.filter((x) => String(x.name).startsWith('Client lent')).length)).toBe(600);
    expect(coupures).toEqual([]);
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it('la page dit la même chose que la puce : une facture gardée ici n\'est pas « enregistrée », et ne s\'émet pas dans le vide', async () => {
    const m = await monter('silence-facture', [['documents', { id: 'f1', type: 'facture', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c1', subject: 'Portail', lines: [{ label: 'Pose', qty: 1, unitPrice: 100, vatRate: 19 }], payments: [] }]]);
    const p = await m.ouvrir('#/doc/f1');
    await m.gardee(p);
    const etat = async () => net(await p.locator('#ed-enreg-t').innerText().catch(() => ''));
    const phrase = async () => net(await p.locator('#ed-phrase-geste').innerText().catch(() => ''));
    const partis: string[] = [];
    p.on('request', (r) => { if (/\/emettre$/.test(r.url())) partis.push(r.url()); });
    m.r.figer();
    await p.locator('input[name=subject]').fill('Portail du dépôt');
    await expect.poll(etat, { timeout: 25_000 }).toBe('gardé sur cet appareil');
    await expect.poll(phrase).toBe('Pas de réseau : l\'émission attend la connexion.');
    await p.locator('#issue').click();
    await expect.poll(async () => net(await p.locator('body').innerText()), { timeout: 10_000 }).toContain('Pas de réseau : une facture prend son numéro auprès du serveur.');
    expect(partis).toEqual([]);
    m.r.relacher();
    await expect.poll(phrase, { timeout: 20_000 }).toMatch(/^SkanFact donne le numéro/);
    await expect.poll(etat).toMatch(/^enregistré/);
    await expect.poll(async () => ((await m.objet('documents', 'f1'))?.contenu as Objet | undefined)?.subject).toBe('Portail du dépôt');
    await p.locator('#issue').click();
    await p.locator('#modal-root .modal').getByRole('button', { name: /^Émettre/ }).click();
    await expect.poll(async () => ((await m.objet('documents', 'f1'))?.contenu as Objet | undefined)?.number, { timeout: 20_000 }).toMatch(/^FAC-/);
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it('un serveur qui ne répond pas un moment : la liste des fournisseurs le dit, puis s\'en remet toute seule, recherche comprise', async () => {
    const m = await monter('silence-fournisseurs', [['suppliers', { id: 's1', name: 'Papeterie Centrale' }], ...Array.from({ length: 40 }, (_, i): [string, Objet] => ['suppliers', { id: `q${i}`, name: `Quincaillerie ${String(i).padStart(2, '0')}` }])]);
    const p = await m.ouvrir('#/fournisseurs');
    await m.gardee(p);
    // Coupé au relais, pas par `p.route` : une interception posée sur une page déjà ouverte ne prend que quelques millisecondes après, et la demande partie
    // aussitôt arrivait au serveur (une fois sur trente avec le navigateur de GitHub, 02/01/2027).
    m.r.couper();
    await p.evaluate(() => { void (window as unknown as Fenetre).__relireQuestions(); });
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 25_000 }).toContain('Pas de réseau : la liste est celle que ce poste a gardée');
    const cherche = p.locator('#view input[type=search]').first();
    await cherche.fill('Quinc');
    await expect.poll(async () => net(await p.locator('#view').innerText())).not.toContain('Papeterie');
    await cherche.evaluate((x) => { (x as HTMLInputElement).setSelectionRange(2, 2); });   // le curseur, revenu corriger une lettre
    // La ligne qu'on lit, au milieu de la liste : le bandeau qui s'en va au-dessus d'elle ne la fait pas bouger.
    const ligne = () => p.evaluate(() => Math.round(document.querySelector('#view tr[data-sid="q20"]')?.getBoundingClientRect().top ?? -1));
    await p.evaluate(() => { (document.querySelector('#view') as HTMLElement).scrollTop = 500; });
    await p.waitForTimeout(300);
    const lue = await ligne();
    expect(lue).toBeGreaterThan(0);
    m.r.relacher();
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 16_000 }).not.toContain('Pas de réseau');
    await p.waitForTimeout(300);
    expect([await etatDuPoste(p), await cherche.inputValue(), await p.evaluate(() => { const x = document.activeElement as HTMLInputElement | null; return x?.matches('#view input[type=search]') ? x.selectionStart : null; })]).toEqual([[false, 0], 'Quinc', 2]);
    expect(Math.abs(await ligne() - lue)).toBeLessThan(3);
    expect(m.erreurs).toEqual([]);
  }, 90_000);

  it('une page et un geste dont l\'écran n\'est pas sur l\'appareil le disent, au lieu d\'attendre sans fin ; le réseau revenu, la page s\'ouvre seule', async () => {
    const m = await monter('silence-ecrans', [['suppliers', { id: 's1', name: 'Papeterie Centrale' }]], TELEPHONE);
    const p = await m.ouvrir('#/achat/new/s1');
    await m.gardee(p);
    const importer = p.locator('#b-importer-lignes');
    await importer.waitFor({ state: 'attached' });
    m.r.figer();
    // Le geste : sa phrase, au lieu de rien du tout.
    await importer.evaluate((b) => { (b as HTMLElement).click(); });
    await expect.poll(async () => net(await p.locator('#toast').innerText()), { timeout: 20_000 }).toBe('Le réseau manque, et l\'import des lignes n\'est pas encore sur ce poste : réessaie dès qu\'il revient.');
    expect((await etatDuPoste(p))[0]).toBe(true);
    // La page, avec sa feuille de style : elle restait sur « Un instant… ».
    await p.evaluate(() => { location.hash = '#/garanties'; });
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 20_000 }).toContain('Les garanties ne sont pas encore sur ce poste, et le réseau manque : elles s\'ouvrent dès qu\'il revient.');
    m.r.relacher();
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 20_000 }).toContain('Aucun article suivi par numéro de série');
    await expect.poll(() => etatDuPoste(p), { timeout: 20_000 }).toEqual([false, 0]);
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it('au Cabinet, un livre déjà lu s\'ouvre sur ce que l\'appareil garde ; une page jamais lue attend, et s\'ouvre quand le réseau repasse', async () => {
    const r = relais = await reseauFige(a.adresse());
    const leila = await a.personne('silence-leila'), client = await a.personne('silence-client');
    const cab = (await a.api('POST', '/cabinets', leila.jeton, { nom: 'Cabinet Ennour' })).corps, cabinet = String(cab.id);
    const ent = String((await a.api('POST', '/entreprises', client.jeton, { raisonSociale: 'Droguerie du Port' })).corps.id);
    await a.api('GET', `/entreprises/${ent}/dossier-v10`, client.jeton);
    const mandat = String((await a.api('POST', `/entreprises/${ent}/mandat`, client.jeton, { codeCabinet: String(cab.code) })).corps.mandat);
    await a.api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, leila.jeton);
    const annee = jourDe(0).slice(0, 4);
    const posees = [['accounts', { id: 'k-banque', name: 'BIAT', kind: 'banque', opening: 0, openingDate: jourDe(0), isDefault: true }],
      ['movements', { id: 'm1', date: jourDe(0), kind: 'banque', amount: 7.125, accountId: 'k-banque', method: 'virement', label: 'Frais de tenue de compte' }]] as [string, Objet][];
    expect((await a.api('POST', `/entreprises/${ent}/dossier-v10`, client.jeton, { changements: posees.map(([collection, x]) => ({ collection, cle: x.id, rang: 0, revision: null, contenu: enc(x) })) })).statut).toBe(200);
    const p = await a.visiteur(), erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) { localStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', '{"proposer":false}'); } }, leila.jeton);
    await p.goto(`${r.adresse}/v10/cabinet/?c=${cabinet}#/dossiers`);
    await expect.poll(() => p.evaluate((c) => localStorage.getItem(`skanfact.emportes.${c}`), cabinet), { timeout: 40_000 }).not.toBe(null);
    r.figer();
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/comptabilite/journal/${annee}`);
    await expect.poll(async () => net(await p.locator('#c-livres').innerText().catch(() => '')), { timeout: 30_000 }).toMatch(/1 écriture de l'exercice attend au brouillard/);
    expect(await bandeau(p)).toMatch(/^Hors ligne depuis \d\d:\d\d\. Tu consultes la copie de ce poste/);
    // Une écriture saisie se garde au brouillard de l'appareil, avec l'identifiant qu'il lui a choisi : elle partira une fois.
    const saisie = await p.evaluate(async ([e, y, jour]) => {
      const ligne = (compte: string, debit: number, credit: number) => ({ compte, libelle: 'Achat de papier', debit, credit });
      const x = await (window as unknown as { cabinet: { saisir: (e: string, y: string, ec: unknown) => Promise<{ attente?: boolean }> } }).cabinet.saisir(e, y, { date: jour, journal: 'AC', piece: 'F-77', libelle: 'Achat de papier', lignes: [ligne('601', 50, 0), ligne('401', 0, 50)] });
      return x.attente === true;
    }, [ent, annee, jourDe(0)] as const);
    expect(saisie).toBe(true);
    // Une page que l'appareil n'a jamais lue ne se dit pas perdue : elle attend.
    await p.evaluate((h) => { location.hash = h; }, `#/messages/${ent}`);
    await p.waitForTimeout(9_000);
    expect(net(await p.locator('#view').innerText())).not.toMatch(/pas encore lu/);
    expect(net(await p.locator('#msg-racine').innerText())).toBe('Ouverture de la conversation…');
    r.relacher();
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 20_000 }).toContain('Aucun échange encore avec ce client');
    await expect.poll(() => bandeau(p), { timeout: 20_000 }).toMatch(/^Le réseau est revenu : ton écriture faite hors ligne est au brouillard\./);
    const livre = (await a.api('GET', `/entreprises/${ent}/compta/ecritures?annee=${annee}`, leila.jeton)).corps as { ecritures: { libelle: string }[] };
    expect(livre.ecritures.filter((x) => x.libelle === 'Achat de papier').length).toBe(1);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
