// L'ouverture d'un ZIP, pour lire un classeur (.xlsx, .ods) : décision de Skander du 15/12/2026 (« Importer avec l'IA »,
// docs/cadrage/README.md). Un classeur est un ZIP de XML ; on le lit sur nos serveurs, sans bibliothèque de plus.
//
// Ce qu'un ZIP reçu d'inconnu a de piégeux, et que ce lecteur tient :
//  - la liste des fichiers est À LA FIN (le répertoire central) : on la cherche depuis la fin, jamais en devinant ;
//  - un fichier compressé peut gonfler mille fois (une « bombe ») : chaque fichier est borné en taille décompressée, et
//    le total aussi, AVANT de décompresser (zlib s'arrête de lui-même à la borne) ;
//  - un fichier chiffré, une méthode inconnue : refusés en le disant, jamais lus de travers.

import zlib from 'node:zlib';

export const LIMITES_ZIP = { entrees: 4_000, parFichier: 64 * 1_048_576, total: 160 * 1_048_576 };

export class ZipIllisible extends Error {}

export type EntreeZip = { nom: string; taille: number; lire: () => Buffer };

// La liste des fichiers d'un ZIP ; chacun se décompresse à la demande (`lire`), borné.
export function ouvrirZip(octets: Buffer, limites = LIMITES_ZIP): EntreeZip[] {
  // La fin du répertoire central : sa signature, dans les 64 Ko + 22 octets de la fin (le commentaire du ZIP).
  const fin = octets.length;
  let eocd = -1;
  for (let i = fin - 22; i >= Math.max(0, fin - 22 - 65_535); i--) {
    if (octets.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipIllisible('ce n\'est pas un fichier ZIP entier');
  const nombre = octets.readUInt16LE(eocd + 10);
  const taille = octets.readUInt32LE(eocd + 12);
  const debut = octets.readUInt32LE(eocd + 16);
  if (nombre > limites.entrees) throw new ZipIllisible(`il contient ${nombre} fichiers`);
  if (debut + taille > fin) throw new ZipIllisible('sa table des fichiers sort du fichier');
  const entrees: EntreeZip[] = [];
  let total = 0;
  let p = debut;
  for (let k = 0; k < nombre; k++) {
    if (p + 46 > fin || octets.readUInt32LE(p) !== 0x02014b50) throw new ZipIllisible('sa table des fichiers est abîmée');
    const drapeaux = octets.readUInt16LE(p + 8);
    const methode = octets.readUInt16LE(p + 10);
    const compresse = octets.readUInt32LE(p + 20);
    const decompresse = octets.readUInt32LE(p + 24);
    const lnom = octets.readUInt16LE(p + 28), lextra = octets.readUInt16LE(p + 30), lcomm = octets.readUInt16LE(p + 32);
    const local = octets.readUInt32LE(p + 42);
    const nom = octets.subarray(p + 46, p + 46 + lnom).toString('utf8');
    p += 46 + lnom + lextra + lcomm;
    if (nom.endsWith('/')) continue;
    if (drapeaux & 1) throw new ZipIllisible('il est protégé par un mot de passe');
    if (decompresse > limites.parFichier) throw new ZipIllisible(`« ${nom.slice(0, 80)} » y est trop gros`);
    total += decompresse;
    if (total > limites.total) throw new ZipIllisible('il est trop gros une fois ouvert');
    entrees.push({
      nom, taille: decompresse,
      lire: () => {
        if (local + 30 > fin || octets.readUInt32LE(local) !== 0x04034b50) throw new ZipIllisible(`« ${nom.slice(0, 80)} » y est abîmé`);
        const d = local + 30 + octets.readUInt16LE(local + 26) + octets.readUInt16LE(local + 28);
        const brut = octets.subarray(d, d + compresse);
        if (methode === 0) return Buffer.from(brut.subarray(0, limites.parFichier));
        if (methode !== 8) throw new ZipIllisible(`« ${nom.slice(0, 80)} » y est compressé d'une façon inconnue`);
        try { return zlib.inflateRawSync(brut, { maxOutputLength: Math.min(limites.parFichier, Math.max(decompresse, 1)) }); } catch {
          throw new ZipIllisible(`« ${nom.slice(0, 80)} » y est abîmé ou plus gros qu'annoncé`);
        }
      },
    });
  }
  return entrees;
}
