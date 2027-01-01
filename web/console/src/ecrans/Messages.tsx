// « Messages aux clients » (docs/console.md C28, C43, C63 et § 1.390.528 ; ../messages.ts, les mots) : le message affiché en haut de l'application des clients, et les
// nouveautés qu'on allume d'abord pour quelques-uns. La direction écrit ; le support lit, pour répondre à un client qui en parle.
// La page répond à « que lisent les clients en ce moment ? » : le bandeau tel qu'ils le voient, pour qui, jusqu'à quand, et dans combien d'entreprises il a été vu. Quand une
// lecture seule du site passe devant lui, c'est elle qu'elle montre : un message posé que personne ne lit se croyait lu. En dessous, ce qu'on leur a déjà dit, à reprendre.
import { useEffect, useState, type ReactNode } from 'react';
import { dire, enPhrase, maj, phrase, selon, titre, cite } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture, type Lecture } from '../contexte.ts';
import { entier } from '../nombres.ts';
import { Alerte, Bouton, Champ, Choix, Dialogue, toast, Zone } from '../ui.tsx';
import { apercuEnCours, apercuPrevue, parQui, type Lectures, type UneLecture } from '../pilotage.ts';
import { PUBLICS, type Allumee, type Donnees, type EtatNouveaute, type Message, type Public } from '../reglages.ts';
import {
  brouillonDe, ceQuiVaSePasser, etatDesMessages, etatNouveaute, joursAVenir, jusquAu, lectureDevant, lesFaitsDuMessage, lesPasses, lesPublics, nomDuPublic, premierJour, refusDuMessage,
  type Brouillon,
} from '../messages.ts';
import { useRelireTantQueRegarde } from './Service.tsx';

const M = 'console.ecran.messages';

// Le bandeau, comme dans l'application des clients (web/public/plateforme/message.js) : sa sorte en pastille, son texte, et « Plus tard » quand il se cache.
function Bandeau({ sorte, texte, suite }: { sorte: Message['sorte'] | 'lecture' | 'lecture_prevue'; texte: string; suite?: string | null }) {
  return (
    <div className={`c-ms-bandeau c-ms-bandeau-${sorte}`} role="note">
      <span className="c-ms-sorte">{titre(`${M}.sorte.${sorte}`)}</span>
      <span className="c-ms-texte" {...(sorte === 'lecture' || sorte === 'lecture_prevue' ? {} : { 'data-donnee': true })}>{texte}{suite ? <> <span data-donnee>{suite}</span></> : null}</span>
      {sorte === 'lecture' ? null : <span className="c-ms-plus-tard" aria-hidden="true">{titre(`${M}.plus_tard`)}</span>}
    </div>
  );
}
function LaLectureSeule({ l, maintenant }: { l: UneLecture; maintenant: string }) {
  const enCours = Date.parse(l.debut) <= Date.parse(maintenant);
  return <Bandeau sorte={enCours ? 'lecture' : 'lecture_prevue'} texte={enCours ? apercuEnCours(l.fin, maintenant) : apercuPrevue(l.debut, l.fin, maintenant)} suite={l.message} />;
}

// ── Les fenêtres ──────────────────────────────────────────────────────────────────────────────────────────────
type UnGeste = { sorte: 'retirer'; m: Message } | { sorte: 'allumer' | 'ouvrir' | 'refermer'; n: EtatNouveaute } | { sorte: 'eteindre'; n: EtatNouveaute; a: Allumee };
type Ouverte = { sorte: 'ecrire'; depuis: Message | null; corriger: boolean } | UnGeste;
type Suite = { fermer: () => void; fait: () => void };

// Écrire, corriger, reprendre : ce qu'ils liront d'abord, et leur bandeau juste dessous ; puis à qui, quels jours, et ce qui va se passer.
function FenetreMessage({ depuis, corriger, d, l, fermer, fait }: { depuis: Message | null; corriger: boolean; d: Donnees; l: Lectures | null } & Suite) {
  const api = useApi();
  const { moi } = useConsole();
  const [depart] = useState(() => brouillonDe(depuis, corriger, d.aujourdhui));
  const [b, setB] = useState<Brouillon>(depart);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const refuser = (champ: string, dit: string) => { setRefus(dit); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const prevu = b.du > d.aujourdhui;
  // Le corriger sans rien changer le remplacerait par lui-même : ceux qui l'ont caché le reverraient pour rien.
  const pareil = corriger && (['sorte', 'texte', 'du', 'au', 'cible'] as const).every((x) => b[x].trim() === depart[x].trim());
  const faire = () => {
    const non = refusDuMessage(b, d.aujourdhui);
    if (non) { refuser(non.champ, non.motif); return; }
    if (motif.trim().length < 3) { refuser('motif', phrase('console.ecran.geste.motif_court')); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/reglages/messages', { ...b, texte: b.texte.trim(), motif: motif.trim() });
        if (!r) return;
        if (r.statut === 201 || r.statut === 200) {
          toast(prevu ? phrase(`${M}.g.fait_prevu`, { jours: joursAVenir(b.du, b.au, d.aujourdhui) }) : phrase(`${M}.g.fait`, { jusquau: jusquAu(b.au, d.aujourdhui) }));
          fait(); return;
        }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(corriger ? `${M}.g.titre_corriger` : `${M}.g.titre`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={pareil} onClick={faire}>{titre(prevu ? `${M}.g.bouton_prevu` : `${M}.g.bouton`)}</Bouton>
      </>}>
      <div {...(depuis ? { 'data-curseur': true } : {})}>
        <Zone libelle={titre(`${M}.g.texte`)} aide={phrase(`${M}.g.texte_aide`, { n: entier(b.texte.trim().length) })} valeur={b.texte} changer={(texte) => setB({ ...b, texte })} max={240} premier
          placeholder={dire(`${M}.g.exemple.${b.sorte}`)} {...fauteDe('texte')} />
      </div>
      <div className="c-ms-apercu">
        <span className="c-champ-libelle">{titre(`${M}.g.apercu`)}</span>
        <Bandeau sorte={b.sorte} texte={b.texte.trim() || '…'} />
      </div>
      <fieldset className="c-mod-segment">
        <legend className="c-champ-libelle">{titre(`${M}.g.sorte`)}</legend>
        {(['nouveaute', 'maintenance'] as const).map((s) => (
          <label key={s} className={b.sorte === s ? 'c-mod-seg-on' : ''}><input type="radio" name="sorte-message" checked={b.sorte === s} onChange={() => setB({ ...b, sorte: s })} />{titre(`${M}.sorte.${s}`)}</label>
        ))}
      </fieldset>
      {/* À qui (0139, C63) : chaque public dit combien d'entreprises il atteint aujourd'hui, avant le geste. */}
      <Choix libelle={titre(`${M}.g.qui`)} valeur={b.cible} changer={(v) => setB({ ...b, cible: PUBLICS.find((x) => x === v) ?? 'tous' })}
        options={(['tous', ...PUBLICS] as const).map((x: Public | 'tous') => ({ valeur: x, texte: titre(`${M}.g.qui_choix`, { qui: nomDuPublic(x), n: entier(d.portee[x]) }) }))} />
      <div className="c-rg-dates">
        <Champ libelle={titre(`${M}.g.du`)} type="date" valeur={b.du} changer={(du) => setB(premierJour(b, du))} {...fauteDe('du')} />
        <Champ libelle={titre(`${M}.g.au`)} type="date" valeur={b.au} changer={(au) => setB({ ...b, au })} aide={phrase(`${M}.g.au_aide`)} {...fauteDe('au')} />
      </div>
      <CeQuiVa lignes={pareil ? [phrase(`${M}.g.va.pareil`)] : ceQuiVaSePasser(b, d, l)} />
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${M}.g.motif_aide`)} valeur={motif} changer={setMotif} {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}
function CeQuiVa({ lignes }: { lignes: readonly string[] }) {
  return (
    <div className="c-al-ce-qui-va">
      <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
      <ul>{lignes.map((x, i) => <li key={x}>{i ? x : <b>{x}</b>}</li>)}</ul>
    </div>
  );
}

// Retirer le message ; allumer une nouveauté pour une entreprise, l'éteindre, l'ouvrir à tous, la refermer. Chacun dit ce qui va se passer, et demande son motif.
function FenetreGeste({ g, d, fermer, fait }: { g: UnGeste; d: Donnees } & Suite) {
  const api = useApi();
  const { moi } = useConsole();
  const [numero, setNumero] = useState('');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const refuser = (champ: string, cle: string) => { setRefus(phrase(cle)); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const G = `${M}.g.${g.sorte}`, n = g.sorte === 'retirer' ? 0 : g.n.allumees.length;
  // Ce qu'il advient des volontaires d'avant, à l'ouverture comme à la fermeture, se dit selon leur nombre.
  const lignes = g.sorte === 'retirer' ? [phrase(g.m.du > d.aujourdhui ? `${G}.p1_prevu` : `${G}.p1`), phrase(`${G}.p2`), phrase(`${G}.p3`)]
    : g.sorte === 'ouvrir' ? [phrase(`${G}.p1`), phrase(`${G}.p2`), enPhrase(maj(selon(n, `${G}.p3`, { n: entier(n) })))]
      : g.sorte === 'refermer' ? [phrase(`${G}.p1`), enPhrase(maj(selon(n, `${G}.p2`, { n: entier(n) }))), phrase(`${G}.p3`)]
        : [phrase(`${G}.p1`), phrase(`${G}.p2`), phrase(`${G}.p3`)];
  const faire = () => {
    // Le numéro de client, tel qu'on se le dit (« E-0012 », « e12 ») ; la base retrouve l'entreprise.
    if (g.sorte === 'allumer' && !/^E-?\d{1,9}$/i.test(numero.trim())) { refuser('numero', `${G}.numero_illisible`); return; }
    if (motif.trim().length < 3) { refuser('motif', 'console.ecran.geste.motif_court'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = g.sorte === 'retirer' ? await api('POST', `/console/reglages/messages/${g.m.id}/retirer`, { motif: motif.trim() })
          : await api('POST', `/console/reglages/nouveautes/${g.n.code}/${g.sorte}`, {
            motif: motif.trim(), ...(g.sorte === 'allumer' ? { numero: numero.trim() } : g.sorte === 'eteindre' ? { entreprise: g.a.entreprise } : {}) });
        if (!r) return;
        if (r.statut === 200 || r.statut === 201) { toast(phrase(`${G}.fait`)); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${G}.titre`, g.sorte === 'eteindre' ? { entreprise: g.a.nom } : {})} sous={g.sorte === 'retirer' ? g.m.texte : g.n.nom} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton={g.sorte === 'ouvrir' ? 'danger' : 'principal'} occupe={occupe} onClick={faire}>{titre(`${G}.bouton`)}</Bouton>
      </>}>
      <CeQuiVa lignes={lignes} />
      {g.sorte === 'allumer' ? <Champ libelle={titre(`${G}.numero`)} aide={phrase(`${G}.numero_aide`)} valeur={numero} changer={setNumero} premier {...fauteDe('numero')} /> : null}
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${G}.motif_aide`)} valeur={motif} changer={setMotif} {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── La page ───────────────────────────────────────────────────────────────────────────────────────────────────
type Partie = { d: Donnees; peut: boolean; ouvrir: (o: Ouverte) => void };

// Ce que les clients lisent en ce moment, tel qu'ils le voient. Derrière une lecture seule, le message attend : les deux se montrent, dans l'ordre où ils se liront.
function EnCeMoment({ d, l, peut, ouvrir }: Partie & { l: Lectures }) {
  const m = d.message, futur = Boolean(m && m.du > d.aujourdhui), devant = lectureDevant(l);
  return (
    <section className="c-en-bloc c-ms-ici" aria-labelledby="ms-ici">
      <div className="c-en-tete">
        <h2 id="ms-ici">{titre(futur && !devant ? `${M}.ici.titre_futur` : `${M}.ici.titre`)}</h2>
        {peut && m ? <button type="button" className="c-lien-bouton" onClick={() => ouvrir({ sorte: 'ecrire', depuis: null, corriger: false })}>{titre(`${M}.ici.autre`)}</button> : null}
      </div>
      <div className="c-ms-corps">
        {devant ? <><p className="c-ms-quand">{titre(`${M}.ici.maintenant`)}</p><LaLectureSeule l={devant} maintenant={l.maintenant} /></> : null}
        {m ? (
          <div className="c-ms-message" data-message={futur ? 'prevu' : 'affiche'}>
            {devant ? <p className="c-ms-quand">{titre(futur ? `${M}.ici.ensuite` : `${M}.ici.derriere`)}</p> : null}
            <Bandeau sorte={m.sorte} texte={m.texte} />
            <dl className="c-ms-faits">
              {lesFaitsDuMessage(m, d).map((f) => <div key={f.cle} data-fait={f.cle}><dt>{f.nom}</dt><dd>{f.dit}</dd>{f.sous ? <dd className="c-ms-sous">{f.sous}</dd> : null}</div>)}
            </dl>
            <div className="c-ms-pied">
              <p>{parQui(m.par, m.le, m.motif, d.aujourdhui).map((x) => <span key={x} data-donnee>{x}</span>)}</p>
              {peut ? (
                <div className="c-ms-gestes">
                  <Bouton petit onClick={() => ouvrir({ sorte: 'ecrire', depuis: m, corriger: true })}>{titre(`${M}.ici.corriger`)}</Bouton>
                  <Bouton petit onClick={() => ouvrir({ sorte: 'retirer', m })}>{titre(`${M}.ici.retirer`)}</Bouton>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="c-ms-rien">
            <p>{phrase(`${M}.ici.rien`)}</p>
            {peut ? <Bouton ton="principal" icone="annonce" onClick={() => ouvrir({ sorte: 'ecrire', depuis: null, corriger: false })}>{titre(`${M}.ici.ecrire`)}</Bouton> : null}
          </div>
        )}
      </div>
    </section>
  );
}

// Ce qu'on leur a déjà dit : les jours où il s'est vraiment affiché, qui l'a vu, et comment il est parti quand ce n'est pas de lui-même. On en reprend un sans le retaper.
const PREMIERS = 6, AU_PLUS = 30;
function LesPasses({ d, peut, ouvrir }: Partie) {
  const [tous, setTous] = useState(false);
  const l = lesPasses(d);
  if (!l.length) return null;
  // Un seul de plus se montre, plutôt qu'un bouton pour lui.
  const plie = l.length > PREMIERS + 1, vus = plie && !tous ? l.slice(0, PREMIERS) : l;
  return (
    <section className="c-en-bloc c-ms-passes" aria-labelledby="ms-passes">
      <div className="c-en-tete"><h2 id="ms-passes">{titre(`${M}.p.titre`)}</h2>{l.length >= AU_PLUS ? <p>{phrase(`${M}.p.trente`)}</p> : null}</div>
      <ul>
        {vus.map((x) => (
          <li key={x.m.id} className="c-ms-passe">
            <span>{x.quand}</span>
            <div className="c-vs-sujet-texte">
              <p data-donnee>{x.m.texte}</p>
              <p className="c-vs-sujet-sous">{x.faits.map((f) => <span key={f} data-donnee>{f}</span>)}</p>
              {x.fin ? <p className="c-vs-sujet-sous"><span data-donnee>{x.fin}</span>{x.pourquoi ? <span data-donnee>{cite(x.pourquoi)}</span> : null}</p> : null}
            </div>
            {peut ? <button type="button" className="c-lien-bouton" aria-label={titre(`${M}.p.reprendre_aria`, { texte: x.m.texte })} onClick={() => ouvrir({ sorte: 'ecrire', depuis: x.m, corriger: false })}>{titre(`${M}.p.reprendre`)}</button> : null}
          </li>
        ))}
      </ul>
      {plie ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" aria-expanded={tous} onClick={() => setTous(!tous)}>{titre(tous ? `${M}.p.moins` : `${M}.p.autres`, { n: entier(l.length - PREMIERS) })}</button></p> : null}
    </section>
  );
}

// Les nouveautés qu'on allume (0120, C43) : pour qui chacune l'est, depuis quand et pourquoi, et ses gestes. `#rg-nouveautes` : l'ancienne adresse y descend.
function LesNouveautes({ d, peut, ouvrir }: Partie) {
  return (
    <section className="c-en-bloc c-ms-nouveautes" aria-labelledby="rg-nouveautes">
      <div className="c-en-tete"><h2 id="rg-nouveautes">{titre(`${M}.n.titre`)}</h2>{d.nouveautes.length ? <p>{phrase(`${M}.n.sous`)}</p> : null}</div>
      {d.nouveautes.length ? (
        <ul>
          {d.nouveautes.map((n) => {
            const e = etatNouveaute(n);
            return (
              <li key={n.code} className="c-ms-nouveaute" data-nouveaute={n.code}>
                <div className="c-vs-sujet-texte">
                  <p><b data-donnee>{n.nom}</b> <span className={`c-au-ou c-au-ou-${e.ton}`}>{e.dit}</span></p>
                  <p data-donnee>{n.quoi}</p>
                  {n.ouverte ? <p className="c-vs-sujet-sous">{parQui(n.ouverte.par, n.ouverte.le, n.ouverte.motif, d.aujourdhui).map((x) => <span key={x} data-donnee>{x}</span>)}</p> : null}
                </div>
                {peut ? (
                  <div className="c-ms-gestes">
                    {n.ouverte ? <Bouton petit onClick={() => ouvrir({ sorte: 'refermer', n })}>{titre(`${M}.n.refermer`)}</Bouton> : <>
                      <Bouton petit onClick={() => ouvrir({ sorte: 'allumer', n })}>{titre(`${M}.n.allumer`)}</Bouton>
                      <Bouton petit onClick={() => ouvrir({ sorte: 'ouvrir', n })}>{titre(`${M}.n.ouvrir`)}</Bouton>
                    </>}
                  </div>
                ) : null}
                {n.allumees.length ? (
                  <ul>
                    {n.allumees.map((a) => (
                      <li key={a.entreprise} data-entreprise={a.numero ?? ''}>
                        <div className="c-vs-sujet-texte">
                          <p><a href={`#/clients/${a.entreprise}`} data-donnee>{a.nom}</a>{a.numero ? <> <span className="c-ms-numero" data-donnee>{a.numero}</span></> : null}</p>
                          <p className="c-vs-sujet-sous">{parQui(a.par, a.le, a.motif, d.aujourdhui).map((x) => <span key={x} data-donnee>{x}</span>)}</p>
                        </div>
                        {peut ? <button type="button" className="c-lien-bouton" aria-label={titre(`${M}.n.eteindre_pour`, { nom: a.nom })} onClick={() => ouvrir({ sorte: 'eteindre', n, a })}>{titre(`${M}.n.eteindre`)}</button> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : <p className="c-ms-note">{phrase(`${M}.n.aucune`)}</p>}
    </section>
  );
}

// À côté : combien d'entreprises chaque public atteint aujourd'hui ; et, pour la direction, où se dit ce qui ne passe pas par ici.
const AILLEURS = [['panne', '#/service/incidents'], ['clients', '#/clients']] as const;
function ACote({ d, peut }: { d: Donnees; peut: boolean }) {
  return (
    <>
      {peut ? null : (
        <section className="c-au-carte c-ms-ecrit" aria-labelledby="ms-ecrit">
          <div className="c-au-carte-tete"><h2 id="ms-ecrit">{titre(`${M}.s.titre`)}</h2></div>
          <p>{phrase(`${M}.s.dit`)}</p>
        </section>
      )}
      <section className="c-au-carte c-ms-publics" aria-labelledby="ms-publics">
        <div className="c-au-carte-tete"><h2 id="ms-publics">{titre(`${M}.q.titre`)}</h2></div>
        <dl>
          <div data-public="tous"><dt>{titre(`${M}.q.tous`)}</dt><dd>{entier(d.portee.tous)}</dd></div>
          {lesPublics(d.portee).map((x) => <div key={x.cle} data-public={x.cle} {...(x.dont ? { className: 'c-ms-dont' } : {})}><dt>{x.nom}</dt><dd>{entier(x.n)}</dd></div>)}
        </dl>
        <p className="c-au-note">{phrase(`${M}.q.note`)}</p>
      </section>
      {peut ? (
        <section className="c-au-carte c-ms-ailleurs" aria-labelledby="ms-ailleurs">
          <div className="c-au-carte-tete"><h2 id="ms-ailleurs">{titre(`${M}.a.titre`)}</h2></div>
          <dl>{AILLEURS.map(([cle, href]) => <div key={cle}><dt>{titre(`${M}.a.${cle}`)}</dt><dd><a href={href}>{titre(`${M}.a.${cle}_ou`)}</a></dd></div>)}</dl>
          <p className="c-au-note">{phrase(`${M}.a.note`)}</p>
        </section>
      ) : null}
    </>
  );
}

// `ecrire` : « Annoncer une nouveauté » (Versions et modules) ouvre la fenêtre, une fois : la refermer laisse sur la page. `nouveautes` : l'ancienne adresse descend jusqu'à elles.
export function Messages({ lu, relire, onglets, ecrire, nouveautes }: { lu: Lecture<Donnees>; relire: () => void; onglets: ReactNode; ecrire: boolean; nouveautes: boolean }) {
  const direction = useConsole().moi.role === 'direction';
  const [lectures, relireLectures] = useLecture<Lectures>('/console/lecture-seule', 'lecture-seule');
  const [ouverte, ouvrir] = useState<Ouverte | null>(null);
  const [ecrite, setEcrite] = useState(false);
  // L'état réunit les deux réponses : sans la seconde, rien ne dit que le message se lit.
  const d = lu.etat === 'lu' ? lu.donnees : null, l = lectures.etat === 'lu' ? lectures.donnees : null, pret = Boolean(d && l);
  useEffect(() => { if (ecrire && direction && pret && !ecrite) { setEcrite(true); ouvrir({ sorte: 'ecrire', depuis: null, corriger: false }); } }, [ecrire, direction, pret, ecrite]);
  useEffect(() => { if (nouveautes && pret) document.getElementById('rg-nouveautes')?.scrollIntoView({ block: 'start' }); }, [nouveautes, pret]);
  // Une lecture seule commence et finit d'elle-même : elle se relit chaque minute ; le message et ceux qui l'ont vu, toutes les cinq minutes.
  useRelireTantQueRegarde(relireLectures);
  useRelireTantQueRegarde(relire, 5 * 60_000);
  const panne = lu.etat === 'panne' ? lu.texte : lectures.etat === 'panne' ? lectures.texte : null, etat = d && l ? etatDesMessages(d, l) : null;
  const tout = () => { relire(); relireLectures(); }, fin = { fermer: () => ouvrir(null), fait: () => { ouvrir(null); tout(); } };
  return (
    <div className="c-au c-vs c-ms">
      <section className="c-au-fil" aria-labelledby="ms-titre">
        <div className="c-sv-entete">
          <header className="c-entete c-sv-entete-titre">
            <div className="c-sv-titre"><h1 id="ms-titre">{titre('console.ecran.reglages.onglet.messages')}</h1></div>
            {onglets}
            {etat ? <p className="c-vs-etat"><span className={`c-au-ou c-au-ou-${etat.ton}`}>{etat.dit}</span> <span>{etat.suite}</span></p> : null}
          </header>
        </div>
        {panne ? <div className="c-au-bloc"><Alerte ton="danger"><span>{panne}</span><span><Bouton petit onClick={tout}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {!pret && !panne ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d && l ? (
          <>
            <EnCeMoment d={d} l={l} peut={direction} ouvrir={ouvrir} />
            <LesPasses d={d} peut={direction} ouvrir={ouvrir} />
            {d.nouveautes.length || nouveautes ? <LesNouveautes d={d} peut={direction} ouvrir={ouvrir} /> : null}
          </>
        ) : null}
      </section>
      <aside className="c-au-cote">{d && l ? <ACote d={d} peut={direction} /> : null}</aside>
      {!ouverte || !d ? null : ouverte.sorte === 'ecrire' ? <FenetreMessage depuis={ouverte.depuis} corriger={ouverte.corriger} d={d} l={l} {...fin} /> : <FenetreGeste g={ouverte} d={d} {...fin} />}
    </div>
  );
}
