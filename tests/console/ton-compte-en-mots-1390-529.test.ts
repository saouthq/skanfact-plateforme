// « Ton compte », en mots (1.390.529 ; docs/console.md, § 1.390.529 ; web/console/src/ton-compte.ts) : l'état en une phrase, ce qui fait entrer, les appareils rangés, ce
// que le rôle ouvre, ce qu'on vient de faire.
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import { NUANCES } from '../../web/console/src/droits.ts';
import { ceQueTonRoleOuvre, commentTuEntres, etatDuCompte, tesAppareils, tesGestes, type AppareilLu, type Compte, type SessionLue } from '../../web/console/src/ton-compte.ts';
import { leJourDit } from '../../web/console/src/temps.ts';
import { LISTE_GESTES_CONSOLE } from '../../serveur/console/gestes.ts';

const net = (t: string) => t.replace(/[\u202f\u00a0]/g, ' ').replace(/\u2011/g, '-');
const AUJ = '2026-10-14';
const compte = (plus: Partial<Compte> = {}): Compte => ({
  aujourdhui: AUJ, utilisateur: 'u1', nom: 'Nour Essai', email: 'nour@exemple.tn', role: 'support', depuis: '2026-09-01T08:00:00Z',
  code: 'application', telephone: null, secours: 10, motDePasseLe: '2026-09-01T08:00:00Z', motDePasseChange: false, gestes30: 0, gestes: [], droits: [], ...plus,
});
const reglage = { client: true, confie: true, nouveau: false, adresse: 'nour@exemple.tn', verifiee: true, relais: true };
const session = (id: string, ouverteLe: string, derniereActivite: string, celleCi = false): SessionLue => ({ id, ouverteLe, derniereActivite, expireLe: '2026-10-14T20:00:00Z', celleCi });
const appareil = (id: string, premierVu: string, dernierVu: string | null, plus: Partial<AppareilLu> = {}): AppareilLu => ({ id, nom: `Appareil ${id}`, type: 'navigateur', premierVu, dernierVu, reconnuJusquAu: null, oublieLe: null, sessions: [], ...plus });

describe('ton compte, en mots (1.390.529)', () => {
  it('l\'état : ce qui peut laisser dehors d\'abord, puis ce qui laisse sans nouvelles ; sinon, tout est en ordre', () => {
    const dit = (c: Partial<Compte>, r: Partial<typeof reglage> = {}) => { const e = etatDuCompte(compte(c), { ...reglage, ...r }); return [e.ton, net(e.dit), e.suite ? net(e.suite) : null, e.geste]; };
    const secours = 'Refais-les : sans eux, un téléphone perdu te laisse dehors.';
    expect(dit({})).toEqual(['bon', 'Tout est en ordre', null, null]);
    expect(dit({ secours: 3 })).toEqual(['bon', 'Tout est en ordre', null, null]);
    expect(dit({ secours: 2 })).toEqual(['attend', 'Il ne te reste que 2 codes de secours', secours, 'secours']);
    expect(dit({ secours: 1 })).toEqual(['attend', 'Il ne te reste qu\'un code de secours', secours, 'secours']);
    expect(dit({ secours: 0 }, { verifiee: false })).toEqual(['attend', 'Il ne te reste aucun code de secours', secours, 'secours']);
    expect(dit({}, { verifiee: false })).toEqual(['attend', 'Ton adresse e-mail n\'est pas vérifiée', 'Aucun e-mail ne peut te prévenir.', 'adresse']);
    // Ce serveur n'envoie pas d'e-mail : la vérifier n'y changerait rien.
    expect(dit({}, { verifiee: false, relais: false })).toEqual(['bon', 'Tout est en ordre', null, null]);
  });

  it('comment on entre : le mot de passe et son jour, le code, et ce qui reste de codes de secours', () => {
    const dit = (c: Partial<Compte>) => commentTuEntres(compte(c)).map((x) => `${x.quoi} : ${net(x.nom)}. ${net(x.dit)}${x.attend ? ' [attend]' : ''}`);
    expect(dit({})).toEqual(['mdp : Mot de passe. Le même depuis ton inscription, le 1er sept.', 'code : Code du téléphone. Donné par ton application d\'authentification.', 'secours : Codes de secours. Dix codes, aucun n\'a servi.']);
    expect(dit({ motDePasseChange: true, motDePasseLe: '2026-10-13T12:02:00Z', code: 'sms', telephone: '•• ••• 412', secours: 7 })).toEqual(['mdp : Mot de passe. Changé hier, 13:02.', 'code : Code du téléphone. Reçu par SMS au •• ••• 412.', 'secours : Codes de secours. Il en reste 7 sur 10.']);
    expect(dit({ motDePasseLe: '2026-10-14T07:00:00Z', code: null, secours: 1 })).toEqual(['mdp : Mot de passe. Le même depuis ton inscription, aujourd\'hui.', 'code : Code du téléphone. À mettre en place.', 'secours : Codes de secours. Il en reste un sur 10. [attend]']);
    expect(dit({ secours: 0 })[2]).toBe('secours : Codes de secours. Il n\'en reste aucun sur 10. [attend]');
    // Un mot sur le bouton, son nom entier pour qui ne voit pas la ligne.
    expect(commentTuEntres(compte()).map((x) => [x.geste.court, x.geste.entier])).toEqual([['Changer…', 'Changer mon mot de passe…'], ['Changer…', 'Changer de code…'], ['Refaire…', 'Refaire mes codes de secours…']]);
  });

  it('les appareils : celui-ci, ce qui est ouvert ailleurs, les autres du plus récent au plus ancien, et les oubliés à la fin', () => {
    // L'ordre du serveur : les oubliés à la fin, les autres par leur dernière connexion.
    const lus = [
      appareil('vieux', '2026-08-30T08:00:00Z', '2026-10-10T08:00:00Z'), appareil('ailleurs', '2026-10-01T08:00:00Z', '2026-10-14T08:10:00Z', { type: 'telephone', sessions: [session('s2', '2026-10-14T08:10:00Z', '2026-10-14T09:45:00Z')] }),
      appareil('ici', '2026-10-02T08:00:00Z', '2026-10-14T07:00:00Z', { sessions: [session('s3', '2026-10-14T06:00:00Z', '2026-10-14T06:30:00Z'), session('s1', '2026-10-14T07:00:00Z', '2026-10-14T10:00:00Z', true)] }),
      appareil('un-jour', '2026-10-09T08:00:00Z', '2026-10-09T18:00:00Z'), appareil('jamais-revu', '2026-10-08T08:00:00Z', null),
      appareil('oublie', '2026-09-02T08:00:00Z', '2026-09-03T08:00:00Z', { oublieLe: '2026-10-13T09:30:00Z', sessions: [session('s4', '2026-10-14T06:00:00Z', '2026-10-14T06:30:00Z')] })];
    const l = tesAppareils(lus, AUJ);
    expect(l.map((x) => [x.lu.id, x.etat, x.icone, x.dit.map(net), x.autres.map((s) => net(s.dit))])).toEqual([
      ['ici', 'ici', 'ecran', ['Ouvert aujourd\'hui, 08:00', 'Connu depuis le 2 oct.'], ['Une autre session, dernier geste à 07:30']],
      ['ailleurs', 'ouvert', 'telephone', ['Ouvert aujourd\'hui, 09:10', 'Connu depuis le 1er oct.'], ['Dernier geste à 10:45']],
      ['vieux', null, 'ecran', ['Vu pour la dernière fois le 10 oct., 09:00', 'Connu depuis le 30 août'], []],
      // Vu un seul jour : la date ne se dit qu'une fois.
      ['un-jour', null, 'ecran', ['Vu pour la dernière fois le 9 oct., 19:00'], []],
      ['jamais-revu', null, 'ecran', ['Vu pour la dernière fois le 8 oct., 09:00'], []],
      ['oublie', 'oublie', 'ecran', ['Oublié hier, 10:30'], []]]);
    // L'ordre reçu n'est pas touché.
    expect(lus.map((x) => x.id)).toEqual(['vieux', 'ailleurs', 'ici', 'un-jour', 'jamais-revu', 'oublie']);
  });

  it('ce que le rôle ouvre : chaque droit une fois, rangé comme le menu, et sa nuance dite à « toi »', () => {
    for (const role of ['support', 'technique'] as const) {
      const droits = LISTE_GESTES_CONSOLE.filter((g) => g.code !== 'console.session' && g.roles.includes(role)).map((g) => g.code), l = ceQueTonRoleOuvre(droits, role);
      expect(l.flatMap((f) => f.gestes.map((g) => g.code)).sort()).toEqual([...droits].sort());
      expect(l.every((f) => f.gestes.length > 0)).toBe(true);
      for (const g of l.flatMap((f) => f.gestes)) {
        expect(g.dit, g.code).toMatch(/^[«A-ZÀ-Ý]/);
        expect(Boolean(g.nuance), g.code).toBe(Boolean(NUANCES[g.code]?.[role]));
        // « ses lignes », « ses propres gestes » : les mots du tableau de l'équipe, qui parlent de quelqu'un d'autre.
        if (g.nuance) expect(g.nuance, g.code).not.toMatch(/\b(ses|son|sa)\b/i);
      }
    }
    const support = ceQueTonRoleOuvre(['console.journal.voir', 'console.abonnement.prolonger', 'console.accueil.voir'], 'support');
    expect(support.map((f) => [f.famille, f.gestes.map((g) => net(g.nuance ?? ''))])).toEqual([['aujourdhui', ['Tes lignes : les clients']], ['argent', ['De 7 à 30 jours, une fois par entreprise']], ['equipe_journal', ['Tes propres gestes et tes accès']]]);
    expect(net(ceQueTonRoleOuvre(['console.accueil.voir'], 'technique')[0]?.gestes[0]?.nuance ?? '')).toBe('Tes lignes : le service');
  });

  it('ses derniers gestes : le client quand il y en a un, le motif sinon, et le jour en deux mots', () => {
    const l = tesGestes(compte({ gestes: [
      { le: '2026-10-14T09:12:00Z', geste: 'clients.appel', motif: 'pas de réponse', entreprise: 'Café Le Patio' }, { le: '2026-10-13T09:12:00Z', geste: 'equipe.mes_codes_secours', motif: 'refaits depuis Ton compte', entreprise: null }] }));
    expect(l.map((g) => [g.chez, net(g.motif), g.quand, net(g.entier)])).toEqual([['Café Le Patio', '« pas de réponse »', '10:12', 'Aujourd\'hui, 10:12'], [null, '« refaits depuis Ton compte »', 'hier', 'Hier, 10:12']]);
    expect(l.every((g) => /^[A-ZÀ-Ý]/.test(g.quoi))).toBe(true);
    // Un geste fait à plusieurs clients d'un coup s'écrit au même instant : chacun garde sa ligne.
    const lot = tesGestes(compte({ gestes: ['Café Le Patio', 'Atelier Lina'].map((entreprise) => ({ le: '2026-10-14T09:12:00Z', geste: 'lot.ecrire', motif: 'les vœux', entreprise })) }));
    expect(new Set(lot.map((g) => g.cle)).size).toBe(2);
  });

  it('un jour passé, après « depuis » ou seul : aujourd\'hui, hier, le 29 sept., et l\'année au-delà de six mois', () => {
    expect(['2026-10-14', '2026-10-13', '2026-10-12', '2026-09-29', '2026-03-01'].map((j) => net(leJourDit(j, AUJ)))).toEqual(['aujourd\'hui', 'hier', 'le 12 oct.', 'le 29 sept.', 'le 01/03/2026']);
  });
});
