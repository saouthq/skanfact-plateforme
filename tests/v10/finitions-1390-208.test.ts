// (1.390.208) Les remises d'un appareil retiré et les clés d'accès : la lecture des remises a son geste (« voir »), seuls
// ceux qui en décident les demandent, une seconde remise de la même session s'ajoute à celle qui attend, et retirer une
// clé d'accès demande le mot de passe actuel, comme l'ajouter.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const sansSql = (s: string) => s.replace(/--[^\n]*/g, '');

describe('(1.390.208) les remises et les clés d\'accès', () => {
  it('la lecture des remises a son geste de lecture, réservé au propriétaire et à l\'administrateur', () => {
    const g = sansCommentaires(lire('serveur/porte/gestes.ts'));
    expect(g).toMatch(/\{ code: 'socle\.quarantaine\.voir', module: 'socle', horsCle: true, ecrit: false,\n\s+roles: \{ proprietaire: P, administrateur: P \} \}/);
    const r = sansCommentaires(lire('serveur/v10/routes.ts'));
    expect(r).toContain("methode: 'GET', chemin: '/entreprises/:entreprise/quarantaine', geste: 'socle.quarantaine.voir',");
    expect(lire('textes/socle.ts')).toContain("'geste.socle.quarantaine.voir': 'voir ce qu\\'un appareil ou un membre retiré a remis',");
  });
  it('le point de contact ne demande les remises qu\'à qui voit toute l\'entreprise, d\'après les droits du dossier', () => {
    const pont = sansCommentaires(lireEcran('plateforme/pont.js'));
    // (1.390.211) La demande part avec le dossier quand la copie gardée dit qu'on voit toute l'entreprise (`relire`, au
    // moment où il la lit pour demander le dossier) ; sans copie, elle attend les droits du dossier. Les remises ne
    // s'affichent qu'à qui voit tout.
    expect(pont).toContain('if (avancerRemises && copie && copie.droits && copie.droits.tout === true) { avancerRemises(); avancerRemises = null; }');
    expect(pont).toContain('const avancees = !avancerRemises; avancerRemises = null; void chargerRemises(ecrivables === null ? (avancees ? remisesLues : lireRemises()) : Promise.resolve([]));');
    expect(pont).not.toContain('const remisesLues = lireRemises();');
  });
  it('une seconde remise de la même session s\'ajoute à celle qui attend, sans doublon', () => {
    const m = sansSql(lire('base/migrations/0251_remises_successives.sql'));
    expect(m).toContain('drop constraint quarantaine_session_entreprise_key');
    expect(m).toContain('create unique index quarantaine_une_en_attente on socle.quarantaine (session, entreprise) where decision is null;');
    expect(m.match(/on conflict \(session, entreprise\) where decision is null\n\s+do update set changements = q\.changements \|\| socle\.changements_nouveaux\(q\.changements, excluded\.changements\);/g)?.length).toBe(2);
    expect(m).not.toMatch(/do nothing/);
  });
  it('retirer une clé d\'accès demande le mot de passe actuel, au serveur et à l\'écran', () => {
    const routes = sansCommentaires(lire('serveur/routes/socle.ts'));
    expect(routes).not.toContain("methode: 'DELETE', chemin: '/moi/cles/:cle'");
    expect(routes).toMatch(/methode: 'POST', chemin: '\/moi\/cles\/:cle\/retirer', geste: 'compte\.securite\.gerer',\n\s+corps: z\.object\(\{ motDePasse: z\.string\(\)\.max\(200\) \}\),/);
    const cle = sansCommentaires(lire('serveur/cle-acces.ts'));
    const retirer = cle.slice(cle.indexOf('export async function retirerCle('), cle.indexOf('export async function preparerConnexion('));
    expect(retirer.indexOf('await prouverMotDePasse(ctx, qui, motDePasse)')).toBeGreaterThan(-1);
    expect(retirer.indexOf('await prouverMotDePasse(ctx, qui, motDePasse)')).toBeLessThan(retirer.indexOf('socle.retirer_cle_acces'));
    const compte = sansCommentaires(lire('web/public/plateforme/compte.js'));
    expect(compte).toContain("o.appel('POST', `/moi/cles/${encodeURIComponent(String(cle.id))}/retirer`, { motDePasse: $('#cpt-mdp-actuel').value })");
    expect(compte).not.toContain("'DELETE', `/moi/cles/");
  });
});
