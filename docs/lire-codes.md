# Lire un code-barres avec l'appareil photo (1.390.400, demande de Skander)

« Scanner » au téléphone n'existait que là où le navigateur a `BarcodeDetector` : jamais sur l'iPhone, et pas pareil d'un Android à l'autre.
Décidé le 23/12/2026 : **un seul lecteur sur tous les téléphones**, celui que nos essais jouent. Ce document dit le lecteur ; ce que fait un code
lu (la fiche compacte, le comptage) est celui de la scannette (`docs/scannette.md`).

## Les pièces

| Fichier | Son rôle |
|---|---|
| `web/public/plateforme/lire-codes.js` | La porte, côté page : `SkanCodes.preparer`, `viser`, `lireImage`, `fermer`. Elle ne dessine rien et ne demande pas l'appareil photo |
| `web/public/plateforme/lire-codes-travailleur.js` | Le travailleur : redresse, rattrape la lumière, lit |
| `web/public/tiers/zxing-wasm/` | zxing-wasm 3.1.8 (MIT) et ZXing-C++ (Apache 2.0), copiés tels quels ; l'empreinte des deux fichiers est tenue par `tests/socle/tiers.test.ts` |
| `banc/codes-barres/vues.ts` | Les 412 vues fabriquées |

- **Le programme (322 Ko, brotli) ne se charge qu'au premier scan** ; le reste du lecteur (12 Ko), en ouvrant une page où l'on scanne. Gardé ensuite par le service des écrans (`sw.js`) :
  l'application fermée, puis rouverte sans réseau, lit encore.
- **Aucune image ne sort du téléphone**, et rien ne se demande hors de chez nous. Par défaut, la bibliothèque irait chercher son programme sur un
  serveur extérieur : le travailleur lui donne le nôtre, et la politique de sécurité refuserait l'autre.
- **WebAssembly** n'est permis qu'aux deux travailleurs qui en ont besoin (`AVEC_WASM`, `serveur/principal.ts`) ; la page garde la politique stricte.

## Comment il lit

L'appareil donne plusieurs images par seconde. Chacune se lit d'une seule façon, et l'on change de façon tant que rien ne se lit : telle quelle,
tournée de 30° d'un côté, de l'autre, puis la lumière rattrapée (chaque point divisé par la moyenne de ses voisins, ce qui efface une ombre).

- **Un code compte quand deux images le disent**, parmi les huit dernières : une lecture fausse ne se répète pas.
- **Tenu devant l'appareil, il ne compte qu'une fois.** Il recompte après avoir quitté l'image une seconde. La seconde se compte depuis la première image
  qui montre autre chose, pas depuis la dernière qui montrait le code : un téléphone lent ne donne qu'une image de temps en temps, et une seule
  image floue entre deux recomptait la boîte restée devant.
- Les sortes lues : EAN-13, EAN-8, UPC-A, Code 128, Code 39. L'UPC-E n'y est pas : huit chiffres, une clé faible, et des lectures fausses.
- Douze images par seconde au plus. Une page cachée ne lit pas.

## Ce qui a été mesuré (23/12/2026)

Quatre lecteurs libres sur les mêmes 412 vues : 352 avec un code, 60 où rien ne doit se lire. Une seule image, sans préparation :

| Lecteur | Téléchargé (brotli) | Lus sur 352 | Faux codes | Temps par image | Mémoire |
|---|---|---|---|---|---|
| **zxing-wasm 3.1.8** | 334 Ko | 209 | 0 | 10 à 17 ms | 26 Mo |
| @undecaf/zbar-wasm 0.11.0 | 144 Ko | 225 à 228 | 0 à 2 | 25 à 70 ms | 23 Mo |
| @zxing/library 0.23.0 | 84 Ko | 155 à 172 | 0 à 1 | 22 à 365 ms | 27 Mo |
| @ericblade/quagga2 1.14.1 | 38 Ko | 133 à 150 | 4 à 5 | 300 à 570 ms | 41 Mo |

zbar-wasm lit un peu mieux une image seule, mais n'a plus de version depuis mai 2024 et rend parfois un code faux. Aucun lecteur n'a lu les 32 vues
les plus floues ou bougées. Dans WebKit 26, le moteur de Safari, zxing-wasm a lu les mêmes vues que dans Chromium. Avec un processeur ralenti quatre
fois, une image prend environ 65 ms (machine chargée : un ordre de grandeur).

Avec les quatre façons de lire, le lecteur livré lit **268 vues sur 352, et aucun code faux sur les 412**. Tout ou presque de face, penché, à l'envers, sur
une bouteille, sous un reflet, dans l'ombre, un peu flou ou bougé ; 7 sur 16 dans le noir, 5 sur 16 quand une barre fait à peine un point ; rien quand
l'image est très floue : la main rapproche ou se pose, et l'image suivante lit. WebKit 26 donne exactement le même relevé.

Pour tout rejouer (après une mise à jour de la bibliothèque) : `SKANFACT_CODES=tout npx vitest run tests/web/lire-codes-1390-400.test.ts`.

## À VÉRIFIER sur de vrais téléphones

Les vues sont dessinées, et WebKit sur cette machine n'est pas un iPhone. Restent à essayer : l'appareil photo dans l'application installée, le choix
de la caméra arrière, la mise au point de près, la lampe, la vibration, la vitesse et la chaleur, et le chemin des réglages quand l'appareil photo est
refusé.
