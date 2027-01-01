// Un même geste sur les clients choisis dans la liste (le dessin du 25/12/2026 ; docs/console.md § 1.390.478) : la barre du bas, et la fenêtre qui montre, client par
// client, ce qui partirait. On relit chaque message, on enlève qui on veut, on dit pourquoi une seule fois. Ceux qu'on laisse de côté sont nommés, avec la raison.
// Le serveur relit tout à l'envoi : un client refusé n'arrête pas les autres, et la fenêtre le dit au lieu de se fermer.
import { useEffect, useRef, useState } from 'react';
import { panneDe, refusDe, useApi, useConsole } from '../contexte.ts';
import { dire, phrase, selon, titre } from '../langue.ts';
import { boutonEnMots, faitEnMots, gardeEnMots, messageATous, messageDeRelance, raisonEnMots, type Ecarte, type Garde, type GesteDeLot, type Message, type Raison } from '../lots.ts';
import { prenomDe } from '../noms.ts';
import type { NomIcone, Role } from '../types.ts';
import { Alerte, Bouton, Champ, Choix, Dialogue, Icone, maj, toast, Zone } from '../ui.tsx';
import { ParQui } from './ParQui.tsx';

const K = 'console.ecran.lot', E = 'console.ecran.echanges.ecrire';
export type Choisi = { id: string; nom: string };
export type Equipier = { id: string; nom: string; role: Role };
export type FaireSurPlusieurs = GesteDeLot | 'exporter';
const ICONES: Record<FaireSurPlusieurs, NomIcone> = { relancer: 'cloche', ecrire: 'courriel', prolonger: 'sablier', confier: 'personne', exporter: 'telecharger' };

// La barre des clients choisis : au bas de l'écran, elle ne pousse rien. `confiable` : quelqu'un d'autre que moi est dans l'équipe.
export function BarreDuLot({ n, confiable, faire, vider }: { n: number; confiable: boolean; faire: (g: FaireSurPlusieurs) => void; vider: () => void }) {
  const gestes: FaireSurPlusieurs[] = ['relancer', 'ecrire', 'prolonger', ...(confiable ? ['confier' as const] : []), 'exporter'];
  return (
    <div className="c-lot" role="region" aria-label={titre(`${K}.barre`)}>
      <span className="c-lot-n" role="status">{maj(selon(n, `${K}.choisis`))}</span>
      <button type="button" className="c-lot-vider" onClick={vider}>{titre(`${K}.tout_enlever`)}</button>
      <span className="c-lot-gestes">
        {gestes.map((g) => <button key={g} type="button" data-geste={g} onClick={() => faire(g)}><Icone nom={ICONES[g]} taille={17} /><span>{titre(`${K}.geste.${g}`)}</span></button>)}
      </span>
    </div>
  );
}

type Apercu = { aujourdhui: string; gardes: Garde[]; ecartes: Ecarte[]; equipe: Equipier[] };
type Resultat = { client: string; fait: boolean; raison?: Raison; motif?: string };
const nombreDe = (t: string) => (/^\d{1,3}$/.test(t.trim()) ? Number(t.trim()) : 0);

export function FenetreDuLot({ geste, choisis, fermer, fait }: { geste: GesteDeLot; choisis: readonly Choisi[]; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  // Une clé par fenêtre : la même demande renvoyée (un double clic, une réponse perdue) ne refait rien.
  const [cle] = useState(() => crypto.randomUUID());
  const depart = useRef(choisis);
  const [a, setA] = useState<{ etat: 'lecture' } | { etat: 'panne'; texte: string } | { etat: 'lu'; donnees: Apercu }>({ etat: 'lecture' });
  const [tour, setTour] = useState(0);
  const [enleves, setEnleves] = useState<ReadonlySet<string>>(new Set());
  const [lu, setLu] = useState<string | null>(null);
  const [retouches, setRetouches] = useState<Readonly<Record<string, Message>>>({});
  const [commun, setCommun] = useState<Message>({ sujet: '', texte: '' });
  const [jours, setJours] = useState('7');
  const [membre, setMembre] = useState('');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [resultats, setResultats] = useState<Resultat[] | null>(null);
  useEffect(() => {
    let actif = true;
    void (async () => {
      try {
        const r = await api<Apercu>('POST', '/console/lots/apercu', { geste, clients: depart.current.map((c) => c.id) });
        if (actif && r) setA(r.statut === 200 ? { etat: 'lu', donnees: r.corps } : { etat: 'panne', texte: refusDe(r) });
      } catch (x) { if (actif) setA({ etat: 'panne', texte: panneDe(x) }); }
    })();
    return () => { actif = false; };
  }, [api, geste, tour]);

  const d = a.etat === 'lu' ? a.donnees : null, aujourdhui = d?.aujourdhui ?? moi.aujourdhui, nomDe = (id: string) => depart.current.find((c) => c.id === id)?.nom ?? '';
  const aQui = d?.equipe.find((m) => m.id === membre) ?? null;
  // Confier : une ligne que cette personne ne lit pas sur son accueil ne lui sert à rien ; un client dont elle ne lit aucune ligne passe de côté.
  const illisible = (g: Garde) => geste === 'confier' && !!aQui && !g.lignes.some((l) => l.roles.includes(aQui.role));
  const gardes = (d?.gardes ?? []).filter((g) => !illisible(g)), partent = gardes.filter((g) => !enleves.has(g.id)), horsDeVue = (d?.gardes ?? []).filter(illisible);
  const messageDe = (g: Garde): Message => retouches[g.id] ?? messageDeRelance(g, moi.nom, aujourdhui);
  const changerMessage = (g: Garde, m: Partial<Message>) => setRetouches((x) => ({ ...x, [g.id]: { ...messageDe(g), ...m } }));
  const refuser = (champ: string, t: string) => { setRefus(t); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const n = nombreDe(jours);

  const envoyer = () => {
    if (!partent.length) { setRefus(phrase(`${K}.personne`)); return; }
    if (geste === 'ecrire') {
      if (commun.sujet.trim().length < 3) { refuser('sujet', phrase(`${E}.objet_court`)); return; }
      if (/[<>]/.test(commun.sujet)) { refuser('sujet', phrase(`${E}.sans_balise`)); return; }
      if (commun.texte.trim().length < 3) { refuser('texte', phrase(`${E}.texte_court`)); return; }
    }
    if (geste === 'relancer') {
      const court = partent.find((g) => messageDe(g).sujet.trim().length < 3 || /[<>]/.test(messageDe(g).sujet) || messageDe(g).texte.trim().length < 3);
      if (court) { setLu(court.id); setRefus(phrase(`${K}.message_court`, { nom: court.nom })); return; }
    }
    if (geste === 'prolonger' && (n < 1 || n > 365)) { refuser('jours', phrase(`${K}.jours_refus`)); return; }
    if (geste === 'confier' && !membre) { refuser('membre', phrase(`${K}.membre_refus`)); return; }
    if (motif.trim().length < 3) { refuser('motif', phrase('console.ecran.geste.motif_court')); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api<{ resultats: Resultat[]; champ?: string }>('POST', '/console/lots', {
          cle, geste, motif: motif.trim(), ...(geste === 'prolonger' ? { jours: n } : {}), ...(geste === 'confier' ? { membre: membre === 'personne' ? null : membre } : {}),
          clients: partent.map((g) => ({ id: g.id, empreinte: g.empreinte,
            ...(geste === 'relancer' ? { sujet: messageDe(g).sujet.trim(), texte: messageDe(g).texte.trim() } : geste === 'ecrire' ? { sujet: commun.sujet.trim(), texte: messageATous(commun.texte, g.a?.nom ?? '', moi.nom) } : {}) })),
        });
        if (!r) return;
        if (r.statut !== 200 && r.statut !== 201) { refuser(typeof r.corps.champ === 'string' ? r.corps.champ : '', refusDe(r)); return; }
        const faits = r.corps.resultats.filter((x) => x.fait).length;
        if (faits === r.corps.resultats.length) { toast(`${faitEnMots(geste, faits)}.`); fait(); return; }
        setRefus(null);
        setResultats(r.corps.resultats);
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };

  if (resultats) {
    const faits = resultats.filter((x) => x.fait).length, manques = resultats.filter((x) => !x.fait);
    return (
      <Dialogue titre={titre(`${K}.titre.${geste}`)} fermer={fait} pied={<Bouton ton="principal" onClick={fait}>{titre('console.ecran.fermer')}</Bouton>}>
        <Alerte ton={faits ? 'info' : 'danger'}>{`${faitEnMots(geste, faits)}. ${maj(selon(manques.length, `${K}.refuses`))}.`}</Alerte>
        <ul className="c-lot-liste c-lot-refuses">
          {manques.map((x) => <li key={x.client}><span className="c-lot-carre" aria-hidden="true" /><span className="c-lot-texte"><b data-donnee>{nomDe(x.client)}</b><span data-donnee>{x.motif ? phraseDe(x.motif) : raisonEnMots({ raison: x.raison ?? 'change' })}</span></span></li>)}
        </ul>
        <p className="c-al-qui">{phrase(`${K}.refuses_suite`)}</p>
      </Dialogue>
    );
  }
  const premier = partent[0] ?? null;
  return (
    <Dialogue titre={titre(`${K}.titre.${geste}`)} sous={maj(selon(choisis.length, `${K}.choisis_sous`))} fermer={fermer} occupe={occupe} pret={a.etat !== 'lecture'}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={!partent.length} onClick={envoyer}>{boutonEnMots(geste, partent.length)}</Bouton>
      </>}>
      {geste === 'ecrire' ? <>
        <Champ libelle={titre(`${E}.objet`)} valeur={commun.sujet} changer={(sujet) => setCommun((x) => ({ ...x, sujet }))} {...fauteDe('sujet')} />
        <Zone libelle={titre(`${E}.texte`)} aide={phrase(`${K}.e.aide`)} valeur={commun.texte} changer={(texte) => setCommun((x) => ({ ...x, texte }))} max={3500} {...fauteDe('texte')} />
        {premier?.a ? (
          <div className="c-lot-lira">
            <span className="c-champ-libelle">{titre(`${K}.e.lira`, { prenom: prenomDe(premier.a.nom) })}</span>
            <p data-donnee>{messageATous(commun.texte.trim() || titre(`${K}.e.ici`), premier.a.nom, moi.nom)}</p>
          </div>
        ) : null}
      </> : null}
      {geste === 'prolonger' ? <Champ libelle={titre(`${K}.jours`)} aide={phrase(`${K}.jours_aide`)} type="number" inputMode="numeric" min={1} max={365} valeur={jours} changer={setJours} {...fauteDe('jours')} /> : null}
      {geste === 'confier' && a.etat !== 'panne' ? (
        // Là dès l'ouverture, avant les noms : le curseur y va, et rien ne pousse la liste.
        <Choix libelle={titre(`${K}.a_qui`)} valeur={membre} changer={setMembre} {...fauteDe('membre')}
          options={[{ valeur: '', texte: titre(`${K}.choisir`) }, ...[...(d?.equipe ?? [])].sort((x, y) => Number(y.id === moi.utilisateur) - Number(x.id === moi.utilisateur))
            .map((m) => ({ valeur: m.id, texte: m.id === moi.utilisateur ? titre('console.ecran.jour.a_moi') : `${m.nom}, ${dire(`console.ecran.role.${m.role}`)}`, donnee: m.id !== moi.utilisateur })),
          ...(d ? [{ valeur: 'personne', texte: titre('console.ecran.jour.a_personne') }] : [])]} />
      ) : null}
      {a.etat === 'panne' ? <Alerte ton="danger"><span>{a.texte}</span><span><Bouton petit onClick={() => { setA({ etat: 'lecture' }); setTour((x) => x + 1); }}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte> : null}
      {a.etat === 'lecture' ? (
        // Le temps de la lecture, les noms sont déjà là : la fenêtre ne grandit pas sous le curseur.
        <ul className="c-lot-liste" aria-busy="true">{choisis.map((c) => <li key={c.id}><span className="c-lot-qui"><span className="c-lot-carre" aria-hidden="true" /><span className="c-lot-texte"><b data-donnee>{c.nom}</b><span>{titre('console.ecran.lecture')}</span></span></span></li>)}</ul>
      ) : null}
      {d && gardes.length ? (
        <ul className="c-lot-liste" aria-label={titre(`${K}.gardes`)} data-saisie={JSON.stringify(retouches)}>
          {gardes.map((g) => {
            const la = !enleves.has(g.id), m = gardeEnMots(geste, g, aujourdhui, n), ouvert = lu === g.id;
            return (
              <li key={g.id} data-client={g.id} {...(la ? {} : { 'data-enleve': '' })}>
                <label className="c-lot-qui">
                  <input type="checkbox" checked={la} onChange={() => setEnleves((x) => { const y = new Set(x); if (la) y.add(g.id); else y.delete(g.id); return y; })} />
                  <span className="c-lot-texte"><b data-donnee>{g.nom}</b><span data-donnee>{m.dit}</span>{m.note ? <small data-donnee {...(m.alerte ? { className: 'c-lot-alerte' } : {})}>{maj(m.note)}</small> : null}</span>
                </label>
                {geste === 'relancer' ? <button type="button" className="c-lien-bouton" aria-expanded={ouvert} aria-label={titre(`${K}.lire_de`, { nom: g.nom })} onClick={() => setLu(ouvert ? null : g.id)}>{titre(ouvert ? `${K}.replier` : `${K}.lire`)}</button> : null}
                {geste === 'relancer' && ouvert ? (
                  <div className="c-lot-message">
                    <Champ libelle={titre(`${E}.objet`)} valeur={messageDe(g).sujet} changer={(sujet) => changerMessage(g, { sujet })} />
                    <Zone libelle={titre(`${E}.texte`)} valeur={messageDe(g).texte} changer={(texte) => changerMessage(g, { texte })} max={4000} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {d && !gardes.length ? <Alerte ton="info">{phrase(`${K}.vide.${geste}`)}</Alerte> : null}
      {d && (d.ecartes.length || horsDeVue.length) ? (
        <div className="c-lot-ecartes">
          <span className="c-champ-libelle">{titre(`${K}.ecartes`)} <span className="c-au-n">{d.ecartes.length + horsDeVue.length}</span></span>
          <ul className="c-lot-liste">
            {[...d.ecartes.map((e) => ({ id: e.id, nom: e.nom ?? nomDe(e.id), dit: raisonEnMots(e) })), ...horsDeVue.map((g) => ({ id: g.id, nom: g.nom, dit: phrase(`${K}.pas_pour_lui`, { nom: prenomDe(aQui?.nom ?? '') }) }))]
              .map((e) => <li key={e.id} data-client={e.id}><span className="c-lot-qui"><span className="c-lot-carre" aria-hidden="true" /><span className="c-lot-texte"><b data-donnee>{e.nom}</b><span data-donnee>{e.dit}</span></span></span></li>)}
          </ul>
        </div>
      ) : null}
      <Zone libelle={titre(`${K}.motif`)} aide={phrase(geste === 'relancer' || geste === 'ecrire' ? `${K}.motif_aide_message` : `${K}.motif_aide`)} valeur={motif} changer={setMotif} {...fauteDe('motif')} />
      <ParQui />
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}
// Un refus de la base arrive en minuscules, sans point : il se lit comme une phrase.
const phraseDe = (t: string) => { const m = maj(t.trim()); return /[.!?]$/.test(m) ? m : `${m}.`; };
