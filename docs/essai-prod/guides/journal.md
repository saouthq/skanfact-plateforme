# Journal — mission « Guides » (Mehdi, débutant complet)

*Production `app.skanfact.tn`, 14/12/2026. Compte vérifié, connexion sans code. Chromium 1440×900 (et iPhone 13 plus tard).*

## Tableau des guides, visites et aides rencontrés

| # | Où | Quoi | Étapes | Au bout ? | Dit vrai ? | Ce qui cloche |
|---|----|------|--------|-----------|-----------|---------------|
| 1 | Exemple (`/v10/`, dès l'accueil) | Visite guidée « Découvrir SkanFact avec un exemple », 12 chapitres | 37 bulles | **oui** | oui, en grand | Compteur « 10 / 11 » au chapitre Vendre : l'étape 9/11 saute sans le dire ; la bulle de « Ce qui arrive » (Trésorerie) cadre un bloc dont le haut est caché sous l'en-tête de page (le titre et les boutons chevauchent les filtres 30/60/90 jours) ; bulles en haut à gauche (Fournisseurs, Comptabilité) cachent le titre de la page ; « un seul bouton est vert » alors que Créer, Guide-moi et « Voir les relances » le sont |
| 2 | Accueil, après création | Visite « Démarrer dans ma vraie entreprise » | 4 | oui | **en partie** | « Me guider, juste à côté » : il n'y a aucun bouton « Me guider » à côté des étapes de « Tes premiers pas » ; elle cite « ton RIB si on te paie par virement » : aucune étape RIB dans la liste ; « Ici, c'est **ta** entreprise » (faute : ton) |
| 3 | Paramètres | Geste guidé « Compléter ma fiche société » | 6, puis 7 | oui (à la 2e) | oui | Le nombre d'étapes change en route (6 → 7 dès qu'on tape une banque). Un RIB faux de 2 chiffres est enregistré (« Paramètres enregistrés ») pendant que le guide répond « Ce n'est pas encore fait » sans nommer le champ ; « DÉJÀ REMPLI : garde ce qui est écrit » même quand le RIB est faux ; relancé quand tout est juste : « Ta fiche est à jour » sans rien montrer |
| 4 | Clients | Geste guidé « Ajouter un client » | 11 | oui | **non, en partie** | Les étapes retenue, timbre, mail, étranger (5, 6, 8, 9) parlent de champs cachés derrière « Plus de détails » que le guide n'ouvre jamais : la bulle est au milieu de l'écran, ne pointe rien et cache la fiche (capture cl2-06) |
| 5 | Catalogue | Geste guidé « Ajouter au catalogue ce que tu vends » | 9 | oui | oui | Le formulaire parle de « compte 707 » (jargon) ; « Suivi en stock » proposé alors que le module Stock est fermé |
| 6 | Devis | Geste guidé « Faire un devis » | 14 | oui | oui | La liste de suggestions des articles passe sous la bulle |
| 7 | Facture | Geste guidé « Faire une facture » | 15 | oui | oui | RAS |
| 8 | Devis (fiche) | Geste guidé « Envoyer un devis ou une facture » | 2 (arrêté à la 1re : prod) | non testé (envoi réel) | **non** | La bulle dit « Clique sur « E-mail » » ; le bouton s'appelle « Envoyer le devis » |
| 9 | Devis (fiche) | Geste guidé « Transformer un devis en facture » | 2 | oui | oui | Toast « Visite mise en pause » apparu alors que la visite continue |
| 10 | Facture | Geste guidé « Émettre une facture » | 3 puis 4 | oui | oui | L'étape « Ta toute première facture ici » s'ajoute en route (3 → 4) |
| 11 | Facture | Geste guidé « Enregistrer un paiement » | 4 | oui | oui | La 1re bulle n'a pas de titre (le texte du corps est en gras à la place du titre) |
| 12 | Facture | Geste guidé « Corriger une facture par un avoir » | 4 | oui | oui | RAS |

## Fil de l'eau

### 1. Arrivée
- Page de connexion : claire, jolie, « Besoin d'aide ? » en haut à droite. Connexion directe, sans code.
- Après connexion, écran « Bienvenue dans SkanFact » avec trois cartes : *Découvrir avec une entreprise d'essai* (recommandé, « visite guidée de 12 minutes »), *Commencer avec mon entreprise*, *Tenir les dossiers de mes clients* (cabinet). Très lisible. Mehdi prend la première.

### 2. Découvrir avec un exemple (visite guidée de 12 chapitres)
- Clic sur « Commencer la découverte » : écran « On prépare l'exemple… » (≈ 30 s), puis « L'exemple est prêt » avec le bouton « Commencer la visite ». Texte annoncé « visite de 12 minutes ».
- Chapitres : 1 Bienvenue (5), 2 L'accueil (3), 3 Vendre (11), 4 Clients et catalogue (3), 5 Acheter (4), 6 L'argent (3), 7 Le personnel (2), 8 Stock et biens (2), 9 Piloter (2), 10 Ton comptable (4), 11 Réglages et sécurité (3), 12 Pour la suite (3), puis écran « Tu as fait le tour ! » avec « Passer à ma vraie entreprise ».
- La visite change de page toute seule, éclaire la bonne zone, flèche vers la cible. Le vocabulaire est simple, bien écrit. Fin très bien faite (propose « L'accueil » ou « Faire un devis » comme suites).
- **Gênant** : à l'étape « Ce qui arrive » (Trésorerie), le cadre éclairé commence sous l'en-tête de page : on lit le titre « Trésorerie » et les boutons « Guide-moi / + Compte / Relancer 65 factures » écrasés par-dessus la rangée de filtres (30/60/90 jours). Capture c2-18.
- **Détail** : au chapitre 3 le compteur passe de « 8 / 11 » à « 10 / 11 » : une étape (9/11) disparaît sans explication (la cible n'existe pas dans l'exemple ?).
- **Détail** : « Sur chaque écran, un seul bouton est vert » — sur l'accueil, trois sont verts (Créer, Voir les relances, Guide-moi).
- **Détail** : les bulles de Fournisseurs et Comptabilité se posent en haut à gauche et masquent le titre de la page (on ne voit plus « Fournisseurs »).
- **À garder** : la barre de progression en 12 segments, « Précédent / Suivant », les raccourcis « ← → / Échap », le lien « Passer au chapitre suivant ».

### 3. Création de l'entreprise (Gharbi Distribution SARL, commerce, TVA au réel)
- Assistant en 3 écrans (« Ton entreprise », « Ton activité 1/3, 2/3, 3/3 ») : clair, aperçu de facture à droite. **Détail** : « Ton entreprise · 2 sur 2 » alors que la barre du haut montre 3 étapes.
- Écran « De quoi as-tu besoin ? » : **Caisse = « À venir »** (n'existe pas encore, il le dit). J'ai décoché Achats, Stock et Trésorerie pour tout ajouter un par un ensuite.
- Menu de départ : Accueil, Factures, Devis, Clients, Relances ; Vendre, Articles et stock, Argent. « Essai : 30 jours ».
- Page « Me guider » (boussole en bas à gauche) : très riche — 48 gestes guidés rangés par thème, 32 visites de page, « Tes réussites » (9). **Détails** : « 0 / 32 page découverte » (grammaire) ; « 2 / 48 gestes guidés réussis » alors que je n'en ai fait aucun ; « Compléter ma fiche société » proposé alors que la réussite « Fiche société complète » est déjà cochée ; des guides sont proposés pour des modules fermés (Achats, Personnel, Stock) et « La caisse » a sa visite de page alors qu'elle est « à venir ».
- Un guide dont le prérequis manque l'écrit clairement (« Pas encore : il te faut d'abord un salarié… » + « D'abord : déclarer un salarié ») : excellent.
