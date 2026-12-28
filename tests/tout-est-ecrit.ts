// Attendre que tout ce qui précède soit fini (1.390.460). Une relecture « depuis » rend ce qui a été écrit depuis la plus vieille transaction
// encore en cours dans TOUTE la grappe de bases : une autre suite d'essais qui écrit au même moment fait relire, à raison, un objet posé juste
// avant. Un essai qui COMPTE ce qui est relu prend donc sa marque quand plus rien d'avant n'est en cours ; sinon il tombait une fois sur dix,
// dès que deux suites tournaient sur la même machine.
type Base = { query: (texte: string) => Promise<{ rows: Record<string, unknown>[] }> };

export async function quandToutEstEcrit(base: Base, attente = 30_000): Promise<void> {
  const lire = async (quoi: string) => BigInt(String((await base.query(`select (${quoi})::text x`)).rows[0]?.x));
  const maintenant = await lire('pg_current_xact_id()'), fin = Date.now() + attente;
  while (await lire('pg_snapshot_xmin(pg_current_snapshot())') <= maintenant) {
    if (Date.now() > fin) throw new Error('une transaction d\'avant ne finit pas');
    await new Promise((ok) => setTimeout(ok, 25));
  }
}
