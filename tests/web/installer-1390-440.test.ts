// L'application installée (1.390.440 ; docs/telephone.md, « Installer SkanFact »). Ce que le navigateur seul sait faire est joué par
// l'essai : la demande d'installation (`beforeinstallprompt`), le mode « installée », le partage du téléphone. Ce que SkanFact en
// fait est le vrai : la carte de « Plus », le mode d'emploi, « Envoyer… » après un fichier, les raccourcis de l'icône.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { immobile, IPHONE, jour, monterTelephone, ORDINATEUR, photo, RACINE, touchable, type Artisan, type Ecran } from './outils-telephone.ts';

let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
const POMME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const FETHI = { id: 'c-fethi', name: 'Fethi Gharbi', address: 'Ariana', matricule: '1234567L/A/M/000' };
type Joue = { titre: string; url?: string; noms: string[]; types: string[]; tailles: number[] };

beforeAll(async () => {
  t = await monterTelephone('installer');
  a = await t.artisan([['clients', FETHI]]);
  await t.emettre(a, { id: 'f1', type: 'facture', clientId: FETHI.id, clientSnapshot: FETHI, date: jour(), dueDate: jour(30), lines: [{ label: 'Pose', qty: 1, unitPrice: 500, vatRate: 19 }] }, FETHI, '595.000');
}, 240_000);
afterAll(async () => { await t.fermer(); });

/** Un appareil : son nom, ce qu'il sait partager, installée ou non ; la session gardée (« mon appareil »), sauf `poste` d'un autre. */
async function appareil(adresse: string, ecran: Ecran, qui: { agent?: string; installee?: boolean; poste?: boolean; partage?: boolean; jeton?: string } = {}) {
  const cx = await t.navigateur.newContext({ viewport: { width: ecran.largeur, height: ecran.hauteur }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: ecran.doigt, hasTouch: ecran.doigt, ...(qui.agent ? { userAgent: qui.agent } : {}) });
  await cx.addInitScript(({ jeton, ent, poste, installee, partage, pomme }) => {
    if (!location.protocol.startsWith('http')) return;
    (poste ? sessionStorage : localStorage).setItem('skanfact.jeton', jeton);
    sessionStorage.setItem('skanfact.essai_tel_quel', ent);
    const w = window as unknown as Record<string, unknown>;
    w.__partages = [];
    if (installee) {
      const vrai = window.matchMedia.bind(window);
      window.matchMedia = (q) => vrai(q.includes('display-mode: standalone') ? 'all' : q);
    }
    if (pomme) Object.defineProperty(navigator, 'standalone', { value: installee, configurable: true });
    const nav = navigator as unknown as Record<string, unknown>;
    nav.canShare = partage ? () => true : undefined;
    nav.share = partage ? async (d: ShareData) => { (w.__partages as unknown[]).push({ titre: d.title, url: d.url, noms: (d.files ?? []).map((f) => f.name), types: (d.files ?? []).map((f) => f.type), tailles: (d.files ?? []).map((f) => f.size) }); } : undefined;
  }, { jeton: qui.jeton ?? a.jeton, ent: a.ent, poste: !!qui.poste, installee: !!qui.installee, partage: qui.partage !== false, pomme: qui.agent === POMME });
  const p = await cx.newPage();
  const erreurs: string[] = [];
  p.on('pageerror', (x) => erreurs.push(x.message));
  await p.goto(`${t.serveur.adresse}${adresse}`);
  return { cx, p, erreurs };
}
const entreprise = async (hash: string, ecran: Ecran, qui: Parameters<typeof appareil>[2] = {}) => {
  const d = await appareil(`/v10/?e=${a.ent}${hash}`, ecran, qui);
  await d.p.locator('#view h1').first().waitFor({ timeout: 30_000 });
  await t.plusTard(d.p);
  return d;
};
const plus = async (p: Page) => { await p.locator('.sb-onglets [data-rail=plus], .sb-onglets button').last().tap(); await p.locator('.sb-plus').waitFor(); await immobile(p.locator('.sb-plus h4').first()); };
const fenetre = (p: Page) => p.locator('.sb-voile .sb-raccourcis');
/** Le navigateur propose d'installer : la demande qu'il donne à la page, et ce que la page en fait. */
const proposer = (p: Page) => p.evaluate(() => {
  const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: () => { (window as unknown as { __demandes: number }).__demandes = ((window as unknown as { __demandes?: number }).__demandes ?? 0) + 1; return Promise.resolve(); }, userChoice: Promise.resolve({ outcome: 'accepted' }) });
  window.dispatchEvent(e);
  return e.defaultPrevented;
});
const partages = (p: Page) => p.evaluate(() => (window as unknown as { __partages: Joue[] }).__partages);

describe('Proposer de l\'installer', () => {
  it('Android : une carte en haut de « Plus », le geste du navigateur, et « non » la range dans « Mon compte »', async () => {
    const { cx, p, erreurs } = await entreprise('#/accueil', IPHONE, { agent: ANDROID });
    await plus(p);
    const carte = p.locator('.sb-plus .plus-installer');
    expect(await carte.textContent()).toContain('SkanFact sur ton écran d\'accueil');
    expect(await p.locator('.sb-plus').getByText('Installer SkanFact', { exact: true }).count(), 'une seule porte à la fois').toBe(0);
    await photo(p, 'installer-plus');
    // Le navigateur n'a rien proposé : le mode d'emploi, que « Retour » ferme sans quitter la page.
    await carte.getByRole('button', { name: 'Installer', exact: true }).tap();
    await fenetre(p).waitFor();
    expect(await fenetre(p).textContent()).toContain('Installer l\'application');
    await expect.poll(() => p.evaluate(() => !!(history.state as Record<string, unknown> | null)?.skCran), { timeout: 15_000 }).toBe(true);
    await p.goBack();
    await expect.poll(() => fenetre(p).count(), { timeout: 5_000 }).toBe(0);
    expect(p.url()).toContain('#/accueil');
    // Il l'a proposé : le même bouton ouvre sa demande, sans rien par-dessus.
    expect(await proposer(p), 'la bannière du navigateur ne s\'affiche pas toute seule').toBe(true);
    await plus(p);
    await carte.getByRole('button', { name: 'Installer', exact: true }).tap();
    await expect.poll(() => p.evaluate(() => (window as unknown as { __demandes?: number }).__demandes)).toBe(1);
    expect(await fenetre(p).count()).toBe(0);
    // « Non » : la carte s'en va pour de bon, la ligne reste dans « Mon compte ».
    await plus(p);
    const non = p.locator('.sb-plus [data-plus=pas-installer]');
    expect(await non.evaluate((e) => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); })).toBeGreaterThanOrEqual(44);
    expect(await touchable(non)).toBe(true);
    await non.tap();
    await expect.poll(() => p.locator('.sb-plus .plus-installer').count()).toBe(0);
    expect(await p.locator('.sb-plus [data-plus=installer]').textContent()).toContain('Installer SkanFact');
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await plus(p);
    expect(await p.locator('.sb-plus .plus-installer').count(), 'le « non » se garde').toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('iPhone : le mode d\'emploi dit Partager puis « Sur l\'écran d\'accueil »', async () => {
    const { cx, p } = await entreprise('#/accueil', IPHONE, { agent: POMME });
    await plus(p);
    await p.locator('.sb-plus .plus-installer').getByRole('button', { name: 'Installer', exact: true }).tap();
    await fenetre(p).waitFor();
    const pas = await fenetre(p).locator('li').allTextContents();
    expect(pas).toHaveLength(3);
    expect(pas[0]).toContain('Partager');
    expect(pas[1]).toContain('Sur l\'écran d\'accueil');
    const boite = await fenetre(p).evaluate((e) => { const r = e.getBoundingClientRect(); return { gauche: r.left, droite: document.documentElement.clientWidth - r.right, bas: innerHeight - r.bottom }; });
    expect(Math.min(boite.gauche, boite.droite, boite.bas)).toBeGreaterThanOrEqual(12);
    await photo(p, 'installer-iphone');
    await fenetre(p).getByRole('button', { name: 'Compris' }).tap();
    await expect.poll(() => fenetre(p).count()).toBe(0);
    await cx.close();
  }, 90_000);

  it('Installée, ou sur le poste de quelqu\'un d\'autre : rien ne se propose', async () => {
    for (const qui of [{ agent: ANDROID, installee: true }, { agent: POMME, installee: true }, { agent: POMME, poste: true }]) {
      const { cx, p } = await entreprise('#/accueil', IPHONE, qui);
      await plus(p);
      expect(await p.locator('.sb-plus .champ-cherche').count()).toBe(1);
      expect(await p.locator('.sb-plus [data-plus=installer], .sb-plus .plus-installer').count(), JSON.stringify(qui).slice(-40)).toBe(0);
      await cx.close();
    }
  }, 120_000);

  it('À l\'ordinateur : Réglages › L\'application, quand le navigateur sait le faire ; au Cabinet, le menu du nom', async () => {
    const { cx, p } = await entreprise('#/parametres', ORDINATEUR);
    await p.locator('#rg-tete').waitFor();
    const ligne = p.locator('#set-installer');
    await ligne.waitFor({ state: 'attached' });
    await p.evaluate(() => { const v = document.querySelector<HTMLElement>('#set-installer')?.closest<HTMLElement>('[data-pane]')?.dataset.pane; document.querySelector<HTMLElement>(`#set-tabs [data-tab="${v}"]`)?.click(); });
    expect(await ligne.isVisible(), 'rien à montrer tant que le navigateur ne propose rien').toBe(false);
    await proposer(p);
    await expect.poll(() => ligne.isVisible()).toBe(true);
    await ligne.click();
    await expect.poll(() => p.evaluate(() => (window as unknown as { __demandes?: number }).__demandes)).toBe(1);
    await expect.poll(() => ligne.isVisible(), { message: 'installée : la ligne s\'en va' }).toBe(false);
    await cx.close();

    const c = await t.comptable(a, false);
    const cab = await appareil(`/v10/cabinet/?c=${c.cabinet}#/dossiers`, ORDINATEUR, { jeton: c.jeton });
    await cab.p.locator('#view h1, .page-head h1').first().waitFor({ timeout: 30_000 });
    await t.plusTard(cab.p);
    const moi = async () => { await cab.p.locator('#b-moi').click(); await cab.p.locator('.sb-moi').waitFor(); };
    await moi();
    expect(await cab.p.locator('.sb-moi [data-moi=installer]').count()).toBe(0);
    await cab.p.keyboard.press('Escape');
    await proposer(cab.p);
    await moi();
    await cab.p.locator('.sb-moi [data-moi=installer]').click();
    await expect.poll(() => cab.p.evaluate(() => (window as unknown as { __demandes?: number }).__demandes)).toBe(1);
    await cab.cx.close();
  }, 150_000);
});

describe('Un fichier fait au téléphone', () => {
  it('Android : le PDF se télécharge, et le message porte « Envoyer… », qui donne le PDF au téléphone', async () => {
    const { cx, p, erreurs } = await entreprise('#/doc/f1', IPHONE, { agent: ANDROID });
    const attendu = p.waitForEvent('download', { timeout: 60_000 });
    await p.locator('#pdf').tap();
    const nom = (await attendu).suggestedFilename();
    expect(nom).toMatch(/\.pdf$/);
    const bouton = p.locator('#toast-envoyer');
    await bouton.waitFor({ timeout: 10_000 });
    expect(await bouton.textContent()).toBe('Envoyer…');
    await immobile(bouton);
    expect(await touchable(bouton)).toBe(true);
    await photo(p, 'installer-envoyer');
    // Il reste plus longtemps qu'un message ordinaire : on lit, on choisit.
    await p.waitForTimeout(7_500);
    expect(await bouton.isVisible(), 'huit secondes plus tard, il est encore là').toBe(true);
    await bouton.tap();
    await expect.poll(async () => (await partages(p)).length).toBe(1);
    const [envoi] = await partages(p);
    expect([envoi?.noms, envoi?.types]).toEqual([[nom], ['application/pdf']]);
    expect(envoi?.tailles[0]).toBeGreaterThan(1_000);
    expect(await p.locator('#toast.show').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('iPhone installé : rien ne se télécharge, le fichier se donne', async () => {
    const { cx, p } = await entreprise('#/doc/f1', IPHONE, { agent: POMME, installee: true });
    let telecharge = 0;
    p.on('download', () => { telecharge++; });
    await p.locator('#pdf').tap();
    await fenetre(p).waitFor({ timeout: 60_000 });
    expect(await fenetre(p).textContent()).toContain('Ton fichier est prêt');
    expect(await fenetre(p).locator('.sb-fen-nom').textContent()).toMatch(/\.pdf$/);
    await p.waitForTimeout(1_000);
    expect(await p.locator('#toast.show').count(), 'aucun « PDF enregistré » : rien ne l\'est').toBe(0);
    await photo(p, 'installer-fichier-iphone');
    await fenetre(p).locator('[data-envoyer]').tap();
    await expect.poll(async () => (await partages(p)).map((x) => x.types)).toEqual([['application/pdf']]);
    await expect.poll(() => fenetre(p).count()).toBe(0);
    expect(telecharge).toBe(0);
    await cx.close();
  }, 120_000);

  it('Le lien d\'un client : « Envoyer… » au doigt, « Copier » d\'abord à la souris', async () => {
    const ouvrirLien = async (p: Page) => {
      await p.locator('#more-btn').click();
      await p.getByRole('menuitem', { name: /^Lien pour le client/ }).or(p.getByRole('button', { name: 'Lien pour le client…', exact: true })).first().click();
      await p.locator('#lc-creer').click();
      await p.locator('#lc-adresse').waitFor({ timeout: 15_000 });
    };
    const tel = await entreprise('#/doc/f1', IPHONE, { agent: ANDROID });
    await ouvrirLien(tel.p);
    expect(await tel.p.locator('.lc-lien .btn-primary').allTextContents(), 'un seul bouton principal').toEqual(['Envoyer…']);
    await photo(tel.p, 'installer-lien');
    await tel.p.locator('#lc-envoyer').tap();
    const adresse = await tel.p.locator('#lc-adresse').inputValue();
    await expect.poll(async () => (await partages(tel.p)).map((x) => x.url)).toEqual([adresse]);
    await tel.cx.close();
    const ordi = await entreprise('#/doc/f1', ORDINATEUR);
    await ouvrirLien(ordi.p);
    expect(await ordi.p.locator('.lc-lien .btn-primary').allTextContents()).toEqual(['Copier']);
    expect(await ordi.p.locator('#lc-envoyer').count()).toBe(0);
    await ordi.cx.close();
  }, 150_000);
});

describe('Ouverte par son icône', () => {
  const parLIcone = (p: Page, adresse: string) => p.evaluate((x) => { setTimeout(() => { location.href = x; }, 0); }, adresse);
  it('« Nouvelle facture » et « Caisse » ouvrent leur page, même si le cabinet s\'est ouvert en dernier', async () => {
    const manifeste = JSON.parse(fs.readFileSync(path.join(RACINE, 'web/public/manifest.webmanifest'), 'utf8')) as { id: string; start_url: string; shortcuts: Array<{ name: string; url: string }> };
    expect([manifeste.id, manifeste.start_url]).toEqual(['/', '/']);
    const ou: Record<string, string> = { 'Nouvelle facture': '#/doc/new/facture', Caisse: '#/caisse' };
    expect(manifeste.shortcuts.map((x) => x.name)).toEqual(Object.keys(ou));
    // La même personne tient un cabinet, ouvert en dernier.
    await t.api('POST', '/cabinets', a.jeton, { nom: 'Cabinet de Mongi' });
    const cab = ((await t.api('GET', '/moi', a.jeton)).cabinets as Array<{ id: string }>)[0];
    expect(cab?.id).toBeTruthy();
    for (const r of manifeste.shortcuts) {
      // Une page du site qui ne fait rien : une adresse inconnue rend l'entrée, qui part d'elle-même vers le cabinet avant l'icône (rouge chez GitHub le 28/12).
      const { cx, p } = await appareil('/manifest.webmanifest', IPHONE, { agent: ANDROID });
      await p.evaluate((id) => { localStorage.setItem('skanfact.entreprise', id); }, String(cab?.id));
      // L'entrée redirige aussitôt : `goto`, qui attend SA page (même au plus tôt), échoue quand la redirection le devance (deux fois rouge chez GitHub le
      // 28/12/2026). L'icône, elle, n'attend rien : elle ouvre l'adresse, et c'est l'arrivée qui compte.
      await parLIcone(p, r.url);
      await expect.poll(() => p.url(), { timeout: 30_000, message: r.name }).toContain(`/v10/?e=${a.ent}`);
      await expect.poll(() => p.evaluate(() => location.hash), { timeout: 30_000 }).toBe(ou[r.name]);
      await cx.close();
    }
    // Une adresse inconnue n'ouvre rien de particulier.
    const { cx, p } = await appareil('/manifest.webmanifest', IPHONE, { agent: ANDROID });
    await parLIcone(p, '/?ouvrir=../../ailleurs');
    await expect.poll(() => p.url(), { timeout: 30_000 }).toMatch(/\/v10\//);
    expect(p.url()).not.toContain('ailleurs');
    await cx.close();
  }, 200_000);

  it('Ses icônes existent, à leur taille, et les trois pages les nomment', async () => {
    const manifeste = await (await fetch(`${t.serveur.adresse}/manifest.webmanifest`)).json() as { icons: Array<{ src: string; sizes: string }>; shortcuts: Array<{ icons: Array<{ src: string; sizes: string }> }>; screenshots?: Array<{ src: string; sizes: string }> };
    const taille = async (src: string) => { const o = Buffer.from(await (await fetch(t.serveur.adresse + src)).arrayBuffer()); return o.subarray(1, 4).toString() === 'PNG' ? `${o.readUInt32BE(16)}x${o.readUInt32BE(20)}` : 'pas une image'; };
    for (const i of [...manifeste.icons, ...manifeste.shortcuts.flatMap((x) => x.icons), ...(manifeste.screenshots ?? [])]) expect(await taille(i.src), i.src).toBe(i.sizes);
    for (const page of ['/', '/v10/', '/v10/cabinet/']) {
      const html = await (await fetch(t.serveur.adresse + page)).text();
      expect(html, page).toMatch(/rel="manifest" href="\/manifest\.webmanifest[?"]/);
      const src = /rel="apple-touch-icon" href="([^"]+)"/.exec(html)?.[1] ?? '';
      expect(await taille(src), page).toBe('180x180');
    }
  });

  it('Le haut de l\'écran suit la page, claire ou sombre', async () => {
    const { cx, p } = await entreprise('#/accueil', IPHONE, { agent: ANDROID });
    const lu = () => p.evaluate(() => [document.querySelector('meta[name="theme-color"]')?.getAttribute('content'), getComputedStyle(document.body).backgroundColor]);
    const [clair, fond] = await lu();
    expect(clair).toBe(fond);
    await p.evaluate(() => { document.body.classList.add('dark'); document.body.style.background = 'rgb(10, 20, 30)'; });
    await expect.poll(async () => (await lu())[0]).toBe('rgb(10, 20, 30)');
    await cx.close();
  }, 60_000);
});
