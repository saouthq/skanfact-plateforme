// (1.390.455 ; docs/leger.md) La recherche ouverte (Ctrl K) avant que le dossier soit arrivé : vue par un essai qui refaisait son
// geste trop vite, vraie pour toute personne à la connexion lente. Elle restait vide ; elle se relit, et garde ce qu'on a tapé.
import { expect, it } from 'vitest';
import { atelier } from './atelier-ventes.ts';

const a = atelier('recherche-avant-chargement-1390-455');

it('la recherche ouverte pendant que le dossier arrive se remplit toute seule, et garde ce qu\'on tape', async () => {
  const moi = await a.personne('presse');
  const e = await a.entreprise(moi.jeton, { objets: [['clients', { id: 'c1', name: 'Pâtisserie Sidi Mahrez' }], ['clients', { id: 'c2', name: 'Quincaillerie du Lac' }]], regles: {}, societe: { setupDone: true, managerName: 'Sarra' } });
  const { p, erreurs } = await a.ouvrir(moi.jeton, e.ent, '#/clients');
  let laisser = () => {};
  const attente = new Promise<void>((ok) => { laisser = ok; });
  await p.route('**/dossier-v10**', async (r) => { await attente; await r.continue(); });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.locator('#nav-search').waitFor({ timeout: 20_000 });
  await expect.poll(async () => { await p.keyboard.press('Control+k'); return p.locator('#pal-q').count(); }, { timeout: 15_000, interval: 300 }).toBe(1);
  await p.locator('#pal-q').fill('sidi mah');
  const resultats = () => p.locator('#palette-root #pal-res').innerText();
  expect(await resultats()).toContain('Ton dossier arrive…');
  expect(await resultats()).not.toContain('Pâtisserie Sidi Mahrez');
  laisser();
  await expect.poll(resultats, { timeout: 20_000 }).toContain('Pâtisserie Sidi Mahrez');
  expect(await resultats()).not.toContain('Quincaillerie du Lac');
  expect(await p.locator('#pal-q').inputValue()).toBe('sidi mah');
  expect(await p.locator('#pal-q').evaluate((x) => x === document.activeElement)).toBe(true);
  // Et la personne continue d'écrire là où elle en était.
  await p.keyboard.type('rez');
  await p.keyboard.press('Enter');
  await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toContain('/client/');
  expect(erreurs).toEqual([]);
}, 90_000);
