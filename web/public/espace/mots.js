// @ts-check
// Les mots de l'espace du client (1.390.388, E11 ; docs/espace-client.md). Celui qui lit ces pages est le CLIENT de
// l'entreprise, pas un utilisateur de SkanFact : on lui dit « vous », et l'anglais quand tout ce qu'on lui montre est en
// anglais. La langue se déduit des pièces, jamais de sa fiche (elle reste dans l'entreprise). Les deux langues ont les mêmes
// clés : tests/web/espace-langue-1390-388.test.ts le vérifie.
(function () {
  'use strict';
  /** @typedef {string} S */
  // « d'Olfa », « de Yasmine », « qu'Hôtel Marhaba » : la règle du moteur (compta-1.js), que la page charge avant ces mots.
  const deNom = (/** @type {S} */ nom) => /** @type {any} */ (window).SkanCompta.deNom(nom);
  const queNom = (/** @type {S} */ nom) => /** @type {any} */ (window).SkanCompta.queNom(nom);
  const fr = {
    ouverture: 'Ouverture de votre espace…', onglet: 'espace client', reessayer: 'Réessayer',
    a_payer: 'À payer', en_retard: 'En retard', partielle: 'Payée en partie', payee: 'Payée', annulee: 'Annulée',
    en_attente: 'En attente de votre réponse', accepte: 'Accepté', refuse: 'Refusé', expire: 'Expiré',
    espaceDe: (/** @type {S} */ nom) => `Espace ${deNom(nom || 'votre compte')}`, lien: 'Lien personnel · aucun mot de passe · tout est en lecture',
    deuxPoints: '\u00a0: ', paye: 'Payé', avoirs: 'Avoirs', avoir: 'Avoir', montant: 'Montant', date: 'Date',
    echeance: 'Échéance', echeanceCourt: 'éch. ', valable: 'Valable jusqu\'au', valableCourt: 'jusqu\'au ',
    ouverte: 'Ouverte', ouvert: 'Ouvert', voir: 'Voir',
    vousDevez: 'Vous devez', rienAPayer: 'Rien à payer', merci: 'Merci !',
    dues: (/** @type {number} */ n, /** @type {S} */ le) => `${n > 1 ? `${n} factures` : '1 facture'} à payer${le ? ` · échéance le ${le}` : ''}`,
    votrePiece: 'Votre pièce', vosPieces: 'Vos pièces', vosDevis: 'Vos devis', toutes: 'toutes', douzeMois: 'les 12 derniers mois', aucune: 'Aucune pièce émise pour le moment.',
    plusAnciennes: (/** @type {number} */ n) => (n > 1 ? `Voir les ${n} plus anciennes` : 'Voir la plus ancienne'),
    autresDevis: (/** @type {number} */ n) => (n > 1 ? `voir les ${n} autres` : 'voir l\'autre'),
    aVousRendre: 'À vous rendre', dontCredit: (/** @type {S} */ somme) => `${somme} à votre crédit`,
    rendreDit: (/** @type {S} */ qui) => `${qui} vous le rend, ou le déduit d'une prochaine facture.`,
    reste: 'Reste à payer', payer: (/** @type {S} */ somme) => `Payer ${somme} en ligne`,
    parCarte: (/** @type {S} */ qui) => `Par carte bancaire, chez le prestataire de paiement ${deNom(qui)}. Vous revenez ici après le paiement.`,
    regler: (/** @type {S} */ qui) => `Pour la régler, ${qui} vous indique comment sur la facture (virement, chèque…).`,
    avoirDit: 'Il diminue ce que vous devez.', rienSurPiece: 'Rien à payer sur cette pièce.',
    retenue: (/** @type {S} */ somme, /** @type {S} */ qui) => `La retenue à la source (${somme}) est déjà déduite : vous payez le net. Votre attestation de retenue se remet à ${qui}.`,
    pdf: 'Enregistrer en PDF', efacture: 'Fichier El Fatoora (XML)', efactureDit: 'La facture validée par la TTN (El Fatoora) : c\'est elle qui fait foi.',
    devis: 'Devis', valableAu: (/** @type {S} */ le) => ` · valable jusqu'au ${le}`, expireLe: (/** @type {S} */ le) => `Expiré le ${le}`,
    accepter: 'Pour l\'accepter, le devis dit comment (ses conditions) : rien ne change d\'ici.',
    accepteDit: (/** @type {S} */ qui) => `${qui} a bien noté votre accord.`,
    refuseDit: (/** @type {S} */ qui) => `Pour revenir sur votre réponse, écrivez à ${qui}.`,
    expireDit: (/** @type {S} */ qui) => `Pour en recevoir un à jour, écrivez à ${qui}.`,
    piedPieces: (/** @type {S} */ qui, /** @type {boolean} */ devis) => `Cette page montre les pièces ${queNom(qui)} a émises pour vous${devis ? ', et ses devis' : ''}. Pour une question, écrivez-lui directement.`,
    piedPiece: (/** @type {S} */ qui) => `Cette page montre la pièce ${queNom(qui)} a émise pour vous. Pour une question, écrivez-lui directement.`,
    piedDevis: (/** @type {S} */ qui) => `Cette page montre le devis ${queNom(qui)} vous a envoyé. Pour une question, écrivez-lui directement.`,
    coupure: 'Le serveur ne répond pas : vérifiez votre connexion, puis réessayez.',
    payerRefus: 'Le paiement en ligne ne répond pas : réessayez dans un instant, ou réglez autrement.', fichierRefus: 'Le fichier ne vient pas : réessayez dans un instant.',
    refus_rien_a_payer: 'Il ne reste rien à payer sur cette facture.',
    refus_pas_en_ligne: 'Cette entreprise ne propose pas le paiement en ligne : écrivez-lui pour régler autrement.',
    refus_devise: 'Le paiement en ligne se fait en dinars : cette facture est dans une autre devise, écrivez à l\'entreprise pour la régler.',
    incomplet: 'Ce lien est incomplet.', incompletSuite: 'Ouvrez-le tel qu\'il vous a été envoyé, en entier.',
    muet: 'Le serveur ne répond pas.', muetSuite: 'Vérifiez votre connexion, puis réessayez.',
    ferme: 'Ce lien ne s\'ouvre pas.', lienMort: 'Ce lien n\'est plus valable : demandez un nouveau lien à l\'entreprise qui vous l\'a envoyé.',
    instant: 'Réessayez dans un instant.', trop: 'Trop d\'essais à la suite : réessayez dans quelques minutes.',
    pasEnvoyee: 'Cette pièce n\'est pas encore envoyée.', demandez: (/** @type {S} */ qui) => `Demandez-la à ${qui || 'l\'entreprise qui vous a envoyé ce lien'}.`,
    // Le retour d'un paiement (retour.js).
    r_titre: 'Paiement en ligne', r_verification: 'Vérification du paiement…', r_ici: 'votre espace', r_revenir: 'Revenir à votre espace', r_fermer: 'Vous pouvez fermer cette page, et rouvrir le lien que l\'entreprise vous a donné.',
    r_facture: 'Facture', r_moyen: 'Moyen', r_enLigne: 'Paiement en ligne', r_etat: 'État', r_pied: 'État lu auprès du prestataire de paiement · SkanFact',
    r_muet: 'Le serveur ne répond pas', r_muetDit: 'Vérifiez votre connexion, puis rechargez cette page : votre paiement sera vérifié.',
    r_introuvable: 'Paiement introuvable', r_introuvableDit: 'SkanFact ne retrouve pas ce paiement : rien n\'a été enregistré.',
    r_recu: 'Paiement reçu', r_recuDit: (/** @type {S} */ num) => `Merci ! La facture ${num} est réglée.`, r_recuSuite: 'La facture est marquée payée dans votre espace.',
    r_refuse: 'Paiement non accepté', r_refuseDit: (/** @type {S} */ somme) => `Ce paiement de ${somme} n'est pas enregistré : écrivez à l'entreprise.`, r_refusePastille: 'Refusé',
    r_echoue: 'Paiement non abouti', r_echoueDit: (/** @type {S} */ somme, /** @type {S} */ ici) => `Le paiement de ${somme} n'a pas abouti : il n'est pas enregistré. Vous pouvez réessayer depuis ${ici}.`, r_echouePastille: 'Non abouti',
    r_cours: 'Confirmation en cours…', r_coursDit: (/** @type {S} */ somme, /** @type {S} */ num) => `Le prestataire confirme votre paiement de ${somme} pour la facture ${num}.`, r_coursPastille: 'En cours',
    r_attente: 'Confirmation en attente', r_attenteDit: (/** @type {S} */ somme) => `Le prestataire n'a pas encore confirmé votre paiement de ${somme}. S'il est confirmé, il s'enregistrera tout seul sur la facture.`, r_attentePastille: 'En attente',
    r_incomplet: 'Lien de retour incomplet', r_incompletDit: 'Il manque la référence du paiement : cette page ne peut pas le vérifier.',
  };
  /** @type {typeof fr} */
  const en = {
    ouverture: 'Opening your documents…', onglet: 'your documents', reessayer: 'Try again',
    a_payer: 'To pay', en_retard: 'Overdue', partielle: 'Partly paid', payee: 'Paid', annulee: 'Cancelled',
    en_attente: 'Awaiting your reply', accepte: 'Accepted', refuse: 'Declined', expire: 'Expired',
    espaceDe: (nom) => (nom ? `Documents for ${nom}` : 'Your documents'), lien: 'Personal link · no password · read-only',
    deuxPoints: ': ', paye: 'Paid', avoirs: 'Credit notes', avoir: 'Credit note', montant: 'Amount', date: 'Date',
    echeance: 'Due date', echeanceCourt: 'due ', valable: 'Valid until', valableCourt: 'until ',
    ouverte: 'Open', ouvert: 'Open', voir: 'View',
    vousDevez: 'You owe', rienAPayer: 'Nothing to pay', merci: 'Thank you!',
    dues: (n, le) => `${n > 1 ? `${n} invoices` : '1 invoice'} to pay${le ? ` · due on ${le}` : ''}`,
    votrePiece: 'Your document', vosPieces: 'Your documents', vosDevis: 'Your quotes', toutes: 'all', douzeMois: 'last 12 months', aucune: 'No document issued yet.',
    plusAnciennes: (n) => (n > 1 ? `View the ${n} older ones` : 'View the older one'),
    autresDevis: (n) => (n > 1 ? `view the ${n} others` : 'view the other one'),
    aVousRendre: 'To be returned to you', dontCredit: (somme) => `${somme} in your favour`,
    rendreDit: (qui) => `${qui} will return it to you, or deduct it from a future invoice.`,
    reste: 'Left to pay', payer: (somme) => `Pay ${somme} online`,
    parCarte: (qui) => `By bank card, with the payment provider of ${qui}. You come back here after paying.`,
    regler: (qui) => `To pay it, ${qui} tells you how on the invoice (bank transfer, cheque…).`,
    avoirDit: 'It reduces what you owe.', rienSurPiece: 'Nothing to pay on this document.',
    retenue: (somme, qui) => `The withholding tax (${somme}) is already deducted: you pay the net amount. Your withholding certificate goes to ${qui}.`,
    pdf: 'Save as PDF', efacture: 'El Fatoora file (XML)', efactureDit: 'The invoice validated by TTN (El Fatoora): this file is the legal original.',
    devis: 'Quote', valableAu: (le) => ` · valid until ${le}`, expireLe: (le) => `Expired on ${le}`,
    accepter: 'The quote says how to accept it (its terms): nothing changes from this page.',
    accepteDit: (qui) => `${qui} has recorded your agreement.`,
    refuseDit: (qui) => `To change your answer, please write to ${qui}.`,
    expireDit: (qui) => `For an updated one, please write to ${qui}.`,
    piedPieces: (qui, devis) => `This page shows the documents ${qui} has issued to you${devis ? ', and its quotes' : ''}. For any question, please write to them directly.`,
    piedPiece: (qui) => `This page shows the document ${qui} has issued to you. For any question, please write to them directly.`,
    piedDevis: (qui) => `This page shows the quote ${qui} has sent you. For any question, please write to them directly.`,
    coupure: 'The server is not responding: check your connection, then try again.',
    payerRefus: 'Online payment is not available right now: try again in a moment, or pay another way.', fichierRefus: 'The file is not coming: try again in a moment.',
    refus_rien_a_payer: 'There is nothing left to pay on this invoice.',
    refus_pas_en_ligne: 'This company does not take online payments: please write to them to pay another way.',
    refus_devise: 'Online payment is in Tunisian dinars: this invoice is in another currency, please write to the company to pay it.',
    incomplet: 'This link is incomplete.', incompletSuite: 'Open it exactly as it was sent to you, in full.',
    muet: 'The server is not responding.', muetSuite: 'Check your connection, then try again.',
    ferme: 'This link does not open.', lienMort: 'This link is no longer valid: ask the company that sent it to you for a new one.',
    instant: 'Try again in a moment.', trop: 'Too many attempts in a row: try again in a few minutes.',
    pasEnvoyee: 'This document has not been sent yet.', demandez: (qui) => `Please ask ${qui || 'the company that sent you this link'} for it.`,
    r_titre: 'Online payment', r_verification: 'Checking your payment…', r_ici: 'your documents', r_revenir: 'Back to your documents', r_fermer: 'You can close this page, and open again the link the company gave you.',
    r_facture: 'Invoice', r_moyen: 'Method', r_enLigne: 'Online payment', r_etat: 'Status', r_pied: 'Status read from the payment provider · SkanFact',
    r_muet: 'The server is not responding', r_muetDit: 'Check your connection, then reload this page: your payment will be checked.',
    r_introuvable: 'Payment not found', r_introuvableDit: 'SkanFact cannot find this payment: nothing was recorded.',
    r_recu: 'Payment received', r_recuDit: (num) => `Thank you! Invoice ${num} is paid.`, r_recuSuite: 'The invoice is marked as paid in your documents.',
    r_refuse: 'Payment not accepted', r_refuseDit: (somme) => `This payment of ${somme} is not recorded: please write to the company.`, r_refusePastille: 'Declined',
    r_echoue: 'Payment not completed', r_echoueDit: (somme, ici) => `The payment of ${somme} did not go through: it is not recorded. You can try again from ${ici}.`, r_echouePastille: 'Not completed',
    r_cours: 'Confirmation in progress…', r_coursDit: (somme, num) => `The provider is confirming your payment of ${somme} for invoice ${num}.`, r_coursPastille: 'In progress',
    r_attente: 'Waiting for confirmation', r_attenteDit: (somme) => `The provider has not confirmed your payment of ${somme} yet. Once confirmed, it is recorded on the invoice by itself.`, r_attentePastille: 'Waiting',
    r_incomplet: 'Incomplete return link', r_incompletDit: 'The payment reference is missing: this page cannot check it.',
  };
  // Avant la réponse du serveur : un navigateur en français ou en arabe lit le français, la langue des affaires ici ; un
  // autre, l'anglais.
  const langues = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'fr'];
  /** @type {'fr' | 'en'} */ const duNavigateur = langues.some((x) => /^(fr|ar)\b/i.test(x)) ? 'fr' : 'en';
  /** @type {any} */ (window).SkanEspaceMots = { fr, en, duNavigateur };
})();
