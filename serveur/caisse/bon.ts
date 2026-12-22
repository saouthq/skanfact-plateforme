// Le bon d'achat (1.390.375 ; docs/caisse.md, « Le bon d'achat »). Un client rend un article et ne veut rien d'autre
// aujourd'hui : au lieu de l'argent, il repart avec un bon, et paie avec un autre jour.
//
//   - Un bon est un avoir dont l'argent n'est pas encore rendu : le ticket d'origine reste en trop-perçu de cette somme.
//   - S'en servir, c'est rendre l'argent sur l'ancien ticket et l'encaisser sur le nouveau, dans le même geste : un règlement
//     « bon » négatif sur l'un, positif sur l'autre, au compte de caisse. Le tiroir ne bouge pas, le Z le compte à part.
//   - Il sert en une ou plusieurs fois : son reste descend. Deux postes ne le dépensent pas deux fois (la ligne se verrouille).

import { randomInt } from 'node:crypto';
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { appliquer } from '../v10/dossier.ts';
import { enNombreV10, nombreEnTexte } from '../v10/lecture.ts';
import { resteAvant } from '../ventes/porte.ts';
import { rendre, t } from '../../textes/index.ts';
import { compteDuTiroir } from './sortie.ts';
import './textes.ts';

type Json = Record<string, unknown>;

// Le chiffre de contrôle de l'EAN-8 : une faute de frappe ne tombe pas sur le bon d'un autre.
export const cleEan8 = (sept: string) => String((10 - ([...sept].reduce((s, c, i) => s + Number(c) * (i % 2 ? 1 : 3), 0) % 10)) % 10);
const nouveauCode = () => { const sept = `2${String(randomInt(1_000_000)).padStart(6, '0')}`; return sept + cleEan8(sept); };

export async function creerBon(tx: Transaction, ent: string, b: { session: string; avoir: string; ticket: string; montant: bigint }): Promise<string> {
  for (let essai = 0; essai < 20; essai++) {
    const code = nouveauCode();
    const r = await tx.query(`insert into caisse.bon (entreprise, session, code, avoir, ticket, montant, reste, cree_par)
      select $1, $2, $3, a.id, k.id, $4, $4, socle.moi() from ventes.piece a, ventes.piece k
       where a.entreprise = $1 and a.ref_v10 = $5 and k.entreprise = $1 and k.ref_v10 = $6
      on conflict (entreprise, code) do nothing`, [ent, b.session, code, b.montant.toString(), b.avoir, b.ticket]);
    if (r.rowCount) return code;
  }
  throw new Error('aucun code de bon libre');
}

// Les paiements « bon » d'un ticket neuf : chaque bon est lu, vérifié, entamé, et l'argent sort de l'ancien ticket. Rend les
// tickets d'origine, changés.
export async function payerParBon(tx: Transaction, ent: string, qui: string, tk: { piece: string; numero: string; paiements: Json[]; decimales: number }) {
  const changes: { cle: string; rang: number | null; revision: number; contenu: Json }[] = [];
  const m = (n: bigint) => versTexte(n, tk.decimales).replace('.', ',');
  for (const p of tk.paiements.filter((x) => x.method === 'bon')) {
    const code = String(p.bon ?? '');
    const b = (await tx.query(`select b.id, b.reste::text reste, b.ticket, a.numero_texte avoir, k.ref_v10 cle, k.numero_texte origine
        from caisse.bon b join ventes.piece a on a.id = b.avoir join ventes.piece k on k.id = b.ticket
       where b.entreprise = $1 and b.code = $2 for update of b`, [ent, code])).rows[0] as { id: string; reste: string; ticket: string; avoir: string; cle: string; origine: string } | undefined;
    if (!b) throw new Refus('caisse.bon_inconnu', { valeurs: { code } });
    const montant = depuisTexte(nombreEnTexte(p.amount), tk.decimales);
    if (montant > BigInt(b.reste)) throw new Refus('caisse.bon_trop', { valeurs: { code, reste: m(BigInt(b.reste)) } });
    // L'argent a pu être rendu autrement depuis (« Rembourser » sur le ticket) : le bon ne vaut plus que ce qui reste à rendre.
    const aRendre = -BigInt(await resteAvant(tx, ent, b.ticket));
    if (aRendre < montant) throw new Refus('caisse.bon_rembourse', { valeurs: { code, origine: b.origine } });
    await tx.query('update caisse.bon set reste = reste - $2 where id = $1', [b.id, montant.toString()]);
    await tx.query('insert into caisse.bon_usage (bon, entreprise, ticket, montant, cree_par) values ($1, $2, $3, $4, socle.moi())', [b.id, ent, tk.piece, montant.toString()]);
    const d = (await tx.query(`select contenu, revision, rang from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and cle = $2`, [ent, b.cle])).rows[0] as
      { contenu: Json; revision: string; rang: number | null };
    const contenu = { ...d.contenu, payments: [...(Array.isArray(d.contenu.payments) ? d.contenu.payments as Json[] : []),
      { id: `bon-${b.id}-${tk.piece}`, date: aujourdhuiATunis(), amount: enNombreV10(versTexte(-montant, tk.decimales)), method: 'bon', accountId: p.accountId, reference: b.avoir,
        note: rendre(t('caisse.bon_note', { numero: tk.numero }), 'fr') }] };
    const [ecrit] = await appliquer(tx, ent, qui, [{ collection: 'documents', cle: b.cle, rang: d.rang, revision: Number(d.revision), contenu }], { serveur: true });
    changes.push({ cle: b.cle, rang: d.rang, revision: ecrit?.revision ?? Number(d.revision) + 1, contenu });
  }
  return changes;
}

// Les paiements d'un ticket tels qu'ils se gardent : des espèces et un bon vont au tiroir de la caisse qui encaisse, quoi que
// l'écran envoie (1.390.376 : chaque caisse a le sien). Le même bon
// ne sert pas deux fois sur un ticket, et il lui faut le réseau : ce qu'il en reste ne se lit qu'ici.
export async function verifierLesBons(tx: Transaction, ent: string, paiements: Json[], horsLigne: boolean, tiroir: string | null): Promise<Json[]> {
  const bons = paiements.filter((p) => p.method === 'bon');
  if (!paiements.some((p) => p.method === 'bon' || p.method === 'especes')) return paiements;
  if (bons.length && horsLigne) throw new Refus('caisse.bon_hors_ligne');
  if (new Set(bons.map((p) => p.bon)).size !== bons.length) throw new Refus('caisse.paiement_part');
  const compte = await compteDuTiroir(tx, ent, tiroir);
  if (!compte && bons.length) throw new Refus('caisse.tiroir_sans_compte');
  return paiements.map((p) => (compte && (p.method === 'bon' || p.method === 'especes') ? { ...p, accountId: compte } : p));
}

export function routesBon({ deviseDe, estResponsable }: {
  deviseDe: (tx: Transaction, entreprise: string) => Promise<{ devise: string; decimales: number }>;
  estResponsable: (tx: Transaction, entreprise: string) => Promise<boolean>;
}): Route<never>[] {
  const lire: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/bon/:code', geste: 'caisse.bon.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '', code = String(params.code ?? '');
      const { decimales } = await deviseDe(tx, ent);
      const b = (await tx.query(`select b.montant::text montant, b.reste::text reste, b.cree_le, a.numero_texte avoir from caisse.bon b join ventes.piece a on a.id = b.avoir
        where b.entreprise = $1 and b.code = $2`, [ent, code])).rows[0] as { montant: string; reste: string; cree_le: Date; avoir: string } | undefined;
      if (!b) throw new Refus('caisse.bon_inconnu', { valeurs: { code } });
      if (b.reste === '0') throw new Refus('caisse.bon_fini', { valeurs: { code } });
      return { corps: { code, montant: versTexte(BigInt(b.montant), decimales), reste: versTexte(BigInt(b.reste), decimales), avoir: b.avoir, le: b.cree_le } };
    },
  };
  // Les bons encore à dépenser. Leur code vaut de l'argent : le propriétaire et l'administrateur seuls les lisent tous.
  const tous: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/bons', geste: 'caisse.bon.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      if (!(await estResponsable(tx, ent))) throw new Refus('caisse.bons_responsable');
      const { decimales } = await deviseDe(tx, ent);
      const l = (await tx.query(`select b.code, b.montant, b.reste, b.cree_le, a.numero_texte avoir, coalesce(sum(b.reste) over (), 0)::text total, count(*) over ()::int nombre
          from caisse.bon b join ventes.piece a on a.id = b.avoir where b.entreprise = $1 and b.reste > 0 order by b.cree_le desc limit 200`, [ent])).rows as
        { code: string; montant: string; reste: string; cree_le: Date; avoir: string; total: string; nombre: number }[];
      const x = (n: string) => versTexte(BigInt(n), decimales);
      return { corps: { nombre: l[0]?.nombre ?? 0, total: x(l[0]?.total ?? '0'), bons: l.map((b) => ({ code: b.code, montant: x(b.montant), reste: x(b.reste), avoir: b.avoir, le: b.cree_le })) } };
    },
  };
  return [lire as unknown as Route<never>, tous as unknown as Route<never>];
}
