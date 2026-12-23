// Les numéros de série suivent leur pièce, au serveur (1.390.399, Skander, 23/12/2026 ; docs/droits-dossier.md, « Le numéro de
// série d'une vente »).
//
// Une unité (`serials`) est en stock, ou sortie par une facture ou un bon de livraison (`outDocId`). Deux règles :
//   - qui vend sans tenir le stock dit quelle unité part avec quelle pièce, et rien d'autre d'elle. Une facture émise garde ses
//     numéros, par son bon de livraison aussi ; elle reçoit celui qui manque, pas un de plus. Ce qui ne va plus au moment où
//     l'envoi arrive (la facture émise entre-temps, le brouillon supprimé) ne bloque rien : l'unité reste comme le serveur l'a,
//     le reste s'enregistre, et la page l'apprend avec la raison (`remis`) ;
//   - quel que soit l'auteur, une pièce supprimée rend ses unités, et son client ou sa date changés sont les leurs. L'écran le
//     fait pour celles qu'il connaît ; une unité choisie depuis une autre page restait à une pièce qui n'existe plus.

import type { Transaction } from '../base.ts';
import { Refus, texteDuRefus } from '../erreurs.ts';
import { t } from '../../textes/index.ts';
import type { Changement } from './dossier.ts';
import { canonique, estObjet, nombreEnTexte, type ChangementLu, type Json } from './lecture.ts';
import './textes.ts';

// Ce que le serveur a écrit, ou gardé, d'autre que ce qu'on lui envoyait ; `motif` : pourquoi il a gardé le sien.
export type Remis = { collection: string; cle: string; revision: number; contenu: Json; motif?: unknown };

const SORTIE = ['status', 'outDocId', 'outDate', 'clientId', 'warrantyMonths'];
const fiche = (o: Json) => canonique(Object.fromEntries(Object.entries(o).filter(([k]) => !SORTIE.includes(k))));
const texte = (v: unknown) => (typeof v === 'string' ? v : '');
// La pièce qui a fait sortir l'unité ; null : en stock ; undefined : ni l'un ni l'autre (hors service, retournée, chez un client sans pièce).
const tenuePar = (o: Json): string | null | undefined => (o.status === 'vendu' && texte(o.outDocId) ? texte(o.outDocId) : o.status === 'stock' && !texte(o.outDocId) ? null : undefined);
const emise = (p: Json) => p.type === 'facture' && texte(p.number) !== '' && p.status !== 'brouillon';
const annulee = (p: Json) => /^annul/.test(texte(p.status));
const faitSortir = (p: Json) => p.type === 'facture' || p.type === 'livraison';
// Les bons de livraison qu'une facture reprend (core-2.js, `bonsDeFacture`).
const bonsDe = (p: Json): string[] => (p.type !== 'facture' ? [] : Array.isArray(p.bonsLivraison) && p.bonsLivraison.length
  ? p.bonsLivraison.map((b) => (estObjet(b) ? texte(b.id) : '')).filter(Boolean) : p.fromDocType === 'livraison' && texte(p.fromDocId) ? [texte(p.fromDocId)] : []);

type Article = { id: string; label: string; warrantyMonths: unknown };
const nomDe = (v: unknown) => texte(v).trim().toLowerCase();
// Combien d'unités de cet article la pièce vend. Une ligne sans article le désigne par son nom (core-1.js, `itemOfLine`).
function vendues(p: Json, a: Article): number {
  const lignes = Array.isArray(p.lines) ? p.lines.filter(estObjet) : [];
  return lignes.filter((l) => !l.noDiscount && l.kind !== 'titre' && (texte(l.itemId) ? l.itemId === a.id : nomDe(a.label) !== '' && nomDe(l.label) === nomDe(a.label)))
    .reduce((n, l) => n + (Number(nombreEnTexte(l.qty)) || 0), 0);
}

async function objet(tx: Transaction, entreprise: string, collection: string, cle: string, verrou = false): Promise<Json | null> {
  const o = (await tx.query(`select contenu from socle.dossier_v10 where entreprise = $1 and collection = $2 and cle = $3${verrou ? ' for update' : ''}`, [entreprise, collection, cle])).rows[0]?.contenu as unknown;
  return estObjet(o) ? o : null;
}
const articleDe = async (tx: Transaction, entreprise: string, u: Json): Promise<Article> => {
  const a = await objet(tx, entreprise, 'catalog', texte(u.itemId));
  return { id: texte(u.itemId), label: texte(a?.label), warrantyMonths: a?.warrantyMonths };
};
// La facture qui reprend ce bon : `seulementEmise`, ou n'importe laquelle qui n'est pas annulée (l'émise d'abord).
async function factureDuBon(tx: Transaction, entreprise: string, bon: string, seulementEmise: boolean): Promise<Json | null> {
  const r = await tx.query(`select contenu from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and contenu ->> 'type' = 'facture'
      and (contenu -> 'bonsLivraison' @> $2::jsonb or (contenu ->> 'fromDocType' = 'livraison' and contenu ->> 'fromDocId' = $3))`, [entreprise, JSON.stringify([{ id: bon }]), bon]);
  const f = r.rows.map((x) => x.contenu as unknown).filter(estObjet).filter((p) => !annulee(p) && bonsDe(p).includes(bon));
  return f.find(emise) ?? (seulementEmise ? null : f[0] ?? null);
}

// ── Ce que change qui vend sans tenir le stock ; ce qu'un poste retiré a remis ───────────────────────────────
// `vend` : l'unité elle-même ne se crée, ne se renomme ni ne se supprime par lui (refusé, rien n'est écrit) ; sa sortie se juge.
// Sans `vend` (une remise acceptée par un propriétaire) : la fiche entière passe, sa sortie se juge pareil, et se refuse.
export async function jugerLesUnites(tx: Transaction, entreprise: string, changements: Changement[], actuels: Map<string, { contenu: unknown; revision: number }>,
  o: { vend: boolean; remis?: Remis[] | undefined }): Promise<Set<Changement>> {
  const gardees = new Set<Changement>();
  // Une pièce de l'envoi se lit telle qu'elle y arrive ; une facture déjà émise, telle que le serveur l'a (elle est scellée).
  const piece = async (cle: string): Promise<Json | null> => {
    const c = changements.find((x) => x.collection === 'documents' && x.cle === cle), a = c ? actuels.get(`documents/${cle}`)?.contenu : undefined;
    if (!c) return objet(tx, entreprise, 'documents', cle, true);
    return estObjet(a) && emise(a) ? a : estObjet(c.contenu) ? c.contenu : null;
  };
  // Les unités que chaque facture émise a déjà reçues dans cet envoi, pour ne pas compter deux fois la même place.
  const prises = new Map<string, Set<string>>();
  const juger = async (u: Json, de: string | null | undefined, vers: string | null | undefined, cle: string, article: Article): Promise<{ refus: Refus } | { piece: Json | null }> => {
    const numero = texte(u.serial);
    if (de === undefined || vers === undefined) return { refus: new Refus('v10.serie_pas_libre', { valeurs: { serie: numero } }) };
    if (de === vers) {
      const p = vers ? await piece(vers) : null;
      return vers && !p ? { refus: new Refus('v10.serie_sans_piece', { valeurs: { serie: numero } }) } : { piece: p };
    }
    if (de) {
      const quittee = await piece(de), facture = quittee && emise(quittee) ? quittee : await factureDuBon(tx, entreprise, de, true);
      if (facture && facture.id !== vers) return { refus: new Refus('v10.serie_deja_emise', { valeurs: { serie: numero, numero: texte(facture.number) } }) };
    }
    if (!vers) return { piece: null };
    const p = await piece(vers);
    if (!p || !faitSortir(p) || annulee(p)) return { refus: new Refus('v10.serie_sans_piece', { valeurs: { serie: numero } }) };
    const place = vendues(p, article);
    if (!(place > 0)) return { refus: new Refus('v10.serie_hors_piece', { valeurs: { serie: numero } }) };
    // Une pièce encore ouverte peut porter un numéro de trop le temps qu'on la corrige (l'écran le dit) ; une facture émise, non.
    if (emise(p) || (p.type === 'livraison' && await factureDuBon(tx, entreprise, vers, true))) {
      const ici = prises.get(`${vers}/${article.id}`) ?? new Set<string>();
      const tenues = (await tx.query(`select cle from socle.dossier_v10 where entreprise = $1 and collection = 'serials' and contenu ->> 'itemId' = $2 and contenu ->> 'outDocId' = any($3)`,
        [entreprise, article.id, [vers, ...bonsDe(p)]])).rows.map((x) => String(x.cle)).filter((k) => k !== cle && !ici.has(k));
      if (tenues.length + ici.size + 1 > place + 0.0005) return { refus: new Refus('v10.serie_de_trop', { valeurs: { serie: numero, numero: texte(p.number) } }) };
      prises.set(`${vers}/${article.id}`, ici.add(cle));
    }
    return { piece: p };
  };
  for (const c of changements) {
    if (c.collection !== 'serials') continue;
    const a = actuels.get(`serials/${c.cle}`), avant = a?.contenu, apres = c.contenu;
    if (!a || !estObjet(avant) || !estObjet(apres) || fiche(avant) !== fiche(apres)) {
      if (o.vend) throw new Refus('v10.partie_interdite', { valeurs: { partie: t('v10.partie.serials') } });
      if (!estObjet(apres)) continue;
    }
    const depart = estObjet(avant) ? avant : {}, arrivee = apres as Json, de = estObjet(avant) ? tenuePar(avant) : null, vers = tenuePar(arrivee);
    // Le magasinier dont on accepte la remise sort une unité du service, ou l'y remet : ce n'est pas une vente.
    if (!o.vend && (de === undefined || vers === undefined)) continue;
    const article = await articleDe(tx, entreprise, arrivee);
    const r = await juger(arrivee, de, vers, c.cle, article);
    if ('refus' in r) {
      if (!o.vend) throw r.refus;
      c.contenu = depart; gardees.add(c);
      o.remis?.push({ collection: 'serials', cle: c.cle, revision: a?.revision ?? 0, contenu: depart, motif: texteDuRefus(r.refus) });
      continue;
    }
    if (!o.vend) continue;
    // Le client est celui de la pièce, la garantie celle de l'article. La date de sortie aussi, sauf l'unité déjà livrée : la garantie
    // court du bon de livraison, et sa facture faite trois semaines après ne la repousse pas.
    const garantie = !r.piece || Number(nombreEnTexte(depart.warrantyMonths)) > 0 ? depart.warrantyMonths : article.warrantyMonths ?? depart.warrantyMonths;
    const duBon = !!de && !!r.piece && bonsDe(r.piece).includes(de), jour = texte(r.piece?.date);
    const date = !r.piece ? '' : duBon || (de === vers && arrivee.outDate === depart.outDate) ? texte(depart.outDate) : jour;
    const juste: Json = { ...Object.fromEntries(Object.entries(arrivee).filter(([k]) => k !== 'warrantyMonths')), outDate: date, clientId: texte(r.piece?.clientId), ...(garantie === undefined ? {} : { warrantyMonths: garantie }) };
    if (canonique(juste) !== canonique(arrivee)) o.remis?.push({ collection: 'serials', cle: c.cle, revision: a ? a.revision + 1 : 1, contenu: juste });
    c.contenu = juste;
  }
  return gardees;
}

// ── Les unités suivent leur pièce, quel que soit l'auteur ────────────────────────────────────────────────────
// `dites` : les unités dont l'envoi a déjà décidé. Une facture émise est scellée : rien n'y change, elle ne se supprime pas.
export async function suivreLesUnites(tx: Transaction, entreprise: string, utilisateur: string, lus: ChangementLu[], dites: Set<string>, remis?: Remis[]) {
  for (const c of lus) {
    if (c.collection !== 'documents' || !estObjet(c.avant) || !faitSortir(c.avant)) continue;
    const avant = c.avant, apres = estObjet(c.apres) ? c.apres : null;
    if (apres && ['clientId', 'date', 'lines', 'type'].every((k) => canonique(avant[k]) === canonique(apres[k]))) continue;
    const unites = (await tx.query(`select cle, contenu, revision from socle.dossier_v10 where entreprise = $1 and collection = 'serials'
        and contenu ->> 'outDocId' = $2 and contenu ->> 'status' = 'vendu' order by cle for update`, [entreprise, c.cle])).rows as { cle: string; contenu: Json; revision: string | number }[];
    const suite = apres || avant.type !== 'livraison' || !unites.length ? null : await factureDuBon(tx, entreprise, c.cle, false);
    for (const u of unites) {
      if (dites.has(u.cle)) continue;
      const reste = apres && faitSortir(apres) && vendues(apres, await articleDe(tx, entreprise, u.contenu)) > 0;
      const suivie: Json = reste && apres ? { ...u.contenu, clientId: texte(apres.clientId), outDate: u.contenu.outDate === avant.date ? texte(apres.date) : u.contenu.outDate }
        : suite ? { ...u.contenu, outDocId: suite.id, clientId: texte(suite.clientId) }
        : { ...u.contenu, status: 'stock', outDocId: '', outDate: '', clientId: '' };
      if (canonique(suivie) === canonique(u.contenu)) continue;
      await tx.query(`update socle.dossier_v10 set contenu = $4, revision = revision + 1, modifie_le = now(), modifie_par = $5 where entreprise = $1 and collection = $2 and cle = $3`,
        [entreprise, 'serials', u.cle, JSON.stringify(suivie), utilisateur]);
      remis?.push({ collection: 'serials', cle: u.cle, revision: Number(u.revision) + 1, contenu: suivie });
    }
  }
}
