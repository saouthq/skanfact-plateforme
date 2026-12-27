-- (1.390.453) Ce qu'un importateur paie à la douane. Trois choses qu'une facture ordinaire n'a pas (docs/achats.md) :
--   - ses droits et taxes, un coût (`nature_douane` = 'droits') : jamais dans l'assiette de la retenue à la source ;
--   - sa TVA (`nature_douane` = 'tva'), recopiée de la déclaration dans `tva_douane` : elle se compte sur la valeur en douane,
--     que la pièce ne dit pas, donc elle ne se recalcule pas ;
--   - une avance d'impôt (`avance_impot`, sur la pièce) : payée avec le reste, ni un coût ni de la TVA (À VÉRIFIER avec le
--     comptable : son compte, et l'année où elle s'impute).
alter table achats.ligne add column nature_douane text check (nature_douane is null or nature_douane in ('droits', 'tva'));
alter table achats.ligne add column tva_douane bigint check (tva_douane is null or tva_douane >= 0);
alter table achats.ligne add constraint ligne_tva_douane check ((coalesce(nature_douane, '') = 'tva') = (tva_douane is not null));
alter table achats.piece add column avance_impot bigint not null default 0 check (avance_impot >= 0);
comment on column achats.ligne.nature_douane is 'Ce que la ligne paie à la douane : « droits » (droits et taxes, un coût) ou « tva » (la TVA à l''importation). Vide : une ligne ordinaire.';
comment on column achats.ligne.tva_douane is 'La TVA payée à la douane, recopiée de la déclaration, dans les plus petites unités de la devise de la pièce : elle fait foi.';
comment on column achats.piece.avance_impot is 'L''avance d''impôt payée à la douane, dans les plus petites unités de la devise de la pièce : comprise dans le total payé, jamais dans le coût ni la TVA.';
