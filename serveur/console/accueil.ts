// L'accueil du matin (1.390.473 ; le dessin du 25/12/2026 ; docs/console.md) : ce qui attend, rangé en trois groupes, et ce
// que l'équipe en a dit (à qui c'est confié, à quand c'est reporté). La liste elle-même reste celle de decider.ts ; ici, on
// la range, pur (tests/console/accueil.test.ts).
import { createHash } from 'node:crypto';
import { plusJours } from '../abonnement/etat.ts';
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import { arrivee, enArrivee } from './arrivee.ts';
import { aReprendre, inscriteCetteSemaine, type Entreprise, type Ligne } from './decider.ts';
import { RELANCES_RECENTES_HEURES } from './echeances.ts';
import type { RoleConsole } from './gestes.ts';
import { couts, encaisse, ouvertes, type Paiements } from './paiements.ts';
import type { Renouvellements } from './renouvellements.ts';
import { laSauvegarde, lireSauvegardes } from './sauvegardes.ts';
import type { LigneDemande } from './support.ts';

// ── Le groupe et la gravité d'une ligne ──────────────────────────────────────────────────────────────────────────────
//   maintenant  quelqu'un ne peut pas travailler, ou attend trop ;
//   aujourdhui  l'échéance tombe dans les jours qui viennent, ou un geste de notre part est dû ;
//   semaine     rien ne presse.
// La gravité dit si une ligne reportée doit revenir avant son jour : 0 (ne se reporte pas), 1 maintenant, 2 aujourd'hui,
// 3 cette semaine.
export const GROUPES = ['maintenant', 'aujourdhui', 'semaine'] as const;
export type Groupe = (typeof GROUPES)[number];
export function groupeDe(l: Ligne, jour: string): Groupe {
  switch (l.sorte) {
    case 'veille_silencieuse': case 'envois_en_panne': case 'support': return 'maintenant';
    case 'service': return l.grave ? 'maintenant' : 'semaine';
    case 'secret': return l.jours < 0 ? 'maintenant' : l.jours <= 7 ? 'aujourdhui' : 'semaine';
    case 'effacement': return l.etat === 'a_decider' && l.jours < 0 ? 'maintenant' : l.jours <= 3 ? 'aujourdhui' : 'semaine';
    case 'en_retard': return l.jours <= 4 ? 'aujourdhui' : 'semaine';
    case 'lecture_seule': return l.depuis >= plusJours(jour, -1) ? 'aujourdhui' : 'semaine';
    case 'essai_sans_usage': return l.jours <= 2 ? 'aujourdhui' : 'semaine';
    case 'a_facturer': return l.jours <= 5 ? 'aujourdhui' : 'semaine';
    case 'a_emettre': return l.debut <= jour ? 'aujourdhui' : 'semaine';
    case 'designer_editeur': return l.bloquees ? 'aujourdhui' : 'semaine';
    case 'urgence': case 'facture_defaite': case 'offre_choisie': case 'facture_cabinet': case 'rappel': case 'a_reprendre': return 'aujourdhui';
    default: return 'semaine';
  }
}
export type Gravite = 0 | 1 | 2 | 3;
export function graviteDe(l: Ligne, jour: string): Gravite {
  if ((l.sorte === 'service' && l.grave) || (l.sorte === 'support' && l.urgente) || l.sorte === 'veille_silencieuse' || l.sorte === 'envois_en_panne') return 0;
  return (GROUPES.indexOf(groupeDe(l, jour)) + 1) as Gravite;
}
// Jusqu'où une ligne se reporte : ce qui attend maintenant, à demain au plus ; le reste, trente jours.
export const reportMax = (gravite: Gravite, jour: string): string | null => (gravite === 0 ? null : plusJours(jour, gravite === 1 ? 1 : 30));

// ── Qui la voit ──────────────────────────────────────────────────────────────────────────────────────────────────────
// Les rôles qui lisent cette ligne sur leur accueil (decider.ts, aDecider) : elle ne se confie qu'à l'un d'eux.
export function rolesDe(l: Ligne): readonly RoleConsole[] {
  switch (l.sorte) {
    case 'service': case 'secret': case 'veille_silencieuse': case 'pause': case 'envois_en_panne': return ['direction', 'technique'];
    case 'support': case 'a_reprendre': case 'en_retard': case 'lecture_seule': case 'essai_sans_usage': case 'rappel': return ['direction', 'support'];
    default: return ['direction'];
  }
}

// ── Le repère d'une ligne ────────────────────────────────────────────────────────────────────────────────────────────
// Ce qui la reconnaît d'une lecture à l'autre : sa sorte, ce dont elle parle, et son échéance quand elle en a une (la
// suivante est une autre ligne : ce qu'on a dit de celle d'avant ne la suit pas). Jamais un nom : un nom s'y met en empreinte.
const marque = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const sain = (s: string) => (/^[A-Za-z0-9_.-]{1,80}$/.test(s) ? s : marque(s));
const pieceDe = (ecran: string) => sain(ecran.split('#/doc/')[1] ?? ecran);
export function repereDe(l: Ligne): string {
  switch (l.sorte) {
    case 'service': return `service:${sain(l.cle)}`;
    case 'secret': return `secret:${marque(l.nom)}:${l.echeance}`;
    case 'urgence': case 'effacement': return `${l.sorte}:${l.id}`;
    case 'support': case 'a_reprendre': return `${l.sorte}:${l.demande.id}`;
    case 'rappel': return `rappel:${l.entreprise.id}:${l.id}`;
    case 'en_retard': return `en_retard:${l.entreprise.id}:${l.echeance}`;
    case 'lecture_seule': return `lecture_seule:${l.entreprise.id}:${l.depuis}`;
    case 'essai_sans_usage': case 'a_facturer': return `${l.sorte}:${l.entreprise.id}:${l.jusquAu}`;
    case 'sortie': return `sortie:${l.entreprise.id}:${l.fin}`;
    case 'offre_choisie': return `offre_choisie:${l.entreprise.id}:${l.le.slice(0, 10)}`;
    case 'facture_cabinet': return `facture_cabinet:${l.cabinet.id}:${l.debut}`;
    case 'facture_defaite': case 'a_emettre': case 'trop_percu': return `${l.sorte}:${l.entreprise.id}:${pieceDe(l.ecran)}`;
    case 'contestation': return `contestation:${l.entreprise.id}:${marque(l.numero ?? l.ouverteLe)}`;
    case 'remboursement_a_noter': return `remboursement_a_noter:${l.entreprise.id}:${marque(`${l.numero ?? ''}${l.le ?? ''}${l.montant}`)}`;
    case 'pause': return `pause:${l.partenaire}`;
    default: return l.sorte;
  }
}

// ── Ce que l'équipe en a dit ─────────────────────────────────────────────────────────────────────────────────────────
export type Qui = { id: string; nom: string };
export type Membre = Qui & { role: string; vu: string | null };
export type Tache = { repere: string; au: string | null; gravite: number | null; par: string | null; a: Qui | null };
export function lireTaches(brut: unknown): { taches: Tache[]; equipe: Membre[] } {
  const b = (brut ?? {}) as { taches?: unknown; equipe?: unknown };
  const texte = (x: unknown) => (typeof x === 'string' ? x : null);
  const objets = (x: unknown) => (Array.isArray(x) ? x : []).filter((y): y is Record<string, unknown> => typeof y === 'object' && y !== null);
  return {
    taches: objets(b.taches).flatMap((t) => {
      const a = (t.a ?? null) as { id?: unknown; nom?: unknown } | null;
      return typeof t.repere === 'string' ? [{ repere: t.repere, au: texte(t.au), gravite: typeof t.gravite === 'number' ? t.gravite : null, par: texte(t.par),
        a: a && typeof a.id === 'string' && typeof a.nom === 'string' ? { id: a.id, nom: a.nom } : null }] : [];
    }),
    equipe: objets(b.equipe).flatMap((m) => (typeof m.id === 'string' && typeof m.nom === 'string' && typeof m.role === 'string' ? [{ id: m.id, nom: m.nom, role: m.role, vu: texte(m.vu) }] : [])),
  };
}

// Ce que la ligne dit en plus, lu où la liste des clients le lit : ses pièces (qui s'en sert vraiment), ce qu'il reste à
// payer d'une facture émise, le prix hors taxes de la prochaine. Rien n'est recompté ici.
export type EnPlusDeLaLigne = { pieces?: number; reste?: { montant: string; devise: string }; ht?: string };
export function enPlusDe(l: Ligne, parId: ReadonlyMap<string, Entreprise>, renouvellements: Renouvellements): EnPlusDeLaLigne {
  if (!('entreprise' in l)) return {};
  const e = parId.get(l.entreprise.id);
  if (!e) return {};
  if (l.sorte === 'en_retard' || l.sorte === 'lecture_seule') {
    const a = e.enPlus?.attend;
    return { pieces: e.pieces, ...(a?.reste && a.devise ? { reste: { montant: a.reste, devise: a.devise } } : {}) };
  }
  if (l.sorte === 'a_facturer' || l.sorte === 'offre_choisie') {
    const r = renouvellements.get(e.id);
    return r && r.offre === l.offre && r.periodicite === l.periodicite ? { ht: versTexte(r.periodeHt, 3) } : {};
  }
  return {};
}

export type LigneRangee = Ligne & {
  repere: string; groupe: Groupe; gravite: Gravite; reportMax: string | null; roles: readonly RoleConsole[]; enPlus: EnPlusDeLaLigne;
  // À qui : la personne qui suit la demande (support), sinon celle à qui la ligne est confiée.
  a: Qui | null;
  report: { au: string; par: string | null } | null;
};
// Les lignes du jour, dans leurs groupes ; et celles qu'on a reportées, à part. Reportée, une ligne revient à son jour, ou
// avant s'il s'est aggravé (elle est passée dans un groupe plus pressé) ; ce qui ne se reporte pas ne s'y trouve jamais. Une demande de support garde son
// report sur elle-même (0323) : reportée d'ici ou du Support, elle y est de la même façon, jusqu'à son jour ou jusqu'au prochain mot du client.
export function ranger(lignes: readonly Ligne[], taches: readonly Tache[], demandes: readonly LigneDemande[], jour: string,
  enPlus: (l: Ligne) => EnPlusDeLaLigne = () => ({})): { lignes: LigneRangee[]; reportees: LigneRangee[] } {
  const dites = new Map(taches.map((t) => [t.repere, t]));
  const suivies = new Map(demandes.map((d) => [d.id, d.suivieParId && d.suiviePar ? { id: d.suivieParId, nom: d.suiviePar } : null]));
  const rangees = lignes.map((l): LigneRangee => {
    const repere = repereDe(l), gravite = graviteDe(l, jour), t = dites.get(repere);
    const reportee = t?.au && t.au > jour && gravite > 0 && gravite >= (t.gravite ?? 0) ? { au: t.au, par: t.par } : null;
    return { ...l, repere, groupe: groupeDe(l, jour), gravite, reportMax: reportMax(gravite, jour), roles: rolesDe(l), enPlus: enPlus(l), report: reportee, a: l.sorte === 'support' || l.sorte === 'a_reprendre' ? suivies.get(l.demande.id) ?? null : t?.a ?? null };
  });
  const demandesReportees = demandes.flatMap((d): LigneRangee[] => {
    if (d.close || !d.report || d.report.au <= jour) return [];
    const l = aReprendre(d), gravite = graviteDe(l, jour);
    return [{ ...l, repere: repereDe(l), groupe: groupeDe(l, jour), gravite, reportMax: reportMax(gravite, jour), roles: rolesDe(l), enPlus: {}, report: { au: d.report.au, par: d.report.par }, a: suivies.get(d.id) ?? null }];
  });
  const ordre = (l: LigneRangee) => GROUPES.indexOf(l.groupe);
  const ici = rangees.filter((l) => !l.report).map((l, i) => ({ l, i })).sort((x, y) => ordre(x.l) - ordre(y.l) || x.i - y.i).map((x) => x.l);
  return { lignes: ici, reportees: [...rangees.filter((l) => l.report), ...demandesReportees].sort((x, y) => (x.report?.au ?? '').localeCompare(y.report?.au ?? '')) };
}

// ── À côté : les arrivées de la semaine, et qui fait quoi ────────────────────────────────────────────────────────────
export const ARRIVEES_MONTREES = 3;
export function arriveesDeLaSemaine(liste: readonly Entreprise[], jour: string) {
  const nouvelles = liste.filter((e) => inscriteCetteSemaine(e, jour) && enArrivee(e, jour)).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
  return { n: nouvelles.length, lignes: nouvelles.slice(0, ARRIVEES_MONTREES).map((e) => {
    const a = arrivee(e, jour);
    return { entreprise: { id: e.id, nom: e.raisonSociale }, franchies: a.franchies, sur: a.marches.length, bloquee: a.bloquee !== null };
  }) };
}
// Chacun : ce qui lui est confié dans la liste du jour (une demande de support se compte avec celles qu'il suit, une fois),
// et les demandes qu'il suit ; sinon sa dernière visite.
export function quiFaitQuoi(equipe: readonly Membre[], lignes: readonly LigneRangee[], demandes: readonly LigneDemande[]) {
  return equipe.map((m) => ({ id: m.id, nom: m.nom, role: m.role, vu: m.vu, confiees: lignes.filter((l) => l.sorte !== 'support' && l.sorte !== 'a_reprendre' && l.a?.id === m.id).length, suivies: demandes.filter((d) => d.suivieParId === m.id).length }));
}

// ── À côté : le mois, et ce qui s'est fait seul ──────────────────────────────────────────────────────────────────────
// Le mois en cours, par les fonctions de l'écran Paiements (C3) : l'encaissé, les coûts notés, ce qui reste (sans coût
// noté, il ne se dit pas), et ce que des clients doivent encore, dans la devise de l'entreprise SkanFact.
export type LeMois = { mois: string; encaisse: string; devise: string; reglements: number; couts: { total: string; n: number }; reste: string | null; du: { montant: string; clients: number } };
export function leMois(p: Paiements, liste: Entreprise[], jour: string): LeMois | null {
  if (!p.editeur) return null;
  const { devise, decimales } = p.editeur;
  const e = encaisse(p.recus, p.editeur, p.horsPlateforme), c = couts(p.couts, e, { courant: true });
  const doivent = ouvertes(p.ouvertes, liste, jour).doivent.filter((d) => d.devise === devise);
  return { mois: jour.slice(0, 7), encaisse: versTexte(e.total, e.decimales), devise, reglements: e.reglements, couts: { total: c.total, n: c.n }, reste: c.reste,
    du: { montant: versTexte(doivent.reduce((s, d) => s + depuisTexte(d.reste, decimales), 0n), decimales), clients: new Set(doivent.map((d) => d.entreprise.id)).size } };
}
// Depuis hier, sans qu'un membre y touche : la sauvegarde de la nuit (faite ET relue ; ratée, elle est une alerte, pas une
// ligne d'ici) et les abonnements payés en ligne. Les relances ont leur liste (relancesRecentes).
export function sauvegardeDeLaNuit(brut: unknown, instant: Date): string | null {
  const s = laSauvegarde(lireSauvegardes(brut), instant);
  return s.etat === 'bon' && s.nuit ? s.le : null;
}
export function payesEnLigne(p: Paiements, instant: Date): { n: number; le: string } | null {
  const recus = p.recus.filter((r) => r.moyen === 'konnect' && r.montant > 0n && Date.parse(r.noteLe) >= instant.getTime() - RELANCES_RECENTES_HEURES * 3_600_000);
  const le = recus.map((r) => r.noteLe).sort().at(-1);
  return le ? { n: recus.length, le } : null;
}
