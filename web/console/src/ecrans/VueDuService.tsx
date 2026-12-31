// « Le service », vue d'ensemble (10 § 2.8 ; serveur/console/routes.ts, GET /console/service ; service.ts ; docs/console.md C12 et § 1.390.521) : l'écran de la
// direction et de la technique, dans l'ordre où on se pose les questions. Est-ce que tout marche, et sinon quoi, et ce que ça change pour les clients ; ce que
// SkanFact surveille, chose par chose ; ce que le serveur a eu à faire ; ce qui s'est passé. Trois règles, gardées depuis la Console 3 :
//   - rien n'est vert sans mesure (C2) : une minute sans relevé, une période sans requête, une veille absente se disent « non mesuré », avec leur raison ;
//   - l'écran ne refait aucun calcul du serveur : les centiles, les parts, l'état des jours et des briques arrivent faits ;
//   - ce que la veille ou l'équipe écrit (un titre, un nom de disque, une version) est une donnée : ses mots s'affichent tels quels.
// L'écran se relit chaque minute tant que quelqu'un le regarde : laissé ouvert sans personne, il ne tient pas la session de la console éveillée.
import { useEffect, useMemo, useState } from 'react';
import { poserAdresse } from '../adresses.ts';
import { useLecture } from '../contexte.ts';
import { Bande, Barres, Courbe, echelle, type Case, type Contenu } from '../graphes.tsx';
import { decimal, duree, entier, minutes, pourCent } from '../nombres.ts';
import {
  chiffres, coupuresEnMots, enCeMoment, enTitre, enUnePhrase, faitDe, pageDeLaBrique, parUrgence, unFait, vontBien,
  type AlerteOuverte, type Brique, type Dernier, type EnLigne as VersionEnLigne, type Evenement, type Faits, type IncidentOuvert, type Machine, type Mesure, type Nuit, type Resultat, type Sujet, type Veille,
} from '../service.ts';
import { dire, maj, phrase, selon, titre } from '../langue.ts';
import { moment } from '../panne.ts';
import { jourMois, quand } from '../temps.ts';
import { Alerte, Bouton, Icone, Lien } from '../ui.tsx';
import { nomDeVersion } from '../version.ts';
import { abscisses, casesDesJours, EnteteService, estPeriode, PERIODES, titreJour, titrePas, useRelireTantQueRegarde, type AlertesEnCours, type JourDuService, type Periode } from './Service.tsx';

const K = 'console.ecran.service';
const V = `${K}.vs`;
const P = `${K}.pn`;

type Point = { debut: string; n: number; pannes: number; parMinute: number; p50: number | null; p95: number | null; sousBudget: number | null; lectures: number };
type Total = { n: number; pannes: number; partPannes: number | null; lectures: number; p50: number | null; p95: number | null; sousBudget: number | null };
type Donnees = {
  maintenant: string; aujourdhui: string; periode: Periode; budget: number;
  seuils: { pannes: number; disque: { alerte: number; grave: number }; certificat: { alerte: number; grave: number }; lectures: number };
  veille: Veille; depuis: string; pas: number; points: Point[]; resume: { lePlusLent: number | null; auDessusDuBudget: number }; total: Total; trafic: { parMinute: number; minutes: number };
  disponibilite: { mesurees: number; bas: number; taux: number | null; coupures: number };
  jours: JourDuService[]; coupures: { debut: string; fin: string; minutes: number }[];
  briques: Brique[]; nuit: Nuit | null; exercice: { jour: string; restauration: Resultat } | null;
  journal: { faits: Evenement[]; nuits: { tenues: number; relevees: number } };
  machine: Machine[]; dernier: Dernier;
  misesEnLigne: { version: string; le: string; retour: boolean }[]; numeros?: Record<string, string>; enLigne: VersionEnLigne;
  alertesEnCours: AlertesEnCours; incidents: IncidentOuvert[]; alertes: AlerteOuverte[];
};

// ── En ce moment ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Une ligne par chose à regarder ; la première porte le seul bouton principal de l'écran : c'est l'étape suivante.
function EnCeMoment({ sujets }: { sujets: readonly Sujet[] }) {
  if (!sujets.length) return null;
  return (
    <section className="c-en-bloc c-vs-moment" aria-labelledby="vs-moment">
      <div className="c-en-tete"><h2 id="vs-moment">{titre(`${P}.vue.moment`)}</h2></div>
      <ul>
        {sujets.map((s, k) => (
          <li key={s.cle} className="c-vs-sujet" data-sorte={s.sorte}>
            <span className={`c-ligne-icone c-${s.ton === 'mal' ? 'urgent' : 'aujourdhui'}`} aria-hidden="true"><Icone nom="alerte" /></span>
            <div className="c-vs-sujet-texte">
              <b data-donnee>{s.nom}</b>
              {s.dit ? <p>{s.dit}</p> : null}
              <p className="c-vs-sujet-sous"><span className={`c-au-ou c-au-ou-${s.ton}`}>{s.genre}</span> <span>{maj(s.depuis)}</span>{s.qui ? <> <span className={s.pris ? undefined : 'c-vs-libre'}>{maj(s.qui)}</span></> : null}</p>
            </div>
            {s.href ? <Lien href={s.href} petit ton={k === 0 ? 'principal' : 'secondaire'} fleche>{titre(s.sorte === 'incident' ? `${V}.voir_incident` : `${K}.bandeau.voir`)}</Lien> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Ce que SkanFact surveille ─────────────────────────────────────────────────────────────────────────────────────────
// Une ligne par chose, ce qui ne va pas d'abord : son nom, ce que la veille en a relevé, ses trente derniers jours. Ouverte, elle dit ce qui est en jeu —
// l'enjeu de chacune de ses règles, les mêmes mots que la page des alertes — et la page où la lire en détail.
const FORME = { bon: 'bon', attention: 'attend', grave: 'mal', nonmesure: 'calme' } as const;
function UneBrique({ b, f }: { b: Brique; f: Faits }) {
  const [ouverte, setOuverte] = useState(false);
  const fait = faitDe(b, f), nom = maj(dire(`${K}.brique.${b.id}.nom`)), page = pageDeLaBrique(b.id), id = `vs-plus-${b.id}`;
  const cases: Case[] = b.jours.map((j) => ({
    ton: j.etat,
    contenu: { titre: `${titreJour(j.jour)} · ${dire(`${K}.etat.${j.etat}`)}`, lignes: j.alertes.length ? j.alertes.map((a) => ({ texte: a })) : [{ texte: dire(`${K}.brique.jour_${j.etat === 'nonmesure' ? 'non' : 'bon'}`) }] },
  }));
  return (
    <li className="c-vs-brique" data-brique={b.id} data-etat={b.etat} data-ouverte={ouverte || undefined}>
      <button type="button" className="c-vs-brique-nom" aria-expanded={ouverte} {...(ouverte ? { 'aria-controls': id } : {})} onClick={() => setOuverte(!ouverte)}>
        <span className={`c-pn-etat c-pn-etat-${FORME[b.etat]}`}>{nom}</span><span className="c-cache"> : {dire(`${K}.etat.${b.etat}`)}</span><Icone nom="bas" taille={16} />
      </button>
      <span className="c-vs-brique-dit" {...(fait.donnee ? { 'data-donnee': true } : {})}>{enTitre(fait.texte)}</span>
      <Bande petite cases={cases} etiquette={dire(`${K}.briques.bande`, { nom: dire(`${K}.brique.${b.id}.nom`) })} />
      {ouverte ? (
        <div className="c-vs-brique-plus" id={id}>
          <h3>{titre(`${P}.enjeu`)}</h3>
          <dl>{(b.regles ?? []).map((r) => <div key={r}><dt>{maj(dire(`${K}.regle.${r}.nom`))}</dt><dd>{phrase(`${K}.regle.${r}.enjeu`)}</dd></div>)}</dl>
          <p>{page ? <a href={page.href}>{titre(`${V}.page.${page.cle}`)}</a> : null}<a href="#/service/incidents?vue=preparer">{titre(`${V}.regles`)}</a></p>
        </div>
      ) : null}
    </li>
  );
}
function Surveille({ d }: { d: Donnees }) {
  const f: Faits = { aujourdhui: d.aujourdhui, dernier: d.dernier, nuit: d.nuit, exercice: d.exercice, machine: d.machine.at(-1) ?? null, jour: d.jours.at(-1) ?? null, enLigne: d.enLigne, numeros: d.numeros };
  return (
    <section className="c-en-bloc c-vs-surveille" aria-labelledby="vs-surveille">
      <div className="c-en-tete">
        <h2 id="vs-surveille">{titre(`${V}.surveille`)}</h2>
        <p><b>{maj(vontBien(d.briques))}</b></p>
        <span className="c-vs-trente" aria-hidden="true">{maj(dire(`${P}.trente`))}</span>
      </div>
      <ul>{parUrgence(d.briques).map((b) => <UneBrique key={b.id} b={b} f={f} />)}</ul>
    </section>
  );
}

// ── L'activité du serveur : trois chiffres, et le graphique de celui qu'on choisit ─────────────────────────────────────────
// Les mises en ligne et les coupures de la période, posées sur les pas de la série.
function reperes(d: Donnees) {
  const n = d.points.length;
  const pasDe = (iso: string) => Math.floor((Date.parse(iso) - Date.parse(d.depuis)) / d.pas);
  // Un repère par pas, et dans la bulle chaque mise en ligne de ce pas DANS L'ORDRE DU TEMPS : « 564718c », puis « retour à
  // c7b2e91 » — la version qui a cassé, puis celle qu'on a remise. L'étiquette nomme la première, et dit qu'il y en a d'autres.
  const parPas = new Map<number, { version: string; retour: boolean }[]>();
  for (const m of [...d.misesEnLigne].sort((a, b) => Date.parse(a.le) - Date.parse(b.le))) {
    const i = pasDe(m.le);
    if (i < 0 || i >= n) continue;
    parPas.set(i, [...(parPas.get(i) ?? []), { version: nomDeVersion(m.version, d.numeros), retour: m.retour }]);
  }
  const marques: { i: number; texte: string; versions: { version: string; retour: boolean }[] }[] = [];
  for (const [i, versions] of [...parPas].sort((a, b) => b[0] - a[0])) {
    // Deux étiquettes trop proches se cachent l'une l'autre : la plus récente garde la sienne.
    const libre = marques.every((x) => !x.texte || Math.abs(x.i - i) / n > 0.12);
    const premiere = versions[0]?.version ?? '';
    marques.push({ i, versions, texte: !libre ? '' : versions.length > 1 ? `${premiere} +${versions.length - 1}` : premiere });
  }
  const plages = d.coupures
    .map((c) => ({ de: Math.max(0, pasDe(c.debut)), a: Math.min(n - 1, pasDe(c.fin)), minutes: c.minutes }))
    .filter((p) => p.a >= 0 && p.de <= n - 1 && p.de <= p.a);
  return { marques, plages };
}
type Reperes = ReturnType<typeof reperes>;
const autour = (r: Reperes, i: number): Contenu['lignes'] => [
  ...r.marques.filter((x) => x.i === i).flatMap((m) => m.versions.map((v) => ({ texte: dire(`${K}.bulle.${v.retour ? 'retour' : 'mise_en_ligne'}`), valeur: v.version }))),
  ...r.plages.filter((x) => x.de <= i && i <= x.a).map((c) => ({ texte: dire(`${K}.bulle.coupure`), valeur: minutes(c.minutes) })),
];
const HAUTEUR = 168;

function LesRequetes({ d, r, periode }: { d: Donnees; r: Reperes; periode: string }) {
  const trafic = d.points.map((p) => p.parMinute);
  const { haut, graduations } = echelle(Math.max(1, ...trafic), 3);
  const bulle = (i: number): Contenu => {
    const p = d.points[i];
    return p ? { titre: titrePas(p.debut, d.pas), lignes: [{ cle: 'trafic', texte: dire(`${K}.bulle.par_minute`), valeur: decimal(p.parMinute, 1) }, { texte: dire(`${K}.bulle.requetes`), valeur: entier(p.n) },
      { texte: dire(`${K}.bulle.pannes`), valeur: entier(p.pannes) }, ...autour(r, i)] } : { titre: '', lignes: [] };
  };
  return (
    <Courbe series={[{ cle: 'trafic', valeurs: trafic }]} haut={haut} aire hauteur={HAUTEUR} graduations={graduations.map((v) => ({ valeur: v, texte: v === 0 ? '' : decimal(v, v < 10 && v % 1 ? 1 : 0) }))}
      abscisses={abscisses(d.points.map((p) => p.debut), d.periode)} marques={r.marques} plages={r.plages} etiquette={dire(`${K}.trafic.etiquette`, { periode })} bulle={bulle} />
  );
}
function LeTemps({ d, r, periode }: { d: Donnees; r: Reperes; periode: string }) {
  const p95 = d.points.map((p) => p.p95), budget = duree(d.budget);
  const { haut, graduations } = echelle(Math.max(d.budget * 1.3, Math.min(d.budget * 4, ...p95.map((v) => v ?? 0))), 3);
  // Les pas qui ont des lectures, mais trop peu pour un centile : sans courbe, un trait hachuré au pied le dit.
  const peu = d.points.map((p) => p.lectures > 0 && p.p95 === null);
  const bulle = (i: number): Contenu => {
    const p = d.points[i];
    if (!p) return { titre: '', lignes: [] };
    const lignes: Contenu['lignes'] = p.p95 === null
      ? p.lectures ? [{ texte: dire(`${K}.bulle.lectures`), valeur: entier(p.lectures) }, { texte: dire(`${K}.bulle.peu`, { min: d.seuils.lectures }) }]
        : [{ texte: dire(`${K}.bulle.sans_lecture`) }]
      : [
          { cle: 'p95', texte: dire(`${K}.bulle.p95`), valeur: duree(p.p95) },
          ...(p.p50 === null ? [] : [{ cle: 'p50', texte: dire(`${K}.bulle.p50`), valeur: duree(p.p50) }]),
          ...(p.sousBudget === null ? [] : [{ texte: dire(`${K}.bulle.sous_budget`), valeur: pourCent(p.sousBudget, 1) }]),
        ];
    return { titre: titrePas(p.debut, d.pas), lignes: [...lignes, ...autour(r, i)] };
  };
  return (
    <>
      <ul className="c-sv-cles" aria-label={dire(`${K}.legende`)}>
        <li><i className="c-cle c-cle-p95" />{titre(`${K}.temps.p95`)}</li>
        <li><i className="c-cle c-cle-p50" />{titre(`${K}.temps.p50`)}</li>
        <li><i className="c-cle c-cle-seuil" />{titre(`${K}.temps.budget`, { budget })}</li>
        {peu.some(Boolean) ? <li><i className="c-cle-peu" />{titre(`${K}.temps.peu`, { min: d.seuils.lectures })}</li> : null}
      </ul>
      <Courbe series={[{ cle: 'p95', valeurs: p95 }, { cle: 'p50', valeurs: d.points.map((p) => p.p50) }]} haut={haut} aire hauteur={HAUTEUR}
        graduations={graduations.map((v) => ({ valeur: v, texte: v === 0 ? '' : duree(v) }))} seuil={{ valeur: d.budget, texte: dire(`${K}.temps.budget`, { budget }) }}
        abscisses={abscisses(d.points.map((p) => p.debut), d.periode)} marques={r.marques} plages={r.plages} peu={peu}
        etiquette={dire(`${K}.temps.etiquette`, { periode })} bulle={bulle} />
    </>
  );
}
// Les pannes, regroupées en une trentaine de barres au plus : une heure, six heures ou un jour par barre.
const GROUPE: Record<Periode, number> = { '1h': 5, '24h': 6, '7j': 6, '30j': 4 };
function LesPannes({ d, periode }: { d: Donnees; periode: string }) {
  const g = GROUPE[d.periode];
  const groupes = Array.from({ length: Math.ceil(d.points.length / g) }, (_, k) => d.points.slice(k * g, k * g + g));
  const parts = groupes.map((x) => { const n = x.reduce((s, p) => s + p.n, 0); return n ? (x.reduce((s, p) => s + p.pannes, 0) / n) * 100 : null; });
  const seuil = d.seuils.pannes * 100;
  const bulle = (i: number): Contenu => {
    const x = groupes[i] ?? [], premier = x[0];
    const n = x.reduce((s, p) => s + p.n, 0), pannes = x.reduce((s, p) => s + p.pannes, 0);
    return {
      titre: premier ? titrePas(premier.debut, d.pas * x.length) : '',
      lignes: n ? [{ texte: dire(`${K}.bulle.pannes`), valeur: dire(`${K}.bulle.sur`, { a: entier(pannes), b: entier(n) }) }, { texte: dire(`${K}.bulle.part`), valeur: pourCent(pannes / n, 2) }]
        : [{ texte: dire(`${K}.bulle.aucune_requete`) }],
    };
  };
  return (
    <Barres valeurs={parts} haut={echelle(Math.max(seuil * 1.5, ...parts.map((v) => v ?? 0)), 3).haut} seuil={{ valeur: seuil, texte: dire(`${K}.pannes.seuil`, { seuil: pourCent(d.seuils.pannes, 0) }) }} hauteur={HAUTEUR}
      etiquette={dire(`${K}.pannes.etiquette`, { periode })} bulle={bulle} abscisses={abscisses(d.points.map((p) => p.debut), d.periode)} />
  );
}

// Les chiffres de la période, pas à pas : ce qui s'est passé, le plus récent en haut.
function Tableau({ d }: { d: Donnees }) {
  const lignes = d.points.filter((p) => p.n > 0).reverse();
  return (
    <div className="c-defile c-sv-chiffres" tabIndex={0} role="region" aria-label={dire(`${K}.chiffres.etiquette`)}>
      <table className="c-table">
        <thead>
          <tr>
            <th scope="col">{titre(`${K}.chiffres.quand`)}</th>
            {(['requetes', 'pannes', 'p95', 'p50', 'sous_budget'] as const).map((c) => <th key={c} scope="col" className="c-droite">{titre(`${K}.bulle.${c}`)}</th>)}
          </tr>
        </thead>
        <tbody>
          {lignes.map((p) => (
            <tr key={p.debut}>
              <td className="c-mono" data-donnee>{titrePas(p.debut, d.pas)}</td>
              <td className="c-droite c-mono">{entier(p.n)}</td>
              <td className={`c-droite c-mono${p.pannes ? ' c-sv-rouge' : ''}`}>{entier(p.pannes)}</td>
              <td className="c-droite c-mono">{p.p95 === null ? '—' : duree(p.p95)}</td>
              <td className="c-droite c-mono">{p.p50 === null ? '—' : duree(p.p50)}</td>
              <td className="c-droite c-mono">{p.sousBudget === null ? '—' : pourCent(p.sousBudget, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Activite({ d, periode, choisir, attend }: { d: Donnees; periode: Periode; choisir: (p: Periode) => void; attend: boolean }) {
  const [mesure, setMesure] = useState<Mesure>('requetes');
  const [tableau, setTableau] = useState(false);
  const r = useMemo(() => reperes(d), [d]);
  const texte = dire(`${K}.periode.texte.${d.periode}`), t = d.total;
  const trois = chiffres({ total: t, trafic: d.trafic, periode: d.periode, budget: d.budget, seuils: d.seuils });
  const rien = mesure === 'temps' ? t.lectures === 0 : t.n === 0;
  const dessous = mesure === 'requetes' ? phrase(`${V}.n.requetes`) : mesure === 'pannes' ? phrase(`${K}.pannes.note`)
    : t.p95 !== null && t.sousBudget !== null
      ? `${phrase(`${K}.temps.resume`, { centile: duree(t.p95), sous: pourCent(t.sousBudget, 1) })}${d.resume.lePlusLent === null ? '' : ` ${d.resume.auDessusDuBudget === 0 ? phrase(`${K}.temps.jamais_au_dessus`)
        : phrase(`${K}.temps.au_dessus`, { duree: minutes((d.resume.auDessusDuBudget * d.pas) / 60_000), lent: duree(d.resume.lePlusLent) })}`}`
      : phrase(`${V}.n.temps`);
  return (
    <section className="c-en-bloc c-vs-activite" aria-labelledby="vs-activite">
      <div className="c-en-tete">
        <h2 id="vs-activite">{titre(`${V}.activite`)}</h2>
        <div className="c-segments c-sv-periodes" role="group" aria-label={dire(`${K}.periode.groupe`)}>
          {PERIODES.map((p) => <button key={p} type="button" className="c-pilule" aria-pressed={periode === p} onClick={() => choisir(p)}>{dire(`${K}.periode.${p}`)}</button>)}
        </div>
      </div>
      <div className="c-vs-mesures" role="group" aria-label={dire(`${V}.mesures`)}>
        {trois.map((c) => (
          <button key={c.mesure} type="button" className="c-vs-mesure" data-mesure={c.mesure} data-mal={c.mal || undefined} aria-pressed={mesure === c.mesure} onClick={() => setMesure(c.mesure)}>
            <span>{titre(`${V}.m.${c.mesure}`)}</span><b>{c.valeur}</b><small>{c.sous}</small>
          </button>
        ))}
      </div>
      <div className={`c-vs-graphe${attend ? ' c-sv-attente' : ''}`} aria-busy={attend || undefined}>
        {/* À l'étroit, chaque chiffre se tait sur le reste : ce qu'il veut dire s'écrit ici, pour celui qu'on a choisi. */}
        <p className="c-vs-choisie">{trois.find((c) => c.mesure === mesure)?.sous}</p>
        {rien ? <p className="c-vs-rien">{phrase(mesure === 'temps' ? `${K}.temps.vide` : `${K}.pannes.sans_requete`)}</p>
          : mesure === 'requetes' ? <LesRequetes d={d} r={r} periode={texte} /> : mesure === 'temps' ? <LeTemps d={d} r={r} periode={texte} /> : <LesPannes d={d} periode={texte} />}
        <p className="c-au-note">{dessous}</p>
        <p className="c-vs-suite">
          {t.n > 0 ? <button type="button" className="c-lien-bouton" aria-expanded={tableau} onClick={() => setTableau(!tableau)}>{titre(`${K}.chiffres.${tableau ? 'cacher' : 'montrer'}`)}</button> : null}
          <a href="#/service/performances">{titre(`${V}.page.performances`)}</a>
        </p>
        {tableau ? <Tableau d={d} /> : null}
      </div>
    </section>
  );
}

// ── Ce qui s'est passé, trente jours ─────────────────────────────────────────────────────────────────────────────────────
// Une ligne par fait, le plus récent d'abord ; chacune mène à la page qui la raconte en entier. Les nuits sans histoire tiennent en une phrase.
const PREMIERS = 8;
// Un seul de plus se montre : « voir les 1 autres » prendrait la même place que lui.
const enTrop = (n: number) => n > PREMIERS + 1;
function CeQuiSestPasse({ d }: { d: Donnees }) {
  const [tout, setTout] = useState(false);
  const { faits, nuits } = d.journal;
  const lignes = faits.map((e, k) => unFait(e, k, d.numeros)), plie = enTrop(lignes.length);
  return (
    <section className="c-en-bloc c-vs-passe" aria-labelledby="vs-passe">
      <div className="c-en-tete"><h2 id="vs-passe">{titre(`${V}.passe`)}</h2><p>{maj(dire(`${P}.trente`))}</p></div>
      {lignes.length ? (
        <ol>
          {(tout || !plie ? lignes : lignes.slice(0, PREMIERS)).map((x) => (
            <li key={x.cle} className="c-vs-fait" data-fait={x.cle.split('-')[0]}>
              <time dateTime={x.le} data-donnee>{maj(moment(x.le, d.aujourdhui))}</time>
              <span className={`c-hi-icone c-hi-${x.ton}`} aria-hidden="true"><Icone nom={x.icone} taille={15} /></span>
              <a href={x.href} {...(x.donnee ? { 'data-donnee': true } : {})}>{x.nom}</a>
              {x.dit ? <span>{x.dit}</span> : null}
            </li>
          ))}
        </ol>
      ) : <p className="c-vs-rien">{phrase(d.veille.etat === 'absente' ? `${K}.journal.non_mesure` : `${V}.passe_rien`)}</p>}
      <p className="c-vs-suite">
        {plie ? <button type="button" className="c-lien-bouton" aria-expanded={tout} onClick={() => setTout(!tout)}>{tout ? titre(`${V}.moins`) : titre(`${K}.journal.plus`, { n: lignes.length - PREMIERS })}</button> : null}
        <span>{maj(nuits.relevees ? nuits.tenues === nuits.relevees ? selon(nuits.tenues, `${V}.nuits_toutes`) : selon(nuits.tenues, `${V}.nuits_part`, { relevees: nuits.relevees }) : dire(`${K}.nuits.relevees_0`))}</span>
        <a href="#/service/sauvegardes">{titre(`${V}.nuit_par_nuit`)}</a>
      </p>
    </section>
  );
}

// ── À côté : les trente derniers jours, ce qui est en ligne, la machine ──────────────────────────────────────────────────────
function TrenteJours({ d }: { d: Donnees }) {
  const { taux, mesurees, bas, coupures } = d.disponibilite, premier = d.jours[0]?.jour ?? d.aujourdhui;
  const possibles = Math.max(mesurees, Math.floor((Date.parse(d.maintenant) - Date.parse(`${premier}T00:00:00+01:00`)) / 60_000));
  const [dites, ...reste] = coupuresEnMots({ taux, mesurees, bas, coupures, derniere: d.coupures[0] ?? null, possibles, aujourdhui: d.aujourdhui });
  return (
    <section className="c-au-carte c-vs-trente-jours" aria-labelledby="vs-trente">
      <div className="c-au-carte-tete"><h2 id="vs-trente">{titre(`${P}.trente`)}</h2><b className="c-pn-taux">{taux === null ? maj(dire(`${K}.etat.nonmesure`)) : pourCent(taux, 2)}</b></div>
      <Bande petite cases={casesDesJours(d.jours)} etiquette={dire(`${K}.dispo.bande`)} />
      <div className="c-vs-axe" aria-hidden="true"><span className="c-num">{jourMois(premier)}</span><span>{dire('console.ecran.temps.aujourdhui')}</span></div>
      <p>{dites}</p>
      {reste.map((x) => <p key={x} className="c-au-note">{x}</p>)}
      <p className="c-au-note">{phrase(`${V}.exterieur`)}</p>
    </section>
  );
}
function EnLigne({ d }: { d: Donnees }) {
  const x = d.enLigne;
  return (
    <section className="c-au-carte c-vs-en-ligne" aria-labelledby="vs-en-ligne">
      <div className="c-au-carte-tete"><h2 id="vs-en-ligne">{titre(`${V}.en_ligne`)}</h2><a href="#/service/versions">{titre(`${V}.page.versions`)}</a></div>
      {x ? <p className="c-vs-version"><b data-donnee>{nomDeVersion(x.version, d.numeros)}</b> <span>{x.depuis ? dire(`${K}.tuile.${x.vueArriver ? 'version_depuis' : 'version_deja'}`, { quand: quand(x.depuis, d.aujourdhui) }) : dire(`${K}.tuile.version_avant`)}</span></p>
        : <p>{phrase(`${K}.tuile.version_non`)}</p>}
      <p className="c-au-note">{maj(selon(d.misesEnLigne.length, `${K}.tuile.mises`))}</p>
    </section>
  );
}
function LaMachine({ d }: { d: Donnees }) {
  const m = d.machine.at(-1);
  const charge = (x: Machine) => (x.charge !== null && x.processeurs ? (x.charge / x.processeurs) * 100 : null);
  const max = (f: (x: Machine) => number | null) => Math.max(...d.machine.map(f).map((v) => v ?? 0));
  const seuils = d.seuils.disque;
  const lignes: { cle: string; nom: string; disque?: string; valeur: number; auPlus: number; etat: 'bon' | 'attention' | 'grave' }[] = [];
  if (m) {
    const c = charge(m);
    for (const disque of m.disques) lignes.push({ cle: `disque:${disque.point}`, nom: titre(`${V}.disque`), disque: disque.point, valeur: disque.pourcent,
      auPlus: max((x) => x.disques.find((y) => y.point === disque.point)?.pourcent ?? null), etat: disque.pourcent >= seuils.grave ? 'grave' : disque.pourcent >= seuils.alerte ? 'attention' : 'bon' });
    if (m.memoire !== null) lignes.push({ cle: 'memoire', nom: titre(`${K}.machine.memoire`), valeur: m.memoire, auPlus: max((x) => x.memoire), etat: 'bon' });
    if (c !== null) lignes.push({ cle: 'charge', nom: titre(`${V}.processeur`), valeur: c, auPlus: max(charge), etat: 'bon' });
  }
  return (
    <section className="c-au-carte c-vs-machine" aria-labelledby="vs-machine">
      <div className="c-au-carte-tete"><h2 id="vs-machine">{titre(`${K}.machine.titre`)}</h2></div>
      {lignes.length ? (
        <>
          <ul className="c-sv-jauges">
            {lignes.map((l) => (
              <li key={l.cle}>
                <div className="c-sv-jauge-tete"><span>{l.nom}{l.disque ? <> <span className="c-mono" data-donnee>{l.disque}</span></> : null}</span><b className="c-num">{pourCent(Math.min(l.valeur, 999) / 100, 0)}</b></div>
                <span className={`c-sv-jauge c-ton-${l.etat}`} aria-hidden="true">
                  <span style={{ width: `${Math.min(100, l.valeur)}%` }} />
                  {l.disque ? <><i style={{ insetInlineStart: `${seuils.alerte}%` }} /><i style={{ insetInlineStart: `${seuils.grave}%` }} /></> : null}
                </span>
                <span className="c-sous">{l.disque ? maj(dire(`${K}.machine.disque_sous`, { alerte: pourCent(seuils.alerte / 100, 0), grave: pourCent(seuils.grave / 100, 0) }))
                  : maj(dire(`${K}.machine.au_plus`, { valeur: pourCent(Math.min(l.auPlus, 999) / 100, 0) }))}</span>
              </li>
            ))}
          </ul>
          <p className="c-au-note">{phrase(`${V}.releve`, { quand: quand(m?.minute, d.aujourdhui) })}</p>
        </>
      ) : <p>{phrase(`${K}.machine.vide`)}</p>}
    </section>
  );
}

// ── L'écran ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function VueDuService({ periode: demandee }: { periode: string | null }) {
  const [periode, setPeriode] = useState<Periode>(estPeriode(demandee) ? demandee : '24h');
  useEffect(() => { poserAdresse(`#/service${periode === '24h' ? '' : `?periode=${periode}`}`); }, [periode]);
  const [l, relire] = useLecture<Donnees>(`/console/service?periode=${periode}`, 'service');
  useRelireTantQueRegarde(relire);
  const d = l.etat === 'lu' ? l.donnees : null, enCours = l.etat === 'lu' && l.enCours;
  const sujets = d ? enCeMoment({ veille: d.veille, incidents: d.incidents, alertes: d.alertes, cles: d.alertesEnCours.cles, maintenant: d.maintenant, aujourdhui: d.aujourdhui }) : [];
  const etat = d ? enUnePhrase(d.veille, sujets, d.aujourdhui) : null;
  return (
    <div className="c-au c-vs">
      <section className="c-au-fil">
        <EnteteService vue="vue" d={d} relire={relire} occupe={enCours} dit={etat ? <p className="c-vs-etat"><span className={`c-au-ou c-au-ou-${etat.ton}`}>{etat.dit}</span> <span>{etat.suite}</span></p> : null} />
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d ? (
          <>
            <EnCeMoment sujets={sujets} />
            <Surveille d={d} />
            <Activite d={d} periode={periode} choisir={setPeriode} attend={enCours && d.periode !== periode} />
            <CeQuiSestPasse d={d} />
          </>
        ) : null}
      </section>
      <aside className="c-au-cote">{d ? <><TrenteJours d={d} /><EnLigne d={d} /><LaMachine d={d} /></> : null}</aside>
    </div>
  );
}
