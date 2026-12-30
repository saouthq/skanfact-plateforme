// La fiche d'un cabinet, en mots et en chiffres (1.390.496 ; web/console/src/cabinet.ts, histoire.ts, client.ts), pur :
//   - « et avec vingt dossiers ? » compte comme sa facture : les gratuits d'abord, puis le prix de chacun, au plafond (la facture elle-même : abonnement-cabinet.test.ts) ;
//   - sa règle se lit à côté de celle de tout le monde, et ce qui change sa facture sans changer sa règle a sa phrase ;
//   - chaque geste de la direction sur son abonnement a la sienne dans son histoire, avec sa valeur, sa date et son motif ;
//   - un client qui le mandate, le lui propose ou s'en va, et les dossiers qu'il ouvre, se disent ; tout lien mène à la bonne fiche.
import { describe, expect, it } from 'vitest';
import { dizaineAuDessus, GESTES_CABINET, prevoir, previsionEnMots, sesFaveurs, sesRegles, type Regles } from '../../web/console/src/cabinet.ts';
import { ficheDe, porteDe, quiEntre } from '../../web/console/src/client.ts';
import { voirFait, type Fait } from '../../web/console/src/histoire.ts';
import { titre, typo } from '../../web/console/src/langue.ts';
import '../../web/console/src/textes.ts';

const net = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const TOUS: Regles = { gratuits: 3, prixHt: '60000', plafondHt: '1990000', gratuitsDeTous: 3, prixDeTousHt: '60000', plafondDeTousHt: '1990000' };
const dit = (f: Partial<Fait>) => {
  const v = voirFait({ id: 'x', le: '2026-12-22T09:30:00Z', famille: 'abonnement', cote: 'equipe', qui: 'Amira', ...f } as Fait, { client: 'k1', cabinet: true, aujourdhui: '2026-12-28' });
  return { ...v, phrase: net(titre(v.cle, Object.fromEntries(Object.entries(v.valeurs).map(([c, m]) => [c, m.t])))), sous: v.sous && net(v.sous) };
};

describe('« et avec vingt dossiers ? »', () => {
  it.each<[number, number, string, boolean, string]>([
    [0, 0, '0', false, 'Il ne paierait rien.'], [3, 0, '0', false, 'Il ne paierait rien.'], [4, 1, '60000', false, 'Un dossier payant, 60,000 DT HT par an.'],
    [20, 17, '1020000', false, '17 dossiers payants, 1 020,000 DT HT par an.'], [36, 33, '1980000', false, '33 dossiers payants, 1 980,000 DT HT par an.'],
    [37, 34, '1990000', true, '34 dossiers payants, 1 990,000 DT HT par an, au plafond.'],
  ])('%i dossiers : %i payants, %s millimes, comme sa facture le ferait', (n, payants, ht, plafonne, mots) => {
    const p = prevoir(n, TOUS);
    expect(p).toEqual({ payants, ht, plafonne });
    expect(net(previsionEnMots(p ?? { payants: 0, ht: '0', plafonne: false }))).toBe(mots);
  });
  it('sa règle à lui compte ; sans plafond, rien ne s\'arrête ; un prix absent ne s\'invente pas, une gratuité inconnue ne fait payer personne', () => {
    expect(prevoir(20, { ...TOUS, gratuits: 10, prixHt: '45500' })).toEqual({ payants: 10, ht: '455000', plafonne: false });
    expect(prevoir(100, { ...TOUS, plafondHt: null })).toEqual({ payants: 97, ht: '5820000', plafonne: false });
    expect(prevoir(20, { ...TOUS, prixHt: null })).toBeNull();
    expect(prevoir(20, { ...TOUS, gratuits: null })).toEqual({ payants: 0, ht: '0', plafonne: false });
  });
  it('le nombre proposé est la dizaine au-dessus, jamais ce qu\'il tient déjà', () => {
    expect([0, 5, 9, 10, 23].map(dizaineAuDessus)).toEqual([10, 10, 10, 20, 30]);
  });
});

describe('sa règle et ses faveurs', () => {
  it('comme tout le monde, ou la sienne à côté ; une fin ne se dit que pour ce qui finit', () => {
    const lire = (l: ReturnType<typeof sesRegles>) => l.map((r) => [r.cle, net(r.lui), net(r.tous), r.sienne, r.jusquAu]);
    expect(lire(sesRegles({}, TOUS))).toEqual([['gratuits', '3', '3', false, null], ['prix', '60,000 DT HT', '60,000 DT HT', false, null], ['plafond', '1 990,000 DT HT', '1 990,000 DT HT', false, null]]);
    expect(lire(sesRegles({ gratuits: 10, gratuitsJusquAu: '2027-03-30', prixHt: '45500' }, { ...TOUS, gratuits: 10, prixHt: '45500' }))).toEqual([
      ['gratuits', '10', '3', true, '2027-03-30'], ['prix', '45,500 DT HT', '60,000 DT HT', true, null], ['plafond', '1 990,000 DT HT', '1 990,000 DT HT', false, null]]);
    expect(lire(sesRegles({}, { ...TOUS, plafondHt: null, plafondDeTousHt: null })).at(2)).toEqual(['plafond', '—', '—', false, null]);
  });
  it('suspendu, offert, un délai, un report : une phrase chacun, et rien quand il n\'a rien', () => {
    expect(sesFaveurs({ gratuits: 10, prixHt: '45500' })).toEqual([]);
    expect(sesFaveurs({ suspenduLe: '2026-12-01', offert: true, delaiJusquAu: '2027-01-15', sansFactureAvant: '2027-02-01' }).map(net)).toEqual([
      'Suspendu depuis le 01/12/2026 : ses dossiers tenus sont en lecture seule.', 'Abonnement offert, sans date de fin.', 'Délai pour régler : pas de lecture seule avant le 15/01/2027.', 'Aucune nouvelle facture avant le 01/02/2027.']);
    expect(sesFaveurs({ offert: true, offertJusquAu: '2027-06-30' }).map(net)).toEqual(['Abonnement offert jusqu\'au 30/06/2027.']);
  });
});

describe('un montant hors taxes', () => {
  it('« 60,000 DT HT » ne se coupe jamais au bout d\'une ligne ; un mot qui commence pareil ne se colle pas', () => {
    expect(typo('60,000 DT HT par an')).toBe('60,000\u00a0DT\u00a0HT par an');
    expect(typo('1,000 DT TTC')).toBe('1,000\u00a0DT\u00a0TTC');
    expect(typo('5 DT HTML, 5 DT hors taxes')).toBe('5\u00a0DT HTML, 5\u00a0DT hors taxes');
  });
});

describe('l\'histoire d\'un cabinet', () => {
  it.each<[string, Record<string, unknown>, string, string | null]>([
    ['gratuits', { valeur: '10', jusquAu: '2027-03-30' }, 'Amira lui a donné 10 dossiers gratuits', 'Jusqu\'au 30/03/2027.'],
    ['gratuits-retirer', {}, 'Amira l\'a remis aux dossiers gratuits de tous', null],
    ['offrir', { jusquAu: '2027-06-30' }, 'Amira lui a offert son abonnement', 'Jusqu\'au 30/06/2027.'],
    ['retirer-offert', {}, 'Amira a retiré l\'abonnement offert', null],
    ['delai', { jusquAu: '2027-01-15' }, 'Amira lui a donné un délai pour régler', 'Jusqu\'au 15/01/2027.'],
    ['reporter', { jusquAu: '2027-02-01' }, 'Amira a reporté sa prochaine facture', 'Pas avant le 01/02/2027.'],
    ['reporter-retirer', {}, 'Amira a annulé le report de sa facture', null],
    ['suspendre', {}, 'Amira l\'a suspendu', null], ['reprendre', {}, 'Amira a levé sa suspension', null],
    ['prix', { valeur: '45500' }, 'Amira lui a fait un prix, 45,500 DT HT par dossier', null], ['prix-retirer', {}, 'Amira l\'a remis au prix de tous', null],
    ['plafond', { valeur: '900000' }, 'Amira lui a posé un plafond, 900,000 DT HT par an', null], ['plafond-retirer', {}, 'Amira l\'a remis au plafond de tous', null],
  ])('le geste « %s » a sa phrase, sa date et son motif', (geste, apres, phrase, sous) => {
    const v = dit({ sorte: 'geste', geste: `abonnement.cabinet-${geste}`, motif: 'Il amène ses clients', apres });
    expect([v.phrase, v.sous, v.mots, v.change]).toEqual([phrase, sous, { objet: null, texte: 'Il amène ses clients' }, null]);
    expect(GESTES_CABINET as readonly string[]).toContain(geste);
  });
  it('tous les gestes possibles sont dans la liste du dessus : aucun ne resterait sans phrase', () => {
    for (const g of GESTES_CABINET) expect(dit({ sorte: 'geste', geste: `abonnement.cabinet-${g}`, apres: { valeur: '1000', jusquAu: '2027-01-01' } }).phrase, g).not.toContain('console.ecran');
  });
  it('un client qui le mandate, le lui propose ou s\'en va : son nom mène à sa fiche à elle', () => {
    const e = { entreprise: { id: 'e1', nom: 'Hôtel du Lac' }, famille: 'dossiers', cote: 'client', qui: null } as Partial<Fait>;
    expect(['mandat', 'mandat_propose', 'mandat_fini'].map((sorte) => { const v = dit({ ...e, sorte }); return [v.phrase, v.valeurs.client?.href, v.ton]; })).toEqual([
      ['Hôtel du Lac lui a donné son mandat', '#/clients/e1', 'bon'], ['Hôtel du Lac lui propose son mandat', '#/clients/e1', 'calme'], ['Son mandat avec Hôtel du Lac est fini', '#/clients/e1', 'attend']]);
  });
  it('les dossiers qu\'il ouvre : un seul se nomme et s\'ouvre, trois se nomment, vingt en nomment trois', () => {
    const o = (n: number, noms: string[], entreprise?: unknown) => { const v = dit({ sorte: 'dossiers_ouverts', famille: 'dossiers', cote: 'client', qui: null, n, noms, ...(entreprise ? { entreprise } : {}) }); return [v.phrase, v.valeurs.noms?.href]; };
    expect(o(1, ['Pharmacie'], { id: 'e2', nom: 'Pharmacie' })).toEqual(['Il a ouvert le dossier Pharmacie', '#/clients/e2']);
    expect(o(3, ['A', 'B', 'C'])).toEqual(['Il a ouvert 3 dossiers : A, B, C', undefined]);
    expect(o(20, ['A', 'B', 'C'])).toEqual(['Il a ouvert 20 dossiers, dont A, B, C', undefined]);
  });
  it('sa facture ouvre SES factures ; ses notes partent à SA porte', () => {
    expect(voirFait({ id: 'f', le: '2026-12-22T09:30:00Z', famille: 'argent', sorte: 'facture', cote: 'systeme', qui: null, numero: 'FAC-8', net: '1.000' }, { client: 'k1', cabinet: true, aujourdhui: '2026-12-28' }).valeurs.numero?.href).toBe('#/cabinets/k1?onglet=factures');
    expect([porteDe({ id: 'k1', cabinet: true }), porteDe({ id: 'e1' }), ficheDe({ id: 'k1', cabinet: true }), ficheDe({ id: 'e1' }, 'factures')]).toEqual(['/console/cabinets/k1', '/console/entreprises/e1', '#/cabinets/k1', '#/clients/e1?onglet=factures']);
  });
  it('dans un cabinet, les associés d\'abord, puis le dernier venu', () => {
    const m = (nom: string, roles: string[], derniereConnexion: string | null) => ({ nom, email: `${nom}@exemple.tn`, roles, derniereConnexion });
    const gens = [m('Hedi', ['revision'], '2026-12-28T08:00:00Z'), m('Rim', ['revision'], null), m('Salma', ['supervision'], '2026-12-01T08:00:00Z')];
    expect(quiEntre(gens, [], '2026-12-28', 'supervision').map((x) => [x.m.nom, x.proprietaire])).toEqual([['Salma', true], ['Hedi', false], ['Rim', false]]);
  });
});
