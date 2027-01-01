// Les appareils qui ont ouvert la console (0114, l'audit F09 ; docs/console.md C38 et § 1.390.529) : « Où ton compte est ouvert », dans Ton compte, et la fenêtre que la
// direction ouvre depuis l'équipe. Fermer une session, oublier un appareil : la direction pour chacun, chacun pour lui-même ; avec son motif, au journal. Jamais un mot de
// passe, un code ni une adresse : l'appareil et ses dates.
import { useState } from 'react';
import { dire, phrase, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture, type Lecture } from '../contexte.ts';
import { heureDe, jourCourt, jourDe, quand } from '../temps.ts';
import { APPAREILS_MONTRES, tesAppareils, type AppareilLu, type Appareils, type SessionLue } from '../ton-compte.ts';
import { Alerte, Bouton, Dialogue, Icone, Puce, toast, Zone } from '../ui.tsx';

const A = 'console.ecran.equipe.ap';
type Geste = { sorte: 'fermer'; s: SessionLue; a: AppareilLu } | { sorte: 'oublier'; a: AppareilLu };

// Un seul motif, et ce qui va se passer, dit à la personne elle-même quand c'est le sien (`autre` : le nom du membre, sinon). Celui d'où l'on est : on sort, la fenêtre
// le dit avant le geste, et l'entrée après.
function FenetreAppareil({ g, autre, fermer, fait }: { g: Geste; autre: string | null; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi, sortir } = useConsole();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const ici = g.sorte === 'fermer' ? g.s.celleCi : g.a.sessions.some((s) => s.celleCi);
  const points = [...(ici ? ['ici'] : []), ...(g.sorte === 'fermer' ? [autre ? 'f1' : 'f1_toi', autre ? 'f2' : 'toi'] : ['o1', 'o2', autre ? 'o3' : 'toi'])];
  const faire = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((x) => x + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = g.sorte === 'fermer' ? await api('POST', `/console/equipe/sessions/${g.s.id}/fermer`, { motif: motif.trim() })
          : await api('POST', `/console/equipe/appareils/${g.a.id}/oublier`, { motif: motif.trim() });
        if (!r) return;
        if (r.statut !== 200) { setRefus(refusDe(r)); return; }
        if (ici) { sortir(phrase(`${A}.sorti`)); return; }
        toast(phrase(g.sorte === 'fermer' ? `${A}.ferme_fait` : `${A}.oublie_fait`, { appareil: g.a.nom }));
        fait();
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(g.sorte === 'fermer' ? `${A}.fermer_titre` : `${A}.oublier_titre`, { appareil: g.a.nom })} titreDonnee {...(autre ? { sous: autre, sousDonnee: true } : {})} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton={g.sorte === 'oublier' ? 'danger' : 'principal'} occupe={occupe} onClick={faire}>{titre(g.sorte === 'fermer' ? `${A}.fermer_bouton` : `${A}.oublier_bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{points.map((x) => <li key={x}>{phrase(`${A}.${x}`)}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase('console.ecran.equipe.motif_aide')} valeur={motif} changer={setMotif} premier faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Ton compte : où il est ouvert ───────────────────────────────────────────────────────────────────────────────────
// Celui-ci d'abord, et ce qui est ouvert ailleurs en ce moment ; les autres se replient. Un appareil oublié n'a plus de geste.
export function TesAppareils({ lu, relire }: { lu: Lecture<Appareils>; relire: () => void }) {
  const [g, setG] = useState<Geste | null>(null);
  const [tous, setTous] = useState(false);
  const C = 'console.ecran.compte.ap', liste = lu.etat === 'lu' ? tesAppareils(lu.donnees.appareils, lu.donnees.aujourdhui) : [];
  // Une ligne de plus ne se cache pas : la voir coûterait un clic pour rien.
  const repli = liste.length > APPAREILS_MONTRES + 1, montres = repli && !tous ? liste.slice(0, APPAREILS_MONTRES) : liste;
  return (
    <section className="c-en-bloc c-cp-appareils" aria-labelledby="cp-appareils">
      <div className="c-en-tete"><h2 id="cp-appareils">{titre(`${C}.titre`)}</h2><p>{phrase(`${C}.sous`)}</p></div>
      {lu.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{lu.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
      {lu.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
      <ul>
        {montres.map((x) => (
          <li key={x.lu.id} className="c-vs-sujet" data-etat={x.etat ?? 'ferme'}>
            <span className="c-ligne-icone" aria-hidden="true"><Icone nom={x.icone} taille={17} /></span>
            <div className="c-vs-sujet-texte">
              <p><b data-donnee>{x.lu.nom}</b>{x.etat === 'ici' || x.etat === 'ouvert' ? <> <span className={`c-au-ou c-au-ou-${x.etat === 'ici' ? 'bon' : 'calme'}`}>{titre(`${C}.etat.${x.etat}`)}</span></> : null}</p>
              <p className="c-vs-sujet-sous">{x.dit.map((d) => <span key={d}>{d}</span>)}</p>
              {x.autres.map((s) => (
                <p key={s.lue.id} className="c-vs-sujet-sous c-cp-session"><span>{s.dit}</span>
                  <button type="button" className="c-lien-bouton" onClick={() => setG({ sorte: 'fermer', s: s.lue, a: x.lu })}>{titre(`${A}.fermer`)}</button></p>
              ))}
            </div>
            {x.etat === 'oublie' ? null : <button type="button" className="c-lien-bouton" aria-label={titre(`${C}.oublier_aria`, { appareil: x.lu.nom })} onClick={() => setG({ sorte: 'oublier', a: x.lu })}>{titre(`${C}.oublier`)}</button>}
          </li>
        ))}
      </ul>
      {repli ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" onClick={() => setTous(!tous)}>{tous ? titre(`${C}.moins`) : titre(`${C}.autres`, { n: liste.length - APPAREILS_MONTRES })}</button></p> : null}
      {g ? <FenetreAppareil g={g} autre={null} fermer={() => setG(null)} fait={() => { setG(null); relire(); }} /> : null}
    </section>
  );
}

// ── L'équipe : ceux d'un membre, dans une fenêtre ───────────────────────────────────────────────────────────────────
export function SesAppareils({ membre, fermer }: { membre: { utilisateur: string; nom: string }; fermer: () => void }) {
  const [l, relire] = useLecture<Appareils>(`/console/equipe/${membre.utilisateur}/appareils`);
  const [g, setG] = useState<Geste | null>(null);
  const lu = l.etat === 'lu' ? l.donnees : null, nom = lu?.membre.nom ?? membre.nom;
  const date = (x: string) => `${jourCourt(jourDe(x))}, ${heureDe(x)}`;
  if (g) return <FenetreAppareil g={g} autre={lu?.membre.moi ? null : nom} fermer={() => setG(null)} fait={() => { setG(null); relire(); }} />;
  return (
    <Dialogue titre={titre(lu?.membre.moi ? 'console.ecran.equipe.mes_appareils' : `${A}.titre`)} sous={nom} sousDonnee fermer={fermer}
      pied={<Bouton ferme onClick={fermer}>{titre('console.ecran.fermer')}</Bouton>}>
      {l.etat === 'panne' ? <Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte> : null}
      {l.etat === 'lecture' ? <p className="c-attente">{titre('console.ecran.lecture')}</p> : null}
      {lu && lu.appareils.length === 0 ? <p className="c-attente">{phrase(`${A}.aucun`)}</p> : null}
      {lu ? (
        <ul className="c-eq-appareils">
          {lu.appareils.map((a) => {
            const reconnu = !a.oublieLe && a.reconnuJusquAu && Date.parse(a.reconnuJusquAu) > Date.now();
            return (
              <li key={a.id} className={a.oublieLe ? 'c-eq-appareil-oublie' : undefined}>
                <div className="c-eq-appareil-tete">
                  <span className="c-texte">
                    <b data-donnee>{a.nom}</b>
                    <span className="c-sous">{titre(`${A}.type.${a.type === 'telephone' || a.type === 'bureau' ? a.type : 'navigateur'}`)}{' · '}
                      {a.oublieLe ? dire(`${A}.oublie_le`, { le: date(a.oublieLe) })
                        : reconnu && a.reconnuJusquAu ? dire(`${A}.reconnu`, { le: jourCourt(jourDe(a.reconnuJusquAu)) }) : dire(`${A}.plus_reconnu`)}</span>
                    <span className="c-sous">{titre(`${A}.vu`, { premier: jourCourt(jourDe(a.premierVu)), dernier: a.dernierVu ? quand(a.dernierVu, lu.aujourdhui) : dire('console.ecran.temps.jamais') })}</span>
                  </span>
                  {a.oublieLe ? <Puce ton="hors">{dire(`${A}.oublie`)}</Puce>
                    : <Bouton petit onClick={() => setG({ sorte: 'oublier', a })}>{titre(`${A}.oublier`)}</Bouton>}
                </div>
                {a.sessions.length ? (
                  <ul className="c-eq-sessions">
                    {a.sessions.map((s) => (
                      <li key={s.id}>
                        <span className="c-texte">
                          <b>{s.celleCi ? titre(`${A}.celle_ci`) : titre(`${A}.session`)}</b>
                          <span className="c-sous">{titre(`${A}.session_dates`, { ouverte: date(s.ouverteLe), activite: quand(s.derniereActivite, lu.aujourdhui) })}</span>
                        </span>
                        <Bouton petit onClick={() => setG({ sorte: 'fermer', s, a })}>{titre(`${A}.fermer`)}</Bouton>
                      </li>
                    ))}
                  </ul>
                ) : !a.oublieLe ? <p className="c-sous c-eq-sessions-aucune">{titre(`${A}.aucune_session`)}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="c-sous">{phrase(`${A}.note`)}</p>
    </Dialogue>
  );
}
