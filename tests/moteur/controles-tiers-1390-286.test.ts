// (1.390.286, essai A, janvier 2029) Le 425 « Personnel — avances » débiteur de 3 709,921 DT à la clôture ne se signalait
// nulle part : le contrôle des tiers ne regardait que les clients créditeurs et les fournisseurs débiteurs. Il nomme
// maintenant ce que le personnel doit à l'entreprise.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number; tiers?: string };
type Ecr = { id: string; numero: number; date: string; journal: string; piece: string; libelle: string; statut: string; lignes: Ligne[] };
type Livre = { ecritures: Ecr[]; declarations: unknown[] };
type Controle = { id: string; ok: boolean; detail: string };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  controlesCloture: (livre: Livre, o?: Record<string, unknown>) => Controle[];
};
const de = (cs: Controle[], id: string) => cs.find((c) => c.id === id) as Controle;
const ecr = (id: string, date: string, lignes: Ligne[]): Ecr => ({ id, numero: Number(id.slice(1)), date, journal: 'OD', piece: id, libelle: id, statut: 'validee', lignes });

describe('le contrôle des tiers et le personnel', () => {
  it('une avance au personnel restée au 425 se nomme, au millime ; remboursée, le contrôle se tait', () => {
    const livre = KC.livreVide('d1', 2028);
    livre.ecritures = [ecr('e1', '2028-06-10', [{ compte: '425', debit: 3709.921, credit: 0 }, { compte: '532', debit: 0, credit: 3709.921 }])];
    const t = de(KC.controlesCloture(livre, { aujourdhui: '2029-01-15' }), 'tiers');
    expect(t.ok).toBe(false);
    expect(t.detail).toBe('Le personnel doit 3 709,921 DT à l\'entreprise (425) : des avances à retenir sur les salaires, ou une paie dont le net n\'est pas écrit.');
    livre.ecritures.push(ecr('e2', '2028-07-31', [{ compte: '421', debit: 3709.921, credit: 0 }, { compte: '425', debit: 0, credit: 3709.921 }]));
    expect(de(KC.controlesCloture(livre, { aujourdhui: '2029-01-15' }), 'tiers').detail).not.toContain('425');
  });
});
