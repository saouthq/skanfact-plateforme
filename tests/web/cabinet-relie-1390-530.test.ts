// (02/01/2027) Le Cabinet revu page par page avec un client relié qui a cinq ans d'activité. Ce que l'œil a vu, et que rien ne tenait :
//   - la coche de « Tout le monde a sa réponse » était grise sur vert, et les trois filtres de la boîte touchaient le bord de la colonne ;
//   - le même client portait « EE » dans son dossier et « ED » dans ses messages ;
//   - « Exercice 2026 · 164 pièces » à côté de « 150 pièces en 2026 » : le premier comptait les écritures ;
//   - « L'état du stock de Entreprise… » ; dans une boîte vide, le paragraphe à gauche de son bouton ; « MOIS » collé à sa liste ; trois tableaux d'une même liasse, trois
//     colonnes « Rubrique ».
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { monterTelephone, net, photo } from './outils-telephone.ts';

describe('le Cabinet, avec un client relié de cinq ans', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, ent: string, cab: { jeton: string; cabinet: string };
  beforeAll(async () => {
    t = await monterTelephone('relie');
    const a = await t.artisan([]);
    ent = a.ent;
    // Cinq ans d'activité s'écrivent d'un coup : sur une machine occupée, plus que les trente secondes de patience de `t.api`.
    const exemple = await fetch(`${t.serveur.adresse}/v1/entreprises/${ent}/exemple`, { method: 'POST', headers: { authorization: `Bearer ${a.jeton}` }, signal: AbortSignal.timeout(180_000) });
    expect(exemple.status).toBe(200);
    cab = await t.comptable(a, true, ['comptabilite', 'declarations', 'saisie_achats']);
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  const ouvrir = async (largeur: number, hash: string) => {
    const d = largeur < 800, cx = await t.navigateur.newContext({ viewport: { width: largeur, height: d ? 844 : 1000 }, deviceScaleFactor: 1, isMobile: d, hasTouch: d, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('cab.visites', '{"proposer":false}'); } }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await t.plusTard(p);
    return { cx, p, erreurs };
  };
  const aller = async (p: Page, hash: string, ou: string) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.locator(ou).first().waitFor({ timeout: 20_000 }); };
  // Une page qui relit ses listes se redessine : un élément déjà retiré mesure zéro et n'a plus de couleur. On mesure donc d'un seul geste, et on reprend tant qu'un élément manque.
  const boites = async (p: Page, ...ou: string[]) => {
    let lues: { gauche: number; droite: number; haut: number; bas: number; milieu: number }[] = [];
    await expect.poll(async () => {
      lues = await p.evaluate((l) => l.map((s) => { const r = document.querySelector(s)?.getBoundingClientRect() ?? new DOMRect(); return { gauche: r.left, droite: r.right, haut: r.top, bas: r.bottom, milieu: r.left + r.width / 2 }; }), ou);
      return lues.every((b) => b.droite > b.gauche);
    }, { timeout: 10_000 }).toBe(true);
    return lues;
  };

  it('ses messages : la coche se voit, les filtres s\'alignent sur la recherche, et le client porte les lettres de son dossier', async () => {
    for (const largeur of [1440, 390]) {
      const { cx, p, erreurs } = await ouvrir(largeur, '#/messages');
      await p.locator('[data-msg-calme]').waitFor({ timeout: 20_000 });
      const coche = () => p.evaluate(() => { const c = document.querySelector('.msg-calme-ic'), s = c?.querySelector('svg'); return c && s ? [getComputedStyle(s).color, getComputedStyle(c).backgroundColor === 'rgb(255, 255, 255)' ? 'sur blanc' : 'sur sa couleur'] : []; });
      await expect.poll(coche, { message: String(largeur) }).toEqual(['rgb(255, 255, 255)', 'sur sa couleur']);
      const [champ, filtre, barre] = await boites(p, '.msg-liste-champ', '.msg-filtres .msg-filtre', '.msg-liste-chercher');
      if (!champ || !filtre || !barre) throw new Error('la boîte n\'a ni recherche ni filtres');
      expect(Math.abs(filtre.gauche - champ.gauche), `${String(largeur)} : ${String(filtre.gauche)} sous ${String(champ.gauche)}`).toBeLessThan(2);
      // Au téléphone, un trait sépare la recherche des filtres : ils ne se posent pas dessus.
      expect(filtre.haut - barre.bas).toBeGreaterThanOrEqual(largeur < 800 ? 6 : 0);
      const lettres = net(await p.locator('.msg-dossier .msg-avatar').first().innerText());
      await aller(p, `#/dossier/${ent}`, '#view .marque-s');
      expect([lettres, net(await p.locator('#view .marque-s').first().innerText())]).toEqual(['EE', 'EE']);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);

  it('ses livres : le classeur compte comme son titre, et chaque page dit et range ce qu\'elle a à dire', async () => {
    const an = new Date(`${new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })}T12:00:00Z`).getUTCFullYear() - 1;
    const { cx, p, erreurs } = await ouvrir(1440, `#/dossier/${ent}/classeur`);
    const annee = (a: number) => p.locator(`.cl-arbre .cl-a-t[data-cl-an="${String(a)}"]`).first();
    await expect.poll(() => annee(an).innerText().then(net).catch(() => ''), { timeout: 20_000 }).toMatch(/\d/);
    await annee(an).click();
    const titre = async () => /(?:^|\n)([\d\u202f]+) pièces en (\d{4})/.exec(await p.locator('#view').innerText())?.slice(1) ?? [];
    await expect.poll(async () => (await titre())[1], { timeout: 20_000 }).toBe(String(an));
    // L'année ouverte compte les pièces de ses douze mois, comme le titre ; celles que la page n'a pas lues disent leurs écritures.
    await expect.poll(async () => net(await annee(an).innerText())).toBe(net(`Exercice ${String(an)} ${(await titre())[0] ?? '?'} pièces`));
    expect(net(await annee(an - 1).innerText())).toMatch(new RegExp(`^Exercice ${String(an - 1)} \\d+ écritures$`));

    const C = `#/dossier/${ent}/comptabilite`;
    await aller(p, `${C}/inventaire/${String(an)}`, '#iv-demander');
    expect(net(await p.locator('#iv-demander h2').innerText())).toMatch(/^L'état du stock d'Entreprise d'essai de Mongi Trabelsi/);
    for (const [page, ou] of [['inventaire', '#c-livres .empty'], ['recherche', '#c-livres .empty']] as const) {
      await aller(p, `${C}/${page}/${String(an)}`, ou);
      await expect.poll(() => p.locator('#cp-titre').innerText().then(net)).toBe(page === 'inventaire' ? 'Inventaire' : 'Recherche');
      const [vide, phrase] = await boites(p, ou, `${ou} p`);
      expect(Math.abs((phrase?.milieu ?? 0) - (vide?.milieu ?? 999)), page).toBeLessThan(2);
    }
    await photo(p, 'relie-recherche');
    await aller(p, `${C}/declaration/${String(an)}`, '#dc-mois');
    const mot = await p.locator('#dc-mois').evaluate((x) => { const g = document.createRange(); g.selectNode(x.previousSibling as Node); return x.getBoundingClientRect().left - g.getBoundingClientRect().right; });
    expect(mot).toBeGreaterThanOrEqual(6);
    await aller(p, `${C}/liasse/${String(an)}`, '#c-livres th:text-is("Rubrique")');
    const colonnes = await p.locator('#c-livres thead tr').evaluateAll((l) => l.filter((r) => (r.textContent ?? '').includes('Rubrique')).map((r) => [...r.children].map((c) => Math.round(c.getBoundingClientRect().left))));
    expect(colonnes.length).toBeGreaterThanOrEqual(3);
    expect(new Set(colonnes.map((c) => c.join(' '))).size, JSON.stringify(colonnes)).toBe(1);

    // Un onglet cliqué change d'écran sur place, sans redessiner la page : le titre et le fil le suivent.
    const dit = async () => [net(await p.locator('#cp-titre').innerText()), net(await p.locator('#cp-fil').innerText())];
    await p.locator('#c-tabs [data-tab="exercice"]').click();
    await expect.poll(dit).toEqual(['Exercice', 'Comptabilité › Déclarer et clôturer']);
    await p.locator('#c-groupes [data-groupe="saisir"]').click();
    await expect.poll(async () => (await dit())[1]).toBe('Comptabilité › Saisir');
    await p.locator('#c-tabs [data-tab="banque"]').click();
    await expect.poll(dit).toEqual(['Banque', 'Comptabilité › Saisir']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
