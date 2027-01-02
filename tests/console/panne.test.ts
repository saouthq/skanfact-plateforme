// La page « Incidents et alertes », ce qu'elle calcule avant de dessiner (web/console/src/panne.ts ; docs/console.md § 1.390.489) : quel sujet prend la page, la fiche qui
// va avec une alerte, le fil de ce qu'on a fait et appris, par où part le prochain rappel, où en est chaque brique, et ce qui s'est passé avant.
import { describe, expect, it } from 'vitest';
import { REGLES } from '../../exploitation/veille.ts';
import { FICHES } from '../../serveur/console/incidents.ts';
import { clesDuCatalogue } from '../../textes/index.ts';
import '../../web/console/src/textes.ts';
import {
  canauxDe, enBref, ficheDeLaRegle, filDeLAlerte, filDeLIncident, finies, FILTRES_PASSES, garde, joursDuFil, moment, parOu, passees, prochainTemps, sujetChoisi, sujets,
  type AlerteEnCours, type AlertePassee, type Evenement, type FaitsDuService, type Incident, type Passe, type Point,
} from '../../web/console/src/panne.ts';

const net = (t: string) => t.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const AUJOURDHUI = '2026-10-14';
// 10:00 à Tunis s'écrit 09:00 en temps universel.
const a = (heure: string, jour = AUJOURDHUI) => new Date(`${jour}T${heure}:00+01:00`).toISOString();
const incident = (x: Partial<Incident> = {}): Incident => ({
  id: 'i1', ref: 'INC-2026-004', titre: 'les factures ne partent plus', gravite: 'majeur', fiche: 'partenaire', ouvertLe: a('08:10'), ouvertPar: 'Amira', public: null, publicLe: null, fin: null,
  points: [], suites: [], demandes: { n: 0, ouvertes: 0 }, temps: [null, null, null, null], ...x,
});
const point = (heure: string, x: Partial<Point> = {}): Point => ({ le: a(heure), par: 'Walid', texte: 'un mot', public: false, gravite: null, fiche: null, temps: null, fait: null, ...x });
const alerte = (x: Partial<AlerteEnCours> = {}): AlerteEnCours => ({
  id: 'a1', cle: 'sauvegarde', regle: 'sauvegarde', brique: 'sauvegarde', titre: 'la sauvegarde manque', grave: false, debut: a('07:00'), etapes: [], prise: null, sourdine: null, prochainRappel: null, chronologie: [], ...x,
});
const message = (heure: string, x: Partial<Extract<Evenement, { sorte: 'message' }>> = {}): Evenement => ({ le: a(heure), sorte: 'message', quoi: 'nouveau', grave: false, courriel: true, sms: null, fois: 1, jusqua: a(heure), ...x });
const passe = (x: Partial<Passe> = {}): Passe => ({
  id: 'p1', ref: 'INC-2026-001', titre: 'un partenaire muet', gravite: 'mineur', ouvertLe: a('09:00', '2026-10-02'), minutes: 40, effet: 'e', cause: 'c', change: 'x', suites: { faites: 0, total: 0 }, points: [],
  fiche: 'partenaire', closPar: 'Amira', demandes: { n: 0, ouvertes: 0 }, ...x,
});
const alertePassee = (x: Partial<AlertePassee> = {}): AlertePassee => ({
  id: 'h1', cle: 'disque:/var', regle: 'disques', brique: 'disques', titre: 'le disque se remplit', grave: false, debut: a('09:00', '2026-10-05'), fin: a('10:00', '2026-10-05'), minutes: 60, reglee: 'seule', prise: null, ...x,
});

describe('le sujet qui prend la page', () => {
  const tous = sujets([incident({ id: 'i1' }), incident({ id: 'i2' })], [alerte({ id: 'a1' }), alerte({ id: 'a2' })]);
  it('les incidents d\'abord, puis les alertes ; celui que l\'adresse demande, sinon le premier', () => {
    expect(tous.map((s) => [s.sorte, s.id])).toEqual([['incident', 'i1'], ['incident', 'i2'], ['alerte', 'a1'], ['alerte', 'a2']]);
    expect([sujetChoisi(tous, null)?.id, sujetChoisi(tous, 'a2')?.id, sujetChoisi(tous, 'i2')?.id]).toEqual(['i1', 'a2', 'i2']);
    // Un sujet réglé entre-temps (son adresse gardée) : le premier, jamais une page vide.
    expect(sujetChoisi(tous, 'parti')?.id).toBe('i1');
    // Les adresses d'avant et les bandeaux des autres pages demandent « l'alerte » : la première, même quand un incident est ouvert.
    expect([sujetChoisi(tous, 'alerte')?.id, sujetChoisi(sujets([incident()], []), 'alerte')?.id, sujetChoisi([], 'alerte')]).toEqual(['a1', 'i1', null]);
  });
});

describe('les règles de la veille', () => {
  it('chaque règle dit ce qu\'elle regarde, quand elle parle, et ce qui est en jeu ; une règle pas encore branchée, ce qui lui manque', () => {
    const cles = new Set(clesDuCatalogue());
    const manquent = REGLES.flatMap((r) => ['nom', 'regarde', 'parle', r.branchee ? 'enjeu' : 'manque'].map((x) => `console.ecran.service.regle.${r.id}.${x}`)).filter((c) => !cles.has(c));
    expect(manquent).toEqual([]);
  });
  it('la fiche proposée d\'une alerte existe, et une règle sans fiche n\'en propose pas', () => {
    const proposees = REGLES.map((r) => [r.id, ficheDeLaRegle(r.id)] as const);
    expect(proposees.filter(([, f]) => f !== null && !(FICHES as readonly string[]).includes(f))).toEqual([]);
    expect(Object.fromEntries(proposees.filter(([, f]) => f !== null))).toEqual({
      service: 'service', relances: 'service', base: 'service', pannes: 'service', sauvegarde: 'sauvegarde', archivage: 'sauvegarde', 'copie-de-base': 'sauvegarde', 'hors-machine': 'sauvegarde', restauration: 'sauvegarde', chaine: 'empreinte',
      files: 'partenaire', connexions: 'acces',
    });
    expect([ficheDeLaRegle('disques'), ficheDeLaRegle(null), ficheDeLaRegle('inventee')]).toEqual([null, null, null]);
  });
});

describe('le prochain temps, un instant, par où part un rappel', () => {
  it('le prochain temps est le premier qui n\'est pas fait', () => {
    const fait = { par: 'Amira', le: a('09:00') };
    expect([prochainTemps([null, null, null, null]), prochainTemps([fait, null, fait, null]), prochainTemps([fait, fait, fait, null])]).toEqual([0, 1, 3]);
  });
  it('un instant se dit avec son jour quand ce n\'est pas aujourd\'hui, au jour de Tunis', () => {
    expect([moment(a('08:05'), AUJOURDHUI), moment(a('22:10', '2026-10-13'), AUJOURDHUI), moment(a('08:01', '2026-10-12'), AUJOURDHUI)]).toEqual(['08:05', 'hier 22:10', '12/10 08:01']);
    // Une heure et demie du matin, à Tunis : aujourd'hui, même si le jour universel est encore celui d'hier.
    expect(moment(a('00:30'), AUJOURDHUI)).toBe('00:30');
  });
  it('le rappel ne nomme que ce qui est réglé et prêt ; le SMS, pour une alerte grave seulement ; ce que la veille n\'a pas écrit ne s\'invente pas', () => {
    const pret = { pret: true }, non = { pret: false };
    expect([parOu(true, { courriel: pret, sms: pret }), parOu(false, { courriel: pret, sms: pret }), parOu(true, { courriel: pret, sms: null }), parOu(true, { courriel: non, sms: pret }), parOu(false, { courriel: null, sms: pret }),
      parOu(true, { courriel: non, sms: non }), parOu(true, null)]).toEqual(['deux', 'courriel', 'courriel', 'sms', 'aucun', 'aucun', 'inconnu']);
  });
  it('un moyen dit s\'il a remis ou refusé ; sans moyen, on le dit aussi', () => {
    expect(canauxDe(true, false)).toEqual([{ texte: 'e-mail remis', etat: 'ok' }, { texte: 'SMS refusé', etat: 'ko' }]);
    expect(canauxDe(null, null)).toEqual([{ texte: 'aucun moyen réglé', etat: 'non' }]);
  });
});

describe('le fil', () => {
  const dits = (l: ReturnType<typeof filDeLIncident>) => l.map((x) => net([x.qui, x.dit, x.mots, x.sous].filter(Boolean).join(' | ')));
  it('d\'un incident : son ouverture, chaque note avec ses mots, chaque temps coché ou rouvert, chaque fiche suivie, le plus récent en tête', () => {
    const i = incident({ points: [point('08:20', { texte: 'leur site ne répond pas' }), point('08:25', { fiche: 'partenaire', temps: 1, fait: true }), point('08:40', { fiche: 'partenaire', temps: 1, fait: false }),
      point('08:45', { texte: 'Les envois attendent.', public: true, gravite: 'critique' }), point('08:50', { fiche: 'service' })] });
    expect(dits(filDeLIncident(i, [], AUJOURDHUI))).toEqual(['Walid | suit la fiche « le service ne répond plus »', 'Walid | a écrit sur la page d\'état | Les envois attendent. | L\'incident passe critique.', 'Walid | a rouvert « Contenir »',
      'Walid | a fini « Contenir »', 'Walid | a noté | leur site ne répond pas', 'Amira | a ouvert l\'incident']);
  });
  it('publié dès l\'ouverture, l\'ouverture le dit ; publié plus tard, non', () => {
    expect(dits(filDeLIncident(incident({ public: 'x', publicLe: a('08:10') }), [], AUJOURDHUI))).toEqual(['Amira | a ouvert l\'incident, et l\'a dit sur la page d\'état']);
    expect(dits(filDeLIncident(incident({ public: 'x', publicLe: a('08:30') }), [], AUJOURDHUI))).toEqual(['Amira | a ouvert l\'incident']);
  });
  it('les alertes du même sujet s\'y mêlent, depuis deux heures avant l\'ouverture ; celles d\'un autre sujet, jamais', () => {
    const sauvegarde = alerte({ chronologie: [message('05:00'), message('07:30', { quoi: 'rappel' }), message('08:15', { quoi: 'aggravee', grave: true, sms: false })] });
    const disque = alerte({ id: 'a2', regle: 'disques', chronologie: [message('08:12')] });
    const i = incident({ fiche: 'sauvegarde', points: [point('08:12')] });
    expect(filDeLIncident(i, [sauvegarde, disque], AUJOURDHUI).map((x) => net(x.dit))).toEqual(['devenue grave : l\'alerte repart aussitôt', 'a noté', 'a ouvert l\'incident', 'un rappel part']);
    // Sans fiche, rien ne dit quelle alerte est du même sujet.
    expect(filDeLIncident({ ...i, fiche: null }, [sauvegarde, disque], AUJOURDHUI)).toHaveLength(2);
  });
  it('deux faits de la même minute gardent l\'ordre où ils se sont faits', () => {
    const i = incident({ points: [point('08:10', { texte: 'un' }), point('08:10', { texte: 'deux' })] });
    expect(filDeLIncident(i, [], AUJOURDHUI).map((x) => x.mots ?? 'ouverture')).toEqual(['deux', 'un', 'ouverture']);
  });
  it('d\'une alerte : ce qui vient en tête, puis sa chronologie ; un message que rien n\'a porté le dit', () => {
    const chronologie: Evenement[] = [{ le: a('07:00'), sorte: 'ouverte', grave: false, attente: 2 }, message('07:02', { courriel: false, fois: 3, jusqua: a('07:04') }), { le: a('07:20'), sorte: 'prise', par: 'Amira', motif: 'je regarde' }];
    const o = { aujourdhui: AUJOURDHUI, rappelH: 6, moyens: { courriel: { pret: true }, sms: null } };
    const f = filDeLAlerte(alerte({ grave: true, prochainRappel: a('13:02'), chronologie }), o);
    expect(f.map((x) => [x.futur ?? false, x.ton, net([x.qui, x.dit, x.mots, x.sous].filter(Boolean).join(' | '))])).toEqual([
      [true, 'calme', 'prochain rappel | Toutes les 6 heures tant qu\'elle dure, par e-mail.'],
      [false, 'bon', 'Amira | s\'en occupe | je regarde'],
      [false, 'calme', 'l\'alerte part | Rien n\'est parti : la veille a réessayé chaque minute, 3 fois, jusqu\'à 07:04.'],
      [false, 'attend', 'la veille voit le problème | Elle attend 2 minutes de suite avant de prévenir : un redémarrage ne fait pas crier.']]);
    // En sourdine, le prochain rappel n'est pas celui qu'on attend : c'est la fin de la sourdine.
    const muette = filDeLAlerte(alerte({ prochainRappel: a('13:02'), sourdine: { id: 's', fin: a('11:00'), par: 'Amira', motif: 'm' }, chronologie: [{ le: a('09:00'), sorte: 'sourdine', par: 'Amira', motif: 'm', fin: a('11:00', '2026-10-15') }] }), o);
    expect(muette.map((x) => net(x.dit))).toEqual(['fin de la sourdine', 'a mis la règle en sourdine jusqu\'au 15 oct. à 11:00']);
  });
  it('les jours du fil : aucun titre quand tout s\'est passé aujourd\'hui ; sinon chacun le sien, une seule fois', () => {
    const ligne = (jour: string, heure: string) => ({ cle: `${jour}${heure}`, le: a(heure, jour), icone: 'note' as const, ton: 'calme' as const, qui: null, dit: 'x' });
    expect(joursDuFil([ligne(AUJOURDHUI, '09:00'), ligne(AUJOURDHUI, '08:00')], AUJOURDHUI).map((j) => [j.nom, j.lignes.length])).toEqual([[null, 2]]);
    expect(joursDuFil([ligne('2026-10-15', '01:00'), ligne(AUJOURDHUI, '09:00'), ligne('2026-10-13', '09:00'), ligne('2026-10-13', '08:00'), ligne('2026-10-02', '08:00')], AUJOURDHUI).map((j) => [net(j.nom ?? ''), j.lignes.length, j.donnee]))
      .toEqual([['Demain', 1, false], ['Aujourd\'hui', 1, false], ['Hier', 2, false], ['Le 2 octobre', 1, true]]);
    // Tout s'est passé hier : le jour se dit.
    expect(joursDuFil([ligne('2026-10-13', '09:00')], AUJOURDHUI).map((j) => j.nom)).toEqual(['Hier']);
  });
});

describe('chaque brique en deux mots', () => {
  const rien: FaitsDuService = { dernier: null, nuit: null, exercice: null, machine: null, jour: null };
  const plein: FaitsDuService = {
    dernier: { version: 'abc', certificat: '2026-11-30', archiveLe: a('09:58'), regles: { pannes: { etat: 'calme', part: 0.004 }, temps: { etat: 'calme', p95: 82 } } },
    nuit: { sauvegarde: { le: a('03:40'), ok: true }, horsMachine: { le: a('03:41', '2026-10-13'), ok: true } }, exercice: { jour: '2026-10-12', restauration: { ok: true } },
    machine: { disques: [{ point: '/', pourcent: 31 }, { point: '/var', pourcent: 62 }] }, jour: { mesurees: 600, bas: 0 },
  };
  const dit = (f: FaitsDuService) => (['programme', 'requetes', 'sauvegarde', 'a-la-minute', 'hors-machine', 'restauration', 'disques', 'certificat', 'mises-a-jour', 'chaines'] as const).map((b) => { const t = enBref(b, f, AUJOURDHUI); return t === null ? null : net(t); });
  it('ce que la veille a relevé ; sans relevé, rien : jamais un « bon » sans mesure', () => {
    expect(dit(plein)).toEqual(['répond', '95 % sous 82 ms', '03:40', '09:58', 'hier', 'le 12 octobre', 'pleins à 62 %', 'encore 47 jours', null, null]);
    expect(dit(rien)).toEqual([null, null, null, null, null, null, null, null, null, null]);
    // Une sauvegarde faite, et rien de parti hors de la machine : la copie n'est pas réglée.
    expect(dit({ ...plein, nuit: plein.nuit && { ...plein.nuit, horsMachine: null } })[4]).toBe('pas réglée');
  });
  it('trop peu de requêtes pour juger se dit ; le temps d\'abord, les pannes à défaut', () => {
    const regles = (pannes: string, temps: string) => dit({ ...plein, dernier: { version: null, certificat: null, archiveLe: null, regles: { pannes: { etat: pannes, part: 0.004 }, temps: { etat: temps, p95: 82 } } } })[1];
    expect([regles('calme', 'trop_peu'), regles('trop_peu', 'trop_peu')]).toEqual(['0,4 % de pannes', 'trop peu pour juger']);
  });
});

describe('ce qui s\'est passé', () => {
  const histoire = [alertePassee({ id: 'en-cours', debut: a('08:00'), fin: null, reglee: 'en_cours' }), alertePassee({ id: 'h2', grave: true, debut: a('09:00', '2026-10-01'), reglee: 'prise' }), alertePassee()];
  it('les incidents clos et les alertes finies, la plus récente en tête ; ce qui dure encore n\'est pas passé', () => {
    expect(finies(histoire).map((h) => h.id)).toEqual(['h2', 'h1']);
    expect(passees([passe()], histoire, null).map((l) => l.cle)).toEqual(['h1', 'p1', 'h2']);
  });
  it('une règle choisie ne garde que ses alertes, et aucun incident', () => {
    expect(passees([passe()], [...histoire, alertePassee({ id: 'h3', regle: 'chaine' })], 'chaine').map((l) => l.cle)).toEqual(['h3']);
  });
  it('chaque filtre compte ce qu\'il garde : un incident majeur est grave, une alerte prise en charge n\'est pas « réglée seule »', () => {
    const l = passees([passe(), passe({ id: 'p2', gravite: 'majeur' })], histoire, null);
    expect(Object.fromEntries(FILTRES_PASSES.map((f) => [f, l.filter((x) => garde(f, x)).map((x) => x.cle).sort()]))).toEqual({ tout: ['h1', 'h2', 'p1', 'p2'], incidents: ['p1', 'p2'], alertes: ['h1', 'h2'], graves: ['h2', 'p2'], seules: ['h1'] });
  });
});
