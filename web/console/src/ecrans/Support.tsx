// Le support, une boîte partagée (docs/support.md ; serveur/console/support.ts ; 0095, 0323 ; le dessin du 25/12/2026) : à gauche, les demandes, rangées par
// ce qu'elles attendent (nous, le client, un autre jour, la technique), et de quoi les chercher ; au milieu, la conversation et la réponse (SupportFil.tsx) ;
// à droite, le client et la personne (SupportCote.tsx). La plus urgente s'ouvre d'elle-même. Le support ne voit pas le dossier du client : seulement ce qu'il
// a écrit ici, et ce que l'équipe a noté.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { poserAdresse } from '../adresses.ts';
import { morceaux } from '../chercher.ts';
import type { Facture } from '../client.ts';
import { useConsole, useLecture, useRelireQuandOnRegarde } from '../contexte.ts';
import { refDemande } from '../histoire.ts';
import { dansLaVue, lireVue, motTrouve, reviennent, situationDe, vueDe, VUES, type Article, type Demande, type FaitDemande, type LigneDemande, type MembreSupport, type NotePrivee, type Vue } from '../support.ts';
import { Alerte, Bouton, Icone, Lien, maj, Vide } from '../ui.tsx';
import { Documentation, type FicheDoc } from './DocSupport.tsx';
import { Evolutions, type EvolutionDe } from './Evolutions.tsx';
import { Cote, type Client, type CoteDemande } from './SupportCote.tsx';
import { NoterDemandeDe } from './SupportFenetres.tsx';
import { Fil, Visage, type Brouillons, type GesteDemande } from './SupportFil.tsx';

// Le numéro qu'on se dit au téléphone : « S-0214 ».
export { refDemande };

const S = 'console.ecran.support';
type Donnees = {
  aujourdhui: string; maintenant: string; ouvertes: LigneDemande[]; closes: LigneDemande[]; pagesCloses: { debut: number; total: number; parPage: number };
  // Celles des organisations de test, à part : les cinquante dernières qui ont bougé, et combien en tout.
  essais: LigneDemande[]; nEssais: number;
  // Ce qu'on cherche : ce qu'on a tapé, combien en tout, les cinquante premières.
  cherchees: { q: string; n: number; lignes: LigneDemande[] } | null;
  // La demande ouverte, et ce qu'on lit autour d'elle.
  demande: Demande | null; client: Client | null; articles: Article[]; notes: NotePrivee[]; reponses: FicheDoc[]; evolution: EvolutionDe | null; faits: FaitDemande[]; cote: CoteDemande | null; factures: Facture[];
  // À qui une demande se confie (0115) ; la version en service (0126) ; l'heure visée, et quand un e-mail part.
  equipe: MembreSupport[]; enService: string | null; regles: { sansReponseHeures: number; sansReponseHeuresUrgente: number }; alerteMinutes: number;
};

// ── Une ligne de la liste ─────────────────────────────────────────────────────────────────────────────────────────────────
function Ticket({ l, choisie, choisir, aujourdhui, equipe, cherche }: { l: LigneDemande; choisie: boolean; choisir: () => void; aujourdhui: string; equipe: readonly MembreSupport[]; cherche: string }) {
  const s = situationDe(l, aujourdhui), mot = cherche ? motTrouve(l, cherche) : null;
  return (
    <button type="button" className="c-sp-ticket" aria-pressed={choisie} onClick={choisir}>
      <span className="c-sp-ticket-haut"><b data-donnee>{l.entreprise.nom}</b>{l.suiviePar && !l.close ? <Visage nom={l.suiviePar} id={l.suivieParId} equipe={equipe} /> : null}</span>
      <span className="c-sp-ticket-sujet" data-donnee>{l.sujet}</span>
      {mot ? <span className="c-sp-ticket-mot" data-donnee>{morceaux(mot, cherche).map((m, i) => (m.dit ? <mark key={i}>{m.t}</mark> : <span key={i}>{m.t}</span>))}</span> : null}
      <span className="c-sp-ticket-etat">
        <span className={`c-au-ou c-au-ou-${s.ton}`}>{s.mot}</span><span>{s.suite}</span>
        {l.entreprise.cabinet ? <span className="c-sp-marque">{maj(dire(`${S}.cabinet`))}</span> : null}
        {l.entreprise.test && cherche ? <span className="c-sp-marque">{maj(dire(`${S}.essai`))}</span> : null}
        {l.correction?.enService && !l.close ? <span className="c-sp-marque c-sp-marque-bon">{maj(dire(`${S}.l.corrigee_court`))}</span> : null}
      </span>
    </button>
  );
}

// ── L'écran ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Les closes se lisent par pages de cinquante (serveur/console/support.ts, CLOSES_PAR_PAGE).
const CLOSES_PAR_PAGE = 50;
// Au téléphone, la liste et la conversation se partagent l'écran, l'une à la fois.
const AU_TELEPHONE = '(max-width: 860px)';
const auTelephone = () => window.matchMedia(AU_TELEPHONE).matches;
function sousLesDoigts(): boolean {
  if (document.querySelector('.c-dialogue, .c-menu-liste')) return true;
  const zone = document.activeElement?.closest('.c-sp-repondre')?.querySelector('textarea');
  return !!zone && zone.value.trim() !== '';
}
type VueDeLEcran = Vue | 'doc' | 'evolutions';
const lireVueDeLEcran = (v: string | null): VueDeLEcran | null => (v === 'doc' || v === 'evolutions' ? v : lireVue(v));

export function Support({ demande: demandee, vue: vueDemandee, tour }: { demande: string | null; vue: string | null; tour: number }) {
  const { moi, relireDecisions } = useConsole();
  const [choisie, setChoisie] = useState<string | null>(demandee);
  // La vue voulue ; pas encore, quand on arrive sur une demande : ce sera celle qui la contient.
  const voulueA = (v: string | null, d: string | null): VueDeLEcran | null => { const x = lireVueDeLEcran(v); return x === 'doc' || x === 'evolutions' || !d ? x ?? 'repondre' : null; };
  const [voulue, setVoulue] = useState<VueDeLEcran | null>(voulueA(vueDemandee, demandee));
  const [q, setQ] = useState('');
  const [cherche, setCherche] = useState('');
  useEffect(() => { const t = setTimeout(() => setCherche(q.trim()), 200); return () => clearTimeout(t); }, [q]);
  // La page des closes (0114) : elle ne vit qu'ici, et revient à la première quand on change de vue.
  const [debutCloses, setDebutCloses] = useState(0);
  // Une adresse d'ailleurs (« Répondre », sur l'accueil ; le menu ; « Précédent ») remplace ce qu'on regardait. L'adresse suit ensuite chaque choix, sans
  // recharger la page ni la remonter en haut.
  useEffect(() => { setChoisie(demandee); setVoulue(voulueA(vueDemandee, demandee)); setQ(''); setCherche(''); setDebutCloses(0); }, [demandee, vueDemandee, tour]);
  const p = new URLSearchParams();
  if (choisie) p.set('demande', choisie);
  if (debutCloses) p.set('closes', String(debutCloses));
  if (cherche.length >= 2) p.set('q', cherche);
  const [l, relire] = useLecture<Donnees>(`/console/support${p.toString() ? `?${p.toString()}` : ''}`, 'support');
  const lu = l.etat === 'lu' ? l.donnees : null;
  const d = lu?.demande && lu.demande.ligne.id === choisie ? lu.demande : null;
  const perdue = !!choisie && l.etat === 'lu' && !l.enCours && !d;
  const laLigne: LigneDemande | null = d ? { ...d.ligne, etat: d.etat } : null;
  const demandeeVue = lireVue(vueDemandee);
  const vue: VueDeLEcran = voulue ?? (laLigne ? (demandeeVue && dansLaVue(demandeeVue, laLigne, moi.utilisateur) ? demandeeVue : vueDe(laLigne)) : demandeeVue ?? 'repondre');
  // Trouvée, la vue ne bouge plus d'elle-même : une demande à laquelle on vient de répondre passe chez le client, on reste dans « À répondre ».
  useEffect(() => { if (voulue === null && (laLigne || perdue)) setVoulue(vue); }, [voulue, laLigne, perdue, vue]);
  useEffect(() => {
    if (voulue === null) return;
    const a = new URLSearchParams();
    if (choisie && vue !== 'doc' && vue !== 'evolutions') a.set('demande', choisie);
    if (vue !== 'repondre') a.set('vue', vue);
    const s = a.toString();
    poserAdresse(`#/support${s ? `?${s}` : ''}`);
  }, [choisie, vue, voulue]);

  // Un client réécrit, un collègue répond pendant qu'on regarde : l'écran se relit toutes les trente secondes et au retour sur l'onglet, avec la pastille du
  // menu — sauf sous les doigts : une fenêtre ou un menu ouverts, une réponse en train de s'écrire.
  const brouillons = useRef<Brouillons>(new Map());
  const relireTout = useCallback(() => { relire(); relireDecisions(); }, [relire, relireDecisions]);
  useRelireQuandOnRegarde(relireTout, { periode: 30_000, attendre: sousLesDoigts });

  // La liste d'une vue. La demande qu'on lit y reste même quand elle vient d'en sortir (on lui a répondu, on l'a reportée) : elle s'en va quand on passe à une
  // autre, jamais sous le curseur.
  const lignesDe = (v: Vue) => (lu ? (v === 'closes' ? lu.closes : v === 'essais' ? lu.essais : lu.ouvertes.filter((x) => dansLaVue(v, x, moi.utilisateur))) : []);
  const trouve = cherche.length >= 2 ? lu?.cherchees ?? null : null, enRecherche = q.trim().length >= 2;
  const laVue: Vue = vue === 'doc' || vue === 'evolutions' ? 'repondre' : vue;
  const deLaVue = lignesDe(laVue);
  const liste = enRecherche ? trouve?.lignes ?? [] : laLigne && voulue !== null && !deLaVue.some((x) => x.id === laLigne.id) ? [...deLaVue, laLigne] : deLaVue;
  const nombre = (v: Vue) => (v === 'closes' ? lu?.pagesCloses.total ?? 0 : v === 'essais' ? lu?.nEssais ?? 0 : lignesDe(v).length);
  // Sans demande choisie, la plus urgente de la vue s'ouvre (à l'ordinateur ; au téléphone, la liste d'abord).
  const premiere = !enRecherche ? deLaVue[0]?.id ?? null : null;
  useEffect(() => { if (premiere && !choisie && voulue !== null && vue !== 'doc' && vue !== 'evolutions' && !auTelephone()) setChoisie(premiere); }, [premiere, choisie, voulue, vue]);
  const montrer = (v: Vue) => {
    setVoulue(v); setDebutCloses(0); setQ(''); setCherche('');
    if (choisie && !lignesDe(v).some((x) => x.id === choisie)) setChoisie(null);
  };
  // Au téléphone, choisir une demande l'ouvre à la place de la liste, et « Précédent » y ramène.
  const ouverteIci = useRef(false);
  const choisir = (id: string) => {
    if (auTelephone() && id !== choisie) { poserAdresse(`#/support?demande=${id}`, { retour: true }); ouverteIci.current = true; window.scrollTo(0, 0); }
    setChoisie(id);
  };
  const retour = () => { if (ouverteIci.current) { ouverteIci.current = false; history.back(); } else setChoisie(null); };
  const [geste, setGeste] = useState<GesteDemande | null>(null);
  const [noter, setNoter] = useState(false);

  // À l'ordinateur, l'écran tient dans la fenêtre : la grille prend la hauteur qui reste sous elle (mesurée : une alerte au-dessus la déplace), et chaque
  // colonne défile seule — la dernière réponse et le champ restent à l'écran.
  const grille = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const g = grille.current;
    if (!g) return undefined;
    const poser = () => g.style.setProperty('--c-sp-haut', `${Math.max(0, Math.round(g.getBoundingClientRect().top + window.scrollY))}px`);
    poser();
    window.addEventListener('resize', poser);
    return () => window.removeEventListener('resize', poser);
  });
  const panne = l.etat === 'panne' ? <Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte> : null;

  if (vue === 'doc' || vue === 'evolutions') {
    const aujourdhui = lu?.aujourdhui ?? moi.aujourdhui;
    return (
      <>
        <header className="c-entete">
          <div className="c-entete-texte"><h1>{titre(vue === 'doc' ? 'console.ecran.nav.documentation' : 'console.ecran.nav.evolutions')}</h1></div>
          {/* Au téléphone, où le menu est refermé, ces boutons mènent de l'une à l'autre. */}
          <div className="c-entete-actions c-onglets-du-menu">
            <Bouton icone="retour" onClick={() => montrer('repondre')}>{titre(`${S}.doc.retour`)}</Bouton>
            {vue === 'doc' ? <Bouton icone="echange" onClick={() => setVoulue('evolutions')}>{titre(`${S}.ev.ouvrir`)}</Bouton> : <Bouton icone="copier" onClick={() => setVoulue('doc')}>{titre(`${S}.doc.ouvrir`)}</Bouton>}
          </div>
        </header>
        {panne}
        {vue === 'doc' ? <Documentation aujourdhui={aujourdhui} /> : <Evolutions aujourdhui={aujourdhui} ouvrirDemande={(id) => { setVoulue(null); setChoisie(id); }} />}
      </>
    );
  }
  const vide = !enRecherche && !liste.length, retours = !enRecherche && vue === 'repondre' && lu ? reviennent(lu.ouvertes, lu.aujourdhui) : null;
  const rien = lu && vide ? <Vide icone={vue === 'reportees' ? 'horloge' : vue === 'technique' ? 'serveur' : 'bulle'}>{phrase(`${S}.vide.${vue}`)}</Vide> : null;
  return (
    <>
      {panne}
      {l.etat === 'lecture' ? <p className="c-attente">{titre('console.ecran.lecture')}</p> : null}
      {lu ? (
        <div className={`c-sp-grille${choisie ? ' c-sp-ouverte' : ''}`} ref={grille}>
          <section className="c-sp-liste" aria-label={titre(`${S}.demandes`)}>
            <div className="c-sp-tete">
              <h1>{titre(enRecherche ? `${S}.resultats` : `${S}.vue.${vue}`)} <span className="c-au-n">{enRecherche ? trouve?.n ?? '' : nombre(vue)}</span></h1>
              <button type="button" className="c-sp-plus" onClick={() => setNoter(true)} aria-label={titre(`${S}.noter_ailleurs`)} title={titre(`${S}.noter_ailleurs`)}><Icone nom="plus" taille={18} /></button>
            </div>
            <div className="c-sp-liste-tete c-pilules" role="group" aria-label={titre(`${S}.vues`)}>
              {VUES.filter((v) => (v !== 'technique' && v !== 'essais') || vue === v || (v === 'technique' && nombre(v) > 0)).map((v) => (
                <button key={v} type="button" className={`c-pilule${v === 'closes' ? ' c-sp-closes' : ''}`} aria-pressed={!enRecherche && vue === v} onClick={() => montrer(v)}>{titre(`${S}.vue.${v}`)}{v === 'closes' ? null : <> <span className="c-pilule-n">{nombre(v)}</span></>}</button>
              ))}
            </div>
            <label className="c-recherche c-sp-chercher"><span className="c-cache">{titre(`${S}.chercher`)}</span><Icone nom="chercher" taille={16} />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={titre(`${S}.chercher`)} autoComplete="off" onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); setQ(''); } }} /></label>
            <span className="c-cache" role="status">{enRecherche && trouve ? selon(trouve.n, `${S}.trouvees`) : ''}</span>
            {liste.length ? (
              <div className="c-sp-tickets" aria-busy={(enRecherche && trouve?.q !== q.trim()) || undefined}>
                {liste.map((x) => <Ticket key={x.id} l={x} choisie={x.id === choisie} choisir={() => choisir(x.id)} aujourdhui={lu.aujourdhui} equipe={lu.equipe} cherche={enRecherche ? trouve?.q ?? '' : ''} />)}
              </div>
            ) : enRecherche ? <p className="c-sp-pied">{trouve && trouve.q === q.trim() ? phrase(`${S}.rien_trouve`, { q: q.trim() }) : titre('console.ecran.lecture')}</p> : null}
            {/* Rien dans cette vue : ce que ça veut dire, et ce qu'on y fait. Au téléphone, ici ; à l'ordinateur, au milieu, où l'on regarde. */}
            {rien ? <div className="c-sp-rien-tel">{rien}</div> : null}
            {!enRecherche && vue === 'essais' && liste.length ? <p className="c-sp-pied">{phrase(`${S}.essais_sous`)}</p> : null}
            {enRecherche && trouve && trouve.n > trouve.lignes.length ? <p className="c-sp-pied">{phrase(`${S}.cinquante`)}</p> : null}
            {retours ? <p className="c-sp-pied">{retours}</p> : null}
            {/* Celles des organisations de test : un lien au pied de la liste, jamais une vue de plus au-dessus du travail. */}
            {!enRecherche && vue !== 'essais' && lu.nEssais ? <p className="c-sp-pied"><button type="button" className="c-lien-bouton" onClick={() => montrer('essais')}>{maj(selon(lu.nEssais, `${S}.essais_lien`))}</button></p> : null}
            {!enRecherche && vue === 'closes' && lu.pagesCloses.total > lu.pagesCloses.parPage ? (
              <nav className="c-sp-pages" aria-label={titre(`${S}.pages_closes`)}>
                <span>{dire(`${S}.closes_de_a`, { debut: lu.pagesCloses.debut + 1, fin: lu.pagesCloses.debut + lu.closes.length, total: lu.pagesCloses.total })}</span>
                <span className="c-liste-pied-boutons">
                  <Bouton petit desactive={lu.pagesCloses.debut === 0} onClick={() => setDebutCloses(Math.max(0, debutCloses - CLOSES_PAR_PAGE))}>{titre(`${S}.plus_recentes`)}</Bouton>
                  <Bouton petit desactive={lu.pagesCloses.debut + lu.pagesCloses.parPage >= lu.pagesCloses.total} onClick={() => setDebutCloses(debutCloses + CLOSES_PAR_PAGE)}>{titre(`${S}.plus_anciennes`)}</Bouton>
                </span>
              </nav>
            ) : null}
            <div className="c-sp-ailleurs c-onglets-du-menu"><Bouton petit icone="echange" onClick={() => setVoulue('evolutions')}>{titre(`${S}.ev.ouvrir`)}</Bouton><Bouton petit icone="copier" onClick={() => setVoulue('doc')}>{titre(`${S}.doc.ouvrir`)}</Bouton></div>
          </section>
          {d ? (
            <Fil key={d.ligne.id} brouillons={brouillons.current} relire={relireTout} geste={geste} choisirGeste={setGeste} retour={retour}
              o={{ d, articles: lu.articles, reponses: lu.reponses, evolution: lu.evolution, notes: lu.notes, faits: lu.faits, equipe: lu.equipe, enService: lu.enService, luLe: lu.cote?.luLe ?? null, aujourdhui: lu.aujourdhui,
                maintenant: Date.parse(lu.maintenant), delais: { normale: lu.regles.sansReponseHeures, urgente: lu.regles.sansReponseHeuresUrgente }, alerteMinutes: lu.alerteMinutes }} />
          ) : (
            <section className="c-sp-fil c-sp-fil-vide">
              {perdue ? <Vide icone="chercher"><span>{phrase(`${S}.introuvable`)}</span> <Lien href="#/support" petit>{titre(`${S}.doc.retour`)}</Lien></Vide>
                : choisie ? <p className="c-attente">{titre('console.ecran.lecture')}</p> : rien ?? <Vide icone="bulle">{phrase(`${S}.choisir`)}</Vide>}
            </section>
          )}
          {d ? <Cote d={d} client={lu.client} cote={lu.cote} factures={lu.factures} aujourdhui={lu.aujourdhui} faire={setGeste} /> : choisie && !perdue ? <aside className="c-sp-cote" aria-hidden="true" /> : null}
        </div>
      ) : null}
      {noter ? <NoterDemandeDe fermer={() => setNoter(false)} /> : null}
    </>
  );
}
