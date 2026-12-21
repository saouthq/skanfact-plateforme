// Les opérations diverses que le client saisit lui-même, tenues par le serveur (1.303.0 ; 0194 ; docs/ecritures.md, « Les
// opérations diverses du client »). Un loyer sans facture, une charge avancée par le gérant, une régularisation : la v10
// les écrit dans son livre (`journalEntries`, partie « od », core.js), le serveur ne les écrivait nulle part — le cabinet,
// qui lit les livres du serveur, ne les voyait jamais, alors que l'onglet Écritures du client dit qu'il les lit en direct.
// Chaque opération est une FAMILLE (D2), comme un mouvement de trésorerie : elle s'écrit, se réécrit et s'efface seule ;
// une écriture validée qu'elle ne veut plus se contre-passe, et ce qu'elle veut dans une période validée s'écrit au
// premier jour encore ouvert (0018). Elle s'écrit telle que le client l'a tapée (ses comptes, ses libellés, ses montants),
// et seulement si elle tombe juste : l'écran la refuse déjà autrement (`odValide`), le serveur ne fait pas confiance.

import { createHash } from 'node:crypto';
import { requetes, type Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aVraimentChange, canonique, estJour, estObjet, exact, type ChangementLu } from '../v10/lecture.ts';
import { ecrireFamille, type EcritureAEcrire, type LigneAEcrire } from './ecrire.ts';
import { compteDuTiersV10, lirePlan, type PlanDuDossier } from './plan.ts';
import { ficheDuTiersV10 } from './tiers-v10.ts';

const JOURNAUX = ['VT', 'AC', 'BQ', 'CA', 'OD', 'PAIE'] as const;
type Journal = (typeof JOURNAUX)[number];

function identifiant(...parties: string[]): string {
  const h = createHash('sha256').update(parties.join('\u0000')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
export const familleDeLOperation = (entreprise: string, cle: string) => identifiant(entreprise, 'operation_diverse', cle);

const texte = (v: unknown) => (typeof v === 'string' ? v : '');

// L'écriture d'une opération (aucune si elle est illisible, sans libellé, sans deux lignes, ou si elle ne tombe pas juste).
// Les mêmes lignes que la v10 : une ligne au débit OU au crédit, son libellé, sinon celui de l'opération ; une ligne
// entièrement vide (ni compte ni montant) est ignorée, comme `odValide` l'ignore.
// (1.390.342 ; 1.390.344) Une ligne au compte collectif (411, 401) qui nomme son client ou son fournisseur (`tiersId`) : son
// compte auxiliaire quand l'entreprise en tient (`compteDuTiersV10`, comme la v10), et l'écriture nomme sa fiche quand elle
// est la seule nommée. `tiers` : `p` le plan, `fiches` la fiche du serveur de chaque tiers (« client:<id> »).
export type TiersDesLignes = { p: PlanDuDossier; fiches: Map<string, string> };
export function ecrituresDeLOperation(famille: string, o: unknown, tiers?: TiersDesLignes): EcritureAEcrire[] {
  if (!estObjet(o) || !estJour(o.date) || !Array.isArray(o.lignes)) return [];
  const intitule = texte(o.label);
  if (!intitule.trim()) return [];
  const lignes: LigneAEcrire[] = [];
  const nommes = new Set<string>();
  let debits = 0n, credits = 0n;
  for (const l of o.lignes) {
    if (!estObjet(l)) return [];
    const compte = texte(l.compte).trim();
    const debit = exact(l.debit ?? 0, 3), credit = exact(l.credit ?? 0, 3);
    if (debit === null || credit === null) return [];
    if (!compte && debit === 0n && credit === 0n) continue;
    if (!/^\d{1,12}$/.test(compte) || debit < 0n || credit < 0n || (debit > 0n) === (credit > 0n)) return [];
    const aux = tiers ? compteDuTiersV10(tiers.p, compte, texte(l.tiersId)) : { compte, sorte: null };
    const fiche = aux.sorte ? tiers?.fiches.get(`${aux.sorte}:${texte(l.tiersId)}`) : undefined;
    if (fiche) nommes.add(fiche);
    lignes.push({ compte: aux.compte, libelle: (texte(l.label) || intitule).slice(0, 500), debit, credit, tauxTva: null });
    debits += debit; credits += credit;
  }
  if (lignes.length < 2 || debits !== credits) return [];
  const journal: Journal = (JOURNAUX as readonly string[]).includes(texte(o.journal)) ? (texte(o.journal) as Journal) : 'OD';
  return [{ journal, date: o.date as string, origineType: 'operation_diverse', origine: famille, piece: texte(o.piece) || null,
    tiers: nommes.size === 1 ? [...nommes][0] ?? null : null, libelle: intitule.slice(0, 500), lignes }];
}

// Les fiches du serveur des tiers que les lignes nomment sur un compte collectif (créées au besoin).
async function fichesDesLignes(tx: Transaction, entreprise: string, p: PlanDuDossier, contenu: unknown): Promise<Map<string, string>> {
  const fiches = new Map<string, string>();
  if (!estObjet(contenu) || !Array.isArray(contenu.lignes)) return fiches;
  for (const l of contenu.lignes) {
    if (!estObjet(l)) continue;
    const ref = texte(l.tiersId);
    const { sorte } = compteDuTiersV10(p, texte(l.compte).trim(), ref);
    if (!sorte || fiches.has(`${sorte}:${ref}`)) continue;
    const id = await ficheDuTiersV10(tx, entreprise, sorte, ref);
    if (id) fiches.set(`${sorte}:${ref}`, id);
  }
  return fiches;
}

async function ecrireLOperation(tx: Transaction, entreprise: string, cle: string, contenu: unknown, p: PlanDuDossier) {
  const famille = familleDeLOperation(entreprise, cle);
  const tiers = contenu === null ? undefined : { p, fiches: await fichesDesLignes(tx, entreprise, p, contenu) };
  await ecrireFamille(tx, entreprise, famille, contenu === null ? [] : ecrituresDeLOperation(famille, contenu, tiers));
}

// (1.390.244, Skander le 13/12/2026) Quand un cabinet a le mandat de la comptabilité, c'est lui qui écrit et clôture :
// l'entreprise lit ses livres, garde ses ventes, ses achats et sa caisse, et ne saisit plus d'opération diverse (elle la
// demande à son cabinet). Celles déjà saisies restent, et le cabinet les reprend dans ses livres.
// Seul ce qui change les livres compte : une opération ajoutée, retirée, ou dont la date, le journal, la pièce, un compte
// ou un montant change. L'écran qui renvoie la même opération sous une autre forme (un nombre écrit autrement, un champ
// d'affichage) ne change rien aux livres et passe.
const substance = (o: unknown): string => {
  if (!estObjet(o)) return canonique(o);
  const lignes = Array.isArray(o.lignes) ? o.lignes : [];
  return canonique({ date: o.date ?? null, journal: o.journal ?? null, piece: o.piece ?? null,
    lignes: lignes.map((l) => estObjet(l) ? { compte: String(l.compte ?? ''), debit: String(exact(l.debit ?? 0, 3)), credit: String(exact(l.credit ?? 0, 3)) } : canonique(l)) });
};
const changeLesLivres = (c: ChangementLu) => c.collection === 'ecrituresOD' && (c.apres === null || c.avant === null || substance(c.avant) !== substance(c.apres));
export async function garderLaComptaConfiee(tx: Transaction, entreprise: string, changements: ChangementLu[]): Promise<void> {
  if (!changements.some(changeLesLivres)) return;
  const r = await tx.query(`select c.nom from socle.mandat m cross join lateral socle.cabinet_du_mandat(m.id) c
      where m.entreprise = $1 and m.statut = 'actif' and (m.fin is null or m.fin >= current_date) and 'comptabilite' = any(m.perimetre) limit 1`, [entreprise]);
  const nom = (r.rows[0] as { nom: string } | undefined)?.nom;
  if (nom) throw new Refus('compta.od_cabinet', { valeurs: { cabinet: nom } });
}

// Ce qu'un envoi change : les opérations touchées (ajoutées, modifiées, supprimées).
export async function suivreOperations(tx: Transaction, entreprise: string, changements: ChangementLu[]): Promise<void> {
  const touchees = changements.filter((c) => c.collection === 'ecrituresOD' && aVraimentChange(c));
  if (!touchees.length) return;
  const p = await lirePlan(tx, entreprise);
  for (const c of touchees) await ecrireLOperation(tx, entreprise, c.cle, c.apres, p);
}

// Toutes les opérations du dossier : celles saisies avant 1.303.0 (le serveur ne les écrivait pas), ou une reprise.
export async function reecrireLesOperations(tx: Transaction, entreprise: string): Promise<number> {
  const toutes = await requetes(tx).selectFrom('socle.dossier_v10').select(['cle', 'contenu']).where('entreprise', '=', entreprise).where('collection', '=', 'ecrituresOD').execute();
  const p = await lirePlan(tx, entreprise);
  for (const o of toutes) await ecrireLOperation(tx, entreprise, o.cle, o.contenu, p);
  return toutes.length;
}
