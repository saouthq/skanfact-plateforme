// Ce qu'un geste a changé, case par case : la même façon de le dire au journal de l'équipe et dans l'histoire d'un client.
import { Fragment } from 'react';
import { dire, maj, titre } from '../langue.ts';
import { montant } from '../argent.ts';
import { heureDe, jourCourt, jourDe } from '../temps.ts';

// Les modules achetés seuls sur Essentiel (14c ; 0099).
export type ModuleAchete = 'paie' | 'compta';
export const MODULES: readonly ModuleAchete[] = ['paie', 'compta'];

// Ce qu'un geste a changé, case par case (« essai jusqu'au : 12/10/2026 → 26/10/2026 ») : les cases d'une ligne
// d'abonnement, et ce que le geste retient (les jours ajoutés, la période payée, celle d'une facture préparée).
const CASES = ['essai_jusqu_au', 'paye_jusqu_au', 'offre', 'periodicite', 'resilie_le', 'suspendu_le', 'offert', 'modules', 'role', 'actif', 'jours', 'debut', 'fin',
  'facture_du', 'facture_au', 'montant_ht', 'remise', 'delai_echeance', 'delai_jusqu_au', 'suivante_offre', 'suivante_periodicite', 'suivante_a_partir_du',
  // 0113 : le paiement reçu et sa preuve, le mois offert, les modules qui partent.
  'facture', 'montant', 'moyen', 'le', 'mois_offert', 'mois_offerts', 'du', 'au', 'modules_a_retirer', 'au_renouvellement',
  // 0115 : qui suit une demande, sa priorité, l'attente de la technique ; le prochain essai d'un envoi repris.
  'suivie_par', 'priorite', 'technique', 'prochain',
  // 0121 : ce qu'une période payée d'avance change, et le jour où elle commence.
  'a_venir_le', 'a_venir_offre', 'a_venir_periodicite', 'a_venir_retraits'] as const;
// Ce que dit une facture préparée.
const FACTURE = ['offre', 'periodicite', 'facture_du', 'facture_au', 'montant_ht'] as const;
// Les modules achetés, en mots (« Paie, Comptabilité complète ») ; aucun : « — ».
export const nomsModules = (v: unknown) => (Array.isArray(v) ? v.filter((m): m is ModuleAchete => m === 'paie' || m === 'compta').map((m) => titre(`console.ecran.abo.module.${m}`)).join(', ') : '');
export function valeurLisible(cle: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return dire(v ? 'console.ecran.fiche.oui' : 'console.ecran.fiche.non');
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return jourCourt(v);
  if ((cle === 'offre' || cle === 'suivante_offre' || cle === 'a_venir_offre') && (v === 'essentiel' || v === 'complet')) return dire(`console.ecran.abo.offre.${v}`);
  if ((cle === 'periodicite' || cle === 'suivante_periodicite' || cle === 'a_venir_periodicite') && (v === 'annuel' || v === 'mensuel')) return dire(`console.ecran.abo.periodicite.${v}`);
  if (cle === 'role' && typeof v === 'string') return titre(`console.ecran.role.${v}`);
  if (cle === 'montant_ht' && typeof v === 'string') return montant(v);
  if (cle === 'modules' || cle === 'modules_a_retirer' || cle === 'a_venir_retraits') return nomsModules(v) || '—';
  // Un montant reçu (0113) : des millimes, en texte.
  if (cle === 'montant' && typeof v === 'string' && /^\d+$/.test(v)) return montant(`${v.slice(0, -3) || '0'}.${v.slice(-3).padStart(3, '0')}`);
  if (cle === 'moyen' && (v === 'virement' || v === 'cheque' || v === 'especes')) return dire(`console.ecran.geste.recu.moyen.${v}`);
  if (cle === 'mois_offerts' && typeof v === 'number') return dire(v > 0 ? 'console.ecran.fiche.oui' : 'console.ecran.fiche.non');
  if (cle === 'priorite' && (v === 'normale' || v === 'urgente')) return dire(`console.ecran.support.priorite.${v}`);
  // L'attente de la technique se dit oui ou non (son instant est celui du geste) ; le prochain essai, son jour et son heure.
  if (cle === 'technique') return dire('console.ecran.fiche.oui');
  if (cle === 'prochain' && typeof v === 'string' && Number.isFinite(Date.parse(v))) return `${jourCourt(jourDe(v))} ${heureDe(v)}`;
  // La remise d'une facture préparée (0106) : laquelle, son taux, son montant.
  if (cle === 'remise' && v && typeof v === 'object') {
    const r = v as { nature?: unknown; taux?: unknown; montantHt?: unknown };
    if ((r.nature === 'groupe' || r.nature === 'cabinet') && typeof r.taux === 'number' && typeof r.montantHt === 'string') {
      return `${dire(`console.ecran.fiche.fa.remise.${r.nature}`, { taux: r.taux })} : ${montant(`-${r.montantHt}`)}`;
    }
  }
  return String(v);
}
// Les premiers événements (0082) écrivent leurs cases à la façon de l'API (« essaiJusquAu ») : on les lit comme celles
// d'une ligne (« essai_jusqu_au »).
const casesDe = (o: Record<string, unknown> | null) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`), v])) : null);
// Entre deux choses changées, sur une même ligne : une virgule qu'on lit et qu'on copie (l'histoire d'un client les met l'une sous l'autre, et ne la montre pas).
export const EtPuis = () => <span className="c-change-et">, </span>;
// Sur une ligne (1.390.518) : le nom de la case, la valeur d'avant barrée s'il y en avait une, la nouvelle ; jamais « — → … » pour une case qui était vide.
export function Changements({ avant: avantBrut, apres: apresBrut }: { avant: Record<string, unknown> | null; apres: Record<string, unknown> | null }) {
  const avant = casesDe(avantBrut), apres = casesDe(apresBrut);
  const a = avant ?? {}, b = apres ?? {};
  // Une liste (les modules) se compare par son contenu ; une liste vide, à la création, ne se dit pas.
  const pareil = (x: unknown, y: unknown) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  const lignes = CASES.filter((c) => c in b && (avant === null ? b[c] !== null && b[c] !== false && !(Array.isArray(b[c]) && !(b[c] as unknown[]).length) : !pareil(a[c], b[c]))
    && !(c === 'actif' && b.actif === true && avant === null) && !(c === 'modules' && !(c in a) && Array.isArray(b[c]) && !(b[c] as unknown[]).length));
  if (!lignes.length) return null;
  // Une facture préparée se lit d'une traite (1.390.518) : « Essentiel, à l'année, du 31/12/2026 au 30/12/2027 : 390,000 DT hors taxes ».
  const facture = avant === null && FACTURE.every((x) => valeurLisible(x, b[x]) !== '—');
  const dit = (x: string) => valeurLisible(x, b[x]);
  return (
    <span className="c-changes">
      {facture ? (
        <span className="c-change" data-donnee>
          {maj(dire('console.ecran.champ.facture_preparee', { offre: dit('offre'), periodicite: dit('periodicite'), du: dit('facture_du'), au: dit('facture_au') }))} <ins>{dire('console.ecran.champ.hors_taxes', { montant: dit('montant_ht') })}</ins>
        </span>
      ) : null}
      {lignes.filter((c) => !facture || !(FACTURE as readonly string[]).includes(c)).map((c, i) => <Fragment key={c}>{facture || i ? <EtPuis /> : null}{c === 'remise' && b[c] ? <span className="c-change" data-donnee>{dit(c)}</span> : (
        <span className="c-change">
          {titre(`console.ecran.champ.${c}`)}{'\u202f:\u00a0'}{avant !== null && a[c] !== null && a[c] !== undefined && a[c] !== '' ? <><del data-donnee>{valeurLisible(c, a[c])}</del> → </> : null}<ins data-donnee>{valeurLisible(c, b[c])}</ins>
        </span>
      )}</Fragment>)}
    </span>
  );
}
