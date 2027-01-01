// Les textes de la lecture seule générale (serveur/lecture-seule.ts ; base 0230) : la réponse de l'API à un geste qui
// écrit, et le bandeau de l'application.

import { declarerTextes } from '../../textes/index.ts';

declarerTextes({
  // (1.390.527) Une fin qui n'est pas aujourd'hui a sa phrase : « jusqu'au 23/10/2026 à 0 h 03 ». Une seule pour les deux écrivait « jusqu'à 23/10/2026 à 0 h 03 ».
  'lecture_seule.motif': 'SkanFact est en lecture seule jusqu\'à {heure} : tu peux tout consulter, mais rien ne s\'enregistre pour l\'instant. Réessaie après {heure}.',
  'lecture_seule.motif_jour': 'SkanFact est en lecture seule jusqu\'au {jour} à {heure} : tu peux tout consulter, mais rien ne s\'enregistre pour l\'instant. Réessaie ensuite.',
  'lecture_seule.motif_message': 'SkanFact est en lecture seule jusqu\'à {heure} : tu peux tout consulter, mais rien ne s\'enregistre pour l\'instant. Réessaie après {heure}. {message}',
  'lecture_seule.motif_message_jour': 'SkanFact est en lecture seule jusqu\'au {jour} à {heure} : tu peux tout consulter, mais rien ne s\'enregistre pour l\'instant. Réessaie ensuite. {message}',
  'lecture_seule.bandeau': 'Jusqu\'à {heure} : tu peux tout consulter, mais rien ne s\'enregistre pour l\'instant.',
  'lecture_seule.bandeau_jour': 'Jusqu\'au {jour} à {heure} : tu peux tout consulter, mais rien ne s\'enregistre pour l\'instant.',
  // Prévue : un autre jour, le même (1.390.102, NCONS-10 : l'heure seule ne dit pas lequel), ou de part et d'autre de minuit, l'heure habituelle d'une grosse opération.
  'lecture_seule.bandeau_prevu': 'Le {jour}, de {debut} à {fin} : pendant ce temps, tu pourras tout consulter, mais rien ne s\'enregistrera.',
  'lecture_seule.bandeau_prevu_nuit': 'Du {jour} à {debut} au {jour_fin} à {fin} : pendant ce temps, tu pourras tout consulter, mais rien ne s\'enregistrera.',
  'lecture_seule.bandeau_prevu_aujourdhui': 'Aujourd\'hui, de {debut} à {fin} : pendant ce temps, tu pourras tout consulter, mais rien ne s\'enregistrera.',
  'lecture_seule.bandeau_prevu_aujourdhui_nuit': 'Aujourd\'hui à {debut}, et jusqu\'au {jour_fin} à {fin} : pendant ce temps, tu pourras tout consulter, mais rien ne s\'enregistrera.',
});
