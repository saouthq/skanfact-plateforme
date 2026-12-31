// « Abonnements », dite en mots (1.390.519 ; web/console/src/echeancier.ts), pur : sous quel titre une échéance se range, ce qu'elle est, ce que SkanFact a déjà écrit au
// client et la prochaine fois, où en est sa facture, pourquoi il n'a pas d'échéance, et ce que le serveur fait seul. L'écran ne calcule rien : il lit ces mots.
// Mardi 29 décembre 2026.
import { describe, expect, it } from 'vitest';
import {
  ceQuIlA, ceQuOnLuiEcrit, envoiEnMots, lesPasSeuls, pourquoiSansEcheance, quandTombe, rangLong, resumeDe, saFacture, sousLeGroupe, titreDuGroupe, type Comptes, type Groupe, type LigneAbo, type Regles,
} from '../../web/console/src/echeancier.ts';
import type { Relance } from '../../web/console/src/encaisser.ts';
import type { Ligne } from '../../web/console/src/liste.ts';
import '../../web/console/src/textes.ts';

const AUJ = '2026-12-29';
const net = (s: string | null) => (s === null ? null : s.replace(/[\u00a0\u202f]/g, ' '));
const FAITS: Ligne['faits'] = { connu: true, essaiJusquAu: null, payeJusquAu: null, offre: null, periodicite: null, resilieLe: null, suspenduLe: null, offert: false, bacASable: false, tenuParCabinet: false };
const MOIS = { offre: 'essentiel', periodicite: 'mensuel' } as const, AN = { offre: 'complet', periodicite: 'annuel' } as const;
const essai = (jusquAu: string): Ligne['etat'] => ({ etat: 'essai', jusquAu, jours: 1 }), actif = (jusquAu: string, resilie = false): Ligne['etat'] => ({ etat: 'actif', ...MOIS, jusquAu, jours: 1, resilie });
const grace = (apresEssai = false, attend = false): Ligne['etat'] => ({ etat: 'en_retard', echeance: '2026-12-25', lectureSeuleLe: '2027-01-02', jours: 4, apresEssai, ...(attend ? { attend: true as const } : {}) });
const lecture = (raison: 'essai_termine' | 'non_renouvele' | 'resilie' | 'suspendu', depuis = '2026-12-26'): Ligne['etat'] => ({ etat: 'lecture_seule', depuis, raison });
type Attend = NonNullable<Ligne['enPlus']['attend']>;
const facture = (reste: string | null, o: object = MOIS) => ({ ...o, etat: reste ? 'emise' : 'a_emettre', reste, devise: 'TND', echeance: '2026-12-25' }) as Attend;
// Une ligne telle que le serveur la rend ; `client` : la même entreprise, dite par la liste des clients.
type Plus = Omit<Partial<LigneAbo>, 'client'> & { attend?: Attend; client?: Partial<Ligne> };
function ligne(etat: Ligne['etat'], o: Plus = {}): LigneAbo {
  const { attend, client, ...reste } = o, faits = reste.faits ?? FAITS;
  const date = etat.etat === 'en_retard' ? etat.lectureSeuleLe : etat.etat === 'lecture_seule' ? etat.depuis : etat.etat === 'hors' ? null : etat.jusquAu;
  return {
    entreprise: { id: 'e', nom: 'Café Le Patio' }, tenuePar: null, etat, faits, date, pieces: 9, montantHt: null, relances: [], remise: null, facture: null, prolongation: null, offert: null, suspension: null,
    choisie: null, groupe: 'semaine', sa: null, part: false, chez: null,
    client: { id: 'e', raisonSociale: 'Café Le Patio', tenuePar: null, faits, etat, echeance: etat.etat === 'lecture_seule' ? null : date, remise: null, vues: ['tout'], risque: null,
      enPlus: { piecesMois: 9, essaiJours: 30, prolonge: 0, prolongeUneFois: false, attend: attend ?? null }, ...client } as unknown as Ligne,
    ...reste,
  };
}
const relance = (rang: Relance['rang'], etat: Relance['etat'], prevueLe: string, partieLe: string | null = null): Relance => ({ rang, etat, prevueLe, partieLe });

describe('le titre d\'un groupe (1.390.519)', () => {
  const t = (cle: string, jour = AUJ) => net(titreDuGroupe(cle, jour));
  it('la semaine, la suivante, puis les mois : « plus tard en janvier » quand janvier est déjà entamé, l\'année quand elle change après', () => {
    expect([t('semaine'), t('suivante')]).toEqual(['Cette semaine', 'La semaine prochaine']);
    // La semaine prochaine finit le dimanche 10 janvier 2027 : le reste de janvier vient « plus tard ».
    expect([t('2027-01'), t('2027-02')]).toEqual(['Plus tard en janvier', 'En février 2027']);
    expect([t('2026-10', '2026-10-13'), t('2026-11', '2026-10-13'), t('2027-05', '2026-10-13')]).toEqual(['Plus tard en octobre', 'En novembre', 'En mai 2027']);
    // Le dimanche 18 octobre : la semaine prochaine finit le 25, octobre n'est pas fini.
    expect(t('2026-10', '2026-10-18')).toBe('Plus tard en octobre');
    expect([t('attend'), t('recente'), t('ancienne'), t('offert'), t('tenu_par_cabinet')]).toEqual(['Leur facture n\'est pas encore partie', 'Depuis moins d\'une semaine', 'Depuis plus longtemps', 'Offerts', 'Tenus par leur cabinet']);
  });
  it('ce qu\'un groupe pèse : les essais qui finissent, ce qui se renouvelle ; l\'onglet des essais ne redit pas les siens', () => {
    const g = (essais: number, n: number, montantHt = '0.000'): Groupe => ({ cle: 'semaine', n: essais + n, essais, renouveler: { n, montantHt } });
    expect(net(sousLeGroupe(g(2, 1, '39.000'), 'avenir'))).toBe('2 essais finissent, un renouvellement, 39,000 DT hors taxes');
    expect(net(sousLeGroupe(g(0, 3, '1234.500'), 'actif'))).toBe('3 renouvellements, 1 234,500 DT hors taxes');
    expect([sousLeGroupe(g(4, 0), 'essai'), net(sousLeGroupe(g(1, 0), 'avenir'))]).toEqual(['', 'Un essai finit']);
  });
});

describe('une échéance, en mots (1.390.519)', () => {
  it('son jour et son délai ; en grâce, celui de la lecture seule ; fermée, depuis quand ; sans facture partie, aucun jour', () => {
    const q = (l: LigneAbo) => { const x = quandTombe(l, AUJ); return [net(x.jour), net(x.sous), x.proche]; };
    expect(q(ligne(essai('2027-01-01')))).toEqual(['1er janv.', 'dans 3 j', true]);
    expect(q(ligne(actif('2027-01-28')))).toEqual(['28 janv.', 'dans 30 j', false]);
    // La colonne s'appelle « Lecture seule » : dessous, il ne reste que le délai.
    expect(q(ligne(grace()))).toEqual(['2 janv.', 'dans 4 j', false]);
    expect(q(ligne(grace(false, true)))).toEqual([null, 'après l\'envoi de sa facture', false]);
    expect(q(ligne(lecture('non_renouvele')))).toEqual(['26 déc.', 'il y a 3 j', false]);
    expect(q(ligne(lecture('non_renouvele', '2025-12-26')))[0]).toBe('26/12/2025');
  });
  it('ce qu\'il a : un essai dit ce qu\'il en a fait et ce qu\'il a choisi, un abonné son offre, un essai fini le jour où il a fini', () => {
    const a = (l: LigneAbo) => { const x = ceQuIlA(l); return [x.dit, x.plus, x.alerte].map(net); };
    expect(a(ligne(essai('2027-01-04')))).toEqual(['essai, 9 pièces', null, null]);
    expect(a(ligne(essai('2027-01-04'), { pieces: 0, client: { vues: ['tout', 'a_appeler'] } }))).toEqual(['essai, aucune pièce', null, 'n\'a encore rien fait']);
    expect(a(ligne(essai('2027-01-04'), { prolongation: { le: '2026-12-20T08:00:00Z', motif: 'x', jours: 7, qui: null }, choisie: MOIS }))).toEqual(['essai, 9 pièces', 'prolongé de 7 jours, a choisi Essentiel, au mois', null]);
    expect(a(ligne(actif('2027-01-08'), { faits: { ...FAITS, ...MOIS }, client: { risque: { signes: ['resiliation', 'silencieux'], usage: { trente: 1, avant: 9 } } } }))).toEqual(['Essentiel, au mois', null, 'pas ouverte depuis 10 j']);
    expect(a(ligne(grace(), { faits: { ...FAITS, ...MOIS } }))).toEqual(['Essentiel, au mois', 'échue le 25 déc.', null]);
    // « Aucune offre choisie » se lit dans la colonne d'à côté : ici, le jour où l'essai a fini.
    expect(a(ligne(grace(true)))).toEqual(['essai fini le 25 déc.', null, null]);
    expect(a(ligne(grace(true), { choisie: AN }))).toEqual(['essai fini le 25 déc.', 'a choisi Complet, à l\'année', null]);
    expect(a(ligne(grace(true), { attend: facture(null) }))).toEqual(['Essentiel, au mois', 'choisi pendant l\'essai', null]);
    expect(a(ligne(lecture('essai_termine'), { faits: { ...FAITS, essaiJusquAu: '2026-12-18' } }))).toEqual(['essai fini le 18 déc.', null, null]);
  });
  it('ce que SkanFact lui a écrit : la dernière fois, la prochaine, ou pourquoi rien ne part', () => {
    const e = (l: LigneAbo) => { const x = ceQuOnLuiEcrit(l, AUJ); return [x.ton, net(x.dit), net(x.sous), x.rang]; };
    const j15 = relance('j15', 'partie', '2026-12-20', '2026-12-20T08:00:00Z'), j7 = relance('j7', 'partie', '2026-12-28', '2026-12-28T08:00:00Z'), j1 = (etat: Relance['etat'], le = '2027-01-03') => relance('j1', etat, le);
    // La dernière partie, pas la première ; et la suite.
    expect(e(ligne(essai('2027-01-04'), { relances: [j15, j7, j1('prevue')] }))).toEqual(['bon', 'Relancé hier', 'encore une dimanche', 'j7']);
    expect(e(ligne(essai('2027-01-04'), { relances: [j15, relance('j7', 'a_partir', '2026-12-28'), j1('prevue')] }))[2]).toBe('encore une dans l\'heure');
    expect(e(ligne(essai('2027-01-04'), { relances: [j15, relance('j1', 'partie', '2026-12-29', '2026-12-29T06:30:00Z')] })).slice(1, 3)).toEqual(['Relancé 07:30', 'c\'était la dernière']);
    // Rien encore : le jour de la première. Une plus proche passe devant : elle est sautée.
    expect(e(ligne(actif('2027-01-28'), { relances: [relance('j15', 'prevue', '2027-01-13')] }))).toEqual(['calme', 'Rien encore', 'relance le 13 janv.', null]);
    expect(e(ligne(essai('2026-12-30'), { relances: [relance('j15', 'sautee', '2026-12-15'), j1('a_partir', AUJ)] })).slice(1, 3)).toEqual(['Rien encore', 'relance dans l\'heure']);
    // Il s'en va : plus rien ne part, qu'on lui ait écrit ou non.
    expect(e(ligne(actif('2027-01-08'), { part: true, relances: [j15] })).slice(0, 3)).toEqual(['bon', 'Relancé 20/12', 'il s\'en va, plus aucune']);
    expect(e(ligne(actif('2027-01-08'), { part: true }))).toEqual(['calme', 'Sans relance', 'il s\'en va, plus aucune', null]);
    // Ni une résiliation ni une suspension ne se relancent ; fermé sans que son message soit parti, il ne le sait peut-être pas.
    expect(e(ligne(actif('2027-01-08', true)))).toEqual(['calme', 'Sans relance', 'il a résilié', null]);
    expect(e(ligne(lecture('suspendu')))).toEqual(['calme', 'Sans relance', 'suspendu par SkanFact', null]);
    expect(e(ligne(lecture('non_renouvele'), { relances: [relance('lecture_seule', 'manquee', '2026-12-26')] }))).toEqual(['attend', 'Pas prévenu', 'son message n\'est pas parti', null]);
    expect(e(ligne(lecture('non_renouvele'), { relances: [relance('lecture_seule', 'partie', '2026-12-26', '2026-12-26T08:00:00Z')] }))).toEqual(['bon', 'Relancé 26/12', null, 'lecture_seule']);
  });
  it('sa prochaine facture : son montant et où elle en est ; sans montant, la raison, jamais un zéro', () => {
    const f = (l: LigneAbo) => { const x = saFacture(l, AUJ); return [net(x.ht), net(x.sous), x.ton]; };
    const abonne = { faits: { ...FAITS, ...MOIS }, montantHt: '39.000', facture: MOIS };
    expect(f(ligne(actif('2027-01-08'), abonne))).toEqual(['39,000', null, null]);
    expect((['a_preparer', 'preparee', 'emise'] as const).map((sa) => f(ligne(actif('2027-01-08'), { ...abonne, sa }))[1])).toEqual(['à préparer', 'à émettre', 'à régler']);
    expect(f(ligne(grace(), { ...abonne, attend: facture('47.410') }))).toEqual(['39,000', '47,410 DT à payer', 'attend']);
    expect(f(ligne(actif('2027-01-08'), { ...abonne, facture: AN, montantHt: '690.000' }))).toEqual(['690,000', 'en Complet, à l\'année', null]);
    expect(f(ligne(actif('2027-01-08'), { ...abonne, montantHt: '31.200', remise: { nature: 'cabinet', taux: 20 } }))).toEqual(['31,200', '−20 % la 1re année', 'remise']);
    expect(f(ligne(actif('2027-01-08'), { ...abonne, montantHt: null }))).toEqual([null, 'pas encore de prix', null]);
    expect(f(ligne(actif('2027-01-08', true), { faits: abonne.faits }))).toEqual([null, 'ne se renouvelle pas', null]);
    expect(f(ligne(actif('2027-01-08'), { ...abonne, part: true, sa: 'a_preparer' }))).toEqual([null, 's\'en va', null]);
    // Un essai qui court n'a pas encore choisi : c'est normal, et ça ne se dit que la dernière semaine.
    expect([f(ligne(essai('2027-01-06'))), f(ligne(essai('2027-01-05')))]).toEqual([[null, null, null], [null, 'aucune offre choisie', null]]);
    expect(f(ligne(grace(true)))).toEqual([null, 'aucune offre choisie', null]);
  });
  it('un essai qui vient de choisir n\'est jamais « sans offre », pour la direction comme pour le support', () => {
    const f = (l: LigneAbo) => { const x = saFacture(l, AUJ); return [net(x.ht), net(x.sous), x.ton]; };
    const choisi = { choisie: AN, facture: AN, montantHt: '690.000' };
    expect(f(ligne(essai('2027-01-20'), { ...choisi, sa: 'a_preparer' }))).toEqual(['690,000', 'à préparer', 'attend']);
    // Le support ne lit pas nos factures : le prix, sans plus. Ni « aucune offre », ni « passe en Complet » (il n'avait rien avant).
    expect(f(ligne(essai('2027-01-02'), choisi))).toEqual(['690,000', null, null]);
    expect(f(ligne(essai('2027-01-20'), { ...choisi, montantHt: null }))).toEqual([null, 'pas encore de prix', null]);
    // Préparée et pas émise : le support l'apprend comme dans la liste des clients.
    expect(f(ligne(grace(true), { attend: facture(null) }))).toEqual([null, 'à émettre', 'attend']);
  });
  it('sans échéance : pourquoi, qui l\'a décidé et quand', () => {
    const p = (raison: 'offert' | 'tenu_par_cabinet' | 'inconnu', o: Plus = {}) => { const x = pourquoiSansEcheance(ligne({ etat: 'hors', raison }, o)); return [x.dit, x.motif, x.par].map(net); };
    expect(p('offert', { offert: { le: '2026-12-02T08:00:00Z', motif: 'pilote', jours: null, qui: { nom: 'Nour', role: 'direction' } } })).toEqual(['Offert par SkanFact', 'pilote', 'par Nour, le 02/12/2026']);
    expect(p('offert', { offert: { le: '2026-12-02T08:00:00Z', motif: null, jours: null, qui: null } })).toEqual(['Offert par SkanFact', null, 'par l\'outil de l\'exploitation, le 02/12/2026']);
    expect(p('offert')).toEqual(['Offert par SkanFact', null, null]);
    expect(p('tenu_par_cabinet', { tenuePar: 'Fiduciaire du Golfe' })[0]).toBe('Tenue par Fiduciaire du Golfe');
    expect(p('inconnu')[0]).toBe('« Prolonger l\'essai », dans son menu, lui en ouvre une.');
  });
});

describe('ce que SkanFact fait tout seul, et le résumé (1.390.519)', () => {
  const REGLES: Regles = { relances: [1, 15, 7], grace: 7, avenir: 30 };
  const pas = (r: Regles) => lesPasSeuls(r).map((p) => [net(p.quand), net(p.quoi), p.rang]);
  it('chaque message, l\'échéance, puis la fermeture, aux jours que les Réglages donnent', () => {
    expect(pas(REGLES)).toEqual([
      ['15 jours avant', 'un premier message à qui gère l\'abonnement', 'j15'], ['7 jours avant', 'un rappel, si rien n\'a changé', 'j7'], ['La veille', 'un dernier rappel', 'j1'],
      ['L\'échéance', 'tout marche encore 7 jours', null], ['8 jours après', 'lecture seule, et un message pour le dire', 'lecture_seule']]);
    expect(pas({ relances: [10], grace: 0, avenir: 30 })).toEqual([['10 jours avant', 'un message à qui gère l\'abonnement', 'j10'], ['L\'échéance', 'rien ne s\'arrête avant le lendemain', null], ['Le lendemain', 'lecture seule, et un message pour le dire', 'lecture_seule']]);
    // Une grâce qui n'est pas réglée ne ferme personne : la fermeture ne se promet pas.
    expect(pas({ relances: [], grace: null, avenir: 30 })).toEqual([['L\'échéance', 'tout marche encore : aucun délai n\'est réglé, rien ne se ferme', null]]);
  });
  it('chaque onglet se résume en une phrase, avec les jours de la règle', () => {
    const c = (o: Partial<Comptes> = {}): Comptes => ({ avenir: { n: 3, essais: 2 }, essai: { n: 2, semaine: 1 }, actif: { n: 5, essentiel: 4, complet: 1, resilies: 0 }, en_retard: { n: 2, du: '2027-01-02', au: '2027-01-07', attend: 0 },
      lecture_seule: { n: 1, semaine: 1 }, hors: { n: 1 }, ...o });
    const r = (v: Parameters<typeof resumeDe>[0], o: Partial<Comptes> = {}, n = 1, regles = REGLES) => net(resumeDe(v, c(o), { n, montantHt: '39.000' }, regles));
    expect(r('avenir')).toBe('Dans les 30 prochains jours, 2 essais finissent et un abonnement se renouvelle, pour 39,000 DT hors taxes.');
    expect(r('avenir', { avenir: { n: 1, essais: 0 } }, 2)).toBe('Dans les 30 prochains jours, 2 abonnements se renouvellent, pour 39,000 DT hors taxes.');
    expect(r('avenir', { avenir: { n: 1, essais: 0 } }, 0)).toBe('Dans les 30 prochains jours, rien ne se renouvelle.');
    expect(r('essai')).toBe('Sans paiement, tout marche encore 7 jours après la fin de l\'essai, puis c\'est la lecture seule.');
    expect(r('essai', {}, 1, { ...REGLES, grace: 0 })).toBe('Sans paiement, la lecture seule commence le lendemain de la fin de l\'essai.');
    expect(r('actif')).toBe('Payés jusqu\'à leur échéance : 4 en Essentiel, 1 en Complet.');
    expect(r('actif', { actif: { n: 5, essentiel: 4, complet: 1, resilies: 1 } })).toMatch(/Un a résilié, il s'arrête à son échéance\.$/);
    expect(r('en_retard')).toBe('Leur échéance est passée et tout marche encore. Sans paiement, la lecture seule tombe entre le 2 janv. et le 7 janv.');
    expect(r('en_retard', { en_retard: { n: 1, du: '2027-01-02', au: '2027-01-02', attend: 0 } })).toMatch(/tombe le 2 janv\.$/);
    expect(r('en_retard', { en_retard: { n: 1, du: null, au: null, attend: 1 } })).toBe('Leur échéance est passée et tout marche encore.');
  });
  it('la fenêtre du message : parti, à venir, ou selon la règle ; un rang se nomme', () => {
    const m = (rang: Relance['rang'], partieLe: string | null, prevueLe: string | null) => net(envoiEnMots({ rang, partieLe, prevueLe }, AUJ));
    expect(m('j7', '2026-12-28T08:00:00Z', '2026-12-28')).toBe('Parti hier, 09:00, par e-mail, au propriétaire et aux administrateurs.');
    expect(m('j1', null, '2027-01-03')).toBe('Il partira dimanche, si rien ne change d\'ici là, au propriétaire et aux administrateurs.');
    expect(m('j1', null, AUJ)).toMatch(/^Il part au prochain passage, dans l'heure/);
    expect([m('j15', null, null), m('j1', null, null), m('lecture_seule', null, null)].map((x) => x?.split(', par')[0])).toEqual(['Il part 15 jours avant l\'échéance', 'Il part la veille de l\'échéance', 'Il part le jour où la lecture seule commence']);
    expect((['j15', 'j1', 'lecture_seule'] as const).map((x) => net(rangLong(x)))).toEqual(['la relance à 15 jours', 'la relance de la veille', 'la relance de la lecture seule']);
  });
});
