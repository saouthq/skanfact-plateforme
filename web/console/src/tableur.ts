// Un fichier pour un tableur en français (point-virgule, virgule décimale), le même pour la liste des clients et le journal. Il se fabrique dans le navigateur et se
// télécharge sur l'ordinateur ; rien ne part ailleurs.

// Un texte qui commence par =, +, - ou @ se lirait comme un calcul : une apostrophe devant le garde en texte (la règle des exports de l'application,
// `csvDangereux` de modules/socle/moteur/compta-1.js). Un nombre n'est pas un texte : il passe tel quel.
export function celluleCsv(v: string | number | null): string {
  if (typeof v === 'number') return String(v);
  const t = v ?? '', sur = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return /[";\n\r]/.test(sur) ? `"${sur.replace(/"/g, '""')}"` : sur;
}
export const lignesCsv = (lignes: readonly (readonly (string | number | null)[])[]): string => lignes.map((l) => l.map(celluleCsv).join(';')).join('\r\n');

export function telechargerCsv(nom: string, lignes: readonly (readonly (string | number | null)[])[]): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', lignesCsv(lignes)], { type: 'text/csv;charset=utf-8' }));
  a.download = `${nom}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
