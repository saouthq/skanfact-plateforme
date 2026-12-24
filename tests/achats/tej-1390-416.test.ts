// (1.390.416) Le fichier TEJ du mois, au serveur (serveur/achats/tej.ts, base 0305). Ce qu'il garantit :
//   - les certificats viennent des achats enregistrés, un par règlement, et leur retenue est, au millime, celle que le
//     livre porte au compte des retenues (deux chemins, un chiffre) ;
//   - un renseignement qui manque se voit certificat par certificat, et aucun fichier ne se prépare tant qu'il manque ;
//   - un seul premier dépôt par mois ; ensuite un rectificatif, qui ne dit que ce qui a changé ; un fichier refusé par TEJ ne
//     compte plus ; revenir en arrière ne laisse jamais un rectificatif sans son premier ;
//   - un fichier préparé ne change plus, même demandé à la base ; chaque geste laisse sa trace ;
//   - on le lit avec les livres, on le prépare avec les déclarations ; une autre entreprise n'en voit rien ;
//   - il part avec l'export de l'entreprise, et revient à l'identique.

import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { exporter, restaurer } from '../../base/entreprise.ts';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { routesAchats } from '../../serveur/achats/routes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { routesCompta } from '../../serveur/compta/routes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';
import { baseNeuve } from '../base-neuve.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Certificat = { reference: string; piece: { id: string; ref: string; numero: string }; fournisseur: { nom: string; ref: string } | null; date: string; nature: string | null; taux: string; ht: string; tva: string; ttc: string; retenue: string; net: string; manques: string[]; tauxAttendu: string | null };
type Depot = { id: string; acte: number; nom: string; etat: string; nombre: number; retenue: string; preparePar: string | null; deposeLe: string | null; deposePar: string | null; refuseLe: string | null; motif: string | null };
type Bref = { reference: string; numero: string; fournisseur: string; date: string; retenue: string };
type Vue = {
  mois: string; limite: string; natures: { code: string }[] | null; declarant: { matricule: string; manques: string[] }; certificats: Certificat[]; hors: { motif: string; retenue: string; fournisseur: { nom: string } | null }[];
  total: { ht: string; ttc: string; retenue: string }; retenueDuMois: string; depots: Depot[]; depuis: { ajouter: Bref[]; modifier: Bref[]; annuler: Bref[] } | null; motif?: string; champ?: string; depot?: string;
};
async function appeler<T = Record<string, unknown>>(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: T }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() as T };
}
let n = 0;
async function personne(nom: string) {
  const email = `tej-${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  return { email, jeton, id: String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id) };
}

// Le mois d'essai est le mois dernier : ses règlements sont passés, et un fichier s'y prépare.
const AUJOURDHUI = aujourdhuiATunis();
const MOIS = new Date(Date.UTC(Number(AUJOURDHUI.slice(0, 4)), Number(AUJOURDHUI.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
const jour = (j: number) => `${MOIS}-${String(j).padStart(2, '0')}`;
const NATURES = [
  { code: 'honoraires', libelle: 'Honoraires', tej: 'RS2_000002', taux: 30000 }, { code: 'loyer', libelle: 'Loyer', tej: 'RS1_000002', taux: 100000 },
  { code: 'achat', libelle: 'Achat', tej: 'RS7_000001', taux: 15000 },
];
const comptable = { id: 's1', name: 'Cabinet Ben Salah', matricule: '1234567A/A/M/000', address: '12, rue de Marseille\nTunis', phone: '71 000 000', email: 'contact@bensalah.example' };
const bailleur = { id: 's2', name: 'Mongi Trabelsi', matricule: '', cin: '01234567', naissance: '1961-04-07', address: 'Rue du Lac, Sfax', phone: '74 000 000', email: 'mongi@trabelsi.example' };
const etranger = { id: 's3', name: 'Studio Milano', matricule: '', address: 'Via Roma 1, Milano', phone: '', email: '', currency: 'EUR' };
// Un achat : 19 % de TVA, un timbre, une retenue ; `payes` : ses règlements.
const achat = (id: string, supplierId: string, ht: number, taux: number, payes: [string, string, number][], x: Record<string, unknown> = {}) => ({
  id, kind: 'facture', supplierId, number: `F-${id}`, date: jour(2), dueDate: jour(20), subject: 'Essai', currency: '', exchangeRate: 1, fees: 0, tvaRecuperable: true, withholdingRate: taux,
  lines: [{ label: 'Prestation', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge', deductible: true }],
  payments: payes.map(([p, date, amount]) => ({ id: p, date, amount, method: 'Virement' })), ...x,
});
const encoder = (v: unknown): unknown => typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v;

async function entreprise(natures: unknown = NATURES, matricule = `${String(3_000_000 + n).slice(-7)}B/A/M/000`) {
  const gerant = await personne('Leïla Mansour');
  const ent = String((await appeler('POST', '/entreprises-essai', gerant.jeton)).corps.id);
  await admin.query(`insert into socle.regle_entreprise (entreprise, code, valeur, debut, motif, cree_par) values ($1, 'retenue.natures', $2, '2000-01-01', 'Natures de l''essai', $3)`, [ent, JSON.stringify(natures), gerant.id]);
  await appeler('GET', `/entreprises/${ent}/dossier-v10`, gerant.jeton);
  const revisions = new Map<string, number>();
  const envoyer = async (collection: string, cle: string, contenu: unknown) => {
    const k = `${collection}/${cle}`;
    if (!revisions.has(k)) for (const o of (await appeler('GET', `/entreprises/${ent}/dossier-v10`, gerant.jeton)).corps.objets as { collection: string; cle: string; revision: number }[]) revisions.set(`${o.collection}/${o.cle}`, o.revision);
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, gerant.jeton, { changements: [{ collection, cle, rang: contenu === null ? null : 0, revision: revisions.get(k) ?? null, contenu: contenu === null ? null : encoder(contenu) }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const rev = (r.corps.revisions as { revision: number | null }[])[0]?.revision;
    if (rev) revisions.set(k, rev); else revisions.delete(k);
  };
  await admin.query('update socle.entreprise set matricule_fiscal = $2 where id = $1', [ent, matricule]);
  for (const f of [comptable, bailleur, etranger]) await envoyer('suppliers', f.id, f);
  const voir = async (jeton = gerant.jeton) => (await appeler<Vue>('GET', `/entreprises/${ent}/achats/tej/${MOIS}`, jeton)).corps;
  const preparer = (jeton = gerant.jeton, mois = MOIS) => appeler<Vue>('POST', `/entreprises/${ent}/achats/tej/${mois}/preparer`, jeton, {});
  const noter = (depot: string, corps: unknown, jeton = gerant.jeton) => appeler<Vue>('POST', `/entreprises/${ent}/achats/tej/depots/${depot}`, jeton, corps);
  const lire = async (depot: string, jeton = gerant.jeton) => (await appeler<{ nom: string; contenu: string }>('GET', `/entreprises/${ent}/achats/tej/depots/${depot}`, jeton)).corps;
  const trace = async () => (await admin.query(`select geste, avant, apres from socle.audit where entreprise = $1 and geste like 'achats.tej.%' order by instant, id`, [ent])).rows as { geste: string; avant: Record<string, unknown> | null; apres: Record<string, unknown> | null }[];
  // La retenue que le livre porte ce mois-là, au compte des retenues à reverser.
  const auLivre = async () => (await admin.query(`select coalesce(sum(l.credit - l.debit), 0)::text n from compta.ligne l join compta.ecriture e on e.id = l.ecriture
    where e.entreprise = $1 and l.compte like '4352%' and to_char(e.date_ecriture, 'YYYY-MM') = $2`, [ent, MOIS])).rows[0].n as string;
  return { ent, gerant, envoyer, voir, preparer, noter, lire, trace, auLivre };
}
type Entreprise = Awaited<ReturnType<typeof entreprise>>;
// Trois achats du mois : des honoraires réglés, un loyer réglé en deux fois, un prestataire italien.
async function unMois(e: Entreprise) {
  await e.envoyer('purchases', 'a1', achat('a1', 's1', 1000, 3, [['r1', jour(10), 1154.3]], { natureRS: 'honoraires' }));
  await e.envoyer('purchases', 'a2', achat('a2', 's2', 1500, 10, [['r2', jour(5), 600], ['r3', jour(25), 1006.5]], { natureRS: 'loyer' }));
}
const XSD = path.join(process.cwd(), 'tests/donnees/tej/TEJDeclarationRS_v1.0.xsd');
function valide(xml: string): string {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tej-')), 'mois.xml');
  fs.writeFileSync(f, xml);
  const r = cp.spawnSync('xmllint', ['--noout', '--schema', XSD, f], { encoding: 'utf8' });
  if (r.error) throw new Error('xmllint est introuvable : le schéma TEJ ne serait pas relu');
  return r.status === 0 ? '' : r.stderr;
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes(); declarerGestesAchats(); declarerGestesCompta();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesAchats(ctx), ...routesCompta(ctx), ...routesCabinet(ctx), ...routesV10(ctx)]);
  await app.ready();
}, 120_000);
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('le mois des retenues', () => {
  it('un certificat par règlement, et la retenue du livre au millime ; ce qui se dépose à la main se voit à part', async () => {
    const e = await entreprise();
    await unMois(e);
    await e.envoyer('purchases', 'a3', achat('a3', 's3', 100, 15, [['r4', jour(12), 104]], { currency: 'EUR', exchangeRate: 3.4, natureRS: 'honoraires' }));
    // Une facture sans retenue, une retenue d'un autre mois : elles n'y sont pas.
    await e.envoyer('purchases', 'a4', achat('a4', 's1', 300, 0, [['r5', jour(11), 357]]));
    await e.envoyer('purchases', 'a5', achat('a5', 's1', 2000, 3, [], { natureRS: 'honoraires' }));
    const v = await e.voir();
    expect(v.certificats.map((c) => [c.reference, c.piece.ref, c.piece.numero, c.fournisseur?.nom, c.fournisseur?.ref, c.date, c.nature, c.taux, c.ttc, c.retenue, c.net])).toEqual([
      ['SF-r2', 'a2', 'F-a2', 'Mongi Trabelsi', 's2', jour(5), 'loyer', '10.0000', '666.667', '66.667', '600.000'],
      ['SF-r1', 'a1', 'F-a1', 'Cabinet Ben Salah', 's1', jour(10), 'honoraires', '3.0000', '1190.000', '35.700', '1154.300'],
      ['SF-r3', 'a2', 'F-a2', 'Mongi Trabelsi', 's2', jour(25), 'loyer', '10.0000', '1118.333', '111.833', '1006.500'],
    ]);
    expect(v.certificats.flatMap((c) => c.manques)).toEqual([]);
    expect(v.hors.map((h) => [h.motif, h.fournisseur?.nom])).toEqual([['etranger', 'Studio Milano']]);
    // Deux chemins, un chiffre : les certificats, plus ce qui est hors du fichier, font la retenue du livre.
    const millimes = (t: string) => BigInt(t.replace('.', ''));
    expect(`${millimes(v.retenueDuMois)}`).toBe(await e.auLivre());
    expect(millimes(v.total.retenue) + v.hors.reduce((s, h) => s + millimes(h.retenue), 0n)).toBe(millimes(v.retenueDuMois));
    expect(millimes(v.total.retenue)).toBe(214_200n);
    expect([v.declarant.manques, v.depots, v.depuis]).toEqual([[], [], null]);
  });

  it('un renseignement qui manque se dit à son certificat, et aucun fichier ne se prépare avant', async () => {
    const e = await entreprise();
    await unMois(e);
    await e.envoyer('purchases', 'a1', achat('a1', 's1', 1000, 3, [['r1', jour(10), 1154.3]]));
    await e.envoyer('suppliers', 's2', { ...bailleur, naissance: '', email: '' });
    const manques = async () => Object.fromEntries((await e.voir()).certificats.map((c) => [c.reference, c.manques]));
    expect(await manques()).toEqual({ 'SF-r1': ['nature'], 'SF-r2': ['naissance', 'courriel'], 'SF-r3': ['naissance', 'courriel'] });
    expect([(await e.preparer()).statut, (await e.preparer()).corps.motif]).toEqual([403, 'Il manque un renseignement à 3 certificats : le fichier ne se prépare pas. Complète-les, puis recommence.']);
    await e.envoyer('suppliers', 's2', bailleur);
    expect((await e.preparer()).corps.motif).toMatch(/^Il manque un renseignement à un certificat : /);
    // Un taux qui n'est pas celui de sa nature se signale, sans rien bloquer.
    await e.envoyer('purchases', 'a1', achat('a1', 's1', 1000, 3, [['r1', jour(10), 1154.3]], { natureRS: 'achat' }));
    expect((await e.voir()).certificats.find((c) => c.reference === 'SF-r1')?.tauxAttendu).toBe('1.5000');
    expect((await e.preparer()).statut).toBe(201);
    expect((await admin.query('select count(*)::int n from achats.tej_depot where entreprise = $1', [e.ent])).rows[0].n).toBe(1);
  });

  it('un mois à venir, une société sans matricule, des natures absentes, un mois sans retenue : chacun son refus', async () => {
    const e = await entreprise();
    expect((await e.preparer()).corps.motif).toBe(`Aucune retenue à déposer pour ${MOIS.slice(5)}/${MOIS.slice(0, 4)}.`);
    expect((await e.preparer(e.gerant.jeton, `${Number(AUJOURDHUI.slice(0, 4)) + 1}-01`)).corps.motif).toMatch(/^Le mois 01\/\d{4} n'a pas commencé/);
    expect((await e.preparer(e.gerant.jeton, '2026-13')).statut).toBe(400);
    await unMois(e);
    await admin.query('update socle.entreprise set matricule_fiscal = null where id = $1', [e.ent]);
    expect((await e.voir()).declarant.manques).toEqual(['matricule']);
    expect((await e.preparer()).corps.motif).toMatch(/^Le matricule fiscal de l'entreprise manque/);
    // La fiche de la société, remplie dans l'application, vaut pour le fichier.
    await e.envoyer('_racine', 'company', { name: 'Essai', matricule: '7654321C/A/M/000' });
    expect((await e.voir()).declarant).toEqual({ matricule: '7654321C/A/M/000', manques: [] });
    const sans = await entreprise([]);
    await unMois(sans);
    expect((await sans.voir()).natures).toEqual([]);
    expect((await sans.preparer()).corps.motif).toMatch(/^Les natures de retenue ne sont pas renseignées/);
  });
});

describe('préparer, déposer, rectifier', () => {
  it('le fichier préparé passe le schéma officiel ; en refaire un le remplace tant qu\'il n\'est pas déposé', async () => {
    const e = await entreprise();
    await unMois(e);
    const p = await e.preparer();
    expect([p.statut, p.corps.depots.map((d) => [d.id === p.corps.depot, d.acte, d.etat, d.nombre, d.retenue, d.preparePar, d.deposeLe])]).toEqual([201, [[true, 0, 'prepare', 3, '214.200', 'Leïla Mansour', null]]]);
    const f = await e.lire(p.corps.depot ?? '');
    expect(f.nom).toMatch(new RegExp(`^\\d{7}BM?-${MOIS}-0\\.xml$|^\\d{7}[A-Z]+-${MOIS}-0\\.xml$`));
    expect(valide(f.contenu)).toBe('');
    expect(f.contenu.match(/<Ref_certif_chez_declarant>/g)).toHaveLength(3);
    // Un règlement corrigé avant le dépôt : le fichier refait remplace l'autre, il ne s'ajoute pas.
    await e.envoyer('purchases', 'a2', achat('a2', 's2', 1500, 10, [['r2', jour(5), 1606.5]], { natureRS: 'loyer' }));
    const encore = await e.preparer();
    expect(encore.corps.depots.map((d) => [d.acte, d.etat, d.nombre])).toEqual([[0, 'prepare', 2]]);
    expect((await appeler('GET', `/entreprises/${e.ent}/achats/tej/depots/${p.corps.depot}`, e.gerant.jeton)).statut).toBe(404);
    expect((await e.trace()).map((t) => [t.geste, t.avant?.nombre ?? null, t.apres?.nombre ?? null])).toEqual([['achats.tej.preparer', null, 3], ['achats.tej.preparer', 3, 2]]);
  });

  it('déposé, il ne se prépare plus tant que rien n\'a changé ; ensuite, un rectificatif ne dit que ce qui a changé', async () => {
    const e = await entreprise();
    await unMois(e);
    const premier = (await e.preparer()).corps.depot ?? '';
    const demain = new Date(Date.parse(`${AUJOURDHUI}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10), hier = new Date(Date.parse(`${AUJOURDHUI}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    for (const le of [demain, hier]) {
      const r = await e.noter(premier, { etat: 'depose', le });
      expect([r.statut, r.corps.champ, r.corps.motif]).toEqual([403, 'le', expect.stringMatching(/^Le jour du dépôt est entre le /)]);
    }
    const depose = await e.noter(premier, { etat: 'depose', le: AUJOURDHUI });
    expect(depose.corps.depots.map((d) => [d.etat, d.deposeLe, d.deposePar])).toEqual([['depose', AUJOURDHUI, 'Leïla Mansour']]);
    expect(depose.corps.depuis).toEqual({ ajouter: [], modifier: [], annuler: [] });
    const encore = await e.preparer();
    expect([encore.statut, encore.corps.motif]).toEqual([403, `Les retenues de ${MOIS.slice(5)}/${MOIS.slice(0, 4)} sont déjà déposées, le ${AUJOURDHUI.split('-').reverse().join('/')} par Leïla Mansour, et rien n'a changé depuis.`]);

    // Un règlement retiré, puis remis (« Annuler ») : le même certificat, rien à rectifier.
    const loyer = achat('a2', 's2', 1500, 10, [['r2', jour(5), 600], ['r3', jour(25), 1006.5]], { natureRS: 'loyer' });
    await e.envoyer('purchases', 'a2', { ...loyer, payments: loyer.payments.slice(0, 1) });
    expect((await e.voir()).depuis?.annuler.map((b) => b.reference)).toEqual(['SF-r3']);
    await e.envoyer('purchases', 'a2', loyer);
    expect((await e.voir()).depuis).toEqual({ ajouter: [], modifier: [], annuler: [] });

    // Un règlement corrigé, un retiré, un de plus : l'écran le dit, et le rectificatif ne porte que cela.
    await e.envoyer('purchases', 'a2', achat('a2', 's2', 1500, 10, [['r2', jour(5), 700]], { natureRS: 'loyer' }));
    await e.envoyer('purchases', 'a5', achat('a5', 's1', 2000, 3, [['r9', jour(18), 2308.6]], { natureRS: 'honoraires' }));
    const depuis = (await e.voir()).depuis;
    expect(depuis?.ajouter.map((b) => [b.reference, b.numero, b.fournisseur, b.retenue])).toEqual([['SF-r9', 'F-a5', 'Cabinet Ben Salah', '71.400']]);
    expect(depuis?.modifier.map((b) => [b.reference, b.retenue])).toEqual([['SF-r2', '77.778']]);
    expect(depuis?.annuler.map((b) => [b.reference, b.numero, b.fournisseur, b.retenue])).toEqual([['SF-r3', 'F-a2', 'Mongi Trabelsi', '111.833']]);
    const r = await e.preparer();
    expect(r.corps.depots.map((d) => [d.acte, d.etat, d.nombre])).toEqual([[1, 'prepare', 3], [0, 'depose', 3]]);
    const xml = (await e.lire(r.corps.depot ?? '')).contenu;
    expect(valide(xml)).toBe('');
    const dans = (balise: string) => [...(xml.match(new RegExp(`<${balise}>[\\s\\S]*</${balise}>`))?.[0] ?? '').matchAll(/<Ref_certif_chez_declarant>([^<]*)/g)].map((x) => x[1]);
    expect([dans('AjouterCertificats'), dans('ModifierCertificats'), dans('AnnulerCertificats')]).toEqual([['SF-r9'], ['SF-r2'], ['SF-r3']]);
    // Le premier ne se défait plus une fois le rectificatif déposé ; avant, le rectificatif en attente part avec lui.
    const second = r.corps.depot ?? '';
    expect((await e.noter(second, { etat: 'depose', le: AUJOURDHUI })).corps.depuis).toEqual({ ajouter: [], modifier: [], annuler: [] });
    expect((await e.noter(premier, { etat: 'prepare' })).corps.motif).toMatch(/^Un rectificatif de .* est déjà déposé, le .* : reviens d'abord sur celui-là/);
    expect((await e.noter(second, { etat: 'prepare' })).corps.depots.map((d) => [d.acte, d.etat])).toEqual([[1, 'prepare'], [0, 'depose']]);
    expect((await e.noter(premier, { etat: 'prepare' })).corps.depots.map((d) => [d.acte, d.etat])).toEqual([[0, 'prepare']]);
    expect((await e.noter(second, { etat: 'prepare' })).statut).toBe(404);
  });

  it('refusé par TEJ, il ne compte plus : le suivant est de nouveau un premier dépôt', async () => {
    const e = await entreprise();
    await unMois(e);
    const premier = (await e.preparer()).corps.depot ?? '';
    expect((await e.noter(premier, { etat: 'refuse', motif: 'x' })).corps.motif).toBe('Ce fichier n\'est pas noté comme déposé.');
    await e.noter(premier, { etat: 'depose', le: AUJOURDHUI });
    expect((await e.noter(premier, { etat: 'depose', le: AUJOURDHUI })).corps.motif).toBe('Ce fichier n\'attend plus son dépôt : regarde les fichiers du mois.');
    const refuse = await e.noter(premier, { etat: 'refuse', motif: ' Adresse trop longue ' });
    expect(refuse.corps.depots.map((d) => [d.etat, d.refuseLe, d.motif])).toEqual([['refuse', AUJOURDHUI, 'Adresse trop longue']]);
    expect(refuse.corps.depuis).toBeNull();
    const r = await e.preparer();
    expect(r.corps.depots.map((d) => [d.acte, d.etat, d.nombre])).toEqual([[0, 'prepare', 3], [0, 'refuse', 3]]);
    expect((await e.trace()).map((t) => [t.geste, t.apres?.etat ?? null, t.apres?.motif ?? null])).toEqual([
      ['achats.tej.preparer', null, null], ['achats.tej.deposer', 'depose', null], ['achats.tej.deposer', 'refuse', 'Adresse trop longue'], ['achats.tej.preparer', null, null],
    ]);
  });

  it('la base elle-même garde le fichier tel quel, et un seul premier dépôt par mois', async () => {
    const e = await entreprise();
    await unMois(e);
    const d = (await e.preparer()).corps.depot ?? '';
    await expect(admin.query(`update achats.tej_depot set contenu = contenu || ' ' where id = $1`, [d])).rejects.toThrow('un fichier TEJ préparé ne se modifie pas');
    await expect(admin.query(`update achats.tej_depot set etat = 'refuse', depose_le = $2, refuse_le = $2 where id = $1`, [d, AUJOURDHUI])).rejects.toThrow('un fichier TEJ passe de préparé à déposé');
    await e.noter(d, { etat: 'depose', le: AUJOURDHUI });
    const copie = `insert into achats.tej_depot (entreprise, mois, acte, nom, contenu, empreinte, certificats, nombre, retenue, prepare_par) select entreprise, mois, $2, nom, contenu, empreinte, certificats, nombre, retenue, prepare_par from achats.tej_depot where id = $1`;
    await expect(admin.query(copie, [d, 0])).rejects.toThrow('tej_depot_premier');
    await admin.query(copie, [d, 1]);
    await expect(admin.query(copie, [d, 1])).rejects.toThrow('tej_depot_en_attente');
  });
});

describe('qui le lit, qui le prépare', () => {
  it('dans l\'entreprise : on le lit avec les livres, on le prépare à trois rôles ; ailleurs, rien', async () => {
    const e = await entreprise(), voisine = await entreprise();
    await unMois(e);
    const depot = (await e.preparer()).corps.depot ?? '';
    const roles: Record<string, [lire: number, preparer: number]> = {
      administrateur: [200, 201], comptabilite_interne: [200, 201], lecture: [200, 403], commercial: [403, 403], magasinier: [403, 403], caissier: [403, 403], paie: [403, 403],
    };
    for (const [role, attendu] of Object.entries(roles)) {
      const p = await personne(role);
      await admin.query('insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, $3)', [p.id, e.ent, [role]]);
      const lu = (await appeler('GET', `/entreprises/${e.ent}/achats/tej/${MOIS}`, p.jeton)).statut;
      expect([role, lu, (await e.preparer(p.jeton)).statut], role).toEqual([role, ...attendu]);
    }
    // La voisine, par l'adresse de l'entreprise puis par la sienne : ni le mois, ni le fichier.
    const j = voisine.gerant.jeton, courant = (await e.voir()).depots[0]?.id ?? depot;
    expect((await appeler('GET', `/entreprises/${e.ent}/achats/tej/${MOIS}`, j)).statut).toBe(404);
    expect((await appeler('GET', `/entreprises/${voisine.ent}/achats/tej/depots/${courant}`, j)).statut).toBe(404);
    expect((await voisine.noter(courant, { etat: 'depose', le: AUJOURDHUI })).statut).toBe(404);
    expect((await voisine.voir()).depots).toEqual([]);
  });

  it('la base tient ces droits toute seule : lire suit les livres, écrire suit les déclarations, au nom de soi', async () => {
    const e = await entreprise(), voisine = await entreprise();
    await unMois(e);
    await e.preparer();
    const lecture = await personne('lecture'), commercial = await personne('commercial');
    for (const [p, role] of [[lecture, 'lecture'], [commercial, 'commercial']] as const) await admin.query('insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, $3)', [p.id, e.ent, [role]]);
    const compte = (qui: string) => enTantQue(pool, qui, async (tx) => Number((await tx.query('select count(*) n from achats.tej_depot where entreprise = $1', [e.ent])).rows[0].n));
    expect([await compte(e.gerant.id), await compte(lecture.id), await compte(commercial.id), await compte(voisine.gerant.id)]).toEqual([1, 1, 0, 0]);
    const poser = (qui: string, auNomDe = qui) => enTantQue(pool, qui, (tx) => tx.query(`insert into achats.tej_depot (entreprise, mois, acte, nom, contenu, empreinte, certificats, nombre, retenue, prepare_par)
      values ($1, '2020-01', 0, 'x.xml', '<x/>', $2, '{}', 1, 0, $3)`, [e.ent, 'a'.repeat(64), auNomDe]));
    for (const p of [lecture, commercial, voisine.gerant]) await expect(poser(p.id)).rejects.toThrow('row-level security');
    await expect(poser(e.gerant.id, lecture.id)).rejects.toThrow('row-level security');
    await poser(e.gerant.id);
    // Effacer, ou noter un dépôt, sans le droit : la base ne trouve pas la ligne.
    const touche = (qui: string, ordre: string) => enTantQue(pool, qui, async (tx) => (await tx.query(ordre, [e.ent])).rowCount);
    expect(await touche(lecture.id, 'delete from achats.tej_depot where entreprise = $1')).toBe(0);
    expect(await touche(lecture.id, `update achats.tej_depot set etat = 'depose', depose_le = '2020-02-01' where entreprise = $1`)).toBe(0);
    expect(await touche(e.gerant.id, `update achats.tej_depot set etat = 'depose', depose_le = '2020-02-01' where entreprise = $1 and mois = '2020-01'`)).toBe(1);
    expect(await touche(e.gerant.id, `delete from achats.tej_depot where entreprise = $1 and mois = '2020-01'`)).toBe(0);
  });

  it('le cabinet lit avec la comptabilité, et prépare seulement si son mandat porte les déclarations', async () => {
    for (const [perimetre, attendu] of [[['comptabilite'], 403], [['comptabilite', 'declarations'], 201]] as const) {
      const e = await entreprise();
      await unMois(e);
      const associe = await personne('Sami Jlassi');
      const cab = (await appeler('POST', '/cabinets', associe.jeton, { nom: 'Jlassi Conseil' })).corps;
      const mandat = String((await appeler('POST', `/entreprises/${e.ent}/mandat`, e.gerant.jeton, { codeCabinet: String(cab.code), perimetre })).corps.mandat);
      expect((await appeler('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, associe.jeton)).statut).toBe(200);
      const v = await e.voir(associe.jeton);
      expect([v.certificats.length, v.total.retenue, v.declarant.manques]).toEqual([3, '214.200', []]);
      const p = await e.preparer(associe.jeton);
      expect(p.statut, perimetre.join(' + ')).toBe(attendu);
      if (attendu === 403) continue;
      // Le cabinet voit son nom ; l'entreprise, qui ne connaît pas ses personnes, lit que c'est lui.
      const depose = await e.noter(p.corps.depot ?? '', { etat: 'depose', le: AUJOURDHUI }, associe.jeton);
      expect(depose.corps.depots.map((d) => [d.preparePar, d.deposePar])).toEqual([['Sami Jlassi', 'Sami Jlassi']]);
      expect((await e.voir()).depots.map((d) => [d.preparePar, d.etat])).toEqual([[null, 'depose']]);
      expect((await e.preparer()).corps.motif).toMatch(/ sont déjà déposées, le .* par le cabinet comptable, et rien n'a changé depuis\.$/);
    }
  });
});

describe('la fiche du fournisseur, et l\'export', () => {
  it('sa carte d\'identité, sa naissance et son pays suivent sa fiche ; dire la nature d\'un achat ne réécrit pas le livre', async () => {
    const e = await entreprise();
    const tiers = async () => (await admin.query(`select ref_v10, nature, identifiant, type_identifiant, naissance::text from socle.tiers where entreprise = $1 and ref_v10 like 's%' order by ref_v10`, [e.ent])).rows;
    expect(await tiers()).toEqual([
      { ref_v10: 's1', nature: 'societe', identifiant: '1234567A/A/M/000', type_identifiant: 'matricule', naissance: null },
      { ref_v10: 's2', nature: 'personne', identifiant: '01234567', type_identifiant: 'cin', naissance: '1961-04-07' },
      { ref_v10: 's3', nature: 'etranger', identifiant: null, type_identifiant: null, naissance: null },
    ]);
    // Un fournisseur tunisien qui facture en euros : sa fiche le dit, et ses retenues entrent au fichier.
    await e.envoyer('suppliers', 's3', { ...etranger, resident: true });
    expect((await tiers())[2]?.nature).not.toBe('etranger');

    await e.envoyer('purchases', 'a1', achat('a1', 's1', 1000, 3, [['r1', jour(10), 1154.3]]));
    const livre = async () => (await admin.query('select id, date_ecriture::text, statut from compta.ecriture where entreprise = $1 order by id', [e.ent])).rows;
    const avant = await livre();
    expect(avant.length).toBeGreaterThan(0);
    const dernier = new Date(Date.UTC(Number(MOIS.slice(0, 4)), Number(MOIS.slice(5)), 0)).toISOString().slice(0, 10);
    const valide = await appeler('POST', `/entreprises/${e.ent}/compta/valider`, e.gerant.jeton, { jusqua: dernier });
    expect(valide.statut, JSON.stringify(valide.corps)).toBe(200);
    const validees = await livre();
    await e.envoyer('purchases', 'a1', achat('a1', 's1', 1000, 3, [['r1', jour(10), 1154.3]], { natureRS: 'honoraires' }));
    expect((await e.voir()).certificats.map((c) => [c.nature, c.manques])).toEqual([['honoraires', []]]);
    expect(await livre()).toEqual(validees);
  });

  it('les fichiers partent avec l\'export de l\'entreprise et reviennent à l\'identique', async () => {
    const e = await entreprise();
    await unMois(e);
    const d = (await e.preparer()).corps.depot ?? '';
    await e.noter(d, { etat: 'depose', le: AUJOURDHUI });
    const lire = async (c: pg.Client) => (await c.query('select * from achats.tej_depot where entreprise = $1', [e.ent])).rows;
    const avant = await lire(admin);
    const fichier = await exporter(admin, e.ent);
    const base = await baseNeuve('skanfact_test_tej');
    const cible = new pg.Client({ connectionString: base.admin });
    await cible.connect();
    try {
      await restaurer(cible, fichier);
      expect(await lire(cible)).toEqual(avant);
      expect(avant).toHaveLength(1);
    } finally { await cible.end(); await base.jeter(); }
  }, 120_000);
});
