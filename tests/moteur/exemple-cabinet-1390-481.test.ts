// Le dossier d'exemple du Cabinet, chargé en janvier (1.390.481) : l'exercice « en cours » d'un cabinet est alors celui qui finit. Au 4 janvier 2027, il
// montrait 2027 (trois pièces, aucun relevé) et 2026 déjà clôturé, avec décembre encore à déclarer. Ici, un faux serveur note ce que l'exemple écrit.
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

type Ligne = { compte: string; debit?: string | number; credit?: string | number };
type Ecriture = { date: string; journal: string; piece: string; libelle: string; lignes: Ligne[]; validee?: boolean };
type Geste = Record<string, unknown> & { annee?: number; periode?: string; quoi?: string };

async function charger(jour: string) {
  const ecritures: Ecriture[] = [], gestes: [string, Geste][] = [];
  let n = 0;
  const livre = () => ({ ecritures: ecritures.map((e, i) => ({ id: String(i), ...e })) });
  // Ce que le serveur répond à ces gestes-là ; les autres se notent et ne rendent rien.
  const reponses: Record<string, (o: Geste) => unknown> = {
    validerLot: (o) => { for (const e of ecritures) if (!o.mois || e.date.startsWith(String(o.mois))) e.validee = true; return { livre: livre() }; },
    saveSalarie: () => ({ salarie: { id: `s${++n}` } }), saveBulletin: () => ({ bulletin: { id: `b${++n}` } }), ajouterReleve: () => ({ releve: { id: `r${++n}` } }),
    ecrireDeclaration: () => ({ livre: livre(), id: 'x' }),
  };
  const api = new Proxy({}, { get: (_t, nom: string) => async (o: Geste) => { gestes.push([nom, o]); return reponses[nom]?.(o) ?? {}; } });
  const appel = async (methode: string, chemin: string, corps?: { pieces?: { ecriture: Ecriture }[]; jusqua?: string }) => {
    if (chemin.endsWith('/exemple')) return { entreprise: 'e1' };
    if (chemin.endsWith('/ecritures/lot')) { for (const p of corps?.pieces ?? []) ecritures.push({ ...p.ecriture }); return { resultats: (corps?.pieces ?? []).map(() => ({ statut: 'ajoutee' })) }; }
    if (chemin.endsWith('/valider')) gestes.push(['fermer', { periode: String(corps?.jusqua) }]);
    return { methode };
  };
  const bac: Record<string, unknown> = { crypto: webcrypto, TextEncoder, Uint8Array, Intl };
  bac.window = bac;
  vm.createContext(bac);
  vm.runInContext(lireEcran('plateforme/exemple-cabinet.js'), bac, { filename: 'exemple-cabinet.js' });
  await (bac.SkanExempleCabinet as { charger: (o: object) => Promise<unknown> }).charger({ api, appel, cabinet: 'c1', jour });
  const de = (nom: string) => gestes.filter(([g]) => g === nom).map(([, o]) => o);
  return { ecritures, de };
}

describe('l\'exemple du Cabinet en janvier (1.390.481)', () => {
  it('au 4 janvier, l\'année qui finit est tenue jusqu\'à décembre, qui reste à déclarer ; rien n\'est daté de l\'année neuve, sauf ce qui s\'y paie', async () => {
    const { ecritures, de } = await charger('2027-01-04');
    expect(de('cloturer').map((x) => x.annee)).toEqual([2025]);
    expect([...new Set(ecritures.map((e) => e.date.slice(0, 4)))].sort()).toEqual(['2025', '2026']);
    expect(new Set(ecritures.filter((e) => e.date.startsWith('2026')).map((e) => e.date.slice(5, 7))).size).toBe(12);
    // Déclarée jusqu'à novembre : décembre se prépare maintenant.
    expect(de('pointerDeclaration').filter((x) => x.quoi === 'deposee').map((x) => x.periode).at(-1)).toBe('2026-11');
    expect(de('pointerDeclaration').some((x) => x.periode === '2026-12')).toBe(false);
    // Les dernières pièces de décembre attendent au brouillard, et la période ne se ferme pas par-dessus elles.
    const attend = ecritures.filter((e) => !e.validee);
    expect(attend.map((e) => [e.date, e.journal])).toEqual([['2026-12-31', 'VT'], ['2026-12-20', 'VT'], ['2026-12-25', 'VT'], ['2026-12-18', 'AC']]);
    expect(de('fermer').map((x) => x.periode)).not.toContain('2026-12-31');
    // Deux relevés : novembre rapproché, décembre à rapprocher, avec les agios du trimestre qui vient de finir.
    const releves = de('ajouterReleve').map((x) => x.releve as { fichier: string; lignes: { libelle: string }[] });
    expect(releves.map((r) => r.fichier)).toEqual(['Releve_BIAT_11-2026.pdf', 'Releve_BIAT_12-2026.pdf']);
    expect(de('rapprocherAuto').length).toBe(1);
    expect(releves[1]?.lignes.at(-1)?.libelle).toBe('AGIOS DEBITEURS 4E TRIMESTRE');
  });

  it('les autres mois gardent leur exemple : l\'année du jour, tenue jusqu\'au mois dernier', async () => {
    const { ecritures, de } = await charger('2027-02-10');
    expect(de('cloturer').map((x) => x.annee)).toEqual([2026]);
    expect(ecritures.filter((e) => !e.validee).every((e) => e.date.startsWith('2027-02'))).toBe(true);
    const mars = await charger('2027-03-20');
    expect(mars.de('ajouterReleve').map((x) => (x.releve as { fichier: string }).fichier)).toEqual(['Releve_BIAT_01-2027.pdf', 'Releve_BIAT_02-2027.pdf']);
    expect(mars.de('pointerDeclaration').filter((x) => x.quoi === 'deposee').map((x) => x.periode).at(-1)).toBe('2027-01');
  });
});
