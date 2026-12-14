// 1.390.118 — La revue indépendante du 30/11/2026 (V-15) : la pastille du retard dit la relance à envoyer.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

describe('1.390.118 — la pastille des relances', () => {
  // (essai « stock », 14/12/2026) « 40 j à envoyer : relance » se lisait mal : la pastille dit « Relance à envoyer ».
  it('« … à envoyer », par facture comme par client (V-15)', () => {
    const app = lireEcran('v10/app.js');
    expect(app.match(/>\$\{h\(C\.REMINDER_LABELS\[[xg]\.level\]\)\} à envoyer<\/span>/g)?.length).toBe(2);
  });
});
