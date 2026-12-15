// 1.390.158 — La revue indépendante (PONT-7) : la pièce que le client désigne en l'envoyant arrive au Cabinet avec ce qu'il a
// désigné. Un achat : elle est rangée (« à vérifier »). Une vente : elle se range, ce n'est pas un achat à saisir. Et
// « Joindre à un achat déjà saisi » ne propose plus deux fois le même numéro.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const fonction = (debut: string) => { const i = cab.indexOf(debut); expect(i).toBeGreaterThan(-1); return cab.slice(i, cab.indexOf('\n  }\n', i) + 4); };

describe('1.390.158 — la pièce désignée par le client', () => {
  it('une pièce jointe à une vente se range ; jointe à un achat, elle est rangée', () => {
    // (1.390.286) La règle du texte vit à côté de la fonction : elle part avec elle.
    const regle = /\n {2}const genreDuTexte = [\s\S]*?;\n/.exec(cab)?.[0] ?? '';
    expect(regle).not.toBe('');
    const genrePiece = vm.runInNewContext(`${regle}${fonction('function genrePiece(p)')}; genrePiece`) as (p: object) => string;
    const f = { nom: 'facture-electricite.png' };
    expect(genrePiece({ fichier: f, vente: 'FAC-2026-001 · Hôtel' })).toBe('doc');
    expect(genrePiece({ fichier: f, achat: 'FA-1001 · Minoterie' })).toBe('rangee');
    expect(genrePiece({ fichier: f })).toBe('achat');
  });

  it('les achats proposés à « Joindre » : sans contre-passation ni miroir, un seul par numéro', () => {
    const bloc = fonction('function blocAvantPc(p)');
    expect(bloc).toMatch(/e\.contrepasseDe \|\| e\.statut === 'contrepassee'\) continue;/);
    expect(bloc).toMatch(/parNum\.set\(String\(e\.piece \|\| e\.id\), e\);/);
    expect(bloc).toMatch(/const tous = \[\.\.\.parNum\.values\(\)\]/);
  });

  it('le serveur rend l\'achat désigné comme un rangement, et la vente à part', async () => {
    const { readFileSync } = await import('node:fs');
    const r = readFileSync('serveur/messagerie/routes.ts', 'utf8');
    expect(r).toMatch(/achat: l\.achat_libelle \?\? \(l\.piece_genre === 'achat' \? l\.piece_libelle : null\),/);
    expect(r).toMatch(/vente: !l\.achat_libelle && l\.piece_genre && l\.piece_genre !== 'achat' \? l\.piece_libelle : null,/);
  });
});
