import { Suspense } from "react";
import Chart, { type SeriesSpec } from "@/components/Chart";
import { Badge, Card, Empty, Loading, PageHeader, SourceLink, tableWrap, tbody, td, th } from "@/components/ui";
import { big, day, num, SQ_MI_TO_KM2, STATUS_LABEL } from "@/lib/format";
import {
  currentServiceAreas,
  incidentBreakdown,
  latestByEntity,
  recentIncidents,
  series,
  seriesAllEntities,
  type ServiceArea,
} from "@/lib/queries";

export default function RobotaxiPage() {
  return (
    <>
      <PageHeader
        title="Robotaxi / Cybercab"
        desc="运营城市、服务区面积、累计里程与事故报告。注意：Tesla 的 live 里程计数器是按当前速度推算的估算值，实测里程单独列出。"
      />
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </>
  );
}

const pts = (rows: { as_of: Date; value: number }[]): [string, number][] =>
  rows.map((r) => [new Date(r.as_of).toISOString().slice(0, 10), r.value]);

async function Content() {
  const [areas, est, measured, areaLatest, areaSeries, ads, adsCc, incidents, breakdown] = await Promise.all([
    currentServiceAreas(),
    series("robotaxi.miles.cumulative_estimated"),
    series("robotaxi.miles.cumulative_measured"),
    latestByEntity("robotaxi.service_area"),
    seriesAllEntities("robotaxi.service_area"),
    series("nhtsa.sgo.ads_reports"),
    series("nhtsa.sgo.ads_reports_cybercab"),
    recentIncidents(15),
    incidentBreakdown(),
  ]);

  const areaByCity = new Map(areaLatest.map((a) => [a.entity_id, a]));
  const byCity = new Map<string, [string, number][]>();
  for (const r of areaSeries) {
    const k = r.name_zh;
    byCity.set(k, [...(byCity.get(k) ?? []), [new Date(r.as_of).toISOString().slice(0, 10), r.value]]);
  }
  const areaSpecs: SeriesSpec[] = [...byCity.entries()].map(([name, data]) => ({ name, kind: "line", data, step: true }));

  const months = [...new Set(ads.map((r) => r.period_start!))].sort();
  const ccMap = new Map(adsCc.map((r) => [r.period_start!, r.value]));
  const adsMap = new Map(ads.map((r) => [r.period_start!, r.value]));
  const cybercabReports = breakdown.filter((b) => b.model === "Cybercab").reduce((s, b) => s + b.n, 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="累计自动驾驶里程" extra="英里">
          {est.length ? (
            <Chart
              series={[
                { name: "官方估算（live counter）", kind: "line", data: pts(est) },
                { name: "实测（安全报告）", kind: "scatter", data: pts(measured), color: "#0d9488" },
              ]}
              yUnit="英里"
            />
          ) : (
            <Empty>暂无数据，可在后台录入</Empty>
          )}
          <p className="mt-2 text-xs text-zinc-500">
            最新估算 {est.at(-1) ? `${big(est.at(-1)!.value)}（${day(est.at(-1)!.as_of)}）` : "—"}；安全报告按城市列出实测里程（奥斯汀 212 万、达拉斯 61 万、休斯敦 23 万、奥兰多 6.1 万、坦帕 5.3 万、迈阿密 4.6 万，截至 2026-10-18），但不按车型拆分，Cybercab 单独里程未披露。
          </p>
        </Card>

        <Card title="服务区面积" extra="平方英里，按城市">
          {areaSpecs.length ? <Chart series={areaSpecs} yUnit="平方英里" /> : <Empty>暂无测绘数据</Empty>}
          <p className="mt-2 text-xs text-zinc-500">多为第三方测绘（Robotaxi Tracker）；实际可下单区域通常小于宣称范围。</p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <CityTable title="Robotaxi 城市" rows={areas.filter((a) => a.service === "robotaxi")} areaByCity={areaByCity} />
        <CityTable title="Cybercab 城市" rows={areas.filter((a) => a.service === "cybercab")} areaByCity={areaByCity} />
      </div>

      <Card title="NHTSA 无人驾驶事故报告（特斯拉）" extra="按事故月份；最后一个月（淡色）数据未齐">
        {months.length ? (
          <Chart
            xType="category"
            categories={months.map((m) => m.slice(0, 7))}
            partialLast
            series={[
              { name: "其他车型（Model Y 等）", kind: "bar", stack: "a", data: months.map((m) => [m, (adsMap.get(m) ?? 0) - (ccMap.get(m) ?? 0)]) },
              { name: "Cybercab", kind: "bar", stack: "a", data: months.map((m) => [m, ccMap.get(m) ?? 0]), color: "#d97706" },
            ]}
            yUnit="份"
          />
        ) : (
          <Empty>暂无数据</Empty>
        )}
        <p className="mt-2 text-xs text-zinc-500">
          共 {breakdown.reduce((s, b) => s + b.n, 0)} 份报告，其中 Cybercab {cybercabReports} 份。报告数不等于事故率：还需要除以对应期间的里程。
        </p>
      </Card>

      <Card title="最近的事故报告">
        <div className={tableWrap}>
          <table className="min-w-full">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>月份</th>
                <th className={th}>地点</th>
                <th className={th}>车型</th>
                <th className={th}>碰撞对象</th>
                <th className={th}>最高伤情</th>
                <th className={th}>车速 mph</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {incidents.map((i) => (
                <tr key={i.report_id}>
                  <td className={`${td} font-mono text-xs`}>{i.incident_month?.slice(0, 7) ?? "—"}</td>
                  <td className={td}>{[i.city, i.state].filter(Boolean).join(", ") || "—"}</td>
                  <td className={td}>{i.model}</td>
                  <td className={td}>{i.crash_with}</td>
                  <td className={`${td} text-xs`}>{i.highest_injury}</td>
                  <td className={`${td} tabular-nums`}>{i.sv_precrash_speed || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          来源：<SourceLink url="https://www.nhtsa.gov/laws-regulations/standing-general-order-crash-reporting" />
        </p>
      </Card>
    </div>
  );
}

function CityTable({
  title,
  rows,
  areaByCity,
}: {
  title: string;
  rows: ServiceArea[];
  areaByCity: Map<string, { value: number; confidence: string; as_of: Date }>;
}) {
  return (
    <Card title={title} extra={`${rows.filter((r) => r.status === "live").length} 个运营中`}>
      {rows.length ? (
        <div className={tableWrap}>
          <table className="min-w-full">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>城市</th>
                <th className={th}>状态</th>
                <th className={th}>自</th>
                <th className={th}>面积</th>
                <th className={th}>来源</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {rows.map((r) => {
                const a = areaByCity.get(r.city_id);
                return (
                  <tr key={r.city_id + r.service}>
                    <td className={`${td} whitespace-nowrap`} title={r.name}>
                      {r.name_zh}
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      <span className={r.status === "live" ? "text-emerald-700 dark:text-emerald-300" : "text-zinc-500"}>{STATUS_LABEL[r.status]}</span>
                    </td>
                    <td className={`${td} whitespace-nowrap font-mono text-xs`} title={r.note ?? undefined}>
                      {r.valid_from}
                      {r.note?.includes("首次观测") && <span className="ml-1 text-zinc-400">*</span>}
                    </td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>
                      {a ? (
                        <span title={`约 ${num(a.value * SQ_MI_TO_KM2, 0)} 平方公里，${day(a.as_of)}`}>
                          {num(a.value, 0)} <Badge confidence={a.confidence} />
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={`${td} text-xs`}>
                      <SourceLink url={r.source_url} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>暂无城市</Empty>
      )}
      <p className="mt-2 text-xs text-zinc-500">* 上线日期未核实，显示的是首次观测日。</p>
    </Card>
  );
}
