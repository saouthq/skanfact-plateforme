-- (1.390.376) Plusieurs caisses dans une entreprise (docs/caisse.md, « Plusieurs caisses » ; 01 § 10 : une série par caisse,
-- numérotée sur le poste, même hors ligne). Chaque caisse a son nom, son tiroir (un compte de caisse du dossier) et sa série
-- de tickets : deux postes sans réseau ne prennent jamais le même numéro. La première garde la série TIC et, sans compte
-- nommé, le premier compte de caisse du dossier, comme avant.
alter table caisse.caisse add column compte_v10 text check (compte_v10 is null or length(compte_v10) between 1 and 200);
alter table caisse.caisse add column prefixe text not null default 'TIC' check (prefixe ~ '^TIC([2-9]|[1-9][0-9])?$');
-- Une entreprise n'avait qu'une caisse (elle naît à la première ouverture) ; s'il y en avait deux, les suivantes prennent un rang.
update caisse.caisse k set prefixe = 'TIC' || r.rang from (select id, row_number() over (partition by entreprise order by cree_le, id) rang from caisse.caisse) r
 where r.id = k.id and r.rang > 1;
create unique index caisse_prefixe on caisse.caisse (entreprise, prefixe);

create or replace function ventes.serie_v10(p_entreprise uuid, p_type text, p_prefixe text) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare
  v uuid;
  v_ticket boolean := p_type = 'facture' and p_prefixe ~ '^TIC([2-9]|[1-9][0-9])?$';
begin
  if not v_ticket and (p_type, p_prefixe) not in (('facture', 'FAC'), ('avoir', 'AVO')) then
    perform socle.refus('cette série n''est pas celle d''une facture ou d''un avoir');
  end if;
  if p_entreprise not in (select socle.mes_entreprises())
     or not (socle.mes_roles(p_entreprise) && (case when v_ticket then array['proprietaire', 'administrateur', 'caissier']
                                                  else array['proprietaire', 'administrateur', 'commercial'] end)::text[]
             -- (Une clé révoquée, expirée ou d'une autre entreprise n'a déjà pas cette entreprise dans mes_entreprises().)
             or (not v_ticket and exists (select 1 from socle.cle_api k where k.id = socle.ma_cle()
                   and k.gestes && array['ventes.facture.emettre', 'ventes.boutique.facturer']))) then
    perform socle.refus('ton rôle ne permet pas d''émettre une pièce');
  end if;
  select id into v from socle.serie where entreprise = p_entreprise and type = p_type and prefixe = p_prefixe and legale and active;
  if found then return v; end if;
  insert into socle.serie (entreprise, type, prefixe, legale, remise, format)
  values (p_entreprise, p_type, p_prefixe, true, 'annuelle', '{P}-{AAAA}-{N:3}')
  returning id into v;
  perform socle.tracer(p_entreprise, 'socle.serie.creer', 'serie', v, null,
    jsonb_build_object('type', p_type, 'prefixe', p_prefixe, 'legale', true, 'par', 'emission'));
  return v;
end $$;
