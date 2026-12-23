// Les mouvements libres de la trésorerie, tenus par le serveur (1.79.0 ; recette du 20/10/2026 ; docs/ecritures.md,
// « Les mouvements de trésorerie »). Un salaire réglé sans la Paie, un impôt payé, des frais bancaires, un apport, un
// retrait, un virement entre deux comptes de l'entreprise, l'écart d'un Z de caisse : la v10 les écrit dans son livre
// (`journalEntries`, section « tresorerie », core.js), le serveur ne les écrivait nulle part — le Cabinet tenait une
// banque et une caisse fausses de ces montants-là. Chaque mouvement est une FAMILLE (D2) : il s'écrit, se réécrit et
// s'efface seul ; une écriture validée qu'il ne veut plus se contre-passe (0018). Les mêmes comptes que la v10 :
//   - la trésorerie du compte choisi (journal BQ ou CA), sinon du compte par défaut ;
//   - la contrepartie choisie à la main (« compte »), sinon le rôle de la nature (627 frais bancaires, 434 impôts…) ;
//     un salaire d'un mois sans bulletin (ni le mois d'avant) va au 640, sinon au 425 que le bulletin a crédité ;
//   - un virement : le compte d'arrivée est la contrepartie ; un départ supprimé laisse l'arrivée contre le 471 ; un
//     virement d'un compte vers lui-même n'écrit rien.

import { createHash } from 'node:crypto';
import type { Plan } from '../../moteur/comptes.ts';
import { requetes, type Transaction } from '../base.ts';
import { aVraimentChange, estJour, estObjet, exact, type ChangementLu } from '../v10/lecture.ts';
import { ecrireFamille, libelle, type EcritureAEcrire } from './ecrire.ts';
import { compteDesSansNom, compteDuTiersV10, journalDeCompte, lirePlan, type PlanDuDossier } from './plan.ts';
import { ficheDuTiersV10 } from './tiers-v10.ts';
import './textes.ts';

// Les natures de la v10 (`MOVE_KINDS` et `MOVE_ACCOUNTS`, core.js) : le sens, et le rôle du compte de contrepartie.
const NATURES: Record<string, { sens: 1 | -1; role: keyof Plan }> = {
  salaire: { sens: -1, role: 'personnel' }, impot: { sens: -1, role: 'impots' }, banque: { sens: -1, role: 'fraisBancaires' },
  retrait: { sens: -1, role: 'associes' }, avances: { sens: -1, role: 'associes' }, emprunt: { sens: -1, role: 'emprunts' }, 'autre-sortie': { sens: -1, role: 'attente' },
  apport: { sens: 1, role: 'associes' }, pret: { sens: 1, role: 'emprunts' }, 'autre-entree': { sens: 1, role: 'attente' },
  virement: { sens: -1, role: 'attente' },
};
const nature = (kind: string) => libelle(`compta.libelle.mouvement.${NATURES[kind] ? kind : 'autre'}`, {});

function identifiant(...parties: string[]): string {
  const h = createHash('sha256').update(parties.join('\u0000')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
export const familleDuMouvement = (entreprise: string, cle: string) => identifiant(entreprise, 'mouvement', cle);

const texte = (v: unknown) => (typeof v === 'string' ? v : '');
const moisPrecedent = (mois: string) => {
  const a = Number(mois.slice(0, 4)), m = Number(mois.slice(5, 7));
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
};

// Ce que le dossier dit en plus du plan : le nom de chaque compte de trésorerie, les mois qui ont un bulletin.
export type Contexte = { noms: Map<string, string>; moisAvecBulletin: Set<string> };
export async function lireContexte(tx: Transaction, entreprise: string): Promise<Contexte> {
  const objets = (collection: string) => requetes(tx).selectFrom('socle.dossier_v10').select(['cle', 'contenu'])
    .where('entreprise', '=', entreprise).where('collection', '=', collection).execute();
  const noms = new Map((await objets('accounts')).map((o) => [o.cle, estObjet(o.contenu) ? texte(o.contenu.name) : '']));
  const moisAvecBulletin = new Set((await objets('payslips')).filter((o) => estObjet(o.contenu))
    .map((o) => { const b = o.contenu as Record<string, unknown>; return `${b.year}-${String(b.month).padStart(2, '0')}`; }));
  return { noms, moisAvecBulletin };
}

// L'écriture d'un mouvement (aucune s'il est illisible, nul, ou un virement d'un compte vers lui-même).
// `fiche` : la fiche du serveur du client ou du fournisseur que le mouvement nomme (1.390.345), s'il en nomme un.
export function ecrituresDuMouvement(famille: string, m: unknown, p: PlanDuDossier, ctx: Contexte, fiche: string | null = null): EcritureAEcrire[] {
  if (!estObjet(m) || !estJour(m.date)) return [];
  const montantSigne = exact(m.amount ?? 0, 3);
  if (montantSigne === null || montantSigne === 0n) return [];
  const montant = montantSigne < 0n ? -montantSigne : montantSigne;
  const kind = texte(m.kind), mode = texte(m.method), date = m.date as string;
  const n = NATURES[kind] ?? { sens: -1 as const, role: 'attente' as const };
  const nom = (id: string) => ctx.noms.get(id) || libelle('compta.libelle.mouvement.un_autre_compte', {});
  // La référence d'un salaire noté à la main nomme souvent le salarié (« Salaire Karim ») : la nature, là aussi (plus bas).
  const piece = (kind === 'salaire' ? '' : texte(m.reference).trim()) || nature(kind);
  let tiers: string | null = null;
  const ecriture = (journal: 'BQ' | 'CA' | 'OD', entree: string, debit: string, credit: string): EcritureAEcrire[] => [{
    journal, date, origineType: 'mouvement', origine: famille, piece, tiers, libelle: entree,
    lignes: [{ compte: debit, libelle: entree, debit: montant, credit: 0n, tauxTva: null }, { compte: credit, libelle: entree, debit: 0n, credit: montant, tauxTva: null }],
  }];
  // Les deux côtés d'un virement (`virementCotes`, core.js) : chacun un compte qui EXISTE, ou ''.
  let depart = '', vers = '';
  if (kind === 'virement') {
    const existe = (id: string) => id !== '' && p.tresorerie.some((a) => a.id === id);
    const defaut = compteDesSansNom(p);
    vers = existe(texte(m.versAccountId)) ? texte(m.versAccountId) : '';
    depart = existe(texte(m.accountId)) ? texte(m.accountId) : '';
    if (!depart && (!texte(m.accountId) || !vers)) depart = defaut ? defaut.id : '';
    if (depart && depart === vers) return [];
    if (!depart && vers) {
      const jv = journalDeCompte(p, vers, mode, date);
      return ecriture(jv.journal, texte(m.label) || libelle('compta.libelle.mouvement.virement_sans_depart', { compte: nom(vers) }), jv.compte, p.plan.attente);
    }
  }
  const j = journalDeCompte(p, (kind === 'virement' ? depart : texte(m.accountId)) || null, mode, date);
  let role = n.role;
  if (kind === 'salaire' && !ctx.moisAvecBulletin.has(date.slice(0, 7)) && !ctx.moisAvecBulletin.has(moisPrecedent(date.slice(0, 7)))) role = 'salairesBruts';
  const jVers = vers ? journalDeCompte(p, vers, mode, date) : null;
  // Les deux côtés d'un virement déjà dans leurs soldes de départ : rien ne bouge, rien ne s'écrit (1.357.7).
  if (j.journal === 'OD' && jVers?.journal === 'OD') return [];
  // (1.390.345, essai comptable T16/T35) Le client ou le fournisseur nommé au compte collectif : son compte auxiliaire, et
  // l'écriture nomme sa fiche, comme la v10 (`cptClient`, `cptFourn`).
  const choisi = kind !== 'virement' ? texte(m.compte).trim() : '';
  const duTiers = !jVers && choisi ? compteDuTiersV10(p, choisi, texte(m.tiersId)) : { compte: choisi, sorte: null };
  if (duTiers.sorte) tiers = fiche;
  const contrepartie = jVers ? jVers.compte : duTiers.compte || p.plan[role];
  // (1.390.394) Un salaire noté à la main porte au livre sa nature, pas le libellé tapé : le livre se lit sous un mandat de
  // comptabilité, qui ne comprend pas toujours la paie. Une écriture déjà validée ne bouge pas (0018 ne compare pas le libellé).
  const entree = (kind === 'salaire' ? '' : texte(m.label)) || (vers ? libelle('compta.libelle.mouvement.virement_vers', { compte: nom(vers) }) : nature(kind));
  // (1.357.7, bout en bout 16) Une échéance d'emprunt porte ses intérêts : le capital à la contrepartie, les intérêts en charge
  // (651), une seule pièce (`interetsDeLEcheance`, core.js : bornés au montant, rien pour une autre nature).
  const interets = kind === 'emprunt' ? exact(m.interets ?? 0, 3) : null;
  if (interets !== null && interets > 0n) {
    const i = interets > montant ? montant : interets;
    const libInterets = libelle('compta.libelle.mouvement.interets', { libelle: entree });
    const lignes = [
      { compte: contrepartie, libelle: entree, debit: montant - i, credit: 0n, tauxTva: null },
      { compte: p.plan.interets, libelle: libInterets, debit: i, credit: 0n, tauxTva: null },
      { compte: j.compte, libelle: entree, debit: 0n, credit: montant, tauxTva: null },
    ].filter((l) => l.debit > 0n || l.credit > 0n);
    return [{ journal: j.journal, date, origineType: 'mouvement', origine: famille, piece, tiers, libelle: entree, lignes }];
  }
  return n.sens > 0 ? ecriture(j.journal, entree, j.compte, contrepartie) : ecriture(j.journal, entree, contrepartie, j.compte);
}

// (1.356.0) Le solde de départ d'un compte de trésorerie (`opening` au `openingDate` ; la v10 l'écrit en à-nouveau contre le
// report à nouveau, section « ouverture » de `journalEntries`). Le Cabinet ne le recevait pas : la caisse de la
// boulangerie, ouverte le 11/11 avec un fond de 50 DT, valait 51,900 DT chez Sarra et 1,900 DT dans le livre du cabinet.
// Il arrive au brouillard contre le compte d'attente (471) : ce que ce solde représente (un apport, un retrait de la
// banque, le solde d'ouverture déjà repris) se décide au cabinet, jamais ici. Un solde négatif (un découvert) change
// de colonne, il ne garde pas son signe.
// Un compte ouvert AVANT le premier jour du livre tenu au cabinet (ou ce jour-là), ou dans la période close, n'arrive pas :
// son solde est dans les soldes d'ouverture repris ; le proposer ferait compter deux fois la banque d'un client de 2021.
export const familleDOuverture = (entreprise: string, cle: string) => identifiant(entreprise, 'ouverture-tresorerie', cle);
export type Borne = { debutDuLivre: string | null; closJusqua: string | null };
export async function lireBorne(tx: Transaction, entreprise: string): Promise<Borne> {
  const ex = await tx.query<{ du: string | null }>('select min(du)::text du from compta.exercice where entreprise = $1', [entreprise]);
  const cl = await tx.query<{ jusqua: string }>('select jusqua::text jusqua from compta.cloture where entreprise = $1', [entreprise]);
  return { debutDuLivre: ex.rows[0]?.du ?? null, closJusqua: cl.rows[0]?.jusqua ?? null };
}
export function ecrituresDOuverture(famille: string, cle: string, a: unknown, p: PlanDuDossier, borne: Borne): EcritureAEcrire[] {
  if (!estObjet(a) || !estJour(a.openingDate)) return [];
  const jour = a.openingDate as string;
  if ((borne.debutDuLivre && jour <= borne.debutDuLivre) || (borne.closJusqua && jour <= borne.closJusqua)) return [];
  const montantSigne = exact(a.opening ?? 0, 3);
  if (montantSigne === null || montantSigne === 0n) return [];
  const montant = montantSigne < 0n ? -montantSigne : montantSigne;
  const j = journalDeCompte(p, cle, '');
  const entree = libelle('compta.libelle.mouvement.solde_depart', { compte: texte(a.name) || libelle('compta.libelle.mouvement.un_autre_compte', {}) });
  const [debit, credit] = montantSigne > 0n ? [j.compte, p.plan.attente] : [p.plan.attente, j.compte];
  return [{ journal: j.journal, date: jour, origineType: 'mouvement', origine: famille, piece: 'OUVERTURE', tiers: null, libelle: entree,
    lignes: [{ compte: debit, libelle: entree, debit: montant, credit: 0n, tauxTva: null }, { compte: credit, libelle: entree, debit: 0n, credit: montant, tauxTva: null }] }];
}
// (1.390.240, essai B du 19/09/2028) Ce qu'une famille d'ouverture a de VALIDÉ dans la période close (ou avant le livre)
// y reste : la règle « pas de solde de départ dans la période close » dit de ne pas en proposer, pas de défaire celui
// qui y est. Créer la caisse de Dar Jerba en 2028 touchait le compte de la banque, et contre-passait au 01/01/2028
// l'ouverture validée de 2026 (48 215,640 DT, au compte d'attente). Le brouillard de la famille, lui, se recalcule.
async function valideesFigees(tx: Transaction, entreprise: string, famille: string, borne: Borne): Promise<EcritureAEcrire[]> {
  const jusqua = [borne.debutDuLivre, borne.closJusqua].filter((x): x is string => !!x).sort().pop();
  if (!jusqua) return [];
  const r = await tx.query<{ journal: EcritureAEcrire['journal']; date: string; origine: string; piece: string | null; tiers: string | null; libelle: string; lignes: { compte: string; libelle: string; debit: string; credit: string; taux_tva: string | null }[] }>(
    `select e.journal, e.date_ecriture::text date, e.origine::text origine, e.piece, e.tiers::text tiers, e.libelle,
            (select jsonb_agg(jsonb_build_object('compte', l.compte, 'libelle', l.libelle, 'debit', l.debit::text, 'credit', l.credit::text, 'taux_tva', l.taux_tva::text) order by l.rang)
               from compta.ligne l where l.ecriture = e.id) lignes
       from compta.ecriture e
      where e.entreprise = $1 and e.famille = $2 and e.statut = 'validee' and e.origine_type = 'mouvement' and e.date_ecriture <= $3::date
        and not exists (select 1 from compta.ecriture c where c.entreprise = e.entreprise and c.origine_type = 'contre_passation' and c.origine = e.id and c.statut = 'validee')
      order by e.date_ecriture, e.rang`, [entreprise, famille, jusqua]);
  return r.rows.map((e) => ({ journal: e.journal, date: e.date, origineType: 'mouvement', origine: e.origine, piece: e.piece, tiers: e.tiers, libelle: e.libelle,
    lignes: e.lignes.map((l) => ({ compte: l.compte, libelle: l.libelle, debit: BigInt(l.debit), credit: BigInt(l.credit), tauxTva: l.taux_tva === null ? null : BigInt(l.taux_tva) })) }));
}
async function ecrireLOuverture(tx: Transaction, entreprise: string, cle: string, contenu: unknown, p: PlanDuDossier, borne: Borne) {
  const famille = familleDOuverture(entreprise, cle);
  const figees = await valideesFigees(tx, entreprise, famille, borne);
  await ecrireFamille(tx, entreprise, famille, [...figees, ...(contenu === null ? [] : ecrituresDOuverture(famille, cle, contenu, p, borne))]);
}

async function ecrireLeMouvement(tx: Transaction, entreprise: string, cle: string, contenu: unknown, p: PlanDuDossier, ctx: Contexte) {
  const famille = familleDuMouvement(entreprise, cle);
  let fiche: string | null = null;
  if (estObjet(contenu) && texte(contenu.kind) !== 'virement') {
    const { sorte } = compteDuTiersV10(p, texte(contenu.compte).trim(), texte(contenu.tiersId));
    if (sorte) fiche = await ficheDuTiersV10(tx, entreprise, sorte, texte(contenu.tiersId));
  }
  await ecrireFamille(tx, entreprise, famille, contenu === null ? [] : ecrituresDuMouvement(famille, contenu, p, ctx, fiche));
}

// Tous les mouvements (le plan a changé : D3).
export async function reecrireLesMouvements(tx: Transaction, entreprise: string): Promise<number> {
  const p = await lirePlan(tx, entreprise), ctx = await lireContexte(tx, entreprise);
  const tous = await requetes(tx).selectFrom('socle.dossier_v10').select(['cle', 'contenu']).where('entreprise', '=', entreprise).where('collection', '=', 'movements').execute();
  for (const o of tous) await ecrireLeMouvement(tx, entreprise, o.cle, o.contenu, p, ctx);
  const comptes = await requetes(tx).selectFrom('socle.dossier_v10').select(['cle', 'contenu']).where('entreprise', '=', entreprise).where('collection', '=', 'accounts').execute();
  const borne = await lireBorne(tx, entreprise);
  for (const o of comptes) await ecrireLOuverture(tx, entreprise, o.cle, o.contenu, p, borne);
  return tous.length;
}

// Ce qu'un envoi change : les mouvements touchés ; un bulletin touché fait relire les salaires réglés (leur compte suit
// les mois qui ont un bulletin).
export async function suivreMouvements(tx: Transaction, entreprise: string, changements: ChangementLu[]): Promise<void> {
  const touches = changements.filter((c) => c.collection === 'movements' && aVraimentChange(c));
  const bulletins = changements.some((c) => c.collection === 'payslips' && aVraimentChange(c));
  // (1.356.0) Un compte de trésorerie touché : son solde de départ suit (ajouté, changé, retiré, ou le compte supprimé).
  const comptes = changements.filter((c) => c.collection === 'accounts' && aVraimentChange(c));
  if (!touches.length && !bulletins && !comptes.length) return;
  const p = await lirePlan(tx, entreprise), ctx = await lireContexte(tx, entreprise);
  if (comptes.length) { const borne = await lireBorne(tx, entreprise); for (const c of comptes) await ecrireLOuverture(tx, entreprise, c.cle, c.apres, p, borne); }
  for (const c of touches) await ecrireLeMouvement(tx, entreprise, c.cle, c.apres, p, ctx);
  if (bulletins) {
    const deja = new Set(touches.map((c) => c.cle));
    const salaires = await requetes(tx).selectFrom('socle.dossier_v10').select(['cle', 'contenu']).where('entreprise', '=', entreprise).where('collection', '=', 'movements').execute();
    for (const o of salaires) if (!deja.has(o.cle) && estObjet(o.contenu) && o.contenu.kind === 'salaire') await ecrireLeMouvement(tx, entreprise, o.cle, o.contenu, p, ctx);
  }
}
