// Le support, dit en mots (1.390.476 ; web/console/src/support.ts), pur :
//   - une demande n'est que dans une vue, celle qui dit où est la balle ; « À moi » les traverse, sans les closes ;
//   - sa ligne et sa bande disent où elle en est, depuis quand, et ce qu'on en attend ; rien de close ne crie ;
//   - la conversation se lit dans l'ordre, avec ce que l'équipe y a noté et fait ; personne ne se voit prêter un mot qu'il n'a pas écrit ;
//   - ce qu'on cherchait se lit quand ni l'objet ni les noms ne le disent ; les reportées disent quand elles reviennent.
import { describe, expect, it } from 'vitest';
import {
  bandeDe, dansLaVue, dansLOrdre, depuisEnMots, etatEnMots, faitEnMots, lireVue, motTrouve, reviennent, situationDe, vueDe, VUES, type EtatDemande, type FaitDemande, type LigneDemande,
} from '../../web/console/src/support.ts';
import '../../web/console/src/textes.ts';

// Lundi 28 décembre 2026, 11 h à Tunis.
const AUJ = '2026-12-28', T = Date.parse('2026-12-28T10:00:00Z'), DELAIS = { normale: 24, urgente: 2 };
const net = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const attend = (etat: 'nouvelle' | 'a_repondre', heures: number, sansReponse = false, vise = 24): EtatDemande => {
  const depuis = T - heures * 3_600_000;
  return { etat, attendDepuis: new Date(depuis).toISOString(), heures, sansReponse, avant: new Date(depuis + vise * 3_600_000).toISOString() };
};
const ligne = (etat: EtatDemande, o: Partial<LigneDemande> = {}): LigneDemande => ({ id: 'd', numero: 12, sujet: 'Mon cachet', canal: 'application', ouverteLe: '2026-12-27T10:00:00Z',
  entreprise: { id: 'e', nom: 'Boulangerie Azur', essai: false, cabinet: false, test: false }, demandeur: { id: 'p', nom: 'Inès Hamdi' }, noteePar: null, suiviePar: null, suivieParId: null, priorite: 'normale', technique: null,
  dernierClientLe: null, dernierEquipeLe: null, dernierCote: 'client', messages: 1, close: null, incident: null, correction: null, report: null, etat, ...o });
const reportee: EtatDemande = { etat: 'reportee', jusquAu: '2027-01-01', depuis: '2026-12-27T09:00:00Z' }, reprendre: EtatDemande = { etat: 'a_reprendre', depuis: AUJ };
const client: EtatDemande = { etat: 'attend_client', depuis: '2026-12-28T08:15:00Z' }, technique: EtatDemande = { etat: 'attend_technique', depuis: '2026-12-22T09:00:00Z' };
const close: EtatDemande = { etat: 'close', le: '2026-12-27T09:00:00Z', cote: 'equipe' };
const report = { au: '2027-01-01', le: '2026-12-27T09:00:00Z', par: 'Nour Ayari', motif: 'elle attend son comptable' };

describe('les vues : où est la balle', () => {
  it('chaque état est dans une vue et une seule ; « À moi » les traverse, sans les closes', () => {
    const cas: [EtatDemande, string][] = [[attend('nouvelle', 1), 'repondre'], [attend('a_repondre', 30, true), 'repondre'], [reprendre, 'repondre'], [client, 'client'], [reportee, 'reportees'], [technique, 'technique'], [close, 'closes']];
    for (const [e, vue] of cas) {
      const l = ligne(e, { suivieParId: 'moi' });
      expect(VUES.filter((v) => v !== 'moi' && dansLaVue(v, l, 'moi')), e.etat).toEqual([vue]);
      expect(vueDe(l), e.etat).toBe(vue);
      expect([dansLaVue('moi', l, 'moi'), dansLaVue('moi', l, 'quelqu\'un d\'autre')], e.etat).toEqual([e.etat !== 'close', false]);
    }
    expect([lireVue('client'), lireVue('ailleurs'), lireVue(null)]).toEqual(['client', null, null]);
  });

  it('(1.390.485) celles d\'une organisation de test sont dans « Essais », où qu\'elles en soient, et dans aucune autre : pas même « À moi »', () => {
    for (const e of [attend('nouvelle', 30, true), client, reportee, technique, close]) {
      const l = ligne(e, { suivieParId: 'moi', entreprise: { id: 'e', nom: 'Essai', essai: false, cabinet: false, test: true } });
      expect(VUES.filter((v) => dansLaVue(v, l, 'moi')), e.etat).toEqual(['essais']);
      expect(vueDe(l), e.etat).toBe('essais');
    }
  });
});

describe('où elle en est', () => {
  it.each<[string, LigneDemande, [string, string, string]]>([
    ['une nouvelle, dans les temps', ligne(attend('nouvelle', 0)), ['calme', 'Nouvelle', 'depuis moins d\'une heure']],
    ['à répondre depuis des heures', ligne(attend('a_repondre', 5)), ['calme', 'À répondre', 'depuis 5 h']],
    ['le délai passé', ligne(attend('a_repondre', 30, true)), ['attend', 'Sans réponse', 'depuis 30 h']],
    ['passé depuis des jours', ligne(attend('a_repondre', 75, true)), ['attend', 'Sans réponse', 'depuis 3 jours']],
    ['une urgence encore dans les temps', ligne(attend('nouvelle', 1, false, 2), { priorite: 'urgente' }), ['mal', 'Urgente', 'à répondre avant 12:00']],
    ['une urgence en retard', ligne(attend('nouvelle', 3, true, 2), { priorite: 'urgente' }), ['mal', 'Urgente', 'depuis 3 h']],
    ['reçue par WhatsApp', ligne(attend('nouvelle', 5), { canal: 'whatsapp' }), ['calme', 'Nouvelle', 'par WhatsApp, depuis 5 h']],
    ['chez le client, notre mot de ce matin', ligne(client), ['calme', 'Chez le client', 'depuis 09:15']],
    ['chez le client, urgente ou pas', ligne(client, { priorite: 'urgente' }), ['calme', 'Chez le client', 'depuis 09:15']],
    ['chez la technique', ligne(technique), ['calme', 'Chez la technique', 'depuis le 22 décembre']],
    ['reportée', ligne(reportee), ['calme', 'Reportée', 'revient vendredi']],
    ['son jour est là', ligne(reprendre), ['bon', 'À reprendre', 'c\'est son jour']],
    ['son jour est passé', ligne({ etat: 'a_reprendre', depuis: '2026-12-27' }), ['bon', 'À reprendre', 'depuis hier']],
    ['close', ligne(close), ['calme', 'Close', 'hier']],
  ])('%s', (_nom, l, attendu) => {
    const s = situationDe(l, AUJ);
    expect([s.ton, s.mot, net(s.suite)]).toEqual(attendu);
  });

  it('en une puce sur la fiche du client : orange quand le délai est passé, sarcelle quand c\'est à nous, gris ailleurs', () => {
    expect([attend('a_repondre', 30, true), attend('nouvelle', 2), client, reportee, technique, close].map((e) => [etatEnMots(e).ton, etatEnMots(e).texte, net(depuisEnMots(e, AUJ))])).toEqual([
      ['aujourdhui', 'sans réponse', 'depuis 30 h'], ['semaine', 'nouvelle', 'depuis 2 h'], ['hors', 'chez le client', 'aujourd\'hui, 09:15'], ['hors', 'reportée', 'revient vendredi'],
      ['a_regarder', 'chez la technique', 'le 22/12/2026, 10:00'], ['hors', 'close', 'hier, 10:00'],
    ]);
  });
});

describe('ce qu\'on attend d\'elle, en tête de la conversation', () => {
  const bande = (l: LigneDemande, luLe: string | null = null) => { const b = bandeDe(l, { aujourdhui: AUJ, maintenant: T, delais: DELAIS, luLe }); return [net(b.suite), b.cite]; };
  it('l\'heure visée et ce qui reste ; demain, on le dit ; passée, depuis quand et ce qu\'on vise', () => {
    expect(bande(ligne(attend('nouvelle', 14)))).toEqual(['Réponse visée avant 21:00, il reste 10 h.', null]);
    expect(bande(ligne(attend('nouvelle', 1)))).toEqual(['Réponse visée demain avant 10:00, il reste 23 h.', null]);
    expect(bande(ligne(attend('nouvelle', 0, false, 2), { priorite: 'urgente' }))).toEqual(['Réponse visée avant 13:00, il reste 2 h.', null]);
    expect(bande(ligne(attend('a_repondre', 30, true)))).toEqual(['depuis 30 h. On vise une réponse en moins de 24 heures.', null]);
    expect(bande(ligne(attend('a_repondre', 3, true, 2), { priorite: 'urgente' }))).toEqual(['Sans réponse depuis 3 h. On vise moins de 2 heures.', null]);
  });
  it('notre réponse, lue ou pas encore ; reportée, à reprendre, close : par qui, et ses mots à lui', () => {
    expect(bande(ligne(client))[0]).toBe('Réponse envoyée à 09:15, pas encore lue.');
    expect(bande(ligne(client), '2026-12-28T08:14:00Z')[0]).toBe('Réponse envoyée à 09:15, pas encore lue.');
    expect(bande(ligne(client), '2026-12-28T08:20:00Z')[0]).toBe('Réponse envoyée à 09:15, lue.');
    expect(bande(ligne(reportee, { report }))).toEqual(['au vendredi 1er janvier, par Nour.', 'elle attend son comptable']);
    expect(bande(ligne(reprendre, { report: { ...report, au: AUJ, motif: '' } }))).toEqual(['reportée au lundi 28 décembre, par Nour.', null]);
    expect(bande(ligne(technique, { technique: { le: '2026-12-22T09:00:00Z', motif: 'l\'impression coupe la page' } }))).toEqual(['depuis le 22 décembre.', 'l\'impression coupe la page']);
    expect(bande(ligne(close, { close: { le: '2026-12-27T09:00:00Z', cote: 'equipe', par: 'Nour Ayari', motif: 'réglé au téléphone' } }))).toEqual(['Hier à 10:00, par Nour.', 'réglé au téléphone']);
    expect(bande(ligne({ ...close, cote: 'client' } as EtatDemande))).toEqual(['La personne a dit que c\'est réglé, hier à 10:00.', null]);
  });
});

describe('la conversation, avec ce que l\'équipe y a noté et fait', () => {
  const f = (quoi: FaitDemande['quoi'], o: Partial<FaitDemande> = {}): FaitDemande => ({ id: quoi, le: '2026-12-28T09:05:00Z', quoi, qui: 'Nour Ayari', motif: '', suiviePar: null, priorite: null, au: null, version: null, incident: null, de: null, ...o });
  it('dans l\'ordre de l\'heure ; au même instant, le message, puis la note, puis le geste', () => {
    const le = '2026-12-28T09:05:00Z', m = (id: string, quand: string) => ({ id, cote: 'client' as const, texte: 't', article: null, le: quand, nom: 'Inès', notePar: null });
    expect(dansLOrdre([m('m2', le), m('m1', '2026-12-27T09:00:00Z')], [{ id: 'n', texte: 'x', le, auteur: 'Nour' }], [f('clore'), f('reprise', { id: 'avant', le: '2026-12-28T07:00:00Z' })]).map((x) => x.id)).toEqual(['m1', 'avant', 'm2', 'n', 'clore']);
  });
  it.each<[string, FaitDemande, string]>([
    ['prise pour soi', f('confiee', { suiviePar: 'Nour Ayari' }), 'Nour suit la demande, à 10:05'],
    ['confiée, avec un mot', f('confiee', { suiviePar: 'Skander Ben', motif: 'un geste commercial' }), 'Nour l\'a confiée à Skander, à 10:05 : « un geste commercial »'],
    ['urgente', f('priorite', { priorite: 'urgente', motif: 'plus de tickets' }), 'Nour l\'a marquée urgente, à 10:05 : « plus de tickets »'],
    ['remise en normale', f('priorite', { priorite: 'normale' }), 'Nour l\'a remise en normale, à 10:05'],
    ['passée à la technique, hier', f('technique', { le: '2026-12-27T09:00:00Z' }), 'Nour l\'a passée à la technique, hier'],
    ['la technique a répondu', f('technique_levee'), 'La technique a répondu, noté par Nour, à 10:05'],
    ['reportée, la semaine d\'avant', f('reportee', { au: '2027-01-04', le: '2026-12-22T09:00:00Z' }), 'Nour l\'a reportée au lundi 4 janvier, le 22 décembre'],
    ['reprise', f('reprise'), 'Nour l\'a reprise, à 10:05'],
    ['liée à un incident', f('incident', { incident: 'INC-0007' }), 'Nour l\'a liée à INC-0007, à 10:05'],
    ['déliée', f('incident'), 'Nour l\'a déliée de son incident, à 10:05'],
    ['attend une version', f('correction', { version: '1.391.0' }), 'Nour attend la correction en 1.391.0, à 10:05'],
    ['n\'en attend plus', f('correction'), 'Nour a retiré la version attendue, à 10:05'],
    ['close', f('clore', { motif: 'réglé' }), 'Nour l\'a close, à 10:05 : « réglé »'],
    ['rouverte', f('rouvrir'), 'Nour l\'a rouverte, à 10:05'],
    ['au départ de quelqu\'un', f('releve', { qui: 'Skander Ben', de: 'Karim Sassi', suiviePar: 'Nour Ayari' }), 'Skander l\'a confiée à Nour : Karim ne la suit plus, à 10:05'],
    ['reprise par qui fait le geste', f('releve', { qui: 'Skander Ben', de: 'Karim Sassi', suiviePar: 'Skander Ben' }), 'Skander suit la demande : Karim ne la suit plus, à 10:05'],
    ['à prendre après un départ', f('releve', { qui: 'Skander Ben', de: 'Karim Sassi' }), 'Skander l\'a remise à prendre : Karim ne la suit plus, à 10:05'],
  ])('%s', (_nom, x, attendu) => { expect(net(faitEnMots(x, AUJ))).toBe(attendu); });
});

describe('chercher, et ce qui revient', () => {
  it('le mot trouvé se lit quand ni l\'objet ni les noms ne disent pourquoi elle est là ; coupé avant un mot, jamais dedans', () => {
    const l = (extrait: string | null) => ligne(client, { extrait });
    expect(motTrouve(l('Bonjour, l\'imprimante Épson ne sort plus rien.'), 'epson')).toBe('Bonjour, l\'imprimante Épson ne sort plus rien.');
    // Dans l'objet ou le nom : la ligne le montre déjà.
    expect([motTrouve(l('Mon cachet est flou'), 'cachet'), motTrouve(l('Azur a écrit'), 'azur'), motTrouve(l(null), 'epson')]).toEqual([null, null, null]);
    // Un mot dans l'objet, l'autre dans la conversation : c'est l'autre qu'on montre.
    const dit = `${'La page des réglages s\'ouvre bien mais alors '.repeat(2)}le rouleau de l'imprimante est à l'envers`;
    const long = motTrouve(l(dit), 'cachet rouleau') ?? '';
    expect([long.startsWith('… '), long.includes('le rouleau de l\'imprimante')]).toEqual([true, true]);
    // Le premier mot montré est entier : dans la conversation, un blanc le précède.
    expect(dit[dit.lastIndexOf(long.slice(2)) - 1]).toBe(' ');
    expect(long.length).toBeLessThanOrEqual(122);
  });
  it('les reportées reviennent : trois jours nommés, le reste compté ; aucune, on n\'en dit rien', () => {
    const r = (jusquAu: string) => ligne({ etat: 'reportee', jusquAu, depuis: '2026-12-27T09:00:00Z' });
    expect(reviennent([ligne(client)], AUJ)).toBeNull();
    expect(net(reviennent([r('2027-01-02'), r('2026-12-29'), r('2027-01-02'), ligne(client)], AUJ) ?? '')).toBe('Les demandes reportées reviennent ici le jour choisi : une demain, 2 samedi.');
    expect(net(reviennent([r('2027-01-20'), r('2027-01-12'), r('2027-01-11'), r('2026-12-29'), r('2027-01-25')], AUJ) ?? '')).toBe('Les demandes reportées reviennent ici le jour choisi : une demain, une le 11 janvier, une le 12 janvier, 2 plus tard.');
  });
});
