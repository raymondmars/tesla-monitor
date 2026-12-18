-- 财务数据：从 SEC 10-Q / 10-K 的 XBRL 实例文件提取，按季度推算

-- 原始事实：每份财报一行一个数值。同一期间以最新申报为准（处理重述）
create table sec_xbrl_facts (
  accn          text not null,                 -- 申报编号
  form          text not null,                 -- 10-Q / 10-K
  filed         date not null,
  concept       text not null,                 -- 例：RevenueFromContractWithCustomerExcludingAssessedTax
  axis          text not null default '',      -- 维度轴，无维度为空
  member        text not null default '',      -- 维度成员（不含前缀），例：AutomotiveSalesMember
  period_start  date,                          -- 时点数（如现金）为空
  period_end    date not null,
  value         numeric not null
);
create unique index sec_xbrl_facts_key on sec_xbrl_facts
  (accn, concept, axis, member, period_end, coalesce(period_start, '0001-01-01'::date));
create index on sec_xbrl_facts (concept, axis, member, period_end);

insert into entities (id, kind, name, name_zh, parent_id) values
 ('rest_of_world', 'region', 'Rest of world', '其他地区', 'global')
on conflict (id) do nothing;

insert into metrics (key, name, unit, granularity, description) values
 ('fin.revenue.total',               '总收入',             'USD', 'quarter', null),
 ('fin.revenue.automotive_sales',    '汽车销售收入',       'USD', 'quarter', '不含碳积分和租赁'),
 ('fin.revenue.regulatory_credits',  '碳积分收入',         'USD', 'quarter', '出售给其他车企的监管积分，几乎没有成本'),
 ('fin.revenue.automotive_leasing',  '汽车租赁收入',       'USD', 'quarter', null),
 ('fin.revenue.energy',              '储能与光伏收入',     'USD', 'quarter', null),
 ('fin.revenue.services',            '服务及其他收入',     'USD', 'quarter', '超充、保险、维修、二手车、FSD 以外的软件等'),
 ('fin.revenue.region',              '地区收入',           'USD', 'quarter', '美国、中国、其他地区；其他 = 总收入 − 美国 − 中国'),
 ('fin.cost.total',                  '总营业成本',         'USD', 'quarter', null),
 ('fin.cost.automotive_sales',       '汽车销售成本',       'USD', 'quarter', null),
 ('fin.cost.automotive_leasing',     '汽车租赁成本',       'USD', 'quarter', null),
 ('fin.cost.energy',                 '储能与光伏成本',     'USD', 'quarter', null),
 ('fin.cost.services',               '服务及其他成本',     'USD', 'quarter', null),
 ('fin.gross_profit',                '毛利',               'USD', 'quarter', null),
 ('fin.operating_income',            '营业利润',           'USD', 'quarter', null),
 ('fin.net_income',                  '归母净利润',         'USD', 'quarter', null),
 ('fin.rd_expense',                  '研发费用',           'USD', 'quarter', null),
 ('fin.sga_expense',                 '销售及管理费用',     'USD', 'quarter', null),
 ('fin.operating_cash_flow',         '经营活动现金流',     'USD', 'quarter', '由年初至今累计值相减推算'),
 ('fin.capex',                       '资本开支',           'USD', 'quarter', '购建固定资产支付的现金'),
 ('fin.cash',                        '现金及现金等价物',   'USD', 'quarter', '季末余额'),
 ('fin.short_term_investments',      '短期投资',           'USD', 'quarter', '季末余额')
on conflict (key) do nothing;
