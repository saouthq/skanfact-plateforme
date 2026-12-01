// 1.390.124 — La revue indépendante du 30/11/2026 (COLLAB-16, COLLAB-21, COLLAB-22) : ce qu'un rôle ne règle pas se dit
// avant le geste, et le thème choisi sur un appareil n'attend aucun « Enregistrer ».
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');
const pont = lireEcran('plateforme/pont.js');

describe('1.390.124 — les réglages d\'un rôle qui ne règle pas l\'entreprise', () => {
  it('l\'assistant de démarrage se refuse avant d\'être parcouru, et ses boutons ne se montrent pas (COLLAB-22)', () => {
    const i = app.indexOf('async function rejouerAssistant() {');
    expect(i).toBeGreaterThan(-1);
    const debut = app.slice(i, app.indexOf('confirmDialog(', i));
    expect(debut).toMatch(/if \(!peutEcrireDossier\('company'\)\) return toast\(/);
    expect(app).toMatch(/\$\$\('#redo-setup, #redo-setup-2'\)\.forEach\(b => \{ b\.onclick = rejouerAssistant; b\.hidden = !peutEcrireDossier\('company'\); \}\);/);
    // La palette ne le propose pas non plus.
    expect(app).toMatch(/\.\.\.\(peutEcrireDossier\('company'\) \? \[\['Revoir l\\'assistant de démarrage', \(\) => rejouerAssistant\(\)\]\] : \[\]\)/);
  });

  it('le thème ne marque pas les Paramètres « non enregistrés », et l\'écran dit qu\'il se garde (COLLAB-21)', () => {
    const i = app.indexOf("const themeSel = $('#set-theme');");
    const bloc = app.slice(i, app.indexOf('applyTheme();', i));
    expect(bloc).toMatch(/themeSel\.oninput = e => e\.stopPropagation\(\); themeSel\.onchange = e => \{\s*e\.stopPropagation\(\);/);
    expect(app).not.toMatch(/il n'est gardé qu'une fois enregistré/);
    expect(app).toMatch(/se garde sur cet appareil, sans rien enregistrer/);
  });

  it('un rôle qui n\'est pas le propriétaire lit pourquoi il ne peut pas inviter le comptable, sans case à remplir (COLLAB-16)', () => {
    const i = pont.indexOf('async function dessinerMandat(el');
    const corps = pont.slice(i, pont.indexOf('id="mandat-email"', i));
    expect(corps).toMatch(/if \(!m && droitsLus && !proprio\) return poser\('<p class="small muted" id="mandat-pas-proprio">Le cabinet comptable se choisit par le propriétaire/);
  });
});
