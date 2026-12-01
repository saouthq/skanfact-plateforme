// 1.390.146 — La revue indépendante (ENTSOCLE-19) : « Créer › Dépense » ouvrait la pièce le curseur sur la page, dans aucun
// champ. Une pièce neuve qui s'ouvre sur son formulaire met le curseur là où l'on commence, comme une facture neuve.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');

describe('1.390.146 — le curseur d\'une dépense neuve', () => {
  it('une pièce neuve sans écran de choix pose le curseur après le dessin', () => {
    const i = app.indexOf('if (isNew && !attendChoix && !clos) setTimeout(() => {');
    expect(i).toBeGreaterThan(-1);
    const bloc = app.slice(i, app.indexOf('}, 0);', i));
    // Une dépense part sous « Dépenses diverses » : on dit d'abord ce qu'on a payé ; au doigt, pas de clavier imposé.
    expect(bloc).toMatch(/p\.supplierId \|\| p\.kind === 'depense' \? \(doigt \? null : \$\('#b-lines input\[data-k=label\]'\)\) : \$\('\[data-combo=supplierId\] \.combo-btn', head\)/);
    // On ne vole pas un curseur déjà posé, ni celui d'une fenêtre ouverte.
    expect(bloc).toMatch(/document\.activeElement && document\.activeElement !== document\.body\) \|\| \$\('#modal-root \.modal'\)/);
    expect(bloc).toMatch(/debut\.focus\(\{ preventScroll: true \}\)/);
  });
});
