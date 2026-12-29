// (1.390.210) Les restes des contre-vérifications des issues 17 à 28 : le départ d'un salarié daté de son départ et le
// CDI qui ne « se renouvelle » pas (SOCIAL-8), la réserve du prorata (SOCIAL-2), la question « Compte 411 » qui garde
// son compte au cabinet (PONT-15), les mots d'une profession libérale (MET2-6), la FODEC d'une pièce figée et de
// l'imprimé (FISC-8), et la lecture des factures d'achat qui ne se demande plus sans le droit d'écrire un achat (ENT2-11).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.210) les restes des issues 17 à 28', () => {
  it('le certificat et le solde d\'un salarié parti se datent de son départ, tant qu\'on n\'a pas touché la date', () => {
    const c = sansCommentaires(lire('modules/personnel/ecrans/entreprise/paie.js'));
    const f = c.slice(c.indexOf('function hrDocForm('), c.indexOf('function hrDocForm(') + 12000);
    expect(f).toContain("const depart = e.endDate && e.endDate < C.today() ? e.endDate : '';");
    expect(f).toContain("const dateDuDoc = k => (['certificat', 'solde'].includes(k) && depart) || C.today();");
    expect(f).toMatch(/dateFieldHtml\(lbl\('Daté du', 'hr\.docDate'\), 'date', dateVue, \{\}\)/);
    expect(f).toMatch(/if \(!dateTouchee\) poserDateField\(\$\('#hf', root\), 'date', dateDuDoc\(b\.dataset\.hfKind\)\);/);
    expect(f).toMatch(/closest\('\.datefield'\)\) dateTouchee = true;/);
  });
  it('au Cabinet, seul un CDD « se renouvelle »', () => {
    const c = lire('modules/personnel/ecrans/cabinet/paie.js');
    const b = c.slice(c.indexOf('id="pa-cdd"'), c.indexOf('id="pa-cdd"') + 1200);
    expect(b).toContain("const cdd = fin.filter(x => x.contrat === 'cdd').length;");
    expect(b).toContain("'Préparer sa sortie'");
    expect(b).not.toMatch(/\.join\(' · '\)\}\. Le renouveler, ou préparer sa sortie/);
  });
  it('le contrôle du prorata garde sa réserve sur la méthode', () => {
    const c = lire('modules/personnel/ecrans/cabinet/paie.js');
    const l = c.slice(c.indexOf("ok('Entrées et sorties au prorata'"), c.indexOf("ok('Entrées et sorties au prorata'") + 400);
    // (1.390.385, N7) Une réserve à part, sans coche : elle ne se compte plus « juste ».
    expect(l).toContain("pasFait('La méthode du prorata', 'jours ouvrables, calendaires ou trentièmes : À VÉRIFIER\\u2060 avec le dossier')");
  });
  it('chez le client, une question « Compte 411 » ne montre pas le compte', () => {
    const msg = lireEcran('plateforme/messagerie.js');
    expect(msg).toContain('Réponse à la question${q.objet && !(entreprise && /^\\s*compte\\b/i.test(String(q.objet))) ?');
    // (1.390.459) L'onglet Cabinet ne tient plus de tableau de questions : il dit la première, sans son compte.
    const cab = sansCommentaires(lire('modules/socle/ecrans/entreprise/compta-cabinet.js'));
    expect(cab).toContain("const objet = q && !/^\\s*compte\\b/i.test(String(q.objet || '')) ? q.objet : ''");
    expect(cab).not.toMatch(/q\.compte|libelleCompte/);
    const a1 = lire('modules/socle/ecrans/entreprise/app-1.js');
    expect(a1).toContain("${h(q.objet && !/^\\s*compte\\b/i.test(String(q.objet)) ? q.objet + ' — ' : '')}");
  });
  it('une profession libérale lit « notes d\'honoraires » dans les filtres, l\'accueil et les premiers pas', () => {
    const a1 = sansCommentaires(lire('modules/socle/ecrans/entreprise/app-1.js'));
    expect(a1).toContain("const lesFactures = () => C.estLiberal(company()) ? 'Notes d\\'honoraires' : 'Factures';");
    expect(a1).not.toContain("['facture', 'Factures'], ['avoir', 'Avoirs']");
    expect(a1).toContain('Toutes les ${h(lesFactures().toLowerCase())}');
    expect(a1).not.toContain("${pl(ret.length, 'facture')}</span>");
    const pp = lireEcran('plateforme/premiers-pas.js');
    expect(pp).toContain("const piece = C.estLiberal(c) ? 'note d\\'honoraires' : 'facture';");
    expect(pp).toContain("titre: `Ta ${piece} à ton image`");
    expect(pp).not.toContain('sous chaque facture');
  });
  it('la FODEC se lit sur une pièce figée et sur l\'imprimé, ligne par ligne', () => {
    const a1 = lire('modules/socle/ecrans/entreprise/app-1.js');
    expect(a1).toContain('<span class="fodec-oui" title="Cette ligne porte la FODEC">FODEC</span>');
    const core = lire('modules/socle/moteur/core-2.js');
    expect(core).toContain('const fodecPartielle = !!t.fodec && t.lines.some(l => !l.titre && l.fodec !== true);');
    expect(core).toContain('${fodecPartielle && l.fodec === true ? \' <span class="dim">· FODEC</span>\' : \'\'}');
    expect(lireEcran('plateforme/piece.css')).toMatch(/\.c-fodec \.fodec-oui \{/);
  });
  it('sans le droit d\'écrire un achat, la lecture des factures d\'achat ne se demande pas', () => {
    const pont = lireEcran('plateforme/pont.js');
    const o = pont.slice(pont.indexOf('ocrStatus: async () => {'), pont.indexOf('ocrStatus: async () => {') + 600);
    expect(o.indexOf("if (ecrivables && !ecrivables.has('purchases')) return { hasKey: false, iaServeur: false };"))
      .toBeLessThan(o.indexOf("appel('GET', '/achats/lecture')"));
    expect(o.indexOf("if (ecrivables && !ecrivables.has('purchases'))")).toBeGreaterThan(-1);
  });
});
