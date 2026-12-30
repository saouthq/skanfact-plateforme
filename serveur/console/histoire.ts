// L'histoire d'un client d'un seul tenant (1.390.475 ; 0322, plateforme.console_histoire ; un cabinet : 0333, console_histoire_cabinet ; docs/console.md), pur. La base assemble ses échanges, son argent,
// son abonnement et les gestes de l'équipe ; ici, on lit ces lignes prudemment, on rend les montants dans leur devise, et on tient la page suivante.
// Et ce que l'équipe a posé sur la fiche : le mot épinglé, les rappels, et qui, dans l'équipe du client, attend de pouvoir entrer.
import { versTexte } from '../../moteur/argent.ts';
import { ecranDeLaPiece } from './paiements.ts';

// « dossiers » : un cabinet seul en a (un client le mandate, il ouvre un dossier).
export const FAMILLES = ['echanges', 'argent', 'abonnement', 'dossiers', 'equipe'] as const;
export type Famille = (typeof FAMILLES)[number];
export const familleDe = (v: unknown): Famille | null => (FAMILLES.includes(v as Famille) ? v as Famille : null);
export const COTES = ['equipe', 'client', 'systeme', 'outil'] as const;
export type Cote = (typeof COTES)[number];
export const PAR_PAGE = 30;

// Un fait : quand, de quelle famille, de quel côté il vient, et ce qui le dit. Ses autres champs dépendent de sa sorte (web/console/src/histoire.ts les écrit).
export type Fait = { id: string; le: string; famille: Famille; sorte: string; cote: Cote; qui: string | null } & Record<string, unknown>;
export type Histoire = { lignes: Fait[]; suite: string | null; comptes: Record<Famille | 'tout', number> };

const objet = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
const texte = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null);
const MONTANTS = ['net', 'ht', 'montant'] as const;

export function lireHistoire(brut: unknown): Histoire {
  const x = objet(brut) ?? {}, c = objet(x.comptes) ?? {};
  const compte = (k: string) => (typeof c[k] === 'number' ? c[k] : 0);
  let dernier: string | null = null;
  const lignes = (Array.isArray(x.lignes) ? x.lignes : []).flatMap((l): Fait[] => {
    const o = objet(l), id = texte(o?.id), le = texte(o?.le), curseur = texte(o?.curseur), sorte = texte(o?.sorte), famille = familleDe(o?.famille);
    if (!o || !id || !le || !curseur || !sorte || !famille || !COTES.includes(o.cote as Cote)) return [];
    dernier = `${curseur}|${id}`;
    const decimales = typeof o.decimales === 'number' ? o.decimales : 3;
    const { editeur, piece, ...reste } = o;
    delete reste.curseur; delete reste.decimales;
    // Un montant quitte la base en millimes (ou en centimes) ; il repart en toutes lettres, dans sa devise.
    for (const m of MONTANTS) if (typeof reste[m] === 'string') reste[m] = /^-?\d+$/.test(reste[m]) ? versTexte(BigInt(reste[m]), decimales) : null;
    return [{ ...reste, id, le, sorte, famille, cote: o.cote as Cote, qui: texte(o.qui), ...(texte(editeur) && texte(piece) ? { ecran: ecranDeLaPiece(String(editeur), String(piece)) } : {}) }];
  });
  return { lignes, suite: x.suite === true ? dernier : null, comptes: { tout: compte('tout'), echanges: compte('echanges'), argent: compte('argent'), abonnement: compte('abonnement'), dossiers: compte('dossiers'), equipe: compte('equipe') } };
}
// La page d'après : la dernière ligne lue (son instant à la microseconde, puis son identifiant). Un curseur qu'on n'a pas écrit rend la première page.
export function pageDepuis(v: unknown): { le: string; id: string } | null {
  const m = /^(\d{4}-\d{2}-\d{2} [\d:.+-]{8,24})\|([a-z][a-z0-9_-]{8,80})$/.exec(typeof v === 'string' ? v : '');
  return m?.[1] && m[2] ? { le: m[1], id: m[2] } : null;
}

// ── Ce que l'équipe a posé, et qui peut entrer ──────────────────────────────────────────────────────────────────
// `cabinet` : le client à rappeler est un cabinet (0333) ; `id` et `nom` sont alors les siens, comme pour une demande au support.
export type Rappel = { id: string; le: string; texte: string; par: string; poseLe: string; entreprise: { id: string; nom: string; cabinet?: true } };
export function lireRappels(brut: unknown): Rappel[] {
  return (Array.isArray(brut) ? brut : []).flatMap((r): Rappel[] => {
    const o = objet(r), c = objet(o?.cabinet), e = c ?? objet(o?.entreprise), id = texte(o?.id), le = texte(o?.le), t = texte(o?.texte), par = texte(o?.par), poseLe = texte(o?.poseLe), qui = texte(e?.id), nom = texte(e?.nom);
    return id && le && t && par && poseLe && qui && nom ? [{ id, le, texte: t, par, poseLe, entreprise: { id: qui, nom, ...(c ? { cabinet: true as const } : {}) } }] : [];
  });
}
export type Epingle = { texte: string; par: string; le: string };
export type Freine = { email: string; compte: string; erreurs: number; jusquAu: string };
// Comment il paie d'habitude : le jour, par rapport à l'échéance (négatif : avant), sur `n` règlements ; le moyen, à la direction seule.
export type Habitude = { n: number; jours: number; moyen: string | null };
// À qui l'on téléphone dans un cabinet (0333) : son premier associé dont le numéro est vérifié.
export function lireAQui(brut: unknown): { personne: string; telephone: string } | null {
  const a = objet(objet(brut)?.aQui), personne = texte(a?.personne), telephone = texte(a?.telephone);
  return personne && telephone ? { personne, telephone } : null;
}
export function lireACote(brut: unknown): { epingle: Epingle | null; freines: Freine[]; habitude: Habitude | null; paye: string | null } {
  const b = objet(brut) ?? {}, h = objet(b.habitude), v = objet(b.paye), n = objet(b.epingle), t = texte(n?.texte), par = texte(n?.par), le = texte(n?.le);
  return {
    epingle: t && par && le ? { texte: t, par, le } : null,
    habitude: h && typeof h.n === 'number' && h.n > 0 && typeof h.jours === 'number' ? { n: h.n, jours: h.jours, moyen: texte(h.moyen) } : null,
    // Ce qu'il nous a versé en tout, dans la devise de nos factures ; jamais payé : rien.
    paye: typeof v?.montant === 'string' && /^-?\d+$/.test(v.montant) ? versTexte(BigInt(v.montant), typeof v.decimales === 'number' ? v.decimales : 3) : null,
    freines: (Array.isArray(b.freines) ? b.freines : []).flatMap((f): Freine[] => {
      const o = objet(f), email = texte(o?.email), compte = texte(o?.compte), jusquAu = texte(o?.jusquAu);
      return email && compte && jusquAu ? [{ email, compte, jusquAu, erreurs: typeof o?.erreurs === 'number' ? o.erreurs : 0 }] : [];
    }),
  };
}
