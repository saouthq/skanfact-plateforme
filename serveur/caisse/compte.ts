// Le compte d'un client, à la caisse (1.390.371 ; docs/caisse.md, « Sur le compte du client »). L'épicier note, le client paie
// à la fin du mois. Un ticket « sur le compte » est une vente comme une autre, que le client doit encore : ses livres, ses
// relances et sa fiche la voient déjà, parce qu'un ticket est une facture de la série des tickets. Ce module dit au comptoir
// ce que le client doit, juge si on peut lui en laisser plus, et encaisse ce qu'il règle.
//
//   - Le crédit s'accorde à l'avance : l'encours autorisé de la fiche du client (`creditLimit`). Dedans, le caissier vend ;
//     au-delà, ou sans encours fixé, le code d'un responsable présent.
//   - Un règlement solde les pièces les plus anciennes d'abord, jamais plus que ce qui est dû.
//   - Le calcul est celui de l'écran (`encoursClient`, `invoiceBalance` de core.js), sur le dossier lu en base.

import { z } from 'zod';
import { versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { tracer } from '../trace.ts';
import { appliquer } from '../v10/dossier.ts';
import { sansCeQuIlNeLitPas } from '../v10/droits.ts';
import { enNombreV10 } from '../v10/lecture.ts';
import { codeDeLEcran, commeLaV10 } from '../v10/teif.ts';
import { rendre, t } from '../../textes/index.ts';
import { compteDuTiroir } from './sortie.ts';
import './textes.ts';

type Json = Record<string, unknown>;
type Core = {
  migrateData: (d: Json) => Json;
  invoiceBalance: (doc: Json, data: Json, company: Json) => { remaining: number };
  encoursClient: (data: Json, client: string, company: Json) => { total: number };
};
const C = () => codeDeLEcran<Core>('core.js');
export type PieceDue = { cle: string; numero: string; date: string; reste: bigint; revision: number; rang: number | null; contenu: Json };

// Ce que le client doit : ses factures et ses tickets émis, dans la devise de l'entreprise, la plus ancienne d'abord. Son encours se
// lit sur les mêmes pièces que l'écran : les siennes, celles d'avant SkanFact, et la facture d'un de ses bons faite à un autre nom.
export async function compteDuClient(tx: Transaction, ent: string, client: string, decimales: number) {
  const lignes = (await tx.query(`select collection, cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1
      and ((collection in ('documents', 'ventesAvant') and contenu->>'clientId' = $2) or (collection = 'clients' and cle = $2) or (collection = '_racine' and cle = 'company')
        or (collection = 'documents' and contenu->>'fromDocId' in (select cle from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and contenu->>'clientId' = $2)))
    order by rang, cle`, [ent, client])).rows as { collection: string; cle: string; rang: number | null; revision: string; contenu: Json }[];
  const fiche = lignes.find((l) => l.collection === 'clients');
  if (!fiche) throw new Refus('caisse.compte_client_inconnu');
  const docs = lignes.filter((l) => l.collection === 'documents');
  const data = C().migrateData({ company: commeLaV10(lignes.find((l) => l.collection === '_racine')?.contenu ?? {}), clients: [commeLaV10(fiche.contenu)], documents: docs.map((d) => commeLaV10(d.contenu)),
    ventesAvant: lignes.filter((l) => l.collection === 'ventesAvant').map((d) => commeLaV10(d.contenu)) });
  const societe = (data.company ?? {}) as Json;
  const entier = (n: number) => BigInt(Math.round(n * 10 ** decimales));
  const devise = (d: Json) => !d.currency || d.currency === (societe.currency ?? 'DT');
  const pieces: PieceDue[] = [];
  for (const d of (data.documents as Json[]) ?? []) {
    if (d.clientId !== client || d.type !== 'facture' || d.status === 'brouillon' || d.status === 'annulée' || !d.number || !devise(d)) continue;
    const reste = entier(C().invoiceBalance(d, data, societe).remaining);
    const l = docs.find((x) => x.cle === d.id);
    if (reste > 0n && l) pieces.push({ cle: l.cle, numero: String(d.number), date: String(d.date ?? ''), reste, revision: Number(l.revision), rang: l.rang, contenu: l.contenu });
  }
  pieces.sort((a, b) => a.date.localeCompare(b.date) || a.numero.localeCompare(b.numero));
  const c = commeLaV10(fiche.contenu) as Json;
  const plafond = Number(c.creditLimit) || 0;
  return { nom: String(c.name ?? ''), plafond: plafond > 0 ? entier(plafond) : null, encours: entier(C().encoursClient(data, client, societe).total), du: pieces.reduce((x, p) => x + p.reste, 0n), pieces };
}

// Peut-on laisser ce montant sur son compte sans l'accord d'un responsable ? `null` : oui. Sinon, les mots du refus.
export async function creditAuDela(tx: Transaction, ent: string, client: string, montant: bigint, decimales: number): Promise<{ motif: string; valeurs: Record<string, string> } | null> {
  const c = await compteDuClient(tx, ent, client, decimales);
  const m = (n: bigint) => versTexte(n, decimales).replace('.', ',');
  if (c.plafond === null) return { motif: 'caisse.credit_sans_encours', valeurs: { client: c.nom, montant: m(montant) } };
  return c.encours + montant > c.plafond ? { motif: 'caisse.credit_depasse', valeurs: { client: c.nom, encours: m(c.encours), montant: m(montant), plafond: m(c.plafond) } } : null;
}

type Outils = {
  sessionOuverte: (tx: Transaction, entreprise: string, appareil: string | null) => Promise<{ id: string; appareil: string; appareil_nom: string; qui: string; compte: string | null } | undefined>;
  deviseDe: (tx: Transaction, entreprise: string) => Promise<{ devise: string; decimales: number }>;
  lireMontant: (valeur: string, decimales: number) => bigint;
};

export function routesCompte({ sessionOuverte, deviseDe, lireMontant }: Outils): Route<never>[] {
  // Le client d'un ticket, pour un caissier (1.390.371) : il ne lit pas les fiches (03 § 2.1), et « Le client » de sa caisse
  // n'en montrait aucun. Il reçoit de quoi le choisir et lui vendre à SON prix : le nom, le téléphone (deux Mohamed), sa liste de
  // prix, son délai, la langue de son reçu (1.390.395). Rien d'autre de sa fiche.
  const choisir: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/clients', geste: 'caisse.compte.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const lignes = (await tx.query(`select cle, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'clients'
          and coalesce(contenu->>'archived', '') <> 'true' order by rang, cle`, [params.entreprise ?? ''])).rows as { cle: string; contenu: Json }[];
      const GARDES = ['name', 'phone', 'categorieTarif', 'paymentTermsDays', 'paymentTermsEom', 'currency', 'lang'];
      return { corps: { clients: lignes.map((l) => ({ id: l.cle, ...Object.fromEntries(GARDES.filter((k) => l.contenu[k] !== undefined).map((k) => [k, l.contenu[k]])) })) } };
    },
  };
  const voir: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/compte/:client', geste: 'caisse.compte.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const { decimales } = await deviseDe(tx, ent);
      const c = await compteDuClient(tx, ent, params.client ?? '', decimales);
      const m = (n: bigint) => versTexte(n, decimales);
      return { corps: { nom: c.nom, du: m(c.du), encours: m(c.encours), plafond: c.plafond === null ? null : m(c.plafond), pieces: c.pieces.map((p) => ({ numero: p.numero, date: p.date, reste: m(p.reste) })) } };
    },
  };
  const regler: Route<{ id: string; montant: string; mode: 'especes' | 'carte' | 'cheque' }> = {
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/compte/:client/regler', geste: 'caisse.compte.regler',
    corps: z.object({ id: z.uuid(), montant: z.string().trim().min(1).max(30), mode: z.enum(['especes', 'carte', 'cheque']) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const client = params.client ?? '';
      const s = await sessionOuverte(tx, ent, qui.appareil);
      if (!s) throw new Refus('caisse.compte_fermee', { bouton: 'caisse.session.ouvrir' });
      if (s.appareil !== qui.appareil) throw new Refus('caisse.compte_ailleurs', { valeurs: { appareil: s.appareil_nom, qui: s.qui } });
      if (!(await tx.query('select 1 from caisse.session where id = $1 and fermee_le is null for update', [s.id])).rowCount) throw new Refus('caisse.compte_fermee', { bouton: 'caisse.session.ouvrir' });
      const { decimales } = await deviseDe(tx, ent);
      const m = (n: bigint) => versTexte(n, decimales);
      const c = await compteDuClient(tx, ent, client, decimales);
      // Renvoyé après une réponse perdue : il a déjà compté.
      if ((await tx.query('select 1 from caisse.tiroir where id = $1 and entreprise = $2', [corps.id, ent])).rowCount) return { corps: { du: m(c.du), documents: [] } };
      const montant = lireMontant(corps.montant, decimales);
      if (montant <= 0n) throw new Refus('caisse.tiroir_zero');
      if (montant > c.du) throw new Refus('caisse.compte_trop', { valeurs: { client: c.nom, du: m(c.du).replace('.', ','), montant: m(montant).replace('.', ',') } });
      const compte = corps.mode === 'especes' ? await compteDuTiroir(tx, ent, s.compte)
        : (await tx.query(`select cle from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and coalesce(contenu->>'kind', 'banque') <> 'caisse' and coalesce(contenu->>'archived', '') <> 'true'
            order by (contenu->>'isDefault' = 'true') desc nulls last, rang, cle limit 1`, [ent])).rows[0]?.cle as string | undefined;
      if (!compte) throw new Refus(corps.mode === 'especes' ? 'caisse.tiroir_sans_compte' : 'caisse.tiroir_sans_banque');

      // La trace d'abord : `suivreLeTiroir` note l'argent quand le dossier s'écrit.
      await tx.query(`insert into caisse.tiroir (id, entreprise, session, nature, montant, motif, mode, fait_par) values ($1, $2, $3, 'reglement', $4, $5, $6, socle.moi())`,
        [corps.id, ent, s.id, montant.toString(), c.nom.slice(0, 200), corps.mode]);
      let reste = montant;
      const changements = [];
      for (const [i, p] of c.pieces.entries()) {
        if (reste === 0n) break;
        const part = reste < p.reste ? reste : p.reste;
        reste -= part;
        const deja = Array.isArray(p.contenu.payments) ? p.contenu.payments as unknown[] : [];
        changements.push({ collection: 'documents', cle: p.cle, rang: p.rang, revision: p.revision, contenu: { ...p.contenu, payments: [...deja,
          { id: `caisse-${corps.id}-${i}`, date: aujourdhuiATunis(), amount: enNombreV10(m(part)), method: corps.mode, accountId: compte, reference: '', note: rendre(t('caisse.compte_note'), 'fr') }] } });
      }
      const ecrits = await appliquer(tx, ent, qui.utilisateur, changements, { serveur: true });
      await tracer(tx, ent, 'caisse.compte.regler', { type: 'session_caisse', id: s.id }, null, { client: c.nom, montant: m(montant), mode: corps.mode, pieces: c.pieces.slice(0, changements.length).map((p) => p.numero) });
      return { corps: { du: m(c.du - montant), documents: await sansCeQuIlNeLitPas(tx, ent, qui.utilisateur, changements.map((x, i) => ({ cle: x.cle, rang: x.rang, revision: ecrits[i]?.revision ?? x.revision + 1, contenu: x.contenu, numero: c.pieces[i]?.numero ?? '' }))) } };
    },
  };
  return [choisir as unknown as Route<never>, voir as unknown as Route<never>, regler as unknown as Route<never>];
}
