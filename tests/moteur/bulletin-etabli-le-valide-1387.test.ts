// (1.387.21) Le bulletin imprimé au Cabinet disait « Établi le 16/11/2026 » pour un bulletin validé le 31/10 : la fiche
// envoyée au client prenait la date du jour de l'envoi. Un bulletin validé est établi le jour de sa validation.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { lireEcran } from '../../commun/assemblage.ts';

const source = lireEcran('plateforme/pont-cabinet.js');
const debut = source.indexOf('const fichePayeDe = ');
const fin = source.indexOf('\n  });', debut);
const corps = source.slice(debut, fin + 6);

type Fiche = (b: Record<string, unknown>, avant: Record<string, unknown>) => { issuedAt: string };
const fichePayeDe = (): Fiche => {
  // Le jour de Tunis du pont (vérification du Cabinet, 25/11/2026), lu dans la même source.
  const i = source.indexOf('const jourDeTunis = ');
  const jourDeTunis = vm.runInNewContext(`(${source.slice(i + 'const jourDeTunis = '.length, source.indexOf(';\n', i))})`) as (q?: unknown) => string;
  const ctx: { sansAccordSiChange: () => object; jourDeTunis: typeof jourDeTunis; f?: Fiche } = { sansAccordSiChange: () => ({}), jourDeTunis };
  vm.runInNewContext(`${corps}; this.f = fichePayeDe;`, ctx);
  return ctx.f as Fiche;
};

describe('le bulletin du Cabinet porte la date de sa validation (1.387.21)', () => {
  it('validé le 31/10 : établi le 31/10, quel que soit le jour de l\'envoi', () => {
    expect(corps.length).toBeGreaterThan(200);
    expect(corps.length).toBeLessThan(1200);
    const f = fichePayeDe();
    const b = { id: 'b1', salarieId: 's1', annee: 2026, mois: 10, calcul: { net: 1 }, valideLe: '2026-10-31T17:02:00Z' };
    expect(f(b, { issuedAt: '2026-11-16' }).issuedAt).toBe('2026-10-31');
  });
  it('validé le 31/10 à 23 h 30 UTC : c\'est le 1er novembre à Tunis, le jour qu\'il porte', () => {
    const f = fichePayeDe();
    expect(f({ id: 'b1', calcul: {}, valideLe: '2026-10-31T23:30:00Z' }, {}).issuedAt).toBe('2026-11-01');
  });
  it('pas encore validé : la date déjà connue reste', () => {
    const f = fichePayeDe();
    expect(f({ id: 'b1', calcul: {} }, { issuedAt: '2026-10-28' }).issuedAt).toBe('2026-10-28');
  });
});

// (1.390.23) Le correctif de la 1.387.21 ne vivait que dans `fichePayeDe`, appelée à l'enregistrement d'un bulletin. Or
// un bulletin se VALIDE par `marquerBulletins`, qui n'écrivait que `valideLe` : le bulletin d'octobre de Hédi, validé le
// 31/10, imprimait encore « Établi le 23/11/2026 », le jour de son dernier enregistrement. La validation écrit la date, et
// la lecture la remet au jour de la validation pour un bulletin validé avant.
const tranche = (debutTexte: string, finTexte: string) => {
  const d = source.indexOf(debutTexte);
  const f = source.indexOf(finTexte, d);
  return source.slice(d, f);
};
const jourDeTunisDuPont = () => {
  const i = source.indexOf('const jourDeTunis = ');
  return vm.runInNewContext(`(${source.slice(i + 'const jourDeTunis = '.length, source.indexOf(';\n', i))})`) as (q?: unknown) => string;
};

describe('la validation d\'un bulletin écrit le jour où il est établi (1.390.23)', () => {
  it('marquerBulletins : valider le 31/10 pose issuedAt au 31/10, sur le contenu envoyé', async () => {
    const corpsM = tranche('marquerBulletins: async (', '\n    proposerCorrection:');
    expect(corpsM.length).toBeGreaterThan(800);
    expect(corpsM.length).toBeLessThan(4000);
    const envoyes: unknown[] = [];
    const ctx: Record<string, unknown> = {
      jourDeTunis: jourDeTunisDuPont(),
      paieLue: new Map([['d1', new Map([['payslips/b1', { rang: 1, revision: 1, contenu: { id: 'b1', issuedAt: '2026-11-23' } }]])]]),
      encoder: (c: unknown) => c,
      appel: async (_m: string, _u: string, corpsEnvoye: { changements: unknown[] }) => { envoyes.push(...corpsEnvoye.changements); },
      livreEtPaie: async () => ({}),
    };
    vm.runInNewContext(`this.o = { ${corpsM}\n};`, ctx);
    const o = ctx.o as { marquerBulletins: (x: unknown) => Promise<unknown> };
    await o.marquerBulletins({ dossierId: 'd1', ids: ['b1'], champs: { valideLe: '2026-10-31T17:02:00Z' } });
    expect((envoyes[0] as { contenu: { issuedAt: string } }).contenu.issuedAt).toBe('2026-10-31');
  });
  it('marquerBulletins : remettre un bulletin ne change pas le jour où il a été établi', async () => {
    const corpsM = tranche('marquerBulletins: async (', '\n    proposerCorrection:');
    const envoyes: unknown[] = [];
    const ctx: Record<string, unknown> = {
      jourDeTunis: jourDeTunisDuPont(),
      paieLue: new Map([['d1', new Map([['payslips/b1', { rang: 1, revision: 1, contenu: { id: 'b1', valideLe: '2026-10-31T17:02:00Z', issuedAt: '2026-10-31' } }]])]]),
      encoder: (c: unknown) => c,
      appel: async (_m: string, _u: string, corpsEnvoye: { changements: unknown[] }) => { envoyes.push(...corpsEnvoye.changements); },
      livreEtPaie: async () => ({}),
    };
    vm.runInNewContext(`this.o = { ${corpsM}\n};`, ctx);
    await (ctx.o as { marquerBulletins: (x: unknown) => Promise<unknown> }).marquerBulletins({ dossierId: 'd1', ids: ['b1'], champs: { remisLe: '2026-11-25T09:00:00Z' } });
    expect((envoyes[0] as { contenu: { issuedAt: string } }).contenu.issuedAt).toBe('2026-10-31');
  });
  it('paieDuDossierV10 : un bulletin validé avant la 1.390.23 se lit au jour de sa validation', () => {
    const corpsP = tranche('paieDuDossierV10: (', '\n    saveBulletin:');
    expect(corpsP.length).toBeGreaterThan(300);
    expect(corpsP.length).toBeLessThan(2000);
    const ctx: Record<string, unknown> = {
      jourDeTunis: jourDeTunisDuPont(),
      paieLue: new Map([['d1', new Map([
        ['payslips/b1', { collection: 'payslips', contenu: { id: 'b1', valideLe: '2026-10-31T17:02:00Z', issuedAt: '2026-11-23' } }],
        ['payslips/b2', { collection: 'payslips', contenu: { id: 'b2', issuedAt: '2026-11-20' } }],
      ])]]),
    };
    vm.runInNewContext(`this.o = { ${corpsP}\n};`, ctx);
    const r = (ctx.o as { paieDuDossierV10: (e: string) => { payslips: { id: string; issuedAt: string }[] } }).paieDuDossierV10('d1');
    expect(r.payslips.find((p) => p.id === 'b1')?.issuedAt).toBe('2026-10-31');
    expect(r.payslips.find((p) => p.id === 'b2')?.issuedAt).toBe('2026-11-20');
  });
});
