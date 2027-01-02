// L'image d'un article (1.390.482 ; docs/catalogue.md, « L'image »). Skander, 29/12/2026, sur son téléphone : « Comment tu as pu mettre des icônes ou des
// images ? J'arrive pas à retrouver où les mettre. » La case « Photo » suivait la caisse, qui n'est pas ouverte en production : personne ne l'avait. Le serveur
// de cet essai est donc réglé comme la production (caisse, facture électronique et paiement « à venir »), et ses articles sont ceux de son écran.
process.env.SKANFACT_A_VENIR = 'caisse,efacture,paiement';

import type { Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const a = atelier('image-article');
afterAll(() => { process.env.SKANFACT_A_VENIR = ''; });

// [identifiant, désignation, description, prix, unité, coût, en stock]
const ARTICLES: [string, string, string, number, string, number, number | null][] = [
  ['edr', 'Antivirus / EDR (licence 1 an)', 'Déploiement et licence annuelle par poste', 95, 'poste', 52, 31],
  ['audit', 'Audit de sécurité réseau', 'Cartographie du réseau, scan de vulnérabilités, rapport', 1200, 'forfait', 0, null],
  ['depl', 'Déplacement hors Grand Tunis', 'Frais de déplacement', 60, '', 25, null],
  ['form', 'Formation sensibilisation cybersécurité', 'Session pour les équipes : hameçonnage, mots de passe', 150, 'h', 0, null],
  ['heb', 'Hébergement et supervision serveur', 'Serveur virtuel supervisé, mises à jour et sauvegardes', 180, 'mois', 65, null],
  ['inst', 'Installation et configuration pare-feu', 'Mise en place d\'un pare-feu, règles, VPN', 850, '', 0, null],
  ['maint', 'Maintenance et supervision', 'Surveillance des équipements, mises à jour de sécurité', 250, 'mois', 0, null],
  ['utm', 'Pare-feu UTM', 'Boîtier UTM avec licence de sécurité 1 an', 1650, '', 1200, 2],
  ['sauv', 'Sauvegarde externalisée', 'Sauvegarde chiffrée automatique avec vérification', 90, 'mois', 28, null],
];
const monter = async (qui: string, plus: Record<string, Obj> = {}) => {
  const moi = await a.personne(qui);
  const e = await a.entreprise(moi.jeton, { societe: { name: 'Atlas Réseaux', formeJuridique: 'morale', activity: 'services' }, objets: ARTICLES.map(([id, label, description, unitPrice, unit, unitCost, stock]) => ['catalog', {
    id, label, description, code: '', famille: '', unitPrice, unitCost, unit, vatRate: 19, tracked: stock !== null, serialized: false, initialQty: stock ?? 0, initialCost: stock === null ? 0 : unitCost, minStock: 0,
    nature: stock === null ? 'services' : 'marchandises', ...plus[id] }]) });
  return { ...e, moi };
};
const TEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const ligne = (p: Page, id: string) => p.locator(`#list-wrap tr[data-ouvrir=${id}]`);
const tuile = (p: Page, id: string) => ligne(p, id).locator('.kt-img');
const fiche = (p: Page) => p.locator('#modal-root .modal').last();
const libelles = (p: Page) => fiche(p).locator('.ia-gestes button:visible').allInnerTexts().then((l) => l.map(net));
// Une photo de téléphone, plus large que haute : rouge au milieu, bleue sur les bords, que le carré doit couper.
const photoDe = async (p: Page) => Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#00f'; g.fillRect(0, 0, 1600, 900); g.fillStyle = '#d22'; g.fillRect(350, 0, 900, 900); return c.toDataURL('image/png').split(',')[1] ?? ''; }), 'base64');
const donner = async (p: Page, geste: () => Promise<unknown>, buffer: Buffer) => { const [f] = await Promise.all([p.waitForEvent('filechooser'), geste()]); await f.setFiles({ name: 'IMG_2041.png', mimeType: 'image/png', buffer }); };
const couleur = (p: Page, sel: string) => p.locator(sel).evaluate(async (x) => { const i = x as HTMLImageElement; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
  const g = c.getContext('2d') as CanvasRenderingContext2D; g.drawImage(i, 0, 0); const d = g.getImageData(4, 120, 1, 1).data; return [i.naturalWidth, i.naturalHeight, (d[0] ?? 0) > 150 && (d[2] ?? 0) < 100]; });

describe('l\'image d\'un article, là où la caisse n\'est pas ouverte', () => {
  it('au téléphone, la photo se met en haut de la fiche ; elle se voit dans la liste, chez toute l\'équipe', async () => {
    const e = await monter('skander'), v = await a.ouvrir(e.moi.jeton, e.ent, '#/catalogue', TEL), { p } = v;
    await tuile(p, 'utm').waitFor({ timeout: 20_000 });
    // Les petits mots ne comptent pas : « Hébergement et supervision » n'est plus « HE ».
    expect([await tuile(p, 'utm').innerText(), await tuile(p, 'heb').innerText()]).toEqual(['PU', 'HS']);
    await ligne(p, 'utm').tap();
    await fiche(p).locator('#cat-photo').waitFor();
    expect(await libelles(p)).toEqual(['Ajouter une photo', 'Choisir une icône']);
    // Le premier regard : l'image avant le nom, sans rien faire défiler ; le curseur, lui, n'y va pas.
    await expect.poll(() => p.evaluate(() => document.getAnimations().every((x) => x.playState !== 'running'))).toBe(true);
    const haut = await fiche(p).evaluate((m) => ['.ia-vue', '#cat-photo', '#cat-icone', '[name=label]'].map((q) => m.querySelector(q)?.getBoundingClientRect() as DOMRect).map((r) => [Math.round(r.top), Math.round(r.bottom), Math.round(r.right)]));
    expect(haut.every(([, bas, droite]) => (bas ?? 9e9) < 844 && (droite ?? 9e9) <= 390)).toBe(true);
    expect((haut[0]?.[1] ?? 0)).toBeLessThan(haut[3]?.[0] ?? 0);
    await v.photo('1-fiche-telephone');
    await donner(p, () => fiche(p).locator('#cat-photo').tap(), Buffer.from('pas une image'));
    await expect.poll(v.toast).toContain('« IMG_2041.png » ne se lit pas comme une photo');
    await donner(p, () => fiche(p).locator('#cat-photo').tap(), await photoDe(p));
    await expect.poll(() => fiche(p).locator('#cat-photo-vue img').count(), { timeout: 10_000 }).toBe(1);
    expect(await libelles(p)).toEqual(['Changer la photo', 'Choisir une icône', 'Retirer']);
    await fiche(p).getByRole('button', { name: 'Enregistrer', exact: true }).tap();
    await expect.poll(() => tuile(p, 'utm').locator('img').count(), { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => typeof (await e.objet('catalog', 'utm') as Obj).contenu.photo, { timeout: 10_000 }).toBe('string');
    await v.photo('2-liste-telephone');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
    // Une commerciale qui ne tient pas de caisse la voit aussi, réduite à 240 points et recadrée au centre ; sur sa page neuve, elle vient du serveur.
    const amel = await a.personne('amel');
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [amel.email, e.ent, ['commercial']]);
    const c = await a.ouvrir(amel.jeton, e.ent, '#/catalogue');
    await expect.poll(() => tuile(c.p, 'utm').locator('img').count(), { timeout: 20_000 }).toBe(1);
    expect(await couleur(c.p, '#list-wrap tr[data-ouvrir=utm] .kt-img img')).toEqual([240, 240, true]);
    expect(c.erreurs).toEqual([]);
    await c.cx.close();
    // Qui ne lit pas le catalogue ne lit pas ses photos.
    const paie = await a.personne('hajer');
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [paie.email, e.ent, ['paie']]);
    expect((await a.api('GET', `/entreprises/${e.ent}/catalogue/photos?articles=utm`, paie.jeton)).statut).toBe(403);
    expect(((await a.api('GET', `/entreprises/${e.ent}/catalogue/photos?articles=utm`, amel.jeton)).corps.photos as Obj[]).length).toBe(1);
  }, 180_000);

  it('un service a son icône : son nom en propose, la première est la bonne ; une recherche, Entrée, et la retirer', async () => {
    const e = await monter('rania'), v = await a.ouvrir(e.moi.jeton, e.ent, '#/catalogue', TEL), { p } = v;
    await ligne(p, 'heb').tap();
    await fiche(p).locator('#cat-icone').tap();
    const choix = fiche(p).locator('#cat-icones'), noms = () => choix.locator('.ia-une').allInnerTexts().then((l) => l.map(net));
    await choix.locator('.ia-une').first().waitFor();
    expect((await noms())[0]).toBe('Serveur');
    expect(await choix.locator('[data-ia-g][aria-pressed="true"]').innerText()).toBe('Proposées');
    // Rien ne dépasse du téléphone, et chaque choix se touche.
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(await choix.locator('.ia-une, .ia-groupes button').evaluateAll((l) => l.filter((x) => (x as HTMLElement).offsetHeight < 44).length)).toBe(0);
    await v.photo('3-icones-telephone');
    await choix.locator('.ia-une').first().tap();
    await expect.poll(() => choix.isVisible()).toBe(false);
    expect(await fiche(p).locator('#cat-photo-vue svg').count()).toBe(1);
    expect(await libelles(p)).toEqual(['Ajouter une photo', 'Changer d\'icône', 'Retirer']);
    await fiche(p).getByRole('button', { name: 'Enregistrer', exact: true }).tap();
    await expect.poll(() => tuile(p, 'heb').locator('svg').count(), { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => (await e.objet('catalog', 'heb') as Obj).contenu.icone, { timeout: 10_000 }).toBe('serveur');
    // Ses autres articles : la première proposée est la bonne à chaque fois.
    const premiere = async (id: string) => { await ligne(p, id).tap(); await fiche(p).locator('#cat-icone').tap(); await choix.locator('.ia-une').first().waitFor(); const n = (await noms())[0]; await fiche(p).getByRole('button', { name: 'Annuler', exact: true }).tap(); await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0); return n; };
    const vues: Record<string, string | undefined> = {};
    for (const id of ['edr', 'audit', 'depl', 'form', 'inst', 'maint', 'utm', 'sauv']) vues[id] = await premiere(id);
    expect(vues).toEqual({ edr: 'Sécurité', audit: 'Audit, contrôle', depl: 'Déplacement', form: 'Formation', inst: 'Installation', maint: 'Maintenance', utm: 'Sécurité', sauv: 'Sauvegarde' });
    expect(v.erreurs).toEqual([]);
    await v.cx.close();

    // À l'ordinateur : chercher un mot, sans accent ni pluriel ; Entrée prend la première, et n'enregistre pas la fiche.
    const o = await a.ouvrir(e.moi.jeton, e.ent, '#/catalogue'), q = fiche(o.p).locator('.ia-q');
    await ligne(o.p, 'depl').click();
    await fiche(o.p).locator('#cat-icone').click();
    await q.fill('velos');
    await expect.poll(() => fiche(o.p).locator('.ia-une').allInnerTexts().then((l) => l.map(net))).toEqual(['Vélo']);
    await o.photo('4-icones-ordinateur');
    await q.fill('xyzzy');
    await expect.poll(() => fiche(o.p).locator('.ia-rien').innerText().then(net)).toBe('Aucune icône pour « xyzzy ». Essaie un mot plus simple, ou mets une photo.');
    await q.fill('livraison');
    await q.press('Enter');
    await expect.poll(() => fiche(o.p).locator('#cat-photo-vue svg').count()).toBe(1);
    expect(await o.p.locator('#modal-root .modal').count()).toBe(1);
    // Fermer sans enregistrer demande : l'image compte comme une frappe.
    await o.p.keyboard.press('Escape');
    await expect.poll(() => fiche(o.p).innerText().then(net)).toContain('Abandonner cette saisie ?');
    await o.p.getByRole('button', { name: 'Continuer la saisie' }).click();
    // La retirer rend les initiales.
    await fiche(o.p).locator('#cat-photo-rm').click();
    expect([await fiche(o.p).locator('#cat-photo-vue').innerText(), await o.p.evaluate(() => document.activeElement?.id)]).toEqual(['DH', 'cat-photo']);
    // Rien n'a changé : la fenêtre se ferme sans question, même après avoir cherché.
    await fiche(o.p).locator('#cat-icone').click();
    await q.fill('taxi');
    await o.p.keyboard.press('Escape');
    await expect.poll(() => o.p.locator('#modal-root .modal').count()).toBe(0);
    expect((await e.objet('catalog', 'depl') as Obj).contenu.icone).toBeUndefined();
    expect(o.erreurs).toEqual([]);
    await o.cx.close();
  }, 240_000);

  it('une icône pour chacun : celle que chaque nom propose, à décocher ; tout se pose d\'un geste, et « Annuler » défait tout', async () => {
    const e = await monter('olfa', { heb: { icone: 'serveur' }, sauv: { label: 'Zzz 2000' } }), v = await a.ouvrir(e.moi.jeton, e.ent, '#/catalogue', TEL), { p } = v;
    const note = p.locator('#cat-sans-image'), images = async () => Object.fromEntries((await e.lire()).filter((x) => x.collection === 'catalog' && (x.contenu as Obj).icone).map((x) => [String(x.cle), (x.contenu as Obj).icone]));
    await note.waitFor({ timeout: 20_000 });
    expect(net(await note.innerText())).toBe('8 articles n\'ont pas d\'image. Leur proposer une icône…');
    await note.getByRole('button').tap();
    await fiche(p).locator('.ia-l').first().waitFor();
    expect(await fiche(p).locator('.ia-l').allInnerTexts().then((l) => l.map(net))).toEqual(['Antivirus / EDR (licence 1 an) Sécurité', 'Audit de sécurité réseau Audit, contrôle', 'Déplacement hors Grand Tunis Déplacement',
      'Formation sensibilisation cybersécurité Formation', 'Installation et configuration pare-feu Installation', 'Maintenance et supervision Maintenance', 'Pare-feu UTM Sécurité']);
    expect(net(await fiche(p).innerText())).toContain('1 article n\'en a pas : son nom ne dit pas laquelle choisir.');
    await v.photo('6-pour-chacun');
    await fiche(p).locator('.ia-l', { hasText: 'Pare-feu UTM' }).tap();
    await fiche(p).getByRole('button', { name: 'Mettre 6 icônes', exact: true }).tap();
    await expect.poll(images, { timeout: 10_000 }).toEqual({ heb: 'serveur', edr: 'bouclier', audit: 'audit', depl: 'voiture', form: 'formation', inst: 'cle', maint: 'reglage' });
    expect(await p.locator('#list-wrap .kt-img svg').count()).toBe(7);
    expect(net(await note.innerText())).toBe('2 articles n\'ont pas d\'image. Leur proposer une icône…');
    await v.photo('7-liste-avec-icones');
    await p.locator('#toast-undo').tap();
    await expect.poll(images, { timeout: 10_000 }).toEqual({ heb: 'serveur' });
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 180_000);

  it('depuis le menu de la ligne, l\'image s\'enregistre tout de suite, et « Annuler » rend celle d\'avant', async () => {
    const e = await monter('kais', { heb: { icone: 'serveur' } }), v = await a.ouvrir(e.moi.jeton, e.ent, '#/catalogue'), { p } = v;
    // L'icône se dessine dès que la page s'ouvre, sur la couleur de l'article.
    await expect.poll(() => tuile(p, 'heb').locator('svg').count(), { timeout: 20_000 }).toBe(1);
    const parLeMenu = async (id: string) => { await ligne(p, id).locator('.row-menu-btn').click(); await p.locator('.row-menu, .rm-pop, [role=menu]').getByText('Photo ou icône…').click(); await fiche(p).locator('.ia-une').first().waitFor(); };
    await parLeMenu('sauv');
    expect(net(await fiche(p).locator('h2').innerText())).toBe('L\'image de « Sauvegarde externalisée »');
    await v.photo('5-fenetre');
    await fiche(p).locator('.ia-une').first().click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    expect(await v.toast()).toContain('« Sauvegarde externalisée » a son icône.');
    await expect.poll(async () => (await e.objet('catalog', 'sauv') as Obj).contenu.icone, { timeout: 10_000 }).toBe('nuage');
    await p.locator('#toast-undo').click();
    await expect.poll(async () => 'icone' in (await e.objet('catalog', 'sauv') as Obj).contenu, { timeout: 10_000 }).toBe(false);
    expect(await tuile(p, 'sauv').innerText()).toBe('SE');
    // Une photo à la place d'une icône : jamais les deux.
    await parLeMenu('heb');
    await donner(p, () => fiche(p).locator('#cat-photo').click(), await photoDe(p));
    await expect.poll(() => tuile(p, 'heb').locator('img').count(), { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => { const c = (await e.objet('catalog', 'heb') as Obj).contenu; return [typeof c.photo, 'icone' in c]; }, { timeout: 10_000 }).toEqual(['string', false]);
    await p.locator('#toast-undo').click();
    await expect.poll(async () => { const c = (await e.objet('catalog', 'heb') as Obj).contenu; return ['photo' in c, c.icone]; }, { timeout: 10_000 }).toEqual([false, 'serveur']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 180_000);
});
