// Les visites guidées de l'application entreprise — le CONTENU (10.14.0).
//
// Le moteur (`visite.js`) ne sait rien de SkanFact ; ce fichier dit ce qu'on montre, où, et quel
// geste on attend. Il vit à côté des articles d'Aide (`guide.js`) pour la même raison : c'est du
// texte qu'on relit, pas du code qu'on déroule.
//
// Skander, le 24/09/2026 : « quelqu'un qui découvre l'application n'a pas envie de lire la page
// Aide, donc il faut pouvoir toujours le guider pour chaque étape afin de faire quelque chose, et
// il faut couvrir toute l'app » ; puis : « appliquer la visite guidée au début sur un exemple de
// données, et après, quand il passe à sa vraie entreprise, la visite pour le guider dans chaque
// étape — quelque chose de premium et complet qui couvre tous les boutons ».
//
// Trois familles, et l'Aide n'en remplace aucune :
//   - la DÉCOUVERTE : le grand tour sur l'exemple, en chapitres (on voit tout rempli, sans risque) ;
//   - les PAGES : chaque page lue sur l'écran, bloc par bloc, et CHAQUE bouton nommé et expliqué
//     (`expliquer`, plus bas) — une page qui gagne un bouton demain est couverte d'office, et un
//     bouton sans explication fait tomber l'instrument de couverture, jamais un client ;
//   - les GESTES : faire pour de vrai, dans sa propre entreprise, en étant guidé à chaque clic
//     (ajouter un client, faire un devis, émettre une facture, encaisser, déclarer…).
//
// Règles d'écriture, tenues par des tests :
//   - une cible se désigne par ce qu'elle EST (`#new`, `[data-combo=clientId]`), jamais par son
//     rang ni par sa couleur (« un e2e se périme », 7.3.0 — vaut aussi pour une visite) ;
//   - une étape « faire » porte `essai` : le geste que l'instrument rejoue à la place de la
//     personne, et qui prouve que la visite mène où elle dit ;
//   - le texte tutoie, dit le POURQUOI en une phrase, et ne recopie pas l'Aide.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./visite.js'));
  else root.SkanVisites = factory(root.Visite);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  // `couleur` : l'un des sept domaines de l'Aide (`th-<nom>` dans style.css). La visite prend la
  // couleur de son domaine — l'en-tête de la bulle, le projecteur, la carte dans « Me guider » — et
  // l'Aide et le guide parlent ainsi la même langue de couleurs. Un test confronte chaque nom à la
  // feuille de style : une couleur inconnue rendrait une bulle grise au milieu de bulles colorées.
  const THEMES = [
    { id: 'demarrer', titre: 'Pour commencer', sous: 'Découvrir, puis faire ses premiers gestes', aide: 'demarrer', couleur: 'commencer' },
    { id: 'ventes', titre: 'Vendre', sous: 'Devis, factures, paiements, relances', aide: 'vendre', couleur: 'vendre' },
    { id: 'fichiers', titre: 'Clients et catalogue', sous: 'Ceux à qui tu vends, et ce que tu vends', aide: 'vendre', couleur: 'vendre',
      icone: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><path d="M15 5.2a3 3 0 0 1 0 6"/><path d="M17 14.6c2 .6 3.2 2.1 3.5 4.4"/>' },
    { id: 'achats', titre: 'Acheter', sous: 'Fournisseurs, factures d\'achat, dépenses', aide: 'acheter', couleur: 'acheter',
      icone: '<path d="M3 4h2.2l2.3 11.2h10.8L20.5 8H6.4"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>' },
    { id: 'argent', titre: 'L\'argent', sous: 'Comptes, trésorerie, rapprochement', aide: 'argent', couleur: 'encaisser' },
    { id: 'personnel', titre: 'Le personnel', sous: 'Salariés, bulletins, congés, CNSS', aide: 'personnel', couleur: 'equipe' },
    { id: 'stock', titre: 'Stock et biens', sous: 'Marchandises, numéros de série, immobilisations', aide: 'stock', couleur: 'acheter' },
    { id: 'pilotage', titre: 'Piloter', sous: 'Marges, affaires, statistiques', aide: 'pilotage', couleur: 'piloter' },
    { id: 'compta', titre: 'La comptabilité et le comptable', sous: 'TVA, clôture, ton comptable', aide: 'compta', couleur: 'declarer' },
    { id: 'reglages', titre: 'Réglages et données', sous: 'Ta fiche, tes sauvegardes, ta sécurité, le travail à deux', aide: 'donnees', couleur: 'piloter',
      icone: '<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M9.2 12.2l2 2 3.6-3.8"/>' },
    // Les gestes « techniques » (10.14.0) : ceux qu'on fait rarement, donc qu'on ne sait jamais
    // refaire — installer une version, activer sa licence, retrouver un fichier, signaler un souci.
    { id: 'appli', titre: 'L\'application et tes fichiers', sous: 'Mises à jour, licence, fichiers, dépannage', aide: 'support', couleur: 'piloter',
      icone: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18"/><path d="M12 11.5v5.5"/><path d="M9.5 14.5l2.5 2.5 2.5-2.5"/>' },
    { id: 'pages', titre: 'Chaque page, bouton par bouton', sous: 'À quoi elle sert, et ce que fait chacun de ses boutons', aide: null, couleur: 'commencer' }
  ];
  // La couleur de la visite d'une PAGE : celle du domaine où vit la page (une facture est bleue
  // comme « Vendre », la paie rose comme « Ton équipe »). Un test exige une couleur par page.
  const COULEUR_PAGE = {
    dashboard: 'commencer', devis: 'vendre', factures: 'vendre', relances: 'encaisser', contrats: 'vendre', autres: 'vendre',
    clients: 'vendre', catalogue: 'vendre', caisse: 'vendre', fournisseurs: 'acheter', achats: 'acheter', stock: 'acheter', garanties: 'acheter',
    immos: 'acheter', tresorerie: 'encaisser', marges: 'piloter', stats: 'piloter', paie: 'equipe', compta: 'declarer',
    modules: 'commencer', parametres: 'piloter', aide: 'commencer', guide: 'commencer',
    doc: 'vendre', client: 'vendre', contrat: 'vendre', fournisseur: 'acheter', achat: 'acheter', arrivage: 'acheter', affaire: 'piloter',
    salarie: 'equipe', article: 'acheter', immo: 'acheter'
  };
  // Le dessin d'une famille quand celui de son domaine ne la dit pas (Clients et catalogue n'est
  // pas une facture ; les réglages ne sont pas un graphique) : un tracé SVG, ou rien.
  const iconeDe = v => { const t = v && THEMES.find(x => x.id === (v.theme || v.id)); return (t && t.icone) || ''; };
  const couleurDe = v => {
    if (!v) return '';
    if (v.couleur) return v.couleur;
    if (v.type === 'page' && COULEUR_PAGE[v.route]) return COULEUR_PAGE[v.route];
    const t = THEMES.find(x => x.id === v.theme);
    return (t && t.couleur) || '';
  };

  // ========================================================================== CE QUE CHAQUE PAGE EST
  // Le premier écran de la visite d'une page : à quoi elle sert, en deux phrases. `fiche` : la page
  // désigne UN objet — la visite s'ouvre sur celui qu'on regarde, sinon sur le premier des données.
  const PAGES = {
    dashboard: { titre: "L'accueil", resume: "Ce qui attend, et les chiffres du moment.",
      texte: "<p>C'est ici que SkanFact s'ouvre, et il répond à une question : <b>qu'est-ce qui m'attend aujourd'hui ?</b></p><p>Les chiffres du moment en haut, ce qui attend un geste de ta part juste dessous, et le chemin vers tout le reste.</p>" },
    devis: { titre: "Les devis", resume: "Tes propositions de prix, et ce que tes clients en ont dit.",
      texte: "<p>Tous tes devis, du brouillon à l'accepté. Un devis n'engage personne tant que ton client ne l'a pas accepté.</p><p>Accepté, il se <b>transforme en facture</b> sans rien ressaisir.</p>" },
    factures: { titre: "Les factures et les avoirs", resume: "Ce que tu as facturé, et ce qui reste à encaisser.",
      texte: "<p>Tes factures et tes avoirs. Le statut d'une facture — payée, partielle, en retard — <b>se déduit tout seul</b> des paiements que tu notes : tu ne le changes jamais à la main.</p><p>Une facture émise ne se modifie plus : elle se corrige par un avoir.</p>" },
    relances: { titre: "Les relances", resume: "Qui relancer aujourd'hui, et le message prêt pour chacun.",
      texte: "<p>Tes clients en retard, une ligne chacun, le plus gros montant d'abord. À chaque message son ton : un rappel poli, une relance, puis une dernière relance.</p><p>Tu notes aussi les appels et les dates promises : le client revient tout seul s'il n'a pas payé.</p>" },
    contrats: { titre: "La facturation récurrente", resume: "Les clients que tu factures chaque mois du même montant.",
      texte: "<p>Un contrat récurrent prépare la même facture chaque mois (ou trimestre, ou année) : SkanFact fabrique le brouillon à la date prévue, tu n'as qu'à l'émettre.</p>" },
    autres: { titre: "Proforma, bons et contrats", resume: "Les pièces qui entourent une vente sans être des factures.",
      texte: "<p>La proforma (un prix ferme pour un dossier), le bon de commande, le bon de livraison que ton client signe, et le contrat à signer.</p><p>Aucune n'entre dans ton chiffre d'affaires ni dans ta TVA : c'est la facture qui compte.</p>" },
    clients: { titre: "Les clients", resume: "Tes clients, et ce que chacun te doit.",
      texte: "<p>Chaque client a sa fiche : ses coordonnées, ses pièces, ce qu'il te doit, et son relevé de compte à lui envoyer.</p>" },
    catalogue: { titre: "Le catalogue", resume: "Ce que tu vends, avec son prix — et tes modèles.",
      texte: "<p>Ce que tu vends, décrit une fois pour toutes avec son prix : chaque devis le reprend d'un clic.</p><p>Deux autres onglets : les <b>modèles de documents</b> (un devis tout fait) et les <b>textes prédéfinis</b> (tes conditions, tes mentions).</p>" },
    fournisseurs: { titre: "Les fournisseurs", resume: "Ceux qui te facturent, et ce que tu leur dois.",
      texte: "<p>Chaque fournisseur a sa fiche : ses achats, ce que tu lui dois, et ses conditions de paiement.</p>" },
    achats: { titre: "Achats et dépenses", resume: "Les factures de tes fournisseurs et tes dépenses du quotidien.",
      texte: "<p>Tout ce que tu paies : factures d'achat, dépenses (carburant, fournitures), avoirs et acomptes de tes fournisseurs.</p><p>C'est d'ici que vient la <b>TVA que tu récupères</b> — un achat oublié, c'est de la TVA payée deux fois.</p>" },
    caisse: { titre: "La caisse", resume: "Vendre au comptoir : scanner, encaisser, rendre la monnaie, imprimer le ticket.",
      texte: "<p>Pour vendre au comptoir sans faire de facture : tu scannes ou tu touches les articles, tu choisis le mode de paiement, et le ticket sort.</p><p>Chaque ticket est une vente comme une autre : il entre dans ton chiffre d'affaires, ta TVA, ton stock et ta caisse. Le soir, le <b>bilan du jour</b> dit ce qui est entré, mode par mode.</p>" },
    stock: { titre: "Le stock", resume: "Ce qui dort sur l'étagère, ce qui entre, ce qui sort.",
      texte: "<p>Tes articles suivis en stock : ce qui entre par tes achats, ce qui sort par tes ventes, leur valeur, et ce qu'il faut recommander.</p><p>Acheter de la marchandise n'est pas une charge : c'est la vente qui la fait sortir.</p>" },
    garanties: { titre: "Les garanties", resume: "Le matériel vendu par numéro de série, et ses garanties.",
      texte: "<p>Le matériel que tu as vendu, numéro par numéro, et les garanties qui se terminent bientôt.</p><p>Une fin de garantie est une <b>occasion</b> : c'est le moment de proposer un contrat.</p>" },
    immos: { titre: "Les immobilisations", resume: "Ce que tu gardes plusieurs années, et son amortissement.",
      texte: "<p>Ce que tu achètes pour le garder plusieurs années (ordinateur, véhicule, mobilier) ne se déduit pas d'un coup : il <b>s'amortit</b>, année après année.</p><p>SkanFact calcule le plan, et le montant à déduire chaque année.</p>" },
    tresorerie: { titre: "La trésorerie", resume: "Ce que tu as, ce qui arrive, et le jour où ça pourrait coincer.",
      texte: "<p>Tes comptes (banque, caisse) et leur solde aujourd'hui, ce qui va entrer et sortir, et le jour où ton solde pourrait passer sous zéro.</p><p>Les paiements de tes clients et tes règlements aux fournisseurs y arrivent tout seuls.</p>" },
    marges: { titre: "Les marges", resume: "Gagnes-tu de l'argent, et où ?",
      texte: "<p>Par affaire, par client, par prestation : ce que tu vends, ce que ça te coûte, et ce qui te reste.</p><p>Et le <b>seuil de rentabilité</b> : le chiffre d'affaires qu'il te faut pour couvrir tes frais fixes.</p>" },
    stats: { titre: "Les statistiques", resume: "Ton activité, comparée à l'an dernier.",
      texte: "<p>Ton chiffre d'affaires sur une année, un trimestre ou un mois, comparé à la même période de l'an dernier ; tes meilleurs clients, tes prestations qui marchent, et ceux qui paient en retard.</p>" },
    paie: { titre: "La paie", resume: "Tes salariés, leurs bulletins, ce que tu verses et quand.",
      texte: "<p>Le mois : ce qui reste à traiter, les contrôles, puis un seul geste à la fois (établir, approuver, payer, remettre). Le pointage nourrit les bulletins ; les congés, les avances et les saisies sur salaire s'y retiennent seuls.</p><p>Un bulletin payé ne se réécrit pas : l'écart passe sur le mois suivant. La CNSS et la retenue payées sortent de ta trésorerie. Les taux sont des <b>barèmes réglables</b> : ton comptable les vérifie une fois (À VÉRIFIER\u2060).</p>" },
    compta: { titre: "La comptabilité", resume: "Ce que chaque mois te fait verser, et pour quand.",
      texte: "<p><b>Le mois</b> d'abord : un seul montant à verser, sa date, ce qui manque, et le bouton vert qui mène à l'étape suivante. Puis tes échéances, tes livres pièce par pièce, tes biens, et ton cabinet.</p><p>Tout se <b>déduit</b> de tes pièces : il n'y a rien à ressaisir ici.</p>" },
    modules: { titre: "Les modules", resume: "Tout ce que SkanFact sait faire, même ce qui est masqué : Réglages › Modules.",
      texte: "<p>Tous les modules de SkanFact, y compris ceux que tu as retirés du menu. Rien n'est jamais supprimé : un module masqué garde ses données et revient d'un clic.</p>" },
    parametres: { titre: "Les réglages", resume: "Ton entreprise, ta facture, tes clients, ton équipe, tes données.",
      texte: "<p>Tout ce qui se règle, rangé en seize pages et cinq groupes. La recherche en haut trouve un réglage par son nom (« timbre », « sauvegarde »…) et t'y amène.</p><p>Une modification ne compte qu'une fois <b>enregistrée</b> : la barre du bas te le rappelle.</p>" },
    aide: { titre: "L'aide", resume: "Comment marche SkanFact, et comment tenir sa gestion.",
      texte: "<p>Trente-deux articles rangés par domaine : facturer, encaisser, acheter, la TVA, la routine du mois. Chacun finit par le geste qui le met en pratique.</p>" },
    guide: { titre: "Me guider", resume: "Toutes les visites guidées, rangées par ce que tu veux faire.",
      texte: "<p>Toutes les visites : la découverte, chaque page bouton par bouton, et les gestes du métier faits pour de vrai, guidés clic par clic.</p>" },
    doc: { titre: "Une pièce : devis, facture, avoir…", resume: "L'éditeur : le client, les lignes, les totaux, l'aperçu.", fiche: 'doc',
      texte: "<p>L'éditeur d'une pièce. En haut, les gestes (enregistrer, envoyer, facturer) ; puis le client, les lignes, les totaux, et à droite l'<b>aperçu</b> tel que ton client le recevra.</p>" },
    client: { titre: "La fiche d'un client", resume: "Tout ce qui concerne un client, au même endroit.", fiche: 'client',
      texte: "<p>Tout ce qui concerne ce client : ses coordonnées, ses devis et factures, ce qu'il te doit, ses contrats et ses affaires.</p>" },
    contrat: { titre: "Un contrat récurrent", resume: "Ce qu'il facturera, et ce qu'il a déjà facturé.", fiche: 'contrat',
      texte: "<p>La fiche d'un contrat : la prochaine facture qu'il fabriquera, et toutes celles qu'il a déjà préparées.</p>" },
    fournisseur: { titre: "La fiche d'un fournisseur", resume: "Ses achats, et ce que tu lui dois.", fiche: 'fournisseur',
      texte: "<p>La fiche d'un fournisseur : ses factures, ce que tu lui dois encore, et ses conditions.</p>" },
    achat: { titre: "Une facture d'achat", resume: "Le fournisseur, les lignes, la TVA récupérable.", fiche: 'achat',
      texte: "<p>Une facture d'achat ou une dépense : le fournisseur, ce que tu as acheté ligne par ligne (et où ça va : charge, stock ou immobilisation), et la TVA que tu récupères. « Lire avec l'IA » remplit la pièce depuis la photo de la facture du fournisseur, même écrite à la main.</p>" },
    arrivage: { titre: "Coût de revient de l'arrivage", resume: "Ce que ta marchandise importée te coûte vraiment, et à combien la vendre.", fiche: 'arrivage',
      texte: "<p>La marchandise, la douane, le transport, le transitaire : tape ce que tu as payé, SkanFact le répartit sur chaque article selon sa valeur. À droite, <b>ce que te revient un euro acheté</b> ; en bas, tes prix de vente, avec la marge que tu choisis.</p><p>En enregistrant, chaque personne payée a sa pièce dans tes achats : rien à ressaisir pour la TVA ni pour ton comptable.</p>" },
    affaire: { titre: "Une affaire", resume: "Un chantier ou un projet, et ce qu'il te rapporte vraiment.", fiche: 'affaire',
      texte: "<p>Une affaire rassemble les ventes et les achats d'un même chantier : c'est là que tu vois ce qu'il te rapporte <b>vraiment</b>.</p>" },
    salarie: { titre: "La fiche d'un salarié", resume: "Son contrat, ses bulletins, ses congés, ses avances.", fiche: 'salarie',
      texte: "<p>La fiche d'un salarié : son contrat, ses bulletins, ses congés et son solde, ses avances, et ses documents (attestation, certificat).</p>" },
    article: { titre: "La fiche d'un article", resume: "Son stock, ses mouvements, son coût moyen.", fiche: 'article',
      texte: "<p>La fiche d'un article suivi en stock : combien il en reste, chaque entrée et chaque sortie, et son coût moyen.</p>" },
    immo: { titre: "La fiche d'un bien", resume: "Son plan d'amortissement, et sa sortie.", fiche: 'immo',
      texte: "<p>La fiche d'un bien : son plan d'amortissement année par année, sa valeur nette aujourd'hui, et sa sortie le jour où tu le vends ou le jettes.</p>" }
  };

  // ========================================================================== LES BLOCS D'UN ÉCRAN
  // Le titre et le mot d'un bloc, quand son intitulé ne suffit pas. Premier qui correspond gagne :
  // les plus précis d'abord.
  const ZONES = [
    // Cette phrase ne se lit que PENDANT une visite, et le bandeau retire alors son bouton « Visite
    // guidée » (on y est déjà) : elle ne cite que ce qui est à l'écran (10.14.1).
    { sel: '.demo-banner', titre: "Tu es dans l'exemple", texte: "Une entreprise inventée, pleine de données : essaie tout, rien de ce que tu fais ici ne compte, et tes vraies données sont à l'abri. Le bouton du bandeau (« Quitter l'exemple », ou « Créer ma vraie entreprise » si tu n'en as pas encore) te ramène chez toi quand tu veux." },
    // L'invitation « Première fois sur cette page ? » (10.14.1, S-03) s'accroche à « Guide-moi » : une
    // visite la referme en partant, mais l'instrument de couverture la voit.
    { sel: '#guide-appel', titre: "La visite de cette page", texte: "Proposée les trois premières fois que tu ouvres une page. Tu la retrouves ensuite dans « Guide-moi », avec tout ce qu'on peut faire ici." },
    // Dit tel qu'il EST : le bouton vert nommé, ou son absence (`texteDuHaut`, 10.14.1).
    { sel: '.page-head', titre: "Le haut de la page", texte: el => M.texteDuHaut(el, el.querySelector('.guide-moi') ? "« Guide-moi » liste tout ce qu'on peut faire ici : la visite de la page, chaque geste montré pas à pas, et l'article qui l'explique." : '') },
    { sel: '#bal-vues', titre: "Les quatre vues de la balance", texte: "La même balance, lue de quatre façons." },
    // (maquette des Réglages, 14/12/2026) Le menu des Réglages, à gauche, porte la barre de leurs pages : chacune devient
    // un chapitre de la visite, la vue d'ensemble d'abord.
    { sel: '.rg-nav, #set-corps > section, #pf > section, .mod-grid, .mod-grid > div, #rg-tete-modele', descendre: true },
    { sel: '#set-tabs', titre: "Les pages des réglages", texte: "La vue d'ensemble, puis chaque page, rangée dans son groupe. Je vais te les ouvrir une par une ; « Passer au chapitre suivant » en saute une." },
    { sel: '.tabs', titre: "Les onglets", texte: "La page se range en onglets. Je vais te les ouvrir un par un ; « Passer au chapitre suivant » en saute un." },
    { sel: '.filters', titre: "Retrouver une ligne", texte: "La recherche lit le numéro, le nom et l'objet pendant que tu tapes ; les listes filtrent par statut et par année. « n sur N » dit combien de lignes tu gardes." },
    { sel: '.pager', titre: "Les pages de la liste", texte: "La liste se découpe en pages. Les totaux du bas portent toujours sur <b>toute</b> la sélection, pas seulement sur la page affichée." },
    { sel: '.vide-utile', titre: "Une liste encore vide", texte: "Elle dit à quoi elle sert, et te donne le bouton qui la remplit." },
    { sel: '.premiers-pas', titre: "Tes premiers pas", texte: "L'ordre des choses pour bien démarrer. Chaque étape se coche <b>toute seule</b> quand c'est fait — rien à cocher à la main." },
    { sel: '.panel.todo', titre: "À faire", texte: "Tout ce qui attend un geste de ta part, du plus urgent au moins urgent. Chaque ligne a son bouton, qui t'emmène au bon endroit." },
    { sel: '.stats', titre: "Les chiffres", texte: "Chaque carte résume une liste : un clic l'ouvre." },
    { sel: '.help-search', titre: "Chercher", texte: "Tape un mot ou une question : la recherche lit le contenu, pas seulement les titres." },
    { sel: '.scroll-x, table', titre: "La liste", texte: "Une ligne s'ouvre d'un clic. Les en-têtes marqués ⇅ trient la colonne ; « Actions » au bout de la ligne rassemble les autres gestes, chacun avec sa phrase." },
    { sel: '.banner', titre: "À savoir", texte: "" }
  ];

  // ========================================================================== LES ONGLETS
  const ONGLETS = {
    'compta:mois': "Le mois à traiter : ce qu'il te fait verser et d'où ça vient, ce qui manque, puis déclarer et clôturer. Le bouton vert est toujours l'étape qui suit.",
    'compta:ventes': "Ce que tu as facturé et ce que tu as encaissé : le journal, son total, la TVA taux par taux. C'est lui que ton comptable lit en premier.",
    'compta:achats': "Ce que tu as acheté et ce que tu as réglé : chaque facture fournisseur, la TVA que tu récupères, et ce qu'il te reste à payer.",
    'compta:tva': "La TVA à payer du mois : la TVA collectée sur tes ventes, moins celle que tu récupères sur tes achats, moins le crédit reporté. Le chiffre que tu recopies sur ta déclaration.",
    'compta:resultat': "Ce que tu as gagné sur la période : tes ventes, moins tout ce qu'elles t'ont coûté, une ligne par morceau.",
    'compta:ecritures': "Les écritures comptables tirées de tes pièces, prêtes pour le logiciel de ton comptable. Tu peux aussi y saisir une opération diverse.",
    'compta:grandlivre': "Le grand livre : chaque compte, ses mouvements un par un, et son solde qui avance.",
    'compta:balance': "La balance : un compte par ligne, avec son solde. Le premier contrôle d'un comptable : tout tombe juste.",
    'compta:etats': "Le bilan et le résultat, déduits de la balance.",
    'compta:calendrier': "Ce qui est en retard, ce qui arrive et ce qui est fait : une ligne par déclaration. Tu la prépares d'ici, et tu la notes déposée quand c'est fait.",
    'compta:clotures': "Clôturer un mois le fige : plus aucune pièce datée de ce mois ne se modifie. C'est ce qui rend tes déclarations définitives.",
    'compta:cabinet': "Ton comptable sur SkanFact Cabinet : il lit tes livres au fil de tes pièces, sans rien à lui envoyer. Et les questions qu'il te pose.",
    'paie:bulletins': "Le mois : ce qui reste à traiter, les contrôles des bulletins, puis le geste suivant (établir, approuver, payer, remettre). Un bulletin payé ne se réécrit pas : il se régularise sur le mois suivant.",
    'paie:pointage': "Le pointage du mois : la présence de chacun, jour par jour. Les absences et les heures supplémentaires passent toutes seules sur les bulletins.",
    'paie:pt-semaine': "La semaine : qui travaille quand. Tu poses les horaires de chacun ; sans rien noter, ils comptent. Tu ne touches un jour que s'il s'est passé autrement.",
    'paie:pt-salarie': "Le pointage d'un salarié sur tout le mois, case par case.",
    'paie:pt-horaires': "Les horaires de l'entreprise : les jours travaillés et la durée d'une journée, qui servent au pointage et aux heures supplémentaires.",
    'paie:annee': "L'année : ce que la paie a coûté mois par mois, et où elle est allée (par poste).",
    'paie:salaries': "Tes salariés : leur contrat, leur salaire, leur numéro CNSS.",
    'paie:conges': "Les congés et absences : ce qu'ils retirent du salaire, et le solde de chacun.",
    'paie:avances': "Les avances et les prêts, et ce qui reste à retenir sur les prochains bulletins. Une saisie sur salaire se note sur la fiche du salarié.",
    'paie:declarations': "Ce que tu verses et quand : la retenue du mois, la CNSS du trimestre, la déclaration de l'année. Payée, chacune sort de ta trésorerie.",
    'paie:registre': "Le registre du personnel : tous ceux qui ont travaillé pour toi, entrées et sorties.",
    'paie:baremes': "Les taux : CNSS, IRPP, frais professionnels. Ils ne sont écrits nulle part en dur — ton comptable les vérifie une fois.",
    'caisse:vendre': "Le comptoir : les articles à gauche, le ticket en cours à droite, et « Encaisser ».",
    'caisse:tickets': "Les tickets d'un jour, et son bilan : ce qui est entré en espèces, par carte, par chèque, et ce qui a été rendu. Un caissier lit les totaux une fois son tiroir compté.",
    'stock:etat': "L'état du stock : chaque article suivi, sa quantité, son coût moyen et sa valeur.",
    'stock:mouvements': "Chaque entrée (achat) et chaque sortie (vente, casse, inventaire), dans l'ordre.",
    'stock:series': "Le matériel suivi numéro par numéro : en stock, chez quel client, sous garantie jusqu'à quand.",
    'stock:inventaire': "Tu comptes ce qu'il y a vraiment sur l'étagère ; SkanFact enregistre les écarts.",
    'stock:alertes': "Les articles à recommander, et les stocks négatifs (une pièce d'achat oubliée, presque toujours).",
    'tresorerie:position': "Où tu en es : le solde de chaque compte aujourd'hui.",
    'tresorerie:prevision': "Ce qui arrive : les factures à encaisser et à payer, jour par jour, et le jour où ton solde pourrait passer sous zéro.",
    'tresorerie:mouvements': "Les mouvements qui ne viennent pas d'une facture : frais bancaires, apports, impôts, retraits.",
    'tresorerie:rapprochement': "Tu compares ton relevé bancaire à SkanFact, ligne par ligne, et tu pointes ce qui correspond.",
    'marges:affaires': "Tes affaires (chantiers, projets) : ce qu'elles rapportent, achats déduits.",
    'marges:analyse': "Où est la marge : par client ou par prestation, ce qui rapporte et ce qui coûte.",
    'marges:contrats': "La rentabilité de tes contrats récurrents.",
    'marges:seuil': "Le seuil de rentabilité : combien il faut vendre pour couvrir tes frais fixes.",
    'autres:proforma': "Les proformas : un prix ferme pour un dossier (banque, administration).",
    'autres:commande': "Les bons de commande : ce que ton client a commandé.",
    'autres:livraison': "Les bons de livraison : ce que tu as livré, signé par ton client.",
    'autres:contrat': "Les contrats à signer : objet, durée, reconduction, préavis.",
    'catalogue:presta': "Ce que tu vends : l'image, le prix, la marge et le stock de chaque article.",
    'catalogue:modeles': "Tes modèles de documents : un devis tout fait, à reprendre en un clic.",
    'catalogue:textes': "Tes textes prédéfinis : conditions, mentions, à insérer dans une pièce.",
    'parametres:entreprise': "Ta fiche : raison sociale, matricule, adresse, régime fiscal, banque. Tout ce qui s'imprime en haut de tes documents.",
    'parametres:modele': "Ta facture à ton image : modèle, logo, couleur, police, colonnes, cachet et textes, en regardant l'aperçu.",
    'parametres:regles': "Tes règles de facturation : timbre, délai de paiement, validité des devis, retenue, numérotation.",
    'parametres:efacture': "La facture électronique : ton obligation, le signataire et l'envoi à El Fatoora.",
    'parametres:caisse': "La caisse : le ticket, son timbre, son pied, l'imprimante de ce poste.",
    'parametres:emails': "Les mails que SkanFact prépare : devis, facture, relances. Tu en changes le texte.",
    'parametres:paiement': "Le paiement en ligne : tes clients règlent depuis le lien de leur facture.",
    'parametres:comptable': "Ton comptable : son cabinet sur SkanFact, ou son adresse pour lui envoyer tes écritures.",
    'parametres:compte': "Ton compte : ton nom, ton mot de passe, tes appareils.",
    'parametres:equipe': "Ton équipe : qui entre, et ce que chacun peut faire.",
    'parametres:abonnement': "Ton abonnement : ton offre, tes modules, tes factures SkanFact.",
    'parametres:sauvegardes': "Tes sauvegardes et l'export complet de tes données.",
    'parametres:confidentialite': "Ce que tu confies : la lecture des factures d'achat, l'accès du support.",
    'parametres:modules': "Les modules : ce qui s'affiche dans ton menu. Rien n'est supprimé quand tu en retires un.",
    'parametres:affichage': "L'affichage : thème clair ou sombre, densité des listes.",
    'parametres:aide': "L'aide : signaler un problème, proposer une idée, l'exemple, la version.",
    'compta:generale': "La balance générale : tous les comptes.",
    'compta:clients': "L'auxiliaire clients : ce que chaque client te doit.",
    'compta:fournisseurs': "L'auxiliaire fournisseurs : ce que tu dois à chacun.",
    'compta:lettrage': "Le lettrage : quelle facture est réglée par quel paiement, et ce qui reste ouvert."
  };

  // ========================================================================== CE QUE FAIT CHAQUE BOUTON
  // Une entrée par bouton (ou par famille de boutons). Clés : `id` (le plus sûr), `sel` (un sélecteur
  // CSS : les lignes, les attributs data-), `lib` (le libellé, en dernier recours), `route` (la page
  // où l'entrée vaut : « #new » ne veut pas dire la même chose partout). `nom` remplace le libellé
  // affiché quand il ne dit rien (« ✕ », « ↑ »). Le texte dit ce que fait le bouton ET quand s'en
  // servir.
  const B = [];
  // Une clé « #x » seule est un identifiant ; tout le reste (« #a, #b », « .classe », « [data-…] »)
  // est un sélecteur — un identifiant « gl-plan, #bal-plan » ne correspondrait jamais à rien.
  const b = (cle, texte, o) => { B.push(Object.assign(/^#[\w-]+$/.test(cle) ? { id: cle.slice(1) } : { sel: cle }, { texte }, o || {})); };

  // ---------- partout ----------
  b('#b-scanner', "Lit un code-barres avec l'appareil photo, et montre l'article : son prix, son stock, et quoi en faire.", { nom: 'Scanner' });
  b('#back', "Revient à la page d'où tu viens — elle est nommée sur le bouton.", { nom: 'Retour' });
  b('#guide-moi', "Liste tout ce qu'on peut faire sur cette page : sa visite, chaque geste montré pas à pas sur ton vrai écran, et l'article qui l'explique. Il est au même endroit sur chaque page.", { nom: 'Guide-moi' });
  b('#reset-f', "Efface la recherche et tous les filtres : toute la liste revient.");
  b('[data-pg="prev"], [data-pg="next"]', "Passe à la page précédente ou suivante de la liste.", { nom: 'Page précédente / suivante', cle: 'pager' });
  b('[data-pg="size"]', "Combien de lignes tu vois à la fois. Les totaux, eux, portent toujours sur toute la sélection.", { nom: 'Lignes par page' });
  b('[data-sort]', "Un clic trie la liste par cette colonne ; un second clic inverse l'ordre.", { nom: 'Les en-têtes ⇅', cle: 'tri' });
  // Le menu de l'EN-TÊTE d'une fiche client n'est pas celui d'une ligne (le jumeau du Cabinet, 10.14.1).
  b('[data-rowmenu^="CL:"]', 'Les gestes plus rares de ce client : modifier sa fiche, lui écrire, et son relevé de compte — ce qu\'il doit encore, ou ce qui est en sa faveur.', { nom: 'Actions', cle: 'rowmenu-fiche' });
  b('[data-rowmenu]', null, { rowmenu: true, nom: 'Actions', cle: 'rowmenu' });
  b('#ga-go', "Lance la visite de cette page : à quoi elle sert, puis chaque bloc et chaque bouton, en une ou deux minutes.");
  b('#ga-non', "Ne plus proposer la visite de cette page. Elle reste dans « Guide-moi », en haut de la page.");
  b('#demo-visite', "Le grand tour de SkanFact sur cet exemple, en chapitres : tu vois chaque page remplie, sans rien risquer.");
  b('#demo-out', "Ouvre ta vraie entreprise, ou la page qui la crée si tu n'en as pas encore. L'exemple reste à part, dans ton entreprise d'essai : tu y reviens par le nom de l'entreprise, en haut du menu, qui liste tes entreprises.");
  b('#todo-toggle', "Replie ou déplie la liste « À faire ».", { nom: 'À faire' });
  b('#todo-more', "Montre le reste de la liste « À faire ».");
  b('[data-todo]', "Le geste qui règle cette ligne : il t'emmène au bon endroit, déjà filtré.", { nom: 'Le bouton de chaque ligne', cle: 'todo' });
  b('[data-pas]', "Le geste de cette étape : il t'emmène au bon endroit.", { nom: 'Le bouton de chaque étape', cle: 'pas' });
  b('[data-stat]', "Ouvre la liste que ce chiffre résume.", { nom: 'Une carte', cle: 'stat' });
  b('[data-cstat]', "Ouvre la liste que ce chiffre résume.", { nom: 'Une carte', cle: 'stat' });

  // ---------- l'accueil ----------
  b('#new-devis', "Ouvre un devis vierge : choisis le client, ajoute tes lignes, le reste se calcule.");
  b('#new-facture', "Ouvre une facture vierge, en brouillon : elle reçoit son numéro quand tu l'émets.");
  b('#start-devis', "Ton premier devis, pas à pas.");
  b('#start-demo', "Charge une entreprise d'exemple de cinq ans, pour voir chaque page remplie. Tes données sont mises de côté et reviennent d'un clic.");
  b('#go-expired', "Ouvre les devis dont la validité est dépassée : relance le client, ou marque-les refusés.");

  // ---------- listes de pièces ----------
  b('#new', "Ouvre un devis vierge.", { route: 'devis' });
  b('#new', "Ouvre une facture vierge, en brouillon.", { route: 'factures' });
  b('#new', "Ouvre la fiche d'un nouveau client : son nom, son matricule, son adresse, son mail.", { route: 'clients' });
  b('#new', "Décris une prestation ou un article avec son prix : tes devis le reprendront d'un clic.", { route: 'catalogue' });
  b('#new', "Un nouveau contrat : le client, les lignes, la fréquence, et le jour de facturation.", { route: 'contrats' });
  b('#new', "Ouvre la fiche d'un nouveau fournisseur.", { route: 'fournisseurs' });
  b('#new', "Saisis une facture fournisseur : ses lignes et sa TVA.", { route: 'achats' });
  b('#new', "Une nouvelle pièce de cet onglet (proforma, bon, contrat). Tu peux aussi la tirer d'un devis : « Transformer » dans le devis.", { route: 'autres' });
  b('#new-avoir', "Un avoir corrige une facture émise (remise, retour, erreur) : on ne supprime jamais une facture, on l'annule par un avoir.");
  b('#kind', "Ne garder qu'une sorte de pièce (factures, avoirs, dépenses…).", { nom: 'Sorte de pièce' });
  b('#st', "Ne garder que les pièces d'un statut.", { nom: 'Statut' });
  b('#yr', "Ne garder qu'une année.", { nom: 'Année' });
  b('#q', "Tape un mot : un numéro, un nom, un objet. La liste se réduit pendant que tu tapes.", { nom: 'Recherche' });
  b('#rel-q', "Cherche dans les relances : client, numéro, objet. Chaque onglet compte ce qu'il a trouvé.", { nom: 'Recherche' });
  // La page des Relances (1.390.469) : ses onglets, ses canaux, ce qui manque à une fiche.
  b('[data-onglet=jour]', "Tes clients à relancer aujourd'hui, le plus gros montant d'abord.", { route: 'relances', nom: "Aujourd'hui" });
  b('[data-onglet=attente]', "Ceux qui ont promis une date, ou à qui tu viens d'écrire : ils reviennent tout seuls le jour dit.", { route: 'relances', nom: 'En attente' });
  b('[data-onglet=litiges]', "Les factures que le client conteste : elles restent dues, et ne se relancent plus.", { route: 'relances', nom: 'Contestées' });
  b('[data-onglet=bientot]', "Les factures qui arrivent à échéance dans les sept jours.", { route: 'relances', nom: 'Bientôt échues' });
  b('[data-onglet=devis]', "Tes devis envoyés il y a plus de dix jours, et toujours sans réponse.", { route: 'relances', nom: 'Devis sans réponse' });
  b('#rl-tous', "Ouvre les messages l'un après l'autre : tu envoies le premier, le suivant arrive. Rien ne part sans toi.");
  b('#rl-passer', "Passe au client suivant, sans rien écrire à celui-ci.");
  b('[data-rel-client][data-par=appel]', "Montre son numéro, et garde ce qu'il répond : une date promise, un jour où le rappeler, un désaccord.", { nom: 'Appeler', cle: 'rel-appel' });
  b('[data-rel-client]', "Prépare son message : toutes ses factures en retard d'un coup, au bon ton. Tu relis, tu envoies.", { cle: 'rel-client' });
  b('[data-completer]', "Ajoute ce qui manque à sa fiche pour lui écrire par là.", { nom: 'Compléter sa fiche', cle: 'rel-completer' });
  b('[data-plier]', "Montre ses factures une par une : l'échéance, ce qu'il en reste, et ce qui lui a été dit.", { nom: 'Ses factures', cle: 'rel-plier' });
  b('[data-noter-payee]', "Le virement est déjà au livre de ton cabinet : note la facture payée, sans la réclamer.", { nom: 'La noter payée', cle: 'rel-payee' });
  b('#f', "Ne garder que ceux qui ont un impayé, ou aucun document.", { nom: 'Filtre' });
  b('#cat', "Ne garder qu'une catégorie de dépense.", { nom: 'Catégorie' });
  b('[data-payx]', "Note le règlement de cette facture fournisseur.", { nom: 'Régler' });

  // ---------- l'éditeur de pièce ----------
  b('#save', "Garde la pièce. Un devis reçoit son numéro ; une facture reste un brouillon sans numéro tant que tu ne l'as pas émise.", { route: 'doc' });
  b('#issue', "Donne à la pièce son numéro définitif et la verrouille. Un récapitulatif s'affiche d'abord : à qui, quand, combien.");
  b('#email', "Prépare le message dans ta messagerie, avec le lien de la pièce : tu relis, et tu envoies.");
  b('#wa', "Ouvre WhatsApp sur la conversation du client, le message déjà écrit ; le PDF s'affiche dans son dossier, à glisser.");
  // La question du premier envoi, sur Mac (10.14.0).
  b('#pdf', "Enregistre le document en PDF sur ton ordinateur.");
  b('#pv-toggle', "Montre ou cache l'aperçu, à droite.");
  b('#ed-grand', "Ouvre la pièce en grand, telle que ton client la recevra ; un clic sur la petite image de droite fait de même.");
  b('#pv-hide', "Ouvre le document en grand, pour le relire comme ton client le recevra.");
  b('#pay', "Note un règlement de ton client (virement, chèque, espèces) : le statut de la facture suit tout seul.", { route: 'doc' });
  b('#pay2', "Note un règlement de ton client.", { route: 'doc' });
  b('#rembourser', "Rend au client ce qu'il a payé en trop : l'argent sort de ton compte, et la facture redevient simplement réglée.", { route: 'doc' });
  b('#convert', "Transforme ce devis en facture, en brouillon : client, lignes et prix repris tels quels.");
  b('#deposit', "Facture une partie du devis avant de commencer (un pourcentage ou un montant) ; le solde viendra plus tard, sans rien ressaisir.");
  b('#settle2', "Facture ce qui reste du devis, acomptes déduits.");
  b('#bill-btn', "Les autres façons de facturer ce devis : un acompte, ou le solde.");
  b('#voir-acompte', "Ouvre la facture d'acompte déjà préparée pour ce devis.");
  b('#voir-facture', "Ouvre la facture déjà tirée de ce devis.");
  b('#conv-btn', "Tire de cette pièce une autre pièce — proforma, bon de commande, bon de livraison, contrat — sans rien ressaisir.");
  b('[data-conv]', "Crée la pièce nommée, à partir de celle-ci.", { nom: 'Une pièce à tirer', cle: 'conv' });
  b('#more-btn', "Les gestes plus rares : dupliquer, garder comme modèle, rendre récurrent, créer un avoir, supprimer.", { route: 'doc' });
  b('#dup', "Crée une copie de cette pièce, en brouillon.", { route: 'doc' });
  b('#as-template', "Garde ces lignes comme modèle, pour les reprendre dans un prochain devis.");
  b('#serials', "Note les numéros de série qui partent avec cette pièce : la garantie court à partir d'ici.");
  b('#make-recurring', "Fait de cette facture un contrat : SkanFact préparera la même chaque mois (ou trimestre).");
  b('#credit', "Corrige cette facture émise par un avoir, total ou partiel.");
  b('#teif', "Fabrique le fichier électronique TEIF de cette pièce, à signer puis déposer sur El Fatoora.");
  b('#teif-lire', "Lit la facture électronique (.xml) d'un fournisseur : les lignes, la TVA et le timbre se remplissent, à relire avant d'enregistrer.");
  b('#lock-credit', "Une facture émise ne se modifie pas : elle se corrige par un avoir. Ce bouton le prépare.");
  b('#clos-dup', "Cette pièce est dans un mois clôturé : elle ne bouge plus. Ce bouton en fait une copie datée d'aujourd'hui, que tu peux modifier.");
  b('#clos-go', "Ouvre les clôtures : c'est là qu'un mois clôturé se rouvre, avec un motif que lira ton comptable.");
  b('#buy-clos-avoir', "Cet achat est dans un mois clôturé : il ne bouge plus. Ce bouton saisit un avoir du fournisseur sur lui, daté d'aujourd'hui — c'est ainsi qu'un achat se corrige sans toucher au passé.");
  b('#buy-clos-go', "Ouvre les clôtures : c'est là qu'un mois clôturé se rouvre, avec un motif que lira ton comptable.");
  b('#del', "Supprime la pièce (seulement si elle n'est pas émise). SkanFact dit d'abord ce qui y est rattaché.", { route: 'doc' });
  b('#add-line', "Ajoute une ligne à remplir à la main.", { route: 'doc' });
  b('#ed-tel-scan', "Ajoute des articles avec l'appareil photo : chaque code-barres lu en ajoute un.");
  b('#add-att', "Attache un fichier à la pièce (bon signé, photo). Il part avec ta copie de sécurité.", { route: 'doc' });
  b('#reset-clauses', "Remet les clauses du contrat telles que SkanFact les propose.");
  b('#notes', "Tes conditions particulières et mentions : elles s'impriment en bas du document.", { nom: 'Notes' });
  b('[data-desc]', "Ajoute sous la désignation une phrase plus longue (ce qui est inclus, les délais).", { nom: '+ description', cle: 'desc' });
  b('[data-up], [data-down]', "Monte ou descend la ligne dans le document.", { nom: '↑ ↓', cle: 'updown' });
  b('[data-dup]', "Duplique la ligne juste en dessous.", { nom: '⧉', cle: 'dupligne' });
  b('[data-rm]', "Retire la ligne.", { nom: '✕', cle: 'rmligne' });
  b('[data-k="label"]', "Ce que tu vends, en quelques mots. SkanFact te propose ce qui ressemble dans ton catalogue.", { nom: 'Désignation', cle: 'k:label' });
  b('[data-k="qty"]', "La quantité (des heures, des pièces, un forfait).", { nom: 'Quantité', cle: 'k:qty' });
  b('[data-k="unit"]', "L'unité : heure, jour, pièce, forfait… « Autre… » en ajoute une.", { nom: 'Unité', cle: 'k:unit' });
  b('[data-k="unitPrice"]', "Le prix d'une unité, hors taxe. Le total se calcule.", { nom: 'Prix unitaire HT', cle: 'k:unitPrice' });
  b('[data-k="vatRate"]', "Le taux de TVA de la ligne.", { nom: 'TVA', cle: 'k:vatRate' });
  b('[data-k="description"]', "La phrase plus longue sous la désignation.", { nom: 'Description', cle: 'k:description' });
  b('[data-k="destination"]', "Où va cette dépense : une charge du mois, du stock (marchandise à revendre), ou une immobilisation (un bien gardé plusieurs années).", { nom: 'Destination', cle: 'k:destination' });
  b('[data-k="deductible"]', "Décoche si la TVA de cette ligne n'est pas récupérable (un véhicule de tourisme, par exemple).", { nom: 'TVA déductible', cle: 'k:deductible' });
  b('[name="confidentialite"], [name="duree"], [name="objet"], [name="paiement"], [name="preavis"], [name="reconduction"], [name="litiges"]',
    "Une clause du contrat. SkanFact en propose un texte ; tu l'adaptes, et « Revenir aux textes proposés » le remet.", { nom: 'Les clauses', cle: 'clauses' });
  b('[name="creditReason"]', "Pourquoi cet avoir (erreur, remise, retour) : la phrase s'imprime sur l'avoir.", { nom: 'Motif de l\'avoir' });

  // ---------- clients et fournisseurs ----------
  b('#new-fac', "Crée une facture pour ce client, déjà rempli.");
  b('#new-dev', "Crée un devis pour ce client, déjà rempli.");
  b('#cl-notes', "Ce qu'il faut se rappeler sur ce client (habitudes de paiement, interlocuteur). Enregistré tout seul, jamais imprimé.", { nom: 'Notes internes' });
  b('#asuivre-ok', "Ouvre la fiche du client.");
  b('#buy', "Saisis un achat chez ce fournisseur, déjà rempli.");
  b('#edit', "Modifie la fiche du fournisseur.", { route: 'fournisseur' });
  b('#sup-notes', "Ce qu'il faut savoir sur ce fournisseur (délais, interlocuteur). Jamais imprimé.", { nom: 'Notes internes' });

  // ---------- catalogue ----------
  b('#ca .segment [data-f]', "Montre seulement ces articles. Un nombre dit combien il y en a ; « Tous » les remet.", { nom: 'Montrer' });
  b('#cat-familles-l [data-fam]', "Montre une seule famille. Ce sont celles des onglets de la caisse ; « Toutes les familles » les remet.", { nom: 'Une famille' });
  b('[data-reprendre]', "Ouvre un brouillon rempli avec ce modèle : ses lignes, ses notes, sa remise. Tu l'ajustes avant de l'envoyer.", { nom: 'Reprendre ce modèle' });
  b('#new-snip', "Un texte prédéfini (conditions, mentions) à insérer dans tes pièces.");
  b('[data-x]', "Retire cette ligne du modèle.", { nom: '✕' });

  // ---------- contrats récurrents ----------
  b('#gen-due', "Prépare d'un coup les brouillons des contrats arrivés à échéance.");
  b('#c-client', "Ouvre la fiche du client de ce contrat.");
  b('#c-edit', "Modifie le contrat : client, lignes, fréquence.");
  b('#c-toggle', "Suspend le contrat (plus aucune facture) ou le reprend.");
  b('#c-gen', "Prépare tout de suite la prochaine facture, sans attendre la date.");
  b('#c-gen2', "Prépare le brouillon de la prochaine facture.");

  // ---------- achats ----------
  b('#new-dep', "Saisis une dépense du quotidien (carburant, fournitures) — plus courte qu'une facture d'achat.");
  b('#attach-top', "Joins la photo ou le PDF de la facture, avant même de la saisir : tu recopies en la regardant.");
  b('#save', "Garde la facture d'achat. Tant qu'elle n'est pas enregistrée, elle ne compte nulle part.", { route: 'achat' });
  b('#pay', "Note ton règlement au fournisseur : ce que tu lui dois se met à jour.", { route: 'achat' });
  b('#pay2', "Note ton règlement au fournisseur.", { route: 'achat' });
  b('#recu', "Ce fournisseur te doit de l'argent — un avoir pas encore déduit, ou une facture payée en trop. Note ici le remboursement qu'il t'a fait : l'argent entre dans ta trésorerie.", { route: 'achat' });
  b('#recu2', "Note le remboursement reçu de ce fournisseur.", { route: 'achat' });
  b('#add-line', "Ajoute une ligne d'achat.", { route: 'achat' });
  ['#b-scanner-achat', '#cf-scanner'].forEach(x => b(x, "Ajoute des articles avec l'appareil photo : chaque code-barres lu en ajoute un."));
  b('#cf-importer', "La liste de prix de ton fournisseur, en Excel : ses lignes deviennent celles de ta commande. Tu vois d'abord ce qui entre.");
  b('#cf-estimer-b', "Avant de commander : le transport, la douane et le transitaire comptés, ce que chaque article te reviendra, et à quel prix le vendre. Rien ne s'écrit.");
  b('#cf-estimer [data-reprendre]', "Remet le chiffre de ton dernier arrivage payé dans cette monnaie.", { nom: 'Reprendre ce chiffre', cle: 'cf:reprendre' });
  b('#cf-estimer [data-cours]', "Mène à la case du cours : combien de dinars pour un dollar ou un euro.", { nom: 'Le saisir', cle: 'cf:cours' });
  b('#cf-estimer [data-tout]', "Montre les articles suivants de la commande.", { nom: 'Montrer les autres', cle: 'cf:tout' });
  b('#rec-scanner', "Compte ce qui est arrivé avec l'appareil photo : chaque code-barres lu ajoute un à sa ligne.");
  b('#add-att', "Joins le justificatif (photo, PDF).", { route: 'achat' });
  b('#more-btn', "Les gestes plus rares : dupliquer, supprimer.", { route: 'achat' });
  b('#dup', "Crée une copie de cet achat.", { route: 'achat' });
  b('#del', "Supprime cet achat (après confirmation).", { route: 'achat' });
  b('#ac-arrivage', "Ouvre l'écran où se tapent la douane, le transport et le transitaire : SkanFact en tire le coût de chaque article et tes prix de vente.", { route: 'achat', nom: 'Coût de revient de l\'arrivage' });
  b('#save', "Écrit une facture d'achat par personne payée et la rattache à la marchandise. Rien ne change dans tes prix de vente.", { route: 'arrivage' });
  b('#arr [data-combo=autreFacture] .combo-btn', "Ton conteneur porte plusieurs factures ? Choisis l'autre : elles partagent les mêmes frais, chacune dans sa monnaie.", { nom: 'Une autre facture', cle: 'arr:autre' });
  b('#arr [data-sortir]', "Sort cette facture de l'arrivage : les frais communs restent aux autres.", { nom: 'Sortir de l\'arrivage', cle: 'arr:sortir' });
  b('#arr .arr-qui .combo-btn', "La personne ou l'entreprise que tu as payée pour ce frais. Elle a sa pièce dans tes achats ; deux frais à la même personne font une seule pièce.", { nom: 'À qui', cle: 'arr:qui' });
  b('#arr [data-ht]', "Ce que tu as payé, hors taxe, en dinars. Une case vide ne compte pas.", { nom: 'Montant HT', cle: 'arr:ht' });
  b('#arr-autre', "Ajoute un frais qui n'est pas dans la liste : tu lui donnes un nom, et la personne payée.");
  b('#arr-tout', "Montre les articles suivants de la facture.");
  b('#arr-appliquer', "Pose ces prix de vente dans ton catalogue, d'un seul coup. « Annuler » les remet comme avant.");
  b('[data-arrondi]', "Le prix que voit ton client s'arrondit au chiffre choisi, toujours vers le haut.", { nom: 'Arrondir le prix', cle: 'arr-arrondi' });
  b('#b-notes', "Ce qu'il faut se rappeler sur cet achat. Jamais imprimé.", { nom: 'Notes' });

  // ---------- marges et affaires ----------
  b('#new-proj', "Une affaire rassemble les ventes et les achats d'un même chantier : c'est là que tu vois ce qu'il rapporte vraiment.");
  b('#mg-dim', "Lire la marge par client, ou par prestation.", { nom: 'Par' });
  b('#mg-year', "L'année analysée.", { nom: 'Année' });
  b('[data-fix]', "Dis si cette charge est fixe (le loyer) ou variable (les achats) : c'est ce qui calcule ton seuil de rentabilité.", { nom: 'fixe / variable', cle: 'fix' });
  b('#edit-p', "Modifie l'affaire : nom, client, dates, statut.");
  b('#p-devis', "Un devis déjà rattaché à cette affaire.");
  b('#p-achat', "Un achat déjà rattaché à cette affaire.");
  b('#p-att-v', "Rattache à cette affaire des ventes déjà faites.");
  b('#p-att-a', "Rattache à cette affaire des achats déjà saisis.");

  // ---------- paie ----------
  b('#new-emp', "Déclare un nouveau salarié : son contrat, son salaire, son numéro CNSS.");
  b('#emp-first', "Déclare ton premier salarié.");
  b('#p-gen', "Établit d'un coup les bulletins qui manquent pour ce mois, à partir des fiches et des congés.");
  b('#p-mois', "Les douze mois de l'année : chacun dit où en est sa paie (payée, déclarée, à faire, en retard). Le mois choisi vaut pour toute la page : bulletins, pointage, congés, déclaration.", { nom: 'Les mois' });
  b('[data-payer]', "Note que ce salaire est versé : il sort de ta trésorerie.", { nom: 'Marquer payé' });
  b('#new-lv', "Note un congé ou une absence : il se reportera sur le bulletin du mois.");
  b('#new-av', "Note une avance sur salaire : elle se retiendra sur les prochains bulletins.");
  b('#d-quarter', "Le trimestre de la déclaration CNSS.", { nom: 'Trimestre' });
  b('#cn-csv', "Exporte la déclaration CNSS en CSV.");
  b('#cn-mail', "Envoie la déclaration à ton comptable, en pièce jointe.");
  b('#cn-file', "Note que la déclaration CNSS est déposée. C'est un pense-bête : SkanFact ne dépose rien à ta place.");
  b('#cn-mat', "Renseigne ton numéro d'employeur CNSS dans ta fiche société.");
  b('#cn-fichier', "Fabrique le fichier de télédéclaration des salaires du trimestre, au format de la CNSS : tu le déposes toi-même sur le portail au lieu d'y taper chaque salarié. Il ne sort pas tant qu'une ligne serait refusée — chaque case à corriger est nommée au-dessus.", { nom: 'Fichier CNSS' });
  b('[data-cn-sal]', "Ouvre la fiche de ce salarié, le curseur dans la case que le fichier CNSS attend (numéro d'assuré, CIN ou identité).", { nom: 'Fiche du salarié', cle: 'cn-sal' });
  b('[data-cn-regl]', "Ouvre ta fiche société sur la case que le fichier CNSS refuse : le matricule d'employeur ou le code d'exploitation.", { nom: 'Fiche société', cle: 'cn-regl' });
  b('#an-csv', "Exporte la déclaration d'employeur en CSV.");
  b('#an-file', "Note que la déclaration d'employeur est déposée (ou retire la mention).");
  b('#reg-csv', "Exporte le registre du personnel.");
  b('#add-br', "Ajoute une tranche au barème de l'IRPP.");
  b('[data-b]', "Une tranche du barème : jusqu'à quel revenu, et à quel taux.", { nom: 'Tranches', cle: 'tranche' });
  b('[data-rc]', "Le taux que CE contrat applique à la place du taux général. Vide : le taux général ; 0 : exonéré.", { nom: 'Taux du contrat', cle: 'regime-taux' });
  b('[data-rc-irpp]', "Coché : les bulletins de ce contrat ne retiennent pas d'IRPP.", { nom: 'Sans IRPP', cle: 'regime-irpp' });
  b('[data-brm]', "Retire cette tranche.", { nom: 'Retirer la tranche', cle: 'brm' });
  b('#rf-reset', "Remet les taux livrés avec SkanFact.");
  b('#rf-cancel', "Oublie les modifications de la page.");
  b('#rf-save', "Enregistre les barèmes. Les bulletins déjà établis ne changent pas : ils gardent leur calcul.");
  b('#edit-emp', "Modifie la fiche du salarié.");
  b('#new-slip', "Établit un bulletin pour ce salarié.");
  b('[data-hr]', "Établit un document pour ce salarié.", { nom: 'Établir un document' });
  b('#add-lv', "Note un congé ou une absence.");
  b('#add-av', "Note une avance sur salaire.");
  b('[data-pdf]', "Le bulletin en PDF.", { nom: 'PDF' });
  b('[data-ee]', "Modifie la fiche du salarié.", { nom: 'Modifier', cle: 'ee' });
  b('[data-file]', "Note que la déclaration est déposée.", { nom: 'Marquer déposée' });

  // ---------- caisse ----------
  b('#cs-scan', "Scanne un code-barres (la douchette tape le code puis Entrée), ou tape une référence ou un nom : l'article entre dans le ticket.", { nom: 'Scanner' });
  b('[data-art]', "Ajoute cet article au ticket ; un second clic en ajoute un de plus.", { route: 'caisse', nom: 'Un article', cle: 'cs-art' });
  b('[data-qte]', "Le nombre de cet article dans le ticket : touche-le pour le taper au pavé ; à zéro, la ligne part.", { route: 'caisse', nom: 'Quantité', cle: 'cs-qte' });
  b('[data-plus]', "Un de plus de cet article dans le ticket.", { route: 'caisse', nom: 'Un de plus' });
  b('[data-moins]', "Un de moins ; à zéro, la ligne part du ticket.", { route: 'caisse', nom: 'Un de moins' });
  b('[data-famille]', "Les articles de cette famille (le rayon donné dans le Catalogue) ; « Favoris », les plus vendus en caisse ces 60 derniers jours.", { route: 'caisse', nom: 'Famille' });
  b('#cs-libre', "Un article hors du Catalogue : son nom, son prix TTC, sa TVA ; il ne crée rien au Catalogue et ne sort rien du stock.");
  b('#cs-client-bouton', "Le client du ticket : facultatif, une vente au comptoir n'en a pas besoin.");
  b('#cs-attente', "Met la vente en attente (le client est allé chercher un article) : le ticket se vide, l'horloge la reprend.");
  b('#cs-reprendre', "Les ventes en attente : en reprendre une, ou l'abandonner.");
  b('#cs-remise-bouton', "Une remise sur tout le ticket, en %, tapée au pavé.");
  b('[data-billet]', "Ce que le client donne : le montant exact, ou une somme ronde (90 DT = 50 + 20 + 20). La monnaie à rendre se calcule.", { route: 'caisse', nom: 'Somme donnée' });
  b('#cs-valider', "Enregistre la vente : le ticket prend son numéro, le paiement entre dans ta caisse ou à la banque, le stock baisse.");
  b('#cs-revenir', "Revient au ticket pour le changer, sans rien enregistrer.");
  b('#cs-nouvelle', "Commence la vente suivante ; scanner un article la commence aussi.");
  b('[data-coupure]', "Cette coupure : touche-la, puis tape au pavé combien il y en a dans le tiroir.", { route: 'caisse', nom: 'Coupure' });
  b('#cs-z', "Ferme la caisse avec ce qui a été compté : le Z dit ce que le tiroir devait contenir et l'écart, puis il est figé.");
  b('#cs-menu-bouton', "Les gestes plus rares de la caisse : la fermer (Z), ton code, l'écran du client, quitter la caisse.");
  b('#cs-fond', "Les espèces déjà dans le tiroir quand tu ouvres : la caisse propose le solde du compte de caisse ; corrige-le si le tiroir dit autre chose.", { nom: 'Fond de caisse' });
  b('#cs-ouvrir', "Ouvre la caisse sur cet appareil, avec ce fond : elle encaisse ici, et seulement ici, jusqu'à sa fermeture.");
  b('#cs-relais', "Qui est au poste : touche-le pour passer la main au caissier suivant, avec son code de caisse.");
  b('#cs-relais-menu', "Passe la main au caissier suivant : il choisit son nom et tape son code de caisse ; la caisse reste ouverte.");
  b('#cs-mon-code', "Ton code de caisse, à 4 chiffres : avec lui, tu prends la caisse sur le poste du comptoir.");
  b('#cs-code-responsable', "Ton code de responsable : tapé sur le poste de la caisse, il accorde une remise au-delà du plafond, ou un retour.");
  b('#cs-fermer', "Le soir : compte le tiroir, puis le Z ferme la caisse.");
  b('#cs-ecran-client', "Ouvre une seconde fenêtre pour l'écran tourné vers le client : le ticket, ce qu'il paie et sa monnaie s'y affichent.");
  b('#cs-quitter', "Revient à SkanFact ; la caisse reste ouverte, et le ticket en cours attend ton retour.");
  b('#cs-revenir-vente', "Revient à la vente sans fermer la caisse ; ce qui est déjà compté est gardé.");
  b('#cs-voir-ticket', "Montre le ticket qui vient d'être encaissé : le réimprimer, l'enregistrer en PDF.");
  b('#cs-fond-corriger', "Le fond tapé de travers à l'ouverture se corrige ici, tant que la caisse est ouverte ; le Z garde l'ancien montant et le nouveau.");
  b('#cs-z-mal-tape', "Ce manque vient sans doute du fond, tapé de travers à l'ouverture : la Trésorerie et la comptabilité ne le comptent plus, le Z garde ses chiffres.");
  b('#cs-facture', "Le client veut une facture à son nom : elle reprend ce ticket, la vente ne compte qu'une fois, et seul le timbre s'encaisse.");
  b('#ticket-facture', "La facture au nom de ton client, tirée de ce ticket : la vente ne compte qu'une fois.");
  b('#cs-ticket-tirer', "Déplie le ticket pour changer ses lignes, le client ou la remise ; touche encore pour le replier.");
  b('#cs-tape', "Tu as déjà le total du tiroir : tape-le à la place du détail.");
  b('#cs-compte', "Le total des espèces comptées, fond de caisse compris.", { nom: 'Espèces comptées' });
  b('[data-touche]', "Le pavé : tape le montant ou le nombre ; ⌫ efface le dernier chiffre.", { route: 'caisse', nom: 'Pavé' });
  b('#cs-creer-caisse', "Crée le compte « Caisse » : les espèces encaissées y vont, et le tiroir se compte contre lui.");
  b('#cs-z-imprimer', "Imprime le Z : la bande garde ses chiffres.");
  b('[data-reprendre]', "Reprend cette vente : ses articles reviennent dans le ticket.", { route: 'caisse', nom: 'Reprendre' });
  b('[data-oublier]', "Abandonne cette vente en attente ; « Annuler » sur le bandeau la remet.", { route: 'caisse', nom: 'Abandonner' });
  b('[data-client]', "Met ce client sur le ticket ; « Vente au comptoir » : sans client.", { route: 'caisse', nom: 'Client' });
  b('.ct-sortie', "Revient à l'accueil de SkanFact ; la caisse reste ouverte, et le ticket en cours attend ton retour.", { route: 'caisse', nom: 'Quitter la caisse' });
  b('#cs-tabs [data-tab=vendre]', "Le comptoir : les articles à gauche, le ticket en cours à droite, et « Encaisser ».", { route: 'caisse', nom: 'Vendre' });
  b('#cs-tabs [data-tab=tickets]', "Les tickets d'un jour, et son bilan : ce qui est entré en espèces, par carte, par chèque, et ce qui a été rendu. Un caissier lit les totaux une fois son tiroir compté.", { route: 'caisse', nom: 'Tickets du jour' });
  b('[data-mode]', "Comment le client paie : les espèces vont dans ta caisse, la carte et le chèque à la banque.", { route: 'caisse', nom: 'Mode de paiement', cle: 'cs-mode' });
  b('#cs-recu', "Ce que le client te tend, en espèces : SkanFact calcule la monnaie à rendre.", { nom: 'Reçu' });
  b('#cs-encaisser', "Passe au paiement : le mode, ce que le client donne, la monnaie à rendre.");
  b('#cs-vider', "Annule le ticket en cours sans rien enregistrer ; « Annuler » sur le bandeau le remet.");
  b('#cs-print-last', "Imprime le dernier ticket encaissé.");
  b('#cs-creer', "Crée le compte « Caisse » : c'est là que tes ventes en espèces s'additionnent.");
  b('#cat-calc', "Ouvre le calculateur : ton coût, ta règle (coefficient, marge, taux de marque ou prix TTC visé) et l'arrondi donnent le prix HT, rendu à la fiche avec son coût.");
  b('#calc-prix', "Chiffre la pièce depuis les coûts : une ligne, ou toutes celles qui ont un coût d'un seul geste. Les prix changent dans l'éditeur ; « Enregistrer » les garde.");
  b('#cs-creer-banque', "Crée ton compte bancaire : c'est là qu'arrivent les paiements par carte et par chèque, jamais dans le tiroir. Le panier attend pendant ce temps.");
  b('#cs-new-art', "Ajoute un article au catalogue, avec son prix et son code-barres.");
  b('#cs-creer-art', "Crée l'article que tu viens de chercher, prêt à vendre.");
  b('#cs-bilan-print', "Imprime le bilan du jour : les tickets, le total, la TVA et ce qui est entré mode par mode.");
  b('#cs-aller-vendre', "Revient au comptoir pour vendre.");
  b('[data-tk]', "Ouvre ce ticket : le réimprimer, l'enregistrer en PDF, ou rendre un article.", { route: 'caisse', nom: 'Un ticket', cle: 'tk' });
  b('#tk-print', "Imprime ce ticket sur ton imprimante de caisse.");
  b('#tk-pdf', "Enregistre ce ticket en PDF, pour l'envoyer au client.");
  b('#tk-rendre', "Le client rapporte un article : SkanFact fait l'avoir et sort l'argent rendu.");
  b('[data-rd]', "Combien d'exemplaires de cet article le client rapporte.", { route: 'caisse', nom: 'Quantité rendue', cle: 'rd' });
  b('#cat-code', "Le code-barres de l'article (ou ta référence) : scanné, il met l'article dans le ticket ou sur la pièce, le compte à la réception, à l'inventaire et dans un transfert, et ouvre sa fiche ailleurs.", { nom: 'Code-barres' });

  // ---------- stock ----------
  b('#st-new', "Crée un article suivi en stock.");
  b('#st-pick', "Choisis dans ton catalogue une prestation à suivre en stock.");
  b('#st-plus', "Le reste de cette page : transférer, garanties, dépôts, exporter.");
  b('#st-scanner', "Lit un code-barres avec l'appareil photo, et montre l'article : son prix, son stock, et quoi en faire.");
  b('#st-adj', "Note un mouvement de stock : une casse, de la matière utilisée, un ajustement.");
  b('#adj-item', "Note un mouvement de stock pour cet article.");
  b('#edit-item', "Modifie l'article : prix, seuil d'alerte, emplacement.");
  b('#st-war', "Ouvre les garanties du matériel vendu.");
  b('#st-csv', "Exporte ce que tu regardes (l'état, les mouvements, les numéros) en CSV.");
  b('#st-only', "Ne garder que ce qui est en stock, ou à surveiller.", { nom: 'Filtre' });
  b('#st-q', "Cherche un article.", { nom: 'Recherche' });
  b('#st-year', "L'année des mouvements.", { nom: 'Année' });
  b('#se-add', "Entre une liste de numéros de série (collée depuis un tableur).");
  b('#se-q', "Cherche un numéro, un article ou un client.", { nom: 'Recherche' });
  b('#se-st', "Ne garder qu'un état (en stock, chez le client…).", { nom: 'État' });
  b('[data-ser]', "Modifie ce numéro de série.", { nom: 'Modifier', cle: 'ser' });
  b('[data-iid]', "Ce que tu as compté sur l'étagère pour cet article.", { nom: 'Compté', cle: 'compte' });
  b('#inv-apply', "Enregistre les écarts entre ce que tu as compté et ce que SkanFact attendait.");
  b('#inv-clear', "Efface le comptage en cours.");
  b('#inv-scanner', "Compte avec l'appareil photo : chaque code-barres lu ajoute un à son article.");
  b('#inv-plus', "Efface le comptage, ou en importe un depuis un tableau.");
  b('[data-achat]', "Prépare l'achat de cet article, avec la quantité qui manque.", { nom: 'Commander…' });
  b('#g-days', "Les garanties qui finissent dans combien de jours.", { nom: 'Horizon' });
  b('[data-quote]', "Prépare un devis de contrat pour ce client : une fin de garantie est une occasion.", { nom: 'Proposer un contrat' });

  // ---------- immobilisations ----------
  b('#new-imm', "Crée la fiche d'un bien (ordinateur, véhicule, mobilier) : son prix, sa date, sa durée.");
  b('#im-importer', "Reprend d'un coup le matériel que tu avais déjà, depuis un fichier Excel ou le tableau de ton comptable.", { nom: 'Importer…' });
  b('#im-csv', "Exporte le tableau des amortissements de l'année, celui que ton comptable demande à la clôture.");
  b('#im-year', "L'année regardée : ce que chaque bien valait à la fin de cette année-là, et ce qui en a été déduit.", { nom: 'Année' });
  b('#im-vues [data-vue="liste"]', "Un bien par ligne : ce qui en est déjà déduit, et ce qu'il vaut encore.");
  b('#im-vues [data-vue="tableau"]', "Le tableau des amortissements de l'année, avec toutes ses colonnes : celui que ton comptable demande à la clôture.");
  b('#im-q', "Cherche un bien par son nom, sa famille ou son fournisseur.", { nom: 'Chercher un bien' });
  b('[data-facturer]', "Prépare la facture de la vente de ce bien, avec son prix.", { nom: 'Facturer la vente du bien' });
  b('[data-mk]', "Crée la fiche du bien à partir de cette ligne d'achat : tant qu'elle attend, rien ne se déduit.", { nom: 'Créer la fiche du bien' });
  b('#edit-imm', "Modifie le bien.");
  b('#dispose', "Sors le bien du patrimoine (vendu, mis au rebut) : SkanFact calcule la plus ou moins-value.");

  // ---------- trésorerie ----------
  b('#new-acc', "Ajoute un compte : une banque, une caisse.");
  b('#first-acc', "Crée ton premier compte.");
  b('#new-move', "Note un mouvement qui ne vient pas d'une facture : frais bancaires, apport, retrait.");
  b('#exp-moves', "Exporte les mouvements en CSV.");
  b('#t-acc', "Le compte regardé.", { nom: 'Compte' });
  b('#t-acc2', "Le compte bancaire à rapprocher.", { nom: 'Compte à rapprocher' });
  b('#t-days', "Jusqu'où regarder devant toi.", { nom: 'Horizon' });
  b('#t-year', "L'année dont la trésorerie est montrée.", { nom: 'Année' });
  b('#t-vus', "Montre ou cache ce qui est déjà pointé.", { nom: 'Déjà pointés' });
  b('#stmt', "Recopie le solde de ton relevé bancaire : SkanFact te dit si ça tombe juste.", { nom: 'Solde du relevé' });
  b('[data-rec]', "Coche ce qui apparaît sur ton relevé bancaire.", { nom: 'Pointer', cle: 'rec' });
  b('[data-eacc]', "Modifie le compte.", { nom: 'Modifier', cle: 'eacc' });

  // ---------- statistiques ----------
  b('#s-kind', "La période : l'année, un trimestre, un mois.", { nom: 'Période' });
  b('#s-year', "L'année analysée.", { nom: 'Année' });
  b('#s-export', "Exporte les statistiques en CSV.");
  b('#s-goal', "Fixe un objectif de chiffre d'affaires : la page te dit où tu en es.");
  b('#s-relances', "Ouvre les relances.");

  // ---------- comptabilité ----------
  b('#cm-geste', "L'étape qui suit : préparer la déclaration la plus pressée, puis clôturer le mois.");
  b('#cm-plus', "Les autres gestes du mois : ses pièces en un seul fichier, les dates limites, la comptabilité complète.", { nom: 'Autres gestes' });
  b('[data-cm-mois]', "Ouvre ce mois, ou toute l'année mois par mois. Son état se lit dessous : en retard, à déclarer, déclaré, clos.", { nom: 'Un mois', cle: 'cm-mois' });
  b('#cm-an-prec, #cm-an-suiv', "Passe à l'année d'avant ou d'après.", { nom: 'L\'année', cle: 'cm-an' });
  b('[data-cm-etape]', "Une étape du mois : les ventes et les achats ouvrent leur journal, la déclaration et la clôture se font d'ici.", { nom: 'Une étape', cle: 'cm-etape' });
  b('[data-cm-voir]', "Ouvre ce que cette ligne signale, là où ça se règle.", { nom: 'Voir', cle: 'cm-voir' });
  b('[data-cm="deposer"]', "Note que ta déclaration est déposée (un pense-bête : SkanFact ne dépose rien). « Annuler » la retire.");
  b('[data-cm="payer"]', "Note le paiement de la déclaration : il sort de ta Trésorerie, au jour et depuis le compte que tu dis.");
  b('[data-cm="detail"]', "Le calcul du mois, ligne par ligne, dans TVA à payer.");
  b('[data-cm="resultat"]', "Ce que tu as vendu et dépensé ce mois-ci, poste par poste.");
  b('[data-cm="echeances"]', "Toutes tes échéances, les retards d'abord.");
  b('[data-cm="envoyer"]', "Prépare un lien vers les pièces du mois, à envoyer à ton comptable : il l'ouvre sans compte.");
  b('[data-cm="message"], [data-cm="ecrire"]', "Ouvre la conversation avec ton cabinet, le message déjà écrit quand il est en retard.", { nom: 'Lui écrire' });
  b('[data-cm-copie]', "Copie ce chiffre comme le site des impôts le veut, puis colle-le dans sa case. La coche te dit où tu en es.", { nom: 'Copier un chiffre', cle: 'cm-copie' });
  b('#cm-portail', "Ouvre le site des impôts dans un autre onglet. SkanFact n'y envoie rien.");
  b('#c-year', "L'année des journaux, de la TVA et des clôtures affichés.", { nom: 'Année' });
  b('#c-month', "Le mois, ou toute l'année.", { nom: 'Mois' });
  b('#cpt-q', "Cherche dans ce livre : un numéro, un nom, un compte.", { nom: 'Recherche' });
  b('#lv-exporter', "Toutes les sorties de ce livre : pour un tableur, en PDF, pour ton comptable.");
  b('#c-body .stat[data-cstat="encaisser"]', "Ouvre les factures qui restent à encaisser.", { nom: 'Reste à encaisser', cle: 'lv-encaisser' });
  b('#c-body .stat[data-cstat="regler"]', "Ouvre les achats qui restent à régler.", { nom: 'Reste à régler', cle: 'lv-regler' });
  b('#vat-ventes', "Ouvre les ventes du mois qui font la TVA collectée.");
  b('#vat-achats', "Ouvre les achats du mois qui font la TVA récupérable.");
  b('#set-carry', "Saisit le crédit de TVA de ta dernière déclaration d'avant SkanFact : il vient en déduction de janvier (la première année seulement — ensuite, il se calcule).");
  b('#carry-voir', "Ouvre la déclaration de décembre de l'année d'avant : c'est elle qui reporte le crédit dont janvier se sert.");
  b('#vat-mois', "Ouvre « Le mois » : tout ce que cette déclaration te fait verser, et de quoi la préparer.");
  b('#carry-oublier', "Retire le crédit saisi à la main pour cette année : SkanFact calcule déjà le report.");
  b('[data-cert]', "Note que l'attestation de retenue à la source est reçue.", { nom: 'Marquer reçue', cle: 'cert' });
  b('[data-check]', "Ouvre ce que ce contrôle signale.", { nom: 'Voir', cle: 'check' });
  b('#ec-page [data-ec-geste="preparer"]', "Ouvre les cases de cette déclaration, dans l'ordre du formulaire du site des impôts.", { nom: 'Préparer', cle: 'ec-preparer' });
  b('#ec-page [data-ec-geste="social"]', "Ouvre cette déclaration dans la Paie, là où elle se prépare.", { nom: 'Préparer', cle: 'ec-social' });
  b('#ec-page [data-ec-geste="voir"]', "Ouvre le mois : ce qu'il te fera verser, pour l'instant.", { nom: 'Voir', cle: 'ec-voir' });
  b('#ec-page [data-ec-geste="fait"]', "Note que c'est fait (un pense-bête : SkanFact ne dépose et ne paie rien). « Annuler » le retire.", { nom: 'C\'est fait', cle: 'ec-fait' });
  b('#ec-page [data-ec-geste="cabinet"]', "Ce que tu peux faire d'une déclaration que ton cabinet dépose : lui écrire, voir le mois.", { nom: 'Autres gestes', cle: 'ec-cabinet' });
  b('#ec-deposees, #ec-avant-deposees', "Note plusieurs déclarations déposées d'un coup : tu choisis lesquelles. « Annuler » les remet.");
  b('#ec-ecrire', "Ouvre la conversation avec ton cabinet, le message déjà écrit.");
  b('[data-ec-geste="faites"]', "Tout ce qui est déposé, et de quoi retirer une erreur.");
  b('[data-ec-geste="regler"]', "Choisis les déclarations que SkanFact te rappelle, et leur jour limite.");
  b('[data-ec-mois]', "Ouvre ce mois : ce qu'il reste à verser, et où le noter.", { nom: 'À verser', cle: 'ec-mois' });
  b('[data-ec-tva]', "Ouvre la TVA de ce mois : ce que ton cabinet a déclaré, et ce que tes pièces disent aujourd'hui.", { nom: 'Ce qui a changé', cle: 'ec-tva' });
  b('[data-onglet]', "Ouvre l'onglet cité.", { nom: 'Lien' });
  b('#ecr-od', "Saisis une opération diverse (une écriture que tes pièces ne produisent pas).");
  b('[data-ecr-vue]', "Lit les mêmes écritures autrement : pièce par pièce, compte par compte, ou le résumé de l'année par journal.", { nom: 'Lire les écritures', cle: 'ecr-vue' });
  b('#ecr-od-demander', "Ton cabinet tient ta comptabilité : l'opération se lui demande, dans votre conversation.");
  b('#ecr-plan', "Les numéros de comptes que SkanFact emploie : ton comptable peut les changer.");
  b('#ecr-central-csv', "Exporte le journal centralisateur.");
  b('[data-vue]', null, { onglet: true });
  b('#do-close', "Clôture ce mois : plus aucune pièce datée de ce mois ne pourra changer. SkanFact fait ses contrôles avant, sans jamais bloquer.");
  b('#close-to', "Clôture d'un coup jusqu'à un mois plus récent.");
  b('#do-reopen', "Rouvre une période clôturée — avec un motif : c'est la seule trace qui expliquera pourquoi un chiffre a changé.");
  b('#c-plus', "L'option « Comptabilité complète » : grand livre, balance, états financiers.");

  // ---------- paramètres ----------
  b('#set-q', "Cherche un réglage par son nom (« timbre », « sauvegarde »…) : il te dit dans quelle page il vit, et t'y amène.", { nom: 'Chercher un réglage' });
  b('#set-tabs [data-tab]', "Ouvre cette page des réglages.", { nom: 'Une page', cle: 'rn' });
  b('[data-vers-champ]', "T'emmène au champ cité.", { nom: 'Lien' });
  // Réglages › Modèle de facture (maquette du 14/12/2026) : chaque choix se voit sur la prochaine facture.
  b('#rg-grand', "Ouvre l'aperçu en grand : ta prochaine facture, avec chaque choix pas encore enregistré.");
  b('#rg-logo', "Choisis ton logo (PNG, JPG ou SVG) : il se pose tout de suite sur l'aperçu.");
  b('#rg-cachet', "Choisis l'image de ton cachet, ou prends-le en photo sur une feuille blanche : le papier s'enlève, l'encre se pose dans la case du bas.");
  b('#rg-signature', "Choisis l'image de ta signature, ou prends-la en photo sur une feuille blanche : elle se pose sur le cachet, à côté, ou seule.");
  b('[data-rg-teinte]', "La couleur du numéro, des petits titres et de « Net à payer » : l'aperçu change tout de suite.", { nom: 'Une couleur' });
  b('#mod-all', "Tous les modules d'un coup. Rien n'est supprimé : un module retiré du menu revient d'un clic.");
  b('#set-support', "Prépare un mail pour signaler un problème, avec le journal technique joint.");
  b('#set-idee', "Propose une amélioration : ce que tu aimerais faire, et comment tu t'en sors aujourd'hui.");
  b('#set-log', "Ouvre le journal technique (utile quand on te dépanne).");
  b('#set-aide', "Ouvre l'Aide.");
  b('[data-restore]', "Remet tes données dans l'état de cette sauvegarde. SkanFact te dit d'abord ce que tu vas perdre.", { nom: 'Restaurer…', cle: 'restore' });
  b('#load-demo', "Charge l'entreprise d'exemple (cinq ans d'activité) ; tes données sont mises de côté.");
  b('#cancel-set', "Oublie les modifications non enregistrées de la page.");
  b('#set-vers-aide', "Ouvre l'Aide.");

  // ---------- modules, aide, guide ----------
  b('#mod-all', "Remet tous les modules dans le menu.");
  b('[data-mod]', "Affiche ou masque ce module dans le menu. Ses données restent.", { nom: 'Un module', cle: 'mod' });
  b('[data-sousmod]', "Affiche ou masque cette partie du module.", { nom: 'Une option', cle: 'sousmod' });
  // `data-open` porte QUATRE gestes selon la page : une entreprise, un module, un fichier joint, une
  // ligne d'achat. Sans la route, la bulle d'un fichier joint disait « Ouvre cette entreprise » : une
  // explication fausse est pire qu'une explication absente, parce qu'aucun instrument ne la voit.
  b('[data-open]', "Ouvre la première page de ce module.", { route: 'parametres', nom: 'Ouvrir', cle: 'mod-open' });
  b('[data-open]', "Ouvre le fichier joint dans un nouvel onglet : la photo ou le PDF, tel que tu l'as joint.", { route: ['doc', 'achat'], nom: 'Le fichier joint', cle: 'att-open' });
  b('#aide-q', "Tape un mot ou une question : la recherche lit le contenu des articles, pas seulement les titres.", { nom: 'Recherche' });
  b('[data-art]', "Ouvre cet article.", { nom: 'Un article', cle: 'art' });
  b('[data-theme]', "Descend au domaine nommé.", { nom: 'Un domaine', cle: 'theme' });
  // (1.331.0) En ligne, rien ne part par mail : la demande va à l'équipe SkanFact, qui répond dans l'application.
  b('#aide-support', "Écris à l'équipe SkanFact : une question, ou quelque chose qui ne marche pas. Elle te répond ici, en général dans la journée.");
  b('#aide-q-support', "Envoie ta question au support telle que tu l'as tapée : tu la relis, tu la complètes, puis elle part.");
  b('#aide-demandes', "Tes demandes au support, et les réponses de l'équipe.");
  b('[data-home]', "Revient à l'accueil de l'Aide.", { nom: 'Aide', cle: 'home' });
  b('#aide-idee', "Propose une amélioration : ce qui te manque, et comment tu fais aujourd'hui.");
  b('#aide-guide', "Ouvre « Me guider » : au lieu de lire, on te montre où cliquer, sur ton vrai écran.");
  b('#guide-q', "Écris ce que tu veux faire : les visites qui correspondent restent.", { nom: 'Recherche' });
  b('[data-visite]', "Lance cette visite.", { nom: 'Une visite', cle: 'visite' });
  // Le bouton du prochain geste porte deux noms selon ce qu'il fait : reprendre une visite en pause,
  // ou lancer la suivante (la découverte, puis le premier pas qui manque).
  b('#g-reprendre', "Reprend la visite en pause, à l'étape où tu l'avais laissée.");
  b('#g-prochain', "Lance le prochain geste : la découverte de l'exemple tant qu'elle n'est pas faite, puis le premier de tes premiers pas qui manque.");
  b('#g-aide', "Ouvre l'Aide.");
  b('#g-licence', "Ouvre l'abonnement de l'entreprise : où en est l'essai, les deux offres, et comment s'abonner. C'est le propriétaire, ou un administrateur, qui le règle.");
  b('#abo-voir', "Ouvre l'abonnement de l'entreprise : pourquoi la création attend, et comment la rouvrir.");
  b('#abo-accueil-go', "Ouvre l'abonnement de l'entreprise, là où se choisit l'offre et se règle la facture. C'est le propriétaire, ou un administrateur, qui le règle ; aux autres, ce bouton dit qui s'en occupe.");
  b('#pp-decouvrir', "Charge l'entreprise d'exemple — tes données sont mises de côté — et lance le grand tour, chapitre par chapitre.");
  b('#pp-guider', "Te guide clic par clic dans ta vraie entreprise : ta fiche, puis chaque premier geste de ton métier.");
  b('#pp-plus-tard', "Range cet accueil. La découverte et chaque visite restent dans « Me guider », en bas du menu.");
  b('#guide-proposer', "Propose (ou non) la visite d'une page la première fois que tu l'ouvres.", { nom: 'Proposer les visites' });

  // ---------- ce que la couverture a trouvé sans explication (24/09/2026) ----------
  b('#cl-edit', "Ouvre la fiche de ce client par-dessus la pièce : tu corriges son adresse, son matricule ou son mail sans perdre ce que tu écris.", { nom: 'Modifier la fiche' });
  b('#rv-mail', "Ouvre ta messagerie avec le relevé en pièce jointe, prêt à partir chez le client.");
  b('#rl-add', "Ajoute une ligne au contrat : une prestation de plus, facturée à chaque échéance.");
  b('[data-rdesc]', "Ajoute une description sous la ligne ; elle est reprise sur chaque facture du contrat.", { nom: '+ description', cle: 'rdesc' });
  b('#tf-add', "Ajoute une ligne vide au modèle, à remplir.");
  b('[data-qrem]', "Prépare le mail qui relance le client sur ce devis resté sans réponse, prêt à partir.", { nom: 'Relancer le devis', cle: 'qrem' });
  b('#clear', "Retire la date : la facture revient tout de suite dans « Aujourd'hui ».", { route: 'relances' });
  b('#redo-setup', "Rejoue l'assistant du premier jour, prérempli avec tes réponses : il ne réécrit que ce que tu lui redonnes.");
  b('#c-del', "Supprime le contrat, après confirmation. Les factures qu'il a déjà générées restent.");
  b('#add-bon', "Ajoute une prime ou une indemnité au bulletin : elle entre dans le brut, et le net se recalcule.");
  b('#add-ded', "Ajoute une retenue au bulletin — une avance remboursée, par exemple : le net se recalcule.");
  b('#undo-dis', "Annule la sortie du bien : il revient à l'actif, et son amortissement reprend.");
  b('#gl-csv', "Enregistre le grand livre affiché dans un fichier que ton tableur et ton comptable ouvrent.");
  b('#bal-csv', "Enregistre la balance affichée dans un fichier que ton tableur et ton comptable ouvrent.");
  b('#et-csv', "Enregistre les états financiers dans un fichier que ton tableur et ton comptable ouvrent.");
  ['#gl-plan', '#bal-plan', '#et-plan'].forEach(id => b(id, "Ouvre ton plan de comptes : le numéro où SkanFact écrit chaque sorte d'opération, que ton comptable peut changer."));
  b('#ch-reset', "Remet les numéros de compte proposés au départ, à la place de ceux que tu as changés — SkanFact demande d'abord.");
  // L'opération diverse : la seule écriture qu'on écrit soi-même, ligne par ligne.
  b('.od-compte', "Le numéro du compte : tape les premiers chiffres, SkanFact propose ceux de ton plan et écrit leur intitulé à côté.", { nom: 'Compte' });
  b('.od-label', "Le libellé de cette ligne, s'il diffère de celui de l'opération (facultatif).", { nom: 'Libellé de la ligne' });
  b('.od-debit', "Le montant au débit de ce compte. Une ligne porte un débit OU un crédit.", { nom: 'Débit' });
  b('.od-credit', "Le montant au crédit de ce compte. L'opération n'entre que si le total des débits égale celui des crédits.", { nom: 'Crédit' });
  b('.od-del', "Retire cette ligne de l'opération.", { nom: 'Retirer la ligne' });
  b('#od-add', "Ajoute une ligne à l'opération : un compte de plus à débiter ou à créditer.");
  // Les états vides : le premier geste d'une page qui n'a encore rien (le second passage de
  // `e2e:couverture`, sur une entreprise vierge, en a trouvé seize sans explication).
  b('#vide-new', "Ouvre la première pièce de cette liste, vierge : tu choisis le client, tu ajoutes tes lignes, le total se calcule.");
  b('#vide-demo', "Charge l'entreprise d'exemple de cinq ans pour voir cette page remplie. Tes données sont mises de côté, et le bouton du bandeau te les rend.");
  b('#vide-client', "Ouvre la fiche de ton premier client : son nom, son matricule, son adresse. Ils se reporteront tout seuls sur chaque pièce.");
  // L'import depuis un tableur (10.14.0).
  b('#vide-import', "Colle ta liste de clients depuis un tableur : ils entrent tous d'un coup, et tu vois ce qui entre avant de valider.");
  b('#imp-clients', "Colle ta liste de clients depuis un tableur (Excel, LibreOffice, Google Sheets) : ils entrent tous d'un coup, et tu vois ce qui entre avant de valider.");
  b('#imp-catalogue', "Colle ta liste de prix depuis un tableur : désignations, prix, TVA, unités — et même un stock de départ.");
  b('[data-pas-import]', "Importe ta liste d'un coup depuis un tableur, au lieu de créer chaque fiche à la main.", { nom: 'Importer depuis un tableur', cle: 'pas-import' });
  b('#imp-texte', "Colle ici les lignes copiées dans ton tableur, avec la ligne des titres.");
  b('#imp-fichier', "Ouvre un fichier CSV enregistré depuis ton tableur ou ton ancien logiciel.");
  b('#imp-entete', "Coché, la première ligne sert à reconnaître les colonnes, sans devenir une fiche.");
  b('[data-col]', "Ce que contient cette colonne. Change-le si SkanFact s'est trompé ; « Ignorer » la laisse de côté.", { nom: 'Une colonne', cle: 'imp-col' });
  b('#imp-exemples', "Retire les prestations d'exemple de l'assistant que ta liste ne reprend pas : aucune pièce ne s'en sert.");
  b('#imp-ok', "Enregistre l'import tel que l'aperçu le montre. « Annuler » le défait pendant quelques secondes.");
  b('#imp-autre', "Ta liste ressemble à celle de l'autre import (un tarif collé chez les clients, ou l'inverse) : l'emmène là où elle va, sans avoir à la recoller.");
  b('#vide-fournisseur', "Ouvre la fiche de ton premier fournisseur : ses factures d'achat s'y rattacheront, avec ce que tu lui dois.");
  b('#vide-achat', "Saisis ta première facture d'achat : ses lignes, et sa TVA — celle que tu récupères. Joins la photo de la facture avant de saisir.");
  b('#vide-dep', "Note une dépense du quotidien (carburant, fournitures) : plus courte qu'une facture d'achat.");
  b('#rec-first', "Crée ton premier contrat : le client, les lignes, la fréquence. À chaque échéance, SkanFact prépare la facture ; tu n'as qu'à l'émettre.");
  b('#rel-vers-new', "Ouvre une facture vierge. Les relances ne concernent que des factures émises dont l'échéance est passée.");
  b('#proj-first', "Crée ta première affaire (un chantier, un projet) : ses ventes et ses achats s'y rattachent, et sa fiche dit ce qu'elle rapporte vraiment.");
  b('#immo-premier', "Crée la fiche de ton premier bien (ordinateur, véhicule, mobilier) : son prix, sa date, sa durée. Le plan d'amortissement s'affiche pendant que tu tapes.");
  b('#immo-importer', "Reprend d'un coup le matériel que tu avais déjà, depuis un fichier Excel ou le tableau de ton comptable : ce qui est déjà amorti entre avec chaque bien.");
  b('#mg-vers-contrats', "Ouvre la facturation récurrente : c'est là que se créent les contrats dont cet onglet mesure ce qu'ils rapportent.");
  b('#g-choisir', "Choisis dans ton catalogue la prestation à suivre par numéro de série : sa fiche s'ouvre avec le suivi coché, et tu choisis la garantie.");
  b('#g-suivre', "Crée un article suivi par numéro de série : chaque unité vendue aura sa garantie, et cette page annoncera celles qui se terminent.");
  b('#mod-add', "Remet cette page dans ton menu, à gauche. Elle marchait déjà : elle n'y était simplement pas affichée.");
  b('[data-pas-guide]', "Te guide pour cette étape sur ton vrai écran : je te montre où cliquer, et j'attends que tu l'aies fait.", { nom: 'Me guider', cle: 'pas-guide' });
  // Les fichiers : joints à une pièce, ou fabriqués pour le comptable. « Où est mon fichier ? » est la
  // question qu'on pose le jour où on en a besoin — chaque bouton dit où il mène.
  b('[data-rmatt]', "Retire ce fichier joint : la copie gardée par SkanFact est supprimée, ton fichier d'origine ne bouge pas.", { nom: '✕', cle: 'att-rm' });
  // Ce qui revient du comptable : ses questions, sa clôture.
  b('#dc-repondre', "Ouvre la première question de ton cabinet, dans votre conversation. Ta réponse lui arrive aussitôt.");
  b('#dc-ecrire', "Ouvre votre conversation : une question, une photo de facture, une pièce à lui montrer.");
  b('[data-dc-tva]', "Ouvre le calcul de la TVA de ce mois : ce que tu as facturé, ce que tu as payé, et ce qu'il reste à verser.", { nom: 'Voir la TVA', cle: 'dc-tva' });
  b('#dc-tout', "Montre ou replie les mois d'avant.");
  b('#mandat-changer', "Ajoute ou retire ce que tu confies à ton cabinet. Rien ne change avant « Enregistrer ».");
  b('#mandat-arreter', "Arrête de confier ton dossier à ce cabinet. SkanFact te demande d'abord, et te dit ce que ça change.");
  b('[data-qrep]', "Réponds à la question de ton comptable sur cette pièce. Ta réponse lui arrive aussitôt, dans SkanFact Cabinet.", { nom: 'Répondre', cle: 'qrep' });
  b('[data-etats]', "Ouvre les états financiers que ton comptable a joints à sa clôture : son bilan et son compte de résultat.", { nom: 'Voir les états', cle: 'etats' });

  // ---------- fenêtres : les boutons communs ----------
  // 10.14.0 — « Annuler » ET « Fermer » portent cet attribut : « sans rien garder » était faux sur le
  // « Fermer » d'une fenêtre dont le geste est fait (le fichier est enregistré). L'explication dit ce
  // qui est vrai des deux, et le bouton garde SON nom — une explication fausse est pire qu'absente.
  b('[data-close]', "Ferme la fenêtre. Ce qui est déjà enregistré le reste ; si tu viens de taper quelque chose, SkanFact demande avant de le jeter.", { cle: 'fermer' });
  b('.modal .modal-actions .btn-danger', "Supprime, après confirmation. SkanFact dit d'abord ce qui y est rattaché.", { nom: 'Supprimer', cle: 'supprimer' });
  b('.modal .modal-actions .btn-primary', "Valide ce que tu viens de saisir dans la fenêtre.", { nom: 'Valider', cle: 'valider' });

  // Les champs sans bulle « i » : par leur nom. Les autres prennent le texte de leur bulle.
  const CHAMPS = {
    name: "Le nom, tel qu'il doit s'afficher et s'imprimer.",
    email: "L'adresse mail : c'est là que partent tes pièces et tes relances.",
    phone: "Le téléphone, pour appeler depuis la fiche.",
    address: "L'adresse, sur plusieurs lignes : elle s'imprime telle quelle.",
    notes: "Ce qu'il faut se rappeler. Jamais imprimé.",
    note: "Une remarque qui accompagne ce que tu notes (jamais imprimée).",
    amount: "Le montant.",
    method: "Le mode : virement, chèque, espèces, traite…",
    reference: "La référence : le numéro du chèque, du virement.",
    label: "Le nom que tu lui donnes.",
    accountId: "Le compte concerné : la banque ou la caisse.",
    bank: "Le nom de la banque.",
    iban: "Le RIB ou l'IBAN du salarié, pour le virement de son salaire.",
    cin: "Le numéro de carte d'identité.",
    position: "Le poste occupé.",
    currency: "La devise des pièces de ce client.",
    lang: "La langue de ses documents.",
    level: "Le ton de la relance : rappel, relance, dernière relance.",
    list: "Colle ta liste de numéros, un par ligne.",
    serial: "Le numéro de série.",
    location: "Où l'article est rangé.",
    unitCost: "Ce que te coûte une unité (laisse vide : SkanFact prend le coût moyen).",
    unitPrice: "Le prix de vente hors taxe.",
    vatRate: "Le taux de TVA.",
    discountRate: "La remise habituelle, en pourcentage.",
    description: "Une phrase plus longue, sous le nom.",
    subject: "L'objet repris sur le document.",
    text: "Le texte à insérer.",
    type: "Le type de document.",
    reason: "Pourquoi le bien sort : vendu, mis au rebut, volé…",
    piece: "Le numéro de pièce, attribué à l'enregistrement.",
    website: "Ton site, imprimé en bas de tes documents."
  };

  // ========================================================================== LES FONCTIONS
  // L'algorithme qui explique un contrôle vit dans le MOTEUR (`Visite.expliqueur`, 10.14.0) : le
  // Cabinet a le même, avec ses tables à lui. Ici ne reste que ce qui est propre à cette application.
  const libelleDe = M.libelleDe, resume = M.resumeBulle;
  const route = M.routeDe('dashboard');

  // Les gestes du menu « Actions », page par page : le bouton ne dit rien de ce qu'il cache.
  const MENUS = {
    dashboard: "Ouvrir la pièce, l'exporter en PDF, l'envoyer…",
    devis: "Ouvrir, envoyer, dupliquer, noter la réponse du client, facturer, supprimer.",
    factures: "Ouvrir, envoyer, enregistrer un paiement, relancer, dupliquer, créer un avoir.",
    autres: "Ouvrir, envoyer, facturer, tirer une autre pièce.",
    clients: "Ouvrir la fiche, modifier le client, faire un devis, envoyer son relevé de compte.",
    client: "Écrire au client, modifier sa fiche, son relevé de compte.",
    catalogue: "Modifier sa fiche, voir son stock, la dupliquer, l'archiver.",
    contrats: "Ouvrir la fiche, modifier le contrat, le suspendre ou le reprendre, générer maintenant.",
    contrat: "Ouvrir, envoyer, enregistrer un paiement.",
    relances: "Relancer, noter un appel ou un paiement, mettre de côté, dire que le client conteste, envoyer le relevé.",
    fournisseurs: "Ouvrir la fiche, modifier le fournisseur, saisir un achat.",
    achats: "Ouvrir la pièce, la dupliquer, saisir un avoir ou un acompte du fournisseur.",
    achat: "Modifier ou supprimer ce règlement.",
    doc: "Modifier ou supprimer ce paiement.",
    paie: "Modifier le bulletin, l'exporter en PDF, le supprimer.",
    compta: "Modifier ou supprimer l'opération diverse.",
    parametres: "Ouvrir, renommer ou retirer ce dossier d'entreprise.",
    affaire: "Ouvrir, envoyer, facturer."
  };

  // Les familles de champs propres à cette application, reconnues à leur forme : un numéro de compte
  // (le plan comptable), un modèle de mail.
  const familles = (el, lab, nom) => {
    if (el.closest('#chart-form, .chart-form') || /^\d{2,6}$/.test(String(el.value || '').trim()) && el.closest('.modal')) return { cle: 'plan', nom: lab || 'Compte', texte: "Le numéro de compte où SkanFact écrit ce type d'opération. Proposé selon l'usage tunisien : ton comptable peut le changer." };
    if (/^et(en)?_/.test(nom)) return { cle: 'modele-mail', nom: lab || 'Modèle de mail', texte: "Le texte proposé pour ce mail ; {numero}, {client}, {societe}… se remplacent tout seuls." };
    return null;
  };
  // Ce que fait un contrôle : { cle, nom, texte }, ou null — et c'est l'instrument de couverture qui
  // compte les null, écran par écran.
  const expliquer = M.expliqueur({ B, ONGLETS, CHAMPS, MENUS, route, familles,
    guide: () => (typeof window !== 'undefined' && window.SkanGuide) || null });
  // Le titre et le mot d'un bloc de l'écran (pour les visites de page).
  const zone = M.zoneur(ZONES);

  // ========================================================================== LES VISITES
  // `ctx` : ce que l'application prête — ses données, le moteur, et de quoi ouvrir un objet.
  function parcours(ctx) {
    const $ = s => document.querySelector(s);
    const data = () => ctx.data();
    const hash = () => location.hash;
    // « Ce geste se fait-il sur la pièce OUVERTE ? » (10.14.1, S-03) — la MÊME règle que celle qui choisit
    // sa cible : `ctx.premier` prend la pièce ouverte quand elle convient. « Guide-moi » ne propose alors,
    // sur une fiche, que ce qui s'y fait (`surLaPage`) : « Émettre » sur un brouillon de facture, pas sur
    // un devis.
    const ici = sorte => !!ctx.premier && ctx.premier(sorte) === hash();
    const surLaPiece = (page, sorte) => cle => cle !== page || ici(sorte);
    const fenetre = mot => [...document.querySelectorAll('#modal-root .modal')].some(m => { const t = m.querySelector('h2'); return !!(t && t.textContent.includes(mot)); });
    const aucuneFenetre = () => !document.querySelector('#modal-root .modal');
    // Plus rien en retard sur la page « Échéances » : une seule déclaration se note d'un clic, sans fenêtre.
    const aucunRetard = () => !!document.querySelector('#ec-page') && !document.querySelector('#ec-deposees');
    // Le menu des autres actions d'une pièce : son bouton n'a que trois points.
    const TROIS_POINTS = 'Clique sur les trois points <b>« ⋯ »</b>, en haut de la pièce.';
    const menuOuvert = () => { const l = document.querySelector('#more-list'); return !!document.querySelector('.row-menu') || !!(l && !l.hidden); };
    const avoirNeuf = () => /^#\/doc\/new\/avoir/.test(hash());
    // Le bloc stock d'une prestation n'existe à l'écran que quand « Suivi en stock » est coché.
    const stockOuvert = () => { const b = document.querySelector('#modal-root #stock-block'); return !!(b && !b.hidden); };
    const combo = nom => `[data-combo="${nom}"] .combo-btn`;
    const valeur = sel => { const el = $(sel); return el ? String(el.value || '').trim() : ''; };
    // Le volet « Plus de détails » d'une fiche client neuve : ce qu'il range ne se montre qu'ouvert.
    const ouvrirDetailsClient = () => { const d = $('#modal-root #cf-plus'); if (d && !d.open) d.open = true; };
    // 10.14.1 — le taux de change, dès que le client choisi est facturé dans une autre devise. Il est
    // OBLIGATOIRE (7.0.1) : sans cette étape, une visite menait jusqu'à « Enregistrer », qui refusait.
    // Vu à la souris avec Nova Digital. L'étape ne paraît que si le champ est là (`si`). `champ` est
    // le conteneur du taux : #rate-field dans l'éditeur de pièce, #rf-rate dans la fenêtre d'un contrat.
    const etapeTaux = champ => ({
      // (plateforme, 1.166.1) Sur la pièce de la charte, le champ vit caché derrière l'étiquette « Devise » : l'étape ne
      // paraît que s'il se voit, sinon elle se perdait (« Ça s'est refermé »).
      si: () => { const e = $(champ + ':not([hidden]) input[name="exchangeRate"]'); return !!e && e.getClientRects().length > 0; }, cible: champ + ' input[name="exchangeRate"]', cote: 'dessous', faire: 'valeur',
      titre: 'Le taux de change',
      texte: 'Ce client est facturé dans une autre devise. Le taux dit combien vaut <b>une unité</b> de cette devise en dinars : c\'est lui qui convertit la pièce dans ta comptabilité et ta TVA. <b>Il est obligatoire</b> — sans lui, un euro compterait pour un dinar.',
      action: 'Tape le taux du jour (par exemple 3,4).', fait: () => Number(valeur(champ + ' input[name="exchangeRate"]')) > 0, essai: { taper: '3,4' }
    });
    const nb = liste => (data()[liste] || []).length;
    // (1.390.386, S10) La bulle dit les étapes que la liste montre : une boutique qui a la caisse y a sa première vente.
    const pasDeVente = () => /Ta première vente à la caisse/.test(($('.premiers-pas') || {}).textContent || '');
    // Le RIB n'est une étape des premiers pas que si l'on attend des virements (la règle du moteur, `ribAttendu`).
    const ribAttendu = () => { const K = typeof window !== 'undefined' ? window.SkanCore : null; return !!(K && K.ribAttendu && K.ribAttendu(data().company || {})); };
    // Ce que le serveur dit « à venir » (`window.__aVenir`, posé par l'application : la caisse) : pas encore ouvert.
    const pageAVenir = id => typeof window !== 'undefined' && Array.isArray(window.__aVenir) && window.__aVenir.includes(id);
    // Le BUT d'une visite se mesure sur les données (10.14.1) : « Annuler » ferme la fenêtre aussi,
    // et une fin qui félicite une fenêtre fermée sans rien enregistrer dit le contraire du vrai.
    const paiements = () => (data().documents || []).reduce((n, d) => n + ((d && d.payments) || []).length, 0);
    const marque = () => ['logo', 'stampImage', 'signatureImage', 'accentColor', 'primaryColor'].map(k => String(((data().company || {})[k]) || ''));
    // Ce que chaque geste laisse dans les DONNÉES (10.14.1) : la fin d'une visite se juge là, jamais
    // sur une fenêtre fermée — « Annuler » la ferme aussi. Chaque visite dont la fin affirme un fait
    // (« Ta facture est émise ») le prouve par l'un d'eux ; un test le tient.
    const nbType = type => (data().documents || []).filter(d => d && d.type === type).length;
    // La pièce ouverte (« #/doc/<id> ») est émise : son statut n'est plus « brouillon ».
    const pieceOuverteEmise = () => { const id = (/^#\/doc\/([^/?]+)/.exec(hash()) || [])[1]; const d = id && (data().documents || []).find(x => x && x.id === decodeURIComponent(id)); return !!d && !!d.status && d.status !== 'brouillon'; };
    const emises = type => (data().documents || []).filter(d => d && d.type === type && d.status && d.status !== 'brouillon').length;
    const envois = () => (data().documents || []).reduce((n, d) => n + ((d && d.emails) || []).length, 0);
    const relancesNotees = () => (data().documents || []).reduce((n, d) => n + ((d && d.reminders) || []).length, 0);
    const reglements = () => (data().purchases || []).reduce((n, x) => n + ((x && x.payments) || []).length, 0);
    const bulletins = () => (data().payslips || []).length;
    // Des bulletins à établir : il en manque au mois de paie, le mois en cours compris (Skander, 23/12/2026 : ils se préparent
    // avant le 25, avec un avertissement). Sans le moteur (un bac à sable de test), on ne retient rien.
    const bulletinsAEtablir = () => {
      const K = typeof window !== 'undefined' ? window.SkanCore : null, d = data();
      if (!K || typeof K.moisDePaie !== 'function') return true;
      const mp = K.moisDePaie(d, K.today());
      return K.missingPayslips(d, mp.year, mp.month).length > 0;
    };
    // Les Paramètres sont enregistrés quand leur barre « Modifications non enregistrées » a disparu — cachée, ou AU REPOS :
    // depuis la 1.327.0, enregistrée, elle garde sa place sans rien dire (`save-bar-repos`, invisible) pour que le bas de la
    // page ne descende pas sous la souris. Lue sur le seul `hidden`, la fiche n'était jamais « enregistrée » : la visite ne
    // finissait plus sur « Ta fiche est à jour », et son étape « Enregistrer » visait un bouton invisible.
    const parametresEnregistres = () => { const b = $('#save-bar'); return !b || b.hidden || b.classList.contains('save-bar-repos'); };
    // (plateforme, lot débutant) Un matricule de quatre chiffres ou un RIB à la clé fausse finissaient sur « Ta fiche est à jour ».
    const ficheComplete = () => {
      const c = data().company || {}, K = window.SkanCore;
      return ['name', 'matricule', 'address'].every(k => String(c[k] || '').trim())
        && K.matriculeBienForme(c.matricule) && !(String(c.rib || '').trim() && !K.verifRib(c.rib).ok);
    };
    // L'onglet se clique quand la page qui le porte est DESSINÉE (`Visite.ouvrirOnglet`, 10.14.0) :
    // cliqué aussitôt après `aller()`, il visait l'écran d'avant et ne trouvait rien.
    // La fonction PORTE son onglet (`barre`, `cle`) : un test confronte chaque cible de panneau à
    // l'onglet où l'application le range — la visite des régimes du Cabinet ouvrait « Comptabilité »
    // pour un panneau rangé dans « Mon cabinet », et se perdait (vu à la souris, 10.14.1).
    const onglet = (barre, cle) => Object.assign(() => ctx.Visite.ouvrirOnglet(barre, cle), { barre, cle });
    // (1.390.460) Les livres de la Comptabilité sont un cran plus bas : l'onglet « Livres », puis le livre.
    const livre = cle => Object.assign(async () => { await ctx.Visite.ouvrirOnglet('#c-tabs', 'livres'); return ctx.Visite.ouvrirOnglet('#c-sous', cle); }, { barre: '#c-sous', cle });
    // (essai sur la production du 14/12/2026, mission « Guides ») La paie range ses vues en deux étages : un onglet
    // (« Aujourd'hui », « Le mois », « L'équipe »), puis une sous-vue (« Congés et absences », « Avances et prêts », l'étape
    // « Pointer » du mois). Les guides du congé et de l'avance ouvraient un onglet qui n'existe plus (`conges`, `avances`) :
    // la bulle demandait « + Congé ou absence » au milieu d'un écran qui ne l'a pas, « M'y ramener » ne la retrouvait pas.
    // Le guide ouvre lui-même l'onglet, puis la sous-vue, et seulement ensuite montre le bouton.
    const sousVue = (barre, cle, sous) => Object.assign(async () => {
      await ctx.Visite.ouvrirOnglet(barre, cle);
      // La sous-vue se dessine après la réponse à « modifications non enregistrées ? » : on attend qu'elle soit OUVERTE,
      // pas seulement cliquée, avant de désigner son bouton.
      const limite = Date.now() + 2000;
      let clique = false;
      for (;;) {
        const b = document.querySelector(`#p-sous [data-sous="${sous}"]`);
        const ouverte = !!b && (b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-pressed') === 'true');
        if (ouverte) return true;
        if (b && !clique) { b.click(); clique = true; }
        if (Date.now() >= limite) return false;
        await new Promise(res => setTimeout(res, 50));
      }
    }, { barre, cle, sous });

    const L = [];
    const visite = v => { L.push(v); return v; };

    // ======================================================================= LA DÉCOUVERTE
    // Le grand tour, sur l'exemple : on voit chaque page REMPLIE, sans risque. Douze chapitres (le
    // compte n'est écrit dans aucune bulle : il se lit dans l'en-tête, calculé) ;
    // « Passer au chapitre suivant » saute ce qui ne concerne pas. Chaque chapitre montre l'essentiel — le
    // détail de chaque bouton vit dans la visite de la page.
    const fiche = cle => () => ctx.premier(cle);
    // (1.390.67) Au téléphone, la même page se range autrement : la liste est faite de cartes (le bouton « ••• » en haut de
    // chacune), les lignes d'une pièce se lisent une par rangée, et l'aperçu est AU-DESSUS. Une étape qui dirait « à droite »
    // ou « au bout de chaque ligne » décrirait un écran que le visiteur n'a pas sous les yeux.
    const auDoigt = () => typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;
    // Au téléphone, les deux boutons au bas d'une facture se lisent « Garder » et « Émettre » (côte à côte).
    const GARDER = () => (auDoigt() ? 'Garder' : 'Garder le brouillon'), EMETTRE = () => (auDoigt() ? 'Émettre' : 'Émettre la facture');
  // (1.390.68) Au téléphone, le pied du menu n'existe pas : ce qu'il porte (Me guider, l'Aide, la version) vit
  // dans « Plus », en bas de l'écran. L'étape éclaire ce bouton, et sa phrase dit où chercher.
  const PLUS_TEL = '.sb-onglets [data-tel="plus"]';
  const PLUS_CREER = '.sb-onglets [data-tel="creer"]';
  const dansPlus = (texte, ou) => (auDoigt() ? `${texte} Au téléphone, ${ou} dans <b>« Plus »</b>, en bas de l'écran.` : texte);
  // (1.390.70) Au téléphone, les lignes d'une pièce ne se tapent pas dans une grille : « Ajouter une ligne » ouvre un panneau
  // (chercher dans le catalogue, ou garder une ligne libre), puis la ligne s'ouvre dans sa fiche (quantité, prix, TVA,
  // « Valider »). Les étapes de la grille se gardent pour le bureau (`auBureau`) ; celles-ci les remplacent au doigt — sinon
  // la visite éclairait une barre cachée, et finissait sur « Ça s'est refermé ».
  const auBureau = e => { const si = e.si; return Object.assign(e, { si: () => !auDoigt() && (typeof si !== 'function' || si()) }); };
  const T_AJOUT = '.t-feuille[aria-label="Ajouter une ligne"]';
  const T_LIGNE = '.t-feuille[aria-label="Modifier la ligne"]';
  const LIGNE_1 = '#lines tr:first-child input[data-k="label"]';
  const ACHAT_1 = '#b-lines tr:first-child ';
  const montantTape = sel => Number(valeur(sel).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')) || 0;
  // Les étapes de la fiche se comptent dès le départ (le total « Étape 6 sur 11 » devenait « 7 sur 15 » à l'ouverture
  // de la fiche) : elles s'appliquent dès que la pièce s'édite au doigt, et la TVA seulement si l'entreprise en facture.
  const sansTvaTel = () => !!$('.ed-lignes.sans-tva');
  // (1.390.389) Elles se comptent aussi depuis la liste, avant d'avoir ouvert la pièce : « 1 sur 9 » devenait « 2 sur 15 ».
  const lignesTel = () => auDoigt() && (!!$('#ed-tel-ajout') || !/^#\/doc\//.test(hash()));
  const lignesAuDoigt = ({ vendre = 'ce que tu vends', essai = 'Pose de vitrage', quantite = true, tva = true, prix = null } = {}) => [
    { si: () => lignesTel(), cible: '#ed-tel-ajout', cote: 'dessus', faire: 'clic', titre: 'Ajouter une ligne',
      texte: 'Une ligne par chose vendue. Le bouton ouvre un panneau en bas de l\'écran : tu y cherches dans ton catalogue, ou tu gardes une ligne libre.',
      action: 'Touche <b>« Ajouter une ligne »</b>.', fait: () => !!$(T_AJOUT) || !!$(LIGNE_1), essai: { clic: true } },
    { si: () => lignesTel(), cible: T_AJOUT + ' input', cote: 'dessus', faire: 'valeur', titre: 'La désignation', eclairer: T_AJOUT + ' .tf-res',
      texte: `Tape ${vendre} : SkanFact te propose ce qui ressemble dans ton catalogue, avec son prix. « Ligne libre » garde ce que tu as tapé.`,
      action: 'Tape la désignation, puis touche l\'article proposé ou <b>« Ligne libre »</b>.', fait: () => !!$(LIGNE_1), essai: { taper: essai } },
    ...(quantite ? [{ si: () => lignesTel(), cible: T_LIGNE + ' [data-tf="qty"]', cote: 'dessus', faire: 'valeur', titre: 'La quantité',
      texte: 'Des heures, des pièces, un forfait : « − » et « + » la changent d\'une unité, ou tape-la.',
      action: 'Indique la quantité.', fait: () => montantTape(T_LIGNE + ' [data-tf="qty"]') > 0, essai: { taper: '2' } }] : []),
    { si: () => lignesTel(), cible: T_LIGNE + ' [data-tf="unitPrice"]', cote: 'dessus', faire: 'valeur', titre: prix || 'Le prix unitaire hors taxe',
      texte: 'Le prix d\'une unité, <b>hors TVA</b>. Si tu connais plutôt ton prix TTC, tape-le juste dessous : SkanFact retrouve le hors taxe.',
      action: 'Tape le prix unitaire HT.', fait: () => montantTape(T_LIGNE + ' [data-tf="unitPrice"]') > 0, essai: { taper: '350' } },
    ...(tva ? [{ si: () => lignesTel() && !sansTvaTel(), cible: T_LIGNE + ' [data-tva]', zone: T_LIGNE + ' .tf-ch:has([data-tva])', cote: 'dessus', titre: 'La TVA de la ligne',
      texte: 'Elle vient de ton catalogue, sinon de tes Réglages, et chaque ligne a la sienne. Le total de la ligne, dessous, la suit. En cas de doute sur un taux, À VÉRIFIER\u2060 avec ton comptable.' }] : []),
    { si: () => lignesTel(), cible: T_LIGNE + ' [data-tf-ok]', cote: 'dessus', faire: 'clic', titre: 'Valider la ligne',
      texte: 'La ligne rejoint la pièce. Touche-la plus tard pour la changer, ou ajoute la suivante.',
      action: 'Touche <b>« Valider »</b>.', fait: () => !$(T_LIGNE) && !!$(LIGNE_1), essai: { clic: true } }
  ];
    // (1.390.389) Ta messagerie ouverte, SkanFact demande si le message est parti et ne note l'envoi qu'à ta réponse : les deux
    // guides s'arrêtaient sur « On s'est perdus de vue », devant cette question que personne n'expliquait.
    // Le bouton « E-mail » d'une ligne des Relances (1.390.469).
    const PAR_MAIL = '#r-jour [data-rel-client][data-par="email"]';
    const messageParti = (suite = '') => ({ si: () => fenetre('est-il parti'), cible: ['#mf-envoye', '#rg-envoye'], cote: 'dessus', faire: 'clic',
      titre: 'Le message est-il parti ?', texte: `SkanFact ne voit pas ta messagerie : il te le demande. Rien ne s'est ouvert ? « Copier l'objet et le message » te le donne à coller dans ton e-mail. ${suite}`,
      action: 'Envoie le message depuis ta messagerie, puis reviens ici et clique sur {bouton}.', fait: () => aucuneFenetre(), essai: { clic: true } });
    visite({
      id: 'decouvrir', theme: 'demarrer', type: 'decouverte', exemple: true, duree: '12 min',
      titre: 'Découvrir SkanFact avec un exemple',
      resume: 'Le grand tour, sur une entreprise d\'exemple de cinq ans : chaque page remplie, sans rien risquer.',
      mots: ['visite', 'decouvrir', 'commencer', 'exemple', 'tour', 'debutant', 'interface'],
      suite: ['page-dashboard', 'premier-devis'],
      bravo: 'Tu as fait le tour !',
      // (1.390.62) Au téléphone, il n'y a ni menu à gauche ni touche Ctrl : tout est rangé dans « Plus », en bas de l'écran,
      // avec sa recherche en tête et « Me guider » tout en bas.
      conclusion: () => (matchMedia('(max-width: 760px)').matches
        ? '<p>Tu as vu chaque partie de SkanFact, remplie. Retiens : <b>« Plus »</b>, en bas de l\'écran — tout SkanFact y est rangé, sa recherche trouve un client, une facture ou une page, et <b>« Me guider »</b>, tout en bas, garde la visite de chaque page, bouton par bouton.</p>'
        : '<p>Tu as vu chaque partie de SkanFact, remplie. Retiens : <b>le menu</b> à gauche, <kbd>Ctrl</kbd> <kbd>K</kbd> pour tout trouver, et <b>« Me guider »</b> en bas à gauche — chaque page y a sa visite, bouton par bouton.</p>')
        + '<p>Quand tu es prêt, passe à ta vraie entreprise : je te guiderai pour chaque premier geste. Tout ce que tu y saisis t\'appartient — pendant l\'essai et après, abonnement réglé ou pas, tu gardes la lecture, l\'impression et l\'export.</p>',
      actions: () => ctx.estDemo() ? [
        { id: 'passer-au-reel', label: 'Passer à ma vraie entreprise', principal: true },
        { id: 'rester', label: 'Continuer à explorer l\'exemple', detail: 'Le bandeau te ramène à tes données quand tu veux' }
      ] : [],
      etapes: [
        // — Bienvenue
        { chapitre: 'Bienvenue', couleur: 'commencer', page: '#/dashboard', titre: 'Bienvenue dans l\'exemple',
          texte: '<p>Voici <b>une entreprise fictive qui a cinq ans</b> : des centaines de factures, des clients, des achats, deux salariés. Tout est inventé, rien ne part : tu peux cliquer partout.</p><p>Je te fais faire le tour, chapitre par chapitre — le compte est écrit en haut de cette bulle. <b>« Passer au chapitre suivant »</b> saute ce qui ne te concerne pas, et la croix met en pause : tu reprendras plus tard depuis « Me guider ».</p>' },
        { page: '#/dashboard', cible: '.demo-banner', cote: 'dessous', titre: 'Tu es dans un bac à sable',
          texte: 'Ce bandeau reste en haut de chaque page de l\'exemple. Son bouton te mène à ta vraie entreprise : <b>« Quitter l\'exemple »</b> l\'ouvre, <b>« Créer ma vraie entreprise »</b> la crée si tu n\'en as pas encore. L\'exemple vit à part, dans ton entreprise d\'essai, et rien de ce que tu y fais ne la touche.' },
        // (1.390.389) Au téléphone, pas de menu à gauche : ces deux étapes ne s'y comptent pas (« 2 / 5 », puis « 5 / 5 »).
        { page: '#/dashboard', si: () => !auDoigt(), cible: 'nav#nav', cote: 'droite', facultatif: true, titre: 'Le menu',
          texte: 'Tout SkanFact est rangé ici, en trois familles : <b>Vendre</b>, <b>Acheter</b> et <b>Piloter</b>. Un titre de famille se déplie et se replie d\'un clic. Le chiffre à côté d\'une page dit ce qui y attend.' },
        { page: '#/dashboard', si: () => !auDoigt(), cible: '#nav-search', cote: 'droite', facultatif: true, titre: 'Tout trouver',
          texte: 'Un client, une facture, une page, un réglage, un article d\'aide : tape quelques lettres. Au clavier : <kbd>Ctrl</kbd> <kbd>K</kbd>, de n\'importe où.' },
        { page: '#/dashboard', cible: '#brand-btn', cote: 'droite', titre: 'Ton entreprise',
          texte: 'Son nom s\'affiche ici. Si tu gères plusieurs entreprises — la tienne, celle d\'un proche — c\'est ici que tu passes de l\'une à l\'autre.' },
        // — L'accueil
        { chapitre: 'L\'accueil', couleur: 'commencer', page: '#/dashboard', cible: '.stats', cote: 'dessous', titre: 'Les chiffres du moment',
          texte: 'Le chiffre d\'affaires du mois et de l\'année, ce qui reste à encaisser, les devis qui attendent une réponse. <b>Chaque carte s\'ouvre</b> sur la liste qu\'elle résume.' },
        { page: '#/dashboard', cible: '.panel.todo', cote: 'gauche', titre: 'À faire',
          texte: 'Ce qui attend un geste de ta part, <b>du plus urgent au moins urgent</b> : une facture en retard, une déclaration, un bulletin à établir. Chaque ligne a son bouton, qui t\'emmène au bon endroit.' },
        { page: '#/dashboard', cible: ['#view .page-head .actions', '#view .lf-tete .actions', '#view .btn-primary'], cote: 'dessous', facultatif: true, titre: 'Le bouton vert',
          texte: 'Sur chaque écran, <b>un seul bouton est vert</b> : c\'est l\'étape suivante. Dans le doute, c\'est lui.' },
        // — Vendre
        { chapitre: 'Vendre', couleur: 'vendre', page: '#/devis', cible: ['#list-wrap table.list', '#view table.list'], zone: ['#list-wrap table.list', '#view table.list'], cote: 'dessus', titre: 'Les devis',
          texte: 'Tes propositions de prix. Le statut dit où en est chacun : brouillon, envoyé, accepté, refusé, expiré. <b>Une ligne s\'ouvre d\'un clic</b>.' },
        { page: '#/devis', cible: '#view table.list [data-rowmenu]', cote: 'gauche',
          get titre() { return auDoigt() ? 'Le bouton « ••• »' : 'Le bouton « Actions »'; },
          get texte() { return (auDoigt() ? 'En haut de chaque carte' : 'Au bout de chaque ligne') + ' : tous les autres gestes, <b>chacun avec sa phrase</b> — envoyer, dupliquer, noter que le client a dit oui, facturer.'; } },
        { page: fiche('devis'), cible: ['#ed-tel-l', 'table:has(> #lines)', '#lines'], cote: 'dessus', titre: 'Dans un devis : les lignes',
          get texte() { return auDoigt()
            ? 'Ce que tu vends, une ligne par rangée : la désignation, son total, et « quantité × prix » dessous. <b>Touche une ligne</b> pour la changer ; <b>« Ajouter une ligne »</b> la reprend du catalogue. Le total se calcule tout seul.'
            : 'Ce que tu vends, ligne par ligne : la désignation, la quantité, le prix hors taxe, la TVA. <b>Le total se calcule tout seul</b>, et chaque ligne se reprend du catalogue d\'un clic.'; } },
        { page: fiche('devis'), cible: '#view .preview', cote: 'gauche', titre: 'L\'aperçu',
          get texte() { return auDoigt()
            ? 'Le document <b>tel que ton client le recevra</b>, mis à jour à chaque changement. Le repère « 1 page » dit combien de feuilles il fera une fois imprimé, et le bouton « Aperçu », en haut, l\'ouvre en grand pour le relire.'
            : 'À droite, le document <b>tel que ton client le recevra</b>, mis à jour à chaque frappe. Le repère « 1 page » dit combien de feuilles il fera une fois imprimé, et « Agrandir » l\'ouvre en grand pour le relire.'; } },
        { page: fiche('devis'), cible: ['#convert', '#bill-btn', '#email'], cote: 'dessous', titre: 'Du devis à la facture',
          texte: 'Quand le client dit oui, <b>« Facturer ce devis »</b> fabrique la facture sans rien ressaisir. Tu peux aussi facturer un acompte, puis le solde.' },
        { page: '#/factures', cible: ['#list-wrap table.list', '#view table.list'], zone: ['#list-wrap table.list', '#view table.list'], cote: 'dessus', titre: 'Les factures',
          texte: 'Le statut — payée, partielle, en retard — <b>se déduit tout seul</b> des paiements que tu notes. Tu ne le changes jamais à la main.' },
        { page: '#/factures', cible: ['#lf-loupe', '#lf-barre', '#lf-filtres', '#view .filters', '#q'], cote: 'dessous', titre: 'Retrouver une facture',
          get texte() { return auDoigt()
            ? 'La loupe ouvre la recherche : un numéro, un client, un montant. Dessous, « À encaisser » montre d\'un coup tout ce qu\'on te doit, et « Filtres » trie et choisit un statut ou une année.'
            : 'Cherche par numéro ou par client, filtre par statut (« À encaisser » montre d\'un coup tout ce qu\'on te doit) ou par année.'; } },
        { page: fiche('factureOuverte'), cible: ['#pay', '#pay2'], cote: 'dessous', titre: 'Encaisser',
          texte: 'Quand ton client paie, <b>« Enregistrer un paiement »</b> : le montant, le mode, la date. La facture passe à « payée » toute seule — ou « partielle » s\'il manque quelque chose.' },
        { page: fiche('factureOuverte'), cible: '.banner.lock, .lock-banner, #lock-credit', cote: 'dessous', facultatif: true, titre: 'Une facture émise est verrouillée',
          texte: 'Elle a son numéro définitif : elle ne se modifie plus. Une erreur ? <b>Un avoir</b> la corrige — c\'est la règle, et SkanFact la tient pour toi.' },
        { page: '#/relances', cible: '#view .panel, #view table.list', cote: 'dessous', titre: 'Les relances',
          texte: 'Tes clients en retard, une ligne chacun, le plus gros montant d\'abord. <b>À chaque message son ton</b> : un rappel poli, une relance, puis une dernière relance. Le texte est prêt : tu relis et tu envoies.' },
        { page: '#/contrats', cible: '#view table.list, #view .panel', cote: 'dessous', titre: 'La facturation récurrente',
          texte: 'Un client que tu factures chaque mois du même montant ? Un contrat prépare la facture à la date prévue ; tu n\'as qu\'à l\'émettre.' },
        // — Clients et catalogue
        { chapitre: 'Clients et catalogue', couleur: 'vendre', page: '#/clients', cible: ['#list-wrap table.list', '#view table.list', '#list-wrap .lc-cartes'], zone: ['#list-wrap table.list', '#view table.list', '#list-wrap .lc-cartes'], cote: 'dessus', titre: 'Les clients',
          texte: 'Tes clients, et <b>ce que chacun te doit</b>. Une ligne ouvre sa fiche.' },
        { page: fiche('client'), cible: '#view .page-head', cote: 'dessous', titre: 'La fiche d\'un client',
          texte: 'Tout ce qui le concerne : ses pièces, ce qu\'il te doit, ses contrats. Le menu <b>« Actions »</b> en haut prépare son <b>relevé de compte</b> à lui envoyer.' },
        { page: '#/catalogue', cible: ['#list-wrap table.list', '#list-wrap .panel', '#list-wrap'], cote: 'dessus', titre: 'Le catalogue',
          texte: 'Ce que tu vends, décrit une fois pour toutes avec son prix. <b>Chaque devis le reprend d\'un clic</b>. Au-dessus, un clic montre les articles sans prix, vendus à perte ou à recommander ; les onglets gardent tes modèles et tes textes prédéfinis.' },
        // — Acheter
        { chapitre: 'Acheter', couleur: 'acheter', page: '#/achats', cible: ['#list-wrap table.list', '#view table.list', '#list-wrap .la-cartes'], zone: ['#list-wrap table.list', '#view table.list', '#list-wrap .la-cartes'], cote: 'dessus', titre: 'Achats et dépenses',
          texte: 'Tout ce que tu paies. C\'est d\'ici que vient <b>la TVA que tu récupères</b> : un achat oublié, c\'est de la TVA payée deux fois.' },
        { page: '#/achats', cible: '#view .page-head .actions', cote: 'dessous', titre: 'Deux façons de saisir',
          texte: '<b>« + Facture d\'achat »</b> pour une facture en bonne et due forme ; <b>« + Dépense »</b> pour le quotidien (carburant, fournitures). Dans les deux, <b>« Lire avec l\'IA »</b> remplit la pièce depuis la photo de la facture du fournisseur.' },
        // (1.390.389) Au téléphone, un achat enregistré montre ses lignes en cartes : le tableau caché, l'étape éclairait celui
        // des règlements.
        { page: fiche('achat'), cible: ['#ac-tel-l', 'table:has(> #b-lines)', '#b-lines'], cote: 'dessus', titre: 'Où va chaque ligne',
          get texte() { return `Pour chaque ligne, sa <b>destination</b> : une charge du mois, du stock (à revendre), ou une immobilisation (gardée des années). C\'est ce qui rend ton résultat juste.${auDoigt() ? ' Une ligne qui n\'en dit rien est une charge.' : ''}`; } },
        { page: '#/fournisseurs', cible: ['#view table.list', '#list-wrap .lc-cartes', '#view .panel'], cote: 'dessous', titre: 'Les fournisseurs',
          texte: 'Ceux qui te facturent, et <b>ce que tu leur dois</b>. « Régler » note ton paiement.' },
        // — L'argent
        { chapitre: 'L\'argent', couleur: 'encaisser', page: '#/tresorerie', avant: onglet('#t-tabs', 'position'), cible: ['#tr-resume', '#view .stats', '#view .panel'], cote: 'dessous', titre: 'Où tu en es',
          texte: 'Le solde de chaque compte, banque et caisse. Les paiements de tes clients et tes règlements y arrivent <b>tout seuls</b> — rien à ressaisir.' },
        { page: '#/tresorerie', avant: onglet('#t-tabs', 'prevision'), cible: ['#view .panel', '#view .lf.mg .cf-carte:not(.mg-resume)', '#tr-resume'], cote: 'dessus', titre: 'Ce qui arrive',
          texte: 'Ce qui va entrer et sortir, jour par jour, et <b>le jour où ton solde pourrait passer sous zéro</b> — assez tôt pour réagir.' },
        { page: '#/tresorerie', avant: onglet('#t-tabs', 'rapprochement'), cible: ['#view .panel', '#view .lf.mg .cf-carte:not(.mg-resume)', '#tr-resume'], cote: 'dessus', titre: 'Rapprocher sa banque',
          texte: 'Tu compares ton relevé à SkanFact et tu coches ce qui correspond : ce qui reste non coché est ce qu\'il faut regarder.' },
        // — Le personnel
        { chapitre: 'Le personnel', couleur: 'equipe', page: '#/paie', avant: onglet('#p-tabs', 'bulletins'), cible: ['#view table.list', '#view .panel', '#view .cf-carte', '#view .lf', '#p-body'], cote: 'dessus', titre: 'Les bulletins',
          texte: 'Chaque mois, les bulletins de tes salariés : SkanFact les calcule à partir de leur fiche, de leurs congés et de leurs avances. <b>Les taux sont réglables</b> (dans les Réglages de la paie) : ton comptable les vérifie une fois.' },
        // (1.390.389) Les déclarations sont une étape du mois (1.234.0) : l'onglet d'avant n'existe plus, et l'étape parlait de
        // la CNSS devant « Payer les salaires ».
        { page: '#/paie', avant: sousVue('#p-tabs', 'bulletins', 'declarations'), cible: ['#dc-verses', '#view .cf-carte', '#view .lf', '#p-body'], cote: 'dessous', titre: 'Les déclarations de la paie',
          texte: 'Ce que tu verses, et quand : la déclaration du mois, la CNSS du trimestre, celle de l\'année. <b>« Préparer »</b> ouvre la bonne, juste dessous. « Marquer déposée » est un pense-bête : SkanFact ne dépose rien à ta place.' },
        // — Stock et biens
        { chapitre: 'Stock et biens', couleur: 'acheter', page: '#/stock', avant: onglet('#st-tabs', 'etat'), cible: '#view table.list, #view .panel', cote: 'dessus', titre: 'Le stock',
          texte: 'Ce qui est sur l\'étagère, sa valeur, et ce qu\'il faut recommander. Les achats le remplissent, les ventes le vident — <b>tout seuls</b>.' },
        { page: '#/immos', cible: ['#im-liste', '#im-faire', '#im-body'], cote: 'dessus', titre: 'Les immobilisations',
          texte: 'Ce que tu gardes plusieurs années ne se déduit pas d\'un coup : <b>il s\'amortit</b>. SkanFact tient le plan de chaque bien.' },
        // — Piloter
        { chapitre: 'Piloter', couleur: 'piloter', page: '#/stats', cible: ['#view .panel', '#view .lf.mg'], cote: 'dessus', titre: 'Les statistiques',
          texte: 'Ton chiffre d\'affaires comparé à l\'an dernier, tes meilleurs clients, ce qui se vend, et <b>qui paie en retard</b>.' },
        { page: '#/marges', cible: '#view .panel, #view table.list', cote: 'dessus', titre: 'Les marges',
          texte: '<b>Gagnes-tu de l\'argent, et où ?</b> Par affaire, par client, par prestation — et le chiffre d\'affaires qu\'il te faut pour couvrir tes frais.' },
        // — Le comptable
        { chapitre: 'Ton comptable', couleur: 'declarer', page: '#/compta', avant: onglet('#c-tabs', 'mois'), cible: ['#cm-verser', '#c-body .cm-c'], cote: 'dessus', titre: 'Ce que le mois te fait verser',
          texte: 'La TVA, les timbres, les retenues et les impôts sur les salaires : <b>un seul montant, une seule date</b>, et d\'où vient chaque dinar. Tout se déduit de tes pièces.' },
        { page: '#/compta', avant: onglet('#c-tabs', 'mois'), cible: ['[data-cm-etape="cloturer"]', '.cm-chemin', '#c-body .cm-c'], cote: 'dessous', titre: 'Clôturer un mois',
          texte: 'Une fois le mois déclaré, tu le <b>clôtures</b> : plus aucune pièce de ce mois ne peut changer. C\'est ce qui rend tes déclarations définitives.' },
        { page: '#/compta', avant: onglet('#c-tabs', 'cabinet'), cible: '#p-cabinet-mandat', cote: 'dessus', titre: 'Ton cabinet comptable',
          texte: 'Ton comptable tient tes livres <b>ici même</b> : il lit tes écritures à jour, et valide tes mois. Rien à lui envoyer : tu lui confies ton entreprise une fois, avec le code de son cabinet, et c\'est tout.' },
        { page: '#/compta', avant: onglet('#c-tabs', 'cabinet'), cible: '#dc-mois', facultatif: true, cote: 'dessus', titre: 'Où il en est',
          texte: 'Mois par mois : tes livres qu\'il a validés, et ta déclaration de TVA, prête ou déposée. <b>Rien à lui demander</b> : c\'est lu dans ses livres.' },

        // — Réglages
        { chapitre: 'Réglages et sécurité', couleur: 'piloter', page: '#/parametres', avant: onglet('#set-tabs', 'entreprise'), cible: ['#p-identite', '#view .panel'], cote: 'dessus', titre: 'Ta fiche société',
          texte: 'Raison sociale, matricule fiscal, adresse, RIB, logo : <b>tout ce qui s\'imprime</b> en haut de tes documents.' },
        { page: '#/parametres', avant: onglet('#set-tabs', 'compte'), cible: '#p-appareils', cote: 'dessous', titre: 'Tes données à l\'abri',
          texte: 'Tes données vivent sur le serveur SkanFact, sauvegardé chaque nuit : rien à copier de ton côté. Ce qui se règle ici, ce sont <b>tes appareils</b> : un téléphone perdu ou un ordinateur donné se retire d\'un clic, et il ne peut plus rien ouvrir.' },
        { page: '#/parametres', cible: ['#app-version', PLUS_TEL], cote: 'droite', titre: 'Les mises à jour',
          get texte() { return `SkanFact se met à jour tout seul, sur le serveur : <b>rien à installer</b> de ton côté, et tes données ne bougent pas. La version en service s'écrit ${auDoigt() ? 'en bas de <b>« Plus »</b>' : 'ici, au pied du menu'} : c'est elle que tu donnes si tu signales un problème.`; } },
        // « Guide-moi » (10.14.1, S-03) : l'assistant à portée de main, au même endroit sur chaque page.
        { chapitre: 'Pour la suite', couleur: 'commencer', page: '#/dashboard', cible: '#guide-moi', cote: 'dessous', titre: 'Guide-moi, sur chaque page',
          texte: 'En haut de chaque page, <b>« Guide-moi »</b> liste tout ce qu\'on peut y faire : la visite de la page, chaque geste montré <b>pas à pas sur ton vrai écran</b>, et l\'article qui l\'explique. Il est toujours au même endroit : c\'est là qu\'il faut cliquer quand tu ne sais plus.' },
        { page: '#/dashboard', cible: ['.sidebar-foot a[data-route="guide"]', PLUS_TEL], cote: 'droite', titre: 'Me guider : toutes les visites',
          get texte() { return dansPlus('Toutes les visites d\'un coup, rangées par ce que tu veux faire : la découverte, chaque page <b>bouton par bouton</b>, et chaque geste guidé clic par clic — ceux du métier comme les techniques (répondre à ton comptable, retrouver un fichier, installer une mise à jour, revenir à une sauvegarde).', 'elles sont'); } },
        { page: '#/dashboard', cible: ['.sidebar-foot a[data-route="aide"]', PLUS_TEL], cote: 'droite', titre: 'L\'Aide',
          get texte() { return dansPlus('Pour comprendre plus en détail : la facturation, la TVA, la routine du mois. Chaque page a son article (la dernière ligne de <b>« Guide-moi »</b>), et chaque petit <b>i</b> explique le mot à côté.', 'l\'Aide est'); } }
      ]
    });

    // ======================================================================= LES PREMIERS GESTES
    // Pour de vrai, dans SA propre entreprise, guidé clic par clic.
    visite({
      // `reel` : cette visite se fait dans SA vraie entreprise — lancée depuis l'exemple, elle en sort
      // d'abord (l'hôte le propose), sinon sa première bulle mentirait.
      id: 'premiers-pas', theme: 'demarrer', type: 'faire', reel: true, duree: '3 min', page: '#/dashboard',
      titre: 'Démarrer dans ma vraie entreprise',
      resume: 'Tes premiers pas, dans l\'ordre où ils servent : la protection de ton compte, puis ton premier client et ton premier devis, ou ton premier article et ta première vente à la caisse — et ton RIB, si tes clients te paient par virement.',
      mots: ['premiers pas', 'demarrer', 'commencer', 'reel', 'vraie entreprise'],
      suite: ['societe', 'premier-client', 'premier-devis'],
      bravo: 'Te voilà prêt',
      // La liste finie ou masquée ne se cite plus : la suite est dans « Me guider ».
      get conclusion() {
        return $('.premiers-pas') ? 'Chaque étape de « Tes premiers pas » a son bouton, et souvent sa visite guidée dans « Me guider ». Commence par celle qui est en avant : c\'est la suivante.'
          : 'Chaque geste a sa visite dans « Me guider » : ton premier client, ton premier devis, ta première facture. Commence par celui dont tu as besoin.';
      },
      etapes: [
        { page: '#/dashboard', titre: 'Ta vraie entreprise', texte: '<p>Ici, c\'est <b>ton</b> entreprise : tout ce que tu fais compte, et s\'imprime à ton nom.</p><p>Je te montre l\'ordre des choses. Pour chaque étape, une visite te guidera <b>clic par clic</b>.</p>' },
        // (essai sur la production) La bulle citait « ton RIB » chez un commerçant qui encaisse au comptoir (l'étape n'existe que
        // si l'on attend des virements), et « « Me guider », juste à côté » sur une étape qui n'a pas ce bouton : elle ne dit
        // plus que ce que la liste montre.
        { page: '#/dashboard', cible: '.premiers-pas', cote: 'gauche', facultatif: true, titre: 'Tes premiers pas',
          get texte() { return `Dans l\'ordre où ils servent : ton compte, ton entreprise et ton activité (l\'assistant vient de les faire), puis ${ribAttendu() ? 'ton RIB pour être payé par virement, ' : ''}la protection de ton compte, ${pasDeVente() ? 'ton premier article et ta première vente à la caisse' : 'ton premier client et ton premier devis'}. <b>Chaque étape se coche toute seule</b> quand c\'est fait ; celles marquées « Facultatif » t\'attendent sans te presser.`; } },
        { page: '#/dashboard', cible: '.premiers-pas .encours .pp-go', cote: 'gauche', titre: 'Le bouton de chaque étape', facultatif: true,
          get texte() {
            return $('.premiers-pas .encours .pp-guide')
              ? 'Il t\'emmène au bon endroit. <b>« Me guider »</b>, juste à côté, t\'y emmène en te montrant où cliquer, clic par clic.'
              : 'Il t\'emmène au bon endroit. Pour être guidé clic par clic, ouvre <b>« Me guider »</b> : chaque geste y a sa visite.';
          } },
        { page: '#/dashboard', cible: ['.sidebar-foot a[data-route="guide"]', PLUS_TEL], cote: 'droite', titre: 'Me guider',
          get texte() { return dansPlus('Toutes les visites guidées : « Compléter ma fiche société », « Ajouter un client », « Faire un devis »… Chacune t\'accompagne jusqu\'au bout.', 'elles sont'); } }
      ]
    });

    // `reel` (10.14.0) : cette visite fait TAPER ta raison sociale, ton matricule, ton adresse. Lancée
    // depuis l'exemple, elle les écrivait dans la fiche de la société fictive — et tout repartait avec
    // elle en quittant l'exemple. Toute visite qui fait écrire dans les Paramètres (ta fiche, ta copie
    // de sécurité, ton mot de passe, ton comptable) sort d'abord de l'exemple ; un test le tient.
    visite({
      id: 'societe', theme: 'demarrer', type: 'faire', reel: true, duree: '2 min', page: '#/parametres',
      titre: 'Compléter ma fiche société',
      resume: 'Raison sociale, matricule fiscal, adresse, RIB : ce qui s\'imprime sur chaque document.',
      mots: ['societe', 'entreprise', 'matricule', 'rib', 'adresse', 'fiche', 'logo'],
      suite: ['premier-client'],
      // La fiche est à jour quand ce qui s'imprime y est ET qu'elle est enregistrée — jugé à la fin : une
      // fiche déjà complète en arrivant est déjà à jour, sans rien retaper (10.14.1).
      preuve: () => ficheComplete() && parametresEnregistres(),
      echec: 'Ta fiche n\'est pas encore complète, ou pas encore enregistrée : il y faut ta raison sociale, ton matricule fiscal complet (1234567A/A/M/000), ton adresse et, si tu le donnes, un RIB juste, puis « Enregistrer » dans la barre en bas de l\'écran.',
      bravo: 'Ta fiche est à jour',
      conclusion: 'Tout ce que tu viens de saisir s\'imprime en haut de tes devis et factures. Tu peux le changer à tout moment.',
      etapes: [
        { page: '#/parametres', avant: onglet('#set-tabs', 'entreprise'), cible: '#view input[name="name"]', cote: 'droite', faire: 'valeur', bouton: 'Suivant',
          titre: 'La raison sociale', texte: 'Le nom officiel, avec la forme juridique (SUARL, SARL…) : c\'est lui qui engage.', action: 'Vérifie ou tape ta raison sociale.', essai: { taper: 'Atelier Test SUARL' } },
        { page: '#/parametres', cible: '#view input[name="matricule"]', cote: 'droite', faire: 'valeur', bouton: 'Suivant',
          titre: 'Le matricule fiscal', texte: 'Obligatoire sur toute facture. En Tunisie : <b>1234567X/A/M/000</b>.', action: 'Tape ton matricule fiscal.', essai: { taper: '1234567A/A/M/000' } },
        { page: '#/parametres', cible: ['#view textarea[name="address"]', '#view [name="address"]'], cote: 'droite', faire: 'valeur', bouton: 'Suivant',
          titre: 'L\'adresse', texte: 'Celle du siège, sur deux lignes : elle s\'imprime telle quelle.', action: 'Tape ton adresse.', essai: { taper: '12 rue de la Liberté\n1002 Tunis' } },
        // (plateforme, lot débutant 2) La visite sautait le régime fiscal, juste sous l'adresse : c'est lui qui décide si tes
        // factures portent de la TVA (règle 7.22.0), et un débutant ne sait pas qu'il a à le choisir.
        { page: '#/parametres', cible: ['#view [data-rg-radios="taxRegime"]', '#view input[name="taxRegime"]'], cote: 'droite', titre: 'Ton régime fiscal',
          texte: 'C\'est lui, et pas ton métier, qui décide si tes factures portent de la TVA. Au <b>réel</b>, tu factures la TVA, tu la déclares chaque mois et tu récupères celle de tes achats ; au <b>forfaitaire</b>, tes factures sortent sans TVA, avec la mention qui le dit. Si tu ne sais pas, ton comptable te le dit. <em>À VÉRIFIER\u2060 avec lui.</em>' },
        // La banque et le RIB sont deux GESTES : une étape « à regarder » n'affiche pas sa consigne, et
        // l'accueil disait « il manque le RIB » pendant que la bulle ne disait pas de le taper — et
        // couvrait la case de la banque, à gauche (10.14.1). Facultatifs : qui encaisse sur place n'en
        // a pas besoin.
        { page: '#/parametres', cible: ['#view input[name="bank"]', '#view [name="bank"]'], cote: 'droite', faire: 'valeur', bouton: 'Suivant', facultatif: true,
          titre: 'Ta banque', texte: 'Son nom s\'imprime à côté du RIB, sur tes factures.', action: 'Tape le nom de ta banque — ou passe cette étape si tes clients ne paient pas par virement.', essai: { taper: 'BIAT' } },
        { page: '#/parametres', cible: ['#view input[name="rib"]', '#view [name="rib"]'], cote: 'droite', faire: 'valeur', bouton: 'Suivant', facultatif: true,
          titre: 'Ton RIB', texte: 'Il s\'imprime sur tes factures pour que tes clients te paient par virement : vérifie-le deux fois. SkanFact contrôle sa clé et te prévient s\'il paraît faux.',
          action: 'Tape les 20 chiffres de ton RIB — ou passe cette étape si tes clients ne paient pas par virement.', essai: { taper: '08006000123456789079' } },
        // Rien de modifié, rien à enregistrer : l'étape ne se pose que si la barre le réclame. Et elle ne
        // passe qu'une fois la barre partie — un « Enregistrer » refusé (un champ faux) la garde.
        { page: '#/parametres', si: () => !parametresEnregistres(), cible: '#save-bar #save', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Tant que tu n\'as pas enregistré, rien n\'a changé : la barre en bas de l\'écran le rappelle, et « Abandonner les modifications » remettrait tout comme avant. Une fois enregistrée, ta fiche s\'imprime sur tes prochaines pièces.',
          action: 'Clique sur <b>« Enregistrer »</b>, dans la barre en bas de l\'écran.', fait: parametresEnregistres, essai: { clic: true } }
      ]
    });

    // « Ta facture à ton image » (10.14.0) : l'étape facultative des premiers pas. Depuis la maquette du
    // 14/12/2026, elle se fait sur la page Réglages › Modèle de facture, en regardant l'aperçu, jamais à l'aveugle.
    visite({
      id: 'marque', theme: 'demarrer', type: 'faire', reel: true, duree: '1 min', page: '#/parametres',
      titre: 'Ta facture à ton image',
      resume: 'Ton logo, ton cachet et ta couleur, réglés en regardant ta prochaine facture.',
      mots: ['logo', 'cachet', 'signature', 'couleur', 'accent', 'marque', 'image', 'apparence', 'personnaliser'],
      suite: ['premier-client', 'premier-devis'],
      mesure: () => marque(), but: m0 => parametresEnregistres() && !!m0 && marque().some((x, k) => x !== m0[k]),
      bravo: 'Ta facture est à ton image',
      conclusion: 'Chaque devis et chaque facture portent maintenant tes couleurs. Tout se rechange depuis Réglages → Modèle de facture.',
      etapes: [
        { page: '#/parametres', avant: onglet('#set-tabs', 'modele'), cible: ['#view #rg-apercu-mini', '#view .ap-col'], cote: 'gauche', titre: 'Ta prochaine facture',
          texte: 'Son vrai numéro, tes prestations, ton premier client. Chaque choix de cette page s\'y voit tout de suite : rien n\'est enregistré avant ton clic.' },
        { cible: '#view #rg-logo', cote: 'droite', titre: 'Ton logo',
          texte: 'Une image PNG, JPG ou SVG : elle se pose tout de suite sur l\'aperçu. Sans logo, ta raison sociale s\'écrit à sa place — c\'est propre aussi.', facultatif: true },
        { cible: ['#view [data-rg-teinte="accentColor"][aria-checked="false"]'], cote: 'droite', faire: 'clic',
          titre: 'Ta couleur', texte: 'Elle colore le numéro, les petits titres et « Net à payer ». Chaque pastille se lit sur une page blanche.',
          action: 'Clique sur une <b>autre</b> pastille : l\'aperçu change tout de suite.',
          fait: () => !parametresEnregistres(), essai: { clic: true } },
        { cible: '#save-bar #save', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Rien n\'est enregistré avant ce clic : « Annuler » laisse tout comme avant.',
          action: 'Clique sur <b>« Enregistrer »</b>, dans la barre en bas de l\'écran.', fait: parametresEnregistres, essai: { clic: true } }
      ]
    });

    visite({
      id: 'premier-client', theme: 'fichiers', type: 'faire', duree: '2 min', page: '#/clients', pages: ['clients', 'dashboard'],
      titre: 'Ajouter un client',
      resume: 'La fiche de celui à qui tu vends : son nom, son matricule, son adresse.',
      mots: ['client', 'ajouter', 'nouveau', 'fiche', 'creer'],
      suite: ['premier-devis', 'page-clients'],
      mesure: () => nb('clients'), but: n0 => nb('clients') > n0 && aucuneFenetre(),
      bravo: 'Ton client est enregistré',
      conclusion: 'Il est maintenant proposé dans chaque devis et chaque facture. Tu peux corriger sa fiche à tout moment depuis la liste des clients.',
      etapes: [
        { page: '#/clients', cible: ['.vide-utile .btn-primary', '.page-head #new'], cote: 'dessous', faire: 'clic',
          titre: 'Nouveau client', texte: 'On commence par la fiche de celui à qui tu vends.', action: 'Clique sur {bouton}.',
          fait: () => fenetre('client'), essai: { clic: true } },
        { cible: '#modal-root .modal input[name="name"]', cote: 'droite', faire: 'valeur',
          titre: 'Son nom', texte: 'La raison sociale telle qu\'elle doit s\'imprimer sur la facture (ou le nom et prénom d\'un particulier).',
          action: 'Tape le nom du client, puis clique sur <b>« C\'est fait »</b>.', essai: { taper: 'Boulangerie du Lac' } },
        // Chaque case de la fiche, dans l'ordre où l'œil la lit : un débutant suit le guide « pour faire
        // toutes les cases » (Skander, 26/09/2026) — la retenue à la source, la plus mal connue, n'était
        // montrée nulle part. Chaque étape à lire reçoit du moteur la consigne de sa case.
        // (essai sur la production) Les cases de la fiche, dans l'ordre où elles sont à l'écran : d'abord celles qu'on voit
        // (matricule, téléphone, adresse), puis celles rangées derrière « Plus de détails ». Le guide parlait de la retenue, du
        // timbre et de l'adresse mail sans jamais ouvrir ce volet : la bulle restait au milieu de l'écran, sans rien montrer,
        // par-dessus la fiche. Il l'ouvre lui-même (`ouvrirDetailsClient`) avant d'en montrer les cases.
        { cible: '#modal-root .modal input[name="matricule"]', cote: 'droite', titre: 'Son matricule fiscal',
          texte: 'Pour une entreprise, il est obligatoire sur la facture. Pour un particulier, laisse vide. Tu pourras le compléter plus tard.' },
        { cible: '#modal-root .modal input[name="phone"]', cote: 'droite', titre: 'Son téléphone',
          texte: 'Il s\'imprime sous son nom, sur ses devis et ses factures. Deux numéros ? Sépare-les par « / ».' },
        { cible: ['#modal-root .modal textarea[name="address"]', '#modal-root .modal [name="address"]'], cote: 'droite', titre: 'Son adresse',
          texte: 'Elle s\'imprime sous son nom, sur chaque pièce.' },
        { avant: ouvrirDetailsClient, cible: '#modal-root .modal input[name="contact"]', cote: 'droite', titre: 'La personne à contacter',
          texte: 'Les cases qui suivent sont rangées sous <b>« Plus de détails »</b> : je l\'ai ouvert pour toi. Ici, ton interlocuteur chez ce client, avec sa fonction si tu veux. Il s\'imprime sous la raison sociale : ta facture arrive sur le bon bureau.' },
        { avant: ouvrirDetailsClient, cible: ['#modal-root .modal select[name="withholdingRate"]', '#modal-root .modal [name="withholdingRate"]'], cote: 'droite', titre: 'La retenue à la source',
          texte: 'Certains clients gardent une partie de ta facture et la versent au fisc à ta place : tu ne reçois que le net, et ils te remettent une <b>attestation</b> qui te rend cette somme sur ton impôt. Si ce client le fait, choisis son taux ; sinon, garde « Par défaut ». <b>À VÉRIFIER\u2060</b> avec ton comptable.' },
        { avant: ouvrirDetailsClient, cible: '#modal-root .modal input[name="stampExempt"]', cote: 'droite', titre: 'Le timbre fiscal',
          texte: 'Chaque facture porte un timbre fiscal. Un client exonéré (exportateur total, secteur public…) le verra retiré d\'office de ses nouvelles factures. Dans le doute, laisse décoché. <b>À VÉRIFIER\u2060</b> avec ton comptable.' },
        { avant: ouvrirDetailsClient, cible: ['#modal-root .modal input[name="email"]'], cote: 'droite', titre: 'Son adresse mail',
          texte: 'C\'est là que partiront tes devis, tes factures et tes relances, d\'un clic.' },
        { avant: ouvrirDetailsClient, cible: ['#modal-root .modal select[name="currency"]', '#modal-root .modal [name="currency"]'], cote: 'droite', titre: 'Un client à l\'étranger',
          texte: 'Ses pièces peuvent partir dans sa devise — un taux de change se saisira alors sur chaque pièce — et en anglais, avec la « Langue des documents » juste à côté. Pour un client en Tunisie, garde « Par défaut ».' },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Rien d\'autre n\'est obligatoire.', action: 'Clique sur <b>« Enregistrer »</b>.',
          fait: () => aucuneFenetre() && nb('clients') > 0, essai: { clic: true } }
      ]
    });

    visite({
      // 10.14.1 — dans l'éditeur aussi, mais seulement sur un devis NEUF : c'est là qu'on ouvre
      // « Guide-moi » quand on s'est arrêté au milieu, et la reprise n'y était pas proposée (vu au guide).
      id: 'premier-devis', theme: 'ventes', type: 'faire', duree: '5 min', page: '#/devis', pages: ['devis', 'dashboard', 'doc'],
      surLaPage: cle => cle !== 'doc' || /^#\/doc\/new\/devis/.test(hash()),
      titre: 'Faire un devis',
      resume: 'Du client à l\'aperçu : les lignes, les prix, la TVA, et l\'enregistrement.',
      mots: ['devis', 'proposition', 'offre', 'prix', 'premier', 'faire un devis'],
      suite: ['envoyer', 'devis-facture'],
      // Un devis de plus dans tes pièces : sans « Enregistrer », il n'existe nulle part (10.14.1).
      mesure: () => nbType('devis'), preuve: n0 => nbType('devis') > n0,
      echec: 'Le devis n\'a pas été enregistré : sans « Enregistrer », il n\'a ni numéro ni place dans la liste de tes devis.',
      bravo: 'Ton devis est prêt',
      conclusion: 'Il a reçu son numéro. Il reste à l\'envoyer à ton client — puis, quand il dit oui, à le transformer en facture d\'un clic.',
      etapes: [
        // Lancée depuis un devis neuf déjà ouvert (« Guide-moi » de l'éditeur), la visite y reste : la
        // ramener à la liste pour recliquer « Nouveau devis » faisait croire le devis perdu (10.14.1).
        // (1.390.70) Au téléphone, « Nouveau devis » n'est pas dans l'en-tête : on crée par le « + » de la barre du bas, puis
        // « Devis » dans la feuille qui s'ouvre. L'étape éclaire l'un, puis l'autre (la tuile passe devant dès qu'elle paraît).
        { page: '#/devis', cible: ['.vide-utile .btn-primary', '.page-head #new', '.sb-feuille button[data-titre="Devis"]', PLUS_CREER], cote: 'dessous', faire: 'clic',
          si: () => !/^#\/doc\/new\/devis/.test(hash()),
          titre: 'Nouveau devis', texte: 'Un devis dit à ton client ce que tu vas faire, et combien ça coûte. Il n\'engage personne tant qu\'il n\'est pas accepté.',
          get action() { return auDoigt() ? 'Touche le <b>« + »</b>, en bas de l\'écran, puis <b>« Devis »</b>.' : 'Clique sur {bouton}.'; }, fait: () => /^#\/doc\/new\/devis/.test(hash()), essai: { clic: true } },
        { cible: ['#ed-pourqui', '#ed-client', combo('clientId')], cote: 'droite', faire: 'valeur', choix: true, bouton: 'C\'est fait',
          titre: 'Choisis le client', texte: 'Clique dans la liste, tape les premières lettres de son nom, et choisis-le. S\'il n\'existe pas encore, « + Nouveau client » en bas de la liste le crée sans quitter le devis.',
          action: 'Choisis ton client dans la liste.', fait: () => !!valeur('input[name="clientId"]'), essai: { combo: 1 } },
        // 10.14.1 — un client facturé dans une autre devise rend le taux OBLIGATOIRE (7.0.1) : sans
        // cette étape, la visite menait jusqu'à « Enregistrer », qui refusait. Vu à la souris avec
        // Nova Digital. Elle ne paraît que si le champ est là.
        etapeTaux('#rate-field'),
        // (plateforme, lot débutant 2) 24 étapes, une par case : trop long pour un premier devis (vu à la souris). L'objet
        // garde la sienne — on l'écrit ; les autres cases de l'en-tête sont toutes proposées ou facultatives, et se lisent
        // ENSEMBLE dans une étape qui les éclaire toutes, chacune avec sa bulle.
        { cible: 'input[name="subject"]', cote: 'dessous', faire: 'valeur',
          titre: 'L\'objet', texte: 'Une ligne qui dit de quoi il s\'agit : ton client la lira en premier.',
          action: 'Écris l\'objet du devis, puis clique sur <b>« C\'est fait »</b>.', essai: { taper: 'Réfection de la vitrine' } },
        { get cible() { return auDoigt() ? ['#ed-puces', '#f-head'] : '#f-head'; }, liste: '.datefield .d-txt, input[name="reference"], [data-combo="projectId"] .combo-btn, select[name="lang"], select[name="currency"], select[name="status"], input[name="discountRate"]', titre: 'Les autres cases',
          texte: 'Elles ont toutes déjà une valeur, ou sont facultatives : la date et la validité du devis, la référence de ton client, une affaire, la langue, la devise, le statut, une remise. Change-les seulement si tu en as besoin.' },
        // 10.14.1 — choisir une autre devise ICI fait paraître le taux, obligatoire : la première étape
        // du taux (après le client) était déjà passée, et la visite menait à « Enregistrer », qui
        // refusait une case que personne n'avait montrée (vu à la souris : EUR choisi dans la liste
        // éclairée). Elle ne paraît que si le taux est là ET encore vide.
        Object.assign(etapeTaux('#rate-field'), {
          texte: 'Ce devis est maintenant dans une autre devise que le dinar. Le taux dit combien vaut <b>une unité</b> de cette devise en dinars : c\'est lui qui convertit la pièce dans ta comptabilité et ta TVA. <b>Il est obligatoire</b> — sans lui, « Enregistrer » refuse le devis.',
          si: () => { const e = $('#rate-field:not([hidden]) input[name="exchangeRate"]'); return !!e && e.getClientRects().length > 0 && !(Number(String(e.value || '').replace(',', '.')) > 0); }
        }),
        // La case de la désignation est éclairée aussi : la bulle propose d'y taper, elle ne reste pas
        // dans l'ombre (10.14.1 — « ce dont le guide parle, je dois pouvoir cliquer dessus »).
        // 1.166.2 — la facture de la charte n'a aucune ligne avant la barre d'ajout : la visite y fait
        // ajouter la première (Entrée), sinon « La désignation » visait une case qui n'existe pas (perdue).
        auBureau({ si: () => !!$('#ed-ajout'), cible: '#ed-ajout', cote: 'dessous', faire: 'valeur', titre: 'Ajouter une ligne',
          texte: 'Tape ce que tu vends : SkanFact te propose ce qui ressemble dans ton catalogue, avec son prix. <b>Entrée</b> ajoute l\'article choisi, ou une ligne libre avec ce que tu as tapé.',
          action: 'Tape ce que tu vends, puis appuie sur <b>Entrée</b>.', fait: () => !!$('#lines tr:first-child input[data-k="label"]') }),
        auBureau({ si: () => !$('#ed-ajout'), cible: ['#cat-pick .combo-btn', '#add-line'], cote: 'dessus', titre: 'Ajouter une ligne', eclairer: '#lines tr:first-child input[data-k="label"]',
          texte: '« Ajouter depuis le catalogue » reprend une prestation déjà décrite, avec son prix. « + Ligne vide » en crée une à la main. Tu peux aussi taper directement dans la désignation (la case éclairée plus bas) : SkanFact te propose ce qui ressemble dans ton catalogue.' }),
        auBureau({ cible: '#lines tr:first-child input[data-k="label"]', cote: 'dessous', faire: 'valeur',
          titre: 'La désignation', texte: 'Ce que tu vends, en quelques mots. « + description » sous la case ajoute une phrase plus longue.',
          action: 'Écris la désignation de la première ligne.', essai: { taper: 'Pose de vitrage' } }),
        auBureau({ cible: '#lines tr:first-child input[data-k="qty"]', cote: 'dessous', faire: 'valeur',
          titre: 'La quantité', texte: 'Des heures, des pièces, un forfait : l\'unité se choisit juste à côté.',
          action: 'Indique la quantité.', fait: () => Number(valeur('#lines tr:first-child input[data-k="qty"]')) > 0, essai: { taper: '2' } }),
        auBureau({ cible: '#lines tr:first-child input[data-k="unitPrice"]', cote: 'dessous', faire: 'valeur',
          titre: 'Le prix unitaire hors taxe', texte: 'Le prix d\'une unité, <b>hors TVA</b>. La TVA et le total se calculent tout seuls.',
          action: 'Tape le prix unitaire HT.', fait: () => Number(valeur('#lines tr:first-child input[data-k="unitPrice"]')) > 0, essai: { taper: '350' } }),
        auBureau({ cible: '#lines tr:first-child select[data-k="vatRate"]', cote: 'dessous', titre: 'L\'unité et la TVA de la ligne', eclairer: '#lines tr:first-child select[data-k="unit"]',
          texte: 'L\'unité s\'imprime à côté de la quantité : la pièce, l\'heure, le mètre carré… La TVA vient de ton catalogue, sinon de tes Réglages, et chaque ligne a la sienne. Ce que tu prends au catalogue apporte les deux. En cas de doute sur un taux, À VÉRIFIER\u2060 avec ton comptable.' }),
        ...lignesAuDoigt(),
        { cible: '#totals', cote: 'gauche', titre: 'Les totaux', texte: 'Hors taxe, TVA, total : tout suit ce que tu tapes, ligne par ligne. Rien à calculer. Dessous, la <b>marge estimée</b> retire le coût de revient de chaque ligne (celui de ton catalogue) : c\'est pour toi, elle ne s\'imprime pas.' },
        // 10.14.1 — les deux panneaux sous les lignes, que la visite laissait seuls (vu au guide).
        { cible: '#p-pj', cote: 'dessus', titre: 'Les pièces jointes', facultatif: true,
          texte: 'Le bon de commande du client, une photo du chantier, le devis signé scanné : glisse-les dans le cadre (ou clique dedans) : ils se rangent avec ce devis. Le fichier se range avec la pièce (ton original ne bouge pas), et la pièce porte un 📎 dans les listes. Rien ne s\'imprime sur le devis.' },
        { cible: '#notes', cote: 'dessus', titre: 'Les notes',
          texte: 'Un texte libre <b>imprimé</b> sur le devis : délai d\'intervention, matériel non compris, conditions particulières. Les phrases que tu réutilises s\'enregistrent en « textes prédéfinis » dans le Catalogue, pour les insérer en un clic.' },
        { cible: ['#view .preview', '#ed-grand', '#pv-toggle'], cote: 'gauche', titre: 'L\'aperçu', get texte() { return `${auDoigt() ? 'Le' : 'À droite, le'} document <b>tel que ton client le recevra</b>, mis à jour à chaque ${auDoigt() ? 'changement' : 'frappe'}. Le repère « 1 page » dit combien de feuilles il fera une fois imprimé, et « Aperçu », en haut (ou un ${auDoigt() ? 'doigt' : 'clic'} sur l\'image), l\'ouvre en grand pour le relire avant de l\'envoyer.`; } },
        { cible: '#save', cote: 'dessous', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le devis reçoit son numéro. Tu pourras encore le modifier tant qu\'il n\'est pas accepté.',
          action: 'Clique sur <b>« Enregistrer le devis »</b>.', fait: () => /^#\/doc\/(?!new)/.test(hash()), essai: { clic: true } }
      ]
    });

    visite({
      // (plateforme) Faire une facture sans devis, pas à pas (retour de Skander, 05/10/2026 : « l'assistant ne guide pas
      // pour une facture, il le fait pour un devis »). La v10 n'avait que « Faire un devis », puis « Transformer un devis en
      // facture » et « Émettre une facture », qui demandent une pièce déjà là : depuis « + Nouvelle facture », rien. Elle
      // finit sur le brouillon enregistré : émettre prend un numéro qui ne se reprend pas, c'est le geste de la visite
      // « Émettre une facture », proposée à la suite. Dans l'éditeur, seulement sur une facture NEUVE.
      id: 'premiere-facture', theme: 'ventes', type: 'faire', duree: '5 min', page: '#/factures', pages: ['factures', 'dashboard', 'doc'],
      surLaPage: cle => cle !== 'doc' || /^#\/doc\/new\/facture/.test(hash()),
      titre: 'Faire une facture',
      resume: 'Du client à l\'aperçu : les lignes, les prix, la TVA, la retenue, le timbre, et le brouillon enregistré, prêt à émettre.',
      mots: ['facture', 'facturer', 'faire une facture', 'nouvelle facture', 'premiere facture'],
      suite: ['emettre', 'envoyer'],
      // Une facture de plus dans tes pièces : sans « Garder le brouillon », elle n'existe nulle part.
      mesure: () => nbType('facture'), preuve: n0 => nbType('facture') > n0,
      get echec() { return `La facture n'a pas été enregistrée : sans « ${GARDER()} », elle n'existe nulle part.`; },
      bravo: 'Ta facture est prête',
      get conclusion() { return `Elle est enregistrée en brouillon : tu peux encore tout y changer. Quand elle est juste, <b>« ${EMETTRE()} »</b> lui donne son numéro définitif — la visite « Émettre une facture » te montre ce geste.`; },
      etapes: [
        { page: '#/factures', cible: ['.vide-utile .btn-primary', '.page-head #new', '.sb-feuille button[data-titre="Facture"]', '.sb-feuille button[data-titre="Note d\'honoraires"]', PLUS_CREER], cote: 'dessous', faire: 'clic',
          si: () => !/^#\/doc\/new\/facture/.test(hash()),
          titre: 'Nouvelle facture', texte: 'Une facture réclame le paiement de ce que tu as vendu ou fait. Elle naît en brouillon : tu la relis avant de l\'émettre.',
          get action() { return auDoigt() ? 'Touche le <b>« + »</b>, en bas de l\'écran, puis <b>« Facture »</b>.' : 'Clique sur {bouton}.'; }, fait: () => /^#\/doc\/new\/facture/.test(hash()), essai: { clic: true } },
        { cible: ['#ed-pourqui', '#ed-client', combo('clientId')], cote: 'droite', faire: 'valeur', choix: true, bouton: 'C\'est fait',
          titre: 'Choisis le client', texte: 'Clique dans la liste, tape les premières lettres de son nom, et choisis-le. S\'il n\'existe pas encore, « + Nouveau client » en bas de la liste le crée sans quitter la facture.',
          action: 'Choisis ton client dans la liste.', fait: () => !!valeur('input[name="clientId"]'), essai: { combo: 1 } },
        etapeTaux('#rate-field'),
        // (plateforme, lot débutant 2) 25 étapes : trop long (vu à la souris). L'objet garde son étape, la retenue et le timbre
        // aussi (ils changent ce que le client paie) ; les autres cases de l'en-tête se lisent ensemble, chacune avec sa bulle.
        { cible: 'input[name="subject"]', cote: 'dessous', faire: 'valeur',
          titre: 'L\'objet', texte: 'Une ligne qui dit ce que la facture règle : ton client la lira en premier.',
          action: 'Écris l\'objet de la facture, puis clique sur <b>« C\'est fait »</b>.', essai: { taper: 'Réfection de la vitrine' } },
        { get cible() { return auDoigt() ? ['#ed-puces', '#f-head'] : '#f-head'; }, liste: '.datefield .d-txt, input[name="reference"], [data-combo="projectId"] .combo-btn, select[name="lang"], select[name="currency"], input[name="discountRate"]', titre: 'Les autres cases',
          texte: 'Elles ont toutes déjà une valeur, ou sont facultatives : la date (c\'est elle qui range la facture dans le mois de ta TVA) et l\'échéance, la référence de ton client, une affaire, la langue, la devise, une remise. Change-les seulement si tu en as besoin.' },
        Object.assign(etapeTaux('#rate-field'), {
          texte: 'Cette facture est maintenant dans une autre devise que le dinar. Le taux dit combien vaut <b>une unité</b> de cette devise en dinars : c\'est lui qui convertit la facture dans ta comptabilité et ta TVA. <b>Il est obligatoire.</b>',
          si: () => { const e = $('#rate-field:not([hidden]) input[name="exchangeRate"]'); return !!e && e.getClientRects().length > 0 && !(Number(String(e.value || '').replace(',', '.')) > 0); }
        }),
        { cible: ['#view [data-etq="rs"]', '#view select[name="withholdingRate"]'], cote: 'dessous', titre: 'La retenue à la source',
          texte: 'Certains clients — les sociétés, l\'État — gardent une part de ta facture et la versent au fisc à ta place : tu ne reçois que le net, et ils te remettent une attestation. Si ce client le fait, choisis son taux ; sinon, « Aucune ». <b>À VÉRIFIER\u2060</b> avec ton comptable.' },
        { cible: ['#view [data-etq="timbre"]', '#view label:has(> input[name="applyStamp"])'], cote: 'dessous', titre: 'Le timbre fiscal',
          texte: 'Chaque facture porte un timbre fiscal, ajouté au total et compté à part dans ta déclaration. Un client exonéré (exportateur, secteur public…) le voit retiré d\'office. <b>À VÉRIFIER\u2060</b> avec ton comptable.' },
        // 1.166.2 — la facture de la charte n'a aucune ligne avant la barre d'ajout : la visite y fait
        // ajouter la première (Entrée), sinon « La désignation » visait une case qui n'existe pas (perdue).
        auBureau({ si: () => !!$('#ed-ajout'), cible: '#ed-ajout', cote: 'dessous', faire: 'valeur', titre: 'Ajouter une ligne',
          texte: 'Tape ce que tu vends : SkanFact te propose ce qui ressemble dans ton catalogue, avec son prix. <b>Entrée</b> ajoute l\'article choisi, ou une ligne libre avec ce que tu as tapé.',
          action: 'Tape ce que tu factures, puis appuie sur <b>Entrée</b>.', fait: () => !!$('#lines tr:first-child input[data-k="label"]') }),
        auBureau({ si: () => !$('#ed-ajout'), cible: ['#cat-pick .combo-btn', '#add-line'], cote: 'dessus', titre: 'Ajouter une ligne', eclairer: '#lines tr:first-child input[data-k="label"]',
          texte: '« Ajouter depuis le catalogue » reprend une prestation ou un article déjà décrit, avec son prix. « + Ligne vide » en crée une à la main. Tu peux aussi taper directement dans la désignation (la case éclairée plus bas) : SkanFact te propose ce qui ressemble dans ton catalogue.' }),
        auBureau({ cible: '#lines tr:first-child input[data-k="label"]', cote: 'dessous', faire: 'valeur',
          titre: 'La désignation', texte: 'Ce que tu factures, en quelques mots. « + description » sous la case ajoute une phrase plus longue.',
          action: 'Écris la désignation de la première ligne.', essai: { taper: 'Pose de vitrage' } }),
        auBureau({ cible: '#lines tr:first-child input[data-k="qty"]', cote: 'dessous', faire: 'valeur',
          titre: 'La quantité', texte: 'Des heures, des pièces, un forfait : l\'unité se choisit juste à côté.',
          action: 'Indique la quantité.', fait: () => Number(valeur('#lines tr:first-child input[data-k="qty"]')) > 0, essai: { taper: '2' } }),
        auBureau({ cible: '#lines tr:first-child input[data-k="unitPrice"]', cote: 'dessous', faire: 'valeur',
          titre: 'Le prix unitaire hors taxe', texte: 'Le prix d\'une unité, <b>hors TVA</b>. La TVA, le timbre et le total se calculent tout seuls.',
          action: 'Tape le prix unitaire HT.', fait: () => Number(valeur('#lines tr:first-child input[data-k="unitPrice"]')) > 0, essai: { taper: '350' } }),
        auBureau({ cible: '#lines tr:first-child select[data-k="vatRate"]', cote: 'dessous', titre: 'L\'unité et la TVA de la ligne', eclairer: '#lines tr:first-child select[data-k="unit"]',
          texte: 'L\'unité s\'imprime à côté de la quantité : la pièce, l\'heure, le mètre carré… La TVA vient de ton catalogue, sinon de tes Réglages, et chaque ligne a la sienne. Ce que tu prends au catalogue apporte les deux. En cas de doute sur un taux, À VÉRIFIER\u2060 avec ton comptable.' }),
        ...lignesAuDoigt({ vendre: 'ce que tu factures', essai: 'Pose de vitrage' }),
        { cible: '#totals', cote: 'gauche', titre: 'Les totaux',
          texte: 'Hors taxe, TVA, timbre, total, et le <b>net à payer</b> (la retenue déduite) : tout suit ce que tu tapes, ligne par ligne. Rien à calculer.' },
        { cible: '#notes', cote: 'dessus', titre: 'Les notes',
          texte: 'Un texte libre <b>imprimé</b> sur la facture : conditions de paiement, RIB à rappeler, remerciement. Les phrases que tu réutilises s\'enregistrent en « textes prédéfinis » dans le Catalogue.' },
        { cible: ['#view .preview', '#ed-grand', '#pv-toggle'], cote: 'gauche', titre: 'L\'aperçu',
          get texte() { return `${auDoigt() ? 'La' : 'À droite, la'} facture <b>telle que ton client la recevra</b>, mise à jour à chaque ${auDoigt() ? 'changement' : 'frappe'}. Le repère « 1 page » dit combien de feuilles elle fera une fois imprimée, et « Aperçu », en haut (ou un ${auDoigt() ? 'doigt' : 'clic'} sur l\'image), l\'ouvre en grand pour la relire.`; } },
        { cible: '#save', cote: 'dessous', faire: 'clic',
          titre: 'Garder le brouillon', get texte() { return `La facture est gardée, sans numéro : tu peux encore tout y changer. « ${EMETTRE()} », juste ${auDoigt() ? 'à côté' : 'au-dessus'}, lui donnera son numéro définitif — ce n'est pas le geste de cette visite.`; },
          get action() { return `Clique sur <b>« ${GARDER()} »</b>.`; }, fait: () => /^#\/doc\/(?!new)/.test(hash()), essai: { clic: true } }
      ]
    });

    visite({
      // La pièce OUVERTE d'abord (un devis, une facture ou un avoir émis), sinon un devis (10.14.1).
      id: 'envoyer', theme: 'ventes', type: 'faire', duree: '1 min', page: () => ctx.premier('pieceAEnvoyer'),
      pages: ['devis', 'factures', 'doc'], surLaPage: surLaPiece('doc', 'pieceAEnvoyer'),
      titre: 'Envoyer un devis ou une facture',
      resume: 'Le message est prêt dans ta messagerie, avec le lien de la pièce : tu relis, tu envoies.',
      mots: ['envoyer', 'mail', 'email', 'pdf', 'client'],
      suite: ['devis-facture'],
      si: () => !!ctx.premier('pieceAEnvoyer'),
      manque: { texte: 'Il te faut d\'abord un devis à envoyer.', visite: 'premier-devis' },
      // SkanFact PRÉPARE le message ; c'est ta messagerie qui l'envoie. La fin le dit tel quel, et ne
      // félicite qu'un envoi noté sur la pièce (10.14.1) — « Annuler » ferme aussi la fenêtre.
      mesure: () => envois(), but: n0 => envois() > n0 && aucuneFenetre(),
      echec: 'L\'envoi n\'est pas noté — c\'est « Je l\'ai envoyé », une fois le message parti de ta messagerie, qui le note. La pièce n\'a pas changé.',
      bravo: 'C\'est envoyé, et noté',
      conclusion: 'Le message est parti de ta messagerie (pour une facture ou un avoir émis, avec le lien de la pièce ; sans pièce jointe), et la pièce est notée envoyée ; quand ton client répond à un devis, note sa réponse depuis le menu « Actions » de la liste, ou facture directement.',
      etapes: [
        // 10.14.0 — sur un devis déjà envoyé, l'envoi n'est plus l'étape suivante : il vit dans
        // « ⋯ » (la barre tient ainsi sur une rangée). La visite ouvre d'abord le menu. (1.390.389) Elle le nommait « Plus ▾ »,
        // qu'aucun bouton ne porte : au téléphone, « Plus » est l'onglet du bas de l'écran.
        { page: () => ctx.premier('pieceAEnvoyer'), cible: ['#email', '#more-btn'], cote: 'dessous', faire: 'clic',
          titre: 'Envoyer par mail', texte: 'Le grand bouton de la pièce quand c\'est l\'étape suivante ; sinon, le geste attend dans le menu de ses autres actions.',
          action: () => ($('#more-list #email') ? TROIS_POINTS : 'Clique sur {bouton}.'), fait: () => !aucuneFenetre() || menuOuvert(), essai: { clic: true } },
        { si: () => aucuneFenetre() && !!$('#more-list #email'), cible: ['.row-menu [data-act="email"]', '#email'], cote: 'gauche', faire: 'clic',
          titre: 'Le message se prépare', texte: 'SkanFact prépare le mail dans ta messagerie, avec un texte poli (que tu changes dans Réglages → E-mails) ; pour une facture ou un avoir émis, avec le lien de la pièce.',
          // Fait quand une fenêtre s'ouvre : « Annuler » dans la question qui suit y ramène (10.14.1).
          // (essai sur la production) Le bouton s'appelle « Envoyer le devis » (le grand geste de la pièce), « E-mail » ou
          // « Envoyer par e-mail… » selon la pièce : la bulle nomme celui qu'elle montre.
          action: 'Clique sur {bouton}.', fait: () => !aucuneFenetre(), essai: { clic: true } },
        // Deux questions peuvent précéder la fenêtre d'envoi (10.14.0) : l'exemple le rappelle avant
        // tout envoi, et un Mac demande sa messagerie la toute première fois. Sans ces étapes, la
        // bulle « Relis avant d'envoyer » décrivait un destinataire et un objet à côté d'une question
        // qui n'en porte aucun.
        { si: () => !!$('#demo-q'), cible: '#modal-root .modal #b', zone: '#modal-root .modal', cote: 'gauche', faire: 'clic',
          titre: 'Des données d\'exemple', texte: 'Avant tout envoi depuis l\'exemple, SkanFact te le rappelle : ces clients et leurs adresses sont inventés.',
          action: 'Pour la visite, <b>« Continuer quand même »</b> : rien ne part tant que tu n\'as pas cliqué sur Envoyer dans ta messagerie.',
          fait: () => !$('#demo-q') && !aucuneFenetre(), essai: { clic: true } },
        { si: () => !!$('#msg-choix'), cible: '#msg-choix', zone: '#modal-root .modal', cote: 'gauche', faire: 'clic',
          titre: 'Ta messagerie', texte: 'La toute première fois seulement : Mail, qui joint le PDF tout seul, ou ta messagerie habituelle. Tu pourras changer d\'avis dans Réglages → E-mails.',
          action: 'Choisis celle avec laquelle tu écris.', fait: () => !$('#msg-choix'), essai: { clic: true } },
        { cible: '#modal-root .modal', cote: 'gauche', titre: 'Relis avant d\'envoyer',
          texte: '<b>Destinataire</b> : l\'adresse de la fiche du client (corrige-la ici, elle se retiendra). <b>Objet</b> et <b>message</b> : un texte poli, rempli avec le numéro, le montant et l\'échéance — change ce que tu veux. Pas de pièce jointe (un navigateur ne sait pas en joindre) : pour une facture ou un avoir émis, <b>Ajouter le lien de la pièce</b> la montre à ton client telle que tu l\'imprimes.' },
        { cible: '#modal-root .modal #ok', cote: 'dessus', faire: 'clic',
          titre: 'Ouvrir ta messagerie', texte: 'Ta messagerie s\'ouvre avec le message tout prêt. <b>Rien ne part tant que tu n\'as pas cliqué sur « Envoyer » dans ta messagerie</b> : tu peux encore tout relire.',
          action: 'Clique sur {bouton}.', fait: () => aucuneFenetre() || fenetre('est-il parti'), essai: { clic: true } },
        messageParti()
      ]
    });

    visite({
      id: 'devis-facture', theme: 'ventes', type: 'faire', duree: '2 min', page: () => ctx.premier('devisAFacturer'),
      pages: ['devis', 'doc'], surLaPage: surLaPiece('doc', 'devisAFacturer'),
      titre: 'Transformer un devis en facture',
      resume: 'Le client a dit oui : la facture se fabrique sans rien ressaisir.',
      mots: ['facturer', 'transformer', 'convertir', 'devis accepte', 'facture'],
      suite: ['emettre', 'encaisser'],
      si: () => !!ctx.premier('devisAFacturer'),
      manque: { texte: 'Il te faut d\'abord un devis — accepté par ton client, de préférence.', visite: 'premier-devis' },
      // Une facture de plus : jugée à la FIN, pour que l'étape qui montre le brouillon se lise (10.14.1).
      mesure: () => nbType('facture'), preuve: n0 => nbType('facture') > n0,
      echec: 'Aucune facture n\'a été créée : le devis n\'a pas été facturé.',
      bravo: 'Ta facture est prête',
      get conclusion() { return `Elle est en brouillon : relis-la, puis <b>« ${EMETTRE()} »</b> lui donne son numéro définitif.`; },
      etapes: [
        { page: () => ctx.premier('devisAFacturer'), cible: ['#convert', '#bill-btn'], cote: 'dessous', faire: 'clic',
          titre: 'Facturer ce devis', texte: 'Client, lignes, prix : tout est repris. Tu peux aussi facturer un acompte d\'abord : « Facture d\'acompte… », juste à côté.',
          action: 'Clique sur {bouton}.', fait: () => /^#\/doc\/(new|[^/]+)/.test(hash()) && !!$('#issue'), essai: { clic: true } },
        { cible: '#issue', cote: 'dessous', titre: 'Le brouillon de facture',
          get texte() { return `Elle n'a pas encore de numéro : tu peux tout corriger. Quand elle est juste, <b>« ${EMETTRE()} »</b>.`; } }
      ]
    });

    visite({
      id: 'emettre', theme: 'ventes', type: 'faire', duree: '1 min', page: () => ctx.premier('factureBrouillon'),
      pages: ['factures', 'doc'], surLaPage: surLaPiece('doc', 'factureBrouillon'),
      titre: 'Émettre une facture',
      resume: 'Le numéro définitif, le verrou, et le récapitulatif avant.',
      mots: ['emettre', 'facture', 'numero', 'valider'],
      suite: ['encaisser', 'envoyer'],
      si: () => !!ctx.premier('factureBrouillon'),
      manque: { texte: 'Il te faut une facture en brouillon — transforme un devis accepté, ou crée une facture.', visite: 'premiere-facture' },
      // Une facture ÉMISE de plus — pas une fenêtre ouverte : la visite finissait sur le récapitulatif,
      // et félicitait une facture restée en brouillon (10.14.1).
      // (1.379.0, issue 14, ENTSOCLE-1) Le but se lit sur la PIÈCE, pas sur les fenêtres : en ligne, le serveur répond après
      // que le récapitulatif s'est fermé, et « l'envoyer par e-mail » ouvre une fenêtre de plus — la visite concluait « la
      // facture n'est pas émise » d'une facture numérotée, et poussait à la réémettre.
      mesure: () => emises('facture'), but: n0 => emises('facture') > n0,
      echec: 'La facture n\'est pas émise — c\'est « Émettre », dans le récapitulatif, qui la numérote et la fige. Elle reste en brouillon : tu peux encore tout y changer.',
      bravo: 'Ta facture est émise',
      conclusion: 'Elle a son numéro, elle compte dans ton chiffre d\'affaires et ta TVA, et elle ne se modifie plus : une erreur se corrigerait par un avoir.',
      etapes: [
        { page: () => ctx.premier('factureBrouillon'), cible: '#issue', cote: 'dessous', faire: 'clic',
          titre: 'Émettre', texte: 'Un récapitulatif s\'affiche d\'abord : à qui, quand, combien. C\'est le dernier moment pour relire.',
          get action() { return `Clique sur <b>« ${EMETTRE()} »</b>.`; }, fait: () => fenetre('mettre') || fenetre('Émettre'), essai: { clic: true } },
        { cible: '#modal-root .modal', cote: 'gauche', titre: 'Le récapitulatif',
          texte: 'Relis-le ligne par ligne : <b>le client</b> (c\'est à lui qu\'elle est due), <b>la date</b> (celle qui compte pour ta TVA du mois), <b>l\'échéance</b> (le jour où elle passera « en retard ») et <b>le net à payer</b>. S\'il manque quelque chose sur ta fiche — un RIB, un matricule —, un avertissement orange le dit ici, avant qu\'il soit trop tard.' },
        { si: () => !!$('#modal-root #num-suite'), cible: '#modal-root #num-suite', cote: 'gauche', facultatif: true, titre: 'Ta toute première facture ici',
          texte: 'Tu facturais déjà avant SkanFact ? Ce bouton fait suivre ta dernière facture, au lieu de repartir à 001 : une série de factures doit rester continue. Sinon, laisse-le.' },
        { cible: '#modal-root .modal #ok', cote: 'dessus', faire: 'clic',
          titre: 'Émettre', texte: 'La facture reçoit son <b>numéro définitif</b>, entre dans ton chiffre d\'affaires et ta TVA du mois, et <b>ne se modifie plus</b> : une erreur se corrigerait par un avoir. « Annuler » la laisse en brouillon.',
          action: 'Clique sur <b>« Émettre »</b>.', fait: () => pieceOuverteEmise(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'encaisser', theme: 'ventes', type: 'faire', duree: '1 min', page: () => ctx.premier('factureOuverte'),
      pages: ['factures', 'relances', 'dashboard', 'doc'], surLaPage: surLaPiece('doc', 'factureOuverte'),
      titre: 'Enregistrer un paiement',
      resume: 'Ton client a payé : le montant, le mode, la date — la facture suit toute seule.',
      mots: ['paiement', 'encaisser', 'regle', 'payee', 'virement', 'cheque'],
      suite: ['relancer', 'page-tresorerie'],
      si: () => !!ctx.premier('factureOuverte'),
      manque: { texte: 'Aucune facture n\'attend de paiement — émets d\'abord une facture.', visite: 'emettre' },
      mesure: () => paiements(), but: n0 => paiements() > n0 && aucuneFenetre(),
      bravo: 'Le paiement est noté',
      conclusion: 'La facture est passée à « payée » (ou « partielle »), et l\'argent est arrivé dans ta trésorerie — tout seul.',
      etapes: [
        { page: () => ctx.premier('factureOuverte'), cible: ['#pay', '#pay2'], cote: 'dessous', faire: 'clic',
          titre: 'Enregistrer un paiement', texte: 'Le reste à payer est proposé : tu n\'as souvent qu\'à valider.',
          action: 'Clique sur {bouton}.', fait: () => fenetre('aiement'), essai: { clic: true } },
        { cible: '#modal-root .modal input[name="amount"]', cote: 'droite', titre: 'Le montant', texte: 'Déjà rempli avec ce qui reste dû. Un paiement partiel ? Change-le.' },
        { cible: ['#modal-root .modal select[name="method"]', '#modal-root .modal [name="method"]'], cote: 'droite', titre: 'Le mode', texte: 'Virement, chèque, espèces… Il dit sur quel compte l\'argent arrive.', facultatif: true },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'La facture change de statut toute seule.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'relancer', theme: 'ventes', type: 'faire', duree: '2 min', page: '#/relances', pages: ['relances', 'factures', 'dashboard'],
      titre: 'Relancer un client',
      resume: 'Une facture en retard : le mail au bon ton, prêt à partir.',
      mots: ['relance', 'retard', 'impaye', 'rappel'],
      suite: ['encaisser'],
      si: () => !!ctx.premier('factureRetard'),
      manque: { texte: 'Aucune facture n\'est en retard — personne à relancer, tant mieux.' },
      // Une relance de plus, notée sur la facture — par mail ou par téléphone. La visite finissait sur le
      // menu ouvert et félicitait une relance que personne n'avait faite (10.14.1).
      mesure: () => relancesNotees(), but: n0 => relancesNotees() > n0 && aucuneFenetre(),
      echec: 'Aucune relance n\'est notée : c\'est « Je l\'ai envoyé » (ou « Noter l\'appel ») qui la note sur la facture.',
      bravo: 'Ta relance est notée',
      conclusion: 'Elle est notée sur la facture, avec son jour et son moyen : la prochaine passera au niveau suivant, avec un ton un peu plus ferme.',
      etapes: [
        { page: '#/relances', titre: 'Les relances', texte: 'Tes clients <b>en retard</b>, une ligne chacun, le plus gros montant d\'abord : ce qu\'il doit, depuis quand, ce que tu lui as déjà dit, et le <b>ton</b> du prochain message. Un rappel aimable, puis une relance ferme, puis la dernière relance.' },
        // Le premier client qui a une adresse ; sans aucune, le menu d'une ligne ouvre la même fenêtre, où elle se tape.
        { page: '#/relances', si: () => !!$(PAR_MAIL), cible: PAR_MAIL, cote: 'gauche', faire: 'clic',
          titre: 'Le message est prêt', texte: 'Il nomme toutes ses factures en retard, au bon ton. WhatsApp part de la même façon. Tu préfères appeler ? <b>« Appeler »</b> garde ce qu\'il a répondu, et la date qu\'il promet.',
          action: 'Clique sur <b>« E-mail »</b>.', fait: () => !aucuneFenetre(), essai: { clic: true } },
        { page: '#/relances', si: () => !$(PAR_MAIL) && aucuneFenetre(), cible: '#view table.list [data-rowmenu]', cote: 'gauche', faire: 'clic',
          titre: 'Le menu de la ligne', texte: 'Tout ce qu\'on peut faire pour un client en retard : le relancer, noter un appel, un paiement reçu, ou le mettre de côté.',
          action: 'Clique sur les <b>trois points</b> au bout d\'une ligne.', fait: () => !!$('.row-menu'), essai: { clic: true } },
        { si: () => !!$('.row-menu'), cible: '.row-menu [data-act="relancer-mail"]', zone: '.row-menu', cote: 'gauche', faire: 'clic',
          titre: 'Relancer par e-mail', texte: 'Le message est écrit au bon ton. Son adresse n\'est pas sur sa fiche : la fenêtre te la demande.',
          // Fait quand une fenêtre s'ouvre (la question de l'exemple, le choix de messagerie ou le mail) :
          // un menu refermé n'est pas une relance commencée.
          action: 'Clique sur <b>« Relancer par e-mail »</b>.', fait: () => !$('.row-menu') && !aucuneFenetre(), essai: { clic: true } },
        { si: () => !!$('#demo-q'), cible: '#modal-root .modal #b', zone: '#modal-root .modal', cote: 'gauche', faire: 'clic',
          titre: 'Des données d\'exemple', texte: 'Avant tout envoi depuis l\'exemple, SkanFact te le rappelle : ces clients et leurs adresses sont inventés.',
          action: 'Pour la visite, <b>« Continuer quand même »</b> : rien ne part tant que tu n\'as pas cliqué sur Envoyer dans ta messagerie.',
          fait: () => !$('#demo-q') && !aucuneFenetre(), essai: { clic: true } },
        { si: () => !!$('#msg-choix'), cible: '#msg-choix', zone: '#modal-root .modal', cote: 'gauche', faire: 'clic',
          titre: 'Ta messagerie', texte: 'La toute première fois seulement : Mail, qui joint le PDF tout seul, ou ta messagerie habituelle.',
          action: 'Choisis celle avec laquelle tu écris.', fait: () => !$('#msg-choix'), essai: { clic: true } },
        { si: () => !!$('#modal-root #rgf'), cible: '#modal-root .modal', cote: 'gauche', titre: 'Relis ta relance',
          texte: 'Le texte suit le ton choisi, avec le numéro, le montant et le retard. Adoucis-le si tu connais bien le client : c\'est ton nom qui signe.' },
        { si: () => !!$('#modal-root #rgf'), cible: '#modal-root .modal #ok', cote: 'dessus', faire: 'clic',
          titre: 'Envoyer la relance', texte: 'La relance s\'ouvre dans ta messagerie : c\'est là que tu l\'envoies.',
          action: 'Clique sur {bouton}.', fait: () => aucuneFenetre() || fenetre('est-il parti'), essai: { clic: true } },
        messageParti('La relance <b>se note alors sur la facture</b> : la prochaine passera au niveau suivant.')
      ]
    });

    visite({
      id: 'avoir', theme: 'ventes', type: 'faire', duree: '1 min', page: () => ctx.premier('factureEmise'),
      pages: ['factures', 'doc'], surLaPage: surLaPiece('doc', 'factureEmise'),
      titre: 'Corriger une facture par un avoir',
      resume: 'Une facture émise ne se modifie pas : un avoir la corrige.',
      mots: ['avoir', 'corriger', 'annuler', 'erreur', 'remise', 'retour'],
      si: () => !!ctx.premier('factureEmise'),
      manque: { texte: 'Il te faut une facture émise — c\'est elle que l\'avoir corrige.', visite: 'emettre' },
      // Un avoir de plus, enregistré : la visite s'arrêtait sur l'avoir tout juste ouvert, jamais
      // enregistré, et disait « L'avoir est prêt » (10.14.1). Elle s'arrête au BROUILLON : l'émettre est
      // un geste irréversible qui se décide en relisant, pas dans une visite.
      mesure: () => nbType('avoir'), preuve: n0 => nbType('avoir') > n0,
      get echec() { return `L'avoir n'a pas été enregistré : sans « ${GARDER()} », il n'existe nulle part et la facture n'est pas corrigée.`; },
      bravo: 'Ton avoir est enregistré',
      conclusion: 'Il est en brouillon, sans numéro : relis-le, puis « Émettre l\'avoir » lui donne son numéro définitif. C\'est à ce moment-là qu\'il retire ce qu\'il faut de ton chiffre d\'affaires et de ta TVA — et, une fois émis, il ne se modifie plus.',
      etapes: [
        // (1.390.389) Le bandeau « Émise » peut céder sa place (dans l'exemple, à celui d'El Fatoora) : l'avoir attend alors dans
        // le menu « ⋯ », et le guide n'éclairait rien.
        { page: () => ctx.premier('factureEmise'), cible: ['#lock-credit', '#more-btn'], cote: 'dessous', faire: 'clic',
          titre: 'Corriger par un avoir', texte: 'Une facture émise ne se modifie jamais : ton client l\'a reçue, et elle compte déjà dans ta TVA. On la corrige par un <b>avoir</b>, une pièce qui retire ce qu\'il faut.',
          action: () => ($('#lock-credit') ? 'Clique sur {bouton}.' : TROIS_POINTS), fait: () => avoirNeuf() || menuOuvert(), essai: { clic: true } },
        { si: () => !avoirNeuf() && !$('#lock-credit'), cible: ['.row-menu [data-act="avoir"]', '#credit'], cote: 'gauche', faire: 'clic',
          titre: 'Créer l\'avoir', texte: 'Il reprend les lignes de la facture : tu gardes ce qu\'il faut retirer.',
          action: 'Clique sur {bouton}.', fait: avoirNeuf, essai: { clic: true } },
        { cible: ['#ed-tel-l', '#lines'], cote: 'dessus', titre: 'Ce que l\'avoir retire',
          texte: 'Il reprend <b>toutes</b> les lignes de la facture. Garde ce qu\'il faut annuler : tout, pour une facture faite par erreur ; une ligne ou une quantité, pour un retour ou un geste commercial. Retire le reste.' },
        { cible: '#view input[name="creditReason"]', cote: 'dessous', facultatif: true, titre: 'Le motif',
          texte: 'Une erreur de facturation, une remise commerciale, un retour de marchandise : il s\'imprime sur l\'avoir, et ton client comme ton comptable sauront pourquoi.' },
        { cible: '#save', cote: 'dessous', faire: 'clic',
          titre: 'Garder le brouillon', texte: 'L\'avoir est gardé <b>en brouillon</b> : il n\'a pas encore de numéro et tu peux encore tout y changer. Rien ne bouge dans ta TVA tant qu\'il n\'est pas émis.',
          action: 'Clique sur {bouton}.', fait: () => /^#\/doc\/(?!new)/.test(hash()), essai: { clic: true } }
      ]
    });

    visite({
      id: 'article', theme: 'fichiers', type: 'faire', duree: '2 min', page: '#/catalogue',
      // (plateforme, lot débutant 2) « Ajouter une prestation » à un commerçant qui vend des marchandises ; le prix TTC, celui
      // de l'étiquette, jamais montré ; la TVA et l'unité en deux étapes ; le coût du stock de départ laissé à 0 (vu à la souris,
      // une quincaillerie). La visite dit « ce que tu vends » : le bouton qu'elle montre porte le mot du métier.
      titre: 'Ajouter au catalogue ce que tu vends',
      resume: 'Un article ou une prestation, décrit une fois avec son prix : tes devis, tes factures et la caisse le reprennent d\'un clic.',
      mots: ['catalogue', 'prestation', 'article', 'prix', 'produit', 'service', 'ttc', 'marchandise'],
      suite: ['premier-devis'],
      mesure: () => nb('catalog'), but: n0 => nb('catalog') > n0 && aucuneFenetre(),
      bravo: 'C\'est dans ton catalogue',
      conclusion: 'Il est proposé dans chaque devis : « Ajouter depuis le catalogue », ou tape son nom dans une désignation.',
      etapes: [
        { page: '#/catalogue', avant: onglet('#cat-tabs', 'presta'), cible: ['.vide-utile .btn-primary', '.page-head #new'], cote: 'dessous', faire: 'clic',
          titre: 'Ajouter au catalogue', texte: 'Ce que tu vends, avec son prix : un article, une prestation.', action: 'Clique sur {bouton}.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal input[name="label"], #modal-root .modal input[name="name"]', cote: 'droite', faire: 'valeur',
          titre: 'Son nom', texte: 'Tel qu\'il s\'imprimera sur la ligne du devis, de la facture ou du ticket.', action: 'Tape son nom.', essai: { taper: 'Heure de main-d\'œuvre' } },
        { cible: '#modal-root .modal textarea[name="description"]', cote: 'droite', titre: 'Sa description',
          texte: 'Une précision qui s\'imprime sous la désignation, sur le devis et la facture : les dimensions, la matière, ce qui est compris. Elle se reprend à chaque devis — tu pourras encore la retoucher sur la pièce.' },
        { cible: '#modal-root .modal input[name="unitPrice"]', cote: 'droite', faire: 'valeur', eclairer: '#modal-root .modal #cat-ttc',
          titre: 'Son prix', texte: 'Le prix d\'une unité <b>hors TVA</b>. Tu connais plutôt le prix <b>TTC</b>, celui de l\'étiquette ? Tape-le dans « Prix TTC », juste à côté : le hors taxe se calcule tout seul.',
          action: 'Tape le prix hors taxe — ou le prix TTC, à côté.', essai: { taper: '45' } },
        { cible: '#modal-root .modal input[name="unitCost"]', cote: 'droite', faire: 'valeur', bouton: 'Suivant', facultatif: true,
          titre: 'Ce que ça te coûte', texte: 'Ce que tu paies toi-même pour une unité, hors taxe : le prix chez ton fournisseur, la matière, la sous-traitance. SkanFact en tire ta marge sur chaque devis. À zéro, la marge n\'est simplement pas calculée.',
          action: 'Tape ton coût — ou passe cette étape si tu ne le connais pas.', essai: { taper: '28' } },
        { cible: '#modal-root .modal select[name="vatRate"]', cote: 'droite', eclairer: '#modal-root .modal #cat-unit', titre: 'Sa TVA et son unité',
          texte: 'La TVA est proposée d\'après ton régime ; la plupart des ventes sont à 19 %, certaines à 7 ou 13 % — À VÉRIFIER\u2060 avec ton comptable. Si ton régime ne facture pas de TVA, tes pièces sortent à 0 % quoi qu\'il soit écrit ici. L\'unité, juste à côté, dit comment tu le comptes : la pièce, l\'heure, le kilo… Elle s\'imprime à côté de la quantité.' },
        { cible: '#modal-root .modal input[name="tracked"]', cote: 'droite', titre: 'Suivi en stock',
          texte: 'Pour une marchandise que tu achètes et revends : SkanFact compte ce qui entre et ce qui sort, et te prévient quand il en manque. Un service ne se stocke pas : pour une heure de travail, la case reste décochée.' },
        { cible: '#modal-root .modal input[name="serialized"]', cote: 'droite', titre: 'Les numéros de série',
          texte: 'Seulement pour du matériel que tu garantis à l\'unité (un appareil, un ordinateur) : chaque unité vendue garde son numéro et sa fin de garantie. Sinon, laisse la case décochée.' },
        { cible: '#modal-root .modal input[name="initialQty"]', cote: 'droite', si: stockOuvert,
          titre: 'Ce que tu as déjà', texte: 'La quantité que tu as aujourd\'hui sur l\'étagère. Les achats l\'augmenteront, les factures la diminueront.' },
        { cible: '#modal-root .modal input[name="initialCost"]', cote: 'droite', si: stockOuvert,
          titre: 'Ce qu\'il t\'a coûté', texte: 'Le prix d\'achat d\'une unité de ce stock de départ, hors taxe : c\'est lui qui donne sa valeur à ton stock, et le coût de ce que tu vendras. SkanFact y a mis ton coût de revient ; change-le si ce stock t\'a coûté autre chose.' },
        { cible: '#modal-root .modal input[name="minStock"]', cote: 'droite', si: stockOuvert,
          titre: 'Le seuil d\'alerte', texte: 'Quand le stock descend à ce nombre, SkanFact te le signale dans « À faire » : c\'est le moment de recommander. À zéro, rien ne te prévient avant la rupture.' },
        { cible: '#modal-root .modal input[name="location"]', cote: 'droite', si: stockOuvert,
          titre: 'Où il est rangé', texte: 'Une étagère, une réserve, un dépôt : pour le retrouver le jour de l\'inventaire.' },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Il rejoint ton catalogue : la prochaine fois, tu le choisis dans une liste au lieu de retaper son nom et son prix.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'fournisseur', theme: 'achats', type: 'faire', duree: '1 min', page: '#/fournisseurs',
      titre: 'Ajouter un fournisseur',
      resume: 'Celui qui te facture : son nom, son matricule, ses conditions.',
      mots: ['fournisseur', 'ajouter', 'nouveau'],
      suite: ['achat'],
      mesure: () => nb('suppliers'), but: n0 => nb('suppliers') > n0 && aucuneFenetre(),
      bravo: 'Ton fournisseur est enregistré',
      conclusion: 'Il est proposé dans chaque facture d\'achat.',
      etapes: [
        { page: '#/fournisseurs', cible: ['.vide-utile .btn-primary', '.page-head #new'], cote: 'dessous', faire: 'clic',
          titre: 'Nouveau fournisseur', texte: 'Un fournisseur, c\'est celui qui te facture : son nom et son matricule fiscal suffisent pour commencer. Tu pourras compléter sa fiche plus tard.', action: 'Clique sur {bouton}.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal input[name="name"]', cote: 'droite', faire: 'valeur',
          titre: 'Son nom', texte: 'Tel qu\'il apparaît sur ses factures.', action: 'Tape le nom du fournisseur.', essai: { taper: 'Quincaillerie du Centre' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le reste (matricule, conditions) peut attendre.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'achat', theme: 'achats', type: 'faire', duree: '3 min', page: '#/achats', pages: ['achats', 'fournisseurs', 'fournisseur'],
      titre: 'Saisir une facture d\'achat',
      resume: 'Le fournisseur, les lignes, la TVA récupérable.',
      mots: ['achat', 'facture fournisseur', 'depense', 'tva deductible', 'justificatif'],
      suite: ['regler'],
      // Un achat de plus : sans « Enregistrer », il ne compte nulle part (10.14.1).
      mesure: () => nb('purchases'), preuve: n0 => nb('purchases') > n0,
      echec: 'L\'achat n\'a pas été enregistré : sans « Enregistrer », il ne compte ni dans ta TVA récupérable, ni dans ce que tu dois.',
      bravo: 'Ton achat est enregistré',
      conclusion: 'Sa TVA compte dans ce que tu récupères ce mois-ci, et ce que tu dois au fournisseur est suivi dans « À payer ».',
      etapes: [
        { page: '#/achats', cible: ['.vide-utile .btn-primary', '.page-head #new'], cote: 'dessous', faire: 'clic',
          titre: 'Nouvelle facture d\'achat', texte: 'Pour une dépense du quotidien (carburant, fournitures), « + Dépense » est plus court.',
          action: 'Clique sur {bouton}.', fait: () => /^#\/achat\//.test(hash()), essai: { clic: true } },
        // (1.390.66) Une facture neuve demande d'abord « Comment arrive cette pièce ? » : le bouton du justificatif et le
        // formulaire n'existent qu'après ce choix. Sans cette étape, la visite sautait le justificatif (caché) et parlait du
        // fournisseur sous un écran qui ne le montrait pas. Facultative : une pièce qui arrive déjà remplie n'a pas ce choix.
        { cible: '#ac-main', cote: 'dessous', faire: 'clic', facultatif: true,
          titre: 'Comment arrive la pièce ?', texte: 'Le fichier d\'une e-facture se lit tout seul ; une facture papier ou un PDF se saisit à la main.',
          action: 'Clique sur « Saisir à la main ».', fait: () => !document.querySelector('#ac-arrivee'), essai: { clic: true } },
        { cible: '#attach-top', cote: 'dessous', titre: 'Le justificatif d\'abord', facultatif: true,
          texte: 'Joins la photo ou le PDF de la facture <b>avant</b> de saisir : tu recopies en la regardant, et ton comptable l\'aura.' },
        { cible: combo('supplierId'), cote: 'droite', faire: 'valeur', choix: true, bouton: 'C\'est fait',
          titre: 'Le fournisseur', texte: 'Choisis-le dans la liste. Nouveau ? « + Nouveau fournisseur » en bas de la liste.',
          action: 'Choisis le fournisseur.', fait: () => !!valeur('input[name="supplierId"]'), essai: { combo: 1 } },
        { cible: 'input[name="number"]', cote: 'dessous', titre: 'Son numéro', texte: 'Le numéro imprimé sur SA facture : il sert à la retrouver, et à éviter de la saisir deux fois.', facultatif: true },
        // (essai sur la production) « Les lignes » ne faisait que regarder : en suivant les bulles à la lettre, on arrivait à
        // « Enregistrer », qui répondait « Saisis au moins une ligne avec un montant ». Le guide fait écrire la ligne, puis
        // son prix, avant de montrer où elle va.
        // (1.390.430) Au téléphone, la première ligne attend déjà : on la touche, et sa feuille monte du bas.
        { si: auDoigt, cible: '#ac-tel-l [data-ac-l="0"]', cote: 'dessus', faire: 'clic', titre: 'La première ligne',
          texte: 'Une ligne par article ou par service. Touche-la : une feuille monte du bas de l\'écran pour l\'écrire.',
          action: 'Touche la ligne <b>« Ce que tu as acheté »</b>.', fait: () => !!$(T_LIGNE) || !!valeur(ACHAT_1 + 'input[data-k="label"]'), essai: { clic: true } },
        { si: auDoigt, cible: T_LIGNE + ' [data-tf-nom]', cote: 'dessous', faire: 'valeur',
          titre: 'Ce que tu as acheté', texte: 'Tel qu\'il est écrit sur la facture du fournisseur. SkanFact te propose ce qui ressemble dans ton catalogue.',
          action: 'Tape ce que tu as acheté.', essai: { taper: 'Cartons de lait' } },
        { si: auDoigt, cible: T_LIGNE + ' [data-tf="unitPrice"]', cote: 'dessus', faire: 'valeur',
          titre: 'Son prix', texte: 'Le prix unitaire <b>hors taxes</b>, tel qu\'il est écrit sur la facture ; la quantité est juste au-dessus. La TVA se calcule toute seule avec le taux de la ligne.',
          action: 'Tape le prix hors taxes.', fait: () => montantTape(T_LIGNE + ' [data-tf="unitPrice"]') > 0, essai: { taper: '23,450' } },
        { si: auDoigt, cible: T_LIGNE + ' [data-tf-dest]', zone: T_LIGNE + ' .tf-ch:has([data-tf-dest])', cote: 'dessus', titre: 'Où ça va',
          texte: 'Une <b>charge</b> (ce que tu consommes), du <b>stock</b> (ce que tu revends) ou une <b>immobilisation</b> (ce que tu gardes plusieurs années). La TVA de la ligne est récupérable, sauf si tu réponds « Non » juste dessous.' },
        { si: auDoigt, cible: T_LIGNE + ' [data-tf-ok]', cote: 'dessus', faire: 'clic', titre: 'Valider la ligne',
          texte: 'La ligne rejoint l\'achat. Touche-la plus tard pour la changer, ou ajoute la suivante avec « + Ligne libre ».',
          action: 'Touche <b>« Valider »</b>.', fait: () => !$(T_LIGNE) && !!valeur(ACHAT_1 + 'input[data-k="label"]'), essai: { clic: true } },
        auBureau({ cible: ACHAT_1 + 'input[data-k="label"]', cote: 'dessus', faire: 'valeur',
          titre: 'Ce que tu as acheté', texte: 'Une ligne par article ou par service, tel qu\'il est écrit sur la facture du fournisseur.',
          action: 'Tape ce que tu as acheté.', essai: { taper: 'Cartons de lait' } }),
        auBureau({ cible: ACHAT_1 + 'input[data-k="unitPrice"]', cote: 'dessus', faire: 'valeur',
          titre: 'Son prix', texte: 'Le prix unitaire <b>hors taxes</b>, tel qu\'il est écrit sur la facture ; la quantité est juste à côté. La TVA se calcule toute seule avec le taux de la ligne.',
          action: 'Tape le prix hors taxes.', fait: () => montantTape(ACHAT_1 + 'input[data-k="unitPrice"]') > 0, essai: { taper: '23,450' } }),
        auBureau({ cible: [ACHAT_1 + 'select[data-k="destination"]', '#b-lines tr:first-child'], cote: 'dessus', titre: 'Où ça va',
          texte: 'Une <b>charge</b> (ce que tu consommes), du <b>stock</b> (ce que tu revends) ou une <b>immobilisation</b> (ce que tu gardes plusieurs années). La TVA de chaque ligne est récupérable, sauf si tu décoches sa case.' }),
        { cible: '#save', cote: 'dessous', faire: 'clic', titre: 'Enregistrer', texte: 'Tant qu\'elle n\'est pas enregistrée, elle ne compte nulle part.',
          action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => /^#\/achat\/(?!new)/.test(hash()), essai: { clic: true } }
      ]
    });

    visite({
      id: 'regler', theme: 'achats', type: 'faire', duree: '1 min', page: '#/achats',
      titre: 'Régler un fournisseur',
      resume: 'Tu as payé : le montant, le mode, la date.',
      mots: ['regler', 'payer', 'fournisseur', 'reglement'],
      si: () => !!ctx.premier('achatDu'),
      manque: { texte: 'Tu ne dois rien à tes fournisseurs pour l\'instant — aucun achat n\'attend de règlement.', visite: 'achat' },
      // Un règlement de plus sur un achat — la visite finissait sur la fenêtre ouverte (10.14.1).
      mesure: () => reglements(), but: n0 => reglements() > n0 && aucuneFenetre(),
      echec: 'Aucun règlement n\'est noté — c\'est « Enregistrer », dans la fenêtre du règlement, qui le note. Ce que tu dois n\'a pas bougé.',
      bravo: 'Le règlement est noté',
      conclusion: 'Ce que tu dois au fournisseur a diminué d\'autant, et l\'argent est sorti du compte que tu as choisi : ta trésorerie le montre déjà.',
      etapes: [
        { page: '#/achats', cible: ['#pay-h', '.panel:has([data-payx])'], cote: 'dessous', titre: 'Ce que tu dois',
          texte: 'Le panneau <b>« À payer »</b> liste ce qui reste dû à tes fournisseurs, de l\'échéance la plus proche à la plus lointaine. Une ligne en retard se voit en premier.' },
        // (1.390.389) Au téléphone, la liste est faite de cartes, sans bouton : on règle depuis la pièce, au pied de l'écran.
        { page: '#/achats', si: () => auDoigt(), cible: '#list-wrap .la-carte:has(.la-c-b + .la-c-b)', cote: 'dessus', faire: 'clic',
          titre: 'La facture que tu as payée', texte: 'Chaque carte dit ce qu\'il reste à payer, et pour quand. Ouvre celle du fournisseur que tu viens de payer.',
          action: 'Touche une carte qui dit <b>« reste »</b>.', fait: () => /^#\/achat\/(?!new)/.test(hash()), essai: { clic: true } },
        { si: () => auDoigt(), cible: '#pay', cote: 'dessus', faire: 'clic',
          titre: 'Régler', texte: 'Virement, chèque, espèces : note-le ici, pour que ce que tu dois se mette à jour.',
          action: 'Touche {bouton}.', fait: () => fenetre('règlement'), essai: { clic: true } },
        { page: '#/achats', si: () => !auDoigt(), cible: '[data-payx]', cote: 'gauche', faire: 'clic',
          titre: 'Régler', texte: 'Tu as payé ce fournisseur (virement, chèque, espèces) : c\'est ici qu\'on le note, pour que ce que tu dois se mette à jour.',
          // (essai sur la production) La fenêtre s'appelle « Enregistrer un règlement · <numéro> » : attendue sous le nom
          // « Régler », elle passait pour une question posée par-dessus, et la visite se mettait en pause au lieu de la guider.
          action: 'Clique sur <b>« Régler »</b> au bout d\'une ligne.', fait: () => fenetre('règlement'), essai: { clic: true } },
        { cible: '#modal-root .modal input[name="amount"]', cote: 'droite', titre: 'Le montant',
          texte: 'Déjà rempli avec ce qui reste dû. Tu n\'as payé qu\'une partie ? Change-le : le reste restera dû, et visible.' },
        { cible: ['#modal-root .modal .pf-modes', '#modal-root .modal [name="accountId"]'], cote: 'droite', facultatif: true, titre: 'D\'où part l\'argent',
          texte: 'Le compte et le mode : c\'est ce qui dit de quel compte l\'argent sort — ta banque ou ta caisse. La date est celle de ton paiement.' },
        { cible: '#modal-root .modal #ok', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le règlement se note sur l\'achat, et sort de ta trésorerie.',
          action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'justificatif', theme: 'achats', type: 'faire', duree: '1 min', page: () => ctx.premier('achatSansJustif'),
      pages: ['achats', 'achat'], surLaPage: surLaPiece('achat', 'achatSansJustif'),
      titre: 'Joindre un justificatif, et le retrouver',
      resume: 'La photo ou le PDF d\'une facture d\'achat : en cas de contrôle, ni la charge ni la TVA ne tiennent sans lui.',
      mots: ['justificatif', 'piece jointe', 'photo', 'scan', 'pdf', 'fichier', 'joindre', 'trombone', 'retrouver'],
      si: () => !!ctx.premier('achatSansJustif'),
      manque: { texte: 'Il te faut d\'abord une facture d\'achat.', visite: 'achat' },
      suite: ['repondre-comptable'],
      bravo: 'Tu sais joindre un justificatif',
      conclusion: 'SkanFact le garde dix ans avec tes données : il se retrouve depuis l\'achat, qui porte un 📎 dans la liste.',
      etapes: [
        // (essai sur la production) La bulle montrait « Justificatif », le bouton à l'œil du haut, qui se lit « voir » : un
        // débutant attendait un aperçu et restait devant. Elle montre « Joindre la pièce » (le bandeau ambre) ou « Joindre »
        // (la frise), qui disent ce qu'ils font ; l'œil reste le dernier recours.
        { page: () => ctx.premier('achatSansJustif'), cible: ['#ac-band-justif [data-frise="attach-top"]', '#ed-frise [data-frise="attach-top"]', '#attach-top'], cote: 'dessous', faire: 'clic',
          titre: 'Joindre le justificatif', texte: 'La photo ou le PDF de la facture du fournisseur. En cas de contrôle, ni la charge ni la TVA ne tiennent sans lui, et c\'est la première chose que ton comptable réclame.',
          action: 'Clique sur {bouton}, puis choisis le fichier.', fait: () => !!$('#attachments [data-open]'), essai: { clic: true } },
        { si: () => !!$('#attachments [data-open]'), cible: '.panel:has(> #attachments)', cote: 'dessus', titre: 'Où il est rangé',
          texte: 'SkanFact en garde une <b>copie</b> à côté de tes données : ton original ne bouge pas. Le nom ouvre le fichier ; le menu <b>« ⋯ »</b> de sa ligne l\'ouvre, le télécharge ou retire la copie. Et ton comptable le voit avec son achat, sans que tu le lui envoies.' },
        // (1.390.389) Les cartes du téléphone n'ont pas de trombone : la puce « À justifier » rassemble les pièces qui en manquent.
        { page: '#/achats', si: () => auDoigt(), cible: '#lf-puces [data-tst="sans justificatif"]', cote: 'dessous', titre: 'Celles qui en manquent',
          texte: 'La puce <b>« À justifier »</b> ne garde que les achats sans justificatif : ce sont ceux que ton comptable te réclamera.' },
        { page: '#/achats', si: () => !auDoigt(), cible: '#list-wrap table.list', cote: 'dessus', titre: 'Le trombone',
          texte: 'Dans la liste des achats, 📎 marque ceux qui ont leur justificatif — survole-le pour lire le nom du fichier. Ceux qui n\'en ont pas sont ceux que ton comptable te réclamera : le filtre <b>« Sans justificatif »</b> les rassemble.' },
        { page: '#/achats', cible: '#q', cote: 'dessous', titre: 'Le retrouver par son nom',
          get texte() { return `Tape un morceau du nom du fichier (quittance, steg, facture de mars…) dans la recherche de la liste${auDoigt() ? '' : ', ou n\'importe où avec <b>Ctrl K</b>'} : la pièce qui le porte remonte, et un ${auDoigt() ? 'toucher' : 'clic'} l'ouvre sur ses pièces jointes.`; } }
      ]
    });

    visite({
      id: 'envois', theme: 'reglages', type: 'faire', duree: '1 min', page: '#/parametres',
      titre: 'Régler l\'envoi de mes mails',
      resume: 'Ta messagerie, tes modèles de messages, l\'adresse de ton comptable.',
      mots: ['mail', 'email', 'messagerie', 'modele', 'envoi', 'message', 'outlook', 'gmail'],
      suite: ['relier-comptable', 'envoyer'],
      bravo: 'Tu sais où se règlent tes envois',
      conclusion: 'Chaque envoi se prépare dans ta messagerie, pièce jointe comprise : tu relis, et tu envoies. Rien ne part sans toi.',
      etapes: [
        { page: '#/parametres', avant: onglet('#set-tabs', 'emails'), cible: '#p-modeles', cote: 'dessus', titre: 'Tes modèles de messages',
          texte: 'SkanFact prépare chaque message dans ta messagerie, avec le lien de la pièce : tu relis, et tu envoies. Rien ne part sans toi. L\'objet et le texte proposés — devis, facture, relances — se changent ici ; <b>{numero}</b>, <b>{client}</b>, <b>{montant}</b>… se remplacent tout seuls.' },
        { page: '#/parametres', avant: onglet('#set-tabs', 'comptable'), cible: '#p-comptable', cote: 'dessus', titre: 'L\'adresse de ton comptable',
          texte: '« Envoyer au comptable » s\'en sert pour tes journaux et ta balance.' }
      ]
    });

    visite({
      id: 'declarer-mois', theme: 'compta', type: 'faire', duree: '3 min', page: '#/compta',
      titre: 'Préparer ma déclaration du mois',
      resume: 'Ce que tu verses, d\'où ça vient, et les cases à recopier sur le site des impôts.',
      mots: ['declaration', 'declarer', 'deposer', 'mensuelle', 'tva', 'impots', 'verser', 'recopier'],
      si: () => !!ctx.premier('moisADeclarer'),
      manque: { texte: 'Aucune déclaration n\'attend : ton dernier mois est déjà noté déclaré, ou ton cabinet s\'en charge.' },
      // Notée déposée pour de bon : une ligne de plus parmi les déclarations déposées.
      mesure: () => (data().fiscalFilings || []).length, but: n0 => (data().fiscalFilings || []).length > Number(n0 || 0) && aucuneFenetre(),
      echec: 'La déclaration n\'est pas notée — c\'est « Marquer déposée », une fois le dépôt fait, qui la note.',
      bravo: 'Ta déclaration est notée',
      conclusion: 'Quand tu l\'as payée, « Noter le paiement » range la somme dans ta Trésorerie. Puis le bouton vert devient « Clôturer ».',
      etapes: [
        { page: '#/compta', avant: onglet('#c-tabs', 'mois'), cible: '#cm-verser', cote: 'dessus', titre: 'Ce que tu verses',
          texte: 'Un seul montant et sa date limite. Dessous, <b>chaque ligne dit d\'où elle vient</b> : ta TVA, tes timbres, ce que tu as retenu, les impôts sur les salaires.' },
        { page: '#/compta', cible: '#cm-verifier', cote: 'dessus', facultatif: true, titre: 'Ce qui manque',
          texte: 'Un brouillon oublié, un achat sans facture : ce qui change ta déclaration est ici, avec le bouton pour le régler. Rien ne te bloque.' },
        { page: '#/compta', cible: '#cm-geste', cote: 'dessous', faire: 'clic', titre: 'Préparer la déclaration',
          texte: 'Le bouton vert est toujours l\'étape qui suit.', action: 'Clique sur {bouton}.', fait: () => fenetre('Ta déclaration'), essai: { clic: true } },
        { cible: '#modal-root .modal .cm-d section', cote: 'dessous', titre: 'Les cases, dans l\'ordre du formulaire',
          texte: 'Touche un chiffre : il est copié, <b>colle-le dans sa case</b> sur le site des impôts. Une coche te dit où tu en es. SkanFact ne dépose rien à ta place.' },
        { cible: '#modal-root .modal #ok', cote: 'dessus', faire: 'clic', titre: 'Marquer déposée',
          texte: 'Une fois ta déclaration déposée sur le site, note-le ici : elle ne comptera plus en retard. « Annuler » revient en arrière.', action: 'Clique sur <b>« Marquer déposée »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'noter-deposees', theme: 'compta', type: 'faire', duree: '1 min', page: '#/compta',
      titre: 'Noter ce que j\'ai déjà déposé',
      resume: 'Tes déclarations déjà faites quittent les retards, en une fois.',
      mots: ['echeance', 'echeances', 'retard', 'deposee', 'deposer', 'declaration', 'cnss', 'impots', 'calendrier'],
      si: () => !!ctx.premier('declarationsEnRetard'),
      manque: { texte: 'Aucune déclaration n\'est en retard : il n\'y a rien à noter.' },
      mesure: () => (data().fiscalFilings || []).length + (data().socialFilings || []).length, but: n0 => (data().fiscalFilings || []).length + (data().socialFilings || []).length > Number(n0 || 0) && aucuneFenetre(),
      echec: 'Rien n\'est noté : c\'est « Marquer déposée », dans la fenêtre, qui le fait.',
      bravo: 'C\'est noté',
      conclusion: 'Ces déclarations ne comptent plus en retard. Une erreur se retire dans « Déjà fait », « Tout voir ».',
      etapes: [
        { page: '#/compta', avant: onglet('#c-tabs', 'calendrier'), cible: '#ec-retard', cote: 'dessus', titre: 'Ce qui est en retard',
          texte: 'Une ligne par déclaration, <b>la plus ancienne d\'abord</b>, avec ce qu\'elle fait verser. « Préparer » l\'ouvre ; si elle est déjà faite, note-le.' },
        { page: '#/compta', cible: '#ec-deposees', cote: 'dessus', faire: 'clic', titre: 'Déjà faites ?',
          texte: 'Tu les as déposées avant SkanFact, ou sans le lui dire.', action: 'Clique sur {bouton}.', fait: () => fenetre('Ce que tu as déjà déposé') || aucunRetard(), essai: { clic: true } },
        { cible: '#modal-root .modal #ok', cote: 'dessus', faire: 'clic', facultatif: true, titre: 'Garde ce qui est fait',
          texte: 'Retire la coche de ce qui reste à faire. <b>Rien ne part aux impôts</b> : c\'est ton pense-bête.', action: 'Clique sur {bouton}.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'cloturer', theme: 'compta', type: 'faire', duree: '1 min', page: '#/compta',
      titre: 'Clôturer un mois',
      resume: 'Une fois déclaré, le mois se fige : plus rien ne change en silence.',
      mots: ['cloturer', 'cloture', 'mois', 'figer', 'declaration'],
      si: () => !!ctx.premier('moisACloturer'),
      manque: { texte: 'Aucun mois n\'est à clôturer — un mois se clôture une fois terminé, et ceux qui le sont le sont déjà.' },
      // Un mois clôturé de plus : la date de clôture avance. Le geste était facultatif, et la fin disait
      // « Le mois est clôturé » d'un mois que personne n'avait clôturé (10.14.1).
      mesure: () => String(data().closedUntil || ''), but: m0 => String(data().closedUntil || '') > String(m0 || '') && aucuneFenetre(),
      echec: 'Aucun mois n\'est clôturé — c\'est « Clôturer », dans la question qui récapitule les dates, qui le fige.',
      bravo: 'Le mois est clôturé',
      conclusion: 'Plus aucune pièce datée de ce mois ne peut être créée, modifiée ni supprimée : ce que tu as déclaré ne bougera plus.',
      etapes: [
        { page: '#/compta', avant: livre('clotures'), cible: '#view .panel', cote: 'dessus', titre: 'Les contrôles',
          texte: 'Avant de clôturer, SkanFact vérifie le mois : un brouillon oublié, un achat sans justificatif, un relevé non pointé. Il <b>nomme sans bloquer</b> — chaque point a son bouton pour le régler, et c\'est toi qui décides.' },
        { page: '#/compta', cible: '#do-close', cote: 'dessous', faire: 'clic',
          titre: 'Clôturer', texte: 'Le bouton nomme le mois qu\'il clôturera : toujours le plus ancien qui ne l\'est pas encore — on clôture dans l\'ordre.',
          action: 'Clique sur {bouton}.', fait: () => fenetre('Clôturer'), essai: { clic: true } },
        { cible: '#modal-root .modal', cote: 'gauche', titre: 'Ce que ça change',
          texte: 'La question dit les dates exactes que la clôture figera. Un mois clôturé <b>se rouvre</b> si besoin, mais avec un motif : c\'est la trace qui expliquera pourquoi un chiffre a changé après avoir été déclaré.' },
        { cible: '#modal-root .modal #ok', cote: 'dessus', faire: 'clic',
          titre: 'Clôturer', texte: 'Le mois se fige tout de suite.', action: 'Clique sur <b>« Clôturer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    // Les questions du comptable restées sans réponse : ce qu'elles attendent passe avant le paquet.

    // ======================================================================= LE LIEN AVEC LE COMPTABLE
    // Skander : « as-tu couvert les parties techniques, genre répondre à son comptable, faire le
    // paquet, trouver un fichier joint, faire la mise à jour ? » Ce sont les gestes qu'on fait
    // rarement — donc ceux qu'on ne sait jamais refaire, et ceux pour lesquels on appelle.
    visite({
      // (plateforme) Plus d'adresse ni de fichier d'appairage : le propriétaire confie son dossier à son cabinet par le code
      // du cabinet (un mandat, que l'associé accepte ; brique 37, docs/cabinet.md), dans Comptabilité → Cabinet (pont.js,
      // `dessinerMandat`). Confié quand l'onglet dit à qui : son bouton « Retirer ma proposition » ou « Ne plus travailler
      // avec ce cabinet… » est là. Le cabinet voit le dossier une fois qu'il a accepté.
      id: 'relier-comptable', theme: 'compta', type: 'faire', reel: true, duree: '2 min', page: '#/compta',
      titre: 'Confier mon dossier à mon comptable',
      resume: 'Le code de son cabinet, et ce que tu lui confies : il lit tes écritures à jour ici même, et valide tes mois.',
      mots: ['comptable', 'cabinet', 'mandat', 'confier', 'relier', 'inviter', 'code'],
      suite: ['repondre-comptable'],
      preuve: () => !!$('#mandat-arreter'),
      echec: 'Ton dossier n\'est pas confié : sans « Confier mon dossier », ton cabinet ne voit rien.',
      bravo: 'Ton dossier est confié',
      conclusion: 'Ton cabinet le voit dès qu\'il a accepté : il lira tes écritures à jour et validera tes mois. Cet onglet te dira où il en est ; ses questions arriveront dans « Mon comptable », et sur la pièce qu\'elles visent.',
      etapes: [
        // (1.308.0) Le panneau se dessine après sa lecture du serveur : l'étape attend qu'il le soit (deux secondes
        // au plus). « Suivant » cliqué avant sautait les étapes qui le décrivent, et la visite finissait sur « Ce
        // n'est pas encore fait » (rouge GitHub de la 1.307.0, sur une machine lente).
        { page: '#/compta', avant: Object.assign(async () => {
          await ctx.Visite.ouvrirOnglet('#c-tabs', 'cabinet');
          for (let n = 0; n < 40 && !($('#cab-pair') && $('#cab-pair').children.length); n++) await new Promise(r => setTimeout(r, 50));
        }, { barre: '#c-tabs', cle: 'cabinet' }), cible: '#p-cabinet-mandat', cote: 'dessus', titre: 'Ton cabinet comptable',
          texte: 'Ton comptable tient tes livres <b>ici même</b> : il lit tes écritures à jour, et valide tes mois. Tu lui confies ton entreprise une fois ; ensuite, rien à lui envoyer.' },
        { page: '#/compta', si: () => !!$('#mandat-perimetre'), cible: '#mandat-perimetre', cote: 'droite', titre: 'Ce que tu lui confies',
          texte: 'Coché d\'office : la comptabilité, les déclarations et la saisie de tes achats ; la paie, seulement si tu la lui confies. Il ne touche jamais à tes factures, à ta caisse ni à ton équipe.' },
        { page: '#/compta', si: () => !!$('#mandat-inviter'), cible: '#mandat-inviter', cote: 'gauche', titre: 'Il n\'est pas encore sur SkanFact ?',
          texte: 'Écris plutôt son adresse e-mail : SkanFact lui envoie un lien, il crée son cabinet, et ton dossier y arrive avec ce que tu as coché. Sinon, tape son code.' },
        { page: '#/compta', si: () => !!$('#mandat-code'), cible: '#mandat-code', cote: 'droite', faire: 'valeur', bouton: 'Suivant',
          titre: 'Le code de son cabinet', texte: 'Ton comptable le lit dans SkanFact Cabinet, dans Réglages → Mon cabinet : demande-le-lui.',
          action: 'Tape le code de son cabinet.' },
        { page: '#/compta', si: () => !!$('#mandat-confier'), cible: '#mandat-confier', cote: 'dessous', faire: 'clic',
          titre: 'Confier mon dossier', texte: 'Ton cabinet reçoit ta proposition : il ne voit ton dossier qu\'une fois qu\'il l\'a acceptée.',
          action: 'Clique sur {bouton}.', fait: () => !!$('#mandat-arreter') }
      ]
    });

    let questionVisee = '';
    const laReponse = () => $(`[data-msg-q-texte="${questionVisee}"]`);
    visite({
      id: 'repondre-comptable', theme: 'compta', type: 'faire', duree: '2 min', page: '#/comptable',
      titre: 'Répondre aux questions de mon comptable',
      resume: 'Sa question arrive sur la pièce qu\'elle vise ; ton comptable lit ta réponse dès que tu l\'enregistres.',
      mots: ['question', 'repondre', 'reponse', 'comptable', 'cabinet', 'demande'],
      suite: ['justificatif'],
      // (essai sur la production) Sans aucune question reçue, le guide montrait la case « code du cabinet » (le premier
      // panneau de l'onglet) en parlant d'une liste de questions qui n'existe pas encore. Il attend la première question.
      si: () => (data().questionsCabinet || []).some(q => q.statut !== 'close' && !(q.reponse && String(q.reponse.texte || '').trim())),
      manque: { texte: 'Aucune question de ton comptable n\'attend ta réponse : les prochaines arriveront dans « Mon comptable », et sur la pièce qu\'elles visent.' },
      bravo: 'Tu sais lui répondre',
      conclusion: 'Ton comptable lit ta réponse dès que tu l\'enregistres : il n\'y a rien d\'autre à envoyer.',
      etapes: [
        // (1.390.459) Le tableau des questions de Comptabilité › Cabinet est parti : elles se lisent dans la conversation, où l'on répond.
        { page: () => ctx.premier('pieceQuestion'), si: () => !!ctx.premier('pieceQuestion'), cible: '#q-piece', cote: 'dessous',
          titre: 'Sur la pièce elle-même', texte: 'Quand ton comptable t\'envoie une question, elle s\'affiche en haut de la pièce qu\'elle vise : tu la vois en travaillant, et tu réponds sans chercher.' },
        // (1.390.389) La réponse se donne dans la conversation, sous la question (1.191.0) : le guide attendait encore l'ancienne
        // fenêtre « Répondre », et se perdait au premier geste. Une question sans pièce se lit directement dans la conversation.
        { si: () => !!$('#q-piece [data-qrep]'), avant: () => { const b = $('#q-piece [data-qrep]'); if (b) questionVisee = b.dataset.qrep; },
          cible: '#q-piece [data-qrep]', cote: 'dessous', faire: 'clic',
          titre: 'Répondre', texte: 'La conversation avec ton comptable s\'ouvre, le curseur sous sa question.', action: 'Clique sur {bouton}.', fait: () => !!laReponse(), essai: { clic: true } },
        { page: '#/comptable', avant: async () => { for (let n = 0; n < 60 && !$('[data-msg-q-texte]'); n++) await new Promise(r => setTimeout(r, 50)); if (!laReponse()) { const x = $('[data-msg-q-texte]'); if (x) questionVisee = x.dataset.msgQTexte; } },
          cible: () => { const x = laReponse(); return x && x.closest('.msg-question'); }, cote: 'dessus', titre: 'Dans « Mon comptable »',
          texte: 'C\'est votre conversation : ses questions, ses messages et les pièces qu\'il demande. Chaque question dit ce qu\'il attend — une pièce, une explication ou une confirmation.' },
        { cible: () => laReponse(), cote: 'dessus', faire: 'valeur',
          titre: 'Ta réponse', texte: 'Une phrase suffit : c\'est ce qu\'il lira. S\'il attend une pièce, <b>« Joindre un fichier »</b>, juste dessous, l\'envoie avec ta réponse.', action: 'Tape ta réponse.', essai: { taper: 'Oui : elle reste au bureau plusieurs années.' } },
        { cible: () => $(`[data-msg-q-envoyer="${questionVisee}"]`), cote: 'dessus', faire: 'clic',
          titre: 'Envoyer ta réponse', texte: 'Tu pourras la reprendre : « Corriger ma réponse », juste sous elle.', action: 'Clique sur <b>« Envoyer ma réponse »</b>.', fait: () => !laReponse(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'salarie', theme: 'personnel', type: 'faire', duree: '2 min', page: '#/paie',
      titre: 'Déclarer un salarié',
      resume: 'Son contrat, son salaire, son numéro CNSS : ses bulletins en découlent.',
      mots: ['salarie', 'employe', 'embaucher', 'paie', 'cnss'],
      suite: ['bulletin'],
      mesure: () => nb('employees'), but: n0 => nb('employees') > n0 && aucuneFenetre(),
      bravo: 'Ton salarié est déclaré',
      conclusion: 'Ses bulletins se calculent à partir de sa fiche. Fais valider le premier par ton comptable.',
      etapes: [
        // « + Salarié » ne vit que sur l'onglet Salariés (l'en-tête suit l'onglet) : la visite l'ouvre,
        // et « Guide-moi » range ce geste sous cet onglet au lieu de le promettre sur « Congés ».
        { page: '#/paie', avant: onglet('#p-tabs', 'salaries'), cible: ['#emp-first', '#new-emp'], cote: 'dessous', faire: 'clic',
          titre: 'Nouveau salarié', texte: 'Tu déclares la personne une fois ; ensuite, chaque mois, SkanFact prépare son bulletin à partir de sa fiche.', action: 'Clique sur {bouton}.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal input[name="name"]', cote: 'droite', faire: 'valeur', titre: 'Son nom', texte: 'Tel qu\'il figure sur sa carte d\'identité : c\'est le nom qui s\'imprime sur ses bulletins et ses attestations.', action: 'Tape son nom et prénom.', essai: { taper: 'Sami Ben Ali' } },
        // Le champ s'appelle grossSalary (la fiche) — « gross » est celui du BULLETIN : l'étape visait un champ
        // absent de cette fenêtre, se sautait en silence, et « Enregistrer » refusait ensuite un brut nul (10.14.1).
        { cible: '#modal-root .modal [name="grossSalary"]', cote: 'droite', faire: 'valeur', titre: 'Son salaire brut',
          texte: 'Le brut <b>mensuel</b>, avant cotisations. SkanFact en déduit la CNSS, l\'impôt et le net — tu les lis en bas de la fenêtre pendant que tu tapes. <b>Il est obligatoire</b> : sans lui, pas de bulletin.',
          action: 'Tape le salaire brut mensuel.', fait: () => Number(valeur('#modal-root .modal [name="grossSalary"]')) > 0, essai: { taper: '1500' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic', titre: 'Enregistrer', texte: 'Le salarié rejoint la liste. Son premier bulletin se prépare dans l\'onglet « Bulletins ».',
          action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'bulletin', theme: 'personnel', type: 'faire', duree: '2 min', page: '#/paie',
      titre: 'Établir les bulletins du mois',
      resume: 'Calculés à partir des fiches, des congés et des avances.',
      mots: ['bulletin', 'paie', 'salaire', 'mois'],
      si: () => nb('employees') > 0 && bulletinsAEtablir(),
      get manque() {
        return nb('employees') > 0
          ? { texte: 'Aucun bulletin n\'est à établir : ceux du mois sont déjà prêts.' }
          : { texte: 'Il te faut d\'abord un salarié — ses bulletins se calculent à partir de sa fiche.', visite: 'salarie' };
      },
      // Établis quand le mois n'en réclame plus aucun — la visite ne faisait que MONTRER le bouton, et
      // disait « Les bulletins sont établis » (10.14.1). Jugé à la fin, sur la page de la paie.
      mesure: () => bulletins(), preuve: n0 => bulletins() > n0 || !bulletinsAEtablir(),
      echec: 'Aucun bulletin n\'est établi — c\'est « Établir », dans la question, qui les crée. Les bulletins du mois manquent toujours.',
      bravo: 'Les bulletins sont établis',
      conclusion: 'Chacun s\'ouvre pour être relu, et ses primes s\'ajoutent bulletin par bulletin. Quand le salaire est versé, « Marquer payé » le fait sortir de ta trésorerie. Fais valider le premier par ton comptable.',
      etapes: [
        { page: '#/paie', avant: sousVue('#p-tabs', 'bulletins', 'bulletins'), cible: ['#p-gen', '#p-regler', '#p-bulletins'], cote: 'dessous', titre: 'Ce qui manque',
          texte: 'SkanFact sait quels bulletins manquent pour le mois choisi : chaque salarié actif ce mois-là en attend un. Le bouton dit combien.' },
        { page: '#/paie', si: () => !!$('#p-gen'), cible: '#p-gen', cote: 'dessous', faire: 'clic',
          titre: 'Établir les bulletins', texte: 'Le brut vient de chaque fiche (proratisé pour une entrée ou une sortie en cours de mois) ; les absences non payées et les échéances d\'avance sont reprises toutes seules.',
          action: 'Clique sur {bouton}.', fait: () => fenetre('tablir'), essai: { clic: true } },
        { si: () => fenetre('tablir'), cible: '#modal-root .modal #ok', cote: 'dessus', faire: 'clic',
          titre: 'Établir', texte: 'Les bulletins sont créés, <b>non payés</b> : c\'est toi qui marqueras chacun comme réglé, le jour du virement.',
          action: 'Clique sur <b>« Établir »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } },
        { page: '#/paie', cible: '#view table.list', cote: 'dessus', facultatif: true, titre: 'Les bulletins du mois', texte: 'Chacun s\'ouvre pour être relu, et s\'exporte en PDF pour ton salarié.' }
      ]
    });

    visite({
      id: 'immobilisation', theme: 'stock', type: 'faire', duree: '2 min', page: '#/immos',
      titre: 'Créer la fiche d\'un bien',
      resume: 'Un ordinateur, un véhicule : il s\'amortit, SkanFact tient le plan.',
      mots: ['immobilisation', 'amortissement', 'bien', 'materiel', 'vehicule'],
      mesure: () => nb('assets'), but: n0 => nb('assets') > n0 && aucuneFenetre(),
      bravo: 'Le bien est enregistré',
      conclusion: 'Son amortissement entre tout seul dans ton résultat, jour après jour.',
      etapes: [
        { page: '#/immos', cible: '#new-imm', cote: 'dessous', faire: 'clic', titre: 'Nouveau bien', texte: 'Un bien, c\'est ce que tu gardes plusieurs années : un ordinateur, un véhicule, une machine. Il ne passe pas en charge d\'un coup : il s\'amortit, année après année.',
          action: 'Clique sur <b>« + Nouveau bien »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        // (essai sur la production) « Sa fiche » ne faisait que regarder : on arrivait à « Enregistrer », qui répondait « Donne
        // un nom à ce bien ». Les trois cases obligatoires se remplissent chacune à leur étape.
        { cible: '#modal-root .modal input[name="label"]', cote: 'droite', faire: 'valeur',
          titre: 'Son nom', texte: 'Tel que tu l\'appelles : « Ordinateur portable du bureau », « Camionnette Isuzu ».',
          action: 'Tape le nom du bien.', essai: { taper: 'Ordinateur portable du bureau' } },
        { cible: '#modal-root .modal select[name="category"]', cote: 'droite', faire: 'valeur', bouton: 'C\'est fait',
          titre: 'Sa famille', texte: 'Matériel informatique, véhicule, mobilier… Elle propose la durée d\'usage — change-la si ton comptable en décide une autre (<em>À VÉRIFIER\u2060 avec lui</em>).',
          action: 'Choisis sa famille.', fait: () => !!valeur('#modal-root .modal select[name="category"]'), essai: { choisir: 'premier' } },
        { cible: '#modal-root .modal input[name="amount"]', cote: 'droite', faire: 'valeur',
          titre: 'Son prix hors taxes', texte: 'Ce que tu l\'as payé, hors TVA, et plus bas sa date de mise en service. <b>Le plan d\'amortissement s\'affiche pendant que tu tapes</b> : chaque année, la part du prix qui entre dans tes charges.',
          action: 'Tape son prix hors taxes.', fait: () => montantTape('#modal-root .modal input[name="amount"]') > 0, essai: { taper: '2450.5' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le bien entre dans ton tableau des immobilisations, et son amortissement de l\'année dans ton résultat.',
          action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'affaire', theme: 'pilotage', type: 'faire', duree: '2 min', page: '#/marges',
      titre: 'Suivre ce que rapporte un chantier',
      resume: 'Une affaire rassemble les ventes et les achats d\'un même chantier : sa marge réelle, achats déduits.',
      mots: ['affaire', 'chantier', 'projet', 'marge', 'rentabilite', 'rapporte'],
      suite: ['page-marges'],
      mesure: () => nb('projects'), but: n0 => nb('projects') > n0 && aucuneFenetre(),
      bravo: 'Ton affaire est créée',
      conclusion: 'Rattache-lui maintenant tes devis, tes factures et tes achats (le champ « Affaire » de chaque pièce) : sa fiche te dira ce que le chantier rapporte <b>vraiment</b>.',
      etapes: [
        { page: '#/marges', avant: onglet('#mg-tabs', 'affaires'), cible: '#new-proj', cote: 'dessous', faire: 'clic',
          titre: 'Nouvelle affaire', texte: 'Un chantier, un projet, une mission : tout ce qui a ses propres ventes et ses propres achats.',
          action: 'Clique sur <b>« + Nouvelle affaire »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal input[name="name"]', cote: 'droite', faire: 'valeur',
          titre: 'Son nom', texte: 'Celui par lequel tu le désignes : « Villa Carthage », « Cantine de l\'école ».',
          action: 'Tape le nom de l\'affaire.', essai: { taper: 'Chantier Villa Carthage' } },
        { cible: [combo('clientId'), '#modal-root .modal [data-combo="clientId"]'], cote: 'droite', facultatif: true, titre: 'Son client',
          texte: 'Facultatif, mais utile : les pièces de ce client te proposeront cette affaire, et seulement elles.' },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'L\'affaire est créée. Rattache-lui ensuite tes devis, tes factures et tes achats : sa marge se calcule toute seule.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'lire-stats', theme: 'pilotage', type: 'faire', duree: '2 min', page: '#/stats', pages: ['stats', 'dashboard'],
      titre: 'Lire mes statistiques',
      resume: 'Ton chiffre d\'affaires comparé à l\'an dernier, sur l\'année, un trimestre ou un mois.',
      mots: ['statistiques', 'chiffre d affaires', 'comparer', 'an dernier', 'evolution', 'periode'],
      suite: ['page-stats', 'page-marges'],
      bravo: 'Tu sais lire tes chiffres',
      conclusion: 'Reviens-y chaque mois : ce qui compte n\'est pas le chiffre, c\'est sa pente comparée à l\'an dernier.',
      etapes: [
        { page: '#/stats', cible: '#s-kind', cote: 'dessous', titre: 'La période',
          texte: 'L\'année entière, un trimestre ou un mois. Tout l\'écran suit ce choix.' },
        { page: '#/stats', cible: '#view .stats', cote: 'dessous', facultatif: true, titre: 'Comparé à l\'an dernier',
          texte: 'Chaque chiffre porte son évolution par rapport à la <b>même période</b> de l\'an dernier : c\'est elle qui dit si ça va mieux.' },
        { page: '#/stats', cible: '#s-export', cote: 'gauche', titre: 'Les emporter',
          texte: 'Le même tableau en CSV, pour ton banquier ou ton comptable.' }
      ]
    });

    visite({
      id: 'compte', theme: 'argent', type: 'faire', duree: '1 min', page: '#/tresorerie',
      titre: 'Ajouter un compte bancaire',
      resume: 'Ta banque, ta caisse : où arrive et d\'où part l\'argent.',
      mots: ['compte', 'banque', 'caisse', 'tresorerie'],
      mesure: () => nb('accounts'), but: n0 => nb('accounts') > n0 && aucuneFenetre(),
      bravo: 'Ton compte est créé',
      conclusion: 'Les paiements notés sur ce compte y arrivent tout seuls.',
      etapes: [
        { page: '#/tresorerie', cible: ['#first-acc', '#new-acc'], cote: 'dessous', faire: 'clic', titre: 'Nouveau compte', texte: 'Chaque compte a son solde : ta banque, ta caisse, un second compte. SkanFact range chaque règlement sur celui que tu choisis, et le solde suit.',
          action: 'Clique sur {bouton}.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        // (1.390.389) Le nom est obligatoire : le guide entourait la fenêtre sans rien demander, puis « Enregistrer » refusait.
        { cible: '#modal-root .modal input[name="name"]', cote: 'droite', faire: 'valeur', titre: 'Le nom du compte',
          texte: 'Celui que tu liras partout : ta banque, ta caisse, un second compte. Son RIB vient de ta fiche société quand elle le porte.',
          action: 'Tape le nom du compte.', essai: { taper: 'Compte du chantier' } },
        { cible: '#modal-root .modal input[name="opening"]', cote: 'droite', titre: 'Le solde de départ',
          texte: 'Celui de ton relevé, à la date juste à côté. C\'est lui qui fait que le solde affiché tombera juste sur ton relevé ; il se corrige plus tard.' },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le compte apparaît dans ta trésorerie ; chaque paiement noté dessus y arrivera tout seul.',
          action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'rapprocher', theme: 'argent', type: 'faire', duree: '2 min', page: '#/tresorerie',
      titre: 'Rapprocher mon relevé bancaire',
      resume: 'Cocher ce qui apparaît sur le relevé : ce qui reste est à regarder.',
      mots: ['rapprocher', 'rapprochement', 'releve', 'pointer', 'banque'],
      bravo: 'Tu sais rapprocher ton relevé',
      conclusion: 'Quand le solde du relevé et celui de SkanFact tombent juste, ta banque est rapprochée.',
      etapes: [
        { page: '#/tresorerie', avant: onglet('#t-tabs', 'rapprochement'), cible: '#stmt', cote: 'dessous', titre: 'Le solde du relevé',
          texte: 'Recopie le solde de ton relevé bancaire : SkanFact te dit tout de suite si ça tombe juste.', facultatif: true },
        { page: '#/tresorerie', cible: '[data-rec]', cote: 'droite', titre: 'Pointer', texte: 'Coche chaque ligne qui apparaît sur ton relevé. Ce qui reste non coché, c\'est ce qu\'il faut regarder.', facultatif: true }
      ]
    });

    // ---------------------------------------------------------------------------------------------
    // Les gestes qui manquaient (10.14.1, S-02) : « Guide-moi » listait ces pages sans un seul geste à
    // faire — la page se regardait, rien ne s'y faisait. Chaque geste dit ce que le bouton fait, quand
    // s'en servir, et ce qui se passe après ; sa fin se prouve par les données (`but`, `preuve`).
    const suivis = () => (data().catalog || []).filter(c => c && c.tracked).length;
    const enSerie = () => (data().catalog || []).filter(c => c && c.serialized).length;
    const cedes = () => (data().assets || []).filter(a => a && a.disposal).length;
    const virements = () => (data().movements || []).filter(m => m && m.kind === 'virement').length;
    const deposees = () => (data().socialFilings || []).length;
    let deposeesAvant = 0;

    visite({
      id: 'conge', theme: 'personnel', type: 'faire', duree: '1 min', page: '#/paie',
      titre: 'Noter un congé ou une absence',
      resume: 'Congé payé, maladie, absence non payée : le bulletin du mois en tient compte tout seul.',
      mots: ['conge', 'absence', 'maladie', 'vacances', 'solde de conges'],
      suite: ['bulletin'],
      si: () => nb('employees') > 0,
      manque: { texte: 'Il te faut d\'abord un salarié — une absence se note sur quelqu\'un.', visite: 'salarie' },
      mesure: () => nb('leaves'), but: n0 => nb('leaves') > n0 && aucuneFenetre(),
      bravo: 'L\'absence est notée',
      conclusion: 'Le bulletin du mois la reprend tout seul : une absence non payée retire les jours du salaire, un congé payé ne change rien au net mais se retranche du solde. Une absence à cheval sur deux mois se répartit entre les deux bulletins.',
      etapes: [
        // « Aujourd'hui », puis « Congés et absences » : c'est là que vit « Un congé ou une absence » (le bouton vert du haut).
        { page: '#/paie', avant: sousVue('#p-tabs', 'pointage', 'conges'), cible: '#new-lv', cote: 'dessous', faire: 'clic',
          titre: 'Nouvelle absence', texte: 'Tout ce qui fait qu\'un salarié n\'a pas travaillé : congé annuel, maladie, absence autorisée ou non.',
          action: 'Clique sur {bouton}.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal select[name="kind"]', cote: 'droite', titre: 'La nature',
          texte: 'Elle décide de l\'effet sur le salaire : « (non payée) » après le nom veut dire que les jours seront retirés du brut. Si ton cas est différent, « Effet sur le salaire », juste à côté, le change.' },
        { cible: '#modal-root .modal #lf-hint', cote: 'droite', facultatif: true, titre: 'Le compte des jours',
          texte: 'Pendant que tu choisis les dates, SkanFact compte les jours ouvrables (sans les jours chômés réglés dans tes barèmes) et te montre le solde de congés <b>avant et après</b> — un solde qui passe sous zéro se voit avant d\'enregistrer.' },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'L\'absence est enregistrée : elle se retrouve sur le bulletin du mois concerné, et le solde de congés du salarié baisse d\'autant.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    // (1.250.0) Le pointage n'avait pas de visite : « Guide-moi », ouvert sur lui, proposait une attestation de travail.
    // Une case changée change le pointage du mois, même s'il existait déjà (le nombre de fiches ne bougerait pas).
    const ptSig = () => JSON.stringify(data().timesheets || []);
    let ptAvant = '';
    visite({
      id: 'pointage', theme: 'personnel', type: 'faire', duree: '2 min', page: '#/paie',
      titre: 'Pointer à la main',
      resume: 'Sans pointeuse : chacun est présent par défaut, tu notes seulement ce qui change.',
      mots: ['pointage', 'presence', 'absence', 'heures supplementaires', 'pointeuse', 'horaires'],
      suite: ['semaine', 'bulletin', 'conge'],
      si: () => nb('employees') > 0,
      manque: { texte: 'Il te faut d\'abord un salarié — on pointe quelqu\'un.', visite: 'salarie' },
      mesure: () => ptSig(), but: s0 => ptSig() !== s0,
      bravo: 'Tu sais pointer',
      conclusion: 'Le bulletin du mois reprend tout seul les absences non payées et les heures supplémentaires. Un bulletin déjà établi qui ne suit plus le pointage le dit, sous la grille, avec le bouton qui le met à jour.',
      etapes: [
        // La grille du mois vit sous « Le mois », à l'étape « Pointer » ; « Aujourd'hui » ne montre que la journée (sans la
        // bande des mois) : le guide démarrait sur « On s'est perdus de vue ».
        { page: '#/paie', avant: sousVue('#p-tabs', 'bulletins', 'pointage'), cible: '#p-mois', cote: 'dessous', titre: 'Le mois pointé',
          texte: 'Le pointage s\'ouvre sur le mois du jour. Un clic sur un autre mois de la bande le montre ; chaque mois dit où en est sa paie.' },
        // (essai sur la production) « #pt-auj » n'existe plus dans la grille (la journée a sa propre vue, « Aujourd'hui ») :
        // l'étape se sautait, et le compte des étapes changeait en route. Le bouton s'appelle « Une absence sur plusieurs jours ».
        { cible: '#pt-periode', cote: 'dessous', titre: 'Une période d\'un coup',
          texte: 'Une semaine de congé, un arrêt maladie : « Une absence sur plusieurs jours » les pose jour par jour, jours à venir compris. Les jours de repos restent du repos. Le geste du jour même (absent, malade, demi-journée) se note dans l\'onglet « Aujourd\'hui ».' },
        { cible: '#p-sous [data-sous="pt-horaires"]', cote: 'dessous', titre: 'Les horaires',
          texte: 'Les jours de travail, le mois complet, les heures du mois et les majorations des heures sup se règlent ici. <em>À VÉRIFIER\u2060 : le Code du travail et ta convention collective.</em>' },
        // (essai sur la production) Le pointage du mois s'ouvre sur ses écarts (« Ce qui change ») : la grille où l'on clique
        // une case n'existe qu'après « Vue grille ». Le guide fait ce geste d'abord.
        { si: () => !!$('#pt-vue-grille') && !$('#pt-grille'), cible: '#pt-vue-grille', cote: 'dessous', faire: 'clic',
          titre: 'Tout le mois, case par case', texte: 'La page montre d\'abord les seuls écarts du mois. La grille montre chaque jour de chaque salarié : c\'est là qu\'on pointe à la main.',
          action: 'Clique sur {bouton}.', fait: () => !!$('#pt-grille'), essai: { clic: true } },
        // (1.390.389) Au téléphone, la grille devient la liste des salariés : « Son mois » ouvre le calendrier d'un seul, où
        // l'on touche un jour, puis ce qu'il a fait. Le guide éclairait une grille cachée.
        { si: () => auDoigt(), cible: '#pt-tel [data-pt-tel]', cote: 'dessous', faire: 'clic',
          titre: 'Le mois d\'un salarié', texte: 'Chaque salarié a son calendrier : une case par jour, sa couleur dit ce qui est noté.',
          action: 'Touche {bouton}.', fait: () => !!$('#pt-sal-t'), essai: { clic: true } },
        { si: () => auDoigt(), cible: '#pt-sal-t', cote: 'dessus', titre: 'Un jour',
          texte: 'Touche le jour à changer : son nom s\'écrit au-dessus du calendrier, avec ce qui est noté ce jour-là. Un jour sans couleur est un jour de présence.' },
        { si: () => auDoigt(), avant: () => { ptAvant = ptSig(); }, cible: '#pt-sal-edit [data-ptc]:not([aria-pressed="true"])', zone: '#pt-sal-edit .pt-seg', cote: 'dessous', faire: 'clic',
          titre: 'Ce qu\'il a fait ce jour-là', texte: 'Présent, une demi-journée, absent, en congé, malade : un toucher suffit, et « Annuler », au bas de l\'écran, revient en arrière.',
          action: 'Touche ce qui s\'est passé ce jour-là.', fait: () => ptSig() !== ptAvant, essai: { clic: true } },
        { si: () => !auDoigt(), avant: () => { ptAvant = ptSig(); }, cible: '#pt-grille .pt-c:not([disabled]):not([data-repos])', cote: 'dessous', faire: 'clic',
          titre: 'Une case, un jour', texte: 'Une case vide, c\'est un jour de présence. Un clic change le code ; au clavier, sa lettre le pose (A, C, M, D, F) et les flèches passent d\'une case à l\'autre.',
          action: 'Clique sur une case.', fait: () => ptSig() !== ptAvant, essai: { clic: true } }
      ]
    });

    // (1.390.458) « La semaine » : poser ce que chacun doit faire. La première fois, l'écran demande un modèle ; ensuite, une case vide suffit.
    visite({
      id: 'semaine', theme: 'personnel', type: 'faire', duree: '2 min', page: '#/paie',
      titre: 'Préparer la semaine',
      resume: 'Qui travaille quand : midi, soir, nuit, un chantier. Tu poses les horaires, et le pointage en découle.',
      mots: ['planning', 'semaine', 'horaire', 'horaires', 'equipe', 'service', 'garde', 'chantier', 'repos', 'roulement'],
      suite: ['pointage', 'bulletin'],
      si: () => nb('employees') > 0,
      manque: { texte: 'Il te faut d\'abord un salarié — un horaire se pose à quelqu\'un.', visite: 'salarie' },
      mesure: () => ptSig(), but: s0 => ptSig() !== s0 && aucuneFenetre(),
      bravo: 'Tu sais préparer une semaine',
      conclusion: 'Les heures prévues comptent toutes seules. Quelqu\'un n\'est pas venu, ou est resté plus tard ? Touche son horaire et dis-le : sa paie se lit avant d\'enregistrer. Pour les semaines d\'après, « Recopier… » évite de tout refaire, et fait tourner les équipes chaque lundi.',
      etapes: [
        { page: '#/paie', avant: sousVue('#p-tabs', 'pointage', 'pt-semaine'), cible: '#ls', cote: 'dessus', titre: 'La semaine',
          texte: 'Une ligne par personne, une case par jour. Ce que tu y poses fait le pointage, les heures et la paie.' },
        { si: () => !!$('#ls [data-modele]'), cible: '#ls [data-modele="resto"]', zone: '#ls .ls-mo-l', cote: 'dessous', faire: 'clic', titre: 'Ce qui te ressemble',
          texte: 'Des horaires tout prêts : un restaurant, des équipes qui tournent, un bureau… Tu changes les heures et les noms ensuite, et « Annuler » revient en arrière.',
          action: 'Choisis le plus proche.', fait: () => !$('#ls [data-modele]'), essai: { clic: true } },
        { si: () => !!$('#ls [data-main]'), cible: '#ls [data-main]', cote: 'dessous', faire: 'clic', titre: 'Une semaine vide',
          texte: 'La semaine d\'avant est remplie ? Recopie-la, tu ne changeras que ce qui bouge. Sinon, remplis celle-ci à la main.',
          action: 'Clique sur {bouton}.', fait: () => !!$('#ls [data-c]'), essai: { clic: true } },
        { si: () => !!$('#ls [data-r]'), avant: () => { ptAvant = ptSig(); }, cible: '#ls [data-r]', cote: 'dessous', faire: 'clic', titre: 'Une case',
          texte: 'Un repos : touche-le pour y mettre un horaire. Un horaire déjà posé s\'ouvre quand on le touche, il ne s\'efface jamais tout seul.',
          action: 'Clique sur un repos.', fait: () => !!$('.ls-fen [data-po]'), essai: { clic: true } },
        { si: () => !!$('.ls-fen [data-po]'), cible: '.ls-fen [data-po]', zone: '.ls-fen .ls-ch', cote: 'droite', faire: 'clic', titre: 'Quel horaire ?',
          texte: 'Coche d\'abord d\'autres jours s\'il fait pareil, puis choisis : l\'horaire se pose et la fenêtre se ferme.',
          action: 'Choisis un horaire.', fait: () => ptSig() !== ptAvant && aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'avance', theme: 'personnel', type: 'faire', duree: '1 min', page: '#/paie',
      titre: 'Accorder une avance sur salaire',
      resume: 'Une somme prêtée au salarié, remboursée par une retenue sur chaque bulletin.',
      mots: ['avance', 'pret', 'acompte salaire', 'retenue'],
      suite: ['bulletin'],
      si: () => nb('employees') > 0,
      manque: { texte: 'Il te faut d\'abord un salarié — une avance se prête à quelqu\'un.', visite: 'salarie' },
      mesure: () => nb('advances'), but: n0 => nb('advances') > n0 && aucuneFenetre(),
      bravo: 'L\'avance est enregistrée',
      conclusion: 'L\'argent sort de ton compte le jour de l\'avance. Ensuite, chaque bulletin retient la mensualité, tout seul, jusqu\'à ce que l\'avance soit remboursée — tu n\'as rien à recalculer.',
      etapes: [
        // « L'équipe », puis « Avances et prêts » : c'est là que vit « Une avance » (le bouton vert du haut).
        { page: '#/paie', avant: sousVue('#p-tabs', 'salaries', 'avances'), cible: '#new-av', cote: 'dessous', faire: 'clic',
          titre: 'Nouvelle avance', texte: 'À utiliser quand tu donnes de l\'argent à un salarié avant sa paie : c\'est un prêt, pas un salaire.',
          action: 'Clique sur {bouton}.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal input[name="amount"]', cote: 'droite', faire: 'valeur',
          titre: 'Le montant prêté', texte: 'Ce que tu lui donnes aujourd\'hui. Il sort du compte choisi plus bas, comme un paiement.',
          action: 'Tape le montant de l\'avance.', essai: { taper: '300' } },
        { cible: '#modal-root .modal input[name="monthly"]', cote: 'droite', faire: 'valeur',
          titre: 'La retenue mensuelle', texte: 'Ce que chaque bulletin retiendra jusqu\'à ce que l\'avance soit remboursée. 300 retenus 100 par mois : trois bulletins.',
          action: 'Tape la retenue de chaque mois.', essai: { taper: '100' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'L\'avance est notée : le bulletin la retiendra tout seul, mois après mois, jusqu\'à ce qu\'elle soit remboursée.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'mouvement', theme: 'argent', type: 'faire', duree: '1 min', page: '#/tresorerie',
      titre: 'Noter une entrée ou une sortie d\'argent',
      resume: 'Ce qui n\'a ni facture ni achat : frais bancaires, impôt, apport, retrait.',
      mots: ['mouvement', 'frais bancaires', 'impot', 'apport', 'retrait', 'sortie', 'entree'],
      si: () => nb('accounts') > 0,
      manque: { texte: 'Il te faut d\'abord un compte — un mouvement se note sur ta banque ou ta caisse.', visite: 'compte' },
      mesure: () => nb('movements'), but: n0 => nb('movements') > n0 && aucuneFenetre(),
      bravo: 'Le mouvement est noté',
      conclusion: 'Il compte dans le solde du compte, dans la prévision et dans les écritures de ton comptable. Les paiements de tes clients et tes règlements aux fournisseurs, eux, n\'ont jamais à être notés ici : ils remontent tout seuls.',
      etapes: [
        { page: '#/tresorerie', avant: onglet('#t-tabs', 'mouvements'), cible: '#new-move', cote: 'dessous', faire: 'clic',
          titre: 'Nouveau mouvement', texte: 'Un mouvement, c\'est l\'argent qui entre ou sort <b>sans facture</b> : des frais bancaires, un apport, un retrait. Les règlements de tes factures, eux, s\'enregistrent sur la facture, jamais ici.',
          action: 'Clique sur <b>« + Mouvement »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal select[name="kind"]', cote: 'droite', titre: 'La nature',
          texte: 'Elle dit si l\'argent entre (↑) ou sort (↓), et range le mouvement au bon compte chez ton comptable. Le montant se tape toujours <b>sans signe</b> : c\'est la nature qui décide du sens.' },
        { cible: '#modal-root .modal input[name="amount"]', cote: 'droite', faire: 'valeur',
          titre: 'Le montant', texte: 'Tel qu\'il apparaît sur ton relevé.', action: 'Tape le montant.', essai: { taper: '25' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le mouvement rejoint la liste et le solde du compte bouge. Tu pourras le pointer quand il apparaîtra sur ton relevé.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'virement', theme: 'argent', type: 'faire', duree: '1 min', page: '#/tresorerie',
      titre: 'Passer de l\'argent d\'un compte à l\'autre',
      resume: 'Alimenter la caisse depuis la banque, ou l\'inverse : un seul mouvement, deux côtés.',
      mots: ['virement', 'caisse', 'alimenter', 'transferer', 'entre mes comptes'],
      si: () => nb('accounts') > 1,
      manque: { texte: 'Il te faut deux comptes (ta banque et ta caisse, par exemple) — un virement part de l\'un et arrive sur l\'autre.', visite: 'compte' },
      mesure: () => virements(), but: n0 => virements() > n0 && aucuneFenetre(),
      bravo: 'Le virement est noté',
      conclusion: 'Un seul mouvement, deux lignes : une sortie sur le compte de départ, une entrée sur le compte d\'arrivée. Ton résultat ne bouge pas — l\'argent n\'a fait que changer de poche.',
      etapes: [
        { page: '#/tresorerie', avant: onglet('#t-tabs', 'mouvements'), cible: '#new-move', cote: 'dessous', faire: 'clic',
          titre: 'Nouveau mouvement', texte: 'Un virement se note comme un mouvement, avec sa propre nature.',
          action: 'Clique sur <b>« + Mouvement »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal select[name="kind"]', cote: 'droite', faire: 'valeur', bouton: 'C\'est fait',
          titre: 'La nature', texte: 'Choisis <b>« Virement entre mes comptes »</b> (le ⇄). Le champ du compte devient alors <b>« Depuis le compte »</b> : celui d\'où l\'argent part.',
          action: 'Choisis « Virement entre mes comptes ».', fait: () => valeur('#modal-root .modal select[name="kind"]') === 'virement', essai: { choisir: 'virement' } },
        { cible: '#modal-root .modal select[name="versAccountId"]', cote: 'droite', faire: 'valeur', bouton: 'C\'est fait',
          titre: 'Le compte qui reçoit', texte: '« Vers le compte » : celui où l\'argent arrive — ta caisse, si tu viens de retirer des espèces.',
          action: 'Choisis le compte qui reçoit.', fait: () => !!valeur('#modal-root .modal select[name="versAccountId"]'), essai: { choisir: 'premier' } },
        { cible: '#modal-root .modal input[name="amount"]', cote: 'droite', faire: 'valeur',
          titre: 'Le montant', texte: 'Tel qu\'il sort de ton relevé. Aucun signe à taper : la nature fait déjà sortir d\'un côté et entrer de l\'autre.', action: 'Tape le montant viré.', essai: { taper: '200' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le libellé laissé vide s\'écrira « Virement vers … » avec le nom du compte qui reçoit — l\'invite le montre déjà.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'mouvement-stock', theme: 'stock', type: 'faire', duree: '1 min', page: '#/stock',
      titre: 'Noter une casse ou de la matière utilisée',
      resume: 'Ce qui sort du stock sans être vendu : un chantier, une casse, une perte.',
      mots: ['stock', 'casse', 'perte', 'consommation', 'chantier', 'mouvement de stock'],
      si: () => suivis() > 0,
      manque: { texte: 'Aucun article n\'est suivi en stock — « + Nouvel article suivi », sur la page Stock, en crée un.' },
      mesure: () => nb('stockAdjustments'), but: n0 => nb('stockAdjustments') > n0 && aucuneFenetre(),
      bravo: 'Le mouvement de stock est noté',
      conclusion: 'La quantité sort du stock au coût moyen, et ce coût entre dans tes charges. Les ventes et les achats, eux, font bouger le stock tout seuls — ne les note jamais ici.',
      etapes: [
        { page: '#/stock', avant: onglet('#st-tabs', 'mouvements'), cible: '#st-adj', cote: 'dessous', faire: 'clic',
          titre: 'Nouveau mouvement', texte: 'Pour tout ce qui sort ou entre dans le stock <b>sans facture</b> : de la matière utilisée sur un chantier, une casse, une perte, un comptage.',
          action: 'Clique sur <b>« + Mouvement »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal select[name="source"]', cote: 'droite', titre: 'La nature',
          texte: 'Casse et matière utilisée ne font que <b>sortir</b> : tu tapes la quantité sortie, sans signe. Inventaire et ajustement peuvent aller dans les deux sens : là, « -2 » retire et « 3 » ajoute.' },
        { cible: '#modal-root .modal input[name="qty"]', cote: 'droite', faire: 'valeur',
          titre: 'La quantité', texte: 'Sous le champ, SkanFact annonce le stock après ce mouvement — avant que tu enregistres.',
          action: 'Tape la quantité.', essai: { taper: '1' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le stock suit tout de suite : la quantité sort au coût moyen, et ce coût entre dans tes charges du mois.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'inventaire', theme: 'stock', type: 'faire', duree: '2 min', page: '#/stock',
      titre: 'Faire l\'inventaire',
      resume: 'Compter ce qu\'il y a vraiment en rayon, et aligner le stock sur ce que tu as compté.',
      mots: ['inventaire', 'compter', 'ecart', 'stock reel'],
      si: () => suivis() > 0,
      manque: { texte: 'Aucun article n\'est suivi en stock — il n\'y a rien à compter.' },
      mesure: () => nb('stockAdjustments'), preuve: n0 => nb('stockAdjustments') > n0,
      echec: 'Aucun écart n\'est enregistré — c\'est « Enregistrer », dans la question, qui aligne le stock sur ton comptage.',
      bravo: 'L\'inventaire est enregistré',
      conclusion: 'Chaque écart est devenu un mouvement d\'inventaire, daté du jour du comptage. Au 31 décembre, c\'est ce stock-là qui entre dans ton bilan.',
      etapes: [
        { page: '#/stock', avant: onglet('#st-tabs', 'inventaire'), cible: '#view .panel', cote: 'dessous', titre: 'L\'inventaire',
          texte: 'Une fois par an au moins : tu comptes, tu tapes, et SkanFact calcule l\'écart avec ce qu\'il croyait avoir — et ce qu\'il vaut. Un écart n\'est pas une faute : c\'est une casse oubliée ou une erreur de saisie.' },
        { cible: '#view input.inv-in', cote: 'gauche', faire: 'valeur',
          titre: 'Ce que tu as compté', texte: 'Tape la quantité trouvée en rayon. Une case laissée vide veut dire « pas compté » — l\'article ne bouge pas.',
          action: 'Tape la quantité comptée d\'un article.', essai: { taper: '0' } },
        { cible: '#inv-apply', cote: 'dessous', faire: 'clic',
          titre: 'Enregistrer les écarts', texte: 'Le bouton dit combien d\'écarts il va enregistrer, et la ligne à côté ce qu\'ils changent à la valeur du stock. Rien ne bouge avant ton clic, et une question te redemande confirmation.',
          action: 'Clique sur le bouton d\'enregistrement.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { si: () => !!$('#modal-root .modal #ok'), cible: '#modal-root .modal #ok', cote: 'dessus', faire: 'clic',
          titre: 'Confirmer', texte: 'Le stock est aligné sur ton comptage ; chaque écart devient un mouvement que tu retrouveras dans l\'onglet Mouvements.',
          action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'numeros-serie', theme: 'stock', type: 'faire', duree: '1 min', page: '#/stock',
      titre: 'Entrer des numéros de série',
      resume: 'Qui a quelle machine, et jusqu\'à quand elle est garantie.',
      mots: ['numero de serie', 'serie', 'garantie', 'materiel'],
      si: () => enSerie() > 0,
      manque: { texte: 'Aucun article n\'est suivi par numéro de série — coche « Suivi par numéro de série » sur sa fiche, au Catalogue.' },
      mesure: () => nb('serials'), but: n0 => nb('serials') > n0 && aucuneFenetre(),
      bravo: 'Les numéros sont enregistrés',
      conclusion: 'Ils sont en stock. Quand tu les livres (« Numéros de série livrés… », dans le menu d\'une facture ou d\'un bon de livraison), ils passent chez le client et leur garantie commence. Chaque numéro est une unité sur l\'étagère : s\'il n\'y a pas d\'achat pour la faire entrer, le panneau « Les deux comptes ne disent pas la même chose » te le signale — saisis l\'achat, le stock suivra.',
      etapes: [
        { page: '#/stock', avant: onglet('#st-tabs', 'series'), cible: '#se-add', cote: 'dessous', faire: 'clic',
          titre: 'Entrée de numéros', texte: 'À faire quand la marchandise arrive : chaque unité a son numéro, celui qu\'on lit sur l\'étiquette.',
          action: 'Clique sur <b>« + Entrée de numéros »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal [data-combo="itemId"]', cote: 'droite', titre: 'L\'article',
          texte: 'La fenêtre propose le premier article suivi par numéro : vérifie que c\'est bien celui que tu reçois, sinon choisis-le dans la liste. Sa durée de garantie, réglée sur sa fiche, part avec chaque numéro.' },
        { cible: '#modal-root .modal textarea[name="list"]', cote: 'droite', faire: 'valeur',
          titre: 'Les numéros', texte: 'Un par ligne : colle-les depuis un tableur ou le bon du fournisseur. Un numéro déjà connu pour cet article est ignoré — la ligne sous le cadre le dit —, pour ne jamais compter deux fois la même machine.',
          action: 'Tape ou colle un numéro.', essai: { taper: 'SN-2026-0001' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Les numéros sont en stock : la garantie ne commence que le jour où tu les livres à un client.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'texte-predefini', theme: 'fichiers', type: 'faire', duree: '1 min', page: '#/catalogue',
      titre: 'Écrire un texte qu\'on réutilise',
      resume: 'Conditions de garantie, modalités, mentions : écrites une fois, insérées d\'un clic dans les notes.',
      mots: ['texte predefini', 'conditions', 'mentions', 'notes', 'garantie'],
      mesure: () => nb('snippets'), but: n0 => nb('snippets') > n0 && aucuneFenetre(),
      bravo: 'Ton texte est enregistré',
      conclusion: 'Dans un devis ou une facture, il se choisit au-dessus des notes : il s\'ajoute à ce qui y est déjà écrit.',
      etapes: [
        { page: '#/catalogue', avant: onglet('#cat-tabs', 'textes'), cible: '#new-snip', cote: 'dessous', faire: 'clic',
          titre: 'Nouveau texte', texte: 'Un texte prédéfini, c\'est une phrase que tu tapes souvent : tes conditions de garantie, un délai de livraison, une mention. Tu l\'écris une fois, tu l\'insères d\'un clic.',
          action: 'Clique sur <b>« + Nouveau texte »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal input[name="name"]', cote: 'droite', faire: 'valeur',
          titre: 'Son nom', texte: 'Celui qui s\'affiche dans la liste où tu le choisis — il ne s\'imprime pas.',
          action: 'Donne-lui un nom.', essai: { taper: 'Garantie un an' } },
        { cible: '#modal-root .modal textarea[name="text"]', cote: 'droite', faire: 'valeur',
          titre: 'Le texte', texte: 'Ce qui s\'imprimera, mot pour mot.',
          action: 'Écris le texte.', essai: { taper: 'Pièces et main-d\'œuvre garanties un an.' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le texte est rangé : dans un devis ou une facture, « Insérer un texte prédéfini… » l\'ajoute aux notes.', action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'contrat-recurrent', theme: 'ventes', type: 'faire', duree: '2 min', page: '#/contrats',
      titre: 'Facturer chaque mois sans y penser',
      resume: 'Un contrat récurrent prépare la même facture à chaque échéance : maintenance, loyer, abonnement.',
      mots: ['contrat', 'recurrent', 'abonnement', 'maintenance', 'chaque mois', 'mensuel'],
      si: () => nb('clients') > 0,
      manque: { texte: 'Il te faut d\'abord un client — un contrat se passe avec quelqu\'un.', visite: 'premier-client' },
      mesure: () => nb('recurring'), but: n0 => nb('recurring') > n0 && aucuneFenetre(),
      bravo: 'Ton contrat est en place',
      conclusion: 'À chaque échéance, la facture est préparée <b>en brouillon</b> : tu la relis, puis tu l\'émets. Rien ne part tout seul chez ton client.',
      etapes: [
        { page: '#/contrats', cible: '.page-head #new', cote: 'dessous', faire: 'clic',
          titre: 'Nouveau contrat', texte: 'À utiliser pour tout ce que tu factures à l\'identique à intervalles réguliers.',
          action: 'Clique sur <b>« + Nouveau contrat »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: [combo('clientId'), '#modal-root .modal [data-combo="clientId"]'], cote: 'droite', faire: 'valeur', choix: true, bouton: 'C\'est fait',
          titre: 'Le client', texte: 'Sa devise et sa retenue à la source sont reprises sur le contrat.',
          action: 'Choisis le client.', fait: () => !!valeur('#modal-root .modal input[name="clientId"]'), essai: { combo: 1 } },
        etapeTaux('#modal-root .modal #rf-rate'),
        { cible: '#modal-root .modal select[name="every"]', cote: 'droite', titre: 'La période',
          texte: 'Tous les mois, tous les trimestres ou tous les ans. Juste en dessous, « Jour du mois » dit quel jour la facture est préparée, et « Prochaine facture » la date de la première.' },
        { cible: '#modal-root .modal input[name="subject"]', cote: 'droite', faire: 'valeur', bouton: 'C\'est fait',
          titre: 'L\'objet des factures', texte: 'Il s\'imprime sur chaque facture du contrat. Écris <b>{mois}</b> où tu veux voir le mois facturé : « Maintenance — {mois} » devient « Maintenance — octobre 2026 » sur la facture d\'octobre.',
          action: 'Écris l\'objet.', fait: () => !!String(valeur('#modal-root .modal input[name="subject"]') || '').trim(), essai: { taper: 'Maintenance — {mois}' } },
        { cible: '#modal-root .modal #rl tr:first-child input[data-k="label"]', cote: 'droite', faire: 'valeur', bouton: 'C\'est fait',
          titre: 'Ce que le contrat facture', texte: 'Une ligne par prestation, comme sur un devis. Elle revient à l\'identique sur chaque facture ; « + Ligne », sous le tableau, en ajoute une autre.',
          action: 'Écris la désignation.', fait: () => !!String(valeur('#modal-root .modal #rl tr:first-child input[data-k="label"]') || '').trim(), essai: { taper: 'Maintenance mensuelle' } },
        { cible: '#modal-root .modal #rl tr:first-child input[data-k="unitPrice"]', cote: 'droite', faire: 'valeur', bouton: 'C\'est fait',
          titre: 'Le prix de chaque échéance', texte: 'Le prix hors taxes <b>d\'une</b> facture, pas celui de l\'année. Le montant par facture, TVA et timbre compris, s\'affiche sous le tableau pendant que tu tapes.',
          action: 'Écris le prix.', fait: () => Number(valeur('#modal-root .modal #rl tr:first-child input[data-k="unitPrice"]')) > 0, essai: { taper: '250' } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer', texte: 'Le contrat est rangé et <b>actif</b> : la première facture sera préparée à la date de « Prochaine facture ». Rien n\'est encore facturé aujourd\'hui.',
          action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'proforma', theme: 'ventes', type: 'faire', duree: '2 min', page: '#/autres/proforma', pages: ['autres'],
      titre: 'Faire une proforma',
      resume: 'Un prix ferme sans être une facture : pour un dossier de banque ou d\'administration.',
      mots: ['proforma', 'pro forma', 'dossier', 'banque', 'administration', 'bon de commande', 'bon de livraison'],
      mesure: () => nbType('proforma'), preuve: n0 => nbType('proforma') > n0,
      echec: 'La proforma n\'a pas été enregistrée : sans « Enregistrer », elle n\'a ni numéro ni place dans la liste.',
      bravo: 'Ta proforma est enregistrée',
      conclusion: 'Elle a son numéro (PRO-…) et reste modifiable. Elle n\'entre ni dans ton chiffre d\'affaires ni dans ta TVA : quand le client confirme, « Transformer » en fait une facture, sans rien retaper.',
      etapes: [
        { page: '#/autres/proforma', avant: onglet('#a-tabs', 'proforma'), cible: ['.vide-utile .btn-primary', '.page-head #new'], cote: 'dessous', faire: 'clic',
          titre: 'Nouvelle proforma', texte: 'Une proforma est un devis <b>ferme</b> : ton client la joint à un dossier de banque ou d\'administration pour obtenir le budget. Elle n\'est pas une facture. Les bons de commande, de livraison et les contrats à signer se font de la même façon, chacun dans son onglet.',
          action: 'Clique sur {bouton}.', fait: () => /^#\/doc\/new\/proforma/.test(hash()), essai: { clic: true } },
        { cible: ['#ed-pourqui', '#ed-client', combo('clientId')], cote: 'droite', faire: 'valeur', choix: true, bouton: 'C\'est fait',
          titre: 'Le client', texte: 'Son nom, son adresse et son matricule s\'impriment sur la pièce : c\'est à lui qu\'elle est adressée.', action: 'Choisis le client dans la liste.', fait: () => !!valeur('input[name="clientId"]'), essai: { combo: 1 } },
        etapeTaux('#rate-field'),
        auBureau({ cible: '#lines tr:first-child input[data-k="label"]', cote: 'dessous', faire: 'valeur',
          titre: 'Ce que tu proposes', texte: 'Les lignes se remplissent comme sur un devis : désignation, quantité, prix hors taxe.',
          action: 'Écris la désignation de la première ligne.', essai: { taper: 'Fourniture et pose' } }),
        auBureau({ cible: '#lines tr:first-child input[data-k="unitPrice"]', cote: 'dessous', faire: 'valeur',
          titre: 'Le prix ferme', texte: 'C\'est tout l\'intérêt d\'une proforma : le prix que tu t\'engages à tenir, <b>hors TVA</b>. La TVA et le total se calculent tout seuls, comme sur un devis.',
          action: 'Tape le prix unitaire HT.', fait: () => Number(valeur('#lines tr:first-child input[data-k="unitPrice"]')) > 0, essai: { taper: '350' } }),
        ...lignesAuDoigt({ vendre: 'ce que tu proposes', essai: 'Fourniture et pose', quantite: false, tva: false, prix: 'Le prix ferme' }),
        { cible: '#save', cote: 'dessous', faire: 'clic',
          titre: 'Enregistrer', texte: 'Elle reçoit son numéro (PRO-…) à l\'enregistrement, et reste modifiable ensuite : ce n\'est pas une facture.',
          action: 'Clique sur <b>« Enregistrer »</b>.', fait: () => /^#\/doc\/(?!new)/.test(hash()), essai: { clic: true } }
      ]
    });

    visite({
      id: 'ceder-bien', theme: 'stock', type: 'faire', duree: '1 min', page: () => ctx.premier('immo'), pages: ['immos', 'immo'],
      titre: 'Vendre ou mettre au rebut un bien',
      resume: 'Il sort de ton patrimoine : son amortissement s\'arrête, et la plus ou moins-value se calcule.',
      mots: ['ceder', 'cession', 'vendre un bien', 'rebut', 'sortie', 'plus-value'],
      si: () => (data().assets || []).some(a => a && !a.disposal),
      manque: { texte: 'Aucun bien n\'est encore à ton actif.', visite: 'immobilisation' },
      mesure: () => cedes(), but: n0 => cedes() > n0 && aucuneFenetre(),
      bravo: 'Le bien est sorti de ton patrimoine',
      conclusion: 'Son amortissement s\'arrête au jour de la sortie. Le prix de vente, lui, arrive par la facture que tu émets ou le versement que tu reçois : SkanFact ne l\'invente jamais.',
      etapes: [
        { page: () => ctx.premier('immo'), cible: '#dispose', cote: 'dessous', faire: 'clic',
          titre: 'Sortir du patrimoine', texte: 'Quand tu vends le bien, qu\'il est volé ou qu\'il ne sert plus.',
          action: 'Clique sur <b>« Sortir du patrimoine »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal', cote: 'gauche', titre: 'La sortie',
          texte: 'La date, le prix hors taxe (zéro pour une mise au rebut) et le motif. SkanFact annonce la <b>plus-value ou la moins-value</b> — le prix contre ce que le bien vaut encore — avant que tu enregistres.' },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', faire: 'clic',
          titre: 'Enregistrer la sortie', texte: 'Une sortie se modifie ou s\'annule ensuite depuis la fiche du bien.',
          action: 'Clique sur <b>« Enregistrer la sortie »</b>.', fait: () => fenetre('sans prix') || aucuneFenetre(), essai: { clic: true } },
        // Sans prix, SkanFact demande si c'est bien un rebut : la question passe PAR-DESSUS la fenêtre,
        // et son bouton porte le même identifiant que celui du dessous — on vise la fenêtre du dessus, et
        // seulement si c'est la question (sinon, après « Annuler », l'anneau glisserait sur le bouton d'en dessous).
        { si: () => fenetre('sans prix'), cible: '#modal-root > :last-child:not(:has([name="reason"])) #ok', cote: 'dessus', faire: 'clic',
          titre: 'Sans prix ?', texte: 'Tu n\'as pas tapé de prix : SkanFact vérifie que le bien sort <b>sans être vendu</b> (mis au rebut, volé), et te redit la moins-value. Si tu l\'as vendu, « Annuler » te ramène au prix.',
          action: 'Clique sur <b>« Oui, sans prix »</b> si c\'est un rebut.', fait: () => aucuneFenetre(), essai: { clic: true } }
      ]
    });

    visite({
      id: 'deposer-cnss', theme: 'personnel', type: 'faire', duree: '1 min', page: '#/paie',
      titre: 'Préparer la déclaration CNSS du trimestre',
      resume: 'Les salaires du trimestre, salarié par salarié, prêts à recopier.',
      mots: ['cnss', 'declaration', 'trimestre', 'cotisations', 'deposer'],
      si: () => bulletins() > 0,
      manque: { texte: 'Il te faut d\'abord des bulletins — la déclaration les additionne.', visite: 'bulletin' },
      mesure: () => deposees(), but: n0 => deposees() > n0,
      bravo: 'La déclaration est notée déposée',
      conclusion: 'SkanFact ne dépose rien et ne se connecte à aucune administration : « Marquer déposée » est ton pense-bête, pour que le rappel s\'arrête. Si tu t\'es trompé : « Annuler » dans le bandeau du bas, ou plus tard choisis « La CNSS », puis ce trimestre : son bouton devient « Retirer « déposée » ».',
      etapes: [
        { page: '#/paie', avant: sousVue('#p-tabs', 'bulletins', 'declarations'), cible: '#dc-verses', cote: 'dessous', titre: 'Ce qui reste à déposer',
          texte: 'En tête, chaque déclaration que les bulletins rendent due, avec son échéance et son montant. Une échéance <b>dépassée</b> est en orange : c\'est elle qu\'il faut déposer en premier. « Préparer » ouvre la sienne.' },
        // (1.390.465) Une déclaration à la fois sous la liste : la visite montre celle de la CNSS.
        { avant: () => { const b = $('#dc-vues [data-dc="cnss"]'); if (b) b.click(); return !!b; }, cible: ['#cn-etat', '#d-quarter'], cote: 'dessus', titre: 'Ce que tu verses à la CNSS',
          texte: 'Choisis le trimestre en haut à droite. D\'abord le total à verser ; plus bas, un salarié par ligne : son salaire soumis (l\'assiette), sa part, la tienne et l\'accident du travail. Un matricule CNSS qui manque est nommé entre les deux.' },
        { cible: ['#cn-fichier-bloc', '#cn-fichier'], cote: 'dessus', facultatif: true, titre: 'Le fichier à déposer',
          texte: '<b>« Fabriquer le fichier CNSS… »</b> écrit le fichier de télédéclaration des salaires : tu le déposes sur le portail de la CNSS au lieu d\'y taper chaque salarié. Il porte le nom que la CNSS exige — <b>ne le renomme pas</b>. S\'il manque une information (un numéro d\'assuré, ton matricule d\'employeur), la ligne le dit, avec le bouton qui ouvre la bonne fiche. Il se fabrique une fois le trimestre <b>terminé</b>. Sur le portail, vérifie que le nombre de salariés et le total sont ceux du tableau.' },
        { cible: '#cn-csv', cote: 'dessous', facultatif: true, titre: 'Pour recopier',
          texte: '« Exporter en CSV » te donne le tableau à recopier sur le portail de la CNSS, ou à envoyer à ton comptable.' },
        { avant: () => { deposeesAvant = deposees(); }, cible: ['#view [data-file]:not([disabled])', '#cn-file:not([disabled])', '#cn-file'], cote: 'dessus', faire: 'clic',
          titre: 'Marquer déposée', texte: 'Une fois la déclaration déposée sur le portail. Le bouton d\'un trimestre qui n\'est pas terminé est éteint : on ne déclare pas un trimestre qui peut encore changer — c\'est pourquoi celui qui est dû se marque depuis « À déposer ».',
          action: 'Clique sur {bouton} si tu l\'as déposée.', fait: () => deposees() > deposeesAvant || !!$('#modal-root #pd-ok'), essai: { clic: true } },
        // (1.390.389) La fenêtre du paiement s'ouvre alors : le guide disait « La visite t'attend » sans rien expliquer.
        { si: () => aucuneFenetre() || !!$('#modal-root #pd-ok'), cible: '#modal-root #pd-ok', cote: 'dessus', faire: 'clic',
          titre: 'Le jour et le compte', texte: 'Le montant vient des bulletins. Dis quel jour tu l\'as payée, et de quel compte : ta trésorerie suit.',
          action: 'Clique sur {bouton}.', fait: () => deposees() > deposeesAvant, essai: { clic: true } }
      ]
    });

    visite({
      id: 'document-rh', theme: 'personnel', type: 'faire', duree: '1 min', page: () => ctx.premier('salarie'), pages: ['paie', 'salarie'],
      titre: 'Établir une attestation de travail',
      resume: 'Attestation, certificat de travail, solde de tout compte : prêts à signer, en PDF.',
      mots: ['attestation', 'certificat de travail', 'solde de tout compte', 'document salarie'],
      si: () => nb('employees') > 0,
      manque: { texte: 'Il te faut d\'abord un salarié.', visite: 'salarie' },
      bravo: 'Tu sais établir un document du personnel',
      conclusion: 'Le PDF porte la raison sociale et le matricule de ta société, et le nom du gérant qui signe s\'il est renseigné dans Réglages → Entreprise. Un certificat de travail ne dit que les dates et l\'emploi — jamais le motif du départ.',
      etapes: [
        { page: () => ctx.premier('salarie'), cible: '[data-fs="doc"]', cote: 'dessous', faire: 'clic',
          titre: 'Établir un document', texte: 'Sur la fiche du salarié : le document porte ses informations.',
          action: 'Clique sur <b>« Un document… »</b>.', fait: () => !!$('#modal-root .modal'), essai: { clic: true } },
        { cible: '#modal-root .modal .hf-cartes', cote: 'droite', titre: 'Le document',
          texte: 'L\'attestation dit que la personne travaille chez toi ; le certificat, qu\'elle y a travaillé ; le solde de tout compte, ce que tu lui verses à son départ. Ce qui manque (le gérant, sa civilité, sa CIN) se dit dessous, avec le bouton qui le renseigne.' },
        { cible: '#modal-root .modal .hf-salaire input', cote: 'droite', facultatif: true, titre: 'Le salaire',
          texte: 'Il ne figure sur une attestation que si tu le coches : c\'est une information personnelle du salarié.' },
        { cible: '#modal-root .modal #hf-apercu', cote: 'gauche', titre: 'La page elle-même',
          get texte() { return `${auDoigt() ? 'La' : 'À droite, la'} page A4 telle qu\'elle sortira : en page entière, ou en pleine largeur pour la lire.`; } },
        { cible: '#modal-root .modal .modal-actions .btn-primary', cote: 'dessus', titre: 'Exporter en PDF',
          texte: 'SkanFact prépare le PDF à ton en-tête et te demande <b>où l\'enregistrer</b>. L\'export s\'inscrit dans « Les documents faits » de la fiche, avec « Refaire ». Imprime-le, signe-le et appose ton cachet avant de le remettre.' }
      ]
    });

    visite({
      id: 'lire-tva', theme: 'compta', type: 'faire', duree: '2 min', page: '#/compta',
      titre: 'Lire ma TVA du mois',
      resume: 'Ce que tu as collecté, ce que tu récupères, et ce qui reste à payer.',
      mots: ['tva', 'tva a payer', 'declaration', 'credit de tva', 'collectee', 'deductible'],
      bravo: 'Tu sais lire ta TVA',
      conclusion: 'Recopie ces chiffres sur ta déclaration, ou laisse ton comptable les reprendre dans SkanFact Cabinet. Un crédit du mois se reporte tout seul sur le suivant.',
      etapes: [
        { page: '#/compta', avant: livre('tva'), cible: '#view .panel', cote: 'dessous', titre: 'La déclaration du mois',
          texte: 'La TVA de tes factures (collectée) moins celle de tes achats (déductible) et le crédit du mois d\'avant : ce qui reste, tu le paies. Si c\'est négatif, c\'est un <b>crédit</b> qui passe au mois suivant.' },
        { page: '#/compta', cible: ['#c-period', '#view select'], cote: 'dessous', facultatif: true, titre: 'Le mois',
          texte: 'Une déclaration porte sur UN mois : additionner les mois donnerait un chiffre faux à cause des reports.' }
      ]
    });

    visite({
      id: 'lire-seuil', theme: 'pilotage', type: 'faire', duree: '2 min', page: '#/marges',
      titre: 'Savoir à partir de quand je gagne de l\'argent',
      resume: 'Le seuil de rentabilité : le chiffre d\'affaires qui paie tes charges fixes.',
      mots: ['seuil de rentabilite', 'point mort', 'charges fixes', 'rentable'],
      bravo: 'Tu sais lire ton seuil de rentabilité',
      conclusion: 'Classe chaque charge en fixe ou variable une fois : le seuil se recalcule tout seul, mois après mois.',
      etapes: [
        { page: '#/marges', avant: onglet('#mg-tabs', 'seuil'), cible: ['#mg-body .mg-point', '#mg-body .mg-vide'], cote: 'dessous', titre: 'Le seuil',
          texte: 'Tes charges fixes (loyer, salaires, amortissements) divisées par ta marge sur chaque dinar vendu : c\'est le chiffre d\'affaires à partir duquel tu gagnes de l\'argent.' },
        { page: '#/marges', cible: '#mg-body .mg-fv', cote: 'dessus', facultatif: true, titre: 'Fixe ou variable ?',
          texte: 'Une charge fixe se paie même sans rien vendre ; une variable suit tes ventes. Le classement se règle ici, catégorie par catégorie.' }
      ]
    });

    visite({
      id: 'lire-garanties', theme: 'stock', type: 'faire', duree: '1 min', page: '#/garanties',
      titre: 'Voir les garanties qui se terminent',
      resume: 'Un client appelle, ou sa garantie finit : la page répond.',
      mots: ['garantie', 'fin de garantie', 'contrat de maintenance', 'parc', 'appareil en panne', 'numero de serie'],
      bravo: 'Tu sais suivre tes garanties',
      conclusion: 'Une fois le contrat ou le devis fait, le client passe dans « Déjà proposées » : la page ne te le redemande plus, et te dit s\'il a répondu.',
      etapes: [
        { page: '#/garanties', cible: ['#g-q', '#view'], cote: 'dessous', titre: 'Un client appelle ?',
          texte: 'Tape son numéro de série, l\'article ou son nom : tu vois tout de suite si l\'appareil est encore garanti, et jusqu\'à quand.' },
        { page: '#/garanties', cible: '#gt-onglets', cote: 'dessous', facultatif: true, titre: 'Une liste à la fois',
          texte: 'À proposer, déjà proposées, sous garantie, finies : chaque chiffre ouvre sa liste.' },
        { page: '#/garanties', cible: '#g-days', cote: 'dessous', facultatif: true, titre: 'L\'horizon',
          texte: 'Les garanties qui se terminent dans les 30, 60, 90 jours… Choisis jusqu\'où tu regardes.' },
        { page: '#/garanties', cible: '#gt-corps .lf-tab', cote: 'dessous', facultatif: true, titre: 'Qui, quoi, quand',
          texte: 'Une ligne par client ; touche-la pour voir ses appareils et leurs numéros. <b>« Proposer un contrat »</b> fait une seule pièce pour tous.' }
      ]
    });

    visite({
      id: 'modules', theme: 'reglages', type: 'faire', duree: '1 min', page: '#/parametres',
      titre: 'Choisir ce qui s\'affiche dans le menu',
      resume: 'Masque ce dont tu n\'as pas besoin ; rien n\'est supprimé.',
      mots: ['modules', 'menu', 'masquer', 'afficher'],
      bravo: 'Tu sais choisir ton menu',
      conclusion: 'Un module masqué garde ses données, et revient d\'un clic.',
      etapes: [
        { page: '#/parametres', avant: onglet('#set-tabs', 'modules'), cible: ['#p-modules', '#view'], cote: 'dessus', titre: 'Tes modules', texte: 'Allume ce que tu veux voir dans le menu. La paie, le stock, les immobilisations… n\'apparaissent que si tu en as besoin.' }
      ]
    });

    // ======================================================================= L'APPLICATION ET TES FICHIERS

    visite({
      id: 'signaler', theme: 'appli', type: 'faire', duree: '1 min', page: '#/parametres',
      titre: 'Signaler un problème ou proposer une idée',
      resume: 'Une demande au support, avec la version, la page et, si tu le coches, le journal de cet écran ; la réponse revient ici.',
      mots: ['probleme', 'bug', 'signaler', 'support', 'idee', 'amelioration', 'journal', 'depannage', 'contact'],
      bravo: 'Tu sais à qui parler',
      conclusion: 'SkanFact est écrit par une seule personne : ce que tu signales, et ce que tu proposes, décide de la suite.',
      etapes: [
        { page: '#/parametres', avant: onglet('#set-tabs', 'aide'), cible: '#p-depannage', cote: 'dessus', titre: 'Aide et dépannage',
          texte: 'Quand quelque chose ne va pas, ou quand quelque chose te manque.' },
        { page: '#/parametres', cible: '#set-support', cote: 'dessous', titre: 'Signaler un problème',
          texte: 'Écris au support : la demande part avec la version et la page, et le <b>journal de cet écran</b> si tu le coches. La réponse revient ici, dans « Tes demandes au support ».' },
        { page: '#/parametres', cible: '#set-idee', cote: 'dessous', titre: 'Proposer une amélioration',
          texte: 'Ce que tu aimerais faire, puis comment tu t\'en sors aujourd\'hui : c\'est la seconde réponse qui apprend le plus.' },
        { page: '#/parametres', cible: '#set-log', cote: 'dessous', facultatif: true, titre: 'Le journal',
          texte: 'Les erreurs que l\'écran a notées depuis son ouverture : tu peux les lire avant de les envoyer.' }
      ]
    });

    // ======================================================================= CHAQUE PAGE
    // La visite d'une page se LIT sur l'écran (visite.js, `etapesDeLaVue`) : l'en-tête, les
    // onglets (chacun devient un chapitre), les filtres, chaque panneau, chaque tableau — et chaque
    // bouton nommé et expliqué. Ce qui s'écrit ici, c'est la présentation de la page.
    // Ce qu'il faut avoir pour voir la page d'un objet, et la visite qui le fabrique.
    const FICHE_MANQUE = {
      doc: { texte: 'Il te faut d\'abord une pièce — un devis ou une facture.', visite: 'premier-devis' },
      client: { texte: 'Il te faut d\'abord un client.', visite: 'premier-client' },
      contrat: { texte: 'Il te faut d\'abord un contrat récurrent (page « Facturation récurrente »).' },
      fournisseur: { texte: 'Il te faut d\'abord un fournisseur.', visite: 'fournisseur' },
      achat: { texte: 'Il te faut d\'abord une facture d\'achat.', visite: 'achat' },
      arrivage: { texte: 'Il te faut d\'abord une facture d\'achat de marchandises, avec ses articles « en stock ».', visite: 'achat' },
      affaire: { texte: 'Il te faut d\'abord une affaire (page « Marges », onglet Affaires).' },
      salarie: { texte: 'Il te faut d\'abord un salarié.', visite: 'salarie' },
      article: { texte: 'Il te faut d\'abord un article suivi en stock (fiche d\'une prestation du catalogue, case « Suivi en stock »).' },
      immo: { texte: 'Il te faut d\'abord la fiche d\'un bien.', visite: 'immobilisation' }
    };
    Object.keys(PAGES).forEach(r => {
      const P = PAGES[r];
      const cle = P.fiche;
      const ouvrir = cle ? () => (route() === r ? location.hash : ctx.premier(cle)) : '#/' + r;
      visite({
        id: 'page-' + r, theme: 'pages', type: 'page', route: r, duree: '2 min', titre: P.titre, resume: P.resume,
        mots: [r, P.titre.toLowerCase()], suite: [],
        // (essai sur la production) Une page « à venir » (la caisse, tant que le serveur ne l'a pas ouverte) affiche « arrive
        // bientôt » : sa visite décrivait « scanner, encaisser, rendre la monnaie » sur un écran qui n'en a rien. Elle ne se
        // propose pas (ni dans « Me guider », ni dans « Guide-moi », ni dans Ctrl K) tant que la page ne s'ouvre pas.
        visible: () => !pageAVenir(r),
        si: cle ? () => !!(route() === r || ctx.premier(cle)) : null,
        manque: cle ? FICHE_MANQUE[cle] : null,
        bravo: 'Tu connais cette page',
        conclusion: 'Chaque bouton a son explication. Tu retrouveras cette visite dans « Guide-moi », en haut de la page, avec l\'article complet et tout ce qu\'on peut y faire.',
        etapes: [
          { page: ouvrir, titre: P.titre, texte: P.texte },
          { page: ouvrir, titre: P.titre, deplier: () => ctx.Visite.etapesDeLaVue({ onglets: true }) }
        ]
      });
    });

    return L;
  }

  return { THEMES, PAGES, COULEUR_PAGE, ZONES, ONGLETS, BOUTONS: B, CHAMPS, MENUS, expliquer, zone, parcours, libelleDe, resume, couleurDe, iconeDe };
});
