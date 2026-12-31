# Revenir sur un import

Un fichier mal lu crée deux cent cinquante fiches en une seconde. Jusqu'à la 1.390.499, « Annuler » les reprenait pendant six secondes ; passé ce délai, chaque article se supprimait
à la main, un par un. Demande de Skander du 30/12/2026, pour le premier importateur qui essaie SkanFact : « l'effacer tout ça d'un seul clic […] la supprimer et remettre de nouveau
après les corrections ».

## Ce que la fenêtre montre

Ce qui est **entré d'un coup** : au moins trois fiches nées à moins d'une seconde l'une de l'autre (articles, clients, fournisseurs, achats, salariés, factures d'avant SkanFact, biens).
L'identifiant d'une fiche commence par l'instant où elle est née (`uid`, `core-1.js`) : un import **déjà fait** se retrouve donc, même vieux de plusieurs mois, sans avoir laissé de
trace. Personne ne tape si vite, et un identifiant venu d'ailleurs (une reprise de l'ancien SkanFact) ne se propose pas.

S'y ajoutent les **achats de vingt lignes et plus des deux derniers mois** : une facture importée n'est qu'une pièce, et rien ne la distingue d'une facture tapée.

Chaque rangée dit ce qui est entré et quand : « 248 articles, hier à 13:42 », « L'achat YT-88 de Yiwu Trade, 254 lignes ». L'exemple rempli, et les articles d'exemple de
l'assistant de départ, n'y sont pas : ils ont leur propre sortie.

## Ce qui part, ce qui reste

On coche, le bouton compte ce qui part (« Retirer 1 achat et 246 articles »), et la fenêtre nomme ce qui reste, avec sa raison :

| Ce qui reste | Pourquoi |
|---|---|
| une fiche citée ailleurs dans le dossier, où que ce soit | elle sert : « Lanterne : sur FAC-2026-012 » |
| un achat qui porte un règlement noté après son import, pointé au relevé, ou parti dans un ordre de virement | c'est de l'argent |
| un achat d'un mois clôturé, ou validé par le cabinet | il se corrige par un avoir, ou avec le comptable |
| un article dont le stock de départ est dans un mois clôturé | le stock de ce mois ne bouge plus |
| un bien entré dans un mois clôturé, validé par le cabinet, ou déjà sorti (1.390.515) | son amortissement, ou sa sortie, est dans les comptes |
| ce que cite une fiche qui reste | un achat réglé garde ses articles |

La recherche de ce qui cite une fiche lit **tout** le dossier, en valeur comme en clé (`citations`) : une liste ajoutée demain compte sans qu'on y pense. Une ligne sans article en
désigne un par son nom, comme partout (`itemOfLine`).

Quand un achat retient des articles et peut partir lui aussi, la fenêtre le propose : « Le retirer aussi ».

Un achat arrivé après sa facture part avec ses arrivées (`avecArrivees`, 1.390.508) : elles ne viennent que de lui. Celle d'un mois clôturé le retient. De même (1.390.514),
un article part avec ses stocks de départ, un par dépôt, et un dépôt né de l'import part avec lui, tant qu'aucune pièce ni aucun mouvement n'y est noté.

**Ce qu'on a changé sur ces fiches depuis l'import part avec elles** (un prix posé sur un article importé) : la fenêtre le dit avant le geste. « Annuler » remet tout, chaque fiche
à sa place, pendant quinze secondes. Au-delà, il reste la demande au support (« Revenir en arrière », `docs/sauvegardes-ecran.md`).

## Où elle s'ouvre

- la fenêtre d'import (clients, catalogue, fournisseurs, salariés), sous ses boutons : « Un import est mal parti ? Revenir dessus ». Le dernier import de cette liste est coché ;
- Réglages › Sauvegardes › « Revenir sur un import », et la recherche : rien n'est coché d'avance ;
- « Supprimer » un achat (menu « ⋯ ») dont l'import a créé des articles qui ne servent à rien d'autre : ils partent avec lui, sauf décochés. Sans article à emporter, ou sans
  réseau, la question ordinaire suffit.

Chacun n'y retire que ce que son rôle lui laisse écrire. Le support, en modification et avec l'accord du client, le fait à sa place ; le client lit « 248 articles retirés »
(`docs/support.md`).

## Où c'est écrit

- `modules/socle/ecrans/entreprise/defaire-import.js`, chargé au premier geste : le calcul (`entrees`, `citations`, `prevoir`, `quiRetient`, `avecLui`, `retirer`), puis la fenêtre ;
- `revenirSurImport`, `peutRevenir` et la suppression d'un achat dans `app-1.js` ; la carte dans `reglages.js` ;
- rien de neuf au serveur : chaque fiche se supprime comme à la main, avec sa marque dans `deleted` pour les autres postes, par envois de cinq cents ;
- `base/migrations/0335_la_corbeille_ne_se_dit_pas.sql` : ces marques ne se disent plus au client comme « autres éléments ajoutés ».

Essais : `tests/moteur/revenir-import-1390-500.test.ts`, `tests/web/revenir-import-1390-500.test.ts`, et le support dans `tests/web/acces-modifier-1390-484.test.ts`.
