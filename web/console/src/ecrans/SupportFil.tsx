// La demande ouverte (Support.tsx ; docs/support.md ; le dessin du 25/12/2026) : ce qu'elle demande, qui la suit et ses gestes ; où elle en est et ce qu'on en
// attend, sur une ligne ; la conversation, avec ce que l'équipe y a noté pour elle seule et ce qu'elle a fait, dans l'ordre ; puis de quoi répondre, ou noter.
// La personne lit la réponse dans son application, un e-mail SANS le texte l'en prévient. Une note, elle ne la lit jamais : elle ne part que d'ici, son champ
// et son cadre sont orange, et le bouton ne dit pas « Envoyer ».
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { dire, phrase, titre, typo } from '../langue.ts';
import { plier } from '../chercher.ts';
import { panneDe, refusDe, useApi, useConsole } from '../contexte.ts';
import { refDemande } from '../histoire.ts';
import { prenomDe } from '../noms.ts';
import { bandeDe, dansLOrdre, faitEnMots, type Article, type Demande, type FaitDemande, type MembreSupport, type NotePrivee } from '../support.ts';
import { jourDe, jourProche, plusJours, quand } from '../temps.ts';
import { Alerte, Bouton, Champ, Dialogue, Icone, initiales, maj, MenuLigne, Puce, toast, Vide, Zone, type ActionLigne } from '../ui.tsx';
import { poserReponse, type FicheDoc } from './DocSupport.tsx';
import { FenetreRattacher, PuceEvolution, type EvolutionDe } from './Evolutions.tsx';
import { ChoisirUnJour, gestesDuReport } from './Reporter.tsx';
import { FenetreLien, FenetreMotif, FenetreSuivi, type SorteSuivi } from './SupportFenetres.tsx';

const S = 'console.ecran.support';

// Ce qu'on écrit à une demande, gardé le temps de la page : l'écran se relit (le client a réécrit, ou clos sa demande) sans rien jeter de ce qu'on avait
// commencé, et une demande close le garde jusqu'à « Rouvrir ». `commande` (l'audit 1.42.0, A07) : celle de la réponse en cours, gardée avec son brouillon —
// un retour sur la demande après une coupure renvoie la même, jamais une seconde réponse.
export type Brouillon = { texte: string; article: string; commande: string; note: string; onglet: 'repondre' | 'note'; ensuite: 'attendre' | 'clore' };
export type Brouillons = Map<string, Brouillon>;
export type GesteDemande = SorteSuivi | 'incident' | 'correction' | 'evolution';

// Un visage : le même membre, la même couleur que sur l'accueil (serveur : la direction, puis le support, par nom).
export function Visage({ nom, id, equipe }: { nom: string; id: string | null; equipe: readonly MembreSupport[] }) {
  return <span className={`c-au-visage c-au-teinte-${Math.max(0, equipe.findIndex((m) => m.id === id)) % 5}`} title={titre(`${S}.qui.nom`, { nom })} data-donnee>{initiales(nom)}</span>;
}

// ── Poser une réponse ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Toutes nos réponses validées et tous les articles de l'Aide, cherchés d'un mot : « Toutes », ou « / » dans le champ vide.
function ToutesLesReponses({ reponses, articles, fermer, poser, joindre }: { reponses: readonly FicheDoc[]; articles: readonly Article[]; fermer: () => void; poser: (r: FicheDoc) => void; joindre: (a: Article) => void }) {
  const [q, setQ] = useState('');
  const mots = plier(q).split(/\s+/).filter(Boolean);
  const dit = (t: string) => { const p = plier(t); return mots.every((m) => p.includes(m)); };
  const nos = reponses.filter((r) => dit(`${r.titre} ${r.texte}`)), siens = articles.filter((a) => dit(`${a.titre} ${a.sous}`));
  const premier = nos[0] ? () => poser(nos[0] as FicheDoc) : siens[0] ? () => joindre(siens[0] as Article) : null;
  return (
    <Dialogue titre={titre(`${S}.toutes_titre`)} fermer={fermer} pied={<Bouton ferme onClick={fermer}>{titre('console.ecran.annuler')}</Bouton>}>
      <div onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as Element).tagName === 'INPUT' && mots.length && premier) { e.preventDefault(); premier(); } }}>
        <Champ libelle={titre(`${S}.toutes_chercher`)} aide={phrase(`${S}.toutes_aide`)} valeur={q} changer={setQ} premier />
      </div>
      {mots.length && !nos.length && !siens.length ? <Vide icone="chercher">{phrase(`${S}.toutes_rien`, { q: q.trim() })}</Vide> : null}
      {nos.length || !mots.length ? <section className="c-sp-reponses" aria-labelledby="sp-nos-reponses"><h3 id="sp-nos-reponses" className="c-surtitre">{titre(`${S}.toutes_equipe`)}</h3>
        {nos.length ? <ul>{nos.map((r) => <li key={r.id}><button type="button" onClick={() => poser(r)}><b data-donnee>{r.titre}</b><span data-donnee>{r.texte.replace(/\s+/g, ' ')}</span></button></li>)}</ul> : <p className="c-sous">{phrase(`${S}.toutes_aucune`)}</p>}</section> : null}
      {siens.length ? <section className="c-sp-reponses" aria-labelledby="sp-articles"><h3 id="sp-articles" className="c-surtitre">{titre(`${S}.toutes_articles`)}</h3>
        <ul>{siens.map((a) => <li key={a.id}><button type="button" onClick={() => joindre(a)}><b data-donnee>{a.titre}</b><span data-donnee>{a.sous}</span></button></li>)}</ul></section> : null}
    </Dialogue>
  );
}

// ── Répondre, ou noter ────────────────────────────────────────────────────────────────────────────────────────────────────
// Écrire d'abord : nos réponses en une rangée (celles qui parlent de la même chose, puis les articles de l'Aide ; un clic pose la réponse ou joint l'article),
// le champ, puis ce qui se passe ensuite. Ctrl + Entrée envoie, comme dans l'application du client.
function Repondre({ d, articles, reponses, brouillons, alerteMinutes, relire }: { d: Demande; articles: readonly Article[]; reponses: readonly FicheDoc[]; brouillons: Brouillons; alerteMinutes: number; relire: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  // Un autre la suit (0115) : on le lit AVANT d'écrire, jamais après avoir envoyé.
  const unAutre = d.ligne.suiviePar && d.ligne.suivieParId !== moi.utilisateur ? d.ligne.suiviePar : null;
  const garde = brouillons.get(d.ligne.id);
  const [onglet, setOnglet] = useState(garde?.onglet ?? 'repondre');
  const [texte, setTexte] = useState(garde?.texte ?? '');
  const [article, setArticle] = useState(garde?.article ?? '');
  const [ensuite, setEnsuite] = useState(garde?.ensuite ?? 'attendre');
  const [note, setNote] = useState(garde?.note ?? '');
  const [toutes, setToutes] = useState(false);
  // 0124 (l'audit C09) : l'identifiant de CETTE réponse, gardé si on la renvoie après une coupure (le serveur rend alors celle qu'il a déjà, sans la
  // doubler) ; un nouveau pour la suivante. Gardé avec le brouillon (l'audit 1.42.0, A07) : changer de demande et revenir ne le perd pas.
  const commande = useRef(garde?.commande ?? crypto.randomUUID());
  useEffect(() => {
    if (texte.trim() || article || note.trim()) brouillons.set(d.ligne.id, { texte, article, commande: commande.current, note, onglet, ensuite });
    else brouillons.delete(d.ligne.id);
  }, [brouillons, d.ligne.id, texte, article, note, onglet, ensuite]);
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const prenom = prenomDe(d.personne.nom);
  // Le curseur revient dans le champ, à l'image suivante : après un geste, il ne reste qu'à écrire.
  const auChamp = (ici?: number) => requestAnimationFrame(() => {
    const zone = document.querySelector<HTMLTextAreaElement>('.c-sp-repondre textarea');
    zone?.focus();
    if (zone && ici !== undefined) zone.setSelectionRange(ici, ici);
  });
  const nos = (d.propositions ?? []).flatMap((id) => reponses.filter((r) => r.id === id));
  const siens = d.suggestions.flatMap((id) => articles.filter((a) => a.id === id));
  const pose = (r: FicheDoc) => poserReponse(r.texte, prenom);
  // Une réponse validée (0133), posée pour cette personne : seule dans un champ vide ou à la place d'une autre qu'on n'a pas touchée, sinon sous ce qui est
  // déjà écrit ; posée une seconde fois, elle se retire.
  const inserer = (r: FicheDoc) => {
    const t = pose(r), avant = texte.trim();
    setTexte(avant.includes(t) ? avant.replace(t, '').trim() : !avant || reponses.some((x) => pose(x) === avant) ? t : `${texte.trimEnd()}\n\n${t}`);
    auChamp();
  };
  // Un article part joint. Sur une réponse encore vide, il en pose aussi le début : le curseur attend sur la ligne vide sous « Bonjour Lina, ».
  const joindre = (a: Article) => {
    const pris = article === a.id;
    setArticle(pris ? '' : a.id);
    if (pris || texte.trim()) { auChamp(); return; }
    const debut = dire(`${S}.modele`, { prenom, titre: a.titre });
    setTexte(debut);
    auChamp(debut.indexOf('\n\n') + 2);
  };
  // Trois puces au plus, dont deux articles : au-delà, leurs titres se coupent et on ne sait plus ce qu'on pose. Le reste est derrière « Toutes ».
  const puces = [...nos.map((r) => ({ cle: r.id, titre: r.titre, prise: texte.includes(pose(r)), article: false, faire: () => inserer(r) })),
    ...siens.slice(0, 2).map((a) => ({ cle: a.id, titre: a.titre, prise: article === a.id, article: true, faire: () => joindre(a) }))].slice(0, 3);

  const envoyer = async () => {
    if (texte.trim().length < 3) { setRefus(phrase(`${S}.reponse_vide`)); setFaute((n) => n + 1); return; }
    setOccupe(true);
    try {
      const r = await api('POST', `/console/support/demandes/${d.ligne.id}/repondre`, { texte: texte.trim(), article: article || null, commande: commande.current, ensuite });
      if (!r) return;
      // La réponse d'avant est partie avec un autre texte (l'audit 1.42.0, A07) : celle-ci est une nouvelle réponse — une commande neuve, la conversation
      // relue, ce qui est écrit reste dans le champ.
      if (r.statut === 409 && r.corps.champ === 'commande') {
        commande.current = crypto.randomUUID();
        brouillons.set(d.ligne.id, { texte, article, commande: commande.current, note, onglet, ensuite });
        setRefus(refusDe(r)); relire(); return;
      }
      // Un refus qui ne porte pas sur le texte vient de ce qui a bougé ailleurs (la demande close entre-temps) : l'écran se relit pour le montrer, la
      // réponse reste gardée.
      if (r.statut !== 201) { setRefus(refusDe(r)); if (r.corps.champ === 'texte') setFaute((n) => n + 1); else relire(); return; }
      setTexte(''); setArticle(''); setRefus(null); setEnsuite('attendre');
      commande.current = crypto.randomUUID();
      toast(phrase(ensuite === 'clore' ? `${S}.envoyee_close` : `${S}.envoyee`, { prenom }));
      relire();
    } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
  };
  const poserLaNote = async () => {
    if (note.trim().length < 3) { setRefus(phrase(`${S}.np.courte`)); setFaute((n) => n + 1); return; }
    setOccupe(true);
    try {
      const r = await api('POST', `/console/support/demandes/${d.ligne.id}/notes`, { texte: note.trim() });
      if (!r) return;
      if (r.statut !== 201) { setRefus(refusDe(r)); setFaute((n) => n + 1); return; }
      setNote(''); setRefus(null); setOnglet('repondre');
      toast(phrase(`${S}.np.posee`));
      relire();
    } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
  };
  const partir = (e?: FormEvent) => { e?.preventDefault(); if (!occupe) void (onglet === 'note' ? poserLaNote() : envoyer()); };
  const touche = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); partir(); return; }
    if (onglet === 'repondre' && e.key === '/' && !texte && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setToutes(true); }
  };
  const vers = (o: Brouillon['onglet']) => { setOnglet(o); setRefus(null); auChamp(); };
  const joint = article ? articles.find((a) => a.id === article) : undefined;
  return (
    <form className={`c-sp-repondre${onglet === 'note' ? ' c-sp-noter' : ''}`} onSubmit={partir} aria-label={titre(`${S}.onglets`)}>
      <div className="c-sp-onglets" role="group" aria-label={titre(`${S}.onglets`)}>
        <button type="button" aria-pressed={onglet === 'repondre'} onClick={() => vers('repondre')}>{titre(`${S}.onglet.repondre`, { prenom })}</button>
        <button type="button" aria-pressed={onglet === 'note'} onClick={() => vers('note')}>{titre(`${S}.onglet.note`)}</button>
      </div>
      {onglet === 'repondre' ? (
        <>
          {unAutre ? <p className="c-sp-un-autre"><Icone nom="info" taille={16} />{phrase(`${S}.s.un_autre`, { nom: prenomDe(unAutre) })}</p> : null}
          <div className="c-sp-types">
            <span className="c-sp-types-titre">{titre(`${S}.types_court`)}</span>
            {puces.map((p) => (
              <button key={p.cle} type="button" className="c-sp-type" aria-pressed={p.prise} onClick={p.faire} title={p.titre} {...(p.article ? { 'data-article': p.cle } : {})}>
                {p.article ? <Icone nom="trombone" taille={14} /> : null}<span data-donnee>{p.titre}</span>
              </button>
            ))}
            <button type="button" className="c-sp-toutes" onClick={() => setToutes(true)} title={titre(`${S}.toutes_etiquette`)}>{titre(`${S}.toutes`)} <kbd aria-hidden="true">{dire(`${S}.toutes_touche`)}</kbd></button>
          </div>
          <Zone key="reponse" libelle={titre(`${S}.ta_reponse`)} libelleCache placeholder={titre(`${S}.repondre_a`, { prenom })} valeur={texte} changer={setTexte} max={4000} faute={faute > 0} n={faute} touche={touche} />
          {joint ? (
            <p className="c-sp-joint" data-article={joint.id}><Icone nom="trombone" taille={15} /><span>{titre(`${S}.article_pose`, { titre: joint.titre })}</span>
              <button type="button" onClick={() => setArticle('')} aria-label={titre(`${S}.article_retirer`)} title={titre(`${S}.article_retirer`)}><Icone nom="croix" taille={14} /></button></p>
          ) : null}
        </>
      ) : <Zone key="note" libelle={titre(`${S}.np.nouvelle`)} libelleCache placeholder={titre(`${S}.np.nouvelle_place`)} valeur={note} changer={setNote} max={2000} faute={faute > 0} n={faute} touche={touche} />}
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
      <div className="c-sp-repondre-pied">
        {onglet === 'repondre' ? (
          <>
            <span className="c-sp-sous-champ" title={phrase(`${S}.non_lu_aide`, { prenom, n: alerteMinutes })}>{titre(`${S}.non_lu`, { n: alerteMinutes })}</span>
            <label className="c-sp-ensuite"><span>{titre(`${S}.ensuite`)}</span>
              <select value={ensuite} onChange={(e) => setEnsuite(e.target.value === 'clore' ? 'clore' : 'attendre')}>
                {(['attendre', 'clore'] as const).map((x) => <option key={x} value={x}>{titre(`${S}.ensuite.${x}`)}</option>)}
              </select>
            </label>
            <Bouton ton="principal" type="submit" occupe={occupe}>{titre(`${S}.envoyer`)}</Bouton>
          </>
        ) : (
          <>
            <span className="c-sp-sous-champ"><Icone nom="cache" taille={15} />{phrase(`${S}.note_aide`, { prenom })}</span>
            <Bouton type="submit" occupe={occupe}>{titre(`${S}.np.poser`)}</Bouton>
          </>
        )}
      </div>
      {toutes ? <ToutesLesReponses reponses={reponses} articles={articles} fermer={() => { setToutes(false); auChamp(); }} poser={(r) => { setToutes(false); inserer(r); }} joindre={(a) => { setToutes(false); if (article === a.id) auChamp(); else joindre(a); }} /> : null}
    </form>
  );
}

// L'incident qui la cause, la version qui la corrige (0126), l'évolution qu'elle réclame (0134) : une ligne sous l'en-tête, même close.
function Liens({ d, enService, evolution }: { d: Demande; enService: string | null; evolution: EvolutionDe | null }) {
  const l = d.ligne, L = `${S}.l`;
  if (!l.incident && !l.correction && !evolution) return null;
  return (
    <div className="c-sp-attaches">
      {l.incident ? (
        <span className="c-sp-attache"><Icone nom="alerte" taille={14} />
          <span><span className="c-mono" data-donnee>{l.incident.ref}</span>{' · '}<span data-donnee>{l.incident.titre}</span>{' · '}{l.incident.closLe ? dire(`${L}.incident_clos`) : dire(`${L}.incident_en_cours`)}</span></span>
      ) : null}
      {l.correction ? (
        <span className="c-sp-attache"><Icone nom={l.correction.enService ? 'ok' : 'retour'} taille={14} />
          <span>{maj(l.correction.enService ? dire(`${L}.corrigee`, { version: l.correction.version }) : dire(`${L}.attendue`, { version: l.correction.version, service: enService ?? dire(`${L}.service_inconnu`) }))}</span>
          {l.correction.enService && !l.close ? <Puce ton="actif">{maj(dire(`${L}.a_dire`))}</Puce> : null}</span>
      ) : null}
      {evolution ? <span className="c-sp-attache"><Icone nom="echange" taille={14} /><span>{maj(dire(`${S}.ev.ligne`, { titre: evolution.titre }))}</span><PuceEvolution e={evolution} /></span> : null}
    </div>
  );
}

// ── La demande ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Ouverte = {
  d: Demande; articles: readonly Article[]; reponses: readonly FicheDoc[]; evolution: EvolutionDe | null; notes: readonly NotePrivee[]; faits: readonly FaitDemande[]; equipe: readonly MembreSupport[];
  enService: string | null; luLe: string | null; aujourdhui: string; maintenant: number; delais: { normale: number; urgente: number }; alerteMinutes: number;
};
export function Fil({ o, brouillons, relire, geste, choisirGeste, retour }: { o: Ouverte; brouillons: Brouillons; relire: () => void; geste: GesteDemande | null; choisirGeste: (g: GesteDemande | null) => void; retour: () => void }) {
  const { d, aujourdhui, evolution, equipe } = o;
  const { moi } = useConsole();
  const api = useApi();
  const [fenetre, setFenetre] = useState<'clore' | 'rouvrir' | 'dater' | null>(null);
  const [occupe, setOccupe] = useState(false);
  const l = d.ligne, close = d.etat.etat === 'close', ligne = { ...l, etat: d.etat };
  const L = `${S}.l`, K = `${S}.s`, J = 'console.ecran.jour';

  // Un geste d'un clic (la prendre, la confier, la reporter, la reprendre) : il se refait dans l'autre sens, il ne demande donc rien d'abord.
  const envoyer = useCallback((chemin: string, corps: Record<string, unknown>, dit: string) => {
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', `/console/support/demandes/${l.id}/${chemin}`, corps);
        if (!r) return;
        if (r.statut === 200) toast(dit); else toast(refusDe(r), true);
        relire();
      } catch (x) { toast(panneDe(x), true); } finally { setOccupe(false); }
    })();
  }, [api, l.id, relire]);
  const reporter = (au: string | null, mot = '') => envoyer('reporter', { au, ...(mot.length >= 3 ? { motif: mot } : {}) }, au ? phrase(`${J}.reportee`, { quand: jourProche(au, aujourdhui) }) : phrase(`${J}.remise`));

  const mienne = l.suivieParId === moi.utilisateur, qui = mienne ? titre(`${S}.qui.toi`) : l.suiviePar ? titre(`${S}.qui.nom`, { nom: prenomDe(l.suiviePar) }) : titre(`${S}.qui.personne`);
  // Au téléphone, le nom seul : le visage est à côté, et la place manque.
  const quiCourt = <span className="c-sp-qui-court">{mienne ? titre(`${S}.qui.toi_court`) : l.suiviePar ? <span data-donnee>{prenomDe(l.suiviePar)}</span> : qui}</span>;
  const quiPeut: ActionLigne[] = [
    ...(mienne ? [] : [{ icone: 'personne' as const, titre: titre(`${S}.qui.prendre`), sous: phrase(`${S}.qui.prendre_sous`), faire: () => envoyer('suivre', {}, phrase(`${S}.qui.prise`)) }]),
    ...equipe.filter((m) => m.id !== l.suivieParId && m.id !== moi.utilisateur).map((m, i) => ({ titre: m.nom, nomPropre: true, sous: titre(`${S}.qui.confier_sous`, { role: dire(`console.ecran.role.${m.role}`) }),
      faire: () => envoyer('suivre', { membre: m.id }, phrase(`${S}.qui.confiee`, { nom: m.nom })), ...(i === 0 && !mienne ? { trait: true } : {}) })),
  ];
  const report = close ? [] : gestesDuReport({ aujourdhui, max: d.reportMax ?? null, au: d.etat.etat === 'reportee' ? d.etat.jusquAu : null, remettre: () => reporter(null), reporter: (x) => reporter(x), dater: () => setFenetre('dater') });
  const autres: ActionLigne[] = [
    { icone: 'alerte', titre: titre(l.priorite === 'urgente' ? `${K}.normale.titre` : `${K}.urgente.titre`), sous: phrase(l.priorite === 'urgente' ? `${K}.normale.sous` : `${K}.urgente.sous`), faire: () => choisirGeste('priorite') },
    { icone: 'serveur', titre: titre(l.technique ? `${K}.levee.titre` : `${K}.attend.titre`), sous: phrase(l.technique ? `${K}.levee.sous` : `${K}.attend.sous`), faire: () => choisirGeste('technique') },
    // 0126 : l'incident qui la cause, la version qui la corrige.
    { icone: 'alerte', titre: titre(l.incident ? `${L}.delier.titre` : `${L}.lier.titre`), sous: phrase(l.incident ? `${L}.delier.sous` : `${L}.lier.sous`, { ref: l.incident?.ref ?? '' }), faire: () => choisirGeste('incident') },
    { icone: 'retour', titre: titre(l.correction ? `${L}.retirer.titre` : `${L}.noter.titre`), sous: phrase(l.correction ? `${L}.retirer.sous` : `${L}.noter.sous`, { version: l.correction?.version ?? '' }), faire: () => choisirGeste('correction') },
    // 0134 : ce qu'elle réclame et que SkanFact ne fait pas encore. Détacher se fait d'un geste (il se répare en la rattachant de nouveau).
    { icone: 'echange', titre: titre(evolution ? `${S}.ev.x.titre` : `${S}.ev.r.menu`), sous: phrase(evolution ? `${S}.ev.x.sous` : `${S}.ev.r.sous`, { titre: evolution?.titre ?? '' }),
      faire: () => { if (evolution) envoyer('evolution', { evolution: null }, phrase(`${S}.ev.x.fait`, { titre: evolution.titre })); else choisirGeste('evolution'); } },
  ];

  const bande = bandeDe(ligne, { aujourdhui, maintenant: o.maintenant, delais: o.delais, luLe: o.luLe });
  const titreArticle = (id: string) => o.articles.find((a) => a.id === id)?.titre ?? id;
  const elements = dansLOrdre(d.messages, o.notes, o.faits);
  // Le dernier mot à l'écran : à l'ouverture, et quand quelque chose arrive — sauf si on lisait plus haut dans la conversation.
  const liste = useRef<HTMLOListElement>(null);
  const enBas = useRef(true);
  const nombre = elements.length;
  useLayoutEffect(() => {
    const el = liste.current;
    if (el && enBas.current) el.scrollTop = el.scrollHeight;
  }, [nombre]);
  // La place de la conversation change (la fenêtre, le champ qui grandit, une ligne qui s'ajoute) : on garde le bas en vue.
  useEffect(() => {
    const el = liste.current;
    if (!el) return undefined;
    const o2 = new ResizeObserver(() => { if (enBas.current) el.scrollTop = el.scrollHeight; });
    o2.observe(el);
    return () => o2.disconnect();
  }, []);
  const defiler = () => { const el = liste.current; if (el) enBas.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };
  const garde = brouillons.get(l.id)?.texte.trim();
  const apres = () => { choisirGeste(null); setFenetre(null); relire(); };
  return (
    <section className="c-sp-fil" id="sp-fil" aria-labelledby="sp-fil-titre">
      <button type="button" className="c-sp-retour" onClick={retour}><Icone nom="droite" taille={17} />{titre(`${S}.retour_liste`)}</button>
      <div className="c-sp-fil-tete">
        <h2 id="sp-fil-titre" data-donnee>{l.sujet}</h2>
        <div className="c-sp-fil-ligne">
          <p className="c-sp-fil-sous">
            <span className="c-mono" data-donnee>{refDemande(l.numero)}</span>, <span className="c-sp-fil-chez"><a href={l.entreprise.cabinet ? `#/cabinets/${l.entreprise.id}` : `#/clients/${l.entreprise.id}`} data-donnee>{l.entreprise.nom}</a>, </span>
            {/* Reçue autrement que dans l'application, elle ne se répond pas pareil : on le lit d'abord. */}
            {l.canal === 'application' ? null : <>{dire(`${S}.canal.${l.canal}`)}, </>}{l.noteePar ? <>{dire(`${S}.notee_par`, { nom: prenomDe(l.noteePar) })}, </> : null}<span title={quand(l.ouverteLe, aujourdhui)}>{dire(`${S}.ouverte`, { quand: jourProche(jourDe(l.ouverteLe), aujourdhui) })}</span>
          </p>
          {close ? null : (
            <div className="c-sp-suivi" aria-busy={occupe || undefined}>
              {quiPeut.length ? (
                <MenuLigne actions={quiPeut} classe="c-btn c-btn-petit c-sp-qui" etiquette={titre(`${S}.qui.menu`, { qui: maj(qui) })} note={phrase(`${S}.qui.note`)}
                  bouton={<>{l.suiviePar ? <Visage nom={l.suiviePar} id={l.suivieParId} equipe={equipe} /> : <span className="c-au-visage c-au-sans"><Icone nom="personne" taille={13} /></span>}<span className="c-sp-qui-dit">{qui}</span>{quiCourt}<Icone nom="bas" taille={15} /></>} />
              ) : <span className="c-sp-qui c-sp-qui-seul">{l.suiviePar ? <Visage nom={l.suiviePar} id={l.suivieParId} equipe={equipe} /> : null}<span>{qui}</span></span>}
              {report.length ? (
                <MenuLigne actions={report} classe="c-btn c-btn-petit" etiquette={titre(`${J}.reporter_etiquette`, { quoi: refDemande(l.numero) })} note={d.reportMax === plusJours(aujourdhui, 1) ? phrase(`${J}.demain_au_plus`) : null}
                  bouton={<><Icone nom="horloge" taille={15} />{titre(`${J}.reporter`)}</>} />
              ) : null}
              <Bouton petit icone="ok" onClick={() => setFenetre('clore')}>{titre(`${S}.clore`)}</Bouton>
              <MenuLigne etiquette={titre(`${K}.menu`)} actions={autres} />
            </div>
          )}
        </div>
      </div>
      <div className={`c-sp-bande c-sp-bande-${bande.ton}`}>
        <span className={`c-au-ou c-au-ou-${bande.ton}`}>{bande.mot}</span>
        <span className="c-sp-bande-dit">{bande.suite}{bande.cite ? <> {dire(`${S}.bande.cite`, { texte: bande.cite })}</> : null}</span>
        {d.etat.etat === 'reportee' ? <Bouton petit occupe={occupe} onClick={() => reporter(null)}>{titre(`${S}.bande.remettre`)}</Bouton>
          : d.etat.etat === 'a_reprendre' ? <Bouton petit occupe={occupe} onClick={() => reporter(null)}>{titre(`${J}.geste.fait`)}</Bouton>
            : d.etat.etat === 'attend_technique' ? <Bouton petit onClick={() => choisirGeste('technique')}>{titre(`${S}.bande.technique_repond`)}</Bouton> : null}
      </div>
      <Liens d={d} enService={o.enService} evolution={evolution} />
      <ol className="c-sp-messages" aria-label={titre(`${S}.conversation`)} ref={liste} onScroll={defiler} tabIndex={0}>
        {elements.map((e) => (e.sorte === 'fait' ? (
          <li key={`f${e.id}`} className="c-sp-fait"><span title={quand(e.le, aujourdhui)}>{faitEnMots(e.f, aujourdhui)}</span></li>
        ) : e.sorte === 'note' ? (
          <li key={`n${e.id}`} className="c-sp-msg c-sp-msg-note">
            <span className="c-sp-msg-qui"><Icone nom="cache" taille={14} /><span><b data-donnee>{e.n.auteur ? prenomDe(e.n.auteur) : '—'}</b>, {quand(e.le, aujourdhui)}, {dire(`${S}.note_vue`)}</span></span>
            <div className="c-sp-bulle" data-donnee>{typo(e.n.texte)}</div>
          </li>
        ) : (
          <li key={e.id} className={`c-sp-msg c-sp-msg-${e.m.cote}`}>
            <span className="c-sp-msg-qui"><span><b data-donnee>{e.m.cote === 'equipe' ? prenomDe(e.m.nom) : e.m.nom}</b>, {quand(e.le, aujourdhui)}{e.m.notePar ? <>, {dire(`${S}.note_par`, { nom: prenomDe(e.m.notePar) })}</> : null}</span></span>
            <div className="c-sp-bulle" data-donnee>{typo(e.m.texte)}</div>
            {e.m.article ? <span className="c-sp-article"><Icone nom="trombone" taille={14} />{dire(`${S}.article_joint`, { titre: titreArticle(e.m.article) })}</span> : null}
          </li>
        )))}
      </ol>
      {close ? (
        // À la place du champ : comment lui réécrire. Une réponse commencée avant que la demande soit close (par la personne, entre deux lectures) est gardée,
        // et le bouton qui la rend à l'écran est là où on lit qu'elle est gardée.
        <div className="c-sp-close">
          <p>{phrase(`${S}.close_rouvre`, { prenom: prenomDe(d.personne.nom) })}{garde ? <>{' '}{phrase(`${S}.brouillon_garde`)}</> : null}</p>
          <Bouton petit onClick={() => setFenetre('rouvrir')}>{titre(`${S}.rouvrir`)}</Bouton>
        </div>
      ) : <Repondre key={l.id} d={d} articles={o.articles} reponses={o.reponses} brouillons={brouillons} alerteMinutes={o.alerteMinutes} relire={relire} />}
      {fenetre === 'dater' ? <ChoisirUnJour max={d.reportMax ?? plusJours(aujourdhui, 1)} aujourdhui={aujourdhui} fermer={() => setFenetre(null)} choisir={(au, mot) => { setFenetre(null); reporter(au, mot); }} />
        : fenetre ? <FenetreMotif sorte={fenetre} demande={d} fermer={() => setFenetre(null)} fait={apres} /> : null}
      {geste === 'evolution' ? <FenetreRattacher demande={l.id} sujet={l.sujet} fermer={() => choisirGeste(null)} fait={apres} />
        : geste === 'incident' || geste === 'correction' ? <FenetreLien sorte={geste} demande={d} enService={o.enService} fermer={() => choisirGeste(null)} fait={apres} />
          : geste ? <FenetreSuivi sorte={geste} demande={d} fermer={() => choisirGeste(null)} fait={apres} /> : null}
    </section>
  );
}
