// 1.390.399 (relecture du lot N49) — Ce qui ne se déclarait plus.
//
//   - Un mois déposé « Néant » ou hors du livre, depuis les Échéances, passait pour ouvert : la TVA tardive de mars lui était
//     donnée, et personne ne la déclarait.
//   - L'année déposée en entier, une vente de décembre ne se déclarait plus : ni complément, ni reprise en janvier.
//   - La paie faite après le dépôt : l'IRPP se reprenait, la TFP et le FOPROLOS disparaissaient, et l'alerte avec eux.
//   - Un complément déjà écrit, sa rectificative déposée : le mois suivant le redéclarait, et la page proposait de le défaire.
//   - « Une fois validé » oubliait les dépôts : un total faux dès qu'une pièce attendait au brouillard.
//
// Le filet, au bout : un exercice et la moitié du suivant, au hasard (tirage fixe), tenus contre un calcul fait à la main, en
// millimes entiers, hors du moteur. Chaque millime né sur la TVA collectée, la TVA déductible, le timbre, les retenues, l'IRPP,
// la TFP et le FOPROLOS se déclare une fois, et une seule.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number };
type Ecriture = { id: string; date: string; journal: string; statut: string; piece?: string; lignes: Ligne[]; valideeLe?: number };
type Case = { montant: number | null; ensemble?: { montant: number } };
type Declaration = { periode: string; type: string; prepareeLe: number; cases: Record<string, Case>; deposee: { le: string } };
type Bulletin = { id: string; annee: number; mois: number; salarieId: string; ecritureId: string; calcul: Record<string, number> };
type Livre = { exercice: { du: string; au: string }; ecritures: Ecriture[]; plan: { compte: string; role?: string }[]; declarations: Declaration[]; bulletins: Bulletin[]; avant?: unknown; suivant?: unknown };
type Apres = { reste: boolean; ou: string; dans: string; complement: string; attend: string; par: string[] };
type Decl = { cases: Record<string, Case>; complement: Ligne[]; rienAEcrire: boolean; ecritureExistante: string; ecart: { cle: string }[]; apresDepot: Apres | null; toutDepose: boolean;
  controles: { id: string; ok: boolean; detail: string }[] };
type LigneF = { cle: string; libelle: string; montant: number | null; note: string };
type Formulaire = { rubriques: { id: string; lignes: LigneF[] }[]; recap: { cle: string; montant: number | null }[]; total: number };
type Preparee = { date: string; piece: string; lignes: Ligne[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  declarationMensuelle: (livre: Livre, periode: string) => Decl;
  ecritureDeclaration: (livre: Livre, decl: Decl) => Preparee;
  ecritureComplementDeclaration: (livre: Livre, decl: Decl) => Preparee | null;
  formulaireMensuel: (livre: Livre, decl: Decl) => Formulaire;
  formulaireUneFoisValide: (livre: Livre, decl: Decl) => { n: number; formulaire: Formulaire } | null;
  etatEnFinDExercice: (livre: Livre) => unknown;
  phraseOuSeDeclare: (ad: Apres) => string;
  controlesCloture: (livre: Livre, opts?: { aujourdhui: string }) => { id: string; ok: boolean; detail: string }[];
};
let rang = 0, horloge = Date.UTC(2031, 0, 1);
const heure = () => (horloge += 36 * 3600000); // chaque geste a son jour : une pièce d'après le dépôt n'est pas du même jour
const e = (date: string, journal: string, lignes: [string, number, number][], statut = 'validee'): Ecriture =>
  ({ id: `e${rang += 1}`, date, journal, statut, valideeLe: heure(), lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) });
const PLAN = ['101000', '120000', '401000', '411000', '421000', '432100', '433500', '435200', '436400', '436500', '436600', '436700', '436800', '532000', '607000', '613000', '640000', '706000'];
const livreAvec = (ecritures: Ecriture[], annee = 2029): Livre => {
  const l = KC.livreVide('d', annee);
  l.ecritures = ecritures; l.declarations = []; l.bulletins = [];
  l.plan = PLAN.map((compte) => ({ compte }));
  return l;
};
const M = (n: number, a = 2029) => `${a}-${String(n).padStart(2, '0')}`;
const mille = (v: number | null | undefined) => Math.round((v ?? 0) * 1000);
const solde = (l: Livre, prefixe: string) => l.ecritures.filter((x) => x.statut !== 'brouillard').flatMap((x) => x.lignes)
  .filter((x) => x.compte.startsWith(prefixe)).reduce((t, x) => t + mille(x.debit) - mille(x.credit), 0);
const vente = (m: string, t: number, s?: string) => e(`${m}-10`, 'VT', t > 0 ? [['411000', t * 2, 0], ['706000', 0, t], ['436700', 0, t]] : [['411000', 0, -t * 2], ['706000', -t, 0], ['436700', -t, 0]], s);
const achat = (m: string, t: number, s?: string) => e(`${m}-12`, 'AC', t > 0 ? [['607000', t, 0], ['436600', t, 0], ['401000', 0, t * 2]] : [['607000', 0, -t], ['436600', 0, -t], ['401000', -t * 2, 0]], s);
const loyer = (m: string, t: number, s?: string) => e(`${m}-25`, 'BQ', [['613000', t * 10, 0], ['435200', 0, t], ['532000', 0, t * 9]], s);
const timbre = (m: string, t: number, s?: string) => e(`${m}-20`, 'VT', [['411000', t, 0], ['436800', 0, t]], s);
const paie = (l: Livre, m: string, irpp: number, tfp: number, foprolos: number, bulletins = true, statut = 'validee') => {
  const x = e(`${m}-28`, 'OD', [['640000', irpp + tfp + foprolos + 500, 0], ['432100', 0, irpp], ['433500', 0, tfp + foprolos], ['421000', 0, 500]], statut);
  l.ecritures.push(x);
  if (bulletins) l.bulletins.push({ id: `b${x.id}`, annee: Number(m.slice(0, 4)), mois: Number(m.slice(5)), salarieId: x.id, ecritureId: x.id, calcul: { irpp, css: 0, tfp, foprolos, cnssBase: 1000 } });
  return x;
};
const CINQ = ['tvaCollectee', 'tvaDeductible', 'creditReporte', 'netAPayer', 'creditAReporter'];
const NEANT = ['tvaCollectee', 'tvaDeductible', 'netAPayer', 'timbre', 'fodec', 'retenuesOperees', 'irpp', 'tfp', 'foprolos', 'aDecaisser'];
const decl = (l: Livre, m: string) => KC.declarationMensuelle(l, m);
const lire = (l: Livre, m: string) => { const c = decl(l, m).cases; return CINQ.map((k) => c[k]?.montant); };
const echec = (l: Livre, m: string, id: string) => decl(l, m).controles.find((c) => c.id === id && !c.ok)?.detail ?? '';
const passer = (l: Livre, p: Preparee | null) => { if (p?.lignes.length) l.ecritures.push({ id: `d${rang += 1}`, date: p.date, journal: 'OD', piece: p.piece, statut: 'validee', valideeLe: heure(), lignes: p.lignes }); };
const ecrire = (l: Livre, m: string) => { const d = decl(l, m); passer(l, d.ecritureExistante ? KC.ecritureComplementDeclaration(l, d) : d.rienAEcrire ? null : KC.ecritureDeclaration(l, d)); };
// Le dépôt comme le serveur le garde : des montants, ou null ; ni motif, ni détail.
const poser = (l: Livre, m: string, cases: Record<string, Case>) => {
  const t = heure();
  l.declarations.push({ periode: m, type: 'mensuelle', prepareeLe: t, cases, deposee: { le: new Date(t).toISOString().slice(0, 10) } });
};
const deposer = (l: Livre, m: string, ecriture = true) => {
  if (ecriture) ecrire(l, m);
  poser(l, m, Object.fromEntries(Object.entries(decl(l, m).cases).map(([k, v]) => [k, { montant: v.montant }])));
};
const neant = (l: Livre, m: string) => poser(l, m, Object.fromEntries(NEANT.map((k) => [k, { montant: 0 }])));
const horsLivre = (l: Livre, m: string, montant: number) => poser(l, m, { aDecaisser: { montant } });
const rubrique = (l: Livre, m: string, id: string) => (KC.formulaireMensuel(l, decl(l, m)).rubriques.find((r) => r.id === id) as { lignes: LigneF[] }).lignes.map((x) => [x.libelle, x.montant]);
// L'exercice d'après : ses à-nouveaux portent les soldes, et il lit ce que l'année d'avant n'a pas déclaré.
const anouveaux = (l: Livre, suivant: Livre) => {
  const soldes = new Map<string, number>(); let resultat = 0;
  for (const x of l.ecritures.filter((y) => y.statut !== 'brouillard').flatMap((y) => y.lignes)) {
    const v = mille(x.debit) - mille(x.credit);
    if (/^[67]/.test(x.compte)) resultat += v; else soldes.set(x.compte, (soldes.get(x.compte) ?? 0) + v);
  }
  soldes.set('120000', (soldes.get('120000') ?? 0) + resultat);
  suivant.ecritures = suivant.ecritures.filter((x) => x.journal !== 'AN');
  const lignes = [...soldes].filter(([, v]) => v).map(([c, v]): [string, number, number] => [c, Math.max(0, v) / 1000, Math.max(0, -v) / 1000]);
  if (lignes.length) suivant.ecritures.unshift(e(`${Number(l.exercice.au.slice(0, 4)) + 1}-01-01`, 'AN', lignes));
  suivant.avant = KC.etatEnFinDExercice(l);
  l.suivant = { declarations: suivant.declarations };
};

describe('1.390.399 — ce qui arrive après un dépôt se déclare une fois', () => {
  it('un mois déposé « Néant » n\'est pas ouvert : la vente de mars retrouvée se déclare en mai', () => {
    for (const vide of [(l: Livre) => neant(l, M(4)), (l: Livre) => horsLivre(l, M(4), 0), (l: Livre) => horsLivre(l, M(4), 37.5)]) {
      const l = livreAvec([vente(M(1), 80), vente(M(2), 90), vente(M(3), 100), vente(M(5), 200), achat(M(5), 50)]);
      for (const m of [M(1), M(2), M(3)]) deposer(l, m);
      vide(l);
      l.ecritures.push(vente(M(3), 119.019), timbre(M(3), 1));
      expect(decl(l, M(3)).apresDepot).toMatchObject({ reste: true, ou: M(5) });
      expect(echec(l, M(3), 'depot-perime')).toContain('la différence se déclare en mai 2029, le premier mois pas encore déposé');
      expect(CINQ.map((k) => decl(l, M(4)).cases[k]?.montant)).toEqual([0, 0, 0, 0, 0]);
      expect([lire(l, M(5)), decl(l, M(5)).cases.timbre?.montant]).toEqual([[319.019, 50, 0, 269.019, 0], 1]);
      expect(rubrique(l, M(5), 'tva')[1]).toEqual(['Dont la TVA de mars, saisie après le dépôt', 119.019]);
      ecrire(l, M(5));
      expect(['4367', '4368', '4366'].map((c) => solde(l, c))).toEqual([0, 0, 0]);
    }
  });

  it('une pièce arrivée DANS le mois déposé « Néant » : il reste à zéro, et mai la déclare', () => {
    for (const vide of [neant, (l: Livre, m: string) => horsLivre(l, m, 0)]) {
      const l = livreAvec([vente(M(3), 100), vente(M(5), 200)]);
      deposer(l, M(3)); vide(l, M(4));
      l.ecritures.push(vente(M(4), 19.019));
      expect([lire(l, M(4)), decl(l, M(4)).complement, decl(l, M(4)).rienAEcrire]).toEqual([[0, 0, 0, 0, 0], [], true]);
      expect(echec(l, M(4), 'depot-perime')).toMatch(/0,000.DT → 19,019.DT.*se déclare en mai 2029/);
      expect(lire(l, M(5))).toEqual([219.019, 0, 0, 219.019, 0]);
    }
  });

  it('une vente de décembre, l\'année déposée en entier : janvier la déclare sur sa ligne, avec le crédit déposé', () => {
    const l = livreAvec([achat(M(12), 58)]), s = livreAvec([vente(M(1, 2030), 150), achat(M(1, 2030), 50)], 2030);
    for (let m = 1; m <= 12; m += 1) deposer(l, M(m));
    l.ecritures.push(vente(M(12), 19), timbre(M(12), 1), loyer(M(12), 45));
    // Le livre de 2030 n'existe pas : la page ne promet aucun mois ouvert, et le complément reste offert.
    const d = decl(l, M(12));
    expect(d.apresDepot).toMatchObject({ reste: true, ou: '', attend: '2030-01', complement: M(12) });
    expect(echec(l, M(12), 'depot-perime')).toMatch(/la différence se déclare en janvier 2030, sur une ligne à part, une fois l'exercice 2030 ouvert \(tous les mois d'ici là sont déposés\)\. À VÉRIFIER/);
    expect(echec(l, M(12), 'depot-perime')).not.toContain('le premier mois pas encore déposé');
    expect(KC.controlesCloture(l, { aujourdhui: '2030-02-10' }).find((c) => c.id === 'declarations')?.detail).toMatch(/La différence se déclare en janvier 2030, sur une ligne à part, une fois l'exercice 2030 ouvert/);
    expect(lire(l, M(12))).toEqual([0, 58, 0, 0, 58]);
    // Il existe : janvier la prend.
    anouveaux(l, s);
    expect(decl(l, M(12)).apresDepot).toMatchObject({ reste: true, ou: '2030-01' });
    expect(decl(l, M(12)).complement).toEqual([]);
    const j = decl(s, M(1, 2030));
    expect([lire(s, M(1, 2030)), j.cases.timbre?.montant, j.cases.retenuesOperees?.montant]).toEqual([[169, 50, 58, 61, 0], 1, 45]);
    expect(rubrique(s, M(1, 2030), 'tva')[1]).toEqual(['Dont la TVA de décembre 2029, saisie après le dépôt', 19]);
    ecrire(s, M(1, 2030));
    expect(['4367', '4368', '4352', '4366', '4364'].map((c) => solde(s, c))).toEqual([0, 0, 0, 0, 0]);
    deposer(s, M(1, 2030));
    anouveaux(l, s);
    expect([decl(l, M(12)).apresDepot, lire(s, M(2, 2030))]).toEqual([expect.objectContaining({ reste: false, dans: '2030-01' }), [0, 0, 0, 0, 0]]);
  });

  it('l\'année déposée en entier, le complément de décembre écrit avec sa rectificative : janvier ne redéclare rien', () => {
    const l = livreAvec([vente(M(10), 30), vente(M(12), 10), achat(M(12), 68)]), s = livreAvec([vente(M(1, 2030), 150), achat(M(1, 2030), 50)], 2030);
    for (let m = 1; m <= 12; m += 1) deposer(l, M(m));
    l.ecritures.push(vente(M(12), 19), vente(M(10), 4));
    expect(decl(l, M(10)).apresDepot?.complement).toBe(M(12));
    const c = KC.ecritureComplementDeclaration(l, decl(l, M(12)));
    expect(c?.lignes.map((x) => [x.compte, x.debit, x.credit])).toEqual([['436700', 23, 0], ['436600', 0, 23]]);
    expect(echec(l, M(12), 'decl-complete')).toMatch(/écris-le seulement si une déclaration rectificative est déposée/);
    passer(l, c);
    expect([decl(l, M(12)).complement, decl(l, M(12)).apresDepot, decl(l, M(10)).apresDepot?.reste]).toEqual([[], expect.objectContaining({ reste: false, par: ['DECL-2029-12-C1'] }), false]);
    anouveaux(l, s);
    expect(lire(s, M(1, 2030))).toEqual([150, 50, 35, 65, 0]);
  });

  it('une paie faite après le dépôt : la TFP et le FOPROLOS se reprennent comme l\'IRPP, avec ou sans paie ce mois-ci', () => {
    const l = livreAvec([vente(M(1), 100), vente(M(2), 100)]);
    paie(l, M(3), 100, 40, 20); // le dossier a une paie : celle de janvier manque
    deposer(l, M(1));
    expect(l.declarations[0]?.cases.tfp).toEqual({ montant: null });
    paie(l, M(1), 100, 40, 20);
    expect(rubrique(l, M(2), 'tfp').slice(1)).toEqual([['TFP de janvier, saisie après le dépôt', 40]]);
    expect(rubrique(l, M(2), 'foprolos').slice(1)).toEqual([['FOPROLOS de janvier, saisi après le dépôt', 20]]);
    expect(KC.formulaireMensuel(l, decl(l, M(2))).total).toBe(260);
    const avant = KC.formulaireMensuel(l, decl(l, M(2))).total;
    paie(l, M(2), 100, 40, 20);
    expect([KC.formulaireMensuel(l, decl(l, M(2))).total, decl(l, M(2)).cases.tfp?.montant]).toEqual([avant + 160, 80]);
    deposer(l, M(2));
    expect([decl(l, M(1)).apresDepot, decl(l, M(3)).cases.tfp?.montant]).toEqual([expect.objectContaining({ reste: false, dans: M(2) }), 40]);
  });

  it('un livre venu du client, la TFP et le FOPROLOS ensemble : la paie tardive se reprend dans leur somme', () => {
    const l = livreAvec([vente(M(1), 100), vente(M(2), 100)]);
    deposer(l, M(1));
    paie(l, M(1), 100, 40, 20, false);
    expect(rubrique(l, M(2), 'tfp').slice(1)).toEqual([['TFP et FOPROLOS de janvier, saisis après le dépôt', 60]]);
    expect(KC.formulaireMensuel(l, decl(l, M(2))).total).toBe(260);
    expect(echec(l, M(1), 'depot-perime')).toContain('se déclare en février 2029');
    deposer(l, M(2));
    expect([decl(l, M(1)).apresDepot?.reste, rubrique(l, M(3), 'tfp').length]).toEqual([false, 1]);
  });

  it('un complément déjà écrit, sa rectificative déposée : février ne le redéclare pas, et rien ne propose de le défaire', () => {
    const l = livreAvec([vente(M(1), 532.368), achat(M(1), 370.4), vente(M(2), 493.182), achat(M(2), 385.805)]);
    deposer(l, M(1));
    l.ecritures.push(vente(M(1), 19.019));
    passer(l, { date: '2029-01-31', piece: 'DECL-2029-01-C1', lignes: [{ compte: '436700', debit: 19.019, credit: 0 }, { compte: '436500', debit: 0, credit: 19.019 }] });
    expect([lire(l, M(2)), decl(l, M(1)).complement]).toEqual([[493.182, 385.805, 0, 107.377, 0], []]);
    expect(decl(l, M(1)).apresDepot).toMatchObject({ reste: false, par: ['DECL-2029-01-C1'] });
    ecrire(l, M(2));
    expect([solde(l, '4367'), solde(l, '4365')]).toEqual([0, -(161968 + 19019 + 107377)]);
    // Une autre pièce arrive : elle seule attend février.
    l.ecritures.push(vente(M(1), 5));
    expect([decl(l, M(1)).complement, lire(l, M(2))]).toEqual([[], [498.182, 385.805, 0, 112.377, 0]]);
  });

  it('« une fois validé » vaut le formulaire obtenu en validant vraiment, avec un mois d\'avant déposé', () => {
    const l = livreAvec([vente(M(1), 532.368), achat(M(1), 370.4), vente(M(2), 493.182), achat(M(2), 385.805)]);
    deposer(l, M(1));
    const attend = achat(M(2), 10, 'brouillard');
    l.ecritures.push(vente(M(1), 119.019), attend);
    const promis = KC.formulaireUneFoisValide(l, decl(l, M(2)))?.formulaire;
    expect([promis?.total, promis?.rubriques.find((r) => r.id === 'tva')?.lignes[0]?.montant]).toEqual([216.396, 612.201]);
    attend.statut = 'validee';
    expect(promis).toEqual(KC.formulaireMensuel(l, decl(l, M(2))));
    // Sur un mois déposé, valider ne change plus ce qui a été déposé.
    const tard = vente(M(1), 7, 'brouillard'), avant = KC.formulaireMensuel(l, decl(l, M(1)));
    l.ecritures.push(tard);
    expect(KC.formulaireUneFoisValide(l, decl(l, M(1)))?.formulaire).toEqual(avant);
  });
});

// Dix-huit mois au hasard, déposés l'un après l'autre : avec ou sans leur écriture, « Néant », ou hors du livre ; des pièces, des
// avoirs, des timbres, des retenues et des paies arrivent n'importe quand, dans un mois déposé ou non, d'une année à l'autre.
describe('1.390.399 — le filet : chaque millime se déclare une fois, d\'un exercice à l\'autre', () => {
  const SEPT = ['coll', 'ded', 'timbre', 'rs', 'irpp', 'tfp', 'fop'] as const;
  type Cle = (typeof SEPT)[number];
  type Sept = Record<Cle, number>;
  const zero = (): Sept => ({ coll: 0, ded: 0, timbre: 0, rs: 0, irpp: 0, tfp: 0, fop: 0 });
  const FIN = 11, DERNIER = 17;
  it('un tirage de soixante dossiers', () => {
    let g = Number(process.env.GRAINE) || 399;
    const alea = (n: number) => { g = (g * 1103515245 + 12345) % 2147483648; return Math.floor((g / 2147483648) * n); };
    const de = (max: number) => (1 + alea(max)) / 1000;
    const vus = { neant: 0, ailleurs: 0, complements: 0, janvier: 0, tardifs: 0, promesses: 0, brouillards: 0 };
    for (let k = 0; k < (Number(process.env.TIRAGES) || 60); k += 1) {
      horloge = Date.UTC(2031, 0, 1);
      const depart = alea(3) ? 0 : de(400000), A = livreAvec(depart ? [e('2029-01-01', 'AN', [['436400', depart, 0], ['101000', 0, depart]])] : []), B = livreAvec([], 2030);
      const separes = alea(2) === 0, deB = (i: number) => (i > FIN ? B : A), per = (i: number) => M((i % 12) + 1, i > FIN ? 2030 : 2029);
      let ouvert2030 = false;
      const relier = () => { if (ouvert2030) anouveaux(A, B); };
      const vu = Array.from({ length: DERNIER + 1 }, zero), pris = zero(), dehors = new Set<number>(), aEcrire: number[] = [];
      const relus: { i: number; lu: unknown }[] = [];
      let credit = mille(depart), paye = 0;
      const piece = (i: number, statut = 'validee') => {
        if (dehors.has(i)) return null;
        const l = deB(i), m = per(i), v = vu[i] as Sept, t = de(300000), sens = alea(6) ? 1 : -1, quoi = alea(9);
        const ajout: Partial<Sept> = quoi < 3 ? { coll: sens * mille(t) } : quoi < 6 ? { ded: sens * mille(t) } : quoi === 6 ? { timbre: 1000 } : quoi === 7 ? { rs: mille(t) } : {};
        let x: Ecriture;
        if (quoi < 3) x = vente(m, sens * t, statut); else if (quoi < 6) x = achat(m, sens * t, statut); else if (quoi === 6) x = timbre(m, 1, statut); else if (quoi === 7) x = loyer(m, t, statut);
        else {
          const [a, b, c] = [de(90000), de(9000), de(5000)];
          x = paie(l, m, a, b, c, separes, statut); l.ecritures.pop();
          Object.assign(ajout, { irpp: mille(a), tfp: mille(b), fop: mille(c) });
        }
        l.ecritures.push(x);
        const compter = () => { for (const c of SEPT) v[c] += ajout[c] ?? 0; };
        if (statut === 'validee') compter();
        return () => { x.statut = 'validee'; compter(); };
      };
      const reste = (i: number): Sept => Object.fromEntries(SEPT.map((c) => [c, vu.slice(0, i + 1).reduce((t, x, j) => t + (dehors.has(j) ? 0 : x[c]), 0) - pris[c]])) as Sept;
      // Ce que la page déclare, taxe par taxe : la TFP et le FOPROLOS ensemble quand le livre ne les sépare pas.
      const declare = (d: Decl) => {
        const c = d.cases, taxe = (x: string) => (c[x]?.montant == null ? mille(c[`${x}Retard`]?.montant) + mille(c[x]?.ensemble?.montant) : mille(c[x]?.montant));
        const [tfp, fop] = [taxe('tfp'), taxe('foprolos')];
        return [...CINQ.map((x) => mille(c[x]?.montant)), mille(c.timbre?.montant), mille(c.retenuesOperees?.montant), c.irpp?.montant == null ? mille(c.irppRetard?.montant) : mille(c.irpp?.montant), ...(separes ? [tfp, fop] : [tfp + fop])];
      };
      const attendu = (r: Sept, c: number) => { const net = r.coll - r.ded - c; return [r.coll, r.ded, c, Math.max(0, net), Math.max(0, 0 - net), r.timbre, r.rs, r.irpp, ...(separes ? [r.tfp, r.fop] : [r.tfp + r.fop])]; };
      for (let i = 0; i <= DERNIER; i += 1) {
        const l = deB(i), m = per(i), ou = `dossier ${k}, ${m}`;
        for (let n = alea(4); n > 0; n -= 1) piece(i);
        for (let n = alea(3); n > 0; n -= 1) { piece(alea(i + 1)); vus.tardifs += 1; }
        if (alea(4) === 0) piece(Math.min(DERNIER, i + 1)); // le mois d'après a déjà commencé
        relier();
        const rien = SEPT.every((c) => !(vu[i] as Sept)[c]);
        if (rien && alea(2)) { neant(l, m); vus.neant += 1; }
        else if (alea(9) === 0) {
          // Ses pièces ont été déclarées ailleurs : rien ne s'y reprend, et ce qui attendait attend encore.
          const v = vu[i] as Sept, net = v.coll - v.ded - credit;
          horsLivre(l, m, (Math.max(0, net) + v.timbre + v.rs + 1000) / 1000); dehors.add(i); vus.ailleurs += 1;
          if (!decl(l, m).rienAEcrire) { ecrire(l, m); paye += Math.max(0, net) + v.timbre + v.rs; } else expect([v.coll, v.timbre, v.rs], ou).toEqual([0, 0, 0]);
          credit = Math.max(0, 0 - net);
        } else {
          const plusTard = alea(3) === 0 ? [piece(i, 'brouillard'), piece(i, 'brouillard')] : [];
          if (plusTard.length) {
            const promis = KC.formulaireUneFoisValide(l, decl(l, m))?.formulaire;
            for (const valider of plusTard) valider?.();
            expect(promis, `${ou}, une fois validé`).toEqual(KC.formulaireMensuel(l, decl(l, m))); vus.brouillards += 1;
          }
          const r = reste(i), net = r.coll - r.ded - credit;
          expect(declare(decl(l, m)), ou).toEqual(attendu(r, credit));
          if (i === FIN + 1 && SEPT.some((c) => r[c] !== (vu[i] as Sept)[c])) vus.janvier += 1;
          const tard = alea(4) === 0;
          deposer(l, m, !tard);
          if (tard) aEcrire.push(i);
          for (const c of SEPT) pris[c] += r[c];
          relus.push({ i, lu: attendu(r, credit) });
          credit = Math.max(0, 0 - net); paye += Math.max(0, net) + r.timbre + r.rs;
        }
        relier();
        if (alea(2) || i === FIN || i === DERNIER) for (const x of aEcrire.splice(0)) ecrire(deB(x), per(x));
        if (i === FIN) {
          // L'année est déposée en entier, et 2030 n'existe pas encore.
          for (let n = alea(5); n > 0; n -= 1) piece(alea(FIN + 1));
          const r = reste(FIN), d = decl(A, per(FIN)), c = KC.ecritureComplementDeclaration(A, d), depose = relus.find((x) => x.i === FIN);
          if (depose && d.ecritureExistante && alea(2)) {
            passer(A, c);
            // La rectificative de décembre : ce que son écriture porte est déclaré ; la TVA déductible, autant que le net le dit.
            const avant = (depose.lu as number[])[4] ? 0 - ((depose.lu as number[])[4] ?? 0) : (depose.lu as number[])[3] ?? 0, net = avant + r.coll - r.ded, prise = net > 0 ? r.ded : Math.max(0, Math.min(avant + r.coll, r.ded));
            if (c) {
              vus.complements += 1; credit = Math.max(0, 0 - (avant + r.coll - prise)); paye += Math.max(0, net) - Math.max(0, avant) + r.timbre + r.rs;
              Object.assign(pris, { coll: pris.coll + r.coll, ded: pris.ded + prise, timbre: pris.timbre + r.timbre, rs: pris.rs + r.rs });
            }
          }
        }
        // Ce qui a été déposé ne bouge plus ; ce qui attend dit où il se déclare, sans promettre un mois qui n'existe pas.
        const suivant = i < DERNIER && (i !== FIN || ouvert2030) ? per(i + 1) : i === DERNIER ? '2030-07' : '';
        for (const x of relus.filter((y) => y.i === i || i === FIN || alea(2))) {
          const d = decl(deB(x.i), per(x.i)), a = `${ou}, relu ${per(x.i)}`;
          expect(declare(d), a).toEqual(x.lu);
          if (d.apresDepot?.reste) {
            expect([d.apresDepot.ou, d.apresDepot.attend], a).toEqual(suivant ? [suivant, ''] : ['', '2030-01']);
            if (!suivant) { expect(KC.phraseOuSeDeclare(d.apresDepot), a).not.toContain('pas encore déposé'); vus.promesses += 1; }
          }
          if (!(i === FIN && x.i === FIN)) expect(d.complement, a).toEqual([]);
        }
        if (i === FIN) { ouvert2030 = true; relier(); }
      }
      for (const x of aEcrire) ecrire(deB(x), per(x));
      relier();
      const r = reste(DERNIER), ou = `dossier ${k}`;
      expect([solde(B, '4367'), solde(B, '4368'), solde(B, '4352'), solde(B, '4366') + solde(B, '4364'), 0 - solde(B, '4365')], ou).toEqual([0 - r.coll, 0 - r.timbre, 0 - r.rs, credit + r.ded, paye]);
    }
    // Le tirage a bien passé par chaque cas : un filet qui ne rencontre rien n'attrape rien.
    expect(Object.entries(vus).filter(([, n]) => n < 10)).toEqual([]);
  }, 120_000);
});
