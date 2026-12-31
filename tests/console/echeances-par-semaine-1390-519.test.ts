// « Abonnements » se lit comme un calendrier (1.390.519 ; serveur/console/echeances.ts, encaisser.ts ; serveur/abonnement/message.ts ; docs/console.md), pur :
//   - la semaine finit le dimanche : cette semaine, la semaine prochaine, puis les mois ; chaque titre compte ses lignes, et ce qui s'y renouvelle ;
//   - une grâce dont la facture n'est pas partie recule chaque matin : elle se lit après les autres et ne promet aucun jour ;
//   - qui a dit qu'il s'en allait garde ce qu'on lui a écrit ; rien d'autre ne partira, et son renouvellement ne se compte pas ;
//   - une offre choisie se dit, avec le prix de sa première facture, dès que le client l'a choisie ;
//   - le message d'une relance, tel que le client l'a reçu : compté depuis le jour où il est parti.
// Le mardi 13 octobre 2026 ; les jours sont comptés à la main.
import { describe, expect, it } from 'vitest';
import { REGLES_DE_DEPART } from '../regles-de-depart.ts';
import { auPrix } from './au-prix.ts';
import { messageDeRelance } from '../../serveur/abonnement/message.ts';
import type { LigneRangee } from '../../serveur/console/accueil.ts';
import { lireEntreprises } from '../../serveur/console/decider.ts';
import { aRenouveler, cartes, duMessage, duMessageType, groupeDe, groupes, lignesEcheances, lireExtras, lirePrix, vue, type LigneEcheance, type Vue } from '../../serveur/console/echeances.ts';
import { agenda, facturesQuiViennent } from '../../serveur/console/encaisser.ts';

const MARDI = '2026-10-13';
const id = (k: number) => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
let n = 0;
const entreprise = (nom: string, faits: Record<string, unknown>) => ({
  id: id(++n), raisonSociale: nom, matricule: null, active: true, creeLe: '2026-08-01', organisation: { id: 'o', type: 'independant', nom }, tenuePar: null, proprietaire: null, membres: 1,
  derniereActivite: null, pieces: 3,
  faits: { connu: true, essaiJusquAu: '2026-09-01', payeJusquAu: null, offre: null, periodicite: null, resilieLe: null, suspenduLe: null, offert: false, bacASable: false, tenuParCabinet: false, ...faits },
});
const PRIX = lirePrix([{ offre: 'essentiel', periodicite: 'annuel', montantHt: '390000' }, { offre: 'essentiel', periodicite: 'mensuel', montantHt: '39000' }, { offre: 'complet', periodicite: 'mensuel', montantHt: '69000' }]);
const MOIS = { offre: 'essentiel', periodicite: 'mensuel' };
const paye = (nom: string, jusquAu: string, plus = {}) => entreprise(nom, { payeJusquAu: jusquAu, ...MOIS, ...plus });
const rangees = (brutes: ReturnType<typeof entreprise>[], jour = MARDI, extras: unknown = null, partants: string[] = []) => {
  const liste = lireEntreprises(brutes, jour, REGLES_DE_DEPART);
  return lignesEcheances(liste, lireExtras(extras), auPrix(liste, jour, PRIX), jour, new Set(partants));
};
const de = (l: readonly LigneEcheance[], e: { id: string }) => l.find((x) => x.entreprise.id === e.id) as LigneEcheance;
const parGroupe = (l: readonly LigneEcheance[], v: Vue, jour = MARDI) => { const r = new Map<string, string[]>(); for (const x of vue(l, v, jour)) { const g = groupeDe(x, v, jour); r.set(g, [...r.get(g) ?? [], x.entreprise.nom]); } return Object.fromEntries(r); };

describe('la liste des échéances, semaine par semaine (1.390.519)', () => {
  it('cette semaine jusqu\'au dimanche compris, la semaine prochaine jusqu\'au dimanche suivant, puis les mois', () => {
    const essais = ['2026-10-13', '2026-10-18', '2026-10-19', '2026-10-25', '2026-10-26', '2026-11-10'].map((d) => entreprise(d, { essaiJusquAu: d }));
    expect(parGroupe(rangees(essais), 'avenir')).toEqual({ semaine: ['2026-10-13', '2026-10-18'], suivante: ['2026-10-19', '2026-10-25'], '2026-10': ['2026-10-26'], '2026-11': ['2026-11-10'] });
    // Un dimanche, la semaine finit le soir même ; le lundi, une autre commence.
    const auJour = (jour: string) => parGroupe(rangees(essais.slice(1), jour), 'avenir', jour);
    expect(auJour('2026-10-18')).toEqual({ semaine: ['2026-10-18'], suivante: ['2026-10-19', '2026-10-25'], '2026-10': ['2026-10-26'], '2026-11': ['2026-11-10'] });
    expect(auJour('2026-10-19')).toMatchObject({ semaine: ['2026-10-19', '2026-10-25'], suivante: ['2026-10-26'] });
  });

  it('chaque titre compte ses lignes et ce qui s\'y renouvelle, et leur somme refait la liste', () => {
    const l = vue(rangees([entreprise('Essai', { essaiJusquAu: '2026-10-15' }), paye('Un', '2026-10-16'), paye('Deux', '2026-10-17', { offre: 'complet' }), paye('Résilié', '2026-10-18', { resilieLe: '2026-10-01' }),
      paye('Trois', '2026-10-21'), entreprise('Essai loin', { essaiJusquAu: '2026-11-02' })]), 'avenir', MARDI);
    const g = groupes(l, 'avenir', MARDI);
    expect(g).toEqual([
      { cle: 'semaine', n: 4, essais: 1, renouveler: { n: 2, montantHt: '108.000' } }, { cle: 'suivante', n: 1, essais: 0, renouveler: { n: 1, montantHt: '39.000' } },
      { cle: '2026-11', n: 1, essais: 1, renouveler: { n: 0, montantHt: '0.000' } }]);
    expect(g.reduce((s, x) => s + x.n, 0)).toBe(l.length);
    expect(aRenouveler(l)).toEqual({ n: 3, montantHt: '147.000' });
  });

  it('une grâce dont la facture n\'est pas partie vient après les autres, sans promettre de jour', () => {
    // La sienne tomberait le 21, et reculera demain : elle passerait devant celle qui a un délai jusqu'au 30, un vrai jour.
    const attend = entreprise('Attend', { essaiJusquAu: '2026-10-05', attente: { choixLe: '2026-10-04', factureLe: null } }), h = paye('H', '2026-10-08'), g = entreprise('G', { essaiJusquAu: '2026-10-10' });
    const delai = paye('Délai', '2026-10-08', { delai: { echeance: '2026-10-08', jusquAu: '2026-10-30' } });
    const l = rangees([attend, g, delai, h]), retard = vue(l, 'en_retard', MARDI);
    expect(de(l, attend).etat).toMatchObject({ etat: 'en_retard', attend: true });
    expect(retard.map((x) => x.entreprise.nom)).toEqual(['H', 'G', 'Délai', 'Attend']);
    expect(parGroupe(l, 'en_retard')).toEqual({ semaine: ['H', 'G'], '2026-10': ['Délai'], attend: ['Attend'] });
    expect(cartes(l, MARDI).en_retard).toEqual({ n: 4, du: '2026-10-16', au: '2026-10-31', attend: 1 });
    // Elle seule : aucun jour à dire.
    expect(cartes(rangees([attend]), MARDI).en_retard).toEqual({ n: 1, du: null, au: null, attend: 1 });
  });

  it('la lecture seule se partage entre celles de la semaine et les autres ; sans échéance, par leur raison', () => {
    const l = rangees([paye('Hier', '2026-10-04'), paye('Six jours', '2026-09-29'), paye('Sept jours', '2026-09-28'), entreprise('Offerte', { offert: true }), entreprise('Tenue', { tenuParCabinet: true })]);
    // La fermeture tombe huit jours après l'échéance (sept de grâce) : le 12/10, le 07/10, le 06/10.
    expect(vue(l, 'lecture_seule', MARDI).map((x) => x.date)).toEqual(['2026-10-12', '2026-10-07', '2026-10-06']);
    expect(parGroupe(l, 'lecture_seule')).toEqual({ recente: ['Hier', 'Six jours'], ancienne: ['Sept jours'] });
    expect(parGroupe(l, 'hors')).toEqual({ offert: ['Offerte'], tenu_par_cabinet: ['Tenue'] });
  });
});

describe('qui s\'en va, qui vient de choisir (1.390.519)', () => {
  it('un client qui s\'en va garde ce qu\'on lui a écrit ; rien d\'autre ne partira, et son renouvellement ne se compte pas', () => {
    const p = paye('Part', '2026-10-20'), r = paye('Reste', '2026-10-20');
    const parties = { relances: [p, r].map((e) => ({ entreprise: e.id, echeance: '2026-10-20', rangs: { j15: '2026-10-05T07:00:00Z' } })) };
    const l = rangees([p, r], MARDI, parties, [p.id]);
    expect([p, r].map((e) => [de(l, e).part, de(l, e).relances.map((x) => `${x.rang} ${x.etat}`)])).toEqual([[true, ['j15 partie']], [false, ['j15 partie', 'j7 a_partir', 'j1 prevue']]]);
    expect(aRenouveler(l)).toEqual({ n: 1, montantHt: '39.000' });
  });

  it('l\'offre qu\'il vient de choisir se lit sur sa ligne ; une réponse illisible de la base n\'en invente pas', () => {
    const c = entreprise('A choisi', { essaiJusquAu: '2026-10-16' }), s = entreprise('Sans choix', { essaiJusquAu: '2026-10-16' });
    const l = rangees([c, s], MARDI, { choisies: [{ entreprise: c.id, offre: 'complet', periodicite: 'annuel' }, { entreprise: s.id, offre: 'gratuit', periodicite: 'annuel' }, { entreprise: s.id, offre: 'complet', periodicite: 'décennal' }, { offre: 'complet' }] });
    expect([c, s].map((e) => de(l, e).choisie)).toEqual([{ offre: 'complet', periodicite: 'annuel' }, null]);
  });

  it('la facture de la période qui suit : à préparer, préparée ou émise ; préparée, elle donne le montant qu\'un essai n\'a pas', () => {
    const essai = entreprise('Essai', { essaiJusquAu: '2026-10-16' }), un = paye('Un', '2026-10-16'), deux = paye('Deux', '2026-10-17'), grace = paye('Grâce', '2026-10-08'), rien = paye('Rien', '2026-10-18');
    const l = rangees([essai, un, deux, grace, rien]), f = (e: { id: string; raisonSociale: string }, debut: string, montantHt: string | null = null) => ({ entreprise: { id: e.id, nom: e.raisonSociale }, debut, montantHt });
    const p = { aEmettre: [f(essai, '2026-10-17', '390.000'), f(un, '2026-10-17', '31.000')], ouvertes: [f(grace, '2026-10-09'),
      // Une facture de la période qui court (un module ajouté) n'est pas celle de la suivante.
      f(rien, '2026-10-18')] } as unknown as Parameters<typeof facturesQuiViennent>[0];
    const avec = l.map(facturesQuiViennent(p, [{ sorte: 'a_facturer', entreprise: { id: deux.id, nom: 'Deux' } }] as unknown as LigneRangee[]));
    expect(avec.map((x) => [x.entreprise.nom, x.sa, x.montantHt])).toEqual([
      // Un abonné garde le montant de son renouvellement : celui que la liste des clients dit aussi.
      ['Essai', 'preparee', '390.000'], ['Un', 'preparee', '39.000'], ['Deux', 'a_preparer', '39.000'], ['Grâce', 'emise', '39.000'], ['Rien', null, '39.000']]);
    // « À encaisser » lit les mêmes lignes.
    expect(agenda(l, p, [], MARDI).find((x) => x.entreprise.id === essai.id)).toMatchObject({ sa: 'preparee', montantHt: '390.000' });
  });
});

describe('le message d\'une relance, tel que le client l\'a reçu (1.390.519)', () => {
  const LE = (i: string) => i.slice(0, 10);
  const lu = (m: ReturnType<typeof duMessage>) => (m ? messageDeRelance(m, 'https://app.exemple.tn') : null);

  it('parti pour son échéance, il se compte depuis le jour de l\'envoi ; à venir, depuis le jour prévu', () => {
    const d = paye('Abonné', '2026-10-20'), e = entreprise('Essai', { essaiJusquAu: '2026-10-15' }), fini = paye('Fini', '2026-10-01');
    const l = rangees([d, e, fini], MARDI, { relances: [
      // Celle des quinze jours, partie cinq jours plus tard : il en restait dix.
      { entreprise: d.id, echeance: '2026-10-20', rangs: { j15: '2026-10-10T07:00:00Z', j7: '2026-10-13T07:00:00Z' } }, { entreprise: fini.id, echeance: '2026-10-01', rangs: { lecture_seule: '2026-10-09T07:00:00Z' } }] });
    expect(duMessage(de(l, d), 'j15', LE)).toEqual({ nature: 'abonnement', date: '2026-10-20', jours: 10, grace: 7 });
    expect(duMessage(de(l, d), 'j7', LE)).toEqual({ nature: 'abonnement', date: '2026-10-20', jours: 7, grace: 7 });
    expect(duMessage(de(l, e), 'j1', LE)).toEqual({ nature: 'essai', date: '2026-10-15', jours: 1, grace: 7 });
    expect(duMessage(de(l, fini), 'lecture_seule', LE)).toEqual({ nature: 'lecture_seule', date: '2026-10-09', jours: 0, grace: 7 });
    // Un rang qui ne le concerne pas n'a pas de message : rien ne s'invente.
    expect([duMessage(de(l, d), 'lecture_seule', LE), duMessage(de(l, d), 'j3', LE)]).toEqual([null, null]);
  });

  it('mot pour mot : ce qui finit, quand, et ce qui marche encore après ; ni nom ni montant', () => {
    const m = lu({ nature: 'abonnement', date: '2026-10-20', jours: 10, grace: 7 });
    expect(m?.objet).toBe('Ton abonnement à SkanFact se termine dans 10 jours');
    expect(m?.texte).toMatch(/L'abonnement à SkanFact d'une de tes entreprises se termine le 20\/10\/2026\./);
    expect(m?.texte).toMatch(/Après cette date, tout marche encore 7 jours\. Ensuite, l'entreprise passe en lecture seule/);
    expect(lu({ nature: 'essai', date: '2026-10-14', jours: 1, grace: 7 })?.objet).toBe('Ton essai de SkanFact se termine demain');
    expect(lu({ nature: 'essai', date: '2026-10-13', jours: 0, grace: 1 })?.texte).toMatch(/tout marche encore un jour/);
    expect(lu({ nature: 'essai', date: '2026-10-13', jours: 0, grace: 0 })?.texte).not.toMatch(/tout marche encore/);
    expect(lu({ nature: 'lecture_seule', date: '2026-10-09', jours: 0, grace: 7 })?.objet).toMatch(/lecture seule/);
  });

  it('celui de la règle, sans client : l\'échéance qui le ferait partir aujourd\'hui', () => {
    expect(duMessageType('j15', 'abonnement', 7, MARDI)).toEqual({ nature: 'abonnement', date: '2026-10-28', jours: 15, grace: 7 });
    expect(duMessageType('j1', 'essai', 0, MARDI)).toEqual({ nature: 'essai', date: '2026-10-14', jours: 1, grace: 0 });
    expect(duMessageType('lecture_seule', 'essai', 7, MARDI)).toEqual({ nature: 'lecture_seule', date: MARDI, jours: 0, grace: 7 });
  });
});
