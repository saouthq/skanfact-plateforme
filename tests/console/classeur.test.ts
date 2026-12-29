// Le classeur du comptable, fait dans le navigateur (1.390.477 ; web/console/src/classeur.ts, comptable.ts) : relu par le lecteur de l'import, comme le ferait un
// tableur. Un montant y est un nombre, un jour une date, un nom n'y casse rien ; ce qui manque reste une case vide.
import { describe, expect, it } from 'vitest';
import { lireClasseur } from '../../serveur/import/classeur.ts';
import { archive, fichiersDuClasseur, type Feuille } from '../../web/console/src/classeur.ts';
import { feuillesDuComptable, nomDuFichier, type Tables } from '../../web/console/src/comptable.ts';
import '../../web/console/src/textes.ts';

const relire = (f: readonly Feuille[]) => lireClasseur(Buffer.from(archive(fichiersDuClasseur(f)))).onglets.map((o) => ({ nom: o.nom, lignes: o.lignes.map((l) => l.cases.map((c) => `${c.ref} ${c.type} ${c.valeur}`)) }));
const vide: Tables = { pieces: [], reglements: [], impayes: [], abonnements: [], couts: [] };

describe('le classeur du comptable', () => {
  it('des nombres, des dates et des mots : chaque case garde ce qu\'elle est, une case sans valeur n\'existe pas', () => {
    const feuilles: Feuille[] = [{ nom: 'Factures', colonnes: [{ titre: 'Date', large: 12 }, { titre: 'Client', large: 30 }, { titre: 'Net', large: 14 }, { titre: 'Retard', large: 9 }],
      lignes: [[{ jour: '2026-12-29' }, 'Café « Le Patio » & fils <Tunis>', { montant: '-47.410' }, 4], [null, 'Sans date', { montant: '1234567.891' }, null]] }];
    expect(relire(feuilles)).toEqual([{ nom: 'Factures', lignes: [
      ['A1 texte Date', 'B1 texte Client', 'C1 texte Net', 'D1 texte Retard'],
      ['A2 date 2026-12-29', 'B2 texte Café « Le Patio » & fils <Tunis>', 'C2 nombre -47.41', 'D2 nombre 4'],
      ['B3 texte Sans date', 'C3 nombre 1234567.891']] }]);
    // Notre lecteur pardonne un « & » tout nu ; un tableur, lui, refuse le fichier entier.
    const xml = fichiersDuClasseur(feuilles).map((f) => f.texte).join('');
    expect(xml).toContain('Café « Le Patio » &amp; fils &lt;Tunis&gt;');
    expect(xml).not.toMatch(/&(?!(?:amp|lt|gt|quot);)/);
  });
  it('les jours tombent juste : un 29 février, un premier de l\'an, un 31 décembre', () => {
    const jours = ['2024-02-29', '2027-01-01', '2026-12-31', '1999-03-01'];
    expect(relire([{ nom: 'J', colonnes: [{ titre: 'Jour', large: 12 }], lignes: jours.map((j) => [{ jour: j }]) }])[0]?.lignes.slice(1).flat()).toEqual(jours.map((j, i) => `A${i + 2} date ${j}`));
  });
  it('au-delà de la vingt-sixième colonne, et un nom de feuille qu\'un tableur refuserait', () => {
    const f: Feuille = { nom: 'Reste dû : clients [2026] / tout ce qui attend', colonnes: Array.from({ length: 28 }, (_, i) => ({ titre: `c${i}`, large: 9 })), lignes: [] };
    const [lu] = relire([f]);
    expect(lu?.lignes[0]?.slice(-3)).toEqual(['Z1 texte c25', 'AA1 texte c26', 'AB1 texte c27']);
    expect(lu?.nom.length).toBeLessThanOrEqual(31);
    expect(lu?.nom).not.toMatch(/[[\]:*?/\\]/);
  });
  it('un caractère de contrôle collé dans un nom n\'empêche pas d\'ouvrir le fichier', () => {
    expect(relire([{ nom: 'N', colonnes: [{ titre: 'Client', large: 9 }], lignes: [[`Ate${String.fromCharCode(1)}lier`]] }])[0]?.lignes[1]).toEqual(['A2 texte Atelier']);
  });
  it('cinq feuilles, toujours : vides, elles gardent leurs titres ; hors taxes, TVA et timbre précèdent le net', () => {
    const lu = relire(feuillesDuComptable(vide));
    expect(lu.map((o) => o.nom)).toEqual(['Factures et avoirs', 'Règlements', 'Reste dû', 'Abonnements', 'Coûts']);
    expect(lu[0]?.lignes[0]?.map((c) => c.replace(/^\S+ texte /, ''))).toEqual(['Date', 'Numéro', 'Pièce', 'Client', 'Du', 'Au', 'Hors taxes', 'TVA', 'Timbre', 'Retenue', 'Net à payer', 'Avoirs', 'Réglé', 'Reste dû', 'Devise', 'Échéance', 'El Fatoora']);
    for (const o of lu) expect(o.lignes).toHaveLength(1);
  });
  it('chaque code du serveur a son mot : un moyen, un état, une pièce à la TTN', () => {
    const t: Tables = { ...vide,
      pieces: (['sans_fichier', 'a_signer', 'a_envoyer', 'deposee', 'acceptee', 'refusee'] as const).map((ttn, i) => ({ numero: `AV-${i}`, type: i ? 'facture' : 'avoir', date: '2026-12-01', client: 'Un', du: null, au: null, ht: '39.000', tva: '7.410', timbre: '1.000', retenue: '0.000', net: '47.410', avoirs: null, regle: null, reste: null,
        devise: 'TND', echeance: null, ttn })),
      reglements: ['konnect', 'virement', 'cheque', 'especes', 'traite', 'carte', 'en_ligne', 'un-moyen-inconnu'].map((moyen) => ({ date: '2026-12-01', client: 'Un', facture: null, moyen, reference: null, montant: '1.000', devise: 'TND', ailleurs: moyen === 'cheque' })),
      abonnements: ['actif', 'resilie', 'en_retard', 'lecture_seule', 'a_facturer'].map((etat) => ({ client: 'Un', cabinet: etat === 'a_facturer', offre: 'essentiel', periodicite: 'mensuel', etat, jusquAu: null, prochaineHt: null })),
      couts: [{ mois: '2026-12', libelle: 'Serveurs', dApres: 'Facture 118', montant: '1180.000' }] };
    const mots = relire(feuillesDuComptable(t)).map((o) => o.lignes.flat().join(' | '));
    expect(mots.join('\n')).not.toMatch(/undefined|console\.|a_signer|en_ligne|a_facturer/);
    expect(mots[0]).toContain('Avoir'); expect(mots[0]).toContain('Acceptée');
    expect(mots[1]).toContain('Facturé hors de SkanFact'); expect(mots[1]).toContain('Autre');
    expect(mots[3]).toContain('Dossiers d\'un cabinet'); expect(mots[3]).toContain('Lecture seule');
    expect(mots[4]).toMatch(/Décembre 2026 \| .*Serveurs .*nombre 1180/);
  });
  it('le nom du fichier dit ses mois', () => {
    expect([nomDuFichier('2026-12', '2026-12'), nomDuFichier('2026-10', '2026-12')]).toEqual(['skanfact-comptable-2026-12.xlsx', 'skanfact-comptable-2026-10-a-2026-12.xlsx']);
  });
});
