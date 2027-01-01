// (01/01/2027 ; docs/hors-ligne.md, H19) Deux personnes sur la même entreprise : ce que l'une enregistre arrive dans la page de l'autre sans bouton à
// presser. Avant, un bandeau demandait de recharger, et les listes dataient de l'ouverture. Ce qui est tenu, à l'écran ET au serveur :
//   - une page au repos se met à jour d'elle-même, à la même place ; un changement de page part toujours de ce que l'autre vient d'enregistrer ;
//   - rien ne bouge sous la main : ni pendant qu'on tape ou qu'on coche, ni dans une fenêtre ou un menu, ni tant que la souris bouge ;
//   - une pièce ouverte ne se redessine que si c'est elle qui a changé ;
//   - ce que les deux postes ont changé se réunit tout de suite ;
//   - ce qui vient d'arriver ne repart pas au serveur avec l'enregistrement suivant ;
//   - rien n'entre tant qu'un changement d'ici attend encore d'être envoyé : la page rouverte effaçait sinon ce que l'autre venait de créer.
import type { BrowserContext, Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, enc, jourDe, net } from './atelier-ventes.ts';

type Objet = Record<string, unknown>;
type Dossier = Record<string, (Objet & { id: string })[]>;
type Fenetre = { __data: Dossier; __enregistrerMaintenant: () => Promise<unknown>; __relireQuestions: () => Promise<unknown> };
const a = atelier('arrive');

describe('ce que l\'autre poste enregistre arrive tout seul (01/01/2027)', () => {
  const clients = Array.from({ length: 45 }, (_, i) => ['clients', { id: `c${i + 1}`, name: `Client ${String(i + 1).padStart(2, '0')}`, phone: `71 000 0${String(i + 1).padStart(2, '0')}`, city: 'Tunis' }] as [string, Objet]);
  const devis = (id: string, sujet: string, plus: Objet = {}): [string, Objet] => ['documents', { id, type: 'devis', status: 'brouillon', number: `DEV-${id}`, date: jourDe(0), clientId: 'c1', subject: sujet,
    lines: [{ label: 'Pose', qty: 1, unitPrice: 100, vatRate: 19 }], payments: [], ...plus }];
  const monter = async (nom: string, plus: [string, Objet][] = []) => {
    const qui = await a.personne(nom);
    const e = await a.entreprise(qui.jeton, { objets: [...clients, devis('q1', 'Portail'), devis('q2', 'Terrasse'), ['catalog', { id: 'k1', label: 'Lanterne', unitPrice: 20, vatRate: 19, tracked: true }], ...plus] });
    // L'autre poste : la même personne dans une autre session, qui écrit au serveur pendant que la page reste ouverte.
    const ecrire = async (changement: Objet) => expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, qui.jeton, { changements: [changement] })).statut).toBe(200);
    const ajouter = ([collection, contenu]: [string, Objet], rang = 900) => ecrire({ collection, cle: contenu.id, rang, revision: null, contenu: enc(contenu) });
    const retirer = async (collection: string, cle: string) => ecrire({ collection, cle, rang: null, revision: (await e.objet(collection, cle))?.revision, contenu: null });
    const lire = async (collection: string, cle: string) => (await e.objet(collection, cle))?.contenu as Objet | undefined;
    // `garde` : sur « mon ordinateur », la session et une copie du dossier restent sur l'appareil.
    const ouvrir = async (adresse: string, garde = false) => {
      const x = await a.ouvrir(qui.jeton, e.ent, adresse, { serviceWorkers: 'block', avant: async (p) => { if (garde) await p.addInitScript((j) => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.jeton', j); }, qui.jeton); } });
      await x.p.evaluate(async () => { await (window as unknown as Fenetre).__enregistrerMaintenant(); });   // ce que la page enregistre d'elle-même à l'ouverture
      return x;
    };
    return { ent: e.ent, objet: e.objet, changer: e.changer, ecrire, ajouter, retirer, lire, ouvrir };
  };
  // La relecture de toutes les deux minutes, faite maintenant : vrai quand elle a trouvé du nouveau.
  const relire = (p: Page) => p.evaluate(() => new Promise<boolean>((ok) => {
    window.addEventListener('skanfact-ailleurs', () => ok(true), { once: true }); setTimeout(() => ok(false), 10_000);
    void (window as unknown as Fenetre).__relireQuestions();
  }));
  const vue = async (p: Page) => net(await p.locator('#view').innerText());
  // La première ligne qu'on lit, et où elle est.
  const lue = (p: Page) => p.evaluate(() => {
    const haut = Math.max(0, document.querySelector('#view')?.getBoundingClientRect().top ?? 0), x = [...document.querySelectorAll<HTMLElement>('#view tbody tr')].find((y) => y.getBoundingClientRect().top >= haut);
    return { ligne: x?.dataset.cid, place: Math.round(x?.getBoundingClientRect().top ?? -1) };
  });
  const montre = (p: Page, texte: string) => expect.poll(() => vue(p), { timeout: 12_000 }).toContain(texte);

  it('une liste au repos montre ce que l\'autre vient de faire, sans bouton, et reste à sa place', async () => {
    const m = await monter('arrive-liste');
    const { cx, p, erreurs } = await m.ouvrir('#/clients');
    await p.locator('#view').evaluate((v) => { v.scrollTop = 500; });
    await expect.poll(async () => { const x = await lue(p); await p.waitForTimeout(400); return (await lue(p)).place === x.place; }).toBe(true);   // la page a fini de se poser
    const avant = await lue(p);
    expect(['c1', 'c2', undefined]).not.toContain(avant.ligne);
    // Ce qu'un geste en route tient en main (un e-mail qui part, un « Annuler ») reste l'objet du dossier.
    await p.evaluate(() => { const w = window as unknown as Fenetre & { tenu: unknown }; w.tenu = w.__data.clients?.find((x) => x.id === 'c3'); });
    await m.changer('clients', 'c3', { city: 'Bizerte' });
    await m.ajouter(['clients', { id: 'bref', name: 'Client bref' }], 950);
    await m.retirer('clients', 'bref');   // né et supprimé là-bas entre deux lectures
    await m.ajouter(['clients', { id: 'neuf', name: 'Client 01 bis', city: 'Nabeul' }], 1);
    expect(await relire(p)).toBe(true);
    await montre(p, 'Client 01 bis');
    expect(await vue(p)).toContain('Bizerte');
    await expect.poll(async () => { const x = await lue(p); return [x.ligne, Math.abs(x.place - avant.place) <= 1]; }).toEqual([avant.ligne, true]);   // le client arrivé au-dessus ne pousse pas la ligne qu'on lit
    expect(await p.evaluate(() => { const w = window as unknown as Fenetre & { tenu: Objet }, l = w.__data.clients ?? []; return [l.some((x) => x === w.tenu), w.tenu.city, l.some((x) => x.id === 'c45')]; })).toEqual([true, 'Bizerte', true]);
    // Ce qui vient d'arriver ne repart pas : l'enregistrement suivant n'envoie que ce que ce poste a changé.
    const partis: string[] = [];
    p.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/dossier-v10')) partis.push(...(r.postDataJSON() as { changements: { collection: string; cle: string; contenu: unknown }[] }).changements.filter((c) => c.contenu !== null).map((c) => `${c.collection}/${c.cle}`)); });
    await p.evaluate(async () => { const w = window as unknown as Fenetre, c = w.__data.clients?.find((x) => x.id === 'c5'); if (c) c.phone = '22 333 444'; await w.__enregistrerMaintenant(); });
    await expect.poll(async () => (await m.lire('clients', 'c5'))?.phone).toBe('22 333 444');
    expect(partis).toEqual(['clients/c5']);
    // Supprimé là-bas : parti d'ici.
    await m.retirer('clients', 'neuf');
    expect(await relire(p)).toBe(true);
    await expect.poll(() => vue(p), { timeout: 12_000 }).not.toContain('Client 01 bis');
    expect(await p.evaluate(() => (window as unknown as Fenetre).__data.clients?.some((c) => c.id === 'neuf'))).toBe(false);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('changer de page suffit : la page qui s\'ouvre a déjà tout', async () => {
    const m = await monter('arrive-page');
    const { cx, p, erreurs } = await m.ouvrir('#/catalogue');
    const envois: string[] = [];
    p.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/dossier-v10')) envois.push(r.postData() ?? ''); });
    const ville = () => p.evaluate(() => (window as unknown as { __data: { company: { city: string } } }).__data.company.city);
    // Un poste plus ancien, qui ne connaît pas encore un réglage : ici, il a sa valeur de départ, et personne ne l'a changé.
    const fiche = await m.objet('_racine', 'company'), ancienne = { ...(fiche?.contenu as Objet), city: 'Monastir' } as Objet;
    delete ancienne.poseCachet;
    await m.ecrire({ collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision, contenu: ancienne });
    expect(await relire(p)).toBe(true);
    await expect.poll(ville, { timeout: 12_000 }).toBe('Monastir');
    expect(await p.evaluate(() => (window as unknown as { __data: { company: { poseCachet: string } } }).__data.company.poseCachet)).toBe('dessus');
    await m.ajouter(devis('q3', 'Véranda de la gare'));
    await m.changer('_racine', 'company', { city: 'Sousse' });
    expect(await relire(p)).toBe(true);
    // Moins d'une demi-seconde après la relecture : sans attendre que plus rien ne bouge.
    const lu = await p.evaluate(async () => { location.hash = '#/devis'; await new Promise((ok) => { setTimeout(ok, 450); }); return document.querySelector<HTMLElement>('#view')?.innerText ?? ''; });
    expect(net(lu)).toContain('Véranda de la gare');
    expect(await ville()).toBe('Sousse');
    expect(envois).toEqual([]);   // rien à réunir : la page n'a rien renvoyé
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('rien ne bouge pendant qu\'on coche, dans un menu, dans une fenêtre, ou tant que la souris bouge ; la page se met à jour après', async () => {
    const m = await monter('arrive-calme');
    const { cx, p, erreurs } = await m.ouvrir('#/devis');
    const tient = async (texte: string) => { await p.waitForTimeout(3_400); expect(await vue(p)).not.toContain(texte); };
    const ligne = p.locator('#view tr[data-id=q1]');
    // Une case cochée.
    await ligne.locator('input[type=checkbox]').check();
    await m.ajouter(devis('q3', 'Pergola'));
    expect(await relire(p)).toBe(true);
    await tient('Pergola');
    await ligne.locator('input[type=checkbox]').uncheck();
    await ligne.locator('input[type=checkbox]').focus();   // le clavier resté sur la case, décochée, ne retient rien
    await montre(p, 'Pergola');
    // Un menu ouvert.
    await ligne.locator('[data-rowmenu]').click();
    await p.locator('.row-menu').waitFor();
    await m.ajouter(devis('q4', 'Escalier'));
    expect(await relire(p)).toBe(true);
    await tient('Escalier');
    expect(await p.locator('.row-menu').isVisible()).toBe(true);
    await p.keyboard.press('Escape');
    await montre(p, 'Escalier');
    // Un texte surligné, pour le copier ; puis une ligne choisie au clavier.
    await p.evaluate(() => { const t = document.querySelector('#view h1'); if (t) getSelection()?.selectAllChildren(t); });
    await m.ajouter(devis('q6', 'Auvent'));
    expect(await relire(p)).toBe(true);
    await tient('Auvent');
    await p.evaluate(() => { getSelection()?.removeAllRanges(); });
    await montre(p, 'Auvent');
    await p.keyboard.press('ArrowDown');
    await p.locator('#view tr.kb').waitFor();
    await m.ajouter(devis('q7', 'Cloison'));
    expect(await relire(p)).toBe(true);
    await tient('Cloison');
    await p.evaluate(() => { document.querySelector('#view tr.kb')?.classList.remove('kb'); });
    await montre(p, 'Cloison');
    // La souris qui bouge : on vise quelque chose, rien ne se déplace dessous.
    await m.ajouter(devis('q5', 'Garage'));
    expect(await relire(p)).toBe(true);
    for (let i = 0; i < 14; i++) { await p.mouse.move(500 + 10 * i, 400); await p.waitForTimeout(250); }
    expect(await vue(p)).not.toContain('Garage');
    await montre(p, 'Garage');
    // Une fenêtre ouverte.
    await p.evaluate(() => { location.hash = '#/client/c2'; });
    await p.locator('#view [data-modifier]').first().click();
    await p.locator('#cf input[name=phone]').waitFor();
    await m.changer('clients', 'c2', { phone: '98 765 432' });
    expect(await relire(p)).toBe(true);
    await p.mouse.move(2, 2);
    await tient('98 765 432');
    await p.keyboard.press('Escape');
    await montre(p, '98 765 432');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('la caisse ne se redessine pas sous la vente ; la page suivante a tout', async () => {
    const m = await monter('arrive-caisse', [['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: jourDe(-60) }]]);
    const { cx, p, erreurs } = await m.ouvrir('#/caisse');
    await p.locator('#cs-ouvrir').waitFor({ timeout: 20_000 });
    await p.evaluate(() => { const t = document.querySelector<HTMLElement>('#view > *'); if (t) t.dataset.temoin = 'oui'; });
    await m.ajouter(['suppliers', { id: 'f1', name: 'Papeterie Centrale' }], 0);
    expect(await relire(p)).toBe(true);
    await p.waitForTimeout(3_400);
    expect(await p.locator('#view > [data-temoin]').count()).toBe(1);
    await p.evaluate(() => { location.hash = '#/fournisseurs'; });
    await montre(p, 'Papeterie Centrale');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('deux vraies pages : le premier fournisseur saisi dans l\'une paraît dans l\'autre, et le dernier retiré en part', async () => {
    const m = await monter('arrive-deux-pages');
    const une = await m.ouvrir('#/fournisseurs'), autre = await m.ouvrir('#/dashboard');
    const ecrire = (x: string) => autre.p.evaluate(async (quoi) => {
      const w = window as unknown as Fenetre, l = w.__data.suppliers ?? [];
      if (quoi === 'ajouter') l.push({ id: 'f1', name: 'Papeterie Centrale' }); else l.splice(0);
      await w.__enregistrerMaintenant();
    }, x);
    await ecrire('ajouter');
    expect(await relire(une.p)).toBe(true);
    await montre(une.p, 'Papeterie Centrale');
    await ecrire('retirer');
    expect(await relire(une.p)).toBe(true);
    await expect.poll(() => vue(une.p), { timeout: 12_000 }).not.toContain('Papeterie Centrale');
    // Et la liste vide ne revient pas au serveur : rien n'a changé ici.
    expect(await une.p.evaluate(() => (window as unknown as Fenetre).__data.suppliers)).toEqual([]);
    expect([...une.erreurs, ...autre.erreurs]).toEqual([]);
    await une.cx.close(); await autre.cx.close();
  }, 90_000);

  it('sur « mon ordinateur », ce qui vient d\'arriver se garde sur l\'appareil, pour une page rouverte sans réseau', async () => {
    const m = await monter('arrive-copie');
    const { cx, p, erreurs } = await m.ouvrir('#/clients', true);
    const copie = () => p.evaluate(async (e) => JSON.stringify((await (window as unknown as { SkanPoste: { lireCopie: (id: string) => Promise<{ contenu: unknown } | null> } }).SkanPoste.lireCopie(e))?.contenu ?? null), m.ent);
    await expect.poll(copie, { timeout: 10_000 }).toContain('Client 45');
    await m.ajouter(['clients', { id: 'neuf', name: 'Client 00 neuf', city: 'Nabeul' }], 0);
    expect(await relire(p)).toBe(true);
    await montre(p, 'Client 00 neuf');
    await expect.poll(copie, { timeout: 5_000 }).toContain('Client 00 neuf');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  // Un changement fait sans réseau : gardé sur l'appareil, il attend d'être envoyé.
  const changerSansReseau = async (cx: BrowserContext, p: Page, ent: string) => {
    await cx.setOffline(true);
    await p.evaluate(async () => { const w = window as unknown as Fenetre, c = w.__data.clients?.find((x) => x.id === 'c5'); if (c) c.phone = '22 333 444'; await w.__enregistrerMaintenant(); });
    await expect.poll(() => p.evaluate(async (e) => !!(await (window as unknown as { SkanPoste: { lireAttente: (id: string) => Promise<unknown> } }).SkanPoste.lireAttente(e)), ent)).toBe(true);
  };
  // La page rouverte avec le réseau envoie ce qui attendait, et rien d'autre : ce que l'autre a créé est toujours au serveur, et se montre.
  const rouvrir = async (cx: BrowserContext, m: Awaited<ReturnType<typeof monter>>) => {
    const q = await cx.newPage();
    await q.goto(`${a.adresse()}/v10/?e=${m.ent}#/clients`);
    await expect.poll(async () => (await m.lire('clients', 'c5'))?.phone, { timeout: 20_000 }).toBe('22 333 444');
    expect((await m.lire('clients', 'neuf'))?.name).toBe('Client 00 neuf');
    await montre(q, 'Client 00 neuf');
  };

  it('un changement gardé sans réseau, puis refusé au retour, n\'efface pas le client que l\'autre vient de créer', async () => {
    const m = await monter('arrive-refuse');
    const { cx, p, erreurs } = await m.ouvrir('#/clients', true);
    await changerSansReseau(cx, p, m.ent);
    await m.ajouter(['clients', { id: 'neuf', name: 'Client 00 neuf' }], 1);
    let refuse = true;
    await cx.route(/\/dossier-v10$/, async (r) => {
      if (refuse && r.request().method() === 'POST') await r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ motif: 'Ton rôle ne te le permet pas.' }) });
      else await r.continue();
    });
    await cx.setOffline(false);
    const fenetre = p.locator('#modal-root .modal', { hasText: 'Rien n\'a été enregistré' });
    await fenetre.getByRole('button', { name: 'Fermer', exact: true }).click({ timeout: 15_000 });
    // Tant qu'il attend, la page ne demande même pas ce que l'autre a fait.
    const lectures: string[] = [];
    p.on('request', (r) => { if (r.url().includes('/dossier-v10?depuis=')) lectures.push(r.url()); });
    await p.evaluate(() => { void (window as unknown as Fenetre).__relireQuestions(); });
    await p.waitForTimeout(4_000);   // de quoi prendre les nouvelles de l'autre, si la page le faisait
    expect(lectures).toEqual([]);
    await p.close();
    refuse = false;
    await rouvrir(cx, m);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('une nouvelle lue juste avant une coupure n\'entre pas tant que le changement d\'ici attend', async () => {
    const m = await monter('arrive-coupure');
    const { cx, p, erreurs } = await m.ouvrir('#/clients', true);
    await m.ajouter(['clients', { id: 'neuf', name: 'Client 00 neuf' }], 1);
    await p.locator('#view').getByRole('button', { name: 'Nouveau client', exact: true }).click();   // une fenêtre ouverte retient la nouvelle
    await p.locator('#modal-root .modal').waitFor();
    expect(await relire(p)).toBe(true);
    await changerSansReseau(cx, p, m.ent);
    await p.keyboard.press('Escape');
    await p.locator('#modal-root .modal').waitFor({ state: 'detached' });
    await p.evaluate(() => { location.hash = '#/fournisseurs'; });   // une page neuve part de ce que l'autre a fait
    await p.locator('#view #lfo, #view .vide, #view h1').first().waitFor();
    await p.waitForTimeout(1_200);   // de quoi garder la copie, si la nouvelle y entrait
    expect(await p.evaluate(() => (window as unknown as Fenetre).__data.clients?.some((x) => x.id === 'neuf'))).toBe(false);
    await p.close();
    await cx.setOffline(false);
    await rouvrir(cx, m);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('les réglages : un pli ouvert le reste, à la même place ; seul un réglage les redessine', async () => {
    const m = await monter('arrive-reglages');
    const { cx, p, erreurs } = await m.ouvrir('#/parametres/entreprise');
    await p.locator('#pf input[name=phone]').waitFor({ timeout: 20_000 });
    const plis = () => p.locator('#view details').evaluateAll((l) => l.map((x) => (x as HTMLDetailsElement).open));
    await p.locator('#view details').evaluateAll((l) => { l.forEach((x) => { (x as HTMLDetailsElement).open = true; }); });
    // Tout en bas : ses plis refermés un instant, la page est plus courte que l'endroit où l'on est.
    const haut = await p.locator('#view').evaluate((v) => { v.scrollTop = v.scrollHeight; return v.scrollTop; });
    expect(haut).toBeGreaterThan(420);
    await p.evaluate(() => { const t = document.querySelector<HTMLElement>('#pf'); if (t) t.dataset.temoin = 'oui'; });
    await m.changer('clients', 'c3', { city: 'Bizerte' });
    expect(await relire(p)).toBe(true);
    await expect.poll(() => p.evaluate(() => (window as unknown as Fenetre).__data.clients?.find((x) => x.id === 'c3')?.city), { timeout: 12_000 }).toBe('Bizerte');
    await p.waitForTimeout(400);
    expect(await p.locator('#pf[data-temoin]').count()).toBe(1);
    await m.changer('_racine', 'company', { phone: '71 222 333' });
    expect(await relire(p)).toBe(true);
    await expect.poll(() => p.locator('#pf input[name=phone]').inputValue(), { timeout: 12_000 }).toBe('71 222 333');
    // Au point près : tout en bas, l'endroit suit la hauteur de la page, qui s'arrondit autrement d'un dessin à l'autre (1 438,9 pour 1 440 sur GitHub).
    await expect.poll(async () => Math.abs(await p.locator('#view').evaluate((v) => v.scrollTop) - haut)).toBeLessThan(2);
    expect(new Set(await plis())).toEqual(new Set([true]));
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('une recherche commencée garde son texte et le clavier', async () => {
    const m = await monter('arrive-cherche');
    const { cx, p, erreurs } = await m.ouvrir('#/clients');
    const cherche = p.locator('#view input[type=search]').first();
    await cherche.click();
    await p.keyboard.type('client 0');
    await m.changer('clients', 'c4', { city: 'Gafsa' });
    expect(await relire(p)).toBe(true);
    await montre(p, 'Gafsa');
    await p.keyboard.type('4');
    expect(await cherche.inputValue()).toBe('client 04');
    await expect.poll(() => vue(p)).not.toContain('Client 05');
    // Le clavier posé sur le bouton d'une ligne y reste, même si une ligne arrive au-dessus.
    await cherche.fill('');
    await montre(p, 'Client 05');
    await p.locator('#view tr[data-cid=c5] [data-rowmenu]').focus();
    await m.ajouter(['clients', { id: 'neuf', name: '00 Client neuf', city: 'Nabeul' }], 0);
    expect(await relire(p)).toBe(true);
    await montre(p, '00 Client neuf');
    await expect.poll(() => p.evaluate(() => document.activeElement?.closest('tr')?.dataset.cid)).toBe('c5');
    expect(await p.locator('#view').evaluate((v) => v.scrollTop)).toBe(0);   // tout en haut de la page, la nouvelle se montre
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('une pièce ouverte ne se redessine que si c\'est elle qui a changé', async () => {
    const m = await monter('arrive-piece');
    const { cx, p, erreurs } = await m.ouvrir('#/doc/q1');
    const marquer = () => p.evaluate(() => { const t = document.querySelector<HTMLElement>('#view > *'); if (t) t.dataset.temoin = 'oui'; });
    const temoin = () => p.locator('#view > [data-temoin]').count();
    await marquer();
    await m.changer('clients', 'c9', { city: 'Gabès' });
    expect(await relire(p)).toBe(true);
    await expect.poll(() => p.evaluate(() => (window as unknown as Fenetre).__data.clients?.find((x) => x.id === 'c9')?.city), { timeout: 12_000 }).toBe('Gabès');
    await p.waitForTimeout(400);
    expect(await temoin()).toBe(1);
    // Ce qui la regarde la redessine : la facture qu'un autre poste vient d'en tirer, son client, la fiche de l'entreprise, elle-même.
    await m.ajouter(['documents', { id: 'f1', type: 'facture', status: 'brouillon', date: jourDe(0), clientId: 'c1', fromQuoteId: 'q1', subject: 'Portail', lines: [{ label: 'Pose', qty: 1, unitPrice: 100, vatRate: 19 }], payments: [] }]);
    expect(await relire(p)).toBe(true);
    await expect.poll(temoin, { timeout: 12_000 }).toBe(0);
    for (const change of [() => m.changer('clients', 'c1', { name: 'Hôtel Marhaba' }), () => m.changer('_racine', 'company', { city: 'Sousse' }), () => m.changer('documents', 'q1', { subject: 'Portail et clôture' })]) {
      await marquer();
      await change();
      expect(await relire(p)).toBe(true);
      await expect.poll(temoin, { timeout: 12_000 }).toBe(0);
    }
    await expect.poll(() => p.evaluate(() => [...document.querySelectorAll<HTMLInputElement>('#view input, #view textarea')].map((x) => x.value).join('|'))).toContain('Portail et clôture');
    // Le clavier dans une case, avant même d'écrire : la page l'attend. Une pièce en cours de saisie ne bouge pas non plus ; la page suivante a tout.
    const sujet = p.locator('#view [name=subject]').first();
    await marquer();
    await sujet.focus();
    await m.changer('documents', 'q1', { notes: 'Passer par la cour' });
    expect(await relire(p)).toBe(true);
    await p.waitForTimeout(3_400);
    expect(await temoin()).toBe(1);
    await sujet.blur();
    await expect.poll(temoin, { timeout: 12_000 }).toBe(0);
    await sujet.fill('Portail, clôture et peinture');
    await sujet.blur();
    await m.ajouter(['clients', { id: 'neuf', name: 'Client 00 neuf', city: 'Nabeul' }], 0);
    expect(await relire(p)).toBe(true);
    await p.waitForTimeout(3_400);
    expect(await sujet.inputValue()).toBe('Portail, clôture et peinture');
    expect(await p.evaluate(() => (window as unknown as Fenetre).__data.clients?.some((c) => c.id === 'neuf'))).toBe(false);
    await p.locator('#view #save').click();
    await expect.poll(async () => (await m.lire('documents', 'q1'))?.subject).toBe('Portail, clôture et peinture');
    await p.evaluate(() => { location.hash = '#/clients'; });
    await montre(p, 'Client 00 neuf');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('changé ici et là-bas : les deux se réunissent tout de suite, à l\'écran comme au serveur', async () => {
    const m = await monter('arrive-deux');
    const { cx, p, erreurs } = await m.ouvrir('#/clients');
    await p.evaluate(() => { const c = (window as unknown as Fenetre).__data.clients?.find((x) => x.id === 'c1'); if (c) c.phone = '55 111 222'; });   // changé ici, pas encore enregistré
    await m.changer('clients', 'c1', { city: 'Tozeur' });
    await m.changer('clients', 'c2', { city: 'Kébili' });
    expect(await relire(p)).toBe(true);
    await expect.poll(async () => { const c = await m.lire('clients', 'c1'); return [c?.phone, c?.city]; }, { timeout: 12_000 }).toEqual(['55 111 222', 'Tozeur']);
    for (const x of ['55 111 222', 'Tozeur', 'Kébili']) await montre(p, x);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);
});
