// (1.390.196) Les restes de l'entrée et des premiers gestes, rejoués le 30/11 (issue 4) : la bulle « i » posée sur la case
// qu'elle explique (ENTREE-18), l'entrée du menu qui ouvre « Ton compte » sous deux autres noms (ENTREE-15), « Ce
// serveur n'envoie pas encore d'e-mails » redit quatre fois dans Ton compte (ENTREE-21), et le thème qu'on ne changeait
// que dans Paramètres › L'application (ENTREE-17). La visite qui attendait « C'est fait » après le choix du client
// (ENTREE-13) est jouée dans visites-en-ligne.test.ts.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { placerInfo } from '../../web/src/placer-info.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const boite = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width });
const couvre = (p: { left: number; top: number }, w: number, h: number, c: ReturnType<typeof boite>) =>
  p.left < c.right && p.left + w > c.left && p.top < c.bottom && p.top + h > c.top;

describe('(1.390.196) l\'entrée et les premiers gestes, finis', () => {
  it('la bulle « i » ne couvre jamais la case qu\'elle explique : à côté quand la place y est, sinon dessous', () => {
    // L'ordinateur : une case de 420 px au milieu d'un écran de 1440, la bulle de 340.
    const champ = boite(510, 300, 420, 70);
    const i = boite(640, 302, 15, 15);
    const cote = placerInfo(i, champ, 340, 120, 1440, 900);
    expect(cote.left).toBe(champ.right + 12);
    expect(couvre(cote, 340, 120, champ)).toBe(false);
    // Le téléphone : pas de place à côté, elle passe sous la case entière.
    const champTel = boite(16, 300, 358, 70);
    const tel = placerInfo(boite(120, 302, 15, 15), champTel, 340, 120, 390, 844);
    expect(tel.top).toBe(champTel.bottom + 8);
    expect(couvre(tel, 340, 120, champTel)).toBe(false);
    // Une case au bas de l'écran : au-dessus du « i ».
    const bas = placerInfo(boite(120, 760, 15, 15), boite(16, 758, 358, 70), 340, 120, 390, 844);
    expect(bas.top + 120).toBeLessThanOrEqual(760);
    // Toujours dans l'écran.
    expect(tel.left).toBeGreaterThanOrEqual(8);
    expect(tel.left + 340).toBeLessThanOrEqual(390 - 8 + 0.5);
    expect(sansCommentaires(lire('web/src/composants/Info.tsx'))).toMatch(/placerInfo\(bouton\.current\.getBoundingClientRect\(\), bouton\.current\.closest\('\.field'\)/);
  });
  it('l\'entrée du menu porte le nom de l\'onglet qu\'elle ouvre : « Ton compte », à l\'ordinateur et au téléphone', () => {
    const barre = sansCommentaires(lire('web/public/plateforme/barre.js'));
    expect(barre).not.toContain('Mon profil et ma sécurité');
    // (maquette des Réglages, 14/12/2026) L'onglet s'appelle « Compte » à l'entreprise, « Ton compte » au Cabinet : le menu
    // dit le nom de l'onglet qu'il ouvre, de chaque côté.
    const nom = /<span class="lib">\$\{auCabinet\(\) \? 'Ton compte' : 'Compte'\}/;
    expect(barre).toMatch(new RegExp(`data-moi="compte">[\\s\\S]{0,80}${nom.source}`));
    expect(barre).toMatch(new RegExp(`data-plus="compte">[\\s\\S]{0,80}${nom.source}`));
    expect(sansCommentaires(lire('modules/socle/ecrans/entreprise/app-1.js'))).toContain("['compte', 'Compte']");
    expect(sansCommentaires(lire('modules/socle/ecrans/cabinet/app-2.js'))).toContain("['compte', 'Ton compte']");
  });
  it('« Ce serveur n\'envoie pas encore d\'e-mails » se dit une fois dans le code de connexion', () => {
    const compte = lire('web/public/plateforme/compte.js');
    const dessin = compte.slice(compte.indexOf('const explication = c.codeExige'), compte.indexOf('el.innerHTML = `<div class="cpt">'));
    expect(dessin.length).toBeGreaterThan(1000);
    expect(dessin.match(/n\\'envoie pas encore d\\'e-mails/g)?.length).toBe(1);
  });
  it('le thème se change depuis le menu du compte, dans les deux applications, sans quitter la page', () => {
    const barre = sansCommentaires(lire('web/public/plateforme/barre.js'));
    expect(barre).toMatch(/data-moi="theme"/);
    // Le geste ne ferme pas le menu : il passe avant `fermer()`.
    const clic = barre.slice(barre.indexOf("const quoi = x.dataset.moi;"));
    expect(clic.indexOf("if (quoi === 'theme' && w.__theme)")).toBeLessThan(clic.indexOf('fermer();'));
    expect(clic.indexOf("if (quoi === 'theme' && w.__theme)")).toBeGreaterThan(-1);
    for (const f of ['modules/socle/ecrans/entreprise/app-1.js', 'modules/socle/ecrans/cabinet/app-1.js']) {
      const c = sansCommentaires(lire(f));
      expect(c, f).toMatch(/window\.__theme = \{\n\s+courant: /);
      expect(c, f).toMatch(/choisir: (async )?v => \{/);
    }
    // L'entreprise range le thème sur cet appareil, comme Paramètres › Apparence (COLLAB-21).
    const ent = sansCommentaires(lire('modules/socle/ecrans/entreprise/app-1.js'));
    expect(ent.slice(ent.indexOf('window.__theme = {'), ent.indexOf('window.__theme = {') + 400)).toContain("localStorage.setItem('skanfact.theme_perso', v)");
  });
});
