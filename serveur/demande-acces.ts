// Demander l'accès à une entreprise déjà sur SkanFact (1.390.331 ; migration 0267 ; décision de Skander du 17/12/2026).
// Les e-mails : à ceux qui gèrent l'entreprise (le propriétaire, ses administrateurs) quand quelqu'un demande, et à celui
// qui a demandé quand sa demande est refusée (acceptée, c'est l'invitation ordinaire qui part : invitation-courriel.ts).
// Ils partent APRÈS que la demande est écrite (la route les envoie une fois sa transaction validée), sans faire échouer
// le geste : la demande reste dans Réglages › L'équipe, même si l'e-mail ne part pas.
//
// Ce qui part chez le relais d'e-mails (règle du projet : chaque donnée comptée) : pour ceux qui gèrent, le nom et
// l'adresse de celui qui demande, et le nom de l'entreprise ; pour celui qui demande, le nom de l'entreprise seulement
// (il ne reçoit jamais le nom ni l'adresse de qui la gère).

import { rendre, t } from '../textes/index.ts';
import type { Contexte } from './connexion.ts';

export type DemandeEcrite = { demande: string; entreprise: string; demandeur: string; demandeur_email: string; a: string[] };

async function envoyer(ctx: Contexte, a: string, cle: string, valeurs: Record<string, string>, bouton: boolean): Promise<boolean> {
  const courriel = ctx.courriel;
  if (!courriel) return false;
  try {
    await courriel.envoi.envoyer({
      a, langue: 'fr',
      objet: rendre(t(`${cle}objet`, valeurs), 'fr'),
      texte: rendre(t(`${cle}texte`, valeurs), 'fr'),
      ...(bouton ? { bouton: rendre(t(`${cle}bouton`, valeurs), 'fr') } : {}),
    });
    return true;
  } catch (e) {
    console.error(`la demande d'accès n'est pas partie : ${String(e)}`);
    return false;
  }
}

// Une demande : chacun de ceux qui gèrent l'entreprise reçoit l'e-mail, avec le lien de l'application (jamais un lien qui
// accepte d'un clic : la réponse se donne dans l'application, connecté). Rend le nombre d'e-mails partis.
export async function prevenirDeLaDemande(ctx: Contexte, d: DemandeEcrite): Promise<number> {
  const lien = ctx.courriel?.adresse() ?? '';
  let partis = 0;
  for (const a of d.a) {
    if (await envoyer(ctx, a, 'demande_acces.', { qui: d.demandeur, email: d.demandeur_email, ou: d.entreprise, lien }, true)) partis += 1;
  }
  return partis;
}

// Une demande refusée : celui qui l'a faite le sait (sinon il attendrait une invitation qui ne viendra pas).
export async function prevenirDuRefus(ctx: Contexte, email: string, entreprise: string): Promise<boolean> {
  return envoyer(ctx, email, 'demande_acces.refusee_', { ou: entreprise }, false);
}
