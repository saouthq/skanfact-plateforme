// Un bouton pressé reste pressé, même redessiné (02/01/2027 ; web/public/v10/placement.js ; docs/cabinet.md, « Les fenêtres »). Une page qui se relit d'elle-même pendant
// qu'on appuie remplace le bouton : le navigateur n'a plus à qui donner le clic, et rien ne se passe. Le clic va au même bouton, redessiné ; au moindre doute, il ne part pas.
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { atelier } from './atelier-ventes.ts';

const REGLE = path.join(import.meta.dirname, '../../web/public/v10/placement.js');
type Fen = Window & { clics: string[]; poser: (html: string) => void };

describe('un bouton pressé, redessiné avant le relâché', () => {
  let navigateur: Browser, p: Page;
  beforeAll(async () => {
    navigateur = await chromium.launch();
    p = await navigateur.newPage({ viewport: { width: 900, height: 700 } });
    await p.setContent('<style>body { margin: 0; font: 16px sans-serif } .modal-bg { position: fixed; inset: 0; background: #0006 } .modal { background: #fff; margin: 200px 40px }</style><div id="vue"></div><div id="modal-root"></div>');
    await p.addScriptTag({ path: REGLE });
    await p.evaluate(() => {
      const w = window as unknown as Fen;
      w.clics = [];
      // Chaque geste écrit qui l'a reçu : son repère, et la ligne où il est.
      w.poser = (html) => {
        const v = document.getElementById('vue') as HTMLElement;
        v.innerHTML = html;
        v.querySelectorAll<HTMLElement>('[data-g]').forEach((b) => { b.onclick = () => { w.clics.push(`${b.dataset.g} ${b.closest('tr')?.cells[0]?.textContent ?? ''}`.trim()); }; });
        // Une liste de suggestions choisit dès l'appui : elle a déjà agi.
        v.querySelectorAll<HTMLElement>('[data-m]').forEach((b) => { b.onmousedown = () => { w.clics.push('choisi'); }; });
      };
    });
  }, 60_000);
  afterAll(async () => { await navigateur?.close(); });

  const poser = (html: string) => p.evaluate((h) => { const w = window as unknown as Fen; w.clics = []; w.poser(h); }, html);
  // Appuyer sur `sel`, laisser la page faire, relâcher sans bouger (ou après avoir bougé de `dx`) : ce qui a reçu le clic.
  const presser = async (sel: string, pendant: (p: Page) => Promise<unknown>, dx = 0) => {
    const b = await p.locator(sel).first().boundingBox();
    if (!b) throw new Error(`${sel} ne se voit pas`);
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.mouse.move(x, y); await p.mouse.down();
    await pendant(p);
    if (dx) await p.mouse.move(x + dx, y);
    await p.mouse.up();
    await p.evaluate(() => new Promise((ok) => setTimeout(ok, 30)));
    return p.evaluate(() => (window as unknown as Fen).clics);
  };
  const redessiner = (html: string) => (q: Page) => q.evaluate((h) => { (window as unknown as Fen).poser(h); }, html);

  const SEUL = '<div><button data-g="enregistrer" id="ok">Enregistrer</button> <button data-g="annuler">Annuler</button></div>';
  const lignes = (...noms: string[]) => `<table><tbody>${noms.map((n) => `<tr data-g="ligne"><td>${n}</td><td><button data-g="supprimer">Supprimer</button></td></tr>`).join('')}</tbody></table>`;

  it('le clic va au même bouton redessiné, une seule fois ; un clic ordinaire ne compte pas deux fois', async () => {
    await poser(SEUL);
    expect(await presser('#ok', redessiner(SEUL))).toEqual(['enregistrer']);
    await poser(SEUL);
    expect(await presser('#ok', async () => undefined)).toEqual(['enregistrer']);
    // Redessiné plus bas qu'il n'était : c'est lui qu'on a pressé, pas ce qui est venu à sa place.
    await poser(SEUL);
    expect(await presser('#ok', redessiner(`<p style="height: 120px">Une phrase de plus.</p>${SEUL}`))).toEqual(['enregistrer']);
    // Le même bouton, poussé plus bas par une phrase qui paraît quand on quitte une case : dans la page comme dans une fenêtre.
    await poser(SEUL);
    expect(await presser('#ok', (q) => q.evaluate(() => { document.getElementById('vue')?.insertAdjacentHTML('afterbegin', '<p style="height: 120px">Le total manque.</p>'); }))).toEqual(['enregistrer']);
  });

  it('dans une liste, le bouton de la même ligne, où qu\'elle soit passée ; la ligne partie, aucune autre ne paie pour elle', async () => {
    await poser(lignes('Lanterne', 'Plateau', 'Miroir'));
    expect(await presser('tr:nth-child(2) button', redessiner(lignes('Nouvelle', 'Lanterne', 'Plateau', 'Miroir')))).toContain('supprimer Plateau');
    await poser(lignes('Lanterne', 'Plateau'));
    expect(await presser('tr:nth-child(2) button', redessiner(lignes('Lanterne')))).toEqual([]);
    // La ligne elle-même se presse aussi (elle ouvre sa fiche).
    await poser(lignes('Lanterne', 'Plateau', 'Miroir'));
    expect(await presser('tr:nth-child(3) td:first-child', redessiner(lignes('Nouvelle', 'Lanterne', 'Plateau', 'Miroir')))).toEqual(['ligne Miroir']);
  });

  it('au moindre doute, rien ne part : deux pareils, un autre texte, un bouton éteint, une fenêtre venue par-dessus, la main qui a bougé', async () => {
    const deux = '<div><button data-g="a">Valider</button></div><div><button data-g="a">Valider</button></div>';
    await poser('<div><button data-g="a">Valider</button></div>');
    expect(await presser('button', redessiner(deux))).toEqual([]);
    const loin = (nom: string) => `<div><p>${'Une longue explication. '.repeat(30)}</p><button data-g="a">${nom}</button></div>`;
    await poser(loin('Enregistrer'));
    expect(await presser('button', redessiner(loin('Supprimer')))).toEqual([]);
    // Le même mot, à côté d'un autre nom : ce n'est plus le même geste.
    const pres = (nom: string) => `<div><b>${nom}</b> <button data-g="retirer">Retirer</button></div>`;
    await poser(pres('Lanterne'));
    expect(await presser('button', redessiner(pres('Miroir')))).toEqual([]);
    await poser(SEUL);
    expect(await presser('#ok', redessiner(SEUL.replace('id="ok"', 'id="ok" disabled')))).toEqual([]);
    await poser(SEUL);
    expect(await presser('#ok', (q) => q.evaluate((h) => { (window as unknown as Fen).poser(h); (document.getElementById('modal-root') as HTMLElement).innerHTML = '<div class="modal-bg"><div class="modal"><h2>Une question</h2></div></div>'; }, SEUL))).toEqual([]);
    await p.evaluate(() => { (document.getElementById('modal-root') as HTMLElement).innerHTML = ''; });
    await poser(SEUL);
    expect(await presser('#ok', redessiner(SEUL), 9)).toEqual([]);
    // Ce qu'on tape dans la ligne compte : deux lignes vides d'une saisie ne se confondent pas.
    const saisie = (...l: string[]) => `<table><tbody>${l.map((v) => `<tr><td></td><td><input value="${v}"></td><td><button data-g="ôter">✕</button></td></tr>`).join('')}</tbody></table>`;
    await poser(saisie('12', '35'));
    expect(await presser('tr:nth-child(2) button', redessiner(saisie('12')))).toEqual([]);
  });

  it('ce qui a déjà agi à l\'appui n\'agit pas deux fois, et toucher une case ne presse pas sa ligne', async () => {
    const choix = '<div><button data-m data-g="clic">Hôtel Marhaba</button></div>';
    await poser(choix);
    expect(await presser('button', redessiner(choix))).toEqual(['choisi']);
    const ligne = '<table><tbody><tr data-g="ligne"><td>Lanterne</td><td><input value="12"></td></tr></tbody></table>';
    await poser(ligne);
    expect(await presser('input', redessiner(ligne))).toEqual([]);
  });

  it('deux fenêtres qui ont le même bouton : celui de la seconde ne reçoit pas le clic donné à la première', async () => {
    const fenetre = (titre: string) => `<div class="modal-bg"><div class="modal"><h2>${titre}</h2><div><button data-g="oui" id="ok">Oui</button></div></div></div>`;
    await poser(fenetre('Garder ce client ?'));
    expect(await presser('#ok', redessiner(fenetre('Supprimer ce client ?')))).toEqual([]);
    await poser(fenetre('Garder ce client ?'));
    expect(await presser('#ok', redessiner(fenetre('Garder ce client ?')))).toEqual(['oui']);
  });

  it('une case à cocher, redessinée sous la souris, se coche une fois', async () => {
    const cases = '<label><input type="checkbox" name="tva"> Avec la TVA</label>';
    await poser(cases);
    await presser('input', redessiner(cases));
    expect(await p.locator('input').isChecked()).toBe(true);
  });
});

describe('dans l\'application de l\'entreprise', () => {
  const a = atelier('presse');
  it('« Nouvelle facture », pressé pendant que la page se redessine, ouvre la facture', async () => {
    const { jeton } = await a.personne('selma'), { ent } = await a.entreprise(jeton, { societe: { name: 'Atelier de la Médina' } });
    const { p, cx, erreurs } = await a.ouvrir(jeton, ent, '#/factures');
    const bouton = p.getByRole('button', { name: 'Nouvelle facture' }).first();
    await bouton.waitFor({ timeout: 20_000 });
    const b = await bouton.boundingBox();
    await p.mouse.move((b?.x ?? 0) + (b?.width ?? 0) / 2, (b?.y ?? 0) + (b?.height ?? 0) / 2);
    await bouton.evaluate((x) => { (x as HTMLElement & { ancien?: boolean }).ancien = true; });
    await p.mouse.down();
    await p.evaluate(() => { window.dispatchEvent(new HashChangeEvent('hashchange')); });
    await expect.poll(() => p.getByRole('button', { name: 'Nouvelle facture' }).first().evaluate((x) => (x as HTMLElement & { ancien?: boolean }).ancien ?? false), { timeout: 15_000 }).toBe(false);
    await p.mouse.up();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toMatch(/^#\/doc\/new\/facture/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);
});
