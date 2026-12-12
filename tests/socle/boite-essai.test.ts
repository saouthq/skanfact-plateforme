// La boîte d'essai (12/12/2026, serveur/boite-essai.ts) : sur un serveur d'essai, les e-mails envoyés se relisent avec
// le jeton de la boîte ; jamais en production, jamais sans le bon jeton.
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { avecBoite, BoiteEssai, GARDES_PAR_ADRESSE, routeBoiteEssai } from '../../serveur/boite-essai.ts';
import { lireConfiguration } from '../../serveur/principal.ts';

const JETON = 'j'.repeat(40);
const coffre = Buffer.alloc(32, 7).toString('base64');

describe('la boîte d\'essai', () => {
  it('se refuse en production, et avec un jeton trop court', () => {
    const prod = { SKANFACT_BASE: 'postgres://x', SKANFACT_ENVIRONNEMENT: 'production', SKANFACT_COFFRE: coffre, SKANFACT_PROXY: '1',
      SKANFACT_SMTP: 'smtps://u:p@relais.exemple.tn:465', SKANFACT_COURRIEL_DE: 'ne-pas-repondre@exemple.tn' };
    expect(() => lireConfiguration({ ...prod, SKANFACT_BOITE_ESSAI: JETON })).toThrow(/jamais en production/);
    expect(lireConfiguration(prod).boiteEssai).toBeNull();
    const essai = { SKANFACT_BASE: 'postgres://x', SKANFACT_ENVIRONNEMENT: 'test' };
    expect(() => lireConfiguration({ ...essai, SKANFACT_BOITE_ESSAI: 'court' })).toThrow(/32 caractères/);
    expect(lireConfiguration({ ...essai, SKANFACT_BOITE_ESSAI: JETON }).boiteEssai).toBe(JETON);
  });

  it('garde le message avant le relais, même quand le relais tombe', async () => {
    const boite = new BoiteEssai();
    const envoi = avecBoite(boite, { envoyer: async () => { throw new Error('relais en panne'); } });
    await expect(envoi.envoyer({ a: 'Amira+Essai@Exemple.tn', objet: 'Ton code SkanFact : 482915', texte: 'Bonjour,\n\n482915' })).rejects.toThrow(/panne/);
    expect(boite.lire('amira+essai@exemple.tn')).toMatchObject([{ objet: 'Ton code SkanFact : 482915' }]);
    for (let i = 0; i < GARDES_PAR_ADRESSE + 5; i++) boite.garder({ a: 'k@exemple.tn', objet: `n° ${i}`, texte: '' });
    const lus = boite.lire('k@exemple.tn');
    expect(lus).toHaveLength(GARDES_PAR_ADRESSE);
    expect(lus[0]?.objet).toBe(`n° ${GARDES_PAR_ADRESSE + 4}`);
  });

  it('ne se lit qu\'avec le bon jeton : sans lui, la route n\'existe pas', async () => {
    const boite = new BoiteEssai();
    boite.garder({ a: 'karim@exemple.tn', objet: 'Ton code SkanFact : 731046', texte: '731046' });
    const app = Fastify();
    routeBoiteEssai(app, boite, JETON);
    const lire = (entetes: Record<string, string>, a = 'karim@exemple.tn') =>
      app.inject({ method: 'GET', url: `/v1/essai/boite?a=${encodeURIComponent(a)}`, headers: entetes });
    expect((await lire({})).statusCode).toBe(404);
    expect((await lire({ 'x-boite-essai': 'k'.repeat(40) })).statusCode).toBe(404);
    expect((await lire({ 'x-boite-essai': JETON.slice(1) })).statusCode).toBe(404);
    const bon = await lire({ 'x-boite-essai': JETON });
    expect(bon.statusCode).toBe(200);
    expect(bon.headers['cache-control']).toBe('no-store');
    expect(bon.json()).toMatchObject({ messages: [{ objet: 'Ton code SkanFact : 731046', texte: '731046' }] });
    expect((await lire({ 'x-boite-essai': JETON }, 'personne@exemple.tn')).json()).toMatchObject({ messages: [] });
    await app.close();
  });
});
