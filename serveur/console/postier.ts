// L'e-mail qui prévient l'équipe (1.390.479 ; docs/console.md ; 0326) : chaque minute, avec le postier de la messagerie, le serveur cherche ce qui attend quelqu'un
// de l'équipe depuis deux minutes et qu'il n'a pas vu dans sa cloche, et le prévient, une fois par chose.
//
// Ce qui part chez le relais, compté et décidé (règle du projet) : l'adresse du membre de l'équipe, un objet et un texte qui disent COMBIEN de choses l'attendent et
// l'adresse de la console. Ni le client, ni son numéro, ni ce qu'il a écrit (la règle de l'alerte de la messagerie : « une alerte e-mail sans contenu »).
import { enTantQue } from '../base.ts';
import type { Contexte } from '../connexion.ts';
import { rendre, t } from '../../textes/index.ts';
import { compterPourCourriel, lireAEnvoyer } from './avis.ts';
import './textes.ts';

// Le temps qu'un client finisse sa phrase, ou que quelqu'un l'ouvre dans la console.
export const DELAI_AVIS_MINUTES = 2;

// Un tour : le nombre d'e-mails partis. Un envoi qui échoue se retente au tour suivant (rien n'est noté pour lui).
export async function prevenirLEquipe(ctx: Contexte, maintenant: Date = ctx.maintenant?.() ?? new Date()): Promise<number> {
  const courriel = ctx.courriel;
  if (!courriel) return 0;
  const dus = lireAEnvoyer(await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select plateforme.avis_a_envoyer($1, make_interval(mins => $2)) d', [maintenant, DELAI_AVIS_MINUTES])).rows[0].d as unknown));
  let partis = 0;
  for (const p of dus) {
    const n = compterPourCourriel(p.avis), dit = (cle: string, k: number) => rendre(t(`console.avis.courriel.${cle}_${k === 1 ? '1' : 'n'}`, { n: k }), 'fr');
    const choses = [...(n.clients ? [dit('clients', n.clients)] : []), ...(n.confies ? [dit('confies', n.confies)] : []), ...(n.nouveaux ? [dit('nouveaux', n.nouveaux)] : [])];
    const [premiere = ''] = choses, lien = `${courriel.console?.() ?? `${courriel.adresse()}/console`}/`;
    try {
      await courriel.envoi.envoyer({
        a: p.email, objet: rendre(t('console.avis.courriel.objet', { quoi: premiere }), 'fr'),
        texte: rendre(t('console.avis.courriel.texte', { quoi: choses.map((c) => `${c.charAt(0).toLocaleUpperCase('fr-FR')}${c.slice(1)}.`).join('\n'), lien }), 'fr'),
        bouton: rendre(t('console.avis.courriel.bouton'), 'fr'), langue: 'fr',
      });
    } catch (e) {
      console.error(`un avis à l'équipe n'est pas parti : ${String(e)}`);
      continue;
    }
    await enTantQue(ctx.pool, null, async (tx) => { await tx.query('select plateforme.avis_envoyes($1, $2, $3)', [p.qui, p.avis.map((a) => a.cle), maintenant]); });
    partis++;
  }
  return partis;
}
