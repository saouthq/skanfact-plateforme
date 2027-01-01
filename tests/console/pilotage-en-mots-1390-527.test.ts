// « Pilotage du site » en mots (docs/console.md § 1.390.527 ; web/console/src/pilotage.ts), pur : ce que les clients peuvent faire en ce moment, ce qui n'est plus comme
// à l'origine, et ce qui a été fait d'ici. La page, à la souris : tests/web/console-pilotage-1390-527.test.ts.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import '../../serveur/adresses-console/textes.ts';
import { phraseEnCours, phrasePrevue, refusLectureSeule } from '../../serveur/lecture-seule.ts';
import { REGLAGES_DISTANTS } from '../../serveur/reglages-distants.ts';
import { rendre, t } from '../../textes/index.ts';
import { ROUVRIR } from '../../web/console/src/carnet.ts';
import { cite, phrase } from '../../web/console/src/langue.ts';
import {
  aImposer, apercuEnCours, apercuPrevue, avecUnite, etatDuPilotage, etatLecture, laPeriode, leMinimum, lectureEnCours, lecturesPrevues, lesFaits, lesSujets, parQui,
  type Adresse, type Change, type GesteAdresse, type GesteReglage, type Pilotage, type UneLecture, type UnMinimum,
} from '../../web/console/src/pilotage.ts';

const net = (s: string) => s.replace(/[\s\u202f\u00a0\u2009]+/g, ' ').trim();
// Un mercredi, 11 h 20 à Tunis.
const MAINTENANT = '2026-10-14T10:20:00.000Z', AUJ = '2026-10-14', A = Date.parse(MAINTENANT);
const dans = (minutes: number) => new Date(A + minutes * 60_000).toISOString();
const ilYA = (heures: number) => dans(-heures * 60);
const lecture = (id: number, debut: string, fin: string, plus: Partial<UneLecture> = {}): UneLecture => ({
  id, debut, fin, message: null, motif: 'déplacer la base', poseeLe: debut, par: 'Amira Essai', leveeLe: null, levePar: null, ...plus,
});
const minimum = (id: number, version: string | null, le: string, plus: Partial<UnMinimum> = {}): UnMinimum => ({ id, version, le, message: null, motif: 'une retenue fausse', par: 'Amira Essai', ...plus });
const change = (valeur: number, le = ilYA(20)): Change => ({ valeur, le, motif: 'deux équipes derrière une box', par: 'Amira Essai' });
const geste = (id: number, cle: string, avant: number | null, apres: number | null, le: string, plus: Partial<GesteReglage> = {}): GesteReglage => ({
  id, le, geste: 'reglages.distant', motif: 'deux équipes derrière une box', avant: { cle, valeur: avant }, apres: { cle, valeur: apres }, par: 'Amira Essai', ...plus,
});
const adresse = (id: number, plage: string, nom: string, plus: Partial<Adresse> = {}): Adresse => ({ id, plage, nom, motif: 'nos bureaux', le: ilYA(30), par: 'Amira Essai', contientIci: false, ...plus });
const gesteAdresse = (id: string, geste_: string, plage: string, nom: string, le: string, plus: Partial<GesteAdresse> = {}): GesteAdresse => ({
  id, le, geste: geste_, motif: 'nos bureaux', par: 'Amira Essai', avant: null, apres: { plage, nom }, ...plus,
});
const lu = { titulaire: true, nomTitulaire: 'Amira Essai' };
const calme: Pilotage = {
  lectures: { ...lu, maintenant: MAINTENANT, lignes: [] }, minimale: { ...lu, enLigne: '1.390.527', lignes: [] },
  distants: { ...lu, changes: {}, historique: [], reglages: [...REGLAGES_DISTANTS] }, entrees: { ...lu, ici: '196.203.14.20', iciPermise: true, adresses: [], historique: [] },
};
const avec = (x: { lectures?: UneLecture[]; minimums?: UnMinimum[]; enLigne?: string | null; changes?: Record<string, Change>; gestes?: GesteReglage[]; adresses?: Adresse[]; entrees?: GesteAdresse[] }): Pilotage => ({
  lectures: { ...calme.lectures, lignes: x.lectures ?? [] }, minimale: { ...calme.minimale, enLigne: x.enLigne === undefined ? '1.390.527' : x.enLigne, lignes: x.minimums ?? [] },
  distants: { ...calme.distants, changes: x.changes ?? {}, historique: x.gestes ?? [] }, entrees: { ...calme.entrees, adresses: x.adresses ?? [], historique: x.entrees ?? [] },
});
const etat = (d: Pilotage) => { const e = etatDuPilotage(d); return [e.ton, net(e.dit), net(e.suite)]; };
const faits = (d: Pilotage) => lesFaits(d).map((x) => [x.cle, net(x.quand), net(x.nom), x.suite && net(x.suite), x.par, x.motif]);

describe('la lecture seule', () => {
  it('à la minute près : elle court dès son début, elle est finie à sa fin ; levée avant de commencer, elle est annulée', () => {
    expect(etatLecture(lecture(1, dans(0), dans(30)), A)).toBe('en_cours');
    expect(etatLecture(lecture(1, dans(-30), dans(0)), A)).toBe('finie');
    expect(etatLecture(lecture(1, dans(1), dans(30)), A)).toBe('prevue');
    expect(etatLecture(lecture(1, dans(-30), dans(30), { leveeLe: dans(-5) }), A)).toBe('levee');
    expect(etatLecture(lecture(1, dans(60), dans(90), { leveeLe: dans(-5) }), A)).toBe('annulee');
    // Levée, même si son heure n'est pas passée : elle ne court plus.
    const d = avec({ lectures: [lecture(1, dans(-30), dans(30), { leveeLe: dans(-5) }), lecture(2, dans(-10), dans(40))] });
    expect(lectureEnCours(d.lectures)?.id).toBe(2);
    expect(lectureEnCours(calme.lectures)).toBeNull();
  });

  it('les prévues, de la plus proche à la plus lointaine, chacune avec sa période ; une nuit dit le jour où elle finit', () => {
    const d = avec({ lectures: [lecture(3, dans(3 * 1440), dans(3 * 1440 + 60)), lecture(2, dans(600), dans(660)), lecture(1, dans(-90), dans(-30))] });
    expect(lecturesPrevues(d.lectures).map((l) => l.id)).toEqual([2, 3]);
    expect(net(laPeriode('2026-10-15T21:00:00Z', '2026-10-15T22:00:00Z', AUJ))).toBe('demain à 22:00, jusqu\'à 23:00');
    // La fin se dit depuis le jour du début : d'aujourd'hui, « 23:00 » aurait pris un jour de trop.
    expect(net(laPeriode('2026-10-15T21:00:00Z', '2026-10-16T01:00:00Z', AUJ))).toBe('demain à 22:00, jusqu\'au 16 oct. à 02:00');
    expect(net(laPeriode('2026-10-14T21:00:00Z', '2026-10-15T01:00:00Z', AUJ))).toBe('aujourd\'hui à 22:00, jusqu\'au 15 oct. à 02:00');
    expect(net(laPeriode('2026-10-18T05:00:00Z', '2026-10-18T06:00:00Z', AUJ))).toBe('dimanche à 06:00, jusqu\'à 07:00');
    // Au-delà d'une semaine, les deux jours s'écrivent pareil.
    expect(net(laPeriode('2026-10-24T21:00:00Z', '2026-10-25T01:00:00Z', AUJ))).toBe('le 24 oct. à 22:00, jusqu\'au 25 oct. à 02:00');
  });

  it('ce que les clients liront : la console l\'écrit avant le geste mot pour mot comme le serveur, autour de minuit, d\'un mois et d\'une année', () => {
    const departs = [MAINTENANT, '2026-10-14T22:40:00Z', '2026-10-31T22:30:00Z', '2026-12-31T21:50:00Z', '2026-12-31T23:10:00Z'];
    for (const m of departs) for (const attente of [0, 20, 75, 200, 900, 2000]) for (const duree of [30, 60, 120, 240, 720]) {
      const debut = new Date(Date.parse(m) + attente * 60_000).toISOString(), fin = new Date(Date.parse(debut) + duree * 60_000).toISOString(), ou = `${m} + ${attente} pendant ${duree}`;
      expect(net(apercuEnCours(fin, m)), ou).toBe(net(phraseEnCours(fin, new Date(m))));
      expect(net(apercuPrevue(debut, fin, m)), ou).toBe(net(phrasePrevue(debut, fin, new Date(m))));
    }
  });

  it('une fin qui passe minuit prend « au » et son jour : dans le bandeau, dans le refus et dans l\'annonce', () => {
    const le14 = new Date(MAINTENANT), suite = ' : tu peux tout consulter, mais rien ne s\'enregistre pour l\'instant.', prevue = ' : pendant ce temps, tu pourras tout consulter, mais rien ne s\'enregistrera.';
    expect(phraseEnCours('2026-10-14T13:30:00Z', le14)).toBe(`Jusqu'à 14 h 30${suite}`);
    expect(phraseEnCours('2026-10-15T01:00:00Z', le14)).toBe(`Jusqu'au 15/10/2026 à 2 h 00${suite}`);
    expect(phrasePrevue('2026-10-14T21:00:00Z', '2026-10-14T22:00:00Z', le14)).toBe(`Aujourd'hui, de 22 h 00 à 23 h 00${prevue}`);
    expect(phrasePrevue('2026-10-14T21:00:00Z', '2026-10-15T01:00:00Z', le14)).toBe(`Aujourd'hui à 22 h 00, et jusqu'au 15/10/2026 à 2 h 00${prevue}`);
    expect(phrasePrevue('2026-10-15T21:00:00Z', '2026-10-15T22:00:00Z', le14)).toBe(`Le 15/10/2026, de 22 h 00 à 23 h 00${prevue}`);
    expect(phrasePrevue('2026-10-15T21:00:00Z', '2026-10-16T01:00:00Z', le14)).toBe(`Du 15/10/2026 à 22 h 00 au 16/10/2026 à 2 h 00${prevue}`);
    const refus = (fin: string, message: string | null = null) => rendre(refusLectureSeule({ id: 1, message, fin }, le14).motif, 'fr'), mot = 'Nous changeons de serveur.';
    expect(refus('2026-10-14T13:30:00Z')).toBe(`SkanFact est en lecture seule jusqu'à 14 h 30${suite} Réessaie après 14 h 30.`);
    expect(refus('2026-10-14T13:30:00Z', mot)).toBe(`SkanFact est en lecture seule jusqu'à 14 h 30${suite} Réessaie après 14 h 30. ${mot}`);
    expect(refus('2026-10-15T01:00:00Z')).toBe(`SkanFact est en lecture seule jusqu'au 15/10/2026 à 2 h 00${suite} Réessaie ensuite.`);
    expect(refus('2026-10-15T01:00:00Z', mot)).toBe(`SkanFact est en lecture seule jusqu'au 15/10/2026 à 2 h 00${suite} Réessaie ensuite. ${mot}`);
  });
});

describe('la version minimale', () => {
  it('le minimum en vigueur est le dernier geste : retiré, il n\'y en a plus, même si une version l\'a été avant', () => {
    expect(leMinimum(calme.minimale)).toBeNull();
    expect(leMinimum(avec({ minimums: [minimum(2, '1.390.516', ilYA(3)), minimum(1, '1.390.500', ilYA(50))] }).minimale)?.version).toBe('1.390.516');
    expect(leMinimum(avec({ minimums: [minimum(3, null, ilYA(1)), minimum(2, '1.390.516', ilYA(3))] }).minimale)).toBeNull();
  });

  it('on n\'impose que ce qui change quelque chose : ni sans numéro, ni la version déjà imposée, ni une plus ancienne', () => {
    const neuve = (enLigne: string | null, imposee: string | null) => aImposer(avec({ enLigne, minimums: imposee ? [minimum(1, imposee, ilYA(3))] : [] }).minimale);
    expect(neuve('1.390.527', null)).toBe('1.390.527');
    expect(neuve(null, null)).toBeNull();
    expect(neuve('1.390.527', '1.390.527')).toBeNull();
    // Les numéros se comparent nombre par nombre : 1.390.9 vient avant 1.390.10.
    expect(neuve('1.390.10', '1.390.9')).toBe('1.390.10');
    expect(neuve('1.391.0', '1.390.527')).toBe('1.391.0');
    // Un retour à la version d'avant : l'écran d'après est plus récent, le minimum reste le sien.
    expect(neuve('1.390.526', '1.390.527')).toBeNull();
  });
});

describe('les limites et les délais', () => {
  it('chaque réglage du serveur a sa place sous un sujet, avec son nom et sa valeur d\'origine', () => {
    const sujets = lesSujets(calme.distants, AUJ);
    expect(sujets.map((s) => s.cle)).toEqual(['entree', 'api', 'connexion']);
    expect(sujets.flatMap((s) => s.reglages.map((x) => x.r.cle)).sort()).toEqual(REGLAGES_DISTANTS.map((r) => r.cle).sort());
    expect(sujets.map((s) => s.reglages.map((x) => [net(x.nom), net(x.valeur)]))).toEqual([
      [['D\'un coup', '60 appels'], ['Ensuite', '1 appel par seconde']], [['D\'un coup', '60 appels'], ['En continu', '600 appels par minute']], [['Mot de passe oublié', '30 minutes'], ['Code de connexion', '15 minutes']]]);
  });

  it('seule une valeur changée le dit, avec celle d\'origine, qui, quand et pourquoi', () => {
    const [entree, api] = lesSujets({ ...calme.distants, changes: { 'entree.rafale': change(120) } }, AUJ);
    expect(entree?.reglages.map((x) => [net(x.valeur), x.actuel, x.change && { origine: net(x.change.origine), faits: x.change.faits.map(net) }])).toEqual([
      ['120 appels', 120, { origine: 'changé ; d\'origine, 60 appels', faits: ['Par Amira Essai, hier, 15:20', '« deux équipes derrière une box »'] }], ['1 appel par seconde', 1, null]]);
    expect(api?.reglages.every((x) => x.change === null)).toBe(true);
    expect([1, 2, 1200].map((n) => net(avecUnite({ unite: 'minutes' }, n)))).toEqual(['1 minute', '2 minutes', '1 200 minutes']);
  });
});

describe('l\'état, en une phrase', () => {
  it('un jour calme : les clients travaillent, et rien n\'est changé ; un changement se nomme, et la phrase d\'origine se tait', () => {
    expect(etat(calme)).toEqual(['bon', 'Les clients travaillent normalement', 'Rien n\'est changé : chaque réglage a sa valeur d\'origine.']);
    expect(etat(avec({ changes: { 'api.rafale': change(90) } }))).toEqual(['bon', 'Les clients travaillent normalement', 'Un réglage changé.']);
    expect(etat(avec({ minimums: [minimum(1, '1.390.516', ilYA(3))], changes: { 'api.rafale': change(90), 'entree.rafale': change(90) }, adresses: [adresse(1, '196.203.14.0/24', 'Le bureau')] })))
      .toEqual(['bon', 'Les clients travaillent normalement', 'La v1.390.516 imposée aux écrans, 2 réglages changés, la console ouverte depuis une seule adresse.']);
  });

  it('en lecture seule, ou bientôt : c\'est la première chose dite, en orange, et ce qui est changé vient après', () => {
    const adresses = [adresse(1, '196.203.14.0/24', 'Le bureau'), adresse(2, '41.226.9.3', 'La maison')];
    expect(etat(avec({ lectures: [lecture(1, dans(-20), dans(100))] }))).toEqual(['attend', 'Site en lecture seule jusqu\'à 13:00', 'Les clients lisent, et rien ne s\'enregistre.']);
    expect(etat(avec({ lectures: [lecture(1, dans(-20), dans(100))], adresses })))
      .toEqual(['attend', 'Site en lecture seule jusqu\'à 13:00', 'Les clients lisent, et rien ne s\'enregistre. La console ouverte depuis 2 adresses.']);
    // Deux prévues : la plus proche.
    expect(etat(avec({ lectures: [lecture(2, dans(3 * 1440), dans(3 * 1440 + 60)), lecture(1, '2026-10-15T21:00:00Z', '2026-10-15T22:00:00Z')] })))
      .toEqual(['attend', 'Lecture seule prévue demain à 22:00, jusqu\'à 23:00', 'D\'ici là, les clients travaillent normalement.']);
    // Finie ou levée, elle ne pèse plus.
    expect(etat(avec({ lectures: [lecture(1, dans(-90), dans(-30)), lecture(2, dans(-20), dans(100), { leveeLe: dans(-5) })] }))[0]).toBe('bon');
  });
});

describe('ce qui a été fait d\'ici', () => {
  it('ce qui est encore en vigueur ne se répète pas ; le geste d\'avant, lui, se lit', () => {
    const d = avec({
      lectures: [lecture(1, dans(-20), dans(100)), lecture(2, dans(600), dans(660))],
      minimums: [minimum(2, '1.390.516', ilYA(3)), minimum(1, '1.390.500', ilYA(50), { message: 'Elle corrige la retenue.' })],
      changes: { 'entree.rafale': change(120) }, gestes: [geste(1, 'entree.rafale', 60, 90, ilYA(70)), geste(2, 'entree.rafale', 90, 120, ilYA(20))],
      adresses: [adresse(1, '196.203.14.0/24', 'Le bureau')], entrees: [gesteAdresse('a', 'console.adresse_ajoutee', '196.203.14.0/24', 'Le bureau', ilYA(30))],
    });
    expect(faits(d)).toEqual([
      ['vm1', 'Le 12 oct., 09:20', 'La v1.390.500 imposée', null, 'Amira Essai', 'une retenue fausse'],
      ['rd1', 'Le 11 oct., 13:20', 'Connexion et inscription, d\'un coup', 'De 60 appels à 90 appels.', 'Amira Essai', 'deux équipes derrière une box']]);
    expect(lesFaits(d)[0]?.message).toBe('Elle corrige la retenue.');
    expect(lesFaits(avec({ changes: { 'entree.rafale': change(120) }, gestes: [geste(2, 'entree.rafale', 60, 120, ilYA(20))] }))).toEqual([]);
  });

  it('une lecture seule finie se date de son début et dit sa durée ; levée, qui l\'a levée ; annulée, le moment où elle l\'a été', () => {
    const d = avec({ lectures: [
      lecture(1, ilYA(50), ilYA(49), { message: 'Nous déplaçons vos données.' }),
      lecture(2, ilYA(30), ilYA(28), { leveeLe: new Date(Date.parse(ilYA(30)) + 45 * 60_000).toISOString(), levePar: 'Nour Essai' }),
      lecture(3, '2026-10-16T21:00:00Z', '2026-10-17T01:00:00Z', { poseeLe: ilYA(26), leveeLe: ilYA(2), levePar: 'Nour Essai' }),
    ] });
    expect(faits(d)).toEqual([
      ['ls3', 'Aujourd\'hui, 09:20', 'Lecture seule annulée avant de commencer', 'Elle était prévue vendredi à 22:00, jusqu\'au 17 oct. à 02:00.', 'Nour Essai', 'déplacer la base'],
      ['ls2', 'Hier, 05:20', 'Lecture seule, pendant 45 min', 'Levée avant l\'heure, par Nour Essai.', 'Amira Essai', 'déplacer la base'],
      ['ls1', 'Le 12 oct., 09:20', 'Lecture seule, pendant 1 h', null, 'Amira Essai', 'déplacer la base']]);
    expect(lesFaits(d).map((x) => x.message)).toEqual([null, null, 'Nous déplaçons vos données.']);
  });

  it('un minimum retiré, un réglage rendu à l\'origine, une adresse retirée, la console rouverte depuis le serveur : chacun avec ses mots', () => {
    const d = avec({
      minimums: [minimum(2, null, ilYA(1), { motif: 'tout le monde a rechargé' }), minimum(1, '1.390.500', ilYA(50))],
      gestes: [geste(1, 'connexion.lien_minutes', null, 45, ilYA(70)), geste(2, 'connexion.lien_minutes', 45, null, ilYA(4), { geste: 'reglages.distant_origine' })],
      entrees: [
        gesteAdresse('a', 'console.adresse_ajoutee', '41.226.9.3', 'La maison', ilYA(60)), gesteAdresse('b', 'console.adresse_retiree', '', '', ilYA(5), { avant: { plage: '41.226.9.3', nom: 'La maison' }, apres: null }),
        gesteAdresse('c', 'console.adresses_ouvertes', '', '', ilYA(6), { par: null, motif: 'la box a changé', avant: { adresses: [{ plage: '196.203.14.0/24', nom: 'Le bureau' }, { plage: '41.226.9.3', nom: 'La maison' }] }, apres: null }),
      ],
    });
    expect(faits(d).map((x) => x.slice(0, 5))).toEqual([
      ['vm2', 'Aujourd\'hui, 10:20', 'Version minimale retirée', null, 'Amira Essai'],
      ['rd2', 'Aujourd\'hui, 07:20', 'Lien « mot de passe oublié »', 'De 45 minutes à 30 minutes, l\'origine.', 'Amira Essai'],
      ['adb', 'Aujourd\'hui, 06:20', 'Adresse retirée : La maison', '41.226.9.3', 'Amira Essai'],
      ['adc', 'Aujourd\'hui, 05:20', 'La console rouverte à toutes les adresses', '196.203.14.0/24, 41.226.9.3', 'Depuis le serveur'],
      ['vm1', 'Le 12 oct., 09:20', 'La v1.390.500 imposée', null, 'Amira Essai'],
      ['ada', 'Le 11 oct., 23:20', 'Adresse ajoutée : La maison', '41.226.9.3', 'Amira Essai'],
      ['rd1', 'Le 11 oct., 13:20', 'Lien « mot de passe oublié »', 'De 30 minutes à 45 minutes.', 'Amira Essai']]);
  });
});

describe('rester dehors', () => {
  it('la commande qui rouvre la console est celle de l\'outil du serveur, la même sur la page et sur l\'écran de qui est refusé', () => {
    const lire = (f: string) => fs.readFileSync(f, 'utf8'), [, outil = '', geste] = /^sudo bash \/opt\/skanfact\/depot\/(\S+) (\S+) "<motif>"$/.exec(ROUVRIR) ?? [];
    // L'outil porte l'accès à la base et le bon dossier ; il passe ses mots, tels quels, à celui qui connaît le geste.
    expect(lire(outil)).toContain('env PG_ADMIN="$VIVE" node base/equipe.ts "$@"');
    expect(lire('base/equipe.ts')).toContain(`geste === '${geste}'`);
    expect(lire('docs/console.md')).toContain(ROUVRIR);
    expect(rendre(t('adresses_console.refusee', { adresse: '41.226.9.3' }), 'fr')).toContain(`(${ROUVRIR}).`);
  });
});

describe('ce que quelqu\'un a écrit', () => {
  it('garde ses guillemets : ceux du catalogue, qu\'aucune ligne ne coupe', () => {
    expect(cite('nos bureaux')).toBe('«\u202fnos bureaux\u202f»');
    expect(phrase('console.ecran.journal.groupe_cree', { nom: 'nos bureaux' })).toContain(cite('nos bureaux'));
    expect(parQui(null, ilYA(2), 'nos bureaux', AUJ).map(net)).toEqual(['Par —, aujourd\'hui, 09:20', '« nos bureaux »']);
  });
});
