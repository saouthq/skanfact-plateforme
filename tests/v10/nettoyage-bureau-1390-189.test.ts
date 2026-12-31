// (1.390.189) Ce qui restait de l'application de bureau dans les écrans en ligne : le partage d'un dossier posé dans un
// emplacement commun, le renommage local du dossier, l'ouverture d'un fichier par le système, les PDF « joints » en
// silence à un e-mail (un lien de messagerie ne joint rien), l'option « Ouvrir le PDF après export », le chien de garde
// et le garde-fou d'erreur de l'ancienne fenêtre, l'achat de licence et la clé collée à la porte. Plus rien ne les appelle :
// ils sont retirés, avec leurs bulles et leurs explications de visite.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
// (1.390.512) Tous les écrans de l'entreprise, ceux qui se chargent à la demande compris : une page qui quitte app.js reste sous cette règle.
const ecrans = fs.readdirSync(path.join(RACINE, 'modules')).map((m) => `modules/${m}/ecrans/entreprise`).filter((d) => fs.existsSync(path.join(RACINE, d)))
  .flatMap((d) => fs.readdirSync(path.join(RACINE, d)).filter((f) => f.endsWith('.js')).map((f) => lire(`${d}/${f}`))).join('\n');

describe('(1.390.189) le code de l\'application de bureau a quitté les écrans', () => {
  it('les écrans de l\'entreprise n\'appellent plus aucun geste du bureau', () => {
    for (const mort of ['exportPdfSilent', 'openPath', 'showInFolder', 'ticketPdf', 'shareDossier', 'joinDossier', 'addDossier', 'renameDossier',
      'partagerDossier', 'rejoindreDossier', 'accorderNomDossier', 'onAlivePing', 'onFreezeNotice', 'supportErreur', 'supportInfo', 'openLog',
      'listBackups', 'peekBackup', 'restoreBackup', 'licenceSet', 'licenceMail', 'drawLicencePanel', 'verifierAchat', 'cleALaPorte',
      'openAfterExport', 'LICENCE_CONTACT', 'teif-montrer', 'sf-cle', 'sf-rejoindre', 'dm-share', 'dm-join']) {
      expect(ecrans.includes(mort), mort).toBe(false);
    }
  });
  it('un e-mail ne prétend plus joindre ce qu\'un navigateur ne joint pas', () => {
    expect(ecrans).not.toMatch(/\battachment:\s|attachments: att\b/);
    expect(ecrans).toContain('function messageOuvert(joint)');
    expect(ecrans).not.toMatch(/messageOuvert\(\w+, /);
    // Le bon de commande envoyé par e-mail se télécharge vraiment : le message dit de le joindre depuis les Téléchargements.
    // (celui de « Envoyer au fournisseur », suivi de son message ; « PDF » a le sien.)
    expect(ecrans).toMatch(/await bridge\.exportPdf\(html, nomPdfCF\(cmd\)\);\n\s*await bridge\.composeMail\(\{ to: sup\.email/);
  });
  it('le pont en ligne ne porte plus les gestes du partage de dossier', () => {
    const pont = lireEcran('plateforme/pont.js');
    for (const mort of ['shareDossier', 'joinDossier', 'renameDossier', 'const PARTAGE']) expect(pont.includes(mort), mort).toBe(false);
    expect(lireEcran('plateforme/pont-cabinet.js').includes('supportErreur')).toBe(false);
  });
  it('les bulles et les explications de visite des gestes retirés sont parties', () => {
    const guide = lire('modules/socle/aide/guide.js');
    for (const cle of ['doc.openAfterExport', 'lic.offre', 'lic.empreinteCle', 'lic.acheter', 'lic.commande', 'lic.cle', 'aide.probleme', 'aide.ideeQuoi', 'aide.ideeAujourdhui']) {
      expect(guide.includes(`'${cle}'`), cle).toBe(false);
    }
    const visites = lire('modules/socle/visites/visites.js');
    for (const id of ['#teif-montrer', '[data-acheter]', '#achat-verifier', '#lic-save', '#sup-what', '#idee-quoi']) expect(visites.includes(`b('${id}'`), id).toBe(false);
  });
});
