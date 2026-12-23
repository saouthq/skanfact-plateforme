-- L'horloge de l'essai, à la caisse (1.390.386, S8). Un Z disait « ouverte le 23/12, fermée le 06/04 » : la fermeture et les
-- tickets prennent l'heure du programme, que l'essai avance, et l'ouverture celle de la base, qui ne bouge pas. Le jour de
-- la session borne ce que son Z compte (serveur/caisse/sortie.ts) : il suit l'horloge, comme le reste. Chaque instant que
-- la caisse laisse la base écrire (la session, le tiroir, une alerte, un bon, un retour, une sortie) prend le même
-- décalage. Sans horloge (production), socle.decalage_jours() vaut 0 : rien ne change.
do $$
declare c record;
begin
  for c in
    select table_name t, column_name k from information_schema.columns
     where table_schema = 'caisse' and data_type = 'timestamp with time zone' and column_default = 'now()'
  loop
    execute format('alter table caisse.%I alter column %I set default now() + socle.decalage_jours() * interval ''1 day''', c.t, c.k);
  end loop;
end $$;
