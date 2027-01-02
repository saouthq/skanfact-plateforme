// Intercepter les demandes d'une page DÉJÀ ouverte (02/01/2027). `page.route` rend la main avant que le navigateur ait remis à la page de quoi passer par lui : la
// demande partie aussitôt va au serveur, sans même que Playwright la voie (une fois sur trente avec le navigateur de GitHub, mesuré sur 405 pages). Un essai qui
// intercepte puis agit dans la foulée passe par ici ; celui qui intercepte avant d'ouvrir la page, ou qui clique d'abord, n'en a pas besoin.
import type { Page, Route } from 'playwright-core';
import { expect } from 'vitest';

const SONDE = '**/v1/interception-prise';   // sous /v1/ : le service des écrans (web/public/sw.js) ne s'en occupe pas

export async function intercepter(p: Page, motif: string | RegExp, geste: (r: Route) => unknown): Promise<void> {
  await p.route(motif, geste);
  const rendre = (r: Route) => r.fulfill({ body: 'prise' });
  await p.route(SONDE, rendre);
  await expect.poll(() => p.evaluate(() => fetch('/v1/interception-prise', { cache: 'no-store' }).then((r) => r.text(), () => '')), { interval: 5, timeout: 5_000 }).toBe('prise');
  await p.unroute(SONDE, rendre);
}
