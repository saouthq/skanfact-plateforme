// « Droit de timbre payé sur déclaration » à l'écran (1.390.392, docs/facture-details.md) : une société le lit sous la ligne du
// timbre dans l'aperçu, le PDF du serveur et l'espace de son client, sur une facture déjà émise aussi ; ce qui est scellé ne
// bouge pas, et la page garde sa mise en page.

import { describe, expect, it } from 'vitest';
import { pdfTelecharge } from '../pdf-telecharge.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const MENTION = 'Droit de timbre payé sur déclaration';

describe('1.390.392 : la mention du timbre, à l\'écran', () => {
  const a = atelier('timbre-declare-1390-392');
  const olive: Obj = { id: 'c-olive', name: 'Olive & Co', matricule: '1472583B/A/M/000', address: '3 rue de Marseille', city: 'Tunis', email: 'compta@exemple.tn' };
  const piece = (id: string, plus: Obj): Obj => ({ id, type: 'facture', number: '', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c-olive', subject: 'Site vitrine',
    lines: [{ label: 'Site vitrine', description: '', qty: 1, unit: '', unitPrice: 1000, vatRate: 19 }], discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [], ...plus });

  it('la forme dite et l\'autorisation tapée, la facture déjà émise les porte partout ; son empreinte et son fichier El Fatoora ne bougent pas', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, emettre } = await a.entreprise(jeton, { societe: { name: 'Studio Kairos', formeJuridique: 'physique', efacture: true }, objets: [['clients', olive], ['documents', piece('f1', {})],
      ['documents', piece('d1', { type: 'devis', number: 'DEV-2026-001', status: 'envoyé' })]] });
    await emettre('f1', '1191.000');
    // (Y28) Émise avant cette version : elle n'a pas l'identité du jour de son émission, et lit la forme juridique du jour.
    await a.admin.query(`update socle.dossier_v10 set contenu = contenu - 'identite' where entreprise = $1 and cle = 'f1'`, [ent]);
    const scelle = async () => ({
      piece: (await a.admin.query('select to_jsonb(p) p from ventes.piece p where entreprise = $1 and ref_v10 = $2', [ent, 'f1'])).rows[0]?.p,
      teif: (await a.api('GET', `/entreprises/${ent}/dossier-v10/f1/teif`, jeton)).corps,
    });
    const avant = await scelle();
    expect(String(avant.piece?.empreinte)).toMatch(/^[0-9a-f]{64}$/);
    expect(String(avant.teif.xml)).toContain('<');

    // En nom propre : ni le champ, ni la mention.
    const { p, aller, photo, erreurs } = await a.ouvrir(jeton, ent, '#/doc/f1', { acceptDownloads: true });
    const feuille = async () => net(await p.frameLocator('#preview').locator('body').innerText().catch(() => ''));
    await expect.poll(feuille, { timeout: 20_000 }).toContain('Timbre fiscal 1,000');
    expect(await feuille()).not.toContain(MENTION);
    await aller('#/parametres/regles');
    const champ = p.locator('#z-timbre-declare');
    await p.locator('#pf [name=stampFee]').waitFor({ timeout: 20_000 });
    expect(await champ.isVisible()).toBe(false);
    // « Une société » : le champ paraît, l'autorisation se tape, tout s'enregistre.
    await p.locator('#set-tabs [data-tab="entreprise"]').click();
    await p.locator('#z-forme label', { hasText: 'Société' }).click();
    await p.locator('#set-tabs [data-tab="regles"]').click();
    await champ.waitFor({ timeout: 10_000 });
    await champ.locator('input').fill('1234 du 12/03/2024');
    await photo('reglage');
    await p.locator('#save-bar').getByRole('button', { name: 'Enregistrer', exact: true }).click();
    const phrase = `Timbre fiscal ${MENTION}, autorisation n° 1234 du 12/03/2024 1,000`;
    await aller('#/doc/f1');
    await expect.poll(feuille, { timeout: 20_000 }).toContain(phrase);
    await photo('facture-emise');
    const pdf = await pdfTelecharge(p, async () => {
      await p.locator('#pdf').click();
      await p.getByRole('button', { name: 'Exporter quand même' }).click({ timeout: 4_000 }).catch(() => undefined);
    });
    expect([pdf.pages, pdf.texte.includes(MENTION), pdf.texte.includes('autorisation n° 1234 du 12/03/2024')]).toEqual([1, true, true]);
    // Un devis n'en parle pas.
    await aller('#/doc/d1');
    await expect.poll(feuille, { timeout: 20_000 }).toContain('DEV-2026-001');
    expect(await feuille()).not.toContain(MENTION);

    // Chez son client, la même feuille.
    const lien = (await a.api('POST', `/entreprises/${ent}/espace/liens`, jeton, { client: 'c-olive', piece: 'f1' })).corps.adresse;
    const v = await a.visiteur();
    await v.goto(`${a.adresse()}${String(lien)}`);
    await expect.poll(async () => net(await v.frameLocator('iframe').first().locator('body').innerText().catch(() => '')), { timeout: 20_000 }).toContain(phrase);

    expect(await scelle()).toEqual(avant);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('la mention ne déplace rien : la case de signature reste à sa place, et aucune facture ne gagne de page', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent } = await a.entreprise(jeton);
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/factures');
    const mesures = await p.evaluate(async () => {
      type Coeur = { documentHtml: (d: unknown, c: unknown, s: unknown, o: unknown) => string; fitToPage: (d: Document) => void; paginate: (d: Document) => void };
      const C = (window as unknown as { SkanCore: Coeur }).SkanCore;
      const client = { name: 'Olive & Co', matricule: '1472583B/A/M/000', address: '3 rue de Marseille, 1000 Tunis' };
      const cadre = document.createElement('iframe');
      cadre.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:1300px;opacity:0';
      document.body.appendChild(cadre);
      const mesurer = async (formeJuridique: string, lignes: number, plus: Record<string, unknown>) => {
        const societe = { name: 'Studio Kairos', formeJuridique, matricule: '1234567A/A/M/000', address: '12 rue du Lac, Tunis', currency: 'DT', stampFee: 1, bank: 'BIAT', rib: '08001000000001234538', paymentTerms: 'Paiement par virement.', ...plus };
        const doc = { type: 'facture', number: 'FAC-2026-001', status: 'envoyée', date: '2026-12-01', dueDate: '2026-12-31', currency: 'DT', regimeTva: 'reel', applyStamp: true, stampFee: 1, withholdingRate: 0, discountRate: 0, calcul: 2, lang: plus.lang ?? 'fr',
          lines: Array.from({ length: lignes }, (_, i) => ({ label: `Ligne ${i + 1}`, description: '', qty: 1, unit: '', unitPrice: 100, vatRate: 19 })) };
        await new Promise((ok) => { cadre.onload = ok; cadre.srcdoc = C.documentHtml(doc, client, societe, {}); });
        const d = cadre.contentDocument as Document;
        const mention = d.querySelector('.declare'), feuille = d.querySelector('.page') as HTMLElement;
        // Avant la mise en pages : la place de la signature, dans les trois serrages ; après : le nombre de feuilles.
        const bas = ['', 'compact', 'compact dense'].map((serre) => {
          feuille.classList.remove('compact', 'dense'); if (serre) feuille.classList.add(...serre.split(' '));
          return (d.querySelector('.sign') as HTMLElement).getBoundingClientRect().top;
        });
        feuille.classList.remove('compact', 'dense');
        const large = mention ? mention.getBoundingClientRect().height : 0;
        // Ce que la mention dépasse à droite de la carte du total (son texte peut passer sous le montant du timbre).
        let deborde = 0;
        if (mention) { const r = d.createRange(); r.selectNodeContents(mention); deborde = r.getBoundingClientRect().right - (d.querySelector('.card') as HTMLElement).getBoundingClientRect().right; }
        C.fitToPage(d); C.paginate(d);
        return { bas, large, deborde, pages: d.querySelectorAll('.page').length };
      };
      const vus: { cas: string; ecart: number; hauteur: number; deborde: number; pages: number[] }[] = [];
      const loin = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - (b[i] ?? 0))));
      for (const [nom, plus] of [['moderne', {}], ['classique', { modeleFacture: 'classique', policeFacture: 'elegante' }], ['sobre', { modeleFacture: 'sobre', policeFacture: 'bureau' }], ['anglais', { lang: 'en' }]] as [string, Record<string, unknown>][]) {
        for (let n = 1; n <= 40; n += nom === 'moderne' ? 1 : 5) {
          const sans = await mesurer('physique', n, plus), avec = await mesurer('morale', n, plus);
          vus.push({ cas: `${nom} ${n}`, ecart: loin(avec.bas, sans.bas), hauteur: avec.large, deborde: avec.deborde, pages: [sans.pages, avec.pages] });
          // (1.390.396) Avec le numéro de son autorisation, le plus long que le réglage accepte (quarante signes).
          const numero = await mesurer('morale', n, { ...plus, autorisationTimbre: '1234567/2024 du 12/03/2024, Tunis Ville' });
          vus.push({ cas: `${nom} ${n}, autorisée`, ecart: loin(numero.bas, sans.bas), hauteur: numero.large / 2, deborde: numero.deborde, pages: [sans.pages, numero.pages] });
        }
      }
      cadre.remove();
      return vus;
    });
    expect(mesures).toHaveLength(128);
    // Elle est bien là, sur une ligne (2,4 mm : 9 pixels), une de plus pour l'autorisation ; la suite ne descend pas d'un demi-pixel.
    expect(mesures.filter((m) => !(m.hauteur > 8 && m.hauteur < 10))).toEqual([]);
    expect(mesures.filter((m) => m.deborde > 0)).toEqual([]);
    expect(mesures.filter((m) => m.ecart > 0.5)).toEqual([]);
    expect(mesures.filter((m) => m.pages[0] !== m.pages[1])).toEqual([]);
    expect(new Set(mesures.map((m) => m.pages[0])).size).toBeGreaterThan(1);   // des factures d'une page, et de plusieurs
    expect(erreurs).toEqual([]);
  }, 180_000);
});
