-- NHTSA 召回与缺陷调查（ODI）

insert into sources (id, name, url, kind, priority, terms_note) values
 ('nhtsa_recalls', 'NHTSA 召回（美国交通部开放数据）', 'https://data.transportation.gov/Automobiles/Recalls-Data/6axg-epim', 'official', 10, '美国政府公开数据，Socrata API'),
 ('nhtsa_odi',     'NHTSA 缺陷调查（ODI）', 'https://www.nhtsa.gov/research-data/datasets', 'official', 10, '美国政府公开数据，每日更新的平面文件')
on conflict (id) do nothing;

insert into metrics (key, name, unit, granularity, description) values
 ('nhtsa.recalls.count',         'NHTSA 召回次数（特斯拉）',     'recalls',       'month', '按 NHTSA 收到召回报告的月份'),
 ('nhtsa.recalls.vehicles',      'NHTSA 召回涉及车辆（特斯拉）', 'vehicles',      'month', '各次召回“可能受影响车辆数”之和，同一辆车可能被重复计算'),
 ('nhtsa.investigations.open',   'NHTSA 未结缺陷调查（特斯拉）', 'investigations','point', '按 ODI 调查编号去重')
on conflict (key) do nothing;

create table nhtsa_recalls (
  campaign_id          text primary key,         -- 例：26V558000
  received_date        date not null,
  subject              text,
  component            text,
  potentially_affected int,
  ota_remedy           boolean,                  -- 补救措施为 OTA 软件更新
  models               text[],                   -- 从召回描述中提取的车型
  defect_summary       text,
  consequence          text,
  corrective_action    text,
  url                  text,
  raw                  jsonb not null,
  snapshot_id          bigint references snapshots(id),
  first_seen_at        timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index on nhtsa_recalls (received_date desc);

create table nhtsa_investigations (
  action_number  text primary key,               -- 例：PE24031、EA22002、AQ25002
  kind           text not null,                  -- PE 初步评估 / EA 工程分析 / RQ 召回质询 / DP 缺陷请愿 / AQ 审计质询 / RP 召回请愿
  opened         date,
  closed         date,
  models         text[],
  model_years    text,
  component      text,
  subject        text,
  summary        text,
  campaign_id    text,                           -- 调查导致的召回编号
  snapshot_id    bigint references snapshots(id),
  first_seen_at  timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on nhtsa_investigations (opened desc);
