-- (1.390.387 ; docs/cabinet.md, « La fiche part de ce que la pièce dit ») Une photo lue par l'IA garde son détail, comme le
-- fichier El Fatoora : le timbre, la TVA de chaque taux, la nature de la pièce, ce qui ne retombe pas et ce que la lecture n'a
-- pas su lire sûrement (serveur/cabinet/detail-lecture.ts). L'IA les lisait déjà ; le cabinet n'en gardait que le total, et
-- refaisait la TVA depuis un total timbré. Une lecture d'avant n'a pas de détail : la pièce se relit, sur un clic.
alter table cabinet.lecture drop constraint lecture_detail_du_fichier;
