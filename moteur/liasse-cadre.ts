// Le cadre officiel de la liasse : les lignes de chaque état, leurs totaux et celles qui peuvent être négatives
// (docs/cabinet.md, « La liasse en fichiers »).
//
// Source lue le 24/12/2026 : le cahier technique et les schémas publiés par jibaya.tn (décembre 2023), cas général avec un état des
// flux de trésorerie « modèle autorisé ». Un essai compare ces totaux aux formules écrites dans les schémas, ligne à ligne ; leurs
// coquilles y sont nommées une à une.
//
// Une ligne s'écrit : numéro, « ± » quand elle peut être négative, « = » et ses composantes quand c'est un total (« -5 » se
// retranche, « 4..11 » va de 4 à 11), puis son nom.

export type Composante = { numero: number; signe: 1n | -1n };
export type LigneDuCadre = { numero: number; nom: string; negatif: boolean; total: Composante[] | null };

function lire(texte: string): LigneDuCadre[] {
  return texte.trim().split('\n').map((l) => {
    const [tete = '', nom = ''] = l.split('|').map((x) => x.trim());
    const [, numero = '', signe, formule] = /^(\d+)(±)?(?: = (.+))?$/.exec(tete) ?? [];
    if (!numero || !nom) throw new Error(`cadre de la liasse illisible : ${l}`);
    const total = formule ? formule.split(' ').flatMap((m): Composante[] => {
      const [, moins, de = '', a = de] = /^(-)?(\d+)(?:\.\.(\d+))?$/.exec(m) ?? [];
      if (!de) throw new Error(`cadre de la liasse illisible : ${l}`);
      return Array.from({ length: Number(a) - Number(de) + 1 }, (_, i) => ({ numero: Number(de) + i, signe: moins ? -1n : 1n }));
    }) : null;
    return { numero: Number(numero), nom, negatif: signe === '±', total };
  });
}

// ---------- F6001, l'actif : brut, amortissements et provisions, net, net de l'an dernier ----------
export const ACTIF = lire(`
1 = 2 31 | Actifs non courants
2 = 3 12 21 | Actifs immobilisés
3 = 4..11 | Immobilisations incorporelles
4 | Investissements de recherche et de développement
5 | Concessions, marques, brevets et licences
6 | Logiciels
7 | Fonds commercial
8 | Droit au bail
9 | Autres immobilisations incorporelles
10 | Immobilisations incorporelles en cours
11 | Avances et acomptes sur immobilisations incorporelles
12 = 13..20 | Immobilisations corporelles
13 | Terrains
14 | Constructions
15 | Installations techniques, matériel et outillage industriels
16 | Matériel de transport
17 | Autres immobilisations corporelles
18 | Immobilisations corporelles en cours
19 | Avances et acomptes sur immobilisations corporelles
20 | Immobilisations à statut juridique particulier
21 = 22..30 | Immobilisations financières
22 | Actions
23 | Autres créances rattachées à des participations
24 | Créances rattachées à des sociétés en participation
25± | Versements à effectuer sur titres de participation
26 | Titres immobilisés (droit de propriété)
27 | Titres immobilisés (droit de créance)
28 | Dépôts et cautionnements versés
29 | Autres créances immobilisées
30 | Versements à effectuer sur titres immobilisés
31 = 32..35 | Autres actifs non courants
32 | Frais préliminaires
33 | Charges à répartir
34 | Frais d'émission et primes de remboursement des emprunts
35 | Écarts de conversion
36 = 37 44 50 59 64 | Actifs courants
37 = 38..43 | Stocks
38 | Matières premières et fournitures liées
39 | Autres approvisionnements
40 | En-cours de production de biens
41 | En-cours de production de services
42 | Stocks de produits
43 | Stocks de marchandises
44 = 45..49 | Clients et comptes rattachés
45 | Clients et comptes rattachés
46 | Clients, effets à recevoir
47 | Clients douteux ou litigieux
48 | Créances sur travaux non encore facturables
49 | Clients, produits non encore facturés
50± = 51..58 | Autres actifs courants
51 | Fournisseurs débiteurs
52 | Personnel et comptes rattachés
53 | État et collectivités publiques
54 | Sociétés du groupe et associés
55± | Débiteurs divers et créditeurs divers
56 | Comptes transitoires ou d'attente
57 | Comptes de régularisation
58± | Provisions pour dépréciation des débiteurs divers
59 = 60..63 | Placements et autres actifs financiers
60 | Prêts et autres créances financières courants
61 | Placements courants
62 | Régies d'avances et accréditifs
63 | Provisions pour dépréciation des comptes financiers
64 = 65 66 | Liquidités et équivalents de liquidités
65 | Banques, établissements financiers et assimilés
66 | Caisse
67 | Autres postes de l'actif
68 = 1 36 67 | Total des actifs
`);

// ---------- F6002, les capitaux propres et les passifs ----------
export const PASSIF = lire(`
1± = 6 7 | Capitaux propres
2± | Capital social
3 | Réserves
4± | Autres capitaux propres
5± | Résultats reportés
6± = 2..5 | Capitaux propres avant le résultat de l'exercice
7± | Résultat de l'exercice
8 = 9 31 | Total des passifs
9 = 10 19 22 | Passifs non courants
10 = 11..18 | Emprunts
11 | Emprunts obligataires
12 | Emprunts auprès d'établissements financiers, assortis de sûretés
13 | Autres emprunts auprès d'établissements financiers
14 | Emprunts et dettes assortis de conditions particulières
15 | Emprunts non assortis de sûretés
16 | Dettes rattachées à des participations
17 | Dépôts et cautionnements reçus
18 | Autres emprunts et dettes
19 = 20 21 | Autres passifs financiers
20 | Écarts de conversion
21 | Autres passifs financiers
22 = 23..30 | Provisions
23 | Provisions pour risques
24 | Provisions pour charges à répartir sur plusieurs exercices
25 | Provisions pour retraites et obligations similaires
26 | Provisions d'origine réglementaire
27 | Provisions pour impôts
28 | Provisions pour renouvellement des immobilisations
29 | Provisions pour amortissement
30 | Autres provisions pour charges
31 = 32 38 47 | Passifs courants
32 = 33..37 | Fournisseurs et comptes rattachés
33 | Fournisseurs d'exploitation
34 | Fournisseurs d'exploitation, effets à payer
35 | Fournisseurs d'immobilisations
36 | Fournisseurs d'immobilisations, effets à payer
37± | Fournisseurs, factures non parvenues
38 = 39..46 | Autres passifs courants
39 | Clients créditeurs
40 | Personnel et comptes rattachés
41 | État et collectivités publiques
42 | Sociétés du groupe et associés
43 | Débiteurs divers et créditeurs divers
44 | Comptes transitoires ou d'attente
45 | Comptes de régularisation
46 | Provisions courantes pour risques et charges
47 = 48..51 | Concours bancaires et autres passifs financiers
48 | Emprunts et autres dettes financières courants
49 | Emprunts échus et impayés
50 | Intérêts courus
51 | Banques, établissements financiers et assimilés
52 | Autres postes des capitaux propres et passifs
53 = 1 8 52 | Total des capitaux propres et passifs
`);

// ---------- F6003, l'état de résultat ----------
export const RESULTAT = lire(`
1± = 2 14 15 | Produits d'exploitation
2± = 3 6 | Revenus
3± = 4 -5 | Ventes nettes de marchandises
4 | Ventes de marchandises
5 | Rabais, remises et ristournes accordés sur ventes de marchandises
6± = 7..12 -13 | Ventes nettes de la production
7 | Ventes de produits finis
8 | Ventes de produits intermédiaires
9 | Ventes de produits résiduels
10 | Ventes de travaux
11 | Ventes d'études et de prestations de services
12 | Produits des activités annexes
13 | Rabais, remises et ristournes accordés sur ventes de la production
14 | Production immobilisée
15 = 16..19 | Autres produits d'exploitation
16 | Produits divers ordinaires (hors gains sur cessions d'immobilisations)
17 | Subventions d'exploitation et d'équilibre
18 | Reprises sur amortissements et provisions
19 | Transferts de charges
20± = 21 25 29 36 46 53 | Charges d'exploitation
21± = 22..24 | Variation des stocks de produits finis et des en-cours
22± | Variation des en-cours de production de biens
23± | Variation des en-cours de production de services
24± | Variation des stocks de produits
25± = 26 -27 28 | Achats de marchandises consommées
26 | Achats de marchandises
27 | Rabais, remises et ristournes obtenus sur achats de marchandises
28± | Variation des stocks de marchandises
29 = 30 31 -32 -33 34 35 | Achats d'approvisionnements consommés
30 | Achats stockés, matières premières et fournitures liées
31 | Achats stockés, autres approvisionnements
32 | Rabais, remises et ristournes obtenus sur matières premières
33 | Rabais, remises et ristournes obtenus sur autres approvisionnements
34± | Variation des stocks de matières premières et fournitures
35± | Variation des stocks des autres approvisionnements
36 = 37..45 | Charges de personnel
37 | Salaires et compléments de salaires
38 | Appointements et compléments d'appointements
39 | Indemnités représentatives de frais
40 | Commissions au personnel
41 | Rémunérations des administrateurs, gérants et associés
42 | Charges connexes aux salaires, appointements, commissions et rémunérations
43 | Charges sociales légales
44 | Charges de personnel liées à une modification comptable ou à une activité abandonnée
45 | Autres charges de personnel et autres charges sociales
46 = 47..52 | Dotations aux amortissements et aux provisions
47 | Dotations aux amortissements et provisions, charges ordinaires (hors financières)
48 | Dotations aux résorptions des charges reportées
49 | Dotations aux provisions pour risques et charges d'exploitation
50 | Dotations aux provisions pour dépréciation des immobilisations incorporelles et corporelles
51± | Dotations aux provisions pour dépréciation des actifs courants
52 | Dotations liées à une modification comptable ou à une activité abandonnée
53 = 54..60 | Autres charges d'exploitation
54 | Achats d'études et de prestations de services (sous-traitance de production comprise)
55 | Achats de matériel, équipements et travaux
56 | Achats non stockés non rattachés
57 | Services extérieurs
58 | Autres services extérieurs
59 | Charges diverses ordinaires
60 | Impôts, taxes et versements assimilés
61± = 1 -20 | Résultat d'exploitation
62± = 63 64 | Charges financières nettes
63± | Charges financières
64± | Dotations aux amortissements et provisions, charges financières
65 = 66..68 | Produits des placements
66 | Produits financiers
67 | Reprises sur provisions financières
68 | Transferts de charges financières
69± = 70 71 | Autres gains ordinaires
70± | Produits nets sur cessions d'immobilisations
71± | Autres gains sur éléments non récurrents ou exceptionnels
72 = 73..75 | Autres pertes ordinaires
73 | Charges nettes sur cessions d'immobilisations
74 | Autres pertes sur éléments non récurrents ou exceptionnels
75 | Réductions de valeur
76± = 61 -62 65 69 -72 | Résultat des activités ordinaires avant impôt
77 = 78 79 | Impôt sur les bénéfices
78 | Impôt sur les bénéfices des activités ordinaires
79 | Autres impôts sur les bénéfices (régimes particuliers)
80± = 76 -77 | Résultat des activités ordinaires après impôt
81± = 82 -83 | Éléments extraordinaires
82 | Gains extraordinaires
83 | Pertes extraordinaires
84± = 80 81 | Résultat net de l'exercice
85± = 86 -87 | Effets des modifications comptables (nets d'impôt)
86 | Effet positif des modifications comptables sur les résultats reportés
87 | Effet négatif des modifications comptables sur les résultats reportés
88± | Autres postes de l'état de résultat
89± = 84 85 88 | Résultat après modifications comptables
`);

// ---------- F6004, l'état des flux de trésorerie (modèle autorisé) ----------
export const FLUX = lire(`
1± = 2..10 | Flux de trésorerie de l'exploitation
2± | Résultat net
3± | Ajustement pour amortissements et provisions
4± | Variation des stocks
5± | Variation des créances
6± | Variation des autres actifs
7± | Variation des fournisseurs et autres dettes
8± | Ajustement pour plus ou moins-values de cession
9± | Ajustement pour transferts de charges
10± | Autres ajustements
11± = 12..16 | Flux de trésorerie des activités d'investissement
12± | Décaissements pour l'acquisition d'immobilisations corporelles et incorporelles
13± | Encaissements des cessions d'immobilisations corporelles et incorporelles
14± | Décaissements pour l'acquisition d'immobilisations financières
15 | Encaissements des cessions d'immobilisations financières
16± | Autres flux d'investissement
17± = 18..22 | Flux de trésorerie des activités de financement
18 | Encaissements suite à l'émission d'actions
19± | Dividendes et autres distributions
20 | Encaissements provenant des emprunts
21± | Remboursements d'emprunts
22± | Autres flux de financement
23± | Incidence des variations des taux de change sur les liquidités
24± | Autres postes des flux de trésorerie
25± = 1 11 17 23 24 | Variation de trésorerie
26± | Trésorerie au début de l'exercice
27± = 25 26 | Trésorerie à la clôture de l'exercice
`);

// ---------- F6005, le tableau de détermination du résultat fiscal ----------
// Les totaux qui dépendent d'une condition (bénéfice ou perte, plafonds) se calculent dans moteur/liasse.ts. Seules les lignes que
// SkanFact remplit ou totalise ont un nom : les autres (un établissement à l'étranger, une introduction en bourse…) valent zéro.
const NOMMEES = lire(`
2± | Résultat net comptable après modifications comptables (avant impôt)
3 = 4..24 | Charges non déductibles
25 = 26..32 | Amortissements non déductibles
33 = 34..38 | Provisions
39 = 40..43 | Produits non comptabilisés ou insuffisamment comptabilisés
44 | Autres réintégrations
45 = 3 25 33 39 44 | Total des réintégrations
53 | Autres déductions
54 = 46..53 | Total des déductions
55± | Résultat fiscal avant déduction des provisions
56± | Résultat fiscal bénéficiaire
61± | Résultat fiscal après déduction des provisions
62± | Moins-value de la levée d'option des salariés
63± | Résultat fiscal avant déduction des déficits et des amortissements
65 | Déficits reportés déduits
67 | Amortissements différés déduits
68± = 63 64 -65 -66 -67 | Résultat fiscal après déduction des déficits et des amortissements différés
80± | Résultat fiscal avant déduction des bénéfices de l'exploitation
81 = 82..85 | Revenus accessoires
86 = 87..90 | Gains exceptionnels
91 = 81 86 | Revenus accessoires et gains exceptionnels
92 = 80 -91 | Bénéfice servant de base à la quote-part déductible
97 = 93..96 | Bénéfices de l'exploitation déduits
98± = 92 -97 | Bénéfice fiscal après déduction des bénéfices de l'exploitation
101± = 98 -99 100 | Résultat imposable
102± | Cas déficitaire : résultat fiscal
103± | Cas déficitaire : réintégration des amortissements de l'exercice
104± | Cas déficitaire : déficits reportés
105± | Cas déficitaire : déduction des amortissements de l'exercice
106± | Cas déficitaire : amortissements différés
107± = 102 103 -104 -105 -106 | Déficit reportable
108± = 101 93 | Autre résultat imposable
`);
export const FISCAL: LigneDuCadre[] = Array.from({ length: 107 }, (_, i) => NOMMEES.find((l) => l.numero === i + 2) ?? { numero: i + 2, nom: '', negatif: false, total: null });
