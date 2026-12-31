// Ce qu'une relance de l'abonnement écrit (docs/abonnement.md), pur : son objet, son texte et son bouton. Le serveur l'envoie (relances.ts), la console le montre
// tel quel (« Abonnements », 1.390.519) : on lit ce qu'un client a reçu, jamais une copie qui aurait vieilli.
import { rendre, t } from '../../textes/index.ts';
import { jourEnFrancais } from './etat.ts';
import './textes.ts';

export type NatureDuMessage = 'essai' | 'abonnement' | 'lecture_seule';
// `date` : l'échéance, ou le jour de la lecture seule ; `jours` : ceux qui restent le jour de l'envoi ; `grace` : ceux où tout marche encore après l'échéance.
export type DuMessage = { nature: NatureDuMessage; date: string; jours: number; grace: number };
export type MessageDeRelance = { objet: string; texte: string; bouton: string };

export function messageDeRelance(m: DuMessage, lien: string): MessageDeRelance {
  const quand = m.jours <= 0 ? t('abonnement.relance.quand.aujourdhui') : m.jours === 1 ? t('abonnement.relance.quand.demain')
    : t('abonnement.relance.quand.jours', { jours: m.jours });
  const apres = m.grace === 0 ? t('abonnement.relance.apres.sans_grace') : m.grace === 1 ? t('abonnement.relance.apres.grace_1')
    : t('abonnement.relance.apres.grace_n', { jours: m.grace });
  // Le français : l'anglais viendra avec son catalogue (vague 4).
  const langue = 'fr';
  return {
    objet: rendre(t(`abonnement.relance.objet.${m.nature}`, { quand }), langue),
    texte: rendre(t(`abonnement.relance.texte.${m.nature}`, { date: jourEnFrancais(m.date), apres, lien }), langue),
    bouton: rendre(t('abonnement.relance.bouton'), langue),
  };
}
