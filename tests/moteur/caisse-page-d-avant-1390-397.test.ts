// Une page restée ouverte pendant une mise en ligne charge le nouvel écran de la caisse sur l'ancien moteur (1.390.396, 1.390.397) : le Z appellerait
// une fonction qui n'existe pas, après avoir fermé la caisse. Elle se recharge une fois ; déjà rechargée, elle le dit.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { expect, it } from 'vitest';

it('le nouvel écran de la caisse sur un moteur d\'avant : la page se recharge une fois, puis le dit', () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '../../modules/caisse/ecrans/entreprise/caisse.js'), 'utf-8');
  const memoire = new Map<string, string>(), window: { SkanCaisse?: (o: unknown) => Record<string, () => unknown>; onbeforeunload?: unknown } = {}, dit: string[] = [];
  let rechargements = 0;
  vm.runInNewContext(source, { window, location: { reload: () => { rechargements++; } }, sessionStorage: { getItem: (k: string) => memoire.get(k) ?? null, setItem: (k: string, v: string) => { memoire.set(k, v); } } });
  // Le moteur de la 1.390.396 : il connaît la facture d'un ticket, pas l'écart qui se recompte.
  const o = { C: { factureDuTicket: () => null, money: String }, toast: (t: string) => { dit.push(t); } };
  // Pendant une saisie, elle ne se recharge pas sous les doigts : elle le dit seulement.
  window.onbeforeunload = () => true;
  try { window.SkanCaisse?.(o); } catch { /* ce que cet essai ne donne pas à l'écran */ }
  expect([rechargements, dit.length]).toEqual([0, 1]);
  window.onbeforeunload = null; dit.length = 0;
  // Le temps que la page parte, l'écran rendu ne fait rien et ne casse rien.
  expect(window.SkanCaisse?.(o).dessiner?.()).toBe(undefined);
  expect([rechargements, dit]).toEqual([1, []]);
  try { window.SkanCaisse?.(o); } catch { /* ce que cet essai ne donne pas à l'écran */ }
  expect(rechargements).toBe(1);
  expect(dit[0]).toContain('recharge la page');
});
