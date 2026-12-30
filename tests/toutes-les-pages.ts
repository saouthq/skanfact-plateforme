// Une liste de la console lue en entier, page après page : le serveur n'en rend que deux cents à la fois, et la base que les essais partagent en a plus. Un essai qui
// cherche SA ligne dans la première page tombe le jour où d'autres essais ont créé assez d'entreprises avant lui (GitHub, le 31/12/2026).
export async function toutesLesPages<L>(lire: (chemin: string) => Promise<{ corps: Record<string, unknown> }>, chemin: string): Promise<L[]> {
  const lignes: L[] = [];
  for (let debut: number | null = 0; debut !== null;) {
    const page = (await lire(`${chemin}${chemin.includes('?') ? '&' : '?'}limite=200&debut=${debut}`)).corps as unknown as { lignes: L[]; suite: number | null };
    lignes.push(...page.lignes);
    debut = page.suite;
  }
  return lignes;
}
