// 1.390.113 — La revue indépendante du 30/11/2026 : l'absence qui refait le bulletin ouvert (SOCIAL-6), l'épicier et le
// boulanger qui vendent des articles (MET1-10), les questions d'un mandat arrêté (#26 N2), le module pendant une période
// payée d'avance (CONS2-4, testé sur la base dans tests/abonnement/facture-au-choix.test.ts).
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

describe('1.390.113 — quatre constats', () => {
  it('une absence refait le bulletin établi et encore ouvert de son mois ; un mois payé se dit « à régulariser » (SOCIAL-6)', () => {
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    expect(app).toContain('const refaitsLv = refaireBulletinsAbsence([l.employeeId, avantLv && avantLv.employeeId], [avantLv, l]);');
    expect(app).toContain('const refaitsDel = refaireBulletinsAbsence([l.employeeId], [l]);');
    expect(app).toContain("&& !p.paidDate && !p.valideLe && !C.isClosedDate(data, C.payslipDate(p))).forEach(p => {");
    expect(app).toContain("if (tenu) return t([`Son bulletin de ${MONTHS_LONG[m - 1]} ${y}`, tenu.paidDate ? 'déjà payé' : 'déjà arrêté']");
    expect(app).toContain('const brut = (bul && bul.computed && Number(bul.computed.gross)) || C.brutDuMois(emp, y, m)');
  });

  it('l\'épicier et le boulanger lisent « Articles » (MET1-10)', () => {
    expect(lireEcran('v10/app.js')).toContain("const METIERS_ARTICLES = ['commerce', 'gros', 'alimentation', 'boulangerie', 'restauration', 'artisanat'];");
  });

  it('un mandat arrêté : les questions se relisent sans « Répondre », et rien ne promet un lecteur (#26 N2)', () => {
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    expect(app).toContain('const arrete = !!messagerieVue && (!messagerieVue.cabinet || !!messagerieVue.cabinetQuitte);');
    expect(app).toContain("<td class=\"actions r nw\">${arrete ? '' : `<button");
    expect(app).toContain('Aucun cabinet ne suit plus ton dossier : ces questions restent ici pour mémoire');
  });
});
