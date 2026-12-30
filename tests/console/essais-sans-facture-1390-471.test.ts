// 1.390.471 (Skander, 28/12/2026) : « c'est mon père qui a créé l'entreprise, c'est lui le propriétaire, donc je ne peux pas l'associer à la console ».
// Et, dans la même fenêtre, deux cabinets d'essai allaient recevoir une vraie facture au nom de la vraie entreprise.
//   - l'entreprise SkanFact se désigne, et nos factures s'y préparent, par son propriétaire OU un de ses administrateurs (0312) ; un autre rôle, non ;
//   - une organisation rangée avec les tests ne se facture plus et ne reçoit plus de relance (0313) : elle n'était retirée que des listes ;
//   - un cabinet d'essai se range avec les dossiers qu'il tient, d'un geste ; un vrai client qui lui a confié son dossier l'empêche ;
//   - la fiche d'un client compte ce que la base savait déjà : ses SMS, sa place, ses documents lus, ses clés (0315) ;
//   - la liste des clients dit ce que chaque cabinet paie (0316) : elle les disait tous « gratuits » ;
//   - sans entreprise SkanFact, l'accueil la demande ; la fiche d'un cabinet dit la facture de la période qui court (0314), et son rangement.
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { toutesLesPages } from '../toutes-les-pages.ts';

const MDP = 'Un-bon-mot-de-passe', appareil = { nom: 'Bureau', type: 'navigateur' };
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Obj = Record<string, unknown>;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown) {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() as Obj };
}
let k = 0;
async function personne(qui: string, role?: 'direction' | 'support') {
  const email = `essais471-${qui.toLowerCase()}${++k}-${Date.now() % 1_000_000}@exemple.tn`, nom = `${qui} ${k}`;
  await appeler('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  const q = await quiEst(ctx, jeton); if (!q) throw new Error('session attendue');
  if (!role) return { email, nom, jeton, id: q.utilisateur, console: '' };
  const { secret } = await mettreEnPlaceCode(ctx, q, 'application');
  await ajouterALEquipe(admin, email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil });
  return { email, nom, jeton, id: q.utilisateur, console: String((await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), Date.now()) })).corps.jeton) };
}
const creer = async (jeton: string, nom: string) => String((await appeler('POST', '/entreprises', jeton, { raisonSociale: nom })).corps.id);
const inviter = (ent: string, qui: string, role: string) => admin.query('insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, $3)', [qui, ent, [role]]);
const ranger = (jeton: string, sorte: 'entreprises' | 'cabinets', id: string, corps: Obj) => appeler('POST', `/console/${sorte}/${id}/test`, jeton, corps);
const nosFactures = async (jeton: string) => (await appeler('GET', '/console/reglages', jeton)).corps.factures as
  { editeur: Obj | null; possibles: Obj[]; monAdresse: string; enAttente: { sorte: string; id: string; tenus?: number }[] };
const JOUR = `(now() at time zone 'Africa/Tunis')::date`;
// Le facturier ne travaille que si une entreprise SkanFact est désignée : chaque essai s'en assure, sans compter sur celui d'avant.
const editeurPose = async () => { if (!(await admin.query('select 1 from plateforme.editeur')).rowCount) await admin.query('insert into plateforme.editeur (seul, entreprise, pose_par) values (true, $1, $2)', [await creer(pere.jeton, `Entreprise SkanFact ${++k}`), pere.id]); };
const attendus = async () => ((await admin.query(`select plateforme.factures_en_attente_d_editeur(${JOUR}) a`)).rows[0].a as { id: string }[]).map((x) => x.id);

let fils: Awaited<ReturnType<typeof personne>>, pere: Awaited<ReturnType<typeof personne>>;
beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCabinet(ctx), ...routesConsole(ctx, { veille: null })]);
  await app.ready();
  fils = await personne('Fils', 'direction'); pere = await personne('Pere');
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('1.390.471 : l\'entreprise SkanFact, et les essais qui ne se facturent pas', () => {
  it('un administrateur de la console désigne l\'entreprise de son père ; un commercial, non ; la liste dit à qui elle est', async () => {
    await admin.query('delete from plateforme.facture_abonnement'); await admin.query('delete from plateforme.facture_cabinet'); await admin.query('delete from plateforme.editeur');
    const vraie = await creer(pere.jeton, `La vraie entreprise ${k}`), autre = await creer(pere.jeton, `Une autre à lui ${k}`);
    const designer = (entreprise: string) => appeler('POST', '/console/reglages/factures/editeur', fils.console, { entreprise, motif: 'nos factures naissent ici' });
    // Pas encore membre : elle n'est pas dans la liste, et la base la refuse ; l'écran sait quel compte faire inviter.
    let f = await nosFactures(fils.console);
    expect(f.possibles.map((p) => p.entreprise)).not.toContain(vraie);
    expect(f.monAdresse).toBe(fils.email);
    expect((await designer(vraie)).statut).toBe(403);
    // Commercial de l'une, administrateur de l'autre.
    await inviter(autre, fils.id, 'commercial'); await inviter(vraie, fils.id, 'administrateur');
    f = await nosFactures(fils.console);
    expect(f.possibles.map((p) => p.entreprise)).not.toContain(autre);
    expect(f.possibles.find((p) => p.entreprise === vraie)).toMatchObject({ role: 'administrateur', proprietaire: pere.nom });
    const non = await designer(autre);
    expect([non.statut, String(non.corps.motif)]).toEqual([403, expect.stringMatching(/dont tu es propriétaire ou administrateur/)]);
    expect((await designer(vraie)).statut).toBe(200);
    expect((await nosFactures(fils.console)).editeur).toMatchObject({ entreprise: vraie, aMoi: true, factures: 0 });
    // Préparer une facture demande la même chose : la base reconnaît l'administrateur, et refuse celui qui ne l'est plus.
    const permis = async (qui: string) => { const c = await pool.connect(); try { await c.query('begin'); await c.query(`select set_config('app.utilisateur', $1, true)`, [qui]); return (await c.query('select plateforme.editeur_de_mes_factures() v')).rows[0].v as string; } catch (e) { return String((e as Error).message); } finally { await c.query('rollback'); c.release(); } };
    expect([await permis(fils.id), await permis(pere.id)]).toEqual([vraie, vraie]);
    await admin.query(`update socle.membre set roles = array['commercial'] where entreprise = $1 and utilisateur = $2`, [vraie, fils.id]);
    expect(await permis(fils.id)).toMatch(/il faut en être propriétaire ou administrateur/);
    expect((await nosFactures(fils.console)).editeur).toMatchObject({ aMoi: false });
  });

  it('une entreprise rangée avec les tests ne se facture plus et ne reçoit plus de relance ; remise, elle y revient', async () => {
    await editeurPose();
    const p = await personne('Essai'), ent = await creer(p.jeton, `Essai qui a choisi ${k}`);
    await admin.query(`insert into plateforme.offre_choisie (entreprise, offre, periodicite, par) values ($1, 'essentiel', 'mensuel', $2)`, [ent, p.id]);
    await admin.query(`update plateforme.abonnement set essai_jusqu_au = ${JOUR} + 1 where entreprise = $1`, [ent]);
    const aFacturer = async () => ((await admin.query('select plateforme.choix_a_facturer(null) a')).rows[0].a as { entreprise: string }[]).some((x) => x.entreprise === ent);
    const relancee = async () => ((await admin.query(`select plateforme.relances_a_examiner(${JOUR}) a`)).rows[0].a as { entreprise: string }[]).some((x) => x.entreprise === ent);
    expect([await aFacturer(), await relancee(), (await attendus()).includes(ent)]).toEqual([true, true, true]);
    // (1.390.473) Sur l'accueil, elle porte le prix de sa première facture : une offre choisie pendant l'essai se compte par la même règle.
    const accueil = (await appeler('GET', '/console/accueil', fils.console)).corps as unknown as { decider: { sorte: string; entreprise?: { id: string }; enPlus?: { ht?: string } }[] };
    const prix = String((await admin.query(`select to_char(plateforme.prix_de('essentiel', 'mensuel', ${JOUR}) / 1000.0, 'FM999990.000') p`)).rows[0].p);
    expect(accueil.decider.find((x) => x.sorte === 'offre_choisie' && x.entreprise?.id === ent)?.enPlus).toEqual({ ht: prix });
    expect((await ranger(fils.console, 'entreprises', ent, { motif: 'compte créé pour essayer' })).statut).toBe(200);
    expect([await aFacturer(), await relancee(), (await attendus()).includes(ent)]).toEqual([false, false, false]);
    expect((await ranger(fils.console, 'entreprises', ent, { motif: 'finalement un vrai client', remettre: true })).statut).toBe(200);
    expect([await aFacturer(), await relancee(), (await attendus()).includes(ent)]).toEqual([true, true, true]);
  });

  it('un cabinet d\'essai se range avec ses dossiers, d\'un geste, et ne se facture plus ; remis, ses dossiers reviennent avec lui', async () => {
    await editeurPose();
    const a = await personne('Associee'), cab = String((await appeler('POST', '/cabinets', a.jeton, { nom: `Cabinet d'essai ${k}` })).corps.id);
    for (let i = 1; i <= 6; i++) expect((await appeler('POST', `/cabinets/${cab}/dossiers`, a.jeton, { raisonSociale: `Dossier ${i} du cabinet ${k}` })).statut).toBeLessThan(300);
    const aFacturer = async () => ((await admin.query(`select plateforme.cabinets_a_facturer(null, ${JOUR}) a`)).rows[0].a as { cabinet: string }[]).some((x) => x.cabinet === cab);
    expect([await aFacturer(), (await attendus()).includes(cab)]).toEqual([true, true]);
    expect((await nosFactures(fils.console)).enAttente.find((x) => x.id === cab)).toMatchObject({ sorte: 'cabinet', tenus: 6 });
    // Sans le dire, refusé, et rien n'a bougé.
    const non = await ranger(fils.console, 'cabinets', cab, { motif: 'cabinet créé pour essayer' });
    expect([non.statut, String(non.corps.motif)]).toEqual([403, expect.stringMatching(/tient 6 dossiers encore dans la liste/)]);
    expect((await ranger(fils.console, 'cabinets', cab, { motif: 'cabinet créé pour essayer', avecDossiers: true })).statut).toBe(200);
    expect([await aFacturer(), (await attendus()).includes(cab)]).toEqual([false, false]);
    const ranges = async () => Number((await admin.query('select count(*) n from plateforme.organisation_test t join socle.entreprise e on e.id = t.entreprise where e.tenue_par = $1', [cab])).rows[0].n);
    expect(await ranges()).toBe(6);
    const j = (await admin.query(`select apres from plateforme.geste_console where cabinet = $1 and geste = 'clients.test_classee'`, [cab])).rows;
    expect(j.map((x) => x.apres)).toEqual([expect.objectContaining({ dossiers: 6 })]);
    expect((await ranger(fils.console, 'cabinets', cab, { motif: 'finalement un vrai cabinet', remettre: true })).statut).toBe(200);
    expect([await ranges(), await aFacturer()]).toEqual([0, true]);
  });

  it('un vrai client qui a confié son dossier au cabinet empêche de le ranger ; une facture déjà reçue aussi', async () => {
    const a = await personne('Associe'), cab = (await appeler('POST', '/cabinets', a.jeton, { nom: `Cabinet suivi ${k}` })).corps, id = String(cab.id);
    const c = await personne('Client'), ent = await creer(c.jeton, `Un vrai client ${k}`);
    expect((await appeler('POST', `/entreprises/${ent}/mandat`, c.jeton, { codeCabinet: String(cab.code), perimetre: ['comptabilite'] })).statut).toBeLessThan(300);
    const non = await ranger(fils.console, 'cabinets', id, { motif: 'cabinet créé pour essayer', avecDossiers: true });
    expect([non.statut, String(non.corps.motif)]).toEqual([403, expect.stringContaining(`« Un vrai client ${k} »`)]);
    const b = await personne('Associe2'), paye = String((await appeler('POST', '/cabinets', b.jeton, { nom: `Cabinet facturé ${k}` })).corps.id);
    await admin.query('begin'); await admin.query('set local session_replication_role = replica');
    await admin.query(`insert into plateforme.facture_cabinet (cabinet, editeur, piece_v10, client_v10, debut, fin, echeance, dossiers, montant_ht)
      values ($1, $2, 'p-471', 'c-471', current_date, current_date + 364, current_date, '{}', 60000)`, [paye, ent]);
    await admin.query('commit');
    const deja = await ranger(fils.console, 'cabinets', paye, { motif: 'cabinet créé pour essayer' });
    expect([deja.statut, String(deja.corps.motif)]).toEqual([403, expect.stringMatching(/a reçu une facture d'abonnement de SkanFact/)]);
    await admin.query('delete from plateforme.facture_cabinet where cabinet = $1', [paye]);
  });

  it('sans entreprise SkanFact, l\'accueil la demande et compte le cabinet qui attend ; sa fiche dit la facture de la période qui court, puis celle d\'après', async () => {
    await admin.query('delete from plateforme.editeur');
    const demande = async () => ((await appeler('GET', '/console/accueil', fils.console)).corps.decider as Obj[]).filter((l) => l.sorte === 'designer_editeur');
    const avant = Number((await demande())[0]?.bloquees);
    expect(avant).toBeGreaterThanOrEqual(0);
    const a = await personne('Associe'), cab = String((await appeler('POST', '/cabinets', a.jeton, { nom: `Cabinet qui attend ${k}` })).corps.id);
    for (let i = 1; i <= 5; i++) expect((await appeler('POST', `/cabinets/${cab}/dossiers`, a.jeton, { raisonSociale: `Dossier ${i} qui attend ${k}` })).statut).toBeLessThan(300);
    expect(await demande()).toEqual([expect.objectContaining({ sorte: 'designer_editeur', ouvre: 'reglages', bloquees: avant + 1 })]);
    const jour = String((await admin.query(`select ${JOUR}::text j`)).rows[0].j), fiche = async (id: string) => (await appeler('GET', `/console/cabinets/${id}`, fils.console)).corps as { sansEditeur: boolean; test: Obj | null; abonnement: { etat: Obj; prochaine: Obj | null } };
    // Trois dossiers gratuits, deux payants à 60 dinars : la période qui commence aujourd'hui, pas celle de l'an prochain.
    expect(await fiche(cab)).toMatchObject({ sansEditeur: true, test: null, abonnement: { etat: { etat: 'a_facturer' }, prochaine: { debut: jour, totalHt: '120000' } } });
    // La liste des clients dit la même chose : deux dossiers payants, une facture qui attend, 120 dinars pas encore là.
    const liste = async () => (await appeler('GET', '/console/entreprises?frais=1&limite=500&type=cabinets', fils.console)).corps as { lignes: { id: string; parAnHt: string | null; attenduHt: string | null; cabinet: { abonnement: Obj | null } }[]; parAn: { montantHt: string; abonnements: number } };
    const ligne = async () => (await toutesLesPages<Awaited<ReturnType<typeof liste>>['lignes'][number]>((c) => appeler('GET', c, fils.console), '/console/entreprises?frais=1&type=cabinets')).find((l) => l.id === cab);
    const annuel = async () => (await appeler('GET', '/console/abonnements', fils.console)).corps.annuel as { montantHt: string; cabinets: number };
    expect(await ligne()).toMatchObject({ parAnHt: null, attenduHt: '120.000', cabinet: { abonnement: { etat: 'a_facturer', categorie: 'hors', payants: 2, parAnHt: '120.000', sansEditeur: true } } });
    const sommeAvant = (await liste()).parAn, annuelAvant = await annuel();
    await editeurPose();
    expect(await demande()).toEqual([]);
    // Sa facture faite, c'est la suivante.
    const ed = String((await admin.query('select entreprise from plateforme.editeur')).rows[0].entreprise);
    await admin.query('insert into plateforme.abonnement_cabinet (cabinet, depuis) values ($1, $2::date) on conflict (cabinet) do nothing', [cab, jour]);
    await admin.query(`update plateforme.abonnement_cabinet set paye_jusqu_au = ($2::date + interval '1 year')::date - 1 where cabinet = $1`, [cab, jour]);
    await admin.query('begin'); await admin.query('set local session_replication_role = replica');
    await admin.query(`insert into plateforme.facture_cabinet (cabinet, editeur, piece_v10, client_v10, debut, fin, echeance, dossiers, montant_ht)
      values ($1, $2, 'p-471b', 'c-471b', $3::date, ($3::date + interval '1 year')::date - 1, $3::date + 15, '{}', 120000)`, [cab, ed, jour]);
    await admin.query('commit');
    const suivant = String((await admin.query(`select (($1::date + interval '1 year')::date)::text j`, [jour])).rows[0].j);
    expect(await fiche(cab)).toMatchObject({ sansEditeur: false, abonnement: { etat: { etat: 'actif' }, prochaine: { debut: suivant } } });
    // Payée, elle compte : sur sa ligne, dans la somme de la liste, dans « Ce qui revient chaque année » — le même montant partout.
    expect(await ligne()).toMatchObject({ parAnHt: '120.000', attenduHt: null, cabinet: { abonnement: { etat: 'actif', categorie: 'actif', payants: 2, sansEditeur: false } } });
    const plus120 = (t: string) => (Number(t) + 120).toFixed(3);
    expect((await liste()).parAn).toEqual({ montantHt: plus120(sommeAvant.montantHt), abonnements: sommeAvant.abonnements + 1 });
    expect(await annuel()).toMatchObject({ montantHt: plus120(annuelAvant.montantHt), cabinets: annuelAvant.cabinets + 1 });
    // Rangé avec les tests, son argent n'en est plus.
    await admin.query(`insert into plateforme.cabinet_test (cabinet, motif, le, par) values ($1, 'compte créé pour essayer', now(), $2)`, [cab, fils.id]);
    expect(await annuel()).toMatchObject({ montantHt: annuelAvant.montantHt, cabinets: annuelAvant.cabinets });
    await admin.query('delete from plateforme.cabinet_test where cabinet = $1', [cab]);
    await admin.query('delete from plateforme.facture_cabinet where cabinet = $1', [cab]);
  });

  it('la fiche d\'une organisation rangée avec les tests le dit : depuis quand, par qui, pourquoi', async () => {
    const p = await personne('Curieuse'), ent = await creer(p.jeton, `Pour voir ${k}`);
    const test = async () => (await appeler('GET', `/console/entreprises/${ent}`, fils.console)).corps.test;
    expect(await test()).toBeNull();
    expect((await ranger(fils.console, 'entreprises', ent, { motif: 'compte créé pour essayer' })).statut).toBe(200);
    expect(await test()).toEqual({ motif: 'compte créé pour essayer', le: expect.any(String), par: fils.nom });
    expect((await ranger(fils.console, 'entreprises', ent, { motif: 'finalement un vrai client', remettre: true })).statut).toBe(200);
    expect(await test()).toBeNull();
    const a = await personne('Associe'), cab = String((await appeler('POST', '/cabinets', a.jeton, { nom: `Cabinet pour voir ${k}` })).corps.id);
    expect((await appeler('POST', `/cabinets/${cab}/dossiers`, a.jeton, { raisonSociale: `Tenu pour voir ${k}` })).statut).toBeLessThan(300);
    expect((await ranger(fils.console, 'cabinets', cab, { motif: 'cabinet créé pour essayer', avecDossiers: true })).statut).toBe(200);
    // Ses dossiers, rangés avec lui, restent sur sa fiche : elle ne dit pas qu'il n'en tient aucun.
    expect((await appeler('GET', `/console/cabinets/${cab}`, fils.console)).corps).toMatchObject({ test: { motif: 'cabinet créé pour essayer', le: expect.any(String), par: fils.nom }, comptes: { tenu: 1 } });
  });

  it('la fiche compte ses SMS, sa place, ses documents lus et ses clés de l\'API : ceux du mois, ceux de cette entreprise', async () => {
    const p = await personne('Mesuree'), v = await personne('Voisine'), ent = await creer(p.jeton, `Mesurée ${k}`), autre = await creer(v.jeton, `Voisine ${k}`);
    await admin.query('delete from socle.sms_envoye where utilisateur = any($1)', [[p.id, v.id]]);
    // Deux codes ce mois-ci, un le mois dernier, un chez la voisine.
    for (const [qui, le] of [[p.id, 'now()'], [p.id, 'now()'], [p.id, `date_trunc('month', now() at time zone 'Africa/Tunis') at time zone 'Africa/Tunis' - interval '1 minute'`], [v.id, 'now()']] as const) await admin.query(`insert into socle.sms_envoye (utilisateur, raison, le) values ($1, 'connexion', ${le})`, [qui]);
    await admin.query('begin'); await admin.query('set local session_replication_role = replica');
    const empreinte = (x: string) => createHash('sha256').update(x).digest('hex');
    for (const [e, n, taille] of [[ent, 'a.pdf', 1500], [ent, 'b.pdf', 700], [autre, 'c.pdf', 9000]] as const) await admin.query(`insert into socle.piece_jointe (entreprise, nom, type, taille, contenu, empreinte, depose_par, conserver_jusqu_au) values ($1, $2, 'application/pdf', $3::int, decode(repeat('20', $3::int), 'hex'), $5, $4, current_date + interval '11 years')`, [e, n, taille, p.id, empreinte(n)]);
    // Trois documents lus ce mois-ci, un que la lecture n'a pas su lire, un du mois dernier, un de la voisine.
    for (const [e, issue, jours] of [[ent, 'lue', 0], [ent, 'lue', 0], [ent, 'lue', 0], [ent, 'refus', 0], [ent, 'lue', 40], [autre, 'lue', 0]] as const) await admin.query(`insert into plateforme.lecture_ia (entreprise, depuis, issue, duree_ms, octets, sorte, le) values ($1, 'achats', $2, 900, 1000, 'pdf', now() - $3::int * interval '1 day')`, [e, issue, jours]);
    // Une clé qui sert, une retirée, une finie.
    for (const [nom, revoquee, expire, servie] of [['sert', 'null', `now() + interval '90 days'`, 'now()'], ['retiree', 'now()', `now() + interval '90 days'`, 'null'], ['finie', 'null', `now() - interval '1 day'`, 'null']] as const) {
      await admin.query(`insert into socle.cle_api (entreprise, nom, prefixe, empreinte, gestes, cree_par, cree_le, revoquee_le, expire_le, derniere_utilisation)
        values ($1, $2, 'skf_abcdef', $4, '{ventes.voir}', $3, now() - interval '9 days', ${revoquee}, ${expire}, ${servie})`, [ent, nom, p.id, empreinte(nom + ent)]);
    }
    await admin.query('commit');
    const f = (await appeler('GET', `/console/entreprises/${ent}`, fils.console)).corps.mesures as Obj;
    expect(f).toEqual({ sms: 2, fichiers: 2, octets: 2200, lus: 3, cles: 1, cleServie: expect.any(String) });
    expect(((await appeler('GET', `/console/entreprises/${autre}`, fils.console)).corps.mesures as Obj)).toEqual({ sms: 1, fichiers: 1, octets: 9000, lus: 1, cles: 0, cleServie: null });
  });

  it('la liste des clients nomme le cabinet qui tient un dossier, et qui y répond', async () => {
    const a = await personne('Tenante'), cab = String((await appeler('POST', '/cabinets', a.jeton, { nom: `Cabinet tenant ${k}` })).corps.id);
    expect((await appeler('POST', `/cabinets/${cab}/dossiers`, a.jeton, { raisonSociale: `Dossier tenu ${k}` })).statut).toBeLessThan(300);
    const lignes = await toutesLesPages<{ nom: string; sorte: string; tenuPar: unknown }>((c) => appeler('GET', c, fils.console), '/console/entreprises?frais=1&type=tenues');
    expect(lignes.find((l) => l.nom === `Dossier tenu ${k}`)).toMatchObject({ sorte: 'tenu', tenuPar: { id: cab, nom: `Cabinet tenant ${k}`, associe: { nom: a.nom, email: a.email } } });
  });
});
