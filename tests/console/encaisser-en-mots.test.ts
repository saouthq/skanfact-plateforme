// L'argent qu'on attend, dit en mots (1.390.477 ; web/console/src/encaisser.ts), pur :
//   - chaque pas d'une facture due dit son nom, son jour ou ce qu'il attend, et une phrase entière pour qui écoute la page ;
//   - le retard se compte en jours ; avant l'échéance, « pour » son jour ; passé une semaine, il devient rouge ;
//   - une échéance qui vient dit ce qui va se passer, ou ce qu'on a à faire pour elle : une seule chose à la fois ;
//   - le message de relance se tient d'un bout à l'autre, et ses dates sont écrites : il se lit parfois le lendemain.
import { describe, expect, it } from 'vitest';
import { agendaEnMots, delaiEnMots, enDevise, etapeEnMots, sousLeNom, valeursDuRappel, type Contact, type Etape, type LigneAgenda, type Relance } from '../../web/console/src/encaisser.ts';
import { dire } from '../../web/console/src/langue.ts';
import '../../web/console/src/textes.ts';

const J = '2026-12-29';
const net = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const pas = (e: Etape, c: Contact | null = null) => { const m = etapeEnMots(e, c, J); return [m.nom, m.quand, m.phrase].map(net); };
const appel = (resultat: 'parle' | 'sans_reponse' | 'message_laisse', le = '2026-12-28T10:15:00.000Z'): Contact => ({ le, sorte: 'appel', resultat, qui: 'Nour' });

describe('le chemin d\'une facture, en mots', () => {
  it('la relance : partie, prévue, dans l\'heure, ou aucune', () => {
    expect(pas({ pas: 'relance', etat: 'fait', le: '2026-12-24' })).toEqual(['Relance', '24 déc.', 'SkanFact l\'a relancé tout seul le 24/12/2026.']);
    expect(pas({ pas: 'relance', etat: 'a_venir', le: '2027-01-09' })).toEqual(['Relance', '9 janv.', 'SkanFact le relance tout seul le 09/01/2027.']);
    expect(pas({ pas: 'relance', etat: 'a_venir', le: J })).toEqual(['Relance', 'dans l\'heure', 'SkanFact le relance tout seul dans l\'heure.']);
    expect(pas({ pas: 'relance', etat: 'sans', le: null })).toEqual(['Relance', 'non', 'Aucune relance automatique n\'est partie pour cette facture.']);
  });
  it('l\'échéance et la lecture seule : le jour, et dans combien de temps', () => {
    expect(pas({ pas: 'echeance', etat: 'a_venir', le: J })).toEqual(['Échéance', 'aujourd\'hui', 'Cette facture est à régler le 29/12/2026, aujourd\'hui.']);
    expect(['2026-12-25', '2026-12-01'].map((le) => pas({ pas: 'echeance', etat: 'fait', le })[1])).toEqual(['25 déc.', '1er déc.']);
    expect(pas({ pas: 'lecture', etat: 'a_venir', le: '2027-01-02' })).toEqual(['Lecture seule', 'samedi', 'Sans règlement, son abonnement passe en lecture seule le 02/01/2027, dans 4 jours.']);
    expect(pas({ pas: 'lecture', etat: 'fait', le: '2026-12-26' })[2]).toBe('Son abonnement est en lecture seule depuis le 26/12/2026.');
  });
  it('notre mot : à faire tant que personne n\'a répondu, et qui a essayé ; l\'appel ou le message, une fois fait', () => {
    expect(pas({ pas: 'contact', etat: 'a_faire', le: null })).toEqual(['Contact', 'à faire', 'L\'échéance est passée et personne ne l\'a encore appelé.']);
    expect(pas({ pas: 'contact', etat: 'a_faire', le: '2026-12-28' }, appel('sans_reponse'))).toEqual(['Appel', 'sans réponse', 'Nour a appelé hier à 11:15, sans réponse : à refaire.']);
    // Un appel d'avant l'échéance : le pas reste à faire, et la phrase rappelle ce qui a déjà été tenté.
    expect(pas({ pas: 'contact', etat: 'a_faire', le: null }, appel('parle'))[2]).toMatch(/^L'échéance est passée\. Le dernier contact est d'avant : Nour, hier/);
    expect(pas({ pas: 'contact', etat: 'fait', le: '2026-12-28' }, appel('parle'))).toEqual(['Appel', 'hier', 'Nour a appelé hier à 11:15, et ils se sont parlé.']);
    expect(pas({ pas: 'contact', etat: 'fait', le: '2026-12-28' }, { le: '2026-12-28T10:15:00.000Z', sorte: 'message', resultat: null, qui: null })).toEqual(['Message', 'hier', 'Quelqu\'un de l\'équipe a écrit hier à 11:15.']);
    expect(pas({ pas: 'contact', etat: 'a_venir', le: null })[1]).toBe('si besoin');
    expect(pas({ pas: 'contact', etat: 'sans', le: null })[2]).toBe('Un appel à un cabinet ne se note pas encore d\'ici.');
  });
});

describe('la ligne et l\'agenda', () => {
  it('le retard se compte et rougit après une semaine ; avant l\'échéance, « pour » son jour', () => {
    const d = (echeance: string | null, retard: number | null) => { const x = delaiEnMots({ echeance, retard }, J); return `${x.ton} ${net(x.texte)}`; };
    expect([d('2026-12-28', 1), d('2026-12-22', 7), d('2026-12-21', 8)]).toEqual(['attend 1 j de retard', 'attend 7 j de retard', 'mal 8 j de retard']);
    expect([d(J, null), d('2026-12-30', null), d('2027-01-02', null), d('2027-01-14', null), d(null, null)]).toEqual(['calme pour aujourd\'hui', 'calme pour demain', 'calme pour samedi', 'calme pour le 14 janv.', 'calme à régler']);
  });
  it('sous le nom : la facture, puis ce qui la distingue ; un départ passe devant le reste', () => {
    const s = (o: object) => { const x = sousLeNom({ numero: 'FAC-1', paye: '0.000', credite: '0.000', devise: 'TND', part: false, defaite: null, ...o }); return x.suite === null ? null : net(x.suite); };
    expect(s({})).toBeNull();
    expect(s({ paye: '20.000' })).toBe('20,000 DT déjà reçus');
    expect(s({ credite: '5.000' })).toBe('avoir de 5,000 DT déduit');
    expect(s({ paye: '20.000', part: true })).toBe('veut partir');
    expect(s({ defaite: '2026-12-20' })).toBe('payée le 20/12/2026, puis son règlement retiré');
    expect(net(enDevise('20.00', 'EUR'))).toMatch(/^20,00.* EUR$/);
  });
  it('une échéance dit une seule chose : le départ, l\'arrêt, la facture à faire, puis la relance', () => {
    const r = (etat: Relance['etat'], o: Partial<Relance> = {}): Relance => ({ rang: 'j7', prevueLe: '2027-01-05', partieLe: null, etat, ...o });
    const l = (o: object): string => { const x = agendaEnMots({ entreprise: { id: 'e', nom: 'Un' }, etat: { etat: 'actif', offre: 'essentiel', periodicite: 'mensuel', jusquAu: '2027-01-12', jours: 14, resilie: false }, date: '2027-01-12', pieces: 3,
      montantHt: '39.000', relances: [], sa: null, part: false, facture: null, ...o } as unknown as LigneAgenda, J); return `${x.ton} ${net(x.texte)}`; };
    expect(l({ part: true, sa: 'a_preparer' })).toBe('calme S\'en va');
    expect(l({ etat: { etat: 'actif', offre: 'essentiel', periodicite: 'mensuel', jusquAu: '2027-01-12', jours: 14, resilie: true } })).toBe('calme S\'arrête ce jour-là');
    expect([l({ sa: 'a_preparer' }), l({ sa: 'preparee' }), l({ sa: 'emise' })]).toEqual(['attend Facture à préparer', 'attend Facture à émettre', 'attend Facture à régler']);
    expect(l({ relances: [r('partie', { partieLe: '2026-12-28T07:00:00.000Z' }), r('prevue')] })).toMatch(/^bon Relancé hier/);
    expect([l({ relances: [r('a_partir')] }), l({ relances: [r('prevue')] }), l({ relances: [r('manquee')] }), l({})]).toEqual(['calme Relance dans l\'heure', 'calme Relance le 5 janvier', 'attend Relance pas partie', 'calme Sans relance']);
  });
});

describe('le message de relance', () => {
  const ecrire = (o: object) => {
    const v = valeursDuRappel({ numero: 'FAC-2026-142', reste: '47.410', devise: 'TND', echeance: '2026-12-25', etapes: [{ pas: 'lecture', etat: 'a_venir', le: '2027-01-02' }], ...o }, J);
    return net(dire('console.ecran.echanges.ecrire.debut.facture_due', { prenom: 'Ines', nom: 'Skander', ...v }));
  };
  it('la facture, son reste, son jour, et la lecture seule qui vient ; rien ne se ferme deux fois', () => {
    expect(ecrire({})).toBe('Bonjour Ines,\n\nTa facture FAC-2026-142, 47,410 DT, était à régler le 25 décembre. Tu peux la régler depuis « Ton abonnement ». Sans règlement, ton entreprise passe en lecture seule le 2 janvier : tu lis et tu exportes tout, '
      + 'seule la création attend. Si le virement est déjà parti, envoie-moi sa référence ici : je m\'en occupe.\n\nSkander, l\'équipe SkanFact');
  });
  it('déjà fermée, sans échéance ou pas encore due : la phrase suit, sans trou ni jour relatif', () => {
    for (const m of [ecrire({ etapes: [] }), ecrire({ echeance: null }), ecrire({ echeance: '2026-12-30' }), ecrire({ echeance: '2027-01-01' })]) expect(m).not.toMatch(/ {2}|\.\.|\{|demain|aujourd'hui| ,/);
    expect(ecrire({ etapes: [] })).not.toContain('lecture seule');
    expect(ecrire({ echeance: '2027-01-01' })).toContain('est à régler le 1er janvier.');
    expect(ecrire({ echeance: null })).toContain('47,410 DT, attend son règlement.');
  });
});
