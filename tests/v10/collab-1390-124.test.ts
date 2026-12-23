// 1.390.124 — La revue indépendante du 30/11/2026 (COLLAB-16, COLLAB-21, COLLAB-22) : ce qu'un rôle ne règle pas se dit
// avant le geste, et le thème choisi sur un appareil n'attend aucun « Enregistrer ».
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
const pont = lireEcran('plateforme/pont.js');

describe('1.390.124 — les réglages d\'un rôle qui ne règle pas l\'entreprise', () => {
  it('l\'assistant de démarrage se refuse avant d\'être parcouru, et ses boutons ne se montrent pas (COLLAB-22)', () => {
    const i = app.indexOf('async function rejouerAssistant() {');
    expect(i).toBeGreaterThan(-1);
    const debut = app.slice(i, app.indexOf('confirmDialog(', i));
    expect(debut).toMatch(/if \(!peutEcrireDossier\('company'\)\) return toast\(/);
    expect(app).toMatch(/\$\$\('#redo-setup'\)\.forEach\(b => \{ b\.onclick = rejouerAssistant; b\.hidden = !peutEcrireDossier\('company'\); \}\);/);
    // La palette ne le propose pas non plus.
    expect(app).toMatch(/\.\.\.\(peutEcrireDossier\('company'\) \? \[\['Revoir l\\'assistant de démarrage', \(\) => rejouerAssistant\(\)\]\] : \[\]\)/);
  });

  it('le thème ne marque pas les Paramètres « non enregistrés », et l\'écran dit qu\'il se garde (COLLAB-21)', () => {
    // (maquette des Réglages, 14/12/2026) Le thème se choisit par trois tuiles, des boutons : ils ne déclenchent ni
    // « input » ni « change » dans le formulaire, et leur geste ne marque pas la barre d'enregistrement.
    const i = app.indexOf("$$('[data-rg-theme]', rg).forEach(b => b.onclick = () => {");
    expect(i).toBeGreaterThan(-1);
    const bloc = app.slice(i, app.indexOf('});', i));
    expect(bloc).toContain("localStorage.setItem('skanfact.theme_perso'");
    expect(bloc).toContain('applyTheme();');
    expect(bloc).not.toMatch(/markSet|setDirty/);
    expect(app).toMatch(/<button type="button" class="tuile" role="radio" aria-checked="\$\{v === t\}" data-rg-theme=/);
    expect(app).not.toMatch(/il n'est gardé qu'une fois enregistré/);
    expect(app).toMatch(/il se garde ici, sans rien enregistrer/);
  });

  it('un rôle qui n\'est pas le propriétaire lit pourquoi il ne peut pas inviter le comptable, sans case à remplir (COLLAB-16)', () => {
    const i = pont.indexOf('async function dessinerMandat(el');
    const corps = pont.slice(i, pont.indexOf('id="mandat-email"', i));
    expect(corps).toMatch(/if \(!m && droitsLus && !proprio\) return poser\('<p class="small muted" id="mandat-pas-proprio">Le cabinet comptable se choisit par le propriétaire/);
  });
});
