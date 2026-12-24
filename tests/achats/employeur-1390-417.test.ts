// (1.390.417) La déclaration annuelle de l'employeur, au serveur (serveur/paie/employeur.ts). Ce qu'elle garantit :
//   - les salaires viennent des bulletins, les retenues des achats, et l'écran (`employerAnnual`) dit les mêmes sommes ; ce qui a
//     été retenu est, au millime, ce que le livre porte (deux chemins, un chiffre) ;
//   - ce qui manque se voit ligne par ligne, et aucun fichier ne sort tant qu'il manque ;
//   - chacun lit la moitié qu'il voit déjà (la paie, les livres) ; l'autre se dit absente, jamais vide ; les fichiers et le
//     récapitulatif demandent les deux ; chaque lecture laisse sa trace.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { cleDuMatricule } from '../../commun/matricule.ts';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { declarerGestesPaie } from '../../serveur/paie/gestes.ts';
import { routesPaie } from '../../serveur/paie/routes.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const compta = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
const core = ecranDeLaPlateforme('core.js') as { DEFAULT_COMPANY: Record<string, unknown>; employerAnnual: (d: unknown, annee: number, c: unknown) => { gross: number; cnss: number; irpp: number; css: number; heldTotal: number } };

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Salaire = { salarie: { ref: string; nom: string }; du: string; au: string; jours: number; mois: number; situation: string | null; enfants: number; brut: string; irpp: string; css: string; net: string; manques: string[]; vides: string[]; sansBulletin: number[] };
type Ligne = { fournisseur: { nom: string; ref: string }; annexe: number; activite: string; sansRetenue: boolean; brut: string; retenue: string; net: string; pieces: { ref: string }[]; manques: string[] };
type Vue = {
  annee: number; limite: string; cahier: boolean; declarant: { nom: string; matricule: string; manques: string[] }; salaires: Salaire[] | null;
  fournisseurs: { lignes: Ligne[]; aClasser: { piece: { ref: string }; motif: string; retenue: string }[]; hors: { motif: string; retenue: string }[]; retenue: string } | null;
  recapitulatif: { lignes: { ligne: string; libelle: string; assiette: string; retenue: string }[]; total: string } | null; motif?: string; champ?: string;
};
type Fichiers = { fichiers: { nom: string; contenu: string; lignes: number }[]; aLaMain: { nombre: number; retenue: string } | null; motif?: string };
async function appeler<T = Record<string, unknown>>(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: T }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() as T };
}
let n = 0;
async function personne(nom: string) {
  const email = `employeur-${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  return { email, jeton, id: String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id) };
}
const encoder = (v: unknown): unknown => typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v;

const NATURES = [
  { code: 'honoraires', libelle: 'Honoraires', tej: 'RS2_000002', taux: 30000 }, { code: 'loyer', libelle: 'Loyer', tej: 'RS1_000002', taux: 100000 }, { code: 'achat', libelle: 'Achat', tej: 'RS7_000001', taux: 15000 },
];
const avecCle = (chiffres: string, suite = '/A/M/000') => `${chiffres}${cleDuMatricule(chiffres)}${suite}`;
const comptable = { id: 's1', name: 'Cabinet Ben Salah', matricule: avecCle('1234567'), address: '12, rue de Marseille\nTunis' };
const bailleur = { id: 's2', name: 'Mongi Trabelsi', matricule: '', cin: '01234567', address: 'Rue du Lac, Sfax' };
const etranger = { id: 's3', name: 'Studio Milano', matricule: '', address: 'Via Roma 1, Milano', currency: 'EUR' };
const achat = (id: string, supplierId: string, date: string, ht: number, taux: number, payes: [string, string, number][], x: Record<string, unknown> = {}) => ({
  id, kind: 'facture', supplierId, number: `F-${id}`, date, dueDate: date, subject: 'Essai', currency: '', exchangeRate: 1, fees: 0, tvaRecuperable: true, withholdingRate: taux,
  lines: [{ label: 'Prestation', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge', deductible: true }],
  payments: payes.map(([p, le, amount]) => ({ id: p, date: le, amount, method: 'Virement' })), ...x,
});
const salarie = (id: string, x: Record<string, unknown> = {}) => ({
  id, name: 'Sonia Trabelsi', cin: '09876543', cnss: '223344-55', position: 'Comptable', contract: 'cdi', hireDate: '2023-03-01', endDate: '', address: '4 rue du Lac, Tunis', situationFamiliale: 'marie',
  grossSalary: 1500, headOfFamily: true, children: 2, method: 'virement', iban: '', notes: '', ...x,
});
const bulletin = (e: ReturnType<typeof salarie>, annee: number, mois: number) => {
  const i = { gross: Number(e.grossSalary), workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
  return { id: `${e.id}-${annee}-${mois}`, employeeId: e.id, year: annee, month: mois, ...i, computed: compta.computePayslip(e, { year: annee, month: mois, ...i }, compta.baremesPaie({})), paidDate: '', accountId: '', method: 'virement', reference: '', issuedAt: `${annee}-${String(mois).padStart(2, '0')}-28` };
};

async function entreprise() {
  const gerant = await personne('Leïla Mansour');
  const ent = String((await appeler('POST', '/entreprises-essai', gerant.jeton)).corps.id);
  await admin.query(`insert into socle.regle_entreprise (entreprise, code, valeur, debut, motif, cree_par) values ($1, 'retenue.natures', $2, '2000-01-01', 'Natures de l''essai', $3)`, [ent, JSON.stringify(NATURES), gerant.id]);
  await appeler('GET', `/entreprises/${ent}/dossier-v10`, gerant.jeton);
  await admin.query(`update socle.entreprise set matricule_fiscal = $2, raison_sociale = 'Atelier Mansour', ville = 'Tunis' where id = $1`, [ent, avecCle(String(4_000_000 + n))]);
  await admin.query(`update socle.dossier_v10 set contenu = contenu || $2::jsonb where entreprise = $1 and collection = '_racine' and cle = 'company'`, [ent, JSON.stringify({ name: 'Atelier Mansour', activity: 'commerce', address: '27, avenue de la Liberté\n1000 Tunis' })]);
  const revisions = new Map<string, number>(), donnees: Record<string, Record<string, unknown>[]> = { employees: [], payslips: [], purchases: [], suppliers: [] };
  const envoyer = async (collection: string, objets: Record<string, unknown>[]) => {
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, gerant.jeton, {
      changements: objets.map((o, i) => ({ collection, cle: String(o.id), rang: i, revision: revisions.get(`${collection}/${String(o.id)}`) ?? null, contenu: encoder(o) })),
    });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    for (const [i, x] of (r.corps.revisions as { revision: number }[]).entries()) revisions.set(`${collection}/${String(objets[i]?.id)}`, x.revision);
    donnees[collection] = [...(donnees[collection] ?? []).filter((x) => !objets.some((o) => o.id === x.id)), ...objets];
  };
  await envoyer('suppliers', [comptable, bailleur, etranger]);
  const url = (annee: number | string) => `/entreprises/${ent}/paie/employeur/${annee}`;
  const voir = (annee: number | string = 2025, jeton = gerant.jeton) => appeler<Vue>('GET', url(annee), jeton);
  const prendre = (annee: number | string = 2025, jeton = gerant.jeton) => appeler<Fichiers>('GET', `${url(annee)}/fichiers`, jeton);
  const inviter = async (role: string) => {
    const p = await personne(role), invitation = String((await appeler('POST', `/entreprises/${ent}/invitations`, gerant.jeton, { email: p.email, roles: [role] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: invitation })).statut).toBeLessThan(300);
    return p;
  };
  const cabinet = async (perimetre: string[]) => {
    const associe = await personne('Sami Jlassi'), cab = (await appeler('POST', '/cabinets', associe.jeton, { nom: 'Jlassi Conseil' })).corps;
    const mandat = String((await appeler('POST', `/entreprises/${ent}/mandat`, gerant.jeton, { codeCabinet: String(cab.code), perimetre })).corps.mandat);
    expect((await appeler('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, associe.jeton)).statut).toBe(200);
    return associe;
  };
  const auLivre = async (annee: number) => BigInt((await admin.query(`select coalesce(sum(l.credit - l.debit), 0)::text n from compta.ligne l join compta.ecriture e on e.id = l.ecriture
    where e.entreprise = $1 and l.compte like '4352%' and to_char(e.date_ecriture, 'YYYY') = $2`, [ent, String(annee)])).rows[0].n as string);
  return { ent, gerant, envoyer, donnees, voir, prendre, inviter, cabinet, auLivre };
}
type Entreprise = Awaited<ReturnType<typeof entreprise>>;
const sonia = salarie('e1'), ali = salarie('e2', { name: 'Ali Zouari', cin: '01112223', headOfFamily: false, children: 0, situationFamiliale: 'celibataire', hireDate: '2025-11-03', grossSalary: 1100 });
// Une année : deux salariés, des honoraires réglés, un loyer en deux fois, des honoraires de décembre pas encore payés.
async function uneAnnee(e: Entreprise) {
  await e.envoyer('employees', [sonia, ali]);
  await e.envoyer('payslips', [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => bulletin(sonia, 2025, m)), bulletin(ali, 2025, 11), bulletin(ali, 2025, 12)]);
  await e.envoyer('purchases', [
    achat('a1', 's1', '2025-03-02', 1000, 3, [['r1', '2025-03-10', 1154.3]], { natureRS: 'honoraires' }),
    achat('a2', 's2', '2025-06-02', 1500, 10, [['r2', '2025-06-05', 600], ['r3', '2025-09-25', 1006.5]], { natureRS: 'loyer' }),
    achat('a3', 's1', '2025-12-20', 400, 3, [['r4', '2026-01-12', 461.72]], { natureRS: 'honoraires' }),
    // Un achat ordinaire, sans retenue : il n'y est pas.
    achat('a4', 's1', '2025-04-02', 300, 0, [['r5', '2025-04-11', 357]]),
  ]);
}
const millimes = (t: string) => BigInt(t.replace('.', ''));
const somme = <T>(l: T[], f: (x: T) => string) => l.reduce((s, x) => s + millimes(f(x)), 0n);

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes(); declarerGestesAchats(); declarerGestesCompta(); declarerGestesPaie();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesPaie(ctx), ...routesCabinet(ctx), ...routesV10(ctx)]);
  await app.ready();
}, 120_000);
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('l\'année de l\'employeur', () => {
  it('les salaires et les retenues, aux mêmes sommes que l\'écran et que le livre', async () => {
    const e = await entreprise();
    await uneAnnee(e);
    const v = (await e.voir()).corps, ecran = core.employerAnnual({ ...e.donnees, company: core.DEFAULT_COMPANY }, 2025, core.DEFAULT_COMPANY);
    expect([v.annee, v.limite, v.cahier, v.declarant.nom, v.declarant.manques]).toEqual([2025, '2026-04-30', true, 'Atelier Mansour', []]);
    const salaires = v.salaires ?? [];
    expect(salaires.map((s) => [s.salarie.ref, s.salarie.nom, s.du, s.au, s.jours, s.mois, s.situation, s.enfants, s.manques, s.vides, s.sansBulletin])).toEqual([
      ['e2', 'Ali Zouari', '2025-11-03', '2025-12-31', 59, 2, 'celibataire', 0, [], [], []],
      ['e1', 'Sonia Trabelsi', '2025-01-01', '2025-12-31', 365, 12, 'marie', 2, [], [], []],
    ]);
    const enMillimes = (x: number) => BigInt(Math.round(x * 1000));
    expect([somme(salaires, (s) => s.brut), somme(salaires, (s) => s.irpp), somme(salaires, (s) => s.css)]).toEqual([enMillimes(ecran.gross - ecran.cnss), enMillimes(ecran.irpp), enMillimes(ecran.css)]);
    for (const s of salaires) expect(millimes(s.net)).toBe(millimes(s.brut) - millimes(s.irpp) - millimes(s.css));
    const f = v.fournisseurs;
    expect(f?.lignes.map((l) => [l.fournisseur.ref, l.fournisseur.nom, l.annexe, l.activite, l.sansRetenue, l.brut, l.retenue, l.net, l.pieces.map((p) => p.ref), l.manques])).toEqual([
      ['s1', 'Cabinet Ben Salah', 2, 'Honoraires', false, '1190.000', '35.700', '1154.300', ['a1'], []],
      ['s1', 'Cabinet Ben Salah', 2, 'Honoraires', true, '476.000', '0.000', '0.000', ['a3'], []],
      ['s2', 'Mongi Trabelsi', 2, 'Loyer', false, '1785.000', '178.500', '1606.500', ['a2'], []],
    ]);
    expect(millimes(f?.retenue ?? '')).toBe(enMillimes(ecran.heldTotal));
    expect(millimes(f?.retenue ?? '')).toBe(await e.auLivre(2025));
    expect(v.recapitulatif?.lignes.map((l) => [l.ligne, l.libelle, l.retenue]).slice(2)).toEqual([
      ['021', 'Commissions, courtages, loyers et activités non commerciales, à des personnes', '178.500'], ['030', 'Honoraires, au régime réel', '35.700'],
    ]);
    expect(millimes(v.recapitulatif?.total ?? '')).toBe(somme(salaires, (s) => s.irpp) + somme(salaires, (s) => s.css) + 214_200n);
    // L'année d'après : l'honoraire de décembre, payé en janvier, y est retenu.
    expect((await e.voir(2026)).corps.fournisseurs?.lignes.map((l) => [l.pieces.map((p) => p.ref), l.sansRetenue, l.retenue])).toEqual([[['a3'], false, '14.280']]);
  });

  it('les fichiers : ceux du cahier, dans leur forme ; ce qui reste à la main retire le récapitulatif', async () => {
    const e = await entreprise();
    await uneAnnee(e);
    const r = await e.prendre();
    expect(r.statut, r.corps.motif).toBe(200);
    expect([r.corps.fichiers.map((f) => [f.nom, f.lignes]), r.corps.aLaMain]).toEqual([[['DECEMP_25', 51], ['ANXEMP_1_25_1', 2], ['ANXEMP_2_25_1', 3]], null]);
    for (const f of r.corps.fichiers) for (const l of f.contenu.split('\r\n').slice(0, -1)) expect(l.length).toBe(f.nom.startsWith('DECEMP') ? 38 : 399);
    expect(r.corps.fichiers[1]?.contenu).toMatch(/^E1\d{7}[A-Z]M0002025An10000002Atelier Mansour {25}commerce {32}Tunis {35}avenue de la Liberte {52}00271000 {171}\r\n/);
    // La somme des retenues du récapitulatif est celle que la vue annonce.
    expect(BigInt((r.corps.fichiers[0]?.contenu ?? '').split('\r\n')[50]?.slice(23) ?? '0')).toBe(millimes((await e.voir()).corps.recapitulatif?.total ?? ''));
    await e.envoyer('purchases', [achat('a9', 's3', '2025-05-02', 100, 15, [['r9', '2025-05-12', 104]], { currency: 'EUR', exchangeRate: 3.4, natureRS: 'honoraires' })]);
    const apres = (await e.prendre()).corps;
    expect([apres.fichiers.map((f) => f.nom), apres.aLaMain?.nombre]).toEqual([['ANXEMP_1_25_1', 'ANXEMP_2_25_1'], 1]);
    expect((await e.voir()).corps.fournisseurs?.hors.map((h) => [h.motif, h.retenue])).toEqual([['etranger', apres.aLaMain?.retenue]]);
  });

  it('ce qui manque se voit à sa ligne, et retient les fichiers ; chaque refus dit quoi faire', async () => {
    const e = await entreprise(), refus = async (annee?: number) => { const r = await e.prendre(annee); return [r.statut, r.corps.motif]; };
    expect(await refus()).toEqual([403, 'Rien à déclarer pour 2025 : ni bulletin de paie, ni versement à un fournisseur avec retenue.']);
    await uneAnnee(e);
    await e.envoyer('employees', [{ ...sonia, situationFamiliale: '', cin: '987', address: '' }]);
    expect((await e.voir()).corps.salaires?.map((s) => [s.salarie.ref, s.manques, s.vides])).toEqual([['e2', [], []], ['e1', ['piece', 'situation'], ['adresse']]]);
    expect(await refus()).toEqual([403, 'Une ligne est incomplète. Complète la fiche ou la facture concernée, puis reprends les fichiers.']);
    await e.envoyer('suppliers', [{ ...comptable, matricule: '1234567B/A/M/000' }]);
    await e.envoyer('purchases', [achat('a5', 's2', '2025-07-02', 1000, 3, [['r6', '2025-07-10', 1154.3]])]);
    const f = (await e.voir()).corps.fournisseurs;
    expect(f?.lignes.map((l) => [l.fournisseur.ref, l.manques])).toEqual([['s1', ['cle']], ['s1', ['cle']], ['s2', []]]);
    expect(f?.aClasser.map((x) => [x.piece.ref, x.motif, x.retenue])).toEqual([['a5', 'nature', '35.700']]);
    expect(await refus()).toEqual([403, '4 lignes sont incomplètes. Complète les fiches ou les factures concernées, puis reprends les fichiers.']);
    await admin.query(`update socle.entreprise set matricule_fiscal = null where id = $1`, [e.ent]);
    expect((await refus())[1]).toMatch(/^Il manque le nom ou le matricule fiscal complet de l'entreprise/);
    expect(await refus(2024)).toEqual([403, 'Le format des fichiers de 2024 n\'est pas dans SkanFact : l\'administration en publie un par an. Les chiffres, eux, sont prêts.']);
    expect(await refus(2031)).toEqual([403, '2031 n\'est pas finie : ses fichiers se prennent à partir du 1er janvier. Les chiffres, eux, se lisent déjà.']);
    const r = await appeler<Vue>('GET', `/entreprises/${e.ent}/paie/employeur/25`, e.gerant.jeton);
    expect([r.statut, r.corps.champ]).toEqual([400, 'annee']);
  });

  it('chacun lit sa moitié ; les fichiers et le récapitulatif demandent les deux', async () => {
    const e = await entreprise();
    await uneAnnee(e);
    const parts = async (jeton: string) => { const r = await e.voir(2025, jeton); return [r.statut, r.corps.salaires?.length ?? null, r.corps.fournisseurs?.lignes.length ?? null, !!r.corps.recapitulatif, (await e.prendre(2025, jeton)).statut]; };
    expect(await parts(e.gerant.jeton)).toEqual([200, 2, 3, true, 200]);
    expect(await parts((await e.inviter('paie')).jeton)).toEqual([200, 2, null, false, 403]);
    expect(await parts((await e.inviter('comptabilite_interne')).jeton)).toEqual([200, null, 3, false, 403]);
    expect((await parts((await e.inviter('commercial')).jeton)).slice(0, 1)).toEqual([403]);
    expect((await parts((await personne('Un inconnu')).jeton)).slice(0, 1)).toEqual([404]);
  });

  it('le cabinet suit son mandat : la paie, les livres, ou les deux ; chaque lecture laisse sa trace', async () => {
    for (const [perimetre, attendu, motif] of [
      [['paie'], [2, null, false], /ce qui a été versé aux fournisseurs/], [['comptabilite'], [null, 3, false], /disent aussi les salaires/], [['comptabilite', 'paie'], [2, 3, true], null],
    ] as const) {
      const e = await entreprise();
      await uneAnnee(e);
      const associe = await e.cabinet([...perimetre]), v = (await e.voir(2025, associe.jeton)).corps, f = await e.prendre(2025, associe.jeton);
      expect([v.salaires?.length ?? null, v.fournisseurs?.lignes.length ?? null, !!v.recapitulatif], perimetre.join(' + ')).toEqual(attendu);
      expect([v.declarant.nom, v.declarant.manques]).toEqual(['Atelier Mansour', []]);
      expect(f.statut).toBe(motif ? 403 : 200);
      if (motif) expect(f.corps.motif).toMatch(motif);
      const traces = (await admin.query(`select distinct geste from socle.audit where entreprise = $1 and geste like 'paie.employeur.%' order by geste`, [e.ent])).rows.map((r) => r.geste);
      expect(traces).toContain('paie.employeur.voir');
      if (!motif) expect(traces).toContain('paie.employeur.fichiers');
    }
  });
});
