// (1.390.387) Ce qu'une photo lue par l'IA dit de PLUS que son total : le timbre, la TVA de chaque taux, la nature de la
// pièce (une facture, un ticket, un avoir), ce qui ne retombe pas et ce que la lecture n'a pas su lire sûrement. L'IA
// lisait déjà ces chiffres, le cabinet les jetait : la fiche refaisait la TVA depuis un total timbré (0,160 de trop sur
// presque chaque facture). Rien de plus ne part chez l'IA ; ce qui se garde ici, lui, s'allonge (docs/cadrage/README.md).
//
// Le modèle lit, le code calcule (`calculLecture`, docs/achats.md) : `juste` dit que tout retombe, net à payer compris.
// Les montants de TVA sont ceux que la pièce IMPRIME ; à défaut (« TVA 19 % incluse », sans montant), ceux du calcul.

import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import type { EcartLu, PropositionIA } from '../achats/porte.ts';
import { codeDeLEcran } from '../v10/teif.ts';
import type { TvaLue } from './efacture.ts';

// `taux` : la pièce écrit ses taux ; elle n'écrit que le montant de sa TVA (le taux s'en déduit) ; elle n'écrit aucune TVA ;
// ou elle ne dit rien (à trancher, jamais « lu »).
export type DetailLu = {
  nature: string; avoir: boolean; refFacture: string | null;
  ht: string | null; timbre: string; fodec: string | null; totalTva: string | null; tva: TvaLue[];
  taux: 'ecrit' | 'deduit' | 'nulle' | 'absent';
  juste: boolean | null; ecarts: EcartLu[]; doutes: { champ: string; valeurs: string[]; raison: string }[];
};

type Moteur = { purchaseTotals: (p: unknown, company: Record<string, never>) => { vatByRate: Record<string, { base: number; vat: number }> } };
const entier = (x: string | null | undefined): bigint | null => (x === null || x === undefined ? null : depuisTexte(x, 3));
const texte = (v: bigint) => versTexte(v, 3);
const somme = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);
// Les doutes qui touchent la fiche du cabinet. Ceux des lignes (une quantité, un prix) n'y sont que par le total : `juste`
// les dit déjà.
const CHAMPS = ['fournisseur', 'numero', 'date', 'tauxTva', 'totalHT', 'totalTVA', 'totalTTC'];

export function detailDeLecture(p: PropositionIA): DetailLu {
  const { calcul, lecture } = p, L = calcul.lu;
  const timbre = entier(L.timbre) ?? 0n, fodec = entier(L.fodec) ?? 0n, ht = entier(L.ht), total = entier(L.total);
  // La TVA de chaque taux, telle qu'imprimée ; un taux à zéro ne fait pas une ligne de TVA.
  const imprimees = L.tvas.filter((t) => t.taux !== null && t.montant !== null && entier(t.montant) !== 0n)
    .map((t) => ({ taux: String(Number(t.taux)), base: t.base ?? '0.000', montant: t.montant ?? '0.000' }));
  const duPied = somme(imprimees.map((t) => entier(t.montant) ?? 0n));
  const tvaLue = entier(L.tva) ?? (imprimees.length ? duPied : null);
  // Des lignes que le calcul ne sait pas répartir (un ticket d'épicerie à plusieurs taux, une ligne exonérée qui ne le dit
  // pas, une FODEC) : l'achat du client en a besoin, l'écriture du cabinet non. (1.390.390) Le pied suffit dès qu'il tombe juste
  // tout seul, au millime, chaque TVA face à sa base comprise (deux millimes d'arrondi au plus) ; sans hors taxes imprimé, la
  // somme des bases en tient lieu. Un net à payer qui dit autre chose (un acompte déduit) garde son doute.
  const deSaBase = (t: TvaLue) => { const b = entier(t.base) ?? 0n, m = entier(t.montant) ?? 0n, e = b * (entier(t.taux) ?? 0n) - m * 100_000n; return b === 0n || (e < 0n ? -e : e) <= 200_000n; };
  const duHt = ht ?? (imprimees.length && L.tvas.every((t) => t.base !== null) ? somme(L.tvas.map((t) => entier(t.base) ?? 0n)) : null);
  const piedSeul = imprimees.length > 0 && duHt !== null && total !== null && tvaLue === duPied && !calcul.ecarts.some((x) => x.quoi === 'net')
    && [duHt + duPied + timbre, duHt + duPied + timbre + fodec].includes(total) && imprimees.every(deSaBase);
  const juste = piedSeul ? true : calcul.juste;

  // Ce que le calcul donne, par taux : quand la pièce n'imprime pas elle-même le montant de chaque taux.
  let calculees: TvaLue[] = [];
  if (juste === true && !piedSeul) {
    const t = codeDeLEcran<Moteur>('core.js').purchaseTotals({ currency: L.devise, fees: 0,
      lines: calcul.lignes.map((l) => ({ qty: Number(l.qty), unitPrice: Number(l.unitPrice), vatRate: Number(l.vatRate ?? 0), ...(l.ttc ? { ttcTicket: Number(l.ttc) } : {}) })) }, {});
    calculees = Object.entries(t.vatByRate).filter(([, x]) => x.vat > 0).map(([taux, x]) => ({ taux: String(Number(taux)), base: x.base.toFixed(3), montant: x.vat.toFixed(3) }));
    // Le total de TVA imprimé fait foi : le reste d'un arrondi (quelques millimes) va au plus gros montant.
    const gros = [...calculees].sort((a, b) => Number(b.montant) - Number(a.montant))[0];
    if (gros && tvaLue !== null) gros.montant = texte((entier(gros.montant) ?? 0n) + tvaLue - somme(calculees.map((x) => entier(x.montant) ?? 0n)));
  }
  // Sans taux écrit, le montant de la TVA se lit quand même : imprimé, ou du hors taxes au total.
  const taux: DetailLu['taux'] = calcul.etranger ? 'nulle' : piedSeul || !calcul.taux ? 'ecrit' : calcul.taux.nulle ? 'nulle' : L.tva !== null || (juste === true && ht !== null) ? 'deduit' : 'absent';
  // Rien ne retombe : ce que la pièce imprime se montre quand même, pour comparer.
  const seul = [...new Set(calcul.lignes.map((l) => Number(l.vatRate ?? 0)))];
  const lues = imprimees.length && (juste !== true || duPied === tvaLue) ? imprimees
    : juste !== true && tvaLue !== null && tvaLue > 0n && seul.length === 1 && seul[0] ? [{ taux: String(seul[0]), base: L.ht ?? '0.000', montant: texte(tvaLue) }] : calculees;
  const tva = taux === 'nulle' || taux === 'absent' ? [] : lues;
  const totalTva = tvaLue ?? (tva.length ? somme(tva.map((t) => entier(t.montant) ?? 0n)) : null);

  return {
    nature: lecture.nature, avoir: lecture.kind === 'avoir', refFacture: lecture.refFacture,
    ht: L.ht, timbre: texte(timbre), fodec: fodec > 0n ? texte(fodec) : null, totalTva: totalTva === null ? null : texte(totalTva),
    tva: [...tva].sort((a, b) => Number(b.taux) - Number(a.taux)), taux, juste, ecarts: juste === false ? calcul.ecarts : [],
    // Un chiffre que le calcul confirme (tout retombe avec lui, et avec lui seul) n'est plus un doute.
    doutes: p.doutes.filter((d) => CHAMPS.includes(d.champ) && !(juste === true && /^t/.test(d.champ) && (d.valeurs.length === 1 || d.valeurs.filter((v) => v.juste === true).length === 1))).slice(0, 8)
      .map((d) => ({ champ: d.champ, valeurs: d.valeurs.slice(0, 4).map((v) => v.valeur.slice(0, 80)), raison: d.raison.slice(0, 200) })),
  };
}
