// « Toutes les versions » en mots (docs/console.md § 1.390.526 ; web/console/src/mises-en-ligne.ts), pur : ce qui demande quelqu'un, chaque mise en ligne et ce
// qu'elle a changé, la prochaine, les consignes, l'entretien et le serveur. La page, à la souris : tests/web/console-versions-1390-526.test.ts.
import { describe, expect, it } from 'vitest';
import { SUIVEUR_SILENCIEUX_MIN } from '../../exploitation/veille.ts';
import '../../web/console/src/textes.ts';
import {
  changementsDepuis, etatDesVersions, lEntretien, lesConsignes, leServeur, lesEtapes, lesMisesEnLigne, lesQuelles, lesRegards, peutRevenir, rienNAttend, SILENCE_MIN, uneTache,
  type Consigne, type Effet, type Ligne, type Prochaine, type Tache, type Versions,
} from '../../web/console/src/mises-en-ligne.ts';

const net = (t: string) => t.replace(/[\s\u202f\u00a0\u2009]+/g, ' ').trim();
const MAINTENANT = '2026-10-14T10:20:00.000Z', AUJ = '2026-10-14';
const ilYA = (heures: number) => new Date(Date.parse(MAINTENANT) - heures * 3_600_000).toISOString();
const [A, B, C, D, E] = ['a', 'b', 'c', 'd', 'e'].map((x) => x.repeat(40)) as [string, string, string, string, string];
const ligne = (version: string, heures: number, plus: Partial<Ligne> = {}): Ligne => ({
  version, le: ilYA(heures), dureeS: 32, ok: true, etape: null, retour: false, migrations: [], sansReponse: 0, statut: 'remplacee', remplaceePar: null, source: 'suiveur', ...plus,
});
const effet = (version: string, heures: number, plus: Partial<Effet> = {}): Effet => ({
  version, debut: ilYA(heures), fin: MAINTENANT, jours: 1, requetes: 4000, pannes: 4, part: 0.001, p95: 300, incidents: [], demandes: 0, clients: 0, pire: [], ...plus,
});
const consigne = (plus: Partial<Consigne>): Consigne => ({
  id: 'k', sorte: 'gel', version: null, quitte: null, jusquAu: null, motif: 'les déclarations du mois', par: 'Amira Essai', le: ilYA(3), enVigueur: false, faiteLe: null, faiteOk: null, faiteRaison: null,
  leveeLe: null, leveePar: null, leveeMotif: null, ...plus,
});
const tache = (numero: string, etat: Tache['etat'], plus: Partial<Tache> = {}): Tache => ({ numero, nom: `${numero}-x.sh`, titre: 'les outils du serveur', etat, reprisePar: null, le: etat === 'pas_encore' ? null : '2026-10-05T09:00:00.000Z', sortie: null, ...plus });
// Un jour calme : C en ligne depuis sept heures, B et A avant elle, rien n'attend.
const calme: Versions = {
  maintenant: MAINTENANT, aujourdhui: AUJ, role: 'direction', titres: { [A]: 'Les incidents', [B]: 'Les travaux', [C]: 'La sécurité', [D]: 'La remise des avoirs' }, numeros: { [A]: '1.0.0', [B]: '1.0.1', [C]: '1.1.0', [D]: '1.2.0' },
  suiveur: { version: C, installeeLe: ilYA(7), regardeLe: ilYA(1 / 60), derniere: C, verification: 'toutes', echec: null, consignesLues: ilYA(1 / 60), consignesIllisibles: null, plan: 'suivre' }, dansLeDepot: [C, B, A],
  historique: [ligne(C, 7, { statut: 'en_service' }), ligne(B, 30), ligne(A, 90)], avant: { version: B, le: ilYA(30), possible: true }, prochaine: null, consignes: [],
  migrations: [{ numero: 337, nom: 'monnaies', le: ilYA(7) }], effets: [effet(C, 7), effet(B, 30), effet(A, 90)], taches: [tache('0001', 'passee'), tache('0002', 'passee')], courbe: { pas: 1, points: [] },
  machine: { systeme: 'Ubuntu 24.04.5 LTS', node: 'v22.23.5', postgres: '16.15', correctifs: ilYA(20), redemarrage: null },
};
const avec = (plus: Partial<Versions>): Versions => ({ ...calme, ...plus });
const suiveur = (plus: Partial<NonNullable<Versions['suiveur']>>): Versions['suiveur'] => ({ ...(calme.suiveur as NonNullable<Versions['suiveur']>), ...plus });
const pire = (e: Partial<Effet>) => avec({ effets: [effet(C, 7, e), effet(B, 30), effet(A, 90)] });
const regards = (d: Versions) => lesRegards(d).map((x) => [x.sorte, x.ton, net(x.nom), net(x.dit)]);

describe('à regarder : ce qui attend quelqu\'un, et rien d\'autre', () => {
  it('un jour calme, un gel ou un retour posé par l\'équipe, une tâche reprise par une autre : rien', () => {
    expect(lesRegards(calme)).toEqual([]);
    expect(lesRegards(avec({ consignes: [consigne({ enVigueur: true, jusquAu: ilYA(-20) }), consigne({ id: 'r', sorte: 'retour', version: B, quitte: C, enVigueur: true })] }))).toEqual([]);
    expect(lesRegards(avec({ taches: [tache('0002', 'reprise', { reprisePar: '0006' }), tache('0003', 'pas_encore')] }))).toEqual([]);
  });

  it('le silence se juge au seuil de la veille : la page et l\'alerte le disent le même jour', () => {
    expect(SILENCE_MIN).toBe(SUIVEUR_SILENCIEUX_MIN);
    expect(lesRegards(avec({ suiveur: suiveur({ regardeLe: ilYA(0.5) }) }))).toEqual([]);
    expect(regards(avec({ suiveur: suiveur({ regardeLe: ilYA(51.2) }) }))).toEqual([['silence', 'attend', 'Plus rien ne se met en ligne tout seul',
      'SkanFact n\'a pas cherché de nouvelle version depuis 2 j 3 h, alors qu\'il regarde toutes les deux minutes. Les corrections n\'arrivent plus ; l\'alerte dit quoi faire.']]);
    expect(lesRegards(avec({ suiveur: suiveur({ regardeLe: ilYA(51.2) }) }))[0]?.geste).toEqual({ sorte: 'alerte' });
  });

  it('une mise en ligne échouée dit à quelle étape, et que celle d\'avant tourne ; des consignes illisibles, que rien ne passe', () => {
    const d = avec({ suiveur: suiveur({ echec: { version: D, etape: 'démarrage', message: 'Error: address already in use', le: ilYA(2) }, consignesIllisibles: ilYA(0.1) }) }), [echec, lues] = lesRegards(d);
    expect(regards(d)).toEqual([
      ['echec', 'attend', 'La v1.2.0 n\'a pas pu se mettre en ligne', 'Tout s\'est arrêté à l\'étape « démarrage ». La v1.1.0 tourne toujours ; celle-là ne sera pas retentée, la suivante passera.'],
      ['consignes', 'attend', 'Les consignes n\'ont pas pu se lire', 'SkanFact ne met rien en ligne tant qu\'il ne les a pas relues ; il réessaie toutes les deux minutes.']]);
    expect([echec?.message, echec?.faits.map(net), echec?.geste]).toEqual(['Error: address already in use', ['Aujourd\'hui, 09:20'], { sorte: 'alerte' }]);
    expect([lues?.faits.map(net), lues?.geste]).toEqual([['Aujourd\'hui, 11:14'], null]);
  });

  it('celle qui va moins bien : ses deux chiffres côte à côte, rouge quand ça tombe en panne, et le chemin du retour', () => {
    const grave = pire({ pannes: 60, part: 0.0152, p95: 400, pire: ['pannes', 'lenteur', 'incidents'] });
    expect(regards(grave)).toEqual([['pire', 'mal', 'La v1.1.0 va moins bien que celle d\'avant', 'Plus de pannes (1,52 % contre 0,10 %), plus lente (400 ms contre 300 ms), un incident majeur.']]);
    expect(lesRegards(grave)[0]?.geste).toEqual({ sorte: 'revenir', version: B });
    // Plus lente, ou plus de demandes au support : à regarder, sans l'urgence d'une panne.
    expect(regards(pire({ p95: 400, pire: ['lenteur'] }))[0]?.slice(1)).toEqual(['attend', 'La v1.1.0 va moins bien que celle d\'avant', 'Plus lente (400 ms contre 300 ms).']);
    expect(regards(pire({ demandes: 6, pire: ['demandes'] }))[0]?.[3]).toBe('Plus de demandes.');
    // Le retour ne se propose que s'il peut se faire.
    for (const plus of [{ avant: { version: B, le: ilYA(30), possible: false } }, { avant: null }, { dansLeDepot: [C] }, { consignes: [consigne({ sorte: 'retenue', version: B, enVigueur: true })] },
      { consignes: [consigne({ sorte: 'retour', version: A, quitte: C, enVigueur: true })] }] satisfies Partial<Versions>[]) expect(lesRegards({ ...grave, ...plus })[0]?.geste).toBeNull();
    // Ce qui va mal doit être celle qui tourne : une version d'avant qui a mal été n'attend plus personne.
    expect(lesRegards(avec({ effets: [effet(C, 7), effet(B, 30, { pire: ['pannes'] })] }))).toEqual([]);
    expect(lesRegards(avec({ effets: [effet(B, 30, { pire: ['pannes'] })] }))).toEqual([]);
  });

  it('une tâche d\'entretien ratée que personne n\'a reprise, un redémarrage attendu ; le grave passe devant', () => {
    const d = { ...pire({ part: 0.0152, pire: ['pannes'] }), taches: [tache('0008', 'echouee', { sortie: 'Job failed' })], machine: { ...calme.machine, redemarrage: { depuis: ilYA(194), paquets: 8 } } };
    expect(regards(d)).toEqual([
      ['pire', 'mal', 'La v1.1.0 va moins bien que celle d\'avant', 'Plus de pannes (1,52 % contre 0,10 %).'],
      ['tache', 'attend', 'La tâche d\'entretien 0008 a échoué : les outils du serveur', 'Ce qu\'elle devait poser sur le serveur n\'y est pas. Elle ne se rejoue pas : une prochaine version doit la reprendre.'],
      ['redemarrage', 'attend', 'Le serveur attend un redémarrage', '8 corrections du système ne prennent effet qu\'à ce moment-là. SkanFact se coupe le temps qu\'il revienne : préviens d\'abord, et choisis une heure calme.']]);
    expect(lesRegards(d).map((x) => [x.faits.map(net), x.message, x.geste])).toEqual([[[], null, { sorte: 'revenir', version: B }], [['Le 5 oct., 10:00'], 'Job failed', null], [['Demandé le 6 oct., 09:20'], null, { sorte: 'maintenance' }]]);
    // Le nombre de paquets n'a pas pu se lire : on n'en invente pas.
    expect(net(lesRegards(avec({ machine: { ...calme.machine, redemarrage: { depuis: ilYA(2), paquets: null } } }))[0]?.dit ?? '')).toMatch(/^Une correction du système ne prend effet/);
    expect(new Set(lesRegards({ ...d, taches: [tache('0007', 'echouee'), tache('0008', 'echouee')] }).map((x) => x.cle)).size).toBe(4);
  });
});

describe('l\'état en une phrase', () => {
  const dit = (d: Versions) => { const e = etatDesVersions(d); return [e.ton, net(e.dit), net(e.suite)]; };
  it('vert quand rien n\'attend, avec la version en ligne et depuis quand ; trop tôt, il ne dit pas qu\'elle va bien', () => {
    expect(dit(calme)).toEqual(['bon', 'Rien à regarder', 'La v1.1.0 se porte bien, en ligne depuis 04:20.']);
    expect(dit(avec({ effets: [effet(C, 7, { requetes: 40 }), effet(B, 30)] }))[2]).toBe('La v1.1.0 est en ligne depuis 04:20 : trop tôt pour dire comment elle va.');
    expect(dit(avec({ suiveur: suiveur({ installeeLe: ilYA(30) }) }))[2]).toBe('La v1.1.0 se porte bien, en ligne depuis hier à 05:20.');
    expect(dit(avec({ suiveur: suiveur({ installeeLe: null }) }))[2]).toBe('La v1.1.0 est en ligne, arrivée avant que l\'histoire ne se note.');
    expect(dit(avec({ suiveur: suiveur({ version: null }) }))[2]).toBe('La version en ligne n\'est pas connue.');
  });

  it('un gel, un retour : ce que l\'équipe a décidé ; un retour que le serveur ne lira pas le dit', () => {
    const gel = consigne({ enVigueur: true, jusquAu: ilYA(-22) }), retour = consigne({ id: 'r', sorte: 'retour', version: B, quitte: C, enVigueur: true });
    expect(dit(avec({ consignes: [gel] }))).toEqual(['attend', 'Mises en ligne gelées jusqu\'au 15 oct. à 09:20', 'Par Amira Essai ; un retour en arrière reste possible. La v1.1.0 se porte bien, en ligne depuis 04:20.']);
    // Un retour passe avant le gel : c'est lui qui va changer la version.
    expect(dit(avec({ consignes: [gel, retour] })).slice(0, 2)).toEqual(['attend', 'Retour à v1.0.1 demandé']);
    expect(dit(avec({ consignes: [retour] }))[2]).toMatch(/^Par Amira Essai ; il se fait au prochain passage, dans les deux minutes\. /);
    expect(dit(avec({ consignes: [retour], suiveur: suiveur({ consignesLues: null }) }))[2]).toMatch(/^Par Amira Essai ; SkanFact ne lit pas encore les consignes sur ce serveur, il ne se fera pas\. /);
    // Un retour déjà fait, un gel levé : plus rien à dire.
    expect(dit(avec({ consignes: [{ ...retour, faiteLe: ilYA(1), faiteOk: true }, { ...gel, enVigueur: false }] }))[1]).toBe('Rien à regarder');
  });

  it('ce qui attend quelqu\'un passe devant, compté et nommé ; sans l\'état du serveur, ce n\'est ni vert ni rouge', () => {
    const d = { ...pire({ part: 0.0152, pire: ['pannes'] }), taches: [tache('0007', 'echouee'), tache('0008', 'echouee')], machine: { ...calme.machine, redemarrage: { depuis: ilYA(2), paquets: 1 } }, consignes: [consigne({ enVigueur: true, jusquAu: ilYA(-22) })] };
    expect(dit(d)).toEqual(['mal', '4 choses à regarder', 'Une version qui va moins bien, 2 tâches d\'entretien ratées, un redémarrage attendu.']);
    expect(dit(avec({ suiveur: suiveur({ regardeLe: ilYA(3) }) }))).toEqual(['attend', 'Une chose à regarder', 'Les mises en ligne arrêtées.']);
    expect(dit(avec({ suiveur: null }))).toEqual(['calme', 'Non mesuré', 'Ce serveur n\'écrit pas l\'état de ses mises en ligne, ou il ne se lit pas : ni leur histoire ni la prochaine ne peuvent se dire.']);
  });
});

describe('les mises en ligne, et ce que chacune a changé', () => {
  const lues = (d: Versions) => lesMisesEnLigne(d).map((x) => ({ ...x, le: net(x.le), duree: x.duree && net(x.duree), dit: x.dit && net(x.dit), mesures: x.mesures.map(net), faits: x.faits.map(net) }));
  it('une ligne par mise en ligne : quand, combien de temps elle a tourné, et ses mesures ; seule celle qui tourne dit comment elle va', () => {
    expect(lues(avec({ effets: [effet(C, 7, { pannes: 0, part: 0, demandes: 1, clients: 1 }), effet(B, 30, { demandes: 5, clients: 2 }), effet(A, 90, { requetes: 12, pannes: 0, part: 0, p95: null })] })).map((x) => [x.nom, x.titre, x.le, x.duree, x.ton, x.dit, x.mesures])).toEqual([
      ['v1.1.0', 'La sécurité', 'Aujourd\'hui, 04:20', 'depuis 7 h', 'calme', 'Rien de pire qu\'avant', ['4 000 requêtes', 'Aucune en panne', '95 % sous 300 ms', 'Une demande au support']],
      ['v1.0.1', 'Les travaux', 'Hier, 05:20', 'pendant 23 h', 'calme', null, ['4 000 requêtes', '0,10 % en panne', '95 % sous 300 ms', '5 demandes au support, de 2 clients']],
      ['v1.0.0', 'Les incidents', 'Le 10 oct., 17:20', 'pendant 2 j 12 h', 'calme', null, ['12 requêtes', 'Aucune en panne']]]);
    // Trop peu de requêtes, ou rien avant elle : celle qui tourne ne se dit pas meilleure qu'on ne sait.
    expect(lues(avec({ effets: [effet(C, 7, { requetes: 40 }), effet(B, 30)] }))[0]?.dit).toBe('Trop peu de requêtes pour juger');
    expect(lues(avec({ effets: [effet(C, 7)] }))[0]?.dit).toBe('Rien encore à quoi la comparer');
    // L'année ne se dit qu'au-delà de six mois.
    expect(lues(avec({ historique: [ligne(C, 7, { statut: 'en_service' }), ligne(A, 24 * 300)] }))[1]?.le).toBe('Le 18/12/2025, 11:20');
  });

  it('une version d\'avant qui a mal été garde sa comparaison, sans redire ses chiffres ; celle qui tourne dit « moins bien », le reste est plus haut', () => {
    const mal: Partial<Effet> = { pannes: 60, part: 0.0152, p95: 400, demandes: 4, clients: 4, pire: ['pannes', 'lenteur'] };
    const avant = lues(avec({ effets: [effet(C, 7), effet(B, 30, mal), effet(A, 90)] }))[1];
    expect([avant?.ton, avant?.dit, avant?.mesures]).toEqual(['attend', 'Plus de pannes (1,52 % contre 0,10 %), plus lente (400 ms contre 300 ms)', ['4 000 requêtes', '4 demandes au support']]);
    const ici = lues(pire({ ...mal, incidents: [{ id: 'i1', annee: 2026, numero: 7, titre: 'Des factures qui ne partent plus', gravite: 'majeur', ouvertLe: ilYA(2) }] }))[0];
    expect([ici?.ton, ici?.dit, ici?.mesures]).toEqual(['mal', 'Moins bien qu\'avant', ['4 000 requêtes', '1,52 % en panne', '95 % sous 400 ms', '4 demandes au support']]);
    expect(ici?.incidents.map((i) => [i.id, net(i.nom), i.titre, i.grave])).toEqual([['i1', 'Incident 2026-007, majeur', 'Des factures qui ne partent plus', true]]);
  });

  it('ce qui s\'est passé à son arrivée : une coupure, la base changée, un retour, une arrivée pas notée ; une échouée n\'a pas tourné', () => {
    const l = lues(avec({ effets: [], historique: [ligne(C, 7, { statut: 'en_service', sansReponse: 2, migrations: [336, 337] }), ligne(D, 8, { ok: false, statut: 'echouee', etape: 'installation', sansReponse: null }), ligne(B, 30, { retour: true, sansReponse: 1 }), ligne(A, 90, { source: 'veille', dureeS: null })] }));
    expect(l.map((x) => [x.nom, x.duree, x.ton, x.dit, x.mesures, x.faits])).toEqual([
      ['v1.1.0', 'depuis 7 h', 'calme', null, [], ['2 minutes sans réponse à son arrivée.', 'La base a changé : 0336, 0337.']],
      ['v1.2.0', null, 'mal', 'N\'a pas pu se mettre en ligne', [], ['Arrêtée à l\'étape « installation » ; celle d\'avant a continué de tourner.']],
      // Elle a tourné jusqu'à la réussie qui la suit : une échouée entre les deux ne l'a pas arrêtée.
      ['v1.0.1', 'pendant 23 h', 'calme', null, [], ['Un retour en arrière, demandé d\'ici.', 'Une minute sans réponse à son arrivée.']],
      ['v1.0.0', 'pendant 2 j 12 h', 'calme', null, [], ['Sa mise en ligne n\'a pas été notée.']]]);
  });

  it('la même version, mise en ligne deux fois : chaque ligne prend les mesures de sa période', () => {
    const l = lues(avec({ historique: [ligne(C, 7, { statut: 'en_service' }), ligne(B, 30), ligne(C, 90)], effets: [effet(C, 7, { requetes: 700 }), effet(B, 30, { requetes: 300 }), effet(C, 90, { requetes: 900 })] }));
    expect(l.map((x) => x.mesures[0])).toEqual(['700 requêtes', '300 requêtes', '900 requêtes']);
    expect(new Set(l.map((x) => x.cle)).size).toBe(3);
  });

  it('on revient à une version qui peut encore se mettre en ligne, pas à celle qui tourne, ni à une retenue, ni pendant un autre retour', () => {
    const peut = (d: Versions) => lesMisesEnLigne(d).map((x) => x.revenir);
    expect(peut(calme)).toEqual([false, true, true]);
    expect(peut(avec({ dansLeDepot: [C, B] }))).toEqual([false, true, false]);
    expect(peut(avec({ consignes: [consigne({ sorte: 'retenue', version: A, enVigueur: true })] }))).toEqual([false, true, false]);
    expect(peut(avec({ consignes: [consigne({ sorte: 'retour', version: A, quitte: C, enVigueur: true })] }))).toEqual([false, false, false]);
    // Une échouée ne se retente pas.
    expect(peut(avec({ historique: [ligne(C, 7, { statut: 'en_service' }), ligne(B, 30, { ok: false, statut: 'echouee', etape: 'installation' })] }))).toEqual([false, false]);
    // Un retour déjà fait, toujours en vigueur, retient la version quittée, et elle seule.
    expect([A, B, C].map((v) => peutRevenir(v, avec({ consignes: [consigne({ sorte: 'retour', version: C, quitte: B, enVigueur: true, faiteLe: ilYA(1), faiteOk: true })] })))).toEqual([true, false, false]);
  });

  it('combien, et combien ont échoué ; combien de fois la base a changé depuis une version', () => {
    expect(net(lesQuelles(calme))).toBe('Les 3 dernières, aucune n\'a échoué.');
    expect(net(lesQuelles(avec({ historique: [ligne(C, 7, { statut: 'en_service' }), ligne(D, 8, { ok: false, statut: 'echouee' }), ligne(B, 9, { ok: false, statut: 'echouee' })] })))).toBe('Les 3 dernières, 2 ont échoué.');
    expect(net(lesQuelles(avec({ historique: [ligne(C, 7, { statut: 'en_service' })] })))).toBe('Une seule notée, aucune n\'a échoué.');
    expect(lesQuelles(avec({ historique: [] }))).toBe('');
    const d = avec({ historique: [ligne(C, 7, { statut: 'en_service', migrations: [336, 337] }), ligne(D, 8, { ok: false, statut: 'echouee', migrations: [336] }), ligne(B, 30, { migrations: [335] }), ligne(A, 90)] });
    expect([C, B, A, E].map((v) => changementsDepuis(v, d))).toEqual([0, 2, 3, 0]);
  });
});

describe('la prochaine, les consignes, l\'entretien et le serveur', () => {
  const p = (plus: Partial<Prochaine>): Prochaine => ({ version: D, titre: 'La remise des avoirs', le: ilYA(0.5), verification: 'vert', preuves: 'en_cours', etat: 'attend_preuves', nombre: 1, ...plus });
  const etapes = (x: Partial<Prochaine>, exige: 'aucune' | 'github' | 'toutes' | null = 'toutes') => lesEtapes(p(x), exige, AUJ).map((e) => `${e.cle} ${e.ton} ${net(e.dit)}`);
  it('ce qu\'elle a passé, ce qu\'elle attend, ce qui va se passer ; un contrôle que ce serveur n\'attend pas ne se dit pas', () => {
    expect(etapes({})).toEqual(['envoyee bon Envoyée aujourd\'hui, 10:50', 'verification bon Vérification de l\'envoi réussie', 'preuves attend Preuves en cours', 'suite calme Se mettra en ligne après les preuves']);
    expect(etapes({ verification: null, preuves: null, etat: 'attend_verification' }).slice(1)).toEqual(['verification attend Vérification de l\'envoi en cours', 'preuves attend Preuves en cours', 'suite calme Se mettra en ligne après la vérification']);
    expect(etapes({ preuves: 'rouge', etat: 'rouge' }).slice(2)).toEqual(['preuves mal Une preuve ne tient pas', 'suite mal Ne se mettra pas en ligne']);
    expect(etapes({ etat: 'prete' }, 'github').map((x) => x.split(' ')[0])).toEqual(['envoyee', 'verification', 'suite']);
    expect(etapes({ etat: 'prete' }, 'aucune')).toEqual(['envoyee bon Envoyée aujourd\'hui, 10:50', 'suite bon Se met en ligne au prochain passage, dans les deux minutes']);
    expect((['gelee', 'bloquee', 'retenue', 'echouee'] as const).map((etat) => etapes({ etat }, 'aucune')[1])).toEqual(['suite attend Prête, elle attend la fin du gel', 'suite attend Prête, elle attend que les consignes se relisent',
      'suite attend Retenue : on attend la suivante', 'suite mal N\'a pas pu se mettre en ligne : on attend la suivante']);
  });

  it('« rien n\'attend » ne se dit que d\'une recherche fraîche', () => {
    const dit = (d: Versions) => { const r = rienNAttend(d); return [net(r.dit), r.cherche && net(r.cherche)]; };
    expect(dit(calme)).toEqual(['Rien n\'attend : celle en ligne est la dernière.', 'Dernière recherche à 11:19.']);
    expect(dit(avec({ suiveur: suiveur({ regardeLe: ilYA(15) }) }))).toEqual(['Rien n\'attendait à la dernière recherche, hier à 20:20.', null]);
    expect(dit(avec({ suiveur: suiveur({ regardeLe: null }) }))).toEqual(['Rien n\'attend : celle en ligne est la dernière.', null]);
  });

  it('les consignes qui tiennent d\'abord ; chacune dit qui l\'a donnée, ce qui en a été fait, puis qui l\'a levée', () => {
    const l = lesConsignes(avec({ consignes: [
      consigne({ id: '1', sorte: 'retour', version: A, quitte: B, le: ilYA(60), faiteLe: ilYA(59.9), faiteOk: true, leveeLe: ilYA(40), leveePar: 'Anis Trabelsi' }),
      consigne({ id: '2', sorte: 'retour', version: A, quitte: B, le: ilYA(70), faiteLe: ilYA(69), faiteOk: false, faiteRaison: 'démarrage' }),
      consigne({ id: '3', jusquAu: ilYA(50), le: ilYA(80) }), consigne({ id: '4', sorte: 'retenue', version: B, enVigueur: true }), consigne({ id: '5', enVigueur: true, jusquAu: ilYA(-22) }),
    ] }));
    expect(l.map((x) => [x.c.id, x.ton, net(x.nom), net(x.etat), x.leve])).toEqual([
      ['4', 'attend', 'La v1.0.1 retenue, avec les versions d\'avant elle', 'En vigueur', true], ['5', 'attend', 'Mises en ligne gelées jusqu\'au 15 oct. à 09:20', 'En vigueur', true],
      ['1', 'calme', 'Retour à v1.0.0, en quittant v1.0.1', 'Levée', false], ['2', 'mal', 'Retour à v1.0.0, en quittant v1.0.1', 'Pas faite', false], ['3', 'calme', 'Mises en ligne gelées jusqu\'au 12 oct. à 09:20', 'Finie', false]]);
    expect(l[2]?.faits.map(net)).toEqual(['Par Amira Essai, le 11 oct., 23:20', 'Faite le 11 oct., 23:26', 'Levée par Anis Trabelsi, le 12 oct., 19:20']);
    expect(l[3]?.faits.map(net)[1]).toBe('Pas faite le 11 oct., 14:20 : le serveur n\'a pas redémarré, celle d\'avant tourne toujours');
  });

  it('l\'entretien : combien de tâches, et comment ; la plus récente d\'abord, et une réussie n\'a pas de marque', () => {
    expect(net(lEntretien(calme).dit)).toBe('2 tâches, chacune jouée une fois à l\'arrivée d\'une version : toutes ont réussi.');
    const t = [tache('0001', 'passee'), tache('0002', 'reprise', { reprisePar: '0006' }), tache('0006', 'passee'), tache('0008', 'echouee'), tache('0009', 'pas_encore')], x = lEntretien({ taches: t });
    expect(net(x.dit)).toBe('5 tâches, chacune jouée une fois à l\'arrivée d\'une version : 2 réussies, une ratée puis reprise par une autre, une ratée, une pas encore jouée.');
    expect(x.taches.map((y) => y.numero)).toEqual(['0009', '0008', '0006', '0002', '0001']);
    expect(t.map((y) => uneTache(y, calme.aujourdhui)).map((y) => [y.ton, net(y.dit)])).toEqual([[null, 'Réussie le 5 oct.'], ['calme', 'Ratée le 5 oct., reprise par la 0006'], [null, 'Réussie le 5 oct.'], ['mal', 'Ratée le 5 oct.'], ['calme', 'Pas encore jouée']]);
  });

  it('le serveur : ce qui n\'a pas été lu se dit, rien ne s\'invente', () => {
    const faits = (d: Versions) => Object.fromEntries(leServeur(d).map((f) => [f.cle, net(f.dit)]));
    expect(faits(calme)).toEqual({ systeme: 'Ubuntu 24.04.5 LTS', node: 'v22.23.5', postgres: '16.15', base: 'N° 0337, aujourd\'hui, 04:20', correctifs: 'Posées toutes seules, hier, 15:20', redemarrage: 'Aucun n\'est attendu' });
    const rien = avec({ migrations: [], machine: { systeme: null, node: 'v22.23.5', postgres: null, correctifs: null, redemarrage: { depuis: ilYA(2), paquets: null } } });
    expect(faits(rien)).toEqual({ systeme: '—', node: 'v22.23.5', postgres: '—', base: 'Aucun changement lu.', correctifs: 'Pas lues sur ce serveur', redemarrage: 'Attendu' });
    expect(leServeur(rien).find((f) => f.cle === 'redemarrage')?.ton).toBe('attend');
    expect(leServeur(calme).some((f) => f.ton)).toBe(false);
  });
});
