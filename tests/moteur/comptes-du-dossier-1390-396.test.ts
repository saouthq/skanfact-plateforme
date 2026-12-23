// 1.390.396 (N33 et N43, essai du Cabinet) — Un seul compte par rôle dans un dossier.
//
// La clinique de l'essai tient un plan repris : 425000, 432100, 437100, 453100, 541000. La paie de SkanFact créditait 425, 4321,
// 4335, 4531 et sortait l'avance du 54 ; la banque et le comptable soldaient les autres. Chaque rôle vivait dans deux comptes,
// face à face : 253 876,317 DT au bilan au lieu de 218 923,366, et « Le personnel doit 24 994,113 DT » pour 150,000. Chez le
// transporteur, la même chose entre 4366 et 436600.
//
// La règle : tout ce que SkanFact écrit va au compte du dossier quand il n'y en a qu'un sous la racine ; entre plusieurs, on
// demande une fois ; aucun, la racine. Les écritures d'avant ne se réécrivent pas : une écriture ramène leur solde. Le tirage
// joue la même année deux fois, sur le plan repris et sur celui de SkanFact : mêmes soldes, rôle par rôle, au millime.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';
import { PLAN_PAR_DEFAUT, ROLES_DU_CABINET, planAvecLeCabinet } from '../../moteur/comptes.ts';

type Ligne = { compte: string; debit: number; credit: number; tiers?: string };
type Ecriture = { id: string; date: string; journal: string; statut: string; piece?: string; lignes: Ligne[] };
type Compte = { compte: string; libelle?: string; role?: string };
type Livre = { ecritures: Ecriture[]; plan: Compte[]; exercice: { annee: number } };
type Role = { role: string; compte: string; source: string; candidats: string[]; aDemander: boolean; defaut: string; pris?: string };
type Paire = Role & { de: string; vers: string; solde: number; soldeVers: number; pose: boolean; deTrop: number; dernier: string };
type Decl = { cases: Record<string, { montant: number | null; ensemble?: { montant: number } }>; complement: Ligne[]; rienAEcrire: boolean; ecritureExistante: string; controles: { id: string; ok: boolean; detail: string }[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  poserPlanCabinet: (livre: Livre, plan: Record<string, string>, roles?: Record<string, string>) => Livre;
  ROLES_DU_DOSSIER: [string, string, string, string][];
  rolesDepuisPlan: (comptes: Compte[]) => Record<string, string>;
  compteDuDossier: (livre: Livre, role: string) => Role;
  refusComptesDeclaration: (livre: Livre, roles: Record<string, string>) => { role: string; motif: string } | null;
  comptesFaceAFace: (livre: Livre) => Paire[];
  ecritureDeReclassement: (livre: Livre, paires: Paire[], date: string) => { date: string; piece: string; lignes: Ligne[] } | null;
  dettesDuLivre: (livre: Livre) => { sorte: string; periode: string; lignes: { compte: string; montant: number }[] }[];
  controlesCloture: (livre: Livre, opts?: { aujourdhui: string }) => { id: string; ok: boolean; detail: string }[];
  etatsDepuisLignes: (lignes: unknown[], ouverture: Record<string, number>) => { totalActif: number; totalPassif: number; resultat: number };
  lignesDuLivre: (livre: Livre, opts: { du: string; au: string }) => unknown[];
  declarationMensuelle: (livre: Livre, periode: string) => Decl;
  ecritureDeclaration: (livre: Livre, decl: Decl) => { date: string; piece: string; lignes: Ligne[] };
  employeurAnnuel: (livre: Livre) => { cases: { id: string; montant: number | null }[] };
  poserDeclaration: (livre: Livre, decl: Decl, qui: string, quand: number) => { ok: boolean };
  pointerDeclaration: (livre: Livre, periode: string, quoi: string, valeur: { le: string } | null, qui: string, quand: number) => { ok: boolean };
};
const mille = (v: number | null | undefined) => Math.round((v ?? 0) * 1000);
let rang = 0;
const e = (date: string, journal: string, lignes: [string, number, number][], piece = ''): Ecriture =>
  ({ id: `e${rang += 1}`, date, journal, piece, statut: 'validee', lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit: debit / 1000, credit: credit / 1000 })) });

// Le plan repris de la clinique. Le 437100 n'est pas sous le 4335 de SkanFact : seul son nom le dit.
const REPRIS: Record<string, string> = { 101000: 'Capital', 401000: 'Fournisseurs', 411000: 'Clients', 425000: 'Personnel, rémunérations dues', 432100: 'État, retenues sur salaires', 435200: 'Retenues opérées',
  436400: 'Crédit de TVA', 436500: 'TVA à payer', 436600: 'TVA déductible', 436700: 'TVA collectée', 437100: 'TFP et FOPROLOS à payer', 453100: 'CNSS', 532000: 'Banque', 541000: 'Caisse', 607000: 'Achats',
  640000: 'Salaires', 645000: 'Charges patronales', 661000: 'Taxes sur salaires', 706000: 'Prestations' };
const livre = (plan: Record<string, string>, ecritures: Ecriture[] = [], roles: Record<string, string> = {}): Livre => {
  const l = KC.livreVide('d', 2029);
  l.plan = [];
  l.ecritures = ecritures;
  for (const x of ecritures) for (const y of x.lignes) if (!l.plan.some((c) => c.compte === y.compte)) l.plan.push({ compte: y.compte, libelle: '' });
  return KC.poserPlanCabinet(l, plan, roles);
};
const depuis = (plan: Record<string, string>) => KC.rolesDepuisPlan(Object.entries(plan).map(([compte, libelle]) => ({ compte, libelle })));
const de = (plan: Record<string, string>, role: string, roles?: Record<string, string>) => { const r = KC.compteDuDossier(livre(plan, [], roles), role); return [r.compte, r.source, r.aDemander]; };

describe('1.390.396 — le compte de chaque rôle, dans ce dossier', () => {
  it('un seul sous la racine : lui ; plusieurs : on demande ; aucun : la racine', () => {
    expect(de(REPRIS, 'irpp')).toEqual(['432100', 'plan', false]);
    expect(de(REPRIS, 'caisse')).toEqual(['541000', 'plan', false]);
    // Entre le compte général du plan et ses divisions, le général : c'est la racine, écrite à la longueur du plan.
    expect(de({ ...REPRIS, 436610: 'TVA sur achats', 436620: 'TVA sur immobilisations' }, 'tvaDeductible')).toEqual(['436600', 'plan', false]);
    // Deux personnels sans compte général : on demande, puis on retient la réponse.
    const deux = { ...Object.fromEntries(Object.entries(REPRIS).filter(([c]) => c !== '425000')), 425100: 'Personnel, net à payer', 425200: 'Personnel, avances' };
    expect(de(deux, 'personnel')).toEqual(['425100', 'plusieurs', true]);
    expect(de(deux, 'personnel', { personnel: '425200' })).toEqual(['425200', 'choisi', false]);
    // Aucun compte sous la racine, et rien qui porte ce nom : la racine, au format du plan, sans question.
    expect(de(REPRIS, 'attente')).toEqual(['471000', 'absent', false]);
    // Déjà au livre telle quelle, elle le reste : 471 puis 471000 en feraient deux.
    expect(KC.compteDuDossier(livre(REPRIS, [e('2029-01-03', 'BQ', [['471', 5000, 0], ['532000', 0, 5000]])]), 'attente').compte).toBe('471');
    // Le plan nomme un compte de ce rôle ailleurs : lui seul se propose, et rien ne s'écrit à côté sans réponse.
    const tfp = KC.compteDuDossier(livre(REPRIS), 'tfpFoprolos');
    expect([tfp.source, tfp.aDemander, tfp.candidats]).toEqual(['absent', true, ['437100']]);
    // Le 432100 choisi pour les retenues des fournisseurs : l'IRPP des salaires ne s'y écrit pas sans réponse.
    const irpp = KC.compteDuDossier(livre(REPRIS, [], { rsOperee: '432100' }), 'irpp');
    expect([irpp.compte, irpp.aDemander, irpp.pris]).toEqual(['432100', true, 'rsOperee']);
    // Une ouverture porte tous les comptes à la fois : elle ne « mêle » pas la paie et les fournisseurs ; un loyer, si.
    const an = e('2029-01-01', 'AN', [['532000', 900, 0], ['401000', 0, 500], ['432100', 0, 400]]), loyer = e('2029-02-03', 'OD', [['401000', 100, 0], ['432100', 0, 100]]);
    expect([KC.refusComptesDeclaration(livre(REPRIS, [an]), { irpp: '432100' }), KC.refusComptesDeclaration(livre(REPRIS, [an, loyer]), { irpp: '432100' })?.role]).toEqual([null, 'irpp']);
    // Le plan de SkanFact ne change rien : ses propres comptes.
    expect(['personnel', 'irpp', 'tfpFoprolos', 'cnss', 'caisse'].map((r) => KC.compteDuDossier(livre({ 101: 'Capital', 411: 'Clients', 4366: 'TVA', 532: 'Banque' }), r).compte)).toEqual(['425', '4321', '4335', '4531', '54']);
  });

  it('le serveur et l\'écran suivent la même liste, et les mêmes comptes de départ', () => {
    // Le crédit de TVA à reporter n'est écrit que par le Cabinet ; la paie et la caisse s'écrivent au serveur.
    const duDossier = KC.ROLES_DU_DOSSIER.filter(([r]) => r !== 'creditTva');
    expect([...ROLES_DU_CABINET].sort()).toEqual(duDossier.map(([r]) => r).sort());
    for (const [role, compte] of duDossier) expect([role, PLAN_PAR_DEFAUT[role as keyof typeof PLAN_PAR_DEFAUT]]).toEqual([role, compte]);
    const plan = planAvecLeCabinet(PLAN_PAR_DEFAUT, { ...depuis(REPRIS), tfpFoprolos: '437100' });
    expect([plan.personnel, plan.irpp, plan.tfpFoprolos, plan.cnss, plan.caisse, plan.salairesBruts]).toEqual(['425000', '432100', '437100', '453100', '541000', '640000']);
  });

  it('un compte qu\'on reprend de son plan est celui que le dossier donnerait', () => {
    const r = depuis(REPRIS), l = livre(REPRIS);
    for (const [role, compte] of Object.entries(r)) expect([role, KC.compteDuDossier(l, role).compte]).toEqual([role, compte]);
    expect(r.tfpFoprolos).toBeUndefined();
  });

  it('(1.390.397) la Banque paie ce que le livre doit au compte du dossier, même écrit au 425 ; réunir ne fait pas une dette', () => {
    // La paie d'août écrite aux comptes de SkanFact ; celle de septembre au compte du dossier.
    const paie = (m: string, personnel: string, cnss: string) => e(`2029-${m}-28`, 'PAIE', [['640000', 1_234_567, 0], [personnel, 0, 1_000_123], [cnss, 0, 234_444]], `PAIE-2029-${m}`);
    const l = livre(REPRIS, [paie('08', '425', '4531'), paie('09', '425000', '453100')]);
    const dues = () => KC.dettesDuLivre(l).map((d) => `${d.sorte} ${d.periode} ${d.lignes.map((x) => `${x.compte} ${mille(x.montant)}`).join(' + ')}`);
    const attendu = ['cnss 2029-08 453100 234444', 'salaires 2029-08 425000 1000123', 'cnss 2029-09 453100 234444', 'salaires 2029-09 425000 1000123', 'cnss 2029-T3 453100 468888'];
    expect(dues()).toEqual(attendu);
    const od = KC.ecritureDeReclassement(l, KC.comptesFaceAFace(l), '2029-09-30');
    l.ecritures.push({ id: 'od', date: '2029-09-30', journal: 'OD', piece: od?.piece ?? '', statut: 'validee', lignes: od?.lignes ?? [] });
    expect(dues().filter((x) => !/ $/.test(x))).toEqual(attendu);
    // La banque paie août : une seule fois, et le 425 qu'on vient de solder le reste.
    l.ecritures.push(e('2029-10-01', 'BQ', [['425000', 1_000_123, 0], ['532000', 0, 1_000_123]]));
    expect(dues().filter((x) => x.startsWith('salaires') && !/ $/.test(x))).toEqual(['salaires 2029-09 425000 1000123']);
  });
});

// Une année de paie, d'avance, de TVA et de banque. `sien(role)` : le compte où SkanFact écrit ; `livre(role)` : celui où la
// banque et le comptable écrivent. L'ancienne version : sien ≠ livre.
type Mois = { ht: number; tva: number; achat: number; brut: number; cnss: number; patronale: number; irpp: number; tfp: number; avance: number };
type Comptes = (role: string) => string;
const jour = (m: number, j: number) => `2029-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
const annee = (M: Mois[], ouverture: Record<string, number>, sien: Comptes, livreDe: Comptes, autres: { banque: string; capital: string; client: string; fournisseur: string; vente: string; achat: string }): Ecriture[] => {
  const E: Ecriture[] = [], S = sien, L = livreDe, A = autres;
  const dettes = Object.entries(ouverture).map(([role, v]): [string, number, number] => [L(role), v < 0 ? -v : 0, v > 0 ? v : 0]), pris = dettes.reduce((t, x) => t + x[2] - x[1], 0);
  E.push(e(jour(1, 1), 'AN', [[A.banque, 400_000_000, 0], ...dettes, [A.capital, 0, 400_000_000 - pris]]));
  M.forEach((x, i) => {
    const m = i + 1, net = x.brut - x.cnss - x.irpp;
    E.push(e(jour(m, 5), 'VT', [[A.client, x.ht + x.tva, 0], [A.vente, 0, x.ht], [L('tvaCollectee'), 0, x.tva]]), e(jour(m, 8), 'AC', [[A.achat, x.ht, 0], [L('tvaDeductible'), x.achat, 0], [A.fournisseur, 0, x.ht + x.achat]]));
    if (x.avance) E.push(e(jour(m, 12), 'OD', [[S('personnel'), x.avance, 0], [S('caisse'), 0, x.avance]], 'AVANCE'));
    E.push(e(jour(m, 28), 'OD', [[S('salairesBruts'), x.brut, 0], [S('chargesPatronales'), x.patronale, 0], [S('taxesSalaires'), x.tfp, 0], [S('personnel'), 0, net], [S('cnss'), 0, x.cnss + x.patronale], [S('irpp'), 0, x.irpp], [S('tfpFoprolos'), 0, x.tfp]], 'PAIE'));
    E.push(e(jour(m, 28), 'BQ', [[L('personnel'), net - x.avance, 0], [A.banque, 0, net - x.avance]]));
    const p = M[i - 1]; // les retenues et la CNSS du mois d'avant se paient ce mois-ci
    if (p) E.push(e(jour(m, 20), 'BQ', [[L('irpp'), p.irpp, 0], [L('tfpFoprolos'), p.tfp, 0], [A.banque, 0, p.irpp + p.tfp]]), e(jour(m, 15), 'BQ', [[L('cnss'), p.cnss + p.patronale, 0], [A.banque, 0, p.cnss + p.patronale]]));
  });
  return E;
};
const DEFAUTS: Record<string, string> = Object.fromEntries(KC.ROLES_DU_DOSSIER.map(([r, c]) => [r, c]));
const LES_SIENS: Record<string, string> = { ...depuis(REPRIS), tfpFoprolos: '437100' };
const chezNous: Comptes = (r) => DEFAUTS[r] ?? '', chezElle: Comptes = (r) => LES_SIENS[r] ?? chezNous(r);
const D6 = { banque: '532000', capital: '101000', client: '411000', fournisseur: '401000', vente: '706000', achat: '607000' }, D3 = { banque: '532', capital: '101', client: '411', fournisseur: '401', vente: '706', achat: '607' };
const ROLES_JOUES = ['personnel', 'cnss', 'irpp', 'tfpFoprolos', 'salairesBruts', 'chargesPatronales', 'taxesSalaires', 'caisse', 'tvaDeductible', 'tvaCollectee', 'tvaAPayer', 'creditTva'];
const solde = (l: Livre, compte: string) => l.ecritures.filter((x) => x.statut !== 'brouillard').flatMap((x) => x.lignes).filter((x) => x.compte === compte).reduce((t, x) => t + mille(x.debit) - mille(x.credit), 0);
const bilan = (l: Livre): [number, number] => { const b = KC.etatsDepuisLignes(KC.lignesDuLivre(l, { du: jour(1, 1), au: jour(12, 31) }), {}); expect(mille(b.totalActif)).toBe(mille(b.totalPassif)); return [mille(b.totalActif), mille(b.resultat)]; };
const controle = (l: Livre, id: string) => KC.controlesCloture(l, { aujourdhui: '2030-01-10' }).find((c) => c.id === id);
// Les écritures de TVA du mois, telles que l'ancienne version les écrivait (aux comptes de SkanFact) ou telles que celle-ci les écrit.
const imputer = (l: Livre, mois: number[], ancien: boolean) => {
  const nu = (compte: string) => { const r = Object.entries(LES_SIENS).find(([role, c]) => c === compte && /^(tva|creditTva)/.test(role))?.[0] ?? (compte === '436400' ? 'creditTva' : compte === '436500' ? 'tvaAPayer' : ''); return ancien && r ? chezNous(r) : compte; };
  for (const m of mois) {
    const d = KC.declarationMensuelle(l, jour(m, 1).slice(0, 7));
    if (d.rienAEcrire) continue;
    const x = KC.ecritureDeclaration(l, d);
    const lignes = x.lignes.map((y) => ({ ...y, compte: nu(y.compte) }));
    l.ecritures.push({ id: `d${rang += 1}`, date: x.date, journal: 'OD', piece: x.piece, statut: 'validee', lignes });
    for (const y of lignes) if (!l.plan.some((c) => c.compte === y.compte)) l.plan.push({ compte: y.compte, libelle: '' });
  }
};
const cases = (l: Livre, m: number) => { const d = KC.declarationMensuelle(l, jour(m, 1).slice(0, 7)); return [Object.entries(d.cases).map(([k, c]) => `${k} ${c.montant ?? c.ensemble?.montant}`).join(' · '), d.rienAEcrire, !!d.ecritureExistante]; };

// La clinique de l'essai, en quatre mois ronds : l'avance de 500 DT prise en mars n'est retenue qu'à 350, il en reste 150.
const CLINIQUE: Mois[] = [1, 2, 3, 4].map((m) => ({ ht: 20_000_000, tva: 1_400_000, achat: 900_000, brut: 7_800_000, cnss: 716_040, patronale: 1_292_460, irpp: 960_123, tfp: 237_104, avance: m === 3 ? 500_000 : 0 }));
const OUVERTURE = { personnel: 0, cnss: 6_100_000, irpp: 868_123, tfpFoprolos: 237_104, caisse: -3_000_000 };

describe('1.390.396 — la même année, sur un plan repris et sur celui de SkanFact', () => {
  it('la clinique : le bilan ne compte plus deux fois, et le personnel ne doit que son avance', () => {
    const avant = livre(REPRIS, annee(CLINIQUE, OUVERTURE, chezNous, chezElle, D6)), nous = livre({}, annee(CLINIQUE, OUVERTURE, chezNous, chezNous, D3));
    // Il reste 150 DT de l'avance à rendre : le net de mars est parti en entier, moins 350.
    for (const l of [avant, nous]) l.ecritures.push(e(jour(3, 29), 'BQ', [[l === avant ? '425000' : '425', 150_000, 0], [l === avant ? '532000' : '532', 0, 150_000]]));
    const juste = bilan(nous);
    expect(bilan(avant)[0]).toBeGreaterThan(juste[0]);
    // Le contrôle nomme les rôles tenus par deux comptes, et ce que le bilan compte de trop : l'écart exact entre les deux plans.
    expect(controle(avant, 'comptes')?.ok).toBe(false);
    const paires = KC.comptesFaceAFace(avant);
    expect(paires.map((p) => p.role).sort()).toEqual(['caisse', 'chargesPatronales', 'cnss', 'irpp', 'personnel', 'salairesBruts', 'taxesSalaires', 'tfpFoprolos']);
    // Le 4335 n'a pas son compte dans ce plan : on le demande, et sa part s'ajoute une fois la réponse donnée.
    expect(paires.find((p) => p.role === 'tfpFoprolos')?.aDemander).toBe(true);
    KC.poserPlanCabinet(avant, REPRIS, { tfpFoprolos: '437100' });
    const connues = KC.comptesFaceAFace(avant);
    expect(connues.reduce((t, p) => t + mille(p.deTrop), 0)).toBe(bilan(avant)[0] - juste[0]);
    // Le personnel : 150 DT, et pas ce que la banque a payé en face du 425.
    expect(controle(avant, 'tiers')?.detail).toMatch(/^Le personnel doit 150,000\sDT à l'entreprise \(425000\)/);
    // Une seule écriture les réunit, datée d'un jour ouvert : au brouillard, elle attend ; validée, tout tombe juste.
    const od = KC.ecritureDeReclassement(avant, connues, jour(4, 30));
    const x: Ecriture = { id: 'od', date: jour(4, 30), journal: 'OD', piece: od?.piece ?? '', statut: 'brouillard', lignes: od?.lignes ?? [] };
    avant.ecritures.push(x);
    expect(KC.comptesFaceAFace(avant).every((p) => p.pose)).toBe(true);
    expect(KC.ecritureDeReclassement(avant, KC.comptesFaceAFace(avant), jour(4, 30))).toBeNull();
    expect(controle(avant, 'comptes')?.detail).toMatch(/attend au brouillard/);
    x.statut = 'validee';
    expect(controle(avant, 'comptes')).toMatchObject({ ok: true });
    expect(bilan(avant)).toEqual(juste);
  });

  it('un tirage : rôle par rôle, au millime, et aucun chiffre déclaré ne bouge', () => {
    const N = Number(process.env.TIRAGES ?? 60);
    let g = Number(process.env.GRAINE ?? 1390396);
    const au = (a: number, b: number) => { g = (g * 1103515245 + 12345) % 2147483648; return a + Math.floor((g / 2147483648) * (b - a + 1)); };
    let gonfles = 0, demandes = 0;
    for (let t = 0; t < N; t += 1) {
      const n = au(1, 7), M = Array.from({ length: n }, (): Mois => ({ ht: au(1, 40_000_000), tva: au(1, 3_000_000), achat: au(1, 3_000_000), brut: au(2_000_000, 9_000_000), cnss: au(1, 700_000), patronale: au(1, 900_000), irpp: au(1, 900_000), tfp: au(1, 250_000), avance: au(0, 2) ? 0 : au(1, 600_000) }));
      const O = { personnel: au(0, 900_000), cnss: au(0, 900_000), irpp: au(0, 900_000), tfpFoprolos: au(0, 90_000), caisse: -au(0, 900_000), creditTva: -au(0, 1_500_000) };
      const mois = M.map((_, i) => i + 1), dit = `tirage ${t}, ${n} mois`;
      const nous = livre({}, annee(M, O, chezNous, chezNous, D3)), neuf = livre(REPRIS, annee(M, O, chezElle, chezElle, D6), LES_SIENS), avant = livre(REPRIS, annee(M, O, chezNous, chezElle, D6));
      imputer(nous, mois, false); imputer(neuf, mois, false); imputer(avant, mois, true);
      // Les premiers mois sont déposés, comme chez le comptable : leurs chiffres sont figés.
      for (const m of mois.slice(0, au(0, n))) {
        expect(KC.poserDeclaration(avant, KC.declarationMensuelle(avant, jour(m, 1).slice(0, 7)), 'Anis', 1).ok).toBe(true);
        expect(KC.pointerDeclaration(avant, jour(m, 1).slice(0, 7), 'deposee', { le: jour(12, 31) }, 'Anis', 1).ok).toBe(true);
      }
      // Le dossier écrit par cette version : les mêmes soldes que sur le plan de SkanFact, un compte par rôle.
      for (const r of ROLES_JOUES) expect([dit, r, solde(neuf, chezElle(r))]).toEqual([dit, r, solde(nous, chezNous(r))]);
      expect([dit, bilan(neuf)]).toEqual([dit, bilan(nous)]);
      expect([dit, KC.comptesFaceAFace(neuf).map((p) => p.role)]).toEqual([dit, []]);
      // Le dossier écrit par la précédente : ce qui se déclare est le même, avant et après avoir réuni ses comptes.
      const declare = mois.map((m) => cases(avant, m));
      if (KC.comptesFaceAFace(avant).some((p) => p.aDemander)) demandes += 1;
      KC.poserPlanCabinet(avant, REPRIS, LES_SIENS);
      expect([dit, mois.map((m) => cases(avant, m))]).toEqual([dit, declare]);
      if (bilan(avant)[0] !== bilan(nous)[0]) gonfles += 1;
      const le = jour(au(n, 12), au(28, 28)), od = KC.ecritureDeReclassement(avant, KC.comptesFaceAFace(avant), le);
      avant.ecritures.push({ id: 'od', date: le, journal: 'OD', piece: od?.piece ?? '', statut: 'validee', lignes: od?.lignes ?? [] });
      for (const r of ROLES_JOUES) expect([dit, r, le, solde(avant, chezElle(r)), solde(avant, chezNous(r))]).toEqual([dit, r, le, solde(nous, chezNous(r)), 0]);
      expect([dit, le, bilan(avant)]).toEqual([dit, le, bilan(nous)]);
      // Ce que la déclaration annuelle de l'employeur dit retenu : déplacer un solde ne retient rien.
      const retenu = (l: Livre) => KC.employeurAnnuel(l).cases.filter((c) => c.id !== 'rsFournisseurs').map((c) => mille(c.montant));
      expect([dit, retenu(avant), retenu(neuf)]).toEqual([dit, retenu(nous), retenu(nous)]);
      expect([dit, le, mois.map((m) => cases(avant, m))]).toEqual([dit, le, declare]);
      // Plus rien à réunir, et plus aucun mois ne demande son complément.
      expect([dit, le, KC.comptesFaceAFace(avant), mois.flatMap((m) => KC.declarationMensuelle(avant, jour(m, 1).slice(0, 7)).complement)]).toEqual([dit, le, [], []]);
    }
    // Le tirage a bien rencontré ce qu'il mesure.
    expect(gonfles).toBeGreaterThan(N / 2);
    expect(demandes).toBeGreaterThan(N / 2);
  }, 120_000);
});
