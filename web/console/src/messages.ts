// « Messages aux clients » en mots (docs/console.md C28, C43, C63 et § 1.390.528 ; ecrans/Messages.tsx) : ce que les clients lisent en ce moment en haut de leur application,
// dans combien d'entreprises il a été vu, ce qu'on leur a déjà dit, et ce qui se passera si l'on écrit. Pur : rien ne se dessine ici, et
// tests/console/messages-en-mots-1390-528.test.ts le relit.
import { dire, enPhrase, maj, phrase, selon, titre } from './langue.ts';
import { entier } from './nombres.ts';
import type { Lectures, UneLecture } from './pilotage.ts';
import type { Donnees, EtatNouveaute, Message, Portee, Public } from './reglages.ts';
import { aQuelleHeure, jourCourt, jourDe, jourEcrit, jourProche, joursEntre, jusqua, plusJours } from './temps.ts';

const M = 'console.ecran.messages';

// Pour qui, en mots : « tous les clients », ou le public choisi.
export const nomDuPublic = (p: Public | 'tous') => dire(`${M}.public.${p}`);
export const pourQui = (cible: readonly Public[]) => (cible.length ? cible.map(nomDuPublic).join(dire(`${M}.public.et`)) : nomDuPublic('tous'));

// ── Ses jours ─────────────────────────────────────────────────────────────────────────────────────────────────
// Un message s'affiche de son premier jour à son dernier, les deux compris : « jusqu'à ce soir », « jusqu'à demain soir », « jusqu'au 8 janv. ».
export function jusquAu(au: string, aujourdhui: string): string {
  const n = joursEntre(aujourdhui, au);
  return n === 0 ? dire(`${M}.j.ce_soir`) : n === 1 ? dire(`${M}.j.demain_soir`) : dire(`${M}.j.au`, { jour: jourEcrit(au, aujourdhui) });
}
// « le 3 déc. », « du 3 au 10 déc. » (le même mois ne s'écrit qu'une fois), « du 28 nov. au 3 déc. » ; loin d'aujourd'hui, les deux avec leur année.
export function lesJours(du: string, au: string, aujourdhui: string): string {
  const loin = [du, au].some((j) => Math.abs(joursEntre(j, aujourdhui)) > 180), ecrit = (j: string) => (loin ? jourCourt(j) : jourEcrit(j, aujourdhui));
  if (du === au) return dire('console.ecran.temps.le', { jour: ecrit(du) });
  return dire(`${M}.j.du_au`, { du: !loin && du.slice(0, 7) === au.slice(0, 7) ? ecrit(du).replace(/\s.*$/, '') : ecrit(du), au: ecrit(au) });
}
// Ceux d'un message qu'on écrit : « d'aujourd'hui au 8 janv. », « de demain au 8 janv. », « du 12 au 19 janv. », « aujourd'hui seulement ».
export function joursAVenir(du: string, au: string, aujourdhui: string): string {
  const n = joursEntre(aujourdhui, du);
  if (du === au) return dire(`${M}.j.seulement`, { jour: jourProche(du, aujourdhui) });
  return n === 0 || n === 1 ? dire(`${M}.j.${n ? 'de_demain' : 'd_aujourdhui'}`, { au: jourEcrit(au, aujourdhui) }) : lesJours(du, au, aujourdhui);
}
const depuisLe = (du: string, aujourdhui: string) => {
  const n = joursEntre(du, aujourdhui);
  return n === 0 || n === 1 ? jourProche(du, aujourdhui) : dire('console.ecran.temps.le', { jour: jourEcrit(du, aujourdhui) });
};
// « d'ici demain », « d'ici lundi », « d'ici au 12 janvier ».
const dIci = (jour: string, aujourdhui: string) => dire(`${M}.j.d_ici`, { jour: jourProche(jour, aujourdhui).replace(/^le /, 'au ') });

// ── La lecture seule qui passe devant ─────────────────────────────────────────────────────────────────────────
// Pendant une lecture seule du site, et les vingt-quatre heures d'avant, l'application annonce celle-ci et aucun message (serveur/console/message-clients.ts ; base 0230,
// lecture_seule_prevue) : ce que les clients lisent alors n'est pas ce qu'on leur a écrit, et la page le dit.
const UN_JOUR = 86_400_000;
export function lectureDevant(l: Lectures, instant: number = Date.parse(l.maintenant)): UneLecture | null {
  return l.lignes.filter((x) => !x.leveeLe && Date.parse(x.fin) > instant && Date.parse(x.debut) - UN_JOUR <= instant)
    .sort((a, b) => Date.parse(a.debut) - Date.parse(b.debut))[0] ?? null;
}

// ── Qui l'a vu ────────────────────────────────────────────────────────────────────────────────────────────────
// « Dans 12 entreprises sur 18 » ne se dit que d'un message à tous : le public d'un autre change chaque jour (un retard se règle), et qui l'a vu n'en est peut-être plus.
export function vuDans(m: Message, portee: Portee): string | null {
  if (m.vus === null) return null;
  if (m.vus === 0) return dire(`${M}.vu.rien`);
  if (m.cible.length || m.vus > portee.tous) return selon(m.vus, `${M}.vu.dans`, { n: entier(m.vus) });
  return m.vus === portee.tous ? selon(m.vus, `${M}.vu.toutes`, { n: entier(m.vus) }) : selon(m.vus, `${M}.vu.sur`, { n: entier(m.vus), total: entier(portee.tous) });
}

// ── L'état en une phrase ──────────────────────────────────────────────────────────────────────────────────────
// La question de la page : que lisent les clients en ce moment ? Et ce qui s'oublie : une nouveauté à l'essai chez quelques-uns.
export type Etat = { ton: 'bon' | 'attend' | 'calme'; dit: string; suite: string };
export function etatDesMessages(d: Donnees, l: Lectures): Etat {
  const auj = d.aujourdhui, m = d.message, devant = lectureDevant(l);
  const essais = d.nouveautes.filter((n) => !n.ouverte && n.allumees.length);
  const essai = !essais.length ? null : essais.length > 1 ? phrase(`${M}.et.essais`, { n: entier(essais.length) })
    : enPhrase(maj(selon(essais[0]?.allumees.length ?? 0, `${M}.et.essai`, { n: entier(essais[0]?.allumees.length ?? 0) })));
  const avec = (ton: Etat['ton'], dit: string, suite: string | null = null): Etat => ({ ton, dit, suite: [suite, essai].filter(Boolean).join(' ') });
  // Sans message affiché, les clients ne lisent rien de nous ; sauf l'annonce d'une lecture seule, quand il y en a une.
  const rien = devant ? phrase(`${M}.et.que_la_lecture`, { jusqua: jusqua(devant.fin, auj) }) : null;
  if (!m) return avec('calme', titre(`${M}.et.aucun`), rien ?? phrase(`${M}.et.aucun_dit`));
  if (m.du > auj) return avec('calme', titre(`${M}.et.prevu`, { jour: jourProche(m.du, auj) }), rien ?? phrase(`${M}.et.prevu_dit`));
  if (devant) return avec('attend', titre(`${M}.et.derriere`), jourDe(devant.fin) <= m.au ? phrase(`${M}.et.revient`, { quand: aQuelleHeure(devant.fin, auj) }) : phrase(`${M}.et.ne_revient_pas`));
  // Dans combien d'entreprises il a été vu se lit sous son bandeau : le même nombre ne se dit pas deux fois.
  return avec('bon', titre(`${M}.et.affiche`, { jusquau: jusquAu(m.au, auj) }));
}

// ── Le message en cours ───────────────────────────────────────────────────────────────────────────────────────
// Ses faits, chacun sous son nom : pour qui, depuis quand et pour combien de jours encore (jusqu'à quand se lit en tête), où il a été vu, et caché par quelqu'un.
export type UnFait = { cle: 'pour' | 'quand' | 'vu' | 'cache'; nom: string; dit: string; sous?: string };
export function lesFaitsDuMessage(m: Message, d: Donnees): UnFait[] {
  const auj = d.aujourdhui, futur = m.du > auj, vu = futur ? null : vuDans(m, d.portee), seul = m.cible.length === 1 ? m.cible[0] : undefined, reste = Math.max(0, joursEntre(auj, m.au));
  return [
    { cle: 'pour', nom: titre(`${M}.f.pour`), dit: maj(pourQui(m.cible)), ...(seul ? { sous: maj(selon(d.portee[seul], `${M}.f.aujourdhui`, { n: entier(d.portee[seul]) })) } : {}) },
    futur ? { cle: 'quand', nom: titre(`${M}.f.paraitra`), dit: maj(lesJours(m.du, m.au, auj)) }
      : { cle: 'quand', nom: titre(`${M}.f.affiche`), dit: titre(`${M}.f.depuis`, { jour: depuisLe(m.du, auj) }), sous: maj(selon(reste, `${M}.f.reste`, { n: entier(reste) })) },
    ...(vu ? [{ cle: 'vu' as const, nom: titre(`${M}.f.vu`), dit: maj(vu) }] : []),
    ...(!futur && m.caches ? [{ cle: 'cache' as const, nom: titre(`${M}.f.cache`), dit: maj(selon(m.caches, `${M}.vu.dans`, { n: entier(m.caches) })), sous: titre(`${M}.f.par_plus_tard`) }] : []),
  ];
}

// ── Les messages passés ───────────────────────────────────────────────────────────────────────────────────────
// Les jours où il s'est vraiment affiché : un message remplacé ou retiré s'arrête ce jour-là ; parti avant son premier jour, il n'a jamais paru. Qui l'a écrit ne se dit que
// s'ils sont plusieurs à écrire : le même nom à chaque ligne n'apprend rien.
export type UnPasse = { m: Message; quand: string; faits: string[]; fin: string | null; pourquoi: string | null };
export function lesPasses(d: Donnees): UnPasse[] {
  const auj = d.aujourdhui, plusieurs = new Set(d.passes.map((m) => m.par)).size > 1;
  return d.passes.map((m) => {
    const parti = m.retireLe ? jourDe(m.retireLe) : null, paru = !parti || parti >= m.du, vu = paru && m.vus ? selon(m.vus, `${M}.p.vu`, { n: entier(m.vus) }) : paru && m.vus === 0 ? dire(`${M}.p.pas_vu`) : null;
    return {
      m, quand: paru ? maj(lesJours(m.du, parti ?? m.au, auj)) : titre(`${M}.p.prevu`, { jours: lesJours(m.du, m.au, auj) }),
      faits: [titre(`${M}.sorte.${m.sorte}`), titre(`${M}.p.pour`, { qui: pourQui(m.cible) }),
        vu ? maj(vu + (m.caches ? dire(`${M}.p.cache`, { n: entier(m.caches) }) : '')) : null, plusieurs ? titre(`${M}.p.par`, { par: m.par }) : null].filter((x): x is string => Boolean(x)),
      fin: !parti ? null : m.remplace ? titre(paru ? `${M}.p.remplace` : `${M}.p.remplace_avant`) : titre(paru ? `${M}.p.retire` : `${M}.p.retire_avant`, { par: m.retirePar ?? '—' }),
      pourquoi: m.retireMotif,
    };
  });
}

// ── Qui lirait un message aujourd'hui ─────────────────────────────────────────────────────────────────────────
// Par public, en entreprises : la même mesure que la fenêtre. Un retard de paiement se compte déjà dans son offre (« dont »), et ce qui n'a pas d'échéance (une entreprise
// offerte, ou tenue par un cabinet) n'est atteint que par un message à tous. Un public vide ne s'écrit pas ici ; la fenêtre, elle, les propose tous.
export type UnPublic = { cle: string; nom: string; n: number; dont: boolean };
export function lesPublics(p: Portee): UnPublic[] {
  const une = (cle: string, n: number, dont = false) => ({ cle, nom: dont ? dire(`${M}.q.${cle}`) : titre(`${M}.q.${cle}`), n, dont });
  return [une('essai', p.essai), une('essentiel', p.essentiel), une('complet', p.complet), une('en_retard', p.en_retard, true), une('lecture_seule', p.lecture_seule),
    une('sans_echeance', p.tous - p.essai - p.essentiel - p.complet - p.lecture_seule)].filter((x) => x.n > 0);
}

// ── Les nouveautés qu'on allume ───────────────────────────────────────────────────────────────────────────────
export function etatNouveaute(n: EtatNouveaute): { ton: 'bon' | 'attend' | 'calme'; dit: string } {
  if (n.ouverte) return { ton: 'bon', dit: titre(`${M}.n.tous`) };
  return { ton: n.allumees.length ? 'attend' : 'calme', dit: maj(selon(n.allumees.length, `${M}.n.allumee`, { n: entier(n.allumees.length) })) };
}

// ── Écrire ────────────────────────────────────────────────────────────────────────────────────────────────────
export type Brouillon = { sorte: Message['sorte']; texte: string; du: string; au: string; cible: Public | 'tous' };
// De quoi part la fenêtre : d'une page blanche (une semaine, pour tous), du message qu'on corrige (ses jours qui restent), ou d'un ancien qu'on reprend (sa durée, dès aujourd'hui).
export function brouillonDe(depuis: Message | null, corriger: boolean, aujourdhui: string): Brouillon {
  if (!depuis) return { sorte: 'nouveaute', texte: '', du: aujourdhui, au: plusJours(aujourdhui, 7), cible: 'tous' };
  const { sorte, texte } = depuis, cible = depuis.cible[0] ?? 'tous';
  if (corriger) return { sorte, texte, du: depuis.du < aujourdhui ? aujourdhui : depuis.du, au: depuis.au, cible };
  return { sorte, texte, du: aujourdhui, au: plusJours(aujourdhui, joursEntre(depuis.du, depuis.au)), cible };
}
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
// Un premier jour qu'on déplace emmène le dernier : la durée choisie reste, et le message ne finit jamais avant de commencer.
export const premierJour = (b: Brouillon, du: string): Brouillon => (JOUR.test(du) && JOUR.test(b.du) && JOUR.test(b.au) && b.au >= b.du ? { ...b, du, au: plusJours(du, joursEntre(b.du, b.au)) } : { ...b, du });
// Ce qui manque, et dans quel champ ; la base le revérifie (0093).
export function refusDuMessage(b: Brouillon, aujourdhui: string): { champ: 'texte' | 'du' | 'au'; motif: string } | null {
  const t = b.texte.trim(), non = (champ: 'texte' | 'du' | 'au', cle: string) => ({ champ, motif: phrase(`${M}.g.non.${cle}`) });
  if (t.length < 10 || t.length > 240) return non('texte', 'longueur');
  if (/[<>]/.test(t)) return non('texte', 'balise');
  if (!JOUR.test(b.du) || b.du < aujourdhui) return non('du', 'passe');
  if (!JOUR.test(b.au) || b.au < b.du) return non('au', 'avant');
  return b.au > plusJours(b.du, 30) ? non('au', 'trente') : null;
}
// Ce qui va se passer, avant le geste : où et quand il s'affiche, ce que devient celui d'avant, et ce qui passera devant lui. La première ligne est la réponse, les autres ses suites.
export function ceQuiVaSePasser(b: Brouillon, d: Donnees, l: Lectures | null): string[] {
  const auj = d.aujourdhui, m = d.message, n = d.portee[b.cible], jours = JOUR.test(b.du) && JOUR.test(b.au) && b.au >= b.du && b.du >= auj;
  const lignes = [jours ? enPhrase(maj(selon(n, `${M}.g.va.affiche`, { n: entier(n), jours: joursAVenir(b.du, b.au, auj) }))) : phrase(`${M}.g.va.sans_jours`)];
  if (m && m.du > auj) lignes.push(phrase(`${M}.g.va.remplace_prevu`, { jour: jourProche(m.du, auj) }));
  else if (m && jours && b.du > auj) lignes.push(phrase(`${M}.g.va.remplace_trou`, { d_ici: dIci(b.du, auj) }));
  else if (m) lignes.push(phrase(`${M}.g.va.remplace`));
  const devant = l && jours ? lectureDevant(l, b.du > auj ? Date.parse(`${b.du}T00:00:00+01:00`) : Date.parse(l.maintenant)) : null;
  if (devant) lignes.push(jourDe(devant.fin) <= b.au ? phrase(`${M}.g.va.lecture`, { jusqua: jusqua(devant.fin, auj) }) : phrase(`${M}.g.va.lecture_jamais`));
  if (b.cible !== 'tous') lignes.push(phrase(`${M}.g.va.public`));
  if (b.sorte === 'maintenance') lignes.push(phrase(`${M}.g.va.page_d_etat`));
  return [...lignes, phrase(`${M}.g.va.cache`)];
}
