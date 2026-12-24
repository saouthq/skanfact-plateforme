// (1.390.417) La déclaration annuelle de l'employeur, au serveur : il lit les bulletins et les fiches des salariés, demande aux
// achats ce qui a été versé aux fournisseurs (serveur/achats/employeur.ts), et laisse le moteur en tirer les lignes et les
// fichiers (moteur/employeur.ts). SkanFact ne dépose rien.
//
// Deux moitiés, deux droits : les salaires suivent la paie, les fournisseurs suivent les livres. Une moitié que la personne ne
// lit pas sort à `null`, jamais vide : « tu ne vois pas » n'est pas « il n'y a rien ». Le récapitulatif, qui additionne les
// deux, ne sort que pour qui les voit toutes les deux.

import {
  cahierDe, etatEmployeur, fichiersEmployeur, limiteEmployeur, manquesDeLEmployeur, SITUATIONS,
  type DeclarantEmployeur, type FichierEmployeur, type SalarieDeLAnnee, type Situation,
} from '../../moteur/employeur.ts';
import { versTexte } from '../../moteur/argent.ts';
import { t } from '../../textes/index.ts';
import { versementsDeLAnnee } from '../achats/porte.ts';
import { requetes, type Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { objetDuDossier, type Json } from '../v10/lecture.ts';
import './textes.ts';

const dinars = (v: bigint) => versTexte(v, 3);
const mot = (o: Json | undefined | null, cle: string) => { const v = o?.[cle]; return typeof v === 'string' ? v.trim() : ''; };

async function droitsDe(tx: Transaction, entreprise: string): Promise<{ salaires: boolean; fournisseurs: boolean }> {
  return (await tx.query(`select exists (select 1 from paie.mes_entreprises() e where e = $1) salaires, exists (select 1 from compta.mes_entreprises() e where e = $1) fournisseurs`, [entreprise])).rows[0] as { salaires: boolean; fournisseurs: boolean };
}

async function salariesDeLAnnee(tx: Transaction, entreprise: string, annee: number): Promise<{ salaries: SalarieDeLAnnee[]; refs: Map<string, string | null> }> {
  const lus = await requetes(tx).selectFrom('paie.bulletin as b').innerJoin('paie.salarie as s', 's.id', 'b.salarie')
    .select(['b.salarie', 's.ref_v10', 's.nom', 's.poste', 's.date_entree', 's.date_sortie', 'b.mois', 'b.enfants', 'b.assiette_cnss', 'b.cnss_salarie', 'b.irpp', 'b.css'])
    .where('b.entreprise', '=', entreprise).where('b.annee', '=', annee).orderBy('b.mois').orderBy('b.cree_le').orderBy('b.id').execute();
  const refs = [...new Set(lus.map((l) => l.ref_v10).filter((r) => r !== null))];
  const fiches = new Map((await tx.query(`select cle, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'employees' and cle = any($2::text[])`, [entreprise, refs]))
    .rows.map((r) => [r.cle as string, r.contenu as Json]));
  const parSalarie = new Map<string, SalarieDeLAnnee>();
  for (const l of lus) {
    const f = fiches.get(l.ref_v10 ?? ''), situation = mot(f, 'situationFamiliale');
    const s = parSalarie.get(l.salarie) ?? {
      cle: l.salarie, nom: l.nom, emploi: l.poste ?? '', adresse: mot(f, 'address'), piece: mot(f, 'cin'), sejour: mot(f, 'pieceType') === 'sejour',
      situation: SITUATIONS.find((x): x is Situation => x === situation) ?? null, entree: l.date_entree, sortie: l.date_sortie, bulletins: [],
    };
    // Ce qui reste après la CNSS, avant les abattements de l'impôt (À VÉRIFIER).
    s.bulletins.push({ mois: l.mois, enfants: l.enfants, imposable: l.assiette_cnss - l.cnss_salarie, irpp: l.irpp, css: l.css });
    parSalarie.set(l.salarie, s);
  }
  return { salaries: [...parSalarie.values()], refs: new Map(lus.map((l) => [l.salarie, l.ref_v10])) };
}

// L'entreprise elle-même : sa fiche (que le cabinet ne lit pas), sinon ce que le serveur sait d'elle.
async function declarantDe(tx: Transaction, entreprise: string): Promise<DeclarantEmployeur> {
  const fiche = await objetDuDossier(tx, entreprise, '_racine', 'company');
  const e = await requetes(tx).selectFrom('socle.entreprise').select(['raison_sociale', 'matricule_fiscal', 'ville']).where('id', '=', entreprise).executeTakeFirst();
  return {
    matricule: mot(fiche, 'matricule') || e?.matricule_fiscal || '', nom: mot(fiche, 'name') || e?.raison_sociale || '', activite: mot(fiche, 'activity'),
    adresse: mot(fiche, 'address'), ville: e?.ville ?? '',
  };
}

async function lireLAnnee(tx: Transaction, entreprise: string, annee: number) {
  const droits = await droitsDe(tx, entreprise), declarant = await declarantDe(tx, entreprise);
  const paie = droits.salaires ? await salariesDeLAnnee(tx, entreprise, annee) : null;
  const achats = droits.fournisseurs ? await versementsDeLAnnee(tx, entreprise, annee) : null;
  const etat = etatEmployeur(String(annee), { salaries: paie?.salaries ?? [], familles: achats?.familles ?? [], natures: achats?.natures ?? [], jusquau: aujourdhuiATunis() });
  return { droits, declarant, paie, achats, etat };
}

// L'année telle qu'elle se montre. Les montants en texte exact.
export async function vueEmployeur(tx: Transaction, entreprise: string, annee: number) {
  const { declarant, paie, achats, etat } = await lireLAnnee(tx, entreprise, annee), an = String(annee);
  const piece = (id: string) => ({ id, ref: achats?.refs.get(id) ?? null }), fournisseur = (id: string | undefined) => achats?.fournisseurs.get(id ?? '') ?? null;
  return {
    annee, limite: limiteEmployeur(an), cahier: cahierDe(an) !== null,
    declarant: { nom: declarant.nom, matricule: declarant.matricule, manques: manquesDeLEmployeur(declarant) },
    salaires: paie && etat.salaries.map((s) => ({
      salarie: { id: s.cle, ref: paie.refs.get(s.cle) ?? null, nom: s.nom }, du: s.du, au: s.au, jours: s.jours, mois: s.mois, situation: s.situation, enfants: s.enfants,
      brut: dinars(s.brut), irpp: dinars(s.irpp), css: dinars(s.css), net: dinars(s.net), manques: s.manques, vides: s.vides, sansBulletin: s.sansBulletin,
    })),
    fournisseurs: achats && {
      lignes: etat.beneficiaires.map((l) => ({
        fournisseur: fournisseur(l.pieces[0]), annexe: l.annexe, activite: l.activite, sansRetenue: l.sansRetenue, brut: dinars(l.brut), retenue: dinars(l.retenue), net: dinars(l.net),
        pieces: l.pieces.map(piece), manques: l.manques,
      })),
      aClasser: etat.aClasser.map((x) => ({ piece: piece(x.piece), fournisseur: fournisseur(x.piece), nature: x.objet, motif: x.motif, brut: dinars(x.brut), retenue: dinars(x.retenue) })),
      hors: etat.hors.map((h) => ({ piece: piece(h.piece), fournisseur: fournisseur(h.piece), date: h.date, motif: h.motif, retenue: dinars(h.retenue) })),
      retenue: dinars(etat.retenueFournisseurs),
    },
    recapitulatif: paie && achats && {
      lignes: etat.recapitulatif.map((l) => ({ ligne: l.ligne, libelle: t(`paie.employeur.ligne.${l.ligne}`), assiette: dinars(l.assiette), retenue: dinars(l.retenue) })),
      total: dinars(etat.total),
    },
  };
}

// Les fichiers à déposer. Chaque refus dit ce qui manque ; l'écran, avant lui, montre où le remplir.
export async function preparerFichiers(tx: Transaction, entreprise: string, annee: number): Promise<{ fichiers: FichierEmployeur[]; aLaMain: { nombre: number; retenue: string } | null }> {
  const { droits, declarant, etat } = await lireLAnnee(tx, entreprise, annee), an = String(annee);
  if (!droits.salaires || !droits.fournisseurs) throw new Refus(droits.salaires ? 'paie.employeur.sans_les_livres' : 'paie.employeur.sans_la_paie');
  if (an >= aujourdhuiATunis().slice(0, 4)) throw new Refus('paie.employeur.pas_finie', { valeurs: { annee: an } });
  if (!cahierDe(an)) throw new Refus('paie.employeur.sans_cahier', { valeurs: { annee: an } });
  if (manquesDeLEmployeur(declarant).length) throw new Refus('paie.employeur.declarant');
  if (!etat.salaries.length && !etat.beneficiaires.length && !etat.aClasser.length) throw new Refus('paie.employeur.rien', { valeurs: { annee: an } });
  const n = [...etat.salaries, ...etat.beneficiaires].filter((l) => l.manques.length).length + etat.aClasser.length;
  if (n) throw new Refus(n > 1 ? 'paie.employeur.incompletes' : 'paie.employeur.incomplete', { valeurs: { n: String(n) } });
  return {
    fichiers: fichiersEmployeur(etat, declarant),
    aLaMain: etat.hors.length ? { nombre: etat.hors.length, retenue: dinars(etat.hors.reduce((s, h) => s + h.retenue, 0n)) } : null,
  };
}
