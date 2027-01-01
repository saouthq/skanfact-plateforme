// « Ton compte », dit en mots (1.390.529 ; docs/console.md, § 1.390.529 et C40 ; serveur/console/routes.ts, /console/moi/compte) : l'état du compte en une phrase,
// comment la personne entre, où son compte est ouvert, ce que son rôle ouvre, ce qu'elle a fait. Pur (tests/console/ton-compte-en-mots-1390-529.test.ts).
import type { Reglage } from './avis.ts';
import type { Role } from './contexte.ts';
import { NUANCES, parFamille, type FamilleDeDroits } from './droits.ts';
import { cite, enPhrase, maj, phrase, selon, titre } from './langue.ts';
import { aQuelleHeure, jourDe, leJourDit, quand, quandCourt } from './temps.ts';
import type { NomIcone } from './types.ts';

export type Methode = 'sms' | 'application';
export type Compte = {
  aujourdhui: string; utilisateur: string; nom: string; email: string; role: Role; depuis: string;
  code: Methode | null; telephone: string | null; secours: number; motDePasseLe: string; motDePasseChange: boolean;
  gestes30: number; gestes: { le: string; geste: string; motif: string; entreprise: string | null }[]; droits: string[];
};
export type SessionLue = { id: string; ouverteLe: string; derniereActivite: string; expireLe: string; celleCi: boolean };
export type AppareilLu = { id: string; nom: string; type: string; premierVu: string; dernierVu: string | null; reconnuJusquAu: string | null; oublieLe: string | null; sessions: SessionLue[] };
export type Appareils = { aujourdhui: string; membre: { utilisateur: string; nom: string; email: string; role: Role; actif: boolean; moi: boolean }; appareils: AppareilLu[] };

const C = 'console.ecran.compte';
export const SECOURS_TOTAL = 10;
// Deux codes de secours ou moins : le prochain téléphone perdu peut laisser dehors.
export const SECOURS_BAS = 2;

// ── L'état ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Ce qui pourrait laisser la personne dehors d'abord, puis ce qui la laisserait sans nouvelles. Il réunit deux réponses : sans l'une, rien ne dit que tout va bien.
// `geste` : ce qui le remet en ordre porte le seul bouton principal de la page.
export type Etat = { ton: 'bon' | 'attend'; dit: string; suite: string | null; geste: 'secours' | 'adresse' | null };
export function etatDuCompte(c: Compte, r: Reglage): Etat {
  if (c.secours <= SECOURS_BAS) return { ton: 'attend', dit: maj(selon(c.secours, `${C}.etat.secours`)), suite: phrase(`${C}.etat.secours_suite`), geste: 'secours' };
  if (r.relais && !r.verifiee) return { ton: 'attend', dit: titre(`${C}.etat.adresse`), suite: phrase(`${C}.etat.adresse_suite`), geste: 'adresse' };
  return { ton: 'bon', dit: titre(`${C}.etat.ordre`), suite: null, geste: null };
}

// ── Comment la personne entre ───────────────────────────────────────────────────────────────────────────────────────
export type Entree = { quoi: 'mdp' | 'code' | 'secours'; icone: NomIcone; nom: string; dit: string; geste: { court: string; entier: string }; attend: boolean };
export function commentTuEntres(c: Compte): Entree[] {
  const ligne = (quoi: Entree['quoi'], icone: NomIcone, dit: string, attend = false): Entree => ({ quoi, icone, nom: titre(`${C}.e.${quoi}`), dit, attend,
    geste: { court: titre(`${C}.g.${quoi}_court`), entier: titre(`${C}.g.${quoi}`) } });
  return [
    ligne('mdp', 'cadenas', c.motDePasseChange ? phrase(`${C}.e.mdp_change`, { quand: quand(c.motDePasseLe, c.aujourdhui) })
      : phrase(`${C}.e.mdp_jamais`, { quand: leJourDit(jourDe(c.motDePasseLe), c.aujourdhui) })),
    ligne('code', 'telephone', phrase(`${C}.e.code_${c.code ?? 'aucun'}`, { numero: c.telephone ?? '' })),
    ligne('secours', 'note', c.secours === SECOURS_TOTAL ? phrase(`${C}.e.secours_tous`) : enPhrase(selon(c.secours, `${C}.e.reste`, { sur: SECOURS_TOTAL })), c.secours <= SECOURS_BAS),
  ];
}

// ── Où son compte est ouvert ────────────────────────────────────────────────────────────────────────────────────────
// Celui-ci d'abord, puis ceux qui ont une session ouverte, puis les autres du plus récent au plus ancien (l'ordre du serveur) ; un appareil oublié ferme la liste.
export const APPAREILS_MONTRES = 3;
export type AppareilDit = { lu: AppareilLu; icone: NomIcone; etat: 'ici' | 'ouvert' | 'oublie' | null; dit: string[]; autres: { lue: SessionLue; dit: string }[] };
const rang = (a: AppareilLu) => (a.oublieLe ? 3 : a.sessions.some((s) => s.celleCi) ? 0 : a.sessions.length ? 1 : 2);
export function tesAppareils(appareils: readonly AppareilLu[], aujourdhui: string): AppareilDit[] {
  return appareils.map((a, i) => ({ a, i })).sort((x, y) => rang(x.a) - rang(y.a) || x.i - y.i).map(({ a }) => {
    const ici = a.sessions.find((s) => s.celleCi), ouverte = ici ?? a.sessions[0], vu = ouverte?.ouverteLe ?? a.dernierVu ?? a.premierVu, connu = jourDe(a.premierVu);
    const dit = a.oublieLe ? [titre(`${C}.ap.oublie`, { quand: quand(a.oublieLe, aujourdhui) })]
      // Vu un seul jour : la date se dirait deux fois.
      : [titre(`${C}.ap.${ouverte ? 'ouvert' : 'vu'}`, { quand: quand(vu, aujourdhui) }), ...(connu < jourDe(vu) ? [titre(`${C}.ap.connu`, { jour: leJourDit(connu, aujourdhui) })] : [])];
    return {
      lu: a, icone: a.type === 'telephone' ? 'telephone' as const : 'ecran' as const, etat: a.oublieLe ? 'oublie' as const : ici ? 'ici' as const : a.sessions.length ? 'ouvert' as const : null, dit,
      autres: a.oublieLe ? [] : a.sessions.filter((s) => !s.celleCi).map((lue) => ({ lue, dit: titre(ici ? `${C}.ap.session_autre` : `${C}.ap.session`, { quand: aQuelleHeure(lue.derniereActivite, aujourdhui) }) })),
    };
  });
}

// ── Ce que son rôle ouvre ───────────────────────────────────────────────────────────────────────────────────────────
// Rangé comme le menu (droits.ts), dont chaque famille porte le nom (Cadre.tsx). La direction ouvre tout : une phrase suffit, et la page de l'équipe détaille chaque rôle.
export type FamilleOuverte = { famille: FamilleDeDroits; gestes: { code: string; dit: string; nuance: string | null }[] };
// Une nuance écrite pour le tableau de l'équipe dit « ses » : sur sa propre page, elle dit « tes ».
const A_TOI: readonly string[] = ['console.accueil.voir', 'console.journal.voir'];
export function ceQueTonRoleOuvre(droits: readonly string[], role: Role): FamilleOuverte[] {
  return parFamille(droits.map((code) => ({ code, roles: [role] }))).map((f) => ({
    famille: f.famille,
    gestes: f.droits.map(({ code }) => {
      const nuance = NUANCES[code]?.[role];
      return { code, dit: titre(`console.ecran.equipe.droit.${code}`), nuance: nuance ? titre(A_TOI.includes(code) ? `${C}.role.${code}.${role}` : nuance) : null };
    }),
  }));
}

// ── Ce que la personne a fait ───────────────────────────────────────────────────────────────────────────────────────
export type GesteDit = { cle: string; quoi: string; chez: string | null; motif: string; quand: string; entier: string };
export const tesGestes = (c: Compte): GesteDit[] => c.gestes.map((g, i) => ({
  cle: `${g.le} ${i}`, quoi: titre(`console.ecran.journal.g.${g.geste.replaceAll('-', '_')}`), chez: g.entreprise, motif: cite(g.motif),
  quand: quandCourt(g.le, c.aujourdhui), entier: maj(quand(g.le, c.aujourdhui)),
}));
