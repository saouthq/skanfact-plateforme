// Un numéro comme on le dit au téléphone : « 21 600 105 » en Tunisie. Un numéro d'ailleurs garde son indicatif et reste tel qu'il est écrit : où couper
// change d'un pays à l'autre. Et le lien qui l'appelle, d'un doigt.
export function telephoneLisible(brut: string): string {
  const local = /^(?:(?:\+|00)216)?(\d{2})(\d{3})(\d{3})$/.exec(brut.replace(/[\s().-]/g, ''));
  return local ? `${local[1]} ${local[2]} ${local[3]}` : brut.trim();
}
export const lienDuTelephone = (brut: string) => `tel:${brut.replace(/[^\d+]/g, '')}`;
