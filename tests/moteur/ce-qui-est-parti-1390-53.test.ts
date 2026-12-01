// (1.390.53, issue 8 DIR-4) La fenêtre d'envoi ne joint plus de PDF quand le lien de la pièce suffit ; mais le volet du
// devis disait ensuite « Ce que le client a reçu : le PDF et le lien pour le lire ». L'envoi retient ce qui est parti.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const app = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-1.js'), 'utf8');
const debut = app.indexOf('const ceQuiEstParti = (e) =>');
const corps = app.slice(debut, app.indexOf(';\n', debut) + 1);
const ceQuiEstParti = vm.runInNewContext(`${corps}; ceQuiEstParti`) as (e: { pdf?: boolean; lien?: boolean }) => string;

describe('le devis dit ce qui est vraiment parti (1.390.53)', () => {
  it('le lien seul, le PDF seul, les deux, ou un envoi d’avant qui ne le sait pas', () => {
    expect(corps.length).toBeGreaterThan(100);
    expect(ceQuiEstParti({ pdf: false, lien: true })).toBe('Le lien pour lire le devis');
    expect(ceQuiEstParti({ pdf: true, lien: false })).toBe('Le PDF du devis');
    expect(ceQuiEstParti({ pdf: true, lien: true })).toBe('Le PDF et le lien pour le lire');
    expect(ceQuiEstParti({})).toBe('Le devis par e-mail');
  });
  it("l'envoi noté retient le PDF et le lien, et le volet passe par ceQuiEstParti", () => {
    // (1.390.189) Une messagerie ouverte par le navigateur ne joint rien : l'envoi noté ne prétend plus de PDF.
    expect(app).toContain('kind, pdf: false, lien: !!(lien && v.lien) });');
    expect(app).toContain('`${ceQuiEstParti(dernier)}, le ${lfJm(dernier.date)}`');
    expect(app).not.toContain(': `Le PDF et le lien pour le lire, le ${lfJm(dernier.date)}`');
  });
});
