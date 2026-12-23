// L'adresse telle qu'elle s'imprime (1.390.388, Y1) : la case « Adresse », puis la ville et le pays de leurs cases, une seule
// fois. Une agence remplissait « Ville : 10969 Berlin » sur la fiche de son client ; aucune de ses pièces ne la disait. UNE
// fonction, lue par la pièce, le bon de commande, le relevé, le fichier El Fatoora et la fiche du serveur.

import { describe, expect, it } from 'vitest';
import { adresseImprimee as auServeur } from '../../serveur/v10/teif.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  adresseImprimee: (f: Obj) => string; documentHtml: (d: Obj, c: Obj, s: Obj, o: Obj) => string;
  planImport: (type: string, texte: string, data: Obj, societe: Obj, choix: Obj) => { lignes: { objet: Obj }[] };
};
const T = ecranDeLaPlateforme('teif.js') as { controleTeif: (d: Obj, c: Obj, s: Obj) => { remarques: { cible: string; message: string }[] }; teifXml: (d: Obj, c: Obj, s: Obj) => { xml: string } };
const societe = { name: 'Studio Kairos SUARL', matricule: '1234567A/A/M/000', address: '12 rue du Lac, Tunis', currency: 'DT', stampFee: 1 };
const facture = { id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', date: '2026-12-01', dueDate: '2026-12-31', clientId: 'c1', currency: 'DT', regimeTva: 'reel', applyStamp: true, stampFee: 1, withholdingRate: 0, discountRate: 0,
  lines: [{ label: 'Site', description: '', qty: 1, unit: '', unitPrice: 100, vatRate: 19 }] };

describe('1.390.388 : la ville et le pays s\'impriment', () => {
  it('l\'adresse, puis la ville et le pays, chacun une seule fois', () => {
    const cas: [Obj, string][] = [
      [{ address: 'Oranienstraße 12', city: '10969 Berlin', country: 'Allemagne' }, 'Oranienstraße 12\n10969 Berlin\nAllemagne'],
      [{ address: '8 rue de Marseille\n1000 Tunis', city: 'Tunis' }, '8 rue de Marseille\n1000 Tunis'],
      [{ address: '8 rue de Marseille, 1000 TUNIS', city: 'Tunis' }, '8 rue de Marseille, 1000 TUNIS'],
      [{ address: '8 rue de Marseille 1000 Tunis', city: 'Tunis' }, '8 rue de Marseille 1000 Tunis'],
      [{ address: 'Route de Béja - Bousalem', city: 'Bousalem' }, 'Route de Béja - Bousalem'],
      [{ address: 'Zone industrielle\nBÉJA', city: 'Beja' }, 'Zone industrielle\nBÉJA'],
      // Une rue qui porte le nom d'une ville ne dit pas la ville.
      [{ address: '12 avenue de Sfax', city: 'Sfax' }, '12 avenue de Sfax\nSfax'],
      [{ address: '1001 avenue de Paris', city: 'Paris' }, '1001 avenue de Paris\nParis'],
      // (1.390.391) La ville juste après le code postal, suivie de son quartier ou du pays, est déjà dite ; en mots entiers.
      [{ address: '12 rue X\n1002 Tunis Belvédère', city: 'Tunis' }, '12 rue X\n1002 Tunis Belvédère'],
      [{ address: 'Avenue Habib Bourguiba 1000 Tunis Tunisie', city: 'Tunis' }, 'Avenue Habib Bourguiba 1000 Tunis Tunisie'],
      [{ address: '3 rue Y\n4000 Soussette', city: 'Sousse' }, '3 rue Y\n4000 Soussette\nSousse'],
      // Ce que range l'import d'un tableur : le code postal au bout de l'adresse, la ville dans sa case.
      [{ address: '12 rue X\n1000', city: 'Tunis' }, '12 rue X\n1000 Tunis'],
      [{ address: '12 rue X\nF-69003', city: 'Lyon', country: 'France' }, '12 rue X\nF-69003 Lyon\nFrance'],
      [{ address: '12 rue Mercière, 69002', city: 'Lyon' }, '12 rue Mercière, 69002 Lyon'],
      // (1.390.392) La case « Ville » qui porte aussi le pays : chaque morceau se cherche à part, seul le nouveau s'ajoute.
      [{ address: 'Torstraße 1\n10119 Berlin\nGermany', city: '10119 Berlin, Germany' }, 'Torstraße 1\n10119 Berlin\nGermany'],
      [{ address: 'Torstraße 1, 10119 Berlin', city: 'Berlin, Germany' }, 'Torstraße 1, 10119 Berlin\nGermany'],
      [{ address: 'Torstraße 1', city: '10119 Berlin, Germany' }, 'Torstraße 1\n10119 Berlin, Germany'],
      [{ address: '12 rue X\nF-69003', city: 'Lyon, France', country: 'France' }, '12 rue X\nF-69003 Lyon, France'],
      // Le code postal que seule la case « Ville » connaît ne se perd pas.
      [{ address: 'Oranienstraße 12, Berlin', city: '10969 Berlin' }, 'Oranienstraße 12, Berlin\n10969 Berlin'],
      [{ address: '', city: 'Sfax' }, 'Sfax'], [{ address: '3 rue Y\nFrance', city: '', country: 'France' }, '3 rue Y\nFrance'],
      [{ address: '3 rue Y', country: 'Tunisie' }, '3 rue Y'], [{ city: 'تونس', address: 'نهج مرسيليا' }, 'نهج مرسيليا\nتونس'], [{}, ''],
    ];
    for (const [fiche, attendu] of cas) {
      expect(C.adresseImprimee(fiche)).toBe(attendu);
      expect(auServeur(fiche)).toBe(attendu);
    }
  });

  it('la pièce et le fichier El Fatoora la disent ; un client étranger attend le code de son pays', () => {
    const client = { id: 'c1', name: 'Nordwind Studio GmbH', matricule: '7654321B/A/M/000', address: 'Oranienstraße 12', city: '10969 Berlin', country: 'Allemagne' };
    const piece = C.documentHtml(facture, client, societe, {});
    expect(piece).toContain('<div class="addr">Oranienstraße 12<br>10969 Berlin<br>Allemagne</div>');
    // Un numéro d'une autre forme, chez un client d'un autre pays facturé en dinars : « N° fiscal », pas « MF / CIN ».
    expect(C.documentHtml(facture, { ...client, matricule: '552 100 554', country: 'France' }, societe, {})).toContain('N° fiscal 552 100 554');
    expect(T.teifXml(facture, client, societe).xml).toMatch(/Oranienstraße 12\s+10969 Berlin\s+Allemagne/);
    const remarques = (c: Obj) => T.controleTeif(facture, c, societe).remarques.map((x) => x.cible);
    expect(remarques(client)).toContain('client:country');
    expect(remarques({ ...client, country: '' })).not.toContain('client:country');
    // Une ville sans rue est une adresse.
    expect(remarques({ ...client, address: '', country: '' })).not.toContain('client:address');
    expect(remarques({ ...client, address: '', city: '', country: '' })).toContain('client:address');
  });

  it('un tableur de clients range la ville et le pays dans leurs cases, et la pièce les remet dans l\'ordre', () => {
    const plan = C.planImport('clients', 'Nom\tAdresse\tCode postal\tVille\tPays\nNordwind\tOranienstraße 12\t10969\tBerlin\tAllemagne\nAbid\t8 rue de Marseille\t1000\tTunis\tTunisie', { clients: [] }, societe, {});
    const [a, b] = plan.lignes.map((l) => l.objet);
    expect(a).toMatchObject({ name: 'Nordwind', address: 'Oranienstraße 12\n10969', city: 'Berlin', country: 'Allemagne' });
    expect([C.adresseImprimee(a ?? {}), C.adresseImprimee(b ?? {})]).toEqual(['Oranienstraße 12\n10969 Berlin\nAllemagne', '8 rue de Marseille\n1000 Tunis']);
  });
});
