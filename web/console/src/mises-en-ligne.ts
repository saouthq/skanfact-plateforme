// « Toutes les versions » en mots (docs/console.md C27, C64 et § 1.390.526 ; ecrans/Versions.tsx) : ce qui demande quelqu'un, chaque mise en ligne et ce qu'elle a
// changé, la prochaine, les consignes, l'entretien et le serveur. Pur : rien ne se dessine ici, et tests/console/mises-en-ligne-1390-526.test.ts le relit. Un seul mot
// pour une chose : une version se « met en ligne » ; et c'est SkanFact qui le fait, pas « le suiveur » (le programme du serveur, que personne ici n'a à connaître).
import { dire, enPhrase, maj, phrase, selon, titre } from './langue.ts';
import { duree, entier, minutes, pourCent } from './nombres.ts';
import { aQuelleHeure, depuisQuand, jourDe, jourEcrit, jusqua, quand } from './temps.ts';
import { nomDeVersion } from './version.ts';
import { sante, type Pire, type PointDePannes } from './versions-modules.ts';

const V = 'console.ecran.service.ve';

// ── Ce que le serveur rend (GET /console/service/versions ; serveur/console/versions.ts et impact.ts) ────────────────────────────
export type Verdict = 'vert' | 'rouge' | 'en_cours';
export type Ligne = {
  version: string; le: string; dureeS: number | null; ok: boolean; etape: string | null; retour: boolean; migrations: number[];
  sansReponse: number | null; statut: 'en_service' | 'remplacee' | 'echouee'; remplaceePar: string | null; source: 'suiveur' | 'veille';
};
export type Consigne = {
  id: string; sorte: 'gel' | 'retenue' | 'retour'; version: string | null; quitte: string | null; jusquAu: string | null; motif: string; par: string; le: string;
  enVigueur: boolean; faiteLe: string | null; faiteOk: boolean | null; faiteRaison: string | null; leveeLe: string | null; leveePar: string | null; leveeMotif: string | null;
};
export type Incident = { id: string; annee: number; numero: number; titre: string; gravite: 'mineur' | 'majeur' | 'critique'; ouvertLe: string };
export type Effet = {
  version: string; debut: string; fin: string; jours: number; requetes: number; pannes: number; part: number | null; p95: number | null;
  incidents: Incident[]; demandes: number | null; clients: number | null; pire: Pire[];
};
export type EtatDeLaProchaine = 'retenue' | 'gelee' | 'bloquee' | 'echouee' | 'rouge' | 'attend_verification' | 'attend_preuves' | 'prete';
export type Prochaine = { version: string; titre: string; le: string; verification: Verdict | null; preuves: Verdict | null; etat: EtatDeLaProchaine; nombre: number };
export type Tache = { numero: string; nom: string; titre: string | null; etat: 'passee' | 'echouee' | 'reprise' | 'pas_encore'; reprisePar: string | null; le: string | null; sortie: string | null };
export type Suiveur = {
  version: string | null; installeeLe: string | null; regardeLe: string | null; derniere: string | null; verification: 'aucune' | 'github' | 'toutes' | null;
  echec: { version: string; etape: string; message: string; le: string } | null; consignesLues: string | null; consignesIllisibles: string | null; plan: string | null;
};
export type Versions = {
  maintenant: string; aujourdhui: string; role: 'direction' | 'technique'; suiveur: Suiveur | null; titres: Record<string, string>; numeros: Record<string, string>; dansLeDepot: string[];
  historique: Ligne[]; avant: { version: string; le: string; possible: boolean } | null; prochaine: Prochaine | null; consignes: Consigne[];
  migrations: { numero: number; nom: string; le: string }[]; effets: Effet[]; taches: Tache[]; courbe: { pas: number; points: PointDePannes[] };
  machine: { systeme: string | null; node: string; postgres: string | null; correctifs: string | null; redemarrage: { depuis: string; paquets: number | null } | null };
};
export type Geste = { sorte: 'geler' } | { sorte: 'retenir' | 'revenir'; version: string } | { sorte: 'lever'; consigne: Consigne };
export type Ton = 'bon' | 'attend' | 'mal' | 'calme';
const ditOuiRien = (x: string | null | false | undefined): x is string => Boolean(x);
const nomDe = (v: string, d: Pick<Versions, 'numeros'>) => nomDeVersion(v, d.numeros);

// ── Les consignes en vigueur ─────────────────────────────────────────────────────────────────────────────────
export const gelEnCours = (d: Pick<Versions, 'consignes'>) => d.consignes.find((c) => c.enVigueur && c.sorte === 'gel') ?? null;
// Les versions retenues (une retenue, ou la version quittée par un retour qui tient) : elles ne se proposent pas.
export const retenuesDe = (d: Pick<Versions, 'consignes'>) => new Set(d.consignes.filter((c) => c.enVigueur && c.sorte !== 'gel').map((c) => (c.sorte === 'retour' ? c.quitte : c.version)));
export const retourOuvert = (d: Pick<Versions, 'consignes'>) => d.consignes.find((c) => c.enVigueur && c.sorte === 'retour' && !c.faiteLe) ?? null;
const finDuGel = (c: Consigne, aujourdhui: string) => (c.jusquAu ? jusqua(c.jusquAu, aujourdhui) : '');
// Une version à laquelle on peut revenir : réussie, encore dans le dépôt, ni en ligne ni retenue, et sans un autre retour en cours.
export const peutRevenir = (v: string, d: Versions) => d.dansLeDepot.includes(v) && v !== d.suiveur?.version && !retourOuvert(d) && !retenuesDe(d).has(v);
// Combien de fois la base a changé depuis l'arrivée d'une version : elle ne recule pas, et c'est ce qui rend un retour lointain risqué.
export function changementsDepuis(v: string, d: Pick<Versions, 'historique'>): number {
  const i = d.historique.findIndex((l) => l.ok && l.version === v);
  return i < 0 ? 0 : new Set(d.historique.slice(0, i).flatMap((l) => l.migrations)).size;
}

// ── À regarder ─────────────────────────────────────────────────────────────────────────────────────
// Ce qui attend quelqu'un, et rien d'autre : un gel ou un retour posé par l'équipe est une décision, pas un souci ; une tâche ratée puis reprise par une autre n'est
// plus à régler (la veille fait de même). Le silence se juge au seuil de la veille (exploitation/veille.ts) : la page et l'alerte disent la même chose le même
// jour. Un essai les confronte.
export const SILENCE_MIN = 30;
export function silenceDe(d: Pick<Versions, 'suiveur' | 'maintenant'>): number | null {
  const m = d.suiveur?.regardeLe ? (Date.parse(d.maintenant) - Date.parse(d.suiveur.regardeLe)) / 60_000 : null;
  return m !== null && m > SILENCE_MIN ? m : null;
}
export type SorteDeRegard = 'silence' | 'echec' | 'consignes' | 'pire' | 'tache' | 'redemarrage';
export type Regard = { cle: string; sorte: SorteDeRegard; ton: 'mal' | 'attend'; nom: string; dit: string; faits: string[]; message: string | null; geste: { sorte: 'alerte' } | { sorte: 'maintenance' } | { sorte: 'revenir'; version: string } | null };
// Ce qui est pire, avec les deux chiffres quand on les a : « plus de pannes (1,52 % contre 0,11 %) ».
export function enPire(e: Effet, avant: Effet | null): string {
  return e.pire.map((x) => {
    const mot = dire(`${V}.e.pire.${x}`);
    if (x === 'pannes' && e.part !== null && avant && avant.part !== null) return dire(`${V}.e.contre`, { quoi: mot, ici: pourCent(e.part), avant: pourCent(avant.part) });
    if (x === 'lenteur' && e.p95 !== null && avant && avant.p95 !== null) return dire(`${V}.e.contre`, { quoi: mot, ici: duree(e.p95), avant: duree(avant.p95) });
    return mot;
  }).join(', ');
}
export function lesRegards(d: Versions): Regard[] {
  const s = d.suiveur, l: Regard[] = [], silence = silenceDe(d), enLigne = s?.version ? nomDe(s.version, d) : '—', ici = d.effets[0];
  if (silence !== null) {
    l.push({ cle: 'silence', sorte: 'silence', ton: 'attend', nom: titre(`${V}.a.silence`), dit: phrase(`${V}.a.silence_dit`, { silence: minutes(silence) }), faits: [], message: null, geste: { sorte: 'alerte' } });
  }
  if (s?.echec) {
    l.push({ cle: 'echec', sorte: 'echec', ton: 'attend', nom: titre(`${V}.a.echec`, { version: nomDe(s.echec.version, d) }), dit: phrase(`${V}.a.echec_dit`, { etape: s.echec.etape, enLigne }),
      faits: [maj(quand(s.echec.le, d.aujourdhui))], message: s.echec.message || null, geste: { sorte: 'alerte' } });
  }
  if (s?.consignesIllisibles) {
    l.push({ cle: 'consignes', sorte: 'consignes', ton: 'attend', nom: titre(`${V}.a.consignes`), dit: phrase(`${V}.a.consignes_dit`), faits: [maj(quand(s.consignesIllisibles, d.aujourdhui))], message: null, geste: null });
  }
  if (ici && ici.version === s?.version && ici.pire.length) {
    const grave = ici.pire.includes('incidents') || ici.pire.includes('pannes'), v = d.avant;
    l.push({ cle: 'pire', sorte: 'pire', ton: grave ? 'mal' : 'attend', nom: titre(`${V}.a.pire`, { version: enLigne }), dit: enPhrase(maj(enPire(ici, d.effets[1] ?? null))), faits: [], message: null,
      geste: v && v.possible && peutRevenir(v.version, d) ? { sorte: 'revenir', version: v.version } : null });
  }
  for (const t of d.taches.filter((x) => x.etat === 'echouee')) {
    l.push({ cle: `tache:${t.nom}`, sorte: 'tache', ton: 'attend', nom: titre(`${V}.a.tache`, { numero: t.numero, titre: t.titre ?? t.nom }), dit: phrase(`${V}.a.tache_dit`), faits: t.le ? [maj(quand(t.le, d.aujourdhui))] : [], message: t.sortie, geste: null });
  }
  const r = d.machine.redemarrage;
  if (r) {
    l.push({ cle: 'redemarrage', sorte: 'redemarrage', ton: 'attend', nom: titre(`${V}.a.redemarrage`), dit: phrase(r.paquets ? `${V}.a.redemarrage_dit_n` : `${V}.a.redemarrage_dit`, { n: entier(r.paquets ?? 0) }),
      faits: [titre(`${V}.a.redemarrage_depuis`, { quand: quand(r.depuis, d.aujourdhui) })], message: null, geste: { sorte: 'maintenance' } });
  }
  return [...l.filter((x) => x.ton === 'mal'), ...l.filter((x) => x.ton === 'attend')];
}

// ── L'état en une phrase ───────────────────────────────────────────────────────────────────────────────────
const SORTES: readonly SorteDeRegard[] = ['silence', 'echec', 'consignes', 'pire', 'tache', 'redemarrage'];
// « La v1.390.516 se porte bien, en ligne depuis hier à 19:18. » Le jugement est celui de « Versions et modules » (sante, versions-modules.ts) : les deux pages
// disent la même chose.
function laVersionEnLigne(d: Versions): string {
  const s = d.suiveur;
  if (!s?.version) return phrase(`${V}.et.pas_de_version`);
  const version = nomDe(s.version, d), va = sante(d.effets, s.version).etat === 'bien' ? 'bien' : 'tot';
  return s.installeeLe ? phrase(`${V}.et.en_ligne_${va}`, { version, quand: depuisQuand(s.installeeLe, d.aujourdhui) }) : phrase(`${V}.et.en_ligne_avant`, { version });
}
export function etatDesVersions(d: Versions): { ton: Ton; dit: string; suite: string } {
  if (!d.suiveur) return { ton: 'calme', dit: titre('console.ecran.service.etat.nonmesure'), suite: phrase(`${V}.b.illisible`) };
  const l = lesRegards(d);
  if (l.length) {
    const de = SORTES.map((s) => { const n = l.filter((x) => x.sorte === s).length; return n ? selon(n, `${V}.et.${s}`) : null; }).filter(ditOuiRien);
    return { ton: l.some((x) => x.ton === 'mal') ? 'mal' : 'attend', dit: maj(selon(l.length, `${V}.et.regards`)), suite: enPhrase(maj(de.join(', '))) };
  }
  const retour = retourOuvert(d), gel = gelEnCours(d);
  if (retour?.version) return { ton: 'attend', dit: titre(`${V}.et.retour`, { version: nomDe(retour.version, d) }), suite: `${phrase(d.suiveur.consignesLues ? `${V}.et.retour_dit` : `${V}.et.retour_pas_lu`, { par: retour.par })} ${laVersionEnLigne(d)}` };
  if (gel) return { ton: 'attend', dit: titre(`${V}.et.gel`, { jusqua: finDuGel(gel, d.aujourdhui) }), suite: `${phrase(`${V}.et.gel_dit`, { par: gel.par })} ${laVersionEnLigne(d)}` };
  return { ton: 'bon', dit: titre(`${V}.et.rien`), suite: laVersionEnLigne(d) };
}

// ── Les mises en ligne, et ce que chacune a changé ───────────────────────────────────────────────────────────────────────
// Une ligne par mise en ligne : quand, combien de temps elle a tourné, et ce que les mesures en disent à côté de celle d'avant (les dix dernières ; plus loin, la base
// n'a plus leurs heures). Les deux listes du serveur (l'histoire, les effets) se rejoignent par l'instant où la version est arrivée. « Rien de pire qu'avant » ne se
// dit que de celle qui tourne : répété à chaque ligne, il cachait celles qui avaient mal été. Celle qui tourne et va moins bien a sa comparaison dans « À regarder ».
export type MiseEnLigne = {
  cle: string; version: string; nom: string; titre: string | null; enLigne: boolean; echouee: boolean; le: string; duree: string | null;
  ton: Ton; dit: string | null; mesures: string[]; incidents: { id: string; nom: string; titre: string; grave: boolean }[]; faits: string[]; revenir: boolean;
};
// `dits` : ce que la ligne a déjà dit avec son chiffre (« plus lente (400 ms contre 300 ms) ») ne se répète pas dessous.
function mesuresDe(e: Effet, dits: readonly Pire[]): string[] {
  return [
    selon(e.requetes, `${V}.e.requetes`, { n: entier(e.requetes) }),
    !e.requetes || dits.includes('pannes') ? null : e.pannes ? dire(`${V}.e.en_panne`, { part: pourCent(e.part ?? 0) }) : dire(`${V}.e.sans_panne`),
    e.p95 !== null && !dits.includes('lenteur') ? dire(`${V}.e.vitesse`, { temps: duree(e.p95) }) : null,
    // Cinq demandes d'un seul client ne disent pas ce que disent cinq clients.
    e.demandes ? `${selon(e.demandes, `${V}.e.demandes`)}${e.clients && e.clients < e.demandes ? `, ${selon(e.clients, `${V}.e.clients`)}` : ''}` : null,
  ].filter(ditOuiRien).map(maj);
}
export function lesMisesEnLigne(d: Versions): MiseEnLigne[] {
  const effetDe = (l: Ligne) => d.effets.findIndex((e) => e.version === l.version && Date.parse(e.debut) === Date.parse(l.le)), va = sante(d.effets, d.suiveur?.version ?? null).etat;
  let suivante: string | null = null;
  return d.historique.map((l, i) => {
    const fin = suivante ?? d.maintenant;
    if (l.ok) suivante = l.le;
    const k = l.ok ? effetDe(l) : -1, e = k >= 0 ? d.effets[k] : undefined, enLigne = l.statut === 'en_service', tourne = minutes(Math.max(0, (Date.parse(fin) - Date.parse(l.le)) / 60_000));
    const base = l.migrations.length ? phrase(`${V}.h.base`, { liste: l.migrations.map((n) => String(n).padStart(4, '0')).join(', ') }) : null;
    return {
      cle: `${l.version}:${l.le}:${i}`, version: l.version, nom: nomDe(l.version, d), titre: d.titres[l.version] ?? null, enLigne, echouee: !l.ok, le: maj(quand(l.le, d.aujourdhui)),
      duree: !l.ok ? null : dire(enLigne ? `${V}.h.depuis` : `${V}.h.pendant`, { duree: tourne }),
      ton: !l.ok ? 'mal' : !e ? 'calme' : e.pire.length ? (enLigne ? 'mal' : 'attend') : 'calme',
      dit: !l.ok ? titre(`${V}.h.echouee`) : !e ? null : e.pire.length ? (enLigne ? titre(`${V}.e.moins_bien`) : maj(enPire(e, d.effets[k + 1] ?? null))) : !enLigne ? null : titre(va === 'tot' ? `${V}.e.peu` : d.effets[k + 1] ? `${V}.e.comme_avant` : `${V}.e.rien_avant`),
      mesures: e ? mesuresDe(e, enLigne ? [] : e.pire) : [],
      incidents: (e?.incidents ?? []).map((x) => ({ id: x.id, nom: titre(`${V}.e.incident`, { ref: `${x.annee}-${String(x.numero).padStart(3, '0')}`, gravite: dire(`${V}.e.gravite.${x.gravite}`) }), titre: x.titre, grave: x.gravite !== 'mineur' })),
      faits: [
        !l.ok ? phrase(`${V}.h.echec`, { etape: l.etape ?? 'installation' }) : null, l.retour ? phrase(`${V}.h.retour`) : null, l.sansReponse ? enPhrase(maj(selon(l.sansReponse, `${V}.h.sans_reponse`))) : null, base,
        l.source === 'veille' ? phrase(`${V}.h.vue_veille`) : null,
      ].filter(ditOuiRien),
      revenir: l.ok && !enLigne && peutRevenir(l.version, d),
    };
  });
}
// « Les 40 dernières, aucune n'a échoué. »
export function lesQuelles(d: Versions): string {
  const n = d.historique.length, echouees = d.historique.filter((l) => !l.ok).length;
  return n ? phrase(`${V}.h.combien`, { n: selon(n, `${V}.h.n`, { n: entier(n) }), echouees: selon(echouees, `${V}.h.echouees`, { n: entier(echouees) }) }) : '';
}

// ── La prochaine ─────────────────────────────────────────────────────────────────────────────────────
// Ce qu'elle a passé, ce qu'elle attend, et ce qui va se passer. Un contrôle que ce serveur n'attend pas ne se dit pas.
// Quand rien n'attend : la dernière fois que SkanFact a cherché dit que c'est lu, pas supposé ; s'il ne cherche plus, rien ne dit que rien n'attend.
export function rienNAttend(d: Pick<Versions, 'suiveur' | 'aujourdhui' | 'maintenant'>): { dit: string; cherche: string | null } {
  const le = d.suiveur?.regardeLe ? aQuelleHeure(d.suiveur.regardeLe, d.aujourdhui) : null;
  if (le && silenceDe(d) !== null) return { dit: phrase(`${V}.p.vide_ancien`, { quand: le }), cherche: null };
  return { dit: phrase(`${V}.p.vide`), cherche: le ? phrase(`${V}.p.cherche`, { quand: le }) : null };
}
export type Etape = { cle: 'envoyee' | 'verification' | 'preuves' | 'suite'; ton: Ton; dit: string };
const TON_VERDICT: Record<Verdict, Ton> = { vert: 'bon', rouge: 'mal', en_cours: 'attend' };
const TON_SUITE: Record<EtatDeLaProchaine, Ton> = { prete: 'bon', rouge: 'mal', echouee: 'mal', retenue: 'attend', gelee: 'attend', bloquee: 'attend', attend_verification: 'calme', attend_preuves: 'calme' };
export function lesEtapes(p: Prochaine, exige: Suiveur['verification'], aujourdhui: string): Etape[] {
  const v = p.verification ?? 'en_cours', q = p.preuves ?? 'en_cours';
  return [
    { cle: 'envoyee', ton: 'bon', dit: titre(`${V}.p.envoyee`, { quand: quand(p.le, aujourdhui) }) },
    ...(exige === 'aucune' ? [] : [{ cle: 'verification' as const, ton: TON_VERDICT[v], dit: titre(`${V}.p.verification.${v}`) }]),
    ...(exige === 'aucune' || exige === 'github' ? [] : [{ cle: 'preuves' as const, ton: TON_VERDICT[q], dit: titre(`${V}.p.preuves.${q}`) }]),
    { cle: 'suite', ton: TON_SUITE[p.etat], dit: titre(`${V}.p.suite.${p.etat}`) },
  ];
}

// ── Les consignes ────────────────────────────────────────────────────────────────────────────────────
// Celles qui tiennent d'abord ; les autres ont fini, sont levées ou se sont faites.
export type LaConsigne = { c: Consigne; nom: string; ton: Ton; etat: string; faits: string[]; leve: boolean };
export function lesConsignes(d: Versions): LaConsigne[] {
  const une = (c: Consigne): LaConsigne => {
    const e = c.leveeLe ? 'levee' : c.sorte === 'retour' && c.faiteLe ? (c.faiteOk ? 'faite' : 'pas_faite') : c.enVigueur ? 'en_vigueur' : 'finie';
    return {
      c, nom: titre(`${V}.c.sorte.${c.sorte}`, { version: c.version ? nomDe(c.version, d) : '—', quitte: c.quitte ? nomDe(c.quitte, d) : '—', jusqua: finDuGel(c, d.aujourdhui) }),
      ton: e === 'pas_faite' ? 'mal' : e === 'en_vigueur' ? 'attend' : 'calme', etat: titre(`${V}.c.etat.${e}`),
      faits: [
        titre(`${V}.c.par`, { nom: c.par, quand: quand(c.le, d.aujourdhui) }), c.faiteLe ? titre(c.faiteOk ? `${V}.c.faite_le` : `${V}.c.raison.${c.faiteRaison ?? 'installation'}`, { quand: quand(c.faiteLe, d.aujourdhui) }) : null,
        c.leveeLe ? titre(`${V}.c.levee_par`, { nom: c.leveePar ?? '—', quand: quand(c.leveeLe, d.aujourdhui) }) : null,
      ].filter(ditOuiRien),
      leve: c.enVigueur,
    };
  };
  const l = d.consignes.map(une);
  return [...l.filter((x) => x.leve), ...l.filter((x) => !x.leve)];
}

// ── L'entretien du serveur, et la machine ─────────────────────────────────────────────────────────────────────────
// Combien de tâches ont été jouées, et comment : « 15 tâches : 13 réussies, 2 ratées puis reprises. » La plus récente d'abord.
export function lEntretien(d: Pick<Versions, 'taches'>): { dit: string; taches: Tache[] } {
  const compte = (e: Tache['etat']) => d.taches.filter((t) => t.etat === e).length, n = d.taches.length;
  const de = (['passee', 'reprise', 'echouee', 'pas_encore'] as const).map((e) => (compte(e) ? selon(compte(e), `${V}.t.n.${e}`) : null)).filter(ditOuiRien);
  return { dit: phrase(compte('passee') === n ? `${V}.t.toutes` : `${V}.t.combien`, { n: selon(n, `${V}.t.n.toutes`, { n: entier(n) }), de: de.join(', ') }), taches: [...d.taches].reverse() };
}
// Une tâche réussie n'a pas de marque : treize points verts cachaient les deux qui n'ont pas réussi.
export function uneTache(t: Tache, aujourdhui: string): { ton: Ton | null; dit: string } {
  const le = t.le ? jourEcrit(jourDe(t.le), aujourdhui) : '—';
  return { ton: t.etat === 'passee' ? null : t.etat === 'echouee' ? 'mal' : 'calme', dit: titre(`${V}.t.etat.${t.etat}`, { le, par: t.reprisePar ?? '—' }) };
}
export type Fait = { cle: string; nom: string; dit: string; donnee?: true; ton?: Ton };
export function leServeur(d: Versions): Fait[] {
  const m = d.machine, b = d.migrations[0];
  return [
    { cle: 'systeme', nom: titre(`${V}.m.systeme`), dit: m.systeme ?? '—', donnee: true },
    { cle: 'node', nom: titre(`${V}.m.node`), dit: m.node, donnee: true },
    { cle: 'postgres', nom: titre(`${V}.m.postgres`), dit: m.postgres ?? '—', donnee: true },
    { cle: 'base', nom: titre(`${V}.m.base`), dit: b ? titre(`${V}.m.base_le`, { numero: String(b.numero).padStart(4, '0'), quand: quand(b.le, d.aujourdhui) }) : phrase(`${V}.m.base_rien`) },
    { cle: 'correctifs', nom: titre(`${V}.m.correctifs`), dit: m.correctifs ? titre(`${V}.m.correctifs_le`, { quand: quand(m.correctifs, d.aujourdhui) }) : titre(`${V}.m.correctifs_pas_lu`) },
    { cle: 'redemarrage', nom: titre(`${V}.m.redemarrage`), dit: titre(m.redemarrage ? `${V}.m.redemarrage_demande` : `${V}.m.redemarrage_non`), ...(m.redemarrage ? { ton: 'attend' as const } : {}) },
  ];
}
