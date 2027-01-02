// « Un bouton pressé reste pressé » (web/public/v10/placement.js) rattrape le clic d'un bouton refait entre l'appui et le relâché, quand son jumeau se
// reconnaît sans doute possible. Un écran qui a de quoi ne pas le refaire garde son propre garde-fou : il sert quand le voisinage change, et là rien
// ne rattrape. Regarder le clic ne prouve donc plus ce garde-fou-là ; on regarde le bouton lui-même, au relâché.
import type { Locator } from 'playwright-core';

type Fenetre = typeof window & { __bouton?: { ancien: Element; tient: boolean | null } };

// Le geste (un clic, un toucher) sur un bouton, et si c'est bien le même qui est là au relâché.
export async function boutonTenu(bouton: Locator, geste: (b: Locator) => Promise<void>): Promise<boolean> {
  await bouton.evaluate((el) => {
    const f = window as Fenetre, b: { ancien: Element; tient: boolean | null } = { ancien: el, tient: null };
    f.__bouton = b;
    window.addEventListener('mouseup', () => { b.tient = b.ancien.isConnected; }, { capture: true, once: true });
  });
  await geste(bouton);
  return bouton.page().evaluate(() => (window as Fenetre).__bouton?.tient === true);
}
