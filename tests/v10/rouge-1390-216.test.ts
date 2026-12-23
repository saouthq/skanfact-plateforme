// (1.390.216) Les rouges de la CI sur aff66a24 (Tests, Node 22) : la messagerie sans réseau, la paie sans sa maquette et
// l'assistant rechargé au téléphone. Dans ces trois parcours, le service des écrans (sw.js) s'installe pendant le test : dès
// qu'il tient la page, il va chercher messagerie.js, sa feuille ou la maquette de la paie derrière elle, là où ni la coupure
// du réseau (`setOffline`) ni une route coupée (`route`) ne s'appliquent. Sur une machine lente, il s'installait avant la
// coupure : la feuille du fil arrivait quand même. Reproduit en attendant qu'il tienne la page avant de couper. Les trois
// parcours ouvrent leur page sans lui, comme ceux de la quarantaine et de l'exemple.
// Sans lui, la messagerie a montré un vrai défaut : le réseau revenu PENDANT une relecture partie sans lui était ignoré
// (« déjà en cours »), et la conversation attendait la relecture suivante, trente secondes plus tard.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');

// Chaque contexte de navigateur ouvert par le parcours bloque le service des écrans.
function sansServiceDesEcrans(f: string): void {
  const t = sansCommentaires(lire(f));
  const contextes = [...t.matchAll(/navigateur\.newContext\(\{[^\n]*\}\)/g)].map((m) => m[0]);
  expect(contextes.length).toBeGreaterThan(0);
  // (1.390.392) Le parcours de la paie hors ligne le veut, lui, exprès : il le dit (`garde`), et ne coupe rien par une route.
  for (const c of contextes) expect(c, c.slice(0, 120)).toMatch(/serviceWorkers: (o\.garde \? 'allow' : )?'block'/);
}

describe('(1.390.216) une coupure du réseau simulée ne passe pas derrière le service des écrans', () => {
  // Titres écrits en toutes lettres : tests/verif-preuves.sh retrouve chaque test qu'une preuve attend.
  it('messagerie.test.ts ouvre ses pages sans le service des écrans', () => {
    sansServiceDesEcrans('tests/web/messagerie.test.ts');
  });
  it('paie-maquette-1334.test.ts ouvre ses pages sans le service des écrans', () => {
    sansServiceDesEcrans('tests/web/paie-maquette-1334.test.ts');
  });
  it('assistant.test.ts ouvre ses pages sans le service des écrans', () => {
    sansServiceDesEcrans('tests/web/assistant.test.ts');
  });

  it('le parcours des acomptes note le message de l émission dès qu il paraît', () => {
    const t = sansCommentaires(lire('tests/web/acomptes-1388.test.ts'));
    const clic = t.indexOf("await p.locator('#modal-root #ok').click();");
    expect(clic).toBeGreaterThan(0);
    // L'observateur est posé AVANT le clic qui émet, et le parcours lit ce qu'il a vu, pas le message du moment.
    expect(t.slice(0, clic)).toMatch(/new MutationObserver\(\(\) => \{ const s = t\.innerText\.trim\(\); if \(s\) w\.messagesVus\.push\(s\); \}\)/);
    expect(t.slice(clic)).toContain('messagesVus.length');
    expect(t).not.toMatch(/expect\(await toast\(p\)\)/);
  });

  it('le parcours de la banque attend le rapprochement du 471 avant de reprendre l écriture', () => {
    const t = sansCommentaires(lire('tests/web/cabinet-banque-1375.test.ts'));
    const reprise = t.indexOf("filter({ hasText: 'Dire ce que c\\'est…' })");
    expect(reprise).toBeGreaterThan(0);
    const attente = t.lastIndexOf('await expect.poll(rapprocheeDe, { timeout: 15_000 }).toBe(enAtt.id);', reprise);
    expect(attente).toBeGreaterThan(t.lastIndexOf("getByRole('button', { name: 'Mettre au 471' }).click();", reprise));
  });

  it('au téléphone, le client se touche une fois le champ « Pour qui ? » immobile', () => {
    const t = sansCommentaires(lire('tests/web/telephone-commercant.test.ts'));
    const debut = t.indexOf('const choisirClientTel = async (p: Page, nom: string) => {');
    expect(debut).toBeGreaterThan(0);
    const aide = t.slice(debut, t.indexOf('\n  };', debut));
    const remplir = aide.indexOf("await p.locator('#ed-pq-q').fill(nom);");
    const attente = aide.indexOf('for (let i = 0; i < 40; i++) {');
    const clic = aide.indexOf("await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();");
    expect(remplir).toBeGreaterThan(0);
    expect(attente).toBeGreaterThan(remplir);
    expect(clic).toBeGreaterThan(attente);
    expect(aide).toContain('getBoundingClientRect().top === y');
    // Plus aucun client touché au téléphone sans elle.
    expect(t.split("#ed-pq-q').fill(").length - 1).toBe(1);
  });

  it('la messagerie relit juste après une relecture en cours, au lieu de l\'ignorer', () => {
    const t = sansCommentaires(lire('web/public/plateforme/messagerie.js'));
    const debut = t.indexOf('let relireEnsuite = false;');
    expect(debut).toBeGreaterThan(0);
    const lireConv = t.indexOf('async function lire() {', debut);
    const fin = t.indexOf('\n    }\n', lireConv);
    const corps = t.slice(lireConv, fin);
    expect(corps.length).toBeGreaterThan(500);
    expect(corps.length).toBeLessThan(8_000);
    // Demandée pendant une autre : notée, pas jetée.
    expect(corps).toContain('if (enCours) { relireEnsuite = true; return; }');
    expect(corps).not.toMatch(/if \(enCours \|\| fini\) return;/);
    // Et faite à la fin de celle en cours.
    const finale = corps.slice(corps.lastIndexOf('} finally {'));
    expect(finale).toContain('enCours = false;');
    expect(finale).toMatch(/if \(relireEnsuite && !fini\) \{ relireEnsuite = false; void lire\(\); \}/);
  });
});
