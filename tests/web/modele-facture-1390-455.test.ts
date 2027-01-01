// Réglages › Modèle de facture (1.390.455, remarques de Skander du 27/12/2026, sur sa tablette) : « cachet ou signature, ou bien
// les deux ? » et « l'interrupteur Remise ne change rien sur l'aperçu à droite ». Le cachet et la signature ont chacun leur place ;
// une photo prise au téléphone se réduit et perd son papier ; et chaque choix de la page se voit sur l'aperçu.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const a = atelier('modele-facture-1390-455');
const SOCIETE = { footer: 'Studio Kairos, Tunis', tagline: 'Aménagement et mobilier' };

// Une photo de 7 millions de points, comme en fait un téléphone : du papier plus sombre d'un côté (l'ombre de la main), son
// grain, et l'encre. `cachet` : un tampon violet ; sinon une signature au stylo bleu.
const photographier = async (p: Page, cachet: boolean) => Buffer.from(await p.evaluate((tampon) => {
  const c = document.createElement('canvas'); c.width = 3000; c.height = 2300;
  const x = c.getContext('2d') as CanvasRenderingContext2D, g = x.createLinearGradient(0, 0, 3000, 2300);
  g.addColorStop(0, '#efe9dc'); g.addColorStop(1, '#9d988e');
  x.fillStyle = g; x.fillRect(0, 0, 3000, 2300);
  if (tampon) {
    x.strokeStyle = x.fillStyle = '#5b4bb5'; x.lineWidth = 16; x.strokeRect(900, 800, 1300, 620);
    x.font = 'bold 150px sans-serif'; x.textAlign = 'center'; x.fillText('STUDIO KAIROS', 1550, 1060, 1200);
    x.font = '110px sans-serif'; x.fillText('12 rue du Lac, Tunis', 1550, 1270, 1200);
  } else {
    x.strokeStyle = '#1f3f9a'; x.lineWidth = 15; x.lineCap = 'round'; x.beginPath(); x.moveTo(700, 1300);
    x.bezierCurveTo(900, 500, 1150, 700, 1000, 1350); x.bezierCurveTo(1100, 900, 1400, 900, 1350, 1300);
    x.bezierCurveTo(1500, 1000, 1700, 1000, 1700, 1280); x.bezierCurveTo(1900, 900, 2100, 1300, 2500, 1000); x.stroke();
    x.beginPath(); x.moveTo(750, 1500); x.lineTo(2300, 1430); x.stroke();
  }
  const d = x.getImageData(0, 0, 3000, 2300); let n = 7;
  for (let i = 0; i < d.data.length; i += 4) { n = (n * 1103515245 + 12345) % 2147483648; const b = (n / 2147483648 - 0.5) * 16; for (let k = 0; k < 3; k++) d.data[i + k] = (d.data[i + k] ?? 0) + b; }
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/jpeg', 0.93).split(',')[1] ?? '';
}, cachet), 'base64');

const choisir = async (p: Page, bouton: string, name: string, buffer: Buffer, mimeType = 'image/jpeg') => {
  const [f] = await Promise.all([p.waitForEvent('filechooser'), p.locator(bouton).click()]);
  await f.setFiles({ name, mimeType, buffer });
};
// La feuille de l'aperçu, une fois posée : ce qu'elle dit, et la case du bas.
const feuille = (p: Page) => p.evaluate(() => {
  const d = (document.querySelector('#rg-apercu') as HTMLIFrameElement).contentDocument as Document;
  const s = [...d.querySelectorAll('.sign .s')].pop() as HTMLElement | undefined, r = (e: Element) => e.getBoundingClientRect();
  const images = s ? [...s.querySelectorAll('img')] : [], textes: DOMRect[] = [];
  for (const n of s ? s.querySelectorAll('.k, small') : []) { const g = d.createRange(); g.selectNodeContents(n); const b = g.getBoundingClientRect(); textes.push(new DOMRect(b.x, b.y, Math.min(b.right, r(n).right) - b.x, b.height)); }
  return { texte: d.body.innerText, html: d.documentElement.outerHTML, images: images.length, dedans: !!s && images.every((i) => r(i).width > 8 && r(i).left > r(s).left && r(i).right <= r(s).right + 1 && r(i).top >= r(s).top - 1 && r(i).bottom <= r(s).bottom + 1),
    superposees: images.length === 2 && images.every((i, k) => { const u = images[k ? 0 : 1] as Element, m = (e: Element) => [(r(e).left + r(e).right) / 2, (r(e).top + r(e).bottom) / 2] as const; return Math.abs(m(i)[0] - m(u)[0]) < r(i).width / 4 && Math.abs(m(i)[1] - m(u)[1]) < r(i).height / 3; }),
    // La hauteur du cachet, en millimètres de papier (la feuille fait 210 de large).
    hautMm: images[0] ? r(images[0]).height / r(d.querySelector('.page') as Element).width * 210 : 0,
    separees: images.every((i, k) => { const apres = images[k + 1]; return !apres || r(i).right <= r(apres).left + 0.5; }),
    lisible: !images.some((i) => textes.some((t) => t.right > r(i).left + 0.5 && t.bottom > r(i).top + 0.5 && t.top < r(i).bottom - 0.5)), caseDansLaPage: !!s && r(s).left >= r(d.querySelector('.inner') as Element).left && r(s).right < r(d.querySelector('.page') as Element).right, entete: r(d.querySelector('.hero') as Element).width / r(d.querySelector('.page') as Element).width };
});
// Une image posée, lue point par point : la part de papier effacée, et la couleur moyenne de l'encre.
const encre = (p: Page, vue: string) => p.locator(`${vue} img`).evaluate(async (i: HTMLImageElement) => {
  await i.decode();
  const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
  const x = c.getContext('2d') as CanvasRenderingContext2D; x.drawImage(i, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data, m = [0, 0, 0]; let vides = 0, pleins = 0;
  for (let k = 0; k < d.length; k += 4) { if ((d[k + 3] ?? 0) < 10) vides++; else if ((d[k + 3] ?? 0) > 200) { pleins++; for (let j = 0; j < 3; j++) m[j] = (m[j] ?? 0) + (d[k + j] ?? 0); } }
  return { cote: Math.max(c.width, c.height), poids: i.src.length, vides: vides / (d.length / 4), rouge: (m[0] ?? 0) / pleins, bleu: (m[2] ?? 0) / pleins, rapport: c.width / c.height };
});

describe('le modèle de facture se voit en entier sur l\'aperçu (1.390.455)', () => {
  it('le cachet, la signature ou les deux : une photo de téléphone se réduit, perd son papier, et se pose dans la case du bas', async () => {
    const moi = await a.personne('gerante'), e = await a.entreprise(moi.jeton, { societe: SOCIETE });
    const { p, erreurs, photo } = await a.ouvrir(moi.jeton, e.ent, '#/parametres/modele', { viewport: { width: 1280, height: 800 } });
    await expect.poll(async () => (await feuille(p)).texte, { timeout: 15_000 }).toContain('CACHET ET SIGNATURE');
    expect(net(await p.locator('#p-cachet').innerText())).toMatch(/Cachet et signature.*L'un, l'autre ou les deux.*Pas encore de cachet.*Pas encore de signature/);
    const signature = await photographier(p, false), cachet = await photographier(p, true);
    // Ce qu'un téléphone donne : plus d'un méga, refusé jusqu'ici.
    expect(Math.min(signature.length, cachet.length)).toBeGreaterThan(1024 * 1024);

    await choisir(p, '#rg-signature', 'IMG_1.jpg', signature);
    await expect.poll(async () => net(await p.locator('#rg-signature-dit').innerText()), { timeout: 20_000 }).toBe('Ta signature est posée');
    await expect.poll(async () => (await feuille(p)).images, { timeout: 10_000 }).toBe(1);
    const s = await encre(p, '#rg-signature-vue');
    expect(s.poids).toBeLessThan(280_000);
    expect(s.cote).toBeLessThanOrEqual(900);
    expect(s.vides).toBeGreaterThan(0.7);
    // Du bleu, pas du gris ; et ses bords vides sont partis : la signature est large.
    expect(s.bleu - s.rouge).toBeGreaterThan(60);
    expect(s.rapport).toBeGreaterThan(1.7);
    expect(net(await p.locator('#rg-cachet-dit').innerText())).toBe('Pas encore de cachet');
    expect(await feuille(p)).toMatchObject({ images: 1, dedans: true, lisible: true });
    await p.locator('#p-cachet').scrollIntoViewIfNeeded();
    await photo('signature');

    await choisir(p, '#rg-cachet', 'IMG_2.jpg', cachet);
    await expect.poll(async () => (await feuille(p)).images, { timeout: 20_000 }).toBe(2);
    // Comme à la main : la signature sur le cachet, qui s'imprime assez grand pour se lire.
    const poses = await feuille(p);
    expect(poses).toMatchObject({ dedans: true, superposees: true, separees: false, lisible: true, caseDansLaPage: true });
    expect(poses.hautMm).toBeGreaterThan(17);
    // Le reste de la page ne bouge pas : son en-tête garde toute la largeur.
    expect(poses.entete).toBeGreaterThan(0.99);
    expect((await encre(p, '#rg-cachet-vue')).vides).toBeGreaterThan(0.4);
    await p.locator('#rg-apercu').evaluate((f) => f.scrollIntoView({ block: 'end' }));
    await photo('les-deux');
    // Le choix est sous les deux images, dessiné avec elles.
    const choix = p.locator('#rg-poses');
    expect(net(await choix.innerText())).toMatch(/Signature sur le cachet.*Côte à côte/);
    expect(await choix.locator('input:checked').inputValue()).toBe('dessus');
    expect(await choix.locator('img').evaluateAll((l) => l.map((i) => (i as HTMLImageElement).naturalWidth > 100))).toEqual([true, true, true, true]);
    await choix.locator('label', { hasText: 'Côte à côte' }).click();
    await expect.poll(async () => (await feuille(p)).separees, { timeout: 10_000 }).toBe(true);
    expect(await feuille(p)).toMatchObject({ images: 2, dedans: true, superposees: false, lisible: true, caseDansLaPage: true });
    await choix.scrollIntoViewIfNeeded();
    await photo('cote-a-cote');
    // Sur un devis aussi, à côté de la case du client.
    await p.locator('[data-rg-type="devis"]').click();
    await expect.poll(async () => (await feuille(p)).texte, { timeout: 10_000 }).toContain('BON POUR ACCORD');
    expect(await feuille(p)).toMatchObject({ images: 2, dedans: true, separees: true, lisible: true, caseDansLaPage: true });
    await choix.locator('label', { hasText: 'Signature sur le cachet' }).click();
    await expect.poll(async () => (await feuille(p)).superposees, { timeout: 10_000 }).toBe(true);
    expect(await feuille(p)).toMatchObject({ images: 2, dedans: true, lisible: true, caseDansLaPage: true });
    await photo('devis');

    // Les deux s'enregistrent (la fiche part d'un seul morceau), et se retirent chacun de leur côté.
    await choix.locator('label', { hasText: 'Côte à côte' }).click();
    await p.locator('#save').click();
    await expect.poll(async () => { const c = (await e.objet('_racine', 'company') as Obj).contenu as Obj; return [c.stampImage, c.signatureImage, c.poseCachet].map((x) => String(x || '').slice(0, 22)); }, { timeout: 10_000 }).toEqual(['data:image/png;base64,', 'data:image/png;base64,', 'cote']);
    await p.locator('#rg-cachet-rm').click();
    // Il n'y a plus rien à poser ensemble : le choix s'en va avec.
    expect(await choix.isVisible()).toBe(false);
    expect(net(await p.locator('#rg-cachet-dit').innerText())).toBe('Pas encore de cachet');
    await expect.poll(async () => (await feuille(p)).images, { timeout: 10_000 }).toBe(1);
    expect(net(await p.locator('#rg-signature-dit').innerText())).toBe('Ta signature est posée');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un logo posé avant, lourd de 600 Ko, s\'allège quand on ajoute un cachet : la fiche part et s\'enregistre', async () => {
    // Un BMP sans compression : 500 x 400 points, 600 Ko, 800 000 caractères dans la fiche (le serveur en refuse plus d'un million).
    const bmp = Buffer.alloc(54 + 600_000, 0x66); bmp.fill(0, 0, 54); bmp.write('BM'); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10);
    bmp.writeUInt32LE(40, 14); bmp.writeInt32LE(500, 18); bmp.writeInt32LE(400, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
    const logo = `data:image/bmp;base64,${bmp.toString('base64')}`;
    const moi = await a.personne('gerante'), e = await a.entreprise(moi.jeton, { societe: { ...SOCIETE, logo } });
    const { p, erreurs } = await a.ouvrir(moi.jeton, e.ent, '#/parametres/modele', { viewport: { width: 1280, height: 800 } });
    await expect.poll(async () => (await feuille(p)).texte, { timeout: 15_000 }).toContain('CACHET ET SIGNATURE');
    expect(await p.locator('#pf input[name="logo"]').inputValue()).toBe(logo);
    // Un cachet détouré, dense : 195 Ko, il part tel quel (il se réduit à 200 Ko au plus).
    const cachet = Buffer.from(await p.evaluate(() => {
      const c = document.createElement('canvas'); c.width = c.height = 240; const x = c.getContext('2d') as CanvasRenderingContext2D, d = x.createImageData(240, 240); let n = 7;
      for (let i = 0; i < d.data.length; i++) { n = (n * 48271) % 2147483647; d.data[i] = i % 4 === 3 ? 200 : (n >> 8) & 255; }
      x.putImageData(d, 0, 0); return c.toDataURL('image/png').split(',')[1] ?? '';
    }), 'base64');
    expect(cachet.length).toBeGreaterThan(190_000);
    await choisir(p, '#rg-cachet', 'cachet.png', cachet, 'image/png');
    await expect.poll(async () => (await p.locator('#pf input[name="logo"]').inputValue()).length, { timeout: 20_000 }).toBeLessThan(280_000);
    expect(net(await p.locator('#rg-logo-dit').innerText())).toBe('Ton logo est posé');
    await p.locator('#save').click();
    await expect.poll(async () => { const c = (await e.objet('_racine', 'company') as Obj).contenu as Obj; return [String(c.logo).slice(0, 5), String(c.logo).length < 280_000, String(c.stampImage).slice(0, 10)]; }, { timeout: 10_000 }).toEqual(['data:', true, 'data:image']);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('un cachet posé ne coûte jamais une page, et tient dans sa case à toutes les longueurs de facture', async () => {
    const moi = await a.personne('gerante'), e = await a.entreprise(moi.jeton, { societe: SOCIETE });
    const { p, erreurs } = await a.ouvrir(moi.jeton, e.ent, '#/parametres/modele', { viewport: { width: 1280, height: 800 } });
    await expect.poll(async () => (await feuille(p)).texte, { timeout: 15_000 }).toContain('CACHET ET SIGNATURE');
    const vus = await p.evaluate(async () => {
      type Co = Record<string, unknown>;
      const C = (window as unknown as { SkanCore: { documentHtml: (d: unknown, c: unknown, co: Co, o: unknown) => string; mettreEnPage: (d: Document) => { pages: number } } }).SkanCore;
      const image = (l: number, h: number) => { const c = document.createElement('canvas'); c.width = l; c.height = h; (c.getContext('2d') as CanvasRenderingContext2D).fillRect(0, 0, l, h); return c.toDataURL(); };
      const rond = image(300, 300), large = image(600, 200);
      const f = document.createElement('iframe'); f.style.cssText = 'position:absolute;left:0;top:0;width:900px;height:1200px'; document.body.append(f);
      const page = async (n: number, co: Co) => {
        const lines = Array.from({ length: n }, (_, i) => ({ designation: `Article numéro ${i + 1}`, qty: 1, unit: 'u', unitPrice: 10, vatRate: 19 }));
        const html = C.documentHtml({ type: 'facture', number: 'FAC-2026-001', date: '2026-12-27', dueDate: '2027-01-26', currency: 'DT', status: 'envoyée', lines }, { name: 'Amel Ben Salah' }, { name: 'Studio Kairos', currency: 'DT', stampFee: 1, taxRegime: 'reel', ...co }, {});
        await new Promise((r) => { f.onload = r; f.srcdoc = html; });
        const d = f.contentDocument as Document, images = async () => { for (let k = 0; k < 400 && [...d.images].some((i) => !i.complete || !i.naturalWidth); k++) await new Promise((r) => setTimeout(r, 25)); };
        await d.fonts.ready; await images();
        const { pages } = C.mettreEnPage(d);
        await images();   // les pages sont recomposées : sur une machine chargée, leurs images se chargent une seconde fois
        const s = [...d.querySelectorAll('.sign .s')].pop() as Element, b = (x: Element) => x.getBoundingClientRect();
        const pg = s.closest('.page') as Element, pied = pg.querySelector('.footer') as Element;
        return { pages, tient: [...s.querySelectorAll('img')].every((i) => b(i).width > 8 && b(i).left > b(s).left && b(i).right <= b(s).right + 1 && b(i).top >= b(s).top - 1 && b(i).bottom <= b(s).bottom + 1), sousLePied: b(s).bottom > b(pied).top + 1, grand: pg.classList.contains('pose-large') };
      };
      const out = [];
      for (let n = 1; n <= 34; n++) {
        const nu = await page(n, {});
        for (const [nom, co] of Object.entries({ rond: { stampImage: rond }, dessus: { stampImage: rond, signatureImage: large }, cote: { stampImage: large, signatureImage: large, poseCachet: 'cote' } })) out.push({ n, nom, dePlus: (await page(n, co)).pages - nu.pages, ...await page(n, co) });
      }
      f.remove();
      return out;
    });
    expect(vus.filter((x) => x.dePlus !== 0 || !x.tient || x.sousLePied)).toEqual([]);
    // Les données discriminent : une et deux pages, avec la place et sans.
    expect([...new Set(vus.map((x) => x.pages))].sort()).toEqual([1, 2]);
    expect(new Set(vus.map((x) => x.grand)).size).toBe(2);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('l\'interrupteur Remise change l\'aperçu : la colonne, ou la remise écrite sous la désignation', async () => {
    const moi = await a.personne('gerante'), e = await a.entreprise(moi.jeton, { societe: SOCIETE });
    const { p, erreurs, photo } = await a.ouvrir(moi.jeton, e.ent, '#/parametres/modele', { viewport: { width: 1280, height: 800 } });
    const dit = async () => net((await feuille(p)).texte);
    // Le net à payer ne bouge pas : la remise change de place, elle ne disparaît pas.
    const net_ = async () => /NET À PAYER ([\d ]+,\d{3})/.exec(await dit())?.[1] ?? '';
    await expect.poll(dit, { timeout: 15_000 }).toMatch(/PRIX UNIT\. HT REMISE TVA/);
    expect(await dit()).toContain(' 10% ');
    const total = await net_();
    expect(total).toMatch(/^\d/);
    const sw = p.locator('[data-rg-colonne="remise"]');
    await sw.scrollIntoViewIfNeeded();
    // Ce que l'interrupteur fait se lit avant de le toucher.
    expect(net(await p.locator('#p-colonnes').innerText())).toContain('dans l\'aperçu : 10 % sur la première');
    await photo('remise-colonne');
    await sw.click();
    await expect.poll(dit, { timeout: 10_000 }).toMatch(/Remise 10 ?%/);
    expect(await dit()).toMatch(/PRIX UNIT\. HT TVA/);
    expect(await net_()).toBe(total);
    await photo('remise-dessous');
    await sw.click();
    await expect.poll(dit, { timeout: 10_000 }).toMatch(/PRIX UNIT\. HT REMISE TVA/);
    // L'exemple n'écrit rien chez elle : aucune pièce, et rien à enregistrer une fois l'interrupteur revenu.
    expect((await e.lire()).filter((x) => x.collection === 'documents')).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('chaque choix de la page se voit sur l\'aperçu, et l\'aperçu montre la pièce qui porte le texte qu\'on écrit', async () => {
    const moi = await a.personne('gerante'), e = await a.entreprise(moi.jeton, { societe: SOCIETE });
    const { p, erreurs } = await a.ouvrir(moi.jeton, e.ent, '#/parametres/modele', { viewport: { width: 1280, height: 800 } });
    // La feuille sans son échelle : la largeur de la colonne n'est pas un choix.
    const vue = async () => (await feuille(p)).html.replace(/zoom: ?[\d.]+/g, '').replace(/ style="[^"]*"/, '');
    await expect.poll(async () => (await feuille(p)).texte, { timeout: 15_000 }).toContain('NET À PAYER');
    const muets: string[] = [];
    const change = async (nom: string, geste: () => Promise<unknown>) => {
      const avant = await vue();
      await geste();
      const fin = Date.now() + 4000;
      while (Date.now() < fin && await vue() === avant) await p.waitForTimeout(60);
      if (await vue() === avant) muets.push(nom);
    };
    const nombre = (s: string) => p.locator(s).count();
    for (const champ of ['modeleFacture', 'policeFacture']) {
      const tous = p.locator(`[data-rg-champ="${champ}"][aria-checked="false"]`), n = await tous.count();
      expect(n, champ).toBeGreaterThan(1);
      for (const v of await tous.evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.v ?? ''))) await change(`${champ} ${v}`, () => p.locator(`[data-rg-champ="${champ}"][data-v="${v}"]`).click());
    }
    await change('couleur', () => p.locator('[data-rg-teinte="accentColor"][aria-checked="false"]').first().click());
    await p.locator('#rg-encre > summary').click();
    await change('couleur du texte', () => p.locator('[data-rg-teinte="primaryColor"][aria-checked="false"]').first().click());
    // Un petit logo dessiné (SVG) : pris tel quel, son dessin reste net à toutes les tailles.
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40" fill="#0b6"/></svg>';
    await change('logo', () => choisir(p, '#rg-logo', 'logo.svg', Buffer.from(svg), 'image/svg+xml'));
    expect(await p.locator('input[name="logo"]').inputValue()).toMatch(/^data:image\/svg\+xml/);
    for (const v of ['centre', 'droite']) await change(`logo ${v}`, () => p.locator(`label:has(input[name="logoPosition"][value="${v}"])`).click());
    await change('le logo porte le nom', () => p.locator('input[name="logoPorteNom"]').click());
    await change('remise', () => p.locator('[data-rg-colonne="remise"]').click());

    // Les textes : ce qu'on écrit est sur la feuille, qui passe d'elle-même à la bonne pièce et à la bonne langue.
    const ecrire = async (nom: string, texte: string, titre: string) => {
      await p.locator(`#pf [name="${nom}"]`).fill(texte);
      await expect.poll(async () => net((await feuille(p)).texte), { timeout: 6000, message: nom }).toContain(texte);
      expect(await p.locator('#rg-apercu-t').innerText(), nom).toBe(titre);
    };
    const FACTURE = 'Aperçu de ta prochaine facture', DEVIS = 'Aperçu de ton prochain devis';
    await ecrire('tagline', 'Bois et lumière', FACTURE);
    await ecrire('quoteTerms', 'Devis gratuit, sans engagement.', DEVIS);
    expect(await p.locator('[data-rg-type="devis"]').getAttribute('aria-pressed')).toBe('true');
    // Le pied s'imprime sur les deux : la pièce montrée reste.
    await ecrire('footer', 'Ouvert du lundi au samedi', DEVIS);
    await ecrire('paymentTerms', 'Trente jours, par virement.', FACTURE);
    await p.locator('[data-rg-etrangers]').click();
    expect(await nombre('#rg-textes-en:not([hidden])')).toBe(1);
    await ecrire('taglineEn', 'Wood and light', `${FACTURE}, en anglais`);
    await ecrire('quoteTermsEn', 'Free quote, no commitment.', `${DEVIS}, en anglais`);
    await ecrire('footerEn', 'Open Monday to Saturday', `${DEVIS}, en anglais`);
    await ecrire('paymentTermsEn', 'Thirty days, bank transfer.', `${FACTURE}, en anglais`);
    // La langue des nouvelles pièces reste celle qu'on a choisie : regarder la pièce en anglais ne la change pas.
    expect(await p.locator('input[name="defaultLang"]:checked').inputValue()).toBe('fr');
    await ecrire('paymentTerms', 'Trente jours, par virement bancaire.', FACTURE);
    for (const l of ['en', 'fr']) await change(`langue ${l}`, () => p.locator(`label:has(input[name="defaultLang"][value="${l}"])`).click());
    expect(muets).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 150_000);
});
