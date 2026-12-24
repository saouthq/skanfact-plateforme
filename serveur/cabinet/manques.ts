// La demande du mois (1.390.415 ; docs/messagerie.md) : pour chaque dossier du portefeuille, ce que le client n'a PAS
// envoyé pour un mois, lu dans ses livres. Le cabinet refaisait chaque mois la même demande à tout le monde (« vos ventes,
// vos achats, votre relevé »), et un client qui avait tout envoyé la recevait aussi. Trois choses, les règles du classeur
// (« ce qui manque à un mois ») :
//   - le relevé d'une banque dont les livres ont déjà un relevé, et rien pour ce mois ;
//   - l'achat que le client a saisi sans justificatif ;
//   - le paiement débité au relevé, que rien n'explique : ni une écriture, ni une question déjà posée. Seulement sur un
//     relevé dont le rapprochement a commencé : avant, toutes ses lignes attendent, et ce n'est pas au client de répondre.
// Une lecture : elle ne demande rien à personne. Ce qui est déjà demandé se compare à l'écran, qui connaît les demandes.

import { z } from 'zod';
import type { Route } from '../app.ts';
import { motif, t } from '../../textes/index.ts';
import './textes.ts';

const uuid = z.string().uuid();
const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;
const introuvable = { statut: 404 as const, corps: { motif: motif('commun.introuvable') } };

type Releve = { entreprise: string; compte: string; banque: string };
type Achat = { entreprise: string; ecriture: string; piece: string | null; tiers: string | null; le: string; montant: string };
type Paiement = { entreprise: string; ligne: string; libelle: string; reference: string; le: string; montant: string; banque: string };

export function routesManques(): Route<never>[] {
  const manques: Route = {
    methode: 'GET', chemin: '/cabinets/:cabinet/manques', geste: 'compte.cabinets.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const mois = String(query.mois ?? '');
      if (!MOIS.test(mois)) return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'mois', raison: t('cabinet.champ.mois') }), champ: 'mois' } };
      const du = `${mois}-01`;
      const portefeuille = `select p.entreprise from socle.portefeuille($1) p where p.statut = 'actif'`;
      const dansLeMois = (champ: string) => `${champ} < ($2::date + interval '1 month') and ${champ} >= $2::date`;
      const lire = async <T>(texte: string) => (await tx.query(texte, [params.cabinet, du])).rows as T[];

      // Ses livres ont-ils déjà quelque chose (un client neuf n'en a pas), et la banque y bouge-t-elle depuis un an ? Sans
      // aucun relevé connu, c'est ce qui dit qu'il en a un à envoyer. Deux questions, jamais un compte : tout le portefeuille
      // se lit d'un coup, et ses livres peuvent être longs. (Si son mois manque, la page des Relances le sait déjà.)
      const dansLAnnee = `e.date_ecriture >= ($2::date - interval '12 months') and e.date_ecriture < ($2::date + interval '1 month')`;
      const livres = await lire<{ entreprise: string; vivant: boolean; banque: boolean }>(`select p.entreprise,
            exists (select 1 from compta.ecriture e where e.entreprise = p.entreprise and ${dansLAnnee}) vivant,
            exists (select 1 from compta.ligne l join compta.ecriture e on e.id = l.ecriture
              where l.entreprise = p.entreprise and l.compte like '532%' and ${dansLAnnee}) banque
          from socle.portefeuille($1) p where p.statut = 'actif'`);
      // Les banques qu'il envoie d'habitude : un relevé depuis moins d'un an, et avant ce mois. Il manque quand aucun ne touche
      // le mois. Une banque dont le premier relevé arrive APRÈS ce mois n'est pas due : le compte n'était pas suivi.
      const banques = await lire<Releve & { la: boolean }>(`select r.entreprise, r.compte, (array_agg(r.banque order by r.au desc))[1] banque,
            bool_or(r.du < ($2::date + interval '1 month') and r.au >= $2::date) la
          from compta.releve r where r.entreprise in (${portefeuille})
          group by r.entreprise, r.compte
          having min(r.du) < $2::date and max(r.au) >= ($2::date - interval '12 months')
          order by r.entreprise, r.compte`);
      // Un relevé déjà envoyé mais pas encore dans les livres : une pièce reçue (ou déposée par le cabinet) qui en est un. Son
      // mois, celui où le cabinet l'a rangée ; sinon le mois d'avant son arrivée, la règle du classeur.
      const releves = await lire<{ entreprise: string; n: string }>(`select x.entreprise, count(*) n from (
            select m.entreprise from messagerie.message m join messagerie.fichier f on f.id = m.fichier
                left join messagerie.message q on q.id = m.repond_a
              where m.cabinet = $1 and m.cote = 'entreprise' and m.entreprise in (${portefeuille})
                and m.classee_raison is distinct from 'double' and m.classee_raison is distinct from 'illisible' and m.classee_raison is distinct from 'banque'
                and (f.nom ~* 'relev' or q.demande ~* 'relev')
                and coalesce(m.mois_classeur, to_char((m.ecrit_le at time zone 'Africa/Tunis') - interval '1 month', 'YYYY-MM')) = to_char($2::date, 'YYYY-MM')
            union all
            select d.entreprise from cabinet.document d
              where d.cabinet = $1 and d.rubrique = 'piece' and d.remplace_par is null and d.entreprise in (${portefeuille})
                and d.classee_raison is distinct from 'double' and d.classee_raison is distinct from 'banque' and d.periode = to_char($2::date, 'YYYY-MM') and (d.nom ~* 'relev' or d.titre ~* 'relev')
          ) x group by x.entreprise`);
      // Les achats du mois sans justificatif : ni au dossier du client, ni joint par le cabinet (compta.achats_justifies, 0180).
      // Un achat contre-passé n'attend plus rien. Le mois est celui de la FACTURE : corrigée après la validation de son mois,
      // son écriture se date du mois suivant, mais c'est toujours la facture de novembre que le client a dans son classeur.
      const achats = await lire<Achat>(`with a as (
            select distinct on (p.entreprise, p.id) e.entreprise, e.id, e.origine, e.piece, e.tiers, p.date_piece
            from achats.piece p join compta.ecriture e on e.entreprise = p.entreprise and e.origine_type = 'achat' and e.origine = p.id and e.date_ecriture >= $2::date
            where p.entreprise in (${portefeuille}) and ${dansLeMois('p.date_piece')}
              and not exists (select 1 from compta.ecriture c where c.entreprise = e.entreprise and c.origine_type in ('contre_passation', 'extourne') and c.origine = e.id)
            order by p.entreprise, p.id, e.id)
          select a.entreprise, a.id ecriture, a.piece, (select s.raison_sociale from socle.tiers s where s.id = a.tiers and s.entreprise = a.entreprise) tiers, to_char(a.date_piece, 'YYYY-MM-DD') le,
            (select coalesce(nullif(abs(coalesce(sum(l.credit - l.debit) filter (where l.compte like '40%'), 0)), 0), sum(l.credit)) from compta.ligne l where l.ecriture = a.id)::text montant
          from a where exists (select 1 from compta.achats_justifies(a.entreprise, array[a.origine]) j where not j.justifie)
          order by a.entreprise, a.date_piece, a.id`);
      // Les paiements du relevé que rien n'explique : pas rapprochés, aucune écriture de banque encore libre du même montant à
      // un mois et demi près, aucune question ouverte dessus.
      const paiements = await lire<Paiement>(`select l.entreprise, l.id ligne, l.libelle, l.reference, to_char(l.date_operation, 'YYYY-MM-DD') le, (-l.montant)::text montant, r.banque
          from compta.releve_ligne l join compta.releve r on r.id = l.releve
          where l.entreprise in (${portefeuille}) and l.montant < 0 and ${dansLeMois('l.date_operation')}
            and exists (select 1 from compta.releve_ligne f join compta.rapprochement x on x.releve_ligne = f.id where f.releve = r.id)
            and not exists (select 1 from compta.rapprochement x where x.releve_ligne = l.id)
            and not exists (select 1 from compta.ligne g join compta.ecriture e on e.id = g.ecriture
              where g.entreprise = l.entreprise and g.compte = r.compte and g.credit = -l.montant
                and e.date_ecriture between l.date_operation - 45 and l.date_operation + 45
                and not exists (select 1 from compta.rapprochement x where x.ligne = g.id))
            and not exists (select 1 from compta.question q where q.entreprise = l.entreprise and q.statut <> 'close' and q.compte = r.compte
              and q.periode = to_char(l.date_operation, 'YYYY-MM') and abs(q.montant) = -l.montant)
          order by l.entreprise, l.date_operation, l.rang`);

      const L = new Map(livres.map((x) => [x.entreprise, x]));
      const R = new Map(releves.map((x) => [x.entreprise, Number(x.n)]));
      const de = <T extends { entreprise: string }>(liste: T[], id: string) => liste.filter((x) => x.entreprise === id);
      const ids = (await tx.query(portefeuille, [params.cabinet])).rows as { entreprise: string }[];
      return {
        corps: {
          mois,
          dossiers: ids.map(({ entreprise }) => ({
            entreprise,
            livre: L.get(entreprise)?.vivant ?? false,
            banqueSuivie: L.get(entreprise)?.banque ?? false,
            banques: de(banques, entreprise).length,
            releves: de(banques, entreprise).filter((x) => !x.la).map(({ compte, banque }) => ({ compte, banque })),
            relevesRecus: R.get(entreprise) ?? 0,
            achats: de(achats, entreprise).map(({ ecriture, piece, tiers, le, montant }) => ({ ecriture, piece, tiers, le, montant })),
            paiements: de(paiements, entreprise).map(({ ligne, libelle, reference, le, montant, banque }) => ({ ligne, libelle, reference, le, montant, banque })),
          })),
        },
      };
    },
  };
  return [manques as unknown as Route<never>];
}
