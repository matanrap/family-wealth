-- US benchmarks on the free Twelve Data plan: the index symbols (SPX/NDX/DJI) are not
-- returned on Basic, so the overview uses the ETFs that track them and says so in the UI.
update public.market_indices set enabled = false where key in ('SPX','NDX','DJI');
insert into public.market_indices(key, symbol, name, kind, currency, tracks, sort_order) values
  ('SPY', 'SPY', 'S&P 500', 'etf', 'USD', 'S&P 500', 4),
  ('QQQ', 'QQQ', 'NASDAQ 100', 'etf', 'USD', 'Nasdaq 100', 5),
  ('DIA', 'DIA', 'Dow Jones', 'etf', 'USD', 'Dow Jones Industrial Average', 6),
  ('IWM', 'IWM', 'Russell 2000', 'etf', 'USD', 'Russell 2000', 7)
on conflict (key) do update set symbol = excluded.symbol, name = excluded.name, kind = excluded.kind, tracks = excluded.tracks, sort_order = excluded.sort_order, enabled = true;
update public.market_indices set sort_order = 9 where key = 'BTCUSD';
