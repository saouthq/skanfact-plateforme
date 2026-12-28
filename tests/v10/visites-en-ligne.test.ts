// Les visites guidées de l'entreprise, lues telles que le navigateur les reçoit : les fichiers repris (adaptations
// comprises) et le point de contact, exécutés dans un bac à sable. Une étape qui ne vise qu'un élément que la version
// en ligne ne montre pas doit être facultative : sinon la visite attend un bouton qui ne viendra jamais, et finit sur
// « Je suis perdu ».
//
// Lot achats (05/10/2026 ; docs/achats.md) : en ligne, le bouton « Joindre un justificatif… » n'existe pas (le serveur
// ne garde pas encore les fichiers), et la visite « Saisir une facture d'achat » l'attendait. Le parcours à la souris
// (tests/web/achats-lot.test.ts) ne le voyait que selon le moment du clic : le moteur saute de lui-même une étape
// absente quand on vient de cliquer (visite.js, `decider` : « avance »). Ce test lit la visite elle-même, sans horloge.

import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';


type Etape = { cible?: unknown; titre?: string; texte?: string; facultatif?: boolean; eclairer?: unknown; liste?: string };
type Visite = { id: string; titre?: string; etapes?: Etape[] };

// `etat` : les données et l'écran qu'une visite lit (1.379.0), pour jouer son but sans navigateur.
function charger(etat: { donnees?: () => unknown; fenetre?: () => boolean; hash?: () => string } = {}) {
  const element = () => ({
    style: {}, classList: { add: () => undefined, remove: () => undefined, toggle: () => undefined, contains: () => false },
    setAttribute: () => undefined, appendChild: () => undefined, addEventListener: () => undefined, querySelector: () => null, querySelectorAll: () => [],
  });
  const document = {
    createElement: element, head: element(), body: element(), documentElement: element(),
    addEventListener: () => undefined, removeEventListener: () => undefined, querySelectorAll: () => [],
    querySelector: (sel: string) => (etat.fenetre?.() && String(sel).includes('#modal-root .modal') ? element() : null),
  };
  const bac: Record<string, unknown> = {
    sessionStorage: { getItem: () => 'jeton', setItem: () => undefined, removeItem: () => undefined },
    localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    location: { search: '?e=00000000-0000-4000-8000-000000000000', pathname: '/v10/', get hash() { return etat.hash?.() ?? ''; }, replace: () => undefined },
    URLSearchParams, document, console, navigator: { onLine: true },
    // Rien ne part ni ne s'attend : seules les définitions comptent ; le mandat (le panneau « Ton cabinet comptable »)
    // répond « aucun », pour que le panneau se dessine.
    fetch: (url: string) => (String(url).endsWith('/mandat') ? Promise.resolve({ status: 200, ok: true, text: async () => '{"mandat":null}' }) : new Promise(() => undefined)),
    setTimeout: () => 0, clearTimeout: () => undefined, setInterval: () => 0, clearInterval: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined, matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
    MutationObserver: class { observe() { return undefined; } disconnect() { return undefined; } },
    // La copie du poste (brique 72) : sans objet ici.
    SkanPoste: new Proxy({}, { get: () => () => undefined }),
  };
  bac.window = bac;
  bac.self = bac;
  vm.createContext(bac);
  for (const f of ['plateforme/pont.js', 'v10/visite.js', 'v10/visites.js']) vm.runInContext(lireEcran(f), bac, { filename: f });
  const pont = bac.skanfact as { piecesJointes?: boolean; dessinerMandat: (el: unknown) => Promise<void> };
  const visites = (bac.SkanVisites as { parcours: (ctx: unknown) => Visite[] }).parcours({
    data: () => etat.donnees?.() ?? {}, premier: () => null, estDemo: () => false, editeur: () => false, Visite: bac.Visite, G: { INFO: {} },
  });
  return { pont, visites, moteur: bac.Visite as { decider: (s: Record<string, unknown>) => string | null } };
}

// Les sélecteurs d'une étape (un seul, ou plusieurs essayés dans l'ordre), chacun coupé à ses virgules du premier niveau.
function alternatives(cible: unknown): string[] {
  const liste = typeof cible === 'string' ? [cible] : Array.isArray(cible) ? cible.filter((x): x is string => typeof x === 'string') : [];
  return liste.flatMap((s) => {
    const parts: string[] = [];
    let profondeur = 0;
    let courant = '';
    for (const c of s) {
      if (c === '(' || c === '[') profondeur++;
      if (c === ')' || c === ']') profondeur--;
      if (c === ',' && profondeur === 0) { parts.push(courant); courant = ''; } else courant += c;
    }
    return [...parts, courant].map((x) => x.trim()).filter(Boolean);
  });
}

describe('les visites de l\'entreprise, en ligne', () => {
  const { pont, visites, moteur } = charger();
  // Ce que la version en ligne ne montre pas : le bouton du justificatif tant que le serveur ne garde pas les fichiers
  // (`piecesJointes`, web/v10/achats-lot.txt). (1.390.75) Les panneaux de l'application de bureau ne sont plus cachés :
  // ils n'existent plus, et le test qui suit exige que les visites n'en visent aucun.
  const absents = pont.piecesJointes === false ? ['#attach-top'] : [];
  const absente = (alt: string) => absents.some((a) => new RegExp(`${a}(?![\\w-])`).test(alt));
  const surUnAbsent = (e: Etape) => { const a = alternatives(e.cible); return a.length > 0 && a.every(absente); };

  it('dans « Saisir une facture d\'achat », l\'étape du justificatif vise un bouton qui existe en ligne (1.89.0)', () => {
    const achat = visites.find((v) => v.id === 'achat');
    const etapes = achat?.etapes ?? [];
    // Le test mesure : l'étape du justificatif est lue, et elle ne vise plus un élément absent.
    expect(etapes.map((e) => e.titre)).toContain('Le justificatif d\'abord');
    expect(pont.piecesJointes).toBe(true);
    expect(etapes.filter(surUnAbsent).map((e) => e.titre)).not.toContain('Le justificatif d\'abord');
    expect(etapes.filter(surUnAbsent).filter((e) => !e.facultatif).map((e) => e.titre)).toEqual([]);
  });

  // Retour de Skander (05/10/2026 ; docs/exemple.md) : en refaisant la découverte en ligne, neuf visites attendaient un
  // panneau absent (les sauvegardes, les mises à jour, la licence…). (1.390.75) Ces visites et ces panneaux sont retirés
  // du code : une visite ne vise plus aucun panneau des Paramètres qui n'existe pas dans l'application.
  it('aucune visite ne vise un panneau des Paramètres que l\'application ne pose pas', () => {
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    const poses = new Set([...app.matchAll(/'(p-[a-z0-9-]+)': \{ onglet:/g)].map((m) => m[1]));
    for (const m of app.matchAll(/id="(p-[a-z0-9-]+)"/g)) poses.add(m[1]);
    // (1.390.212) La cible ET ce que l'étape éclaire à côté : une étape posée sur une case existante qui éclaire un
    // panneau disparu décrit, dans sa bulle, un panneau que personne ne voit.
    const vises = visites.flatMap((v) => (v.etapes ?? []).flatMap((e) => [...alternatives(e.cible), ...alternatives(e.eclairer)])
      .flatMap((c) => [...c.matchAll(/#(p-[a-z0-9-]+)/g)].map((m) => ({ visite: v.id, panneau: m[1] }))));
    // Le test mesure : des visites visent bien des panneaux des Paramètres.
    expect(vises.length).toBeGreaterThan(3);
    expect(vises.filter((x) => !poses.has(x.panneau)).map((x) => `${x.visite} : #${x.panneau}`)).toEqual([]);
    expect(visites.filter((v) => ['sauvegarde', 'restaurer', 'motdepasse', 'mise-a-jour', 'licence', 'paquet', 'recevoir-cloture'].includes(v.id))).toEqual([]);
  });

  // Lot onboarding (09/10/2026) : « Relier mon comptable » faisait taper son adresse et importer son fichier
  // d'appairage, pour des paquets qui n'existent plus en ligne ; on confie son dossier par le code du cabinet (un mandat).
  it('« Confier mon dossier à mon comptable » ne vise que le panneau du mandat ; la visite du paquet n\'est plus proposée', async () => {
    const relier = visites.find((v) => v.id === 'relier-comptable');
    const cibles = (relier?.etapes ?? []).flatMap((e) => alternatives(e.cible));
    // Le panneau, dessiné comme dans Comptabilité → Cabinet, sans mandat encore (pont.js, `dessinerMandat`) ; son cadre
    // vient de l'onglet (web/v10/questions-client.txt).
    // (1.94.0) Ses cases reçoivent Entrée : un nœud qui en a les gestes.
    type Noeud = { innerHTML: string; addEventListener: () => void; querySelector: () => Noeud; querySelectorAll: () => Noeud[] };
    const noeud = (): Noeud => ({ innerHTML: '', addEventListener: () => {}, querySelector: () => noeud(), querySelectorAll: () => [] });
    const panneau = noeud();
    await pont.dessinerMandat(panneau);
    const dessines = new Set([...panneau.innerHTML.matchAll(/id="([^"]+)"/g)].map((m) => `#${m[1]}`));
    // (1.390.459) L'onglet pose ce cadre lui-même (compta-cabinet.js) : tant que le dossier n'est pas confié, le panneau est dedans.
    if (lireEcran('v10/app.js').includes('<div class="panel" id="p-cabinet-mandat"><h2>Ton cabinet comptable</h2><div id="cab-pair">')) dessines.add('#p-cabinet-mandat');
    // Le test mesure : la visite est lue, et le panneau dessiné.
    expect(relier?.titre).toBe('Confier mon dossier à mon comptable');
    // 1.77.0 : dans l'ordre du panneau — ce qu'on confie, l'invitation par e-mail, puis le code.
    expect(cibles).toEqual(['#p-cabinet-mandat', '#mandat-perimetre', '#mandat-inviter', '#mandat-code', '#mandat-confier']);
    expect(cibles.filter((c) => !dessines.has(c))).toEqual([]);
    expect(JSON.stringify(relier)).not.toMatch(/appairage|paquet|adresse de ton comptable/i);
    expect(visites.some((v) => v.id === 'paquet')).toBe(false);
  });

  // La découverte, jouée en entier sur l'exemple versé (05/10/2026), décrivait l'application de bureau en cinq bulles :
  // l'exemple qui « rend tes données », le paquet du comptable, ses réponses « dans le paquet du mois », sa clôture par
  // fichier, la copie vers une clé USB — et sa fin parlait de licence.
  it('la découverte proposée en ligne ne décrit pas l\'application de bureau', () => {
    const decouvrir = visites.find((v) => v.id === 'decouvrir');
    const phrases: string[] = [];
    const lire = (o: unknown, vus = new Set<unknown>()) => {
      if (typeof o === 'string') { if (/\s/.test(o)) phrases.push(o.replace(/<[^>]+>/g, '')); return; }
      if (!o || typeof o !== 'object' || vus.has(o)) return;
      vus.add(o);
      for (const v of Object.values(o)) lire(v, vus);
    };
    lire(decouvrir);
    // (1.390.69) Sa fin aussi : depuis la 1.390.62, la conclusion est une fonction (elle suit la largeur de l'écran), et ce
    // test ne lisait plus que des textes — il ne voyait plus la phrase qu'il garde.
    const conclusion = (decouvrir as { conclusion?: unknown } | undefined)?.conclusion;
    expect(typeof conclusion).toBe('function');
    lire((conclusion as () => string)());
    // Le test mesure : la découverte est lue, bulle par bulle.
    expect(phrases.length).toBeGreaterThan(40);
    expect(phrases.filter((t) => /paquet|clé USB|iCloud|OneDrive|licence|fichier de clôture|t'envoie sa clôture|rend tes (vraies )?données|mises de côté/i.test(t))).toEqual([]);
  });

  // Lot débutant 2 (12/10/2026 ; docs/debutant.md) : réunir les notes et les pièces jointes d'un devis en UNE étape faisait
  // parler la bulle des pièces jointes, que la version en ligne ne montre pas (vu à la souris). Une étape facultative
  // posée sur un élément absent se saute d'elle-même ; ce qu'une étape éclaire À CÔTÉ de sa cible, lui, ne se saute pas.
  it('ce qu\'une étape éclaire à côté de sa cible existe en ligne : la bulle ne décrit pas un panneau absent', () => {
    const eclaire = (e: Etape) => alternatives(e.eclairer);
    const fautives = visites
      .flatMap((v) => (v.etapes ?? []).filter((e) => eclaire(e).some(absente)).map((e) => `${v.id} : ${e.titre}`));
    expect(fautives).toEqual([]);
    // Le test mesure : des étapes éclairent bien quelque chose à côté de leur cible.
    expect(visites.flatMap((v) => v.etapes ?? []).filter((e) => eclaire(e).length > 0).length).toBeGreaterThan(3);
  });

  // Lot débutant 2 : « Faire un devis » comptait 24 étapes, une par case, et « Faire une facture » 25 — trop long pour une
  // première pièce (vu à la souris). Les cases de l'en-tête déjà remplies ou facultatives se lisent ENSEMBLE, chacune avec
  // sa bulle ; ce qu'on écrit (l'objet) et ce qui change ce que le client paie (la retenue, le timbre) gardent leur
  // étape ; l'unité se lit avec la TVA de la ligne.
  it('« Faire un devis » et « Faire une facture » : les cases déjà remplies de l\'en-tête se lisent ensemble ; l\'objet, la retenue et le timbre gardent leur étape', () => {
    const CASE_ENSEMBLE = /\.datefield|name="(reference|lang|currency|status|discountRate)"|data-combo="projectId"/;
    for (const id of ['premier-devis', 'premiere-facture']) {
      const etapes = visites.find((v) => v.id === id)?.etapes ?? [];
      const ensemble = etapes.filter((e) => typeof e.liste === 'string');
      expect(ensemble.map((e) => e.titre), id).toEqual(['Les autres cases']);
      for (const c of ['.datefield', 'name="reference"', 'data-combo="projectId"', 'name="lang"', 'name="currency"', 'name="discountRate"']) expect(ensemble[0]?.liste, `${id} : ${c}`).toContain(c);
      // Aucune autre étape ne revient sur une de ces cases, une à une.
      expect(etapes.filter((e) => !e.liste && alternatives(e.cible).some((a) => CASE_ENSEMBLE.test(a))).map((e) => `${id} : ${e.titre}`)).toEqual([]);
      // L'objet garde son étape ; l'unité n'a plus la sienne, elle est éclairée avec la TVA de la ligne.
      expect(etapes.some((e) => alternatives(e.cible).some((a) => a.includes('name="subject"'))), id).toBe(true);
      expect(etapes.filter((e) => alternatives(e.cible).some((a) => a.includes('data-k="unit"'))).map((e) => e.titre), id).toEqual([]);
      expect(etapes.some((e) => alternatives(e.cible).some((a) => a.includes('data-k="vatRate"')) && alternatives(e.eclairer).some((a) => a.includes('data-k="unit"'))), id).toBe(true);
    }
    const facture = visites.find((v) => v.id === 'premiere-facture')?.etapes ?? [];
    expect(facture.some((e) => alternatives(e.cible).some((a) => a.includes('name="withholdingRate"')))).toBe(true);
    expect(facture.some((e) => alternatives(e.cible).some((a) => a.includes('name="applyStamp"')))).toBe(true);
  });

  // Lot débutant 2 : « Compléter ma fiche société » sautait le régime fiscal, juste sous l'adresse — c'est lui qui décide si
  // les factures portent de la TVA (vu à la souris : la quincaillerie restait au réel sans l'avoir choisi).
  it('« Compléter ma fiche société » montre le régime fiscal, avant la banque', () => {
    const etapes = visites.find((v) => v.id === 'societe')?.etapes ?? [];
    const rang = (motif: string) => etapes.findIndex((e) => alternatives(e.cible).some((a) => a.includes(motif)));
    expect(rang('name="taxRegime"')).toBeGreaterThan(-1);
    expect(etapes[rang('name="taxRegime"')]?.facultatif).toBeFalsy();
    expect(rang('name="taxRegime"')).toBeLessThan(rang('name="bank"'));
  });

  // Lot débutant 2 : un commerçant connaît le prix de l'étiquette, TTC ; la visite d'un article ne montrait que le hors
  // taxe, et la TVA et l'unité prenaient deux étapes.
  it('« Ajouter au catalogue » montre le prix TTC à côté du hors taxe, et l\'unité avec la TVA', () => {
    const etapes = visites.find((v) => v.id === 'article')?.etapes ?? [];
    const prix = etapes.find((e) => alternatives(e.cible).some((a) => a.includes('name="unitPrice"')));
    expect(alternatives(prix?.eclairer).some((a) => a.includes('#cat-ttc'))).toBe(true);
    expect(prix?.texte).toMatch(/TTC/);
    const tva = etapes.find((e) => alternatives(e.cible).some((a) => a.includes('name="vatRate"')));
    expect(alternatives(tva?.eclairer).some((a) => a.includes('#cat-unit'))).toBe(true);
    expect(etapes.filter((e) => alternatives(e.cible).some((a) => a.includes('#cat-unit') || a.includes('name="unit"'))).map((e) => e.titre)).toEqual([]);
  });

  // Une étape « faire » prépare son écran (la page, son onglet) pendant que la bulle dit déjà « J'attends ton geste » ;
  // le moteur ne prend la mesure d'entrée qu'une fois l'écran prêt. Le geste fait entre-temps (« + Nouvel article »)
  // trouvait la fenêtre déjà ouverte : « déjà fait », puis cette fenêtre prise pour une question posée par-dessus — « La
  // visite t'attend », sans un bouton (vu par les tests sur GitHub, une machine plus lente).
  // (1.390.196) Le client choisi dans la liste : la bulle attendait encore « C'est fait », posée sur les cases suivantes
  // (issue 4, ENTREE-13). Une étape `choix` avance au passage du vide au choisi ; une case où l'on tape, jamais d'elle-même.
  it('(1.390.196) choisir le client dans la liste fait avancer la visite ; taper une désignation attend « C\'est fait »', () => {
    const base = { cible: true, el: true, vu: true, facultatif: false, faire: true, mode: 'valeur', aFait: true, entree: false,
      clic: false, clicRecent: false, geste: true, essai: false, t: 900, defait: false };
    expect(moteur.decider({ ...base, choix: true, fait: true, faitAvant: false })).toBe('avancer');
    expect(moteur.decider({ ...base, choix: true, fait: false, faitAvant: false })).toBe('valeur');
    // Déjà choisi en entrant : « déjà rempli », pas d'avance d'elle-même.
    expect(moteur.decider({ ...base, choix: true, fait: true, faitAvant: undefined, entree: true })).toBe('valeur');
    expect(moteur.decider({ ...base, choix: true, fait: true, faitAvant: true })).toBe('valeur');
    // Une case où l'on tape : la première lettre ne dit pas que la frappe est finie.
    expect(moteur.decider({ ...base, fait: true, faitAvant: false })).toBe('valeur');
    // Les étapes « choisis le client / le fournisseur » portent le drapeau, et lui seul les distingue.
    const choix = visites.flatMap((v) => (v.etapes || []) as Array<Etape & { choix?: boolean; faire?: string; essai?: { combo?: number } }>)
      .filter((e) => e.faire === 'valeur' && e.essai?.combo);
    expect(choix.length).toBeGreaterThanOrEqual(5);
    for (const e of choix) expect(e.choix, e.titre).toBe(true);
  });

  // (1.390.213) Sur une machine lente, les clics passent avant le premier tour du moteur (180 ms) : le client choisi
  // PENDANT l'étape paraissait « déjà choisi en entrant », et la bulle attendait « C'est fait » (vu sur GitHub, 03edb148).
  // L'état pris à l'entrée de l'étape, quand l'écran était déjà là, sert d'état « avant » au premier tour.
  it('(1.390.213) un choix fait avant le premier tour compte comme fait pendant l\'étape', () => {
    const { moteur } = charger();
    const avantDuGeste = (moteur as unknown as { avantDuGeste: (a: boolean | undefined, e: boolean | undefined) => boolean | undefined }).avantDuGeste;
    expect(avantDuGeste(undefined, false)).toBe(false);
    expect(avantDuGeste(undefined, true)).toBe(undefined);
    expect(avantDuGeste(undefined, undefined)).toBe(undefined);
    expect(avantDuGeste(true, false)).toBe(true);
    expect(avantDuGeste(false, true)).toBe(false);
    // Le premier tour, le client déjà choisi : la visite avance, puisqu'il ne l'était pas en entrant.
    const base = { cible: true, el: true, vu: true, facultatif: false, faire: true, mode: 'valeur', aFait: true, choix: true,
      clic: false, clicRecent: false, geste: true, essai: false, t: 900, defait: false, fait: true };
    const avant = avantDuGeste(undefined, false);
    expect(moteur.decider({ ...base, faitAvant: avant, entree: avant === undefined })).toBe('avancer');
    // Le moteur prend bien cette mesure à l'entrée, et s'en sert au premier tour.
    const src = lireEcran('v10/visite.js');
    expect(src).toContain('const avant = avantDuGeste(cur.faitAvant, cur.faitEntree);');
    expect(src).toContain("if (surPlace && typeof e.fait === 'function' && typeof e.avant !== 'function' && typeof e.deplier !== 'function') {");
  });

  it('un geste fait pendant que l\'étape prépare son écran la fait avancer ; sans geste, elle dit « déjà fait »', () => {
    const entree = { cible: true, el: true, vu: true, facultatif: false, faire: true, mode: 'clic', aFait: true, fait: true, faitAvant: undefined,
      entree: true, clic: false, clicRecent: false, essai: false, t: 0, defait: false };
    expect(moteur.decider({ ...entree, geste: true })).toBe('avancer');
    expect(moteur.decider({ ...entree, geste: false })).toBe('dejaFait');
    // Le geste pas encore fait : on attend, geste ou pas.
    expect(moteur.decider({ ...entree, fait: false, geste: true })).toBe('present');
  });

  // (1.273.0, L9) L'accueil et la porte du premier jour disent la durée et les chapitres de la découverte et des premiers
  // pas avant que les visites soient chargées (app-2.js, `RESUME_VISITES`). Ce résumé dit ce que disent les visites.
  it('le résumé que l\'accueil montre avant de charger les visites dit leur durée et leurs chapitres', () => {
    const { visites, moteur } = charger();
    const code = lireEcran('v10/app.js').replace(/^\s*\/\/.*$/gm, '');
    const ecrit = /const RESUME_VISITES = (\{[^\n]*\});/.exec(code)?.[1];
    expect(ecrit).toBeTruthy();
    const resume = vm.runInNewContext(`(${ecrit})`) as Record<string, { duree: string; chapitres: number }>;
    const chapitres = (moteur as unknown as { chapitres: (e: unknown[]) => unknown[] }).chapitres;
    for (const id of ['decouvrir', 'premiers-pas']) {
      const v = visites.find((x) => x.id === id) as (Visite & { duree?: string }) | undefined;
      expect(v, id).toBeTruthy();
      expect(resume[id], id).toEqual({ duree: v?.duree, chapitres: chapitres(v?.etapes ?? []).length });
    }
  });
  // 1.379.0 (issue 14, ENTSOCLE-1) : en ligne, la facture est émise APRÈS la fermeture du récapitulatif (le serveur répond),
  // et « l'envoyer par e-mail » ouvre une fenêtre de plus. La visite concluait « la facture n'est pas émise ».
  it('« Émettre une facture » juge son but sur la pièce : émise, elle félicite, même si une fenêtre s\'ouvre ensuite', () => {
    let documents = [{ id: 'f1', type: 'facture', status: 'brouillon' }];
    let fenetre = true;
    const v = charger({ donnees: () => ({ documents }), fenetre: () => fenetre, hash: () => '#/doc/f1' }).visites.find((x) => x.id === 'emettre') as unknown as {
      mesure: () => number; but: (n0: number) => boolean; etapes: { fait?: () => boolean }[] };
    const n0 = v.mesure();
    const derniere = v.etapes.at(-1) as { fait: () => boolean };
    // Le récapitulatif fermé, le serveur n'a pas encore répondu : ni fait, ni atteint — la visite attend, elle ne conclut pas.
    fenetre = false;
    expect([derniere.fait(), v.but(n0)]).toEqual([false, false]);
    // Émise, et la fenêtre d'envoi s'ouvre : le but est atteint quand même.
    documents = [{ id: 'f1', type: 'facture', status: 'envoyée' }];
    fenetre = true;
    expect([derniere.fait(), v.but(n0)]).toEqual([true, true]);
  });

  // (1.387.95, issue 12 CABPORTEFEUILLE-24) `tete()` échappe ses textes : un appelant qui lui passait `h(p.titre)` les
  // échappait deux fois, et « Tenir la fiche d'un client » s'affichait « D&#39;UN CLIENT » dans la bulle qui attend.
  it('aucun appelant ne rééchappe ce que la tête de la bulle échappe déjà', () => {
    const src = lireEcran('v10/visite.js');
    const appels: string[] = [];
    for (const m of src.matchAll(/\btete\(/g)) {
      let i = (m.index ?? 0) + m[0].length, prof = 1;
      const debut = i;
      while (i < src.length && prof > 0) { const c = src[i]; if (c === '(') prof++; else if (c === ')') prof--; i++; }
      appels.push(src.slice(debut, i - 1));
    }
    expect(appels.length).toBeGreaterThan(3);
    expect(appels.filter((a) => /(^|,)\s*h\(/.test(a))).toEqual([]);
  });
});
