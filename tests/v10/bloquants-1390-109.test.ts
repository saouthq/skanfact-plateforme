// 1.390.109 — La revue indépendante du 30/11/2026, issues #3 à #29 : les derniers bloquants des contre-vérifications.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const RACINE = path.resolve(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const tranche = (src: string, debut: string, fin: string) => {
  const i = src.indexOf(debut); expect(i, debut).toBeGreaterThan(0);
  const j = src.indexOf(fin, i); expect(j, fin).toBeGreaterThan(i);
  return src.slice(i, j);
};

describe('1.390.109 — les derniers bloquants de la revue', () => {
  it('une pièce en devise au taux 1 n\'a pas de taux : 1 EUR ne vaut pas 1 DT (NEW-1)', () => {
    const C = ecranDeLaPlateforme('core.js') as { missingRate: (d: unknown, c: unknown) => boolean };
    const soc = { currency: 'DT' };
    expect(C.missingRate({ currency: 'EUR', exchangeRate: 1 }, soc)).toBe(true);
    expect(C.missingRate({ currency: 'EUR', exchangeRate: '' }, soc)).toBe(true);
    expect(C.missingRate({ currency: 'EUR', exchangeRate: 3.4 }, soc)).toBe(false);
    expect(C.missingRate({ currency: 'DT', exchangeRate: 1 }, soc)).toBe(false);
    const app = lireEcran('v10/app.js');
    expect(app).toContain("if (cur !== company().currency && Number(p.exchangeRate) === 1) { p.exchangeRate = ''; if (txAvant) txAvant.value = ''; }");
  });

  it('une date d\'une autre année se dit avant l\'émission, avec le numéro qu\'elle prendra (ROB-7)', () => {
    const app = lireEcran('v10/app.js');
    const w = tranche(app, 'function issueWarnings(', '\n  }\n');
    expect(w).toContain("else if (doc.date.slice(0, 4) !== C.today().slice(0, 4) && !doc.number) {");
    expect(w).toContain('C.etatNumerotation(data, doc.type, an)');
    expect(w).toContain('et sera déclarée dans l\'exercice ${an}');
  });

  it('un rôle en lecture ne règle pas un achat et ne crée pas d\'affaire (COLLAB-15)', () => {
    const app = lireEcran('v10/app.js');
    expect(tranche(app, 'function supplierPaymentForm(', '\n  }\n')).toContain("if (enLecture('purchases')) { toast(refusLecture('purchases'), true); return; }");
    expect(tranche(app, 'function projectForm(', '\n  }\n')).toContain("if (enLecture('projects'))");
    expect(app).toContain("projects: 'les affaires',");
    expect(app).toContain("if (enLecture('projects')) $('#new-proj').hidden = true;");
  });

  it('une lecture de douchette ne finit jamais dans une quantité (MET1-1)', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain("if (!parCode && /^\\d{8,14}$/.test(brut.replace(/\\s+/g, ''))) {");
    expect(app).toContain("if (e.key === 'Enter' && r && r.code.length >= 8 && t - r.dernier < 120) {");
    expect(app).toContain('q.value = r.avant; q._rafale = null;');
  });

  it('Ctrl K passe d\'une entreprise à son cabinet, et l\'inverse (ENT2-1)', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain("(r.cabinets || []).forEach(c => all.push({ kind: 'Cabinet', main: c.name, sub: 'Ouvrir dans SkanFact Cabinet',");
    const cab = lireEcran('v10/cabinet/app.js');
    const pal = tranche(cab, 'function openPalette(', '\n  }\n');
    expect(pal).toContain('items = ecrans.concat(rows, pieces, autresEspaces, acts,');
    expect(pal).toContain("...(x.entreprises || []).map(e => ({ kind: 'entreprise', main: e.name,");
    expect(pal).toContain('.filter(c => c.id !== ici)');
  });

  it('un dossier sans TVA à déclarer le dit sur sa fiche et ne compte pas dans la campagne (CAB2-2)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain("aucune: 'pas de déclaration de TVA (son régime)'");
    expect(cab).toContain('const sur = moisC ? L.filter(x => !x.sansTva && x.mois.has(moisC)');
  });

  it('le montant reçu se compare au prix TTC, pas au hors-taxes (CONS2-1)', () => {
    const r = lire('serveur/console/routes.ts');
    expect(r).toContain('netDUneOffre(societe, offre, per, prix, details.debut).net');
    expect(r).toContain('Object.assign(details, { prixHt: prix === null ? null : versTexte(prix, 3), prixTtc,');
    const f = lire('web/console/src/ecrans/Fiche.tsx');
    expect(f).toContain("prixM = ttc !== null ? millimesDe(ttc) : typeof details.prixHt === 'string' ? millimesDe(details.prixHt) : null;");
    expect(lire('web/console/src/textes.ts')).toContain("'console.ecran.geste.recu.sous_le_prix_ttc':");
  });
});
