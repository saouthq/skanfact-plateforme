// Ce qu'un cabinet paie, en mots, et ce qu'il paierait avec un autre nombre de dossiers (ecrans/Cabinet.tsx ; docs/abonnement.md C22). Pur
// (tests/console/fiche-cabinet-en-mots-1390-496.test.ts).
import { dire, phrase, selon } from './langue.ts';
import { jourCourt } from './temps.ts';
import { enDinars, montant } from './argent.ts';

const dt = (m: string) => montant(enDinars(m));

// Ce que la console peut poser pour CE cabinet (0220), dans l'ordre du menu : ce qu'il paie, sa facture, puis la suspension.
export const GESTES_CABINET = ['gratuits', 'gratuits-retirer', 'prix', 'prix-retirer', 'plafond', 'plafond-retirer', 'offrir', 'retirer-offert',
  'delai', 'reporter', 'reporter-retirer', 'reprendre', 'suspendre'] as const;
export type GesteCabinet = typeof GESTES_CABINET[number];
export type Faveur = { gratuits?: number; gratuitsJusquAu?: string; offert?: boolean; offertJusquAu?: string; delaiJusquAu?: string; sansFactureAvant?: string;
  suspenduLe?: string; prixHt?: string; plafondHt?: string };
// Sa règle à lui aujourd'hui (la sienne, sinon celle de tout le monde), et celle de tout le monde ; les montants en millimes, hors taxes.
export type Regles = { gratuits: number | null; prixHt: string | null; plafondHt: string | null; gratuitsDeTous: number | null; prixDeTousHt: string | null; plafondDeTousHt: string | null };

// ── « Et avec vingt dossiers ? » ───────────────────────────────────────────────────────────────────────────────
// Ce qu'une facture d'un an ferait pour ce nombre de dossiers tenus, par sa règle : les gratuits d'abord, puis le prix de chacun, au plafond s'il en a un.
// Le même compte que plateforme.calcul_facture_cabinet, sans le rattrapage des dossiers ouverts en cours de période.
export type Prevision = { payants: number; ht: string; plafonne: boolean };
export function prevoir(dossiers: number, r: Regles): Prevision | null {
  if (r.prixHt === null) return null;
  const payants = r.gratuits === null ? 0 : Math.max(0, dossiers - r.gratuits);
  const brut = BigInt(payants) * BigInt(r.prixHt), plafond = r.plafondHt === null ? null : BigInt(r.plafondHt), plafonne = plafond !== null && brut > plafond;
  return { payants, ht: String(plafonne ? plafond : brut), plafonne };
}
export function previsionEnMots(p: Prevision): string {
  const payants = selon(p.payants, 'console.ecran.cabinet.ab.payants');
  return p.payants === 0 ? phrase('console.ecran.cabinet.calcul.rien') : phrase(`console.ecran.cabinet.calcul.${p.plafonne ? 'plafond' : 'dit'}`, { payants, montant: dt(p.ht) });
}
// Le nombre proposé : la dizaine au-dessus de ce qu'il tient déjà.
export const dizaineAuDessus = (tenus: number) => (Math.floor(tenus / 10) + 1) * 10;

// ── Ses règles, à côté de celles de tout le monde ──────────────────────────────────────────────────────────────
export type Regle = { cle: 'gratuits' | 'prix' | 'plafond'; lui: string; tous: string; sienne: boolean; jusquAu: string | null };
export function sesRegles(f: Faveur, r: Regles): Regle[] {
  const m = (t: string | null) => (t === null ? '—' : dire('console.ecran.cabinet.regle.ht', { montant: dt(t) })), n = (x: number | null) => (x === null ? '—' : String(x));
  return [
    { cle: 'gratuits', lui: n(r.gratuits), tous: n(r.gratuitsDeTous), sienne: f.gratuits !== undefined, jusquAu: f.gratuits !== undefined ? f.gratuitsJusquAu ?? null : null },
    { cle: 'prix', lui: m(r.prixHt), tous: m(r.prixDeTousHt), sienne: f.prixHt !== undefined, jusquAu: null },
    { cle: 'plafond', lui: m(r.plafondHt), tous: m(r.plafondDeTousHt), sienne: f.plafondHt !== undefined, jusquAu: null },
  ];
}
// Ce qui change sa facture sans changer sa règle : suspendu, offert, un délai, un report. Une phrase chacun.
export function sesFaveurs(f: Faveur): string[] {
  const K = 'console.ecran.cabinet.fv';
  return [
    ...(f.suspenduLe ? [phrase(`${K}.suspendu`, { le: jourCourt(f.suspenduLe) })] : []),
    ...(f.offert ? [phrase(f.offertJusquAu ? `${K}.offert_jusqu` : `${K}.offert`, { le: jourCourt(f.offertJusquAu ?? '') })] : []),
    ...(f.delaiJusquAu ? [phrase(`${K}.delai`, { le: jourCourt(f.delaiJusquAu) })] : []),
    ...(f.sansFactureAvant ? [phrase(`${K}.reporte`, { le: jourCourt(f.sansFactureAvant) })] : []),
  ];
}
