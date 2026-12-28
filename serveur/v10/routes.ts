// Les routes du dossier v10 (0011) : le point de contact de l'interface v10 (web/public/plateforme/
// pont.js) lit le dossier entier, y renvoie les objets qui changent, et fait émettre une facture ou un
// avoir par le serveur. Une clé de l'API n'y entre pas (gestes « horsCle ») : un logiciel branché passe par les
// routes de chaque module.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { motif, rendre, t } from '../../textes/index.ts';
import type { Route } from '../app.ts';
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import { sceller } from '../coffre.ts';
import { mettreEnQuarantaine, type Contexte } from '../connexion.ts';
import { Refus, texteDuRefus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { tracer } from '../trace.ts';
import { accordRemiseDeLaPiece, commandeDuServeur, depassementDuServeur, estResponsable, remiseDuServeur } from './accords.ts';
import { refuserSiLectureSeule } from '../abonnement/condition.ts';
import { avecSesTickets, EMPREINTE_REGLES, filtrer, mesRoles, permet, promotionsFinies, regleDe, sansCeQuIlNeLitPas } from './droits.ts';
import { prochainNumeroV10 } from './numerotation.ts';
import { appliquer, Conflit, emettreDepuisV10, lireDepuis, lireDossier, marqueDeLecture, PARTIES_A_AUTEUR, type Changement } from './dossier.ts';
import { verserExemple } from './exemple.ts';
import { nombreEnTexte } from './lecture.ts';
import { rendUneIdentite } from '../paie/identite.ts';
import { etatDeNumerotation, sessionOuverte } from '../caisse/routes.ts';
import { empreinteDuPoste, PREMIERE, ticketDuPoste } from '../caisse/chaine.ts';
import { creditAuDela, depotDuTicket, noterLesPoints, payerParBon, venduPar, verifierLaRecompense, verifierLesBons, type MouvementEcrit } from '../caisse/porte.ts';
import { remiseAuDelaDuPlafond } from '../caisse/remise.ts';
import { codeDuResponsable } from '../caisse/retour.ts';
import { routesContrats } from './api-contrats.ts';
import { routesBoutique } from './boutique.ts';
import { poserCompte, renvoyer } from './envoi.ts';
import { demanderPaiement, verifierPaiement } from './paiement.ts';
import { demanderSignature, signerAvecLeCode } from './signature.ts';
import { routesPresence } from './presence.ts';
import type { Remis } from './series.ts';

// Une clé v10 : l'identifiant qu'elle a donné à l'objet, ou le nom d'un champ du dossier.
const cle = z.string().min(1).max(200);
const collection = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,60}$/);
// Un objet du dossier : du JSON, sans nombre à virgule (l'interface les écrit en texte exact).
const contenu: z.ZodType<unknown> = z.lazy(() => z.union([z.number().int(), z.string(), z.boolean(), z.null(), z.array(contenu), z.record(z.string(), contenu)]));

const changement = z.object({ collection, cle, rang: z.number().int().min(0).nullable(), revision: z.number().int().min(1).nullable(), contenu: contenu });

// Les parties qui disent qu'une entreprise a une paie (16 § 10.1, point 4 ; à sortir avec le Personnel, A1).
const PARTIES_DE_LA_PAIE = ['employees', 'payslips', 'advances', 'socialFilings'];

export function routesV10(ctx: Contexte): Route<never>[] {
  const routes: Route<never>[] = [];
  // Ce qui sert l'interface (le dossier v10) se ferme aux clés de l'API, quel que soit son geste.
  const ajouter = <C>(r: Route<C>) => { routes.push((r.chemin.includes('/dossier-v10') ? { ...r, sansCle: true } : r) as unknown as Route<never>); };
  routes.push(...routesPresence());

  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/dossier-v10', geste: 'socle.dossier.voir',
    traiter: async ({ params, query, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      // Chacun n'en lit que ce que ses rôles voient (brique 99), et l'écran sait ce qu'il ne doit ni montrer ni renvoyer.
      const ent = params.entreprise ?? '';
      const roles = await mesRoles(tx, ent);
      // Relire par différence (brique 119) : le poste qui a sa copie donne la marque de sa dernière lecture et ce qu'elle
      // supposait (cette base, cette personne, ces rôles) ; si rien de cela n'a changé, seul ce qui a changé depuis repart.
      // Sinon, tout. La personne en fait partie (brique 123) : au changement de caissier, le poste ne garde pas ce que
      // le précédent voyait (ses tickets, les pièces qu'il n'a pas faites).
      const { marque, avenir, base } = await marqueDeLecture(tx);
      const profil = `${base}/${qui.utilisateur}/${[...roles].sort().join(',')}/${EMPREINTE_REGLES}`;
      // Les pièces qu'un autre a faites (brique 117) : l'écran dit, avant le geste, qu'il ne les supprime pas. Seulement
      // pour qui n'est ni propriétaire ni administrateur (eux suppriment tout brouillon).
      const responsable = roles.some((r) => r === 'proprietaire' || r === 'administrateur');
      const autrui = responsable ? {} : Object.fromEntries((await tx.query(`select d.collection || '/' || d.cle k, coalesce(u.nom, '') nom from socle.dossier_v10 d
          left join socle.utilisateur u on u.id = d.cree_par
         where d.entreprise = $1 and d.collection = any($2) and d.cree_par is distinct from $3`, [ent, PARTIES_A_AUTEUR, qui.utilisateur])).rows.map((r) => [r.k, r.nom]));
      // (27/10/2026, maquette achat « Saisie · par Sarra ») Qui a saisi chaque achat : le prénom de son auteur, pour la frise
      // de la pièce. Rien que le prénom, et seulement pour les achats que la personne lit déjà.
      const saisiPar = !permet(roles, regleDe('purchases', '').voir, false) ? {} : Object.fromEntries((await tx.query(`select d.cle, split_part(coalesce(u.nom, ''), ' ', 1) prenom from socle.dossier_v10 d
          join socle.utilisateur u on u.id = d.cree_par where d.entreprise = $1 and d.collection = 'purchases'`, [ent])).rows.map((r) => [r.cle, r.prenom]));
      // (1.266.7 ; 16 § 10.1, point 4) Qui a droit à la masse salariale sans lire la paie (03 § 2.1 : la comptabilité interne,
      // la lecture) calcule sans elle : l'écran le dit dès que l'entreprise en a une. Un oui ou un non, jamais un nom ni un montant.
      const paieCachee = permet(roles, 'paie.masse.voir', false) && !permet(roles, 'paie.dossier.voir', false)
        && Boolean((await tx.query(`select exists (select 1 from socle.dossier_v10 where entreprise = $1 and collection = any($2::text[])) x`,
          [ent, PARTIES_DE_LA_PAIE])).rows[0]?.x);
      // (1.266.7 ; 16 § 10.1, point 13) Une CIN ou un RIB rendus en clair : la lecture se trace, une fois par réponse, comme
      // celle du cabinet (`paie.dossier.voir`, un geste sensible). Rien pour qui ne les reçoit pas.
      const tracerIdentites = async (objets: { collection: string; contenu?: unknown }[]) => {
        if (!rendUneIdentite(objets)) return;
        await tx.query(`insert into socle.audit (entreprise, utilisateur, cle_api, appareil, geste, lecture)
          values ($1, socle.moi(), socle.ma_cle(), $2, 'paie.dossier.voir', true)`, [ent, qui.appareil]);
      };
      // (1.390.125, COLLAB-19) Ses rôles, pour que l'accueil les nomme ; et, pour qui gère l'équipe, qui l'a rejointe ces
      // quatorze derniers jours : le nom et les rôles, rien d'autre — la cloche le dit au propriétaire.
      const arrivees = !responsable ? [] : (await tx.query(`select u.nom, m.roles, m.depuis from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
         where m.entreprise = $1 and m.actif and m.utilisateur <> $2 and not ('proprietaire' = any(m.roles)) and m.depuis > now() - interval '14 days'
         order by m.depuis desc limit 10`, [ent, qui.utilisateur])).rows.map((r) => ({ nom: String(r.nom ?? ''), roles: r.roles as string[], depuis: (r.depuis as Date).toISOString() }));
      // (1.390.393, essai de l'agence, Y45) Ce que le cabinet relié tient (« declarations », « paie »…), pour chaque membre : la
      // personne qui fait la paie, sans la messagerie, lisait « Tu déclares toi-même » d'une déclaration que le cabinet dépose.
      const mission = (await tx.query(`select perimetre from socle.mandat where entreprise = $1 and statut = 'actif' and (fin is null or fin >= current_date) limit 1`, [ent])).rows[0]?.perimetre as string[] | undefined;
      const plus = { paieCachee, roles: [...roles].sort(), arrivees, mission: mission ?? [] };
      const depuis = query.depuis ?? '';
      if (/^\d{1,20}$/.test(depuis) && query.profil === profil && BigInt(depuis) <= BigInt(marque)) {
        const d = await lireDepuis(tx, ent, depuis, avenir);
        const f = filtrer(roles, d.objets);
        const objets = await avecSesTickets(tx, ent, qui.utilisateur, roles, d.objets, f.objets);
        await tracerIdentites(objets);
        return { corps: { ...f, droits: { ...f.droits, ...plus }, objets, retires: [...filtrer(roles, d.retires).objets, ...promotionsFinies(roles, d.objets)], partiel: true, marque, profil, autrui, saisiPar } };
      }
      const tous = await lireDossier(tx, ent, qui.utilisateur);
      const f = filtrer(roles, tous);
      const objets = await avecSesTickets(tx, ent, qui.utilisateur, roles, tous, f.objets);
      await tracerIdentites(objets);
      return { corps: { ...f, droits: { ...f.droits, ...plus }, objets, marque, profil, autrui, saisiPar } };
    },
  });

  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/dossier-v10', geste: 'socle.dossier.modifier',
    corps: z.object({ changements: z.array(changement).min(1).max(2000) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      // (1.390.399) `remis` : ce que le serveur a écrit ou gardé d'autre que ce qu'on lui envoyait (un numéro de série), avec la raison.
      // `suite` : un passage d'argent corrigé après un comptage, ce que le serveur reprend de lui-même dans la Trésorerie.
      const remis: Remis[] = [], suite: MouvementEcrit[] = [], ent = params.entreprise ?? '';
      const revisions = await appliquer(tx, ent, qui.utilisateur, corps.changements as Changement[], { remis, suite });
      return { corps: { revisions, ...(remis.length ? { remis } : {}), ...(suite.length && permet(await mesRoles(tx, ent), regleDe('movements', '').voir, false) ? { suite } : {}) } };
    },
  });

  // (1.388.95, 03 § 2.1) Valider ou refuser l'inventaire qu'un magasinier a compté : ses écarts (`aValider`) entrent dans
  // le stock, ou s'effacent. Un geste du serveur, par qui valide les inventaires, avec sa trace : « celui qui compte n'est
  // pas celui qui valide », et la comptabilité interne, qui lit le stock sans l'écrire, valide quand même.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/dossier-v10/inventaires/:inventaire/decision', geste: 'stock.inventaire.valider',
    corps: z.object({ decision: z.enum(['valider', 'refuser']) }).strict(),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '', inventaire = params.inventaire ?? '';
      const lignes = (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'stockAdjustments'
          and contenu ->> 'source' = 'inventaire' and contenu ->> 'inventaireId' = $2 and contenu ->> 'aValider' = 'true' order by cle`, [ent, inventaire])).rows as
        { cle: string; rang: number | null; revision: string; contenu: Record<string, unknown> }[];
      if (!lignes.length) throw new Refus('v10.inventaire_rien_a_decider');
      const valider = corps.decision === 'valider';
      const changements = lignes.map((l) => {
        const reste = { ...l.contenu }; delete reste.aValider;
        return { collection: 'stockAdjustments', cle: l.cle, rang: l.rang, revision: Number(l.revision),
          contenu: valider ? { ...reste, validePar: qui.utilisateur, valideLe: aujourdhuiATunis() } : null };
      });
      const revisions = await appliquer(tx, ent, qui.utilisateur, changements, { serveur: true });
      await tracer(tx, ent, valider ? 'stock.inventaire.valider' : 'stock.inventaire.refuser', { type: 'inventaire_v10', id: null }, null, { inventaire, ecarts: lignes.length });
      return { corps: { ecarts: lignes.length, revisions, objets: changements.map((c, i) => ({ collection: c.collection, cle: c.cle, rang: c.rang, contenu: c.contenu, revision: revisions[i]?.revision ?? null })) } };
    },
  });

  // L'exemple de la v10, versé par le serveur dans l'entreprise d'essai, une fois (retour de Skander, 05/10/2026 ;
  // serveur/v10/exemple.ts) : « Voir un exemple rempli » et la découverte y mènent.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/exemple', geste: 'socle.dossier.modifier',
    traiter: async ({ params, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      return { corps: await verserExemple(tx, params.entreprise ?? '', qui.utilisateur, aujourdhuiATunis()) };
    },
  });

  // Émettre une facture, ou un avoir : chacun sa route, chacun son geste (03 § 2.1).
  const demande = z.object({
    document: z.record(z.string(), contenu), client: z.record(z.string(), contenu).nullable(),
    revision: z.number().int().min(1).nullable(), rang: z.number().int().min(0).nullable(), netAPayer: z.string().regex(/^-?\d+(\.\d+)?$/),
  });
  for (const [type, chemin, geste] of [['facture', 'emettre', 'ventes.facture.emettre'], ['avoir', 'emettre-avoir', 'ventes.avoir.emettre']] as const) {
    ajouter({
      methode: 'POST', chemin: `/entreprises/:entreprise/dossier-v10/${chemin}`, geste, corps: demande,
      traiter: async ({ params, corps, qui }, tx) => {
        if (!tx || !qui) throw new Error('transaction attendue');
        return { corps: await emettreDepuisV10(tx, params.entreprise ?? '', qui.utilisateur, corps as Parameters<typeof emettreDepuisV10>[3], type) };
      },
    });
  }

  // (1.329.0) Le numéro que la prochaine facture (ou le prochain avoir) PRENDRA, lu au serveur qui le donnera : la fenêtre
  // d'émission l'annonce, « Je facturais déjà » compris (numerotation.ts). Il se lit, il ne se réserve pas.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/dossier-v10/prochain-numero', geste: 'ventes.pieces.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const type = query.type === 'facture' || query.type === 'avoir' ? query.type : null;
      const date = String(query.date ?? '');
      if (!type) return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'type', raison: t('v10.prochain_type') }), champ: 'type' } };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'date', raison: 'AAAA-MM-JJ' }), champ: 'date' } };
      return { corps: await prochainNumeroV10(tx, params.entreprise ?? '', type, date) };
    },
  });

  // ── Le ticket de caisse (brique 115 ; docs/caisse.md) ───────────────────────────────────────────
  // Encaisser : le serveur numérote le ticket dans SA série (TIC), le scelle comme une facture (montants en entiers,
  // maillon du journal), puis enregistre son paiement dans le même geste. Un ticket est payé en entier à
  // l'encaissement : sinon rien n'est vendu, et aucun numéro n'est pris (tout s'annule).
  // La caisse sans réseau (brique 120 ; docs/caisse.md, H1 à H4) : le poste dit ce qu'il a fait (la session, le numéro
  // qu'il a imprimé, sa chaîne, l'heure au comptoir, sans réseau ou non). Le serveur émet comme toujours, puis compare :
  // un écart n'est jamais corrigé, il devient une alerte.
  const hex64 = z.string().regex(/^[0-9a-f]{64}$/);
  const poste = z.object({ session: z.string().uuid(), numero: z.string().min(1).max(60), precedente: hex64, empreinte: hex64,
    encaisseLe: z.string().datetime({ offset: true }), horsLigne: z.boolean() });
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/dossier-v10/ticket', geste: 'caisse.ticket.encaisser',
    corps: z.object({ document: z.record(z.string(), contenu), rang: z.number().int().min(0).nullable(), netAPayer: z.string().regex(/^\d+(\.\d+)?$/), poste: poste.optional(),
      responsable: z.object({ utilisateur: z.uuid(), code: z.string().trim().max(20) }).optional() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const doc = corps.document as Record<string, unknown>;
      let paiements = Array.isArray(doc.payments) ? doc.payments as Record<string, unknown>[] : [];
      // Le paiement fait le total, au millime (le reçu et le rendu restent sur le ticket, `caisse`).
      const dec = (corps.netAPayer.split('.')[1] ?? '').length;
      const paye = paiements.reduce((s, p) => s + depuisTexte(nombreEnTexte(p.amount), dec), 0n);
      // (1.390.371 ; docs/caisse.md, « Sur le compte du client ») Ce qui n'est pas payé au comptoir reste dû par un client
      // NOMMÉ, et l'écran le dit (`caisse.surCompte`) : un paiement oublié n'est jamais pris pour un crédit.
      const caisse = (doc.caisse && typeof doc.caisse === 'object' ? doc.caisse : {}) as Record<string, unknown>;
      const surCompte = caisse.surCompte === undefined || caisse.surCompte === null ? 0n : depuisTexte(nombreEnTexte(caisse.surCompte), dec);
      if (surCompte !== 0n) {
        if (corps.poste?.horsLigne) throw new Refus('caisse.credit_hors_ligne');
        if (typeof doc.clientId !== 'string' || !doc.clientId) throw new Refus('caisse.credit_sans_client');
        const reste = depuisTexte(corps.netAPayer, dec) - paye;
        if (surCompte < 0n || surCompte !== reste) throw new Refus('caisse.credit_faux', { valeurs: { credit: versTexte(surCompte, dec), reste: versTexte(reste, dec) } });
      }
      if (paye + surCompte !== depuisTexte(corps.netAPayer, dec)) throw new Refus('caisse.paiement_manquant', { valeurs: { paye: versTexte(paye, dec), total: corps.netAPayer } });
      // (1.390.367) Payé en plusieurs fois, chaque part est un vrai paiement : jamais négative, d'un moyen que la caisse connaît
      // (une part négative en espèces compensée par une carte fausserait le tiroir sans changer le total).
      if (!corps.poste?.horsLigne && (paiements.length > 1 || surCompte || paiements[0]?.method === 'bon') && paiements.some((x) => depuisTexte(nombreEnTexte(x.amount), dec) <= 0n || !['especes', 'carte', 'cheque', 'bon'].includes(String(x.method)))) {
        throw new Refus('caisse.paiement_part');
      }
      // La caisse ouverte sur CET appareil (brique 116) : un ticket ne s'encaisse que là (une caisse, un appareil).
      // Un ticket encaissé sans réseau revient dans SA session, même fermée entre-temps (dit en alerte).
      // Un poste en ligne qui croit tenir une session déjà finie (fermée d'ailleurs, puis rouverte) : sa numérotation est
      // périmée, il la réapprend avec la réponse ; rien à comparer.
      const ouverte = await sessionOuverte(tx, ent, qui.appareil);
      const p = corps.poste && (corps.poste.horsLigne || corps.poste.session === ouverte?.id) ? corps.poste : undefined;
      // Envoyé deux fois (la réponse perdue en route, 04 § 4), un ticket ne compte qu'une fois : le même ticket du même
      // poste rend ce qu'il a déjà rendu.
      if (p) {
        const deja = (await tx.query(`select d.contenu, d.revision, vp.numero_texte from caisse.ticket t join ventes.piece vp on vp.id = t.piece
            join socle.dossier_v10 d on d.entreprise = vp.entreprise and d.collection = 'documents' and d.cle = vp.ref_v10
           where t.entreprise = $1 and vp.ref_v10 = $2 and t.empreinte_poste = $3`, [ent, String(doc.id ?? ''), p.empreinte])).rows[0];
        if (deja) return { corps: { contenu: deja.contenu, revision: Number(deja.revision), numero: deja.numero_texte, caisse: await etatDeNumerotation(tx, ent, qui.appareil) } };
      }
      // L'abonnement en lecture seule (docs/abonnement.md) : un nouveau ticket, non ; un ticket encaissé sans réseau quand
      // l'abonnement courait encore, oui (la vente est faite, le ticket imprimé).
      await refuserSiLectureSeule(tx, ent, p?.horsLigne ? { faitLe: aujourdhuiATunis(new Date(p.encaisseLe)) } : {});
      let session: { id: string; ferme: boolean; compte: string | null; prefixe: string };
      if (p?.horsLigne) {
        const s = (await tx.query(`select s.id, s.appareil, s.fermee_le, k.compte_v10 compte, k.prefixe from caisse.session s join caisse.caisse k on k.id = s.caisse where s.id = $1 and s.entreprise = $2`, [p.session, ent])).rows[0] as
          { id: string; appareil: string; fermee_le: Date | null; compte: string | null; prefixe: string } | undefined;
        if (!s) throw new Refus('caisse.session_inconnue');
        if (s.appareil !== qui.appareil) throw new Refus('caisse.pas_ce_poste');
        session = { id: s.id, ferme: s.fermee_le !== null, compte: s.compte, prefixe: s.prefixe };
      } else {
        const s = ouverte;
        if (!s) throw new Refus('caisse.fermee', { bouton: 'caisse.session.ouvrir' });
        if (s.appareil !== qui.appareil) throw new Refus('caisse.ouverte_ailleurs', { valeurs: { appareil: s.appareil_nom, qui: s.qui } });
        session = { id: s.id, ferme: false, compte: s.compte, prefixe: s.prefixe };
      }
      paiements = await verifierLesBons(tx, ent, paiements, p?.horsLigne === true, session.compte);
      // La remise à la caisse (brique 125 ; docs/caisse.md, M1 à M4) : au-delà du plafond de l'entreprise (0 % par défaut),
      // le code d'un responsable présent, sauf pour un responsable lui-même. Sans réseau, le code ne se vérifie pas : le
      // ticket s'enregistre (c'est un fait), et l'écart se dit en alerte.
      // (1.390.378) La récompense de fidélité est une remise de l'entreprise, vérifiée ici : le plafond ne juge que celle du caissier.
      const recompense = await verifierLaRecompense(tx, ent, doc, p?.horsLigne === true);
      const remise = await remiseAuDelaDuPlafond(tx, ent, recompense ? { ...doc, discountRate: recompense.remise } : doc);
      let remiseCaisse: { taux: string; approuvePar: string } | null = null;
      let remiseSansAccord = false;
      if (remise && !(await estResponsable(tx, ent))) {
        if (p?.horsLigne) remiseSansAccord = true;
        else {
          const v = await codeDuResponsable(tx, ent, corps.responsable, qui.appareil,
            { sans: 'caisse.remise_sans_responsable', inconnu: 'caisse.remise_responsable_inconnu', faux: 'caisse.remise_code_faux', valeurs: remise });
          if ('reponse' in v) return v.reponse;
          remiseCaisse = { taux: remise.taux, approuvePar: v.approuvePar.nom };
        }
      }
      // Le crédit : dans l'encours autorisé de la fiche du client, le caissier vend ; au-delà, un responsable présent l'approuve.
      let creditCaisse: { approuvePar: string } | null = null;
      if (surCompte && !(await estResponsable(tx, ent))) {
        const au = await creditAuDela(tx, ent, String(doc.clientId), surCompte, dec);
        if (au) {
          const v = await codeDuResponsable(tx, ent, corps.responsable, qui.appareil, { sans: au.motif, inconnu: 'caisse.credit_responsable_inconnu', faux: 'caisse.remise_code_faux', valeurs: au.valeurs });
          if ('reponse' in v) return v.reponse;
          creditCaisse = { approuvePar: v.approuvePar.nom };
        }
      }
      // Le client, s'il y en a un, est celui du dossier (jamais celui de l'écran).
      let client: Record<string, unknown> | null = null;
      if (typeof doc.clientId === 'string' && doc.clientId) {
        client = (await tx.query(`select contenu from socle.dossier_v10 where entreprise = $1 and collection = 'clients' and cle = $2`, [ent, doc.clientId])).rows[0]?.contenu ?? null;
        if (!client) throw new Refus('caisse.client_inconnu');
      }
      // La dernière empreinte de la session (avant ce ticket) : la précédente attendue.
      const derniere = String((await tx.query(`select empreinte_poste from caisse.ticket where session = $1 and empreinte_poste is not null
        order by cree_le desc, piece desc limit 1`, [session.id])).rows[0]?.empreinte_poste ?? PREMIERE);
      const r = await emettreDepuisV10(tx, ent, qui.utilisateur, { document: { ...doc, payments: [], depotId: await depotDuTicket(tx, ent, session.id, p?.horsLigne ? { dit: doc.depotId } : undefined), vendu: await venduPar(tx, ent, session.id), ...(remiseCaisse ? { remiseCaisse } : {}), ...(creditCaisse ? { creditCaisse } : {}) }, client, revision: null, rang: corps.rang, netAPayer: corps.netAPayer }, 'facture', { ticket: true, horsLigne: p?.horsLigne === true, serieTicket: session.prefixe });
      const cle = String(doc.id);
      const piece = String((await tx.query(`insert into caisse.ticket (piece, entreprise, session, numero_poste, precedente, empreinte_poste, encaisse_le, hors_ligne, sur_compte)
        select id, entreprise, $3, $4, $5, $6, $7, $8, $9 from ventes.piece where entreprise = $1 and ref_v10 = $2 returning piece`,
      [ent, cle, session.id, p?.numero ?? null, p?.precedente ?? null, p?.empreinte ?? null, p?.encaisseLe ?? null, p?.horsLigne === true, surCompte.toString()])).rows[0].piece);
      // Ce que le serveur constate, sans rien corriger.
      if (p) {
        const alerter = (nature: string, detail: Record<string, unknown> = {}) => tx.query(`insert into caisse.alerte (entreprise, session, piece, nature, numero_poste, numero_serie, detail)
          values ($1, $2, $3, $4, $5, $6, $7)`, [ent, session.id, piece, nature, p.numero, r.numero, JSON.stringify(detail)]);
        if (p.numero !== r.numero) await alerter('numero');
        if (p.precedente !== derniere) await alerter('chaine', { attendue: derniere, recue: p.precedente });
        if (empreinteDuPoste(p.precedente, ticketDuPoste(doc, corps.netAPayer, p.numero, p.encaisseLe)) !== p.empreinte) await alerter('empreinte');
        if (session.ferme) await alerter('apres_fermeture');
        if (remiseSansAccord && remise) await alerter('remise', remise);
      }
      const points = await noterLesPoints(tx, ent, { piece, client: typeof doc.clientId === 'string' ? doc.clientId : '', net: depuisTexte(corps.netAPayer, dec), decimales: dec, depenses: recompense?.points ?? 0 });
      const avecPaiement = { ...r.contenu, ...(points ? { caisse: { ...(r.contenu as { caisse?: object }).caisse, fidelite: { ...(caisse.fidelite as object | undefined), ...points } } } : {}), payments: paiements, ...(p ? { numeroPoste: p.numero } : {}) };
      const [ecrit] = await appliquer(tx, ent, qui.utilisateur, [{ collection: 'documents', cle, rang: corps.rang, revision: r.revision, contenu: avecPaiement }], { serveur: true });
      // Payé par un bon d'achat : le bon est entamé, et le ticket d'où il vient change avec celui-ci.
      const autres = await sansCeQuIlNeLitPas(tx, ent, qui.utilisateur, await payerParBon(tx, ent, qui.utilisateur, { piece, numero: r.numero, paiements, decimales: dec }));
      return { corps: { contenu: avecPaiement, revision: ecrit?.revision ?? r.revision, numero: r.numero, ...(autres.length ? { autres } : {}), caisse: await etatDeNumerotation(tx, ent, qui.appareil) } };
    },
  });

  // (1.328.0) La pièce d'une demande attend-elle encore sa décision ? Une facture encore en brouillon, une commande pas encore
  // partie. Lu dans le dossier (`a` est la demande) : l'écran du responsable n'a pas toujours la pièce d'un autre poste.
  const PIECE_EN_ATTENTE = `select exists (select 1 from socle.dossier_v10 dp where dp.entreprise = a.entreprise and dp.cle = a.piece_v10
    and ((a.geste <> 'commande' and dp.collection = 'documents' and coalesce(dp.contenu->>'status', 'brouillon') = 'brouillon')
      or (a.geste = 'commande' and dp.collection = 'supplierOrders' and coalesce(dp.contenu->>'status', 'brouillon') in ('brouillon', 'demande'))))`;
  // ── L'accord d'un responsable au-delà de l'encours (brique 98 ; docs/accords.md) ──────────────────────
  // Demander : le serveur recalcule le dépassement (jamais celui de l'écran) et garde la demande, en attente.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/dossier-v10/accord', geste: 'ventes.facture.emettre',
    corps: z.object({ document: z.record(z.string(), contenu) }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const doc = corps.document as Record<string, unknown>;
      const piece = String(doc.id ?? '');
      if (!piece || doc.type !== 'facture' || typeof doc.clientId !== 'string' || !doc.clientId) throw new Refus('ventes.seule_facture');
      const qui = async () => (await tx.query(`select u.nom from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
        where m.entreprise = $1 and m.actif and m.roles && array['proprietaire', 'administrateur'] order by u.nom`, [ent])).rows.map((x) => String(x.nom));
      // La remise d'abord (brique 103), comme à l'émission : au-delà du seuil et sans accord, c'est elle qu'on demande.
      const rem = await remiseDuServeur(tx, ent, doc);
      if (rem && !(await accordRemiseDeLaPiece(tx, ent, piece, rem.taux))) {
        const dejaR = (await tx.query(`select id from ventes.accord where entreprise = $1 and piece_v10 = $2 and statut = 'en_attente' and geste = 'remise' and taux = $3
          order by demande_le desc limit 1`, [ent, piece, rem.taux])).rows[0] as { id: string } | undefined;
        const idR = dejaR?.id ?? String((await tx.query(`insert into ventes.accord (entreprise, geste, piece_v10, client_v10, montant, encours, taux, seuil, demande_par)
          values ($1, 'remise', $2, $3, $4, 0, $5, $6, socle.moi()) returning id`, [ent, piece, doc.clientId, Math.max(1, rem.montant), rem.taux, rem.seuil])).rows[0].id);
        return { corps: { id: idR, statut: 'en_attente', geste: 'remise', responsables: await qui() } };
      }
      const d = await depassementDuServeur(tx, ent, doc);
      if (!d) throw new Refus('ventes.accord_inutile');
      const deja = (await tx.query(`select id from ventes.accord where entreprise = $1 and piece_v10 = $2 and statut = 'en_attente' and montant = $3 and geste = 'encours'
        order by demande_le desc limit 1`, [ent, piece, d.piece])).rows[0] as { id: string } | undefined;
      const id = deja?.id ?? String((await tx.query(`insert into ventes.accord (entreprise, geste, piece_v10, client_v10, montant, encours, plafond, demande_par)
        values ($1, 'encours', $2, $3, $4, $5, $6, socle.moi()) returning id`, [ent, piece, doc.clientId, d.piece, d.encours, d.plafond])).rows[0].id);
      return { corps: { id, statut: 'en_attente', geste: 'encours', responsables: await qui() } };
    },
  });
  // La commande fournisseur au-delà du seuil (brique 114) : qui écrit les commandes demande l'accord. Le serveur
  // recalcule le montant (jamais celui de l'écran) ; l'enregistrement le vérifiera de nouveau quand elle partira.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/dossier-v10/accord-commande', geste: 'achats.pieces.modifier',
    corps: z.object({ commande: z.record(z.string(), contenu) }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const o = corps.commande as Record<string, unknown>;
      const piece = String(o.id ?? '');
      if (!piece || typeof o.supplierId !== 'string' || !o.supplierId) throw new Refus('achats.seule_commande');
      const d = await commandeDuServeur(tx, ent, o);
      if (!d) throw new Refus('achats.accord_inutile');
      const deja = (await tx.query(`select id from ventes.accord where entreprise = $1 and piece_v10 = $2 and montant = $3 and statut = 'en_attente' and geste = 'commande'
        order by demande_le desc limit 1`, [ent, piece, d.montant])).rows[0] as { id: string } | undefined;
      const id = deja?.id ?? String((await tx.query(`insert into ventes.accord (entreprise, geste, piece_v10, client_v10, montant, encours, plafond, demande_par)
        values ($1, 'commande', $2, $3, $4, 0, $5, socle.moi()) returning id`, [ent, piece, o.supplierId, d.montant, d.seuil])).rows[0].id);
      const responsables = (await tx.query(`select u.nom from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
        where m.entreprise = $1 and m.actif and m.roles && array['proprietaire', 'administrateur'] order by u.nom`, [ent])).rows.map((x) => String(x.nom));
      return { corps: { id, statut: 'en_attente', geste: 'commande', responsables } };
    },
  });
  // Les demandes : celles qui attendent, puis les dernières décidées ; `peutDecider` dit si la personne en décide.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/accords', geste: 'ventes.pieces.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const lignes = (await tx.query(`select a.id, a.geste, a.taux, a.seuil, a.piece_v10, a.client_v10, a.montant, a.encours, a.plafond, a.statut, a.motif, a.demande_le, a.decide_le,
          d.nom demandeur, x.nom decideur, (a.demande_par = socle.moi()) mienne
        from ventes.accord a join socle.utilisateur d on d.id = a.demande_par left join socle.utilisateur x on x.id = a.decide_par
        where a.entreprise = $1
          -- (1.328.0) Une demande qui attend, remplacée par une plus récente sur la même pièce et le même geste (la facture a
          -- grossi, on a redemandé), ne se montre plus : le responsable ne décide que la dernière.
          and not (a.statut = 'en_attente' and exists (select 1 from ventes.accord b where b.entreprise = a.entreprise
            and b.piece_v10 = a.piece_v10 and b.geste = a.geste and b.demande_le > a.demande_le))
          -- Ni une demande dont la pièce n'attend plus rien (émise sans accord une fois revenue sous le plafond, supprimée,
          -- commande partie) : elle restait pour toujours sur l'accueil du responsable.
          and (a.statut <> 'en_attente' or (${PIECE_EN_ATTENTE}))
          -- (1.390.466) Une commande fournisseur et son montant se lisent par qui voit les achats, ici comme dans le dossier ; et par qui l'a demandé.
          and ($2 or a.geste <> 'commande' or a.demande_par = socle.moi())
        order by (a.statut = 'en_attente') desc, coalesce(a.decide_le, a.demande_le) desc limit 50`, [ent, permet(await mesRoles(tx, ent), 'achats.pieces.voir', false)])).rows;
      return { corps: { peutDecider: await estResponsable(tx, ent), accords: lignes.map((l) => ({
        id: l.id, geste: l.geste, taux: l.taux === null ? null : Number(l.taux), seuil: l.seuil === null ? null : Number(l.seuil),
        piece: l.piece_v10, client: l.client_v10, montant: Number(l.montant), encours: Number(l.encours), plafond: l.plafond === null ? null : Number(l.plafond),
        statut: l.statut, motif: l.motif, demandeLe: l.demande_le, decideLe: l.decide_le, demandeur: l.demandeur, decideur: l.decideur, mienne: l.mienne })) } };
    },
  });
  // Décider : accorder ou refuser (le propriétaire, un administrateur ; jamais sa propre demande).
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/accords/:accord/decider', geste: 'ventes.accord.donner',
    corps: z.object({ decision: z.enum(['accorder', 'refuser']), motif: z.string().trim().max(500).optional() }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!z.string().uuid().safeParse(params.accord).success) return { statut: 404, corps: { motif: motif('commun.introuvable') } };
      const a = (await tx.query(`select a.statut, (a.demande_par = socle.moi()) mienne,
          exists (select 1 from ventes.accord b where b.entreprise = a.entreprise and b.piece_v10 = a.piece_v10 and b.geste = a.geste
            and b.demande_le > a.demande_le) remplacee, (${PIECE_EN_ATTENTE}) en_attente
        from ventes.accord a where a.id = $1 and a.entreprise = $2 for update of a`,
        [params.accord, params.entreprise])).rows[0] as { statut: string; mienne: boolean; remplacee: boolean; en_attente: boolean } | undefined;
      if (!a) return { statut: 404, corps: { motif: motif('commun.introuvable') } };
      if (a.statut !== 'en_attente') throw new Refus('ventes.accord_deja_decide');
      if (a.mienne) throw new Refus('ventes.accord_le_sien');
      // (1.328.0) Une demande remplacée par une plus récente (la pièce a changé, on a redemandé) ne se décide plus :
      // l'accorder couvrirait l'ancien montant d'une pièce qui n'existe plus telle quelle.
      if (a.remplacee) throw new Refus('ventes.accord_remplacee');
      if (!a.en_attente) throw new Refus('ventes.accord_sans_objet');
      await tx.query(`update ventes.accord set statut = $2, decide_par = socle.moi(), decide_le = now(), motif = $3 where id = $1`,
        [params.accord, corps.decision === 'accorder' ? 'accorde' : 'refuse', corps.motif || null]);
      return { corps: { statut: corps.decision === 'accorder' ? 'accorde' : 'refuse' } };
    },
  });

  // ── La facture électronique (brique 80 ; docs/facture-electronique.md) ────────────────────────────
  // Le fichier TEIF qu'a écrit le serveur à l'émission (c'est lui qui sera signé et envoyé) : le même,
  // chaque fois. Une pièce qui n'en a pas (une entreprise non soumise, une fiche incomplète) : 404.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/dossier-v10/:cle/teif', geste: 'ventes.pieces.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      // Signé (brique 81) : le fichier signé ; accepté par la TTN (brique 82) : la facture validée, qui fait foi.
      const f = (await tx.query(`select e.nom, coalesce(x.xml_valide, g.xml, e.xml) xml, coalesce(g.empreinte, e.empreinte) empreinte, (g.piece is not null) signe,
          g.signe_le, g.titulaire, x.statut envoi, x.depose_le, x.accepte_le, x.reference, x.motif, s.essai
          from ventes.efacture e join ventes.piece p on p.id = e.piece left join ventes.efacture_signee g on g.piece = e.piece
          left join ventes.envoi_ttn x on x.piece = e.piece join socle.entreprise s on s.id = p.entreprise
        where p.entreprise = $1 and p.ref_v10 = $2`, [params.entreprise, params.cle])).rows[0] as { nom: string; xml: string; empreinte: string; signe: boolean;
          signe_le: Date | null; titulaire: string | null; envoi: string | null; depose_le: Date | null; accepte_le: Date | null; reference: string | null;
          motif: { cle: string; valeurs: Record<string, string> } | null; essai: boolean } | undefined;
      if (!f) return { statut: 404, corps: { motif: motif('efacture.absent') } };
      const nom = f.envoi === 'acceptee' ? f.nom.replace(/\.xml$/, '_ttn.xml') : f.signe ? f.nom.replace(/\.xml$/, '_signe.xml') : f.nom;
      return { corps: { nom, xml: f.xml, empreinte: f.empreinte, signe: f.signe, signeLe: f.signe_le ? f.signe_le.toISOString() : null, titulaire: f.titulaire,
        essai: f.essai, ttnBranche: Boolean(ctx.ttn?.adresse),
        envoi: f.envoi ? { statut: f.envoi, deposeLe: f.depose_le ? f.depose_le.toISOString() : null, accepteLe: f.accepte_le ? f.accepte_le.toISOString() : null,
          reference: f.reference, motif: f.motif ? t(f.motif.cle, f.motif.valeurs) : null, motifCle: f.motif?.cle ?? null } : null } };
    },
  });

  // Où en est chaque pièce d'une page de la liste (brique 139) : en un appel, jamais un par ligne. Une pièce
  // sans fichier El Fatoora n'est pas dans la réponse : la liste n'en dit rien.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/efacture/etats', geste: 'ventes.pieces.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const cles = String(query.cles ?? '').split(',').filter(Boolean);
      if (cles.length > 100) return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'cles', raison: t('efacture.etats_trop') }), champ: 'cles' } };
      const r = (await tx.query(`select p.ref_v10 cle, (g.piece is not null) signe, x.statut, x.reference, x.motif
          from ventes.efacture e join ventes.piece p on p.id = e.piece left join ventes.efacture_signee g on g.piece = e.piece
          left join ventes.envoi_ttn x on x.piece = e.piece
        where p.entreprise = $1 and p.ref_v10 = any($2)`, [params.entreprise, cles])).rows as
        { cle: string; signe: boolean; statut: string | null; reference: string | null; motif: { cle: string; valeurs: Record<string, string> } | null }[];
      const etat = (x: (typeof r)[number]) => !x.signe ? 'a_signer' : !x.statut ? 'signee' : x.statut === 'a_envoyer' && x.motif ? 'retenue' : x.statut;
      return {
        corps: {
          etats: Object.fromEntries(r.map((x) => [x.cle, { etat: etat(x), reference: x.reference, motif: x.motif ? t(x.motif.cle, x.motif.valeurs) : null }])),
        },
      };
    },
  });

  // Les pièces qui attendent d'être signées (brique 140) : les 100 premières (une demande de signature n'en
  // prend pas plus), et combien en tout.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/efacture/a-signer', geste: 'ventes.facture.signer',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const r = (await tx.query(`select p.ref_v10 cle, p.numero_texte numero, count(*) over () total
          from ventes.efacture e join ventes.piece p on p.id = e.piece left join ventes.efacture_signee g on g.piece = e.piece
        where p.entreprise = $1 and p.statut = 'emise' and g.piece is null order by e.ecrit_le limit 100`, [params.entreprise])).rows as
        { cle: string; numero: string; total: string }[];
      return { corps: { pieces: r.map((x) => ({ cle: x.cle, numero: x.numero })), total: Number(r[0]?.total ?? 0) } };
    },
  });

  // ── La signature DigiGo (brique 81 ; docs/facture-electronique.md) ─────────────────────────────────
  // Qui signe pour l'entreprise : son identifiant DigiGo (le propriétaire ou un administrateur le pose).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/efacture/signataire', geste: 'ventes.pieces.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const s = (await tx.query(`select s.identifiant, s.pose_le, u.nom pose_par from ventes.signataire s left join socle.utilisateur u on u.id = s.pose_par
        where s.entreprise = $1`, [params.entreprise])).rows[0] as { identifiant: string; pose_le: Date; pose_par: string | null } | undefined;
      return { corps: { signataire: s ? { identifiant: s.identifiant, poseLe: s.pose_le.toISOString(), posePar: s.pose_par ?? '' } : null, branche: !!ctx.efacture } };
    },
  });
  ajouter({
    methode: 'PUT', chemin: '/entreprises/:entreprise/efacture/signataire', geste: 'ventes.efacture.regler',
    corps: z.object({ identifiant: z.string().trim().min(4).max(60) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      await tx.query(`insert into ventes.signataire (entreprise, identifiant, pose_le, pose_par) values ($1, $2, now(), $3)
        on conflict (entreprise) do update set identifiant = excluded.identifiant, pose_le = excluded.pose_le, pose_par = excluded.pose_par`, [ent, corps.identifiant, qui.utilisateur]);
      await tracer(tx, ent, 'ventes.efacture.regler', { type: 'signataire', id: null }, null, { identifiant: corps.identifiant });
      return { corps: { ok: true } };
    },
  });
  // Signer des pièces émises : DigiGo envoie un code au signataire…
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/efacture/signatures', geste: 'ventes.facture.signer',
    corps: z.object({ pieces: z.array(z.string().min(1).max(200)).min(1).max(100) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      return demanderSignature(ctx, tx, params.entreprise ?? '', qui.utilisateur, [...new Set(corps.pieces)]);
    },
  });
  // … et ce code, tapé, signe les fichiers.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/efacture/signatures/:demande/code', geste: 'ventes.facture.signer',
    corps: z.object({ code: z.string().trim().regex(/^\d{4,8}$/) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      if (!/^[0-9a-f-]{36}$/.test(params.demande ?? '')) return { statut: 404, corps: { motif: motif('commun.introuvable') } };
      return signerAvecLeCode(ctx, tx, params.entreprise ?? '', qui.utilisateur, params.demande ?? '', corps.code);
    },
  });

  // ── L'envoi à la TTN (brique 82 ; docs/facture-electronique.md) ────────────────────────────────────
  // Le compte El Fatoora (jamais le mot de passe), son dernier refus, et les derniers envois.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/efacture/ttn', geste: 'ventes.pieces.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const c = (await tx.query(`select c.identifiant, c.pose_le, u.nom pose_par, c.dernier_refus, c.dernier_refus_le
        from ventes.ttn_compte c left join socle.utilisateur u on u.id = c.pose_par where c.entreprise = $1`, [params.entreprise])).rows[0] as
        { identifiant: string; pose_le: Date; pose_par: string | null; dernier_refus: { cle: string; valeurs: Record<string, string> } | null; dernier_refus_le: Date | null } | undefined;
      const envois = (await tx.query(`select p.numero_texte numero, x.statut, x.depose_le, x.accepte_le, x.reference, x.motif
        from ventes.envoi_ttn x join ventes.piece p on p.id = x.piece where x.entreprise = $1 order by x.cree_le desc limit 10`, [params.entreprise])).rows as
        { numero: string; statut: string; depose_le: Date | null; accepte_le: Date | null; reference: string | null; motif: { cle: string; valeurs: Record<string, string> } | null }[];
      const essai = Boolean((await tx.query('select essai from socle.entreprise where id = $1', [params.entreprise])).rows[0]?.essai);
      const dire = (m: { cle: string; valeurs: Record<string, string> } | null) => (m ? t(m.cle, m.valeurs) : null);
      return {
        corps: {
          branche: Boolean(ctx.ttn?.adresse), essai,
          compte: c ? { identifiant: c.identifiant, poseLe: c.pose_le.toISOString(), posePar: c.pose_par ?? '', dernierRefus: dire(c.dernier_refus),
            dernierRefusLe: c.dernier_refus_le ? c.dernier_refus_le.toISOString() : null } : null,
          envois: envois.map((x) => ({ numero: x.numero, statut: x.statut, deposeLe: x.depose_le ? x.depose_le.toISOString() : null,
            accepteLe: x.accepte_le ? x.accepte_le.toISOString() : null, reference: x.reference, motif: dire(x.motif) })),
        },
      };
    },
  });
  ajouter({
    methode: 'PUT', chemin: '/entreprises/:entreprise/efacture/ttn', geste: 'ventes.efacture.regler',
    corps: z.object({ identifiant: z.string().trim().min(1).max(100), motDePasse: z.string().min(1).max(200) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      await poserCompte(ctx, tx, params.entreprise ?? '', qui.utilisateur, corps.identifiant, corps.motDePasse);
      return { corps: { ok: true } };
    },
  });
  // Renvoyer une pièce que la TTN a refusée.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/efacture/envois/:cle/renvoyer', geste: 'ventes.facture.envoyer',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      return renvoyer(ctx, tx, params.entreprise ?? '', params.cle ?? '');
    },
  });

  // ── La quarantaine (brique 74 bis ; docs/hors-ligne.md, H10 ; 04 § 7) ──────────────────────────
  // Un appareil retiré remet ce qui attendait le réseau, par son jeton (qui n'ouvre plus rien d'autre) :
  // reçu, jamais appliqué d'office. Une seule remise par session ; tout un dossier peut y tenir.
  ajouter({
    // (Une route sans session : l'entreprise est dans le corps, la porte ne la juge pas ; la base, si.)
    // (8 Mo : une route sans session ne lit pas plus ; une journée de travail hors ligne y tient large.)
    methode: 'POST', chemin: '/quarantaine', geste: 'public', limiteCorps: 8 * 1024 * 1024,
    corps: z.object({ entreprise: z.string().uuid(), changements: z.array(changement).min(1).max(20_000) }),
    traiter: async ({ corps, requete }) => {
      const jeton = /^Bearer (.+)$/.exec(requete.headers.authorization ?? '')?.[1];
      const recus = jeton ? await mettreEnQuarantaine(ctx, jeton, corps.entreprise, corps.changements) : null;
      if (recus === null) return { statut: 401, corps: { motif: motif('commun.connexion_requise'), bouton: 'connexion' } };
      return { corps: { recus } };
    },
  });

  // Ce qui attend la décision : qui l'a remis, depuis quel appareil, quand, et quoi. La remise porte des changements de
  // n'importe quelle partie du dossier, et la décision revient au propriétaire (03, D8) : lire et décider sont donc les
  // gestes de ceux qui voient toute l'entreprise.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/quarantaine', geste: 'socle.quarantaine.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const r = await tx.query(`select q.id, q.appareil_nom, u.nom utilisateur, q.recue_le, q.changements
        from socle.quarantaine q left join socle.utilisateur u on u.id = q.utilisateur
        where q.entreprise = $1 and q.decision is null order by q.recue_le, q.id limit 50`, [params.entreprise]);
      return {
        corps: {
          remises: (r.rows as { id: string; appareil_nom: string; utilisateur: string | null; recue_le: Date; changements: Changement[] }[]).map((q) => ({
            id: q.id, appareil: q.appareil_nom, utilisateur: q.utilisateur ?? '', recueLe: q.recue_le.toISOString(), changements: q.changements,
          })),
        },
      };
    },
  });

  // Décider : rejeter (rien ne s'applique, la remise reste) ; accepter (chaque changement s'applique
  // comme s'il arrivait maintenant, avec la révision que l'appareil avait vue : ce qui a changé depuis,
  // ou que le serveur refuse, est mis de côté et dit ; jamais deux versions fusionnées en une troisième).
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/quarantaine/:remise', geste: 'socle.dossier.tout',
    corps: z.object({ accepter: z.boolean() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      if (!/^[0-9a-f-]{36}$/i.test(params.remise ?? '')) return { statut: 404, corps: { motif: motif('commun.introuvable') } };
      const q = (await tx.query('select changements, decision from socle.quarantaine where id = $1 and entreprise = $2 for update', [params.remise, params.entreprise])).rows[0] as
        { changements: Changement[]; decision: string | null } | undefined;
      if (!q) return { statut: 404, corps: { motif: motif('commun.introuvable') } };
      if (q.decision) return { statut: 409, corps: { motif: motif('quarantaine.deja_decidee') } };
      let appliques = 0;
      const misDeCote: { collection: string; cle: string; raison: unknown }[] = [];
      if (corps.accepter) {
        for (const c of q.changements) {
          await tx.query('savepoint changement');
          try {
            await appliquer(tx, params.entreprise ?? '', qui.utilisateur, [c], { remise: true });
            await tx.query('release savepoint changement');
            // On compte ce que la personne avait fait (les réglages du dossier suivent sans se compter, H6).
            if (c.collection !== '_racine') appliques++;
          } catch (e) {
            await tx.query('rollback to savepoint changement');
            // Changé depuis, ou refusé (par le serveur ou par la base : une facture émise, un mois
            // fermé) : mis de côté, avec sa raison ; le reste de la remise s'applique quand même.
            if (e instanceof Conflit) misDeCote.push({ collection: c.collection, cle: c.cle, raison: motif('quarantaine.change_depuis') });
            else if (e instanceof Refus || (e as { code?: unknown }).code === '42501') misDeCote.push({ collection: c.collection, cle: c.cle, raison: texteDuRefus(e as Error) });
            else throw e;
          }
        }
      }
      await tx.query(`update socle.quarantaine set decision = $2, decidee_le = $3, decidee_par = socle.moi(), mis_de_cote = $4 where id = $1`,
        [params.remise, corps.accepter ? 'acceptee' : 'rejetee', (ctx.maintenant ?? (() => new Date()))(), corps.accepter ? JSON.stringify(misDeCote) : null]);
      return { corps: { appliques, misDeCote } };
    },
  });

  // ── Le paiement en ligne (brique 78 ; docs/paiement-en-ligne.md ; 14 § 2.2) ─────────────────────
  // Les réglages : l'entreprise branche SON compte Konnect (le portefeuille, et la clé de son API,
  // scellée par le coffre : aucune route ne la rend jamais). Le compte de trésorerie « Konnect » naît
  // dans le dossier la première fois : les paiements en ligne y arrivent.
  ajouter({
    methode: 'PUT', chemin: '/entreprises/:entreprise/paiement-en-ligne', geste: 'ventes.paiement.regler',
    corps: z.object({ portefeuille: z.string().trim().min(1).max(100), cle: z.string().trim().min(8).max(500) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui || !ctx.paiement) throw new Error('transaction et paiement attendus');
      const ent = params.entreprise ?? '';
      const maintenant = (ctx.maintenant ?? (() => new Date()))();
      const deja = (await tx.query('select compte_v10 from ventes.prestataire where entreprise = $1', [ent])).rows[0]?.compte_v10 as string | undefined;
      const existe = deja ? (await tx.query("select 1 from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and cle = $2", [ent, deja])).rowCount : 0;
      let compte = existe ? String(deja) : '';
      if (!compte) {
        compte = randomUUID();
        const rang = Number((await tx.query("select coalesce(max(rang), -1) + 1 r from socle.dossier_v10 where entreprise = $1 and collection = 'accounts'", [ent])).rows[0].r);
        await appliquer(tx, ent, qui.utilisateur, [{ collection: 'accounts', cle: compte, rang, revision: null, contenu: {
          id: compte, name: rendre(t('paiement.compte_nom'), 'fr'), kind: 'autre', bank: 'Konnect', rib: '', opening: 0,
          openingDate: aujourdhuiATunis(maintenant), isDefault: false, statementBalance: '', notes: '',
        } }]);
      }
      const cleFin = corps.cle.slice(-4);
      // (Pas d'« on conflict » : il relirait la clé scellée, que le compte du serveur ne peut pas lire.)
      const valeurs = [ent, corps.portefeuille, sceller(ctx.paiement.coffre, ent, corps.cle), cleFin, compte, maintenant, qui.utilisateur];
      const change = await tx.query(`update ventes.prestataire set prestataire = 'konnect', portefeuille = $2, cle_scellee = $3, cle_fin = $4, compte_v10 = $5,
        pose_le = $6, pose_par = $7, dernier_refus = null, dernier_refus_le = null where entreprise = $1`, valeurs);
      if (!change.rowCount) {
        await tx.query(`insert into ventes.prestataire (entreprise, prestataire, portefeuille, cle_scellee, cle_fin, compte_v10, pose_le, pose_par)
          values ($1, 'konnect', $2, $3, $4, $5, $6, $7)`, valeurs);
      }
      await tracer(tx, ent, 'ventes.paiement.regler', { type: 'prestataire', id: null }, null, { prestataire: 'konnect', portefeuille: corps.portefeuille, cleFin });
      return { corps: { ok: true } };
    },
  });

  // Débrancher : plus de « Payer en ligne » ; le compte de trésorerie et les paiements passés restent.
  ajouter({
    methode: 'DELETE', chemin: '/entreprises/:entreprise/paiement-en-ligne', geste: 'ventes.paiement.regler',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const r = await tx.query('delete from ventes.prestataire where entreprise = $1', [params.entreprise]);
      if (!r.rowCount) return { statut: 404, corps: { motif: motif('commun.introuvable') } };
      await tracer(tx, params.entreprise ?? '', 'ventes.paiement.arreter', { type: 'prestataire', id: null }, null, null);
      return { corps: { ok: true } };
    },
  });

  // Ce qui est branché (jamais la clé : ses derniers caractères), le dernier refus du prestataire, et
  // les derniers paiements demandés.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/paiement-en-ligne', geste: 'ventes.pieces.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const p = (await tx.query(`select pr.portefeuille, pr.cle_fin, pr.pose_le, u.nom pose_par, pr.dernier_refus, pr.dernier_refus_le
        from ventes.prestataire pr left join socle.utilisateur u on u.id = pr.pose_par where pr.entreprise = $1`, [params.entreprise])).rows[0] as
        { portefeuille: string; cle_fin: string; pose_le: Date; pose_par: string | null; dernier_refus: { cle: string; valeurs: Record<string, string> } | null; dernier_refus_le: Date | null } | undefined;
      const demandes = (await tx.query(`select x.cree_le, p.numero_texte numero, x.montant, dv.decimales, x.devise, x.statut, x.encaisse_le, x.motif
        from ventes.paiement_en_ligne x join ventes.piece p on p.id = x.piece join socle.devise dv on dv.code = x.devise
        where x.entreprise = $1 order by x.cree_le desc limit 20`, [params.entreprise])).rows as
        { cree_le: Date; numero: string; montant: bigint; decimales: number; devise: string; statut: string; encaisse_le: Date | null; motif: { cle: string; valeurs: Record<string, string> } | null }[];
      const dire = (m: { cle: string; valeurs: Record<string, string> } | null) => (m ? t(m.cle, m.valeurs) : null);
      return {
        corps: {
          branche: p ? { prestataire: 'konnect', portefeuille: p.portefeuille, cleFin: p.cle_fin, poseLe: p.pose_le.toISOString(), posePar: p.pose_par ?? '',
            dernierRefus: dire(p.dernier_refus), dernierRefusLe: p.dernier_refus_le ? p.dernier_refus_le.toISOString() : null } : null,
          demandes: demandes.map((d) => ({ demandeLe: d.cree_le.toISOString(), numero: d.numero, montant: versTexte(d.montant, d.decimales), devise: d.devise, statut: d.statut,
            encaisseLe: d.encaisse_le ? d.encaisse_le.toISOString() : null, motif: dire(d.motif) })),
        },
      };
    },
  });

  // Le client paie depuis son espace (une route sans session : le lien secret, dans le corps).
  ajouter({
    methode: 'POST', chemin: '/espace/payer', geste: 'public',
    corps: z.object({ jeton: z.string().min(10).max(100), numero: z.string().min(1).max(60) }),
    traiter: async ({ corps }) => {
      const r = await demanderPaiement(ctx, corps.jeton, corps.numero);
      if (!r) return { statut: 404, corps: { motif: motif('espace.lien_invalide') } };
      if ('refus' in r) return { statut: r.statut, corps: { motif: r.refus, code: r.code } };
      return { corps: { adresse: r.adresse } };
    },
  });

  // La page de retour : où en est CE paiement (le secret de son adresse de retour le prouve). La même
  // vérification que l'avis du prestataire : si l'avis n'est pas arrivé, c'est elle qui enregistre.
  ajouter({
    methode: 'POST', chemin: '/espace/paiement', geste: 'public',
    corps: z.object({ paiement: z.string().uuid(), s: z.string().min(10).max(100) }),
    traiter: async ({ corps }) => {
      const e = await verifierPaiement(ctx, { id: corps.paiement, secret: corps.s });
      if (!e) return { statut: 404, corps: { motif: motif('paiement.retour_inconnu') } };
      return { corps: { etat: e.etat, numero: e.numero, montant: e.montant, devise: e.devise } };
    },
  });

  // L'avis du prestataire (« va regarder ») : il n'est pas signé, n'importe qui peut l'appeler ; il ne
  // décide de rien, il déclenche la question au prestataire. Il répond toujours pareil.
  for (const methode of ['GET', 'POST'] as const) {
    ajouter({
      methode, chemin: '/paiements/konnect', geste: 'public',
      traiter: async ({ query }) => {
        const ref = typeof query.payment_ref === 'string' ? query.payment_ref.slice(0, 200) : '';
        if (ref) await verifierPaiement(ctx, { ref });
        return { corps: { ok: true } };
      },
    });
  }

  routes.push(...routesContrats(), ...routesBoutique());
  return routes;
}
