// La boîte d'essai (12/12/2026, docs/essai-semaine.md) : sur un serveur d'ESSAI seulement, les e-mails que le serveur
// envoie se gardent aussi en mémoire, et se relisent par `GET /v1/essai/boite?a=<adresse>` avec le jeton de la boîte
// (en-tête `x-boite-essai`). Les agents qui jouent une entreprise et son comptable sur dev.skanfact.tn lisent ainsi leurs
// codes et leurs invitations sans la boîte de quelqu'un.
//
// Le jeton vient de l'environnement du serveur (SKANFACT_BOITE_ESSAI, 32 caractères au moins), jamais du dépôt. Une
// production le refuse au démarrage (principal.ts). Sans jeton, ou avec un faux, la route répond comme une route qui
// n'existe pas. Rien ne s'écrit sur le disque : un redémarrage vide la boîte.

import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Courriel, EnvoiCourriel } from './courriel.ts';

export const GARDES_PAR_ADRESSE = 20;
export type Garde = { le: string; objet: string; texte: string };

export class BoiteEssai {
  private readonly parAdresse = new Map<string, Garde[]>();
  garder(c: Courriel, maintenant = new Date()): void {
    const a = c.a.trim().toLowerCase();
    const liste = this.parAdresse.get(a) ?? [];
    liste.unshift({ le: maintenant.toISOString(), objet: c.objet, texte: c.texte });
    this.parAdresse.set(a, liste.slice(0, GARDES_PAR_ADRESSE));
  }
  lire(adresse: string): Garde[] {
    return this.parAdresse.get(adresse.trim().toLowerCase()) ?? [];
  }
}

// Le message se garde AVANT l'envoi : un relais en panne ne prive pas l'essai de son code. Sans relais, il se garde
// seulement.
export function avecBoite(boite: BoiteEssai, relais: EnvoiCourriel | null): EnvoiCourriel {
  return { envoyer: async (c) => { boite.garder(c); if (relais) await relais.envoyer(c); } };
}

export function jetonValide(attendu: string, donne: unknown): boolean {
  if (typeof donne !== 'string') return false;
  const a = Buffer.from(attendu);
  const b = Buffer.from(donne);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function routeBoiteEssai(app: FastifyInstance, boite: BoiteEssai, jeton: string): void {
  app.get('/v1/essai/boite', async (requete, reponse) => {
    const adresse = (requete.query as { a?: unknown }).a;
    if (!jetonValide(jeton, requete.headers['x-boite-essai']) || typeof adresse !== 'string' || !adresse.includes('@')) {
      return reponse.code(404).send({ erreur: 'introuvable' });
    }
    reponse.header('cache-control', 'no-store');
    return { adresse, messages: boite.lire(adresse) };
  });
}
