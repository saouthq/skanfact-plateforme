// Les fenêtres du support (Support.tsx ; docs/support.md) : clore et rouvrir ; urgente ou normale, chez la technique ou de retour ; l'incident qui la cause et
// la version qui la corrige ; noter une demande reçue ailleurs, d'abord pour quel client. Chacune dit ce qui va se passer, et demande son motif quand le
// geste entre au journal.
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { dire, phrase, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { refDemande } from '../histoire.ts';
import type { Demande } from '../support.ts';
import { telephoneLisible } from '../telephone.ts';
import type { Canal } from '../types.ts';
import { Alerte, Avatar, Bouton, Champ, Choix, Dialogue, maj, toast, Vide, Zone } from '../ui.tsx';

// ── Clore, rouvrir ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function FenetreMotif({ sorte, demande, fermer, fait }: { sorte: 'clore' | 'rouvrir'; demande: Demande; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const k = `console.ecran.support.g.${sorte}`;
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', `/console/support/demandes/${demande.ligne.id}/${sorte}`, { motif: motif.trim() });
        if (!r) return;
        if (r.statut !== 200) { setRefus(refusDe(r)); return; }
        toast(phrase(`${k}.fait`));
        fait();
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${k}.titre`)} sous={`${refDemande(demande.ligne.numero)} · ${demande.ligne.sujet}`} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${k}.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{(sorte === 'clore' ? ['p1', 'p2'] : ['p1']).map((p) => <li key={p}>{phrase(`${k}.${p}`)}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${k}.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} premier />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── La priorité, l'attente de la technique (0115) ───────────────────────────────────────────────────────────────────────
export type SorteSuivi = 'priorite' | 'technique';
export function FenetreSuivi({ sorte, demande, fermer, fait }: { sorte: SorteSuivi; demande: Demande; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const l = demande.ligne;
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  // Ce que le geste devient : la priorité et l'attente basculent.
  const vers = sorte === 'priorite' ? (l.priorite === 'urgente' ? 'normale' : 'urgente') : l.technique ? 'levee' : 'attend';
  const k = `console.ecran.support.s.${vers}`;
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    const corps = sorte === 'priorite' ? { priorite: vers, motif: motif.trim() } : { attend: !l.technique, motif: motif.trim() };
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', `/console/support/demandes/${l.id}/${sorte}`, corps);
        if (!res) return;
        if (res.statut !== 200) { setRefus(refusDe(res)); return; }
        toast(phrase(`${k}.fait`));
        fait();
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${k}.fenetre`)} sous={`${refDemande(l.numero)} · ${l.sujet}`} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${k}.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2'].map((x) => <li key={x}>{phrase(`${k}.${x}`)}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${k}.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} premier />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── L'incident qui la cause, la version qui la corrige (0126) ────────────────────────────────────────────────────────────
type IncidentALier = { id: string; ref: string; titre: string; gravite: string; ouvertLe: string; closLe: string | null };
export function FenetreLien({ sorte, demande, enService, fermer, fait }: { sorte: 'incident' | 'correction'; demande: Demande; enService: string | null; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const l = demande.ligne;
  const L = 'console.ecran.support.l';
  // Lier ou délier, noter ou retirer : le geste se lit sur ce que la demande porte déjà.
  const k = sorte === 'incident' ? (l.incident ? `${L}.delier` : `${L}.lier`) : (l.correction ? `${L}.retirer` : `${L}.noter`);
  const choisir = (sorte === 'incident' && !l.incident) || (sorte === 'correction' && !l.correction);
  const [incidents, setIncidents] = useState<IncidentALier[] | null>(null);
  const [incident, setIncident] = useState('');
  const [version, setVersion] = useState('');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<{ texte: string; champ: 'incident' | 'version' | 'motif' | null } | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => {
    if (sorte !== 'incident' || l.incident) return undefined;
    let fini = false;
    void (async () => {
      const res = await api('GET', '/console/support/incidents').catch(() => null);
      if (fini || !res) return;
      const liste = res.statut === 200 ? (res.corps as { incidents: IncidentALier[] }).incidents : [];
      setIncidents(liste);
      setIncident(liste[0]?.id ?? '');
    })();
    return () => { fini = true; };
  }, [api, sorte, l.incident]);
  const envoyer = () => {
    const faux = (texte: string, champ: 'incident' | 'version' | 'motif') => { setRefus({ texte, champ }); setFaute((n) => n + 1); };
    if (sorte === 'incident' && choisir && !incident) { faux(phrase(`${L}.lier.aucun`), 'incident'); return; }
    if (sorte === 'correction' && choisir && !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version.trim())) { faux(phrase(`${L}.noter.illisible`), 'version'); return; }
    if (motif.trim().length < 3) { faux(phrase('console.ecran.geste.motif_court'), 'motif'); return; }
    const corps = sorte === 'incident' ? { incident: choisir ? incident : null, motif: motif.trim() } : { version: choisir ? version.trim() : null, motif: motif.trim() };
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', `/console/support/demandes/${l.id}/${sorte}`, corps);
        if (!res) return;
        if (res.statut !== 200) { setRefus({ texte: refusDe(res), champ: null }); return; }
        toast(phrase(`${k}.fait`, { ref: l.incident?.ref ?? incidents?.find((i) => i.id === incident)?.ref ?? '', version: choisir ? version.trim() : l.correction?.version ?? '' }));
        fait();
      } catch (x) { setRefus({ texte: panneDe(x), champ: null }); } finally { setOccupe(false); }
    })();
  };
  const sans = sorte === 'incident' && choisir && incidents !== null && incidents.length === 0;
  return (
    <Dialogue titre={titre(`${k}.fenetre`)} sous={`${refDemande(l.numero)} · ${l.sujet}`} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={sans || (sorte === 'incident' && choisir && incidents === null)} onClick={envoyer}>{titre(`${k}.bouton`)}</Bouton>
      </>}>
      {sorte === 'incident' && choisir ? (
        sans ? <Vide>{phrase(`${L}.lier.vide`)}</Vide>
          : incidents === null ? <p className="c-sous">{phrase('console.ecran.lecture')}</p>
            : <Choix libelle={titre(`${L}.lier.quel`)} aide={phrase(`${L}.lier.quel_aide`)} valeur={incident} changer={setIncident}
                options={incidents.map((i) => ({ valeur: i.id, texte: `${i.ref} · ${i.titre} (${dire(i.closLe ? `${L}.incident_clos` : `${L}.incident_en_cours`)})`, donnee: true }))} />
      ) : null}
      {sorte === 'correction' && choisir ? (
        <Champ libelle={titre(`${L}.noter.version`)} aide={phrase(`${L}.noter.version_aide`, { service: enService ?? dire(`${L}.service_inconnu`) })}
          valeur={version} changer={setVersion} placeholder="1.32.0" inputMode="decimal" faute={refus?.champ === 'version'} n={faute} premier />
      ) : null}
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2'].map((x) => <li key={x}>{phrase(`${k}.${x}`, { ref: l.incident?.ref ?? '', version: l.correction?.version ?? '' })}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${k}.motif_aide`)} valeur={motif} changer={setMotif} faute={refus?.champ === 'motif'} n={faute} premier={!choisir} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus.texte}</Alerte> : null}
    </Dialogue>
  );
}

// ── Noter une demande reçue ailleurs ───────────────────────────────────────────────────────────────────────────────────
// Un e-mail, un message WhatsApp, un appel : la demande se range au nom d'une personne de ce client, qui la lira dans son
// application avec la réponse. Notée, elle s'ouvre dans l'écran Support pour y répondre tout de suite.
type Personne = { id: string; nom: string; roles: string[] };
// `personne`, `recue` : ce qu'on sait déjà quand on l'a cherchée d'après son téléphone (NoterDemandeDe).
export function NoterDemande({ client, personne, recue = 'email', fermer }: { client: { id: string; nom: string }; personne?: string; recue?: Canal; fermer: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [personnes, relirePersonnes] = useLecture<{ personnes: Personne[] }>(`/console/support/personnes/${client.id}`);
  const [qui, setQui] = useState('');
  const [canal, setCanal] = useState<Canal>(recue);
  const [sujet, setSujet] = useState('');
  const [texte, setTexte] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const liste = personnes.etat === 'lu' ? personnes.donnees.personnes : [];
  const choisi = qui || (liste.find((p) => p.nom === personne) ?? liste[0])?.id || '';
  const refuser = (champ: string, texteRefus: string) => { setRefus(texteRefus); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const envoyer = () => {
    if (!choisi) { refuser('qui', phrase('console.ecran.support.g.noter.sans_personne')); return; }
    if (sujet.trim().length < 3) { refuser('sujet', phrase('console.ecran.support.g.noter.sujet_court')); return; }
    if (/[<>]/.test(sujet)) { refuser('sujet', phrase('console.ecran.support.g.noter.sans_balise')); return; }
    if (texte.trim().length < 3) { refuser('texte', phrase('console.ecran.support.g.noter.texte_court')); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api<{ id: string }>('POST', '/console/support/demandes', { entreprise: client.id, demandeur: choisi, canal, sujet: sujet.trim(), texte: texte.trim() });
        if (!r) return;
        if (r.statut !== 201) { refuser(typeof r.corps.champ === 'string' ? r.corps.champ : '', refusDe(r)); return; }
        toast(phrase('console.ecran.support.g.noter.fait'));
        // Fermée pour de bon AVANT de changer d'adresse : encore là, la fenêtre retiendrait la page comme une saisie qu'on abandonne, et la demande notée ne
        // s'ouvrait pas.
        flushSync(fermer);
        location.hash = `#/support?demande=${r.corps.id}`;
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const k = 'console.ecran.support.g.noter';
  return (
    <Dialogue titre={titre(`${k}.titre`)} pour={client.nom} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={personnes.etat === 'lu' && !liste.length} onClick={envoyer}>{titre(`${k}.bouton`)}</Bouton>
      </>}>
      <p className="c-sp-intro">{phrase(`${k}.sous`)}</p>
      {personnes.etat === 'panne' ? <Alerte ton="danger"><span>{personnes.texte}</span><span><Bouton petit onClick={relirePersonnes}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte> : null}
      {personnes.etat === 'lu' && !liste.length ? <Alerte ton="info">{phrase(`${k}.sans_personne`)}</Alerte> : null}
      {liste.length ? (
        <Choix libelle={titre(`${k}.qui`)} aide={phrase(`${k}.qui_aide`)} valeur={choisi} changer={setQui}
          options={liste.map((p) => ({ valeur: p.id, texte: p.roles.length ? `${p.nom} (${p.roles.map((r) => dire(`role.${r}`)).join(', ')})` : p.nom, donnee: true }))} />
      ) : null}
      <Choix libelle={titre(`${k}.canal`)} valeur={canal} changer={(v) => setCanal(v === 'whatsapp' || v === 'telephone' ? v : 'email')}
        options={(['email', 'whatsapp', 'telephone'] as const).map((c) => ({ valeur: c, texte: maj(dire(`console.ecran.support.canal.${c}`)) }))} />
      <Champ libelle={titre(`${k}.sujet`)} aide={phrase(`${k}.sujet_aide`)} valeur={sujet} changer={setSujet} premier {...fauteDe('sujet')} />
      <Zone libelle={titre(`${k}.texte`)} aide={phrase(`${k}.texte_aide`)} valeur={texte} changer={setTexte} max={4000} {...fauteDe('texte')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Pour quel client ? ──────────────────────────────────────────────────────────────────────────────────────────────────
// Du support, on ne sait pas encore pour qui : un nom, un numéro, ou le téléphone de qui appelle. La même recherche que celle du haut (/console/chercher) ;
// trouvée par son téléphone, la personne est déjà choisie dans la fenêtre d'après.
type Trouve = { id: string; nom: string; sous: string[]; personne?: string };
type Rendu = { q: string; clients: { id: string; sorte: 'entreprise' | 'groupe' | 'tenu' | 'cabinet'; nom: string; numero: string | null; ville: string | null; qui: string | null }[];
  personnes: { nom: string; telephone: string | null; entreprise: { id: string; nom: string; cabinet: boolean } }[] };
export function NoterDemandeDe({ fermer }: { fermer: () => void }) {
  const api = useApi();
  const [q, setQ] = useState('');
  const [rendu, setRendu] = useState<Rendu | null>(null);
  const [choisi, setChoisi] = useState<Trouve | null>(null);
  const cherche = q.trim();
  useEffect(() => {
    if (cherche.length < 2) { setRendu(null); return undefined; }
    let vif = true;
    const t = setTimeout(() => { void api<Rendu>('GET', `/console/chercher?q=${encodeURIComponent(cherche)}`).then((r) => { if (vif && r?.statut === 200) setRendu(r.corps); }).catch(() => undefined); }, 140);
    return () => { vif = false; clearTimeout(t); };
  }, [api, cherche]);
  // Un numéro tapé : c'est un appel.
  if (choisi) return <NoterDemande client={choisi} {...(choisi.personne ? { personne: choisi.personne } : {})} {...(cherche.replace(/\D/g, '').length >= 6 ? { recue: 'telephone' as const } : {})} fermer={fermer} />;
  const K = 'console.ecran.support.g.pour';
  // Une demande se range au nom d'une personne du client : ni un groupe (on choisit sa société), ni un cabinet (il écrit depuis son application).
  const trouves: Trouve[] = !rendu ? [] : [
    ...rendu.personnes.filter((p) => !p.entreprise.cabinet).map((p) => ({ id: p.entreprise.id, nom: p.entreprise.nom, sous: [p.nom, ...(p.telephone ? [telephoneLisible(p.telephone)] : [])], personne: p.nom })),
    ...rendu.clients.filter((c) => c.sorte === 'entreprise' || c.sorte === 'tenu').map((c) => ({ id: c.id, nom: c.nom, sous: [c.numero, c.ville, c.qui].filter((x): x is string => !!x) })),
  ];
  return (
    <Dialogue titre={titre('console.ecran.support.g.noter.titre')} fermer={fermer} pied={<Bouton ferme onClick={fermer}>{titre('console.ecran.annuler')}</Bouton>}>
      <Champ libelle={titre(`${K}.qui`)} aide={phrase(`${K}.aide`)} valeur={q} changer={setQ} placeholder={titre(`${K}.exemple`)} premier />
      {cherche.length < 2 ? null : !rendu || rendu.q !== cherche ? <p className="c-sous">{titre('console.ecran.lecture')}</p>
        : !trouves.length ? <Vide icone="chercher">{phrase(`${K}.rien`, { q: cherche })}</Vide> : (
          <ul className="c-sp-choisir">
            {trouves.map((t) => (
              <li key={`${t.id}${t.personne ?? ''}`}><button type="button" onClick={() => setChoisi(t)}><Avatar nom={t.nom} /><span><b data-donnee>{t.nom}</b><span data-donnee>{t.sous.join(', ')}</span></span></button></li>
            ))}
          </ul>
        )}
    </Dialogue>
  );
}
