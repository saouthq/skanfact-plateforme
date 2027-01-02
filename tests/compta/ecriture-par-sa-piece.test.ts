// Une écriture se retrouve par la pièce dont elle vient (migration 0344 ; docs/mise-en-ligne.md B12) : validée ou non, sans relire les livres de l'entreprise, pièce
// par pièce. « Ce mois-ci », dans le Suivi du Cabinet et chez son client, demande quels achats n'ont pas de justificatif : la réponse grandit avec les achats du
// mois, jamais avec les achats multipliés par les livres.
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, expect, inject, it } from 'vitest';

const c = new pg.Client({ connectionString: inject('pgAdmin') });
beforeAll(async () => { await c.connect(); await c.query('begin'); await c.query('set local session_replication_role = replica'); });
afterAll(async () => { await c.query('rollback'); await c.end(); });

it('les achats sans justificatif se trouvent sans relire tous les livres, achat par achat', async () => {
  const org = randomUUID(), ent = randomUUID(), qui = randomUUID(), ACHATS = 300, AUTRES = 6000;
  await c.query(`insert into socle.utilisateur (id, email, nom) values ($1, $2, 'Amira')`, [qui, `livres-${qui.slice(0, 8)}@exemple.tn`]);
  await c.query(`insert into socle.organisation (id, type, nom) values ($1, 'independant', 'Des livres épais')`, [org]);
  await c.query(`insert into socle.entreprise (id, organisation, raison_sociale) values ($1, $2, 'Des livres épais')`, [ent, org]);
  await c.query(`insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, '{proprietaire}')`, [qui, ent]);
  // Trois cents achats validés dans des livres de six mille écritures ; un sur trois a son justificatif au dossier, les autres se cherchent par leur écriture.
  await c.query(`with p as (insert into achats.piece (entreprise, nature, date_piece, tva_recuperable, total_ht, total_tva, tva_deductible, total_ttc, retenue, net_a_payer, cree_par, ref_v10)
      select $1, 'facture', date '2026-11-15', true, 100000, 19000, 19000, 119000, 0, 119000, $2, 'a' || n from generate_series(1, $3::int) n returning id, ref_v10)
    insert into compta.ecriture (entreprise, journal, date_ecriture, origine_type, origine, famille, libelle, statut, numero, chaine_rang, empreinte)
      select $1, 'AC', date '2026-11-15', 'achat', p.id, gen_random_uuid(), 'Achat', 'validee', p.ref_v10, row_number() over (), repeat('0', 64) from p`, [ent, qui, ACHATS]);
  await c.query(`insert into compta.ecriture (entreprise, journal, date_ecriture, origine_type, origine, famille, libelle, statut, numero, chaine_rang, empreinte)
    select $1, 'VT', date '2026-01-01' + n % 360, 'vente', gen_random_uuid(), gen_random_uuid(), 'Vente', 'validee', 'v' || n, 1000 + n, repeat('0', 64) from generate_series(1, $2::int) n`, [ent, AUTRES]);
  await c.query(`insert into socle.dossier_v10 (entreprise, collection, cle, contenu) select $1, 'purchases', 'a' || n, case when n % 3 = 0 then '{"attachments":[{"file":"x"}]}' else '{}' end::jsonb from generate_series(1, $2::int) n`, [ent, ACHATS]);
  for (const t of ['compta.ecriture', 'achats.piece', 'socle.dossier_v10']) await c.query(`analyze ${t}`);
  await c.query(`select set_config('app.utilisateur', $1, true)`, [qui]);
  const lues = async () => Number((await c.query<{ n: string }>(`select (seq_tup_read + idx_tup_fetch)::text n from pg_stat_xact_user_tables where relid = 'compta.ecriture'::regclass`)).rows[0]?.n);
  const pieces = (await c.query<{ l: string[] }>('select array_agg(id::text) l from achats.piece where entreprise = $1', [ent])).rows[0]?.l ?? [];
  const avant = await lues();
  const r = (await c.query<{ justifie: boolean; n: string }>('select justifie, count(*)::text n from compta.achats_justifies($1, $2::uuid[]) group by 1 order by 1', [ent, pieces])).rows;
  expect(r).toEqual([{ justifie: false, n: '200' }, { justifie: true, n: '100' }]);
  expect((await lues()) - avant).toBeLessThan(3 * ACHATS);
}, 60_000);
