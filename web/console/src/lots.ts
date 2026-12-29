// Ce que l'écran dit d'un même geste sur plusieurs clients (serveur/console/lots.ts le prépare ; docs/console.md § 1.390.478), pur
// (tests/console/liste-en-mots.test.ts) : ce qu'on ferait pour chacun, le message qu'il lira, et pourquoi on en laisse de côté.
import { voir, type LigneRangee } from './accueil.ts';
import { valeursDuRappel, type Contact, type Etape } from './encaisser.ts';
import { dire, maj, phrase, selon, titre } from './langue.ts';
import { prenomDe } from './noms.ts';
import { aQuelleHeure, jourDe, jourEnLettres, jourEtMoisCourt, joursEntre, plusJours } from './temps.ts';
import type { Contexte } from './types.ts';

export const GESTES_DE_LOT = ['relancer', 'ecrire', 'prolonger', 'confier'] as const;
export type GesteDeLot = (typeof GESTES_DE_LOT)[number];
export const LOT_MAX = 100;
export type Raison = 'introuvable' | 'tenu' | 'part' | 'personne' | 'meme' | 'aujourdhui' | 'a_emettre' | 'pas_encore' | 'a_jour' | 'suspendu' | 'resilie' | 'pas_un_essai' | 'rien' | 'change';
export type Garde = {
  id: string; nom: string; empreinte: string; a: { id: string; nom: string } | null; contact: Contact | null; part: boolean; contexte: Contexte | null;
  facture: { numero: string | null; reste: string; devise: string; echeance: string | null; etapes: Etape[]; autres: number } | null;
  finEssai: string | null; aPartirDu: string | null; dejaProlonge: number; lignes: LigneRangee[];
};
export type Ecarte = { id: string; nom: string | null; raison: Raison; valeurs: Record<string, string> };
export type Message = { sujet: string; texte: string };

const K = 'console.ecran.lot', E = 'console.ecran.echanges.ecrire';

// Pourquoi on le laisse de côté : « son départ est ouvert », « Nour lui a déjà écrit ou parlé aujourd'hui ».
export function raisonEnMots(e: { raison: Raison; valeurs?: Record<string, string> }): string {
  const v = e.valeurs ?? {};
  const le = v.le ? jourEnLettres(v.le) : '';
  return phrase(`${K}.r.${e.raison}`, { cabinet: v.cabinet ?? dire('console.ecran.clients.l.son_cabinet'), par: v.par ?? dire('console.ecran.en.quelquun'), avec: v.avec ?? '', a: v.a ?? '', le });
}

// Le message d'une relance : le brouillon d'un seul client (Echanges.tsx), la facture racontée comme sur « À encaisser ». On le relit avant de l'envoyer.
export function messageDeRelance(g: Garde, moi: string, aujourdhui: string): Message {
  const contexte = g.contexte ?? 'autre', valeurs = g.facture ? valeursDuRappel(g.facture, aujourdhui) : {};
  return { sujet: titre(`${E}.objet.${contexte}`, valeurs), texte: dire(`${E}.debut.${contexte}`, { ...valeurs, prenom: prenomDe(g.a?.nom ?? ''), nom: moi }) };
}
// Un même message pour tous : chacun le lit à son prénom, signé de qui l'envoie. Le texte tapé n'est pas retouché.
export const messageATous = (texte: string, a: string, moi: string): string => [dire(`${K}.e.bonjour`, { prenom: prenomDe(a) }), texte.trim(), dire(`${K}.e.signature`, { nom: moi })].join('\n\n');

// Sous le nom d'un client gardé : à qui, pour quoi, et notre dernier mot s'il y en a un (son heure aujourd'hui et hier, son jour ensuite).
const quandDit = (le: string, aujourdhui: string) => (joursEntre(jourDe(le), aujourdhui) <= 1 ? aQuelleHeure(le, aujourdhui) : dire('console.ecran.temps.le', { jour: jourEnLettres(jourDe(le)) }));
const dernierMot = (c: Contact | null, aujourdhui: string): string | null => (c ? dire(`${K}.dernier.${c.sorte === 'message' ? 'message' : c.resultat ?? 'parle'}`, { par: c.qui ?? dire('console.ecran.en.quelquun'), quand: quandDit(c.le, aujourdhui) }) : null);
// `alerte` : ce qui demande d'y repenser avant d'envoyer se lit en orange ; notre dernier mot, en gris.
export type GardeDite = { dit: string; note: string | null; alerte: boolean };
export function gardeEnMots(geste: GesteDeLot, g: Garde, aujourdhui: string, jours: number | null = null): GardeDite {
  const a = g.a?.nom ?? '';
  switch (geste) {
    case 'relancer': {
      const f = g.facture, v = f ? { ...valeursDuRappel(f, aujourdhui), quand: !f.echeance ? dire(`${K}.q.attend`) : dire(f.echeance < aujourdhui ? `${K}.q.etait` : `${K}.q.est`, { le: jourEnLettres(f.echeance) }) }
        : { le: g.finEssai ? jourEnLettres(g.finEssai) : '' };
      const autres = f?.autres ? ` ${phrase(f.autres === 1 ? `${K}.autres_1` : `${K}.autres_n`, { n: f.autres })}` : '';
      return { dit: `${phrase(`${K}.g.${g.contexte ?? 'autre'}`, { ...v, a })}${autres}`, note: dernierMot(g.contact, aujourdhui), alerte: false };
    }
    case 'ecrire': return { dit: titre(`${K}.g.ecrire`, { a }), note: g.part ? dire(`${K}.note.part`) : dernierMot(g.contact, aujourdhui), alerte: g.part };
    case 'prolonger': {
      const base = g.aPartirDu ?? aujourdhui, fin = g.finEssai ? jourEtMoisCourt(g.finEssai) : '—';
      return { dit: jours && jours > 0 ? phrase(`${K}.g.prolonger`, { fin, nouvelle: jourEtMoisCourt(plusJours(base, jours)) }) : phrase(`${K}.g.prolonger_sans`, { fin }), note: g.dejaProlonge > 0 ? dire(`${K}.note.prolonge`, { n: g.dejaProlonge }) : null, alerte: true };
    }
    case 'confier': return { dit: g.lignes.map((l) => voir(l, aujourdhui, false).phrase).join(' '), note: null, alerte: false };
  }
}
// Ce que le bouton fera, compté : « Envoyer 3 relances ». À zéro, il s'éteint et dit pourquoi au-dessus.
export const boutonEnMots = (geste: GesteDeLot, n: number): string => maj(selon(n, `${K}.bouton.${geste}`));
export const faitEnMots = (geste: GesteDeLot, n: number): string => maj(selon(n, `${K}.fait.${geste}`));
