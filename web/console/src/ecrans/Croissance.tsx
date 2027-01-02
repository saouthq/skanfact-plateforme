// « Croissance » (1.390.517 ; docs/console.md ; serveur/console/croissance.ts et mesure.ts) : est-ce que SkanFact grandit, et pourquoi on le quitte. Six chiffres d'un
// mois, chacun avec sa suite de mois ; toucher une colonne change de mois partout à la fois. À droite, qui : les nouveaux abonnés, les partis et leur raison, les
// inscrits, les essais finis sans suite. Dessous, ce qui se lit sur toute la période ou sur trente jours. Un client qui arrive ou qui part se nomme, comme dans la liste des
// clients ; ce qu'il fait de SkanFact se lit par offre, jamais par nom. Ce qui ne se mesure pas encore est dit, replié, jamais à zéro.
import { useState, type ReactNode } from 'react';
import { montant } from '../argent.ts';
import { useLecture } from '../contexte.ts';
import { ColonnesDesMois, type Contenu } from '../graphes.tsx';
import { cite, dire, phrase, selon, titre } from '../langue.ts';
import { MoisNav, moisLu } from '../mois.tsx';
import { entier } from '../nombres.ts';
import { jourCourt, moisCourt, moisEnMots, seul } from '../temps.ts';
import { Alerte, Bouton, Icone, maj, Puce, Vide } from '../ui.tsx';
import { EtatPuce } from './Service.tsx';

type Offre = 'essentiel' | 'complet';
type Cause = 'prix' | 'manque' | 'fermeture' | 'concurrent' | 'autre';
type Nomme = { id: string; nom: string; cabinet: boolean };
type Liste<T> = { n: number; noms: T[] };
type Arrive = Nomme & { offre: Offre | null; parAnHt: string | null; retour: boolean };
type Parti = Nomme & { raison: 'non_renouvele' | 'resilie' | 'suspendu' | 'offert' | 'autre'; cause: Cause | null; dit: string | null };
type Mois = {
  mois: string; jour: string; abonnes: number; enRetard: number; parAnHt: string; parAnDePlus: string; sansPrix: number; arrives: Liste<Arrive>; partis: Liste<Parti>;
  inscrits: Liste<Nomme>; servent: number; essais: { finis: number; abonnes: number; sans: Liste<Nomme> }; encaisse: string | null; couts: string | null; reste: string | null;
};
type Donnees = {
  aujourdhui: string; editeur: boolean; prochaine: { montantHt: string; abonnements: number; sansPrix: number }; mois: Mois[]; semaine: { inscrits: number; avant: number };
  departs: { cause: Cause | 'sans'; clients: Liste<Parti> }[];
};
type Mesures = {
  aujourdhui: string;
  entonnoir: { essais: number; servi: number; pris: number; abonnees: number; parOffre: { essentiel: number; complet: number }; annuel: number; mensuel: number };
  parOffre: { offre: 'essai' | Offre; n: number; pieces: number | null; membres: number | null; modules: { paie: number | null; compta: number | null } }[];
  promesses: { support: { mois: string; tenues: number; dues: number }[]; heures: number; urgentes: { tenues: number; dues: number }; heuresUrgente: number; attendLePlus: number | null };
};
const K = 'console.ecran.croissance';
const M = 'console.ecran.mesure';
// La liste des événements que l'application enverrait : PROPOSÉE, pas décidée (règle du projet : jamais une donnée de
// plus vers un serveur sans liste comptée et décidée). Rien n'est envoyé tant qu'elle ne l'est pas.
const EVENEMENTS = ['ecran', 'geste', 'refus', 'etape', 'affichage', 'erreur', 'inscription', 'premiere_piece', 'abonnement', 'resiliation',
  'module', 'recherche', 'aide', 'visite'] as const;

const pour = (n: number, sur: number) => (sur > 0 ? Math.round((100 * n) / sur) : 0);
const unChiffre = (x: number | null) => (x === null ? '—' : Number.isInteger(x) ? entier(x) : x.toLocaleString('fr-FR'));
const enNombre = (t: string | null) => Math.max(0, Number(t ?? 0));
const moins = (t: string) => t.startsWith('-');
const sansSigne = (t: string) => montant(t.replace(/^-/, ''));
const nul = (t: string) => /^-?0(\.0+)?$/.test(t);
const fiche = (x: Nomme) => (x.cabinet ? `#/cabinets/${x.id}` : `#/clients/${x.id}`);

// ── Les six chiffres du mois ───────────────────────────────────────────────────────────────────────────────────────────
function Cellule({ cle, nom, valeur, unite, sous, legende, children }: { cle: string; nom: string; valeur: string; unite?: string; sous: ReactNode; legende?: ReactNode; children: ReactNode }) {
  return (
    <section className="c-cr-cel" aria-labelledby={`cr-${cle}`}>
      <div className="c-cr-cel-tete"><h2 id={`cr-${cle}`}>{nom}</h2>{legende}</div>
      <p className="c-cr-n"><b data-donnee>{valeur}</b>{unite ? <small>{unite}</small> : null}</p>
      <p className="c-cr-sous">{sous}</p>
      {children}
    </section>
  );
}
function Legende({ series }: { series: readonly (readonly [string, string])[] }) {
  return <p className="c-cr-legende" aria-hidden="true">{series.map(([cle, nom]) => <span key={cle}><i className={`c-mens-${cle}`} />{nom}</span>)}</p>;
}

function LesChiffres({ d, m, choisir }: { d: Donnees; m: Mois; choisir: (mois: string) => void }) {
  const i = d.mois.findIndex((x) => x.mois === m.mois), avant = d.mois[i - 1] ?? null, courant = m.mois === d.aujourdhui.slice(0, 7);
  const mois = moisEnMots(m.mois, false), hier = avant ? moisEnMots(avant.mois, false) : '';
  // Douze mois ne tiennent pas en toutes lettres sous des colonnes : leur initiale suffit, le mois choisi se lit en haut de la page.
  const initiale = (x: string) => moisEnMots(x, false).charAt(0).toUpperCase();
  const nomDe = (x: string) => (d.mois.length > 7 ? initiale(x) : seul(moisCourt(x)));
  const graphe = (cle: string, series: readonly string[], valeurs: (x: Mois) => readonly number[], lignes: (x: Mois) => Contenu['lignes'], empile = false) => (
    <ColonnesDesMois colonnes={d.mois.map((x) => ({ cle: x.mois, nom: nomDe(x.mois), court: initiale(x.mois), valeurs: valeurs(x) }))} series={series} empile={empile} choisi={m.mois} choisir={choisir}
      etiquette={phrase(`${K}.graphe`, { quoi: dire(`${K}.${cle}`) })} bulle={(k) => { const x = d.mois[k]; return x ? { titre: maj(moisEnMots(x.mois)), lignes: lignes(x) } : { titre: '', lignes: [] }; }} />
  );
  const arrives = (x: Mois) => (x.arrives.n || x.partis.n ? maj([selon(x.arrives.n, `${K}.arrives`), selon(x.partis.n, `${K}.partis`)].join(', ')) : titre(`${K}.immobile`));
  const enAvant = (n: number) => dire(`${K}.en_mois`, { n: entier(n), mois: hier });
  return (
    <div className="c-cr-grille">
      <Cellule cle="abonnes" nom={titre(`${K}.abonnes`)} valeur={entier(m.abonnes)} sous={arrives(m)}>
        {graphe('abonnes', ['un'], (x) => [x.abonnes], (x) => [{ texte: titre(`${K}.abonnes`), valeur: entier(x.abonnes) }, { texte: arrives(x) }])}
      </Cellule>
      <Cellule cle="par-an" nom={titre(`${K}.par_an`)} valeur={montant(m.parAnHt)} unite={dire(`${K}.ht`)}
        sous={avant ? nul(m.parAnDePlus) ? titre(`${K}.pareil`, { mois: hier }) : <><span data-donnee>{sansSigne(m.parAnDePlus)}</span> {dire(`${K}.${moins(m.parAnDePlus) ? 'de_moins' : 'de_plus'}`, { mois: hier })}</> : titre(`${K}.premier_mois`)}>
        {graphe('par_an', ['un'], (x) => [enNombre(x.parAnHt)], (x) => [{ texte: titre(`${K}.par_an`), valeur: montant(x.parAnHt) }])}
      </Cellule>
      <Cellule cle="encaisse" nom={titre(`${K}.encaisse`)} valeur={m.encaisse === null ? '—' : montant(m.encaisse)} legende={<Legende series={[['un', titre(`${K}.encaisse`)], ['deux', titre(`${K}.couts`)]]} />}
        sous={!d.editeur ? <>{titre(`${K}.sans_editeur`)} <a href="#/reglages?onglet=factures">{titre(`${K}.designer`)}</a></>
          : m.reste === null ? titre(`${K}.sans_couts`) : <>{titre(moins(m.reste) ? `${K}.manque` : `${K}.reste`)} <span data-donnee>{sansSigne(m.reste)}</span></>}>
        {graphe('encaisse', ['un', 'deux'], (x) => [enNombre(x.encaisse), enNombre(x.couts)],
          (x) => [{ texte: titre(`${K}.encaisse`), valeur: x.encaisse === null ? '—' : montant(x.encaisse) }, { texte: titre(`${K}.couts`), valeur: x.couts === null ? dire(`${K}.pas_notes`) : montant(x.couts) }])}
      </Cellule>
      <Cellule cle="inscrits" nom={titre(`${K}.inscrits`)} valeur={entier(m.inscrits.n)}
        sous={maj([courant ? selon(d.semaine.inscrits, `${K}.semaine`) : '', avant ? enAvant(avant.inscrits.n) : ''].filter(Boolean).join(', '))}>
        {graphe('inscrits', ['un'], (x) => [x.inscrits.n], (x) => [{ texte: titre(`${K}.inscrits`), valeur: entier(x.inscrits.n) }])}
      </Cellule>
      <Cellule cle="servent" nom={titre(`${K}.servent`)} valeur={entier(m.servent)} sous={avant ? maj(enAvant(avant.servent)) : ''}>
        {graphe('servent', ['un'], (x) => [x.servent], (x) => [{ texte: titre(`${K}.servent`), valeur: entier(x.servent) }])}
      </Cellule>
      <Cellule cle="essais" nom={titre(`${K}.essais`)} valeur={m.essais.finis ? dire(`${K}.sur`, { a: entier(m.essais.abonnes), b: entier(m.essais.finis) }) : '—'}
        legende={<Legende series={[['un', titre(`${K}.oui`)], ['deux', titre(`${K}.non`)]]} />}
        sous={m.essais.finis ? titre(`${K}.part_essais`, { part: entier(pour(m.essais.abonnes, m.essais.finis)), mois }) : titre(`${K}.aucun_essai`, { mois })}>
        {graphe('essais', ['un', 'deux'], (x) => [x.essais.abonnes, x.essais.finis - x.essais.abonnes],
          (x) => [{ texte: titre(`${K}.essais`), valeur: x.essais.finis ? dire(`${K}.sur`, { a: entier(x.essais.abonnes), b: entier(x.essais.finis) }) : dire(`${K}.aucun_fini`) }], true)}
      </Cellule>
    </div>
  );
}

// ── À droite : qui ─────────────────────────────────────────────────────────────────────────────────────────────────────
const VUS = 6;
function Noms<T extends Nomme>({ cle, nom, liste, vide, sous }: { cle: string; nom: string; liste: Liste<T>; vide: string; sous: (x: T) => ReactNode }) {
  const [tout, setTout] = useState(false);
  const vus = tout ? liste.noms : liste.noms.slice(0, liste.noms.length > VUS + 1 ? VUS : VUS + 1), reste = liste.n - vus.length;
  return (
    <section className="c-au-carte" aria-labelledby={`cr-l-${cle}`}>
      <div className="c-au-carte-tete"><h2 id={`cr-l-${cle}`}>{nom} <span className="c-au-n">{liste.n || ''}</span></h2></div>
      {liste.n ? (
        <ul className="c-cr-noms">{vus.map((x) => { const dit = sous(x); return <li key={x.id}><a href={fiche(x)} data-donnee>{x.nom}</a>{dit ? <span>{dit}</span> : null}</li>; })}</ul>
      ) : <p className="c-au-note">{vide}</p>}
      {reste > 0 ? tout ? <p className="c-au-note">{maj(selon(reste, `${K}.autres`))}</p> : <button type="button" className="c-lien-bouton c-cr-tout" onClick={() => setTout(true)}>{maj(selon(reste, `${K}.autres`))}</button> : null}
    </section>
  );
}
const offreEnMots = (x: Arrive) => [x.cabinet ? dire(`${K}.cabinet`) : x.offre ? dire(`console.ecran.abo.offre.${x.offre}`) : '', x.parAnHt ? dire(`${K}.l.par_an`, { montant: montant(x.parAnHt) }) : '', x.retour ? dire(`${K}.l.retour`) : ''].filter(Boolean).join(', ');
const raisonEnMots = (x: Parti) => <>{maj(x.cause ? dire(`console.ecran.sortie.cause.${x.cause}`) : dire(`${K}.raison.${x.raison}`))}{x.dit ? <> : <span data-donnee>{cite(x.dit)}</span></> : null}</>;

function Qui({ d, m }: { d: Donnees; m: Mois }) {
  const courant = m.mois === d.aujourdhui.slice(0, 7), mois = moisEnMots(m.mois, false);
  return (
    <aside className="c-au-cote" aria-label={titre(`${K}.cote`, { mois: moisEnMots(m.mois) })}>
      <section className="c-au-carte" aria-labelledby="cr-mois">
        <div className="c-au-carte-tete"><h2 id="cr-mois" aria-live="polite" data-donnee>{maj(moisEnMots(m.mois))}</h2></div>
        <p className="c-au-note">{maj(selon(m.abonnes, `${K}.r.abonnes`, { le: jourCourt(m.jour) }))}{m.enRetard ? <>, {courant ? <a href="#/abonnements?vue=en_retard">{selon(m.enRetard, `${K}.r.retard`)}</a> : selon(m.enRetard, `${K}.r.retard`)}</> : null}.</p>
        {m.sansPrix ? <p className="c-au-note">{maj(selon(m.sansPrix, `${K}.r.sans_prix`))}.</p> : null}
        {courant && d.prochaine.abonnements ? <p className="c-au-note"><a href="#/abonnements?vue=actif">{titre(`${K}.r.prochaine`)}</a>{' : '}<span data-donnee>{montant(d.prochaine.montantHt)}</span> {dire(`${K}.r.prochaine_suite`)}.</p> : null}
      </section>
      <Noms key={`a-${m.mois}`} cle="arrives" nom={titre(`${K}.l.arrives`)} liste={m.arrives} vide={phrase(`${K}.l.personne`, { mois })} sous={offreEnMots} />
      <Noms key={`p-${m.mois}`} cle="partis" nom={titre(`${K}.l.partis`)} liste={m.partis} vide={phrase(`${K}.l.personne`, { mois })} sous={raisonEnMots} />
      <Noms key={`s-${m.mois}`} cle="sans" nom={titre(`${K}.l.sans`)} liste={m.essais.sans} vide={phrase(m.essais.finis ? `${K}.l.tous` : `${K}.aucun_essai`, { mois })} sous={() => null} />
      <Noms key={`i-${m.mois}`} cle="inscrits" nom={titre(`${K}.l.inscrits`)} liste={m.inscrits} vide={phrase(`${K}.l.personne`, { mois })} sous={() => null} />
    </aside>
  );
}

// ── Dessous : sur toute la période, ou sur trente jours ─────────────────────────────────────────────────────────────────
function Bloc({ id, nom, sous, children }: { id: string; nom: string; sous: string; children: ReactNode }) {
  return <section className="c-en-bloc" aria-labelledby={id}><div className="c-en-tete"><h2 id={id}>{nom}</h2><p>{sous}</p></div>{children}</section>;
}
function Pourquoi({ d }: { d: Donnees }) {
  const haut = Math.max(1, ...d.departs.map((x) => x.clients.n)), premier = d.mois[0]?.mois ?? '';
  return (
    <Bloc id="cr-pourquoi" nom={titre(`${K}.pourquoi`)} sous={phrase(`${K}.pourquoi_sous`, { mois: moisEnMots(premier) })}>
      {d.departs.length ? (
        <ul className="c-cr-causes">
          {d.departs.map((x) => (
            <li key={x.cause}>
              <b>{maj(dire(x.cause === 'sans' ? `${K}.sans_cause` : `console.ecran.sortie.cause.${x.cause}`))}</b>
              <span className="c-cr-barre" aria-hidden="true"><i className={x.cause === 'sans' ? 'c-mens-deux' : 'c-mens-un'} style={{ width: `${(x.clients.n / haut) * 100}%` }} /></span>
              <b className="c-num">{entier(x.clients.n)}</b>
              <span className="c-cr-qui">{x.clients.noms.slice(0, 3).map((c, i) => <span key={`${c.id}-${i}`}>{i ? ', ' : ''}<a href={fiche(c)} data-donnee>{c.nom}</a></span>)}{x.clients.n > 3 ? ` ${selon(x.clients.n - 3, `${K}.et_autres`)}` : ''}</span>
            </li>
          ))}
        </ul>
      ) : <Vide icone="ok">{phrase(`${K}.personne_parti`)}</Vide>}
    </Bloc>
  );
}
function OuSarretent({ e }: { e: Mesures['entonnoir'] }) {
  const etapes = [
    { cle: 'inscrites', n: e.essais, sous: '' },
    { cle: 'servi', n: e.servi, sous: selon(e.essais - e.servi, `${M}.f.servi_sous`) },
    { cle: 'pris', n: e.pris, sous: phrase(`${M}.f.pris_sous`) },
    { cle: 'abonnees', n: e.abonnees, sous: selon(Math.max(e.servi - e.abonnees, 0), `${M}.f.abonnees_sous`) },
  ];
  return (
    <Bloc id="cr-essais-ou" nom={titre(`${K}.ou`)} sous={phrase(e.essais ? `${K}.ou_sous` : `${M}.f.aucun`)}>
      {e.essais ? (
        <ol className="c-cr-etapes">
          {etapes.map((x) => (
            <li key={x.cle} className="c-cr-etape">
              <b>{titre(`${M}.f.${x.cle}_nom`)}</b>
              <span className="c-cr-etape-n"><b className="c-num">{entier(x.n)}</b> {entier(pour(x.n, e.essais))}&nbsp;%</span>
              <span className="c-cr-barre" aria-hidden="true"><i className="c-mens-un" style={{ width: `${pour(x.n, e.essais)}%` }} /></span>
              {x.sous ? <small>{x.sous}</small> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </Bloc>
  );
}
function ParOffre({ o }: { o: Mesures['parOffre'] }) {
  const col = (c: string) => titre(`${K}.o.${c}`);
  return (
    <Bloc id="cr-offres" nom={titre(`${K}.o.titre`)} sous={phrase(`${K}.o.sous`)}>
      <table className="c-en-mois">
        <thead><tr><th scope="col">{col('offre')}</th><th scope="col">{col('entreprises')}</th><th scope="col">{col('pieces')}</th><th scope="col">{col('membres')}</th><th scope="col">{col('en_plus')}</th></tr></thead>
        <tbody>
          {o.map((x) => (
            <tr key={x.offre} className="c-cr-offre">
              <th scope="row">{titre(`${M}.o.${x.offre}`)}</th>
              <td data-libelle={col('entreprises')}><b>{entier(x.n)}</b></td>
              <td data-libelle={col('pieces')}>{x.n ? unChiffre(x.pieces) : '—'}</td>
              <td data-libelle={col('membres')}>{x.n ? unChiffre(x.membres) : '—'}</td>
              <td data-libelle={col('en_plus')}>{x.offre !== 'essentiel' ? titre(`${K}.o.${x.offre === 'essai' ? 'tout_ouvert' : 'compris'}`) : !x.n ? '—' : x.modules.paie || x.modules.compta ? titre(`${K}.o.modules`, { paie: entier(x.modules.paie ?? 0), compta: entier(x.modules.compta ?? 0) }) : titre(`${K}.o.modules_0`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Bloc>
  );
}
function CeQuonPromet({ p, aujourdhui }: { p: Mesures['promesses']; aujourdhui: string }) {
  return (
    <Bloc id="cr-promesses" nom={titre(`${M}.g.titre`)} sous={phrase(`${M}.g.sous`)}>
      <ul className="c-cr-promesses">
        <li className="c-cr-promesse">
          <b>{titre(`${M}.g.support`, { h: p.heures })}</b> <Puce ton="hors">{dire(`${M}.g.propose`)}</Puce>
          <p>{p.support.map((m) => <span key={m.mois}>{m.dues === 0 ? phrase(`${M}.g.mois_vide`, { mois: moisEnMots(m.mois, false) })
            : <><b>{entier(pour(m.tenues, m.dues))}&nbsp;%</b> {dire(`${M}.g.mois`, { mois: moisEnMots(m.mois, false), n: entier(m.tenues), sur: entier(m.dues) })}.</>} </span>)}</p>
          {p.attendLePlus !== null && p.attendLePlus >= p.heures ? <p className="c-cr-retard">{selon(p.attendLePlus, `${M}.g.attend`, { mois: moisEnMots(aujourdhui.slice(0, 7), false) })}</p> : null}
        </li>
        <li className="c-cr-promesse">
          <b>{titre(`${M}.g.urgente`, { h: p.heuresUrgente })}</b> <Puce ton="hors">{dire(`${M}.g.propose`)}</Puce>
          <p>{p.urgentes.dues === 0 ? phrase(`${M}.g.urgentes_vide`) : <><b>{dire(`${M}.g.sur`, { n: entier(p.urgentes.tenues), sur: entier(p.urgentes.dues) })}</b> {dire(`${M}.g.depuis_ouverture`)}</>}</p>
        </li>
      </ul>
    </Bloc>
  );
}
// Les mêmes chiffres, en tableau : pour les recopier, et pour qui n'a pas de souris.
function TousLesChiffres({ d }: { d: Donnees }) {
  const cols = ['abonnes', 'arrives', 'partis', 'par_an', 'encaisse', 'couts', 'inscrits', 'servent', 'essais'] as const;
  // L'unité est dans le titre de la colonne : dix colonnes tiennent sans défiler.
  const nu = (t: string | null) => (t === null ? '—' : montant(t).replace(/\u00a0DT$/, ''));
  const dit = (m: Mois, c: typeof cols[number]) => (c === 'abonnes' ? entier(m.abonnes) : c === 'arrives' ? entier(m.arrives.n) : c === 'partis' ? entier(m.partis.n) : c === 'par_an' ? nu(m.parAnHt)
    : c === 'encaisse' ? nu(m.encaisse) : c === 'couts' ? nu(m.couts) : c === 'inscrits' ? entier(m.inscrits.n)
      : c === 'servent' ? entier(m.servent) : m.essais.finis ? dire(`${K}.sur`, { a: entier(m.essais.abonnes), b: entier(m.essais.finis) }) : '—');
  return (
    <details className="c-cr-pli">
      <summary><b>{titre(`${K}.t.titre`)}</b><span>{titre(`${K}.t.sous`)}</span><Icone nom="bas" taille={18} /></summary>
      <div className="c-cr-tableau" tabIndex={0} role="region" aria-label={titre(`${K}.t.titre`)}><table className="c-en-mois">
        <thead><tr><th scope="col">{titre(`${K}.t.mois`)}</th>{cols.map((c) => <th key={c} scope="col">{titre(`${K}.t.${c}`)}</th>)}</tr></thead>
        <tbody>{[...d.mois].reverse().map((m) => <tr key={m.mois}><th scope="row" data-donnee>{maj(moisEnMots(m.mois))}</th>{cols.map((c) => <td key={c} data-libelle={titre(`${K}.t.${c}`)} data-donnee>{dit(m, c)}</td>)}</tr>)}</tbody>
      </table></div>
    </details>
  );
}
function PasMesure({ children }: { children: string }) {
  return <p className="c-me-pas"><EtatPuce etat="nonmesure" texte={dire(`${M}.pas_mesure`)} /> <span className="c-sous">{children}</span></p>;
}
function PasEncore() {
  return (
    <details className="c-cr-pli c-me-plus-tard">
      <summary><b>{titre(`${M}.pas.titre`)}</b><span>{phrase(`${M}.pas.sous`)}</span><Icone nom="bas" taille={18} /></summary>
      <ul className="c-me-attente">
        {[['me-ecrans', `${M}.e.titre`, `${M}.e.pas`], ['me-parcours', `${M}.p.titre`, `${M}.p.pas`], ['me-refus', `${M}.r.titre`, `${M}.r.pas`], ['me-satisfaction', `${M}.g.satisfaction`, `${M}.g.satisfaction_pas`]].map(([id, nom, pas]) => (
          <li key={id} id={id}><b>{titre(nom ?? '')}</b><PasMesure>{phrase(pas ?? '')}</PasMesure></li>
        ))}
      </ul>
      <section className="c-me-liste" aria-labelledby="me-liste">
        <p className="c-me-surtitre">{titre(`${M}.l.surtitre`)}</p>
        <h2 id="me-liste">{titre(`${M}.l.titre`)}</h2>
        <p className="c-me-bandeau-sous">{phrase(`${M}.l.sous`, { n: EVENEMENTS.length })}</p>
        <ul className="c-me-evenements">{EVENEMENTS.map((v) => <li key={v}>{titre(`${M}.l.v.${v}`)}</li>)}</ul>
        <div className="c-me-jamais"><b>{titre(`${M}.l.jamais`)}</b><span>{phrase(`${M}.l.jamais_sous`)}</span></div>
        <p className="c-me-accord"><span>{titre(`${M}.l.accord`)}</span> <EtatPuce etat="nonmesure" texte={dire(`${M}.pas_mesure`)} /></p>
        <p className="c-me-bandeau-sous">{phrase(`${M}.l.accord_sous`)}</p>
        <p className="c-me-bandeau-sous c-me-liste-pied">{phrase(`${M}.l.pied`)}</p>
      </section>
    </details>
  );
}

// ── La page ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function Croissance({ mois: demande }: { mois: string | null }) {
  const [l, relire] = useLecture<Donnees>('/console/croissance');
  const [g, relireMesures] = useLecture<Mesures>('/console/mesure');
  const [voulu, setVoulu] = useState(demande);
  const d = l.etat === 'lu' ? l.donnees : null, courant = d?.aujourdhui.slice(0, 7) ?? '';
  const lu = moisLu(voulu, courant), m = d?.mois.find((x) => x.mois === lu) ?? d?.mois.at(-1) ?? null;
  // L'adresse garde le mois regardé sans rien relire ni remonter la page : les douze mois sont déjà là.
  const choisir = (x: string) => { setVoulu(x); history.replaceState(history.state, '', `#/mesure${x === courant ? '' : `?mois=${x}`}`); };
  const panne = l.etat === 'panne' ? { texte: l.texte, relire } : g.etat === 'panne' ? { texte: g.texte, relire: relireMesures } : null;
  return (
    <div className="c-au c-cr">
      <section className="c-au-fil" aria-labelledby="cr-titre">
        <header className="c-entete c-au-tete">
          <div className="c-entete-texte"><h1 id="cr-titre">{titre(`${K}.titre`)}</h1><p className="c-entete-sous">{phrase(`${K}.sous`)}</p></div>
          {d && m ? <div className="c-entete-actions"><MoisNav mois={m.mois} courant={courant} premier={d.mois[0]?.mois} aller={choisir} /></div> : null}
        </header>
        {panne ? <div className="c-au-bloc"><Alerte ton="danger"><span>{panne.texte}</span><span><Bouton petit onClick={panne.relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d && m ? (
          <>
            <LesChiffres d={d} m={m} choisir={choisir} />
            <p className="c-en-note">{phrase(`${K}.note`)}</p>
            <Pourquoi d={d} />
          </>
        ) : null}
        {d && g.etat === 'lu' ? <><OuSarretent e={g.donnees.entonnoir} /><ParOffre o={g.donnees.parOffre} /><CeQuonPromet p={g.donnees.promesses} aujourdhui={g.donnees.aujourdhui} /></> : null}
        {d ? <><TousLesChiffres d={d} /><PasEncore /></> : null}
      </section>
      {d && m ? <Qui d={d} m={m} /> : null}
    </div>
  );
}
