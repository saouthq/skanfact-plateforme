// Un même geste sur plusieurs clients (1.390.478 ; le dessin du 25/12/2026 ; docs/console.md), pur : ce qu'on ferait pour chacun, et ceux qu'on laisse de côté,
// avec la raison. Rien ne part d'ici : le serveur rejoue ensuite, un par un, le geste d'un seul client et ses contrôles (serveur/console/lots-routes.ts).
// L'aperçu et l'envoi passent par la MÊME fonction, chacun sur sa lecture : un client dont la situation a changé entre les deux ne reçoit rien.
import { createHash } from 'node:crypto';
import { aujourdhuiATunis } from '../reglements.ts';
import { plusJours } from '../abonnement/etat.ts';
import type { LigneRangee, Qui } from './accueil.ts';
import { ESSAI_QUI_FINIT_JOURS } from './clients.ts';
import type { Entreprise } from './decider.ts';
import type { AQui, Contact, Etape, LigneDue } from './encaisser.ts';
import type { LigneDemande } from './support.ts';

export const GESTES_DE_LOT = ['relancer', 'ecrire', 'prolonger', 'confier'] as const;
export type GesteDeLot = (typeof GESTES_DE_LOT)[number];
// Au-delà, un aperçu ne se relit plus : la base le refuse aussi (0325).
export const LOT_MAX = 100;

// Pourquoi on laisse un client de côté. À l'envoi s'y ajoute « change » : sa situation n'est plus celle de l'aperçu.
//   introuvable   rangé avec les tests, ou effacé, depuis que la liste a été lue ;
//   tenu          un cabinet tient son dossier : c'est au cabinet qu'on parle ;       part       sa sortie est ouverte : on règle son départ d'abord ;
//   personne      personne dans son équipe à qui écrire ;                             meme       la même personne reçoit déjà ce message pour une autre entreprise ;
//   aujourdhui    quelqu'un de l'équipe lui a déjà écrit ou parlé aujourd'hui ;       a_emettre  sa facture attend que nous l'émettions ;
//   pas_encore    ce qu'il doit n'est à régler que dans plus d'une semaine ;          a_jour     il ne doit rien, et rien ne finit ;
//   suspendu      c'est nous qui l'avons passé en lecture seule ;                     resilie    il a résilié ;
//   pas_un_essai  il n'est pas en essai ;                                             rien       rien ne l'attend dans « Aujourd'hui ».
export type Raison = 'introuvable' | 'tenu' | 'part' | 'personne' | 'meme' | 'aujourdhui' | 'a_emettre' | 'pas_encore' | 'a_jour' | 'suspendu' | 'resilie' | 'pas_un_essai' | 'rien';
export type ContexteDeRelance = 'facture_due' | 'essai' | 'essai_fini' | 'en_retard' | 'lecture_seule';
export type FactureARelancer = { numero: string | null; reste: string; devise: string; echeance: string | null; etapes: readonly Etape[]; autres: number };
export type Garde = {
  id: string; nom: string; empreinte: string; a: Qui | null;
  // Notre dernier mot (un appel, un message), quel que soit le jour : on le relit avant d'en envoyer un autre.
  contact: Contact | null; part: boolean;
  contexte: ContexteDeRelance | null; facture: FactureARelancer | null;
  // Prolonger : la fin de l'essai, et le jour d'où l'on compte (sa fin, ou aujourd'hui quand il est déjà fini) ; ce qu'on lui a déjà ajouté.
  finEssai: string | null; aPartirDu: string | null; dejaProlonge: number;
  lignes: readonly LigneRangee[];
};
export type Ecarte = { id: string; nom: string | null; raison: Raison; valeurs: Record<string, string> };
export type Lecture = {
  liste: ReadonlyMap<string, Entreprise>; jour: string; partants: ReadonlySet<string>; destinataires: ReadonlyMap<string, Qui>; contacts: ReadonlyMap<string, AQui>;
  dues: readonly LigneDue[]; accueil: readonly LigneRangee[]; prolongeable: (e: Entreprise) => boolean;
};

const empreinte = (faits: unknown) => createHash('sha256').update(JSON.stringify(faits)).digest('hex').slice(0, 24);
const objet = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {});
export function lireDestinataires(brut: unknown): Map<string, Qui> {
  return new Map(Object.entries(objet(brut)).flatMap(([entreprise, v]) => {
    const o = objet(v);
    return typeof o.id === 'string' && typeof o.nom === 'string' ? [[entreprise, { id: o.id, nom: o.nom }] as const] : [];
  }));
}

// Ce qu'une relance dirait à ce client, par la règle du message d'un seul client (web : contexteDe) ; sa facture d'abord, quand il en doit une.
function aRelancer(e: Entreprise, dues: readonly LigneDue[], l: Lecture): { contexte: ContexteDeRelance; facture: FactureARelancer | null } | { raison: Raison; valeurs?: Record<string, string> } {
  const s = e.etat, bientot = plusJours(l.jour, ESSAI_QUI_FINIT_JOURS);
  // Celle qu'il doit depuis le plus longtemps ; les autres se comptent.
  const due = [...dues].sort((a, b) => (a.echeance ?? '9').localeCompare(b.echeance ?? '9'))[0];
  if (due) {
    if (due.echeance && due.echeance > bientot) return { raison: 'pas_encore', valeurs: { le: due.echeance } };
    return { contexte: 'facture_due', facture: { numero: due.numero, reste: due.reste, devise: due.devise, echeance: due.echeance, etapes: due.etapes, autres: dues.length - 1 } };
  }
  // Il a choisi, ou sa période finit, et sa facture n'est pas partie : c'est à nous.
  if (e.enPlus?.attend?.etat === 'a_emettre' || (s.etat === 'en_retard' && s.attend) || l.accueil.some((x) => (x.sorte === 'offre_choisie' || x.sorte === 'a_emettre') && x.entreprise.id === e.id)) return { raison: 'a_emettre' };
  switch (s.etat) {
    case 'essai': return s.jours <= ESSAI_QUI_FINIT_JOURS ? { contexte: 'essai', facture: null } : { raison: 'pas_encore', valeurs: { le: s.jusquAu } };
    case 'en_retard': return { contexte: s.apresEssai ? 'essai_fini' : 'en_retard', facture: null };
    case 'lecture_seule': return s.raison === 'suspendu' || s.raison === 'resilie' ? { raison: s.raison } : { contexte: 'lecture_seule', facture: null };
    default: return { raison: 'a_jour' };
  }
}

// Qui s'occupe de chaque client : ce qui lui est confié dans « Aujourd'hui », et les demandes au support qu'il suit ; chacun une fois.
export function suivisDe(accueil: readonly LigneRangee[], demandes: readonly LigneDemande[]): { client: string; par: Qui[] }[] {
  const m = new Map<string, Map<string, Qui>>();
  const noter = (client: string, qui: Qui) => { const x = m.get(client) ?? new Map<string, Qui>(); x.set(qui.id, qui); m.set(client, x); };
  for (const l of accueil) if (l.a && 'entreprise' in l) noter(l.entreprise.id, l.a);
  for (const d of demandes) if (!d.close && d.suivieParId && d.suiviePar) noter(d.entreprise.id, { id: d.suivieParId, nom: d.suiviePar });
  return [...m].map(([client, par]) => ({ client, par: [...par.values()] }));
}

// Ce lot, client par client, dans l'ordre où on les a choisis.
export function preparerLot(geste: GesteDeLot, ids: readonly string[], l: Lecture): { gardes: Garde[]; ecartes: Ecarte[] } {
  const gardes: Garde[] = [], ecartes: Ecarte[] = [], ecrits = new Map<string, string>(), jourDe = (instant: string) => aujourdhuiATunis(new Date(instant));
  for (const id of new Set(ids)) {
    const e = l.liste.get(id);
    if (!e) { ecartes.push({ id, nom: null, raison: 'introuvable', valeurs: {} }); continue; }
    const laisser = (raison: Raison, valeurs: Record<string, string> = {}) => { ecartes.push({ id, nom: e.raisonSociale, raison, valeurs }); };
    const a = l.destinataires.get(id) ?? null, contact = l.contacts.get(id)?.contact ?? null, part = l.partants.has(id);
    const garde: Garde = { id, nom: e.raisonSociale, empreinte: '', a: null, contact, part, contexte: null, facture: null, finEssai: e.faits.essaiJusquAu, aPartirDu: null, dejaProlonge: 0, lignes: [] };
    // Confier : ce qui l'attend dans « Aujourd'hui », reporté ou non ; un dossier tenu ou un départ se confie comme le reste.
    if (geste === 'confier') {
      const lignes = l.accueil.filter((x) => 'entreprise' in x && x.entreprise.id === id);
      if (!lignes.length) laisser('rien');
      else gardes.push({ ...garde, lignes, empreinte: empreinte(lignes.map((x) => [x.repere, x.a?.id ?? null])) });
      continue;
    }
    if (e.etat.etat === 'hors' && e.etat.raison === 'tenu_par_cabinet') { laisser('tenu', e.tenuePar ? { cabinet: e.tenuePar } : {}); continue; }
    if (geste === 'prolonger') {
      const fin = e.faits.essaiJusquAu;
      if (part) laisser('part');
      else if (!l.prolongeable(e)) laisser('pas_un_essai');
      else gardes.push({ ...garde, aPartirDu: fin && fin > l.jour ? fin : l.jour, dejaProlonge: e.enPlus?.prolonge ?? 0, empreinte: empreinte([fin, e.etat.etat]) });
      continue;
    }
    if (geste === 'relancer') {
      if (part) { laisser('part'); continue; }
      const r = aRelancer(e, l.dues.filter((d) => d.entreprise.id === id), l);
      if ('raison' in r) { laisser(r.raison, r.valeurs); continue; }
      if (!a) { laisser('personne'); continue; }
      // Un appel sans réponse ne compte pas : le message est justement la suite.
      if (contact && contact.resultat !== 'sans_reponse' && jourDe(contact.le) === l.jour) { laisser('aujourdhui', contact.qui ? { par: contact.qui } : {}); continue; }
      gardes.push({ ...garde, a, contexte: r.contexte, facture: r.facture, empreinte: empreinte([a.id, r.contexte, r.facture?.numero ?? null, r.facture?.reste ?? null]) });
      continue;
    }
    if (!a) { laisser('personne'); continue; }
    // Un message que nous écrivons une fois se lit une fois : qui a trois sociétés ne le reçoit pas trois fois.
    const autre = ecrits.get(a.id);
    if (autre) { laisser('meme', { avec: autre, a: a.nom }); continue; }
    ecrits.set(a.id, e.raisonSociale);
    // Un départ n'empêche pas d'écrire, mais l'aperçu le dit : ouvert depuis, on relit avant d'envoyer.
    gardes.push({ ...garde, a, empreinte: empreinte([a.id, part]) });
  }
  return { gardes, ecartes };
}
