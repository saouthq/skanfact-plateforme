// (1.390.497, constat 171) L'état des impayés du comptable porte aussi les factures d'avant SkanFact. Leur hors taxes n'est connu que si l'ancien fichier le disait :
// inconnu, il se lit « inconnu », jamais « 0,000 » ; la provision se tape, bornée par ce qui reste dû. Joué des deux côtés : Relances chez le client, puis l'inventaire du
// Cabinet. L'horloge des deux navigateurs est au 20/12/2026. Données inventées.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { LE_20, monterDossier } from './atelier-cabinet-client.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const a = atelier('avant-cabinet-497');
const vieille = (id: string, plus: Obj): [string, Obj] => ['ventesAvant', { id, date: '2026-08-10', dueDate: '2026-09-10', subject: '', tva: null, timbre: null, avoir: false, paye: false, payeLe: '', payments: [], source: 'tableur', ...plus }];
const lu = async (p: Page, sel: string) => net(await p.locator(sel).innerText());

describe('1.390.497 : l\'état des impayés, avec ce qui était dû avant SkanFact', () => {
  it('le client l\'envoie ; son comptable lit « inconnu » quand personne n\'a dit le hors taxes, et ne provisionne pas plus que ce qui reste dû', async () => {
    const t = await monterDossier(a, 'sami', { objets: [
      vieille('v1', { number: 'F-118', clientId: 'c1', ht: null, ttc: 1200.5, reste: 1200.5 }),
      vieille('v2', { number: 'F-122', clientId: 'c1', ht: 1000, ttc: 1191, reste: 595.5, dueDate: '2026-10-10' })] });
    const e = await t.ouvrir({}, undefined, '#/relances');
    await e.p.locator('#ei-envoyer').click();
    await expect.poll(() => lu(e.p, '#ei-deja').catch(() => '')).toContain('c\'est l\'état d\'aujourd\'hui');
    await expect.poll(async () => (await t.lire()).filter((o) => o.collection === 'etatsImpayes').length, { timeout: 15_000 }).toBe(1);

    const p = await a.visiteur(), erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.context().clock.setFixedTime(LE_20);
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, t.associe.jeton);
    await p.goto(`${a.adresse()}/v10/cabinet/?c=${t.cabinet}#/dossier/${t.ent}/comptabilite/inventaire/2026`);
    await p.locator('#iv-impayes-t').waitFor({ timeout: 30_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    // F-118 : son TTC, et un hors taxes que personne n'a dit. F-122 : la moitié reste due, son hors taxes au prorata.
    expect(await lu(p, 'tr[data-impaye="F-118"]')).toBe('F-118 · échue le 10/09/2026, d\'avant SkanFact Hôtel Marhaba 101 jours 1 200,500 DT inconnu aucune Provisionner…');
    expect(await lu(p, 'tr[data-impaye="F-122"]')).toBe('F-122 · échue le 10/10/2026, d\'avant SkanFact Hôtel Marhaba 71 jours 595,500 DT 500,000 DT aucune');
    await p.screenshot({ path: 'dist/photos/avant-cabinet-497-inventaire.png' });
    await p.locator('[data-provision="F-118"]').click();
    const f = p.locator('#modal-root .modal').last();
    await f.locator('[name=montant]').waitFor();
    expect(net(await f.innerText())).toContain('Hôtel Marhaba doit encore 1 200,500 DT toutes taxes (hors taxes inconnu : la facture date d\'avant SkanFact, prends-le dessus), en retard de 101 jours.');
    expect(await f.locator('[name=montant]').inputValue()).toBe('');
    await f.locator('[name=montant]').fill('1300');
    await expect.poll(() => lu(p, '#pv-motif')).toBe('Une provision ne dépasse pas ce qui reste dû toutes taxes (1 200,500).');
    await f.locator('[name=montant]').fill('1008,824');
    await expect.poll(async () => (await f.locator('#pv-lignes tbody tr').allInnerTexts()).map(net)).toEqual(['6817 Provision — F-118 (Hôtel Marhaba) 1 008,824 DT', '491 Provision — F-118 (Hôtel Marhaba) 1 008,824 DT']);
    expect([erreurs, e.erreurs]).toEqual([[], []]);
    await p.context().close(); await e.cx.close();
  }, 180_000);
});
