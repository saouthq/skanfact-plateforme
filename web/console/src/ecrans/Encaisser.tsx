// « À encaisser » (GET /console/a-encaisser, serveur/console/encaisser.ts ; le dessin du 25/12/2026 ; docs/console.md § 1.390.477) : qui nous doit, où ça en est,
// ce qu'on fait ensuite ; ce qu'il reste à émettre, ce qui vient ; à côté, les mois, les offres et ce qui est parti seul. Un règlement ne se note pas d'ici : il
// se note dans l'application de SkanFact, sur sa facture, et l'abonnement suit. L'écran ne recompte rien.
import { useState, type ReactNode } from 'react';
import { offreEtPeriode, type Etat, type Offre, type Periodicite } from '../abonnement.ts';
import { montant } from '../argent.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture, useRelireQuandOnRegarde } from '../contexte.ts';
import { agendaEnMots, delaiEnMots, enDevise, etapeEnMots, etatEnMots, sansUnite, sousLeNom, valeursDuRappel, type Contact, type Etape, type LigneAgenda, type Qui } from '../encaisser.ts';
import { dire, phrase, selon, titre } from '../langue.ts';
import { deMois, jourCourt, jourEtMoisCourt, jourProche, moisCourt, moisEnMots, quand, seul } from '../temps.ts';
import { Alerte, Bouton, Icone, Lien, maj, toast, Vide } from '../ui.tsx';
import { rangLong, type Rang } from '../echeancier.ts';
import { Confier, type AQuiConfier } from './Confier.tsx';
import { EcrireAuContact, NoterAppel } from './Echanges.tsx';
import { FenetreComptable } from './Comptable.tsx';
import { FenetreCout } from './Paiements.tsx';

const K = 'console.ecran.en';
type AQui = { contact: Contact | null; personne: string | null; telephone: string | null };
type LigneDue = {
  entreprise: Qui; numero: string | null; piece: string; ecran: string; debut: string; fin: string; echeance: string | null; devise: string; reste: string; net: string; paye: string; credite: string;
  retard: number | null; etapes: Etape[]; ici: number; aQui: AQui | null; part: boolean; defaite: string | null; suivi: { repere: string; a: { id: string; nom: string } | null; roles: string[]; au: string | null } | null;
};
type Compte = { montantHt: string; n: number };
export type Previsions = {
  devise: string; mois: { mois: string; du: { montant: string; n: number }; prepare: Compte; attendu: Compte }[];
  retard: { montant: string; n: number }; plusTard: { montant: string; n: number }; sansPrix: number; partants: number;
};
type Donnees = {
  aujourdhui: string; editeur: { entreprise: string; raisonSociale: string; devise: string } | null; factureIci: boolean; equipe: AQuiConfier[];
  du: { montant: string; devise: string; clients: number; enRetard: number; autresDevises: { devise: string; montant: string }[] } | null;
  encaisse: { mois: string; montant: string; devise: string; reglements: number } | null;
  annuel: { montantHt: string; abonnements: number; resilies: number; sansPrix: number };
  rendre: { montant: string | null; aDecider: number; n: number; clients: number; seul: string | null } | null;
  doivent: LigneDue[]; aEmettre: { piece: string; debut: string; fin: string; entreprise: Qui; ecran: string; montantHt: string | null }[];
  agenda: { total: number; lignes: LigneAgenda[]; aRenouveler: Compte }; previsions: Previsions | null; mois: { mois: string; encaisse: string; couts: string | null }[];
  ceMois: { mois: string; reste: string | null; couts: { n: number } } | null; avecLeDu: string | null;
  offres: { offres: { offre: Offre; n: number; anHt: string | null; moisHt: string | null }[]; remises: { nature: 'cabinet' | 'groupe'; n: number; taux: number[] }[]; cabinets: number };
  relances: { entreprise: Qui; rang: Rang; partieLe: string }[]; regles: { relances: number[]; grace: number | null; avenir: number };
};
const ficheDe = (q: Qui) => (q.cabinet ? `#/cabinets/${q.id}` : `#/clients/${q.id}`);
const liste = (r: readonly number[]) => (r.length > 1 ? `${r.slice(0, -1).join(', ')} ${dire('console.ecran.et')} ${r.at(-1)}` : String(r[0] ?? ''));

// ── Les quatre chiffres ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Chacun mène à ce qu'il compte ; le premier se lit dessous, sur la même page : il ne mène nulle part.
function Chiffre({ cle, href, nom, valeur, sous }: { cle: string; href?: string; nom: string; valeur: ReactNode; sous: ReactNode }) {
  const dedans = <><span>{nom}</span><b>{valeur}</b><small>{sous}</small></>;
  return href ? <a className="c-en-chiffre" data-chiffre={cle} href={href}>{dedans}</a> : <div className="c-en-chiffre" data-chiffre={cle}>{dedans}</div>;
}

// ── Le chemin d'une facture : quatre pas, le prochain se voit de loin ────────────────────────────────────────────────────────────────────
function Chemin({ d, aujourdhui }: { d: LigneDue; aujourdhui: string }) {
  return (
    <ol className="c-en-chemin" aria-label={titre(`${K}.chemin_de`, { nom: d.entreprise.nom })}>
      {d.etapes.map((e, i) => {
        const m = etapeEnMots(e, d.aQui?.contact ?? null, aujourdhui);
        return (
          <li key={e.pas} data-pas={e.pas} data-etat={e.etat} {...(i === d.ici ? { 'aria-current': 'step' as const } : {})} title={m.phrase}>
            <i aria-hidden="true" /><b>{m.nom}</b><span>{m.quand}</span><span className="c-cache">{etatEnMots(e)}. {m.phrase}</span>
          </li>
        );
      })}
    </ol>
  );
}

function UneFacture({ d, aujourdhui, equipe, moi, principal, occupee, confier, appeler, ecrire }: { d: LigneDue; aujourdhui: string; equipe: AQuiConfier[]; moi: string; principal: boolean; occupee: boolean;
  confier: (membre: string | null) => void; appeler: () => void; ecrire: () => void }) {
  const s = sousLeNom(d), delai = delaiEnMots(d, aujourdhui), ton = principal ? { ton: 'principal' as const } : {};
  return (
    <li className="c-en-due" data-piece={d.piece} aria-busy={occupee || undefined}>
      <div className="c-en-grille">
        <div className="c-en-qui"><a href={ficheDe(d.entreprise)}><b data-donnee>{d.entreprise.nom}</b></a><span><span data-donnee>{s.numero}</span>{s.suite ? `, ${s.suite}` : ''}</span></div>
        <div className="c-en-reste"><b data-donnee>{enDevise(d.reste, d.devise)}</b><span className={`c-en-delai-${delai.ton}`}>{delai.texte}</span></div>
        <Chemin d={d} aujourdhui={aujourdhui} />
        <div className="c-en-gestes">
          {d.suivi ? <Confier a={d.suivi.a} roles={d.suivi.roles} equipe={equipe} moi={moi} quoi={d.entreprise.nom} confier={confier} /> : null}
          {d.aQui ? (
            <>
              <button type="button" className="c-en-rond" onClick={appeler} aria-label={titre(`${K}.appeler`, { nom: d.entreprise.nom })} title={titre(`${K}.appeler_court`)}><Icone nom="appel" taille={17} /></button>
              <button type="button" className="c-en-rond" onClick={ecrire} aria-label={titre(`${K}.relancer`, { nom: d.entreprise.nom })} title={titre(`${K}.relancer_court`)}><Icone nom="bulle" taille={17} /></button>
            </>
          ) : null}
          {d.part ? <Lien href={`#/clients/${d.entreprise.id}`} petit {...ton}>{titre(`${K}.regler_depart`)}</Lien>
            : <Lien href={`${d.ecran}/regler`} ailleurs petit {...ton} etiquette={titre(`${K}.noter_de`, { numero: d.numero ?? '—', nom: d.entreprise.nom })}>{titre(`${K}.noter`)}</Lien>}
        </div>
      </div>
    </li>
  );
}

// ── Ce qui vient ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
function quoiEnMots(l: LigneAgenda): string {
  const e: Etat = l.etat;
  if (e.etat === 'actif') { const o = l.facture ?? e; return offreEtPeriode(o.offre as Offre, o.periodicite as Periodicite); }
  return selon(l.pieces, `${K}.a.essai`);
}
function Agenda({ a, aujourdhui, jours }: { a: Donnees['agenda']; aujourdhui: string; jours: number }) {
  return (
    <section className="c-en-bloc" aria-labelledby="en-agenda">
      <div className="c-en-tete">
        <h2 id="en-agenda">{titre(`${K}.a.titre`, { jours })} <span className="c-au-n">{a.total}</span></h2>
        {a.aRenouveler.n ? <p>{maj(selon(a.aRenouveler.n, `${K}.a.renouveler`, { montant: montant(a.aRenouveler.montantHt) }))}</p> : null}
        <a href="#/abonnements">{titre(`${K}.a.tout`)}</a>
      </div>
      {a.lignes.length ? (
        <ul className="c-en-agenda">
          {a.lignes.map((l) => { const s = agendaEnMots(l, aujourdhui); return (
            <li key={l.entreprise.id}>
              <time dateTime={l.date ?? ''} title={jourCourt(l.date)}>{l.date ? seul(jourEtMoisCourt(l.date)) : '—'}</time>
              <a href={`#/clients/${l.entreprise.id}`} data-donnee>{l.entreprise.nom}</a>
              {l.montantHt ? <span className="c-en-ht"><span data-donnee>{sansUnite(l.montantHt)}</span> <small>{dire(`${K}.ht`)}</small></span> : null}
              <span className="c-en-suite"><span className="c-en-quoi">{maj(quoiEnMots(l))}</span><span className={`c-au-ou c-au-ou-${s.ton}`}>{s.texte}</span></span>
            </li>
          ); })}
        </ul>
      ) : <Vide icone="calendrier">{phrase(`${K}.a.vide`, { jours })}</Vide>}
    </section>
  );
}

// Trois mois à partir d'aujourd'hui (C55) : nos factures émises (toutes taxes comprises), nos factures préparées et les renouvellements sans facture (hors
// taxes). Trois colonnes, jamais une somme : préparer une facture la fait passer d'une colonne à la voisine.
function LesMoisQuiViennent({ p }: { p: Previsions }) {
  const P = `${K}.p`;
  const notes = [p.retard.n ? maj(selon(p.retard.n, `${P}.retard`, { montant: enDevise(p.retard.montant, p.devise) })) : null, p.plusTard.n ? maj(selon(p.plusTard.n, `${P}.plus_tard`, { montant: enDevise(p.plusTard.montant, p.devise) })) : null,
    p.sansPrix ? maj(selon(p.sansPrix, `${P}.sans_prix`)) : null, p.partants ? maj(selon(p.partants, `${P}.partants`)) : null].filter((x): x is string => x !== null);
  const cellule = (t: string, n: number, quoi: 'factures' | 'clients', devise = 'TND') => (n ? <><b data-donnee>{enDevise(t, devise)}</b> <small>{selon(n, `${P}.${quoi}`)}</small></> : <span className="c-en-rien">—</span>);
  return (
    <section className="c-en-bloc" aria-labelledby="en-prev">
      <div className="c-en-tete"><h2 id="en-prev">{titre(`${P}.titre`)}</h2><p>{phrase(`${P}.sous`)}</p></div>
      <div className="c-defile">
        <table className="c-en-mois">
          <thead><tr><th scope="col">{titre(`${P}.mois`)}</th><th scope="col">{titre(`${P}.du`)}</th><th scope="col">{titre(`${P}.prepare`)}</th><th scope="col">{titre(`${P}.attendu`)}</th></tr></thead>
          <tbody>{p.mois.map((m) => (
            <tr key={m.mois}><th scope="row">{seul(maj(moisEnMots(m.mois, false)))}</th><td data-libelle={titre(`${P}.du`)}>{cellule(m.du.montant, m.du.n, 'factures', p.devise)}</td><td data-libelle={titre(`${P}.prepare`)}>{cellule(m.prepare.montantHt, m.prepare.n, 'factures')}</td>
              <td data-libelle={titre(`${P}.attendu`)}>{cellule(m.attendu.montantHt, m.attendu.n, 'clients')}</td></tr>
          ))}</tbody>
        </table>
      </div>
      {notes.length ? <p className="c-en-note">{notes.join('. ')}.</p> : null}
    </section>
  );
}

// ── À côté ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
function Carte({ cle, nom, lien, children }: { cle: string; nom: string; lien?: { href: string; texte: string }; children: ReactNode }) {
  return (
    <section className="c-au-carte" aria-labelledby={`en-${cle}`}>
      <div className="c-au-carte-tete"><h2 id={`en-${cle}`}>{nom}</h2>{lien ? <a href={lien.href}>{lien.texte}</a> : null}</div>
      {children}
    </section>
  );
}
// Les mois à la même échelle : ce qui est entré, ce que ça a coûté. Un mois sans coût noté n'a pas de barre, et le dit.
function LesMois({ d, noter }: { d: Donnees; noter: () => void }) {
  const v = (t: string | null) => Math.max(0, Number(t ?? 0)), haut = Math.max(...d.mois.map((m) => Math.max(v(m.encaisse), v(m.couts))), 1e-9);
  const m = d.ceMois, mois = m ? moisEnMots(m.mois, false) : '', signe = (t: string) => t.startsWith('-');
  return (
    <Carte cle="mois" nom={titre(`${K}.m.titre`)} lien={{ href: '#/paiements?vue=mois', texte: titre(`${K}.m.lien`) }}>
      <p className="c-en-legende" aria-hidden="true"><span><i className="c-en-b-encaisse" />{titre(`${K}.m.encaisse`)}</span><span><i className="c-en-b-couts" />{titre(`${K}.m.couts`)}</span></p>
      <ol className="c-en-barres">
        {d.mois.map((x) => { const dit = phrase(x.couts === null ? `${K}.m.dit_sans` : `${K}.m.dit`, { mois: moisEnMots(x.mois), encaisse: montant(x.encaisse), couts: x.couts === null ? '' : montant(x.couts) }); return (
          <li key={x.mois} title={dit}>
            <a href={`#/paiements?vue=mois&mois=${x.mois}`}>
              <span className="c-en-tiges" aria-hidden="true"><i className="c-en-b-encaisse" style={{ height: `${(v(x.encaisse) / haut) * 100}%` }} />{x.couts === null ? null : <i className="c-en-b-couts" style={{ height: `${(v(x.couts) / haut) * 100}%` }} />}</span>
              <span aria-hidden="true">{seul(moisCourt(x.mois))}</span><span className="c-cache">{dit}</span>
            </a>
          </li>
        ); })}
      </ol>
      {m ? (
        <p className="c-au-note">
          {!m.reste ? phrase(`${K}.m.sans_couts`, { de_mois: deMois(m.mois, false) }) : phrase(signe(m.reste) ? `${K}.m.manque` : `${K}.m.reste`, { mois, montant: montant(m.reste.replace(/^-/, '')) })}
          {m.reste && d.avecLeDu && signe(m.reste) ? <> {phrase(signe(d.avecLeDu) ? `${K}.m.manquerait` : `${K}.m.couvrirait`, { montant: montant(d.avecLeDu.replace(/^-/, '')) })}</> : null}
        </p>
      ) : null}
      <Bouton petit icone="plus" onClick={noter}>{titre('console.ecran.paiements.c.ajouter')}</Bouton>
    </Carte>
  );
}
function LesOffres({ o }: { o: Donnees['offres'] }) {
  return (
    <Carte cle="offres" nom={titre(`${K}.o.titre`)} lien={{ href: '#/abonnements?vue=actif', texte: titre('console.ecran.nav.abonnements') }}>
      <dl className="c-en-offres">
        {o.offres.map((x) => <div key={x.offre}><dt>{maj(dire(`console.ecran.abo.offre.${x.offre}`))}{x.anHt ? <small>{dire(`${K}.o.par_an`, { montant: montant(x.anHt) })}</small> : null}</dt><dd>{maj(selon(x.n, `${K}.o.clients`))}</dd></div>)}
        {o.cabinets ? <div><dt>{titre(`${K}.o.cabinets`)}<small>{dire(`${K}.o.cabinets_sous`)}</small></dt><dd>{maj(selon(o.cabinets, `${K}.o.n_cabinets`))}</dd></div> : null}
        {o.remises.map((r) => <div key={r.nature}><dt>{titre(`${K}.o.remise.${r.nature}`)}<small>{r.taux.map((t) => `${t}\u00a0%`).join(', ')}</small></dt><dd>{maj(selon(r.n, `${K}.o.clients`))}</dd></div>)}
      </dl>
    </Carte>
  );
}
function PartiesSeules({ d }: { d: Donnees }) {
  return (
    <Carte cle="relances" nom={titre(`${K}.s.titre`)}>
      {d.relances.length ? (
        <ul className="c-en-seules">{d.relances.map((r) => <li key={`${r.entreprise.id}${r.rang}`}><a href={`#/clients/${r.entreprise.id}`} data-donnee>{r.entreprise.nom}</a><span>{maj(rangLong(r.rang))}, {quand(r.partieLe, d.aujourdhui)}</span></li>)}</ul>
      ) : <p className="c-au-note">{phrase(`${K}.s.vide`)}</p>}
      <p className="c-au-note">{d.regles.relances.length ? phrase(`${K}.s.regle`, { jours: liste(d.regles.relances) }) : phrase(`${K}.s.sans_regle`)} <a href="#/reglages?onglet=echeance">{titre(`${K}.s.regler`)}</a></p>
    </Carte>
  );
}

// ── La page ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
type Fenetre = { sorte: 'appel' | 'ecrire'; d: LigneDue } | { sorte: 'cout' | 'comptable' };
export function Encaisser() {
  const { moi } = useConsole();
  const api = useApi();
  const [l, relire] = useLecture<Donnees>('/console/a-encaisser');
  const [fenetre, setFenetre] = useState<Fenetre | null>(null);
  const [occupee, setOccupee] = useState<string | null>(null);
  // Un règlement se note dans un autre onglet : au retour sur celui-ci, la page se relit d'elle-même.
  useRelireQuandOnRegarde(relire, { attendre: () => fenetre !== null || occupee !== null || !!document.querySelector('.c-menu-liste') });
  const d = l.etat === 'lu' ? l.donnees : null, aujourdhui = d?.aujourdhui ?? moi.aujourdhui;
  const fermer = () => setFenetre(null), fait = () => { setFenetre(null); relire(); };
  const confier = (x: LigneDue, membre: string | null) => {
    if (!x.suivi) return;
    const repere = x.suivi.repere;
    void (async () => {
      setOccupee(x.piece);
      try {
        const r = await api('POST', '/console/taches/confier', { repere, membre });
        if (!r) return;
        if (r.statut === 200) toast(phrase(membre === null ? 'console.ecran.jour.rendue' : membre === moi.utilisateur ? 'console.ecran.jour.prise' : 'console.ecran.jour.confiee', { nom: d?.equipe.find((m) => m.id === membre)?.nom ?? '' }));
        else toast(refusDe(r), true);
        relire();
      } catch (e) { toast(panneDe(e), true); } finally { setOccupee(null); }
    })();
  };
  const du = d?.du ?? null, e = d?.encaisse ?? null, a = d?.annuel, r = d?.rendre ?? null;
  return (
    <div className="c-au c-en">
      <section className="c-au-fil" aria-labelledby="en-titre">
        <header className="c-entete c-au-tete">
          <div className="c-entete-texte"><h1 id="en-titre">{titre(`${K}.titre`)}</h1><p className="c-entete-sous">{phrase(`${K}.sous`)}</p></div>
          {d?.editeur ? <div className="c-entete-actions"><Bouton icone="telecharger" onClick={() => setFenetre({ sorte: 'comptable' })}>{titre(`${K}.exporter`)}</Bouton></div> : null}
        </header>
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d && !d.editeur ? (
          <div className="c-au-bloc"><Alerte ton="info"><span>{phrase('console.ecran.paiements.sans_editeur')}</span><span><Lien petit ton="principal" href="#/reglages?onglet=factures">{titre('console.ecran.paiements.sans_editeur_lien')}</Lien></span></Alerte></div>
        ) : null}
        {d && du && e && a && r ? (
          <section className="c-en-chiffres" aria-label={titre(`${K}.chiffres`)}>
            <Chiffre cle="du" nom={titre(`${K}.c.du`)} valeur={<span data-donnee>{enDevise(du.montant, du.devise)}</span>}
              sous={[!du.clients ? maj(dire(`${K}.c.personne`)) : maj(`${selon(du.clients, `${K}.c.clients`)}, ${dire(du.enRetard === 0 ? `${K}.c.aucun_retard` : du.enRetard === du.clients ? (du.clients === 1 ? `${K}.c.en_retard` : `${K}.c.tous_retard`) : `${K}.c.dont_retard`, { n: du.enRetard })}`),
                ...du.autresDevises.map((x) => enDevise(x.montant, x.devise))].join(' · ')} />
            <Chiffre cle="encaisse" href="#/paiements?vue=mois" nom={titre(`${K}.c.encaisse`, { mois: moisEnMots(e.mois, false) })} valeur={<span data-donnee>{enDevise(e.montant, e.devise)}</span>} sous={maj(selon(e.reglements, `${K}.c.reglements`))} />
            <Chiffre cle="annuel" href="#/abonnements?vue=actif" nom={titre(`${K}.c.annuel`)} valeur={<span data-donnee>{montant(a.montantHt)}</span>}
              sous={maj([selon(a.abonnements, `${K}.c.abonnes`), a.resilies ? selon(a.resilies, `${K}.c.arretent`) : ''].filter(Boolean).join(', '))} />
            <Chiffre cle="rendre" href="#/paiements?vue=a-rendre" nom={titre(`${K}.c.rendre`)} valeur={r.montant ? <span data-donnee>{enDevise(r.montant, d.editeur?.devise ?? 'TND')}</span> : titre(r.n ? `${K}.c.a_decider` : `${K}.c.rien`)}
              sous={!r.n ? maj(dire(`${K}.c.rendre_0`)) : r.seul ? <span data-donnee>{r.seul}</span> : maj(selon(r.clients, `${K}.c.clients`))} />
          </section>
        ) : null}
        {d ? (
          <>
            {d.editeur ? (
              <section className="c-en-bloc" aria-labelledby="en-dus">
                <div className="c-en-tete"><h2 id="en-dus">{titre(`${K}.d.titre`)} <span className="c-au-n">{d.doivent.length || ''}</span></h2>{d.doivent.length ? <p>{phrase(d.factureIci ? `${K}.d.sous` : `${K}.d.sous_dehors`, { societe: d.editeur.raisonSociale })}</p> : null}</div>
                {d.doivent.length ? (
                  <ul className="c-en-dues">{d.doivent.map((x, i) => <UneFacture key={x.piece} d={x} aujourdhui={aujourdhui} equipe={d.equipe} moi={moi.utilisateur} principal={i === 0} occupee={occupee === x.piece}
                    confier={(m) => confier(x, m)} appeler={() => setFenetre({ sorte: 'appel', d: x })} ecrire={() => setFenetre({ sorte: 'ecrire', d: x })} />)}</ul>
                ) : <Vide icone="ok">{phrase(`${K}.d.vide`)}</Vide>}
              </section>
            ) : null}
            {d.aEmettre.length ? (
              <section className="c-en-bloc" aria-labelledby="en-emettre">
                <div className="c-en-tete"><h2 id="en-emettre">{titre(`${K}.e.titre`)} <span className="c-au-n">{d.aEmettre.length}</span></h2><p>{phrase(`${K}.e.sous`)}</p></div>
                <ul className="c-en-emettre">
                  {d.aEmettre.map((x, i) => (
                    <li key={x.piece}>
                      <a href={ficheDe(x.entreprise)} data-donnee>{x.entreprise.nom}</a>
                      <span>{maj(dire(`${K}.e.periode`, { du: jourProche(x.debut, aujourdhui), au: jourCourt(x.fin) }))}</span>
                      <span className="c-en-ht">{x.montantHt ? <><span data-donnee>{sansUnite(x.montantHt)}</span> <small>{dire(`${K}.ht`)}</small></> : ''}</span>
                      <Lien href={x.ecran} ailleurs petit {...(!d.doivent.length && i === 0 ? { ton: 'principal' as const } : {})} etiquette={titre('console.ecran.paiements.d.emettre_de', { nom: x.entreprise.nom })}>{titre('console.ecran.paiements.d.emettre')}</Lien>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <Agenda a={d.agenda} aujourdhui={aujourdhui} jours={d.regles.avenir} />
            {d.previsions ? <LesMoisQuiViennent p={d.previsions} /> : null}
          </>
        ) : null}
      </section>
      {d ? <aside className="c-au-cote" aria-label={titre(`${K}.cote`)}>{d.mois.length ? <LesMois d={d} noter={() => setFenetre({ sorte: 'cout' })} /> : null}<LesOffres o={d.offres} /><PartiesSeules d={d} /></aside> : null}
      {fenetre?.sorte === 'appel' ? <NoterAppel client={fenetre.d.entreprise} aQui={fenetre.d.aQui} fermer={fermer} fait={fait} /> : null}
      {fenetre?.sorte === 'ecrire' ? <EcrireAuContact client={fenetre.d.entreprise} contexte="facture_due" valeurs={valeursDuRappel(fenetre.d, aujourdhui)} fermer={fermer} fait={fait} /> : null}
      {fenetre?.sorte === 'cout' ? <FenetreCout mois={aujourdhui.slice(0, 7)} aujourdhui={aujourdhui} fermer={fermer} fait={fait} /> : null}
      {fenetre?.sorte === 'comptable' ? <FenetreComptable aujourdhui={aujourdhui} fermer={fermer} /> : null}
    </div>
  );
}
