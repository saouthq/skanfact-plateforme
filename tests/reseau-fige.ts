// Un réseau qui est là et ne donne plus rien (01/01/2027 ; docs/hors-ligne.md, H20) : une antenne saturée, un tunnel, un portail d'hôtel. Un relais TCP entre le
// navigateur et le serveur, qu'on fige : les connexions s'ouvrent, rien n'en sort, et le navigateur se croit en ligne. Relâché, tout repart, dans l'ordre.
// (`setOffline` de Playwright, lui, dit au navigateur qu'il n'a plus de réseau, et n'atteint pas le service des écrans.)
// `couper` : le serveur ne répond plus du tout. Le faire par `page.route` sur une page déjà ouverte laisse passer la demande partie aussitôt (tests/web/outils-interception.ts).
//
// Le navigateur va à l'adresse du relais comme à celle du serveur : aucun réglage de mandataire.

import net from 'node:net';

export type ReseauFige = {
  adresse: string;
  /** Plus rien ne passe ; `retour` : le serveur reçoit encore ce qu'on lui envoie, ses réponses n'arrivent plus. */
  figer: (sens?: 'tout' | 'retour') => void;
  relacher: () => void;
  /** Le serveur ne répond plus : chaque connexion, ouverte ou nouvelle, se coupe aussitôt, jusqu'à `relacher`. */
  couper: () => void;
  /** Ce qui est en route se perd : les connexions se coupent. */
  perdre: () => void;
  /** Les réponses arrivent, mais à ce débit-là (octets par seconde ; 0 : sans limite). */
  ralentir: (debit: number) => void;
  fermer: () => Promise<void>;
};

const MORCEAU = 2048;

export async function reseauFige(cible: string): Promise<ReseauFige> {
  const u = new URL(cible), prises = new Set<net.Socket>();
  const ouvert = { aller: true, retour: true };
  let coupe = false;
  let attente: { sens: 'aller' | 'retour'; geste: () => void }[] = [], debit = 0, libre = 0;
  // Des octets, ou la fin d'une connexion : figé, le navigateur n'apprend pas non plus que le serveur a raccroché.
  const passer = (sens: 'aller' | 'retour', vers: net.Socket, b: Buffer | null) => {
    const geste = () => { if (vers.destroyed) return; if (b) vers.write(b); else vers.end(); };
    if (ouvert[sens]) geste(); else attente.push({ sens, geste });
  };
  const relais = net.createServer({ allowHalfOpen: true }, (client) => {
    if (coupe) { client.destroy(); return; }
    const serveur = net.connect({ port: Number(u.port), host: u.hostname, allowHalfOpen: true });
    prises.add(client); prises.add(serveur);
    client.on('data', (b) => passer('aller', serveur, b));
    serveur.on('data', (b) => {
      if (!debit) { passer('retour', client, b); return; }
      for (let i = 0; i < b.length; i += MORCEAU) {
        const m = b.subarray(i, i + MORCEAU);
        libre = Math.max(libre, Date.now()) + (m.length / debit) * 1000;
        setTimeout(() => passer('retour', client, m), libre - Date.now());
      }
    });
    client.on('end', () => passer('aller', serveur, null));
    serveur.on('end', () => setTimeout(() => passer('retour', client, null), Math.max(0, libre - Date.now())));
    for (const s of [client, serveur]) { s.on('error', () => { client.destroy(); serveur.destroy(); }); s.on('close', () => { prises.delete(s); }); }
  });
  await new Promise<void>((ok) => relais.listen(0, '127.0.0.1', ok));
  const { port } = relais.address() as net.AddressInfo;
  const perdre = () => { attente = []; for (const p of prises) p.destroy(); };
  return {
    adresse: `http://127.0.0.1:${port}`,
    figer: (sens = 'tout') => { ouvert.retour = false; if (sens === 'tout') ouvert.aller = false; },
    relacher: () => { coupe = false; ouvert.aller = true; ouvert.retour = true; const a = attente; attente = []; for (const x of a) x.geste(); },
    couper: () => { coupe = true; perdre(); },
    perdre,
    ralentir: (d) => { debit = d; },
    fermer: async () => { perdre(); await new Promise<void>((ok) => relais.close(() => ok())); },
  };
}
