// Le journal de la console (C1 ; serveur/console/routes.ts, GET /console/journal ; 0083, plateforme.geste_console) :
// chaque geste de la console et de l'outil de l'exploitation, avec son auteur, son rôle, son motif, et ce qu'il a changé.
// Rien ne s'y modifie ni ne s'y efface (la base le refuse). Le plus récent en haut, regroupé par jour ; les plus anciens
// se demandent (la suite se lit à partir du dernier lu, jamais par numéro de page : une ligne neuve ne décale rien).
// Refait en 1.390.518 : un geste tient en deux lignes (quoi et sur quoi, puis pourquoi et ce qui a changé) au lieu de dix ; à côté, qui et quelle sorte se
// choisissent d'un clic, chacun avec son nombre ; un jour se nomme comme on le dit (« Aujourd'hui · mardi 13 octobre »).
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { montant } from '../argent.ts';
import { dire, phrase, selon, titre } from '../langue.ts';
import { poserAdresse } from '../adresses.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture, type Role } from '../contexte.ts';
import { telechargerCsv } from '../tableur.ts';
import { deMois, heureDe, jourCourt, jourDe, jourEtMoisCourt, jourLong, jourMois, joursEntre } from '../temps.ts';
import { Alerte, Avatar, Bouton, Dialogue, Icone, Lien, maj, Puce, toast, Vide, Zone } from '../ui.tsx';
import { nChangements, type Acces } from './AccesDossier.tsx';
import { Changements, EtPuis } from './Changements.tsx';
import { refDemande } from './Support.tsx';

type Ligne = {
  id: string; le: string; role: Role | null; geste: string; motif: string; avant: Record<string, unknown> | null; apres: Record<string, unknown> | null;
  qui: { id: string; nom: string } | null; entreprise: { id: string; raisonSociale: string } | null; membre: { id: string; nom: string } | null;
  // Un geste du service (serveur/console/alertes.ts, `sujetDuService`) : la règle visée, l'alerte d'essai, la fin prévue.
  service?: { regle: string | null; essai: boolean; fin: string | null };
  // Un geste des réglages (serveur/console/reglages.ts, `sujetDesReglages`) : la règle relue et l'avis, les deux jours du
  // message, le prix préparé ou retiré, le préavis, une règle de l'abonnement, ou ce qu'une offre comprend.
  reglages?: {
    regle: string | null; reluePar: string | null; avis: 'juste' | 'a_corriger' | null; du: string | null; au: string | null;
    prix: { quoi: string; periodicite: 'annuel' | 'mensuel'; aPartirDu: string | null; avant: string | null; apres: string | null } | null;
    preavis: { avant: number | null; apres: number | null } | null;
    regleAbonnement?: { code: 'essai' | 'grace' | 'relances'; avant: number[] | null; apres: number[] | null } | null;
    contenu?: { offre: 'essentiel' | 'complet'; quoi: 'caisses' | 'etablissements' | 'salaries' | 'paie' | 'compta' | 'stock' | 'pilotage'; aPartirDu: string | null; avant: number | null; apres: number | null } | null;
    remise?: { code: 'groupe' | 'cabinet'; aPartirDu: string | null; avant: { taux: number; mois: number | null } | null; apres: { taux: number; mois: number | null } | null } | null;
    // Une nouveauté (0120) : son code, et son nom tant que la version en service la porte.
    nouveaute?: string | null; nomNouveaute?: string | null;
    // (1.390.100, NCONS-5) Un réglage à distance (0232) : sa clé, son unité, sa valeur d'origine, l'ancienne et la nouvelle.
    distant?: { cle: string; unite: string; defaut: number; avant: number | null; apres: number | null } | null;
  };
  // (1.390.100, NCONS-5) L'état d'un module changé ou un changement programmé annulé (serveur/console/routes.ts, `moduleDuGeste`).
  module?: { nom: string; annule: boolean; avant: string | null; apres: string | null; debut: string | null; fin: string | null; part: number | null };
};
type Membre = { utilisateur: string; nom: string; actif: boolean };

// Un geste du service porte sur une règle de la veille (la sourdine, la prise en charge d'une de ses alertes) ou sur
// l'alerte d'essai ; une sourdine dit jusqu'à quand elle devait courir.
function SurLeService({ s }: { s: NonNullable<Ligne['service']> }) {
  if (s.regle) return <a href={`#/service/incidents?vue=passes&regle=${s.regle}`}>{titre('console.ecran.journal.sur_regle', { nom: dire(`console.ecran.service.regle.${s.regle}.nom`) })}</a>;
  return s.essai ? <a href="#/service/incidents?vue=preparer">{titre('console.ecran.journal.sur_essai')}</a> : null;
}
function ChangeDuService({ geste, s }: { geste: string; s: NonNullable<Ligne['service']> }) {
  if (!s.fin || (geste !== 'service.sourdine' && geste !== 'service.sourdine_levee')) return null;
  // (1.390.526) La fin s'écrit comme sur la règle et dans le message : « jusqu'au 2 janv. à 03:20 » ; l'année est sur la ligne.
  const quand = dire('console.ecran.journal.le_a', { jour: jourEtMoisCourt(jourDe(s.fin)), heure: heureDe(s.fin) });
  return <span className="c-changes"><span className="c-change">{dire(`console.ecran.journal.${geste === 'service.sourdine' ? 'jusqua' : 'devait_courir'}`, { quand })}</span></span>;
}

// Un geste des réglages porte sur une règle du registre (l'avis de qui l'a relue) ou sur le message aux clients (ses jours).
// Un geste du support porte sur une demande (0095) : son numéro, qui l'ouvre dans l'écran Support.
function LaDemande({ avant, apres }: { avant: Record<string, unknown> | null; apres: Record<string, unknown> | null }) {
  const id = typeof apres?.demande === 'string' ? apres.demande : typeof avant?.demande === 'string' ? avant.demande : null;
  const numero = typeof apres?.numero === 'number' ? apres.numero : typeof avant?.numero === 'number' ? avant.numero : null;
  if (!id || numero === null) return null;
  return <span className="c-changes"><a className="c-change" href={`#/support?demande=${id}`}>{titre('console.ecran.journal.sur_demande', { ref: refDemande(numero) })}</a></span>;
}
// Des demandes qui changent de main au départ de quelqu'un (0323) : leurs numéros (six au plus), et qui les reprend.
function LaReleve({ avant, apres }: { avant: Record<string, unknown> | null; apres: Record<string, unknown> | null }) {
  const ids = Array.isArray(avant?.demandes) ? avant.demandes as unknown[] : [], numeros = Array.isArray(avant?.numeros) ? avant.numeros as unknown[] : [];
  const vues = numeros.slice(0, 6), reste = numeros.length - vues.length;
  if (!vues.length) return null;
  return (
    <span className="c-changes">
      <span className="c-change c-jr-refs">
        {vues.map((n, i) => <a key={String(n)} href={`#/support?demande=${String(ids[i])}`} data-donnee>{refDemande(Number(n))}</a>)}
        {reste > 0 ? <span>{dire('console.ecran.journal.releve_reste', { n: reste })}</span> : null}
      </span>{' '}
      <span className="c-change">{typeof apres?.a === 'string' ? <ins data-phrase>{titre('console.ecran.journal.releve_a', { nom: apres.a })}</ins> : <ins>{titre('console.ecran.journal.releve_personne')}</ins>}</span>
    </span>
  );
}
// Ce qui a un prix (0103) : une offre (« Essentiel »), ou ce qui s'ajoute (« une caisse de plus »).
const nomDuPrix = (q: string) => (q === 'essentiel' || q === 'complet' ? dire(`console.ecran.reglages.p.offre.${q}`) : dire(`console.ecran.reglages.a.nom.${q}`));
function SurLesReglages({ r }: { r: NonNullable<Ligne['reglages']> }) {
  if (r.prix) return <a href="#/reglages">{titre('console.ecran.journal.sur_prix', { quoi: nomDuPrix(r.prix.quoi), periode: dire(`console.ecran.reglages.p.periode.${r.prix.periodicite}`) })}</a>;
  if (r.preavis) return <a href="#/reglages">{titre('console.ecran.journal.sur_preavis')}</a>;
  if (r.nouveaute) return <a href="#/reglages?onglet=messages&place=nouveautes">{titre('console.ecran.journal.sur_nouveaute')} « <span data-donnee>{r.nomNouveaute ?? r.nouveaute}</span> »</a>;
  if (r.regleAbonnement) return <a href="#/reglages">{titre(`console.ecran.journal.sur_regle_abo.${r.regleAbonnement.code}`)}</a>;
  if (r.remise) return <a href="#/reglages">{titre(`console.ecran.journal.sur_remise.${r.remise.code}`)}</a>;
  if (r.distant) return <a href="#/reglages?onglet=pilotage">{titre(`console.ecran.pilotage.rd.r.${r.distant.cle}`)}</a>;
  if (r.contenu) return <a href="#/reglages">{titre('console.ecran.journal.sur_contenu', { offre: dire(`console.ecran.reglages.p.offre.${r.contenu.offre}`), quoi: dire(`console.ecran.reglages.c.quoi.${r.contenu.quoi}`) })}</a>;
  return r.regle ? <a href="#/reglages?onglet=regles">{titre('console.ecran.journal.sur_regle_commune', { code: r.regle })}</a>
    : <a href="#/reglages?onglet=messages">{titre('console.ecran.journal.sur_message')}</a>;
}
function ChangeDesReglages({ geste, r }: { geste: string; r: NonNullable<Ligne['reglages']> }) {
  // Un prix préparé : celui d'avant barré, le nouveau à sa date. Retiré : le prix retiré (à sa date) barré, celui qui reste.
  if (r.prix) {
    const date = r.prix.aPartirDu ? ` ${dire('console.ecran.journal.a_partir_du', { jour: jourCourt(r.prix.aPartirDu) })}` : '';
    const retire = geste === 'reglages.prix_retire';
    return (
      <span className="c-changes"><span className="c-change">
        {r.prix.avant ? <><del data-donnee>{montant(r.prix.avant)}{retire ? date : ''}</del> → </> : null}
        {r.prix.apres ? <ins data-donnee>{montant(r.prix.apres)}{retire ? '' : date}</ins> : '—'}
      </span></span>
    );
  }
  if (r.preavis) {
    const jours = (n: number | null) => (n === null ? '—' : selon(n, 'console.ecran.journal.jours'));
    return <span className="c-changes"><span className="c-change"><del data-donnee>{jours(r.preavis.avant)}</del> → <ins data-donnee>{jours(r.preavis.apres)}</ins></span></span>;
  }
  // Une règle de l'abonnement (0104) : ses jours d'avant barrés, les nouveaux (« 15, 7, 1 j » → « 10, 3 j »).
  if (r.regleAbonnement) {
    const jours = (j: number[] | null) => (j === null ? '—' : j.length === 1 ? selon(j[0] ?? 0, 'console.ecran.journal.jours') : dire('console.ecran.journal.jours_liste', { liste: j.join(', ') }));
    return <span className="c-changes"><span className="c-change"><del data-donnee>{jours(r.regleAbonnement.avant)}</del> → <ins data-donnee>{jours(r.regleAbonnement.apres)}</ins></span></span>;
  }
  // Ce qu'une offre comprend (0105) : comme un prix, ce qu'elle comprenait barré, le nouveau à sa date ; retiré, le
  // changement retiré (à sa date) barré, ce qui reste.
  if (r.contenu) {
    const c = r.contenu;
    const date = c.aPartirDu ? ` ${dire('console.ecran.journal.a_partir_du', { jour: jourCourt(c.aPartirDu) })}` : '';
    const retire = geste === 'reglages.contenu_retire';
    const dit = (n: number | null) => (n === null ? '—' : selon(n, `console.ecran.reglages.c.dit.${c.quoi}`));
    return (
      <span className="c-changes"><span className="c-change">
        <del data-donnee>{dit(c.avant)}{retire ? date : ''}</del> → <ins data-donnee>{dit(c.apres)}{retire ? '' : date}</ins>
      </span></span>
    );
  }
  // Une remise (0106) : comme un prix, celle d'avant barrée, la nouvelle à sa date ; retirée, celle qui est retirée (à
  // sa date) barrée, celle qui reste.
  if (r.remise) {
    const x = r.remise;
    const date = x.aPartirDu ? ` ${dire('console.ecran.journal.a_partir_du', { jour: jourCourt(x.aPartirDu) })}` : '';
    const retire = geste === 'reglages.remise_retiree';
    const dit = (v: { taux: number; mois: number | null } | null) => (v === null ? '—' : x.code === 'cabinet' && v.mois !== null
      ? dire('console.ecran.reglages.rm.taux_mois', { taux: v.taux, mois: selon(v.mois, 'console.ecran.reglages.rm.mois') }) : dire('console.ecran.reglages.rm.taux', { taux: v.taux }));
    return (
      <span className="c-changes"><span className="c-change">
        <del data-donnee>{dit(x.avant)}{retire ? date : ''}</del> → <ins data-donnee>{dit(x.apres)}{retire ? '' : date}</ins>
      </span></span>
    );
  }
  // (1.390.100, NCONS-5) Un réglage à distance : la valeur d'avant barrée, la nouvelle ; `null` est la valeur d'origine.
  if (r.distant) {
    const d = r.distant;
    const val = (n: number | null) => {
      const v = n ?? d.defaut;
      const t = dire(`console.ecran.pilotage.rd.unite.${d.unite}_${v > 1 ? 'n' : '1'}`, { n: v });
      return n === null ? dire('console.ecran.journal.distant_origine', { valeur: t }) : t;
    };
    return <span className="c-changes"><span className="c-change"><del data-donnee>{val(d.avant)}</del> → <ins data-donnee>{val(d.apres)}</ins></span></span>;
  }
  // Une nouveauté allumée ou éteinte : laquelle, puisque le « sur qui » est l'entreprise. Ouverte ou refermée : le « sur
  // quoi » la nomme déjà.
  if (r.nouveaute) {
    return geste === 'reglages.nouveaute_allumee' || geste === 'reglages.nouveaute_eteinte'
      ? <span className="c-changes"><span className="c-change" data-donnee>{r.nomNouveaute ?? r.nouveaute}</span></span> : null;
  }
  const t = r.regle && r.reluePar ? dire(`console.ecran.journal.relue_${r.avis === 'a_corriger' ? 'corriger' : 'juste'}`, { qui: r.reluePar })
    : r.du && r.au ? dire('console.ecran.journal.du_au', { du: jourCourt(r.du), au: jourCourt(r.au) }) : null;
  return t ? <span className="c-changes"><span className="c-change" data-donnee>{t}</span></span> : null;
}

// (1.390.100, NCONS-5) Un module : son nom, l'état d'avant barré et le nouveau, ses heures (de Tunis) et sa part. Sans
// entreprise, le geste vaut pour tout le monde, et « Sur quoi » le dit.
const quandTunis = (iso: string) => dire('console.ecran.journal.le_a', { jour: jourCourt(jourDe(iso)), heure: heureDe(iso) });
function LeModule({ m }: { m: NonNullable<Ligne['module']> }) {
  const etat = (e: string | null) => (e ? dire(e === 'serveur' ? 'console.ecran.modules.source.serveur' : `console.ecran.modules.etat.${e}`) : '—');
  const heures = m.debut && m.fin ? dire('console.ecran.journal.du_au', { du: quandTunis(m.debut), au: quandTunis(m.fin) })
    : m.debut ? dire('console.ecran.journal.a_partir_du', { jour: quandTunis(m.debut) }) : m.fin ? dire('console.ecran.journal.jusqu_au', { quand: quandTunis(m.fin) }) : null;
  return (
    <span className="c-changes"><span className="c-change">
      <b data-donnee>{m.nom}</b> : {m.annule ? <del data-donnee>{etat(m.apres)}</del> : <>{m.avant ? <><del data-donnee>{etat(m.avant)}</del> → </> : null}<ins data-donnee>{etat(m.apres)}</ins></>}
      {m.part !== null ? ` · ${dire('console.ecran.journal.module_part', { part: m.part })}` : ''}{heures ? ` · ${heures}` : ''}
    </span></span>
  );
}
// (1.390.100, NCONS-5) Une lecture seule posée, prévue, levée ou annulée : ses heures, de Tunis.
function LaLectureSeule({ avant, apres }: { avant: Record<string, unknown> | null; apres: Record<string, unknown> | null }) {
  const v = apres ?? avant;
  const debut = typeof v?.debut === 'string' ? v.debut : null, fin = typeof v?.fin === 'string' ? v.fin : null;
  if (!debut || !fin) return null;
  return <span className="c-changes"><span className="c-change" data-donnee>{maj(dire('console.ecran.journal.du_au', { du: quandTunis(debut), au: quandTunis(fin) }))}</span></span>;
}

// La famille d'un geste, lue dans son nom : l'abonnement d'un client, l'équipe, le service, les réglages, le support, nos
// factures, les groupes (0106), les paiements (0108).
const FAMILLES = ['abonnement', 'equipe', 'service', 'reglages', 'support', 'factures', 'groupes', 'paiements', 'clients'] as const;
// Un geste sur un groupe (0106) : la société y entre (le groupe créé avec elle, s'il est neuf) ou en sort.
function LeGroupe({ geste, avant, apres }: { geste: string; avant: Record<string, unknown> | null; apres: Record<string, unknown> | null }) {
  const nom = typeof apres?.nom === 'string' ? apres.nom : typeof avant?.nom === 'string' ? avant.nom : null;
  if (!nom) return null;
  const cle = geste === 'groupes.sortie' ? 'groupe_hors' : apres?.cree === true ? 'groupe_cree' : 'groupe_dans';
  return <span className="c-changes"><span className="c-change" data-donnee>{maj(dire(`console.ecran.journal.${cle}`, { nom }))}</span></span>;
}
// Un coût du mois saisi ou retiré (0108) : son nom et son montant ; retiré, barré. Son mois, c'est ce sur quoi il porte (« Les coûts de décembre 2026 »).
const moisDuCout = (c: Record<string, unknown> | null) => (c && typeof c.mois === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(c.mois) ? c.mois : null);
function SurLesCouts({ avant, apres }: { avant: Record<string, unknown> | null; apres: Record<string, unknown> | null }) {
  const m = moisDuCout(apres ?? avant);
  return m ? <a href={`#/paiements?vue=mois&mois=${m}`}>{titre('console.ecran.journal.sur_couts', { de_mois: deMois(m) })}</a> : null;
}
function LeCout({ avant, apres }: { avant: Record<string, unknown> | null; apres: Record<string, unknown> | null }) {
  const c = apres ?? avant;
  const m = moisDuCout(c);
  if (!c || !m || typeof c.libelle !== 'string' || typeof c.montant !== 'string') return null;
  const texte = `${c.libelle} : ${montant(c.montant)}`;
  return <span className="c-changes"><span className="c-change">{apres ? <ins data-donnee>{texte}</ins> : <del data-donnee>{texte}</del>}</span></span>;
}
// Un même geste sur plusieurs clients (0325) : chez combien il est fait, et sur combien quand quelqu'un l'a refusé.
function LeLot({ apres }: { apres: Record<string, unknown> | null }) {
  const faits = typeof apres?.faits === 'number' ? apres.faits : null, clients = typeof apres?.clients === 'number' ? apres.clients : null;
  if (faits === null || clients === null) return null;
  return <span className="c-changes"><span className="c-change">{maj(selon(faits, 'console.ecran.journal.lot'))}{faits < clients ? ` ${dire('console.ecran.journal.lot_sur', { n: clients })}` : ''}</span></span>;
}
const familleDe = (geste: string) => FAMILLES.find((f) => geste.startsWith(`${f}.`)) ?? null;

// Un jour comme on le dit : « Aujourd'hui · mardi 13 octobre », « Hier · lundi 12 octobre », « samedi 10 octobre » ; l'année
// seulement quand ce n'est pas celle d'aujourd'hui.
function jourEnMots(jour: string, aujourdhui: string): string {
  const long = jourLong(jour);
  const sansAnnee = jour.slice(0, 4) === aujourdhui.slice(0, 4) ? long.replace(/\s\d{4}$/, '') : long;
  const n = joursEntre(jour, aujourdhui);
  return n === 0 ? `${maj(dire('console.ecran.temps.aujourdhui'))} · ${sansAnnee}` : n === 1 ? `${maj(dire('console.ecran.temps.hier'))} · ${sansAnnee}` : maj(sansAnnee);
}

// Les sortes de geste (la maquette Journal ; 0114, plateforme.sorte_du_geste) : le filtre et la couleur de chaque ligne.
const SORTES = ['abonnements', 'clients', 'paiements', 'factures', 'support', 'acces', 'donnees', 'service', 'reglages', 'equipe', 'journal', 'systeme'] as const;
type Sorte = typeof SORTES[number];
const PLAGES = ['1j', '7j', '30j', 'tout'] as const;
type Plage = typeof PLAGES[number];
type Chiffres = { accesOuverts: { entreprise: string; fin: string }[] };
// Ce que chacun a fait sur la période (0339), geste par geste : le nombre à côté de chaque personne et de chaque sorte.
type Compte = { qui: string | null; geste: string; sorte: Sorte; n: number; reserve: boolean };
type PageLue = { aujourdhui: string; role: Role; plage: Plage; chiffres: Chiffres; comptes?: Compte[]; lignes: (Ligne & { sorte?: Sorte; systeme?: boolean; reserve?: boolean })[]; suite: string | null };
type Filtres = { qui: string; sorte: Sorte | ''; geste: string; plage: Plage; q: string; reserves: boolean; systeme: boolean };
const SANS_FILTRE: Filtres = { qui: '', sorte: '', geste: '', plage: '30j', q: '', reserves: false, systeme: false };
const J = 'console.ecran.journal';
const nomDuGeste = (g: string) => titre(`${J}.g.${g.replaceAll('-', '_')}`);

// La ligne d'un geste du système (0114) : une relance partie, un paiement reconnu par le prestataire — sans personne ni motif.
function GesteDuSysteme({ l }: { l: Ligne }) {
  const r = l.apres ?? {};
  if (l.geste === 'systeme.relance') {
    const rang = typeof r.rang === 'string' ? r.rang : '';
    const quoi = rang === 'lecture_seule' ? dire(`${J}.sys.relance_lecture`) : /^j\d+$/.test(rang) ? dire(`${J}.sys.relance_j`, { n: rang.slice(1) }) : dire(`${J}.sys.relance`);
    return <span className="c-changes"><span className="c-change">{maj(quoi)}</span>{typeof r.echeance === 'string' ? <EtPuis /> : null}{typeof r.echeance === 'string' ? <span className="c-change">{dire(`${J}.sys.echeance`, { jour: jourCourt(r.echeance) })}</span> : null}</span>;
  }
  // Un paiement reconnu par le prestataire : sa facture, et jusqu'à quand l'abonnement est payé.
  return (
    <span className="c-changes">
      {typeof r.facture === 'string' ? <span className="c-change" data-donnee>{r.facture}</span> : null}{typeof r.facture === 'string' && typeof r.payeJusquAu === 'string' ? <EtPuis /> : null}
      {typeof r.payeJusquAu === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.payeJusquAu) ? <span className="c-change">{dire(`${J}.sys.paye_jusqu_au`, { jour: jourCourt(r.payeJusquAu) })}</span> : null}
    </span>
  );
}
// Sur quoi un geste porte : un client, un membre, une règle, un module, les coûts d'un mois ; rien, quand son nom dit tout.
function SurQuoi({ l }: { l: Ligne }) {
  if (l.entreprise) return <a href={`#/clients/${l.entreprise.id}`} data-donnee>{l.entreprise.raisonSociale}</a>;
  if (l.membre) return <span data-donnee>{l.membre.nom}</span>;
  if (l.module) return <a href="#/versions">{titre(`${J}.module_tous`)}</a>;
  if (l.reglages) return <SurLesReglages r={l.reglages} />;
  // Une fiche de la documentation, une évolution, un incident : son titre ou son numéro, qui ouvre sa page.
  const dit = (cle: string) => [l.apres?.[cle], l.avant?.[cle]].find((v): v is string => typeof v === 'string' && v !== '') ?? null;
  const page = l.geste.startsWith('support.doc_') ? ['#/support?vue=doc', dit('titre')] as const : l.geste.startsWith('support.evolution_') ? ['#/support?vue=evolutions', dit('titre')] as const
    : l.geste.startsWith('service.incident_') ? ['#/service/incidents', dit('ref')] as const : null;
  if (page?.[1]) return <a href={page[0]} data-donnee>{page[1]}</a>;
  if (l.service) return <SurLeService s={l.service} />;
  return familleDe(l.geste) === 'paiements' ? <SurLesCouts avant={l.avant} apres={l.apres} /> : null;
}
// Un motif que la base pose elle-même, quand elle n'en demande pas (0133, 0134) : il répète le nom du geste, la ligne ne le montre pas.
const POSES = ['documentation du support', 'demande d\'évolution'];
// Ce qu'il a changé, sur une ligne : la valeur d'avant barrée, la nouvelle.
function CeQuiChange({ l }: { l: PageLue['lignes'][number] }) {
  const famille = familleDe(l.geste);
  return l.systeme ? <GesteDuSysteme l={l} /> : l.module ? <LeModule m={l.module} />
    : l.geste.startsWith('service.lecture_seule') ? <LaLectureSeule avant={l.avant} apres={l.apres} />
      : l.service ? <ChangeDuService geste={l.geste} s={l.service} /> : l.reglages ? <ChangeDesReglages geste={l.geste} r={l.reglages} />
        : l.geste === 'equipe.releve' ? <LaReleve avant={l.avant} apres={l.apres} />
          : l.geste.startsWith('lot.') ? <LeLot apres={l.apres} />
            : famille === 'support' ? <LaDemande avant={l.avant} apres={l.apres} />
              : famille === 'groupes' ? <LeGroupe geste={l.geste} avant={l.avant} apres={l.apres} />
                : famille === 'paiements' ? <LeCout avant={l.avant} apres={l.apres} /> : <Changements avant={l.avant} apres={l.apres} />;
}

// Ce que l'adresse demande : une personne, une sorte, des gestes précis, une période (un chiffre de l'équipe ouvre le journal sur ce qu'il compte).
export type Demande = { qui: string | null; sorte: string | null; geste: string | null; plage: string | null };
const lireDemande = (d: Demande): Filtres => ({ ...SANS_FILTRE, qui: d.qui ?? '', sorte: SORTES.find((s) => s === d.sorte) ?? '', geste: d.geste ?? '', plage: PLAGES.find((p) => p === d.plage) ?? '30j' });

export function Journal({ entreprise, demande, tour }: { entreprise: string | null; demande: Demande; tour: number }) {
  const api = useApi();
  const { moi } = useConsole();
  const direction = moi.role === 'direction';
  const [equipe] = useLecture<{ membres: Membre[] }>(direction ? '/console/equipe' : '/console/moi', direction ? 'equipe' : 'moi');
  const [onglet, setOnglet] = useState<'gestes' | 'acces'>('gestes');
  const [f, setF] = useState<Filtres>(() => lireDemande(demande));
  const [qTape, setQTape] = useState('');
  // Une personne ou une sorte demandée d'ailleurs (« ses gestes au journal », un chiffre de l'équipe) remplace celles-ci ; l'adresse suit le choix.
  const cleDemandee = [demande.qui, demande.sorte, demande.geste, demande.plage].join('|');
  useEffect(() => { const d = lireDemande(demande); setF((x) => ({ ...x, qui: d.qui, sorte: d.sorte, geste: d.geste, plage: d.plage })); }, [cleDemandee, tour]);
  // La recherche part quand on s'arrête de taper.
  useEffect(() => { const t = setTimeout(() => setF((x) => (x.q === qTape.trim() ? x : { ...x, q: qTape.trim() })), 300); return () => clearTimeout(t); }, [qTape]);
  useEffect(() => {
    const p = new URLSearchParams();
    if (entreprise) p.set('entreprise', entreprise);
    if (f.qui) p.set('qui', f.qui);
    if (f.sorte) p.set('sorte', f.sorte);
    if (f.geste) p.set('geste', f.geste);
    if (f.plage !== '30j') p.set('plage', f.plage);
    const s = p.toString().replaceAll('%2C', ',');
    poserAdresse(`#/journal${s ? `?${s}` : ''}`);
  }, [entreprise, f.qui, f.sorte, f.geste, f.plage]);
  const [lu, setLu] = useState<PageLue | null>(null);
  const [comptes, setComptes] = useState<Compte[]>([]);
  const [lignes, setLignes] = useState<PageLue['lignes'] | null>(null);
  const [suite, setSuite] = useState<string | null>(null);
  const [panne, setPanne] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [exporter, setExporter] = useState(false);

  const parametres = useCallback((avant: string | null) => {
    const p = new URLSearchParams({ limite: '50', plage: f.plage });
    if (f.qui) p.set('qui', f.qui);
    if (entreprise) p.set('entreprise', entreprise);
    if (f.sorte) p.set('sorte', f.sorte);
    if (f.geste) p.set('geste', f.geste);
    if (f.q) p.set('q', f.q);
    if (f.reserves) p.set('reserves', '1');
    if (f.systeme) p.set('systeme', '1');
    if (avant) p.set('avant', avant);
    return p;
  }, [f, entreprise]);
  const lire = useCallback(async (avant: string | null) => {
    setOccupe(true);
    setPanne(null);
    try {
      const r = await api<PageLue>('GET', `/console/journal?${parametres(avant).toString()}`);
      if (!r) return;
      if (r.statut !== 200) { setPanne(refusDe(r)); return; }
      setLu(r.corps);
      if (r.corps.comptes) setComptes(r.corps.comptes);
      setLignes((x) => (avant && x ? [...x, ...r.corps.lignes] : r.corps.lignes));
      setSuite(r.corps.suite);
    } catch (x) { setPanne(panneDe(x)); } finally { setOccupe(false); }
  }, [api, parametres]);
  useEffect(() => { setLignes(null); void lire(null); }, [lire]);

  const membres = direction && equipe.etat === 'lu' ? equipe.donnees.membres : [];
  const nomEntreprise = entreprise ? lignes?.find((l) => l.entreprise?.id === entreprise)?.entreprise?.raisonSociale ?? null : null;
  const changer = (x: Partial<Filtres>) => setF((y) => ({ ...y, ...x }));
  const effacer = () => { setF({ ...SANS_FILTRE, plage: f.plage }); setQTape(''); };
  // Regroupés par jour (de Tunis), dans l'ordre où ils arrivent.
  const jours: { jour: string; lignes: PageLue['lignes'] }[] = [];
  for (const l of lignes ?? []) {
    const j = jourDe(l.le);
    const dernier = jours.at(-1);
    if (dernier?.jour === j) dernier.lignes.push(l); else jours.push({ jour: j, lignes: [l] });
  }
  // Le nombre à côté de chaque choix : ce que la liste montrerait si on le touchait, l'autre choix gardé.
  const somme = (l: Compte[]) => l.reduce((s, c) => s + c.n, 0);
  const duSysteme = comptes.filter((c) => c.sorte === 'systeme'), desGestes = comptes.filter((c) => c.sorte !== 'systeme');
  const combien = (garde: (c: Compte) => boolean) => somme(desGestes.filter(garde));
  const deLaSorte = (c: Compte) => !f.sorte || f.sorte === 'systeme' || c.sorte === f.sorte, deLaPersonne = (c: Compte) => !f.qui || c.qui === f.qui;
  const personnes = membres.filter((m) => m.actif || m.utilisateur === f.qui || combien((c) => c.qui === m.utilisateur) > 0);
  const duServeur = combien((c) => c.qui === null && deLaSorte(c));
  // Une sorte sans aucun geste sur la période ne se propose pas ; choisir une personne ne fait pas bouger la liste.
  const sortes = SORTES.filter((s) => s !== 'systeme' && (s === f.sorte || combien((c) => c.sorte === s) > 0));
  const ouverts = lu?.chiffres.accesOuverts ?? [], ouvert = ouverts[0] ?? null;
  const reserves = () => changer({ reserves: !f.reserves, systeme: false, sorte: f.sorte === 'systeme' ? '' : f.sorte });
  const systeme = () => changer(f.systeme ? { systeme: false, sorte: f.sorte === 'systeme' ? '' : f.sorte } : { systeme: true, sorte: 'systeme', reserves: false, qui: '', geste: '' });
  const nomDe = (id: string) => membres.find((m) => m.utilisateur === id)?.nom ?? lignes?.find((l) => l.qui?.id === id)?.qui?.nom ?? '';
  // Ce qui est choisi, au-dessus de la liste : chaque choix s'enlève d'un clic.
  const choisis: { cle: string; texte: ReactNode; oter: () => void }[] = [
    ...(entreprise ? [{ cle: 'entreprise', texte: nomEntreprise ? <span data-donnee>{nomEntreprise}</span> : titre(`${J}.une_entreprise`), oter: () => { location.hash = '#/journal'; } }] : []),
    ...(f.qui ? [{ cle: 'qui', texte: <span data-donnee>{nomDe(f.qui) || '…'}</span>, oter: () => changer({ qui: '' }) }] : []),
    ...(f.geste ? [{ cle: 'geste', texte: f.geste.split(',').map(nomDuGeste).join(', '), oter: () => changer({ geste: '' }) }] : []),
    ...(f.sorte && f.sorte !== 'systeme' ? [{ cle: 'sorte', texte: titre(`${J}.s.${f.sorte}`), oter: () => changer({ sorte: '' }) }] : []),
    ...(f.reserves ? [{ cle: 'reserves', texte: titre(`${J}.reserves`), oter: reserves }] : []),
    ...(f.systeme ? [{ cle: 'systeme', texte: titre(`${J}.systeme`), oter: systeme }] : []),
    ...(f.q ? [{ cle: 'q', texte: <>« <span data-donnee>{f.q}</span> »</>, oter: () => { setQTape(''); changer({ q: '' }); } }] : []),
  ];

  return (
    <div className={`c-au c-jr${onglet === 'acces' ? ' c-jr-seul' : ''}`}>
      <section className="c-au-fil" aria-labelledby="jr-titre">
        <header className="c-entete c-au-tete">
          <div className="c-entete-texte"><h1 id="jr-titre">{titre(`${J}.titre`)}</h1><p className="c-entete-sous">{phrase(direction ? `${J}.sous` : `${J}.sous_support`)}</p></div>
          {direction && onglet === 'gestes' && lignes && lignes.length ? (
            <div className="c-entete-actions"><Bouton icone="telecharger" onClick={() => setExporter(true)}>{titre(`${J}.ex.ouvrir`)}</Bouton></div>
          ) : null}
        </header>
        <nav className="c-onglets c-jr-onglets" aria-label={titre(`${J}.onglets`)}>
          {(['gestes', 'acces'] as const).map((o) => (
            <button key={o} type="button" aria-current={onglet === o ? 'page' : undefined} onClick={() => setOnglet(o)}>
              {titre(`${J}.onglet.${o}`)}{o === 'acces' && ouverts.length ? <span className="c-au-n c-jr-ouverts">{selon(ouverts.length, `${J}.ouverts`)}</span> : null}
            </button>
          ))}
        </nav>
        {onglet === 'acces' ? <AccesAuxDossiers /> : (
          <>
            <div className="c-jr-outils" role="group" aria-label={titre(`${J}.filtres`)}>
              <label className="c-recherche">
                <span className="c-cache">{titre(`${J}.chercher_label`)}</span>
                <Icone nom="chercher" />
                <input type="search" value={qTape} onChange={(e) => setQTape(e.target.value)} placeholder={titre(`${J}.chercher`)} />
              </label>
              <div className="c-pilules" role="group" aria-label={titre(`${J}.periode`)}>
                {PLAGES.map((p) => <button key={p} type="button" className="c-pilule" aria-pressed={f.plage === p} onClick={() => changer({ plage: p })}>{titre(`${J}.plage.${p}`)}</button>)}
              </div>
              {/* Sur un écran étroit, la colonne des choix n'a pas sa place : deux listes la remplacent. */}
              <div className="c-jr-etroit">
                {direction ? (
                  <label><span className="c-cache">{titre(`${J}.qui`)}</span>
                    <select className="c-select" value={f.qui} onChange={(e) => changer({ qui: e.target.value, systeme: false, sorte: f.sorte === 'systeme' ? '' : f.sorte })}>
                      <option value="">{titre(`${J}.toute_l_equipe`)}</option>
                      {/* L'équipe n'est pas encore lue : la liste ne dit pas « Toute l'équipe » pendant qu'on lit une seule personne. */}
                      {f.qui && !personnes.some((m) => m.utilisateur === f.qui) ? <option value={f.qui} data-donnee>{nomDe(f.qui) || '…'}</option> : null}
                      {personnes.map((m) => <option key={m.utilisateur} value={m.utilisateur} data-donnee>{m.nom}</option>)}
                    </select></label>
                ) : null}
                <label><span className="c-cache">{titre(`${J}.sorte`)}</span>
                  <select className="c-select" value={f.reserves ? 'reserves' : f.sorte} onChange={(e) => {
                    const v = e.target.value, s = SORTES.find((x) => x === v) ?? '';
                    changer({ sorte: s, reserves: v === 'reserves', systeme: s === 'systeme', geste: '', ...(s === 'systeme' ? { qui: '' } : {}) });
                  }}>
                    <option value="">{titre(`${J}.sortes_toutes`)}</option>
                    {sortes.map((s) => <option key={s} value={s}>{titre(`${J}.s.${s}`)}</option>)}
                    {direction ? (['reserves', 'systeme'] as const).map((s) => <option key={s} value={s}>{titre(`${J}.${s}`)}</option>) : null}
                  </select></label>
              </div>
            </div>
            {choisis.length ? (
              <div className="c-jr-choisis">
                {choisis.map((c) => <button key={c.cle} type="button" className="c-jr-choisi" data-choix={c.cle} onClick={c.oter} aria-label={typeof c.texte === 'string' ? titre(`${J}.oter`, { quoi: c.texte }) : undefined}>{c.texte}<Icone nom="croix" taille={13} /></button>)}
                {choisis.length > 1 && !entreprise ? <button type="button" className="c-lien-bouton" onClick={effacer}>{titre(`${J}.effacer`)}</button> : null}
              </div>
            ) : null}
            {panne ? <div className="c-au-bloc"><Alerte ton="danger"><span>{panne}</span><span><Bouton petit onClick={() => void lire(null)}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
            {lignes === null ? (panne ? null : <p className="c-vide">{titre('console.ecran.lecture')}</p>)
              : lignes.length === 0 ? (choisis.length || f.plage !== 'tout' ? <Vide icone="chercher"><span>{phrase(`${J}.rien_filtre`)}</span></Vide> : <Vide icone="journal">{phrase(`${J}.vide`)}</Vide>)
                : (
                  <table className="c-table-journal">
                    <thead className="c-cache"><tr>{['heure', 'qui', 'geste', 'sorte'].map((c) => <th key={c} scope="col">{titre(`${J}.colonne.${c}`)}</th>)}</tr></thead>
                    {jours.map((j, i) => {
                      // Le compte d'un jour ne se dit que s'il est entier : le dernier jour lu peut continuer dans la suite.
                      const entier = i < jours.length - 1 || suite === null;
                      return (
                        <tbody key={j.jour}>
                          <tr className="c-table-jour">
                            <th scope="rowgroup" colSpan={4}>
                              <b data-donnee>{jourEnMots(j.jour, moi.aujourdhui)}</b> {entier ? <span>{selon(j.lignes.length, `${J}.gestes`)}</span> : null}
                            </th>
                          </tr>
                          {j.lignes.map((l) => {
                            // (1.388.85) Une famille que l'écran ne sait pas dire ne fait pas tomber tout le journal : elle ne s'affiche pas.
                            const sorte = l.sorte && (SORTES as readonly string[]).includes(l.sorte) ? l.sorte : null;
                            return (
                              <tr key={l.id} className={l.systeme ? 'c-jr-systeme' : undefined}>
                                <td className="c-mono c-jr-heure">{heureDe(l.le)}</td>
                                <td className="c-jr-qui">
                                  {l.qui ? <span className="c-jr-qui-cellule" title={l.role ? titre(`console.ecran.role.${l.role}`) : undefined}><Avatar nom={l.qui.nom} nuit={l.role === 'direction'} /><b data-donnee>{l.qui.nom}</b></span>
                                    : <span className="c-attente">{titre(l.systeme ? `${J}.le_systeme` : `${J}.outil`)}</span>}
                                </td>
                                <td className="c-jr-geste">
                                  <span className="c-jr-quoi"><b>{nomDuGeste(l.geste)}</b><span className="c-jr-sur"><SurQuoi l={l} /></span></span>
                                  <span className="c-jr-detail">{l.systeme || !l.motif || POSES.includes(l.motif) ? null : <span className="c-jr-motif" data-donnee>{'« '}{l.motif}{' »'}</span>}<span className="c-jr-change"><CeQuiChange l={l} /></span></span>
                                </td>
                                <td className="c-jr-classe">
                                  {l.reserve ? <span className="c-jr-reserve" title={titre(`${J}.reserves`)}><Icone nom="cadenas" taille={13} /><span className="c-cache">{dire(`${J}.reserve`)}</span></span> : null}
                                  {sorte ? <span className={`c-jr-famille c-jr-sorte-${sorte}`}>{titre(`${J}.s.${sorte}`)}</span> : null}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      );
                    })}
                  </table>
                )}
            {suite ? <p className="c-jr-suite"><Bouton petit occupe={occupe} onClick={() => void lire(suite)}>{titre(`${J}.plus`)}</Bouton></p> : null}
          </>
        )}
        <p className="c-en-note c-jr-garde">{maj(dire(`${J}.garde`))} <b className="c-cl-verifier">{dire('console.ecran.clients.note_a_verifier')}</b> {dire(`${J}.garde_fin`)}</p>
      </section>
      {onglet === 'gestes' ? (
        <aside className="c-au-cote" aria-label={titre(`${J}.filtres`)}>
          {direction ? (
            <section className="c-au-carte" aria-labelledby="jr-qui">
              <div className="c-au-carte-tete"><h2 id="jr-qui">{titre(`${J}.qui`)}</h2></div>
              <div className="c-jr-choix c-jr-personnes" role="group" aria-labelledby="jr-qui">
                <button type="button" aria-pressed={f.qui === '' && !f.systeme} onClick={() => changer({ qui: '', systeme: false, sorte: f.sorte === 'systeme' ? '' : f.sorte })}><span>{titre(`${J}.toute_l_equipe`)}</span><b>{combien(deLaSorte)}</b></button>
                {personnes.map((m) => (
                  <button key={m.utilisateur} type="button" aria-pressed={f.qui === m.utilisateur} onClick={() => changer({ qui: m.utilisateur, systeme: false, sorte: f.sorte === 'systeme' ? '' : f.sorte })}>
                    <Avatar nom={m.nom} /><span data-donnee>{m.nom}</span><b>{combien((c) => c.qui === m.utilisateur && deLaSorte(c))}</b>
                  </button>
                ))}
                {duServeur ? <p><span>{titre(`${J}.outil`)}</span><b>{duServeur}</b></p> : null}
              </div>
            </section>
          ) : null}
          <section className="c-au-carte" aria-labelledby="jr-sorte">
            <div className="c-au-carte-tete"><h2 id="jr-sorte">{titre(`${J}.quelle_sorte`)}</h2></div>
            <div className="c-jr-choix" role="group" aria-labelledby="jr-sorte">
              <button type="button" aria-pressed={f.sorte === ''} onClick={() => changer({ sorte: '', systeme: false })}><span>{titre(`${J}.toutes`)}</span><b>{combien(deLaPersonne)}</b></button>
              {sortes.map((s) => <button key={s} type="button" aria-pressed={f.sorte === s} onClick={() => changer({ sorte: s, systeme: false })}><span>{titre(`${J}.s.${s}`)}</span><b>{combien((c) => c.sorte === s && deLaPersonne(c))}</b></button>)}
            </div>
          </section>
          {direction ? (
            <section className="c-au-carte" aria-labelledby="jr-seul">
              <div className="c-au-carte-tete"><h2 id="jr-seul">{titre(`${J}.seulement_titre`)}</h2></div>
              <div className="c-jr-choix" role="group" aria-labelledby="jr-seul">
                <button type="button" aria-pressed={f.reserves} onClick={reserves}><span>{titre(`${J}.reserves`)}</span><b>{combien((c) => c.reserve && deLaSorte(c) && deLaPersonne(c))}</b></button>
                <button type="button" aria-pressed={f.systeme} onClick={systeme}><span>{titre(`${J}.systeme`)}</span><b>{somme(duSysteme)}</b></button>
              </div>
            </section>
          ) : null}
          {ouvert ? <section className="c-au-carte" aria-labelledby="jr-ouvert"><div className="c-au-carte-tete"><h2 id="jr-ouvert">{titre(`${J}.dossier_ouvert`)}</h2></div>
            <p className="c-au-note">{phrase(`${J}.acces_ouvert`, { client: ouvert.entreprise, fin: `${jourMois(jourDe(ouvert.fin))}, ${heureDe(ouvert.fin)}` })}</p>
            <button type="button" className="c-lien-bouton" onClick={() => setOnglet('acces')}>{titre(`${J}.voir_acces`)}</button></section> : null}
        </aside>
      ) : null}
      {exporter ? <ExportDuJournal filtres={Object.fromEntries([...parametres(null).entries()].filter(([k]) => k !== 'limite'))} n={lignes?.length ?? 0} plus={suite !== null} fermer={() => setExporter(false)} /> : null}
    </div>
  );
}

// ── Les accès aux dossiers (le second onglet) ─────────────────────────────────────────────────────────────────────────
// Chaque accès demandé : son client, son état, qui l'a demandé et pourquoi, qui l'a accordé, jusqu'à quand, et chaque page
// lue (le client voit la même liste chez lui). Un accès ouvert se ferme d'ici (« Fermer maintenant »).
type AccesLu = Acces & { nom: string | null };
function AccesAuxDossiers() {
  const api = useApi();
  const [debut, setDebut] = useState(0);
  const [l, relire] = useLecture<{ aujourdhui: string; debut: number; total: number; parPage: number; lignes: AccesLu[] }>(`/console/journal/acces?debut=${debut}`, 'journal-acces');
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [fermer, setFermer] = useState<AccesLu | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const lu = l.etat === 'lu' ? l.donnees : null;
  const fermerMaintenant = (a: AccesLu) => {
    void (async () => {
      setOccupe(true); setRefus(null);
      try {
        const r = await api('POST', `/console/support/acces/${a.id}/clore`, {});
        if (!r) return;
        if (r.statut === 200) { toast(phrase(`${J}.a.ferme_fait`, { client: a.nom ?? '' })); setFermer(null); relire(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <section className="c-jr-acces" aria-label={titre(`${J}.onglet.acces`)}>
      <p className="c-en-note c-jr-acces-tete">{phrase(`${J}.a.titre`)} {phrase(`${J}.a.sous`)}</p>
      {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
      {l.etat === 'lecture' ? <p className="c-vide">{titre('console.ecran.lecture')}</p> : null}
      {lu && lu.lignes.length === 0 ? <Vide icone="cadenas"><span>{phrase(`${J}.a.vide`)}</span> <Lien href="#/support" petit>{titre(`${J}.a.ouvrir_support`)}</Lien></Vide> : null}
      {lu && lu.lignes.length ? (
        <ul className="c-jr-acces-liste">
          {lu.lignes.map((a) => (
            <li key={a.id} className={`c-jr-un-acces c-jr-acces-${a.etat}`}>
              <div className="c-jr-acces-haut">
                <span className="c-texte">
                  <a href={`#/clients/${a.entreprise}`}><b data-donnee>{a.nom ?? '—'}</b></a>
                  <span className="c-sous">{dire(`${J}.a.demande_par`, { le: `${jourMois(jourDe(a.demandeLe))}, ${heureDe(a.demandeLe)}`, qui: a.demandeur ?? '—' })}</span>
                </span>
                <Puce ton={a.etat === 'actif' ? 'actif' : a.etat === 'demande' ? 'semaine' : a.etat === 'refuse' ? 'a_regarder' : 'hors'}>{dire(`${J}.a.etat.${a.etat}`)}</Puce>
              </div>
              <p className="c-jr-motif" data-donnee>{'« '}{a.motif}{' »'}</p>
              <p className="c-sous">
                {maj(dire(`${J}.a.${a.modifier ? 'pour_modifier' : 'pour_lire'}`))}{' · '}
                {a.accordeLe ? dire(`${J}.a.accorde`, { qui: a.accordePar ?? '—', heures: a.heures ?? 0 }) : a.refuseLe ? dire(`${J}.a.refuse`, { qui: a.refusePar ?? '—' }) : dire(`${J}.a.pas_accorde`)}
                {a.accordeLe && a.modifier && !a.modifierAccorde ? `, ${dire(`${J}.a.que_lire`)}` : ''}
                {a.fin ? ` · ${dire(a.etat === 'actif' ? `${J}.a.jusqua` : `${J}.a.fini_le`, { quand: `${jourMois(jourDe(a.closLe ?? a.retireLe ?? a.fin))}, ${heureDe(a.closLe ?? a.retireLe ?? a.fin)}` })}` : ''}
              </p>
              <div className="c-jr-acces-pied">
                {a.lectures.length ? (
                  <button type="button" className="c-lien-bouton" aria-expanded={ouvert === a.id} onClick={() => setOuvert(ouvert === a.id ? null : a.id)}>
                    {maj(selon(a.lectures.length, `${J}.a.pages`))}
                  </button>
                ) : <span className="c-attente">{dire(`${J}.a.aucune_page`)}</span>}
                {a.modifierAccorde ? <span className="c-sous">{maj(selon(nChangements(a), 'console.ecran.support.acces.changements'))}</span> : null}
                {a.etat === 'actif' || a.etat === 'demande' ? <Bouton petit onClick={() => setFermer(a)}>{titre(`${J}.a.fermer`)}</Bouton> : null}
              </div>
              {ouvert === a.id ? (
                <ol className="c-jr-lectures">
                  {a.lectures.map((x, i) => <li key={`${x.le}${i}`}><span className="c-mono">{`${jourMois(jourDe(x.le))}, ${heureDe(x.le)}`}</span> <span data-donnee>{x.page}</span></li>)}
                </ol>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {lu && lu.total > lu.parPage ? (
        <nav className="c-liste-pied" aria-label={titre(`${J}.a.pages_liste`)}>
          <span>{dire(`${J}.a.de_a`, { debut: lu.debut + 1, fin: lu.debut + lu.lignes.length, total: lu.total })}</span>
          <span className="c-liste-pied-boutons">
            <Bouton petit desactive={lu.debut === 0} onClick={() => setDebut(Math.max(0, debut - lu.parPage))}>{titre('console.ecran.clients.precedente')}</Bouton>
            <Bouton petit desactive={lu.debut + lu.parPage >= lu.total} onClick={() => setDebut(debut + lu.parPage)}>{titre('console.ecran.clients.suivante')}</Bouton>
          </span>
        </nav>
      ) : null}
      {fermer ? (
        <Dialogue titre={titre(`${J}.a.fermer_titre`)} sous={fermer.nom ?? ''} sousDonnee fermer={() => setFermer(null)} occupe={occupe}
          pied={<>
            <Bouton ferme onClick={() => setFermer(null)} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
            <Bouton ton="principal" occupe={occupe} onClick={() => fermerMaintenant(fermer)}>{titre(`${J}.a.fermer_bouton`)}</Bouton>
          </>}>
          <p>{phrase(`${J}.a.fermer_texte`)}</p>
          {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
        </Dialogue>
      ) : null}
    </section>
  );
}

// ── Exporter la sélection du journal ──────────────────────────────────────────────────────────────────────────────────
// La direction seule, avec son motif (le journal le garde à son tour, avec le nombre de lignes, jamais les lignes) ; le
// fichier est la sélection telle qu'elle est filtrée, toutes ses pages (cinq mille lignes au plus).
const COLONNES_J: [string, (l: LigneExportee) => string][] = [
  ['jour', (l) => jourCourt(jourDe(l.le))], ['heure', (l) => heureDe(l.le)], ['qui', (l) => l.qui ?? dire(`${J}.le_systeme`)],
  ['role', (l) => (l.role ? dire(`console.ecran.role.${l.role}`) : '')], ['geste', (l) => maj(dire(`${J}.g.${l.geste.replaceAll('-', '_')}`))],
  ['sorte', (l) => maj(dire(`${J}.s.${l.sorte}`))], ['sur', (l) => l.entreprise ?? l.membre ?? ''], ['motif', (l) => l.motif],
  ['reserve', (l) => (l.reserve ? dire(`${J}.ex.oui`) : '')],
];
type LigneExportee = { le: string; geste: string; sorte: string; qui: string | null; role: string | null; entreprise: string | null; membre: string | null; motif: string; reserve: boolean };
const telechargerJournal = (lignes: LigneExportee[], jour: string) => telechargerCsv(`${dire(`${J}.ex.fichier`)}-${jour}`, [COLONNES_J.map(([c]) => maj(dire(`${J}.ex.col.${c}`))), ...lignes.map((l) => COLONNES_J.map(([, x]) => x(l)))]);
function ExportDuJournal({ filtres, n, plus, fermer }: { filtres: Record<string, string>; n: number; plus: boolean; fermer: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((x) => x + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/journal/export', { motif: motif.trim(), filtres });
        if (!r) return;
        if (r.statut === 201) {
          const c = r.corps as { aujourdhui: string; lignes: LigneExportee[]; coupe: boolean };
          telechargerJournal(c.lignes, c.aujourdhui);
          toast(phrase(c.coupe ? `${J}.ex.fait_coupe` : `${J}.ex.fait`, { n: c.lignes.length }));
          fermer();
          return;
        }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${J}.ex.titre`)} sous={plus ? dire(`${J}.les_plus_recents`, { n }) : maj(selon(n, `${J}.gestes`))} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" icone="telecharger" occupe={occupe} onClick={envoyer}>{titre(`${J}.ex.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((x) => <li key={x}>{phrase(`${J}.ex.${x}`)}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${J}.ex.motif_aide`)} valeur={motif} changer={setMotif} premier faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}
