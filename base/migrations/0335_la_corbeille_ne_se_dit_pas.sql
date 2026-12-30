-- 0335 — Ce que le support a changé, sans le bruit de la corbeille (1.390.500 ; docs/support.md, « Modifier »).
--
-- Supprimer une fiche laisse sa marque dans la liste « deleted » du dossier, pour que les autres postes la suppriment aussi. La 0328 taisait la corbeille à la racine
-- (la clé qui la range quand elle est vide), pas ses marques : le client chez qui le support retirait 248 articles mal importés lisait « 248 articles retirés, 248 autres
-- éléments ajoutés ». Les marques, et les versions écartées d'un conflit, suivent chaque geste : la trace les garde, la phrase les tait, chez le client comme à la console.
create or replace function plateforme.changement_a_dire(c plateforme.changement_support) returns text
language sql immutable as $$
  select case
    when not c.avant and not c.apres then null
    when c.collection in ('deleted', 'conflictArchive') then null
    when c.collection = '_racine' and (not (c.avant and c.apres) or c.cle in
      ('counters', 'version', 'deleted', 'conflictArchive', 'closureLog', 'questionsCabinet', 'packs', 'demo', 'exemple', 'exportConsole')) then null
    when not c.avant then 'ajoute' when c.apres then 'change' else 'retire' end
$$;
