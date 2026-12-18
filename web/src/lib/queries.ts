import "server-only";
import { sql } from "./db";

export type Obs = {
  metric_key: string;
  entity_id: string;
  period_start: string | null;
  period_end: string | null;
  as_of: Date;
  value: number;
  unit: string;
  confidence: string;
  source_id: string;
  source_name: string;
  source_url: string | null;
  note: string | null;
  extracted_by: string;
};

const OBS_COLS = `metric_key, entity_id, period_start, period_end, as_of, value, unit, confidence,
  source_id, source_name, source_url, note, extracted_by`;

export function series(metric: string, entity = "global") {
  return sql<Obs>(
    `select ${OBS_COLS} from canonical_observations where metric_key=$1 and entity_id=$2 order by as_of`,
    [metric, entity],
  );
}

export async function latest(metric: string, entity = "global"): Promise<Obs | null> {
  const rows = await sql<Obs>(
    `select ${OBS_COLS} from canonical_observations where metric_key=$1 and entity_id=$2
     order by as_of desc limit 1`,
    [metric, entity],
  );
  return rows[0] ?? null;
}

/** 同一指标下各实体的最新值（如各城市服务区面积） */
export function latestByEntity(metric: string) {
  return sql<Obs & { name_zh: string }>(
    `select distinct on (o.entity_id) o.*, e.name_zh
     from canonical_observations o join entities e on e.id = o.entity_id
     where o.metric_key=$1 order by o.entity_id, o.as_of desc`,
    [metric],
  );
}

export function seriesAllEntities(metric: string) {
  return sql<Obs & { name_zh: string }>(
    `select o.metric_key, o.entity_id, o.as_of, o.value, o.confidence, e.name_zh
     from canonical_observations o join entities e on e.id=o.entity_id
     where o.metric_key=$1 order by o.as_of`,
    [metric],
  );
}

export type ServiceArea = {
  city_id: string;
  name_zh: string;
  name: string;
  service: "robotaxi" | "cybercab";
  status: string;
  valid_from: string;
  source_url: string | null;
  note: string | null;
};

export function currentServiceAreas() {
  return sql<ServiceArea>(
    `select s.city_id, e.name_zh, e.name, s.service, s.status, s.valid_from, s.source_url, s.note
     from service_areas s join entities e on e.id = s.city_id
     where s.valid_to is null
     order by s.service, case s.status when 'live' then 0 when 'coming_soon' then 1 else 2 end, s.valid_from, e.name_zh`,
  );
}

export type PriceRow = {
  country_id: string;
  name_zh: string;
  product: string;
  billing: string;
  price: number;
  currency: string;
  valid_from: string;
  confidence: string;
  source_url: string | null;
  note: string | null;
  per_usd: number | null;
  fx_date: string | null;
};

export function currentPrices(product?: string) {
  return sql<PriceRow>(
    `select p.country_id, e.name_zh, p.product, p.billing, p.price, p.currency, p.valid_from,
            p.confidence, p.source_url, p.note, fx.per_usd, fx.date as fx_date
     from price_points p
     join entities e on e.id = p.country_id
     left join lateral (select per_usd, date from fx_rates f where f.currency = p.currency
                        order by date desc limit 1) fx on true
     where p.valid_to is null and ($1::text is null or p.product = $1)
     order by p.product, p.billing, e.name_zh`,
    [product ?? null],
  );
}

export function priceHistory(product: string) {
  return sql<PriceRow>(
    `select p.country_id, e.name_zh, p.product, p.billing, p.price, p.currency, p.valid_from,
            p.confidence, p.source_url, p.note, null as per_usd, null as fx_date
     from price_points p join entities e on e.id = p.country_id
     where p.product = $1 order by p.valid_from desc, e.name_zh limit 50`,
    [product],
  );
}

export type EventRow = {
  id: number;
  type: string;
  entity_id: string | null;
  name_zh: string | null;
  occurred_at: string;
  title: string;
  summary: string | null;
  source_url: string | null;
};

export function recentEvents(limit = 12) {
  return sql<EventRow>(
    `select ev.id, ev.type, ev.entity_id, e.name_zh, ev.occurred_at, ev.title, ev.summary, ev.source_url
     from events ev left join entities e on e.id = ev.entity_id
     order by ev.occurred_at desc, ev.id desc limit $1`,
    [limit],
  );
}

export type RunRow = {
  collector: string;
  started_at: Date;
  finished_at: Date | null;
  status: string;
  message: string | null;
  rows_written: number;
  last_ok: Date | null;
};

export function collectorHealth() {
  return sql<RunRow>(
    `select distinct on (r.collector) r.collector, r.started_at, r.finished_at, r.status, r.message, r.rows_written,
            (select max(started_at) from collector_runs x where x.collector = r.collector
               and x.status in ('ok','unchanged')) as last_ok
     from collector_runs r order by r.collector, r.started_at desc`,
  );
}

export type Incident = {
  report_id: string;
  incident_month: string | null;
  city: string | null;
  state: string | null;
  model: string | null;
  crash_with: string | null;
  highest_injury: string | null;
  sv_precrash_speed: string | null;
};

export function recentIncidents(limit = 15) {
  return sql<Incident>(
    `select distinct on (report_id) report_id, incident_month, city, state, model, crash_with, highest_injury, sv_precrash_speed
     from nhtsa_sgo_incidents order by report_id, report_version desc`,
  ).then((rows) =>
    rows
      .sort((a, b) => (b.incident_month ?? "").localeCompare(a.incident_month ?? "") || b.report_id.localeCompare(a.report_id))
      .slice(0, limit),
  );
}

export function incidentBreakdown() {
  return sql<{ model: string; city: string; n: number }>(
    `select coalesce(model,'未知') as model, coalesce(city,'未知') as city, count(distinct report_id)::int as n
     from nhtsa_sgo_incidents group by 1,2 order by n desc`,
  );
}

export type Option = { id: string; label: string };

export function metricOptions() {
  return sql<{ key: string; name: string; unit: string; granularity: string }>(
    `select key, name, unit, granularity from metrics order by key`,
  );
}

export function entityOptions(kind?: string) {
  return sql<{ id: string; name_zh: string; kind: string; currency: string | null }>(
    `select id, name_zh, kind, currency from entities where ($1::text is null or kind = $1)
     order by case kind when 'global' then 0 when 'region' then 1 when 'country' then 2 else 3 end, name_zh`,
    [kind ?? null],
  );
}

export function sourcesAndMetrics() {
  return Promise.all([
    sql<{ id: string; name: string; url: string | null; kind: string; priority: number; terms_note: string | null }>(
      `select * from sources order by priority, id`,
    ),
    sql<{ key: string; name: string; unit: string; granularity: string; description: string | null; n: number; last: Date | null }>(
      `select m.*, count(o.id)::int as n, max(o.as_of) as last
       from metrics m left join observations o on o.metric_key = m.key and o.review_status <> 'rejected'
       group by m.key order by m.key`,
    ),
  ]);
}

export type RecentEntry = Obs & { id: number; name_zh: string; review_status: string; created_at: Date };

export function recentManualEntries(limit = 30) {
  return sql<RecentEntry>(
    `select o.id, o.metric_key, o.entity_id, e.name_zh, o.period_start, o.period_end, o.as_of, o.value, o.unit,
            o.confidence, o.source_id, s.name as source_name, o.source_url, o.note, o.extracted_by,
            o.review_status, o.created_at
     from observations o join entities e on e.id=o.entity_id join sources s on s.id=o.source_id
     where o.extracted_by in ('manual','seed','llm')
     order by o.created_at desc, o.id desc limit $1`,
    [limit],
  );
}

export type Recall = {
  campaign_id: string;
  received_date: string;
  subject: string | null;
  component: string | null;
  potentially_affected: number | null;
  ota_remedy: boolean | null;
  models: string[] | null;
  url: string | null;
};

export function recalls() {
  return sql<Recall>(
    `select campaign_id, received_date, subject, component, potentially_affected, ota_remedy, models, url
     from nhtsa_recalls order by received_date desc, campaign_id desc`,
  );
}

export type Investigation = {
  action_number: string;
  kind: string;
  opened: string | null;
  closed: string | null;
  models: string[] | null;
  model_years: string | null;
  component: string | null;
  subject: string | null;
  campaign_id: string | null;
};

export function investigations() {
  return sql<Investigation>(
    `select action_number, kind, opened, closed, models, model_years, component, subject, campaign_id
     from nhtsa_investigations order by (closed is null) desc, opened desc nulls last`,
  );
}

export type RegRow = {
  metric_key: string;
  entity_id: string;
  name_zh: string;
  period_start: string;
  as_of: Date;
  value: number;
  partial: boolean;
  source_name: string;
  source_url: string | null;
};

/** 各国新车登记：每国每月每指标一行；partial = 当月尚未结束 */
export function registrations() {
  return sql<RegRow>(
    `select o.metric_key, o.entity_id, e.name_zh, o.period_start, o.as_of, o.value,
            (o.as_of::date < o.period_end) as partial, o.source_name, o.source_url
     from canonical_observations o join entities e on e.id = o.entity_id
     where o.metric_key like 'registrations.%' order by o.period_start`,
  );
}

export type FinRow = { metric_key: string; entity_id: string; period_end: string; value: number };

/** 季度财务数据（SEC XBRL） */
export function financials() {
  return sql<FinRow>(
    `select metric_key, entity_id, period_end, value from canonical_observations
     where metric_key like 'fin.%' order by period_end`,
  );
}

export type Milestone = {
  n: number; label: string; target: number; unit: string; metric_key: string | null; ttm: boolean; note: string | null;
};

/** 2025 CEO 薪酬方案的 12 项经营目标 */
export function awardMilestones() {
  return sql<Milestone>(`select n, label, target, unit, metric_key, ttm, note from ceo_award_milestones order by n`);
}

export type Tranche = { tranche: number; shares: number; market_cap_usd: number; ops_required: number; note: string | null };

export function awardTranches() {
  return sql<Tranche>(`select tranche, shares, market_cap_usd, ops_required, note from ceo_award_tranches order by tranche`);
}

export type Commitment = {
  id: number; area: string; claim: string; made_on: string; made_in: string; made_url: string | null;
  due_label: string; due_date: string; status: string; status_note: string | null; status_url: string | null; checked_on: string;
};

/** 公开承诺：进行中的按期限排在前面，其余按期限倒序 */
export function commitments() {
  return sql<Commitment>(
    `select id, area, claim, made_on::text, made_in, made_url, due_label, due_date::text, status, status_note, status_url,
            checked_on::text
     from commitments order by (status = 'pending') desc, due_date desc, id`,
  );
}

export type DayValue = { d: string; value: number };

/** 按日期的数值序列（日期为字符串，避免时区换算） */
export function dailySeries(metric: string, entity = "global") {
  return sql<DayValue>(
    `select as_of::date::text d, value from canonical_observations where metric_key=$1 and entity_id=$2 order by as_of`,
    [metric, entity],
  );
}
