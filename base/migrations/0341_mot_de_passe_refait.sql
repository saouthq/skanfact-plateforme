-- 0341 — « Ton compte » de la console dit quand le mot de passe a vraiment changé (1.390.529 ; docs/console.md C40).
-- Un mot de passe refait par « Mot de passe oublié ? » (0075) ne laisse pas la trace que lisait cette fonction (0117) : la page disait « jamais changé »,
-- et la date de l'inscription. Le dernier des deux compte : changé depuis un compte, ou refait par le lien reçu.
create or replace function plateforme.console_mon_compte(p_maintenant timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support', 'technique']); v_change timestamptz;
begin
  select max(x.le) into v_change from (
    select a.instant le from socle.audit a where a.geste = 'compte.mot_de_passe.changer' and a.objet_id = socle.moi()
    union all select r.utilise_le from socle.reinitialisation r where r.utilisateur = socle.moi()) x;
  return (select jsonb_build_object(
      'utilisateur', u.id, 'nom', u.nom, 'email', u.email, 'role', v_role, 'depuis', q.ajoute_le,
      'code', case when u.code_methode in ('sms', 'application') then u.code_methode end,
      -- Le numéro du code par SMS, que le serveur masque avant de l'envoyer à l'écran.
      'telephone', case when u.code_methode = 'sms' then u.telephone end,
      'secours', (select count(*) from socle.code_secours c where c.utilisateur = u.id and c.utilise_le is null),
      -- Le jour où le mot de passe a changé ; jamais changé : celui où le compte est né.
      'motDePasseLe', coalesce(v_change, u.cree_le), 'motDePasseChange', v_change is not null,
      'gestes30', (select count(*) from plateforme.geste_console g where g.qui = u.id and g.le > p_maintenant - interval '30 days'),
      'gestes', (select coalesce(jsonb_agg(x order by x ->> 'le' desc), '[]'::jsonb) from (
                   select jsonb_build_object('le', g.le, 'geste', g.geste, 'motif', g.motif,
                            'entreprise', (select e.raison_sociale from socle.entreprise e where e.id = g.entreprise)) x
                     from plateforme.geste_console g where g.qui = u.id order by g.le desc limit 6) r))
    from socle.utilisateur u join plateforme.equipe q on q.utilisateur = u.id
   where u.id = socle.moi());
end $$;
