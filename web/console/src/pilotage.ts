// « Pilotage du site » en mots (docs/pilotage-console.md ; docs/console.md § 1.390.527 ; ecrans/Pilotage.tsx) : ce que les clients peuvent faire en ce moment, les
// limites et les délais, d'où la console s'ouvre, et ce qui a été fait d'ici. Pur : rien ne se dessine ici, et tests/console/pilotage-en-mots-1390-527.test.ts le relit.
// L'écran lit quatre réponses du serveur ; une phrase qui les réunit (l'état, l'histoire) ne se dit que quand les quatre sont lues.
import { cite, dire, enPhrase, maj, phrase, selon, titre } from './langue.ts';
import { entier, minutes } from './nombres.ts';
import { heureDe, jourDe, jourEcrit, jourProche, joursEntre, jusqua, quand } from './temps.ts';

const P = 'console.ecran.pilotage';
const ditOuiRien = (x: string | null | false | undefined): x is string => Boolean(x);

// ── Ce que le serveur rend (serveur/lecture-seule.ts, version-minimale.ts, reglages-distants.ts, adresses-console.ts) ─────────────────────────
type Lu = { titulaire: boolean; nomTitulaire: string | null };
export type UneLecture = { id: number; message: string | null; motif: string; debut: string; fin: string; poseeLe: string; par: string | null; leveeLe: string | null; levePar: string | null };
export type Lectures = Lu & { maintenant: string; lignes: UneLecture[] };
export type UnMinimum = { id: number; version: string | null; message: string | null; motif: string; le: string; par: string | null };
export type Minimale = Lu & { enLigne: string | null; lignes: UnMinimum[] };
export type Reglage = { cle: string; famille: 'limites' | 'delais'; defaut: number; min: number; max: number; unite: string };
export type Change = { valeur: number; motif: string; le: string; par: string | null };
export type GesteReglage = { id: number; le: string; geste: string; motif: string; avant: { cle: string; valeur: number | null } | null; apres: { cle: string; valeur: number | null } | null; par: string | null };
export type Distants = Lu & { changes: Record<string, Change>; historique: GesteReglage[]; reglages: Reglage[] };
export type Adresse = { id: number; plage: string; nom: string; motif: string; le: string; par: string | null; contientIci: boolean };
export type GesteAdresse = { id: string; le: string; geste: string; motif: string; par: string | null; avant: { plage?: string; nom?: string; adresses?: { plage: string; nom: string }[] } | null; apres: { plage?: string; nom?: string } | null };
export type Entrees = Lu & { ici: string; iciPermise: boolean; adresses: Adresse[]; historique: GesteAdresse[] };
export type Pilotage = { lectures: Lectures; minimale: Minimale; distants: Distants; entrees: Entrees };

// ── La lecture seule ──────────────────────────────────────────────────────────────────────────────────────────
// L'état d'une ligne à l'heure du serveur : en cours, prévue, levée, annulée ou finie.
export function etatLecture(l: UneLecture, a: number): 'en_cours' | 'prevue' | 'levee' | 'annulee' | 'finie' {
  const debut = Date.parse(l.debut), fin = Date.parse(l.fin);
  if (l.leveeLe) return Date.parse(l.leveeLe) < debut ? 'annulee' : 'levee';
  if (fin <= a) return 'finie';
  return debut <= a ? 'en_cours' : 'prevue';
}
const aLHeure = (d: Lectures) => Date.parse(d.maintenant);
export const lectureEnCours = (d: Lectures) => d.lignes.find((l) => etatLecture(l, aLHeure(d)) === 'en_cours') ?? null;
export const lecturesPrevues = (d: Lectures) => d.lignes.filter((l) => etatLecture(l, aLHeure(d)) === 'prevue').sort((a, b) => Date.parse(a.debut) - Date.parse(b.debut));
// « demain à 22:00, jusqu'à 23:00 », « mardi à 22:00, jusqu'au 6 janv. à 02:00 », « le 24 janv. à 22:00… » au-delà d'une semaine : la fin se dit depuis le jour du début.
export function laPeriode(debut: string, fin: string, aujourdhui: string): string {
  const j = jourDe(debut), n = joursEntre(aujourdhui, j);
  return dire(`${P}.pg.periode`, { jour: n >= -1 && n < 7 ? jourProche(j, aujourdhui) : dire('console.ecran.temps.le', { jour: jourEcrit(j, aujourdhui) }), heure: heureDe(debut), jusqua: jusqua(fin, j) });
}

// La phrase que les clients liront, avant le geste qui la pose : celle du serveur, mot pour mot (serveur/lecture-seule.ts, un essai les compare), avec l'heure comme leur
// application l'écrit (« 14 h 30 ») et le jour en chiffres.
const pourLesClients = (iso: string, depuis: string) => {
  const [h, m] = heureDe(iso).split(':'), j = jourDe(iso);
  return { jour: j === jourDe(depuis) ? null : j.split('-').reverse().join('/'), heure: `${Number(h)} h ${m ?? '00'}` };
};
export function apercuEnCours(fin: string, maintenant: string): string {
  const { jour, heure } = pourLesClients(fin, maintenant);
  return jour ? phrase(`${P}.ls.g.apercu_texte_jour`, { jour, heure }) : phrase(`${P}.ls.g.apercu_texte`, { heure });
}
export function apercuPrevue(debut: string, fin: string, maintenant: string): string {
  const d = pourLesClients(debut, maintenant), f = pourLesClients(fin, debut);
  const cle = `${P}.ls.g.apercu_texte_prevue${d.jour ? '' : '_aujourdhui'}${f.jour ? '_nuit' : ''}`;
  return phrase(cle, { jour: d.jour ?? '', jour_fin: f.jour ?? '', debut: d.heure, fin: f.heure });
}

// ── La version minimale ───────────────────────────────────────────────────────────────────────────────────────
// Le numéro le plus récent des deux (« 1.388.77 » avant « 1.388.76 »).
const avant = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
};
export const leMinimum = (d: Minimale) => (d.lignes[0]?.version ? { ...d.lignes[0], version: d.lignes[0].version } : null);
// La version en ligne, quand l'imposer changerait quelque chose : ni sans numéro (un serveur d'essai), ni quand elle l'est déjà.
export function aImposer(d: Minimale): string | null {
  const m = leMinimum(d);
  return d.enLigne && (!m || avant(m.version, d.enLigne)) ? d.enLigne : null;
}

// ── Les limites et les délais ─────────────────────────────────────────────────────────────────────────────────
// Par sujet, et dans l'ordre où ils jouent : d'abord ce qui passe d'un coup, puis le rythme qui suit. Chaque réglage du serveur a sa place ici : un essai y veille.
const SUJETS: readonly { cle: string; reglages: readonly string[] }[] = [
  { cle: 'entree', reglages: ['entree.rafale', 'entree.par_seconde'] },
  { cle: 'api', reglages: ['api.rafale', 'api.par_minute'] },
  { cle: 'connexion', reglages: ['connexion.lien_minutes', 'connexion.code_minutes'] },
];
// « 60 appels », « 1 appel par seconde », « 30 minutes » : la valeur avec son unité, accordée.
export const avecUnite = (r: Pick<Reglage, 'unite'>, n: number) => dire(`${P}.rd.unite.${r.unite}_${n > 1 ? 'n' : '1'}`, { n: entier(n) });
export type LeReglage = { r: Reglage; nom: string; valeur: string; actuel: number; change: { origine: string; faits: string[] } | null };
export type Sujet = { cle: string; nom: string; dit: string; reglages: LeReglage[] };
export function lesSujets(d: Distants, aujourdhui: string): Sujet[] {
  const un = (r: Reglage, nom: string): LeReglage => {
    const c = d.changes[r.cle], actuel = c ? Number(c.valeur) : r.defaut;
    return { r, nom, actuel, valeur: avecUnite(r, actuel), change: c ? { origine: dire(`${P}.pg.l.origine`, { valeur: avecUnite(r, r.defaut) }), faits: parQui(c.par, c.le, c.motif, aujourdhui) } : null };
  };
  return SUJETS.map((s) => ({
    cle: s.cle, nom: titre(`${P}.pg.l.${s.cle}`), dit: phrase(`${P}.pg.l.${s.cle}_dit`),
    reglages: s.reglages.flatMap((cle) => { const r = d.reglages.find((x) => x.cle === cle); return r ? [un(r, titre(`${P}.pg.l.r.${cle}`))] : []; }),
  }));
}

// Qui, quand, et pourquoi : « Par Skander Essai, hier, 14:02 », puis son motif entre guillemets.
export const parQui = (par: string | null, le: string, motif: string, aujourdhui: string) => [titre(`${P}.pg.par`, { par: par ?? '—', quand: quand(le, aujourdhui) }), cite(motif)];

// ── L'état en une phrase ───────────────────────────────────────────────────────────────────────────────────────
// La question de la page : les clients peuvent-ils travailler ? Puis ce qui n'est plus comme à l'origine : une limite montée un soir s'oublie.
export function etatDuPilotage(d: Pilotage): { ton: 'bon' | 'attend'; dit: string; suite: string } {
  const auj = jourDe(d.lectures.maintenant), ici = lectureEnCours(d.lectures), prevue = lecturesPrevues(d.lectures)[0], m = leMinimum(d.minimale);
  const change = [
    m ? dire(`${P}.pg.et.minimum`, { version: m.version }) : null,
    Object.keys(d.distants.changes).length ? selon(Object.keys(d.distants.changes).length, `${P}.pg.et.reglages`) : null,
    d.entrees.adresses.length ? selon(d.entrees.adresses.length, `${P}.pg.et.adresses`) : null,
  ].filter(ditOuiRien);
  const aussi = change.length ? enPhrase(maj(change.join(', '))) : null;
  if (ici) return { ton: 'attend', dit: titre(`${P}.pg.et.lecture`, { jusqua: jusqua(ici.fin, auj) }), suite: [phrase(`${P}.pg.et.lecture_dit`), aussi].filter(ditOuiRien).join(' ') };
  if (prevue) return { ton: 'attend', dit: titre(`${P}.pg.et.prevue`, { periode: laPeriode(prevue.debut, prevue.fin, auj) }), suite: [phrase(`${P}.pg.et.prevue_dit`), aussi].filter(ditOuiRien).join(' ') };
  return { ton: 'bon', dit: titre(`${P}.pg.et.ouvert`), suite: aussi ?? phrase(`${P}.pg.et.origine`) };
}

// ── Ce qui a été fait d'ici ───────────────────────────────────────────────────────────────────────────────────
// Les quatre histoires en une, la plus récente d'abord. Ce qui est encore en vigueur se lit plus haut, à sa place, avec qui et pourquoi : il n'est pas redit ici.
export type Fait = { cle: string; le: string; quand: string; nom: string; suite: string | null; par: string; motif: string; message: string | null };
export function lesFaits(d: Pilotage): Fait[] {
  const auj = jourDe(d.lectures.maintenant), a = aLHeure(d.lectures), m = leMinimum(d.minimale), l: Fait[] = [];
  const poser = (x: Omit<Fait, 'quand' | 'par' | 'message'> & { par: string | null; message?: string | null }) => l.push({ ...x, quand: maj(quand(x.le, auj)), par: x.par ?? '—', message: x.message ?? null });
  const duree = (x: UneLecture) => minutes(Math.max(0, Date.parse(x.leveeLe ?? x.fin) - Date.parse(x.debut)) / 60_000);
  for (const x of d.lectures.lignes) {
    const e = etatLecture(x, a);
    // Une lecture seule se date du moment où elle a commencé ; annulée, elle n'a pas commencé : du moment où elle l'a été.
    if (e === 'annulee') poser({ cle: `ls${x.id}`, le: x.leveeLe ?? x.poseeLe, par: x.levePar, motif: x.motif, message: x.message, nom: titre(`${P}.pg.h.annulee`), suite: phrase(`${P}.pg.h.annulee_dit`, { periode: laPeriode(x.debut, x.fin, auj) }) });
    else if (e === 'levee' || e === 'finie') poser({ cle: `ls${x.id}`, le: x.debut, par: x.par, motif: x.motif, message: x.message, nom: titre(`${P}.pg.h.lecture`, { duree: duree(x) }), suite: e === 'levee' ? phrase(`${P}.pg.h.levee`, { par: x.levePar ?? '—' }) : null });
  }
  for (const x of d.minimale.lignes) {
    if (m && x.id === m.id) continue;
    poser({ cle: `vm${x.id}`, le: x.le, par: x.par, motif: x.motif, message: x.message, nom: x.version ? titre(`${P}.vm.h.imposee`, { version: x.version }) : titre(`${P}.vm.h.retiree`), suite: null });
  }
  // Le dernier geste sur un réglage changé, l'ajout d'une adresse encore dans la liste : c'est ce qui est en vigueur.
  const enVigueur = new Set(Object.keys(d.distants.changes)), permises = new Set(d.entrees.adresses.map((x) => x.plage));
  for (const x of [...d.distants.historique].sort((y, z) => Date.parse(z.le) - Date.parse(y.le))) {
    const cle = x.apres?.cle ?? x.avant?.cle ?? '', r = d.distants.reglages.find((y) => y.cle === cle), de = x.avant?.valeur ?? r?.defaut ?? null, vers = x.apres?.valeur ?? r?.defaut ?? null;
    if (enVigueur.delete(cle)) continue;
    poser({ cle: `rd${x.id}`, le: x.le, par: x.par, motif: x.motif, nom: r ? titre(`${P}.rd.r.${cle}`) : cle || '—',
      suite: r && de !== null && vers !== null ? phrase(x.geste === 'reglages.distant_origine' ? `${P}.rd.h.origine` : `${P}.rd.h.change`, { avant: avecUnite(r, Number(de)), apres: avecUnite(r, Number(vers)) }) : null });
  }
  for (const x of [...d.entrees.historique].sort((y, z) => Date.parse(z.le) - Date.parse(y.le))) {
    const s = x.geste === 'console.adresse_ajoutee' ? 'ajoutee' : x.geste === 'console.adresse_retiree' ? 'retiree' : 'ouvertes', vu = x.apres ?? x.avant;
    if (s === 'ajoutee' && permises.delete(vu?.plage ?? '')) continue;
    poser({ cle: `ad${x.id}`, le: x.le, par: x.par ?? titre(`${P}.ad.h.serveur`), motif: x.motif, nom: titre(`${P}.pg.h.adresse_${s}`, { nom: vu?.nom ?? vu?.plage ?? '—' }),
      suite: s === 'ouvertes' ? (x.avant?.adresses ?? []).map((y) => y.plage).join(', ') || null : vu?.nom ? vu.plage ?? null : null });
  }
  return l.sort((x, y) => Date.parse(y.le) - Date.parse(x.le));
}
