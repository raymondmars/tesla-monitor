import { Suspense } from "react";
import Link from "next/link";
import Chart from "@/components/Chart";
import { Card, Empty, Kpi, Loading, PageHeader, SourceLink } from "@/components/ui";
import { big, day, num, quarterLabel, RUN_STATUS } from "@/lib/format";
import { awardProgress } from "@/lib/award";
import { collectorHealth, currentServiceAreas, latest, latestByEntity, recentEvents, series } from "@/lib/queries";

export default function Home() {
  return (
    <>
      <PageHeader title="总览" desc="特斯拉各条产品线的最新读数。徽章表示数字的可信度：官方、官方估算、第三方、媒体报道。" />
      <Suspense fallback={<Loading />}>
        <Overview />
      </Suspense>
    </>
  );
}

const EVENT_LABEL: Record<string, string> = {
  city_launch: "新城市",
  geofence_change: "服务区",
  price_change: "调价",
  regulatory: "监管",
  recall: "召回",
  software_release: "软件",
  earnings: "财报",
  milestone: "里程碑",
  incident: "事故",
};

async function Overview() {
  const [deliveries, storage, fsd, milesEst, milesMeasured, areas, cityAreas, adsLast, events, health] = await Promise.all([
    series("deliveries.total"),
    latest("energy_storage.deployed"),
    latest("fsd.subscribers.active"),
    latest("robotaxi.miles.cumulative_estimated"),
    latest("robotaxi.miles.cumulative_measured"),
    currentServiceAreas(),
    latestByEntity("robotaxi.service_area"),
    series("nhtsa.sgo.ads_reports"),
    recentEvents(10),
    collectorHealth(),
  ]);
  const award = await awardProgress();
  const goal = (n: number) => award.progress.find((p) => p.n === n);

  const rtLive = areas.filter((a) => a.service === "robotaxi" && a.status === "live");
  const rtSoon = areas.filter((a) => a.service === "robotaxi" && a.status === "coming_soon");
  const ccLive = areas.filter((a) => a.service === "cybercab" && a.status === "live");
  const totalArea = cityAreas.reduce((s, r) => s + r.value, 0);
  const lastDel = deliveries.at(-1);
  const prevYear = deliveries.find((d) => lastDel && d.period_end && d.period_end.slice(5) === lastDel.period_end?.slice(5) && Number(d.period_end.slice(0, 4)) === Number(lastDel.period_end.slice(0, 4)) - 1);
  const yoy = lastDel && prevYear ? (lastDel.value / prevYear.value - 1) * 100 : null;
  // 最近一个月申报滞后，取倒数第二个完整月
  const adsFull = adsLast.length > 1 ? adsLast.at(-2) : adsLast.at(-1);
  const problems = health.filter((h) => !["ok", "unchanged"].includes(h.status));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi
          label={lastDel ? `季度交付（${quarterLabel(lastDel.period_end!)}）` : "季度交付"}
          value={lastDel ? big(lastDel.value) : "—"}
          unit={lastDel ? "辆" : undefined}
          confidence={lastDel?.confidence}
          sub={lastDel ? (yoy !== null ? `同比 ${yoy >= 0 ? "+" : ""}${yoy.toFixed(1)}%` : "SEC 8-K") : "待配置 SEC 采集"}
          href={lastDel?.source_url}
        />
        <Kpi
          label="FSD 活跃订阅"
          value={fsd ? big(fsd.value) : "—"}
          confidence={fsd?.confidence}
          sub={fsd ? `截至 ${day(fsd.period_end ?? fsd.as_of)}，含早期买断` : undefined}
          href={fsd?.source_url}
        />
        <Kpi
          label="Robotaxi 累计里程"
          value={milesEst ? big(milesEst.value) : "—"}
          unit="英里"
          confidence={milesEst?.confidence}
          sub={milesMeasured ? `实测 ${big(milesMeasured.value)}（截至 ${day(milesMeasured.as_of)}）` : undefined}
        />
        <Kpi label="Robotaxi 运营城市" value={rtLive.length} unit="个" sub={`即将上线 ${rtSoon.length} 个`} />
        <Kpi label="Cybercab 运营城市" value={ccLive.length} unit="个" sub={ccLive.map((c) => c.name_zh).join("、") || "—"} />
        <Kpi
          label="服务区总面积（已知城市）"
          value={num(totalArea, 0)}
          unit="平方英里"
          sub={`${cityAreas.length} 个城市有面积数据，多为第三方测绘`}
        />
        <Kpi
          label="储能部署（季度）"
          value={storage ? num(storage.value, 1) : "—"}
          unit={storage ? "GWh" : undefined}
          confidence={storage?.confidence}
          sub={storage ? quarterLabel(storage.period_end!) : "待配置 SEC 采集"}
        />
        <Kpi
          label="无人驾驶事故报告"
          value={adsFull ? adsFull.value : "—"}
          unit="份"
          confidence={adsFull?.confidence}
          sub={adsFull ? `${adsFull.period_start?.slice(0, 7)}，NHTSA SGO` : "NHTSA SGO"}
        />
      </div>

      <Card
        title="CEO 薪酬方案经营目标"
        extra={
          <Link href="/goals" className="hover:underline">
            已达成 {award.achieved} / 12 · 详情
          </Link>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {award.market && (
            <div>
              <div className="flex justify-between text-xs text-zinc-500">
                <span>市值 2.0 万亿美元（第一档）</span>
                <span className="tabular-nums">{((award.market.effective / 2e12) * 100).toFixed(0)}%</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-800">
                <div className="h-full bg-blue-500" style={{ width: `${Math.min(100, (award.market.effective / 2e12) * 100)}%` }} />
              </div>
            </div>
          )}
          {[1, 2, 5].map((n) => {
            const g = goal(n);
            if (!g) return null;
            const pct = g.ratio != null ? Math.min(100, g.ratio * 100) : 0;
            return (
              <div key={n}>
                <div className="flex justify-between text-xs text-zinc-500">
                  <span>{g.label}</span>
                  <span className="tabular-nums">{g.ratio != null ? `${(g.ratio * 100).toFixed(0)}%` : "未披露"}</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-800">
                  <div className="h-full bg-blue-500" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="全球季度交付" extra="SEC 8-K" className="lg:col-span-2">
          {deliveries.length ? (
            <Chart
              xType="category"
              categories={deliveries.map((d) => quarterLabel(d.period_end!))}
              series={[{ name: "交付", kind: "bar", data: deliveries.map((d) => [d.period_end!, d.value]) }]}
              yUnit="辆"
            />
          ) : (
            <Empty>
              还没有交付数据。SEC 要求请求头里写明联系邮箱：在仓库根目录 <code>.env</code> 填好 <code>SEC_USER_AGENT</code> 后运行 <code>tmon run sec_deliveries</code>，会自动回填历史季度。
            </Empty>
          )}
        </Card>

        <Card title="采集健康度" extra={<Link href="/admin" className="hover:underline">详情</Link>}>
          <ul className="space-y-2 text-sm">
            {health.map((h) => (
              <li key={h.collector} className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs">{h.collector}</span>
                <span className={`text-xs ${RUN_STATUS[h.status]?.className ?? ""}`}>{RUN_STATUS[h.status]?.label ?? h.status}</span>
              </li>
            ))}
          </ul>
          {problems.length > 0 && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">{problems.length} 个采集器需要处理，见后台。</p>}
          <p className="mt-3 text-xs text-zinc-500">城市、里程、价格来自 Tesla 官网页面，由人工打开浏览后录入（官网拒绝自动采集程序）。</p>
        </Card>
      </div>

      <Card title="最近事件">
        {events.length ? (
          <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {events.map((e) => (
              <li key={e.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-baseline sm:gap-4">
                <span className="w-24 shrink-0 font-mono text-xs text-zinc-500">{e.occurred_at}</span>
                <span className="w-16 shrink-0 text-xs text-zinc-500">{EVENT_LABEL[e.type] ?? e.type}</span>
                <span className="flex-1 text-sm">
                  {e.title}
                  {e.summary && <span className="ml-2 text-zinc-500">{e.summary}</span>}
                </span>
                <span className="text-xs">
                  <SourceLink url={e.source_url} />
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <Empty>暂无事件</Empty>
        )}
      </Card>
    </div>
  );
}
