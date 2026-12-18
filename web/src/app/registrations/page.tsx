import { Suspense } from "react";
import Chart from "@/components/Chart";
import { Card, Empty, Loading, PageHeader, SourceLink, tableWrap, tbody, td, th } from "@/components/ui";
import { day, num } from "@/lib/format";
import { registrations, type RegRow } from "@/lib/queries";

export default function RegistrationsPage() {
  return (
    <>
      <PageHeader
        title="各国新车登记"
        desc="特斯拉在各国的月度新车上牌数，比全球季度交付更细，可以看到国家、车型和市场份额的变化。数据来自各国官方登记机构或行业协会，每天检查一次。"
      />
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </>
  );
}

const ORDER = ["DE", "GB", "NL", "NO"];
const COLOR: Record<string, string> = { DE: "#2563eb", GB: "#0d9488", NL: "#d97706", NO: "#7c3aed" };
const NOTES: Record<string, string> = {
  DE: "KBA 月报，2022 年起",
  GB: "SMMT 只公布最新一个月，历史从 2026-11 起累积",
  NL: "RDW 开放数据，2023 年起；当月实时增长",
  NO: "OFV，车型明细来自前 30 名榜单",
};

type Cell = { value: number; partial: boolean; as_of: Date };
type Month = Partial<Record<"tesla" | "model_y" | "model_3" | "other" | "market", Cell>>;

function pct(a?: number, b?: number) {
  return a != null && b ? (a / b) * 100 : null;
}

function yoy(cur?: number, prev?: number) {
  if (cur == null || !prev) return null;
  return ((cur - prev) / prev) * 100;
}

function Delta({ v }: { v: number | null }) {
  if (v == null) return <span className="text-zinc-400">—</span>;
  const cls = v >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400";
  return <span className={cls}>{`${v >= 0 ? "+" : ""}${v.toFixed(0)}%`}</span>;
}

async function Content() {
  const rows = await registrations();
  if (!rows.length) return <Empty>暂无数据，先运行 reg_nl / reg_de / reg_uk / reg_no 采集器</Empty>;

  // country → month(YYYY-MM) → metric
  const data = new Map<string, Map<string, Month>>();
  const names = new Map<string, string>();
  const sources = new Map<string, { name: string; url: string | null }>();
  for (const r of rows as RegRow[]) {
    const key = r.metric_key.replace("registrations.", "").replace("tesla_", "") as keyof Month;
    const m = r.period_start.slice(0, 7);
    if (!data.has(r.entity_id)) data.set(r.entity_id, new Map());
    const months = data.get(r.entity_id)!;
    months.set(m, { ...months.get(m), [key]: { value: r.value, partial: r.partial, as_of: r.as_of } });
    names.set(r.entity_id, r.name_zh);
    sources.set(r.entity_id, { name: r.source_name, url: r.source_url });
  }
  const countries = [...data.keys()].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

  // 只画已结束的月份
  const complete = (c: string) =>
    [...data.get(c)!.entries()].filter(([, v]) => v.tesla && !v.tesla.partial).sort(([a], [b]) => a.localeCompare(b));
  const allMonths = [...new Set(countries.flatMap((c) => complete(c).map(([m]) => m)))].sort();
  const recent = allMonths.slice(-24);

  const summary = countries.map((c) => {
    const done = complete(c);
    const [lastM, last] = done.at(-1) ?? [null, null];
    const prevYear = lastM ? data.get(c)!.get(`${Number(lastM.slice(0, 4)) - 1}${lastM.slice(4)}`) : undefined;
    const cur = [...data.get(c)!.entries()].find(([, v]) => v.tesla?.partial);
    const ytdYear = lastM?.slice(0, 4);
    const ytd = done.filter(([m]) => m.startsWith(ytdYear ?? "")).reduce((s, [, v]) => s + (v.tesla?.value ?? 0), 0);
    const ytdPrev = ytdYear
      ? done
          .filter(([m]) => m.startsWith(String(Number(ytdYear) - 1)) && m.slice(5) <= lastM!.slice(5))
          .reduce((s, [, v]) => s + (v.tesla?.value ?? 0), 0)
      : 0;
    const ytdMonths = done.filter(([m]) => m.startsWith(String(Number(ytdYear) - 1)) && m.slice(5) <= lastM!.slice(5)).length;
    return { c, lastM, last, prevYear, cur, ytd, ytdPrev: ytdMonths === Number(lastM?.slice(5)) ? ytdPrev : null };
  });

  const deMonths = complete("DE").slice(-24);

  return (
    <div className="space-y-6">
      <Card title="最新月份" extra="同比 = 与去年同月相比；份额 = 特斯拉 / 全部新乘用车">
        <div className={tableWrap}>
          <table className="w-full">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>国家</th>
                <th className={th}>月份</th>
                <th className={`${th} text-right`}>特斯拉</th>
                <th className={`${th} text-right`}>同比</th>
                <th className={`${th} text-right`}>市场份额</th>
                <th className={`${th} text-right`}>Model Y / Model 3</th>
                <th className={`${th} text-right`}>今年累计（同比）</th>
                <th className={`${th} text-right`}>本月至今</th>
                <th className={th}>来源</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {summary.map(({ c, lastM, last, prevYear, cur, ytd, ytdPrev }) => {
                const share = pct(last?.tesla?.value, last?.market?.value);
                return (
                  <tr key={c}>
                    <td className={`${td} whitespace-nowrap`}>
                      {names.get(c)}
                      <div className="text-xs text-zinc-500">{NOTES[c]}</div>
                    </td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{lastM ?? "—"}</td>
                    <td className={`${td} text-right font-medium tabular-nums`}>{num(last?.tesla?.value)}</td>
                    <td className={`${td} text-right tabular-nums`}>
                      <Delta v={yoy(last?.tesla?.value, prevYear?.tesla?.value)} />
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{share != null ? `${share.toFixed(1)}%` : "—"}</td>
                    <td className={`${td} whitespace-nowrap text-right tabular-nums`}>
                      {last?.model_y || last?.model_3 ? `${num(last?.model_y?.value)} / ${num(last?.model_3?.value)}` : "—"}
                    </td>
                    <td className={`${td} whitespace-nowrap text-right tabular-nums`}>
                      {ytd ? num(ytd) : "—"} {ytdPrev ? <Delta v={yoy(ytd, ytdPrev)} /> : null}
                    </td>
                    <td className={`${td} whitespace-nowrap text-right tabular-nums`}>
                      {cur ? (
                        <>
                          {num(cur[1].tesla!.value)}
                          <div className="text-xs text-zinc-500">截至 {day(cur[1].tesla!.as_of)}</div>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={td}>
                      <SourceLink url={sources.get(c)?.url ?? null} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="月度新车登记" extra="最近 24 个已结束的月份；季末月份通常是交付高峰">
        <Chart
          xType="category"
          categories={recent}
          series={countries.map((c) => ({
            name: names.get(c)!,
            kind: "bar" as const,
            color: COLOR[c],
            data: recent.map((m) => [m, data.get(c)!.get(m)?.tesla?.partial ? 0 : (data.get(c)!.get(m)?.tesla?.value ?? 0)]),
          }))}
          yUnit="辆"
          height={320}
        />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="市场份额" extra="按季度合计，避免季末波动">
          <ShareChart countries={countries} data={data} names={names} />
        </Card>
        <Card title="德国：车型构成" extra="KBA，最近 24 个月">
          <Chart
            xType="category"
            categories={deMonths.map(([m]) => m)}
            series={[
              { name: "Model Y", kind: "bar", stack: "m", data: deMonths.map(([m, v]) => [m, v.model_y?.value ?? 0]) },
              { name: "Model 3", kind: "bar", stack: "m", data: deMonths.map(([m, v]) => [m, v.model_3?.value ?? 0]) },
              { name: "其他", kind: "bar", stack: "m", data: deMonths.map(([m, v]) => [m, v.other?.value ?? 0]) },
            ]}
            yUnit="辆"
          />
        </Card>
      </div>

      <p className="text-xs text-zinc-500">
        登记数不等于交付数：车辆可能在交付前后几天上牌，也可能跨境登记。中国（乘联会）数据拒绝自动访问，之后通过人工浏览补录；法国、西班牙、瑞典等国待接入。
      </p>
    </div>
  );
}

function ShareChart({ countries, data, names }: { countries: string[]; data: Map<string, Map<string, Month>>; names: Map<string, string> }) {
  const q = (m: string) => `${m.slice(0, 4)} Q${Math.ceil(Number(m.slice(5)) / 3)}`;
  const byQ = new Map<string, Map<string, { t: number; k: number; n: number }>>();
  for (const c of countries) {
    for (const [m, v] of data.get(c)!) {
      if (!v.tesla || v.tesla.partial || !v.market) continue;
      const key = q(m);
      if (!byQ.has(c)) byQ.set(c, new Map());
      const e = byQ.get(c)!.get(key) ?? { t: 0, k: 0, n: 0 };
      e.t += v.tesla.value;
      e.k += v.market.value;
      e.n += 1;
      byQ.get(c)!.set(key, e);
    }
  }
  // 只保留三个月齐全的季度
  const quarters = [...new Set([...byQ.values()].flatMap((mm) => [...mm.entries()].filter(([, e]) => e.n === 3).map(([k]) => k)))].sort();
  const shown = countries.filter((c) => byQ.has(c) && [...byQ.get(c)!.values()].some((e) => e.n === 3));
  if (!shown.length) return <Empty>需要至少一个完整季度的数据</Empty>;
  return (
    <Chart
      xType="category"
      categories={quarters}
      series={shown.map((c) => ({
        name: names.get(c)!,
        kind: "line" as const,
        color: COLOR[c],
        data: quarters.map((k) => {
          const e = byQ.get(c)!.get(k);
          return [k, e && e.n === 3 ? Number(((e.t / e.k) * 100).toFixed(2)) : NaN] as [string, number];
        }),
      }))}
      yUnit="%"
    />
  );
}
