// (1.390.40, issue 7 COLLAB-29) Des mots qui se contredisaient : « lire le catalogue, pas les modifier », « Le tiroir doit
// contenir 0,000 DT ce soir, fond de caisse compris », « Que veut-on faire ? » dans une application qui tutoie, et
// « Ticket annulé. — Annuler » (annuler l'annulation).
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const lire = (f: string) => fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise', f), 'utf8');
const a1 = lire('app-1.js');
const ligne = (src: string, motif: string) => { const i = src.indexOf(motif); return i < 0 ? '' : src.slice(src.lastIndexOf('\n', i) + 1, src.indexOf('\n', i)); };

describe('les mots ne se contredisent plus (1.390.40)', () => {
  it('le refus de lecture accorde son pronom à ce qu\'il nomme', () => {
    const debut = a1.indexOf('  const NOMS_EN_LECTURE = {');
    const noms = a1.slice(debut, a1.indexOf('\n', a1.indexOf('\n', debut) + 1));
    const c: Record<string, unknown> = { peutEcrireDossier: () => false };
    vm.runInNewContext(`${noms}\n${ligne(a1, 'const pronomLecture = nom =>')}\n${ligne(a1, 'const refusLecture = (partie, fait) =>')}\nthis.r = [refusLecture('catalog'), refusLecture('clients'), refusLecture('inconnu')];`, c);
    const [cat, cli, autre] = c.r as string[];
    expect(cat).toContain('lire le catalogue, pas le modifier');
    expect(cli).toContain('lire les fiches clients, pas les modifier');
    expect(autre).toContain('pas la modifier');
  });
  it('un tiroir vide se dit vide, et l\'application tutoie', () => {
    // (1.390.369) L'écran de la caisse vit dans son module.
    const cs = fs.readFileSync('modules/caisse/ecrans/entreprise/caisse.js', 'utf8');
    const debut = cs.indexOf('  function sousTiroir(b, cur) {');
    const fin = cs.indexOf('\n  }\n', debut) + 4;
    const c: Record<string, unknown> = { caisseDuJour: () => false, C: { today: () => '2026-12-02', money: (n: number) => `${n.toFixed(3).replace('.', ',')} DT` } };
    vm.runInNewContext(`${cs.slice(debut, fin)}\nthis.r = [sousTiroir({ jour: '2026-12-02', tiroir: 0 }, 'DT'), sousTiroir({ jour: '2026-12-02', tiroir: 50 }, 'DT')];`, c);
    expect(c.r).toEqual(['Le tiroir doit être vide ce soir', 'Le tiroir doit contenir <b>50,000 DT</b> ce soir, fond de caisse compris']);
    expect(a1).not.toContain('Que veut-on faire');
    expect(ligne(cs, "'Ticket annulé.', () =>")).toContain("'Reprendre le ticket'");
  });
});
