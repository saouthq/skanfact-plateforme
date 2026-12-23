// (1.390.393 ; docs/leger.md, « Une page d'avant, un écran d'après ») Ce que la page sait de ses écrans à la demande : le serveur
// y pose l'empreinte entière de chacun, et tous passent par une seule porte (plateforme/version-ecrans.js). Le rechargement, le
// message et le hors-ligne se jouent dans un navigateur : tests/web/version-ecrans-1390-393.test.ts.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran, lireTable } from '../../commun/assemblage.ts';
import { fichiersDesEcrans } from '../../serveur/ecrans.ts';
import { scriptSansCommentaires } from '../../web/alleger.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PUBLIC = path.join(RACINE, 'web/public');
const PAGES = { entreprise: 'v10/index.html', cabinet: 'v10/cabinet/index.html' };
const ecrans = fichiersDesEcrans(PUBLIC);
const pageServie = (page: string) => ecrans.lire(path.join(PUBLIC, page)).contenu.toString('utf8');
const attendus = (page: string) => new Map((/<meta name="skanfact-ecrans" content="([^"]*)">/.exec(pageServie(page))?.[1] ?? '').split(' ').map((x) => x.split(':') as [string, string]));

describe('les écrans à la demande et la version de leur page', () => {
  it('chaque page porte l\'empreinte de tous les écrans qu\'elle peut demander, pas de ceux qu\'elle charge déjà', () => {
    for (const page of Object.values(PAGES)) {
      const m = attendus(page);
      expect(m.size, page).toBeGreaterThan(5);
      for (const [chemin, empreinte] of m) expect(empreinte, `${page} ${chemin}`).toBe(createHash('sha256').update(fs.readFileSync(path.join(PUBLIC, chemin))).digest('base64'));
      expect(m.has('/plateforme/barre.js'), page).toBe(false);
      // La page se lit encore : une seule balise, et ses scripts gardent leur empreinte à eux.
      expect(pageServie(page).match(/name="skanfact-ecrans"/g)).toHaveLength(1);
      expect(pageServie(page)).toMatch(/version-ecrans\.js\?v=[0-9a-f]{16}"/);
    }
    // Une page qui ne nomme pas de dossier (l'espace du client) n'en reçoit rien.
    expect(pageServie('plateforme/ecran-client.html')).not.toContain('skanfact-ecrans');
  });

  it('tous les écrans à la demande passent par la même porte, et chacun vit dans un dossier que sa page nomme', () => {
    const servis = [...Object.keys(lireTable()), ...['v10', 'v10/cabinet', 'plateforme'].flatMap((d) => fs.readdirSync(path.join(PUBLIC, d)).map((n) => `${d}/${n}`))].filter((n) => n.endsWith('.js'));
    const code = (n: string) => scriptSansCommentaires(n, n in lireTable() ? lireEcran(n) : fs.readFileSync(path.join(PUBLIC, n), 'utf8'));
    // Le code des tiers (le dessin des QR, le lecteur de TIFF) ne parle pas à la page : il ne passe pas par elle.
    const seuls = servis.filter((n) => /createElement\('script'\)/.test(code(n)));
    expect([...new Set(seuls)].sort()).toEqual(['plateforme/convertir.js', 'plateforme/qr.js', 'plateforme/version-ecrans.js']);
    const demandes = [['v10/app.js', /chargerScript\('([^']+)'/g], ['v10/app.js', /aLaDemande\('\w+', '([^']+)'/g], ['plateforme/pont.js', /SkanEcrans\.charger\('([^']+)'/g]] as const;
    const vus = demandes.flatMap(([n, motif]) => [...code(n).matchAll(motif)].map((m) => new URL(m[1] ?? '', 'http://x/v10/').pathname));
    expect(vus).toEqual(expect.arrayContaining(['/v10/caisse.js', '/v10/paie.js', '/v10/lecture.js', '/v10/teif.js', '/plateforme/tableur.js', '/plateforme/convertir.js']));
    const dossiers = /<meta name="skanfact-ecrans" content="([^"]*)">/.exec(fs.readFileSync(path.join(PUBLIC, PAGES.entreprise), 'utf8'))?.[1]?.split(' ').map((d) => new URL(d, 'http://x/v10/').pathname) ?? [];
    for (const v of vus) expect(dossiers, v).toContain(v.replace(/[^/]+$/, ''));
  });
});
