// Un second propriétaire dans une entreprise (0336, docs/equipe.md E10), posé tel quel dans la base : pour les essais de ce que le serveur fait AU NOM du
// propriétaire (envoyer à la TTN, enregistrer un paiement, émettre un contrat). Il est entré dans l'équipe avant tout le monde (2020), et n'est propriétaire
// que d'aujourd'hui : le premier propriétaire n'est donc pas le plus ancien membre.

import type pg from 'pg';

export async function secondProprietaire(admin: pg.Client, entreprise: string): Promise<{ premier: string; second: string }> {
  const premier = String((await admin.query(`select utilisateur from socle.membre where entreprise = $1 and actif and 'proprietaire' = any(roles)`, [entreprise])).rows[0].utilisateur);
  const second = String((await admin.query(`insert into socle.utilisateur (email, nom) values ('second-' || socle.uuidv7()::text || '@exemple.tn', 'Second Propriétaire') returning id`)).rows[0].id);
  await admin.query(`insert into socle.membre (utilisateur, entreprise, roles, depuis, proprietaire_depuis) values ($1, $2, '{proprietaire}', '2020-01-01', now())`, [second, entreprise]);
  return { premier, second };
}
