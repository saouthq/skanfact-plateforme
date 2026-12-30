// Un avis de la cloche, en mots (1.390.479 ; web/console/src/avis.ts, adresses.ts ; docs/console.md) : de qui il s'agit, ce qui s'est passé, où il mène ; le
// nombre de la pastille et du titre de l'onglet ; et les quatre pages que chaque rôle garde sous le pouce.
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import { EN_BAS, menuDe } from '../../web/console/src/adresses.ts';
import { avisEnMots, nomsEnMots, pastille, titreDOnglet, type Avis, type Client } from '../../web/console/src/avis.ts';

const net = (x: string | null) => (x ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ');
const c = (n: number, o: Partial<Client> = {}): Client => ({ id: `e${n}`, nom: ['Café Le Patio', 'Studio Lumen', 'Spa Jasmin', 'Garage Belvédère'][n] ?? `Client ${n}`, cabinet: false, ...o });
const base = { cle: 'x', le: '2026-12-29T08:00:00.000Z', neuf: true };
const dit = (a: Avis) => { const d = avisEnMots(a); return [net(d.titre), net(d.dit), net(d.note), d.href, d.ton]; };

describe('un avis, en mots', () => {
  it('un client qui attend : ce qu\'il a écrit, qui, et si on la lui a confiée ; urgente, il passe en rouge ; il mène à sa conversation', () => {
    const client = { ...base, sorte: 'client' as const, demande: 'd1', numero: 12, client: c(0), par: 'Yosra Khelifi', sujet: 'La caisse n\'imprime plus' };
    expect(dit({ ...client, urgente: false, confiePar: null })).toEqual(['Café Le Patio', 'Attend ta réponse : « La caisse n\'imprime plus ».', 'Yosra Khelifi', '#/support?demande=d1', 'attend']);
    expect(dit({ ...client, urgente: true, confiePar: 'Nour Ayari' })).toEqual(['Café Le Patio', 'Attend ta réponse : « La caisse n\'imprime plus ».', 'Yosra Khelifi · urgente · confiée par Nour Ayari', '#/support?demande=d1', 'mal']);
  });
  it('ce qu\'on lui confie : une demande mène à sa conversation, des lignes à « Aujourd\'hui », sous « À moi »', () => {
    const confie = { ...base, sorte: 'confie' as const, numero: null, par: 'Nour Ayari', sujet: null };
    expect(dit({ ...confie, demande: 'd1', numero: 12, clients: [c(0)], n: 1, sujet: 'Changer mon logo' })).toEqual(['Café Le Patio', 'Nour Ayari t\'a confié sa demande : « Changer mon logo ».', '', '#/support?demande=d1', 'calme']);
    expect(dit({ ...confie, demande: null, clients: [c(0)], n: 1 })).toEqual(['Café Le Patio', 'Nour Ayari te l\'a confié.', '', '#/?pour=moi', 'calme']);
    expect(dit({ ...confie, demande: null, clients: [c(0), c(1), c(2), c(3)], n: 6 })).toEqual(['4 clients', 'Nour Ayari te les a confiés : Café Le Patio, Studio Lumen et 2 autres.', '', '#/?pour=moi', 'calme']);
    expect([dit({ ...confie, demande: null, clients: [], n: 1 })[0], dit({ ...confie, demande: null, clients: [], n: 3 }).slice(0, 2)]).toEqual(['Une ligne du service', ['3 lignes du service', 'Nour Ayari te les a confiées.']]);
  });
  it('une inscription, une offre, une alerte : chacune mène à son écran, un cabinet à sa fiche', () => {
    expect(dit({ ...base, sorte: 'inscrit', client: c(0) })).toEqual(['Café Le Patio', 'Vient de s\'inscrire.', '', '#/clients/e0', 'bon']);
    expect(dit({ ...base, sorte: 'inscrit', client: c(1, { cabinet: true }) })).toEqual(['Studio Lumen', 'Un cabinet vient de s\'inscrire.', '', '#/cabinets/e1', 'bon']);
    expect(dit({ ...base, sorte: 'offre', client: c(0) })).toEqual(['Café Le Patio', 'A choisi son offre.', '', '#/clients/e0', 'bon']);
    expect(dit({ ...base, sorte: 'service', titre: 'des factures attendent' })).toEqual(['Des factures attendent', 'Alerte grave du service.', '', '#/service/incidents?sujet=alerte', 'mal']);
  });
  it('des noms : deux, et combien d\'autres ; à trois, on les dit tous', () => {
    expect([[c(0)], [c(0), c(1)], [c(0), c(1), c(2)], [c(0), c(1), c(2), c(3)]].map((x) => net(nomsEnMots(x)))).toEqual(['Café Le Patio', 'Café Le Patio et Studio Lumen', 'Café Le Patio, Studio Lumen et Spa Jasmin', 'Café Le Patio, Studio Lumen et 2 autres']);
  });
  it('le nombre tient dans sa pastille, et se lit d\'un autre onglet', () => {
    expect([pastille(1), pastille(9), pastille(10), pastille(240)]).toEqual(['1', '9', '9+', '9+']);
    expect([titreDOnglet(0), titreDOnglet(3), titreDOnglet(12)]).toEqual(['Console de SkanFact', '(3) Console de SkanFact', '(9+) Console de SkanFact']);
  });
});

describe('sous le pouce', () => {
  it('chaque rôle y garde quatre pages, toutes dans son menu : « Aujourd\'hui » d\'abord', () => {
    for (const role of ['direction', 'support', 'technique'] as const) {
      const menu = menuDe(role).map((r) => r.cle);
      expect(EN_BAS[role]).toHaveLength(4);
      expect(EN_BAS[role][0]).toBe('aujourdhui');
      expect(EN_BAS[role].filter((x) => !menu.includes(x)), role).toEqual([]);
    }
  });
});
