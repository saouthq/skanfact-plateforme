-- (1.390.398, essai S39) L'argent passé d'une caisse à l'autre, noté au comptoir (docs/caisse.md, « D'une caisse à l'autre »). C'est UN virement
-- entre les comptes des deux tiroirs ; le geste se garde des deux côtés, chacun nomme l'autre caisse : `autre`, et `lie_a`, le geste dont
-- celui-ci est le reflet dans la session d'en face, quand elle est ouverte.
alter table caisse.tiroir drop constraint tiroir_nature_check;
alter table caisse.tiroir add constraint tiroir_nature_check check (nature in ('ouverture', 'depense', 'banque', 'retrait', 'monnaie', 'apport', 'reglement', 'timbre', 'vers_caisse', 'de_caisse'));
alter table caisse.tiroir add column autre uuid references caisse.caisse(id), add column lie_a uuid references caisse.tiroir(id);
alter table caisse.tiroir add constraint tiroir_autre_check check ((nature in ('vers_caisse', 'de_caisse')) = (autre is not null) and (lie_a is null or autre is not null));
create index tiroir_lie on caisse.tiroir (lie_a) where lie_a is not null;
