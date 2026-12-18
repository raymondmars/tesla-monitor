import { Suspense } from "react";
import Chart from "@/components/Chart";
import { Card, Empty, Kpi, Loading, PageHeader, SourceLink, tableWrap, tbody, td, th } from "@/components/ui";
import { awardProgress, type Progress } from "@/lib/award";
import { day, quarterLabel } from "@/lib/format";
import { awardTranches, commitments, type Commitment } from "@/lib/queries";

export default function GoalsPage() {
  return (
    <>
      <PageHeader
        title="目标与承诺"
        desc={
          <>
            上半部分是 2025 年 11 月股东批准的 CEO 薪酬方案（2025 CEO Performance Award）：12 档股票，每档要同时达到一个市值目标和若干项经营目标。
            进度数据来自特斯拉季度更新信，口径与薪酬方案一致。下半部分是特斯拉在季度更新信里给出的产品时间表，以及后来披露的结果。
          </>
        }
      />
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </>
  );
}

const STATUS: Record<string, { label: string; className: string }> = {
  met: { label: "已兑现", className: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-900" },
  partial: { label: "部分兑现", className: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-900" },
  late: { label: "延期兑现", className: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-900" },
  missed: { label: "未兑现", className: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950 dark:text-red-300 dark:ring-red-900" },
  pending: { label: "进行中", className: "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950 dark:text-sky-300 dark:ring-sky-900" },
  overdue: { label: "已到期待核实", className: "bg-zinc-100 text-zinc-700 ring-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700" },
  unclear: { label: "未见披露", className: "bg-zinc-100 text-zinc-600 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700" },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.unclear;
  return <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs ring-1 ring-inset ${s.className}`}>{s.label}</span>;
}

function fmtValue(v: number | null, unit: string) {
  if (v == null) return "—";
  if (unit === "USD") return `${(v / 1e8).toLocaleString("zh-CN", { maximumFractionDigits: 0 })} 亿美元`;
  return `${(v / 1e4).toLocaleString("zh-CN", { maximumFractionDigits: 0 })} 万`;
}

function Bar({ ratio, achieved }: { ratio: number | null; achieved: boolean }) {
  if (ratio == null) return <span className="text-xs text-zinc-400">未披露</span>;
  const pct = Math.min(100, ratio * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-28 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-800">
        <div className={`h-full ${achieved ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums text-zinc-500">{(ratio * 100).toFixed(ratio < 0.1 ? 1 : 0)}%</span>
    </div>
  );
}

function effectiveStatus(c: Commitment, today: string) {
  return c.status === "pending" && c.due_date < today ? "overdue" : c.status;
}

async function Content() {
  const [{ progress, achieved, ttm, delivered, fsd, market }, tranches, promises] = await Promise.all([
    awardProgress(),
    awardTranches(),
    commitments(),
  ]);
  if (!progress.length) return <Empty>暂无数据，先运行数据库迁移</Empty>;

  const get = (n: number) => progress.find((p) => p.n === n) as Progress;
  const veh = get(1);
  const sub = get(2);
  const eb = get(5);
  const today = new Date().toISOString().slice(0, 10);
  const counts = promises.reduce<Record<string, number>>((acc, c) => {
    const s = effectiveStatus(c, today);
    acc[s] = (acc[s] ?? 0) + 1;
    return acc;
  }, {});
  const tn = (v: number) => (v / 1e12).toFixed(2);
  const capShown = market?.daily.filter((x) => x.d >= "2025-06-01") ?? [];
  const ttmShown = ttm.filter((p) => p.end >= "2023-03-31");
  const awardSince = (rows: typeof delivered) => rows.filter((r) => r.period_end && r.period_end >= "2024-12-31");

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi
          label="市值（均值）"
          value={market ? tn(market.effective) : "—"}
          unit="万亿美元"
          confidence="third_party"
          sub={market ? `第一档目标 2.0 万亿 · 30 天与六个月均值取小` : "暂无股价数据"}
        />
        <Kpi label="已达成经营目标" value={`${achieved} / 12`} sub="每档股票还要同时达到市值目标" />
        <Kpi
          label="累计交付（薪酬方案口径）"
          value={veh.current != null ? (veh.current / 1e4).toLocaleString("zh-CN", { maximumFractionDigits: 0 }) : "—"}
          unit="万辆"
          confidence="official"
          sub={veh.asOf ? `目标 2,000 万 · ${quarterLabel(veh.asOf)}` : undefined}
        />
        <Kpi
          label="FSD 活跃订阅"
          value={sub.current != null ? (sub.current / 1e4).toLocaleString("zh-CN", { maximumFractionDigits: 0 }) : "—"}
          unit="万"
          confidence="official"
          sub={sub.asOf ? `目标 1,000 万 · ${quarterLabel(sub.asOf)}` : undefined}
        />
        <Kpi
          label="调整后 EBITDA（近四季合计）"
          value={eb.current != null ? (eb.current / 1e8).toLocaleString("zh-CN", { maximumFractionDigits: 0 }) : "—"}
          unit="亿美元"
          confidence="official"
          sub={eb.asOf ? `第一档目标 500 亿 · 截至 ${quarterLabel(eb.asOf)}` : undefined}
        />
      </div>

      <Card title="12 项经营目标" extra="达成任意 N 项，配合对应市值，解锁第 N 档股票">
        <div className={tableWrap}>
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>#</th>
                <th className={th}>目标</th>
                <th className={th}>当前</th>
                <th className={th}>进度</th>
                <th className={th}>截至</th>
                <th className={th}>说明</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {progress.map((p) => (
                <tr key={p.n}>
                  <td className={`${td} tabular-nums text-zinc-500`}>{p.n}</td>
                  <td className={`${td} whitespace-nowrap`}>{p.label}</td>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>{p.metric_key ? fmtValue(p.current, p.unit) : "—"}</td>
                  <td className={td}>
                    {p.achieved ? <StatusBadge status="met" /> : <Bar ratio={p.ratio} achieved={p.achieved} />}
                  </td>
                  <td className={`${td} whitespace-nowrap text-zinc-500`}>
                    {p.asOf ? quarterLabel(p.asOf) : "—"}
                    {p.sourceUrl && (
                      <span className="ml-2">
                        <SourceLink url={p.sourceUrl} />
                      </span>
                    )}
                  </td>
                  <td className={`${td} text-xs text-zinc-500`}>{p.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-zinc-500">
          调整后 EBITDA = 归母净利润 + 利息支出 + 所得税 + 折旧摊销和减值 + 股权激励费用，并扣除数字资产损益，按最近连续四个季度计算。
          累计交付和 FSD 订阅在季度更新信里以百万为单位、一位小数披露。
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="调整后 EBITDA（近四季合计）" extra="第一档目标 500 亿美元">
          {ttmShown.length ? (
            <Chart
              xType="category"
              categories={ttmShown.map((p) => quarterLabel(p.end))}
              series={[{ name: "近四季合计", kind: "bar", data: ttmShown.map((p) => [p.end, Number((p.value / 1e8).toFixed(0))]) }]}
              yUnit="亿美元"
              height={240}
            />
          ) : (
            <Empty>暂无</Empty>
          )}
        </Card>
        <Card title="累计交付" extra="目标 2,000 万辆">
          <Chart
            xType="category"
            categories={awardSince(delivered).map((r) => quarterLabel(r.period_end!))}
            series={[{ name: "累计交付", kind: "line", data: awardSince(delivered).map((r) => [r.period_end!, r.value / 1e4]) }]}
            yUnit="万辆"
            height={240}
          />
        </Card>
        <Card title="FSD 活跃订阅" extra="目标 1,000 万">
          <Chart
            xType="category"
            categories={awardSince(fsd).map((r) => quarterLabel(r.period_end!))}
            series={[{ name: "活跃订阅", kind: "line", data: awardSince(fsd).map((r) => [r.period_end!, r.value / 1e4]) }]}
            yUnit="万"
            height={240}
          />
        </Card>
      </div>

      <Card title="12 档股票" extra="每档 35,311,992 股，合计约 4.24 亿股">
        <div className={tableWrap}>
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>档</th>
                <th className={th}>市值目标</th>
                <th className={th}>需达成经营目标</th>
                <th className={th}>市值条件</th>
                <th className={th}>经营条件</th>
                <th className={th}>备注</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {tranches.map((t) => (
                <tr key={t.tranche}>
                  <td className={`${td} tabular-nums text-zinc-500`}>{t.tranche}</td>
                  <td className={`${td} tabular-nums`}>{(t.market_cap_usd / 1e12).toFixed(1)} 万亿美元</td>
                  <td className={`${td} tabular-nums`}>{t.ops_required === 12 ? "全部 12 项" : `任意 ${t.ops_required} 项`}</td>
                  <td className={td}>
                    {!market ? (
                      <span className="text-xs text-zinc-400">暂无</span>
                    ) : market.effective >= t.market_cap_usd ? (
                      <StatusBadge status="met" />
                    ) : (
                      <span className="text-xs text-zinc-500">需再涨 {((t.market_cap_usd / market.effective - 1) * 100).toFixed(0)}%</span>
                    )}
                  </td>
                  <td className={td}>
                    {achieved >= t.ops_required ? <StatusBadge status="met" /> : <span className="text-xs text-zinc-500">还差 {t.ops_required - achieved} 项</span>}
                  </td>
                  <td className={`${td} text-xs text-zinc-500`}>{t.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-zinc-500">
          按 2025 年委托书的定义：每日市值 = 当日收盘价 × 当日收盘时的全部流通股数（以过户代理人报告为准）；
          截至判定日的 30 个日历日和 6 个日历月内，各交易日市值的平均值都要达到目标，所以这里取两者中较小的一个。
          薪酬股票在授予时已作为限制性股票发行、可以投票，属于流通股，所以计入；
          2026 年 1 月起封面股数增加约 4.24 亿股就是这部分。本站用最近一次财报封面的股数代替每日股数，收盘价来自 Yahoo Finance。
          达成后的股票要再服务到授予日起 7.5 年或 10 年才归属，第 11、12 档另需董事会批准 CEO 接班计划。
        </p>
      </Card>

      {market && (
        <Card title="每日市值" extra={`封面股数 ${(market.shares / 1e8).toFixed(2)} 亿股（${day(market.sharesAsOf)}）`}>
          <Chart
            xType="category"
            categories={capShown.map((x) => x.d)}
            series={[{ name: "市值", kind: "line", data: capShown.map((x) => [x.d, Number(tn(x.value))]) }]}
            yUnit="万亿美元"
            height={260}
            markers={[{ at: "2025-11-06", label: "股东批准" }]}
          />
          <p className="mt-2 text-xs text-zinc-500">
            30 天均值 {tn(market.avg30)} 万亿美元，六个月均值 {tn(market.avg6m)} 万亿美元。封面股数的几次跳升都来自给 CEO 的股票：2025 年 10 月 +1.0 亿（2025 CEO 过渡奖励，约 0.96 亿股限制性股票）；
            2026 年 1 月 +4.27 亿（2025 CEO 薪酬方案约 4.24 亿股限制性股票）；2026 年 7 月 +1.94 亿（行使 2018 年期权 3.04 亿股，
            净额结算扣回 0.175 亿股，同时过渡奖励的 0.96 亿股被收回）。按委托书定义，这些股票都计入市值。
          </p>
        </Card>
      )}

      <Card
        title="公开承诺"
        extra={["met", "partial", "late", "missed", "unclear", "overdue", "pending"]
          .filter((s) => counts[s])
          .map((s) => `${STATUS[s].label} ${counts[s]}`)
          .join(" · ")}
      >
        <div className={tableWrap}>
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>领域</th>
                <th className={th}>承诺</th>
                <th className={th}>期限</th>
                <th className={th}>状态</th>
                <th className={th}>结果</th>
                <th className={th}>出处</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {promises.map((c) => (
                <tr key={c.id}>
                  <td className={`${td} whitespace-nowrap text-zinc-500`}>{c.area}</td>
                  <td className={td}>{c.claim}</td>
                  <td className={`${td} whitespace-nowrap`}>{c.due_label}</td>
                  <td className={td}>
                    <StatusBadge status={effectiveStatus(c, today)} />
                  </td>
                  <td className={`${td} text-xs text-zinc-600 dark:text-zinc-400`}>{c.status_note}</td>
                  <td className={`${td} whitespace-nowrap text-xs text-zinc-500`}>
                    {c.made_url ? (
                      <a href={c.made_url} target="_blank" rel="noreferrer" className="hover:underline">
                        {c.made_in}
                      </a>
                    ) : (
                      c.made_in
                    )}
                    <div>{day(c.made_on)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-zinc-500">
          只收录特斯拉在季度更新信（SEC 8-K 附件）里写明时间的计划，结果也以后续更新信为准；发布会和社交媒体上的说法未收录。
          状态最近核对：{day(promises[0]?.checked_on)}。
        </p>
      </Card>
    </div>
  );
}
