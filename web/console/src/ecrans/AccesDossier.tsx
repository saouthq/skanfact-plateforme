// L'accès au dossier d'un client (Support S2 ; docs/support.md ; serveur/support/acces.ts ; 0096) : le support ne voit
// rien du dossier d'un client tant que celui-ci ne l'a pas accordé. D'ici, on le DEMANDE, avec un motif que le client lit
// tel quel ; il l'accorde dans son application (quelques heures), et l'encart le dit : le temps qui reste,
// « Ouvrir le dossier (lecture) », « J'ai fini ». Une demande qui attend se retire ; un refus, un retrait, une fin se
// disent, et l'on redemande. Le même encart dans la carte d'une demande (Support) et dans l'onglet de la fiche du client.
// (1.390.484 ; 0328 ; Skander, 29/12/2026 : « je dois choisir ») La direction choisit à chaque demande : LIRE, ou MODIFIER à la place du
// client, qui peut n'accorder que la lecture. L'encart dit alors ce qui a été accordé, et combien de choses ont changé.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture, useRelireQuandOnRegarde } from '../contexte.ts';
import { heureDe, jourCourt, jourDe, quand } from '../temps.ts';
import { Alerte, Bouton, Dialogue, Icone, maj, Puce, toast, Zone } from '../ui.tsx';

type EtatAcces = 'demande' | 'actif' | 'echu' | 'refuse' | 'retire' | 'fini';
export type Acces = {
  id: string; entreprise: string; etat: EtatAcces; demandeur: string | null; aMoi: boolean;
  demande: { id: string; numero: number; sujet: string } | null; motif: string; demandeLe: string; heures: number | null;
  accordeLe: string | null; fin: string | null; accordePar: string | null; refuseLe: string | null; refusePar: string | null;
  retireLe: string | null; retirePar: string | null; closLe: string | null; lectures: { page: string; le: string }[];
  modifier: boolean; modifierAccorde: boolean; changements: { collection: string; quoi: string; n: number }[];
};
type Lu = { maintenant: string; acces: Acces[] };

// Mon accès à ce client : celui qui court, sinon ma demande, sinon le plus récent (la base n'en laisse qu'un en cours).
export function monAcces(acces: Acces[]): Acces | null {
  const siens = acces.filter((a) => a.aMoi);
  return siens.find((a) => a.etat === 'actif') ?? siens.find((a) => a.etat === 'demande') ?? siens[0] ?? null;
}
// Ce qui reste, en minutes entières, jamais négatif.
export const minutesRestantes = (fin: string, maintenant: number) => Math.max(0, Math.floor((Date.parse(fin) - maintenant) / 60_000));
function resteEnMots(min: number): string {
  if (min < 1) return dire('console.ecran.support.acces.reste_moins_minute');
  if (min < 60) return dire('console.ecran.support.acces.reste_min', { n: min });
  const h = Math.floor(min / 60), m = min % 60;
  return m ? dire('console.ecran.support.acces.reste_h_min', { h, m: String(m).padStart(2, '0') }) : dire('console.ecran.support.acces.reste_h', { h });
}
// L'adresse du dossier : la même application que le client, sur l'adresse de la console (la session de cet onglet
// passe à celui qu'on ouvre ; jamais dans l'adresse). Pour lire ; pour modifier, quand le client l'a accordé.
const adresseDuDossier = (a: Pick<Acces, 'id' | 'entreprise' | 'modifierAccorde'>) => `/v10/?e=${encodeURIComponent(a.entreprise)}&support=${encodeURIComponent(a.id)}${a.modifierAccorde ? '&modifier=1' : ''}#/dashboard`;
// Combien de choses ont été ajoutées, changées ou retirées pendant l'accès (la base compte chaque chose une fois par sorte de geste).
export const nChangements = (a: Pick<Acces, 'changements'>) => a.changements.reduce((s, c) => s + c.n, 0);

export function Demander({ client, demande, fermer, fait }: { client: { id: string; nom: string }; demande: { id: string; numero: number } | null; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  // Rien n'est coché d'avance pour qui a le choix : une demande partie pour lire, quand on venait modifier, ferait redemander au client.
  const choisit = moi.role === 'direction';
  const [mode, setMode] = useState<'lire' | 'modifier' | null>(choisit ? null : 'lire');
  const choix = useRef<HTMLFieldSetElement>(null);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { if (choisit) choix.current?.querySelector('input')?.focus(); }, [choisit]);
  const envoyer = () => {
    if (!mode) { setRefus(phrase('console.ecran.support.acces.choisir')); choix.current?.querySelector('input')?.focus(); return; }
    if (motif.trim().length < 3) { setRefus(phrase(choisit ? 'console.ecran.support.acces.motif_court_choix' : 'console.ecran.support.acces.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/support/acces', { entreprise: client.id, demande: demande ? demande.id : null, motif: motif.trim(), modifier: mode === 'modifier' });
        if (!r) return;
        if (r.statut !== 201) { setRefus(refusDe(r)); return; }
        toast(phrase('console.ecran.support.acces.demande_faite', { client: client.nom }));
        fait();
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre('console.ecran.support.acces.demander_titre')} pour={client.nom} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre('console.ecran.support.acces.envoyer')}</Bouton>
      </>}>
      {choisit ? (
        <fieldset className="c-mod-choix" ref={choix}>
          <legend className="c-champ-libelle">{titre('console.ecran.support.acces.pour')}</legend>
          {(['lire', 'modifier'] as const).map((m) => (
            <label key={m} className={`c-mod-carte${mode === m ? ' c-mod-carte-on' : ''}`}>
              <input type="radio" name="acces-pour" value={m} checked={mode === m} onChange={() => { setMode(m); setRefus(null); }} />
              <span className="c-mod-carte-tete"><Icone nom={m === 'lire' ? 'oeil' : 'crayon'} taille={16} /><b>{titre(`console.ecran.support.acces.pour_${m}`)}</b></span>
              <span className="c-sous">{phrase(`console.ecran.support.acces.pour_${m}_quoi`)}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{(choisit ? ['p1', 'p3_choix'] : ['p1', 'p2', 'p3']).map((p) => <li key={p}>{phrase(`console.ecran.support.acces.${p}`)}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.support.acces.motif')} aide={phrase(choisit ? 'console.ecran.support.acces.motif_aide_choix' : 'console.ecran.support.acces.motif_aide')} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} premier={!choisit} max={300} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// `bande` : sous l'en-tête d'une conversation (l'écran Support), sur une ligne ; `carte` : sous les demandes de la fiche.
// `invite` : la phrase d'avant toute demande, propre à l'endroit (la fiche nomme à qui on demande ; le Support rappelle
// qu'on ne voit que ce que le client a écrit).
export function AccesDossier({ client, demande = null, aujourdhui, forme = 'carte', invite }: { client: { id: string; nom: string }; demande?: { id: string; numero: number } | null; aujourdhui: string; forme?: 'bande' | 'carte'; invite?: string }) {
  const api = useApi();
  const [lu, relire] = useLecture<Lu>(`/console/support/acces?client=${encodeURIComponent(client.id)}`);
  const [fenetre, setFenetre] = useState(false);
  const [occupe, setOccupe] = useState(false);
  // (1.390.483, vu par Skander) Le client répond dans SON application : la carte le voit sans qu'on recharge la page. Toutes les dix
  // secondes tant qu'on attend sa réponse, chaque minute ensuite (un accès qu'il retire, des heures qui passent).
  const mien = lu.etat === 'lu' ? monAcces(lu.donnees.acces) : null;
  useRelireQuandOnRegarde(relire, { periode: mien?.etat === 'demande' ? 10_000 : 60_000, attendre: () => fenetre || occupe });
  const attendu = useRef<string | null>(null);
  useEffect(() => {
    if (!mien) return;
    if (mien.etat === 'demande') { attendu.current = mien.id; return; }
    if (attendu.current !== mien.id) return;
    attendu.current = null;
    const ouvre = mien.modifierAccorde ? 'vient_d_ouvrir_modifier' : mien.modifier ? 'vient_d_ouvrir_lecture' : 'vient_d_ouvrir';
    if (mien.etat === 'actif' && mien.fin) toast(phrase(`console.ecran.support.acces.${ouvre}`, { client: client.nom, heure: heureDe(mien.fin) }));
    else if (mien.etat === 'refuse') toast(phrase('console.ecran.support.acces.vient_de_refuser', { client: client.nom }));
  }, [mien, client.nom]);
  const rendre = (a: Acces) => {
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', `/console/support/acces/${a.id}/clore`);
        if (!r) return;
        if (r.statut !== 200) { toast(refusDe(r)); return; }
        toast(phrase(a.etat !== 'actif' ? 'console.ecran.support.acces.retiree' : a.modifierAccorde ? 'console.ecran.support.acces.rendu_modifier' : 'console.ecran.support.acces.rendu'));
        relire();
      } catch (x) { toast(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const classe = `c-sp-acces c-sp-acces-${forme}`;
  // Dans la bande, une seule rangée (vu le 14/10/2026 : à 1280×800, deux rangées poussaient « Envoyer » sous le bord) :
  // le titre se cache, et l'état dit lui-même qu'il s'agit du dossier.
  const bande = forme === 'bande';
  const tete = <h3 id={`acces-${client.id}-${forme}`} className={bande ? 'c-cache' : 'c-surtitre'}>{titre('console.ecran.support.acces.titre')}</h3>;
  if (lu.etat === 'lecture') return <section className={classe} aria-busy="true">{tete}</section>;
  if (lu.etat === 'panne') return <section className={classe}>{tete}<Alerte ton="danger">{lu.texte}</Alerte></section>;
  const a = monAcces(lu.donnees.acces);
  const maintenant = Date.parse(lu.donnees.maintenant) || Date.now();
  const actif = a && a.etat === 'actif' && a.fin ? a : null;
  const enAttente = a && a.etat === 'demande' ? a : null;
  const ferme = a && !actif && !enAttente ? a : null;
  let quoi: ReactNode;
  let gestes: ReactNode;
  // Ce que l'accès a permis, en une ligne : les pages, ce qui a changé quand on modifie, la lecture seule quand le client n'a accordé qu'elle.
  const faits = (x: Acces) => [
    x.modifier && !x.modifierAccorde ? dire('console.ecran.support.acces.que_lire') : '',
    selon(x.lectures.length, 'console.ecran.support.acces.pages'),
    x.modifierAccorde ? selon(nChangements(x), 'console.ecran.support.acces.changements') : '',
    x.accordePar ? dire('console.ecran.support.acces.accorde_par', { qui: x.accordePar }) : ''].filter(Boolean).join(' · ');
  const ouvrir = (x: Acces) => { window.open(adresseDuDossier(x), '_blank'); };
  if (actif && actif.fin && bande) {
    const reste = resteEnMots(minutesRestantes(actif.fin, maintenant));
    quoi = <>
      <span className="c-sp-acces-etat"><Puce ton="actif">{dire(actif.modifierAccorde ? 'console.ecran.support.acces.en_cours_modifier_court' : 'console.ecran.support.acces.en_cours_dossier')}</Puce>
        <span>{maj(jourDe(actif.fin) === aujourdhui ? dire('console.ecran.support.acces.jusqua_court', { heure: heureDe(actif.fin) })
          : dire('console.ecran.support.acces.jusquau_court', { jour: jourCourt(jourDe(actif.fin)), heure: heureDe(actif.fin) }))}</span></span>
      <span className="c-sp-acces-sous">{maj(dire('console.ecran.support.acces.encore', { reste }))} · {faits(actif)}</span>
    </>;
    gestes = <>
      {/* « Envoyer » reste le geste principal de l'écran. */}
      <Bouton icone={actif.modifierAccorde ? 'crayon' : 'oeil'} petit onClick={() => ouvrir(actif)}>{titre(actif.modifierAccorde ? 'console.ecran.support.acces.ouvrir_modifier' : 'console.ecran.support.acces.ouvrir_court')}</Bouton>
      <Bouton petit occupe={occupe} onClick={() => rendre(actif)}>{titre('console.ecran.support.acces.fini')}</Bouton>
    </>;
  } else if (actif && actif.fin) {
    const reste = resteEnMots(minutesRestantes(actif.fin, maintenant));
    quoi = <>
      <span className="c-sp-acces-etat"><Puce ton="actif">{dire(actif.modifierAccorde ? 'console.ecran.support.acces.en_cours_modifier' : 'console.ecran.support.acces.en_cours')}</Puce>
        <span>{maj(jourDe(actif.fin) === aujourdhui ? dire('console.ecran.support.acces.jusqua', { heure: heureDe(actif.fin), reste })
          : dire('console.ecran.support.acces.jusquau', { jour: jourCourt(jourDe(actif.fin)), heure: heureDe(actif.fin), reste }))}</span></span>
      <span className="c-sp-acces-sous">{maj(faits(actif))}</span>
    </>;
    gestes = <>
      {/* Dans la fiche, c'est le geste principal. */}
      <Bouton ton="principal" icone={actif.modifierAccorde ? 'crayon' : 'oeil'} onClick={() => ouvrir(actif)}>{titre(actif.modifierAccorde ? 'console.ecran.support.acces.ouvrir_modifier' : 'console.ecran.support.acces.ouvrir')}</Bouton>
      <Bouton occupe={occupe} onClick={() => rendre(actif)}>{titre('console.ecran.support.acces.fini')}</Bouton>
    </>;
  } else if (enAttente) {
    quoi = <>
      <span className="c-sp-acces-etat"><Puce ton="a_regarder">{dire('console.ecran.support.acces.attend')}</Puce>
        <span>{maj(dire(`console.ecran.support.acces.${bande ? 'attend_dossier' : 'demandee'}${enAttente.modifier ? '_modifier' : ''}`, { quand: quand(enAttente.demandeLe, aujourdhui) }))}</span></span>
      <span className="c-sp-acces-sous">{phrase(bande ? 'console.ecran.support.acces.attend_sous_court' : 'console.ecran.support.acces.attend_sous', { client: client.nom })}</span>
    </>;
    gestes = <Bouton petit occupe={occupe} onClick={() => rendre(enAttente)}>{titre('console.ecran.support.acces.retirer_demande')}</Bouton>;
  } else {
    // Après un premier accès, ce qui s'est passé dit déjà que le dossier est fermé : une ligne, pas deux.
    quoi = ferme ? <span className="c-sp-acces-sous c-sp-acces-dernier"><Icone nom="cache" taille={15} /><span>{dernierEnMots(ferme, aujourdhui)}</span></span>
      : <span className="c-sp-acces-sous"><Icone nom="cache" taille={15} /><span>{invite ?? phrase('console.ecran.support.contenu')}</span></span>;
    gestes = <Bouton petit onClick={() => setFenetre(true)}>{titre(ferme ? 'console.ecran.support.acces.redemander' : 'console.ecran.support.acces.demander')}</Bouton>;
  }
  return (
    <section className={classe} aria-labelledby={`acces-${client.id}-${forme}`}>
      {tete}
      <div className="c-sp-acces-quoi">{quoi}</div>
      <div className="c-sp-acces-gestes">{gestes}</div>
      {fenetre ? <Demander client={client} demande={demande} fermer={() => setFenetre(false)} fait={() => { setFenetre(false); relire(); }} /> : null}
    </section>
  );
}

// Le dernier accès, fermé : qui l'a fermé, et quand ; et ce qui y a changé, s'il a servi à modifier.
function dernierEnMots(a: Acces, aujourdhui: string): string {
  const n = nChangements(a);
  return `${fermeEnMots(a, aujourdhui)}${n ? ` ${maj(selon(n, 'console.ecran.support.acces.changements'))}.` : ''}`;
}
function fermeEnMots(a: Acces, aujourdhui: string): string {
  switch (a.etat) {
    case 'refuse': return phrase('console.ecran.support.acces.dernier_refuse', { quand: quand(a.refuseLe, aujourdhui), qui: a.refusePar ?? '' });
    case 'retire': return phrase('console.ecran.support.acces.dernier_retire', { quand: quand(a.retireLe, aujourdhui), qui: a.retirePar ?? '' });
    case 'echu': return phrase('console.ecran.support.acces.dernier_echu', { quand: quand(a.fin, aujourdhui) });
    default: return phrase('console.ecran.support.acces.dernier_fini', { quand: quand(a.closLe, aujourdhui) });
  }
}
