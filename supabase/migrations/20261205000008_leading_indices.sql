-- Leading world indices for the market overview. On the free Twelve Data plan index symbols
-- are not returned, so each benchmark is tracked through a liquid ETF (labelled as such in the UI).
alter table public.market_indices add column if not exists grp text not null default 'other';
insert into public.market_indices(key, symbol, name, kind, currency, tracks, sort_order, grp) values
  ('SPY',  'SPY',  'S&P 500',              'etf', 'USD', 'S&P 500', 10, 'us'),
  ('QQQ',  'QQQ',  'NASDAQ 100',           'etf', 'USD', 'Nasdaq 100', 11, 'us'),
  ('DIA',  'DIA',  'Dow Jones',            'etf', 'USD', 'Dow Jones Industrial Average', 12, 'us'),
  ('IWM',  'IWM',  'Russell 2000',         'etf', 'USD', 'Russell 2000', 13, 'us'),
  ('URTH', 'URTH', 'MSCI World',           'etf', 'USD', 'MSCI World', 20, 'global'),
  ('VGK',  'VGK',  'אירופה',               'etf', 'USD', 'FTSE Developed Europe', 21, 'global'),
  ('EWJ',  'EWJ',  'יפן',                  'etf', 'USD', 'MSCI Japan', 22, 'global'),
  ('EEM',  'EEM',  'שווקים מתעוררים',      'etf', 'USD', 'MSCI Emerging Markets', 23, 'global'),
  ('EIS',  'EIS',  'ישראל',                'etf', 'USD', 'MSCI Israel Capped', 24, 'global'),
  ('GLD',  'GLD',  'זהב',                  'etf', 'USD', 'מחיר הזהב', 30, 'commodity'),
  ('USO',  'USO',  'נפט',                  'etf', 'USD', 'חוזי נפט WTI', 31, 'commodity')
on conflict (key) do update set symbol = excluded.symbol, name = excluded.name, kind = excluded.kind, tracks = excluded.tracks,
  sort_order = excluded.sort_order, grp = excluded.grp, enabled = true;
update public.market_indices set grp = 'fx' where kind = 'fx';
update public.market_indices set grp = 'crypto', sort_order = 40 where key = 'BTCUSD';
update public.market_indices set grp = 'us' where key in ('SPX','NDX','DJI');
update public.market_indices set enabled = false where key = 'GBPILS'; -- already fetched by the FX job; saves credits
