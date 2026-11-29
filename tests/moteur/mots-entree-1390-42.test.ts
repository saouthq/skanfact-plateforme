// (1.390.42, issue 4 ENTREE-21) Des mots de technicien ou qui se contredisent : « Le serveur donne le numéro », les codes
// de secours « sur ta photo ou ton papier » quand l'écran les proposait à copier et télécharger, et la question
// « Abandonner cette saisie ? » qui posait un « Annuler » au-dessus de l'« Annuler » de la fenêtre.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { rendre, t } from '../../textes/index.ts';
import '../../web/src/textes.ts';

const a1 = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-1.js'), 'utf8');
const ligne = (motif: string) => { const i = a1.indexOf(motif); return i < 0 ? '' : a1.slice(a1.lastIndexOf('\n', i) + 1, a1.indexOf('\n', i)); };

describe('les mots de l\'entrée (1.390.42)', () => {
  it('les codes de secours renvoient à ce que l\'écran a proposé', () => {
    const s = rendre(t('ecran.code.sous_secours'), 'fr');
    expect(s).toContain('copiés, téléchargés ou notés');
    expect(s).not.toContain('photo');
  });
  it('la question de la saisie garde « Annuler » à la fenêtre et nomme son propre bouton', () => {
    const actions = ligne('<div class="modal-actions"><button class="btn" data-close>${h((opts && opts.annuler)').trim();
    const bouton = actions.slice(0, actions.indexOf('</button>') + '</button>'.length);
    const jouer = (opts: unknown) => { const c: Record<string, unknown> = { opts, h: (x: string) => x }; vm.runInNewContext(`this.r = \`${bouton}\`;`, c); return c.r; };
    expect(jouer({ annuler: 'Continuer la saisie' })).toBe('<div class="modal-actions"><button class="btn" data-close>Continuer la saisie</button>');
    expect(jouer(undefined)).toBe('<div class="modal-actions"><button class="btn" data-close>Annuler</button>');
    expect(ligne("const jeter = await confirmDialog('Abandonner cette saisie ?")).toContain("annuler: 'Continuer la saisie'");
  });
  it('le numéro d\'une facture, c\'est SkanFact qui le donne', () => {
    expect(ligne('id="ed-phrase-geste"')).toContain('SkanFact donne le numéro');
    expect(a1).not.toContain('Le serveur donne le numéro');
  });
});
