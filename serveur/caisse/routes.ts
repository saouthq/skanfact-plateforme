// La caisse et sa session (brique 116 ; 01 § 10 ; 03 § 2.1 « Caisse » ; 04 § 3.1 ; docs/caisse.md).
//
// Une caisse n'est tenue que par UN appareil à la fois (04 § 3.1) : la session s'ouvre avec le fond de caisse sur un
// appareil, qui tient la caisse jusqu'à la fermeture ; un ticket ne s'encaisse que sur cet appareil. La fermeture
// compte les espèces du tiroir, dit ce qu'il devait contenir (le fond, plus les espèces encaissées pendant la session)
// et l'écart, et fige le Z, calculé par le serveur sur ses propres tickets. À VÉRIFIER avec le cahier des charges NACEF.

import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { attenteLisible } from '../connexion.ts';
import { Refus } from '../erreurs.ts';
import { correspond, empreinte } from '../mot-de-passe.ts';
import { tracer } from '../trace.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { regle } from '../regles.ts';
import { PREMIERE } from './chaine.ts';
import { autresFluxDeLaSession, compteDuTiroir, sortiesDeLaSession } from './sortie.ts';
import { routesFacturer } from './facturer.ts';
import { codeDuResponsable, routeRetour } from './retour.ts';
import { routeRetrouver } from './retrouver.ts';
import { routePhotos } from './photos.ts';
import { routeNouveautes } from './nouveautes.ts';
import { fondDeLaSession, fondsAPreciser, noterLeFond, remettreLOuverture, routeCorriger, routeFond, soldesDesTiroirs, type Contenu } from './fond.ts';
import { aCoteDesZ, aRecompter, grosEcart, jugeDesEcarts, routeMotifEcart } from './recompte.ts';
import { routesCompte } from './compte.ts';
import { routesBon } from './bon.ts';
import { routesFidelite } from './fidelite.ts';
import { caissesActives, depotDeLaSession, lesCaisses, premiereCaisse, routesCaisses } from './caisses.ts';
import { gestesDuTiroir, routeTiroir } from './tiroir.ts';
import { appliquer } from '../v10/dossier.ts';
import { filtrer, mesRoles } from '../v10/droits.ts';
import { enNombreV10 } from '../v10/lecture.ts';
import { motif, rendre, t } from '../../textes/index.ts';
import './textes.ts';

const montant = z.string().trim().min(1).max(30);
// (1.390.397) Un Z ne se réécrit pas : que son fond était mal tapé, dit après lui, se lit à côté (qui, et quel jour).
const MAL_TAPE = `select d.contenu->'malTape' from socle.dossier_v10 d where d.entreprise = s.entreprise and d.collection = 'movements' and d.cle = 'fond-' || s.id`;

// La devise de l'entreprise et ses décimales : la caisse compte dans la devise de l'entreprise.
async function deviseDe(tx: Transaction, entreprise: string) {
  const r = (await tx.query(`select e.devise_base devise, coalesce(d.decimales, 3) decimales from socle.entreprise e
    left join socle.devise d on d.code = e.devise_base where e.id = $1`, [entreprise])).rows[0] as { devise: string; decimales: number };
  return { devise: r.devise, decimales: Number(r.decimales) };
}
// Un montant tapé au comptoir (« 150 », « 150,5 », « 150.500 ») en entier de la devise ; illisible, refusé en le disant.
function lireMontant(valeur: string, decimales: number): bigint {
  const v = valeur.replace(/\s/g, '').replace(',', '.');
  // (1.390.399) Huit chiffres et plus, sans virgule : une scannette a tapé dans la case. Un code-barres n'est jamais un montant, nulle part.
  if (/^\d{8,}$/.test(v)) throw new Refus('caisse.montant_code_barres', { valeurs: { valeur } });
  try {
    if (!/^\d+(\.\d+)?$/.test(v)) throw new Error('illisible');
    return depuisTexte(v, decimales);
  } catch {
    throw new Refus('caisse.montant_illisible', { valeurs: { valeur } });
  }
}

// La session ouverte de l'entreprise (une caisse par entreprise, pour commencer), avec qui la tient et où.
// (1.390.376) Avec plusieurs caisses, celle que CET appareil tient ; sinon, une caisse libre se propose (rien d'ouvert pour lui),
// et si toutes sont prises, la première, tenue ailleurs. Avec une seule caisse : la sienne, ici ou ailleurs, comme avant.
export type SessionOuverte = { id: string; caisse: string; appareil: string; fond: string; ouverte_le: Date; qui: string; appareil_nom: string; compte: string | null; prefixe: string };
export async function sessionOuverte(tx: Transaction, entreprise: string, appareil: string | null, id?: string): Promise<SessionOuverte | undefined> {
  const s = (await tx.query(`select s.id, s.caisse, s.appareil, s.fond, s.ouverte_le, u.nom qui, s.appareil_nom, k.compte_v10 compte, k.prefixe
      from caisse.session s join socle.utilisateur u on u.id = s.ouverte_par join caisse.caisse k on k.id = s.caisse
     where s.entreprise = $1 and s.fermee_le is null and ($3::uuid is null or s.id = $3)
     order by (s.appareil = $2) desc nulls last, s.ouverte_le limit 1`, [entreprise, appareil, id ?? null])).rows[0] as SessionOuverte | undefined;
  if (!s || id || s.appareil === appareil) return s;
  const libre = (await tx.query(`select 1 from caisse.caisse k where k.entreprise = $1 and k.active
    and not exists (select 1 from caisse.session x where x.caisse = k.id and x.fermee_le is null) limit 1`, [entreprise])).rowCount;
  return libre ? undefined : s;
}

// Le Z d'une session : ses tickets, leurs totaux et leurs paiements par mode, comptés par le serveur. Ses retours
// (brique 124) : l'argent rendu, par mode, sorti du tiroir ; l'argent rendu sur un ticket (un règlement négatif) ne se
// compte pas avec ses encaissements, mais dans la session du retour.
async function calculerZ(tx: Transaction, session: string, fond: bigint) {
  const tot = (await tx.query(`select count(*)::int nombre, coalesce(sum(t.sur_compte), 0)::text credit, coalesce(sum(p.net_a_payer), 0)::text total, coalesce(sum(p.total_tva), 0)::text tva,
      min(p.numero_texte) premier, max(p.numero_texte) dernier
    from caisse.ticket t join ventes.piece p on p.id = t.piece where t.session = $1`, [session])).rows[0] as
    { nombre: number; credit: string; total: string; tva: string; premier: string | null; dernier: string | null };
  const modes = (await tx.query(`select r.mode, sum(r.montant)::text montant from caisse.ticket t join ventes.reglement r on r.piece = t.piece
    where t.session = $1 and r.montant > 0 group by r.mode order by r.mode`, [session])).rows as { mode: string; montant: string }[];
  const parMode = Object.fromEntries(modes.map((m) => [m.mode, BigInt(m.montant)])) as Record<string, bigint>;
  const rendus = (await tx.query(`select mode, sum(montant)::text montant, count(*)::int nombre from caisse.retour where session = $1 group by mode order by mode`, [session])).rows as
    { mode: string; montant: string; nombre: number }[];
  const rendu = Object.fromEntries(rendus.filter((m) => BigInt(m.montant) > 0n).map((m) => [m.mode, BigInt(m.montant)])) as Record<string, bigint>;
  const especes = (parMode.especes ?? 0n) - (rendu.especes ?? 0n);
  // (16 § 10.1, urgence 5) Les salaires et les avances payés du tiroir pendant la session : la paie les a déjà sortis.
  const sorties = await sortiesDeLaSession(tx, session);
  // (1.357.6, 0209) Le reste : les espèces versées à la banque, une dépense payée « à la caisse », une facture réglée en
  // espèces au comptoir, le fond complété par la banque — notés pendant la session, ailleurs que sur un ticket.
  const autres = await autresFluxDeLaSession(tx, session);
  // Les retours de la session, nommés (vu sur le serveur d'essai le 05/10/2026 : le Z ne citait pas l'avoir du retour) :
  // chaque avoir, le ticket qu'il reprend et l'argent rendu (le net de l'avoir, vérifié au retour) ; le net des ventes
  // en déduit leur total, et leur TVA.
  const avoirs = (await tx.query(`select a.numero_texte numero, t.numero_texte ticket, a.net_a_payer::text montant, coalesce(a.total_tva, 0)::text tva
    from caisse.retour r join ventes.piece a on a.id = r.piece join ventes.piece t on t.id = r.ticket
    where r.session = $1 order by r.cree_le, a.numero_texte`, [session])).rows as { numero: string; ticket: string; montant: string; tva: string }[];
  // (1.390.375) Les bons d'achat donnés à la place de l'argent.
  const bons = (await tx.query('select count(*)::int nombre, coalesce(sum(montant), 0)::text montant from caisse.bon where session = $1', [session])).rows[0] as { nombre: number; montant: string };
  const retoursTtc = avoirs.reduce((s, a) => s + BigInt(a.montant), 0n);
  const retoursTva = avoirs.reduce((s, a) => s + BigInt(a.tva), 0n);
  return { nombre: tot.nombre, premier: tot.premier, dernier: tot.dernier, credit: BigInt(tot.credit), total: BigInt(tot.total), tva: BigInt(tot.tva), parMode, rendu,
    retours: rendus.reduce((n, m) => n + m.nombre, 0), sorties, autresSorties: autres.sorties, autresEntrees: autres.entrees,
    attendu: fond + especes - sorties - autres.sorties + autres.entrees,
    avoirs: avoirs.map((a) => ({ numero: a.numero, ticket: a.ticket, montant: BigInt(a.montant) })), retoursTtc, bons,
    net: BigInt(tot.total) - retoursTtc, tvaNette: BigInt(tot.tva) - retoursTva };
}

// Ce que le tiroir d'une session doit contenir en ce moment, à partir de ce fond.
const contenuDuTiroir: Contenu = async (tx, session, fond) => (await calculerZ(tx, session, fond)).attendu;

// Les chiffres d'une session en texte, comme le Z les garde et comme le relevé en cours de journée (X) les montre.
async function chiffresDeLaSession(tx: Transaction, ent: string, session: string, compte: string | null, fond: bigint, devise: string, decimales: number) {
  const z0 = await calculerZ(tx, session, fond);
  const texte = (n: bigint) => versTexte(n, decimales);
  // (1.390.369) Les gestes du tiroir, un par un : la somme des mouvements ne disait ni quoi, ni qui, ni les ouvertures sans vente.
  const gestes = (await gestesDuTiroir(tx, session)).map((g) => ({ nature: g.nature, ...(g.montant === null ? {} : { montant: texte(BigInt(g.montant)) }),
    motif: g.motif, ...(g.mode ? { mode: g.mode } : {}), ...(g.caisse ? { caisse: g.caisse } : {}), qui: g.qui, ...(g.approuve ? { approuvePar: g.approuve } : {}), le: g.le }));
  // (1.390.397) Le fond : ce que l'ouverture avait trouvé de plus ou de moins (le Z y reconnaît un fond mal tapé), et ses corrections.
  const { ecart, corrections } = await fondDeLaSession(tx, ent, session, await compteDuTiroir(tx, ent, compte), decimales);
  const ouverture: { fondEcart?: string; fondCorrige?: Record<string, unknown>[] } = { ...(ecart ? { fondEcart: texte(ecart) } : {}),
    ...(corrections.length ? { fondCorrige: corrections.map((c) => ({ avant: texte(BigInt(c.avant)), apres: texte(BigInt(c.apres)), qui: c.qui, ...(c.approuve ? { approuvePar: c.approuve } : {}), le: c.le })) } : {}) };
  return { attendu: z0.attendu, chiffres: { devise, nombre: z0.nombre, premier: z0.premier, dernier: z0.dernier, total: texte(z0.total), tva: texte(z0.tva),
    parMode: Object.fromEntries(Object.entries(z0.parMode).map(([k, v]) => [k, texte(v)])),
    rendu: Object.fromEntries(Object.entries(z0.rendu).map(([k, v]) => [k, texte(v)])), retours: z0.retours,
    avoirs: z0.avoirs.map((a) => ({ numero: a.numero, ticket: a.ticket, montant: texte(a.montant) })),
    retoursTtc: texte(z0.retoursTtc), net: texte(z0.net), tvaNette: texte(z0.tvaNette), sorties: texte(z0.sorties),
    ...(z0.autresSorties ? { autresSorties: texte(z0.autresSorties) } : {}), ...(z0.autresEntrees ? { autresEntrees: texte(z0.autresEntrees) } : {}),
    ...(z0.bons.nombre ? { bons: { nombre: z0.bons.nombre, montant: texte(BigInt(z0.bons.montant)) } } : {}), ...(z0.credit ? { surCompte: texte(z0.credit) } : {}), ...(gestes.length ? { tiroir: gestes } : {}), fond: texte(fond), ...ouverture } };
}

// Ce que le poste qui tient la caisse doit savoir pour numéroter et chaîner sans réseau (brique 120 ; docs/caisse.md,
// H1 et H2) : la session, la forme de la série des tickets, le prochain numéro (et la période de sa remise à zéro), et
// la dernière empreinte de la chaîne de la session.
export async function etatDeNumerotation(tx: Transaction, entreprise: string, appareil: string | null) {
  const s = await sessionOuverte(tx, entreprise, appareil);
  if (!s) return null;
  const serie = (await tx.query(`select id, format, prefixe, remise from socle.serie where entreprise = $1 and type = 'facture' and prefixe = $2
    and legale and active order by cree_le limit 1`, [entreprise, s.prefixe])).rows[0] as { id: string; format: string; prefixe: string; remise: string } | undefined;
  if (!serie) return null;
  const jour = aujourdhuiATunis();
  const prochain = (await tx.query(`select numero::int numero, socle.periode_de($2, $3::date) periode from socle.prochain_numero($1, $3::date)`, [serie.id, serie.remise, jour])).rows[0] as
    { numero: number; periode: number };
  const chaine = String((await tx.query(`select empreinte_poste from caisse.ticket where session = $1 and empreinte_poste is not null
    order by cree_le desc, piece desc limit 1`, [s.id])).rows[0]?.empreinte_poste ?? PREMIERE);
  // (1.390.392) Le timbre d'un ticket, en dinars : sans réseau, le poste le calcule comme le serveur (l'entreprise l'allume ou non).
  const timbre = await regle(tx, entreprise, 'timbre.ticket', jour);
  // (1.390.423) Son magasin : sans réseau, le ticket et les tuiles gardent le dépôt de cette caisse.
  const depot = await depotDeLaSession(tx, entreprise, s.id);
  return { session: s.id, ...(depot ? { depot } : {}), serie: { format: serie.format, prefixe: serie.prefixe, remise: serie.remise }, prochain: { numero: prochain.numero, periode: prochain.periode }, chaine,
    ...(timbre ? { timbre: versTexte(BigInt(timbre.valeur as string | number), 3) } : {}) };
}

// Un code de caisse : 4 chiffres, ni répétés (0000, 1111…) ni qui se suivent (1234, 9876…), les premiers qu'on essaie.
export function codeTropSimple(code: string): boolean {
  const c = [...code].map(Number);
  const pas = c.slice(1).map((v, i) => v - (c[i] as number));
  return pas.every((p) => p === 0) || pas.every((p) => p === 1) || pas.every((p) => p === -1);
}
// Un code de caisse ou de responsable : 4 chiffres, pas les premiers qu'on essaie.
function verifierFormeDuCode(code: string) {
  if (!/^[0-9]{4}$/.test(code)) throw new Refus('caisse.code_forme');
  if (codeTropSimple(code)) throw new Refus('caisse.code_trop_simple', { valeurs: { code } });
}
// Une page de Z (brique 126).
const PAGE_Z = 20;
const sha256 = (texte: string) => createHash('sha256').update(texte, 'utf8').digest('hex');

export function routesCaisse(): Route<never>[] {
  const routes: Route<never>[] = [];
  const ajouter = <C>(r: Route<C>) => { routes.push(r as unknown as Route<never>); };

  // L'état de la caisse : sa session ouverte (et si CET appareil la tient), et le dernier Z.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse', geste: 'caisse.voir',
    traiter: async ({ params, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const { devise, decimales } = await deviseDe(tx, ent);
      const s = await sessionOuverte(tx, ent, qui.appareil);
      const caisses = await lesCaisses(tx, ent, qui.appareil, decimales);
      const dernier = (await tx.query(`select z, fermee_le, socle.moi() in (ouverte_par, fermee_par) a_moi, (${MAL_TAPE}) "malTape" from caisse.session s where entreprise = $1 and fermee_le is not null order by fermee_le desc limit 1`, [ent])).rows[0] as
        { z: { compte?: string }; fermee_le: Date; a_moi: boolean; malTape: unknown } | undefined;
      // Les alertes de caisse (brique 120) : pour le propriétaire et l'administrateur, les plus récentes d'abord.
      const responsable = Boolean((await tx.query(`select socle.mes_roles($1) && array['proprietaire', 'administrateur'] r`, [ent])).rows[0]?.r);
      const alertes = responsable ? (await tx.query(`select nature, numero_poste "numeroPoste", numero_serie "numeroSerie", detail, cree_le "le"
        from caisse.alerte where entreprise = $1 order by cree_le desc limit 50`, [ent])).rows : [];
      // Changer de caissier (brique 123) : cet appareil est-il celui de la caisse (même fermée), et qui est au poste.
      const posteDeCaisse = qui.appareil ? Boolean((await tx.query('select 1 from caisse.caisse where entreprise = $1 and active and appareil = $2', [ent, qui.appareil])).rowCount) : false;
      const moi = String((await tx.query('select nom from socle.utilisateur where id = socle.moi()')).rows[0]?.nom ?? '');
      const fonds = responsable ? await fondsAPreciser(tx, ent, decimales) : [];
      return { corps: { devise, decimales, posteDeCaisse, moi, caisses, ...(fonds.length ? { fonds } : {}),
        session: s ? { id: s.id, caisse: s.caisse, fond: versTexte(BigInt(s.fond), decimales), ouverteLe: s.ouverte_le, qui: s.qui, appareil: s.appareil_nom, ici: s.appareil === qui.appareil } : null,
        // (1.390.390) Le Z entier à qui le lit (`GET /caisse/z`) : le sien, ou un responsable. Aux autres, ce qui a été compté, et quand.
        dernierZ: dernier ? { ...(responsable || dernier.a_moi ? { ...dernier.z, ...(dernier.malTape ? { fondMalTape: dernier.malTape } : {}) } : { compte: dernier.z.compte ?? null }), fermeeLe: dernier.fermee_le } : null,
        numerotation: s && s.appareil === qui.appareil ? await etatDeNumerotation(tx, ent, qui.appareil) : null, alertes } };
    },
  });

  // (1.390.386, S2) Ce que SkanFact garde pour chaque tiroir FERMÉ : l'ouverture le propose et s'y compare, quel que soit le rôle
  // (un caissier ne lit pas les mouvements). Une caisse ouverte ne le dit pas : elle se compte sans le voir. `garde`, à la racine :
  // la première caisse, qui ne naît qu'à son ouverture. (1.390.391) À part : la page Caisse relit son état à chaque geste, et ce
  // solde ne sert qu'à la carte d'ouverture.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/garde', geste: 'caisse.voir',
    traiter: async ({ params, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const { decimales } = await deviseDe(tx, ent);
      const caisses = await lesCaisses(tx, ent, qui.appareil, decimales), premier = caisses.length ? null : await compteDuTiroir(tx, ent);
      const fermees = caisses.filter((k) => !k.session);
      const soldes = await soldesDesTiroirs(tx, ent, [...fermees.map((k) => k.compte), premier].filter((c) => typeof c === 'string'), decimales);
      const garde = (c: string | null | undefined) => { const g = c ? soldes.get(c) : undefined; return g === undefined ? {} : { garde: versTexte(g, decimales) }; };
      return { corps: { caisses: fermees.map((k) => ({ id: k.id, ...garde(k.compte) })), ...garde(premier) } };
    },
  });

  // Ouvrir : sur CET appareil, avec le fond de caisse. La caisse naît à la première ouverture.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/ouvrir', geste: 'caisse.session.ouvrir',
    corps: z.object({ fond: montant, caisse: z.uuid().optional(), origine: z.string().trim().min(1).max(250).optional() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      if (!qui.appareil) throw new Refus('caisse.sans_appareil');
      const { decimales } = await deviseDe(tx, ent);
      const fond = lireMontant(corps.fond, decimales);
      const prise = (d: SessionOuverte) => new Refus('caisse.deja_ouverte', { valeurs: { appareil: d.appareil_nom, qui: d.qui,
        depuis: d.ouverte_le.toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) } });
      const deja = await sessionOuverte(tx, ent, qui.appareil);
      if (deja) throw prise(deja);
      // La caisse choisie ; sinon celle que cet appareil a tenue, sinon la première libre.
      await premiereCaisse(tx, ent);
      await tx.query('select 1 from caisse.caisse where entreprise = $1 and active for update', [ent]);
      const toutes = await caissesActives(tx, ent);
      const libres: typeof toutes = [];
      for (const k of toutes) if (!(await tx.query('select 1 from caisse.session where caisse = $1 and fermee_le is null', [k.id])).rowCount) libres.push(k);
      const voulue = corps.caisse ? toutes.find((k) => k.id === corps.caisse) : libres.find((k) => k.appareil === qui.appareil) ?? libres[0];
      if (!voulue) throw new Refus('caisse.caisse_inconnue');
      if (!libres.includes(voulue)) {
        const tenue = (await tx.query('select id from caisse.session where caisse = $1 and fermee_le is null', [voulue.id])).rows[0]?.id as string;
        const d = await sessionOuverte(tx, ent, qui.appareil, tenue);
        if (d) throw prise(d);
      }
      const caisse = voulue.id;
      await tx.query(`update caisse.caisse set appareil = null where entreprise = $1 and appareil = $2 and id <> $3`, [ent, qui.appareil, caisse]);
      await tx.query(`update caisse.caisse set appareil = $2 where id = $1`, [caisse, qui.appareil]);
      // Le nom du poste : l'appareil, si la personne le lit (le sien) ; sinon celui que la caisse lui connaît déjà (une
      // caissière qui a pris la caisse avec son code ne lit pas les appareils d'une autre personne, brique 123).
      const nom = String((await tx.query(`select coalesce((select nom from socle.appareil where id = $1),
        (select appareil_nom from caisse.session where entreprise = $2 and appareil = $1 order by ouverte_le desc limit 1), '—') nom`, [qui.appareil, ent])).rows[0].nom);
      const id = String((await tx.query(`insert into caisse.session (entreprise, caisse, appareil, appareil_nom, ouverte_par, fond) values ($1, $2, $3, $4, socle.moi(), $5) returning id`,
        [ent, caisse, qui.appareil, nom, fond.toString()])).rows[0].id);
      // La série des tickets existe dès l'ouverture (brique 120) : le poste connaît sa forme avant le premier ticket.
      await tx.query(`select ventes.serie_v10($1, 'facture', $2)`, [ent, voulue.prefixe]);
      await tracer(tx, ent, 'caisse.session.ouvrir', { type: 'session_caisse', id }, null, { fond: versTexte(fond, decimales) });
      // (1.390.386, S2) Le fond entre dans la Trésorerie, écrit par le serveur pour tous les rôles ; le mouvement ne revient qu'à qui
      // lit les mouvements, les autres savent seulement qu'il reste à préciser.
      const tiroir = corps.origine === undefined ? undefined : await compteDuTiroir(tx, ent, voulue.compte);
      const note = tiroir && corps.origine !== undefined ? await noterLeFond(tx, ent, qui.utilisateur, { session: id, tiroir, fond, origine: corps.origine, decimales }) : null;
      const lit = note ? filtrer(await mesRoles(tx, ent), [{ collection: 'movements', cle: note.cle, contenu: note.contenu }]).objets.length > 0 : false;
      return { corps: { id, fond: versTexte(fond, decimales), numerotation: await etatDeNumerotation(tx, ent, qui.appareil),
        ...(note ? { aPreciser: note.aPreciser } : {}), ...(note && lit ? { mouvement: { cle: note.cle, rang: note.rang, revision: note.revision, contenu: note.contenu } } : {}) } };
    },
  });

  // L'écart du Z est de l'argent (1.79.0 ; recette du 20/10/2026) : sans écriture, le compte de caisse du livre gardait ce
  // que le tiroir n'avait plus. Le serveur, qui fige le Z, pose dans le dossier un mouvement de la caisse, du jour : un
  // manque en sort contre une charge, un excédent y entre contre un produit (658 et 758, À VÉRIFIER avec un comptable).
  // Un mouvement par Z (sa clé est celle de la session) ; sans compte de caisse au dossier, rien ne s'écrit.
  // Il rend le mouvement posé (1.82.0) : l'écran qui a fermé la caisse l'ajoute à ce qu'il tient, sinon la Trésorerie gardait
  // l'ancien solde de la caisse jusqu'au rechargement de la page.
  async function noterEcartDuZ(tx: Transaction, ent: string, utilisateur: string, session: string, compte: string | null, ecart: bigint, decimales: number) {
    if (ecart === 0n) return null;
    const caisse = await compteDuTiroir(tx, ent, compte);
    if (!caisse) return null;
    const n = Number((await tx.query(`select count(*) n from socle.dossier_v10 where entreprise = $1 and collection = 'movements'`, [ent])).rows[0].n);
    const manque = ecart < 0n;
    const montant = enNombreV10(versTexte(manque ? -ecart : ecart, decimales));
    const contenu = {
      id: `ecart-z-${session}`, date: aujourdhuiATunis(), kind: manque ? 'autre-sortie' : 'autre-entree', amount: montant, accountId: caisse,
      compte: manque ? '658' : '758', method: 'especes', reference: 'Z',
      label: rendre(t(manque ? 'caisse.ecart.manque' : 'caisse.ecart.excedent'), 'fr'),
    };
    const [ecrit] = await appliquer(tx, ent, utilisateur, [{ collection: 'movements', cle: `ecart-z-${session}`, rang: n, revision: null, contenu }], { serveur: true });
    return { cle: `ecart-z-${session}`, rang: n, revision: ecrit?.revision ?? 1, contenu };
  }

  // Fermer : compter les espèces du tiroir ; le serveur dit ce qu'il devait contenir, l'écart, et fige le Z. Le détail du
  // comptage (la caisse tactile, 05/10/2026 : combien de billets et de pièces de chaque coupure) est facultatif ; donné, il
  // doit tomber sur le total compté, et le Z le garde.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/fermer', geste: 'caisse.session.fermer',
    // (1.390.397) `recompte` : « demander » d'un écran qui sait poser la question, « fait » une fois posée. Un écran d'avant ferme sans elle.
    corps: z.object({ session: z.uuid().optional(), compte: montant, comptage: z.array(z.object({ valeur: montant, nombre: z.number().int().min(1).max(99_999) })).max(30).optional(), recompte: z.enum(['demander', 'fait']).optional() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const { devise, decimales } = await deviseDe(tx, ent);
      const compte = lireMontant(corps.compte, decimales);
      const comptage = (corps.comptage ?? []).map((c) => {
        const valeur = lireMontant(c.valeur, decimales);
        return { valeur, nombre: c.nombre, total: valeur * BigInt(c.nombre) };
      });
      const somme = comptage.reduce((x, c) => x + c.total, 0n);
      if (comptage.length && somme !== compte) {
        // (Les montants s'y lisent comme à l'écran : 73,700.)
        throw new Refus('caisse.comptage_faux', { valeurs: { somme: versTexte(somme, decimales).replace('.', ','), compte: versTexte(compte, decimales).replace('.', ',') } });
      }
      const s = await sessionOuverte(tx, ent, qui.appareil, corps.session);
      if (!s) throw new Refus('caisse.pas_ouverte');
      const responsable = Boolean((await tx.query(`select socle.mes_roles($1) && array['proprietaire', 'administrateur'] r`, [ent])).rows[0]?.r);
      if (s.appareil !== qui.appareil && !responsable) throw new Refus('caisse.fermer_ailleurs', { valeurs: { appareil: s.appareil_nom } });
      // (1.390.397) Le fond se relit sous le verrou : corrigé ou dit mal tapé au même instant, le Z se figeait avec celui d'avant.
      const verrou = (await tx.query('select fond::text fond, fermee_le from caisse.session where id = $1 for update', [s.id])).rows[0] as { fond: string; fermee_le: Date | null };
      if (verrou.fermee_le) throw new Refus('caisse.pas_ouverte');
      const fond = BigInt(verrou.fond);
      const ouverture = await remettreLOuverture(tx, ent, qui.utilisateur, s.id, contenuDuTiroir, decimales);
      const { attendu, chiffres } = await chiffresDeLaSession(tx, ent, s.id, s.compte, fond, devise, decimales);
      const texte = (n: bigint) => versTexte(n, decimales);
      // (1.390.397, UE2) Un gros écart se recompte avant de fermer : une fois, et rien n'en dit le montant ni le sens.
      const juge = { ecart: texte(compte - attendu), ...(chiffres.fondEcart ? { fondEcart: chiffres.fondEcart } : {}) };
      if (corps.recompte === 'demander' && await aRecompter(tx, ent, s.id, compte, juge)) return { corps: { aRecompter: true, ...(ouverture && responsable ? { ouverture } : {}) } };
      // (Brique 126) Le Z dit aussi qui l'a fermé, et quand : relu ou imprimé plus tard, il se suffit.
      const fermeeLe = new Date();
      const fermePar = String((await tx.query('select nom from socle.utilisateur where id = socle.moi()')).rows[0]?.nom ?? '');
      const toutes = await caissesActives(tx, ent);
      const z = { ...chiffres, ...(toutes.length > 1 ? { caisse: toutes.find((k) => k.id === s.caisse)?.nom ?? '' } : {}), attendu: texte(attendu), compte: texte(compte), ecart: juge.ecart,
        ...(comptage.length ? { comptage: comptage.map((c) => ({ valeur: texte(c.valeur), nombre: c.nombre, total: texte(c.total) })) } : {}),
        ouverteLe: s.ouverte_le, ouvertePar: s.qui, appareil: s.appareil_nom, fermeeLe, fermePar };
      await tx.query(`update caisse.session set fermee_par = socle.moi(), fermee_le = $6, compte = $2, attendu = $3, ecart = $4, z = $5 where id = $1`,
        [s.id, compte.toString(), attendu.toString(), (compte - attendu).toString(), JSON.stringify(z), fermeeLe]);
      await tracer(tx, ent, 'caisse.session.fermer', { type: 'session_caisse', id: s.id }, null, { compte: z.compte, attendu: z.attendu, ecart: z.ecart, nombre: z.nombre });
      const mouvement = await noterEcartDuZ(tx, ent, qui.utilisateur, s.id, s.compte, compte - attendu, decimales);
      const cote = (await aCoteDesZ(tx, [s.id], responsable, decimales)).get(s.id);
      return { corps: { z: { ...z, ...cote }, ...(mouvement ? { mouvement } : {}), ...(ouverture && responsable ? { ouverture } : {}), ...(await grosEcart(tx, ent, juge) ? { motifAttendu: true } : {}) } };
    },
  });

  // Le relevé en cours de journée (X, 1.390.369) : les chiffres de la session, comme au Z, sans la fermer ni rien figer. Ce que
  // le tiroir doit contenir ne se dit qu'à un responsable (un contrôle en pleine journée) : le caissier compte sans le voir (S3).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/x', geste: 'caisse.voir',
    traiter: async ({ params, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const s = await sessionOuverte(tx, ent, qui.appareil);
      if (!s) throw new Refus('caisse.x_fermee');
      const { devise, decimales } = await deviseDe(tx, ent);
      const { attendu, chiffres } = await chiffresDeLaSession(tx, ent, s.id, s.compte, BigInt(s.fond), devise, decimales);
      const roles = await mesRoles(tx, ent);
      const responsable = roles.includes('proprietaire') || roles.includes('administrateur');
      // (1.390.386, S6) Qui tient la caisse compte son tiroir sans voir ce qu'il devrait contenir : son relevé dit ses tickets et ses
      // gestes, aucun total (le fond et les espèces donnaient la somme). La comptabilité et la lecture, qui ne comptent rien, gardent tout.
      const { nombre, premier, dernier, fond, fondCorrige, tiroir } = chiffres;
      const vus = responsable || !roles.includes('caissier') ? chiffres : { devise, nombre, premier, dernier, fond, ...(fondCorrige ? { fondCorrige } : {}), ...(tiroir ? { tiroir } : {}) };
      return { corps: { x: { ...vus, enCours: true, ...(responsable ? { attendu: versTexte(attendu, decimales) } : {}),
        ouverteLe: s.ouverte_le, ouvertePar: s.qui, appareil: s.appareil_nom, releveLe: new Date() } } };
    },
  });

  // Qui a fait chaque ticket et chaque retour, d'un jour à l'autre (1.390.373) : pour les chiffres du comptoir, que seuls le
  // propriétaire et l'administrateur lisent (03 § 2.1 : ce qu'un caissier vend se compare au bureau, pas au comptoir).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/auteurs', geste: 'caisse.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      if (!(await tx.query(`select socle.mes_roles($1) && array['proprietaire', 'administrateur'] r`, [ent])).rows[0]?.r) throw new Refus('caisse.chiffres_responsable');
      const jour = (v: string | undefined) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : aujourdhuiATunis());
      const lignes = (await tx.query(`select d.cle, u.nom from socle.dossier_v10 d join socle.utilisateur u on u.id = d.cree_par
         where d.entreprise = $1 and d.collection = 'documents' and d.contenu->>'date' between $2 and $3
           and (d.contenu->>'ticket' = 'true' or (d.contenu->>'type' = 'avoir' and d.contenu ? 'retourCaisse'))`, [ent, jour(query.du), jour(query.au)])).rows as { cle: string; nom: string }[];
      return { corps: { auteurs: Object.fromEntries(lignes.map((l) => [l.cle, l.nom])) } };
    },
  });

  // Les Z passés (brique 126 ; docs/caisse.md, Z1 à Z3), les plus récents d'abord, par pages de 20 (`avant` : l'instant de
  // fermeture du dernier Z lu). Le propriétaire et l'administrateur les lisent tous ; un autre membre, ceux des sessions
  // qu'il a ouvertes ou (1.390.399) fermées : après un relais, celui qui compte le soir n'est pas celui du matin.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/z', geste: 'caisse.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      // L'instant de fermeture du dernier Z lu ; illisible, on repart du début.
      const avant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(query.avant ?? '') ? query.avant : null;
      // (1.390.399, S18) Les Z d'un jour : ouverts ou fermés ce jour-là (une caisse peut se fermer après minuit), dans l'ordre.
      const jour = /^\d{4}-\d{2}-\d{2}$/.test(query.jour ?? '') ? query.jour : null;
      const responsable = Boolean((await tx.query(`select socle.mes_roles($1) && array['proprietaire', 'administrateur'] r`, [ent])).rows[0]?.r);
      const lignes = (await tx.query(`select s.id, s.z, s.fermee_le, (${MAL_TAPE}) "malTape", u.nom ferme_par, s.fermee_par = socle.moi() a_moi from caisse.session s join socle.utilisateur u on u.id = s.fermee_par
         where s.entreprise = $1 and s.fermee_le is not null and ($2::timestamptz is null or s.fermee_le < $2)
           and ($3 or socle.moi() in (s.ouverte_par, s.fermee_par))
           and ($4::date is null or $4::date in ((s.ouverte_le at time zone 'Africa/Tunis')::date, (s.fermee_le at time zone 'Africa/Tunis')::date))
         order by s.fermee_le desc limit ${PAGE_Z + 1}`, [ent, avant, responsable, jour])).rows as { id: string; z: Record<string, unknown>; fermee_le: Date; malTape: unknown; ferme_par: string; a_moi: boolean }[];
      const page = lignes.slice(0, PAGE_Z);
      const cote = await aCoteDesZ(tx, page.map((l) => l.id), responsable, (await deviseDe(tx, ent)).decimales);
      // (1.390.397) Le mot sur un gros écart, sauté à la fermeture, s'écrit encore ici, par qui a fermé.
      const gros = await jugeDesEcarts(tx, ent), sansMot = (l: (typeof page)[number]) => l.a_moi && !l.malTape && !cote.get(l.id)?.motifEcart && gros(l.z as { ecart: string });
      return { corps: { z: page.map((l) => ({ ...l.z, ...cote.get(l.id), session: l.id, ...(l.malTape ? { fondMalTape: l.malTape } : {}), ...(sansMot(l) ? { motifAttendu: true } : {}), fermeeLe: l.fermee_le, fermePar: l.ferme_par })),
        suite: lignes.length > PAGE_Z ? page[page.length - 1]?.fermee_le.toISOString() ?? null : null } };
    },
  });

  // ── Changer de caissier (brique 123 ; 03 § 6 ; docs/caisse.md, R1 à R5) ──────────────────────────────────────────
  // Poser son code de caisse : la personne elle-même, caissier de l'entreprise. Il se garde en empreinte.
  ajouter({
    methode: 'PUT', chemin: '/entreprises/:entreprise/caisse/mon-code', geste: 'caisse.code.poser',
    corps: z.object({ code: z.string().trim().max(20) }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      verifierFormeDuCode(corps.code);
      await tx.query('select caisse.poser_code($1, $2)', [ent, await empreinte(corps.code)]);
      await tracer(tx, ent, 'caisse.code.poser', { type: 'code_caisse', id: null }, null, null);
      return { corps: { ok: true } };
    },
  });

  // Les caissiers qui peuvent prendre la caisse sur ce poste : ceux qui ont posé leur code.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/caissiers', geste: 'caisse.relais',
    traiter: async ({ params, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const caissiers = (await tx.query('select utilisateur id, nom from caisse.caissiers($1)', [params.entreprise ?? ''])).rows as { id: string; nom: string }[];
      return { corps: { caissiers: caissiers.map((c) => ({ ...c, moi: c.id === qui.utilisateur })) } };
    },
  });

  // Le relais : sur l'appareil qui tient la caisse, un caissier tape son code ; la session du poste se ferme, la sienne
  // s'ouvre sur le même appareil (la caisse ne change pas de poste), fermée à cette entreprise. Une erreur compte : après
  // 5, une attente qui s'allonge, jamais un blocage. L'erreur s'écrit, la réponse n'est donc pas une exception.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/relais', geste: 'caisse.relais',
    corps: z.object({ utilisateur: z.uuid(), code: z.string().trim().max(20) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const poste = qui.appareil && !qui.posteDUnAutre
        ? (await tx.query('select 1 from caisse.caisse where entreprise = $1 and active and appareil = $2', [ent, qui.appareil])).rowCount : 0;
      if (!poste) throw new Refus('caisse.relais_pas_ce_poste');
      const maintenant = new Date();
      const cle = `caisse:${ent}:${corps.utilisateur}`;
      const attente = (await tx.query('select socle.attente_connexion($1, $2) a', [cle, maintenant])).rows[0].a as Date | null;
      if (attente) return { statut: 403, corps: { motif: attenteLisible(attente, maintenant), qui: [], bouton: null } };
      const e = (await tx.query('select caisse.code_pour_relais($1, $2, $3) e', [ent, corps.utilisateur, qui.appareil])).rows[0].e as string | null;
      if (!e) throw new Refus('caisse.relais_sans_code');
      if (!/^[0-9]{4}$/.test(corps.code) || !await correspond(e, corps.code)) {
        const a = (await tx.query('select socle.noter_erreur($1, $2) a', [cle, maintenant])).rows[0].a as Date | null;
        const moi = String((await tx.query('select nom from socle.utilisateur where id = socle.moi()')).rows[0]?.nom ?? '');
        return { statut: 403, corps: { motif: a ? attenteLisible(a, maintenant) : motif('caisse.relais_code_faux', { qui: moi }), qui: [], bouton: null } };
      }
      await tx.query('select socle.effacer_erreurs($1)', [cle]);
      const nom = String((await tx.query('select nom from socle.utilisateur where id = $1', [corps.utilisateur])).rows[0]?.nom ?? '');
      const jeton = randomBytes(32).toString('base64url');
      const session = String((await tx.query('select caisse.relayer($1, $2, $3, $4, $5) s', [ent, corps.utilisateur, qui.session, sha256(jeton), maintenant])).rows[0].s);
      await tracer(tx, ent, 'caisse.relais', { type: 'session', id: session }, null, { vers: nom });
      return { corps: { jeton, nom } };
    },
  });

  // ── Le retour, avec le code d'un responsable (brique 124 ; 03 § 2.1 ; docs/caisse.md, T1 à T5) ─────────────────
  // Poser son code de responsable : le propriétaire ou un administrateur, lui-même. Il n'ouvre aucune session : il
  // approuve un geste, sur l'appareil de la caisse.
  ajouter({
    methode: 'PUT', chemin: '/entreprises/:entreprise/caisse/code-responsable', geste: 'caisse.code_responsable.poser',
    corps: z.object({ code: z.string().trim().max(20) }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      verifierFormeDuCode(corps.code);
      await tx.query('select caisse.poser_code_responsable($1, $2)', [ent, await empreinte(corps.code)]);
      await tracer(tx, ent, 'caisse.code_responsable.poser', { type: 'code_responsable', id: null }, null, null);
      return { corps: { ok: true } };
    },
  });
  // Les responsables qui approuvent à la caisse : ceux qui ont posé leur code.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/responsables', geste: 'caisse.ticket.rendre',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      return { corps: { responsables: (await tx.query('select utilisateur id, nom from caisse.responsables($1)', [params.entreprise ?? ''])).rows } };
    },
  });
  // (1.390.386, S25) L'accord d'un responsable présent, vérifié quand la remise se fait et pas à l'encaissement : un code faux se
  // retape devant la fenêtre. Il n'ouvre rien et ne se retient nulle part : le ticket le renvoie, et le serveur le relit.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/accord', geste: 'caisse.accord.demander',
    corps: z.object({ responsable: z.object({ utilisateur: z.uuid(), code: z.string().trim().max(20) }) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const v = await codeDuResponsable(tx, params.entreprise ?? '', corps.responsable, qui.appareil, { sans: 'caisse.accord_inconnu', inconnu: 'caisse.accord_inconnu', faux: 'caisse.accord_faux' });
      return 'reponse' in v ? v.reponse : { corps: { nom: v.approuvePar.nom } };
    },
  });
  routes.push(routeRetour(sessionOuverte));
  routes.push(...routesFacturer(sessionOuverte));
  routes.push(routeRetrouver());
  routes.push(routePhotos());
  routes.push(routeNouveautes());
  routes.push(routeFond({ deviseDe, contenuDuTiroir }), routeCorriger({ deviseDe, sessionOuverte, lireMontant, contenuDuTiroir }), routeMotifEcart());
  routes.push(...routesCaisses());
  routes.push(...routesFidelite());
  routes.push(...routesBon({ deviseDe, estResponsable: async (tx, ent) => Boolean((await tx.query(`select socle.mes_roles($1) && array['proprietaire', 'administrateur'] r`, [ent])).rows[0]?.r) }));
  routes.push(...routesCompte({ sessionOuverte, deviseDe, lireMontant }));
  routes.push(routeTiroir({ sessionOuverte, deviseDe, lireMontant, contenuDuTiroir }));
  return routes;
}
