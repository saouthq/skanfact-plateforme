// (1.390.504) Les monnaies que SkanFact tient, pour la lecture des factures : celles de l'écran (`CURRENCIES`, core.js) et de la base (`socle.devise`,
// 0004 et 0337). Un essai compare les trois (tests/v10/monnaies-1390-504.test.ts) : l'écran en proposait sept, la base en connaissait trois.
export const DEVISES_TENUES = ['TND', 'EUR', 'USD', 'GBP', 'CHF', 'MAD', 'DZD', 'CNY', 'TRY', 'LYD', 'AED', 'SAR', 'QAR', 'KWD', 'BHD', 'OMR', 'EGP', 'MRU', 'CAD', 'JPY', 'SEK', 'NOK', 'DKK'] as const;
// Leurs décimales, quand ce n'est pas deux (ISO 4217).
const DECIMALES: Record<string, number> = { TND: 3, LYD: 3, KWD: 3, BHD: 3, OMR: 3, JPY: 0 };
export const decimalesDe = (code: string): number => DECIMALES[code] ?? 2;
