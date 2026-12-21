// Le téléphone perdu, et ses codes de secours avec (1.390.350 ; proposition A, décidée par Skander le 21/12/2026 ;
// base/migrations/0271_telephone_perdu.sql). Trois gestes et une tâche :
//   - `demanderRetraitCode` : sur l'écran du code (le mot de passe est prouvé par le défi), un lien part à l'adresse du
//     compte. L'écran dit toujours la même chose, qu'il soit parti ou non (une demande déjà en cours, trop de demandes) ;
//   - `confirmerRetraitCode` : le lien ouvert, « Confirmer » fait courir 48 heures ; la personne et la gérante de chacune de
//     ses entreprises reçoivent un e-mail « Si ce n'est pas toi, annule » ;
//   - `annulerRetraitCode` : « Ce n'est pas moi » arrête tout ;
//   - `executerRetraitsCode` (chaque heure) : le délai passé, le code tombe ; la connexion revient au code par e-mail.
// Le support ne retire jamais un code lui-même : il n'y a pas d'autre chemin que celui-ci.

import { createHash, randomBytes } from 'node:crypto';
import { enTantQue } from './base.ts';
import type { Contexte } from './connexion.ts';
import { valeurReglage } from './reglages-distants.ts';
import { motif, rendre, t, type Texte } from '../textes/index.ts';

const sha256 = (texte: string) => createHash('sha256').update(texte, 'utf8').digest('hex');
// Le délai pendant lequel la personne, ou sa gérante, peut encore dire « ce n'est pas moi ».
export const ATTENTE_HEURES = 48;

const quand = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ');

function envoyer(ctx: Contexte, a: string, cle: string, valeurs: Record<string, string | number>, bouton: string) {
  const courriel = ctx.courriel;
  if (!courriel) return;
  void courriel.envoi.envoyer({
    a, objet: rendre(t(`${cle}_objet`, valeurs), 'fr'), texte: rendre(t(`${cle}_texte`, valeurs), 'fr'), bouton: rendre(t(bouton), 'fr'), langue: 'fr',
  }).catch((e: unknown) => { console.error(`un e-mail du téléphone perdu (${cle}) n'est pas parti : ${String(e)}`); });
}

// La demande. `false` : ce serveur n'envoie pas d'e-mails (l'écran ne propose alors pas le geste).
export async function demanderRetraitCode(ctx: Contexte, defi: string): Promise<{ ok: true } | { ok: false; motif: Texte }> {
  const courriel = ctx.courriel;
  if (!courriel) return { ok: false, motif: motif('connexion.oubli_indisponible') };
  const maintenant = (ctx.maintenant ?? (() => new Date()))();
  const jeton = randomBytes(32).toString('base64url');
  const minutes = await valeurReglage(ctx, 'connexion.lien_minutes');
  const r = await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select * from socle.demander_retrait_code($1, $2, $3, $4)',
    [defi, sha256(jeton), maintenant, `${minutes} minutes`])).rows[0] as { a_email: string } | undefined);
  if (r) envoyer(ctx, r.a_email, 'perdu.lien', { lien: `${courriel.adresse()}/?code-perdu=${jeton}`, minutes, heures: ATTENTE_HEURES }, 'perdu.lien_bouton');
  return { ok: true };
}

// « Confirmer » sur la page du lien : le délai court, et chacun est prévenu.
export async function confirmerRetraitCode(ctx: Contexte, jeton: string): Promise<{ ok: true; effet: Date } | { ok: false; motif: Texte }> {
  const courriel = ctx.courriel;
  const maintenant = (ctx.maintenant ?? (() => new Date()))();
  const annuler = randomBytes(32).toString('base64url');
  const lignes = await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select * from socle.confirmer_retrait_code($1, $2, $3, $4)',
    [sha256(jeton), sha256(annuler), maintenant, `${ATTENTE_HEURES} hours`])).rows) as { a_email: string; a_nom: string; nom_demandeur: string; effet: Date; gerante: boolean }[];
  const premiere = lignes[0];
  if (!premiere) return { ok: false, motif: motif('perdu.lien_perime') };
  if (courriel) {
    const lien = `${courriel.adresse()}/?code-garde=${annuler}`;
    for (const l of lignes) {
      envoyer(ctx, l.a_email, l.gerante ? 'perdu.gerante' : 'perdu.attente', { lien, nom: l.nom_demandeur, effet: quand(new Date(l.effet)), heures: ATTENTE_HEURES }, 'perdu.annuler_bouton');
    }
  }
  return { ok: true, effet: new Date(premiere.effet) };
}

// « Ce n'est pas moi » : le code reste ; la personne l'apprend par e-mail (c'est peut-être sa gérante qui a annulé).
export async function annulerRetraitCode(ctx: Contexte, jeton: string): Promise<{ ok: true } | { ok: false; motif: Texte }> {
  const maintenant = (ctx.maintenant ?? (() => new Date()))();
  const r = await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select * from socle.annuler_retrait_code($1, $2)', [sha256(jeton), maintenant])).rows[0]) as { a_email: string } | undefined;
  if (!r) return { ok: false, motif: motif('perdu.annulation_perimee') };
  if (ctx.courriel) envoyer(ctx, r.a_email, 'perdu.annule', { adresse: ctx.courriel.adresse() }, 'compte.code_retire_bouton');
  return { ok: true };
}

// La tâche de chaque heure : les demandes dont le délai est passé. Rend combien de codes sont tombés.
export async function executerRetraitsCode(ctx: Contexte): Promise<number> {
  const maintenant = (ctx.maintenant ?? (() => new Date()))();
  const faits = await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select * from socle.executer_retraits_code($1)', [maintenant])).rows) as { a_email: string }[];
  for (const f of faits) if (ctx.courriel) envoyer(ctx, f.a_email, 'perdu.fait', { adresse: ctx.courriel.adresse() }, 'compte.code_retire_bouton');
  return faits.length;
}
