-- 0337 — Les monnaies que l'écran propose, et celles que la Banque centrale cote (1.390.504 ; docs/achats.md, « Les monnaies »).
--
-- La base n'en connaissait que trois (0004) ; l'écran en proposait sept. Un achat en livres sterling, en francs suisses, en dirhams ou en dinars algériens se
-- tapait donc jusqu'au bout, puis se refusait (« pas encore connue du serveur »). Les voici, avec le yuan et tout ce que la Banque centrale de Tunisie cote en
-- dinars (bct.gov.tn, table du 29/12/2026), la livre turque et la livre égyptienne en plus. Les mêmes que l'écran (`MONNAIES`, core-1.js) : un essai les compare.
--
-- Les décimales de la norme ISO 4217 : trois pour les dinars libyen, koweïtien et de Bahreïn et le rial omanais, aucune pour le yen, deux pour les autres.
-- Le symbole est celui qu'on lit sans se tromper : « ¥ » se lit yuan ou yen, « £ » s'écrit aussi pour l'Égypte ; ces monnaies-là gardent leur code.
alter table socle.devise no force row level security;
insert into socle.devise (code, symbole, decimales, nom) values
  ('GBP', '£', 2, 'Livre sterling'), ('CHF', 'CHF', 2, 'Franc suisse'), ('MAD', 'MAD', 2, 'Dirham marocain'), ('DZD', 'DZD', 2, 'Dinar algérien'),
  ('CNY', 'CNY', 2, 'Yuan chinois'), ('TRY', 'TRY', 2, 'Livre turque'), ('LYD', 'LYD', 3, 'Dinar libyen'), ('AED', 'AED', 2, 'Dirham des Émirats'),
  ('SAR', 'SAR', 2, 'Riyal saoudien'), ('QAR', 'QAR', 2, 'Riyal du Qatar'), ('KWD', 'KWD', 3, 'Dinar koweïtien'), ('BHD', 'BHD', 3, 'Dinar de Bahreïn'),
  ('OMR', 'OMR', 3, 'Rial omanais'), ('EGP', 'EGP', 2, 'Livre égyptienne'), ('MRU', 'MRU', 2, 'Ouguiya de Mauritanie'), ('CAD', 'CAD', 2, 'Dollar canadien'),
  ('JPY', 'JPY', 0, 'Yen japonais'), ('SEK', 'SEK', 2, 'Couronne suédoise'), ('NOK', 'NOK', 2, 'Couronne norvégienne'), ('DKK', 'DKK', 2, 'Couronne danoise');
alter table socle.devise force row level security;
