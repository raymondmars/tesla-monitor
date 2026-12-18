-- 股价和总股数：用于计算市值，对照 2025 CEO 薪酬方案的市值目标

insert into sources (id, name, url, kind, priority, terms_note) values
 ('yahoo', 'Yahoo Finance 行情', 'https://finance.yahoo.com/quote/TSLA/history/', 'third_party', 40,
          '非官方公开接口（v8/finance/chart），每日收盘价；接口可能变更或限流')
on conflict (id) do nothing;

insert into metrics (key, name, unit, granularity, description) values
 ('market.share_price',  'TSLA 收盘价',   'USD',    'day',   '纳斯达克每日收盘价'),
 ('shares.outstanding',  '普通股总股数',  'shares', 'point', '10-Q / 10-K 封面披露的流通普通股数，时点为封面日期')
on conflict (key) do nothing;
