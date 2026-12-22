# Les Réglages : ce que l'écran tient

La maquette validée le 14/12/2026 vit dans `docs/maquettes/reglages/`. Cette page garde les règles apprises depuis.

## Les remarques du tournage (1.390.379, 22/12/2026)

Douze remarques relevées en filmant le tutoriel des Réglages, à 1440 × 810.

- **La barre principale suit la page, pas l'adresse** : elle se replie quand la page Réglages est là, et se rouvre quand elle est
  partie (quatre secondes au plus ; `barreDesReglages`, `web/public/plateforme/barre.js`).
- **La recherche** n'emprunte plus la classe `set-hit` de la v10 : l'icône à gauche, le chemin sous le titre.
- **L'aperçu de la facture ne devient jamais blanc** : la feuille suivante se dessine cachée et prend la place quand elle est prête.
  Elle remplit son cadre et suit la largeur de la colonne : pas de barre horizontale.
- **Le cachet ne couvre plus le nom de sa case**, sur tous les documents : la case s'élargit, sa hauteur ne change pas (le nombre
  de pages non plus). Un nom d'entreprise trop long s'y coupe ; il est déjà en tête.
- **« Comme l'appareil »** : une moitié claire, une moitié sombre.
- **Le matricule, le RC et la CNSS** se lisent dans la police du texte : en police de machine à écrire, un B passait pour un 8.
- **« Il manque… » suit la frappe** et garde sa place jusqu'à l'enregistrement (la page ne remonte pas sous le champ).
- **La barre « Enregistrer » ne couvre pas le champ où l'on écrit** : il remonte au-dessus d'elle.
- **Annuler une invitation** ferme sans question ; Échap ou un clic à côté, qui partent tout seuls, demandent toujours.
- **« Tes appareils »** : celui-ci et le plus récent de chaque nom ; les connexions plus anciennes du même nom se replient et se
  retirent d'un geste. Un navigateur retient l'appareil de chaque personne qui s'y connecte (huit au plus) : deux personnes à tour de
  rôle n'en déclarent plus un à chaque fois. Un navigateur qui ne garde rien (navigation privée, robot) reste un appareil neuf.
- **Les sauvegardes** disent ce que le serveur a fait : « pas encore faite » n'est vrai que sur un serveur neuf.

Tests : `tests/web/reglages-remarques-1390-379.test.ts` ; preuves V20D à V20P.
