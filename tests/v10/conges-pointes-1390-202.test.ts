// (1.390.202) CABPAIE-8 : Youssef pointé « C » le 2, « M » le 3 et « A » le 4 décembre sur la grille, et « Congés et
// absences » disait « 16,5 · 0 · 16,5 · — · — » — rien pris, ni maladie, ni sans solde — pendant que le bulletin retirait
// déjà l'absence du brut. Les jours pointés à la main comptent désormais avec les congés saisis, sans doubler un jour qu'un
// congé retenu couvre déjà. CABPAIE-10 : une fiche de salarié vide disait un manque à la fois ; les cases obligatoires
// vides se marquent ensemble.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const m = { exports: {} as unknown };
vm.runInNewContext(lireEcran('v10/compta.js'), { module: m, exports: m.exports, require: () => { throw new Error('rien'); }, console });
const KC = m.exports as Record<string, (...a: unknown[]) => unknown>;
const ecran = lire('modules/personnel/ecrans/cabinet/paie.js');
// (1.390.457) Le compte est passé dans le moteur commun : le solde de l'entreprise ignorait les congés notés dans « La journée », et le
// cabinet disait un autre chiffre qu'elle. `leaveBalance` les compte des deux côtés.
type Solde = { taken: number; remaining: number; byKind: Record<string, number>; pointes: { conges: number; maladie: number; sansSolde: number } };
const solde = (d: unknown, y: number) => KC.leaveBalance?.(d, 'e1', y, '2026-12-31') as Solde;

const youssef = { id: 'e1', name: 'Youssef Mejri', hireDate: '2026-01-01' };
const donnees = (jours: Record<string, string>, leaves: unknown[] = []) => ({
  employees: [youssef], payrollSettings: {}, leaves,
  timesheets: [{ employeeId: 'e1', year: 2026, month: 12, jours }],
});

describe('(1.390.202) les jours pointés comptent dans les congés et absences', () => {
  it('un congé, une maladie et une absence pointés à la main se comptent chacun à sa place', () => {
    const s = solde(donnees({ 2: 'C', 3: 'M', 4: 'A' }), 2026), rien = solde(donnees({}), 2026);
    expect(s.pointes).toEqual({ conges: 1, maladie: 1, sansSolde: 1 });
    expect([s.taken, s.remaining, s.byKind.maladie, s.byKind['sans-solde']]).toEqual([1, rien.remaining - 1, 1, 1]);
    // Une demi-journée compte une moitié sans solde.
    expect(solde(donnees({ 8: 'D' }), 2026).pointes.sansSolde).toBe(0.5);
  });
  it('un jour qu\'un congé retenu couvre déjà n\'est pas compté deux fois', () => {
    const conge = { id: 'l1', employeeId: 'e1', kind: 'conges', paid: true, from: '2026-12-07', to: '2026-12-07' };
    const s = solde(donnees({ 7: 'C', 9: 'C' }, [conge]), 2026);
    expect([s.pointes.conges, s.taken]).toEqual([1, 2]);
    // Une autre année ne lit pas ce pointage, ni un jour de repos (le dimanche 6).
    expect([solde(donnees({ 2: 'C' }), 2025).pointes.conges, solde(donnees({ 6: 'C' }), 2026).pointes.conges]).toEqual([0, 0]);
  });
  it('le tableau des soldes lit le solde du moteur, et dit que les jours pointés y sont', () => {
    const vue = ecran.slice(ecran.indexOf('  function vueConges('), ecran.indexOf('  function brancherConges('));
    expect(vue).toContain('const b = KC.leaveBalance(data, e.id, y);');
    expect(vue).toContain('return { e, b, p: b.pointes };');
    expect(vue).toContain('id="cg-pointes"');
  });
  it('une fiche de salarié vide marque ensemble toutes ses cases obligatoires', () => {
    const form = ecran.slice(ecran.indexOf('  function salarieForm('), ecran.indexOf('  function correctionForm('));
    const bloc = form.slice(form.indexOf('const vides = ['), form.indexOf('const ok = KC.salarieValide(v);'));
    expect(bloc.length).toBeGreaterThan(200);
    for (const n of ['nom', 'embauche', 'brut']) expect(bloc).toContain(`['${n}', `);
    expect(bloc).toMatch(/if \(vides\.length > 1\) \{/);
    expect(bloc).toMatch(/vides\.slice\(1\)\.forEach/);
    expect(bloc).toContain("classList.add('champ-faute')");
    expect(bloc).toMatch(/return refus\(\$\(`\[name=\$\{vides\[0\]\[0\]\}\]`, f\), phrase\);/);
    // La phrase, jouée : trois manques se nomment tous.
    const phrase = vm.runInNewContext(`const noms = ['le nom', 'la date d\\'embauche', 'le salaire brut']; \`Il manque \${noms.slice(0, -1).join(', ')} et \${noms[noms.length - 1]} : ces cases sont obligatoires.\``);
    expect(phrase).toBe('Il manque le nom, la date d\'embauche et le salaire brut : ces cases sont obligatoires.');
    expect(bloc).toContain("const phrase = `Il manque ${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]} : ces cases sont obligatoires.`;");
  });
});
