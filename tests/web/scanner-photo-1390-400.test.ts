// L'appareil photo à la place de la douchette (1.390.400, dessin validé par Skander le 24/12/2026 ; docs/scannette.md, « Au téléphone »).
// Un téléphone, un doigt, le vrai lecteur et de vrais codes-barres ; seule l'image est de théâtre (outils-camera.ts). Ici l'écran lui-même : la
// première fois, la fiche, un code inconnu, un appareil photo refusé ou coupé. Les pages où il compte : scanner-photo-pages-1390-400.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allumes, attendreLaVisee, INCONNU, lampeAllumee, MAGASIN, montrer, mot, ouvrirAvecCamera, panneau, poser, refuser, ROBINET, VIS } from './outils-camera.ts';
import { IPHONE, monterTelephone, net, type Artisan } from './outils-telephone.ts';

describe('le scanner du téléphone', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  beforeAll(async () => { t = await monterTelephone('scanner-photo'); a = await t.artisan(MAGASIN); }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  it('la première fois, il dit ce qu\'il fait ; puis la fiche de ce qu\'on montre, et ses gestes', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/dashboard', { permis: false, lampe: true });
    await photo('01-accueil');
    const adresse = p.url();
    await p.locator('#b-scanner').tap();
    await p.locator('#scanner-photo[data-etat="premiere"]').waitFor({ timeout: 15_000 });
    await p.waitForTimeout(400);
    await photo('02-premiere');
    expect([await allumes(p), net(await p.locator('.sp-plein').innerText())]).toEqual([0, 'Montre un code-barres, SkanFact le lit Ton téléphone va te demander l\'accès à l\'appareil photo : touche « Autoriser ». SkanFact ne garde et n\'envoie aucune image : il lit seulement le code.']);
    await p.locator('[data-sp-ouvrir]').tap();
    await attendreLaVisee(p);
    await photo('03-visee');
    // La lampe s'allume et s'éteint.
    await p.locator('[data-sp-lampe]').tap();
    await expect.poll(() => lampeAllumee(p)).toBe(true);
    await p.locator('[data-sp-lampe]').tap();
    await expect.poll(() => lampeAllumee(p)).toBe(false);
    // L'article : son prix TTC, son stock, ce qu'on attend, et les deux gestes de l'ordinateur ; le reste sous « ⋯ ».
    await montrer(p, ROBINET, { photo: () => photo('04-fiche') });
    expect(await panneau(p)).toBe('Robinet mélangeur Sanitar 57,999 DT TTC 6191002004517 · Robinetterie En stock 24 unités seuil d\'alerte : 5 Attendu 12 unités BCF-2026-001 Mouvement Facturer');
    await p.locator('[data-sp-plus]').tap();
    await photo('05-gestes');
    await p.locator('[data-sp-plus]').tap();
    // Un autre : sa fiche prend la place, sans rien fermer.
    await montrer(p, VIS, { photo: () => photo('06-seuil') });
    expect(await panneau(p)).toContain('Vis inox 6 × 40, boîte de 100 8,500 DT TTC 6194123700887 · Visserie Sous le seuil En stock 6 unités');
    // Facturer : l'appareil photo se coupe, et la facture naît avec l'article.
    await p.locator('[data-sp-g="sf-facturer"]').tap();
    await p.locator('#ed-tel-ajout').waitFor({ timeout: 15_000 });
    expect([await p.locator('#scanner-photo').count(), await allumes(p)]).toEqual([0, 0]);
    expect(await p.locator('#lines input[data-k=label]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual(['Vis inox 6 × 40, boîte de 100']);
    expect(p.url()).not.toBe(adresse);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un code que rien ne porte : l\'article se crée avec lui, d\'ici ; un code se tape aussi, ses derniers chiffres suffisent', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/dashboard');
    await p.locator('#b-scanner').tap();
    await attendreLaVisee(p);
    await montrer(p, INCONNU, { refus: true, photo: () => photo('07-inconnu') });
    expect(await panneau(p)).toBe(`Aucun article ne porte ce code ${INCONNU} Crée l'article avec ce code, ou donne-le à un article qui n'en a pas encore. Donner ce code… Créer l'article`);
    await p.locator('[data-sp-g="sf-creer"]').tap();
    await p.locator('#cat-code').waitFor({ timeout: 10_000 });
    expect(await p.locator('#cat-code').inputValue()).toBe(INCONNU);
    await photo('08-creer');
    await p.locator('#modal-root .modal [name=label]').tap(); await p.keyboard.type('Flexible 50 cm');
    await p.locator('#modal-root .modal-actions .btn-primary').tap();
    await expect.poll(() => panneau(p).catch(() => ''), { timeout: 10_000 }).toContain('Flexible 50 cm');
    await photo('09-cree');
    // « Taper le code » : quatre chiffres trouvent l'article, et la lecture reprend.
    await p.locator('.sp-photo [data-sp-taper], [data-sp-taper]').first().tap();
    await p.locator('#sp-q').waitFor();
    await p.keyboard.type('4517');
    await photo('10-taper');
    await p.locator('[data-sp-trouve]').first().tap();
    await expect.poll(() => panneau(p), { timeout: 5_000 }).toContain('Robinet mélangeur Sanitar');
    // Un mouvement fait d'ici : la fenêtre se ferme, et la fiche dit le stock d'après.
    await p.waitForTimeout(800);
    await p.locator('[data-sp-g="sf-mouvement"]').tap();
    await p.locator('#adf [name=qty]').waitFor({ timeout: 10_000 });
    await p.locator('#adf [name=qty]').fill('2');
    await p.locator('#modal-root #ok').tap();
    await expect.poll(() => panneau(p).catch(() => ''), { timeout: 10_000 }).toContain('En stock 22 unités');
    await photo('10-mouvement');
    await p.locator('[data-sp-fermer]').first().tap();
    expect([await p.locator('#scanner-photo').count(), await allumes(p)]).toEqual([0, 0]);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('refusé, le chemin pour l\'autoriser et le code à taper ; coupé par un appel, une pause qui reprend', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/dashboard', { ecran: IPHONE });
    await refuser(p, 'NotAllowedError');
    await p.locator('#b-scanner').tap();
    await p.locator('#scanner-photo[data-etat="bloque"]').waitFor({ timeout: 15_000 });
    await photo('11-refuse');
    expect(net(await p.locator('.sp-plein').innerText())).toContain('L\'appareil photo n\'est pas autorisé');
    expect(await p.locator('.sp-bas ol li').count()).toBe(3);
    await p.locator('[data-sp-ouvrir]').tap();
    await expect.poll(async () => net(await p.locator('.sp-plein').innerText())).toContain('Toujours bloqué : refais les trois étapes, puis réessaie.');
    await refuser(p, 'NotFoundError');
    await p.locator('[data-sp-ouvrir]').tap();
    await expect.poll(async () => net(await p.locator('.sp-plein').innerText())).toContain('Cet appareil n\'a pas d\'appareil photo');
    await photo('12-absent');
    await p.locator('[data-sp-fermer]').first().tap();
    // Il est permis ; un appel le coupe.
    await refuser(p, '');
    await p.locator('#b-scanner').tap();
    await attendreLaVisee(p);
    // La boîte reste devant l'appareil : elle est comptée une fois, puis un appel arrive.
    await poser(p, ROBINET);
    await p.locator('#scanner-photo.lu').waitFor({ timeout: 10_000 });
    await p.evaluate(() => { const v = document.querySelector('#scanner-photo video') as HTMLVideoElement; (v.srcObject as MediaStream).getVideoTracks()[0]?.dispatchEvent(new Event('ended')); });
    await p.locator('#scanner-photo[data-etat="pause"]').waitFor({ timeout: 5_000 });
    await photo('13-pause');
    expect([await allumes(p), await panneau(p)]).toEqual([0, expect.stringContaining('En pause. Rien n\'est perdu.')]);
    // Reprendre ne la recompte pas, et le panneau redit l'article. Deux touchers n'allument qu'un appareil photo.
    // L'écran n'écoute pas un doigt posé dans la demi-seconde qui suit une lecture : personne ne vise un bouton aussi vite.
    await p.waitForTimeout(600);
    await p.locator('[data-sp-ouvrir]').dblclick();
    await attendreLaVisee(p);
    await expect.poll(() => panneau(p), { timeout: 5_000 }).toContain('Robinet mélangeur Sanitar');
    await p.waitForTimeout(1_500);
    expect([await p.locator('#scanner-photo.lu').count(), await allumes(p)]).toEqual([0, 1]);
    await poser(p, null); await p.waitForTimeout(1_300);
    // Le même article resté devant ne se relit pas : l'écran dit quoi faire.
    await poser(p, ROBINET);
    await p.locator('#scanner-photo.lu').waitFor({ timeout: 8_000 });
    await expect.poll(() => mot(p), { timeout: 10_000 }).toBe('Encore le même ? Éloigne-le, puis remontre-le');
    await photo('14-meme');
    // Changer de page coupe tout.
    await p.evaluate(() => { location.hash = '#/clients'; });
    await expect.poll(() => p.locator('#scanner-photo').count()).toBe(0);
    expect(await allumes(p)).toBe(0);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);
});
