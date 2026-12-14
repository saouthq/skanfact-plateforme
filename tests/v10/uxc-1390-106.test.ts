// 1.390.106 — La revue indépendante du 30/11/2026, issue #38 (UXC) : ce que le Cabinet dit d'un mois, d'une déclaration
// et d'une échéance, et la parole qu'il prête au client.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.resolve(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const tranche = (src: string, debut: string, fin = '\n  }\n') => { const i = src.indexOf(debut); expect(i, debut).toBeGreaterThan(0); return src.slice(i, src.indexOf(fin, i)); };

describe('1.390.106 — la revue UXC du Cabinet', () => {
  it('un mois pas fini se dit « en cours », sans cadenas, et le vide se dit comme ailleurs (UXC-3)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    const corps = tranche(cab, 'function etatDuDossier(d) {');
    expect(corps).toContain("if (r.lastMonth >= K.today().slice(0, 7)) return { texte: `${nom} en cours`, clos: false, r };");
    // (1.390.260) « pièces de mars validées » (sans cadenas) : le mois en cours se dit toujours avant.
    expect(corps.indexOf('en cours')).toBeGreaterThan(-1);
    expect(corps.indexOf('en cours')).toBeLessThan(corps.indexOf('validées'));
    expect(corps).not.toMatch(/aucun mois (saisi|écrit)/);
    expect(cab).toContain("r.lastMonth >= K.today().slice(0, 7) ? ' en cours' : r.lastDefinitive ? ' validé' : ''");
  });

  it('la fenêtre « Écrire » de la Banque prévient d\'un mois déjà déclaré, par la phrase de la grille (UXC-5)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain('<div class="warn-box mb" id="bf-decl"${avisMoisDeclare(brouillon.date) ? \'\' : \' hidden\'}>${avisMoisDeclare(brouillon.date)}</div>');
    expect(cab).toContain('const avis = avisMoisDeclare(p.date);');
    expect(cab).toMatch(/champD\.addEventListener\('input', \(\) => \{ const avis = avisMoisDeclare\(champD\.value\)/);
    expect(cab.match(/est déjà déclaré\$\{dc\.deposeeLe/g)).toHaveLength(1);
  });

  it('le classeur ne propose jamais un mois d\'avant la mission (UXC-2)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    const dep = tranche(cab, 'function fenDeposerCl(d, moisDefaut, opts = {}) {', 'let fichiers = [];');
    expect(dep).toContain('i < 14 && (!debutMission || m >= debutMission)');
    expect(dep).toContain('if (!mois.includes(moisDefaut))');
    expect(cab).toContain("const dansMission = x => x && x.cl !== 'avant' ? x : null;");
    expect(cab).toContain('(attend || dansMission(trouve(mp)) || dansMission(trouve(mc))');
  });

  it('le rôle « Saisie » ne se voit pas proposer d\'ouvrir un livre qu\'on lui refusera (UXC-7)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain('const ouvre = peutValiderCl(dossier);');
    expect(cab).toContain('${ouvre ? `<button class="btn btn-primary" id="lv-reprendre">Commencer le livre de ${esc(s.annee)}…</button>` : quiOuvre}');
    expect(cab).toContain('${ouvre ? `<button class="btn" id="lv-reprendre">Commencer le livre de ${esc(s.annee)}…</button>` : quiOuvre}');
    expect(cab).toContain('ouvre le livre de ${esc(s.annee)} : demande-le-lui.');
  });

  it('chez le client, un mois pas fini n\'est jamais « validé tout le mois » (UXC-8)', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain("const pieces = !ventes && !achats.length ? 'Rien de saisi de ton côté ce mois-ci.'");
    expect(app).toContain('if (!r.brouillard) return mois === courant ? `Ton cabinet a enregistré et validé');
    expect(app).not.toContain("'Aucune vente ni aucun achat enregistré ce mois-ci.'");
  });

  it('une pièce demandée ou une question sort la conversation de « À traiter » (UXC-9)', () => {
    const sql = lire('serveur/messagerie/routes.ts');
    expect(sql).toContain("cabinet as (select entreprise, max(quand) quand from evenements where cote = 'cabinet' group by entreprise),");
    expect(sql).not.toContain("where cote = 'cabinet' and sorte = 'message' group by entreprise");
  });

  it('une échéance à venir dit une déclaration déjà déposée, et compte les dossiers qui la doivent (UXC-10, UXC-11)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    const av = tranche(cab, 'function lignesAVenir(e, x) {');
    expect(av).toContain("const decl = e.id === 'tva-m' ? declarationConnue(d.id, e.mois[e.mois.length - 1]) : null;");
    expect(av).toContain("${paye ? 'Déposée et payée' : 'Déposée'}");
    expect(av.indexOf('decl.deposeeLe')).toBeLessThan(av.indexOf("'Le mois continue'"));
    expect(cab).toContain("const nomsPresse = [...new Set(presse.flatMap(x => (x.e.restants || []).filter(n => mesNoms.has(n) && !(x.e.deposes || []).includes(n))))];");
    expect(cab).toContain("nPresse && nomsPresse.length === 1 ? `${nPresse > 1 ? 'toutes ' : ''}pour ${nomsPresse[0]}`");
  });

  it('les petits mots : « du client », « avant la date limite », le nom seul, le mois qui ne se coupe pas (UXC-12)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain("const deQui = prenomCl(d.contact) ? `de ${prenomCl(d.contact)}` : 'du client';");
    expect(cab).not.toContain('`WhatsApp de ${prenom}`');
    expect(cab).toContain("${String(deposeeLe).slice(0, 10) <= String(limite) ? 'avant la date limite du' : 'la date limite était le'}");
    expect(lire('web/src/textes.ts')).toContain("'ecran.vitrine.cabinet_cabinet': 'son nom : une minute',");
    // (1.390.108) La frise garde sa forme à 1 440 (la charte) ; l'état coupé se lit entier au survol de la case.
    expect(lire('web/public/plateforme/comptabilite.css')).toContain('@media (max-width: 1240px) { .cp-mo small { white-space: normal;');
    expect(cab).toContain('title="${esc(`${moisLong(m)} ${an} : ${dit}`)}"');
  });

  it('un exercice qui ne commence pas au 1er janvier se dit avant le clic (UXC-1)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain("const court = ex.ok && String(ex.du).slice(5) !== '01-01';");
    expect(cab).toContain("Pour reprendre un dossier en cours d'année, garde le 1er janvier");
    expect(lire('web/public/v10/cabinet/cabinet.css')).toContain('.warn-inline { color: var(--warning); font-weight: 600; }');
  });
});
