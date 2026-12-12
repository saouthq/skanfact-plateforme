// 1.390.222 — Ce que coûte la marchandise (le coût d'un article, d'un mouvement, la valeur du stock) se lit par qui le voit
// (`stock.couts.voir`) : le magasinier reçoit le catalogue et ses mouvements sans leurs coûts, ce qu'il renvoie garde ceux
// du serveur, et l'état du stock envoyé au comptable ne s'écrit que par qui voit la valeur (essai du grossiste, décembre).

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
type Objet = { collection: string; cle: string; rang: number | null; contenu: Record<string, unknown>; revision: number };
let n = 0;
async function personne(prenom: string) {
  const email = `droits-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton };
}
const aujourdhui = new Date().toISOString().slice(0, 10);

// Une entreprise avec un peu de tout, et une personne par rôle.
async function entreprise() {
  const proprio = await personne('Nadia');
  const ent = String((await appeler('POST', '/entreprises', proprio.jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
  await appeler('POST', '/moi/code', proprio.jeton, { methode: 'application' });
  const membres: Record<string, { jeton: string }> = {};
  for (const role of ['magasinier', 'comptabilite_interne', 'commercial']) {
    const p = await personne(role);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, proprio.jeton, { email: p.email, roles: [role] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv });
    // La paie demande le code du téléphone.
    if (role === 'paie') await appeler('POST', '/moi/code', p.jeton, { methode: 'application' });
    membres[role] = p;
  }
  const lire = async (jeton: string, depuis = '') => (await appeler('GET', `/entreprises/${ent}/dossier-v10${depuis}`, jeton)).corps as { objets: Objet[]; droits: { cachees: string[]; lectureSeule: string[]; ecrivables: string[]; tout: boolean; responsable: boolean }; marque: string; profil: string; partiel?: boolean };
  const envoyer = (jeton: string, changements: unknown[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
  await lire(proprio.jeton);
  expect((await envoyer(proprio.jeton, [
    { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unitPrice: 21 } },
    { collection: 'employees', cle: 'e1', rang: 0, revision: null, contenu: { id: 'e1', name: 'Sami Trabelsi', cin: '01234567' } },
    { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Ciments de Bizerte' } },
    { collection: '_racine', cle: 'payrollSettings', rang: null, revision: null, contenu: { smig: 528 } },
    { collection: '_racine', cle: 'counters', rang: null, revision: null, contenu: {} },
  ])).statut).toBe(200);
  return { ent, proprio, membres, lire, envoyer };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('1.390.222 — ce que coûte la marchandise, à qui le voit', () => {
  // Un nombre à virgule part en texte exact (pont.js).
  const n = (t: string) => ({ '~n': t });
  const article = { id: 'ciment', label: 'Ciment gris 50 kg', unitPrice: 21, unitCost: n('14.253'), tracked: true, initialQty: 40, initialCost: n('13.871') };
  const trouve = (objets: Objet[], collection: string, cle: string) => objets.find((o) => o.collection === collection && o.cle === cle);

  it('le magasinier lit le catalogue et ses mouvements sans leurs coûts ; le propriétaire et le commercial avec', async () => {
    const e = await entreprise();
    const mag = e.membres.magasinier?.jeton ?? '', com = e.membres.commercial?.jeton ?? '';
    const avant = await e.lire(e.proprio.jeton);
    const rev = trouve(avant.objets, 'catalog', 'ciment')?.revision ?? null;
    expect((await e.envoyer(e.proprio.jeton, [
      { collection: 'catalog', cle: 'ciment', rang: 0, revision: rev, contenu: article },
      { collection: 'stockAdjustments', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', itemId: 'ciment', qty: -2, date: aujourdhui, source: 'casse', unitCost: n('15.127') } },
    ])).statut).toBe(200);

    const p = await e.lire(e.proprio.jeton);
    expect((p.droits as { couts?: boolean }).couts).toBe(true);
    expect(trouve(p.objets, 'catalog', 'ciment')?.contenu).toMatchObject({ unitCost: n('14.253'), initialCost: n('13.871') });
    expect(trouve(p.objets, 'stockAdjustments', 'c1')?.contenu.unitCost).toEqual(n('15.127'));
    expect(p.droits.cachees).not.toContain('etatsStock');

    const c = await e.lire(com);
    expect((c.droits as { couts?: boolean }).couts).toBe(true);
    expect(trouve(c.objets, 'catalog', 'ciment')?.contenu.unitCost).toEqual(n('14.253'));

    const m = await e.lire(mag);
    expect((m.droits as { couts?: boolean }).couts).toBe(false);
    const fiche = trouve(m.objets, 'catalog', 'ciment')?.contenu ?? {};
    expect(fiche).toMatchObject({ label: 'Ciment gris 50 kg', unitPrice: 21, initialQty: 40 });
    expect(fiche).not.toHaveProperty('unitCost');
    expect(fiche).not.toHaveProperty('initialCost');
    expect(trouve(m.objets, 'stockAdjustments', 'c1')?.contenu).toMatchObject({ qty: -2, source: 'casse' });
    expect(trouve(m.objets, 'stockAdjustments', 'c1')?.contenu).not.toHaveProperty('unitCost');
    // L'état du stock envoyé au comptable porte la valeur : il ne le lit ni ne l'écrit.
    expect(m.droits.cachees).toContain('etatsStock');
    // Relu par différence, pareil.
    const d = await e.lire(mag, `?depuis=${encodeURIComponent('0')}&profil=${encodeURIComponent(m.profil)}`);
    const parDiff = trouve(d.objets, 'catalog', 'ciment')?.contenu;
    if (parDiff) expect(parDiff).not.toHaveProperty('unitCost');
  });

  it('ce que le magasinier renvoie garde les coûts du serveur ; ce qu\'il crée part sans coût ; l\'état du stock lui est refusé', async () => {
    const e = await entreprise();
    const mag = e.membres.magasinier?.jeton ?? '';
    const rev0 = trouve((await e.lire(e.proprio.jeton)).objets, 'catalog', 'ciment')?.revision ?? null;
    expect((await e.envoyer(e.proprio.jeton, [
      { collection: 'catalog', cle: 'ciment', rang: 0, revision: rev0, contenu: article },
      { collection: 'stockAdjustments', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', itemId: 'ciment', qty: -2, date: aujourdhui, source: 'casse', unitCost: n('15.127') } },
      { collection: '_racine', cle: 'conflictArchive', rang: null, revision: null, contenu: [{ at: '2026-12-01T08:00:00.000Z', kind: 'catalog', id: 'ciment', label: 'Ciment', record: { ...article } }] },
    ])).statut).toBe(200);

    const m = await e.lire(mag);
    const c1 = trouve(m.objets, 'stockAdjustments', 'c1');
    const arch = trouve(m.objets, '_racine', 'conflictArchive');
    expect((arch?.contenu as unknown as { record: Record<string, unknown> }[])[0]?.record).not.toHaveProperty('unitCost');
    expect((await e.envoyer(mag, [
      // Il corrige la casse qu'il a lue (sans coût) : 3 sacs au lieu de 2.
      { collection: 'stockAdjustments', cle: 'c1', rang: 0, revision: c1?.revision ?? null, contenu: { ...c1?.contenu, qty: -3 } },
      // Une casse neuve, avec un coût qu'il aurait tapé : il ne l'écrit pas.
      { collection: 'stockAdjustments', cle: 'c2', rang: 0, revision: null, contenu: { id: 'c2', itemId: 'ciment', qty: -1, date: aujourdhui, source: 'casse', unitCost: n('99.999') } },
      // Son inventaire en attente : la valeur qu'il a calculée sans les coûts ne s'écrit pas.
      { collection: 'stockAdjustments', cle: 'i1', rang: 0, revision: null, contenu: { id: 'i1', itemId: 'ciment', qty: -4, date: aujourdhui, source: 'inventaire', aValider: true, valeurInventaire: 0, unitCost: '' } },
      // Il renvoie les versions écartées qu'il a lues : celles du serveur gardent leurs coûts.
      { collection: '_racine', cle: 'conflictArchive', rang: null, revision: arch?.revision ?? null, contenu: arch?.contenu },
    ])).statut).toBe(200);

    const p = await e.lire(e.proprio.jeton);
    expect(trouve(p.objets, 'stockAdjustments', 'c1')?.contenu).toMatchObject({ qty: -3, unitCost: n('15.127') });
    expect(trouve(p.objets, 'stockAdjustments', 'c2')?.contenu).toMatchObject({ qty: -1 });
    expect(trouve(p.objets, 'stockAdjustments', 'c2')?.contenu).not.toHaveProperty('unitCost');
    expect(trouve(p.objets, 'stockAdjustments', 'i1')?.contenu).toMatchObject({ qty: -4, aValider: true });
    expect(trouve(p.objets, 'stockAdjustments', 'i1')?.contenu).not.toHaveProperty('valeurInventaire');
    expect((trouve(p.objets, '_racine', 'conflictArchive')?.contenu as unknown as { record: Record<string, unknown> }[])[0]?.record).toMatchObject({ unitCost: n('14.253'), initialCost: n('13.871') });

    // L'état du stock (la valeur au coût moyen, pour le bilan) : refusé au magasinier, permis au propriétaire.
    const etat = { collection: 'etatsStock', cle: aujourdhui, rang: 0, revision: null, contenu: { date: aujourdhui, lignes: [], total: 0 } };
    const r = await e.envoyer(mag, [etat]);
    expect(r.statut).not.toBe(200);
    expect(String(r.corps.motif)).toMatch(/^Ton rôle ne permet pas d'enregistrer les états du stock/);
    expect((await e.envoyer(e.proprio.jeton, [etat])).statut).toBe(200);
  });
});
