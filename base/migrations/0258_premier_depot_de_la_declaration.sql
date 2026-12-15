-- La date du PREMIER dépôt d'une déclaration du mois, gardée quand on annule le dépôt (1.390.285, 15/12/2026 ;
-- essai B, point 108). Annuler un dépôt pour corriger une écriture du mois, puis le refaire, effaçait la date
-- d'origine : juin et juillet affichaient « Déposée le 15/11/2028 — la date limite était le 28/07/2028 », un
-- retard que personne n'avait commis. La date d'origine reste ; l'écran dit les deux (« déposée le 11/08,
-- redéposée le 15/11 ») et juge la date limite sur la première.
alter table compta.declaration add column premier_depot_le date;

-- Les déclarations déjà déposées : leur premier dépôt est dans la trace (le plus ancien pointage du dépôt).
update compta.declaration d set premier_depot_le = least(d.deposee_le, (select min((a.apres->>'le')::date) from socle.audit a
  where a.objet_id = d.id and a.geste = 'compta.declaration.pointer' and a.apres->>'quoi' = 'deposee' and a.apres->>'le' is not null))
 where true;

create or replace function compta.pointer_declaration(p_entreprise uuid, p_periode text, p_quoi text, p_le date, p_reference text)
returns boolean
language plpgsql volatile security definer set search_path = pg_catalog, socle, compta as $$
declare d compta.declaration; v_aussi boolean := false;
begin
  perform compta.exiger_declarer(p_entreprise);
  if p_quoi is null or p_quoi not in ('deposee', 'payee') then perform socle.refus('on ne pointe qu''un dépôt ou un paiement'); end if;
  select * into d from compta.declaration where entreprise = p_entreprise and type = 'mensuelle' and periode = p_periode for update;
  if not found then perform socle.refus('aucune déclaration préparée pour cette période'); end if;
  if p_quoi = 'payee' and p_le is not null and d.deposee_le is null then
    perform socle.refus('cette déclaration n''est pas marquée déposée : on ne paie pas ce qu''on n''a pas déposé');
  end if;
  if p_quoi = 'deposee' then
    v_aussi := p_le is null and d.payee_le is not null;
    update compta.declaration set deposee_le = p_le, deposee_par = case when p_le is null then null else socle.moi() end,
      deposee_reference = case when p_le is null then '' else coalesce(p_reference, '') end,
      premier_depot_le = coalesce(premier_depot_le, p_le),
      payee_le = case when p_le is null then null else payee_le end, payee_par = case when p_le is null then null else payee_par end
     where id = d.id;
  else
    update compta.declaration set payee_le = p_le, payee_par = case when p_le is null then null else socle.moi() end where id = d.id;
  end if;
  perform socle.tracer(p_entreprise, 'compta.declaration.' || case when p_le is null then 'depointer' else 'pointer' end, 'declaration', d.id, null,
    jsonb_build_object('quoi', p_quoi, 'le', p_le, 'aussiPayee', v_aussi));
  return v_aussi;
end $$;
