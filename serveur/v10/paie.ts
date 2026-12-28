// La paie du dossier v10, tenue par le serveur (0014, brique 31 ; docs/paie.md). La v10 saisit ses
// salariés et leurs bulletins dans son dossier ; à chaque enregistrement, une fois tout l'envoi
// écrit, le serveur :
//   - tient la fiche de chaque salarié changé (paie.salarie) ;
//   - relit chaque bulletin changé et le RECALCULE en entiers (moteur/paie.ts) avec le barème et la
//     situation du salarié que le bulletin a figés ; il refuse s'il ne trouve pas, au millime, chaque
//     montant que l'écran a calculé (deux chemins, un chiffre) ;
//   - tient le bulletin au même état (paie.bulletin), chaque geste avec sa trace.
// Un seul refus, et rien de l'envoi n'est écrit (la transaction de l'enregistrement).

import { diviserArrondi, versTexte } from '../../moteur/argent.ts';
import { calculerBulletin, type BaremePaie, type Bulletin } from '../../moteur/paie.ts';
import { t } from '../../textes/index.ts';
import { noterSortieDeCaisse } from '../caisse/sortie.ts';
import { lireAvance, lireDeclaration, moisDe, reecrireLesMois, versementsDeSaisie, type AvanceLue, type Mois } from '../compta/paie.ts';
import { compteAEcrire, compteDeTresorerie, lirePlan } from '../compta/plan.ts';
import { requetes, type Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import '../paie/textes.ts';
import { tracer } from '../trace.ts';
import { aVraimentChange, canonique, estJour, estObjet, exact, nombreEnTexte, objetDuDossier, texteOuNul, type ChangementLu, type Json } from './lecture.ts';
import { codeDeLEcran, commeLaV10 } from './teif.ts';
import './textes.ts';

const TAUX_MAX = 1_000_000n;          // un taux à quatre décimales : 100 % = 1 000 000
// Un montant plus grand ne tiendrait plus exactement dans un nombre JSON (la base garde le barème en JSON).
const MONTANT_MAX = 10n ** 15n;

// Chaque montant du bulletin : son nom au moteur, et celui que la v10 lui donne (`computePayslip`).
export const MONTANTS: [keyof Bulletin, string][] = [
  ['brutDeBase', 'baseGross'], ['retenueAbsence', 'absenceCut'], ['primesImposables', 'taxableBonus'], ['primesNonImposables', 'freeBonus'],
  ['brut', 'gross'], ['assietteCnss', 'cnssBase'], ['cnssSalarie', 'cnssEmployee'], ['apresCnss', 'afterCnss'], ['fraisPro', 'pro'],
  ['deductionsFamille', 'family'], ['imposableAnnuel', 'annualTaxable'], ['irppAnnuel', 'irppYear'], ['irpp', 'irpp'], ['css', 'css'],
  ['autresRetenues', 'otherDeductions'], ['net', 'net'], ['cnssEmployeur', 'cnssEmployer'], ['accidentTravail', 'accident'],
  ['tfp', 'tfp'], ['foprolos', 'foprolos'], ['chargesPatronales', 'employerCharges'], ['coutEmployeur', 'employerCost'],
];

// ── Les salariés ─────────────────────────────────────────────────────────────────────────────────
// La fiche du serveur suit celle du dossier, sans la CIN ni le RIB (ils restent dans le dossier). Un
// salarié retiré du dossier garde sa fiche : ses bulletins la nomment.
async function ficheSalarie(tx: Transaction, entreprise: string, utilisateur: string, ref: string, e: Json): Promise<{ id: string; nom: string }> {
  const db = requetes(tx);
  const nom = String(e.name ?? '').trim().slice(0, 300) || '—';
  const enfants = exact(e.children ?? 0, 0);
  if (enfants === null || enfants < 0n || enfants > 99n) throw new Refus('v10.salarie_enfants', { valeurs: { salarie: nom } });
  const jour = (v: unknown) => (v === undefined || v === null || v === '' ? null : v);
  const entree = jour(e.hireDate), sortie = jour(e.endDate);
  if ((entree !== null && !estJour(entree)) || (sortie !== null && !estJour(sortie))) throw new Refus('v10.salarie_date', { valeurs: { salarie: nom } });
  const fiche = {
    nom, numero_cnss: texteOuNul(e.cnss, 40), poste: texteOuNul(e.position, 200), contrat: texteOuNul(e.contract, 40),
    chef_de_famille: e.headOfFamily === true, enfants: Number(enfants), date_entree: entree as string | null, date_sortie: sortie as string | null,
  };
  const deja = await db.selectFrom('paie.salarie').select(['id', 'nom', 'numero_cnss', 'poste', 'contrat', 'chef_de_famille', 'enfants', 'date_entree', 'date_sortie', 'revision'])
    .where('entreprise', '=', entreprise).where('ref_v10', '=', ref).executeTakeFirst();
  if (!deja) {
    const id = (await db.insertInto('paie.salarie').values({ entreprise, ref_v10: ref, ...fiche, cree_par: utilisateur }).returning('id').executeTakeFirstOrThrow()).id;
    await tracer(tx, entreprise, 'paie.salarie.enregistrer', { type: 'salarie', id }, null, { nom, contrat: fiche.contrat });
    return { id, nom };
  }
  // Seul un changement de ce que la fiche garde la touche (la v10 réécrit le salarié pour un RIB, une note…).
  const { id, revision, ...avant } = deja;
  if (canonique(avant) !== canonique(fiche)) {
    await db.updateTable('paie.salarie').set({ ...fiche, modifie_le: new Date(), revision: revision + 1n }).where('id', '=', id).execute();
    await tracer(tx, entreprise, 'paie.salarie.modifier', { type: 'salarie', id }, avant, fiche);
  }
  return { id, nom };
}

// ── Lire un bulletin de la v10 ───────────────────────────────────────────────────────────────────
// Le barème figé avec le calcul (adaptation de `computePayslip`, web/v10/adaptations.mjs), en entiers :
// les taux de la v10 sont en pour cent (9,18 → 91 800 millionièmes), les montants en dinars.
function lireBareme(b: Json): BaremePaie | null {
  const taux = (v: unknown) => { const x = exact(v ?? 0, 4); return x !== null && x >= 0n && x <= TAUX_MAX ? x : null; };
  const montant = (v: unknown) => { const x = exact(v ?? 0, 3); return x !== null && x >= 0n && x <= MONTANT_MAX ? x : null; };
  const tranches = Array.isArray(b.brackets)
    ? b.brackets.map((x) => (estObjet(x) ? { jusqua: x.upTo === null ? null : montant(x.upTo), taux: taux(x.rate), infinie: x.upTo === null } : null))
    : [];
  const enfantsMax = exact(b.maxChildren ?? 0, 0), seuil = montant(b.solidariteSeuil);
  const lu = {
    cnssSalarie: taux(b.cnssEmployee), cnssEmployeur: taux(b.cnssEmployer), accidentTravail: taux(b.accidentRate),
    tfp: taux(b.tfpRate), foprolos: taux(b.foprolosRate), solidarite: taux(b.solidarity), fraisPro: taux(b.proRate),
    plafondFraisPro: montant(b.proCap), chefDeFamille: montant(b.headOfFamily), parEnfant: montant(b.perChild),
  };
  if (Object.values(lu).some((x) => x === null) || seuil === null || enfantsMax === null || enfantsMax < 0n || enfantsMax > 99n) return null;
  if (tranches.some((x) => x === null || x.taux === null || (!x.infinie && x.jusqua === null))) return null;
  return {
    ...(lu as { [k in keyof typeof lu]: bigint }), enfantsMax: Number(enfantsMax),
    tranches: tranches.map((x) => ({ jusqua: x?.jusqua ?? null, taux: x?.taux ?? 0n })),
    // (1.390.421) Un barème figé avant le seuil de la solidarité n'en a pas : il reste lu tel qu'il a été gardé.
    ...(seuil > 0n ? { seuilSolidarite: seuil } : {}),
    ...(b.sansIrpp === true ? { sansIrpp: true } : {}),
  };
}

// Le barème tel que la base le garde : des entiers JSON (jamais un nombre à virgule).
export const baremeEnJson = (b: BaremePaie) => JSON.stringify(b, (_cle, x: unknown) => (typeof x === 'bigint' ? Number(x) : x));

type Element = { libelle: string; montant: bigint };
type BulletinLu = {
  salarie: { id: string; nom: string }; annee: number; mois: number;
  saisie: { brutDeBase: bigint; brutDuMois: bigint | null; joursOuvrables: bigint; joursAbsence: bigint; primes: (Element & { imposable: boolean })[]; retenues: Element[] };
  situation: { contrat: string | null; chefDeFamille: boolean; enfants: number };
  bareme: BaremePaie;
  calcul: Bulletin;
  paye: { le: string | null; mode: string | null; compte: string | null; reference: string | null };
};

async function lireBulletin(tx: Transaction, entreprise: string, utilisateur: string, p: Json): Promise<BulletinLu> {
  const db = requetes(tx);
  const annee = Number(p.year), mois = Number(p.month);
  const periode = `${String(p.month ?? '?').padStart(2, '0')}/${String(p.year ?? '?')}`;
  // Le salarié : sa fiche au serveur, créée depuis le dossier s'il n'en a pas encore.
  const ref = typeof p.employeeId === 'string' ? p.employeeId : '';
  let salarie = ref === '' ? undefined : await db.selectFrom('paie.salarie').select(['id', 'nom']).where('entreprise', '=', entreprise).where('ref_v10', '=', ref).executeTakeFirst();
  if (!salarie) {
    const e = ref === '' ? null : await objetDuDossier(tx, entreprise, 'employees', ref);
    if (!e) throw new Refus('v10.bulletin_salarie', { valeurs: { periode } });
    salarie = await ficheSalarie(tx, entreprise, utilisateur, ref, e);
  }
  const nom = salarie.nom;
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2200 || !Number.isInteger(mois) || mois < 1 || mois > 12) throw new Refus('v10.bulletin_periode', { valeurs: { salarie: nom } });

  const c = estObjet(p.computed) ? p.computed : {};
  const fige = c.bareme, sit = c.situation;
  if (!estObjet(fige) || !estObjet(sit)) throw new Refus('v10.bulletin_sans_bareme', { valeurs: { salarie: nom, periode } });
  const bareme = lireBareme(fige);
  if (!bareme) throw new Refus('v10.bulletin_bareme', { valeurs: { salarie: nom, periode } });

  // La saisie telle que le calcul l'a prise (arrondie au millime par la v10).
  // (1.274.0, audit du 04/11/2026, G07) Une prime peut être négative : la régularisation d'un trop-perçu sur un mois
  // suivant (`regularisationFenetre`) et la retenue des retards s'écrivent en primes signées, qui baissent le brut, la CNSS
  // et l'impôt comme à l'écran. Une retenue reste positive (elle se retire du net).
  const elements = (liste: unknown, signe: boolean) => (Array.isArray(liste) ? liste : []).map((x) => {
    const o = estObjet(x) ? x : {};
    const montant = exact(o.amount ?? 0, 3);
    const lisible = montant !== null && montant <= MONTANT_MAX && montant >= (signe ? -MONTANT_MAX : 0n);
    return { libelle: String(o.label ?? '').slice(0, 200), montant: lisible ? montant : null, imposable: o.taxable !== false };
  });
  const primes = elements(c.bonuses, true), retenues = elements(c.deductions, false);
  const brutDeBase = exact(c.baseGross ?? 0, 3), joursOuvrables = exact(c.workedDays ?? 0, 3), joursAbsence = exact(c.absentDays ?? 0, 3);
  // (1.62.0) Le salaire d'un mois complet sur lequel l'absence s'est retirée, le mois d'une entrée ou d'une sortie ; un
  // bulletin d'avant ne le porte pas : l'absence s'y retirait du brut de base.
  const brutDuMois = c.brutDuMois === undefined || c.brutDuMois === null ? brutDeBase : exact(c.brutDuMois, 3);
  if (brutDeBase === null || brutDeBase > MONTANT_MAX || joursOuvrables === null || joursOuvrables <= 0n || joursAbsence === null || joursAbsence < 0n
    || brutDuMois === null || brutDuMois < 0n || brutDuMois > MONTANT_MAX
    || [...primes, ...retenues].some((x) => x.montant === null)) {
    throw new Refus('v10.bulletin_saisie', { valeurs: { salarie: nom, periode } });
  }
  // (1.390.426) Payé à la journée ou à l'heure : le brut est le nombre au taux, au millime ; le serveur refait la multiplication.
  if (p.temps !== undefined && p.temps !== null) {
    const x = estObjet(p.temps) ? p.temps : {}, taux = exact(x.taux ?? 0, 3), nombre = exact(x.nombre ?? 0, 3);
    if (taux === null || nombre === null || taux <= 0n || nombre <= 0n || taux > MONTANT_MAX || !['jour', 'heure'].includes(String(x.unite)) || diviserArrondi(taux * nombre, 1000n) !== brutDeBase) {
      throw new Refus('v10.bulletin_temps', { valeurs: { salarie: nom, periode } });
    }
  }
  const enfants = exact(sit.children ?? 0, 0);
  if (enfants === null || enfants < 0n || enfants > 99n) throw new Refus('v10.bulletin_situation', { valeurs: { salarie: nom, periode } });
  const situation = { contrat: texteOuNul(c.contrat, 40), chefDeFamille: sit.headOfFamily === true, enfants: Number(enfants) };
  const saisie = {
    brutDeBase, brutDuMois: brutDuMois === brutDeBase ? null : brutDuMois, joursOuvrables, joursAbsence,
    primes: primes.map((x) => ({ libelle: x.libelle, montant: x.montant ?? 0n, imposable: x.imposable })),
    retenues: retenues.map((x) => ({ libelle: x.libelle, montant: x.montant ?? 0n })),
  };

  // Deux chemins, un chiffre : le moteur du serveur recalcule, chaque montant doit tomber juste.
  const calcul = calculerBulletin(
    { chefDeFamille: situation.chefDeFamille, enfants: situation.enfants },
    { brut: brutDeBase, joursOuvrables, joursAbsence, ...(saisie.brutDuMois === null ? {} : { brutDuMois: saisie.brutDuMois }), primes: saisie.primes, retenues: saisie.retenues.map((x) => x.montant) },
    bareme,
  );
  for (const [n, a] of MONTANTS) {
    const ecran = exact(c[a] ?? 0, 3);
    if (ecran !== calcul[n]) {
      throw new Refus('v10.bulletin_ecart', { valeurs: { salarie: nom, periode, montant: t(`paie.montant.${n}`), ecran: nombreEnTexte(c[a]), serveur: versTexte(calcul[n] as bigint, 3) } });
    }
  }
  // Ce que le formulaire de la v10 refuse (10.10.0), le serveur le refuse aussi, quel que soit le chemin.
  if (calcul.brut <= 0n || calcul.assietteCnss < 0n) throw new Refus('v10.bulletin_brut', { valeurs: { salarie: nom, periode } });
  if (calcul.net < 0n) throw new Refus('v10.bulletin_net', { valeurs: { salarie: nom, periode } });

  const payeLe = p.paidDate === undefined || p.paidDate === null || p.paidDate === '' ? null : p.paidDate;
  if (payeLe !== null && !estJour(payeLe)) throw new Refus('v10.bulletin_paye_le', { valeurs: { salarie: nom, periode } });
  return {
    salarie, annee, mois, saisie, situation, bareme, calcul,
    paye: { le: payeLe, mode: texteOuNul(p.method, 40), compte: texteOuNul(p.accountId, 200), reference: texteOuNul(p.reference, 200) },
  };
}

// (1.390.91, revue du 30/11, BACK-2) Le barème que l'entreprise applique aujourd'hui à CE salarié : ses réglages de paie
// (`_racine/payrollSettings`), le régime de son contrat et la solidarité du mois — calculé par le moteur de l'écran lui-même.
// Le serveur croyait le barème que le poste lui envoyait : un bulletin sans CNSS ni impôt était gardé, et la déclaration
// CNSS disait 0.
type Coeur = { payrollSettings: (d: unknown) => unknown; computePayslip: (e: unknown, i: unknown, s: unknown) => { bareme?: unknown } };
// (1.390.108) Les barèmes ADMIS : celui de l'entreprise, et celui que chaque cabinet qui tient ce dossier a réglé dans sa fiche
// (`paie` : taux du client et des contrats — c'est avec eux que la paie du Cabinet calcule). Un CIVP sans CNSS employeur,
// réglé au Cabinet, était refusé comme un bulletin qui OUBLIE la CNSS. La garde tient : un bulletin qui n'en suit aucun est
// refusé.
async function baremesAttendus(tx: Transaction, entreprise: string, ref: string, annee: number, mois: number): Promise<BaremePaie[]> {
  const lu = async (collection: string, cle: string) => { const o = await objetDuDossier(tx, entreprise, collection, cle); return o === null ? {} : commeLaV10(o); };
  const coeur = codeDeLEcran<Coeur>('core.js');
  const company = await lu('_racine', 'company');
  const salarie = ref === '' ? {} : await lu('employees', ref);
  const fiches = (await tx.query('select contenu -> \'paie\' paie from cabinet.fiche where entreprise = $1', [entreprise])).rows as { paie: unknown }[];
  const sources = [await lu('_racine', 'payrollSettings'), ...fiches.map((f) => f.paie).filter(estObjet)];
  const out: BaremePaie[] = [];
  for (const payrollSettings of sources) {
    const c = coeur.computePayslip(salarie, { year: annee, month: mois, gross: 0 }, coeur.payrollSettings({ payrollSettings, company }));
    const bareme = estObjet(c.bareme) ? lireBareme(c.bareme) : null;
    if (bareme) out.push(bareme);
  }
  return out;
}
const baremeFige = (q: unknown) => {
  const c = estObjet(q) && estObjet(q.computed) ? q.computed : null;
  const b = c && estObjet(c.bareme) ? lireBareme(c.bareme) : null;
  return b ? baremeEnJson(b) : null;
};

// ── Tenir un bulletin au serveur ─────────────────────────────────────────────────────────────────
async function tenirBulletin(tx: Transaction, entreprise: string, utilisateur: string, cle: string, p: Json, avant: unknown = null): Promise<void> {
  const db = requetes(tx);
  const b = await lireBulletin(tx, entreprise, utilisateur, p);
  // (1.390.421) Un poste resté sur une version d'avant la loi de finances 2027 calcule janvier sans solidarité et le note
  // (`cssFinie`) : son bulletin est refusé, avec le geste qui débloque. Un ancien bulletin qu'on paie seulement passe.
  const calculDe = (x: unknown) => (estObjet(x) && estObjet(x.computed) ? x.computed : null), calcule = calculDe(p);
  if (calcule?.cssFinie && canonique(calcule) !== canonique(calculDe(avant))) {
    throw new Refus('v10.bulletin_css_finie', { valeurs: { salarie: b.salarie.nom, periode: `${String(b.mois).padStart(2, '0')}/${b.annee}` } });
  }
  // Un barème qui change (un bulletin nouveau, ou recalculé) ne peut pas OUBLIER ce que l'entreprise applique : la CNSS
  // (salarié, employeur) et l'impôt. Les autres écarts passent — les taux d'un mois passé ont pu être autres, et le
  // serveur ne garde pas leur histoire. Un bulletin qui garde son barème figé (5.0.0) passe tel quel.
  if (baremeFige(avant) !== baremeEnJson(b.bareme)) {
    const attendus = await baremesAttendus(tx, entreprise, typeof p.employeeId === 'string' ? p.employeeId : '', b.annee, b.mois);
    const sansImpot = (x: BaremePaie) => x.sansIrpp === true || !x.tranches.some((t) => t.taux > 0n);
    const oublie = (attendu: BaremePaie) => (b.bareme.cnssSalarie === 0n && attendu.cnssSalarie > 0n) || (b.bareme.cnssEmployeur === 0n && attendu.cnssEmployeur > 0n)
      || (sansImpot(b.bareme) && !sansImpot(attendu));
    if (attendus.length && attendus.every(oublie)) {
      throw new Refus('v10.bulletin_bareme_autre', { valeurs: { salarie: b.salarie.nom, periode: `${String(b.mois).padStart(2, '0')}/${b.annee}` } });
    }
  }
  const k = b.calcul;
  const champs = {
    salarie: b.salarie.id, annee: b.annee, mois: b.mois,
    brut_de_base: b.saisie.brutDeBase, brut_du_mois: b.saisie.brutDuMois, jours_ouvrables: b.saisie.joursOuvrables, jours_absence: b.saisie.joursAbsence,
    primes: JSON.stringify(b.saisie.primes.map((x) => ({ libelle: x.libelle, montant: Number(x.montant), imposable: x.imposable }))),
    retenues: JSON.stringify(b.saisie.retenues.map((x) => ({ libelle: x.libelle, montant: Number(x.montant) }))),
    contrat: b.situation.contrat, chef_de_famille: b.situation.chefDeFamille, enfants: b.situation.enfants, bareme: baremeEnJson(b.bareme),
    retenue_absence: k.retenueAbsence, primes_imposables: k.primesImposables, primes_non_imposables: k.primesNonImposables,
    brut: k.brut, assiette_cnss: k.assietteCnss, cnss_salarie: k.cnssSalarie, frais_pro: k.fraisPro, deductions_famille: k.deductionsFamille,
    imposable_annuel: k.imposableAnnuel, irpp_annuel: k.irppAnnuel, irpp: k.irpp, css: k.css, autres_retenues: k.autresRetenues, net: k.net,
    cnss_employeur: k.cnssEmployeur, accident_travail: k.accidentTravail, tfp: k.tfp, foprolos: k.foprolos,
    charges_patronales: k.chargesPatronales, cout_employeur: k.coutEmployeur,
    paye_le: b.paye.le, mode: b.paye.mode, compte: b.paye.compte, reference: b.paye.reference,
  };
  const pourTrace = { annee: b.annee, mois: b.mois, net: k.net, coutEmployeur: k.coutEmployeur, payeLe: b.paye.le };
  const deja = await db.selectFrom('paie.bulletin').select(['id', 'revision', 'annee', 'mois', 'net', 'cout_employeur', 'paye_le'])
    .where('entreprise', '=', entreprise).where('ref_v10', '=', cle).executeTakeFirst();
  // (1.274.0, audit du 04/11/2026, G06) Un salarié n'a qu'un bulletin par mois : un second (deux postes qui établissent le
  // même mois, un envoi rejoué, deux envois au même instant) doublerait le salaire, les cotisations et le paiement. La base
  // le tient (0190, `bulletin_un_par_mois`) ; son refus devient une phrase.
  const double = () => new Refus('v10.bulletin_double', { valeurs: { salarie: b.salarie.nom, periode: `${String(b.mois).padStart(2, '0')}/${b.annee}` } });
  const tenu = <T>(p: Promise<T>) => p.catch((e: unknown) => {
    const pg = e as { code?: string; constraint?: string };
    throw pg.code === '23505' && pg.constraint === 'bulletin_un_par_mois' ? double() : e;
  });
  if (deja) {
    await tenu(db.updateTable('paie.bulletin').set({ ...champs, modifie_par: utilisateur, modifie_le: new Date(), revision: deja.revision + 1n }).where('id', '=', deja.id).execute());
    await tracer(tx, entreprise, 'paie.bulletin.modifier', { type: 'bulletin', id: deja.id },
      { annee: deja.annee, mois: deja.mois, net: deja.net, coutEmployeur: deja.cout_employeur, payeLe: deja.paye_le, revision: deja.revision }, pourTrace);
  } else {
    const id = (await tenu(db.insertInto('paie.bulletin').values({ entreprise, ref_v10: cle, ...champs, cree_par: utilisateur }).returning('id').executeTakeFirstOrThrow())).id;
    await tracer(tx, entreprise, 'paie.bulletin.etablir', { type: 'bulletin', id }, null, pourTrace);
  }
}

// ── Un bulletin payé ou validé ne change plus (1.274.0, audit du 04/11/2026, G05) ─────────────────────────────────
// L'écran le refusait seul ; le serveur acceptait tout bulletin dont le calcul tombait juste. Désormais :
// - un bulletin VALIDÉ par le cabinet (`valideLe`) ne change plus ni de salarié, ni de mois, ni de montant, et ne se retire
//   pas : une correction passe par une régularisation sur un mois suivant ;
// - la validation elle-même (la poser, la retirer, la changer) ne vient que du cabinet qui tient le dossier : l'entreprise
//   n'écrit pas « validé par ton cabinet » sur son propre bulletin ;
// - un bulletin PAYÉ (`paidDate`) ne change plus de montant tant qu'il reste payé, et ne se retire pas : ce qui manquait ou
//   a été payé en trop passe par « Régulariser sur un mois suivant » ; un virement rejeté, par « Annuler le paiement »,
//   geste à part, après lequel le bulletin redevient à payer. Le paiement lui-même (date, compte, mode) reste corrigeable.
const FIGE = ['employeeId', 'year', 'month', 'computed'];
export async function garderLesBulletins(tx: Transaction, entreprise: string, changements: ChangementLu[]): Promise<void> {
  const bulletins = changements.filter((c) => c.collection === 'payslips' && aVraimentChange(c));
  if (!bulletins.length) return;
  let cabinet: boolean | null = null;
  const parLeCabinet = async () => (cabinet ??= (await tx.query('select socle.perimetre_cabinet($1) is not null v', [entreprise])).rows[0]?.v === true);
  for (const c of bulletins) {
    const av = estObjet(c.avant) ? c.avant : null, ap = estObjet(c.apres) ? c.apres : null;
    const qui = av ?? ap;
    const valeurs = { periode: `${String(qui?.month ?? '?').padStart(2, '0')}/${String(qui?.year ?? '?')}` };
    if (av?.valideLe && !ap) throw new Refus('v10.bulletin_valide_retire', { valeurs });
    if (av?.valideLe && differe(av, ap, FIGE)) throw new Refus('v10.bulletin_valide', { valeurs });
    if (ap && differe(av, ap, ['valideLe']) && (av?.valideLe || ap.valideLe) && !await parLeCabinet()) throw new Refus('v10.bulletin_validation_cabinet', { valeurs });
    if (av?.paidDate && !ap) throw new Refus('v10.bulletin_paye_retire', { valeurs });
    if (av?.paidDate && ap?.paidDate && differe(av, ap, FIGE)) throw new Refus('v10.bulletin_paye', { valeurs });
  }
}

// ── La période close (1.266.6 ; cadrage 16 § 10.1, point 7 ; 04 § 5.1 et § 6) ──────────────────────────────────
// Ce qui est daté jusqu'à la clôture des périodes du dossier (`_racine/closedUntil`) ne bouge plus. L'écran le refusait
// seul (`closedBlock`) ; le serveur acceptait tout. Il refuse désormais un bulletin, un congé, une avance ou un pointage
// qu'un envoi crée, change ou retire dans la période close. Sauf un FAIT d'argent arrivé après la fermeture (04 § 5.1) :
// une avance nouvelle, un salaire payé qui ne l'était pas ; il garde sa vraie date, et ses écritures vont au premier jour
// ouvert des livres (0018). Ce qui ne touche ni l'argent ni la date (le pointage d'un relevé, la remise du bulletin, un
// justificatif) passe toujours. La clôture vue est la plus courte d'avant et d'après l'envoi : un envoi gardé sans réseau
// peut rouvrir puis corriger, ou corriger puis clôturer.
const deuxC = (n: number) => String(n).padStart(2, '0');
const finDuMois = (o: Json | null) => {
  const a = Number(o?.year), m = Number(o?.month);
  return Number.isInteger(a) && Number.isInteger(m) && m >= 1 && m <= 12 ? `${a}-${deuxC(m)}-${deuxC(new Date(Date.UTC(a, m, 0)).getUTCDate())}` : null;
};
const jourDe = (v: unknown) => (typeof v === 'string' && v !== '' ? v.slice(0, 10) : null);
const differe = (x: Json | null, y: Json | null, champs: string[]) => champs.some((k) => canonique(x?.[k]) !== canonique(y?.[k]));
// Le pointage d'un mois : chaque case, retard ou badge changé à son jour ; le reste (les heures sup du mois) au dernier
// jour du mois, comme l'écran (`closedBlock(dernier, 'Ce pointage')`).
// (1.271.0) `motifs` : le « Pourquoi ? » facultatif d'une absence, une note à son jour. (1.390.457) `prevu` et `faits` : l'horaire posé
// dans « La semaine », et les heures faites, chacun à son jour.
const PAR_JOUR = ['jours', 'retards', 'badges', 'motifs', 'heures', 'prevu', 'faits'];
const vide = (v: unknown) => v === undefined || v === null || (estObjet(v) && !Object.keys(v).length);
function joursDuPointage(x: Json | null, y: Json | null): (string | null)[] {
  if (!x) return [];
  const fin = finDuMois(x), mois = fin ? fin.slice(0, 8) : '';
  const out: (string | null)[] = [];
  for (const champ of PAR_JOUR) {
    const u = estObjet(x[champ]) ? x[champ] : {}, v = estObjet(y?.[champ]) ? y[champ] : {};
    for (const k of new Set([...Object.keys(u), ...Object.keys(v)])) if (canonique(u[k]) !== canonique(v[k])) out.push(/^\d{1,2}$/.test(k) ? mois + k.padStart(2, '0') : fin);
  }
  const reste = (o: Json | null) => canonique(Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => ![...PAR_JOUR, 'id', 'employeeId', 'year', 'month'].includes(k) && !vide(v))));
  if (reste(x) !== reste(y)) out.push(fin);
  return out;
}
// Les jours qu'un changement touche, partie par partie (ceux que `closedBlock` regarde à l'écran).
function joursTouches(c: ChangementLu): (string | null)[] {
  const av = estObjet(c.avant) ? c.avant : null, ap = estObjet(c.apres) ? c.apres : null;
  if (c.collection === 'payslips') {
    const jours: (string | null)[] = [];
    if (!av || !ap || differe(av, ap, ['employeeId', 'year', 'month', 'computed'])) jours.push(finDuMois(av), finDuMois(ap));
    // Un salaire payé qui ne l'était pas est un fait ; changer ou retirer un paiement déjà fait ne l'est pas.
    if (jourDe(av?.paidDate) && differe(av, ap, ['paidDate', 'method', 'accountId'])) jours.push(jourDe(av?.paidDate), jourDe(ap?.paidDate));
    return jours;
  }
  if (c.collection === 'leaves') return differe(av, ap, ['employeeId', 'kind', 'from', 'to', 'paid', 'statut']) ? [av?.from, av?.to, ap?.from, ap?.to].map(jourDe) : [];
  // Une avance nouvelle est un fait d'argent : acceptée, quelle que soit sa date.
  if (c.collection === 'advances') return av && differe(av, ap, ['employeeId', 'date', 'amount', 'monthly', 'accountId', 'method']) ? [jourDe(av.date), jourDe(ap?.date)] : [];
  if (c.collection === 'timesheets') {
    // Créé, retiré, ou passé à un autre mois : chaque jour qu'il porte, des deux côtés.
    return !av || !ap || differe(av, ap, ['employeeId', 'year', 'month']) ? [...joursDuPointage(av, null), ...joursDuPointage(ap, null)] : joursDuPointage(av, ap);
  }
  return [];
}
const PARTIES_DATEES = ['payslips', 'leaves', 'advances', 'timesheets'];
const enClair = (j: string) => j.split('-').reverse().join('/');
export async function garderLaCloture(tx: Transaction, entreprise: string, changements: ChangementLu[]): Promise<void> {
  const paie = changements.filter((c) => PARTIES_DATEES.includes(c.collection) && aVraimentChange(c));
  if (!paie.length) return;
  const envoi = changements.find((c) => c.collection === '_racine' && c.cle === 'closedUntil');
  const avant = envoi ? envoi.avant : (await requetes(tx).selectFrom('socle.dossier_v10').select('contenu')
    .where('entreprise', '=', entreprise).where('collection', '=', '_racine').where('cle', '=', 'closedUntil').executeTakeFirst())?.contenu;
  const apres = envoi ? envoi.apres : avant;
  const jusqua = [avant, apres].map((v) => (estJour(v) ? v : '')).reduce((a, b) => (a < b ? a : b));
  if (!jusqua) return;
  for (const c of paie) {
    const jour = joursTouches(c).filter((j): j is string => estJour(j) && j <= jusqua).sort()[0];
    if (jour) throw new Refus('v10.paie_periode_close', { valeurs: { partie: t(`v10.partie.${c.collection}`), jour: enClair(jour), jusqua: enClair(jusqua) } });
  }
}

export async function suivrePaie(tx: Transaction, entreprise: string, utilisateur: string, changements: ChangementLu[]): Promise<void> {
  const salaries = changements.filter((c) => c.collection === 'employees' && estObjet(c.apres) && aVraimentChange(c));
  const bulletins = changements.filter((c) => c.collection === 'payslips' && aVraimentChange(c));
  const avances = changements.filter((c) => c.collection === 'advances' && aVraimentChange(c));
  // (1.266.6 ; 16 § 10.1, point 3) Une déclaration payée, un versement de saisie : leurs mois aussi se réécrivent.
  const declarations = changements.filter((c) => c.collection === 'socialFilings' && aVraimentChange(c));
  const fiches = changements.filter((c) => c.collection === 'employees' && aVraimentChange(c));
  if (!fiches.length && !bulletins.length && !avances.length && !declarations.length) return;
  const db = requetes(tx);
  // Les mois dont les écritures changent (brique 34) : celui de chaque bulletin AVANT l'envoi (un
  // bulletin déplacé quitte son mois), et celui de chaque avance, avant et après.
  const mois: Mois[] = bulletins.length
    ? (await db.selectFrom('paie.bulletin').select(['annee', 'mois']).where('entreprise', '=', entreprise).where('ref_v10', 'in', bulletins.map((c) => c.cle)).execute())
    : [];
  for (const c of avances) {
    const avant = lireAvance(c.avant), apres = c.apres === null ? null : lireAvance(c.apres);
    if (apres === 'illisible') throw new Refus('v10.avance_illisible');
    for (const a of [avant, apres]) if (a !== null && a !== 'illisible') mois.push(moisDe(a.date));
  }
  for (const c of declarations) {
    const avant = lireDeclaration(c.avant), apres = c.apres === null ? null : lireDeclaration(c.apres);
    if (apres === 'illisible') throw new Refus('v10.declaration_illisible');
    for (const f of [avant, apres]) if (f !== null && f !== 'illisible') mois.push(moisDe(f.date));
  }
  // Seuls les versements de saisie qui changent réécrivent leur mois (un RIB modifié ne réécrit rien) ; un versement
  // illisible NOUVEAU se refuse, une donnée ancienne ne bloque jamais la fiche.
  const signe = (s: { cle: string; lu: AvanceLue | 'illisible' | null }) => (s.lu === null || s.lu === 'illisible' ? `${s.cle}|${s.lu}` : `${s.cle}|${s.lu.date}|${s.lu.montant}|${s.lu.compte}|${s.lu.mode}`);
  for (const c of fiches) {
    const avant = versementsDeSaisie(c.avant), apres = c.apres === null ? [] : versementsDeSaisie(c.apres);
    const a = new Set(avant.map(signe)), b = new Set(apres.map(signe));
    if (apres.some((s) => s.lu === 'illisible' && !a.has(signe(s)))) throw new Refus('v10.saisie_illisible');
    for (const s of [...avant.filter((x) => !b.has(signe(x))), ...apres.filter((x) => !a.has(signe(x)))]) if (s.lu !== null && s.lu !== 'illisible') mois.push(moisDe(s.lu.date));
  }

  // 1. Les fiches des salariés changés (avant leurs bulletins : un bulletin et son salarié arrivent souvent ensemble).
  for (const c of salaries) await ficheSalarie(tx, entreprise, utilisateur, c.cle, c.apres as Json);

  // 2. Les bulletins retirés (la v10 le permet, en prévenant : « mieux vaut le corriger »), chacun avec sa trace. Avant
  //    ceux qui s'établissent (1.274.0, G06) : un bulletin retiré puis refait dans le même envoi ne se compte pas deux fois.
  for (const c of bulletins) {
    if (c.apres !== null) continue;
    const b = await db.selectFrom('paie.bulletin').select(['id', 'annee', 'mois', 'net', 'cout_employeur', 'paye_le']).where('entreprise', '=', entreprise).where('ref_v10', '=', c.cle).executeTakeFirst();
    if (!b) continue;
    await db.deleteFrom('paie.bulletin').where('id', '=', b.id).execute();
    await tracer(tx, entreprise, 'paie.bulletin.supprimer', { type: 'bulletin', id: b.id }, { annee: b.annee, mois: b.mois, net: b.net, coutEmployeur: b.cout_employeur, payeLe: b.paye_le }, null);
  }

  // 3. Chaque bulletin changé, recalculé et tenu : ceux qui existaient d'abord (un bulletin qui change de mois libère le sien).
  const tenus = bulletins.filter((c) => estObjet(c.apres)).sort((x, y) => Number(x.avant === null) - Number(y.avant === null));
  for (const c of tenus) await tenirBulletin(tx, entreprise, utilisateur, c.cle, c.apres as Json, c.avant);

  // 4. Les écritures des mois touchés, avant et après l'envoi (en totaux, sans un nom).
  if (bulletins.length) {
    mois.push(...await db.selectFrom('paie.bulletin').select(['annee', 'mois']).where('entreprise', '=', entreprise).where('ref_v10', 'in', bulletins.map((c) => c.cle)).execute());
  }
  await reecrireLesMois(tx, entreprise, mois);

  // 5. (16 § 10.1, urgence 5) Un salaire ou une avance dont le PAIEMENT change (payé, annulé, autre jour, autre compte) :
  //    s'il part en espèces du tiroir, caisse ouverte, la Caisse le note dans sa session, et son Z ne le compte pas en manque.
  const paiement = (b: unknown) => (estObjet(b) && b.paidDate ? canonique({ le: b.paidDate, compte: b.accountId ?? '', net: estObjet(b.computed) ? b.computed.net ?? null : null }) : '');
  const versee = (a: unknown) => (estObjet(a) ? canonique({ le: a.date ?? null, compte: a.accountId ?? '', montant: a.amount ?? 0 }) : '');
  const payes = bulletins.filter((c) => paiement(c.avant) !== paiement(c.apres));
  const versees = avances.filter((c) => versee(c.avant) !== versee(c.apres));
  if (!payes.length && !versees.length) return;
  const plan = await lirePlan(tx, entreprise);
  // (1.390.394) Le mode aussi, comme les livres : un virement sans compte écrit ne sort pas d'une caisse par défaut.
  const compte = (id: string | null, mode: string | null) => compteDeTresorerie(plan, id, mode ?? '')?.id;
  for (const c of payes) {
    const b = c.apres === null ? undefined : await db.selectFrom('paie.bulletin').select(['net', 'paye_le', 'mode', 'compte']).where('entreprise', '=', entreprise).where('ref_v10', '=', c.cle).executeTakeFirst();
    await noterSortieDeCaisse(tx, entreprise, { nature: 'salaire', origine: `payslips/${c.cle}`, montant: b?.paye_le ? b.net : 0n, jour: b?.paye_le ?? null, compte: compte(b?.compte ?? null, b?.mode ?? null) });
  }
  for (const c of versees) {
    const a = c.apres === null ? null : lireAvance(c.apres);
    const v = a !== null && a !== 'illisible' ? a : null;
    await noterSortieDeCaisse(tx, entreprise, { nature: 'avance', origine: `advances/${c.cle}`, montant: v ? v.montant : 0n, jour: v ? v.date : null, compte: compte(v ? v.compte : null, v ? v.mode : null) });
  }
}

// (1.390.394, M51) Un salaire, une avance, une déclaration ou une saisie qu'on PAIE écrit le compte d'où l'argent sort. Qui ne
// voit pas les comptes de trésorerie (la paie, un cabinet) ne peut pas l'écrire : le serveur l'écrit pour lui, et garde celui
// qu'il a déjà écrit quand un envoi suivant revient sans lui. Un paiement d'avant, sans compte, reste tel quel.
export async function ecrireLesComptesDeLaPaie(tx: Transaction, entreprise: string, changements: { collection: string; cle: string; contenu: unknown }[],
  actuels: Map<string, { contenu: unknown }>): Promise<void> {
  type Flux = { avant: Json | null; apres: Json; mode: unknown };
  const flux: Flux[] = [];
  const saisies = (o: unknown) => (estObjet(o) && Array.isArray(o.saisies) ? o.saisies : []).filter(estObjet)
    .flatMap((s) => (Array.isArray(s.versements) ? s.versements : []).filter(estObjet).map((v) => ({ cle: `${String(s.id)}/${String(v.id)}`, v })));
  for (const c of changements) {
    if (!estObjet(c.contenu)) continue;
    const lu = actuels.get(`${c.collection}/${c.cle}`)?.contenu, avant = estObjet(lu) ? lu : null;
    if (c.collection === 'payslips' || c.collection === 'socialFilings') { if (c.contenu.paidDate) flux.push({ avant: avant?.paidDate ? avant : null, apres: c.contenu, mode: c.contenu.method || 'virement' }); }
    else if (c.collection === 'advances') flux.push({ avant, apres: c.contenu, mode: c.contenu.method || 'virement' });
    else if (c.collection === 'employees') {
      const deja = new Map(saisies(avant).map((x) => [x.cle, x.v]));
      for (const { cle, v } of saisies(c.contenu)) flux.push({ avant: deja.get(cle) ?? null, apres: v, mode: v.method || 'virement' });
    }
  }
  const sans = flux.filter((f) => !f.apres.accountId);
  if (!sans.length) return;
  const neufs = sans.filter((f) => !f.avant), plan = neufs.length ? await lirePlan(tx, entreprise) : null;
  for (const f of sans) {
    const compte = f.avant ? f.avant.accountId : plan && compteAEcrire(plan, String(f.mode));
    if (compte) f.apres.accountId = compte;
  }
}
