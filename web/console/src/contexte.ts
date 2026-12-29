// Ce que chaque écran de la console sait de la session : qui est connecté (son nom, son rôle, le jour de Tunis), comment
// en sortir, et comment lire l'API à son nom. Une session finie (une heure sans geste, une déconnexion ailleurs, un
// retrait de l'équipe) ramène à l'entrée, avec la phrase qui le dit : jamais un écran qui reste vide.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { phrase, typo } from './langue.ts';
import { appeler, ErreurReseau, session, type Reponse } from './api.ts';
import type { Role, Signes } from './types.ts';

export type { Role };
export type Moi = { utilisateur: string; nom: string; email: string; role: Role; aujourdhui: string };
export type Ctx = { moi: Moi; sortir: (message?: string) => void; compterDecisions: (n: number) => void; compterSupport: (n: number | null) => void; relireDecisions: () => void;
  // Ce qu'un écran compte pour le menu, sous la clé de sa page (adresses.ts) : jamais un compte qu'il n'a pas lu.
  signaler: (s: Signes) => void };

export const ContexteConsole = createContext<Ctx | null>(null);
export function useConsole(): Ctx {
  const c = useContext(ContexteConsole);
  if (!c) throw new Error('écran de la console hors de la console');
  return c;
}

// Ce qu'un refus du serveur dit : son motif (déjà rendu dans la langue de l'écran) ; une panne se dit quand même.
export function refusDe(r: Reponse<unknown>): string {
  if (r.statut >= 500 || !r.corps.motif) return phrase('console.ecran.erreur_serveur');
  return typo(r.corps.motif);
}
export const panneDe = (x: unknown) => phrase(x instanceof ErreurReseau ? 'console.ecran.erreur_reseau' : 'console.ecran.erreur_serveur');

export type Methode = 'GET' | 'POST' | 'PUT';
export function useApi() {
  const { sortir } = useConsole();
  const sortirRef = useRef(sortir);
  sortirRef.current = sortir;
  return useCallback(async <T>(methode: Methode, chemin: string, corps?: unknown): Promise<Reponse<T> | null> => {
    const r = await appeler<T>(methode, chemin, corps);
    if (r.statut === 401) {
      session.fermer();
      sortirRef.current(phrase('console.ecran.session_finie'));
      return null;
    }
    return r;
  }, []);
}

// Lire ce qu'un écran montre : en lecture, lu, ou en panne (et « Réessayer »). Relire garde ce qui est à l'écran tant
// que la `cle` ne change pas (une recherche, un geste qui vient d'être fait) : rien ne clignote ; une autre clé (une
// autre fiche) repart de zéro, jamais les données d'un autre client sous un nouveau titre.
// `statut` : celui du refus (404 : ce qu'on cherche n'existe pas, « Réessayer » n'y changerait rien) ; absent d'une panne.
export type Lecture<T> = { etat: 'lecture' } | { etat: 'lu'; donnees: T; enCours: boolean } | { etat: 'panne'; texte: string; statut?: number };
export function useLecture<T>(chemin: string, cle: string = chemin): [Lecture<T>, () => void] {
  const api = useApi();
  const [n, setN] = useState(0);
  const [lu, setLu] = useState<{ cle: string; chemin: string; l: Lecture<T> }>({ cle, chemin, l: { etat: 'lecture' } });
  useEffect(() => {
    let actif = true;
    setLu((x) => (x.cle === cle && x.l.etat === 'lu' ? { cle, chemin, l: { ...x.l, enCours: true } } : { cle, chemin, l: { etat: 'lecture' } }));
    void (async () => {
      try {
        const r = await api<T>('GET', chemin);
        if (!actif || !r) return;
        setLu({ cle, chemin, l: r.statut === 200 ? { etat: 'lu', donnees: r.corps, enCours: false } : { etat: 'panne', texte: refusDe(r), statut: r.statut } });
      } catch (x) {
        if (actif) setLu({ cle, chemin, l: { etat: 'panne', texte: panneDe(x) } });
      }
    })();
    return () => { actif = false; };
  }, [api, chemin, cle, n]);
  const relire = useCallback(() => setN((x) => x + 1), []);
  if (lu.cle !== cle) return [{ etat: 'lecture' }, relire];
  // Une autre adresse sous la même clé : ce qu'on voit est encore l'ancienne lecture, et cela se dit dès CE rendu. (L'écran du support croyait introuvable,
  // le temps d'une image, la demande qu'on venait d'ouvrir d'un lien.)
  return [lu.l.etat === 'lu' && lu.chemin !== chemin ? { ...lu.l, enCours: true } : lu.l, relire];
}

// Relire un écran tant que quelqu'un le regarde : toutes les `periode` ms quand la page est visible et qu'un geste y a
// eu lieu depuis cinq minutes (un écran laissé ouvert la nuit ne relit pour personne), et dès qu'elle revient au premier
// plan — c'est à ce moment qu'on vient voir ce qui a bougé. `attendre` garde la dernière lecture tant qu'il répond oui :
// la « Pause » du service, une réponse en train de s'écrire (on ne relit pas sous les doigts). `derriere` (1.390.479) : la
// console est derrière un autre onglet, ou laissée à côté, et son titre porte le nombre de la cloche : elle se relit
// quand même, jusqu'à une heure après le dernier geste (la session est alors finie, et une relecture ne la prolonge pas).
export function useRelireQuandOnRegarde(relire: () => void, { periode = 60_000, attendre = () => false, derriere = false }: { periode?: number; attendre?: () => boolean; derriere?: boolean } = {}) {
  const attendreRef = useRef(attendre);
  attendreRef.current = attendre;
  useEffect(() => {
    let geste = Date.now();
    const vu = () => { geste = Date.now(); };
    const evenements = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of evenements) window.addEventListener(e, vu, { passive: true });
    const minuterie = setInterval(() => {
      const sansGeste = Date.now() - geste, regardee = document.visibilityState === 'visible' && sansGeste < 5 * 60_000;
      if (!attendreRef.current() && (regardee || (derriere && sansGeste < 60 * 60_000))) relire();
    }, periode);
    const auRetour = () => { if (document.visibilityState === 'visible' && !attendreRef.current()) { geste = Date.now(); relire(); } };
    document.addEventListener('visibilitychange', auRetour);
    return () => {
      clearInterval(minuterie);
      document.removeEventListener('visibilitychange', auRetour);
      for (const e of evenements) window.removeEventListener(e, vu);
    };
  }, [relire, periode, derriere]);
}
