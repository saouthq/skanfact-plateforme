// La lecture par le serveur des factures d'achat envoyées en lot (1.390.312, 16/12/2026 ; base 0262). Skander : « Prends la
// décision à ma place, go » ; le dossier de son frère, près de mille photos, une demi-minute chacune : lues par le
// navigateur, il fallait garder l'ordinateur allumé huit heures. Le navigateur envoie chaque photo (une pièce jointe) et
// demande sa lecture (`achats.lecture_attente`) ; ici, le lecteur du serveur les lit UNE à la fois, au nom de qui l'a
// demandée (la sécurité par ligne s'applique comme à sa requête), et pose chaque résultat dans la pile « À vérifier » du
// dossier (`aVerifier`), lue ou pas lue avec sa raison : la même forme que la pile remplie par le navigateur.
//
// Les mêmes portes que la lecture d'une facture (routes.ts) : le module IA ouvert, l'IA non coupée par l'entreprise, une
// place de lecture (une pour le lecteur, prise dans les deux de l'entreprise et les quatre du serveur : une personne qui
// lit une facture à l'écran passe toujours). Une IA surchargée, lente ou injoignable se réessaie plus tard, trois fois.

import { enTantQue, pendantLIntervention, type Transaction } from '../base.ts';
import type { Contexte } from '../connexion.ts';
import { majuscule, motif, rendre, rendreTout } from '../../textes/index.ts';
import { appliquer } from '../v10/dossier.ts';
import { objetDuDossier } from '../v10/lecture.ts';
import { moduleOuvertPour } from '../modules-pilotes.ts';
import { echecDeLecture, issueDe, noterLectureIA, propositionDeLIA, type ReponseIA } from './lecture-ia.ts';
import { prendrePlaceIA } from './routes.ts';
import { sorteDe } from './sorte.ts';
import './textes.ts';

export const ESSAIS_FOND = 3;
const REPRISE = new Set(['surcharge', 'delai', 'reseau', 'panne']);

// Comme le pont (pont.js, `encoder`) : un nombre non entier part en texte ({ '~n': … }), jamais en nombre à virgule.
function encoder(v: unknown): unknown {
  if (typeof v === 'number') return Number.isInteger(v) ? v : (Number.isFinite(v) ? { '~n': String(v) } : null);
  if (Array.isArray(v)) return v.map(encoder);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)]));
  return v;
}

type Demande = { id: string; entreprise: string; piece: string; nom: string; lot: string; rang: number; fiche: unknown; essais: number };
export type Issue = 'rien' | 'lue' | 'pas-lue' | 'reportee' | 'occupee' | 'abandonnee';

// Une facture lue (ou pas) se pose dans la pile, et sa demande se retire : les deux ensemble.
async function poser(tx: Transaction, qui: string, d: Demande, resultat: { statut: 'lue'; lecture: unknown } | { statut: 'echec'; motif: string }): Promise<void> {
  const r = await tx.query(`select coalesce(max(rang) + 1, 0) as n from socle.dossier_v10 where entreprise = $1 and collection = 'aVerifier'`, [d.entreprise]);
  const rang = Number((r.rows[0] as { n: number | string } | undefined)?.n ?? 0);
  const item = { id: d.id, nom: d.nom, piece: d.fiche, lot: d.lot, rang: d.rang, creeLe: new Date().toISOString(), ...resultat };
  await appliquer(tx, d.entreprise, qui, [{ collection: 'aVerifier', cle: d.id, rang, revision: null, contenu: encoder(item) }], { serveur: true });
  await tx.query('delete from achats.lecture_attente where id = $1', [d.id]);
}

// Un tour : la plus ancienne demande prête, lue, posée. Rend ce qui s'est passé (le lecteur enchaîne tant qu'il lit).
export async function lireUneEnAttente(ctx: Contexte, maintenant = new Date()): Promise<Issue> {
  if (!ctx.lecteurIA?.disponible) return 'rien';
  const suivante = await enTantQue(ctx.pool, null, async (tx) =>
    (await tx.query('select id, entreprise from achats.lecture_suivante($1)', [maintenant.toISOString()])).rows[0] as { id: string; entreprise: string } | undefined);
  return suivante ? lireLaDemande(ctx, suivante, maintenant) : 'rien';
}

export async function lireLaDemande(ctx: Contexte, { id, entreprise }: { id: string; entreprise: string }, maintenant = new Date()): Promise<Issue> {
  const lecteur = ctx.lecteurIA;
  if (!lecteur?.disponible) return 'rien';
  // Au nom de qui a demandé. Le support de SkanFact, pendant un accès accordé par l'entreprise (0328) : avec cet accès tant qu'il court ; ensuite,
  // au nom de qui l'avait accordé. Redemandé à chaque transaction : l'accès peut finir pendant que l'IA lit.
  const auNom = async <T>(travail: (tx: Transaction, qui: string) => Promise<T>): Promise<T | null> => {
    const n = await enTantQue(ctx.pool, null, async (tx) =>
      (await tx.query('select personne, intervention from achats.lecture_au_nom_de($1)', [id])).rows[0] as { personne: string; intervention: string | null } | undefined);
    return n ? pendantLIntervention(n.intervention, () => enTantQue(ctx.pool, n.personne, (tx) => travail(tx, n.personne))) : null;
  };
  // La demande, sa pièce, et si l'IA lit encore pour cette entreprise.
  const prep = await auNom(async (tx) => {
    const d = (await tx.query(`select id, entreprise, piece, nom, lot, rang, fiche, essais from achats.lecture_attente where id = $1`, [id])).rows[0] as Demande | undefined;
    if (!d) return null;
    const p = (await tx.query('select contenu from socle.piece_jointe where id = $1 and entreprise = $2', [d.piece, entreprise])).rows[0] as { contenu: Buffer } | undefined;
    const ouverte = await moduleOuvertPour((sql, v) => tx.query(sql, v), 'ia', entreprise);
    const societe = await objetDuDossier(tx, entreprise, '_racine', 'company');
    const ent = (await tx.query('select matricule_fiscal from socle.entreprise where id = $1', [entreprise])).rows[0] as { matricule_fiscal: string | null } | undefined;
    const notreMatricule = (typeof societe?.matricule === 'string' && societe.matricule) || ent?.matricule_fiscal || null;
    return { d, fichier: p?.contenu ?? null, ouverte, coupee: societe?.lectureIA === false, notreMatricule };
  });
  // Plus personne pour la servir (qui l'a demandée a quitté l'entreprise) : elle se retire, sinon elle passerait devant tout.
  if (!prep) { await enTantQue(ctx.pool, null, (tx) => tx.query('select achats.lecture_abandonner($1)', [id])); return 'abandonnee'; }
  const { d } = prep;
  const pasLue = async (m: string): Promise<Issue> => { await auNom((tx, qui) => poser(tx, qui, d, { statut: 'echec', motif: m })); return 'pas-lue'; };
  const dire = (cle: string, valeurs: Record<string, string | number> = {}) => majuscule(rendre(motif(cle, valeurs), 'fr'));
  if (!prep.ouverte) return pasLue(dire('achats.lecture.pas_ouverte'));
  if (prep.coupee) return pasLue(dire('achats.lecture.ia_coupee'));
  const sorte = prep.fichier ? sorteDe(prep.fichier) : null;
  if (!prep.fichier || !sorte) return pasLue(dire('achats.lecture.format', { nom: d.nom }));
  const place = prendrePlaceIA(entreprise, `fond:${entreprise}`);
  if (!place) return 'occupee';
  let r: ReponseIA;
  const debut = Date.now(), suivi: { modele?: string } = {};
  try { r = await lecteur.lire(prep.fichier, sorte, suivi); } catch (e) {
    const issue = issueDe(e);
    await noterLectureIA(ctx.pool, { entreprise, depuis: 'achats', issue, modele: suivi.modele ?? null, debut, octets: prep.fichier.length, sorte });
    console.error(`la lecture par l'IA (serveur) n'a pas abouti (${e instanceof Error ? e.message : String(e)})`);
    // Une IA surchargée, lente ou injoignable : la facture se relit plus tard (1, 2 puis 4 minutes), sans bloquer les autres.
    if (REPRISE.has(issue) && d.essais + 1 < ESSAIS_FOND) {
      const apres = new Date(maintenant.getTime() + 60_000 * 2 ** d.essais).toISOString();
      await auNom((tx) => tx.query('update achats.lecture_attente set essais = essais + 1, prochain_essai = $2 where id = $1', [d.id, apres]));
      return 'reportee';
    }
    return pasLue(majuscule(rendre(echecDeLecture(e, 'achats', d.nom).motif, 'fr')));
  } finally { place(); }
  await noterLectureIA(ctx.pool, { entreprise, depuis: 'achats', issue: r.estUneFacture ? 'lue' : 'pas-facture', modele: suivi.modele ?? null, debut, octets: prep.fichier.length, sorte });
  if (!r.estUneFacture) {
    const vu = (r.vu ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    return pasLue(vu ? dire('achats.lecture.ia_pas_facture_vu', { nom: d.nom, vu }) : dire('achats.lecture.ia_pas_facture', { nom: d.nom }));
  }
  const p = propositionDeLIA(r, { notreMatricule: prep.notreMatricule });
  // Rendue en texte comme la réponse de la lecture à l'écran (une ligne ou une remarque peut être un texte du catalogue).
  const lecture = rendreTout({ ...p.lecture, remarques: p.remarques, ou: p.ou, zones: p.zones, doutes: p.doutes, moteur: 'ia' }, 'fr');
  await auNom((tx, qui) => poser(tx, qui, d, { statut: 'lue', lecture }));
  return 'lue';
}

// Le tour du lecteur : il enchaîne les factures prêtes tant qu'il en lit (au plus `max` par tour, pour rendre la main).
export async function tourDuLecteur(ctx: Contexte, max = 20): Promise<{ lues: number; pasLues: number; reportees: number }> {
  const compte = { lues: 0, pasLues: 0, reportees: 0 };
  for (let i = 0; i < max; i++) {
    const issue = await lireUneEnAttente(ctx);
    if (issue === 'lue') compte.lues++;
    else if (issue === 'pas-lue') compte.pasLues++;
    else if (issue === 'reportee') compte.reportees++;
    else if (issue !== 'abandonnee') break;
  }
  return compte;
}
