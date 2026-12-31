// Une phrase reste entière quand on lui retire « À VÉRIFIER avec ton comptable » (1.390.511). Vu le 31/12/2026 sur Marges › Seuil : « Ce classement dépend de ton
// activité — » ; dans les Réglages : « leur série d'une année reste continue — Une fois… » ; dans l'aide d'un achat : « Qui doit retenir et à quel taux : Laisse… ».
import { describe, expect, it } from 'vitest';
import { atelier, net } from './atelier-ventes.ts';

describe('1.390.511 : une phrase garde sa fin sans sa mention', () => {
  const a = atelier('mention-511');

  it('sur la page des marges et dans les Réglages, plus de tiret en l\'air ni de question sans réponse', async () => {
    const { jeton } = await a.personne('nadia');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Boutique Nadia' } });
    const { p, erreurs, aller, cx } = await a.ouvrir(jeton, ent, '#/marges');
    await p.locator('#mg-tabs [data-tab=seuil]').click();
    const lu = async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => ''));
    await expect.poll(() => lu('#mg-body .mg-fv p')).toMatch(/Ce classement dépend de ton activité\.$/);
    await aller('#/parametres/documents');
    await expect.poll(() => lu('#view'), { timeout: 15_000 }).toContain('leur série d\'une année reste continue. Une fois');
    // Les formes que nos textes emploient, posées dans la page : l'écran les lit comme les autres.
    const FORMES: [string, string][] = [
      ['À garder sans limite de durée ; <em>À VÉRIFIER\u2060 avec ton comptable : les taux de tes réglages.</em>', 'À garder sans limite de durée.'],
      ['Tu lui remets une attestation. Qui doit retenir et à quel taux : <em>À VÉRIFIER\u2060 avec ton comptable.</em> Laisse « Aucune » dans le doute.', 'Tu lui remets une attestation. Laisse « Aucune » dans le doute.'],
      ['Le timbre n\'est pas porté sur les tickets ; <em>À VÉRIFIER\u2060 avec ton comptable</em> : les mentions d\'un ticket. La suite.', 'Le timbre n\'est pas porté sur les tickets. La suite.'],
      // Ce qui ne tient pas à la phrase d'avant ne l'emporte pas : un titre et sa note, une étiquette et ses taux.
      ['Les heures de nuit <small>À VÉRIFIER\u2060 : la plage légale et la majoration</small>', 'Les heures de nuit'],
      ['Régime réel · <em>À VÉRIFIER\u2060 avec ton comptable</em> : les taux viennent des réglages.', 'Régime réel · Les taux viennent des réglages.'],
    ];
    await p.evaluate((l) => { document.querySelector('#view')?.insertAdjacentHTML('beforeend', l.map(([t], i) => `<p id="zz-${i}">${t}</p>`).join('')); }, FORMES);
    await expect.poll(async () => Promise.all(FORMES.map((_, i) => lu(`#zz-${i}`)))).toEqual(FORMES.map(([, x]) => x));
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
