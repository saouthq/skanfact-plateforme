// « Sécurité » en mots (docs/console.md C26, C53, C66, C67 et § 1.390.525 ; ecrans/Securite.tsx) : ce qui demande quelqu'un, qui entre et qui se fait refuser,
// la preuve que rien n'a changé, l'équipe, et ce qui garde la porte. Pur : rien ne se dessine ici, et tests/console/securite-en-mots-1390-525.test.ts le relit.
import { dire, maj, phrase, selon, titre } from './langue.ts';
import { entier } from './nombres.ts';
import { dans, heureDe, jourCourt, joursEntre, jusqua, quand } from './temps.ts';

const S = 'console.ecran.service.se';

// ── Ce que le serveur rend (GET /console/service/securite ; serveur/console/securite.ts) ──────────────────────────────────
export type Heure = { heure: string; reussies: number; codesFaux: number };
export type ARegarder = {
  sorte: 'code' | 'attente'; id: string; le: string; erreurs: number; qui: string | null; adresse: string | null; role: string | null;
  resolu: boolean | null; console: boolean; jusquAu: string | null; connu: boolean | null; appareil: { type: string; nouveau: boolean } | null;
};
export type Membre = { id: string; nom: string; role: string; methode: 'sms' | 'application' | null; appareils: { nom: string; type: string }[];
  sessions: number; derniere: string | null; secours: number; codesFaux: number };
export type Regle = { nom: string; valeurs: Record<string, number>; compte: number | null };
export type Nommee = { id: string; nom: string; numero: string | null };
export type Vue = { adresse: string; echecs: number; freins: number; derniere: string | null; bloquee: { id: string; jusquAu: string } | null };
export type Bloquee = { id: string; adresse: string; le: string; jusquAu: string; motif: string; par: string };
export type Adresses = { vues: Vue[]; bloquees: Bloquee[]; finies: { adresse: string; le: string; fin: string; levee: boolean }[] };
export type Demande = {
  id: string; demandeeLe: string; par: string; toutes: boolean; entreprise: Nommee | null; total: number | null; faites: number; pieces: number;
  cassees: number; commencee: boolean; nouvelleLe: string | null; finieLe: string | null; arretee: boolean;
};
export type Cassee = { sorte: string; quoi: 'liens' | 'contenu'; rang: number | null; motif: string | null; le: string | null; entreprise: Nommee | null };
export type Chaines = {
  etat: 'casse' | 'arretee' | 'jamais' | 'bonne'; pasMs: number; parLot: number; contenusParLot: number;
  dernier: { le: string; chaines: number; maillons: number; cassees: number; dureeMs: number } | null;
  total: number; maillons: number; jamais: number; plusAncien: string | null; nCassees: number; cassees: Cassee[];
  jours: { jour: string; etat: 'bon' | 'casse' | 'rien' }[];
  contenu: { dernier: { le: string; chaines: number; pieces: number; cassees: number; dureeMs: number } | null; jamais: number; plusAncien: string | null;
    nCassees: number; nonRelues: number; enAttente: number };
  demande: Demande | null; incident: { id: string; ref: string } | null;
};
export type EtatSecret = 'a_jour' | 'bientot' | 'en_retard' | 'sans_echeance';
export type Secret = {
  id: string; nom: string; role: string; ou: string; renouveleLe: string; expireLe: string | null; rotationJours: number | null;
  noteLe: string; notePar: string | null; echeance: string | null; jours: number | null; etat: EtatSecret;
};
export type Securite = {
  maintenant: string; aujourdhui: string; role: 'direction' | 'technique'; heures: Heure[]; motsDePasseFaux: number; freines: number; aRegarder: ARegarder[];
  equipe: Membre[]; regles: Regle[]; cles: { id: string; retiree: boolean }[] | null; certificat: { expire: string; jours: number | null } | null;
  chaines?: Chaines; adresses?: Adresses; dureesBlocage?: number[]; secrets?: Secret[]; secretBientot?: number;
};
export type Ton = 'bon' | 'attend' | 'mal' | 'calme';
const ditOuiRien = (x: string | null | false | undefined): x is string => Boolean(x);

// ── Les secrets et leur échéance ──────────────────────────────────────────────────────────────────────────
// « à renouveler dans 12 jours », « à renouveler depuis 3 jours », « expiré depuis 3 jours » : l'expiration arrête quelque chose, le rythme n'est que notre règle.
export const estExpire = (s: Secret, aujourdhui: string) => s.expireLe !== null && s.expireLe < aujourdhui;
export function lEcheance(s: Secret, aujourdhui: string): { ton: Ton; dit: string } {
  if (s.echeance === null || s.jours === null) return { ton: 'calme', dit: dire(`${S}.sc.ech.aucune`) };
  const cle = estExpire(s, aujourdhui) ? 'expire' : 'renouveler', n = Math.abs(s.jours);
  if (s.jours < 0) return { ton: cle === 'expire' ? 'mal' : 'attend', dit: selon(n, `${S}.sc.ech.${cle}_depuis`) };
  if (s.etat === 'a_jour') return { ton: 'bon', dit: selon(n, `${S}.sc.ech.a_jour`) };
  return { ton: 'attend', dit: selon(n, `${S}.sc.ech.renouveler_dans`) };
}
// Une ligne du registre : son échéance, d'où elle vient (il expire tel jour, ou notre règle le rappelle), et son dernier renouvellement.
export function unSecret(s: Secret, aujourdhui: string): { ton: Ton; dit: string; pourquoi: string; renouvele: string } {
  const e = lEcheance(s, aujourdhui);
  const pourquoi = s.expireLe !== null && s.expireLe === s.echeance ? dire(`${S}.sc.expire`, { le: jourCourt(s.expireLe) }) : s.rotationJours ? dire(`${S}.sc.rythme`, { n: s.rotationJours }) : '';
  return { ton: e.ton, dit: maj(e.dit), pourquoi: maj(pourquoi), renouvele: titre(`${S}.sc.renouvele_le`, { le: jourCourt(s.renouveleLe) }) };
}

// ── À regarder ─────────────────────────────────────────────────────────────────────────────────────
// Ce qui attend quelqu'un, et rien d'autre : un compte freiné par des mots de passe faux est une règle qui a fait son travail, il se lit plus bas. Le plus grave
// d'abord. `personne` : à qui, ou à quoi, un nom venu des données ; `nom` : ce qui se passe.
export type Geste = { sorte: 'incident'; fiche: 'empreinte' | 'service'; ouvert: { id: string; ref: string } | null } | { sorte: 'equipe' } | { sorte: 'compte'; q: string } | { sorte: 'travaux' } | { sorte: 'alerte' } | { sorte: 'secret'; s: Secret };
export type SorteDeRegard = 'chaine' | 'code' | 'certificat' | 'relecture' | 'secret' | 'entree';
export type Regard = { cle: string; sorte: SorteDeRegard; ton: 'mal' | 'attend'; etat: string | null; personne: string | null; nom: string; dit: string; faits: string[]; donnees: string[]; geste: Geste | null };
export const nomDe = (r: Pick<ARegarder, 'qui' | 'adresse'>) => r.qui ?? r.adresse ?? '—';
const etatDe = (ton: 'mal' | 'attend') => (ton === 'mal' ? titre(`${S}.r.urgent`) : null);
const roleDe = (r: ARegarder) => (r.role ? `${titre(`console.ecran.role.${r.role}`)}${r.console ? `, ${dire(`${S}.r.console`)}` : ''}` : null);
const appareilDe = (r: ARegarder) => (r.appareil ? maj(`${dire(`${S}.r.appareil.${r.appareil.type}`)}${r.appareil.nouveau ? `, ${dire(`${S}.r.jamais_vu`)}` : ''}`) : null);
function unCode(r: ARegarder, d: Securite): Regard {
  const ton = r.resolu ? 'attend' : 'mal';
  return {
    cle: `code:${r.id}`, sorte: r.resolu ? 'entree' : 'code', ton, etat: etatDe(ton), personne: nomDe(r), nom: dire(r.resolu ? `${S}.a.code_entre` : `${S}.a.code`, { n: entier(r.erreurs) }),
    dit: phrase(r.resolu ? `${S}.r.code_resolu` : d.role === 'direction' || r.role ? `${S}.r.code_pas_resolu` : `${S}.r.code_technique`), faits: [roleDe(r), maj(quand(r.le, d.aujourdhui)), appareilDe(r)].filter(ditOuiRien), donnees: [],
    // L'équipe et les comptes ne s'ouvrent qu'à la direction ; la technique, elle, prévient quelqu'un.
    geste: d.role !== 'direction' ? null : r.role ? { sorte: 'equipe' } : r.adresse ? { sorte: 'compte', q: r.adresse } : null,
  };
}
// Les seuils de la veille (exploitation/veille.ts) : la page et l'alerte disent la même chose le même jour. Un essai les confronte.
export const CERTIFICAT_JOURS = { bientot: 30, grave: 7 };
export function lesRegards(d: Securite): Regard[] {
  const c = d.chaines, l: Regard[] = [];
  if (c && c.nCassees > 0) {
    l.push({ cle: 'chaine', sorte: 'chaine', ton: 'mal', etat: etatDe('mal'), personne: null, nom: maj(selon(c.nCassees, `${S}.a.chaine`)),
      dit: phrase(c.incident ? `${S}.ch.i.suivre_dit` : `${S}.ch.i.ouvrir_dit`, { ref: c.incident?.ref ?? '' }), faits: c.cassees[0]?.le ? [titre(`${S}.ch.c.vue_le`, { quand: quand(c.cassees[0].le, d.aujourdhui) })] : [], donnees: [], geste: { sorte: 'incident', fiche: 'empreinte', ouvert: c.incident } });
  }
  const codes = d.aRegarder.filter((r) => r.sorte === 'code');
  l.push(...codes.filter((r) => !r.resolu).map((r) => unCode(r, d)));
  const reste = d.certificat?.jours ?? null;
  if (d.certificat && reste !== null && reste < CERTIFICAT_JOURS.bientot) {
    const ton = reste < CERTIFICAT_JOURS.grave ? 'mal' : 'attend';
    l.push({ cle: 'certificat', sorte: 'certificat', ton, etat: etatDe(ton), personne: null, nom: titre(reste < 0 ? `${S}.a.certificat_expire` : `${S}.a.certificat`, { quand: dans(d.certificat.expire, d.aujourdhui) }),
      dit: phrase(`${S}.a.certificat_dit`), faits: [], donnees: [], geste: ton === 'mal' ? { sorte: 'incident', fiche: 'service', ouvert: null } : { sorte: 'alerte' } });
  }
  if (c?.etat === 'arretee') {
    l.push({ cle: 'relecture', sorte: 'relecture', ton: 'attend', etat: etatDe('attend'), personne: null, nom: titre(`${S}.a.relecture`), dit: phrase(`${S}.a.relecture_dit`),
      faits: c.dernier ? [titre(`${S}.a.relecture_derniere`, { quand: quand(c.dernier.le, d.aujourdhui) })] : [], donnees: [], geste: { sorte: 'travaux' } });
  }
  for (const s of d.secrets ?? []) {
    if (s.etat !== 'en_retard' && s.etat !== 'bientot') continue;
    const e = lEcheance(s, d.aujourdhui), ton = e.ton === 'mal' ? 'mal' : 'attend';
    l.push({ cle: `secret:${s.id}`, sorte: 'secret', ton, etat: etatDe(ton), personne: s.nom, nom: e.dit, dit: '', faits: [], donnees: [s.role, s.ou], geste: { sorte: 'secret', s } });
  }
  // Une connexion aboutie après des codes faux ne se confirme que pour l'équipe : un accès à la console vaut tous les dossiers.
  l.push(...codes.filter((r) => r.resolu && r.role).map((r) => unCode(r, d)));
  return [...l.filter((x) => x.ton === 'mal'), ...l.filter((x) => x.ton === 'attend')];
}

// ── L'état en une phrase ───────────────────────────────────────────────────────────────────────────────────
const SORTES: readonly SorteDeRegard[] = ['chaine', 'code', 'certificat', 'relecture', 'secret', 'entree'];
export function etatDeSecurite(d: Securite): { ton: Ton; dit: string; suite: string } {
  const l = lesRegards(d), c = d.chaines;
  if (l.length) {
    const de = SORTES.map((s) => { const n = s === 'chaine' ? (l.some((x) => x.sorte === s) ? c?.nCassees ?? 1 : 0) : l.filter((x) => x.sorte === s).length; return n ? selon(n, `${S}.et.${s}`) : null; }).filter(ditOuiRien);
    return { ton: l.some((x) => x.ton === 'mal') ? 'mal' : 'attend', dit: maj(selon(l.length, `${S}.et.regards`)), suite: `${maj(de.join(', '))}.` };
  }
  // « Rien à regarder » n'est vert que si les empreintes ont été relues : sans cela, on ne sait pas.
  if (!c?.dernier) return { ton: 'calme', dit: titre(`${S}.et.rien`), suite: phrase(`${S}.et.pas_relu`) };
  const n = d.heures.reduce((s, h) => s + h.reussies, 0);
  return { ton: 'bon', dit: titre(`${S}.et.rien`), suite: phrase(`${S}.et.rien_sous`, { connexions: selon(n, `${S}.et.connexions`, { n: entier(n) }), quand: quand(c.dernier.le, d.aujourdhui) }) };
}

// ── Qui entre, et qui se fait refuser ───────────────────────────────────────────────────────────────────────
export function lesConnexions(d: Pick<Securite, 'heures' | 'motsDePasseFaux'>): { reussies: string; codes: string; sansReussie: boolean; sansCodeFaux: boolean; mots: string; toutes: string } {
  const r = d.heures.reduce((s, h) => s + h.reussies, 0), c = d.heures.reduce((s, h) => s + h.codesFaux, 0);
  const reussies = maj(selon(r, `${S}.p.reussies`, { n: entier(r) })), codes = maj(selon(c, `${S}.p.codes`, { n: entier(c) })), mots = `${maj(selon(d.motsDePasseFaux, `${S}.p.mots`, { n: entier(d.motsDePasseFaux) }))}.`;
  return { reussies, codes, sansReussie: r === 0, sansCodeFaux: c === 0, mots, toutes: `${reussies}. ${codes}. ${mots}` };
}
// Une ligne par adresse ou par compte : ce qui est fermé, une adresse qui frappe fort (freinée, ou refusée vingt fois), les comptes qui attendent, puis le reste. Une
// attaque met cent comptes en attente : l'adresse d'où elle vient, la seule qu'on puisse fermer, passe devant eux. Une adresse bloquée ne se répète pas plus bas.
const FRAPPE_FORT = 20;
export type Passage = { cle: string; nom: string; sous: string | null; code: boolean; ton: Ton | null; dit: string; faits: string[]; motif: string | null;
  geste: { sorte: 'debloquer'; b: Bloquee } | { sorte: 'lever'; r: ARegarder } | { sorte: 'bloquer'; adresse: string } | null };
export function lesPassages(d: Securite): Passage[] {
  const a = d.adresses, heure = (iso: string | null) => (iso ? jusqua(iso, d.aujourdhui) : '—');
  const bloquees = (a?.bloquees ?? []).map((b): Passage => ({ cle: `bloquee:${b.id}`, nom: b.adresse, sous: null, code: true, ton: 'mal', dit: maj(dire(`${S}.ad.bloquee`, { jusqua: heure(b.jusquAu) })),
    faits: [maj(dire(`${S}.ad.par`, { par: b.par, quand: quand(b.le, d.aujourdhui) }))], motif: b.motif, geste: { sorte: 'debloquer', b } }));
  const comptes = d.aRegarder.flatMap((r): (Passage & { attend: boolean })[] => {
    const base = { nom: nomDe(r), sous: r.qui && r.adresse && r.qui !== r.adresse ? r.adresse : null, code: false, motif: null };
    if (r.sorte === 'code') {
      return r.resolu && !r.role ? [{ ...base, cle: `entree:${r.id}`, ton: null, attend: false, dit: maj(dire(`${S}.a.code_entre`, { n: entier(r.erreurs) })), faits: [maj(quand(r.le, d.aujourdhui)), appareilDe(r)].filter(ditOuiRien), geste: null }] : [];
    }
    // Une attente finie n'a plus rien à lever ; un compte qui n'existe pas non plus.
    const attend = r.jusquAu !== null && r.jusquAu > d.maintenant, cle = attend ? 'attente' : 'attente_finie';
    return [{ ...base, cle: `attente:${r.id}`, attend, ton: attend ? 'attend' : null, dit: maj(dire(r.connu === false ? `${S}.p.inconnu` : `${S}.p.${cle}`, { n: entier(r.erreurs), heure: r.jusquAu ? heureDe(r.jusquAu) : '—' })),
      faits: [roleDe(r), maj(quand(r.le, d.aujourdhui))].filter(ditOuiRien), geste: attend && r.connu !== false ? { sorte: 'lever', r } : null }];
  });
  const fort = (v: Vue) => v.freins > 0 || v.echecs >= FRAPPE_FORT, ouvertes = (a?.vues ?? []).filter((v) => !v.bloquee && !(a?.bloquees ?? []).some((b) => b.adresse === v.adresse));
  const uneAdresse = (v: Vue): Passage => ({ cle: `adresse:${v.adresse}`, nom: v.adresse, sous: null, code: true, ton: null,
    dit: maj([v.echecs ? selon(v.echecs, `${S}.p.echecs`, { n: entier(v.echecs) }) : null, v.freins ? selon(v.freins, `${S}.p.freins`, { n: entier(v.freins) }) : null].filter(ditOuiRien).join(', ')),
    faits: v.derniere ? [titre(`${S}.p.derniere`, { quand: quand(v.derniere, d.aujourdhui) })] : [], motif: null, geste: { sorte: 'bloquer', adresse: v.adresse } });
  return [...bloquees, ...ouvertes.filter(fort).map(uneAdresse), ...comptes.filter((x) => x.attend), ...comptes.filter((x) => !x.attend), ...ouvertes.filter((v) => !fort(v)).map(uneAdresse)];
}

// ── La preuve que rien n'a changé ─────────────────────────────────────────────────────────────────────────
const TON_CHAINES: Record<Chaines['etat'], Ton> = { bonne: 'bon', arretee: 'attend', casse: 'mal', jamais: 'calme' };
export function laPreuve(c: Chaines | undefined, aujourdhui: string): { ton: Ton; etat: string; dit: string } {
  if (!c) return { ton: 'calme', etat: titre(`${S}.ch.etat_jamais`), dit: '' };
  const etat = c.etat === 'casse' ? maj(selon(c.nCassees, `${S}.ch.etat_casse`)) : titre(`${S}.ch.etat_${c.etat}`);
  const tout = `${phrase(`${S}.ch.tout`)} ${maj(phrase(`${S}.ch.combien`, { chaines: selon(c.total, `${S}.ch.chaines`, { n: entier(c.total) }), maillons: selon(c.maillons, `${S}.ch.maillons`, { n: entier(c.maillons) }) }))}`;
  if (!c.dernier) return { ton: TON_CHAINES[c.etat], etat, dit: `${tout} ${phrase(`${S}.ch.rythme_avant`, { lot: entier(c.parLot) })}` };
  const pieces = c.contenu.dernier ? selon(c.contenu.dernier.pieces, `${S}.ch.pieces`, { n: entier(c.contenu.dernier.pieces) }) : null, chaines = selon(c.dernier.chaines, `${S}.ch.chaines`, { n: entier(c.dernier.chaines) });
  return { ton: TON_CHAINES[c.etat], etat, dit: [
    tout, phrase(pieces ? `${S}.ch.derniere` : `${S}.ch.derniere_liens`, { quand: quand(c.dernier.le, aujourdhui), chaines, pieces: pieces ?? '' }),
    c.jamais ? `${maj(selon(c.jamais, `${S}.ch.p.contenu_jamais_n`))}.` : null, c.contenu.enAttente ? `${maj(selon(c.contenu.enAttente, `${S}.ch.p.contenu_attente`))}.` : null,
    c.contenu.nonRelues ? `${maj(selon(c.contenu.nonRelues, `${S}.ch.p.contenu_inconnu`))}.` : null,
  ].filter(ditOuiRien).join(' ') };
}
// Où une chaîne casse : ses liens disent leur phrase (la base l'écrit) ; son contenu, un code que l'écran dit en mots.
const MOTIFS_CONTENU = new Set(['modifiee', 'disparue']), SORTES_CHAINE = new Set(['serie', 'livres', 'caisse']);
export const nomNumero = (e: Nommee) => (e.numero ? `${e.numero} · ${e.nom}` : e.nom);
export function uneCassee(x: Cassee, aujourdhui: string): { sorte: string; ou: string; vue: string | null } {
  const motif = x.quoi === 'contenu' && x.motif && MOTIFS_CONTENU.has(x.motif) ? dire(`${S}.ch.c.motif.${x.motif}`) : x.motif ?? titre(`${S}.ch.c.quoi_${x.quoi}`);
  return { sorte: titre(SORTES_CHAINE.has(x.sorte) ? `${S}.ch.sorte.${x.sorte}` : `${S}.ch.sorte.autre`), ou: x.rang === null ? maj(motif) : maj(dire(`${S}.ch.c.au_rang`, { rang: entier(x.rang), motif })),
    vue: x.le ? maj(dire(`${S}.ch.c.vue_le`, { quand: quand(x.le, aujourdhui) })) : null };
}

// ── L'équipe, le certificat, les clés ─────────────────────────────────────────────────────────────────────────
// Deux codes de secours ou moins : le jour où le téléphone se perd, il n'en restera plus.
const SECOURS_PEU = 2;
export function unMembre(m: Membre, aujourdhui: string) {
  return {
    code: m.methode ? titre(`${S}.e.methode.${m.methode}`) : phrase(`${S}.e.sans_code`), sansCode: m.methode === null, fautes: m.codesFaux ? maj(selon(m.codesFaux, `${S}.e.codes_faux`)) : null,
    sessions: maj(selon(m.sessions, `${S}.e.sessions`)), appareils: maj(selon(m.appareils.length, `${S}.e.appareils`)), noms: [...new Set(m.appareils.map((a) => a.nom))].join(', '),
    derniere: m.derniere ? maj(quand(m.derniere, aujourdhui)) : titre(`${S}.e.jamais`), secours: maj(selon(m.secours, `${S}.e.secours`)), peuDeSecours: m.secours <= SECOURS_PEU,
  };
}
export function leCertificat(d: Pick<Securite, 'certificat' | 'aujourdhui'>): { ton: Ton; etat: string; dit: string } {
  const c = d.certificat;
  if (!c || c.jours === null) return { ton: 'calme', etat: titre(`${S}.k.pas_lu`), dit: phrase(`${S}.k.certificat_rien`) };
  const n = joursEntre(d.aujourdhui, c.expire), ton: Ton = n < CERTIFICAT_JOURS.grave ? 'mal' : n < CERTIFICAT_JOURS.bientot ? 'attend' : 'bon';
  return { ton, etat: titre(ton === 'bon' ? `${S}.k.certificat_bon` : ton === 'mal' ? `${S}.r.urgent` : `${S}.a.titre`), dit: phrase(n < 0 ? `${S}.k.certificat_fini` : `${S}.k.certificat_sous`, { jour: jourCourt(c.expire), reste: selon(Math.max(0, n), `${S}.k.reste`) }) };
}
