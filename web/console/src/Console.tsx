// La console de l'équipe SkanFact (docs/console.md ; skanfact docs/cadrage/10-console.md) : l'entrée, puis le cadre (le
// menu, la recherche, le pouls du service : Cadre.tsx) autour de la page. Quelle adresse ouvre quoi, et à qui : adresses.ts.
import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { dire, phrase, titre, typo } from './langue.ts';
import { appeler, session } from './api.ts';
import { adresseLue, lieuDe, lireRoute, OUVRE, UUID, type Route } from './adresses.ts';
import { Haut, Menu, useIncidentsOuverts, usePouls, useRecherche, useReplie } from './Cadre.tsx';
import { useCloche } from './ecrans/Cloche.tsx';
import type { Signes } from './types.ts';
import { ContexteConsole, panneDe, useConsole, type Ctx, type Moi, type Role } from './contexte.ts';
import { Abonnements } from './ecrans/Abonnements.tsx';
import { ARendre } from './ecrans/ARendre.tsx';
import { Accueil } from './ecrans/Accueil.tsx';
import { IncidentsEtAlertes } from './ecrans/IncidentsEtAlertes.tsx';
import { Travaux } from './ecrans/Travaux.tsx';
import { Securite } from './ecrans/Securite.tsx';
import { Versions } from './ecrans/Versions.tsx';
import { VersionsEtModules } from './ecrans/VersionsEtModules.tsx';
import { Sauvegardes } from './ecrans/Sauvegardes.tsx';
import { Performances } from './ecrans/Performances.tsx';
import { Cabinet } from './ecrans/Cabinet.tsx';
import { Donnees } from './ecrans/Donnees.tsx';
import { Clients } from './ecrans/Clients.tsx';
import { Entree } from './ecrans/Entree.tsx';
import { Invitation } from './ecrans/Invitation.tsx';
import { Equipe } from './ecrans/Equipe.tsx';
import { FicheGroupe } from './ecrans/FicheGroupe.tsx';
import { Fiche } from './ecrans/Fiche.tsx';
import { Journal } from './ecrans/Journal.tsx';
import { NosFactures } from './ecrans/NosFactures.tsx';
import { Encaisser } from './ecrans/Encaisser.tsx';
import { Paiements } from './ecrans/Paiements.tsx';
import { Croissance } from './ecrans/Croissance.tsx';
import { Reglages } from './ecrans/Reglages.tsx';
import { VueDuService } from './ecrans/VueDuService.tsx';
import { Support } from './ecrans/Support.tsx';
import { Alerte, Bouton, Icone, Lien, Toast, retenuParUneFenetre, type NomIcone } from './ui.tsx';

// ── L'adresse ────────────────────────────────────────────────────────────────────────────────────────────────────────
const INVITATION = /^#\/invitation\/([A-Za-z0-9_-]{10,100})$/;
// `tour` : le compte des arrivées. Une page qui tient son adresse à jour elle-même (un filtre, une vue) ne change pas celle
// que le routeur retient : sans lui, un clic du menu sur la page où l'on est ne changeait rien à ses yeux, et le filtre restait.
type Arrivee = Route & { tour: number };
function useRoute(): Arrivee {
  const [ou, setOu] = useState(() => ({ hash: adresseLue(), tour: 0 }));
  useEffect(() => {
    const suivre = (e: HashChangeEvent) => { if (retenuParUneFenetre(e)) return; const hash = adresseLue(); setOu((x) => ({ hash, tour: x.tour + 1 })); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', suivre);
    return () => window.removeEventListener('hashchange', suivre);
  }, []);
  return useMemo(() => ({ ...lireRoute(ou.hash), tour: ou.tour }), [ou]);
}

// ── Le thème : celui du système, sauf choix fait ici (gardé dans ce navigateur) ─────────────────────────────────────
const CLE_THEME = 'skanfact.console.theme';
export function themeChoisi(): 'clair' | 'sombre' | null {
  try { const v = localStorage.getItem(CLE_THEME); return v === 'clair' || v === 'sombre' ? v : null; } catch { return null; }
}
function useTheme() {
  const media = useMemo(() => window.matchMedia('(prefers-color-scheme: dark)'), []);
  const [choix, setChoix] = useState(themeChoisi);
  const [systeme, setSysteme] = useState(media.matches);
  useEffect(() => {
    const f = () => setSysteme(media.matches);
    media.addEventListener('change', f);
    return () => media.removeEventListener('change', f);
  }, [media]);
  useEffect(() => { if (choix) document.documentElement.dataset.theme = choix; else delete document.documentElement.dataset.theme; }, [choix]);
  const sombre = choix ? choix === 'sombre' : systeme;
  const basculer = () => {
    const v = sombre ? 'clair' : 'sombre';
    setChoix(v);
    try { localStorage.setItem(CLE_THEME, v); } catch { /* le choix vaut pour cette visite */ }
  };
  return { sombre, basculer };
}

// Un écran qui ne s'ouvre pas (hors du rôle, ou adresse inconnue) : une carte tenue comme les autres écrans — ce qui se
// passe, qui l'ouvre, à qui demander, et le bouton qui ramène (issue 5, CONSOLE-15).
function Ferme({ icone, titre: t, children }: { icone: NomIcone; titre: string; children: ReactNode }) {
  return (
    <section className="c-carte c-ferme">
      <span className="c-ferme-icone"><Icone nom={icone} taille={26} /></span>
      <h1>{t}</h1>
      {children}
      <p><Lien href="#/" ton="principal" fleche>{titre('console.ecran.retour_accueil')}</Lien></p>
    </section>
  );
}
// Un écran qui tombe (un texte qui manque, une réponse inattendue) n'emporte que lui : la barre reste, l'écran dit quoi
// faire, et changer d'écran le remet d'aplomb (1.387.82, issue 5, CONSOLE-1). React journalise déjà l'erreur captée.
class Filet extends Component<{ cle: string; children: ReactNode }, { panne: boolean; cause: string }> {
  override state = { panne: false, cause: '' };
  // La cause reste sur la carte (data-cause, jamais affichée) : un écran qui tombe se diagnostique sans outils.
  static getDerivedStateFromError(e: unknown) { return { panne: true, cause: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300) }; }
  override componentDidUpdate(avant: { cle: string }) { if (avant.cle !== this.props.cle && this.state.panne) this.setState({ panne: false }); }
  override render() {
    if (!this.state.panne) return this.props.children;
    return (
      <Ferme icone="alerte" titre={titre('console.ecran.panne_ecran_titre')}>
        <p data-cause={this.state.cause}>{phrase('console.ecran.panne_ecran')}</p>
        <p><Bouton onClick={() => { location.reload(); }}>{titre('console.ecran.recharger')}</Bouton></p>
      </Ferme>
    );
  }
}
function Page({ route, role }: { route: Arrivee; role: Role }) {
  // Au téléphone, une barre d'onglets tient sur UNE rangée qui défile : l'onglet ouvert s'y amène, sinon on arriverait
  // sur « Versions » sans voir qu'on y est (issue 5, CONSOLE-20).
  useEffect(() => {
    const n = requestAnimationFrame(() => document.querySelector('.c-onglets [aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }));
    return () => cancelAnimationFrame(n);
  }, [route]);
  if (route.page === 'inconnue') return <Ferme icone="info" titre={titre('console.ecran.introuvable_titre')}><p>{phrase('console.ecran.introuvable')}</p></Ferme>;
  if (!OUVRE[route.page].includes(role)) {
    const qui = OUVRE[route.page].map((r) => dire(`console.ecran.role.article.${r}`));
    return (
      <Ferme icone="cadenas" titre={titre('console.ecran.interdit_titre')}>
        <p>{phrase('console.ecran.interdit', { role: dire(`console.ecran.role.${role}`) })}</p>
        <p className="c-ferme-qui">{phrase(qui.length > 1 ? 'console.ecran.interdit_qui_n' : 'console.ecran.interdit_qui_1', { qui: qui.join(' et ') })}</p>
      </Ferme>
    );
  }
  switch (route.page) {
    case 'accueil': return <Accueil pour={route.params.get('pour')} tour={route.tour} />;
    case 'clients': return <Clients etat={route.params.get('etat')} q={route.params.get('q') ?? ''} nouvelles={route.params.get('nouvelles') === '1'} vue={route.params.get('vue')} tri={route.params.get('tri')}
      type={route.params.get('type')} offre={route.params.get('offre')} cabinet={route.params.get('cabinet')} tour={route.tour} />;
    case 'fiche': return <Fiche key={route.id} id={route.id ?? ''} onglet={route.params.get('onglet')} />;
    case 'groupe': return <FicheGroupe key={route.id} id={route.id ?? ''} />;
    case 'cabinet': return <Cabinet key={route.id} id={route.id ?? ''} onglet={route.params.get('onglet')} place={route.params.get('place')} />;
    case 'abonnements': return <Abonnements vue={route.params.get('vue')} offre={route.params.get('offre')} tour={route.tour} />;
    case 'paiements': return lieuDe(route) === 'a_rendre' ? <ARendre /> : lieuDe(route) === 'le_mois' ? <Paiements mois={route.params.get('mois')} tour={route.tour} /> : <Encaisser />;
    case 'nosfactures': return <NosFactures mois={route.params.get('mois')} filtre={route.params.get('filtre')} tour={route.tour} />;
    case 'donnees': return <Donnees demande={UUID.test(route.params.get('demande') ?? '') ? route.params.get('demande') : null} />;
    case 'support': return <Support demande={UUID.test(route.params.get('demande') ?? '') ? route.params.get('demande') : null} vue={route.params.get('vue')} tour={route.tour} />;
    case 'mesure': return <Croissance mois={route.params.get('mois')} />;
    case 'reglages': return <Reglages onglet={route.params.get('onglet')} ecrire={route.params.get('ecrire') === '1'} nouveautes={route.params.get('place') === 'nouveautes'} />;
    case 'versions': return <VersionsEtModules module={route.params.get('module')} entreprise={UUID.test(route.params.get('entreprise') ?? '') ? route.params.get('entreprise') : null} />;
    case 'journal': return <Journal entreprise={UUID.test(route.params.get('entreprise') ?? '') ? route.params.get('entreprise') : null} tour={route.tour}
      demande={{ qui: UUID.test(route.params.get('qui') ?? '') ? route.params.get('qui') : null, sorte: route.params.get('sorte'), geste: route.params.get('geste'), plage: route.params.get('plage') }} />;
    case 'equipe': return <Equipe vue={route.params.get('vue')} />;
    default: return route.id === 'incidents' ? <IncidentsEtAlertes vue={route.params.get('vue')} sujet={route.params.get('sujet')} regle={route.params.get('regle')} ouvrir={route.params.get('ouvrir')} /> : route.id === 'sauvegardes' ? <Sauvegardes /> : route.id === 'travaux' ? <Travaux /> : route.id === 'securite' ? <Securite /> : route.id === 'versions' ? <Versions /> : route.id === 'performances' ? <Performances periode={route.params.get('periode')} /> : <VueDuService periode={route.params.get('periode')} />;
  }
}

// ── La console ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Etat = { etat: 'lecture' } | { etat: 'entree'; message: string | null } | { etat: 'dedans'; moi: Moi } | { etat: 'panne'; texte: string };

// Ce qui est dedans : le cadre et la page. Le pouls se lit ici, à l'abri du contexte : une session finie ramène à l'entrée.
function Dedans({ route, comptes, sortir, theme, signes }: { route: Arrivee; comptes: { aujourdhui: number | null; support: number | null }; sortir: () => void; theme: ReturnType<typeof useTheme>; signes: Signes }) {
  const { moi } = useConsole();
  const pouls = usePouls();
  const cloche = useCloche(), replie = useReplie();
  const recherche = useRecherche(route);
  const s = pouls.lu?.service, incidents = useIncidentsOuverts();
  const vus = s?.etat === 'problemes' ? s : { n: 0, graves: 0 };
  const service = OUVRE.service.includes(moi.role) && vus.n + incidents.n ? { n: vus.n + incidents.n, graves: vus.graves + incidents.graves } : null;
  return (
    <div className="c-app">
      <Menu moi={moi} comptes={{ ...comptes, service }} signes={signes} sortir={sortir} theme={theme} recherche={recherche} cloche={replie ? cloche : null} />
      <div className="c-principal">
        <Haut role={moi.role} accueil={route.page === 'accueil'} pouls={pouls} recherche={recherche} cloche={replie ? null : cloche} />
        <main className="c-page"><Filet cle={location.hash}><Page route={route} role={moi.role} /></Filet></main>
      </div>
    </div>
  );
}

export function Console() {
  const [etat, setEtat] = useState<Etat>(session.jeton() ? { etat: 'lecture' } : { etat: 'entree', message: null });
  const [decisions, setDecisions] = useState<number | null>(null);
  const [support, setSupport] = useState<number | null>(null);
  const [signes, setSignes] = useState<Signes>({});
  const route = useRoute();
  const theme = useTheme();
  // Dedans, le titre porte le nombre de la cloche (ecrans/Cloche.tsx) ; à l'entrée, il redevient le sien.
  useEffect(() => { if (etat.etat !== 'dedans') document.title = titre('console.ecran.onglet'); }, [etat.etat]);

  // Qui est connecté : relu à chaque entrée (et au chargement, si l'onglet garde une session).
  useEffect(() => {
    if (etat.etat !== 'lecture') return;
    void (async () => {
      try {
        const r = await appeler<Moi>('GET', '/console/moi');
        if (r.statut === 200) setEtat({ etat: 'dedans', moi: r.corps });
        else { session.fermer(); setEtat({ etat: 'entree', message: r.statut === 401 || !r.corps.motif ? null : typo(r.corps.motif) }); }
      } catch (x) { setEtat({ etat: 'panne', texte: panneDe(x) }); }
    })();
  }, [etat]);

  const sortir = useCallback((message?: string) => { session.fermer(); setDecisions(null); setSupport(null); setEtat({ etat: 'entree', message: message ?? null }); }, []);
  const deconnecter = useCallback(() => {
    void appeler('POST', '/console/deconnexion').catch(() => undefined).finally(() => { sortir(); location.hash = '#/'; });
  }, [sortir]);
  // La pastille de « À décider » : la même liste que l'accueil (GET /console/accueil), relue à chaque page et après chaque
  // geste. Lue par l'accueil seulement, elle disparaissait dès qu'on rechargeait une autre page, et un geste qui règle une
  // décision la laissait à son ancien compte.
  const [tourDecisions, setTourDecisions] = useState(0);
  const relireDecisions = useCallback(() => setTourDecisions((n) => n + 1), []);
  const dedans = etat.etat === 'dedans';
  useEffect(() => {
    if (!dedans || route.page === 'accueil') return undefined;
    let vivant = true;
    void (async () => {
      try {
        const r = await appeler<{ decider: unknown[]; tableau: { support?: { aRepondre: number } } }>('GET', '/console/accueil');
        if (vivant && r.statut === 200) { setDecisions(r.corps.decider.length); setSupport(r.corps.tableau.support?.aRepondre ?? null); }
      } catch { /* le compte attendra la page suivante : rien d'autre n'en dépend */ }
    })();
    return () => { vivant = false; };
  }, [dedans, route.page, tourDecisions]);
  // Ce qu'une page compte pour le menu (ses alertes ouvertes, ses règles à relire) : elle le dit, le menu l'écrit.
  const signaler = useCallback((s: Signes) => setSignes((x) => ({ ...x, ...s })), []);
  const ctx = useMemo<Ctx | null>(() => (etat.etat === 'dedans' ? { moi: etat.moi, sortir, compterDecisions: setDecisions, compterSupport: setSupport, relireDecisions, signaler } : null), [etat, sortir, relireDecisions, signaler]);

  // Un lien d'invitation (C41) s'ouvre sans session : la page de l'invité, quoi qu'il y ait dans cet onglet.
  const lien = INVITATION.exec(location.hash)?.[1] ?? null;
  if (lien && route.page === 'inconnue') return <><Invitation jeton={lien} /><Toast /></>;
  if (etat.etat === 'lecture') return <div className="c-centre"><p className="c-attente">{titre('console.ecran.lecture')}</p></div>;
  if (etat.etat === 'panne') {
    return (
      <div className="c-centre">
        <Alerte ton="danger"><span>{etat.texte}</span><span><Bouton petit onClick={() => setEtat({ etat: 'lecture' })}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte>
      </div>
    );
  }
  if (etat.etat === 'entree' || !ctx) {
    return <><Entree message={etat.etat === 'entree' ? etat.message : null} entre={() => setEtat({ etat: 'lecture' })} /><Toast /></>;
  }
  return (
    <ContexteConsole.Provider value={ctx}>
      <Dedans route={route} comptes={{ aujourdhui: decisions, support }} sortir={deconnecter} theme={theme} signes={signes} />
      <Toast />
    </ContexteConsole.Provider>
  );
}
