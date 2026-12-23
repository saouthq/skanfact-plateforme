// La facture d'un ticket déjà payé (1.390.392 ; docs/caisse.md, « La facture d'un ticket »). Tout client qui la demande l'obtient
// (loi 2015-36, art. 29 ; code de la TVA, art. 18-II). UNE règle : le ticket reste la vente ; la facture la redit au nom du client,
// avec un numéro de la série des factures, et n'ajoute que son timbre. Ni chiffre d'affaires, ni TVA, ni stock, ni points en plus.
//
//   - Un ticket, une facture : redemandée, c'est la même qui revient. Le ticket est verrouillé d'abord ; un retour en même temps attend.
//   - Elle est refaite des lignes SCELLÉES du ticket, jamais de ce qu'un écran envoie ; son total hors timbre est celui du ticket, sinon
//     tout s'annule, numéro compris.
//   - Un ticket rendu en partie se facture en entier, ses avoirs cités : une facture « de ce qui reste » donne une autre TVA.
//   - Son timbre est dû aujourd'hui, au mois de la facture. En espèces, il entre dans le tiroir de la caisse ouverte ici, et dans son Z.
//   - Rangée à part (`facturesDeTickets`) : ce qui additionne les pièces ne la voit pas. Un lecteur qui l'oublie ne montre rien, il
//     ne compte jamais deux fois.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { motif, rendre, t } from '../../textes/index.ts';
import { versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import { requetes, type Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { regle } from '../regles.ts';
import { tracer } from '../trace.ts';
import { appliquer, auComptoir, FACTURES_DE_TICKETS, garderLeTeif, societeDuDossier, tiersDuDossier, type Changement } from '../v10/dossier.ts';
import { filtrer, mesRoles } from '../v10/droits.ts';
import { enNombreV10, estObjet, nombreEnTexte, type Json } from '../v10/lecture.ts';
import { reprendreAvantEmission } from '../v10/numerotation.ts';
import { adresseImprimee, clientDeLaCaisse, codeDeLEcran, commeLaV10, identiteALEmission, manquesAvantNumero } from '../v10/teif.ts';
import { creerBrouillon, DECIMALES, emettre, lirePieceBrute, resteAvant, timbreDeFactureSurLeTicket } from '../ventes/porte.ts';
import { factureDuTicket, type LigneDuDossier } from './facture-liee.ts';
import { codeDuResponsable } from './retour.ts';
import { compteDuTiroir } from './sortie.ts';
import './textes.ts';

const texte = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const enClair = (jour: string) => jour.split('-').reverse().join('/');
const MODES = ['especes', 'carte', 'cheque'] as const;
type Session = { id: string; appareil: string; appareil_nom: string; qui: string; compte: string | null };
type SessionOuverte = (tx: Transaction, entreprise: string, appareil: string | null) => Promise<Session | undefined>;
type Qui = { utilisateur: string; appareil: string | null };

// ── Le ticket ───────────────────────────────────────────────────────────────────────────────────
async function lireTicket(tx: Transaction, ent: string, cle: string, verrou: boolean) {
  const l = (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and cle = $2${verrou ? ' for update' : ''}`, [ent, cle])).rows[0] as LigneDuDossier | undefined;
  const id = l && l.contenu.ticket === true ? (await tx.query(`select p.id from ventes.piece p join caisse.ticket k on k.piece = p.id where p.entreprise = $1 and p.ref_v10 = $2 and p.statut = 'emise'`, [ent, cle])).rows[0]?.id as string | undefined : undefined;
  if (!l || !id) throw new Refus('caisse.facture_pas_un_ticket');
  const p = await lirePieceBrute(tx, ent, id);
  const { decimales } = await requetes(tx).selectFrom('socle.devise').select('decimales').where('code', '=', p.devise).executeTakeFirstOrThrow();
  const timbre = p.totaux?.timbre ?? 0n, net = p.totaux?.net_a_payer ?? 0n;
  const avoirs = (await tx.query(`select a.numero_texte numero, a.date_piece::text date, (a.total_ttc - a.timbre)::text montant from ventes.piece a
     where a.entreprise = $1 and a.corrige = $2 and a.type = 'avoir' and a.statut = 'emise' order by a.date_piece, a.id`, [ent, id])).rows as { numero: string; date: string; montant: string }[];
  // Rendu en entier : ligne par ligne au comptoir ; un avoir du bureau n'a pas ses lignes, il se juge à sa somme.
  const rendues = new Map((await tx.query(`select l->>'ligneTicket' i, sum(coalesce(l->'qty'->>'~n', l->>'qty')::numeric)::text q from socle.dossier_v10 d, jsonb_array_elements(d.contenu->'lines') l
     where d.entreprise = $1 and d.collection = 'documents' and d.contenu->>'type' = 'avoir' and d.contenu->>'creditOf' = $2 and coalesce(d.contenu->>'number', '') <> '' and l ? 'ligneTicket' group by 1`, [ent, cle])).rows.map((r) => [String(r.i), Number(r.q)]));
  const lignes = Array.isArray(l.contenu.lines) ? l.contenu.lines as Json[] : [];
  const rendu = avoirs.reduce((s, a) => s + BigInt(a.montant), 0n);
  const toutRendu = avoirs.length > 0 && (rendu >= net - timbre || lignes.every((x, i) => (rendues.get(String(i)) ?? 0) >= Number(nombreEnTexte(x.qty))));
  return { ligne: l, piece: p, id, decimales, timbre, net, horsTimbre: net - timbre, avoirs, rendu, toutRendu, numero: String(l.contenu.number ?? ''), date: p.date_piece };
}
type Ticket = Awaited<ReturnType<typeof lireTicket>>;

// Ce que la facture redit du ticket : comment il a été payé, ce qu'il doit encore, ce qui en a été rendu. Son propre timbre n'est pas
// à elle (les deux se cumulent), sauf celui d'avant la règle `timbre.ticket`, au tarif d'une facture : `timbreRepris`.
async function redire(tx: Transaction, ent: string, k: Ticket, repris: boolean): Promise<Json> {
  const nombre = (n: bigint) => enNombreV10(versTexte(n, k.decimales));
  const c = k.ligne.contenu, caisse = estObjet(c.caisse) ? c.caisse : {};
  const echange = estObjet(caisse.echange) ? texte(caisse.echange.avoir) : '';
  const paiements = (Array.isArray(c.payments) ? c.payments : []).filter(estObjet).filter((p) => Number(nombreEnTexte(p.amount)) > 0)
    .map((p, i) => ({ mode: texte(p.method), montant: p.amount, date: texte(p.date), ...(!i && echange ? { avoir: echange } : {}) }));
  const du = BigInt(await resteAvant(tx, ent, k.id)), vente = k.horsTimbre - k.rendu;
  return { id: k.ligne.cle, number: k.numero, ...(texte(c.numeroPoste) && c.numeroPoste !== k.numero ? { numeroPoste: c.numeroPoste } : {}), date: k.date,
    net: nombre(k.horsTimbre), ...(k.timbre ? { timbre: nombre(k.timbre) } : {}), ...(repris ? { timbreRepris: true } : {}), paiements, reste: nombre(du <= 0n ? 0n : du < vente ? du : vente),
    ...(k.avoirs.length ? { avoirs: k.avoirs.map((a) => ({ number: a.numero, date: a.date, net: nombre(BigInt(a.montant)) })) } : {}) };
}

// ── Le client ───────────────────────────────────────────────────────────────────────────────────
type Teif = { compacterMF: (v: unknown) => string; lireIdentifiantClient: (v: unknown) => { ok: boolean; personne?: boolean; etranger?: boolean } };
const T = () => codeDeLEcran<Teif>('teif.js');
// Un matricule tapé à la caisse : la lettre-clé suffit (« 1234567/A »), le reste sert à la facture électronique, qui a son contrôle.
const matriculeLisible = (v: string) => { const i = T().lireIdentifiantClient(v); return (i.ok && !i.personne) || /^\d{7}[A-Z]([A-Z]{2}\d{3})?$/.test(T().compacterMF(v)); };
const estPersonne = (fiche: Json) => T().lireIdentifiantClient(fiche.matricule).personne === true;
// Ce que la loi demande au nom du client (code de la TVA, art. 18-II) : le nom, l'adresse, et le matricule d'une entreprise.
const manqueAuClient = (c: Json, entreprise: boolean) => [!texte(c.name) && 'nom', !adresseImprimee(c) && 'adresse', entreprise && !texte(c.matricule) && 'matricule'].filter((x) => typeof x === 'string');
const ficheDuClient = async (tx: Transaction, ent: string, cle: string) => (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'clients' and cle = $2`, [ent, cle])).rows[0] as LigneDuDossier | undefined;
// La même entreprise : les sept chiffres et la lettre-clé. Le reste (code TVA, établissement) s'écrit ou non, selon qui tape.
const ficheDuMatricule = async (tx: Transaction, ent: string, matricule: string) => (/^\d{7}[A-Z]/.test(T().compacterMF(matricule)) ? (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'clients'
    and left(regexp_replace(upper(coalesce(contenu->>'matricule', '')), '[\\s/.\\-_]', '', 'g'), 8) = $2 order by (coalesce(contenu->>'archived', '') = 'true'), rang, cle limit 1`, [ent, T().compacterMF(matricule).slice(0, 8)])).rows[0] : undefined) as LigneDuDossier | undefined;

const demandeur = z.object({ nom: z.string().trim().max(200), adresse: z.string().trim().max(500) });
const corpsFacturer = z.object({
  id: z.string().trim().min(1).max(200), ticket: z.string().min(1).max(200),
  // Une fiche du dossier ; une entreprise neuve ; un particulier, qui n'a pas de fiche.
  client: z.string().min(1).max(200).optional(), particulier: z.boolean().optional(),
  nouveau: demandeur.extend({ matricule: z.string().trim().max(60) }).optional(), passage: demandeur.extend({ cin: z.string().trim().max(30).optional() }).optional(),
  // Ce qui manquait à la fiche choisie : gardé sur elle.
  complement: z.object({ matricule: z.string().trim().max(60).optional(), adresse: z.string().trim().max(500).optional() }).optional(),
  mode: z.enum(MODES).optional(), compte: z.string().max(200).optional(), total: z.string().regex(/^\d+(\.\d+)?$/),
  responsable: z.object({ utilisateur: z.uuid(), code: z.string().trim().max(20) }).optional(),
});
type Demande = z.infer<typeof corpsFacturer>;

const MANQUES: Record<string, string> = { nom: 'caisse.facture_sans_nom', adresse: 'caisse.facture_sans_adresse', matricule: 'caisse.facture_sans_matricule' };
const refuserSiManque = (c: Json, entreprise: boolean) => { const m = manqueAuClient(c, entreprise)[0]; if (m) throw new Refus(MANQUES[m] ?? 'caisse.facture_sans_nom', { bouton: `champ:${m}` }); };

// Au nom de qui. `fiche` : ce qui s'écrit sur la fiche du client, s'il y a lieu ; `entreprise` : la facture peut partir à El Fatoora.
async function resoudreLeClient(tx: Transaction, ent: string, d: Demande, k: Ticket): Promise<{ client: Json; clientId: string; fiche: Changement | null; entreprise: boolean; passage: Json | null }> {
  // Un ticket sur le compte d'un client : c'est lui qui le doit, sa facture est à son nom.
  const surLeCompte = (await tx.query('select sur_compte > 0 c from caisse.ticket where piece = $1', [k.id])).rows[0]?.c === true ? texte(k.ligne.contenu.clientId) : '';
  if (surLeCompte && d.client !== surLeCompte) throw new Refus('caisse.facture_autre_nom', { valeurs: { client: texte((await ficheDuClient(tx, ent, surLeCompte))?.contenu.name) } });
  if (d.passage) {
    const client: Json = { name: d.passage.nom, address: d.passage.adresse, matricule: d.passage.cin ?? '' };
    if (d.passage.cin && !/^\d{8,9}$/.test(d.passage.cin.replace(/\s/g, ''))) throw new Refus('caisse.facture_cin', { bouton: 'champ:cin' });
    refuserSiManque(client, false);
    return { client, clientId: '', fiche: null, entreprise: false, passage: { nom: d.passage.nom, matricule: d.passage.cin ?? '' } };
  }
  if (d.nouveau) {
    const neuf: Json = { name: d.nouveau.nom, address: d.nouveau.adresse, matricule: d.nouveau.matricule };
    refuserSiManque(neuf, true);
    if (!matriculeLisible(d.nouveau.matricule)) throw new Refus('caisse.facture_matricule', { valeurs: { matricule: d.nouveau.matricule }, bouton: 'champ:matricule' });
    const deja = await ficheDuMatricule(tx, ent, d.nouveau.matricule);
    // Une facture ne change plus : sous un autre nom que sa fiche, on s'arrête avant le numéro.
    if (deja) throw new Refus('caisse.facture_matricule_connu', { valeurs: { client: texte(deja.contenu.name), matricule: d.nouveau.matricule }, bouton: `client:${deja.cle}` });
    const cle = randomUUID();
    const rang = Number((await tx.query(`select coalesce(max(rang), -1) + 1 n from socle.dossier_v10 where entreprise = $1 and collection = 'clients'`, [ent])).rows[0].n);
    const client: Json = { id: cle, name: d.nouveau.nom, phone: '', address: d.nouveau.adresse, email: '', matricule: d.nouveau.matricule, notes: '' };
    return { client, clientId: cle, fiche: { collection: 'clients', cle, rang, revision: null, contenu: client }, entreprise: true, passage: null };
  }
  const f = d.client ? await ficheDuClient(tx, ent, d.client) : undefined;
  if (!f) throw new Refus(d.client ? 'caisse.facture_client_inconnu' : 'caisse.facture_sans_nom', { bouton: 'champ:client' });
  const client: Json = { ...f.contenu };
  const matricule = texte(d.complement?.matricule), adresse = texte(d.complement?.adresse);
  // Un champ vide de la fiche se complète ; ce qui y est écrit ne change pas d'ici.
  const entreprise = !(estPersonne(client) || (d.particulier === true && !texte(client.matricule)));
  if (matricule && !texte(client.matricule)) {
    if (entreprise && !matriculeLisible(matricule)) throw new Refus('caisse.facture_matricule', { valeurs: { matricule }, bouton: 'champ:matricule' });
    client.matricule = matricule;
  }
  if (adresse && !adresseImprimee(client)) client.address = adresse;
  refuserSiManque(client, entreprise);
  const change = client.matricule !== f.contenu.matricule || client.address !== f.contenu.address;
  return { client, clientId: f.cle, fiche: change ? { collection: 'clients', cle: f.cle, rang: f.rang, revision: Number(f.revision), contenu: client } : null, entreprise, passage: null };
}

// ── Le timbre ───────────────────────────────────────────────────────────────────────────────────
// Dû : au tarif du jour, en plus de celui du ticket. Rien à encaisser : un client exonéré (sa fiche seule le dit), ou un ticket d'avant
// `timbre.ticket`, qui portait déjà ce tarif-là.
type Raison = 'du' | 'exonere' | 'sur_le_ticket';
async function timbreDe(tx: Transaction, ent: string, k: Ticket, client: Json | null): Promise<{ raison: Raison; montant: bigint }> {
  if (client?.stampExempt === true) return { raison: 'exonere', montant: 0n };
  const repris = await timbreDeFactureSurLeTicket(tx, ent, k.id);
  const r = repris ?? await regle(tx, ent, 'timbre.facture', aujourdhuiATunis());
  if (!r) throw new Refus('ventes.timbre_manquant', { valeurs: { date: enClair(aujourdhuiATunis()) } });
  return { raison: repris ? 'sur_le_ticket' : 'du', montant: BigInt(r.valeur as string | number) };
}

// Qui la fait : le propriétaire, un administrateur, un commercial. Un caissier la fait à sa caisse ouverte ; pour le ticket d'un autre
// jour, avec le code d'un responsable présent (un ticket ramassé par terre ferait une vraie facture).
async function surveiller(tx: Transaction, ent: string, qui: Qui, k: Ticket, sessionOuverte: SessionOuverte) {
  const roles = await mesRoles(tx, ent);
  const caissier = !roles.some((r) => ['proprietaire', 'administrateur', 'commercial'].includes(r));
  const s = await sessionOuverte(tx, ent, qui.appareil);
  const ici = s && s.appareil === qui.appareil ? s : undefined;
  const caisse = ici || !caissier ? null : s ? { cle: 'caisse.facture_ailleurs', valeurs: { appareil: s.appareil_nom, qui: s.qui } } : { cle: 'caisse.facture_fermee', bouton: 'caisse.session.ouvrir' };
  return { ici, caisse, code: caissier && k.date !== aujourdhuiATunis() };
}
const refusDuTicket = (k: Ticket) => (k.toutRendu ? { cle: 'caisse.facture_tout_rendu', valeurs: { avoir: k.avoirs.at(-1)?.numero ?? '' } } : null);

export function routesFacturer(sessionOuverte: SessionOuverte): Route<never>[] {
  // Ce que la fenêtre dit avant qu'on tape : le ticket, sa facture s'il l'a, ce qui l'empêche, le client et ce qui lui manque, le timbre.
  const preparer: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/dossier-v10/facturer', geste: 'caisse.ticket.facturer',
    traiter: async ({ params, query, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const k = await lireTicket(tx, ent, String(query.ticket ?? ''), false);
      const m = (n: bigint) => versTexte(n, k.decimales);
      const deja = await factureDuTicket(tx, ent, k.ligne.cle);
      const ticket = { cle: k.ligne.cle, numero: k.numero, date: k.date, net: m(k.net), horsTimbre: m(k.horsTimbre), timbre: m(k.timbre) };
      if (deja) return { corps: { ticket, facture: { cle: deja.cle, rang: deja.rang, revision: Number(deja.revision), contenu: deja.contenu } } };
      const garde = await surveiller(tx, ent, qui, k, sessionOuverte);
      const refus = refusDuTicket(k) ?? garde.caisse;
      if (refus) return { corps: { ticket, refus: { cle: refus.cle, motif: motif(refus.cle, 'valeurs' in refus ? refus.valeurs : {}), bouton: 'bouton' in refus ? refus.bouton : null } } };
      // Le client demandé, celui du matricule tapé, sinon celui du ticket.
      const surLeCompte = (await tx.query('select sur_compte > 0 c from caisse.ticket where piece = $1', [k.id])).rows[0]?.c === true;
      const duTicket = texte(k.ligne.contenu.clientId);
      const f = query.matricule ? await ficheDuMatricule(tx, ent, query.matricule) : (surLeCompte ? duTicket : texte(query.client) || duTicket) ? await ficheDuClient(tx, ent, surLeCompte ? duTicket : texte(query.client) || duTicket) : undefined;
      // (1.390.397) `sansFiche` : ce que ça fait au nom de quelqu'un qui n'a pas de fiche. La fenêtre passe d'un client exonéré à un autre nom
      // sans redemander, et sans garder l'exonération du premier.
      const somme = async (client: Json | null) => {
        const timbre = await timbreDe(tx, ent, k, client), montant = depuisMillimes(timbre.montant, k.decimales);
        return { timbre: { montant: m(montant), raison: timbre.raison }, total: m(k.horsTimbre + montant), aEncaisser: m(timbre.raison === 'du' ? montant : 0n) };
      };
      const personne = f ? estPersonne(f.contenu) : false;
      return { corps: { ticket, code: garde.code, caisseIci: Boolean(garde.ici), surLeCompte,
        client: f ? { cle: f.cle, nom: texte(f.contenu.name), matricule: texte(f.contenu.matricule), adresse: adresseImprimee(f.contenu), personne, manque: manqueAuClient(f.contenu, !personne) } : null,
        ...(await somme(f?.contenu ?? null)), sansFiche: await somme(null) } };
    },
  };

  const facturer: Route<Demande> = {
    methode: 'POST', chemin: '/entreprises/:entreprise/dossier-v10/facturer-ticket', geste: 'caisse.ticket.facturer', corps: corpsFacturer,
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      // Le ticket d'abord, verrouillé : une seconde demande, ou un retour, attend la fin de celle-ci.
      const k = await lireTicket(tx, ent, corps.ticket, true);
      const deja = await factureDuTicket(tx, ent, k.ligne.cle);
      if (deja) return { corps: { dejaFaite: true, facture: { cle: deja.cle, rang: deja.rang, revision: Number(deja.revision), contenu: deja.contenu } } };
      const garde = await surveiller(tx, ent, qui, k, sessionOuverte);
      const refus = refusDuTicket(k) ?? garde.caisse;
      if (refus) throw new Refus(refus.cle, { ...('valeurs' in refus ? { valeurs: refus.valeurs } : {}), ...('bouton' in refus && refus.bouton ? { bouton: refus.bouton } : {}) });
      let approuvePar = '';
      if (garde.code) {
        const v = await codeDuResponsable(tx, ent, corps.responsable, qui.appareil, { sans: 'caisse.facture_sans_responsable', inconnu: 'caisse.facture_responsable_inconnu', faux: 'caisse.facture_code_faux', valeurs: { jour: enClair(k.date) } });
        if ('reponse' in v) return v.reponse;
        approuvePar = v.approuvePar.nom;
      }
      const c = await resoudreLeClient(tx, ent, corps, k);
      const timbre = await timbreDe(tx, ent, k, c.client);
      const aEncaisser = timbre.raison === 'du' ? depuisMillimes(timbre.montant, k.decimales) : 0n;

      // Où va l'argent du timbre : en espèces, le tiroir de la caisse ouverte ici, quoi que l'écran envoie ; sinon le compte choisi.
      let compte: string | undefined;
      if (aEncaisser > 0n) {
        if (!corps.mode) throw new Refus('caisse.facture_mode');
        compte = corps.mode === 'especes' ? await compteDuTiroir(tx, ent, garde.ici ? garde.ici.compte : corps.compte ?? null)
          : (await tx.query(`select cle from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and coalesce(contenu->>'kind', 'banque') <> 'caisse' and coalesce(contenu->>'archived', '') <> 'true'
              order by (cle = $2) desc, (contenu->>'isDefault' = 'true') desc nulls last, rang, cle limit 1`, [ent, corps.compte ?? ''])).rows[0]?.cle as string | undefined;
        if (!compte) throw new Refus(corps.mode === 'especes' ? 'caisse.facture_sans_tiroir' : 'caisse.facture_sans_banque');
      }

      const societe = await societeDuDossier(tx, ent);
      const tk = k.ligne.contenu, jour = aujourdhuiATunis();
      const copieClient = clientDeLaCaisse(c.client);
      const contenu: Json = { id: corps.id, type: 'facture', number: '', date: jour, dueDate: '', clientId: c.clientId, ...(c.passage ? { passage: c.passage } : {}), client: copieClient,
        duTicket: await redire(tx, ent, k, timbre.raison === 'sur_le_ticket'), subject: '', reference: '', lines: tk.lines, discountRate: tk.discountRate ?? 0, ...(tk.prixTtc === true ? { prixTtc: true } : {}), ...(tk.calcul === 2 ? { calcul: 2 } : {}),
        regimeTva: tk.regimeTva, currency: tk.currency, exchangeRate: tk.exchangeRate ?? '', lang: 'fr', notes: '', withholdingRate: 0, applyStamp: timbre.raison !== 'exonere', stampFee: 0, payments: [], status: 'envoyée' };
      // El Fatoora : seule une facture d'entreprise y va. Soumise, ce qui manque au fichier se dit avant le numéro.
      if (societe.efacture === true && c.entreprise) {
        const manques = manquesAvantNumero(commeLaV10(contenu) as Json, copieClient, societe);
        if (manques.length) throw new Refus('efacture.manques', { valeurs: { manques: manques.map((x) => x.message).join(' ') } });
      }

      // La fiche du client d'abord (son code auxiliaire sert à l'écriture), puis le brouillon refait des lignes scellées du ticket.
      const [ficheEcrite] = c.fiche ? await appliquer(tx, ent, qui.utilisateur, [c.fiche], { serveur: true }) : [];
      const tiers = await tiersDuDossier(tx, ent, c.passage ? auComptoir() : { ...c.client, id: c.clientId });
      const lignes = await requetes(tx).selectFrom('ventes.ligne').selectAll().where('piece', '=', k.id).orderBy('rang').execute();
      const piece = await creerBrouillon(tx, qui.utilisateur, ent, {
        type: 'facture_ticket', tiers, reprend: k.id, datePiece: jour, devise: k.piece.devise, ...(k.piece.cours === null ? {} : { cours: versTexte(k.piece.cours, DECIMALES.cours) }),
        tauxRemise: versTexte(k.piece.taux_remise, DECIMALES.taux), appliquerTimbre: timbre.raison !== 'exonere', prixTtc: k.piece.prix_ttc, calcul: k.piece.calcul === 2 ? 2 : 1,
        lignes: lignes.map((l) => ({ designation: l.designation, description: l.description ?? undefined, quantite: versTexte(l.quantite, DECIMALES.quantite), prixUnitaire: versTexte(l.prix_unitaire, DECIMALES.prix),
          tauxTva: versTexte(l.taux_tva, DECIMALES.taux), sansRemise: l.sans_remise, ...(l.taux_remise ? { tauxRemise: versTexte(l.taux_remise, DECIMALES.taux) } : {}), fodec: l.fodec,
          ...(l.nature === 'marchandises' || l.nature === 'produits' ? { nature: l.nature } : {}) })) });
      await requetes(tx).updateTable('ventes.piece').set({ ref_v10: corps.id }).where('id', '=', piece).execute();
      const serie = String((await tx.query('select caisse.serie_facture($1) id', [ent])).rows[0].id);
      await reprendreAvantEmission(tx, ent, serie, 'facture', jour);
      const r = await emettre(tx, qui.utilisateur, ent, piece, serie, { copie: { ticket: { id: k.id, numero: k.numero, date: k.date } },
        ...(c.passage ? { client: { raisonSociale: texte(copieClient.name), identifiant: texte(copieClient.matricule) || null, typeIdentifiant: copieClient.matricule ? 'cin' : null, adresse: texte(copieClient.address), pays: 'TN' } } : {}) });
      // Deux contrôles, après le calcul : la vente est celle du ticket, et le total est celui que l'écran a montré. Sinon tout s'annule.
      const total = versTexte(r.totaux.totalTTC, k.decimales);
      if (r.totaux.totalTTC - r.totaux.timbre !== k.horsTimbre) throw new Refus('v10.ecart_montant', { valeurs: { ecran: versTexte(k.horsTimbre, k.decimales).replace('.', ','), serveur: versTexte(r.totaux.totalTTC - r.totaux.timbre, k.decimales).replace('.', ',') } });
      if (total !== corps.total) throw new Refus('v10.ecart_montant', { valeurs: { ecran: corps.total.replace('.', ','), serveur: total.replace('.', ',') } });

      // (1.390.396) Elle garde l'identité du jour, comme toute pièce émise (docs/facture-details.md) : le client retenu ici, passage
      // compris, et l'entreprise telle que ses réglages la disent. Changer la fiche ou le téléphone ne réécrit pas le papier parti.
      const emise: Json = { ...contenu, number: r.numero, stampFee: enNombreV10(versTexte(r.totaux.timbreBase, 3)), issuedTs: Date.now(), identite: identiteALEmission(copieClient, societe),
        payments: aEncaisser > 0n ? [{ id: `timbre-${corps.id}`, date: jour, amount: enNombreV10(versTexte(aEncaisser, k.decimales)), method: corps.mode, accountId: compte, reference: '', note: rendre(t('caisse.facture_note'), 'fr') }] : [] };
      if (c.entreprise) await garderLeTeif(tx, ent, qui.utilisateur, piece, { contenu: emise, client: copieClient, societe, origine: null, emise: r });
      // Le Z nomme le timbre, et qui l'a encaissé ; l'argent, `suivreLeTiroir` le note quand le dossier s'écrit.
      if (garde.ici && aEncaisser > 0n) {
        await tx.query(`insert into caisse.tiroir (id, entreprise, session, nature, montant, motif, mode, fait_par) values ($1, $2, $3, 'timbre', $4, $5, $6, socle.moi())`,
          [randomUUID(), ent, garde.ici.id, aEncaisser.toString(), r.numero, corps.mode]);
      }
      const rang = Number((await tx.query(`select coalesce(max(rang), -1) + 1 n from socle.dossier_v10 where entreprise = $1 and collection = $2`, [ent, FACTURES_DE_TICKETS])).rows[0].n);
      const [ecrite] = await appliquer(tx, ent, qui.utilisateur, [{ collection: FACTURES_DE_TICKETS, cle: corps.id, rang, revision: null, contenu: emise }], { serveur: true });
      await tracer(tx, ent, 'caisse.ticket.facturer', { type: 'piece_vente', id: piece }, null, { ticket: k.numero, facture: r.numero, client: copieClient.name, timbre: versTexte(aEncaisser, k.decimales), ...(approuvePar ? { approuvePar } : {}) });
      return { statut: 201, corps: { facture: { cle: corps.id, rang, revision: ecrite?.revision ?? 1, contenu: emise },
        // La fiche créée ou complétée ne va qu'à qui lit les fiches (un caissier ne les lit pas).
        ...(c.fiche ? { clients: filtrer(await mesRoles(tx, ent), [{ ...c.fiche, revision: ficheEcrite?.revision ?? 1 }]).objets } : {}) } };
    },
  };
  return [preparer as unknown as Route<never>, facturer as unknown as Route<never>];
}

// Une règle de timbre est en millimes ; la caisse compte dans la devise de l'entreprise, avec ses décimales.
function depuisMillimes(n: bigint, decimales: number): bigint { return decimales === 3 ? n : n * 10n ** BigInt(decimales) / 1000n; }
