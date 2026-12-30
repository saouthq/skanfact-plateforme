// Nos échanges avec un client (0110 ; la maquette Fiche, « Noter un appel… », « Écrire… ») :
//   - noter un appel : comment il s'est passé, ce qui s'est dit en deux lignes ; la note se range sur sa fiche, toute
//     l'équipe la lit avant de rappeler, et elle ne part jamais chez le client ;
//   - écrire au contact : le message s'ouvre dans l'application de la personne choisie, comme une demande au support que
//     SkanFact commence ; une alerte par e-mail la prévient, sans le texte ; sa réponse revient dans le Support.
import type { Contexte } from '../types.ts';
import type { Etat } from '../abonnement.ts';
import { useState } from 'react';
import { dire, phrase, titre } from '../langue.ts';
import { porteDe } from '../client.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { prenomDe } from '../noms.ts';
import { jourProche, plusJours } from '../temps.ts';
import { lienDuTelephone, telephoneLisible } from '../telephone.ts';
import { Alerte, Bouton, Champ, Choix, Dialogue, Icone, Pilules, toast, Zone } from '../ui.tsx';

export type ResultatAppel = 'parle' | 'sans_reponse' | 'message_laisse';
export const RESULTATS: readonly ResultatAppel[] = ['parle', 'sans_reponse', 'message_laisse'];
const K = 'console.ecran.echanges';

// `depart` : ce qu'on avait déjà tapé sur la fiche, avant de choisir « Appel… ».
// `aQui` : la personne et son numéro, quand la page les sait : on appelle d'ici, puis on note.
export function NoterAppel({ client, depart = '', aQui = null, fermer, fait }: { client: { id: string; nom: string; cabinet?: boolean }; depart?: string; aQui?: { personne: string | null; telephone: string | null } | null; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [resultat, setResultat] = useState<ResultatAppel>('parle');
  const [resume, setResume] = useState(depart);
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const envoyer = () => {
    // On s'est parlé : ce qui s'est dit, en deux lignes. Sans réponse, la note peut rester courte.
    if (resultat === 'parle' && resume.trim().length < 3) { setRefus(phrase(`${K}.appel.resume_court`)); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', `${porteDe(client)}/appels`, { resultat, ...(resume.trim() ? { resume: resume.trim() } : {}) });
        if (!r) return;
        if (r.statut === 201) { toast(phrase(`${K}.appel.fait`, { nom: client.nom })); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${K}.appel.titre`)} pour={client.nom} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${K}.appel.bouton`)}</Bouton>
      </>}>
      {aQui ? (
        <div className="c-ed-joindre">
          <span>{aQui.personne ? <b data-donnee>{aQui.personne}</b> : null}{aQui.telephone ? null : <span className="c-sous">{phrase(`${K}.appel.sans_numero`)}</span>}</span>
          {aQui.telephone ? <a className="c-btn" href={lienDuTelephone(aQui.telephone)}><Icone nom="appel" taille={17} /><span className="c-nombre" data-donnee>{telephoneLisible(aQui.telephone)}</span></a> : null}
        </div>
      ) : null}
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2'].map((x) => <li key={x}>{phrase(`${K}.appel.${x}`)}</li>)}</ul>
      </div>
      <Pilules libelle={titre(`${K}.appel.resultat`)} valeur={resultat} changer={setResultat}
        choix={RESULTATS.map((x) => ({ valeur: x, texte: titre(`${K}.resultat.${x}`) }))} />
      <Zone libelle={titre(`${K}.appel.resume`)} aide={phrase(`${K}.appel.resume_aide`)} valeur={resume} changer={setResume} max={1000} premier faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// Le rappeler un jour donné (0322) : ce jour-là, le rappel vient dans « Aujourd'hui » pour toute l'équipe, et y reste jusqu'à « C'est fait ».
export function PoserRappel({ client, depart, aujourdhui, fermer, fait }: { client: { id: string; nom: string; cabinet?: boolean }; depart: string; aujourdhui: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const jours = { demain: plusJours(aujourdhui, 1), semaine: plusJours(aujourdhui, 7), mois: plusJours(aujourdhui, 30) } as const;
  const [le, setLe] = useState<string>(jours.demain);
  const [quoi, setQuoi] = useState(depart);
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: 'le' | 'quoi'; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const refuser = (champ: 'le' | 'quoi', t: string) => { setRefus(t); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const fauteDe = (champ: 'le' | 'quoi') => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const envoyer = () => {
    if (!le || le < aujourdhui || le > plusJours(aujourdhui, 366)) { refuser('le', phrase(`${K}.rappel.jour_refus`)); return; }
    if (quoi.trim().length < 3) { refuser('quoi', phrase(`${K}.rappel.quoi_court`)); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', `${porteDe(client)}/rappels`, { le, texte: quoi.trim() });
        if (!r) return;
        if (r.statut === 201) { toast(phrase(`${K}.rappel.fait`, { le: jourProche(le, aujourdhui) })); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${K}.rappel.titre`)} pour={client.nom} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${K}.rappel.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2'].map((x) => <li key={x}>{phrase(`${K}.rappel.${x}`)}</li>)}</ul>
      </div>
      <Pilules libelle={titre(`${K}.rappel.quand`)} valeur={(Object.keys(jours) as (keyof typeof jours)[]).find((k) => jours[k] === le) ?? null} changer={(k) => { setLe(jours[k]); setRefus(null); }}
        choix={(Object.keys(jours) as (keyof typeof jours)[]).map((k) => ({ valeur: k, texte: titre(`${K}.rappel.dans.${k}`) }))} />
      <Champ libelle={titre(`${K}.rappel.jour`)} type="date" valeur={le} changer={(v) => { setLe(v); setRefus(null); }} min={aujourdhui} max={plusJours(aujourdhui, 366)} {...fauteDe('le')} />
      <Zone libelle={titre(`${K}.rappel.quoi`)} aide={phrase(`${K}.rappel.quoi_aide`)} valeur={quoi} changer={(v) => { setQuoi(v); setRefus(null); }} max={300} premier {...fauteDe('quoi')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// Un rappel est fait, ou n'est plus la peine : il quitte la liste de toute l'équipe.
export function useClore(relire: () => void) {
  const api = useApi();
  const { relireDecisions } = useConsole();
  return (rappel: string, retire: boolean) => {
    void (async () => {
      try {
        const r = await api('POST', `/console/rappels/${rappel}/clore`, retire ? { retire } : {});
        if (!r) return;
        toast(r.statut === 200 ? phrase(retire ? 'console.ecran.fc.rappel.retire' : 'console.ecran.fc.rappel.fait') : refusDe(r), r.statut !== 200);
        relire(); relireDecisions();
      } catch (x) { toast(panneDe(x), true); }
    })();
  };
}

// L'objet et le début du message, selon où en est son abonnement (la maquette : « Ton essai se termine le … »). Un
// brouillon : la personne de l'équipe le relit et l'écrit à sa façon.
export type { Contexte };
type Personne = { id: string; nom: string; roles: string[] };
export function EcrireAuContact({ client, contexte, valeurs = {}, fermer, fait }: { client: { id: string; nom: string }; contexte: Contexte; valeurs?: Record<string, string>; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [personnes, relirePersonnes] = useLecture<{ personnes: Personne[] }>(`/console/support/personnes/${client.id}`);
  const liste = personnes.etat === 'lu' ? personnes.donnees.personnes : [];
  // La propriétaire d'abord : c'est à elle qu'on écrit d'abord.
  const tries = [...liste].sort((a, b) => Number(b.roles.includes('proprietaire')) - Number(a.roles.includes('proprietaire')));
  const [qui, setQui] = useState('');
  const choisi = qui || tries[0]?.id || '';
  const prenom = prenomDe(tries.find((p) => p.id === choisi)?.nom ?? '');
  const [sujet, setSujet] = useState(() => titre(`${K}.ecrire.objet.${contexte}`, valeurs));
  const [texte, setTexte] = useState('');
  const [touche, setTouche] = useState(false);
  const corps = touche ? texte : dire(`${K}.ecrire.debut.${contexte}`, { ...valeurs, prenom, nom: moi.nom });
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const refuser = (champ: string, t: string) => { setRefus(t); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const envoyer = () => {
    if (!choisi) { refuser('qui', phrase(`${K}.ecrire.sans_personne`)); return; }
    if (sujet.trim().length < 3) { refuser('sujet', phrase(`${K}.ecrire.objet_court`)); return; }
    if (/[<>]/.test(sujet)) { refuser('sujet', phrase(`${K}.ecrire.sans_balise`)); return; }
    if (corps.trim().length < 3) { refuser('texte', phrase(`${K}.ecrire.texte_court`)); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api<{ demande: string }>('POST', `/console/entreprises/${client.id}/ecrire`, { destinataire: choisi, sujet: sujet.trim(), texte: corps.trim() });
        if (!r) return;
        if (r.statut === 201) { toast(phrase(`${K}.ecrire.fait`)); fait(); return; }
        refuser(typeof r.corps.champ === 'string' ? r.corps.champ : '', refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${K}.ecrire.titre`)} pour={client.nom} fermer={fermer} occupe={occupe} pret={personnes.etat !== 'lecture'}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={personnes.etat === 'lu' && !liste.length} onClick={envoyer}>{titre(`${K}.ecrire.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((x) => <li key={x}>{phrase(`${K}.ecrire.${x}`)}</li>)}</ul>
      </div>
      {personnes.etat === 'panne' ? <Alerte ton="danger"><span>{personnes.texte}</span><span><Bouton petit onClick={relirePersonnes}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte> : null}
      {personnes.etat === 'lu' && !liste.length ? <Alerte ton="info">{phrase(`${K}.ecrire.sans_personne`)}</Alerte> : null}
      {tries.length ? (
        <Choix libelle={titre(`${K}.ecrire.a_qui`)} valeur={choisi} changer={setQui}
          options={tries.map((p) => ({ valeur: p.id, texte: p.roles.length ? `${p.nom} · ${p.roles.map((r) => dire(`role.${r}`).toLowerCase()).join(', ')}` : p.nom, donnee: true }))} />
      ) : null}
      <Champ libelle={titre(`${K}.ecrire.objet`)} valeur={sujet} changer={setSujet} {...fauteDe('sujet')} />
      <div className="c-ech-message">
        <Zone libelle={titre(`${K}.ecrire.texte`)} aide={phrase(`${K}.ecrire.texte_aide`)} valeur={corps} changer={(v) => { setTouche(true); setTexte(v); }} max={4000} premier {...fauteDe('texte')} />
      </div>
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// Le dernier échange, en une ligne (« Dernier échange : mar. 06/10, Nadia · on s'est parlé »).
export const resultatEnMots = (r: ResultatAppel) => dire(`${K}.resultat.${r}`);
export const contexteDe = (e: Etat): Contexte =>
  e.etat === 'essai' ? 'essai' : e.etat === 'en_retard' ? (e.apresEssai ? 'essai_fini' : 'en_retard') : e.etat === 'lecture_seule' && e.raison !== 'suspendu' ? 'lecture_seule' : 'autre';
