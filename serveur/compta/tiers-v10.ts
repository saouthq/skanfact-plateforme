// (1.390.344) La fiche du serveur (socle.tiers) d'un client ou d'un fournisseur du dossier, par son identifiant v10 : celle
// qu'une écriture nomme en `tiers`. Une facture émise ou un achat la crée déjà ; une reprise (la créance d'une opération
// diverse, l'encaissement d'une facture d'avant SkanFact, un mouvement vers un client) peut arriver avant eux : elle la crée
// alors, à partir de la fiche du dossier, sans rien changer à une fiche qui existe (sauf y ajouter le rôle).

import { requetes, type Transaction } from '../base.ts';
import { estObjet } from '../v10/lecture.ts';
import { adresseImprimee } from '../v10/teif.ts';

const texteOuNul = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

export async function ficheDuTiersV10(tx: Transaction, entreprise: string, sorte: 'client' | 'fournisseur', ref: string): Promise<string | null> {
  if (!ref) return null;
  const db = requetes(tx);
  const role = sorte === 'client' ? 'client' : 'fournisseur';
  const deja = await db.selectFrom('socle.tiers').select(['id', 'roles']).where('entreprise', '=', entreprise).where('ref_v10', '=', ref).executeTakeFirst();
  if (deja) {
    if (!deja.roles.includes(role)) await db.updateTable('socle.tiers').set({ roles: [...deja.roles, role], modifie_le: new Date() }).where('id', '=', deja.id).execute();
    return deja.id;
  }
  const objet = await db.selectFrom('socle.dossier_v10').select('contenu').where('entreprise', '=', entreprise)
    .where('collection', '=', sorte === 'client' ? 'clients' : 'suppliers').where('cle', '=', ref).executeTakeFirst();
  if (!objet || !estObjet(objet.contenu)) return null;
  const t = objet.contenu;
  const identifiant = texteOuNul(t.matricule, 40);
  const fiche = {
    raison_sociale: texteOuNul(t.name, 300) ?? '—', identifiant, type_identifiant: identifiant ? 'matricule' : null,
    adresse: texteOuNul(adresseImprimee(t), 1000), email: texteOuNul(t.email, 300), telephone: texteOuNul(t.phone, 40),
  };
  // Deux envois simultanés pour le même tiers neuf : le second retrouve la fiche du premier (contrainte tiers_ref_v10).
  await db.insertInto('socle.tiers').values({ entreprise, nature: 'societe', ...fiche, pays: 'TN', roles: [role], ref_v10: ref })
    .onConflict((oc) => oc.columns(['entreprise', 'ref_v10']).where((eb) => eb.not(eb('ref_v10', 'is', null))).doNothing()).execute();
  return (await db.selectFrom('socle.tiers').select('id').where('entreprise', '=', entreprise).where('ref_v10', '=', ref).executeTakeFirst())?.id ?? null;
}
