// (1.390.417) La déclaration annuelle de l'employeur. Trois exigences : l'année est la somme de ses douze mois, au millime
// (deux chemins, un chiffre) ; rien de ce qui a été retenu ne se tait ; et les fichiers ont la forme du cahier « Années 2025 »
// (EMPCCA_25V3), positions recopiées ici à la main.

import { describe, expect, it } from 'vitest';
import { cleDuMatricule } from '../../commun/matricule.ts';
import { calculerAchat, type LigneAchat, type NatureAchat } from '../../moteur/achats.ts';
import { TND } from '../../moteur/argent.ts';
import {
  adresseEnCases, cahierDe, etatEmployeur, fichiersEmployeur, identiteDe, limiteEmployeur, manquesDeLEmployeur, naturesDues,
  type DeclarantEmployeur, type EtatEmployeur, type LigneBeneficiaire, type SalarieDeLAnnee,
} from '../../moteur/employeur.ts';
import { moisTej, resteAPayer, type Beneficiaire, type FamilleRetenue, type PieceRetenue } from '../../moteur/tej.ts';
import { convertirAchat, factureDAchatAuHasard, type AchatDonne } from './v10-achats.ts';
import { entier, hasard, v10 } from './v10.ts';

const NATURES = ([
  ['honoraires', 'Honoraires (régime réel)', 30_000n], ['honoraires-forfait', 'Honoraires (forfait)', 100_000n], ['commission', 'Commissions', 100_000n], ['courtage', 'Courtages', 100_000n],
  ['non-commercial', 'Autre activité non commerciale', 100_000n], ['loyer', 'Loyer', 100_000n], ['loyer-hotel', 'Loyer d\'un hôtel', 50_000n], ['artiste', 'Artistes', 50_000n],
  ['travail-occasionnel', 'Travail occasionnel', 150_000n], ['achat', 'Achat', 15_000n], ['achat-is15', 'Achat à 15 %', 10_000n], ['achat-is10', 'Achat à 10 %', 5_000n],
] as const).map(([code, libelle, taux]) => ({ code, libelle, tej: 'RS0_000000', taux }));

const societe: Beneficiaire = {
  cle: 'f1', nom: 'Cabinet Ben Salah & Associés', adresse: '12, rue de l\'Église\n3000 Sfax', courriel: '', telephone: '', resident: true, personne: 'PM', matricule: '1234567R/A/M/000', cin: '', naissance: '',
};
const bailleur: Beneficiaire = { ...societe, cle: 'f2', nom: 'Mongi Trabelsi', matricule: '', cin: '01234567', personne: null };
const courtier: Beneficiaire = { ...societe, cle: 'f3', nom: 'Hédi Gharbi', matricule: `7654321${cleDuMatricule('7654321')}/A/C/000`, personne: 'PP' };

type Donnee = {
  cle: string; nature?: NatureAchat; date?: string; objet?: string | null; taux?: bigint; ht: string; tva?: number; frais?: string; seuil?: string; payes?: [cle: string, date: string, montant: string][];
};
const mil = (s: string) => BigInt(s.replace(/[ ,]/g, ''));
function piece(d: Donnee): PieceRetenue {
  const lignes: LigneAchat[] = [{ quantite: 1000n, prixUnitaire: mil(d.ht) * 1000n, tauxTva: BigInt(d.tva ?? 19) * 10_000n }], nature = d.nature ?? 'facture', tauxRetenue = d.taux ?? 30_000n;
  const totaux = calculerAchat({ nature, devise: TND, cours: undefined, lignes, frais: mil(d.frais ?? '0,000'), tauxRetenue, tvaRecuperable: true, ...(d.seuil ? { seuilRetenue: mil(d.seuil) } : {}) }, TND);
  return {
    cle: d.cle, nature, date: d.date ?? '2025-11-02', numero: d.cle, objet: d.objet === undefined ? 'honoraires' : d.objet, devise: TND, cours: undefined, tauxRetenue, totaux,
    reglements: (d.payes ?? []).map(([cle, date, montant]) => ({ cle, date, montant: mil(montant) })),
  };
}
const famille = (d: Donnee, beneficiaire = societe, rattachees: Donnee[] = []): FamilleRetenue => ({ tete: piece(d), rattachees: rattachees.map(piece), beneficiaire });
const annee = (familles: FamilleRetenue[], salaries: SalarieDeLAnnee[] = [], an = '2025', jusquau = `${Number(an) + 1}-01-15`) => etatEmployeur(an, { salaries, familles, natures: NATURES, jusquau });
const dit = (l: LigneBeneficiaire) => [l.annexe, l.type, l.beneficiaire.cle, ...[...l.colonnes].map(([c, v]) => `${c}:${v}`), Number(l.brut), Number(l.retenue), Number(l.net)];
const recap = (e: EtatEmployeur) => e.recapitulatif.map((l) => [l.ligne, Number(l.assiette), Number(l.retenue)]);

const mois = (du: number, au: number, sauf: number[] = []) => Array.from({ length: au - du + 1 }, (_, i) => du + i).filter((m) => !sauf.includes(m));
const salarie = (x: Partial<SalarieDeLAnnee> = {}, quand = mois(1, 12)): SalarieDeLAnnee => ({
  cle: 's1', nom: 'Amel Jaziri', emploi: 'Vendeuse', adresse: '4 rue du Lac, 1053 Tunis', piece: '07 654 321', sejour: false, situation: 'marie', entree: '2021-03-01', sortie: null,
  bulletins: quand.map((m) => ({ mois: m, enfants: m > 6 ? 2 : 1, imposable: 1_089_840n, irpp: 98_421n, css: 4_117n })), ...x,
});

describe('les fournisseurs', () => {
  it('une ligne par personne et par genre de paiement, la somme de ses règlements ; le timbre n\'y est pas', () => {
    const e = annee([
      famille({ cle: 'a', ht: '1000,000', frais: '1,000', payes: [['r1', '2025-03-10', '577,150'], ['r2', '2025-09-10', '578,150']] }),
      famille({ cle: 'b', ht: '500,000', payes: [['r3', '2025-10-10', '577,150']] }),
      famille({ cle: 'c', ht: '800,000', objet: 'loyer', taux: 100_000n, tva: 0, payes: [['r4', '2025-01-05', '720,000']] }, bailleur),
      famille({ cle: 'd', ht: '800,000', objet: 'loyer', taux: 100_000n, tva: 0, payes: [['r5', '2025-02-05', '720,000']] }),
      famille({ cle: 'e', ht: '2000,000', objet: 'achat', taux: 15_000n, payes: [['r6', '2025-04-05', '2344,300']] }, courtier),
    ]);
    expect(e.beneficiaires.map(dit)).toEqual([
      [2, 1, 'f1', '214:1785000', 1_785_000, 53_550, 1_731_450],
      [2, 4, 'f1', '213:800000', 800_000, 80_000, 720_000],
      [2, 4, 'f2', '213:800000', 800_000, 80_000, 720_000],
      [5, 0, 'f3', '515:2380000', 2_380_000, 35_700, 2_344_300],
    ]);
    // Le même loyer : une société à la ligne 022, une personne physique à la ligne 021.
    expect(recap(e)).toEqual([['021', 800_000, 80_000], ['022', 800_000, 80_000], ['030', 1_785_000, 53_550], ['135', 2_380_000, 35_700]]);
    expect(e.total).toBe(249_250n);
    expect(e.beneficiaires.map((l) => l.activite)).toEqual(['Honoraires (régime réel)', 'Loyer', 'Loyer', 'Achat']);
  });

  it('chaque nature a sa colonne et sa ligne, selon que c\'est une société ou une personne', () => {
    const ou = (objet: string, b: Beneficiaire) => {
      const taux = NATURES.find((n) => n.code === objet)?.taux ?? 0n;
      const e = annee([famille({ cle: 'a', ht: '1000,000', tva: 0, objet, taux, payes: [['r1', '2025-03-10', '9999,000']] }, b)]);
      const l = e.beneficiaires[0];
      return l ? `${l.annexe}/${l.type}/${[...l.colonnes.keys()].join()}/${e.recapitulatif[0]?.ligne}` : e.aClasser[0]?.motif;
    };
    expect(NATURES.map(({ code }) => [code, ou(code, societe), ou(code, courtier)])).toEqual([
      ['honoraires', '2/1/214/030', '2/1/214/030'], ['honoraires-forfait', 'personne', '2/1/213/027'], ['commission', '2/2/213/022', '2/2/213/021'], ['courtage', '2/3/213/022', '2/3/213/021'],
      ['non-commercial', '2/5/213/022', '2/5/213/021'], ['loyer', '2/4/213/022', '2/4/213/021'], ['loyer-hotel', '2/0/218/040', '2/0/218/040'], ['artiste', '2/0/219/400', '2/0/219/400'],
      ['travail-occasionnel', 'personne', '2/0/216/100'], ['achat', '5/0/515/135', '5/0/515/135'], ['achat-is15', '5/0/513/132', 'personne'], ['achat-is10', '5/0/512/133', '5/0/514/134'],
    ]);
  });

  it('un honoraire de décembre pas encore payé se déclare : son montant, rien de retenu, et rien au récapitulatif', () => {
    const f = [famille({ cle: 'a', date: '2025-12-20', ht: '1000,000', frais: '1,000', payes: [['r1', '2026-01-12', '1155,300']] })];
    const e = annee(f);
    expect(e.beneficiaires.map(dit)).toEqual([[2, 0, 'f1', '214:1190000', 1_190_000, 0, 0]]);
    expect(e.beneficiaires.map((l) => l.sansRetenue)).toEqual([true]);
    expect(recap(e)).toEqual([]);
    // L'année d'après, il est payé : retenu, avec sa ligne au récapitulatif, et plus rien d'impayé.
    const suivante = annee(f, [], '2026');
    expect(suivante.beneficiaires.map(dit)).toEqual([[2, 1, 'f1', '214:1190000', 1_190_000, 35_700, 1_154_300]]);
    expect(recap(suivante)).toEqual([['030', 1_190_000, 35_700]]);
    // Jamais payé, il ne se déclare qu'une fois : l'année où il est passé en charge.
    const jamais = [famille({ cle: 'a', date: '2025-12-20', ht: '1000,000' })];
    expect(['2024', '2025', '2026'].map((an) => annee(jamais, [], an).beneficiaires.length)).toEqual([0, 1, 0]);
  });

  it('payé en partie : la part payée d\'un côté, le reste de l\'autre ; un avoir de l\'année le réduit, un acompte aussi', () => {
    const net = '577,150';   // la moitié de 1 190,000 moins 3 %
    const e = annee([famille({ cle: 'a', ht: '1000,000', payes: [['r1', '2025-12-10', net]] })]);
    expect(e.beneficiaires.map(dit)).toEqual([[2, 1, 'f1', '214:595000', 595_000, 17_850, 577_150], [2, 0, 'f1', '214:595000', 595_000, 0, 0]]);
    const avoir = (date: string) => annee([famille({ cle: 'a', ht: '1000,000' }, societe, [{ cle: 'v', nature: 'avoir', date, ht: '200,000' }])]).beneficiaires.map(dit);
    expect(avoir('2025-12-28')).toEqual([[2, 0, 'f1', '214:952000', 952_000, 0, 0]]);
    expect(avoir('2026-01-04')).toEqual([[2, 0, 'f1', '214:1190000', 1_190_000, 0, 0]]);
    const acompte = annee([famille({ cle: 'a', ht: '1000,000' }, societe, [{ cle: 'q', nature: 'acompte', date: '2025-10-02', ht: '300,000', payes: [['r0', '2025-10-02', '346,290']] }])]);
    expect(acompte.beneficiaires.map(dit)).toEqual([[2, 1, 'f1', '214:357000', 357_000, 10_710, 346_290], [2, 0, 'f1', '214:833000', 833_000, 0, 0]]);
  });

  it('payé sans retenue, il se déclare aussi, avec ce qui en a été versé ; un loyer, un achat impayés, non', () => {
    const sans = (payes: Donnee['payes']) => annee([famille({ cle: 'a', ht: '400,000', taux: 0n, frais: '1,000', ...(payes ? { payes } : {}) })]).beneficiaires.map(dit);
    expect(sans([['r1', '2025-12-02', '477,000']])).toEqual([[2, 0, 'f1', '214:476000', 476_000, 0, 476_000]]);
    expect(sans([['r1', '2025-12-02', '100,000']])).toEqual([[2, 0, 'f1', '214:476000', 476_000, 0, 99_000]]);
    expect(sans([['r1', '2026-02-02', '477,000']])).toEqual([[2, 0, 'f1', '214:476000', 476_000, 0, 0]]);
    const autres = ['loyer', 'achat'].map((objet, i) => famille({ cle: objet, objet, ht: '5000,000', taux: i ? 15_000n : 100_000n }));
    expect(annee(autres).beneficiaires).toEqual([]);
    expect(naturesDues('2025').sort()).toEqual(['commission', 'courtage', 'honoraires', 'honoraires-forfait', 'travail-occasionnel']);
  });

  it('ce qui n\'a pas de place se dit, avec son montant ; un fournisseur étranger aussi, à part', () => {
    const e = annee([
      famille({ cle: 'a', objet: null, ht: '1000,000', payes: [['r1', '2025-03-10', '1154,300']] }),
      famille({ cle: 'b', objet: 'honoraires-forfait', ht: '1000,000', taux: 100_000n, payes: [['r2', '2025-03-10', '1071,000']] }),
      famille({ cle: 'c', ht: '1000,000', tva: 0, taux: 150_000n, payes: [['r3', '2025-03-10', '850,000']] }, { ...societe, cle: 'f9', resident: false }),
    ]);
    expect(e.aClasser).toEqual([
      { piece: 'a', beneficiaire: 'f1', objet: null, motif: 'nature', brut: 1_190_000n, retenue: 35_700n },
      { piece: 'b', beneficiaire: 'f1', objet: 'honoraires-forfait', motif: 'personne', brut: 1_190_000n, retenue: 119_000n },
    ]);
    expect(e.hors).toEqual([{ piece: 'c', date: '2025-03-10', motif: 'etranger', retenue: 150_000n }]);
    expect(e.retenueFournisseurs).toBe(304_700n);
  });

  it('ce qui manque à une fiche se nomme ; ni e-mail ni téléphone ne sont demandés ici', () => {
    const manque = (b: Partial<Beneficiaire>) => annee([famille({ cle: 'a', ht: '1000,000', payes: [['r1', '2025-03-10', '1154,300']] }, { ...societe, ...b })]).beneficiaires.map((l) => l.manques)[0];
    expect(manque({})).toEqual([]);
    expect(manque({ matricule: '1234567R', personne: null })).toEqual(['matricule']);
    expect(manque({ matricule: '1234567B/A/M/000' })).toEqual(['cle']);
    expect(manque({ matricule: '', cin: '', personne: null })).toEqual(['identite']);
    expect(manque({ matricule: '', cin: '0123', personne: null })).toEqual(['cin']);
    expect(manque({ matricule: '', cin: '01234567', personne: null, adresse: '' })).toEqual(['adresse']);
    expect(manque({ adresse: '' })).toEqual([]);
    expect(manque({ nom: 'شركة' })).toEqual(['nom']);
    expect(identiteDe(societe)).toEqual({ type: 1, numero: '1234567RAM000' });
    expect(cleDuMatricule('1234567')).toBe('R');   // 7 + 12 + 15 + 16 + 15 + 12 + 7 = 84 ; 84 modulo 23 = 15
  });
});

describe('les salariés', () => {
  const une = (x: Partial<SalarieDeLAnnee> = {}, quand?: number[], jusquau?: string) => {
    const l = annee([], [salarie(x, quand)], '2025', jusquau).salaries[0];
    if (!l) throw new Error('une ligne attendue');
    return l;
  };
  it('l\'année de ses bulletins, et sa ligne au récapitulatif', () => {
    const l = une();
    expect([l.brut, l.irpp, l.css, l.net].map(Number)).toEqual([13_078_080, 1_181_052, 49_404, 11_847_624]);
    expect([l.du, l.au, l.jours, l.enfants, l.sansBulletin]).toEqual(['2025-01-01', '2025-12-31', 365, 2, []]);
    const e = annee([], [salarie(), salarie({ cle: 's2', nom: 'Ali Zouari' }, mois(1, 2))]);
    expect(e.salaries.map((s) => s.nom)).toEqual(['Ali Zouari', 'Amel Jaziri']);
    expect(recap(e)).toEqual([['010', 15_257_760, 1_377_894], ['300', 0, 57_638]]);
    expect(e.total).toBe(1_435_532n);
  });
  it('sa période : son entrée, sa sortie ; ses mois sans bulletin se disent, jamais un mois à venir', () => {
    const periode = (l: ReturnType<typeof une>) => [l.du, l.au, l.jours, l.sansBulletin];
    expect(periode(une({ entree: '2025-03-15', sortie: '2025-06-30' }, mois(3, 6, [5])))).toEqual(['2025-03-15', '2025-06-30', 108, [5]]);
    expect(periode(une({ entree: null }, mois(4, 12)))).toEqual(['2025-04-01', '2025-12-31', 275, []]);
    expect(periode(une({}, mois(1, 9), '2025-10-20'))).toEqual(['2025-01-01', '2025-12-31', 365, []]);
    // Sorti l'année d'avant, payé d'un solde en janvier : son mois de bulletin.
    expect(periode(une({ sortie: '2024-12-31' }, [1]))).toEqual(['2025-01-01', '2025-01-31', 31, []]);
  });
  it('ce qui manque retient le fichier ; un emploi ou une adresse vides se signalent seulement', () => {
    const quoi = (x: Partial<SalarieDeLAnnee>) => { const l = une(x); return [l.manques, l.vides]; };
    expect(quoi({})).toEqual([[], []]);
    expect(quoi({ piece: '765432', situation: null, emploi: '', adresse: '' })).toEqual([['piece', 'situation'], ['emploi', 'adresse']]);
    expect(quoi({ piece: '765432', sejour: true, emploi: '' })).toEqual([['emploi'], []]);
    expect(une({ bulletins: [{ mois: 12, enfants: 0, imposable: 100n, irpp: -5n, css: 0n }] }).manques).toEqual(['montant']);
  });
});

describe('deux chemins, un chiffre : l\'année et ses douze mois', () => {
  it('2 000 factures tirées au hasard : lignes + à classer + hors = ce que les mois ont retenu', () => {
    const s = { ...v10.DEFAULT_COMPANY }, h = hasard(20261225), an = (i: number) => Array.from({ length: 12 }, (_, m) => `2026-${String(m + 1).padStart(2, '0')}`)[i] ?? '';
    const vus = { lignes: 0, impayes: 0, aClasser: 0, hors: 0 };
    let tires = 0;
    const versPiece = (p: AchatDonne): PieceRetenue | null => {
      const a = convertirAchat(p, s);
      if (typeof a === 'string') return null;
      const reglements = (p.payments ?? []).map((y, i) => ({ cle: `${p.id}-${y.id || i}`, date: y.date ?? '', montant: entier(Number(y.amount), 3) ?? 0n }));
      const { nature, devise, cours, tauxRetenue = 0n } = a;
      return { cle: p.id, nature, date: p.date ?? '', numero: null, objet: h.parmi([...NATURES.map((n) => n.code), null]), devise, cours, tauxRetenue, totaux: calculerAchat(a, TND), reglements };
    };
    for (let i = 0; i < 2000; i++) {
      const achats = factureDAchatAuHasard(h, i).map((p) => ({ ...p, currency: 'DT', exchangeRate: '' })), [tete, ...rattachees] = achats.map(versPiece);
      if (!tete || rattachees.some((p) => !p)) continue;
      tires++;
      const f: FamilleRetenue = { tete, rattachees: rattachees.filter((p) => p !== null), beneficiaire: h.parmi([societe, bailleur, courtier, { ...societe, cle: 'x', resident: false }]) };
      const e = annee([f], [], '2026'), douze = Array.from({ length: 12 }, (_, m) => moisTej(an(m), [f], NATURES).retenueDuMois).reduce((a, b) => a + b, 0n);
      if (e.retenueFournisseurs !== douze) throw new Error(`${i} : l'année ${e.retenueFournisseurs}, ses mois ${douze}`);
      const somme = <T>(l: T[], g: (x: T) => bigint) => l.reduce((a, x) => a + g(x), 0n);
      const dite = somme(e.beneficiaires, (l) => l.retenue) + somme(e.aClasser, (l) => l.retenue) + somme(e.hors, (l) => l.retenue);
      if (dite !== douze) throw new Error(`${i} : dit ${dite}, retenu ${douze}`);
      if (e.total !== somme(e.beneficiaires, (l) => l.retenue)) throw new Error(`${i} : le récapitulatif n'est pas la somme de ses lignes`);
      for (const l of e.beneficiaires) if (somme([...l.colonnes.values()], (v) => v) !== l.brut || l.brut < l.retenue + l.net) throw new Error(`${i} : une ligne ne tombe pas juste`);
      // Ce qu'elle porte encore ne dépasse jamais ce qu'elle vaut, et ne descend pas sous zéro.
      const reste = resteAPayer(f, '2026-12-31');
      if (reste < 0n) throw new Error(`${i} : un reste négatif`);
      vus.lignes += e.beneficiaires.filter((l) => !l.sansRetenue).length;
      vus.impayes += e.beneficiaires.filter((l) => l.sansRetenue).length;
      vus.aClasser += e.aClasser.length;
      vus.hors += e.hors.length;
    }
    expect(tires).toBeGreaterThan(1500);
    for (const n of Object.values(vus)) expect(n).toBeGreaterThan(80);
  });
});

describe('les fichiers', () => {
  const NOUS: DeclarantEmployeur = { matricule: `0123456${cleDuMatricule('0123456')}/B/M/000`, nom: 'Librairie de l\'Étoile', activite: 'commerce', adresse: '27 bis, avenue Habib-Bourguiba\n1000 Tunis', ville: '' };
  const cle = cleDuMatricule('0123456');
  const complete = () => annee([
    famille({ cle: 'a', ht: '1000,000', payes: [['r1', '2025-03-10', '1154,300']] }),
    famille({ cle: 'b', date: '2025-12-20', ht: '100,000' }),
    famille({ cle: 'c', ht: '800,000', objet: 'loyer', taux: 100_000n, tva: 0, payes: [['r4', '2025-01-05', '720,000']] }, bailleur),
  ], [salarie(), salarie({ cle: 's2', nom: 'Omar Diallo', piece: '45678', sejour: true, situation: 'celibataire', entree: '2025-11-03' }, [11, 12])]);
  const lire = (contenu: string) => { expect(contenu.endsWith('\r\n')).toBe(true); return contenu.slice(0, -2).split('\r\n'); };
  const z = (l: string, du: number, au: number) => l.slice(du - 1, au);

  it('le récapitulatif : 51 lignes de 38 caractères, chaque montant à sa place', () => {
    const [f, ...annexes] = fichiersEmployeur(complete(), NOUS);
    expect([f?.nom, ...annexes.map((a) => a.nom)]).toEqual(['DECEMP_25', 'ANXEMP_1_25_1', 'ANXEMP_2_25_1']);
    const l = lire(f?.contenu ?? '');
    expect(l.length).toBe(51);
    for (const x of l) expect(x).toMatch(/^[ -~]{38}$/);
    // Annexes I et II déposées (0), les autres non (1).
    expect(l[0]).toBe(`0000123456${cle}M00020250011111${' '.repeat(12)}`);
    expect(l[1]).toBe('01000000001525776000000000000001377894');
    expect(l.find((x) => x.startsWith('300'))).toBe(`300${' '.repeat(20)}000000000057638`);
    expect(l.find((x) => x.startsWith('021'))).toBe('02100000000080000001000000000000080000');
    expect(l.find((x) => x.startsWith('030'))).toBe('03000000000119000000300000000000035700');
    expect(l.find((x) => x.startsWith('110'))).toBe('11000000000000000001000000000000000000');
    expect(l[50]).toBe(`999${' '.repeat(20)}000000001551232`);
    // Le total est la somme des lignes, relue dans le fichier lui-même.
    expect(l.slice(1, 50).reduce((s, x) => s + Number(z(x, 24, 38)), 0)).toBe(1_551_232);
  });

  it('l\'annexe des salariés, aux positions du cahier', () => {
    const l = lire(fichiersEmployeur(complete(), NOUS)[1]?.contenu ?? '');
    expect(l.map((x) => x.length)).toEqual([399, 399, 399, 399]);
    const [tete = '', amel = '', omar = '', total = ''] = l;
    expect([z(tete, 1, 2), z(tete, 3, 14), z(tete, 15, 18), z(tete, 19, 21), z(tete, 22, 22), z(tete, 23, 28)]).toEqual(['E1', `0123456${cle}M000`, '2025', 'An1', '0', '000002']);
    expect([z(tete, 29, 68).trimEnd(), z(tete, 69, 108).trimEnd(), z(tete, 109, 148).trimEnd(), z(tete, 149, 220).trimEnd(), z(tete, 221, 224), z(tete, 225, 228), z(tete, 229, 399).trim()])
      .toEqual(['Librairie de l Etoile', 'commerce', 'Tunis', 'bis, avenue Habib-Bourguiba', '0027', '1000', '']);
    expect([z(amel, 1, 2), z(amel, 19, 24), z(amel, 25, 25), z(amel, 26, 38), z(amel, 39, 78).trimEnd(), z(amel, 79, 118).trimEnd(), z(amel, 119, 238).trimEnd()])
      .toEqual(['L1', '000001', '2', '07654321     ', 'Amel Jaziri', 'Vendeuse', '4 rue du Lac, 1053 Tunis']);
    expect([z(amel, 239, 239), z(amel, 240, 241), z(amel, 242, 249), z(amel, 250, 257), z(amel, 258, 260)]).toEqual(['2', '02', '01012025', '31122025', '365']);
    const huit = (x: string) => Array.from({ length: 8 }, (_, i) => Number(z(x, 261 + 15 * i, 275 + 15 * i)));
    expect(huit(amel)).toEqual([13_078_080, 0, 13_078_080, 0, 1_181_052, 0, 49_404, 11_847_624]);
    expect([z(omar, 25, 38), z(omar, 239, 239), z(omar, 242, 249), z(omar, 258, 260)]).toEqual(['300045678     ', '1', '03112025', '059']);
    expect([z(total, 1, 18), z(total, 19, 260).trim(), z(total, 381, 399).trim()]).toEqual([`T10123456${cle}M0002025`, '', '']);
    expect(huit(total)).toEqual(huit(amel).map((v, i) => v + (huit(omar)[i] ?? 0)));
  });

  it('l\'annexe des honoraires et des loyers : le matricule avec son code TVA, le type 0 pour l\'impayé', () => {
    const l = lire(fichiersEmployeur(complete(), NOUS)[2]?.contenu ?? '');
    expect(l.map((x) => x.length)).toEqual([399, 399, 399, 399, 399]);
    const dix = (x: string) => Array.from({ length: 10 }, (_, i) => Number(z(x, 240 + 15 * i, 254 + 15 * i)));
    expect(l.slice(1, 4).map((x) => [z(x, 1, 2), z(x, 19, 24), z(x, 25, 38), z(x, 39, 78).trimEnd(), z(x, 79, 118).trimEnd(), z(x, 239, 239), dix(x), z(x, 390, 399)])).toEqual([
      ['L2', '000001', '11234567RAM000', 'Cabinet Ben Salah et Associes', 'Honoraires (regime reel)', '1', [0, 1_190_000, 0, 0, 0, 0, 0, 0, 35_700, 1_154_300], ' '.repeat(10)],
      ['L2', '000002', '11234567RAM000', 'Cabinet Ben Salah et Associes', 'Honoraires (regime reel)', '0', [0, 119_000, 0, 0, 0, 0, 0, 0, 0, 0], ' '.repeat(10)],
      ['L2', '000003', '201234567     ', 'Mongi Trabelsi', 'Loyer', '4', [800_000, 0, 0, 0, 0, 0, 0, 0, 80_000, 720_000], ' '.repeat(10)],
    ]);
    expect([z(l[4] ?? '', 1, 2), z(l[4] ?? '', 19, 239).trim(), dix(l[4] ?? '')]).toEqual(['T2', '', [800_000, 1_309_000, 0, 0, 0, 0, 0, 0, 115_700, 1_874_300]]);
  });

  it('l\'annexe des achats', () => {
    const [, f, ...reste] = fichiersEmployeur(annee([famille({ cle: 'e', ht: '2000,000', objet: 'achat', taux: 15_000n, payes: [['r6', '2025-04-05', '2344,300']] }, courtier)]), NOUS);
    expect([f?.nom, reste.length]).toEqual(['ANXEMP_5_25_1', 0]);
    const l = lire(f?.contenu ?? ''), huit = (x: string) => Array.from({ length: 8 }, (_, i) => Number(z(x, 239 + 15 * i, 253 + 15 * i)));
    expect(l.map((x) => [x.length, z(x, 1, 2)])).toEqual([[399, 'E5'], [399, 'L5'], [399, 'T5']]);
    for (const x of l.slice(1)) expect([huit(x), z(x, 359, 399).trim()]).toEqual([[0, 0, 0, 2_380_000, 0, 0, 35_700, 2_344_300], '']);
  });

  it('des retenues à déclarer à la main : les annexes partent, le récapitulatif non, il annoncerait un total faux', () => {
    const e = complete();
    expect(fichiersEmployeur({ ...e, hors: [{ piece: 'x', date: '2025-03-10', motif: 'etranger', retenue: 1n }] }, NOUS).map((f) => f.nom)).toEqual(['ANXEMP_1_25_1', 'ANXEMP_2_25_1']);
  });

  it('incomplète, elle ne s\'écrit pas ; une année sans cahier non plus, mais ses chiffres se lisent', () => {
    const e = complete(), salaries = [salarie({ situation: null })];
    expect(() => fichiersEmployeur(annee([], salaries), NOUS)).toThrow('incomplète');
    expect(() => fichiersEmployeur({ ...e, aClasser: [{ piece: 'x', beneficiaire: 'f1', objet: null, motif: 'nature', brut: 1n, retenue: 1n }] }, NOUS)).toThrow('incomplète');
    expect(() => fichiersEmployeur(e, { ...NOUS, matricule: '0123456' })).toThrow('incomplète');
    expect(manquesDeLEmployeur({ ...NOUS, matricule: '0123456A/B/M/000', nom: '' })).toEqual(['cle', 'nom']);
    expect([cahierDe('2025')?.annee, cahierDe('2026'), cahierDe('2024')]).toEqual(['2025', null, null]);
    const suivante = annee([famille({ cle: 'a', ht: '1000,000', payes: [['r1', '2026-03-10', '1154,300']] })], [salarie()], '2026');
    expect(suivante.recapitulatif.map((l) => l.ligne)).toEqual(['010', '300', '030']);
    expect(() => fichiersEmployeur(suivante, NOUS)).toThrow('2026');
    expect(limiteEmployeur('2025')).toBe('2026-04-30');
  });

  it('une adresse écrite librement se range en quatre cases', () => {
    const cases = (a: string, ville?: string) => Object.values(adresseEnCases(a, ville)).join('|');
    expect(cases('12, rue de Marseille\n1000 Tunis')).toBe('rue de Marseille|12|1000|Tunis');
    expect(cases('12 rue de Marseille, 1000 Tunis')).toBe('rue de Marseille|12|1000|Tunis');
    expect(cases('Immeuble Azur, bloc B\nZone industrielle\n8020 Soliman')).toBe('Immeuble Azur, bloc B Zone industrielle||8020|Soliman');
    expect(cases('Route de Gabès km 4', 'Sfax')).toBe('Route de Gabès km 4|||Sfax');
    expect(cases('1053 Les Berges du Lac')).toBe('||1053|Les Berges du Lac');
    expect(cases('Villa 1204\nCité Ennasr', 'Ariana')).toBe('Villa 1204 Cité Ennasr|||Ariana');          // le numéro d'une villa n'est pas un code postal
    expect(cases('Avenue du 20 Mars 1956', 'Bizerte')).toBe('Avenue du 20 Mars 1956|||Bizerte');            // ni l'année d'un nom de rue
    expect(cases('Rue du 9 Avril 1938, 1007 Tunis')).toBe('Rue du 9 Avril 1938||1007|Tunis');
    expect(cases('')).toBe('|||');
  });
});
