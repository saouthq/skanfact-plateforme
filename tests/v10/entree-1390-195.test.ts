// (1.390.195) Les restes de l'entrée, rejoués le 30/11 sur la 1.390.56 (issue 4) : la page qui sautait quand un refus
// paraît, la case du mot de passe qui gardait la frappe pendant « trop d'essais », « Besoin d'aide ? » qui ne se fermait pas
// à Échap, « Créer le compte » vide qui ne signalait que l'adresse, un mot de passe actuel vide compté comme un essai faux,
// les boutons de l'activation du code poussés sous le bord de la fenêtre, et « Continuer » qui changeait de place d'une
// étape de l'assistant à l'autre.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
// Le code, sans ses commentaires : un commentaire qui cite une règle ne doit pas satisfaire l'assertion.
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.195) l\'entrée ne saute plus et dit ce qui manque', () => {
  it('« trop d\'essais » vide la case du mot de passe, et c\'est elle qui dit pourquoi le bouton attend', () => {
    const c = sansCommentaires(lire('web/src/ecrans/Connexion.tsx'));
    expect(c).toMatch(/if \(r\.corps\.etat === 'refuse' \|\| r\.corps\.etat === 'attendre'\) \{ setMotDePasse\(''\); g\.refuser\(\{ \.\.\.refusDe\(r\), champ: 'motDePasse' \}\); \}/);
  });
  it('« Besoin d\'aide ? » se ferme à Échap et au clic à côté', () => {
    const c = sansCommentaires(lire('web/src/composants/Entree.tsx'));
    const aide = c.slice(c.indexOf('export function LienAide'), c.indexOf('export function PageDouble'));
    expect(aide).toMatch(/e\.key !== 'Escape'/);
    expect(aide).toMatch(/addEventListener\('keydown', fermer\)/);
    expect(aide).toMatch(/addEventListener\('pointerdown', fermer\)/);
    expect(aide).toMatch(/!porte\.current\.contains\(e\.target as Node\)\) setOuvert\(false\)/);
  });
  it('le haut du formulaire se fige après le premier dessin : un refus ne pousse plus que vers le bas', () => {
    const c = sansCommentaires(lire('web/src/composants/Entree.tsx'));
    const page = c.slice(c.indexOf('export function PageDouble'));
    expect(page).toMatch(/useLayoutEffect\(/);
    expect(page).toMatch(/getComputedStyle\(m\)\.alignItems !== 'center'/);
    expect(page).toMatch(/m\.style\.alignItems = 'flex-start'; m\.style\.paddingTop = /);
    expect(page).toMatch(/className="ent-cote-milieu" ref=\{milieu\}/);
  });
  it('« Créer le compte » vide signale chacune des trois cases avant l\'envoi', () => {
    const c = sansCommentaires(lire('web/src/ecrans/Inscription.tsx'));
    const envoyer = c.slice(c.indexOf('const envoyer'), c.indexOf("appeler('POST', '/inscription'"));
    for (const champ of ['nom', 'email', 'motDePasse']) expect(envoyer).toContain(`champ: '${champ}'`);
    expect(envoyer).toMatch(/if \(manque\.length\) \{ g\.refuserTous\(manque\); return; \}/);
    expect(lire('web/src/textes.ts')).toContain("'ecran.inscription.nom_manque'");
  });
  it('un mot de passe actuel vide n\'est pas un essai faux : il est refusé avant d\'être compté', () => {
    const c = sansCommentaires(lire('serveur/compte.ts'));
    const changer = c.slice(c.indexOf('export async function changerMotDePasse'));
    expect(changer.indexOf("if (!actuel) return { ok: false, motif: motif('compte.mot_de_passe_actuel_manque'), champ: 'actuel' };"))
      .toBeLessThan(changer.indexOf('motDePasseBon(ctx, email, actuel'));
    expect(changer.indexOf("if (!actuel)")).toBeGreaterThan(-1);
    expect(changer).toContain("if (!nouveau) return { ok: false, motif: motif('compte.mot_de_passe_nouveau_manque'), champ: 'nouveau' };");
    // Les deux autres preuves du mot de passe (une clé d'accès, une nouvelle adresse) suivent la même règle.
    expect(c.match(/if \(!motDePasse\) return \{ ok: false, motif: motif\('compte\.mot_de_passe_actuel_manque'\), champ: 'motDePasse' \};\n\s*if \(!await motDePasseBon/g)?.length).toBe(2);
    const textes = lire('textes/socle.ts');
    for (const k of ['compte.mot_de_passe_actuel_manque', 'compte.mot_de_passe_nouveau_manque']) expect(textes).toContain(`'${k}'`);
  });
  it('les boutons d\'une fenêtre du compte collent au bas, et le refus se lit au-dessus d\'eux', () => {
    const css = sansCommentaires(lire('web/public/plateforme/compte.css'));
    expect(css).toMatch(/\.modal > \.cpt-form:last-child > \.modal-actions \{ position: sticky; bottom: -26px;/);
    const js = lire('web/public/plateforme/compte.js');
    expect(js).not.toMatch(/<div class="modal-actions">[^\n]*<\/div>\n\s*<p class="small cpt-alerte" role="alert"><\/p>`/);
    const activer = js.slice(js.indexOf('function activer('));
    expect(activer.indexOf('<p class="small cpt-alerte" role="alert"></p>')).toBeLessThan(activer.indexOf('id="cpt-ok">Vérifier et activer'));
  });
  it('le pied de l\'assistant passe sous la scène entière, et « Continuer » garde son formulaire', () => {
    const js = sansCommentaires(lire('web/public/plateforme/assistant.js'));
    const dessiner = js.slice(js.indexOf('const dessiner = () =>'), js.indexOf('BRANCHER[id]();'));
    expect(dessiner).toMatch(/scene\.appendChild\(pied\)/);
    expect(dessiner).toMatch(/setAttribute\('form', formulaire\.id\)/);
  });
});
