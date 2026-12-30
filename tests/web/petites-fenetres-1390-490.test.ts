// Les petites fenêtres (1.390.490 ; constats P6-12 et 152 des vidéos), jouées à la souris : un calendrier ou une liste s'y voit en entier, du côté où il
// tient à l'écran, et un clic commencé dans la fenêtre ne la ferme pas. Données inventées.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.490 : les petites fenêtres', () => {
  const a = atelier('petites-fenetres-1390-490');
  const an = jourDe(0).slice(0, 4);
  const FOURNISSEURS = ['Agrégats du Cap', 'Béton du Nord', 'Carrelages du Sahel', 'Droguerie El Manar', 'Étanchéité Plus', 'Ferronnerie Ben Ali', 'Grillages de Sousse', 'Huisseries du Lac', 'Isolation Carthage', 'Joints et Colles'];
  const objets: [string, Obj][] = [['clients', { id: 'cap', name: 'Matériaux du Cap', address: 'Nabeul' }],
    ...FOURNISSEURS.map((name, i): [string, Obj] => ['suppliers', { id: `s${i}`, name }]),
    ['supplierOrders', { id: 'dp', supplierId: 's0', number: '', demandeNumero: `DP-${an}-001`, date: jourDe(-1), status: 'demande', createdAt: 1, notes: '', lines: [{ label: 'Ciment gris 50 kg', qty: 100, unit: 'sac', unitPrice: 0, vatRate: 19 }] }],
    ['documents', { id: 'bl', type: 'livraison', status: 'émis', number: `BL-${an}-001`, date: jourDe(-1), clientId: 'cap', createdAt: 2, subject: '', discountRate: 0, applyStamp: false, payments: [], notes: '', lines: [{ label: 'Ciment gris 50 kg', qty: 5, unit: 'sac', unitPrice: 20, vatRate: 19 }] }]];
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  // Chaque élément se touche : à son centre, c'est lui que la souris trouve (ni la fenêtre, ni son voile, ni son pied ne le couvre).
  const cachees = (p: Page, sel: string) => p.locator(sel).evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(x && e.contains(x)); }).length);

  it('le calendrier d\'une fenêtre d\'une seule date se voit en entier, et son année se lit', async () => {
    const { jeton } = await a.personne('Karim'), e = await a.entreprise(jeton, { objets, societe: { activity: 'commerce' } });
    const { cx, p, erreurs } = await a.ouvrir(jeton, e.ent, '#/doc/bl', { viewport: { width: 1280, height: 800 } });
    await p.getByRole('button', { name: 'Le client a signé' }).first().click();
    await fenetre(p).locator('.d-btn').click();
    await fenetre(p).locator('.cal-y').waitFor();
    // Quarante-deux jours, et le bouton du bas : tous se touchent.
    expect(await fenetre(p).locator('.cal-d').count()).toBe(42);
    expect(await cachees(p, '#modal-root .cal-d, #modal-root .cal-foot .btn')).toBe(0);
    const annee = await fenetre(p).locator('.cal-y').evaluate((x) => { const i = x as HTMLInputElement, c = getComputedStyle(i), k = document.createElement('canvas').getContext('2d'); if (!k) return null; k.font = c.font;
      return { place: i.clientWidth - Number(c.paddingLeft.replace('px', '')) - Number(c.paddingRight.replace('px', '')), texte: k.measureText(i.value).width }; });
    expect(annee?.place ?? 0).toBeGreaterThan(annee?.texte ?? 99);
    // Un jour choisi referme le calendrier, et la fenêtre reste.
    await fenetre(p).locator('.cal-foot [data-d]').click();
    await expect.poll(() => fenetre(p).locator('.cal-pop').isVisible()).toBe(false);
    expect(net(await fenetre(p).locator('h2').innerText())).toBe('Le client a signé le bon');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('une liste qui dépasse de la fenêtre se choisit sans la fermer ; un texte sélectionné jusqu\'au dehors non plus ; un clic dehors la ferme', async () => {
    const { jeton } = await a.personne('Sonia'), e = await a.entreprise(jeton, { objets, societe: { activity: 'commerce' } });
    const { cx, p, erreurs } = await a.ouvrir(jeton, e.ent, '#/commandef/dp', { viewport: { width: 1280, height: 800 } });
    await p.locator('#cf-aussi').click();
    await fenetre(p).locator('[data-combo=aussi] .combo-btn').click();
    const lignes = fenetre(p).locator('[data-combo=aussi] [role=option]');
    expect(await lignes.count()).toBe(FOURNISSEURS.length - 1);
    // La liste tient à l'écran, et elle dépasse de la fenêtre : c'est là que le choix fermait tout.
    const boite = await fenetre(p).boundingBox(), liste = await fenetre(p).locator('.combo-pop').boundingBox();
    expect(liste?.y ?? -1).toBeGreaterThanOrEqual(0);
    expect((liste?.y ?? 0) + (liste?.height ?? 0)).toBeLessThanOrEqual(800);
    const dehors = await lignes.evaluateAll((l, bas) => l.findIndex((x) => { const r = x.getBoundingClientRect(), v = x.parentElement?.getBoundingClientRect(); return r.top > bas + 4 && !!v && r.bottom <= v.bottom; }), (boite?.y ?? 0) + (boite?.height ?? 0));
    expect(dehors).toBeGreaterThan(-1);
    const choisi = net(await lignes.nth(dehors).locator('.ci-main').innerText());
    const r = await lignes.nth(dehors).boundingBox();
    await p.mouse.click((r?.x ?? 0) + 60, (r?.y ?? 0) + (r?.height ?? 0) / 2);
    await expect.poll(() => fenetre(p).locator('.combo-val').innerText({ timeout: 500 }).then(net).catch(() => 'fermée')).toBe(choisi);
    // Un texte sélectionné à la souris, relâchée sur le voile.
    const phrase = await fenetre(p).locator('p').first().boundingBox();
    await p.mouse.move((phrase?.x ?? 0) + 200, (phrase?.y ?? 0) + 8); await p.mouse.down(); await p.mouse.move(40, 400, { steps: 4 }); await p.mouse.up();
    await p.waitForTimeout(200);
    expect(await fenetre(p).locator('.combo-val').innerText({ timeout: 500 }).then(net).catch(() => 'fermée')).toBe(choisi);
    // Un vrai clic dehors la ferme toujours.
    await p.mouse.click(40, 400);
    await expect.poll(() => p.locator('#modal-root > *').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);
});
