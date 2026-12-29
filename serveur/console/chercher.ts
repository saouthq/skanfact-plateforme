// Trouver n'importe quoi (1.390.474 ; docs/console.md ; le dessin du 25/12/2026), pur : ce que la recherche du haut rend pour un mot, un téléphone,
// un numéro. Les clients viennent de la liste que l'écran Clients partage, par SA fonction (chercherOrg) ; les personnes, les demandes et nos factures,
// de la base (0321), qui ne rend à chacun que ce que son rôle lit déjà. Chaque résultat mène à un client : `resumes` dit de celui-là l'essentiel, avec
// les chiffres de la liste et de ses demandes, jamais recomptés ici.
import { versTexte } from '../../moteur/argent.ts';
import type { Faits } from '../abonnement/etat.ts';
import type { Entreprise } from './decider.ts';
import type { IdentiteEntreprise } from './identites.ts';
import { etatPaiement, lireNosFactures, type EtatPaiement } from './nosfactures.ts';
import { chercherOrg, plier, type Organisation, type Sorte } from './organisations.ts';

// Un seul signe ne cherche rien ; six résultats par sorte : la liste des clients montre la suite.
export const CHERCHER = { minimum: 2, parSorte: 6 } as const;

export type Chez = { id: string; nom: string; cabinet: boolean };
export type PersonneTrouvee = { nom: string; email: string; par: 'telephone' | 'nom'; telephone: string | null; proprietaire: boolean; entreprise: Chez };
// Une personne inscrite qui n'a pas d'entreprise (0329) : elle appelle parce qu'elle n'arrive pas à commencer.
export type CompteTrouve = { id: string; nom: string; email: string; telephone: string | null; inscritLe: string };
export type DemandeTrouvee = { id: string; numero: number; sujet: string; close: boolean; urgente: boolean; entreprise: Chez };
export type FactureTrouvee = { numero: string; type: 'facture' | 'avoir'; date: string; montant: string; reste: string; devise: string; etat: EtatPaiement; ecran: string; entreprise: Chez };
export type ClientTrouve = { id: string; sorte: Sorte; nom: string; numero: string | null; ville: string | null; qui: string | null; societes: number };
// Combien de demandes ouvertes a chacun, et combien d'urgentes (le calcul partagé de la liste).
export type Ouvertes = Map<string, { demandes: number; urgentes: number }>;
export type Resume = {
  sorte: 'entreprise' | 'cabinet'; id: string; nom: string; numero: string | null; ville: string | null; qui: { nom: string; email: string } | null; telephone: string | null;
  etat: Entreprise['etat'] | null; offre: Faits['offre']; periodicite: Faits['periodicite']; reste: { montant: string; devise: string } | null;
  vu: string | null; demandes: number; urgentes: number; dossiers: number | null; dernierAppel: IdentiteEntreprise['dernierAppel'];
};
export type Trouvailles = { clients: ClientTrouve[]; total: number; personnes: PersonneTrouvee[]; comptes: CompteTrouve[]; demandes: DemandeTrouvee[]; factures: FactureTrouvee[]; resumes: Record<string, Resume> };

const objet = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {});
const texte = (x: unknown) => (typeof x === 'string' && x.trim() !== '' ? x : null);
const liste = (x: unknown) => (Array.isArray(x) ? x.map(objet) : []);
const chez = (x: unknown): Chez | null => { const e = objet(x), id = texte(e.id), nom = texte(e.nom); return id && nom ? { id, nom, cabinet: e.cabinet === true } : null; };

// Ce que la base a trouvé, lu prudemment : une ligne illisible ne compte pas.
export function lireTrouvailles(brut: unknown): Pick<Trouvailles, 'personnes' | 'comptes' | 'demandes'> & { pieces: unknown[] } {
  const b = objet(brut);
  return {
    personnes: liste(b.personnes).flatMap((p) => {
      const nom = texte(p.nom), email = texte(p.email), e = chez(p.entreprise);
      return nom && email && e ? [{ nom, email, par: p.par === 'telephone' ? 'telephone' as const : 'nom' as const, telephone: texte(p.telephone), proprietaire: p.proprietaire === true, entreprise: e }] : [];
    }),
    comptes: liste(b.comptes).flatMap((c) => {
      const id = texte(c.id), nom = texte(c.nom), email = texte(c.email), inscritLe = texte(c.inscritLe);
      return id && nom && email && inscritLe ? [{ id, nom, email, telephone: texte(c.telephone), inscritLe }] : [];
    }),
    demandes: liste(b.demandes).flatMap((d) => {
      const id = texte(d.id), sujet = texte(d.sujet), e = chez(d.entreprise);
      return id && sujet && e && typeof d.numero === 'number' ? [{ id, numero: d.numero, sujet, close: d.close === true, urgente: d.urgente === true, entreprise: e }] : [];
    }),
    pieces: Array.isArray(b.pieces) ? b.pieces : [],
  };
}

export type PourChercher = {
  toutes: readonly Organisation[]; identites: ReadonlyMap<string, IdentiteEntreprise>; ouvertes: Readonly<Ouvertes>; jour: string;
};
// Ce qu'on tape est d'abord un nom : ceux qui commencent par lui, puis ceux dont un mot commence par lui, puis ceux qui le contiennent ; les autres (un
// matricule, une ville, une propriétaire) après. À égalité, l'ordre de la liste : le plus urgent d'abord.
export function rangDuNom(nom: string, q: string): number {
  const n = plier(nom), c = plier(q).trim();
  return n.startsWith(c) ? 0 : ` ${n.replace(/[^\p{L}\p{N}]+/gu, ' ')}`.includes(` ${c}`) ? 1 : n.includes(c) ? 2 : 3;
}
export function trouver(q: string, brut: unknown, { toutes, identites, ouvertes, jour }: PourChercher): Trouvailles {
  const { personnes, comptes, demandes, pieces } = lireTrouvailles(brut);
  const trouves = q.trim().length < CHERCHER.minimum ? []
    : chercherOrg(toutes, q, identites).map((o, i) => ({ o, i, r: rangDuNom(o.nom, q) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.o);
  const clients = trouves.slice(0, CHERCHER.parSorte).map((o): ClientTrouve => ({
    id: o.id, sorte: o.sorte, nom: o.nom, numero: o.numero, ville: o.ville,
    qui: o.cabinet ? o.cabinet.associes[0]?.nom ?? null : o.societes[0]?.proprietaire?.nom ?? null, societes: o.societes.length,
  }));
  const factures = lireNosFactures({ pieces }).pieces.map((p): FactureTrouvee => {
    const e = etatPaiement(p, jour);
    return { numero: p.numero, type: p.type, date: p.date, montant: versTexte(p.net, p.decimales), reste: versTexte(e.reste, p.decimales), devise: p.devise, etat: e.etat, ecran: p.ecran,
      entreprise: { id: p.entreprise.id, nom: p.entreprise.nom, cabinet: p.entreprise.cabinet === true } };
  });
  // Une propriétaire dont le client est déjà dans la liste n'y est pas une seconde fois ; son téléphone, si : c'est ce qu'on cherchait.
  const deja = new Set(clients.map((c) => c.id));
  const gens = personnes.filter((p) => p.par === 'telephone' || !(p.proprietaire && deja.has(p.entreprise.id)));
  const cites = new Set([...clients.map((c) => c.id), ...gens.map((p) => p.entreprise.id), ...demandes.map((d) => d.entreprise.id), ...factures.map((f) => f.entreprise.id)]);
  const resumes: Record<string, Resume> = {};
  for (const o of toutes) {
    if (o.cabinet) { if (cites.has(o.id)) resumes[o.id] = resumeCabinet(o, ouvertes); continue; }
    for (const e of o.societes) if (cites.has(e.id)) resumes[e.id] = resumeClient(e, identites.get(e.id) ?? null, ouvertes);
  }
  return { clients, total: trouves.length, personnes: gens, comptes, demandes, factures, resumes };
}

const deLui = (ouvertes: Readonly<Ouvertes>, id: string) => ouvertes.get(id) ?? { demandes: 0, urgentes: 0 };
function resumeClient(e: Entreprise, i: IdentiteEntreprise | null, ouvertes: Readonly<Ouvertes>): Resume {
  const a = e.enPlus?.attend;
  return {
    sorte: 'entreprise', id: e.id, nom: e.raisonSociale, numero: i?.numero ?? null, ville: i?.ville ?? null, qui: e.proprietaire, telephone: i?.telephone ?? null,
    etat: e.etat, offre: e.faits.offre, periodicite: e.faits.periodicite, reste: a?.reste && a.devise ? { montant: a.reste, devise: a.devise } : null,
    vu: e.derniereActivite, ...deLui(ouvertes, e.id), dossiers: null, dernierAppel: i?.dernierAppel ?? null,
  };
}
function resumeCabinet(o: Organisation, ouvertes: Readonly<Ouvertes>): Resume {
  const c = o.cabinet;
  return {
    sorte: 'cabinet', id: o.id, nom: o.nom, numero: o.numero, ville: o.ville, qui: c?.associes[0] ?? null, telephone: null, etat: null, offre: null, periodicite: null, reste: null,
    vu: c?.derniereActivite ?? null, ...deLui(ouvertes, o.id), dossiers: c ? c.comptes.tenu : null, dernierAppel: null,
  };
}
