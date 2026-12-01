// 1.390.121 — La revue indépendante du 30/11/2026 (CAB2-6, CAB2-8) : qui a validé une écriture se lit, et le départ d'un
// collaborateur n'efface plus son nom.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const tranche = (debut: string) => { const i = cab.indexOf(debut); expect(i).toBeGreaterThan(-1); return cab.slice(i, cab.indexOf('\n', i)); };

describe('1.390.121 — qui a saisi, qui a validé', () => {
  it('le serveur rend qui a validé chaque écriture, et le nom des anciens membres seulement', () => {
    const compta = readFileSync('serveur/compta/routes.ts', 'utf8');
    expect(compta).toMatch(/valideePar: e\.validee_par,/);
    const cabinet = readFileSync('serveur/cabinet/routes.ts', 'utf8');
    const i = cabinet.indexOf("chemin: '/cabinets/:cabinet/equipe'");
    const route = cabinet.slice(i, cabinet.indexOf('ajouter({', i));
    const anciens = route.slice(route.indexOf('const anciens'), route.indexOf('const affectations'));
    // Le nom seul : ni adresse, ni rôle.
    expect(anciens).toMatch(/select distinct m\.utilisateur, u\.nom from socle\.membre m/);
    expect(anciens).not.toMatch(/email|roles/);
    expect(anciens).toMatch(/not m\.actif and not exists/);
    expect(route).toMatch(/membres, anciens, affectations,/);
  });

  it('le pont transmet le valideur et les anciens (CAB2-8)', () => {
    const pont = readFileSync('web/public/plateforme/pont-cabinet.js', 'utf8');
    expect(pont).toMatch(/auteur: e\.saisiePar \|\| '', validePar: e\.valideePar \|\| ''/);
    expect(pont).toMatch(/etat\.anciens = \(equipeLue\.anciens \|\| \[\]\)\.map\(/);
    expect(pont).toMatch(/equipeLue = \{ membres: eq\.membres \|\| \[\], anciens: eq\.anciens \|\| \[\]/);
  });

  it('un ancien membre garde son nom, et le valideur se nomme (« toi » quand c\'est moi)', () => {
    const code = [tranche('const ancienSx = id =>'), tranche('const collabNomSx = id =>'), tranche('const valideurSx = e =>')].join('\n');
    const S = { moi: 'u-moi', collaborateurs: [{ id: 'u-moi', nom: 'Karima Hamdi' }, { id: 'u-sami', nom: 'Sami Ben Ali' }], anciens: [{ id: 'u-rania', nom: 'Rania Saidi' }] };
    const r = vm.runInNewContext(`${code}; ({ ancienSx, collabNomSx, valideurSx })`, { S }) as {
      ancienSx: (id: string) => boolean; collabNomSx: (id: string) => string; valideurSx: (e: { validePar?: string }) => string };
    expect(r.collabNomSx('u-rania')).toBe('Rania Saidi');
    expect(r.ancienSx('u-rania')).toBe(true);
    expect(r.ancienSx('u-sami')).toBe(false);
    expect(r.collabNomSx('u-client')).toBe('');
    expect(r.valideurSx({ validePar: 'u-sami' })).toBe('Sami Ben Ali');
    expect(r.valideurSx({ validePar: 'u-moi' })).toBe('toi');
    expect(r.valideurSx({})).toBe('');
  });

  it('la fenêtre d\'une écriture nomme qui l\'a validée, et le refus nomme le collègue et le bon conseil (CAB2-6)', () => {
    const voir = cab.slice(cab.indexOf('function voirEcriture(e)'), cab.indexOf('function voirEcriture(e)') + 900);
    expect(voir).toMatch(/validée, n°\\u00a0\$\{e\.numero \|\| '—'\}\$\{valideurSx\(e\) \? ` par \$\{esc\(valideurSx\(e\)\)\}/);
    const i = cab.indexOf("infoHtml('Validée pendant que tu la corrigeais'");
    const refus = cab.slice(i, cab.indexOf('\n', i));
    expect(refus).toMatch(/validée<\/b> par \$\{valideurSx\(v\) && valideurSx\(v\) !== 'toi' \? `<b>\$\{esc\(valideurSx\(v\)\)\}<\/b>`/);
    // La saisie ne contre-passe pas (le serveur le refuse) : on lui dit à qui le demander.
    expect(refus).toMatch(/\$\{peutValiderCl\(dossier\) \? 'contre-passe-la depuis le livre-journal' : `demande à \$\{esc\(reviseurCl\(dossier\)\)\} de la contre-passer/);
  });

  it('la colonne « Par » d\'un brouillard dit qu\'un auteur a quitté le cabinet, et « Retirer » le dit avant', () => {
    expect(cab).toMatch(/Son nom <strong>reste<\/strong> sur les écritures saisies ou validées sous son nom, brouillards compris/);
    expect(cab).toMatch(/<span class="sx-par" title="\$\{esc\(q\)\}\$\{ancienSx\(e\.auteur\) \? ' \(a quitté le cabinet\)' : ''\}">/);
  });
});
