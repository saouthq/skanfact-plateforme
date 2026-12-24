// (1.390.420) La liasse en fichiers, par l'API : ce que le serveur lit dans les livres pour la calculer.
//   - deux années de livres validés donnent les cinq fichiers ; un brouillard, un exercice d'avant absent ou pas reporté, un compte sans
//     ligne, une fiche incomplète les empêchent, et chaque refus dit quoi faire ;
//   - un achat contre-passé n'est pas un investissement ; un compte 28 général se partage par les fiches des biens ;
//   - le nom que le cabinet donne à un compte vaut pour lui comme pour son client : une même ligne des deux côtés ;
//   - qui la prépare : le propriétaire, et au cabinet l'associé ; une voisine n'en lit rien.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { routesAchats } from '../../serveur/achats/routes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { fichiersDeLaLiasse } from '../../serveur/compta/liasse.ts';
import { routesCompta } from '../../serveur/compta/routes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function bien(methode: 'POST' | 'PUT', url: string, jeton: string, corps: unknown): Promise<Record<string, unknown>> {
  const r = await appeler(methode, url, jeton, corps);
  expect(r.statut, `${url} ${JSON.stringify(r.corps)}`).toBeLessThan(300);
  return r.corps;
}
async function personne(prefixe: string) {
  const email = `${prefixe}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prefixe, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  return { jeton, utilisateur: String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id) };
}
type Personne = Awaited<ReturnType<typeof personne>>;

let numero = 1_000_000 + Math.floor(Math.random() * 8_000_000);
const CLES = 'ABCDEFGHJKLMNPQRSTVWXYZ';
const matriculeNeuf = (suite = '/A/M/000') => { const n = String(numero++).padStart(7, '0'); return `${n}${CLES[[...n].reduce((s, c, i) => s + Number(c) * (7 - i), 0) % 23]}${suite}`; };
async function dossier(raisonSociale = 'Menuiserie Ben Salah SARL') {
  const client = await personne('client'), associe = await personne('associe');
  const ent = String((await bien('POST', '/entreprises', client.jeton, { raisonSociale, matriculeFiscal: matriculeNeuf() })).id);
  const c = await bien('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Ennour' }), cabinet = String(c.id);
  const mandat = String((await bien('POST', `/entreprises/${ent}/mandat`, client.jeton, { codeCabinet: String(c.code) })).mandat);
  await bien('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe.jeton, {});
  const membre = async (role: string) => {
    const p = await personne(role);
    const id = String((await admin.query(`insert into socle.membre (utilisateur, organisation, roles) values ($1, $2, $3) returning id`, [p.utilisateur, cabinet, [role]])).rows[0].id);
    await bien('PUT', `/cabinets/${cabinet}/mandats/${mandat}/affectations/${id}`, associe.jeton, { role });
    return p;
  };
  return { client, ent, associe, cabinet, membre };
}
type Dossier = Awaited<ReturnType<typeof dossier>>;

type L = [compte: string, montant: string];   // « 500 » au débit, « -500 » au crédit
const lignes = (l: L[]) => l.map(([compte, x]) => (x.startsWith('-') ? { compte, credit: x.slice(1) } : { compte, debit: x }));
const ecriture = (date: string, journal: string, ...l: L[]) => ({ date, journal, piece: `P-${date}`, libelle: `Écriture du ${date}`, lignes: lignes(l) });
const valider = (d: Dossier, ids: string[]) => bien('POST', `/entreprises/${d.ent}/compta/ecritures/valider`, d.associe.jeton, { ids });
async function brouillon(d: Dossier, date: string, ...l: L[]): Promise<string> {
  return String((await bien('POST', `/entreprises/${d.ent}/compta/ecritures`, d.associe.jeton, ecriture(date, 'OD', ...l))).id);
}
async function passer(d: Dossier, date: string, ...l: L[]): Promise<string> { const id = await brouillon(d, date, ...l); await valider(d, [id]); return id; }
const ouvrir = (d: Dossier, annee: number, ...l: L[]) => bien('POST', `/entreprises/${d.ent}/compta/exercices`, d.associe.jeton, { annee, ouverture: lignes(l) });
const fiche = (d: Dossier, contenu: Record<string, unknown>) => bien('PUT', `/cabinets/${d.cabinet}/fiches/${d.ent}`, d.associe.jeton, { contenu, revision: null });

type Ligne = { numero: number; nom: string; total: boolean; valeurs: string[]; comptes: { compte: string; nom: string; montant: string }[] };
type Vue = {
  du: string; au: string; clos: boolean; brouillard: { annee: number; avant: number }; precedent: string; prete: boolean; resultat: string; totalActif: string; totalPassif: string; fluxInexplique: string;
  declarant: { nom: string; matricule: string; activite: string; adresse: string; forme: string | null; manques: string[] };
  formulaires: { code: string; lignes: Ligne[] }[]; orphelins: { compte: string; solde: string }[]; aRepartir: { compte: string; montant: string }[]; negatifs: { code: string }[];
};
const vue = async (d: Dossier, annee: number, p: Personne = d.associe, suite = '') => (await appeler('GET', `/entreprises/${d.ent}/compta/liasse/${annee}${suite}`, p.jeton)).corps as unknown as Vue;
const fichiers = (d: Dossier, annee: number, suite = '', p: Personne = d.associe) => appeler('GET', `/entreprises/${d.ent}/compta/liasse/${annee}/fichiers${suite}`, p.jeton);
const refus = async (d: Dossier, annee: number, suite = '') => { const r = await fichiers(d, annee, suite); return [r.statut, String(r.corps.motif).replace(/[\u202f\u00a0]/g, ' ')]; };
const cases = (v: Vue, formulaire: string, ...numeros: number[]) => numeros.map((n) => v.formulaires.find((f) => f.code === formulaire)?.lignes.find((l) => l.numero === n)?.valeurs);
const ligneDe = (v: Vue, formulaire: string, compte: string) => v.formulaires.find((f) => f.code === formulaire)?.lignes.filter((l) => l.comptes.some((c) => c.compte === compte)).map((l) => l.numero);

// 2024, la première année : 100 000 de capital, un camion, une vente encaissée, un loyer. 2025 s'ouvre sur ses soldes.
const CLOTURE_2024: L[] = [['101', '-100000'], ['224', '30000,500'], ['2824', '-6000,100'], ['532', '84999,500'], ['13', '-8999,900']];
async function deuxAnnees(d: Dossier) {
  await passer(d, '2024-01-02', ['532', '100000'], ['101', '-100000']);
  await passer(d, '2024-02-01', ['224', '30000,500'], ['532', '-30000,500']);
  await passer(d, '2024-06-30', ['532', '18000'], ['707', '-18000']);
  await passer(d, '2024-07-31', ['613', '3000'], ['532', '-3000']);
  await passer(d, '2024-12-31', ['6811', '6000,100'], ['2824', '-6000,100']);
  await ouvrir(d, 2025, ...CLOTURE_2024);
  await passer(d, '2025-05-20', ['532', '12000'], ['706', '-12000']);
  await passer(d, '2025-12-31', ['6811', '6000,100'], ['2824', '-6000,100']);
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes(); declarerGestesAchats(); declarerGestesCompta();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesAchats(ctx), ...routesCompta(ctx), ...routesCabinet(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('la liasse lue dans les livres', () => {
  it('deux années validées donnent les cinq fichiers ; un brouillard de l’une ou de l’autre les empêche', async () => {
    const d = await dossier();
    await fiche(d, { activite: 'Menuiserie', adresse: '12 rue du Lac', ville: 'Tunis' });
    await deuxAnnees(d);
    const v = await vue(d, 2025);
    expect(v).toMatchObject({ du: '2025-01-01', au: '2025-12-31', clos: false, brouillard: { annee: 0, avant: 0 }, precedent: 'livres', prete: true, fluxInexplique: '0.000', orphelins: [], negatifs: [], aRepartir: [] });
    expect(v.declarant).toMatchObject({ nom: 'Menuiserie Ben Salah SARL', activite: 'Menuiserie', adresse: '12 rue du Lac, Tunis', forme: 'SC', manques: [] });
    expect([v.resultat, v.totalActif, v.totalPassif]).toEqual(['5999.900', '114999.800', '114999.800']);
    // Le camion : brut, amorti, net, et le net de l'année d'avant ; la trésorerie ouvre sur la clôture de 2024.
    expect(cases(v, 'F6001', 16)).toEqual([['30000.500', '12000.200', '18000.300', '24000.400']]);
    expect(cases(v, 'F6004', 26, 27)).toEqual([['84999.500', '0.000'], ['96999.500', '84999.500']]);
    const f = (await fichiers(d, 2025, '?acte=1&nature=P')).corps.fichiers as { nom: string; xml: string }[], sept = v.declarant.matricule.slice(0, 8);
    expect(f.map((x) => x.nom)).toEqual(['F6001', 'F6002', 'F6003', 'F6004', 'F6005'].map((c) => `${c}-${sept}-2025.xml`));
    expect(f[0]?.xml).toContain('<lf:F60010016>30000500</lf:F60010016>');
    for (const x of f) expect(x.xml).toMatch(/<lf:ActeDeDepot>1<\/lf:ActeDeDepot>\s*<lf:NatureDepot>P</);
    // Un brouillard ne compte pas dans les chiffres, et empêche les fichiers, l'année d'avant comprise.
    const un = await brouillon(d, '2025-11-05', ['613', '10'], ['532', '-10']);
    expect(await vue(d, 2025)).toMatchObject({ resultat: '5999.900', brouillard: { annee: 1, avant: 0 }, prete: false });
    expect(await refus(d, 2025)).toEqual([403, 'Une écriture de 2025 est encore au brouillard : la liasse ne la compte pas. Valide-la ou supprime-la, puis reprends les fichiers.']);
    await valider(d, [un]);
    expect(await vue(d, 2025)).toMatchObject({ resultat: '5989.900', prete: true });
    await brouillon(d, '2024-11-05', ['613', '10'], ['532', '-10']); await brouillon(d, '2024-11-06', ['613', '10'], ['532', '-10']);
    expect((await vue(d, 2025)).brouillard).toEqual({ annee: 0, avant: 2 });
    expect((await refus(d, 2025))[1]).toBe('2 écritures de 2024 sont encore au brouillard : la liasse ne les compte pas. Valide-les ou supprime-les, puis reprends les fichiers.');
  });

  it('un achat contre-passé n’est pas un investissement ; contre-passé l’année d’après, il en est un, puis son retour', async () => {
    const d = await dossier();
    await deuxAnnees(d);
    await passer(d, '2025-03-01', ['2283', '1500'], ['404', '-1500']);
    const faux = await passer(d, '2025-03-02', ['2283', '700'], ['404', '-700']);
    await bien('POST', `/entreprises/${d.ent}/compta/ecritures/${faux}/contrepasser`, d.associe.jeton, { date: '2025-04-01' });
    expect(cases(await vue(d, 2025), 'F6004', 12, 13)).toEqual([['-1500.000', '-30000.500'], ['0.000', '0.000']]);
    const tard = await passer(d, '2025-12-20', ['2283', '900'], ['404', '-900']);
    await bien('POST', `/entreprises/${d.ent}/compta/ecritures/${tard}/contrepasser`, d.associe.jeton, { date: '2026-01-10' });
    expect(cases(await vue(d, 2025), 'F6004', 12)).toEqual([['-2400.000', '-30000.500']]);
    // Ce que 2026 en lit : la sortie du bien, et rien d'autre de l'année d'avant.
    expect(cases(await vue(d, 2026), 'F6004', 12, 13)).toEqual([['0.000', '-2400.000'], ['900.000', '0.000']]);
  });

  it('un compte 28 pour tous les biens : les fiches le partagent ; ce qu’elles ne disent pas se demande', async () => {
    const d = await dossier();
    await passer(d, '2025-01-02', ['224', '40000'], ['2283', '3000'], ['101', '-60000'], ['532', '17000']);
    const poser = async (compte: string, valeur: string, dotation: string) => {
      const id = String((await bien('POST', `/entreprises/${d.ent}/compta/immobilisations`, d.associe.jeton, { fiche: {
        libelle: `Bien ${compte}`, compte, compteAmort: '28', compteDotation: '6811', dateAcquisition: '2025-01-02', dateMiseEnService: '2025-01-02', valeur, residuelle: '0', tva: '0',
        methode: 'lineaire', duree: '5', tauxDegressif: null, bascule: false, subvention: null, cession: null, origine: { source: '', docId: '', mois: '' } } })).id);
      const r = await bien('POST', `/entreprises/${d.ent}/compta/immobilisations/ecrire`, d.associe.jeton, { annee: 2025, pieces: [{ immobilisation: id, genre: 'dotation', ecriture: ecriture('2025-12-31', 'OD', ['6811', dotation], ['28', `-${dotation}`]) }] });
      return (r.ids as string[])[0] ?? '';
    };
    const camion = await poser('224', '40000', '8000,250'), bureau = await poser('2283', '3000', '600');
    await valider(d, [camion, bureau]);
    const v = await vue(d, 2025);
    expect(v.aRepartir).toEqual([]);
    expect(cases(v, 'F6001', 16, 17).map((x) => x?.[1])).toEqual(['8000.250', '600.000']);
    // Une dotation passée à la main, sans bien : le partage ne tombe plus, et le refus le dit.
    await passer(d, '2025-12-31', ['6811', '50'], ['28', '-50']);
    expect((await vue(d, 2025)).aRepartir).toEqual([{ compte: '28', nom: '', montant: '8650.250' }]);
    expect((await refus(d, 2025))[1]).toBe('Le compte 28 (8 650,250 DT) amortit plusieurs sortes de biens, et les écritures ne disent pas lesquels. Répartis-le sur un compte par sorte de bien (2822, 2823, 2824…), puis reprends les fichiers.');
  });

  it('le nom que le cabinet donne à un compte dit sa ligne, chez lui comme chez son client', async () => {
    const d = await dossier();
    await passer(d, '2025-05-20', ['532', '12000'], ['706', '-12000']);
    for (const p of [d.client, d.associe]) expect([ligneDe(await vue(d, 2025, p), 'F6003', '706'), (await vue(d, 2025, p)).orphelins]).toEqual([[11], []]);
    await fiche(d, { planCabinet: { 706: 'Produits des activités annexes' } });
    for (const p of [d.client, d.associe]) {
      const v = await vue(d, 2025, p);
      expect([ligneDe(v, 'F6003', '706'), v.formulaires[2]?.lignes.find((l) => l.numero === 12)?.comptes]).toEqual([[12], [{ compte: '706', nom: 'Produits des activités annexes', montant: '12000.000' }]]);
    }
    // Seul qui lit ces livres lit ces noms.
    const voisine = await personne('voisine');
    const noms = (p: Personne) => enTantQue(pool, p.utilisateur, async (tx) => (await tx.query('select socle.noms_du_cabinet($1) n', [d.ent])).rows[0]?.n as unknown);
    expect([await noms(d.client), await noms(voisine)]).toEqual([{ 706: 'Produits des activités annexes' }, null]);
  });
});

describe('ce qui empêche les fichiers se dit, et dit quoi faire', () => {
  it('l’année d’avant : absente des livres, puis reprise, puis mal reportée', async () => {
    const d = await dossier();
    await fiche(d, { activite: 'Menuiserie', adresse: 'Tunis' });
    await ouvrir(d, 2025, ...CLOTURE_2024);
    await passer(d, '2025-05-20', ['532', '12000'], ['706', '-12000']);
    expect((await vue(d, 2025)).precedent).toBe('manque');
    expect(await refus(d, 2025)).toEqual([403, 'La liasse de 2025 montre aussi 2024, qui n\'est pas dans les livres. Reprends la balance de 2024, charges et produits compris, puis reprends les fichiers.']);
    // La balance de 2024, d'une écriture, charges et produits compris : les fichiers sortent.
    await passer(d, '2024-12-31', ['101', '-100000'], ['224', '30000,500'], ['2824', '-6000,100'], ['532', '84999,500'], ['707', '-18000'], ['613', '3000'], ['6811', '6000,100']);
    expect((await vue(d, 2025)).precedent).toBe('livres');
    expect((await fichiers(d, 2025)).statut).toBe(200);
    await passer(d, '2024-12-31', ['613', '5'], ['532', '-5']);
    expect((await refus(d, 2025))[1]).toBe('Les soldes d\'ouverture de 2025 ne sont pas ceux de la clôture de 2024, et l\'administration les compare. Corrige les à-nouveaux de 2025, puis reprends les fichiers.');
  });

  it('une année qui court, une année vide, un compte sans ligne, une case négative', async () => {
    const d = await dossier(), an = new Date().getUTCFullYear();
    await fiche(d, { activite: 'Menuiserie', adresse: 'Tunis' });
    expect((await refus(d, an))[1]).toBe(`${an} n'est pas finie : les fichiers de sa liasse se prennent une fois l'exercice terminé. Les chiffres, eux, se lisent déjà.`);
    expect((await refus(d, 2025))[1]).toBe('Aucune écriture validée en 2025 : il n\'y a pas de liasse à déposer.');
    await passer(d, '2025-02-01', ['31', '800'], ['6031', '-800']);
    expect((await refus(d, 2025))[1]).toBe('La ligne « Achats d\'approvisionnements consommés » serait négative (-800,000 DT), et le fichier officiel la refuse. Vérifie les comptes qui la forment.');
    await passer(d, '2025-02-02', ['890', '5,500'], ['532', '-5,500']);
    expect((await vue(d, 2025)).orphelins).toEqual([{ compte: '890', nom: '', solde: '5.500' }]);
    expect((await refus(d, 2025))[1]).toBe('Le compte 890 (5,500 DT) n\'a pas de ligne dans la liasse. Passe son solde sur un compte de la nomenclature, puis reprends les fichiers.');
  });

  it('la fiche : l’activité, l’adresse, la forme, qui se choisit quand rien ne la dit', async () => {
    const d = await dossier('Ben Salah et fils');
    await passer(d, '2025-05-20', ['532', '12000'], ['706', '-12000']);
    expect((await vue(d, 2025)).declarant).toMatchObject({ forme: null, manques: ['activite', 'adresse', 'forme'] });
    expect((await refus(d, 2025))[1]).toBe('Il manque l\'activité de l\'entreprise. Écris-la dans sa fiche.');
    await fiche(d, { activite: 'Menuiserie', adresse: 'Tunis' });
    expect((await refus(d, 2025))[1]).toMatch(/^Il faut la forme juridique de l'entreprise/);
    expect((await refus(d, 2025, '?forme=PP'))[1]).toMatch(/^Il faut la forme juridique de l'entreprise/);   // un matricule de société
    expect((await vue(d, 2025, d.associe, '?forme=SP')).declarant).toMatchObject({ forme: 'SP', manques: [] });
    const f = (await fichiers(d, 2025, '?forme=SP')).corps.fichiers as { xml: string }[];
    expect(f[4]?.xml).toContain('categorie="M" codeformejuridique="SP"');
    // Ce qui ne se lit pas se dit, avec son champ.
    expect((await Promise.all(['?forme=SA', '?acte=3', '?nature=X'].map((s) => fichiers(d, 2025, s)))).map((r) => [r.statut, r.corps.champ])).toEqual([[400, 'forme'], [400, 'acte'], [400, 'nature']]);
    expect((await appeler('GET', `/entreprises/${d.ent}/compta/liasse/20x5`, d.associe.jeton)).corps.champ).toBe('annee');
  });

  it('qui la prépare : le propriétaire et l’associé ; le collaborateur la lit ; une voisine n’en sait rien', async () => {
    const d = await dossier(), collaborateur = await d.membre('revision'), voisine = await personne('voisine');
    await fiche(d, { activite: 'Menuiserie', adresse: 'Tunis' });
    await deuxAnnees(d);
    expect((await fichiers(d, 2025)).statut).toBe(200);
    // Le propriétaire a sa propre fiche : c'est elle qui se lit, et le refus vient d'elle, pas de son rôle.
    expect((await fichiers(d, 2025, '', d.client)).corps.motif).toBe('Il manque l\'activité de l\'entreprise. Écris-la dans sa fiche.');
    expect((await vue(d, 2025, collaborateur)).prete).toBe(true);
    expect((await fichiers(d, 2025, '', collaborateur)).statut).toBe(403);
    await expect(enTantQue(pool, collaborateur.utilisateur, (tx) => fichiersDeLaLiasse(tx, d.ent, 2025, null, { acte: 0, nature: 'D' }))).rejects.toThrow('Ton rôle ne permet pas de préparer la liasse de ce dossier.');
    expect((await fichiers(d, 2025, '', voisine)).statut).toBe(404);
    expect((await appeler('GET', `/entreprises/${d.ent}/compta/liasse/2025`, voisine.jeton)).statut).toBe(404);
  });
});
