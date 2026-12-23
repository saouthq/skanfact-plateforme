// Le fond d'une ouverture, dans la Trésorerie (1.390.386 ; docs/caisse.md, « Le fond de l'ouverture entre dans la Trésorerie »).
// Le Z compte le tiroir à partir de son fond ; la Trésorerie, à partir de ses mouvements. Une caissière ouvrait une deuxième
// caisse avec 100 DT de monnaie : le Z tombait juste, et la Trésorerie gardait 100 DT de moins pour toujours.
//
//   - Après l'ouverture, ce que SkanFact garde pour le tiroir EST son fond, quel que soit le rôle de qui ouvre. L'écart
//     s'écrit une fois, ici, dans un mouvement qui porte la session (`fond-<session>`).
//   - Qui ouvre dit d'où vient l'argent, s'il le sait (`origine`) ; sinon le mouvement reste à préciser : une entrée ou une
//     sortie sans contrepartie, en attente chez le comptable, jamais un produit ni une perte inventés.
//   - « À préciser » n'est pas une alerte qu'on éteint : il se déduit du mouvement. Le responsable le précise, et c'est CE
//     mouvement qui change (jamais un second) ; s'il avait déjà noté l'argent, le sien reste et celui de l'ouverture s'en va.
//   - Sans `origine` (un écran d'avant, un appel direct), rien ne s'écrit : cet écran notait son mouvement lui-même.

import { z } from 'zod';
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { tracer } from '../trace.ts';
import { appliquer } from '../v10/dossier.ts';
import { enNombreV10, nombreEnTexte } from '../v10/lecture.ts';
import { codeDeLEcran, commeLaV10 } from '../v10/teif.ts';
import { rendre, t } from '../../textes/index.ts';
import { filtrer, mesRoles } from '../v10/droits.ts';
import { argentEntreCaisses } from './entre-caisses.ts';
import { codeDuResponsable } from './retour.ts';
import { compteDuTiroir } from './sortie.ts';
import './textes.ts';

type Json = Record<string, unknown>;
type Core = { accountBalance: (data: Json, company: Json, compte: string, jour: string) => { balance: number }; normCurrency: (devise: unknown) => string };
const texte = (v: unknown) => (typeof v === 'string' ? v : '');
const enClair = (jour: string) => jour.split('-').reverse().join('/');
const enEntier = (v: unknown, decimales: number) => { const n = Math.abs(Number(nombreEnTexte(v))); return Number.isFinite(n) ? depuisTexte(n.toFixed(decimales), decimales) : 0n; };

// Ce que SkanFact garde aujourd'hui pour ces comptes : le calcul de l'écran (`accountBalance`), sur tout ce qui passe par un
// compte. Les pièces sans paiement et leurs lignes n'y sont pour rien : elles ne se lisent pas.
// (1.390.391) Et les tickets s'additionnent dans la base, par jour, compte et mode : soixante mille tickets faisaient lire quarante
// mégaoctets, et le serveur ne répondait à personne pendant ce temps. Des autres pièces, seulement ce que ce calcul lit. L'essai
// compare ce solde à celui de l'écran sur le dossier entier.
const PARTIES = ['accounts', 'documents', 'facturesDeTickets', 'ventesAvant', 'purchases', 'payslips', 'advances', 'socialFilings', 'employees', 'movements'];
export async function soldesDesTiroirs(tx: Transaction, ent: string, comptes: string[], decimales: number): Promise<Map<string, bigint>> {
  if (!comptes.length) return new Map();
  const { accountBalance, normCurrency } = codeDeLEcran<Core>('core.js');
  const fiche = commeLaV10((await tx.query(`select contenu from socle.dossier_v10 where entreprise = $1 and collection = '_racine' and cle = 'company'`, [ent])).rows[0]?.contenu ?? {}) as Json;
  // Une fiche sans devise, ou en « TND », est en dinars, comme à l'écran : ses tickets disent « DT ».
  const societe: Json = { ...fiche, currency: normCurrency(fiche.currency) };
  // `au_comptoir` : un ticket dans la devise de l'entreprise (tous, à la caisse). Jugé une fois, pour les deux moitiés.
  const lignes = (await tx.query(`with d as not materialized (
      select collection, rang, cle, contenu, collection = 'documents' and contenu->>'type' = 'facture' and coalesce(contenu->>'ticket', '') = 'true' and coalesce(contenu->>'currency', '') in ('', $3)
          and jsonb_typeof(contenu->'payments') = 'array' au_comptoir
        from socle.dossier_v10 where entreprise = $1 and collection = any($2)), l as (
    select collection, rang, cle, case when collection in ('documents', 'purchases')
          then jsonb_build_object('type', contenu->'type', 'kind', contenu->'kind', 'currency', contenu->'currency', 'exchangeRate', contenu->'exchangeRate', 'payments', contenu->'payments')
        when collection = 'payslips' then (contenu - 'computed') || jsonb_build_object('computed', jsonb_build_object('net', contenu->'computed'->'net')) else contenu end contenu
      from d where not coalesce(au_comptoir, false) and (collection not in ('documents', 'facturesDeTickets', 'purchases', 'ventesAvant') or coalesce(contenu->'payments', '[]'::jsonb) <> '[]'::jsonb)
        and (collection <> 'documents' or contenu->>'type' = 'facture') and (collection <> 'payslips' or coalesce(contenu->>'paidDate', '') <> '')
    union all
    select 'tickets', null, null, jsonb_build_object('date', p->'date', 'accountId', p->'accountId', 'method', p->'method', 'amount', jsonb_build_object('~n', sum(round(coalesce(p->'amount'->>'~n', p->>'amount')::numeric, 3))::text))
      from d, jsonb_array_elements(contenu->'payments') p where au_comptoir group by p->'date', p->'accountId', p->'method')
    select collection, contenu from l
      order by collection collate "C", rang, cle collate "C"`, [ent, PARTIES, texte(societe.currency)])).rows as { collection: string; contenu: Json }[];
  const partie = (nom: string) => lignes.filter((l) => l.collection === nom).map((l) => commeLaV10(l.contenu));
  const data: Json = { ...Object.fromEntries(PARTIES.map((p) => [p, partie(p)])), documents: [...partie('documents'), { type: 'facture', payments: partie('tickets') }] };
  const jour = aujourdhuiATunis();
  return new Map(comptes.map((c) => [c, BigInt(Math.round(accountBalance(data, societe, c, jour).balance * 10 ** decimales))]));
}

// Le mouvement d'une ouverture encore à préciser : une entrée ou une sortie de ce tiroir, sans contrepartie.
const aDire = (m: Json) => m.ouverture === true && (m.kind === 'autre-entree' || m.kind === 'autre-sortie') && !texte(m.compte);

// D'où vient l'argent (ou où il est allé) : le gérant, un autre compte de l'entreprise (une banque, une autre caisse), un manque.
// Une origine qui ne va pas avec le sens de l'écart, ou un compte disparu : à préciser, jamais devinée.
async function selonOrigine(tx: Transaction, ent: string, tiroir: string, entree: boolean, origine: string): Promise<Json> {
  const dit = (code: string, valeurs?: Record<string, string>) => rendre(t(code, valeurs), 'fr');
  if (origine.startsWith('compte:')) {
    const autre = origine.slice('compte:'.length);
    const a = (await tx.query(`select contenu->>'kind' genre, contenu->>'name' nom from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and cle = $2 and cle <> $3`, [ent, autre, tiroir])).rows[0] as { genre: string | null; nom: string | null } | undefined;
    if (a) {
      const label = a.genre === 'caisse' ? dit(entree ? 'caisse.fond.pris_a_une_caisse' : 'caisse.fond.passe_a_une_caisse', { nom: a.nom ?? '' }) : dit(entree ? 'caisse.fond.pris_a_la_banque' : 'caisse.fond.verse_a_la_banque');
      return { kind: 'virement', accountId: entree ? autre : tiroir, versAccountId: entree ? tiroir : autre, label };
    }
  }
  if (origine === 'apport' && entree) return { kind: 'apport', accountId: tiroir, label: dit('caisse.fond.apport') };
  if (origine === 'retrait' && !entree) return { kind: 'retrait', accountId: tiroir, label: dit('caisse.fond.retrait') };
  if (origine === 'manque' && !entree) return { kind: 'autre-sortie', accountId: tiroir, compte: '658', label: dit('caisse.fond.manque') };
  return { kind: entree ? 'autre-entree' : 'autre-sortie', accountId: tiroir, compte: '', label: dit(entree ? 'caisse.fond.entree_a_preciser' : 'caisse.fond.sortie_a_preciser') };
}

const rangSuivant = async (tx: Transaction, ent: string) => Number((await tx.query(`select coalesce(max(rang), -1) + 1 n from socle.dossier_v10 where entreprise = $1 and collection = 'movements'`, [ent])).rows[0].n);

// À l'ouverture : l'écart entre ce que le tiroir contient et ce que SkanFact gardait pour lui, noté du jour. Aucun écart, rien.
export async function noterLeFond(tx: Transaction, ent: string, utilisateur: string, o: { session: string; tiroir: string; fond: bigint; origine: string; decimales: number }) {
  const garde = (await soldesDesTiroirs(tx, ent, [o.tiroir], o.decimales)).get(o.tiroir) ?? 0n;
  const ecart = o.fond - garde;
  if (ecart === 0n) return null;
  const entree = ecart > 0n;
  const cle = `fond-${o.session}`;
  const contenu: Json = { id: cle, date: aujourdhuiATunis(), amount: enNombreV10(versTexte(entree ? ecart : -ecart, o.decimales)), method: 'especes', reference: rendre(t('caisse.fond.reference'), 'fr'),
    ouverture: true, ouvertureDe: o.tiroir, ...await selonOrigine(tx, ent, o.tiroir, entree, o.origine) };
  // (1.390.390) Ce qui était déjà noté à l'ouverture est dans ce que SkanFact gardait : cela n'explique pas l'écart. Le mouvement à
  // préciser s'en souvient (`compris`), sans comparer d'heures : l'essai a son horloge, et une ligne retouchée change de date.
  if (aDire(contenu)) {
    const compris = (await memesSommes(tx, ent, contenu, o.decimales)).filter((l) => texte(l.contenu.date) <= aujourdhuiATunis()).map((l) => l.cle);
    if (compris.length) contenu.compris = compris;
  }
  const rang = await rangSuivant(tx, ent);
  const [ecrit] = await appliquer(tx, ent, utilisateur, [{ collection: 'movements', cle, rang, revision: null, contenu }], { serveur: true });
  return { cle, rang, revision: ecrit?.revision ?? 1, contenu, aPreciser: aDire(contenu) };
}

type LigneDuDossier = { cle: string; rang: number | null; revision: string; contenu: Json };
// Le responsable a peut-être déjà noté cet argent dans la Trésorerie (la recette portée à la banque hier soir, tapée ce matin) :
// même tiroir, même sens, même somme, à une semaine près. Ce que le Z d'une session fermée a déjà compté n'en est pas, ni ce qui
// était noté avant cette ouverture (`compris`) : le choisir remettrait l'écart dans la Trésorerie.
async function dejaNotes(tx: Transaction, ent: string, fond: Json, decimales: number): Promise<LigneDuDossier[]> {
  const compris = new Set(Array.isArray(fond.compris) ? fond.compris : []);
  return (await memesSommes(tx, ent, fond, decimales)).filter((l) => !compris.has(l.cle)).slice(0, 3);
}
async function memesSommes(tx: Transaction, ent: string, fond: Json, decimales: number): Promise<LigneDuDossier[]> {
  const tiroir = texte(fond.accountId), entree = fond.kind === 'autre-entree', montant = enEntier(fond.amount, decimales);
  const lignes = (await tx.query(`select d.cle, d.rang, d.revision, d.contenu from socle.dossier_v10 d
     where d.entreprise = $1 and d.collection = 'movements' and d.contenu->>'date' between ($2::date - 7)::text and ($2::date + 7)::text
       and coalesce(d.contenu->>'ouverture', '') <> 'true'
       and (case when $4 then (d.contenu->>'kind' = 'virement' and d.contenu->>'versAccountId' = $3) or (d.contenu->>'kind' = 'apport' and d.contenu->>'accountId' = $3)
                 else d.contenu->>'kind' in ('virement', 'retrait') and d.contenu->>'accountId' = $3 end)
       and not exists (select 1 from caisse.sortie x join caisse.session s on s.id = x.session where x.entreprise = $1 and s.fermee_le is not null
         and left(x.origine, length('movements/' || d.cle || '#')) = 'movements/' || d.cle || '#')
     order by d.contenu->>'date' desc, d.rang desc limit 50`, [ent, texte(fond.date), tiroir, entree])).rows as LigneDuDossier[];
  return lignes.filter((l) => enEntier(l.contenu.amount, decimales) === montant);
}

// ── Un fond mal tapé (1.390.394, essai S40 ; docs/caisse.md, « Un fond mal tapé se corrige ») ──
// 1 210 tapés pour 1 120 : le Z du soir annonçait 90 dinars manquants, sortis au 658, et l'ouverture en gardait 90 de trop, sans
// contrepartie. Rien ne manquait. Ce qu'une ouverture a fait au tiroir : en plus, positif ; en moins, négatif.
const valeurDuFond = (m: Json, tiroir: string, decimales: number) => (m.kind === 'virement' ? m.versAccountId === tiroir : ['apport', 'pret', 'autre-entree'].includes(texte(m.kind))) ? enEntier(m.amount, decimales) : -enEntier(m.amount, decimales);
const mouvementDuFond = async (tx: Transaction, ent: string, session: string, verrou = false) => (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10
  where entreprise = $1 and collection = 'movements' and cle = 'fond-' || $2${verrou ? ' for update' : ''}`, [ent, session])).rows[0] as LigneDuDossier | undefined;
const absolu = (n: bigint) => (n < 0n ? -n : n);
// L'argent pris à une autre caisse, ou passé à elle : son tiroir en dépend, une correction du fond n'y touche pas.
async function autreCaisse(tx: Transaction, ent: string, m: Json, tiroir: string): Promise<string | null> {
  if (m.kind !== 'virement') return null;
  const autre = texte(m.accountId) === tiroir ? texte(m.versAccountId) : texte(m.accountId);
  return ((await tx.query(`select contenu->>'name' nom from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and cle = $2 and contenu->>'kind' = 'caisse'`, [ent, autre])).rows[0]?.nom as string | undefined) ?? null;
}

// Pour le Z : ce que l'ouverture avait trouvé de plus ou de moins, et les corrections de son fond, dans l'ordre.
export async function fondDeLaSession(tx: Transaction, ent: string, session: string, tiroir: string | undefined, decimales: number) {
  const m = tiroir ? await mouvementDuFond(tx, ent, session) : undefined;
  const corrections = (await tx.query(`select f.avant::text avant, f.apres::text apres, u.nom qui, a.nom approuve, f.cree_le le from caisse.fond_corrige f join socle.utilisateur u on u.id = f.fait_par
    left join socle.utilisateur a on a.id = f.approuve_par where f.session = $1 order by f.cree_le, f.id`, [session])).rows as { avant: string; apres: string; qui: string; approuve: string | null; le: Date }[];
  return { ecart: m && tiroir && !await autreCaisse(tx, ent, m.contenu, tiroir) ? valeurDuFond(m.contenu, tiroir, decimales) : 0n, corrections };
}

type Session = { id: string; fond: string; jour: string; fermee: boolean; ecart: string | null; compte: string | null };
const lireLaSession = async (tx: Transaction, ent: string, session: string) => (await tx.query(`select s.id, s.fond::text fond, (s.ouverte_le at time zone 'Africa/Tunis')::date::text jour, s.fermee_le is not null fermee, s.ecart::text ecart, k.compte_v10 compte
    from caisse.session s join caisse.caisse k on k.id = s.caisse where s.entreprise = $1 and s.id = $2 for update of s`, [ent, session])).rows[0] as Session | undefined;
const refuserLeClos = async (tx: Transaction, ent: string, jours: string[]) => {
  const jusqua = texte((await tx.query(`select contenu from socle.dossier_v10 where entreprise = $1 and collection = '_racine' and cle = 'closedUntil'`, [ent])).rows[0]?.contenu);
  const clos = jours.filter((j) => jusqua && j <= jusqua).sort()[0];
  if (clos) throw new Refus('caisse.fond_cloture', { valeurs: { jour: enClair(clos), jusqua: enClair(jusqua) } });
};

// La caisse est ouverte : son fond change, et la Trésorerie avec lui, d'autant. Le mouvement de l'ouverture suit (il s'en va si
// l'écart disparaît) ; déjà dit, il garde sa réponse tant que l'argent va dans le même sens.
async function changerLeFond(tx: Transaction, ent: string, utilisateur: string, s: Session, tiroir: string | undefined, apres: bigint, approuve: string | null, decimales: number) {
  const avant = BigInt(s.fond), m = tiroir ? await mouvementDuFond(tx, ent, s.id, true) : undefined;
  const caisse = m && tiroir ? await autreCaisse(tx, ent, m.contenu, tiroir) : null;
  if (caisse) throw new Refus('caisse.fond_entre_caisses', { valeurs: { nom: caisse } });
  await tx.query('insert into caisse.fond_corrige (entreprise, session, avant, apres, fait_par, approuve_par) values ($1, $2, $3, $4, socle.moi(), $5)', [ent, s.id, avant.toString(), apres.toString(), approuve]);
  await tx.query('update caisse.session set fond = $2 where id = $1', [s.id, apres.toString()]);
  if (!tiroir) return null;
  const jour = m ? texte(m.contenu.date) : s.jour;
  await refuserLeClos(tx, ent, [jour]);
  const v = m ? valeurDuFond(m.contenu, tiroir, decimales) : 0n, neuf = v + apres - avant, entree = neuf > 0n;
  const garde = m && !aDire(m.contenu) && neuf > 0n === v > 0n ? m.contenu : { id: `fond-${s.id}`, date: jour, method: 'especes', reference: rendre(t('caisse.fond.reference'), 'fr'), ouverture: true, ouvertureDe: tiroir, ...await selonOrigine(tx, ent, tiroir, entree, '') };
  const contenu: Json | null = neuf === 0n ? null : { ...garde, amount: enNombreV10(versTexte(absolu(neuf), decimales)) };
  if (!m && !contenu) return null;
  if (contenu && aDire(contenu)) {
    const compris = (await memesSommes(tx, ent, contenu, decimales)).filter((l) => texte(l.contenu.date) <= jour).map((l) => l.cle);
    if (compris.length) contenu.compris = compris;
  }
  const rang = m ? m.rang : await rangSuivant(tx, ent);
  const [ecrit] = await appliquer(tx, ent, utilisateur, [{ collection: 'movements', cle: `fond-${s.id}`, rang, revision: m ? Number(m.revision) : null, contenu }], { serveur: true });
  return { cle: `fond-${s.id}`, rang, revision: ecrit?.revision ?? null, contenu };
}

// « Le fond était mal tapé », dit par le responsable. Caisse ouverte : le fond redevient ce que SkanFact gardait. Après le Z : lui
// ne se réécrit pas ; le mouvement de l'ouverture prend la contrepartie de l'écart, dans l'autre sens, et les deux s'annulent. Il ne
// se dit que si l'écart du Z va dans l'autre sens, et qu'il s'en trouve réduit : sinon l'argent était bien là.
const malTapeApresZ = (v: bigint, ecart: bigint) => v !== 0n && ecart !== 0n && v > 0n !== ecart > 0n && absolu(v + ecart) < absolu(ecart);
async function direMalTape(tx: Transaction, ent: string, utilisateur: string, session: string, decimales: number) {
  // La session d'abord : une fermeture en même temps attend, ou son Z est déjà là.
  const s = z.uuid().safeParse(session).success ? await lireLaSession(tx, ent, session) : undefined;
  const m = s && await mouvementDuFond(tx, ent, s.id, true);
  // Déjà dit autrement (« apportés par le gérant », choisi d'avance à l'ouverture), il se corrige encore ; dit mal tapé, c'est fait.
  if (!s || !m || m.contenu.malTape) throw new Refus('caisse.fond_deja_dit');
  const tiroir = texte(m.contenu.ouvertureDe) || texte(m.contenu.accountId), v = valeurDuFond(m.contenu, tiroir, decimales), apres = BigInt(s.fond) - v;
  const caisse = await autreCaisse(tx, ent, m.contenu, tiroir);
  if (caisse) throw new Refus('caisse.fond_entre_caisses', { valeurs: { nom: caisse } });
  if (s.fermee ? !malTapeApresZ(v, BigInt(s.ecart ?? 0)) : apres < 0n) throw new Refus('caisse.fond_origine');
  await tracer(tx, ent, 'caisse.fond.preciser', { type: 'session_caisse', id: s.id }, { fond: versTexte(BigInt(s.fond), decimales) }, { origine: 'mal-tape', fond: versTexte(apres, decimales) });
  if (!s.fermee) return [await changerLeFond(tx, ent, utilisateur, s, tiroir, apres, null, decimales)].filter((x) => x !== null);
  await refuserLeClos(tx, ent, [texte(m.contenu.date)]);
  const reste = Object.fromEntries(Object.entries(m.contenu).filter(([k]) => !['versAccountId', 'compris'].includes(k)));
  const par = String((await tx.query('select nom from socle.utilisateur where id = socle.moi()')).rows[0]?.nom ?? '');
  const contenu: Json = { ...reste, kind: v > 0n ? 'autre-entree' : 'autre-sortie', accountId: tiroir, compte: v > 0n ? '658' : '758', label: rendre(t('caisse.fond.mal_tape'), 'fr'), ecartDe: s.id, malTape: { par, le: aujourdhuiATunis() } };
  const [ecrit] = await appliquer(tx, ent, utilisateur, [{ collection: 'movements', cle: m.cle, rang: m.rang, revision: Number(m.revision), contenu }], { serveur: true });
  return [{ cle: m.cle, rang: m.rang, revision: ecrit?.revision ?? null, contenu }];
}

// Corriger le fond au comptoir, la caisse ouverte sur CET appareil : par qui la tient. Se rapprocher de ce que SkanFact gardait ne
// cache rien ; s'en éloigner ferait passer un manque de la journée pour un manque d'avant : il y faut le code d'un responsable.
type Tenue = { id: string; appareil: string; appareil_nom: string; qui: string; compte: string | null };
type OutilsDuComptoir = Outils & { sessionOuverte: (tx: Transaction, entreprise: string, appareil: string | null) => Promise<Tenue | undefined>; lireMontant: (valeur: string, decimales: number) => bigint };
export function routeCorriger({ deviseDe, sessionOuverte, lireMontant }: OutilsDuComptoir): Route<never> {
  const route: Route<{ fond: string; responsable?: { utilisateur: string; code: string } | undefined }> = {
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/corriger-fond', geste: 'caisse.fond.corriger',
    corps: z.object({ fond: z.string().trim().min(1).max(30), responsable: z.object({ utilisateur: z.uuid(), code: z.string().trim().max(20) }).optional() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const tenue = await sessionOuverte(tx, ent, qui.appareil);
      if (!tenue) throw new Refus('caisse.fond_apres_z');
      if (tenue.appareil !== qui.appareil) throw new Refus('caisse.fond_ailleurs', { valeurs: { appareil: tenue.appareil_nom, qui: tenue.qui } });
      const s = await lireLaSession(tx, ent, tenue.id);
      if (!s || s.fermee) throw new Refus('caisse.fond_apres_z');
      const { decimales } = await deviseDe(tx, ent), apres = lireMontant(corps.fond, decimales), avant = BigInt(s.fond), roles = await mesRoles(tx, ent);
      if (apres === avant) return { corps: { fond: versTexte(avant, decimales) } };
      const tiroir = await compteDuTiroir(tx, ent, s.compte), m = tiroir ? await mouvementDuFond(tx, ent, s.id) : undefined;
      const garde = avant - (m && tiroir ? valeurDuFond(m.contenu, tiroir, decimales) : 0n);
      let approuve: { id: string; nom: string } | null = null;
      if (absolu(apres - garde) > absolu(avant - garde) && !roles.includes('proprietaire') && !roles.includes('administrateur')) {
        const v = await codeDuResponsable(tx, ent, corps.responsable, qui.appareil, { sans: 'caisse.fond_sans_responsable', inconnu: 'caisse.accord_inconnu', faux: 'caisse.accord_faux' });
        if ('reponse' in v) return v.reponse;
        approuve = v.approuvePar;
      }
      await tracer(tx, ent, 'caisse.fond.corriger', { type: 'session_caisse', id: s.id }, { fond: versTexte(avant, decimales) }, { fond: versTexte(apres, decimales), ...(approuve ? { approuvePar: approuve.nom } : {}) });
      const mouvement = await changerLeFond(tx, ent, qui.utilisateur, s, tiroir, apres, approuve?.id ?? null, decimales);
      const lit = mouvement ? filtrer(roles, [{ collection: 'movements', cle: mouvement.cle, contenu: mouvement.contenu ?? {} }]).objets.length > 0 : false;
      return { corps: { fond: versTexte(apres, decimales), aPreciser: Boolean(mouvement?.contenu && aDire(mouvement.contenu)), ...(mouvement && lit ? { mouvement } : {}) } };
    },
  };
  return route as unknown as Route<never>;
}

// Ce que le responsable a encore à dire : les ouvertures dont l'argent n'a pas de contrepartie, la plus récente d'abord.
export async function fondsAPreciser(tx: Transaction, ent: string, decimales: number) {
  const l = (await tx.query(`select s.id session, k.nom caisse, u.nom qui, s.ouverte_le le, s.fond::text fond, s.ecart::text ecart, d.contenu from caisse.session s
      join socle.dossier_v10 d on d.entreprise = s.entreprise and d.collection = 'movements' and d.cle = 'fond-' || s.id
      join caisse.caisse k on k.id = s.caisse join socle.utilisateur u on u.id = s.ouverte_par
     where s.entreprise = $1 and d.contenu->>'kind' in ('autre-entree', 'autre-sortie') and coalesce(d.contenu->>'compte', '') = ''
     order by s.ouverte_le desc limit 20`, [ent])).rows as { session: string; caisse: string; qui: string; le: Date; fond: string; ecart: string | null; contenu: Json }[];
  const fonds = [];
  for (const f of l) {
    if (!aDire(f.contenu)) continue;
    const v = valeurDuFond(f.contenu, texte(f.contenu.accountId), decimales), auZ = f.ecart === null ? null : BigInt(f.ecart);
    // (1.390.394) « Le fond était mal tapé » : tant que la caisse est ouverte, ou quand son Z a trouvé l'inverse. `ecartZ` : à montrer avec.
    const malTape = auZ === null ? BigInt(f.fond) - v >= 0n : malTapeApresZ(v, auZ);
    fonds.push({ session: f.session, caisse: f.caisse, qui: f.qui, le: f.le, ...(malTape ? { malTape, fond: versTexte(BigInt(f.fond), decimales), garde: versTexte(BigInt(f.fond) - v, decimales) } : {}), ...(malTape && auZ !== null ? { ecartZ: versTexte(auZ, decimales) } : {}), entree: f.contenu.kind === 'autre-entree', montant: versTexte(enEntier(f.contenu.amount, decimales), decimales), compte: texte(f.contenu.accountId), date: texte(f.contenu.date),
      deja: (await dejaNotes(tx, ent, f.contenu, decimales)).map((d) => ({ cle: d.cle, date: texte(d.contenu.date), nature: texte(d.contenu.kind), libelle: texte(d.contenu.label), autre: texte(d.contenu.accountId) === texte(f.contenu.accountId) ? texte(d.contenu.versAccountId) : texte(d.contenu.accountId) })) });
  }
  return fonds;
}

type Outils = { deviseDe: (tx: Transaction, entreprise: string) => Promise<{ devise: string; decimales: number }> };
export function routeFond({ deviseDe }: Outils): Route<never> {
  const route: Route<{ origine: string }> = {
    methode: 'PUT', chemin: '/entreprises/:entreprise/caisse/fond/:session', geste: 'caisse.fond.preciser',
    corps: z.object({ origine: z.string().trim().min(1).max(250) }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const lire = async (cle: string) => (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'movements' and cle = $2 for update`, [ent, cle])).rows[0] as LigneDuDossier | undefined;
      const { decimales } = await deviseDe(tx, ent);
      if (corps.origine === 'mal-tape') return { corps: { mouvements: await direMalTape(tx, ent, qui.utilisateur, params.session ?? '', decimales) } };
      const fond = await lire(`fond-${params.session ?? ''}`);
      if (!fond || !aDire(fond.contenu)) throw new Refus('caisse.fond_deja_dit');
      const entree = fond.contenu.kind === 'autre-entree', tiroir = texte(fond.contenu.accountId), montant = enEntier(fond.contenu.amount, decimales);
      const changer = (l: LigneDuDossier, contenu: Json | null) => ({ collection: 'movements', cle: l.cle, rang: l.rang, revision: Number(l.revision), contenu });
      const dit = (code: string, valeurs?: Record<string, string>) => rendre(t(code, valeurs), 'fr');
      // L'argent était déjà noté dans la Trésorerie (`deja:`) : ce mouvement-là, pas un second. Sinon, d'où il vient.
      const cleDite = corps.origine.startsWith('deja:') ? corps.origine.slice('deja:'.length) : '';
      const note = cleDite && (await dejaNotes(tx, ent, fond.contenu, decimales)).some((d) => d.cle === cleDite) ? await lire(cleDite) : undefined;
      if (cleDite && !note) throw new Refus('caisse.fond_origine');
      const neuf = note ? note.contenu : await selonOrigine(tx, ent, tiroir, entree, corps.origine);
      if (!note && aDire({ ...neuf, ouverture: true })) throw new Refus('caisse.fond_origine');
      const reste = Object.fromEntries(Object.entries(fond.contenu).filter(([k]) => !['kind', 'accountId', 'versAccountId', 'compte', 'label', 'compris'].includes(k)));
      // Passé d'une caisse à l'autre : l'autre tiroir l'a peut-être déjà vu partir, à son ouverture ou à son Z (entre-caisses.ts).
      const autre = neuf.kind === 'virement' ? texte(texte(neuf.accountId) === tiroir ? neuf.versAccountId : neuf.accountId) : '';
      const lues = new Map<string, LigneDuDossier>();
      const issue = autre ? await argentEntreCaisses(tx, ent, { session: params.session ?? '', autre, montant: entree ? montant : -montant, decimales, ...(note ? { tape: note.cle } : {}),
        aDire: async (cles) => {
          for (const l of (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'movements' and cle = any($2) and contenu->>'accountId' = $3 for update`, [ent, cles, autre])).rows as LigneDuDossier[]) if (aDire(l.contenu)) lues.set(l.cle, l);
          return [...lues.values()].map((l) => ({ cle: l.cle, valeur: (l.contenu.kind === 'autre-entree' ? 1n : -1n) * enEntier(l.contenu.amount, decimales), compris: Array.isArray(l.contenu.compris) ? l.contenu.compris.map(String) : [] }));
        } }) : { virement: true as const, marque: false };
      const changements: ReturnType<typeof changer>[] = [];
      if (!issue.virement) {
        // Le Z de l'autre caisse l'a déjà passé en perte (ou en gain) : la même contrepartie, dans l'autre sens, l'annule.
        const nom = String((await tx.query(`select contenu->>'name' nom from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and cle = $2`, [ent, autre])).rows[0]?.nom ?? '');
        changements.push(changer(fond, { ...reste, kind: entree ? 'autre-entree' : 'autre-sortie', accountId: tiroir, compte: entree ? '658' : '758', label: dit(entree ? 'caisse.fond.pris_deja_compte' : 'caisse.fond.passe_deja_compte', { nom }), ...(issue.ecartDe ? { ecartDe: issue.ecartDe } : {}) }));
        if (note) changements.push(changer(note, null));
      } else {
        // Un virement, et un seul. Il est parti AVANT que ce tiroir se compte (`ouvertureDe`), et l'autre quand son ouverture l'a vu
        // (`ouvertureAutre`) : leurs Z ne le recomptent pas.
        const marques = { ouverture: true, ouvertureDe: tiroir, ...(issue.marque ? { ouvertureAutre: autre } : {}) };
        if (note) changements.push(changer(note, { ...note.contenu, ...marques }), changer(fond, null));
        else changements.push(changer(fond, { ...reste, ...neuf, ...marques }));
        const jumelle = issue.autre ? lues.get(issue.autre.cle) : undefined;
        if (issue.autre && jumelle) {
          const r = issue.autre.reste;
          changements.push(changer(jumelle, r === 0n ? null : { ...jumelle.contenu, kind: r > 0n ? 'autre-entree' : 'autre-sortie', amount: enNombreV10(versTexte(r > 0n ? r : -r, decimales)), label: dit(r > 0n ? 'caisse.fond.entree_a_preciser' : 'caisse.fond.sortie_a_preciser') }));
        }
      }
      // Ce qui est clôturé a été transmis au comptable et ne bouge plus (la règle de la Trésorerie). Marquer un mouvement déjà noté ne
      // change ni sa somme ni son compte : il passe.
      const jusqua = texte((await tx.query(`select contenu from socle.dossier_v10 where entreprise = $1 and collection = '_racine' and cle = 'closedUntil'`, [ent])).rows[0]?.contenu);
      const clos = [fond, ...lues.values(), ...(note ? [note] : [])].filter((l) => changements.some((c) => c.cle === l.cle) && !(l === note && issue.virement)).map((l) => texte(l.contenu.date)).filter((j) => jusqua && j <= jusqua).sort()[0];
      if (clos) throw new Refus('caisse.fond_cloture', { valeurs: { jour: enClair(clos), jusqua: enClair(jusqua) } });
      const ecrits = await appliquer(tx, ent, qui.utilisateur, changements, { serveur: true });
      await tracer(tx, ent, 'caisse.fond.preciser', { type: 'session_caisse', id: params.session ?? '' }, { nature: texte(fond.contenu.kind) }, { origine: corps.origine });
      return { corps: { mouvements: changements.map((c, i) => ({ cle: c.cle, rang: c.rang, revision: ecrits[i]?.revision ?? null, contenu: c.contenu })) } };
    },
  };
  return route as unknown as Route<never>;
}
