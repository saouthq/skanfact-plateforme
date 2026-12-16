// 1.390.118 — La revue indépendante du 30/11/2026 (V-15) : la pastille du retard dit la relance à envoyer.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

describe('1.390.118 — la pastille des relances', () => {
  // (essai « stock », 14/12/2026) « 40 j à envoyer : relance » se lisait mal : la pastille dit « Relance à envoyer ».
  it('« … à envoyer », par facture comme par client (V-15)', () => {
    const app = lireEcran('v10/app.js');
    // (1.390.316) Retournée vers la règle : CHAQUE pastille du ton (par facture, par client, factures d'avant SkanFact) dit
    // « à envoyer » ; il y en a au moins deux (par facture et par client).
    const pastilles = app.match(/<span class="level l\$\{[xg]\.level\}"[^>]*>\$\{h\(C\.REMINDER_LABELS\[[xg]\.level\]\)\}[^<]*<\/span>/g) ?? [];
    expect(pastilles.length).toBeGreaterThanOrEqual(2);
    expect(pastilles.filter((x) => !x.endsWith(' à envoyer</span>'))).toEqual([]);
  });
});
