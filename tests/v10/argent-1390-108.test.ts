// 1.390.108 — La revue indépendante du 30/11/2026 (issues #3 à #29, contre-vérifications) : trois chiffres d'argent.
// GEST-13 : l'indemnité de congés multipliait un salaire d'un jour DÉJÀ arrondi (un millime de trop sur 4,5 jours).
// V-3 : la remise d'une facture de solde porte sur les lignes qu'elle touche ; l'imprimé ne disait pas sur quelle base.
// FISC-2 : la FODEC collectée se verse avec la déclaration du mois ; « À déclarer », la prévision de trésorerie et
// l'écriture du mois l'oubliaient chez le client, et le Cabinet la laissait hors de son « Total à décaisser » pendant que le
// récapitulatif de son formulaire la comptait. Les montants sont refaits à la main.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Objet = Record<string, unknown>;
type Ligne = { compte?: string; account?: string; debit: number; credit: number };
const C = ecranDeLaPlateforme('core.js') as {
  aDeclarerDuMois: (v: Objet) => { total: number };
  indemniteConges: (data: Objet, id: string, jour: string) => { montant: number; journalier: number };
  computeTotals: (doc: Objet, company: Objet) => Record<string, unknown>;
  documentHtml: (doc: Objet, client: Objet, company: Objet) => string;
  vatChain: (data: Objet, company: Objet, y: number, m?: number) => { fodec?: number; toPay?: number; stamps?: number }[];
  versementDuMois: (data: Objet, company: Objet, y: number, m: number) => { fodec: number; total: number };
  journalEntries: (data: Objet, company: Objet, period: Objet, opts?: Objet) => (Ligne & { source?: string })[];
  cashForecast: (data: Objet, company: Objet, jours: number, jour: string) => { events: { kind: string; date: string; amount: number }[] };
};
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => { ecritures?: Objet[] };
  declarationMensuelle: (livre: unknown, periode: string) => { cases: Record<string, { montant: number | null; horsTotal?: string }>; ecritureExistante: string };
  ecritureDeclaration: (livre: unknown, decl: unknown) => { lignes: Ligne[] };
  formulaireMensuel: (livre: unknown, decl: unknown) => { total: number };
};
const texte = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');

describe('1.390.108 — trois chiffres d\'argent', () => {
  it('l\'indemnité de congés se calcule sur le salaire d\'un jour exact (GEST-13)', () => {
    // 1 200 de brut, 26 jours ouvrables, 4,5 jours restants : 1 200 × 4,5 / 26 = 207,692 (et non 46,154 × 4,5 = 207,693).
    const data = { employees: [{ id: 'e1', name: 'Sami', grossSalary: 1200, hireDate: '2026-12-31', endDate: '2026-12-31', leaveCarry: { 2026: 4.5 } }], payslips: [], leaves: [] };
    const ic = C.indemniteConges(data, 'e1', '2026-12-31');
    expect(ic.journalier).toBe(46.154);
    expect(ic.montant).toBe(207.692);
  });

  it('la remise d\'une facture de solde dit sur quelle base elle porte (V-3)', () => {
    const societe = { name: 'Atelier', currency: 'DT', stampFee: 1, regimeTva: 'reel' };
    const solde = { id: 'f2', type: 'facture', number: 'FAC-2026-002', status: 'envoyée', date: '2026-11-16', clientId: 'c1', currency: 'DT', discountRate: 10, applyStamp: true, stampFee: 1, payments: [],
      lines: [{ label: 'Chantier', qty: 1, unitPrice: 1000, vatRate: 19 }, { label: 'Acompte déjà facturé', qty: 1, unitPrice: -300, vatRate: 19, noDiscount: true }] };
    const t = C.computeTotals(solde, societe);
    expect(t.discountBase).toBe(1000);
    expect(t.discount).toBe(100);
    expect(texte(C.documentHtml(solde, { name: 'Client' }, societe))).toContain('Remise 10 % sur 1 000,000');
    // Une facture sans déduction ne dit rien de plus : la base est le total HT qu'on lit juste au-dessus.
    const simple = { ...solde, lines: [solde.lines[0]] };
    expect(texte(C.documentHtml(simple, { name: 'Client' }, societe))).not.toContain('Remise 10 % sur');
  });

  it('la FODEC collectée entre dans « À déclarer », la prévision et l\'écriture du mois, chez le client (FISC-2)', () => {
    const societe = { name: 'Atelier Métal', currency: 'DT', stampFee: 1, regimeTva: 'reel', fodec: true };
    // 4 poutrelles à 250 (FODEC 1 % : 10) ; TVA 19 % sur 1 010 = 191,900 ; timbre 1.
    const doc = { id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', date: '2026-10-12', clientId: 'c1', currency: 'DT', applyStamp: true, stampFee: 1, fodecRate: 1, payments: [],
      lines: [{ label: 'Poutrelle', qty: 4, unitPrice: 250, vatRate: 19, fodec: true }] };
    const data = { documents: [doc], clients: [{ id: 'c1', name: 'Client' }], company: societe };
    const m = C.vatChain(data, societe, 2026, 10)[9] || {};
    expect(m.fodec).toBe(10);
    const v = C.versementDuMois(data, societe, 2026, 10);
    expect(v.fodec).toBe(10);
    expect(v.total).toBe(202.9); // 191,900 + 1 + 10
    const decl = C.journalEntries(data, societe, { from: '2026-10-01', to: '2026-10-31' }).filter((l) => l.source === 'declaration');
    const compte = (c: string) => decl.filter((l) => (l.account || l.compte) === c).reduce((s, l) => s + l.debit - l.credit, 0);
    expect(Number(compte('4369').toFixed(3))).toBe(10);
    expect(Number(compte('4365').toFixed(3))).toBe(-202.9);
    const app = lireEcran('v10/app.js');
    // (1.390.399) Une seule règle pour ce qu'un mois fait payer, dépôt du cabinet compris : `aDeclarerDuMois`.
    expect(C.aDeclarerDuMois(m).total).toBe(202.9);
    expect(app).toContain('const selon = m => C.aDeclarerDuMois(m), aDeclarer = m => selon(m).total;');
    expect(app).toContain("['La FODEC', vv.fodec]");
    const core = lireEcran('v10/core.js');
    // La prévision : ce que la déclaration d'octobre fera sortir le 28 novembre, au millime du versement du mois.
    const f = C.cashForecast({ ...data, accounts: [], purchases: [], movements: [], recurring: [], payslips: [], employees: [], advances: [], fiscalFilings: [], socialFilings: [] }, societe, 60, '2026-11-05');
    expect(f.events.filter((e) => e.kind === 'fiscal' && e.date === '2026-11-28').map((e) => e.amount)).toEqual([-202.9]);
    expect(core).toContain('const aDeclarer = round3(aDeclarerDuMois(v).total + sal);');
  });

  it('au Cabinet, la FODEC entre dans le total à décaisser et dans l\'écriture du mois (FISC-2)', () => {
    const vente = (id: string, date: string) => ({ id, date, journal: 'VT', statut: 'validee', lignes: [
      { compte: '411', debit: 1483.826, credit: 0 }, { compte: '701', debit: 0, credit: 1234.567 },
      { compte: '4369', debit: 0, credit: 12.346 }, { compte: '4367', debit: 0, credit: 236.913 }] });
    const livre = KC.livreVide('d1', 2026);
    livre.ecritures = [vente('e1', '2026-10-12')];
    const decl = KC.declarationMensuelle(livre, '2026-10');
    expect(decl.cases.fodec?.horsTotal).toBeUndefined();
    expect(decl.cases.aDecaisser?.montant).toBe(249.259);
    expect(KC.formulaireMensuel(livre, decl).total).toBe(249.259);
    const lignes = KC.ecritureDeclaration(livre, decl).lignes;
    expect(lignes.find((l) => l.compte === '4369')).toMatchObject({ debit: 12.346, credit: 0 });
    expect(lignes.find((l) => l.compte === '4365')).toMatchObject({ debit: 0, credit: 249.259 });
    // L'écriture passée est reconnue, et la case garde la FODEC du mois.
    livre.ecritures = [...livre.ecritures, { id: 'd', date: '2026-10-31', journal: 'OD', statut: 'validee', source: 'declaration', lignes }];
    const apres = KC.declarationMensuelle(livre, '2026-10');
    expect(apres.ecritureExistante).toBe('d');
    expect(apres.cases.fodec?.montant).toBe(12.346);
  });
});
