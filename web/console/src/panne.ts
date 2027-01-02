// « Incidents et alertes », en une page (docs/console.md § 1.390.489 ; ecrans/IncidentsEtAlertes.tsx) : quel sujet prend la page, la fiche qui va avec une
// alerte, le fil de ce qu'on a fait et appris, où en est chaque brique en un mot, et ce qui s'est passé avant. Pur : rien ne se dessine ici, et
// tests/console/panne.test.ts le relit.
import { dire, maj, phrase } from './langue.ts';
import { duree, entier, pourCent } from './nombres.ts';
import { heureDe, jourDe, jourMois, jourProche, joursEntre, jusqua, quandCourt } from './temps.ts';
import type { NomIcone } from './types.ts';

const K = 'console.ecran.service';
const P = `${K}.pn`;
const A = `${K}.al`;
const I = `${K}.in`;

// ── Ce que le serveur rend ─────────────────────────────────────────────────────────────────────────────────────────────
// Un incident (serveur/console/incidents.ts). Un point qui coche ou rouvre un temps de la fiche, ou qui en change, le dit en données (0330).
export type Gravite = 'mineur' | 'majeur' | 'critique';
export type Point = { le: string; par: string; texte: string; public: boolean; gravite: Gravite | null; fiche: string | null; temps: number | null; fait: boolean | null };
export type Suite = { id: string; titre: string; responsable: string; due: string; faiteLe: string | null; repoussee: number };
export type TempsFait = { par: string; le: string } | null;
export type Incident = {
  id: string; ref: string; titre: string; gravite: Gravite; fiche: string | null; ouvertLe: string; ouvertPar: string;
  public: string | null; publicLe: string | null; fin: string | null; points: Point[]; suites: Suite[];
  // 0126 : les demandes de clients liées par le support, comptées (jamais nommées).
  demandes: { n: number; ouvertes: number };
  temps: TempsFait[];
};
export type Passe = {
  id: string; ref: string; titre: string; gravite: Gravite; ouvertLe: string; minutes: number; effet: string; cause: string; change: string;
  suites: { faites: number; total: number }; points: Point[]; fiche: string | null; closPar: string | null;
  demandes: { n: number; ouvertes: number };
};
// Une alerte (serveur/console/alertes.ts).
export type IdBrique = 'programme' | 'requetes' | 'mises-a-jour' | 'sauvegarde' | 'a-la-minute' | 'hors-machine' | 'restauration' | 'disques' | 'certificat' | 'chaines';
export type Prise = { par: string; le: string; motif: string; moi: boolean };
export type Sourdine = { id: string; fin: string; par: string; motif: string };
export type Evenement =
  | { le: string; sorte: 'ouverte'; grave: boolean; attente: number }
  | { le: string; sorte: 'message'; quoi: 'nouveau' | 'rappel' | 'aggravee' | 'regle'; grave: boolean; courriel: boolean | null; sms: boolean | null; fois: number; jusqua: string }
  | { le: string; sorte: 'prise'; par: string; motif: string }
  | { le: string; sorte: 'sourdine'; par: string; motif: string; fin: string }
  | { le: string; sorte: 'sourdine_levee'; par: string }
  | { le: string; sorte: 'reglee' };
export type AlerteEnCours = {
  id: string; cle: string; regle: string | null; brique: IdBrique | null; titre: string; grave: boolean; debut: string; etapes: { texte: string; code?: string }[];
  prise: Prise | null; sourdine: Sourdine | null; prochainRappel: string | null; chronologie: Evenement[];
};
export type AlertePassee = {
  id: string; cle: string; regle: string | null; brique: IdBrique | null; titre: string; grave: boolean; debut: string; fin: string | null;
  minutes: number; reglee: 'en_cours' | 'prise' | 'seule'; prise: Prise | null;
};

// ── Le sujet qui prend la page ─────────────────────────────────────────────────────────────────────────────────────────
// Les incidents d'abord (des clients le sentent), puis les alertes, dans l'ordre du serveur : les plus graves, les plus anciennes. Celui que l'adresse
// demande s'il est encore là ; « alerte » demande la première alerte (les adresses d'avant, les bandeaux des autres pages) ; sinon le premier.
export type Sujet = { sorte: 'incident'; id: string; i: Incident } | { sorte: 'alerte'; id: string; a: AlerteEnCours };
export const sujets = (incidents: readonly Incident[], alertes: readonly AlerteEnCours[]): Sujet[] => [
  ...incidents.map((i): Sujet => ({ sorte: 'incident', id: i.id, i })), ...alertes.map((a): Sujet => ({ sorte: 'alerte', id: a.id, a }))];
export function sujetChoisi(tous: readonly Sujet[], demande: string | null): Sujet | null {
  return (demande === 'alerte' ? tous.find((s) => s.sorte === 'alerte') : demande ? tous.find((s) => s.id === demande) : undefined) ?? tous[0] ?? null;
}

// La fiche réflexe qui va avec une règle de la veille : ce qu'on ferait si des clients le sentaient. Une règle sans fiche n'en propose pas.
const FICHE_DE_LA_REGLE: Readonly<Record<string, string>> = {
  service: 'service', relances: 'service', base: 'service', pannes: 'service', sauvegarde: 'sauvegarde', archivage: 'sauvegarde', 'copie-de-base': 'sauvegarde', 'hors-machine': 'sauvegarde',
  restauration: 'sauvegarde', chaine: 'empreinte', files: 'partenaire', connexions: 'acces',
};
export const ficheDeLaRegle = (regle: string | null) => (regle ? FICHE_DE_LA_REGLE[regle] ?? null : null);

// Le prochain temps de la fiche : le premier qui n'est pas fait.
export const prochainTemps = (temps: readonly TempsFait[]) => temps.findIndex((t) => t === null);

// ── Le fil : ce qu'on a fait et appris ─────────────────────────────────────────────────────────────────────────────────
// Une ligne par fait, la plus récente en tête : qui (un nom, en gras), ce qu'il a fait (une phrase du catalogue), ses mots tels quels, et un détail.
export type Canal = { texte: string; etat: 'ok' | 'ko' | 'non' };
export type LigneFil = {
  cle: string; le: string; icone: NomIcone; ton: 'calme' | 'bon' | 'attend' | 'mal'; futur?: true;
  qui: string | null; dit: string; mots?: string; sous?: string; canaux?: Canal[];
};
// Un instant dans une liste du jour : « 03:42 » aujourd'hui, « hier 22:10 », « 12/10 08:01 » plus loin.
export function moment(instant: string, aujourdhui: string): string {
  const j = jourDe(instant);
  if (j === aujourdhui) return heureDe(instant);
  return `${joursEntre(j, aujourdhui) === 1 ? dire('console.ecran.temps.hier') : jourMois(j)} ${heureDe(instant)}`;
}
export function canauxDe(courriel: boolean | null, sms: boolean | null): Canal[] {
  const c: Canal[] = [];
  if (courriel !== null) c.push({ texte: dire(`${A}.canal.courriel_${courriel ? 'vrai' : 'faux'}`), etat: courriel ? 'ok' : 'ko' });
  if (sms !== null) c.push({ texte: dire(`${A}.canal.sms_${sms ? 'vrai' : 'faux'}`), etat: sms ? 'ok' : 'ko' });
  return c.length ? c : [{ texte: dire(`${A}.canal.aucun`), etat: 'non' }];
}

function lignesDeLAlerte(a: AlerteEnCours, aujourdhui: string): LigneFil[] {
  return a.chronologie.map((e, k): LigneFil => {
    const cle = `${a.id}-${k}`, le = e.le;
    switch (e.sorte) {
      case 'ouverte': return { cle, le, icone: 'alerte', ton: e.grave ? 'mal' : 'attend', qui: null, dit: dire(`${A}.ev.ouverte`), ...(e.attente > 1 ? { sous: phrase(`${A}.ev.ouverte_detail`, { n: e.attente }) } : {}) };
      case 'message': {
        const remis = e.courriel === true || e.sms === true;
        return {
          cle, le, icone: 'cloche', ton: !remis ? 'calme' : e.quoi === 'regle' ? 'bon' : e.grave ? 'mal' : 'attend', qui: null, dit: dire(`${A}.ev.${e.quoi}`), canaux: canauxDe(e.courriel, e.sms),
          ...(remis ? {} : { sous: e.fois > 1 ? phrase(`${A}.ev.pas_partie_fois`, { n: e.fois, heure: moment(e.jusqua, aujourdhui) }) : phrase(`${A}.ev.pas_partie`) }),
        };
      }
      case 'prise': return { cle, le, icone: 'personne', ton: 'bon', qui: e.par, dit: dire(`${P}.fil.prise`), mots: e.motif };
      case 'sourdine': return { cle, le, icone: 'sourdine', ton: 'calme', qui: e.par, dit: dire(`${P}.fil.sourdine`, { jusqua: jusqua(e.fin, aujourdhui) }), mots: e.motif };
      case 'sourdine_levee': return { cle, le, icone: 'cloche', ton: 'calme', qui: e.par, dit: dire(`${P}.fil.sourdine_levee`) };
      default: return { cle, le, icone: 'ok', ton: 'bon', qui: null, dit: dire(`${A}.ev.reglee`) };
    }
  });
}
// Par où part le prochain rappel : seulement ce qui est réglé et prêt. Le SMS est pour une alerte grave. Rien de réglé se dit ; ce que la veille n'a pas
// encore écrit ne s'invente pas.
export type Moyens = { courriel: { pret: boolean } | null; sms: { pret: boolean } | null } | null;
export function parOu(grave: boolean, m: Moyens): 'inconnu' | 'deux' | 'courriel' | 'sms' | 'aucun' {
  if (!m) return 'inconnu';
  const courriel = m.courriel?.pret === true, sms = grave && m.sms?.pret === true;
  return courriel && sms ? 'deux' : courriel ? 'courriel' : sms ? 'sms' : 'aucun';
}
// Le fil d'une alerte : sa chronologie (serveur/console/alertes.ts, `chronologie`) et ce qui vient — le prochain rappel, ou la fin de la sourdine.
export function filDeLAlerte(a: AlerteEnCours, o: { aujourdhui: string; rappelH: number; moyens: Moyens }): LigneFil[] {
  const l = lignesDeLAlerte(a, o.aujourdhui);
  if (a.sourdine) l.push({ cle: `${a.id}-fin`, le: a.sourdine.fin, icone: 'cloche', ton: 'calme', futur: true, qui: null, dit: dire(`${A}.ev.fin_sourdine`), sous: phrase(`${A}.ev.fin_sourdine_detail`) });
  else if (a.prochainRappel) l.push({ cle: `${a.id}-rappel`, le: a.prochainRappel, icone: 'cloche', ton: 'calme', futur: true, qui: null, dit: dire(`${A}.ev.prochain`), sous: phrase(`${P}.rappel.${parOu(a.grave, o.moyens)}`, { h: o.rappelH }) });
  return l.reverse();
}

// Le fil d'un incident : son ouverture, ses points, et ce que la veille a dit du même sujet (une alerte dont la règle a la même fiche, depuis deux heures
// avant l'ouverture) — qui a été prévenu se lit alors au même endroit que ce qu'on a fait.
const AVANT_MS = 2 * 3_600_000;
export function filDeLIncident(i: Incident, alertes: readonly AlerteEnCours[], aujourdhui: string): LigneFil[] {
  const lignes: LigneFil[] = [{ cle: 'ouverture', le: i.ouvertLe, icone: 'alerte', ton: 'mal', qui: i.ouvertPar, dit: dire(i.publicLe === i.ouvertLe ? `${P}.fil.ouvert_public` : `${P}.fil.ouvert`) }];
  i.points.forEach((p, k) => {
    const cle = `p${k}`, le = p.le, qui = p.par, monte = p.gravite ? { sous: phrase(`${P}.fil.monte`, { g: dire(`${I}.gravite.${p.gravite}`) }) } : {};
    if (p.temps !== null) lignes.push({ cle, le, icone: p.fait ? 'ok' : 'retour', ton: p.fait ? 'bon' : 'calme', qui, dit: dire(`${P}.fil.temps_${p.fait ? 'fait' : 'rouvert'}`, { temps: maj(dire(`${P}.temps.${p.temps}`)) }) });
    else if (p.fiche) lignes.push({ cle, le, icone: 'note', ton: 'calme', qui, dit: dire(`${P}.fil.fiche`, { fiche: dire(`${I}.fiche.${p.fiche}.nom`) }) });
    else if (p.public) lignes.push({ cle, le, icone: 'annonce', ton: 'attend', qui, dit: dire(`${P}.fil.public`), mots: p.texte, ...monte });
    else lignes.push({ cle, le, icone: 'note', ton: 'calme', qui, dit: dire(`${P}.fil.note`), mots: p.texte, ...monte });
  });
  const depuis = Date.parse(i.ouvertLe) - AVANT_MS;
  const memes = i.fiche ? alertes.filter((a) => ficheDeLaRegle(a.regle) === i.fiche) : [];
  for (const a of memes) lignes.push(...lignesDeLAlerte(a, aujourdhui).filter((x) => Date.parse(x.le) >= depuis));
  // Dans l'ordre du temps, puis retourné : deux faits du même instant gardent l'ordre où ils se sont faits.
  return lignes.map((x, k) => ({ x, k })).sort((a, b) => Date.parse(b.x.le) - Date.parse(a.x.le) || b.k - a.k).map(({ x }) => x);
}

// Les jours du fil : aucun titre quand tout s'est passé aujourd'hui.
export type JourDuFil = { cle: string; nom: string | null; donnee: boolean; lignes: LigneFil[] };
export function joursDuFil(lignes: readonly LigneFil[], aujourdhui: string): JourDuFil[] {
  const jours: JourDuFil[] = [];
  for (const x of lignes) {
    const j = jourDe(x.le), dernier = jours[jours.length - 1];
    if (dernier?.cle === j) { dernier.lignes.push(x); continue; }
    const n = joursEntre(j, aujourdhui);
    jours.push({ cle: j, nom: maj(jourProche(j, aujourdhui)), donnee: n < -1 || n > 1, lignes: [x] });
  }
  return jours.length === 1 && jours[0]?.cle === aujourdhui ? [{ ...jours[0], nom: null }] : jours;
}

// ── Tout le service, une brique par ligne ──────────────────────────────────────────────────────────────────────────────
// Où en est chacune, en deux mots : ce que la veille a relevé, jamais un « bon » sans mesure. Une brique en alerte dit son alerte, sur sa propre ligne.
type Jugee = { etat: string };
export type FaitsDuService = {
  dernier: { version: string | null; certificat: string | null; archiveLe: string | null; regles: { pannes?: Jugee & { part: number | null }; temps?: Jugee & { p95: number | null } } | null } | null;
  nuit: { sauvegarde: { le: string; ok: boolean } | null; horsMachine: { le: string; ok: boolean } | null } | null;
  exercice: { jour: string; restauration: { ok: boolean } } | null;
  machine: { disques: { point: string; pourcent: number }[] } | null;
  jour: { mesurees: number; bas: number } | null;
};
export function enBref(id: IdBrique, f: FaitsDuService, aujourdhui: string): string | null {
  const r = f.dernier?.regles, juge = (x: Jugee | undefined) => x?.etat === 'calme' || x?.etat === 'alerte';
  switch (id) {
    case 'programme': return f.jour?.mesurees ? dire(`${P}.bref.repond`) : null;
    case 'requetes': return juge(r?.temps) && typeof r?.temps?.p95 === 'number' ? dire(`${P}.bref.requetes`, { duree: duree(r.temps.p95) })
      : juge(r?.pannes) && typeof r?.pannes?.part === 'number' ? dire(`${P}.bref.pannes`, { part: pourCent(r.pannes.part, 1) }) : r?.pannes || r?.temps ? dire(`${P}.bref.peu`) : null;
    case 'sauvegarde': return f.nuit?.sauvegarde ? quandCourt(f.nuit.sauvegarde.le, aujourdhui) : null;
    case 'a-la-minute': return f.dernier?.archiveLe ? quandCourt(f.dernier.archiveLe, aujourdhui) : null;
    case 'hors-machine': return f.nuit?.horsMachine ? quandCourt(f.nuit.horsMachine.le, aujourdhui) : f.nuit?.sauvegarde ? dire('console.ecran.service.sg.n.hors.pas_reglee') : null;
    case 'restauration': return f.exercice ? jourProche(f.exercice.jour, aujourdhui) : null;
    case 'disques': { const x = f.machine?.disques ?? []; return x.length ? dire(`${P}.bref.disques`, { part: pourCent(Math.max(...x.map((d) => d.pourcent)) / 100, 0) }) : null; }
    case 'certificat': { const n = f.dernier?.certificat ? joursEntre(aujourdhui, f.dernier.certificat) : null; return n === null || Number.isNaN(n) ? null : dire(`${P}.bref.certificat`, { n: entier(n) }); }
    default: return null;
  }
}

// ── Ce qui s'est passé ─────────────────────────────────────────────────────────────────────────────────────────────────
// Les incidents clos et les alertes finies dans une seule liste, la plus récente en tête : ce qui dure encore se lit dans « En ce moment ». Une règle de la
// veille choisie ne garde que ses alertes.
export const finies = (alertes: readonly AlertePassee[]) => alertes.filter((h) => h.reglee !== 'en_cours');
export type LignePassee = { sorte: 'incident'; cle: string; le: string; grave: boolean; p: Passe } | { sorte: 'alerte'; cle: string; le: string; grave: boolean; h: AlertePassee };
export const FILTRES_PASSES = ['tout', 'incidents', 'alertes', 'graves', 'seules'] as const;
export type FiltrePasses = (typeof FILTRES_PASSES)[number];
export function passees(incidents: readonly Passe[], alertes: readonly AlertePassee[], regle: string | null): LignePassee[] {
  const i: LignePassee[] = regle ? [] : incidents.map((p) => ({ sorte: 'incident', cle: p.id, le: p.ouvertLe, grave: p.gravite !== 'mineur', p }));
  const a: LignePassee[] = finies(alertes).filter((h) => !regle || h.regle === regle).map((h) => ({ sorte: 'alerte', cle: h.id, le: h.debut, grave: h.grave, h }));
  return [...i, ...a].sort((x, y) => Date.parse(y.le) - Date.parse(x.le));
}
export const garde = (f: FiltrePasses, l: LignePassee) => (f === 'tout' ? true : f === 'incidents' ? l.sorte === 'incident' : f === 'alertes' ? l.sorte === 'alerte'
  : f === 'graves' ? l.grave : l.sorte === 'alerte' && l.h.reglee === 'seule');
