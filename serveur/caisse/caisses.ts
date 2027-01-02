// Les caisses d'une entreprise (1.390.376 ; docs/caisse.md, « Plusieurs caisses »). Une épicerie en a une ; une boutique aux
// heures de pointe, deux ou trois. Chacune a son nom, son tiroir (un compte de caisse du dossier), sa série de tickets et
// ses Z, et un seul appareil la tient à la fois. Avec une seule caisse, rien de tout cela ne se voit.
//
//   - Le propriétaire et l'administrateur les ajoutent, les renomment, les retirent. Une caisse retirée garde ses tickets et
//     ses Z ; son compte reste dans la Trésorerie.
//   - Ce qu'une caisse de plus coûte se dit avant de l'ajouter (docs/cadrage/07 : comprise dans l'offre, ou au-delà).

import { z } from 'zod';
import { versTexte } from '../../moteur/argent.ts';
import { ceQueLOffreCompte } from '../abonnement/offre.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { tracer } from '../trace.ts';
import { appliquer } from '../v10/dossier.ts';
import { rendre, t } from '../../textes/index.ts';
import { compteDuTiroir } from './sortie.ts';
import './textes.ts';

// La caisse d'une entreprise qui n'en a encore ouvert aucune : elle n'a pas d'identité, l'écran la désigne ainsi.
const PREMIERE = 'premiere';
export type Caisse = { id: string; nom: string; compte: string | null; prefixe: string; appareil: string | null; depot: string | null };

// (1.390.423) Le magasin d'une caisse, quand son dépôt est toujours au dossier ; sinon le principal, qui ne se nomme pas (`null`).
const DEPOT_PRINCIPAL = 'principal';
const SON_DEPOT = `select d.cle from socle.dossier_v10 d where d.entreprise = k.entreprise and d.collection = 'depots' and d.cle = k.depot_v10`;
export async function depotDeLaSession(tx: Transaction, ent: string, session: string): Promise<string | null> {
  return ((await tx.query(`select (${SON_DEPOT}) depot from caisse.session s join caisse.caisse k on k.id = s.caisse where s.id = $1 and s.entreprise = $2`, [session, ent])).rows[0]?.depot ?? null) as string | null;
}
const estAuDossier = async (tx: Transaction, ent: string, depot: string): Promise<boolean> =>
  !!(await tx.query(`select 1 from socle.dossier_v10 where entreprise = $1 and collection = 'depots' and cle = $2`, [ent, depot])).rowCount;
// D'où sort un ticket : le magasin de sa caisse. Fait sans réseau, celui que le poste avait en le vendant (`sansReseau`, ce que dit le
// ticket) : la marchandise est partie de là, même si le propriétaire a changé le magasin avant le retour du réseau.
export async function depotDuTicket(tx: Transaction, ent: string, session: string, sansReseau?: { dit: unknown }): Promise<string | undefined> {
  if (!sansReseau) return await depotDeLaSession(tx, ent, session) ?? undefined;
  const { dit } = sansReseau;
  return typeof dit === 'string' && dit !== DEPOT_PRINCIPAL && await estAuDossier(tx, ent, dit) ? dit : undefined;
}
// Celui de la caisse que cet appareil tient ; `undefined` s'il n'en tient aucune.
export async function magasinDuPoste(tx: Transaction, ent: string, appareil: string | null): Promise<string | null | undefined> {
  const r = (await tx.query(`select (${SON_DEPOT}) depot from caisse.session s join caisse.caisse k on k.id = s.caisse where s.entreprise = $1 and s.appareil = $2 and s.fermee_le is null limit 1`, [ent, appareil])).rows[0] as { depot: string | null } | undefined;
  return r ? r.depot : undefined;
}

export const caissesActives = async (tx: Transaction, ent: string) => (await tx.query(`select id, nom, compte_v10 compte, prefixe, appareil, (${SON_DEPOT}) depot from caisse.caisse k
  where entreprise = $1 and active order by cree_le, id`, [ent])).rows as Caisse[];

// La première caisse naît seule (à la première ouverture, ou quand on en ajoute une deuxième). (1.390.386, S7) Elle porte le nom
// qu'on lui a donné en la créant, celui de son compte (« Rez-de-chaussée ») ; « Caisse 1 » seulement s'il n'y en a pas, ou s'il
// est déjà pris par une caisse retirée.
type CompteDuDossier = { cle: string; rang: number | null; revision: string; contenu: Record<string, unknown> };
const lireCompte = async (tx: Transaction, ent: string, cle: string | undefined) => (cle ? (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and cle = $2`, [ent, cle])).rows[0] as CompteDuDossier | undefined : undefined);
const nomDuCompte = (c: CompteDuDossier | undefined) => (typeof c?.contenu.name === 'string' ? c.contenu.name.trim().slice(0, 60) : '');
async function nomDeLaPremiere(tx: Transaction, ent: string): Promise<string> {
  const nom = nomDuCompte(await lireCompte(tx, ent, await compteDuTiroir(tx, ent)));
  const pris = nom ? (await tx.query('select 1 from caisse.caisse where entreprise = $1 and lower(nom) = lower($2)', [ent, nom])).rowCount : 1;
  return pris ? rendre(t('caisse.nom_par_defaut'), 'fr') : nom;
}
export async function premiereCaisse(tx: Transaction, ent: string): Promise<Caisse> {
  const [c] = await caissesActives(tx, ent);
  if (c) return c;
  return (await tx.query(`insert into caisse.caisse (entreprise, nom) values ($1, $2) returning id, nom, compte_v10 compte, prefixe, appareil, null depot`,
    [ent, await nomDeLaPremiere(tx, ent)])).rows[0] as Caisse;
}

// (1.390.386, S26) Qui a vendu, et à quelle caisse quand il y en a plusieurs : le ticket le garde, imprimé tout de suite ou plus tard.
export async function venduPar(tx: Transaction, ent: string, session: string): Promise<{ par: string; caisse?: string }> {
  const r = (await tx.query(`select (select nom from socle.utilisateur where id = socle.moi()) par, k.nom caisse, (select count(*)::int from caisse.caisse where entreprise = $1 and active) n
    from caisse.session s join caisse.caisse k on k.id = s.caisse where s.id = $2`, [ent, session])).rows[0] as { par: string | null; caisse: string; n: number } | undefined;
  return { par: r?.par ?? '', ...(r && r.n > 1 ? { caisse: r.caisse } : {}) };
}

// Ce que l'écran montre des caisses : qui tient laquelle, ce que son dernier Z a compté, et ce que ce Z attendait (1.390.386 :
// l'écran disait « devait contenir 0,000 DT »). L'attendu suit la règle des Z passés : au propriétaire et à l'administrateur, et à
// qui avait ouvert ou fermé la session.
export async function lesCaisses(tx: Transaction, ent: string, appareil: string | null, decimales: number) {
  const l = (await tx.query(`select k.id, k.nom, k.compte_v10, k.prefixe, k.appareil, (${SON_DEPOT}) depot, s.id session, s.appareil tenue, s.appareil_nom, s.ouverte_le, u.nom qui, s.fond, z.z, z.fermee_le,
        (socle.moi() in (z.ouverte_par, z.fermee_par) or socle.mes_roles($1) && array['proprietaire', 'administrateur']) lit_le_z
      from caisse.caisse k
      left join caisse.session s on s.caisse = k.id and s.fermee_le is null
      left join socle.utilisateur u on u.id = s.ouverte_par
      left join lateral (select z, fermee_le, ouverte_par, fermee_par from caisse.session x where x.caisse = k.id and x.fermee_le is not null order by x.fermee_le desc limit 1) z on true
     where k.entreprise = $1 and k.active order by k.cree_le, k.id`, [ent])).rows as
    { id: string; nom: string; compte_v10: string | null; appareil: string | null; depot: string | null; session: string | null; tenue: string | null; appareil_nom: string; ouverte_le: Date; qui: string; fond: string; z: { compte?: string; attendu?: string } | null; fermee_le: Date | null; lit_le_z: boolean | null }[];
  const comptes: Awaited<ReturnType<typeof compteDuTiroir>>[] = [];
  for (const k of l) comptes.push(await compteDuTiroir(tx, ent, k.compte_v10)); // l'une après l'autre (docs/mise-en-ligne.md, B11)
  return l.map((k, i) => ({ id: k.id, nom: k.nom, compte: comptes[i] ?? null, depot: k.depot, mienne: appareil !== null && k.appareil === appareil,
    session: k.session ? { id: k.session, fond: versTexte(BigInt(k.fond), decimales), ouverteLe: k.ouverte_le, qui: k.qui, appareil: k.appareil_nom, ici: k.tenue === appareil } : null,
    dernierZ: k.z && k.fermee_le ? { compte: k.z.compte ?? null, ...(k.lit_le_z ? { attendu: k.z.attendu ?? null } : {}), fermeeLe: k.fermee_le } : null }));
}

export function routesCaisses(): Route<never>[] {
  const nomDe = z.string().trim().min(1).max(60);
  const nomLibre = async (tx: Transaction, ent: string, nom: string, sauf: string | null) => {
    if ((await tx.query('select 1 from caisse.caisse where entreprise = $1 and lower(nom) = lower($2) and id is distinct from $3', [ent, nom, sauf])).rowCount) throw new Refus('caisse.nom_pris', { valeurs: { nom } });
  };
  // Ce qu'une caisse de plus change à l'abonnement, dit avant le geste.
  const cout: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/caisses', geste: 'caisse.caisses.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const o = await ceQueLOffreCompte(tx, ent);
      // (1.390.386, S7) La première, pas encore née, se montre telle qu'elle naîtra : la liste était vide, et le prix de la suivante
      // s'annonçait « rien de plus » à qui en avait déjà une.
      const nees = await caissesActives(tx, ent);
      const caisses = nees.length || !await compteDuTiroir(tx, ent) ? nees : [{ id: PREMIERE, nom: await nomDeLaPremiere(tx, ent), prefixe: 'TIC', depot: null }];
      const prix = ((await tx.query('select plateforme.prix_options_du_jour($1::date) p', [aujourdhuiATunis()])).rows[0]?.p ?? []) as { option: string; periodicite: string; montantHt: string }[];
      const parAn = prix.find((x) => x.option === 'caisse' && x.periodicite === 'annuel')?.montantHt;
      return { corps: { prixParAn: parAn ? versTexte(BigInt(parAn), 3) : null, caisses: caisses.map((c) => ({ id: c.id, nom: c.nom, prefixe: c.prefixe, depot: c.depot })), offre: o ? { nom: o.offre, comprises: o.inclus.caisses } : null } };
    },
  };
  // Le dépôt choisi existe au dossier ; le principal ne se note pas.
  const depotChoisi = async (tx: Transaction, ent: string, depot: string | undefined) => {
    if (!depot || depot === DEPOT_PRINCIPAL) return null;
    if (!await estAuDossier(tx, ent, depot)) throw new Refus('caisse.depot_inconnu');
    return depot;
  };
  const ajouter: Route<{ nom: string; depot?: string | undefined }> = {
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/caisses', geste: 'caisse.caisses.gerer',
    corps: z.object({ nom: nomDe, depot: z.string().max(200).optional() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const premiere = await premiereCaisse(tx, ent);
      const tiroir = await compteDuTiroir(tx, ent, premiere.compte);
      if (!tiroir) throw new Refus('caisse.premiere_sans_compte');
      await nomLibre(tx, ent, corps.nom, null);
      const depot = await depotChoisi(tx, ent, corps.depot);
      // La première nomme désormais son compte : archivé un jour, il ne laisserait pas sa place au tiroir d'une autre.
      if (!premiere.compte) await tx.query('update caisse.caisse set compte_v10 = $2 where id = $1', [premiere.id, tiroir]);
      const pris = new Set((await tx.query('select prefixe from caisse.caisse where entreprise = $1', [ent])).rows.map((r) => String(r.prefixe)));
      const n = Array.from({ length: 98 }, (_, i) => i + 2).find((i) => !pris.has(`TIC${i}`));
      if (!n) throw new Refus('caisse.trop_de_caisses');
      const id = String((await tx.query(`insert into caisse.caisse (entreprise, nom, prefixe, depot_v10) values ($1, $2, $3, $4) returning id`, [ent, corps.nom, `TIC${n}`, depot])).rows[0].id);
      const cle = `caisse-${id}`;
      const rang = Number((await tx.query(`select coalesce(max(rang), -1) + 1 n from socle.dossier_v10 where entreprise = $1 and collection = 'accounts'`, [ent])).rows[0].n);
      const contenu = { id: cle, name: corps.nom, kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: aujourdhuiATunis(), isDefault: false, statementBalance: null, statementDate: '' };
      const [ecrit] = await appliquer(tx, ent, qui.utilisateur, [{ collection: 'accounts', cle, rang, revision: null, contenu }], { serveur: true });
      await tx.query('update caisse.caisse set compte_v10 = $2 where id = $1', [id, cle]);
      await tracer(tx, ent, 'caisse.caisses.gerer', { type: 'caisse', id }, null, { nom: corps.nom, serie: `TIC${n}`, ...(depot ? { depot } : {}) });
      return { corps: { id, compte: { cle, rang, revision: ecrit?.revision ?? 1, contenu } } };
    },
  };
  const changer: Route<{ nom?: string | undefined; depot?: string | undefined; retirer?: boolean | undefined }> = {
    methode: 'PUT', chemin: '/entreprises/:entreprise/caisse/caisses/:caisse', geste: 'caisse.caisses.gerer',
    corps: z.object({ nom: nomDe.optional(), depot: z.string().max(200).optional(), retirer: z.boolean().optional() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const visee = params.caisse === PREMIERE ? (await premiereCaisse(tx, ent)).id : params.caisse ?? '';
      const c = (await tx.query('select id, nom, compte_v10 compte, depot_v10 depot from caisse.caisse where entreprise = $1 and id = $2 and active for update', [ent, visee])).rows[0] as { id: string; nom: string; compte: string | null; depot: string | null } | undefined;
      if (!c) throw new Refus('caisse.caisse_inconnue');
      let compte: { cle: string; rang: number | null; revision: number; contenu: Record<string, unknown> } | null = null;
      if (corps.nom !== undefined) {
        await nomLibre(tx, ent, corps.nom, c.id);
        await tx.query('update caisse.caisse set nom = $2 where id = $1', [c.id, corps.nom]);
        // Le tiroir et son compte portaient le même nom : ils changent ensemble, sinon la Trésorerie gardait l'ancien. Un compte que
        // l'on a nommé autrement garde le sien.
        const k = await lireCompte(tx, ent, await compteDuTiroir(tx, ent, c.compte));
        if (k && nomDuCompte(k) === c.nom && c.nom !== corps.nom) {
          const contenu = { ...k.contenu, name: corps.nom };
          const [ecrit] = await appliquer(tx, ent, qui.utilisateur, [{ collection: 'accounts', cle: k.cle, rang: k.rang, revision: Number(k.revision), contenu }], { serveur: true });
          compte = { cle: k.cle, rang: k.rang, revision: ecrit?.revision ?? Number(k.revision) + 1, contenu };
        }
      }
      // (1.390.423) Son magasin : dès le ticket suivant, même caisse ouverte. Les ventes déjà faites gardent le dépôt d'où elles sont sorties.
      const depot = corps.depot === undefined ? c.depot : await depotChoisi(tx, ent, corps.depot);
      if (depot !== c.depot) await tx.query('update caisse.caisse set depot_v10 = $2 where id = $1', [c.id, depot]);
      if (corps.retirer) {
        if ((await tx.query('select 1 from caisse.session where caisse = $1 and fermee_le is null', [c.id])).rowCount) throw new Refus('caisse.retirer_ouverte', { valeurs: { nom: c.nom } });
        if ((await caissesActives(tx, ent)).length < 2) throw new Refus('caisse.retirer_derniere');
        await tx.query('update caisse.caisse set active = false, appareil = null where id = $1', [c.id]);
      }
      await tracer(tx, ent, 'caisse.caisses.gerer', { type: 'caisse', id: c.id }, { nom: c.nom, ...(depot === c.depot ? {} : { depot: c.depot }) }, { ...(corps.nom === undefined ? {} : { nom: corps.nom }), ...(depot === c.depot ? {} : { depot }), ...(corps.retirer ? { retiree: true } : {}) });
      return { corps: { ok: true, ...(compte ? { compte } : {}) } };
    },
  };
  return [cout, ajouter, changer] as unknown as Route<never>[];
}
