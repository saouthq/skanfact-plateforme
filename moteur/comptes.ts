// Le plan comptable par défaut : le compte de chaque rôle, celui de la v10 (`DEFAULT_ACCOUNTS`,
// core.js), qu'un test confronte à la v10 (docs/ecritures.md § 4). Ce sont des numéros du système
// comptable des entreprises, pas des taux : l'entreprise les remplace par les siens (`chartAccounts`
// de son dossier). À VÉRIFIER avec le comptable, comme dans la v10 : 706 ou 707 selon ce qu'on vend,
// le 22 des immobilisations, le 409 des avances.

export const PLAN_PAR_DEFAUT = {
  clients: '411',
  fournisseurs: '401',
  ventes: '706',
  // (1.318.0) Les ventes de marchandises (revendues telles qu'achetées) et de produits fabriqués : la base d'une ligne
  // y va selon sa nature (moteur/piece.ts) ; les prestations restent au compte des ventes. À VÉRIFIER avec le comptable.
  ventesMarchandises: '707',
  ventesProduits: '701',
  tvaCollectee: '4367',
  tvaDeductible: '4366',
  timbre: '4368',
  // (1.155.0) La FODEC collectée sur les produits fabriqués : À VÉRIFIER avec le comptable (le compte exact du plan).
  fodec: '4369',
  rsSubie: '4358',
  rsOperee: '4352',
  achatsStock: '607',
  charges: '606',
  immobilisations: '22',
  fraisAccessoires: '608',
  avancesFournisseurs: '409',
  banque: '532',
  caisse: '54',
  salairesBruts: '640',
  chargesPatronales: '645',
  personnel: '425',
  cnss: '4531',
  irpp: '4321',
  resultat: '13',
  tvaAPayer: '4365',
  fraisBancaires: '627',
  impots: '434',
  associes: '4421',
  emprunts: '16',
  // (1.357.7) La part d'une échéance d'emprunt qui est des intérêts : une charge. À VÉRIFIER avec le comptable.
  interets: '651',
  attente: '471',
  reportANouveau: '12',
  dotations: '681',
  amortissements: '28',
  vncCedee: '675',
  produitsCession: '775',
  taxesSalaires: '661',
  tfpFoprolos: '4335',
  stocks: '37',
  variationStocks: '603',
  // (1.390.470) La marchandise reçue dont la facture n'est pas arrivée, au 31 décembre ; contre-passée au 1er janvier.
  facturesNonParvenues: '408',
  subventions: '14',
  repriseSubventions: '739',
  pertesChange: '655',
  gainsChange: '755',
  // (1.390.394) Le millime qui solde une facture après un paiement. À VÉRIFIER avec le comptable (le sous-compte exact).
  ecartsPerte: '63',
  ecartsGain: '73',
  // (1.361.0) La traite reçue d'un client (ou remise à un fournisseur) avant son échéance : la créance quitte le 411 (la
  // dette, le 401) le jour de la traite, et la banque solde le 413 (le 403) à l'échéance. À VÉRIFIER avec le comptable.
  effetsARecevoir: '413',
  effetsAPayer: '403',
} as const;

export type RoleCompte = keyof typeof PLAN_PAR_DEFAUT;
export type Plan = Record<RoleCompte, string>;

// Un numéro de compte : des chiffres (et, pour un compte auxiliaire, le code du tiers accolé).
export const NUMERO_DE_COMPTE = /^[0-9A-Za-z]{1,20}$/;

// Le plan de l'entreprise : les défauts, remplacés par ce qu'elle a réglé (un réglage illisible ne
// remplace rien : la valeur qui ne fait rien, c'est garder le défaut).
export function planDeLEntreprise(regle: Record<string, unknown> | null | undefined): Plan {
  const plan: Plan = { ...PLAN_PAR_DEFAUT };
  for (const role of Object.keys(PLAN_PAR_DEFAUT) as RoleCompte[]) {
    const v = regle?.[role];
    const texte = typeof v === 'number' && Number.isInteger(v) && v > 0 ? String(v) : typeof v === 'string' ? v.trim() : '';
    if (NUMERO_DE_COMPTE.test(texte)) plan[role] = texte;
  }
  return plan;
}

// (1.390.354, essai B n° 1) Les rôles que le cabinet choisit pour un dossier (`rolesCabinet`, 1.390.282). Ils l'emportent sur
// le plan de l'entreprise quand elle lui a confié sa comptabilité (socle.comptes_du_cabinet) : un rôle inconnu ou un numéro
// illisible ne remplace rien. (1.390.396, N43) Tous ceux de la liste du dossier (`ROLES_DU_DOSSIER`, compta-1.js : la paie, les
// biens, l'attente, la clôture), avec le même compte par défaut : un essai compare les deux listes. Le crédit de TVA à reporter
// n'a pas de rôle ici : seul le Cabinet l'écrit.
export const ROLES_DU_CABINET = ['clients', 'fournisseurs', 'banque', 'caisse', 'attente', 'tvaDeductible', 'tvaCollectee', 'tvaAPayer', 'timbre', 'fodec', 'rsOperee', 'rsSubie',
  'personnel', 'cnss', 'irpp', 'tfpFoprolos', 'salairesBruts', 'chargesPatronales', 'taxesSalaires',
  'immobilisations', 'amortissements', 'dotations', 'vncCedee', 'produitsCession', 'stocks', 'variationStocks', 'resultat', 'reportANouveau'] as const satisfies readonly RoleCompte[];
export function planAvecLeCabinet(plan: Plan, roles: unknown): Plan {
  if (!roles || typeof roles !== 'object' || Array.isArray(roles)) return plan;
  const sortie: Plan = { ...plan };
  for (const role of ROLES_DU_CABINET) {
    const v = (roles as Record<string, unknown>)[role];
    const texte = typeof v === 'string' ? v.trim() : '';
    if (/^[0-9][0-9A-Za-z]{0,19}$/.test(texte)) sortie[role] = texte;
  }
  return sortie;
}
