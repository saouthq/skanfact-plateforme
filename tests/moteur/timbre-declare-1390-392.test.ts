// « Droit de timbre payé sur déclaration » (1.390.392 ; code des droits d'enregistrement et de timbre, art. 124 et 127 ;
// docs/facture-details.md) : la mention d'une société, sur une facture ou un avoir qui porte un timbre, et nulle part ailleurs.
// Ni le calcul, ni la pièce, ni le fichier El Fatoora n'en savent rien.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as { documentHtml: (d: Obj, c: Obj, s: Obj, o: Obj) => string; computeTotals: (d: Obj, s: Obj) => Obj };
const T = ecranDeLaPlateforme('teif.js') as { teifXml: (d: Obj, c: Obj, s: Obj) => { xml: string } };
const MENTION = 'Droit de timbre payé sur déclaration';
const societe: Obj = { name: 'Studio Kairos', formeJuridique: 'morale', matricule: '1234567A/A/M/000', address: '12 rue du Lac, Tunis', currency: 'DT', stampFee: 1 };
const client: Obj = { id: 'c1', name: 'Olive & Co', matricule: '7654321B/A/M/000', address: '3 rue de Marseille, 1000 Tunis' };
const facture: Obj = { id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', date: '2026-12-01', dueDate: '2026-12-31', clientId: 'c1', currency: 'DT', regimeTva: 'reel', applyStamp: true, stampFee: 1,
  withholdingRate: 0, discountRate: 0, calcul: 2, lines: [{ label: 'Site', description: '', qty: 1, unit: '', unitPrice: 100, vatRate: 19 }] };
const imprimer = (plus: Obj = {}, fiche: Obj = {}) => C.documentHtml({ ...facture, ...plus }, client, { ...societe, ...fiche }, {});
// Ce qui se lit sur la feuille, sans sa feuille de style.
const lisible = (html: string) => (html.split('<body>')[1] ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('1.390.392 : la mention du timbre payé sur déclaration', () => {
  it('une société l\'écrit sous la ligne du timbre, sur une facture et un avoir ; en anglais, avec sa traduction', () => {
    expect(lisible(imprimer())).toContain(`Timbre fiscal ${MENTION} 1,000`);
    expect(lisible(imprimer({ type: 'avoir', number: 'AVO-2026-001' }))).toContain(`Timbre fiscal ${MENTION} 1,000`);
    expect(lisible(imprimer({ lang: 'en' }))).toContain(`Stamp duty paid on declaration ${MENTION} 1.000`);
    // Sans forme dite, la raison sociale d'une société suffit (la règle du calendrier fiscal).
    expect(imprimer({}, { formeJuridique: '', name: 'Studio Kairos SUARL' })).toContain(MENTION);
  });

  it('rien en nom propre, sans forme dite, ni pour une société de personnes', () => {
    for (const fiche of [{ formeJuridique: 'physique' }, { formeJuridique: 'physique', name: 'Kairos SARL' }, { formeJuridique: '' }, { name: 'Ben Salah et fils SNC' }, { formeJuridique: '', name: 'GIE des potiers' }]) {
      expect(imprimer({}, fiche), JSON.stringify(fiche)).not.toContain(MENTION);
    }
  });

  // (1.390.396, relecture) « S.N.C. » donnait la mention que « SNC » ne donnait pas.
  it('une société de personnes ou un GIE, avec ou sans points, ou en toutes lettres', () => {
    for (const name of ['Ben Salah et fils S.N.C.', 'S.N.C Ben Salah', 'Ben Salah S.C.S', 'S.C.S., Ben Salah', 'Ben Salah (S.N.C.)', 'S. N. C. Ben Salah', 'G.I.E. des potiers', 'GIE des potiers', 'Groupement d\'intérêt économique des potiers',
      'GROUPEMENT D’INTERET ECONOMIQUE DES POTIERS', 'Ben Salah, société en nom collectif', 'Ben Salah société en commandite simple']) {
      for (const formeJuridique of ['morale', '']) expect(imprimer({}, { name, formeJuridique }), `${name} · ${formeJuridique}`).not.toContain(MENTION);
    }
    // Une société de capitaux la garde, un sigle pris dans un mot ne trompe personne, et sa forme dite suffit.
    for (const [name, formeJuridique] of [['Kairos S.A.R.L.', ''], ['Kairos S.U.A.R.L', ''], ['Kairos S.A.', ''], ['Kairos SCA', ''], ['Encens et Cie', 'morale'], ['Magie des potiers', 'morale'], ['S.C.S.I. Informatique', 'morale']]) {
      expect(imprimer({}, { name, formeJuridique }), `${name} · ${formeJuridique}`).toContain(MENTION);
    }
  });

  it('rien sans timbre, ni sur un devis, une proforma, un bon, une commande, un contrat ou un ticket', () => {
    for (const plus of [{ applyStamp: false }, { stampFee: 0 }, { export: true }, { type: 'avoir', applyStamp: false }, { type: 'devis' }, { type: 'proforma', applyStamp: true }, { type: 'livraison', hidePrices: false },
      { type: 'commande' }, { type: 'contrat' }, { ticket: { no: 7 } }]) {
      expect(imprimer(plus), JSON.stringify(plus)).not.toContain(MENTION);
      // Ni la mise en page qui lui fait sa place.
      expect(imprimer(plus), JSON.stringify(plus)).not.toContain('declare');
    }
    // La proforma ci-dessus porte bien un timbre : c'est son type qui l'écarte, pas son montant.
    expect(lisible(imprimer({ type: 'proforma', applyStamp: true }))).toContain('Timbre fiscal 1,000');
  });

  it('l\'autorisation s\'ajoute quand elle est remplie, telle qu\'on l\'a tapée, sans redire « n° »', () => {
    for (const autorisationTimbre of ['1234 du 12/03/2024', ' n° 1234 du 12/03/2024 ', 'N°1234 du 12/03/2024']) {
      expect(lisible(imprimer({}, { autorisationTimbre }))).toContain(`${MENTION}, autorisation n° 1234 du 12/03/2024 1,000`);
    }
    expect(imprimer({}, { autorisationTimbre: '  ' })).not.toContain('autorisation');
    expect(imprimer({}, { autorisationTimbre: '<b>7</b>' })).toContain('n° &lt;b&gt;7&lt;/b&gt;');
  });

  it('ni le montant, ni la pièce, ni le fichier El Fatoora ne bougent', () => {
    const nomPropre = { ...societe, formeJuridique: 'physique' }, declaree = { ...societe, autorisationTimbre: '1234 du 12/03/2024' };
    const avant = JSON.stringify(facture);
    expect(C.documentHtml(facture, client, declaree, {})).toContain(MENTION);
    expect(JSON.stringify(facture)).toBe(avant);
    expect(C.computeTotals(facture, declaree)).toEqual(C.computeTotals(facture, nomPropre));
    expect(T.teifXml(facture, client, declaree).xml).toBe(T.teifXml(facture, client, nomPropre).xml);
    // En nom propre, la feuille est celle d'avant, au caractère près : ni classe ni style de plus.
    expect(C.documentHtml(facture, client, nomPropre, {})).not.toContain('declare');
  });
});
