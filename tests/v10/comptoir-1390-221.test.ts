// 1.390.221 — L'essai du grossiste de Sfax (docs/essai-semaine.md, essai C, 12/12/2026) : chaque vente au comptoir
// demandait « Émettre quand même », parce que la facture imprimait la phrase par défaut « Paiement par virement
// bancaire. » sans RIB. Un métier qui encaisse sur place prend une phrase de comptoir ; une phrase écrite se garde.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Co = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as { DEFAULT_COMPANY: Co };
const OB = ecranDeLaPlateforme('onboarding.js') as { applySetup: (data: { company: Co; catalog: unknown[] }, a: Co) => unknown };
const neuve = () => ({ company: { ...C.DEFAULT_COMPANY }, catalog: [] as unknown[] });

describe('1.390.221 — la phrase de paiement d\'un métier qui encaisse sur place', () => {
  it('un commerce ne garde pas « Paiement par virement bancaire. » ; un conseil, si ; une phrase écrite, toujours', () => {
    const commerce = neuve();
    OB.applySetup(commerce, { name: 'Quincaillerie Ennour', activity: 'commerce' });
    expect([commerce.company.paymentTerms, commerce.company.paymentTermsEn]).toEqual(['Paiement en espèces ou par chèque.', 'Payment in cash or by cheque.']);
    const conseil = neuve();
    OB.applySetup(conseil, { name: 'Bureau d\'études', activity: 'conseil' });
    expect(conseil.company.paymentTerms).toBe(C.DEFAULT_COMPANY.paymentTerms);
    const ecrite = neuve();
    ecrite.company.paymentTerms = 'Paiement par traite à 60 jours.';
    OB.applySetup(ecrite, { name: 'Quincaillerie Ennour', activity: 'commerce' });
    expect(ecrite.company.paymentTerms).toBe('Paiement par traite à 60 jours.');
  });
});
