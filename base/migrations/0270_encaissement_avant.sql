-- (1.390.344, essai comptable T16/T35) L'encaissement d'une facture d'avant SkanFact s'écrit aussi dans les livres du
-- serveur, ceux que le cabinet lit : la banque (ou la caisse) au débit, le client au crédit. La facture, elle, est dans
-- le solde repris à l'ouverture. Avant, la v10 l'écrivait seule : le cabinet voyait l'argent arriver à la banque sans
-- savoir d'où il venait. Une origine à elle : la famille est la facture d'avant (une écriture par règlement noté).
alter table compta.ecriture drop constraint ecriture_origine_type_check;
alter table compta.ecriture add constraint ecriture_origine_type_check
  check (origine_type in ('vente', 'encaissement', 'achat', 'imputation', 'reglement_fournisseur', 'paie', 'salaires', 'avance',
                          'mouvement', 'contre_passation', 'saisie', 'extourne', 'reprise_v10', 'declaration_sociale', 'saisie_salaire',
                          'operation_diverse', 'effet', 'encaissement_avant'));
