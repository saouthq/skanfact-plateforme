// Les réglages de la plateforme (docs/console.md C28 ; skanfact docs/cadrage/10-console.md § 2.9 ; maquette
// Reglages.dc.html) : ce qui vaut pour tous les clients, au même endroit, en trois onglets — les offres et leurs prix
// (la grille datée, les abonnés de chaque offre, ce qui se passe autour d'une échéance, tiré du code du serveur), les
// règles fiscales communes (le registre, chaque règle avec sa source et qui l'a relue) et le message affiché en haut de
// l'application des clients. La direction change ; le support lit, pour répondre à un client. Rien n'est inventé : ce que
// la console ne sait pas encore faire (allumer une nouveauté) se dit avec la façon dont il se fait. Un nouveau prix se
// prépare ici (0103), au plus tôt après le préavis, et se retire tant que sa date n'est pas venue.
import { useEffect, useRef, useState } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { enDinars, montant } from '../argent.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { entier } from '../nombres.ts';
import {
  type CodeCabinet, type CodeRegle, type CodeRemise, type Contenus, type Donnees, type Geste, type Message, type Offre, type Periodicite,
  type Public, type QuoiContenu, type QuoiPrix, AJOUTS_PRIX, cabinetEnMots, caseDeContenu, CODES_CABINET, CODES_REMISE, contenuEnMots, enArgent, estModule, etatDuModule, jour, listeDesRelances, MODULES_ACHETABLES, MODULES_DE_CONTENU,
  nomDe, nomDeRegle, nomEtCode, OFFRES_PRIX, optionDuModule, partiront, pourQui, PUBLICS, QUOI_CONTENU, quiPart, regleEnMots, remiseEnMots,
} from '../reglages.ts';
import { jourDe, plusJours, quand } from '../temps.ts';
import { Alerte, Bouton, Champ, Choix, Dialogue, maj, Puce, toast, Vide, Zone } from '../ui.tsx';
import { OffresEtPrix } from './OffresEtPrix.tsx';
import { OngletsDuMenu } from './OngletsDuMenu.tsx';
import { Pilotage } from './Pilotage.tsx';
import { FormatsOfficiels, ReglesFiscales } from './ReglesEtFormats.tsx';

const K = 'console.ecran.reglages';

// Les prix, les règles et les formats sont des réglages ; les messages et le pilotage se rangent sous « Versions et modules » (1.390.494) : même lecture, même écran.
type OngletReglages = 'prix' | 'regles' | 'formats' | 'messages' | 'pilotage';
const ONGLETS_REGLAGES: readonly OngletReglages[] = ['prix', 'regles', 'formats', 'messages', 'pilotage'];

// Sa diffusion, en mots : « vu dans 12 entreprises · caché dans 3 », ou rien tant qu'elle n'est pas lue.
function DitDiffusion({ m }: { m: Message }) {
  if (m.vus === null || m.caches === null) return null;
  return <span className="c-sous c-bloc c-rg-diffusion">{maj(m.vus ? `${selon(m.vus, `${K}.m.vus`)} · ${selon(m.caches, `${K}.m.caches`)}` : selon(0, `${K}.m.vus`))}</span>;
}
// ── Les droits par offre (pilotage, point 8 ; 0233) : module par module, ce que chaque offre ouvre. C'est la MÊME grille
// que « Ce que chaque offre comprend » (onglet Prix), lue ici par module : un changement se prépare par la même fenêtre,
// avec le même préavis. Les modules toujours compris sont dits, et pourquoi : une offre ne ferme jamais une case de
// déclaration (les achats), ni l'application elle-même (les ventes et les fiches). Le titulaire seul les change.
const TOUJOURS_COMPRIS = ['ventes', 'achats', 'declarations'] as const;
function DroitsParOffre({ d, geste }: { d: Donnees; geste: (g: Geste) => void }) {
  const c = d.contenu;
  return (
    <section className="c-carte c-rg c-rg-droits" aria-labelledby="rg-droits">
      <div className="c-al-section-tete">
        <div>
          <h2 id="rg-droits">{titre(`${K}.dr.titre`)}</h2>
          <p className="c-carte-sous">{phrase(`${K}.dr.sous`)}</p>
        </div>
      </div>
      {!d.titulaire ? <Alerte ton="info">{phrase(`${K}.dr.lecture`)}</Alerte> : null}
      <div className="c-defile">
        <table className="c-table c-rg-grille c-rg-droits-grille">
          <thead><tr>
            <th scope="col">{titre(`${K}.dr.col.module`)}</th>
            {OFFRES_PRIX.map((o) => <th key={o} scope="col">{titre(`${K}.p.offre.${o}`)}</th>)}
            {d.titulaire ? <th scope="col" className="c-droite"><span className="c-cache">{titre(`${K}.dr.col.geste`)}</span></th> : null}
          </tr></thead>
          <tbody>
            {MODULES_DE_CONTENU.map((q) => (
              <tr key={q} data-module={q}>
                <td><b>{titre(`${K}.c.quoi.${q}`)}</b><span className="c-sous c-bloc">{phrase(`${K}.dr.aide.${q}`)}</span></td>
                {OFFRES_PRIX.map((o) => {
                  const n = c.duJour[o][q];
                  const venir = c.aVenir.find((v) => v.offre === o && v.quoi === q) ?? null;
                  return (
                    <td key={o} data-libelle={titre(`${K}.p.offre.${o}`)} data-offre={o}>
                      {n === null ? <span data-donnee>—</span> : <Puce ton={n === 1 ? 'actif' : 'hors'}>{maj(etatDuModule(q, n))}</Puce>}
                      {venir ? <span className="c-rg-avenir">{dire(`${K}.c.a_venir`, { valeur: etatDuModule(q, venir.nombre), jour: jour(venir.aPartirDu) })}</span> : null}
                    </td>
                  );
                })}
                {d.titulaire ? (
                  <td className="c-droite">
                    <Bouton petit onClick={() => geste({ sorte: 'contenu', quoi: q, offre: c.duJour.essentiel[q] === 1 ? 'essentiel' : 'complet' })}
                      etiquette={titre(`${K}.dr.changer_de`, { quoi: dire(`${K}.c.quoi.${q}`) })}>{titre(`${K}.dr.changer`)}</Bouton>
                  </td>
                ) : null}
              </tr>
            ))}
            {TOUJOURS_COMPRIS.map((m) => (
              <tr key={m} data-module={m} className="c-rg-toujours">
                <td><b>{titre(`${K}.dr.toujours.${m}`)}</b><span className="c-sous c-bloc">{phrase(`${K}.dr.toujours.${m}_pourquoi`)}</span></td>
                {OFFRES_PRIX.map((o) => <td key={o} data-libelle={titre(`${K}.p.offre.${o}`)}><Puce ton="actif">{titre(`${K}.dr.toujours.compris`)}</Puce></td>)}
                {d.titulaire ? <td className="c-droite"><span className="c-sous">{titre(`${K}.dr.toujours.fixe`)}</span></td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="c-sous">{phrase(`${K}.dr.note`)}</p>
    </section>
  );
}

// ── Messages aux clients ────────────────────────────────────────────────────────────────────────────────────────────
// Ce que voient les clients : la même forme que le bandeau de leur application (web/public/plateforme/message.js).
function Apercu({ sorte, texte }: { sorte: Message['sorte']; texte: string }) {
  return (
    <div className={`c-rg-apercu c-rg-apercu-${sorte}`} role="note">
      <span className="c-rg-apercu-sorte">{titre(`${K}.m.sorte.${sorte}`)}</span>
      <span className="c-rg-apercu-texte" data-donnee>{texte || '…'}</span>
      <span className="c-rg-apercu-fermer" aria-hidden="true">{titre(`${K}.m.plus_tard`)}</span>
    </div>
  );
}
function Messages({ d, geste, peut }: { d: Donnees; geste: (g: Geste) => void; peut: boolean }) {
  const m = d.message;
  const futur = m ? m.du > d.aujourdhui : false;
  return (
    <>
      <section className="c-carte c-rg" aria-labelledby="rg-message">
        <div className="c-al-section-tete">
          <div>
            <h2 id="rg-message">{titre(futur ? `${K}.m.titre_futur` : `${K}.m.titre`)}</h2>
            <p className="c-carte-sous">{phrase(`${K}.m.sous`)}</p>
          </div>
          {peut ? <Bouton ton={m ? 'secondaire' : 'principal'} icone="plus" onClick={() => geste({ sorte: 'ecrire' })}>{titre(`${K}.m.ecrire`)}</Bouton> : null}
        </div>
        {m ? (
          <div className="c-rg-actuel">
            <div className="c-rg-actuel-tete">
              <div>
                <Puce ton={futur ? 'semaine' : 'actif'}>{titre(`${K}.m.sorte.${m.sorte}`)}</Puce>{' '}
                <span className="c-sous">{phrase(futur ? `${K}.m.paraitra` : `${K}.m.affiche`, { du: jour(m.du), au: jour(m.au) })}</span>
                <span className="c-sous c-bloc c-rg-pour">{maj(dire(`${K}.m.pour`, { qui: pourQui(m.cible) }))}</span>
                <DitDiffusion m={m} />
              </div>
              {peut ? <Bouton petit onClick={() => geste({ sorte: 'retirer', message: m })}>{titre(`${K}.m.retirer`)}</Bouton> : null}
            </div>
            <span className="c-champ-libelle">{titre(futur ? `${K}.m.ce_que_verront` : `${K}.m.ce_que_voient`)}</span>
            <Apercu sorte={m.sorte} texte={m.texte} />
            <p className="c-sous">{titre(`${K}.m.ecrit_par`, { nom: m.par, quand: quand(m.le, d.aujourdhui) })} <span data-donnee>« {m.motif} »</span></p>
          </div>
        ) : <Vide icone="info">{phrase(`${K}.m.aucun`)}</Vide>}
      </section>
      <section className="c-carte c-rg" aria-labelledby="rg-passes">
        <div className="c-al-section-tete"><div>
          <h2 id="rg-passes">{titre(`${K}.m.passes`)}</h2>
          <p className="c-carte-sous">{phrase(`${K}.m.passes_sous`)}</p>
        </div></div>
        {d.passes.length ? (
          <div className="c-defile">
            <table className="c-table">
              <thead><tr>
                <th scope="col">{titre(`${K}.m.col.sorte`)}</th><th scope="col">{titre(`${K}.m.col.texte`)}</th>
                <th scope="col">{titre(`${K}.m.col.quand`)}</th><th scope="col">{titre(`${K}.m.col.fin`)}</th>
              </tr></thead>
              <tbody>
                {d.passes.map((p) => (
                  <tr key={p.id}>
                    <td><Puce ton="hors">{titre(`${K}.m.sorte.${p.sorte}`)}</Puce></td>
                    <td data-libelle={titre(`${K}.m.col.texte`)}><span data-donnee>{p.texte}</span>
                      <span className="c-sous c-bloc c-rg-pour">{maj(dire(`${K}.m.pour`, { qui: pourQui(p.cible) }))}</span><DitDiffusion m={p} /></td>
                    <td className="c-rg-nowrap" data-libelle={titre(`${K}.m.col.quand`)}>{dire(`${K}.m.du_au`, { du: jour(p.du), au: jour(p.au) })}
                      <span className="c-sous c-bloc">{dire(`${K}.m.par`, { nom: p.par })}</span></td>
                    <td data-libelle={titre(`${K}.m.col.fin`)}>
                      {p.remplace ? maj(dire(`${K}.m.fin.remplace`, { jour: jour(jourDe(p.retireLe ?? p.le)) }))
                        : p.retireLe ? <>{maj(dire(`${K}.m.fin.retire`, { jour: jour(jourDe(p.retireLe)), nom: p.retirePar ?? '—' }))}{p.retireMotif ? <span className="c-sous c-bloc" data-donnee>« {p.retireMotif} »</span> : null}</>
                          : maj(dire(`${K}.m.fin.fini`, { jour: jour(p.au) }))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Vide icone="info">{phrase(d.message ? `${K}.m.passes_vide_premier` : `${K}.m.passes_vide`)}</Vide>}
      </section>
    </>
  );
}

// ── Les nouveautés qu'on allume (0120, C43) : d'abord pour des entreprises volontaires, puis pour tous ─────────────────
function Nouveautes({ d, geste, peut }: { d: Donnees; geste: (g: Geste) => void; peut: boolean }) {
  return (
    <section className="c-carte c-rg" aria-labelledby="rg-nouveautes">
      <div className="c-al-section-tete"><div>
        <h2 id="rg-nouveautes">{titre(`${K}.n.titre`)}</h2>
        <p className="c-carte-sous">{phrase(`${K}.n.sous`)}</p>
      </div></div>
      {d.nouveautes.length ? d.nouveautes.map((n) => (
        <div key={n.code} className="c-rg-actuel c-rg-nv" data-nouveaute={n.code}>
          <div className="c-rg-actuel-tete">
            <div>
              <h3 className="c-rg-nv-nom" data-donnee>{n.nom}</h3>{' '}
              <Puce ton={n.ouverte ? 'actif' : n.allumees.length ? 'semaine' : 'hors'}>
                {n.ouverte ? titre(`${K}.n.pour_tous`) : n.allumees.length ? selon(n.allumees.length, `${K}.n.volontaires`, { n: entier(n.allumees.length) }) : titre(`${K}.n.personne`)}
              </Puce>
            </div>
            {peut ? (
              <div className="c-rg-nv-gestes">
                {n.ouverte ? <Bouton petit onClick={() => geste({ sorte: 'refermer', n })}>{titre(`${K}.n.refermer`)}</Bouton> : (
                  <>
                    <Bouton petit icone="plus" onClick={() => geste({ sorte: 'allumer', n })}>{titre(`${K}.n.allumer`)}</Bouton>
                    <Bouton petit ton="danger" onClick={() => geste({ sorte: 'ouvrir', n })}>{titre(`${K}.n.ouvrir`)}</Bouton>
                  </>
                )}
              </div>
            ) : null}
          </div>
          <p className="c-sous" data-donnee>{n.quoi}</p>
          {n.ouverte ? (
            <p className="c-sous">{maj(dire(`${K}.n.ouverte_par`, { jour: jour(jourDe(n.ouverte.le)), nom: n.ouverte.par }))} <span data-donnee>« {n.ouverte.motif} »</span></p>
          ) : null}
          {n.allumees.length ? (
            <div className="c-defile">
              <table className="c-table c-rg-nv-table">
                <caption className="c-cache">{titre(`${K}.n.qui`, { nom: n.nom })}</caption>
                <thead><tr>
                  <th scope="col">{titre(`${K}.n.col.entreprise`)}</th><th scope="col">{titre(`${K}.n.col.depuis`)}</th>
                  <th scope="col">{titre(`${K}.n.col.motif`)}</th>{peut ? <th scope="col"><span className="c-cache">{titre(`${K}.n.col.geste`)}</span></th> : null}
                </tr></thead>
                <tbody>
                  {n.allumees.map((a) => (
                    <tr key={a.entreprise}>
                      <td><span data-donnee>{a.nom}</span>{a.numero ? <span className="c-sous c-bloc" data-donnee>{a.numero}</span> : null}</td>
                      <td className="c-rg-nowrap" data-libelle={titre(`${K}.n.col.depuis`)}>{jour(jourDe(a.le))}<span className="c-sous c-bloc">{dire(`${K}.n.par`, { nom: a.par })}</span></td>
                      <td data-libelle={titre(`${K}.n.col.motif`)}><span data-donnee>« {a.motif} »</span></td>
                      {peut ? <td><Bouton petit onClick={() => geste({ sorte: 'eteindre', n, a })} etiquette={titre(`${K}.n.eteindre_pour`, { nom: a.nom })}>{titre(`${K}.n.eteindre`)}</Bouton></td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )) : <Vide icone="info">{phrase(`${K}.n.aucune`)}</Vide>}
    </section>
  );
}

// Ouvrir ou refermer une nouveauté : ce qu'il advient des volontaires d'avant se dit selon leur nombre (aucune, une, plusieurs).
const volontaires = (g: Geste, p: string) => {
  if (!((g.sorte === 'ouvrir' && p === 'p3') || (g.sorte === 'refermer' && p === 'p2'))) return '';
  const n = g.n.allumees.length;
  return n === 0 ? '_0' : n === 1 ? '_1' : '_n';
};

// ── Les gestes : chacun dit ce qui va se passer, demande son motif, et entre au journal ─────────────────────────────
function FenetreGeste({ g, d, fermer, fait }: { g: Exclude<Geste, { sorte: 'prix' } | { sorte: 'regle' } | { sorte: 'contenu' } | { sorte: 'remise' } | { sorte: 'cabinet' }>; d: Donnees; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [reluePar, setReluePar] = useState('');
  const [avis, setAvis] = useState<'juste' | 'a_corriger'>('juste');
  const [dit, setDit] = useState('');
  const [sorte, setSorte] = useState<Message['sorte']>('nouveaute');
  const [texte, setTexte] = useState('');
  const [du, setDu] = useState(d.aujourdhui);
  const [au, setAu] = useState(plusJours(d.aujourdhui, 7));
  const [cible, setCible] = useState<Public | 'tous'>('tous');
  const [jours, setJours] = useState(d.preavis ? String(d.preavis.jours) : '');
  const [numero, setNumero] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const choisissables = d.factures.possibles.filter((p) => p.entreprise !== d.factures.editeur?.entreprise);
  // Rien de choisi d'avance : une seule entreprise possible (un essai) partait désignée d'un clic (Skander, 28/12/2026).
  const [entreprise, setEntreprise] = useState('');
  // Ceux que je dis être des essais : rangés avec les organisations de test avant de désigner, ils ne se facturent pas. `ranges` : déjà faits, si la suite est refusée.
  const [essais, setEssais] = useState<ReadonlySet<string>>(new Set());
  const [ranges, setRanges] = useState<ReadonlySet<string>>(new Set());
  const refuser = (champ: string, cle: string) => { setRefus(phrase(cle)); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const envoyer = () => {
    if (g.sorte === 'relire' && reluePar.trim().length < 3) { refuser('qui', `${K}.g.relire.qui_court`); return; }
    if (g.sorte === 'ecrire') {
      const t = texte.trim();
      if (t.length < 10 || t.length > 240) { refuser('texte', `${K}.g.ecrire.texte_longueur`); return; }
      if (/[<>]/.test(t)) { refuser('texte', `${K}.g.ecrire.sans_balise`); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(du) || du < d.aujourdhui) { refuser('du', `${K}.g.ecrire.du_passe`); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(au) || au < du) { refuser('au', `${K}.g.ecrire.au_avant`); return; }
      if (au > plusJours(du, 30)) { refuser('au', `${K}.g.ecrire.trente_jours`); return; }
    }
    if (g.sorte === 'preavis' && (!/^\d{1,3}$/.test(jours.trim()) || Number(jours) > 365)) { refuser('jours', `${K}.g.preavis.jours_illisible`); return; }
    // Le numéro de client, tel qu'on se le dit (« E-0012 », « e12 ») ; la base retrouve l'entreprise.
    if (g.sorte === 'allumer' && !/^E-?\d{1,9}$/i.test(numero.trim())) { refuser('numero', `${K}.g.allumer.numero_illisible`); return; }
    if (g.sorte === 'editeur' && !entreprise) { refuser('entreprise', `${K}.g.editeur.a_choisir`); return; }
    if (motif.trim().length < 3) { refuser('motif', 'console.ecran.geste.motif_court'); return; }
    void (async () => {
      setOccupe(true);
      try {
        if (g.sorte === 'editeur') for (const x of enAttente.filter((y) => essais.has(y.id) && !ranges.has(y.id))) {
          const r = await api('POST', `/console/${x.sorte === 'cabinet' ? 'cabinets' : 'entreprises'}/${x.id}/test`, { motif: motif.trim(), ...(x.sorte === 'cabinet' ? { avecDossiers: true } : { memeEmise: true }) });
          if (!r) return;
          if (r.statut !== 200) { setRefus(titre(`${K}.g.editeur.essai_refuse`, { nom: x.nom, motif: refusDe(r) })); return; }
          setRanges((s) => new Set([...s, x.id]));
        }
        const res = g.sorte === 'relire' ? await api('POST', `/console/reglages/regles/${g.regle.id}/relire`, { reluePar: reluePar.trim(), avis, dit: dit.trim() || null, motif: motif.trim() })
          : g.sorte === 'ecrire' ? await api('POST', '/console/reglages/messages', { sorte, texte: texte.trim(), du, au, motif: motif.trim(), cible })
            : g.sorte === 'editeur' ? await api('POST', '/console/reglages/factures/editeur', { entreprise, motif: motif.trim() })
              : g.sorte === 'retirer_prix' ? await api('POST', '/console/reglages/prix/retirer', { quoi: g.quoi, periodicite: g.v.periodicite, aPartirDu: g.v.aPartirDu, motif: motif.trim() })
                : g.sorte === 'retirer_contenu' ? await api('POST', '/console/reglages/contenu/retirer', { offre: g.v.offre, quoi: g.v.quoi, aPartirDu: g.v.aPartirDu, motif: motif.trim() })
                : g.sorte === 'retirer_remise' ? await api('POST', '/console/reglages/remise/retirer', { code: g.v.code, aPartirDu: g.v.aPartirDu, motif: motif.trim() })
                : g.sorte === 'retirer_cabinet' ? await api('POST', '/console/reglages/cabinet/retirer', { code: g.v.code, aPartirDu: g.v.aPartirDu, motif: motif.trim() })
                : g.sorte === 'preavis' ? await api('POST', '/console/reglages/preavis', { jours: Number(jours.trim()), motif: motif.trim() })
                : g.sorte === 'allumer' ? await api('POST', `/console/reglages/nouveautes/${g.n.code}/allumer`, { numero: numero.trim(), motif: motif.trim() })
                : g.sorte === 'eteindre' ? await api('POST', `/console/reglages/nouveautes/${g.n.code}/eteindre`, { entreprise: g.a.entreprise, motif: motif.trim() })
                : g.sorte === 'ouvrir' || g.sorte === 'refermer' ? await api('POST', `/console/reglages/nouveautes/${g.n.code}/${g.sorte}`, { motif: motif.trim() })
                  : await api('POST', `/console/reglages/messages/${g.message.id}/retirer`, { motif: motif.trim() });
        if (!res) return;
        if (res.statut === 200 || res.statut === 201) { toast(phrase(`${K}.g.${g.sorte}.fait`)); fait(); return; }
        setRefus(refusDe(res));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const choisie = choisissables.find((p) => p.entreprise === entreprise);
  const enAttente = quiPart(d.factures.enAttente ?? [], choisie?.entreprise);
  const valeurs = g.sorte === 'relire' ? { regle: nomDeRegle(g.regle) } : g.sorte === 'retirer' ? { du: jour(g.message.du), au: jour(g.message.au) }
    : g.sorte === 'editeur' ? { nom: choisie?.raisonSociale ?? dire(`${K}.g.editeur.celle_choisie`) } : g.sorte === 'retirer_prix' || g.sorte === 'retirer_contenu' || g.sorte === 'retirer_remise' || g.sorte === 'retirer_cabinet' ? { jour: jour(g.v.aPartirDu) }
      : g.sorte === 'preavis' ? { n: d.preavis?.jours ?? '—' }
        : g.sorte === 'eteindre' ? { nom: g.n.nom, entreprise: g.a.nom } : g.sorte === 'allumer' || g.sorte === 'ouvrir' || g.sorte === 'refermer' ? { nom: g.n.nom, n: entier(g.n.allumees.length) } : {};
  const sous = g.sorte === 'relire' ? nomEtCode(g.regle) : g.sorte === 'retirer' ? g.message.texte
    : g.sorte === 'retirer_prix' ? titre(`${K}.p.venir.titre`, { quoi: nomDe(g.quoi), periode: dire(`${K}.p.periode.${g.v.periodicite}`), prix: montant(g.v.ht), jour: jour(g.v.aPartirDu) })
      : g.sorte === 'retirer_contenu' ? titre(`${K}.c.venir.titre`, { offre: dire(`${K}.p.offre.${g.v.offre}`), jour: jour(g.v.aPartirDu), dit: contenuEnMots(g.v.quoi, g.v.nombre) })
        : g.sorte === 'retirer_remise' ? titre(`${K}.rm.venir`, { nom: dire(`${K}.rm.nom.${g.v.code}`), dit: remiseEnMots(g.v.code, g.v.taux, g.v.mois), jour: jour(g.v.aPartirDu) })
        : g.sorte === 'retirer_cabinet' ? titre(`${K}.rm.venir`, { nom: dire(`${K}.cb.nom.${g.v.code}`), dit: cabinetEnMots(g.v.code, g.v.valeur), jour: jour(g.v.aPartirDu) })
          : g.sorte === 'eteindre' ? `${g.n.nom} · ${g.a.nom}` : g.sorte === 'allumer' || g.sorte === 'ouvrir' || g.sorte === 'refermer' ? g.n.nom
            : undefined;
  const remplace = g.sorte === 'ecrire' && d.message;
  const ceQuiVa = (
    <div className="c-al-ce-qui-va">
      <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
      <ul>
        {g.sorte === 'ecrire'
          ? [remplace ? 'p1_remplace' : 'p1', 'p2', 'p3', 'p4'].map((p) => <li key={p}>{phrase(`${K}.g.ecrire.${p}`)}</li>)
          : ['p1', 'p2', 'p3'].map((p) => <li key={p}>{phrase(`${K}.g.${g.sorte}.${p}${volontaires(g, p)}`, valeurs)}</li>)}
        {g.sorte === 'editeur' ? <li>{maj(`${partiront(enAttente.filter((x) => !essais.has(x.id)), choisie?.entreprise, choisie?.sansRib === true)}.`)}</li> : null}
      </ul>
    </div>
  );
  return (
    <Dialogue titre={titre(`${K}.g.${g.sorte}.titre`, valeurs)} sous={sous}
      sousDonnee={g.sorte === 'retirer' || (g.sorte === 'relire' && !g.regle.valeurLue.connue) || g.sorte === 'allumer' || g.sorte === 'eteindre' || g.sorte === 'ouvrir' || g.sorte === 'refermer'}
      fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton={g.sorte === 'ouvrir' ? 'danger' : 'principal'} occupe={occupe} onClick={envoyer}>{titre(`${K}.g.${g.sorte}.bouton`)}</Bouton>
      </>}>
      {g.sorte === 'editeur' ? null : ceQuiVa}
      {g.sorte === 'relire' ? (
        <>
          <Champ libelle={titre(`${K}.g.relire.qui`)} aide={phrase(`${K}.g.relire.qui_aide`)} valeur={reluePar} changer={setReluePar} premier {...fauteDe('qui')} />
          <Choix libelle={titre(`${K}.g.relire.avis`)} valeur={avis} changer={(v) => setAvis(v === 'a_corriger' ? 'a_corriger' : 'juste')}
            options={[{ valeur: 'juste', texte: titre(`${K}.g.relire.avis_juste`) }, { valeur: 'a_corriger', texte: titre(`${K}.g.relire.avis_corriger`) }]} />
          <Zone libelle={titre(`${K}.g.relire.dit`)} aide={phrase(`${K}.g.relire.dit_aide`)} valeur={dit} changer={setDit} max={1000} />
        </>
      ) : null}
      {g.sorte === 'preavis' ? (
        <Champ libelle={titre(`${K}.g.preavis.jours`)} aide={phrase(`${K}.g.preavis.jours_aide`, valeurs)} type="number" inputMode="numeric" min={0} max={365}
          valeur={jours} changer={setJours} premier {...fauteDe('jours')} />
      ) : null}
      {g.sorte === 'allumer' ? (
        <Champ libelle={titre(`${K}.g.allumer.numero`)} aide={phrase(`${K}.g.allumer.numero_aide`)} valeur={numero} changer={setNumero} premier {...fauteDe('numero')} />
      ) : null}
      {g.sorte === 'editeur' ? (
        <>
          <Choix libelle={titre(`${K}.g.editeur.laquelle`)} valeur={entreprise} changer={(v) => { setEntreprise(v); setRefus(null); }} {...fauteDe('entreprise')}
            aide={[choisie?.role === 'administrateur' ? phrase(`${K}.g.editeur.administrateur`, { nom: choisie.proprietaire ?? '—' }) : choisie ? null : phrase(`${K}.g.editeur.laquelle_aide`),
              choisie?.sansRib ? phrase(`${K}.g.editeur.sans_rib`) : null].filter(Boolean).join(' ') || undefined}
            options={[{ valeur: '', texte: titre(`${K}.g.editeur.choisir`) }, ...choisissables.map((p) => ({ valeur: p.entreprise, texte: p.matricule ? `${p.raisonSociale} · ${p.matricule}` : p.raisonSociale, donnee: true }))]} />
          {choisie || !d.factures.monAdresse ? null : <p className="c-sous c-ed-pas-la" data-donnee>{phrase(`${K}.g.editeur.pas_la`, { email: d.factures.monAdresse })}</p>}
          {enAttente.length ? (
            <fieldset className="c-ed-attente">
              <legend className="c-champ-libelle">{titre(`${K}.g.editeur.attente`)}</legend>
              <p className="c-champ-aide">{phrase(`${K}.g.editeur.attente_aide`)}</p>
              <ul>{enAttente.map((x) => (
                <li key={x.id}><label>
                  <input type="checkbox" checked={essais.has(x.id)} disabled={occupe || ranges.has(x.id)} onChange={(e) => { const s = new Set(essais); if (e.target.checked) s.add(x.id); else s.delete(x.id); setEssais(s); }} />
                  <span><b data-donnee>{x.nom}</b><span className="c-sous" data-donnee>{x.sorte === 'client' ? `${maj(dire(`${K}.p.offre.${x.offre}`))}, ${dire(`${K}.p.periode.${x.periodicite}`)}`
                    : maj(x.tenus ? selon(x.tenus, `${K}.g.editeur.attente_cabinet`) : dire(`${K}.g.editeur.attente_cabinet_seul`))}</span></span>
                  <Puce ton={essais.has(x.id) ? 'hors' : 'actif'}>{dire(`${K}.g.editeur.${essais.has(x.id) ? 'attente_essai' : 'attente_facture'}`)}</Puce>
                </label></li>))}</ul>
            </fieldset>
          ) : null}
          {/* Le choix d'abord : ce qui va se passer dépend de lui. */}
          {ceQuiVa}
        </>
      ) : null}
      {g.sorte === 'ecrire' ? (
        <>
          <Choix libelle={titre(`${K}.g.ecrire.sorte`)} valeur={sorte} changer={(v) => setSorte(v === 'maintenance' ? 'maintenance' : 'nouveaute')}
            options={[{ valeur: 'nouveaute', texte: titre(`${K}.m.sorte.nouveaute`) }, { valeur: 'maintenance', texte: titre(`${K}.m.sorte.maintenance`) }]} />
          {/* À qui (0139, C63) : chaque public dit combien d'entreprises il atteint aujourd'hui, avant le geste. */}
          <Choix libelle={titre(`${K}.g.ecrire.qui`)} aide={maj(`${selon(d.portee[cible], `${K}.g.ecrire.qui_aide`)}.`)} valeur={cible}
            changer={(v) => setCible((['tous', ...PUBLICS] as const).find((x) => x === v) ?? 'tous')}
            options={(['tous', ...PUBLICS] as const).map((x) => ({ valeur: x, texte: titre(`${K}.g.ecrire.qui_choix`, { qui: dire(`${K}.m.public.${x}`), n: entier(d.portee[x]) }) }))} />
          <Zone libelle={titre(`${K}.g.ecrire.texte`)} aide={phrase(`${K}.g.ecrire.texte_aide`, { n: entier(texte.trim().length) })} valeur={texte} changer={setTexte} max={240} premier {...fauteDe('texte')} />
          <div className="c-rg-dates">
            <Champ libelle={titre(`${K}.g.ecrire.du`)} type="date" valeur={du} changer={setDu} {...fauteDe('du')} />
            <Champ libelle={titre(`${K}.g.ecrire.au`)} type="date" valeur={au} changer={setAu} {...fauteDe('au')} />
          </div>
          <span className="c-champ-libelle">{titre(`${K}.m.ce_que_verront`)}</span>
          <Apercu sorte={sorte} texte={texte.trim()} />
        </>
      ) : null}
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.g.${g.sorte}.motif_aide`, valeurs)} valeur={motif} changer={setMotif} {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Préparer un nouveau prix (0103) : ce qui change, le montant, la date ; l'aperçu du serveur dit le prix d'aujourd'hui,
// l'écart et qui l'a aujourd'hui, avant le geste ─────────────────────────────────────────────────────────────────────
type ApercuPrix = { avant: string | null; apres: string; ecart: { sens: 'hausse' | 'baisse'; dixiemes: number } | null; plusTot: string | null;
  abonnes: number | null; dejaAVenir: string | null };
const CHOIX_PRIX = [...OFFRES_PRIX, ...AJOUTS_PRIX].flatMap((q) => (['annuel', 'mensuel'] as const).map((p) => ({ quoi: q as QuoiPrix, periodicite: p })));
function FenetrePrix({ d, fermer, fait }: { d: Donnees; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const plusTot = d.preavis ? plusJours(d.aujourdhui, d.preavis.jours) : d.aujourdhui;
  const [choix, setChoix] = useState(0);
  const [tape, setTape] = useState('');
  const [date, setDate] = useState(plusTot);
  const [motif, setMotif] = useState('');
  const [apercu, setApercu] = useState<ApercuPrix | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const tour = useRef(0);
  const { quoi, periodicite } = CHOIX_PRIX[choix] ?? { quoi: 'essentiel' as QuoiPrix, periodicite: 'annuel' as Periodicite };
  const ligne = quoi === 'essentiel' || quoi === 'complet' ? d.grille.find((l) => l.offre === quoi) : d.ajouts.find((l) => l.option === quoi);
  const aujourdhui = ligne?.[periodicite]?.ht ?? null;
  const dateLisible = /^\d{4}-\d{2}-\d{2}$/.test(date);
  useEffect(() => {
    const t = ++tour.current;
    // (1.383.0, CONSOLE-14) une date d'avant le préavis, ou illisible, se juge DANS l'aperçu : il affichait la hausse et
    // « vaudra à partir du 01/01/2020 », bouton actif, sous une aide qui disait le contraire.
    if (tape.trim() && (!dateLisible || date < plusTot)) { setApercu(null); setRefus(phrase(`${K}.g.prix.trop_tot`, { jour: jour(plusTot) })); setFaute((f) => (f?.champ === 'date' ? f : { champ: 'date', n: (f?.n ?? 0) + 1 })); return undefined; }
    setFaute((f) => (f?.champ === 'date' ? null : f));
    if (!tape.trim() || !dateLisible) { setApercu(null); return undefined; }
    const minuteur = setTimeout(() => {
      void (async () => {
        try {
          const r = await api<ApercuPrix>('POST', '/console/reglages/prix', { quoi, periodicite, montant: tape, aPartirDu: date, motif: '', apercu: true });
          if (!r || t !== tour.current) return;
          if (r.statut === 200) { setApercu(r.corps); setRefus(null); } else { setApercu(null); setRefus(refusDe(r)); }
        } catch (x) { if (t === tour.current) setRefus(panneDe(x)); }
      })();
    }, 300);
    return () => clearTimeout(minuteur);
  }, [choix, tape, date]);
  const refuser = (champ: string, cle: string, valeurs = {}) => { setRefus(phrase(cle, valeurs)); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const faire = () => {
    if (!tape.trim() || !apercu) { refuser('montant', `${K}.g.prix.montant_illisible`); return; }
    if (!dateLisible || date < plusTot) { refuser('date', `${K}.g.prix.trop_tot`, { jour: jour(plusTot) }); return; }
    if (motif.trim().length < 3) { refuser('motif', 'console.ecran.geste.motif_court'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/reglages/prix', { quoi, periodicite, montant: tape, aPartirDu: date, motif: motif.trim() });
        if (!r) return;
        if (r.statut === 201) { toast(phrase(`${K}.g.prix.fait`)); fait(); return; }
        setRefus(refusDe(r));
        if (typeof r.corps.champ === 'string') setFaute((f) => ({ champ: r.corps.champ as string, n: (f?.n ?? 0) + 1 }));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const pourcent = (dixiemes: number) => `${Math.floor(dixiemes / 10)},${dixiemes % 10}`;
  // Un écart de moitié ou plus, dans un sens ou dans l'autre, est presque toujours une faute de période (le prix à l'année
  // tapé pour le mois) : il se dit avant le geste, en couleur, à la place de l'écart.
  const fort = (apercu?.ecart?.dixiemes ?? 0) >= 500;
  return (
    <Dialogue titre={titre(`${K}.g.prix.titre`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={!apercu || !!apercu.dejaAVenir} onClick={faire}>{titre(`${K}.g.prix.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((p) => <li key={p}>{phrase(`${K}.g.prix.${p}`, { jour: dateLisible && date >= plusTot ? jour(date) : '…' })}</li>)}</ul>
      </div>
      <Choix libelle={titre(`${K}.g.prix.quoi`)} valeur={String(choix)} changer={(v) => setChoix(Number(v))}
        options={CHOIX_PRIX.map((c, i) => ({ valeur: String(i), texte: `${maj(nomDe(c.quoi))}, ${dire(`${K}.p.periode.${c.periodicite}`)}` }))} />
      <div className="c-rg-dates">
        <Champ libelle={titre(`${K}.g.prix.montant`)} inputMode="decimal" autoComplete="off" valeur={tape} changer={setTape} premier {...fauteDe('montant')}
          aide={aujourdhui ? phrase(`${K}.g.prix.montant_aide`, { prix: montant(aujourdhui) }) : phrase(`${K}.g.prix.montant_aide_sans`)} />
        <Champ libelle={titre(`${K}.g.prix.date`)} type="date" min={plusTot} valeur={date} changer={setDate} {...fauteDe('date')}
          aide={phrase(`${K}.g.prix.date_aide`, { jour: jour(plusTot) })} />
      </div>
      {/* L'aperçu garde sa place dès l'ouverture, comme dans la fenêtre de facture : le motif, dessous, ne bouge pas pendant
          qu'on tape le prix. Un prix déjà préparé pour ce choix se dit à la place du nombre d'abonnés, sans rien pousser. */}
      <div className="c-champs">
        <span className="c-champ-libelle">{titre(`${K}.g.prix.apercu`)}</span>
        <div className="c-apercu-zone c-rg-prix-zone">
          {apercu ? (
            <div className="c-rg-prix-apercu" role="status">
              <p>
                {apercu.avant ? <><del data-donnee>{montant(apercu.avant)}</del> → </> : null}<ins data-donnee>{montant(apercu.apres)}</ins>
                {' '}{dire(`${K}.g.prix.ht`, { periode: dire(`${K}.p.periode.${periodicite}`) })}
                {apercu.ecart ? <span className={`c-sous c-bloc${fort ? ' c-rg-prix-attention' : ''}`}>{maj(dire(`${K}.g.prix.${apercu.ecart.sens}${fort ? '_forte' : ''}`,
                  { pourcent: pourcent(apercu.ecart.dixiemes), periode: dire(`${K}.p.periode.${periodicite}`) }))}</span> : null}
              </p>
              {apercu.dejaAVenir ? <p className="c-rg-prix-attention">{phrase(`${K}.g.prix.deja`, { jour: jour(apercu.dejaAVenir) })}</p>
                : apercu.abonnes !== null ? <p className="c-sous">{maj(selon(apercu.abonnes, `${K}.g.prix.abonnes`))}</p> : null}
            </div>
          ) : refus ? <p className="c-apercu-attente c-apercu-refus">{refus}</p>
            : <p className="c-apercu-attente">{phrase(tape.trim() ? 'console.ecran.geste.apercu_calcul' : `${K}.g.prix.apercu_attente`)}</p>}
        </div>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.g.prix.motif_aide`)} valeur={motif} changer={setMotif} {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus && apercu ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Changer une règle de l'abonnement (0104) : la nouvelle valeur, ce qu'elle change, son motif ─────────────────────────
// L'aperçu se calcule ici, sur ce que l'écran a lu : la règle d'aujourd'hui et la nouvelle, en mots ; pour la grâce,
// les entreprises qui y sont aujourd'hui (elles gardent la leur). La base vérifie les bornes à son tour.
const BORNES: Record<CodeRegle, { min: number; max: number; plusieurs: boolean }> = {
  essai: { min: 7, max: 90, plusieurs: false }, grace: { min: 0, max: 30, plusieurs: false }, relances: { min: 1, max: 60, plusieurs: true },
};
// Ce qu'on a tapé, lu : une liste de jours entiers dans les bornes, chacun une fois (les relances du plus loin au plus près),
// ou rien si ce n'est pas lisible.
function lireJours(code: CodeRegle, tape: string): number[] | null {
  const b = BORNES[code];
  const morceaux = tape.split(/[\s,;]+/).filter(Boolean);
  if (!morceaux.length || (!b.plusieurs && morceaux.length > 1) || morceaux.length > 5 || !morceaux.every((m) => /^\d{1,3}$/.test(m))) return null;
  const jours = morceaux.map(Number);
  if (jours.some((n) => n < b.min || n > b.max) || new Set(jours).size !== jours.length) return null;
  return jours.sort((a, b2) => b2 - a);
}
function FenetreRegle({ code, d, fermer, fait }: { code: CodeRegle; d: Donnees; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const avant = d.regles[code]?.jours ?? null;
  const [tape, setTape] = useState(avant ? [...avant].sort((a, b) => b - a).join(', ') : '');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const jours = lireJours(code, tape);
  const meme = jours !== null && avant !== null && jours.join(',') === [...avant].sort((a, b) => b - a).join(',');
  const refuser = (champ: string, cle: string) => { setRefus(phrase(cle)); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const envoyer = () => {
    if (jours === null) { refuser('jours', `${K}.g.regle.illisible.${code}`); return; }
    if (meme) { refuser('jours', `${K}.g.regle.meme`); return; }
    if (motif.trim().length < 3) { refuser('motif', 'console.ecran.geste.motif_court'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', '/console/reglages/regle', { code, jours, motif: motif.trim() });
        if (!res) return;
        if (res.statut === 200) { toast(phrase(`${K}.g.regle.fait`)); fait(); return; }
        setRefus(refusDe(res));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const enMots = (j: number[] | null) => (code === 'relances' && j ? listeDesRelances(j) : code === 'grace' && j ? selon(j[0] ?? 0, `${K}.p.f.grace`) : j ? dire(`${K}.g.regle.n_jours`, { n: j[0] ?? 0 }) : '—');
  return (
    <Dialogue titre={titre(`${K}.g.regle.titre.${code}`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={jours === null || meme} onClick={envoyer}>{titre(`${K}.g.regle.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{[`${code}.p1`, `${code}.p2`, 'p3'].map((p) => <li key={p}>{phrase(`${K}.g.regle.${p}`)}</li>)}</ul>
      </div>
      <Champ libelle={titre(`${K}.g.regle.jours.${code}`)} aide={phrase(`${K}.g.regle.aide.${code}`, { avant: enMots(avant) })}
        inputMode={code === 'relances' ? 'text' : 'numeric'} autoComplete="off" valeur={tape} changer={setTape} premier {...fauteDe('jours')} />
      {/* L'aperçu garde sa place dès l'ouverture : le motif, dessous, ne bouge pas pendant qu'on tape. */}
      <div className="c-champs">
        <span className="c-champ-libelle">{titre(`${K}.g.regle.apercu`)}</span>
        <div className="c-apercu-zone c-rg-prix-zone">
          {jours && !meme ? (
            <div className="c-rg-prix-apercu" role="status">
              <p>{avant ? <><del data-donnee>{maj(enMots(avant))}</del> → </> : null}<ins data-donnee>{maj(enMots(jours))}</ins></p>
              {code !== 'relances' ? <p className="c-sous">{regleEnMots(code, jours)}</p> : null}
              {code === 'grace' ? <p className="c-sous">{maj(selon(d.echeance.enGrace, `${K}.g.regle.en_grace`))}</p> : null}
              {code === 'essai' ? <p className="c-sous">{maj(selon(d.essai.enCours, `${K}.p.essais`))}.</p> : null}
            </div>
          ) : <p className={`c-apercu-attente${tape.trim() && jours === null ? ' c-apercu-refus' : ''}`}>
            {phrase(meme ? `${K}.g.regle.meme` : tape.trim() && jours === null ? `${K}.g.regle.illisible.${code}` : `${K}.g.regle.apercu_attente`)}</p>}
        </div>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.g.regle.motif_aide`)} valeur={motif} changer={setMotif} {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus && jours !== null && !meme ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Changer ce qu'une offre comprend (0105) : la ligne, la nouvelle valeur, la date ; l'aperçu, calculé sur ce que
// l'écran a lu, dit ce qui change, qui l'a aujourd'hui, et ce qui demande un regard (une offre qui comprendrait plus que
// Complet, un module que des abonnés perdraient). La base vérifie le préavis et les bornes à son tour.
// Ce que comprendra une offre un jour donné : le dernier changement préparé avant ce jour, sinon celui d'aujourd'hui.
function contenuAu(c: Contenus, offre: Offre, quoi: QuoiContenu, jourVise: string): number | null {
  const prepares = c.aVenir.filter((v) => v.offre === offre && v.quoi === quoi && v.aPartirDu <= jourVise).sort((a, b) => (a.aPartirDu < b.aPartirDu ? -1 : 1));
  return prepares.at(-1)?.nombre ?? c.duJour[offre][quoi];
}
function FenetreContenu({ d, offreDepart, quoiDepart, fermer, fait }: { d: Donnees; offreDepart?: Offre | undefined; quoiDepart?: QuoiContenu | undefined; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const plusTot = d.preavis ? plusJours(d.aujourdhui, d.preavis.jours) : d.aujourdhui;
  // L'offre, puis ce qui change : deux listes courtes plutôt qu'une longue. Le nombre tapé reste quand on change d'offre,
  // pas quand on change de ligne (il ne compterait plus la même chose). Un module se propose d'emblée dans l'autre état
  // que le sien aujourd'hui : c'est le seul changement possible.
  // (1.388.78) Ouverte depuis « Droits par offre », la fenêtre part de la ligne et de l'offre choisies.
  const [offre, setOffre] = useState<Offre>(offreDepart ?? 'essentiel');
  const [quoi, setQuoi] = useState<QuoiContenu>(quoiDepart ?? 'caisses');
  const [tape, setTape] = useState('');
  const inverseDe = (o: Offre, q: QuoiContenu): '1' | '0' => (d.contenu.duJour[o][q] === 1 ? '0' : '1');
  const [module, setModule] = useState<'1' | '0'>(inverseDe(offreDepart ?? 'essentiel', quoiDepart ?? 'caisses'));
  const [refus, setRefus] = useState<string | null>(null);
  const choisir = (o: Offre, q: QuoiContenu) => {
    if (q !== quoi) setTape('');
    setOffre(o); setQuoi(q); setModule(inverseDe(o, q)); setRefus(null);
  };
  const [date, setDate] = useState(plusTot);
  const [motif, setMotif] = useState('');
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const avant = d.contenu.duJour[offre][quoi];
  const dateLisible = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const nombre = estModule(quoi) ? Number(module) : /^\d{1,4}$/.test(tape.trim()) && Number(tape) <= 1000 ? Number(tape) : null;
  const deja = d.contenu.aVenir.find((v) => v.offre === offre && v.quoi === quoi) ?? null;
  const meme = nombre !== null && nombre === avant;
  // Ce jour-là, l'autre offre : Essentiel ne devrait jamais comprendre plus que Complet (la carte de Complet dit « Tout
  // Essentiel »).
  const autre: Offre = offre === 'essentiel' ? 'complet' : 'essentiel';
  const chezLAutre = dateLisible ? contenuAu(d.contenu, autre, quoi, date) : null;
  const inverse = nombre !== null && chezLAutre !== null && (offre === 'essentiel' ? nombre > chezLAutre : nombre < chezLAutre);
  const ligne = d.grille.find((l) => l.offre === offre);
  const abonnes = ligne ? ligne.abonnes.annuel + ligne.abonnes.mensuel : 0;
  const refuser = (champ: string, cle: string, valeurs = {}) => { setRefus(phrase(cle, valeurs)); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const faire = () => {
    if (nombre === null) { refuser('nombre', `${K}.g.contenu.illisible`); return; }
    if (deja) { refuser('nombre', `${K}.g.contenu.deja`, { jour: jour(deja.aPartirDu) }); return; }
    if (meme) { refuser('nombre', `${K}.g.contenu.meme`); return; }
    if (!dateLisible || date < plusTot) { refuser('date', `${K}.g.contenu.trop_tot`, { jour: jour(plusTot) }); return; }
    if (motif.trim().length < 3) { refuser('motif', 'console.ecran.geste.motif_court'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/reglages/contenu', { offre, quoi, nombre, aPartirDu: date, motif: motif.trim() });
        if (!r) return;
        if (r.statut === 201) { toast(phrase(`${K}.g.contenu.fait`)); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const valeurs = { offre: dire(`${K}.p.offre.${offre}`), autre: dire(`${K}.p.offre.${autre}`), jour: dateLisible && date >= plusTot ? jour(date) : '…' };
  // Un module se change par le titulaire de la console seul (0233) : les autres le lisent, le bouton le dit.
  const reserve = estModule(quoi) && !d.titulaire;
  const pret = nombre !== null && !meme && !deja && !reserve;
  return (
    <Dialogue titre={titre(`${K}.g.contenu.titre`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={!pret} onClick={faire}>{titre(`${K}.g.contenu.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((p) => <li key={p}>{phrase(`${K}.g.contenu.${p}`, valeurs)}</li>)}</ul>
      </div>
      {reserve ? <Alerte ton="info" icone="cadenas">{phrase(`${K}.dr.reserve`)}</Alerte> : null}
      <div className="c-rg-dates">
        <Choix libelle={titre(`${K}.g.contenu.offre`)} valeur={offre} changer={(v) => choisir(v === 'complet' ? 'complet' : 'essentiel', quoi)}
          options={OFFRES_PRIX.map((o) => ({ valeur: o, texte: titre(`${K}.p.offre.${o}`) }))} />
        <Choix libelle={titre(`${K}.g.contenu.quoi`)} valeur={quoi} changer={(v) => choisir(offre, QUOI_CONTENU.find((q) => q === v) ?? 'caisses')}
          options={QUOI_CONTENU.map((q) => ({ valeur: q, texte: titre(`${K}.c.quoi.${q}`) }))} />
      </div>
      <div className="c-rg-dates">
        {estModule(quoi)
          ? <Choix libelle={titre(`${K}.c.quoi.${quoi}`)} valeur={module} changer={(v) => setModule(v === '0' ? '0' : '1')}
            aide={phrase(`${K}.g.contenu.module_aide`, { quoi: dire(`${K}.c.quoi.${quoi}`), etat: caseDeContenu(quoi, avant) })}
            options={[{ valeur: '1', texte: maj(optionDuModule(quoi, 1)) }, { valeur: '0', texte: maj(optionDuModule(quoi, 0)) }]} />
          : <Champ libelle={titre(`${K}.g.contenu.nombre`)} type="number" inputMode="numeric" min={0} max={1000} autoComplete="off" valeur={tape} changer={setTape}
            premier {...fauteDe('nombre')} aide={phrase(`${K}.g.contenu.nombre_aide`, { avant: caseDeContenu(quoi, avant) })} />}
        <Champ libelle={titre(`${K}.g.prix.date`)} type="date" min={plusTot} valeur={date} changer={setDate} {...fauteDe('date')}
          aide={phrase(`${K}.g.contenu.date_aide`, { jour: jour(plusTot) })} />
      </div>
      {/* L'aperçu garde sa place dès l'ouverture : le motif, dessous, ne bouge pas pendant qu'on tape. */}
      <div className="c-champs">
        <span className="c-champ-libelle">{titre(`${K}.g.prix.apercu`)}</span>
        <div className="c-apercu-zone c-rg-prix-zone">
          {deja ? <p className="c-apercu-attente c-apercu-refus">{phrase(`${K}.g.contenu.deja`, { jour: jour(deja.aPartirDu) })}</p>
            : nombre === null ? <p className={`c-apercu-attente${tape.trim() ? ' c-apercu-refus' : ''}`}>{phrase(tape.trim() ? `${K}.g.contenu.illisible` : `${K}.g.contenu.apercu_attente`)}</p>
              : meme ? <p className="c-apercu-attente c-apercu-refus">{phrase(`${K}.g.contenu.meme`)}</p>
                : (
                  <div className="c-rg-prix-apercu" role="status">
                    <p>{maj(dire(`${K}.p.offre.${offre}`))} : {avant !== null ? <><del data-donnee>{contenuEnMots(quoi, avant)}</del> → </> : null}
                      <ins data-donnee>{contenuEnMots(quoi, nombre)}</ins></p>
                    {inverse ? <p className="c-rg-prix-attention">{phrase(`${K}.g.contenu.inverse.${offre}`, { ...valeurs, chez: contenuEnMots(quoi, chezLAutre ?? 0) })}</p>
                      : estModule(quoi) && nombre === 0 && abonnes > 0 ? <p className="c-rg-prix-attention">{maj(selon(abonnes, `${K}.g.contenu.${MODULES_ACHETABLES.includes(quoi) ? 'perdent' : 'perdent_seul'}`, valeurs))}.</p>
                        : <p className="c-sous">{maj(selon(abonnes, `${K}.g.contenu.abonnes`, valeurs))}.</p>}
                  </div>
                )}
        </div>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.g.contenu.motif_aide`)} valeur={motif} changer={setMotif} {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus && pret ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Préparer une règle de l'abonnement des cabinets (0172) : laquelle, sa valeur, sa date ; l'aperçu dit ce qui change.
// La base vérifie le préavis et les bornes à son tour ─────────────────────────────────────────────────────────────────
function FenetreCabinet({ d, fermer, fait }: { d: Donnees; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const plusTot = d.preavis ? plusJours(d.aujourdhui, d.preavis.jours) : d.aujourdhui;
  const [code, setCode] = useState<CodeCabinet>('prix_dossier');
  const [valeur, setValeur] = useState('');
  const [date, setDate] = useState(plusTot);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const avant = d.cabinets.duJour[code];
  const dateLisible = /^\d{4}-\d{2}-\d{2}$/.test(date);
  // Ce qui est tapé, en millimes pour un montant (« 60 », « 59,500 »), en entier pour un nombre ; illisible : rien.
  const lu = (() => {
    const v = valeur.replace(/\s/g, '').replace(',', '.');
    if (enArgent(code)) {
      const m = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(v);
      if (!m) return null;
      const millimes = `${m[1]}${(m[2] ?? '').padEnd(3, '0')}`.replace(/^0+(?=\d)/, '');
      return millimes === '0' ? null : millimes;
    }
    return /^\d{1,4}$/.test(v) ? String(Number(v)) : null;
  })();
  const deja = d.cabinets.aVenir.find((v) => v.code === code) ?? null;
  const meme = lu !== null && avant !== null && avant.valeur === lu;
  const refuser = (champ: string, cle: string, valeurs = {}) => { setRefus(phrase(cle, valeurs)); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const faire = () => {
    if (lu === null) { refuser('valeur', `${K}.g.cabinet.illisible.${enArgent(code) ? 'argent' : 'nombre'}`); return; }
    if (deja) { refuser('valeur', `${K}.g.remise.deja`, { jour: jour(deja.aPartirDu) }); return; }
    if (meme) { refuser('valeur', `${K}.g.cabinet.meme`); return; }
    if (!dateLisible || date < plusTot) { refuser('date', `${K}.g.remise.trop_tot`, { jour: jour(plusTot) }); return; }
    if (motif.trim().length < 3) { refuser('motif', 'console.ecran.geste.motif_court'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/reglages/cabinet', { code, valeur: enArgent(code) ? enDinars(lu) : lu, aPartirDu: date, motif: motif.trim() });
        if (!r) return;
        if (r.statut === 201) { toast(phrase(`${K}.g.remise.fait`)); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const valeurs = { nom: dire(`${K}.cb.nom.${code}`), jour: dateLisible && date >= plusTot ? jour(date) : '…', n: selon(d.cabinets.cabinets, `${K}.cb.abonnes`) };
  const pret = lu !== null && !meme && !deja;
  return (
    <Dialogue titre={titre(`${K}.g.cabinet.titre`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={!pret} onClick={faire}>{titre(`${K}.g.remise.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((p) => <li key={p}>{phrase(`${K}.g.cabinet.${p}`, valeurs)}</li>)}</ul>
      </div>
      <Choix libelle={titre(`${K}.g.cabinet.laquelle`)} valeur={code} changer={(v) => { setCode(CODES_CABINET.find((c) => c === v) ?? 'prix_dossier'); setValeur(''); setRefus(null); }}
        options={CODES_CABINET.map((c) => ({ valeur: c, texte: titre(`${K}.cb.nom.${c}`) }))} />
      <div className="c-rg-dates">
        <Champ libelle={titre(`${K}.g.cabinet.valeur.${enArgent(code) ? 'argent' : code}`)} inputMode={enArgent(code) ? 'decimal' : 'numeric'} autoComplete="off" valeur={valeur} changer={setValeur}
          premier {...fauteDe('valeur')} aide={phrase(`${K}.g.cabinet.valeur_aide`, { avant: avant ? cabinetEnMots(code, avant.valeur) : '—' })} />
        <Champ libelle={titre(`${K}.g.prix.date`)} type="date" min={plusTot} valeur={date} changer={setDate} {...fauteDe('date')}
          aide={phrase(`${K}.g.contenu.date_aide`, { jour: jour(plusTot) })} />
      </div>
      <div className="c-champs">
        <span className="c-champ-libelle">{titre(`${K}.g.prix.apercu`)}</span>
        <div className="c-apercu-zone c-rg-prix-zone">
          {deja ? <p className="c-apercu-attente c-apercu-refus">{phrase(`${K}.g.remise.deja`, { jour: jour(deja.aPartirDu) })}</p>
            : lu === null ? <p className={`c-apercu-attente${valeur.trim() ? ' c-apercu-refus' : ''}`}>{phrase(!valeur.trim() ? `${K}.g.cabinet.apercu_attente` : `${K}.g.cabinet.illisible.${enArgent(code) ? 'argent' : 'nombre'}`)}</p>
              : meme ? <p className="c-apercu-attente c-apercu-refus">{phrase(`${K}.g.cabinet.meme`)}</p>
                : (
                  <div className="c-rg-prix-apercu" role="status">
                    <p>{maj(dire(`${K}.cb.nom.${code}`))} : {avant ? <><del data-donnee>{cabinetEnMots(code, avant.valeur)}</del> → </> : null}
                      <ins data-donnee>{cabinetEnMots(code, lu)}</ins></p>
                    <p className="c-sous">{phrase(`${K}.g.cabinet.dit.${code}`, valeurs)}</p>
                  </div>
                )}
        </div>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.g.remise.motif_aide`)} valeur={motif} changer={setMotif} {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus && pret ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Préparer une remise (0106) : laquelle, son taux (et pour le cabinet sa durée), sa date ; l'aperçu, calculé sur ce
// que l'écran a lu, dit ce qui change et qui l'a aujourd'hui. La base vérifie le préavis et les bornes à son tour ──────
function FenetreRemise({ d, fermer, fait }: { d: Donnees; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const plusTot = d.preavis ? plusJours(d.aujourdhui, d.preavis.jours) : d.aujourdhui;
  const [code, setCode] = useState<CodeRemise>('groupe');
  const [taux, setTaux] = useState('');
  // La durée part vide : vide, elle reste celle d'aujourd'hui (choisir la remise du cabinet n'est pas taper une durée).
  const [mois, setMois] = useState('');
  const [date, setDate] = useState(plusTot);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const avant = d.remises.duJour[code];
  const dateLisible = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const t = /^\d{1,2}$/.test(taux.trim()) && Number(taux) <= 90 ? Number(taux) : null;
  const m = code === 'groupe' ? null : !mois.trim() ? avant?.mois ?? undefined
    : /^\d{1,2}$/.test(mois.trim()) && Number(mois) >= 1 && Number(mois) <= 60 ? Number(mois) : undefined;
  const lisible = t !== null && m !== undefined;
  const deja = d.remises.aVenir.find((v) => v.code === code) ?? null;
  const meme = lisible && avant !== null && avant.taux === t && avant.mois === m;
  const refuser = (champ: string, cle: string, valeurs = {}) => { setRefus(phrase(cle, valeurs)); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const faire = () => {
    if (t === null) { refuser('taux', `${K}.g.remise.taux_illisible`); return; }
    if (m === undefined) { refuser('mois', `${K}.g.remise.mois_illisible`); return; }
    if (deja) { refuser('taux', `${K}.g.remise.deja`, { jour: jour(deja.aPartirDu) }); return; }
    if (meme) { refuser('taux', `${K}.g.remise.meme`); return; }
    if (!dateLisible || date < plusTot) { refuser('date', `${K}.g.remise.trop_tot`, { jour: jour(plusTot) }); return; }
    if (motif.trim().length < 3) { refuser('motif', 'console.ecran.geste.motif_court'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/reglages/remise', { code, taux: t, mois: m, aPartirDu: date, motif: motif.trim() });
        if (!r) return;
        if (r.statut === 201) { toast(phrase(`${K}.g.remise.fait`)); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const valeurs = { nom: dire(`${K}.rm.nom.${code}`), jour: dateLisible && date >= plusTot ? jour(date) : '…' };
  const pret = lisible && !meme && !deja;
  return (
    <Dialogue titre={titre(`${K}.g.remise.titre`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={!pret} onClick={faire}>{titre(`${K}.g.remise.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((p) => <li key={p}>{phrase(`${K}.g.remise.${p}`, valeurs)}</li>)}</ul>
      </div>
      <Choix libelle={titre(`${K}.g.remise.laquelle`)} valeur={code} changer={(v) => { setCode(v === 'cabinet' ? 'cabinet' : 'groupe'); setRefus(null); }}
        options={CODES_REMISE.map((c) => ({ valeur: c, texte: titre(`${K}.rm.nom.${c}`) }))} />
      <div className="c-rg-dates">
        <Champ libelle={titre(`${K}.g.remise.taux`)} type="number" inputMode="numeric" min={0} max={90} autoComplete="off" valeur={taux} changer={setTaux}
          premier {...fauteDe('taux')} aide={phrase(`${K}.g.remise.taux_aide`, { avant: avant ? dire(`${K}.rm.taux`, { taux: avant.taux }) : '—' })} />
        <Champ libelle={titre(`${K}.g.prix.date`)} type="date" min={plusTot} valeur={date} changer={setDate} {...fauteDe('date')}
          aide={phrase(`${K}.g.contenu.date_aide`, { jour: jour(plusTot) })} />
      </div>
      {/* La durée, au cabinet seulement : dessous, pour que le taux et la date ne bougent pas quand on change de remise. */}
      {code === 'cabinet' ? (
        <div className="c-rg-dates">
          <Champ libelle={titre(`${K}.g.remise.mois`)} type="number" inputMode="numeric" min={1} max={60} autoComplete="off" valeur={mois} changer={setMois}
            {...(avant?.mois ? { placeholder: String(avant.mois) } : {})}
            {...fauteDe('mois')} aide={phrase(`${K}.g.remise.mois_aide`, { avant: avant?.mois ? selon(avant.mois, `${K}.rm.mois`) : '—' })} />
        </div>
      ) : null}
      {/* L'aperçu garde sa place dès l'ouverture : le motif, dessous, ne bouge pas pendant qu'on tape. */}
      <div className="c-champs">
        <span className="c-champ-libelle">{titre(`${K}.g.prix.apercu`)}</span>
        <div className="c-apercu-zone c-rg-prix-zone">
          {deja ? <p className="c-apercu-attente c-apercu-refus">{phrase(`${K}.g.remise.deja`, { jour: jour(deja.aPartirDu) })}</p>
            : !lisible ? <p className={`c-apercu-attente${taux.trim() ? ' c-apercu-refus' : ''}`}>{phrase(!taux.trim() ? `${K}.g.remise.apercu_attente` : t === null ? `${K}.g.remise.taux_illisible` : `${K}.g.remise.mois_illisible`)}</p>
              : meme ? <p className="c-apercu-attente c-apercu-refus">{phrase(`${K}.g.remise.meme`)}</p>
                : (
                  <div className="c-rg-prix-apercu" role="status">
                    <p>{maj(dire(`${K}.rm.nom.${code}`))} : {avant ? <><del data-donnee>{remiseEnMots(code, avant.taux, avant.mois)}</del> → </> : null}
                      <ins data-donnee>{remiseEnMots(code, t, m)}</ins></p>
                    {t === 0 ? <p className="c-rg-prix-attention">{phrase(`${K}.g.remise.zero.${code}`, valeurs)}</p>
                      : code === 'groupe' ? <p className="c-sous">{maj(selon(d.remises.enGroupe, `${K}.g.remise.en_groupe`, valeurs))}.</p>
                        : <p className="c-sous">{phrase(`${K}.g.remise.cabinet_dit`, valeurs)}</p>}
                  </div>
                )}
        </div>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.g.remise.motif_aide`)} valeur={motif} changer={setMotif} {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus && pret ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── L'écran ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function Reglages({ onglet: demande, ecrire = false, nouveautes = false }: { onglet: string | null; ecrire?: boolean; nouveautes?: boolean }) {
  const { signaler } = useConsole();
  const [l, relire] = useLecture<Donnees>('/console/reglages', 'reglages');
  const [geste, setGeste] = useState<Geste | null>(null);
  const onglet: OngletReglages = ONGLETS_REGLAGES.includes(demande as OngletReglages) ? demande as OngletReglages : 'prix';
  const d = l.etat === 'lu' ? l.donnees : null;
  // « Désigner l'entreprise SkanFact » (Paiements, Nos factures, l'accueil) mène à `onglet=factures` : la carte « Nos factures »
  // est au bas des offres et prix ; on y descend (1.80.0, recette du 20/10/2026 : on restait en haut, sans le geste). « Changer » la règle des relances
  // (Abonnements, À encaisser) y descend aussi, à « Autour d'une échéance » : il ouvrait les règles fiscales (1.390.519).
  useEffect(() => {
    if (demande === 'factures' && d) document.getElementById('rg-factures')?.scrollIntoView({ block: 'start' });
    if (demande === 'echeance' && d) document.getElementById('rg-echeance')?.scrollIntoView({ block: 'start' });
  }, [demande, d]);
  const peut = d?.role === 'direction';
  // (1.390.494) « Annoncer une nouveauté » (Versions et modules) ouvre la fenêtre du message, une fois : la refermer laisse sur la page. Et
  // l'ancienne adresse des nouveautés allumées descend jusqu'à elles.
  const [ecrite, setEcrite] = useState(false);
  useEffect(() => { if (ecrire && peut && !ecrite) { setEcrite(true); setGeste({ sorte: 'ecrire' }); } }, [ecrire, peut, ecrite]);
  const lue = d !== null;
  useEffect(() => { if (nouveautes && lue) document.getElementById('rg-nouveautes')?.scrollIntoView({ block: 'start' }); }, [nouveautes, lue]);
  const aRelire = d ? d.registre.filter((r) => r.aRelire).length : 0;
  // Les pièces qui demandent un geste chez un client : retenues ou refusées par la TTN.
  const ttn = d?.formats.find((f) => f.code === 'ttn')?.chiffres;
  const aRegarder = ttn ? Number(ttn.retenues ?? 0) + Number(ttn.refusees ?? 0) : 0;
  // La page des messages compte ce que des clients voient de plus en ce moment : un message affiché, des nouveautés allumées pour quelqu'un.
  const allumees = d ? d.nouveautes.filter((n) => n.ouverte || n.allumees.length).length : 0;
  const nAffiches = (d?.message ? 1 : 0) + allumees;
  const ditAffiches = [d?.message ? dire(`${K}.onglet.affiche`) : '', allumees ? selon(allumees, `${K}.onglet.allumees`, { n: entier(allumees) }) : ''].filter(Boolean).join(', ');
  // Ce que chaque page a à dire se lit aussi dans le menu, à côté de son nom.
  useEffect(() => {
    if (!d) return;
    signaler({
      regles: { n: aRelire, dit: selon(aRelire, `${K}.onglet.a_relire`) },
      formats: { n: aRegarder, dit: selon(aRegarder, `${K}.onglet.a_regarder`, { n: entier(aRegarder) }) },
      messages: { n: nAffiches, dit: ditAffiches },
    });
  }, [d, aRelire, aRegarder, nAffiches, ditAffiches, signaler]);
  const onglets = <OngletsDuMenu ici={onglet} comptes={{ regles: { n: aRelire, dit: selon(aRelire, `${K}.onglet.a_relire`) }, formats: { n: aRegarder, dit: selon(aRegarder, `${K}.onglet.a_regarder`, { n: entier(aRegarder) }) },
    messages: { n: nAffiches, dit: ditAffiches } }} />;
  const page = !d ? null : onglet === 'prix' ? <OffresEtPrix d={d} geste={setGeste} peut={peut} onglets={onglets} />
    : onglet === 'regles' ? <ReglesFiscales d={d} geste={setGeste} peut={peut} onglets={onglets} /> : onglet === 'formats' ? <FormatsOfficiels d={d} peut={peut} onglets={onglets} /> : null;
  return (
    <>
      {page ?? (
        <>
          <header className="c-entete">
            <div className="c-entete-texte"><h1>{titre(`${K}.onglet.${onglet}`)}</h1></div>
          </header>
          {d && !peut ? <Alerte ton="info" icone="cadenas"><span><b>{titre(`${K}.reserve`)}</b> {phrase(`${K}.reserve_texte`)}</span></Alerte> : null}
          {onglets}
          {l.etat === 'panne' ? <Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte> : null}
          {l.etat === 'lecture' ? <p className="c-attente">{titre('console.ecran.lecture')}</p> : null}
        </>
      )}
      {d && onglet === 'messages' ? <><Messages d={d} geste={setGeste} peut={peut} />{d.nouveautes.length || nouveautes ? <Nouveautes d={d} geste={setGeste} peut={peut} /> : null}</> : null}
      {d && onglet === 'pilotage' ? <><Pilotage /><DroitsParOffre d={d} geste={setGeste} /></> : null}
      {geste && d ? (geste.sorte === 'prix' ? <FenetrePrix d={d} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} />
        : geste.sorte === 'regle' ? <FenetreRegle code={geste.code} d={d} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} />
        : geste.sorte === 'contenu' ? <FenetreContenu d={d} offreDepart={geste.offre} quoiDepart={geste.quoi} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} />
        : geste.sorte === 'remise' ? <FenetreRemise d={d} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} />
        : geste.sorte === 'cabinet' ? <FenetreCabinet d={d} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} />
          : <FenetreGeste g={geste} d={d} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} />) : null}
    </>
  );
}
