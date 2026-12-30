// Les écrans de la console : leur adresse, qui les ouvre, et où le menu les range (docs/console.md, § 1.390.473). Rien ne
// se dessine ici : tests/console/adresses-des-ecrans.test.ts relit chaque adresse, les anciennes comprises, rôle par rôle.
// Les écrans vivent dans l'adresse (#/clients, #/clients/<id>…) : « Précédent » revient en arrière, une adresse se recopie.
import type { NomIcone, Role } from './types.ts';

export type Page = 'accueil' | 'clients' | 'fiche' | 'groupe' | 'cabinet' | 'abonnements' | 'paiements' | 'nosfactures' | 'donnees' | 'support' | 'journal' | 'equipe' | 'service' | 'mesure' | 'reglages' | 'versions';
export type Route = { page: Page | 'inconnue'; id?: string; params: URLSearchParams };

export const OUVRE: Record<Page, readonly Role[]> = {
  accueil: ['direction', 'support', 'technique'],
  clients: ['direction', 'support'], fiche: ['direction', 'support'], groupe: ['direction', 'support'], cabinet: ['direction', 'support'],
  abonnements: ['direction', 'support'],
  // Les paiements de nos factures et les coûts du mois : les comptes de SkanFact, la direction seule (docs/console.md C30).
  paiements: ['direction'],
  // Nos factures (docs/console.md C31) : celles de l'entreprise SkanFact, la direction seule.
  nosfactures: ['direction'],
  // Les données personnelles (docs/console.md C68) : la direction et le support notent une demande d'effacement ; la
  // direction la décide et efface. La technique ne lit aucune donnée de personne (03 § 5).
  donnees: ['direction', 'support'],
  // Le support se lit et se répond à la direction et au support ; la technique ne lit aucune donnée de client (03 § 5).
  support: ['direction', 'support'],
  // Le journal : la direction lit tout ; le support, ses propres gestes et ses accès (docs/console.md C37).
  journal: ['direction', 'support'],
  // L'équipe : la direction la gère ; chacun y lit son propre compte (docs/console.md C40).
  equipe: ['direction', 'support', 'technique'], service: ['direction', 'technique'],
  // Les réglages se lisent au support (répondre à un client sur un prix) ; leurs gestes sont à la direction.
  reglages: ['direction', 'support'],
  // La mesure (docs/console.md C39) : les comptes de SkanFact (l'entonnoir, les départs), comme les paiements.
  mesure: ['direction'],
  // (1.390.494) Versions et modules : la technique y lit les versions, le support les modules, la direction les deux (la page range).
  versions: ['direction', 'support', 'technique'],
};

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const VUES_DU_SERVICE = ['incidents', 'sauvegardes', 'travaux', 'performances', 'securite', 'versions'] as const;

export function lireRoute(hash: string): Route {
  const [chemin = '', requete = ''] = hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(requete);
  const m = chemin.split('/').filter(Boolean);
  if (m.length === 0) return { page: 'accueil', params };
  if (m[0] === 'clients' && m.length === 1) return { page: 'clients', params };
  if (m[0] === 'clients' && m.length === 2 && UUID.test(m[1] ?? '')) return { page: 'fiche', id: m[1] ?? '', params };
  // La fiche d'un groupe (« #/clients/groupe/<id> ») : ses sociétés ensemble.
  if (m[0] === 'clients' && m.length === 3 && m[1] === 'groupe' && UUID.test(m[2] ?? '')) return { page: 'groupe', id: m[2] ?? '', params };
  // Les cabinets sont des lignes de la liste des clients (la maquette Clients) : l'ancienne adresse de leur liste y mène,
  // filtrée sur eux, la recherche gardée.
  if (m[0] === 'cabinets' && m.length === 1) return { page: 'clients', params: new URLSearchParams([['type', 'cabinets'], ...(params.get('q') ? [['q', params.get('q') ?? '']] : [])]) };
  if (m[0] === 'cabinets' && m.length === 2 && UUID.test(m[1] ?? '')) return { page: 'cabinet', id: m[1] ?? '', params };
  if (m.length === 1 && m[0] === 'versions') return { page: 'versions', params };
  // (1.390.494) Les modules vivaient dans les réglages, et les nouveautés allumées avaient leur page : leurs adresses, gardées ou recopiées, mènent où ils sont.
  if (m.length === 1 && m[0] === 'reglages' && params.get('onglet') === 'modules') return { page: 'versions', params: new URLSearchParams(params.get('entreprise') ? [['entreprise', params.get('entreprise') ?? '']] : []) };
  if (m.length === 1 && m[0] === 'reglages' && params.get('onglet') === 'nouveautes') return { page: 'reglages', params: new URLSearchParams([['onglet', 'messages'], ['place', 'nouveautes']]) };
  if (m.length === 1 && m[0] === 'nos-factures') return { page: 'nosfactures', params };
  if (m.length === 1 && m[0] === 'donnees') return { page: 'donnees', params };
  if (m.length === 1 && (m[0] === 'abonnements' || m[0] === 'paiements' || m[0] === 'support' || m[0] === 'journal' || m[0] === 'equipe' || m[0] === 'service' || m[0] === 'mesure' || m[0] === 'reglages')) return { page: m[0], params };
  // Les alertes et les incidents se lisent en une page (1.390.489) : l'ancienne adresse des alertes y mène, sur la plus urgente.
  if (m[0] === 'service' && m.length === 2 && m[1] === 'alertes') return { page: 'service', id: 'incidents', params: new URLSearchParams([['sujet', 'alerte']]) };
  // Les vues du service : « #/service » (la vue d'ensemble), puis « #/service/<vue> ».
  if (m[0] === 'service' && m.length === 2 && (VUES_DU_SERVICE as readonly string[]).includes(m[1] ?? '')) return { page: 'service', id: m[1] ?? '', params };
  return { page: 'inconnue', params };
}

// ── Le menu ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Sept rubriques, et deux en bas. Les pages d'une rubrique se déplient sous elle quand on y est. Une rubrique n'existe que
// pour qui en ouvre au moins une page, et mène à la première qu'il ouvre : jamais un lien qui mène à un refus. Qui n'en
// ouvre qu'une y lit le nom de cette page (« Abonnements » pour le support).
export type Lieu = { cle: string; page: Page; href: string };
export type Rubrique = { cle: string; icone: NomIcone; bas?: true; lieux: readonly Lieu[] };
const service = (cle: typeof VUES_DU_SERVICE[number]): Lieu => ({ cle, page: 'service', href: `#/service/${cle}` });
const reglage = (cle: string): Lieu => ({ cle, page: 'reglages', href: `#/reglages?onglet=${cle}` });
export const MENU: readonly Rubrique[] = [
  { cle: 'aujourdhui', icone: 'decider', lieux: [{ cle: 'aujourdhui', page: 'accueil', href: '#/' }] },
  { cle: 'clients', icone: 'clients', lieux: [
    { cle: 'entreprises', page: 'clients', href: '#/clients' }, { cle: 'cabinets', page: 'clients', href: '#/clients?type=cabinets' },
    { cle: 'arrivees', page: 'clients', href: '#/clients?nouvelles=1' }, { cle: 'comptes', page: 'clients', href: '#/clients?vue=comptes' }, { cle: 'donnees', page: 'donnees', href: '#/donnees' }] },
  { cle: 'support', icone: 'bulle', lieux: [
    { cle: 'demandes', page: 'support', href: '#/support' }, { cle: 'evolutions', page: 'support', href: '#/support?vue=evolutions' },
    { cle: 'documentation', page: 'support', href: '#/support?vue=doc' }] },
  { cle: 'argent', icone: 'argent', lieux: [
    { cle: 'a_encaisser', page: 'paiements', href: '#/paiements' }, { cle: 'abonnements', page: 'abonnements', href: '#/abonnements' },
    { cle: 'nos_factures', page: 'nosfactures', href: '#/nos-factures' }, { cle: 'a_rendre', page: 'paiements', href: '#/paiements?vue=a-rendre' },
    { cle: 'le_mois', page: 'paiements', href: '#/paiements?vue=mois' }] },
  { cle: 'service', icone: 'service', lieux: [
    { cle: 'vue', page: 'service', href: '#/service' }, service('incidents'), service('sauvegardes'), service('travaux'),
    service('performances'), service('securite')] },
  { cle: 'versions_modules', icone: 'couches', lieux: [{ cle: 'versions_ensemble', page: 'versions', href: '#/versions' }, service('versions'), reglage('messages'), reglage('pilotage')] },
  { cle: 'croissance', icone: 'croissance', lieux: [{ cle: 'mesure', page: 'mesure', href: '#/mesure' }] },
  { cle: 'equipe_journal', icone: 'equipe', bas: true, lieux: [{ cle: 'equipe', page: 'equipe', href: '#/equipe' }, { cle: 'journal', page: 'journal', href: '#/journal' }] },
  { cle: 'reglages', icone: 'reglages', bas: true, lieux: [{ cle: 'prix', page: 'reglages', href: '#/reglages' }, reglage('regles'), reglage('formats')] },
];

// Au téléphone, les quatre rubriques du quotidien tiennent sous le pouce ; « Plus » ouvre le menu entier (1.390.479).
export const EN_BAS: Record<Role, readonly string[]> = {
  direction: ['aujourdhui', 'clients', 'support', 'service'], support: ['aujourdhui', 'clients', 'support', 'argent'], technique: ['aujourdhui', 'service', 'versions_modules', 'equipe_journal'],
};

export const menuDe = (role: Role): Rubrique[] => MENU
  .map((r) => ({ ...r, lieux: r.lieux.filter((l) => OUVRE[l.page].includes(role)) })).filter((r) => r.lieux.length > 0);

// La page du menu où l'on est : celle d'une fiche est sa liste ; un onglet des réglages inconnu ouvre les prix, comme l'écran.
export function lieuDe(r: Route): string | null {
  const p = (nom: string) => r.params.get(nom);
  switch (r.page) {
    case 'inconnue': return null;
    case 'accueil': return 'aujourdhui';
    case 'clients': return p('vue') === 'comptes' ? 'comptes' : p('type') === 'cabinets' ? 'cabinets' : p('nouvelles') === '1' ? 'arrivees' : 'entreprises';
    case 'fiche': case 'groupe': return 'entreprises';
    case 'cabinet': return 'cabinets';
    case 'support': return p('vue') === 'evolutions' ? 'evolutions' : p('vue') === 'doc' ? 'documentation' : 'demandes';
    case 'nosfactures': return 'nos_factures';
    // Un mois demandé (« #/paiements?mois=2026-11 », l'adresse d'avant) ouvre la page du mois.
    case 'paiements': return p('vue') === 'a-rendre' ? 'a_rendre' : p('vue') === 'mois' || p('mois') ? 'le_mois' : 'a_encaisser';
    case 'service': return r.id ?? 'vue';
    case 'versions': return 'versions_ensemble';
    case 'reglages': return ['regles', 'formats', 'messages', 'pilotage'].includes(p('onglet') ?? '') ? p('onglet') : 'prix';
    default: return r.page;
  }
}

// Une page qui tient son adresse à jour elle-même (une recherche, un filtre, une vue) ne passe pas par le routeur : elle
// le dit, et le menu suit. Sans ce signe, « Cabinets » restait allumé après avoir retiré le filtre.
export const ADRESSE_POSEE = 'skanfact:adresse';
// (1.390.476) L'adresse que la console connaît : la dernière lue par le routeur, ou posée par une page. Une autre dans la barre, c'est un lien qu'on vient de
// suivre et que le routeur n'a pas encore lu : la page qui finissait de se poser écrivait la sienne par-dessus, et le clic était perdu.
let connue = typeof location === 'undefined' ? '' : location.hash;
export const adresseLue = () => { connue = location.hash; return connue; };
export function poserAdresse(hash: string, o: { retour?: true } = {}) {
  if (location.hash !== connue) return;
  // `retour` : « Précédent » ramène à ce qu'on quitte (au téléphone, de la conversation à la liste).
  if (o.retour) history.pushState(null, '', hash); else history.replaceState(null, '', hash);
  connue = location.hash;
  window.dispatchEvent(new Event(ADRESSE_POSEE));
}
