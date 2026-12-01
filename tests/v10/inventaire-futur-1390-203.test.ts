// (1.390.203) CABPAIE-23 : un inventaire « au 31/12/2026 » s'enregistrait le 30/11 sans un mot. Un compte daté d'un jour qui
// n'est pas encore passé n'a pas pu avoir lieu : la fenêtre demande avant d'enregistrer (elle ne refuse pas : un comptable
// peut préparer la fin d'exercice).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.203) un inventaire daté dans le futur', () => {
  it('se confirme avant d\'être enregistré, après le contrôle des lignes', () => {
    const c = sansCommentaires(lire('modules/socle/ecrans/cabinet/app-2.js'));
    const form = c.slice(c.indexOf('function inventaireForm('), c.indexOf('function inventaireForm(') + 12000);
    const clic = form.slice(form.indexOf("$('#ok', rootModal).onclick = async () => {"));
    const garde = clic.indexOf('inv.date > K.today()');
    expect(garde).toBeGreaterThan(-1);
    expect(clic.indexOf("if (!v.ok) return toast(v.motifs[0], 'error');")).toBeLessThan(garde);
    expect(garde).toBeLessThan(clic.indexOf('api.saveInventaire('));
    expect(clic.slice(garde, clic.indexOf('api.saveInventaire('))).toMatch(/!await confirmDialog\(`Cet inventaire est daté du \$\{fmtJour\(inv\.date\)\}/);
    expect(clic.slice(garde, clic.indexOf('api.saveInventaire('))).toContain("'Enregistrer quand même')) return;");
  });
});
