// Un appareil photo de théâtre (1.390.400) : la page demande une vidéo, elle reçoit une toile où l'on pose un VRAI code EAN-13 dessiné. Tout le reste
// est vrai : l'écran « Scanner », le cadre, le lecteur (`plateforme/lire-codes.js` et son travailleur), la règle « deux images, puis s'éloigner ».

import path from 'node:path';
import type { BrowserContext, Page } from 'playwright-core';
import { expect } from 'vitest';
import { ean13 } from '../../banc/codes-barres/vues.ts';
import { jour, net, PHOTOS, type Artisan, type Ecran, type monterTelephone } from './outils-telephone.ts';

type Toile = { __poser: (x: { largeurs: number[]; texte: string; teinte: number } | null) => void; __refus: string; __pistes: MediaStreamTrack[]; __lampe: boolean | null };

/** @param lampe l'appareil photo de ce téléphone a une lampe. */
export async function camera(cx: BrowserContext, { lampe = false } = {}) {
  await cx.addInitScript((avecLampe) => {
    const w = window as unknown as Toile;
    const toile = document.createElement('canvas'); toile.width = 720; toile.height = 1280;
    const d = toile.getContext('2d') as CanvasRenderingContext2D;
    let pose: Parameters<Toile['__poser']>[0] = null, i = 0;
    const dessiner = () => {
      i++;
      const g = d.createLinearGradient(0, 0, 720, 1280); g.addColorStop(0, '#8a7762'); g.addColorStop(1, '#4c4136'); d.fillStyle = g; d.fillRect(0, 0, 720, 1280);
      d.fillStyle = `rgba(255,255,255,${0.02 * (i % 2)})`; d.fillRect(0, 0, 720, 1280); // une image vivante n'est jamais deux fois la même
      if (!pose) return;
      // On vise : le code vient au milieu du cadre de l'écran, comme une main le ferait.
      const c = document.querySelector('#scanner-photo .sp-cadre')?.getBoundingClientRect(), v = document.querySelector('#scanner-photo video')?.getBoundingClientRect();
      let cx = 360, cy = 340, l = 420, ht = 200;
      if (c?.width && v?.width) {
        const k = Math.max(v.width / 720, v.height / 1280);
        cx = (c.left + c.width / 2 - v.left - (v.width - 720 * k) / 2) / k; cy = (c.top + c.height / 2 - v.top - (v.height - 1280 * k) / 2) / k; l = (c.width * 0.8) / k; ht = (c.height * 0.62) / k;
      }
      // Le carton et son étiquette.
      d.fillStyle = '#0003'; d.fillRect(cx - l * 0.72, cy - ht * 1.05, l * 1.5, ht * 3.2);
      d.fillStyle = `hsl(${pose.teinte} 38% 38%)`; d.fillRect(cx - l * 0.75, cy - ht * 1.1, l * 1.5, ht * 3.2);
      d.fillStyle = `hsl(${pose.teinte} 38% 32%)`; d.fillRect(cx - l * 0.75, cy + ht * 1.1, l * 1.5, ht);
      d.fillStyle = '#f7f7f3'; d.fillRect(cx - l / 2, cy - ht / 2, l, ht);
      const m = (l * 0.84) / pose.largeurs.reduce((a, b) => a + b, 0); let x = cx - l * 0.42;
      d.fillStyle = '#15181a'; pose.largeurs.forEach((n, k) => { if (k % 2 === 0) d.fillRect(x, cy - ht * 0.42, n * m, ht * 0.66); x += n * m; });
      d.font = `${Math.round(ht * 0.14)}px Arial`; d.textAlign = 'center'; d.fillText(pose.texte, cx, cy + ht * 0.42);
    };
    dessiner(); setInterval(dessiner, 60);
    w.__poser = (x) => { pose = x; dessiner(); };
    w.__refus = ''; w.__pistes = []; w.__lampe = avecLampe ? false : null;
    navigator.mediaDevices.getUserMedia = async () => {
      if (w.__refus) throw new DOMException('non', w.__refus);
      const flux = toile.captureStream(15), piste = flux.getVideoTracks()[0] as MediaStreamTrack;
      w.__pistes.push(piste);
      piste.getCapabilities = () => (avecLampe ? { torch: true } : {}) as MediaTrackCapabilities;
      piste.applyConstraints = async (c) => { const a = (c?.advanced ?? [])[0] as { torch?: boolean } | undefined; if (a && 'torch' in a) w.__lampe = !!a.torch; };
      return flux;
    };
  }, lampe);
}
const teinteDe = (code: string) => [...code].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
/** Pose un article devant l'appareil (ses douze ou treize chiffres), ou l'enlève. */
export const poser = (p: Page, code: string | null) => {
  const c = code ? ean13(code.slice(0, 12)) : null;
  if (c && code && code.length === 13 && c.texte.replace(/\D/g, '') !== code) throw new Error(`${code} n'est pas un EAN-13`);
  return p.evaluate((x) => { (window as unknown as Toile).__poser(x); }, c && { largeurs: c.largeurs, texte: c.texte, teinte: teinteDe(code ?? '') });
};
export const refuser = (p: Page, nom: string) => p.evaluate((n) => { (window as unknown as Toile).__refus = n; }, nom);
/** Les appareils photo encore allumés, et la lampe. */
export const allumes = (p: Page) => p.evaluate(() => (window as unknown as Toile).__pistes.filter((x) => x.readyState === 'live').length);
export const lampeAllumee = (p: Page) => p.evaluate(() => (window as unknown as Toile).__lampe);

/** Montre un article, attend qu'il soit lu (ou refusé), puis l'éloigne assez longtemps pour qu'il puisse recompter. */
export async function montrer(p: Page, code: string, { refus = false, photo }: { refus?: boolean; photo?: () => Promise<unknown> } = {}) {
  const vue = p.locator('#scanner-photo');
  await vue.locator('xpath=self::*[not(contains(concat(" ",@class," ")," lu ")) and not(contains(concat(" ",@class," ")," non "))]').waitFor({ timeout: 8_000 });
  await poser(p, code);
  await p.locator(`#scanner-photo.${refus ? 'non' : 'lu'}`).waitFor({ timeout: 10_000 });
  await photo?.();
  await poser(p, null);
  await p.waitForTimeout(1_300);
}
/** Ce que dit le panneau, sans ses boutons. */
export const panneau = async (p: Page) => net(await p.locator('#scanner-photo .sp-bas').innerText());
export const mot = async (p: Page) => net(await p.locator('#scanner-photo .sp-mot').innerText());
export const liste = (p: Page) => p.locator('#scanner-photo .sp-liste button').allInnerTexts().then((l) => l.map(net));
export const etatScan = async (p: Page) => net(await p.locator('#scanner-photo .sp-etat').innerText().catch(() => ''));
/** L'appareil photo déjà permis sur ce téléphone : l'écran « Montre un code-barres » ne se redit pas. */
export const dejaPermis = (cx: BrowserContext) => cx.addInitScript(() => { try { localStorage.setItem('skanfact.scanner', 'oui'); } catch { /* page vide */ } });
export const attendreLaVisee = (p: Page) => expect.poll(() => mot(p), { timeout: 15_000 }).toBe('Place le code dans le cadre');

// ── Le magasin des deux essais du scanner (scanner-photo, scanner-photo-pages) ──
export const ROBINET = '6191002004517', VIS = '6194123700887', COLLE = '3760020501037', INCONNU = '6190000000019', GRAND: Ecran = { largeur: 390, hauteur: 844, doigt: true };
type Obj = Record<string, unknown>;
const article = (id: string, label: string, code: string, plus: Obj = {}): [string, Obj] => ['catalog', { id, label, code, unit: 'u', unitPrice: 48.739, unitCost: 31, vatRate: 19, tracked: true, initialQty: 24, initialCost: 31, initialDate: jour(-40), minStock: 5, ...plus }];
const ligne = (itemId: string, label: string, qty: number, unitPrice: number, plus: Obj = {}) => ({ itemId, label, qty, unit: 'u', unitPrice, vatRate: 19, ...plus });
const commande = [ligne('robinet', 'Robinet mélangeur Sanitar', 12, 31), ligne('vis', 'Vis inox 6 × 40, boîte de 100', 20, 4), ligne('teflon', 'Ruban téflon 12 m', 6, 1)];
export const MAGASIN: [string, Obj][] = [
  ['suppliers', { id: 'f1', name: 'Sanitar Distribution', createdAt: jour(-60) }], ['clients', { id: 'c1', name: 'Hôtel Les Palmiers' }],
  article('robinet', 'Robinet mélangeur Sanitar', ROBINET, { famille: 'Robinetterie' }), article('vis', 'Vis inox 6 × 40, boîte de 100', VIS, { unitPrice: 7.143, initialQty: 6, minStock: 20, famille: 'Visserie' }),
  article('teflon', 'Ruban téflon 12 m', '', { unitPrice: 2, initialQty: 3, minStock: 0 }), article('colle', 'Colle PVC 50 ml', COLLE, { unitPrice: 6 }), article('perceuse', 'Perceuse 18 V', '', { unitPrice: 380, initialQty: 0, serialized: true, warrantyMonths: 24, famille: 'Outillage' }),
  ['supplierOrders', { id: 'o1', number: 'BCF-2026-001', status: 'envoyée', date: jour(-6), expectedDate: jour(-1), supplierId: 'f1', currency: 'DT', exchangeRate: 1, withoutVat: false, discount: 0, createdAt: 10, lines: commande }],
  ['receptions', { id: 'rec1', number: '', status: 'brouillon', date: jour(), supplierId: 'f1', orderId: 'o1', orderNumber: 'BCF-2026-001', currency: 'DT', notes: '', lines: commande.map((l, i) => ({ ...l, ligneCommande: i })) }],
];
type Telephone = Awaited<ReturnType<typeof monterTelephone>>;
/** Ouvre une page avec l'appareil photo de théâtre : il se pose par une première page du même téléphone, avant celle qu'on regarde. */
export async function ouvrirAvecCamera(t: Telephone, a: Artisan, hash: string, { ecran = GRAND, permis = true, sombre = false, lampe = false, garde = false } = {}) {
  const r = await t.ouvrir(a, '#/dashboard', ecran, { sombre, garde });
  await camera(r.cx, { lampe }); if (permis) await dejaPermis(r.cx);
  await r.p.reload(); await r.p.locator('#view h1').first().waitFor({ timeout: 30_000 }); await t.plusTard(r.p);
  if (hash !== '#/dashboard') { await r.p.evaluate((h) => { location.hash = h; }, hash); await r.p.waitForTimeout(700); }
  return { ...r, photo: (nom: string) => r.p.screenshot({ path: path.join(PHOTOS, `scanner-${nom}.png`), animations: 'disabled' }) };
}
