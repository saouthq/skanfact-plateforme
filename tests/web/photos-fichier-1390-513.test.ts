// Les photos du fichier de l'usine arrivent avec ses articles (1.390.513, manque n° 9 de la session vidéos ; docs/catalogue.md, « Les photos du fichier de l'usine »).
// L'usine envoie un fichier Excel où chaque article a sa photo : elles restaient dans le fichier, et ce fichier, plus lourd que cinq mégaoctets, se refusait.
// Les photos de l'essai sont des carrés d'une couleur : la couleur gardée par SkanFact dit sur quel article chacune est tombée.
process.env.SKANFACT_A_VENIR = 'caisse,efacture,paiement';

import { randomBytes } from 'node:crypto';
import type { Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { classeurAvecPhotos, classeurDe, png, type PhotoDUsine } from '../classeur.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

// L'IA est là, comme en ligne ; aucun essai ne la fait lire : une facture dans un tableur se reconnaît sans elle.
const jamais = () => Promise.reject(new Error('aucun essai ne fait lire l\'IA'));
const a = atelier('photos-513', null, { ia: jamais, importIA: jamais });
afterAll(() => { process.env.SKANFACT_A_VENIR = ''; });

const ROUGE = png([200, 60, 50]), VERT = png([40, 150, 110]), BLEU = png([50, 90, 190]), JAUNE = png([230, 180, 40]);
// Deux plateaux partagent une photo (une cellule fusionnée), le tapis n'en a pas, et la première rangée porte le logo de l'usine.
const LISTE: (string | number | null)[][] = [
  ['USINE D ESSAI', null, null, null, null], ['Item No', 'Picture', 'Description', 'Qty', 'Unit price (USD)'],
  ['LN-1', null, 'Lanterne', 30, 9.5], ['PT-4', null, 'Pot en terre', 50, 2.2], ['MR-7', null, 'Miroir', 10, 12], ['PL-2', null, 'Plateau cuivre 30 cm', 6, 7], ['PL-3', null, 'Plateau cuivre 40 cm', 6, 9], ['TP-9', null, 'Tapis', 2, 31]];
const PHOTOS: PhotoDUsine[] = [{ r: 1, c: 4, image: png([30, 30, 30]) }, { r: 3, image: ROUGE }, { r: 4, image: VERT, sorte: 'wps' }, { r: 5, image: BLEU }, { r: 6, haut: 1.9, image: JAUNE }];
const FICHIER = { name: 'PI usine.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: classeurAvecPhotos(LISTE, PHOTOS, { fusions: ['B6:B7'] }) };
const TEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
// La lecture des photos est retenue tant que l'essai ne la laisse pas finir : un gros fichier, sans dépendre de la machine.
const retenir = async (p: Page) => { let laisser = (): void => undefined; const retenue = new Promise<void>((ok) => { laisser = ok; }); await p.route(/photos-fichier\.js/, async (r) => { await retenue; await r.continue(); }); return () => { laisser(); }; };
// Une colonne qu'on change pendant ce temps redessine le tableau : le bouton attend encore, et dit toujours pourquoi.
const attendEncore = async (p: Page, zone: string, bouton: string) => {
  await expect.poll(async () => net(await p.locator(bouton).innerText())).toBe('Lecture des photos…');
  const col = p.locator(`${zone} [data-col]`).first(), avant = await col.inputValue();
  for (const v of ['', avant]) {
    await col.selectOption(v);
    await expect.poll(() => p.locator(`${zone} [data-col]`).first().inputValue()).toBe(v);
    expect([await p.locator(bouton).isDisabled(), net(await p.locator(bouton).innerText())]).toEqual([true, 'Lecture des photos…']);
  }
};

const article = (id: string, code: string, label: string, plus: Obj = {}): [string, Obj] => ['catalog', { id, code, label, unitPrice: 20, unitCost: 0, vatRate: 19, unit: 'pièce', tracked: true, initialQty: 0, initialCost: 0, minStock: 0, nature: 'marchandises', ...plus }];
const chez = async (qui: string, objets: [string, Obj][], hash: string, opts: Record<string, unknown> = {}) => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets: [['suppliers', { id: 'usine', name: 'Usine d\'essai', currency: 'USD', foreign: true }], ...objets] });
  return { ...e, jeton, ...await a.ouvrir(jeton, e.ent, hash, opts) };
};
const donner = async (p: Page, sel: string, fichier = FICHIER) => { const [f] = await Promise.all([p.waitForEvent('filechooser'), p.locator(sel).first().click()]); await f.setFiles(fichier); };
const couleurs = (p: Page, sources: string[]) => p.evaluate(async (l) => Promise.all(l.map(async (s) => {
  const i = new Image(); i.src = s; await i.decode();
  const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
  const g = c.getContext('2d') as CanvasRenderingContext2D; g.drawImage(i, 0, 0);
  const [r = 0, v = 0, b = 0] = g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data;
  return `${c.width} ${([['rouge', 200, 60, 50], ['vert', 40, 150, 110], ['bleu', 50, 90, 190], ['jaune', 230, 180, 40]] as [string, number, number, number][]).find(([, x, y, z]) => Math.abs(r - x) + Math.abs(v - y) + Math.abs(b - z) < 40)?.[0] ?? `${r},${v},${b}`}`;
})), sources);
// Ce que chaque article porte chez le serveur, par son code : la couleur de sa photo, ou son icône.
const images = async (x: Awaited<ReturnType<typeof chez>>) => {
  const arts = (await x.lire()).filter((o) => o.collection === 'catalog').map((o) => o.contenu), photo = arts.filter((c) => c.photo);
  const lues = photo.length ? (await a.api('GET', `/entreprises/${x.ent}/catalogue/photos?articles=${photo.map((c) => String(c.id)).join(',')}`, x.jeton)).corps.photos as { article: string; type: string; contenu: string }[] : [];
  const vues = await couleurs(x.p, lues.map((l) => `data:${l.type};base64,${l.contenu}`));
  return Object.fromEntries(arts.map((c) => [String(c.code), c.icone ? `icône ${String(c.icone)}` : c.photo ? vues[lues.findIndex((l) => l.article === c.id)] ?? 'perdue' : '']));
};
const depots = (x: Awaited<ReturnType<typeof chez>>) => { const l: string[] = []; x.p.on('request', (r) => { if (/\/pieces-jointes(\/|$)/.test(r.url())) l.push(r.method()); }); return l; };
const TOUTES = { 'LN-1': '240 rouge', 'PT-4': '240 vert', 'MR-7': '240 bleu', 'PL-2': '240 jaune', 'PL-3': '240 jaune', 'TP-9': '' };

describe('Les photos du fichier de l\'usine (1.390.513)', () => {
  it('la facture importée met chaque photo sur son article ; celui qui avait une icône la garde ; « Annuler » reprend tout', async () => {
    const x = await chez('sonia', [article('miroir', 'MR-7', 'Miroir', { icone: 'miroir' }), article('l', 'LN-1', 'Lanterne')], '#/achat/new/usine'), { p } = x, vus = depots(x);
    await p.locator('#b-importer-lignes').waitFor({ timeout: 20_000 });
    await p.locator('#b-importer-lignes').click();
    await donner(p, '#la-fichier');
    await p.locator('#la-photos').waitFor({ timeout: 20_000 });
    expect(net(await p.locator('#la-photos-z').innerText())).toBe('4 articles ont leur photo dans ce fichier : la mettre sur leur fiche. Celui qui a déjà une image la garde.');
    // L'aperçu montre laquelle va à quelle ligne ; la formule que WPS laisse dans sa cellule ne s'y lit pas.
    await expect.poll(() => p.locator('#la-import .imp-photo img').count()).toBe(5);
    const vignettes = await p.locator('#la-import .imp-table tbody tr').evaluateAll((l) => l.map((r) => [r.querySelector('.small')?.textContent ?? '', r.querySelector<HTMLImageElement>('.imp-photo img')?.src ?? ''] as const));
    const teintes = await couleurs(p, vignettes.filter(([, s]) => s).map(([, s]) => s));
    expect([vignettes.filter(([, s]) => s).map(([n]) => n), teintes]).toEqual([['3', '4', '5', '6', '7'], ['240 rouge', '240 vert', '240 bleu', '240 jaune', '240 jaune']]);
    expect(await p.locator('#la-import').innerText()).not.toContain('DISPIMG');
    // Le texte de la ligne se lit au milieu de sa photo ; sans photo, une ligne garde sa place : les numéros restent l'un sous l'autre.
    const places = await p.locator('#la-import .imp-table tbody tr').evaluateAll((l) => l.map((r) => {
      const milieu = (b: DOMRect) => b.top + b.height / 2, texte = document.createRange(); texte.selectNodeContents((r as HTMLTableRowElement).cells[1] as HTMLElement);
      return [Math.abs(milieu(texte.getBoundingClientRect()) - milieu((r.querySelector('.imp-photo') as HTMLElement).getBoundingClientRect())) < 4, Math.round((r.querySelector('.small') as HTMLElement).getBoundingClientRect().left)] as const;
    }));
    expect([places.length, places.every(([au]) => au), new Set(places.map(([, x]) => x)).size]).toEqual([6, true, 1]);
    await x.photo('1-facture');
    await p.locator('#la-ok').click();
    await expect.poll(x.toast, { timeout: 30_000 }).toContain('6 lignes ajoutées · 4 articles créés · 4 photos');
    await expect.poll(() => images(x), { timeout: 20_000 }).toEqual({ ...TOUTES, 'MR-7': 'icône miroir' });
    // Le même fichier d'image pour deux articles n'est parti qu'une fois.
    expect(vus.filter((m) => m === 'POST').length).toBe(3);
    await p.locator('#toast button').first().click();
    await expect.poll(() => images(x)).toEqual({ 'MR-7': 'icône miroir', 'LN-1': '' });
    await expect.poll(() => vus.filter((m) => m === 'DELETE').length, { timeout: 20_000 }).toBe(3);
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);

  it('des articles déjà au catalogue, sans image : le même fichier leur met leur photo, et rien d\'autre ne change', async () => {
    const x = await chez('karim', [article('l', 'LN-1', 'Lanterne'), article('m', 'MR-7', 'Miroir', { icone: 'miroir' }), article('t', 'TP-9', 'Tapis')], '#/catalogue'), { p } = x;
    await p.locator('#imp-catalogue').waitFor({ timeout: 20_000 });
    await p.locator('#imp-catalogue').click();
    await donner(p, '#imp-fichier');
    await p.locator('#imp-photos').waitFor({ timeout: 20_000 });
    expect([net(await p.locator('#imp-photos-z').innerText()), net(await p.locator('#imp-ok').innerText())]).toEqual(['4 articles ont leur photo dans ce fichier : la mettre sur leur fiche. Celui qui a déjà une image la garde.', 'Importer 3 articles']);
    await p.locator('#imp-ok').click();
    await expect.poll(x.toast, { timeout: 30_000 }).toContain('3 articles importés');
    await expect.poll(() => images(x), { timeout: 20_000 }).toEqual({ ...TOUTES, 'MR-7': 'icône miroir' });
    // La liste montre la photo tout de suite, sans être rouverte.
    await expect.poll(() => p.locator('#list-wrap tr[data-ouvrir=l] .kt-img img').count()).toBe(1);
    // Une seconde fois : plus rien à mettre, et ça se dit.
    await p.locator('#imp-catalogue').click();
    await donner(p, '#imp-fichier');
    await p.locator('#imp-photos-gardent').waitFor({ timeout: 20_000 });
    expect([net(await p.locator('#imp-photos-gardent').innerText()), await p.locator('#imp-ok').isDisabled()]).toEqual(['Ces articles ont déjà leur image : les photos du fichier restent de côté.', true]);
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);

  it('un catalogue qui n\'attend que ses photos : « Mettre 5 photos », et « Annuler » les retire', async () => {
    // Leur coût et leur stock sont déjà là : les quantités du fichier n'ont plus rien à remplir (1.390.514).
    const deja = (id: string, code: string, nom: string, cout: number) => article(id, code, nom, { unitCost: cout, initialQty: 3, initialCost: cout });
    const x = await chez('nour', [deja('l', 'LN-1', 'Lanterne', 9), deja('p', 'PT-4', 'Pot en terre', 2), deja('m', 'MR-7', 'Miroir', 12), deja('a', 'PL-2', 'Plateau cuivre 30 cm', 7), deja('b', 'PL-3', 'Plateau cuivre 40 cm', 9), deja('t', 'TP-9', 'Tapis', 31)], '#/catalogue'), { p } = x;
    await p.locator('#imp-catalogue').waitFor({ timeout: 20_000 });
    await p.locator('#imp-catalogue').click();
    await donner(p, '#imp-fichier');
    await p.locator('#imp-photos').waitFor({ timeout: 20_000 });
    expect(net(await p.locator('#imp-ok').innerText())).toBe('Mettre 5 photos');
    // Une rangée retirée à la main : les photos ne savent plus à qui elles sont, elles se taisent ; le texte d'origine les rend.
    const texte = await p.locator('#imp-texte').inputValue();
    await p.locator('#imp-texte').fill(texte.split('\n').slice(1).join('\n'));
    await expect.poll(() => p.locator('#imp-photos').count()).toBe(0);
    await p.locator('#imp-texte').fill(texte);
    await p.locator('#imp-photos').waitFor();
    // Décochée, il n'y a plus rien à faire ; recochée, le bouton revient.
    await p.locator('#imp-photos').uncheck();
    expect(await p.locator('#imp-ok').isDisabled()).toBe(true);
    await p.locator('#imp-photos').check();
    await p.locator('#imp-ok').click();
    await expect.poll(x.toast, { timeout: 30_000 }).toContain('5 photos mises sur leurs articles');
    await expect.poll(() => images(x), { timeout: 20_000 }).toEqual(TOUTES);
    await p.locator('#toast button').first().click();
    await expect.poll(() => images(x), { timeout: 20_000 }).toEqual({ 'LN-1': '', 'PT-4': '', 'MR-7': '', 'PL-2': '', 'PL-3': '', 'TP-9': '' });
    // Un article tout en longueur (rouge aux deux bouts) tient en entier dans son carré, sur fond blanc.
    expect(await p.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 500; c.height = 100;
      const g = c.getContext('2d') as CanvasRenderingContext2D; g.fillStyle = '#2a2'; g.fillRect(0, 0, 500, 100); g.fillStyle = '#d22'; g.fillRect(0, 0, 60, 100); g.fillRect(440, 0, 60, 100);
      const b = await new Promise<Blob | null>((ok) => { c.toBlob(ok, 'image/png'); });
      const { vue } = await (window as unknown as { skanfact: { photoDuFichier: (x: Blob | null) => Promise<{ vue: string }> } }).skanfact.photoDuFichier(b);
      const i = new Image(); i.src = vue; await i.decode(); g.drawImage(i, 0, 0, 100, 100);
      const lu = (u: number, v: number) => { const [r = 0, w = 0] = g.getImageData(u, v, 1, 1).data; return r > 240 && w > 240 ? 'blanc' : r > 150 ? 'rouge' : 'vert'; };
      return [lu(4, 50), lu(50, 50), lu(95, 50), lu(50, 10)];
    })).toEqual(['rouge', 'vert', 'rouge', 'blanc']);
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);

  it('un fichier de six mégaoctets s\'ouvre, et une image illisible ne retient pas les autres', async () => {
    const x = await chez('amira', [], '#/catalogue', { serviceWorkers: 'block' }), { p } = x, laisser = await retenir(x.p);
    await p.locator('#imp-catalogue').waitFor({ timeout: 20_000 });
    await p.locator('#imp-catalogue').click();
    const lourd = classeurAvecPhotos(LISTE, [...PHOTOS, { r: 8, image: randomBytes(6 * 1048576), ext: 'jpeg' }], { fusions: ['B6:B7'] });
    expect(lourd.length).toBeGreaterThan(6 * 1048576);
    await donner(p, '#imp-fichier', { ...FICHIER, buffer: lourd });
    await attendEncore(p, '#imp-apercu', '#imp-ok');
    laisser();
    await p.locator('#imp-photos').waitFor({ timeout: 20_000 });
    expect(net(await p.locator('#imp-photos-z').innerText())).toBe('6 articles ont leur photo dans ce fichier : la mettre sur leur fiche.');
    await p.locator('#imp-ok').click();
    await expect.poll(x.toast, { timeout: 30_000 }).toContain('6 articles importés et 5 photos sur 6 : 1 image ne se lit pas');
    await expect.poll(() => images(x), { timeout: 20_000 }).toEqual(TOUTES);
    await x.cx.close();
  }, 120_000);

  it('un fichier sans photo : son aperçu reste en place sous le doigt, seul le bouton change', async () => {
    const x = await chez('selim', [], '#/catalogue'), { p } = x, fichier = { ...FICHIER, buffer: classeurDe([['Feuille', LISTE]]) };
    type Fenetre = { SkanChargerTableur: () => Promise<{ photos: (...l: unknown[]) => Promise<unknown> }>; laisser?: (() => void) | undefined; rangee?: Element | null };
    // La recherche des photos est retenue : quand elle finit, l'aperçu est là depuis un moment, et un doigt peut être dessus.
    await p.evaluate(async () => {
      const w = window as unknown as Fenetre, t = await w.SkanChargerTableur(), vrai = t.photos;
      t.photos = async (...l) => { await new Promise<void>((ok) => { w.laisser = ok; }); return vrai(...l); };
    });
    const donneSansPhoto = async (ouvre: string, choisit: string, zone: string, bouton: string, dit: string) => {
      await p.locator(ouvre).click({ timeout: 20_000 });
      await donner(p, choisit, fichier);
      await expect.poll(() => p.evaluate(() => typeof (window as unknown as Fenetre).laisser)).toBe('function');
      expect(await p.locator(bouton).isDisabled()).toBe(true);
      await p.locator(`${zone} tbody tr`).first().evaluate((r) => { const w = window as unknown as Fenetre; w.rangee = r; w.laisser?.(); w.laisser = undefined; });
      await expect.poll(async () => [await p.locator(bouton).isDisabled(), net(await p.locator(bouton).innerText())]).toEqual([false, dit]);
      expect(await p.evaluate(() => (window as unknown as Fenetre).rangee?.isConnected)).toBe(true);
    };
    await donneSansPhoto('#imp-catalogue', '#imp-fichier', '#imp-apercu', '#imp-ok', 'Importer 6 articles');
    await p.locator('#imp-ok').click();
    await expect.poll(x.toast, { timeout: 30_000 }).toContain('6 articles importés');
    await x.aller('#/achat/new/usine');
    await donneSansPhoto('#b-importer-lignes', '#la-fichier', '#la-import', '#la-ok', 'Ajouter 6 lignes');
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);

  it('la facture de l\'usine donnée au Catalogue : ses articles seuls, avec leurs photos ; puis comme un achat, celles de la feuille choisie', async () => {
    const x = await chez('hatem', [], '#/catalogue'), { p } = x;
    // La liste de colisage est devant la facture : ses photos à elle sont sur l'autre feuille.
    const deux = { ...FICHIER, buffer: classeurAvecPhotos([['PROFORMA INVOICE', null, null, null, null], ...LISTE.slice(1)], PHOTOS, { fusions: ['B6:B7'], devant: ['Colisage', [['Cartons', 'Poids'], [12, 340]]] }) };
    await p.locator('#imp-catalogue').click({ timeout: 20_000 });
    await donner(p, '#imp-ia', deux);
    await p.locator('#fx-articles').click({ timeout: 20_000 });
    await p.locator('#imp-photos').waitFor({ timeout: 20_000 });
    // Ici, le tableau est un extrait du fichier (sa première ligne est la deuxième) : chaque photo suit pourtant son article.
    const vues = await p.locator('#modal-root .imp-table tbody tr').evaluateAll((l) => l.map((r) => r.querySelector<HTMLImageElement>('.imp-photo')?.dataset.photoFichier ?? ''));
    expect(vues).toEqual(['2', '3', '4', '5', '6', '']);
    await p.locator('#imp-ok').click();
    await expect.poll(() => images(x), { timeout: 30_000 }).toEqual(TOUTES);
    // La même facture ouverte comme un achat : la fenêtre suit la feuille qu'on choisit.
    await x.aller('#/achat/new/usine');
    await p.locator('#b-importer-lignes').click({ timeout: 20_000 });
    await donner(p, '#la-fichier', deux);
    await p.locator('#la-photos-gardent').waitFor({ timeout: 20_000 });
    await p.locator('#la-feuille').selectOption('0');
    await expect.poll(() => p.locator('#la-import .imp-photo').count()).toBe(0);
    await p.locator('#la-feuille').selectOption('1');
    await expect.poll(() => p.locator('#la-import .imp-photo img').count(), { timeout: 20_000 }).toBe(5);
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);

  it('au téléphone, sur une commande : la photo se voit devant sa ligne, et rien ne déborde', async () => {
    const x = await chez('rim', [], '#/commandef/new/usine', TEL), { p } = x;
    await p.locator('#cf-importer').waitFor({ timeout: 20_000 });
    await donner2(p);
    await p.locator('#la-photos').waitFor({ timeout: 20_000 });
    await expect.poll(() => p.locator('#la-import .imp-photo img').count()).toBe(5);
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await p.locator('#la-photos').scrollIntoViewIfNeeded();
    await x.photo('2-commande-telephone');
    await p.locator('#la-ok').tap();
    await expect.poll(x.toast, { timeout: 30_000 }).toContain('6 lignes ajoutées · 6 articles créés · 5 photos');
    await expect.poll(() => images(x), { timeout: 20_000 }).toEqual(TOUTES);
    expect(x.erreurs).toEqual([]);
    await x.cx.close();
  }, 120_000);

  it('le réseau coupé en route n\'arrête pas l\'import, et une fenêtre fermée ne laisse rien', async () => {
    const x = await chez('walid', [], '#/achat/new/usine', { serviceWorkers: 'block' }), { p } = x;
    let laisse = 2, lent = 0, partis = 0, retires = 0, refus = false;
    const laisser = await retenir(p);
    await p.route(/\/pieces-jointes(\/|$)/, async (r) => {
      if (r.request().method() === 'DELETE') { retires++; return r.continue(); }
      if (refus) return r.fulfill({ status: 413, contentType: 'application/json', body: JSON.stringify({ motif: 'Il n\'y a plus de place.' }) });
      if (lent) await new Promise((ok) => { setTimeout(ok, lent); });
      if (laisse-- > 0) { partis++; return r.continue(); }
      return r.abort();
    });
    await p.locator('#b-importer-lignes').waitFor({ timeout: 20_000 });
    await p.locator('#b-importer-lignes').click();
    await donner(p, '#la-fichier');
    // Un gros fichier se lit en une ou deux secondes : le bouton attend ses photos, un clic trop rapide partait sans elles.
    await p.locator('#la-bilan').waitFor({ timeout: 20_000 });
    expect(await p.locator('#la-ok').isDisabled()).toBe(true);
    await attendEncore(p, '#la-import', '#la-ok');
    laisser();
    await p.locator('#la-photos').waitFor({ timeout: 20_000 });
    expect([await p.locator('#la-ok').isDisabled(), net(await p.locator('#la-ok').innerText())]).toEqual([false, 'Ajouter 6 lignes']);
    // La fenêtre se ferme pendant l'envoi : ni question (une colonne y a été touchée), ni ligne, ni article, et ce qui était parti se retire.
    laisse = 9; lent = 900;
    await p.locator('#la-ok').click();
    await expect.poll(async () => net(await p.locator('#la-ok').innerText())).toMatch(/^Photos : \d sur 5…$/);
    expect(await p.locator('#la-photos').evaluate((c) => !!c.closest('[inert]'))).toBe(true);
    await expect.poll(() => partis).toBeGreaterThan(0);
    await p.locator('#modal-root [data-close]').first().click();
    await p.locator('#la-import').waitFor({ state: 'detached' });
    await expect.poll(() => [retires > 0, retires === partis], { timeout: 20_000 }).toEqual([true, true]);
    expect([(await x.lire()).filter((o) => o.collection === 'catalog').length, await p.locator('#b-lines tr[data-i]').count()]).toEqual([0, await p.locator('#b-lines tr[data-i]').count()]);
    // Deux photos passent, puis plus de réseau : les lignes entrent, et le message dit ce qui manque et où le remettre.
    laisse = 2; lent = 0;
    await p.locator('#b-importer-lignes').click();
    await donner(p, '#la-fichier');
    await p.locator('#la-photos').waitFor({ timeout: 20_000 });
    await p.locator('#la-ok').click();
    await expect.poll(x.toast, { timeout: 30_000 }).toContain('6 lignes ajoutées · 6 articles créés · 2 photos sur 5 : le réseau a manqué. Pour les autres, rouvre ce fichier dans Catalogue › Importer');
    expect(await p.locator('#la-import').count()).toBe(0);
    // Le serveur refuse : c'est sa raison qui se dit, pas le réseau.
    refus = true;
    await p.locator('#b-importer-lignes').click();
    await donner(p, '#la-fichier');
    await p.locator('#la-photos').waitFor({ timeout: 20_000 });
    await p.locator('#la-ok').click();
    await expect.poll(x.toast, { timeout: 30_000 }).toContain('6 lignes ajoutées · aucune photo : Il n\'y a plus de place. Pour les autres, rouvre');
    await x.cx.close();
  }, 120_000);

  async function donner2(p: Page) {
    await p.locator('#cf-importer').tap();
    await p.locator('#la-fichier').waitFor();
    await donner(p, '#la-fichier');
  }
});
