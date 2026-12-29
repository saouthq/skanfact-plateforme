// (1.390.422) Une pièce sans échéance. L'e-mail d'une facture disait « à régler avant le . », celui d'un devis « valable jusqu'au . »,
// et la pièce imprimée portait « À régler avant le » sans date. Sans date, la proposition se tait ; au jour même, c'est « à réception ».

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  emailFor: (kind: string, doc: Obj, client: Obj, company: Obj, extra: Obj, data: Obj) => { subject: string; body: string };
  documentHtml: (doc: Obj, client: Obj, company: Obj, o: Obj) => string;
};
const societe = { name: 'Pâtisserie Amira', currency: 'DT', stampFee: 1, defaultLang: 'fr' };
const client = { id: 'c1', name: 'Hôtel Mouradi Gammarth', email: 'compta@exemple.tn' };
const piece = (type: string, dueDate: string, lang = 'fr') => ({
  id: 'f1', type, number: 'P-2026-014', status: 'envoyée', clientId: 'c1', date: '2026-08-01', dueDate, lang, subject: 'Buffet du 15 août',
  lines: [{ label: 'Buffet', qty: 1, unitPrice: 1000, vatRate: 0 }], applyStamp: false, payments: [], reminders: [],
});
const mail = (kind: string, d: Obj, co: Obj = societe) => C.emailFor(kind, d, client, co, {}, { documents: [d], clients: [client], accounts: [], movements: [] }).body.replace(/[\u202f\u00a0]/g, ' ');
const imprime = (d: Obj, co: Obj = societe) => C.documentHtml(d, client, co, {}).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/\s+/g, ' ');

describe('une pièce sans échéance', () => {
  it('l\'e-mail d\'une facture : la date, « à réception » le jour même, rien quand il n\'y en a pas', () => {
    expect(mail('facture', piece('facture', '2026-08-31'))).toContain('d\'un montant net à payer de 1 000,000 DT, à régler avant le 31/08/2026.\n\nMerci');
    expect(mail('facture', piece('facture', '2026-08-01'))).toContain('d\'un montant net à payer de 1 000,000 DT, à régler à réception.\n\nMerci');
    expect(mail('facture', piece('facture', ''))).toContain('d\'un montant net à payer de 1 000,000 DT.\n\nMerci');
    expect(['2026-08-31', '2026-08-01', ''].map((e) => /for 1,000\.000 [A-Z]+([^.]*)\./.exec(mail('facture', piece('facture', e, 'en')))?.[1]))
      .toEqual([', due by 31 August 2026', ', payable on receipt', '']);
    // Une note d'honoraires a son propre modèle : la même règle.
    expect(mail('facture', piece('facture', ''), { ...societe, activity: 'juridique' })).toMatch(/note d'honoraires P-2026-014, d'un montant net à payer de 1 000,000 DT\.\n\nMerci/);
  });

  it('l\'e-mail d\'un devis sans validité ne la promet pas ; avec elle, rien ne change', () => {
    expect(mail('devis', piece('devis', '2026-08-31'))).toContain('concernant : Buffet du 15 août.\nIl est valable jusqu\'au 31/08/2026.\n\nNous restons');
    expect(mail('devis', piece('devis', ''))).toContain('concernant : Buffet du 15 août.\n\nNous restons');
    expect(mail('devisModifie', piece('devis', ''))).toContain('Elle remplace celle que nous vous avions envoyée.\n\nNous restons');
    expect(mail('devis', piece('devis', '', 'en'))).toContain('for: Buffet du 15 août.\n\nWe remain');
    expect(mail('devisModifie', piece('devis', '', 'en'))).toContain('It replaces the one we sent you.\n\nWe remain');
  });

  it('la pièce imprimée ne montre pas un cadre sans date', () => {
    expect(imprime(piece('facture', '2026-08-31'))).toContain('À régler avant le 31/08/2026');
    expect(imprime(piece('facture', '2026-08-01'))).toContain('À régler à réception');
    expect(imprime(piece('facture', ''))).not.toMatch(/À régler (avant|à réception)/);
    expect(imprime(piece('devis', '2026-08-31'))).toContain('Valable jusqu\'au 31/08/2026');
    expect(imprime(piece('devis', '2026-08-31'))).toContain('Conditions Devis valable jusqu\'au 31/08/2026.');
    expect(imprime(piece('devis', ''))).not.toMatch(/[Vv]alable jusqu|Conditions/);
    expect(imprime(piece('devis', ''), { ...societe, quoteTerms: 'Bon pour accord.' })).toMatch(/Conditions Bon pour accord\./);
  });
});
