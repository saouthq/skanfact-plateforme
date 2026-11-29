// (1.390.46, issue 8 DIR-19) Une embauche à 50 DT de brut s'enregistrait sans un mot du SMIG : la fiche du salarié
// donnait le net et le coût, rien d'autre. SkanFact n'a pas de réglage du SMIG (aucun seuil inventé) : la fiche le DIT
// sous le brut, comme le contrôle du mois au Cabinet.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.join(import.meta.dirname, '../../modules/personnel/ecrans/entreprise/paie.js'), 'utf8');
const i = src.indexOf("`<span class=\"small muted\">Sur ce brut");
const ligne = i < 0 ? '' : src.slice(i, src.indexOf('\n', i));

describe('la fiche du salarié dit que le SMIG n\'est pas réglé (1.390.46)', () => {
  it('sous le brut, une phrase invite à vérifier le SMIG, sans aucun seuil écrit', () => {
    expect(ligne.length).toBeGreaterThan(60);
    expect(ligne).toContain("Le SMIG n'est pas réglé dans SkanFact : vérifie que ce brut le respecte.");
    expect(ligne).not.toMatch(/SMIG[^.]*\d/);
  });
});
