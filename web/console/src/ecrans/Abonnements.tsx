// Les abonnements (GET /console/abonnements ; serveur/console/echeances.ts ; docs/console.md § 1.390.519) : qui arrive à échéance, ce que SkanFact lui a déjà écrit,
// ce qu'il reste à faire. Un onglet par état, chacun compte la liste qu'il ouvre (C3) ; « À venir » d'abord, les trente prochains jours. La liste se lit comme un
// calendrier : cette semaine, la semaine prochaine, puis les mois. Chaque ligne porte le menu de la liste des clients, et le message que SkanFact a envoyé se lit mot
// pour mot. À côté : ce qui revient chaque année, et ce que SkanFact fait tout seul. L'écran ne recalcule rien (les mots sont dans echeancier.ts).
import { useEffect, useState, type MouseEvent as Souris, type ReactNode } from 'react';
import { CATEGORIES, type Offre } from '../abonnement.ts';
import { montant } from '../argent.ts';
import { poserAdresse } from '../adresses.ts';
import { useConsole, useLecture, useRelireQuandOnRegarde } from '../contexte.ts';
import { ceQuIlA, ceQuOnLuiEcrit, envoiEnMots, lesPasSeuls, pourquoiSansEcheance, quandTombe, resumeDe, saFacture, sousLeGroupe, titreDuGroupe, type Comptes, type Groupe, type LigneAbo, type Rang, type Regles,
  type Vue } from '../echeancier.ts';
import { dire, phrase, selon, titre } from '../langue.ts';
import { jourCourt, jusqua, seul } from '../temps.ts';
import { Alerte, Bouton, Dialogue, Lien, maj, MenuLigne, Vide } from '../ui.tsx';
import { actionsDe, type FaireDuMenu } from './ClientsLigne.tsx';
import { useGestesDuMenu } from './GestesDuMenu.tsx';

export const VUES: readonly Vue[] = ['avenir', ...CATEGORIES];
type Annuel = { montantHt: string; abonnements: number; mensuels: number; resilies: number; sansPrix: number; cabinets: number };
type Donnees = {
  aujourdhui: string; vue: Vue; cartes: Comptes; annuel: Annuel; total: number; groupes: Groupe[]; renouveler: Groupe['renouveler']; lignes: LigneAbo[]; suite: number | null;
  envois: { pause: string | null; relais: boolean }; regles: Regles;
};
type MessageLu = { rang: Rang; nature: 'essai' | 'abonnement' | 'lecture_seule'; partieLe: string | null; prevueLe: string | null; message: { objet: string; texte: string; bouton: string } };
type ALire = { rang: Rang; client: { id: string; nom: string } | null };
const PAGE = 50;
const K = 'console.ecran.abonnements';

// ── Une ligne ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Toucher la ligne ouvre sa fiche, comme dans la liste des clients ; le menu et « Lire » ont leur propre geste.
function UneLigne({ l, aujourdhui, role, faire, lire }: { l: LigneAbo; aujourdhui: string; role: string; faire: (l: LigneAbo) => FaireDuMenu | null; lire: (a: ALire) => void }) {
  const fiche = `#/clients/${l.entreprise.id}`, q = quandTombe(l, aujourdhui), a = ceQuIlA(l), e = ceQuOnLuiEcrit(l, aujourdhui), f = saFacture(l, aujourdhui), hors = l.etat.etat === 'hors';
  const p = hors ? pourquoiSansEcheance(l) : null, gestes = faire(l);
  const ouvrir = (s: Souris<HTMLLIElement>) => {
    if (s.defaultPrevented || s.metaKey || s.ctrlKey || (s.target as HTMLElement).closest('a, button, .c-menu-liste') || window.getSelection()?.toString()) return;
    location.hash = fiche;
  };
  return (
    <li className={hors ? 'c-ec-ligne c-ec-hors' : 'c-ec-ligne'} data-client={l.entreprise.id} onClick={ouvrir}>
      {hors ? null : (
        <div className="c-ec-quand">
          {q.jour && q.iso ? <b><time dateTime={q.iso} title={jourCourt(q.iso)}>{seul(q.jour)}</time></b> : null}
          {q.sous ? <span className={q.proche ? 'c-ec-sous c-cl-proche' : 'c-ec-sous'}>{maj(q.sous)}</span> : null}
        </div>
      )}
      <div className="c-ec-qui">
        <a href={fiche}><b data-donnee>{l.entreprise.nom}</b></a>
        {hors ? null : <span className="c-ec-sous"><span data-donnee>{maj(a.dit)}</span>{a.plus ? <>, <span data-donnee>{a.plus}</span></> : null}{a.alerte ? <>, <span className="c-cl-proche">{a.alerte}</span></> : null}</span>}
      </div>
      {p ? (
        <div className="c-ec-pourquoi">
          <span data-donnee>{p.dit}</span>
          {p.motif || p.par ? <small className="c-ec-sous">{p.motif ? <span className="c-motif" data-donnee>{'«\u202f'}{p.motif}{'\u202f»'}</span> : null}{p.motif && p.par ? ' ' : null}{p.par ? <span data-donnee>{p.par}</span> : null}</small> : null}
        </div>
      ) : (
        <>
          <div className="c-ec-ecrit">
            <span className={`c-au-ou c-au-ou-${e.ton}`}>{e.dit}</span>
            {e.sous || e.rang ? (
              <small className="c-ec-sous">
                {e.sous ? <span>{maj(e.sous)}</span> : null}{e.sous && e.rang ? ' ' : null}
                {e.rang ? <button type="button" className="c-lien-bouton" onClick={() => lire({ rang: e.rang as Rang, client: l.entreprise })} aria-label={titre(`${K}.lire.de`, { nom: l.entreprise.nom })}>{titre(`${K}.lire.court`)}</button> : null}
              </small>
            ) : null}
          </div>
          <div className="c-ec-facture">
            {f.ht ? <span className="c-ec-ht"><b data-donnee>{f.ht}</b> <small>{dire('console.ecran.en.ht')}</small></span> : <span className="c-cl-rien">—</span>}
            {f.sous ? <span className={`c-ec-sous${f.ton === 'attend' ? ' c-cl-proche' : f.ton === 'remise' ? ' c-ec-remise' : ''}`} data-donnee>{maj(f.sous)}</span> : null}
          </div>
        </>
      )}
      <div className="c-ec-menu">
        {l.client && gestes ? <MenuLigne etiquette={titre('console.ecran.clients.menu', { nom: l.entreprise.nom })} note={role === 'direction' ? null : phrase('console.ecran.clients.m.reserve')} actions={actionsDe(l.client, role, gestes, l.chez)} /> : null}
      </div>
    </li>
  );
}

// ── Le message, tel que le client le reçoit ──────────────────────────────────────────────────────────────────────────────────────
// Celui d'un client, ou celui de la règle : alors, un essai et un abonnement n'écrivent pas la même chose, et on choisit lequel lire. Il ne s'écrit pas d'ici.
function LeMessage({ a, aujourdhui, fermer }: { a: ALire; aujourdhui: string; fermer: () => void }) {
  const [nature, setNature] = useState<'essai' | 'abonnement'>('essai');
  const chemin = `/console/abonnements/message?rang=${a.rang}${a.client ? `&client=${a.client.id}` : `&nature=${nature}`}`;
  const [l] = useLecture<MessageLu>(chemin, 'message');
  const m = l.etat === 'lu' ? l.donnees : null;
  return (
    <Dialogue titre={titre(a.client ? `${K}.lire.titre_de` : `${K}.lire.titre`)} pour={a.client?.nom} sous={m ? envoiEnMots(m, aujourdhui) : undefined} fermer={fermer}
      pied={<Bouton ton="principal" ferme>{titre('console.ecran.fermer')}</Bouton>}>
      {!a.client && a.rang !== 'lecture_seule' ? (
        <div className="c-pilules c-ec-natures" role="group" aria-label={titre(`${K}.lire.nature`)}>
          {(['essai', 'abonnement'] as const).map((n) => <button key={n} type="button" className="c-pilule" aria-pressed={nature === n} onClick={() => setNature(n)}>{titre(`${K}.lire.${n}`)}</button>)}
        </div>
      ) : null}
      {l.etat === 'panne' ? <Alerte ton="danger">{l.texte}</Alerte> : null}
      {l.etat === 'lecture' ? <p className="c-attente">{titre('console.ecran.lecture')}</p> : null}
      {m ? (
        <article className="c-ec-lettre" data-donnee>
          <h3>{m.message.objet}</h3>
          {m.message.texte.trim().split(/\n{2,}/).map((x, i) => <p key={i}>{x}</p>)}
          <span className="c-ec-lettre-bouton">{m.message.bouton}</span>
        </article>
      ) : null}
      {m ? <p className="c-au-note">{phrase(`${K}.lire.sans_nom`)}</p> : null}
    </Dialogue>
  );
}

// ── À côté ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
function Annee({ a }: { a: Annuel }) {
  const sous = [selon(a.abonnements, `${K}.annuel`), a.cabinets ? selon(a.cabinets, `${K}.annuel_cabinets`) : '', a.mensuels ? dire(`${K}.annuel_mensuels`) : '', a.sansPrix ? selon(a.sansPrix, `${K}.annuel_sans_prix`) : ''].filter(Boolean).map((x) => `${maj(x)}.`).join(' ');
  return (
    <section className="c-au-carte c-ec-annee" aria-labelledby="ab-annuel">
      <div className="c-au-carte-tete"><h2 id="ab-annuel">{titre(`${K}.annuel_titre`)}</h2></div>
      <p className="c-ec-annee-valeur"><b data-donnee>{montant(a.montantHt)}</b> <small>{dire(`${K}.annuel_ht`)}</small></p>
      <p className="c-au-note">{sous}</p>
    </section>
  );
}
function ToutSeul({ r, direction, lire }: { r: Regles; direction: boolean; lire: (a: ALire) => void }) {
  return (
    <section className="c-au-carte" aria-labelledby="ab-seul">
      <div className="c-au-carte-tete"><h2 id="ab-seul">{titre(`${K}.s.titre`)}</h2>{direction ? <a href="#/reglages?onglet=echeance">{titre(`${K}.s.changer`)}</a> : null}</div>
      <ol className="c-ec-pas">
        {lesPasSeuls(r).map((p) => (
          <li key={p.cle} data-forme={p.forme}>
            <i aria-hidden="true" /><b>{p.quand}</b>
            {p.rang ? <button type="button" className="c-lien-bouton" onClick={() => lire({ rang: p.rang as Rang, client: null })} aria-label={titre(`${K}.lire.regle_de`, { quand: p.quand })}>{titre(`${K}.lire.court`)}</button> : null}
            <span>{maj(p.quoi)}</span>
          </li>
        ))}
      </ol>
      <p className="c-au-note">{phrase(`${K}.s.note`)}</p>
    </section>
  );
}

// ── La page ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
function Liste({ lu, aujourdhui, ligne }: { lu: Donnees; aujourdhui: string; ligne: (l: LigneAbo) => ReactNode }) {
  const hors = lu.vue === 'hors', groupes = lu.groupes.filter((g) => lu.lignes.some((l) => l.groupe === g.cle));
  return (
    <div className="c-ec-liste" data-vue={lu.vue}>
      <div className="c-ec-tetes" aria-hidden="true">
        {hors ? <><span>{titre(`${K}.c.client`)}</span><span>{titre(`${K}.c.pourquoi`)}</span></> : (
          <><span>{titre(`${K}.c.${lu.vue === 'lecture_seule' ? 'depuis' : lu.vue === 'en_retard' ? 'lecture' : 'echeance'}`)}</span><span>{titre(`${K}.c.client`)}</span><span>{titre(`${K}.c.ecrit`)}</span><span>{titre(`${K}.c.facture`)}</span></>
        )}
      </div>
      {groupes.map((g) => { const sous = hors ? '' : sousLeGroupe(g, lu.vue); return (
        <section key={g.cle} className="c-ec-groupe" data-groupe={g.cle} aria-labelledby={`ec-${g.cle}`}>
          <header><h2 id={`ec-${g.cle}`}>{titreDuGroupe(g.cle, aujourdhui)} <span className="c-au-n">{g.n}</span></h2>{sous ? <p>{sous}</p> : null}</header>
          <ul>{lu.lignes.filter((l) => l.groupe === g.cle).map(ligne)}</ul>
        </section>
      ); })}
    </div>
  );
}

export function Abonnements({ vue: vueDemandee, offre: offreDemandee, tour }: { vue: string | null; offre: string | null; tour: number }) {
  const { moi, relireDecisions } = useConsole();
  const lue = (v: string | null): Vue => (VUES.includes(v as Vue) ? v as Vue : 'avenir');
  const uneOffre = (o: string | null): Offre | null => (o === 'essentiel' || o === 'complet' ? o : null);
  const [vue, setVue] = useState<Vue>(lue(vueDemandee));
  // Une offre seulement, quand « Offres et prix » demande qui l'a : la page le dit, et rend toutes les offres d'un geste.
  const [offre, setOffre] = useState<Offre | null>(uneOffre(offreDemandee));
  const [debut, setDebut] = useState(0);
  const [aLire, setALire] = useState<ALire | null>(null);
  // Une vue demandée d'ailleurs (une adresse recopiée, « Précédent ») remplace celle-ci ; l'adresse suit le choix.
  useEffect(() => { setVue(lue(vueDemandee)); setOffre(uneOffre(offreDemandee)); setDebut(0); }, [vueDemandee, offreDemandee, tour]);
  useEffect(() => { const q = [vue === 'avenir' ? '' : `vue=${vue}`, offre ? `offre=${offre}` : ''].filter(Boolean).join('&'); poserAdresse(`#/abonnements${q ? `?${q}` : ''}`); }, [vue, offre]);
  const [l, relire] = useLecture<Donnees>(`/console/abonnements?vue=${vue}&limite=${PAGE}&debut=${debut}${offre ? `&offre=${offre}` : ''}`, 'abonnements');
  const { faireDuMenu, ouvert, fenetres } = useGestesDuMenu(() => { relire(); relireDecisions(); });
  // Une facture se prépare et se règle dans un autre onglet : au retour sur celui-ci, la page se relit d'elle-même.
  useRelireQuandOnRegarde(relire, { attendre: () => ouvert || aLire !== null || !!document.querySelector('.c-menu-liste') });
  const lu = l.etat === 'lu' ? l.donnees : null, aujourdhui = lu?.aujourdhui ?? moi.aujourdhui, direction = moi.role === 'direction';
  const choisir = (v: Vue) => { setVue(v); setDebut(0); };
  const personne = lu ? CATEGORIES.every((c) => lu.cartes[c].n === 0) : false, pause = lu?.envois.pause ?? null;

  return (
    <div className="c-au c-ec">
      <section className="c-au-fil" aria-labelledby="ab-titre">
        <header className="c-entete c-au-tete"><div className="c-entete-texte"><h1 id="ab-titre">{titre(`${K}.titre`)}</h1><p className="c-entete-sous">{phrase(`${K}.sous`)}</p></div></header>
        <div className="c-lc-onglets">
          <div className="c-lc-rang" role="group" aria-label={titre(`${K}.vues`)}>
            {VUES.map((v) => (
              <button key={v} type="button" className="c-lc-onglet" data-onglet={v} aria-pressed={vue === v} onClick={() => choisir(v)}>
                {titre(v === 'avenir' ? `${K}.avenir` : `console.ecran.lc.onglet.${v}`)} <b>{lu ? lu.cartes[v].n : '·'}</b>
              </button>
            ))}
          </div>
        </div>
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {lu && (pause || !lu.envois.relais) ? (
          <div className="c-au-bloc">
            <Alerte ton="attention"><span>{phrase(pause ? `${K}.pause` : `${K}.sans_relais`, { jusqua: pause ? jusqua(pause, aujourdhui) : '' })}</span>
              {direction ? <span><Lien petit href="#/service/travaux">{titre(pause ? `${K}.pause_voir` : `${K}.sans_relais_voir`)}</Lien></span> : null}</Alerte>
          </div>
        ) : null}
        {offre ? (
          <p className="c-ec-resume">{phrase(`${K}.une_offre`, { offre: dire(`console.ecran.abo.offre.${offre}`) })}{' '}
            <button type="button" className="c-lien-bouton" onClick={() => { setOffre(null); setDebut(0); }}>{titre(`${K}.toutes`)}</button></p>
        ) : null}
        {lu ? (
          lu.total === 0 ? <Vide icone="calendrier">{phrase(offre ? `${K}.vide.liste` : personne ? `${K}.vide_tout` : lu.vue === 'avenir' ? `${K}.vide.avenir` : `${K}.vide.liste`, { jours: lu.regles.avenir })}</Vide> : (
            <>
              {offre ? null : <p className="c-ec-resume">{resumeDe(lu.vue, lu.cartes, lu.renouveler, lu.regles)}</p>}
              <Liste lu={lu} aujourdhui={aujourdhui} ligne={(x) => <UneLigne key={x.entreprise.id} l={x} aujourdhui={aujourdhui} role={moi.role} faire={(y) => (y.client ? faireDuMenu(y.client) : null)} lire={setALire} />} />
              {/* Le compte est dans l'onglet : le pied ne se montre que pour tourner les pages, et dit lesquelles. */}
              {lu.total > PAGE ? (
                <div className="c-liste-pied">
                  <span>{phrase('console.ecran.clients.page', { debut: debut + 1, fin: debut + lu.lignes.length, total: lu.total })}</span>
                  <span className="c-liste-pied-boutons">
                    <Bouton petit desactive={debut === 0} onClick={() => setDebut(Math.max(0, debut - PAGE))}>{titre('console.ecran.clients.precedentes')}</Bouton>
                    <Bouton petit desactive={lu.suite === null} onClick={() => { if (lu.suite !== null) setDebut(lu.suite); }}>{titre('console.ecran.clients.suivantes')}</Bouton>
                  </span>
                </div>
              ) : null}
            </>
          )
        ) : null}
      </section>
      {lu ? <aside className="c-au-cote" aria-label={titre(`${K}.cote`)}><Annee a={lu.annuel} /><ToutSeul r={lu.regles} direction={direction} lire={setALire} /></aside> : null}
      {aLire ? <LeMessage a={aLire} aujourdhui={aujourdhui} fermer={() => setALire(null)} /> : null}
      {fenetres}
    </div>
  );
}
