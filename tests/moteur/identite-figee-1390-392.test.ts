// L'identité d'une pièce émise (1.390.392, Y28 ; docs/facture-details.md) : une facture ou un avoir se réimprime avec le nom,
// l'adresse, le téléphone, la banque, le slogan et les conditions du jour de son émission, pas avec ceux d'aujourd'hui. Un seul
// point de lecture (`documentHtml`) : ce qui l'appelle (PDF, e-mail, espace du client, lien du comptable) n'a rien à savoir.

import { describe, expect, it } from 'vitest';
import { CHAMPS_CLIENT, CHAMPS_SOCIETE } from '../../serveur/ventes/espace.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Identite = { entiere?: boolean; societe?: Obj; client?: Obj };
const C = ecranDeLaPlateforme('core.js') as {
  documentHtml: (d: Obj, c: Obj | null, s: Obj, o: Obj) => string; identiteALEmission: (c: Obj | null, s: Obj) => Identite; convertDoc: (d: Obj, type: string, s: Obj, jour: string, c: Obj) => Obj;
  identiteDeLaPiece: (d: Obj, c: Obj | null, s: Obj, combler?: boolean) => { client: Obj; company: Obj };
};

const societe: Obj = {
  name: 'Studio Kairos', formeJuridique: 'morale', matricule: '1234567A/A/M/000', rc: 'B0123452024', capital: '20 000 DT', address: '12 rue du Lac\n1053 Tunis', phone: '71 000 111', email: 'bonjour@kairos.tn',
  website: 'kairos.tn', bank: 'BIAT', rib: '08001000000001234538', bic: 'BIATTNTT', tagline: 'Des sites qui vendent', taglineEn: 'Websites that sell', footer: 'Merci de votre confiance', footerEn: 'Thank you for your trust',
  paymentTerms: 'Paiement par virement', paymentTermsEn: 'Payment by bank transfer', activity: 'services', taxRegime: 'reel', currency: 'DT', defaultLang: 'fr', autorisationTimbre: '12 du 02/01/2026', stampFee: 1,
  logo: 'data:image/png;base64,iVBORw0KGgo=', primaryColor: '#123456',
};
const client: Obj = { id: 'c1', name: 'Lunara Café', matricule: '7654321B/A/M/000', contact: 'Selma Haddad', email: 'selma@lunara.tn', phone: '98 111 222', address: '3 rue de Marseille', city: '1000 Tunis', country: 'Tunisie', currency: 'DT' };
// Le lendemain : tout ce qui s'écrit a changé, des deux côtés ; l'allure aussi.
const societeDuJour: Obj = {
  name: 'Kairos & Associés', formeJuridique: 'physique', matricule: '9999999Z/B/M/000', rc: 'B9999', capital: '99 000 DT', address: '1 avenue Neuve\n4000 Sousse', phone: '73 999 999', email: 'neuf@associes.tn',
  website: 'associes.tn', bank: 'Attijari', rib: '04999000000009999999', bic: 'BSTUTNTT', tagline: 'Nouveau slogan', taglineEn: 'New tagline', footer: 'Nouveau pied', footerEn: 'New footer',
  paymentTerms: 'Paiement comptant', paymentTermsEn: 'Cash only', activity: 'juridique', taxRegime: 'forfaitaire', currency: 'EUR', defaultLang: 'en', autorisationTimbre: '99 du 09/09/2026', stampFee: 1,
  logo: 'data:image/png;base64,AAAA', primaryColor: '#654321',
};
const clientDuJour: Obj = { id: 'c1', name: 'Lunara International', matricule: '5555555E/A/M/000', contact: 'Un autre nom', email: 'neuf@lunara.com', phone: '20 000 000', address: '9 rue Neuve', city: 'Sfax', country: 'France', currency: 'EUR' };

const facture: Obj = { id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', date: '2026-12-01', dueDate: '2026-12-31', clientId: 'c1', currency: 'DT', regimeTva: 'reel', applyStamp: true, stampFee: 1,
  withholdingRate: 0, discountRate: 0, calcul: 2, lines: [{ label: 'Site vitrine', description: '', qty: 1, unit: '', unitPrice: 1000, vatRate: 19 }] };
const identite = C.identiteALEmission(client, societe) as Obj;
const lisible = (html: string) => (html.split('<body')[1] ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const dit = (d: Obj, c: Obj | null, s: Obj, o: Obj = {}) => lisible(C.documentHtml(d, c, s, o));

describe('1.390.392 : l\'identité d\'une pièce émise', () => {
  it('le même numéro réimprimé après un changement de fiche et de réglages est identique, au texte près', () => {
    const pieces: Obj[] = [facture, { ...facture, lang: 'en' }, { ...facture, currency: 'EUR', exchangeRate: 3.4 }, { ...facture, lang: undefined }, { ...facture, status: 'annulée' },
      { ...facture, type: 'avoir', number: 'AVO-2026-001', status: 'émis', creditOfNumber: 'FAC-2026-001', creditReason: 'Remise' }];
    for (const p of pieces) {
      const lejour = dit(p, client, societe);
      const qui = `${String(p.type)} ${String(p.lang)} ${String(p.currency)}`;
      expect(lejour, qui).toContain('3 rue de Marseille');
      expect(dit({ ...p, identite }, clientDuJour, societeDuJour), qui).toBe(lejour);
      // Le jour même, l'identité ne change pas un mot ; et sans elle, l'essai ci-dessus mesurerait le vide.
      expect(dit({ ...p, identite }, client, societe), qui).toBe(lejour);
      expect(dit(p, clientDuJour, societeDuJour), qui).not.toBe(lejour);
    }
    // Le client retiré de la liste depuis : sa facture garde son nom.
    expect(dit({ ...facture, identite }, null, societeDuJour)).toBe(dit(facture, client, societe));
  });

  it('l\'allure et le tampon suivent le jour', () => {
    const neuve = C.documentHtml({ ...facture, identite }, clientDuJour, societeDuJour, { stampText: 'Payée' });
    expect(neuve).toContain('data:image/png;base64,AAAA');
    expect(neuve).toContain('#654321');
    expect(lisible(neuve)).toContain('Payée');
    // Ni le logo ni les couleurs ne se recopient dans chaque pièce.
    expect(JSON.stringify(identite)).not.toMatch(/base64|#123456/);
  });

  it('une case vide à l\'émission reste vide ; une pièce d\'avant la version ne tient que ce que sa copie savait', () => {
    const sansTel = C.identiteALEmission({ ...client, phone: '', contact: '  ' }, { ...societe, phone: undefined, tagline: '' }) as Obj;
    expect(sansTel).toMatchObject({ entiere: true });
    const relue = dit({ ...facture, identite: sansTel }, clientDuJour, societeDuJour);
    for (const absent of ['20 000 000', 'Un autre nom', '73 999 999', 'Nouveau slogan']) expect(relue).not.toContain(absent);
    // D'avant : le nom, le matricule et l'adresse que la pièce scellée a gardés ; le reste suit la fiche du jour, comme avant.
    const ancienne = dit({ ...facture, lang: 'fr', identite: { societe: { name: 'Studio Kairos', matricule: '1234567A/A/M/000' }, client: { name: 'Lunara Café', adresseFigee: '3 rue de Marseille\n1000 Tunis' } } }, clientDuJour, societeDuJour);
    for (const x of ['Studio Kairos', 'Lunara Café', '3 rue de Marseille 1000 Tunis', '73 999 999', 'Nouveau slogan', '20 000 000']) expect(ancienne).toContain(x);
    for (const x of ['Kairos & Associés', 'Kairos &amp; Associés', 'Lunara International', '9 rue Neuve']) expect(ancienne).not.toContain(x);
  });

  it('un brouillon, un devis, une proforma et une pièce tirée d\'une autre lisent les fiches du jour', () => {
    for (const plus of [{ status: 'brouillon' }, { number: '', status: 'brouillon' }, { type: 'devis', status: 'envoyé' }, { type: 'proforma' }, { type: 'livraison' }]) {
      const p = { ...facture, ...plus };
      expect(dit({ ...p, identite }, clientDuJour, societeDuJour), JSON.stringify(plus)).toBe(dit(p, clientDuJour, societeDuJour));
    }
    expect(C.convertDoc({ ...facture, identite }, 'livraison', societeDuJour, '2026-12-20', clientDuJour)).not.toHaveProperty('identite');
    // Une facture de passage : le nom tapé est sur elle, l'identité ne porte que l'entreprise.
    expect(C.identiteALEmission(null, societe)).not.toHaveProperty('client');
    const passage = { ...facture, clientId: '', passage: { nom: 'Mme Trabelsi', matricule: '' } };
    expect(dit({ ...passage, identite: C.identiteALEmission(null, societe) }, null, societeDuJour)).toBe(dit(passage, null, societe));
  });

  it('le fichier El Fatoora fait après coup lit la même identité, complétée de ce qui manquait à l\'émission', () => {
    const sansMatricule = C.identiteALEmission({ ...client, matricule: '' }, societe) as Obj;
    const { client: cl, company: co } = C.identiteDeLaPiece({ ...facture, identite: sansMatricule }, clientDuJour, societeDuJour, true);
    expect([cl.name, cl.matricule, co.name, co.matricule]).toEqual(['Lunara Café', '5555555E/A/M/000', 'Studio Kairos', '1234567A/A/M/000']);
    // Un matricule mal écrit à l'émission, corrigé depuis : le fichier prend le bon ; celui d'un client étranger reste le sien.
    const avec = (matricule: string) => C.identiteDeLaPiece({ ...facture, identite: C.identiteALEmission({ ...client, matricule }, societe) as Obj }, clientDuJour, societeDuJour, true).client.matricule;
    expect([avec('765432'), avec('7654321B/A/M/000')]).toEqual(['5555555E/A/M/000', '7654321B/A/M/000']);
    expect(C.identiteDeLaPiece({ ...facture, identite: C.identiteALEmission({ ...client, matricule: 'DE123456789' }, societe) as Obj }, { ...clientDuJour, matricule: 'DE999999999' }, societeDuJour, true).client.matricule).toBe('DE123456789');
    // Imprimée, elle ne se complète pas.
    expect(dit({ ...facture, identite: sansMatricule }, clientDuJour, societeDuJour)).not.toContain('5555555');
  });

  it('chaque champ qu\'une pièce imprime est figé à l\'émission, ou dit ici pourquoi il suit le jour', () => {
    const toutes = C.identiteALEmission(Object.fromEntries(CHAMPS_CLIENT.map((k) => [k, 'x'])), Object.fromEntries(CHAMPS_SOCIETE.map((k) => [k, 'x'])));
    // L'allure (logo, cachet, couleurs, modèle, écriture, colonne des remises) ; les conditions d'un devis, qui n'est pas figé ; le
    // timbre, que la pièce porte déjà.
    const duJour = ['logo', 'stampImage', 'signatureImage', 'poseCachet', 'primaryColor', 'accentColor', 'modeleFacture', 'policeFacture', 'logoPosition', 'logoPorteNom', 'masquerColonneRemise', 'quoteTerms', 'quoteTermsEn', 'stampFee'];
    expect([...Object.keys(toutes.societe ?? {}), ...duJour].sort()).toEqual([...CHAMPS_SOCIETE].sort());
    // L'adresse, la ville et le pays se gardent comme ils se lisent (`adresseFigee`).
    expect(Object.keys(toutes.client ?? {}).sort()).toEqual([...CHAMPS_CLIENT.filter((k) => k !== 'address' && k !== 'city'), 'adresseFigee'].sort());
  });
});
