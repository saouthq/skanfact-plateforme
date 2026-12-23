// 1.390.399 (Skander, 23/12/2026) — Ce qu'un vendeur sans le stock renvoie d'une unité (`C.serieVendue`) : la pièce qui la fait sortir,
// posée sur la version du serveur ; ce que l'écran a pu changer d'autre ne part pas.
import { expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as { serieVendue: (avant: string, apres: string) => string | null };
const unite = (plus: Record<string, unknown> = {}) => ({ id: 'a1', itemId: 'pc', serial: 'A1', status: 'stock', outDocId: '', outDate: '', clientId: '', warrantyMonths: 0, ...plus });
const part = (avant: Record<string, unknown>, apres: Record<string, unknown>) => { const r = C.serieVendue(JSON.stringify(avant), JSON.stringify(apres)); return r === null ? null : JSON.parse(r) as unknown; };
const vendue = { status: 'vendu', outDocId: 'f1', outDate: '2026-12-23', clientId: 'c1', warrantyMonths: 12 };

it('la pièce qui fait sortir l\'unité part ; un champ retouché par l\'écran reste celui du serveur', () => {
  expect(part(unite(), unite(vendue))).toEqual(unite(vendue));
  expect(part(unite({ notes: 'boîte abîmée' }), unite({ ...vendue, serial: 'AUTRE', nouveau: 1 }))).toEqual(unite({ notes: 'boîte abîmée', ...vendue }));
  expect(part(unite(vendue), unite({ warrantyMonths: 12 }))).toEqual(unite({ warrantyMonths: 12 }));
  // Rien de vendu n'a changé : la version du serveur, telle quelle, et donc aucun envoi.
  expect(part(unite(), unite({ serial: 'AUTRE' }))).toEqual(unite());
});
it('un état du stock ne part pas : hors service, retournée, « chez le client » sans pièce', () => {
  for (const x of [{ status: 'hs' }, { status: 'retour' }, { status: 'vendu', clientId: 'c1' }, { status: 'stock', outDocId: 'f1' }]) expect(part(unite(), unite(x)), JSON.stringify(x)).toBeNull();
  for (const x of [{ status: 'hs' }, { status: 'vendu', clientId: 'c1' }]) expect(part(unite(x), unite(vendue)), JSON.stringify(x)).toBeNull();
});
