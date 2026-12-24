// (1.390.403 ; docs/depots.md, D8) LE BON DE SORTIE D'UN VÉHICULE. Le papier voyage avec la marchandise et se montre à un
// contrôle sur la route : ce qu'il dit ne doit plus bouger dans le dossier. Le serveur tient donc, pour tous les rôles :
//   - un bon naît entier : son numéro (libre), la plaque, et des lignes qui disent exactement ce que ses mouvements font partir ;
//   - il ne se modifie pas et ne se supprime pas : il passe « annulé », une fois, et garde son numéro ;
//   - ses mouvements de stock vivent avec lui : ni changés, ni retirés, ni ajoutés, sauf tous ensemble quand il s'annule.
// Appelé par `appliquer` (dossier.ts) avant d'écrire quoi que ce soit ; `lus` : tout l'envoi, avant et après.

import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aVraimentChange, canonique, estJour, estObjet, nombreEnTexte, type ChangementLu, type Json } from './lecture.ts';

const NUMERO = /^BS-\d{4}-\d{3,}$/;
const objet = (v: unknown): Json | null => (estObjet(v) ? v : null);
const texte = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const milliemes = (v: unknown) => Math.round((typeof v === 'number' ? v : Number(nombreEnTexte(v))) * 1000);
// Deux écritures du même nombre (1 et { "~n": "1.0" }) sont le même nombre.
const memeValeur = (v: unknown): unknown => (typeof v === 'number' || (estObjet(v) && typeof v['~n'] === 'string') ? milliemes(v)
  : Array.isArray(v) ? v.map(memeValeur) : estObjet(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, memeValeur(x)])) : v);
const sans = (o: Json, cles: string[]) => canonique(memeValeur(Object.fromEntries(Object.entries(o).filter(([k]) => !cles.includes(k)))));

// Ce que des mouvements font partir de `de` et arriver dans `vers`, article par article, en millièmes.
function parArticle(lignes: { itemId: unknown; q: number }[]): string {
  const m = new Map<string, number>();
  for (const l of lignes) m.set(String(l.itemId), (m.get(String(l.itemId)) ?? 0) + l.q);
  return canonique([...m].filter(([, q]) => q !== 0).sort(([a], [b]) => (a < b ? -1 : 1)));
}

export async function garderLesBonsDeSortie(tx: Transaction, entreprise: string, lus: ChangementLu[]): Promise<void> {
  // La liste vit objet par objet : écrite d'un bloc à la racine, elle échapperait au contrôle de chacun.
  if (lus.some((c) => c.collection === '_racine' && c.cle === 'bonsSortie' && c.apres !== null && !(Array.isArray(c.apres) && !c.apres.length))) throw new Refus('v10.bon_sortie_incomplet');
  const bons = lus.filter((c) => c.collection === 'bonsSortie' && aVraimentChange(c));
  const mouvements = lus.filter((c) => c.collection === 'stockAdjustments' && aVraimentChange(c))
    .map((c) => ({ cle: c.cle, av: objet(c.avant), ap: objet(c.apres) })).filter((m) => texte(m.av?.bonId) || texte(m.ap?.bonId));
  if (!bons.length && !mouvements.length) return;

  const nes = new Set<string>(), annules = new Set<string>();
  for (const c of bons) {
    const av = objet(c.avant), ap = objet(c.apres), numero = texte((av ?? ap)?.number) || '—';
    if (av) {
      const change = ap ? sans(av, ['status', 'annuleLe']) !== sans(ap, ['status', 'annuleLe']) : false;
      if (!ap || change || av.status === 'annulé' || ap.status !== 'annulé') throw new Refus(ap ? 'v10.bon_sortie_fige' : 'v10.bon_sortie_retire', { valeurs: { numero } });
      const siens = (await tx.query(`select cle from socle.dossier_v10 where entreprise = $1 and collection = 'stockAdjustments' and contenu ->> 'bonId' = $2`, [entreprise, c.cle])).rows as { cle: string }[];
      if (siens.some((s) => !mouvements.some((m) => m.cle === s.cle && !m.ap))) throw new Refus('v10.bon_sortie_annulation', { valeurs: { numero } });
      annules.add(c.cle);
      continue;
    }
    if (!ap) continue;
    const lignes = (Array.isArray(ap.lines) ? ap.lines : []).filter(estObjet);
    // Un bon fait puis annulé sans réseau arrive déjà annulé : son numéro compte, il n'a plus de mouvement.
    const annule = ap.status === 'annulé';
    if (!NUMERO.test(numero) || !texte(ap.plaque) || !estJour(ap.date) || !lignes.length || !(annule || ap.status === 'validé')) throw new Refus('v10.bon_sortie_incomplet');
    const pris = bons.some((x) => x !== c && texte(objet(x.apres)?.number) === numero)
      || (await tx.query(`select 1 from socle.dossier_v10 where entreprise = $1 and collection = 'bonsSortie' and cle <> $2 and contenu ->> 'number' = $3 limit 1`, [entreprise, c.cle, numero])).rows.length > 0;
    if (pris) throw new Refus('v10.bon_sortie_numero', { valeurs: { numero } });
    const siens = mouvements.filter((m) => m.ap && texte(m.ap.bonId) === c.cle).map((m) => ({ itemId: m.ap?.itemId, q: milliemes(m.ap?.qty), depot: texte(m.ap?.depotId), date: m.ap?.date }));
    const dit = annule ? parArticle([]) : parArticle(lignes.map((l) => ({ itemId: l.itemId, q: milliemes(l.qty) })));
    const part = parArticle(siens.filter((m) => m.depot === texte(ap.de)).map((m) => ({ ...m, q: -m.q }))), arrive = parArticle(siens.filter((m) => m.depot === texte(ap.vers)));
    if (texte(ap.de) === texte(ap.vers) || dit !== part || dit !== arrive || siens.some((m) => ![texte(ap.de), texte(ap.vers)].includes(m.depot) || m.date !== ap.date)) {
      throw new Refus('v10.bon_sortie_lignes', { valeurs: { numero } });
    }
    nes.add(c.cle);
  }

  for (const m of mouvements) {
    const bon = texte(m.av?.bonId) || texte(m.ap?.bonId);
    if (!m.av && nes.has(bon)) continue;
    if (m.av && !m.ap && annules.has(bon)) continue;
    const numero = texte((await tx.query(`select contenu ->> 'number' n from socle.dossier_v10 where entreprise = $1 and collection = 'bonsSortie' and cle = $2`, [entreprise, bon])).rows[0]?.n) || '—';
    throw new Refus('v10.bon_sortie_mouvement', { valeurs: { numero } });
  }
}
