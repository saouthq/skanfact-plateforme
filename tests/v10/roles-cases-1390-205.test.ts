// (1.390.205) COLLAB-31 : dans « Les rôles de … », les cases à cocher mesuraient 14 px (la taille du navigateur) ; elles
// passent à 18 px, comme la cible qu'un doigt vise, la ligne entière restant cliquable.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

describe('(1.390.205) les cases des rôles se visent', () => {
  it('une case de rôle fait 18 px et garde sa taille quand la phrase passe sur deux lignes', () => {
    const css = sansCommentaires(lireEcran('plateforme/equipe.css'));
    const regle = css.match(/\.eqp-case input \{[^}]*\}/)?.[0] ?? '';
    expect(regle).toContain('flex: none;');
    expect(regle).toMatch(/width: 18px; height: 18px;/);
  });
});
