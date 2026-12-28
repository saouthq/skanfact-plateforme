// Le prénom de quelqu'un, celui qu'on écrit après « Bonjour ». Un titre n'en est pas un : « Dr Ines Hamdi » se dit « Ines »
// (la console écrivait « Réponds à Dr… » et demandait l'accès « à Dr »). « Mme Hamdi », sans prénom, se dit en entier.
const TITRES = /^(dr|docteur|me|ma[iî]tre|pr|professeur|m|mr|mme|mlle|hadj|haj|si|lella|lalla)\.?$/i;
export function prenomDe(nom: string): string {
  const mots = nom.trim().split(/\s+/);
  if (!TITRES.test(mots[0] ?? '')) return mots[0] ?? nom;
  return mots.length > 2 ? mots[1] ?? nom : nom.trim();
}
