// La même facture photographiée deux fois dans une série (02/01/2027 ; docs/achats.md, « Vérifier en série ») : « Enregistrer les N sans doute » les rangeait toutes les deux, et sa
// TVA se comptait deux fois. La seconde se dit, ne part jamais d'un coup, et ne bloque pas l'autre. L'IA est jouée : les lectures sont déjà dans la pile.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { propositionDeLIA, type ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { rendreTout } from '../../textes/index.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const NOUS = '1234567A/A/M/000';
const facture = (numero: string, prix: string, tva: string, ttc: string): ReponseIA => ({
  estUneFacture: true, vu: 'une facture', nature: 'facture', fournisseur: 'Droguerie du Port', matricules: [{ valeur: '1390022T/A/M/000', de: 'emetteur' }, { valeur: NOUS, de: 'client' }],
  numero, date: jourDe(-3), echeance: null, objet: null, refFacture: null, devise: 'TND', prixLignes: '',
  lignes: [{ designation: 'Robinets', quantite: '1', prixUnitaire: prix, montant: prix, tauxTva: '19', remise: null }],
  totalHT: prix, totalTVA: tva, tvas: [], remiseTotale: null, timbre: null, fodec: null, retenue: null, totalTTC: ttc, netAPayer: ttc, ou: [], doutes: [],
});
const A = facture('D-7001', '47.000', '8.930', '55.930'), B = facture('D-7002', '31.000', '5.890', '36.890');

describe('la même facture deux fois dans la série', () => {
  const a = atelier('serie-en-double');
  const monter = async (prenom: string) => {
    const { jeton } = await a.personne(prenom);
    const pile = (k: number, r: ReponseIA): [string, Obj] => {
      const q = propositionDeLIA(r, { notreMatricule: NOUS });
      return ['aVerifier', { id: `photo${k}`, nom: `IMG_000${k}.JPG`, statut: 'lue', creeLe: new Date(Date.UTC(2026, 0, 1, 8, k)).toISOString(), lecture: rendreTout({ ...q.lecture, remarques: q.remarques, ou: q.ou, zones: q.zones, doutes: q.doutes, moteur: 'ia' }, 'fr') as Obj }];
    };
    const e = await a.entreprise(jeton, { societe: { name: 'Studio du Port', matricule: NOUS }, objets: [['suppliers', { id: 'port', name: 'Droguerie du Port', matricule: '1390022T/A/M/000' }], pile(1, A), pile(2, B), pile(3, A)] });
    const achats = async () => (await e.lire()).filter((x) => x.collection === 'purchases').map((x) => String((x.contenu as Obj).number)).sort();
    return { ...e, jeton, achats };
  };
  // Chaque photo de la pile, et ce que sa pastille dit.
  const etats = async (p: Page) => Object.fromEntries(await p.locator('[data-vs-item]').evaluateAll((l) => l.map((x) => [(x as HTMLElement).dataset.vsItem ?? '', (x.querySelector('.badge') as HTMLElement | null)?.innerText.trim() ?? ''])));

  it('la seconde se dit « En double ? » et nomme l\'autre photo ; « Enregistrer les N sans doute » ne la prend pas, et la TVA ne se compte qu\'une fois', async () => {
    const e = await monter('sonia'), v = await a.ouvrir(e.jeton, e.ent, '#/achats/verifier'), { p } = v;
    await expect.poll(async () => net(await p.locator('#vs-dun-coup').innerText().catch(() => '')), { timeout: 20_000 }).toBe('Enregistrer les 2 sans doute…');
    expect(await etats(p)).toEqual({ photo1: 'Sans doute', photo2: 'Sans doute', photo3: 'En double ?' });
    expect(net(await p.locator('.vs-avance').innerText())).toBe('0 enregistrée sur 3 3 restent · 2 sans aucun doute');
    // La liste écrit la somme comme le reste de la page (« DT »), pas le code que l'IA a lu.
    expect(net(await p.locator('[data-vs-item="photo1"] small').innerText())).toBe('IMG_0001.JPG · 55,930 DT');
    await p.locator('[data-vs-item="photo3"]').click();
    await expect.poll(async () => net(await p.locator('.vs-lu').innerText())).toContain('Le n° D-7001 est aussi dans cette série, sur « IMG_0001.JPG »');
    await v.photo('en-double');
    await p.locator('#vs-dun-coup').click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Enregistrer les 2', exact: true }).click();
    await expect.poll(e.achats, { timeout: 15_000 }).toEqual(['D-7001', 'D-7002']);
    // Elle reste dans la pile : rangée maintenant, elle dit la date de l'autre, et se retire.
    await expect.poll(async () => net(await p.locator('.vs-lu').innerText())).toContain('Le n° D-7001 est déjà dans tes achats');
    await expect.poll(async () => (await a.admin.query('select sum(total_tva)::text tva from achats.piece where entreprise = $1', [e.ent])).rows[0]?.tva).toBe('14820');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('enregistrée la première, la seconde photo ne demande rien ; c\'est l\'autre qui devient « Déjà saisie ? »', async () => {
    const e = await monter('karim'), v = await a.ouvrir(e.jeton, e.ent, '#/achats/verifier'), { p } = v;
    await p.locator('[data-vs-item="photo3"]').click({ timeout: 20_000 });
    await p.locator('#vs-ok').click();
    await expect.poll(e.achats, { timeout: 15_000 }).toEqual(['D-7001']);
    await expect.poll(() => etats(p)).toEqual({ photo1: 'Déjà saisie ?', photo2: 'Sans doute' });
    await expect.poll(async () => net(await p.locator('#vs-dun-coup').innerText().catch(() => ''))).toBe('Enregistrer celle sans doute…');
    // Seule, elle se demande au singulier.
    await p.locator('#vs-dun-coup').click();
    const fen = p.locator('#modal-root .modal').last();
    expect(net(await fen.innerText())).toMatch(/^Enregistrer cette facture sans doute \? L'IA n'a aucun doute sur elle, et SkanFact l'a vérifiée : .+ 1 facture, 36,890 DT TTC, dont 5,890 DT de TVA\. Elle entre avec sa photo jointe ; « Annuler » juste après la retire\./);
    await fen.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(e.achats, { timeout: 15_000 }).toEqual(['D-7001', 'D-7002']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);
});
