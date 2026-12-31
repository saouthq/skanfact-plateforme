// L'abonnement des cabinets (1.120.0 ; 0172 ; docs/abonnement.md C22 ; docs/cadrage/07-offres-et-prix.md, décidé avec
// Skander le 23/10/2026), par l'API. Ce que le serveur garantit :
//   - trois dossiers tenus gratuits ; le quatrième fixe l'anniversaire, et sa facture se prépare et s'émet seule, au nom
//     de l'entreprise SkanFact : 60 DT HT par dossier payant ; un second tour n'en fait pas deux ; payée en ligne, elle
//     paie l'année ;
//   - un dossier ajouté en cours d'année se rattrape au prorata de ses jours sur la facture suivante ; le plafond limite
//     la facture ;
//   - sans paiement après l'échéance et la grâce : les dossiers payants en lecture seule (la saisie du cabinet refusée),
//     les gratuits ouverts, la création d'un dossier tenu fermée ; payé, tout se rouvre ;
//   - un dossier que son client a rejoint ne compte plus ; seul un associé lit l'abonnement.

import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { CLE_DU_COFFRE_D_ESSAI } from '../../serveur/coffre.ts';
import { plusJours } from '../../serveur/abonnement/etat.ts';
import { facturerLesCabinets, facturerUnCabinet, routesAbonnementCabinet, tourDuFacturier } from '../../serveur/abonnement/cabinet.ts';
import { compteDe } from '../../serveur/service/tours.ts';
import { motsDuRattrapage } from '../../serveur/abonnement/factures.ts';
import { routesAbonnement } from '../../serveur/abonnement/routes.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { declarerGestesMessagerie } from '../../serveur/messagerie/gestes.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { peut } from '../../serveur/porte/porte.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';
import { prevoir, type Regles } from '../../web/console/src/cabinet.ts';
import { konnectSimule } from '../konnect-simule.ts';

const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'abonnement-cabinet-')), 'veille.json');
const jour = aujourdhuiATunis();
let konnect: Awaited<ReturnType<typeof konnectSimule>>;
let ctx: Contexte;
let app: FastifyInstance;

type Corps = Record<string, unknown>;
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Corps }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
const adresse = (qui: string) => `ab-cabinet-${qui}${++n}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
async function personne(qui: string, nom = `Personne ${qui}`) {
  const email = adresse(qui);
  await appeler('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  const utilisateur = String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id);
  return { email, jeton, utilisateur };
}
async function direction() {
  const p = await personne('amira', 'Amira Équipe');
  const qui = await quiEst(ctx, p.jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, p.email, 'direction', 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email: p.email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const k = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), Date.now()) });
  expect(k.corps.etat, JSON.stringify(k.corps)).toBe('connecte');
  return { appli: p.jeton, console: String(k.corps.jeton) };
}
// Un cabinet et son associé (le code du téléphone en place : les gestes du cabinet le demandent).
async function cabinet(nom: string) {
  const associe = await personne('associe', `Associé de ${nom}`);
  await appeler('POST', '/moi/code', associe.jeton, { methode: 'application' });
  const c = await appeler('POST', '/cabinets', associe.jeton, { nom });
  expect(c.statut, JSON.stringify(c.corps)).toBe(201);
  return { id: String(c.corps.id), associe };
}
const creer = async (c: { id: string; associe: { jeton: string } }, raisonSociale: string) => {
  const r = await appeler('POST', `/cabinets/${c.id}/dossiers`, c.associe.jeton, { raisonSociale });
  return { statut: r.statut, id: String(r.corps.entreprise ?? ''), motif: String(r.corps.motif ?? '') };
};
type Abo = { etat: Corps; depuis: string | null; payeJusquAu: string | null; dossiers: { id: string; nom: string; payant: boolean }[];
  prochainDossier: Corps; prochaine: Corps | null; factures: { pieces: { type: string; numero: string; net: string; reste: string | null; statut: string; payable: boolean }[] } | null };
const sonAbonnement = async (c: { id: string; associe: { jeton: string } }) => {
  const r = await appeler('GET', `/cabinets/${c.id}/abonnement`, c.associe.jeton);
  expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  return r.corps as unknown as Abo;
};
const sesFactures = async (c: { id: string }) => (await admin.query(
  'select debut::text, fin::text, echeance::text, montant_ht, cardinality(dossiers) n, cardinality(rattrapes) r from plateforme.facture_cabinet where cabinet = $1 order by debut', [c.id])).rows as
  { debut: string; fin: string; echeance: string; montant_ht: bigint; n: number; r: number }[];
async function attendreLaFacture(c: { id: string }, combien = 1) {
  await expect.poll(async () => Number((await admin.query('select count(*) n from plateforme.facture_cabinet where cabinet = $1', [c.id])).rows[0].n),
    { timeout: 15_000, interval: 200 }).toBe(combien);
}
// Payer en ligne une facture : chez Konnect, puis la page de retour de l'espace client.
async function payerEnLigne(c: { id: string; associe: { jeton: string } }, numero: string) {
  const r = await appeler('POST', `/cabinets/${c.id}/abonnement/payer`, c.associe.jeton, { numero });
  expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  const ref = String(r.corps.adresse).split('/').pop() ?? '';
  const retour = new URL(await konnect.payer(ref, { avis: false }));
  const fragment = new URLSearchParams(retour.hash.slice(1));
  expect((await appeler('POST', '/espace/paiement', undefined, { paiement: fragment.get('paiement'), s: fragment.get('s') })).corps).toMatchObject({ etat: 'encaisse', numero });
}

let amira: Awaited<ReturnType<typeof direction>>;
let editeur: string;

beforeAll(async () => {
  await admin.connect();
  await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
    select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
  konnect = await konnectSimule();
  ctx = {
    pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} },
    paiement: { konnect: konnect.base, coffre: CLE_DU_COFFRE_D_ESSAI, adresse: () => 'https://skanfact.exemple.tn' },
    factureAuChoix: true,
  };
  declarerGestesVentes(); declarerGestesCompta(); declarerGestesMessagerie();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx), ...routesCabinet(ctx), ...routesConsole(ctx, { veille }),
    ...routesAbonnement(ctx), ...routesAbonnementCabinet(ctx)]);
  await app.ready();
  amira = await direction();
  editeur = String((await appeler('POST', '/entreprises', amira.appli, { raisonSociale: 'SkanFact Éditions SARL' })).corps.id);
  await admin.query('delete from plateforme.facture_abonnement');
  await admin.query('delete from plateforme.facture_cabinet');
  await admin.query('delete from plateforme.editeur');
  expect((await appeler('POST', '/console/reglages/factures/editeur', amira.console, { entreprise: editeur, motif: 'Nos factures naissent ici' })).statut).toBe(200);
  expect((await appeler('GET', `/entreprises/${editeur}/dossier-v10`, amira.appli)).statut).toBe(200);
  // La fiche de l'entreprise SkanFact porte son RIB (CONS3-1) : sans lui, aucune facture ne part seule.
  expect((await admin.query(`update socle.dossier_v10 set contenu = contenu || '{"rib": "10006012345678901234"}'::jsonb where entreprise = $1 and collection = '_racine' and cle = 'company'`, [editeur])).rowCount).toBe(1);
  expect((await appeler('PUT', `/entreprises/${editeur}/paiement-en-ligne`, amira.appli, { portefeuille: `portefeuille-cab-${Date.now()}`, cle: 'sk_test_cle-de-l-api-konnect-b3f2' })).statut).toBe(200);
});
afterAll(async () => { await app.close(); await konnect.fermer(); await admin.end(); await pool.end(); });

describe('l\'abonnement d\'un cabinet', () => {
  it('trois dossiers tenus gratuits ; le quatrième fixe l\'anniversaire, et sa facture s\'émet seule ; payée en ligne, elle paie l\'année', async () => {
    const c = await cabinet('Cabinet des Gratuits');
    for (const nom of ['Boulangerie Une', 'Épicerie Deux', 'Pressing Trois']) expect((await creer(c, nom)).statut).toBe(201);
    let a = await sonAbonnement(c);
    expect(a.etat).toEqual({ etat: 'gratuit' });
    expect(a.dossiers.map((d) => d.payant)).toEqual([false, false, false]);
    // Avant le quatrième : ce qu'il coûtera.
    expect(a.prochainDossier).toMatchObject({ rang: 4, payant: true, prixHt: '60.000', abonne: false });
    expect(await sesFactures(c)).toEqual([]);
    expect((await creer(c, 'Librairie Quatre')).statut).toBe(201);
    await attendreLaFacture(c);
    // La période : un an depuis aujourd'hui ; quinze jours pour la régler ; un dossier payant, 60 DT HT.
    const fin = plusJours(`${Number(jour.slice(0, 4)) + 1}${jour.slice(4)}`, -1);
    expect(await sesFactures(c)).toEqual([{ debut: jour, fin, echeance: plusJours(jour, 15), montant_ht: 60000n, n: 1, r: 0 }]);
    a = await sonAbonnement(c);
    expect(a.depuis).toBe(jour);
    expect(a.etat).toMatchObject({ etat: 'a_payer', echeance: plusJours(jour, 15) });
    expect(a.dossiers.map((d) => [d.nom, d.payant])).toEqual([['Boulangerie Une', false], ['Épicerie Deux', false], ['Pressing Trois', false], ['Librairie Quatre', true]]);
    // 60 HT + 11,400 de TVA + 1 de timbre : émise, à payer en ligne.
    expect(a.factures?.pieces).toEqual([expect.objectContaining({ type: 'facture', net: '72.400', reste: '72.400', statut: 'a_payer', payable: true })]);
    // Un second tour ne la refait pas.
    expect(await facturerLesCabinets(ctx, { cabinet: c.id })).toEqual({ periodes: 0, emises: 0, vides: 0, refusees: 0 });
    // L'e-mail « facture prête » part à ses associés (C20) : la facture est dans la liste à annoncer, avec leur adresse.
    const id = String((await admin.query('select id from plateforme.facture_cabinet where cabinet = $1', [c.id])).rows[0].id);
    const aAnnoncer = async () => ((await admin.query('select plateforme.factures_a_annoncer() l')).rows[0].l as { facture: string; nature: string; adresses: string[] }[])
      .filter((x) => x.facture === id).map((x) => ({ nature: x.nature, adresses: x.adresses }));
    expect(await aAnnoncer()).toEqual([{ nature: 'emise', adresses: [c.associe.email] }]);
    // Payée en ligne : l'abonnement court jusqu'à la fin de sa période.
    await payerEnLigne(c, a.factures?.pieces[0]?.numero ?? '');
    a = await sonAbonnement(c);
    expect(a.etat).toEqual({ etat: 'actif', jusquAu: fin });
    expect(a.payeJusquAu).toBe(fin);
    // Payée avant d'être annoncée : seul le reçu part (la règle des factures d'abonnement, C20).
    expect(await aAnnoncer()).toEqual([{ nature: 'payee', adresses: [c.associe.email] }]);
  });

  // CONS3-2 (1.389.1 ; 0239) : la facture d'un cabinet est une de nos factures — la console la compte dans « Nos
  // factures », dans « Qui doit encore » puis dans l'encaissé, et chacune mène à la fiche du cabinet.
  it('la facture d\'un cabinet compte dans Nos factures, dans ce qui reste à encaisser puis dans l\'encaissé de la console', async () => {
    const c = await cabinet('Cabinet de la Console');
    for (const nom of ['Atelier Un', 'Atelier Deux', 'Atelier Trois', 'Atelier Quatre']) expect((await creer(c, nom)).statut).toBe(201);
    await attendreLaFacture(c);
    const numero = (await sonAbonnement(c)).factures?.pieces[0]?.numero ?? '';
    expect(numero).not.toBe('');
    const mois = jour.slice(0, 7);
    type L = { numero: string; entreprise: { id: string; nom: string; cabinet: boolean } };
    const nos = await appeler('GET', `/console/nos-factures?mois=${mois}&n=200`, amira.console);
    expect(nos.statut, JSON.stringify(nos.corps)).toBe(200);
    expect((nos.corps.lignes as L[]).find((l) => l.numero === numero)?.entreprise).toEqual({ id: c.id, nom: 'Cabinet de la Console', cabinet: true });
    let pai = await appeler('GET', `/console/paiements?mois=${mois}&n=200`, amira.console);
    expect(pai.statut, JSON.stringify(pai.corps)).toBe(200);
    const doit = (pai.corps.doivent as (L & { reste: string })[]).find((d) => d.numero === numero);
    expect(doit).toMatchObject({ reste: '72.400', entreprise: { id: c.id, cabinet: true } });
    const avant = String((pai.corps.encaisse as Corps).total);
    // Une entreprise SkanFact qui a émis la facture d'un cabinet ne se remplace plus (0240 : ses factures y vivent).
    const autre = String((await appeler('POST', '/entreprises', amira.appli, { raisonSociale: 'Autre Éditrice SARL' })).corps.id);
    const change = await appeler('POST', '/console/reglages/factures/editeur', amira.console, { entreprise: autre, motif: 'Changer d\'avis' });
    expect(change.statut).toBe(403);
    expect(String(change.corps.motif)).toMatch(/ne se change plus/);
    expect((((await appeler('GET', '/console/reglages', amira.console)).corps.factures as { editeur: { factures: number; sansRib: boolean } }).editeur))
      .toMatchObject({ sansRib: false });
    await payerEnLigne(c, numero);
    pai = await appeler('GET', `/console/paiements?mois=${mois}&n=200`, amira.console);
    expect((pai.corps.doivent as L[]).some((d) => d.numero === numero)).toBe(false);
    expect(((pai.corps.recus as Corps).lignes as (L & { montant: string })[]).find((r) => r.numero === numero))
      .toMatchObject({ montant: '72.400', entreprise: { id: c.id, cabinet: true } });
    expect(Math.round((Number((pai.corps.encaisse as Corps).total) - Number(avant)) * 1000)).toBe(72400);
    // (1.390.496) Sa fiche le dit aussi : ce qu'il a versé, comment il paie d'habitude, et sa facture puis son règlement dans son histoire.
    const f = (await appeler('GET', `/console/cabinets/${c.id}`, amira.console)).corps as { paye: string; habitude: { n: number; jours: number; moyen: string | null }; histoire: { lignes: Corps[]; comptes: Record<string, number> } };
    expect([f.paye, f.habitude.n, f.habitude.jours]).toEqual(['72.400', 1, -15]);
    const factures = (f as unknown as { factures: { lignes: Corps[] } }).factures;
    expect(factures.lignes).toEqual([expect.objectContaining({ numero, etat: 'payee', reste: '0.000', dossiers: 1, rattrapes: 0 })]);
    const argent = f.histoire.lignes.filter((l) => l.famille === 'argent');
    expect(argent.map((l) => l.sorte)).toEqual(['reglement', 'facture']);
    expect(argent[0]).toMatchObject({ montant: '72.400', numero });
    expect(argent[1]).toMatchObject({ numero, net: '72.400', ht: '60.000', dossiers: 1 });
    expect([f.histoire.comptes.argent, f.histoire.lignes.find((l) => l.sorte === 'dossiers_ouverts')]).toEqual([2, expect.objectContaining({ n: 4 })]);
    // (1.390.517) « Croissance » le compte une fois parmi les abonnés arrivés ce mois-ci, à ce qu'il paie par an, sans compter ses dossiers comme des inscrits. Rangé avec les tests, il n'y est plus :
    // l'écart est lui seul (la base sert à plusieurs fichiers).
    const ceMois = async () => {
      const m = ((await appeler('GET', '/console/croissance', amira.console)).corps.mois as { abonnes: number; parAnHt: string; arrives: { n: number }; inscrits: { n: number } }[]).at(-1);
      return [m?.abonnes ?? 0, Math.round(Number(m?.parAnHt) * 1000), m?.arrives.n ?? 0, m?.inscrits.n ?? 0];
    };
    const avecLui = await ceMois();
    await admin.query('insert into plateforme.cabinet_test (cabinet, motif, par, le) values ($1, $2, $3, now())', [c.id, 'Un cabinet d\'essai', c.associe.utilisateur]);
    try {
      const sansLui = await ceMois();
      expect(avecLui.map((x, i) => x - (sansLui[i] ?? 0))).toEqual([1, 60_000, 1, 0]);
    } finally { await admin.query('delete from plateforme.cabinet_test where cabinet = $1', [c.id]); }
  });

  // CONS3-1 (1.389.2) : la facture d'un cabinet passe le contrôle de l'émission à la main — sans RIB à la fiche de
  // l'entreprise SkanFact, elle ne part pas, et sa période garde la raison pour « À décider ».
  it('sans RIB à la fiche de l\'entreprise SkanFact, la facture d\'un cabinet ne part pas et sa raison se garde', async () => {
    const rib = async (v: string | null) => {
      await admin.query(`update socle.dossier_v10 set contenu = case when $2::text is null then contenu - 'rib' else contenu || jsonb_build_object('rib', $2::text) end
        where entreprise = $1 and collection = '_racine' and cle = 'company'`, [editeur, v]);
    };
    await rib(null);
    try {
      const c = await cabinet('Cabinet Sans RIB');
      for (const nom of ['Kiosque Un', 'Kiosque Deux', 'Kiosque Trois', 'Kiosque Quatre']) expect((await creer(c, nom)).statut).toBe(201);
      await expect.poll(async () => (await admin.query('select motif from plateforme.facture_cabinet_refus where cabinet = $1', [c.id])).rows[0]?.motif ?? null,
        { timeout: 15_000, interval: 200 }).toMatch(/RIB/);
      // La console le dit dans ses Réglages, là où l'entreprise SkanFact se désigne (0240).
      const reg = await appeler('GET', '/console/reglages', amira.console);
      expect((reg.corps.factures as { editeur: { sansRib: boolean } }).editeur.sansRib).toBe(true);
      expect(await sesFactures(c)).toEqual([]);
      expect(Number((await admin.query("select count(*) n from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and cle like $2", [editeur, `cabinet-${c.id}-%`])).rows[0].n)).toBe(0);
      // (1.390.5, CP-1) « Ta facture se prépare » annonce CETTE facture-là : la période qui court, un dossier payant, 60 DT
      // HT, à régler dans quinze jours — pas celle de l'an prochain, qui comptait le dossier deux fois (120 DT, dans un an).
      const enAttente = await sonAbonnement(c);
      expect(enAttente.etat).toMatchObject({ etat: 'a_facturer' });
      expect(enAttente.prochaine).toMatchObject({ debut: jour, echeance: plusJours(jour, 15), dossiers: 1, rattrapages: [], totalHt: '60.000' });
      expect(((await appeler('GET', `/console/cabinets/${c.id}`, amira.console)).corps.abonnement as { refus: string | null }).refus).toMatch(/RIB/);
      // (CONS3-6) Le RIB posé, au tour du lendemain la facture part : le refus de sa période s'efface, la fiche ne dit
      // plus « ne s'est pas faite seule » au-dessus de la facture faite.
      await rib('10006012345678901234');
      await admin.query("update plateforme.facture_cabinet_refus set le = le - interval '25 hours' where cabinet = $1", [c.id]);
      expect(await facturerLesCabinets(ctx, { cabinet: c.id })).toMatchObject({ periodes: 1, emises: 1, refusees: 0 });
      expect((await admin.query('select 1 from plateforme.facture_cabinet_refus where cabinet = $1', [c.id])).rowCount).toBe(0);
      expect(((await appeler('GET', `/console/cabinets/${c.id}`, amira.console)).corps.abonnement as { refus: string | null }).refus).toBeNull();
      // Un tour de plus qui trouverait la période déjà émise (deux tours ensemble) : rien de noté comme refus.
      const debut = String((await admin.query('select debut::text d from plateforme.facture_cabinet where cabinet = $1', [c.id])).rows[0].d);
      const proprio = String((await admin.query("select utilisateur from socle.membre where entreprise = $1 and 'proprietaire' = any(roles) limit 1", [editeur])).rows[0].utilisateur);
      expect(await enTantQue(pool, proprio, (tx) => facturerUnCabinet(tx, c.id, debut, proprio, jour))).toBe('deja');
      expect((await admin.query('select 1 from plateforme.facture_cabinet_refus where cabinet = $1', [c.id])).rowCount).toBe(0);
    } finally { await rib('10006012345678901234'); }
  });

  it('un dossier ajouté en cours d\'année se rattrape au prorata de ses jours sur la facture suivante', async () => {
    const c = await cabinet('Cabinet du Rattrapage');
    const ids: string[] = [];
    for (const nom of ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']) ids.push((await creer(c, `Dossier ${nom}`)).id);
    await attendreLaFacture(c);
    // L'histoire, reculée : l'abonnement a commencé il y a 400 jours avec le quatrième dossier ; le cinquième est arrivé
    // il y a 100 jours ; la facture de la première période ne comptait que le quatrième.
    const depuis = plusJours(jour, -400);
    await admin.query('update plateforme.abonnement_cabinet set depuis = $2 where cabinet = $1', [c.id, depuis]);
    await admin.query("update socle.entreprise set cree_le = ($1::date - 500)::timestamp at time zone 'Africa/Tunis' + (rang * interval '1 minute') from unnest($2::uuid[]) with ordinality u(id, rang) where entreprise.id = u.id",
      [jour, ids.slice(0, 3)]);
    await admin.query("update socle.entreprise set cree_le = $2::date::timestamp at time zone 'Africa/Tunis' + interval '9 hours' where id = $1", [ids[3], depuis]);
    await admin.query("update socle.entreprise set cree_le = $2::date::timestamp at time zone 'Africa/Tunis' + interval '9 hours' where id = $1", [ids[4], plusJours(jour, -100)]);
    await admin.query('update plateforme.facture_cabinet set debut = $2, fin = $3, echeance = $4, dossiers = $5 where cabinet = $1',
      [c.id, depuis, plusJours(`${Number(depuis.slice(0, 4)) + 1}${depuis.slice(4)}`, -1), plusJours(depuis, 15), [ids[3]]]);
    expect(await facturerLesCabinets(ctx, { cabinet: c.id })).toMatchObject({ periodes: 1, emises: 1 });
    const debut = `${Number(depuis.slice(0, 4)) + 1}${depuis.slice(4)}`;
    // Le rattrapage du cinquième : de son jour d'arrivée à la fin de la période d'avant, sur les jours de cette période.
    const sur = Math.round((Date.parse(debut) - Date.parse(depuis)) / 86_400_000);
    const jours = Math.round((Date.parse(debut) - Date.parse(plusJours(jour, -100))) / 86_400_000);
    const rattrapage = (60000n * BigInt(jours) * 2n + BigInt(sur)) / (2n * BigInt(sur));
    const f = (await sesFactures(c)).find((x) => x.debut === debut);
    expect(f).toMatchObject({ n: 2, r: 1, montant_ht: 120000n + rattrapage });
    // Le rattrapage est bien sur la pièce, à sa ligne.
    const piece = (await admin.query("select contenu from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and cle = $2",
      [editeur, `cabinet-${c.id}-${debut}`])).rows[0]?.contenu as { lines: { qty: number; unitPrice: unknown; description: string }[] };
    expect(piece.lines).toHaveLength(2);
    expect(piece.lines[1]?.description).toBe(`Du ${plusJours(jour, -100).split('-').reverse().join('/')} au ${plusJours(debut, -1).split('-').reverse().join('/')} : ${jours} jours sur ${sur}`);
    // (1.390.517) « Croissance » le reconnaît à son nom, pour ne compter que ce qui revient : les mots de la facture sont ceux qu'elle cherche, et seule cette ligne les porte.
    const noms = (await admin.query('select l.designation from ventes.piece p join ventes.ligne l on l.piece = p.id where p.entreprise = $1 and p.ref_v10 = $2 order by l.rang', [editeur, `cabinet-${c.id}-${debut}`])).rows as { designation: string }[];
    expect(noms.map((l) => motsDuRattrapage().includes(l.designation))).toEqual([false, true]);
  });

  it('le plafond limite la facture : une seule ligne, au plafond annuel', async () => {
    const c = await cabinet('Cabinet du Plafond');
    // 3 gratuits + 34 payants : 34 × 60 = 2 040 DT, au-delà des 1 990 DT du plafond. Les 36 premiers sont créés sans que
    // la facture parte ; elle part au 37e, et compte tous les payants de ce jour.
    ctx.factureAuChoix = false;
    try {
      for (let i = 1; i <= 36; i++) expect((await creer(c, `Client numéro ${i}`)).statut).toBe(201);
    } finally { ctx.factureAuChoix = true; }
    expect((await creer(c, 'Client numéro 37')).statut).toBe(201);
    await attendreLaFacture(c);
    const calc = (await admin.query('select plateforme.calcul_facture_cabinet($1, $2::date, $2::date) v', [c.id, jour])).rows[0].v as Corps;
    expect(calc).toMatchObject({ brutHt: '2040000', totalHt: '1990000', plafonne: true });
    // (1.390.496) « Et avec vingt dossiers ? », sur sa fiche dans la console, compte comme cette facture : deux calculs, un chiffre, quelle que soit sa règle.
    for (const [gratuits, prix, plafond] of [[null, null, null], [0, null, null], [36, null, null], [37, null, null], [null, 45500, null], [10, 45500, 500000]]) {
      await admin.query('insert into plateforme.faveur_cabinet (cabinet, gratuits, prix_dossier, plafond) values ($1, $2, $3, $4) on conflict (cabinet) do update set gratuits = $2, prix_dossier = $3, plafond = $4', [c.id, gratuits, prix, plafond]);
      const regles = ((await appeler('GET', `/console/cabinets/${c.id}`, amira.console)).corps.abonnement as { regles: Regles }).regles;
      const x = (await admin.query('select plateforme.calcul_facture_cabinet($1, $2::date, $2::date) v', [c.id, jour])).rows[0].v as { dossiers: unknown[]; totalHt: string; plafonne: boolean };
      expect(prevoir(37, regles), JSON.stringify([gratuits, prix, plafond])).toEqual({ payants: x.dossiers.length, ht: x.totalHt, plafonne: x.plafonne });
    }
    await admin.query('delete from plateforme.faveur_cabinet where cabinet = $1', [c.id]);
    expect(await sesFactures(c)).toEqual([expect.objectContaining({ montant_ht: 1990000n, n: 34, r: 0 })]);
    const piece = (await admin.query("select contenu from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and cle = $2",
      [editeur, `cabinet-${c.id}-${jour}`])).rows[0]?.contenu as { lines: { qty: number; unitPrice: unknown }[] };
    expect(piece.lines).toEqual([expect.objectContaining({ qty: 1, unitPrice: 1990 })]);
  });

  it('sans paiement après l\'échéance et la grâce : les payants en lecture seule, les gratuits ouverts, la création fermée ; payé, tout se rouvre', async () => {
    const c = await cabinet('Cabinet en Retard');
    const ids: string[] = [];
    for (const nom of ['Gratuit A', 'Gratuit B', 'Gratuit C', 'Payant D']) ids.push((await creer(c, nom)).id);
    await attendreLaFacture(c);
    // L'échéance est passée depuis dix jours (la grâce : sept).
    await admin.query('update plateforme.facture_cabinet set echeance = $2 where cabinet = $1', [c.id, plusJours(jour, -10)]);
    let a = await sonAbonnement(c);
    expect(a.etat).toMatchObject({ etat: 'lecture_seule', depuis: plusJours(jour, -2) });
    const qui = { utilisateur: c.associe.utilisateur };
    const saisir = (ent: string) => enTantQue(pool, c.associe.utilisateur, (tx) => peut(tx, qui, ent, 'compta.ecritures.saisir', true));
    const bloque = await saisir(ids[3] ?? '');
    expect(bloque).toMatchObject({ ok: false, raison: 'condition', bouton: 'compte.cabinet.gerer' });
    expect(JSON.stringify(bloque)).toContain(`en lecture seule depuis le ${plusJours(jour, -2).split('-').reverse().join('/')}`);
    expect((await saisir(ids[0] ?? '')).ok).toBe(true);
    // Parler au client reste ouvert ; lire aussi.
    { const m = await enTantQue(pool, c.associe.utilisateur, (tx) => peut(tx, qui, ids[3] ?? '', 'messagerie.ecrire', true)); expect(m.ok, JSON.stringify(m)).toBe(true); }
    // La création d'un dossier tenu se ferme, et le dit.
    const refus = await creer(c, 'Un de plus');
    expect(refus.statut).toBe(403);
    expect(refus.motif).toMatch(/attend son paiement/);
    // Payé : tout se rouvre.
    await payerEnLigne(c, a.factures?.pieces[0]?.numero ?? '');
    a = await sonAbonnement(c);
    expect(a.etat).toMatchObject({ etat: 'actif' });
    expect((await saisir(ids[3] ?? '')).ok).toBe(true);
    expect((await creer(c, 'Un de plus')).statut).toBe(201);
  });

  it('un dossier que son client rejoint ne compte plus ; seul un associé lit l\'abonnement', async () => {
    const c = await cabinet('Cabinet qui Convertit');
    const ids: string[] = [];
    for (const nom of ['Premier', 'Deuxième', 'Troisième', 'Quatrième']) ids.push((await creer(c, nom)).id);
    await attendreLaFacture(c);
    expect((await sonAbonnement(c)).dossiers.filter((d) => d.payant).map((d) => d.nom)).toEqual(['Quatrième']);
    // Le client du premier rejoint son dossier (0155) : il n'est plus tenu ; le quatrième devient gratuit.
    await admin.query('update socle.entreprise set tenue_par = null where id = $1', [ids[0]]);
    const a = await sonAbonnement(c);
    expect(a.dossiers.map((d) => [d.nom, d.payant])).toEqual([['Deuxième', false], ['Troisième', false], ['Quatrième', false]]);
    expect(a.prochaine).toMatchObject({ dossiers: 0, totalHt: '0.000' });
    // Un collaborateur du cabinet ne lit pas l'abonnement.
    const collab = await personne('collab');
    await appeler('POST', '/moi/code', collab.jeton, { methode: 'application' });
    const inv = await appeler('POST', `/cabinets/${c.id}/invitations`, c.associe.jeton, { email: collab.email, role: 'revision' });
    expect(inv.statut, JSON.stringify(inv.corps)).toBe(201);
    const rej = await appeler('POST', '/invitations/accepter', collab.jeton, { jeton: inv.corps.jeton });
    expect(rej.statut, JSON.stringify(rej.corps)).toBe(200);
    const lu = await appeler('GET', `/cabinets/${c.id}/abonnement`, collab.jeton);
    expect(lu.statut).toBe(403);
  });

  it('la console : les règles des cabinets se préparent et se retirent, la fiche dit l\'abonnement, « À décider » la facture qui ne s\'est pas faite', async () => {
    const c = await cabinet('Cabinet de la Console');
    for (const nom of ['Alpha', 'Bêta', 'Gamma', 'Delta']) expect((await creer(c, `Dossier ${nom}`)).statut).toBe(201);
    await attendreLaFacture(c);
    // Les règles du jour, en millimes.
    let r = await appeler('GET', '/console/reglages', amira.console);
    expect(r.statut).toBe(200);
    const cabinets = () => r.corps.cabinets as { duJour: Record<string, { valeur: string } | null>; aVenir: { code: string; valeur: string; aPartirDu: string }[]; cabinets: number };
    expect(cabinets().duJour.prix_dossier?.valeur).toBe('60000');
    expect(cabinets().duJour.gratuits?.valeur).toBe('3');
    // Un nouveau prix, tapé en dinars, avec le préavis ; la base le date et le note au journal.
    const preavis = (r.corps.preavis as { jours: number } | null)?.jours ?? 0;
    const date = plusJours(jour, preavis);
    expect((await appeler('POST', '/console/reglages/cabinet', amira.console, { code: 'prix_dossier', valeur: '75,500', aPartirDu: date, motif: 'Essai du prix' })).statut).toBe(201);
    expect((await appeler('POST', '/console/reglages/cabinet', amira.console, { code: 'gratuits', valeur: 'trois', aPartirDu: date, motif: 'Essai' })).corps).toMatchObject({ champ: 'valeur' });
    // Un montant rond se lit en dinars aussi (« 2 000 » : deux mille dinars, jamais deux mille millimes).
    expect((await appeler('POST', '/console/reglages/cabinet', amira.console, { code: 'plafond', valeur: '2 000', aPartirDu: date, motif: 'Essai du plafond' })).statut).toBe(201);
    r = await appeler('GET', '/console/reglages', amira.console);
    expect(cabinets().aVenir).toEqual([expect.objectContaining({ code: 'plafond', valeur: '2000000', aPartirDu: date }),
      expect.objectContaining({ code: 'prix_dossier', valeur: '75500', aPartirDu: date })]);
    expect((await appeler('POST', '/console/reglages/cabinet/retirer', amira.console, { code: 'plafond', aPartirDu: date, motif: 'Essai fini' })).statut).toBe(200);
    // La prochaine facture du cabinet le compte déjà (elle commence après la date du nouveau prix).
    expect((await sonAbonnement(c)).prochaine).toMatchObject({ prixHt: '75.500', totalHt: '75.500' });
    expect((await admin.query("select count(*)::int n from plateforme.geste_console where geste = 'reglages.regle_cabinet' and motif = 'Essai du prix'")).rows[0].n).toBe(1);
    expect((await appeler('POST', '/console/reglages/cabinet/retirer', amira.console, { code: 'prix_dossier', aPartirDu: date, motif: 'Essai fini' })).statut).toBe(200);
    r = await appeler('GET', '/console/reglages', amira.console);
    expect(cabinets().aVenir).toEqual([]);
    // La fiche du cabinet : son abonnement, compté.
    const f = await appeler('GET', `/console/cabinets/${c.id}`, amira.console);
    expect(f.corps.abonnement).toMatchObject({ etat: { etat: 'a_payer' }, tenus: 4, payants: 1, factures: [expect.objectContaining({ montantHt: '60000', dossiers: 1 })] });
    // Une période qui ne s'est pas facturée seule : « À décider » la dit, avec son motif.
    const autre = await cabinet('Cabinet du Refus');
    await admin.query('insert into plateforme.facture_cabinet_refus (cabinet, debut, motif) values ($1, $2::date, $3)', [autre.id, jour, 'La fiche de SkanFact est incomplète.']);
    const accueil = await appeler('GET', '/console/accueil', amira.console);
    expect(accueil.corps.decider).toEqual(expect.arrayContaining([expect.objectContaining({ sorte: 'facture_cabinet', cabinet: { id: autre.id, nom: 'Cabinet du Refus' }, debut: jour, motif: 'La fiche de SkanFact est incomplète.' })]));
    // (NCONS-3) La fiche d'une entreprise ne la montre pas : elle n'est pas à elle (« un essai qui finit le — (NaN jours) »).
    const ficheEnt = await appeler('GET', `/console/entreprises/${editeur}`, amira.console);
    expect(ficheEnt.statut).toBe(200);
    expect(JSON.stringify(ficheEnt.corps)).not.toContain('facture_cabinet');
    await admin.query('delete from plateforme.facture_cabinet_refus where cabinet = $1', [autre.id]);
  });
  // (1.380.0 ; 0220) Demandé par Skander le 17/11/2026 : ouvrir plus de dossiers à UN cabinet sans changer la règle de tous.
  it('la console donne à UN cabinet ses dossiers gratuits, un délai, la suspension, l\'offert et son prix, sans toucher aux autres', async () => {
    const c = await cabinet('Cabinet de l\'Alpha'), temoin = await cabinet('Cabinet Témoin');
    const geste = (corps: Corps) => appeler('POST', `/console/cabinets/${c.id}/abonnement`, amira.console, corps);
    const fiche = async () => (await appeler('GET', `/console/cabinets/${c.id}`, amira.console)).corps.abonnement as
      { etat: Corps; payants: number; faveur: Corps; regles: Corps; gestes: string[]; histoire: { geste: string; motif: string }[] };
    // Avant tout geste : la règle de tout le monde, et les gestes de la direction.
    let f = await fiche();
    expect(f.faveur).toEqual({});
    expect(f.regles).toMatchObject({ gratuits: 3, gratuitsDeTous: 3, prixHt: '60000' });
    expect(f.gestes).toEqual(['gratuits', 'offrir', 'reporter', 'suspendre', 'prix', 'plafond']);
    // Un refus nomme son champ ; un motif est obligatoire ; une date passée se refuse.
    expect((await geste({ geste: 'gratuits', valeur: 'dix', motif: 'Alpha test' })).corps).toMatchObject({ champ: 'valeur' });
    expect((await geste({ geste: 'gratuits', valeur: '10', motif: 'x' })).statut).toBe(400);
    expect((await geste({ geste: 'offrir', jusquAu: jour, motif: 'Alpha test' })).statut).toBe(403);
    expect((await geste({ geste: 'delai', jusquAu: plusJours(jour, 30), motif: 'Alpha test' })).statut).toBe(403);
    // Dix dossiers gratuits pour lui : cinq dossiers tenus, aucun payant, aucune facture.
    expect((await geste({ geste: 'gratuits', valeur: '10', motif: 'Alpha test : dix dossiers' })).statut).toBe(200);
    for (const nom of ['Alpha Un', 'Alpha Deux', 'Alpha Trois', 'Alpha Quatre', 'Alpha Cinq']) expect((await creer(c, nom)).statut).toBe(201);
    let a = await sonAbonnement(c) as Abo & { regles: Corps; faveur: Corps };
    expect(a.etat).toEqual({ etat: 'gratuit' });
    expect(a.dossiers.map((d) => d.payant)).toEqual([false, false, false, false, false]);
    expect(a.prochainDossier).toMatchObject({ rang: 6, payant: false });
    expect(a.regles).toMatchObject({ gratuits: 10 });
    expect(a.faveur).toMatchObject({ gratuits: 10 });
    expect(await facturerLesCabinets(ctx, { cabinet: c.id })).toEqual({ periodes: 0, emises: 0, vides: 0, refusees: 0 });
    expect(await sesFactures(c)).toEqual([]);
    // Le cabinet d'à côté garde la règle de tout le monde : son quatrième dossier se paie.
    for (const nom of ['Témoin Un', 'Témoin Deux', 'Témoin Trois', 'Témoin Quatre']) expect((await creer(temoin, nom)).statut).toBe(201);
    expect((await sonAbonnement(temoin)).dossiers.map((d) => d.payant)).toEqual([false, false, false, true]);
    await attendreLaFacture(temoin);
    // Revenir à la règle de tous : ses deux derniers dossiers deviennent payants, et la facture part (120 DT HT) —
    // l'abonnement commence ce jour-là, sans qu'un dossier ait été créé.
    expect((await geste({ geste: 'gratuits-retirer', motif: 'Fin de l\'alpha' })).statut).toBe(200);
    a = await sonAbonnement(c) as typeof a;
    expect(a.etat).toEqual({ etat: 'a_facturer' });
    expect(a.dossiers.map((d) => d.payant)).toEqual([false, false, false, true, true]);
    // Reportée : rien ne part avant la date, et l'état le dit ; le report annulé, elle part.
    expect((await geste({ geste: 'reporter', jusquAu: plusJours(jour, 20), motif: 'On attend son accord' })).statut).toBe(200);
    expect(await facturerLesCabinets(ctx, { cabinet: c.id })).toEqual({ periodes: 0, emises: 0, vides: 0, refusees: 0 });
    expect((await sonAbonnement(c)).etat).toEqual({ etat: 'gratuit', reporteAu: plusJours(jour, 20) });
    expect((await geste({ geste: 'reporter-retirer', motif: 'Accord reçu' })).statut).toBe(200);
    // Par le tour du serveur, qui la compte à plat : sa trace ne garde que des nombres nommés, et la console n'en disait rien (1.390.523).
    expect(compteDe(await tourDuFacturier(ctx, { cabinet: c.id, entreprise: c.id }))).toEqual({ emises: 1, refusees: 0 });
    expect(await sesFactures(c)).toEqual([expect.objectContaining({ debut: jour, montant_ht: 120000n, n: 2 })]);
    // Un délai : la facture attend ; pas de lecture seule avant la date choisie (sans lui : l'échéance et la grâce).
    await admin.query('update plateforme.facture_cabinet set echeance = $2 where cabinet = $1', [c.id, plusJours(jour, -10)]);
    expect((await sonAbonnement(c)).etat).toMatchObject({ etat: 'lecture_seule', depuis: plusJours(jour, -2) });
    expect((await geste({ geste: 'delai', jusquAu: plusJours(jour, 30), motif: 'Il paie à la fin du mois' })).statut).toBe(200);
    expect((await sonAbonnement(c)).etat).toMatchObject({ etat: 'a_payer', lectureSeuleLe: plusJours(jour, 31), delaiJusquAu: plusJours(jour, 30) });
    // Suspendu : TOUS ses dossiers tenus en lecture seule (les gratuits aussi), la création refusée en le disant ; repris, tout se rouvre.
    const ids = (await sonAbonnement(c)).dossiers.map((d) => d.id);
    const qui = { utilisateur: c.associe.utilisateur };
    const saisir = (ent: string) => enTantQue(pool, c.associe.utilisateur, (tx) => peut(tx, qui, ent, 'compta.ecritures.saisir', true));
    expect((await saisir(ids[0] ?? '')).ok).toBe(true);
    expect((await geste({ geste: 'suspendre', motif: 'Essai de la suspension' })).statut).toBe(200);
    expect((await sonAbonnement(c)).etat).toEqual({ etat: 'lecture_seule', depuis: jour, raison: 'suspendu' });
    const bloque = await saisir(ids[0] ?? '');
    expect(bloque).toMatchObject({ ok: false, raison: 'condition' });
    expect(JSON.stringify(bloque)).toContain('SkanFact a suspendu');
    const refus = await creer(c, 'Un de trop');
    expect(refus.statut).toBe(403);
    expect(refus.motif).toMatch(/suspendu/);
    expect((await fiche()).gestes).toContain('reprendre');
    expect((await geste({ geste: 'suspendre', motif: 'Deux fois' })).statut).toBe(403);
    expect((await geste({ geste: 'reprendre', motif: 'Essai fini' })).statut).toBe(200);
    expect((await saisir(ids[0] ?? '')).ok).toBe(true);
    // Offert : plus aucun dossier payant, sans limite ; retiré, les payants reviennent.
    expect((await geste({ geste: 'offrir', jusquAu: plusJours(jour, 90), motif: 'Trois mois offerts' })).statut).toBe(200);
    a = await sonAbonnement(c) as typeof a;
    expect(a.etat).toEqual({ etat: 'gratuit', offert: true, offertJusquAu: plusJours(jour, 90) });
    expect(a.dossiers.every((d) => !d.payant)).toBe(true);
    expect(a.prochainDossier).toMatchObject({ payant: false });
    expect((await saisir(ids[4] ?? '')).ok).toBe(true);
    expect((await geste({ geste: 'retirer-offert', motif: 'Fin de l\'offert' })).statut).toBe(200);
    expect((await sonAbonnement(c)).dossiers.map((d) => d.payant)).toEqual([false, false, false, true, true]);
    // Son prix et son plafond, tapés en dinars : la prochaine facture les compte ; le témoin garde les siens.
    expect((await geste({ geste: 'prix', valeur: '45', motif: 'Prix de lancement' })).statut).toBe(200);
    expect((await geste({ geste: 'plafond', valeur: '80,500', motif: 'Plafond de lancement' })).statut).toBe(200);
    expect((await sonAbonnement(c)).prochaine).toMatchObject({ prixHt: '45.000', brutHt: '90.000', totalHt: '80.500', plafonne: true });
    expect((await sonAbonnement(temoin)).prochaine).toMatchObject({ prixHt: '60.000', totalHt: '60.000' });
    expect((await geste({ geste: 'plafond-retirer', motif: 'Essai fini' })).statut).toBe(200);
    expect((await geste({ geste: 'prix-retirer', motif: 'Essai fini' })).statut).toBe(200);
    expect((await sonAbonnement(c)).prochaine).toMatchObject({ prixHt: '60.000', totalHt: '120.000' });
    // La fiche de la console dit ce qui reste posé (le délai), et l'histoire des gestes avec leur motif ; le journal aussi.
    f = await fiche();
    expect(f.faveur).toEqual({ delaiJusquAu: plusJours(jour, 30) });
    expect(f.histoire[0]).toMatchObject({ geste: 'abonnement.cabinet-prix-retirer', motif: 'Essai fini' });
    expect(f.histoire.map((h) => h.geste)).toContain('abonnement.cabinet-gratuits');
    expect((await admin.query("select count(*)::int n from plateforme.geste_console where cabinet = $1 and geste like 'abonnement.cabinet-%'", [c.id])).rows[0].n).toBe(13);
    // Seul un membre de l'équipe pose un geste : l'associé du cabinet ne s'offre rien.
    expect((await appeler('POST', `/console/cabinets/${c.id}/abonnement`, c.associe.jeton, { geste: 'offrir', motif: 'Pour moi' })).statut).toBeGreaterThanOrEqual(401);
    expect((await sonAbonnement(c)).etat).toMatchObject({ etat: 'a_payer' });
  });
});
