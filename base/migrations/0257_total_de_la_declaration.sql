-- Le TOTAL d'une déclaration du mois, gardé avec ses cases (1.390.257, 14/12/2026 ; essai A de novembre 2028 à janvier 2029).
-- Les Échéances du Cabinet, la carte du fil chez le client et la colonne « Montant » montraient la seule case « à
-- décaisser » (la TVA et le timbre : « 1,000 DT ») pour une déclaration dont le total versé était de 649,209 DT (les
-- retenues, la TFP et le FOPROLOS se versent avec elle). Trois écrans, le même petit chiffre faux. Le Cabinet pose
-- désormais le total de son formulaire avec les cases ; ce qui l'affiche lit le total quand il y est, sinon la case
-- d'avant (les déclarations déjà posées ne changent pas).
create or replace function compta.cases_declaration() returns text[]
language sql immutable as $$
  select array['tvaCollectee', 'tvaDeductible', 'creditReporte', 'netAPayer', 'creditAReporter', 'timbre', 'retenuesOperees',
               'retenuesSubies', 'irpp', 'aDecaisser', 'tfp', 'foprolos', 'tcl', 'acomptes', 'total']
$$;
