// (1.390.497, vu sur le registre d'essai de la 492) « Importer avec l'IA » lisait un registre de ventes et ignorait sa colonne « Reste à payer » : la fenêtre
// disait « Ton fichier ne dit pas lesquelles sont payées » et proposait « elles sont toutes payées ». L'argent à recevoir disparaissait. Ce qui est garanti ici :
//   - ce qu'il reste à payer se lit dans SA case, jamais dans la réponse de l'IA ; zéro veut dire payée ; une case vide ne dit rien ;
//   - une colonne « Réglé » qui porte des sommes donne le reste (le TTC moins la somme) ; « oui », « non » ou une date se lisent comme avant ;
//   - un reste plus grand que la facture, ou qui contredit « payé », se dit : la ligne est à vérifier ;
//   - une liste qui ne donne que ce qui reste dû entre pour ce montant ; un avoir n'a pas de reste ;
//   - une facture à encaisser prend une échéance (date plus délai du client), sinon elle n'entrerait jamais dans les relances (constat 172) ;
//   - un achat réglé en partie entre avec son règlement, et garde ce qu'il en reste ;
//   - sans client ou sans montant, une facture d'avant n'entre pas, même cochée.
import { describe, expect, it } from 'vitest';
import { appliquerPlan, propositionDuDocument, SCHEMA_LIGNES, SCHEMA_PLAN, CONSIGNE_LIGNES, CONSIGNE_PLAN, type PlanIA, type Proposition } from '../../serveur/achats/import-ia.ts';
import { lireClasseur } from '../../serveur/import/classeur.ts';
import { rendreTout } from '../../textes/index.ts';
import { classeurDe } from '../classeur.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const rendu = (x: Proposition) => JSON.parse(JSON.stringify(rendreTout(x, 'fr')).replace(/[\u00a0\u202f]/g, ' ')) as Omit<Proposition, 'lignes'> & { lignes: (Omit<Proposition['lignes'][number], 'doutes'> & { doutes: string[] })[] };
const RIEN = { date: '', fournisseur: '', matricule: '', numero: '', objet: '', ht: '', tva: '', timbre: '', ttc: '', paye: '', reste: '', echeance: '' };

const VENTES = [
  ['N° facture', 'Date', 'Client', 'Montant TTC', 'Reste à payer', 'Échéance'],
  ['F-2026-118', '16/10/2026', 'Hôtel Dar El Marsa', 1200.5, 700.5, '15/11/2026'],
  ['F-2026-121', '22/10/2026', 'Café Ennour', 842.375, 342.375, ''],
  ['F-2026-125', '02/11/2026', 'Café Ennour', 250, 0, ''],
  ['F-2026-130', '09/11/2026', 'Résidence El Yasmine', 595, '', ''],
  ['F-2026-131', '10/11/2026', 'Résidence El Yasmine', 100, 150, ''],
  ['AV-2026-004', '12/11/2026', 'Café Ennour', -50, -50, ''],
];
const PLAN: PlanIA = { nature: 'ventes', vu: 'un registre de 6 ventes', caseDuTotal: '', remarques: [], onglets: [{ nom: 'Ventes', premiereLigne: 2, derniereLigne: 7, lignesExclues: [],
  colonnes: { ...RIEN, numero: 'A', date: 'B', fournisseur: 'C', ttc: 'D', reste: 'E', echeance: 'F' } }] };
const registre = () => lireClasseur(classeurDe([['Ventes', VENTES]]));

describe('le serveur lit ce qu\'il reste à payer', () => {
  it('la colonne « Reste à payer » se lit dans ses cases : en partie, zéro, vide, plus grande que la facture', () => {
    const p = rendu(appliquerPlan(registre(), PLAN));
    expect(p.lignes.map((l) => [l.numero, l.ttc, l.reste, l.paye, l.echeance, l.doutes])).toEqual([
      ['F-2026-118', '1200.500', '700.500', false, '2026-11-15', []],
      ['F-2026-121', '842.375', '342.375', false, null, []],
      ['F-2026-125', '250.000', '0.000', true, null, []],
      ['F-2026-130', '595.000', null, null, null, []],
      ['F-2026-131', '100.000', null, null, null, ['il resterait 150,000 à payer sur 100,000']],
      ['AV-2026-004', '-50.000', null, null, null, []],
    ]);
  });

  it('une réponse sans « reste » (l\'IA d\'avant) se lit comme avant ; la consigne et les deux formes le demandent', () => {
    const avant = Object.fromEntries(Object.entries(PLAN.onglets[0]?.colonnes ?? RIEN).filter(([k]) => k !== 'reste')) as PlanIA['onglets'][number]['colonnes'];
    const p = rendu(appliquerPlan(registre(), { ...PLAN, onglets: [{ nom: 'Ventes', premiereLigne: 2, derniereLigne: 3, lignesExclues: [], colonnes: avant }] }));
    expect(p.lignes.map((l) => [l.reste, l.paye])).toEqual([[null, null], [null, null]]);
    for (const c of [CONSIGNE_PLAN, CONSIGNE_LIGNES]) expect(c).toContain('"reste" (ce qu\'il en reste à payer');
    expect(JSON.stringify(SCHEMA_PLAN)).toContain('"paye","reste","echeance"');
    expect(JSON.stringify(SCHEMA_LIGNES)).toContain('"paye","reste","echeance"');
  });

  it('« Réglé » en sommes donne le reste ; oui, non et une date se lisent comme avant ; une contradiction se dit', () => {
    const l = (x: Partial<typeof RIEN>) => ({ ...RIEN, date: '16/10/2026', fournisseur: 'Café Ennour', numero: '1', ttc: '842,375', ...x });
    const p = rendu(propositionDuDocument({ nature: 'ventes', vu: 'une photo', totalImprime: '', remarques: [], lignes: [
      l({ paye: '500,000' }), l({ paye: '842,375' }), l({ paye: '0' }), l({ paye: 'oui' }), l({ paye: '12/11/2026' }), l({ paye: 'on verra' }),
      l({ paye: 'oui', reste: '342,375' }), l({ paye: 'non', reste: '0' }), l({ paye: '12/11/2026', reste: '342,375' }), l({ paye: 'non', reste: '342,375' }),
      l({ ttc: '', reste: '342,375' }), l({ paye: '900,000' }), l({ reste: '???' })] }));
    expect(p.lignes.map((x) => [x.ttc, x.reste, x.paye, x.payeLe, x.doutes])).toEqual([
      ['842.375', '342.375', false, null, []],
      ['842.375', '0.000', true, null, []],
      ['842.375', null, false, null, []],
      ['842.375', null, true, null, []],
      ['842.375', null, true, '2026-11-12', []],
      ['842.375', null, null, null, ['payé ? (« on verra »)']],
      ['842.375', '342.375', false, null, ['le fichier dit « payé », et 342,375 à payer']],
      ['842.375', '0.000', true, null, ['le fichier dit « non payé », et plus rien à payer']],
      // Une date de règlement et un reste : le dernier acompte reçu, rien de contradictoire.
      ['842.375', '342.375', false, '2026-11-12', []],
      ['842.375', '342.375', false, null, []],
      // Une liste d'impayés ne donne souvent que ce qui reste dû : la facture entre pour ce montant.
      ['342.375', '342.375', false, null, []],
      ['842.375', null, null, null, ['il resterait -57,625 à payer sur 842,375']],
      ['842.375', null, null, null, ['reste à payer illisible (« ??? »)']],
    ]);
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any */
const C = ecranDeLaPlateforme('core.js') as any;
const AUJ = '2026-12-16';
const dossier = () => ({ company: { currency: 'TND', paymentTermsDays: 30 }, clients: [{ id: 'c-nour', name: 'Café Ennour', matricule: '', paymentTermsDays: 45 }], documents: [], ventesAvant: [] as any[],
  accounts: [{ id: 'biat', name: 'BIAT', kind: 'banque' }], suppliers: [] as any[], purchases: [] as any[], closedUntil: '' });

describe('ce qu\'il en reste entre dans les factures d\'avant SkanFact', () => {
  const lues = () => rendu(appliquerPlan(registre(), PLAN));
  it('chaque facture garde son reste et prend une échéance ; ce que le fichier tait est désigné, pour qu\'on le demande', () => {
    const p = C.planImportVentesAvant(lues(), dossier(), AUJ, false);
    expect(p.lignes.map((l: any) => [l.vente.number, l.statut, l.vente.paye, l.vente.reste, l.vente.dueDate, l.posee, l.muette])).toEqual([
      ['F-2026-118', 'nouveau', false, 700.5, '2026-11-15', false, false],
      // Le délai de CE client, 45 jours ; celui des réglages, 30 jours, pour les autres.
      ['F-2026-121', 'nouveau', false, 342.375, '2026-12-06', true, false],
      ['F-2026-125', 'nouveau', true, 0, '', false, false],
      ['F-2026-130', 'nouveau', false, 595, '2026-12-09', true, true],
      ['F-2026-131', 'verifier', false, 100, '2026-12-10', true, true],
      ['AV-2026-004', 'nouveau', false, 0, '', false, false],
    ]);
    // « Elles sont toutes payées » ne touche que ce que le fichier tait.
    expect(C.planImportVentesAvant(lues(), dossier(), AUJ, true).lignes.map((l: any) => l.vente.reste)).toEqual([700.5, 342.375, 0, 0, 0, 0]);
  });

  it('elles entrent dans les relances, en retard dès leur échéance passée', () => {
    const d = dossier(), p = C.planImportVentesAvant(lues(), d, AUJ, false);
    C.appliquerImportVentesAvant(d, p, [0, 1, 2, 3]);
    expect(C.retardsClients(d, d.company, AUJ).map((x: any) => x.doc.number).sort()).toEqual(['F-2026-118', 'F-2026-121', 'F-2026-130']);
    expect(C.clientSummary(d, d.company, 'c-nour').due).toBe(342.375);
  });

  it('sans client ou sans montant, elle n\'entre pas, même cochée', () => {
    const d = dossier(), l = { ...lues().lignes[0], reste: null, paye: null };
    const p = C.planImportVentesAvant({ lignes: [{ ...l, fournisseur: '' }, { ...l, ttc: null }, l] }, d, AUJ, false);
    expect(p.lignes.map((x: any) => x.statut)).toEqual(['refus', 'refus', 'nouveau']);
    expect(C.appliquerImportVentesAvant(d, p, [0, 1, 2]).ventes).toHaveLength(1);
  });
});

describe('un achat réglé en partie', () => {
  const ligne = (x: object) => ({ ou: 'Achats!2', date: '2026-10-01', fournisseur: 'Kamel Matériaux', matricule: '', numero: '', objet: '', echeance: null, ht: '1000.000', tva: '190.000', timbre: '1.000', ttc: '1191.000', ttcEcrit: true, paye: false, payeLe: null, reste: null, doutes: [], ...x });
  it('entre avec ce qui a été payé, depuis le compte choisi ; il en reste ce que dit le fichier', () => {
    const d = dossier(), lignes = [ligne({ numero: 'K-1', reste: '391.000', payeLe: '2026-10-20' }), ligne({ numero: 'K-2', reste: '0.000', paye: true }), ligne({ numero: 'K-3', reste: '1191.000' })];
    const p = C.planImportAchats({ lignes }, d, d.company, AUJ);
    expect(p.lignes.map((l: any) => [l.paye, l.reste])).toEqual([[false, 391], [true, null], [false, null]]);
    C.appliquerImportAchats(d, p, [0, 1, 2], { compte: 'biat' });
    expect(d.purchases.map((a: any) => [a.number, a.payments.map((r: any) => [r.date, r.amount])])).toEqual([
      ['K-1', [['2026-10-20', 800]]], ['K-2', [['2026-10-01', 1191]]], ['K-3', []]]);
    // Sans compte choisi, rien ne se règle.
    const autre = dossier();
    C.appliquerImportAchats(autre, C.planImportAchats({ lignes }, autre, autre.company, AUJ), [0], {});
    expect(autre.purchases[0].payments).toEqual([]);
  });
});
