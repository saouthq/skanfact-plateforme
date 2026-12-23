// La paie tenue par le cabinet (brique 43 ; docs/cabinet.md, C31), par l'API. Ce que le serveur
// garantit :
//   - le cabinet lit et écrit les salariés et les bulletins d'un client dans le MÊME dossier que le
//     client, s'il a le mandat de la paie, et seulement ces deux collections ;
//   - chaque bulletin y est recalculé par le moteur du serveur (un millime d'écart : refusé), la paie
//     du serveur le tient, et l'écriture de paie du mois suit ;
//   - qui peut : l'associé ou le collaborateur Paie du cabinet, si le mandat comprend la paie ; le
//     propriétaire ; pas le collaborateur comptable.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { routesAchats } from '../../serveur/achats/routes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { appliquer, type Changement } from '../../serveur/v10/dossier.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { routesCompta } from '../../serveur/compta/routes.ts';
import { declarerGestesPaie } from '../../serveur/paie/gestes.ts';
import { routesPaie } from '../../serveur/paie/routes.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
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
async function appeler(methode: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function personne(prefixe: string) {
  const email = `${prefixe}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prefixe, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  const utilisateur = String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id);
  return { email, jeton, utilisateur };
}
type Personne = Awaited<ReturnType<typeof personne>>;

// Un client et son entreprise ; son cabinet, qui accepte le mandat de comptabilité ; un collaborateur
// et un assistant de saisie à qui le dossier est confié.
async function dossier() {
  const client = await personne('client');
  const ent = String((await appeler('POST', '/entreprises', client.jeton, { raisonSociale: 'Menuiserie Ben Salah' })).corps.id);
  const associe = await personne('associe');
  const c = await appeler('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Ennour' });
  const cabinet = String(c.corps.id);
  const mandat = String((await appeler('POST', `/entreprises/${ent}/mandat`, client.jeton, { codeCabinet: String(c.corps.code) })).corps.mandat);
  await appeler('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe.jeton);
  const membre = async (role: string) => {
    const p = await personne(role);
    const id = String((await admin.query(`insert into socle.membre (utilisateur, organisation, roles) values ($1, $2, $3) returning id`, [p.utilisateur, cabinet, [role]])).rows[0].id);
    await appeler('PUT', `/cabinets/${cabinet}/mandats/${mandat}/affectations/${id}`, associe.jeton, { role });
    return p;
  };
  const collaborateur = await membre('revision');
  const assistant = await membre('saisie');
  return { client, ent, associe, cabinet, mandat, collaborateur, assistant };
}




type Reglages = Record<string, unknown>;
const ecran = ecranDeLaPlateforme('compta.js') as {
  computePayslip: (e: Record<string, unknown>, i: Record<string, unknown>, s: Reglages) => Record<string, unknown>; baremesPaie: (r: Reglages) => Reglages };
// Un nombre non entier part en texte exact, comme le point de contact l'écrit.
const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
const SALARIE = { id: 'sal-1', name: 'Amel Trabelsi', cin: '', cnss: '12345678', position: 'Serveuse', contract: 'cdi', hireDate: '2025-01-01', endDate: '',
  grossSalary: 1250.5, headOfFamily: true, children: 2, method: 'virement', iban: '', notes: '' };
function bulletin(mois: number, calcul?: (c: Record<string, unknown>) => Record<string, unknown>) {
  const saisie = { gross: 1250.5, workedDays: 26, absentDays: 0, bonuses: [{ label: 'Prime de rendement', amount: 100.25, taxable: true }], deductions: [] };
  const computed = ecran.computePayslip(SALARIE, saisie, ecran.baremesPaie({}));
  return { id: `bul-${mois}`, employeeId: 'sal-1', year: 2025, month: mois, ...saisie, computed: calcul ? calcul(computed) : computed,
    paidDate: '', accountId: '', method: 'virement', reference: '', issuedAt: '2025-12-31' };
}
const ecrire = (ent: string, p: Personne, changements: unknown[]) => appeler('POST', `/entreprises/${ent}/paie/dossier`, p.jeton, { changements });
const objet = (collection: string, contenu: { id: string } & Record<string, unknown>) => ({ collection, cle: contenu.id, rang: null, revision: null, contenu: encoder(contenu) });

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes(); declarerGestesAchats(); declarerGestesCompta(); declarerGestesPaie();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesAchats(ctx), ...routesPaie(ctx), ...routesCompta(ctx), ...routesCabinet(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('la paie tenue par le cabinet', () => {
  it('avec le mandat de la paie, l\'associé tient les salariés et les bulletins du client : recalculés au serveur, écrits au livre ; sans lui, rien', async () => {
    const d = await dossier();
    // Le mandat par défaut ne comprend pas la paie : ni lire, ni écrire.
    expect((await appeler('GET', `/entreprises/${d.ent}/paie/dossier`, d.associe.jeton)).statut).toBe(403);
    // La porte le dit (et la base refuserait aussi : voir le test suivant).
    expect((await ecrire(d.ent, d.associe, [objet('employees', SALARIE)])).corps.motif)
      .toBe('Le mandat de ton cabinet ne comprend pas la paie : seul le propriétaire de l\'entreprise peut l\'ouvrir (ici, tenir les fiches des salariés et établir leurs bulletins).');
    expect((await appeler('PUT', `/entreprises/${d.ent}/mandat/perimetre`, d.client.jeton, { perimetre: ['comptabilite', 'paie'] })).statut).toBe(200);
    // Seulement les salariés et les bulletins.
    expect((await ecrire(d.ent, d.associe, [{ ...objet('documents', { id: 'f-1' }) }])).statut).toBe(400);
    // Un bulletin dont un montant ne tombe pas juste : refusé, et rien n'est écrit.
    const faux = await ecrire(d.ent, d.associe, [objet('employees', SALARIE), objet('payslips', bulletin(3, (c) => ({ ...c, net: Number(c.net) + 0.001 })))]);
    expect(faux.statut).toBe(403);
    expect(String(faux.corps.motif)).toMatch(/Amel Trabelsi/);
    expect((await appeler('GET', `/entreprises/${d.ent}/paie/dossier`, d.associe.jeton)).corps.objets).toEqual([]);
    // Juste : le salarié et son bulletin entrent, la paie du serveur les tient.
    const r = await ecrire(d.ent, d.associe, [objet('employees', SALARIE), objet('payslips', bulletin(3))]);
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const lus = (await appeler('GET', `/entreprises/${d.ent}/paie/dossier`, d.associe.jeton)).corps.objets as { collection: string; cle: string; revision: number }[];
    expect(lus.map((o) => [o.collection, o.cle, o.revision])).toEqual([['employees', 'sal-1', 1], ['payslips', 'bul-3', 1]]);
    const bulletins = (await appeler('GET', `/entreprises/${d.ent}/paie/bulletins?annee=2025`, d.associe.jeton)).corps.lignes as { mois: number; net: string }[];
    expect(bulletins.map((b) => b.mois)).toEqual([3]);
    expect(bulletins[0]?.net).toBe(Number(bulletin(3).computed.net).toFixed(3));
    // L'écriture de paie du mois suit, au journal de la paie.
    const ecritures = (await appeler('GET', `/entreprises/${d.ent}/compta/ecritures?limite=500`, d.associe.jeton)).corps.ecritures as { journal: string; date: string }[];
    expect(ecritures.filter((e) => e.journal === 'PAIE').map((e) => e.date)).toEqual(['2025-03-31']);
    // Le client voit le même dossier : une seule paie.
    const client = (await appeler('GET', `/entreprises/${d.ent}/dossier-v10`, d.client.jeton)).corps.objets as { collection: string; cle: string }[];
    expect(client.filter((o) => ['employees', 'payslips'].includes(o.collection)).map((o) => o.cle).sort()).toEqual(['bul-3', 'sal-1']);
    // (1.67.0) Les réglages de paie que le SkanFact du client écrit à la racine de son dossier : le cabinet les lit avec la
    // paie ; il ne les écrit pas.
    const reglages = { accidentRate: 2.5, tfpRate: 1, regimesContrat: { civp: { cnssEmployer: 0 } } };
    expect((await appeler('POST', `/entreprises/${d.ent}/dossier-v10`, d.client.jeton,
      { changements: [{ collection: '_racine', cle: 'payrollSettings', rang: null, revision: null, contenu: encoder(reglages) }] })).statut).toBe(200);
    const avecReglages = (await appeler('GET', `/entreprises/${d.ent}/paie/dossier`, d.associe.jeton)).corps.objets as { collection: string; cle: string; contenu: unknown }[];
    expect(avecReglages.map((o) => `${o.collection}/${o.cle}`)).toEqual(['_racine/payrollSettings', 'employees/sal-1', 'payslips/bul-3']);
    expect(avecReglages[0]?.contenu).toEqual(encoder(reglages));
    expect((await ecrire(d.ent, d.associe, [{ collection: '_racine', cle: 'payrollSettings', rang: null, revision: 1, contenu: { tfpRate: 2 } }])).statut).toBe(400);
    // (1.69.0) Les congés que le client saisit : le cabinet les lit avec la paie, sans les écrire ; son pointage, il le
    // tient (le lit et l'écrit), comme les salariés et les bulletins.
    const conge = { id: 'l1', employeeId: 'sal-1', kind: 'sans-solde', from: '2025-03-10', to: '2025-03-11' };
    expect((await appeler('POST', `/entreprises/${d.ent}/dossier-v10`, d.client.jeton,
      { changements: [{ collection: 'leaves', cle: 'l1', rang: null, revision: null, contenu: conge }] })).statut).toBe(200);
    const pointage = { id: 'ts1', employeeId: 'sal-1', year: 2025, month: 3, jours: { 12: 'A' }, hs: { 25: 6 } };
    expect((await ecrire(d.ent, d.associe, [{ collection: 'timesheets', cle: 'ts1', rang: null, revision: null, contenu: pointage }])).statut).toBe(200);
    const avecPointage = (await appeler('GET', `/entreprises/${d.ent}/paie/dossier`, d.associe.jeton)).corps.objets as { collection: string; cle: string; contenu: unknown }[];
    expect(avecPointage.map((o) => `${o.collection}/${o.cle}`)).toEqual(['_racine/payrollSettings', 'employees/sal-1', 'leaves/l1', 'payslips/bul-3', 'timesheets/ts1']);
    expect(avecPointage.find((o) => o.collection === 'timesheets')?.contenu).toEqual(pointage);
    // (1.70.0) Ses congés, il ne les écrit pas : la porte le dit, avant que la base ne le refuse.
    const congeRefuse = await ecrire(d.ent, d.associe, [{ collection: 'leaves', cle: 'l2', rang: null, revision: null, contenu: conge }]);
    expect(congeRefuse.statut).toBe(403);
    expect(congeRefuse.corps.motif).toBe('Les congés d\'un client sur SkanFact se saisissent dans son SkanFact : son cabinet les lit, et ne les écrit que dans un dossier qu\'il tient.');
    // (1.71.0) Ses avances, de même : le cabinet les lit avec la paie (un bulletin nouveau en retient l'échéance), et ne les
    // écrit pas — c'est le client qui verse l'argent. La porte le dit.
    const avance = { id: 'a1', employeeId: 'sal-1', date: '2025-03-05', amount: 600.75, monthly: 200.25, method: 'virement', note: '' };
    expect((await appeler('POST', `/entreprises/${d.ent}/dossier-v10`, d.client.jeton,
      { changements: [{ collection: 'advances', cle: 'a1', rang: null, revision: null, contenu: encoder(avance) }] })).statut).toBe(200);
    expect(((await appeler('GET', `/entreprises/${d.ent}/paie/dossier`, d.associe.jeton)).corps.objets as { collection: string; contenu: unknown }[])
      .filter((o) => o.collection === 'advances').map((o) => o.contenu)).toEqual([encoder(avance)]);
    const avanceRefusee = await ecrire(d.ent, d.associe, [{ collection: 'advances', cle: 'a1', rang: null, revision: 1, contenu: encoder({ ...avance, amount: 900 }) }]);
    expect(avanceRefusee.statut).toBe(403);
    expect(avanceRefusee.corps.motif).toBe('Les avances d\'un client sur SkanFact se saisissent dans son SkanFact (c\'est lui qui verse l\'argent) : son cabinet les lit, en retient l\'échéance sur les bulletins, et ne les écrit que dans un dossier qu\'il tient.');
    // Le client voit le pointage que le cabinet a tenu : un seul dossier.
    const vuDuClient = (await appeler('GET', `/entreprises/${d.ent}/dossier-v10`, d.client.jeton)).corps.objets as { collection: string; cle: string }[];
    expect(vuDuClient.filter((o) => o.collection === 'timesheets').map((o) => o.cle)).toEqual(['ts1']);
  });

  it('(1.246.0) le paramétrage de la paie : qui l\'a réglé et quand, écrit par le serveur quand il change ; copié d\'un autre dossier du portefeuille, jamais d\'un étranger', async () => {
    const d = await dossier();
    const fiche = async () => (await appeler('GET', `/cabinets/${d.cabinet}/fiches`, d.associe.jeton)).corps.fiches as { entreprise: string; contenu: { paie?: Record<string, unknown> }; revision: number }[];
    const poser = (ent: string, contenu: unknown, revision: number | null) => appeler('PUT', `/cabinets/${d.cabinet}/fiches/${ent}`, d.associe.jeton, { contenu, revision });
    // Ce que le poste prétend (« réglé par Personne en 2001 ») est remplacé par la personne et l'instant du serveur.
    const r1 = await poser(d.ent, { paie: { regimesContrat: {}, tfpRate: '1', regle: { le: '2001-01-01T00:00:00.000Z', par: 'Personne' } } }, null);
    expect(r1.statut).toBe(200);
    const regle1 = (r1.corps.paieRegle as { le: string; par: string });
    expect(regle1.par).toBe('associe');
    expect(Date.now() - Date.parse(regle1.le)).toBeLessThan(60_000);
    expect((await fiche()).find((f) => f.entreprise === d.ent)?.contenu.paie?.regle).toEqual(regle1);
    // Une fiche réécrite sans changer la paie garde le réglage d'avant (et ne dit pas « réglé à l'instant »).
    const r2 = await poser(d.ent, { email: 'sarra@exemple.tn', paie: { regimesContrat: {}, tfpRate: '1', regle: { le: '2030-01-01T00:00:00.000Z', par: 'Moi' } } }, 1);
    expect(r2.corps.paieRegle).toEqual(regle1);
    // (Vérification du Cabinet) Un changement des SEULS taux par contrat est un changement de la paie : il se date et se signe.
    await admin.query(`update cabinet.fiche set contenu = jsonb_set(contenu, '{paie,regle,le}', '"2001-01-01T00:00:00.000Z"') where cabinet = $1 and entreprise = $2`, [d.cabinet, d.ent]);
    const r2b = await poser(d.ent, { email: 'sarra@exemple.tn', paie: { regimesContrat: { cdd: { cnssEmployer: '11.57' } }, tfpRate: '1', regle: { le: '2001-01-01T00:00:00.000Z', par: 'associe' } } }, 2);
    expect(r2b.statut, JSON.stringify(r2b.corps)).toBe(200);
    expect(Date.now() - Date.parse((r2b.corps.paieRegle as { le: string }).le)).toBeLessThan(60_000);
    // Un autre dossier du même cabinet : la copie dit d'où elle vient, sous son nom.
    const client2 = await personne('client2');
    const ent2 = String((await appeler('POST', '/entreprises', client2.jeton, { raisonSociale: 'Garage Ennasr' })).corps.id);
    const code = String((await admin.query('select code_cabinet from socle.organisation where id = $1', [d.cabinet])).rows[0].code_cabinet);
    const mandat2 = String((await appeler('POST', `/entreprises/${ent2}/mandat`, client2.jeton, { codeCabinet: code })).corps.mandat);
    await appeler('POST', `/cabinets/${d.cabinet}/mandats/${mandat2}/accepter`, d.associe.jeton);
    const r3 = await poser(ent2, { paie: { regimesContrat: {}, tfpRate: '1', copieDe: d.ent } }, null);
    expect(r3.statut).toBe(200);
    expect(r3.corps.paieRegle).toEqual(expect.objectContaining({ par: 'associe', copieDe: 'Menuiserie Ben Salah' }));
    expect((await fiche()).find((f) => f.entreprise === ent2)?.contenu.paie).not.toHaveProperty('copieDe');
    // Copier de soi-même, ou d'une entreprise hors du portefeuille : refusé, rien d'écrit.
    expect((await poser(ent2, { paie: { regimesContrat: {}, tfpRate: '2', copieDe: ent2 } }, 1)).corps).toEqual(expect.objectContaining({ champ: 'copieDe' }));
    const ailleurs = String((await appeler('POST', '/entreprises', client2.jeton, { raisonSociale: 'Ailleurs' })).corps.id);
    expect((await poser(ent2, { paie: { regimesContrat: {}, tfpRate: '2', copieDe: ailleurs } }, 1)).statut).toBe(400);
    expect((await fiche()).find((f) => f.entreprise === ent2)?.revision).toBe(1);
  });

  it('le préavis et l\'indemnité de licenciement d\'un dossier se règlent comme dans l\'entreprise (CALCP-6)', async () => {
    const d = await dossier();
    const poser = (contenu: unknown, revision: number | null) => appeler('PUT', `/cabinets/${d.cabinet}/fiches/${d.ent}`, d.associe.jeton, { contenu, revision });
    const r = await poser({ paie: { regimesContrat: {}, preavisJours: '30', indemniteJoursParAn: '2.5' } }, null);
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const fiches = (await appeler('GET', `/cabinets/${d.cabinet}/fiches`, d.associe.jeton)).corps.fiches as { entreprise: string; contenu: { paie?: Record<string, unknown> } }[];
    expect(fiches.find((f) => f.entreprise === d.ent)?.contenu.paie).toEqual(expect.objectContaining({ preavisJours: '30', indemniteJoursParAn: '2.5' }));
    expect((await poser({ paie: { regimesContrat: {}, indemniteJoursParAn: '400' } }, 1)).statut).toBe(400);
  });

  it('(1.244.0) la paie de tous mes dossiers : une ligne par dossier dont je fais la paie, ses bulletins étape par étape ; un dossier sans la paie au mandat n\'y est pas, ni pour un collaborateur comptable', async () => {
    const d = await dossier();
    const lire = (p: Personne, mois = '2025-03') => appeler('GET', `/cabinets/${d.cabinet}/paie?mois=${mois}`, p.jeton);
    // Le mandat ne comprend pas la paie : le dossier n'y est pas.
    expect((await lire(d.associe)).corps).toEqual({ mois: '2025-03', dossiers: [] });
    expect((await appeler('PUT', `/entreprises/${d.ent}/mandat/perimetre`, d.client.jeton, { perimetre: ['comptabilite', 'paie'] })).statut).toBe(200);
    // Un salarié, deux bulletins (mars et avril), le pointage de mars ; le bulletin de mars envoyé pour accord, approuvé et payé.
    expect((await ecrire(d.ent, d.associe, [objet('employees', SALARIE), objet('payslips', { ...bulletin(3), pourAccordLe: '2025-03-28', bonAPayerLe: '2025-03-29', paidDate: '2025-03-31' }),
      objet('payslips', bulletin(4)), { collection: 'timesheets', cle: 'ts1', rang: null, revision: null, contenu: { id: 'ts1', employeeId: 'sal-1', year: 2025, month: 3, jours: {} } }])).statut).toBe(200);
    const r = await lire(d.associe);
    expect(r.statut).toBe(200);
    expect(r.corps.dossiers).toEqual([{ entreprise: d.ent, nom: 'Menuiserie Ben Salah', tenu: false, mode: null,
      salaries: 1, pointes: 1, bulletins: 1, envoyes: 1, approuves: 1, verifies: 0, valides: 0, remis: 0, payes: 1 }]);
    // Un autre mois ne compte que les siens : avril, sans pointage ; juin, rien (le salarié est encore en poste).
    expect((await lire(d.associe, '2025-04')).corps.dossiers).toEqual([expect.objectContaining({ salaries: 1, pointes: 0, bulletins: 1, envoyes: 0, payes: 0 })]);
    expect((await lire(d.associe, '2025-06')).corps.dossiers).toEqual([expect.objectContaining({ salaries: 1, bulletins: 0 })]);
    // Un salarié entré après le mois n'y compte pas.
    expect((await lire(d.associe, '2024-12')).corps.dossiers).toEqual([expect.objectContaining({ salaries: 0, bulletins: 0 })]);
    // Le collaborateur comptable du dossier ne fait pas la paie : rien.
    expect((await lire(d.collaborateur)).corps.dossiers).toEqual([]);
    // Un mois mal écrit : refusé, et dit.
    const faux = await lire(d.associe, '2025-13');
    expect(faux.statut).toBe(400);
    expect(faux.corps.champ).toBe('mois');
    // Qui n'est pas du cabinet n'apprend même pas qu'il existe.
    expect((await lire(d.client)).statut).toBe(404);
  });

  it('dans la base, le cabinet ne lit du dossier v10 du client que son plan et, sous un mandat de paie, sa paie ; le client lit tout', async () => {
    const d = await dossier();
    // Le dossier v10 du client : son plan, un client, une facture, les réglages de sa société, un salarié.
    const poser = async (collection: string, cle: string, contenu: unknown) => admin.query(
      `insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, $2, $3, $4)`, [d.ent, collection, cle, JSON.stringify(contenu)]);
    await admin.query('delete from socle.dossier_v10 where entreprise = $1', [d.ent]);
    await poser('_racine', 'chartAccounts', []);
    await poser('_racine', 'company', { name: 'Menuiserie Ben Salah', iban: 'TN59 1000 6035 1835 9847 8831' });
    await poser('accounts', 'bq1', { id: 'bq1', kind: 'banque' });
    await poser('clients', 'c1', { id: 'c1', name: 'Hôtel du Lac', email: 'achats@hotel.tn' });
    await poser('documents', 'f1', { id: 'f1', number: 'FAC-1' });
    await poser('employees', 'sal-1', { id: 'sal-1', name: 'Amel Trabelsi' });
    // (1.67.0) Ses réglages de paie : lus du cabinet sous un mandat de paie seulement, et jamais écrits.
    await poser('_racine', 'payrollSettings', { accidentRate: 2, tfpRate: 1 });
    // (1.69.0) Ses congés (lus sous un mandat de paie, jamais écrits) et son pointage (tenu sous un mandat de paie).
    await poser('leaves', 'l1', { id: 'l1', employeeId: 'sal-1', kind: 'sans-solde', from: '2025-03-10', to: '2025-03-11' });
    await poser('timesheets', 'ts1', { id: 'ts1', employeeId: 'sal-1', year: 2025, month: 3, jours: {}, hs: {} });
    // (1.71.0) Ses avances : lues sous un mandat de paie, jamais écrites (depuis 0035, le cabinet pouvait les écrire).
    await poser('advances', 'a1', { id: 'a1', employeeId: 'sal-1', date: '2025-03-05', amount: 600 });
    const lu = async (p: Personne) => (await enTantQue(pool, p.utilisateur, (tx) => tx.query('select collection, cle from socle.dossier_v10 where entreprise = $1', [d.ent])))
      .rows.map((r) => `${r.collection}/${r.cle}`).sort();  // l'ordre de JavaScript : la collation de la base varie d'un poste à l'autre
    const PLAN = ['_racine/chartAccounts', 'accounts/bq1', 'clients/c1'];
    // Le mandat de comptabilité : le plan seulement ; ni les pièces, ni la société, ni la paie.
    expect(await lu(d.associe)).toEqual(PLAN);
    expect(await lu(d.collaborateur)).toEqual(PLAN);
    // Rien ne s'écrit hors de ce qu'il lit.
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `update socle.dossier_v10 set contenu = '{"id":"f1","number":"FAC-9"}' where entreprise = $1 and collection = 'documents'`, [d.ent]))).resolves.toMatchObject({ rowCount: 0 });
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, 'documents', 'f2', '{}')`, [d.ent]))).rejects.toThrow(/row-level security/);
    // Sous un mandat qui comprend la paie : la paie aussi.
    expect((await appeler('PUT', `/entreprises/${d.ent}/mandat/perimetre`, d.client.jeton, { perimetre: ['comptabilite', 'paie'] })).statut).toBe(200);
    expect(await lu(d.associe)).toEqual(['_racine/chartAccounts', '_racine/payrollSettings', 'accounts/bq1', 'advances/a1', 'clients/c1', 'employees/sal-1', 'leaves/l1', 'timesheets/ts1']);
    // Le pointage, il le tient : il le modifie, il en ajoute ; les congés, il ne les modifie ni ne les efface ni n'en ajoute.
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `update socle.dossier_v10 set contenu = '{"id":"ts1","jours":{"12":"A"}}' where entreprise = $1 and collection = 'timesheets'`, [d.ent]))).resolves.toMatchObject({ rowCount: 1 });
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, 'timesheets', 'ts2', '{}')`, [d.ent]))).resolves.toMatchObject({ rowCount: 1 });
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `update socle.dossier_v10 set contenu = '{"id":"l1","kind":"conges"}' where entreprise = $1 and collection = 'leaves'`, [d.ent]))).resolves.toMatchObject({ rowCount: 0 });
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `delete from socle.dossier_v10 where entreprise = $1 and collection = 'leaves'`, [d.ent]))).resolves.toMatchObject({ rowCount: 0 });
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, 'leaves', 'l2', '{}')`, [d.ent]))).rejects.toThrow(/row-level security/);
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `update socle.dossier_v10 set contenu = '{"tfpRate":2}' where entreprise = $1 and collection = '_racine' and cle = 'payrollSettings'`, [d.ent]))).resolves.toMatchObject({ rowCount: 0 });
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `delete from socle.dossier_v10 where entreprise = $1 and collection = '_racine' and cle = 'payrollSettings'`, [d.ent]))).resolves.toMatchObject({ rowCount: 0 });
    // (1.71.0) Les avances non plus : ni modifiées, ni effacées, ni ajoutées.
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `update socle.dossier_v10 set contenu = '{"id":"a1","amount":6000}' where entreprise = $1 and collection = 'advances'`, [d.ent]))).resolves.toMatchObject({ rowCount: 0 });
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `delete from socle.dossier_v10 where entreprise = $1 and collection = 'advances'`, [d.ent]))).resolves.toMatchObject({ rowCount: 0 });
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(
      `insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, 'advances', 'a2', '{}')`, [d.ent]))).rejects.toThrow(/row-level security/);
    // Le client lit tout.
    expect(await lu(d.client)).toEqual(['_racine/chartAccounts', '_racine/company', '_racine/payrollSettings', 'accounts/bq1', 'advances/a1', 'clients/c1', 'documents/f1', 'employees/sal-1', 'leaves/l1', 'timesheets/ts1', 'timesheets/ts2']);
  });

  it('(1.70.0) les congés d\'un dossier tenu : le cabinet qui le tient les saisit, les corrige et les retire ; un autre cabinet n\'y touche pas', async () => {
    const associe = await personne('associe');
    const cabinet = String((await appeler('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Ennour' })).corps.id);
    const garage = String((await appeler('POST', `/cabinets/${cabinet}/dossiers`, associe.jeton, { raisonSociale: 'Garage du Port' })).corps.entreprise);
    const conge = { id: 'l1', employeeId: 'sal-1', kind: 'conges', from: '2025-03-10', to: '2025-03-14', paid: null, note: 'Congé annuel' };
    const r = await ecrire(garage, associe, [objet('employees', SALARIE), { collection: 'leaves', cle: 'l1', rang: null, revision: null, contenu: conge }]);
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    type Lu = { collection: string; cle: string; revision: number; contenu: unknown };
    const conges = async (p: Personne) => ((await appeler('GET', `/entreprises/${garage}/paie/dossier`, p.jeton)).corps.objets as Lu[])
      .filter((o) => o.collection === 'leaves').map((o) => [o.cle, o.revision, o.contenu]);
    expect(await conges(associe)).toEqual([['l1', 1, conge]]);
    // Il le corrige (une maladie, pas un congé), puis le retire.
    expect((await ecrire(garage, associe, [{ collection: 'leaves', cle: 'l1', rang: null, revision: 1, contenu: { ...conge, kind: 'maladie' } }])).statut).toBe(200);
    expect(await conges(associe)).toEqual([['l1', 2, { ...conge, kind: 'maladie' }]]);
    expect((await ecrire(garage, associe, [{ collection: 'leaves', cle: 'l1', rang: null, revision: 2, contenu: null }])).statut).toBe(200);
    expect(await conges(associe)).toEqual([]);
    // Dans la base aussi : le cabinet qui tient le dossier y écrit ses congés.
    await expect(enTantQue(pool, associe.utilisateur, (tx) => tx.query(
      `insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, 'leaves', 'l2', '{"id":"l2"}')`, [garage]))).resolves.toMatchObject({ rowCount: 1 });
    // Un autre cabinet : ni la porte (le dossier lui est inconnu), ni la base ; il ne les lit même pas.
    const voisin = await personne('voisin');
    const c = await appeler('POST', '/cabinets', voisin.jeton, { nom: 'Cabinet Voisin' });
    expect(c.statut).toBe(201);
    expect((await ecrire(garage, voisin, [{ collection: 'leaves', cle: 'l9', rang: null, revision: null, contenu: conge }])).statut).toBe(404);
    await expect(enTantQue(pool, voisin.utilisateur, (tx) => tx.query(
      `insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, 'leaves', 'l9', '{}')`, [garage]))).rejects.toThrow(/row-level security/);
    expect((await enTantQue(pool, voisin.utilisateur, (tx) => tx.query(`select cle from socle.dossier_v10 where entreprise = $1`, [garage]))).rows).toEqual([]);
    // Même sous un mandat de paie sur ce dossier (posé ici à la main : un dossier tenu n'en donne qu'au cabinet qui le
    // tient), le voisin lit ses congés sans les écrire : seul le cabinet qui TIENT le dossier les écrit.
    // (0235 : la base refuse un second mandat en cours ; il se pose ici règles coupées, pour éprouver la défense d'après.)
    await admin.query('set session_replication_role = replica');
    await admin.query(`insert into socle.mandat (cabinet, entreprise, accorde_par, debut, perimetre, statut) values ($1, $2, $3, current_date, array['paie'], 'actif')`,
      [String(c.corps.id), garage, voisin.utilisateur]);
    await admin.query('set session_replication_role = origin');
    expect((await enTantQue(pool, voisin.utilisateur, (tx) => tx.query(`select cle from socle.dossier_v10 where entreprise = $1 and collection = 'leaves'`, [garage]))).rows)
      .toEqual([{ cle: 'l2' }]);
    expect((await ecrire(garage, voisin, [{ collection: 'leaves', cle: 'l9', rang: null, revision: null, contenu: conge }])).corps.motif)
      .toBe('Les congés d\'un client sur SkanFact se saisissent dans son SkanFact : son cabinet les lit, et ne les écrit que dans un dossier qu\'il tient.');
    await expect(enTantQue(pool, voisin.utilisateur, (tx) => tx.query(
      `insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, 'leaves', 'l9', '{}')`, [garage]))).rejects.toThrow(/row-level security/);
    await expect(enTantQue(pool, voisin.utilisateur, (tx) => tx.query(
      `delete from socle.dossier_v10 where entreprise = $1 and collection = 'leaves'`, [garage]))).resolves.toMatchObject({ rowCount: 0 });
  });

  it('(1.71.0) les avances d\'un dossier tenu : le cabinet qui le tient les saisit, leur versement s\'écrit, un bulletin les retient ; un autre cabinet n\'y touche pas', async () => {
    const associe = await personne('associe');
    const cabinet = String((await appeler('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Ennour' })).corps.id);
    const garage = String((await appeler('POST', `/cabinets/${cabinet}/dossiers`, associe.jeton, { raisonSociale: 'Garage du Port' })).corps.entreprise);
    expect((await appeler('POST', `/entreprises/${garage}/compta/exercices`, associe.jeton, { annee: 2025, ouverture: [] })).statut).toBe(201);
    const avance = { id: 'a1', employeeId: 'sal-1', date: '2025-03-05', amount: 600.75, monthly: 200.25, method: 'virement', note: 'Rentrée' };
    const r = await ecrire(garage, associe, [objet('employees', SALARIE), objet('advances', avance)]);
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    type Lu = { collection: string; cle: string; revision: number; contenu: unknown };
    const avances = async (p: Personne) => ((await appeler('GET', `/entreprises/${garage}/paie/dossier`, p.jeton)).corps.objets as Lu[])
      .filter((o) => o.collection === 'advances').map((o) => [o.cle, o.revision, o.contenu]);
    expect(await avances(associe)).toEqual([['a1', 1, encoder(avance)]]);
    // Le versement s'écrit le jour même : le compte du personnel au débit, la banque au crédit (un virement).
    type Ligne = { compte: string; debit: string; credit: string };
    const versements = async () => ((await appeler('GET', `/entreprises/${garage}/compta/ecritures?limite=500`, associe.jeton)).corps.ecritures as { journal: string; date: string; lignes: Ligne[] }[])
      .filter((e) => e.journal !== 'PAIE').map((e) => `${e.journal} ${e.date} ${e.lignes.map((l) => `${l.compte} ${l.debit} ${l.credit}`).join(' | ')}`);
    expect(await versements()).toEqual(['BQ 2025-03-05 425 600.750 0.000 | 532 0.000 600.750']);
    // Versée en espèces, corrigée : elle sort de la caisse.
    expect((await ecrire(garage, associe, [{ collection: 'advances', cle: 'a1', rang: null, revision: 1, contenu: encoder({ ...avance, method: 'especes' }) }])).statut).toBe(200);
    expect(await versements()).toEqual(['CA 2025-03-05 425 600.750 0.000 | 54 0.000 600.750']);
    // Le bulletin de mars en retient l'échéance : accepté, recalculé au serveur.
    const saisie = { gross: 1250.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [{ label: 'Remboursement d\'avance du 05/03/2025', amount: 200.25, advanceId: 'a1' }] };
    const bul = { id: 'bul-3', employeeId: 'sal-1', year: 2025, month: 3, ...saisie, computed: ecran.computePayslip(SALARIE, saisie, ecran.baremesPaie({})),
      paidDate: '', accountId: '', method: 'virement', reference: '', issuedAt: '2025-03-31' };
    const b = await ecrire(garage, associe, [objet('payslips', bul)]);
    expect(b.statut, JSON.stringify(b.corps)).toBe(200);
    // Retirée : son versement quitte les écritures.
    expect((await ecrire(garage, associe, [{ collection: 'advances', cle: 'a1', rang: null, revision: 2, contenu: null }])).statut).toBe(200);
    expect(await avances(associe)).toEqual([]);
    expect(await versements()).toEqual([]);
    // Un autre cabinet, même sous un mandat de paie posé à la main : il lit, il n'écrit pas — la porte le dit, la base refuse.
    expect((await ecrire(garage, associe, [objet('advances', avance)])).statut).toBe(200);
    const voisin = await personne('voisin');
    const c = await appeler('POST', '/cabinets', voisin.jeton, { nom: 'Cabinet Voisin' });
    // (0235 : la base refuse un second mandat en cours ; il se pose ici règles coupées, pour éprouver la défense d'après.)
    await admin.query('set session_replication_role = replica');
    await admin.query(`insert into socle.mandat (cabinet, entreprise, accorde_par, debut, perimetre, statut) values ($1, $2, $3, current_date, array['paie'], 'actif')`,
      [String(c.corps.id), garage, voisin.utilisateur]);
    await admin.query('set session_replication_role = origin');
    expect((await avances(voisin)).map(([cle]) => cle)).toEqual(['a1']);
    expect((await ecrire(garage, voisin, [objet('advances', { ...avance, id: 'a9' })])).corps.motif)
      .toBe('Les avances d\'un client sur SkanFact se saisissent dans son SkanFact (c\'est lui qui verse l\'argent) : son cabinet les lit, en retient l\'échéance sur les bulletins, et ne les écrit que dans un dossier qu\'il tient.');
    await expect(enTantQue(pool, voisin.utilisateur, (tx) => tx.query(
      `insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, 'advances', 'a9', '{}')`, [garage]))).rejects.toThrow(/row-level security/);
    await expect(enTantQue(pool, voisin.utilisateur, (tx) => tx.query(
      `delete from socle.dossier_v10 where entreprise = $1 and collection = 'advances'`, [garage]))).resolves.toMatchObject({ rowCount: 0 });
  });

  it('qui peut : l\'associé et le collaborateur Paie, le propriétaire ; pas le collaborateur comptable', async () => {
    const d = await dossier();
    expect((await appeler('PUT', `/entreprises/${d.ent}/mandat/perimetre`, d.client.jeton, { perimetre: ['comptabilite', 'paie'] })).statut).toBe(200);
    expect((await ecrire(d.ent, d.collaborateur, [objet('employees', SALARIE)])).statut).toBe(403);
    expect((await appeler('GET', `/entreprises/${d.ent}/paie/dossier`, d.collaborateur.jeton)).statut).toBe(403);
    // Même par le chemin d'enregistrement, sans la porte ni le contrôle des parties (brique 99, sauté comme pour
    // le serveur) : la base elle-même refuse la paie à qui ne la fait pas.
    await expect(enTantQue(pool, d.collaborateur.utilisateur, (tx) => appliquer(tx, d.ent, d.collaborateur.utilisateur,
      [objet('employees', SALARIE), objet('payslips', bulletin(4))] as Changement[], { serveur: true }))).rejects.toThrow();
    expect(Number((await admin.query('select count(*) n from paie.bulletin where entreprise = $1', [d.ent])).rows[0].n)).toBe(0);
    const p = await personne('paie');
    const id = String((await admin.query(`insert into socle.membre (utilisateur, organisation, roles) values ($1, $2, $3) returning id`, [p.utilisateur, d.cabinet, ['paie']])).rows[0].id);
    expect((await appeler('PUT', `/cabinets/${d.cabinet}/mandats/${d.mandat}/affectations/${id}`, d.associe.jeton, { role: 'paie' })).statut).toBe(200);
    expect((await ecrire(d.ent, p, [objet('employees', SALARIE)])).statut).toBe(200);
    expect((await ecrire(d.ent, d.client, [objet('payslips', bulletin(4))])).statut).toBe(200);
    expect(((await appeler('GET', `/entreprises/${d.ent}/paie/dossier`, p.jeton)).corps.objets as unknown[]).length).toBe(2);
  });

  // (1.390.385, 0281) La paie en plus du rôle : dans un petit cabinet, c'est la personne qui saisit qui fait la paie.
  it('la paie s\'ajoute au rôle, par personne : sur ses dossiers confiés dont le mandat la comprend ; elle ne bouge pas avec le rôle et tombe au départ', async () => {
    const d = await dossier();
    const equipe = async () => (await appeler('GET', `/cabinets/${d.cabinet}/equipe`, d.associe.jeton)).corps as { membres: { membre: string; utilisateur: string; roles: string[]; paie: boolean }[]; invitations: { email: string; role: string; paie: boolean }[] };
    const lui = async () => (await equipe()).membres.find((m) => m.utilisateur === d.assistant.utilisateur);
    const membre = String((await lui())?.membre);
    const changer = (corps: unknown, qui = d.associe) => appeler('PUT', `/cabinets/${d.cabinet}/membres/${membre}`, qui.jeton, corps);
    const lire = async (ent = d.ent) => (await appeler('GET', `/entreprises/${ent}/paie/dossier`, d.assistant.jeton)).statut;
    const mesPaies = async () => ((await appeler('GET', `/cabinets/${d.cabinet}/paie?mois=2025-04`, d.assistant.jeton)).corps.dossiers as { entreprise: string }[]).map((x) => x.entreprise);
    // Personne ne l'a au départ ; qui n'est pas associé ne la donne pas.
    expect(await lui()).toMatchObject({ roles: ['saisie'], paie: false });
    expect((await changer({ paie: true }, d.collaborateur)).statut).toBe(403);
    expect((await changer({})).statut).toBe(400);
    // Donnée, elle ne vaut pas sans le mandat de la paie, ni sur un dossier qui ne lui est pas confié.
    expect((await changer({ paie: true })).statut).toBe(200);
    expect(await lui()).toMatchObject({ roles: ['saisie'], paie: true });
    expect(await lire()).toBe(403);
    expect((await appeler('PUT', `/entreprises/${d.ent}/mandat/perimetre`, d.client.jeton, { perimetre: ['comptabilite', 'paie'] })).statut).toBe(200);
    expect(await lire()).toBe(200);
    expect(await mesPaies()).toEqual([d.ent]);
    const tenu = String((await appeler('POST', `/cabinets/${d.cabinet}/dossiers`, d.associe.jeton, { raisonSociale: 'Garage Triki' })).corps.entreprise);
    expect(await lire(tenu)).toBe(404);
    // Il fait la paie ET la saisie ; il ne valide toujours pas.
    expect((await ecrire(d.ent, d.assistant, [objet('employees', SALARIE), objet('payslips', bulletin(4))])).statut).toBe(200);
    const e = await appeler('POST', `/entreprises/${d.ent}/compta/ecritures`, d.assistant.jeton, { date: '2025-04-30', journal: 'OD', piece: 'OD-1', libelle: 'Honoraires', lignes: [{ compte: '6226', debit: '10,250' }, { compte: '401', credit: '10,250' }] });
    expect(e.statut, JSON.stringify(e.corps)).toBe(201);
    expect((await appeler('POST', `/entreprises/${d.ent}/compta/ecritures/valider`, d.assistant.jeton, { ids: [e.corps.id] })).statut).toBe(403);
    // Une page ouverte avant, qui ne connaît que le rôle, ne la lui retire pas ; le rôle qui change non plus.
    expect((await changer({ role: 'revision' })).statut).toBe(200);
    expect(await lui()).toMatchObject({ roles: ['revision'], paie: true });
    expect(await lire()).toBe(200);
    // Décochée : fermée à la demande suivante. Le geste se lit dans la trace de l'équipe, une fois par changement.
    expect((await changer({ paie: false })).statut).toBe(200);
    expect((await changer({ paie: false })).statut).toBe(200);
    expect(await lire()).toBe(403);
    expect(await mesPaies()).toEqual([]);
    const trace = (await appeler('GET', `/cabinets/${d.cabinet}/equipe/trace`, d.associe.jeton)).corps.trace as { geste: string; apres: { paie?: boolean } | null }[];
    expect(trace.filter((x) => x.geste === 'cabinet.equipe.paie').map((x) => x.apres?.paie)).toEqual([false, true]);
    // Partie avec la paie, réinvitée sans : elle ne la retrouve pas. Invitée avec : elle entre avec.
    expect((await changer({ paie: true })).statut).toBe(200);
    expect((await appeler('DELETE', `/cabinets/${d.cabinet}/membres/${membre}`, d.associe.jeton)).statut).toBe(200);
    const revenir = async (paie?: boolean) => {
      const inv = await appeler('POST', `/cabinets/${d.cabinet}/invitations`, d.associe.jeton, { email: d.assistant.email, role: 'saisie', ...(paie === undefined ? {} : { paie }) });
      expect(inv.statut, JSON.stringify(inv.corps)).toBe(201);
      expect((await equipe()).invitations.map((i) => [i.role, i.paie])).toEqual([['saisie', paie === true]]);
      expect((await appeler('POST', '/invitations/accepter', d.assistant.jeton, { jeton: inv.corps.jeton })).statut).toBe(200);
      return (await lui())?.paie;
    };
    expect(await revenir()).toBe(false);
    expect((await appeler('DELETE', `/cabinets/${d.cabinet}/membres/${membre}`, d.associe.jeton)).statut).toBe(200);
    expect(await revenir(true)).toBe(true);
  });

  it('(16 § 10.1, 13) le cabinet lit la CIN d\'un salarié, jamais son RIB ; ce qu\'il enregistre garde le RIB du client', async () => {
    const d = await dossier();
    expect((await appeler('PUT', `/entreprises/${d.ent}/mandat/perimetre`, d.client.jeton, { perimetre: ['comptabilite', 'paie'] })).statut).toBe(200);
    // Des valeurs qui discriminent : une CIN qui commence par 0 (un nombre la perdrait), un RIB de 20 chiffres sans motif.
    const RIB = '08006000123456789012';
    expect((await appeler('POST', `/entreprises/${d.ent}/dossier-v10`, d.client.jeton,
      { changements: [objet('employees', { ...SALARIE, cin: '07654321', iban: RIB })] })).statut).toBe(200);
    const lire = async (p: Personne) => ((await appeler('GET', `/entreprises/${d.ent}/paie/dossier`, p.jeton)).corps.objets as { collection: string; revision: number; contenu: Record<string, unknown> }[])
      .find((o) => o.collection === 'employees');
    const lu = await lire(d.associe);
    expect(lu?.contenu.cin).toBe('07654321');
    expect(lu?.contenu.iban).toBe('•••• 9012');
    expect(JSON.stringify(lu)).not.toMatch(/\d{5,}9012/);
    // Le client, lui, le lit entier par le même chemin.
    expect((await lire(d.client))?.contenu.iban).toBe(RIB);
    // Le cabinet renvoie la fiche comme son écran l'écrit (`employeDe`, pont-cabinet.js) : le masque qu'il a lu revient.
    const renvoi = { method: 'virement', iban: '', ...lu?.contenu, position: 'Cheffe de salle' } as unknown as { id: string } & Record<string, unknown>;
    expect((await ecrire(d.ent, d.associe, [{ ...objet('employees', renvoi), revision: lu?.revision ?? null }])).statut).toBe(200);
    // Un RIB qu'il voudrait poser ne s'écrit pas non plus : il ne le lit pas, il ne l'écrit pas.
    const relu = await lire(d.associe);
    expect((await ecrire(d.ent, d.associe, [{ ...objet('employees', { ...relu?.contenu, iban: '11112222333344445555' } as unknown as { id: string } & Record<string, unknown>), revision: relu?.revision ?? null }])).statut).toBe(200);
    const client = (await appeler('GET', `/entreprises/${d.ent}/dossier-v10`, d.client.jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[];
    expect(client.find((o) => o.collection === 'employees')?.contenu).toMatchObject({ cin: '07654321', iban: RIB, position: 'Cheffe de salle' });
  });
});
