// (1.390.187) Un mot de passe « évident » se refuse : la liste de mots déjà volés est surtout anglaise, et un mot courant
// français ou tunisien entouré de chiffres y échappait (la jauge disait « C'est bon » pour une suite de chiffres).
// La même fonction juge au serveur et pendant la frappe.
import { describe, expect, it } from 'vitest';
import { motDePasseEvident } from '../../commun/compte.ts';
import { verifierPolitique } from '../../serveur/mot-de-passe.ts';

const listeVide = { contient: () => false } as unknown as Parameters<typeof verifierPolitique>[1];

describe('(1.390.187) un mot de passe qui se devine trop vite est refusé', () => {
  it('suites, répétitions, rangées du clavier, mots courants entourés de chiffres', () => {
    for (const evident of ['1234567890', '9876543210', '0123456789', 'aaaaaaaaaa', '1212121212', 'abcabcabcabc',
      'azertyuiop', 'Azerty2026!', 'qsdfghjklm', 'motdepasse123', 'MotDePasse2026', 'Tunisie2026', '2026Tunisie!',
      'Bismillah123', 'Sfax-123456', 'Skanfact2026', 'Comptable2026', 'Ésperance1919']) {
      expect(motDePasseEvident(evident), evident).toBe(true);
    }
  });
  it('un vrai mot de passe passe : plusieurs mots, ou des lettres qui ne sont pas un mot courant', () => {
    for (const bon of ['Un-bon-mot-de-passe', 'cheval-agrafe-pile', 'Tunis et Sfax 2026', 'K7#pq9Lz!w', 'boulangerie-olive-78',
      '1234567892', 'azertyuiopxx9', 'motdepasse-de-nadia']) {
      expect(motDePasseEvident(bon), bon).toBe(false);
    }
  });
  it('le serveur refuse avec sa raison, après la longueur et la liste volée', () => {
    const r = verifierPolitique('Tunisie2026', listeVide);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toContain('se devine trop vite');
    // La longueur passe d'abord : un mot court garde sa raison.
    expect(JSON.stringify(verifierPolitique('123456', listeVide))).toContain('au moins');
    expect(verifierPolitique('cheval-agrafe-pile', listeVide)).toEqual({ ok: true });
  });
});
