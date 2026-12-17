-- Le lien du mois envoyé par le serveur (1.390.324 ; décision du 13/12/2026 : « l'e-mail part de chez elle ou, en option, de
-- notre serveur avec le lien seul »). L'adresse à qui il est parti, et quand : la gérante le lit dans sa liste. L'adresse est
-- celle qu'elle a donnée pour son comptable (Réglages › Comptable) ; ce qui part chez le relais d'e-mails est compté dans
-- serveur/lien-du-mois.ts.
alter table socle.lien_du_mois add column envoye_a text check (envoye_a is null or length(envoye_a) between 3 and 200);
alter table socle.lien_du_mois add column envoye_le timestamptz;
alter table socle.lien_du_mois add constraint lien_du_mois_envoi check ((envoye_a is null) = (envoye_le is null));
