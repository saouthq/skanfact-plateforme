// Les textes de l'ouverture d'un classeur (serveur/import) : pourquoi un fichier ne s'ouvre pas. Ils se disent dans le
// refus de l'import (« Le fichier « … » ne s'ouvre pas : {raison} »), dans la langue de celui qui le lit.

import { declarerTextes } from '../../textes/index.ts';

declarerTextes({
  'import.classeur.sans_onglets': 'le classeur n\'a pas de table des onglets',
  'import.classeur.xls': 'c\'est un classeur Excel de l\'ancien format (.xls)',
  'import.classeur.ne_s_ouvre_pas': 'il ne s\'ouvre pas',
  'import.classeur.contenu': 'son contenu ne s\'ouvre pas',
  'import.classeur.zip_pas_classeur': 'ce ZIP n\'est pas un classeur',
  'import.classeur.ni_classeur_ni_texte': 'ce n\'est ni un classeur ni un texte',
  'import.zip.incomplet': 'ce n\'est pas un fichier ZIP entier',
  'import.zip.trop_de_fichiers': 'il contient {nombre} fichiers',
  'import.zip.table_hors': 'sa table des fichiers sort du fichier',
  'import.zip.table_abimee': 'sa table des fichiers est abîmée',
  'import.zip.mot_de_passe': 'il est protégé par un mot de passe',
  'import.zip.fichier_trop_gros': '« {nom} » y est trop gros',
  'import.zip.trop_gros': 'il est trop gros une fois ouvert',
  'import.zip.fichier_abime': '« {nom} » y est abîmé',
  'import.zip.compression': '« {nom} » y est compressé d\'une façon inconnue',
  'import.zip.fichier_menteur': '« {nom} » y est abîmé ou plus gros qu\'annoncé',
});
