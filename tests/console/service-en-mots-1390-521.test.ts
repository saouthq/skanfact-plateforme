// La vue d'ensemble du service, ce qu'elle calcule avant de dessiner (web/console/src/service.ts ; docs/console.md § 1.390.521) : l'état en une phrase, ce qui est
// ouvert et ce que ça change pour les clients, ce que chaque chose surveillée dit d'elle-même, les trois chiffres de l'activité, et ce qui s'est passé.
import { describe, expect, it } from 'vitest';
import { REGLES } from '../../exploitation/veille.ts';
import { texteConnu } from '../../textes/index.ts';
import '../../web/console/src/textes.ts';
import {
  chiffres, coupuresEnMots, depuisEnMots, enCeMoment, enUnePhrase, faitDe, faitDeRegle, pageDeLaBrique, parUrgence, unFait, vontBien,
  type AlerteOuverte, type EtatBrique, type Evenement, type Faits, type IncidentOuvert, type Veille,
} from '../../web/console/src/service.ts';

const net = (t: string) => t.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const AUJ = '2026-10-14';
// 10:00 à Tunis s'écrit 09:00 en temps universel.
const a = (heure: string, jour = AUJ) => new Date(`${jour}T${heure}:00+01:00`).toISOString();
const MAINTENANT = a('10:00');
const veille = (problemes: { cle: string; titre: string; grave: boolean; faire: string; depuis: string }[] = []): Veille => ({ etat: 'ok', derniere: a('09:59'), problemes });
const incident = (x: Partial<IncidentOuvert> = {}): IncidentOuvert => ({ id: 'i1', ref: 'INC-2026-004', titre: 'les factures ne partent plus', gravite: 'majeur', ouvertLe: a('08:10'), public: true, ...x });
const alerte = (x: Partial<AlerteOuverte> = {}): AlerteOuverte => ({ id: 'a1', regle: 'disques', titre: 'le disque /var est plein à 82 %', grave: false, debut: a('07:30'), prise: null, ...x });
const moment = (o: Partial<Parameters<typeof enCeMoment>[0]> = {}) => enCeMoment({ veille: veille(), incidents: [], alertes: [], cles: [], maintenant: MAINTENANT, aujourdhui: AUJ, ...o });

describe('en ce moment', () => {
  it('les incidents, puis les alertes, chacun avec ce que ça change pour les clients, depuis quand, qui s\'en occupe, et sa page', () => {
    const l = moment({
      incidents: [incident(), incident({ id: 'i2', titre: 'un partenaire lent', gravite: 'mineur', public: false, ouvertLe: a('22:10', '2026-10-13') })],
      alertes: [alerte({ id: 'a2', regle: 'sauvegarde', titre: 'la dernière sauvegarde de la base a échoué', grave: true, prise: { par: 'Walid', moi: false } }), alerte({ prise: { par: 'Amira', moi: true } }), alerte({ id: 'a3', regle: null, titre: 'une chose inconnue' })],
      cles: ['sauvegarde', 'disque:/var', 'autre'],
    });
    expect(l.map((s) => [s.sorte, s.ton, net(s.nom), s.dit === null ? null : net(s.dit), net(s.genre), net(s.depuis), s.qui === null ? null : net(s.qui), s.href])).toEqual([
      ['incident', 'mal', 'Les factures ne partent plus', 'Les clients le lisent sur la page d\'état.', 'Incident majeur', 'depuis 08:10, il y a 1 h 50', null, '#/service/incidents?sujet=i1'],
      ['incident', 'attend', 'Un partenaire lent', 'La page d\'état n\'en dit rien encore aux clients.', 'Incident mineur', 'depuis hier à 22:10, il y a 11 h 50', null, '#/service/incidents?sujet=i2'],
      ['alerte', 'mal', 'La dernière sauvegarde de la base a échoué', 'Sans elle, une erreur ou une panne grave ferait perdre les données des clients.', 'Alerte grave', 'depuis 07:30, il y a 2 h 30', 'Walid s\'en occupe', '#/service/incidents?sujet=a2'],
      ['alerte', 'attend', 'Le disque /var est plein à 82 %', 'Un disque plein arrête les écritures de la base : plus rien ne s\'enregistre.', 'Alerte', 'depuis 07:30, il y a 2 h 30', 'tu t\'en occupes', '#/service/incidents?sujet=a1'],
      // Une règle qu'on ne connaît pas : ses mots à elle, et rien d'inventé sur ce qu'elle change.
      ['alerte', 'attend', 'Une chose inconnue', null, 'Alerte', 'depuis 07:30, il y a 2 h 30', 'personne ne s\'en occupe encore', '#/service/incidents?sujet=a3'],
    ]);
    expect(l.map((s) => s.pris)).toEqual([false, false, true, true, false]);
  });

  it('ce que la veille vient de voir se dit à part, sans se redire quand c\'est déjà une alerte ouverte', () => {
    const vus = [{ cle: 'disque:/var', titre: 'le disque /var est plein à 82 %', grave: false, faire: '', depuis: a('07:30') }, { cle: 'service', titre: 'le service ne répond plus', grave: true, faire: '', depuis: a('09:59') }];
    expect(moment({ veille: veille(vus), alertes: [alerte()], cles: ['disque:/var'] }).map((s) => [s.sorte, s.ton, s.nom, s.href])).toEqual([
      ['alerte', 'attend', expect.stringContaining('/var'), '#/service/incidents?sujet=a1'], ['vu', 'mal', 'Le service ne répond plus', null]]);
    // La veille muette : ce qu'elle a écrit il y a longtemps n'est plus « en ce moment ».
    expect(moment({ veille: { etat: 'silencieuse', derniere: a('08:00') } })).toEqual([]);
  });
});

describe('depuis quand', () => {
  it('l\'heure aujourd\'hui, « hier à », puis le jour ; dans sa première minute, « à l\'instant » et jamais « il y a 0 min »', () => {
    const dit = (iso: string, maintenant = MAINTENANT) => net(depuisEnMots(iso, maintenant, AUJ));
    expect([dit(a('08:10')), dit(a('22:10', '2026-10-13')), dit(a('10:00', '2026-10-11')), dit(MAINTENANT), dit(a('09:59'))]).toEqual([
      'depuis 08:10, il y a 1 h 50', 'depuis hier à 22:10, il y a 11 h 50', 'depuis le 11 oct. à 10:00, il y a 3 j', 'depuis 10:00, à l\'instant', 'depuis 09:59, il y a 1 min']);
    // Une horloge du serveur un peu en retard sur la veille : jamais une durée négative.
    expect(dit(a('10:02'))).toBe('depuis 10:02, à l\'instant');
  });
});

describe('l\'état en une phrase', () => {
  const dire = (v: Veille, tons: ('mal' | 'attend')[]) => { const p = enUnePhrase(v, tons.map((ton) => ({ ton })), AUJ, Date.parse(MAINTENANT)); return [p.ton, net(p.dit), net(p.suite)]; };
  it('tout marche, ou combien de choses à regarder, dont combien de graves', () => {
    expect(dire(veille(), [])).toEqual(['bon', 'Tout marche', 'La veille a regardé il y a 1 min, et rien ne dépasse ses seuils.']);
    expect(dire(veille(), ['attend'])).toEqual(['attend', 'Une chose à regarder', 'La veille a regardé il y a 1 min.']);
    expect(dire(veille(), ['mal'])[1]).toBe('Une chose grave');
    expect(dire(veille(), ['mal', 'mal'])[1]).toBe('2 choses graves');
    expect(dire(veille(), ['mal', 'attend'])).toEqual(['mal', '2 choses à regarder, dont une grave', 'La veille a regardé il y a 1 min.']);
    expect(dire(veille(), ['mal', 'mal', 'attend'])[1]).toBe('3 choses à regarder, dont 2 graves');
  });
  it('sans la veille, jamais « tout marche » : non mesuré, ou elle ne répond plus ; un incident ouvert se compte quand même', () => {
    expect(dire({ etat: 'absente' }, [])).toEqual(['calme', 'Non mesuré', expect.stringMatching(/^Aucune veille ne tourne sur ce serveur/)]);
    expect(dire({ etat: 'absente' }, ['mal']).slice(0, 2)).toEqual(['mal', 'Une chose grave']);
    expect(dire({ etat: 'silencieuse', derniere: a('08:00') }, [])).toEqual(['mal', 'La veille ne répond plus', expect.stringMatching(/^Son dernier passage : aujourd'hui, 08:00\. /)]);
  });
});

const FAITS: Faits = {
  aujourdhui: AUJ, dernier: { minute: a('09:59'), version: 'ccccccc', certificat: '2026-12-14', archiveLe: a('09:58'), regles: { pannes: { etat: 'calme', part: 0.002, n: 130 }, temps: { etat: 'calme', p95: 100, lectures: 60 } } },
  nuit: { jour: AUJ, sauvegarde: { le: a('03:19'), ok: true }, horsMachine: { le: a('03:24'), ok: true }, copieDeBase: { le: a('01:31'), ok: true }, restauration: null },
  exercice: { jour: '2026-10-02', restauration: { le: a('04:05', '2026-10-02'), ok: true } },
  machine: { minute: a('09:59'), repond: true, charge: 0.4, memoire: 50, processeurs: 4, disques: [{ point: '/', pourcent: 41 }, { point: '/var', pourcent: 62 }] },
  jour: { mesurees: 600, bas: 3 }, enLigne: { version: 'ccccccc', depuis: a('07:25', '2026-10-13'), vueArriver: true }, numeros: { ccccccc: '1.4.2' },
};
const IDS = ['programme', 'requetes', 'mises-a-jour', 'sauvegarde', 'a-la-minute', 'hors-machine', 'restauration', 'disques', 'certificat', 'chaines'] as const;
const dits = (f: Faits) => Object.fromEntries(IDS.map((id) => [id, net(faitDe({ id, ouvertes: [] }, f).texte)]));

describe('ce que SkanFact surveille', () => {
  it('chaque chose dit ce que la veille en a relevé, en mots simples', () => {
    expect(dits(FAITS)).toEqual({
      programme: 'il a répondu 597 minutes sur 600 aujourd\'hui', requetes: '0,2 % de pannes, 95 % en moins de 100 ms', 'mises-a-jour': 'la dernière : v1.4.2, arrivée hier, 07:25',
      sauvegarde: 'la dernière : aujourd\'hui, 03:19, réussie', 'a-la-minute': 'la dernière copie : aujourd\'hui, 09:58', 'hors-machine': 'celle du 14/10/2026 est arrivée',
      restauration: 'le dernier, le 02/10/2026 : réussi', disques: '/ 41 % · /var 62 %', certificat: 'il expire le 14/12/2026, dans 61 jours', chaines: 'toutes relues, chaque heure',
    });
    // (02/01/2027) Une sauvegarde faite, et rien de parti : les mots de « Sauvegardes », jamais « chaque sauvegarde, sur un autre site ».
    expect(dits({ ...FAITS, nuit: FAITS.nuit && { ...FAITS.nuit, horsMachine: null } })['hors-machine']).toBe('rien ne sort de la machine : la perdre, c\'est tout perdre');
    // Une version déjà là au premier relevé : on ne dit pas quand elle est arrivée.
    expect(net(faitDeRegle('installation', { ...FAITS, enLigne: { version: 'ccccccc', depuis: a('07:25'), vueArriver: false } })?.texte ?? '')).toBe('celle qui tourne : v1.4.2');
  });
  it('rien de relevé : ce qu\'elle surveille, jamais un fait inventé ; une alerte ouverte parle d\'abord', () => {
    const rien: Faits = { aujourdhui: AUJ, dernier: null, nuit: null, exercice: null, machine: null, jour: null, enLigne: null, numeros: undefined };
    for (const id of IDS) expect(texteConnu(`console.ecran.service.brique.${id}.quoi`), id).toBe(true);
    expect(dits(rien)).toMatchObject({ programme: 'le serveur de l\'application, interrogé chaque minute', 'mises-a-jour': 'chaque version s\'installe toute seule', 'a-la-minute': 'chaque changement de la base, copié aussitôt' });
    expect(faitDe({ id: 'disques', ouvertes: [{ titre: 'le disque /var est plein à 82 %', grave: false, faire: '', debut: a('07:30') }] }, FAITS)).toEqual({ texte: 'le disque /var est plein à 82 %', donnee: true });
  });
  it('ce qui ne va pas passe devant, le reste garde son ordre ; et combien vont bien', () => {
    const b = (id: string, etat: EtatBrique) => ({ id, etat });
    const l = [b('a', 'bon'), b('b', 'nonmesure'), b('c', 'attention'), b('d', 'bon'), b('e', 'grave')];
    expect(parUrgence(l).map((x) => x.id)).toEqual(['e', 'c', 'a', 'b', 'd']);
    expect(l.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect([net(vontBien(l)), net(vontBien([b('a', 'nonmesure')]))]).toEqual(['2 sur 5 vont bien', 'rien de mesuré']);
  });
  it('chaque règle de la veille a son enjeu écrit, et chaque chose sa page, ou se lit ici même', () => {
    for (const r of REGLES.filter((x) => x.branchee)) for (const c of ['nom', 'enjeu']) expect(texteConnu(`console.ecran.service.regle.${r.id}.${c}`), `${r.id}.${c}`).toBe(true);
    expect(Object.fromEntries(IDS.map((id) => [id, pageDeLaBrique(id)?.href.replace('#/service/', '') ?? null]))).toEqual({
      programme: null, requetes: 'performances', 'mises-a-jour': 'versions', sauvegarde: 'sauvegardes', 'a-la-minute': 'sauvegardes', 'hors-machine': 'sauvegardes', restauration: 'sauvegardes', disques: null,
      certificat: 'securite', chaines: 'securite' });
    for (const id of IDS) { const p = pageDeLaBrique(id); if (p) expect(texteConnu(`console.ecran.service.vs.page.${p.cle}`), id).toBe(true); }
  });
});

describe('l\'activité, en trois chiffres', () => {
  const total = { n: 8015, pannes: 69, partPannes: 69 / 8015, lectures: 2649, p50: 40, p95: 100, sousBudget: 1 };
  const c = (o: Partial<Parameters<typeof chiffres>[0]> = {}) => chiffres({ total, trafic: { parMinute: 0.7, minutes: 59 }, periode: '24h', budget: 300, seuils: { pannes: 0.01, lectures: 20 }, ...o }).map((x) => [x.mesure, net(x.valeur), net(x.sous), x.mal]);
  it('chacun dit ce qu\'il compte, et son seuil', () => {
    expect(c()).toEqual([
      ['requetes', '8 015', '5,6 par minute en moyenne, 0,7 sur la dernière heure', false], ['temps', '100 ms', 'Pour 95 % des listes et des fiches ; promis : 300 ms', false],
      ['pannes', '0,86 %', '69 sur 8 015 requêtes ; alerte à plus de 1 %', false]]);
    // Sur une heure, la moyenne EST la dernière heure : une seule fois, sur les minutes finies.
    expect(c({ periode: '1h' })[0]).toEqual(['requetes', '8 015', '0,7 par minute en moyenne', false]);
  });
  it('plus lent que promis ou au-dessus du seuil, il le dit et se colore ; sans mesure, un tiret et sa raison', () => {
    expect(c({ total: { ...total, p95: 800, partPannes: 0.012, pannes: 96 } }).slice(1)).toEqual([
      ['temps', '800 ms', 'Pour 95 % des listes et des fiches : plus lent que promis, 300 ms', true], ['pannes', '1,20 %', '96 sur 8 015 requêtes ; alerte à plus de 1 %', true]]);
    expect(c({ total: { ...total, p95: null, lectures: 12 } })[1]).toEqual(['temps', '—', 'Trop peu de listes et de fiches lues sur la période (12, il en faut 20) pour un temps de réponse fiable.', false]);
    expect(c({ total: { n: 0, pannes: 0, partPannes: null, lectures: 0, p50: null, p95: null, sousBudget: null }, trafic: { parMinute: 0, minutes: 0 } })).toEqual([
      ['requetes', '0', 'Aucune requête sur la période.', false], ['temps', '—', 'Aucune liste ni fiche lue sur la période : pas de temps de réponse à montrer.', false], ['pannes', '—', 'Aucune requête sur la période.', false]]);
  });
});

describe('les trente jours, et ce qui s\'est passé', () => {
  const j = (o: Partial<Parameters<typeof coupuresEnMots>[0]> = {}) => coupuresEnMots({ taux: 0.99, mesurees: 43_200, bas: 0, coupures: 0, derniere: null, possibles: 43_200, aujourdhui: AUJ, ...o }).map(net);
  it('combien de fois il n\'a pas répondu, la dernière, et sur combien de minutes on le sait quand il en manque', () => {
    expect(j()).toEqual(['Aucune minute sans réponse.']);
    expect(j({ bas: 3, coupures: 1, derniere: { debut: a('04:12'), minutes: 3 } })).toEqual(['Une coupure en 30 jours : 3 min, aujourd\'hui, 04:12.']);
    expect(j({ bas: 21, coupures: 2, derniere: { debut: a('04:12', '2026-10-13'), minutes: 3 }, mesurees: 43_000 })).toEqual([
      '2 coupures en 30 jours, 21 min en tout ; la dernière : 3 min, hier, 04:12.', 'Mesurée sur 43 000 des 43 200 minutes de la période ; les autres n\'ont pas été relevées.']);
    // Rien de relevé : ni bon, ni mauvais, et aucun chiffre.
    expect(j({ taux: null, mesurees: 0 })).toEqual(['La veille n\'a rien relevé : ni bon, ni mauvais.']);
  });
  it('un fait dit ce que c\'est, ce qui en a été, et mène à la page qui le raconte', () => {
    const f = (e: Evenement) => { const x = unFait(e, 0, { ccccccc: '1.4.2' }); return [x.ton, net(x.nom), x.donnee, x.dit === null ? null : net(x.dit), x.href]; };
    const le = a('09:00');
    expect(f({ le, type: 'incident', id: 'i', ref: 'INC-2026-004', titre: 'les factures ne partaient plus', gravite: 'majeur', minutes: 125 })).toEqual(['mal', 'Les factures ne partaient plus', true, 'Incident majeur, clos en 2 h 05', '#/service/incidents?vue=passes']);
    expect(f({ le, type: 'incident', id: 'i', ref: 'INC-2026-005', titre: 'un partenaire lent', gravite: 'mineur', minutes: 20 }).slice(0, 4)).toEqual(['attend', 'Un partenaire lent', true, 'Incident mineur, clos en 20 min']);
    expect(f({ le, type: 'alerte', id: 'x', titre: 'le disque se remplit', grave: false, brique: 'disques', minutes: 50 }).slice(0, 4)).toEqual(['attend', 'Le disque se remplit', true, 'Alerte réglée en 50 min']);
    expect(f({ le, type: 'alerte', id: 'x', titre: 'la sauvegarde a échoué', grave: true, brique: 'sauvegarde', minutes: 1440 }).slice(0, 4)).toEqual(['mal', 'La sauvegarde a échoué', true, 'Alerte grave, réglée en 1 j']);
    expect(f({ le, type: 'maintenance', id: 'm', titre: 'un disque plus grand', minutes: 30 })).toEqual(['calme', 'Un disque plus grand', true, 'Maintenance, 30 min', '#/service/incidents?vue=etat']);
    expect(f({ le, type: 'versions', version: 'ccccccc', n: 1 })).toEqual(['bon', 'Nouvelle version : v1.4.2', false, null, '#/service/versions']);
    expect(f({ le, type: 'versions', version: 'ddddddd1234', n: 3 })[1]).toBe('3 nouvelles versions, la dernière : ddddddd');
    expect(f({ le, type: 'retour', version: 'ccccccc' }).slice(0, 4)).toEqual(['attend', 'Retour à v1.4.2', false, 'Une version d\'avant a été remise.']);
    expect(f({ le, type: 'exercice', ok: true }).slice(0, 2)).toEqual(['bon', 'Exercice de restauration réussi']);
    expect(f({ le, type: 'exercice', ok: false }).slice(0, 2)).toEqual(['mal', 'Exercice de restauration en échec']);
    expect(f({ le, type: 'nuit', jour: '2026-10-01', manque: ['copieDeBase', 'horsMachine'] })).toEqual(['mal', 'Nuit du 30/09 au 01/10', false, 'La copie de base a échoué ; la copie n\'est pas arrivée hors de la machine', '#/service/sauvegardes']);
    expect(f({ le, type: 'nuit', jour: '2026-10-13', manque: ['sauvegarde'] }).slice(1, 4)).toEqual(['Nuit du 12 au 13/10', false, 'La sauvegarde a échoué']);
  });
});
