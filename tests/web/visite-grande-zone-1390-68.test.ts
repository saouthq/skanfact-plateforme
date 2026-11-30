// (1.390.68) La découverte au téléphone : « Les clients » et « Les fournisseurs » éclairaient leur liste de cartes
// tout en bas de l'écran, sous la barre d'onglets — l'anneau à 547 px pour une barre à 580. La page se redessine
// APRÈS le premier défilement et se remet en haut ; le moteur ne reprenait qu'une cible entièrement hors de l'écran,
// et la liste dépassait encore de 33 px. Une zone plus haute que ce qui reste d'écran, redescendue dans les trois
// premières secondes, se reprend (deux fois au plus) : son haut est éclairé, la bulle se pose dessous.
// Le moteur seul, sur une page faite pour lui.

import fs from 'node:fs';
import { chromium, type Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('une liste plus haute que l\'écran du téléphone (1.390.68)', () => {
  let navigateur: Browser;
  beforeAll(async () => { navigateur = await chromium.launch(); }, 60_000);
  afterAll(async () => { await navigateur?.close(); });

  const jouer = async (texte: string, ...remises: number[]) => {
    const p = await navigateur.newPage({ viewport: { width: 390, height: 664 } });
    await p.setContent(`<!doctype html><html><body style="margin:0;height:3300px">
      <div id="liste" style="position:absolute;top:553px;left:16px;width:358px;height:2462px;background:#eee">Les cartes</div>
      <nav style="position:fixed;bottom:0;left:0;right:0;height:84px;background:#fff"><button style="position:absolute;left:170px;top:-20px;width:50px;height:50px">+</button></nav>
    </body></html>`);
    await p.addStyleTag({ content: fs.readFileSync('web/public/v10/style.css', 'utf8') });
    await p.addScriptTag({ content: fs.readFileSync('web/public/v10/visite.js', 'utf8') });
    await p.evaluate(({ texte, remises }) => {
      // La page qui se redessine après le premier défilement et se remet en haut (la liste des clients au téléphone),
      // une fois ou deux (un onglet qui se pose, puis son contenu).
      for (const ms of remises) setTimeout(() => window.scrollTo(0, 0), ms);
      (window as unknown as { Visite: { lancer: (v: object) => void } }).Visite.lancer({ id: 't', titre: 'T', etapes: [{ cible: '#liste', zone: '#liste', cote: 'dessus', titre: 'Les clients', texte }] });
    }, { texte, remises });
    await p.waitForTimeout(2400);
    const m = await p.evaluate(() => {
      const a = (document.querySelector('#visite-anneau') as HTMLElement).getBoundingClientRect();
      const b = (document.querySelector('#visite-bulle') as HTMLElement).getBoundingClientRect();
      return { a: { top: a.top, bottom: a.bottom }, b: { top: b.top, bottom: b.bottom }, nav: (document.querySelector('nav') as HTMLElement).getBoundingClientRect().top };
    });
    await p.close();
    return m;
  };

  for (const [nom, texte] of [
    ['une phrase courte', 'Tes clients, et <b>ce que chacun te doit</b>. Une ligne ouvre sa fiche.'],
    ['une phrase longue', 'Ceux à qui tu achètes. Leur fiche porte leur matricule et leur RIB, et dit ce que tu leur dois encore. Une carte ouvre sa fiche ; « ••• » porte les autres gestes.'],
  ] as const) {
    it(`le haut de la liste est éclairé, au-dessus de la barre, la bulle dessous — ${nom}`, async () => {
      const m = await jouer(texte);
      expect(m.a.top).toBeLessThan(200);
      expect(m.a.bottom).toBeLessThanOrEqual(m.nav - 8);
      expect(m.b.top).toBeGreaterThanOrEqual(m.a.bottom - 2);
    }, 30_000);
  }

  it('et encore quand la page se remet en haut après le premier défilement', async () => {
    const m = await jouer('Tes clients, et <b>ce que chacun te doit</b>. Une ligne ouvre sa fiche.', 200);
    expect(m.a.top).toBeLessThan(200);
    expect(m.a.bottom).toBeLessThanOrEqual(m.nav - 8);
    expect(m.b.top).toBeGreaterThanOrEqual(m.a.bottom - 2);
  }, 30_000);

  it('et quand elle se remet en haut deux fois (l\'onglet, puis son contenu)', async () => {
    const m = await jouer('Ton comptable tient tes livres <b>ici même</b> : il lit tes écritures à jour, et valide tes mois.', 200, 900);
    expect(m.a.top).toBeLessThan(200);
    expect(m.a.bottom).toBeLessThanOrEqual(m.nav - 8);
    expect(m.b.top).toBeGreaterThanOrEqual(m.a.bottom - 2);
  }, 30_000);
});
