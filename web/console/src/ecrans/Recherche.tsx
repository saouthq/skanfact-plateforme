// La recherche du haut (1.390.474 ; docs/console.md ; le dessin du 25/12/2026) : on tape ce qu'on a sous les yeux ou ce que la personne dit au téléphone, un
// nom, un numéro, une facture, une demande, un écran ; la liste vient dessous, à chaque lettre, et l'essentiel du client à côté. Entrée ouvre la ligne en
// cours ; sans réponse encore arrivée, elle fait comme avant : la seule fiche trouvée, sinon la liste. Le serveur ne rend à chacun que ce que son rôle lit
// (serveur/console/chercher.ts) ; la technique, qui ne lit aucun client, y trouve ses écrans.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { expliquer, offreEtPeriode, puceDe, type Etat, type Offre, type Periodicite } from '../abonnement.ts';
import { OUVRE, type Lieu } from '../adresses.ts';
import { montant } from '../argent.ts';
import { morceaux, pagesTrouvees, vusRecemment } from '../chercher.ts';
import { useApi, useConsole, type Role } from '../contexte.ts';
import { lienDuTelephone, telephoneLisible } from '../telephone.ts';
import { quand } from '../temps.ts';
import type { NomIcone } from '../types.ts';
import { Avatar, Bouton, Icone, Lien, maj, Puce } from '../ui.tsx';
import { laSeuleFiche } from './Clients.tsx';
import { contexteDe, EcrireAuContact, NoterAppel, resultatEnMots, type ResultatAppel } from './Echanges.tsx';
import { refDemande } from './Support.tsx';

const J = 'console.ecran.trouver';
type Chez = { id: string; nom: string; cabinet: boolean };
type Resume = {
  sorte: 'entreprise' | 'cabinet'; id: string; nom: string; numero: string | null; ville: string | null; qui: { nom: string; email: string } | null; telephone: string | null;
  etat: Etat | null; offre: Offre | null; periodicite: Periodicite | null; reste: { montant: string; devise: string } | null; vu: string | null; demandes: number; urgentes: number;
  dossiers: number | null; dernierAppel: { le: string; resultat: ResultatAppel; qui: string | null } | null;
};
type Rendu = {
  q: string; clients: { id: string; sorte: 'entreprise' | 'groupe' | 'tenu' | 'cabinet'; nom: string; numero: string | null; ville: string | null; qui: string | null; societes: number }[]; total: number;
  personnes: { nom: string; email: string; par: 'telephone' | 'nom'; telephone: string | null; proprietaire: boolean; entreprise: Chez }[];
  // Inscrites, et sans entreprise (1.390.485) : elles appellent parce qu'elles n'arrivent pas à commencer.
  comptes?: { id: string; nom: string; email: string; telephone: string | null; inscritLe: string }[];
  demandes: { id: string; numero: number; sujet: string; close: boolean; urgente: boolean; entreprise: Chez }[];
  factures: { numero: string; type: 'facture' | 'avoir'; montant: string; reste: string; devise: string; etat: string; entreprise: Chez }[]; resumes: Record<string, Resume>;
};
type Ligne = { cle: string; groupe: 'recents' | 'clients' | 'personnes' | 'comptes' | 'demandes' | 'factures' | 'pages'; icone: NomIcone | null; titre: string; donnee: boolean; sous: ReactNode; bout?: ReactNode; href: string; client: string | null };

const fiche = (e: Chez, onglet = '') => `${e.cabinet ? '#/cabinets/' : '#/clients/'}${e.id}${onglet}`;
function Marque({ texte, q }: { texte: string; q: string }) {
  return <>{morceaux(texte, q).map((m, i) => (m.dit ? <mark key={i}>{m.t}</mark> : <span key={i}>{m.t}</span>))}</>;
}

// Les lignes, dans l'ordre où on les lit : d'abord qui, puis ce qui le concerne, puis où aller.
function lignesDe(r: Rendu | null, q: string, role: Role, nomDuLieu: (l: Lieu) => string): Ligne[] {
  const client = (e: Chez) => <span data-donnee>{e.nom}</span>;
  const out: Ligne[] = [];
  for (const c of r?.clients ?? []) {
    const e = r?.resumes[c.id]?.etat;
    out.push({ cle: `c${c.id}`, groupe: 'clients', icone: null, titre: c.nom, donnee: true, client: c.sorte === 'groupe' ? null : c.id,
      href: c.sorte === 'groupe' ? `#/clients/groupe/${c.id}` : fiche({ id: c.id, nom: c.nom, cabinet: c.sorte === 'cabinet' }),
      sous: c.sorte === 'groupe' ? dire('console.ecran.clients.sorte.groupe', { n: c.societes }) : <>{[c.sorte === 'cabinet' ? titre('console.ecran.clients.sorte.cabinet') : c.ville, c.qui].filter((x): x is string => !!x).map((x, i) => <span key={x} data-donnee>{i ? ', ' : ''}<Marque texte={x} q={q} /></span>)}</>,
      ...(e ? { bout: <Puce ton={puceDe(e).ton}>{maj(puceDe(e).texte)}</Puce> } : {}) });
  }
  for (const p of r?.personnes ?? []) {
    out.push({ cle: `p${p.email}${p.entreprise.id}`, groupe: 'personnes', icone: p.par === 'telephone' ? 'telephone' : 'personne', titre: p.nom, donnee: true, client: p.entreprise.id, href: fiche(p.entreprise, p.entreprise.cabinet ? '' : '?onglet=membres'),
      sous: <>{p.telephone ? <><span data-donnee className="c-ch-num">{telephoneLisible(p.telephone)}</span>, </> : p.par === 'telephone' ? <>{dire(`${J}.repond`)}, </> : null}{client(p.entreprise)}</> });
  }
  for (const c of r?.comptes ?? []) {
    out.push({ cle: `k${c.id}`, groupe: 'comptes', icone: 'personne', titre: c.nom, donnee: true, client: null, href: `#/clients?vue=comptes&q=${encodeURIComponent(c.email)}`,
      sous: <>{c.telephone ? <><span data-donnee className="c-ch-num">{telephoneLisible(c.telephone)}</span>, </> : null}<span data-donnee>{c.email}</span></> });
  }
  for (const d of r?.demandes ?? []) {
    out.push({ cle: `d${d.id}`, groupe: 'demandes', icone: 'bulle', titre: d.sujet, donnee: true, client: d.entreprise.id, href: `#/support?${d.close ? 'vue=closes&' : ''}demande=${d.id}`,
      sous: <><span data-donnee>{refDemande(d.numero)}</span>, {client(d.entreprise)}</>, ...(d.close ? { bout: titre(`${J}.close`) } : d.urgente ? { bout: <Puce ton="urgent">{titre(`${J}.urgente`)}</Puce> } : {}) });
  }
  for (const f of r?.factures ?? []) {
    out.push({ cle: `f${f.numero}`, groupe: 'factures', icone: 'facture', titre: f.numero, donnee: true, client: f.entreprise.id, href: fiche(f.entreprise, f.entreprise.cabinet ? '' : '?onglet=factures'),
      sous: <>{maj(dire(f.type === 'avoir' ? `${J}.avoir` : `${J}.f.${f.etat}`))}, {client(f.entreprise)}</>, bout: <b className="c-ch-num" data-donnee>{f.devise === 'TND' ? montant(f.montant) : `${f.montant} ${f.devise}`}</b> });
  }
  for (const p of pagesTrouvees(q, role, nomDuLieu)) out.push({ cle: `l${p.cle}`, groupe: 'pages', icone: 'fleche', titre: p.nom, donnee: false, sous: p.rubrique === p.nom ? dire(`${J}.ecran`) : p.rubrique, href: p.href, client: null });
  return out;
}

// Ce que la ligne ouvre passe en premier : la demande, la facture ; la fiche vient alors après.
const GESTE: Partial<Record<Ligne['groupe'], string>> = { demandes: `${J}.lire_demande`, factures: `${J}.voir_facture` };
function Essentiel({ r, ligne, aujourdhui, appel, ecrire }: { r: Resume; ligne: Ligne; aujourdhui: string; appel: () => void; ecrire: () => void }) {
  const geste = GESTE[ligne.groupe], saFiche = fiche({ id: r.id, nom: r.nom, cabinet: r.sorte === 'cabinet' });
  const etat = r.etat ? expliquer(r.etat, aujourdhui) : '';
  const faits: [string, ReactNode][] = [
    ...(r.offre && r.periodicite ? [[titre(`${J}.offre`), maj(offreEtPeriode(r.offre, r.periodicite))] as [string, ReactNode]] : []),
    ...(r.dossiers !== null ? [[titre(`${J}.dossiers`), r.dossiers] as [string, ReactNode]] : []),
    ...(r.reste ? [[titre(`${J}.reste`), <span key="m" data-donnee>{r.reste.devise === 'TND' ? montant(r.reste.montant) : `${r.reste.montant} ${r.reste.devise}`}</span>] as [string, ReactNode]] : []),
    [titre(`${J}.demandes`), !r.demandes ? titre(`${J}.aucune`) : !r.urgentes ? r.demandes : r.demandes === 1 ? titre(`${J}.une_urgente`) : dire(r.urgentes === 1 ? `${J}.dont_1` : `${J}.dont_n`, { n: r.demandes, m: r.urgentes })],
    [titre(`${J}.visite`), r.vu ? maj(quand(r.vu, aujourdhui)) : titre('console.ecran.temps.jamais')],
    ...(r.sorte === 'entreprise' ? [[titre(`${J}.appel`), r.dernierAppel ? maj(`${quand(r.dernierAppel.le, aujourdhui)}, ${resultatEnMots(r.dernierAppel.resultat)}`) : titre(`${J}.aucun`)] as [string, ReactNode]] : []),
  ];
  return (
    <aside className="c-ch-cote" aria-label={titre(`${J}.essentiel`)}>
      <div className="c-ch-qui"><Avatar nom={r.nom} /><div><b data-donnee>{r.nom}</b><span data-donnee>{[r.numero, r.ville].filter(Boolean).join(', ')}</span></div></div>
      {r.etat ? <p className={`c-ch-etat c-ch-etat-${r.etat.etat}`}>{maj(r.etat.etat === 'essai' || r.etat.etat === 'lecture_seule' ? `${dire(`console.ecran.etat.${r.etat.etat}`)} ${etat}` : etat)}</p> : null}
      <dl>{faits.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {r.qui ? <p className="c-ch-contact"><span data-donnee>{r.qui.nom}</span><span data-donnee>{r.qui.email}</span></p> : null}
      <div className="c-ch-gestes">
        {geste ? <Lien href={ligne.href} ton="principal" petit>{titre(geste)}</Lien> : null}
        <Lien href={saFiche} {...(geste ? {} : { ton: 'principal' as const })} petit>{titre(`${J}.${geste ? 'sa_fiche' : 'ouvrir_fiche'}`)}</Lien>
        {r.sorte === 'entreprise' ? <Bouton petit onClick={ecrire}>{titre('console.ecran.jour.geste.ecrire')}</Bouton> : null}
        {r.telephone ? <a className="c-btn c-btn-petit" href={lienDuTelephone(r.telephone)}><Icone nom="appel" taille={15} /><span className="c-ch-num" data-donnee>{telephoneLisible(r.telephone)}</span></a> : null}
        {r.sorte === 'entreprise' ? <Bouton petit onClick={appel}>{titre(`${J}.noter_appel`)}</Bouton> : null}
      </div>
    </aside>
  );
}

// Ce que le champ cherche, selon le rôle : la technique n'y trouve que ses écrans.
export const nomDeLaRecherche = (role: Role) => (OUVRE.clients.includes(role) ? 'console.ecran.chercher_label' : `${J}.label_ecran`);
const SUR_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export function Recherche({ role, nomDuLieu, quitter }: { role: Role; nomDuLieu: (l: Lieu) => string; quitter: () => void }) {
  const { moi } = useConsole();
  const api = useApi();
  const [q, setQ] = useState('');
  const [ouverte, setOuverte] = useState(false);
  const [rendu, setRendu] = useState<Rendu | null>(null);
  const [i, setI] = useState(0);
  const [fenetre, setFenetre] = useState<{ sorte: 'appel' | 'ecrire'; r: Resume } | null>(null);
  const zone = useRef<HTMLFormElement>(null), champ = useRef<HTMLInputElement>(null);
  const id = useId();
  const clients = OUVRE.clients.includes(role), cherche = q.trim(), assez = cherche.length >= 2;

  // À chaque lettre, un court silence, puis la question ; une réponse arrivée après une autre frappe ne s'affiche pas.
  useEffect(() => {
    if (!clients || !assez) { setRendu(null); return undefined; }
    let vif = true;
    const t = setTimeout(() => {
      void api<Rendu>('GET', `/console/chercher?q=${encodeURIComponent(cherche)}`).then((r) => { if (vif && r?.statut === 200) { setRendu(r.corps); setI(0); } }).catch(() => undefined);
    }, 140);
    return () => { vif = false; clearTimeout(t); };
  }, [api, cherche, assez, clients]);
  const fermer = useCallback(() => { setOuverte(false); setI(0); }, []);
  useEffect(() => {
    if (!ouverte) return undefined;
    // La loupe du téléphone la referme d'elle-même : deux gestes sur le même toucher la rouvriraient.
    const dehors = (e: MouseEvent) => { const t = e.target as Element; if (!zone.current?.contains(t) && !t.closest('.c-chercher-tel')) { fermer(); quitter(); } };
    document.addEventListener('mousedown', dehors);
    return () => document.removeEventListener('mousedown', dehors);
  }, [ouverte, fermer, quitter]);
  // Partie par le menu, un lien ou « Retour », la recherche se range, ouverte ou déjà refermée : la page suivante ne garde pas ce qu'on y cherchait.
  // Touchée sur la page où l'on vient d'arriver, elle est de cette page : l'annonce du navigateur, qui tarde sur une machine lente, ne l'efface pas (1.390.480 : partie d'une ligne ;
  // 02/01/2027 : par le menu aussi, « Menuiserie » y perdait ses premières lettres et Entrée ouvrait la liste au lieu de la fiche).
  const toucheeSur = useRef<string | null>(null);
  const toucher = () => { toucheeSur.current = location.hash; setOuverte(true); };
  useEffect(() => {
    const parti = () => {
      const commencee = toucheeSur.current === location.hash;
      toucheeSur.current = null;
      if (!commencee) { fermer(); setQ(''); }
    };
    window.addEventListener('hashchange', parti);
    return () => window.removeEventListener('hashchange', parti);
  }, [fermer]);

  const aJour = !clients || !assez || rendu?.q === cherche;
  const lignes = useMemo((): Ligne[] => (assez ? lignesDe(rendu, cherche, role, nomDuLieu)
    : ouverte && clients && !cherche ? vusRecemment().map((v) => ({ cle: `v${v.id}`, groupe: 'recents' as const, icone: null, titre: v.nom, donnee: true, sous: titre(v.cabinet ? 'console.ecran.clients.sorte.cabinet' : `${J}.client`), href: fiche(v), client: null })) : []),
  [assez, rendu, cherche, role, nomDuLieu, clients, ouverte]);
  const ici = lignes[Math.min(i, lignes.length - 1)];
  const resume = ici?.client ? rendu?.resumes[ici.client] ?? null : null;
  const reste = rendu && rendu.total > rendu.clients.length ? rendu.total : 0;
  // Elle se range dans le geste même : attendre l'arrivée sur la page effaçait, sur une machine lente, la recherche suivante déjà commencée.
  const aller = (href: string) => { champ.current?.blur(); fermer(); setQ(''); if (location.hash !== href) location.hash = href; };
  const valider = (e: FormEvent) => {
    e.preventDefault();
    if (ouverte && ici && aJour) { aller(ici.href); return; }
    if (!clients) return;
    // Pas encore de réponse : la seule organisation qui répond ouvre sa fiche, comme dans la recherche de Clients (1.87.10) ; sinon la liste.
    void (async () => {
      const lien = cherche ? await laSeuleFiche(api, { q: cherche }) : null;
      aller(lien ?? `#/clients${cherche ? `?q=${encodeURIComponent(cherche)}` : ''}`);
    })();
  };
  const touche = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && lignes.length) {
      e.preventDefault(); setOuverte(true);
      setI((n) => (Math.min(n, lignes.length - 1) + (e.key === 'ArrowDown' ? 1 : -1) + lignes.length) % lignes.length);
    } else if (e.key === 'Escape' && ouverte) { e.preventDefault(); if (q) setQ(''); else { fermer(); quitter(); } }
  };
  useEffect(() => { if (ouverte) document.getElementById(`${id}-${i}`)?.scrollIntoView({ block: 'nearest' }); }, [i, ouverte, id]);

  const montre = ouverte && (assez || lignes.length > 0 || clients);
  let groupe = '';
  return (
    <>
      <form ref={zone} className="c-recherche c-ch" role="search" onSubmit={valider}>
        <label><span className="c-cache">{titre(nomDeLaRecherche(role))}</span>
          <Icone nom="chercher" taille={17} />
          <input ref={champ} type="search" value={q} role="combobox" aria-expanded={montre} aria-controls={`${id}-liste`} aria-autocomplete="list" autoComplete="off" {...(montre && ici ? { 'aria-activedescendant': `${id}-${Math.min(i, lignes.length - 1)}` } : {})}
            onChange={(e) => { toucher(); setQ(e.target.value); }} onFocus={toucher} onClick={toucher} onKeyDown={touche} placeholder={titre(role === 'direction' ? `${J}.chercher_direction` : clients ? 'console.ecran.chercher' : `${J}.chercher_ecran`)} />
          <kbd className="c-touche" aria-hidden="true">{dire(SUR_MAC ? 'console.ecran.chercher_touche_mac' : 'console.ecran.chercher_touche')}</kbd>
        </label>
        {montre ? (
          <div className={`c-ch-panneau${resume ? ' c-ch-deux' : ''}`}>
            <div className="c-ch-gauche">
              <div role="listbox" id={`${id}-liste`} aria-label={titre(`${J}.resultats`)} aria-busy={!aJour || undefined}>
                {lignes.map((l, n) => {
                  const tete = l.groupe !== groupe ? l.groupe : null; groupe = l.groupe;
                  return (
                    <div key={l.cle} role="presentation">
                      {tete ? <p className="c-ch-groupe" aria-hidden="true">{titre(`${J}.g.${tete}`)}</p> : null}
                      <div role="option" id={`${id}-${n}`} aria-selected={l === ici} className={`c-ch-ligne${l === ici ? ' c-ch-ici' : ''}`} onMouseMove={() => { if (i !== n) setI(n); }} onClick={() => aller(l.href)}>
                        {l.icone ? <span className="c-ch-icone"><Icone nom={l.icone} taille={17} /></span> : <Avatar nom={l.titre} />}
                        <span className="c-ch-texte"><b {...(l.donnee ? { 'data-donnee': true } : {})}><Marque texte={l.titre} q={cherche} /></b><span>{l.sous}</span></span>
                        {l.bout ? <span className="c-ch-bout">{l.bout}</span> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
              {reste ? <a className="c-ch-suite" href={`#/clients?q=${encodeURIComponent(cherche)}`}>{titre(`${J}.tous`, { n: reste })}</a> : null}
              {assez && aJour && !lignes.length ? <p className="c-ch-rien">{phrase(`${J}.rien`, { q: cherche })}</p> : null}
              {assez && !aJour && !lignes.length ? <p className="c-ch-rien">{titre('console.ecran.lecture')}</p> : null}
              {clients ? <p className="c-ch-aide">{phrase(role === 'direction' ? `${J}.aide_direction` : `${J}.aide`)}</p> : null}
            </div>
            {resume && ici ? <Essentiel r={resume} ligne={ici} aujourdhui={moi.aujourdhui} appel={() => { fermer(); setFenetre({ sorte: 'appel', r: resume }); }} ecrire={() => { fermer(); setFenetre({ sorte: 'ecrire', r: resume }); }} /> : null}
          </div>
        ) : null}
        <span className="c-cache" role="status">{montre && assez && aJour ? selon(lignes.length, `${J}.n`) : ''}</span>
      </form>
      {fenetre?.sorte === 'appel' ? <NoterAppel client={fenetre.r} fermer={() => setFenetre(null)} fait={() => setFenetre(null)} /> : null}
      {fenetre?.sorte === 'ecrire' ? <EcrireAuContact client={fenetre.r} contexte={fenetre.r.etat ? contexteDe(fenetre.r.etat) : 'autre'} fermer={() => setFenetre(null)} fait={() => setFenetre(null)} /> : null}
    </>
  );
}
