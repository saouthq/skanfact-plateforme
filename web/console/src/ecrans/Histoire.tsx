// L'histoire d'un client, d'un seul tenant (1.390.475 ; src/histoire.ts l'écrit) : ses appels, ses demandes, son argent, son abonnement et les gestes de
// l'équipe, la plus récente d'abord. Un filtre n'en garde qu'une famille ; la suite se lit page par page. Au-dessus, une ligne pour noter ce qui vient de
// se passer : on tape d'abord, on choisit ensuite (une note, un appel, un rappel).
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { dire, phrase, titre } from '../langue.ts';
import { ajouterPage, FAMILLES, parJour, voirFait, type EtatsDeFactures, type Fait, type Famille, type Histoire, type Morceau } from '../histoire.ts';
import { porteDe } from '../client.ts';
import { panneDe, refusDe, useApi } from '../contexte.ts';
import { Alerte, Bouton, Icone, toast, Vide } from '../ui.tsx';
import { Changements } from './Changements.tsx';

const H = 'console.ecran.hi';
// Au téléphone, l'histoire vient avant le reste de la fiche : huit faits, puis toute sur demande.
const COURTE = 8;
function useEtroit(): boolean {
  const media = useMemo(() => window.matchMedia('(max-width: 600px)'), []);
  const [etroit, setEtroit] = useState(media.matches);
  useEffect(() => {
    const suivre = () => setEtroit(media.matches);
    media.addEventListener('change', suivre);
    return () => media.removeEventListener('change', suivre);
  }, [media]);
  return etroit;
}

// Une phrase du catalogue où se glissent un nom, un numéro, un montant : chacun à sa place, en gras ou en lien ; le reste (un jour, un nombre) s'écrit
// dans la phrase même.
const MARQUE = '\u0001';
function Phrase({ cle, valeurs }: { cle: string; valeurs: Record<string, Morceau> }) {
  const poses = Object.entries(valeurs).filter(([, m]) => m.fort || m.href);
  const texte = titre(cle, Object.fromEntries(Object.entries(valeurs).map(([k, m]) => { const i = poses.findIndex(([x]) => x === k); return [k, i < 0 ? m.t : `${MARQUE}${i}${MARQUE}`]; })));
  return <>{texte.split(MARQUE).map((x, i) => {
    const m = i % 2 ? poses[Number(x)]?.[1] : null;
    if (!m) return x;
    // Un numéro (« S-0001 », « FAC-2026-001 ») ne se coupe pas à son trait d'union, au bout d'une ligne.
    const pose = { ...(m.catalogue ? {} : { 'data-donnee': '' }), ...(/^\S+-\d+$/.test(m.t) ? { className: 'c-hi-numero' } : {}) };
    return m.href ? <a key={i} href={m.href} {...pose}>{m.t}</a> : <b key={i} {...pose}>{m.t}</b>;
  })}</>;
}

function UnFait({ f, quand, entier, client, cabinet, aujourdhui, etats }: { f: Fait; quand: string; entier: string; client: string; cabinet: boolean; aujourdhui: string; etats: EtatsDeFactures }) {
  const v = voirFait(f, { client, cabinet, aujourdhui, etats });
  return (
    <li className={`c-hi-fait${f.cote === 'client' && v.mots?.texte ? ' c-hi-ses-mots' : ''}`} data-sorte={f.sorte}>
      <time dateTime={f.le} title={entier} data-donnee>{quand}</time>
      <span className={`c-hi-icone c-hi-${v.ton}`} aria-hidden="true"><Icone nom={v.icone} taille={15} /></span>
      <div className="c-hi-dit">
        <p data-phrase=""><Phrase cle={v.cle} valeurs={v.valeurs} /></p>
        {v.sous ? <p className="c-hi-sous">{v.sous}</p> : null}
        {v.change ? <Changements avant={v.change.avant} apres={v.change.apres} /> : null}
        {v.mots ? <div className="c-hi-mots" data-donnee>{v.mots.objet ? <b>{v.mots.objet}</b> : null}{v.mots.texte ? <span>{v.mots.texte}</span> : null}</div> : null}
      </div>
    </li>
  );
}

type Vue = { famille: Famille | null; lignes: Fait[]; suite: string | null; lit: boolean };
// `cabinet` : le client est un cabinet (sa porte, et ses factures, sont les siennes).
export function SonHistoire({ id, cabinet = false, premiere, aujourdhui, etats, depart, pied }: {
  id: string; cabinet?: boolean; premiere: Histoire; aujourdhui: string; etats: EtatsDeFactures; depart: Famille | null; pied: (famille: Famille | null) => React.ReactNode;
}) {
  const api = useApi();
  const etroit = useEtroit();
  const [famille, setFamille] = useState<Famille | null>(depart);
  useEffect(() => { setFamille(depart); }, [depart]);
  const [vue, setVue] = useState<Vue>({ famille: null, lignes: premiere.lignes, suite: premiere.suite, lit: false });
  const [panne, setPanne] = useState<string | null>(null);
  const [toute, setToute] = useState(false);
  const adresse = (f: Famille | null, avant: string | null) => `${porteDe({ id, cabinet })}/histoire${f || avant ? `?${[f ? `famille=${f}` : '', avant ? `avant=${encodeURIComponent(avant)}` : ''].filter(Boolean).join('&')}` : ''}`;

  // La fiche s'est relue (un geste vient de se faire, on revient sur l'onglet) : les faits neufs passent devant, les pages déjà lues restent.
  // Une famille seule se montre tout de suite avec ce qu'on a déjà, puis se complète.
  useEffect(() => {
    let actif = true;
    const ranger = (p: { lignes: Fait[]; suite: string | null }) => setVue((v) => (v.famille === famille && !v.lit && v.lignes.length > p.lignes.length
      ? { famille, lignes: ajouterPage(p.lignes, v.lignes), suite: v.suite, lit: false } : { famille, lignes: p.lignes, suite: p.suite, lit: false }));
    setPanne(null);
    if (famille === null) { ranger(premiere); return; }
    setVue((v) => (v.famille === famille ? v : { famille, lignes: premiere.lignes.filter((f) => f.famille === famille), suite: null, lit: true }));
    void (async () => {
      try {
        const r = await api<Histoire>('GET', adresse(famille, null));
        if (!actif || !r) return;
        if (r.statut === 200) ranger(r.corps); else { setPanne(refusDe(r)); setVue((v) => ({ ...v, lit: false })); }
      } catch (x) { if (actif) { setPanne(panneDe(x)); setVue((v) => ({ ...v, lit: false })); } }
    })();
    return () => { actif = false; };
  }, [api, id, premiere, famille]);

  const suivre = () => {
    if (!vue.suite || vue.lit) return;
    const depuis = vue;
    void (async () => {
      setVue((v) => ({ ...v, lit: true })); setPanne(null);
      try {
        const r = await api<Histoire>('GET', adresse(depuis.famille, depuis.suite));
        if (!r) return;
        if (r.statut === 200) setVue((v) => (v.famille === depuis.famille ? { ...v, lignes: ajouterPage(v.lignes, r.corps.lignes), suite: r.corps.suite, lit: false } : v));
        else { setPanne(refusDe(r)); setVue((v) => ({ ...v, lit: false })); }
      } catch (x) { setPanne(panneDe(x)); setVue((v) => ({ ...v, lit: false })); }
    })();
  };

  const c = premiere.comptes, courte = etroit && !toute && vue.lignes.length > COURTE;
  const jours = parJour(courte ? vue.lignes.slice(0, COURTE) : vue.lignes, aujourdhui);
  const filtres = FAMILLES.filter((x) => c[x] > 0 || x === famille);
  return (
    <section className="c-hi" aria-labelledby="fiche-histoire">
      <div className="c-hi-tete">
        <h2 id="fiche-histoire" className="c-cache">{titre('console.ecran.fiche.histoire')}</h2>
        {c.tout ? (
          <div className="c-pilules" role="group" aria-label={titre(`${H}.filtrer`)}>
            {[null, ...filtres].map((x) => (
              <button key={x ?? 'tout'} type="button" className="c-pilule" aria-pressed={famille === x} onClick={() => setFamille(x)}>{titre(`${H}.f.${x ?? 'tout'}`)}{x ? <> <span className="c-pilule-n">{c[x]}</span></> : null}</button>
            ))}
          </div>
        ) : null}
      </div>
      {panne ? <Alerte ton="danger">{panne}</Alerte> : null}
      {!vue.lignes.length && !vue.lit ? <Vide icone="journal">{phrase(`${H}.vide`)}</Vide> : null}
      <div aria-busy={vue.lit}>
        {jours.map((j) => (
          <div key={j.cle} className="c-hi-jour">
            <h3 {...(j.cle === 'aujourdhui' || j.cle === 'hier' ? {} : { 'data-donnee': '' })}>{j.nom}</h3>
            <ol>{j.faits.map((x) => <UnFait key={x.f.id} {...x} client={id} cabinet={cabinet} aujourdhui={aujourdhui} etats={etats} />)}</ol>
          </div>
        ))}
      </div>
      {courte ? <Bouton large onClick={() => setToute(true)}>{titre(`${H}.toute`)}</Bouton>
        : vue.suite ? <Bouton occupe={vue.lit} onClick={suivre}>{titre(`${H}.suite`)}</Bouton> : null}
      {pied(famille)}
    </section>
  );
}

// Ce qui vient de se passer, tapé pendant qu'on raccroche : Entrée le garde comme une note ; « Appel… » et « Rappeler… » reprennent ce qui est tapé.
export function Barre({ client, mot, setMot, fait, appeler, rappeler }: {
  client: { id: string; nom: string; cabinet?: boolean }; mot: string; setMot: (t: string) => void; fait: () => void; appeler: () => void; rappeler: () => void;
}) {
  const api = useApi();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const noter = (e: FormEvent) => {
    e.preventDefault();
    if (occupe) return;
    if (mot.trim().length < 3) { setRefus(phrase(`${H}.barre.court`)); return; }
    void (async () => {
      setOccupe(true); setRefus(null);
      try {
        const r = await api('POST', `${porteDe(client)}/notes`, { texte: mot.trim() });
        if (!r) return;
        if (r.statut === 201) { setMot(''); toast(phrase(`${H}.barre.fait`)); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <form className="c-hi-barre" onSubmit={noter}>
      <span className={`c-champ${refus ? ' c-champ-faute' : ''}`}>
        <input type="text" aria-label={titre(`${H}.barre.libelle`)} placeholder={titre(`${H}.barre.vide`)} value={mot} maxLength={1000} autoComplete="off"
          aria-invalid={refus ? true : undefined} aria-describedby={refus ? 'hi-barre-refus' : undefined} onChange={(e) => { setMot(e.target.value); setRefus(null); }} />
      </span>
      <Bouton type="submit" icone="note" occupe={occupe}>{titre(`${H}.barre.noter`)}</Bouton>
      <Bouton icone="appel" onClick={appeler}>{titre(`${H}.barre.appel`)}</Bouton>
      <Bouton icone="horloge" onClick={rappeler}>{titre(`${H}.barre.rappel`)}</Bouton>
      {refus ? <p id="hi-barre-refus" className="c-hi-refus" role="alert">{refus}</p> : null}
      <span className="c-cache" aria-live="polite">{occupe ? dire('console.ecran.lecture') : ''}</span>
    </form>
  );
}
