// (1.390.420) La liasse en fichiers, au serveur : il lit les livres validés de l'année et de celle d'avant, et laisse le moteur les
// ranger dans les lignes de l'administration (moteur/liasse.ts). SkanFact ne dépose rien.
//
// Seules les écritures VALIDÉES comptent, comme dans la liasse à l'écran. Un brouillard qui reste dans l'un des deux exercices empêche
// les fichiers : le bilan déposé ne serait pas celui des livres une fois validés.

import { fichiersLiasse, formeDe, liasseDe, liassePrete, manquesDeLEntete, type Compte, type Depot, type Detail, type Entete, type Exercice, type FormeLiasse, type Retraitement } from '../../moteur/liasse.ts';
import { versTexte } from '../../moteur/argent.ts';
import { motif, t } from '../../textes/index.ts';
import type { Route } from '../app.ts';
import { requetes, type Transaction } from '../base.ts';
import type { Contexte } from '../connexion.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { montantLisible } from '../v10/accords.ts';
import { estObjet, objetDuDossier, type Json } from '../v10/lecture.ts';
import './textes.ts';

const dinars = (v: bigint) => versTexte(v, 3), dit = (v: bigint) => montantLisible(Number(v), 3, 'DT');
const mot = (o: Json | undefined | null, cle: string) => { const v = o?.[cle]; return typeof v === 'string' ? v.trim() : ''; };
type Bornes = { du: string; au: string; clos: boolean };

// Les bornes d'un exercice : celles que le livre a ouvertes (un premier exercice commence en cours d'année), sinon l'année civile.
async function bornesDe(tx: Transaction, entreprise: string, annee: number): Promise<Bornes> {
  const x = (await tx.query(`select to_char(du, 'YYYY-MM-DD') du, to_char(au, 'YYYY-MM-DD') au, clos_le is not null clos from compta.exercice where entreprise = $1 and annee = $2`, [entreprise, annee])).rows[0];
  return (x as Bornes | undefined) ?? { du: `${annee}-01-01`, au: `${annee}-12-31`, clos: false };
}

async function exerciceDe(tx: Transaction, entreprise: string, annee: number, noms: Json): Promise<Exercice & Bornes & { brouillard: number }> {
  const b = await bornesDe(tx, entreprise, annee), p = [entreprise, b.du, b.au];
  const nom = (compte: string) => mot(noms, compte);
  const soldes = (await tx.query(`select l.compte, sum(l.debit - l.credit)::text solde, coalesce(sum(l.debit - l.credit) filter (where e.journal = 'AN'), 0)::text ouverture
      from compta.ligne l join compta.ecriture e on e.id = l.ecriture
     where l.entreprise = $1 and e.statut = 'validee' and e.date_ecriture between $2::date and $3::date group by l.compte order by l.compte collate "C"`, p)).rows as { compte: string; solde: string; ouverture: string }[];
  const comptes = (cle: 'solde' | 'ouverture'): Compte[] => soldes.map((s) => ({ compte: s.compte, nom: nom(s.compte), solde: BigInt(s[cle]) })).filter((c) => c.solde !== 0n);
  // Une écriture et sa contre-passation, dans la même année, n'ont rien fait bouger : ni l'une ni l'autre n'est un achat ou une vente.
  const mouvements = (await tx.query(`select e.id::text ecriture, l.compte, (l.debit - l.credit)::text montant
      from compta.ligne l join compta.ecriture e on e.id = l.ecriture
     where l.entreprise = $1 and e.statut = 'validee' and e.journal <> 'AN' and e.date_ecriture between $2::date and $3::date and l.compte ~ '^(2|1[67]|50)'
       and not exists (select 1 from compta.ecriture c where c.entreprise = e.entreprise and c.statut = 'validee' and c.date_ecriture between $2::date and $3::date
                        and ((c.origine_type = 'contre_passation' and c.origine = e.id) or (e.origine_type = 'contre_passation' and c.id = e.origine)))
     order by e.id, l.rang`, p)).rows as { ecriture: string; compte: string; montant: string }[];
  // Un compte 28 général : chaque écriture dit son bien, par sa fiche d'immobilisation, sinon par le seul bien qu'elle touche. Toute la
  // vie des livres : un amortissement s'accumule.
  const amortis = (await tx.query(`select compte, sum(montant)::text montant from (
        select l.credit - l.debit montant, coalesce(
            (select i.fiche ->> 'compte' from compta.immobilisation_ecriture x join compta.immobilisation i on i.id = x.immobilisation
              where x.ecriture = case when e.origine_type = 'contre_passation' then e.origine else e.id end limit 1),
            (select min(b.compte) from compta.ligne b where b.ecriture = e.id and b.compte ~ '^2[0-4]' having count(distinct b.compte) = 1)) compte
          from compta.ligne l join compta.ecriture e on e.id = l.ecriture
         where l.entreprise = $1 and e.statut = 'validee' and e.journal <> 'AN' and e.date_ecriture <= $2::date and l.compte ~ '^28[12]?0*$') a
     where compte is not null group by compte order by compte collate "C"`, [entreprise, b.au])).rows as { compte: string; montant: string }[];
  const annuel = (await tx.query('select retraitements from compta.annuel where entreprise = $1 and annee = $2', [entreprise, annee])).rows[0] as { retraitements: { nature: Retraitement['nature']; montant: number }[] } | undefined;
  const brouillard = (await tx.query(`select count(*) n from compta.ecriture where entreprise = $1 and statut = 'brouillard' and date_ecriture between $2::date and $3::date`, p)).rows[0];
  return {
    ...b, comptes: comptes('solde'), ouverture: comptes('ouverture'), mouvements: mouvements.map((m) => ({ ...m, montant: BigInt(m.montant) })),
    amortis: amortis.map((a) => ({ compte: a.compte, montant: BigInt(a.montant) })), retraitements: (annuel?.retraitements ?? []).map((r) => ({ nature: r.nature, montant: BigInt(r.montant) })),
    brouillard: Number(brouillard?.n ?? 0),
  };
}

// Qui dépose : la fiche de l'entreprise (que son cabinet ne lit pas), sinon celle que le cabinet tient, sinon ce que le serveur sait.
async function enteteDe(tx: Transaction, entreprise: string, annee: number, b: Bornes, forme: FormeLiasse | null): Promise<Entete> {
  const fiche = await objetDuDossier(tx, entreprise, '_racine', 'company');
  const f = (await tx.query('select contenu from cabinet.fiche where entreprise = $1 order by modifie_le desc limit 1', [entreprise])).rows[0]?.contenu as Json | undefined;
  const e = await requetes(tx).selectFrom('socle.entreprise').select(['raison_sociale', 'matricule_fiscal', 'ville']).where('id', '=', entreprise).executeTakeFirst();
  const nom = mot(fiche, 'name') || e?.raison_sociale || '';
  return {
    matricule: mot(fiche, 'matricule') || e?.matricule_fiscal || '', nom, activite: mot(fiche, 'activity') || mot(f, 'activite'),
    adresse: mot(fiche, 'address') || [mot(f, 'adresse'), mot(f, 'ville')].filter(Boolean).join(', '), forme: forme ?? formeDe(nom, mot(fiche, 'formeJuridique') || mot(f, 'forme')),
    annee, du: b.du, au: b.au,
  };
}

async function lireLAnnee(tx: Transaction, entreprise: string, annee: number, forme: FormeLiasse | null) {
  const plan = (await tx.query('select socle.noms_du_cabinet($1) n', [entreprise])).rows[0]?.n as unknown, noms = estObjet(plan) ? plan : {};
  const exercice = await exerciceDe(tx, entreprise, annee, noms), avant = await exerciceDe(tx, entreprise, annee - 1, noms);
  return { exercice, avant, liasse: liasseDe(exercice, avant), entete: await enteteDe(tx, entreprise, annee, exercice, forme) };
}

// L'année telle qu'elle se montre. Les montants en texte exact ; un compte sans nom prend, à l'écran, celui de notre plan.
export async function vueLiasse(tx: Transaction, entreprise: string, annee: number, forme: FormeLiasse | null) {
  const { exercice, avant, liasse: l, entete } = await lireLAnnee(tx, entreprise, annee, forme);
  const detail = (d: Detail) => ({ compte: d.compte, nom: d.nom, montant: dinars(d.montant) });
  return {
    annee, du: exercice.du, au: exercice.au, clos: exercice.clos, brouillard: { annee: exercice.brouillard, avant: avant.brouillard },
    declarant: { nom: entete.nom, matricule: entete.matricule, activite: entete.activite, adresse: entete.adresse, forme: entete.forme, manques: manquesDeLEntete(entete) },
    formulaires: l.formulaires.map((f) => ({ code: f.code, lignes: f.lignes.map((x) => ({ ...x, valeurs: x.valeurs.map(dinars), comptes: x.comptes.map(detail) })) })),
    resultat: dinars(l.resultat), totalActif: dinars(l.totalActif), totalPassif: dinars(l.totalPassif), precedent: l.precedent,
    orphelins: l.orphelins.map((c) => ({ compte: c.compte, nom: c.nom, solde: dinars(c.solde) })), aRepartir: l.aRepartir.map(detail),
    negatifs: l.negatifs.map((x) => ({ ...x, montant: dinars(x.montant), comptes: x.comptes.map(detail) })),
    fluxInexplique: dinars(l.fluxInexplique),
    fiscal: { impotReintegre: l.fiscal.impotReintegre, resteDeficits: dinars(l.fiscal.resteDeficits), resteAmortissements: dinars(l.fiscal.resteAmortissements) },
    prete: liassePrete(l) && !exercice.brouillard && !avant.brouillard && !manquesDeLEntete(entete).length,
  };
}

// Les fichiers à déposer. Chaque refus dit ce qui manque et où ; l'écran, avant lui, les montre tous.
export async function fichiersDeLaLiasse(tx: Transaction, entreprise: string, annee: number, forme: FormeLiasse | null, depot: Depot) {
  if (!(await tx.query('select compta.peut_liasse($1) oui', [entreprise])).rows[0]?.oui) throw new Refus('compta.liasse.pas_toi');
  const { exercice, avant, liasse: l, entete } = await lireLAnnee(tx, entreprise, annee, forme), an = String(annee), an1 = String(annee - 1);
  if (exercice.au >= aujourdhuiATunis()) throw new Refus('compta.liasse.pas_finie', { valeurs: { annee: an } });
  if (!exercice.comptes.length) throw new Refus('compta.liasse.vide', { valeurs: { annee: an } });
  for (const [e, a] of [[exercice, an], [avant, an1]] as const) {
    if (e.brouillard) throw new Refus(e.brouillard > 1 ? 'compta.liasse.brouillards' : 'compta.liasse.brouillard', { valeurs: { annee: a, n: String(e.brouillard) } });
  }
  const orphelin = l.orphelins[0], partage = l.aRepartir[0], negatif = l.negatifs[0], manque = manquesDeLEntete(entete)[0];
  if (orphelin) throw new Refus('compta.liasse.orphelin', { valeurs: { compte: orphelin.compte, montant: dit(orphelin.solde) } });
  if (partage) throw new Refus('compta.liasse.a_repartir', { valeurs: { compte: partage.compte, montant: dit(partage.montant) } });
  if (l.precedent === 'manque' || l.precedent === 'non-reporte') throw new Refus(`compta.liasse.precedent_${l.precedent === 'manque' ? 'absent' : 'pas_reporte'}`, { valeurs: { annee: an, avant: an1 } });
  if (negatif) throw new Refus('compta.liasse.negatif', { valeurs: { ligne: negatif.nom, montant: dit(negatif.montant) } });
  if (manque) throw new Refus(`compta.liasse.sans_${manque}`);
  return { fichiers: fichiersLiasse(l, entete, depot) };
}

const champInvalide = (champ: string, raison: ReturnType<typeof t>) => ({ statut: 400 as const, corps: { motif: motif('commun.champ_invalide', { champ, raison }), champ } });
const anneeDe = (v: string | undefined) => { const n = Number(v); return Number.isInteger(n) && n >= 1901 && n <= 2999 ? n : null; };
const FORMES: readonly string[] = ['SC', 'SP', 'PP'];
const formeLue = (v: string | undefined): FormeLiasse | null | undefined => (!v ? null : FORMES.includes(v) ? v as FormeLiasse : undefined);

export function routesLiasse(ctx: Contexte): Route<never>[] {
  void ctx;
  const routes: Route<never>[] = [];
  const ajouter = <C>(r: Route<C>) => { routes.push(r as unknown as Route<never>); };
  // `forme` : la forme juridique choisie, quand ni la fiche ni la raison sociale ne la disent.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/liasse/:annee', geste: 'compta.livres.voir', instantane: true,
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const annee = anneeDe(params.annee), forme = formeLue(query.forme);
      if (annee === null) return champInvalide('annee', t('compta.champ.annee'));
      return forme === undefined ? champInvalide('forme', t('compta.champ.forme')) : { corps: await vueLiasse(tx, params.entreprise ?? '', annee, forme) };
    },
  });
  // Les cinq fichiers. `acte` : 0 spontané, 1 rectificatif, 2 régularisation ; `nature` : D définitif, P provisoire.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/liasse/:annee/fichiers', geste: 'compta.liasse.preparer', instantane: true,
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const annee = anneeDe(params.annee), forme = formeLue(query.forme), acte = query.acte ?? '0', nature = query.nature ?? 'D';
      if (annee === null) return champInvalide('annee', t('compta.champ.annee'));
      if (forme === undefined) return champInvalide('forme', t('compta.champ.forme'));
      if (!/^[012]$/.test(acte)) return champInvalide('acte', t('compta.champ.acte'));
      if (nature !== 'P' && nature !== 'D') return champInvalide('nature', t('compta.champ.nature_depot'));
      return { corps: await fichiersDeLaLiasse(tx, params.entreprise ?? '', annee, forme, { acte: Number(acte) as Depot['acte'], nature }) };
    },
  });
  return routes;
}
