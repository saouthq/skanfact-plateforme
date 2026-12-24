// (1.390.417) Ce que l'entreprise a versé et retenu à ses fournisseurs dans l'année : la part des achats dans la déclaration
// annuelle de l'employeur (moteur/employeur.ts). Les mêmes pièces que le fichier TEJ de chaque mois, plus les honoraires, les
// commissions et le travail occasionnel de l'année que personne n'a encore payés ni retenus.

import { naturesDues } from '../../moteur/employeur.ts';
import type { Transaction } from '../base.ts';
import { famillesDeLaPeriode, naturesDuMois, type FamillesLues } from './tej.ts';

export type VersementsDeLAnnee = FamillesLues & { natures: { code: string; libelle: string; tej: string; taux: bigint }[] };
export async function versementsDeLAnnee(tx: Transaction, entreprise: string, annee: number): Promise<VersementsDeLAnnee> {
  const natures = await naturesDuMois(tx, entreprise, `${annee}-12`) ?? [];
  const lues = await famillesDeLaPeriode(tx, entreprise, `${annee}-01-01`, `${annee + 1}-01-01`, naturesDues(String(annee)));
  return { ...lues, natures: natures.map((n) => ({ code: n.code, libelle: n.libelle, tej: n.tej, taux: BigInt(n.taux) })) };
}
