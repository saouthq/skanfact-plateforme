-- 0344 — une écriture se retrouve par la pièce dont elle vient (02/01/2027 ; docs/mise-en-ligne.md B12).
-- Le seul index sur l'origine ne portait que les brouillards (il garde qu'une pièce n'en a qu'un). Validées, les écritures d'un achat se cherchaient dans tous les
-- livres de l'entreprise, achat par achat : « Ce mois-ci » (compta.achats_justifies), la contre-passation d'une écriture, les manques d'un dossier. Mesuré sur
-- l'exemple de cinq ans, les 181 achats d'un coup : 245 ms sans lui, 3 ms avec ; et le premier grandit comme le carré des livres.
create index ecriture_par_origine on compta.ecriture (entreprise, origine_type, origine);
