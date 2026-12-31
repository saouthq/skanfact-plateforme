// « Travaux et envois », ce que la page dit avant de dessiner (web/console/src/travaux.ts ; docs/console.md § 1.390.523) : l'état en une phrase, ce qui est à
// débloquer et par qui, chez qui ça part, et les treize tâches du serveur, leurs comptes en mots.
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import { TOURS } from '../../serveur/console/travaux.ts';
import {
  aDebloquer, etatDesTravaux, lesPartenaires, lesTaches, tachesEnMots, unEnvoi,
  type ARegarder, type EtatTour, type Partenaire, type Pause, type Travaux,
} from '../../web/console/src/travaux.ts';

const net = (t: string) => t.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const AUJ = '2026-10-14';
// 10:00 à Tunis s'écrit 09:00 en temps universel.
const a = (heure: string, jour = AUJ) => new Date(`${jour}T${heure}:00+01:00`).toISOString();
const BRANCHES = { ttn: true, courriel: true, signature: true, sms: true, paiements: true, lecture: true, facture: true };
const tour = (nom: string, compte: Record<string, number> = {}, x: { etat?: EtatTour; le?: string; echec?: string } = {}): Travaux['tours'][number] => {
  const o = TOURS.find((t) => t.nom === nom);
  return { nom, pasMs: o?.pasMs ?? 0, branche: o?.branche ?? null, etat: x.etat ?? 'bon', tour: { le: x.le ?? a('09:59'), dureeMs: 20, ok: x.etat !== 'echec', compte, echecLe: null, echec: x.echec ?? null } };
};
const jours = (n: number, refus = 0) => Array.from({ length: 14 }, (_, k) => ({ jour: `2026-10-${String(k + 1).padStart(2, '0')}`, n, bons: n - refus, refus: k === 13 ? refus : 0 }));
const heures = (n: number) => Array.from({ length: 24 }, (_, k) => ({ heure: new Date(Date.parse(a('10:00')) - (23 - k) * 3_600_000).toISOString(), n, bons: n, refus: 0 }));
const NOMS: Partenaire[] = ['ttn', 'signature', 'sms', 'paiements', 'relances', 'courriel'];
const PAUSE: Pause = { id: 'p', partenaire: 'ttn', le: a('09:00'), jusquAu: a('13:00'), motif: 'maintenance', par: 'Amira', leveeLe: null, enCours: true };
const page = (x: Partial<Travaux> = {}): Travaux => ({
  maintenant: a('10:00'), aujourdhui: AUJ, tours: TOURS.map((t) => tour(t.nom)), partenaires: NOMS.map((nom) => ({ nom, jours: jours(nom === 'ttn' ? 4 : 0), heures: heures(1) })),
  ttn: { enFile: 0, medianeS: 38 }, pauses: [], enPanne: { n: 0, depuis: null, heures: 4 }, aRegarder: [], branches: BRANCHES, ...x,
});
const envoi = (x: Partial<ARegarder> = {}): ARegarder => ({ sorte: 'ttn', cle: 'C93D15FE', entreprise: { id: 'e1', nom: 'Quincaillerie du Port' }, statut: 'a_envoyer', essais: 2, prochain: a('10:05'), deposeLe: null, depuis: a('09:50'), pieces: null,
  attente: 'seul', motifCle: 'ttn.injoignable', motifTexte: null, ...x });
const REFUSEE = envoi({ cle: '9DA557DC', statut: 'refusee', attente: 'entreprise', motifCle: 'ttn.refusee', prochain: null });
const etat = (x: Partial<Travaux> = {}) => { const e = etatDesTravaux(page(x)); return [e.ton, net(e.dit), net(e.suite)]; };

describe('les tâches du serveur', () => {
  const dite = (nom: string, compte: Record<string, number> = {}, x: Parameters<typeof tour>[2] = {}) => { const t = lesTaches(page({ tours: [tour(nom, compte, x)] }))[0]; return [t?.ton, net(t?.dit ?? '')]; };
  it('chacune a son nom, ce que son arrêt empêche et son rythme, écrits ; aucune clé ne se montre', () => {
    const l = lesTaches(page());
    expect(l).toHaveLength(TOURS.length);
    for (const t of l) expect([t.nom, t.titre, t.effet, t.dit].join(' | ')).not.toMatch(/console\.ecran/);
    expect(new Set(l.map((t) => t.titre)).size).toBe(TOURS.length);
    expect(l.every((t) => /\.$/.test(t.effet))).toBe(true);
    expect([l.find((t) => t.nom === 'facteur')?.rythme, l.find((t) => t.nom === 'liens')?.rythme]).toEqual(['chaque minute', 'chaque heure']);
  });

  it('ce qu\'elle a compté se dit en mots, et seulement ce qui n\'est pas nul ; rien, « rien à faire »', () => {
    expect(dite('facteur', { avancees: 2 })).toEqual(['bon', 'Passée aujourd\'hui, 09:59 : 2 factures ont avancé']);
    expect(dite('contrats', { contrats: 4, emises: 3, refusees: 1 }, { etat: 'refus' })).toEqual(['attend', 'Passée aujourd\'hui, 09:59 : 3 factures émises, une refusée']);
    expect(dite('chaines', { chaines: 12, maillons: 1486, cassees: 0, contenus: 3, pieces: 61, contenusCasses: 0 })).toEqual(['bon', 'Passée aujourd\'hui, 09:59 : 1 486 empreintes relues, 61 pièces recomparées']);
    expect(dite('liens', { fichiers: 0, brouillons: 0 })).toEqual(['bon', 'Passée aujourd\'hui, 09:59 : rien à faire']);
    // Mesurer le service n'a rien à compter : pas de « rien à faire » pour une tâche qui vient de le faire.
    expect(dite('mesureur')).toEqual(['bon', 'Passée aujourd\'hui, 09:59']);
    // Un compte que la page ne connaît pas ne s'affiche jamais sous son nom de programme.
    expect(dite('facteur', { enPanne: 6 })).toEqual(['bon', 'Passée aujourd\'hui, 09:59 : rien à faire']);
  });

  it('arrêtée, en échec, ou une chaîne cassée : grave ; pas branchée ou jamais vue : ni verte ni rouge', () => {
    expect(dite('facteur', {}, { etat: 'arrete', le: a('08:10') })).toEqual(['mal', 'Arrêtée : vue pour la dernière fois aujourd\'hui, 08:10']);
    expect(dite('contrats', {}, { etat: 'echec', echec: 'ECONNREFUSED' })).toEqual(['mal', 'Son dernier passage a échoué, aujourd\'hui, 09:59 (ECONNREFUSED)']);
    expect(dite('chaines', { cassees: 1, maillons: 40 }, { etat: 'casse' })).toEqual(['mal', 'Passée aujourd\'hui, 09:59 : une chaîne cassée, 40 empreintes relues']);
    // Elle tourne et elle a trouvé : l'effet dit ce qu'elle a trouvé, pas ce que son arrêt empêcherait.
    expect(net(lesTaches(page({ tours: [tour('chaines', { cassees: 1 }, { etat: 'casse' })] }))[0]?.effet ?? '')).toBe('Une pièce ne correspond plus à son empreinte : elle a pu changer après coup.');
    const sans = page({ tours: [{ ...tour('facteur'), etat: 'arrete' }, { ...tour('liens'), etat: 'jamais', tour: null }], branches: { ...BRANCHES, ttn: false } });
    expect(lesTaches(sans).map((t) => [t.nom, t.ton, net(t.dit)])).toEqual([['facteur', 'calme', 'Aucun accès à la TTN sur ce serveur : elle ne tourne pas'],
      ['liens', 'calme', 'Pas encore de trace : elle n\'est pas passée depuis le démarrage de cette version']]);
  });

  it('ce qui ne va pas d\'abord ; combien tournent, parmi celles que ce serveur fait tourner', () => {
    const l = lesTaches(page({ tours: TOURS.map((t) => (t.nom === 'mesureur' ? tour('mesureur', {}, { etat: 'arrete' }) : t.nom === 'contrats' ? tour('contrats', { refusees: 1 }, { etat: 'refus' }) : tour(t.nom))), branches: { ...BRANCHES, lecture: false } }));
    expect([l[0]?.nom, l[1]?.nom, l.at(-1)?.nom]).toEqual(['mesureur', 'contrats', 'lecteur']);
    expect(net(tachesEnMots(l))).toBe('10 tâches tournent sur 12');
    expect(net(tachesEnMots(lesTaches(page({ branches: { ...BRANCHES, lecture: false } }))))).toBe('12 tâches, toutes tournent');
    expect(net(tachesEnMots(lesTaches(page({ tours: [{ ...tour('liens'), etat: 'jamais', tour: null }] }))))).toBe('Aucune ne tourne');
  });
});

describe('à débloquer', () => {
  const dit = (r: ARegarder, x: Partial<Travaux> = {}) => { const e = unEnvoi(r, page(x)); return [e.ton, e.statut, net(e.ou), net(e.suite), e.geste]; };
  it('chaque envoi dit son état, sa cause et sa suite, chacune une fois ; et le geste de celui qui peut bouger', () => {
    expect(dit(envoi())).toEqual(['attend', 'En attente', 'La TTN ne répondait pas au dernier essai.', 'Prochain essai aujourd\'hui, 10:05.', 'reprendre']);
    expect(dit(REFUSEE)).toEqual(['mal', 'Refusée', 'La TTN a refusé la pièce.', 'À corriger par l\'entreprise, puis renvoyer de chez elle.', 'prevenir']);
    // Pas encore déposée, et c'est son compte qui bloque : « retenue », pas « en attente ».
    expect(dit(envoi({ attente: 'entreprise', motifCle: 'ttn.compte_refuse' }))).toEqual(['attend', 'Retenue', 'La TTN refuse le compte de l\'entreprise : son mot de passe a sans doute changé.',
      'Elle attend que l\'entreprise pose son compte El Fatoora de nouveau.', 'prevenir']);
    expect(dit(envoi({ sorte: 'signature', statut: 'echouee', attente: 'entreprise', motifCle: null, prochain: null })).slice(0, 4)).toEqual(['mal', 'Échouée', 'La signature n\'a pas abouti.', 'L\'entreprise redemande un code.']);
    // Un motif que la console ne connaît pas se lit tel que le serveur l'écrit (la direction) ; sans texte, l'état de l'envoi.
    expect(dit(envoi({ motifCle: 'ttn.nouveau', motifTexte: 'La TTN demande autre chose.' }))[2]).toBe('La TTN demande autre chose.');
    expect(dit(envoi({ motifCle: 'ttn.nouveau' }))[2]).toBe('Pas encore déposée : le dernier essai n\'a pas abouti.');
  });

  it('la technique ne prévient personne : elle ne sait pas de qui il s\'agit ; pendant une pause, rien ne se reprend', () => {
    expect(dit({ ...REFUSEE, entreprise: null })[4]).toBeNull();
    expect(dit({ ...envoi(), entreprise: null })[4]).toBe('reprendre');
    expect(dit(envoi(), { pauses: [PAUSE] }).slice(3)).toEqual(['Il attend la fin de la pause, jusqu\'à 13:00.', null]);
    // Son heure est passée : il part au prochain tour, il n'y a rien à presser.
    expect(dit(envoi({ prochain: a('09:59') }))[4]).toBeNull();
  });

  it('ce qui arrête tout d\'abord, puis les envois rangés par qui doit bouger ; une panne voulue n\'en est pas une', () => {
    const enPanne = { n: 3, depuis: a('05:00'), heures: 4 };
    const b = aDebloquer(page({ tours: [tour('facteur', {}, { etat: 'arrete' }), tour('contrats', { refusees: 1 }, { etat: 'refus' })], enPanne, aRegarder: [REFUSEE, envoi(), envoi({ cle: 'AA' })] }));
    // Une tâche, la TTN qui n'y arrive plus, un envoi que l'entreprise seule peut corriger ; les deux qui repartent tout seuls n'attendent personne.
    expect([b.taches.map((t) => t.nom), b.entreprise.map((e) => e.r.cle), b.seuls.map((e) => e.r.cle), b.n]).toEqual([['facteur'], ['9DA557DC'], ['C93D15FE', 'AA'], 3]);
    expect([aDebloquer(page({ aRegarder: [envoi()] })).n, aDebloquer(page({ aRegarder: [envoi()], pauses: [PAUSE], enPanne })).n]).toEqual([0, 0]);
    expect([net(b.panne?.dit ?? ''), net(b.panne?.suite ?? '')]).toEqual(['3 envois n\'arrivent pas à la TTN depuis plus de 4 heures',
      'Le plus ancien attend depuis aujourd\'hui, 05:00. SkanFact continue d\'essayer ; regarde si la TTN est en panne chez elle, et préviens les clients s\'il le faut.']);
    expect(aDebloquer(page({ enPanne, pauses: [PAUSE] })).panne).toBeNull();
    // Une pause finie ne tait plus rien.
    expect(aDebloquer(page({ enPanne, pauses: [{ ...PAUSE, jusquAu: a('09:30') }] })).panne).not.toBeNull();
  });
});

describe('l\'état en une phrase', () => {
  it('tout part, et combien depuis minuit ; ou combien de choses à débloquer, et de quoi c\'est fait', () => {
    expect(etat()).toEqual(['bon', 'Tout part', '4 envois depuis minuit, aucun refusé.']);
    expect(etat({ partenaires: [{ nom: 'courriel', jours: jours(1284, 1), heures: heures(0) }] })[2]).toBe('1 284 envois depuis minuit, un refusé.');
    expect(etat({ partenaires: [] })[2]).toBe('Aucun envoi depuis minuit.');
    // Une relance part par e-mail : elle est déjà dans les e-mails, elle ne se compte pas deux fois.
    expect(etat({ partenaires: [{ nom: 'relances', jours: jours(3), heures: heures(0) }, { nom: 'courriel', jours: jours(5, 1), heures: heures(0) }, { nom: 'sms', jours: jours(2), heures: heures(0) }] })[2]).toBe('7 envois depuis minuit, un refusé.');
    expect(etat({ aRegarder: [REFUSEE, envoi()] })).toEqual(['attend', 'Une chose à débloquer', 'Un envoi attend l\'entreprise ; un envoi repart tout seul.']);
    expect(etat({ aRegarder: [REFUSEE], tours: [tour('facteur', {}, { etat: 'arrete' }), tour('relances', {}, { etat: 'echec' })] })).toEqual(['mal', '3 choses à débloquer', '2 tâches du serveur ne vont pas, un envoi attend l\'entreprise.']);
    // Ce qui repart tout seul n'attend personne : ni alarme, ni « tout part ».
    expect(etat({ aRegarder: [envoi()] })).toEqual(['bon', 'Rien à débloquer', 'Un envoi n\'a pas encore abouti : il repart tout seul.']);
    expect(etat({ aRegarder: [envoi(), envoi({ cle: 'AA' })] })[2]).toBe('2 envois n\'ont pas encore abouti : ils repartent tout seuls.');
    // La TTN ne prend plus rien depuis des heures : c'est grave, même si chaque envoi repart tout seul ; elle les a déjà nommés.
    expect(etat({ aRegarder: [envoi()], enPanne: { n: 1, depuis: a('05:00'), heures: 4 } })).toEqual(['mal', 'Une chose à débloquer', 'Des factures n\'arrivent plus à la TTN.']);
  });
  it('en pause, elle le dit ; et sans aucune trace, jamais « tout part »', () => {
    // Le partenaire se nomme : « En pause » tout court se lirait comme la page elle-même, dont le bouton « Pause » est juste à côté.
    expect(etat({ pauses: [PAUSE] })).toEqual(['attend', 'La TTN est en pause', 'Jusqu\'à 13:00 ; ce qui attend repart tout seul après.']);
    const RELANCES: Pause = { ...PAUSE, id: 'r', partenaire: 'relances' };
    expect([etat({ pauses: [RELANCES] })[1], etat({ pauses: [RELANCES, PAUSE] }).slice(1)]).toEqual(['Les relances d\'abonnement sont en pause',
      ['La TTN et les relances d\'abonnement sont en pause', 'Ce qui attend repart tout seul à la fin de chaque pause.']]);
    // Un envoi qui attend la fin de la pause ne la cache pas ; ce que l'entreprise doit corriger passe devant, et la pause se dit à la suite.
    expect(etat({ pauses: [PAUSE], aRegarder: [envoi()] })[1]).toBe('La TTN est en pause');
    expect(etat({ pauses: [PAUSE], aRegarder: [REFUSEE, envoi()] })).toEqual(['attend', 'Une chose à débloquer', 'Un envoi attend l\'entreprise ; la TTN est en pause.']);
    expect(etat({ tours: TOURS.map((t) => ({ ...tour(t.nom), etat: 'jamais' as const, tour: null })) })).toEqual(['calme', 'Non mesuré', 'Aucune tâche de ce serveur n\'a encore laissé de trace : on ne peut pas dire que tout part.']);
  });
});

describe('chez qui ça part', () => {
  it('une ligne par partenaire que ce serveur emploie ; les autres se nomment ensemble, jamais à zéro ni « bien »', () => {
    const { lignes, sans } = lesPartenaires(page({ branches: { ...BRANCHES, signature: false, sms: false, courriel: false } }), 'jours');
    expect(lignes.map((l) => [l.id, l.ton, net(l.etat), l.n, l.unite, net(l.total), l.refus])).toEqual([
      ['ttn', 'bon', 'Rien à signaler', 4, 'factures', '56 en 14 jours', null], ['paiements', 'bon', 'Rien à signaler', 0, 'paiement', '0 en 14 jours', null]]);
    // Les relances partent par le relais d'e-mails : sans lui, elles non plus.
    expect(sans).toEqual(['la signature', 'les SMS', 'les relances d\'abonnement', 'les e-mails']);
    expect([net(lignes[0]?.reponse ?? ''), lignes[1]?.reponse]).toEqual(['elle répond en 38 s, le plus souvent', null]);
  });
  it('débranché mais encore attendu, ou en pause, ou avec des envois bloqués : la ligne reste, et le dit', () => {
    const l = (x: Partial<Travaux>) => lesPartenaires(page(x), 'jours').lignes[0];
    expect([l({ branches: { ...BRANCHES, ttn: false }, aRegarder: [envoi()] })].map((p) => [p?.id, p?.ton, net(p?.etat ?? ''), p?.reponse])).toEqual([['ttn', 'calme', 'Pas branché', null]]);
    // Débranché, rien de parti en quatorze jours, et une signature qui attend : sans sa ligne, on ne saurait pas chez qui.
    const signature = lesPartenaires(page({ branches: { ...BRANCHES, signature: false }, aRegarder: [envoi({ sorte: 'signature', statut: 'echouee', attente: 'entreprise', motifCle: null, prochain: null })] }), 'jours');
    expect([signature.lignes.find((x) => x.id === 'signature')?.ton, signature.sans]).toEqual(['calme', []]);
    expect([l({ pauses: [PAUSE], aRegarder: [envoi()] })].map((p) => [p?.ton, net(p?.etat ?? ''), p?.pause?.par])).toEqual([['attend', 'En pause jusqu\'à 13:00', 'Amira']]);
    // Le même compte qu'en tête : ce qui attend l'entreprise, ce qui repart tout seul, ce que la TTN ne prend plus.
    expect([l({ aRegarder: [envoi(), REFUSEE] }), l({ aRegarder: [envoi()] }), l({ aRegarder: [envoi(), REFUSEE], enPanne: { n: 3, depuis: a('05:00'), heures: 4 } })].map((p) => [p?.ton, net(p?.etat ?? '')]))
      .toEqual([['attend', 'Un à débloquer'], ['bon', 'Un envoi repart tout seul'], ['mal', '3 envois en panne']]);
    // En panne, « elle répond en 38 s » serait faux.
    expect([l({ aRegarder: [envoi()] })?.reponse === null, l({ aRegarder: [envoi()], enPanne: { n: 1, depuis: a('05:00'), heures: 4 } })?.reponse]).toEqual([false, null]);
    // Une pause garde sa ligne, même chez un partenaire débranché où rien n'est parti : c'est d'ici qu'on la lève.
    expect(lesPartenaires(page({ branches: { ...BRANCHES, courriel: false }, pauses: [{ ...PAUSE, partenaire: 'relances' }] }), 'jours').lignes.find((x) => x.id === 'relances')?.pause?.id).toBe('p');
  });
  it('vingt-quatre heures au lieu de quatorze jours : les barres, le total et les refus changent, le nombre du jour reste', () => {
    const p = (vue: 'jours' | 'heures') => lesPartenaires(page({ partenaires: [{ nom: 'ttn', jours: jours(4, 2), heures: heures(1) }] }), vue).lignes[0];
    expect((['jours', 'heures'] as const).map((v) => { const x = p(v); return [x?.barres.length, net(x?.total ?? ''), x?.refus === null ? null : net(x?.refus ?? ''), x?.n]; })).toEqual([[14, '56 en 14 jours', '2 refusés', 4], [24, '24 en 24 heures', null, 4]]);
  });
});
