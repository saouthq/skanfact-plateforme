-- « Importer avec l'IA » (1.390.294, 16/12/2026 ; docs/cadrage/README.md, décision du 15/12/2026) : ses lectures se notent
-- au même relevé que celles d'une facture (0259), d'où « import ». Toujours rien de ce qui a été lu, ni le nom du fichier.
-- La sorte du fichier compte aussi le classeur (xlsx, ods, csv).
alter table plateforme.lecture_ia drop constraint lecture_ia_depuis_check;
alter table plateforme.lecture_ia add constraint lecture_ia_depuis_check check (depuis in ('achats', 'cabinet', 'import'));
alter table plateforme.lecture_ia drop constraint lecture_ia_sorte_check;
alter table plateforme.lecture_ia add constraint lecture_ia_sorte_check check (sorte in ('jpeg', 'png', 'webp', 'pdf', 'xlsx', 'ods', 'csv'));
