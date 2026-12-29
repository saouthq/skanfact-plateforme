// Les constats du Cabinet vus en filmant (1.390.481), et ce que janvier y changeait sans le dire. L'horloge du navigateur est posée : au
// 20 décembre 2026 pour les mots, au 4 janvier 2027 pour l'année qui finit. L'essai dit donc la même chose tous les jours de l'année.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const a = atelier('cabinet-481');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const JANVIER = new Date('2027-01-04T10:00:00+01:00'), DECEMBRE = new Date('2026-12-20T10:00:00+01:00');
const lu = (p: Page, sel: string) => p.locator(sel).first().innerText({ timeout: 700 }).then(net).catch(() => '');

async function monter(qui: string) {
  const associe = await a.personne(`${qui}-cabinet`);
  const cab = await a.api('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Ennour' }), cabinet = String(cab.corps.id);
  const faire = async (methode: string, chemin: string, corps?: unknown, jeton = associe.jeton) => { const r = await a.api(methode, chemin, jeton, corps); expect(r.statut, `${chemin} ${JSON.stringify(r.corps)}`).toBeLessThan(300); return r.corps; };
  const tenu = async (raisonSociale: string, from?: string) => String((await faire('POST', `/cabinets/${cabinet}/dossiers`, { raisonSociale, ...(from ? { fiche: { from } } : {}) })).entreprise);
  const ouvrir = async (hash: string, jour: Date, avant?: (p: Page) => Promise<unknown>) => {
    const p = await a.visiteur();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.context().clock.setFixedTime(jour);
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, associe.jeton);
    if (avant) await avant(p);
    await p.goto(`${a.adresse()}/v10/cabinet/?c=${cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    const plusTard = async () => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click(); };
    await plusTard();
    const aller = async (h: string) => { await p.evaluate((x) => { location.hash = x; }, h); await plusTard(); };
    return { p, erreurs, aller, photo: (nom: string) => p.screenshot({ path: `dist/photos/cabinet-481-${nom}.png` }) };
  };
  return { associe, cabinet, code: String(cab.corps.code), faire, tenu, ouvrir };
}

describe('le Cabinet, les constats des vidéos (1.390.481)', () => {
  it('« à vérifier » s\'écrit en petit, avec sa raison, d\'un seul tenant ; ce qu\'une personne tape en capitales ne change pas', async () => {
    const c = await monter('mention');
    const d = await c.tenu('Épicerie Zitouna', '2026-10');
    await c.faire('PUT', `/cabinets/${c.cabinet}/fiches/${d}`, { contenu: { from: '2026-10', note: 'À VÉRIFIER avec Ahmed avant de déposer.' }, revision: 1 }).catch(() => undefined);
    const { p, erreurs, aller, photo } = await c.ouvrir(`#/dossier/${d}`, DECEMBRE);
    await expect.poll(() => lu(p, '.fd-leg-r'), { timeout: 20_000 }).toBe('Date limite : le 28 du mois suivant (à vérifier pour ton cabinet)');
    const mention = p.locator('.fd-leg-r .mention-v');
    expect(await mention.getAttribute('title')).toMatch(/^Ce que SkanFact propose suit l'usage\. Cela dépend du régime du client et des textes en vigueur : à toi d'en juger\.$/);
    // La phrase reste une phrase : dans une rangée flexible, la mention n'en fait pas trois cases (« ( à vérifier pour »).
    expect(await p.locator('.fd-leg-r').evaluate((e) => e.childNodes.length)).toBe(1);
    await photo('1-mention');
    // Partout : le Tableau de bord, les Échéances, la Déclaration, la Liasse, le Classeur.
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2026, ouverture: [] });
    for (const [h, sel] of [['#/production', '#page-bord'], ['#/echeances', '.ec-col'], [`#/dossier/${d}/comptabilite/declaration/2026`, '#c-livres'], [`#/dossier/${d}/comptabilite/liasse/2026`, '#c-livres'], [`#/dossier/${d}/classeur`, '#page-cl']] as const) {
      await aller(h);
      await p.locator(sel).first().waitFor({ timeout: 20_000 });
      await p.waitForTimeout(700);
      expect(net(await p.locator('#view').innerText()).replace('À VÉRIFIER avec Ahmed avant de déposer.', ''), h).not.toContain('À VÉRIFIER');
    }
    // (136) Le titre de la page est son nom ; « Tout le dossier » reste celui du menu.
    expect(await lu(p, '#view h1')).toMatch(/^Le classeur( i)?$/);
    // La même phrase tapée par une personne reste telle quelle.
    await p.evaluate(() => { const x = document.createElement('p'); x.id = 'tape'; x.textContent = 'À VÉRIFIER avec Ahmed'; document.querySelector('#view')?.append(x); });
    await p.waitForTimeout(200);
    expect(await p.locator('#tape').innerText()).toBe('À VÉRIFIER avec Ahmed');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('le premier message d\'un client « t\'a écrit » ; tous les dossiers comptent l\'exemple à part, en haut comme en bas', async () => {
    const c = await monter('mots');
    const elyes = await a.personne('Elyes');
    const ent = String((await c.faire('POST', '/entreprises', { raisonSociale: 'Quincaillerie Trabelsi' }, elyes.jeton)).id);
    const mandat = String((await c.faire('POST', `/entreprises/${ent}/mandat`, { codeCabinet: c.code }, elyes.jeton)).mandat);
    await c.faire('POST', `/cabinets/${c.cabinet}/mandats/${mandat}/accepter`);
    await c.faire('PUT', `/cabinets/${c.cabinet}/fiches/${ent}`, { contenu: { contact: 'Elyes Trabelsi', from: '2026-11' }, revision: null });
    await c.tenu('Épicerie Zitouna', '2026-11');
    await c.faire('POST', `/cabinets/${c.cabinet}/exemple`, {});
    await c.faire('POST', `/entreprises/${ent}/messages`, { cote: 'entreprise', texte: 'Bonjour, voici mes premières pièces.' }, elyes.jeton);
    const { p, erreurs, aller, photo } = await c.ouvrir('#/dossiers', DECEMBRE);
    await expect.poll(() => lu(p, 'tfoot .pied-t'), { timeout: 20_000 }).toBe('1 tenu au cabinet · 1 relié · 1 d\'exemple');
    const filtre = p.locator('[role=tab]', { hasText: 'Tenus au cabinet' });
    expect(net(await filtre.innerText())).toMatch(/^Tenus au cabinet ?1$/);
    await photo('2-dossiers');
    // Lu, pas encore répondu : « Elyes t'a écrit ». Personne ne lui avait rien demandé : il n'a pas « répondu ».
    await aller(`#/messages/${ent}`);
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 20_000 }).toContain('Bonjour, voici mes premières pièces.');
    await aller(`#/dossier/${ent}`);
    // Un client tout neuf : la bienvenue ne cache pas son message, il en est le premier pas.
    await expect.poll(() => lu(p, '.fd-bv'), { timeout: 20_000 }).toContain('Elyes t\'a écrit « Bonjour, voici mes premières pièces. » Répondre');
    expect(await lu(p, '.fd-bv')).not.toContain('Souhaiter la bienvenue');
    expect(await p.locator('.fd-bv .btn-primary').allInnerTexts()).toEqual(['Répondre']);
    await photo('2-bienvenue');
    // Sa fiche ouverte directement, avant que la boîte des messages soit lue : elle le dit dès qu'elle arrive.
    let arrive = () => { /* posée juste après */ };
    const boite = new Promise<void>((f) => { arrive = f; });
    const v = await c.ouvrir(`#/dossier/${ent}`, DECEMBRE, (q) => q.route(/\/v1\/cabinets\/[^/]+\/messages(\?|$)/, async (r) => { await boite; await r.continue(); }));
    await expect.poll(() => lu(v.p, '.fd-bv'), { timeout: 20_000 }).toContain('Souhaiter la bienvenue');
    arrive();
    await expect.poll(() => lu(v.p, '.fd-bv'), { timeout: 10_000 }).toContain('Elyes t\'a écrit');
    expect(v.erreurs).toEqual([]);
    await v.p.context().close();
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('la déclaration compte aussi les écritures sans numéro de pièce au brouillard', async () => {
    const c = await monter('brouillard');
    const d = await c.tenu('Épicerie Zitouna', '2026-11');
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2026, ouverture: [] });
    for (const [i, piece] of ['VT-1', 'VT-2', '', ''].entries()) await c.faire('POST', `/entreprises/${d}/compta/ecritures`, { date: `2026-11-${10 + i}`, journal: 'VT', piece, libelle: `Vente ${i + 1}`,
      lignes: [{ compte: '411', debit: '119,000' }, { compte: '701', credit: '100,000' }, { compte: '4367', credit: '19,000' }] });
    const { p, erreurs } = await c.ouvrir(`#/dossier/${d}/comptabilite/declaration/2026`, DECEMBRE);
    await expect.poll(() => lu(p, '#dc-brouillard-avant b'), { timeout: 20_000 }).toBe('4 pièces de novembre 2026 attendent encore au brouillard.');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 90_000);

  it('un dépôt marqué depuis les Échéances se lit tout de suite sur la fiche et au classeur déjà ouverts, avec son accusé', async () => {
    const c = await monter('accuse');
    const d = await c.tenu('Épicerie Zitouna', '2026-11');
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2026, ouverture: [] });
    const vente = await c.faire('POST', `/entreprises/${d}/compta/ecritures`, { date: '2026-11-10', journal: 'VT', piece: 'VT-1', libelle: 'Vente', lignes: [{ compte: '411', debit: '119,000' }, { compte: '701', credit: '100,000' }, { compte: '4367', credit: '19,000' }] });
    await c.faire('POST', `/entreprises/${d}/compta/ecritures/valider`, { ids: [vente.id] });
    await c.faire('PUT', `/entreprises/${d}/compta/declarations/2026-11`, { cases: { tvaCollectee: '19,000', aDecaisser: '19,000' } });
    const vue = async (p: Page) => net(await p.locator('#view').innerText());
    // La fiche et le classeur lisent les livres une première fois : rien n'est déposé.
    const { p, erreurs, aller } = await c.ouvrir(`#/dossier/${d}`, DECEMBRE);
    await expect.poll(() => vue(p), { timeout: 20_000 }).toContain('0 déclaration déposée');
    await aller(`#/dossier/${d}/classeur`);
    await expect.poll(() => vue(p), { timeout: 20_000 }).toContain('Les déclarations 0 déposée');
    await aller('#/echeances');
    await p.locator('[data-ec-geste="deposer"]').first().click({ timeout: 20_000 });
    await p.locator('#ec-acc-f').setInputFiles({ name: 'accuse-novembre.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
    await p.locator('.modal #ok').click();
    await expect.poll(() => lu(p, '#toast'), { timeout: 15_000 }).toMatch(/marquée déposée et payée, accusé joint\./);
    await aller(`#/dossier/${d}/classeur`);
    await expect.poll(() => vue(p), { timeout: 10_000 }).toContain('Les déclarations 1 déposée');
    await p.getByText('Les déclarations', { exact: true }).first().click();
    await expect.poll(() => vue(p), { timeout: 10_000 }).toMatch(/Déclaration de novembre déposée le 20\/12 par accuse-cabinet · son accusé joint 19,000 DT déposée et payée/);
    await aller(`#/dossier/${d}`);
    await expect.poll(() => vue(p), { timeout: 10_000 }).toContain('19,000 DT 1 déclaration déposée · notée payée');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 90_000);
});

describe('le Cabinet en janvier (1.390.481)', () => {
  it('un client en mission depuis octobre, sans livre, s\'ouvre sur l\'année qui finit ; un client tout neuf n\'a pas « ses livres de 2027 »', async () => {
    const c = await monter('janvier');
    const repris = await c.tenu('Épicerie Zitouna', '2026-10'), neuf = await c.tenu('Atelier Marsa');
    const { p, erreurs, aller, photo } = await c.ouvrir(`#/dossier/${repris}/comptabilite/saisie`, JANVIER);
    await expect.poll(() => lu(p, '#c-livre-etat'), { timeout: 20_000 }).toBe('2026 n\'a pas encore de livre');
    expect(await p.locator('#lv-annee').inputValue()).toBe('2026');
    await photo('3-janvier-repris');
    // Rien d'avant : l'année neuve. Et l'année finie, choisie pour reprendre ses soldes, ne se dit pas à côté de livres qu'il n'a pas.
    await aller(`#/dossier/${neuf}/comptabilite/saisie`);
    await expect.poll(() => lu(p, '#c-livre-etat'), { timeout: 20_000 }).toBe('2027 n\'a pas encore de livre');
    await aller(`#/dossier/${neuf}/comptabilite/journal/2026`);
    await expect.poll(() => lu(p, '#c-livre-etat'), { timeout: 20_000 }).toBe('2026 n\'a pas encore de livre');
    expect(await lu(p, '#c-livres')).toMatch(/^Ce client n'utilise pas SkanFact : sa comptabilité se tient ici, à la main\. Commence son livre de 2026/);
    expect(await p.locator('#lv-sans-livre').count()).toBe(0);
    // Son livre de 2027 ouvert, il a bien un livre ailleurs : la page le dit.
    await c.faire('POST', `/entreprises/${neuf}/compta/exercices`, { annee: 2027, ouverture: [] });
    const v = await c.ouvrir(`#/dossier/${neuf}/comptabilite/journal/2026`, JANVIER);
    await expect.poll(() => lu(v.p, '#lv-sans-livre'), { timeout: 20_000 }).toContain('Les livres de ce dossier : 2027.');
    expect([...erreurs, ...v.erreurs]).toEqual([]);
    await v.p.context().close();
    await p.context().close();
  }, 120_000);

  it('au classeur, une pièce de décembre déplacée en janvier s\'y suit : la page passe à l\'exercice qui commence', async () => {
    const c = await monter('classeur');
    const d = await c.tenu('Épicerie Zitouna', '2026-11');
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2026, ouverture: [] });
    const deposer = (titre: string) => c.faire('POST', `/cabinets/${c.cabinet}/classeur/${d}/documents`, { rubrique: 'piece', periode: '2026-12', titre, provenance: 'WhatsApp', nom: `${titre}.png`, contenu: PNG });
    await deposer('ticket-loyer'); await deposer('facture-steg');
    const { p, erreurs, photo } = await c.ouvrir(`#/dossier/${d}/classeur`, JANVIER);
    await expect.poll(() => lu(p, '.cl-res-t'), { timeout: 20_000 }).toMatch(/^Décembre 2026/);
    await p.locator('li[data-cl-k]').filter({ hasText: 'ticket-loyer' }).click();
    await p.locator('[data-cl-trois]').click();
    await p.locator('[data-cl-menu="mois"]').click();
    await p.locator('#mo-m').selectOption('2027-01');
    await p.locator('.modal #ok').click();
    await expect.poll(() => lu(p, '.cl-res-t'), { timeout: 15_000 }).toMatch(/^Janvier 2027/);
    await expect.poll(async () => (await p.locator('li[data-cl-k]').allInnerTexts()).map(net).join(' | ')).toMatch(/^ticket-loyer/);
    expect(await p.locator('li[data-cl-k]').count()).toBe(1);
    await photo('4-classeur-janvier');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 90_000);

  it('aux Pièces reçues, l\'achat de décembre se retrouve dans les livres de 2026 : à vérifier s\'il est rangé, à joindre s\'il attend sa pièce', async () => {
    const c = await monter('recues');
    const sarra = await a.personne('Sarra');
    const e = await a.entreprise(sarra.jeton, { societe: { name: 'Boulangerie du Port' }, objets: [['suppliers', { id: 's1', name: 'Minoterie du Cap Bon' }],
      ...([['p1', 'FA-0914', 846.35], ['p2', 'FA-0927', 412.7]] as const).map(([id, number, unitPrice]) => ['purchases', { id, kind: 'facture', number, date: '2026-12-28', dueDate: '2027-01-28', supplierId: 's1', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0,
        tvaRecuperable: true, status: 'validee', payments: [], createdAt: 1, lines: [{ label: 'Farine', qty: 1, unitPrice, vatRate: 19, destination: 'charge', deductible: true }] }] as [string, Obj])] });
    const mandat = String((await c.faire('POST', `/entreprises/${e.ent}/mandat`, { codeCabinet: c.code, perimetre: ['comptabilite', 'declarations', 'saisie_achats'] }, sarra.jeton)).mandat);
    await c.faire('POST', `/cabinets/${c.cabinet}/mandats/${mandat}/accepter`);
    const envoyer = async (nom: string, achat?: [string, string]) => {
      const f = await c.faire('POST', `/entreprises/${e.ent}/messages/fichiers`, { cote: 'entreprise', nom, contenu: PNG }, sarra.jeton);
      const m = await c.faire('POST', `/entreprises/${e.ent}/messages`, { cote: 'entreprise', texte: '', fichier: f.id }, sarra.jeton);
      if (achat) await c.faire('POST', `/entreprises/${e.ent}/messages/${m.id}/achat`, { achat: achat[0], libelle: achat[1] }, sarra.jeton);
    };
    await envoyer('facture-minoterie.png', ['p1', 'FA-0914 · Minoterie du Cap Bon']);
    await envoyer('FA-0927-minoterie.png');
    // Les pièces sont arrivées le 4 janvier : la date vient du serveur, dont l'horloge est celle du jour où l'essai se joue.
    const { p, erreurs, photo } = await c.ouvrir('#/pieces', JANVIER, (q) => q.route(/\/v1\/cabinets\/[^/]+\/pieces(\?|$)/, async (r) => {
      const rep = await r.fetch(), j = await rep.json() as { pieces?: { recueLe: string }[] };
      for (const x of j.pieces ?? []) x.recueLe = '2027-01-04T08:30:00.000Z';
      await r.fulfill({ response: rep, json: j });
    }));
    const ligne = (t: string) => p.locator('#page-pieces .pc-r[data-piece]').filter({ hasText: t });
    await ligne('facture-minoterie.png').click({ timeout: 20_000 });
    await expect.poll(() => lu(p, '#pc-voir .pc-vf'), { timeout: 15_000 }).toMatch(/FA-0914 · Minoterie du Cap Bon.*Hors taxes 846,350 TVA 160,807 Total 1 007,157/);
    await photo('5-pieces-janvier');
    await ligne('FA-0927-minoterie.png').click();
    await expect.poll(() => lu(p, '#pc-voir .pc-av-j'), { timeout: 15_000 }).toMatch(/Sarra a saisi FA-0927/);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);
});
