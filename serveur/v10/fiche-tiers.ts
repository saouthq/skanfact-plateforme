// La fiche du serveur (socle.tiers) d'un client ou d'un fournisseur du dossier v10 : une seule lecture, que l'achat enregistré
// (serveur/v10/achats.ts) et la reprise (serveur/compta/tiers-v10.ts) partagent.
//
// (1.390.416) Un fournisseur dit aussi qui il est pour l'administration : un matricule, ou, pour une personne qui n'en a pas (le
// propriétaire d'un local), sa carte d'identité et sa date de naissance ; et s'il est à l'étranger. Le fichier TEJ le demande.

import { deviseV10, estJour, type Json } from './lecture.ts';
import { adresseImprimee } from './teif.ts';

const texte = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

// À l'étranger : sa fiche le dit (`resident`), sinon sa devise, comme `fournisseurEtranger` de l'écran (core-1.js).
const etranger = (t: Json) => (typeof t.resident === 'boolean' ? !t.resident : deviseV10(t.currency) !== 'TND');

export function ficheDuTiers(sorte: 'client' | 'fournisseur', t: Json) {
  const matricule = texte(t.matricule, 40), cin = sorte === 'fournisseur' && !matricule ? texte(t.cin, 40) : null;
  return {
    raison_sociale: texte(t.name, 300) ?? '—', identifiant: matricule ?? cin, type_identifiant: matricule ? 'matricule' : cin ? 'cin' : null,
    nature: sorte === 'fournisseur' && etranger(t) ? 'etranger' : cin ? 'personne' : 'societe',
    naissance: cin && estJour(t.naissance) && t.naissance >= '1900-01-01' ? t.naissance : null,
    adresse: texte(adresseImprimee(t), 1000), email: texte(t.email, 300), telephone: texte(t.phone, 40),
  };
}
