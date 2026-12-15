// (1.390.290, essai C) Le grossiste (quincaillerie, matériaux) n'avait pas son métier à l'assistant : il prenait « Commerce
// et vente de produits », pensé pour le comptoir. Il a le sien : vente à crédit (pas « comptant »), bons de livraison et
// stock d'emblée, marchandises revendues, aucun prix deviné ni taux écrit.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Activite = { id: string; label: string; catalog: [string, string, number, string][]; comptant?: boolean; vat?: number };
const core = ecranDeLaPlateforme('core.js') as { ACTIVITIES: Activite[]; modulesSuggeres: (id: string) => string[]; natureProposee: (c: unknown, comptoir?: boolean) => string };

describe('le métier du grossiste', () => {
  it('« Commerce de gros et quincaillerie » : son catalogue sans prix, à crédit, ses modules, des marchandises', () => {
    const a = core.ACTIVITIES.find((x) => x.id === 'gros');
    expect(a?.label).toBe('Commerce de gros et quincaillerie');
    expect(a?.comptant).toBeUndefined();
    expect('vat' in (a ?? {})).toBe(false);
    expect(a?.catalog.every(([, , prix]) => prix === 0)).toBe(true);
    for (const m of ['achats', 'stock', 'pieces', 'pilotage']) expect(core.modulesSuggeres('gros')).toContain(m);
    expect(core.natureProposee({ activity: 'gros' })).toBe('marchandises');
  });
});
