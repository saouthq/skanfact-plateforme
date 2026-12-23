// (1.390.67) La visite au téléphone, jouée comme un premier visiteur : « Dans un devis : les lignes » amenait les lignes
// au bas de la fenêtre, sous le pied collé de la pièce (le total, « Facturer ce devis », « Facture d'acompte… »). L'anneau
// entourait les boutons du pied, et la bulle parlait de lignes que personne ne voyait. Le moteur ne comptait que la
// hauteur de la fenêtre : il mesure maintenant ce qui colle au bas de l'écran — la barre d'onglets, puis le pied de la
// pièce, qui se pose APRÈS le premier défilement — et centre la cible dans ce qui reste.
// Le moteur seul, sur une page faite pour lui : la règle ne dépend d'aucun écran de SkanFact.

import fs from 'node:fs';
import { chromium, type Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('la visite et ce qui colle au bas de l\'écran (1.390.67)', () => {
  let navigateur: Browser;
  beforeAll(async () => { navigateur = await chromium.launch(); }, 60_000);
  afterAll(async () => { await navigateur?.close(); });

  // (1.390.389) Au téléphone, la cible se place désormais en face de sa bulle (`viserAuDoigt`) ; un écran large garde le
  // centrage au-dessus de la bande : les deux se jouent.
  const jouer = async (avecPied: boolean, retard: number, large = 390) => {
    const p = await navigateur.newPage({ viewport: { width: large, height: 664 } });
    await p.setContent(`<!doctype html><html><body style="margin:0;height:3000px">
      <div id="cible" style="position:absolute;top:1500px;left:20px;width:350px;height:178px;background:#eee">Les lignes</div>
      <nav style="position:fixed;bottom:0;left:0;right:0;height:84px;background:#fff"><button style="position:absolute;left:170px;top:-20px;width:50px;height:50px">+</button></nav>
    </body></html>`);
    await p.addStyleTag({ content: fs.readFileSync('web/public/v10/style.css', 'utf8') });
    await p.addScriptTag({ content: fs.readFileSync('web/public/v10/visite.js', 'utf8') });
    await p.evaluate(({ avecPied, retard }) => {
      const poser = () => { const f = document.createElement('div'); f.id = 'pied'; f.style.cssText = 'position:fixed;left:0;right:0;bottom:84px;height:223px;background:#cde'; document.body.append(f); };
      if (avecPied) { if (retard) setTimeout(poser, retard); else poser(); }
      (window as unknown as { Visite: { lancer: (v: object) => void } }).Visite.lancer({ id: 't', titre: 'T', etapes: [{ cible: '#cible', cote: 'dessus', titre: 'Dans un devis : les lignes', texte: 'Ce que tu vends, une ligne par rangée : la désignation, son total, et « quantité × prix » dessous. <b>Touche une ligne</b> pour la changer ; <b>« Ajouter une ligne »</b> la reprend du catalogue. Le total se calcule tout seul.' }] });
    }, { avecPied, retard });
    await p.waitForTimeout(1800);
    const m = await p.evaluate(() => ({
      cible: (document.querySelector('#cible') as HTMLElement).getBoundingClientRect().toJSON() as DOMRect,
      pied: document.querySelector('#pied')?.getBoundingClientRect().top ?? 0,
      nav: (document.querySelector('nav') as HTMLElement).getBoundingClientRect().top,
      bulle: document.querySelector('#visite-bulle')?.getBoundingClientRect().height ?? 0,
    }));
    await p.close();
    return m;
  };

  it('la cible se centre au-dessus d\'un pied collé déjà là', async () => {
    for (const large of [390, 1280]) {
      const m = await jouer(true, 0, large);
      expect(m.cible.top).toBeGreaterThanOrEqual(40);
      expect(m.cible.bottom).toBeLessThanOrEqual(m.pied - 8);
    }
  }, 30_000);

  it('et au-dessus d\'un pied qui se pose après le premier défilement', async () => {
    for (const large of [390, 1280]) {
      const m = await jouer(true, 150, large);
      expect(m.cible.top).toBeGreaterThanOrEqual(40);
      expect(m.cible.bottom).toBeLessThanOrEqual(m.pied - 8);
    }
  }, 30_000);

  it('sans pied, la cible reste au-dessus de la barre d\'onglets', async () => {
    const m = await jouer(false, 0);
    expect(m.cible.top).toBeGreaterThanOrEqual(40);
    expect(m.cible.bottom).toBeLessThanOrEqual(m.nav - 8);
  }, 30_000);
});
