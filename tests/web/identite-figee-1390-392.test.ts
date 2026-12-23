// Une facture émise se relit telle qu'elle est partie (1.390.392, Y28 ; docs/facture-details.md), par les quatre chemins : le PDF,
// l'aperçu que l'e-mail emporte, l'espace du client, et le lien que le comptable reçoit. Le client change de nom et déménage,
// l'entreprise change de téléphone, de slogan et de banque : la même facture, le même texte. Un devis, lui, suit les fiches.

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pdfTelecharge } from '../pdf-telecharge.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.392 : l\'identité d\'une pièce émise, à l\'écran', () => {
  const a = atelier('identite-figee-1390-392');
  const lunara: Obj = { id: 'c-lun', name: 'Lunara Café', matricule: '7654321B/A/M/000', contact: 'Selma Haddad', email: 'selma@exemple.tn', phone: '98 111 222', address: 'Torstraße 1\n10119 Berlin\nGermany', city: '10119 Berlin, Germany' };
  // Le mois fini : le lien du comptable porte ce mois-là.
  const fini = `${new Date(Date.UTC(Number(jourDe(0).slice(0, 4)), Number(jourDe(0).slice(5, 7)) - 2, 10)).toISOString().slice(0, 7)}`;
  const piece = (id: string, plus: Obj): Obj => ({ id, type: 'facture', number: '', status: 'brouillon', date: `${fini}-10`, dueDate: `${fini}-28`, clientId: 'c-lun', subject: 'Site vitrine',
    lines: [{ label: 'Site vitrine', description: '', qty: 1, unit: '', unitPrice: 1000, vatRate: 19 }], discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [], ...plus });

  it('le PDF, l\'aperçu, l\'espace du client et le lien du comptable redisent la même facture, au texte près', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, emettre, changer } = await a.entreprise(jeton, { societe: { name: 'Studio Kairos', formeJuridique: 'morale', phone: '71 000 111', email: 'bonjour@exemple.tn', tagline: 'Des sites qui vendent', footer: 'Merci de votre confiance',
      paymentTerms: 'Paiement par virement', rc: 'B0123452024' }, objets: [['clients', lunara], ['documents', piece('f1', {})], ['documents', piece('d1', { type: 'devis', number: 'DEV-2026-001', status: 'envoyé', dueDate: jourDe(30) })]] });
    const numero = await emettre('f1', '1191.000');
    const lien = async () => `${a.adresse()}${String((await a.api('POST', `/entreprises/${ent}/espace/liens`, jeton, { client: 'c-lun', piece: 'f1' })).corps.adresse)}`;

    // Ce qu'une personne lit, par chacun des chemins.
    const lire = async (quand: string) => {
      const { p, aller, photo, erreurs, cx } = await a.ouvrir(jeton, ent, '#/doc/f1', { acceptDownloads: true });
      const feuille = async () => net(await p.frameLocator('#preview').locator('body').innerText().catch(() => ''));
      await expect.poll(feuille, { timeout: 20_000 }).toContain(numero);
      const apercu = await feuille();
      await photo(`apercu-${quand}`);
      const pdf = await pdfTelecharge(p, async () => {
        await p.locator('#pdf').click();
        await p.getByRole('button', { name: 'Exporter quand même' }).click({ timeout: 4_000 }).catch(() => undefined);
      });
      await aller('#/doc/d1');
      await expect.poll(feuille, { timeout: 20_000 }).toContain('DEV-2026-001');
      const devis = await feuille();

      const v = await a.visiteur();
      await v.goto(await lien());
      const chezLui = async () => net(await v.frameLocator('iframe').first().locator('body').innerText().catch(() => ''));
      await expect.poll(chezLui, { timeout: 20_000 }).toContain(numero);
      const espace = await chezLui(), entete = net(await v.locator('#espace header.societe').innerText());
      await v.screenshot({ path: `dist/photos/identite-figee-1390-392-espace-${quand}.png` });
      await v.close();

      // Le lien du mois, comme le comptable l'ouvre : sans compte.
      await p.goto(`${a.adresse()}/v10/?e=${ent}#/parametres/comptable`);
      const carte = p.locator('#p-lien-mois');
      await carte.locator('#lm-creer').click({ timeout: 20_000 });
      const adresse = await p.locator('#lm-adresse').inputValue({ timeout: 90_000 });
      const c = await a.visiteur({ acceptDownloads: true });
      await c.goto(adresse);
      const comptable = await pdfTelecharge(c, () => c.locator('ul.fichiers li').filter({ hasText: '.pdf' }).first().getByRole('button').click());
      await c.close();
      expect(erreurs).toEqual([]);
      await cx.close();
      return { apercu, pdf: pdf.texte, espace, comptable: comptable.texte, devis, entete };
    };

    const avant = await lire('avant');
    for (const texte of [avant.apercu, avant.pdf, avant.espace, avant.comptable]) {
      for (const mot of ['Studio Kairos', '71 000 111', 'Des sites qui vendent', 'Merci de votre confiance', 'BIAT', 'Lunara Café', 'Selma Haddad']) expect(texte).toContain(mot);
      // (Y1) La ville que l'adresse dit déjà, avec son pays, ne se redit pas.
      expect(texte).toContain('Torstraße 1 10119 Berlin Germany');
      expect(texte.match(/10119 Berlin/g)).toHaveLength(1);
    }
    await changer('clients', 'c-lun', { name: 'Lunara International', address: '9 rue Neuve', city: 'Sfax', contact: 'Un autre nom', phone: '20 000 000', matricule: '5555555E/A/M/000' });
    await changer('_racine', 'company', { name: 'Kairos & Associés', address: '1 avenue Neuve, Sousse', phone: '73 999 999', tagline: 'Nouveau slogan', footer: 'Nouveau pied', bank: 'Attijari', rib: '04999000000009999999', paymentTerms: 'Paiement comptant' });
    const apres = await lire('apres');
    expect([apres.apercu, apres.pdf, apres.espace, apres.comptable]).toEqual([avant.apercu, avant.pdf, avant.espace, avant.comptable]);
    // Le devis et l'en-tête de l'espace suivent les fiches du jour : c'est bien elles qui ont changé.
    for (const mot of ['Kairos & Associés', 'Lunara International', '73 999 999']) expect(apres.devis).toContain(mot);
    expect(apres.entete).toContain('Espace de Lunara International');
    expect(avant.entete).toContain('Espace de Lunara Café');
  }, 300_000);

  it('émise sans matricule : le PDF part sans réclamer une fiche qu\'elle ne lira pas ; son fichier El Fatoora prend le nom d\'alors et le matricule corrigé', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, emettre, changer } = await a.entreprise(jeton, { societe: { name: 'Studio Kairos', formeJuridique: 'morale', matricule: '' }, objets: [['clients', { ...lunara, matricule: '' }], ['documents', piece('f1', {})]] });
    const numero = await emettre('f1', '1191.000');
    const { p, photo, erreurs } = await a.ouvrir(jeton, ent, '#/doc/f1', { acceptDownloads: true });
    // Compléter la fiche n'y changerait rien : « Avant d'émettre » l'a dit, le PDF ne le redemande pas.
    const pdf = await pdfTelecharge(p, () => p.locator('#pdf').click());
    expect(pdf.texte).toContain(numero);
    expect(pdf.texte).not.toContain('MF ');

    await changer('clients', 'c-lun', { name: 'Lunara International' });
    await p.reload();
    const teif = async () => {
      await p.locator('#more-btn').click({ timeout: 20_000 });
      await p.getByRole('menuitem', { name: /^Fichier El Fatoora \(TEIF\)/ }).or(p.getByRole('button', { name: 'Fichier pour El Fatoora (TEIF)…', exact: true })).first().click();
    };
    // Ce qui manque se complète dans la fiche du jour, pas dans une copie de l'ancienne : elle l'écraserait.
    await teif();
    const manques = p.locator('#modal-root .modal').last();
    await expect.poll(() => manques.locator('h2').innerText(), { timeout: 15_000 }).toBe('Avant le fichier El Fatoora');
    await manques.getByRole('button', { name: 'Ouvrir la fiche du client', exact: true }).click();
    const fiche = p.locator('#modal-root .modal').last();
    await expect.poll(() => fiche.locator('[name=name]').inputValue(), { timeout: 10_000 }).toBe('Lunara International');
    await photo('teif-fiche');
    await fiche.locator('[name=matricule]').fill('7654321B/A/M/000');
    await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await expect.poll(async () => ((await a.api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Obj[]).find((o) => o.cle === 'c-lun')?.contenu.matricule, { timeout: 15_000 }).toBe('7654321B/A/M/000');
    await changer('_racine', 'company', { matricule: '1234567A/A/M/000' });
    await p.reload();
    const [recu] = await Promise.all([p.waitForEvent('download', { timeout: 30_000 }), teif()]);
    const xml = fs.readFileSync(await recu.path(), 'utf8');
    for (const x of ['Lunara Café', '7654321BAM000', '1234567AAM000', numero]) expect(xml).toContain(x);
    expect(xml).not.toContain('Lunara International');
    expect(erreurs).toEqual([]);
  }, 180_000);
});
