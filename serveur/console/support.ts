// Le support, vu de la console (Support S1 ; docs/support.md ; 0095 ; skanfact docs/cadrage/10-console.md § 2.7), pur :
// ce que la base rend, relu prudemment ; l'état de chaque demande ; leur rang ; et les articles de l'Aide qu'une réponse
// peut citer. Trois règles :
//   - C3 : l'écran Support, la pastille de la barre, la tuile de l'accueil et la ligne d'« À décider » comptent par la
//     MÊME fonction (`etatDe`) ;
//   - une demande sans réponse depuis plus de vingt-quatre heures (deux, si elle est urgente : 0115) remonte en tête, la
//     plus ancienne d'abord : c'est la promesse faite au client (« on te répond dans la journée ») ;
//   - une réponse type n'est pas un second texte à tenir : c'est un article de l'Aide de l'application, celui que le
//     client a sous les yeux (v10/guide.js, lu tel que le navigateur le reçoit). On cite son identifiant.

import vm from 'node:vm';
import { lireEcran } from '../../commun/assemblage.ts';
import { rendre, t as dit } from '../../textes/index.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import './textes.ts';

export const SANS_REPONSE_HEURES = 24;
// Une demande urgente (une caisse arrêtée, une facture qui ne part pas) : deux heures (0115 ; l'audit F13). À VÉRIFIER avec
// Skander avant de l'écrire sur le site.
export const SANS_REPONSE_HEURES_URGENTE = 2;
export const PRIORITES = ['normale', 'urgente'] as const;
export type Priorite = (typeof PRIORITES)[number];
export const delaiDe = (p: Priorite) => (p === 'urgente' ? SANS_REPONSE_HEURES_URGENTE : SANS_REPONSE_HEURES);
// « skanfact » (0110) : la demande que l'équipe COMMENCE en écrivant au contact. Elle manquait ici (1.383.1,
// CONSOLE-3) : la ligne était jetée à la lecture, et le message écrit ne se retrouvait ni sur la fiche ni au Support.
export const CANAUX = ['application', 'email', 'whatsapp', 'telephone', 'skanfact'] as const;
export type Canal = (typeof CANAUX)[number];
export const CANAUX_NOTES: readonly Canal[] = ['email', 'whatsapp', 'telephone'];

export type LigneDemande = {
  id: string; numero: number; sujet: string; canal: Canal; ouverteLe: string;
  // (1.332.0) `cabinet` : la demande vient d'un cabinet (0206) ; `id` et `nom` sont alors les siens. (0329) `test` : ce client est rangé avec les organisations de test.
  entreprise: { id: string; nom: string; essai: boolean; cabinet: boolean; test: boolean };
  demandeur: { id: string; nom: string };
  noteePar: string | null; suiviePar: string | null;
  // Qui la suit (0115) : son identifiant, pour « la prendre » ou la confier ; sa priorité ; l'attente de la technique.
  suivieParId: string | null; priorite: Priorite; technique: { le: string; motif: string } | null;
  dernierClientLe: string | null; dernierEquipeLe: string | null; dernierCote: 'client' | 'equipe' | null; messages: number;
  // 0124 (l'audit C08) : le premier mot du client resté sans réponse (après notre dernier mot ; et, s'il a réécrit pendant
  // l'attente de la technique, après le début de cette attente).
  attendClientLe: string | null; attendClientApresTechniqueLe: string | null;
  close: { le: string; cote: 'client' | 'equipe'; par: string | null; motif: string | null } | null;
  // 0126 : l'incident qui la cause, et la version qui la corrige (« 1.32.0 »), notée à cet instant.
  incident: IncidentLie | null; correction: { version: string; le: string } | null;
  // 0323 : reportée à un jour, par qui et pourquoi. Un mot du client, ou le nôtre, l'efface en base.
  report?: { au: string; le: string; par: string | null; motif: string } | null;
};
export type IncidentLie = { id: string; ref: string; titre: string; gravite: 'mineur' | 'majeur' | 'critique'; closLe: string | null };
export type MessageDemande = { id: string; cote: 'client' | 'equipe'; texte: string; article: string | null; le: string; nom: string; notePar: string | null };
export type Demande = {
  ligne: LigneDemande; version: string | null; page: string | null;
  personne: { nom: string; email: string; roles: string[] };
  messages: MessageDemande[];
};

// ── Lire ce que la base rend (plateforme.console_support) : un champ illisible vaut « rien », jamais une valeur devinée.
const texte = (v: unknown) => (typeof v === 'string' ? v : null);
const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const cote = (v: unknown) => (v === 'client' || v === 'equipe' ? v : null);
// Un geste fait d'un clic laisse au journal un motif que la console écrit elle-même (« reportée depuis l'accueil ») : ce n'est le mot de personne, l'écran ne
// le cite pas comme tel.
const DE_LA_CONSOLE = ['console.support.motif_reportee', 'console.support.motif_reprise', 'console.support.motif_suivie', 'console.support.motif_repondu', 'console.taches.motif.reportee', 'console.taches.motif.reprise',
  'console.taches.motif.confiee', 'console.taches.motif.rendue'] as const;
const motDeQuelquun = (v: unknown): string => { const m = String(v ?? ''); return DE_LA_CONSOLE.some((c) => rendre(dit(c), 'fr') === m) ? '' : m; };

export function lireLigne(x: unknown): LigneDemande | null {
  const l = objet(x);
  const id = texte(l.id), sujet = texte(l.sujet), ouverteLe = texte(l.ouverteLe);
  const canal = CANAUX.includes(l.canal as Canal) ? l.canal as Canal : null;
  const e = objet(l.entreprise), p = objet(l.demandeur);
  if (!id || !sujet || !ouverteLe || !canal || !texte(e.id) || !texte(p.id)) return null;
  const c = l.close ? objet(l.close) : null;
  const closeCote = c ? cote(c.cote) : null;
  const tq = l.technique ? objet(l.technique) : null;
  const co = l.correction ? objet(l.correction) : null, rp = l.report ? objet(l.report) : null;
  return {
    id, numero: Number(l.numero) || 0, sujet, canal, ouverteLe,
    entreprise: { id: String(e.id), nom: String(e.nom ?? ''), essai: e.essai === true, cabinet: e.cabinet === true, test: e.test === true },
    demandeur: { id: String(p.id), nom: String(p.nom ?? '') },
    noteePar: texte(l.noteePar), suiviePar: texte(l.suiviePar), suivieParId: texte(l.suivieParId),
    priorite: l.priorite === 'urgente' ? 'urgente' : 'normale',
    technique: tq && texte(tq.le) ? { le: String(tq.le), motif: String(tq.motif ?? '') } : null,
    dernierClientLe: texte(l.dernierClientLe), dernierEquipeLe: texte(l.dernierEquipeLe), dernierCote: cote(l.dernierCote),
    attendClientLe: texte(l.attendClientLe), attendClientApresTechniqueLe: texte(l.attendClientApresTechniqueLe),
    messages: Number(l.messages) || 0,
    close: c && texte(c.le) && closeCote ? { le: String(c.le), cote: closeCote, par: texte(c.par), motif: texte(c.motif) } : null,
    incident: lireIncidentLie(l.incident),
    correction: co && texte(co.version) && VERSION.test(String(co.version)) && texte(co.le) ? { version: String(co.version), le: String(co.le) } : null,
    report: rp && /^\d{4}-\d{2}-\d{2}$/.test(String(rp.au)) && texte(rp.le) ? { au: String(rp.au), le: String(rp.le), par: texte(rp.par), motif: motDeQuelquun(rp.motif) } : null,
  };
}

// ── L'incident et la correction d'une demande (0126) ─────────────────────────────────────────────────────────────────
// Une version s'écrit « 1.32.0 » ; elle est en service quand le numéro de la version installée l'atteint (le suiveur dit
// celui de la version qui tourne, serveur/console/versions.ts). Un numéro illisible, ou rien d'installé : pas encore.
export const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const GRAVITES = ['mineur', 'majeur', 'critique'] as const;
export function lireIncidentLie(x: unknown): IncidentLie | null {
  const i = x ? objet(x) : null;
  if (!i || !texte(i.id) || !texte(i.ref) || !texte(i.titre) || !GRAVITES.includes(i.gravite as IncidentLie['gravite'])) return null;
  return { id: String(i.id), ref: String(i.ref), titre: String(i.titre), gravite: i.gravite as IncidentLie['gravite'], closLe: texte(i.closLe) };
}
const parties = (v: string) => /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})/.exec(v)?.slice(1).map(Number) ?? null;
export function versionAtteinte(attendue: string, enService: string | null): boolean {
  const a = parties(attendue), e = enService ? parties(enService) : null;
  if (!a || !e) return false;
  // Une préversion (« 1.32.0-beta.1 ») n'est pas encore la version : elle n'atteint que la précédente.
  const pre = /-/.test(enService ?? '');
  for (let k = 0; k < 3; k++) if ((e[k] as number) !== (a[k] as number)) return (e[k] as number) > (a[k] as number);
  return !pre;
}

export function lireDemande(x: unknown): Demande | null {
  const d = objet(x);
  const ligne = lireLigne(d.ligne);
  if (!ligne) return null;
  const p = objet(d.personne);
  const messages = Array.isArray(d.messages) ? d.messages.flatMap((m): MessageDemande[] => {
    const o = objet(m);
    const c = cote(o.cote), id = texte(o.id), t = texte(o.texte), le = texte(o.le);
    return c && id && t !== null && le ? [{ id, cote: c, texte: t, article: texte(o.article), le, nom: String(o.nom ?? ''), notePar: texte(o.notePar) }] : [];
  }) : [];
  return {
    ligne, version: texte(d.version), page: texte(d.page),
    personne: { nom: String(p.nom ?? ''), email: String(p.email ?? ''), roles: Array.isArray(p.roles) ? p.roles.filter((r): r is string => typeof r === 'string') : [] },
    messages,
  };
}

// Les closes se lisent par pages (0114) : `closes` est la page demandée, `nCloses` le compte de toutes.
export const CLOSES_PAR_PAGE = 50;
export type MembreSupport = { id: string; nom: string; role: 'direction' | 'support' };
// (0329) Les demandes des organisations de test ne sont ni dans les ouvertes ni dans les closes : elles n'attendent personne, et se lisent à part (`essais`, les
// cinquante dernières qui ont bougé ; `nEssais` les compte toutes).
export function lireSupport(x: unknown): { ouvertes: LigneDemande[]; closes: LigneDemande[]; nCloses: number; essais: LigneDemande[]; nEssais: number; demande: Demande | null; equipe: MembreSupport[] } {
  const s = objet(x);
  const liste = (v: unknown) => (Array.isArray(v) ? v.map(lireLigne).filter((l): l is LigneDemande => l !== null) : []);
  const closes = liste(s.closes);
  const compte = (v: unknown, sinon: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : sinon);
  const equipe = (Array.isArray(s.equipe) ? s.equipe : []).flatMap((m): MembreSupport[] => {
    const o = objet(m);
    return texte(o.id) && (o.role === 'direction' || o.role === 'support') ? [{ id: String(o.id), nom: String(o.nom ?? ''), role: o.role }] : [];
  });
  const essais = liste(s.essais);
  return { ouvertes: liste(s.ouvertes), closes, nCloses: compte(s.nCloses, closes.length), essais, nEssais: compte(s.nEssais, essais.length), demande: s.demande ? lireDemande(s.demande) : null, equipe };
}

// ── L'état d'une demande ─────────────────────────────────────────────────────────────────────────────────────────────
// `nouvelle` : personne de l'équipe n'y a encore répondu ; `a_repondre` : le client a réécrit après notre réponse ;
// `attend_technique` : la technique doit répondre (0115) — sauf si le client a réécrit depuis, qui attend alors au moins un
// mot de nous ; `attend_client` : la balle est dans son camp ; `close`. Une demande nouvelle ou à répondre attend depuis le
// PREMIER mot du client resté sans réponse (0124, l'audit C08 : une relance ne remet pas l'attente à zéro, seule notre
// réponse le fait) ; au-delà de son délai (vingt-quatre heures, deux si elle est urgente), elle est « sans réponse » (la
// ligne d'« À décider », le rouge de la liste) ; `avant` dit l'heure visée, pour l'équipe seule : le client n'en lit rien.
// Reportée (0323), elle quitte la file jusqu'à son jour. Ce jour-là elle y revient, même si notre mot était le dernier (`a_reprendre`) : c'est pour ça
// qu'on l'avait reportée. Le client qui attend une réponse l'attend toujours depuis son premier mot : le report ne remet pas son attente à zéro.
export type EtatDemande =
  | { etat: 'nouvelle' | 'a_repondre'; attendDepuis: string; heures: number; sansReponse: boolean; avant: string }
  | { etat: 'attend_client'; depuis: string }
  | { etat: 'attend_technique'; depuis: string }
  | { etat: 'reportee'; jusquAu: string; depuis: string }
  | { etat: 'a_reprendre'; depuis: string }
  | { etat: 'close'; le: string; cote: 'client' | 'equipe' };

export function etatDe(l: LigneDemande, maintenant: Date): EtatDemande {
  if (l.close) return { etat: 'close', le: l.close.le, cote: l.close.cote };
  if (l.report && l.report.au > aujourdhuiATunis(maintenant)) return { etat: 'reportee', jusquAu: l.report.au, depuis: l.report.le };
  if (l.report && (l.technique || l.dernierCote === 'equipe')) return { etat: 'a_reprendre', depuis: l.report.au };
  const reecrit = !!l.technique && l.dernierCote === 'client' && Date.parse(l.dernierClientLe ?? '') > Date.parse(l.technique.le);
  if (l.technique && !reecrit) return { etat: 'attend_technique', depuis: l.technique.le };
  if (l.dernierCote === 'equipe') return { etat: 'attend_client', depuis: l.dernierEquipeLe ?? l.ouverteLe };
  const attendDepuis = (reecrit ? l.attendClientApresTechniqueLe : l.attendClientLe) ?? l.dernierClientLe ?? l.ouverteLe;
  const heures = Math.max(0, Math.floor((maintenant.getTime() - new Date(attendDepuis).getTime()) / 3_600_000));
  return { etat: l.dernierEquipeLe ? 'a_repondre' : 'nouvelle', attendDepuis, heures, sansReponse: heures >= delaiDe(l.priorite), avant: new Date(Date.parse(attendDepuis) + delaiDe(l.priorite) * 3_600_000).toISOString() };
}
// Jusqu'à quand elle se reporte : la règle de la base (0323), dite à l'écran avant le geste. Le client a parlé le dernier : à demain au plus ; et une
// urgente ne se reporte pas, on lui répond.
export const reportMaxDe = (l: LigneDemande, maintenant: Date): string | null => {
  if (l.close) return null;
  const n = l.dernierCote !== 'client' ? 30 : l.priorite === 'urgente' ? 0 : 1;
  return n ? new Date(Date.parse(`${aujourdhuiATunis(maintenant)}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10) : null;
};

// Le rang : sans réponse au-delà de son délai (la plus ancienne d'abord), puis celles qui attendent notre réponse (les
// urgentes d'abord, puis la plus ancienne) et celles qu'on avait reportées à ce jour, puis celles qui attendent la technique,
// puis le client (la plus récente d'abord : on la relit si le client tarde), puis les reportées (la première à revenir d'abord).
export function ranger<T extends LigneDemande>(lignes: T[], maintenant: Date): (T & { etat: EtatDemande })[] {
  const rang = (e: EtatDemande) => (e.etat === 'close' ? 5 : e.etat === 'reportee' ? 4 : e.etat === 'attend_client' ? 3 : e.etat === 'attend_technique' ? 2 : e.etat === 'a_reprendre' ? 1.5 : e.sansReponse ? 0 : 1);
  const quand = (e: EtatDemande) => (e.etat === 'close' ? e.le : e.etat === 'reportee' ? e.jusquAu : 'depuis' in e ? e.depuis : e.attendDepuis);
  return lignes.map((l) => ({ ...l, etat: etatDe(l, maintenant) })).sort((a, b) => {
    const ra = rang(a.etat), rb = rang(b.etat);
    if (ra !== rb) return ra - rb;
    if (ra === 1 && a.priorite !== b.priorite) return a.priorite === 'urgente' ? -1 : 1;
    const c = quand(a.etat).localeCompare(quand(b.etat));
    return (ra >= 2 && ra !== 4 ? -c : c) || a.numero - b.numero;
  });
}

// Ce que l'accueil compte, et ce que la pastille de la barre compte : les demandes qui attendent NOTRE réponse, et celles qu'on avait reportées à ce jour.
// `attenteMax` : les heures de la plus ancienne qui attend notre réponse (rien si aucune n'attend).
export function compter(lignes: LigneDemande[], maintenant: Date): { ouvertes: number; aRepondre: number; sansReponse: number; attenteMax: number | null } {
  const etats = lignes.filter((l) => !l.close).map((l) => etatDe(l, maintenant));
  const a = etats.flatMap((e) => (e.etat === 'nouvelle' || e.etat === 'a_repondre' ? [e] : []));
  return {
    ouvertes: etats.length, aRepondre: a.length + etats.filter((e) => e.etat === 'a_reprendre').length, sansReponse: a.filter((e) => e.sansReponse).length,
    attenteMax: a.length ? Math.max(...a.map((e) => e.heures)) : null,
  };
}

// ── Chercher, ce que l'équipe en a fait, et ce qu'on voit à côté (0323) ─────────────────────────────────────────────────
export const CHERCHEES = 50;
export function lireCherchees(x: unknown): { n: number; lignes: (LigneDemande & { extrait: string | null })[] } {
  const o = objet(x);
  const lignes = (Array.isArray(o.lignes) ? o.lignes : []).flatMap((v) => { const l = lireLigne(v); return l ? [{ ...l, extrait: texte(objet(v).extrait) }] : []; });
  return { n: typeof o.n === 'number' && o.n >= lignes.length ? o.n : lignes.length, lignes };
}
// Un fait : qui, quand, quoi, pourquoi ; et ce qu'il dit de plus (à qui, quelle priorité, quel jour). L'écran l'écrit en mots.
const FAITS_DEMANDE = ['confiee', 'priorite', 'technique', 'technique_levee', 'reportee', 'reprise', 'incident', 'correction', 'clore', 'rouvrir', 'releve'] as const;
export type FaitDemande = { id: string; le: string; quoi: (typeof FAITS_DEMANDE)[number]; qui: string; motif: string; suiviePar: string | null; priorite: Priorite | null; au: string | null; version: string | null; incident: string | null; de: string | null };
export function lireFaits(x: unknown): FaitDemande[] {
  return (Array.isArray(x) ? x : []).flatMap((f): FaitDemande[] => {
    const o = objet(f), a = objet(o.apres), id = texte(o.id), le = texte(o.le), qui = texte(o.qui);
    const quoi = FAITS_DEMANDE.find((q) => `support.${q}` === o.geste);
    return id && le && qui && quoi ? [{ id, le, quoi, qui, motif: motDeQuelquun(o.motif), suiviePar: texte(a.suiviePar), priorite: PRIORITES.find((p) => p === a.priorite) ?? null, au: texte(a.au), version: texte(a.correction ?? a.version), incident: texte(a.incident), de: texte(a.de) }] : [];
  });
}
export type CoteDemande = { avant: { n: number; lignes: { id: string; numero: number; sujet: string; ouverteLe: string; closeLe: string | null }[] }; epingle: { texte: string; par: string; le: string } | null; telephone: string | null; luLe: string | null };
export function lireCote(x: unknown): CoteDemande {
  const o = objet(x), a = objet(o.avant), e = objet(o.epingle), t = texte(e.texte), par = texte(e.par), le = texte(e.le);
  return {
    avant: { n: Number(a.n) || 0, lignes: (Array.isArray(a.lignes) ? a.lignes : []).flatMap((l) => {
      const d = objet(l), id = texte(d.id), sujet = texte(d.sujet), ouverteLe = texte(d.ouverteLe);
      return id && sujet && ouverteLe ? [{ id, numero: Number(d.numero) || 0, sujet, ouverteLe, closeLe: texte(d.closeLe) }] : [];
    }) },
    epingle: t && par && le ? { texte: t, par, le } : null, telephone: texte(o.telephone), luLe: texte(o.luLe),
  };
}

// ── Les articles de l'Aide (les « réponses types ») ──────────────────────────────────────────────────────────────────
// Lus une fois dans le fichier que le navigateur du client reçoit : la console propose exactement l'Aide qu'il lit, et
// l'article de la page où il était quand il a écrit (la même table que le bouton d'Aide de cette page).
// (1.332.0) Un cabinet lit l'Aide du Cabinet (`v10/cabinet/cabguide.js`, CabGuide : `t` et `s` au lieu de `title` et
// `sub`) : une réponse à un cabinet la cite, jamais celle de l'entreprise, qui serait chez lui un lien vers rien.
export type Article = { id: string; titre: string; sous: string };
type Aide = { articles: Article[]; parPage: Record<string, string> };
const aides: { entreprise?: Aide; cabinet?: Aide } = {};
function lireAide(cabinet = false): Aide {
  const cle = cabinet ? 'cabinet' : 'entreprise';
  const deja = aides[cle];
  if (deja) return deja;
  let lue: Aide;
  try {
    const bac: Record<string, unknown> = {};
    bac.self = bac;
    vm.createContext(bac);
    const fichier = cabinet ? 'v10/cabinet/cabguide.js' : 'v10/guide.js';
    vm.runInContext(lireEcran(fichier), bac, { filename: fichier, timeout: 2000 });
    const g = (cabinet ? bac.CabGuide : bac.SkanGuide ?? {}) as { ARTICLES?: unknown; PAR_PAGE?: unknown } | undefined;
    const articles = g && Array.isArray(g.ARTICLES) ? g.ARTICLES.flatMap((a): Article[] => {
      const o = objet(a);
      const titre = o.title ?? o.t, sous = o.sub ?? o.s;
      return typeof o.id === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(o.id) && typeof titre === 'string'
        ? [{ id: o.id, titre, sous: typeof sous === 'string' ? sous : '' }] : [];
    }) : [];
    const ids = new Set(articles.map((a) => a.id));
    const parPage = Object.fromEntries(Object.entries(objet(g?.PAR_PAGE)).filter((x): x is [string, string] => typeof x[1] === 'string' && ids.has(x[1])));
    lue = { articles, parPage };
  } catch { lue = { articles: [], parPage: {} }; }
  aides[cle] = lue;
  return lue;
}
export const articlesDeLAide = (cabinet = false) => lireAide(cabinet).articles;
export const articleConnu = (id: string, cabinet = false) => lireAide(cabinet).articles.some((a) => a.id === id);

// Les réponses types proposées pour une demande, quatre au plus : l'article de la page où la personne était, puis ceux
// dont le titre ou la phrase partagent des mots avec sa demande (sans les accents ni les petits mots). Les autres restent
// à un choix de là.
const plier = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const PETITS = new Set(['avec', 'dans', 'pour', 'sans', 'plus', 'tout', 'tous', 'toute', 'faire', 'fait', 'comment', 'bonjour', 'merci', 'cette', 'votre', 'notre',
  'quand', 'mais', 'elle', 'elles', 'leur', 'leurs', 'aussi', 'encore', 'deja', 'peux', 'peut', 'veux', 'trouve', 'trouver', 'aider', 'aide', 'besoin', 'possible']);
const mots = (t: string) => new Set(plier(t).split(/[^\p{L}\p{N}]+/u).filter((m) => m.length >= 4 && !PETITS.has(m)).map((m) => m.replace(/s$/, '')));
export function suggestions(articles: Article[], parPage: Record<string, string>, page: string | null, texte: string, n = 4): string[] {
  const choisis: string[] = [];
  const dePage = page ? parPage[page] : undefined;
  if (dePage && articles.some((a) => a.id === dePage)) choisis.push(dePage);
  const cherches = mots(texte);
  const notes = articles.filter((a) => !choisis.includes(a.id))
    .map((a) => ({ id: a.id, n: [...mots(`${a.titre} ${a.sous}`)].filter((m) => cherches.has(m)).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  for (const x of notes) { if (choisis.length >= n) break; choisis.push(x.id); }
  return choisis;
}
const motsDuClient = (d: Demande) => [d.ligne.sujet, ...d.messages.filter((m) => m.cote === 'client').map((m) => m.texte)].join(' ');
export const suggererPour = (d: Demande) => {
  const a = lireAide(d.ligne.entreprise.cabinet);
  return suggestions(a.articles, a.parPage, d.page, motsDuClient(d));
};
// Et nos réponses à nous, trois au plus : un mot de leur titre, ou deux de leur texte, dans ce que la personne a écrit. Un seul mot courant perdu dans le
// texte d'une réponse n'en fait pas la bonne.
export function reponsesPour(d: Demande, reponses: readonly { id: string; titre: string; texte: string }[]): string[] {
  const dits = mots(motsDuClient(d)), communs = (t: string) => [...mots(t)].filter((m) => dits.has(m)).length;
  return reponses.map((r) => ({ id: r.id, titre: communs(r.titre), texte: communs(r.texte) })).filter((x) => x.titre > 0 || x.texte > 1)
    .sort((a, b) => (2 * b.titre + b.texte) - (2 * a.titre + a.texte)).slice(0, 3).map((x) => x.id);
}
