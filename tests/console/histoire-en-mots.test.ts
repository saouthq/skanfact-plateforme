// L'histoire d'un client, dite en français, et ce que sa fiche calcule (1.390.475 ; web/console/src/histoire.ts, client.ts), pur :
//   - chaque fait a sa phrase au catalogue, dit qui l'a fait, cite ce qui s'est dit, et mène à la demande ou à la facture qu'il nomme ;
//   - rouge et orange ne restent pas sur ce qui est fini ;
//   - les jours se rangent en « Aujourd'hui », « Hier », le mois en cours, puis mois par mois ; une page lue deux fois n'écrit rien deux fois ;
//   - son argent s'additionne en millimes ; ses mois ne remontent jamais avant son inscription ; qui est freiné se voit d'abord.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dejaOffert, quiEntre, sesMois, sonArgent, tendanceDe, type Facture } from '../../web/console/src/client.ts';
import { ajouterPage, parJour, voirFait, type Fait } from '../../web/console/src/histoire.ts';
import { titre } from '../../web/console/src/langue.ts';
import '../../web/console/src/textes.ts';

const AUJ = '2026-12-28', net = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const fait = (sorte: string, x: Partial<Fait> = {}): Fait => ({ id: `${sorte}-1`, le: '2026-12-22T09:30:00Z', famille: 'echanges', sorte, cote: 'equipe', qui: 'Nour Ayari', ...x }) as Fait;
const etats = new Map([['FAC-8', 'en_retard'], ['FAC-7', 'payee'], ['FAC-6', 'a_payer']]);
const dit = (f: Fait) => { const v = voirFait(f, { client: 'c1', aujourdhui: AUJ, etats }); return { ...v, phrase: net(titre(v.cle, Object.fromEntries(Object.entries(v.valeurs).map(([k, m]) => [k, m.t])))), sous: v.sous && net(v.sous) }; };

describe('chaque fait a sa phrase', () => {
  it.each<[string, Fait, string]>([
    ['un appel où l\'on s\'est parlé', fait('appel', { resultat: 'parle', resume: 'Elle hésite' }), 'Nour Ayari a appelé, on s\'est parlé'],
    ['un appel sans réponse', fait('appel', { resultat: 'sans_reponse', resume: null }), 'Nour Ayari a appelé, pas de réponse'],
    ['un message laissé', fait('appel', { resultat: 'message_laisse' }), 'Nour Ayari a appelé et laissé un message'],
    ['une note', fait('note', { texte: 'Virement vu' }), 'Nour Ayari a laissé une note à l\'équipe'],
    ['un message que nous écrivons', fait('message', { numero: 12, demande: 'd12', a: 'Inès Hamdi', sujet: 'Votre essai', texte: 'Bonjour' }), 'Nour Ayari a écrit à Inès Hamdi, demande S-0012'],
    ['une demande de l\'application', fait('demande', { cote: 'client', qui: 'Inès Hamdi', canal: 'application', numero: 1, demande: 'd1', urgente: false, close: false }), 'Inès Hamdi a écrit, demande S-0001'],
    ['une demande urgente par WhatsApp', fait('demande', { cote: 'client', qui: 'Inès Hamdi', canal: 'whatsapp', numero: 2, demande: 'd2', urgente: true, close: false }), 'Inès Hamdi a écrit par WhatsApp, demande S-0002, urgente'],
    ['une demande au téléphone', fait('demande', { cote: 'client', qui: 'Inès Hamdi', canal: 'telephone', numero: 3, demande: 'd3', urgente: false, close: true }), 'Inès Hamdi nous a appelés, demande S-0003'],
    ['close par le client', fait('demande_close', { cote: 'client', qui: 'Inès Hamdi', numero: 1, demande: 'd1', sujet: 'Mon virement' }), 'Inès Hamdi a clos sa demande S-0001'],
    ['une relance à quinze jours', fait('relance', { cote: 'systeme', qui: null, rang: 'j15', echeance: '2026-12-24' }), 'Relance partie toute seule, 15 jours avant l\'échéance'],
    ['la relance de la veille', fait('relance', { cote: 'systeme', qui: null, rang: 'j1', echeance: '2026-12-24' }), 'Relance partie toute seule, la veille de l\'échéance'],
    ['la relance de la lecture seule', fait('relance', { cote: 'systeme', qui: null, rang: 'lecture_seule', echeance: '2026-12-24' }), 'Relance partie toute seule, au passage en lecture seule'],
    ['un accès accordé', fait('acces_accorde', { cote: 'client', qui: 'Inès Hamdi', heures: 48 }), 'Inès Hamdi nous a ouvert son dossier pour 48 heures'],
    ['un accès d\'une heure', fait('acces_accorde', { cote: 'client', qui: 'Inès Hamdi', heures: 1 }), 'Inès Hamdi nous a ouvert son dossier pour une heure'],
    ['un rappel posé', fait('rappel', { texte: 'La paie', pour: '2027-01-04' }), 'Nour Ayari a posé un rappel pour le 4 janvier'],
    ['un rappel fait', fait('rappel_fait', { texte: 'La paie', pour: '2026-12-27' }), 'Nour Ayari a fait le rappel prévu hier'],
    ['une facture préparée par quelqu\'un', fait('facture_preparee', { famille: 'argent', qui: 'Skander', ht: '39.000', debut: '2026-12-25', fin: '2027-01-24' }), 'Skander a préparé sa facture, 39,000 DT HT'],
    ['une facture préparée toute seule', fait('facture_preparee', { famille: 'argent', qui: null, cote: 'systeme', ht: '39.000' }), 'Sa facture s\'est préparée toute seule, 39,000 DT HT'],
    ['une facture émise', fait('facture', { famille: 'argent', qui: null, cote: 'systeme', numero: 'FAC-8', net: '47.410', debut: '2026-12-25', fin: '2027-01-24' }), 'Facture FAC-8 émise, 47,410 DT'],
    ['un avoir', fait('avoir', { famille: 'argent', qui: null, cote: 'systeme', numero: 'AV-1', net: '47.410', facture: 'FAC-8' }), 'Avoir AV-1 de 47,410 DT, sur la facture FAC-8'],
    ['un règlement, moyen connu', fait('reglement', { famille: 'argent', qui: null, cote: 'client', numero: 'FAC-7', montant: '47.410', moyen: 'Virement' }), '47,410 DT reçus pour la facture FAC-7 (virement)'],
    ['un règlement, pour le support', fait('reglement', { famille: 'argent', qui: null, cote: 'client', numero: 'FAC-7', montant: '47.410', moyen: null }), '47,410 DT reçus pour la facture FAC-7'],
    ['un rejet', fait('rejet', { famille: 'argent', qui: null, cote: 'client', numero: 'FAC-7', montant: '47.410' }), '47,410 DT repris sur la facture FAC-7'],
    ['une contestation', fait('contestation', { famille: 'argent', numero: 'FAC-8', dit: 'Payée deux fois' }), 'Nour Ayari a noté qu\'il conteste la facture FAC-8'],
    ['un essai prolongé par l\'équipe', fait('abonnement', { famille: 'abonnement', nature: 'essai_prolonge', motif: 'Il hésite' }), 'Essai prolongé, par Nour Ayari'],
    ['résilié par le client', fait('abonnement', { famille: 'abonnement', cote: 'client', qui: null, nature: 'resilie' }), 'Résilié, par le client dans son application'],
    ['payé par sa facture', fait('abonnement', { famille: 'abonnement', cote: 'systeme', qui: null, nature: 'paye', apres: { paye_jusqu_au: '2027-01-24' } }), 'Son abonnement est payé : sa facture a été réglée'],
    ['un geste de l\'équipe', fait('geste', { famille: 'equipe', geste: 'clients.arrivee_close', motif: 'Suivie ailleurs' }), 'Arrivée d\'un client close, par Nour Ayari'],
    ['un mot épinglé', fait('geste', { famille: 'equipe', geste: 'clients.epingle', motif: 'mot épinglé' }), 'Nour Ayari a épinglé un mot pour l\'équipe'],
    ['un mot retiré', fait('geste', { famille: 'equipe', geste: 'clients.epingle_retiree', motif: 'mot épinglé retiré' }), 'Nour Ayari a retiré le mot épinglé'],
    ['une réponse au support', fait('geste', { geste: 'support.repondre', motif: 'Mon virement', apres: { demande: 'd1', numero: 1 } }), 'Réponse à une demande de support (S-0001), par Nour Ayari'],
  ])('%s', (_quoi, f, attendu) => { expect(dit(f).phrase).toBe(attendu); });

  it('une demande et une facture se touchent : le lien mène à la demande, ou à ses factures sur cette fiche', () => {
    expect(voirFait(fait('demande', { numero: 1, demande: 'd1', canal: 'application' }), { client: 'c1', aujourdhui: AUJ }).valeurs.ref?.href).toBe('#/support?demande=d1');
    expect(voirFait(fait('facture', { numero: 'FAC-8', net: '1.000' }), { client: 'c1', aujourdhui: AUJ }).valeurs.numero?.href).toBe('#/clients/c1?onglet=factures');
  });

  it('ce qui s\'est dit reste mot pour mot, son objet en tête ; une ligne sans mots n\'en montre pas', () => {
    expect(dit(fait('demande', { sujet: 'Mon virement', texte: 'Vous l\'avez ?', canal: 'application' })).mots).toEqual({ objet: 'Mon virement', texte: 'Vous l\'avez ?' });
    expect(dit(fait('appel', { resultat: 'sans_reponse', resume: null })).mots).toBeNull();
  });

  it('close, une vieille urgence ne crie plus ; ouverte, elle est rouge, et une autre demande orange', () => {
    const d = (urgente: boolean, close: boolean) => dit(fait('demande', { canal: 'application', urgente, close })).ton;
    expect([d(true, false), d(false, false), d(true, true), d(false, true)]).toEqual(['mal', 'attend', 'calme', 'calme']);
  });

  it('une facture dit où elle en est aujourd\'hui, si elle attend encore ; réglée, rien de plus', () => {
    const f = (numero: string) => dit(fait('facture', { numero, net: '47.410', debut: '2026-12-25', fin: '2027-01-24' })).sous;
    expect([f('FAC-8'), f('FAC-6'), f('FAC-7')]).toEqual(['Du 25/12/2026 au 24/01/2027. Pas réglée, en retard.', 'Du 25/12/2026 au 24/01/2027. Pas encore réglée.', 'Du 25/12/2026 au 24/01/2027.']);
  });

  it('aucun fait que la base sait rendre ne reste sans phrase, ni aucun événement d\'abonnement sans nom', () => {
    const sql = fs.readFileSync(path.join(import.meta.dirname, '../../base/migrations/0322_fiche_en_une_page.sql'), 'utf8');
    const corps = sql.slice(sql.indexOf('create function plateforme.console_histoire'));
    // Les sortes que la fonction écrit : la quatrième colonne de chaque branche, ou le nom posé dans une liste de valeurs.
    const sortes = ['appel', 'note', 'message', 'demande', 'demande_close', 'relance', 'acces_demande', 'acces_accorde', 'acces_refuse', 'acces_retire', 'rappel', 'rappel_fait', 'rappel_retire', 'facture_preparee', 'facture', 'avoir', 'reglement', 'rejet',
      'contestation', 'contestation_close', 'abonnement', 'geste'];
    for (const s of sortes) expect(corps, s).toContain(`'${s}'`);
    for (const s of sortes) for (const cote of ['equipe', 'client', 'systeme', 'outil'] as const) for (const qui of ['Nour', null]) {
      const p = dit(fait(s, { cote, qui, nature: 'paye', geste: 'clients.epingle', rang: 'j15' })).phrase;
      expect(p, `${s} ${cote}`).not.toMatch(/console\.ecran|\{|undefined/);
    }
    const natures = [...fs.readFileSync(path.join(import.meta.dirname, '../../base/migrations/0121_droits_a_leur_date.sql'), 'utf8').matchAll(/nature in \(([^)]+)\)/g)].flatMap((m) => [...(m[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((x) => x[1] ?? ''));
    expect(natures.length).toBeGreaterThan(10);
    for (const nature of natures) expect(dit(fait('abonnement', { nature })).phrase, nature).toMatch(/^[A-ZÉ][^{}.]+, par Nour Ayari$/);
  });
});

describe('les jours', () => {
  const a = (id: string, le: string, x: Partial<Fait> = {}) => fait('note', { id, le, ...x });
  it('aujourd\'hui et hier, puis le mois en cours, puis chaque mois d\'avant ; l\'heure, ou le jour', () => {
    const l = [a('1', '2026-12-28T06:31:00Z'), a('2', '2026-12-27T23:30:00Z'), a('3', '2026-12-27T10:00:00Z'), a('4', '2026-12-22T09:30:00Z'), a('5', '2026-11-03T09:30:00Z'), a('6', '2025-12-31T09:30:00Z')];
    // 23 h 30 en temps universel, le 27 : à Tunis, c'est déjà le 28.
    expect(parJour(l, AUJ).map((j) => [j.nom, j.faits.map((x) => `${x.f.id} ${x.quand}`)])).toEqual([
      ['Aujourd\'hui', ['1 07:31', '2 00:30']], ['Hier', ['3 11:00']], ['Plus tôt en décembre', ['4 mar. 22']], ['Novembre', ['5 3 nov.']], ['Décembre 2025', ['6 31 déc.']]]);
  });
  it('un fait qui n\'a qu\'un jour n\'invente pas une heure', () => {
    expect(parJour([a('1', '2026-12-28T11:00:00Z', { jourSeul: true })], AUJ)[0]?.faits[0]).toMatchObject({ quand: '', entier: '28/12/2026' });
  });
  it('la page d\'après se range dessous, sans rien écrire deux fois', () => {
    expect(ajouterPage([a('1', AUJ), a('2', AUJ)], [a('2', AUJ), a('3', AUJ)]).map((f) => f.id)).toEqual(['1', '2', '3']);
  });
});

describe('ce que la fiche calcule', () => {
  const f = (etat: string, reste: string | null, x: Partial<Facture> = {}): Facture => ({ etat, reste, numero: `F-${etat}`, montantHt: '39.000', ...x });
  it('ce qu\'elle doit : le reste des factures qui attendent, jamais d\'une annulée ni d\'un brouillon ; en millimes', () => {
    expect(sonArgent([f('en_retard', '47.410'), f('partielle', '0.590'), f('payee', '0.000'), f('annulee', '12.000'), f('a_emettre', null, { montantHt: '69.000' })], '142.230', ['47410']))
      .toEqual({ du: '48.000', dues: ['F-en_retard', 'F-partielle'], enRetard: true, brouillon: '69.000', paye: '189.640' });
    expect(sonArgent([], null, [])).toEqual({ du: '0.000', dues: [], enRetard: false, brouillon: null, paye: null });
  });
  it('ce qu\'on lui a déjà offert se compte par sorte ; rien d\'autre ne s\'y mêle', () => {
    expect(dejaOffert(['essai_commence', 'essai_prolonge', 'paye', 'mois_offert', 'essai_prolonge'].map((nature) => ({ nature })))).toEqual([{ quoi: 'mois_offert', n: 1 }, { quoi: 'essai_prolonge', n: 2 }]);
  });
  it('ses mois : les derniers, celui-ci à droite, jamais avant son inscription ; un mois sans pièce est un zéro', () => {
    const e = [{ mois: '2026-09', n: 4 }, { mois: '2026-12', n: 9 }];
    expect(sesMois(e, '2026-10-05T08:00:00Z', AUJ)).toEqual([{ mois: '2026-10', n: 0 }, { mois: '2026-11', n: 0 }, { mois: '2026-12', n: 9 }]);
    expect(sesMois(e, '2024-01-05T08:00:00Z', '2027-01-10').map((m) => m.mois)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
  });
  it('son usage se compare au sien ; un dixième d\'écart ne dit rien', () => {
    expect([{ trente: 112, avant: 75 }, { trente: 105, avant: 100 }, { trente: 95, avant: 100 }, { trente: 80, avant: 100 }, { trente: 0, avant: 0 }, null].map(tendanceDe)).toEqual(['plus', 'autant', 'autant', 'moins', 'rien', 'rien']);
  });
  it('qui entre : ses propriétaires, puis qui est freiné, puis le dernier venu', () => {
    const m = (nom: string, roles: string[], derniereConnexion: string | null) => ({ nom, email: `${nom.toLowerCase()}@exemple.tn`, roles, derniereConnexion });
    const l = quiEntre([m('Lina', ['commercial'], '2026-12-28T06:00:00Z'), m('Karim', ['comptabilite_interne'], '2026-12-01T06:00:00Z'), m('Sami', ['lecture'], null), m('Rim', ['lecture'], '2026-11-01T06:00:00Z'), m('Inès', ['proprietaire'], '2026-10-01T06:00:00Z')],
      [{ email: 'KARIM@exemple.tn', compte: 'x', erreurs: 5, jusquAu: '2026-12-28T09:00:00Z' }], AUJ);
    expect(l.map((x) => [x.m.nom, x.freine !== null, x.loin])).toEqual([['Inès', false, true], ['Karim', true, false], ['Lina', false, false], ['Rim', false, true], ['Sami', false, false]]);
  });
});
