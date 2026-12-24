// (1.390.416) Les certificats de retenue et le fichier que TEJ lit. Trois exigences : le fichier passe le schéma officiel ;
// chaque certificat tombe juste pour lui-même (les contrôles du cahier) ; et la somme du mois est, au millime, la retenue que
// le livre porte (deux chemins, un chiffre).

import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculerAchat, type LigneAchat, type NatureAchat } from '../../moteur/achats.ts';
import { TND } from '../../moteur/argent.ts';
import {
  certificatsDeposes, changementsTej, fichierTej, figerCertificat, limiteTej, manquesDuDeclarant, matriculeTej, moisTej, personneDuMatricule, texteTej,
  type Beneficiaire, type Certificat, type ContenuTej, type FamilleRetenue, type MoisTej, type NatureRetenue, type PieceRetenue,
} from '../../moteur/tej.ts';
import { convertirAchat, factureDAchatAuHasard, type AchatDonne } from './v10-achats.ts';
import { demo, entier, exiger, hasard, v10, type Societe } from './v10.ts';

const XSD = path.join(process.cwd(), 'tests/donnees/tej/TEJDeclarationRS_v1.0.xsd');
function valider(xml: string) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tej-')), 'mois.xml');
  fs.writeFileSync(f, xml);
  const r = cp.spawnSync('xmllint', ['--noout', '--schema', XSD, f], { encoding: 'utf8' });
  if (r.error) throw new Error('xmllint est introuvable : le schéma TEJ ne serait pas relu');
  return { ok: r.status === 0, sortie: `${r.stdout}${r.stderr}` };
}

// Les natures d'un essai : le code que TEJ attend et le taux que le cahier écrit en face (à six décimales).
const NATURES: NatureRetenue[] = [
  { code: 'honoraires', tej: 'RS2_000002', taux: 30_000n }, { code: 'honoraires-forfait', tej: 'RS2_000001', taux: 100_000n },
  { code: 'loyer', tej: 'RS1_000002', taux: 100_000n }, { code: 'achat', tej: 'RS7_000001', taux: 15_000n }, { code: 'achat-is15', tej: 'RS7_000002', taux: 10_000n },
];
const DECLARANT = { matricule: '7654321B/A/M/000', personne: 'PM' as const };
const comptable: Beneficiaire = {
  cle: 'f1', nom: 'Cabinet Ben Salah & Associés', adresse: '12, rue de l\'Église -- Sfax', courriel: 'contact@bensalah.example', telephone: '+216 74 123 456',
  resident: true, personne: 'PM', matricule: '1234567A/A/M/000', cin: '', naissance: '',
};
const bailleur: Beneficiaire = { ...comptable, cle: 'f2', nom: 'Mongi Trabelsi', matricule: '', cin: '01234567', naissance: '1961-04-07', personne: null };

type Donnee = {
  cle: string; nature?: NatureAchat; date?: string; objet?: string | null; taux: bigint; lignes: [ht: string, tva: number][]; frais?: string; seuil?: string;
  payes?: [cle: string, date: string, montant: string][];
};
const mil = (s: string) => BigInt(s.replace(/[ ,]/g, ''));
function piece(d: Donnee): PieceRetenue {
  const lignes: LigneAchat[] = d.lignes.map(([ht, tva]) => ({ quantite: 1000n, prixUnitaire: mil(ht) * 1000n, tauxTva: BigInt(tva) * 10_000n }));
  const nature = d.nature ?? 'facture';
  const t = calculerAchat({ nature, devise: TND, cours: undefined, lignes, frais: mil(d.frais ?? '0,000'), tauxRetenue: d.taux, tvaRecuperable: true, ...(d.seuil ? { seuilRetenue: mil(d.seuil) } : {}) }, TND);
  return {
    cle: d.cle, nature, date: d.date ?? '2026-11-02', numero: d.cle.toUpperCase(), objet: d.objet === undefined ? 'honoraires' : d.objet, devise: TND, cours: undefined,
    tauxRetenue: d.taux, totaux: t, reglements: (d.payes ?? []).map(([cle, date, montant]) => ({ cle, date, montant: mil(montant) })),
  };
}
const famille = (d: Donnee, rattachees: Donnee[] = [], beneficiaire = comptable): FamilleRetenue => ({ tete: piece(d), rattachees: rattachees.map(piece), beneficiaire });
const dit = (c: Certificat) => [c.reglement, ...[c.ht, c.tva, c.ttc, c.retenue, c.net].map(Number)];

// Les contrôles du cahier, sur chaque ligne et sur les totaux.
function tombeJuste(m: MoisTej) {
  const arrondi = (n: bigint, d: bigint) => (n * 2n + d) / (2n * d);
  for (const c of m.certificats) {
    for (const o of c.operations) {
      expect(o.tva).toBe(arrondi(o.ht * o.tauxTva, 1_000_000n));
      expect(o.ttc).toBe(o.ht + o.tva);
      expect(o.retenue).toBe(arrondi(o.ttc * c.tauxRetenue, 1_000_000n));
      expect(o.net).toBe(o.ttc - o.retenue);
    }
    const somme = (f: (o: Certificat['operations'][number]) => bigint) => c.operations.reduce((s, o) => s + f(o), 0n);
    expect([c.ht, c.tva, c.ttc, c.retenue, c.net]).toEqual([somme((o) => o.ht), somme((o) => o.tva), somme((o) => o.ttc), somme((o) => o.retenue), somme((o) => o.net)]);
  }
}

describe('les certificats d\'un mois', () => {
  const lesTrois = [
    // Le timbre d'un millier de millimes : payé, jamais retenu, absent du certificat.
    famille({ cle: 'a', taux: 30_000n, lignes: [['1000,000', 19]], frais: '1,000', payes: [['r1', '2026-11-10', '1155,300']] }),
    famille({ cle: 'b', taux: 100_000n, objet: 'loyer', lignes: [['1500,000', 19]], payes: [['r2', '2026-11-05', '1606,500']] }, [], bailleur),
    famille({ cle: 'c', taux: 10_000n, objet: 'achat-is15', lignes: [['2400,000', 19]], payes: [['r3', '2026-11-28', '2827,440']] }),
  ];

  it('un par règlement, au millime ; le mois les additionne', () => {
    const m = moisTej('2026-11', lesTrois, NATURES);
    expect(m.certificats.map(dit)).toEqual([
      ['r2', 1500000, 285000, 1785000, 178500, 1606500],
      ['r1', 1000000, 190000, 1190000, 35700, 1154300],
      ['r3', 2400000, 456000, 2856000, 28560, 2827440],
    ]);
    expect([m.total.ht, m.total.tva, m.total.ttc, m.total.retenue, m.total.net].map(Number)).toEqual([4900000, 931000, 5831000, 242760, 5588240]);
    expect([m.manques, m.hors, m.ecartsDeTaux, m.retenueDuMois]).toEqual([[], [], [], 242760n]);
    expect(m.certificats.map((c) => [c.reference, c.annee, c.tej])).toEqual([['SF-r2', '2026', 'RS1_000002'], ['SF-r1', '2026', 'RS2_000002'], ['SF-r3', '2026', 'RS7_000002']]);
    tombeJuste(m);
    // Un autre mois n'en porte aucun ; une facture non réglée non plus.
    expect(moisTej('2026-12', lesTrois, NATURES)).toMatchObject({ certificats: [], hors: [], retenueDuMois: 0n });
    expect(moisTej('2026-11', [famille({ cle: 'n', taux: 30_000n, lignes: [['500,000', 19]] })], NATURES).certificats).toEqual([]);
  });

  it('payée en deux fois, à cheval sur deux mois : deux certificats, chacun juste, et rien de perdu', () => {
    const f = [famille({ cle: 'a', taux: 30_000n, lignes: [['1000,000', 19]], frais: '1,000', payes: [['r1', '2026-11-10', '400,000'], ['r2', '2026-12-05', '755,300']] })];
    const nov = moisTej('2026-11', f, NATURES), dec = moisTej('2026-12', f, NATURES);
    expect(nov.certificats.map(dit)).toEqual([['r1', 346230, 65784, 412014, 12360, 399654]]);
    expect(dec.certificats.map(dit)).toEqual([['r2', 653770, 124216, 777986, 23340, 754646]]);
    tombeJuste(nov); tombeJuste(dec);
  });

  it('deux taux de TVA : une ligne par taux, la retenue du certificat reste celle du livre', () => {
    const m = moisTej('2026-11', [famille({ cle: 'a', taux: 15_000n, objet: 'achat', lignes: [['333,333', 7], ['1777,777', 19], ['41,000', 19]], payes: [['r1', '2026-11-10', '1000,000']] })], NATURES);
    const c = m.certificats[0] as Certificat;
    expect(c.operations.map((o) => Number(o.tauxTva))).toEqual([70000, 190000]);
    expect(c.retenue).toBe(m.retenueDuMois);
    expect(c.retenue).toBe(15228n);
    tombeJuste(m);
  });

  it('un acompte a son certificat, au jour où il est versé ; la facture ne porte plus que le reste', () => {
    const f = [famille({ cle: 'a', taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r2', '2026-12-10', '808,010']] },
      [{ cle: 'ac', nature: 'acompte', date: '2026-11-03', objet: null, taux: 30_000n, lignes: [['300,000', 19]], payes: [['r1', '2026-11-03', '346,290']] }])];
    const nov = moisTej('2026-11', f, NATURES), dec = moisTej('2026-12', f, NATURES);
    // L'acompte ne dit pas sa nature : c'est celle de sa facture.
    expect(nov.certificats.map((c) => [...dit(c), c.tej])).toEqual([['r1', 300000, 57000, 357000, 10710, 346290, 'RS2_000002']]);
    expect(dec.certificats.map(dit)).toEqual([['r2', 700000, 133000, 833000, 24990, 808010]]);
    expect([nov.manques, dec.manques]).toEqual([[], []]);
  });

  it('un acompte trop petit pour être retenu : la facture opère toute la retenue, sur toute son assiette', () => {
    const f = [famille({ cle: 'a', taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r2', '2026-12-10', '797,300']] },
      [{ cle: 'ac', nature: 'acompte', date: '2026-11-03', taux: 30_000n, seuil: '1000,000', lignes: [['300,000', 19]], payes: [['r1', '2026-11-03', '357,000']] }])];
    expect(moisTej('2026-11', f, NATURES)).toMatchObject({ certificats: [], retenueDuMois: 0n });
    const dec = moisTej('2026-12', f, NATURES);
    expect(dec.certificats.map(dit)).toEqual([['r2', 1000000, 190000, 1190000, 35700, 1154300]]);
  });

  it('un avoir retire ses propres taux de TVA ; à un autre taux de retenue, l\'assiette suit la retenue qui reste due', () => {
    const avec = (avoir: Donnee, paye: string) => moisTej('2026-11', [famille({ cle: 'a', date: '2026-11-02', taux: 30_000n, lignes: [['1000,000', 19], ['200,000', 7]], payes: [['r1', '2026-11-10', paye]] }, [avoir])], NATURES);
    // Toute la ligne à 7 % est rendue : le certificat ne parle plus que de la ligne à 19 %.
    const une = avec({ cle: 'av', nature: 'avoir', date: '2026-11-04', taux: 30_000n, lignes: [['200,000', 7]] }, '1154,300');
    expect(une.certificats[0]?.operations.map((o) => [o.tauxTva, o.ht].map(Number))).toEqual([[190000, 1000000]]);
    // L'avoir ne porte pas de retenue : le livre laisse 42,120 à la facture, son certificat aussi.
    const autre = avec({ cle: 'av', nature: 'avoir', date: '2026-11-04', taux: 0n, lignes: [['200,000', 7]] }, '1147,880');
    expect(autre.certificats.map(dit)).toEqual([['r1', 1200000, 204000, 1404000, 42120, 1361880]]);
    // L'avoir porte 1,5 % : il reste 38,910 à retenir, donc 1 297,000 de TTC à 3 %, partagés entre les deux taux de TVA.
    const moins = avec({ cle: 'av', nature: 'avoir', date: '2026-11-04', taux: 15_000n, lignes: [['200,000', 7]] }, '1151,090');
    expect([moins.hors, moins.certificats.map((c) => [c.ttc, c.retenue, c.operations.length].map(Number))]).toEqual([[], [[1297000, 38910, 2]]]);
    tombeJuste(une); tombeJuste(autre); tombeJuste(moins);
  });

  it('une facture de décembre payée en janvier : le mois est celui du paiement, l\'année celle de la facture', () => {
    const f = [famille({ cle: 'a', date: '2026-12-20', taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r1', '2027-01-05', '1154,300']] })];
    expect(moisTej('2026-12', f, NATURES).certificats).toEqual([]);
    expect(moisTej('2027-01', f, NATURES).certificats.map((c) => [c.date, c.annee])).toEqual([['2027-01-05', '2026']]);
  });

  it('un avoir avant le paiement réduit l\'assiette ; après, le même mois, il corrige le certificat ; un autre mois, il sort à part', () => {
    const avec = (dateAvoir: string, paye: string) => [famille({ cle: 'a', taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r1', '2026-11-10', paye]] },
      [{ cle: 'av', nature: 'avoir', date: dateAvoir, taux: 30_000n, lignes: [['200,000', 19]] }])];
    const juste = [['r1', 800000, 152000, 952000, 28560, 923440]];
    expect(moisTej('2026-11', avec('2026-11-05', '923,440'), NATURES).certificats.map(dit)).toEqual(juste);
    const apres = moisTej('2026-11', avec('2026-11-20', '1154,300'), NATURES);
    expect(apres.certificats.map(dit)).toEqual(juste);
    expect([apres.hors, apres.retenueDuMois]).toEqual([[], 28560n]);
    // Le certificat de novembre est déjà parti : il reste tel quel, et décembre dit ce qu'il faut corriger.
    const f = avec('2026-12-03', '1154,300'), dec = moisTej('2026-12', f, NATURES);
    expect(moisTej('2026-11', f, NATURES).certificats.map(dit)).toEqual([['r1', 1000000, 190000, 1190000, 35700, 1154300]]);
    expect(dec.certificats).toEqual([]);
    expect(dec.hors).toEqual([{ cle: 'av', piece: 'a', date: '2026-12-03', motif: 'regularisation', retenue: -7140n }]);
    expect(dec.retenueDuMois).toBe(-7140n);
    // Un avoir de toute la facture, le mois du paiement : plus rien n'est retenu, plus de certificat.
    const tout = [famille({ cle: 'a', taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r1', '2026-11-10', '500,000'], ['r2', '2026-11-12', '654,300']] },
      [{ cle: 'av', nature: 'avoir', date: '2026-11-25', taux: 30_000n, lignes: [['1000,000', 19]] }])];
    expect(moisTej('2026-11', tout, NATURES)).toMatchObject({ certificats: [], hors: [], retenueDuMois: 0n });
  });

  it('ce qui ne peut pas entrer au fichier se dit, avec son montant ; il ne retient pas les autres', () => {
    const etranger: Beneficiaire = { ...comptable, cle: 'x', resident: false };
    const enEuros = famille({ cle: 'e', taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r5', '2026-11-11', '1154,300']] });
    enEuros.tete = { ...enEuros.tete, devise: { code: 'EUR', decimales: 2 }, cours: 3_350_000n };
    const m = moisTej('2026-11', [
      ...lesTrois.slice(0, 1), enEuros,
      famille({ cle: 'd', taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r4', '2026-11-11', '1154,300']] }, [], etranger),
      // Une remise écrite à un autre taux de TVA que le reste : TEJ n'a pas de ligne négative.
      famille({ cle: 'g', taux: 30_000n, lignes: [['1000,000', 19], ['-100,000', 7]], payes: [['r6', '2026-11-12', '1050,510']] }),
      // Un taux de TVA que le cahier n'énumère pas, un taux de retenue à trois décimales : TEJ ne les écrit pas.
      famille({ cle: 'i', taux: 30_000n, lignes: [['100,000', 12]], payes: [['r8', '2026-11-14', '108,640']] }),
      famille({ cle: 'j', taux: 12_550n, lignes: [['100,000', 19]], payes: [['r9', '2026-11-15', '117,507']] }),
      famille({ cle: 'h', nature: 'avoir', taux: 30_000n, lignes: [['100,000', 19]], payes: [['r7', '2026-11-13', '115,430']] }),
    ], NATURES);
    expect(m.certificats.map((c) => c.reglement)).toEqual(['r1']);
    expect(m.hors.map((h) => [h.cle, h.motif, Number(h.retenue)])).toEqual([['r5', 'devise', 1195950], ['r4', 'etranger', 35700], ['r6', 'calcul', 32490], ['r8', 'calcul', 3360], ['r9', 'calcul', 1493], ['r7', 'remboursement', -3570]]);
    expect(m.manques).toEqual([]);
    expect(m.retenueDuMois).toBe(m.total.retenue + 1195950n + 35700n + 32490n + 3360n + 1493n - 3570n);
  });

  it('ce qui manque à une fiche se nomme, et un taux qui n\'est pas celui de la nature se signale sans bloquer', () => {
    const nu: Beneficiaire = { cle: 'v', nom: 'شركة', adresse: ' ', courriel: 'moi@', telephone: '74 12', resident: true, personne: null, matricule: '', cin: '', naissance: '' };
    const quoi = (b: Beneficiaire, objet: string | null = 'honoraires') => moisTej('2026-11', [famille({ cle: 'a', objet, taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r1', '2026-11-10', '1154,300']] }, [], b)], NATURES).manques.map((x) => x.quoi);
    expect(quoi(nu, null)).toEqual(['nature', 'nom', 'identite', 'adresse', 'courriel', 'telephone']);
    expect(quoi({ ...comptable, matricule: '1234567' })).toEqual(['matricule']);
    expect(quoi({ ...comptable, personne: null })).toEqual(['personne']);
    expect(quoi({ ...bailleur, cin: '123', naissance: '07/04/1961' })).toEqual(['cin', 'naissance']);
    expect(quoi({ ...comptable, courriel: 'a--b@bensalah.example' })).toEqual(['courriel']);
    expect(quoi(bailleur)).toEqual([]);
    const m = moisTej('2026-11', [famille({ cle: 'a', objet: 'honoraires-forfait', taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r1', '2026-11-10', '1154,300']] })], NATURES);
    expect(m.ecartsDeTaux).toEqual([{ reglement: 'r1', piece: 'a', objet: 'honoraires-forfait', attendu: 100_000n, opere: 30_000n }]);
    expect(m.manques).toEqual([]);
  });

  it('se dépose avant la fin du mois qui suit', () => {
    expect(['2026-11', '2026-12', '2027-01', '2028-01'].map(limiteTej)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2028-02-29']);
  });
});

describe('deux chemins, un chiffre : les certificats du mois et la retenue du livre', () => {
  type Donnees = { purchases: AchatDonne[]; suppliers?: { id: string; name: string }[] };
  const core = exiger('../../banc/v10/core.js') as { retenuesDeLaPeriode: (d: Donnees, c: Societe, p: { from: string; to: string }, cote: string) => { total: number } };
  const convertir = (p: AchatDonne, societe: Societe): PieceRetenue | null => {
    const a = convertirAchat(p, societe);
    if (typeof a === 'string') return null;
    const reglements = [];
    for (const [i, y] of (p.payments ?? []).entries()) {
      const montant = entier(Number(y.amount), a.devise.decimales);
      if (montant === null) return null;
      reglements.push({ cle: `${p.id}-${y.id || i}`, date: y.date ?? '', montant });
    }
    const { nature, devise, cours, tauxRetenue = 0n } = a;
    return { cle: p.id, nature, date: p.date ?? '', numero: p.number ?? null, objet: 'honoraires', devise, cours, tauxRetenue, totaux: calculerAchat(a, TND), reglements };
  };
  function familles(achats: AchatDonne[], societe: Societe): FamilleRetenue[] | null {
    const pieces = new Map(achats.map((p) => [p.id, convertir(p, societe)]));
    if ([...pieces.values()].some((p) => !p)) return null;
    const lie = (p: AchatDonne) => (p.kind === 'avoir' || p.kind === 'acompte') && !!p.achatLie && pieces.has(p.achatLie);
    return achats.filter((p) => !lie(p)).map((p) => ({
      tete: pieces.get(p.id) as PieceRetenue, rattachees: achats.filter((x) => lie(x) && x.achatLie === p.id).map((x) => pieces.get(x.id) as PieceRetenue), beneficiaire: comptable,
    }));
  }
  const moisDe = (achats: AchatDonne[]) => [...new Set(achats.flatMap((p) => [p.date ?? '', ...(p.payments ?? []).map((y) => y.date ?? '')]).map((d) => d.slice(0, 7)).filter(Boolean))].sort();
  const enMillimes = (v: number) => Math.round(v * 1000);

  it('l\'exemple de cinq ans : chaque mois, au millime', () => {
    const donnees = demo.buildDemoData({ ...v10.DEFAULT_COMPANY }, '2026-09-28') as unknown as Donnees & { company: Societe };
    const f = familles(donnees.purchases, donnees.company) as FamilleRetenue[];
    let mois = 0, certificats = 0;
    for (const m of moisDe(donnees.purchases)) {
      const r = moisTej(m, f, NATURES);
      expect([m, Number(r.retenueDuMois)]).toEqual([m, enMillimes(core.retenuesDeLaPeriode(donnees, donnees.company, { from: `${m}-01`, to: `${m}-31` }, 'achats').total)]);
      if (r.retenueDuMois) mois++;
      certificats += r.certificats.length;
      tombeJuste(r);
    }
    expect(mois).toBeGreaterThan(5);
    expect(certificats).toBeGreaterThan(5);
  });

  it('2 000 factures tirées au hasard, avec avoirs et acomptes payés : le même total, et des certificats toujours justes', () => {
    const societe = { ...v10.DEFAULT_COMPANY }, h = hasard(20261224);
    const vus = { certificats: 0, regularisations: 0, calcul: 0, plusieursLignes: 0 };
    let tires = 0;
    for (let i = 0; i < 2000; i++) {
      const achats = factureDAchatAuHasard(h, i).map((p) => ({ ...p, currency: 'DT', exchangeRate: '' }));
      for (const x of achats) if (x.kind === 'acompte' && h.suivant() < 0.7) x.payments = [{ id: 'a0', date: h.parmi(['2026-02-20', '2026-03-12']), amount: Number((h.entre(1, 900) + h.suivant()).toFixed(3)) }];
      const f = familles(achats, societe);
      if (!f) continue;
      tires++;
      for (const m of moisDe(achats)) {
        const r = moisTej(m, f, NATURES);
        const livre = enMillimes(core.retenuesDeLaPeriode({ purchases: achats, suppliers: [] }, societe, { from: `${m}-01`, to: `${m}-31` }, 'achats').total);
        if (Number(r.retenueDuMois) !== livre) throw new Error(`${i} ${m} : livre ${livre}, certificats ${r.retenueDuMois}`);
        tombeJuste(r);
        vus.certificats += r.certificats.length;
        vus.regularisations += r.hors.filter((x) => x.motif === 'regularisation').length;
        vus.calcul += r.hors.filter((x) => x.motif === 'calcul').length;
        vus.plusieursLignes += r.certificats.filter((c) => c.operations.length > 1).length;
      }
    }
    expect(tires).toBeGreaterThan(1500);
    expect(vus.certificats).toBeGreaterThan(800);
    expect(vus.regularisations).toBeGreaterThan(50);
    expect(vus.plusieursLignes).toBeGreaterThan(300);
    // « À saisir à la main » reste l'exception.
    expect(vus.calcul * 100).toBeLessThan(vus.certificats);
  });
});

describe('le fichier', () => {
  const f = [
    famille({ cle: 'a', taux: 30_000n, lignes: [['1000,000', 19], ['200,000', 7]], payes: [['b5f2c1d0-77aa-4c1e-9d1b-0123456789ab', '2026-11-10', '1361,880']] }),
    famille({ cle: 'b', taux: 15_000n, objet: 'achat', lignes: [['1500,000', 19]], payes: [['r2', '2026-11-05', '1758,225']] }, [], bailleur),
  ];
  const { certificats } = moisTej('2026-11', f, NATURES);

  it('un premier dépôt passe le schéma officiel, et porte le nom que TEJ relit', () => {
    const { nom, xml } = fichierTej({ declarant: DECLARANT, mois: '2026-11', acte: 0, ajouter: certificats });
    expect(nom).toBe('7654321B-2026-11-0.xml');
    const r = valider(xml);
    expect(r.ok, r.sortie).toBe(true);
    // Les deux personnes : une société par son matricule, une personne par sa carte d'identité et sa date de naissance.
    expect(xml).toContain('<Identifiant>1234567A</Identifiant>');
    expect(xml).toMatch(/<CIN>\s*<TypeIdentifiant>2<\/TypeIdentifiant>\s*<Identifiant>01234567<\/Identifiant>\s*<DateNaissance>07\/04\/1961</);
    expect(xml).toContain('<DatePayement>10/11/2026</DatePayement>');
    expect(xml).toContain('<Ref_certif_chez_declarant>SF-b5f2c1d0-77aa-4c1e-9d1b-0123456789ab</Ref_certif_chez_declarant>');
    // Les taux comme le cahier les écrit, et les montants en millimes entiers.
    expect(xml.match(/<TauxRS>[^<]*</g)).toEqual(['<TauxRS>1.5<', '<TauxRS>3<', '<TauxRS>3<']);
    expect(xml.match(/<TauxTVA>[^<]*</g)).toEqual(['<TauxTVA>19<', '<TauxTVA>19<', '<TauxTVA>7<']);
    expect(xml).toMatch(/<TotalMontantHT>1200000<\/TotalMontantHT>\s*<TotalMontantTVA>204000<\/TotalMontantTVA>\s*<TotalMontantTTC>1404000<\/TotalMontantTTC>\s*<TotalMontantRS>42120<\/TotalMontantRS>\s*<TotalMontantNetServi>1361880</);
    // Rien de ce que le cahier interdit.
    expect(xml).toContain('<NometprenonOuRaisonsociale>Cabinet Ben Salah et Associes</NometprenonOuRaisonsociale>');
    expect(xml).toContain('<Adresse>12, rue de l Eglise - Sfax</Adresse>');
    expect(xml).not.toMatch(/[^\x20-\x7e\n]|;|\*|&|--|\/\*|'/);
  });

  it('un rectificatif ajoute, modifie et annule, dans cet ordre ; un premier dépôt ne le peut pas', () => {
    const { nom, xml } = fichierTej({ declarant: DECLARANT, mois: '2026-11', acte: 1, ajouter: certificats.slice(0, 1), modifier: certificats.slice(1), annuler: ['SF-r9'] });
    expect(nom).toBe('7654321B-2026-11-1.xml');
    const r = valider(xml);
    expect(r.ok, r.sortie).toBe(true);
    expect(valider(fichierTej({ declarant: DECLARANT, mois: '2026-11', acte: 1, annuler: ['SF-r9'] }).xml).ok).toBe(true);
    expect(() => fichierTej({ declarant: DECLARANT, mois: '2026-11', acte: 0, annuler: ['SF-r9'] })).toThrow();
    // Un fichier vide, un certificat incomplet, un déclarant incomplet : aucun fichier.
    expect(() => fichierTej({ declarant: DECLARANT, mois: '2026-11', acte: 0 })).toThrow();
    const [c] = certificats as [Certificat, ...Certificat[]];
    expect(() => fichierTej({ declarant: DECLARANT, mois: '2026-11', acte: 0, ajouter: [{ ...c, tej: null }] })).toThrow();
    expect(() => fichierTej({ declarant: DECLARANT, mois: '2026-11', acte: 0, ajouter: [{ ...c, beneficiaire: { ...c.beneficiaire, telephone: '' } }] })).toThrow();
    expect(() => fichierTej({ declarant: { matricule: '', personne: 'PM' }, mois: '2026-11', acte: 0, ajouter: certificats })).toThrow();
    // Un matricule illisible ne dit pas non plus qui il est : on ne demande que lui.
    expect(manquesDuDeclarant({ matricule: '123', personne: null })).toEqual(['matricule']);
    expect(manquesDuDeclarant({ matricule: DECLARANT.matricule, personne: null })).toEqual(['personne']);
  });

  it('un texte se nettoie, un matricule s\'écrit de toutes les façons', () => {
    expect(texteTej('Société Générale d\'Électricité & Œuvres ; « Étoile » n° 5')).toBe('Societe Generale d Electricite et OEuvres Etoile n 5');
    expect(texteTej('l\'OR du Sud, l\'AND -- /* x */')).toBe('l OR du Sud, l AND - / x /');
    expect(texteTej('شركة النور')).toBe('');
    expect(['1234567A/A/M/000', '1234567 a a m 000', '1234567A', '1234567/A', '1234567', '12345678A', '1234567O/A/M/000'].map(matriculeTej)).toEqual(['1234567A', '1234567A', '1234567A', '1234567A', '', '', '']);
  });
});

describe('ce qui a changé depuis le dépôt', () => {
  const honoraires: Donnee = { cle: 'a', taux: 30_000n, lignes: [['1000,000', 19]], payes: [['r1', '2026-11-10', '1154,300']] };
  const mois = (d: Donnee = honoraires, qui = comptable, ...autres: FamilleRetenue[]) => moisTej('2026-11', [famille(d, [], qui), ...autres], NATURES).certificats;
  // Ce qui est gardé passe par la base : des textes, dans l'ordre de clés qui lui plaît.
  const renverser = (x: unknown): unknown => Array.isArray(x) ? x.map(renverser) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, renverser(v)])) : x;
  const garder = (f: Partial<ContenuTej>) => JSON.parse(JSON.stringify(renverser({ ajouter: [], modifier: [], annuler: [], ...f }))) as ContenuTej;
  const premier = garder({ ajouter: mois().map(figerCertificat) });
  const depuis = (c: Certificat[], ...fichiers: ContenuTej[]) => {
    const r = changementsTej(certificatsDeposes([premier, ...fichiers]), c);
    return [r.ajouter.map((x) => x.reference), r.modifier.map((x) => x.reference), r.annuler.map((x) => x.reference)];
  };
  const loyer = famille({ cle: 'b', taux: 100_000n, objet: 'loyer', lignes: [['1500,000', 19]], payes: [['r2', '2026-11-05', '1606,500']] }, [], bailleur);

  it('un certificat a changé quand le fichier le dirait autrement, et seulement alors', () => {
    const xml = (c: Certificat[]) => fichierTej({ declarant: DECLARANT, mois: '2026-11', acte: 0, ajouter: c }).xml;
    const variantes: [string, Certificat[], boolean][] = [
      ['rien', mois(), false],
      ['le numéro de la facture', mois({ ...honoraires, cle: 'zz' }), false],
      ['un autre établissement du même matricule', mois(honoraires, { ...comptable, matricule: '1234567A/A/M/001' }), false],
      ['un accent, un tiret double', mois(honoraires, { ...comptable, nom: 'Cabinet Ben Sàlah & Associés', adresse: '12, rue de l\'Eglise - Sfax' }), false],
      ['une facture plus grande, réglée pareil : le certificat suit le règlement', mois({ ...honoraires, lignes: [['1200,000', 19]] }), false],
      ['le montant réglé', mois({ ...honoraires, payes: [['r1', '2026-11-10', '1000,000']] }), true],
      ['la répartition de la TVA', mois({ ...honoraires, lignes: [['700,000', 19], ['300,000', 19]] }), false],
      ['un autre taux de TVA', mois({ ...honoraires, lignes: [['1000,000', 13]], payes: [['r1', '2026-11-10', '1096,100']] }), true],
      ['la nature', mois({ ...honoraires, objet: 'achat' }), true],
      ['le taux', mois({ ...honoraires, taux: 100_000n, payes: [['r1', '2026-11-10', '1071,000']] }), true],
      ['le jour', mois({ ...honoraires, payes: [['r1', '2026-11-11', '1154,300']] }), true],
      ...(Object.entries({ nom: 'Cabinet Ben Salah', adresse: '14, rue de l\'Église -- Sfax', courriel: 'autre@bensalah.example', telephone: '+216 74 123 457', matricule: '7234567A/A/M/000' }) as [string, string][])
        .map(([k, v]): [string, Certificat[], boolean] => [k, mois(honoraires, { ...comptable, [k]: v }), true]),
      ['une personne au lieu d\'une société', mois(honoraires, { ...comptable, personne: 'PP' }), true],
    ];
    const deposeXml = xml(mois());
    for (const [quoi, c, change] of variantes) {
      expect(c, quoi).toHaveLength(1);
      expect(xml(c) !== deposeXml, `le fichier, ${quoi}`).toBe(change);
      expect(depuis(c), quoi).toEqual([[], change ? ['SF-r1'] : [], []]);
    }
    // Un fournisseur sans matricule : sa carte d'identité et sa naissance comptent aussi.
    const deposes = certificatsDeposes([garder({ ajouter: moisTej('2026-11', [loyer], NATURES).certificats.map(figerCertificat) })]);
    for (const [k, v] of Object.entries({ cin: '01234568', naissance: '1961-04-08' })) {
      const c = moisTej('2026-11', [{ ...loyer, beneficiaire: { ...bailleur, [k]: v } }], NATURES).certificats;
      expect(changementsTej(deposes, c).modifier.map((x) => x.reference), k).toEqual(['SF-r2']);
    }
  });

  it('un règlement de plus s\'ajoute, un règlement retiré s\'annule, et chaque rectificatif part de tout ce qui est déposé', () => {
    expect(depuis(mois(honoraires, comptable, loyer))).toEqual([['SF-r2'], [], []]);
    expect(depuis([])).toEqual([[], [], ['SF-r1']]);
    expect(changementsTej(certificatsDeposes([premier]), []).annuler.map((c) => [c.nom, c.numero, c.date, c.retenue])).toEqual([['Cabinet Ben Salah et Associes', 'A', '2026-11-10', '35700']]);
    // Un premier rectificatif ajoute le loyer et corrige les honoraires ; un second annule le loyer.
    const corrige = mois({ ...honoraires, lignes: [['1200,000', 19]], payes: [['r1', '2026-11-10', '1385,160']] }, comptable, loyer);
    const r1 = garder({ ajouter: corrige.filter((c) => c.reglement === 'r2').map(figerCertificat), modifier: corrige.filter((c) => c.reglement === 'r1').map(figerCertificat) });
    expect(depuis(corrige, r1)).toEqual([[], [], []]);
    expect(depuis(mois(), r1)).toEqual([[], ['SF-r1'], ['SF-r2']]);
    const r2 = garder({ annuler: ['SF-r2'] });
    expect(depuis(corrige, r1, r2)).toEqual([['SF-r2'], [], []]);
    expect(depuis(corrige.filter((c) => c.reglement === 'r1'), r1, r2)).toEqual([[], [], []]);
  });

  it('un matricule dit s\'il est celui d\'une société ou d\'une personne', () => {
    expect([personneDuMatricule('1234567A/A/M/000'), personneDuMatricule('1234567 A A P 000'), personneDuMatricule('1234567A/A/C/000'), personneDuMatricule('1234567A'), personneDuMatricule('')])
      .toEqual(['PM', 'PP', 'PP', null, null]);
  });
});
