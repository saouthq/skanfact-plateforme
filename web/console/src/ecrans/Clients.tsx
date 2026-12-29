// La liste des clients (serveur/console/routes.ts, GET /console/entreprises ; le dessin du 25/12/2026 ; docs/console.md § 1.390.478) : une ligne par organisation, le
// plus urgent en haut. Un seul rang d'onglets (où ils en sont, qui demande un geste), une ligne d'outils, puis les clients. Chaque onglet porte le compte de la
// liste qu'il ouvre, par la MÊME fonction (C3) ; la recherche porte sur le nom, le matricule, l'organisation, le propriétaire et le cabinet, sans accents ni casse.
// La direction choisit plusieurs clients, d'une page à l'autre, et leur fait le même geste (Lots.tsx). Jamais le contenu d'un dossier : des comptes, un état, une
// date, un montant.
import { useEffect, useRef, useState } from 'react';
import { CATEGORIES, type Categorie } from '../abonnement.ts';
import { poserAdresse } from '../adresses.ts';
import { montant } from '../argent.ts';
import { useApi, useConsole, useLecture } from '../contexte.ts';
import { dire, maj, phrase, selon, titre } from '../langue.ts';
import { AUTRES_VUES, nDeLOnglet, numerosDePages, ONGLETS, ongletDe, SANS_ENTREPRISE, VUES, type LigneOrg, type Onglet, type VueClients } from '../liste.ts';
import { LOT_MAX } from '../lots.ts';
import { heureDe, jourCourt, jourDe, moisEnMots } from '../temps.ts';
import { Alerte, Bouton, Dialogue, Icone, MenuLigne, Puce, toast, Vide } from '../ui.tsx';
import { Demander } from './AccesDossier.tsx';
import { lienDe, LigneDeLaListe, type Suivi } from './ClientsLigne.tsx';
import { Comptes } from './Comptes.tsx';
import { contexteDe, EcrireAuContact, NoterAppel, type Contexte } from './Echanges.tsx';
import { RangerTest, type ARanger } from './Essai.tsx';
import { FenetreExport } from './ExporterClients.tsx';
import { GesteDuMenu, type Geste } from './Fiche.tsx';
import { BarreDuLot, FenetreDuLot, type Choisi, type Equipier, type FaireSurPlusieurs } from './Lots.tsx';

export const TRIS = ['urgence', 'echeance', 'par_an', 'usage', 'nom', 'vu'] as const;
type Tri = typeof TRIS[number];
// Les filtres de la ligne d'outils (serveur/console/clients.ts) : le type d'organisation, l'offre, le cabinet.
const TYPES = ['seules', 'groupes', 'tenues', 'cabinets'] as const;
// « Sans cabinet » : ni un cabinet qui tient son dossier, ni un cabinet par qui elle est venue (serveur : SANS_CABINET).
const SANS_CABINET = '__aucun';
const OFFRES = ['essentiel', 'complet', 'aucune'] as const;
type TypeClient = typeof TYPES[number];
type OffreClient = typeof OFFRES[number];
type Liste = {
  aujourdhui: string; total: number; vue: VueClients; tri: Tri; vues: Record<VueClients, number>; comptes: Record<Categorie, number>;
  options: { type: Record<TypeClient, number>; offre: Record<OffreClient, number>; cabinet: { nom: string; n: number }[]; sansCabinet: number };
  parAn: { montantHt: string; abonnements: number }; lignes: LigneOrg[]; suite: number | null;
  // Les entreprises de toute la sélection, cent au plus : « choisir les 55 de la liste » ne demande pas de tourner les pages.
  choisissables: Choisi[];
  // Combien de personnes inscrites n'ont pas d'entreprise (0329), avec ce qu'on cherche : l'onglet les compte par la fonction de sa liste.
  sansEntreprise?: number;
  // L'instant du calcul que l'équipe partage (C65) : la liste dit de quand datent ses chiffres.
  calculeLe: string;
};
type Suivis = { suivis: { client: string; par: Suivi[] }[]; equipe: Equipier[] };
// Combien de lignes par page : 25 d'abord (la maquette), au choix 50 ou 100.
const TAILLES = [25, 50, 100] as const;
const K = 'console.ecran.lc', C = 'console.ecran.clients';

type VueDeLaPage = VueClients | 'comptes';
const vueDe = (v: string | null): VueDeLaPage => (v === 'comptes' || VUES.includes(v as VueClients) ? v as VueDeLaPage : 'tout');
const triDe = (t: string | null): Tri => (TRIS.includes(t as Tri) ? t as Tri : 'urgence');
const typeDe = (t: string | null): TypeClient | null => (TYPES.includes(t as TypeClient) ? t as TypeClient : null);
const offreDe = (o: string | null): OffreClient | null => (OFFRES.includes(o as OffreClient) ? o as OffreClient : null);
const etatDe = (e: string | null): Categorie | null => (CATEGORIES.includes(e as Categorie) ? e as Categorie : null);

// La fiche de la seule organisation qui répond à une sélection, ou rien (1.87.10) : « Entrée » dans une recherche l'ouvre,
// celle de Clients comme celle de l'accueil. La question part au serveur : la liste à l'écran peut être encore celle d'avant.
export async function laSeuleFiche(api: ReturnType<typeof useApi>, selection: Record<string, string>): Promise<string | null> {
  try {
    const r = await api<Liste>('GET', `/console/entreprises?${new URLSearchParams({ ...selection, limite: '2', debut: '0' }).toString()}`);
    const seule = r && r.statut === 200 && r.corps.total === 1 ? r.corps.lignes[0] : undefined;
    return seule ? lienDe(seule) : null;
  } catch { return null; }
}

// La liste des organisations rangées avec les tests : qui, quand, pourquoi, et « Remettre dans la liste ».
function OrganisationsTest({ fermer, remettre }: { fermer: () => void; remettre: (c: ARanger) => void }) {
  const [l] = useLecture<{ organisations: { id: string; sorte?: 'entreprise' | 'cabinet' | 'compte'; nom: string; email?: string; motif: string; le: string; par: string | null }[] }>('/console/organisations-test');
  const liste = l.etat === 'lu' ? l.donnees.organisations : null;
  return (
    <Dialogue titre={titre('console.ecran.clients.te.liste_titre')} fermer={fermer}
      pied={<Bouton ferme onClick={fermer}>{titre('console.ecran.fermer')}</Bouton>}>
      {l.etat === 'panne' ? <Alerte ton="danger">{l.texte}</Alerte> : !liste ? <p className="c-vide">{titre('console.ecran.lecture')}</p>
        : liste.length === 0 ? <p>{phrase('console.ecran.clients.te.liste_vide')}</p>
          : <ul className="c-te-liste">{liste.map((o) => (
            <li key={o.id}>
              <span><b data-donnee>{o.nom}</b>{o.sorte === 'cabinet' || o.sorte === 'compte' ? <> <Puce ton="hors">{dire(`console.ecran.clients.te.${o.sorte}`)}</Puce></> : null}{o.email ? <span className="c-sous" data-donnee>{o.email}</span> : null}<span className="c-sous" data-donnee>{dire('console.ecran.clients.te.ligne', { le: jourCourt(jourDe(o.le)), par: o.par ?? '—', motif: o.motif })}</span></span>
              <Bouton petit onClick={() => remettre({ id: o.id, nom: o.nom, sorte: o.sorte ?? 'entreprise' })}>{titre('console.ecran.clients.te.bouton_remettre')}</Bouton>
            </li>))}</ul>}
    </Dialogue>
  );
}

// Un onglet : son nom et son compte. Au survol, ce qu'il range.
function UnOnglet({ o, n, choisi, choisir }: { o: Onglet; n: number | null; choisi: boolean; choisir: () => void }) {
  return (
    <button type="button" className="c-lc-onglet" data-onglet={o.cle} aria-pressed={choisi} onClick={choisir} title={phrase(`${K}.onglet_sous.${o.cle}`)}>
      {titre(`${K}.onglet.${o.cle}`)} <b>{n ?? '·'}</b>
    </button>
  );
}

// Les clients choisis restent choisis quand on ouvre une fiche et qu'on revient, d'une page à l'autre, d'un filtre à l'autre ; pas d'une personne à l'autre.
const MEMOIRE: { qui: string; choisis: ReadonlyMap<string, Choisi> } = { qui: '', choisis: new Map() };

export function Clients({ etat: etatDemande, q: qDemande, nouvelles: nouvellesDemande, vue: vueDemandee, tri: triDemande, type: typeDemande, offre: offreDemandee, cabinet: cabinetDemande, tour }:
  { etat: string | null; q: string; nouvelles: boolean; vue: string | null; tri: string | null; type: string | null; offre: string | null; cabinet: string | null; tour: number }) {
  const { moi } = useConsole();
  const [q, setQ] = useState(qDemande);
  const [qLue, setQLue] = useState(qDemande);
  const [vue, setVue] = useState<VueDeLaPage>(vueDe(vueDemandee));
  const [tri, setTri] = useState<Tri>(triDe(triDemande));
  const [etat, setEtat] = useState<Categorie | null>(etatDe(etatDemande));
  const [debut, setDebut] = useState(0);
  const [taille, setTaille] = useState<number>(TAILLES[0]);
  // Les seules inscrites de la semaine : la liste que compte la tuile « Inscriptions » du tableau du matin.
  const [nouvelles, setNouvelles] = useState(nouvellesDemande);
  const [type, setType] = useState<TypeClient | null>(typeDe(typeDemande));
  const [offre, setOffre] = useState<OffreClient | null>(offreDe(offreDemandee));
  const [cabinet, setCabinet] = useState<string | null>(cabinetDemande || null);
  // Au téléphone, les filtres et l'ordre se rangent derrière un bouton : les clients d'abord.
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [exporter, setExporter] = useState<'liste' | 'choisis' | null>(null);
  // Le geste choisi dans le menu d'une ligne, et la demande d'accès à un dossier : leur fenêtre s'ouvre sur la liste.
  const [geste, setGeste] = useState<{ id: string; geste: Geste } | null>(null);
  const [acces, setAcces] = useState<{ id: string; nom: string } | null>(null);
  // Nos échanges, depuis le menu d'une ligne (0110) : noter un appel, écrire au contact.
  const [appel, setAppel] = useState<{ id: string; nom: string } | null>(null);
  const [ecrire, setEcrire] = useState<{ client: { id: string; nom: string }; contexte: Contexte } | null>(null);
  const [test, setTest] = useState<{ client: ARanger; remettre: boolean } | null>(null);
  const [voirTests, setVoirTests] = useState(false);
  // Un compte rangé, ou remis : « Sans entreprise » se relit.
  const [tourComptes, setTourComptes] = useState(0);
  // Plusieurs clients à la fois : qui est choisi, et le geste qu'on leur fait.
  const [choisis, poserChoisis] = useState<ReadonlyMap<string, Choisi>>(() => (MEMOIRE.qui === moi.utilisateur ? MEMOIRE.choisis : new Map()));
  const [surPlusieurs, setSurPlusieurs] = useState<Exclude<FaireSurPlusieurs, 'exporter'> | null>(null);
  const dernierCoche = useRef<string | null>(null);

  // Une recherche lancée d'ailleurs (la barre du haut, un chiffre du tableau du matin) remplace celle-ci ; et l'entrée
  // « Clients » du menu remet la liste entière, même quand on y est (1.383.3, CONSOLE-17) : chaque arrivée compte (`tour`).
  useEffect(() => {
    setQ(qDemande); setQLue(qDemande); setDebut(0); setNouvelles(nouvellesDemande);
    setEtat(etatDe(etatDemande)); setVue(vueDe(vueDemandee)); setTri(triDe(triDemande));
    setType(typeDe(typeDemande)); setOffre(offreDe(offreDemandee)); setCabinet(cabinetDemande || null);
  }, [qDemande, etatDemande, nouvellesDemande, vueDemandee, triDemande, typeDemande, offreDemandee, cabinetDemande, tour]);
  // La frappe se lit après un temps de pause, et l'adresse suit (elle se recopie, elle se garde en favori).
  useEffect(() => {
    const t = setTimeout(() => { if (q.trim() !== qLue) { setQLue(q.trim()); setDebut(0); } }, 300);
    return () => clearTimeout(t);
  }, [q, qLue]);
  // La sélection, telle que l'adresse la garde et que l'export la reprend : ce qui s'exporte est ce qui se voit.
  const selection: Record<string, string> = Object.fromEntries(([['nouvelles', nouvelles ? '1' : ''], ['vue', vue !== 'tout' ? vue : ''], ['etat', etat ?? ''],
    ['q', qLue], ['type', type ?? ''], ['offre', offre ?? ''], ['cabinet', cabinet ?? ''], ['tri', tri !== 'urgence' ? tri : '']] as [string, string][]).filter(([, v]) => v !== ''));
  const cleSelection = new URLSearchParams(selection).toString();
  useEffect(() => { poserAdresse(`#/clients${cleSelection ? `?${cleSelection}` : ''}`); }, [cleSelection]);

  // « Sans entreprise » se lit à part ; la liste, elle, reste entière dessous : ses onglets gardent leurs comptes.
  const inscrits = vue === 'comptes';
  const p = new URLSearchParams(inscrits ? { limite: '1', debut: '0', ...(qLue ? { q: qLue } : {}) } : { limite: String(taille), debut: String(debut), ...selection });
  const [l, relire] = useLecture<Liste>(`/console/entreprises?${p.toString()}`, 'clients');
  // Qui s'occupe de chacun se lit à côté : la liste n'attend pas, et ces visages ont leur colonne, vide ou non.
  const [ls, relireSuivis] = useLecture<Suivis>('/console/suivis');
  const lu = l.etat === 'lu' ? l.donnees : null;
  const equipe = ls.etat === 'lu' ? ls.donnees.equipe : [], suivis = new Map((ls.etat === 'lu' ? ls.donnees.suivis : []).map((x) => [x.client, x.par]));
  // « Actualiser » (C65) : le serveur refait le calcul que l'équipe partage, puis la liste se relit sur lui.
  const apiActualiser = useApi();
  const [actualise, setActualise] = useState(false);
  const actualiser = async () => {
    setActualise(true);
    try { await apiActualiser('GET', `/console/entreprises?${p.toString()}&frais=1`); } catch { /* la relecture dit la panne */ } finally { setActualise(false); relire(); relireSuivis(); }
  };
  const aujourdhui = lu?.aujourdhui ?? moi.aujourdhui;
  // « Entrée » dans la recherche (1.87.10) : une seule organisation trouvée, sa fiche s'ouvre. Au clavier, elle était à
  // quinze tabulations (Ctrl K, le nom, puis tous les filtres). La question part tout de suite, avec la sélection telle
  // qu'elle sera (la frappe pas encore lue comprise) : la liste à l'écran peut être encore celle d'avant.
  const entree = async () => {
    const cherche = q.trim();
    if (!cherche) return;
    if (cherche !== qLue) { setQLue(cherche); setDebut(0); }
    if (inscrits) return;
    const lien = await laSeuleFiche(apiActualiser, { ...selection, q: cherche });
    if (lien) location.hash = lien;
  };
  // Un onglet pose un état ou une vue, jamais les deux : il ouvre toute la liste qu'il compte.
  const onglet = ongletDe(vue, etat), choisirOnglet = (o: Onglet) => {
    setVue(o.vue); setEtat(o.etat); setDebut(0);
    // Les filtres de la liste ne disent rien d'une personne sans entreprise : ils ne restent pas posés, invisibles.
    if (o.vue === 'comptes') { setType(null); setOffre(null); setCabinet(null); setNouvelles(false); }
  };
  const ailleurs = AUTRES_VUES.find((o) => o.cle === onglet.cle) ?? null;
  // Au téléphone, les onglets défilent du doigt : celui qu'on lit se voit, même quand on y arrive d'ailleurs.
  const rang = useRef<HTMLDivElement>(null), affiche = lu !== null;
  useEffect(() => {
    const r = rang.current, b = r?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (r && b) r.scrollLeft = Math.max(0, b.offsetLeft - r.offsetLeft - 48);
  }, [onglet.cle, affiche]);
  // Tout ce qui resserre un onglet se défait d'un geste : la recherche, les filtres, les inscrites de la semaine. L'onglet seul n'est pas un filtre : « Tous » est à côté.
  const deux = vue !== 'tout' && etat !== null, filtre = !!(qLue || type || offre || cabinet || deux || nouvelles), nFiltres = [type, offre, cabinet].filter(Boolean).length;
  const toutEffacer = () => { setQ(''); setQLue(''); setType(null); setOffre(null); setCabinet(null); setEtat(null); setVue('tout'); setNouvelles(false); setDebut(0); };
  const direction = moi.role === 'direction';
  const page = Math.floor(debut / taille) + 1;
  const pages = lu ? Math.max(1, Math.ceil(lu.total / taille)) : 1;
  const allerA = (n: number) => setDebut((Math.min(Math.max(n, 1), pages) - 1) * taille);
  // Une aide sous les onglets quand une vue demande un mot de plus (la maquette Clients) : ce qu'on y fait, et pourquoi.
  const aide = vue === 'silencieux' || vue === 'tenus' || vue === 'arrivees' || vue === 'a_risque' ? phrase(`${C}.aide.${vue}`) : null;
  // Ce que ce rôle ne fait pas depuis le menu, et qui le fait (le support prolonge un essai, une fois).
  const reserve = direction ? null : phrase(`${C}.m.reserve`);
  const relireTout = () => { relire(); relireSuivis(); };

  // ── Choisir plusieurs clients ────────────────────────────────────────────────────────────────────────
  const changerChoisis = (m: ReadonlyMap<string, Choisi>) => { MEMOIRE.qui = moi.utilisateur; MEMOIRE.choisis = m; poserChoisis(m); };
  const siens = (o: LigneOrg): Choisi[] => o.societes.map((e) => ({ id: e.id, nom: e.raisonSociale }));
  const estChoisi = (o: LigneOrg) => o.societes.length > 0 && o.societes.every((e) => choisis.has(e.id));
  const ajouter = (liste: readonly Choisi[]) => {
    const m = new Map(choisis);
    for (const c of liste) if (m.size < LOT_MAX) m.set(c.id, c);
    if (liste.some((c) => !m.has(c.id))) toast(phrase(`${K}.cent_au_plus`), true);
    changerChoisis(m);
  };
  const enlever = (liste: readonly Choisi[]) => { const m = new Map(choisis); for (const c of liste) m.delete(c.id); changerChoisis(m); };
  const lignes = lu?.lignes ?? [], cochables = lignes.filter((o) => o.societes.length > 0), laPage = cochables.flatMap(siens);
  // Avec Maj, toutes les lignes depuis la dernière cochée : comme dans une boîte aux lettres.
  const cocher = (o: LigneOrg, etendre: boolean) => {
    const i = cochables.findIndex((x) => x.id === dernierCoche.current), j = cochables.indexOf(o), la = estChoisi(o);
    dernierCoche.current = o.id;
    const suite = etendre && i >= 0 && i !== j ? cochables.slice(Math.min(i, j), Math.max(i, j) + 1) : [o];
    (la ? enlever : ajouter)(suite.flatMap(siens));
  };
  const nPage = laPage.filter((c) => choisis.has(c.id)).length, tousDeLaPage = laPage.length > 0 && nPage === laPage.length;
  const autresPages = (lu?.choisissables ?? []).filter((c) => !choisis.has(c.id)).length;
  const surTous = (g: FaireSurPlusieurs) => (g === 'exporter' ? setExporter('choisis') : setSurPlusieurs(g));

  return (
    <div className="c-lc">
      <header className="c-entete c-au-tete">
        <div className="c-entete-texte">
          <h1>{titre(`${C}.titre`)}</h1>
          <p className="c-entete-sous c-liste-resume">
            {lu && inscrits ? <b>{maj(selon(lu.sansEntreprise ?? 0, 'console.ecran.cs.resume'))}</b> : lu ? <><b>{maj(selon(lu.total, `${C}.resume_tout`))}</b>{lu.total ? <>{selon(lu.parAn.abonnements, `${K}.dont`)}{lu.parAn.abonnements ? <> <b data-donnee>{montant(lu.parAn.montantHt)}</b> {dire(`${C}.par_an_fin`)}</> : null}</> : null}</>
              : titre('console.ecran.lecture')}
          </p>
        </div>
        {direction && !inscrits && lu && lu.total > 0 ? <div className="c-entete-actions"><Bouton icone="telecharger" onClick={() => setExporter('liste')}>{titre(`${K}.exporter`)}</Bouton></div> : null}
      </header>
      <div className="c-lc-onglets">
        <div ref={rang} className="c-lc-rang" role="group" aria-label={titre(`${K}.onglets`)}>
          {ONGLETS.map((o) => <UnOnglet key={o.cle} o={o} n={lu ? nDeLOnglet(o, lu) : null} choisi={onglet.cle === o.cle} choisir={() => choisirOnglet(o)} />)}
          {ailleurs ? <UnOnglet o={ailleurs} n={lu ? nDeLOnglet(ailleurs, lu) : null} choisi choisir={() => choisirOnglet(ailleurs)} /> : null}
          {/* Personne n'en est là : l'onglet ne se montre pas. */}
          {inscrits || (lu && nDeLOnglet(SANS_ENTREPRISE, lu) > 0) ? <UnOnglet o={SANS_ENTREPRISE} n={lu ? nDeLOnglet(SANS_ENTREPRISE, lu) : null} choisi={inscrits} choisir={() => choisirOnglet(SANS_ENTREPRISE)} /> : null}
        </div>
        <MenuLigne etiquette={titre(`${K}.autres_vues`)} classe="c-lc-plus" bouton={<>{titre(`${K}.plus`)}<Icone nom="bas" taille={16} /></>}
          actions={AUTRES_VUES.map((o) => ({ titre: `${titre(`${K}.onglet.${o.cle}`)}${lu ? ` (${nDeLOnglet(o, lu)})` : ''}`, sous: phrase(`${K}.onglet_sous.${o.cle}`), faire: () => choisirOnglet(o) }))} />
      </div>
      <div className="c-lc-outils c-liste-outils" role="group" aria-label={titre(`${C}.filtres`)} {...(filtresOuverts ? { 'data-ouvert': '' } : {})}>
        <label className="c-recherche">
          <span className="c-cache">{titre('console.ecran.chercher_label')}</span>
          <Icone nom="chercher" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void entree(); }} placeholder={titre(inscrits ? 'console.ecran.cs.chercher' : `${C}.chercher`)} />
        </label>
        {inscrits ? null : <><button type="button" className="c-btn c-lc-filtrer" aria-expanded={filtresOuverts} onClick={() => setFiltresOuverts(!filtresOuverts)}><Icone nom="reglages" taille={16} />{titre(`${K}.filtrer`)}{nFiltres ? <b>{nFiltres}</b> : null}</button>
        <div className="c-lc-filtres">
          <label>
            <span className="c-cache">{titre(`${C}.filtre.type`)}</span>
            <select className="c-select" value={type ?? ''} onChange={(e) => { setType(typeDe(e.target.value)); setDebut(0); }}>
              <option value="">{titre(`${C}.type.tous`)}</option>
              {TYPES.map((t) => <option key={t} value={t}>{`${titre(`${C}.type.${t}`)} (${lu ? lu.options.type[t] : '·'})`}</option>)}
            </select>
          </label>
          <label>
            <span className="c-cache">{titre(`${C}.filtre.offre`)}</span>
            <select className="c-select" value={offre ?? ''} onChange={(e) => { setOffre(offreDe(e.target.value)); setDebut(0); }}>
              <option value="">{titre(`${C}.offre.toutes`)}</option>
              {OFFRES.map((o) => <option key={o} value={o}>{`${titre(`${C}.offre.${o}`)} (${lu ? lu.options.offre[o] : '·'})`}</option>)}
            </select>
          </label>
          <label>
            <span className="c-cache">{titre(`${C}.filtre.cabinet`)}</span>
            <select className="c-select" value={cabinet ?? ''} onChange={(e) => { setCabinet(e.target.value || null); setDebut(0); }}>
              <option value="">{titre(`${C}.cabinet.tous`)}</option>
              <option value={SANS_CABINET}>{`${titre(`${C}.cabinet.aucun`)} (${lu ? lu.options.sansCabinet : '·'})`}</option>
              {/* Le cabinet choisi reste dans la liste même quand la sélection ne le montre plus : on voit ce qu'on a choisi. */}
              {[...(lu?.options.cabinet ?? []), ...(cabinet && cabinet !== SANS_CABINET && !lu?.options.cabinet.some((c) => c.nom === cabinet) ? [{ nom: cabinet, n: 0 }] : [])]
                .map((c) => <option key={c.nom} value={c.nom} data-donnee>{`${c.nom} (${c.n})`}</option>)}
            </select>
          </label>
          <label className="c-tri">
            <span className="c-cache">{titre(`${C}.trier`)}</span>
            <select className="c-select" value={tri} onChange={(e) => { setTri(triDe(e.target.value)); setDebut(0); }}>
              {TRIS.map((t) => <option key={t} value={t}>{titre(`${C}.tri.${t}`)}</option>)}
            </select>
          </label>
        </div></>}
      </div>
      {filtre && !inscrits ? (
        <div className="c-lc-poses">
          {nouvelles ? <span className="c-filtre-actif">{titre(`${C}.nouvelles`)}<button type="button" aria-label={titre(`${C}.retirer_filtre`)} title={titre(`${C}.retirer_filtre`)} onClick={() => { setNouvelles(false); setDebut(0); }}><Icone nom="croix" taille={15} /></button></span> : null}
          {deux ? <span className="c-filtre-actif">{titre(`${K}.onglet.${etat}`)}<button type="button" aria-label={titre(`${C}.retirer_filtre`)} title={titre(`${C}.retirer_filtre`)} onClick={() => { setEtat(null); setDebut(0); }}><Icone nom="croix" taille={15} /></button></span> : null}
          <Bouton ton="discret" petit icone="croix" onClick={toutEffacer}>{titre(`${C}.effacer_filtres`)}</Bouton>
        </div>
      ) : null}
      {aide ? <p className="c-lc-aide"><Icone nom="info" taille={16} /><span>{aide}</span></p> : null}
      {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
      {inscrits ? <Comptes q={qLue} effacer={() => { setQ(''); setQLue(''); }} direction={direction} tour={tourComptes} ranger={(c) => setTest({ client: c, remettre: false })} />
        : !lu ? (l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null)
        : lu.total === 0 ? (
          // Rien du tout, rien qui réponde à la recherche ou aux inscrites de la semaine ; sinon c'est l'onglet choisi qui est vide, et il le dit avec le geste
          // qui rend toute la liste.
          lu.vues.tout === 0 ? (
            !qLue && !nouvelles ? <Vide icone="clients">{phrase(type || offre || cabinet ? `${C}.rien_filtre` : `${C}.vide`)}</Vide>
              : qLue ? <Vide icone="chercher"><span>{phrase(`${C}.rien_trouve`)}</span> <Bouton ton="discret" petit onClick={() => setQ('')}>{titre(`${C}.effacer`)}</Bouton></Vide>
                : <Vide icone="clients">{phrase(`${C}.aucune_nouvelle`)}</Vide>
          ) : vue !== 'tout' && !etat ? (
            <Vide icone="clients"><span>{phrase(`${C}.vue_vide.${vue}`)}</span> <Bouton ton="discret" petit onClick={toutEffacer}>{titre(`${C}.voir_tout`)}</Bouton></Vide>
          ) : <Vide icone="clients"><span>{phrase(`${C}.aucune_dans_etat`)}</span> <Bouton ton="discret" petit onClick={toutEffacer}>{titre(`${C}.voir_tout`)}</Bouton></Vide>
        ) : (
          <>
            <table className="c-table-clients" {...(vue === 'arrivees' || vue === 'a_risque' ? { 'data-vue': vue } : vue === 'tenus' ? { 'data-tenus': '' } : {})}>
              <thead>
                <tr>
                  {direction ? (
                    <th scope="col" className="c-lc-coche">
                      <label><input type="checkbox" checked={tousDeLaPage} ref={(x) => { if (x) x.indeterminate = nPage > 0 && !tousDeLaPage; }} disabled={!laPage.length} aria-label={titre(`${K}.choisir_page`)}
                        onChange={() => (tousDeLaPage ? enlever(laPage) : ajouter(laPage))} /></label>
                    </th>
                  ) : null}
                  <th scope="col">{titre(`${K}.colonne.client`)}</th>
                  <th scope="col">{titre(`${C}.colonne.etat`)}</th>
                  <th scope="col">{titre(`${C}.colonne.abonnement`)}</th>
                  <th scope="col">{titre(`${C}.colonne.echeance`)}</th>
                  <th scope="col" className="c-droite">{titre(`${C}.colonne.par_an`)}</th>
                  <th scope="col">{titre(vue === 'arrivees' ? `${C}.colonne.arrivee` : vue === 'a_risque' ? `${C}.colonne.risque` : `${K}.colonne.pieces`, { mois: moisEnMots(aujourdhui.slice(0, 7), false) })}</th>
                  <th scope="col">{titre(`${K}.colonne.vu`)}</th>
                  <th scope="col">{titre(`${K}.colonne.suivi`)}</th>
                  <th scope="col"><span className="c-cache">{titre(`${K}.colonne.gestes`)}</span></th>
                </tr>
              </thead>
              <tbody>
                {tousDeLaPage && autresPages > 0 ? (
                  <tr className="c-lc-tous"><td colSpan={10}>
                    {maj(selon(choisis.size, `${K}.page_choisie`))} <button type="button" className="c-lien-bouton" onClick={() => ajouter(lu.choisissables)}>{titre(lu.choisissables.length < LOT_MAX ? `${K}.choisir_tous` : `${K}.choisir_cent`, { n: lu.choisissables.length })}</button>
                  </td></tr>
                ) : null}
                {lignes.map((o) => <LigneDeLaListe key={o.id} o={o} aujourdhui={aujourdhui} role={moi.role} reserve={reserve} vue={vue === 'arrivees' || vue === 'a_risque' ? vue : null} equipe={equipe}
                  suivi={[...new Map(o.societes.flatMap((e) => suivis.get(e.id) ?? []).map((x) => [x.id, x])).values()]}
                  choix={direction && o.societes.length ? { la: estChoisi(o), changer: (etendre) => cocher(o, etendre) } : null}
                  faireDuMenu={(x) => ({ geste: (g) => setGeste({ id: x.id, geste: g }), acces: () => setAcces({ id: x.id, nom: x.raisonSociale }),
                    appel: () => setAppel({ id: x.id, nom: x.raisonSociale }), test: () => setTest({ client: { id: x.id, nom: x.raisonSociale, sorte: 'entreprise', pieces: x.pieces }, remettre: false }),
                    ecrire: () => setEcrire({ client: { id: x.id, nom: x.raisonSociale }, contexte: contexteDe(x.etat) }) })}
                  rangerCabinet={(c) => setTest({ client: c, remettre: false })} />)}
              </tbody>
            </table>
            <nav className="c-lc-pied" aria-label={titre(`${C}.pages`)}>
              <span className="c-cl-taille">
                {maj(dire(`${C}.resume`, { debut: debut + 1, fin: debut + lignes.length, total: lu.total }))}
                <label>
                  <span className="c-cache">{dire(`${C}.par_page`)}</span>
                  <select className="c-select" value={taille} onChange={(e) => { setTaille(Number(e.target.value)); setDebut(0); }}>
                    {TAILLES.map((t) => <option key={t} value={t}>{titre(`${K}.par_page`, { n: t })}</option>)}
                  </select>
                </label>
              </span>
              {pages > 1 ? (
                <span className="c-liste-pied-boutons">
                  <Bouton petit desactive={page <= 1} onClick={() => allerA(page - 1)}>{titre(`${C}.precedente`)}</Bouton>
                  {numerosDePages(page, pages).map((x, i) => (x === null ? <span key={`s${i}`} className="c-cl-saut" aria-hidden="true">…</span> : (
                    <button key={x} type="button" className="c-cl-num" aria-current={x === page ? 'page' : undefined}
                      aria-label={titre(`${C}.aller_page`, { n: x })} onClick={() => allerA(x)}>{x}</button>
                  )))}
                  <Bouton petit desactive={page >= pages} onClick={() => allerA(page + 1)}>{titre(`${C}.suivante`)}</Bouton>
                </span>
              ) : null}
              <span className="c-lc-calcul">{maj(dire(`${C}.calcule`, { heure: heureDe(lu.calculeLe) }))} <Bouton ton="discret" petit icone="relire" onClick={() => { void actualiser(); }} occupe={actualise}>{titre(`${C}.actualiser`)}</Bouton></span>
            </nav>
          </>
        )}
      <div className="c-lc-notes">
        {inscrits ? null : <p>{maj(dire(`${C}.note_par_an`))} <b className="c-cl-verifier">{dire(`${C}.note_a_verifier`)}</b> {dire(`${C}.note_par_an_fin`)} {phrase(`${C}.note_groupe`)}</p>}
        {direction ? <Bouton ton="discret" petit onClick={() => setVoirTests(true)}>{titre(`${C}.te.voir`)}</Bouton> : null}
      </div>
      {direction && choisis.size ? <BarreDuLot n={choisis.size} confiable={equipe.length > 1} faire={surTous} vider={() => changerChoisis(new Map())} /> : null}
      {voirTests ? <OrganisationsTest fermer={() => setVoirTests(false)} remettre={(c) => { setVoirTests(false); setTest({ client: c, remettre: true }); }} /> : null}
      {test ? <RangerTest client={test.client} remettre={test.remettre} fermer={() => setTest(null)} fait={() => { setTest(null); relire(); setTourComptes((n) => n + 1); }} /> : null}
      {exporter && lu ? <FenetreExport total={exporter === 'choisis' ? choisis.size : lu.total} filtres={selection} {...(exporter === 'choisis' ? { choisis: [...choisis.keys()] } : {})} fermer={() => setExporter(null)} /> : null}
      {surPlusieurs ? <FenetreDuLot geste={surPlusieurs} choisis={[...choisis.values()]} fermer={() => setSurPlusieurs(null)} fait={() => { setSurPlusieurs(null); changerChoisis(new Map()); relireTout(); }} /> : null}
      {geste ? <GesteDuMenu id={geste.id} geste={geste.geste} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} /> : null}
      {acces ? <Demander client={acces} demande={null} fermer={() => setAcces(null)} fait={() => setAcces(null)} /> : null}
      {appel ? <NoterAppel client={appel} fermer={() => setAppel(null)} fait={() => { setAppel(null); relire(); }} /> : null}
      {ecrire ? <EcrireAuContact client={ecrire.client} contexte={ecrire.contexte} fermer={() => setEcrire(null)} fait={() => setEcrire(null)} /> : null}
    </div>
  );
}
