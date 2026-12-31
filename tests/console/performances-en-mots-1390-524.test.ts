// « Performances », ce que la page dit avant de dessiner (web/console/src/performances.ts ; docs/console.md C15 et § 1.390.524) : les temps promis, ce qui
// coince et comment ça s'appelle, l'état en une phrase, le nombre de requêtes, la base et les exemplaires.
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { BUDGETS_VISION, routes as lesRoutes } from '../../serveur/console/performances.ts';
import { routesDuServeur } from '../../serveur/principal.ts';
import { hautDuTemps, seuilAGauche } from '../../web/console/src/axe.ts';
import {
  aOuvrir, ceQuiCoince, depuisLe, etatDesPerformances, laBase, laPart, laPromesseEnDetail, lesPromesses, lesRequetes, lExemplaire, nomDeRoute, NOMS_PRECIS, pasEncore,
  type Base, type Budget, type Performances, type Route,
} from '../../web/console/src/performances.ts';

const net = (t: string) => t.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const AUJ = '2026-10-14', DIX_MINUTES = 600_000;
// Un temps promis et ce qu'on a mesuré en face : `p95` nul avec un état grave, c'est au-delà de la dernière borne (une minute).
const promis = (id: Budget['id'], etat: Budget['etat'], p95: number | null, lectures = 400): Budget => {
  const b = BUDGETS_VISION.find((x) => x.id === id);
  if (!b) throw new Error(`promesse inconnue : ${id}`);
  return { id, budget: b.budget, ou: b.ou, sorte: b.sorte, raison: b.raison, etat, p95, part: p95 === null ? null : p95 / b.budget, lectures, trop: etat === 'nonmesure' && lectures > 0 };
};
const tenues = [promis('liste', 'bon', 100), promis('caisse', 'bon', 120), promis('comptes', 'bon', 400)];
const reste = (['cabinet', 'rattrapage', 'application', 'saisie'] as const).map((id) => promis(id, 'nonmesure', null, 0));
const route = (r: string, x: Partial<Route> = {}): Route => {
  const [methode = '', chemin = ''] = r.split(' ');
  return { route: r, methode, chemin, sorte: 'ecriture', geste: null, nom: null, n: 100, pannes: 0, partPannes: 0, p50: 40, p95: 80, p99: 120, lentes: 0, ia: false, ...x };
};
const vide = { points: [], total: { lectures: 0, p95: null, p50: null } };
const page = (x: Partial<Performances> = {}): Performances => ({
  aujourdhui: AUJ, periode: '24h', pas: DIX_MINUTES, seuils: { pannes: 0.01, lectures: 20 }, budgets: [...tenues, ...reste], sortes: { lecture: vide, caisse: vide, comptes: vide },
  budgetsDesSortes: { lecture: 300, caisse: 200, comptes: 1000 },
  trafic: { points: [{ debut: '', n: 600, pannes: 0, parMinute: 60 }, { debut: '', n: 1810, pannes: 3, parMinute: 181 }], avant: null, total: { n: 2410, pannes: 3, partPannes: 3 / 2410 }, totalAvant: null },
  routes: [route('GET /moi')], routesDepuis: AUJ, exemplaires: [], base: null, ...x,
});

describe('ce qu\'on a promis', () => {
  const une = (b: Budget) => { const [p] = lesPromesses(page({ budgets: [b] })); return p ? { ...p, temps: p.temps && net(p.temps), promis: net(p.promis), vide: p.vide && net(p.vide), part: p.part && Math.round(p.part * 100) } : null; };
  it('le temps mesuré, le temps promis, ce qu\'il en prend et son état', () => {
    expect(une(promis('liste', 'bon', 100))).toEqual({ id: 'liste', sorte: 'lecture', ton: 'bon', etat: 'Tenu', nom: 'Ouvrir une liste, une fiche', promis: 'promis : 300 ms', temps: '100 ms', part: 33, vide: null });
    expect(une(promis('caisse', 'attention', 200))).toMatchObject({ ton: 'attend', etat: 'Tout juste', temps: '200 ms', part: 100 });
    // Au-delà d'une minute, il n'y a plus de nombre : l'état dit grave, et la barre est pleine.
    expect(une(promis('comptes', 'grave', null))).toMatchObject({ ton: 'mal', etat: 'Pas tenu', temps: 'plus d\'une minute', part: 100, vide: null });
  });

  it('trop peu de requêtes : ni temps ni barre, et ce qu\'il manque', () => {
    expect([0, 1, 12].map((n) => une(promis('caisse', 'nonmesure', null, n))?.vide)).toEqual([
      'Aucune requête sur la période.', 'Une seule requête : trop peu pour le dire, il en faut 20.', '12 requêtes : trop peu pour le dire, il en faut 20.']);
    expect(une(promis('caisse', 'nonmesure', null, 12))).toMatchObject({ ton: 'calme', etat: 'Non mesuré', temps: null, part: null });
  });

  it('celles que le serveur mesure d\'un côté, celles qu\'aucune mesure ne suit de l\'autre, avec leur raison', () => {
    expect(lesPromesses(page()).map((p) => p.id)).toEqual(['liste', 'caisse', 'comptes']);
    expect(pasEncore(page()).map((x) => [x.nom, net(x.promis), x.raison])).toEqual([
      ['La balance de tout un cabinet', 'promis : 5 s', 'Comptée avec les autres listes, pas encore à part.'], ['Rattraper une journée de coupure', 'promis : 60 s', 'Rien ne le suit encore de bout en bout.'],
      ['Ouvrir l\'application', 'promis : 2 s', 'Se mesure chez le client, réseau compris.'], ['Saisir une ligne', 'promis : 100 ms', 'Se mesure chez le client, réseau compris.']]);
  });

  it('la pire s\'ouvre d\'office ; à égalité, la première', () => {
    const ouvre = (...l: Budget[]) => aOuvrir(lesPromesses(page({ budgets: l })));
    expect(ouvre(...tenues)).toBe('liste');
    expect(ouvre(promis('liste', 'bon', 100), promis('caisse', 'attention', 190), promis('comptes', 'grave', 1200))).toBe('comptes');
    expect(ouvre(promis('liste', 'nonmesure', null, 0), promis('caisse', 'bon', 100))).toBe('caisse');
    expect(aOuvrir([])).toBeNull();
  });

  it('ouverte, elle dit son plus lent, combien de temps elle n\'a pas été tenue, et sur combien de requêtes', () => {
    // Un pas vide : trois requêtes, pas de quoi juger ; ou quarante qui ont toutes passé la minute, et dont le temps n'a plus de nombre.
    const avec = (p95: (number | null)[], lectures: number, vides = 3) => net(laPromesseEnDetail(page({ sortes: { lecture: vide, comptes: vide, caisse: { points: p95.map((v) => ({ debut: '', p95: v, p50: v, lectures: v === null ? vides : 40 })), total: { lectures, p95: 200, p50: 100 } } } }), 'caisse'));
    expect(avec([100, 300, null, 250, 200], 15_002)).toBe('Le plus lent : 300 ms. Au-dessus du temps promis pendant 20 min, sur 15 002 requêtes.');
    // Pile au temps promis, elle est tenue.
    expect(avec([150, 200], 1234)).toBe('Le plus lent : 200 ms, jamais au-dessus du temps promis, sur 1 234 requêtes.');
    expect(avec([null, null], 12)).toBe('12 requêtes : trop peu pour le dire, il en faut 20.');
    expect(avec([150, null], 80, 40)).toBe('Le plus lent : plus d\'une minute. Au-dessus du temps promis pendant 10 min, sur 80 requêtes.');
  });
});

describe('le nom d\'une requête', () => {
  // Le contexte n'est lu qu'au moment de servir : déclarer les routes n'en demande aucun.
  const declarees = routesDuServeur({} as Contexte, { veille: null });
  it('chaque adresse du serveur a le sien, en français et court ; ceux qu\'on a écrits ici désignent une adresse déclarée', () => {
    const cles = new Map(declarees.map((r) => [`${r.methode} ${r.chemin}`, r.geste] as const));
    const nommees = lesRoutes([...cles.keys()].map((r) => [r, 'lecture', 1, 0, []]), cles);
    expect(nommees.length).toBe(cles.size);
    const noms = nommees.map((r) => [r.route, nomDeRoute(r)] as const);
    expect(noms.filter(([, nom]) => !nom)).toEqual([]);
    expect(noms.filter(([, nom]) => nom && (/[(:;]|console\.ecran|geste\./.test(nom) || nom.length > 95 || nom[0] !== nom[0]?.toUpperCase()))).toEqual([]);
    const connues: ReadonlySet<string> = new Set(cles.keys());
    expect(Object.keys(NOMS_PRECIS).filter((r) => !connues.has(r))).toEqual([]);
  });

  it('le geste qu\'elle déclare, arrêté avant ses explications ; sauf quand il couvre une adresse qu\'il dit mal', () => {
    const nom = (r: string, x: Partial<Route>) => nomDeRoute(route(r, x));
    expect(nom('POST /entreprises/:entreprise/dossier-v10/emettre', { geste: 'ventes.facture.emettre', nom: 'émettre une facture' })).toBe('Émettre une facture');
    expect(nom('POST /console/service/incidents', { geste: 'console.incidents.gerer', nom: 'gérer les alertes et les incidents du service (prendre une alerte ; clore un incident)' })).toBe('Gérer les alertes et les incidents du service');
    expect(nom('GET /console/croissance', { geste: 'console.mesure.voir', nom: 'voir la croissance : l\'entonnoir, les départs' })).toBe('Voir la croissance');
    // La cloche se lit avec le droit d'ouvrir une session : son nom le dirait mal.
    expect(nom('GET /console/avis', { geste: 'console.session', nom: 'ouvrir ta session de la console' })).toBe('Lire la cloche de la console');
    // Sans phrase du serveur : un geste du compte, puis ce qui se fait avant d'être entré.
    expect(nom('POST /pdf', { geste: 'compte.pdf.imprimer' })).toBe('Fabriquer un PDF');
    expect([nom('POST /connexion', { geste: 'public' }), nom('POST /connexion/code', { geste: 'public' }), nom('POST /console/connexion/code', { geste: 'public' })]).toEqual(['Se connecter', 'Se connecter', 'Entrer dans la console']);
    expect(nom('GET /inconnue', {})).toBeNull();
  });
});

describe('ce qui coince', () => {
  const l = (...routes: Route[]) => ceQuiCoince(page({ routes })).map((c) => [c.r.chemin, c.ton, ...c.faits.map(net)]);
  it('une panne, plus d\'une seconde, plus que promis : chacune dit ses faits, et le reste ne se montre pas', () => {
    expect(l(route('GET /moi', { n: 6800 }), route('POST /entreprises/:entreprise/dossier-v10/emettre', { n: 1878, pannes: 12 }))).toEqual([['/entreprises/:entreprise/dossier-v10/emettre', 'attend', '12 pannes sur 1 878 requêtes (0,64 %)']]);
    expect(l(route('POST /entreprises/:entreprise/dossier-v10/ticket', { sorte: 'caisse', n: 2900, p95: 250 }))).toEqual([['/entreprises/:entreprise/dossier-v10/ticket', 'attend', '250 ms pour 95 %, au lieu de 200 ms']]);
    // Pile au temps promis, rien ; et une écriture n'a rien de promis.
    expect(l(route('POST /entreprises/:entreprise/dossier-v10/ticket', { sorte: 'caisse', p95: 200 }), route('POST /pdf', { p95: 900 }))).toEqual([]);
    expect(l(route('GET /cabinets', { sorte: 'lecture', n: 19, lentes: 1, pannes: 1, p95: 400 }))).toEqual([['/cabinets', 'mal', 'une panne sur 19 requêtes (5,3 %)', 'une sur 19 a pris plus d\'une seconde', '400 ms pour 95 %, au lieu de 300 ms']]);
  });

  it('au-delà d\'une panne sur cent, c\'est trop souvent : elles passent devant, puis celles qui touchent le plus de monde', () => {
    expect(l(route('POST /a', { n: 211, lentes: 40 }), route('POST /b', { n: 430, pannes: 5 }), route('POST /c', { n: 5000, lentes: 90 }), route('POST /d', { n: 44, pannes: 6 }), route('POST /e', { n: 100, pannes: 1 })).map((x) => x.slice(0, 2)))
      .toEqual([['/d', 'mal'], ['/b', 'mal'], ['/c', 'attend'], ['/a', 'attend'], ['/e', 'attend']]);
  });

  it('une adresse qui attend l\'IA prend le temps de l\'IA : elle ne coince que si elle tombe en panne', () => {
    const ia = (x: Partial<Route>) => route('POST /entreprises/:entreprise/achats/lecture', { ia: true, n: 31, lentes: 31, p95: 15_000, ...x });
    expect(l(ia({}))).toEqual([]);
    expect(l(ia({ pannes: 2 }))).toEqual([['/entreprises/:entreprise/achats/lecture', 'mal', '2 pannes sur 31 requêtes (6,5 %)']]);
  });

  it('une part se dit avec ce qu\'il faut de chiffres', () => {
    expect([0.1364, 0.1, 0.0233, 0.02, 0.01, 0.0064, 0.00001, 0].map((x) => net(laPart(x)))).toEqual(['14 %', '10 %', '2,3 %', '2 %', '1 %', '0,64 %', '< 0,01 %', '0 %']);
  });
});

describe('l\'état en une phrase', () => {
  const etat = (x: Partial<Performances>) => { const e = etatDesPerformances(page(x)); return [e.ton, net(e.dit), net(e.suite)]; };
  const liste = 'Ouvrir une liste, une fiche : 100 ms pour 95 % des requêtes ; promis : 300 ms.';
  it('tout répond vite ; ou les temps promis sont tenus et quelque chose coince', () => {
    expect(etat({})).toEqual(['bon', 'Tout répond vite', liste]);
    expect(etat({ routes: [route('POST /pdf', { lentes: 2 })] })).toEqual(['bon', 'Les temps promis sont tenus', `${liste} Une chose coince, plus bas.`]);
    expect(etat({ routes: ['a', 'b', 'c'].map((x) => route(`POST /${x}`, { lentes: 2 })) })).toEqual(['bon', 'Les temps promis sont tenus', `${liste} 3 choses coincent, plus bas.`]);
  });

  it('tout juste, une promesse qui n\'est pas tenue, puis plusieurs : la première se nomme', () => {
    expect(etat({ budgets: [promis('liste', 'bon', 100), promis('caisse', 'attention', 200)] })).toEqual(['attend', 'Tout juste dans le temps promis', 'Encaisser un ticket : 200 ms pour 95 % des requêtes ; promis : 200 ms.']);
    const mal = [promis('liste', 'attention', 300), promis('caisse', 'grave', 400), promis('comptes', 'grave', 1500)];
    expect(etat({ budgets: mal.slice(0, 2) })).toEqual(['mal', 'Une promesse n\'est pas tenue', 'Encaisser un ticket : 400 ms pour 95 % des requêtes ; promis : 200 ms.']);
    expect(etat({ budgets: mal })).toEqual(['mal', '2 promesses ne sont pas tenues', 'Encaisser un ticket : 400 ms pour 95 % des requêtes ; promis : 200 ms.']);
  });

  it('des requêtes tombent en panne : au-delà d\'une sur cent, cela passe avant tout le reste', () => {
    const avec = (n: number, pannes: number) => etat({ budgets: [promis('caisse', 'grave', 400)], trafic: { points: [], avant: null, totalAvant: null, total: { n, pannes, partPannes: pannes / n } } });
    expect(avec(1000, 31)).toEqual(['mal', 'Des requêtes tombent en panne', '3,1 % sont restées sans réponse sur les dernières 24 heures ; l\'alerte part à plus de 1 %.']);
    expect(avec(1000, 10)[1]).toBe('Une promesse n\'est pas tenue');
  });

  it('sans une mesure, l\'état n\'est jamais vert', () => {
    expect(etat({ budgets: (['liste', 'caisse', 'comptes'] as const).map((id) => promis(id, 'nonmesure', null, 3)), periode: '1h' })).toEqual(['calme', 'Non mesuré', 'Pas assez de requêtes sur la dernière heure pour le dire.']);
  });
});

describe('combien de requêtes, la base, les exemplaires', () => {
  const total = (n: number) => ({ n, pannes: 0, partPannes: n ? 0 : null });
  const dit = (n: number, avant: number | null, parMinute = 60) => net(lesRequetes(page({ trafic: { points: [{ debut: '', n, pannes: 0, parMinute }], avant: null, total: total(n), totalAvant: avant === null ? null : total(avant) } })));
  it('leur nombre, contre la période d\'avant quand la base la garde encore, et la minute la plus chargée', () => {
    expect(dit(88_433, 64_082, 181.4)).toBe('88 433 sur les dernières 24 heures, 38 % de plus que sur la période d\'avant, jusqu\'à 181 par minute.');
    expect(dit(880, 1000, 8.26)).toBe('880 sur les dernières 24 heures, 12 % de moins que sur la période d\'avant, jusqu\'à 8,3 par minute.');
    expect(dit(1003, 1000, 7.96)).toBe('1 003 sur les dernières 24 heures, autant que sur la période d\'avant, jusqu\'à 8 par minute.');
    expect([dit(5, 0), dit(1, null)]).toEqual(['5 sur les dernières 24 heures, aucune sur la période d\'avant, jusqu\'à 60 par minute.', 'Une sur les dernières 24 heures, jusqu\'à 60 par minute.']);
    expect(dit(0, 40)).toBe('Aucune sur les dernières 24 heures.');
  });

  const base: Base = { connexions: 6, maxConnexions: 100, enMemoire: 0.998, annulations: 0.0002, blocages: 0, fichiersTemporaires: 0, octetsTemporaires: 0, taille: 61_865_984, depuis: null };
  const lignes = (x: Partial<Base>) => laBase({ ...base, ...x }).map((r) => [r.nom, net(r.valeur), r.sous && net(r.sous), r.mal]);
  it('la base : ses nombres, et ce qui doit se regarder en couleur, avec sa raison', () => {
    expect(lignes({})).toEqual([['Connexions', '6 sur 100', null, false], ['Lu en mémoire', '99,8 %', null, false], ['Taille', '59 Mo', null, false], ['Blocages mutuels', '0', null, false], ['Tris faits sur le disque', '0', null, false], ['Gestes annulés', '0,02 %', null, false]]);
    // Au-delà de huit connexions sur dix, la suivante attend ; deux gestes qui s'attendent l'un l'autre, c'en est un de perdu.
    expect(lignes({ connexions: 80 })[0]).toEqual(['Connexions', '80 sur 100', null, false]);
    expect([lignes({ connexions: 81 })[0], lignes({ blocages: 2 })[3], lignes({ fichiersTemporaires: 127, octetsTemporaires: 377_487_360 })[4]]).toEqual([
      ['Connexions', '81 sur 100', null, true], ['Blocages mutuels', '2', 'deux gestes qui s\'attendaient l\'un l\'autre', true], ['Tris faits sur le disque', '127', '360 Mo écrits faute de mémoire', false]]);
    expect(lignes({ maxConnexions: null, enMemoire: null, annulations: null }).map((r) => r[1])).toEqual(['6', '—', '59 Mo', '0', '0', '—']);
  });

  it('un exemplaire sert, ou s\'est tu, depuis combien de temps', () => {
    const e = (x: Partial<Performances['exemplaires'][number]>) => { const r = lExemplaire({ nom: 'vps-1:8080', n: 600, pannes: 0, parMinute: 22.24, derniere: null, silence: 0, etat: 'bon', ...x }); return [r.ton, r.etat, net(r.dit)]; };
    expect(e({})).toEqual(['bon', 'Sert', '22 requêtes par minute dans la dernière heure, aucune panne.']);
    expect([e({ parMinute: 1.4, pannes: 1 })[2], e({ parMinute: 1.96, pannes: 4 })[2]]).toEqual(['1,4 requête par minute dans la dernière heure, une panne.', '2 requêtes par minute dans la dernière heure, 4 pannes.']);
    expect(e({ etat: 'attention', silence: 14 })).toEqual(['attend', 'S\'est tu', 'Plus rien depuis 14 min : arrêté, ou plus rien ne lui arrive.']);
  });

  it('depuis quand les adresses se comptent : minuit, hier, puis le jour', () => {
    expect(['2026-10-14', '2026-10-13', '2026-10-08'].map((routesDepuis) => depuisLe({ routesDepuis, aujourdhui: AUJ }))).toEqual(['depuis minuit', 'depuis hier', 'depuis le 08/10/2026']);
  });
});

describe('la courbe d\'un temps de réponse', () => {
  it('le temps promis reste en vue, un temps trois fois trop long aussi ; un pic isolé s\'arrête à quatre fois le promis', () => {
    expect(hautDuTemps(200, [80, null, 120])).toBe(260);
    expect(hautDuTemps(200, [80, null, 600, 0])).toBe(600);
    expect(hautDuTemps(200, [80, 30_000])).toBe(800);
    expect(hautDuTemps(200, [])).toBe(260);
  });

  it('l\'étiquette du temps promis se pose du côté qu\'il dépasse le moins', () => {
    expect(seuilAGauche([100, 100, 100, 100, 100, 100], 200, 2)).toBe(false);
    expect(seuilAGauche([null, 100, 100, 100, 100, 300], 200, 2)).toBe(true);
    // Autant d'un côté que de l'autre : à droite, là où on l'attend ; pile au temps promis ne dépasse pas.
    expect(seuilAGauche([300, 100, 100, 100, 300, 200], 200, 2)).toBe(false);
    expect(seuilAGauche([100, 300, 300, 300, 300, 300], 200, 2)).toBe(true);
  });
});
