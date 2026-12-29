// Les comptes sans entreprise (1.390.485 ; 0329 ; docs/console.md), pur : ce que la base rend de chacun, relu prudemment. Une personne qui s'est inscrite et n'a rien
// créé, ou qui n'est plus dans aucune équipe, ne se voyait nulle part : de quoi la joindre, et où elle s'est arrêtée.

export const COMPTES_PAR_PAGE = 50;
export type Attente = { chez: string; le: string };
export type Compte = {
  id: string; nom: string; email: string; telephone: string | null; inscritLe: string; verifieLe: string | null; vuLe: string | null;
  // L'entreprise d'essai qu'on ouvre pour découvrir ; une invitation qui l'attend ; un accès qu'il a demandé ; l'entreprise ou le cabinet dont il est parti.
  essaiLe: string | null; invite: Attente | null; demande: Attente | null; etaitChez: string | null;
};
const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const texte = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : null);
const instant = (v: unknown) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null);
const attente = (v: unknown): Attente | null => { const a = objet(v), chez = texte(a.chez), le = instant(a.le); return chez && le ? { chez, le } : null; };

export function lireComptes(x: unknown): { n: number; lignes: Compte[] } {
  const b = objet(x);
  const lignes = (Array.isArray(b.lignes) ? b.lignes : []).flatMap((l): Compte[] => {
    const c = objet(l), id = texte(c.id), nom = texte(c.nom), email = texte(c.email), inscritLe = instant(c.inscritLe);
    return id && nom && email && inscritLe ? [{ id, nom, email, telephone: texte(c.telephone), inscritLe, verifieLe: instant(c.verifieLe), vuLe: instant(c.vuLe),
      essaiLe: instant(c.essaiLe), invite: attente(c.invite), demande: attente(c.demande), etaitChez: texte(c.etaitChez) }] : [];
  });
  return { n: typeof b.n === 'number' && Number.isInteger(b.n) && b.n >= 0 ? b.n : lignes.length, lignes };
}
