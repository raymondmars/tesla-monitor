import "server-only";
import { awardMilestones, dailySeries, series, type DayValue, type Milestone, type Obs } from "./queries";

export type Progress = Milestone & {
  current: number | null;
  asOf: string | null;
  ratio: number | null;
  achieved: boolean;
  sourceUrl: string | null;
};

export type TtmPoint = { end: string; value: number };

function quarterIndex(end: string) {
  const [y, m] = end.split("-").map(Number);
  return y * 4 + Math.ceil(m / 3);
}

/** 连续四个季度合计；中间缺季度的位置不计算 */
export function ttmSeries(rows: Obs[]): TtmPoint[] {
  const q = rows.filter((r) => r.period_end).map((r) => ({ end: r.period_end!, idx: quarterIndex(r.period_end!), v: r.value }));
  const out: TtmPoint[] = [];
  for (let i = 3; i < q.length; i++) {
    if (q[i].idx - q[i - 3].idx === 3) out.push({ end: q[i].end, value: q[i].v + q[i - 1].v + q[i - 2].v + q[i - 3].v });
  }
  return out;
}

/** 达到目标的、互不重叠的四季度区间个数（第 10–12 项要三次） */
function nonOverlapping(ttm: TtmPoint[], target: number) {
  let count = 0;
  let lastIdx = -Infinity;
  for (const p of ttm) {
    const idx = quarterIndex(p.end);
    if (p.value >= target && idx - lastIdx >= 4) {
      count++;
      lastIdx = idx;
    }
  }
  return count;
}

export type Market = {
  lastDate: string;
  lastClose: number;
  shares: number;
  sharesAsOf: string;
  cap: number;
  avg30: number;
  avg6m: number;
  /** 两个平均值都要达到，取较小者 */
  effective: number;
  daily: DayValue[];
};

function addMonths(d: string, n: number) {
  const [y, m, day] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
}

function addDays(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/**
 * 委托书定义：每日市值 = 当日收盘价 × 当日收盘时的全部流通股数（过户代理人口径，含已发行的薪酬限制性股票）。
 * 达标条件：截至判定日（含）的 30 个日历日、6 个日历月内各交易日市值的平均值都不低于目标。
 * 每日股数这里用最近一次财报封面的股数代替。
 */
export function marketCap(prices: DayValue[], shares: DayValue[]): Market | null {
  if (!prices.length || !shares.length) return null;
  let j = 0;
  const daily = prices.map((p) => {
    while (j + 1 < shares.length && shares[j + 1].d <= p.d) j++;
    return { d: p.d, value: p.value * shares[j].value };
  });
  const last = daily.at(-1)!;
  const avgSince = (from: string) => {
    const xs = daily.filter((x) => x.d > from);
    return xs.reduce((s, x) => s + x.value, 0) / xs.length;
  };
  const avg30 = avgSince(addDays(last.d, -30));
  const avg6m = avgSince(addMonths(last.d, -6));
  const cover = [...shares].reverse().find((s) => s.d <= last.d) ?? shares[0];
  return {
    lastDate: last.d,
    lastClose: prices.at(-1)!.value,
    shares: cover.value,
    sharesAsOf: cover.d,
    cap: last.value,
    avg30,
    avg6m,
    effective: Math.min(avg30, avg6m),
    daily,
  };
}

export async function awardProgress() {
  const [milestones, ebitda, delivered, fsd, prices, shares] = await Promise.all([
    awardMilestones(),
    series("fin.adjusted_ebitda"),
    series("award.vehicles_delivered"),
    series("fsd.subscribers.active"),
    dailySeries("market.share_price"),
    dailySeries("shares.outstanding"),
  ]);
  const market = marketCap(prices, shares);
  const ttm = ttmSeries(ebitda);
  const lastTtm = ttm.at(-1) ?? null;
  const ebitdaUrl = ebitda.at(-1)?.source_url ?? null;
  const bySeries: Record<string, Obs[]> = { "award.vehicles_delivered": delivered, "fsd.subscribers.active": fsd };
  const repeats: Record<number, number> = { 10: 1, 11: 2, 12: 3 };

  const progress: Progress[] = milestones.map((m) => {
    if (!m.metric_key) return { ...m, current: null, asOf: null, ratio: null, achieved: false, sourceUrl: null };
    if (m.ttm) {
      const need = repeats[m.n] ?? 1;
      const achieved = nonOverlapping(ttm, m.target) >= need;
      return {
        ...m,
        current: lastTtm?.value ?? null,
        asOf: lastTtm?.end ?? null,
        ratio: lastTtm ? lastTtm.value / m.target : null,
        achieved,
        sourceUrl: ebitdaUrl,
      };
    }
    const last = bySeries[m.metric_key]?.at(-1);
    return {
      ...m,
      current: last?.value ?? null,
      asOf: last?.period_end ?? null,
      ratio: last ? last.value / m.target : null,
      achieved: !!last && last.value >= m.target,
      sourceUrl: last?.source_url ?? null,
    };
  });

  return { progress, achieved: progress.filter((p) => p.achieved).length, ttm, ebitda, delivered, fsd, market };
}
