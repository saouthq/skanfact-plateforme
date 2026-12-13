// La messagerie entre l'entreprise et son cabinet (lot messagerie ; serveur/messagerie, 0078 ; docs/messagerie.md), par
// l'API. Ce que le serveur garantit :
//   - un fil par entreprise et par cabinet, qui appartient à l'entreprise : ses responsables (propriétaire,
//     administrateur, comptabilité interne) et les membres du cabinet qui voient le dossier s'écrivent ; personne
//     d'autre ne lit, ni la voisine, ni un autre rôle, ni une clé de l'API ;
//   - « lu » se dit à l'autre côté ; ce qui attend chaque côté se compte avec UNE fonction ;
//   - une pièce demandée par le cabinet se reçoit quand le client l'envoie ; une photo ou un PDF se reconnaît à ses
//     octets, pèse 10 Mo au plus, se joint à un seul message, et se range dans un achat ;
//   - la boîte du cabinet dit pour chaque client « À traiter », « Attend le client » ou « Rien à faire », et ses
//     compteurs sortent des mêmes lignes ;
//   - un mandat arrêté ferme le fil au cabinet ; l'entreprise le relit ; un nouveau cabinet ne le lit pas ;
//   - l'alerte par e-mail ne porte rien du message, part une fois cinq minutes après, à une adresse vérifiée, et se
//     décoche.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { routesCompta } from '../../serveur/compta/routes.ts';
import { habiller, type Courriel } from '../../serveur/courriel.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { declarerGestesMessagerie } from '../../serveur/messagerie/gestes.ts';
import { prevenirParCourriel, relancerLesDemandes } from '../../serveur/messagerie/postier.ts';
import { routesMessagerie } from '../../serveur/messagerie/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const envoyes: Courriel[] = [];
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
// Le postier a son relais d'e-mails (qui garde ce qu'il reçoit) ; l'application des tests n'en a pas (l'inscription
// demanderait alors un code par e-mail).
const ctxPostier: Contexte = { ...ctx, courriel: { envoi: { envoyer: async (c) => { envoyes.push(c); } }, adresse: () => 'https://app.exemple.tn' } };
let app: FastifyInstance;

// Ce que les réponses portent (ce que ces tests en lisent) : une forme pour toutes, chacune n'en a qu'une partie.
type Message = {
  id: string; texte: string; auteur: string; moi: boolean; cote: string; lu: boolean; piece: unknown; repondA: string | null;
  demande: { texte: string; recueLe: string | null; pour?: string | null; enRetard?: boolean; relances?: number; relanceLe?: string | null } | null; fichier: unknown; achat: unknown;
};
type Dossier = { nom: string; etat: string; nonLus: number; attentes: number; retards?: number; dernier: unknown };
type Corps = {
  id: string; ids?: string[]; champ?: string; motif: string; jeton: string; code: string; mandat: string; contenu: string; envoyees: number;
  messages: Message[]; questions: { piece: string; montant: string; statut: string; poseePar: string | null; repondueePar: string | null }[]; suite: string | null; anciens: unknown[];
  attente: { nonLus: number; questions: number; demandes: number; enRetard?: number; aLire: boolean }; fil: { actif: boolean; alerte: boolean };
  dossiers: Dossier[]; compteurs: Record<'aTraiter' | 'attendClient' | 'tout', number>;
  modeles: { id: string; titre: string; texte: string }[]; trouves: unknown[];
};
type Reponse = { statut: number; corps: Corps };
async function appeler(methode: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function personne(prefixe: string, verifiee = false, nom = prefixe) {
  const email = `${prefixe}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  const utilisateur = String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id);
  if (verifiee) await admin.query('update socle.utilisateur set adresse_verifiee_le = now() where id = $1', [utilisateur]);
  return { email, jeton, utilisateur };
}
type Personne = Awaited<ReturnType<typeof personne>>;

// Un cabinet (son associé), et un client qui lui confie son entreprise ; `client()` en ajoute d'autres au même cabinet.
async function cabinet(verifiees = false) {
  const associe = await personne('associe', verifiees);
  const c = await appeler('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Ennour' });
  const id = String(c.corps.id);
  const client = async (nom: string) => {
    const p = await personne('client', verifiees, 'Leïla Mansour');
    const ent = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: nom })).corps.id);
    const mandat = String((await appeler('POST', `/entreprises/${ent}/mandat`, p.jeton, { codeCabinet: String(c.corps.code) })).corps.mandat);
    expect((await appeler('POST', `/cabinets/${id}/mandats/${mandat}/accepter`, associe.jeton)).statut).toBe(200);
    return { p, ent, mandat };
  };
  const membre = async (role: string, mandat: string | null) => {
    const p = await personne(role);
    const m = String((await admin.query('insert into socle.membre (utilisateur, organisation, roles) values ($1, $2, $3) returning id', [p.utilisateur, id, [role]])).rows[0].id);
    if (mandat) await appeler('PUT', `/cabinets/${id}/mandats/${mandat}/affectations/${m}`, associe.jeton, { role });
    return p;
  };
  return { associe, id, client, membre };
}
const fil = (ent: string, p: Personne, cote: 'entreprise' | 'cabinet', q = '') => appeler('GET', `/entreprises/${ent}/messages?cote=${cote}${q}`, p.jeton);
const ecrire = (ent: string, p: Personne, cote: 'entreprise' | 'cabinet', corps: Record<string, unknown>) => appeler('POST', `/entreprises/${ent}/messages`, p.jeton, { cote, ...corps });
// Une vraie photo PNG d'un pixel : le serveur la reconnaît à ses premiers octets.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

beforeAll(async () => {
  await admin.connect();
  declarerGestesCompta(); declarerGestesMessagerie();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCompta(ctx), ...routesCabinet(ctx), ...routesMessagerie(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('le fil entre l\'entreprise et son cabinet', () => {
  it('ils s\'écrivent ; chacun voit ce qui l\'attend, « lu » se dit à l\'autre ; ni la voisine, ni un autre rôle, ni un collaborateur sans le dossier', async () => {
    const cab = await cabinet();
    const { p: client, ent, mandat } = await cab.client('Menuiserie Ben Salah');
    const collaborateur = await cab.membre('revision', mandat);
    const horsDossier = await cab.membre('revision', null);

    const m1 = await ecrire(ent, client, 'entreprise', { texte: '  Bonjour, voici ma question.  ' });
    expect(m1.statut, JSON.stringify(m1.corps)).toBe(201);
    // Le cabinet lit : le message du client, non lu de son côté ; le texte sans ses blancs, l'auteur tel qu'il a écrit.
    const vu = await fil(ent, cab.associe, 'cabinet');
    expect(vu.statut, JSON.stringify(vu.corps)).toBe(200);
    expect(vu.corps.messages.map((m) => [m.texte, m.auteur, m.moi, m.cote])).toEqual([['Bonjour, voici ma question.', 'Leïla Mansour', false, 'entreprise']]);
    expect(vu.corps.attente).toEqual({ nonLus: 1, questions: 0, demandes: 0, enRetard: 0, pourLe: null, aLire: true });
    // Écrire, c'est avoir lu ce qui précède : le client a lu le fil jusqu'à son message.
    expect(vu.corps.fil).toMatchObject({ cabinet: cab.id, cabinetNom: 'Cabinet Ennour', actif: true, luParLautre: expect.any(String), alerte: true });
    // Pas encore lu par le cabinet : le client ne voit pas « Lue ».
    expect((await fil(ent, client, 'entreprise')).corps.messages[0]?.lu).toBe(false);
    expect((await appeler('POST', `/entreprises/${ent}/messages/lu`, cab.associe.jeton, { cote: 'cabinet' })).statut).toBe(200);
    expect((await fil(ent, cab.associe, 'cabinet')).corps.attente).toMatchObject({ nonLus: 0, aLire: false });
    expect((await fil(ent, client, 'entreprise')).corps.messages[0]?.lu).toBe(true);
    // Le collaborateur à qui le dossier est confié répond ; le client a un message non lu. L'associé le voit de son côté
    // du fil, signé de son collègue (« Toi » n'est que pour ce qu'il a écrit lui-même).
    expect((await ecrire(ent, collaborateur, 'cabinet', { texte: 'Je regarde.' })).statut).toBe(201);
    expect((await fil(ent, cab.associe, 'cabinet')).corps.messages.map((m) => [m.texte, m.cote, m.moi, m.auteur])).toEqual([
      ['Je regarde.', 'cabinet', false, 'revision'], ['Bonjour, voici ma question.', 'entreprise', false, 'Leïla Mansour'],
    ]);
    expect((await fil(ent, collaborateur, 'cabinet')).corps.messages[0]?.moi).toBe(true);
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toEqual({ cabinet: cab.id, nonLus: 1, questions: 0, demandes: 0, enRetard: 0, pourLe: null, aLire: true, anciens: 0, achatsConfies: true, declarationsConfiees: true, paieConfiee: false, comptaConfiee: true });
    // (1.126.0) Le mandat ne confie plus la saisie des achats : l'attente le dit (la page Achats ne propose plus la photo).
    expect((await appeler('PUT', `/entreprises/${ent}/mandat/perimetre`, client.jeton, { perimetre: ['comptabilite', 'declarations'] })).statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ achatsConfies: false, declarationsConfiees: true });
    // (1.301.0) Les déclarations reprises par le client : la Comptabilité ne lit plus celles du cabinet.
    expect((await appeler('PUT', `/entreprises/${ent}/mandat/perimetre`, client.jeton, { perimetre: ['comptabilite', 'saisie_achats'] })).statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ achatsConfies: true, declarationsConfiees: false });
    // (1.355.6) La paie confiée : l'attente le dit, et l'entreprise sans choix écrit suit sa mission.
    expect((await appeler('PUT', `/entreprises/${ent}/mandat/perimetre`, client.jeton, { perimetre: ['comptabilite', 'paie'] })).statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ achatsConfies: false, declarationsConfiees: false, paieConfiee: true });
    // (1.390.244) La paie seule : la comptabilité reste à l'entreprise, elle saisit ses opérations diverses.
    expect((await appeler('PUT', `/entreprises/${ent}/mandat/perimetre`, client.jeton, { perimetre: ['paie'] })).statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ comptaConfiee: false, paieConfiee: true });
    expect((await appeler('PUT', `/entreprises/${ent}/mandat/perimetre`, client.jeton, { perimetre: ['comptabilite', 'declarations', 'saisie_achats'] })).statut).toBe(200);

    // Personne d'autre : un membre du cabinet sans ce dossier (la porte ne le lui connaît pas), la voisine, un commercial
    // de l'entreprise.
    expect((await fil(ent, horsDossier, 'cabinet')).statut).toBe(404);
    expect((await ecrire(ent, horsDossier, 'cabinet', { texte: 'Intrus' })).statut).toBe(404);
    const voisine = await personne('voisine');
    await appeler('POST', '/entreprises', voisine.jeton, { raisonSociale: 'Voisine SARL' });
    expect((await fil(ent, voisine, 'entreprise')).statut).toBe(404);
    expect((await fil(ent, voisine, 'cabinet')).statut).toBe(404);
    const commercial = await personne('commercial');
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, client.jeton, { email: commercial.email, roles: ['commercial'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', commercial.jeton, { jeton: inv })).statut).toBe(200);
    const refus = await fil(ent, commercial, 'entreprise');
    expect(refus.statut).toBe(403);
    // Et dans la base : la voisine et le commercial ne lisent aucune ligne, même directement.
    for (const qui of [voisine, commercial, horsDossier]) {
      const n = await enTantQue(pool, qui.utilisateur, async (tx) => (await tx.query('select count(*)::int n from messagerie.message where entreprise = $1', [ent])).rows[0].n);
      expect(n).toBe(0);
    }
    await expect(enTantQue(pool, commercial.utilisateur, (tx) => tx.query('select messagerie.ecrire($1, $2, $3::jsonb)', [ent, 'entreprise', '{"texte":"x"}'])))
      .rejects.toThrow('seuls le propriétaire, un administrateur et la comptabilité interne écrivent au cabinet');
    // Un message vide, trop long, une pièce qui ne se reconnaît pas : refusés en le disant.
    expect((await ecrire(ent, client, 'entreprise', { texte: '   ' })).corps.motif).toBe('Un message vide n\'apprend rien : écris quelque chose, ou joins une photo ou un PDF.');
    expect((await ecrire(ent, client, 'entreprise', { texte: 'x'.repeat(4001) })).statut).toBe(400);
    expect((await ecrire(ent, client, 'entreprise', { texte: 'Celle-ci', piece: { genre: 'facture', id: 'd1', libelle: 'FAC-2026-014 · Société Atlas' } })).statut).toBe(201);
    expect((await fil(ent, cab.associe, 'cabinet')).corps.messages[0]?.piece).toEqual({ genre: 'facture', id: 'd1', libelle: 'FAC-2026-014 · Société Atlas' });
  });

  it('une pièce demandée : le cabinet la demande, le client l\'envoie en photo et elle est reçue ; rangée dans un achat, le message le dit', async () => {
    const cab = await cabinet();
    const { p: client, ent } = await cab.client('Boulangerie Ennour');
    const d = await ecrire(ent, cab.associe, 'cabinet', { texte: 'Il me manque une pièce.', demande: 'La facture STEG d\'août' });
    expect(d.statut, JSON.stringify(d.corps)).toBe(201);
    // La pièce demandée se compte une fois : dans `demandes`, pas aussi comme message non lu (la pastille disait 2).
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ nonLus: 0, demandes: 1, aLire: true });
    // Le client ne demande pas de pièce ; il ne répond à une demande qu'en envoyant la pièce.
    expect((await ecrire(ent, client, 'entreprise', { demande: 'Ton RIB' })).corps.motif).toBe('Seul le cabinet demande une pièce.');
    const REFUS_REPONSE = 'On répond à une pièce demandée en l\'envoyant : joins la photo ou le PDF, choisis la pièce de ton dossier, ou choisis « Je l\'écris » et écris ce qu\'elle demande.';
    expect((await ecrire(ent, client, 'entreprise', { texte: 'La voilà', repondA: d.corps.id })).corps.motif).toBe(REFUS_REPONSE);
    // Le cabinet ne répond pas à sa propre demande, même avec une pièce.
    expect((await ecrire(ent, cab.associe, 'cabinet', { piece: { genre: 'achat', id: 'a9', libelle: 'STEG' }, repondA: d.corps.id })).corps.motif).toBe(REFUS_REPONSE);
    // (1.344.0, 0208) Ce qui s'écrit (un n° CNSS) se répond PAR ÉCRIT, choisi exprès (`ecrite`) : vide, refusé ; « La voilà »
    // sans ce choix reste refusé au-dessus (la demande se fermerait sur rien). La réponse se lit au cabinet, sur la demande.
    const num = await ecrire(ent, cab.associe, 'cabinet', { texte: 'Il me manque le n° CNSS de Hédi.', demande: 'le n° CNSS de Hédi Trabelsi' });
    expect(num.statut, JSON.stringify(num.corps)).toBe(201);
    expect((await ecrire(ent, client, 'entreprise', { texte: '  ', repondA: num.corps.id, ecrite: true })).statut).not.toBe(201);
    expect((await ecrire(ent, cab.associe, 'cabinet', { texte: '12345678-90', repondA: num.corps.id, ecrite: true })).corps.motif).toBe(REFUS_REPONSE);
    const rep = await ecrire(ent, client, 'entreprise', { texte: '12345678-90', repondA: num.corps.id, ecrite: true });
    expect(rep.statut, JSON.stringify(rep.corps)).toBe(201);
    const dems = ((await appeler('GET', `/cabinets/${cab.id}/pieces`, cab.associe.jeton)).corps as unknown as { demandes: { id: string; recueLe: string | null; reponse: string | null }[] }).demandes;
    expect(dems.find((x) => x.id === num.corps.id)).toMatchObject({ reponse: '12345678-90' });
    expect(dems.find((x) => x.id === num.corps.id)?.recueLe).toBeTruthy();
    expect(dems.find((x) => x.id === d.corps.id)?.reponse ?? null).toBeNull();

    // Le fichier : reconnu à ses octets (un texte nommé .png ne passe pas), 10 Mo au plus.
    const faux = await appeler('POST', `/entreprises/${ent}/messages/fichiers`, client.jeton, { cote: 'entreprise', nom: 'facture.png', contenu: Buffer.from('ceci n\'est pas une image').toString('base64') });
    expect(faux.statut).toBe(415);
    expect(faux.corps.motif).toBe('Le fichier « facture.png » n\'est ni une photo (JPEG, PNG, WebP), ni un PDF, ni une facture électronique (XML El Fatoora) : il ne se joint pas.');
    const lourd = await appeler('POST', `/entreprises/${ent}/messages/fichiers`, client.jeton, { cote: 'entreprise', nom: 'scan.pdf', contenu: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(11 * 1_048_576)]).toString('base64') });
    expect(lourd.statut).toBe(413);
    expect(lourd.corps.motif).toBe('Le fichier « scan.pdf » pèse 11,0 Mo : un fichier joint pèse 10 Mo au plus.');
    const depot = await appeler('POST', `/entreprises/${ent}/messages/fichiers`, client.jeton, { cote: 'entreprise', nom: 'facture-steg-aout.png', contenu: PNG });
    expect(depot.statut, JSON.stringify(depot.corps)).toBe(201);
    expect(depot.corps).toMatchObject({ nom: 'facture-steg-aout.png', type: 'image/png', taille: Buffer.from(PNG, 'base64').length });
    // Pas encore joint : seul celui qui l'a déposé le lit.
    expect((await appeler('GET', `/entreprises/${ent}/messages/fichiers/${depot.corps.id}`, cab.associe.jeton)).statut).toBe(404);
    const envoi = await ecrire(ent, client, 'entreprise', { texte: 'La voilà !', fichier: depot.corps.id, repondA: d.corps.id });
    expect(envoi.statut, JSON.stringify(envoi.corps)).toBe(201);
    // Reçue : la demande ne compte plus ; le cabinet lit le fichier tel quel.
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ demandes: 0 });
    const vu = (await fil(ent, cab.associe, 'cabinet')).corps.messages;
    expect(vu.find((m) => m.id === d.corps.id)?.demande?.recueLe).toEqual(expect.any(String));
    expect(vu.find((m) => m.id === envoi.corps.id)).toMatchObject({ repondA: d.corps.id, fichier: { id: depot.corps.id, nom: 'facture-steg-aout.png', type: 'image/png' } });
    expect((await appeler('GET', `/entreprises/${ent}/messages/fichiers/${depot.corps.id}`, cab.associe.jeton)).corps.contenu).toBe(PNG);
    // Un fichier se joint à un seul message ; une demande reçue n'attend plus rien.
    expect((await ecrire(ent, client, 'entreprise', { texte: 'Encore', fichier: depot.corps.id })).corps.motif).toBe('Ce fichier est déjà joint à un message.');
    expect((await appeler('POST', `/entreprises/${ent}/messages/${d.corps.id}/recue`, cab.associe.jeton)).corps.motif).toBe('Cette pièce demandée n\'attend plus rien.');

    // Rangée dans un achat (l'écran l'a enregistré) : le message le dit ; le cabinet ne range pas chez le client.
    expect((await appeler('POST', `/entreprises/${ent}/messages/${envoi.corps.id}/achat`, cab.associe.jeton, { achat: 'a1', libelle: 'STEG, 85,400 DT' })).statut).toBe(403);
    expect((await appeler('POST', `/entreprises/${ent}/messages/${d.corps.id}/achat`, client.jeton, { achat: 'a1', libelle: 'STEG, 85,400 DT' })).corps.motif).toBe('Ce message n\'a pas de fichier à ranger.');
    expect((await appeler('POST', `/entreprises/${ent}/messages/${envoi.corps.id}/achat`, client.jeton, { achat: 'a1', libelle: 'STEG, 85,400 DT' })).statut).toBe(200);
    expect(((await fil(ent, client, 'entreprise')).corps.messages).find((m) => m.id === envoi.corps.id)?.achat).toEqual({ id: 'a1', libelle: 'STEG, 85,400 DT' });

    // Une demande reçue autrement : le cabinet la dit reçue.
    const d2 = await ecrire(ent, cab.associe, 'cabinet', { demande: 'Le contrat de location' });
    expect((await appeler('POST', `/entreprises/${ent}/messages/${d2.corps.id}/recue`, client.jeton)).statut).toBe(403);
    expect((await appeler('POST', `/entreprises/${ent}/messages/${d2.corps.id}/recue`, cab.associe.jeton)).statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ demandes: 0 });

    // (1.115.0) Répondre avec la pièce DÉJÀ dans le dossier (la facture STEG était saisie dans les achats : il fallait
    // renvoyer un fichier), sans un mot : la demande est reçue, le message ne porte que la pièce.
    const d3 = await ecrire(ent, cab.associe, 'cabinet', { demande: 'La facture Ooredoo de septembre' });
    const parPiece = await ecrire(ent, client, 'entreprise', { piece: { genre: 'achat', id: 'a7', libelle: 'F-120 · Ooredoo · 59,000 DT' }, repondA: d3.corps.id });
    expect(parPiece.statut, JSON.stringify(parPiece.corps)).toBe(201);
    const vu3 = (await fil(ent, cab.associe, 'cabinet')).corps.messages;
    expect(vu3.find((m) => m.id === d3.corps.id)?.demande?.recueLe).toEqual(expect.any(String));
    expect(vu3.find((m) => m.id === parPiece.corps.id)).toMatchObject({ texte: '', piece: { genre: 'achat', id: 'a7', libelle: 'F-120 · Ooredoo · 59,000 DT' }, fichier: null, repondA: d3.corps.id });
    // Une pièce seule, hors de toute demande, part aussi (« Parler d'une pièce » sans un mot).
    expect((await ecrire(ent, client, 'entreprise', { piece: { genre: 'facture', id: 'f1', libelle: 'FAC-2026-001' } })).statut).toBe(201);
    expect((await ecrire(ent, client, 'entreprise', {})).corps.motif).toMatch(/^Un message vide n'apprend rien/);
  });

  it('cinquante messages à la fois, du plus récent ; la suite donne les plus anciens, sans en perdre ni en doubler', async () => {
    const cab = await cabinet();
    const { p: client, ent } = await cab.client('Garage Mrad');
    for (let i = 1; i <= 53; i++) expect((await ecrire(ent, i % 2 ? client : cab.associe, i % 2 ? 'entreprise' : 'cabinet', { texte: `Message ${i}` })).statut).toBe(201);
    const p1 = (await fil(ent, client, 'entreprise')).corps;
    expect(p1.messages).toHaveLength(50);
    expect(p1.messages[0]?.texte).toBe('Message 53');
    expect(p1.suite).toEqual(expect.any(String));
    const p2 = (await fil(ent, client, 'entreprise', `&avant=${encodeURIComponent(String(p1.suite))}`)).corps;
    expect(p2.messages.map((m) => m.texte)).toEqual(['Message 3', 'Message 2', 'Message 1']);
    expect(p2.suite).toBeNull();
    expect((await fil(ent, client, 'entreprise', '&avant=nimporte')).statut).toBe(400);
  });
});

describe('la boîte du cabinet', () => {
  it('« À traiter », « Attend le client », « Rien à faire » : chaque client à sa place, et les compteurs sortent des mêmes lignes', async () => {
    const cab = await cabinet();
    const a = await cab.client('Atlas SARL');
    const b = await cab.client('Bakery Lina');
    const c = await cab.client('Clinique Amel');
    const boite = async () => (await appeler('GET', `/cabinets/${cab.id}/messages`, cab.associe.jeton)).corps;
    const etats = async () => Object.fromEntries((await boite()).dossiers.map((d) => [d.nom, d.etat]));
    expect(await etats()).toEqual({ 'Atlas SARL': 'rien', 'Bakery Lina': 'rien', 'Clinique Amel': 'rien' });

    // A écrit : à traiter, avec un message non lu.
    await ecrire(a.ent, a.p, 'entreprise', { texte: 'Une question sur ma TVA' });
    // B : le cabinet lui demande une pièce : il attend le client.
    await ecrire(b.ent, cab.associe, 'cabinet', { demande: 'Les relevés de septembre' });
    // C : une question de la révision envoyée, sans réponse : il attend le client ; répondue, elle est à traiter.
    const q = await appeler('POST', `/entreprises/${c.ent}/compta/questions`, cab.associe.jeton, { garder: true, periode: '2026-03', compte: '471', piece: 'FF-12', montant: '1200.5', objet: 'Justificatif absent', texte: 'Peux-tu m\'envoyer la facture ?', attendu: 'piece' });
    expect(q.statut, JSON.stringify(q.corps)).toBe(201);
    // (1.187.0, 1.388.86) Gardée pour plus tard, elle est « prête » dans la conversation du cabinet (au-dessus du champ), jamais
    // chez le client, et n'attend pas le client.
    const pretes = async (jeton: string, cote: string) => (((await appeler('GET', `/entreprises/${c.ent}/messages?cote=${cote}`, jeton)).corps as { pretes?: unknown[] }).pretes ?? []) as { id: string; montant: string; texte: string }[];
    expect((await pretes(cab.associe.jeton, 'cabinet')).map((x) => [x.id, x.montant, x.texte])).toEqual([[q.corps.id, '1200.500', 'Peux-tu m\'envoyer la facture ?']]);
    expect(await pretes(c.p.jeton, 'entreprise')).toEqual([]);
    expect(Object.fromEntries((await boite()).dossiers.map((d) => [d.nom, d.etat]))['Clinique Amel']).toBe('rien');
    expect((await appeler('POST', `/entreprises/${c.ent}/compta/questions/envoyer`, cab.associe.jeton, { annee: 2026 })).corps.envoyees).toBe(1);
    expect(await pretes(cab.associe.jeton, 'cabinet')).toEqual([]);
    let lu = await boite();
    expect(Object.fromEntries(lu.dossiers.map((d) => [d.nom, [d.etat, d.nonLus, d.attentes]]))).toEqual({
      'Atlas SARL': ['a_traiter', 1, 0], 'Bakery Lina': ['attend_client', 0, 1], 'Clinique Amel': ['attend_client', 0, 1],
    });
    // L'ordre : à traiter d'abord.
    expect(lu.dossiers[0]?.nom).toBe('Atlas SARL');
    expect(lu.compteurs).toEqual({ aTraiter: 1, attendClient: 2, tout: 3 });
    // Le fil de C montre la question, et le client y répond : C passe à traiter.
    const filC = (await fil(c.ent, c.p, 'entreprise')).corps;
    expect(filC.questions.map((x) => [x.piece, x.montant, x.statut])).toEqual([['FF-12', '1200.500', 'envoyee']]);
    expect(filC.attente).toEqual({ nonLus: 0, questions: 1, demandes: 0, enRetard: 0, pourLe: null, aLire: false });
    // Qui l'a posée : l'associé la lit comme la sienne ; (1.115.0) chez le client, son nom, comme sous ses messages (la
    // question se disait posée par « Ton cabinet » à côté d'un message signé de son nom) ; son adresse, jamais.
    expect(filC.questions[0]?.poseePar).toBe('associe');
    expect(JSON.stringify(filC)).not.toContain(cab.associe.email);
    expect((await fil(c.ent, cab.associe, 'cabinet')).corps.questions[0]?.poseePar).toBe('moi');
    expect((await appeler('POST', `/entreprises/${c.ent}/compta/questions/${q.corps.id}/repondre`, c.p.jeton, { texte: 'Elle est jointe à l\'achat FF-12.' })).statut).toBe(200);
    expect((await fil(c.ent, c.p, 'entreprise')).corps.questions[0]?.repondueePar).toBe('moi');
    expect((await fil(c.ent, cab.associe, 'cabinet')).corps.questions[0]?.repondueePar).toBe('Leïla Mansour');
    // Les noms ne se lisent que d'un fil qu'on lit : la cliente d'à côté n'en tire rien, même en appelant la base.
    const voisine = await personne('voisine');
    expect((await enTantQue(pool, voisine.utilisateur, (tx) => tx.query('select * from messagerie.noms_des_questions($1, $2)', [c.ent, cab.id]))).rows).toEqual([]);
    expect((await enTantQue(pool, c.p.utilisateur, (tx) => tx.query('select pose_nom from messagerie.noms_des_questions($1, $2)', [c.ent, cab.id]))).rows).toEqual([{ pose_nom: 'associe' }]);
    // Le cabinet a du neuf à lire : la réponse du client.
    expect((await fil(c.ent, cab.associe, 'cabinet')).corps.attente).toMatchObject({ nonLus: 1, aLire: true });
    // A : le cabinet répond (écrire, c'est avoir lu), rien à faire ; B : le client envoie la pièce, à traiter ; puis le
    // cabinet dit « traité ».
    await ecrire(a.ent, cab.associe, 'cabinet', { texte: 'C\'est noté.' });
    const depot = await appeler('POST', `/entreprises/${b.ent}/messages/fichiers`, b.p.jeton, { cote: 'entreprise', nom: 'releves.png', contenu: PNG });
    const demandeB = ((await fil(b.ent, b.p, 'entreprise')).corps.messages)[0];
    expect((await ecrire(b.ent, b.p, 'entreprise', { fichier: depot.corps.id, repondA: demandeB?.id })).statut).toBe(201);
    lu = await boite();
    expect(Object.fromEntries(lu.dossiers.map((d) => [d.nom, [d.etat, d.nonLus]]))).toEqual({
      'Atlas SARL': ['rien', 0], 'Bakery Lina': ['a_traiter', 1], 'Clinique Amel': ['a_traiter', 1],
    });
    expect(lu.compteurs).toEqual({ aTraiter: 2, attendClient: 0, tout: 3 });
    expect((await appeler('POST', `/entreprises/${b.ent}/messages/traite`, cab.associe.jeton)).statut).toBe(200);
    expect((await appeler('POST', `/entreprises/${b.ent}/messages/traite`, b.p.jeton)).statut).toBe(403);
    lu = await boite();
    expect(lu.compteurs).toEqual({ aTraiter: 1, attendClient: 0, tout: 3 });
    // Les compteurs sont ceux des lignes, filtre par filtre.
    for (const [etat, cle] of [['a_traiter', 'aTraiter'], ['attend_client', 'attendClient']] as const) {
      expect(lu.dossiers.filter((d) => d.etat === etat).length).toBe(lu.compteurs[cle]);
    }
    // Le dernier échange, dit sans contenu de trop : la réponse du client à la question.
    expect(lu.dossiers.find((d) => d.nom === 'Clinique Amel')?.dernier).toMatchObject({ cote: 'entreprise', sorte: 'reponse', extrait: 'Elle est jointe à l\'achat FF-12.' });
    // Un client du cabinet n'y lit aucun dossier (la boîte ne montre que le portefeuille de qui la lit).
    expect((await appeler('GET', `/cabinets/${cab.id}/messages`, a.p.jeton)).corps).toEqual({ dossiers: [], compteurs: { aTraiter: 0, attendClient: 0, tout: 0 } });
  });
});

describe('(1.388.92) une réponse jointe', () => {
  it('avec un fichier ET la pièce qu\'il justifie : le message de la conversation porte les deux, et le texte vide se dit', async () => {
    const cab = await cabinet();
    const c = await cab.client('Clinique Amel');
    const q = await appeler('POST', `/entreprises/${c.ent}/compta/questions`, cab.associe.jeton, { periode: '2026-09', compte: '6061', piece: 'FF-12', montant: '120.000', objet: 'Facture FF-12', texte: 'Pouvez-vous envoyer la facture ?' });
    expect(q.statut, JSON.stringify(q.corps)).toBe(201);
    const depot = await appeler('POST', `/entreprises/${c.ent}/messages/fichiers`, c.p.jeton, { cote: 'entreprise', nom: 'ff-12.png', contenu: PNG });
    expect(depot.statut).toBe(201);
    const r = await appeler('POST', `/entreprises/${c.ent}/compta/questions/${q.corps.id}/repondre`, c.p.jeton,
      { texte: '', fichier: depot.corps.id, piece: { genre: 'achat', id: 'achat-ff-12', libelle: 'FF-12' } });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const m = (await admin.query(`select m.fichier = $2 fichier, m.piece_genre, m.piece_libelle, q.reponse from compta.question q
        join messagerie.message m on m.id = q.reponse_message where q.id = $1`, [q.corps.id, depot.corps.id])).rows[0];
    expect(m).toEqual({ fichier: true, piece_genre: 'achat', piece_libelle: 'FF-12', reponse: 'La réponse est dans le fichier joint.' });
  });
});

describe('un mandat qui s\'arrête', () => {
  it('le cabinet ne lit plus ; l\'entreprise relit l\'ancien fil sans y écrire ; un nouveau cabinet ne le lit pas', async () => {
    const cab = await cabinet();
    const { p: client, ent } = await cab.client('Studio Lina');
    await ecrire(ent, client, 'entreprise', { texte: 'Avant le changement' });
    expect((await appeler('DELETE', `/entreprises/${ent}/mandat`, client.jeton)).statut).toBe(200);
    // Le dossier n'est plus du tout au cabinet : la porte ne le connaît plus.
    expect((await fil(ent, cab.associe, 'cabinet')).statut).toBe(404);
    expect((await ecrire(ent, cab.associe, 'cabinet', { texte: 'Encore là ?' })).statut).toBe(404);
    // Sans cabinet : pas de fil, l'ancien se relit à part.
    const sans = (await fil(ent, client, 'entreprise')).corps;
    expect(sans.fil).toBeNull();
    expect(sans.anciens).toEqual([{ cabinet: cab.id, nom: 'Cabinet Ennour' }]);
    // (1.270.0) L'attente dit que le cabinet est parti : la paie de l'entreprise se fait seule.
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ cabinet: null, cabinetQuitte: true });
    expect((await ecrire(ent, client, 'entreprise', { texte: 'Allô ?' })).corps.motif).toBe('Aucun cabinet ne tient ce dossier : la messagerie s\'ouvre quand tu confies ton dossier à un cabinet.');
    const ancien = (await fil(ent, client, 'entreprise', `&cabinet=${cab.id}`)).corps;
    expect(ancien.fil.actif).toBe(false);
    expect(ancien.messages.map((m) => m.texte)).toEqual(['Avant le changement']);
    // Un nouveau cabinet : son fil est neuf.
    const autre = await personne('autre');
    const c2 = await appeler('POST', '/cabinets', autre.jeton, { nom: 'Cabinet Jaziri' });
    const m2 = String((await appeler('POST', `/entreprises/${ent}/mandat`, client.jeton, { codeCabinet: String(c2.corps.code) })).corps.mandat);
    expect((await appeler('POST', `/cabinets/${c2.corps.id}/mandats/${m2}/accepter`, autre.jeton)).statut).toBe(200);
    const neuf = (await fil(ent, autre, 'cabinet')).corps;
    expect(neuf.messages).toEqual([]);
    const n = await enTantQue(pool, autre.utilisateur, async (tx) => (await tx.query('select count(*)::int n from messagerie.message where entreprise = $1', [ent])).rows[0].n);
    expect(n).toBe(0);
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ cabinet: c2.corps.id, anciens: 1 });
  });
});

describe('l\'alerte par e-mail', () => {
  const pour = (p: Personne) => envoyes.filter((c) => c.a === p.email);
  it('ne porte rien du message ; part une fois, cinq minutes après, à une adresse vérifiée ; se redit après lecture ; se décoche', async () => {
    const cab = await cabinet(true);
    const { p: client, ent, mandat } = await cab.client('Pharmacie El Amel');
    const pasVerifie = await cab.membre('revision', mandat);
    await ecrire(ent, client, 'entreprise', { texte: 'Mon chiffre secret : 4 242 DT' });
    // Avant cinq minutes : rien — ni à l'instant, ni une minute après (une minute franche : à l'instant même, l'horloge de
    // la base et celle du test se départagent à la milliseconde, et la preuve du délai en dépendait).
    await prevenirParCourriel(ctxPostier);
    await prevenirParCourriel(ctxPostier, new Date(Date.now() + 60_000));
    expect(pour(cab.associe)).toEqual([]);
    // Cinq minutes passées : l'associé est prévenu, une fois ; le collaborateur à l'adresse non vérifiée, jamais.
    await admin.query('update messagerie.message set ecrit_le = ecrit_le - interval \'6 minutes\' where entreprise = $1', [ent]);
    await prevenirParCourriel(ctxPostier);
    await prevenirParCourriel(ctxPostier);
    expect(pour(cab.associe)).toHaveLength(1);
    expect(pour(pasVerifie)).toEqual([]);
    const e = pour(cab.associe)[0];
    expect(e?.objet).toBe('Un nouveau message t\'attend dans SkanFact');
    expect(e?.texte).toContain('https://app.exemple.tn/');
    // Rien du message, ni de l'entreprise, ni du cabinet, ni de l'auteur.
    expect(e?.bouton).toBe('Lire le message dans SkanFact');
    // La version habillée non plus (elle ne dit que le texte, la marque et le pied).
    const habille = e ? habiller(e) : '';
    for (const secret of ['4 242', 'chiffre', 'Pharmacie', 'Ennour', 'Leïla', 'Mansour', ent, cab.id]) expect(`${e?.objet}\n${e?.texte}\n${habille}`).not.toContain(secret);
    // Le cabinet a lu, le client réécrit (plus tard) : une nouvelle alerte.
    await appeler('POST', `/entreprises/${ent}/messages/lu`, cab.associe.jeton, { cote: 'cabinet' });
    await ecrire(ent, client, 'entreprise', { texte: 'Et encore une chose' });
    await prevenirParCourriel(ctxPostier, new Date(Date.now() + 6 * 60_000));
    expect(pour(cab.associe)).toHaveLength(2);
    // Le cabinet écrit : le client (vérifié) est prévenu, avec le texte de l'entreprise.
    await ecrire(ent, cab.associe, 'cabinet', { texte: 'Bien reçu' });
    await prevenirParCourriel(ctxPostier, new Date(Date.now() + 6 * 60_000));
    expect(pour(client)).toHaveLength(1);
    expect(pour(client)[0]?.texte).toContain('Ton cabinet comptable t\'a écrit');
    // Décochée : plus rien pour ce fil. (L'alerte d'avant est oubliée, pour que seule la case décide.)
    expect((await appeler('PUT', `/entreprises/${ent}/messages/alerte`, client.jeton, { cote: 'entreprise', active: false })).statut).toBe(200);
    await admin.query('update messagerie.alerte set prevenue_le = null where utilisateur = (select id from socle.utilisateur where email = $1)', [client.email]);
    expect((await fil(ent, client, 'entreprise')).corps.fil.alerte).toBe(false);
    await appeler('POST', `/entreprises/${ent}/messages/lu`, client.jeton, { cote: 'entreprise' });
    await ecrire(ent, cab.associe, 'cabinet', { texte: 'Autre chose' });
    await prevenirParCourriel(ctxPostier, new Date(Date.now() + 6 * 60_000));
    expect(pour(client)).toHaveLength(1);
    // Seul le serveur note une alerte partie.
    await expect(enTantQue(pool, client.utilisateur, (tx) => tx.query('select messagerie.alerte_partie($1, $2, $3, now())', [client.utilisateur, ent, cab.id])))
      .rejects.toThrow('seul le serveur note une alerte partie');
  });
});

describe('(1.116.0) les pièces demandées : une date, des relances, plusieurs à la fois', () => {
  const jour = (decalage: number) => new Date(Date.now() + decalage * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Tunis' });
  it('la date « pour le » : aujourd\'hui ou plus tard, avec une pièce demandée ; passée sans réponse, la demande est en retard des deux côtés et dans la boîte', async () => {
    const cab = await cabinet();
    const { p: client, ent } = await cab.client('Garage Ennasr');
    expect((await ecrire(ent, cab.associe, 'cabinet', { demande: 'Le relevé de septembre', pour: jour(-1) })).corps.motif).toBe('Une pièce se demande pour aujourd\'hui ou plus tard : choisis une autre date.');
    expect((await ecrire(ent, cab.associe, 'cabinet', { texte: 'Bonjour', pour: jour(3) })).corps.motif).toBe('Une date « pour le » va avec une pièce demandée : nomme la pièce, ou retire la date.');
    const mauvaise = await ecrire(ent, cab.associe, 'cabinet', { demande: 'Le relevé de septembre', pour: '2026-02-30' });
    expect([mauvaise.statut, mauvaise.corps.champ]).toEqual([400, 'pour']);
    const d = await ecrire(ent, cab.associe, 'cabinet', { demande: 'Le relevé de septembre', pour: jour(3) });
    expect(d.statut, JSON.stringify(d.corps)).toBe(201);
    let vu = (await fil(ent, client, 'entreprise')).corps.messages.find((m) => m.id === d.corps.id);
    expect(vu?.demande).toMatchObject({ pour: jour(3), enRetard: false, relances: 0, relanceLe: null });
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ demandes: 1, enRetard: 0, pourLe: jour(3) });
    // (1.123.0) `pourLe` : la date la plus proche des pièces encore attendues (l'« À faire » de l'accueil la dit) ; une
    // seconde demande, plus lointaine, ne la déplace pas, et une pièce reçue ne compte plus.
    const d2 = await ecrire(ent, cab.associe, 'cabinet', { demande: 'La facture Ooredoo de septembre', pour: jour(6) });
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ demandes: 2, pourLe: jour(3) });
    expect((await appeler('POST', `/entreprises/${ent}/messages/${d2.corps.id}/recue`, cab.associe.jeton)).statut).toBe(200);
    const retards = async () => (await appeler('GET', `/cabinets/${cab.id}/messages`, cab.associe.jeton)).corps.dossiers.find((x) => x.nom === 'Garage Ennasr')?.retards;
    expect(await retards()).toBe(0);
    // La date passe (la base est ramenée trois jours plus tôt) : en retard, partout, avec le même compte.
    await admin.query('update messagerie.message set demande_pour = $2 where id = $1', [d.corps.id, jour(-2)]);
    vu = (await fil(ent, client, 'entreprise')).corps.messages.find((m) => m.id === d.corps.id);
    expect(vu?.demande?.enRetard).toBe(true);
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ demandes: 1, enRetard: 1, pourLe: jour(-2) });
    expect((await fil(ent, cab.associe, 'cabinet')).corps.attente).toMatchObject({ demandes: 1, enRetard: 1 });
    expect(await retards()).toBe(1);
    // Reçue : plus en retard.
    expect((await appeler('POST', `/entreprises/${ent}/messages/${d.corps.id}/recue`, cab.associe.jeton)).statut).toBe(200);
    vu = (await fil(ent, client, 'entreprise')).corps.messages.find((m) => m.id === d.corps.id);
    expect(vu?.demande?.enRetard).toBe(false);
    expect((await appeler('GET', `/entreprises/${ent}/messages/attente`, client.jeton)).corps).toMatchObject({ demandes: 0, enRetard: 0, pourLe: null });
    expect(await retards()).toBe(0);
  });

  it('plusieurs pièces d\'un coup : un message chacune, le mot sur la première, la même date ; toutes ou aucune', async () => {
    const cab = await cabinet();
    const { p: client, ent } = await cab.client('Clinique du Lac');
    const r = await ecrire(ent, cab.associe, 'cabinet', { texte: 'Pour la TVA de septembre :', demandes: ['Le relevé BIAT', 'La facture STEG', 'La facture Ooredoo'], pour: jour(7) });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    const ids = r.corps.ids ?? [];
    expect(ids).toHaveLength(3);
    const lus = (await fil(ent, client, 'entreprise')).corps.messages.filter((m) => ids.includes(m.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    expect(lus.map((m) => [m.texte, m.demande?.texte, m.demande?.pour])).toEqual([
      ['Pour la TVA de septembre :', 'Le relevé BIAT', jour(7)], ['', 'La facture STEG', jour(7)], ['', 'La facture Ooredoo', jour(7)],
    ]);
    // Une pièce de trop (301 caractères) : aucune ne part.
    const avant = (await fil(ent, client, 'entreprise')).corps.messages.length;
    expect((await ecrire(ent, cab.associe, 'cabinet', { demandes: ['Le relevé BIAT d\'octobre', 'x'.repeat(301)] })).statut).toBe(400);
    expect((await ecrire(ent, cab.associe, 'cabinet', { demande: 'A', demandes: ['B'] })).corps.champ).toBe('demande');
    expect((await ecrire(ent, client, 'entreprise', { demandes: ['Ton RIB', 'Ta carte'] })).corps.motif).toBe('Seul le cabinet demande une pièce.');
    expect((await fil(ent, client, 'entreprise')).corps.messages.length).toBe(avant);
  });

  it('la relance : à sa date si rien n\'est venu, puis chaque semaine, trois au plus ; rien de la demande dans l\'e-mail ; une demande reçue, sans date ou décochée ne se relance pas', async () => {
    const cab = await cabinet(true);
    const { p: client, ent } = await cab.client('Boucherie El Kef');
    const pour = (p: Personne) => envoyes.filter((c) => c.a === p.email && c.objet === 'Ton cabinet attend une réponse dans SkanFact');
    const d = await ecrire(ent, cab.associe, 'cabinet', { demande: 'La facture secrète de la chambre froide', pour: jour(2) });
    const sansDate = await ecrire(ent, cab.associe, 'cabinet', { demande: 'Le contrat de location' });
    expect([d.statut, sansDate.statut]).toEqual([201, 201]);
    // Avant sa date : rien.
    await relancerLesDemandes(ctxPostier);
    expect(pour(client)).toEqual([]);
    // Sa date venue : une relance, une seule même relue deux fois ; notée sur la demande ; la demande sans date, jamais.
    const t0 = new Date(Date.now() + 2 * 86_400_000 + 60_000);
    expect(await relancerLesDemandes(ctxPostier, t0)).toBe(1);
    await relancerLesDemandes(ctxPostier, t0);
    expect(pour(client)).toHaveLength(1);
    const e = pour(client)[0];
    for (const secret of ['chambre froide', 'secrète', 'Boucherie', 'Ennour', ent, cab.id]) expect(`${e?.objet}\n${e?.texte}\n${e ? habiller(e) : ''}`).not.toContain(secret);
    expect(e?.texte).toContain('https://app.exemple.tn/');
    expect(e?.bouton).toBe('Voir la demande dans SkanFact');
    const lu = (await fil(ent, cab.associe, 'cabinet')).corps.messages;
    expect(lu.find((m) => m.id === d.corps.id)?.demande).toMatchObject({ relances: 1, relanceLe: expect.any(String) });
    expect(lu.find((m) => m.id === sansDate.corps.id)?.demande).toMatchObject({ relances: 0 });
    // Six jours après : rien ; sept jours : la deuxième ; puis la troisième, et plus jamais.
    await relancerLesDemandes(ctxPostier, new Date(t0.getTime() + 6 * 86_400_000));
    expect(pour(client)).toHaveLength(1);
    await relancerLesDemandes(ctxPostier, new Date(t0.getTime() + 7 * 86_400_000 + 60_000));
    expect(pour(client)).toHaveLength(2);
    await relancerLesDemandes(ctxPostier, new Date(t0.getTime() + 14 * 86_400_000 + 120_000));
    await relancerLesDemandes(ctxPostier, new Date(t0.getTime() + 21 * 86_400_000 + 180_000));
    await relancerLesDemandes(ctxPostier, new Date(t0.getTime() + 60 * 86_400_000));
    expect(pour(client)).toHaveLength(3);
    // Le cabinet ne note pas une relance lui-même.
    await expect(enTantQue(pool, cab.associe.utilisateur, (tx) => tx.query('select messagerie.relance_partie($1, now())', [d.corps.id]))).rejects.toThrow(/seul le serveur note une relance partie/);
    // Une autre demande : reçue avant sa date, elle ne se relance pas ; décochée (« Me prévenir par e-mail »), non plus.
    const d2 = await ecrire(ent, cab.associe, 'cabinet', { demande: 'Le relevé d\'octobre', pour: jour(1) });
    expect((await appeler('POST', `/entreprises/${ent}/messages/${d2.corps.id}/recue`, cab.associe.jeton)).statut).toBe(200);
    await relancerLesDemandes(ctxPostier, new Date(Date.now() + 2 * 86_400_000));
    expect(pour(client)).toHaveLength(3);
    const d3 = await ecrire(ent, cab.associe, 'cabinet', { demande: 'Le relevé de novembre', pour: jour(1) });
    expect((await appeler('PUT', `/entreprises/${ent}/messages/alerte`, client.jeton, { cote: 'entreprise', active: false })).statut).toBe(200);
    expect(await relancerLesDemandes(ctxPostier, new Date(Date.now() + 2 * 86_400_000))).toBe(0);
    expect(pour(client)).toHaveLength(3);
    expect((await fil(ent, cab.associe, 'cabinet')).corps.messages.find((m) => m.id === d3.corps.id)?.demande).toMatchObject({ relances: 0 });
    // Le dossier repris par son client (le mandat s'arrête) : l'ancien cabinet n'y relance plus rien.
    const { p: parti, ent: e2 } = await cab.client('Garage Sfax');
    expect((await ecrire(e2, cab.associe, 'cabinet', { demande: 'Le relevé de décembre', pour: jour(1) })).statut).toBe(201);
    expect((await appeler('DELETE', `/entreprises/${e2}/mandat`, parti.jeton)).statut).toBe(200);
    await relancerLesDemandes(ctxPostier, new Date(Date.now() + 2 * 86_400_000));
    expect(pour(parti)).toEqual([]);
  });
});

describe('(1.117.0) les modèles de messages et la recherche', () => {
  it('les modèles du cabinet : toute l\'équipe les lit et les pose ; un titre, un texte, pas deux fois le même titre, cinquante au plus ; un autre cabinet n\'y touche pas', async () => {
    const cab = await cabinet();
    const chemin = `/cabinets/${cab.id}/messages/modeles`;
    const collegue = await cab.membre('revision', null);
    const motifDe = async (r: Promise<{ corps: { motif?: string } }>) => (await r).corps.motif;
    expect(await motifDe(appeler('POST', chemin, cab.associe.jeton, { titre: '  ', texte: 'Bonjour' }))).toBe('Un modèle a un titre : par exemple « Pièces du mois ».');
    expect(await motifDe(appeler('POST', chemin, cab.associe.jeton, { titre: 'Pièces du mois', texte: ' ' }))).toBe('Un modèle a un texte : la phrase que tu écris souvent.');
    expect(await motifDe(appeler('POST', chemin, cab.associe.jeton, { titre: 'x'.repeat(81), texte: 'Bonjour' }))).toBe('Le titre d\'un modèle tient en 80 caractères.');
    const a = await appeler('POST', chemin, cab.associe.jeton, { titre: ' Pièces du mois ', texte: 'Bonjour {client}, il me manque les pièces de {mois}.' });
    expect(a.statut, JSON.stringify(a.corps)).toBe(201);
    // Le même titre, en d'autres majuscules : refusé.
    expect(await motifDe(appeler('POST', chemin, collegue.jeton, { titre: 'PIÈCES DU MOIS', texte: 'Autre' }))).toBe('Un modèle de ton cabinet porte déjà ce titre : choisis-en un autre.');
    // Un collègue le lit et le change ; la liste suit l'ordre des titres.
    expect((await appeler('POST', chemin, collegue.jeton, { titre: 'Déclaration déposée', texte: 'Ta déclaration de {mois} est déposée.' })).statut).toBe(201);
    expect((await appeler('PUT', `${chemin}/${String(a.corps.id)}`, collegue.jeton, { titre: 'Pièces du mois', texte: 'Bonjour {client}, il me manque des pièces de {mois}.' })).statut).toBe(200);
    const lus = (await appeler('GET', chemin, cab.associe.jeton)).corps.modeles as { titre: string; texte: string }[];
    expect(lus.map((m) => [m.titre, m.texte])).toEqual([['Déclaration déposée', 'Ta déclaration de {mois} est déposée.'], ['Pièces du mois', 'Bonjour {client}, il me manque des pièces de {mois}.']]);
    // Un autre cabinet ne les lit pas, ne les change pas, ne les retire pas, et n'en pose pas chez lui.
    const autre = await personne('autre-cabinet');
    expect((await appeler('POST', '/cabinets', autre.jeton, { nom: 'Cabinet Jaziri' })).statut).toBe(201);
    expect((await appeler('GET', chemin, autre.jeton)).corps.modeles).toEqual([]);
    expect(await motifDe(appeler('PUT', `${chemin}/${String(a.corps.id)}`, autre.jeton, { titre: 'Volé', texte: 'Volé' }))).toBe('Ce cabinet n\'est pas le tien.');
    expect(await motifDe(appeler('DELETE', `${chemin}/${String(a.corps.id)}`, autre.jeton))).toBe('Ce cabinet n\'est pas le tien.');
    expect(await motifDe(appeler('POST', chemin, autre.jeton, { titre: 'Intrus', texte: 'Intrus' }))).toBe('Ce cabinet n\'est pas le tien.');
    // Son client non plus (une entreprise n'est pas un cabinet).
    const { p: client } = await cab.client('Pharmacie Lac');
    expect(await motifDe(appeler('POST', chemin, client.jeton, { titre: 'Intrus', texte: 'Intrus' }))).toBe('Ce cabinet n\'est pas le tien.');
    // Retiré : il n'est plus là, pour personne.
    expect((await appeler('DELETE', `${chemin}/${String(a.corps.id)}`, cab.associe.jeton)).statut).toBe(200);
    expect(await motifDe(appeler('DELETE', `${chemin}/${String(a.corps.id)}`, cab.associe.jeton))).toBe('Ce modèle n\'est plus là : un collègue l\'a retiré.');
    // Cinquante au plus.
    for (let i = (await appeler('GET', chemin, cab.associe.jeton)).corps.modeles.length; i < 50; i++) {
      expect((await appeler('POST', chemin, cab.associe.jeton, { titre: `Modèle ${i}`, texte: 'Texte' })).statut).toBe(201);
    }
    expect(await motifDe(appeler('POST', chemin, cab.associe.jeton, { titre: 'Le cinquante et unième', texte: 'Texte' }))).toBe('Un cabinet garde cinquante modèles au plus : retire ceux qui ne servent plus.');
  });

  it('chercher dans un fil : les mots, sans majuscules ni accents, dans le texte, la pièce demandée, la pièce citée ou le fichier ; pour qui lit le fil seulement', async () => {
    const cab = await cabinet();
    const { p: client, ent } = await cab.client('Garage Menzah');
    await ecrire(ent, cab.associe, 'cabinet', { demande: 'La facture STEG d\'août' });
    await ecrire(ent, client, 'entreprise', { texte: 'Je l\'ai reçue hier, je l\'envoie.' });
    await ecrire(ent, client, 'entreprise', { texte: 'Voici la facture', piece: { genre: 'achat', id: 'a1', libelle: 'F-8841 · Steg · 101,626 DT' } });
    await ecrire(ent, cab.associe, 'cabinet', { texte: 'Merci, 100 % reçu.' });
    const chercher = async (q: string, qui = client, cote = 'entreprise') =>
      (await appeler('GET', `/entreprises/${ent}/messages/recherche?cote=${cote}&q=${encodeURIComponent(q)}`, qui.jeton));
    const textes = async (q: string, qui = client, cote = 'entreprise') =>
      ((await chercher(q, qui, cote)).corps.trouves as { texte: string; demande: string | null }[]).map((m) => m.demande ?? m.texte);
    expect(await textes('steg')).toEqual(['Voici la facture', 'La facture STEG d\'août']);
    expect(await textes('RECUE')).toEqual(['Je l\'ai reçue hier, je l\'envoie.']);
    expect(await textes('reçu', cab.associe, 'cabinet')).toEqual(['Merci, 100 % reçu.', 'Je l\'ai reçue hier, je l\'envoie.']);
    // « % » se cherche comme un caractère, pas comme « n'importe quoi » (« % reçu » ne trouve pas « l'ai reçue »).
    expect(await textes('% reçu')).toEqual(['Merci, 100 % reçu.']);
    expect(await textes('rien de tel')).toEqual([]);
    expect((await chercher('s')).corps.champ).toBe('q');
    // Une voisine ne cherche rien dans ce fil.
    const voisine = await personne('voisine-recherche');
    expect((await chercher('steg', voisine)).statut).toBe(404);
  });
});

// (1.152.0) « Pièces reçues » du Cabinet (0175) : les fichiers que les clients envoient arrivent dans une seule boîte, tous
// dossiers confondus ; le cabinet les classe, et peut défaire. Un collaborateur ne voit que les dossiers qu'on lui confie.
describe('les pièces reçues du cabinet', () => {
  type Piece = { id: string; entreprise: string; de: string; texte: string; fichier: { nom: string; type: string }; demande: string | null; classeeLe: string | null; classeePar: string | null;
    raison?: string | null; note?: string | null };
  const boite = async (cabId: string, p: Personne, classees = false) => {
    const r = await appeler('GET', `/cabinets/${cabId}/pieces${classees ? '?classees=1' : ''}`, p.jeton);
    return { statut: r.statut, ...(r.corps as unknown as { aClasser: number; plus: boolean; pieces: Piece[]; demandes: { entreprise: string; texte: string; recueLe: string | null; pour: string | null }[] }) };
  };
  const envoyer = async (ent: string, client: Personne, nom: string, corps: Record<string, unknown> = {}) => {
    const depot = await appeler('POST', `/entreprises/${ent}/messages/fichiers`, client.jeton, { cote: 'entreprise', nom, contenu: PNG });
    return ecrire(ent, client, 'entreprise', { texte: '', fichier: depot.corps.id, ...corps });
  };

  it('(1.390.158, PONT-7) la pièce que le client désigne en l\'envoyant arrive avec elle : un achat comme un rangement, une vente à part', async () => {
    const cab = await cabinet();
    const { p: client, ent } = await cab.client('Épicerie Amel');
    expect((await envoyer(ent, client, 'facture-fa-1001.png', { texte: 'Le justificatif de FA-1001.', piece: { genre: 'achat', id: 'p-1001', libelle: 'FA-1001 · Minoterie du Cap Bon · 4,500 DT' } })).statut).toBe(201);
    expect((await envoyer(ent, client, 'cheque.png', { piece: { genre: 'facture', id: 'd-1', libelle: 'FAC-2026-001 · Hôtel Dar El Marsa' } })).statut).toBe(201);
    expect((await envoyer(ent, client, 'sans-lien.png')).statut).toBe(201);
    const l = (await boite(cab.id, cab.associe)).pieces as unknown as { fichier: { nom: string }; achat: string | null; vente: string | null }[];
    const de = (nom: string) => l.find((x) => x.fichier.nom === nom);
    expect(de('facture-fa-1001.png')).toMatchObject({ achat: 'FA-1001 · Minoterie du Cap Bon · 4,500 DT', vente: null });
    expect(de('cheque.png')).toMatchObject({ achat: null, vente: 'FAC-2026-001 · Hôtel Dar El Marsa' });
    expect(de('sans-lien.png')).toMatchObject({ achat: null, vente: null });
  });

  it('le fichier d\'un client arrive à classer, avec la pièce qu\'il répond ; classé, il quitte la boîte, et se déclasse ; personne d\'autre ne le classe', async () => {
    const cab = await cabinet();
    const { p: client, ent, mandat } = await cab.client('Boulangerie El Amal');
    const { p: client2, ent: ent2 } = await cab.client('Café Dar Zitouna');
    const collaborateur = await cab.membre('revision', mandat);
    expect((await boite(cab.id, cab.associe)).pieces).toEqual([]);

    const d = await ecrire(ent, cab.associe, 'cabinet', { texte: 'Il me manque une pièce.', demande: 'La facture STEG d\'octobre' });
    const p1 = await envoyer(ent, client, 'steg-octobre.png', { repondA: d.corps.id });
    expect(p1.statut, JSON.stringify(p1.corps)).toBe(201);
    const p2 = await envoyer(ent2, client2, 'ticket-agil.png', { texte: 'Le carburant de lundi' });
    // Ce que le cabinet écrit lui-même n'est pas une pièce reçue, même avec un fichier.
    const depotCab = await appeler('POST', `/entreprises/${ent}/messages/fichiers`, cab.associe.jeton, { cote: 'cabinet', nom: 'modele.png', contenu: PNG });
    const deCab = await ecrire(ent, cab.associe, 'cabinet', { texte: '', fichier: depotCab.corps.id });
    expect(deCab.statut).toBe(201);

    // L'associé voit les deux, la plus récente d'abord ; la pièce dit ce qu'elle répond, qui l'a envoyée.
    const vu = await boite(cab.id, cab.associe);
    expect(vu.statut).toBe(200);
    expect(vu.aClasser).toBe(2);
    expect(vu.pieces.map((x) => [x.entreprise, x.fichier.nom, x.texte, x.demande, x.de])).toEqual([
      [ent2, 'ticket-agil.png', 'Le carburant de lundi', null, 'Leïla Mansour'],
      [ent, 'steg-octobre.png', '', 'La facture STEG d\'octobre', 'Leïla Mansour'],
    ]);
    // (1.167.0) Les demandes du cabinet : celle reçue aujourd'hui y est encore, avec sa réception ; une demande ouverte
    // d'un autre dossier aussi, sans réception. Le collaborateur ne voit que celles du dossier qu'on lui confie.
    // (1.353.1) Une date dans dix jours, jamais écrite en dur : passée, le serveur la refuse et le test tombe avec le calendrier.
    const pourPlusTard = new Date(Date.now() + 10 * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
    await ecrire(ent2, cab.associe, 'cabinet', { texte: '', demande: 'Le relevé de septembre', pour: pourPlusTard });
    const dem = (await boite(cab.id, cab.associe)).demandes;
    expect(dem.map((x) => [x.entreprise, x.texte, typeof x.recueLe, x.pour])).toEqual([
      [ent2, 'Le relevé de septembre', 'object', pourPlusTard], [ent, 'La facture STEG d\'octobre', 'string', null]]);
    // Le collaborateur ne voit que le dossier qu'on lui confie : la boîte et son compte.
    const sienne = await boite(cab.id, collaborateur);
    expect([sienne.aClasser, sienne.pieces.map((x) => x.entreprise), sienne.demandes.map((x) => x.entreprise)]).toEqual([1, [ent], [ent]]);

    // Classer : la pièce passe dans « classées », signée de qui l'a classée ; la boîte se vide d'autant.
    expect((await appeler('POST', `/entreprises/${ent}/messages/${p1.corps.id}/classee`, collaborateur.jeton, { classee: true })).statut).toBe(200);
    expect((await boite(cab.id, cab.associe)).pieces.map((x) => x.id)).toEqual([p2.corps.id]);
    const classees = await boite(cab.id, cab.associe, true);
    expect(classees.aClasser).toBe(1);
    expect(classees.pieces.map((x) => [x.id, x.classeePar, typeof x.classeeLe])).toEqual([[p1.corps.id, collaborateur.utilisateur, 'string']]);
    // Deux fois : refusé en le disant. Le client, la voisine, un message du cabinet : jamais.
    expect((await appeler('POST', `/entreprises/${ent}/messages/${p1.corps.id}/classee`, cab.associe.jeton, { classee: true })).corps.motif)
      .toBe('Cette pièce n\'est pas à classer : elle l\'est déjà, ou ce n\'est pas un fichier envoyé par le client.');
    expect((await appeler('POST', `/entreprises/${ent}/messages/${deCab.corps.id}/classee`, cab.associe.jeton, { classee: true })).corps.motif)
      .toBe('Cette pièce n\'est pas à classer : elle l\'est déjà, ou ce n\'est pas un fichier envoyé par le client.');
    expect((await appeler('POST', `/entreprises/${ent2}/messages/${p2.corps.id}/classee`, client2.jeton, { classee: true })).statut).toBe(403);
    expect((await appeler('POST', `/entreprises/${ent2}/messages/${p2.corps.id}/classee`, collaborateur.jeton, { classee: true })).statut).toBe(404);
    const voisine = await personne('voisine-pieces');
    expect((await boite(cab.id, voisine)).statut).toBe(404);
    // Défaire : elle revient à classer ; défaire deux fois, refusé.
    expect((await appeler('POST', `/entreprises/${ent}/messages/${p1.corps.id}/classee`, cab.associe.jeton, { classee: false })).statut).toBe(200);
    expect((await boite(cab.id, cab.associe)).aClasser).toBe(2);
    expect((await appeler('POST', `/entreprises/${ent}/messages/${p1.corps.id}/classee`, cab.associe.jeton, { classee: false })).corps.motif)
      .toBe('Cette pièce n\'est pas classée : rien à défaire.');
    // La base le redit, sans la route : un membre sans le dossier ne classe rien.
    await expect(enTantQue(pool, client2.utilisateur, (tx) => tx.query('select messagerie.classer_piece($1, $2, true, null, null)', [ent2, p2.corps.id])))
      .rejects.toThrow('ce dossier n\'est pas tenu par ton cabinet');

    // (0179) La raison et la note : l'onglet « Classées » les dit ; défaire les efface ; une raison inconnue, refusée.
    expect((await appeler('POST', `/entreprises/${ent}/messages/${p1.corps.id}/classee`, cab.associe.jeton,
      { classee: true, raison: 'illisible', note: '  La photo est floue : peux-tu la reprendre ?  ' })).statut).toBe(200);
    expect((await boite(cab.id, cab.associe, true)).pieces.map((x) => [x.id, x.raison, x.note]))
      .toEqual([[p1.corps.id, 'illisible', 'La photo est floue : peux-tu la reprendre ?']]);
    expect((await appeler('POST', `/entreprises/${ent}/messages/${p1.corps.id}/classee`, cab.associe.jeton, { classee: false })).statut).toBe(200);
    expect((await appeler('POST', `/entreprises/${ent}/messages/${p1.corps.id}/classee`, cab.associe.jeton, { classee: true, raison: 'double' })).statut).toBe(200);
    expect((await boite(cab.id, cab.associe, true)).pieces.map((x) => [x.raison, x.note])).toEqual([['double', null]]);
    expect((await appeler('POST', `/entreprises/${ent}/messages/${p1.corps.id}/classee`, cab.associe.jeton, { classee: false, raison: 'rien' })).corps.motif)
      .toBe('Une pièce qu\'on remet à classer n\'a pas de raison : retire la raison ou la note.');
    expect((await appeler('POST', `/entreprises/${ent}/messages/${p2.corps.id}/classee`, cab.associe.jeton, { classee: true, raison: 'perdue' })).statut).toBe(400);
  });

  it('(1.336.0) le fil dit au cabinet ce que « Pièces reçues » a fait d\'une pièce, et le client n\'en reçoit rien de plus', async () => {
    const cab = await cabinet();
    const { p: client, ent } = await cab.client('Garage Triki');
    const envoi = await envoyer(ent, client, 'facture-pneus.png', { texte: 'Les pneus de la camionnette' });
    expect(envoi.statut).toBe(201);
    const id = envoi.corps.id;
    const dansLeFil = async (cote: 'cabinet' | 'entreprise', p: Personne) =>
      (((await appeler('GET', `/entreprises/${ent}/messages?cote=${cote}`, p.jeton)).corps.messages ?? []).find((m) => m.id === id) ?? null) as unknown as Record<string, unknown> | null;
    // À classer : le cabinet lit « rien encore » (null), le client ne lit pas même la clé.
    expect((await dansLeFil('cabinet', cab.associe))?.classee).toBeNull();
    expect(Object.keys((await dansLeFil('entreprise', client)) ?? {})).not.toContain('classee');
    // Classée en double : le fil du cabinet le dit (la raison, le jour) ; celui du client, toujours rien.
    expect((await appeler('POST', `/entreprises/${ent}/messages/${id}/classee`, cab.associe.jeton, { classee: true, raison: 'double' })).statut).toBe(200);
    const classee = (await dansLeFil('cabinet', cab.associe))?.classee as { raison: string; le: string } | null;
    expect([classee?.raison, typeof classee?.le]).toEqual(['double', 'string']);
    expect(Object.keys((await dansLeFil('entreprise', client)) ?? {})).not.toContain('classee');
    // Remise à classer : le fil le suit.
    expect((await appeler('POST', `/entreprises/${ent}/messages/${id}/classee`, cab.associe.jeton, { classee: false })).statut).toBe(200);
    expect((await dansLeFil('cabinet', cab.associe))?.classee).toBeNull();
  });

  it('(1.337.0) la photo que le cabinet a jointe à une écriture se dit « saisie par ton cabinet » au client, et rien d\'autre de son rangement', async () => {
    const cab = await cabinet();
    const { p: client, ent } = await cab.client('Boulangerie El Amal');
    const photo = await envoyer(ent, client, 'facture-farine.png', { texte: 'La farine' });
    const ticket = await envoyer(ent, client, 'ticket-agil.png', { texte: 'Le carburant' });
    expect([photo.statut, ticket.statut]).toEqual([201, 201]);
    const cote = async (id: string) => (((await appeler('GET', `/entreprises/${ent}/messages?cote=entreprise`, client.jeton)).corps.messages ?? [])
      .find((m) => m.id === id) ?? null) as unknown as Record<string, unknown> | null;
    expect(Object.keys((await cote(photo.corps.id)) ?? {})).not.toContain('saisieParCabinet');
    // Le cabinet saisit la farine et y joint la photo ; le ticket, il le classe en double.
    expect((await appeler('POST', `/entreprises/${ent}/compta/exercices`, cab.associe.jeton, { annee: new Date().getUTCFullYear(), ouverture: [] })).statut).toBe(201);
    const ecr = await appeler('POST', `/entreprises/${ent}/compta/ecritures`, cab.associe.jeton, { date: new Date().toISOString().slice(0, 10), journal: 'AC', piece: 'FS-0812', libelle: 'Farine',
      lignes: [{ compte: '6061', debit: '100' }, { compte: '401', tiers: 'Minoterie', credit: '100' }] });
    expect(ecr.statut, JSON.stringify(ecr.corps)).toBe(201);
    // La jointure, par la fonction de la base que la route du classeur appelle (0180).
    await enTantQue(pool, cab.associe.utilisateur, (tx) => tx.query('select messagerie.joindre_piece($1, $2, $3)', [ent, photo.corps.id, ecr.corps.id]));
    expect((await appeler('POST', `/entreprises/${ent}/messages/${ticket.corps.id}/classee`, cab.associe.jeton, { classee: true, raison: 'double' })).statut).toBe(200);
    // Le client lit que la farine est saisie (il la voit déjà dans son classeur) ; du ticket, rien.
    expect((await cote(photo.corps.id))?.saisieParCabinet).toBe(true);
    expect(Object.keys((await cote(ticket.corps.id)) ?? {}).filter((k) => /classee|saisie/i.test(k))).toEqual([]);
    expect(Object.keys((await cote(photo.corps.id)) ?? {})).not.toContain('classee');
  });
});
