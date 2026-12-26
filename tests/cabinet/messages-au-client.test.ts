// (revue du 23/12, UC14) Le client du cabinet se vouvoie, dans tous les messages que l'écran prépare pour lui (décision du
// 23/12/2026, docs/cadrage/README.md). La relance disait « votre comptabilité », la demande de pièce « ton dossier.
// Peux-tu me l'envoyer », et « l'envoyer » pour « les pièces ». Le « tu » reste entre SkanFact et son utilisateur.
//
// L'essai lit le CODE des écrans (commentaires retirés) : ce qui part au client est ce que reçoivent `fenDemanderCl`,
// `questionForm`, `demanderGroupe`, plus chaque texte qui commence par « Bonjour » et les modèles de messages. `aide:`, qui
// parle au comptable, en sort.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const ECRANS = fs.globSync('modules/*/ecrans/cabinet/*.js', { cwd: RACINE }).concat(['web/public/v10/cabinet/cabcore.js']);
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\/?\*)/.test(l)).join('\n');

// La fin d'un littéral (guillemet, apostrophe ou accent grave, `${…}` compris) qui commence en `i`.
function finLitteral(s: string, i: number): number {
  const q = s[i];
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (q === '`' && s[j] === '$' && s[j + 1] === '{') { j = finBloc(s, j + 1); continue; }
    if (s[j] === q) return j;
  }
  return s.length;
}
// La fin d'un bloc ouvert en `i` (« ( », « [ » ou « { »), les littéraux sautés.
function finBloc(s: string, i: number): number {
  let n = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j] ?? '';
    if ('`\'"'.includes(c)) { j = finLitteral(s, j); continue; }
    if ('([{'.includes(c)) n++;
    else if (')]}'.includes(c) && --n === 0) return j;
  }
  return s.length;
}
const appels = (s: string, nom: string) => [...s.matchAll(new RegExp(`(?<!function )\\b${nom}\\(`, 'g'))].map((m) => s.slice(m.index, finBloc(s, m.index + m[0].length - 1) + 1));
// `aide:` parle au comptable, `apres:` est un geste ; « ton client » est la valeur par défaut d'un prénom.
const auClient = (a: string) => a.split(/\baide: |\bapres: /)[0]?.replace(/'ton client'/g, '\'\'')
  // Le titre d'un écran de SkanFact, cité tel qu'il s'y lit.
  .replace('L\'état du stock pour ton comptable', '') ?? '';
const TU = /(?<![\p{L}'’])(?:tu|toi|ton|ta|tes|te)(?![\p{L}])|-tu(?![\p{L}])|(?<![\p{L}])t'(?=[aeiouyhéèê])|\b(?:[Ee]nvoie|[Rr]envoie|[Oo]uvre|[Cc]oche|[Dd]is|[Rr]éponds)-(?:le|la|les|moi)\b/u;

describe('les messages au client du cabinet (UC14)', () => {
  const messages = ECRANS.flatMap((f) => {
    const s = lire(f);
    const l = ['fenDemanderCl', 'questionForm', 'demanderGroupe'].flatMap((n) => appels(s, n));
    for (const m of s.matchAll(/[`'"](?=Bonjour)/g)) l.push(s.slice(m.index, finLitteral(s, m.index) + 1));
    for (const m of s.matchAll(/(?:const PHRASES = |const phraseDe = )/g)) l.push(s.slice(m.index, s.indexOf('\n    };', m.index)));
    return l.map((x) => ({ f, dit: auClient(x) }));
  });

  it('l\'essai atteint les messages : les demandes de pièces, les questions, la paie, la relance', () => {
    expect(messages.length).toBeGreaterThan(30);
    const tout = messages.map((m) => m.dit).join('\n');
    for (const t of ['Pouvez-vous m\'envoyer la pièce justificative', 'pour ouvrir votre dossier au cabinet', 'ne sont pas tous marqués payés', 'pour votre bilan', 'Pour tenir votre comptabilité', 'est déjà à mon livre']) {
      expect(tout.includes(t) || lire('web/public/v10/cabinet/cabcore.js').includes(t), t).toBe(true);
    }
  });

  it('aucun ne tutoie le client', () => {
    // Une invitation à un collègue se tutoie : ce n'est pas un client.
    const fautes = messages.filter((m) => !/Je t'invite à rejoindre/.test(m.dit)).flatMap((m) => { const x = TU.exec(m.dit); return x ? [`${m.f} : …${m.dit.slice(Math.max(0, x.index - 60), x.index + 60).replace(/\s+/g, ' ')}…`] : []; });
    expect(fautes).toEqual([]);
  });

  it('les modèles de messages d\'un cabinet neuf vouvoient aussi', () => {
    const s = lire('web/public/plateforme/messagerie.js');
    const exemples = s.slice(s.indexOf('const EXEMPLES = ['), s.indexOf('];', s.indexOf('const EXEMPLES = [')));
    expect(exemples).toMatch(/Pouvez-vous me les envoyer ici/);
    expect(TU.exec(exemples)?.[0]).toBeUndefined();
  });

  it('« les pièces… me les envoyer », « la facture… me l\'envoyer »', () => {
    const s = lire('modules/socle/ecrans/cabinet/app-1.js');
    const code = s.slice(s.indexOf('const phraseDe = x0 =>'), s.indexOf('\n    };', s.indexOf('const phraseDe = x0 =>')) + 7);
    const phrase = new Function('prenom', `${code} return phraseDe;`)('Nour') as (x: string) => string;
    const net = (t: string) => t.replace(/\s+/g, ' ');
    expect(net(phrase('la facture STEG d\'août'))).toBe('Bonjour Nour, il me manque la facture STEG d\'août pour votre dossier. Pouvez-vous me l\'envoyer ici ? Une photo suffit.');
    expect(net(phrase('Les pièces d\'août (factures, tickets)'))).toBe('Bonjour Nour, il me manque les pièces d\'août (factures, tickets) pour votre dossier. Pouvez-vous me les envoyer ici ? Des photos suffisent.');
    expect(net(phrase('Le pointage de septembre'))).toMatch(/il me manque le pointage de septembre pour votre dossier\. Pouvez-vous me l'envoyer ici/);
  });
});
