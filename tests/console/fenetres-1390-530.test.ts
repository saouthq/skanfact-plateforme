// Ce que disent les fenêtres de la console (1.390.530). « Le geste entre au journal » se lisait à trois endroits de la même fenêtre : sous le motif, dans
// « Ce qui va se passer », et en bas ; d'autres fenêtres ne le disaient pas du tout. Ce qui est tenu :
//   - toute fenêtre qui demande un motif finit ses champs par la même ligne : qui fait le geste, son rôle, et qu'il entre au journal (`ParQui`) ;
//   - cette phrase ne s'écrit qu'à un endroit du code ;
//   - une autre phrase ne parle du journal que si elle dit autre chose : ce qu'il garde, ce qu'il ne garde pas.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import { dire } from '../../web/console/src/langue.ts';
import { clesDuCatalogue } from '../../textes/textes.ts';

const DOSSIER = path.join(import.meta.dirname, '../../web/console/src/ecrans');
const ecrans = fs.readdirSync(DOSSIER).filter((f) => f.endsWith('.tsx')).map((nom) => ({ nom, code: fs.readFileSync(path.join(DOSSIER, nom), 'utf8') }));
// Chaque fenêtre, du <Dialogue> à sa fermeture. (Aucune n'en contient une autre.)
const fenetres = ecrans.flatMap(({ nom, code }) => [...code.matchAll(/<Dialogue\b/g)].map((m) => ({ ou: `${nom}:${code.slice(0, m.index).split('\n').length}`, bloc: code.slice(m.index, code.indexOf('</Dialogue>', m.index)) })));
const MOTIF = /<Zone libelle=\{titre\((?:'console\.ecran\.geste\.motif'|`\$\{K\}\.motif`)\)\}/;

describe('les fenêtres de la console (1.390.530)', () => {
  it('une fenêtre qui demande un motif finit ses champs par la ligne qui dit qui fait le geste et où il s\'écrit, une seule fois', () => {
    const avecMotif = fenetres.filter((f) => MOTIF.test(f.bloc));
    expect(avecMotif.length).toBeGreaterThan(55);
    expect(avecMotif.filter((f) => f.bloc.split('<ParQui />').length !== 2).map((f) => f.ou)).toEqual([]);
    // Après le dernier champ : toujours au même endroit.
    const dernier = (bloc: string) => Math.max(...['<Zone ', '<Champ ', '<Choix ', '<Pilules ', '<input '].map((x) => bloc.lastIndexOf(x)));
    expect(avecMotif.filter((f) => f.bloc.indexOf('<ParQui />') < dernier(f.bloc)).map((f) => f.ou)).toEqual([]);
    // Ailleurs aussi, jamais deux fois.
    expect(fenetres.filter((f) => f.bloc.split('<ParQui />').length > 2).map((f) => f.ou)).toEqual([]);
  });

  it('« le geste entre au journal de la console » ne s\'écrit qu\'à un endroit', () => {
    expect(ecrans.filter((e) => /al\.geste\.qui/.test(e.code)).map((e) => e.nom)).toEqual(['ParQui.tsx']);
    expect(dire('console.ecran.service.al.geste.qui', { nom: 'Nour', role: 'support' })).toBe('par Nour · support · le geste entre au journal de la console');
  });

  it('une autre phrase ne parle du journal que pour dire autre chose', () => {
    // Les pages du journal, les droits de chacun, et ce qui se lit une fois le geste fait.
    const ailleurs = /^console\.ecran\.(journal|nav|trouver|role_aide|service\.(journal|regle|carnet|in\.fiche|se\.ch)|equipe\.(droit|journal|fait|ses_gestes|mes_gestes)|compte\.(role|faits)|donnees\.g|reglages\.f)\b|(\.fait|toast)$/;
    const disent = clesDuCatalogue().filter((c) => c.startsWith('console.ecran.') && !ailleurs.test(c) && /\bjourna(l|ux)\b/.test(dire(c)));
    expect(disent.sort()).toEqual([
      'console.ecran.clients.ex.p3', // ce que le journal garde d'un export, et ce qu'il ne garde pas
      'console.ecran.compte.m.p3', // jamais le mot de passe
      'console.ecran.en.x.p3', // ce que le journal garde d'un export, et ce qu'il ne garde pas
      'console.ecran.equipe.retirer_sous', // les gestes de quelqu'un qui part lui restent
      'console.ecran.fiche.ar.rouvrir_p2', // où se relit l'ancien motif
      'console.ecran.fiche.voir_journal', // un lien
      'console.ecran.hi.equipe_support', // qui lit ceux des autres
      'console.ecran.invitation.nom_aide', // à quoi sert son nom
      'console.ecran.invitation.nom_manque', // à quoi sert son nom
      'console.ecran.jour.date_mot_aide', // un mot facultatif, sans motif
      'console.ecran.reprise.confirmer_p3', // celui de l'entreprise aussi
      'console.ecran.service.al.geste.prendre.reprise', // les deux noms y restent
      'console.ecran.service.al.geste.qui', // la ligne elle-même
      'console.ecran.service.se.sc.r.p1', // où se relit le renouvellement d'avant
      'console.ecran.service.se.sc.retirer_sous', // ce qui reste d'un secret retiré
      'console.ecran.service.se.sc.x.p1', // ce qui reste d'un secret retiré
      'console.ecran.service.sg.r.f.journal', // ce qui s'y ajoutera
    ]);
  });
});
