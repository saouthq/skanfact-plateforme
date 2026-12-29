// Le classeur du comptable, feuille par feuille (serveur/console/comptable.ts ; 1.390.477), pur : les noms des colonnes viennent du catalogue, les montants et les
// jours du serveur. tests/console/classeur.test.ts l'ouvre avec le lecteur de l'import.
import type { Cellule, Feuille } from './classeur.ts';
import { dire, maj, titre } from './langue.ts';
import { moisEnMots } from './temps.ts';

const X = 'console.ecran.en.x';
export type Tables = {
  pieces: { numero: string; type: 'facture' | 'avoir'; date: string; client: string; du: string | null; au: string | null; ht: string | null; tva: string | null;
    timbre: string | null; retenue: string | null; net: string; avoirs: string | null; regle: string | null; reste: string | null; devise: string;
    echeance: string | null; ttn: string }[];
  reglements: { date: string; client: string; facture: string | null; moyen: string; reference: string | null; montant: string; devise: string; ailleurs: boolean }[];
  impayes: { client: string; facture: string | null; echeance: string | null; retard: number; net: string; avoirs: string; regle: string; reste: string; devise: string }[];
  abonnements: { client: string; cabinet: boolean; offre: string | null; periodicite: string | null; etat: string; jusquAu: string | null; prochaineHt: string | null }[];
  couts: { mois: string; libelle: string; dApres: string; montant: string }[];
};

// Une feuille par table : ses colonnes au catalogue, un montant est un nombre, un jour est une date, ce qui manque reste vide.
export function feuillesDuComptable(t: Tables): Feuille[] {
  const jour = (j: string | null): Cellule => (j ? { jour: j } : null), argent = (m: string | null): Cellule => (m === null ? null : { montant: m });
  const feuille = <L,>(cle: string, lignes: readonly L[], colonnes: [string, number, (l: L) => Cellule][]): Feuille => ({
    nom: titre(`${X}.f.${cle}`), colonnes: colonnes.map(([c, large]) => ({ titre: titre(`${X}.col.${c}`), large })), lignes: lignes.map((l) => colonnes.map(([, , f]) => f(l))) });
  return [
    feuille('pieces', t.pieces, [['date', 12, (l) => jour(l.date)], ['numero', 16, (l) => l.numero], ['type', 10, (l) => titre(`${X}.type.${l.type}`)], ['client', 34, (l) => l.client], ['du', 12, (l) => jour(l.du)], ['au', 12, (l) => jour(l.au)],
      ['ht', 14, (l) => argent(l.ht)], ['tva', 12, (l) => argent(l.tva)], ['timbre', 10, (l) => argent(l.timbre)], ['retenue', 12, (l) => argent(l.retenue)], ['net', 14, (l) => argent(l.net)],
      ['avoirs', 14, (l) => argent(l.avoirs)], ['regle', 14, (l) => argent(l.regle)], ['reste', 14, (l) => argent(l.reste)], ['devise', 9, (l) => l.devise], ['echeance', 12, (l) => jour(l.echeance)],
      ['ttn', 20, (l) => titre(`${X}.ttn.${l.ttn}`)]]),
    feuille('reglements', t.reglements, [['date', 12, (l) => jour(l.date)], ['client', 34, (l) => l.client], ['facture', 16, (l) => l.facture], ['moyen', 16, (l) => titre(`${X}.moyen.${MOYENS.has(l.moyen) ? l.moyen : 'autre'}`)],
      ['reference', 22, (l) => l.reference], ['montant', 14, (l) => argent(l.montant)], ['devise', 9, (l) => l.devise], ['ailleurs', 22, (l) => (l.ailleurs ? titre(`${X}.ailleurs`) : null)]]),
    feuille('impayes', t.impayes, [['client', 34, (l) => l.client], ['facture', 16, (l) => l.facture], ['echeance', 12, (l) => jour(l.echeance)], ['retard', 14, (l) => l.retard || null], ['net', 14, (l) => argent(l.net)],
      ['avoirs', 14, (l) => argent(l.avoirs)], ['regle', 14, (l) => argent(l.regle)], ['reste', 14, (l) => argent(l.reste)], ['devise', 9, (l) => l.devise]]),
    feuille('abonnements', t.abonnements, [['client', 34, (l) => l.client], ['offre', 22, (l) => (l.cabinet ? titre(`${X}.cabinet`) : l.offre ? titre(`console.ecran.abo.offre.${l.offre}`) : null)],
      ['periodicite', 22, (l) => (l.periodicite ? titre(`${X}.periodicite.${l.periodicite}`) : null)], ['etat', 16, (l) => titre(`${X}.etat.${l.etat}`)], ['jusqu_au', 14, (l) => jour(l.jusquAu)], ['prochaine', 22, (l) => argent(l.prochaineHt)]]),
    feuille('couts', t.couts, [['mois', 14, (l) => maj(moisEnMots(l.mois))], ['cout', 30, (l) => l.libelle], ['d_apres', 36, (l) => l.dApres], ['montant_ttc', 16, (l) => argent(l.montant)]]),
  ];
}
const MOYENS: ReadonlySet<string> = new Set(['konnect', 'virement', 'cheque', 'especes', 'traite', 'carte', 'en_ligne']);
export const nomDuFichier = (du: string, au: string) => `${dire(`${X}.fichier`)}-${du}${du === au ? '' : `-${dire(`${X}.a`)}-${au}`}.xlsx`;
