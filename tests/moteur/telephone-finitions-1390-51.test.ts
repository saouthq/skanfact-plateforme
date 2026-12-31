// (1.390.51, issue 8 DIR-29) Petits défauts au téléphone : « Devise » à 13 px à côté d'une valeur à 16 px, l'échéance
// coupée à « 23/12/202 », la ligne Affaire du résumé sur trois lignes à trous, et « gardée sur cet ordinateur » lu sur
// un téléphone.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const lire = (f: string) => fs.readFileSync(path.join(import.meta.dirname, '../..', f), 'utf8');
const tel = lire('web/public/plateforme/telephone.css');
const app = lire('modules/socle/ecrans/entreprise/app-1.js') + lire('modules/achats/ecrans/entreprise/commandes.js');   // la commande gardée vit dans son écran depuis la 1.390.512
const blocTelephone = (() => { const i = tel.indexOf('@media (max-width: 760px) {', tel.indexOf('@media (max-width: 760px), (pointer: coarse)') + 10); return tel.slice(i, tel.indexOf('\n}\n', i)); })();

describe('les finitions du téléphone (1.390.51)', () => {
  it('une pastille écrit son libellé à la taille de sa valeur, et l\'échéance passe à la ligne', () => {
    expect(blocTelephone.length).toBeGreaterThan(1000);
    expect(blocTelephone).toContain('#view .puce-champ { font-size: 16px; }');
    expect(blocTelephone).toMatch(/#view \.ed-ech \{[^}]*height: auto;[^}]*white-space: normal;/);
  });
  it("la ligne Affaire garde l'affaire et son lien côte à côte", () => {
    expect(tel).toContain('#lp-affaire dd { display: flex; flex-wrap: wrap;');
  });
  it('une pièce gardée le dit « sur cet appareil », jamais « sur cet ordinateur »', () => {
    const gardes = app.split('\n').filter(l => /gardeTexte:|Gardé\$\{fem|Gardée sur cet/.test(l));
    expect(gardes.length).toBeGreaterThanOrEqual(5);
    for (const l of gardes) expect(l).not.toContain('sur cet ordinateur');
    expect(gardes.filter(l => l.includes('sur cet appareil')).length).toBeGreaterThanOrEqual(5);
  });
});
