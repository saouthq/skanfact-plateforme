// « Performances » (10 § 2.8 ; VISION-ARCHITECTURE.md § 6 ; serveur/console/routes.ts, GET /console/service/performances ; ../performances.ts, les mots ;
// docs/console.md C15 et § 1.390.524), dans l'ordre où on se pose les questions : répond-on vite ; ce qu'on a promis aux clients ; ce qui coince, et comment ça
// s'appelle ; combien de requêtes ; et le détail, plié. Trois règles :
//   - rien n'est vert sans une mesure (C2) : trop peu de requêtes, une comparaison que la base ne garde plus, ce qui se mesure chez le client, se disent ;
//   - l'écran ne refait aucun calcul du serveur : les centiles, les parts et les états arrivent faits ;
//   - ce que la vue d'ensemble montre déjà (la disponibilité, les briques, la machine) ne se répète pas ici.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { dire, phrase, titre } from '../langue.ts';
import { poserAdresse } from '../adresses.ts';
import { useLecture } from '../contexte.ts';
import { hautDuTemps } from '../axe.ts';
import { Courbe, echelle, type Contenu } from '../graphes.tsx';
import { decimal, duree, entier, pourCent } from '../nombres.ts';
import {
  aOuvrir, ceQuiCoince, depuisLe, etatDesPerformances, laBase, laPart, laPromesseEnDetail, lesPromesses, lesRequetes, lExemplaire, nomDeRoute, pasEncore, tempsDuPas,
  type Coince, type Dessinee, type IdPromesse, type Performances as LesPerformances, type Promesse, type Route, type Sorte,
} from '../performances.ts';
import { Alerte, Bouton, Icone, maj, Vide } from '../ui.tsx';
import { abscisses, EnteteService, estPeriode, PERIODES, titrePas, useRelireTantQueRegarde, type AlertesEnCours, type Periode } from './Service.tsx';
import type { Veille } from '../service.ts';

const K = 'console.ecran.service';
const P = `${K}.pf`;
type Donnees = LesPerformances & { maintenant: string; veille: Veille; alertesEnCours: AlertesEnCours };
const laPeriode = (d: Donnees) => dire(`${K}.periode.texte.${d.periode}`);

// ── Ce qu'on a promis ─────────────────────────────────────────────────────────────────────────────────
// Une ligne par promesse ; celle qui va le plus mal est ouverte sur ses heures. Une promesse sans mesure ne s'ouvre pas : elle dit pourquoi elle n'en a pas.
function LeTemps({ d, sorte, nom }: { d: Donnees; sorte: Dessinee; nom: string }) {
  const s = d.sortes[sorte], budget = d.budgetsDesSortes[sorte] ?? 300, p95 = s.points.map((p) => tempsDuPas(p, d.seuils.lectures));
  const { haut, graduations } = echelle(hautDuTemps(budget, p95), 3), peu = s.points.map((p, i) => p.lectures > 0 && p95[i] === null);
  const bulle = (i: number): Contenu => {
    const p = s.points[i], temps = p95[i] ?? null;
    if (!p) return { titre: '', lignes: [] };
    return { titre: titrePas(p.debut, d.pas), lignes: temps === null
      ? p.lectures ? [{ texte: dire(`${K}.bulle.requetes`), valeur: entier(p.lectures) }, { texte: dire(`${K}.bulle.peu`, { min: d.seuils.lectures }) }] : [{ texte: dire(`${K}.bulle.aucune_requete`) }]
      : [{ cle: 'p95', texte: dire(`${K}.bulle.p95`), valeur: duree(temps) }, ...(p.p50 === null ? [] : [{ cle: 'p50', texte: dire(`${K}.bulle.p50`), valeur: duree(p.p50) }]),
          { texte: dire(`${K}.bulle.requetes`), valeur: entier(p.lectures) }] };
  };
  return (
    <>
      <ul className="c-sv-cles" aria-label={dire(`${K}.legende`)}>
        <li><i className="c-cle c-cle-p95" />{titre(`${K}.temps.p95`)}</li>
        <li><i className="c-cle c-cle-p50" />{titre(`${K}.temps.p50`)}</li>
        {peu.some(Boolean) ? <li><i className="c-cle-peu" />{titre(`${K}.temps.peu`, { min: d.seuils.lectures })}</li> : null}
      </ul>
      <Courbe series={[{ cle: 'p95', valeurs: p95 }, { cle: 'p50', valeurs: s.points.map((p) => p.p50) }]} haut={haut} aire hauteur={140} peu={peu}
        graduations={graduations.map((v) => ({ valeur: v, texte: v === 0 ? '' : duree(v) }))} seuil={{ valeur: budget, texte: dire(`${P}.b.promis`, { duree: duree(budget) }) }}
        abscisses={abscisses(s.points.map((p) => p.debut), d.periode)} etiquette={dire(`${P}.s.etiquette`, { nom, periode: laPeriode(d) })} bulle={bulle} />
      <p className="c-au-note">{laPromesseEnDetail(d, sorte)}</p>
    </>
  );
}
function UnePromesse({ p, d, ouverte, basculer }: { p: Promesse; d: Donnees; ouverte: boolean; basculer: () => void }) {
  const plus = `pf-plus-${p.id}`, mesuree = d.sortes[p.sorte].points.some((x) => tempsDuPas(x, d.seuils.lectures) !== null), vue = ouverte && mesuree;
  return (
    <li className="c-pf-promesse" data-promesse={p.id} data-ton={p.ton} data-ouverte={vue || undefined}>
      {mesuree ? (
        <button type="button" className="c-pf-nom" aria-expanded={vue} {...(vue ? { 'aria-controls': plus } : {})} onClick={basculer}><b>{p.nom}</b><Icone nom="bas" taille={16} /></button>
      ) : <p className="c-pf-nom"><b>{p.nom}</b></p>}
      <p className="c-pf-temps">{p.temps ? <b className="c-num">{p.temps}</b> : <span>{p.vide}</span>}</p>
      <p className="c-pf-promis">{p.part === null ? null : <span className="c-pf-jauge" aria-hidden="true"><span style={{ width: `${Math.max(3, Math.round(p.part * 100))}%` }} /></span>}<span>{maj(p.promis)}</span></p>
      <span className={`c-au-ou c-au-ou-${p.ton}`}>{p.etat}</span>
      {vue ? <div className="c-pf-plus" id={plus}><LeTemps d={d} sorte={p.sorte} nom={p.nom} /></div> : null}
    </li>
  );
}
function Promesses({ d, periode, choisir }: { d: Donnees; periode: Periode; choisir: (p: Periode) => void }) {
  const l = lesPromesses(d), [choisie, setChoisie] = useState<IdPromesse | null | undefined>(undefined), vue = choisie === undefined ? aOuvrir(l) : choisie;
  return (
    <section className="c-en-bloc c-pf-promesses" aria-labelledby="pf-promis">
      <div className="c-en-tete">
        <h2 id="pf-promis">{titre(`${P}.b.titre`)}</h2><p>{phrase(`${P}.b.sous`)}</p>
        {/* La période de toute la page, là où on commence à lire ; chaque rubrique dit la sienne. */}
        <div className="c-segments c-sv-periodes" role="group" aria-label={dire(`${K}.periode.groupe`)}>
          {PERIODES.map((p) => <button key={p} type="button" className="c-pilule" aria-pressed={periode === p} onClick={() => choisir(p)}>{dire(`${K}.periode.${p}`)}</button>)}
        </div>
      </div>
      <ul>{l.map((p) => <UnePromesse key={p.id} p={p} d={d} ouverte={vue === p.id} basculer={() => setChoisie(vue === p.id ? null : p.id)} />)}</ul>
    </section>
  );
}

// ── Ce qui coince ─────────────────────────────────────────────────────────────────────────────────────
function Chemin({ r }: { r: Pick<Route, 'methode' | 'chemin'> }) {
  // Un chemin long passe à la ligne après une barre, jamais au milieu d'un mot.
  return (
    <span className="c-pf-chemin" data-donnee>
      <span className="c-pf-methode">{r.methode}</span> <code className="c-mono">{r.chemin.split(/(?=\/)/).filter(Boolean).map((m, k) => <Fragment key={k}>{k ? <wbr /> : null}<span className={m.startsWith('/:') ? 'c-pf-param' : undefined}>{m}</span></Fragment>)}</code>
    </span>
  );
}
const LeNom = ({ r }: { r: Route }) => { const nom = nomDeRoute(r); return <>{nom ? <b data-donnee>{nom}</b> : null}<Chemin r={r} /></>; };
const PREMIERS = 5;
const UnCoince = ({ c }: { c: Coince }) => (
  <li className="c-pf-coince" data-route={c.r.route} data-ton={c.ton}>
    <p className="c-pf-qui"><LeNom r={c.r} /></p>
    <p className="c-pf-faits">{c.faits.map((f) => <span key={f}>{maj(f)}</span>)}</p>
    <span className={`c-au-ou c-au-ou-${c.ton}`}>{titre(`${P}.c.${c.ton}`)}</span>
  </li>
);
function CeQuiCoince({ d }: { d: Donnees }) {
  const [tous, setTous] = useState(false), l = ceQuiCoince(d), depuis = depuisLe(d);
  // Une seule de plus se montre, plutôt qu'un bouton pour elle.
  const plie = l.length > PREMIERS + 1, vus = plie && !tous ? l.slice(0, PREMIERS) : l;
  return (
    <section className="c-en-bloc c-pf-coincent" aria-labelledby="pf-coince">
      <div className="c-en-tete"><h2 id="pf-coince">{titre(`${P}.c.titre`)}</h2>{l.length ? <p>{maj(depuis)}</p> : null}</div>
      {l.length ? <ul>{vus.map((c) => <UnCoince key={c.r.route} c={c} />)}</ul> : <p className="c-vs-rien">{phrase(d.routes.length ? `${P}.c.rien` : `${P}.c.sans`, { depuis })}</p>}
      {plie ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" aria-expanded={tous} onClick={() => setTous(!tous)}>{tous ? titre(`${P}.c.moins`) : maj(dire(`${P}.c.autres`, { n: entier(l.length - PREMIERS) }))}</button></p> : null}
      {l.length ? <p className="c-pf-note">{phrase(`${K}.pannes.note`)}</p> : null}
    </section>
  );
}

// ── Les requêtes, contre la période d'avant ─────────────────────────────────────────────────────────────────────────
function Requetes({ d }: { d: Donnees }) {
  const [comparer, setComparer] = useState(true), tr = d.trafic, periode = laPeriode(d), avant = comparer && tr.avant ? tr.avant.map((p) => p.parMinute) : null;
  const valeurs = tr.points.map((p) => p.parMinute), { haut, graduations } = echelle(Math.max(1, ...valeurs, ...(avant ?? [])), 2);
  const parts = tr.points.map((p) => (p.n ? (p.pannes / p.n) * 100 : null)), seuil = d.seuils.pannes * 100;
  const bulle = (i: number): Contenu => {
    const p = tr.points[i], a = tr.avant?.[i];
    return p ? { titre: titrePas(p.debut, d.pas), lignes: [{ cle: 'trafic', texte: dire(`${K}.bulle.par_minute`), valeur: decimal(p.parMinute, 1) },
      ...(avant && a ? [{ cle: 'avant', texte: dire(`${P}.t.avant`), valeur: decimal(a.parMinute, 1) }] : []),
      { cle: 'pannes', texte: dire(`${K}.bulle.pannes`), valeur: p.n ? `${entier(p.pannes)} · ${laPart(p.pannes / p.n)}` : '—' }] } : { titre: '', lignes: [] };
  };
  return (
    <section className="c-en-bloc c-pf-requetes" aria-labelledby="pf-requetes">
      <div className="c-en-tete"><h2 id="pf-requetes">{titre(`${P}.t.titre`)}</h2><p>{lesRequetes(d)}</p></div>
      {tr.total.n || tr.totalAvant?.n ? (
        <div className="c-vs-graphe">
          <ul className="c-sv-cles" aria-label={dire(`${K}.legende`)}>
            <li><i className="c-cle c-cle-trafic" />{titre(`${P}.t.cle_trafic`)}</li>
            {avant ? <li><i className="c-cle c-cle-avant" />{titre(`${P}.t.avant`)}</li> : null}
            <li><i className="c-cle c-cle-pannes" />{titre(`${P}.t.cle_pannes`)}</li>
            {tr.avant ? <li className="c-pf-comparer"><button type="button" className="c-lien-bouton" aria-pressed={comparer} onClick={() => setComparer(!comparer)}>{titre(`${P}.t.comparer`)}</button></li> : null}
          </ul>
          <Courbe series={[{ cle: 'trafic', valeurs }, ...(avant ? [{ cle: 'avant' as const, valeurs: avant }] : [])]} haut={haut} aire hauteur={130}
            graduations={graduations.map((v) => ({ valeur: v, texte: v === 0 ? '' : decimal(v, v < 10 && v % 1 ? 1 : 0) }))} etiquette={dire(`${P}.t.etiquette`, { periode })} bulle={bulle} />
          <Courbe series={[{ cle: 'pannes', valeurs: parts }]} haut={echelle(Math.max(seuil * 1.5, ...parts.map((v) => v ?? 0)), 1).haut} aire hauteur={48}
            graduations={[{ valeur: 0, texte: '' }]} seuil={{ valeur: seuil, texte: pourCent(d.seuils.pannes, 0) }}
            abscisses={abscisses(tr.points.map((p) => p.debut), d.periode)} etiquette={dire(`${P}.t.etiquette_pannes`, { periode })} bulle={bulle} />
          {tr.avant ? null : <p className="c-au-note">{phrase(`${P}.t.sans_avant`)}</p>}
        </div>
      ) : null}
    </section>
  );
}

// ── Le détail, adresse par adresse ────────────────────────────────────────────────────────────────────────────────
type Colonne = 'route' | 'n' | 'p50' | 'p95' | 'p99' | 'pannes' | 'lentes';
const COLONNES: readonly Colonne[] = ['route', 'n', 'p50', 'p95', 'p99', 'pannes', 'lentes'];
const PAR_PAGE = 25;
const cleDeTri = (r: Route) => nomDeRoute(r) ?? r.chemin;
function trier(routes: readonly Route[], cle: Colonne, sens: 1 | -1): Route[] {
  return [...routes].sort((a, b) => {
    if (cle === 'route') return sens * cleDeTri(a).localeCompare(cleDeTri(b), 'fr') || a.route.localeCompare(b.route);
    const x = a[cle], y = b[cle];
    // Un centile sur trop peu de requêtes n'a pas de rang : il va au bout, dans les deux sens.
    if (x === null || y === null) return x === y ? a.route.localeCompare(b.route) : x === null ? 1 : -1;
    return sens * (x - y) || a.route.localeCompare(b.route);
  });
}
const sansAccent = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function Tableau({ d }: { d: Donnees }) {
  const [q, setQ] = useState(''), [sorte, setSorte] = useState<Sorte | null>(null), [tri, setTri] = useState<{ cle: Colonne; sens: 1 | -1 }>({ cle: 'n', sens: -1 }), [n, setN] = useState(PAR_PAGE);
  const presentes = useMemo(() => (['lecture', 'caisse', 'comptes', 'dossier', 'ecriture', 'console'] as const).map((s) => ({ s, n: d.routes.filter((r) => r.sorte === s).length })).filter((x) => x.n), [d.routes]);
  const mot = sansAccent(q.trim()), gardees = trier(d.routes.filter((r) => (!sorte || r.sorte === sorte) && (!mot || sansAccent(`${nomDeRoute(r) ?? ''} ${r.nom ?? ''} ${r.route}`).includes(mot))), tri.cle, tri.sens), vues = gardees.slice(0, n);
  const cliquer = (cle: Colonne) => setTri((t) => (t.cle === cle ? { cle, sens: t.sens === 1 ? -1 : 1 } : { cle, sens: cle === 'route' ? 1 : -1 }));
  const choisir = (s: Sorte | null) => { setSorte(s); setN(PAR_PAGE); };
  const promis = (s: Sorte) => (s === 'lecture' || s === 'caisse' || s === 'comptes' ? d.budgetsDesSortes[s] : null);
  // Au téléphone, une adresse n'est plus une rangée : chaque nombre dit sa colonne, et ce qui vaut zéro se tait.
  const nomDe = (c: Colonne) => titre(`${P}.r.col.${c}`);
  const temps = (c: 'p50' | 'p95' | 'p99', v: number | null, mal = false) => (v === null
    ? <td className="c-droite" data-libelle={nomDe(c)} data-zero><span className="c-pf-peu" title={dire(`${P}.r.peu_titre`, { min: d.seuils.lectures })}>{dire(`${P}.r.peu`)}</span></td>
    : <td className={`c-droite c-num${mal ? ' c-pf-mal' : ''}`} data-libelle={nomDe(c)}>{duree(v)}</td>);
  const compte = (c: 'n' | 'pannes' | 'lentes', v: number, classe = '') => <td className={`c-droite c-num${v ? classe : ''}`} data-libelle={nomDe(c)} data-zero={v ? undefined : true}>{entier(v)}</td>;
  return (
    <div id="pf-adresses-liste" className="c-pf-liste">
      <div className="c-pf-outils">
        <label className="c-recherche">
          <span className="c-cache">{titre('console.ecran.chercher_label')}</span><Icone nom="chercher" />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setN(PAR_PAGE); }} placeholder={titre(`${P}.r.chercher`)} />
        </label>
        <div className="c-pilules" role="group" aria-label={dire(`${P}.r.sortes`)}>
          <button type="button" className="c-pilule" aria-pressed={sorte === null} onClick={() => choisir(null)}>{titre(`${P}.r.toutes`)} <span className="c-pilule-n">{entier(d.routes.length)}</span></button>
          {presentes.map((x) => <button key={x.s} type="button" className="c-pilule" aria-pressed={sorte === x.s} onClick={() => choisir(sorte === x.s ? null : x.s)}>{titre(`${P}.r.sorte.${x.s}`)} <span className="c-pilule-n">{entier(x.n)}</span></button>)}
        </div>
        {/* Au téléphone, les têtes de colonne ne se voient pas : le tri se choisit ici. */}
        <label className="c-pf-trier"><span>{titre(`${P}.r.trier_par`)}</span>
          <select className="c-select" value={tri.cle} onChange={(e) => { const c = COLONNES.find((x) => x === e.target.value) ?? 'n'; setTri({ cle: c, sens: c === 'route' ? 1 : -1 }); }}>
            {COLONNES.map((c) => <option key={c} value={c}>{nomDe(c)}</option>)}
          </select>
        </label>
      </div>
      <p className="c-pf-note">{phrase(`${P}.r.note`)}</p>
      {gardees.length === 0 ? <Vide icone="chercher"><span>{phrase(`${P}.r.rien`)}</span> <Bouton ton="discret" petit onClick={() => { setQ(''); choisir(null); }}>{titre(`${P}.r.effacer`)}</Bouton></Vide> : (
        <div className="c-defile" tabIndex={0} role="region" aria-label={titre(`${P}.r.titre`)}>
          <table className="c-table c-pf-table">
            <thead><tr>{COLONNES.map((c) => {
              const actif = tri.cle === c, nom = nomDe(c);
              return (
                <th key={c} scope="col" className={c === 'route' ? undefined : 'c-droite'} aria-sort={actif ? (tri.sens === 1 ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="c-pf-tri" onClick={() => cliquer(c)} aria-label={dire(`${P}.r.trier`, { colonne: nom })}>{nom}<span className="c-pf-fleche" aria-hidden="true">{actif ? (tri.sens === 1 ? '↑' : '↓') : '↕'}</span></button>
                </th>
              );
            })}</tr></thead>
            <tbody>{vues.map((r) => {
              const b = promis(r.sorte);
              return (
                <tr key={r.route} data-route={r.route}>
                  <th scope="row"><LeNom r={r} />{r.ia ? <small>{phrase(`${P}.r.ia`)}</small> : null}</th>
                  {compte('n', r.n)}{temps('p50', r.p50)}{temps('p95', r.p95, b !== null && r.p95 !== null && r.p95 > b)}{temps('p99', r.p99)}
                  {compte('pannes', r.pannes, ' c-sv-rouge')}{compte('lentes', r.lentes, r.ia ? '' : ' c-pf-mal')}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {gardees.length > n ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" onClick={() => setN(n + PAR_PAGE)}>{maj(dire(`${P}.r.suite`, { n: entier(Math.min(PAR_PAGE, gardees.length - n)) }))}</button></p> : null}
    </div>
  );
}
function Adresses({ d }: { d: Donnees }) {
  const [vues, setVues] = useState(false);
  return (
    <section className="c-en-bloc c-pf-adresses" aria-labelledby="pf-adresses">
      <div className="c-en-tete"><h2 id="pf-adresses">{titre(`${P}.r.titre`)}</h2><p>{phrase(d.routes.length === 1 ? `${P}.r.sous_1` : `${P}.r.sous_n`, { n: entier(d.routes.length), depuis: depuisLe(d) })}</p></div>
      <p className="c-vs-suite"><button type="button" className="c-lien-bouton" aria-expanded={vues} {...(vues ? { 'aria-controls': 'pf-adresses-liste' } : {})} onClick={() => setVues(!vues)}>{titre(vues ? `${P}.r.cacher` : `${P}.r.voir`)}</button></p>
      {vues ? <Tableau d={d} /> : null}
    </section>
  );
}

// ── À côté : la base, les exemplaires, et ce qu'on ne mesure pas encore ───────────────────────────────────────────────
function Cote({ d }: { d: Donnees }) {
  return (
    <>
      <section className="c-au-carte c-pf-base" aria-labelledby="pf-base">
        <div className="c-au-carte-tete"><h2 id="pf-base">{titre(`${P}.bd.titre`)}</h2></div>
        {d.base ? <><dl>{laBase(d.base).map((l) => <div key={l.cle} data-mal={l.mal || undefined}><dt>{l.nom}{l.sous ? <small>{maj(l.sous)}</small> : null}</dt><dd>{l.valeur}</dd></div>)}</dl><p className="c-au-note">{phrase(`${P}.bd.note`)}</p></> : <p>{phrase(`${P}.bd.non`)}</p>}
      </section>
      <section className="c-au-carte c-pf-exemplaires" aria-labelledby="pf-exemplaires">
        <div className="c-au-carte-tete"><h2 id="pf-exemplaires">{titre(`${P}.x.titre`)}</h2></div>
        {d.exemplaires.length ? (
          <ul>{d.exemplaires.map(lExemplaire).map((e) => <li key={e.nom} data-ton={e.ton}><p><b className="c-mono" data-donnee>{e.nom}</b> <span className={`c-au-ou c-au-ou-${e.ton}`}>{e.etat}</span></p><p>{e.dit}</p></li>)}</ul>
        ) : <p>{phrase(`${P}.x.vide`)}</p>}
        {d.exemplaires.length === 1 ? <p className="c-au-note">{phrase(`${P}.x.un`)}</p> : null}
      </section>
      <section className="c-au-carte c-pf-pas-encore" aria-labelledby="pf-pas-encore">
        <div className="c-au-carte-tete"><h2 id="pf-pas-encore">{titre(`${P}.e.titre`)}</h2></div>
        <ul>
          {pasEncore(d).map((x) => <li key={x.id}><b>{x.nom}</b> <span>{maj(x.promis)}. {x.raison}</span></li>)}
          {(['dehors', 'pourquoi'] as const).map((x) => <li key={x}><b>{titre(`${P}.e.${x}`)}</b> <span>{phrase(`${P}.e.${x}_dit`)}</span></li>)}
        </ul>
      </section>
    </>
  );
}

// ── L'écran ───────────────────────────────────────────────────────────────────────────────────────
export function Performances({ periode: demandee }: { periode: string | null }) {
  const [periode, setPeriode] = useState<Periode>(estPeriode(demandee) ? demandee : '24h');
  useEffect(() => { poserAdresse(`#/service/performances${periode === '24h' ? '' : `?periode=${periode}`}`); }, [periode]);
  const [l, relire] = useLecture<Donnees>(`/console/service/performances?periode=${periode}`, 'service-performances');
  useRelireTantQueRegarde(relire);
  const d = l.etat === 'lu' ? l.donnees : null, enCours = l.etat === 'lu' && l.enCours, attend = Boolean(d && enCours && d.periode !== periode), etat = d ? etatDesPerformances(d) : null;
  return (
    <div className="c-au c-vs c-pf">
      <section className="c-au-fil">
        <EnteteService vue="performances" d={d} relire={relire} occupe={enCours}
          dit={etat ? <p className="c-vs-etat"><span className={`c-au-ou c-au-ou-${etat.ton}`}>{etat.dit}</span> <span>{etat.suite}</span></p> : null} />
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d ? <div className={attend ? 'c-sv-attente' : undefined} aria-busy={attend || undefined}><Promesses d={d} periode={periode} choisir={setPeriode} /><CeQuiCoince d={d} /><Requetes d={d} />{d.routes.length ? <Adresses d={d} /> : null}</div> : null}
      </section>
      <aside className="c-au-cote">{d ? <Cote d={d} /> : null}</aside>
    </div>
  );
}
