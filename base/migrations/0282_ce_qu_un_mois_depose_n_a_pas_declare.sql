-- Ce qu'un mois déposé n'avait pas déclaré, gardé avec la déclaration qui le reprend (1.390.394, 23/12/2026 ; essai du Cabinet,
-- N49). Un mois déposé ne se réécrit pas : une pièce arrivée après son dépôt se déclare dans le premier mois pas encore
-- déposé, sur une ligne à part. Pour que le mois suivant sache ce qui est déjà déclaré, la déclaration garde cette part, case
-- par case (« …Retard »), à côté de la case qui la comprend. La FODEC se garde aussi : elle était calculée, et jamais notée.
-- Les déclarations déjà posées ne changent pas.
create or replace function compta.cases_declaration() returns text[]
language sql immutable as $$
  select array['tvaCollectee', 'tvaDeductible', 'creditReporte', 'netAPayer', 'creditAReporter', 'timbre', 'retenuesOperees',
               'retenuesSubies', 'irpp', 'aDecaisser', 'tfp', 'foprolos', 'tcl', 'acomptes', 'total', 'fodec',
               'tvaCollecteeRetard', 'tvaDeductibleRetard', 'timbreRetard', 'fodecRetard', 'retenuesOpereesRetard', 'irppRetard',
               'tfpRetard', 'foprolosRetard']
$$;
