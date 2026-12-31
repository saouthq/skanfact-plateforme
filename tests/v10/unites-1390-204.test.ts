// (1.390.204) ENTACHATS-22 : la question « Solder la commande ? » disait « 8 paquet Café moulu 250 g », et le bon de
// commande imprimé « 12 paquet » ; une pièce neuve, avec sa ligne vide, annonçait « aucune ligne » au-dessus de cette ligne ;
// et un achat d'une seule destination disait « Ce que chaque destination coûte : Charge 71,765 DT ».
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const module = { exports: {} as unknown };
(vm.runInThisContext(`(function (module, exports, require) {${lireEcran('v10/core.js')}\n})`, { filename: 'core.js' }) as (m: unknown, e: unknown, r: unknown) => void)(module, module.exports, () => ({}));
const C = module.exports as { documentHtml: (doc: unknown, client: unknown, company: unknown) => string };

const company = { name: 'Café des Amis', currency: 'DT', regime: 'reel' };
const commande = (lang?: string) => ({ id: 'cf1', type: 'commandeFournisseur', number: 'BCF-2026-001', status: 'envoyée', date: '2026-10-01',
  supplierId: 's1', currency: 'DT', ...(lang ? { lang } : {}), lines: [
    { label: 'Café moulu 250 g', qty: 12, unit: 'paquet', unitPrice: 4, vatRate: 19 },
    { label: 'Sucre', qty: 1, unit: 'sac', unitPrice: 30, vatRate: 19 },
    { label: 'Lait', qty: 6, unit: 'L', unitPrice: 1.4, vatRate: 7 },
  ] });

describe('(1.390.204) les unités s\'accordent, et les petits mots disent juste', () => {
  it('le bon de commande imprimé accorde ses unités, en français comme en anglais, et laisse les abréviations', () => {
    const fr = C.documentHtml(commande(), { name: 'Torréfaction du Sahel' }, company);
    expect(fr).toContain('<span class="unit"> paquets</span>');
    expect(fr).toContain('<span class="unit"> sac</span>');
    expect(fr).toContain('<span class="unit"> L</span>');
    const en = C.documentHtml(commande('en'), { name: 'Torréfaction du Sahel' }, company);
    // (1.390.388, Y8) Une pièce en anglais dit l'unité en anglais, accordée aussi.
    expect(en).toContain('<span class="unit"> packs</span>');
    expect(en).toContain('<span class="unit"> L</span>');
  });
  it('« Solder la commande ? » accorde l\'unité et cite la désignation', () => {
    const c = sansCommentaires(lire('modules/achats/ecrans/entreprise/commandes.js'));   // son écran depuis la 1.390.512
    expect(c).toContain('const restes = suivi.lignes.filter(x => x.reste > 0).map(x => `${frChiffre(x.reste)} ${x.unit ? C.uniteAccordee(x.reste, x.unit) : \'\'} ${x.label ? `« ${x.label} »` : \'\'}`');
  });
  it('une pièce sans ligne remplie le dit, et un achat d\'une destination ne parle pas de « chaque »', () => {
    const c = sansCommentaires(lire('modules/socle/ecrans/entreprise/app-1.js'));
    expect(c).not.toContain(": 'aucune ligne';");
    expect(c.match(/: 'aucune ligne remplie';/g)?.length).toBe(2);
    expect(c).toContain("${dest.length > 1 ? 'Ce que chaque destination coûte' : 'Ce que coûte cette destination'} : ");
  });
});
