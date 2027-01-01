// « Messages aux clients » en mots (docs/console.md § 1.390.528 ; web/console/src/messages.ts), pur : ce que les clients lisent en ce moment, dans combien d'entreprises il a
// été vu, ce qu'on leur a déjà dit, et ce qui se passera si l'on écrit. La page, à la souris : tests/web/console-messages-1390-528.test.ts.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import { PUBLICS as PUBLICS_DU_SERVEUR, portee } from '../../serveur/console/diffusion.ts';
import {
  brouillonDe, ceQuiVaSePasser, etatDesMessages, etatNouveaute, joursAVenir, jusquAu, lectureDevant, lesFaitsDuMessage, lesJours, lesPasses, lesPublics, pourQui, premierJour, refusDuMessage, vuDans,
  type Brouillon,
} from '../../web/console/src/messages.ts';
import type { Lectures, UneLecture } from '../../web/console/src/pilotage.ts';
import { PUBLICS, type Donnees, type EtatNouveaute, type Message, type Portee } from '../../web/console/src/reglages.ts';
import { titre } from '../../web/console/src/langue.ts';
import { plusJours } from '../../web/console/src/temps.ts';

const net = (s: string) => s.replace(/[\s\u202f\u00a0\u2009]+/g, ' ').trim();
// Un mercredi, 11 h 20 à Tunis.
const MAINTENANT = '2026-10-14T10:20:00.000Z', AUJ = '2026-10-14', A = Date.parse(MAINTENANT);
const dans = (minutes: number) => new Date(A + minutes * 60_000).toISOString();
const PORTEE: Portee = { tous: 18, essai: 5, essentiel: 6, complet: 4, en_retard: 2, lecture_seule: 1 };
const message = (plus: Partial<Message> = {}): Message => ({
  id: 'm1', sorte: 'nouveaute', texte: 'Nouveau : la liasse se prépare dans Comptabilité.', du: '2026-10-12', au: '2026-10-19', motif: 'annonce', par: 'Amira Essai', le: '2026-10-12T08:00:00Z',
  enCours: true, retireLe: null, retirePar: null, retireMotif: null, remplace: false, cible: [], vus: 12, caches: 3, ...plus,
});
// Ce que la page lit des réglages : le reste de la réponse ne l'intéresse pas.
const donnees = (plus: Partial<Pick<Donnees, 'message' | 'passes' | 'portee' | 'nouveautes'>> = {}) => ({ aujourdhui: AUJ, role: 'direction', message: null, passes: [], portee: PORTEE, nouveautes: [], ...plus }) as unknown as Donnees;
const lecture = (id: number, debut: string, fin: string, plus: Partial<UneLecture> = {}): UneLecture => ({ id, debut, fin, message: null, motif: 'déplacer la base', poseeLe: debut, par: 'Amira Essai', leveeLe: null, levePar: null, ...plus });
const lectures = (...lignes: UneLecture[]): Lectures => ({ titulaire: true, nomTitulaire: 'Amira Essai', maintenant: MAINTENANT, lignes });
const nouveaute = (code: string, allumees: number, ouverte = false): EtatNouveaute => ({
  code, nom: code, quoi: '…', ouverte: ouverte ? { le: MAINTENANT, par: 'Amira Essai', motif: 'prête' } : null,
  allumees: Array.from({ length: allumees }, (_, i) => ({ entreprise: `e${i}`, numero: `E-000${i}`, nom: `Client ${i}`, le: MAINTENANT, par: 'Amira Essai', motif: 'volontaire' })),
});
const etat = (d: Donnees, l: Lectures = lectures()) => { const e = etatDesMessages(d, l); return [e.ton, net(e.dit), net(e.suite)]; };

describe('ses jours, comme on les dit', () => {
  it('jusqu\'à son dernier jour compris : ce soir, demain soir, puis la date', () => {
    expect([AUJ, '2026-10-15', '2026-10-16', '2026-11-01', '2027-05-01'].map((j) => net(jusquAu(j, AUJ)))).toEqual(['jusqu\'à ce soir', 'jusqu\'à demain soir', 'jusqu\'au 16 oct.', 'jusqu\'au 1er nov.', 'jusqu\'au 01/05/2027']);
  });
  it('un mois ne s\'écrit qu\'une fois ; loin d\'aujourd\'hui, les deux jours ont leur année', () => {
    const dit = (du: string, au: string) => net(lesJours(du, au, AUJ));
    expect(dit('2026-10-03', '2026-10-10')).toBe('du 3 au 10 oct.');
    expect(dit('2026-10-01', '2026-10-04')).toBe('du 1er au 4 oct.');
    expect(dit('2026-09-28', '2026-10-03')).toBe('du 28 sept. au 3 oct.');
    expect(dit('2026-10-03', '2026-10-03')).toBe('le 3 oct.');
    // L'un est à plus de six mois, l'autre non : les deux s'écrivent pareil.
    expect(dit('2026-04-15', '2026-04-20')).toBe('du 15/04/2026 au 20/04/2026');
    expect(dit('2026-03-10', '2026-03-10')).toBe('le 10/03/2026');
  });
  it('ceux d\'un message qu\'on écrit : d\'aujourd\'hui, de demain, un seul jour', () => {
    const dit = (du: string, au: string) => net(joursAVenir(du, au, AUJ));
    expect(dit(AUJ, '2026-10-21')).toBe('d\'aujourd\'hui au 21 oct.');
    expect(dit('2026-10-15', '2026-10-21')).toBe('de demain au 21 oct.');
    expect(dit('2026-10-19', '2026-10-21')).toBe('du 19 au 21 oct.');
    expect(dit(AUJ, AUJ)).toBe('aujourd\'hui seulement');
    expect(dit('2026-10-18', '2026-10-18')).toBe('dimanche seulement');
  });
});

describe('ce que les clients lisent en ce moment', () => {
  it('rien, un message, ou un message à venir : la réponse tient en une phrase', () => {
    expect(etat(donnees())).toEqual(['calme', 'Aucun message affiché', 'Les clients n\'ont rien à lire de nous.']);
    // Dans combien d'entreprises il a été vu se lit sous le bandeau, pas ici : le même nombre ne se dit pas deux fois.
    expect(etat(donnees({ message: message() }))).toEqual(['bon', 'Un message affiché jusqu\'au 19 oct.', '']);
    expect(etat(donnees({ message: message({ au: AUJ }) }))).toEqual(['bon', 'Un message affiché jusqu\'à ce soir', '']);
    expect(etat(donnees({ message: message({ du: '2026-10-19', au: '2026-10-25' }) }))).toEqual(['calme', 'Un message prévu lundi', 'D\'ici là, les clients n\'ont rien à lire de nous.']);
  });

  it('une lecture seule du site passe devant, vingt-quatre heures avant de commencer et jusqu\'à sa fin : la page ne dit plus qu\'il se lit', () => {
    const d = donnees({ message: message() });
    expect(etat(d, lectures(lecture(1, dans(-20), dans(40))))).toEqual(['attend', 'La lecture seule passe devant le message', 'Il reparaît quand elle finit, à 12:00.']);
    expect(etat(d, lectures(lecture(1, dans(24 * 60), dans(25 * 60))))).toEqual(['attend', 'La lecture seule passe devant le message', 'Il reparaît quand elle finit, le 15 oct. à 12:20.']);
    // Une minute plus tôt, l'application n'en dit encore rien.
    expect(etat(d, lectures(lecture(1, dans(24 * 60 + 1), dans(25 * 60))))[0]).toBe('bon');
    // Levée, ou finie : elle ne passe plus devant.
    expect(etat(d, lectures(lecture(1, dans(-20), dans(40), { leveeLe: dans(-5) }), lecture(2, dans(-90), dans(0))))[0]).toBe('bon');
    // Son dernier jour finit avant elle : il ne reparaîtra pas.
    expect(etat(donnees({ message: message({ au: AUJ }) }), lectures(lecture(1, dans(-20), dans(20 * 60))))).toEqual(['attend', 'La lecture seule passe devant le message', 'Il finit avant elle : plus personne ne le lira.']);
    // Sans message, ou avant qu'il paraisse : c'est elle que les clients lisent, et c'est ce que la page dit.
    expect(etat(donnees(), lectures(lecture(1, dans(-20), dans(40))))).toEqual(['calme', 'Aucun message affiché', 'Les clients ne lisent que l\'annonce de la lecture seule, jusqu\'à 12:00.']);
    expect(etat(donnees({ message: message({ du: '2026-10-19', au: '2026-10-25' }) }), lectures(lecture(1, dans(-20), dans(40))))[2]).toBe('Les clients ne lisent que l\'annonce de la lecture seule, jusqu\'à 12:00.');
  });

  it('de deux lectures seules, celle qui court ; puis la plus proche', () => {
    const l = lectures(lecture(3, dans(600), dans(660)), lecture(2, dans(300), dans(360)), lecture(1, dans(-20), dans(40)));
    expect(lectureDevant(l)?.id).toBe(1);
    expect(lectureDevant(l, A + 50 * 60_000)?.id).toBe(2);
    expect(lectureDevant(l, A + 400 * 60_000)?.id).toBe(3);
    expect(lectureDevant(l, A + 700 * 60_000)).toBeNull();
  });

  it('une nouveauté allumée pour quelques-uns se redit en tête : elle s\'oublie ; ouverte à tous, ou pour personne, non', () => {
    expect(etat(donnees({ message: message(), nouveautes: [nouveaute('salle', 1)] }))[2]).toBe('Une nouveauté est allumée pour une entreprise.');
    expect(etat(donnees({ nouveautes: [nouveaute('salle', 2), nouveaute('banque', 0), nouveaute('devises', 3, true)] }))[2]).toBe('Les clients n\'ont rien à lire de nous. Une nouveauté est allumée pour 2 entreprises.');
    expect(etat(donnees({ nouveautes: [nouveaute('salle', 2), nouveaute('banque', 1)] }))[2]).toBe('Les clients n\'ont rien à lire de nous. 2 nouveautés sont allumées pour quelques entreprises.');
    expect([nouveaute('a', 2), nouveaute('b', 1), nouveaute('c', 0), nouveaute('d', 2, true)].map((n) => { const e = etatNouveaute(n); return `${e.ton} ${net(e.dit)}`; }))
      .toEqual(['attend Allumée pour 2 entreprises', 'attend Allumée pour une entreprise', 'calme Allumée pour personne', 'bon Ouverte à toutes les entreprises']);
  });
});

describe('le bandeau de leur application', () => {
  it('chaque sorte a dans la console le nom que l\'application lui donne', () => {
    const js = fs.readFileSync(new URL('../../web/public/plateforme/message.js', import.meta.url), 'utf8'), sortes = [...(/SORTES = .*?\(\{([^}]+)\}/.exec(js)?.[1] ?? '').matchAll(/(\w+): '([^']+)'/g)].map((x) => [x[1], x[2]]);
    expect(sortes.map((x) => x[0])).toEqual(['nouveaute', 'maintenance', 'lecture', 'lecture_prevue', 'version']);
    // « Correction importante » demande de recharger la page à un vieil écran : elle ne se pose pas d'ici, et ne s'y montre pas.
    for (const [cle, nom] of sortes.slice(0, 4)) expect(titre(`console.ecran.messages.sorte.${cle}`)).toBe(nom);
  });
});

describe('le message en cours, fait par fait', () => {
  const faits = (m: Message) => lesFaitsDuMessage(m, donnees()).map((f) => [f.cle, net(f.nom), net(f.dit), f.sous && net(f.sous)]);
  it('pour qui, depuis quand et pour combien de jours encore, où il a été vu, et caché', () => {
    expect(faits(message())).toEqual([
      ['pour', 'Pour', 'Tous les clients', undefined], ['quand', 'Affiché', 'Depuis le 12 oct.', 'Encore 5 jours'],
      ['vu', 'Vu', 'Dans 12 entreprises sur 18', undefined], ['cache', 'Caché', 'Dans 3 entreprises', 'Par « Plus tard »']]);
    // Personne ne l'a caché : rien à en dire. Le dernier jour, et la veille, se disent comme tels.
    expect(faits(message({ du: '2026-10-13', au: '2026-10-15', vus: 0, caches: 0 })).slice(1)).toEqual([['quand', 'Affiché', 'Depuis hier', 'Encore demain'], ['vu', 'Vu', 'Dans aucune entreprise encore', undefined]]);
    expect(faits(message({ du: AUJ, au: AUJ, vus: 1, caches: 1 })).slice(1)).toEqual([['quand', 'Affiché', 'Depuis aujourd\'hui', 'Dernier jour'], ['vu', 'Vu', 'Dans une entreprise sur 18', undefined], ['cache', 'Caché', 'Dans une entreprise', 'Par « Plus tard »']]);
  });
  it('un public choisi dit combien il en compte aujourd\'hui, et « sur 18 » ne se dit que de tous : qui l\'a vu n\'en est peut-être plus', () => {
    expect(faits(message({ cible: ['en_retard'], vus: 1, caches: 0 }))).toEqual([['pour', 'Pour', 'Les clients en retard de paiement', '2 entreprises aujourd\'hui'], ['quand', 'Affiché', 'Depuis le 12 oct.', 'Encore 5 jours'], ['vu', 'Vu', 'Dans une entreprise', undefined]]);
    expect(faits(message({ cible: ['lecture_seule'], vus: 3, caches: 0 }))[0]).toEqual(['pour', 'Pour', 'Les clients en lecture seule', 'Une entreprise aujourd\'hui']);
  });
  it('vu partout, ou par plus d\'entreprises qu\'il n\'en reste ; pas mesuré, rien ne s\'invente', () => {
    expect(net(vuDans(message({ vus: 18 }), PORTEE) ?? '')).toBe('dans les 18 entreprises');
    expect(net(vuDans(message({ vus: 1 }), { ...PORTEE, tous: 1 }) ?? '')).toBe('dans la seule entreprise');
    expect(net(vuDans(message({ vus: 19 }), PORTEE) ?? '')).toBe('dans 19 entreprises');
    expect(vuDans(message({ vus: null }), PORTEE)).toBeNull();
    expect(faits(message({ vus: null, caches: null })).map((f) => f[0])).toEqual(['pour', 'quand']);
  });
  it('à venir, il dit ses jours, et rien de ce qui n\'a pas encore eu lieu', () => {
    expect(faits(message({ du: '2026-10-19', au: '2026-10-25', vus: 0, caches: 0 }))).toEqual([['pour', 'Pour', 'Tous les clients', undefined], ['quand', 'Paraîtra', 'Du 19 au 25 oct.', undefined]]);
  });
});

describe('ce qu\'on leur a déjà dit', () => {
  const passe = (m: Partial<Message>, autres: Partial<Message>[] = []) => {
    const x = lesPasses(donnees({ passes: [message({ enCours: false, du: '2026-09-01', au: '2026-09-08', ...m }), ...autres.map((y, i) => message({ id: `a${i}`, ...y }))] }))[0];
    return [net(x?.quand ?? ''), x?.faits.map(net), x?.fin && net(x.fin), x?.pourquoi];
  };
  it('les jours où il s\'est vraiment affiché : retiré ou remplacé, il s\'arrête ce jour-là', () => {
    expect(passe({})).toEqual(['Du 1er au 8 sept.', ['Nouveauté', 'Pour tous les clients', 'Vu dans 12 entreprises, caché dans 3'], null, null]);
    expect(passe({ retireLe: '2026-09-03T09:00:00Z', retirePar: 'Karim Essai', retireMotif: 'une faute', vus: 1, caches: 0 })).toEqual(['Du 1er au 3 sept.', ['Nouveauté', 'Pour tous les clients', 'Vu dans une entreprise'], 'Retiré par Karim Essai', 'une faute']);
    expect(passe({ retireLe: '2026-09-01T09:00:00Z', retirePar: 'Karim Essai', remplace: true, sorte: 'maintenance', vus: 0, caches: 0 })).toEqual(['Le 1er sept.', ['Maintenance prévue', 'Pour tous les clients', 'Vu dans aucune entreprise'], 'Remplacé par le suivant', null]);
  });
  it('parti avant son premier jour, il n\'a jamais paru : ses jours sont ceux qui étaient prévus, et personne ne l\'a vu', () => {
    expect(passe({ retireLe: '2026-08-30T09:00:00Z', retirePar: 'Karim Essai', retireMotif: 'trop tôt', vus: 0, caches: 0 })).toEqual(['Prévu du 1er au 8 sept.', ['Nouveauté', 'Pour tous les clients'], 'Retiré avant de paraître, par Karim Essai', 'trop tôt']);
    expect(passe({ retireLe: '2026-08-31T09:00:00Z', retirePar: 'Karim Essai', remplace: true, vus: 0, caches: 0 })[2]).toBe('Remplacé avant de paraître');
  });
  it('qui l\'a écrit ne se dit que s\'ils sont plusieurs ; pas mesuré, « vu » se tait', () => {
    expect(passe({ vus: null, caches: null, cible: ['essai'] }, [{}])).toEqual(['Du 1er au 8 sept.', ['Nouveauté', 'Pour les clients en essai'], null, null]);
    expect(passe({}, [{ par: 'Karim Essai' }])[1]).toEqual(['Nouveauté', 'Pour tous les clients', 'Vu dans 12 entreprises, caché dans 3', 'Par Amira Essai']);
  });
});

describe('qui lirait un message', () => {
  const dit = (p: Portee) => lesPublics(p).map((x) => [x.cle, net(x.nom), x.n, x.dont]);
  it('chaque public, le retard compté dans son offre, et ce qui n\'a pas d\'échéance ; un public vide ne s\'écrit pas', () => {
    expect(dit(PORTEE)).toEqual([['essai', 'En essai', 5, false], ['essentiel', 'Abonnées Essentiel', 6, false], ['complet', 'Abonnées Complet', 4, false], ['en_retard', 'dont en retard de paiement', 2, true],
      ['lecture_seule', 'En lecture seule', 1, false], ['sans_echeance', 'Offertes, ou tenues par un cabinet', 2, false]]);
    expect(dit({ tous: 3, essai: 1, essentiel: 0, complet: 0, en_retard: 0, lecture_seule: 0 })).toEqual([['essai', 'En essai', 1, false], ['sans_echeance', 'Offertes, ou tenues par un cabinet', 2, false]]);
  });
  it('sans compter le retard deux fois, les parts font le tout, comme le serveur les compte', () => {
    type Ligne = Parameters<typeof portee>[0][number];
    const ligne = (etat_: string, offre: string | null, raison?: string) => ({ etat: { etat: etat_, ...(raison ? { raison } : {}) }, faits: { offre } }) as unknown as Ligne;
    const p = portee([ligne('essai', null), ligne('essai', 'complet'), ligne('actif', 'essentiel'), ligne('en_retard', 'essentiel'), ligne('en_retard', 'complet'), ligne('lecture_seule', 'complet'), ligne('hors', null, 'offert'),
      ligne('hors', null, 'cabinet'), ligne('hors', null, 'bac_a_sable')]);
    expect(p).toEqual({ tous: 8, essai: 2, essentiel: 2, complet: 1, en_retard: 2, lecture_seule: 1 });
    expect(lesPublics(p).filter((x) => !x.dont).reduce((n, x) => n + x.n, 0)).toBe(p.tous);
    expect([...PUBLICS]).toEqual([...PUBLICS_DU_SERVEUR]);
    expect(net(pourQui([]))).toBe('tous les clients');
    expect(net(pourQui(['essentiel', 'complet']))).toBe('les abonnés Essentiel et les abonnés Complet');
  });
});

describe('écrire, corriger, reprendre', () => {
  const neuf = brouillonDe(null, false, AUJ), b = (plus: Partial<Brouillon>): Brouillon => ({ ...neuf, texte: 'Nouveau : la liasse se prépare toute seule.', ...plus });
  it('la fenêtre part d\'une page blanche, des jours qui restent, ou de la durée d\'avant', () => {
    expect(neuf).toEqual({ sorte: 'nouveaute', texte: '', du: AUJ, au: '2026-10-21', cible: 'tous' });
    const m = message({ sorte: 'maintenance', cible: ['complet'] });
    expect(brouillonDe(m, true, AUJ)).toEqual({ sorte: 'maintenance', texte: m.texte, du: AUJ, au: '2026-10-19', cible: 'complet' });
    expect(brouillonDe(message({ du: '2026-10-19', au: '2026-10-25' }), true, AUJ)).toMatchObject({ du: '2026-10-19', au: '2026-10-25', cible: 'tous' });
    // Repris, il garde sa durée (sept jours), dès aujourd'hui.
    expect(brouillonDe(message({ du: '2026-09-01', au: '2026-09-04' }), false, AUJ)).toMatchObject({ du: AUJ, au: '2026-10-17' });
  });
  it('déplacer son premier jour emmène le dernier ; une date effacée ne dérange rien', () => {
    expect(premierJour(b({}), '2026-11-02')).toMatchObject({ du: '2026-11-02', au: '2026-11-09' });
    expect(premierJour(b({}), '')).toMatchObject({ du: '', au: '2026-10-21' });
    expect(premierJour(b({ du: '' }), '2026-11-02')).toMatchObject({ du: '2026-11-02', au: '2026-10-21' });
  });
  it('ce qui manque se dit, avec son champ', () => {
    const non = (x: Partial<Brouillon>) => { const r = refusDuMessage(b(x), AUJ); return r && [r.champ, net(r.motif)]; };
    expect(non({})).toBeNull();
    expect(non({ texte: ' court   ' })).toEqual(['texte', 'Le message tient en dix à deux cent quarante caractères.']);
    expect(non({ texte: 'x'.repeat(241) })?.[0]).toBe('texte');
    expect(non({ texte: 'Regarde <ici>, dans Ventes.' })).toEqual(['texte', 'Le message s\'écrit sans les signes < ni >.']);
    expect(non({ du: '2026-10-13' })).toEqual(['du', 'Le message paraît au plus tôt aujourd\'hui.']);
    expect(non({ du: '' })?.[0]).toBe('du');
    expect(non({ au: '2026-10-13' })).toEqual(['au', 'Son dernier jour ne vient pas avant le premier.']);
    expect(non({ au: plusJours(AUJ, 30) })).toBeNull();
    expect(non({ au: plusJours(AUJ, 31) })).toEqual(['au', 'Un message s\'affiche trente jours au plus : on le repose s\'il le faut.']);
    expect(non({ au: AUJ })).toBeNull();
  });
  it('ce qui va se passer : chez combien d\'entreprises et quels jours d\'abord, puis ce que devient celui d\'avant', () => {
    const dit = (x: Partial<Brouillon>, d = donnees(), l: Lectures | null = lectures()) => ceQuiVaSePasser(b(x), d, l).map(net);
    const CACHE = 'Chacun peut le cacher par « Plus tard » ; tu verras dans combien d\'entreprises, jamais par qui.';
    expect(dit({})).toEqual(['Il s\'affiche en haut de l\'application de 18 entreprises, d\'aujourd\'hui au 21 oct.', CACHE]);
    expect(dit({ cible: 'lecture_seule', au: AUJ })).toEqual(['Il s\'affiche en haut de l\'application d\'une entreprise, aujourd\'hui seulement.', 'Une entreprise qui change d\'état le voit, ou cesse de le voir, le jour même.', CACHE]);
    expect(dit({ cible: 'essai' }, donnees({ portee: { ...PORTEE, essai: 0 } }))[0]).toBe('Aucune entreprise n\'est de ce public aujourd\'hui ; il s\'affiche chez celles qui y entrent, d\'aujourd\'hui au 21 oct.');
    // Celui qui s'affiche s'arrête tout de suite, même quand le nouveau ne paraît que plus tard : les jours sans message se disent.
    expect(dit({}, donnees({ message: message() }))[1]).toBe('Celui qui s\'affiche s\'arrête tout de suite ; qui l\'avait caché verra le nouveau.');
    expect(dit({ du: '2026-10-19', au: '2026-10-21' }, donnees({ message: message() }))[1]).toBe('Celui qui s\'affiche s\'arrête tout de suite : d\'ici lundi, les clients n\'ont plus rien à lire.');
    expect(dit({ du: '2026-11-02', au: '2026-11-05' }, donnees({ message: message() }))[1]).toBe('Celui qui s\'affiche s\'arrête tout de suite : d\'ici au 2 novembre, les clients n\'ont plus rien à lire.');
    expect(dit({}, donnees({ message: message({ du: '2026-10-19', au: '2026-10-25' }) }))[1]).toBe('Celui qui était prévu lundi ne paraîtra pas.');
    // Sans jours lisibles, rien ne se promet.
    expect(dit({ du: '' }, donnees({ message: message() }))).toEqual(['Choisis son premier et son dernier jour.', 'Celui qui s\'affiche s\'arrête tout de suite ; qui l\'avait caché verra le nouveau.', CACHE]);
    expect(dit({ sorte: 'maintenance' })[1]).toBe('La page d\'état ne l\'annonce pas : une maintenance s\'y prépare à part, dans « Incidents ».');
  });
  it('une lecture seule qui passera devant se dit avant le geste, le jour où il paraît', () => {
    const dit = (x: Partial<Brouillon>, l: Lectures | null) => ceQuiVaSePasser(b(x), donnees(), l).map(net).filter((y) => y.startsWith('L\'annonce'));
    expect(dit({}, lectures(lecture(1, dans(600), dans(660))))).toEqual(['L\'annonce de la lecture seule passe devant lui jusqu\'à 22:20.']);
    expect(dit({ au: AUJ }, lectures(lecture(1, dans(600), dans(900))))).toEqual(['L\'annonce de la lecture seule passe devant lui tout du long : personne ne le lira.']);
    // Prévu dimanche : c'est à minuit, ce jour-là, qu'elle est devant ou non.
    const samedi = lecture(1, '2026-10-17T21:00:00Z', '2026-10-17T22:00:00Z'), nuit = lecture(2, '2026-10-17T21:00:00Z', '2026-10-18T01:00:00Z');
    expect(dit({ du: '2026-10-18', au: '2026-10-20' }, lectures(samedi))).toEqual([]);
    expect(dit({ du: '2026-10-18', au: '2026-10-20' }, lectures(nuit))).toEqual(['L\'annonce de la lecture seule passe devant lui jusqu\'au 18 oct. à 02:00.']);
    expect(dit({}, null)).toEqual([]);
  });
});
