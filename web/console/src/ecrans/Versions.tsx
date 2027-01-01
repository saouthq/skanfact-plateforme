// « Toutes les versions » (10 § 2.8 ; serveur/console/routes.ts, GET /console/service/versions ; ../mises-en-ligne.ts, les mots ; docs/console.md C27, C64 et
// § 1.390.526). Ce qui compte d'abord (celle en ligne, celle d'avant, la prochaine) est dans « Versions et modules » (VersionsEtModules.tsx) ; ici, le détail, dans
// l'ordre où on se pose les questions : quelqu'un est-il attendu ; qu'est-ce qui s'est mis en ligne, et qu'est-ce que ça a changé ; qui a donné une consigne ; et le
// serveur est-il tenu. Quatre règles :
//   - une mise en ligne et son effet sont UNE ligne : ce qui est pire qu'avec celle d'avant se lit là où l'on peut revenir en arrière ;
//   - « à regarder » ne compte que ce qui attend quelqu'un : un gel est une décision, une tâche ratée puis reprise par une autre n'est plus à régler ;
//   - revenir en arrière ne fait pas reculer la base : la fenêtre dit combien de fois elle a changé depuis ;
//   - rien n'est inventé : ce que le serveur ne sait pas (une version d'avant ses mesures, l'état qu'il n'a pas écrit) se tait ou se dit.
import { Fragment, useState } from 'react';
import { cite, dire, enPhrase, maj, phrase, selon, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { entier } from '../nombres.ts';
import { aQuelleHeure, jusqua } from '../temps.ts';
import { nomDeVersion } from '../version.ts';
import { Alerte, Bouton, Choix, Dialogue, Icone, Lien, toast, Zone, type NomIcone } from '../ui.tsx';
import {
  changementsDepuis, etatDesVersions, gelEnCours, lEntretien, lesConsignes, leServeur, lesEtapes, lesMisesEnLigne, lesQuelles, lesRegards, rienNAttend, uneTache,
  type Geste, type MiseEnLigne, type Regard, type SorteDeRegard, type Versions as LesVersions,
} from '../mises-en-ligne.ts';
import { Commande } from './Alertes.tsx';
import { EnteteService, useRelireTantQueRegarde, type AlertesEnCours, type Veille } from './Service.tsx';

const K = 'console.ecran.service';
const V = `${K}.ve`;
export type Donnees = LesVersions & { veille: Veille; alertesEnCours: AlertesEnCours };
type Faire = (g: Geste) => void;

// ── À regarder ─────────────────────────────────────────────────────────────────────────────────────
// Le premier geste seul porte le bouton principal. Ce qu'on ne peut pas faire d'ici n'a pas de bouton : la phrase dit quoi faire.
const ICONES: Record<SorteDeRegard, NomIcone> = { silence: 'horloge', echec: 'alerte', consignes: 'journal', pire: 'alerte', tache: 'reglages', redemarrage: 'serveur' };
function LeGeste({ x, premier, d, faire }: { x: Regard; premier: boolean; d: Donnees; faire: Faire }) {
  const g = x.geste, ton = premier ? 'principal' as const : 'secondaire' as const;
  if (!g) return null;
  if (g.sorte === 'revenir') return <Bouton petit ton={ton} icone="retour" onClick={() => faire(g)}>{titre(`${V}.a.revenir`, { version: nomDeVersion(g.version, d.numeros) })}</Bouton>;
  return <Lien petit ton={ton} href={g.sorte === 'alerte' ? '#/service/incidents?sujet=alerte' : '#/service/incidents?vue=preparer'}>{titre(g.sorte === 'alerte' ? `${V}.a.voir_alerte` : `${V}.a.maintenance`)}</Lien>;
}
function ARegarder({ d, faire }: { d: Donnees; faire: Faire }) {
  const l = lesRegards(d), premier = l.find((x) => x.geste !== null) ?? null;
  if (!l.length) return null;
  return (
    <section className="c-en-bloc c-ve-regards" aria-labelledby="ve-regards">
      <div className="c-en-tete"><h2 id="ve-regards">{titre(`${V}.a.titre`)}</h2></div>
      <ul>
        {l.map((x) => (
          <li key={x.cle} className="c-vs-sujet" data-regard={x.sorte}>
            <span className={`c-ligne-icone${x.ton === 'mal' ? ' c-urgent' : ''}`} aria-hidden="true"><Icone nom={ICONES[x.sorte]} /></span>
            <div className="c-vs-sujet-texte">
              <b>{x.nom}</b>
              <p>{x.dit}</p>
              {x.faits.length ? <p className="c-vs-sujet-sous">{x.faits.map((f) => <span key={f}>{f}</span>)}</p> : null}
              {x.message ? <p className="c-ve-message c-mono" data-donnee>{x.message}</p> : null}
              {x.sorte === 'redemarrage' ? <Commande code="sudo reboot" /> : null}
            </div>
            <LeGeste x={x} premier={x === premier} d={d} faire={faire} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Les mises en ligne, et ce que chacune a changé ───────────────────────────────────────────────────────────────────────
const PREMIERES = 8;
function UneMiseEnLigne({ x, faire }: { x: MiseEnLigne; faire: Faire }) {
  return (
    <li className="c-ve-ligne" data-version={x.version} data-ligne={x.enLigne ? 'en-ligne' : x.echouee ? 'echouee' : 'avant'}>
      <p className="c-ve-quoi">
        <span><b data-donnee title={x.version}>{x.nom}</b>{x.enLigne ? <> <span className="c-au-ou c-au-ou-bon">{titre(`${V}.h.en_ligne`)}</span></> : null}</span>
        {x.titre ? <span data-donnee>{x.titre}</span> : null}
      </p>
      <p className="c-ve-quand"><span>{x.le}</span>{x.duree ? <span>{maj(x.duree)}</span> : null}</p>
      <div className="c-ve-effet">
        {x.dit ? <p><span className={x.ton === 'calme' ? undefined : `c-au-ou c-au-ou-${x.ton}`}>{x.dit}</span></p> : null}
        {x.mesures.length ? <p className="c-ve-mesures">{x.mesures.map((m) => <Fragment key={m}><span>{m}</span> </Fragment>)}</p> : null}
        {x.incidents.map((i) => <p key={i.id}><a href={`#/service/incidents?sujet=${i.id}`}>{i.nom}</a>{'\u202f: '}<span data-donnee>{i.titre}</span></p>)}
        {x.faits.map((f) => <p key={f} className="c-ve-fait">{f}</p>)}
      </div>
      {x.revenir ? <button type="button" className="c-lien-bouton" aria-label={titre(`${V}.h.y_revenir_aria`, { version: x.nom })} onClick={() => faire({ sorte: 'revenir', version: x.version })}>{titre(`${V}.h.y_revenir`)}</button> : null}
    </li>
  );
}
function LesMisesEnLigne({ d, faire }: { d: Donnees; faire: Faire }) {
  const [toutes, setToutes] = useState(false);
  const l = lesMisesEnLigne(d);
  // Une seule de plus se montre, plutôt qu'un bouton pour elle.
  const plie = l.length > PREMIERES + 1, vues = plie && !toutes ? l.slice(0, PREMIERES) : l;
  return (
    <section className="c-en-bloc c-ve-histoire" aria-labelledby="ve-histoire">
      <div className="c-en-tete"><h2 id="ve-histoire">{titre(`${V}.h.titre`)}</h2>{l.length ? <p>{lesQuelles(d)}</p> : null}</div>
      {l.length ? <ul>{vues.map((x) => <UneMiseEnLigne key={x.cle} x={x} faire={faire} />)}</ul> : <p className="c-ve-note c-ve-rien">{phrase(`${V}.h.vide`)}</p>}
      {plie ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" aria-expanded={toutes} onClick={() => setToutes(!toutes)}>{titre(toutes ? `${V}.h.moins` : `${V}.h.autres`, { n: entier(l.length - PREMIERES) })}</button></p> : null}
    </section>
  );
}

// ── Les consignes ─────────────────────────────────────────────────────────────────────────────────────
// Geler, retenir, revenir : qui l'a demandé, pourquoi, et ce qui en a été fait. Sans consigne, la partie n'existe pas.
const CONSIGNES = 5;
function LesConsignes({ d, faire }: { d: Donnees; faire: Faire }) {
  const [toutes, setToutes] = useState(false);
  const l = lesConsignes(d), lues = d.suiveur?.consignesLues;
  if (!l.length) return null;
  const plie = l.length > CONSIGNES + 1, vues = plie && !toutes ? l.slice(0, CONSIGNES) : l;
  return (
    <section className="c-en-bloc c-ve-consignes" aria-labelledby="ve-consignes">
      <div className="c-en-tete"><h2 id="ve-consignes">{titre(`${V}.c.titre`)}</h2><p>{phrase(lues ? `${V}.c.lues` : `${V}.c.pas_lues`, { heure: lues ? aQuelleHeure(lues, d.aujourdhui) : '' })}</p></div>
      <ul>
        {vues.map((x) => (
          <li key={x.c.id} className="c-ve-consigne" data-consigne={x.c.sorte} data-tient={x.leve || undefined}>
            <div className="c-ve-effet">
              <p><b>{x.nom}</b> <span className={`c-au-ou c-au-ou-${x.ton}`}>{x.etat}</span></p>
              <p data-donnee>{cite(x.c.motif)}</p>
              <p className="c-ve-mesures">{x.faits.map((f) => <Fragment key={f}><span>{f}</span> </Fragment>)}</p>
            </div>
            {x.leve ? <Bouton petit onClick={() => faire({ sorte: 'lever', consigne: x.c })} etiquette={`${titre(`${V}.c.lever`)} ${x.nom}`}>{titre(`${V}.c.lever`)}</Bouton> : null}
          </li>
        ))}
      </ul>
      {plie ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" aria-expanded={toutes} onClick={() => setToutes(!toutes)}>{titre(toutes ? `${V}.h.moins` : `${V}.h.autres`, { n: entier(l.length - CONSIGNES) })}</button></p> : null}
    </section>
  );
}

// ── L'entretien du serveur ─────────────────────────────────────────────────────────────────────────────────
function LEntretien({ d }: { d: Donnees }) {
  const [vues, setVues] = useState(false);
  const x = lEntretien(d);
  return (
    <section className="c-en-bloc c-ve-entretien" aria-labelledby="ve-entretien">
      <div className="c-en-tete">
        <h2 id="ve-entretien">{titre(`${V}.t.titre`)}</h2>
        {x.taches.length ? <button type="button" className="c-lien-bouton" aria-expanded={vues} {...(vues ? { 'aria-controls': 've-taches' } : {})} onClick={() => setVues(!vues)}>{titre(vues ? `${V}.t.replier` : `${V}.t.voir`)}</button> : null}
      </div>
      <p className="c-ve-note">{x.dit}</p>
      {vues ? (
        <ul id="ve-taches">
          {x.taches.map((t) => {
            const e = uneTache(t, d.aujourdhui);
            return (
              <li key={t.nom} className="c-ve-tache" data-tache={t.etat}>
                <span className="c-mono">{t.numero}</span>
                <div><p data-donnee>{t.titre ? maj(t.titre) : t.nom}</p>{t.sortie && t.etat === 'echouee' ? <p className="c-ve-message c-mono" data-donnee>{t.sortie}</p> : null}</div>
                <span className={e.ton ? `c-au-ou c-au-ou-${e.ton}` : undefined}>{e.dit}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

// ── À côté : la prochaine version, et le serveur ─────────────────────────────────────────────────────────────────────────
function LaProchaine({ d, faire }: { d: Donnees; faire: Faire }) {
  const p = d.prochaine, s = d.suiveur, gel = gelEnCours(d), rien = rienNAttend(d);
  return (
    <section className="c-au-carte c-ve-prochaine" aria-labelledby="ve-prochaine">
      <div className="c-au-carte-tete"><h2 id="ve-prochaine">{titre(`${V}.p.titre`)}</h2></div>
      {!s ? <p>{phrase(`${V}.p.sans_suiveur`)}</p> : !p ? <><p>{rien.dit}</p>{rien.cherche ? <p className="c-au-note">{rien.cherche}</p> : null}</> : (
        <>
          <p className="c-ve-quoi"><b data-donnee title={p.version}>{nomDeVersion(p.version, d.numeros)}</b><span data-donnee>{p.titre}</span></p>
          <ol className="c-ve-etapes">{lesEtapes(p, s.verification, d.aujourdhui).map((e) => <li key={e.cle} data-etape={e.cle}><span className={`c-au-ou c-au-ou-${e.ton}`}>{e.dit}</span></li>)}</ol>
          {p.nombre > 1 ? <p className="c-au-note">{enPhrase(selon(p.nombre - 1, `${V}.p.plusieurs`, { n: entier(p.nombre - 1) }))}</p> : null}
        </>
      )}
      {s ? (
        <div className="c-ve-gestes">
          {p && p.etat !== 'retenue' ? <Bouton petit onClick={() => faire({ sorte: 'retenir', version: p.version })}>{titre(`${V}.p.retenir`)}</Bouton> : null}
          {gel ? <Bouton petit onClick={() => faire({ sorte: 'lever', consigne: gel })}>{titre(`${V}.b.lever_gel`)}</Bouton> : <Bouton petit onClick={() => faire({ sorte: 'geler' })}>{titre(`${V}.p.geler`)}</Bouton>}
        </div>
      ) : null}
    </section>
  );
}
function LeServeur({ d }: { d: Donnees }) {
  return (
    <section className="c-au-carte c-ve-serveur" aria-labelledby="ve-serveur">
      <div className="c-au-carte-tete"><h2 id="ve-serveur">{titre(`${V}.m.titre`)}</h2></div>
      <dl>{leServeur(d).map((f) => <div key={f.cle} data-fait={f.cle}><dt>{f.nom}</dt><dd {...(f.donnee ? { 'data-donnee': true } : {})}>{f.ton ? <span className={`c-au-ou c-au-ou-${f.ton}`}>{f.dit}</span> : f.dit}</dd></div>)}</dl>
    </section>
  );
}

// ── Les gestes ──────────────────────────────────────────────────────────────────────────────────────────────────────
const DUREES_GEL = ['2', '12', '24', '48', '72', '168', '336'] as const;
export function FenetreGeste({ g, d, fermer, fait }: { g: Geste; d: Donnees; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [heures, setHeures] = useState<string>('24');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const cle = g.sorte === 'lever' ? `lever_${g.consigne.sorte}` : g.sorte;
  const version = g.sorte === 'retenir' || g.sorte === 'revenir' ? g.version : g.sorte === 'lever' ? g.consigne.version : null;
  // Un retour ne fait pas reculer la base : combien de fois elle a changé depuis se dit avant le geste, pas après.
  const changements = g.sorte === 'revenir' ? changementsDepuis(g.version, d) : 0;
  const jusquAu = new Date(Date.parse(d.maintenant) + Number(heures) * 3_600_000).toISOString();
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((x) => x + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = g.sorte === 'geler' ? await api('POST', '/console/service/versions/geler', { jusquAu, motif: motif.trim() })
          : g.sorte === 'lever' ? await api('POST', `/console/service/versions/consignes/${g.consigne.id}/lever`, { motif: motif.trim() })
            : await api('POST', `/console/service/versions/${g.sorte}`, { version: g.version, motif: motif.trim() });
        if (!res) return;
        if (res.statut === 200 || res.statut === 201) { toast(phrase(`${V}.g.${cle}.fait`)); fait(); return; }
        setRefus(refusDe(res));
        if (res.corps.champ === 'motif') setFaute((x) => x + 1);
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const valeurs = { version: version ? nomDeVersion(version, d.numeros) : '', en_service: d.suiveur?.version ? nomDeVersion(d.suiveur.version, d.numeros) : '—', jusqua: jusqua(jusquAu, d.aujourdhui) };
  return (
    <Dialogue titre={titre(`${V}.g.${cle}.titre`, valeurs)} sous={version ? d.titres[version] ?? nomDeVersion(version, d.numeros) : undefined} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre(`${V}.g.${cle}.garder`, valeurs)}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${V}.g.${cle}.bouton`, valeurs)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre(`${K}.al.geste.ce_qui_va`)}</span>
        <ul>
          {['p1', 'p2', ...(changements ? [] : ['p3'])].map((p) => <li key={p}>{phrase(`${V}.g.${cle}.${p}`, valeurs)}</li>)}
          {changements ? <li>{enPhrase(selon(changements, `${V}.g.revenir.p3`))}</li> : null}
        </ul>
      </div>
      {g.sorte === 'geler' ? <Choix libelle={titre(`${V}.g.geler.duree`)} valeur={heures} changer={setHeures}
        options={DUREES_GEL.map((h) => ({ valeur: h, texte: dire(`${V}.g.geler.h${h}`) }))} /> : null}
      {/* Le refus reste jusqu'au clic suivant : effacé à la frappe, il ferait remonter le bouton sous le curseur. */}
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${V}.g.${cle}.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase(`${K}.al.geste.qui`, { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── L'écran ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function Versions() {
  const [l, relire] = useLecture<Donnees>('/console/service/versions', 'service-versions');
  useRelireTantQueRegarde(relire);
  const [geste, setGeste] = useState<Geste | null>(null);
  const d = l.etat === 'lu' ? l.donnees : null, etat = d ? etatDesVersions(d) : null;
  return (
    <div className="c-au c-vs c-ve">
      <section className="c-au-fil">
        <EnteteService vue="versions" d={d} relire={relire} occupe={l.etat === 'lu' && l.enCours} dit={etat ? <p className="c-vs-etat"><span className={`c-au-ou c-au-ou-${etat.ton}`}>{etat.dit}</span> <span>{etat.suite}</span></p> : null} />
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {/* Sans l'état du serveur, ni l'histoire ni l'entretien n'ont rien à dire : l'état, en haut, dit pourquoi, une fois. */}
        {d ? <><ARegarder d={d} faire={setGeste} />{d.suiveur ? <LesMisesEnLigne d={d} faire={setGeste} /> : null}<LesConsignes d={d} faire={setGeste} />{d.suiveur ? <LEntretien d={d} /> : null}</> : null}
      </section>
      <aside className="c-au-cote">{d ? <><LaProchaine d={d} faire={setGeste} /><LeServeur d={d} /></> : null}</aside>
      {geste && d ? <FenetreGeste g={geste} d={d} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} /> : null}
    </div>
  );
}
