// « Performances » en mots (docs/console.md C15 et § 1.390.524 ; ecrans/Performances.tsx) : répond-on vite, ce qu'on a promis aux clients, ce qui coince et
// comment ça s'appelle, combien de requêtes. Pur : rien ne se dessine ici, et tests/console/performances-en-mots-1390-524.test.ts le relit.
import { dire, maj, phrase, selon, titre } from './langue.ts';
import { decimal, duree, entier, minutes, octets, pourCent } from './nombres.ts';
import { jourCourt, plusJours } from './temps.ts';

const P = 'console.ecran.service.pf';

// ── Ce que le serveur rend (serveur/console/performances.ts) ──────────────────────────────────────────────────────────
export type Sorte = 'lecture' | 'caisse' | 'comptes' | 'dossier' | 'ecriture' | 'console';
export type Dessinee = 'lecture' | 'caisse' | 'comptes';
export type IdPromesse = 'liste' | 'caisse' | 'comptes' | 'cabinet' | 'rattrapage' | 'application' | 'saisie';
type Etat = 'bon' | 'attention' | 'grave' | 'nonmesure';
export type Budget = { id: IdPromesse; budget: number; ou: 'serveur' | 'poste'; sorte: Sorte | null; raison: 'poste' | 'pas_a_part' | 'pas_branche' | null; etat: Etat; p95: number | null; part: number | null; lectures: number; trop: boolean };
export type PointSorte = { debut: string; p95: number | null; p50: number | null; lectures: number };
export type Route = {
  route: string; methode: string; chemin: string; sorte: Sorte; geste: string | null; nom: string | null; n: number; pannes: number; partPannes: number | null;
  p50: number | null; p95: number | null; p99: number | null; lentes: number; ia: boolean;
};
export type Exemplaire = { nom: string; n: number; pannes: number; parMinute: number; derniere: string | null; silence: number | null; etat: Etat };
export type Base = {
  connexions: number; maxConnexions: number | null; enMemoire: number | null; annulations: number | null; blocages: number; fichiersTemporaires: number; octetsTemporaires: number;
  taille: number; depuis: string | null;
};
type Compte = { n: number; pannes: number; partPannes: number | null };
export type Performances = {
  aujourdhui: string; periode: '1h' | '24h' | '7j' | '30j'; pas: number; seuils: { pannes: number; lectures: number }; budgets: Budget[];
  sortes: Record<Dessinee, { points: PointSorte[]; total: { lectures: number; p95: number | null; p50: number | null } }>; budgetsDesSortes: Record<Dessinee, number | null>;
  trafic: { points: { debut: string; n: number; pannes: number; parMinute: number }[]; avant: { n: number; pannes: number; parMinute: number }[] | null; total: Compte; totalAvant: Compte | null };
  routes: Route[]; routesDepuis: string; exemplaires: Exemplaire[]; base: Base | null;
};
export type Ton = 'bon' | 'attend' | 'mal' | 'calme';
const TON: Record<Etat, Ton> = { bon: 'bon', attention: 'attend', grave: 'mal', nonmesure: 'calme' };
// Une part et un débit se disent avec ce qu'il faut de chiffres : « 14 % », « 2,3 % », « 0,64 % » ; « 181 par minute », « 8,3 », jamais « 1,0 ».
export const laPart = (x: number) => pourCent(x, x < 0.01 ? 2 : x >= 0.1 || Math.round(x * 1000) % 10 === 0 ? 0 : 1);
const auDixieme = (n: number) => (n < 10 ? Math.round(n * 10) / 10 : Math.round(n));
const parMinute = (n: number) => decimal(auDixieme(n), Number.isInteger(auDixieme(n)) ? 0 : 1);
const laPeriode = (d: Pick<Performances, 'periode'>) => dire(`console.ecran.service.periode.texte.${d.periode}`);

// ── Ce qu'on a promis ────────────────────────────────────────────────────────────────────────────────────
// Un temps mesuré se dit par la borne de son seau : « 100 ms » veut dire « en moins de 100 ms ». Au-delà de la dernière borne, il n'a plus de nombre : la mesure
// arrive vide et l'état, lui, est grave.
export type Promesse = { id: IdPromesse; sorte: Dessinee; ton: Ton; etat: string; nom: string; temps: string | null; promis: string; part: number | null; vide: string | null };
const estDessinee = (s: Sorte | null): s is Dessinee => s === 'lecture' || s === 'caisse' || s === 'comptes';
export function laPromesse(b: Budget, sorte: Dessinee, d: Pick<Performances, 'seuils'>): Promesse {
  const juge = b.etat !== 'nonmesure';
  return {
    id: b.id, sorte, ton: TON[b.etat], etat: titre(`${P}.b.etat.${b.etat}`), nom: titre(`${P}.b.id.${b.id}`), promis: dire(`${P}.b.promis`, { duree: duree(b.budget) }),
    temps: juge ? duree(b.p95 ?? Infinity) : null, part: juge ? Math.min(1, b.part ?? 1) : null, vide: juge ? null : phrase(selonCle(b.lectures, `${P}.b.peu`), { n: entier(b.lectures), min: d.seuils.lectures }),
  };
}
const selonCle = (n: number, cle: string) => `${cle}_${n === 0 ? '0' : n === 1 ? '1' : 'n'}`;
export const lesPromesses = (d: Pick<Performances, 'budgets' | 'seuils'>): Promesse[] => d.budgets.flatMap((b) => (estDessinee(b.sorte) ? [laPromesse(b, b.sorte, d)] : []));
// Celles qu'aucune mesure ne suit encore, et pourquoi.
export const pasEncore = (d: Pick<Performances, 'budgets'>) => d.budgets.filter((b) => !estDessinee(b.sorte) && b.raison).map((b) => ({
  id: b.id, nom: titre(`${P}.b.id.${b.id}`), promis: dire(`${P}.b.promis`, { duree: duree(b.budget) }), raison: phrase(`${P}.b.raison.${b.raison ?? 'pas_branche'}`) }));
// Le temps d'un pas : vide avec assez de requêtes, il a passé la dernière borne (la réponse a perdu son nombre), et ne se tait pas pour autant.
export const tempsDuPas = (p: PointSorte, assez: number) => p.p95 ?? (p.lectures >= assez ? Infinity : null);
// Une promesse ouverte : son plus lent, combien de temps elle n'a pas été tenue, sur combien de requêtes.
export function laPromesseEnDetail(d: Performances, sorte: Dessinee): string {
  const s = d.sortes[sorte], budget = d.budgetsDesSortes[sorte], mesures = s.points.map((p) => tempsDuPas(p, d.seuils.lectures)).filter((v): v is number => v !== null);
  if (!mesures.length) return phrase(selonCle(s.total.lectures, `${P}.b.peu`), { n: entier(s.total.lectures), min: d.seuils.lectures });
  const auDessus = budget ? mesures.filter((v) => v > budget).length : 0;
  return phrase(auDessus ? `${P}.s.au_dessus` : `${P}.s.jamais`, { lent: duree(Math.max(...mesures)), duree: minutes((auDessus * d.pas) / 60_000), requetes: selon(s.total.lectures, `${P}.s.requetes`, { n: entier(s.total.lectures) }) });
}
// Celle qui s'ouvre d'office : la pire qu'on a mesurée ; sinon la première, qui dit pourquoi elle est vide.
const RANG: Record<Ton, number> = { mal: 0, attend: 1, bon: 2, calme: 3 };
export const aOuvrir = (l: readonly Promesse[]): IdPromesse | null => [...l].sort((a, b) => RANG[a.ton] - RANG[b.ton])[0]?.id ?? null;

// ── Le nom d'une requête ───────────────────────────────────────────────────────────────────────────────────
// Le serveur nomme par leur geste les adresses des modules (« émettre une facture ») ; les gestes du compte, ceux d'un cabinet et ce qui se fait avant d'être
// entré se nomment ici. Un geste est un droit : il couvre parfois une adresse que son nom dit mal, et les plus appelées ont donc le leur. Une adresse sans nom
// se lit telle quelle (un essai demande qu'il n'y en ait aucune, et que chaque nom écrit ici désigne une adresse déclarée).
export const NOMS_PRECIS: Readonly<Record<string, string>> = {
  'GET /entreprises/:entreprise/presence': 'presence', 'GET /entreprises/:entreprise/dossier-v10/prochain-numero': 'prochain_numero',
  'GET /entreprises/:entreprise/messages/attente': 'messages_attente', 'GET /entreprises/:entreprise/message': 'annonce', 'GET /entreprises/:entreprise/equipe': 'equipe',
  'GET /entreprises/:entreprise/catalogue/photos': 'photos', 'GET /entreprises/:entreprise/pieces-jointes/:fichier': 'jointe_ouvrir', 'POST /entreprises/:entreprise/pieces-jointes': 'jointe_poser',
  'POST /entreprises/:entreprise/achats/import-ia': 'import_ia', 'POST /cabinets/:cabinet/classeur/:dossier/lectures': 'classeur_ia', 'GET /cabinets/:cabinet/portefeuille': 'portefeuille',
  'GET /console/avis': 'console_cloche', 'GET /console/pouls': 'console_pouls', 'GET /console/chercher': 'console_chercher',
};
// Un geste s'explique parfois entre parenthèses, ou après deux points : le nom d'une requête s'arrête avant.
const court = (nom: string) => nom.replace(/[\s\u00a0\u202f]*[(:;].*$/su, '');
const AVANT_D_ENTRER: readonly (readonly [RegExp, string])[] = [
  [/^\/console\/connexion/, 'console_connexion'], [/^\/console\/invitation/, 'console_invitation'], [/^\/connexion/, 'connexion'], [/^\/inscription/, 'inscription'], [/^\/mot-de-passe/, 'mot_de_passe'],
  [/^\/invitations/, 'invitation'], [/^\/lien-du-mois/, 'lien_du_mois'], [/^\/espace/, 'espace'], [/^\/quarantaine/, 'quarantaine'], [/^\/paiements/, 'paiement'], [/^\/partenaires/, 'partenaire'],
];
const GESTES: readonly string[] = ['compte.deconnecter', 'compte.voir', 'compte.code.configurer', 'compte.securite.gerer', 'compte.appareils.gerer', 'compte.trace.voir', 'compte.entreprise.creer',
  'compte.invitation.accepter', 'compte.transfert.accepter', 'compte.cabinets.voir', 'compte.cabinet.creer', 'compte.cabinet.gerer', 'compte.pdf.imprimer'];
export function nomDeRoute(r: Pick<Route, 'route' | 'chemin' | 'geste' | 'nom'>): string | null {
  const precis = NOMS_PRECIS[r.route];
  if (precis) return titre(`${P}.g.${precis}`);
  if (r.nom) return maj(court(r.nom));
  if (r.geste && GESTES.includes(r.geste)) return titre(`${P}.g.${r.geste.replaceAll('.', '_')}`);
  const avant = AVANT_D_ENTRER.find(([forme]) => forme.test(r.chemin));
  return avant ? titre(`${P}.g.${avant[1]}`) : null;
}

// ── Ce qui coince ────────────────────────────────────────────────────────────────────────────────────────
// Une requête qui tombe en panne, qui prend plus d'une seconde, ou plus que ce qu'on a promis. D'abord celles qui tombent trop souvent, puis celles qui touchent
// le plus de monde. Celle qui attend l'IA prend le temps de l'IA : elle ne coince que si elle tombe en panne.
export type Coince = { r: Route; nom: string | null; ton: 'mal' | 'attend'; faits: string[]; touchees: number };
export function ceQuiCoince(d: Pick<Performances, 'routes' | 'seuils' | 'budgetsDesSortes'>): Coince[] {
  return d.routes.flatMap((r): Coince[] => {
    const budget = estDessinee(r.sorte) ? d.budgetsDesSortes[r.sorte] : null, total = entier(r.n), traine = r.ia ? 0 : r.lentes;
    const faits = [
      ...(r.pannes ? [selon(r.pannes, `${P}.c.pannes`, { n: entier(r.pannes), total, part: laPart(r.pannes / Math.max(1, r.n)) })] : []),
      ...(traine ? [selon(traine, `${P}.c.lentes`, { n: entier(traine), total })] : []),
      ...(budget && r.p95 !== null && r.p95 > budget ? [dire(`${P}.c.promis`, { temps: duree(r.p95), promis: duree(budget) })] : []),
    ];
    return faits.length ? [{ r, nom: nomDeRoute(r), faits, ton: r.pannes / Math.max(1, r.n) > d.seuils.pannes ? 'mal' : 'attend', touchees: r.pannes + traine }] : [];
  }).sort((a, b) => RANG[a.ton] - RANG[b.ton] || b.touchees - a.touchees || b.r.n - a.r.n || a.r.route.localeCompare(b.r.route));
}

// ── L'état en une phrase ───────────────────────────────────────────────────────────────────────────────────
export function etatDesPerformances(d: Performances): { ton: Ton; dit: string; suite: string } {
  const l = lesPromesses(d), part = d.trafic.total.partPannes, coince = ceQuiCoince(d).length;
  const enUne = (p: Promesse) => phrase(`${P}.et.promesse`, { nom: p.nom, temps: p.temps ?? '—', promis: p.promis });
  if (part !== null && part > d.seuils.pannes) return { ton: 'mal', dit: titre(`${P}.et.pannes`), suite: phrase(`${P}.et.pannes_sous`, { part: laPart(part), periode: laPeriode(d), seuil: pourCent(d.seuils.pannes, 0) }) };
  const [pire] = l.filter((p) => p.ton === 'mal'), rompues = l.filter((p) => p.ton === 'mal').length, [juste] = l.filter((p) => p.ton === 'attend');
  if (pire) return { ton: 'mal', dit: maj(selon(rompues, `${P}.et.rompues`)), suite: enUne(pire) };
  if (juste) return { ton: 'attend', dit: titre(`${P}.et.juste`), suite: enUne(juste) };
  const tenue = l.find((p) => p.ton === 'bon');
  if (!tenue) return { ton: 'calme', dit: titre(`${P}.et.non_mesure`), suite: phrase(`${P}.et.non_mesure_sous`, { periode: laPeriode(d) }) };
  // « Tout répond vite » serait faux pour une seule adresse qui traîne, même quand les temps promis sont tenus.
  return { ton: 'bon', dit: titre(coince ? `${P}.et.tenu` : `${P}.et.vite`), suite: coince ? `${enUne(tenue)} ${maj(selon(coince, `${P}.et.coincent`))}.` : enUne(tenue) };
}

// ── Combien de requêtes ───────────────────────────────────────────────────────────────────────────────────
export function lesRequetes(d: Pick<Performances, 'trafic' | 'periode'>): string {
  const { total: t, totalAvant: a, points } = d.trafic, fort = Math.max(0, ...points.map((p) => p.parMinute));
  if (!t.n) return phrase(`${P}.t.aucune`, { periode: laPeriode(d) });
  const ecart = a && a.n > 0 ? (t.n - a.n) / a.n : null, dite = ecart === null ? null : pourCent(Math.abs(ecart), 0);
  const contre = !a ? null : ecart === null ? dire(`${P}.t.ecart_sans`) : Math.abs(ecart) < 0.005 ? dire(`${P}.t.ecart_autant`) : dire(ecart > 0 ? `${P}.t.ecart_plus` : `${P}.t.ecart_moins`, { ecart: dite ?? '' });
  return `${maj([selon(t.n, `${P}.t.n`, { n: entier(t.n), periode: laPeriode(d) }), contre, dire(`${P}.t.fort`, { n: parMinute(fort) })].filter((x) => x !== null).join(', '))}.`;
}

// ── À côté : la base, les exemplaires ──────────────────────────────────────────────────────────────────────────
export type LigneDeBase = { cle: string; nom: string; valeur: string; sous: string | null; mal: boolean };
export function laBase(b: Base): LigneDeBase[] {
  const ligne = (cle: string, valeur: string, sous: string | null = null, mal = false): LigneDeBase => ({ cle, nom: titre(`${P}.bd.${cle}`), valeur, sous, mal });
  return [
    // Au-delà de huit connexions sur dix, la suivante attend, puis se fait refuser.
    ligne('connexions', b.maxConnexions ? dire(`${P}.bd.sur`, { n: entier(b.connexions), max: entier(b.maxConnexions) }) : entier(b.connexions), null, b.maxConnexions !== null && b.connexions > b.maxConnexions * 0.8),
    ligne('memoire', b.enMemoire === null ? '—' : pourCent(b.enMemoire, 1)),
    ligne('taille', octets(b.taille)),
    ligne('blocages', entier(b.blocages), b.blocages ? dire(`${P}.bd.blocages_sous`) : null, b.blocages > 0),
    ligne('temporaires', entier(b.fichiersTemporaires), b.fichiersTemporaires ? dire(`${P}.bd.temporaires_sous`, { taille: octets(b.octetsTemporaires) }) : null),
    ligne('annulations', b.annulations === null ? '—' : pourCent(b.annulations, 2)),
  ];
}
export const lExemplaire = (e: Exemplaire) => ({
  nom: e.nom, ton: TON[e.etat], etat: titre(e.etat === 'bon' ? `${P}.x.sert` : `${P}.x.tu`),
  dit: e.etat === 'bon' ? phrase(`${P}.x.par_minute_${auDixieme(e.parMinute) < 2 ? '1' : 'n'}`, { n: parMinute(e.parMinute), pannes: selon(e.pannes, `${P}.x.pannes`, { n: entier(e.pannes) }) }) : phrase(`${P}.x.silence`, { duree: minutes(e.silence ?? 0) }),
});
export const depuisLe = (d: Pick<Performances, 'routesDepuis' | 'aujourdhui'>) => (d.routesDepuis === d.aujourdhui ? dire(`${P}.depuis_minuit`)
  : d.routesDepuis === plusJours(d.aujourdhui, -1) ? dire(`${P}.depuis_hier`) : dire(`${P}.depuis_le`, { jour: jourCourt(d.routesDepuis) }));
