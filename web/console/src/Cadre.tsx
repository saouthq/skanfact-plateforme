// Le cadre de la console (docs/console.md, § 1.390.473 ; le dessin du 25/12/2026) : le menu à gauche, et en haut la
// recherche et le pouls du service. Il ne change pas d'un écran à l'autre, ni d'un thème à l'autre ; la page, elle, se
// pose à côté. Le menu ne montre que ce que le rôle ouvre (adresses.ts) : jamais un lien qui mène à un refus.
import type { Signes } from './types.ts';
import { useCallback, useEffect, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { dire, phrase, selon, titre } from './langue.ts';
import { ADRESSE_POSEE, EN_BAS, lieuDe, lireRoute, menuDe, OUVRE, type Lieu, type Rubrique } from './adresses.ts';
import { useApi, useRelireQuandOnRegarde, type Moi, type Role } from './contexte.ts';
import { Cloche, type useCloche } from './ecrans/Cloche.tsx';
import { nomDeLaRecherche, Recherche } from './ecrans/Recherche.tsx';
import { minutes } from './nombres.ts';
import { heureDe } from './temps.ts';
import { Avatar, Icone, maj } from './ui.tsx';
import { nomDeVersion, type Numeros } from './version.ts';


// ── Où l'on est ──────────────────────────────────────────────────────────────────────────────────────────────────────
// L'adresse du navigateur, celle qu'une page tient à jour elle-même comprise (un filtre retiré, une vue choisie).
function useLieu(): string | null {
  const [lieu, setLieu] = useState(() => lieuDe(lireRoute(location.hash)));
  useEffect(() => {
    const suivre = () => setLieu(lieuDe(lireRoute(location.hash)));
    window.addEventListener('hashchange', suivre);
    window.addEventListener(ADRESSE_POSEE, suivre);
    suivre();
    return () => { window.removeEventListener('hashchange', suivre); window.removeEventListener(ADRESSE_POSEE, suivre); };
  }, []);
  return lieu;
}

// Hors de la direction, « Équipe » n'ouvre que son propre compte : l'entrée dit ce qu'on y trouve (issue 5, CONSOLE-20).
export const nomDuLieu = (l: Lieu, role: Role) => titre(l.cle === 'equipe' && role !== 'direction' ? 'console.ecran.equipe.ton_compte' : `console.ecran.nav.${l.cle}`);
// Une rubrique dont le rôle n'ouvre qu'une page porte le nom de cette page : « Abonnements », jamais un « Argent » vide.
// « Versions et modules » dit ce que chacun y lit : la technique les versions, le support les modules (1.390.494).
export const nomDesVersions = (role: Role) => titre(`console.ecran.nav.r.${role === 'technique' ? 'versions' : role === 'support' ? 'modules' : 'versions_modules'}`);
const nomDeLaRubrique = (r: Rubrique, role: Role) => (r.cle === 'versions_modules' ? nomDesVersions(role) : r.lieux.length === 1 && r.lieux[0] ? nomDuLieu(r.lieux[0], role) : titre(`console.ecran.nav.r.${r.cle}`));
// Une famille de droits (droits.ts) porte le nom que ce rôle lit dans son menu.
export const nomDeLaFamille = (famille: string, role: Role) => { const r = menuDe(role).find((x) => x.cle === famille); return r ? nomDeLaRubrique(r, role) : titre(`console.ecran.nav.r.${famille}`); };

// La cloche se pose à droite du pouls ; quand le menu est replié, dans la barre du haut. Une seule à la fois.
const REPLIE = '(max-width: 860px)';
export function useReplie(): boolean {
  const [replie, setReplie] = useState(() => window.matchMedia(REPLIE).matches);
  useEffect(() => {
    const m = window.matchMedia(REPLIE), suivre = () => setReplie(m.matches);
    m.addEventListener('change', suivre);
    suivre();
    return () => m.removeEventListener('change', suivre);
  }, []);
  return replie;
}

// ── Le menu ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Comptes = { aujourdhui: number | null; support: number | null; service: { n: number; graves: number } | null };
function Compte({ n, dit, ton }: { n: number; dit?: string; ton?: 'fort' | 'grave' | undefined }) {
  return (
    <span className={`c-nav-compte${ton ? ` c-nav-compte-${ton}` : ''}`} {...(dit ? { title: dit } : {})}>
      {n}{dit ? <span className="c-cache"> {dit}</span> : null}
    </span>
  );
}

export function Menu({ moi, comptes, signes, sortir, theme, recherche, cloche }: { cloche: ReturnType<typeof useCloche> | null; moi: Moi; comptes: Comptes; signes: Signes; sortir: () => void; theme: { sombre: boolean; basculer: () => void }; recherche: { ouverte: boolean; basculer: () => void } }) {
  const [ouvert, setOuvert] = useState(false);
  // Au téléphone, toucher une rubrique de plusieurs pages la déplie : on choisit la page, sans passer par la première.
  const [depliee, setDepliee] = useState<string | null>(null);
  const lieu = useLieu();
  useEffect(() => { setOuvert(false); setDepliee(null); }, [lieu]);
  // Au téléphone, Échap referme le menu ouvert, comme une fenêtre (recette du 19/10/2026) ; le curseur revient au bouton.
  useEffect(() => {
    if (!ouvert) return undefined;
    const echap = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      setOuvert(false);
      document.querySelector<HTMLElement>('.c-menu-tel')?.focus();
    };
    document.addEventListener('keydown', echap);
    return () => document.removeEventListener('keydown', echap);
  }, [ouvert]);

  const compteDe = (cle: string) => {
    if (cle === 'aujourdhui' && comptes.aujourdhui) return <Compte n={comptes.aujourdhui} ton="fort" dit={selon(comptes.aujourdhui, 'console.ecran.nav.a_decider')} />;
    if (cle === 'support' && comptes.support) return <Compte n={comptes.support} dit={dire('console.ecran.nav.support_compte', { n: comptes.support })} />;
    if (cle === 'service' && comptes.service?.n) return <Compte n={comptes.service.n} ton={comptes.service.graves ? 'grave' : undefined} dit={selon(comptes.service.n, 'console.ecran.pouls.problemes')} />;
    return null;
  };
  const rubrique = (r: Rubrique) => {
    const seule = r.lieux.length === 1;
    const ici = r.lieux.some((l) => l.cle === lieu);
    const dessous = !seule && (ouvert && depliee ? depliee === r.cle : ici);
    const toucher = (e: MouseEvent<HTMLAnchorElement>) => {
      if (!ouvert || seule || dessous) return;
      e.preventDefault(); setDepliee(r.cle);
    };
    return (
      <div key={r.cle} className="c-rubrique">
        <a className={`c-rubrique-nom${ici ? ' c-ici' : ''}`} href={r.lieux[0]?.href} onClick={toucher} aria-current={ici ? (seule ? 'page' : 'true') : undefined} aria-expanded={ouvert && !seule ? dessous : undefined}>
          <Icone nom={r.icone} taille={17} /><span>{nomDeLaRubrique(r, moi.role)}</span>{compteDe(r.cle)}
        </a>
        {dessous ? (
          <div className="c-lieux" role="group" aria-label={nomDeLaRubrique(r, moi.role)}>
            {r.lieux.map((l) => {
              const s = signes[l.cle];
              return (
                <a key={l.cle} href={l.href} aria-current={l.cle === lieu ? 'page' : undefined}>
                  <span>{nomDuLieu(l, moi.role)}</span>{s?.n ? <Compte n={s.n} dit={s.dit} ton={s.grave ? 'grave' : undefined} /> : null}
                </a>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };
  const menu = menuDe(moi.role);
  return (
    <aside className={`c-cote${ouvert ? ' c-ouvert' : ''}`}>
      <div className="c-cote-haut">
        <a className="c-marque" href="#/">
          <span className="c-marque-s" aria-hidden="true">S</span>
          <span className="c-marque-nom"><b data-donnee>SkanFact</b><span>{titre('console.ecran.marque')}</span></span>
        </a>
        <button type="button" className="c-chercher-tel" aria-expanded={recherche.ouverte} onClick={() => { setOuvert(false); recherche.basculer(); }} aria-label={titre(nomDeLaRecherche(moi.role))}><Icone nom={recherche.ouverte ? 'croix' : 'chercher'} /></button>
        {cloche ? <Cloche cloche={cloche} /> : null}
      </div>
      <nav className="c-nav" aria-label={titre('console.ecran.nav.principal')}>
        {menu.filter((r) => !r.bas).map(rubrique)}
        <div className="c-nav-bas">{menu.filter((r) => r.bas).map(rubrique)}</div>
      </nav>
      <div className="c-moi">
        <a className="c-moi-qui" href={moi.role === 'direction' ? '#/equipe?vue=moi' : '#/equipe'} title={titre('console.ecran.equipe.ton_compte')}>
          <Avatar nom={moi.nom} />
          <span><b data-donnee>{moi.nom}</b><span>{titre(`console.ecran.role.${moi.role}`)}</span></span>
        </a>
        <button type="button" className="c-moi-theme" onClick={theme.basculer} aria-label={titre(theme.sombre ? 'console.ecran.theme_clair' : 'console.ecran.theme_sombre')}
          title={titre(theme.sombre ? 'console.ecran.theme_clair' : 'console.ecran.theme_sombre')}><Icone nom={theme.sombre ? 'soleil' : 'lune'} /></button>
        <button type="button" className="c-moi-sortir" onClick={sortir} aria-label={titre('console.ecran.deconnexion')} title={titre('console.ecran.deconnexion')}><Icone nom="sortir" /></button>
      </div>
      {/* Au téléphone, sous le pouce : le quotidien, et « Plus » pour tout le reste. Elle n'est dans la page que repliée, comme la cloche ici : au bureau, un seul menu. */}
      {cloche ? <nav className="c-bas" aria-label={titre('console.ecran.nav.bas')}>
        {EN_BAS[moi.role].flatMap((cle) => menu.filter((r) => r.cle === cle)).map((r) => {
          const ici = !ouvert && r.lieux.some((l) => l.cle === lieu);
          return <a key={r.cle} href={r.lieux[0]?.href} onClick={() => setOuvert(false)} aria-current={ici ? 'true' : undefined}><Icone nom={r.icone} taille={21} /><span>{nomDeLaRubrique(r, moi.role)}</span>{compteDe(r.cle)}</a>;
        })}
        <button type="button" className="c-menu-tel" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}><Icone nom={ouvert ? 'croix' : 'points'} taille={21} /><span>{titre('console.ecran.nav.plus')}</span></button>
      </nav> : null}
    </aside>
  );
}

// ── La recherche ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Sur chaque page (ecrans/Recherche.tsx, 1.390.474) : on cherche d'où l'on est. Ctrl K (⌘ K sur un Mac) y pose le curseur, de partout. La liste des
// clients garde la sienne, qui filtre ce qu'elle montre. Au téléphone, la loupe de la barre du haut la fait venir.
export function useRecherche(route: unknown): { ouverte: boolean; basculer: () => void; quitter: () => void } {
  const [ouverte, setOuverte] = useState(false);
  const quitter = useCallback(() => setOuverte(false), []);
  // La montrer et y poser le curseur dans le même geste : un téléphone n'ouvre son clavier qu'à ce prix.
  const viser = useCallback(() => {
    const champ = document.querySelector<HTMLInputElement>('.c-haut .c-recherche input');
    if (champ && !champ.offsetParent) flushSync(() => setOuverte(true));
    champ?.focus(); champ?.select();
  }, []);
  useEffect(() => { quitter(); }, [route, quitter]);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault(); viser();
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [viser]);
  return { ouverte, basculer: ouverte ? quitter : viser, quitter };
}

// ── Le pouls du service ──────────────────────────────────────────────────────────────────────────────────────────────
// Les vingt-quatre dernières heures, demi-heure par demi-heure, l'état d'en ce moment et la version. Il se relit chaque
// minute tant qu'on regarde. Une demi-heure sans relevé n'est ni bonne ni mauvaise : elle est creuse (C2).
export type EtatDemi = 'bon' | 'perturbe' | 'coupure' | 'nonmesure';
export type PoulsLu = {
  maintenant: string; demi: { debut: string; etat: EtatDemi }[];
  service: { etat: 'ok' } | { etat: 'problemes'; n: number; graves: number } | { etat: 'non_mesure'; raison: 'pas_de_veille' | 'veille_silencieuse'; derniere?: string };
  premier: { titre: string; depuis: string; grave: boolean } | null;
  version: string | null; numeros?: Numeros;
  // (1.390.489) Les incidents ouverts, le plus grave d'abord : ils passent devant ce que la veille voit.
  incidents?: { id: string; ref: string; titre: string; gravite: 'mineur' | 'majeur' | 'critique'; ouvertLe: string; public: boolean }[];
};
// Combien d'incidents sont ouverts, pour le menu et les onglets du service, qui comptent ce que leur page montre ; et l'avis qu'il y en a un de plus ou de moins.
const RELIRE = 'skanfact:pouls';
export const relireLePouls = () => { window.dispatchEvent(new Event(RELIRE)); };
type Ouverts = { n: number; graves: number };
let ouverts: Ouverts = { n: 0, graves: 0 };
const ecoute = new Set<() => void>();
function poserOuverts(x: Ouverts) { if (x.n === ouverts.n && x.graves === ouverts.graves) return; ouverts = x; for (const f of ecoute) f(); }
export const useIncidentsOuverts = () => useSyncExternalStore((f) => { ecoute.add(f); return () => { ecoute.delete(f); }; }, () => ouverts);
export function usePouls(): { lu: PoulsLu | null; coupe: boolean } {
  const api = useApi();
  const [etat, setEtat] = useState<{ lu: PoulsLu | null; coupe: boolean }>({ lu: null, coupe: false });
  const relire = useCallback(() => {
    void (async () => {
      try {
        const r = await api<PoulsLu>('GET', '/console/pouls');
        if (!r) return;
        if (r.statut === 200) { const l = r.corps.incidents ?? []; poserOuverts({ n: l.length, graves: l.filter((i) => i.gravite !== 'mineur').length }); }
        setEtat((x) => (r.statut === 200 ? { lu: r.corps, coupe: false } : { ...x, coupe: r.statut >= 500 }));
      } catch { setEtat((x) => ({ ...x, coupe: true })); }
    })();
  }, [api]);
  useEffect(() => { relire(); }, [relire]);
  useEffect(() => { window.addEventListener(RELIRE, relire); return () => window.removeEventListener(RELIRE, relire); }, [relire]);
  useRelireQuandOnRegarde(relire);
  return etat;
}

function Pouls({ lu, coupe, role }: { lu: PoulsLu | null; coupe: boolean; role: Role }) {
  if (!lu && !coupe) return <span className="c-pouls" aria-hidden="true" />;
  const s = lu?.service;
  // Un incident ouvert passe devant : des clients le sentent, et la veille ne voit pas tout (« Tout marche » pendant une panne qu'on a ouverte soi-même).
  const incident = lu?.incidents?.[0] ?? null, debut = incident?.ouvertLe ?? lu?.premier?.depuis;
  const depuis = lu && debut ? Math.max(0, Math.round((Date.parse(lu.maintenant) - Date.parse(debut)) / 60_000)) : null;
  const ton = coupe || (incident && incident.gravite !== 'mineur') || (s?.etat === 'problemes' && s.graves) ? 'grave' : incident || s?.etat === 'problemes' ? 'attention' : s?.etat === 'ok' ? 'bon' : 'muet';
  const autres = incident ? (lu?.incidents?.length ?? 1) - 1 + (s?.etat === 'problemes' ? s.n : 0) : s?.etat === 'problemes' && lu?.premier ? s.n - 1 : 0;
  const dit = coupe ? titre('console.ecran.pouls.coupe') : incident ? maj(incident.titre)
    : s?.etat === 'problemes' ? maj(lu?.premier ? lu.premier.titre : selon(s.n, 'console.ecran.pouls.problemes'))
      : s?.etat === 'ok' ? titre('console.ecran.pouls.ok') : titre(`console.ecran.pouls.${s?.etat === 'non_mesure' ? s.raison : 'pas_de_veille'}`);
  const suite = [
    !coupe && incident ? dire(`console.ecran.service.in.page.incident_${incident.gravite}`) : '',
    !coupe && autres > 0 ? selon(autres, 'console.ecran.pouls.autres') : '',
    !coupe && depuis !== null ? dire('console.ecran.pouls.depuis', { duree: minutes(depuis) }) : '',
    !coupe && s?.etat === 'non_mesure' && s.derniere ? dire('console.ecran.pouls.derniere', { heure: heureDe(s.derniere) }) : '',
    lu?.version ? dire('console.ecran.pouls.version', { version: nomDeVersion(lu.version, lu.numeros).replace(/^v/, '') }) : '',
  ].filter(Boolean).join(' · ');
  const n = (e: EtatDemi) => lu?.demi.filter((d) => d.etat === e).length ?? 0;
  const dedans = (
    <>
      <span className="c-pouls-barres" role="img" aria-label={phrase('console.ecran.pouls.barres', { bon: n('bon'), perturbe: n('perturbe'), coupure: n('coupure'), nonmesure: n('nonmesure') })}>
        {(lu?.demi ?? []).map((d) => <i key={d.debut} className={`c-pouls-${d.etat}`} title={dire(`console.ecran.pouls.demi.${d.etat}`, { heure: heureDe(d.debut) })} />)}
      </span>
      <span className="c-pouls-dit">
        <b {...((incident || lu?.premier) && !coupe ? { 'data-donnee': true } : {})} title={dit}>{ton === 'grave' || ton === 'attention' ? <Icone nom="alerte" taille={14} /> : null}<span>{dit}</span></b>
        {suite ? <small>{maj(suite)}</small> : null}
      </span>
    </>
  );
  // Qui tient le service y va d'un clic ; le support le lit, sans porte qui se refermerait sur lui.
  return OUVRE.service.includes(role)
    ? <a className={`c-pouls c-pouls-t-${ton}`} href={incident && !coupe ? `#/service/incidents?sujet=${incident.id}` : '#/service'}>{dedans}</a>
    : <span className={`c-pouls c-pouls-t-${ton}`}>{dedans}</span>;
}

export function Haut({ role, accueil, pouls, recherche, cloche }: { cloche: ReturnType<typeof useCloche> | null; role: Role; accueil: boolean; pouls: { lu: PoulsLu | null; coupe: boolean }; recherche: { ouverte: boolean; quitter: () => void } }) {
  const nom = useCallback((l: Lieu) => nomDuLieu(l, role), [role]);
  return (
    <div className={`c-haut${accueil ? ' c-haut-accueil' : ''}${recherche.ouverte ? ' c-haut-ouvert' : ''}`}>
      <Recherche role={role} nomDuLieu={nom} quitter={recherche.quitter} />
      <Pouls lu={pouls.lu} coupe={pouls.coupe} role={role} />
      {cloche ? <Cloche cloche={cloche} /> : null}
    </div>
  );
}
