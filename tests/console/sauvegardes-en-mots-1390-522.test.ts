// « Sauvegardes », ce que la page dit avant de dessiner (web/console/src/sauvegardes.ts ; docs/console.md § 1.390.522) : l'état en une phrase, ce que chaque copie
// dit d'elle-même, ce qui tient ou non si un malheur arrive, les nuits où quelque chose a manqué, et la base qui grandit.
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import {
  etatDesCopies, lesCopies, lignesEnMots, nuitsManquees, promise, raisonDe, remiseEnMots,
  type EtatPromesse, type Nuit, type Promesse, type Remise, type Situation,
} from '../../web/console/src/sauvegardes.ts';
import { nuitsEnMots, type Veille } from '../../web/console/src/service.ts';

const net = (t: string) => t.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const AUJ = '2026-10-14';
// 10:00 à Tunis s'écrit 09:00 en temps universel.
const a = (heure: string, jour = AUJ) => new Date(`${jour}T${heure}:00+01:00`).toISOString();
const SEUILS = { sauvegardeH: 26, horsMachineMin: 15, horsMachineGraveMin: 60, exerciceJ: 35, remiseJ: 92 };
const BON: Situation = {
  sauvegarde: { etat: 'bon', le: a('03:30'), ok: true, vieille: false, lignes: 1_908_232, migrations: 340 },
  archivage: { etat: 'bon', enMarche: true, dernier: a('09:58'), releveLe: a('09:59'), perime: false },
  hors: { etat: 'bon', regle: true, retard: 0, attenteDepuis: null, releveLe: a('09:59'), perime: false },
  exercice: { etat: 'bon', exercice: { jour: '2026-10-01', le: a('05:00', '2026-10-01'), ok: true, secondes: 1262, lignes: 1_889_032, migrations: 338 }, vieux: false, prochain: '2026-11-01T04:00:00.000Z' },
};
const OK: Veille = { etat: 'ok', derniere: a('09:59'), problemes: [] };
const page = (x: Partial<Situation> = {}, verrou: 'inverifiable' | 'pas_encore' = 'inverifiable') => ({ aujourdhui: AUJ, situation: { ...BON, ...x }, seuils: SEUILS, copies: { liste: [{ id: 'intouchable' as const, etat: verrou }] } });
const dits = (x: Partial<Situation> = {}, verrou?: 'inverifiable' | 'pas_encore') => Object.fromEntries(lesCopies(page(x, verrou)).map((l) => [l.id, net(l.dit)]));
const etat = (x: Partial<Situation> = {}, veille: Veille = OK) => { const p = page(x), e = etatDesCopies({ ...p, veille }, lesCopies(p)); return [e.ton, net(e.dit), net(e.suite)]; };

describe('les copies, une par ligne', () => {
  it('chacune dit ce que la veille en a relevé ; ce que la console ne voit pas vient après, sans vert ni rouge', () => {
    expect(lesCopies(page()).map((l) => [l.id, l.etat, net(l.nom), net(l.dit)])).toEqual([
      ['sauvegarde', 'bon', 'La sauvegarde de la nuit', 'faite et relue aujourd\'hui, 03:30 ; 1 908 232 lignes comptées'],
      ['a-la-minute', 'bon', 'La sauvegarde continue', 'la dernière copie : aujourd\'hui, 09:58'],
      ['hors-machine', 'bon', 'La copie hors de la machine', 'à jour : tout ce qui est écrit est parti, chiffré'],
      ['restauration', 'bon', 'L\'exercice de restauration', 'le dernier, le 01/10/2026 : réussi en 22 min ; le prochain : le 01/11/2026'],
      ['verrou', 'ailleurs', 'Le verrou de la copie', 'il se règle chez le fournisseur : à vérifier là-bas, une fois par trimestre'],
      ['secours', 'ailleurs', 'Le site de secours', 'il n\'existe pas encore : un site perdu, c\'est quatre heures pour en monter un'],
    ]);
  });

  it('ce qui ne va pas passe devant, et dit son fait', () => {
    const l = lesCopies(page({ hors: { ...BON.hors, etat: 'grave', retard: 70 }, exercice: { ...BON.exercice, etat: 'attention', vieux: true } }));
    expect(l.map((x) => x.id)).toEqual(['hors-machine', 'restauration', 'sauvegarde', 'a-la-minute', 'verrou', 'secours']);
    expect(l.slice(0, 2).map((x) => net(x.dit))).toEqual(['rien n\'est parti depuis 1 h 10', 'le dernier réussi est du 01/10/2026, il y a plus de 35 jours ; le prochain : le 01/11/2026']);
    // Un petit retard, sous le seuil de la veille, n'est pas une panne : il se dit quand même.
    expect(dits({ hors: { ...BON.hors, retard: 3 } })['hors-machine']).toBe('à jour, à 3 min près');
    expect(dits({ hors: { ...BON.hors, etat: 'attention', regle: false, retard: null } }, 'pas_encore')).toMatchObject({
      'hors-machine': 'rien ne sort de la machine : la perdre, c\'est tout perdre', verrou: 'il viendra avec la copie hors de la machine' });
    expect(dits({ sauvegarde: { ...BON.sauvegarde, etat: 'grave', ok: false } }).sauvegarde).toBe('elle a échoué aujourd\'hui, 03:30');
    expect(dits({ sauvegarde: { ...BON.sauvegarde, etat: 'grave', le: a('03:30', '2026-10-13'), vieille: true } }).sauvegarde).toBe('pas refaite depuis hier, 03:30 : plus de 26 heures');
    expect(dits({ archivage: { ...BON.archivage, etat: 'grave', enMarche: false } })['a-la-minute']).toBe('arrêtée : on perdrait tout ce qui a changé depuis la dernière sauvegarde');
    expect(dits({ exercice: { ...BON.exercice, etat: 'grave', exercice: { ...(BON.exercice.exercice as NonNullable<Situation['exercice']['exercice']>), ok: false } } }).restauration).toBe('le dernier, le 01/10/2026 : raté ; le prochain : le 01/11/2026');
  });

  it('rien de relevé, ou un relevé trop vieux : c\'est dit, et jamais l\'état d\'alors comme celui de maintenant', () => {
    expect(dits({ sauvegarde: { etat: 'nonmesure' }, archivage: { etat: 'nonmesure', enMarche: null, dernier: null, releveLe: null, perime: false },
      hors: { etat: 'nonmesure', regle: null, retard: null, attenteDepuis: null, releveLe: a('09:12'), perime: true }, exercice: { etat: 'nonmesure', exercice: null, prochain: '2026-11-01T04:00:00.000Z' } })).toMatchObject({
      sauvegarde: 'aucune sauvegarde vue par la veille', 'a-la-minute': 'la base n\'a pas répondu à la veille',
      'hors-machine': 'dernier relevé de la veille aujourd\'hui, 09:12 : trop ancien pour dire l\'état de maintenant', restauration: 'aucun encore ; le premier : le 01/11/2026' });
    // Une sauvegarde faite dont on n'a compté aucune ligne n'est pas une bonne nouvelle : elle le dit.
    expect(dits({ sauvegarde: { ...BON.sauvegarde, lignes: 0 } }).sauvegarde).toBe('faite aujourd\'hui, 03:30, mais aucune ligne comptée');
    expect(dits({ sauvegarde: { ...BON.sauvegarde, lignes: null } }).sauvegarde).toBe('faite et relue aujourd\'hui, 03:30');
    expect(dits({ archivage: { ...BON.archivage, dernier: null } })['a-la-minute']).toBe('en marche, rien à copier encore');
  });
});

describe('l\'état en une phrase', () => {
  it('tout est copié, ou ce que la plus grave ferait perdre', () => {
    expect(etat()).toEqual(['bon', 'Tout est copié', 'Si la base tombait maintenant, on perdrait une minute au plus. La dernière sauvegarde entière : aujourd\'hui, 03:30.']);
    expect(etat({ hors: { ...BON.hors, etat: 'grave', retard: 70 } })).toEqual(['mal', 'Une chose à regarder', 'Si la machine était perdue maintenant, on perdrait les 1 h 10 qui attendent encore.']);
    expect(etat({ hors: { ...BON.hors, etat: 'attention', regle: false, retard: null } })).toEqual(['attend', 'Une chose à regarder', 'Si la machine était perdue, tout serait perdu avec elle.']);
    // La sauvegarde de la nuit a raté : ce qu'on risque dépend de la sauvegarde continue.
    const ratee = { ...BON.sauvegarde, etat: 'grave' as const, ok: false }, arretee = { ...BON.archivage, etat: 'grave' as const, enMarche: false };
    expect(etat({ sauvegarde: ratee })[2]).toBe('La sauvegarde continue, elle, tourne : on saurait encore revenir à la minute d\'avant.');
    expect(etat({ sauvegarde: ratee, archivage: arretee })).toEqual(['mal', '2 choses à regarder', 'Si la base tombait maintenant, il faudrait repartir d\'une nuit plus ancienne.']);
    expect(etat({ archivage: arretee })[2]).toBe('Si la base tombait maintenant, on perdrait tout ce qui a changé depuis la sauvegarde : aujourd\'hui, 03:30.');
    expect(etat({ exercice: { ...BON.exercice, etat: 'attention', vieux: true } })[2]).toBe('Aucun exercice réussi depuis plus de 35 jours : rien ne prouve qu\'on sait encore revenir.');
  });

  it('une copie qu\'on n\'a pas lue, une veille muette ou absente : jamais « tout est copié »', () => {
    expect(etat({ hors: { ...BON.hors, etat: 'nonmesure', regle: null, retard: null } })).toEqual(['calme', 'Une chose n\'est pas mesurée', 'La copie hors de la machine : la base n\'a pas répondu à la veille.']);
    expect(etat({}, { etat: 'silencieuse', derniere: a('08:00') }).slice(0, 2)).toEqual(['mal', 'La veille ne répond plus']);
    expect(etat({}, { etat: 'absente' }).slice(0, 2)).toEqual(['calme', 'Non mesuré']);
  });
});

describe('si un malheur arrive', () => {
  const p = (id: Promesse['id'], etatDe: EtatPromesse, x: Partial<Promesse> = {}): Promesse => ({ id, perte: 0, retour: 240, etat: etatDe, ...x });
  const raison = (x: Promesse) => net(raisonDe(x, { aujourdhui: AUJ, seuils: SEUILS }));
  it('une seule raison par promesse : ce qui la prouve quand elle est tenue, ce qui l\'empêche de l\'être sinon', () => {
    const tourne = { enMarche: true, dernier: a('09:58'), releveLe: null };
    expect(raison(p('programme', 'pas_encore', { mesure: { exemplaires: 1 } }))).toBe('Un seul exemplaire tourne : s\'il tombe, tout s\'arrête.');
    expect(raison(p('base', 'tenue', { mesure: tourne, preuve: { le: a('05:00', '2026-10-01'), ok: true, minutes: 22 } }))).toBe('Exercice du 01/10/2026 : base remise en 22 min.');
    expect(raison(p('base', 'a_prouver', { mesure: tourne, preuve: null }))).toBe('Aucun exercice de restauration encore : rien n\'a prouvé qu\'on revient en une heure.');
    expect(raison(p('base', 'pas_tenue', { mesure: { ...tourne, enMarche: false }, preuve: { le: a('05:00', '2026-10-01'), ok: true, minutes: 22 } }))).toMatch(/^La sauvegarde continue est arrêtée/);
    // Un exercice qui ne suffit pas dit pourquoi : trop vieux, trop lent, sans sa durée, ou raté.
    const base = (etatDe: EtatPromesse, preuve: NonNullable<Promesse['preuve']>) => raison(p('base', etatDe, { retour: 60, mesure: tourne, preuve: { le: a('05:00', '2026-08-01'), ok: true, minutes: 22, ...preuve } }));
    expect(base('a_prouver', { vieux: true })).toBe('Dernier exercice réussi le 01/08/2026 : plus de 35 jours, la preuve est à refaire.');
    expect(base('pas_tenue', { minutes: 82 })).toBe('Exercice du 01/08/2026 : base remise en 1 h 22, plus que l\'heure promise.');
    expect(base('a_prouver', { minutes: null })).toBe('Exercice du 01/08/2026 réussi, sans sa durée mesurée : rien ne dit combien de temps il a pris.');
    expect(base('a_prouver', { ok: false, vieux: true })).toBe('L\'exercice du 01/08/2026 a échoué.');
    // Un relevé périmé : la preuve d'avant ne dit rien de maintenant.
    expect(raison(p('base', 'a_prouver', { mesure: { ...tourne, releveLe: a('09:12') } }))).toBe('Dernier relevé de la veille aujourd\'hui, 09:12 : trop ancien pour dire l\'état de maintenant.');
    expect(raison(p('site', 'pas_tenue', { mesure: { regle: true, plusLong24h: 70 } }))).toBe('Au pire des dernières 24 heures, la copie avait 1 h 10 de retard.');
    expect(raison(p('site', 'a_prouver', { mesure: { regle: true, plusLong24h: 0 } }))).toBe('Aucun site de secours, aucun exercice de bascule : la promesse n\'est pas encore prouvable.');
    expect(raison(p('site', 'pas_tenue', { mesure: { regle: false } }))).toBe('Rien ne sort de la machine : la perdre, c\'est tout perdre.');
    expect(raison(p('rancongiciel', 'inverifiable', { mesure: { regle: true } }))).toMatch(/^Le verrou se règle chez le fournisseur/);
  });
  it('une entreprise revient en 4 h : la remise qui l\'a mesuré, ou pourquoi elle ne suffit pas', () => {
    const m = { le: a('15:00', '2026-10-12'), secondes: 2537, minute: '2026-10-12 14:03' };
    const e = (etatDe: EtatPromesse, preuve: Promesse['preuve']) => raison(p('entreprise', etatDe, { preuve: preuve ?? null }));
    expect(e('a_prouver', { n: 0 })).toBe('Aucune remise faite sur ce serveur.');
    expect(e('a_prouver', { n: 1, derniere: a('15:00', '2026-10-12'), mesuree: null })).toBe('Une remise faite, le 12/10/2026, 15:00, sans sa durée mesurée : rien ne dit combien de temps elle a pris.');
    expect(e('tenue', { n: 1, mesuree: m, minutes: 43 })).toBe('Remise du 12/10/2026 : l\'entreprise est revenue à sa minute en 43 min.');
    expect(e('a_prouver', { n: 1, mesuree: { ...m, minute: null }, minutes: 43 })).toMatch(/sans minute nommée/);
    // Faite à minuit et demie, elle est du jour qui commence à Tunis.
    expect(e('tenue', { n: 1, mesuree: { ...m, le: a('00:30', '2026-10-13') }, minutes: 43 })).toMatch(/^Remise du 13\/10\/2026 : /);
    expect(e('pas_tenue', { n: 1, mesuree: { ...m, secondes: 16_000 }, minutes: 267 })).toBe('Remise du 12/10/2026 : l\'entreprise est revenue en 4 h 27, plus que les 4 h promises.');
    expect(e('a_prouver', { n: 1, mesuree: m, minutes: 43, vieille: true })).toMatch(/plus de 92 jours, la preuve est à refaire\.$/);
  });
  it('ce qu\'on accepte de perdre se dit en mots', () => { expect([0, 1, 60, 240, 1440].map((n) => net(promise(n)))).toEqual(['rien', '1 min', '1 h', '4 h', '1 j']); });
});

describe('les nuits, la base et les remises', () => {
  const nuit = (jour: string, manque: Nuit['manque'] = []): Nuit => ({ jour, hors: 'arrivee', manque, sauvegarde: null, horsMachine: null, copieDeBase: null, restauration: null });
  it('une ligne par nuit où quelque chose a manqué ; les autres se comptent', () => {
    expect(nuitsManquees([nuit('2026-10-14'), nuit('2026-10-13', ['sauvegarde']), nuit('2026-10-01', ['copieDeBase', 'horsMachine'])]).map((n) => [net(n.nom), net(n.dit)])).toEqual([
      ['Nuit du 12 au 13/10', 'La sauvegarde a échoué'], ['Nuit du 30/09 au 01/10', 'La copie de base a échoué ; la copie n\'est pas arrivée hors de la machine']]);
    expect([[27, 28], [28, 28], [1, 1], [0, 2], [0, 0]].map(([tenues = 0, relevees = 0]) => net(nuitsEnMots({ tenues, relevees })))).toEqual(['27 nuits sur 28 sauvegardées sans problème',
      '28 nuits, toutes sauvegardées sans problème', 'Une nuit relevée, sauvegardée sans problème', 'Aucune nuit sur 2 sauvegardée sans problème', 'Aucune nuit relevée']);
  });
  it('la base grandit ; une nuit qui en compte moins que la veille se nomme', () => {
    const l = (...n: number[]) => n.map((lignes, k) => ({ jour: `2026-10-${String(k + 10).padStart(2, '0')}`, lignes }));
    const dit = (x: ReturnType<typeof lignesEnMots>) => (x ? [net(x.total), net(x.dit), x.baisse === null ? null : net(x.baisse)] : null);
    expect(dit(lignesEnMots(l(1000, 1200, 1500)))).toEqual(['1 500 lignes', '500 de plus en 3 nuits.', null]);
    expect(dit(lignesEnMots(l(1000, 1500, 1200, 1300)))).toEqual(['1 300 lignes', '300 de plus en 4 nuits.', 'La nuit du 11 au 12/10 en a compté 300 de moins que celle d\'avant : si rien n\'a été effacé exprès, c\'est à regarder.']);
    expect(dit(lignesEnMots(l(1500, 1200)))?.[1]).toBe('300 de moins en 2 nuits.');
    expect([lignesEnMots(l(1000)), lignesEnMots([])]).toEqual([null, null]);
  });
  it('une remise dit à quelle minute l\'entreprise est revenue, en combien de temps, et qui l\'avait préparée', () => {
    const r: Remise = { le: a('15:00', '2026-10-12'), entreprise: 'e1', nom: 'Garage Remis', motif: 'un import doublé', minute: '2026-10-12 14:03', numerosRetires: 2, secondes: 2537, preparee: { par: 'Amira', le: a('14:50', '2026-10-12') } };
    expect(net(remiseEnMots(r))).toBe('Revenue à la minute du 12/10/2026, 14:03. En 43 min. 2 numéros retirés. Préparée par Amira.');
    expect(net(remiseEnMots({ ...r, minute: null, secondes: null, numerosRetires: 0, preparee: null }))).toBe('Durée non mesurée : faite sans l\'essai qui la mesure.');
  });
});
