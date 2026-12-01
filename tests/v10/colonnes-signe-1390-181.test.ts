// 1.390.181 — La revue indépendante (DIR-22) : les « Autres pièces » et les devis mettaient l'échéance, la référence ou la
// validité AVANT le client et la date (« Numéro, Échéance, Client, Date »), les factures après ; et le signe moins s'écrivait
// collé dans le panneau des totaux (« −555,000 ») et espacé ailleurs (« − 297,500 »). Une place pour chaque colonne, et le
// signe comme `money()` l'écrit : « − » suivi d'une espace insécable.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const app = lireEcran('v10/app.js');
const C = ecranDeLaPlateforme('core.js') as { money: (n: number, c?: string) => string };

describe('1.390.181 — une place pour chaque colonne, une forme pour le signe moins', () => {
  it('dans les listes de pièces, le client et la date viennent avant l\'échéance, la référence ou la validité', () => {
    const i = app.indexOf('  function docColumns(opts) {');
    const bloc = app.slice(i, app.indexOf("{ key: 'status', label: 'Statut'", i));
    expect(bloc.length).toBeGreaterThan(500);
    const client = bloc.indexOf("key: 'client'"), date = bloc.indexOf("key: 'date'");
    const second = Math.min(...["key: 'due'", "key: 'reference'", "key: 'type'"].map((k) => bloc.indexOf(k)).filter((x) => x >= 0));
    expect(client).toBeGreaterThan(0);
    expect(date).toBeGreaterThan(client);
    expect(second).toBeGreaterThan(date);
  });

  it('le panneau des totaux écrit la remise et la retenue comme money(), le signe suivi d\'une espace insécable', () => {
    expect(C.money(-5)).toMatch(/^−\u00a05/);
    expect(app).toContain("${t.discount < 0 ? '+\\u00a0' : '−\\u00a0'}${nu(Math.abs(t.discount))}");
    expect(app).toContain("${t.withholding < 0 ? '+\\u00a0' : '−\\u00a0'}${nu(Math.abs(t.withholding))}");
    expect(app).toContain('<td>−\\u00a0${mt(t.withholding)}</td>');
    expect(app).not.toMatch(/'−'\}\$\{nu\(/);
  });
});
