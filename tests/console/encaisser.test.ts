// « À encaisser », « À rendre » et le classeur du comptable (1.390.477 ; docs/console.md ; serveur/console/encaisser.ts, comptable.ts ; 0324). Ce qui se garantit :
//   - le chemin d'une facture due : la relance du serveur, l'échéance, notre mot, la lecture seule. Un appel d'avant l'échéance ne compte pas, un appel sans
//     réponse reste à refaire ; le prochain pas est le premier qui attend ;
//   - deux chemins, un chiffre : ce qu'on nous doit, l'encaissé du mois et les six mois disent ce que dit la page de chaque mois ;
//   - à rendre : ce qu'on décide, ce qu'on note dans SkanFact, ce qui est rendu ; un remboursement noté sur la facture change de rang tout seul ;
//   - le classeur : la direction seule, avec son motif ; hors taxes, TVA et timbre font le net de chaque pièce, un avoir y est en négatif ; le journal garde les mois
//     et le nombre de lignes, jamais les lignes.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { etatAbonnement, type Faits } from '../../serveur/abonnement/etat.ts';
import { routesAbonnement } from '../../serveur/abonnement/routes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { moisEntre, pourLeComptable } from '../../serveur/console/comptable.ts';
import type { AbonnementDuCabinet } from '../../serveur/console/cabinets.ts';
import { aRenouveler, type LigneEcheance, type Relance } from '../../serveur/console/echeances.ts';
import { agenda, aRendre, cheminDe, dues, enToutARendre, fermetureDe, lesMois, lesOffres, type Contact } from '../../serveur/console/encaisser.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import type { Contestation } from '../../serveur/console/contestations.ts';
import { duEnTout } from '../../serveur/console/paiements.ts';
import type { Sortie } from '../../serveur/console/sortie.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { declarerGestesSupport } from '../../serveur/support/gestes.ts';
import { routesSupport } from '../../serveur/support/routes.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const J = '2026-12-20';
const relance = (rang: Relance['rang'], prevueLe: string, etat: Relance['etat'], partieLe: string | null = null) => ({ rang, prevueLe, etat, partieLe }) as Relance;
const appel = (le: string, resultat: 'parle' | 'sans_reponse' | 'message_laisse' = 'parle'): Contact => ({ le: `${le}T10:00:00.000Z`, sorte: 'appel', resultat, qui: 'Nour' });
const pas = (o: Partial<Parameters<typeof cheminDe>[0]>) => {
  const c = cheminDe({ echeance: '2026-12-16', relances: [], contact: null, joignable: true, fermeture: { le: '2026-12-23', passee: false }, ...o }, J);
  return { dit: c.etapes.map((e) => `${e.pas} ${e.etat}${e.le ? ` ${e.le.slice(5)}` : ''}`), ici: c.etapes[c.ici]?.pas ?? null };
};

describe('le chemin d\'une facture due', () => {
  it('l\'échéance est passée et personne n\'a appelé : c\'est à nous, et ça se voit', () => {
    expect(pas({ relances: [relance('j7', '2026-12-09', 'partie', '2026-12-09T07:00:00.000Z'), relance('j1', '2026-12-15', 'partie', '2026-12-15T07:00:00.000Z')] }))
      .toEqual({ dit: ['relance fait 12-15', 'echeance fait 12-16', 'contact a_faire', 'lecture a_venir 12-23'], ici: 'contact' });
  });
  it('un mot d\'avant l\'échéance ne compte pas ; un appel sans réponse reste à refaire ; on s\'est parlé, ou un message est parti : c\'est fait', () => {
    expect(pas({ contact: appel('2026-12-15') })).toMatchObject({ dit: ['relance sans', 'echeance fait 12-16', 'contact a_faire', 'lecture a_venir 12-23'], ici: 'contact' });
    expect(pas({ contact: appel('2026-12-18', 'sans_reponse') })).toMatchObject({ dit: ['relance sans', 'echeance fait 12-16', 'contact a_faire 12-18', 'lecture a_venir 12-23'], ici: 'contact' });
    expect(pas({ contact: appel('2026-12-16') })).toMatchObject({ dit: ['relance sans', 'echeance fait 12-16', 'contact fait 12-16', 'lecture a_venir 12-23'], ici: 'lecture' });
    expect(pas({ contact: appel('2026-12-18', 'message_laisse') }).ici).toBe('lecture');
    expect(pas({ contact: { le: '2026-12-19T09:00:00.000Z', sorte: 'message', resultat: null, qui: 'Nour' } }).dit[2]).toBe('contact fait 12-19');
  });
  it('avant l\'échéance : la relance qui vient dit son jour, celle qui part dans l\'heure dit aujourd\'hui, et l\'appel attend', () => {
    const avenir = { echeance: '2026-12-27', fermeture: { le: '2027-01-03', passee: false } };
    expect(pas({ ...avenir, relances: [relance('j7', '2026-12-20', 'a_partir'), relance('j1', '2026-12-26', 'prevue')] }))
      .toEqual({ dit: ['relance a_venir 12-20', 'echeance a_venir 12-27', 'contact a_venir', 'lecture a_venir 01-03'], ici: 'relance' });
    expect(pas({ ...avenir, relances: [relance('j7', '2026-12-20', 'partie', '2026-12-20T07:00:00.000Z'), relance('j1', '2026-12-26', 'prevue')] }).ici).toBe('echeance');
  });
  it('la relance de la lecture seule n\'est pas une relance d\'avant l\'échéance', () => {
    expect(pas({ relances: [relance('lecture_seule', '2026-12-17', 'partie', '2026-12-17T07:00:00.000Z')] }).dit[0]).toBe('relance sans');
  });
  it('un cabinet ne s\'appelle pas encore d\'ici ; fermée et tout fait, il ne reste aucun pas ; sans fermeture, le pas n\'existe pas', () => {
    expect(pas({ joignable: false })).toMatchObject({ dit: ['relance sans', 'echeance fait 12-16', 'contact sans', 'lecture a_venir 12-23'], ici: 'lecture' });
    expect(pas({ contact: appel('2026-12-18'), fermeture: { le: '2026-12-19', passee: true } }).ici).toBeNull();
    expect(pas({ fermeture: null }).dit[3]).toBe('lecture sans');
  });
  it('le jour de la lecture seule est le même, dit avant l\'échéance ou après', () => {
    const faits: Faits = { connu: true, essaiJusquAu: '2026-11-25', payeJusquAu: '2026-12-25', offre: 'essentiel', periodicite: 'mensuel', resilieLe: null, suspenduLe: null, offert: false, bacASable: false, tenuParCabinet: false,
      regles: { relances: [{ aPartirDu: '2026-01-01', jours: [7, 1] }], grace: [{ aPartirDu: '2026-01-01', jours: [7] }] } };
    const dits = ['2026-12-20', '2026-12-25', '2026-12-26', '2026-12-31'].map((j) => fermetureDe(etatAbonnement(faits, j), faits, j));
    expect(dits[0]).toEqual({ le: '2027-01-02', passee: false });
    expect(new Set(dits.map((d) => JSON.stringify(d))).size).toBe(1);
    // Offert, ou tenu par un cabinet : rien ne le ferme, le pas n'existe pas.
    expect(fermetureDe(etatAbonnement({ ...faits, offert: true }, J), { ...faits, offert: true }, J)).toBeNull();
  });
  it('une facture d\'une période déjà payée d\'avance n\'emprunte ni les relances ni la lecture seule de l\'abonnement ; un règlement retiré se dit, un avoir non', () => {
    const faits: Faits = { connu: true, essaiJusquAu: '2026-01-10', payeJusquAu: '2027-01-05', offre: 'essentiel', periodicite: 'annuel', resilieLe: null, suspenduLe: null, offert: false, bacASable: false, tenuParCabinet: false,
      regles: { relances: [{ aPartirDu: '2026-01-01', jours: [7, 1] }], grace: [{ aPartirDu: '2026-01-01', jours: [7] }] } };
    const doit = (piece: string, debut: string, echeance: string, entreprise: object = { id: 'e', nom: 'Payée d\'avance' }) => ({ piece, numero: piece, entreprise, debut, echeance, retard: null, devise: 'TND', reste: '1.000' }) as unknown as Parameters<typeof dues>[0][number];
    const lignes = dues([doit('MODULE', '2026-12-01', '2026-12-10'), doit('SUITE', '2027-01-06', '2027-01-05'), doit('CABINET', '2026-12-01', '2026-12-16', { id: 'c', nom: 'Un cabinet', cabinet: true })], {
      entreprises: [{ id: 'e', nom: 'Payée d\'avance', active: true, faits, etat: etatAbonnement(faits, J) }], cabinets: new Map([['c', { etat: 'a_payer', lectureSeuleLe: '2026-12-31', depuis: null }]]), extras: { relances: new Map() }, contacts: new Map(),
      partants: new Set(), accueil: [], defaites: [{ piece: 'MODULE', cause: 'reglement', payeeLe: '2026-12-05T10:00:00.000Z' }, { piece: 'SUITE', cause: 'avoir', payeeLe: '2026-12-06T10:00:00.000Z' }] } as unknown as Parameters<typeof dues>[1], J);
    expect(lignes.map((l) => [l.piece, l.defaite, ...l.etapes.map((e) => `${e.pas} ${e.etat}${e.le ? ` ${e.le.slice(5)}` : ''}`)])).toEqual([
      ['MODULE', '2026-12-05', 'relance sans', 'echeance fait 12-10', 'contact a_faire', 'lecture sans'],
      ['SUITE', null, 'relance a_venir 12-29', 'echeance a_venir 01-05', 'contact a_venir', 'lecture a_venir 01-13'],
      ['CABINET', null, 'relance sans', 'echeance fait 12-16', 'contact sans', 'lecture a_venir 12-31']]);
  });
});

describe('à rendre, et les mois', () => {
  const contestation = (id: string, close: Contestation['close'], le = '2026-12-10') => ({ id, entreprise: { id: 'e1', nom: 'Un' }, piece: `p${id}`, numero: `FAC-${id}`, ouverteLe: `${le}T09:00:00.000Z`, dit: 'Trop cher', close }) as unknown as Contestation;
  const sortie = (id: string, remboursement: unknown, nom = 'Deux') => ({ id, entreprise: { id: `e${nom}`, nom }, ouverteLe: '2026-12-05T09:00:00.000Z', dit: 'On ferme', contrat: { fin: '2026-12-31' }, remboursement }) as unknown as Sortie;
  const editeur = { entreprise: 'ed', raisonSociale: 'SkanFact', devise: 'TND', decimales: 3 };
  it('d\'abord ce qu\'on décide, le plus ancien en tête ; puis ce qui reste à noter ; ce qui est rendu, pour mémoire', () => {
    const lignes = aRendre({ editeur, defaites: [] } as unknown as Parameters<typeof aRendre>[0],
      [{ entreprise: { id: 'e3', nom: 'Trois' }, piece: 'pt', numero: 'FAC-T', trop: '12.000', devise: 'TND', annulee: false, ecran: '/v10/#/doc/pt' }] as unknown as Parameters<typeof aRendre>[1],
      [contestation('1', null), contestation('2', { issue: 'remboursement', reference: 'VIR-2', le: '2026-12-11T09:00:00.000Z', rapprochement: { montant: '20.000', le: '2026-12-11', partiel: true, rapproche: false } } as unknown as Contestation['close']),
        contestation('3', { issue: 'maintenue', reference: null, le: '2026-12-11T09:00:00.000Z', rapprochement: null } as unknown as Contestation['close'])],
      [sortie('s1', null), sortie('s2', { sorte: 'virement', montant: '30.000', reference: 'VIR-9', renduLe: '2026-12-08', le: '2026-12-08T09:00:00.000Z', rapproche: true }, 'Quatre'),
        sortie('s3', { sorte: 'aucun', montant: null, reference: null, renduLe: null, le: '2026-12-08T09:00:00.000Z', rapproche: null }, 'Cinq')]);
    expect(lignes.map((l) => `${l.etat} ${l.sorte} ${l.entreprise.nom} ${l.montant ?? '?'}`)).toEqual([
      'a_decider depart Deux ?', 'a_decider contestation Un ?', 'a_decider trop Trois 12.000', 'a_noter contestation Un 20.000', 'rendu depart Quatre 30.000']);
    // Une contestation maintenue ne rend rien ; une sortie sans rien à rendre non plus. Le chiffre : ce qu'on sait devoir, et combien attendent un montant.
    expect(enToutARendre(lignes, editeur)).toEqual({ montant: '32.000', aDecider: 2, n: 4, clients: 3, seul: null });
    expect(enToutARendre(lignes.filter((l) => l.entreprise.nom === 'Deux'), editeur)).toEqual({ montant: null, aDecider: 1, n: 1, clients: 1, seul: 'Deux' });
    expect(enToutARendre(lignes.filter((l) => l.etat === 'rendu'), editeur)).toEqual({ montant: null, aDecider: 0, n: 0, clients: 0, seul: null });
  });
  it('une facture payée en trop, dont on a déjà dit le remboursement, n\'a qu\'une ligne : celle qui le fait noter', () => {
    const trop = [{ entreprise: { id: 'e1', nom: 'Un' }, piece: 'p2', numero: 'FAC-2', trop: '20.000', devise: 'TND', annulee: true, ecran: '' }] as unknown as Parameters<typeof aRendre>[1];
    const dite = contestation('2', { issue: 'remboursement', reference: 'VIR-2', le: '2026-12-11T09:00:00.000Z', rapprochement: { montant: '20.000', le: '2026-12-11', partiel: false, rapproche: false } } as unknown as Contestation['close']);
    expect(aRendre({ editeur, defaites: [] } as unknown as Parameters<typeof aRendre>[0], trop, [dite], []).map((l) => l.etat)).toEqual(['a_noter']);
    expect(aRendre({ editeur, defaites: [] } as unknown as Parameters<typeof aRendre>[0], trop, [], []).map((l) => l.etat)).toEqual(['a_decider']);
  });
  it('ce qu\'on nous doit s\'additionne dans notre devise ; une autre devise se dit à part, à ses décimales', () => {
    const d = (nom: string, reste: string, devise: string, retard: number | null) => ({ entreprise: { id: nom, nom }, reste, devise, retard }) as unknown as Parameters<typeof duEnTout>[0][number];
    expect(duEnTout([d('Un', '47.410', 'TND', 4), d('Un', '10.000', 'TND', null), d('Deux', '20.000', 'TND', null), d('Trois', '19.00', 'EUR', 2), d('Quatre', '1.50', 'EUR', null)], editeur))
      .toEqual({ montant: '77.410', devise: 'TND', clients: 2, enRetard: 1, autresDevises: [{ devise: 'EUR', montant: '20.50' }] });
  });
  it('les mois d\'avant le premier mouvement ne se montrent pas ; un mois sans coût noté n\'en a pas, jamais zéro', () => {
    const recus = [{ date: '2026-10-03', montant: '47410', devise: 'TND', decimales: 3 }, { date: '2026-12-01', montant: '20000', devise: 'TND', decimales: 3 }];
    expect(lesMois({ recus, horsPlateforme: [{ date: '2026-12-09', montant: '5000' }], couts: [{ mois: '2026-12', montant: '1000' }, { mois: '2026-12', montant: '500' }] }, editeur, J)).toEqual([
      { mois: '2026-10', encaisse: '47.410', couts: null }, { mois: '2026-11', encaisse: '0.000', couts: null }, { mois: '2026-12', encaisse: '25.000', couts: '1.500' }]);
    expect(lesMois({}, editeur, J)).toEqual([{ mois: '2026-12', encaisse: '0.000', couts: null }]);
  });
  it('les mois d\'un export : du premier au dernier compris, et l\'année se passe', () => {
    expect(moisEntre('2026-11', '2027-01')).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(moisEntre('2026-12', '2026-12')).toEqual(['2026-12']);
    expect(moisEntre('2025-01', '2026-06').length).toBeGreaterThan(12);
  });
  it('dans le classeur, un avoir porte le signe moins partout où il s\'additionne', () => {
    const piece = (type: 'facture' | 'avoir', numero: string) => ({ type, numero, date: '2026-12-10', echeance: null, piece: numero, ecran: '', devise: 'TND', decimales: 3, net: 47_410n, entreprise: { id: 'e', nom: 'Un' }, debut: null, fin: null,
      avoirs: [], reglements: [], efacture: false, signee: false, ttn: null, corrige: null, offre: null, periodicite: null }) as unknown as Parameters<typeof pourLeComptable>[0]['pieces'][number];
    const m = { ht: 39_000n, tva: 7_410n, timbre: 1_000n, retenue: 0n };
    const t = pourLeComptable({ pieces: [piece('avoir', 'AV-1'), piece('facture', 'FAC-1')], montants: new Map([['AV-1', m], ['FAC-1', m]]), mois: [], doivent: [], echeances: [], cabinets: [], etats: new Map() }, J);
    expect(t.pieces.map((p) => [p.numero, p.ht, p.tva, p.timbre, p.net, p.reste])).toEqual([['AV-1', '-39.000', '-7.410', '-1.000', '-47.410', null], ['FAC-1', '39.000', '7.410', '1.000', '47.410', '47.410']]);
  });
});

describe('ce qui vient, et qui prend quoi', () => {
  const actif = { etat: 'actif', offre: 'essentiel', periodicite: 'mensuel', resilie: false };
  const vient = (nom: string, date: string, montantHt: string, etat: Record<string, unknown> = actif, remise: LigneEcheance['remise'] = null) =>
    ({ entreprise: { id: nom, nom }, etat: { ...etat, jusquAu: date }, date, pieces: 0, montantHt, facture: null, relances: [], remise }) as unknown as LigneEcheance;
  it('chaque échéance dit où en est la facture de la période qui suit ; celle de la période qui court n\'en parle pas, et ce qui est loin ne vient pas', () => {
    const facture = (nom: string, debut: string) => ({ entreprise: { id: nom, nom }, debut });
    const a = agenda([vient('Émise', '2026-12-28', '1.000'), vient('Court', '2026-12-29', '2.000'), vient('Préparée', '2026-12-27', '4.000'), vient('À préparer', '2026-12-26', '8.000'), { ...vient('Part', '2026-12-25', '16.000'), part: true },
      vient('Essai', '2026-12-24', '32.000', { etat: 'essai', jours: 4 }), vient('Arrête', '2026-12-30', '64.000', { ...actif, resilie: true }), vient('Loin', '2027-03-01', '128.000')],
    { ouvertes: [facture('Émise', '2026-12-29'), facture('Court', '2026-12-01')], aEmettre: [facture('Préparée', '2026-12-28')] } as unknown as Parameters<typeof agenda>[1],
    [{ sorte: 'a_facturer', entreprise: { id: 'À préparer', nom: 'À préparer' } }, { sorte: 'en_retard', entreprise: { id: 'Court', nom: 'Court' } }] as unknown as Parameters<typeof agenda>[2], J);
    expect(a.map((l) => `${l.entreprise.nom} : ${l.sa ?? 'rien'}${l.part ? ', part' : ''}`)).toEqual(['Essai : rien', 'Part : rien, part', 'À préparer : a_preparer', 'Préparée : preparee', 'Émise : emise', 'Court : rien', 'Arrête : rien']);
    // Ce qui se renouvelle : ni l'essai, ni la résiliation, ni le client qui part.
    expect(aRenouveler(a)).toEqual({ n: 4, montantHt: '15.000' });
  });
  it('les abonnés par offre, à leur prix du jour ; leurs remises ; et les cabinets qui paient, pas ceux qui ont leurs dossiers offerts', () => {
    const complet = { ...actif, offre: 'complet' }, cab = (etat: string) => ({ etat }) as unknown as AbonnementDuCabinet;
    const o = lesOffres([vient('Un', '2027-05-01', '39.000'), vient('Deux', '2027-05-01', '31.200', actif, { nature: 'cabinet', taux: 20 }), vient('Trois', '2027-05-01', '63.200', complet, { nature: 'cabinet', taux: 20 }),
      vient('Quatre', '2027-05-01', '75.050', complet, { nature: 'groupe', taux: 5 }), vient('Essai', '2026-12-24', '39.000', { etat: 'essai', jours: 4 }, { nature: 'cabinet', taux: 20 })],
    new Map([['essentiel/annuel', 390_000n], ['essentiel/mensuel', 39_000n], ['complet/annuel', 790_000n]]), new Map([['a', cab('actif')], ['b', cab('a_payer')], ['c', cab('gratuit')], ['d', cab('lecture_seule')]]));
    expect(o).toEqual({ offres: [{ offre: 'essentiel', n: 2, anHt: '390.000', moisHt: '39.000' }, { offre: 'complet', n: 2, anHt: '790.000', moisHt: null }],
      remises: [{ nature: 'cabinet', n: 2, taux: [20] }, { nature: 'groupe', n: 1, taux: [5] }], cabinets: 2 });
  });
});

// ── Par l'API, sur une vraie base ────────────────────────────────────────────────────────────────────────────────────────────────────────
const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const horloge = new Date();
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'encaisser-')), 'veille.json');
const jour = aujourdhuiATunis(horloge), mois = jour.slice(0, 7);
const voisin = (m: string, pas: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + pas, 1)).toISOString().slice(0, 7);
const plus = (j: string, n: number) => new Date(Date.parse(`${j}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
let app: FastifyInstance;
type Corps = Record<string, unknown>;
async function appeler(method: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Corps }> {
  const r = await app.inject({ method, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
const k = Math.random().toString(36).slice(2, 7);
const appareil = { nom: 'Poste', type: 'navigateur' };
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const email = `encaisser-${prenom.toLowerCase()}${++n}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Encaisser ${k}`, motDePasse: MDP });
  const appli = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  const qui = await quiEst(ctx, appli);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), horloge.getTime()) });
  expect(c.corps.etat).toBe('connecte');
  const session = (await admin.query('select id from plateforme.session_console where utilisateur = $1 and fermee_le is null order by ouverte_le desc limit 1', [qui.utilisateur])).rows[0]?.id as string;
  return { id: qui.utilisateur, session, appli, console: String(c.corps.jeton) };
}
let direction: Awaited<ReturnType<typeof membre>>, support: Awaited<ReturnType<typeof membre>>, technique: Awaited<ReturnType<typeof membre>>, editeur = '';
const dossier = async () => (await appeler('GET', `/entreprises/${editeur}/dossier-v10`, direction.appli)).corps.objets as { collection: string; cle: string; rang: number | null; contenu: Corps; revision: number }[];
// Un abonné, et sa facture d'un mois (47,410) préparée par la console puis émise dans SkanFact. `retard` : la même, dont l'échéance est passée depuis tant de jours.
async function factureEmise(nom: string, retard = 0): Promise<{ id: string; cle: string; numero: string; jeton: string }> {
  const email = `encaisser-client${++n}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `Proprio ${nom}`, motDePasse: MDP });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  const id = String((await appeler('POST', '/entreprises', jeton, { raisonSociale: `${nom} ${k}` })).corps.id);
  await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + 3 where entreprise = $1', [id, jour]);
  expect((await appeler('POST', `/console/entreprises/${id}/factures`, direction.console, { offre: 'essentiel', periodicite: 'mensuel', motif: 'Abonnement mensuel' })).statut).toBe(201);
  const objets = await dossier(), brouillon = objets.find((o) => o.collection === 'documents' && o.cle.startsWith(`abonnement-${id}-`));
  const client = objets.find((o) => o.collection === 'clients' && o.cle === brouillon?.contenu.clientId)?.contenu;
  const e = await appeler('POST', `/entreprises/${editeur}/dossier-v10/emettre`, direction.appli, { document: brouillon?.contenu, client, revision: brouillon?.revision, rang: brouillon?.rang ?? null, netAPayer: '47.410' });
  expect(e.statut, JSON.stringify(e.corps)).toBe(200);
  const cle = brouillon?.cle ?? '';
  if (retard) {
    await admin.query('begin'); await admin.query('set local session_replication_role = replica');
    await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date - $3::int where entreprise = $1', [id, jour, retard]);
    await admin.query('update plateforme.facture_abonnement set debut = $2::date - $3::int + 1, fin = $2::date - $3::int + 30 where entreprise = $1', [id, jour, retard]);
    await admin.query('update ventes.piece set echeance = $2::date - $3::int where entreprise = $4 and ref_v10 = $1', [cle, jour, retard, editeur]);
    await admin.query('commit');
  }
  const r = await admin.query('select numero_texte from ventes.piece where entreprise = $1 and ref_v10 = $2 and type = \'facture\'', [editeur, cle]);
  return { id, cle, numero: String(r.rows[0]?.numero_texte), jeton };
}
// Un nombre à virgule s'écrit ainsi dans une pièce (serveur/v10/lecture.ts).
const dec = (t: string) => ({ '~n': t });
async function regler(cle: string, payments: unknown[]) {
  const d = (await dossier()).find((o) => o.collection === 'documents' && o.cle === cle);
  const r = await appeler('POST', `/entreprises/${editeur}/dossier-v10`, direction.appli, { changements: [{ collection: 'documents', cle, rang: d?.rang ?? null, revision: d?.revision, contenu: { ...d?.contenu, payments } }] });
  expect(r.statut, JSON.stringify(r.corps)).toBe(200);
}
type Ecran = {
  du: { montant: string; clients: number; enRetard: number } | null; encaisse: { mois: string; montant: string; reglements: number } | null; rendre: { aDecider: number; montant: string | null; n: number; seul: string | null } | null;
  doivent: { entreprise: { id: string; nom: string }; numero: string; reste: string; retard: number | null; etapes: { pas: string; etat: string; le: string | null }[]; ici: number; part: boolean;
    aQui: { contact: { sorte: string; resultat: string | null; qui: string | null } | null; personne: string | null; telephone: string | null } | null; suivi: { repere: string; a: { nom: string } | null } | null }[];
  mois: { mois: string; encaisse: string; couts: string | null }[]; ceMois: { mois: string; reste: string | null } | null; avecLeDu: string | null; aEmettre: unknown[];
};
const lire = async (jeton = direction.console) => { const r = await appeler('GET', '/console/a-encaisser', jeton); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r.corps as unknown as Ecran; };
const duMois = async (m = mois) => (await appeler('GET', `/console/paiements?mois=${m}`, direction.console)).corps as unknown as { encaisse: { total: string } | null; doivent: { reste: string }[]; couts: { total: string; reste: string | null; lignes: { id: string; libelle: string; retireLe: string | null }[] } };
const enMillimes = (t: string) => Math.round(Number(t) * 1000);

beforeAll(async () => {
  await admin.connect();
  await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
    select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
  fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
  declarerGestesVentes();
  declarerGestesSupport();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx), ...routesConsole(ctx, { veille }), ...routesAbonnement(ctx), ...routesSupport(ctx)]);
  await app.ready();
  direction = await membre('Amira', 'direction');
  support = await membre('Karim', 'support');
  technique = await membre('Walid', 'technique');
  await admin.query('delete from plateforme.facture_abonnement');
  await admin.query('delete from plateforme.editeur');
  editeur = String((await appeler('POST', '/entreprises', direction.appli, { raisonSociale: `SkanFact Encaisser ${k} SARL` })).corps.id);
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); fs.rmSync(path.dirname(veille), { recursive: true, force: true }); });

describe('l\'argent au même endroit, par l\'API', () => {
  it('la direction seule lit À encaisser, À rendre, et exporte ; sans entreprise SkanFact, la page le dit au lieu de compter zéro', async () => {
    for (const chemin of ['/console/a-encaisser', '/console/a-rendre']) expect((await appeler('GET', chemin, support.console)).statut).toBe(403);
    expect((await appeler('POST', '/console/argent/export', support.console, { du: mois, au: mois, motif: 'Pour le comptable' })).statut).toBe(403);
    expect(await lire()).toMatchObject({ editeur: null, du: null, encaisse: null, rendre: null, doivent: [] });
    expect((await appeler('POST', '/console/reglages/factures/editeur', direction.console, { entreprise: editeur, motif: 'Nos factures naissent ici' })).statut).toBe(200);
    expect(await lire()).toMatchObject({ du: { montant: '0.000', clients: 0, enRetard: 0 }, encaisse: { mois, montant: '0.000', reglements: 0 }, doivent: [] });
  });

  it('une facture en retard : l\'appeler ou lui écrire avance son chemin ; répondre à une autre question, non', async () => {
    const a = await factureEmise('Atelier Retard', 4), b = await factureEmise('Boutique Demain');
    let e = await lire();
    expect(e.du).toMatchObject({ montant: '94.820', clients: 2, enRetard: 1 });
    expect(e.doivent.map((d) => d.entreprise.id)).toEqual([a.id, b.id]);
    const la = async () => { const d = (await lire()).doivent.find((x) => x.entreprise.id === a.id); if (!d) throw new Error('ligne attendue'); return d; };
    const retard = await la();
    expect(retard).toMatchObject({ numero: a.numero, reste: '47.410', retard: 4, part: false });
    expect(retard.etapes.map((x) => `${x.pas} ${x.etat}`)).toEqual(['relance sans', 'echeance fait', 'contact a_faire', 'lecture a_venir']);
    expect(retard.etapes[retard.ici]?.pas).toBe('contact');
    // Un appel sans réponse, noté par le support : le pas reste à faire, et dit qui a essayé.
    expect((await appeler('POST', `/console/entreprises/${a.id}/appels`, support.console, { resultat: 'sans_reponse' })).statut).toBe(201);
    const essaye = await la();
    expect(essaye.etapes[2]).toEqual({ pas: 'contact', etat: 'a_faire', le: jour });
    expect(essaye.aQui?.contact).toMatchObject({ sorte: 'appel', resultat: 'sans_reponse', qui: `Karim Encaisser ${k}` });
    // Son numéro : vérifié seulement, la règle de sa fiche.
    const cible = (await admin.query('select m.utilisateur from socle.membre m where m.entreprise = $1', [a.id])).rows[0]?.utilisateur as string, tel = `+216${10_000_000 + (Date.now() % 80_000_000)}`;
    await admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = null where id = $1', [cible, tel]);
    expect((await la()).aQui).toMatchObject({ personne: 'Proprio Atelier Retard', telephone: null });
    await admin.query('update socle.utilisateur set telephone_verifie_le = now() where id = $1', [cible]);
    expect((await la()).aQui).toMatchObject({ telephone: tel });
    // Répondre à une question qu'il a posée ne relance pas sa facture : le pas reste à faire.
    const posee = await appeler('POST', `/entreprises/${a.id}/support`, a.jeton, { sujet: 'Mon cachet', texte: 'Comment poser mon cachet sur la facture ?' }), question = String(posee.corps.id);
    expect(posee.statut, JSON.stringify(posee.corps)).toBeLessThan(300);
    const reponse = await appeler('POST', `/console/support/demandes/${question}/repondre`, support.console, { texte: 'Dans Réglages, Ton entreprise, puis « Cachet ».', article: null });
    expect(reponse.statut, JSON.stringify(reponse.corps)).toBeLessThan(300);
    expect((await la()).etapes[2]).toEqual({ pas: 'contact', etat: 'a_faire', le: jour });
    // Un message écrit depuis la console compte autant qu'un appel : c'est notre mot. Le dernier : l'appel sans réponse est d'il y a une heure.
    await admin.query('begin'); await admin.query('set local session_replication_role = replica');
    await admin.query('update plateforme.note_appel set le = le - interval \'1 hour\' where entreprise = $1', [a.id]);
    await admin.query('commit');
    const envoye = await appeler('POST', `/console/entreprises/${a.id}/ecrire`, support.console, { destinataire: cible, sujet: `Ta facture ${a.numero}`, texte: 'Bonjour, ta facture attend son règlement.' });
    expect(envoye.statut, JSON.stringify(envoye.corps)).toBe(201);
    const ecrit = await la();
    expect(ecrit.etapes[2]).toEqual({ pas: 'contact', etat: 'fait', le: jour });
    expect(ecrit.etapes[ecrit.ici]?.pas).toBe('lecture');
    e = await lire();
    expect(e.doivent.find((d) => d.entreprise.id === b.id)?.etapes.map((x) => x.etat)).toEqual(['a_venir', 'a_venir', 'a_venir', 'a_venir']);
  });

  it('la confier d\'ici, c\'est la confier sur « Aujourd\'hui » : la même ligne', async () => {
    const d = (await lire()).doivent.find((x) => x.retard !== null);
    if (!d?.suivi) throw new Error('une ligne suivie est attendue');
    expect((await appeler('POST', '/console/taches/confier', direction.console, { repere: d.suivi.repere, membre: support.id })).statut).toBe(200);
    expect((await lire()).doivent.find((x) => x.retard !== null)?.suivi?.a?.nom).toBe(`Karim Encaisser ${k}`);
    const accueil = JSON.stringify((await appeler('GET', '/console/accueil', direction.console)).corps);
    expect(accueil).toContain(d.suivi.repere);
  });

  it('deux chemins, un chiffre : le dû, l\'encaissé du mois et chaque mois disent ce que dit la page du mois', async () => {
    const c = await factureEmise('Commerce Payé');
    const avant = voisin(mois, -1), autrefois = voisin(mois, -3);
    await regler(c.cle, [{ id: `v0${k}`, date: `${autrefois}-15`, amount: 7, method: 'virement' }, { id: `v1${k}`, date: `${avant}-28`, amount: 20, method: 'virement' }, { id: `v2${k}`, date: jour, amount: dec('10.41'), method: 'cheque' }]);
    for (const [m, montant] of [[mois, '30'], [avant, '12,500']] as const) {
      expect((await appeler('POST', '/console/paiements/couts', direction.console, { mois: m, libelle: 'Serveurs', montant, dApres: 'Facture hébergeur 118' })).statut).toBe(201);
    }
    // Un coût noté par erreur puis retiré, et un règlement reçu au bureau : la page du mois et les mois côte à côte les comptent pareil.
    expect((await appeler('POST', '/console/paiements/couts', direction.console, { mois: avant, libelle: 'Erreur', montant: '99', dApres: 'Facture d\'un autre' })).statut).toBe(201);
    const erreur = (await duMois(avant)).couts.lignes.find((c) => c.libelle === 'Erreur');
    expect((await appeler('POST', `/console/paiements/couts/${erreur?.id ?? ''}/retirer`, direction.console, { motif: 'Ce n\'est pas à nous' })).statut).toBe(200);
    await admin.query(`insert into plateforme.evenement_abonnement (entreprise, nature, par, motif, avant, apres) values ($1, 'paye', 'exploitation', 'virement reçu au bureau', null, $2)`,
      [c.id, JSON.stringify({ facture: 'F-PAPIER', montant: '5000', moyen: 'virement', le: `${avant}-20`, editeur })]);
    const e = await lire(), ici = await duMois();
    expect(enMillimes(e.du?.montant ?? '')).toBe(ici.doivent.reduce((s, d) => s + enMillimes(d.reste), 0));
    expect(e.encaisse).toMatchObject({ mois, montant: ici.encaisse?.total, reglements: 1 });
    expect(e.mois.map((m) => m.mois)).toEqual([autrefois, voisin(mois, -2), avant, mois]);
    expect(e.mois[2]).toEqual({ mois: avant, encaisse: '25.000', couts: '12.500' });
    for (const m of e.mois) {
      const page = await duMois(m.mois);
      expect(m, m.mois).toEqual({ mois: m.mois, encaisse: page.encaisse?.total, couts: page.couts.lignes.length ? page.couts.total : null });
    }
    // La phrase sous les barres : ce qui reste du mois, et ce qu'il resterait si tout ce qu'on nous doit entrait.
    expect(e.ceMois).toMatchObject({ mois, reste: ici.couts.reste });
    expect(enMillimes(e.avecLeDu ?? '')).toBe(enMillimes(ici.couts.reste ?? '') + enMillimes(e.du?.montant ?? ''));
  });

  it('un remboursement dit fait attend d\'être noté dans SkanFact ; noté sur la facture, il passe tout seul dans « Rendu »', async () => {
    // La base sert à plusieurs fichiers : un autre a pu y laisser de l'argent à rendre. On compare l'écart, et le nom seul quand rien d'autre n'attend.
    const deja = (await lire()).rendre, dejaMontant = enMillimes(deja?.montant ?? '');
    const d = await factureEmise('Dépôt Contesté');
    await regler(d.cle, [{ id: `v3${k}`, date: jour, amount: dec('47.41'), method: 'virement' }]);
    const f = (await admin.query('select id from plateforme.facture_abonnement where entreprise = $1', [d.id])).rows[0]?.id as string;
    const c = await appeler('POST', `/console/factures-abonnement/${f}/contester`, support.console, { canal: 'telephone', dit: 'Je n\'ai jamais choisi cette offre' });
    expect(c.statut).toBe(201);
    const rendre = async () => ((await appeler('GET', '/console/a-rendre', direction.console)).corps.lignes as { etat: string; numero: string; montant: string | null; dit: string | null; contestation: unknown }[]).filter((l) => l.numero === d.numero);
    expect(await rendre()).toMatchObject([{ etat: 'a_decider', montant: null, dit: 'Je n\'ai jamais choisi cette offre' }]);
    expect((await lire()).rendre).toMatchObject({ aDecider: (deja?.aDecider ?? 0) + 1, montant: deja?.montant ?? null, ...(deja?.n ? {} : { seul: `Dépôt Contesté ${k}` }) });
    expect((await appeler('POST', `/console/contestations/${String(c.corps.id)}/regulariser`, direction.console, { issue: 'remboursement', reference: 'VIR-77', montant: '47,410', le: jour, motif: 'Offre jamais choisie' })).statut).toBe(200);
    expect(await rendre()).toMatchObject([{ etat: 'a_noter', montant: '47.410' }]);
    const note = (await lire()).rendre;
    expect([note?.aDecider, enMillimes(note?.montant ?? '')]).toEqual([deja?.aDecider ?? 0, dejaMontant + 47410]);
    await regler(d.cle, [{ id: `v3${k}`, date: jour, amount: dec('47.41'), method: 'virement' }, { id: `r3${k}`, date: jour, amount: dec('-47.41'), method: 'virement', reference: 'VIR-77' }]);
    expect((await rendre()).filter((l) => l.contestation === null && l.etat === 'rendu')).toHaveLength(1);
    expect((await rendre()).filter((l) => l.etat === 'a_noter')).toHaveLength(0);
  });

  it('un client qui s\'en va : sa facture le dit, et son compte attend dans « À rendre »', async () => {
    const a = (await lire()).doivent.find((x) => x.retard !== null);
    if (!a) throw new Error('une facture en retard est attendue');
    const s = await appeler('POST', `/console/entreprises/${a.entreprise.id}/sorties`, direction.console, { cause: 'fermeture', dit: 'On ferme le magasin' });
    expect(s.statut, JSON.stringify(s.corps)).toBe(201);
    expect((await lire()).doivent.find((x) => x.entreprise.id === a.entreprise.id)?.part).toBe(true);
    const lignes = (await appeler('GET', '/console/a-rendre', direction.console)).corps.lignes as { sorte: string; etat: string; entreprise: { id: string }; dit: string | null }[];
    expect(lignes.filter((l) => l.entreprise.id === a.entreprise.id)).toMatchObject([{ sorte: 'depart', etat: 'a_decider', dit: 'On ferme le magasin' }]);
  });

  it('l\'export : les mois et le motif se vérifient, chaque pièce se recoupe avec le livre, et le journal ne garde que des nombres', async () => {
    const exporter = (corps: Corps) => appeler('POST', '/console/argent/export', direction.console, corps);
    expect((await exporter({ du: mois, au: mois, motif: 'x' })).statut).toBe(400);
    expect(await exporter({ du: voisin(mois, 1), au: voisin(mois, 1), motif: 'Pour le comptable' })).toMatchObject({ statut: 400, corps: { champ: 'du' } });
    expect(await exporter({ du: mois, au: voisin(mois, -1), motif: 'Pour le comptable' })).toMatchObject({ statut: 400, corps: { champ: 'au' } });
    expect(await exporter({ du: voisin(mois, -14), au: mois, motif: 'Pour le comptable' })).toMatchObject({ statut: 400, corps: { champ: 'du' } });
    const avant = voisin(mois, -3), r = await exporter({ du: avant, au: mois, motif: `Comptable, trimestre ${k}` });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    const t = r.corps.tables as { pieces: Record<string, string>[]; reglements: { date: string; montant: string }[]; impayes: { reste: string }[]; couts: { mois: string; montant: string }[]; abonnements: unknown[] };
    // Chaque pièce : hors taxes, TVA et timbre font son net, et c'est la ligne du livre des ventes, lue par un autre chemin.
    const livre = await admin.query(`select numero_texte, net_ht, total_tva, timbre, coalesce(retenue, 0) retenue, net_a_payer from ventes.piece where entreprise = $1 and statut = 'emise' and type = 'facture' order by numero_texte`, [editeur]);
    expect(t.pieces.map((p) => p.numero).sort()).toEqual(livre.rows.map((x) => String(x.numero_texte)));
    for (const x of livre.rows as Record<string, string>[]) {
      const p = t.pieces.find((y) => y.numero === x.numero_texte) ?? {};
      expect([p.ht, p.tva, p.timbre, p.retenue, p.net].map((v) => enMillimes(v ?? ''))).toEqual([x.net_ht, x.total_tva, x.timbre, x.retenue, x.net_a_payer].map(Number));
      expect(enMillimes(p.ht ?? '') + enMillimes(p.tva ?? '') + enMillimes(p.timbre ?? '') - enMillimes(p.retenue ?? '')).toBe(enMillimes(p.net ?? ''));
    }
    const e = await lire();
    for (const m of e.mois) {
      expect(t.reglements.filter((x) => x.date.startsWith(m.mois)).reduce((s, x) => s + enMillimes(x.montant), 0), m.mois).toBe(enMillimes(m.encaisse));
      expect(t.couts.filter((x) => x.mois === m.mois).reduce((s, x) => s + enMillimes(x.montant), 0), m.mois).toBe(enMillimes(m.couts ?? '0'));
    }
    expect(t.impayes.reduce((s, x) => s + enMillimes(x.reste), 0)).toBe(enMillimes(e.du?.montant ?? ''));
    // Le journal : la période, le nombre de lignes de chaque feuille, le motif. Ni un nom, ni un montant.
    const g = await admin.query(`select role, motif, apres from plateforme.geste_console where geste = 'paiements.exporte' and motif = $1`, [`Comptable, trimestre ${k}`]);
    expect(g.rows).toEqual([{ role: 'direction', motif: `Comptable, trimestre ${k}`, apres: { du: avant, au: mois, lignes: { pieces: t.pieces.length, reglements: t.reglements.length, impayes: t.impayes.length, abonnements: t.abonnements.length, couts: t.couts.length } } }]);
  });

  it('la base refuse au support ce que l\'écran ne lui montre pas, et une période sans fin', async () => {
    const comme = async (m: typeof direction, sql: string, v: unknown[]) => {
      const c = await pool.connect();
      try { await c.query('begin'); await c.query('select set_config(\'app.utilisateur\', $1, true), set_config(\'app.session_console\', $2, true)', [m.id, m.session]); await c.query(sql, v); return 'lu'; }
      catch (x) { return String((x as { message?: string }).message); } finally { await c.query('rollback'); c.release(); }
    };
    // À qui parler et le dernier mot : la direction et le support, jamais la technique.
    for (const [m, attendu] of [[direction, true], [support, true], [technique, false]] as const) expect(await comme(m, 'select plateforme.console_derniers_contacts($1::uuid[])', [[editeur]]) === 'lu').toBe(attendu);
    for (const f of ['console_encaisses_des_mois', 'console_montants_de_nos_factures']) {
      expect(await comme(direction, `select plateforme.${f}($1, $2)`, [plus(jour, -30), jour]), f).toBe('lu');
      expect(await comme(support, `select plateforme.${f}($1, $2)`, [plus(jour, -30), jour]), f).not.toBe('lu');
      expect(await comme(direction, `select plateforme.${f}($1, $2)`, [plus(jour, -900), jour]), f).toContain('cette période ne se lit pas');
    }
  });
});
