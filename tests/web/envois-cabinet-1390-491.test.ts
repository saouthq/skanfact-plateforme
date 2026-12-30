// Ce qu'on envoie à son cabinet, comme les vidéos l'ont montré (1.390.491) : la facture demandée par le cabinet justifie aussi l'achat du dossier (61),
// et un relevé de banque envoyé n'est pas « une photo d'achat qu'il saisit » (66). Données inventées, horloge au 20/12/2026.
import { describe, expect, it } from 'vitest';
import { monterDossier } from './atelier-cabinet-client.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const PDF = (nom: string) => ({ name: nom, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%essai\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF') });
const question = (piece: string, plus: Obj = {}): Obj => ({ periode: '2026-12', piece, compte: '401', objet: 'Facture manquante', texte: 'Peux-tu m\'envoyer cette facture ?', attendu: 'piece', ...plus });

describe('ce qu\'on envoie à son cabinet (1.390.491)', () => {
  const a = atelier('envois-cabinet-491');

  it('la facture envoyée en réponse au cabinet se joint aussi à l\'achat : il n\'est plus « sans justificatif »', async () => {
    const e = await monterDossier(a, 'sami', { questions: [question('BN-1226'), question('BN-1126', { periode: '2026-11' })] });
    const jointes = async (id: string) => (((await e.objet('purchases', id))?.contenu as Obj | undefined)?.attachments as Obj[] | undefined ?? []).map((x) => x.name);
    const { cx, p, erreurs, toast } = await e.ouvrir({}, undefined, '#/comptable');
    const carte = p.locator('.msg-ligne-q').filter({ hasText: 'BN-1226' });
    await carte.waitFor({ timeout: 20_000 });
    const choix = p.waitForEvent('filechooser');
    await carte.locator('[data-msg-q-joindre]').click();
    await (await choix).setFiles(PDF('Facture BN-1226.pdf'));
    await expect.poll(async () => net(await carte.locator('[data-msg-q-joindre]').innerText())).toContain('Facture BN-1226.pdf');
    await carte.locator('[data-msg-q-envoyer]').click();
    await expect.poll(toast, { timeout: 15_000 }).toMatch(/Réponse envoyée, avec « Facture BN-1226\.pdf » : ton cabinet la lit dans ce fil, et ton achat BN-1226 a son justificatif\./);
    await expect.poll(() => jointes('a12'), { timeout: 15_000 }).toEqual(['Facture BN-1226.pdf']);
    // Le second achat attend toujours la sienne : rien ne s'est joint à côté.
    expect(await jointes('a11')).toEqual([]);
    // Le fil dit où le fichier est rangé, des deux côtés, et ne propose pas d'en faire un achat de plus.
    const envoi = p.locator('.msg-ligne.moi').filter({ hasText: 'Facture BN-1226.pdf' });
    await expect.poll(async () => net(await envoi.innerText()), { timeout: 15_000 }).toMatch(/rangée dans tes achats \(BN-1226 · Bois du Nord · [\d ]+,\d{3} DT\)/i);
    expect(await envoi.locator('[data-msg-ranger], [data-msg-joindre-achat]').count()).toBe(0);
    const chezLui = (await a.api('GET', `/entreprises/${e.ent}/messages?cote=cabinet`, e.associe.jeton)).corps.messages as Obj[];
    expect(chezLui.filter((m) => m.fichier).map((m) => (m.achat as Obj | null)?.libelle)).toEqual([expect.stringMatching(/^BN-1226 · Bois du Nord · /)]);
    // La fiche de l'achat montre le même fichier.
    await p.evaluate(() => { location.hash = '#/achat/a12'; });
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 15_000 }).toContain('Facture BN-1226.pdf');
    expect(erreurs).toEqual([]);
    await cx.close();

    // Novembre : une réponse d'abord écrite sans la pièce. « Corriger ma réponse » l'y joint, et l'achat l'a aussi.
    const q11 = String(((await e.faire('GET', `/entreprises/${e.ent}/compta/questions`)).questions as Obj[]).find((q) => q.piece === 'BN-1126')?.id ?? '');
    expect((await a.api('POST', `/entreprises/${e.ent}/compta/questions/${q11}/repondre`, e.moi.jeton, { texte: 'Je la cherche.' })).statut).toBe(200);
    const v = await e.ouvrir({}, undefined, '#/comptable');
    await v.p.locator(`[data-msg-q-corriger="${q11}"]`).click({ timeout: 20_000 });
    const fen = v.p.locator('#modal-root .modal').last();
    await fen.locator('#qf-joindre').waitFor({ timeout: 10_000 });
    const [autre] = await Promise.all([v.p.waitForEvent('filechooser'), fen.locator('#qf-joindre').click()]);
    await autre.setFiles(PDF('Facture BN-1126.pdf'));
    await fen.locator('#ok').click();
    await expect.poll(v.toast, { timeout: 15_000 }).toMatch(/Réponse enregistrée, et Facture BN-1126\.pdf envoyé à ton comptable : l'achat BN-1126 a son justificatif/);
    await expect.poll(() => jointes('a11'), { timeout: 15_000 }).toEqual(['Facture BN-1126.pdf']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 180_000);

  it('un fichier envoyé à propos d\'un achat du dossier s\'y joint, ou ne propose rien : jamais un achat de plus', async () => {
    const e = await monterDossier(a, 'rim');
    const envoyer = async (achat: string, libelle: string, fichier: string) => {
      const depot = await a.api('POST', `/entreprises/${e.ent}/messages/fichiers`, e.moi.jeton, { cote: 'entreprise', nom: fichier, contenu: PDF(fichier).buffer.toString('base64') });
      expect(depot.statut).toBeLessThan(300);
      expect((await a.api('POST', `/entreprises/${e.ent}/messages`, e.moi.jeton, { cote: 'entreprise', texte: 'La voici', piece: { genre: 'achat', id: achat, libelle }, demande: null, fichier: depot.corps.id })).statut).toBeLessThan(300);
    };
    await envoyer('a12', 'BN-1226 · Bois du Nord', 'photo-12.pdf');
    const { cx, p, erreurs, toast } = await e.ouvrir({}, undefined, '#/comptable');
    const envoi = p.locator('.msg-ligne.moi').filter({ hasText: 'photo-12.pdf' });
    await envoi.waitFor({ timeout: 20_000 });
    expect(net(await envoi.innerText())).not.toMatch(/Ranger dans mes achats|La saisir moi-même/);
    await envoi.locator('[data-msg-joindre-achat]').click();
    await expect.poll(toast, { timeout: 15_000 }).toMatch(/« photo-12\.pdf » est jointe à l'achat BN-1226/);
    // Un second fichier sur le même achat, qui a désormais son justificatif : rien à proposer.
    await envoyer('a12', 'BN-1226 · Bois du Nord', 'photo-13.pdf');
    await p.reload();
    const second = p.locator('.msg-ligne.moi').filter({ hasText: 'photo-13.pdf' });
    await second.waitFor({ timeout: 20_000 });
    await expect.poll(async () => net(await p.locator('.msg-ligne.moi').filter({ hasText: 'photo-12.pdf' }).innerText()), { timeout: 15_000 }).toMatch(/rangée dans tes achats/i);
    expect(await second.locator('[data-msg-ranger], [data-msg-joindre-achat]').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('Achats : « Envoyées à ton cabinet » ne montre que des factures à saisir ; le relevé de banque reste dans la conversation', async () => {
    const e = await monterDossier(a, 'ines');
    const envoyer = async (fichier: string, texte: string) => {
      const { cx, p } = await e.ouvrir({}, undefined, '#/comptable');
      await p.locator('.msg-saisie textarea, textarea#msg-texte, .msg-ecrire textarea').first().waitFor({ timeout: 20_000 });
      const choix = p.waitForEvent('filechooser');
      await p.locator('[data-msg-joindre]').first().click();
      await (await choix).setFiles(PDF(fichier));
      if (texte) await p.locator('.msg-saisie textarea, textarea#msg-texte, .msg-ecrire textarea').first().fill(texte);
      await p.getByRole('button', { name: 'Envoyer', exact: true }).click();
      await expect.poll(async () => net(await p.locator('.msg-fil, #msg-fil').first().innerText()), { timeout: 15_000 }).toContain(fichier.slice(0, 12));
      await cx.close();
    };
    await envoyer('releve-novembre.pdf', 'Voici le relevé de banque de novembre');
    await envoyer('facture-sonede.pdf', '');
    const { cx, p, erreurs } = await e.ouvrir({}, undefined, '#/achats');
    const liste = p.locator('#la-envoyees');
    await liste.waitFor({ timeout: 20_000 });
    expect(net(await liste.innerText())).toMatch(/^Envoyées à ton cabinet 1 photo qu'il saisit facture-sonede\.pdf/);
    expect(net(await liste.innerText())).not.toContain('releve');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);
});
