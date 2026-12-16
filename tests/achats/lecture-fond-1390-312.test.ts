// (1.390.312) Le serveur lit lui-même les factures envoyées en lot (achats/lecture-fond.ts ; base 0262) : Skander, « Prends la
// décision à ma place, go » ; mille photos, une demi-minute chacune, l'ordinateur fermé. L'IA est jouée par un essai. Ce que
// le serveur garantit :
//   - une demande se fait pour une pièce déjà déposée de l'entreprise, avec l'accord de la personne, l'IA ouverte et non
//     coupée ; une pièce d'ailleurs, ou sans accord, se refuse ;
//   - le lecteur pose chaque facture dans la pile « À vérifier » du dossier, au nom de qui l'a demandée, dans la forme que
//     l'écran attend (la fiche de la pièce, le lot, le rang, la lecture) ; la demande se retire ;
//   - ce qui n'est pas une facture arrive « pas lue », avec sa raison ; une IA surchargée se réessaie plus tard, sans bloquer.

import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { AppelIA, ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { libererMatricule } from '../matricule-libre.ts';

const PHOTO = path.join(import.meta.dirname, '../donnees/lecture/quincaillerie-photo.jpg');
const NOUS = '7654321B/A/M/000';
const FACTURE: ReponseIA = {
  estUneFacture: true, fournisseur: 'Bureau Plus Sfax',
  matricules: [{ valeur: '1390022T/A/M/000', de: 'emetteur' }, { valeur: NOUS, de: 'client' }],
  numero: 'BP-7001', date: '2026-10-05', echeance: null, objet: null, devise: 'TND',
  lignes: [{ designation: 'Ramettes A4', quantite: '11', prixUnitaire: '12.350', remise: null, tauxTva: '19', totalHT: '135.850', zone: [60, 330, 880, 40] }],
  totalHT: '135.850', totalTVA: '25.812', timbre: '1.000', fodec: null, retenue: null, totalTTC: '162.662', netAPayer: '162.662',
  ou: [{ champ: 'numero', texte: 'Facture n° BP-7001', zone: [620, 60, 300, 40] }], doutes: [],
};

describe('le serveur lit les factures envoyées en lot', () => {
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const envois: string[] = [];
  let surcharges = 0;
  const ia: AppelIA = async ({ fichier }) => {
    const queue = fichier.subarray(-24).toString('latin1');
    envois.push(queue.replace(/[^A-Z-]/g, ''));
    if (queue.includes('SURCHARGE') && surcharges++ < 1) throw new Error('surcharge jouée');
    if (queue.includes('MENU')) return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ ...FACTURE, estUneFacture: false, vu: 'un menu de restaurant' }) }] };
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ ...FACTURE, numero: queue.includes('B-') ? 'BP-7002' : 'BP-7001' }) }] };
  };
  beforeAll(async () => {
    await admin.connect();
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_LECTURE_FOND_MS: '150' }), port: 0, web: fs.mkdtempSync('/tmp/web-vide-'), livreurMs: 60_000 }, { ia });
  }, 60_000);
  afterAll(async () => { await serveur?.arreter(); await admin.end(); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  // Nadia, son atelier et Bureau Plus Sfax, déjà dans ses fournisseurs avec son matricule (sauf `sansFournisseur`).
  async function nadia(reglage: Record<string, unknown> = {}, sansFournisseur = false) {
    const email = `nadia-ia-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Atelier Nadia' })).corps.id);
    type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };
    const fiche = ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.collection === '_racine' && o.cle === 'company');
    await libererMatricule(inject('pgAdmin'), NOUS);
    const ok = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision ?? null, contenu: { ...fiche?.contenu, name: 'Atelier Nadia', matricule: NOUS, ...reglage } },
      ...(sansFournisseur ? [] : [{ collection: 'suppliers', cle: 'bureau', rang: 0, revision: null, contenu: { id: 'bureau', name: 'Bureau Plus Sfax', matricule: '1390022T/A/M/000' } }]),
    ] });
    expect(ok.statut, JSON.stringify(ok.corps)).toBe(200);
    return { jeton, ent };
  }

  type Objet = { collection: string; cle: string; rang: number; revision: number; contenu: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const photo = (marque: string) => Buffer.concat([fs.readFileSync(PHOTO), Buffer.from(marque, 'latin1')]).toString('base64');
  const deposer = async (jeton: string, ent: string, nom: string, marque: string) => {
    const r = await api('POST', `/entreprises/${ent}/pieces-jointes`, jeton, { nom, contenu: photo(marque) });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    return r.corps as { name: string; file: string; size: number; date: string };
  };
  const demander = (jeton: string, ent: string, fiche: { name: string; file: string }, rang: number, o: Record<string, unknown> = {}) =>
    api('POST', `/entreprises/${ent}/achats/lectures-attente`, jeton, { piece: fiche.file, nom: fiche.name, lot: 'lot-jolene', rang, fiche, ia: true, ...o });
  const pile = async (jeton: string, ent: string) => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[])
    .filter((o) => o.collection === 'aVerifier').map((o) => o.contenu);

  it('deux factures demandées, lues par le serveur et posées dans la pile ; ce qui n\'est pas une facture arrive « pas lue »', async () => {
    const { jeton, ent } = await nadia();
    const a = await deposer(jeton, ent, 'IMG_0001.JPG', 'FACTURE-A');
    const b = await deposer(jeton, ent, 'IMG_0002.JPG', 'FACTURE-B-');
    const m = await deposer(jeton, ent, 'menu.jpg', 'MENU');
    for (const [i, f] of [a, b, m].entries()) expect((await demander(jeton, ent, f, i)).statut).toBe(201);
    expect((await api('GET', `/entreprises/${ent}/achats/lectures-attente`, jeton)).corps.enAttente).toBeGreaterThan(0);
    await expect.poll(async () => (await pile(jeton, ent)).length, { timeout: 20_000 }).toBe(3);
    const lues = await pile(jeton, ent);
    const deA = lues.find((x) => x.nom === 'IMG_0001.JPG');
    expect(deA).toMatchObject({ statut: 'lue', lot: 'lot-jolene', rang: 0, piece: { name: 'IMG_0001.JPG', file: a.file } });
    expect(deA?.lecture).toMatchObject({ supplier: 'Bureau Plus Sfax', number: 'BP-7001', totalTTC: '162.662', moteur: 'ia' });
    expect(deA?.lecture.zones.number).toEqual([620, 60, 300, 40]);
    expect(lues.find((x) => x.nom === 'IMG_0002.JPG')?.lecture.number).toBe('BP-7002');
    const menu = lues.find((x) => x.nom === 'menu.jpg');
    expect(menu?.statut).toBe('echec');
    expect(String(menu?.motif)).toMatch(/^Sur « menu\.jpg », l'IA voit un menu de restaurant, pas une facture d'achat/);
    expect((await api('GET', `/entreprises/${ent}/achats/lectures-attente`, jeton)).corps).toEqual({ enAttente: 0, lots: [] });
  }, 60_000);

  it('une IA surchargée : la facture se réessaie plus tard, sans bloquer les autres', async () => {
    const { jeton, ent } = await nadia();
    const s = await deposer(jeton, ent, 'IMG_0101.JPG', 'SURCHARGE');
    const n = await deposer(jeton, ent, 'IMG_0102.JPG', 'FACTURE-A');
    expect((await demander(jeton, ent, s, 0)).statut).toBe(201);
    expect((await demander(jeton, ent, n, 1)).statut).toBe(201);
    // La seconde passe ; la première attend son prochain essai, une minute plus tard.
    await expect.poll(async () => (await pile(jeton, ent)).map((x) => x.nom), { timeout: 20_000 }).toEqual(['IMG_0102.JPG']);
    const attente = (await admin.query('select essais, prochain_essai > now() + interval \'30 seconds\' as plus_tard from achats.lecture_attente where entreprise = $1', [ent])).rows;
    expect(attente).toEqual([{ essais: 1, plus_tard: true }]);
    // Le moment venu, elle se relit et arrive dans la pile.
    await admin.query('update achats.lecture_attente set prochain_essai = now() where entreprise = $1', [ent]);
    await expect.poll(async () => (await pile(jeton, ent)).map((x) => x.nom).sort(), { timeout: 20_000 }).toEqual(['IMG_0101.JPG', 'IMG_0102.JPG']);
  }, 60_000);

  it('sans l\'accord de la personne, pour une pièce d\'une autre entreprise, ou l\'IA coupée : la demande se refuse', async () => {
    const { jeton, ent } = await nadia();
    const autre = await nadia();
    const a = await deposer(jeton, ent, 'IMG_0201.JPG', 'FACTURE-A');
    expect((await demander(jeton, ent, a, 0, { ia: false })).statut).toBe(409);
    const ailleurs = await deposer(autre.jeton, autre.ent, 'IMG_0202.JPG', 'FACTURE-A');
    expect((await demander(jeton, ent, ailleurs, 1)).statut).toBe(404);
    const c = await nadia({ lectureIA: false });
    const f = await deposer(c.jeton, c.ent, 'IMG_0203.JPG', 'FACTURE-A');
    expect((await demander(c.jeton, c.ent, f, 0)).statut).toBe(409);
    expect((await admin.query('select count(*)::int as n from achats.lecture_attente where entreprise = any($1::uuid[])', [[ent, c.ent]])).rows[0].n).toBe(0);
  }, 60_000);
});
