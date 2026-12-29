// Un compte sans entreprise, dit en mots (1.390.485 ; docs/console.md ; serveur/console/comptes.ts) : où la personne s'est arrêtée, depuis quand, et le mot qu'on lui
// écrit, prêt à relire. Pur (tests/console/comptes-en-mots.test.ts).
import { dire, phrase, titre } from './langue.ts';
import { vuEnMots } from './liste.ts';
import { prenomDe } from './noms.ts';
import { jourDe, jourEnLettres, jourProche } from './temps.ts';

export type Attente = { chez: string; le: string };
export type Compte = {
  id: string; nom: string; email: string; telephone: string | null; inscritLe: string; verifieLe: string | null; vuLe: string | null;
  essaiLe: string | null; invite: Attente | null; demande: Attente | null; etaitChez: string | null;
};

const C = 'console.ecran.cs';

// Où elle s'est arrêtée : ce qui attend quelqu'un d'abord (un accès demandé, une invitation reçue), puis ce qui l'empêche de recevoir nos e-mails, puis ce qu'elle a
// commencé.
export const ARRETS = ['demande', 'invite', 'adresse', 'essai', 'partie', 'rien'] as const;
export type Arret = (typeof ARRETS)[number];
export const arretDe = (c: Compte): Arret => (c.demande ? 'demande' : c.invite ? 'invite' : !c.verifieLe ? 'adresse' : c.essaiLe ? 'essai' : c.etaitChez ? 'partie' : 'rien');

// La même forme que l'état d'une demande ou d'un client : un ton, un mot, ce qui le précise. Orange quand il y a quelque chose à débloquer.
export type Arrete = { ton: 'attend' | 'bon' | 'calme'; mot: string; suite: string };
const TON: Record<Arret, Arrete['ton']> = { demande: 'attend', invite: 'attend', adresse: 'attend', essai: 'bon', partie: 'calme', rien: 'calme' };
export function arretEnMots(c: Compte, aujourdhui: string): Arrete {
  const a = arretDe(c), le = (instant: string) => jourProche(jourDe(instant), aujourdhui);
  const valeurs: Record<string, string> = a === 'demande' && c.demande ? { chez: c.demande.chez, quand: le(c.demande.le) } : a === 'invite' && c.invite ? { chez: c.invite.chez, quand: le(c.invite.le) }
    : a === 'essai' && c.essaiLe ? { quand: le(c.essaiLe) } : { chez: c.etaitChez ?? '' };
  return { ton: TON[a], mot: titre(`${C}.arret.${a}`), suite: phrase(`${C}.arret.${a}_sous`, valeurs) };
}

// Sa dernière visite, quand elle apprend quelque chose : le jour de l'inscription, elle dirait la même date deux fois.
export function visiteEnMots(c: Compte, aujourdhui: string): { dit: string; titre: string | null } | null {
  const inscrit = jourDe(c.inscritLe);
  if (c.vuLe && jourDe(c.vuLe) > inscrit) { const v = vuEnMots(c.vuLe, aujourdhui); return { dit: dire(`${C}.vu`, { quand: v.dit }), titre: v.titre }; }
  return inscrit === aujourdhui ? null : { dit: dire(`${C}.pas_revu`), titre: null };
}

// Le mot qu'on lui écrit : son prénom, le jour de son inscription, ce qui l'arrête, et l'adresse où reprendre. Tutoyé, comme toute l'application ; il se relit et se
// change avant de partir.
export const ADRESSE = 'https://app.skanfact.tn';
export function motPour(c: Compte, moi: string): { objet: string; texte: string } {
  const a = arretDe(c), prenom = prenomDe(c.nom);
  const valeurs = { prenom, le: jourEnLettres(jourDe(c.inscritLe)), chez: c.demande?.chez ?? c.invite?.chez ?? c.etaitChez ?? '', adresse: ADRESSE };
  return { objet: titre(`${C}.mot.objet`),
    texte: [phrase(`${C}.mot.bonjour`, { prenom }).replace(/\.$/, ''), phrase(`${C}.mot.${a}`, valeurs), phrase(`${C}.mot.aide`), dire(`${C}.mot.signe`, { moi: prenomDe(moi) })].join('\n\n') };
}
export const lienCourriel = (email: string, m: { objet: string; texte: string }) => `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}?subject=${encodeURIComponent(m.objet)}&body=${encodeURIComponent(m.texte.replace(/\n/g, '\r\n'))}`;
// WhatsApp veut l'indicatif, sans « + » ni zéros : un numéro tunisien à huit chiffres prend le 216.
export function lienWhatsApp(telephone: string, texte: string): string {
  const n = telephone.replace(/\D/g, '').replace(/^00/, '');
  return `https://wa.me/${n.length === 8 ? `216${n}` : n}?text=${encodeURIComponent(texte)}`;
}
