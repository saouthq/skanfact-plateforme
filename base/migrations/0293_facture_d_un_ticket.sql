-- (1.390.392) La facture tirée d'un ticket déjà payé (docs/caisse.md, « La facture d'un ticket »). Le ticket reste LA vente : la
-- facture la redit au nom du client, avec un numéro de la série des factures, et n'ajoute que son timbre. Un type à part, et non
-- « facture » : tout ce qui additionne les factures l'ignore, et la vente ne compte qu'une fois.
alter table ventes.piece drop constraint piece_type_check;
alter table ventes.piece add constraint piece_type_check
  check (type in ('devis', 'proforma', 'commande', 'livraison', 'facture', 'avoir', 'note_honoraires', 'facture_ticket'));
-- Le ticket qu'elle redit : toujours, et pour elle seule. Un ticket n'a qu'une facture, même demandée deux fois au même instant.
alter table ventes.piece add column reprend uuid references ventes.piece(id);
alter table ventes.piece add constraint piece_reprend_check check ((type = 'facture_ticket') = (reprend is not null));
create unique index piece_reprend on ventes.piece (reprend) where reprend is not null;

create function caisse.facture_d_un_ticket() returns trigger
language plpgsql security definer set search_path = pg_catalog, socle as $$
begin
  if not exists (select 1 from ventes.piece p join caisse.ticket t on t.piece = p.id
                  where p.id = new.reprend and p.entreprise = new.entreprise and p.statut = 'emise') then
    raise exception 'la facture d''un ticket reprend un ticket encaissé de la même entreprise' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function caisse.facture_d_un_ticket() from public;
create trigger facture_d_un_ticket before insert or update of reprend, entreprise on ventes.piece
  for each row when (new.reprend is not null) execute function caisse.facture_d_un_ticket();

-- La série des factures (FAC), pour ce geste-là : le caissier la prend aussi (il n'émet pas d'autre facture, la route des
-- factures garde son geste). Créée au premier besoin, comme celle des avoirs d'un retour (0063).
create function caisse.serie_facture(p_entreprise uuid) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare v uuid;
begin
  if p_entreprise not in (select socle.mes_entreprises())
     or not (socle.mes_roles(p_entreprise) && array['proprietaire', 'administrateur', 'commercial', 'caissier']::text[]) then
    perform socle.refus('ton rôle ne permet pas d''émettre une pièce');
  end if;
  select id into v from socle.serie where entreprise = p_entreprise and type = 'facture' and prefixe = 'FAC' and legale and active;
  if found then return v; end if;
  insert into socle.serie (entreprise, type, prefixe, legale, remise, format)
  values (p_entreprise, 'facture', 'FAC', true, 'annuelle', '{P}-{AAAA}-{N:3}')
  returning id into v;
  perform socle.tracer(p_entreprise, 'socle.serie.creer', 'serie', v, null,
    jsonb_build_object('type', 'facture', 'prefixe', 'FAC', 'legale', true, 'par', 'ticket'));
  return v;
end $$;
revoke all on function caisse.serie_facture(uuid) from public;
grant execute on function caisse.serie_facture(uuid) to skanfact_app;

-- « Je facturais déjà » (0204) : la première facture de l'année peut être celle d'un ticket, faite par un caissier.
create or replace function ventes.reprendre_v10(p_serie uuid, p_periode int, p_dernier bigint) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare s record;
begin
  select * into s from socle.serie where id = p_serie;
  if not found or s.entreprise not in (select socle.mes_entreprises()) then perform socle.refus('série introuvable'); end if;
  if not (socle.mes_roles(s.entreprise) && array['proprietaire', 'administrateur', 'commercial', 'caissier']::text[]) then
    perform socle.refus('ton rôle ne permet pas d''émettre une pièce');
  end if;
  if not s.legale or (s.type, s.prefixe) not in (('facture', 'FAC'), ('avoir', 'AVO')) then
    perform socle.refus('cette série n''est pas celle d''une facture ou d''un avoir');
  end if;
  if p_dernier is null or p_dernier < 1 or p_dernier > 99999 then return; end if;
  insert into socle.compteur (serie, entreprise, periode, dernier, repris) values (p_serie, s.entreprise, p_periode, p_dernier, p_dernier)
  on conflict (serie, periode) do nothing;
  if found then
    perform socle.tracer(s.entreprise, 'socle.serie.reprendre', 'serie', p_serie, null,
      jsonb_build_object('periode', p_periode, 'dernier', p_dernier, 'par', 'emission'));
  end if;
end $$;

-- Le timbre de la facture, encaissé pendant la journée de caisse : le Z le nomme avec son moyen de paiement (0274, 0275).
alter table caisse.tiroir drop constraint tiroir_nature_check;
alter table caisse.tiroir add constraint tiroir_nature_check check (nature in ('ouverture', 'depense', 'banque', 'retrait', 'monnaie', 'apport', 'reglement', 'timbre'));
alter table caisse.tiroir drop constraint tiroir_check1;
alter table caisse.tiroir add constraint tiroir_mode_check check (mode is null or (mode in ('especes', 'carte', 'cheque') and nature in ('reglement', 'timbre')));
