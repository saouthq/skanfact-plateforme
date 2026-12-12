// L'horloge de l'essai (1.390.225, 12/12/2026, docs/essai-semaine.md) : sur un serveur d'ESSAI qui a une boîte d'essai
// (serveur/boite-essai.ts), les agents qui jouent des mois en quelques heures avancent le jour du serveur. Sans elle, le
// serveur restait au 12/12/2026 : l'exercice ne se clôturait pas, janvier ne se validait pas, un chèque n'arrivait
// jamais à son échéance.
//
// L'horloge avance d'un nombre de JOURS entiers, jamais en arrière ; le nombre se garde dans la base (0252), et survit
// aux redémarrages. Le programme décale son propre `Date` (tout ce qui lit « maintenant » le suit : les gestes, les
// sessions, les échéances), la base le reçoit dans chaque transaction (`app.decalage_jours`, serveur/base.ts), et
// l'écran le lit à son ouverture (web/public/plateforme/horloge.js). Le code d'une application d'authentification se
// vérifie à l'heure VRAIE (serveur/totp.ts) : le téléphone de l'agent, lui, n'avance pas.
//
// La route se lit sans session : `GET /v1/essai/horloge` rend le jour du serveur ; `POST /v1/essai/horloge`
// ({ "jour": "AAAA-MM-JJ" }) l'avance, avec le jeton de la boîte d'essai (en-tête `x-boite-essai`), d'un pas borné
// (SKANFACT_HORLOGE_PAS, « jours/minutes »). Sans boîte d'essai
// (la production), aucune des deux n'existe, et le décalage vaut zéro.

import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { enTantQue, fixerDecalageBase } from './base.ts';
import { jetonValide } from './boite-essai.ts';

const JOUR_MS = 86_400_000;
const VraiDate = Date;
let jours = 0;

/** Le décalage en jours (zéro hors d'un essai). */
export const joursDecales = (): number => jours;

// Le `Date` du programme, décalé. Une date construite à partir d'une valeur reste cette valeur ; seul « maintenant »
// avance. Le prototype est le même : `instanceof Date` reste vrai.
function poser(n: number): void {
  jours = n;
  fixerDecalageBase(n);
  if (n === 0) { globalThis.Date = VraiDate; return; }
  const d = n * JOUR_MS;
  const Decale = function (this: unknown, ...a: unknown[]) {
    if (!new.target) return new VraiDate(VraiDate.now() + d).toString();
    return a.length ? new (VraiDate as unknown as new (...x: unknown[]) => Date)(...a) : new VraiDate(VraiDate.now() + d);
  } as unknown as DateConstructor;
  Object.defineProperties(Decale, {
    prototype: { value: VraiDate.prototype },
    now: { value: () => VraiDate.now() + d },
    UTC: { value: VraiDate.UTC },
    parse: { value: VraiDate.parse },
  });
  globalThis.Date = Decale;
}

/** Remet l'horloge à l'heure (la fin d'un essai, d'un test). */
export function remettreALHeure(): void { poser(0); }

/** Le jour de Tunis, AAAA-MM-JJ, de l'horloge décalée. */
export function jourDeLHorloge(): string {
  return new VraiDate(VraiDate.now() + jours * JOUR_MS).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
}

async function lire(pool: pg.Pool): Promise<number> {
  return enTantQue(pool, null, async (tx) => Number((await tx.query<{ n: number }>('select socle.horloge_essai_lire() n')).rows[0]?.n ?? 0));
}

/** Au démarrage d'un serveur d'essai : l'horloge reprend où l'essai l'a laissée. */
export async function reprendreLHorloge(pool: pg.Pool): Promise<void> { poser(await lire(pool)); }

// (1.390.230, Skander, 12/12/2026 : « le but n'est pas d'aller dix ans en avant, c'est de tester tout comme un utilisateur,
// tous les jours ») Le pas de l'horloge : au plus `jours` jours d'un coup, et pas avant `minutes` minutes VRAIES depuis
// le dernier pas. Deux agents avaient joué un an en vingt minutes. Sans pas (null) : libre, comme dans les tests.
export type PasHorloge = { jours: number; minutes: number };
let dernierPas = 0;

export function routeHorlogeEssai(app: FastifyInstance, pool: pg.Pool, jeton: string, pas: PasHorloge | null = null): void {
  dernierPas = 0;
  app.get('/v1/essai/horloge', async (_requete, reponse) => {
    reponse.header('cache-control', 'no-store');
    return { jours, jour: jourDeLHorloge() };
  });
  app.post('/v1/essai/horloge', async (requete, reponse) => {
    if (!jetonValide(jeton, requete.headers['x-boite-essai'])) return reponse.code(404).send({ erreur: 'introuvable' });
    const jour = (requete.body as { jour?: unknown } | null)?.jour;
    if (typeof jour !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(jour) || Number.isNaN(VraiDate.parse(`${jour}T00:00:00Z`))) {
      return reponse.code(400).send({ erreur: 'jour', attendu: 'AAAA-MM-JJ' });
    }
    // Le nombre de jours entre le jour vrai de Tunis et le jour demandé.
    const vrai = new VraiDate(VraiDate.now()).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
    const n = Math.round((VraiDate.parse(`${jour}T00:00:00Z`) - VraiDate.parse(`${vrai}T00:00:00Z`)) / JOUR_MS);
    if (n < jours) return reponse.code(409).send({ erreur: 'recul', jour: jourDeLHorloge() });
    if (n > 3660) return reponse.code(400).send({ erreur: 'trop_loin', auPlus: 3660 });
    if (pas && n > jours) {
      if (n - jours > pas.jours) return reponse.code(429).send({ erreur: 'pas_trop_grand', auPlus: pas.jours, jour: jourDeLHorloge() });
      const reste = dernierPas + pas.minutes * 60_000 - VraiDate.now();
      if (reste > 0) return reponse.code(429).send({ erreur: 'trop_tot', minutes: Math.ceil(reste / 60_000), jour: jourDeLHorloge() });
    }
    await enTantQue(pool, null, (tx) => tx.query('select socle.horloge_essai_avancer($1)', [n]));
    if (n > jours) dernierPas = VraiDate.now();
    poser(n);
    reponse.header('cache-control', 'no-store');
    return { jours, jour: jourDeLHorloge() };
  });
}
