// 1.390.110 — La revue indépendante du 30/11/2026, issues #20, #24, #26, #28 : la sortie notée après le bulletin, les gestes
// d'équipe en pleine saisie, la pièce validée modifiée, le mandat changé ou archivé, le bandeau « fait sur un autre poste ».
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.resolve(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const tranche = (src: string, debut: string, fin: string) => {
  const i = src.indexOf(debut); expect(i, debut).toBeGreaterThan(0);
  const j = src.indexOf(fin, i); expect(j, fin).toBeGreaterThan(i);
  return src.slice(i, j);
};

describe('1.390.110 — les bloquants des issues #20 à #28', () => {
  it('une sortie notée après le bulletin du mois le refait, ou dit qu\'il ne bougera plus (SOCIAL-1, entreprise)', () => {
    const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');
    const f = tranche(app, 'function sortieFenetre(e, done, opts) {', 'function renouvelerCdd(');
    expect(f).toContain("const b = bulletinDuDepart(e, d), fige = b && (b.paidDate || b.valideLe || C.isClosedDate(data, C.payslipDate(b)));");
    expect(f).toContain("l'indemnité ne s'y ajoute plus");
    expect(f).toContain('déjà établi : il est refait à l\'enregistrement');
    expect(f).toContain('.filter((p, i, t) => p && t.indexOf(p) === i && !p.paidDate && !p.valideLe && !C.isClosedDate(data, C.payslipDate(p)));');
    expect(f).toContain("p.bonuses = (p.bonuses || []).filter(l => !(l && l.conges)).concat((f.bonuses || []).filter(l => l && l.conges));");
    // le refait vient APRÈS la date posée, sinon le constructeur ne voit pas la sortie
    expect(f.indexOf('x.endDate = v.endDate;')).toBeLessThan(f.indexOf('touches.forEach(p => {'));
  });

  it('au Cabinet, le volet du départ dit qu\'un bulletin du mois existe déjà sans l\'indemnité (SOCIAL-1)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain('const sansIndemnite = bulMois && ic.montant > 0 && !(bulMois.primes || []).some(p => p && p.conges);');
    expect(cab).toContain('id="pa-depart-avis"');
    expect(cab).toContain('</table>${avisBul}</div>');
  });

  it('confier un dossier ou retirer quelqu\'un dit ce qui est en cours chez cette personne (CAB2-7)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain("le suit aujourd'hui : une pièce en cours de frappe ne s'enregistrera pas");
    expect(tranche(cab, 'async function retirerCollaborateur(c) {', '\n  }\n')).toContain('Ses écritures au brouillard restent dans le livre de chaque dossier.');
    expect(lire('modules/socle/aide/cabguide.js')).not.toContain('la direction du cabinet');
  });

  it('une pièce validée modifiée ne se dit plus « validée » en attendant le serveur (PONT-2)', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain("return sig === signatureAchat(stored) ? x : { ...x, statut: 'brouillard', corrigee: { numero: x.numero } };");
    expect(app).toContain('const st = purchaseById(p.id); if (st) signaturesValidees.set(p.id, signatureAchat(st));');
  });

  it('changer ce qu\'on confie prévient le cabinet ; archiver cite le vrai mandat (PONT-3, PONT-8)', () => {
    const pont = lireEcran('plateforme/pont.js');
    expect(pont).toContain("await appel('POST', '/messages', { cote: 'entreprise', texte: `J'ai changé ce que je te confie.");
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain("ce que le mandat te confie (${esc(confie.join(', ') || 'la comptabilité')}) reste dû");
    expect(cab).not.toContain('ce que le mandat te confie (les déclarations, la saisie, la paie)');
  });

  it('le bandeau « fait sur un autre poste » reste d\'une page à l\'autre et compte les clients (ROB-3)', () => {
    const app = lireEcran('v10/app.js');
    expect(app).toContain("window.addEventListener('hashchange', () => { if (ailleursVu) setTimeout(poserAilleurs, 60); });");
    expect(app).toContain('if (d.n > 0) ailleursVu = d;');
    expect(app).toContain("d.clients > 0 ? `${pl(d.clients, 'fiche client', 'fiches clients')}` : ''");
    // (1.390.386) Ce qu'une caisse ouverte suit déjà ne se redit pas : le compte part des mêmes fiches, sans elles.
    const pont = lireEcran('plateforme/pont.js');
    expect(pont).toContain('neufs = (r.objets || []).filter((/** @type {any} */ o) => autreRev(o) && !suivi(o))');
    expect(pont).toContain("clients: de('clients')");
  });
});
