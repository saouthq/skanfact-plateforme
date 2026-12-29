// Qui a fait quoi sur une pièce (1.390.480 ; constat 96 ; base 0327 ; docs/equipe.md). L'historique d'une facture ou d'un achat dit le nom de qui l'a créée, émise,
// envoyée, encaissée. La base garde déjà l'auteur d'une pièce, d'une émission, d'un règlement et d'un fichier joint ; ce qu'elle ne gardait pas (un envoi, une relance
// par téléphone, une annulée), la trace de la pièce le dit : `faitsDeLaPiece`, écrit à chaque enregistrement (dossier.ts).

import type { Route } from '../app.ts';

type Json = Record<string, unknown>;
const liste = (p: Json | null, champ: string) => (p && Array.isArray(p[champ]) ? (p[champ] as unknown[]) : []);

// Ce que cet enregistrement ajoute à la pièce, en mots courts : rien de ce qu'elle contient (ni montant, ni adresse), seulement quel geste.
export function faitsDeLaPiece(avant: Json | null, apres: Json | null): string[] {
  if (!apres) return [];
  const faits: string[] = [];
  if (!avant?.number && apres.number) faits.push('emise');
  for (const [champ, mot] of [['emails', 'envoi'], ['reminders', 'relance']] as const) {
    for (let i = liste(avant, champ).length; i < liste(apres, champ).length; i++) faits.push(`${mot}:${i}`);
  }
  if (apres.status === 'annulée' && avant?.status !== 'annulée') faits.push('annulee');
  if (apres.withholdingCertificate && !avant?.withholdingCertificate) faits.push('attestation');
  if (apres.remindAfter && apres.remindAfter !== avant?.remindAfter) faits.push('report');
  return faits;
}

export function routesQui(): Route<never>[] {
  const routes: Route<never>[] = [];
  const ajouter = <C>(r: Route<C>) => { routes.push(r as unknown as Route<never>); };
  // Qui lit la pièce en lit l'historique (03 § 7) : le même droit que la partie du dossier où elle vit.
  for (const [partie, geste] of [['documents', 'ventes.pieces.voir'], ['purchases', 'achats.pieces.voir']] as const) ajouter({
    methode: 'GET', chemin: `/entreprises/:entreprise/dossier-v10/qui/${partie}/:cle`, geste,
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const lus = (await tx.query('select quoi, nom, instant from socle.qui_sur_la_piece($1, $2, $3)', [params.entreprise ?? '', partie, params.cle ?? ''])).rows as
        { quoi: string; nom: string; instant: Date | null }[];
      return { corps: {
        seul: lus.find((l) => l.quoi === 'seul')?.nom ?? null,
        gestes: lus.filter((l) => l.quoi !== 'seul').map((l) => ({ quoi: l.quoi, nom: l.nom, le: l.instant ? l.instant.toISOString() : null })),
      } };
    },
  });
  return routes;
}
