// (1.390.52, issue 8 DIR-23) Plusieurs mots pour une même chose : « + Un salarié » sur L'équipe et « Embaucher »
// ailleurs dans la Paie ; « Ce qu'il pourra faire » pour « la personne » invitée ; « email » à côté de « e-mail » dans
// les textes visibles (le bouton dit « Relancer par e-mail », la visite citait « Relancer par email »).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const lire = (f: string) => fs.readFileSync(path.join(import.meta.dirname, '../..', f), 'utf8');
const sansCommentaires = (s: string) => s.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');

describe('un seul mot pour une même chose (1.390.52)', () => {
  it('la Paie dit « Embaucher » partout, jamais « Un salarié » sur un bouton', () => {
    const paie = sansCommentaires(lire('modules/personnel/ecrans/entreprise/paie.js'));
    expect(paie).toContain("salaries: ['new-emp', 'Embaucher'],");
    expect(paie).not.toMatch(/Un salarié<\/button>|\['new-emp', 'Un salarié'\]/);
  });
  it("l'invitation parle de « la personne » au féminin", () => {
    const eq = lire('web/public/plateforme/equipe.js');
    expect(eq).toContain("'Ce qu\\'elle pourra faire'");
    expect(eq).not.toContain("'Ce qu\\'il pourra faire'");
  });
  it('les textes visibles écrivent « e-mail », et la visite cite le bouton tel qu’il est écrit', () => {
    const visites = lire('modules/socle/visites/visites.js');
    expect(visites).not.toMatch(/Relancer par email/);
    expect(visites).toContain('« Relancer par e-mail »');
    expect(lire('modules/socle/ecrans/entreprise/relances.js')).toContain("label: attend ? 'Relancer quand même par e-mail' : 'Relancer par e-mail'");
    const textes = sansCommentaires(lire('modules/socle/ecrans/entreprise/app-1.js') + lire('modules/socle/ecrans/entreprise/app-2.js') + lire('modules/socle/aide/guide.js')
      // (maquette des Réglages, 14/12/2026) Les Réglages vivent dans leur propre fichier : leurs textes aussi.
      + lire('modules/socle/ecrans/entreprise/reglages.js')
      // (1.390.469) Les Relances aussi.
      + lire('modules/socle/ecrans/entreprise/relances.js'));
    for (const motif of [/Envoyer par email/, /Relancer par email/, /Envoi des emails/, /modèles? d'email/i, /comme un email/, /un email prêt/, /l'email de ce client/])
      expect(textes, String(motif)).not.toMatch(motif);
  });
});
