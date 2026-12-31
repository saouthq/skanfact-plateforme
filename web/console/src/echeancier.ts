// Les mots d'« Abonnements » (serveur/console/echeances.ts ; docs/console.md § 1.390.519), pur : sous quel titre une échéance se range, ce que SkanFact a déjà écrit
// à ce client et la prochaine fois, où en est sa facture, et ce que le serveur fait seul avant et après une échéance. Rien ne se calcule ici : les jours, les montants
// et les relances viennent du serveur. tests/console/echeancier-en-mots.test.ts les lit sans navigateur.
import { offreEtPeriode, type Categorie, type Etat, type Faits } from './abonnement.ts';
import { montant } from './argent.ts';
import { sansUnite, type Relance } from './encaisser.ts';
import { dire, maj, phrase, selon, titre } from './langue.ts';
import { dansCourt, echeanceDeLaLigne, offreDeLaLigne, type EcheanceDite, type Ligne, type TenuPar } from './liste.ts';
import { jourCourt, jourDe, jourEtMoisCourt, jourProche, joursEntre, moisEnMots, plusJours, quand, quandCourt } from './temps.ts';

const K = 'console.ecran.abonnements';
export type Vue = 'avenir' | Categorie;
// Les jours des relances se règlent (Réglages) : « 15, 7, 1 » n'en est que la valeur de départ.
export type Rang = Relance['rang'];
export type Evenement = { le: string; motif: string | null; jours: number | null; qui: { nom: string; role: string } | null };
export type Groupe = { cle: string; n: number; essais: number; renouveler: { n: number; montantHt: string } };
export type LigneAbo = {
  entreprise: { id: string; nom: string }; tenuePar: string | null; etat: Etat; faits: Faits; date: string | null; pieces: number; montantHt: string | null; relances: Relance[];
  // La remise de sa prochaine période (0106), déjà déduite du montant ; l'offre que la prochaine facture portera (0113).
  remise: { nature: 'groupe' | 'cabinet'; taux: number } | null; facture: { offre: 'essentiel' | 'complet'; periodicite: 'annuel' | 'mensuel' } | null;
  prolongation: Evenement | null; offert: Evenement | null; suspension: Evenement | null;
  // L'offre qu'il vient de choisir dans l'application, tant que sa facture n'est pas née.
  choisie: { offre: 'essentiel' | 'complet'; periodicite: 'annuel' | 'mensuel' } | null;
  // Le titre sous lequel elle se range ; où en est la facture de la période qui suit (la direction) ; s'il s'en va ; et le client tel que sa liste le dit.
  groupe: string; sa: 'a_preparer' | 'preparee' | 'emise' | null; part: boolean; client: Ligne | null; chez: TenuPar | null;
};
export type Regles = { relances: number[]; grace: number | null; avenir: number };

// ── Le titre d'un groupe, et ce qu'il contient ───────────────────────────────────────────────────────────────────────────────────
// Un jour qui vient, court : « samedi », « le 8 janv. », « le 30 juil. 2027 ».
const bientot = (jour: string, aujourdhui: string) => { const n = joursEntre(aujourdhui, jour); return n < 7 ? jourProche(jour, aujourdhui) : dire('console.ecran.temps.le', { jour: n > 180 ? `${jourEtMoisCourt(jour)} ${jour.slice(0, 4)}` : jourEtMoisCourt(jour) }); };
const dimancheDe = (jour: string) => plusJours(jour, (7 - new Date(`${jour}T00:00:00Z`).getUTCDay()) % 7);
export function titreDuGroupe(cle: string, aujourdhui: string): string {
  if (!/^\d{4}-\d{2}$/.test(cle)) return titre(`${K}.g.${cle}`);
  // Le mois où finit la semaine prochaine est déjà entamé par les deux premiers titres : « plus tard en janvier ».
  if (cle === plusJours(dimancheDe(aujourdhui), 7).slice(0, 7)) return titre(`${K}.g.plus_tard`, { mois: moisEnMots(cle, false) });
  return titre(`${K}.g.mois`, { mois: moisEnMots(cle, cle.slice(0, 4) !== aujourdhui.slice(0, 4)) });
}
// « Un essai finit, 2 renouvellements, 78,000 DT hors taxes » : ce que le groupe pèse, quand ce n'est pas déjà dit par la liste qu'on regarde.
export function sousLeGroupe(g: Groupe, vue: Vue): string {
  const essais = vue !== 'essai' && g.essais ? selon(g.essais, `${K}.g.essais`) : null;
  const renouveler = g.renouveler.n ? selon(g.renouveler.n, 'console.ecran.en.a.renouveler', { montant: montant(g.renouveler.montantHt) }) : null;
  return maj([essais, renouveler].filter((x) => x !== null).join(', '));
}

// ── Une ligne ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Le jour qui la range : la fin de l'essai ou de la période payée, la lecture seule qui vient, ou celui depuis lequel elle dure. Le nom de la colonne le dit : dessous,
// il ne reste que le délai.
export function quandTombe(l: LigneAbo, aujourdhui: string): EcheanceDite {
  const e: EcheanceDite = l.client ? echeanceDeLaLigne(l.client, aujourdhui) : { jour: null, iso: null, sous: null, proche: false };
  if (l.etat.etat === 'en_retard') return e.iso ? { ...e, sous: dansCourt(e.iso, aujourdhui) } : e;
  if (l.etat.etat !== 'lecture_seule' || !l.date) return e;
  return { jour: Math.abs(joursEntre(aujourdhui, l.date)) > 330 ? jourCourt(l.date) : jourEtMoisCourt(l.date), iso: l.date, sous: dansCourt(l.date, aujourdhui), proche: false };
}

// Ce qu'il a, et ce qui se remarque : un essai dit ce qu'il en a fait, un abonné son offre. `alerte` : ce qui presse, en orange.
export function ceQuIlA(l: LigneAbo): { dit: string; plus: string | null; alerte: string | null } {
  const e = l.etat, o = l.client ? offreDeLaLigne(l.client) : null, choisi = l.choisie ? dire(`${K}.q.choisi`, { offre: offreEtPeriode(l.choisie.offre, l.choisie.periodicite) }) : null;
  if (e.etat === 'essai') {
    const rien = l.client?.vues.includes('a_appeler') === true, prolonge = l.prolongation?.jours ? dire(`${K}.q.prolonge`, { n: l.prolongation.jours }) : null;
    return { dit: selon(l.pieces, 'console.ecran.en.a.essai'), plus: [prolonge, choisi].filter((x) => x !== null).join(', ') || null, alerte: rien ? dire('console.ecran.clients.n.rien_fait') : null };
  }
  if (e.etat === 'actif') {
    // Une résiliation se dit déjà dans les deux colonnes d'à côté.
    const signe = l.client?.risque?.signes.find((s) => s !== 'resiliation');
    return { dit: offreEtPeriode(e.offre, e.periodicite), plus: null, alerte: signe ? dire(`console.ecran.clients.ri.${signe}`) : null };
  }
  // Un essai fini sans facture : la colonne d'à côté dit s'il a choisi une offre. Ici, le jour où il a fini.
  const fini = e.etat === 'en_retard' && e.apresEssai ? e.echeance : e.etat === 'lecture_seule' && e.raison === 'essai_termine' ? l.faits.essaiJusquAu : null;
  if (fini && !l.client?.enPlus.attend) return { dit: dire('console.ecran.clients.l.essai_fini', { le: jourEtMoisCourt(fini) }), plus: choisi, alerte: null };
  return { dit: o?.dit ?? '', plus: o && !o.remise ? o.sous : null, alerte: null };
}

// Ce que SkanFact lui a écrit, et la prochaine fois. `rang` : le message parti, qui se lit d'ici.
export type EcritDit = { ton: 'bon' | 'attend' | 'calme'; dit: string; sous: string | null; rang: Rang | null };
export function ceQuOnLuiEcrit(l: LigneAbo, aujourdhui: string): EcritDit {
  const A = 'console.ecran.en.a', M = `${K}.m`;
  const partie = l.relances.filter((r) => r.partieLe !== null).sort((a, b) => (a.partieLe ?? '').localeCompare(b.partieLe ?? '')).at(-1);
  const prochaine = l.relances.find((r) => r.etat === 'a_partir' || r.etat === 'prevue');
  const quandElle = (r: Relance) => (r.etat === 'a_partir' ? dire(`${M}.heure`) : bientot(r.prevueLe, aujourdhui));
  if (partie?.partieLe) {
    return { ton: 'bon', dit: maj(dire(`${A}.relance_partie`, { quand: quandCourt(partie.partieLe, aujourdhui) })), rang: partie.rang,
      sous: l.part ? dire(`${M}.part`) : prochaine ? dire(`${M}.encore`, { quand: quandElle(prochaine) }) : partie.rang === 'lecture_seule' ? null : dire(`${M}.derniere`) };
  }
  if (l.part) return { ton: 'calme', dit: maj(dire(`${A}.sans_relance`)), sous: dire(`${M}.part`), rang: null };
  if (prochaine) {
    return { ton: 'calme', dit: titre(`${M}.rien`), sous: prochaine.etat === 'a_partir' ? dire(`${A}.relance_part`) : dire(`${A}.relance_prevue`, { quand: bientot(prochaine.prevueLe, aujourdhui) }), rang: null };
  }
  // Fermé sans qu'un message le lui ait dit : il l'apprendra en ouvrant SkanFact, ou de nous.
  const manquee = l.relances.find((r) => r.etat === 'manquee');
  if (manquee) return { ton: 'attend', dit: maj(manquee.rang === 'lecture_seule' ? dire(`${M}.pas_prevenu`) : dire(`${A}.relance_manquee`)), sous: dire(`${M}.pas_parti`), rang: null };
  const e = l.etat, pourquoi = e.etat === 'actif' && e.resilie ? 'resilie' : e.etat === 'lecture_seule' && (e.raison === 'resilie' || e.raison === 'suspendu') ? e.raison : null;
  return { ton: 'calme', dit: maj(dire(`${A}.sans_relance`)), sous: pourquoi ? dire(`${M}.${pourquoi}`) : null, rang: null };
}

// Sa prochaine facture : ce qu'elle coûtera hors taxes, et où elle en est. Sans montant, la raison ; jamais un zéro. Un essai qui court n'a pas encore choisi : c'est
// normal, et ça ne se dit que la dernière semaine.
const DERNIERE_SEMAINE = 7;
export type FactureDite = { ht: string | null; sous: string | null; ton: 'attend' | 'remise' | null };
export function saFacture(l: LigneAbo, aujourdhui: string): FactureDite {
  const F = `${K}.f`, e = l.etat, attend = l.client?.enPlus.attend ?? null, reste = attend?.reste ?? null, ht = l.montantHt ? sansUnite(l.montantHt) : null;
  // Préparée et pas émise : le support, qui ne lit pas nos factures, l'apprend comme dans la liste des clients.
  const sa = l.sa ?? (attend?.etat === 'a_emettre' ? 'preparee' : null);
  if (l.part) return { ht: null, sous: dire(`${F}.part`), ton: null };
  if (reste) return { ht, sous: dire('console.ecran.clients.n.a_payer', { montant: montant(reste) }), ton: 'attend' };
  if (sa) return { ht, sous: dire(`${F}.${sa}`), ton: 'attend' };
  if (!ht) {
    if (e.etat === 'essai' && !l.choisie && joursEntre(aujourdhui, e.jusquAu) > DERNIERE_SEMAINE) return { ht: null, sous: null, ton: null };
    const raison = l.choisie ? 'sans_prix' : e.etat === 'essai' || (e.etat === 'en_retard' && e.apresEssai) || (e.etat === 'lecture_seule' && e.raison === 'essai_termine') ? 'aucune_offre'
      : (e.etat === 'actif' && e.resilie) || (e.etat === 'lecture_seule' && e.raison === 'resilie') ? 'resilie' : e.etat === 'lecture_seule' && e.raison === 'suspendu' ? 'suspendu' : 'sans_prix';
    return { ht: null, sous: dire(`${F}.${raison}`), ton: null };
  }
  if (l.facture && l.faits.offre && (l.facture.offre !== l.faits.offre || l.facture.periodicite !== l.faits.periodicite)) return { ht, sous: dire(`${F}.en`, { offre: offreEtPeriode(l.facture.offre, l.facture.periodicite) }), ton: null };
  return l.remise ? { ht, sous: dire(`console.ecran.lc.remise.${l.remise.nature}`, { taux: l.remise.taux }), ton: 'remise' } : { ht, sous: null, ton: null };
}

// Sans échéance : pourquoi. Le motif écrit par l'équipe est une donnée ; qui l'a posé, et quand.
export function pourquoiSansEcheance(l: LigneAbo): { dit: string; motif: string | null; par: string | null } {
  const e = l.etat, v = l.offert;
  if (e.etat !== 'hors') return { dit: '', motif: null, par: null };
  if (e.raison === 'offert') {
    return { dit: maj(dire(`${K}.q.offert`)), motif: v?.motif ?? null, par: v ? dire(v.qui ? `${K}.q.par` : `${K}.q.par_outil`, { qui: v.qui?.nom ?? '', le: jourCourt(jourDe(v.le)) }) : null };
  }
  return { dit: e.raison === 'tenu_par_cabinet' ? (l.tenuePar ? maj(dire(`${K}.q.tenu`, { cabinet: l.tenuePar })) : maj(dire('console.ecran.abo.hors.tenu_par_cabinet'))) : phrase(`${K}.q.${e.raison}`), motif: null, par: null };
}

// ── Ce que SkanFact fait tout seul ───────────────────────────────────────────────────────────────────────────────────────────────
// Les pas d'une échéance, dans l'ordre : chaque message, le jour même, la grâce, la fermeture. Les jours sont ceux des Réglages ; une grâce qui n'est pas réglée ne
// ferme personne.
export type PasSeul = { cle: string; quand: string; quoi: string; rang: Rang | null; forme: 'message' | 'echeance' | 'lecture' };
export function lesPasSeuls(r: Regles): PasSeul[] {
  const S = `${K}.s`, jours = [...r.relances].sort((a, b) => b - a);
  const message = (i: number) => dire(jours.length === 1 ? `${S}.un_message` : i === 0 ? `${S}.premier` : i === jours.length - 1 ? `${S}.dernier` : `${S}.encore`);
  const pas: PasSeul[] = jours.map((n, i) => ({ cle: `j${n}`, quand: maj(selon(n, `${S}.avant`)), quoi: message(i), rang: `j${n}`, forme: 'message' }));
  pas.push({ cle: 'echeance', quand: titre(`${S}.echeance`), quoi: r.grace === null ? dire(`${S}.grace_inconnue`) : selon(r.grace, `${S}.grace`), rang: null, forme: 'echeance' });
  if (r.grace !== null) pas.push({ cle: 'lecture_seule', quand: maj(selon(r.grace + 1, `${S}.apres`)), quoi: dire(`${S}.lecture`), rang: 'lecture_seule', forme: 'lecture' });
  return pas;
}

// ── Le résumé, sous les onglets ──────────────────────────────────────────────────────────────────────────────────────────────────
const enListe = (mots: readonly string[]) => (mots.length > 1 ? `${mots.slice(0, -1).join(', ')} ${dire('console.ecran.et')} ${mots.at(-1)}` : mots[0] ?? '');
export type Comptes = {
  avenir: { n: number; essais: number }; essai: { n: number; semaine: number }; actif: { n: number; essentiel: number; complet: number; resilies: number };
  en_retard: { n: number; du: string | null; au: string | null; attend: number }; lecture_seule: { n: number; semaine: number }; hors: { n: number };
};
export function resumeDe(v: Vue, c: Comptes, renouveler: Groupe['renouveler'], r: Regles): string {
  const R = `${K}.r`, somme = renouveler.n ? selon(renouveler.n, `${R}.renouveler`, { montant: montant(renouveler.montantHt) }) : null;
  switch (v) {
    case 'avenir': {
      const mots = [c.avenir.essais ? selon(c.avenir.essais, `${R}.essais`) : null, somme].filter((x): x is string => x !== null);
      return phrase(mots.length ? `${R}.avenir` : `${R}.avenir_rien`, { jours: r.avenir, quoi: enListe(mots) });
    }
    case 'essai': return r.grace ? phrase(`${R}.essai${r.grace === 1 ? '_1' : ''}`, { n: r.grace }) : phrase(`${R}.essai_sans_grace`);
    case 'actif': return [phrase(`${R}.actif`, { essentiel: c.actif.essentiel, complet: c.actif.complet }), c.actif.resilies ? maj(`${selon(c.actif.resilies, `${R}.arretent`)}.`) : ''].filter(Boolean).join(' ');
    case 'en_retard': return !c.en_retard.du || !c.en_retard.au ? phrase(`${R}.grace`)
      : c.en_retard.du === c.en_retard.au ? phrase(`${R}.grace_jour`, { le: jourEtMoisCourt(c.en_retard.du) }) : phrase(`${R}.grace_entre`, { du: jourEtMoisCourt(c.en_retard.du), au: jourEtMoisCourt(c.en_retard.au) });
    default: return phrase(`${R}.${v}`);
  }
}

// ── La fenêtre du message ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const rangLong = (r: Rang) => (r === 'j1' || r === 'lecture_seule' ? dire(`${K}.rang_long.${r}`) : dire(`${K}.rang_long.jours`, { n: Number(r.slice(1)) }));
// Quand il est parti, ou quand il partira ; sans client, le jour que la règle lui donne.
export function envoiEnMots(m: { rang: Rang; partieLe: string | null; prevueLe: string | null }, aujourdhui: string): string {
  const L = `${K}.lire`;
  if (m.partieLe) return phrase(`${L}.parti`, { quand: quand(m.partieLe, aujourdhui) });
  if (m.prevueLe) return phrase(m.prevueLe <= aujourdhui ? `${L}.part` : `${L}.partira`, { quand: jourProche(m.prevueLe, aujourdhui) });
  return m.rang === 'lecture_seule' ? phrase(`${L}.regle_lecture`) : maj(`${selon(Number(m.rang.slice(1)), `${L}.regle`)}.`);
}
