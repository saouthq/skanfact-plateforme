// 1.390.99 — Un changement d'offre préparé pour plus tard ne ferme rien avant sa date (revue indépendante du 30/11/2026,
// NCONS-4). Une entreprise en essai jusqu'au 30/12, Essentiel payé d'avance du 31/12 : la direction prépare « le stock
// non compris dans Essentiel » à partir du 30/12. Le contenu du premier jour de la période payée (31/12) décidait DÈS
// AUJOURD'HUI : le stock se fermait chez elle le 30/11, et sa carte disait « déjà » ce que son haut annonçait « à partir du 30/12 ».
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Faits } from '../../serveur/abonnement/etat.ts';
import { jourDuContenu, modulesFermes } from '../../serveur/abonnement/offre.ts';

const depuis = (aPartirDu: string, jours: number) => ({ aPartirDu, jours: [jours] });
const faits = (x: Partial<Faits> = {}): Faits => ({
  connu: true, essaiJusquAu: '2026-12-30', payeJusquAu: '2027-12-30', offre: 'essentiel', periodicite: 'annuel',
  resilieLe: null, suspenduLe: null, offert: false, bacASable: false, tenuParCabinet: false, regles: { grace: [], relances: [] },
  contenu: { essentiel: { paie: [depuis('2020-01-01', 0)], compta: [depuis('2020-01-01', 0)], stock: [depuis('2020-01-01', 1), depuis('2026-12-30', 0)] } },
  ...x,
});

describe('1.390.99 — un changement préparé ne ferme rien avant sa date', () => {
  it('payé d\'avance pendant l\'essai : la paie et la comptabilité ferment (B6), le stock reste ouvert jusqu\'au premier jour de la période (NCONS-4)', () => {
    expect(jourDuContenu(faits(), '2026-11-30')).toBe('2026-11-30');
    expect(modulesFermes(faits(), '2026-11-30')).toEqual(['paie', 'compta']);
    // La période commence : le contenu de son premier jour décide, le stock se ferme.
    expect(modulesFermes(faits(), '2026-12-31')).toEqual(['paie', 'compta', 'stock']);
  });

  it('une période qui court garde le contenu de son premier jour : un changement au milieu ne ferme rien', () => {
    const f = faits({ essaiJusquAu: '2026-01-31', payeJusquAu: '2027-01-31' });
    expect(jourDuContenu(f, '2026-12-31')).toBe('2026-02-01');
    expect(modulesFermes(f, '2026-12-31')).toEqual(['paie', 'compta']);
  });

  it('la carte du client écrit sa liste « a, b et c », et la console ne dit « sauf acheté seul » que de ce qui s\'achète seul', () => {
    const carte = fs.readFileSync('web/public/plateforme/abonnement.js', 'utf8');
    const corps = carte.slice(carte.indexOf('const enListe ='), carte.indexOf('\n', carte.indexOf('const enListe =')));
    const enListe = new Function('MODULES', `${corps}; return enListe;`)({ paie: 'la paie', compta: 'la comptabilité complète', stock: 'le stock' });
    expect(enListe(['paie', 'compta', 'stock'])).toBe('la paie, la comptabilité complète et le stock');
    expect(enListe(['paie', 'compta'])).toBe('la paie et la comptabilité complète');
    expect(enListe(['stock'])).toBe('le stock');
    const reglages = fs.readFileSync('web/console/src/ecrans/Reglages.tsx', 'utf8');
    expect(reglages).toContain("MODULES_ACHETABLES.includes(quoi) ? 'perdent' : 'perdent_seul'");
    expect(fs.readFileSync('web/console/src/reglages.ts', 'utf8')).toMatch(/const MODULES_ACHETABLES: readonly QuoiContenu\[\] = \['paie', 'compta'\];/);
  });
});
