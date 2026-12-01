// 1.390.186 — Un fichier joint suit TOUTES les pièces qui le portent : recopier son identifiant dans une fiche que son rôle
// écrit (un client, un dépôt) ne l'ouvre pas tant que la pièce d'origine lui reste fermée. Le refus ne nomme plus le fichier.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesPiecesJointes } from '../../serveur/v10/pieces-jointes.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
type Objet = { collection: string; cle: string; rang: number | null; contenu: Record<string, unknown>; revision: number };
let n = 0;
async function personne(prenom: string) {
  const email = `droits-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton };
}

// Une entreprise avec un peu de tout, et une personne par rôle.
async function entreprise() {
  const proprio = await personne('Nadia');
  const ent = String((await appeler('POST', '/entreprises', proprio.jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
  await appeler('POST', '/moi/code', proprio.jeton, { methode: 'application' });
  const membres: Record<string, { jeton: string }> = {};
  for (const role of ['magasinier', 'comptabilite_interne', 'commercial']) {
    const p = await personne(role);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, proprio.jeton, { email: p.email, roles: [role] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv });
    // La paie demande le code du téléphone.
    if (role === 'paie') await appeler('POST', '/moi/code', p.jeton, { methode: 'application' });
    membres[role] = p;
  }
  const lire = async (jeton: string, depuis = '') => (await appeler('GET', `/entreprises/${ent}/dossier-v10${depuis}`, jeton)).corps as { objets: Objet[]; droits: { cachees: string[]; lectureSeule: string[]; ecrivables: string[]; tout: boolean; responsable: boolean }; marque: string; profil: string; partiel?: boolean };
  const envoyer = (jeton: string, changements: unknown[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
  await lire(proprio.jeton);
  expect((await envoyer(proprio.jeton, [
    { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unitPrice: 21 } },
    { collection: 'employees', cle: 'e1', rang: 0, revision: null, contenu: { id: 'e1', name: 'Sami Trabelsi', cin: '01234567' } },
    { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Ciments de Bizerte' } },
    { collection: '_racine', cle: 'payrollSettings', rang: null, revision: null, contenu: { smig: 528 } },
    { collection: '_racine', cle: 'counters', rang: null, revision: null, contenu: {} },
  ])).statut).toBe(200);
  return { ent, proprio, membres, lire, envoyer };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx), ...routesPiecesJointes()]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

const PDF = (texte: string) => Buffer.from(`%PDF-1.4\n% ${texte}\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`, 'latin1');

describe('1.390.186 — un fichier joint ne s\'ouvre pas en recopiant son identifiant', () => {
  it('le commercial et le magasinier recopient l\'identifiant du contrat d\'un salarié : toujours refusé, sans son nom', async () => {
    const e = await entreprise();
    const deposer = async (jeton: string, nom: string) => {
      const r = await appeler('POST', `/entreprises/${e.ent}/pieces-jointes`, jeton, { nom, contenu: PDF(nom).toString('base64') });
      expect(r.statut, JSON.stringify(r.corps)).toBe(201);
      return r.corps as { name: string; file: string; size: number; date: string };
    };
    const lire = (jeton: string, file: string) => appeler('GET', `/entreprises/${e.ent}/pieces-jointes/${file}`, jeton);
    const contrat = await deposer(e.proprio.jeton, 'Contrat Sami Trabelsi.pdf');
    const etat = await e.lire(e.proprio.jeton);
    const rev = (c: string, k: string) => etat.objets.find((o) => o.collection === c && o.cle === k)?.revision ?? null;
    expect((await e.envoyer(e.proprio.jeton, [
      { collection: 'employees', cle: 'e1', rang: 0, revision: rev('employees', 'e1'), contenu: { id: 'e1', name: 'Sami Trabelsi', cin: '01234567', attachments: [contrat] } },
    ])).statut).toBe(200);
    const commercial = e.membres.commercial?.jeton ?? '', magasinier = e.membres.magasinier?.jeton ?? '';
    // Le commercial range l'identifiant sur une fiche client à lui ; le magasinier, sur un dépôt.
    expect((await e.envoyer(commercial, [{ collection: 'clients', cle: 'c-pj', rang: 0, revision: null, contenu: { id: 'c-pj', name: 'Client PJ', ref: contrat.file } }])).statut).toBe(200);
    expect((await e.envoyer(magasinier, [{ collection: 'depots', cle: 'd-pj', rang: 0, revision: null, contenu: { id: 'd-pj', nom: 'Dépôt PJ', ref: contrat.file } }])).statut).toBe(200);
    for (const qui of [commercial, magasinier]) {
      const r = await lire(qui, contrat.file);
      expect(r.statut).toBe(403);
      expect(r.corps.contenu).toBeUndefined();
      // Le refus ne nomme pas le fichier à qui ne doit pas le lire.
      expect(String(r.corps.motif)).not.toContain('Sami');
      expect(String(r.corps.motif)).toContain('Ce fichier est joint à une pièce que ton rôle ne lit pas');
    }
    // Le propriétaire l'ouvre toujours.
    expect((await lire(e.proprio.jeton, contrat.file)).statut).toBe(200);
  });
});
