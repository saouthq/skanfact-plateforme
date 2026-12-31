// Ce que la fiche d'un client tire de ce qu'elle a déjà lu, sans rien redemander : son argent, ce qu'on lui a offert, ses mois, et qui peut entrer chez
// elle (ecrans/FicheCote.tsx les dessine). Pur (tests/console/histoire-en-mots.test.ts).
import { jourDe, joursEntre } from './temps.ts';

// Un client est une entreprise ou un cabinet (1.390.496) : sa porte au serveur, et l'adresse de sa fiche. Sans `cabinet`, c'est une entreprise.
export type Client = { id: string; cabinet?: boolean | undefined };
export const porteDe = (q: Client) => `/console/${q.cabinet ? 'cabinets' : 'entreprises'}/${encodeURIComponent(q.id)}`;
export const ficheDe = (q: Client, onglet?: string) => `#/${q.cabinet ? 'cabinets' : 'clients'}/${q.id}${onglet ? `?onglet=${onglet}` : ''}`;

// Un montant reste un texte exact (« 47.410 ») ; il ne s'additionne qu'en millimes entiers.
const millimes = (t: string | null | undefined): bigint => {
  const m = /^(-?)(\d+)(?:\.(\d{1,3}))?$/.exec(t ?? '');
  return m ? BigInt(`${m[1]}${m[2]}${(m[3] ?? '').padEnd(3, '0')}`) : 0n;
};
const enTexte = (n: bigint) => { const a = n < 0n ? -n : n; return `${n < 0n ? '-' : ''}${a / 1000n}.${String(a % 1000n).padStart(3, '0')}`; };

export type Facture = { etat: string; numero: string | null; reste: string | null; montantHt: string };
export type Argent = { du: string; dues: string[]; enRetard: boolean; brouillon: string | null; paye: string | null };
// Ce qu'elle doit aujourd'hui (le même reste que « Ses factures »), la facture qui attend d'être émise, et ce qu'elle a versé en tout : par nos
// factures (`paye`, la base l'additionne), et hors d'elles (`recus`, en millimes : les paiements que l'équipe a notés).
export function sonArgent(factures: readonly Facture[], paye: string | null, recus: readonly string[]): Argent {
  const dues = factures.filter((f) => f.etat === 'a_payer' || f.etat === 'partielle' || f.etat === 'en_retard');
  const verse = millimes(paye) + recus.reduce((s, r) => s + (/^\d+$/.test(r) ? BigInt(r) : 0n), 0n);
  return {
    du: enTexte(dues.reduce((s, f) => s + millimes(f.reste), 0n)), dues: dues.map((f) => f.numero ?? ''), enRetard: dues.some((f) => f.etat === 'en_retard'),
    brouillon: factures.find((f) => f.etat === 'a_emettre')?.montantHt ?? null, paye: verse > 0n ? enTexte(verse) : null,
  };
}

// Ce qu'on lui a déjà offert, par sorte : on le sait avant d'offrir encore.
const OFFERTS = ['mois_offert', 'essai_prolonge', 'delai_accorde'] as const;
export type Offert = (typeof OFFERTS)[number];
export const dejaOffert = (evenements: readonly { nature: string }[]): { quoi: Offert; n: number }[] =>
  OFFERTS.map((quoi) => ({ quoi, n: evenements.filter((e) => e.nature === quoi).length })).filter((x) => x.n > 0);

// Ses derniers mois, du plus ancien au mois en cours : jamais un mois d'avant son inscription (« aucune en septembre » d'une entreprise née en octobre).
export function sesMois(emises: readonly { mois: string; n: number }[], creeLe: string, aujourdhui: string, combien = 6): { mois: string; n: number }[] {
  const a = Number(aujourdhui.slice(0, 4)) * 12 + Number(aujourdhui.slice(5, 7)) - 1;
  return Array.from({ length: combien }, (_, i) => a - (combien - 1 - i)).map((k) => `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`)
    .filter((m) => m >= creeLe.slice(0, 7)).map((mois) => ({ mois, n: emises.find((x) => x.mois === mois)?.n ?? 0 }));
}

// Son usage, comparé à lui-même : ses pièces des trente derniers jours, contre les trente d'avant. Un dixième d'écart ne dit rien.
export type Tendance = 'plus' | 'autant' | 'moins' | 'rien';
export const tendanceDe = (u: { trente: number; avant: number } | null): Tendance =>
  !u || u.trente + u.avant === 0 ? 'rien' : u.trente * 10 > u.avant * 11 ? 'plus' : u.trente * 10 < u.avant * 9 ? 'moins' : 'autant';

// Qui entre chez elle : ses propriétaires d'abord (les associés, dans un cabinet), puis qui est freiné, puis le dernier venu ; `loin`, plus personne depuis
// un mois.
export type Membre = { nom: string; email: string; roles: string[]; derniereConnexion: string | null };
export type Freine = { email: string; compte: string; erreurs: number; jusquAu: string };
export type Entree<M extends Membre> = { m: M; proprietaire: boolean; freine: Freine | null; loin: boolean };
export function quiEntre<M extends Membre>(membres: readonly M[], freines: readonly Freine[], aujourdhui: string, chef = 'proprietaire'): Entree<M>[] {
  return membres.map((m) => ({ m, proprietaire: m.roles.includes(chef), freine: freines.find((f) => f.email.toLowerCase() === m.email.toLowerCase()) ?? null,
    loin: m.derniereConnexion !== null && joursEntre(jourDe(m.derniereConnexion), aujourdhui) > 30 }))
    .sort((a, b) => Number(b.proprietaire) - Number(a.proprietaire) || Number(b.freine !== null) - Number(a.freine !== null)
      || (b.m.derniereConnexion ?? '').localeCompare(a.m.derniereConnexion ?? '') || a.m.nom.localeCompare(b.m.nom, 'fr'));
}
