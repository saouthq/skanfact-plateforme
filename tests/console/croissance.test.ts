// « Croissance » (1.390.517 ; base 0338 ; serveur/console/croissance.ts ; docs/console.md) : est-ce que SkanFact grandit, mois par mois, et pourquoi on le quitte.
// Pur : l'état d'un mois passé se relit dans l'histoire, et redonne demain le même chiffre. Ce que la base rend, sur de vraies factures, et à qui : croissance-base.test.ts.

import { describe, expect, it } from 'vitest';
import { REGLES_DE_DEPART } from '../regles-de-depart.ts';
import { plusJours, plusMois } from '../../serveur/abonnement/etat.ts';
import { croissance, debutDeLecture, estAbonne, lireCroissance, moisMontres, NOMS_MONTRES, type MoisDeCroissance } from '../../serveur/console/croissance.ts';
import { lireEntreprises } from '../../serveur/console/decider.ts';

const JOUR = '2026-10-15';
// ── Une histoire d'abonnement, écrite comme la base la garde : chaque geste laisse la ligne entière ─────────────────────
type Ligne = { essai_jusqu_au: string | null; paye_jusqu_au: string | null; offre: string | null; periodicite: string | null; resilie_le: string | null; suspendu_le: string | null; offert: boolean;
  delai_echeance: string | null; delai_jusqu_au: string | null };
type Evenement = { entreprise: string; le: string; nature: string; apres: Record<string, unknown>; ht?: string | null; remiseHt?: string; remiseTaux?: number; rattrapageHt?: string | null; grilleHt?: string | null };
const DEPART: Ligne = { essai_jusqu_au: null, paye_jusqu_au: null, offre: null, periodicite: null, resilie_le: null, suspendu_le: null, offert: false, delai_echeance: null, delai_jusqu_au: null };
let n = 0;
class Client {
  readonly id: string;
  readonly nom: string;
  readonly creeLe: string;
  readonly evenements: Evenement[] = [];
  private ligne: Ligne = { ...DEPART };
  private readonly autre: Record<string, unknown>;
  constructor(nom: string, creeLe: string, essaiJusquAu: string | null = plusJours(creeLe, 30), autre: Record<string, unknown> = {}) {
    this.id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    this.nom = nom;
    this.creeLe = creeLe;
    this.autre = autre;
    this.ligne.essai_jusqu_au = essaiJusquAu;
    // La création de l'essai ne dit que son dernier jour (0082) : tout le reste se lit par-dessus.
    this.evenements.push({ entreprise: this.id, le: creeLe, nature: 'essai_commence', apres: { essaiJusquAu } });
  }
  fait(le: string, nature: string, change: Partial<Ligne>, plus: Partial<Evenement> = {}, enPlus: Record<string, unknown> = {}): this {
    this.ligne = { ...this.ligne, ...change };
    this.evenements.push({ entreprise: this.id, le, nature, apres: { ...this.ligne, ...enPlus }, ...plus });
    return this;
  }
  // Une facture d'abonnement payée : 39 DT au mois, 390 à l'année, sauf dit autrement (en millimes, hors taxes).
  paye(le: string, debut: string, fin: string, { offre = 'essentiel', periodicite = 'mensuel', ...plus }: Partial<Evenement> & { offre?: string; periodicite?: string } = {}): this {
    return this.fait(le, 'paye', { paye_jusqu_au: fin, offre, periodicite, resilie_le: null, suspendu_le: null }, { ht: periodicite === 'mensuel' ? '39000' : '390000', ...plus }, { debut, fin });
  }
  // Payé mois après mois, depuis ce jour-là.
  auMois(du: string, mois: number, plus: Partial<Evenement> = {}): this {
    for (let i = 0; i < mois; i++) this.paye(plusMois(du, i), plusMois(du, i), plusJours(plusMois(du, i + 1), -1), plus);
    return this;
  }
  // Ce que la console sait de lui ce jour-là : la ligne laissée par le dernier geste.
  le(jour: string): Record<string, unknown> {
    const l = this.evenements.filter((e) => e.le <= jour).reduce<Record<string, unknown>>((s, e) => ({ ...s, ...e.apres }), {});
    return { id: this.id, raisonSociale: this.nom, matricule: null, active: true, creeLe: this.creeLe, organisation: { id: 'o', type: 'independant', nom: this.nom }, tenuePar: null, proprietaire: null, membres: 1, pieces: 0,
      ...this.autre,
      faits: { connu: true, essaiJusquAu: l.essai_jusqu_au ?? l.essaiJusquAu ?? null, payeJusquAu: l.paye_jusqu_au ?? null, offre: l.offre ?? null, periodicite: l.periodicite ?? null, resilieLe: l.resilie_le ?? null,
        suspenduLe: l.suspendu_le ?? null, offert: l.offert === true, bacASable: false, tenuParCabinet: false, delai: { echeance: l.delai_echeance ?? null, jusquAu: l.delai_jusqu_au ?? null }, ...(this.autre.faits as object | undefined) } };
  }
}
type Reste = { cabinets?: unknown[]; servent?: unknown[]; sorties?: unknown[] };
const lue = (clients: readonly Client[], jour: string) => lireEntreprises(clients.filter((c) => c.creeLe <= jour).map((c) => c.le(jour)), jour, REGLES_DE_DEPART);
const vue = (clients: readonly Client[], jour = JOUR, reste: Reste = {}, argent: Parameters<typeof croissance>[2] = [], mois?: string[], editeur: string | null = null) =>
  croissance(lue(clients, jour), lireCroissance({ evenements: clients.flatMap((c) => c.evenements).filter((e) => e.le <= jour).sort((a, b) => a.le.localeCompare(b.le)), ...reste }), argent, jour, mois, editeur);
const leMois = (c: ReturnType<typeof croissance>, m: string): MoisDeCroissance => { const x = c.mois.find((y) => y.mois === m); if (!x) throw new Error(`le mois ${m} est attendu`); return x; };
const noms = (l: { noms: { nom: string }[] }) => l.noms.map((x) => x.nom);
const enMillimes = (t: string) => Math.round(Number(t) * 1000);

describe('les abonnés, à la fin de chaque mois', () => {
  it('une période payée qui court, ou sa grâce ; résilié, il part le lendemain de son dernier jour payé ; un essai n\'est pas un abonné', () => {
    const clients = [
      new Client('Fidèle', '2026-06-01').auMois('2026-07-10', 4),
      // Payé jusqu'au 25 août, sept jours de grâce : encore là le 31 août, parti le 30 septembre.
      new Client('Oublieux', '2026-06-01').auMois('2026-07-26', 1),
      // Résilié le 3 août, payé jusqu'au 25 août : il part en août, sans grâce.
      new Client('Résilié', '2026-06-01').auMois('2026-07-26', 1).fait('2026-08-03', 'resilie', { resilie_le: '2026-08-03' }),
      // Suspendu par la direction : tout de suite, quoi qu'il ait payé.
      new Client('Suspendu', '2026-06-01').paye('2026-07-05', '2026-07-05', '2027-07-04', { periodicite: 'annuel' }).fait('2026-09-12', 'suspendu', { suspendu_le: '2026-09-12' }),
      // Un délai accordé recule la lecture seule : encore abonné fin septembre.
      new Client('Patienté', '2026-06-01').auMois('2026-07-26', 1).fait('2026-09-01', 'delai', { delai_echeance: '2026-08-25', delai_jusqu_au: '2026-10-05' }),
      // Sa grâce est finie, mais il a choisi son offre et notre facture n'est pas encore partie : ce mois-ci, il est ouvert, comme partout dans la console.
      new Client('Attend sa facture', '2026-06-01', '2026-07-01', { faits: { attente: { choixLe: '2026-10-05', factureLe: null } } }).auMois('2026-09-02', 1),
      new Client('En essai', '2026-08-20'),
      // Son essai est fini, il est dans les sept jours qui suivent : en retard, mais jamais abonné.
      new Client('Essai fini', '2026-06-01', '2026-08-28'),
    ];
    const c = vue(clients);
    const abonnes = (m: string) => clients.filter((x) => { const e = lue([x], m)[0]; return e ? estAbonne(e.etat) : false; }).map((x) => x.nom);
    expect(abonnes('2026-08-31')).toEqual(['Fidèle', 'Oublieux', 'Suspendu', 'Patienté']);
    expect(c.mois.map((m) => `${m.mois} : ${m.abonnes}, dont ${m.enRetard} en retard`)).toEqual(['2026-06 : 0, dont 0 en retard', '2026-07 : 5, dont 0 en retard', '2026-08 : 4, dont 2 en retard', '2026-09 : 3, dont 1 en retard', '2026-10 : 2, dont 1 en retard']);
    expect(noms(leMois(c, '2026-07').arrives)).toEqual(['Fidèle', 'Oublieux', 'Patienté', 'Résilié', 'Suspendu']);
    expect(['2026-08', '2026-09', '2026-10'].map((m) => leMois(c, m).partis.noms.map((p) => `${p.nom} : ${p.raison}`))).toEqual([['Résilié : resilie'], ['Oublieux : non_renouvele', 'Suspendu : suspendu'], ['Patienté : non_renouvele']]);
  });

  it('un mois fini redonne demain le même chiffre : relu plus tard, il dit ce que disait la console ce jour-là, sur cent clients au hasard', () => {
    // Un tirage qui se rejoue : le même à chaque fois.
    let graine = 20261231;
    const hasard = (max: number) => { graine = (graine * 1103515245 + 12345) % 2147483648; return Math.floor((graine / 2147483648) * max); };
    const FIN = '2026-12-31';
    const clients = Array.from({ length: 100 }, (_, i) => {
      const c = new Client(`Client ${i}`, plusJours('2026-01-05', hasard(240)));
      let jour = plusJours(c.creeLe, 5 + hasard(60)), fin = '';
      while (jour < FIN) {
        const annuel = hasard(4) === 0, geste = hasard(10);
        if (geste < 7 || !fin) {
          // Payé à l'heure, en retard, ou d'avance ; un mois ou un an.
          const debut = fin && jour <= plusJours(fin, 7) ? plusJours(fin, 1) : jour;
          fin = plusJours(plusMois(debut, annuel ? 12 : 1), -1);
          c.paye(jour, debut, fin, { periodicite: annuel ? 'annuel' : 'mensuel', offre: hasard(3) ? 'essentiel' : 'complet', ht: String(39000 + hasard(200) * 100) });
          jour = plusJours(fin, hasard(25) - 8);
          continue;
        }
        if (geste === 7) c.fait(jour, 'resilie', { resilie_le: jour });
        else if (geste === 8) c.fait(jour, 'suspendu', { suspendu_le: jour });
        else c.fait(jour, 'delai', { delai_echeance: fin, delai_jusqu_au: plusJours(fin, 10 + hasard(30)) });
        jour = plusJours(jour, 1 + hasard(45));
      }
      return c;
    });
    const apres = vue(clients, FIN);
    expect(apres.mois).toHaveLength(12);
    const suivis = (m: MoisDeCroissance) => ({ mois: m.mois, abonnes: m.abonnes, enRetard: m.enRetard, parAnHt: m.parAnHt, parAnDePlus: m.parAnDePlus, sansPrix: m.sansPrix, arrives: m.arrives, partis: m.partis.noms.map((p) => [p.nom, p.raison]) });
    let avant = 0, avantParAn = 0;
    for (const m of apres.mois) {
      const jour = plusJours(plusMois(`${m.mois}-01`, 1), -1);
      // La console, telle qu'elle était ce soir-là : l'état de chacun est celui d'aujourd'hui, pas celui de l'histoire.
      const alors = vue(clients, jour, {}, [], apres.mois.map((x) => x.mois).filter((x) => x <= m.mois));
      expect(suivis(m), m.mois).toEqual(suivis(leMois(alors, m.mois)));
      expect(m.abonnes, m.mois).toBe(lue(clients, jour).filter((e) => estAbonne(e.etat)).length);
      // Ceux du mois d'avant, plus les arrivés, moins les partis ; et le montant suit.
      expect(m.abonnes, m.mois).toBe(avant + m.arrives.n - m.partis.n);
      expect(enMillimes(m.parAnHt), m.mois).toBe(avantParAn + enMillimes(m.parAnDePlus));
      avant = m.abonnes; avantParAn = enMillimes(m.parAnHt);
    }
    // Le tirage dit quelque chose : des arrivées, des départs, des retards, des retours.
    expect([apres.mois.some((m) => m.partis.n > 3), apres.mois.some((m) => m.enRetard > 1), apres.mois.flatMap((m) => m.arrives.noms).some((a) => a.retour)]).toEqual([true, true, true]);
    // Chaque départ a sa ligne dans « Pourquoi ils partent ».
    expect(apres.departs.reduce((s, d) => s + d.clients.n, 0)).toBe(apres.mois.reduce((s, m) => s + m.partis.n, 0));
  });
});

describe('ce qu\'ils paient par an', () => {
  it('la facture de la période qui court, ramenée à l\'année, remise déduite ; le rattrapage d\'un module ne compte pas ; payée d\'avance, elle attend son premier jour', () => {
    const an = (c: Client, jour = JOUR) => { const m = vue([c], jour).mois.at(-1); return [m?.abonnes, m?.parAnHt, m?.sansPrix]; };
    expect(an(new Client('Au mois', '2026-08-01').paye('2026-10-01', '2026-10-01', '2026-10-31'))).toEqual([1, '468.000', 0]);
    expect(an(new Client('À l\'année', '2026-08-01').paye('2026-10-01', '2026-10-01', '2027-09-30', { periodicite: 'annuel' }))).toEqual([1, '390.000', 0]);
    // 39 + 15 (la paie) + 10,161 de rattrapage, au mois : 54 × 12.
    expect(an(new Client('Rattrapé', '2026-08-01').paye('2026-10-01', '2026-10-01', '2026-10-31', { ht: '64161', rattrapageHt: '10161' }))).toEqual([1, '648.000', 0]);
    // La même avec 20 % de remise : la facture dit 51,329 (64,161 moins 12,832) ; ce qui revient, 54 moins 20 % : 43,200 × 12.
    expect(an(new Client('Remisé', '2026-08-01').paye('2026-10-01', '2026-10-01', '2026-10-31', { ht: '51329', remiseHt: '12832', remiseTaux: 20, rattrapageHt: '10161' }))).toEqual([1, '518.400', 0]);
    // Noté à la main, sans facture d'ici : le prix de la grille ; sans prix du tout, il est abonné et le dit.
    expect(an(new Client('Virement', '2026-08-01').paye('2026-10-01', '2026-10-01', '2026-10-31', { ht: null, grilleHt: '39000' }))).toEqual([1, '468.000', 0]);
    expect(an(new Client('Sans prix', '2026-08-01').paye('2026-10-01', '2026-10-01', '2026-10-31', { ht: null, grilleHt: null }))).toEqual([1, '0.000', 1]);
    // Payé le 10 octobre pour l'année qui commence le 1er novembre : en octobre, il paie encore son mois.
    const avance = new Client('D\'avance', '2026-08-01').paye('2026-10-01', '2026-10-01', '2026-10-31').paye('2026-10-10', '2026-11-01', '2027-10-31', { periodicite: 'annuel' });
    expect(an(avance)).toEqual([1, '468.000', 0]);
    expect(an(avance, '2026-11-01')).toEqual([1, '390.000', 0]);
    // Ce que chaque mois dit de plus, ou de moins, que celui d'avant.
    const c = vue([avance, new Client('Parti', '2026-07-01').auMois('2026-08-01', 1)], '2026-11-02');
    expect(c.mois.map((m) => `${m.mois} ${m.parAnHt} ${m.parAnDePlus}`)).toEqual(['2026-07 0.000 0.000', '2026-08 468.000 468.000', '2026-09 0.000 -468.000', '2026-10 468.000 468.000', '2026-11 390.000 -78.000']);
  });

  it('un cabinet qui paie ses dossiers est un abonné ; ses dossiers ne sont pas des clients de plus', () => {
    const tenu = new Client('Dossier tenu', '2026-07-01', '2026-07-31', { faits: { tenuParCabinet: true } });
    const cabinet = (plus: object = {}) => ({ cabinet: 'c1', nom: 'Cabinet Azur', payeLe: '2026-08-20', debut: '2026-08-12', fin: '2027-08-11', jusquAu: '2027-08-18', ht: '185000', rattrapageHt: '65000', ...plus });
    const c = vue([tenu], JOUR, { cabinets: [cabinet()] });
    expect(c.mois.map((m) => [m.mois, m.abonnes, m.parAnHt, m.inscrits.n])).toEqual([['2026-07', 0, '0.000', 0], ['2026-08', 1, '120.000', 0], ['2026-09', 1, '120.000', 0], ['2026-10', 1, '120.000', 0]]);
    expect(leMois(c, '2026-08').arrives.noms).toEqual([{ id: 'c1', nom: 'Cabinet Azur', cabinet: true, offre: null, parAnHt: '120.000', retour: false }]);
    // Sa période finie depuis plus longtemps que son délai : il est parti, sans avoir renouvelé.
    const parti = vue([tenu], JOUR, { cabinets: [cabinet({ fin: '2026-08-31', jusquAu: '2026-09-07' })] });
    expect(leMois(parti, '2026-09').partis.noms).toMatchObject([{ id: 'c1', cabinet: true, raison: 'non_renouvele', cause: null }]);
  });
});

describe('pourquoi ils partent', () => {
  it('la raison notée pendant CET abonnement-là : qui part, revient et repart ne traîne pas celle d\'avant ; sans raison notée, l\'état la dit', () => {
    const va = new Client('Va et vient', '2026-01-05').auMois('2026-02-01', 1).auMois('2026-06-01', 2);
    const sortie = (le: string, cause: string, dit: string) => ({ entreprise: va.id, le, cause, dit });
    const partis = (sorties: unknown[]) => vue([va], JOUR, { sorties }).mois.flatMap((m) => m.partis.noms.map((p) => `${m.mois} ${p.raison} ${p.cause ?? '—'} ${p.dit ?? '—'}`));
    // Payé en février (parti en mars), revenu en juin et juillet (parti en août).
    expect(partis([])).toEqual(['2026-03 non_renouvele — —', '2026-08 non_renouvele — —']);
    expect(partis([sortie('2026-03-20', 'prix', 'Trop cher')])).toEqual(['2026-03 non_renouvele prix Trop cher', '2026-08 non_renouvele — —']);
    // Notée après son départ, avant son retour : c'est encore la raison de mars. Notée pendant son second abonnement : celle d'août.
    expect(partis([sortie('2026-05-31', 'prix', 'Trop cher'), sortie('2026-06-02', 'manque', 'Pas de tailles')])).toEqual(['2026-03 non_renouvele prix Trop cher', '2026-08 non_renouvele manque Pas de tailles']);
    // Deux sorties pour le même départ : la dernière.
    expect(partis([sortie('2026-07-10', 'prix', 'Trop cher'), sortie('2026-09-15', 'fermeture', 'On ferme')])).toEqual(['2026-03 non_renouvele — —', '2026-08 non_renouvele fermeture On ferme']);
    expect(leMois(vue([va]), '2026-06').arrives.noms).toMatchObject([{ nom: 'Va et vient', retour: true }]);
    expect(leMois(vue([va]), '2026-02').arrives.noms).toMatchObject([{ retour: false }]);
  });

  it('les causes, de la plus fréquente à la moins fréquente, « raison pas notée » en dernier ; un abonnement offert ou suspendu se dit', () => {
    const parti = (nom: string) => new Client(nom, '2026-06-01').auMois('2026-07-01', 1);
    const [a, b, c, d, e, f] = ['Ali', 'Béa', 'Cyrine', 'Dali', 'Élyes', 'Fatma'].map(parti);
    if (!a || !b || !c || !d || !e || !f) throw new Error('six clients attendus');
    const offert = new Client('Offert', '2026-06-01').auMois('2026-07-01', 2).fait('2026-08-20', 'offert', { offert: true });
    const v = vue([a, b, c, d, e, f, offert], JOUR, { sorties: [{ entreprise: a.id, le: '2026-08-02', cause: 'prix', dit: 'Trop cher' }, { entreprise: b.id, le: '2026-08-02', cause: 'manque', dit: 'Pas de tailles' },
      { entreprise: c.id, le: '2026-08-02', cause: 'manque', dit: 'Pas de couleurs' }, { entreprise: d.id, le: 'pas un jour', cause: 'prix', dit: 'x' }, { entreprise: e.id, le: '2026-08-02', cause: 'inconnue', dit: 'x' }] });
    expect(v.departs.map((x) => `${x.cause} ${x.clients.n} ${noms(x.clients).join(', ')}`)).toEqual(['manque 2 Béa, Cyrine', 'prix 1 Ali', 'sans 4 Dali, Élyes, Fatma, Offert']);
    expect(leMois(v, '2026-08').partis.noms.find((p) => p.nom === 'Offert')?.raison).toBe('offert');
  });

  it('une longue liste de noms s\'arrête à quarante, et son compte dit combien ils sont en tout, dans les causes aussi', () => {
    const foule = Array.from({ length: NOMS_MONTRES + 5 }, (_, i) => new Client(`Client ${String(i).padStart(2, '0')}`, '2026-06-01').auMois('2026-07-01', 1));
    const v = vue(foule);
    expect([leMois(v, '2026-06').inscrits.n, leMois(v, '2026-06').inscrits.noms.length, leMois(v, '2026-07').arrives.n, leMois(v, '2026-07').arrives.noms.length]).toEqual([45, 40, 45, 40]);
    expect([leMois(v, '2026-08').partis.n, leMois(v, '2026-08').partis.noms.length, v.departs[0]?.clients.n, v.departs[0]?.clients.noms.length]).toEqual([45, 40, 45, 40]);
  });
});

describe('les inscriptions, les essais, et qui s\'en sert', () => {
  it('ni l\'entreprise SkanFact, ni un bac à sable, ni un dossier tenu par un cabinet ; la semaine depuis lundi, contre celle d\'avant', () => {
    const skanfact = new Client('SkanFact', '2026-10-12');
    const clients = [skanfact, new Client('Bac à sable', '2026-10-12', null, { faits: { bacASable: true } }), new Client('Dossier tenu', '2026-10-12', null, { faits: { tenuParCabinet: true } }),
      ...['2026-10-15', '2026-10-12', '2026-10-11', '2026-10-05', '2026-10-04', '2026-09-30'].map((j) => new Client(`Inscrite le ${j}`, j)), new Client('Offerte', '2026-10-13').fait('2026-10-14', 'offert', { offert: true })];
    const servent = clients.flatMap((c) => ['2026-09', '2026-10'].map((mois) => ({ entreprise: c.id, mois }))).filter((x) => x.entreprise !== clients[4]?.id);
    const v = vue(clients, JOUR, { servent }, [], undefined, skanfact.id);
    expect(leMois(v, '2026-10').inscrits.n).toBe(6);
    expect(leMois(v, '2026-09').inscrits.n).toBe(1);
    expect(v.semaine).toEqual({ inscrits: 3, avant: 2 });
    // Sept entreprises comptent ; une ne s'en est pas servie.
    expect(leMois(v, '2026-10').servent).toBe(6);
    // Sans entreprise désignée, SkanFact elle-même se compterait : c'est bien elle qu'on retire.
    expect(leMois(vue(clients, JOUR, { servent }), '2026-10').inscrits.n).toBe(7);
  });

  it('un essai compte dans le mois de son dernier jour, une fois ce jour passé ; réussi s\'il a payé depuis ; une entreprise offerte n\'en est pas un', () => {
    const clients = [new Client('Réussi', '2026-08-10', '2026-09-09').paye('2026-10-02', '2026-10-02', '2026-11-01'), new Client('Sans suite', '2026-08-31', '2026-09-30'), new Client('Fini hier', '2026-09-14', '2026-10-14'),
      new Client('Finit ce soir', '2026-09-15', '2026-10-15'), new Client('Offerte', '2026-08-05', '2026-09-04').fait('2026-08-06', 'offert', { offert: true })];
    const v = vue(clients);
    expect(leMois(v, '2026-09').essais).toMatchObject({ finis: 2, abonnes: 1, sans: { n: 1, noms: [{ nom: 'Sans suite' }] } });
    expect(leMois(v, '2026-10').essais).toMatchObject({ finis: 1, abonnes: 0, sans: { n: 1, noms: [{ nom: 'Fini hier' }] } });
    expect(leMois(v, '2026-08').essais).toMatchObject({ finis: 0, abonnes: 0, sans: { n: 0, noms: [] } });
    // Celui de septembre qui paie plus tard réussit en septembre : c'est la seule chose d'un mois fini qui bouge encore.
    clients[1]?.paye('2026-10-20', '2026-10-20', '2026-11-19');
    expect(leMois(vue(clients, '2026-10-21'), '2026-09').essais).toMatchObject({ finis: 2, abonnes: 2, sans: { n: 0 } });
  });
});

describe('les mois montrés, et l\'argent', () => {
  it('douze mois au plus, à partir de la première inscription ; la base lit depuis le mois d\'avant, pour savoir qui arrive', () => {
    const inscrites = (...jours: string[]) => lue(jours.map((j) => new Client(`Le ${j}`, j)), JOUR);
    expect(moisMontres(inscrites('2026-09-30', '2026-08-02'), JOUR)).toEqual(['2026-08', '2026-09', '2026-10']);
    expect(moisMontres([], JOUR)).toEqual(['2026-10']);
    const long = moisMontres(inscrites('2024-01-01'), '2026-02-28');
    expect([long.length, long[0], long.at(-1)]).toEqual([12, '2025-03', '2026-02']);
    expect(debutDeLecture(long, '2026-02-28')).toBe('2025-02-01');
    expect(debutDeLecture(['2026-10'], JOUR)).toBe('2026-09-01');
    // Qui était déjà abonné avant le premier mois montré n'y arrive pas.
    const vieux = new Client('Ancien', '2024-01-01').paye('2025-01-20', '2025-02-01', '2027-01-31', { periodicite: 'annuel' });
    const v = vue([vieux], '2026-02-28');
    expect([v.mois[0]?.abonnes, v.mois[0]?.arrives.n, v.mois[0]?.parAnDePlus]).toEqual([1, 0, '0.000']);
  });

  it('l\'encaissé moins les coûts, quand les deux sont notés ; un mois sans coût noté n\'a pas de reste, jamais zéro', () => {
    const v = vue([new Client('Un', '2026-08-02')], JOUR, {}, [{ mois: '2026-08', encaisse: '120.500', couts: '30.000' }, { mois: '2026-09', encaisse: '47.410', couts: '50.000' }, { mois: '2026-10', encaisse: '47.410', couts: null }]);
    expect(v.mois.map((m) => [m.encaisse, m.couts, m.reste])).toEqual([['120.500', '30.000', '90.500'], ['47.410', '50.000', '-2.590'], ['47.410', null, null]]);
    // Sans entreprise SkanFact, rien ne s'encaisse par la plateforme : on ne le sait pas, on ne dit pas zéro.
    expect(vue([new Client('Un', '2026-10-02')]).mois.map((m) => [m.encaisse, m.couts, m.reste])).toEqual([[null, null, null]]);
  });
});
