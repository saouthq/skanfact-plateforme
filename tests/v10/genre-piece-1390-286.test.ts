// (1.390.286, essai A, janvier 2029) Une facture envoyée par la gérante en réponse à une demande qui parlait de « relevés »
// s'étiquetait « relevé » dans les pièces reçues du cabinet (le mot de la DEMANDE l'emportait), et n'avait plus d'issue :
// « Importer dans Banque » pour une facture STEG. Le nom du fichier passe d'abord ; la demande ne décide que s'il ne dit rien.
// La règle est lue dans le code de l'écran tel qu'il est servi, et exécutée.

import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

type Piece = { fichier: { nom: string }; demande?: string; achat?: boolean; vente?: boolean };
const code = lireEcran('v10/cabinet/app.js');
const regle = /\n {2}const genreDuTexte = [\s\S]*?;\n/.exec(code)?.[0] ?? '';
const fonction = /\n {2}function genrePiece\(p\) \{[\s\S]*?\n {2}\}\n/.exec(code)?.[0] ?? '';
const genrePiece = new Function(`${regle}${fonction}; return genrePiece;`)() as (p: Piece) => string;

describe('l\'étiquette d\'une pièce reçue', () => {
  it('une facture envoyée en réponse à une demande de relevés reste une facture à saisir', () => {
    expect(regle).not.toBe('');
    expect(fonction).not.toBe('');
    const demande = 'Vos relevés bancaires de janvier et la facture STEG';
    expect(genrePiece({ fichier: { nom: 'facture-steg-janvier.pdf' }, demande })).toBe('achat');
    expect(genrePiece({ fichier: { nom: 'FAC-2029-014.pdf' }, demande })).toBe('achat');
    // Le fichier qui ne dit rien : la demande décide, comme avant.
    expect(genrePiece({ fichier: { nom: 'IMG_2034.jpg' }, demande })).toBe('releve');
    expect(genrePiece({ fichier: { nom: 'releve-biat-janvier.pdf' }, demande: 'La facture STEG' })).toBe('releve');
    expect(genrePiece({ fichier: { nom: 'ticket-z-12.jpg' } })).toBe('ticket');
    expect(genrePiece({ fichier: { nom: 'contrat-bail.pdf' } })).toBe('doc');
    expect(genrePiece({ fichier: { nom: 'scan.pdf' } })).toBe('achat');
    // Une pièce déjà rangée à un achat, ou jointe à une vente, garde son sort.
    expect(genrePiece({ fichier: { nom: 'releve.pdf' }, achat: true })).toBe('rangee');
    expect(genrePiece({ fichier: { nom: 'releve.pdf' }, vente: true })).toBe('doc');
  });
});
