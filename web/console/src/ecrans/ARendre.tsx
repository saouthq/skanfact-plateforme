// « À rendre » (GET /console/a-rendre, serveur/console/encaisser.ts ; 1.390.477) : ce qu'on doit décider, ce qu'il faut noter dans SkanFact, et ce qui est rendu.
// C'était dispersé entre les paiements, les contestations et les départs. La console ne rembourse personne : elle dit qui, combien, et où le noter.
import { useState } from 'react';
import { useConsole, useLecture, useRelireQuandOnRegarde } from '../contexte.ts';
import { enDevise, type Qui } from '../encaisser.ts';
import { dire, phrase, titre } from '../langue.ts';
import { jourCourt, jourProche } from '../temps.ts';
import { Alerte, Bouton, Lien, maj, Vide } from '../ui.tsx';
import { FenetreRegulariser, type Contestation } from './Contestations.tsx';

const K = 'console.ecran.rd';
type Etat = 'a_decider' | 'a_noter' | 'rendu';
type Ligne = {
  cle: string; etat: Etat; sorte: 'contestation' | 'depart' | 'trop'; entreprise: Qui; numero: string | null; montant: string | null; devise: string; le: string | null; dit: string | null;
  reference: string | null; ecran: string | null; annulee: boolean; issue: 'avoir' | 'remboursement' | null; contestation: Contestation | null; fin: string | null;
};
type Donnees = { aujourdhui: string; editeur: { devise: string } | null; enTout: { montant: string | null; aDecider: number; n: number } | null; lignes: Ligne[] };
const ETATS: readonly Etat[] = ['a_decider', 'a_noter', 'rendu'];

// Pourquoi on lui doit, ou peut-être : ce que le client a dit reste entre guillemets, c'est sa phrase.
function pourquoi(l: Ligne, aujourdhui: string): { texte: string; dit: string | null } {
  const v = { numero: l.numero ?? dire('console.ecran.en.r.sans_numero'), le: l.le ? jourProche(l.le, aujourdhui) : '', fin: l.fin ? jourCourt(l.fin) : '', reference: (l.reference ?? '').replaceAll('-', '\u2011') };
  // Suivie de ce qu'il a dit, la phrase s'ouvre sur deux points ; sinon elle se ferme d'elle-même.
  const avecSesMots = (cle: string) => ({ texte: l.dit ? dire(`${K}.q.ses_mots`, { fait: titre(`${K}.q.${cle}`, v) }) : phrase(`${K}.q.${cle}`, v), dit: l.dit });
  if (l.etat === 'a_decider') {
    if (l.sorte === 'contestation') return avecSesMots('contestation');
    if (l.sorte === 'depart') return avecSesMots(l.fin ? 'depart_fin' : 'depart');
    return { texte: phrase(l.annulee ? `${K}.q.annulee` : `${K}.q.trop`, v), dit: null };
  }
  if (l.etat === 'a_noter') return { texte: phrase(l.numero ? `${K}.q.a_noter` : `${K}.q.a_noter_depart`, v), dit: null };
  return { texte: phrase(l.issue === 'avoir' ? `${K}.q.avoir` : `${K}.q.rendu`, v), dit: null };
}

export function ARendre() {
  const { moi } = useConsole();
  const [l, relire] = useLecture<Donnees>('/console/a-rendre');
  const [regler, setRegler] = useState<Contestation | null>(null);
  useRelireQuandOnRegarde(relire, { attendre: () => regler !== null });
  const d = l.etat === 'lu' ? l.donnees : null, aujourdhui = d?.aujourdhui ?? moi.aujourdhui;
  const premiere = d?.lignes.find((x) => x.etat !== 'rendu')?.cle ?? null;
  const geste = (x: Ligne) => {
    const ton = x.cle === premiere ? { ton: 'principal' as const } : {}, c = x.contestation;
    if (x.etat === 'rendu') return null;
    if (c) return <Bouton petit {...ton} onClick={() => setRegler(c)}>{titre('console.ecran.contestation.regulariser')}</Bouton>;
    if (x.sorte === 'depart') return <Lien href={`#/clients/${x.entreprise.id}`} petit {...ton}>{titre('console.ecran.en.regler_depart')}</Lien>;
    // Le remboursement se note sur la facture : la fenêtre s'y ouvre d'elle-même.
    return x.ecran ? <Lien href={`${x.ecran}/rembourser`} ailleurs petit {...ton} etiquette={titre(`${K}.noter_de`, { numero: x.numero ?? '—', nom: x.entreprise.nom })}>{titre(`${K}.noter`)}</Lien> : null;
  };
  return (
    <div className="c-au c-en">
      <section className="c-au-fil" aria-labelledby="rd-titre">
        <header className="c-entete c-au-tete"><div className="c-entete-texte"><h1 id="rd-titre">{titre(`${K}.titre`)}</h1><p className="c-entete-sous">{phrase(`${K}.sous`)}</p></div></header>
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d && !d.editeur ? <div className="c-au-bloc"><Alerte ton="info"><span>{phrase('console.ecran.paiements.sans_editeur')}</span><span><Lien petit ton="principal" href="#/reglages?onglet=factures">{titre('console.ecran.paiements.sans_editeur_lien')}</Lien></span></Alerte></div> : null}
        {d && !d.lignes.length ? <div className="c-au-bloc"><Vide icone="ok">{phrase(`${K}.vide`)}</Vide></div> : null}
        {d ? ETATS.map((e) => { const siennes = d.lignes.filter((x) => x.etat === e); return siennes.length ? (
          <section key={e} className="c-en-bloc" aria-labelledby={`rd-${e}`}>
            <div className="c-en-tete"><h2 id={`rd-${e}`}>{titre(`${K}.e.${e}`)} <span className="c-au-n">{siennes.length}</span></h2><p>{phrase(`${K}.e.${e}_sous`)}</p></div>
            <ul className="c-en-rendre">
              {siennes.map((x) => { const q = pourquoi(x, aujourdhui); return (
                <li key={x.cle} data-sorte={x.sorte}>
                  <div className="c-en-qui"><a href={x.entreprise.cabinet ? `#/cabinets/${x.entreprise.id}` : `#/clients/${x.entreprise.id}`}><b data-donnee>{x.entreprise.nom}</b></a>
                    <span>{q.texte}{q.dit ? <> <q data-donnee>{q.dit}</q></> : null}</span></div>
                  <div className="c-en-reste">{x.montant ? <b data-donnee>{enDevise(x.montant, x.devise)}</b> : <span>{maj(dire(`${K}.sans_montant`))}</span>}</div>
                  <div className="c-en-gestes">{geste(x)}</div>
                </li>
              ); })}
            </ul>
          </section>
        ) : null; }) : null}
      </section>
      <aside className="c-au-cote" aria-label={titre(`${K}.cote`)}>
        <section className="c-au-carte" aria-labelledby="rd-ordre">
          <div className="c-au-carte-tete"><h2 id="rd-ordre">{titre(`${K}.o.titre`)}</h2></div>
          <ol className="c-en-ordre">{['decider', 'virer', 'noter'].map((x) => <li key={x}><b>{titre(`${K}.o.${x}`)}</b><span>{phrase(`${K}.o.${x}_sous`)}</span></li>)}</ol>
        </section>
      </aside>
      {regler ? <FenetreRegulariser c={regler} fermer={() => setRegler(null)} fait={() => { setRegler(null); relire(); }} /> : null}
    </div>
  );
}
