// Ce que les pages du service partagent (10 § 2.8 ; docs/console.md C12) : leur en-tête, « en direct » et sa pause, l'état d'une chose surveillée, un pas et
// un jour écrits comme on les dit, une tuile. La vue d'ensemble a son fichier depuis le 1.390.521 (VueDuService.tsx) ; ses mots et ses calculs sont dans
// ../service.ts. Chaque page se relit chaque minute tant que quelqu'un la regarde (la page visible, un geste dans les cinq dernières minutes) : laissée ouverte
// sans personne, elle ne tient pas la session de la console éveillée.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { dire, selon, titre } from '../langue.ts';
import { useIncidentsOuverts } from '../Cadre.tsx';
import { useConsole, useRelireQuandOnRegarde } from '../contexte.ts';
import { Bande, type Abscisse, type Case, type Ton } from '../graphes.tsx';
import { entier, minutes } from '../nombres.ts';
import type { IdBrique } from '../panne.ts';
import { depuisEnMots, enTitre, type EtatBrique } from '../service.ts';
import { heureDe, jourDe } from '../temps.ts';
import { Icone, maj, Puce, type NomIcone, type TonPuce } from '../ui.tsx';
import { OngletsDuMenu } from './OngletsDuMenu.tsx';

export { enTitre, faitDeRegle } from '../service.ts';
export type { Brique, EtatBrique, Faits, LuDesRequetes, Machine, Nuit, Resultat, Veille } from '../service.ts';

const K = 'console.ecran.service';
export type Periode = '1h' | '24h' | '7j' | '30j';
export const PERIODES: readonly Periode[] = ['1h', '24h', '7j', '30j'];
export const estPeriode = (x: unknown): x is Periode => typeof x === 'string' && (PERIODES as readonly string[]).includes(x);

export type JourDuService = { jour: string; etat: 'bon' | 'perturbe' | 'coupure' | 'nonmesure'; mesurees: number; bas: number; graves: string[] };
// Les alertes ouvertes, et combien sont graves : le compte de l'onglet « Alertes » ; et la plus urgente, que le bandeau
// de chaque vue nomme (serveur/console/service.ts).
export type AlertesEnCours = { n: number; graves: number; cles: string[]; premiere: { titre: string; grave: boolean; debut: string } | null };

// ── Le temps, à l'heure de Tunis ────────────────────────────────────────────────────────────────────────────────────
const PARTIES = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function parties(instant: string | number) {
  const p = Object.fromEntries(PARTIES.formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
  return { semaine: p.weekday ?? '', jour: p.day ?? '', mois: p.month ?? '', heure: p.hour ?? '', minute: p.minute ?? '' };
}
const hm = (x: ReturnType<typeof parties>) => `${x.heure}:${x.minute}`;
// Un pas d'une série : « lun. 12/10 · 09:20 → 09:30 » (une minute : « lun. 12/10 · 09:20 »).
export function titrePas(debut: string | number, pas: number): string {
  const a = parties(debut);
  const tete = `${a.semaine} ${a.jour}/${a.mois} · ${hm(a)}`;
  return pas <= 60_000 ? tete : `${tete} → ${hm(parties(Number(new Date(debut)) + pas))}`;
}
// Un jour de calendrier : « lun. 12/10 ».
export const titreJour = (jour: string) => { const a = parties(`${jour}T12:00:00+01:00`); return `${a.semaine} ${a.jour}/${a.mois}`; };

// Les heures ou les jours nommés sous un graphique : un repère clair par période, jamais un texte sur un autre ; chacun à sa
// place dans la période (de 0 à 1), sous une courbe comme sous des bâtons.
export function abscisses(debuts: readonly string[], periode: Periode): Abscisse[] {
  const res: Abscisse[] = [];
  let avant: ReturnType<typeof parties> | null = null;
  debuts.forEach((debut, i) => {
    const q = parties(debut);
    const nouveauJour = avant !== null && q.jour !== avant.jour;
    let texte: string | null = null;
    if (periode === '1h' && Number(q.minute) % 15 === 0) texte = hm(q);
    else if (periode === '24h' && q.minute === '00' && Number(q.heure) % 4 === 0) texte = hm(q);
    else if (periode === '7j' && nouveauJour) texte = `${q.semaine} ${Number(q.jour)}`;
    else if (periode === '30j' && nouveauJour) texte = `${q.jour}/${q.mois}`;
    if (texte) res.push({ x: (i + 0.5) / debuts.length, texte });
    avant = q;
  });
  // Trente jours : un jour sur sept, en partant du plus récent.
  return periode === '30j' ? res.filter((_, k) => (res.length - 1 - k) % 7 === 0) : res;
}

// ── Les états, leurs mots, leurs couleurs ──────────────────────────────────────────────────────────────────────────────────
const PUCE: Record<EtatBrique, TonPuce> = { bon: 'actif', attention: 'en_retard', grave: 'urgent', nonmesure: 'hors' };
const TON_JOUR: Record<JourDuService['etat'], Ton> = { bon: 'bon', perturbe: 'attention', coupure: 'grave', nonmesure: 'nonmesure' };
export const ICONE_BRIQUE: Record<IdBrique, NomIcone> = {
  programme: 'serveur', requetes: 'echange', 'mises-a-jour': 'version', sauvegarde: 'base', 'a-la-minute': 'journal', 'hors-machine': 'nuage',
  restauration: 'retour', disques: 'disque', certificat: 'cadenas', chaines: 'ok',
};
export function EtatPuce({ etat, texte }: { etat: EtatBrique; texte?: string }) {
  return <Puce ton={PUCE[etat]}>{texte ?? dire(`${K}.etat.${etat}`)}</Puce>;
}
// Un jour par case, et dans sa bulle ce qui s'y est passé : la vue d'ensemble et la page des alertes (IncidentsEtAlertes.tsx) montrent la même bande.
export const casesDesJours = (jours: readonly JourDuService[]): Case[] => jours.map((j) => ({
  ton: TON_JOUR[j.etat],
  contenu: {
    titre: `${titreJour(j.jour)} · ${dire(`${K}.jour.${j.etat}`)}`,
    lignes: j.etat === 'nonmesure' ? [{ texte: dire(`${K}.jour.nonmesure_detail`) }]
      : [
          ...j.graves.map((g) => ({ texte: g })),
          { texte: j.bas ? dire(`${K}.jour.bas_detail`, { bas: minutes(j.bas), n: entier(j.mesurees) }) : dire(`${K}.jour.bon_detail`, { n: entier(j.mesurees) }) },
        ],
  },
}));

// ── Une chose surveillée, sur une ligne qui s'ouvre ──────────────────────────────────────────────────────────────────────
// Son état (une forme, une couleur, et son mot pour qui ne les voit pas), son nom, ce qu'on en dit, et ses trente jours quand la veille les relève ; ouverte, ce
// qu'elle a de plus. La vue d'ensemble et les sauvegardes montrent la même ligne. « ailleurs » : ce que la console ne peut pas voir, ni vert ni rouge.
export type EtatDeLigne = EtatBrique | 'ailleurs';
const FORME: Record<EtatDeLigne, 'bon' | 'attend' | 'mal' | 'calme'> = { bon: 'bon', attention: 'attend', grave: 'mal', nonmesure: 'calme', ailleurs: 'calme' };
export function LigneSurveillee({ id, etat, nom, dit, donnee, jours, children }: {
  id: string; etat: EtatDeLigne; nom: string; dit: string; donnee?: boolean; jours?: readonly { jour: string; etat: EtatBrique; alertes: string[] }[] | undefined; children: ReactNode;
}) {
  const [ouverte, setOuverte] = useState(false);
  const plus = `vs-plus-${id}`;
  const cases: Case[] = (jours ?? []).map((j) => ({
    ton: j.etat,
    contenu: { titre: `${titreJour(j.jour)} · ${dire(`${K}.etat.${j.etat}`)}`, lignes: j.alertes.length ? j.alertes.map((a) => ({ texte: a })) : [{ texte: dire(`${K}.brique.jour_${j.etat === 'nonmesure' ? 'non' : 'bon'}`) }] },
  }));
  return (
    <li className="c-vs-brique" data-brique={id} data-etat={etat} data-ouverte={ouverte || undefined}>
      <button type="button" className="c-vs-brique-nom" aria-expanded={ouverte} {...(ouverte ? { 'aria-controls': plus } : {})} onClick={() => setOuverte(!ouverte)}>
        <span className={`c-pn-etat c-pn-etat-${FORME[etat]}`}>{nom}</span>{etat === 'ailleurs' ? null : <span className="c-cache"> : {dire(`${K}.etat.${etat}`)}</span>}<Icone nom="bas" taille={16} />
      </button>
      <span className="c-vs-brique-dit" {...(donnee ? { 'data-donnee': true } : {})}>{enTitre(dit)}</span>
      {jours ? <Bande petite cases={cases} etiquette={dire(`${K}.briques.bande`, { nom })} /> : null}
      {ouverte ? <div className="c-vs-brique-plus" id={plus}>{children}</div> : null}
    </li>
  );
}

// ── Se relire tant que quelqu'un regarde ────────────────────────────────────────────────────────────────────────────
// En pause (« Pause » de l'en-tête), l'écran garde sa dernière lecture.
export function useRelireTantQueRegarde(relire: () => void, periode?: number) {
  useRelireQuandOnRegarde(relire, { ...(periode ? { periode } : {}), attendre: () => pause.lire() });
}

// ── Une tuile : un nom, un état, un chiffre et ce qu'il veut dire ────────────────────────────────────────────────────────
export type PropsTuile = { titre: string; etat?: EtatBrique; valeur: string; unite?: string; mot?: boolean; donnee?: boolean; sous: string; trait?: ReactNode };
export function Tuile({ titre: t, etat, valeur, unite, mot, donnee, sous, trait }: PropsTuile) {
  return (
    <div className="c-sv-tuile">
      <div className="c-sv-tuile-tete"><span className="c-tuile-titre">{t}</span>{etat ? <EtatPuce etat={etat} /> : null}</div>
      <p className={mot ? 'c-sv-tuile-mot' : 'c-sv-tuile-valeur'}>
        <b className={donnee ? 'c-mono' : undefined} {...(donnee ? { 'data-donnee': true } : {})}>{valeur}</b>
        {unite ? <span>{unite}</span> : null}
      </p>
      {trait ?? null}
      <span className="c-tuile-sous">{sous}</span>
    </div>
  );
}

// ── L'en-tête du service, et ses vues ─────────────────────────────────────────────────────────────────────────────────────
// Le même sur chaque vue : le titre de la page et, en face, l'écran « en direct » — relu il y a combien, qu'on met en pause — et la période quand la vue
// en a une ; au téléphone et sur une tablette, un onglet par vue, dans l'ordre du menu ; puis, sur les vues autres que la vue d'ensemble et « Incidents et
// alertes », l'alerte ouverte la plus urgente en une ligne, qui mène à elle. L'onglet des incidents porte le compte de ce qui est ouvert, en rouge si
// quelque chose est grave : la même fonction, côté serveur, sur chaque vue (C3). (1.390.521) Le titre ne compte plus les « briques » : le haut de chaque page
// dit déjà l'état du service, et la vue d'ensemble le dit en une phrase (`dit`).
export type PageDuService = 'vue' | 'incidents' | 'securite' | 'versions' | 'sauvegardes' | 'travaux' | 'performances';
type PourEntete = { maintenant: string; alertesEnCours: AlertesEnCours };
const ONGLETS: readonly { vue: PageDuService; href: string }[] = [
  { vue: 'vue', href: '#/service' }, { vue: 'incidents', href: '#/service/incidents' },
  { vue: 'sauvegardes', href: '#/service/sauvegardes' }, { vue: 'travaux', href: '#/service/travaux' },
  { vue: 'performances', href: '#/service/performances' }, { vue: 'securite', href: '#/service/securite' },
];

// La pause de la relecture : une seule pour toutes les vues (on passe d'un onglet à l'autre sans la perdre), le temps de
// la page. En pause, l'écran ne se relit plus de lui-même ; « Reprendre » le relit tout de suite.
let enPause = false;
const abonnes = new Set<() => void>();
const pause = {
  lire: () => enPause,
  abonner: (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; },
  poser: (v: boolean) => { enPause = v; for (const f of abonnes) f(); },
};
export const usePause = () => useSyncExternalStore(pause.abonner, pause.lire);

// « Relu il y a 12 s » : compté depuis l'arrivée de la lecture sur ce poste (l'heure du serveur peut différer de la
// sienne), à la seconde sous la minute.
function EnDirect({ maintenant, relire, occupe }: { maintenant: string | null; relire: () => void; occupe: boolean }) {
  const enPauseIci = usePause();
  const [recuA, setRecuA] = useState(() => Date.now());
  const [, battre] = useState(0);
  useEffect(() => { setRecuA(Date.now()); }, [maintenant]);
  useEffect(() => {
    const m = setInterval(() => { if (document.visibilityState === 'visible') battre((n) => n + 1); }, 1000);
    return () => clearInterval(m);
  }, []);
  const s = Math.max(0, Math.floor((Date.now() - recuA) / 1000));
  const depuis = occupe ? dire(`${K}.direct.relecture`)
    : s < 5 ? dire(`${K}.direct.relu_instant`) : s < 60 ? dire(`${K}.direct.relu_s`, { n: s }) : dire(`${K}.direct.relu_min`, { n: Math.floor(s / 60) });
  return (
    <div className={`c-sv-direct${enPauseIci ? ' c-sv-direct-pause' : ''}`} role="group" aria-label={titre(`${K}.direct.groupe`)}>
      <span className="c-sv-direct-point" aria-hidden="true" />
      <span className="c-sv-direct-texte" aria-live="polite">
        {enPauseIci ? maj(dire(`${K}.direct.en_pause`, { heure: maintenant ? heureDe(maintenant) : '—' })) : `${maj(dire(`${K}.direct.en_direct`))} · ${depuis}`}
      </span>
      <button type="button" className="c-sv-direct-bouton" onClick={() => { const v = !enPauseIci; pause.poser(v); if (!v) relire(); }}>
        {titre(`${K}.direct.${enPauseIci ? 'reprendre' : 'pause'}`)}
      </button>
    </div>
  );
}

// L'alerte ouverte la plus urgente, en une ligne : sa gravité, son titre, depuis quand ; et, s'il y en a d'autres, leur compte. Ce qu'il faut faire, qui s'en
// occupe et ce qui est parti vivent sur la page des alertes, où mène la ligne. La vue d'ensemble, elle, dit chaque chose ouverte, une par ligne.
function BandeauAlerte({ a, maintenant }: { a: AlertesEnCours; maintenant: string }) {
  const p = a.premiere;
  if (!p) return null;
  return (
    <section className={`c-sv-bandeau c-sv-bandeau-${p.grave ? 'grave' : 'attention'}`} aria-label={titre(`${K}.bandeau.titre`)}>
      <Puce ton={p.grave ? 'urgent' : 'en_retard'}>{dire(`${K}.${p.grave ? 'grave' : 'a_regarder'}`)}</Puce>
      <b className="c-sv-bandeau-titre" data-donnee>{enTitre(p.titre)}</b>
      <span className="c-sv-bandeau-quand">{depuisEnMots(p.debut, maintenant, jourDe(maintenant))}{a.n > 1 ? ` · ${selon(a.n - 1, `${K}.bandeau.autres`)}` : ''}</span>
      <a className="c-sv-bandeau-lien" href="#/service/incidents?sujet=alerte">{titre(`${K}.bandeau.voir`)}<Icone nom="fleche" taille={16} /></a>
    </section>
  );
}

// Le dernier compte d'alertes lu, d'une vue à l'autre : pendant qu'une vue se lit, l'onglet « Incidents et alertes » garde le compte qu'il montrait. Sans lui,
// il disparaît puis revient à chaque changement de vue, et les onglets glissent sous le doigt, deux fois par geste.
let alertesLues: AlertesEnCours | null = null;

export function EnteteService({ vue, d, relire, occupe, periode, dit }: {
  vue: PageDuService; d: PourEntete | null; relire: () => void; occupe: boolean; dit?: ReactNode;
  periode?: { valeur: Periode; choisir: (p: Periode) => void };
}) {
  const { signaler } = useConsole();
  useEffect(() => { if (d) alertesLues = d.alertesEnCours; }, [d]);
  const a = d ? d.alertesEnCours : alertesLues;
  // Ce que la page « Incidents et alertes » montre : les incidents ouverts, puis les alertes. Le menu et l'onglet comptent les deux.
  const ouverts = useIncidentsOuverts();
  const n = a ? a.n + ouverts.n : null, graves = (a?.graves ?? 0) + ouverts.graves;
  const compte = [ouverts.n ? selon(ouverts.n, 'console.ecran.pouls.incidents') : '', a?.n || !ouverts.n ? selon(a?.n ?? 0, `${K}.onglet.alertes_n`) : ''].filter(Boolean).join(' · ');
  useEffect(() => { if (n !== null) signaler({ incidents: { n, dit: compte, grave: graves > 0 } }); }, [n, graves, compte, signaler]);
  return (
    <div className="c-sv-entete">
      {/* (1.390.473) Le titre dit la page où l'on est, et le menu où elle se range : plus de fil au-dessus. */}
      <header className="c-entete c-sv-entete-titre">
        <div className="c-sv-titre"><h1>{titre(vue === 'vue' ? `${K}.titre` : `${K}.onglet.${vue}`)}</h1></div>
        {/* Sur un ordinateur, ces pages sont dans le menu ; au téléphone et sur une tablette, où il est refermé, la rangée reste,
            juste sous le titre : avant la période, que toutes les vues n'ont pas, et qui la descendait ou la remontait. */}
        {/* (1.390.494) « Toutes les versions » se range sous « Versions et modules » : elle porte la rangée de cette rubrique. */}
        {vue === 'versions' ? <OngletsDuMenu ici="versions" /> : (
        <nav className="c-onglets c-sv-onglets c-onglets-du-menu" aria-label={titre(`${K}.onglets`)}>
          {ONGLETS.map((o) => (
            <a key={o.vue} href={o.href} aria-current={vue === o.vue ? 'page' : undefined}>
              {titre(`${K}.onglet.${o.vue}`)}
              {o.vue === 'incidents' && n ? (
                <>
                  <span className={`c-onglet-n${graves ? ' c-onglet-n-grave' : ''}`} aria-hidden="true">{entier(n)}</span>
                  <span className="c-cache">{compte}</span>
                </>
              ) : null}
            </a>
          ))}
        </nav>
        )}
        <div className="c-sv-entete-droite">
          <EnDirect maintenant={d?.maintenant ?? null} relire={relire} occupe={occupe} />
          {periode ? (
            <div className="c-segments c-sv-periodes" role="group" aria-label={dire(`${K}.periode.groupe`)}>
              {PERIODES.map((p) => (
                <button key={p} type="button" className="c-pilule" aria-pressed={periode.valeur === p} onClick={() => periode.choisir(p)}>{dire(`${K}.periode.${p}`)}</button>
              ))}
            </div>
          ) : null}
        </div>
        {dit ?? null}
      </header>
      {d && vue !== 'incidents' && vue !== 'vue' ? <BandeauAlerte a={d.alertesEnCours} maintenant={d.maintenant} /> : null}
    </div>
  );
}
