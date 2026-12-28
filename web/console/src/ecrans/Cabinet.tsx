// La fiche d'un cabinet (serveur/console/routes.ts, GET /console/cabinets/:id ; 0084), recalée sur sa maquette : un
// bandeau (qui il est, ce qu'il paie), puis des onglets dans l'adresse — l'aperçu (ses clients abonnés et les dossiers
// qu'il tient, côte à côte, chacun menant à sa liste), ses dossiers par place — trois cartes qui comptent chacune la
// liste qu'elles ouvrent (C3), la même règle que la liste des cabinets — et qui y travaille. Un dossier s'y dit comme dans la liste des clients (son nom, son abonnement, son
// état), jamais son contenu : la console voit l'équipe d'un cabinet et la liste de ses dossiers, pas leurs livres.
import { useEffect, useState, type ReactNode } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { dansLaPhrase } from '../motif.ts';
import { abonnementEnMots, expliquer, puceDe, type Etat, type Faits } from '../abonnement.ts';
import { montant } from '../argent.ts';
import { noterVu } from '../chercher.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { jourCourt, jourDe, quand } from '../temps.ts';
import { Alerte, Avatar, Bouton, Champ, Dialogue, feuilleter, Icone, Lien, maj, Puce, toast, useFeuillets, Vide, Zone } from '../ui.tsx';
import { PLACES, type Place } from './Cabinets.tsx';
import { NoteEssai, RangerTest, type Rangee } from './Essai.tsx';

type Mandat = { statut: 'propose' | 'actif'; debut: string } | null;
type Dossier = {
  place: Place; mandat: Mandat;
  entreprise: { id: string; raisonSociale: string; matricule: string | null; creeLe: string; faits: Faits; etat: Etat; pieces: number; derniereActivite: string | null };
};
type Collaborateur = { nom: string; email: string; roles: string[]; depuis: string; derniereConnexion: string | null };
// Son abonnement (lot 3 ; 0172, docs/abonnement.md C22), pour la direction et le support (la technique ne le lit pas) :
// l'état, ses dossiers tenus et payants, la prochaine facture (le calcul de la facture), ses factures, et le refus de la
// période qui court. Les montants en millimes (texte).
type EtatCabinet = { etat: 'gratuit' | 'a_facturer' | 'a_payer' | 'actif' | 'lecture_seule'; echeance?: string; lectureSeuleLe?: string | null; jusquAu?: string; depuis?: string;
  raison?: 'suspendu'; offert?: boolean; reporteAu?: string };
// Ce que la console a posé pour CE cabinet (1.380.0 ; 0220), et les gestes que le rôle de qui regarde peut faire.
export const GESTES_CABINET = ['gratuits', 'gratuits-retirer', 'offrir', 'retirer-offert', 'delai', 'reporter', 'reporter-retirer', 'suspendre', 'reprendre',
  'prix', 'prix-retirer', 'plafond', 'plafond-retirer'] as const;
export type GesteCabinet = typeof GESTES_CABINET[number];
type Faveur = { gratuits?: number; gratuitsJusquAu?: string; offert?: boolean; offertJusquAu?: string; delaiJusquAu?: string; sansFactureAvant?: string;
  suspenduLe?: string; prixHt?: string; plafondHt?: string };
type ReglesCab = { gratuits: number | null; prixHt: string | null; plafondHt: string | null; gratuitsDeTous: number | null; prixDeTousHt: string | null; plafondDeTousHt: string | null };
type GesteFait = { le: string; geste: string; motif: string; qui: string | null };
type FactureCabinet = { debut: string; fin: string; echeance: string; montantHt: string; numero: string | null; net: string | null; reste: string | null; payeeLe: string | null; dossiers: number; rattrapes: number };
type AbonnementCabinet = { etat: EtatCabinet; depuis: string | null; payeJusquAu: string | null; tenus: number; payants: number;
  prochaine: { debut: string; totalHt: string; plafonne: boolean } | null; factures: FactureCabinet[]; refus: string | null;
  faveur?: Faveur; regles?: ReglesCab; gestes?: GesteCabinet[]; histoire?: GesteFait[] };
type Donnees = { aujourdhui: string; id: string; nom: string; creeLe: string; collaborateurs: Collaborateur[]; dossiers: Dossier[]; comptes: Record<Place, number>;
  abonnement?: AbonnementCabinet | null; sansEditeur?: boolean; test?: Rangee | null };
// Des millimes (« 60000 ») en dinars (« 60.000 ») pour `montant`, sans passer par un nombre à virgule.
const enDinars = (m: string) => `${m.length > 3 ? m.slice(0, -3) : '0'}.${m.slice(-3).padStart(3, '0')}`;

const K = 'console.ecran.cabinet';
export type OngletCabinet = 'apercu' | 'dossiers' | 'collaborateurs';
export const ONGLETS_CABINET: readonly OngletCabinet[] = ['apercu', 'dossiers', 'collaborateurs'];
// L'aperçu nomme trois dossiers par place ; le reste se compte et mène à la liste filtrée.
const APERCU = 3;
// Le premier jour d'un dossier pour le cabinet : celui de son mandat (un dossier tenu porte celui que sa création a
// posé), sinon celui de sa création.
const premierJour = (d: Dossier) => d.mandat?.debut ?? d.entreprise.creeLe;

function Fil({ nom }: { nom?: string }) {
  return (
    <nav className="c-fil" aria-label={titre(`${K}.retour`)}>
      <a href="#/clients">{titre('console.ecran.fiche.retour')}</a>
      {nom ? <><Icone nom="droite" taille={14} /><span data-donnee>{nom}</span></> : null}
    </nav>
  );
}

export function Cabinet({ id, onglet: ongletDemande, place: placeDemandee }: { id: string; onglet: string | null; place: string | null }) {
  const { moi } = useConsole();
  const [essai, setEssai] = useState<{ remettre: boolean } | null>(null);
  const [l, relire] = useLecture<Donnees>(`/console/cabinets/${encodeURIComponent(id)}`, id);
  const nomLu = l.etat === 'lu' ? l.donnees.nom : null;
  useEffect(() => { if (nomLu) noterVu({ id, nom: nomLu, cabinet: true }); }, [id, nomLu]);
  // Une carte allumée filtre la liste ; la rallumer, ou retirer le filtre, rend tous les dossiers. L'aperçu y mène
  // filtré (« ?place= »).
  const placeAdresse = PLACES.includes(placeDemandee as Place) ? placeDemandee as Place : null;
  const [place, setPlace] = useState<Place | null>(placeAdresse);
  // Un lien de l'aperçu change l'adresse sans recréer l'écran : le filtre la suit.
  useEffect(() => { setPlace(placeAdresse); }, [placeAdresse]);
  // (1.353.0) Les dossiers et les collaborateurs se feuillettent : un cabinet de 160 dossiers faisait dix écrans.
  const pagesDossiers = useFeuillets(place), pagesEquipe = useFeuillets();
  const onglet: OngletCabinet = ONGLETS_CABINET.includes(ongletDemande as OngletCabinet) ? ongletDemande as OngletCabinet : 'apercu';
  if (l.etat === 'lecture') return <><Fil /><p className="c-attente">{titre('console.ecran.lecture')}</p></>;
  if (l.etat === 'panne') {
    return (
      <>
        <Fil />
        {l.statut === 404 ? (
          <section className="c-carte c-liste-carte">
            <Vide icone="chercher"><span>{phrase(`${K}.introuvable`)}</span> <Lien href="#/clients?type=cabinets" petit>{titre(`${K}.vers_liste`)}</Lien></Vide>
          </section>
        ) : <Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte>}
      </>
    );
  }
  const c = l.donnees;
  const a = c.abonnement ?? null;
  const montres = place ? c.dossiers.filter((d) => d.place === place) : c.dossiers;
  const fd = feuilleter(montres, pagesDossiers), fe = feuilleter(c.collaborateurs, pagesEquipe);
  const associes = c.collaborateurs.filter((x) => x.roles.includes('supervision'));
  // « Écrire » : à son premier associé (ou, à défaut, à qui y travaille).
  const premier = associes[0] ?? c.collaborateurs[0] ?? null;
  // L'onglet vit dans l'adresse : « précédent » y revient, l'aperçu mène à la liste filtrée.
  const versOnglet = (o: OngletCabinet, p?: Place) => `#/cabinets/${c.id}${o === 'apercu' ? '' : `?onglet=${o}${p ? `&place=${p}` : ''}`}`;
  const onglets: { o: OngletCabinet; n?: number }[] = [{ o: 'apercu' }, { o: 'dossiers', n: c.dossiers.length }, { o: 'collaborateurs', n: c.collaborateurs.length }];
  const parPlace = (p: Place) => c.dossiers.filter((d) => d.place === p);
  // Une place dans l'aperçu : ses premiers dossiers nommés (le nom mène à la fiche), le reste compté, et la liste.
  const blocPlace = (p: Place, large = false): ReactNode => {
    const tous = parPlace(p), vus = tous.slice(0, APERCU), reste = tous.length - vus.length;
    return (
      <section className={`c-carte c-cab-place${large ? ' c-cab-place-large' : ''}`} aria-labelledby={`cab-${p}`}>
        <div className="c-cab-place-tete">
          <h2 id={`cab-${p}`}>{titre(`${K}.apercu.${p}`)}</h2>
          <p className="c-carte-sous">{tous.length} · {dire(`${K}.place_sous.${p}`)}</p>
        </div>
        {tous.length === 0 ? <p className="c-cab-place-vide">{phrase(`${K}.apercu_vide.${p}`)}</p> : (
          <ul className="c-cab-lignes">
            {vus.map((d) => {
              const puce = puceDe(d.entreprise.etat);
              return (
                <li key={d.entreprise.id}>
                  <a href={`#/clients/${d.entreprise.id}`}><b data-donnee>{d.entreprise.raisonSociale}</b></a>
                  <span className="c-cab-ligne-droite">
                    {p === 'client' ? <Puce ton={puce.ton}>{puce.texte}</Puce> : null}
                    <span>{dire(`${K}.depuis`, { le: jourCourt(premierJour(d)) })}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {tous.length ? (
          <div className="c-cab-place-pied">
            <span>{reste ? selon(reste, `${K}.et_autres`) : ''}</span>
            <a href={versOnglet('dossiers', p)} className="c-fiche-vers">{titre(`${K}.vers_place.${p}`)}</a>
          </div>
        ) : null}
      </section>
    );
  };

  return (
    <>
      <Fil nom={c.nom} />
      <header className="c-bandeau">
        <Avatar nom={c.nom} />
        <div className="c-bandeau-texte">
          <div className="c-bandeau-puces">
            <span className="c-bandeau-puce">{maj(selon(c.dossiers.length, `${K}.surtitre`))}</span>
          </div>
          <h1 data-donnee>{c.nom}</h1>
          <p className="c-bandeau-sous">
            {associes.length ? <span data-donnee>{associes.map((a) => a.nom).join(', ')}</span> : maj(dire('console.ecran.cabinets.sans_associe'))}
            {' · '}{dire(`${K}.inscrit`, { le: jourCourt(c.creeLe) })}
            {premier ? <> · <a href={`mailto:${premier.email}`} data-donnee>{premier.email}</a></> : null}
          </p>
        </div>
        <div className="c-bandeau-paie">
          {a ? <>
            <b>{phrase(`${K}.ab.ligne.${c.test ? 'test' : a.etat.raison === 'suspendu' ? 'suspendu' : a.etat.offert ? 'offert' : a.etat.etat === 'a_facturer' && c.sansEditeur ? 'sans_editeur' : a.etat.etat}`, { echeance: jourCourt(a.etat.echeance ?? ''), depuis: jourCourt(a.etat.depuis ?? ''), jusquAu: jourCourt(a.etat.jusquAu ?? '') })}</b>
            <span>{phrase(`${K}.ab.sous`, { payants: selon(a.payants, `${K}.ab.payants`), tenus: selon(a.tenus, `${K}.ab.tenus`) })}</span>
          </> : <>
            <b>{phrase(`${K}.paie_ligne`)}</b>
            <span>{phrase(`${K}.paie_sous`)}</span>
          </>}
        </div>
      </header>

      {c.test ? <NoteEssai cabinet test={c.test} remettre={moi.role === 'direction' ? () => setEssai({ remettre: true }) : null} /> : null}
      {essai ? <RangerTest client={{ id: c.id, nom: c.nom, sorte: 'cabinet', tenus: parPlace('tenu').length }} remettre={essai.remettre} fermer={() => setEssai(null)} fait={() => { setEssai(null); relire(); }} /> : null}

      <nav className="c-onglets" aria-label={titre(`${K}.onglets`)}>
        {onglets.map(({ o, n }) => (
          <a key={o} href={versOnglet(o)} aria-current={onglet === o ? 'page' : undefined}>
            {titre(`${K}.onglet.${o}`)}{n ? <span className="c-onglet-n">{n}</span> : null}
          </a>
        ))}
      </nav>

      {onglet === 'apercu' ? (
        <>
          <div className="c-cab-apercu">
            {blocPlace('client')}
            {blocPlace('tenu')}
          </div>
          {parPlace('en_attente').length ? blocPlace('en_attente', true) : null}
          {a ? <SonAbonnement a={a} aujourdhui={c.aujourdhui} cabinet={c.id} nom={c.nom} relire={relire} sansEditeur={c.sansEditeur === true} essai={!!c.test} /> : null}
          {moi.role === 'direction' && !c.test && !a?.factures.length ? (
            <section className="c-carte c-reprise" aria-labelledby="cab-essai">
              <b id="cab-essai" className="c-reprise-titre">{titre(`${K}.essai.rare`)}</b>
              <span className="c-reprise-texte">{phrase(`${K}.essai.rare_texte`)}</span>
              <span><Bouton petit onClick={() => setEssai({ remettre: false })}>{titre('console.ecran.clients.m.test')}</Bouton></span>
            </section>
          ) : null}
          <div className="c-note c-note-titree">
            <Icone nom="cache" />
            <div><b>{titre(`${K}.jamais_titre`)}</b><span>{phrase(`${K}.contenu`)}</span></div>
          </div>
        </>
      ) : null}

      {onglet === 'dossiers' ? (
        <>
      <div className="c-vues c-vues-3" role="group" aria-label={titre(`${K}.filtrer`)}>
        {PLACES.map((p) => (
          <button key={p} type="button" className="c-vue" aria-pressed={place === p} onClick={() => setPlace(place === p ? null : p)}>
            <span className="c-vue-titre"><span className={`c-pilule-point c-point-${p}`} aria-hidden="true" />{titre(`${K}.place.${p}`)}</span>
            <span className="c-vue-n">{c.comptes[p]}</span>
            <span className="c-vue-sous">{maj(dire(`${K}.place_sous.${p}`))}</span>
          </button>
        ))}
      </div>

      <section className="c-carte c-liste-carte" aria-labelledby="cab-dossiers">
        <div className="c-carte-tete c-liste-tete">
          <div>
            <h2 id="cab-dossiers">{titre(`${K}.dossiers`)} <span className="c-compte-titre">{montres.length}</span></h2>
            <p className="c-carte-sous">{phrase(`${K}.dossiers_sous`)}</p>
          </div>
          {place ? (
            <span className="c-filtre-actif">
              {titre(`${K}.place.${place}`)}
              <button type="button" aria-label={titre('console.ecran.clients.retirer_filtre')} title={titre('console.ecran.clients.retirer_filtre')}
                onClick={() => setPlace(null)}><Icone nom="croix" taille={15} /></button>
            </span>
          ) : null}
        </div>
        {montres.length === 0 ? (
          <Vide icone="clients">{phrase(c.dossiers.length === 0 ? `${K}.dossiers_vide` : `${K}.dossiers_vide_place`)}</Vide>
        ) : (
          <div className="c-defile">
            <table className="c-table">
              <thead>
                <tr>
                  <th scope="col">{titre(`${K}.colonne.dossier`)}</th>
                  <th scope="col">{titre(`${K}.colonne.place`)}</th>
                  <th scope="col">{titre(`${K}.colonne.abonnement`)}</th>
                  <th scope="col">{titre(`${K}.colonne.vu`)}</th>
                  <th scope="col"><span className="c-cache">{titre('console.ecran.clients.ouvrir')}</span></th>
                </tr>
              </thead>
              <tbody>
                {fd.vus.map((d) => {
                  const e = d.entreprise;
                  const puce = puceDe(e.etat);
                  // Pour ce qui est hors abonnement, les mots et l'explication disent la même chose : une seule fois.
                  const mots = maj(abonnementEnMots(e.etat, e.faits)), expl = expliquer(e.etat, c.aujourdhui);
                  return (
                    <tr key={e.id}>
                      <td>
                        <div className="c-cellule-nom">
                          <Avatar nom={e.raisonSociale} />
                          <div>
                            <a href={`#/clients/${e.id}`}><b data-donnee>{e.raisonSociale}</b></a>
                            {e.matricule ? <span className="c-sous c-mono" data-donnee>{e.matricule}</span> : null}
                          </div>
                        </div>
                      </td>
                      <td>
                        <b>{maj(dire(`${K}.une_place.${d.place}`))}</b>
                        <span className="c-sous">{maj(dire(`${K}.depuis`, { le: jourCourt(premierJour(d)) }))}</span>
                      </td>
                      <td>
                        <Puce ton={puce.ton}>{puce.texte}</Puce>
                        <span className="c-sous c-sous-espace">{mots.toLowerCase() === expl.toLowerCase() ? mots : `${mots} · ${expl}`}</span>
                      </td>
                      <td>{maj(e.derniereActivite ? quand(e.derniereActivite, c.aujourdhui) : dire('console.ecran.temps.jamais'))}</td>
                      <td className="c-droite">
                        <Lien href={`#/clients/${e.id}`} petit etiquette={titre('console.ecran.clients.ouvrir_fiche', { nom: e.raisonSociale })}>{titre('console.ecran.clients.ouvrir')}</Lien>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {fd.pied}
      </section>

        </>
      ) : null}

      {onglet === 'collaborateurs' ? (
      <section className="c-carte c-liste-carte" aria-labelledby="cab-equipe">
        <div className="c-carte-tete c-liste-tete">
          <div>
            <h2 id="cab-equipe">{titre(`${K}.collaborateurs`)} <span className="c-compte-titre">{c.collaborateurs.length}</span></h2>
            <p className="c-carte-sous">{phrase(`${K}.collaborateurs_sous`)}</p>
          </div>
        </div>
        {c.collaborateurs.length === 0 ? <Vide icone="equipe">{phrase(`${K}.collaborateurs_vide`)}</Vide> : (
          <div className="c-defile">
            <table className="c-table">
              <thead>
                <tr>
                  <th scope="col">{titre(`${K}.colonne.collaborateur`)}</th>
                  <th scope="col">{titre(`${K}.colonne.role`)}</th>
                  <th scope="col">{titre(`${K}.colonne.depuis`)}</th>
                  <th scope="col">{titre(`${K}.colonne.connexion`)}</th>
                </tr>
              </thead>
              <tbody>
                {fe.vus.map((x) => (
                  <tr key={x.email}>
                    <td>
                      <div className="c-cellule-nom">
                        <Avatar nom={x.nom} />
                        <div>
                          <b data-donnee>{x.nom}</b>
                          <span className="c-sous"><a href={`mailto:${x.email}`} data-donnee>{x.email}</a></span>
                        </div>
                      </div>
                    </td>
                    <td>{maj(x.roles.map((r) => dire(`role.${r}`)).join(', '))}</td>
                    <td>{jourCourt(jourDe(x.depuis))}</td>
                    <td>{maj(x.derniereConnexion ? quand(x.derniereConnexion, c.aujourdhui) : dire(`${K}.aucune_connexion`))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {fe.pied}
      </section>
      ) : null}
    </>
  );
}

// Son abonnement, sur l'aperçu : la prochaine facture (0314 : celle de la période qui court tant qu'elle n'est pas faite), ses factures (la plus récente
// d'abord) et le refus de la période qui court. Un cabinet rangé avec les tests n'en attend aucune. Les dossiers se comptent, ils ne se nomment pas (la facture non plus).
function SonAbonnement({ a, aujourdhui, cabinet, nom, relire, sansEditeur, essai }: { a: AbonnementCabinet; aujourdhui: string; cabinet: string; nom: string; relire: () => void; sansEditeur: boolean; essai: boolean }) {
  const [geste, setGeste] = useState<GesteCabinet | null>(null);
  const f = a.faveur ?? {}, r = a.regles ?? null, gestes = a.gestes ?? [];
  // Ce qu'il a reçu, une ligne par faveur qui court ; rien : il suit la règle de tout le monde.
  const recu: string[] = [
    ...(f.suspenduLe ? [phrase(`${K}.fv.suspendu`, { le: jourCourt(f.suspenduLe) })] : []),
    ...(f.offert ? [phrase(f.offertJusquAu ? `${K}.fv.offert_jusqu` : `${K}.fv.offert`, { le: jourCourt(f.offertJusquAu ?? '') })] : []),
    ...(f.gratuits !== undefined ? [phrase(f.gratuitsJusquAu ? `${K}.fv.gratuits_jusqu` : `${K}.fv.gratuits`, { n: String(f.gratuits), le: jourCourt(f.gratuitsJusquAu ?? ''), tous: String(r?.gratuitsDeTous ?? '—') })] : []),
    ...(f.delaiJusquAu ? [phrase(`${K}.fv.delai`, { le: jourCourt(f.delaiJusquAu) })] : []),
    ...(f.sansFactureAvant ? [phrase(`${K}.fv.reporte`, { le: jourCourt(f.sansFactureAvant) })] : []),
    ...(f.prixHt ? [phrase(`${K}.fv.prix`, { montant: montant(enDinars(f.prixHt)), tous: r?.prixDeTousHt ? montant(enDinars(r.prixDeTousHt)) : '—' })] : []),
    ...(f.plafondHt ? [phrase(`${K}.fv.plafond`, { montant: montant(enDinars(f.plafondHt)), tous: r?.plafondDeTousHt ? montant(enDinars(r.plafondDeTousHt)) : '—' })] : []),
  ];
  return (
    <>
    {a.gestes ? (
      <section className="c-carte c-cab-place c-cab-place-large c-cab-faveur" aria-labelledby="cab-faveur">
        <div className="c-cab-place-tete">
          <h2 id="cab-faveur">{titre(`${K}.fv.titre`)}</h2>
          <p className="c-carte-sous">{phrase(`${K}.fv.sous`, { gratuits: String(r?.gratuits ?? '—'), prix: r?.prixHt ? montant(enDinars(r.prixHt)) : '—' })}</p>
        </div>
        {recu.length ? <ul className="c-cab-lignes c-cab-faveurs">{recu.map((t) => <li key={t}><span data-donnee>{t}</span></li>)}</ul>
          : <p className="c-cab-place-vide">{phrase(`${K}.fv.rien`)}</p>}
        {gestes.length ? (
          <div className="c-cab-gestes" role="group" aria-label={titre(`${K}.fv.gestes`)}>
            {gestes.map((g) => <Bouton key={g} petit ton={g === 'suspendre' ? 'danger' : 'secondaire'} onClick={() => setGeste(g)}>{titre(`${K}.gc.${g}.bouton`)}</Bouton>)}
          </div>
        ) : <p className="c-cab-place-vide">{phrase(`${K}.fv.direction`)}</p>}
        {a.histoire?.length ? (
          <ul className="c-cab-lignes c-cab-histoire">
            {a.histoire.map((h) => (
              <li key={`${h.le}${h.geste}`}>
                <span><b>{maj(dire(`console.ecran.journal.g.${h.geste.replaceAll('-', '_')}`))}</b>{' '}<span className="c-sous" data-donnee>« {h.motif} »</span></span>
                <span className="c-cab-ligne-droite"><span data-donnee>{h.qui ?? '—'}</span><span>{jourCourt(jourDe(h.le))}</span></span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    ) : null}
    {geste ? <FenetreGeste geste={geste} cabinet={cabinet} nom={nom} a={a} aujourdhui={aujourdhui} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} /> : null}
    <section className="c-carte c-cab-place c-cab-place-large c-cab-abonnement" aria-labelledby="cab-abonnement">
      <div className="c-cab-place-tete">
        <h2 id="cab-abonnement">{titre(`${K}.ab.titre`)}</h2>
        <p className="c-carte-sous">{a.depuis ? phrase(`${K}.ab.depuis`, { le: jourCourt(a.depuis) }) : phrase(`${K}.ab.pas_encore`)}</p>
      </div>
      {!essai && (a.refus || (a.prochaine && Number(a.prochaine.totalHt) > 0)) ? (
        <div className="c-cab-ab-corps">
          {a.refus ? <Alerte ton="danger">{phrase(`${K}.ab.refus`, { motif: dansLaPhrase(a.refus) })}</Alerte> : null}
          {a.prochaine && Number(a.prochaine.totalHt) > 0 ? (
            <p>{phrase(a.etat.etat === 'a_facturer' ? (sansEditeur ? `${K}.ab.due_sans_editeur` : `${K}.ab.due`) : a.prochaine.plafonne ? `${K}.ab.prochaine_plafond` : `${K}.ab.prochaine`, { le: jourCourt(a.prochaine.debut), montant: montant(enDinars(a.prochaine.totalHt)) })}</p>
          ) : null}
        </div>
      ) : null}
      {a.factures.length ? (
        <ul className="c-cab-lignes">
          {a.factures.map((f) => (
            <li key={f.debut}>
              <span><b data-donnee>{f.numero ?? titre(`${K}.ab.sans_numero`)}</b>{' '}
                <span className="c-sous">{dire(`${K}.ab.periode`, { du: jourCourt(f.debut), au: jourCourt(f.fin), dossiers: selon(f.dossiers, `${K}.ab.payants`) })}</span></span>
              <span className="c-cab-ligne-droite">
                <span data-donnee>{montant(enDinars(f.montantHt))} HT</span>
                {f.payeeLe ? <Puce ton="actif">{dire(`${K}.ab.payee`, { le: jourCourt(jourDe(f.payeeLe)) })}</Puce>
                  : f.reste && Number(f.reste) > 0 ? <Puce ton={f.echeance < aujourdhui ? 'en_retard' : 'aujourdhui'}>{dire(`${K}.ab.reste`, { reste: montant(enDinars(f.reste)), echeance: jourCourt(f.echeance) })}</Puce> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="c-cab-place-vide">{phrase(`${K}.ab.aucune`)}</p>}
    </section>
    </>
  );
}

// Un geste sur l'abonnement de ce cabinet : ce qu'il change (dit avant), sa valeur ou sa date quand il en demande, et le
// motif. La base vérifie tout ; un refus se lit dans la fenêtre.
const AVEC_VALEUR: readonly GesteCabinet[] = ['gratuits', 'prix', 'plafond'];
const AVEC_DATE: readonly GesteCabinet[] = ['gratuits', 'offrir', 'delai', 'reporter'];
const DATE_OBLIGEE: readonly GesteCabinet[] = ['delai', 'reporter'];
function FenetreGeste({ geste, cabinet, nom, a, aujourdhui, fermer, fait }: { geste: GesteCabinet; cabinet: string; nom: string; a: AbonnementCabinet; aujourdhui: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [valeur, setValeur] = useState('');
  const [date, setDate] = useState('');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const G = `${K}.gc.${geste}`;
  const veutValeur = AVEC_VALEUR.includes(geste), veutDate = AVEC_DATE.includes(geste), argent = geste === 'prix' || geste === 'plafond';
  const demain = (() => { const d = new Date(`${aujourdhui}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
  const refuser = (champ: string, cle: string) => { setRefus(phrase(cle)); setFaute((x) => ({ champ, n: (x?.n ?? 0) + 1 })); };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const faire = () => {
    const v = valeur.replace(/\s/g, '');
    if (veutValeur && !(argent ? /^\d{1,9}([.,]\d{1,3})?$/.test(v) && Number(v.replace(',', '.')) > 0 : /^\d{1,4}$/.test(v))) { refuser('valeur', `${K}.gc.illisible.${argent ? 'argent' : 'nombre'}`); return; }
    if (veutDate && DATE_OBLIGEE.includes(geste) && !date) { refuser('date', `${K}.gc.date_requise`); return; }
    if (veutDate && date && date < demain) { refuser('date', `${K}.gc.date_passee`); return; }
    if (motif.trim().length < 3) { refuser('motif', 'console.ecran.geste.motif_court'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', `/console/cabinets/${encodeURIComponent(cabinet)}/abonnement`,
          { geste, ...(veutValeur ? { valeur: v } : {}), ...(veutDate && date ? { jusquAu: date } : {}), motif: motif.trim() });
        if (!r) return;
        if (r.statut === 200) { toast(phrase(`${G}.fait`, { nom })); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const tous = a.regles;
  const avant = geste === 'gratuits' ? String(tous?.gratuitsDeTous ?? '—') : geste === 'prix' ? (tous?.prixDeTousHt ? montant(enDinars(tous.prixDeTousHt)) : '—')
    : geste === 'plafond' ? (tous?.plafondDeTousHt ? montant(enDinars(tous.plafondDeTousHt)) : '—') : '';
  return (
    <Dialogue titre={titre(`${G}.titre`)} sous={nom} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton={geste === 'suspendre' ? 'danger' : 'principal'} occupe={occupe} onClick={faire}>{titre(`${G}.ok`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>
          <li>{phrase(`${G}.dit`)}</li>
          <li>{phrase(`${K}.gc.facture_emise`)}</li>
        </ul>
      </div>
      {veutValeur || veutDate ? (
        <div className="c-rg-dates">
          {veutValeur ? <Champ libelle={titre(`${G}.valeur`)} inputMode={argent ? 'decimal' : 'numeric'} autoComplete="off" valeur={valeur} changer={setValeur} premier
            {...fauteDe('valeur')} aide={phrase(`${K}.gc.valeur_aide`, { avant })} /> : null}
          {veutDate ? <Champ libelle={titre(DATE_OBLIGEE.includes(geste) ? `${K}.gc.date` : `${K}.gc.date_facultative`)} type="date" min={demain} valeur={date} changer={setDate}
            premier={!veutValeur} {...fauteDe('date')} aide={phrase(DATE_OBLIGEE.includes(geste) ? `${G}.date_aide` : `${K}.gc.date_aide`)} /> : null}
        </div>
      ) : null}
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.gc.motif_aide`)} valeur={motif} changer={setMotif} premier={!veutValeur && !veutDate} {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}
