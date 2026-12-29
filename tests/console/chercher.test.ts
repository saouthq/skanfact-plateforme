// Trouver n'importe quoi (1.390.474 ; 0321) : un client par son nom, son matricule, son numéro ; une personne par son nom ou son téléphone, tapé comme on
// l'entend ; une demande par son numéro ou son objet ; nos factures à la direction seule (nosfactures.test.ts). Chacun ne trouve que ce que son rôle lit.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { lireTrouvailles, rangDuNom } from '../../serveur/console/chercher.ts';

const MDP = 'Un-bon-mot-de-passe', k = Date.now().toString(36);
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const horloge = new Date();
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
let app: FastifyInstance;
type Obj = Record<string, unknown>;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Obj & { motif?: string } }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const email = `chercher-${prenom}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Cherche`, motDePasse: MDP });
  const c = await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
  const qui = await quiEst(ctx, String(c.corps.jeton));
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const v = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), horloge.getTime()) });
  expect(v.corps.etat, JSON.stringify(v.corps)).toBe('connecte');
  return { id: qui.utilisateur, jeton: String(v.corps.jeton), app: String(c.corps.jeton) };
}
type Chez = { id: string; nom: string; cabinet: boolean };
type Rendu = {
  q: string; clients: { id: string; sorte: string; nom: string; numero: string | null; qui: string | null }[]; total: number;
  personnes: { nom: string; par: string; telephone: string | null; proprietaire: boolean; entreprise: Chez }[]; demandes: { id: string; numero: number; sujet: string; close: boolean; urgente: boolean; entreprise: Chez }[];
  factures: unknown[]; resumes: Record<string, { nom: string; numero: string | null; demandes: number; urgentes: number; telephone: string | null; qui: { nom: string } | null; etat: { etat: string } | null }>;
};
let direction: Awaited<ReturnType<typeof membre>>, support: typeof direction, technique: typeof direction, client: string, entreprise: string, demande: { id: string; numero: number };
const chercher = async (q: string, jeton = support.jeton) => (await appeler('GET', `/console/chercher?q=${encodeURIComponent(q)}`, jeton)).corps as unknown as Rendu;
const nom = `Clinique vétérinaire Éphémère ${k}`;
// Deux numéros à lui : celui de la propriétaire, celui d'une collègue ; chaque essai a les siens, la base est partagée.
const chiffres = String(10_000_000 + (Date.now() % 80_000_000)), autres = String(10_000_000 + ((Date.now() + 7_654_321) % 80_000_000));
beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesConsole(ctx, { veille: null })]);
  await app.ready();
  direction = await membre('Skander', 'direction'); support = await membre('Nour', 'support'); technique = await membre('Anis', 'technique');
  const inscrire = async (qui: string, vrai: string) => {
    const email = `chercher-${qui}-${k}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: vrai, motDePasse: MDP });
    return String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  };
  client = await inscrire('ines', `Inès Hamdi${k}`);
  await inscrire('collegue', `Marwa Collègue${k}`);
  entreprise = String((await appeler('POST', '/entreprises', client, { raisonSociale: nom })).corps.id);
  await admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = now() where email = $1', [`chercher-ines-${k}@exemple.tn`, `+216${chiffres}`]);
  await admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = now() where email = $1', [`chercher-collegue-${k}@exemple.tn`, `+216${autres}`]);
  await admin.query(`insert into socle.membre (utilisateur, entreprise, roles) select id, $2, array['commercial'] from socle.utilisateur where email = $1`, [`chercher-collegue-${k}@exemple.tn`, entreprise]);
  demande = (await admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le, priorite)
    select $1, m.utilisateur, 'application', $2, now(), 'urgente' from socle.membre m where m.entreprise = $1 and 'proprietaire' = any(m.roles) returning id, numero`, [entreprise, `Imprimante détraquée ${k}`])).rows[0];
}, 120_000);
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('la recherche du haut de la console', () => {
  it('un client par son nom, sans accents ni majuscules ; son résumé dit ce que la liste et ses demandes disent', async () => {
    const r = await chercher(`veterinaire ephemere ${k}`);
    expect(r.clients).toMatchObject([{ id: entreprise, sorte: 'entreprise', nom, qui: `Inès Hamdi${k}` }]);
    expect(r.total).toBe(1);
    expect(r.clients[0]?.numero).toMatch(/^E-\d+$/);
    expect(r.resumes[entreprise]).toMatchObject({ nom, numero: r.clients[0]?.numero, demandes: 1, urgentes: 1, etat: { etat: 'essai' }, telephone: `+216${chiffres}`, qui: { nom: `Inès Hamdi${k}` } });
    // Son numéro de client aussi (« E-0104 »), et sa propriétaire : le client, une seule fois.
    expect((await chercher(String(r.clients[0]?.numero))).clients.map((c) => c.id)).toContain(entreprise);
    const parElle = await chercher(`hamdi${k}`);
    expect([parElle.clients.map((c) => c.id), parElle.personnes]).toEqual([[entreprise], []]);
  });

  it('un téléphone, tapé comme on l\'entend : avec des espaces, avec ou sans indicatif ; et qui répond à ce numéro', async () => {
    const aLaTunisienne = `${chiffres.slice(0, 2)} ${chiffres.slice(2, 5)} ${chiffres.slice(5)}`;
    for (const q of [aLaTunisienne, `+216 ${aLaTunisienne}`, `00216${chiffres}`, chiffres]) {
      const r = await chercher(q);
      expect(r.personnes, q).toMatchObject([{ nom: `Inès Hamdi${k}`, par: 'telephone', telephone: `+216${chiffres}`, proprietaire: true, entreprise: { id: entreprise, nom, cabinet: false } }]);
      expect(r.resumes[entreprise]?.nom).toBe(nom);
    }
    // D'une collègue, on apprend qu'elle répond à ce numéro ; son numéro entier ne revient pas (la fiche ne le montre pas).
    expect((await chercher(autres.slice(0, 6))).personnes).toMatchObject([{ nom: `Marwa Collègue${k}`, par: 'telephone', telephone: null, proprietaire: false }]);
    // Par son nom, elle se trouve aussi : elle n'est pas la propriétaire que la ligne du client dit déjà.
    expect((await chercher(`marwa collegue${k}`)).personnes).toMatchObject([{ nom: `Marwa Collègue${k}`, par: 'nom', telephone: null }]);
  });

  it('un numéro qui n\'est pas vérifié, ou trop court, ne trouve personne', async () => {
    expect((await chercher(chiffres.slice(0, 3))).personnes).toEqual([]);
    await admin.query('update socle.utilisateur set telephone_verifie_le = null where email = $1', [`chercher-collegue-${k}@exemple.tn`]);
    expect((await chercher(autres)).personnes).toEqual([]);
    await admin.query('update socle.utilisateur set telephone_verifie_le = now() where email = $1', [`chercher-collegue-${k}@exemple.tn`]);
  });

  it('une demande par son numéro, « S-0012 » ou « 12 », et par les mots de son objet', async () => {
    const ref = `S-${String(demande.numero).padStart(4, '0')}`;
    for (const q of [ref, ref.toLowerCase(), String(demande.numero).padStart(2, '0')]) expect((await chercher(q)).demandes.map((d) => d.id), q).toContain(demande.id);
    expect((await chercher(`detraquee ${k}`)).demandes).toMatchObject([{ id: demande.id, numero: demande.numero, sujet: `Imprimante détraquée ${k}`, close: false, urgente: true, entreprise: { id: entreprise } }]);
  });

  it('chacun ne trouve que ce que son rôle lit : la technique, rien d\'un client ; le support, aucune facture ; un client, la porte', async () => {
    expect((await appeler('GET', `/console/chercher?q=${k}`, technique.jeton)).statut).toBe(403);
    expect((await appeler('GET', `/console/chercher?q=${k}`, client)).statut).toBe(401);
    expect([(await chercher('FAC')).factures, (await chercher('FAC', direction.jeton)).factures]).toEqual([[], expect.any(Array)]);
  });

  it('un seul signe ne cherche rien ; un client rangé avec les tests ne se trouve plus, ni ses gens', async () => {
    expect(await chercher('e')).toMatchObject({ clients: [], total: 0, personnes: [], demandes: [], factures: [], resumes: {} });
    await admin.query('insert into plateforme.organisation_test (entreprise, motif, le, par) values ($1, \'essai\', now(), $2)', [entreprise, direction.id]);
    const r = (await appeler('GET', `/console/entreprises?frais=1&q=${encodeURIComponent(k)}`, support.jeton)).corps;
    expect(r.total).toBe(0);
    expect(await chercher(`ephemere ${k}`)).toMatchObject({ clients: [], personnes: [] });
    expect((await chercher(chiffres)).personnes).toEqual([]);
    await admin.query('delete from plateforme.organisation_test where entreprise = $1', [entreprise]);
  });
});

describe('ranger ce qu\'on a trouvé', () => {
  it('ceux qui commencent par ce qu\'on tape, puis un de leurs mots, puis au milieu d\'un mot ; le reste après', () => {
    expect(['Azur Froid', 'Clinique Azur', 'Lazuréa', 'Froid du Nord'].map((n) => rangDuNom(n, 'azur'))).toEqual([0, 1, 2, 3]);
    expect(rangDuNom('Société « Été »', 'ete')).toBe(1);
  });

  it('ce que la base rend d\'illisible ne compte pas', () => {
    expect(lireTrouvailles(null)).toEqual({ personnes: [], comptes: [], demandes: [], pieces: [] });
    expect(lireTrouvailles({ personnes: [{ nom: 'Inès' }, 3], comptes: [{ id: 'u', nom: 'Inès' }, 'x'], demandes: [{ id: 'd', sujet: 's', numero: '4', entreprise: { id: 'e', nom: 'E' } }], pieces: 'x' })).toEqual({ personnes: [], comptes: [], demandes: [], pieces: [] });
  });
});
