// « Encaissé et coûts » (serveur/console/routes.ts, GET /console/paiements ; serveur/console/paiements.ts ; 0108 ; docs/console.md C30, et § 1.390.477) : un mois
// à la fois, ce qui est entré (le même chiffre que l'accueil), par moyen ; les règlements ; à côté, les coûts saisis à la main et ce qui reste quand on les
// retire. Qui doit encore est dans « À encaisser », ce qu'on doit rendre dans « À rendre ». La console ne note aucun règlement : il se note dans l'application de
// SkanFact, sur sa facture (l'abonnement suit tout seul). L'écran ne recalcule rien.
import { useEffect, useState, type ReactNode } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { montant } from '../argent.ts';
import { poserAdresse } from '../adresses.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { deMois, jourCourt, jourDe, jourEtMoisCourt, moisEnMots, quand, seul } from '../temps.ts';
import { MoisNav, moisLu, moisVoisin } from '../mois.tsx';
import { Alerte, Bouton, Champ, Choix, Dialogue, Icone, Lien, maj, Puce, toast, Vide, Zone } from '../ui.tsx';
import { enDevise, nul } from '../encaisser.ts';

type Qui = { id: string; nom: string; cabinet?: boolean };
// Une facture d'abonnement d'un cabinet (0239, CONS3-2) mène à la fiche du cabinet ; celle d'un abonné, à sa fiche
// de client (l'onglet demandé, quand une fiche de cabinet ne l'a pas).
const ficheDe = (q: { id: string; cabinet?: boolean }, onglet?: string) => (q.cabinet ? `#/cabinets/${q.id}` : `#/clients/${q.id}${onglet ? `?onglet=${onglet}` : ''}`);
type Moyen = 'konnect' | 'virement' | 'cheque' | 'autre';
type Recu = {
  id: string; date: string; montant: string; devise: string; mode: string; moyen: Moyen; reference: string | null; numero: string | null;
  entreprise: Qui; noteLe: string; konnect: { prouveLe: string } | null; ecran: string;
};
type Cout = { id: string; libelle: string; montant: string; dApres: string; saisiLe: string; saisiPar: string | null; retireLe: string | null; retirePar: string | null };
// Un paiement reçu hors de la plateforme (0113), noté sur une fiche d'après une facture faite ailleurs.
type Hors = { id: string; date: string; montant: string; moyen: 'virement' | 'cheque' | 'especes'; facture: string; entreprise: Qui; noteLe: string; par: string | null };
type Donnees = {
  aujourdhui: string; mois: string; courant: boolean;
  editeur: { entreprise: string; raisonSociale: string; devise: string } | null;
  encaisse: { devise: string; total: string; rembourse: string; reglements: number; parMoyen: Record<Moyen, string>; autresDevises: { devise: string; total: string }[] } | null;
  recus: { total: number; lignes: Recu[]; suite: number | null };
  // `provisoire` (0114) : le mois court encore, ou un coût du mois d'avant (`absents`, par son nom) n'a pas été saisi.
  couts: { lignes: Cout[]; total: string; reste: string | null; n: number; absents: string[]; provisoire: boolean };
  horsPlateforme: { total: number; lignes: Hors[]; suite: number | null };
};
const K = 'console.ecran.paiements';
const PAGE = 50;

// ── Les règlements du mois ──────────────────────────────────────────────────────────────────────────────────────────
// Konnect se dit avec sa preuve (redemandée au prestataire, jamais une page de retour) ; un remboursement se dit tel.
function moyenEnMots(r: Recu): string {
  if (r.moyen === 'autre') return maj(dire(`${K}.mode.${['especes', 'traite', 'carte', 'en_ligne'].includes(r.mode) ? r.mode : 'autre'}`));
  return titre(`${K}.moyen.${r.moyen}`);
}
function LigneRecu({ r, aujourdhui }: { r: Recu; aujourdhui: string }) {
  const rembourse = r.montant.startsWith('-');
  return (
    <li className="c-pa-recu">
      <time dateTime={r.date} title={jourCourt(r.date)}>{seul(jourEtMoisCourt(r.date))}</time>
      <div className="c-pa-quoi">
        <a href={ficheDe(r.entreprise)}><b data-donnee>{r.entreprise.nom}</b></a>
        <span className="c-sous"><span data-donnee>{r.numero ?? '—'}</span>{r.reference ? <> · <span data-donnee>{r.reference}</span></> : null}</span>
      </div>
      <b className="c-pa-recu-montant" data-donnee>{enDevise(r.montant, r.devise)}</b>
      <span className={`c-pa-moyen${r.konnect ? ' c-pa-moyen-ok' : ''}`}>
        {r.konnect ? <Icone nom="ok" taille={15} /> : null}
        {rembourse ? titre(`${K}.r.remboursement`) : moyenEnMots(r)}
        {r.konnect ? <span className="c-sous c-bloc">{dire(`${K}.r.konnect_confirme`, { quand: quand(r.konnect.prouveLe, aujourdhui) })}</span> : null}
      </span>
    </li>
  );
}

// ── Les coûts du mois ───────────────────────────────────────────────────────────────────────────────────────────────
function Couts({ d, ajouter, retirer, principal }: { d: Donnees; ajouter: () => void; retirer: (c: Cout) => void; principal: boolean }) {
  const gardes = d.couts.lignes.filter((c) => !c.retireLe);
  const retires = d.couts.lignes.filter((c) => c.retireLe);
  const nom = moisEnMots(d.mois, false);
  return (
    <section className="c-au-carte c-pa-couts" aria-labelledby="pa-couts">
      <div className="c-au-carte-tete"><h2 id="pa-couts">{titre(`${K}.c.titre`, { de_mois: deMois(d.mois, false) })}</h2></div>
      <p className="c-au-note">{phrase(`${K}.c.sous`)}</p>
      {gardes.length ? (
        <ul className="c-pa-couts-liste">
          {gardes.map((c) => (
            <li key={c.id}>
              <span className="c-pa-cout-nom" data-donnee>{c.libelle}</span>
              <b data-donnee>{montant(c.montant)}</b>
              <span className="c-sous" data-donnee>{dire(`${K}.c.d_apres`, { piece: c.dApres })}</span>
              <Bouton petit ton="discret" etiquette={titre(`${K}.c.retirer_de`, { libelle: c.libelle })} onClick={() => retirer(c)}>{titre(`${K}.c.retirer`)}</Bouton>
            </li>
          ))}
        </ul>
      ) : <p className="c-au-note">{phrase(`${K}.c.aucun`, { mois: nom })}</p>}
      <div className="c-pa-couts-total">
        <span>{titre(`${K}.c.total`)}</span><b data-donnee>{montant(d.couts.total)}</b>
      </div>
      {d.encaisse && d.couts.reste === null && !gardes.length ? <p className="c-au-note">{phrase(`${K}.c.reste_sans`, { mois: nom })}</p> : null}
      {d.encaisse && d.couts.reste !== null ? (
        <p className={`c-pa-reste${d.couts.reste.startsWith('-') ? ' c-pa-reste-moins' : ''}`}>
          <span>{titre(`${K}.c.reste`, { mois: nom })}{d.couts.provisoire ? <> <Puce ton="a_regarder">{dire(`${K}.c.provisoire`)}</Puce></> : null}</span>
          <b data-donnee>{montant(d.couts.reste)}</b>
          <span className="c-sous c-bloc">{phrase(`${K}.c.reste_sous`, { encaisse: montant(d.encaisse.total), couts: montant(d.couts.total) })}</span>
          {d.couts.provisoire ? (
            <span className="c-sous c-bloc c-pa-provisoire">
              {[d.courant ? maj(selon(d.couts.n, `${K}.c.provisoire_mois`)) : null,
                d.couts.absents.length ? phrase(`${K}.c.provisoire_absents`, { liste: d.couts.absents.join(', ') }) : null].filter(Boolean).join(' ')}
            </span>
          ) : null}
        </p>
      ) : null}
      <Bouton petit icone="plus" onClick={ajouter} {...(principal ? { ton: 'principal' as const } : {})}>{titre(`${K}.c.ajouter`)}</Bouton>
      {retires.length ? (
        <details className="c-pa-retires">
          <summary><Icone nom="droite" taille={14} />{maj(selon(retires.length, `${K}.c.retires`))}</summary>
          <ul>
            {retires.map((c) => (
              <li key={c.id}><del data-donnee>{c.libelle}</del> <span data-donnee>{montant(c.montant)}</span>
                <span className="c-sous c-bloc">{dire(`${K}.c.retire_par`, { qui: c.retirePar ?? '—', le: c.retireLe ? jourCourt(jourDe(c.retireLe)) : '—' })}</span></li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

// Saisir un coût : le mois (celui de l'écran par défaut), son nom, son montant toutes taxes comprises, et d'après quelle
// facture reçue (le motif du journal). Chaque case refusée se montre.
export function FenetreCout({ mois: moisDepart, aujourdhui, fermer, fait }: { mois: string; aujourdhui: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [mois, setMois] = useState(moisDepart);
  const [libelle, setLibelle] = useState('');
  const [tape, setTape] = useState('');
  const [dApres, setDApres] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const courant = aujourdhui.slice(0, 7);
  const choix = Array.from({ length: 12 }, (_, i) => moisVoisin(courant, -i));
  const refuser = (champ: string, cle: string) => { setRefus(phrase(cle)); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const envoyer = () => {
    if (libelle.trim().length < 2 || libelle.trim().length > 80) { refuser('libelle', `${K}.g.libelle_illisible`); return; }
    if (!/^\s*\d[\d\s]*([.,]\d{1,3})?\s*$/.test(tape) || !/[1-9]/.test(tape)) { refuser('montant', `${K}.g.montant_illisible`); return; }
    if (dApres.trim().length < 3) { refuser('dApres', `${K}.g.d_apres_court`); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/paiements/couts', { mois, libelle: libelle.trim(), montant: tape, dApres: dApres.trim() });
        if (!r) return;
        if (r.statut === 201) { toast(phrase(`${K}.g.fait`, { mois: moisEnMots(mois) })); fait(); return; }
        setRefus(refusDe(r));
        if (typeof r.corps.champ === 'string') setFaute((f) => ({ champ: r.corps.champ as string, n: (f?.n ?? 0) + 1 }));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  return (
    <Dialogue titre={titre(`${K}.g.titre`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${K}.g.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((p) => <li key={p}>{phrase(`${K}.g.${p}`, { de_mois: deMois(mois) })}</li>)}</ul>
      </div>
      <Champ libelle={titre(`${K}.g.libelle`)} aide={phrase(`${K}.g.libelle_aide`)} valeur={libelle} changer={setLibelle} premier autoComplete="off" {...fauteDe('libelle')} />
      <Champ libelle={titre(`${K}.g.montant`)} aide={phrase(`${K}.g.montant_aide`)} inputMode="decimal" autoComplete="off" valeur={tape} changer={setTape} {...fauteDe('montant')} />
      <Champ libelle={titre(`${K}.g.d_apres`)} aide={phrase(`${K}.g.d_apres_aide`)} valeur={dApres} changer={setDApres} autoComplete="off" {...fauteDe('dApres')} />
      <Choix libelle={titre(`${K}.g.mois`)} aide={phrase(`${K}.g.mois_aide`)} valeur={mois} changer={setMois} options={choix.map((m) => ({ valeur: m, texte: maj(moisEnMots(m)) }))} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

function FenetreRetirer({ c, mois, fermer, fait }: { c: Cout; mois: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', `/console/paiements/couts/${c.id}/retirer`, { motif: motif.trim() });
        if (!r) return;
        if (r.statut === 200) { toast(phrase(`${K}.gr.fait`)); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${K}.gr.titre`)} sous={`${c.libelle} · ${montant(c.montant)}`} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${K}.gr.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((p) => <li key={p}>{phrase(`${K}.gr.${p}`, { de_mois: deMois(mois) })}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.gr.motif_aide`)} valeur={motif} changer={setMotif} premier faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── L'écran ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function Paiements({ mois: moisDemande, tour }: { mois: string | null; tour: number }) {
  const { moi } = useConsole();
  const courant = moi.aujourdhui.slice(0, 7);
  const [mois, setMois] = useState(moisLu(moisDemande, courant));
  const [debut, setDebut] = useState(0);
  const [debutHors, setDebutHors] = useState(0);
  const [fenetre, setFenetre] = useState<{ sorte: 'cout' } | { sorte: 'retirer'; c: Cout } | null>(null);
  useEffect(() => { setMois(moisLu(moisDemande, courant)); setDebut(0); setDebutHors(0); }, [moisDemande, tour]);
  useEffect(() => { poserAdresse(`#/paiements?vue=mois${mois === courant ? '' : `&mois=${mois}`}`); }, [mois]);
  const [l, relire] = useLecture<Donnees>(`/console/paiements?mois=${mois}&limite=${PAGE}&debut=${debut}&debutHors=${debutHors}`, 'paiements');
  const d = l.etat === 'lu' ? l.donnees : null;
  const aujourdhui = d?.aujourdhui ?? moi.aujourdhui;
  const aller = (m: string) => { setMois(m); setDebut(0); setDebutHors(0); };
  const fait = () => { setFenetre(null); relire(); };
  // L'étape suivante, une seule : désigner l'entreprise SkanFact tant qu'elle ne l'est pas (recette du 19/10/2026 : « Ajouter un coût » passait devant), puis
  // saisir les coûts d'un mois qui n'en a pas.
  const coutsAFaire = !!d?.editeur && !d.couts.lignes.some((c) => !c.retireLe);
  const nomMois = moisEnMots(d?.mois ?? mois);
  const e = d?.encaisse ?? null;
  const tuiles: [Moyen, string][] = e ? (['konnect', 'virement', 'cheque', 'autre'] as const)
    .filter((m) => m !== 'autre' || !nul(e.parMoyen.autre)).map((m) => [m, e.parMoyen[m]]) : [];
  const section = (id: string, t: ReactNode, sous: ReactNode, corps: ReactNode, n: number) => (
    <section className="c-en-bloc" aria-labelledby={id}>
      <div className="c-en-tete"><h2 id={id}>{t} <span className="c-au-n">{n || ''}</span></h2><p>{sous}</p></div>
      {corps}
    </section>
  );
  const pages = (total: number, rendus: number, ou: number, suite: number | null, aller_: (n: number) => void) => (total > PAGE ? (
    <div className="c-liste-pied">
      <span>{phrase('console.ecran.clients.page', { debut: ou + 1, fin: ou + rendus, total })}</span>
      <span className="c-liste-pied-boutons">
        <Bouton petit desactive={ou === 0} onClick={() => aller_(Math.max(0, ou - PAGE))}>{titre('console.ecran.clients.precedentes')}</Bouton>
        <Bouton petit desactive={suite === null} onClick={() => { if (suite !== null) aller_(suite); }}>{titre('console.ecran.clients.suivantes')}</Bouton>
      </span>
    </div>
  ) : null);
  const jour = Number(aujourdhui.slice(8, 10));

  return (
    <div className="c-au c-en">
      <section className="c-au-fil" aria-labelledby="pa-titre">
        <header className="c-entete c-au-tete">
          <div className="c-entete-texte"><h1 id="pa-titre">{titre(`${K}.titre`)}</h1><p className="c-entete-sous">{phrase(`${K}.sous`)}</p></div>
          <MoisNav mois={mois} courant={courant} aller={aller} />
        </header>
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d && !d.editeur ? (
          <div className="c-au-bloc"><Alerte ton="info"><span>{phrase(`${K}.sans_editeur`)}</span><span><Lien petit ton="principal" href="#/reglages?onglet=factures">{titre(`${K}.sans_editeur_lien`)}</Lien></span></Alerte></div>
        ) : null}
        {d && e ? (
          <section className="c-pa-bande" aria-labelledby="pa-encaisse">
            <div className="c-pa-bande-texte">
              <h2 id="pa-encaisse">{titre(d.courant ? `${K}.e.titre_courant` : `${K}.e.titre`, { mois: moisEnMots(d.mois, false), jour: jour === 1 ? '1er' : jour })}</h2>
              <p className="c-pa-bande-total" data-donnee>{montant(e.total)}</p>
              <p className="c-pa-bande-sous">
                {e.reglements ? maj(selon(e.reglements, `${K}.e.reglements`)) : maj(dire(`${K}.e.aucun`, { mois: moisEnMots(d.mois, false) }))}
                {!nul(e.rembourse) ? ` · ${dire(`${K}.e.rembourse`, { montant: montant(e.rembourse) })}` : ''}
                {e.autresDevises.length ? ` · ${dire(`${K}.e.autres_devises`, { liste: e.autresDevises.map((a) => enDevise(a.total, a.devise)).join(', ') })}` : ''}
                {'. '}{phrase(d.courant ? `${K}.e.sous` : `${K}.e.sous_passe`)}
              </p>
            </div>
            <ul className="c-pa-moyens" aria-label={titre(`${K}.e.par_moyen`)}>
              {tuiles.map(([m, v]) => <li key={m}><span>{titre(`${K}.e.par.${m}`)}</span><b data-donnee>{montant(v)}</b></li>)}
            </ul>
          </section>
        ) : null}
        {d ? section('pa-recus', titre(`${K}.r.titre`, { mois: moisEnMots(d.mois, false) }), phrase(`${K}.r.sous`), (
          d.recus.total === 0 ? <Vide icone="calendrier">{phrase(`${K}.r.vide`, { mois: nomMois })}</Vide> : (
            <>
              <ol className="c-pa-recus">{d.recus.lignes.map((r) => <LigneRecu key={r.id} r={r} aujourdhui={aujourdhui} />)}</ol>
              {pages(d.recus.total, d.recus.lignes.length, debut, d.recus.suite, setDebut)}
            </>
          )
        ), d.recus.total) : null}
        {d?.horsPlateforme.total ? section('pa-hors', titre(`${K}.hors.titre`), phrase(`${K}.hors.sous`), (
          <>
            <ol className="c-pa-recus">
              {d.horsPlateforme.lignes.map((h) => (
                <li key={h.id} className="c-pa-recu">
                  <time dateTime={h.date} title={jourCourt(h.date)}>{seul(jourEtMoisCourt(h.date))}</time>
                  <div className="c-pa-quoi">
                    <a href={ficheDe(h.entreprise)}><b data-donnee>{h.entreprise.nom}</b></a>
                    <span className="c-sous"><span data-donnee>{h.facture}</span>{h.par ? <> · {dire(`${K}.hors.par`, { qui: h.par })}</> : null}</span>
                  </div>
                  <b className="c-pa-recu-montant" data-donnee>{montant(h.montant)}</b>
                  <span className="c-pa-moyen">{titre(`console.ecran.geste.recu.moyen.${h.moyen}`)}</span>
                </li>
              ))}
            </ol>
            {pages(d.horsPlateforme.total, d.horsPlateforme.lignes.length, debutHors, d.horsPlateforme.suite, setDebutHors)}
          </>
        ), d.horsPlateforme.total) : null}
      </section>
      {d ? (
        <aside className="c-au-cote" aria-label={titre(`${K}.cote`)}>
          <Couts d={d} principal={coutsAFaire} ajouter={() => setFenetre({ sorte: 'cout' })} retirer={(c) => setFenetre({ sorte: 'retirer', c })} />
          <section className="c-au-carte"><p className="c-au-note">{phrase(`${K}.note`)}</p></section>
        </aside>
      ) : null}
      {d && fenetre?.sorte === 'cout' ? <FenetreCout mois={d.mois} aujourdhui={d.aujourdhui} fermer={() => setFenetre(null)} fait={fait} /> : null}
      {d && fenetre?.sorte === 'retirer' ? <FenetreRetirer c={fenetre.c} mois={d.mois} fermer={() => setFenetre(null)} fait={fait} /> : null}
    </div>
  );
}
