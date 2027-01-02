// (02/01/2027) « Ouvrir la page de Olfa », « Les impayés de Atelier… », « Ce que Amine recevra », « le bulletin d'Yasmine » : chaque écran avait sa propre règle
// d'élision, ou aucune. Une seule règle désormais (`deNom`, `queNom`, `deDevant` ; modules/socle/moteur/compta-1.js), et sa jumelle côté serveur (`{de:nom}`, textes/textes.ts) :
//   - une voyelle élide ; un y, seulement devant une consonne ; « ou » devant une voyelle se dit « w » ;
//   - un h, seulement dans les mots français où il est muet, ceux des enseignes ; jamais dans un prénom ;
//   - aucune phrase d'écran n'écrit « de ${nom} » ou « que ${nom} » à la main, quel que soit le nom de la variable (un salarié, un fournisseur, un mois) ;
//   - aucune phrase du catalogue (serveur, entrée, console) n'écrit « de {nom} » : tests/socle/catalogue-valeurs.test.ts.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { declarerTextes, motif, rendre } from '../../textes/index.ts';
import { remplir } from '../../serveur/v10/contrats.ts';
import { ELISION } from '../../textes/textes.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const RACINE = path.join(import.meta.dirname, '../..');
type Mots = { deNom: (n: unknown) => string; queNom: (n: unknown) => string; deDevant: (n: unknown) => string };
const compta = ecranDeLaPlateforme('compta.js') as Mots;
const core = ecranDeLaPlateforme('core.js') as Mots & { deLibelle: (n: string) => string; fillTemplate: (texte: string, valeurs: Record<string, string>) => string };

const ELIDENT = ['Olfa', 'Amine', 'Élodie', 'Imed', 'Oussama', 'Ubisoft', 'Yves', 'Œuvre du Sud', 'Ouest Bois', 'Ooredoo', 'Hôtel Marhaba', 'HOTEL DAR EL MARSA', 'Huilerie Zouari', 'Horizon Bleu',
  'Habitat Conseil', 'Hygiène Plus', 'Herboristerie du Lac', 'août 2026', 'octobre', 'avril', 'heures', 'émettre une facture', 'inviter', 'Usine 2'];
const NON = ['Yasmine', 'Youssef', 'Yosra', 'Hatem', 'Hamza', 'Habib', 'Houda', 'Hichem', 'Hédi', 'Hammamet Loisirs', 'Haute Couture Salma', 'Ouafa', 'Oueslati', 'Ouissem', 'Karim', 'Sarra', '3M', 'mars', 'juin 2026',
  'ce client', 'poser un réglage', 'hors taxe', 'IMG_8850.jpg', 'achat du 12.pdf', 'Écritures.xlsx', 'YT-91', 'OD-2026-000004', 'AB12']; // un fichier, une référence se citent tels quels

describe('un nom s\'élide, partout de la même façon', () => {
  it('« d\'Olfa », « de Yasmine », « d\'Hôtel Marhaba », « de Hatem » : la règle, pour « de » et pour « que »', () => {
    expect(ELIDENT.map((n) => compta.deNom(n))).toEqual(ELIDENT.map((n) => `d'${n}`));
    expect(NON.map((n) => compta.deNom(n))).toEqual(NON.map((n) => `de ${n}`));
    expect(ELIDENT.map((n) => compta.queNom(n))).toEqual(ELIDENT.map((n) => `qu'${n}`));
    expect(NON.map((n) => compta.queNom(n))).toEqual(NON.map((n) => `que ${n}`));
    // Un accent écrit en deux signes (un nom venu d'un Mac), une espace devant, un nom vide.
    for (const n of ['Élodie', 'Hôtel Marhaba'].map((x) => x.normalize('NFD'))) expect(compta.deNom(n)).toBe(`d'${n}`);
    expect([compta.deNom(' Olfa'), compta.deNom(''), compta.deNom(undefined), compta.deDevant('Olfa'), compta.deDevant('Yasmine')]).toEqual(['d\' Olfa', 'de ', 'de ', 'd\'', 'de ']);
    // L'entreprise lit la même par son moteur.
    for (const n of [...ELIDENT, ...NON]) expect([core.deNom(n), core.queNom(n), core.deDevant(n), core.deLibelle(n)], n).toEqual([compta.deNom(n), compta.queNom(n), compta.deDevant(n), compta.deNom(n)]);
  });

  it('les phrases du serveur élident comme les écrans', () => {
    declarerTextes({ 'essai.elision': 'changer le rôle {de:nom}', 'essai.elision_que': 'ce {que:nom} a choisi' });
    for (const n of [...ELIDENT, ...NON]) {
      expect(rendre(motif('essai.elision', { nom: n }), 'fr'), n).toBe(`Changer le rôle ${compta.deNom(n)}.`);
      expect(rendre(motif('essai.elision_que', { nom: n }), 'fr'), n).toBe(`Ce ${compta.queNom(n)} a choisi.`);
    }
    const source = fs.readFileSync(path.join(RACINE, 'modules/socle/moteur/compta-1.js'), 'utf8');
    expect(/const ELISION = (\/.*\/)i;/.exec(source)?.[1]).toBe(`/${ELISION.source}/`);
  });

  // « Période de {mois} », tapé une fois dans un contrat, s'écrivait « Période de août 2026 » sur la facture du client.
  it('un modèle rempli élide : « Période de {mois} » donne « Période d\'août 2026 », à l\'écran et sur le serveur', () => {
    const v = { mois: 'août 2026', client: 'Olfa', societe: 'Yasmine Démo', annee: '2026' };
    const attendu: Record<string, string> = {
      'Période de {mois}': 'Période d\'août 2026', 'De {mois} à {annee}': 'D\'août 2026 à 2026', '(de {mois})': '(d\'août 2026)', 'Ce que {client} doit': 'Ce qu\'Olfa doit',
      'Facture de {societe}': 'Facture de Yasmine Démo', 'Loyer — {mois}': 'Loyer — août 2026', 'Il possède {client}': 'Il possède Olfa', 'de {inconnu}, de {annee}': 'de {inconnu}, de 2026',
    };
    for (const [modele, dit] of Object.entries(attendu)) expect([core.fillTemplate(modele, v), remplir(modele, v)], modele).toEqual([dit, dit]);
  });

  it('aucun écran n\'écrit « de » ou « que » devant un nom sans cette règle', () => {
    // Ce qui nomme quelqu'un ou quelque chose, dans une expression.
    const NOM = /\b(name|nom|label|libelle|tiers|client|fournisseur|four|supplier|qui|prenoms?|societe|raisonSociale|salarie|employe|banque|compte|titre|email|membre|demandeur|ensemble|signe|who|quand)\b/i;
    // (02/01/2027) Et les noms composés : `employeeName`, `debiteurNom`, `supplierName(…)`, `nomDuClient(…)`, `approuvePar`, `MONTHS_LONG[…]` (« le bulletin de octobre »).
    const COMPOSE = /\w(?:Name|Nom|Label)\b|\b(?:nom|prenom|prenoms|label|client|mois)[A-Z]\w*|MONTHS_LONG|approuvePar|moisLabel|periodLabel|monthLabel/;
    // Ce qui commence par un nombre, le nom d'un fichier (« une photo lisible de facture.pdf »), la ligne d'un relevé citée telle quelle, et le mot d'un document (« en déduction de la facture »).
    const PERMIS = [/^(C\.money|argent|pct|pl|mo)\(/, /fichier\.nom|fichierSx\(|^nomFichierCl\(/, /^nom\(coupures/, /^x\.reste </, /^p\.faveur\.length/, /^nom \|\| 'la facture'$/, /^nomP$/, /^String\(l\.libelle/];
    const fichiers = ['modules', 'web/public'].flatMap((d) => fs.readdirSync(path.join(RACINE, d), { recursive: true }).map((f) => path.join(d, String(f))))
      .filter((f) => f.endsWith('.js') && !/\/tiers\/|\/(demo|guide|cabguide)\.js$/.test(f));
    expect(fichiers.length).toBeGreaterThan(100);
    const fautes: string[] = []; let vues = 0;
    for (const f of fichiers) {
      fs.readFileSync(path.join(RACINE, f), 'utf8').split('\n').forEach((ligne, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(ligne)) return;
        for (const m of ligne.matchAll(/\b([Dd]e|[Qq]ue|[Ll]orsque|[Pp]uisque|[Jj]usque) (?:<(?:b|strong|em|span|a|small)\b[^>]*>)*\$\{/g)) {
          const debut = m.index + m[0].length; let fin = debut, p = 1;
          while (fin < ligne.length && p) { const c = ligne[fin++]; p += c === '{' ? 1 : c === '}' ? -1 : 0; }
          const nu = ligne.slice(debut, fin - 1).replace(/^(?:h|esc|escapeHtml)\((.*)\)$/, '$1');
          vues++;
          // Une règle écrite sur place, pour un mois, garde ses deux branches (« d'octobre », « de mars »).
          if (!(NOM.test(nu) || COMPOSE.test(nu)) || PERMIS.some((r) => r.test(nu)) || /\$\{(?:nom|moisLong\(mp\))\}` : `$/.test(ligne.slice(Math.max(0, m.index - 24), m.index))) continue;
          fautes.push(`${f}:${String(i + 1)} : ${ligne.slice(Math.max(0, m.index - 30), fin).trim()}`);
        }
        if (/['"`][^'"`]*\b(de|que) ['"`] \+ (h\(|esc\()?[\w.]*\b(name|nom|prenom)\b/.test(ligne)) fautes.push(`${f}:${String(i + 1)} : ${ligne.trim().slice(0, 120)}`);
      });
    }
    expect(vues).toBeGreaterThan(300);
    expect(fautes).toEqual([]);
  });
});
