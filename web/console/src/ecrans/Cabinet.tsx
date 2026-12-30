// La fiche d'un cabinet (serveur/console/routes.ts, GET /console/cabinets/:id ; 0084, 0172, 0333), en une page comme celle d'une entreprise (1.390.496) : au
// milieu, ce qui attend, de quoi noter ce qui vient de se passer, et son histoire d'un seul tenant ; à gauche, ce qu'il paie et qui y travaille ; à droite, son
// argent et ses dossiers. Ses dossiers, ses factures, ses demandes, son équipe et le détail de son abonnement prennent la place de l'histoire, un onglet
// chacun. Un dossier s'y dit comme dans la liste des clients (son nom, son abonnement, son état), jamais son contenu.
import { useEffect, useState, type ReactNode } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { dansLaPhrase } from '../motif.ts';
import { expliquer, puceDe, type Etat, type Faits } from '../abonnement.ts';
import { enDinars, montant } from '../argent.ts';
import { dizaineAuDessus, GESTES_CABINET, prevoir, previsionEnMots, sesFaveurs, sesRegles, type Faveur, type GesteCabinet, type Regles } from '../cabinet.ts';
import { noterVu } from '../chercher.ts';
import { quiEntre, sonArgent, type Freine } from '../client.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture, useRelireQuandOnRegarde, type Role } from '../contexte.ts';
import type { Histoire } from '../histoire.ts';
import { cabinetEnMots, type AbonnementDuCabinet } from '../liste.ts';
import type { LigneDemande } from '../support.ts';
import { lienDuTelephone, telephoneLisible } from '../telephone.ts';
import { jourCourt, jourDe, jourEtMoisCourt, jourProche, quand } from '../temps.ts';
import { Alerte, Avatar, Bouton, Champ, Dialogue, feuilleter, Icone, Lien, maj, MenuLigne, Puce, toast, useFeuillets, Vide, Zone, type ActionLigne } from '../ui.tsx';
import { PLACES, type Place } from './Cabinets.tsx';
import { NoterAppel, PoserRappel, useClore } from './Echanges.tsx';
import { NoteEssai, RangerTest, type Rangee } from './Essai.tsx';
import { CeQuiAttend, communeEnMots, PUCE_FACTURE, RappelsAVenir, reponseCommune, SesDemandes, type AttenteCommune, type EnMots, type EtatFacture } from './FicheCommune.tsx';
import { Argent, Bloc, L, LesGens, MotEpingle, type Mot } from './FicheCote.tsx';
import { Barre, SonHistoire } from './Histoire.tsx';

type Mandat = { statut: 'propose' | 'actif'; debut: string } | null;
type Dossier = {
  place: Place; mandat: Mandat;
  entreprise: { id: string; raisonSociale: string; matricule: string | null; creeLe: string; faits: Faits; etat: Etat; pieces: number; derniereActivite: string | null };
};
type Collaborateur = { nom: string; email: string; roles: string[]; depuis: string; derniereConnexion: string | null };
// Son abonnement (lot 3 ; 0172, 0220, docs/abonnement.md C22) : ses dossiers tenus et payants, la prochaine facture (le calcul de la facture), ce que la console
// a posé pour lui, sa règle, les gestes permis à qui regarde, et le refus de la période qui court. Les montants en millimes (texte).
type EtatCabinet = { etat: 'gratuit' | 'a_facturer' | 'a_payer' | 'actif' | 'lecture_seule'; offert?: boolean; offertJusquAu?: string | null };
type AbonnementCabinet = { etat: EtatCabinet; depuis: string | null; tenus: number; payants: number; prochaine: { debut: string; totalHt: string; plafonne: boolean; dossiers: { id: string }[] } | null;
  refus: string | null; faveur?: Faveur; regles: Regles; gestes?: GesteCabinet[] };
type FactureCabinet = { id: string; debut: string; fin: string; montantHt: string; payeeLe: string | null; etat: EtatFacture; numero: string | null; echeance: string | null;
  net: string | null; reste: string | null; ecran: string; dossiers: number; rattrapes: number };
type Attente = AttenteCommune | { sorte: 'facture_cabinet'; debut: string; le: string; motif: string; rib?: 'attend' | 'pose' | null };
// `aQui` : son premier associé dont le téléphone est vérifié (0333), à qui l'on téléphone.
type Donnees = { aujourdhui: string; id: string; nom: string; numero: string | null; aQui: { personne: string; telephone: string } | null; creeLe: string; collaborateurs: Collaborateur[]; dossiers: Dossier[]; comptes: Record<Place, number>;
  abonnement: AbonnementCabinet | null; resume: AbonnementDuCabinet | null; sansEditeur?: boolean; factures: { lignes: FactureCabinet[]; editeur: { raisonSociale: string; aMoi: boolean } | null };
  test: Rangee | null; epingle: Mot | null; freines: Freine[]; habitude: { n: number; jours: number; moyen: string | null } | null; paye: string | null;
  rappels: { id: string; le: string; texte: string; par: string }[]; attend: Attente[]; histoire: Histoire; support: { ouvertes: LigneDemande[]; closes: LigneDemande[] } };

const K = 'console.ecran.cabinet';
// « collaborateurs » et « dossiers » : les adresses d'avant la 1.390.496, qui mènent encore au même endroit.
export type OngletCabinet = 'apercu' | 'dossiers' | 'factures' | 'support' | 'collaborateurs' | 'abonnement';
export const ONGLETS_CABINET: readonly OngletCabinet[] = ['apercu', 'dossiers', 'factures', 'support', 'collaborateurs', 'abonnement'];
// Le premier jour d'un dossier pour le cabinet : celui de son mandat (un dossier tenu porte celui que sa création a posé), sinon celui de sa création.
const premierJour = (d: Dossier) => d.mandat?.debut ?? d.entreprise.creeLe;
const ht = (millimes: string) => dire(`${K}.regle.ht`, { montant: montant(enDinars(millimes)) });

function Fil() {
  return <nav className="c-fil" aria-label={titre(`${K}.retour`)}><a href="#/clients?type=cabinets">{titre(`${K}.retour`)}</a></nav>;
}

export function Cabinet({ id, onglet: ongletDemande, place: placeDemandee }: { id: string; onglet: string | null; place: string | null }) {
  const { moi, relireDecisions } = useConsole();
  const [l, relire] = useLecture<Donnees>(`/console/cabinets/${encodeURIComponent(id)}`, id);
  const nomLu = l.etat === 'lu' ? l.donnees.nom : null;
  useEffect(() => { if (nomLu) noterVu({ id, nom: nomLu, cabinet: true }); }, [id, nomLu]);
  const [geste, setGeste] = useState<GesteCabinet | null>(null);
  const [essai, setEssai] = useState<{ remettre: boolean } | null>(null);
  const [appel, setAppel] = useState(false);
  const [rappel, setRappel] = useState(false);
  const [mot, setMot] = useState('');
  const [epingle, setEpingle] = useState(false);
  const clore = useClore(relire);
  // Comme la fiche d'une entreprise : en revenant sur l'onglet, elle dit ce qui a bougé ; jamais sous une fenêtre ouverte ni sous ce qu'on tape.
  useRelireQuandOnRegarde(relire, { attendre: () => geste !== null || essai !== null || appel || rappel || mot !== '' || epingle });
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
  const c = l.donnees, a = c.abonnement, client = { id: c.id, nom: c.nom, cabinet: true };
  const onglet: OngletCabinet = ONGLETS_CABINET.includes(ongletDemande as OngletCabinet) ? ongletDemande as OngletCabinet : 'apercu';
  // L'onglet vit dans l'adresse : « précédent » y revient, et les blocs de côté mènent à la liste filtrée.
  const versOnglet = (o: OngletCabinet, p?: Place) => `#/cabinets/${c.id}${o === 'apercu' ? '' : `?onglet=${o}${p ? `&place=${p}` : ''}`}`;
  const demandes = [...c.support.ouvertes, ...c.support.closes], urgentes = c.support.ouvertes.filter((d) => d.priorite === 'urgente').length;
  const onglets: { o: OngletCabinet; n?: number; alerte?: boolean }[] = [{ o: 'apercu' }, { o: 'dossiers', n: c.dossiers.length }, { o: 'factures', n: c.factures.lignes.length, alerte: c.factures.lignes.some((f) => f.etat === 'en_retard') },
    { o: 'support', n: demandes.length, alerte: urgentes > 0 }, { o: 'collaborateurs', n: c.collaborateurs.length }, { o: 'abonnement' }];
  const gens = quiEntre(c.collaborateurs, c.freines, c.aujourdhui, 'supervision');
  // « Écrire » : à son premier associé (ou, à défaut, à qui y travaille).
  const premier = (gens.find((g) => g.proprietaire) ?? gens[0])?.m ?? null;
  // Où il en est : la case et la phrase de la liste des clients (C3) ; rangé avec les tests, il n'attend aucune facture.
  const categorie = c.resume?.categorie ?? 'hors';
  const dit = c.test ? phrase(`${K}.ab.ligne.test`) : maj(cabinetEnMots({ id: c.id, nom: c.nom, associes: [], collaborateurs: 0, comptes: c.comptes, derniereActivite: null, abonnement: c.resume }, c.aujourdhui).etat.sous ?? dire(`${K}.ab.ligne.gratuit`));
  const attenteEnMots = (x: Attente): EnMots => (x.sorte !== 'facture_cabinet' ? communeEnMots(x, c.aujourdhui) : { icone: 'facture', titre: titre(`${K}.attend.facture`), urgence: 'aujourdhui',
    desc: phrase(`console.ecran.jour.ligne.cabinet${x.rib === 'attend' ? '_rib' : x.rib === 'pose' ? '_rib_pose' : ''}`, { debut: jourCourt(x.debut), motif: x.motif }) });
  // Les gestes que le serveur permet à qui regarde, dans l'ordre du menu ; ce qui ferme en dernier, en rouge.
  const permis = GESTES_CABINET.filter((g) => a?.gestes?.includes(g)), faire = (g: GesteCabinet): ActionLigne => ({ titre: titre(`${K}.gc.${g}.bouton`), faire: () => setGeste(g), danger: g === 'suspendre', trait: g === 'offrir' || g === 'retirer-offert' || g === 'suspendre' });
  const actions: ActionLigne[] = [...permis.filter((g) => g !== 'suspendre').map(faire),
    { titre: titre('console.ecran.clients.m.appel'), faire: () => setAppel(true), trait: permis.length > 0 }, ...permis.filter((g) => g === 'suspendre').map(faire),
    // Un cabinet créé pour essayer, sans aucune facture, se range avec les organisations de test ; il s'y remet d'un geste.
    ...(moi.role === 'direction' && !c.test && !c.factures.lignes.length ? [{ titre: titre('console.ecran.clients.m.test'), faire: () => setEssai({ remettre: false }), trait: true }] : [])];

  return (
    <div className="c-fc">
      <header className="c-fc-tete">
        <Avatar nom={c.nom} />
        <div className="c-fc-elle">
          <Fil />
          <div className="c-titre-ligne"><h1 data-donnee>{c.nom}</h1><Puce ton={categorie}>{dire(`console.ecran.etat.${categorie}`)}</Puce><span className={`c-fc-etat c-fc-etat-${categorie}`}>{dit}</span></div>
          <p className="c-fc-ids">
            {c.numero ? <span className="c-nombre" data-donnee>{c.numero}</span> : null}
            <span>{titre(`${K}.quoi`)}</span>
            <span>{maj(dire(`${K}.inscrit`, { le: jourCourt(c.creeLe) }))}</span>
          </p>
        </div>
        <div className="c-entete-actions">
          {c.aQui ? (
            <a className="c-btn c-fc-tel" href={lienDuTelephone(c.aQui.telephone)} aria-label={titre('console.ecran.fc.appeler', { nom: c.aQui.personne, numero: telephoneLisible(c.aQui.telephone) })}>
              <Icone nom="appel" taille={17} /><span className="c-nombre" data-donnee>{telephoneLisible(c.aQui.telephone)}</span><span>{titre('console.ecran.fc.appeler_court')}</span></a>
          ) : null}
          {premier ? <Lien icone="courriel" href={`mailto:${premier.email}`} etiquette={titre(`${K}.ecrire_a`, { nom: premier.nom })}>{titre(`${K}.ecrire`)}</Lien> : null}
          <MenuLigne etiquette={titre('console.ecran.fiche.gestes')} libelle={titre('console.ecran.fiche.gestes')} actions={actions} note={moi.role === 'direction' ? null : phrase(`${K}.fv.direction`)} />
        </div>
      </header>
      {c.test ? <div className="c-fc-essai"><NoteEssai cabinet test={c.test} remettre={moi.role === 'direction' ? () => setEssai({ remettre: true }) : null} /></div> : null}

      <div className="c-fc-mot"><MotEpingle client={client} mot={c.epingle} relire={relire} ecriture={setEpingle} /></div>

      <div className="c-fc-fil">
        {/* Au téléphone, trois chiffres d'abord : les mêmes que les blocs, plus bas. */}
        <Trois c={c} demandes={maj(urgentes ? selon(urgentes, 'console.ecran.fc.trois.urgentes') : selon(c.support.ouvertes.length, 'console.ecran.fc.trois.ouvertes'))} versDemandes={versOnglet('support')} versDossiers={versOnglet('dossiers', 'tenu')} />
        <CeQuiAttend lignes={c.attend.map((x) => ({ ...attenteEnMots(x), cle: x.sorte === 'facture_cabinet' ? x.sorte : x.sorte === 'rappel' ? `rappel-${x.id}` : `support-${x.demande.id}`, donnee: x.sorte === 'rappel' || (x.sorte === 'facture_cabinet' && !x.rib),
          geste: x.sorte !== 'facture_cabinet' ? reponseCommune(x, clore) : x.rib === 'attend' ? { texte: titre(`${K}.attend.rib`), href: '#/reglages?onglet=factures' } : null }))} />
        <Barre client={client} mot={mot} setMot={setMot} fait={relire} appeler={() => setAppel(true)} rappeler={() => setRappel(true)} />
        <RappelsAVenir rappels={c.rappels} aujourdhui={c.aujourdhui} clore={clore} />

        <nav className="c-onglets c-fc-onglets" aria-label={titre('console.ecran.fiche.onglets')}>
          {onglets.map(({ o, n, alerte }) => (
            <a key={o} href={versOnglet(o)} aria-current={onglet === o ? 'page' : undefined}>
              {titre(`${K}.onglet.${o}`)}{n ? <span className={`c-onglet-n${alerte ? ' c-onglet-n-alerte' : ''}`}>{n}</span> : null}
            </a>
          ))}
        </nav>

        {onglet === 'apercu' ? <SonHistoire id={c.id} cabinet premiere={c.histoire} aujourdhui={c.aujourdhui} depart={null} etats={new Map(c.factures.lignes.flatMap((f) => (f.numero ? [[f.numero, f.etat] as const] : [])))}
          pied={(famille) => (moi.role !== 'direction' && famille === 'equipe' ? <p className="c-hi-pied">{phrase('console.ecran.hi.equipe_support')}</p> : null)} /> : null}
        {onglet === 'dossiers' ? <SesDossiers c={c} place={PLACES.includes(placeDemandee as Place) ? placeDemandee as Place : null} /> : null}
        {onglet === 'factures' ? <SesFactures c={c} role={moi.role} /> : null}
        {onglet === 'support' ? <SesDemandes demandes={demandes} aujourdhui={c.aujourdhui} /> : null}
        {onglet === 'collaborateurs' ? <SonEquipe c={c} /> : null}
        {onglet === 'abonnement' && a ? <SonAbonnement c={c} a={a} permis={permis} faire={setGeste} /> : null}
      </div>

      {/* À l'ordinateur, une colonne de chaque côté ; plus étroit, une seule, où l'argent suit l'abonnement (console.css). */}
      <div className="c-fc-cotes">
        <aside className="c-fc-gauche" aria-label={titre(`${K}.gauche`)}>
          {a ? <CeQuIlPaie a={a} essai={!!c.test} versOnglet={versOnglet('abonnement')} /> : null}
          <Bloc cle="entre" nom={titre(`${K}.collaborateurs`)} coin={gens.length ? <a href={versOnglet('collaborateurs')}>{maj(selon(gens.length, 'console.ecran.fc.entre.n'))}</a> : undefined}>
            {gens.length ? <LesGens gens={gens} role={moi.role} aujourdhui={c.aujourdhui} versTous={versOnglet('collaborateurs')} tous={titre(`${K}.equipe_entiere`, { n: gens.length })} relire={relire} />
              : <p className="c-fc-note">{phrase(`${K}.collaborateurs_vide`)}</p>}
          </Bloc>
        </aside>
        <aside className="c-fc-droite" aria-label={titre(`${K}.droite`)}>
          <Argent factures={c.factures.lignes} paye={c.paye} habitude={c.habitude} versOnglet={versOnglet('factures')} />
          <LesPlaces c={c} vers={versOnglet} />
        </aside>
      </div>

      {geste && a ? <FenetreGeste geste={geste} cabinet={c.id} nom={c.nom} regles={a.regles} aujourdhui={c.aujourdhui} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); relireDecisions(); }} /> : null}
      {essai ? <RangerTest client={{ id: c.id, nom: c.nom, sorte: 'cabinet', tenus: c.comptes.tenu }} remettre={essai.remettre} fermer={() => setEssai(null)} fait={() => { setEssai(null); relire(); relireDecisions(); }} /> : null}
      {appel ? <NoterAppel client={client} aQui={c.aQui} depart={mot} fermer={() => setAppel(false)} fait={() => { setAppel(false); setMot(''); relire(); }} /> : null}
      {rappel ? <PoserRappel client={client} depart={mot} aujourdhui={c.aujourdhui} fermer={() => setRappel(false)} fait={() => { setRappel(false); setMot(''); relire(); relireDecisions(); }} /> : null}
    </div>
  );
}

function Trois({ c, demandes, versDemandes, versDossiers }: { c: Donnees; demandes: string; versDemandes: string; versDossiers: string }) {
  const argent = sonArgent(c.factures.lignes, null, []);
  return (
    <div className="c-fc-trois">
      <button type="button" onClick={() => document.getElementById('fiche-argent')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><span>{titre('console.ecran.fc.trois.regler')}</span>
        <b>{argent.dues.length ? <span data-donnee>{montant(argent.du)}</span> : titre('console.ecran.fc.trois.rien')}</b></button>
      <a href={versDemandes}><span>{titre('console.ecran.fc.trois.demandes')}</span><b>{demandes}</b></a>
      <a href={versDossiers}><span>{titre(`${K}.place.tenu`)}</span><b>{c.comptes.tenu}</b></a>
    </div>
  );
}

// ── À gauche : ce qu'il paie ───────────────────────────────────────────────────────────────────────────────────
// Le compte de sa facture, dans l'ordre où elle le fait : ce qu'il tient, ce qui est gratuit, ce qui se paie, et à combien. Dessous, la question qu'il pose au
// téléphone : « et avec vingt dossiers ? ».
function CeQuIlPaie({ a, essai, versOnglet }: { a: AbonnementCabinet; essai: boolean; versOnglet: string }) {
  const r = a.regles, f = a.faveur ?? {}, p = essai ? null : a.prochaine, offert = a.etat.offert === true;
  const gratuits = offert ? titre(`${K}.l.tous`) : r.gratuits === null ? '—' : maj(selon(r.gratuits, `${K}.l.premiers`));
  const gratuitsSous = offert ? null : f.gratuits === undefined ? null : f.gratuitsJusquAu ? dire(`${K}.l.jusqu_au_lieu`, { le: jourCourt(f.gratuitsJusquAu), tous: String(r.gratuitsDeTous ?? '—') }) : dire(`${K}.l.au_lieu`, { tous: String(r.gratuitsDeTous ?? '—') });
  return (
    <Bloc cle="abonnement" nom={titre('console.ecran.fc.abonnement')} coin={<a href={versOnglet}>{titre('console.ecran.fc.detail')}</a>}>
      <dl className="c-fc-lignes">
        <L nom={titre(`${K}.place.tenu`)}><span className="c-nombre">{a.tenus}</span></L>
        <L nom={titre(`${K}.l.gratuits`)}>{gratuits}{gratuitsSous ? <small>{gratuitsSous}</small> : null}</L>
        <L nom={titre(`${K}.l.payants`)}><span className="c-nombre">{a.payants}</span></L>
        {r.prixHt && !offert ? <L nom={titre(`${K}.l.prix`)}><span className="c-nombre" data-donnee>{ht(r.prixHt)}</span><small>{f.prixHt && r.prixDeTousHt ? dire(`${K}.l.par_an_lieu`, { tous: montant(enDinars(r.prixDeTousHt)) }) : dire(`${K}.l.par_an`)}</small></L> : null}
        {p && p.totalHt !== '0' ? <L nom={titre(`${K}.l.prochaine`)}><span className="c-nombre" data-donnee>{ht(p.totalHt)}</span><small className="c-nombre">{dire(p.plafonne ? `${K}.l.le_plafond` : `${K}.l.le`, { le: jourCourt(p.debut) })}</small></L> : null}
      </dl>
      {sesFaveurs(f).map((t) => <p key={t} className="c-fc-note">{t}</p>)}
      {offert ? null : <EtAvec tenus={a.tenus} regles={r} />}
    </Bloc>
  );
}
function EtAvec({ tenus, regles }: { tenus: number; regles: Regles }) {
  const [n, setN] = useState(() => String(dizaineAuDessus(tenus)));
  const p = /^\d{1,4}$/.test(n.trim()) ? prevoir(Number(n.trim()), regles) : null;
  return regles.prixHt === null ? null : (
    <div className="c-cab-calcul">
      <label><span>{titre(`${K}.calcul.avec`)}</span> <span className="c-champ"><input type="text" inputMode="numeric" autoComplete="off" maxLength={4} value={n} onChange={(e) => setN(e.target.value)} /></span> <span>{dire(`${K}.calcul.dossiers`)}</span></label>
      <p aria-live="polite">{p ? previsionEnMots(p) : phrase(`${K}.calcul.illisible`)}</p>
    </div>
  );
}

// ── À droite : ses dossiers, par place ─────────────────────────────────────────────────────────────────────────
// Les trois derniers arrivés de chaque place ; le reste se compte, et la place ouvre sa liste.
const MONTRES = 3;
function LesPlaces({ c, vers }: { c: Donnees; vers: (o: OngletCabinet, p?: Place) => string }) {
  return (
    <Bloc cle="dossiers" nom={titre(`${K}.dossiers`)}>
      {c.dossiers.length ? PLACES.map((p) => {
        const tous = c.dossiers.filter((d) => d.place === p).sort((x, y) => premierJour(y).localeCompare(premierJour(x)));
        return !tous.length ? null : (
          <div key={p} className="c-cab-place">
            <h3><a href={vers('dossiers', p)}>{titre(`${K}.place.${p}`)}</a><span className="c-nombre">{tous.length}</span></h3>
            <ul>{tous.slice(0, MONTRES).map((d) => <li key={d.entreprise.id}><a href={`#/clients/${d.entreprise.id}`} data-donnee>{d.entreprise.raisonSociale}</a><span className="c-nombre" data-donnee>{jourEtMoisCourt(premierJour(d))}</span></li>)}</ul>
          </div>
        );
      }) : <p className="c-fc-note">{phrase(`${K}.dossiers_vide`)}</p>}
      <p className="c-fc-note">{phrase(`${K}.contenu`)}</p>
    </Bloc>
  );
}

// ── Ses dossiers ───────────────────────────────────────────────────────────────────────────────────────────────
// Une ligne par dossier. Un dossier tenu dit s'il se paie (le compte de la facture) ; un client abonné, où en est son abonnement à lui.
function SesDossiers({ c, place: demandee }: { c: Donnees; place: Place | null }) {
  const [place, setPlace] = useState<Place | null>(demandee);
  // Un lien d'à côté change l'adresse sans recréer l'écran : le filtre la suit.
  useEffect(() => { setPlace(demandee); }, [demandee]);
  const pages = useFeuillets(place), montres = place ? c.dossiers.filter((d) => d.place === place) : c.dossiers, f = feuilleter(montres, pages);
  const payants = new Set(c.abonnement?.prochaine?.dossiers.map((d) => d.id) ?? []);
  const oui = (d: Dossier): ReactNode => {
    if (d.place === 'tenu') return c.test ? null : <Puce ton={payants.has(d.entreprise.id) ? 'actif' : 'hors'}>{dire(`${K}.dossier.${payants.has(d.entreprise.id) ? 'payant' : 'gratuit'}`)}</Puce>;
    const puce = puceDe(d.entreprise.etat);
    return <><Puce ton={puce.ton}>{puce.texte}</Puce><span>{maj(expliquer(d.entreprise.etat, c.aujourdhui))}</span></>;
  };
  return (
    <section className="c-carte c-liste-carte" aria-labelledby="cab-dossiers">
      <div className="c-carte-tete">
        <div>
          <h2 id="cab-dossiers">{titre(`${K}.dossiers`)}</h2>
          <p className="c-carte-sous">{phrase(`${K}.dossiers_sous`)}</p>
        </div>
      </div>
      {c.dossiers.length ? (
        <div className="c-pilules" role="group" aria-label={titre(`${K}.filtrer`)}>
          {[null, ...PLACES.filter((p) => c.comptes[p] > 0 || p === place)].map((p) => (
            <button key={p ?? 'tous'} type="button" className="c-pilule" aria-pressed={place === p} onClick={() => setPlace(p)}>{titre(p ? `${K}.place.${p}` : `${K}.tous`)} <span className="c-pilule-n">{p ? c.comptes[p] : c.dossiers.length}</span></button>
          ))}
        </div>
      ) : null}
      {montres.length ? (
        <ul className="c-cab-dossiers">
          {f.vus.map((d) => (
            <li key={d.entreprise.id}>
              <Avatar nom={d.entreprise.raisonSociale} />
              <div className="c-cab-d-qui"><a href={`#/clients/${d.entreprise.id}`} data-donnee>{d.entreprise.raisonSociale}</a>
                <span>{maj(dire(`${K}.une_place.${d.place}`, { le: jourCourt(premierJour(d)) }))}</span></div>
              <div className="c-cab-d-etat">{oui(d)}</div>
              <span className="c-cab-d-vu">{maj(d.entreprise.derniereActivite ? dire(`${K}.dossier.vu`, { quand: jourProche(jourDe(d.entreprise.derniereActivite), c.aujourdhui) }) : dire(`${K}.dossier.jamais`))}</span>
            </li>
          ))}
        </ul>
      ) : <Vide icone="clients">{phrase(c.dossiers.length === 0 ? `${K}.dossiers_vide` : `${K}.dossiers_vide_place`)}</Vide>}
      {f.pied}
    </section>
  );
}

// ── Ses factures ───────────────────────────────────────────────────────────────────────────────────────────────
// Une par an, à la date de son abonnement ; leur état se déduit de la pièce, comme pour une entreprise.
function SesFactures({ c, role }: { c: Donnees; role: Role }) {
  const ed = c.factures.editeur;
  return (
    <section className="c-carte c-liste-carte c-fiche-factures" aria-labelledby="fiche-factures">
      <div className="c-carte-tete">
        <div>
          <h2 id="fiche-factures">{titre('console.ecran.fiche.fa.liste')}</h2>
          <p className="c-carte-sous">{ed ? phrase(`${K}.fa.sous`, { editeur: ed.raisonSociale }) : phrase('console.ecran.fiche.fa.liste_sous_sans')}</p>
        </div>
      </div>
      {!ed ? <p className="c-sous c-fa-note">{phrase('console.ecran.fiche.fa.sans_editeur')}{role === 'direction' ? <> <a href="#/reglages?onglet=factures">{titre('console.ecran.fiche.fa.vers_reglages')}</a></> : null}</p> : null}
      {c.factures.lignes.length ? (
        <ul className="c-fa-liste">
          {c.factures.lignes.map((x) => {
            const attend = x.etat === 'a_emettre' || x.etat === 'a_payer' || x.etat === 'partielle' || x.etat === 'en_retard';
            return (
              <li key={x.id}>
                <div className="c-fa-quoi">
                  <p>{x.numero ? <b className="c-nombre" data-donnee>{x.numero}</b> : <b>{titre('console.ecran.fiche.fa.brouillon')}</b>} <Puce ton={PUCE_FACTURE[x.etat]}>{titre(`console.ecran.fiche.fa.etat.${x.etat}`)}</Puce></p>
                  <span>{maj(dire('console.ecran.fiche.fa.du_au', { debut: jourCourt(x.debut), fin: jourCourt(x.fin) }))}</span>
                  <span>{maj(selon(x.dossiers, `${K}.ab.payants`))}{x.rattrapes ? `, ${selon(x.rattrapes, `${K}.fa.rattrapes`)}` : ''} · {dire('console.ecran.fiche.fa.ht_de', { montant: montant(x.montantHt) })}</span>
                  {x.echeance && attend ? <span>{maj(dire('console.ecran.fiche.fa.avant_le', { jour: jourCourt(x.echeance) }))}</span> : null}
                  {x.payeeLe ? <span>{maj(dire(`${K}.ab.payee`, { le: jourCourt(jourDe(x.payeeLe)) }))}</span> : null}
                </div>
                <div className="c-fa-combien">{x.net ? <b data-donnee>{montant(x.net)}</b> : null}
                  {x.reste && attend && x.reste !== x.net ? <span>{dire('console.ecran.fiche.fa.reste_de', { montant: montant(x.reste) })}</span> : null}</div>
                {x.etat !== 'supprimee' && ed?.aMoi ? <div className="c-fa-gestes"><Lien petit ailleurs href={x.ecran}>{titre(x.etat === 'a_emettre' ? 'console.ecran.fiche.fa.emettre' : 'console.ecran.fiche.fa.ouvrir')}</Lien></div> : null}
              </li>
            );
          })}
        </ul>
      ) : <Vide icone="info">{phrase(`${K}.ab.aucune`)}</Vide>}
    </section>
  );
}

// ── Son équipe ─────────────────────────────────────────────────────────────────────────────────────────────────
function SonEquipe({ c }: { c: Donnees }) {
  const f = feuilleter(c.collaborateurs, useFeuillets());
  return (
    <section className="c-carte" aria-labelledby="cab-equipe">
      <div className="c-carte-tete">
        <div>
          <h2 id="cab-equipe">{titre(`${K}.collaborateurs`)}</h2>
          <p className="c-carte-sous">{phrase(`${K}.collaborateurs_sous`)}</p>
        </div>
      </div>
      {c.collaborateurs.length ? null : <p className="c-attente">{phrase(`${K}.collaborateurs_vide`)}</p>}
      <ul className="c-personnes">
        {f.vus.map((m) => (
          <li key={m.email}>
            <Avatar nom={m.nom} />
            <div className="c-texte">
              <b data-donnee>{m.nom}</b>
              <a href={`mailto:${m.email}`} data-donnee>{m.email}</a>
              <span>{m.roles.map((r) => dire(`role.${r}`)).join(', ')} · {dire(`${K}.equipe_depuis`, { le: jourCourt(jourDe(m.depuis)) })}</span>
              <span>{titre(m.derniereConnexion ? 'console.ecran.fiche.connecte' : 'console.ecran.fiche.jamais_connecte', m.derniereConnexion ? { quand: quand(m.derniereConnexion, c.aujourdhui) } : {})}</span>
            </div>
          </li>
        ))}
      </ul>
      {f.pied}
    </section>
  );
}

// ── Son abonnement, en détail ──────────────────────────────────────────────────────────────────────────────────
// Sa règle à côté de celle de tout le monde, chacune avec le geste qui la change ; puis sa facture, et ce qui la retarde ou l'arrête.
function SonAbonnement({ c, a, permis, faire }: { c: Donnees; a: AbonnementCabinet; permis: readonly GesteCabinet[]; faire: (g: GesteCabinet) => void }) {
  const p = c.test ? null : a.prochaine, faveurs = sesFaveurs(a.faveur ?? {});
  const saFacture = (['delai', 'reporter', 'reporter-retirer', 'offrir', 'retirer-offert', 'reprendre', 'suspendre'] as const).filter((g) => permis.includes(g));
  return (
    <>
      <section className="c-carte" aria-labelledby="cab-regles">
        <div className="c-carte-tete"><div><h2 id="cab-regles">{titre(`${K}.regle.titre`)}</h2><p className="c-carte-sous">{phrase(`${K}.regle.sous`)}</p></div></div>
        <ul className="c-cab-regles">
          {sesRegles(a.faveur ?? {}, a.regles).map((r) => (
            <li key={r.cle}>
              <div><span>{titre(`${K}.regle.${r.cle}`)}</span><b data-donnee>{r.lui}</b>
                <span>{!r.sienne ? phrase(`${K}.regle.de_tous`) : <>{phrase(r.jusquAu ? `${K}.regle.sienne_jusqu` : `${K}.regle.sienne`, { le: jourCourt(r.jusquAu) })} <span className="c-cab-tous">{phrase(`${K}.regle.a_tous`, { tous: r.tous })}</span></>}</span></div>
              {permis.includes(r.cle) ? <span className="c-cab-gestes">{permis.includes(`${r.cle}-retirer`) ? <Bouton petit ton="discret" etiquette={titre(`${K}.gc.${r.cle}-retirer.titre`)} onClick={() => faire(`${r.cle}-retirer`)}>{titre(`${K}.regle.revenir`)}</Bouton> : null}
                <Bouton petit etiquette={titre(`${K}.gc.${r.cle}.titre`)} onClick={() => faire(r.cle)}>{titre(`${K}.regle.changer`)}</Bouton></span> : null}
            </li>
          ))}
        </ul>
      </section>
      <section className="c-carte" aria-labelledby="cab-abonnement">
        <div className="c-carte-tete"><div><h2 id="cab-abonnement">{titre(`${K}.regle.facture`)}</h2></div></div>
        <div className="c-cab-ab-corps">
          {a.refus && !c.test ? <Alerte ton="danger">{phrase(`${K}.ab.refus`, { motif: dansLaPhrase(a.refus) })}</Alerte> : null}
          {c.test ? <p>{phrase(`${K}.ab.ligne.test`)}</p> : null}
          {a.depuis ? <p>{phrase(`${K}.ab.depuis`, { le: jourCourt(a.depuis) })}</p> : a.payants === 0 && !faveurs.length && !c.test ? <p>{phrase(`${K}.ab.pas_encore`)}</p> : null}
          {p && p.totalHt !== '0' ? <p>{phrase(a.etat.etat === 'a_facturer' ? (c.sansEditeur ? `${K}.ab.due_sans_editeur` : `${K}.ab.due`) : p.plafonne ? `${K}.ab.prochaine_plafond` : `${K}.ab.prochaine`, { le: jourCourt(p.debut), montant: montant(enDinars(p.totalHt)) })}</p> : null}
          {faveurs.map((t) => <p key={t}>{t}</p>)}
        </div>
        {permis.length ? <div className="c-cab-gestes" role="group" aria-label={titre(`${K}.fv.gestes`)}>{saFacture.map((g) => <Bouton key={g} petit ton={g === 'suspendre' ? 'danger' : 'secondaire'} onClick={() => faire(g)}>{titre(`${K}.gc.${g}.bouton`)}</Bouton>)}</div> : <p className="c-fc-note">{phrase(`${K}.fv.direction`)}</p>}
      </section>
    </>
  );
}

// Un geste sur l'abonnement de ce cabinet : ce qu'il change (dit avant), sa valeur ou sa date quand il en demande, et le
// motif. La base vérifie tout ; un refus se lit dans la fenêtre.
const AVEC_VALEUR: readonly GesteCabinet[] = ['gratuits', 'prix', 'plafond'];
const AVEC_DATE: readonly GesteCabinet[] = ['gratuits', 'offrir', 'delai', 'reporter'];
const DATE_OBLIGEE: readonly GesteCabinet[] = ['delai', 'reporter'];
function FenetreGeste({ geste, cabinet, nom, regles, aujourdhui, fermer, fait }: { geste: GesteCabinet; cabinet: string; nom: string; regles: Regles; aujourdhui: string; fermer: () => void; fait: () => void }) {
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
  const tous = regles;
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
