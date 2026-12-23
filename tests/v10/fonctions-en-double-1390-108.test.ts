// 1.390.108 — Aucun écran assemblé ne déclare deux fois la même fonction. Ce test LIT les fichiers assemblés sans les
// exécuter : une seconde déclaration qui casse aussi l'export ferait tomber le chargement d'un autre fichier de tests, et
// un fichier qui ne se charge pas ne fait tomber aucun test.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

describe('1.390.108 — une fonction, un nom', () => {
  it('aucun écran assemblé ne déclare deux fois la même fonction : la seconde écrase la première, sans un mot', () => {
    // « salairesAPayer » de la 1.390.103 (les salaires dus, pour l'Accueil) portait le nom de la fonction de la paie (les
    // bulletins d'un mois, avec leur RIB) : dans le fichier assemblé, la seconde déclaration gagnait, et « Payer les salaires »
    // recevait un objet au lieu d'une liste. Aucun lint ne le voit : les deux vivent dans deux fragments différents.
    for (const [f, auMoins] of [['v10/core.js', 200], ['v10/compta.js', 200], ['v10/app.js', 200], ['v10/cabinet/app.js', 200], ['v10/paie.js', 40]] as const) {
      const noms = [...lireEcran(f).matchAll(/^ {2}(?:async )?function (\w+)\s*\(/gm)].map((m) => m[1]);
      expect(noms.length, f).toBeGreaterThan(auMoins);
      expect(noms.filter((n, i) => noms.indexOf(n) !== i), f).toEqual([]);
    }
    expect(lireEcran('v10/app.js')).toContain('const salDus = C.salairesDus(data);');
  });
});
