// « Exporter pour le comptable » (1.390.477 ; docs/console.md), pur : ce qui part dans son classeur, une ligne par fait. Les pièces, les règlements et les coûts
// des mois demandés ; ce qui reste dû et les abonnements tels qu'ils sont aujourd'hui. Chaque montant est celui que la console montre (paiements.ts,
// nosfactures.ts, echeances.ts), en texte exact ; l'écran en fait des nombres (web/console/src/classeur.ts). Un avoir porte le signe moins : la colonne
// s'additionne telle quelle, comme dans un livre des ventes.
import { versTexte } from '../../moteur/argent.ts';
import { soldeFacture } from '../../moteur/reglements.ts';
import { plusMois } from '../abonnement/etat.ts';
import type { AbonnementDuCabinet } from './cabinets.ts';
import type { LigneEcheance } from './echeances.ts';
import { etatTtn, type EtatTtn, type PieceLue } from './nosfactures.ts';
import type { Doit, Paiements } from './paiements.ts';

export const EXPORT_MOIS_MAX = 12;
export function moisEntre(du: string, au: string): string[] {
  const mois: string[] = [];
  for (let m = du; m <= au && mois.length <= EXPORT_MOIS_MAX; m = plusMois(`${m}-01`, 1).slice(0, 7)) mois.push(m);
  return mois;
}

export type Tables = {
  pieces: { numero: string; type: 'facture' | 'avoir'; date: string; client: string; du: string | null; au: string | null; ht: string | null; tva: string | null; timbre: string | null; retenue: string | null; net: string; avoirs: string | null; regle: string | null; reste: string | null;
    devise: string; echeance: string | null; ttn: EtatTtn }[];
  reglements: { date: string; client: string; facture: string | null; moyen: string; reference: string | null; montant: string; devise: string; ailleurs: boolean }[];
  impayes: { client: string; facture: string | null; echeance: string | null; retard: number; net: string; avoirs: string; regle: string; reste: string; devise: string }[];
  abonnements: { client: string; cabinet: boolean; offre: string | null; periodicite: string | null; etat: string; jusquAu: string | null; prochaineHt: string | null }[];
  couts: { mois: string; libelle: string; dApres: string; montant: string }[];
};

// Le hors taxes, la TVA, le timbre et la retenue de chaque pièce (console_montants_de_nos_factures), en unités de sa devise.
export type Montants = { ht: bigint; tva: bigint; timbre: bigint; retenue: bigint };
export function lireMontants(brut: unknown): Map<string, Montants> {
  const entier = (v: unknown) => (typeof v === 'string' && /^-?\d+$/.test(v) ? BigInt(v) : 0n), par = new Map<string, Montants>();
  for (const [piece, v] of Object.entries((brut ?? {}) as Record<string, Record<string, unknown>>)) par.set(piece, { ht: entier(v.ht), tva: entier(v.tva), timbre: entier(v.timbre), retenue: entier(v.retenue) });
  return par;
}

export function pourLeComptable(o: { pieces: readonly PieceLue[]; montants: ReadonlyMap<string, Montants>; mois: readonly { mois: string; p: Paiements }[]; doivent: readonly Doit[]; echeances: readonly LigneEcheance[];
  cabinets: readonly { id: string; nom: string }[]; etats: ReadonlyMap<string, AbonnementDuCabinet> }, jour: string): Tables {
  const noms = new Map(o.cabinets.map((c) => [c.id, c.nom]));
  return {
    // Dans l'ordre où un livre les porte : par jour, puis par numéro. Un avoir ne se règle pas : il corrige sa facture.
    pieces: [...o.pieces].sort((a, b) => a.date.localeCompare(b.date) || a.numero.localeCompare(b.numero)).map((p) => {
      const s = p.type === 'facture' ? soldeFacture(p.net, p.avoirs, p.reglements) : null, t = (v: bigint) => versTexte(v, p.decimales);
      const m = o.montants.get(p.piece), signe = (v: bigint | undefined) => (v === undefined ? null : t(p.type === 'avoir' ? -v : v));
      return { numero: p.numero, type: p.type, date: p.date, client: p.entreprise.nom, du: p.debut, au: p.fin, ht: signe(m?.ht), tva: signe(m?.tva), timbre: signe(m?.timbre), retenue: signe(m?.retenue), net: t(p.type === 'avoir' ? -p.net : p.net), avoirs: s ? t(s.credite) : null, regle: s ? t(s.paye) : null,
        reste: s ? t(s.reste > 0n ? s.reste : 0n) : null, devise: p.devise, echeance: p.echeance, ttn: etatTtn(p) };
    }),
    // Un remboursement garde son signe : il se retranche.
    reglements: o.mois.flatMap(({ p }) => [
      ...p.recus.map((r) => ({ date: r.date, client: r.entreprise.nom, facture: r.numero, moyen: r.konnect ? 'konnect' : r.mode, reference: r.reference, montant: versTexte(r.montant, r.decimales), devise: r.devise, ailleurs: false })),
      ...p.horsPlateforme.map((h) => ({ date: h.date, client: h.entreprise.nom, facture: h.facture, moyen: h.moyen as string, reference: null, montant: versTexte(h.montant, 3), devise: 'TND', ailleurs: true })),
    ]).sort((a, b) => a.date.localeCompare(b.date)),
    impayes: o.doivent.map((d) => ({ client: d.entreprise.nom, facture: d.numero, echeance: d.echeance, retard: d.retard ?? 0, net: d.net, avoirs: d.credite, regle: d.paye, reste: d.reste, devise: d.devise })),
    abonnements: [
      ...o.echeances.flatMap((l) => (l.faits.offre && l.faits.payeJusquAu && (l.etat.etat === 'actif' || l.etat.etat === 'en_retard' || l.etat.etat === 'lecture_seule')
        ? [{ client: l.entreprise.nom, cabinet: false, offre: l.faits.offre as string, periodicite: l.faits.periodicite as string | null, etat: l.etat.etat === 'actif' && l.etat.resilie ? 'resilie' : l.etat.etat,
          jusquAu: l.faits.payeJusquAu, prochaineHt: l.montantHt }] : [])),
      ...[...o.etats].flatMap(([id, c]) => (c.etat === 'gratuit' ? [] : [{ client: noms.get(id) ?? '—', cabinet: true, offre: null, periodicite: 'annuel', etat: c.categorie === 'hors' ? 'a_facturer' : c.categorie,
        jusquAu: c.jusquAu, prochaineHt: c.parAnHt }])),
    ].sort((a, b) => a.client.localeCompare(b.client, 'fr', { sensitivity: 'base' })),
    couts: o.mois.flatMap(({ mois, p }) => p.couts.filter((c) => c.retireLe === null && mois <= jour).map((c) => ({ mois, libelle: c.libelle, dApres: c.dApres, montant: versTexte(c.montant, 3) }))),
  };
}
