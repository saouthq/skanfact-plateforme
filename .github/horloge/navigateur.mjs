// Chargé avant les essais par .github/horloge/essais.sh. Le navigateur garde sa vraie horloge (sous libfaketime, il rampe) ; seule la date que lisent les pages
// avance, du même nombre d'heures que la base et le serveur.
import { createRequire } from 'node:module';
import path from 'node:path';
const pw = createRequire(path.join(process.cwd(), 'package.json'))('playwright-core');
const pas = Number(process.env.HORLOGE_MS);
const plusTard = `(() => { const Vraie = Date, d = ${pas}; if (Vraie.__plusTard) return;
  class Date2 extends Vraie { constructor(...a) { if (a.length) super(...a); else super(Vraie.now() + d); } static now() { return Vraie.now() + d; } }
  Date2.__plusTard = true; globalThis.Date = new Proxy(Date2, { apply: () => new Date2().toString() }); })();`;
const lancer = pw.chromium.launch.bind(pw.chromium), garder = pw.chromium.launchPersistentContext.bind(pw.chromium);
const sansDecalage = (options) => Object.fromEntries(Object.entries({ ...process.env, ...(options.env ?? {}) }).filter(([v]) => !['LD_PRELOAD', 'FAKETIME', 'NODE_OPTIONS'].includes(v)));
// Un navigateur au profil gardé (l'application fermée puis rouverte) se lance d'un autre appel, qui prend les mêmes précautions.
pw.chromium.launchPersistentContext = async (profil, options = {}) => {
  const c = await garder(profil, { ...options, env: sansDecalage(options) });
  await c.addInitScript(plusTard);
  return c;
};
pw.chromium.launch = async (options = {}) => {
  const navigateur = await lancer({ ...options, env: sansDecalage(options) });
  const [contexte, page] = [navigateur.newContext.bind(navigateur), navigateur.newPage.bind(navigateur)];
  navigateur.newContext = async (x) => { const c = await contexte(x); await c.addInitScript(plusTard); return c; };
  navigateur.newPage = async (x) => { const p = await page(x); await p.addInitScript(plusTard); return p; };
  return navigateur;
};
