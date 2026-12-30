// Les adresses de la console et son menu (1.390.473 ; web/console/src/adresses.ts) : une adresse gardée, recopiée dans un
// e-mail ou ouverte depuis l'application mène toujours à son écran ; le menu ne propose que ce que le rôle ouvre.
import { describe, expect, it } from 'vitest';
import { lieuDe, lireRoute, MENU, menuDe, OUVRE, VUES_DU_SERVICE } from '../../web/console/src/adresses.ts';
import { prenomDe } from '../../web/console/src/noms.ts';
import { texteConnu } from '../../textes/index.ts';
import '../../web/console/src/textes.ts';

const ID = '01a2be04-290b-73c8-959d-86d36bc21178';
describe('les adresses de la console', () => {
  it('chaque adresse connue ouvre son écran, les anciennes comprises', () => {
    const page = (h: string) => { const r = lireRoute(h); return r.id ? `${r.page} ${r.id === ID ? 'id' : r.id}` : r.page; };
    expect(Object.fromEntries(['', '#/', '#/clients', '#/clients?q=el', `#/clients/${ID}`, `#/clients/${ID}?onglet=factures`, `#/clients/groupe/${ID}`, `#/cabinets/${ID}`, '#/abonnements', '#/paiements', '#/nos-factures', '#/donnees',
      '#/support', '#/journal', '#/equipe', '#/equipe?vue=moi', '#/mesure', '#/reglages', '#/service', ...VUES_DU_SERVICE.map((v) => `#/service/${v}`)].map((h) => [h, page(h)])))
      .toEqual({ '': 'accueil', '#/': 'accueil', '#/clients': 'clients', '#/clients?q=el': 'clients', [`#/clients/${ID}`]: 'fiche id', [`#/clients/${ID}?onglet=factures`]: 'fiche id', [`#/clients/groupe/${ID}`]: 'groupe id',
        [`#/cabinets/${ID}`]: 'cabinet id', '#/abonnements': 'abonnements', '#/paiements': 'paiements', '#/nos-factures': 'nosfactures', '#/donnees': 'donnees', '#/support': 'support', '#/journal': 'journal', '#/equipe': 'equipe', '#/equipe?vue=moi': 'equipe',
        '#/mesure': 'mesure', '#/reglages': 'reglages', '#/service': 'service', ...Object.fromEntries(VUES_DU_SERVICE.map((v) => [`#/service/${v}`, `service ${v}`])) });
    // L'ancienne liste des cabinets : celle des clients, filtrée sur eux, sa recherche gardée.
    const cabinets = lireRoute('#/cabinets?q=carthage');
    expect([cabinets.page, cabinets.params.get('type'), cabinets.params.get('q')]).toEqual(['clients', 'cabinets', 'carthage']);
    for (const h of ['#/clients/pas-un-numero', '#/service/inconnue', '#/rien', `#/clients/${ID}/suite`]) expect(lireRoute(h).page, h).toBe('inconnue');
  });

  it('le menu : chaque lien mène à un écran que son rôle ouvre, chacun a son nom, et l\'écran où l\'on est s\'y trouve', () => {
    for (const role of ['direction', 'support', 'technique'] as const) {
      const lieux = menuDe(role).flatMap((r) => r.lieux);
      expect(new Set(lieux.map((l) => l.cle)).size, role).toBe(lieux.length);
      for (const l of lieux) {
        const r = lireRoute(l.href);
        expect(r.page, l.href).toBe(l.page);
        expect(OUVRE[l.page], l.href).toContain(role);
        expect(lieuDe(r), l.href).toBe(l.cle);
      }
    }
    const rubriques = (role: 'direction' | 'support' | 'technique') => menuDe(role).map((r) => `${r.cle} ${r.lieux.length}`);
    expect(rubriques('direction')).toEqual(MENU.map((r) => `${r.cle} ${r.lieux.length}`));
    // (1.390.494) « Versions et modules » a sa page : les modules et les nouveautés n'ont plus leur entrée ; chacun y lit ce que son rôle ouvre.
    expect(rubriques('support')).toEqual(['aujourdhui 1', 'clients 5', 'support 3', 'argent 1', 'versions_modules 3', 'equipe_journal 2', 'reglages 3']);
    // (1.390.489) « Incidents et alertes » est une seule entrée : le service en a six.
    expect(rubriques('technique')).toEqual(['aujourdhui 1', 'service 6', 'versions_modules 2', 'equipe_journal 1']);
    for (const r of MENU) {
      expect(texteConnu(`console.ecran.nav.r.${r.cle}`), r.cle).toBe(true);
      // Son nom, et les mots qui la font trouver (la recherche de tout en haut les lit pour chaque entrée du menu).
      for (const l of r.lieux) for (const k of ['nav', 'trouver.mots']) expect(texteConnu(`console.ecran.${k}.${l.cle}`), `${k} ${l.cle}`).toBe(true);
    }
  });

  it('« Versions et modules » a sa page ; ce qui vivait dans les réglages y mène encore, l\'entreprise demandée gardée', () => {
    const vu = (h: string) => { const r = lireRoute(h); return `${r.page} ${r.params.toString()} ${lieuDe(r) ?? ''}`; };
    expect(['#/versions', '#/versions?module=caisse', '#/reglages?onglet=modules', `#/reglages?onglet=modules&entreprise=${ID}`, '#/reglages?onglet=nouveautes', '#/service/versions'].map(vu))
      .toEqual(['versions  versions_ensemble', 'versions module=caisse versions_ensemble', 'versions  versions_ensemble', `versions entreprise=${ID} versions_ensemble`, 'reglages onglet=messages&place=nouveautes messages', 'service  versions']);
  });

  it('une fiche garde sa liste allumée dans le menu ; un onglet des réglages inconnu, les prix', () => {
    const lieu = (h: string) => lieuDe(lireRoute(h));
    expect([`#/clients/${ID}`, `#/clients/groupe/${ID}`, `#/cabinets/${ID}`, '#/clients?nouvelles=1', '#/reglages?onglet=rien', '#/reglages?onglet=messages', '#/support?vue=doc', '#/rien'].map(lieu))
      .toEqual(['entreprises', 'entreprises', 'cabinets', 'arrivees', 'prix', 'messages', 'documentation', null]);
  });
});

describe('le prénom de quelqu\'un', () => {
  it('un titre n\'est pas un prénom ; seul avec son nom, il se dit en entier', () => {
    expect(['Dr Ines Hamdi', 'Skander Essai', 'Mme Hamdi', 'Maître Ali Ben Salah', 'Salma', 'M. Ridha Trabelsi', ' Hadj Amor '].map(prenomDe)).toEqual(['Ines', 'Skander', 'Mme Hamdi', 'Ali', 'Salma', 'Ridha', 'Hadj Amor']);
  });
});
