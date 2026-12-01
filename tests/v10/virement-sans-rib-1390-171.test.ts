// 1.390.171 — La revue indépendante (V-9) : une facture émise sans RIB imprimait « Paiement par virement bancaire. » :
// le client lisait qu'il devait virer, sans savoir où. La phrase PROPOSÉE par défaut ne s'imprime plus tant que le RIB
// manque ; une phrase écrite par l'entreprise s'imprime toujours telle quelle.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Objet = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  documentHtml: (doc: Objet, client: Objet, company: Objet) => string;
  DEFAULT_COMPANY: { paymentTerms: string; paymentTermsEn: string };
};
const texte = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');
const facture = (lang: string) => ({ id: 'f1', type: 'facture', number: 'FAC-2026-003', status: 'envoyée', date: '2026-11-16', clientId: 'c1', currency: 'DT', lang,
  applyStamp: true, stampFee: 1, lines: [{ label: 'Conseil', qty: 1, unitPrice: 100, vatRate: 19 }] });
const societe = (o: Objet) => Object.assign({ name: 'Atelier', currency: 'DT', stampFee: 1, regimeTva: 'reel',
  paymentTerms: C.DEFAULT_COMPANY.paymentTerms, paymentTermsEn: C.DEFAULT_COMPANY.paymentTermsEn }, o);

describe('1.390.171 — « Paiement par virement » ne s\'imprime pas sans RIB', () => {
  it('sans RIB, la phrase proposée par défaut ne s\'imprime pas', () => {
    expect(texte(C.documentHtml(facture('fr'), { name: 'Client' }, societe({})))).not.toContain('Paiement par virement bancaire');
    expect(texte(C.documentHtml(facture('en'), { name: 'Client' }, societe({})))).not.toContain('Payment by bank transfer');
  });

  it('avec un RIB, elle s\'imprime, à côté du RIB', () => {
    const t = texte(C.documentHtml(facture('fr'), { name: 'Client' }, societe({ rib: '08 006 0123456789012 34', bank: 'BIAT' })));
    expect(t).toContain('Paiement par virement bancaire');
    expect(t).toContain('08 006 0123456789012 34');
  });

  it('une phrase écrite par l\'entreprise s\'imprime, même sans RIB', () => {
    const t = texte(C.documentHtml(facture('fr'), { name: 'Client' }, societe({ paymentTerms: 'Paiement en espèces au comptoir.' })));
    expect(t).toContain('Paiement en espèces au comptoir.');
  });
});
