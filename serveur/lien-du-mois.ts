// Le lien du mois, pour un comptable qui n'est pas sur SkanFact (1.390.320 ; décidé avec Skander le 13/12/2026,
// docs/cadrage/00-les-trois-parcours.md § 4 ter ; base 0264). La gérante crée le lien d'un mois ; son navigateur y dépose,
// un à un, les fichiers qu'elle sait déjà exporter (les PDF des factures et avoirs, les journaux, les écritures et leur
// FEC, l'état des impayés) ; les papiers de ses achats, elle les nomme (1.390.470, base 0311) ; publié, le lien rend son jeton, une seule fois, et vaut 30 jours. Son comptable l'ouvre sans
// compte (/lien-du-mois/#jeton) : il voit la liste, télécharge un fichier ou tout (un .zip). Chaque ouverture se note ;
// la gérante la voit, et retire le lien d'un geste (ses fichiers s'effacent).
//
// Ce qui part vers le comptable : CE QUE LA GÉRANTE A DÉPOSÉ OU NOMMÉ, rien d'autre. Le serveur ne choisit rien de son dossier pour
// lui ; la page publique ne reçoit que le nom de l'entreprise, le mois, la date de fin du lien et les fichiers.

import { createHash, randomBytes } from 'node:crypto';
import zlib from 'node:zlib';
import { z } from 'zod';
import type { Route } from './app.ts';
import { auNomDe, enTantQue, type Transaction } from './base.ts';
import type { Contexte } from './connexion.ts';
import { aujourdhuiATunis } from './reglements.ts';
import { tracer } from './trace.ts';
import { motif, rendre, t } from '../textes/index.ts';

export const DUREE_JOURS = 30;
export const LIMITE_FICHIER = 10 * 1048576;
export const LIMITE_LIEN = 60 * 1048576;
export const FICHIERS_MAX = 400;

const uuid = z.string().uuid();
const jourATunis = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric' });
const empreinte = (jeton: string) => createHash('sha256').update(jeton, 'utf8').digest('hex');
const introuvable = { statut: 404, corps: { motif: motif('commun.introuvable') } };
const invalide = { statut: 404, corps: { motif: motif('lien_du_mois.invalide') } };
const NOM = z.string().min(1).max(160).refine((n) => !/[/\\]/.test(n) && !n.startsWith('.'), { message: 'champ.nom_de_fichier' });
const TYPES = ['text/csv', 'application/pdf', 'text/plain'] as const;

// Un .zip « rangé sans compresser » (méthode 0) : des PDF déjà compressés et quelques tableaux. Les noms en UTF-8 (bit 11).
export function zipRange(fichiers: { nom: string; contenu: Buffer }[], quand: Date): Buffer {
  const heure = ((quand.getUTCHours() << 11) | (quand.getUTCMinutes() << 5) | Math.floor(quand.getUTCSeconds() / 2)) & 0xffff;
  const jour = (((quand.getUTCFullYear() - 1980) << 9) | ((quand.getUTCMonth() + 1) << 5) | quand.getUTCDate()) & 0xffff;
  const locaux: Buffer[] = [], centraux: Buffer[] = [];
  let decalage = 0;
  for (const f of fichiers) {
    const n = Buffer.from(f.nom, 'utf8'), crc = zlib.crc32(f.contenu), t = f.contenu.length;
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x0800, 6); l.writeUInt16LE(0, 8);
    l.writeUInt16LE(heure, 10); l.writeUInt16LE(jour, 12); l.writeUInt32LE(crc, 14); l.writeUInt32LE(t, 18); l.writeUInt32LE(t, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(heure, 12); c.writeUInt16LE(jour, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(t, 20); c.writeUInt32LE(t, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE(decalage, 42);
    locaux.push(l, n, f.contenu); centraux.push(c, n);
    decalage += 30 + n.length + t;
  }
  const annuaire = Buffer.concat(centraux), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(fichiers.length, 8); fin.writeUInt16LE(fichiers.length, 10);
  fin.writeUInt32LE(annuaire.length, 12); fin.writeUInt32LE(decalage, 16);
  return Buffer.concat([...locaux, annuaire, fin]);
}

// (1.390.323) Le ménage, chaque heure (le tour « liens ») : les fichiers des liens passés leurs 30 jours s'effacent, et les
// liens commencés et jamais publiés depuis un jour (base 0265). Rend ce qu'il a fait, en nombres.
export async function menageDesLiens(ctx: Contexte): Promise<{ fichiers: number; brouillons: number }> {
  const maintenant = (ctx.maintenant ?? (() => new Date()))();
  return enTantQue(ctx.pool, null, async (tx) => (await tx.query('select socle.menage_liens_du_mois($1) r', [maintenant])).rows[0].r as { fichiers: number; brouillons: number });
}

export function routesLienDuMois(ctx: Contexte): Route<never>[] {
  const routes: Route<never>[] = [];
  const ajouter = <C>(r: Route<C>) => { routes.push(r as unknown as Route<never>); };
  const maintenant = () => (ctx.maintenant ?? (() => new Date()))();

  // Créer le lien d'un mois commencé ou fini : il attend ses fichiers, et ne s'ouvre qu'une fois publié.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/liens-du-mois', geste: 'socle.lien_du_mois.partager',
    corps: z.object({ mois: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '', quand = maintenant();
      if (corps.mois > aujourdhuiATunis(quand).slice(0, 7)) return { statut: 400, corps: { motif: motif('lien_du_mois.mois_a_venir', { mois: corps.mois }), champ: 'mois' } };
      // Le jeton se tire à la publication : d'ici là, une empreinte que personne ne détient.
      const id = String((await tx.query(`insert into socle.lien_du_mois (entreprise, mois, jeton_empreinte, cree_par, cree_le, expire_le)
        values ($1, $2, $3, socle.moi(), $4, $5) returning id`,
      [ent, corps.mois, empreinte(randomBytes(32).toString('base64url')), quand, new Date(quand.getTime() + DUREE_JOURS * 86_400_000)])).rows[0].id);
      return { statut: 201, corps: { id } };
    },
  });

  // Déposer un fichier dans un lien pas encore publié : son contenu, ou (1.390.470) `piece`, un papier que l'entreprise garde déjà. Celui-là ne
  // se recopie pas : le lien le nomme, et la base refuse le papier d'une autre entreprise.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/liens-du-mois/:lien/fichiers', geste: 'socle.lien_du_mois.partager',
    limiteCorps: Math.ceil(LIMITE_FICHIER * 1.4) + 4096,
    corps: z.object({ nom: NOM, type: z.enum(TYPES).optional(), contenu: z.string().min(1).optional(), piece: z.string().uuid().optional() }).strict()
      .refine((c) => (c.piece ? c.contenu === undefined && c.type === undefined : c.contenu !== undefined && c.type !== undefined), { message: 'champ.manquant', path: ['contenu'] }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.lien).success) return introuvable;
      const l = (await tx.query(`select publie_le, retire_le from socle.lien_du_mois where id = $1 and entreprise = $2`, [params.lien, params.entreprise])).rows[0] as
        { publie_le: Date | null; retire_le: Date | null } | undefined;
      if (!l || l.retire_le) return introuvable;
      if (l.publie_le) return { statut: 409, corps: { motif: motif('lien_du_mois.publie') } };
      const piece = corps.piece ? (await tx.query('select type, taille from socle.piece_jointe where id = $1 and entreprise = $2', [corps.piece, params.entreprise])).rows[0] as { type: string; taille: number } | undefined : null;
      if (piece === undefined) return introuvable;
      const contenu = piece ? null : Buffer.from(corps.contenu ?? '', 'base64'), taille = piece ? piece.taille : contenu?.length ?? 0;
      if (!taille) return { statut: 400, corps: { motif: motif('lien_du_mois.vide') } };
      const deja = (await tx.query(`select count(*)::int n, coalesce(sum(coalesce(octet_length(f.contenu), p.taille)), 0)::bigint taille
        from socle.lien_du_mois_fichier f left join socle.piece_jointe p on p.id = f.piece and p.entreprise = f.entreprise
        where f.lien = $1 and f.nom <> $2`, [params.lien, corps.nom])).rows[0] as { n: number; taille: string };
      if (deja.n >= FICHIERS_MAX) return { statut: 413, corps: { motif: motif('lien_du_mois.trop_de_fichiers', { limite: String(FICHIERS_MAX) }) } };
      if (taille > LIMITE_FICHIER || Number(deja.taille) + taille > LIMITE_LIEN) {
        return { statut: 413, corps: { motif: motif('lien_du_mois.trop_lourd', { limite: String(LIMITE_LIEN / 1048576) }) } };
      }
      await tx.query(`insert into socle.lien_du_mois_fichier (lien, entreprise, nom, type, contenu, piece) values ($1, $2, $3, $4, $5, $6)
        on conflict (lien, nom) do update set type = excluded.type, contenu = excluded.contenu, piece = excluded.piece`, [params.lien, params.entreprise, corps.nom, piece ? piece.type : corps.type, contenu, corps.piece ?? null]);
      return { statut: 201, corps: { ok: true } };
    },
  });

  // Publier : le jeton se tire, il n'est rendu qu'ici. Le lien s'ouvre jusqu'à sa fin.
  // (1.390.324) `email` : le serveur l'envoie aussi à cette adresse (celle du comptable, l'envoi automatique de chaque mois).
  // Ce qui part chez le relais d'e-mails, compté (décision du 13/12/2026, « avec le lien seul ») : l'adresse, le lien et sa
  // date de fin ; ni le nom de l'entreprise, ni le mois, ni les fichiers. Le lien ne se publie que si l'e-mail est parti.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/liens-du-mois/:lien/publier', geste: 'socle.lien_du_mois.partager',
    corps: z.object({ email: z.string().trim().toLowerCase().email().max(200).optional() }).strict().optional(),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui || !uuid.safeParse(params.lien).success) return introuvable;
      const ent = params.entreprise ?? '';
      const l = (await tx.query(`select mois, publie_le, retire_le, expire_le from socle.lien_du_mois where id = $1 and entreprise = $2`, [params.lien, ent])).rows[0] as
        { mois: string; publie_le: Date | null; retire_le: Date | null; expire_le: Date } | undefined;
      if (!l || l.retire_le) return introuvable;
      if (l.publie_le) return { statut: 409, corps: { motif: motif('lien_du_mois.publie') } };
      const f = (await tx.query('select count(*)::int n from socle.lien_du_mois_fichier where lien = $1', [params.lien])).rows[0] as { n: number };
      if (!f.n) return { statut: 409, corps: { motif: motif('lien_du_mois.vide') } };
      const jeton = randomBytes(32).toString('base64url');
      const email = corps?.email?.trim().toLowerCase() ?? null;
      // Un lien se publie une fois : deux clics ensemble en tiraient deux jetons, et le premier ne s'ouvrait plus.
      const publier = async (x: Transaction) => {
        const fait = await x.query('update socle.lien_du_mois set jeton_empreinte = $2, publie_le = $3, envoye_a = $4, envoye_le = $5 where id = $1 and publie_le is null and retire_le is null',
          [params.lien, empreinte(jeton), maintenant(), email, email ? maintenant() : null]);
        if (!fait.rowCount) return { statut: 409, corps: { motif: motif('lien_du_mois.publie') } };
        await tracer(x, ent, 'socle.lien_du_mois.partager', { type: 'lien_du_mois', id: params.lien ?? null }, null, { mois: l.mois, fichiers: f.n });
        return { corps: { jeton, adresse: `/lien-du-mois/#${jeton}`, expireLe: l.expire_le.toISOString(), mois: l.mois, envoyeA: email } };
      };
      if (!email) return publier(tx);
      if (!ctx.courriel) return { statut: 409, corps: { motif: motif('lien_du_mois.sans_relais') } };
      const lien = `${ctx.courriel.adresse()}/lien-du-mois/#${jeton}`, fin = jourATunis(l.expire_le), { envoi } = ctx.courriel;
      // (B13) L'e-mail part transaction close : un relais lent ne retient pas la base.
      return { corps: {}, ensuite: async () => {
        try {
          await envoi.envoyer({ a: email, objet: rendre(t('lien_du_mois.courriel.objet'), 'fr'), texte: rendre(t('lien_du_mois.courriel.texte', { lien, fin }), 'fr'),
            bouton: rendre(t('lien_du_mois.courriel.bouton'), 'fr'), langue: 'fr' });
        } catch { return { statut: 502, corps: { motif: motif('lien_du_mois.courriel_refuse') } }; }
        return auNomDe(ctx.pool, qui, publier);
      } };
    },
  });

  // Les liens de l'entreprise : le mois, qui, quand, jusqu'à quand, ses fichiers, et chaque ouverture.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/liens-du-mois', geste: 'socle.lien_du_mois.partager',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const liens = (await tx.query(`select l.id, l.mois, l.cree_le, coalesce(u.nom, '') cree_par, l.expire_le, l.publie_le, l.retire_le, l.envoye_a, l.envoye_le,
          (select count(*)::int from socle.lien_du_mois_fichier f where f.lien = l.id) fichiers,
          (select coalesce(sum(coalesce(octet_length(f.contenu), p.taille)), 0)::bigint from socle.lien_du_mois_fichier f
             left join socle.piece_jointe p on p.id = f.piece and p.entreprise = f.entreprise where f.lien = l.id) taille,
          (select coalesce(jsonb_agg(jsonb_build_object('le', o.le, 'quoi', o.quoi) order by o.le desc, o.id desc), '[]'::jsonb)
             from (select * from socle.lien_du_mois_ouverture o where o.lien = l.id order by o.le desc, o.id desc limit 50) o) ouvertures
        from socle.lien_du_mois l left join socle.utilisateur u on u.id = l.cree_par
        where l.entreprise = $1 and l.publie_le is not null order by l.cree_le desc limit 50`, [params.entreprise])).rows as
        { id: string; mois: string; cree_le: Date; cree_par: string; expire_le: Date; publie_le: Date; retire_le: Date | null; envoye_a: string | null; envoye_le: Date | null; fichiers: number; taille: string; ouvertures: { le: string; quoi: string | null }[] }[];
      return {
        corps: {
          liens: liens.map((l) => ({
            id: l.id, mois: l.mois, creeLe: l.cree_le.toISOString(), creePar: l.cree_par, expireLe: l.expire_le.toISOString(), publieLe: l.publie_le.toISOString(),
            retireLe: l.retire_le ? l.retire_le.toISOString() : null, envoyeA: l.envoye_a, envoyeLe: l.envoye_le ? l.envoye_le.toISOString() : null, fichiers: l.fichiers, taille: Number(l.taille),
            ouvertures: l.ouvertures.map((o) => ({ le: new Date(o.le).toISOString(), quoi: o.quoi })),
          })),
        },
      };
    },
  });

  // Retirer un lien (publié ou pas) : il ne s'ouvre plus, et ses fichiers s'effacent.
  ajouter({
    methode: 'DELETE', chemin: '/entreprises/:entreprise/liens-du-mois/:lien', geste: 'socle.lien_du_mois.partager',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.lien).success) return introuvable;
      const ent = params.entreprise ?? '';
      const r = await tx.query(`update socle.lien_du_mois set retire_le = $3, retire_par = socle.moi()
        where id = $1 and entreprise = $2 and retire_le is null returning mois, publie_le`, [params.lien, ent, maintenant()]);
      if (!r.rowCount) return introuvable;
      await tx.query('delete from socle.lien_du_mois_fichier where lien = $1', [params.lien]);
      if ((r.rows[0] as { publie_le: Date | null }).publie_le) {
        await tracer(tx, ent, 'socle.lien_du_mois.retirer', { type: 'lien_du_mois', id: params.lien ?? null }, null, { mois: (r.rows[0] as { mois: string }).mois });
      }
      return { corps: { ok: true } };
    },
  });

  // ── Ce que le comptable voit par le lien (routes sans session : le jeton dans le corps, jamais dans une adresse) ──
  const JETON = z.string().min(20).max(100);
  ajouter({
    methode: 'POST', chemin: '/lien-du-mois', geste: 'public',
    corps: z.object({ jeton: JETON }).strict(),
    traiter: async ({ corps }) => {
      const vue = await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select socle.lien_du_mois_voir($1, $2) v', [empreinte(corps.jeton), maintenant()])).rows[0].v as Record<string, unknown> | null);
      if (!vue) return invalide;
      return { corps: vue };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/lien-du-mois/fichier', geste: 'public', limiteCorps: 4096,
    corps: z.object({ jeton: JETON, nom: NOM.optional() }).strict(),
    traiter: async ({ corps }) => {
      const quand = maintenant();
      const lus = await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select nom, type, contenu from socle.lien_du_mois_fichiers($1, $2, $3)',
        [empreinte(corps.jeton), quand, corps.nom ?? null])).rows as { nom: string; type: string; contenu: Buffer }[]);
      if (!lus.length) return invalide;
      if (corps.nom) {
        const f = lus[0] as { nom: string; type: string; contenu: Buffer };
        return { corps: { nom: f.nom, type: f.type, contenu: f.contenu.toString('base64') } };
      }
      return { corps: { nom: 'tout.zip', type: 'application/zip', contenu: zipRange(lus.map((f) => ({ nom: f.nom, contenu: f.contenu })), quand).toString('base64') } };
    },
  });

  return routes;
}
