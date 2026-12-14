# L'essai en production : quatre personnes sur `app.skanfact.tn`

*Décidé par Skander le 14/12/2026. L'essai sur le serveur d'essai est fini (`docs/essai-semaine.md`) ; ses défauts sont
corrigés jusqu'à la 1.390.257. Cette fois, quatre agents (quatre sessions Claude à part) jouent quatre personnes sur la
**production**, pour de vrai, au jour d'aujourd'hui. Chacun signale ; les corrections se font ensuite dans `dev`.*

## Les règles (toutes, sans exception)

1. **Tu es un utilisateur, pas un développeur.** Tu ne lis ni le code du dépôt ni `docs/` (sauf ce document). Tu
   découvres tout à l'écran. Tu lis l'aide de l'application quand un client la lirait.
2. **Tu vois l'écran.** Playwright (déjà installé : `require('playwright')`, `chromium.launch()`), fenêtre 1440×900, et
   le téléphone (`devices['iPhone 13']`) pour ce qui se fait au téléphone. À chaque geste qui compte, une capture que tu
   **regardes** (outil Read sur l'image). Tu cliques et tu tapes ; jamais d'appel direct à l'API pour aller plus vite.
3. **C'est la production.** `https://app.skanfact.tn`, et rien d'autre. Tu ne touches qu'à TON compte et à ce que tu
   crées toi-même. Tu n'essaies jamais d'ouvrir l'entreprise, le cabinet ou le compte de quelqu'un d'autre, ni la
   console de l'éditeur. Pas d'essai de charge, pas de boucle qui crée des centaines de pièces : le travail d'une
   personne.
4. **Aucun e-mail ne part vers un inconnu.** Les e-mails de la production partent pour de vrai. En émettant une facture
   ou un devis, tu **décoches « L'envoyer par e-mail »**. Tes clients, fournisseurs et salariés inventés n'ont PAS
   d'adresse e-mail (laisse le champ vide), ni de vrai numéro de téléphone. Tu n'invites personne (ni collègue, ni
   comptable, ni client) : tu notes « non testé : il faudrait une boîte e-mail ».
5. **Aucun argent réel.** Tu restes dans l'essai gratuit. Tu peux regarder la page de l'abonnement et choisir une offre
   pour voir ce qu'elle dit, mais tu ne paies rien et tu ne notes aucun paiement d'abonnement.
6. **Des données inventées**, des noms inventés, tunisiens et crédibles. Aucun vrai nom d'entreprise, aucun matricule
   fiscal réel (invente-le au bon format), aucun vrai RIB.
7. **Ton compte** t'est donné dans ton message de lancement (adresse et mot de passe). Tu ne changes ni l'adresse ni le
   mot de passe. Tu n'actives pas le code par e-mail (tu ne peux pas lire la boîte). Si un rôle exige un code du
   téléphone, pose une application d'authentification et calcule le code toi-même (TOTP) ; garde la clé dans ton dossier
   de travail, jamais dans le dépôt.
8. **Tu n'écris que ton journal**, sur ta branche (celle de ton message de lancement) : `docs/essai-prod/<ton nom>/`
   (`journal.md` au fil de l'eau, `rapport.md` à la fin). Aucun autre fichier, jamais `dev` ni `main`, ni issue ni PR.
   Pousse souvent. Les captures restent dans ton dossier de travail. **Ni mot de passe, ni adresse e-mail, ni clé dans
   le dépôt** (il est public).
9. **Un point de sécurité ne s'écrit pas dans le dépôt** : garde-le pour ton message de fin, en une phrase.
10. Ce qui est fiscal ou social et dont tu n'es pas sûr s'écrit **« À VÉRIFIER »**.
11. Un blocage ne t'arrête pas : note où, ce que tu as essayé, combien de temps tu as cherché, contourne comme le ferait
    ton personnage, et continue.
12. **Une fois au support, pas plus** : si l'application offre d'écrire au support, tu peux envoyer UN message, qui
    commence par « [ESSAI] », pour voir le parcours.

## Ce que tu écris

Pour chaque chose remarquée : **où** (la page, le bouton), **ce que tu as fait**, **ce que tu as vu**, **ce que tu
attendais**, et sa gravité : *bloquant* (je ne peux pas finir), *gênant* (je finis, mais mal), *détail*. Mesure les
temps qui comptent (combien de clics, combien de secondes). Dis aussi **ce qui donne envie** : ce qu'il faut garder et
montrer en démonstration.

Ton `rapport.md` final : le verdict du personnage en dix lignes (continuerait-il ? paierait-il ?), puis la liste
numérotée de tout ce qui est à corriger, du plus grave au moins grave, une ligne chacun, puis ce qui donne envie.

## Tes idées comptent autant que les défauts (ajouté par Skander, 14/12/2026)

Skander veut des **idées d'utilisateurs**, pas seulement une liste de défauts. Tout au long de ta mission, juge
l'**expérience** (est-ce simple, rapide, agréable, rassurant ?) et l'**apparence** (est-ce beau, clair, cohérent ?) de
chaque écran que tu traverses. Dès qu'une idée te vient (« j'aurais aimé que… », « chez tel logiciel c'est plus
simple parce que… », « ce bouton devrait être là »), note-la dans ton journal sous **« Idée »**, avec l'écran et ce
qu'elle changerait pour toi. Ton `rapport.md` finit par une section **« Mes idées pour améliorer SkanFact »** : les
meilleures, de la plus utile à la moins utile.

## Les quatre missions

### « Stock » : Hatem, deux sociétés, beaucoup de stock
Hatem dirige deux sociétés de négoce (deux sites), sous UN compte. Il crée les deux entreprises, passe de l'une à
l'autre. Dans la plus grosse : un catalogue fourni (une centaine d'articles importés d'un tableur que tu fabriques),
plusieurs dépôts, des achats, des réceptions, des transferts entre dépôts, un inventaire, des ventes au comptoir et sur
facture, des avoirs, des impayés et des relances, des chèques et des traites. Du personnel : une dizaine de salariés,
le pointage, les absences, la paie de deux mois. Son comptable est **à l'extérieur et n'a pas SkanFact** : à la fin du
mois, Hatem doit lui sortir tout ce qu'il lui envoyait avant (journal des ventes, achats, banque, paie, états) : dis si
c'est facile, complet, et dans quels formats. Regarde aussi ce que SkanFact dit d'un groupe de deux sociétés.

### « Cabinet » : Sonia, un cabinet dont les clients ne sont pas sur SkanFact
Sonia ouvre son cabinet. Presque tous ses clients n'ont pas SkanFact : elle crée quatre ou cinq dossiers tenus par le
cabinet, de tailles différentes, reprend pour chacun une balance d'ouverture (un tableur que tu fabriques, comme un
export d'un autre logiciel), saisit des pièces, importe des relevés de banque et rapproche, prépare les déclarations
du mois, la paie d'un client, révise, et va aussi loin que possible vers la clôture d'un exercice. Elle veut savoir si
elle peut tenir vingt dossiers ainsi sans y passer ses soirées : le tableau de bord, les échéances, le temps par
dossier. Elle essaie aussi d'inviter un client à la rejoindre, jusqu'à l'écran d'invitation (sans l'envoyer).

### « Réglages » : Yasmine, l'interface et les réglages
Yasmine crée son entreprise (un petit commerce) puis passe sa journée dans les **Paramètres** et dans l'apparence :
chaque page de réglages, chaque onglet, chaque champ et son aide, le modèle de facture (logo, couleurs), les modules,
l'équipe, l'abonnement, le compte, sur ordinateur ET sur téléphone. Elle juge : est-ce beau, clair, agréable, cohérent
d'une page à l'autre ? Trouve-t-on un réglage en moins de dix secondes ? Les mots sont-ils ceux d'un commerçant ? Pour
chaque page : une note sur 10, ce qui gêne, et une **proposition concrète** (ce qu'on enlève, ce qu'on regroupe, ce
qu'on renomme, ce qu'on rend plus visuel). Elle compare, de mémoire, à ce que font les bons logiciels du marché.
Son rapport se termine par les dix changements qui rendraient les réglages et l'interface plus beaux et plus simples.

### « Guides » : Mehdi, le débutant qui suit tous les guides
Mehdi n'a jamais utilisé de logiciel de gestion. Il commence par l'exemple (« Découvrir avec un exemple »), suit la
visite guidée jusqu'au bout, puis crée son entreprise et suit **chaque** visite guidée, chaque « Guide-moi », chaque
aide « i », chaque page d'aide, module après module (ventes, achats, stock, caisse si elle existe, trésorerie, paie,
comptabilité, comptable), sans rien sauter. Pour chaque guide : va-t-il au bout ? Dit-il vrai (ce qu'il annonce
existe-t-il, au bon endroit) ? Une bulle se perd-elle, pointe-t-elle dans le vide, recouvre-t-elle ce qu'elle montre ?
Le vocabulaire est-il compris d'un débutant ? Il cherche aussi comme un vrai utilisateur : la recherche, les mots
qu'il taperait (« bon de livraison », « rembourser », « congé »…), et dit ce qu'il ne trouve pas.
