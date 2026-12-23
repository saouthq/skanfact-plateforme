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
it('deux personnes changent la même unité : sa sortie est d\'un bloc, et la fenêtre nomme le numéro et la pièce qui l\'a perdu', () => {
  const M = C as unknown as { mergeData: (a: unknown, b: unknown, c: unknown) => { data: { serials: Record<string, unknown>[] }; conflicts: { label: string }[] } };
  const dossier = (u: Record<string, unknown>, ecrit = 0) => ({ company: { name: 'Informatique Ben Yedder' }, serials: [u], documents: [{ id: 'f1', type: 'facture', status: 'brouillon', number: '', lines: [], payments: [] }], ...(ecrit ? { syncWrittenAt: ecrit } : {}) });
  // Le magasinier la met hors service pendant qu'un commercial la choisit : elle est hors service, sans pièce.
  const hs = M.mergeData(dossier(unite(vendue)), dossier(unite({ status: 'hs', notes: 'écran cassé' }), Date.now()), dossier(unite()));
  expect(hs.data.serials[0]).toMatchObject({ status: 'hs', outDocId: '', clientId: '', notes: 'écran cassé' });
  expect(hs.conflicts.map((c) => c.label)).toEqual(['A1, choisi aussi sur Facture (brouillon)']);
  // Deux vendeurs : celui du serveur la garde, entière.
  const deux = M.mergeData(dossier(unite(vendue)), dossier(unite({ ...vendue, outDocId: 'f9', clientId: 'c9' }), Date.now()), dossier(unite()));
  expect(deux.data.serials[0]).toMatchObject({ outDocId: 'f9', clientId: 'c9' });
  expect(deux.conflicts).toHaveLength(1);
  // Une note au stock et une vente ne se contredisent pas.
  const les2 = M.mergeData(dossier(unite(vendue)), dossier(unite({ notes: 'boîte abîmée' }), Date.now()), dossier(unite()));
  expect(les2.data.serials[0]).toMatchObject({ ...vendue, notes: 'boîte abîmée' });
  expect(les2.conflicts).toHaveLength(0);
});
