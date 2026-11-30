-- 0250 — Un module ne s'ouvre pas, dans l'application du client, pendant qu'une période payée d'avance attend son premier
-- jour (1.390.113 ; revue du 30/11, issue 19, CONS2-4). La console le refusait depuis la 1.388.58 ; l'application du client
-- l'ouvrait par « Ouvrir la paie maintenant… », et une année de paie (150 DT HT) n'était facturée nulle part. Le même refus,
-- par l'autre porte (deux chemins, une règle).

create or replace function plateforme.mon_module_ouvrir(p_entreprise uuid, p_module text, p_jour date, p_apercu boolean) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_a plateforme.abonnement;
  v_avant jsonb;
  v_debut date;
  v_prix bigint;
  v_jours integer;
  v_sur integer;
begin
  if socle.moi() is null or socle.ma_cle() is not null or not (socle.mes_roles(p_entreprise) && array['proprietaire', 'administrateur']::text[]) then
    perform socle.refus('seuls la propriétaire et l''administratrice de l''entreprise règlent son abonnement');
  end if;
  if p_module not in ('paie', 'compta') then perform socle.refus('le module est la paie ou la comptabilité complète'); end if;
  perform plateforme.basculer_abonnement(p_entreprise, p_jour);
  select * into v_a from plateforme.abonnement a where a.entreprise = p_entreprise for update;
  if not found or v_a.offert or v_a.suspendu_le is not null or v_a.resilie_le is not null or v_a.paye_jusqu_au is null or v_a.paye_jusqu_au < p_jour then
    perform socle.refus('un module s''ouvre tout de suite sur un abonnement payé qui court et se renouvelle');
  end if;
  if coalesce((plateforme.contenu_du_jour(v_a.offre, p_jour)->>p_module)::int, 0) <> 0 then
    perform socle.refus('ton offre contient déjà ce module');
  end if;
  if p_module = any(v_a.modules) then perform socle.refus('ce module est déjà acheté pour ton abonnement'); end if;
  if v_a.a_venir_le is not null and p_module = any(coalesce(v_a.a_venir_retraits, '{}')) then
    perform socle.refus('ce module part avec la période déjà payée : il se rouvre une fois qu''elle a commencé');
  end if;
  -- (0250) Une période payée d'avance attend son premier jour : le rattrapage ne compterait que la dernière période payée,
  -- et les jours de celle qui court (ou de l'essai) ne seraient facturés nulle part. Le même refus que la console.
  if v_a.a_venir_le is not null and v_a.a_venir_le > p_jour then
    perform socle.refus(format('une période payée d''avance commence le %s : ce module pourra s''ouvrir à partir de ce jour-là',
      to_char(v_a.a_venir_le, 'DD/MM/YYYY')));
  end if;
  -- Ce que la prochaine facture rattrapera : la règle de rattrapage_modules (0113), du jour d'ouverture à la fin payée.
  select (v.apres->>'debut')::date into v_debut from plateforme.evenement_abonnement v
   where v.entreprise = p_entreprise and v.nature = 'paye' and v.apres->>'fin' = v_a.paye_jusqu_au::text and v.apres->>'debut' ~ '^\d{4}-\d{2}-\d{2}$'
   order by v.le desc limit 1;
  v_prix := plateforme.prix_de('module_' || p_module, v_a.periodicite, coalesce(v_debut, p_jour));
  if v_prix is null then perform socle.refus('ce module n''a pas de prix dans la grille : écris-nous à contact@skanfact.tn'); end if;
  -- La facture de la période suivante déjà faite (un choix facturé d'avance) : elle ne compterait ni le module ni son
  -- rattrapage, et l'écran dirait faux ; le module attend qu'elle soit passée, ou SkanFact s'en occupe.
  if exists (select 1 from plateforme.facture_abonnement f where f.entreprise = p_entreprise and f.debut > v_a.paye_jusqu_au) then
    perform socle.refus('la facture de ta période suivante est déjà faite : pour ouvrir ce module maintenant, écris-nous à contact@skanfact.tn');
  end if;
  -- Sans le paiement de la période dans l'histoire, rattrapage_modules ne rattrape rien : l'aperçu le dit (deux chemins,
  -- un chiffre).
  v_jours := case when v_debut is null then 0 else v_a.paye_jusqu_au - greatest(p_jour, v_debut) + 1 end;
  v_sur := case when v_debut is null then 0 else v_a.paye_jusqu_au - v_debut + 1 end;
  if p_apercu then
    return jsonb_build_object('module', p_module, 'jours', v_jours, 'sur', v_sur, 'du', greatest(p_jour, v_debut), 'au', v_a.paye_jusqu_au,
      'rattrapageHt', (case when v_sur = 0 then 0 else (v_prix * v_jours * 2 + v_sur) / (2 * v_sur) end)::text, 'prixHt', v_prix::text, 'periodicite', v_a.periodicite);
  end if;
  v_avant := plateforme.ligne_abonnement(v_a);
  update plateforme.abonnement set modules = array(select distinct m from unnest(v_a.modules || p_module) m order by m), modifie_le = now()
   where entreprise = p_entreprise returning * into v_a;
  insert into plateforme.evenement_abonnement (entreprise, nature, par, motif, avant, apres)
    values (p_entreprise, 'module_ouvert', 'abonne', 'dans l''application', v_avant, plateforme.ligne_abonnement(v_a) || jsonb_build_object('module', p_module));
  perform socle.tracer(p_entreprise, 'socle.abonnement.payer', 'abonnement', null, null, jsonb_build_object('module', p_module));
  return null;
end $$;
