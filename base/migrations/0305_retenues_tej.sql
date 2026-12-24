-- (1.390.416) Le fichier TEJ du mois : les certificats de retenue à la source que l'entreprise doit déposer sur la plateforme de
-- l'administration (docs/achats.md, « Les retenues sur TEJ »). Le moteur les calcule depuis les achats (moteur/tej.ts) ; ici, ce
-- qu'il faut pour les écrire, et chaque fichier préparé, tel qu'il est sorti.

-- Ce qu'on a payé (honoraires, loyer, achat…) : le code d'une nature de la règle `retenue.natures`, gardé sur la pièce.
alter table achats.piece add column nature_rs text check (nature_rs is null or length(nature_rs) between 1 and 40);
-- Un fournisseur sans matricule se déclare par sa carte d'identité et sa date de naissance.
alter table socle.tiers add column naissance date;
-- Un fournisseur qui facture en devises est à l'étranger : sa fiche le dit désormais (serveur/v10/fiche-tiers.ts). Celles d'avant
-- le disaient déjà par leur devise, dans le dossier.
update socle.tiers t set nature = 'etranger'
  from socle.dossier_v10 d
 where d.entreprise = t.entreprise and d.collection = 'suppliers' and d.cle = t.ref_v10 and t.nature = 'societe'
   and upper(trim(coalesce(d.contenu ->> 'currency', ''))) not in ('', 'TND', 'DT');

-- Un fichier préparé. Son contenu ne change jamais : refaire le fichier d'un mois en pose un autre à la place de celui qui n'est pas
-- encore déposé. `certificats` garde ce que le fichier dit de chacun, pour savoir, le mois d'après, ce qui a changé depuis.
create table achats.tej_depot (
  id uuid primary key default socle.uuidv7(),
  entreprise uuid not null references socle.entreprise(id),
  mois text not null check (mois ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  -- 0 : le premier dépôt du mois ; 1 : un rectificatif (il ajoute, modifie, annule).
  acte smallint not null check (acte in (0, 1)),
  nom text not null check (length(nom) between 1 and 100),
  contenu text not null check (length(contenu) between 1 and 20000000),
  empreinte text not null check (empreinte ~ '^[0-9a-f]{64}$'),
  certificats jsonb not null check (jsonb_typeof(certificats) = 'object' and socle.sans_virgule(certificats)),
  nombre int not null check (nombre > 0),
  retenue bigint not null,                     -- en millimes : ce que portent les certificats du mois, une fois ce fichier déposé
  etat text not null default 'prepare' check (etat in ('prepare', 'depose', 'refuse')),
  prepare_par uuid not null references socle.utilisateur(id),
  prepare_le timestamptz not null default now(),
  -- Le jour où la personne dit l'avoir déposé : SkanFact ne dépose rien, ce n'est jamais un accusé de réception.
  depose_le date,
  depose_par uuid references socle.utilisateur(id),
  refuse_le date,
  refuse_par uuid references socle.utilisateur(id),
  motif text check (motif is null or length(motif) between 1 and 500),
  check ((etat = 'prepare') = (depose_le is null)),
  check ((etat = 'refuse') = (refuse_le is not null)),
  check (motif is null or etat = 'refuse')
);
-- Un seul premier dépôt par mois ; un fichier que TEJ a refusé ne compte plus. Un seul fichier en attente de dépôt.
create unique index tej_depot_premier on achats.tej_depot (entreprise, mois) where acte = 0 and etat <> 'refuse';
create unique index tej_depot_en_attente on achats.tej_depot (entreprise, mois) where etat = 'prepare';
create index tej_depot_mois on achats.tej_depot (entreprise, mois, prepare_le);

-- Qui lit les livres lit ces fichiers ; qui prépare les déclarations les prépare et note leur dépôt.
alter table achats.tej_depot enable row level security;
alter table achats.tej_depot force row level security;
create policy lire on achats.tej_depot for select using (entreprise in (select compta.mes_entreprises()));
create policy preparer on achats.tej_depot for insert with check (compta.peut_declarer(entreprise) and prepare_par = socle.moi());
create policy noter on achats.tej_depot for update using (compta.peut_declarer(entreprise)) with check (compta.peut_declarer(entreprise));
create policy retirer on achats.tej_depot for delete using (compta.peut_declarer(entreprise) and etat = 'prepare');
grant select, insert, update, delete on achats.tej_depot to skanfact_app;

-- Seul son état bouge : préparé → déposé → refusé, et déposé → préparé quand on l'avait noté par erreur.
create function achats.tej_depot_fige() returns trigger
language plpgsql as $$
begin
  if (new.id, new.entreprise, new.mois, new.acte, new.nom, new.contenu, new.empreinte, new.certificats, new.nombre, new.retenue, new.prepare_par, new.prepare_le)
     is distinct from (old.id, old.entreprise, old.mois, old.acte, old.nom, old.contenu, old.empreinte, old.certificats, old.nombre, old.retenue, old.prepare_par, old.prepare_le) then
    raise exception 'un fichier TEJ préparé ne se modifie pas : on en prépare un autre' using errcode = '42501';
  end if;
  if new.etat <> old.etat and (old.etat, new.etat) not in (('prepare', 'depose'), ('depose', 'prepare'), ('depose', 'refuse')) then
    raise exception 'un fichier TEJ passe de préparé à déposé, puis à refusé' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger tej_depot_fige before update on achats.tej_depot
  for each row execute function achats.tej_depot_fige();
