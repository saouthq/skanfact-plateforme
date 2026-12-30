// L'accueil du matin (1.390.473 ; docs/console.md), sans navigateur ni base :
//   - chaque ligne va dans un groupe (maintenant, aujourd'hui, cette semaine), et dit jusqu'où elle se reporte ;
//   - reportée, elle quitte la liste jusqu'à son jour, et revient avant s'il s'aggrave ;
//   - son repère la reconnaît d'une lecture à l'autre, sans jamais porter un nom ;
//   - chaque sorte a sa phrase, sa situation et UN geste ;
//   - à côté, le mois, les arrivées et l'équipe se comptent comme sur les écrans qu'ils ouvrent.
import { describe, expect, it } from 'vitest';
import { arriveesDeLaSemaine, enPlusDe, graviteDe, groupeDe, leMois, lireTaches, payesEnLigne, quiFaitQuoi, ranger, repereDe, reportMax, rolesDe, sauvegardeDeLaNuit } from '../../serveur/console/accueil.ts';
import { REGLES } from '../../exploitation/veille.ts';
import type { Entreprise, Ligne } from '../../serveur/console/decider.ts';
import type { Paiements } from '../../serveur/console/paiements.ts';
import type { LigneDemande } from '../../serveur/console/support.ts';
import '../../web/console/src/textes.ts';
import { voir, type LigneRangee } from '../../web/console/src/accueil.ts';
import { jourEtMois, jourProche } from '../../web/console/src/temps.ts';

const JOUR = '2026-12-28';
// Les espaces insécables d'un nombre et de son mot se lisent comme des espaces.
const net = (s: string) => s.replace(/\s/g, ' ');
const E = { id: '01a00000-0000-7000-8000-000000000001', nom: 'Boulangerie El Fourn' };
const L = {
  service: (grave: boolean): Ligne => ({ sorte: 'service', ouvre: 'service', cle: 'hors-machine', titre: 'la copie est en retard', faire: 'sur le serveur : sudo systemctl status skanfact-hors-machine.', regle: 'hors-machine', depuis: '2026-12-28T06:00:00Z', grave }),
  secret: (jours: number): Ligne => ({ sorte: 'secret', ouvre: 'service', nom: 'Clé SMS', echeance: '2026-12-31', jours }),
  silence: { sorte: 'veille_silencieuse', ouvre: 'service', derniere: '2026-12-28T06:00:00Z' } as Ligne,
  panne: { sorte: 'envois_en_panne', ouvre: 'service', n: 3, depuis: '2026-12-28T02:00:00Z', heures: 4 } as Ligne,
  incident: (niveau: 'mineur' | 'majeur' | 'critique', dit = false): Ligne => ({ sorte: 'incident', ouvre: 'service', id: `01a00000-0000-7000-8000-00000000000${niveau.length}`, ref: 'INC-2026-014', titre: 'la base ne répond plus', niveau, ouvertLe: '2026-12-28T07:30:00Z', public: dit }),
  pause: { sorte: 'pause', ouvre: 'service', partenaire: 'ttn', jusquAu: '2026-12-28T12:00:00Z', motif: 'maintenance' } as Ligne,
  urgence: { sorte: 'urgence', ouvre: 'equipe', id: 'u1', nom: 'Nour', etat: 'attend', ouvertLe: '2026-12-28T08:00:00Z', jusqua: '2026-12-29T08:00:00Z', serviLe: null, par: 'Skander', machine: false } as Ligne,
  support: (urgente: boolean): Ligne => ({ sorte: 'support', ouvre: 'support', demande: { id: 'd1', numero: 4, sujet: 'La caisse n\'imprime plus', canal: 'application' }, entreprise: E, demandeur: 'Salma', heures: 27, depuis: '2026-12-27T06:00:00Z', urgente }),
  retard: (jours: number, echeance = '2026-12-24'): Ligne => ({ sorte: 'en_retard', ouvre: 'fiche', entreprise: E, echeance, lectureSeuleLe: '2026-12-31', jours, apresEssai: false }),
  lecture: (depuis: string): Ligne => ({ sorte: 'lecture_seule', ouvre: 'fiche', entreprise: E, depuis, raison: 'non_renouvele' }),
  essai: (jours: number): Ligne => ({ sorte: 'essai_sans_usage', ouvre: 'fiche', entreprise: E, jusquAu: '2026-12-30', jours, proprietaire: null }),
  aFacturer: (jours: number): Ligne => ({ sorte: 'a_facturer', ouvre: 'fiche', entreprise: E, jusquAu: '2027-01-06', jours, offre: 'essentiel', periodicite: 'mensuel' }),
  choisie: { sorte: 'offre_choisie', ouvre: 'fiche', entreprise: E, offre: 'essentiel', periodicite: 'annuel', le: '2026-12-28T08:00:00Z', par: 'Salma', refus: null } as Ligne,
  cabinet: { sorte: 'facture_cabinet', ouvre: 'cabinet', cabinet: E, debut: '2026-12-28', le: '2026-12-28T08:00:00Z', motif: 'Il manque X.' } as Ligne,
  designer: (bloquees: number): Ligne => ({ sorte: 'designer_editeur', ouvre: 'reglages', bloquees }),
  aEmettre: { sorte: 'a_emettre', ouvre: 'facture', entreprise: E, debut: '2026-12-28', fin: '2027-01-27', prepareLe: '2026-12-26T08:00:00Z', jours: 2, ecran: '/v10/?e=x#/doc/abonnement-1' } as Ligne,
  defaite: { sorte: 'facture_defaite', ouvre: 'fiche', entreprise: E, numero: 'FAC-1', payeeLe: '2026-12-02T08:00:00Z', fin: '2027-12-01', ecran: '/v10/?e=x#/doc/abonnement-2', cause: 'avoir', trop: null } as Ligne,
  trop: { sorte: 'trop_percu', ouvre: 'paiements', entreprise: E, numero: 'FAC-1', trop: '10.000', devise: 'TND', annulee: false, ecran: '/v10/?e=x#/doc/abonnement-2' } as Ligne,
  contestation: { sorte: 'contestation', ouvre: 'fiche', entreprise: E, numero: 'FAC-1', ouverteLe: '2026-12-18', jours: 10 } as Ligne,
  remboursement: { sorte: 'remboursement_a_noter', ouvre: 'paiements', entreprise: E, numero: 'FAC-1', montant: '47.410', le: '2026-12-20' } as Ligne,
  sortie: { sorte: 'sortie', ouvre: 'fiche', entreprise: E, fin: '2026-12-22', jours: 6, restantes: ['donnees', 'remboursement'] } as Ligne,
  effacement: (jours: number, etat = 'a_decider'): Ligne => ({ sorte: 'effacement', ouvre: 'donnees', id: 'f1', ref: 'EFF-1', etat, echeance: '2026-12-30', jours }) as Ligne,
};
const TOUTES: Ligne[] = [L.service(true), L.service(false), L.secret(-2), L.secret(20), L.silence, L.panne, L.incident('critique'), L.incident('mineur', true), L.pause, L.urgence, L.support(true), L.support(false), L.retard(3), L.lecture(JOUR), L.essai(1),
  L.aFacturer(9), L.choisie, L.cabinet, L.designer(2), L.aEmettre, L.defaite, L.trop, L.contestation, L.remboursement, L.sortie, L.effacement(2), L.effacement(-1), L.effacement(5, 'a_faire')];

describe('l\'accueil du matin : où va une ligne', () => {
  it('maintenant : quelqu\'un ne travaille pas ou attend trop ; aujourd\'hui : l\'échéance tombe bientôt ; le reste, cette semaine', () => {
    const g = (l: Ligne) => groupeDe(l, JOUR);
    for (const l of [L.service(true), L.silence, L.panne, L.incident('critique'), L.incident('majeur'), L.support(true), L.support(false), L.secret(-2), L.effacement(-1)]) expect(g(l), l.sorte).toBe('maintenant');
    for (const l of [L.retard(3), L.lecture(JOUR), L.lecture('2026-12-27'), L.essai(1), L.aFacturer(5), L.choisie, L.cabinet, L.designer(1), L.aEmettre, L.defaite, L.urgence, L.incident('mineur'), L.secret(5), L.effacement(2)]) expect(g(l), l.sorte).toBe('aujourdhui');
    for (const l of [L.service(false), L.retard(6), L.lecture('2026-12-24'), L.essai(3), L.aFacturer(9), L.designer(0), L.trop, L.contestation, L.remboursement, L.sortie, L.pause, L.secret(20), L.effacement(9)]) expect(g(l), l.sorte).toBe('semaine');
  });

  it('ce qui empêche quelqu\'un de travailler ne se reporte pas ; ce qui attend maintenant, à demain au plus ; le reste, trente jours', () => {
    for (const l of [L.service(true), L.silence, L.panne, L.incident('critique'), L.incident('majeur'), L.support(true)]) expect(graviteDe(l, JOUR), l.sorte).toBe(0);
    expect(graviteDe(L.incident('mineur'), JOUR)).toBe(2);
    expect([graviteDe(L.support(false), JOUR), graviteDe(L.retard(3), JOUR), graviteDe(L.trop, JOUR)]).toEqual([1, 2, 3]);
    expect([0, 1, 2, 3].map((x) => reportMax(x as 0 | 1 | 2 | 3, JOUR))).toEqual([null, '2026-12-29', '2027-01-27', '2027-01-27']);
  });

  it('elle ne se confie qu\'à un rôle qui la lit sur son accueil', () => {
    expect(rolesDe(L.service(false))).toEqual(['direction', 'technique']);
    expect(rolesDe(L.incident('mineur'))).toEqual(['direction', 'technique']);
    expect(rolesDe(L.support(false))).toEqual(['direction', 'support']);
    expect(rolesDe(L.trop)).toEqual(['direction']);
  });

  it('son repère la reconnaît sans la nommer : la même ligne relue a le même, une autre échéance un autre, et jamais un nom', () => {
    const reperes = TOUTES.map(repereDe);
    for (const r of reperes) { expect(r).toMatch(/^[a-z_]{3,40}(:[A-Za-z0-9_.-]{1,80}){0,2}$/); expect(r).not.toMatch(/Boulangerie|Cl.? SMS|FAC-1|base ne/); }
    expect(repereDe(L.retard(3))).toBe(repereDe(L.retard(1)));
    expect(repereDe(L.retard(3))).not.toBe(repereDe(L.retard(3, '2027-01-24')));
    expect(repereDe(L.secret(3))).toBe(repereDe(L.secret(1)));
  });
});

describe('l\'accueil du matin : la liste rangée', () => {
  const demandes = [{ id: 'd1', suivieParId: 'u2', suiviePar: 'Nour' }] as unknown as LigneDemande[];
  it('les groupes dans l\'ordre, l\'ordre de la liste gardé dans chacun ; à qui : le suivi d\'une demande, sinon la personne à qui elle est confiée', () => {
    const lignes = [L.trop, L.support(false), L.retard(3), L.service(true), L.sortie];
    const r = ranger(lignes, [{ repere: repereDe(L.trop), au: null, gravite: null, par: null, a: { id: 'u1', nom: 'Skander' } }], demandes, JOUR);
    expect(r.lignes.map((l) => l.sorte)).toEqual(['support', 'service', 'en_retard', 'trop_percu', 'sortie']);
    expect(r.lignes.map((l) => l.a?.nom ?? null)).toEqual(['Nour', null, null, 'Skander', null]);
    expect(r.reportees).toEqual([]);
  });

  it('reportée, elle attend son jour à part ; ce jour-là elle revient ; aggravée, elle revient avant ; ce qui ne se reporte pas ne s\'y cache jamais', () => {
    const t = (l: Ligne, au: string, gravite: number) => ({ repere: repereDe(l), au, gravite, par: 'Skander', a: null });
    const reportee = ranger([L.retard(6), L.trop], [t(L.retard(6), '2026-12-30', 3)], [], JOUR);
    expect([reportee.lignes.map((l) => l.sorte), reportee.reportees.map((l) => [l.sorte, l.report])]).toEqual([['trop_percu'], [['en_retard', { au: '2026-12-30', par: 'Skander' }]]]);
    expect(ranger([L.retard(6)], [t(L.retard(6), JOUR, 3)], [], JOUR).reportees).toEqual([]);
    // Reportée quand rien ne pressait (3), elle passe dans « Aujourd'hui » (2) : elle revient sans attendre son jour.
    expect(ranger([L.retard(3)], [t(L.retard(3), '2026-12-30', 3)], [], JOUR).lignes).toHaveLength(1);
    expect(ranger([L.support(true)], [t(L.support(true), '2026-12-30', 1)], [], JOUR).lignes).toHaveLength(1);
  });

  it('chacun compte ce qui lui est confié une seule fois : une demande qu\'il suit est une demande, pas une ligne de plus', () => {
    const r = ranger([L.support(false), L.trop], [{ repere: repereDe(L.trop), au: null, gravite: null, par: null, a: { id: 'u2', nom: 'Nour' } }], demandes, JOUR);
    expect(quiFaitQuoi([{ id: 'u1', nom: 'Skander', role: 'direction', vu: null }, { id: 'u2', nom: 'Nour', role: 'support', vu: 'hier' }], r.lignes, demandes))
      .toEqual([{ id: 'u1', nom: 'Skander', role: 'direction', vu: null, confiees: 0, suivies: 0 }, { id: 'u2', nom: 'Nour', role: 'support', vu: 'hier', confiees: 1, suivies: 1 }]);
  });

  it('ce que la base rend d\'illisible ne compte pas', () => {
    expect(lireTaches(null)).toEqual({ taches: [], equipe: [] });
    expect(lireTaches({ taches: [{ au: '2026-12-30' }, { repere: 'x', au: 3, gravite: 'a', a: { id: 1 } }], equipe: [{ id: 'u' }, { id: 'u1', nom: 'S', role: 'direction', vu: 4 }] }))
      .toEqual({ taches: [{ repere: 'x', au: null, gravite: null, par: null, a: null }], equipe: [{ id: 'u1', nom: 'S', role: 'direction', vu: null }] });
  });
});

describe('l\'accueil du matin : ce qu\'elle dit', () => {
  // Une ligne, comme on la lit : son titre, sa phrase, sa situation et son geste.
  const dit = (l: Ligne) => { const v = voir(ranger([l], [], [], JOUR).lignes[0] as unknown as LigneRangee, JOUR, true, Date.parse('2026-12-28T08:00:00Z'));
    return [net(v.titre), net(v.phrase), 'ton' in (v.situation ?? {}) ? [(v.situation as { ton: string }).ton, net((v.situation as { texte: string }).texte)] : null, v.geste]; };

  it('chaque sorte a son titre, sa phrase et un geste ; sa situation se dit en mots ou en montant', () => {
    const rangees = ranger(TOUTES, [], [], JOUR).lignes as unknown as LigneRangee[];
    expect(rangees).toHaveLength(TOUTES.length);
    for (const l of rangees) {
      const v = voir(l, JOUR, true, Date.parse('2026-12-28T08:00:00Z'));
      expect(v.titre, l.sorte).toMatch(/\S/);
      expect(v.phrase, l.sorte).toMatch(/\S/);
      expect(`${v.titre} ${v.phrase} ${JSON.stringify(v.situation)} ${v.geste.texte}`, l.sorte).not.toMatch(/undefined|NaN|\{\w+\}|Invalid|console\.ecran/);
      expect(v.geste.texte, l.sorte).toMatch(/^[A-ZÀ-Ý]/);
      expect('href' in v.geste || 'ecrire' in v.geste || 'facturer' in v.geste, l.sorte).toBe(true);
    }
  });

  it('un incident ouvert dit ce qui ne marche pas, sa gravité, si les clients le savent, depuis quand, et mène à lui', () => {
    expect(dit(L.incident('critique'))).toEqual(['La base ne répond plus', 'Incident critique, INC-2026-014. Rien n\'est encore dit aux clients.', ['mal', 'Depuis 30 min'],
      { texte: 'Voir l\'incident', href: '#/service/incidents?sujet=01a00000-0000-7000-8000-000000000008' }]);
    expect(dit(L.incident('mineur', true)).slice(1, 3)).toEqual(['Incident mineur, INC-2026-014. Les clients le lisent sur la page d\'état.', ['attend', 'Depuis 30 min']]);
  });

  it('une alerte dit ce qui est en jeu, et mène à sa page ; les commandes du serveur ne se lisent pas ici', () => {
    expect(dit(L.service(true))).toEqual(['La copie est en retard', 'Tout est intact sur le serveur ; mais si le site était perdu maintenant, ce qui attend serait perdu avec lui.', ['mal', 'Depuis 2 h'],
      { texte: 'Voir l\'alerte', href: '#/service/incidents?sujet=alerte' }]);
    // Une alerte dont la règle n'est pas connue garde les mots de la veille ; chaque règle branchée a sa phrase.
    expect(dit({ ...L.service(false), faire: 'libère de la place', regle: null } as Ligne)[1]).toBe('Libère de la place');
    for (const r of REGLES.filter((x) => x.branchee)) expect(dit({ ...L.service(true), regle: r.id } as Ligne)[1], r.id).toMatch(/^[A-ZÀ-Ý].{20,}\.$/);
  });

  it('un client qui doit se dit par son montant ; un essai fini n\'est pas « en fin d\'essai » ; sans l\'entreprise SkanFact à soi, la facture se prépare sur la fiche', () => {
    const base = { repere: 'r', groupe: 'aujourdhui', gravite: 2, reportMax: null, roles: [], a: null, report: null } as const;
    const doit = voir({ ...base, ...L.lecture('2026-12-22'), enPlus: { pieces: 4, reste: { montant: '49.866', devise: 'TND' } } } as unknown as LigneRangee, JOUR, true);
    expect(doit.situation).toEqual({ montant: '49,866\u00a0DT' });
    const fini = voir({ ...base, ...L.retard(3), apresEssai: true, enPlus: { pieces: 31 } } as unknown as LigneRangee, JOUR, true);
    expect(fini.geste).toMatchObject({ ecrire: 'essai_fini' });
    expect(net(fini.phrase)).toBe('Essai fini le 24 décembre sans offre payée. 31 pièces créées.');
    const prix = { ...base, ...L.aFacturer(5), enPlus: { ht: '31.200' } } as unknown as LigneRangee;
    expect([voir(prix, JOUR, true).geste, voir(prix, JOUR, false).geste]).toEqual([{ texte: 'Préparer sa facture', facturer: true }, { texte: 'Ouvrir la fiche', href: `#/clients/${E.id}` }]);
    expect(voir(prix, JOUR, true).situation).toEqual({ montant: '31,200\u00a0DT\u00a0HT' });
  });

  it('un jour proche se dit comme on le dit', () => {
    expect(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-31', '2027-01-01', '2027-01-04', '2026-12-22', '2027-09-02'].map((j) => net(jourProche(j, JOUR))))
      .toEqual(['hier', 'aujourd\'hui', 'demain', 'jeudi', 'vendredi', 'le 4 janvier', 'le 22 décembre', 'le 2 septembre 2027']);
    expect([jourProche('2027-02-01', JOUR), jourEtMois('2027-01-01'), jourEtMois(JOUR)].map(net)).toEqual(['le 1er février', 'vendredi 1er janvier', 'lundi 28 décembre']);
  });
});

describe('l\'accueil du matin : à côté', () => {
  const entreprise = (id: string, x: Partial<Entreprise> = {}): Entreprise => ({ id, raisonSociale: `E ${id}`, matricule: null, active: true, creeLe: '2026-12-26', organisation: { id: 'o', type: 'solo', nom: 'o' }, tenuePar: null, proprietaire: null,
    membres: 1, derniereActivite: null, pieces: 7, faits: {} as Entreprise['faits'], etat: { etat: 'essai', jusquAu: '2027-01-20', jours: 23 } as unknown as Entreprise['etat'], ...x });
  const recu = (moyen: string, montant: bigint, noteLe: string) => ({ id: noteLe, date: JOUR, montant, devise: 'TND', decimales: 3, mode: 'x', moyen, reference: null, numero: null, entreprise: E, noteLe, konnect: null, ecran: '' });
  const p = (x: Partial<Paiements> = {}): Paiements => ({ mois: '2026-12', editeur: { entreprise: 'ed', raisonSociale: 'SkanFact', devise: 'TND', decimales: 3 }, recus: [recu('konnect', 100_000n, '2026-12-28T07:00:00Z'), recu('virement', 40_500n, '2026-12-28T07:30:00Z')], ouvertes: [], aEmettre: [], couts: [], horsPlateforme: [], defaites: [], ...x } as unknown as Paiements);

  it('le mois : l\'encaissé et les coûts de l\'écran Paiements ; sans coût noté, ce qui reste ne se dit pas ; sans entreprise SkanFact, rien', () => {
    const cout = (montant: bigint, retireLe: string | null = null) => ({ id: String(montant), libelle: 'Serveur', montant, dApres: '', saisiLe: '', saisiPar: null, retireLe, retirePar: null });
    const o = (net: bigint, regle: bigint, qui = E) => ({ piece: String(net), numero: 'F', echeance: '2026-12-30', debut: '2026-12-01', fin: '2026-12-31', devise: 'TND', decimales: 3, net, avoirs: [], reglements: [regle], entreprise: qui, ecran: '', timbre: 1000n });
    expect(leMois(p(), [], JOUR)).toEqual({ mois: '2026-12', encaisse: '140.500', devise: 'TND', reglements: 2, couts: { total: '0.000', n: 0 }, reste: null, du: { montant: '0.000', clients: 0 } });
    expect(leMois(p({ couts: [cout(200_000n), cout(9n, 'x')], ouvertes: [o(47_410n, 20_000n), o(47_410n, 0n), o(10_000n, 0n, { id: 'z', nom: 'Z' })] } as unknown as Partial<Paiements>), [], JOUR))
      .toMatchObject({ couts: { total: '200.000', n: 1 }, reste: '-59.500', du: { montant: '84.820', clients: 2 } });
    expect(leMois(p({ editeur: null }), [], JOUR)).toBeNull();
  });

  it('payés en ligne depuis hier : les seuls paiements en ligne, et pas ceux d\'avant-hier', () => {
    const instant = new Date('2026-12-28T09:00:00Z');
    expect(payesEnLigne(p(), instant)).toEqual({ n: 1, le: '2026-12-28T07:00:00Z' });
    expect(payesEnLigne(p({ recus: [recu('konnect', 1n, '2026-12-27T08:59:00Z'), recu('konnect', -5n, '2026-12-28T08:00:00Z')] as unknown as Paiements['recus'] }), instant)).toBeNull();
  });

  it('la sauvegarde de la nuit : faite, relue et récente ; ratée ou trop vieille, elle ne se vante pas', () => {
    const nuit = (le: string, ok = true) => ({ nuits: [{ jour: le.slice(0, 10), sauvegarde: { le, ok, lignes: 5, migrations: 9 } }] });
    const instant = new Date('2026-12-28T09:00:00Z');
    expect(sauvegardeDeLaNuit(nuit('2026-12-28T01:30:00Z'), instant)).toBe('2026-12-28T01:30:00Z');
    expect([sauvegardeDeLaNuit(nuit('2026-12-28T01:30:00Z', false), instant), sauvegardeDeLaNuit(nuit('2026-12-26T01:30:00Z'), instant), sauvegardeDeLaNuit({ nuits: [] }, instant)]).toEqual([null, null, null]);
  });

  it('les arrivées de la semaine, les plus récentes d\'abord ; ce qui se dit en plus vient de la liste des clients', () => {
    const liste = [entreprise('a', { creeLe: '2026-12-22' }), entreprise('b', { creeLe: '2026-12-27' }), entreprise('c', { creeLe: '2026-12-10' })];
    const r = arriveesDeLaSemaine(liste, JOUR);
    expect(r.lignes.map((x) => x.entreprise.id)).toEqual(['b', 'a']);
    expect(r.lignes[0]?.sur).toBe(5);
    const parId = new Map([[E.id, entreprise(E.id, { enPlus: { attend: { reste: '47.410', devise: 'TND' } } as unknown as NonNullable<Entreprise['enPlus']> })]]);
    expect(enPlusDe(L.retard(3), parId, new Map())).toEqual({ pieces: 7, reste: { montant: '47.410', devise: 'TND' } });
    const prix = new Map([[E.id, { offre: 'essentiel', periodicite: 'mensuel', periodeHt: 31_200n }]]) as unknown as Parameters<typeof enPlusDe>[2];
    expect(enPlusDe(L.aFacturer(3), parId, prix)).toEqual({ ht: '31.200' });
    // Le prix d'une autre offre que celle de la ligne ne s'y écrit jamais.
    expect(enPlusDe(L.choisie, parId, prix)).toEqual({});
    expect(enPlusDe(L.silence, parId, prix)).toEqual({});
  });
});
