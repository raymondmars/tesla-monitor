import { Suspense } from "react";
import Link from "next/link";
import Chart from "@/components/Chart";
import { Badge, Card, Empty, Loading, PageHeader, SourceLink, tableWrap, tbody, td, th } from "@/components/ui";
import { big, money, quarterLabel } from "@/lib/format";
import { currentPrices, entityOptions, priceHistory, series } from "@/lib/queries";

export default function FsdPage() {
  return (
    <>
      <PageHeader title="FSD" desc="活跃订阅量、全球各地区价格、L2 辅助驾驶事故报告。" />
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </>
  );
}

const PRODUCT_LABEL: Record<string, string> = {
  fsd_subscription: "FSD 订阅",
  fsd_purchase: "FSD 买断",
};

async function Content() {
  const [subs, prices, history, countries, adas] = await Promise.all([
    series("fsd.subscribers.active"),
    currentPrices(),
    priceHistory("fsd_subscription"),
    entityOptions("country"),
    series("nhtsa.sgo.adas_reports"),
  ]);

  const fsdPrices = prices.filter((p) => p.product.startsWith("fsd_"));
  const covered = new Set(fsdPrices.map((p) => p.country_id));
  const missing = countries.filter((c) => !covered.has(c.id));
  const last = subs.at(-1);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="FSD 活跃订阅" extra="含早期一次性买断用户" className="lg:col-span-2">
          {subs.length ? (
            <Chart
              xType="category"
              categories={subs.map((s) => quarterLabel(s.period_end ?? new Date(s.as_of).toISOString()))}
              series={[{ name: "活跃订阅", kind: "bar", data: subs.map((s) => [s.period_end!, s.value]) }]}
              yUnit="人"
            />
          ) : (
            <Empty>暂无数据</Empty>
          )}
        </Card>
        <Card title="说明">
          <ul className="list-disc space-y-2 pl-4 text-sm text-zinc-600 dark:text-zinc-400">
            <li>最新：{last ? `${big(last.value)}（${quarterLabel(last.period_end!)}）` : "—"}</li>
            <li>特斯拉只披露全球总数，没有分地区订阅量。</li>
            <li>2026 年 2 月起停售一次性买断，新用户只能订阅。</li>
            <li>Musk 薪酬方案的目标之一：连续 3 个月 1,000 万活跃订阅。</li>
          </ul>
        </Card>
      </div>

      <Card title="各地区价格" extra={<Link href="/admin#price" className="hover:underline">录入价格</Link>}>
        {fsdPrices.length ? (
          <div className={tableWrap}>
            <table className="min-w-full">
              <thead className="bg-zinc-50 dark:bg-zinc-800/50">
                <tr>
                  <th className={th}>地区</th>
                  <th className={th}>产品</th>
                  <th className={th}>本币价格</th>
                  <th className={th}>折合美元</th>
                  <th className={th}>生效</th>
                  <th className={th}>可信度</th>
                  <th className={th}>来源</th>
                </tr>
              </thead>
              <tbody className={tbody}>
                {fsdPrices.map((p) => (
                  <tr key={p.country_id + p.product + p.billing}>
                    <td className={td}>{p.name_zh}</td>
                    <td className={td}>
                      {PRODUCT_LABEL[p.product] ?? p.product}
                      <span className="ml-1 text-xs text-zinc-400">{p.billing === "monthly" ? "/月" : "一次性"}</span>
                    </td>
                    <td className={`${td} tabular-nums`}>{money(p.price, p.currency)}</td>
                    <td className={`${td} tabular-nums`} title={p.fx_date ? `汇率日期 ${p.fx_date}` : undefined}>
                      {p.per_usd ? money(p.price / p.per_usd, "USD") : "—"}
                    </td>
                    <td className={`${td} font-mono text-xs`}>{p.valid_from}</td>
                    <td className={td}>
                      <Badge confidence={p.confidence} />
                    </td>
                    <td className={`${td} text-xs`}>
                      <SourceLink url={p.source_url} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>暂无价格</Empty>
        )}
        {missing.length > 0 && (
          <p className="mt-3 text-xs text-zinc-500">
            还没有价格的地区：{missing.map((m) => m.name_zh).join("、")}。官网价格由人工打开各国订阅支持页或车辆配置器读取后录入；折合美元按欧洲央行最新汇率。
          </p>
        )}
      </Card>

      {history.length > 1 && (
        <Card title="订阅价格变动记录">
          <ul className="space-y-1 text-sm">
            {history.map((h, i) => (
              <li key={i} className="flex gap-4">
                <span className="w-24 font-mono text-xs text-zinc-500">{h.valid_from}</span>
                <span>{h.name_zh}</span>
                <span className="tabular-nums">{money(h.price, h.currency)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="NHTSA L2 辅助驾驶事故报告（特斯拉）" extra="Autopilot / FSD Supervised，按事故月份">
        {adas.length ? (
          <Chart
            xType="category"
            categories={adas.map((r) => r.period_start!.slice(0, 7))}
            partialLast
            markers={[{ at: "2025-06", label: "报告规则变更" }]}
            series={[{ name: "报告数", kind: "bar", data: adas.map((r) => [r.period_start!, r.value]) }]}
            yUnit="份"
          />
        ) : (
          <Empty>暂无数据</Empty>
        )}
        <p className="mt-2 text-xs text-zinc-500">最后一个月（淡色）数据未齐：NHTSA 分批发布，文件只包含截至发布日已提交的报告，下次更新后会补上；倒数第二个月也可能略偏低。虚线处（2025-06-16）NHTSA 报告规则第三次修订生效：较轻事故的报告范围收窄、时限调整，之前的数据来自归档文件，前后报告数不能直接比较。报告数受车队规模和申报规则影响，不能直接当作安全性指标。</p>
      </Card>
    </div>
  );
}
