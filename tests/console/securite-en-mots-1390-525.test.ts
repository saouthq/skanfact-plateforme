// « Sécurité », ce que la page dit avant de dessiner (web/console/src/securite.ts ; docs/console.md C26, C53, C66, C67 et § 1.390.525) : ce qui attend quelqu'un
// et dans quel ordre, qui entre et qui se fait refuser, les pièces scellées, les secrets, l'équipe et le certificat.
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import { CERTIFICAT_ALERTE_J, CERTIFICAT_GRAVE_J } from '../../exploitation/veille.ts';
import {
  CERTIFICAT_JOURS, etatDeSecurite, laPreuve, leCertificat, lesConnexions, lesPassages, lesRegards, unSecret, uneCassee, unMembre,
  type ARegarder, type Chaines, type Membre, type Secret, type Securite,
} from '../../web/console/src/securite.ts';

const net = (t: string) => t.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
// 11:20 à Tunis.
const AUJ = '2026-10-14', MAINTENANT = '2026-10-14T10:20:00.000Z', CE_MATIN = '2026-10-14T07:28:00.000Z', HIER = '2026-10-13T18:05:00.000Z';
const chaines = (plus: Partial<Chaines> = {}): Chaines => ({
  etat: 'bonne', pasMs: 3_600_000, parLot: 200, contenusParLot: 50, dernier: { le: CE_MATIN, chaines: 148, maillons: 12_480, cassees: 0, dureeMs: 2100 },
  total: 148, maillons: 12_480, jamais: 0, plusAncien: CE_MATIN, nCassees: 0, cassees: [], jours: [],
  contenu: { dernier: { le: CE_MATIN, chaines: 50, pieces: 4210, cassees: 0, dureeMs: 9000 }, jamais: 0, plusAncien: CE_MATIN, nCassees: 0, nonRelues: 0, enAttente: 0 },
  demande: null, incident: null, ...plus,
});
const secret = (id: string, plus: Partial<Secret>): Secret => ({
  id, nom: `Clé ${id}`, role: 'ce qui s\'arrête', ou: 'le coffre', renouveleLe: '2026-01-14', expireLe: null, rotationJours: null, noteLe: HIER, notePar: 'Anis', echeance: null, jours: null, etat: 'sans_echeance', ...plus,
});
const code = (id: string, plus: Partial<ARegarder> = {}): ARegarder => ({
  sorte: 'code', id, le: CE_MATIN, erreurs: 4, qui: 'Mehdi Gharbi', adresse: 'mehdi@exemple.tn', role: null, resolu: false, console: false, jusquAu: null, connu: null, appareil: { type: 'navigateur', nouveau: true }, ...plus,
});
const attente = (id: string, plus: Partial<ARegarder> = {}): ARegarder => ({ ...code(id), sorte: 'attente', erreurs: 7, qui: 'Karim Hamdi', adresse: 'karim@exemple.tn', resolu: null, jusquAu: '2026-10-14T10:35:00.000Z', connu: true, appareil: null, ...plus });
const page = (plus: Partial<Securite> = {}): Securite => ({
  maintenant: MAINTENANT, aujourdhui: AUJ, role: 'direction', heures: [{ heure: CE_MATIN, reussies: 40, codesFaux: 1 }, { heure: MAINTENANT, reussies: 3, codesFaux: 0 }], motsDePasseFaux: 0, freines: 0,
  aRegarder: [], equipe: [], regles: [], cles: [], certificat: { expire: '2026-12-24', jours: 71 }, chaines: chaines(), adresses: { vues: [], bloquees: [], finies: [] }, secrets: [], ...plus,
});
const etat = (d: Securite) => { const e = etatDeSecurite(d); return [e.ton, net(e.dit), net(e.suite)]; };
const lignes = (d: Securite) => lesRegards(d).map((r) => [r.sorte, r.ton, net(r.personne ? `${r.personne} : ${r.nom}` : r.nom), r.geste?.sorte ?? null]);

describe('la sécurité, en mots', () => {
  it('rien à regarder : vert seulement quand les empreintes ont été relues ; un compte en attente, un client entré après des codes faux et une adresse qui frappe ne demandent personne', () => {
    expect(etat(page())).toEqual(['bon', 'Rien à regarder', '43 connexions en vingt-quatre heures ; empreintes intactes, relues aujourd\'hui, 08:28.']);
    expect(etat(page({ aRegarder: [attente('a'), code('c', { resolu: true })], motsDePasseFaux: 3, adresses: { vues: [{ adresse: '192.0.2.4', echecs: 300, freins: 40, derniere: CE_MATIN, bloquee: null }], bloquees: [], finies: [] } }))[1]).toBe('Rien à regarder');
    expect(etat(page({ chaines: chaines({ etat: 'jamais', dernier: null }) }))).toEqual(['calme', 'Rien à regarder', 'Les empreintes n\'ont pas encore été relues : on ne sait pas encore si rien n\'a changé.']);
    expect(etat(page({ heures: [{ heure: CE_MATIN, reussies: 1, codesFaux: 0 }] }))[2]).toMatch(/^Une connexion en vingt-quatre heures ;/);
  });

  it('ce qui attend quelqu\'un, le plus grave d\'abord, et sa phrase les compte par sorte', () => {
    const d = page({
      chaines: chaines({ etat: 'casse', nCassees: 2, cassees: [{ sorte: 'serie', quoi: 'contenu', rang: 8, motif: 'modifiee', le: CE_MATIN, entreprise: null }] }),
      aRegarder: [code('c1', { qui: 'Nour', role: 'support', console: true, resolu: true, erreurs: 3 }), code('c2')],
      secrets: [secret('s1', { etat: 'bientot', echeance: '2026-10-26', jours: 12, rotationJours: 365 }), secret('s2', { etat: 'en_retard', expireLe: '2026-10-11', echeance: '2026-10-11', jours: -3 }), secret('s3', { etat: 'a_jour', echeance: '2027-10-01', jours: 352 })],
    });
    expect(lignes(d)).toEqual([
      ['chaine', 'mal', '2 chaînes d\'empreintes sont cassées', 'incident'],
      ['code', 'mal', 'Mehdi Gharbi : 4 codes faux de suite, après un bon mot de passe', 'compte'],
      ['secret', 'mal', 'Clé s2 : expiré depuis 3 jours', 'secret'],
      ['secret', 'attend', 'Clé s1 : à renouveler dans 12 jours', 'secret'],
      ['entree', 'attend', 'Nour : connexion réussie après 3 codes faux', 'equipe'],
    ]);
    // Deux chaînes cassées tiennent sur une ligne ; la phrase, elle, les compte toutes les deux.
    expect(etat(d)).toEqual(['mal', '5 choses à regarder', '2 chaînes d\'empreintes cassées, un mot de passe peut-être connu d\'un autre, 2 secrets à renouveler, une connexion à confirmer.']);
    expect(etat(page({ secrets: [secret('s1', { etat: 'bientot', echeance: AUJ, jours: 0, rotationJours: 90 })] }))).toEqual(['attend', 'Une chose à regarder', 'Un secret à renouveler.']);
    // « Urgent » ne se dit que de ce qui l'est ; le reste garde ses faits.
    expect(lesRegards(d).map((r) => r.etat)).toEqual(['Urgent', 'Urgent', 'Urgent', null, null]);
    expect(lesRegards(d)[4]?.faits.map(net)).toEqual(['Support, à la console', 'Aujourd\'hui, 08:28', 'Un navigateur, appareil jamais vu']);
    expect(lesRegards(d)[2]?.donnees).toEqual(['ce qui s\'arrête', 'le coffre']);
  });

  it('une chaîne cassée mène à son incident : celui qu\'on ouvre sur sa fiche, ou celui qui l\'est déjà', () => {
    const casse = { etat: 'casse' as const, nCassees: 1, cassees: [{ sorte: 'livres', quoi: 'liens' as const, rang: 3, motif: 'x', le: CE_MATIN, entreprise: null }] };
    expect(lesRegards(page({ chaines: chaines(casse) }))[0]).toMatchObject({ geste: { sorte: 'incident', fiche: 'empreinte', ouvert: null }, faits: [expect.stringMatching(/^Vue aujourd'hui/)] });
    const suivi = lesRegards(page({ chaines: chaines({ ...casse, incident: { id: 'i1', ref: 'INC-2026-004' } }) }))[0];
    expect([net(suivi?.dit ?? ''), suivi?.geste]).toEqual(['L\'incident INC-2026-004 est ouvert sur cette rupture : suis sa fiche réflexe, et note chaque point.', { sorte: 'incident', fiche: 'empreinte', ouvert: { id: 'i1', ref: 'INC-2026-004' } }]);
  });

  it('la technique ne voit pas de quel client il s\'agit : la phrase dit à qui le dire, et aucun bouton ne mène à une page fermée pour elle', () => {
    const d = (role: Securite['role']) => page({ role, aRegarder: [code('c1', { qui: role === 'direction' ? 'Mehdi' : null, adresse: role === 'direction' ? 'mehdi@exemple.tn' : 'm…@exemple.tn' }), code('c2', { qui: 'Nour', role: 'support' })] });
    expect(lesRegards(d('technique')).map((r) => [net(r.personne ?? ''), net(r.dit).slice(39, 61), r.geste])).toEqual([
      ['m…@exemple.tn', 'Quelqu\'un connaît peut', null],
      ['Nour', 'Si ce n\'était pas cett', null],
    ]);
    expect(net(lesRegards(d('technique'))[0]?.dit ?? '')).toMatch(/dis-le à la direction, elle seule voit de qui il s'agit\.$/);
    expect(lesRegards(d('direction')).map((r) => r.geste)).toEqual([{ sorte: 'compte', q: 'mehdi@exemple.tn' }, { sorte: 'equipe' }]);
  });

  it('le certificat : à moins de trente jours il mène à son alerte, à moins de sept à un incident, aux mêmes jours que la veille ; non lu, il ne dit rien', () => {
    const c = (jours: number | null, expire = '2026-10-14') => lignes(page({ certificat: { expire, jours } }));
    expect(c(30, '2026-11-13')).toEqual([]);
    expect(c(29, '2026-11-12')).toEqual([['certificat', 'attend', 'Le certificat https expire dans 29 jours', 'alerte']]);
    expect(c(7, '2026-10-21')).toEqual([['certificat', 'attend', 'Le certificat https expire dans 7 jours', 'alerte']]);
    expect(c(6, '2026-10-20')).toEqual([['certificat', 'mal', 'Le certificat https expire dans 6 jours', 'incident']]);
    expect(c(-1, '2026-10-13')).toEqual([['certificat', 'mal', 'Le certificat https a expiré hier', 'incident']]);
    expect(c(null)).toEqual([]);
    expect(lignes(page({ certificat: null }))).toEqual([]);
    expect(lesRegards(page({ certificat: { expire: '2026-10-20', jours: 6 } }))[0]?.geste).toEqual({ sorte: 'incident', fiche: 'service', ouvert: null });
    expect(CERTIFICAT_JOURS).toEqual({ bientot: CERTIFICAT_ALERTE_J, grave: CERTIFICAT_GRAVE_J });
  });

  it('une relecture arrêtée se regarde, avec le jour de la dernière', () => {
    const r = lesRegards(page({ chaines: chaines({ etat: 'arretee', dernier: { le: HIER, chaines: 148, maillons: 12_480, cassees: 0, dureeMs: 1 } }) }))[0];
    expect([r?.sorte, r?.ton, net(r?.nom ?? ''), r?.faits.map(net), r?.geste]).toEqual(['relecture', 'attend', 'La relecture des empreintes est arrêtée', ['Dernière relecture hier, 19:05'], { sorte: 'travaux' }]);
  });

  it('les connexions se comptent, à zéro et à un comme à cent', () => {
    const mots = (reussies: number, codesFaux: number, motsDePasseFaux: number) => net(lesConnexions({ heures: [{ heure: CE_MATIN, reussies, codesFaux }], motsDePasseFaux }).toutes);
    expect(mots(1240, 9, 4)).toBe('1 240 connexions réussies. 9 codes faux. 4 comptes sont restés sur un mot de passe faux.');
    expect(mots(1, 1, 1)).toBe('Une connexion réussie. Un code faux. Un compte est resté sur un mot de passe faux.');
    expect(mots(0, 0, 0)).toBe('Aucune connexion réussie. Aucun code faux. Aucun compte n\'est resté sur un mot de passe faux.');
    const x = lesConnexions({ heures: [], motsDePasseFaux: 0 });
    expect([x.sansReussie, x.sansCodeFaux]).toEqual([true, true]);
  });

  it('qui se fait refuser : ce qui est fermé, l\'adresse qui frappe fort, ce qui attend, puis le reste ; une adresse bloquée ne se répète pas', () => {
    const d = page({
      aRegarder: [code('c0', { resolu: true, erreurs: 3 }), attente('a1'), attente('a2', { qui: null, adresse: 'admin@exemple.tn', connu: false, erreurs: 5 }), attente('a3', { qui: 'Leïla', erreurs: 6, jusquAu: '2026-10-14T09:00:00.000Z', role: 'technique' })],
      adresses: {
        vues: [{ adresse: '192.0.2.4', echecs: 214, freins: 96, derniere: CE_MATIN, bloquee: { id: 'b1', jusquAu: '2026-10-14T16:00:00.000Z' } }, { adresse: '192.0.2.5', echecs: 1, freins: 1, derniere: HIER, bloquee: null }, { adresse: '192.0.2.6', echecs: 0, freins: 12, derniere: null, bloquee: null },
          { adresse: '192.0.2.7', echecs: 19, freins: 0, derniere: HIER, bloquee: null }, { adresse: '192.0.2.8', echecs: 20, freins: 0, derniere: HIER, bloquee: null }],
        bloquees: [{ id: 'b1', adresse: '192.0.2.4', le: CE_MATIN, jusquAu: '2026-10-14T16:00:00.000Z', motif: 'des rafales', par: 'Anis' }], finies: [],
      },
    });
    expect(lesPassages(d).map((p) => [p.cle, p.ton, net(p.nom), net(p.dit), p.faits.map(net).join(' | '), p.geste?.sorte ?? null])).toEqual([
      ['bloquee:b1', 'mal', '192.0.2.4', 'Bloquée jusqu\'à 17:00', 'Par Anis, aujourd\'hui, 08:28', 'debloquer'],
      // Freinée une fois, ou refusée vingt : elle passe devant les comptes qu'elle vise.
      ['adresse:192.0.2.5', null, '192.0.2.5', 'Refusée une fois, freinée une fois', 'Dernière fois : hier, 19:05', 'bloquer'],
      ['adresse:192.0.2.6', null, '192.0.2.6', 'Freinée 12 fois', '', 'bloquer'],
      ['adresse:192.0.2.8', null, '192.0.2.8', 'Refusée 20 fois', 'Dernière fois : hier, 19:05', 'bloquer'],
      ['attente:a1', 'attend', 'Karim Hamdi', '7 mots de passe faux, en attente jusqu\'à 11:35', 'Aujourd\'hui, 08:28', 'lever'],
      // Aucun compte à cette adresse : rien à lever.
      ['attente:a2', 'attend', 'admin@exemple.tn', '5 essais, et aucun compte à cette adresse', 'Aujourd\'hui, 08:28', null],
      ['entree:c0', null, 'Mehdi Gharbi', 'Connexion réussie après 3 codes faux', 'Aujourd\'hui, 08:28 | Un navigateur, appareil jamais vu', null],
      // Son attente est finie : plus rien à lever non plus.
      ['attente:a3', null, 'Leïla', '6 mots de passe faux ; l\'attente est finie', 'Technique | Aujourd\'hui, 08:28', null],
      ['adresse:192.0.2.7', null, '192.0.2.7', 'Refusée 19 fois', 'Dernière fois : hier, 19:05', 'bloquer'],
    ]);
    expect(lesPassages(d)[0]?.motif).toBe('des rafales');
    // Le nom d'abord, son adresse dessous ; sans nom, l'adresse seule, une fois.
    expect(lesPassages(d).slice(4, 6).map((p) => p.sous)).toEqual(['karim@exemple.tn', null]);
    expect(lesPassages(page({ adresses: undefined as never }))).toEqual([]);
  });

  it('les pièces scellées : intactes, cassées, plus relues ou pas encore ; ce qui reste à relire se compte', () => {
    const dit = (c: Chaines | undefined) => { const p = laPreuve(c, AUJ); return [p.ton, net(p.etat), net(p.dit)]; };
    const tout = 'Chaque pièce émise porte l\'empreinte de la précédente : en modifier une casse la suite. 148 chaînes, 12 480 empreintes en tout.';
    expect(dit(chaines())).toEqual(['bon', 'Tout est intact', `${tout} Dernière relecture aujourd'hui, 08:28 : les liens de 148 chaînes, et le contenu de 4 210 pièces.`]);
    expect(dit(chaines({ total: 1, maillons: 10 }))[2]).toContain('casse la suite. Une chaîne, 10 empreintes en tout. Dernière');
    expect(dit(chaines({ etat: 'casse', nCassees: 1 })).slice(0, 2)).toEqual(['mal', 'Une chaîne cassée']);
    expect(dit(chaines({ etat: 'arretee' })).slice(0, 2)).toEqual(['attend', 'Relecture arrêtée']);
    expect(dit(chaines({ etat: 'jamais', dernier: null }))).toEqual(['calme', 'Pas encore relue', `${tout} Le serveur relira 200 chaînes chaque heure, les moins récemment relues d'abord ; il ne l'a pas encore fait.`]);
    expect(dit(undefined)).toEqual(['calme', 'Pas encore relue', '']);
    const reste = chaines(); reste.jamais = 2; reste.contenu = { ...reste.contenu, dernier: null, enAttente: 3, nonRelues: 1 };
    expect(dit(reste)[2]).toBe(`${tout} Dernière relecture aujourd'hui, 08:28 : les liens de 148 chaînes. 2 chaînes n'ont pas encore été relues. 3 pièces scellées depuis : le prochain tour les relira. Une chaîne porte une sorte de pièce que la relecture ne lit pas encore.`);
  });

  it('où une chaîne casse : ses liens disent leur phrase, son contenu un motif en mots', () => {
    const x = { sorte: 'serie', quoi: 'contenu' as const, rang: 38, motif: 'modifiee', le: CE_MATIN, entreprise: null };
    expect(Object.values(uneCassee(x, AUJ)).map((t) => net(t ?? ''))).toEqual(['Les factures d\'une série', 'Au maillon 38 : pièce modifiée', 'Vue aujourd\'hui, 08:28']);
    expect(net(uneCassee({ ...x, motif: 'disparue' }, AUJ).ou)).toBe('Au maillon 38 : pièce disparue');
    expect(Object.values(uneCassee({ ...x, sorte: 'inconnue', quoi: 'liens', rang: 1240, motif: 'le maillon ne suit pas le précédent', le: null }, AUJ)).map((t) => t && net(t))).toEqual(['Une autre chaîne', 'Au maillon 1 240 : le maillon ne suit pas le précédent', null]);
    expect(net(uneCassee({ ...x, rang: null, motif: null }, AUJ).ou)).toBe('Le contenu d\'une pièce');
  });

  it('un secret : expiré arrête quelque chose, notre rythme le rappelle seulement ; sa raison est celle qui fixe l\'échéance', () => {
    const u = (plus: Partial<Secret>) => { const x = unSecret(secret('s', plus), AUJ); return [x.ton, net(x.dit), net(x.pourquoi)]; };
    expect(u({ expireLe: '2026-10-11', echeance: '2026-10-11', jours: -3, etat: 'en_retard' })).toEqual(['mal', 'Expiré depuis 3 jours', 'Expire le 11/10/2026']);
    expect(u({ expireLe: '2026-10-13', echeance: '2026-10-13', jours: -1, etat: 'en_retard' })[1]).toBe('Expiré hier');
    expect(u({ rotationJours: 90, echeance: '2026-10-04', jours: -10, etat: 'en_retard' })).toEqual(['attend', 'À renouveler depuis 10 jours', 'À renouveler tous les 90 jours']);
    expect(u({ expireLe: AUJ, echeance: AUJ, jours: 0, etat: 'bientot' })).toEqual(['attend', 'À renouveler aujourd\'hui', 'Expire le 14/10/2026']);
    expect(u({ expireLe: '2026-10-15', rotationJours: 365, echeance: '2026-10-15', jours: 1, etat: 'bientot' })).toEqual(['attend', 'À renouveler demain', 'Expire le 15/10/2026']);
    // Il expire dans un an, mais notre rythme tombe avant : c'est lui qu'on dit.
    expect(u({ expireLe: '2027-09-01', rotationJours: 365, echeance: '2027-01-14', jours: 92, etat: 'a_jour' })).toEqual(['bon', 'À jour, encore 92 jours', 'À renouveler tous les 365 jours']);
    expect(u({})).toEqual(['calme', 'Sans échéance', '']);
    expect(net(unSecret(secret('s', {}), AUJ).renouvele)).toBe('Renouvelé le 14/01/2026');
  });

  it('une personne de l\'équipe : sans code la console lui reste fermée ; deux codes de secours ou moins se voient ; ses appareils se nomment une fois', () => {
    const m: Membre = { id: 'm', nom: 'Nour', role: 'support', methode: 'application', appareils: [{ nom: 'Chrome sur Mac', type: 'navigateur' }, { nom: 'Chrome sur Mac', type: 'navigateur' }, { nom: 'Safari sur iPhone', type: 'telephone' }], sessions: 2, derniere: HIER, secours: 10, codesFaux: 0 };
    const x = unMembre(m, AUJ);
    expect([x.code, x.sansCode, x.fautes, x.sessions, x.appareils, x.noms, x.derniere, x.secours, x.peuDeSecours].map((t) => (typeof t === 'string' ? net(t) : t)))
      .toEqual(['Code par application', false, null, '2 sessions ouvertes', '3 appareils', 'Chrome sur Mac, Safari sur iPhone', 'Hier, 19:05', '10 codes de secours', false]);
    const y = unMembre({ ...m, methode: null, appareils: [], sessions: 0, derniere: null, secours: 2, codesFaux: 1 }, AUJ);
    expect([y.code, y.sansCode, y.fautes, y.sessions, y.appareils, y.noms, y.derniere, y.secours, y.peuDeSecours].map((t) => (typeof t === 'string' ? net(t) : t)))
      .toEqual(['Pas encore de code : la console lui reste fermée.', true, 'Un code faux en 24 heures', 'Aucune session ouverte', 'Aucun appareil reconnu', '', 'Jamais', '2 codes de secours', true]);
    expect(unMembre({ ...m, secours: 3 }, AUJ).peuDeSecours).toBe(false);
  });

  it('la carte du certificat : en règle, à regarder, urgent, expiré, ou pas lu', () => {
    const c = (expire: string | null, jours: number | null) => { const x = leCertificat({ aujourdhui: AUJ, certificat: expire ? { expire, jours } : null }); return [x.ton, net(x.etat), net(x.dit)]; };
    expect(c('2026-12-24', 71)).toEqual(['bon', 'En règle', 'Jusqu\'au 24/12/2026, encore 71 jours. Il se renouvelle tout seul un mois avant.']);
    expect(c('2026-11-13', 30).slice(0, 2)).toEqual(['bon', 'En règle']);
    expect(c('2026-11-12', 29).slice(0, 2)).toEqual(['attend', 'À regarder']);
    expect(c('2026-10-15', 1)).toEqual(['mal', 'Urgent', 'Jusqu\'au 15/10/2026, encore un jour. Il se renouvelle tout seul un mois avant.']);
    expect(c('2026-10-13', -1)).toEqual(['mal', 'Urgent', 'Expiré depuis le 13/10/2026 : les navigateurs refusent d\'ouvrir SkanFact.']);
    expect(c(null, null)).toEqual(['calme', 'Pas lu', 'La veille n\'a pas encore lu la date du certificat https.']);
  });
});
