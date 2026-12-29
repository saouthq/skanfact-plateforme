// Le support, dit en mots (1.390.476 ; docs/support.md) : dans quelle vue une demande se range, où elle en est sur sa ligne, ce qu'on attend d'elle en tête
// de sa conversation, et cette conversation avec ce que l'équipe y a noté et fait, dans l'ordre. L'état, lui, se décide au serveur (serveur/console/support.ts) :
// l'écran, la pastille du menu et l'accueil comptent avec la même fonction. Pur (tests/console/support-en-mots.test.ts).
import { plier } from './chercher.ts';
import { dire, phrase, titre } from './langue.ts';
import { prenomDe } from './noms.ts';
import { minutes } from './nombres.ts';
import { aQuelleHeure, heureDe, jourDe, jourEtMois, joursEntre, jourProche, quand } from './temps.ts';
import type { Canal } from './types.ts';

export type EtatDemande =
  | { etat: 'nouvelle' | 'a_repondre'; attendDepuis: string; heures: number; sansReponse: boolean; avant: string }
  | { etat: 'attend_client'; depuis: string }
  | { etat: 'attend_technique'; depuis: string }
  // 0323 : reportée, elle quitte la file jusqu'à son jour ; ce jour-là, elle y revient.
  | { etat: 'reportee'; jusquAu: string; depuis: string }
  | { etat: 'a_reprendre'; depuis: string }
  | { etat: 'close'; le: string; cote: 'client' | 'equipe' };
export type IncidentLie = { id: string; ref: string; titre: string; gravite: 'mineur' | 'majeur' | 'critique'; closLe: string | null };
export type LigneDemande = {
  id: string; numero: number; sujet: string; canal: Canal; ouverteLe: string;
  // (1.332.0) `cabinet` : la demande vient d'un cabinet ; `id` et `nom` sont les siens (sa fiche : #/cabinets/…).
  // (0329) `test` : ce client est rangé avec les organisations de test.
  entreprise: { id: string; nom: string; essai: boolean; cabinet: boolean; test: boolean }; demandeur: { id: string; nom: string };
  noteePar: string | null; suiviePar: string | null; suivieParId: string | null; priorite: 'normale' | 'urgente';
  technique: { le: string; motif: string } | null; dernierClientLe: string | null; dernierEquipeLe: string | null;
  dernierCote: 'client' | 'equipe' | null; messages: number;
  close: { le: string; cote: 'client' | 'equipe'; par: string | null; motif: string | null } | null;
  // 0126 : l'incident qui la cause, et la version qui la corrige, en service ou pas encore.
  incident: IncidentLie | null; correction: { version: string; le: string; enService: boolean } | null;
  report?: { au: string; le: string; par: string | null; motif: string } | null;
  etat: EtatDemande;
  // Trouvée par la recherche : ce qui s'est dit autour des mots cherchés.
  extrait?: string | null;
};
export type Message = { id: string; cote: 'client' | 'equipe'; texte: string; article: string | null; le: string; nom: string; notePar: string | null };
// La demande ouverte. `propositions` : celles de nos réponses qui parlent de la même chose ; `reportMax` : jusqu'où elle se reporte (rien : on lui répond d'abord).
export type Demande = {
  ligne: Omit<LigneDemande, 'etat'>; version: string | null; page: string | null; personne: { nom: string; email: string; roles: string[] }; messages: Message[]; etat: EtatDemande;
  suggestions: string[]; propositions?: string[]; reportMax?: string | null;
};
export type Article = { id: string; titre: string; sous: string };
export type MembreSupport = { id: string; nom: string; role: 'direction' | 'support' };
export type NotePrivee = { id: string; texte: string; le: string; auteur: string | null };
export type FaitDemande = {
  id: string; le: string; quoi: 'confiee' | 'priorite' | 'technique' | 'technique_levee' | 'reportee' | 'reprise' | 'incident' | 'correction' | 'clore' | 'rouvrir' | 'releve'; qui: string; motif: string;
  suiviePar: string | null; priorite: 'normale' | 'urgente' | null; au: string | null; version: string | null; incident: string | null; de: string | null;
};

const S = 'console.ecran.support';

// ── Les vues ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Où est la balle : à nous, au client, à la technique, à un autre jour, ou plus nulle part. Une demande n'est que dans une de ces vues ; « à moi » les
// traverse, et la vue de la technique ne se montre que quand elle a de quoi.
// (1.390.485) Celles des organisations de test ont la leur, « Essais », où qu'elles en soient : elles n'attendent personne, et ne comptent dans aucune autre.
export const VUES = ['repondre', 'moi', 'closes', 'client', 'reportees', 'technique', 'essais'] as const;
export type Vue = (typeof VUES)[number];
const RANGEE: Record<EtatDemande['etat'], Vue> = {
  nouvelle: 'repondre', a_repondre: 'repondre', a_reprendre: 'repondre', attend_client: 'client', reportee: 'reportees', attend_technique: 'technique', close: 'closes',
};
export const lireVue = (v: string | null): Vue | null => VUES.find((x) => x === v) ?? null;
type Rangeable = Pick<LigneDemande, 'etat' | 'suivieParId'> & { entreprise: Pick<LigneDemande['entreprise'], 'test'> };
export const vueDe = (l: Omit<Rangeable, 'suivieParId'>): Vue => (l.entreprise.test ? 'essais' : RANGEE[l.etat.etat]);
export const dansLaVue = (vue: Vue, l: Rangeable, moi: string): boolean =>
  (vue === 'moi' ? !l.entreprise.test && l.etat.etat !== 'close' && l.suivieParId === moi : vueDe(l) === vue);

// ── Où elle en est ────────────────────────────────────────────────────────────────────────────────────────────────────
// Une forme et une couleur, et toujours des mots : `mal` (rouge, un triangle), `attend` (orange, un losange), `bon` (sarcelle, un rond), `calme` (gris).
export type Situation = { ton: 'mal' | 'attend' | 'bon' | 'calme'; mot: string; suite: string };
const depuisHeures = (n: number) => (n < 1 ? dire(`${S}.depuis_peu`) : n < 48 ? dire(`${S}.depuis_h`, { n }) : dire(`${S}.depuis_j`, { n: Math.floor(n / 24) }));
// « depuis 07:04 », « depuis hier », « depuis le 22 décembre ».
const depuisLe = (instant: string, aujourdhui: string) => { const j = jourDe(instant); return dire(`${S}.depuis`, { quand: joursEntre(j, aujourdhui) <= 0 ? heureDe(instant) : jourProche(j, aujourdhui) }); };
export function situationDe(l: LigneDemande, aujourdhui: string): Situation {
  const e = l.etat, s = (ton: Situation['ton'], mot: string, suite: string): Situation => ({ ton, mot: titre(`${S}.${mot}`), suite });
  switch (e.etat) {
    case 'close': return s('calme', 'etat.close', dire(`${S}.le_jour`, { quand: jourProche(jourDe(e.le), aujourdhui) }));
    case 'reportee': return s('calme', 'etat.reportee', dire(`${S}.revient`, { quand: jourProche(e.jusquAu, aujourdhui) }));
    case 'a_reprendre': return s('bon', 'etat.a_reprendre', e.depuis >= aujourdhui ? dire(`${S}.son_jour`) : dire(`${S}.depuis`, { quand: jourProche(e.depuis, aujourdhui) }));
    case 'attend_client': case 'attend_technique': return s('calme', `etat.${e.etat}`, depuisLe(e.depuis, aujourdhui));
    default: {
      if (l.priorite === 'urgente') return s('mal', 'urgente', e.sansReponse ? depuisHeures(e.heures) : dire(`${S}.avant`, { heure: heureDe(e.avant) }));
      // Reçue autrement que dans l'application, elle ne se répond pas pareil : on le lit sur sa ligne.
      const suite = l.canal === 'application' || l.canal === 'skanfact' ? depuisHeures(e.heures) : `${dire(`${S}.canal.${l.canal}`)}, ${depuisHeures(e.heures)}`;
      return e.sansReponse ? s('attend', 'etat.sans_reponse', suite) : s('calme', `etat.${e.etat}`, suite);
    }
  }
}

// La même chose en une puce, sur la fiche du client (« Ses demandes ») : orange quand le délai visé est passé, sarcelle quand c'est à nous, gris ailleurs.
export function etatEnMots(e: EtatDemande): { ton: 'hors' | 'a_regarder' | 'aujourdhui' | 'semaine'; texte: string } {
  if ('sansReponse' in e && e.sansReponse) return { ton: 'aujourdhui', texte: dire(`${S}.etat.sans_reponse`) };
  return { ton: e.etat === 'close' || e.etat === 'attend_client' || e.etat === 'reportee' ? 'hors' : e.etat === 'attend_technique' ? 'a_regarder' : 'semaine', texte: dire(`${S}.etat.${e.etat}`) };
}
// Depuis quand, à côté de cette puce : les heures d'attente d'une demande à nous, sinon son dernier mouvement.
export function depuisEnMots(e: EtatDemande, aujourdhui: string): string {
  if ('heures' in e) return depuisHeures(e.heures);
  return e.etat === 'close' ? quand(e.le, aujourdhui) : e.etat === 'reportee' ? dire(`${S}.revient`, { quand: jourProche(e.jusquAu, aujourdhui) })
    : e.etat === 'a_reprendre' ? dire(`${S}.le_jour`, { quand: jourProche(e.depuis, aujourdhui) }) : quand(e.depuis, aujourdhui);
}

// En tête de la conversation : le même état, et ce qu'on en attend — l'heure visée, si notre réponse est lue, pourquoi on l'a reportée, qui l'a close.
export type Bande = Situation & { cite: string | null };
export function bandeDe(l: LigneDemande, o: { aujourdhui: string; maintenant: number; delais: { normale: number; urgente: number }; luLe: string | null }): Bande {
  const e = l.etat, { ton, mot } = situationDe(l, o.aujourdhui), qui = l.report?.par ? prenomDe(l.report.par) : dire(`${S}.quelquun`);
  const b = (suite: string, cite: string | null = null): Bande => ({ ton, mot, suite, cite: cite || null });
  // « Reportée au lundi 4 janvier » : la suite du mot, sans sa majuscule.
  const suite = (cle: string, valeurs: Record<string, string | number>) => { const t = phrase(`${S}.bande.${cle}`, valeurs); return t.charAt(0).toLowerCase() + t.slice(1); };
  switch (e.etat) {
    case 'close': return e.cote === 'client' ? b(phrase(`${S}.bande.close_client`, { quand: aQuelleHeure(e.le, o.aujourdhui) }))
      : b(phrase(`${S}.bande.close_equipe`, { quand: aQuelleHeure(e.le, o.aujourdhui), qui: l.close?.par ? prenomDe(l.close.par) : dire(`${S}.quelquun`) }), l.close?.motif);
    case 'reportee': return b(suite('reportee', { jour: jourEtMois(e.jusquAu), qui }), l.report?.motif);
    case 'a_reprendre': return b(suite('reprendre', { jour: jourEtMois(e.depuis), qui }), l.report?.motif);
    case 'attend_technique': return b(suite('technique', { depuis: depuisLe(e.depuis, o.aujourdhui) }), l.technique?.motif);
    case 'attend_client': return b(phrase(`${S}.bande.${o.luLe && Date.parse(o.luLe) >= Date.parse(e.depuis) ? 'lue' : 'pas_lue'}`, { quand: aQuelleHeure(e.depuis, o.aujourdhui) }));
    default: {
      const urgente = l.priorite === 'urgente', n = o.delais[l.priorite];
      if (e.sansReponse) return b(urgente ? phrase(`${S}.bande.urgente_passee`, { depuis: depuisHeures(e.heures), n }) : suite('passee', { depuis: depuisHeures(e.heures), n }));
      return b(phrase(`${S}.bande.${joursEntre(o.aujourdhui, jourDe(e.avant)) > 0 ? 'vise_demain' : 'vise'}`, { heure: heureDe(e.avant), reste: minutes(Math.max(1, (Date.parse(e.avant) - o.maintenant) / 60_000)) }));
    }
  }
}

// ── La conversation, avec ce que l'équipe y a noté et fait ────────────────────────────────────────────────────────────
export type Element = { sorte: 'message'; id: string; le: string; m: Message } | { sorte: 'note'; id: string; le: string; n: NotePrivee } | { sorte: 'fait'; id: string; le: string; f: FaitDemande };
// Au même instant, le message, puis la note, puis le geste : l'ordre où on les réunit ici, que le tri garde.
export function dansLOrdre(messages: readonly Message[], notes: readonly NotePrivee[], faits: readonly FaitDemande[]): Element[] {
  const tout: Element[] = [...messages.map((m) => ({ sorte: 'message' as const, id: m.id, le: m.le, m })), ...notes.map((n) => ({ sorte: 'note' as const, id: n.id, le: n.le, n })),
    ...faits.map((f) => ({ sorte: 'fait' as const, id: f.id, le: f.le, f }))];
  return tout.sort((a, b) => Date.parse(a.le) - Date.parse(b.le));
}
export function faitEnMots(f: FaitDemande, aujourdhui: string): string {
  const qui = prenomDe(f.qui), d = (cle: string, valeurs: Record<string, string> = {}) => dire(`${S}.fait.${cle}`, { qui, ...valeurs });
  const fait = (() => {
    switch (f.quoi) {
      case 'confiee': return !f.suiviePar || f.suiviePar === f.qui ? d('suit') : d('confiee', { nom: prenomDe(f.suiviePar) });
      // Au départ de quelqu'un, ou à son passage à la technique : qui la suivait, et qui la reprend.
      case 'releve': return d(!f.suiviePar ? 'releve_personne' : f.suiviePar === f.qui ? 'releve_soi' : 'releve', { de: prenomDe(f.de ?? '—'), nom: prenomDe(f.suiviePar ?? '') });
      case 'priorite': return d(`priorite.${f.priorite ?? 'normale'}`);
      case 'reportee': return d('reportee', { jour: f.au ? jourEtMois(f.au) : '—' });
      case 'incident': return f.incident ? d('incident', { ref: f.incident }) : d('incident_retire');
      case 'correction': return f.version ? d('correction', { version: f.version }) : d('correction_retiree');
      default: return d(f.quoi);
    }
  })();
  // « à 10:05 », « hier », « le 22 décembre ».
  const j = jourDe(f.le), quandFait = joursEntre(j, aujourdhui) <= 0 ? dire('console.ecran.temps.a_heure', { heure: heureDe(f.le) }) : jourProche(j, aujourdhui);
  return phrase(`${S}.fait.${f.motif ? 'ligne_mot' : 'ligne'}`, { fait, quand: quandFait, mot: f.motif }).replace(/\.$/, '');
}

// Ce qu'on cherchait, lu dans la conversation : une phrase autour du mot, quand ni l'objet ni les noms ne disent déjà pourquoi la demande est là.
export function motTrouve(l: LigneDemande, q: string): string | null {
  const mots = plier(q).split(/\s+/).filter(Boolean), dit = plier(`${l.sujet} ${l.entreprise.nom} ${l.demandeur.nom}`);
  const texte = (l.extrait ?? '').replace(/\s+/g, ' ').trim(), manque = mots.find((m) => !dit.includes(m) && plier(texte).includes(m));
  if (!manque) return null;
  const ici = plier(texte).indexOf(manque), debut = ici < 34 ? 0 : texte.indexOf(' ', ici - 30) + 1;
  return `${debut ? '… ' : ''}${texte.slice(debut, debut + 120)}`;
}

// Quand les demandes reportées reviennent, au pied de la file : « une lundi, 2 le 4 janvier ». Trois jours au plus, le reste en un mot.
export function reviennent(lignes: readonly LigneDemande[], aujourdhui: string): string | null {
  const jours = new Map<string, number>();
  for (const l of lignes) if (l.etat.etat === 'reportee') jours.set(l.etat.jusquAu, (jours.get(l.etat.jusquAu) ?? 0) + 1);
  if (!jours.size) return null;
  const tries = [...jours].sort(([a], [b]) => a.localeCompare(b)), dits = tries.slice(0, 3), reste = tries.slice(3).reduce((s, [, n]) => s + n, 0);
  return phrase(`${S}.reviennent`, { jours: [...dits.map(([j, n]) => dire(`${S}.reviennent_${n === 1 ? '1' : 'n'}`, { n, quand: jourProche(j, aujourdhui) })), ...(reste ? [dire(`${S}.reviennent_et`, { n: reste })] : [])].join(', ') });
}
