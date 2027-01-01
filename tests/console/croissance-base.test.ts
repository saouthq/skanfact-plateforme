// « Croissance » (1.390.517 ; base 0338 ; docs/console.md), sur une vraie base : ce que la direction lit, et que personne d'autre ne lit ; une facture d'abonnement émise puis réglée
// dans SkanFact, avec le rattrapage d'un module ; et les mêmes chiffres que « Abonnements » et « À encaisser », comptés par un autre chemin.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { REGLES_DE_DEPART } from '../regles-de-depart.ts';
import { toutesLesPages } from '../toutes-les-pages.ts';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { plusJours, plusMois } from '../../serveur/abonnement/etat.ts';
import { motsDuRattrapage } from '../../serveur/abonnement/factures.ts';
import { routesAbonnement } from '../../serveur/abonnement/routes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { croissance, lireCroissance, type MoisDeCroissance } from '../../serveur/console/croissance.ts';
import { lireEntreprises } from '../../serveur/console/decider.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const horloge = new Date();
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
const jour = aujourdhuiATunis(horloge), mois = jour.slice(0, 7);
let app: FastifyInstance;
type Corps = Record<string, unknown>;
async function appeler(method: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Corps }> {
  const r = await app.inject({ method, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Corps }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
const k = Math.random().toString(36).slice(2, 7), appareil = { nom: 'Poste', type: 'navigateur' };
async function personne(prenom: string) {
  const email = `croissance-${prenom.toLowerCase()}${++n}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Croissance ${k}`, motDePasse: MDP });
  return { email, jeton: String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton) };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const p = await personne(prenom), qui = await quiEst(ctx, p.jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, p.email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email: p.email, motDePasse: MDP, appareil });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), horloge.getTime()) });
  expect(c.corps.etat).toBe('connecte');
  const session = (await admin.query('select id from plateforme.session_console where utilisateur = $1 and fermee_le is null order by ouverte_le desc limit 1', [qui.utilisateur])).rows[0]?.id as string;
  return { id: qui.utilisateur, session, appli: p.jeton, console: String(c.corps.jeton) };
}
let direction: Awaited<ReturnType<typeof membre>>, support: Awaited<ReturnType<typeof membre>>, technique: Awaited<ReturnType<typeof membre>>, editeur = '';
const dossier = async () => (await appeler('GET', `/entreprises/${editeur}/dossier-v10`, direction.appli)).corps.objets as { collection: string; cle: string; rang: number | null; contenu: Corps; revision: number }[];
// Une liste s'arrête à quarante noms, et la base sert à plusieurs fichiers : un nom qui se range avant tous les autres s'y voit toujours.
async function cliente(nom: string) {
  const p = await personne(`Client${nom.replace(/\W/g, '')}`), raisonSociale = `0 ${nom} ${k}`;
  const id = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale })).corps.id);
  await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + 3 where entreprise = $1', [id, jour]);
  return { id, jeton: p.jeton, nom: raisonSociale };
}
const geste = async (ent: string, g: string, corps: Corps) => {
  const r = await appeler('POST', `/console/entreprises/${ent}/abonnement/${g}`, direction.console, { ligne: (await appeler('GET', `/console/entreprises/${ent}`, direction.console)).corps.ligne, ...corps });
  expect(r.statut, JSON.stringify(r.corps)).toBe(200);
};
// La facture d'abonnement d'une période : préparée par la console, émise dans SkanFact, puis réglée en entier.
async function facturee(ent: string, offre: 'essentiel' | 'complet', debut: string, net: string) {
  expect((await appeler('POST', `/console/entreprises/${ent}/factures`, direction.console, { offre, periodicite: 'mensuel', motif: 'Abonnement mensuel' })).statut).toBe(201);
  const cle = `abonnement-${ent}-${debut}`;
  let objets = await dossier();
  const brouillon = objets.find((o) => o.collection === 'documents' && o.cle === cle), client = objets.find((o) => o.collection === 'clients' && o.cle === brouillon?.contenu.clientId)?.contenu;
  const e = await appeler('POST', `/entreprises/${editeur}/dossier-v10/emettre`, direction.appli, { document: brouillon?.contenu, client, revision: brouillon?.revision, rang: brouillon?.rang ?? null, netAPayer: net });
  expect(e.statut, JSON.stringify(e.corps)).toBe(200);
  objets = await dossier();
  const d = objets.find((o) => o.collection === 'documents' && o.cle === cle);
  const r = await appeler('POST', `/entreprises/${editeur}/dossier-v10`, direction.appli,
    { changements: [{ collection: 'documents', cle, rang: d?.rang ?? null, revision: d?.revision, contenu: { ...d?.contenu, payments: [{ id: `p-${ent}-${debut}`, date: jour, amount: { '~n': net }, method: 'virement' }] } }] });
  expect(r.statut, JSON.stringify(r.corps)).toBe(200);
}
// La fonction de la base, appelée comme le serveur l'appelle : la personne, et sa session de la console.
type Brut = { evenements: { entreprise: string; le: string; nature: string; apres: Corps; ht: string | null; rattrapageHt: string | null; grilleHt: string | null }[]; cabinets: unknown[]; servent: { entreprise: string; mois: string }[]; sorties: { entreprise: string; cause: string }[] };
const laBase = (m: typeof direction, du = `${plusMois(`${mois}-01`, -1)}`, au = jour) => enTantQue(pool, m.id, async (tx) => {
  await tx.query('select set_config(\'app.session_console\', $1, true)', [m.session]);
  return (await tx.query('select plateforme.console_croissance($1::date, $2::date, $3::text[]) v', [du, au, motsDuRattrapage()])).rows[0].v as Brut;
});
type Page = { aujourdhui: string; editeur: boolean; prochaine: { montantHt: string; abonnements: number; sansPrix: number }; mois: MoisDeCroissance[]; departs: { cause: string; clients: { n: number } }[] };
const lire = async (jeton = direction.console) => { const r = await appeler('GET', '/console/croissance', jeton); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r.corps as unknown as Page; };
const ceMois = (p: Page) => { const m = p.mois.at(-1); if (!m) throw new Error('le mois en cours est attendu'); return m; };

beforeAll(async () => {
  await admin.connect();
  await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
    select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx), ...routesConsole(ctx, { veille: null }), ...routesAbonnement(ctx)]);
  await app.ready();
  direction = await membre('Amira', 'direction');
  support = await membre('Karim', 'support');
  technique = await membre('Walid', 'technique');
  await admin.query('delete from plateforme.facture_abonnement');
  await admin.query('delete from plateforme.editeur');
  editeur = String((await appeler('POST', '/entreprises', direction.appli, { raisonSociale: `SkanFact Croissance ${k} SARL` })).corps.id);
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('ce que la direction lit, et elle seule', () => {
  it('la direction seule, à la route comme dans la base ; une période à l\'envers ou plus longue que quatorze mois ne se lit pas', async () => {
    for (const m of [support, technique]) {
      expect((await appeler('GET', '/console/croissance', m.console)).statut).toBe(403);
      await expect(laBase(m)).rejects.toThrow(/ne permet pas ce geste/);
    }
    await expect(laBase(direction, jour, plusJours(jour, -1))).rejects.toThrow(/cette période ne se lit pas/);
    await expect(laBase(direction, plusJours(jour, -431), jour)).rejects.toThrow(/cette période ne se lit pas/);
    expect(Object.keys(await laBase(direction, plusJours(jour, -430), jour)).sort()).toEqual(['cabinets', 'evenements', 'servent', 'sorties']);
    // Sans entreprise SkanFact désignée, rien ne s'encaisse par la plateforme : la page le dit, elle ne compte pas zéro.
    const p = await lire();
    expect([p.aujourdhui, p.editeur, ceMois(p).mois, ceMois(p).encaisse]).toEqual([jour, false, mois, null]);
    expect((await appeler('POST', '/console/reglages/factures/editeur', direction.console, { entreprise: editeur, motif: 'Nos factures naissent ici' })).statut).toBe(200);
    expect([(await lire()).editeur, ceMois(await lire()).encaisse]).toEqual([true, '0.000']);
  });

  it('un nouvel abonné se nomme ici, et nulle part dans la mesure ; l\'entreprise SkanFact n\'est pas son propre client', async () => {
    const avant = ceMois(await lire()), a = await cliente('Menuiserie');
    const inscrite = ceMois(await lire());
    expect([inscrite.inscrits.n - avant.inscrits.n, inscrite.abonnes - avant.abonnes]).toEqual([1, 0]);
    await facturee(a.id, 'essentiel', plusJours(jour, 4), '47.410');
    const apres = await lire(), m = ceMois(apres);
    expect([m.abonnes - avant.abonnes, m.arrives.n - avant.arrives.n, Math.round((Number(m.parAnHt) - Number(avant.parAnHt)) * 1000)]).toEqual([1, 1, 468_000]);
    expect(m.arrives.noms.find((x) => x.id === a.id)).toEqual({ id: a.id, nom: a.nom, cabinet: false, offre: 'essentiel', parAnHt: '468.000', retour: false });
    const mesure = JSON.stringify((await appeler('GET', '/console/mesure', direction.console)).corps);
    expect([mesure.includes(a.id), mesure.includes(a.nom), JSON.stringify(apres).includes(editeur)]).toEqual([false, false, false]);
  });
});

describe('une facture avec un rattrapage, émise et réglée dans SkanFact', () => {
  it('la base dit le rattrapage à part, et ce qui revient chaque année ne le compte pas ; un paiement noté à la main prend le prix de la grille', async () => {
    const b = await cliente('Atelier Rattrapé'), fin = plusJours(jour, 2);
    // Essentiel au mois, une période payée qui finit dans deux jours, notée à la main : aucune facture d'ici, le prix de la grille.
    await admin.query(`update plateforme.abonnement set essai_jusqu_au = $2::date - 29, paye_jusqu_au = $2, offre = 'essentiel', periodicite = 'mensuel' where entreprise = $1`, [b.id, fin]);
    await admin.query('insert into plateforme.evenement_abonnement (entreprise, nature, par, motif, avant, apres) values ($1, \'paye\', \'exploitation\', \'virement\', null, $2)',
      [b.id, JSON.stringify({ paye_jusqu_au: fin, offre: 'essentiel', periodicite: 'mensuel', modules: [], debut: plusJours(fin, -28), fin })]);
    const siens = async () => (await laBase(direction)).evenements.filter((e) => e.entreprise === b.id && e.nature === 'paye');
    expect(await siens()).toMatchObject([{ le: jour, ht: null, rattrapageHt: null, grilleHt: '39000' }]);
    // La paie ouverte aujourd'hui : trois jours sur vingt-neuf se rattrapent sur la facture qui vient, à 15 DT le mois.
    await geste(b.id, 'ouvrir-module', { motif: 'il lance sa paie', module: 'paie' });
    const debut = plusJours(fin, 1), rattrapage = Math.round((15_000 * 3) / 29), ht = 54_000 + rattrapage, tva = Math.round(ht * 0.19);
    await facturee(b.id, 'essentiel', debut, ((ht + tva + 1000) / 1000).toFixed(3));
    const evenements = await siens();
    expect(evenements).toMatchObject([{ grilleHt: '39000' }, { ht: String(ht), rattrapageHt: String(rattrapage), grilleHt: null, apres: { debut, offre: 'essentiel', periodicite: 'mensuel' } }]);
    // Aujourd'hui, il est encore dans la période d'avant ; dans trois jours, 54 DT par mois, sans le rattrapage.
    expect(ceMois(await lire()).arrives.noms.find((x) => x.id === b.id)?.parAnHt).toBe('468.000');
    const faits = { connu: true, essaiJusquAu: plusJours(fin, -29), payeJusquAu: plusJours(plusMois(debut, 1), -1), offre: 'essentiel', periodicite: 'mensuel' };
    const plusTard = croissance(lireEntreprises([{ id: b.id, raisonSociale: b.nom, creeLe: jour, faits }], debut, REGLES_DE_DEPART), lireCroissance({ evenements }), [], debut);
    expect(plusTard.mois.at(-1)).toMatchObject({ mois: debut.slice(0, 7), abonnes: 1, parAnHt: '648.000' });
  });
});

describe('ce qui s\'est passé avant la période', () => {
  it('le dernier fait et le dernier paiement suffisent à dire où chacun en était le premier jour ; le reste de son histoire ne se lit pas', async () => {
    const [ancien, suspendu] = [await cliente('Ancien'), await cliente('Suspendu')], il = (mois: number) => plusMois(jour, -mois);
    for (const c of [ancien, suspendu]) {
      const ligne = { essai_jusqu_au: il(19), paye_jusqu_au: plusJours(il(-8), -1), offre: 'essentiel', periodicite: 'annuel', suspendu_le: null as string | null, modules: [] };
      const faits: [string, string, object][] = [[il(16), 'paye', { ...ligne, paye_jusqu_au: plusJours(il(4), -1), debut: il(16), fin: plusJours(il(4), -1) }], [il(4), 'paye', { ...ligne, debut: il(4), fin: ligne.paye_jusqu_au }],
        c === suspendu ? [il(3), 'suspendu', { ...ligne, suspendu_le: il(3) }] : [il(3), 'module_ouvert', { ...ligne, modules: ['paie'] }]];
      await admin.query('begin'); await admin.query('set local session_replication_role = replica');
      await admin.query('update plateforme.evenement_abonnement set le = $2::date where entreprise = $1', [c.id, il(20)]);
      for (const [le, nature, apres] of faits) await admin.query('insert into plateforme.evenement_abonnement (entreprise, le, nature, par, motif, avant, apres) values ($1, $2::date, $3, \'exploitation\', \'essai\', null, $4)', [c.id, le, nature, JSON.stringify(apres)]);
      await admin.query('commit');
    }
    const brut = await laBase(direction), siens = (id: string) => brut.evenements.filter((e) => e.entreprise === id);
    expect([siens(ancien.id).map((e) => [e.le, e.nature]), siens(suspendu.id).map((e) => [e.le, e.nature])]).toEqual([[[il(4), 'paye'], [il(3), 'module_ouvert']], [[il(4), 'paye'], [il(3), 'suspendu']]]);
    // Rien ne sort de l'histoire que ce qui sert : ni le motif, ni les modules, ni qui a fait le geste.
    expect(Object.keys(siens(ancien.id)[0]?.apres ?? {}).sort()).toEqual(['debut', 'essai_jusqu_au', 'fin', 'offre', 'paye_jusqu_au', 'periodicite', 'suspendu_le']);
    // Lus par le calcul : l'un est abonné depuis avant la période, il n'arrive pas ; l'autre ne l'est plus, et n'en part pas une seconde fois.
    const liste = lireEntreprises([ancien, suspendu].map((c) => ({ id: c.id, raisonSociale: c.nom, creeLe: il(20),
      faits: { connu: true, essaiJusquAu: il(19), payeJusquAu: plusJours(il(-8), -1), offre: 'essentiel', periodicite: 'annuel', suspenduLe: c === suspendu ? il(3) : null } })), jour, REGLES_DE_DEPART);
    // Les cabinets qui paient sont ceux de toute la base, et d'autres essais y en posent : ici, ces deux clientes seules.
    const c = croissance(liste, lireCroissance({ ...brut, cabinets: [] }), [], jour, [mois]).mois[0];
    expect([c?.abonnes, c?.arrives.n, c?.partis.n]).toEqual([1, 0, 0]);
  });
});

describe('deux chemins, un chiffre', () => {
  it('les abonnés d\'aujourd\'hui sont ceux d\'« Abonnements », et la prochaine facture dit le même montant ; l\'encaissé de chaque mois est celui d\'« À encaisser »', async () => {
    const p = await lire(), abonnements = (await appeler('GET', '/console/abonnements?vue=actif', direction.console)).corps as { annuel: { montantHt: string; abonnements: number; sansPrix: number } };
    const lignes = async (vue: string) => toutesLesPages<{ etat: { etat: string; apresEssai?: boolean } }>((c) => appeler('GET', c, direction.console), `/console/abonnements?vue=${vue}`);
    const cabinets = ((await laBase(direction)).cabinets as { cabinet: string; payeLe: string; debut: string; jusquAu: string }[]).filter((c) => c.payeLe <= jour && c.debut <= jour && jour <= c.jusquAu);
    expect(ceMois(p).abonnes).toBe((await lignes('actif')).length + (await lignes('en_retard')).filter((l) => l.etat.etat === 'en_retard' && !l.etat.apresEssai).length + new Set(cabinets.map((c) => c.cabinet)).size);
    expect(p.prochaine).toEqual({ montantHt: abonnements.annuel.montantHt, abonnements: abonnements.annuel.abonnements, sansPrix: abonnements.annuel.sansPrix });
    expect((await appeler('POST', '/console/paiements/couts', direction.console, { mois, libelle: 'Serveurs', montant: '30', dApres: 'Facture hébergeur 118' })).statut).toBe(201);
    const encaisser = (await appeler('GET', '/console/a-encaisser', direction.console)).corps.mois as { mois: string; encaisse: string; couts: string | null }[], relu = await lire();
    expect(Number(ceMois(relu).encaisse)).toBeGreaterThan(0);
    // « Croissance » commence au mois du premier client ; « À encaisser » remonte au mois d'un coût noté avant lui (un autre essai en note un le mois d'avant).
    const montres = encaisser.filter((m) => relu.mois.some((x) => x.mois === m.mois));
    expect(montres.map((m) => m.mois)).toContain(mois);
    for (const m of montres) expect(relu.mois.find((x) => x.mois === m.mois), m.mois).toMatchObject({ encaisse: m.encaisse, couts: m.couts });
  });
});

describe('qui s\'en sert, et pourquoi on part', () => {
  it('une vente émise ou un achat enregistré, au mois de Tunis ; un brouillon ne compte pas, et combien ne se dit jamais', async () => {
    const [vend, achete, prepare] = [await cliente('Vend'), await cliente('Achète'), await cliente('Prépare')];
    const premier = `${mois}-01`, avant = plusMois(premier, -1).slice(0, 7);
    const proprio = (await admin.query('select utilisateur u from socle.membre where entreprise = $1', [vend.id])).rows[0]?.u as string;
    await admin.query('begin'); await admin.query('set local session_replication_role = replica');
    // Émise le premier du mois à 0 h 30, à Tunis : la veille au soir pour un serveur qui compterait en temps universel. Et une autre le dernier jour d'avant.
    for (const [quand, numero] of [[`${premier} 00:30`, 1], [`${plusJours(premier, -1)} 23:30`, 2]] as const) {
      await admin.query(`insert into ventes.piece (entreprise, type, statut, tiers, date_piece, emise_le, numero, numero_texte, copie, empreinte, net_a_payer, cree_par)
        values ($1, 'facture', 'emise', gen_random_uuid(), $2::timestamp::date, $2::timestamp at time zone 'Africa/Tunis', $3, $5, '{}', repeat('a', 64), 1000, $4)`, [vend.id, quand, numero, proprio, `F-${numero}`]);
    }
    await admin.query('insert into ventes.piece (entreprise, type, statut, tiers, date_piece, cree_par) values ($1, \'facture\', \'brouillon\', gen_random_uuid(), $2, $3)', [prepare.id, jour, proprio]);
    await admin.query('commit');
    const fournisseur = { id: 'f1', name: 'Grossiste' }, achat = { id: 'a1', kind: 'facture', supplierId: 'f1', number: 'GR-1', date: jour, currency: 'DT', lines: [{ label: 'Lanterne', qty: 1, unitPrice: 100, vat: 19, destination: 'stock' }], payments: [] };
    const r = await appeler('POST', `/entreprises/${achete.id}/dossier-v10`, achete.jeton, { changements: [{ collection: 'suppliers', cle: 'f1', rang: 0, revision: null, contenu: fournisseur }, { collection: 'purchases', cle: 'a1', rang: 0, revision: null, contenu: achat }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const servent = (await laBase(direction)).servent, de = (id: string) => servent.filter((x) => x.entreprise === id);
    expect(de(vend.id)).toEqual([{ entreprise: vend.id, mois: avant }, { entreprise: vend.id, mois }]);
    expect(de(achete.id)).toEqual([{ entreprise: achete.id, mois }]);
    expect(de(prepare.id)).toEqual([]);
  });

  it('la sortie notée sur la fiche du client dit pourquoi ; close parce qu\'il reste, elle ne compte plus ; un client de test n\'est dans aucune liste', async () => {
    const c = await cliente('S\'en va');
    const s = await appeler('POST', `/console/entreprises/${c.id}/sorties`, direction.console, { cause: 'fermeture', dit: 'On ferme le magasin' });
    expect(s.statut, JSON.stringify(s.corps)).toBe(201);
    const siennes = async () => (await laBase(direction)).sorties.filter((x) => x.entreprise === c.id);
    expect(await siennes()).toEqual([{ entreprise: c.id, cause: 'fermeture', dit: 'On ferme le magasin', le: jour }]);
    await admin.query(`update plateforme.sortie set close_le = now(), close_par = $2, issue = 'reste', close_motif = 'Il a trouvé un repreneur' where entreprise = $1`, [c.id, direction.id]);
    expect(await siennes()).toEqual([]);
    const nommee = async () => JSON.stringify(await lire()).includes(c.id);
    expect(await nommee()).toBe(true);
    const t = await appeler('POST', `/console/entreprises/${c.id}/test`, direction.console, { motif: 'Une entreprise d\'essai' });
    expect(t.statut, JSON.stringify(t.corps)).toBe(200);
    expect(await nommee()).toBe(false);
  });
});
