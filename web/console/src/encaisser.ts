// Les mots de « À encaisser » (serveur/console/encaisser.ts ; 1.390.477), pur : ce que dit chaque pas d'une facture due, où en est une échéance, et ce qu'un
// message de relance raconte. Rien ne se calcule ici ; tests/console/encaisser-en-mots.test.ts les lit sans navigateur.
import type { Etat } from './abonnement.ts';
import { montant } from './argent.ts';
import { dire, maj, phrase, titre } from './langue.ts';
import { aQuelleHeure, dans, jourCourt, jourEnLettres, jourEtMoisCourt, jourProche, quandCourt, seul } from './temps.ts';

const K = 'console.ecran.en';
export type Pas = 'relance' | 'echeance' | 'contact' | 'lecture';
export type Etape = { pas: Pas; etat: 'fait' | 'a_faire' | 'a_venir' | 'sans'; le: string | null };
export type Contact = { le: string; sorte: 'appel' | 'message'; resultat: 'parle' | 'sans_reponse' | 'message_laisse' | null; qui: string | null };
export type Qui = { id: string; nom: string; cabinet?: boolean };
export type Relance = { rang: `j${number}` | 'lecture_seule'; prevueLe: string; partieLe: string | null; etat: 'partie' | 'prevue' | 'a_partir' | 'sautee' | 'manquee' };

// Un montant d'une autre devise que le dinar : son code, jamais « DT ».
export const enDevise = (t: string, devise: string) => (devise === 'TND' ? montant(t) : `${montant(t).replace(/\u00a0DT$/, '')}\u00a0${devise}`);
// Le nombre seul, quand la colonne ou la carte dit déjà « DT ».
export const sansUnite = (t: string) => montant(t).replace(/\u00a0DT$/, '');
export const nul = (t: string) => /^-?0+(\.0+)?$/.test(t);

// Le jour d'un pas, sous lui : « aujourd'hui », « demain », le jour de la semaine s'il est à moins d'une semaine, sinon « 4 janv. ».
const jourDuPas = (jour: string, aujourdhui: string) => { const p = jourProche(jour, aujourdhui); return seul(/\d/.test(p) ? jourEtMoisCourt(jour) : p); };

// Un pas : son nom, son jour ou ce qu'il attend, et la phrase entière (au survol, et pour qui écoute la page).
export function etapeEnMots(e: Etape, contact: Contact | null, aujourdhui: string): { nom: string; quand: string; phrase: string } {
  const de = (cle: string, quand: string, valeurs: Record<string, string> = {}, nom: string = e.pas) => ({ nom: titre(`${K}.pas.${nom}`), quand, phrase: phrase(`${K}.pas_dit.${cle}`, valeurs) });
  const le = e.le ? jourCourt(e.le) : '', court = e.le ? jourDuPas(e.le, aujourdhui) : '';
  if (e.pas === 'contact') {
    // Le dernier mot de l'équipe, même d'avant l'échéance : on sait ce qui a déjà été tenté.
    const dernier = contact ? { qui: contact.qui ?? dire(`${K}.quelquun`), quand: aQuelleHeure(contact.le, aujourdhui) } : null;
    const mot = contact ? (contact.sorte === 'message' ? 'message' : contact.resultat ?? 'parle') : '';
    if (e.etat === 'fait' && dernier) return de(`contact_${mot}`, court, dernier, contact?.sorte === 'message' ? 'message' : 'appel');
    if (e.etat === 'a_faire') return e.le && dernier ? de('contact_sans_reponse', dire(`${K}.pas.sans_reponse`), dernier, 'appel') : de(dernier ? 'contact_a_refaire' : 'contact_a_faire', dire(`${K}.pas.a_faire`), dernier ?? {});
    return de(e.etat === 'sans' ? 'contact_sans' : 'contact_plus_tard', dire(`${K}.pas.${e.etat === 'sans' ? 'non' : 'plus_tard'}`));
  }
  if (e.etat === 'sans') return de(`${e.pas}_sans`, dire(`${K}.pas.non`));
  if (e.pas === 'relance' && e.etat === 'a_venir' && e.le === aujourdhui) return de('relance_part', dire(`${K}.pas.part`));
  return de(`${e.pas}_${e.etat}`, court, { le, dans: e.le ? dans(e.le, aujourdhui) : '' });
}
export const etatEnMots = (e: Etape) => titre(`${K}.etat.${e.etat}`);

// Ce que la ligne dit sous le nom : la facture, et ce qui la distingue (une partie reçue, un avoir déduit, un départ).
export function sousLeNom(d: { numero: string | null; paye: string; credite: string; devise: string; part: boolean; defaite: string | null }): { numero: string; suite: string | null } {
  return { numero: d.numero ?? '—', suite: d.part ? dire(`${K}.d.part`) : d.defaite ? dire(`${K}.d.defaite`, { le: jourCourt(d.defaite) }) : !nul(d.paye) ? dire(`${K}.d.en_partie`, { montant: enDevise(d.paye, d.devise) }) : !nul(d.credite) ? dire(`${K}.d.avoir`, { montant: enDevise(d.credite, d.devise) }) : null };
}
// Le retard, ou le jour où elle est à régler.
export function delaiEnMots(d: { echeance: string | null; retard: number | null }, aujourdhui: string): { ton: 'mal' | 'attend' | 'calme'; texte: string } {
  if (d.retard !== null && d.retard > 0) return { ton: d.retard > RETARD_LONG ? 'mal' : 'attend', texte: dire(`${K}.d.retard`, { n: d.retard }) };
  if (!d.echeance) return { ton: 'calme', texte: dire(`${K}.d.a_regler`) };
  const p = jourProche(d.echeance, aujourdhui);
  return { ton: 'calme', texte: /\d/.test(p) ? dire(`${K}.d.pour_le`, { le: jourEtMoisCourt(d.echeance) }) : dire(`${K}.d.pour`, { quand: p }) };
}
// Passé une semaine, le délai avant la lecture seule est épuisé.
const RETARD_LONG = 7;

// ── Une échéance qui vient : ce qui va se passer, ou ce qu'on a à faire pour elle ────────────────────────────────────────────────────────
export type LigneAgenda = { entreprise: Qui; etat: Etat; date: string | null; pieces: number; montantHt: string | null; relances: Relance[]; sa: 'a_preparer' | 'preparee' | 'emise' | null; part: boolean;
  facture: { offre: 'essentiel' | 'complet'; periodicite: 'annuel' | 'mensuel' } | null };
export function agendaEnMots(l: LigneAgenda, aujourdhui: string): { ton: 'bon' | 'attend' | 'calme'; texte: string } {
  const de = (ton: 'bon' | 'attend' | 'calme', cle: string, valeurs: Record<string, string> = {}) => ({ ton, texte: maj(dire(`${K}.a.${cle}`, valeurs)) });
  if (l.part) return de('calme', 'part');
  if (l.etat.etat === 'actif' && l.etat.resilie) return de('calme', 'arrete');
  if (l.sa) return de('attend', l.sa);
  const partie = l.relances.filter((r) => r.partieLe !== null).sort((a, b) => (a.partieLe ?? '').localeCompare(b.partieLe ?? '')).at(-1);
  const prochaine = l.relances.find((r) => r.etat === 'a_partir' || r.etat === 'prevue');
  if (partie?.partieLe) return de('bon', 'relance_partie', { quand: quandCourt(partie.partieLe, aujourdhui) });
  if (prochaine) return prochaine.etat === 'a_partir' ? de('calme', 'relance_part') : de('calme', 'relance_prevue', { quand: jourProche(prochaine.prevueLe, aujourdhui) });
  return l.relances.some((r) => r.etat === 'manquee') ? de('attend', 'relance_manquee') : de('calme', 'sans_relance');
}

// ── Le message de relance ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Ce que le brouillon raconte : la facture, son reste, son jour, et la date de la lecture seule quand elle vient encore. On le relit avant de l'envoyer.
export function valeursDuRappel(d: { numero: string | null; reste: string; devise: string; echeance: string | null; etapes: readonly Etape[] }, aujourdhui: string): Record<string, string> {
  const lecture = d.etapes.find((e) => e.pas === 'lecture' && e.etat === 'a_venir')?.le ?? null;
  return {
    numero: d.numero ?? dire(`${K}.r.sans_numero`), montant: enDevise(d.reste, d.devise),
    quand: !d.echeance ? dire(`${K}.r.attend`) : dire(d.echeance < aujourdhui ? `${K}.r.etait` : `${K}.r.est`, { le: jourEnLettres(d.echeance) }),
    lecture: lecture ? ` ${phrase(`${K}.r.lecture`, { le: jourEnLettres(lecture) })}` : '',
  };
}
