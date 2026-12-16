-- Le second système qui ouvre un classeur (1.390.296, 16/12/2026 ; serveur/achats/secours-classeur.ts) : un import dont le
-- classeur a été ouvert chez Anthropic se note au relevé avec la sorte « secours », pour compter combien de fichiers le
-- premier système ne sait pas lire.
alter table plateforme.lecture_ia drop constraint lecture_ia_sorte_check;
alter table plateforme.lecture_ia add constraint lecture_ia_sorte_check check (sorte in ('jpeg', 'png', 'webp', 'pdf', 'xlsx', 'ods', 'csv', 'secours'));
