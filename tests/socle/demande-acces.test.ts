// Demander l'accès à une entreprise déjà sur SkanFact (1.390.331 ; base 0267 ; serveur/demande-acces.ts). Skander, le
// 17/12/2026 : son père a créé l'entreprise de la famille ; s'il la crée aussi de son côté, il avait un refus qui le croyait
// en faute de frappe, sans chemin. Ce que le serveur tient :
//   - le refus du matricule déjà pris dit le chemin et propose « Demander l'accès » (`bouton`) ;
//   - la demande prévient par e-mail le propriétaire ET ses administrateurs (pas les autres membres) ; celui qui demande
//     n'apprend rien d'eux : sa réponse ne porte ni nom ni adresse ;
//   - accepter invite la personne avec les rôles choisis (l'invitation ordinaire), et elle rejoint la MÊME entreprise ;
//     refuser la prévient, et elle ne peut redemander qu'au bout de trente jours ;
//   - les abus sont bornés : une demande qui attend par personne et par entreprise, cinq par jour et par personne ;
//   - seuls ceux qui gèrent l'équipe voient et traitent les demandes.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import type { Courriel } from '../../serveur/courriel.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { declarerGestesPaie } from '../../serveur/paie/gestes.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { motif, rendre } from '../../textes/index.ts';

const phrase = (cle: string) => rendre(motif(cle), 'fr');

const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const partis: Courriel[] = [];
const base = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
const ctx: Contexte = { ...base, courriel: { envoi: { envoyer: async (c) => { partis.push(c); } }, adresse: () => 'https://app.exemple.tn' } };
const sansRelais: Contexte = { ...base };
let app: FastifyInstance;
let appSansRelais: FastifyInstance;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown, a = app) {
  const r = await a.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() as Record<string, unknown> };
}
let k = 0;
const adresse = (qui: string) => `acces-${qui}${++k}-${Date.now() % 100000}@exemple.tn`;
async function personne(nom: string) {
  const email = adresse((nom.split(' ')[0] ?? 'x').normalize('NFD').toLowerCase().replace(/[^a-z]/g, ''));
  await appeler('POST', '/inscription', undefined, { email, nom, motDePasse: MDP }, appSansRelais);
  const c = await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } }, appSansRelais);
  expect(c.statut, JSON.stringify(c.corps)).toBe(200);
  const jeton = String(c.corps.jeton);
  return { email, nom, jeton };
}
// Un matricule fictif à ce test, bien formé (sept chiffres, une lettre-clé permise).
const matricule = () => `${String(1000000 + Math.floor(Math.random() * 8999999))}${'ABCDEFGHJKLMNPQRSTVWXYZ'[Math.floor(Math.random() * 23)]}/A/M/000`;
const pourQui = (email: string) => partis.filter((c) => c.a === email);

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes(); declarerGestesAchats(); declarerGestesCompta(); declarerGestesPaie();
  app = creerApp(ctx, routesSocle(ctx));
  appSansRelais = creerApp(sansRelais, routesSocle(sansRelais));
  await app.ready(); await appSansRelais.ready();
});
afterAll(async () => { await app.close(); await appSansRelais.close(); await admin.end(); await pool.end(); });

// Le père crée l'entreprise, avec un administrateur (son associée) et une vendeuse.
async function famille() {
  const pere = await personne('Hédi Pere');
  const associee = await personne('Rim Associee');
  const vendeuse = await personne('Sara Vendeuse');
  const mf = matricule();
  const cree = await appeler('POST', '/entreprises', pere.jeton, { raisonSociale: 'Sécurité Ben Amor', matriculeFiscal: mf });
  expect(cree.statut, JSON.stringify(cree.corps)).toBe(201);
  const ent = String(cree.corps.id);
  for (const [p, roles] of [[associee, ['administrateur']], [vendeuse, ['commercial']]] as const) {
    const inv = await appeler('POST', `/entreprises/${ent}/invitations`, pere.jeton, { email: p.email, roles });
    expect(inv.statut, JSON.stringify(inv.corps)).toBe(201);
    const ok = await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv.corps.jeton });
    expect(ok.statut, JSON.stringify(ok.corps)).toBe(200);
  }
  return { pere, associee, vendeuse, mf, ent };
}

describe('demander l\'accès à une entreprise déjà sur SkanFact (0267)', () => {
  it('le fils crée la même entreprise : le refus propose la demande ; le père et son associée sont prévenus, pas la vendeuse ; le fils n\'apprend rien d\'eux', async () => {
    const { pere, associee, vendeuse, mf, ent } = await famille();
    const fils = await personne('Skander Fils');
    const refus = await appeler('POST', '/entreprises', fils.jeton, { raisonSociale: 'Sécurité Ben Amor', matriculeFiscal: mf.replace(/\//g, ' ') });
    expect(refus.statut).toBe(403);
    expect(refus.corps.motif).toBe(phrase('base.entreprise.matricule_pris'));
    expect(String(refus.corps.motif)).toContain('demande l\'accès à la personne qui la gère');
    expect(refus.corps.bouton).toBe('demander_acces');
    expect(refus.corps.champ).toBe('matriculeFiscal');

    partis.length = 0;
    const d = await appeler('POST', '/demandes-acces', fils.jeton, { matriculeFiscal: mf.replace(/\//g, '').toLowerCase() });
    expect(d.statut).toBe(201);
    // Rien de qui gère : ni nom, ni adresse, ni l'entreprise.
    expect(d.corps).toEqual({ ok: true });
    expect(JSON.stringify(d.corps)).not.toContain(pere.email);
    expect(pourQui(pere.email)).toHaveLength(1);
    expect(pourQui(associee.email)).toHaveLength(1);
    expect(pourQui(vendeuse.email)).toEqual([]);
    expect(pourQui(fils.email)).toEqual([]);
    const m = pourQui(pere.email)[0];
    expect(m?.objet).toBe('Skander Fils demande à rejoindre Sécurité Ben Amor sur SkanFact');
    expect(m?.texte).toContain(`Skander Fils (${fils.email})`);
    expect(m?.texte).toContain('https://app.exemple.tn');
    expect(m?.texte).not.toContain(mf);

    // Le père la voit dans son équipe ; la vendeuse, non.
    const equipe = await appeler('GET', `/entreprises/${ent}/equipe`, pere.jeton);
    const demandes = equipe.corps.demandes as { id: string; nom: string; email: string }[];
    expect(demandes.map((x) => [x.nom, x.email])).toEqual([['Skander Fils', fils.email]]);
    expect((await appeler('GET', `/entreprises/${ent}/equipe`, vendeuse.jeton)).corps.demandes).toEqual([]);

    // Une seconde demande attend la première.
    const encore = await appeler('POST', '/demandes-acces', fils.jeton, { matriculeFiscal: mf });
    expect(encore.statut).toBe(403);
    expect(encore.corps.motif).toBe(phrase('base.demande_acces.deja_demandee'));

    // La vendeuse ne peut pas l'accepter.
    const pasElle = await appeler('POST', `/entreprises/${ent}/demandes-acces/${demandes[0]?.id}/accepter`, vendeuse.jeton, { roles: ['administrateur'] });
    expect(pasElle.statut).toBe(403);

    // Le père accepte, comme administrateur : le fils reçoit l'invitation ordinaire, et rejoint LA MÊME entreprise.
    partis.length = 0;
    const ok = await appeler('POST', `/entreprises/${ent}/demandes-acces/${demandes[0]?.id}/accepter`, pere.jeton, { roles: ['administrateur'] });
    expect(ok.statut).toBe(201);
    expect(ok.corps.email).toBe(fils.email);
    const inv = pourQui(fils.email)[0];
    expect(inv?.objet).toBe('Hédi Pere t\'invite à rejoindre Sécurité Ben Amor sur SkanFact');
    const rejoint = await appeler('POST', '/invitations/accepter', fils.jeton, { jeton: ok.corps.jeton });
    expect(rejoint.statut).toBe(200);
    expect(rejoint.corps.entreprise).toBe(ent);
    expect((await appeler('GET', `/entreprises/${ent}/equipe`, pere.jeton)).corps.demandes).toEqual([]);
    // Déjà dans l'équipe : une demande de plus n'a pas de sens.
    const membre = await appeler('POST', '/demandes-acces', fils.jeton, { matriculeFiscal: mf });
    expect(membre.corps.motif).toBe(phrase('base.demande_acces.deja_membre'));
    // Et une demande déjà traitée ne se traite pas deux fois.
    const deux = await appeler('POST', `/entreprises/${ent}/demandes-acces/${demandes[0]?.id}/refuser`, pere.jeton);
    expect(deux.corps.motif).toBe(phrase('base.demande_acces.deja_traitee'));
  });

  it('refusée : celui qui a demandé le sait par e-mail (sans rien de qui gère), et ne redemande pas avant trente jours', async () => {
    const { pere, mf, ent } = await famille();
    const inconnu = await personne('Karim Inconnu');
    expect((await appeler('POST', '/demandes-acces', inconnu.jeton, { matriculeFiscal: mf })).statut).toBe(201);
    const id = ((await appeler('GET', `/entreprises/${ent}/equipe`, pere.jeton)).corps.demandes as { id: string }[])[0]?.id;
    partis.length = 0;
    const r = await appeler('POST', `/entreprises/${ent}/demandes-acces/${id}/refuser`, pere.jeton);
    expect(r.statut).toBe(200);
    expect(r.corps.courriel).toBe(true);
    const m = pourQui(inconnu.email)[0];
    expect(m?.objet).toBe('Ta demande pour rejoindre Sécurité Ben Amor n\'a pas été acceptée');
    expect(m?.texte).not.toContain(pere.email);
    expect(m?.texte).not.toContain('Hédi');
    const encore = await appeler('POST', '/demandes-acces', inconnu.jeton, { matriculeFiscal: mf });
    expect(encore.statut).toBe(403);
    expect(encore.corps.motif).toBe(phrase('base.demande_acces.refusee'));
    // Personne n'est entré.
    const membres = (await appeler('GET', `/entreprises/${ent}/equipe`, pere.jeton)).corps.membres as { email: string }[];
    expect(membres.map((x) => x.email)).not.toContain(inconnu.email);
  });

  it('les abus bornés : cinq demandes par jour et par personne ; un matricule inconnu ou mal formé se dit', async () => {
    const curieux = await personne('Nabil Curieux');
    for (let i = 0; i < 5; i++) {
      const { mf } = await famille();
      expect((await appeler('POST', '/demandes-acces', curieux.jeton, { matriculeFiscal: mf })).statut).toBe(201);
    }
    const { mf } = await famille();
    const sixieme = await appeler('POST', '/demandes-acces', curieux.jeton, { matriculeFiscal: mf });
    expect(sixieme.statut).toBe(403);
    expect(sixieme.corps.motif).toBe(phrase('base.demande_acces.trop_par_jour'));
    const autre = await personne('Lina Autre');
    const inconnu = await appeler('POST', '/demandes-acces', autre.jeton, { matriculeFiscal: matricule() });
    expect(inconnu.corps.motif).toBe(phrase('base.demande_acces.introuvable'));
    const malForme = await appeler('POST', '/demandes-acces', autre.jeton, { matriculeFiscal: '123' });
    expect(malForme.statut).toBe(400);
    expect(malForme.corps.champ).toBe('matriculeFiscal');
    // Sans session, rien.
    expect((await appeler('POST', '/demandes-acces', undefined, { matriculeFiscal: mf })).statut).toBe(401);
  });
});
