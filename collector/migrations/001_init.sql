-- 第一期核心表。只追加、不覆盖：每个数字都带来源、快照和可信度。
-- 不依赖 PostGIS：服务区边界以 GeoJSON（jsonb）保存，面积在采集端计算。

create table sources (
  id          text primary key,              -- 例：sec_edgar, nhtsa_sgo, manual
  name        text not null,
  url         text,
  kind        text not null check (kind in ('official','third_party','media','estimate','manual')),
  priority    int  not null default 50,      -- 越小越优先，用于挑选展示值
  terms_note  text
);

create table metrics (
  key         text primary key,              -- 例：deliveries.total
  name        text not null,
  unit        text not null,                 -- vehicles, miles, subscribers, sq_mi, incidents, gwh, cities
  granularity text not null check (granularity in ('quarter','month','week','day','point')),
  description text
);

create table entities (
  id          text primary key,              -- global, US, CN, DE, us-tx-austin ...
  kind        text not null check (kind in ('global','region','country','city')),
  name        text not null,
  name_zh     text,
  parent_id   text references entities(id),
  currency    text,                          -- 国家实体的本币
  lat         double precision,
  lon         double precision
);

create table snapshots (
  id           bigserial primary key,
  source_id    text not null references sources(id),
  url          text not null,
  fetched_at   timestamptz not null default now(),
  http_status  int,
  content_hash text,
  storage_key  text,                         -- 相对 SNAPSHOT_DIR 的路径
  bytes        int
);
create index on snapshots (source_id, url, fetched_at desc);

create table collector_runs (
  id             bigserial primary key,
  collector      text not null,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  status         text not null default 'running'
                 check (status in ('running','ok','unchanged','blocked','skipped','error')),
  message        text,
  snapshot_count int default 0,
  rows_written   int default 0
);
create index on collector_runs (collector, started_at desc);

create table observations (
  id            bigserial primary key,
  metric_key    text not null references metrics(key),
  entity_id     text not null references entities(id),
  period_start  date,                        -- 区间型指标（季度交付）
  period_end    date,
  as_of         timestamptz not null,        -- 数值对应的时点
  value         numeric not null,
  unit          text not null,
  confidence    text not null check (confidence in
                  ('official','official_estimate','third_party','reported','modeled')),
  source_id     text not null references sources(id),
  source_url    text,
  snapshot_id   bigint references snapshots(id),
  quote         text,                        -- 原文引用片段
  extracted_by  text not null check (extracted_by in ('parser','llm','manual','seed')),
  review_status text not null default 'auto'
                  check (review_status in ('auto','pending','approved','rejected')),
  note          text,
  created_at    timestamptz not null default now()
);
-- 同一来源对同一时点只记一次，采集重跑时不会重复插入
create unique index observations_dedupe on observations
  (metric_key, entity_id, coalesce(period_start,'1900-01-01'), as_of, source_id, value);
create index on observations (metric_key, entity_id, as_of desc);

-- 展示值：每个 metric+entity+时点 只取一条（未被拒绝、来源优先级最高、最新录入）
create view canonical_observations as
select distinct on (o.metric_key, o.entity_id, coalesce(o.period_start, o.as_of::date))
       o.*, s.priority as source_priority, s.name as source_name
from observations o
join sources s on s.id = o.source_id
where o.review_status in ('auto','approved')
order by o.metric_key, o.entity_id, coalesce(o.period_start, o.as_of::date),
         s.priority, o.created_at desc;

create table service_areas (                 -- Robotaxi / Cybercab 城市运营状态（按版本）
  id           bigserial primary key,
  city_id      text not null references entities(id),
  service      text not null check (service in ('robotaxi','cybercab')),
  status       text not null check (status in ('live','coming_soon','paused','ended')),
  valid_from   date not null,
  valid_to     date,                         -- null = 当前有效
  source_id    text not null references sources(id),
  source_url   text,
  note         text,
  created_at   timestamptz not null default now()
);
create index on service_areas (service, city_id, valid_from desc);

create table geofences (                     -- 第二期使用：服务区多边形版本
  id           bigserial primary key,
  city_id      text not null references entities(id),
  service      text not null check (service in ('robotaxi','cybercab')),
  geojson      jsonb,
  area_sq_mi   numeric,
  valid_from   date not null,
  valid_to     date,
  confidence   text not null,
  source_id    text not null references sources(id),
  source_url   text,
  snapshot_id  bigint references snapshots(id),
  created_at   timestamptz not null default now()
);

create table price_points (                  -- 只在价格变化时插入新行
  id           bigserial primary key,
  country_id   text not null references entities(id),
  product      text not null,                -- fsd_subscription, fsd_purchase, model_y_rwd ...
  billing      text not null check (billing in ('monthly','one_time')),
  price        numeric not null,
  currency     text not null,
  valid_from   date not null,
  valid_to     date,
  confidence   text not null,
  source_id    text not null references sources(id),
  source_url   text,
  snapshot_id  bigint references snapshots(id),
  note         text,
  created_at   timestamptz not null default now()
);
create index on price_points (product, country_id, valid_from desc);

create table events (
  id           bigserial primary key,
  type         text not null,                -- city_launch, geofence_change, price_change, regulatory,
                                             -- recall, software_release, earnings, milestone, incident
  entity_id    text references entities(id),
  occurred_at  date not null,
  title        text not null,
  summary      text,
  source_id    text not null references sources(id),
  source_url   text,
  created_at   timestamptz not null default now(),
  unique (type, entity_id, occurred_at, title)
);
create index on events (occurred_at desc);

create table fx_rates (
  date      date not null,
  currency  text not null,
  per_usd   numeric not null,                -- 1 USD = per_usd 单位本币
  primary key (date, currency)
);

-- NHTSA SGO 事故明细（只存特斯拉的 ADS 报告，原样保留关键字段）
create table nhtsa_sgo_incidents (
  report_id        text not null,
  report_version   int  not null,
  report_type      text,
  incident_month   date,
  city             text,
  state            text,
  model            text,
  model_year       text,
  roadway_type     text,
  crash_with       text,
  highest_injury   text,
  sv_precrash_speed text,
  narrative        text,
  raw              jsonb not null,
  snapshot_id      bigint references snapshots(id),
  primary key (report_id, report_version)
);
