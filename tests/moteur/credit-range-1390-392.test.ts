// 1.390.392 — Un crédit de TVA repris, rangé au 4364 n'importe quel jour (dernière relecture de la déclaration).
//
// Trois fautes sur le même geste : rangé en février quand janvier est déclaré, le crédit attendait mars (107,377 DT payés pour
// rien) ; contre-passé, le miroir d'un rangement se lisait comme une déclaration, et celui d'un mois sans achat comme un
// rangement ; et la page de janvier proposait de ranger une seconde fois.
//
// La règle, tenue par un tirage : quel que soit le jour où l'on range, contre-passe ou refait, l'année paie la même somme et
// finit sur le même crédit que si tout avait été rangé le 1er janvier, avant toute déclaration. L'attendu se calcule à la
// main, en millimes entiers, hors du moteur.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; statut: string; piece?: string; lignes: Ligne[]; contrepasseDe?: string };
type Livre = { ecritures: Ecriture[]; plan: { compte: string; role?: string }[] };
type Decl = { cases: Record<string, { montant: number | null; note?: string }>; complement: Ligne[]; rienAEcrire: boolean; ecritureExistante: string;
  comptesNonLus: { compte: string; debit: number; credit: number; ouverture?: boolean }[]; controles: { id: string; ok: boolean; detail: string }[] };
type Preparee = { date: string; piece: string; lignes: Ligne[] };
type Repris = { compte: string; montant: number; cible: string; range: number; le: string; auBrouillard: boolean };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  declarationMensuelle: (livre: Livre, periode: string) => Decl;
  ecritureDeclaration: (livre: Livre, decl: Decl) => Preparee;
  ecritureComplementDeclaration: (livre: Livre, decl: Decl) => Preparee | null;
  rangementDuCredit: (livre: Livre, compte: string, montant: number, date: string) => Preparee;
  creditsRepris: (livre: Livre, decl: Decl) => Repris[];
};
const e = (id: string, date: string, journal: string, lignes: [string, number, number][]): Ecriture =>
  ({ id, date, journal, statut: 'validee', lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) });
const livreAvec = (ecritures: Ecriture[]): Livre => {
  const l = KC.livreVide('d', 2029);
  l.ecritures = ecritures;
  l.plan = [...new Set(ecritures.flatMap((x) => x.lignes.map((y) => y.compte)))].map((compte) => ({ compte }));
  return l;
};
const finDe = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
const de = <T>(liste: T[], i: number): T => liste[i] as T;
const mille = (v: number) => Math.round(v * 1000);
const solde = (l: Livre, prefixe: string) => l.ecritures.filter((x) => x.statut !== 'brouillard').flatMap((x) => x.lignes)
  .filter((x) => x.compte.startsWith(prefixe)).reduce((t, x) => t + mille(x.debit) - mille(x.credit), 0);
let rang = 0;
const poser = (l: Livre, p: Preparee): Ecriture => {
  rang += 1;
  const x = { id: `${p.piece}-${rang}`, date: p.date, journal: 'OD', piece: p.piece, statut: 'validee', lignes: p.lignes };
  l.ecritures.push(x);
  return x;
};
const contrepasser = (l: Livre, x: Ecriture, date: string) => {
  x.statut = 'contrepassee';
  l.ecritures.push({ ...x, id: `cp-${x.id}`, date, statut: 'validee', contrepasseDe: x.id, lignes: x.lignes.map((y) => ({ compte: y.compte, debit: y.credit, credit: y.debit })) });
};
const lire = (l: Livre, m: string) => { const c = KC.declarationMensuelle(l, m).cases; return ['creditReporte', 'netAPayer', 'creditAReporter'].map((k) => c[k]?.montant); };
const enEchec = (l: Livre, m: string) => KC.declarationMensuelle(l, m).controles.filter((c) => !c.ok).map((c) => c.detail);
const ecrire = (l: Livre, m: string) => {
  const d = KC.declarationMensuelle(l, m);
  const p = d.ecritureExistante ? KC.ecritureComplementDeclaration(l, d) : d.rienAEcrire ? null : KC.ecritureDeclaration(l, d);
  return p?.lignes.length ? poser(l, p) : null;
};
const vente = (m: string, t: number) => e(`v${m}`, `${m}-10`, 'VT', [['411000', t * 2, 0], ['706000', 0, t], ['436700', 0, t]]);
const achat = (m: string, t: number) => e(`a${m}`, `${m}-12`, 'AC', [['607000', t, 0], ['436600', t, 0], ['401000', 0, t * 2]]);
const ouverture = (compte: string) => e('OUVERTURE', '2029-01-01', 'AN', [[compte, 846.215, 0], ['101000', 0, 846.215]]);
// L'épicerie de la relecture : 846,215 DT de crédit repris, et trois mois où elle doit un peu de TVA.
const epicerie = (compte = '436700') => livreAvec([ouverture(compte), vente('2029-01', 532.368), achat('2029-01', 370.4),
  vente('2029-02', 493.182), achat('2029-02', 385.805), vente('2029-03', 563.45), achat('2029-03', 397.043)]);

describe('1.390.392 — le crédit rangé compte dès le mois où on le range', () => {
  it('janvier déjà déclaré, le crédit rangé le 1er ou le 28 février se déduit de février', () => {
    for (const jour of ['2029-02-01', '2029-02-28']) {
      const l = epicerie();
      ecrire(l, '2029-01');
      expect(lire(l, '2029-01')).toEqual([0, 161.968, 0]);
      poser(l, KC.rangementDuCredit(l, '436700', 846.215, jour));
      expect(lire(l, '2029-02'), jour).toEqual([846.215, 0, 738.838]);
      // Janvier a son écriture : la case ne dit pas que les mois d'avant ne l'ont pas.
      expect(KC.declarationMensuelle(l, '2029-02').cases.creditReporte?.note).toBeUndefined();
      ecrire(l, '2029-02');
      expect([lire(l, '2029-02'), enEchec(l, '2029-02')]).toEqual([[846.215, 0, 738.838], []]);
      expect(lire(l, '2029-03')).toEqual([738.838, 0, 572.431]);
      ecrire(l, '2029-03');
      expect(['436400', '4366', '4367', '4365'].map((c) => solde(l, c)), jour).toEqual([572431, 0, 0, -161968]);
    }
    // Janvier pas encore écrit : le même chiffre, par l'enchaînement.
    const l = epicerie();
    poser(l, KC.rangementDuCredit(l, '436700', 846.215, '2029-02-01'));
    expect([lire(l, '2029-02'), lire(l, '2029-03')]).toEqual([[846.215, 0, 738.838], [738.838, 0, 572.431]]);
  });

  it('un crédit saisi au 436400 par une OD du 1er janvier, contre le 101000, compte pour janvier', () => {
    const l = livreAvec(epicerie().ecritures.slice(1));
    poser(l, { date: '2029-01-01', piece: 'OD-1', lignes: [{ compte: '436400', debit: 846.215, credit: 0 }, { compte: '101000', debit: 0, credit: 846.215 }] });
    expect(['2029-01', '2029-02', '2029-03'].map((m) => lire(l, m))).toEqual([[846.215, 0, 684.247], [684.247, 0, 576.87], [576.87, 0, 410.463]]);
    for (const m of ['2029-01', '2029-02', '2029-03']) ecrire(l, m);
    expect(['436400', '4366', '4367', '4365'].map((c) => solde(l, c))).toEqual([410463, 0, 0, 0]);
  });

  it('le crédit à reporter choisi sous la TVA déductible (43667) se déduit aussi, rangé le 1er, le 31 janvier ou en février', () => {
    for (const [jour, janvier, fevrier] of [['2029-01-01', [846.215, 0, 684.247], [684.247, 0, 576.87]], ['2029-01-31', [846.215, 0, 684.247], [684.247, 0, 576.87]], ['2029-02-10', [0, 161.968, 0], [846.215, 0, 738.838]]] as const) {
      const l = epicerie();
      l.plan.push({ compte: '436670', role: 'creditTva' });
      poser(l, KC.rangementDuCredit(l, '436700', 846.215, jour));
      expect([lire(l, '2029-01'), lire(l, '2029-02')], jour).toEqual([janvier, fevrier]);
      for (const m of ['2029-01', '2029-02', '2029-03']) ecrire(l, m);
      expect([['436700', '436600'].map((c) => solde(l, c)), solde(l, '436670') + solde(l, '4365')], jour).toEqual([[0, 0], 410463]);
    }
  });

  it('un crédit repris et pas encore rangé : la phrase du contrôle le nomme, et n\'accuse pas un mois d\'avant', () => {
    const l = epicerie();
    ecrire(l, '2029-01');
    expect(enEchec(l, '2029-01')).toEqual([expect.stringMatching(/^Le compte 436700 porte encore 846,215.DT au débit : un crédit de TVA repris à l'ouverture, à ranger au 436400\.$/)]);
  });
});

describe('1.390.392 — un miroir a la nature de son original', () => {
  it('le rangement contre-passé le 31 janvier : le crédit s\'en va, et le bandeau revient ; refait, il compte une fois', () => {
    const l = epicerie();
    const r = poser(l, KC.rangementDuCredit(l, '436700', 846.215, '2029-01-01'));
    expect(lire(l, '2029-01')).toEqual([846.215, 0, 684.247]);
    contrepasser(l, r, '2029-01-31');
    expect(lire(l, '2029-01')).toEqual([0, 161.968, 0]);
    expect(KC.creditsRepris(l, KC.declarationMensuelle(l, '2029-01'))).toEqual([expect.objectContaining({ compte: '436700', montant: 846.215, range: 0, auBrouillard: false })]);
    poser(l, KC.rangementDuCredit(l, '436700', 846.215, '2029-01-15'));
    expect(lire(l, '2029-01')).toEqual([846.215, 0, 684.247]);
  });

  // Janvier s'en est servi (161,968) : retiré le 1er février, il laisse un manque ; remis en mars, il n'en reste que 684,247.
  it('un crédit retiré après avoir servi, puis remis : ce que janvier a pris ne revient pas', () => {
    const l = epicerie(), r = poser(l, KC.rangementDuCredit(l, '436700', 846.215, '2029-01-01'));
    contrepasser(l, r, '2029-02-01');
    expect([lire(l, '2029-01'), lire(l, '2029-02')]).toEqual([[846.215, 0, 684.247], [0, 107.377, 0]]);
    poser(l, KC.rangementDuCredit(l, '436700', 846.215, '2029-03-01'));
    expect(lire(l, '2029-03')).toEqual([684.247, 0, 517.84]);
  });

  it('un mois sans achat, déclaré, contre-passé le 31 janvier et refait : 746,215 à reporter, avant comme après', () => {
    const l = livreAvec([ouverture('436400'), vente('2029-01', 100), vente('2029-02', 50)]);
    contrepasser(l, ecrire(l, '2029-01') as Ecriture, '2029-01-31');
    expect(lire(l, '2029-01')).toEqual([846.215, 0, 746.215]);
    expect(KC.declarationMensuelle(l, '2029-01').ecritureExistante).toBe('');
    ecrire(l, '2029-01');
    expect([lire(l, '2029-01'), lire(l, '2029-02')]).toEqual([[846.215, 0, 746.215], [746.215, 0, 696.215]]);
    expect(solde(l, '436400')).toBe(746215);
  });

  it('la déclaration de janvier contre-passée en février ne change pas février', () => {
    const l = epicerie('436400');
    contrepasser(l, ecrire(l, '2029-01') as Ecriture, '2029-02-01');
    expect([lire(l, '2029-01'), lire(l, '2029-02'), lire(l, '2029-03')]).toEqual([[846.215, 0, 684.247], [684.247, 0, 576.87], [576.87, 0, 410.463]]);
  });
});

describe('1.390.392 — un crédit rangé ne se range pas deux fois', () => {
  it('rangé en février, la page de janvier dit où et quand, au brouillard comme validé ; à moitié rangé, il reste l\'autre moitié', () => {
    const l = epicerie();
    ecrire(l, '2029-01');
    const janvier = () => KC.creditsRepris(l, KC.declarationMensuelle(l, '2029-01'));
    expect(janvier()).toEqual([expect.objectContaining({ compte: '436700', cible: '436400', montant: 846.215, range: 0, le: '' })]);
    const r = poser(l, KC.rangementDuCredit(l, '436700', 846.215, '2029-02-01'));
    r.statut = 'brouillard';
    expect(janvier()).toEqual([expect.objectContaining({ montant: 0, range: 846.215, le: '2029-02-01', auBrouillard: true })]);
    r.statut = 'validee';
    expect(janvier()).toEqual([expect.objectContaining({ montant: 0, range: 846.215, le: '2029-02-01', auBrouillard: false })]);
    // En février, il est rangé : plus rien à dire.
    expect(KC.creditsRepris(l, KC.declarationMensuelle(l, '2029-02'))).toEqual([]);
    contrepasser(l, r, '2029-02-10');
    expect(janvier()).toEqual([expect.objectContaining({ montant: 846.215, range: 0, le: '' })]);
    poser(l, KC.rangementDuCredit(l, '436700', 400, '2029-02-12'));
    expect(janvier()).toEqual([expect.objectContaining({ montant: 446.215, range: 400, le: '2029-02-12' })]);
  });
});

describe('1.390.392 — quel que soit le jour où l\'on range, contre-passe ou refait', () => {
  it('un tirage de quatre cents dossiers : la même somme payée et le même crédit final que rangé le 1er janvier', () => {
    let g = Number(process.env.GRAINE ?? 392), pareils = 0, doubles = 0;
    const h = () => { g = (g * 48271) % 2147483647; return g / 2147483647; };
    const m3 = (max: number) => Math.round(h() * max * 1000) / 1000;
    const N = 5, noms = Array.from({ length: N }, (_, i) => `2029-0${i + 1}`);
    const jour = (des: string) => { // un jour au hasard, à partir de celui-là ; le dernier du mois une fois sur trois
      const i = noms.indexOf(des.slice(0, 7)) + Math.floor(h() * (N - noms.indexOf(des.slice(0, 7)))), m = de(noms, i), fin = finDe(m);
      if (h() < 0.33) return fin;
      const premier = m === des.slice(0, 7) ? Number(des.slice(8, 10)) : 1;
      return `${m}-${String(premier + Math.floor(h() * (Number(fin.slice(8, 10)) - premier + 1))).padStart(2, '0')}`;
    };
    for (let k = 0; k < Number(process.env.TIRAGES ?? 400); k++) {
      const repris = Math.round(m3(1500) * 1000) / 1000 + 1, grand = h() < 0.6, pieces: Ecriture[] = [], nets: number[] = [];
      noms.forEach((m, i) => {
        // Le dernier mois consomme tout, six fois sur dix : la somme payée et le crédit final se comparent alors un à un.
        const v = i === N - 1 && grand ? 9000 + m3(500) : h() < 0.15 ? 0 : m3(1500), a1 = h() < 0.25 ? 0 : m3(1300), a2 = h() < 0.3 ? m3(400) : 0, aa = h() < 0.2 ? m3(900) : 0;
        if (v) pieces.push(vente(m, v));
        if (a1) pieces.push(achat(m, a1));
        if (a2) pieces.push(e(`b${m}`, `${m}-13`, 'AC', [['224000', a2, 0], ['436620', a2, 0], ['404000', 0, a2 * 2]]));
        if (aa) pieces.push(e(`c${m}`, `${m}-14`, 'AC', [['401000', aa * 2, 0], ['607000', 0, aa], ['436610', 0, aa]]));
        nets.push(mille(v) - mille(a1) - mille(a2) + mille(aa));
      });
      const an = () => e('OUVERTURE', '2029-01-01', 'AN', [['436700', repris, 0], ['101000', 0, repris]]);
      const copie = () => pieces.map((x) => ({ ...x }));
      const apports = noms.map(() => 0), apporter = (date: string, v: number) => { const i = noms.indexOf(date.slice(0, 7)); apports[i] = de(apports, i) + v; };
      const l = livreAvec([an(), ...copie()]);
      // Trois dossiers sur quatre refont le rangement après l'avoir annulé ; les autres le datent d'avant l'annulation, et le
      // crédit compte double entre les deux.
      const apresLAnnulation = h() < 0.75;
      let rangement: Ecriture | null = null, annuleLe = '2029-01-01';
      const ranger = () => { const date = jour(apresLAnnulation ? annuleLe : '2029-01-01'); rangement = poser(l, KC.rangementDuCredit(l, '436700', repris, date)); apporter(date, mille(repris)); };
      // La main : le crédit d'un mois est celui d'avant, plus ce qui s'y range ; retiré après avoir servi, il laisse un manque.
      let manque = 0;
      const attendu = (recus: number[]) => { let r = 0; const L = nets.map((n, i) => { const porte = r + de(recus, i), net = n - Math.max(0, porte); r = Math.min(0, porte) + Math.max(0, -net); return [Math.max(0, porte), Math.max(0, net), Math.max(0, -net)]; }); manque = Math.min(0, r); return L; };
      const lus = (x: Livre) => noms.map((m) => lire(x, m).map((v) => mille(Number(v))));
      if (h() < 0.5) { ranger(); expect(lus(l), `tirage ${k}, rien de déclaré`).toEqual(attendu(apports)); }
      // Déclarer un mois, ranger, contre-passer le rangement ou une déclaration : dans un ordre quelconque.
      const gestes = 3 + Math.floor(h() * 9);
      for (let n = 0; n < gestes; n++) {
        const quoi = h(), r = rangement as Ecriture | null;
        if (quoi < 0.5) ecrire(l, de(noms, Math.floor(h() * N)));
        else if (quoi < 0.8) {
          if (!r) ranger();
          else { annuleLe = jour(r.date); contrepasser(l, r, annuleLe); apporter(annuleLe, -mille(repris)); rangement = null; }
        } else {
          const faites = l.ecritures.filter((x) => /^DECL/.test(x.piece ?? '') && !x.contrepasseDe && x.statut === 'validee'), x = faites[Math.floor(h() * faites.length)];
          if (x) contrepasser(l, x, jour(x.date));
        }
      }
      if (!rangement) ranger();
      // Chaque mois écrit ce qui lui manque, dans un ordre quelconque, jusqu'à ce que plus rien ne manque.
      for (let tour = 0, bouge = true; bouge && tour < 12; tour++) {
        bouge = false;
        for (const m of [...noms].sort(() => h() - 0.5)) if (ecrire(l, m)) bouge = true;
      }
      expect(lus(l), `tirage ${k}`).toEqual(attendu(apports));
      for (const m of noms) expect(KC.declarationMensuelle(l, m).complement, `tirage ${k}, ${m}`).toEqual([]);
      // Un crédit compté double a pu servir : ce qui en manque à la fin se dit, au millime. Refait après l'annulation, jamais.
      if (apresLAnnulation) expect(manque, `tirage ${k}`).toBe(0);
      const dit = enEchec(l, de(noms, N - 1));
      if (manque) {
        doubles += 1;
        expect(dit, `tirage ${k}`).toHaveLength(1);
        expect(dit[0]?.replace(/\s/g, ''), `tirage ${k}`).toContain(`estcréditeurde${(-manque / 1000).toFixed(3).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '')}DT`);
      } else expect(dit, `tirage ${k}`).toEqual([]);
      // Le même dossier, rangé le 1er janvier, déclaré dans l'ordre.
      const ref = livreAvec([an(), ...copie()]);
      poser(ref, KC.rangementDuCredit(ref, '436700', repris, '2029-01-01'));
      for (const m of noms) ecrire(ref, m);
      const fin = (x: Livre) => ({ collectee: solde(x, '4367'), paye: -solde(x, '4365'), credit: solde(x, '4366') + solde(x, '4364') });
      const a = fin(l), b = fin(ref);
      expect([a.collectee, a.paye - a.credit], `tirage ${k}`).toEqual([0, b.paye - b.credit]);
      // Le dernier mois a tout consommé : la même somme, le même crédit (aucun), et aucun compte de TVA créditeur.
      if (grand && !manque) {
        pareils += 1;
        expect([a.paye, a.credit, ['436600', '436610', '436620', '436400'].filter((c) => solde(l, c) < 0)], `tirage ${k}`).toEqual([b.paye, 0, []]);
      }
    }
    expect([pareils > 200, doubles > 3]).toEqual([true, true]);
  }, 180_000);
});
