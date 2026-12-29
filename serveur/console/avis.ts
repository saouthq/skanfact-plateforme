// La cloche de la console (1.390.479 ; docs/console.md), pure (testée : tests/console/avis.test.ts) : ce qui concerne la personne connectée, le plus récent en
// tête, et ce qui est nouveau depuis qu'elle l'a ouverte. La base rend les faits (0326) ; ici, on les réunit : une demande ne se dit qu'une fois, et dix lignes
// confiées d'un même geste font un seul avis.
import type { Veille } from './decider.ts';

export type SorteAvis = 'client' | 'confie' | 'inscrit' | 'offre';
export type AvisLu = {
  cle: string; sorte: SorteAvis; le: string; demande: string | null; numero: number | null; urgente: boolean; client: string | null; cabinet: boolean;
  nom: string | null; par: string | null; sujet: string | null; repere: string | null;
};
export type Reglage = { client: boolean; confie: boolean; nouveau: boolean; adresse: string; verifiee: boolean };
export type Client = { id: string; nom: string; cabinet: boolean };
//   client    un client attend une réponse ; `confiePar` : quelqu'un la lui a confiée ;     confie    ce qu'on lui a confié : une demande, ou des lignes (leurs clients) ;
//   inscrit   une entreprise ou un cabinet qui s'inscrit ;     offre    une entreprise qui choisit son offre ;     service   une alerte grave, ouverte.
export type Avis = { cle: string; le: string; neuf: boolean } & (
  | { sorte: 'client'; demande: string; numero: number; urgente: boolean; client: Client; par: string; sujet: string; confiePar: string | null }
  | { sorte: 'confie'; demande: string | null; numero: number | null; clients: Client[]; n: number; par: string; sujet: string | null }
  | { sorte: 'inscrit' | 'offre'; client: Client }
  | { sorte: 'service'; titre: string });

export const AVIS_MONTRES = 30;

const texte = (x: unknown) => (typeof x === 'string' && x !== '' ? x : null);
const objets = (x: unknown) => (Array.isArray(x) ? x : []).filter((y): y is Record<string, unknown> => typeof y === 'object' && y !== null);
const SORTES: readonly string[] = ['client', 'confie', 'inscrit', 'offre'];
export function lireAvis(brut: unknown): { vusLe: string; reglage: Reglage; avis: AvisLu[] } {
  const b = (brut ?? {}) as Record<string, unknown>, r = (b.reglage ?? {}) as Record<string, unknown>;
  return {
    vusLe: texte(b.vusLe) ?? new Date(0).toISOString(),
    reglage: { client: r.client === true, confie: r.confie === true, nouveau: r.nouveau === true, adresse: texte(r.adresse) ?? '', verifiee: r.verifiee === true },
    avis: objets(b.avis).flatMap((a) => {
      const cle = texte(a.cle), le = texte(a.le);
      return cle && le && SORTES.includes(String(a.sorte)) ? [{ cle, sorte: a.sorte as SorteAvis, le, demande: texte(a.demande), numero: typeof a.numero === 'number' ? a.numero : null,
        urgente: a.urgente === true, client: texte(a.client), cabinet: a.cabinet === true, nom: texte(a.nom), par: texte(a.par), sujet: texte(a.sujet), repere: texte(a.repere) }] : [];
    }),
  };
}

const clientDe = (a: AvisLu): Client[] => (a.client && a.nom ? [{ id: a.client, nom: a.nom, cabinet: a.cabinet }] : []);
const apres = (a: string, b: string) => (Date.parse(a) >= Date.parse(b) ? a : b);

// `encore` : les lignes d'« Aujourd'hui » qui lui sont encore confiées ; les autres sont réglées, leur avis n'a plus rien à dire. Absent : on ne les a pas lues.
export function rangerAvis(lu: { vusLe: string; avis: readonly AvisLu[] }, veille: Veille | null, encore: ReadonlySet<string> | null): { neufs: number; avis: Avis[]; jusqua: string | null } {
  const neuf = (le: string) => Date.parse(le) > Date.parse(lu.vusLe), avis: Avis[] = [], lignes = new Map<string, AvisLu[]>();
  const confiees = new Map(lu.avis.filter((a) => a.sorte === 'confie' && a.demande).map((a) => [a.demande, a]));
  for (const a of lu.avis) {
    const [client] = clientDe(a);
    if (a.sorte === 'client' && a.demande && client) {
      // Confiée depuis son dernier mot : c'est à ce moment-là qu'elle est devenue la mienne.
      const c = confiees.get(a.demande), le = c ? apres(a.le, c.le) : a.le;
      confiees.delete(a.demande);
      avis.push({ cle: a.cle, sorte: 'client', le, neuf: neuf(le), demande: a.demande, numero: a.numero ?? 0, urgente: a.urgente, client, par: a.par ?? '', sujet: a.sujet ?? '', confiePar: c?.par ?? null });
    } else if ((a.sorte === 'inscrit' || a.sorte === 'offre') && client) avis.push({ cle: a.cle, sorte: a.sorte, le: a.le, neuf: neuf(a.le), client });
    else if (a.sorte === 'confie' && !a.demande && a.repere && (!encore || encore.has(a.repere))) {
      // Un même geste, sur plusieurs clients à la fois : la même personne, au même instant.
      const geste = `${a.par ?? ''} ${a.le}`;
      lignes.set(geste, [...(lignes.get(geste) ?? []), a]);
    }
  }
  for (const a of confiees.values()) {
    avis.push({ cle: a.cle, sorte: 'confie', le: a.le, neuf: neuf(a.le), demande: a.demande, numero: a.numero, clients: clientDe(a), n: 1, par: a.par ?? '', sujet: a.sujet });
  }
  for (const l of lignes.values()) {
    const [a] = l;
    if (a) avis.push({ cle: a.cle, sorte: 'confie', le: a.le, neuf: neuf(a.le), demande: null, numero: null, clients: [...new Map(l.flatMap(clientDe).map((c) => [c.id, c])).values()], n: l.length, par: a.par ?? '', sujet: null });
  }
  if (veille?.etat === 'ok') {
    for (const p of veille.problemes) if (p.grave) avis.push({ cle: `service:${p.cle}:${p.depuis}`, sorte: 'service', le: p.depuis, neuf: neuf(p.depuis), titre: p.titre });
  }
  avis.sort((x, y) => Date.parse(y.le) - Date.parse(x.le) || x.cle.localeCompare(y.cle));
  return { neufs: avis.filter((a) => a.neuf).length, avis: avis.slice(0, AVIS_MONTRES), jusqua: avis[0]?.le ?? null };
}

// L'e-mail : combien de choses, sans dire lesquelles. Une demande qui attend et qu'on vient de lui confier n'en est qu'une.
export type AEnvoyer = { qui: string; email: string; langue: string; avis: { cle: string; sorte: SorteAvis; demande: string | null }[] };
export function lireAEnvoyer(brut: unknown): AEnvoyer[] {
  return objets(brut).flatMap((x) => {
    const qui = texte(x.qui), email = texte(x.email);
    const avis = objets(x.avis).flatMap((a) => {
      const cle = texte(a.cle);
      return cle && SORTES.includes(String(a.sorte)) ? [{ cle, sorte: a.sorte as SorteAvis, demande: texte(a.demande) }] : [];
    });
    return qui && email && avis.length ? [{ qui, email, langue: texte(x.langue) ?? 'fr', avis }] : [];
  });
}
export function compterPourCourriel(avis: AEnvoyer['avis']): { clients: number; confies: number; nouveaux: number } {
  const attendent = new Set(avis.filter((a) => a.sorte === 'client').map((a) => a.demande));
  return { clients: attendent.size, confies: avis.filter((a) => a.sorte === 'confie' && !(a.demande && attendent.has(a.demande))).length, nouveaux: avis.filter((a) => a.sorte === 'inscrit' || a.sorte === 'offre').length };
}
