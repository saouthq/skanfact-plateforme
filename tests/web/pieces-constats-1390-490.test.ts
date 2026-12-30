// Les pièces, comme les vidéos les ont montrées (1.390.490 ; constats P6-1 à P6-18, 69, 71 à 74 et 94), jouées à la souris. Une commande livrée en deux fois, un bon que
// le client signe, une proforma qu'on envoie, un contrat qu'on facture à date fixe, un devis dont l'acompte est facturé. Données inventées.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { pdfTelecharge } from '../pdf-telecharge.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.490 : les pièces telles que les vidéos les ont montrées', () => {
  const a = atelier('pieces-constats-1390-490');
  const an = jourDe(-6).slice(0, 4), fr = (iso: string) => iso.split('-').reverse().join('/');
  const sac = (qty: number, plus: Obj = {}): Obj => ({ itemId: 'sac', label: 'Ciment gris 50 kg', description: '', qty, unit: 'sac', unitPrice: 20, vatRate: 19, ...plus });
  const piece = (id: string, type: string, status: string, number: string, lines: Obj[], plus: Obj = {}): [string, Obj] => ['documents', { id, type, status, number, date: jourDe(-6), dueDate: '', clientId: 'cap', createdAt: 10, subject: '', discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], notes: '', lines, ...plus }];
  const clauses = { duree: 'Le présent contrat est conclu pour une durée de douze (12) mois à compter de sa date de signature.', reconduction: 'À son terme, le contrat est reconduit tacitement pour des périodes successives de douze (12) mois.' };
  const base: [string, Obj][] = [['clients', { id: 'cap', name: 'Matériaux du Cap', address: 'Nabeul', email: 'achats@cap.exemple.tn', phone: '98 123 456', matricule: '1234567A/A/M/000' }],
    ['catalog', { id: 'sac', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 20, vatRate: 19, tracked: true, code: 'SAC', unitCost: 15 }],
    ['stockAdjustments', { id: 'e1', itemId: 'sac', qty: 27, date: jourDe(-20), unitCost: 15, note: '', source: 'manuel', createdAt: 1 }]];
  const commande = [piece('co', 'commande', 'brouillon', `BC-${an}-001`, [sac(20)]), piece('bl', 'livraison', 'émis', `BL-${an}-001`, [sac(12, { ligneCommande: 0 })], { fromDocId: 'co', fromDocType: 'commande', fromDocNumber: `BC-${an}-001`, createdAt: 11 })];
  // `aSoi` : la session gardée sur l'appareil (« mon ordinateur ») ; c'est là seulement qu'un brouillon s'y garde à chaque frappe.
  const chez = async (qui: string, objets: [string, Obj][], hash: string, l = 1440, aSoi = false) => {
    const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets: [...base, ...objets], societe: { activity: 'commerce' } });
    const o = await a.ouvrir(jeton, e.ent, hash, { viewport: { width: l, height: 900 }, avant: (p) => (aSoi ? p.addInitScript((j) => { if (location.protocol.startsWith('http')) { localStorage.setItem('skanfact.jeton', j); sessionStorage.removeItem('skanfact.jeton'); } }, jeton) : Promise.resolve()) });
    return { ...o, e, jeton };
  };
  const modale = (p: Page) => p.locator('#modal-root .modal').last();
  const lire = (p: Page, sel: string) => p.locator(sel).first().innerText({ timeout: 500 }).then(net).catch(() => '');
  // Un objet tel que le serveur l'a rangé.
  const range = async (e: { objet: (c: string, k: string) => Promise<Obj | undefined> }, id: string): Promise<Obj | undefined> => (await e.objet('documents', id))?.contenu as Obj | undefined;
  const aller = (p: Page, hash: string) => p.evaluate((h) => { location.hash = h; }, hash);

  it('une commande dont un bon est parti se lit reçue et livrée en partie ; rien n\'y manque ; depuis le bon, un clic ramène à la commande', async () => {
    const { cx, p, erreurs } = await chez('Karim', commande, '#/doc/co');
    await expect.poll(() => lire(p, '.ed-h1 .ed-pill')).toBe('Livrée en partie');
    expect(net(await p.locator('select[name=status] option:checked').evaluate((o) => o.textContent ?? ''))).toBe('Reçue · livrée en partie');
    // Vingt sacs commandés, douze partis, quinze en stock : il en reste huit à livrer, et il ne manque rien.
    await expect.poll(() => lire(p, '#livraisons-panel')).toMatch(/12.*8/);
    expect(await p.locator('#lines, .ed-lignes').first().innerText().then(net)).not.toMatch(/manque/);
    // Dans la liste, le même mot.
    await aller(p, '#/autres/commande');
    await expect.poll(() => lire(p, `tr:has-text("BC-${an}-001")`)).toMatch(/partie/i);
    // Un bon de commande : les mots s'accordent.
    expect(await lire(p, '#a-resume')).toContain('hors brouillons et annulés');
    // Le bon dit d'où il vient, et y ramène.
    await aller(p, '#/doc/bl');
    await expect.poll(() => lire(p, '[data-source]')).toBe(`BC-${an}-001`);
    await p.locator('[data-source]').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/doc/co');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('« Le client a signé » demande le jour et joint la photo dans le même geste ; un bon signé ne change plus sans qu\'on le dise', async () => {
    const { cx, p, e, erreurs } = await chez('Sonia', commande, '#/doc/bl');
    await p.locator('#ed-geste [data-statut=signé]').first().click();
    // Un jour qui n'est pas arrivé se refuse.
    await modale(p).locator('.d-txt').fill(fr(jourDe(3))); await modale(p).locator('.d-txt').blur();
    await modale(p).locator('#ok').click();
    await expect.poll(() => p.locator('#toast').innerText().then(net)).toContain('Ce jour n\'est pas encore arrivé');
    await modale(p).locator('.d-txt').fill(fr(jourDe(-1))); await modale(p).locator('.d-txt').blur();
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), modale(p).locator('#sg-photo').click()]);
    await choix.setFiles([{ name: 'bon-signe.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }]);
    await expect.poll(() => lire(p, '.ed-h1 .ed-pill')).toBe('Signé');
    await expect.poll(() => p.locator('#view').innerText().then(net)).toContain('bon-signe.png');
    await expect.poll(async () => { const d = await range(e, 'bl'); return [d?.status, d?.signeLe]; }).toEqual(['signé', jourDe(-1)]);
    // Douze deviennent neuf : la question d'abord ; « Revenir au bon » n'enregistre rien.
    const qte = p.locator('input[data-k=qty]').first();
    await qte.fill('9'); await qte.blur();
    await p.locator('#save').first().click();
    await expect.poll(() => modale(p).innerText({ timeout: 500 }).then(net).catch(() => '')).toContain('« Ciment gris 50 kg » passe de 12 à 9. Le papier signé ne dira plus la même chose, et le stock suivra.');
    await modale(p).getByRole('button', { name: 'Revenir au bon' }).click();
    await expect.poll(() => p.locator('#modal-root > *').count()).toBe(0);
    expect(Number((await range(e, 'bl'))?.lines[0].qty)).toBe(12);
    await p.locator('#save').first().click();
    await modale(p).getByRole('button', { name: 'Enregistrer quand même' }).click();
    await expect.poll(async () => Number((await range(e, 'bl'))?.lines[0].qty)).toBe(9);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une proforma dit ce que la facture ajoutera ; elle part avec son PDF, enregistré depuis la fenêtre d\'envoi, sans « brouillon »', async () => {
    const { cx, p, erreurs } = await chez('Hedi', [piece('pf', 'proforma', 'brouillon', `PRO-${an}-001`, [sac(5)], { dueDate: jourDe(24) })], '#/doc/pf');
    // 119,000 sur la proforma, 120,000 sur la facture : le timbre s'annonce.
    await expect.poll(() => lire(p, '#ed-si-proforma')).toMatch(/quand tu la factureras.*Timbre fiscal \+ 1,000.*Le client paiera 120,000/i);
    await p.locator('#email').first().evaluate((b) => { (b as HTMLElement).click(); });
    await expect.poll(() => lire(p, '#modal-root .modal h2')).toBe(`Envoyer la proforma PRO-${an}-001 par e-mail`);
    await expect.poll(() => lire(p, '#modal-root .env-pdf')).toContain('Le message l\'annonce « ci-joint ». Enregistre-le d\'abord, puis ajoute-le au message.');
    const pdf = await pdfTelecharge(p, () => modale(p).locator('#env-pdf').click());
    expect(net(pdf.texte)).toContain(`PRO-${an}-001`);
    expect(pdf.texte).not.toMatch(/brouillon/i);
    await modale(p).locator('[data-close]').first().click();
    await expect.poll(() => p.locator('#modal-root > *').count()).toBe(0);
    // La même aide par WhatsApp.
    await p.locator('#wa').first().evaluate((b) => { (b as HTMLElement).click(); });
    await expect.poll(() => lire(p, '#modal-root .env-pdf')).toContain('puis ajoute-le à la conversation.');
    await modale(p).locator('[data-close]').first().click();
    await aller(p, '#/autres/proforma');
    await expect.poll(() => lire(p, '#a-resume')).toContain('hors brouillons et annulées');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un contrat facturé à date fixe : le jour et la prochaine facture vont ensemble, et sa durée se lit dans ses clauses', async () => {
    const { cx, p, erreurs } = await chez('Leila', [piece('ct', 'contrat', 'signé', `CT-${an}-001`, [{ label: 'Entretien', description: '', qty: 1, unit: 'mois', unitPrice: 300, vatRate: 19 }], { clauses, signeLe: jourDe(-2) })], '#/doc/ct');
    await p.locator('#ct-recurrent').click();
    const f = p.locator('#rf');
    await f.waitFor();
    const debut = new Date(`${jourDe(-2)}T00:00:00Z`), terme = new Date(Date.UTC(debut.getUTCFullYear() + 1, debut.getUTCMonth(), debut.getUTCDate() - 1)).toISOString().slice(0, 10);
    await expect.poll(() => lire(p, '#rf-terme')).toBe(`D'après ses clauses, ce contrat court 12 mois depuis sa signature, le ${fr(jourDe(-2))} : jusqu'au ${fr(terme)}, puis il est reconduit. Sans fin notée, la facturation continue avec lui. L'arrêter le ${fr(terme)}`);
    // Le jour passe à 5 : la prochaine facture suit ; une date choisie donne son jour.
    await f.locator('[name=day]').fill('5');
    await expect.poll(() => f.locator('[name=nextDate]').inputValue()).toMatch(/-05$/);
    expect((await f.locator('[name=nextDate]').inputValue()) >= jourDe(0)).toBe(true);
    await p.locator('#rf-arreter').click();
    await expect.poll(() => f.locator('[name=endDate]').inputValue()).toBe(terme);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('une facture sans objet rendue récurrente prend celui de sa première ligne', async () => {
    const { cx, p, e, erreurs } = await chez('Mounir', [piece('fa', 'facture', 'brouillon', '', [sac(5)], { dueDate: jourDe(24), applyStamp: true })], '#/dashboard');
    await e.emettre('fa', '120.000');
    await aller(p, '#/doc/fa');
    await p.locator('#more-btn').click();
    await p.getByText('Rendre récurrente').first().click();
    await expect.poll(() => p.locator('#rf [name=subject]').inputValue({ timeout: 500 }).catch(() => '')).toBe('Ciment gris 50 kg — {mois}');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('un devis accepté propose l\'acompte ; facturé, il ne reprend pas la note du devis, et le devis dit le solde ; la facture de solde lui donne sa section', async () => {
    const lignes = [{ kind: 'titre', label: 'Gros œuvre' }, sac(20), { kind: 'titre', label: 'Finitions' }, { label: 'Pose', description: '', qty: 1, unit: 'forfait', unitPrice: 300, vatRate: 19 }];
    const { cx, p, e, erreurs } = await chez('Amira', [piece('dv', 'devis', 'envoyé', `DEV-${an}-001`, lignes, { dueDate: jourDe(24), notes: 'Prix valables pour une livraison unique.' })], '#/doc/dv');
    await p.locator('[data-frise=accepter], #accepter').first().click();
    await expect.poll(() => modale(p).innerText({ timeout: 500 }).then(net).catch(() => '')).toContain('Un acompte d\'abord ? « Accepter seulement », puis « Facture d\'acompte… ».');
    await modale(p).getByRole('button', { name: 'Accepter seulement' }).click();
    await expect.poll(() => lire(p, '.ed-h1 .ed-pill')).toBe('Accepté · à facturer');
    await p.locator('#deposit').first().click();
    await modale(p).locator('.btn-primary').first().click();
    await expect.poll(() => p.evaluate(() => location.hash)).toMatch(/^#\/doc\/(?!dv)/);
    const id = await p.evaluate(() => location.hash.split('/')[2] ?? '');
    await expect.poll(async () => { const d = await range(e, id); return [!!d?.deposit, d?.notes, d?.dueDate === d?.date]; }).toEqual([true, '', true]);
    await p.locator('#issue').first().click();
    await modale(p).locator('#ok').click();
    await expect.poll(async () => String((await range(e, id))?.number ?? ''), { timeout: 20_000 }).toMatch(/\S/);
    // On revient au devis aussitôt la facture émise, « L'envoyer par e-mail » coché : la fenêtre d'envoi ne s'ouvre pas sur le devis.
    await p.waitForFunction(() => { if (document.querySelector('.ed-h1 .ed-pill')?.textContent !== 'Émise') return false; location.hash = '#/doc/dv'; return true; }, null, { polling: 'raf' });
    await expect.poll(() => lire(p, '.ed-h1 .ed-pill')).toBe('Accepté · solde à facturer');
    await p.waitForTimeout(900);
    expect(await p.locator('#modal-root > *').count()).toBe(0);
    await p.getByRole('button', { name: 'Facture de solde', exact: true }).first().click();
    await p.locator('#sd-ok').click();
    await expect.poll(() => p.locator('#lines [data-k=label]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value.replace(/\(.*\)/, '(…)')))).toEqual(['Gros œuvre', 'Ciment gris 50 kg', 'Finitions', 'Pose', 'Acompte déjà facturé', 'Acompte déjà facturé (…)']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('la page ne bouge pas quand un brouillon se garde, ni quand quelqu\'un écrit aussi ; les prix se calculent en cinq colonnes', async () => {
    for (const l of [1600, 1440, 1180]) {
      const { cx, p } = await chez(`Nadia ${l}`.replace(' ', ''), [piece('dv', 'devis', 'envoyé', `DEV-${an}-001`, [sac(8)], { dueDate: jourDe(24) })], '#/doc/new/commande/client/cap', l, true);
      const haut = () => p.locator('#ed-ajout, .ed-ajout input').first().evaluate((x) => Math.round(x.getBoundingClientRect().top));
      await p.locator('#ed-ajout, .ed-ajout input').first().waitFor();
      await p.evaluate(() => document.fonts.ready.then(() => undefined));
      await p.waitForTimeout(400);
      const avant = await haut();
      await p.locator('[name=subject]').first().fill('Livraison du chantier');
      await expect.poll(() => p.locator('#ed-garde').isVisible(), { timeout: 10_000 }).toBe(true);
      expect(await haut()).toBe(avant);
      await p.evaluate(() => { const el = document.getElementById('ed-presence'); if (!el) return; el.hidden = false; el.classList.add('ecrit'); el.innerHTML = '<span class="pres-av">S</span><span class="pres-qui">Sonia écrit aussi<span class="pres-suite"> · <b>en même temps que toi</b></span></span>'; });
      expect(await p.locator('#ed-presence').isVisible()).toBe(true);
      expect(await haut()).toBe(avant);
      await cx.close();
      if (l !== 1440) continue;
      const q = await chez('Olfa', [piece('dv', 'devis', 'envoyé', `DEV-${an}-001`, [sac(8)], { dueDate: jourDe(24) })], '#/doc/dv');
      await q.p.getByText('Calculer les prix').first().click();
      await q.p.locator('#modal-root input[type=text]').first().fill('30');
      await expect.poll(() => q.p.locator('#modal-root .cmp').count()).toBe(2);
      // La rangée des titres et celle du ciment : cinq cases, sur une seule ligne chacune.
      const rangees = await q.p.locator('#modal-root .cmp').evaluateAll((l) => l.map((g) => { const m = [...g.children].map((x) => { const r = x.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }); return [m.length, Math.max(...m) - Math.min(...m) <= 2]; }));
      expect(rangees).toEqual([[5, true], [5, true]]);
      await q.cx.close();
    }
  }, 150_000);
});
