// « Travaux et envois » (10 § 2.8 ; serveur/console/routes.ts, GET /console/service/travaux ; ../travaux.ts, les mots ; docs/console.md C25, C69 et
// § 1.390.523), dans l'ordre où on se pose les questions : est-ce que tout part ; qu'est-ce qui est bloqué, et qui doit bouger ; chez qui ça part ; et ce que
// le serveur fait tout seul. Quatre règles :
//   - une clé courte, jamais une pièce ni un montant ; l'entreprise pour la direction seule (la technique n'en reçoit ni le nom ni l'identifiant, 0114) ;
//   - une panne se reprend tout de suite (« Reprendre maintenant… », avec son motif : le facteur redemande d'abord à la TTN si elle a la pièce) ; un refus ou
//     un compte retenu se corrige chez l'entreprise, que la direction prévient d'ici. Jamais « réessayer » un refus (0115 ; l'audit F18) ;
//   - ce que le serveur envoie seul (la TTN, les relances) se met en pause une heure, quatre heures ou un jour, avec son motif, et se reprend (0145) ;
//   - un partenaire sans trace, ou qu'aucun réglage ne branche, se nomme ; il ne se montre jamais à zéro.
import { Fragment, useState } from 'react';
import { cite, dire, phrase, selon, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { entier } from '../nombres.ts';
import { heureDe, jourCourt, jusqua, quand } from '../temps.ts';
import {
  aDebloquer, depuisMinuit, etatDesTravaux, lesPartenaires, lesTaches, pauseDe, tachesEnMots,
  type ARegarder, type Barre, type EnvoiDit, type LigneDePartenaire, type Pausable, type Pause, type Tache, type Travaux as LesTravaux, type Vue,
} from '../travaux.ts';
import { Alerte, Bouton, Dialogue, Icone, Lien, maj, toast, Zone } from '../ui.tsx';
import { EcrireAuContact } from './Echanges.tsx';
import { EnteteService, useRelireTantQueRegarde, type AlertesEnCours } from './Service.tsx';
import type { Veille } from '../service.ts';

export type { Pause } from '../travaux.ts';
const K = 'console.ecran.service';
const T = `${K}.tr`;

type Donnees = LesTravaux & { role: 'direction' | 'technique'; veille: Veille; alertesEnCours: AlertesEnCours; sansTrace: string[]; pausables: Pausable[]; dureesPause: number[] };
type GesteEnvoi = { sorte: 'envoi'; r: ARegarder } | { sorte: 'prevenir'; r: ARegarder };
type Geste = GestePause | GesteEnvoi;

// ── À débloquer ───────────────────────────────────────────────────────────────────────────────────
// Ce qui arrête tout d'abord (une tâche du serveur, la TTN qui ne prend plus rien), avec ce que ça empêche ; puis ce que l'entreprise seule peut corriger.
// Le premier seul porte le bouton principal ; ce qui repart tout seul vient après, à part : ce n'est pas à débloquer.
const INCIDENT: Record<string, string> = { chaines: 'empreinte' };
function Arret({ cle, nom, dit, etat, sous, fiche, premier }: { cle: string; nom: string; dit?: string; etat: string; sous: readonly string[]; fiche: string; premier: boolean }) {
  return (
    <li className="c-vs-sujet" data-arret={cle}>
      <span className="c-ligne-icone c-urgent" aria-hidden="true"><Icone nom="alerte" /></span>
      <div className="c-vs-sujet-texte"><b>{nom}</b>{dit ? <p>{dit}</p> : null}<p className="c-vs-sujet-sous"><span className="c-au-ou c-au-ou-mal">{etat}</span>{sous.map((x) => <Fragment key={x}> <span>{x}</span></Fragment>)}</p></div>
      <Lien href={`#/service/incidents?ouvrir=${fiche}`} petit ton={premier ? 'principal' : 'secondaire'}>{titre(`${T}.ep.incident`)}</Lien>
    </li>
  );
}
function UnEnvoi({ e, premier, faire }: { e: EnvoiDit; premier: boolean; faire: (g: Geste) => void }) {
  const r = e.r;
  return (
    <li className="c-tr-envoi" data-envoi={r.cle} data-attente={r.attente}>
      <p className="c-tr-envoi-quoi">
        {r.entreprise ? <a href={`#/clients/${r.entreprise.id}`} data-donnee>{r.entreprise.nom}</a> : <span>{titre(`${T}.l.un_client`)}</span>}
        <span>{e.quoi} <span className="c-mono" data-donnee>{r.cle}</span></span>
      </p>
      <p className="c-tr-envoi-dit"><span><span className={`c-au-ou c-au-ou-${e.ton}`}>{e.statut}</span> {e.ou}</span><span className="c-tr-envoi-suite">{e.suite}{r.essais ? ` ${maj(selon(r.essais, `${T}.l.essais`))}.` : ''}</span></p>
      {e.geste ? <Bouton petit ton={premier ? 'principal' : 'secondaire'} onClick={() => faire(e.geste === 'reprendre' ? { sorte: 'envoi', r } : { sorte: 'prevenir', r })}>{titre(`${T}.g.${e.geste}`)}</Bouton> : null}
    </li>
  );
}
const PREMIERS = 8;
function LesEnvois({ envois, premier, faire }: { envois: readonly EnvoiDit[]; premier: EnvoiDit | null; faire: (g: Geste) => void }) {
  const [tous, setTous] = useState(false);
  // Une seule de plus se montre, plutôt qu'un bouton pour elle.
  const plie = envois.length > PREMIERS + 1, vus = plie && !tous ? envois.slice(0, PREMIERS) : envois;
  return (
    <>
      <ul>{vus.map((e) => <UnEnvoi key={`${e.r.sorte}-${e.r.cle}-${e.r.depuis}`} e={e} premier={e === premier} faire={faire} />)}</ul>
      {plie ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" aria-expanded={tous} onClick={() => setTous(!tous)}>{tous ? titre(`${T}.b.moins`) : maj(dire(`${T}.b.autres`, { n: entier(envois.length - PREMIERS) }))}</button></p> : null}
    </>
  );
}
function ADebloquer({ d, faire }: { d: Donnees; faire: (g: Geste) => void }) {
  const b = aDebloquer(d);
  if (!b.n) return null;
  const arrets = b.taches.length + (b.panne ? 1 : 0), premier = arrets ? null : b.entreprise.find((e) => e.geste !== null) ?? null;
  return (
    <section className="c-en-bloc c-tr-bloque" aria-labelledby="tr-bloque">
      <div className="c-en-tete"><h2 id="tr-bloque">{titre(`${T}.b.titre`)}</h2></div>
      {arrets ? (
        <ul>
          {b.taches.map((t, k) => <Arret key={t.nom} cle={t.nom} nom={t.effet.replace(/\.$/, '')} etat={titre(t.arretee ? `${T}.b.arret` : `${T}.b.echec`)} sous={[t.titre, t.dit]} fiche={INCIDENT[t.nom] ?? 'service'} premier={k === 0} />)}
          {b.panne ? <Arret cle="panne" nom={b.panne.dit} dit={b.panne.suite} etat={titre(`${T}.b.panne`)} sous={[phrase(`${T}.b.panne_sous`)]} fiche="partenaire" premier={!b.taches.length} /> : null}
        </ul>
      ) : null}
      {b.entreprise.length ? (
        <div className="c-tr-groupe" data-groupe="entreprise">
          <h3>{titre(`${T}.b.entreprise`)} <span className="c-num">{entier(b.entreprise.length)}</span></h3>
          <p>{phrase(d.role === 'direction' ? `${T}.b.entreprise_sous` : `${T}.b.entreprise_sous_technique`)}</p>
          <LesEnvois envois={b.entreprise} premier={premier} faire={faire} />
        </div>
      ) : null}
    </section>
  );
}
// Ce qui n'a pas abouti et que le serveur réessaie : personne n'y est attendu, on peut seulement le presser.
function RepartSeul({ d, faire }: { d: Donnees; faire: (g: Geste) => void }) {
  const { seuls } = aDebloquer(d), pause = pauseDe(d, 'ttn');
  if (!seuls.length) return null;
  return (
    <section className="c-en-bloc c-tr-groupe" data-groupe="seuls" aria-labelledby="tr-seuls">
      <div className="c-en-tete"><h2 id="tr-seuls">{titre(`${T}.b.seuls`)}</h2><p className="c-num">{entier(seuls.length)}</p></div>
      <p>{pause ? phrase(`${T}.b.seuls_pause`, { jusqua: jusqua(pause.jusquAu, d.aujourdhui) }) : phrase(`${T}.b.seuls_sous`)}</p>
      <LesEnvois envois={seuls} premier={null} faire={faire} />
    </section>
  );
}

// ── Chez qui ça part ─────────────────────────────────────────────────────────────────────────────────
// Une ligne par partenaire que ce serveur emploie : aujourd'hui, ses quatorze jours (ou ses vingt-quatre heures), son état, et sa pause.
function LesBarres({ barres, nom, vue }: { barres: readonly Barre[]; nom: string; vue: Vue }) {
  const haut = Math.max(1, ...barres.map((b) => b.n));
  return (
    <div className={`c-tr-barres${vue === 'heures' ? ' c-tr-barres-24' : ''}`} role="img" aria-label={dire(vue === 'heures' ? `${T}.p.barres_heures` : `${T}.p.barres`, { nom, n: entier(barres.reduce((x, b) => x + b.n, 0)) })}>
      {barres.map((b) => (
        <span key={b.cle} className="c-tr-barre" title={`${vue === 'heures' ? heureDe(b.quand) : jourCourt(b.quand)} : ${entier(b.n)}`}>
          <span className="c-tr-barre-bon" style={{ height: `${b.n ? Math.max(4, Math.round(((b.n - b.refus) / haut) * 100)) : 2}%` }} />
          {b.refus ? <span className="c-tr-barre-refus" style={{ height: `${Math.max(10, Math.round((b.refus / haut) * 100))}%` }} /> : null}
        </span>
      ))}
    </div>
  );
}
function UnPartenaire({ p, d, vue, faire }: { p: LigneDePartenaire; d: Donnees; vue: Vue; faire: (g: Geste) => void }) {
  const nom = dire(`${T}.p.${p.id}.nom`), pause = p.pause, enPause = (x: LigneDePartenaire['id']): x is Pausable => (d.pausables as string[]).includes(x);
  return (
    <li className="c-tr-par" data-partenaire={p.id} data-ton={p.ton}>
      <p className="c-tr-par-nom"><b>{p.nom}</b><span>{p.quoi}</span></p>
      <p className="c-tr-par-n"><b className="c-num">{entier(p.n)}</b> <span>{dire(`${T}.p.aujourdhui`, { unite: p.unite })}</span></p>
      <div className="c-tr-par-barres"><LesBarres barres={p.barres} nom={p.nom} vue={vue} /><p><span>{p.total}</span>{p.refus ? <> <span className="c-tr-refus">{p.refus}</span></> : null}</p></div>
      <div className="c-tr-par-etat">
        <span className={`c-au-ou c-au-ou-${p.ton}`}>{p.etat}</span>
        {pause ? <p>{maj(dire(`${T}.pz.par`, { par: pause.par }))} : <span data-donnee>{cite(pause.motif)}</span></p> : p.reponse ? <p>{maj(p.reponse)}</p> : null}
        {pause ? <Bouton petit onClick={() => faire({ sorte: 'reprendre', pause })} etiquette={titre(`${T}.pz.reprendre_aria`, { nom })}>{titre(`${T}.pz.reprendre`)}</Bouton>
          : enPause(p.id) && p.ton !== 'calme' ? <button type="button" className="c-lien-bouton" aria-label={titre(`${T}.pz.mettre_aria`, { nom })} onClick={() => faire({ sorte: 'pause', partenaire: p.id as Pausable })}>{titre(`${T}.pz.mettre`)}</button> : null}
      </div>
    </li>
  );
}
function ChezQui({ d, faire }: { d: Donnees; faire: (g: Geste) => void }) {
  const [vue, setVue] = useState<Vue>('jours');
  const { lignes, sans } = lesPartenaires(d, vue);
  return (
    <section className="c-en-bloc c-tr-chez" aria-labelledby="tr-chez">
      <div className="c-en-tete">
        <h2 id="tr-chez">{titre(`${T}.p.titre`)}</h2>
        <div className="c-segments" role="group" aria-label={titre(`${T}.p.vue`)}>
          {(['jours', 'heures'] as const).map((v) => <button key={v} type="button" className="c-pilule" aria-pressed={vue === v} onClick={() => setVue(v)}>{titre(`${T}.p.vue_${v}`)}</button>)}
        </div>
      </div>
      {lignes.length ? <ul>{lignes.map((p) => <UnPartenaire key={p.id} p={p} d={d} vue={vue} faire={faire} />)}</ul> : null}
      {sans.length ? <p className="c-tr-note">{phrase(`${T}.p.sans`, { liste: sans.join(', ') })}</p> : null}
    </section>
  );
}

// ── Ce que le serveur fait tout seul ────────────────────────────────────────────────────────────────────
// Une tâche arrêtée est déjà en tête, avec ce qu'elle empêche ; ici, celles qui ont refusé quelque chose, puis toutes d'un geste.
const UneTache = ({ t }: { t: Tache }) => (
  <li className="c-tr-tache" data-tache={t.nom} data-ton={t.ton}><span className={`c-pn-etat c-pn-etat-${t.ton}`}>{t.titre}</span> <span className="c-tr-tache-dit">{t.dit}</span> <span className="c-tr-rythme">{maj(t.rythme)}</span></li>
);
function ToutSeul({ d }: { d: Donnees }) {
  const [toutes, setToutes] = useState(false);
  const l = lesTaches(d), vues = toutes ? l : l.filter((t) => t.ton === 'attend');
  return (
    <section className="c-en-bloc c-tr-seul" aria-labelledby="tr-seul">
      <div className="c-en-tete"><h2 id="tr-seul">{titre(`${T}.t.titre`)}</h2><p><b>{tachesEnMots(l)}</b></p></div>
      {vues.length ? <ul>{vues.map((t) => <UneTache key={t.nom} t={t} />)}</ul> : null}
      <p className="c-vs-suite">
        <button type="button" className="c-lien-bouton" aria-expanded={toutes} onClick={() => setToutes(!toutes)}>{toutes ? titre(`${T}.t.cacher`) : maj(dire(`${T}.t.voir`, { n: l.length }))}</button>
        <a href="#/service/sauvegardes">{titre(`${T}.t.sauvegardes`)}</a>
      </p>
    </section>
  );
}

// ── À côté : depuis minuit, et ce qui ne part pas encore d'ici ──────────────────────────────────────────────────────────
function Cote({ d }: { d: Donnees }) {
  const jour = depuisMinuit(d);
  return (
    <>
      <section className="c-au-carte c-tr-minuit" aria-labelledby="tr-minuit">
        <div className="c-au-carte-tete"><h2 id="tr-minuit">{titre(`${T}.k.titre`)}</h2></div>
        <dl>
          <div><dt>{titre(`${T}.k.envois`)}</dt><dd>{entier(jour.n)}</dd></div>
          <div><dt>{titre(`${T}.k.refuses`)}</dt><dd>{entier(jour.refus)}</dd></div>
          {d.branches.ttn ? <div><dt>{titre(pauseDe(d, 'ttn') ? `${T}.k.file_pause` : `${T}.k.file`)}</dt><dd>{entier(d.ttn.enFile)}</dd></div> : null}
        </dl>
        <p className="c-au-note">{phrase(`${T}.k.note`)}</p>
      </section>
      {d.sansTrace.length ? (
        <section className="c-au-carte c-tr-pas-ici" aria-labelledby="tr-pas-ici">
          <div className="c-au-carte-tete"><h2 id="tr-pas-ici">{titre(`${T}.k.pas_ici`)}</h2></div>
          <p>{phrase(`${T}.p.sans_trace`, { liste: d.sansTrace.map((x) => dire(`${T}.p.st.${x}`)).join(', ') })}</p>
        </section>
      ) : null}
    </>
  );
}

// ── La pause d'un partenaire (0145, C69) ────────────────────────────────────────────────────────────────────────────
type GestePause = { sorte: 'pause'; partenaire: Pausable } | { sorte: 'reprendre'; pause: Pause };
// `heures`, `motif` : posée d'un incident, elle arrive avec la durée touchée et ce qui la demande.
export function FenetrePause({ partenaire, durees, aujourdhui, heures: demandees, motif: pourquoi = '', fermer, fait }: { partenaire: Pausable; durees: number[]; aujourdhui: string; heures?: number; motif?: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [heures, setHeures] = useState(demandees ?? durees[0] ?? 1);
  const [motif, setMotif] = useState(pourquoi);
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const nom = dire(`${T}.p.${partenaire}.nom`);
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = await api<{ jusquAu: string }>('POST', '/console/service/travaux/pauses', { partenaire, heures, motif: motif.trim() });
        if (!res) return;
        if (res.statut === 201) { toast(phrase(`${T}.pz.fait`, { nom, jusqua: jusqua(res.corps.jusquAu, aujourdhui) })); fait(); return; }
        setRefus(refusDe(res));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${T}.pz.titre`, { nom })} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${T}.pz.bouton`)}</Bouton>
      </>}>
      <div className="c-champ">
        <span className="c-champ-libelle" id="tr-pause-duree">{titre(`${T}.pz.duree`)}</span>
        <div className="c-pilules c-in-pilules" role="group" aria-labelledby="tr-pause-duree">
          {durees.map((h) => (
            <button key={h} type="button" className="c-pilule" aria-pressed={heures === h} onClick={() => setHeures(h)}>{maj(dire(h === 24 ? `${T}.pz.un_jour` : h === 1 ? `${T}.pz.une_heure` : `${T}.pz.heures`, { n: h }))}</button>
          ))}
        </div>
      </div>
      <Alerte ton="attention"><span>{phrase(`${T}.pz.avertir.${partenaire}`)}</span></Alerte>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((x) => <li key={x}>{phrase(`${T}.pz.${partenaire}.${x}`)}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${T}.pz.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}
export function FenetreReprendrePause({ pause, aujourdhui, fermer, fait }: { pause: Pick<Pause, 'id' | 'partenaire' | 'jusquAu'>; aujourdhui: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const nom = dire(`${T}.p.${pause.partenaire}.nom`);
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', `/console/service/travaux/pauses/${pause.id}/reprendre`, { motif: motif.trim() });
        if (!res) return;
        if (res.statut === 200) { toast(phrase(`${T}.pz.repris`, { nom })); fait(); return; }
        setRefus(refusDe(res));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${T}.pz.reprendre_titre`, { nom })} sous={maj(dire(`${T}.pz.depuis`, { jusqua: jusqua(pause.jusquAu, aujourdhui) }))} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${T}.pz.reprendre_bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul><li>{phrase(`${T}.pz.r.${pause.partenaire}`)}</li><li>{phrase(`${T}.pz.r.journal`)}</li></ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} premier />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Reprendre un envoi arrêté sur une panne (0115) ────────────────────────────────────────────────────────────
function FenetreReprendre({ r, aujourdhui, fermer, fait }: { r: ARegarder; aujourdhui: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', `/console/service/travaux/envois/${r.cle}/reprendre`, { motif: motif.trim() });
        if (!res) return;
        if (res.statut === 200) { toast(phrase(`${T}.g.fait`)); fait(); return; }
        setRefus(refusDe(res));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${T}.g.titre`)} sous={`${titre(`${T}.g.quoi.${r.sorte}`)} · ${r.cle}`} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${T}.g.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((x) => <li key={x}>{phrase(`${T}.g.${x}`, { quand: r.prochain ? quand(r.prochain, aujourdhui) : '' })}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${T}.g.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} premier />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── L'écran ───────────────────────────────────────────────────────────────────────────────────────
export function Travaux() {
  const [l, relire] = useLecture<Donnees>('/console/service/travaux', 'service-travaux');
  useRelireTantQueRegarde(relire);
  const [geste, setGeste] = useState<Geste | null>(null);
  const d = l.etat === 'lu' ? l.donnees : null, etat = d ? etatDesTravaux(d) : null;
  const fermer = () => setGeste(null), fait = () => { setGeste(null); relire(); };
  return (
    <div className="c-au c-vs c-tr">
      <section className="c-au-fil">
        <EnteteService vue="travaux" d={d} relire={relire} occupe={l.etat === 'lu' && l.enCours} dit={etat ? <p className="c-vs-etat"><span className={`c-au-ou c-au-ou-${etat.ton}`}>{etat.dit}</span> <span>{etat.suite}</span></p> : null} />
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d ? <><ADebloquer d={d} faire={setGeste} /><RepartSeul d={d} faire={setGeste} /><ChezQui d={d} faire={setGeste} /><ToutSeul d={d} /></> : null}
      </section>
      <aside className="c-au-cote">{d ? <Cote d={d} /> : null}</aside>
      {d && geste?.sorte === 'pause' ? <FenetrePause partenaire={geste.partenaire} durees={d.dureesPause} aujourdhui={d.aujourdhui} fermer={fermer} fait={fait} /> : null}
      {d && geste?.sorte === 'reprendre' ? <FenetreReprendrePause pause={geste.pause} aujourdhui={d.aujourdhui} fermer={fermer} fait={fait} /> : null}
      {d && geste?.sorte === 'envoi' ? <FenetreReprendre r={geste.r} aujourdhui={d.aujourdhui} fermer={fermer} fait={fait} /> : null}
      {geste?.sorte === 'prevenir' && geste.r.entreprise ? <EcrireAuContact client={geste.r.entreprise} contexte="envoi" valeurs={{ quoi: dire(`${T}.g.quoi.${geste.r.sorte}`), cle: geste.r.cle }} fermer={fermer} fait={fermer} /> : null}
    </div>
  );
}
