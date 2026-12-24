// (1.390.416) Le fichier TEJ du mois, au serveur : il lit les achats de l'entreprise, laisse le moteur en tirer les certificats
// (moteur/tej.ts), garde chaque fichier préparé et ce qu'on a dit de son dépôt (0305). SkanFact ne dépose rien : la personne
// prend le fichier, le dépose elle-même sur TEJ, puis le note ici.
//
// Un premier dépôt par mois ; ensuite, des rectificatifs, qui ne portent que ce qui a changé depuis.

import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import { TND } from '../../moteur/argent.ts';
import type { NatureAchat } from '../../moteur/achats.ts';
import {
  certificatsDeposes, changementsTej, fichierTej, figerCertificat, limiteTej, manquesDuDeclarant, moisTej, personneDuMatricule,
  type Beneficiaire, type CertificatFige, type ContenuTej, type Declarant, type FamilleRetenue, type NatureRetenue, type PieceRetenue,
} from '../../moteur/tej.ts';
import { versTexte } from '../../moteur/argent.ts';
import { requetes, type Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { regle } from '../regles.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { tracer } from '../trace.ts';
import { objetDuDossier } from '../v10/lecture.ts';
import './textes.ts';

export const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;
const enTexte = (mois: string) => `${mois.slice(5, 7)}/${mois.slice(0, 4)}`;
const jourEnTexte = (jour: string) => `${jour.slice(8, 10)}/${jour.slice(5, 7)}/${jour.slice(0, 4)}`;
const dinars = (v: bigint) => versTexte(v, TND.decimales);
const leMoisSuivant = (mois: string) => new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 1)).toISOString().slice(0, 10);

// ── Ce que le mois a retenu ──────────────────────────────────────────────────────────────────────
type Ligne = { code: string; libelle: string; tej: string; taux: number };
const estNature = (n: unknown): n is Ligne => {
  const x = (n ?? {}) as Record<string, unknown>;
  return typeof x.code === 'string' && typeof x.libelle === 'string' && typeof x.tej === 'string' && Number.isInteger(x.taux);
};
// Les natures en vigueur le dernier jour du mois. `null` : la règle n'est pas posée (« non renseigné »), rien ne se prépare.
export async function naturesDuMois(tx: Transaction, entreprise: string, mois: string): Promise<Ligne[] | null> {
  const dernier = new Date(Date.parse(`${leMoisSuivant(mois)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const r = await regle(tx, entreprise, 'retenue.natures', dernier);
  return r && Array.isArray(r.valeur) ? r.valeur.filter(estNature) : null;
}

export type FamillesLues = { familles: FamilleRetenue[]; refs: Map<string, string | null>; fournisseurs: Map<string, { id: string; ref: string | null; nom: string }> };
// Du premier jour d'une période au lendemain de son dernier. `dues` : les natures qui se déclarent aussi sans avoir été payées
// ni retenues (la déclaration annuelle de l'employeur) ; TEJ n'en demande aucune.
export async function famillesDeLaPeriode(tx: Transaction, entreprise: string, du: string, au: string, dues: string[] = []): Promise<FamillesLues> {
  const db = requetes(tx);
  // Les factures réglées dans la période, elles ou ce qui s'y rattache, et celles qu'un avoir de ces jours-là diminue ; seulement si une
  // retenue y est née.
  const tetes = (await sql<{ tete: string }>`
    select distinct coalesce(p.lie, p.id) tete from achats.piece p
     where p.entreprise = ${entreprise}
       and (((exists (select 1 from achats.reglement r where r.piece = p.id and r.date_reglement >= ${du}::date and r.date_reglement < ${au}::date)
              or (p.nature = 'avoir' and p.date_piece >= ${du}::date and p.date_piece < ${au}::date))
             and exists (select 1 from achats.piece x where x.entreprise = p.entreprise and (x.id = coalesce(p.lie, p.id) or x.lie = coalesce(p.lie, p.id)) and x.retenue <> 0))
            or (p.lie is null and p.nature_rs = any(${dues}::text[]) and p.date_piece >= ${du}::date and p.date_piece < ${au}::date))`
    .execute(db)).rows.map((r) => r.tete);
  if (!tetes.length) return { familles: [], refs: new Map(), fournisseurs: new Map() };
  const pieces = await db.selectFrom('achats.piece as p').innerJoin('socle.devise as d', 'd.code', 'p.devise')
    .select(['p.id', 'p.ref_v10', 'p.nature', 'p.lie', 'p.fournisseur', 'p.numero_fournisseur', 'p.date_piece', 'p.devise', 'd.decimales', 'p.cours', 'p.taux_retenue', 'p.nature_rs', 'p.net_a_payer', 'p.retenue'])
    .where('p.entreprise', '=', entreprise).where((eb) => eb.or([eb('p.id', 'in', tetes), eb('p.lie', 'in', tetes)]))
    .orderBy('p.date_piece').orderBy('p.id').execute();
  const ids = pieces.map((p) => p.id);
  const lignes = await db.selectFrom('achats.ligne').select(['piece', 'taux_tva']).select((eb) => [eb.fn.sum<string>('ht').as('base'), eb.fn.sum<string>('tva').as('tva')])
    .where('entreprise', '=', entreprise).where('piece', 'in', ids).groupBy(['piece', 'taux_tva']).orderBy('taux_tva').execute();
  const reglements = await db.selectFrom('achats.reglement').select(['id', 'ref_v10', 'piece', 'date_reglement', 'montant', 'cours'])
    .where('entreprise', '=', entreprise).where('piece', 'in', ids).orderBy('rang').execute();
  const qui = [...new Set(pieces.map((p) => p.fournisseur).filter((f) => f !== null))];
  const tiers = qui.length ? await db.selectFrom('socle.tiers').select(['id', 'ref_v10', 'raison_sociale', 'nature', 'identifiant', 'type_identifiant', 'naissance', 'adresse', 'email', 'telephone'])
    .where('entreprise', '=', entreprise).where('id', 'in', qui).execute() : [];
  const parId = new Map(tiers.map((t) => [t.id, t]));

  const enPiece = (p: (typeof pieces)[number]): PieceRetenue => ({
    cle: p.id, nature: p.nature as NatureAchat, date: p.date_piece, numero: p.numero_fournisseur, objet: p.nature_rs,
    devise: { code: p.devise, decimales: p.decimales }, cours: p.cours ?? undefined, tauxRetenue: p.taux_retenue,
    totaux: {
      netAPayer: p.net_a_payer, retenue: p.retenue,
      tvaParTaux: new Map(lignes.filter((l) => l.piece === p.id).map((l) => [l.taux_tva, { base: BigInt(l.base), tva: BigInt(l.tva), deductible: 0n }])),
    },
    // La clé du règlement donne sa référence au certificat : celle de l'application, qu'un règlement retiré puis remis
    // (« Annuler ») retrouve ; il n'y a alors rien à rectifier.
    reglements: reglements.filter((r) => r.piece === p.id).map((r) => ({ cle: r.ref_v10 ?? r.id, date: r.date_reglement, montant: r.montant, cours: r.cours ?? undefined })),
  });
  const beneficiaire = (id: string | null): Beneficiaire => {
    const t = id ? parId.get(id) : undefined, matricule = t?.type_identifiant === 'matricule' ? t.identifiant ?? '' : '';
    return {
      cle: t?.id ?? '', nom: t?.raison_sociale ?? '', adresse: t?.adresse ?? '', courriel: t?.email ?? '', telephone: t?.telephone ?? '', resident: t?.nature !== 'etranger',
      personne: personneDuMatricule(matricule), matricule, cin: t?.type_identifiant === 'cin' ? t.identifiant ?? '' : '', naissance: t?.naissance ?? '',
    };
  };
  return {
    familles: pieces.filter((p) => p.lie === null).map((p) => ({ tete: enPiece(p), rattachees: pieces.filter((x) => x.lie === p.id).map(enPiece), beneficiaire: beneficiaire(p.fournisseur) })),
    refs: new Map(pieces.map((p) => [p.id, p.ref_v10])),
    fournisseurs: new Map(pieces.flatMap((p) => { const t = p.fournisseur ? parId.get(p.fournisseur) : undefined; return t ? [[p.id, { id: t.id, ref: t.ref_v10, nom: t.raison_sociale }] as const] : []; })),
  };
}

// L'entreprise elle-même : son matricule est sur sa fiche (que le cabinet ne lit pas), et celle du serveur le suit.
async function declarantDe(tx: Transaction, entreprise: string): Promise<Declarant> {
  const fiche = await objetDuDossier(tx, entreprise, '_racine', 'company');
  const e = await requetes(tx).selectFrom('socle.entreprise').select('matricule_fiscal').where('id', '=', entreprise).executeTakeFirst();
  const matricule = (typeof fiche?.matricule === 'string' && fiche.matricule.trim()) || e?.matricule_fiscal || '';
  return { matricule, personne: personneDuMatricule(matricule) };
}

// ── Les fichiers du mois ─────────────────────────────────────────────────────────────────────────
const depotsDuMois = (tx: Transaction, entreprise: string, mois: string) => requetes(tx).selectFrom('achats.tej_depot as d')
  .leftJoin('socle.utilisateur as p', 'p.id', 'd.prepare_par').leftJoin('socle.utilisateur as q', 'q.id', 'd.depose_par')
  .select(['d.id', 'd.acte', 'd.nom', 'd.certificats', 'd.nombre', 'd.retenue', 'd.etat', 'd.prepare_le', 'd.depose_le', 'd.refuse_le', 'd.motif', 'p.nom as prepare_par', 'q.nom as depose_par'])
  .where('d.entreprise', '=', entreprise).where('d.mois', '=', mois).orderBy('d.prepare_le').orderBy('d.id').execute();
type Depot = Awaited<ReturnType<typeof depotsDuMois>>[number];
const contenuDe = (d: Depot) => d.certificats as unknown as ContenuTej;

async function lireMois(tx: Transaction, entreprise: string, mois: string) {
  const natures = await naturesDuMois(tx, entreprise, mois);
  const { familles, refs, fournisseurs } = await famillesDeLaPeriode(tx, entreprise, `${mois}-01`, leMoisSuivant(mois));
  const m = moisTej(mois, familles, (natures ?? []).map((n): NatureRetenue => ({ code: n.code, tej: n.tej, taux: BigInt(n.taux) })));
  const declarant = await declarantDe(tx, entreprise);
  const depots = await depotsDuMois(tx, entreprise, mois);
  const deposes = depots.filter((d) => d.etat === 'depose');
  const connus = certificatsDeposes(deposes.map(contenuDe));
  return { natures, refs, fournisseurs, m, declarant, depots, deposes, connus, change: changementsTej(connus, m.certificats) };
}

const bref = (c: CertificatFige) => ({ reference: c.reference, numero: c.numero, fournisseur: c.nom, date: c.date, retenue: dinars(BigInt(c.retenue)) });

// Le mois tel qu'il se montre : ses certificats et ce qui leur manque, ce qui se dépose à la main, ses fichiers, et ce qui a
// changé depuis le dépôt. Les montants en texte exact.
export async function vueDuMois(tx: Transaction, entreprise: string, mois: string) {
  const { natures, refs, fournisseurs, m, declarant, depots, deposes, change } = await lireMois(tx, entreprise, mois);
  const piece = (id: string) => ({ id, ref: refs.get(id) ?? null }), fournisseur = (id: string) => fournisseurs.get(id) ?? null;
  return {
    mois, limite: limiteTej(mois), natures,
    declarant: { matricule: declarant.matricule, manques: manquesDuDeclarant(declarant) },
    certificats: m.certificats.map((c) => ({
      reference: c.reference, piece: { ...piece(c.piece), numero: c.numero }, fournisseur: fournisseur(c.piece), date: c.date, nature: c.objet, taux: versTexte(c.tauxRetenue, 4),
      ht: dinars(c.ht), tva: dinars(c.tva), ttc: dinars(c.ttc), retenue: dinars(c.retenue), net: dinars(c.net),
      manques: m.manques.filter((x) => x.reglement === c.reglement).map((x) => x.quoi),
      tauxAttendu: m.ecartsDeTaux.filter((x) => x.reglement === c.reglement).map((x) => versTexte(x.attendu, 4))[0] ?? null,
    })),
    hors: m.hors.map((h) => ({ piece: piece(h.piece), fournisseur: fournisseur(h.piece), date: h.date, motif: h.motif, retenue: dinars(h.retenue) })),
    total: { ht: dinars(m.total.ht), tva: dinars(m.total.tva), ttc: dinars(m.total.ttc), retenue: dinars(m.total.retenue), net: dinars(m.total.net) },
    retenueDuMois: dinars(m.retenueDuMois),
    depots: depots.map((d) => ({
      id: d.id, acte: d.acte, nom: d.nom, etat: d.etat, nombre: d.nombre, retenue: dinars(d.retenue), prepareLe: d.prepare_le.toISOString(), preparePar: d.prepare_par,
      deposeLe: d.depose_le, deposePar: d.depose_par, refuseLe: d.refuse_le, motif: d.motif,
    })).reverse(),
    depuis: deposes.length ? { ajouter: change.ajouter.map((c) => bref(figerCertificat(c))), modifier: change.modifier.map((c) => bref(figerCertificat(c))), annuler: change.annuler.map(bref) } : null,
  };
}

// Deux personnes du même mois passent l'une après l'autre : le second fichier part de ce que le premier a laissé.
const unParUn = (tx: Transaction, entreprise: string, mois: string) => tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`tej:${entreprise}:${mois}`]);

const enTrace = (d: Pick<Depot, 'nom' | 'nombre' | 'retenue'>) => ({ nom: d.nom, nombre: d.nombre, retenue: d.retenue });

// Préparer le fichier du mois : le premier, ou un rectificatif quand un dépôt est déjà noté. Un fichier préparé et pas encore
// déposé laisse sa place au nouveau.
export async function preparerFichier(tx: Transaction, entreprise: string, utilisateur: string, mois: string): Promise<string> {
  const db = requetes(tx), quand = enTexte(mois);
  if (`${mois}-01` > aujourdhuiATunis()) throw new Refus('achats.tej.a_venir', { valeurs: { mois: quand } });
  await unParUn(tx, entreprise, mois);
  const { natures, m, declarant, depots, deposes, change } = await lireMois(tx, entreprise, mois);
  if (!natures?.length) throw new Refus('achats.tej.natures_absentes');
  if (manquesDuDeclarant(declarant).length) throw new Refus('achats.tej.declarant');
  if (m.manques.length) {
    const n = new Set(m.manques.map((x) => x.reglement)).size;
    throw new Refus(n > 1 ? 'achats.tej.incomplets' : 'achats.tej.incomplet', { valeurs: { n: String(n) } });
  }
  const dernier = deposes.at(-1), rien = !change.ajouter.length && !change.modifier.length && !change.annuler.length;
  // L'entreprise ne voit pas les personnes de son cabinet : sans nom, c'est lui.
  if (rien && dernier) throw new Refus(dernier.depose_par ? 'achats.tej.deja_depose' : 'achats.tej.deja_depose_cabinet', { valeurs: { mois: quand, le: jourEnTexte(dernier.depose_le ?? ''), ...(dernier.depose_par ? { par: dernier.depose_par } : {}) } });
  if (rien) throw new Refus('achats.tej.rien', { valeurs: { mois: quand } });

  const { nom, xml } = fichierTej({ declarant, mois, acte: dernier ? 1 : 0, ajouter: change.ajouter, modifier: change.modifier, annuler: change.annuler.map((c) => c.reference) });
  const attend = depots.find((d) => d.etat === 'prepare');
  if (attend) await db.deleteFrom('achats.tej_depot').where('id', '=', attend.id).execute();
  const contenu: ContenuTej = { ajouter: change.ajouter.map(figerCertificat), modifier: change.modifier.map(figerCertificat), annuler: change.annuler.map((c) => c.reference) };
  const nombre = change.ajouter.length + change.modifier.length + change.annuler.length;
  const { id } = await db.insertInto('achats.tej_depot').values({
    entreprise, mois, acte: dernier ? 1 : 0, nom, contenu: xml, empreinte: createHash('sha256').update(xml).digest('hex'), certificats: JSON.stringify(contenu),
    nombre, retenue: m.total.retenue, prepare_par: utilisateur,
  }).returning('id').executeTakeFirstOrThrow();
  await tracer(tx, entreprise, 'achats.tej.preparer', { type: 'tej', id }, attend ? enTrace(attend) : null, { nom, nombre, retenue: m.total.retenue });
  return id;
}

export async function fichierPrepare(tx: Transaction, entreprise: string, id: string) {
  return (await requetes(tx).selectFrom('achats.tej_depot').select(['nom', 'contenu', 'mois']).where('entreprise', '=', entreprise).where('id', '=', id).executeTakeFirst()) ?? null;
}

// Noter ce qui est arrivé au fichier : déposé (le jour), refusé par TEJ (son motif), ou finalement pas déposé.
export type Note = { etat: 'depose'; le: string } | { etat: 'refuse'; motif: string | null } | { etat: 'prepare' };
export async function noterDepot(tx: Transaction, entreprise: string, utilisateur: string, id: string, note: Note): Promise<string | null> {
  const db = requetes(tx);
  const cible = await db.selectFrom('achats.tej_depot').select('mois').where('entreprise', '=', entreprise).where('id', '=', id).executeTakeFirst();
  if (!cible) return null;
  await unParUn(tx, entreprise, cible.mois);
  const depots = await depotsDuMois(tx, entreprise, cible.mois), d = depots.find((x) => x.id === id);
  if (!d) return null;
  const aujourdhui = aujourdhuiATunis();
  if (note.etat === 'depose') {
    if (d.etat !== 'prepare') throw new Refus('achats.tej.pas_a_deposer');
    // Un fichier ne se dépose ni avant d'exister, ni demain.
    if (note.le > aujourdhui || note.le < aujourdhuiATunis(d.prepare_le)) throw new Refus('achats.tej.jour_du_depot', { valeurs: { du: jourEnTexte(aujourdhuiATunis(d.prepare_le)), au: jourEnTexte(aujourdhui) } });
    await db.updateTable('achats.tej_depot').set({ etat: 'depose', depose_le: note.le, depose_par: utilisateur }).where('id', '=', id).execute();
  } else {
    if (d.etat !== 'depose') throw new Refus('achats.tej.pas_depose');
    // Le rectificatif déposé après lui dit « ceci a changé » : sans le premier, il ne veut plus rien dire.
    const apres = depots.slice(depots.indexOf(d) + 1);
    const suivant = apres.find((x) => x.etat === 'depose');
    if (suivant) throw new Refus('achats.tej.suivant', { valeurs: { mois: enTexte(cible.mois), le: jourEnTexte(suivant.depose_le ?? '') } });
    for (const x of apres.filter((y) => y.etat === 'prepare')) {
      await db.deleteFrom('achats.tej_depot').where('id', '=', x.id).execute();
      await tracer(tx, entreprise, 'achats.tej.deposer', { type: 'tej', id: x.id }, enTrace(x), null);
    }
    await db.updateTable('achats.tej_depot').set(note.etat === 'refuse' ? { etat: 'refuse', refuse_le: aujourdhui, refuse_par: utilisateur, motif: note.motif } : { etat: 'prepare', depose_le: null, depose_par: null })
      .where('id', '=', id).execute();
  }
  await tracer(tx, entreprise, 'achats.tej.deposer', { type: 'tej', id }, { etat: d.etat, le: d.depose_le }, { etat: note.etat, ...(note.etat === 'depose' ? { le: note.le } : note.etat === 'refuse' ? { motif: note.motif } : {}) });
  return cible.mois;
}
