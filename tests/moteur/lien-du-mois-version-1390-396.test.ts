// 1.390.396 — la carte « Le lien du mois » chargée par une page ouverte avant la mise en ligne : son moteur ne connaît pas ce que la
// carte neuve appelle. Le bouton restait muet ; elle le dit, ne crée rien et n'envoie rien d'elle-même.
import fs from 'node:fs';
import vm from 'node:vm';
import { expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
it('la carte du lien du mois, dans une page d\'avant la mise en ligne, dit de recharger ; à jour, elle se dessine', () => {
  const fenetre: Obj = {};
  vm.runInNewContext(fs.readFileSync('web/public/plateforme/lien-du-mois-carte.js', 'utf8'), { window: fenetre });
  const C = { ...(ecranDeLaPlateforme('core.js') as Obj) };
  const ancienne = fenetre.SkanLienDuMois({ C: { ...C, pieceParId: undefined } }), el = { innerHTML: '' };
  ancienne.dessiner(el);
  expect(el.innerHTML).toContain('Une version neuve de SkanFact est en ligne : recharge la page pour créer le lien.');
  expect([ancienne.fichiersDuMois('2026-11'), ancienne.auto()]).toEqual([[], undefined]);
  expect(Object.keys(fenetre.SkanLienDuMois({ C })).sort()).toEqual(['auto', 'dessiner', 'fichiersDuMois']);
  expect(String(fenetre.SkanLienDuMois({ C }).dessiner)).not.toContain('lm-version');
});
