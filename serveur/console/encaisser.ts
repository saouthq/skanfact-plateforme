// « À encaisser » et « À rendre » (1.390.477 ; le dessin du 25/12/2026 ; docs/console.md), pur. Qui nous doit, où ça en est et ce qu'on fait ensuite ; ce
// qu'on doit rendre ; les mois côte à côte. Rien ne se recompte ici : le dû vient de paiements.ts (`ouvertes`), les relances de echeances.ts (`relancesDuClient`),
// l'état d'un abonnement de serveur/abonnement/etat.ts. Ces pages les mettent les uns à côté des autres.
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import { echeanceDe, etatAbonnement, plusJours, plusMois, type Etat, type Faits, type Offre } from '../abonnement/etat.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import type { LigneRangee, Qui } from './accueil.ts';
import type { AbonnementDuCabinet } from './cabinets.ts';
import { aRapprocher, enCours, type Contestation } from './contestations.ts';
import type { Entreprise } from './decider.ts';
import { relancesDuClient, vue, type Extras, type LigneEcheance, type Prix, type Relance } from './echeances.ts';
import type { RoleConsole } from './gestes.ts';
import { lireDernierAppel, type DernierAppel } from './identites.ts';
import { ecranDeLaPiece, encaisse, type Doit, type Editeur, type Paiements, type Trop } from './paiements.ts';
import type { Sortie } from './sortie.ts';

// Ce que la page montre d'une liste, avant le lien vers sa page entière.
export const AGENDA_MONTRE = 8, RELANCES_MONTREES = 5;
const jourDe = (instant: string) => aujourdhuiATunis(new Date(instant));
const texte = (x: unknown) => (typeof x === 'string' && x.trim() !== '' ? x : null);
const objet = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {});
const objets = (x: unknown) => (Array.isArray(x) ? x : []).map(objet);
const entier = (x: unknown) => (typeof x === 'string' && /^-?\d+$/.test(x) ? BigInt(x) : null);

// ── À qui parler, et la dernière fois qu'on l'a fait (0324, plateforme.console_derniers_contacts) ─────────────────────────────────────────
export type Contact = { le: string; sorte: 'appel' | 'message'; resultat: DernierAppel['resultat'] | null; qui: string | null };
export type AQui = { contact: Contact | null; personne: string | null; telephone: string | null };
export function lireContacts(brut: unknown): Map<string, AQui> {
  return new Map(Object.entries(objet(brut)).map(([id, v]) => {
    const o = objet(v), c = objet(o.contact), le = texte(c.le), appel = c.sorte === 'appel' ? lireDernierAppel(c) : null;
    const contact: Contact | null = appel ? { ...appel, sorte: 'appel' } : c.sorte === 'message' && le ? { le, sorte: 'message', resultat: null, qui: texte(c.qui) } : null;
    return [id, { contact, personne: texte(o.personne), telephone: texte(o.telephone) }];
  }));
}

// ── Le chemin d'une facture due ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Quatre pas, dans l'ordre où ils arrivent : la relance que le serveur envoie, l'échéance, notre mot (un appel, un message), la lecture seule.
//   fait     c'est derrière nous ; a_faire  c'est à nous, maintenant ; a_venir  son jour n'est pas là ; sans  ce pas n'existe pas pour cette facture.
export type Pas = 'relance' | 'echeance' | 'contact' | 'lecture';
export type EtatDuPas = 'fait' | 'a_faire' | 'a_venir' | 'sans';
export type Etape = { pas: Pas; etat: EtatDuPas; le: string | null };
export type Fermeture = { le: string; passee: boolean };

// Le jour où un abonnement se ferme si rien ne vient. Celui qui court encore : la règle du lendemain de son échéance, la même que pour les autres. Rien : il ne
// se ferme pas (offert, tenu par un cabinet), ou sa date recule tant que sa facture n'est pas partie.
export function fermetureDe(etat: Etat, faits: Faits, jour: string): Fermeture | null {
  const lire = (s: Etat): Fermeture | null => (s.etat === 'en_retard' ? (s.attend ? null : { le: s.lectureSeuleLe, passee: false })
    : s.etat === 'lecture_seule' ? { le: s.depuis, passee: s.depuis <= jour } : null);
  if (etat.etat !== 'actif' && etat.etat !== 'essai') return lire(etat);
  const fin = echeanceDe(faits);
  return fin ? lire(etatAbonnement(faits, plusJours(fin, 1))) : null;
}
export const fermetureDuCabinet = (a: AbonnementDuCabinet): Fermeture | null =>
  (a.etat === 'lecture_seule' && a.depuis ? { le: a.depuis, passee: true } : a.etat === 'a_payer' && a.lectureSeuleLe ? { le: a.lectureSeuleLe, passee: false } : null);

// `joignable` : on peut noter un appel et écrire (une entreprise ; pas encore un cabinet). Un mot d'avant l'échéance ne compte pas : il parlait d'autre chose, ou
// n'a pas suffi ; un appel sans réponse est à refaire.
export function cheminDe(o: { echeance: string; relances: readonly Relance[]; contact: Contact | null; joignable: boolean; fermeture: Fermeture | null }, jour: string): { etapes: Etape[]; ici: number } {
  const sans = (pas: Pas): Etape => ({ pas, etat: 'sans', le: null });
  const avant = o.relances.filter((r) => r.rang !== 'lecture_seule');
  const partie = avant.flatMap((r) => (r.partieLe ? [jourDe(r.partieLe)] : [])).sort().at(-1);
  const prochaine = avant.find((r) => r.etat === 'a_partir' || r.etat === 'prevue');
  const passee = o.echeance < jour;
  const mot = o.contact && jourDe(o.contact.le) >= o.echeance ? o.contact : null;
  const etapes: Etape[] = [
    partie ? { pas: 'relance', etat: 'fait', le: partie } : prochaine ? { pas: 'relance', etat: 'a_venir', le: prochaine.etat === 'a_partir' ? jour : prochaine.prevueLe } : sans('relance'),
    { pas: 'echeance', etat: passee ? 'fait' : 'a_venir', le: o.echeance },
    !o.joignable ? sans('contact') : mot && mot.resultat !== 'sans_reponse' ? { pas: 'contact', etat: 'fait', le: jourDe(mot.le) }
      : { pas: 'contact', etat: passee ? 'a_faire' : 'a_venir', le: mot ? jourDe(mot.le) : null },
    o.fermeture ? { pas: 'lecture', etat: o.fermeture.passee ? 'fait' : 'a_venir', le: o.fermeture.le } : sans('lecture'),
  ];
  return { etapes, ici: etapes.findIndex((e) => e.etat === 'a_faire' || e.etat === 'a_venir') };
}

// ── Qui nous doit ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// `suivi` : sa ligne d'« Aujourd'hui », quand elle en a une : la confier d'ici ou de là-bas, c'est le même geste. `part` : sa sortie est ouverte, on règle son
// départ avant de lui réclamer quoi que ce soit.
export type Suivi = { repere: string; a: Qui | null; roles: readonly RoleConsole[]; au: string | null };
// `defaite` : payée ce jour-là, puis son règlement a été retiré : elle doit de nouveau, et l'abonnement a couru sur elle.
export type LigneDue = Doit & { etapes: Etape[]; ici: number; aQui: AQui | null; part: boolean; suivi: Suivi | null; defaite: string | null };
export function dues(doivent: readonly Doit[], o: { entreprises: readonly Entreprise[]; cabinets: ReadonlyMap<string, AbonnementDuCabinet>; extras: Extras;
  contacts: ReadonlyMap<string, AQui>; partants: ReadonlySet<string>; accueil: readonly LigneRangee[]; defaites: Paiements['defaites'] }, jour: string): LigneDue[] {
  const parId = new Map(o.entreprises.map((e) => [e.id, e])), payees = new Map(o.defaites.flatMap((d) => (d.cause === 'reglement' ? [[d.piece, d.payeeLe] as const] : [])));
  const suivis = new Map<string, Suivi>();
  for (const l of o.accueil) {
    if ((l.sorte === 'en_retard' || l.sorte === 'lecture_seule') && !suivis.has(l.entreprise.id)) suivis.set(l.entreprise.id, { repere: l.repere, a: l.a, roles: l.roles, au: l.report?.au ?? null });
  }
  return doivent.map((d) => {
    const e = parId.get(d.entreprise.id), c = d.entreprise.cabinet ? o.cabinets.get(d.entreprise.id) : undefined, aQui = o.contacts.get(d.entreprise.id) ?? null;
    // Une facture d'une période déjà payée d'avance (un module ajouté) : ni les relances ni la lecture seule de son abonnement ne parlent d'elle.
    const saPeriode = !!e && !(e.etat.etat === 'actif' && d.debut <= e.etat.jusquAu);
    const chemin = cheminDe({ echeance: d.echeance ?? d.debut, contact: aQui?.contact ?? null, joignable: !!e,
      relances: e && saPeriode ? relancesDuClient(e, o.extras, jour, o.partants.has(e.id)) : [],
      fermeture: e && saPeriode ? fermetureDe(e.etat, e.faits, jour) : c ? fermetureDuCabinet(c) : null }, jour);
    return { ...d, ...chemin, aQui: e ? aQui : null, part: o.partants.has(d.entreprise.id), suivi: suivis.get(d.entreprise.id) ?? null, defaite: payees.has(d.piece) ? jourDe(payees.get(d.piece) ?? '') : null };
  });
}

// ── Ce qu'on doit rendre ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//   a_decider  une contestation en cours, un départ dont le remboursement n'est pas réglé, une facture payée en trop ;
//   a_noter    un remboursement dit fait, que SkanFact n'a pas encore noté sur une facture ;
//   rendu      réglé, pour mémoire.
export type EtatRendre = 'a_decider' | 'a_noter' | 'rendu';
export type ARendre = {
  cle: string; etat: EtatRendre; sorte: 'contestation' | 'depart' | 'trop'; entreprise: { id: string; nom: string; cabinet?: boolean }; numero: string | null;
  montant: string | null; devise: string; le: string | null; dit: string | null; reference: string | null; ecran: string | null;
  // Payée en trop : ses avoirs l'annulent-ils tout entière ? Une contestation porte de quoi la régulariser d'ici.
  annulee: boolean; issue: 'avoir' | 'remboursement' | null; contestation: Contestation | null; fin: string | null;
};
export function aRendre(p: Pick<Paiements, 'editeur' | 'defaites'>, trop: readonly Trop[], contestations: readonly Contestation[], sorties: readonly Sortie[]): ARendre[] {
  const rien = { numero: null, montant: null, devise: 'TND', le: null, dit: null, reference: null, ecran: null, annulee: false, issue: null, contestation: null, fin: null };
  const ecranDe = (piece: string) => (p.editeur ? ecranDeLaPiece(p.editeur.entreprise, piece) : null);
  const aNoter = aRapprocher(contestations), dites = new Set(aNoter.map((c) => c.piece)), payees = new Map(p.defaites.map((d) => [d.piece, d.payeeLe]));
  const lignes: ARendre[] = [
    ...enCours(contestations).map((c): ARendre => ({ ...rien, cle: `c${c.id}`, etat: 'a_decider', sorte: 'contestation', entreprise: c.entreprise, numero: c.numero, le: jourDe(c.ouverteLe), dit: c.dit,
      ecran: ecranDe(c.piece), contestation: c })),
    ...sorties.flatMap((s): ARendre[] => {
      if (!s.entreprise) return [];
      const r = s.remboursement, base = { ...rien, cle: `s${s.id}`, sorte: 'depart' as const, entreprise: s.entreprise, fin: s.contrat.fin };
      if (!r) return [{ ...base, etat: 'a_decider', le: jourDe(s.ouverteLe), dit: s.dit }];
      return r.sorte === 'aucun' ? [] : [{ ...base, etat: r.rapproche === false ? 'a_noter' : 'rendu', montant: r.montant, le: r.renduLe ?? jourDe(r.le), reference: r.reference, issue: 'remboursement' }];
    }),
    // Un remboursement déjà dit sur cette facture : la ligne qui le fait noter suffit.
    ...trop.filter((t) => !dites.has(t.piece)).map((t): ARendre => { const payee = payees.get(t.piece);
      return { ...rien, cle: `t${t.piece}`, etat: 'a_decider', sorte: 'trop', entreprise: t.entreprise, numero: t.numero, montant: t.trop, devise: t.devise, le: payee ? jourDe(payee) : null, ecran: t.ecran, annulee: t.annulee }; }),
    ...contestations.flatMap((c): ARendre[] => (c.close && (c.close.issue === 'avoir' || c.close.issue === 'remboursement')
      ? [{ ...rien, cle: `c${c.id}`, etat: aNoter.includes(c) ? 'a_noter' : 'rendu', sorte: 'contestation', entreprise: c.entreprise, numero: c.numero, montant: c.close.rapprochement?.montant ?? null,
        le: c.close.rapprochement?.le ?? jourDe(c.close.le), dit: c.dit, reference: c.close.reference, ecran: ecranDe(c.piece), issue: c.close.issue }] : [])),
  ];
  // Ce qui attend, le plus ancien d'abord ; ce qui est rendu, le plus récent.
  const rang = { a_decider: 0, a_noter: 1, rendu: 2 };
  return lignes.sort((a, b) => rang[a.etat] - rang[b.etat] || (a.etat === 'rendu' ? (b.le ?? '').localeCompare(a.le ?? '') : (a.le ?? '9').localeCompare(b.le ?? '9')) || a.cle.localeCompare(b.cle));
}
// Le chiffre : ce qu'on sait déjà devoir rendre, dans la devise de SkanFact, et combien attendent qu'on décide sans qu'un montant soit dit.
export function enToutARendre(lignes: readonly ARendre[], { devise, decimales }: Pick<Editeur, 'devise' | 'decimales'>) {
  const attend = lignes.filter((l) => l.etat !== 'rendu');
  const somme = attend.reduce((s, l) => s + (l.montant && l.devise === devise ? depuisTexte(l.montant, decimales) : 0n), 0n);
  const clients = new Map(attend.map((l) => [l.entreprise.id, l.entreprise.nom]));
  return { montant: somme > 0n ? versTexte(somme, decimales) : null, aDecider: attend.filter((l) => l.etat === 'a_decider' && !l.montant).length, n: attend.length, clients: clients.size, seul: clients.size === 1 ? [...clients.values()][0] ?? null : null };
}

// ── Les mois côte à côte (0324, plateforme.console_encaisses_des_mois) ───────────────────────────────────────────────────────────────────
// Chaque mois par la fonction de la page du mois (`encaisse`) ; un mois sans coût noté n'en a pas, jamais zéro. Les mois d'avant le premier mouvement ne se
// montrent pas : une rangée de vides ne dit rien.
export const MOIS_COTE_A_COTE = 6;
export type MoisLu = { mois: string; encaisse: string; couts: string | null };
export function argentDesMois(brut: unknown, editeur: Editeur, mois: readonly string[]): MoisLu[] {
  const b = objet(brut), du = (v: Record<string, unknown>) => (texte(v.date) ?? '').slice(0, 7);
  const recus = objets(b.recus).flatMap((r) => { const m = entier(r.montant), devise = texte(r.devise); return m !== null && devise ? [{ mois: du(r), montant: m, devise, decimales: Number(r.decimales ?? 3), moyen: 'autre' as const }] : []; });
  const hors = objets(b.horsPlateforme).flatMap((h) => { const m = entier(h.montant); return m !== null ? [{ mois: du(h), montant: m, moyen: 'virement' as const }] : []; });
  const couts = objets(b.couts).flatMap((c) => { const m = entier(c.montant), mois = texte(c.mois); return m !== null && mois ? [{ mois, montant: m }] : []; });
  return mois.map((m): MoisLu => {
    const e = encaisse(recus.filter((r) => r.mois === m), editeur, hors.filter((h) => h.mois === m)), siens = couts.filter((c) => c.mois === m);
    return { mois: m, encaisse: versTexte(e.total, e.decimales), couts: siens.length ? versTexte(siens.reduce((s, c) => s + c.montant, 0n), 3) : null };
  });
}
export function lesMois(brut: unknown, editeur: Editeur, aujourdhui: string): MoisLu[] {
  const lus = argentDesMois(brut, editeur, Array.from({ length: MOIS_COTE_A_COTE }, (_, i) => plusMois(`${aujourdhui.slice(0, 7)}-01`, i - MOIS_COTE_A_COTE + 1).slice(0, 7)));
  const premier = lus.findIndex((m) => m.couts !== null || /[1-9]/.test(m.encaisse));
  return lus.slice(premier < 0 ? MOIS_COTE_A_COTE - 1 : premier);
}
export const premierDesMois = (aujourdhui: string) => plusMois(`${aujourdhui.slice(0, 7)}-01`, 1 - MOIS_COTE_A_COTE);

// ── Les échéances qui viennent, et leur facture ──────────────────────────────────────────────────────────────────────────────────────────
// La même liste que « Abonnements », dans son ordre. Où en est la facture de la période qui suit : à préparer (« Aujourd'hui » le demande aussi), préparée et à
// émettre, ou émise et due.
export type FactureQuiVient = 'a_preparer' | 'preparee' | 'emise';
// La période qui suit commence après la fin de celle qui court ; en grâce ou en lecture seule, après la dernière échéance, pas après le jour de la fermeture.
// Une facture préparée porte son montant : c'est le seul qu'on ait pour un essai qui a choisi son offre (il ne se renouvelle pas encore).
export function facturesQuiViennent(p: Pick<Paiements, 'aEmettre' | 'ouvertes'>, accueil: readonly LigneRangee[]) {
  const aPreparer = new Set(accueil.flatMap((l) => (l.sorte === 'a_facturer' || l.sorte === 'offre_choisie' ? [l.entreprise.id] : [])));
  return <L extends LigneEcheance>(l: L): L & { sa: FactureQuiVient | null } => {
    const fin = l.etat.etat === 'essai' || l.etat.etat === 'actif' ? l.date : echeanceDe(l.faits);
    const suit = (f: { entreprise: { id: string }; debut: string }) => f.entreprise.id === l.entreprise.id && fin !== null && f.debut > fin;
    const emise = p.ouvertes.some(suit), preparee = emise ? undefined : p.aEmettre.find(suit);
    return { ...l, montantHt: l.montantHt ?? preparee?.montantHt ?? null, sa: emise ? 'emise' : preparee ? 'preparee' : aPreparer.has(l.entreprise.id) ? 'a_preparer' : null };
  };
}
export type LigneAgenda = Pick<LigneEcheance, 'entreprise' | 'etat' | 'date' | 'pieces' | 'montantHt' | 'facture' | 'relances' | 'part'> & { sa: FactureQuiVient | null };
export function agenda(lignes: LigneEcheance[], p: Pick<Paiements, 'aEmettre' | 'ouvertes'>, accueil: readonly LigneRangee[], jour: string): LigneAgenda[] {
  return vue(lignes.map(facturesQuiViennent(p, accueil)), 'avenir', jour).map((l) => ({ entreprise: l.entreprise, etat: l.etat, date: l.date, pieces: l.pieces, montantHt: l.montantHt, facture: l.facture,
    relances: l.relances, sa: l.sa, part: l.part }));
}

// ── Qui prend quoi ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function lesOffres(lignes: readonly LigneEcheance[], prix: Prix, cabinets: ReadonlyMap<string, AbonnementDuCabinet>) {
  const actifs = lignes.filter((l) => l.etat.etat === 'actif');
  const ht = (o: Offre, p: 'annuel' | 'mensuel') => { const v = prix.get(`${o}/${p}`); return v === undefined ? null : versTexte(v, 3); };
  return {
    offres: (['essentiel', 'complet'] as const).map((offre) => ({ offre, n: actifs.filter((l) => l.etat.etat === 'actif' && l.etat.offre === offre).length, anHt: ht(offre, 'annuel'), moisHt: ht(offre, 'mensuel') })),
    remises: (['cabinet', 'groupe'] as const).flatMap((nature) => { const l = actifs.filter((x) => x.remise?.nature === nature); return l.length ? [{ nature, n: l.length, taux: [...new Set(l.map((x) => x.remise?.taux ?? 0))] }] : []; }),
    cabinets: [...cabinets.values()].filter((c) => c.etat === 'actif' || c.etat === 'a_payer').length,
  };
}
