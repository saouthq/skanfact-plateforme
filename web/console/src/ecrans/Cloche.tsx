// La cloche (1.390.479 ; docs/console.md ; serveur/console/avis.ts) : ce qui concerne la personne connectée, sur chaque page, à côté du pouls. L'ouvrir, c'est l'avoir
// vu : le nombre s'éteint, et ce qui était nouveau garde sa marque tant qu'elle est ouverte. Chaque avis mène à son écran.
import { useCallback, useEffect, useRef, useState } from 'react';
import { appeler } from '../api.ts';
import { avisEnMots, pastille, titreDOnglet, type Cloche as Lue } from '../avis.ts';
import { panneDe, refusDe, useApi, useConsole, useRelireQuandOnRegarde, type Lecture } from '../contexte.ts';
import { phrase, selon, titre } from '../langue.ts';
import { quandCourt } from '../temps.ts';
import { Alerte, Bouton, Champ, Dialogue, Icone, maj, toast } from '../ui.tsx';

const K = 'console.ecran.av';
type Etat = { lue: Lue | null; ouverte: boolean; basculer: (o: boolean) => void };

export function useCloche(): Etat {
  const api = useApi();
  const [lue, setLue] = useState<Lue | null>(null);
  const [ouverte, setOuverte] = useState(false);
  // Sans passer par `useApi` : une relecture qu'on n'a pas demandée ne ramène jamais à l'entrée (une réponse en train de s'écrire y serait perdue) ; le prochain geste
  // dira que la session est finie.
  const relire = useCallback(() => {
    void (async () => {
      try { const r = await appeler<Lue>('GET', '/console/avis'); if (r.statut === 200) setLue(r.corps); } catch { /* la prochaine minute la relira : rien d'autre n'en dépend */ }
    })();
  }, []);
  useEffect(() => { relire(); }, [relire]);
  // Ouverte, elle ne se relit pas : ce qu'on vient d'y voir de nouveau perdrait sa marque sous les yeux. Derrière un autre onglet, si : le titre porte son nombre.
  useRelireQuandOnRegarde(relire, { attendre: () => ouverte, derriere: true });
  const neufs = lue?.neufs ?? 0;
  useEffect(() => { document.title = titreDOnglet(neufs); }, [neufs]);
  const basculer = useCallback((o: boolean) => {
    setOuverte(o);
    if (!o) { relire(); return; }
    if (!lue?.neufs || !lue.jusqua) return;
    setLue({ ...lue, neufs: 0 });
    void api('POST', '/console/avis/vus', { jusqua: lue.jusqua }).catch(() => undefined);
  }, [api, lue, relire]);
  return { lue, ouverte, basculer };
}

export function Cloche({ cloche }: { cloche: Etat }) {
  const { moi } = useConsole();
  const { lue, ouverte, basculer } = cloche;
  const zone = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ouverte) return undefined;
    const ailleurs = (e: MouseEvent) => { if (!zone.current?.contains(e.target as Node)) basculer(false); };
    const echap = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); basculer(false); zone.current?.querySelector<HTMLElement>('.c-cloche-bouton')?.focus(); } };
    document.addEventListener('mousedown', ailleurs);
    document.addEventListener('keydown', echap);
    return () => { document.removeEventListener('mousedown', ailleurs); document.removeEventListener('keydown', echap); };
  }, [ouverte, basculer]);
  const n = lue?.neufs ?? 0;
  return (
    <div className="c-cloche" ref={zone}>
      <button type="button" className="c-cloche-bouton" aria-expanded={ouverte} aria-label={maj(selon(n, `${K}.bouton`))} title={maj(selon(n, `${K}.bouton`))} onClick={() => basculer(!ouverte)}>
        <Icone nom="cloche" taille={19} />{n > 0 ? <b aria-hidden="true">{pastille(n)}</b> : null}
      </button>
      {ouverte ? (
        <section className="c-cloche-liste" aria-label={titre(`${K}.titre`)}>
          <header><h2>{titre(`${K}.titre`)}</h2><a href={moi.role === 'direction' ? '#/equipe?vue=moi' : '#/equipe'} onClick={() => basculer(false)}>{titre(`${K}.reglage`)}</a></header>
          {lue?.avis.length ? (
            <ul>
              {lue.avis.map((a) => {
                const d = avisEnMots(a);
                return (
                  <li key={a.cle}>
                    <a href={d.href} onClick={() => basculer(false)} {...(a.neuf ? { 'data-neuf': '' } : {})}>
                      <span className={`c-ligne-icone c-au-icone-${d.ton}`}><Icone nom={d.icone} taille={17} /></span>
                      <span className="c-cloche-texte"><b {...(d.nom ? { 'data-donnee': true } : {})}>{d.titre}</b><span data-donnee>{d.dit}</span>{d.note ? <small data-donnee>{maj(d.note)}</small> : null}</span>
                      <time dateTime={a.le} data-donnee>{maj(quandCourt(a.le, moi.aujourdhui))}</time>
                      {a.neuf ? <span className="c-cache">{titre(`${K}.neuf`)}</span> : null}
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : <p className="c-cloche-vide">{phrase(lue ? `${K}.vide` : `${K}.pas_lue`)}</p>}
        </section>
      ) : null}
    </div>
  );
}

// Qui entre avec le code du téléphone ne prouve jamais son adresse en se connectant : sans ce geste, aucun e-mail ne partirait. Le code y arrive, il se tape ici.
function VerifierMonAdresse({ adresse, premiere, fermer, fait }: { adresse: string; premiere: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const [demande, setDemande] = useState(premiere);
  const [code, setCode] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const refuser = (texte: string, auChamp: boolean) => { setRefus(texte); setFaute((f) => (auChamp ? f + 1 : 0)); };
  const geste = (f: () => Promise<void>) => { void (async () => { setOccupe(true); try { await f(); } catch (x) { refuser(panneDe(x), false); } finally { setOccupe(false); } })(); };
  const verifier = () => {
    if (!code.trim()) { refuser(phrase(`${K}.v.code_vide`), true); return; }
    geste(async () => {
      const r = await api('POST', '/console/moi/adresse/verifier/confirmer', { demande, code: code.trim() });
      if (!r) return;
      if (r.statut === 200) { fait(); return; }
      refuser(refusDe(r), r.corps.champ === 'code');
    });
  };
  const renvoyer = () => geste(async () => {
    const r = await api<{ demande: string }>('POST', '/console/moi/adresse/verifier');
    if (!r) return;
    if (r.statut !== 200) { refuser(refusDe(r), false); return; }
    setDemande(r.corps.demande); setCode(''); setRefus(null); setFaute(0);
    toast(phrase(`${K}.v.renvoye`));
  });
  return (
    <Dialogue titre={titre(`${K}.v.titre`)} sous={phrase(`${K}.v.sous`, { adresse })} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={verifier}>{titre(`${K}.v.bouton`)}</Bouton>
      </>}>
      <Champ libelle={titre(`${K}.v.code`)} inputMode="numeric" autoComplete="one-time-code" valeur={code} changer={setCode} premier faute={faute > 0} n={faute} />
      <span><Bouton petit desactive={occupe} onClick={renvoyer}>{titre(`${K}.v.renvoyer`)}</Bouton></span>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// « Ton compte » : ce qui prévient aussi par e-mail. La cloche, elle, dit toujours tout. Une adresse jamais vérifiée ne reçoit rien : les cases attendent, et la vérifier est
// l'étape suivante (`presse` : le bouton principal de la page).
const SORTES = ['client', 'confie', 'nouveau'] as const;
export function CeQuiMePrevient({ lu, relire, presse }: { lu: Lecture<Lue>; relire: () => void; presse: boolean }) {
  const { moi } = useConsole();
  const api = useApi();
  // Ce qu'on vient de cocher se voit tout de suite : la prochaine lecture dira la même chose.
  const [pose, setPose] = useState<Partial<Record<(typeof SORTES)[number], boolean>>>({});
  const [occupe, setOccupe] = useState<string | null>(null);
  const [demande, setDemande] = useState<string | null>(null);
  const regler = (sorte: (typeof SORTES)[number], courriel: boolean) => {
    void (async () => {
      setOccupe(sorte);
      try {
        const x = await api('POST', '/console/avis/reglage', { sorte, courriel });
        if (!x) return;
        if (x.statut !== 200) { toast(refusDe(x), true); return; }
        setPose((y) => ({ ...y, [sorte]: courriel }));
        toast(phrase(courriel ? `${K}.r.oui` : `${K}.r.non`));
      } catch (x) { toast(panneDe(x), true); } finally { setOccupe(null); }
    })();
  };
  // Le code part tout de suite : la fenêtre ne s'ouvre que s'il est parti.
  const demander = () => {
    void (async () => {
      setOccupe('adresse');
      try {
        const x = await api<{ demande: string }>('POST', '/console/moi/adresse/verifier');
        if (!x) return;
        if (x.statut === 200) setDemande(x.corps.demande); else toast(refusDe(x), true);
      } catch (x) { toast(panneDe(x), true); } finally { setOccupe(null); }
    })();
  };
  const r = lu.etat === 'lu' ? { ...lu.donnees.reglage, ...pose } : null, part = Boolean(r?.relais && r.verifiee);
  return (
    <section className="c-en-bloc c-cp-avis" aria-labelledby="cp-avis">
      <div className="c-en-tete"><h2 id="cp-avis">{titre(`${K}.r.titre`)}</h2>
        {r ? <p>{phrase(!r.relais ? `${K}.r.sous_sans_relais` : r.verifiee ? `${K}.r.sous` : `${K}.r.sous_non_verifiee`, { adresse: r.adresse })}</p> : null}</div>
      {lu.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{lu.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
      {r?.relais && !r.verifiee ? <p className="c-cp-verifier"><Bouton ton={presse ? 'principal' : 'secondaire'} occupe={occupe === 'adresse'} onClick={demander}>{titre(`${K}.r.verifier`)}</Bouton></p> : null}
      {r ? (
        <ul>
          {SORTES.filter((s) => s !== 'nouveau' || moi.role === 'direction').filter((s) => s !== 'client' || moi.role !== 'technique').map((s) => (
            <li key={s}><label className="c-vs-sujet"><input type="checkbox" checked={r[s]} disabled={occupe !== null || !part} onChange={(e) => regler(s, e.target.checked)} />
              <span className="c-vs-sujet-texte"><b>{titre(`${K}.r.${s}`)}</b><span className="c-vs-sujet-sous">{phrase(`${K}.r.${s}_sous`)}</span></span></label></li>
          ))}
        </ul>
      ) : null}
      {demande && r ? <VerifierMonAdresse adresse={r.adresse} premiere={demande} fermer={() => setDemande(null)} fait={() => { setDemande(null); toast(phrase(`${K}.v.fait`)); relire(); }} /> : null}
    </section>
  );
}
