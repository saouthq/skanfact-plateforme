// Les photos des articles sur les tuiles de la caisse (1.390.370 ; docs/caisse.md, « Les photos »). Une fiche du catalogue porte
// `photo` : l'identifiant d'une petite image déposée comme une pièce jointe (`photo-article…`, réduite par le poste avant de
// partir). La caisse les demande par lots, par la clé de l'article : la route des pièces jointes en rendait une à la fois, en
// cherchant dans tout le dossier qui la porte.

import type { Route } from '../app.ts';

const PAR_LOT = 60;
const LOURDE = 100_000;

export function routePhotos(): Route<never> {
  const route: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/photos', geste: 'caisse.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const articles = String(query.articles ?? '').split(',').filter((x) => x && x.length <= 200).slice(0, PAR_LOT);
      const lues = articles.length ? (await tx.query(`select d.cle article, p.id photo, p.type, p.contenu from socle.dossier_v10 d
          join socle.piece_jointe p on p.entreprise = d.entreprise and p.id::text = d.contenu->>'photo'
         where d.entreprise = $1 and d.collection = 'catalog' and d.cle = any($2) and p.type like 'image/%' and p.nom like 'photo-article%' and p.taille <= ${LOURDE}`,
      [params.entreprise ?? '', articles])).rows as { article: string; photo: string; type: string; contenu: Buffer }[] : [];
      return { corps: { photos: lues.map((l) => ({ article: l.article, photo: l.photo, type: l.type, contenu: l.contenu.toString('base64') })) } };
    },
  };
  return route as unknown as Route<never>;
}
