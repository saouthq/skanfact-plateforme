-- (1.390.423) Le magasin d'une caisse (docs/caisse.md, « La caisse vend depuis son magasin ») : le dépôt du dossier dont ses tickets
-- sortent la marchandise, et où ses retours la rentrent. Sans dépôt nommé, le principal : ce que faisaient toutes les caisses.
alter table caisse.caisse add column depot_v10 text check (depot_v10 is null or length(depot_v10) between 1 and 200);
