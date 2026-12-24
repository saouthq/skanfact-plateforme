// (1.390.420) La liasse en fichiers. Quatre exigences : nos totaux sont ceux des schémas officiels, ligne à ligne ; chaque fichier
// passe son schéma ; deux chemins, un chiffre (l'actif égale le passif, le résultat des comptes est celui de l'état de résultat, les
// flux retombent sur la trésorerie, et les totaux sont ceux de la liasse à l'écran) ; et un compte qui n'a pas de ligne se nomme.

import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTIF, FISCAL, FLUX, PASSIF, RESULTAT, type LigneDuCadre } from '../../moteur/liasse-cadre.ts';
import {
  codeDe, fichiersLiasse, fiscalDe, formeDe, liasseDe, liassePrete, manquesDeLEntete, ranger,
  type CodeFormulaire, type Compte, type Entete, type Exercice, type Liasse, type Mouvement,
} from '../../moteur/liasse.ts';
import { enfreintes, reglesDe, sansRegles } from './regles-xsd.ts';
import { ecranDeLaPlateforme, hasard } from './v10.ts';

const DOSSIER = path.join(process.cwd(), 'tests/donnees/liasse');
const CADRES: [CodeFormulaire, LigneDuCadre[], number][] = [['F6001', ACTIF, 4], ['F6002', PASSIF, 2], ['F6003', RESULTAT, 2], ['F6004', FLUX, 2], ['F6005', FISCAL, 2]];
const schemaDe = (code: CodeFormulaire) => fs.readFileSync(path.join(DOSSIER, `${code}.xsd`), 'utf8');

// Les cases d'un schéma : sa phrase (sa formule y est écrite) et le type de son montant.
function casesDe(code: CodeFormulaire): Map<string, { phrase: string; type: string }> {
  const morceaux = schemaDe(code).split(/<xsd:element name="(?=F600\d{5}")/).slice(1);
  return new Map(morceaux.map((m) => [m.slice(0, 9), {
    phrase: (/<xsd:documentation>([\s\S]*?)<\/xsd:documentation>/.exec(m)?.[1] ?? '').replace(/&lt;/g, '<').replace(/\s+/g, ' '),
    type: /base="lf:(\w+)"/.exec(m)?.[1] ?? '',
  }]));
}
// « "F60010002" + "F60010031" », « lf:F60020055 + … », « ∑ 26 à 32 », « ∑ F60050046 à F60050053 » : les composantes, signées.
function formuleDe(soi: string, phrase: string): string[] | null {
  const plage = /∑ (?:F600\d)?(\d+) à (?:F600\d)?(\d+)/.exec(phrase);
  if (plage) return Array.from({ length: Number(plage[2]) - Number(plage[1]) + 1 }, (_, i) => `+${soi.slice(0, 5)}${soi[5] === '1' ? 1 : 0}${String((Number(plage[1]) % 1000) + i).padStart(3, '0')}`);
  const mots = [...phrase.replace(/["']|lf:/g, ' ').matchAll(/([-+=]?)\s*\(?\s*F?(600[1-5]\d{4})(?!\d)/g)].map((m) => ({ signe: m[1] === '-' ? '-' : '+', code: `F${m[2]}` }));
  const utiles = mots.filter((m) => m.code !== soi);
  return utiles.length ? utiles.map((m) => m.signe + m.code) : null;
}

describe('le cadre est celui de l’administration', () => {
  // Les coquilles des schémas, une à une : la formule imprimée se contredit, contredit l'autre exercice, ou manque.
  const COQUILLES: Record<string, string> = {
    F60010036: 'compte deux fois les liquidités (64), les trois autres colonnes une seule',
    F60010064: 'ajoute les autres postes de l’actif (67), que le total des actifs compte déjà',
    F60030173: 'retranche les éléments extraordinaires ; l’exercice les ajoute, et ils sont déjà nets',
    F60040027: 'pas de formule : l’ouverture et la variation',
    F60041017: 'cite les lignes 16 à 19 pour 18 à 22',
    F60041025: 'cite une ligne de l’exercice (0017)',
    F60041027: 'pas de formule : l’ouverture et la variation',
    F60050003: 'va jusqu’à la ligne 25, qui est le total suivant',
    F60050033: 'pas de formule ; la règle de contrôle, elle, additionne 34 à 38',
    F60051003: 'va jusqu’à la ligne 25, qui est le total suivant',
    F60051033: 'pas de formule ; la règle de contrôle, elle, additionne 34 à 38',
  };
  it('chaque total est la formule du schéma, dans chaque colonne ; les coquilles sont celles que l’on connaît', () => {
    const ecarts: string[] = [];
    let lus = 0;
    for (const [code, cadre, colonnes] of CADRES) {
      const cases = casesDe(code);
      for (let col = 0; col < colonnes; col++) for (const l of cadre) {
        if (!l.total) continue;
        const soi = codeDe(code, l.numero, col), officielle = formuleDe(soi, (cases.get(soi)?.phrase ?? '').split(/cas\d ?:/)[0] ?? '');
        const notre = l.total.map((c) => (c.signe < 0n ? '-' : '+') + codeDe(code, c.numero, col));
        lus++;
        if (officielle?.slice().sort().join(' ') !== notre.slice().sort().join(' ')) ecarts.push(soi);
      }
    }
    expect(lus).toBe(52 + 24 + 48 + 10 + 32);
    expect(ecarts.sort()).toEqual(Object.keys(COQUILLES).sort());
  });
  it('toutes les cases du schéma sont dans le cadre, et rien d’autre', () => {
    for (const [code, cadre, colonnes] of CADRES) {
      const notres = Array.from({ length: colonnes }, (_, col) => cadre.map((l) => codeDe(code, l.numero, col))).flat();
      // F6005 : 0000 est la forme juridique, 0001 et 0002 le résultat comptable, écrits en attributs.
      const dUneAutreForme = code === 'F6005' ? ['F60050000', 'F60050001', 'F60051000', 'F60051001'] : [];
      const enPlus = code === 'F6005' ? ['F60050002', 'F60051002'] : [];
      expect([...casesDe(code).keys()].sort()).toEqual([...notres.filter((c) => !enPlus.includes(c)), ...dUneAutreForme].sort());
    }
  });
  it('une case peut être négative quand le schéma l’accepte, dans les deux exercices', () => {
    for (const [code, cadre, colonnes] of CADRES) {
      const cases = casesDe(code);
      for (const l of cadre) {
        if (code === 'F6005' && (l.numero === 2 || l.numero === 55)) { expect(l.negatif).toBe(true); continue; }   // bénéfice ou perte : un attribut
        const types = Array.from({ length: colonnes }, (_, col) => cases.get(codeDe(code, l.numero, col))?.type);
        // F6001·50 et F6005·92 : une colonne l'accepte, pas toutes.
        if (types.some((t) => t === 'T_Nombre15') !== types.every((t) => t === 'T_Nombre15')) { expect([code, l.numero, l.negatif]).toEqual(code === 'F6001' ? ['F6001', l.numero, l.negatif] : ['F6005', 92, false]); continue; }
        expect([code, l.numero, l.negatif]).toEqual([code, l.numero, types[0] === 'T_Nombre15']);
      }
    }
  });
});

// ---------- deux années d'écritures au hasard, toutes équilibrées ----------
type Ecriture = { id: string; lignes: [compte: string, montant: bigint][] };   // débit moins crédit
const NOMS: Record<string, string> = { 46: 'Débiteurs et créditeurs divers', 48: 'Comptes de régularisation', 608: 'Frais accessoires d’achat', 645: 'Charges sociales', 706: 'Prestations de services', 675: 'Valeur comptable des immobilisations cédées', 775: 'Produits des cessions d’immobilisations' };
const nommer = (compte: string) => NOMS[compte] ?? NOMS[compte.slice(0, 2)] ?? `Compte ${compte}`;
const soldes = (ecritures: Ecriture[]): Compte[] => {
  const m = new Map<string, bigint>();
  for (const e of ecritures) for (const [c, x] of e.lignes) m.set(c, (m.get(c) ?? 0n) + x);
  return [...m].map(([compte, solde]) => ({ compte, nom: nommer(compte), solde })).sort((a, b) => (a.compte < b.compte ? -1 : 1));
};
const mouvementsDe = (ecritures: Ecriture[]): Mouvement[] => ecritures.flatMap((e) => e.lignes.filter(([c]) => /^(2|1[67]|50)/.test(c)).map(([compte, montant]) => ({ ecriture: e.id, compte, montant })));
type Bien = { compte: string; amortissement: string; brut: bigint; amorti: bigint };
function annee(h: ReturnType<typeof hasard>, an: number, ouverture: Compte[], biens: Bien[], forte: boolean): Exercice {
  const ecritures: Ecriture[] = [], m = (max: number) => BigInt(h.entre(1, max)), solde = (c: string) => soldes([{ id: 'AN', lignes: ouverture.map((x) => [x.compte, x.solde]) }, ...ecritures]).find((x) => x.compte === c)?.solde ?? 0n;
  const passer = (...lignes: [string, bigint][]) => { ecritures.push({ id: `${an}-${ecritures.length}`, lignes }); };
  if (!ouverture.length) passer(['532', 90_000_123n], ['101', -90_000_123n]);
  // L'affectation du résultat reporté : une part en réserves, une part distribuée, le reste à nouveau.
  const reporte = -(solde('13'));
  if (reporte > 9_000_000n) { passer(['13', reporte], ['111', -reporte / 10n], ['446', -reporte / 5n], ['12', -(reporte - reporte / 10n - reporte / 5n)]); passer(['446', reporte / 5n], ['532', -(reporte / 5n)]); }
  const gestes: (() => void)[] = [
    () => { const ht = m(9_000_000) * (forte ? 6n : 1n), tva = (ht * 19n) / 100n; passer(['411', ht + tva], [h.parmi(['707', '706', '701', '708']), -ht], ['4367', -tva]); },
    () => { const ht = m(900_000); passer(['709', ht], ['411', -ht]); },
    () => { const ht = m(6_000_000), tva = (ht * 19n) / 100n; passer([h.parmi(['607', '601', '606', '608', '613', '622', '604', '665', '63']), ht], ['4366', tva], ['401', -ht - tva]); },
    () => { const x = m(200_000); passer(['401', x], [h.parmi(['6097', '609']), -x]); },
    () => { const x = solde('411') / 2n; if (x > 0n) passer(['532', x], ['411', -x]); },
    () => { const x = -solde('401') / 2n; if (x > 0n) passer(['401', x], ['532', -x]); },
    () => { const brut = m(4_000_000), net = (brut * 7n) / 10n; passer(['640', brut], ['645', brut / 5n], ['4531', -(brut / 5n) - brut / 10n], ['4321', -(brut - net - brut / 10n)], ['425', -net]); passer(['425', net], ['532', -net]); },
    () => {   // un bien acheté à crédit, réglé plus tard
      const brut = m(20_000_000), [compte, amortissement] = h.parmi([['2282', '28282'], ['224', '2824'], ['2283', '28283'], ['213', '2813']] as const);
      passer([compte, brut], ['4366', (brut * 19n) / 100n], ['404', -brut - (brut * 19n) / 100n]); biens.push({ compte, amortissement, brut, amorti: 0n });
    },
    () => { const x = -solde('404'); if (x > 0n) passer(['404', x], ['532', -x]); },
    () => { const x = m(5_000_000); passer(['232', x], ['532', -x]); passer(['222', x], ['232', -x]); biens.push({ compte: '222', amortissement: '2822', brut: x, amorti: 0n }); },   // une mise en service
    () => { const x = m(15_000_000); passer(['532', x], ['162', -x]); },
    () => { const du = -solde('162'), cap = du / 4n; if (cap > 0n) passer(['162', cap], ['651', cap / 10n], ['532', -cap - cap / 10n]); },
    () => { const x = solde('37') + m(5_000_000) - (solde('37') / 2n); passer(['37', x - solde('37')], ['6037', solde('37') - x]); },
    () => { const x = m(3_000_000); passer(['31', x - solde('31')], ['6031', solde('31') - x]); },
    () => { const x = m(300_000); passer(['6817', x], ['491', -x]); },
    () => { const x = -solde('491') / 3n; if (x > 0n) passer(['491', x], ['78', -x]); },
    () => { const x = m(2_000_000); passer(['50', x], ['532', -x]); },
    () => { const x = m(100_000); if (solde('50') + solde('59') > x) passer(['686', x], ['59', -x]); },
    () => { const x = m(900_000); passer(['532', x], [h.parmi(['755', '73', '74', '795']), -x]); },
    () => { const x = m(4_000_000); passer(['271', x], ['79', -x]); passer(['6812', x / 3n], ['271', -(x / 3n)]); },
    () => { const x = m(2_000_000); passer(['265', x], ['532', -x]); },
    () => { const x = m(700_000); passer(['6815', x], ['151', -x]); },
    () => { const x = m(2_000_000); passer(['532', x], ['145', -x]); },
    () => { const x = h.entre(0, 1) ? m(5_000_000) : -m(5_000_000); passer(['442', -x], ['532', x]); },
    () => {   // une cession : le prix, puis la sortie du bien
      const b = biens.splice(h.entre(0, Math.max(0, biens.length - 1)), 1)[0];
      if (!b) return;
      const prix = m(9_000_000);
      passer(['532', prix], ['775', -prix]);
      passer(...([[b.amortissement, b.amorti], ['675', b.brut - b.amorti], [b.compte, -b.brut]] as [string, bigint][]).filter(([, x]) => x));
    },
  ];
  for (const g of gestes) g();
  for (let i = 0; i < 60; i++) h.parmi(gestes)();
  for (const b of biens) { const x = (b.brut - b.amorti) / 5n; if (x) { passer(['6811', x], [b.amortissement, -x]); b.amorti += x; } }
  const avantImpot = -soldes(ecritures).filter((c) => /^[67]/.test(c.compte)).reduce((s, c) => s + c.solde, 0n);
  if (avantImpot > 0n) passer(['69', avantImpot / 5n], ['431', -(avantImpot / 5n)]);
  return {
    comptes: soldes([{ id: 'AN', lignes: ouverture.map((x) => [x.compte, x.solde]) }, ...ecritures]), ouverture, mouvements: mouvementsDe(ecritures), amortis: [], retraitements: [],
  };
}
// Les à-nouveaux : les soldes du bilan, et le résultat au 13.
const reporter = (e: Exercice): Compte[] => {
  const resultat = e.comptes.filter((c) => /^[67]/.test(c.compte)).reduce((s, c) => s + c.solde, 0n);
  return soldes([{ id: 'AN', lignes: [...e.comptes.filter((c) => /^[1-5]/.test(c.compte)).map((c): [string, bigint] => [c.compte, c.solde]), ['13', resultat]] }]).filter((c) => c.solde !== 0n);
};
function deuxAnnees(graine: number, fortes: [boolean, boolean] = [true, true]): [Exercice, Exercice] {
  const h = hasard(graine), biens: Bien[] = [];
  const un = annee(h, 2025, [], biens, fortes[0]);
  return [un, annee(h, 2026, reporter(un), biens, fortes[1])];
}
const valeur = (l: Liasse, code: string): bigint => {
  const f = l.formulaires.find((x) => x.code === code.slice(0, 5));
  for (const ligne of f?.lignes ?? []) for (const [col, v] of ligne.valeurs.entries()) if (codeDe(code.slice(0, 5) as CodeFormulaire, ligne.numero, col) === code) return v;
  throw new Error(`pas de case ${code}`);
};
const C = ecranDeLaPlateforme('compta.js') as {
  liasseDepuisLignes: (l: { account: string; debit: number; credit: number }[], o: Record<string, number>) => { totalActif: number; totalPassif: number; resultat: number; orphelins: unknown[]; equilibre: boolean };
};
const dt = (x: number) => BigInt(Math.round(x * 1000));

describe('deux chemins, un chiffre', () => {
  it('l’actif égale le passif, le résultat des comptes est celui des états, et les totaux sont ceux de la liasse à l’écran', () => {
    for (let graine = 1; graine <= 40; graine++) {
      const [un, deux] = deuxAnnees(graine, [graine % 3 !== 0, graine % 4 !== 0]), l = liasseDe(deux, un);
      expect([l.orphelins, l.aRepartir, l.precedent]).toEqual([[], [], 'livres']);
      const gestion = -deux.comptes.filter((c) => /^[67]/.test(c.compte)).reduce((s, c) => s + c.solde, 0n);
      expect(l.totalActif).toBe(l.totalPassif);
      expect([l.resultat, valeur(l, 'F60030089'), valeur(l, 'F60020007'), valeur(l, 'F60040002')]).toEqual([gestion, gestion, gestion, gestion]);
      expect(valeur(l, 'F60010068') - valeur(l, 'F60011068')).toBe(valeur(l, 'F60012068'));
      // L'exercice précédent est celui que ses propres livres donnent.
      const avant = liasseDe(un, null);
      expect(avant.precedent).toBe('premier');
      expect([valeur(l, 'F60013068'), valeur(l, 'F60020106'), valeur(l, 'F60030178'), valeur(l, 'F60041027')]).toEqual([avant.totalActif, avant.totalPassif, avant.resultat, valeur(avant, 'F60040027')]);
      const ecran = C.liasseDepuisLignes(deux.comptes.map((c) => ({ account: c.compte, debit: c.solde > 0n ? Number(c.solde) / 1000 : 0, credit: c.solde < 0n ? Number(-c.solde) / 1000 : 0 })), {});
      expect(ecran.orphelins).toEqual([]);
      expect([dt(ecran.totalActif), dt(ecran.totalPassif), dt(ecran.resultat)]).toEqual([l.totalActif, l.totalPassif, l.resultat]);
    }
  });
  it('les flux retombent sur la trésorerie, et rien n’y reste inexpliqué', () => {
    for (let graine = 1; graine <= 40; graine++) {
      const [un, deux] = deuxAnnees(graine, [graine % 3 !== 0, graine % 4 !== 0]), l = liasseDe(deux, un);
      const banque = (e: Compte[]) => e.filter((c) => /^5[34]/.test(c.compte)).reduce((s, c) => s + c.solde, 0n);
      expect([valeur(l, 'F60040026'), valeur(l, 'F60040027')]).toEqual([banque(deux.ouverture), banque(deux.comptes)]);
      expect(l.fluxInexplique).toBe(0n);
    }
  });
  // Les formules imprimées dans le schéma des flux, lues avec leur convention : le premier chiffre après F600x est l'exercice (0) ou le
  // précédent (1), sur la valeur nette ; F60030091 y est une coquille pour 0089, le résultat.
  it('une mise en service n’est pas un second achat ; un emprunt reclassé n’est ni reçu ni rendu', () => {
    const e = (ecriture: string, ...l: [string, bigint][]): Mouvement[] => l.map(([compte, montant]) => ({ ecriture, compte, montant }));
    const mouvements = [...e('achat', ['232', 5_000n]), ...e('service', ['222', 5_000n], ['232', -5_000n]), ...e('prêt', ['162', -9_000n]), ...e('échéance', ['162', 3_000n], ['505', -3_000n])];
    const l = liasseDe(exo(cs(['101', -1_000n], ['222', 5_000n], ['162', -6_000n], ['505', -3_000n], ['532', 5_000n]), { mouvements }), null);
    expect(['F60040012', 'F60040013', 'F60040020', 'F60040021'].map((c) => valeur(l, c))).toEqual([-5_000n, 0n, 9_000n, 0n]);
  });
  it('les lignes 2 à 9 des flux sont les formules imprimées dans le schéma', () => {
    const cases = casesDe('F6004'), net: Record<string, number> = { F6001: 2000, F6002: 0, F6003: 0 }, avant: Record<string, number> = { F6001: 3000, F6002: 53, F6003: 89 };
    for (let graine = 1; graine <= 12; graine++) {
      const [un, deux] = deuxAnnees(graine), l = liasseDe(deux, un);
      for (let n = 2; n <= 9; n++) {
        const soi = `F6004000${n}`, mots = formuleDe(soi, cases.get(soi)?.phrase ?? '') ?? [];
        const attendu = mots.reduce((s, mot) => {
          const f = mot.slice(1, 6), exercice = mot[6] === '1' ? avant : net, ligne = mot.endsWith('F60030091') ? 89 : Number(mot.slice(7));
          return s + (mot[0] === '-' ? -1n : 1n) * valeur(l, `${f}${String(ligne + (exercice[f] ?? 0)).padStart(4, '0')}`);
        }, 0n);
        expect([graine, soi, mots.length > 0, valeur(l, soi)]).toEqual([graine, soi, true, attendu]);
      }
    }
  });
});

// ---------- les fichiers, relus par les schémas de l'administration ----------
// Trois retouches, dans une copie (tests/donnees/liasse/LISEZMOI.md) : les fichiers communs s'incluent par leur nom ; le type d'un
// résultat, que le schéma choisit d'après l'attribut `resultat` (une règle XSD 1.1 que xmllint ignore), s'écrit d'avance ; les règles de
// contrôle (XSD 1.1 aussi) en sortent, et se jouent à part (regles-xsd.ts).
function valider(code: CodeFormulaire, xml: string): { ok: boolean; sortie: string } {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'liasse-'));
  for (const f of ['Entete.xsd', 'Typescommuns.xsd']) fs.copyFileSync(path.join(DOSSIER, f), path.join(d, f));
  let schema = sansRegles(schemaDe(code)).replace(/file:\/\/\/home\/oracle\/LiasseFiscale\/XSD\//g, '');
  schema = schema.replace(/(<xsd:element name="(F6005\d{4})"[^>]*?) type="lf:node"([^>]*>[\s\S]*?)<\/xsd:element>/g, (_, tete: string, nom: string, suite: string) => {
    const sens = new RegExp(`<lf:${nom} resultat="([BP])"`).exec(xml)?.[1] ?? 'B';
    return `${tete} type="${new RegExp(`@resultat = '${sens}'" type="([^"]+)"`).exec(suite)?.[1]}"${suite.replace(/\s*<xsd:alternative[^>]*>/g, '')}</xsd:element>`;
  });
  fs.writeFileSync(path.join(d, 'schema.xsd'), schema);
  fs.writeFileSync(path.join(d, 'liasse.xml'), xml);
  const r = cp.spawnSync('xmllint', ['--noout', '--schema', path.join(d, 'schema.xsd'), path.join(d, 'liasse.xml')], { encoding: 'utf8' });
  if (r.error) throw new Error('xmllint est introuvable : les schémas de la liasse ne seraient pas relus');
  fs.rmSync(d, { recursive: true });
  const regles = enfreintes(schemaDe(code), xml);
  return { ok: r.status === 0 && !regles.length, sortie: r.status ? `${r.stdout}${r.stderr}`.slice(0, 900) : regles.length ? `règles enfreintes : ${regles.join(' ; ').slice(0, 900)}` : 'valide' };
}
const ENTETE: Entete = {
  matricule: '1234567A/A/M/000', nom: 'Atelier « Ben Salah » & Fils — Sfax', activite: 'Menuiserie d’aluminium', adresse: '12, rue de l’Église, 3000 Sfax', forme: 'SC', annee: 2026, du: '2026-01-01', au: '2026-12-31',
};

describe('les fichiers à déposer', () => {
  it('chaque fichier passe son schéma, en bénéfice comme en perte, sur l’exercice et sur le précédent', () => {
    const vus = new Set<string>();
    for (let graine = 1; graine <= 400 && vus.size < 4; graine++) {
      const [un, deux] = deuxAnnees(graine, [graine % 3 !== 0, graine % 5 > 1]), l = liasseDe(deux, un);
      if (!liassePrete(l)) continue;
      const sens = `${l.resultat < 0n ? 'P' : 'B'}${valeur(l, 'F60030178') < 0n ? 'P' : 'B'}`;
      if (vus.has(sens)) continue;
      vus.add(sens);
      const fichiers = fichiersLiasse(l, ENTETE, { acte: 0, nature: 'D' });
      expect(fichiers.map((f) => f.nom)).toEqual(['F6001-1234567A-2026.xml', 'F6002-1234567A-2026.xml', 'F6003-1234567A-2026.xml', 'F6004-1234567A-2026.xml', 'F6005-1234567A-2026.xml']);
      for (const f of fichiers) expect([f.nom, valider(f.nom.slice(0, 5) as CodeFormulaire, f.xml).sortie]).toEqual([f.nom, 'valide']);
      const fiscal = fichiers[4]?.xml ?? '';
      const avantImpot = valeur(l, 'F60030076');
      expect(fiscal).toContain(`<lf:F60050001 resultat="${avantImpot < 0n ? 'P' : 'B'}" F60050002="${avantImpot}"/>`);
      expect(fiscal).not.toContain('<lf:F60050002>');
    }
    expect([...vus].sort()).toEqual(['BB', 'BP', 'PB', 'PP']);
  });
  // Ce que `xmllint` ne joue pas : les règles de contrôle des schémas. Avec des retraitements au hasard, qui passent par tous les cas.
  it('chaque fichier tient les règles de contrôle de l’administration, déficits et amortissements différés compris', () => {
    expect((['F6001', 'F6002', 'F6003', 'F6004', 'F6005'] as const).map((c) => reglesDe(schemaDe(c)).length)).toEqual([120, 24, 48, 9, 355]);
    const cas = new Set<string>();
    for (let graine = 1; graine <= 60; graine++) {
      const h = hasard(graine), deux = deuxAnnees(graine, [graine % 3 !== 0, graine % 5 > 1]);
      const [un, courant] = deux.map((e): Exercice => ({ ...e, retraitements: (['reintegration', 'deduction', 'deficit', 'amortissement'] as const).filter(() => h.entre(0, 2)).map((nature) => ({ nature, montant: BigInt(h.entre(1, nature === 'deficit' ? 300_000_000 : 30_000_000)) })) })) as [Exercice, Exercice];
      const l = liasseDe(courant, un);
      if (!liassePrete(l)) continue;
      for (const f of fichiersLiasse(l, ENTETE, { acte: 0, nature: 'D' })) expect([graine, f.nom, enfreintes(schemaDe(f.nom.slice(0, 5) as CodeFormulaire), f.xml)]).toEqual([graine, f.nom, []]);
      cas.add(valeur(l, 'F60050055') < 0n ? 'perte' : valeur(l, 'F60050065') === valeur(l, 'F60050063') ? 'tout absorbé' : valeur(l, 'F60050067') ? 'déficit et amortissements' : 'bénéfice');
    }
    expect([...cas].sort()).toEqual(['bénéfice', 'déficit et amortissements', 'perte', 'tout absorbé']);
  });
  it('une règle enfreinte se nomme : un total faux, une perte sans son signe, une personne physique avec un matricule de société', () => {
    const f = fichiersLiasse(liasseDe(exo(cs(['101', -100_000_000n], ['532', 97_000_000n], ['613', 3_000_000n])), null), ENTETE, { acte: 0, nature: 'D' });
    const actif = f[0]?.xml ?? '', fiscal = f[4]?.xml ?? '';
    expect(fiscal).toContain('<lf:F60050001 resultat="P" F60050002="-3000000"/>');
    expect(fiscal).toContain('<lf:F60050055 resultat="P" F60050955="-3000000"/>');
    expect([valider('F6001', actif).sortie, valider('F6005', fiscal).sortie]).toEqual(['valide', 'valide']);
    expect(enfreintes(schemaDe('F6001'), actif.replace('<lf:F60010064>97000000<', '<lf:F60010064>97000001<')).map((r) => r.slice(3, 12))).toEqual(['F60010036', 'F60010064', 'F60012064']);
    expect(valider('F6005', fiscal.replace('F60050002="-3000000"', 'F60050002="3000000"')).ok).toBe(false);
    expect(enfreintes(schemaDe('F6005'), fiscal.replace(/codeformejuridique="SC"/g, 'codeformejuridique="PP"')).length).toBe(1);
    expect(enfreintes(schemaDe('F6005'), fiscal.replace(/categorie="M"/g, 'categorie="N"')).length).toBeGreaterThan(0);
  });
  it('le schéma relit vraiment : une case en moins, une case négative de trop ou une lettre fausse le font refuser', () => {
    const l = liasseDe(simple(), null), f = fichiersLiasse(l, ENTETE, { acte: 1, nature: 'P' });
    const actif = f[0]?.xml ?? '', fiscal = f[4]?.xml ?? '';
    expect(valider('F6001', actif).ok).toBe(true);
    expect(valider('F6001', actif.replace(/ *<lf:F60010014>.*\n/, '')).ok).toBe(false);
    expect(valider('F6001', actif.replace(/<lf:F60010014>\d+</, '<lf:F60010014>-5<')).ok).toBe(false);
    expect(valider('F6001', actif.replace('1234567AAM000', '1234567AAX000')).ok).toBe(false);
    expect(valider('F6005', fiscal).ok).toBe(true);
    expect(valider('F6005', fiscal.replace(/F60050002="\d+"/, 'F60050002="-5"')).ok).toBe(false);
  });
  it('l’en-tête s’écrit en lettres simples, dans l’ordre du schéma ; ce qui manque se nomme', () => {
    const xml = fichiersLiasse(liasseDe(simple(), null), ENTETE, { acte: 2, nature: 'D' })[0]?.xml ?? '';
    expect([...xml.matchAll(/^ {4}<lf:([A-Z]\w+)>([^<]*)</gm)].filter((m) => !m[1]?.startsWith('F600')).map((m) => `${m[1]}=${m[2]}`)).toEqual([
      'MatriculeFiscalDeclarant=1234567AAM000', expect.stringMatching(/^NometPrenomouRaisonSociale=.*Ben Salah.*Fils.*Sfax$/), 'Activite=Menuiserie d aluminium', expect.stringMatching(/^Adresse=12.*3000 Sfax$/),
      'Exercice=2026', 'DateDebutExercice=01/01/2026', 'DateClotureExercice=31/12/2026', 'ActeDeDepot=2', 'NatureDepot=D',
    ]);
    expect(manquesDeLEntete(ENTETE)).toEqual([]);
    expect(manquesDeLEntete({ ...ENTETE, matricule: '1234567A', nom: ' ', activite: '', adresse: '…', forme: null })).toEqual(['matricule', 'nom', 'activite', 'adresse', 'forme']);
    for (const lettre of ['E', 'N']) expect(manquesDeLEntete({ ...ENTETE, matricule: `1234567A/A/${lettre}/000` })).toEqual(['matricule']);   // une catégorie que les schémas refusent
    // La forme suit la catégorie du matricule : une société (M) n'est pas une personne physique, un commerçant (C) n'est pas une société.
    expect((['M', 'C', 'P'] as const).map((c) => (['SC', 'SP', 'PP'] as const).filter((forme) => !manquesDeLEntete({ ...ENTETE, forme, matricule: `1234567A/A/${c}/000` }).length))).toEqual([['SC', 'SP'], ['PP'], ['PP']]);
    expect(() => fichiersLiasse(liasseDe(simple(), null), { ...ENTETE, forme: null }, { acte: 0, nature: 'D' })).toThrow('incomplète');
  });
});

describe('la forme juridique', () => {
  it('se lit dans la fiche, sinon dans la raison sociale, comme sur les factures ; sinon elle se demande', () => {
    const K = ecranDeLaPlateforme('core.js') as { formeJuridique: (c: { name: string }) => string; timbreSurDeclaration: (c: { name: string }) => boolean };
    for (const [nom, forme] of [['Menuiserie Ben Salah SARL', 'SC'], ['Pneus Express S.U.A.R.L.', 'SC'], ['Lac SA', 'SC'], ['Frères Trabelsi S.N.C', 'SP'], ['Oliviers du Sud GIE', 'SP'], ['Hôtel, société en nom collectif', 'SP'], ['Ben Salah et fils', null]] as const) {
      expect([nom, formeDe(nom, '')]).toEqual([nom, forme]);
      expect([nom, K.formeJuridique({ name: nom }), K.timbreSurDeclaration({ name: nom })]).toEqual([nom, forme ? 'morale' : '', forme === 'SC']);
    }
    // Ce que la fiche dit l'emporte : celle de l'entreprise (« physique », « morale »), celle du cabinet (« Personne physique », « SNC »).
    expect([formeDe('Ben Salah', 'physique'), formeDe('Ben Salah', 'Personne physique'), formeDe('Ben Salah', 'morale'), formeDe('Ben Salah SNC', 'morale'), formeDe('Ben Salah', 'SNC'), formeDe('Ben Salah', 'suarl')])
      .toEqual(['PP', 'PP', 'SC', 'SP', 'SP', 'SC']);
  });
});

// ---------- ce qui se range, ce qui se nomme ----------
const cs = (...l: [string, bigint, string?][]): Compte[] => l.map(([compte, solde, nom]) => ({ compte, nom: nom ?? nommer(compte), solde }));
const exo = (comptes: Compte[], x: Partial<Exercice> = {}): Exercice => ({ comptes, ouverture: [], mouvements: [], amortis: [], retraitements: [], ...x });
// Une petite année juste : 100 000 de capital, une vente de 10 000 encaissée, un loyer de 3 000 payé.
const simple = (): Exercice => exo(cs(['101', -100_000_000n], ['532', 107_000_000n], ['707', -10_000_000n], ['613', 3_000_000n]));

describe('où va un compte', () => {
  const place = (compte: string, solde: bigint, nom?: string) => [...ranger(cs(nom ? [compte, solde, nom] : [compte, solde])).cases].filter(([k]) => k !== 'P7');
  it('son numéro, puis son sens', () => {
    expect(place('411001', 5n)).toEqual([['A45', 5n]]);
    expect(place('411001', -5n)).toEqual([['P39', 5n]]);
    expect(place('4358', 7n)).toEqual([['A53', 7n]]);
    expect(place('4365', -7n)).toEqual([['P41', 7n]]);
    expect(place('408', -3n)).toEqual([['P37', 3n]]);
    expect(place('532', -9n)).toEqual([['P51', 9n]]);
    expect(place('121', 4n)).toEqual([['P5', -4n]]);          // une perte reportée se lit en moins
    expect(place('707', 2n)).toEqual([['R4', -2n]]);           // plus d'avoirs que de ventes
    expect(place('6097', -2n)).toEqual([['R27', 2n]]);
    expect(place('6037', -8n)).toEqual([['R28', -8n]]);
  });
  it('son nom, quand notre plan et la nomenclature donnent deux sens au même numéro', () => {
    expect(place('706', -5n, 'Prestations de services')).toEqual([['R11', 5n]]);
    expect(place('706', -5n, 'Produits des activités annexes')).toEqual([['R12', 5n]]);
    expect(place('645', 5n, 'Charges sociales')).toEqual([['R43', 5n]]);
    expect(place('645', 5n, 'Rémunération du gérant')).toEqual([['R41', 5n]]);
    expect(place('608', 5n, 'Frais accessoires d’achat')).toEqual([['R26', 5n]]);
    expect(place('48', 5n, 'Comptes de régularisation')).toEqual([['A57', 5n]]);
    expect(place('46', -5n, 'Débiteurs et créditeurs divers')).toEqual([['P43', 5n]]);
  });
  // Le serveur ne connaît que les noms donnés par le cabinet : sans nom, un compte est de notre plan, dont l'écran, lui, lit les noms.
  it('sans nom, un compte va où notre plan l’envoie : tous les comptes du plan, dans les deux sens', () => {
    const plan = (ecranDeLaPlateforme('compta.js') as { PLAN_COMPTABLE: [string, string][] }).PLAN_COMPTABLE.filter(([c]) => c.length > 1);
    expect(plan.length).toBeGreaterThan(100);
    const placeNue = (compte: string, solde: bigint, nom: string) => [...ranger([{ compte, nom, solde }]).cases].filter(([k]) => k !== 'P7');
    for (const [compte, nom] of plan) for (const solde of [5n, -5n]) expect([compte, solde, placeNue(compte, solde, '')]).toEqual([compte, solde, placeNue(compte, solde, nom)]);
    expect(placeNue('17', -5n, 'Comptes de liaison des établissements')).toEqual([['P21', 5n]]);
  });
  it('une cession se lit en gain ou en perte, jamais des deux côtés', () => {
    expect([...ranger(cs(['775', -9n], ['675', 4n])).cases]).toEqual([['R70', 5n], ['P7', 5n]]);
    expect([...ranger(cs(['775', -4n], ['675', 9n])).cases]).toEqual([['R73', 5n], ['P7', -5n]]);
  });
  it('un compte sans ligne sort avec son montant, et empêche les fichiers', () => {
    const l = liasseDe(exo([...simple().comptes, ...cs(['890', 5_000_000n], ['CLI01', 1_000n], ['19', -5_001_000n])]), null);
    expect(l.orphelins.map((c) => [c.compte, c.solde])).toEqual([['890', 5_000_000n], ['CLI01', 1_000n], ['19', -5_001_000n]]);
    expect(liassePrete(l)).toBe(false);
    expect(() => fichiersLiasse(l, ENTETE, { acte: 0, nature: 'D' })).toThrow('incomplète');
  });
});

describe('les amortissements et les provisions, en face de ce qu’ils déprécient', () => {
  const m = (e: Exercice) => [...ranger(e.comptes, e.amortis).cases].filter(([k]) => k.startsWith('M')).sort();
  const biens: [string, bigint][] = [['2283', 900n], ['224', 5000n], ['213', 300n]];
  it('un compte 28 général va au seul bien de sa famille', () => {
    expect(m(exo(cs(['2283', 900n], ['28', -200n])))).toEqual([['M17', 200n]]);
    expect(m(exo(cs(...biens, ['281', -50n], ['2824', -700n])))).toEqual([['M16', 700n], ['M6', 50n]]);
  });
  it('entre plusieurs biens, les écritures le partagent ; sans elles, il se demande', () => {
    const amortis = [{ compte: '2283', montant: 150n }, { compte: '224', montant: 650n }];
    expect(m(exo(cs(...biens, ['28', -800n]), { amortis }))).toEqual([['M16', 650n], ['M17', 150n]]);
    expect(ranger(cs(...biens, ['28', -800n]), amortis).aRepartir).toEqual([]);
    // Le total ne tombe pas : le partage n'est pas celui-là. Le montant reste à l'actif, en face du plus gros, et la ligne se demande.
    const r = ranger(cs(...biens, ['28', -801n]), amortis);
    expect(r.aRepartir).toEqual([{ compte: '28', nom: 'Compte 28', montant: 801n }]);
    expect(r.cases.get('M16')).toBe(801n);
    expect(liassePrete(liasseDe(exo(cs(...biens, ['28', -801n], ['101', -5399n])), null))).toBe(false);
  });
  it('une provision de tiers va aux clients douteux quand il y en a, sinon aux clients', () => {
    expect(m(exo(cs(['411', 900n], ['491', -100n])))).toEqual([['M45', 100n]]);
    expect(m(exo(cs(['411', 900n], ['416', 300n], ['491', -100n])))).toEqual([['M47', 100n]]);
    expect(m(exo(cs(['50', 900n], ['59', -100n])))).toEqual([['M61', 100n]]);
    expect(m(exo(cs(['37', 900n], ['397', -100n])))).toEqual([['M43', 100n]]);
  });
});

describe('ce qui empêche les fichiers', () => {
  it('une case que le schéma veut positive se nomme, avec ses comptes', () => {
    const l = liasseDe(exo(cs(['101', -500n], ['31', 800n], ['6031', -800n, 'Variation des stocks'], ['601', 300n], ['532', 200n])), null);
    expect(l.negatifs.map((x) => [x.formulaire, x.code, x.nom, x.montant])).toEqual([['F6003', 'F60030029', 'Achats d\'approvisionnements consommés', -500n]]);
    expect(liassePrete(l)).toBe(false);
  });
  it('des soldes d’ouverture qui ne sont pas ceux de la clôture d’avant : le schéma refuserait la trésorerie, on le dit', () => {
    const [un, deux] = deuxAnnees(1), change = deux.ouverture.map((c) => (c.compte === '532' ? { ...c, solde: c.solde + 1_000n } : c.compte === '101' ? { ...c, solde: c.solde - 1_000n } : c));
    const l = liasseDe({ ...deux, ouverture: change }, un);
    expect([l.precedent, liassePrete(l)]).toEqual(['non-reporte', false]);
  });
  it('l’exercice d’avant : dans les livres, absent, pas reporté, ou il n’y en a pas', () => {
    const [un, deux] = deuxAnnees(1);
    expect([liasseDe(deux, un), liasseDe(deux, null), liasseDe({ ...deux, ouverture: [] }, un), liasseDe(un, null)].map((l) => l.precedent)).toEqual(['livres', 'manque', 'non-reporte', 'premier']);
    expect(liassePrete(liasseDe(deux, null))).toBe(false);
  });
});

// ---------- le résultat fiscal ----------
describe('le résultat fiscal', () => {
  const cases = (f: ReturnType<typeof fiscalDe>, ...n: number[]) => n.map((x) => f.valeurs.get(x) ?? 0n);
  it('un bénéfice : l’impôt revient, on réintègre, on déduit, le déficit et les amortissements différés s’imputent', () => {
    const f = fiscalDe(8_000n, 2_000n, [{ nature: 'reintegration', montant: 700n }, { nature: 'deduction', montant: 200n }, { nature: 'deficit', montant: 3_000n }, { nature: 'amortissement', montant: 500n }]);
    expect(cases(f, 2, 44, 45, 53, 54, 55, 56, 61, 63, 65, 67, 68, 80, 92, 98, 101, 108)).toEqual([10_000n, 700n, 700n, 200n, 200n, 10_500n, 10_500n, 10_500n, 10_500n, 3_000n, 500n, 7_000n, 7_000n, 7_000n, 7_000n, 7_000n, 7_000n]);
    expect(cases(f, 102, 104, 106, 107)).toEqual([0n, 0n, 0n, 0n]);
    expect([f.impotReintegre, f.resteDeficits, f.resteAmortissements]).toEqual([false, 0n, 0n]);
  });
  it('un déficit plus grand que le bénéfice ne le rend jamais négatif : le reste se reporte', () => {
    const f = fiscalDe(1_000n, 0n, [{ nature: 'deficit', montant: 1_400n }, { nature: 'amortissement', montant: 300n }]);
    expect(cases(f, 55, 65, 67, 68, 101)).toEqual([1_000n, 1_000n, 0n, 0n, 0n]);
    expect([f.resteDeficits, f.resteAmortissements]).toEqual([400n, 300n]);
  });
  it('une perte : les lignes 56 à 101 restent à zéro, et le déficit reportable compte les anciens', () => {
    const f = fiscalDe(-5_000n, 0n, [{ nature: 'reintegration', montant: 800n }, { nature: 'deficit', montant: 1_000n }, { nature: 'amortissement', montant: 200n }]);
    expect(cases(f, 2, 45, 55, 102, 104, 106, 107)).toEqual([-5_000n, 800n, -4_200n, -4_200n, 1_000n, 200n, -5_400n]);
    for (let n = 56; n <= 101; n++) expect([n, f.valeurs.get(n)]).toEqual([n, 0n]);
  });
  it('l’impôt réintégré à la main ne compte pas deux fois', () => {
    const f = fiscalDe(8_000n, 2_000n, [{ nature: 'reintegration', montant: 2_000n }, { nature: 'reintegration', montant: 50n }]);
    expect([f.impotReintegre, ...cases(f, 2, 44, 55)]).toEqual([true, 10_000n, 50n, 10_050n]);
  });
});
