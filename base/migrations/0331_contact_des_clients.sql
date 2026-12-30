-- Qui joindre chez un client sur SkanFact (1.390.493, constat 127). Au-delà de l'e-mail et du téléphone de sa fiche société
-- (0153), le nom de la personne qui a confié le dossier : sans lui, la fiche d'un client relié disait « Interlocuteur — » et la
-- relance commençait par « Bonjour, ». Ce nom se lit déjà dans la conversation du même client. Il sort sous les mêmes conditions
-- que les deux autres champs : un mandat actif, d'un cabinet dont la personne est membre active.
--
-- Qui : la personne qui a donné l'accord, si elle travaille toujours dans l'entreprise ; sinon son propriétaire. Jamais quelqu'un
-- du cabinet (un dossier d'abord tenu au cabinet, puis relié, porte l'accord du comptable : il s'écrirait à lui-même).
drop function socle.coordonnees_de_mes_clients();
create function socle.coordonnees_de_mes_clients() returns table (entreprise uuid, email text, telephone text, contact text)
language sql stable security definer set search_path = pg_catalog, socle as $$
  select distinct on (x.entreprise) x.entreprise, nullif(btrim(d.contenu ->> 'email'), ''), nullif(btrim(d.contenu ->> 'phone'), ''),
         (select nullif(btrim(u.nom), '')
            from socle.membre e join socle.utilisateur u on u.id = e.utilisateur
           where e.entreprise = x.entreprise and e.actif
             and not exists (select 1 from socle.membre c where c.organisation = x.cabinet and c.utilisateur = e.utilisateur)
           order by (e.utilisateur = x.accorde_par) desc, ('proprietaire' = any (e.roles)) desc, e.depuis, e.id
           limit 1)
    from socle.mandat x
    join socle.membre m on m.organisation = x.cabinet and m.utilisateur = socle.moi() and m.actif
    left join socle.dossier_v10 d on d.entreprise = x.entreprise and d.collection = '_racine' and d.cle = 'company'
   where x.statut = 'actif' and x.debut <= socle.aujourdhui() and (x.fin is null or x.fin >= socle.aujourdhui())
   order by x.entreprise, x.cree_le
$$;
revoke all on function socle.coordonnees_de_mes_clients() from public;
grant execute on function socle.coordonnees_de_mes_clients() to skanfact_app;
