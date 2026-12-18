import { Suspense } from "react";
import Chart from "@/components/Chart";
import { Card, Empty, Kpi, Loading, PageHeader } from "@/components/ui";
import { quarterLabel } from "@/lib/format";
import { financials, type FinRow } from "@/lib/queries";

export default function FinancialsPage() {
  return (
    <>
      <PageHeader
        title="财务"
        desc="季度收入、毛利率、利润和现金流，来自特斯拉提交给 SEC 的 10-Q / 10-K（XBRL 数据），新财报发布后自动更新。金额单位：亿美元。"
      />
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </>
  );
}

const YI = 1e8;
const SEGMENT_FROM = "2022-09-30"; // 此前汽车销售与碳积分合并披露

type Q = Record<string, number | undefined>;

function margin(profit?: number, rev?: number) {
  return profit != null && rev ? Number(((profit / rev) * 100).toFixed(1)) : NaN;
}

function yi(v?: number) {
  return v != null ? Number((v / YI).toFixed(1)) : NaN;
}

function fmtYi(v?: number) {
  return v != null ? (v / YI).toLocaleString("zh-CN", { maximumFractionDigits: 1 }) : "—";
}

function yoy(cur?: number, prev?: number) {
  if (cur == null || !prev) return null;
  const v = ((cur - prev) / Math.abs(prev)) * 100;
  return `同比 ${v >= 0 ? "+" : ""}${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}%`;
}

async function Content() {
  const rows = await financials();
  if (!rows.length) return <Empty>暂无数据，先运行 sec_financials 采集器</Empty>;

  const byQ = new Map<string, Q>();
  for (const r of rows as FinRow[]) {
    const key = r.entity_id === "global" ? r.metric_key : `${r.metric_key}:${r.entity_id}`;
    const q = byQ.get(r.period_end) ?? {};
    q[key.replace("fin.", "")] = r.value;
    byQ.set(r.period_end, q);
  }
  const ends = [...byQ.keys()].sort();
  const g = (e: string, k: string) => byQ.get(e)?.[k];
  const cats = ends.map(quarterLabel);
  const segEnds = ends.filter((e) => e >= SEGMENT_FROM);
  const segCats = segEnds.map(quarterLabel);

  const last = ends.at(-1)!;
  const prevYear = ends.find((e) => e === `${Number(last.slice(0, 4)) - 1}${last.slice(4)}`);
  const autoGm = (e: string) => margin((g(e, "revenue.automotive_sales") ?? 0) - (g(e, "cost.automotive_sales") ?? NaN), g(e, "revenue.automotive_sales"));
  const energyGm = (e: string) => margin((g(e, "revenue.energy") ?? 0) - (g(e, "cost.energy") ?? NaN), g(e, "revenue.energy"));
  const servicesGm = (e: string) => margin((g(e, "revenue.services") ?? 0) - (g(e, "cost.services") ?? NaN), g(e, "revenue.services"));
  const fcf = (e: string) => {
    const o = g(e, "operating_cash_flow");
    const c = g(e, "capex");
    return o != null && c != null ? o - c : undefined;
  };
  const cashAll = (e: string) => {
    const c = g(e, "cash");
    return c != null ? c + (g(e, "short_term_investments") ?? 0) : undefined;
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-zinc-500">最新：{quarterLabel(last)}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="季度收入" value={fmtYi(g(last, "revenue.total"))} unit="亿美元" confidence="official" sub={yoy(g(last, "revenue.total"), prevYear ? g(prevYear, "revenue.total") : undefined) ?? undefined} />
        <Kpi label="汽车毛利率（不含碳积分）" value={autoGm(last).toFixed(1)} unit="%" confidence="official" sub={prevYear ? `去年同期 ${autoGm(prevYear).toFixed(1)}%` : undefined} />
        <Kpi label="储能毛利率" value={energyGm(last).toFixed(1)} unit="%" confidence="official" sub={`储能收入 ${fmtYi(g(last, "revenue.energy"))} 亿美元`} />
        <Kpi label="营业利润率" value={margin(g(last, "operating_income"), g(last, "revenue.total")).toFixed(1)} unit="%" confidence="official" sub={`营业利润 ${fmtYi(g(last, "operating_income"))} 亿美元`} />
        <Kpi label="碳积分收入" value={fmtYi(g(last, "revenue.regulatory_credits"))} unit="亿美元" confidence="official" sub={yoy(g(last, "revenue.regulatory_credits"), prevYear ? g(prevYear, "revenue.regulatory_credits") : undefined) ?? undefined} />
        <Kpi label="自由现金流" value={fmtYi(fcf(last))} unit="亿美元" confidence="official" sub="经营现金流 − 资本开支" />
        <Kpi label="资本开支" value={fmtYi(g(last, "capex"))} unit="亿美元" confidence="official" sub={yoy(g(last, "capex"), prevYear ? g(prevYear, "capex") : undefined) ?? undefined} />
        <Kpi label="现金及短期投资" value={fmtYi(cashAll(last))} unit="亿美元" confidence="official" sub="季末余额" />
      </div>

      <Card title="收入构成" extra={`按业务，${segCats[0]} 起（此前汽车销售与碳积分合并披露）`}>
        {segEnds.length ? (
          <Chart
            xType="category"
            categories={segCats}
            series={[
              { name: "汽车销售", kind: "bar", stack: "r", data: segEnds.map((e) => [e, yi(g(e, "revenue.automotive_sales"))]) },
              { name: "碳积分", kind: "bar", stack: "r", data: segEnds.map((e) => [e, yi(g(e, "revenue.regulatory_credits"))]) },
              { name: "汽车租赁", kind: "bar", stack: "r", data: segEnds.map((e) => [e, yi(g(e, "revenue.automotive_leasing"))]) },
              { name: "储能与光伏", kind: "bar", stack: "r", data: segEnds.map((e) => [e, yi(g(e, "revenue.energy"))]) },
              { name: "服务及其他", kind: "bar", stack: "r", data: segEnds.map((e) => [e, yi(g(e, "revenue.services"))]) },
            ]}
            yUnit="亿美元"
            height={320}
          />
        ) : (
          <Empty>暂无</Empty>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="毛利率" extra="汽车毛利率不含碳积分和租赁">
          <Chart
            xType="category"
            categories={segCats}
            series={[
              { name: "整体", kind: "line", data: segEnds.map((e) => [e, margin(g(e, "gross_profit"), g(e, "revenue.total"))]) },
              { name: "汽车（不含碳积分）", kind: "line", data: segEnds.map((e) => [e, autoGm(e)]) },
              { name: "储能", kind: "line", data: segEnds.map((e) => [e, energyGm(e)]) },
              { name: "服务及其他", kind: "line", data: segEnds.map((e) => [e, servicesGm(e)]) },
            ]}
            yUnit="%"
          />
        </Card>
        <Card title="利润" extra="2019 年起">
          <Chart
            xType="category"
            categories={cats}
            series={[
              { name: "营业利润", kind: "bar", data: ends.map((e) => [e, yi(g(e, "operating_income"))]) },
              { name: "归母净利润", kind: "bar", data: ends.map((e) => [e, yi(g(e, "net_income"))]) },
              { name: "碳积分收入", kind: "line", dashed: true, data: ends.map((e) => [e, yi(g(e, "revenue.regulatory_credits"))]) },
            ]}
            yUnit="亿美元"
          />
        </Card>
        <Card title="现金流" extra="自由现金流 = 经营现金流 − 资本开支">
          <Chart
            xType="category"
            categories={cats}
            series={[
              { name: "经营现金流", kind: "bar", data: ends.map((e) => [e, yi(g(e, "operating_cash_flow"))]) },
              { name: "资本开支", kind: "bar", data: ends.map((e) => [e, yi(g(e, "capex"))]) },
              { name: "自由现金流", kind: "line", data: ends.map((e) => [e, yi(fcf(e))]) },
            ]}
            yUnit="亿美元"
          />
        </Card>
        <Card title="地区收入" extra="其他地区 = 总收入 − 美国 − 中国">
          <Chart
            xType="category"
            categories={cats}
            series={[
              { name: "美国", kind: "bar", stack: "g", data: ends.map((e) => [e, yi(g(e, "revenue.region:US"))]) },
              { name: "中国", kind: "bar", stack: "g", data: ends.map((e) => [e, yi(g(e, "revenue.region:CN"))]) },
              { name: "其他地区", kind: "bar", stack: "g", data: ends.map((e) => [e, yi(g(e, "revenue.region:rest_of_world"))]) },
            ]}
            yUnit="亿美元"
          />
        </Card>
        <Card title="研发与销售管理费用">
          <Chart
            xType="category"
            categories={cats}
            series={[
              { name: "研发", kind: "line", data: ends.map((e) => [e, yi(g(e, "rd_expense"))]) },
              { name: "销售及管理", kind: "line", data: ends.map((e) => [e, yi(g(e, "sga_expense"))]) },
            ]}
            yUnit="亿美元"
          />
        </Card>
        <Card title="现金及短期投资" extra="季末余额">
          <Chart
            xType="category"
            categories={cats}
            series={[
              { name: "现金及等价物", kind: "bar", stack: "c", data: ends.map((e) => [e, yi(g(e, "cash"))]) },
              { name: "短期投资", kind: "bar", stack: "c", data: ends.map((e) => [e, yi(g(e, "short_term_investments"))]) },
            ]}
            yUnit="亿美元"
          />
        </Card>
      </div>

      <p className="text-xs text-zinc-500">
        数据来自 XBRL 标注：有三个月数值直接使用；现金流在 10-Q 里只有年初至今累计值，按相减推算；第四季度 = 全年 − 前三季度。
        同一期间以最新申报为准，财报重述会自动更新。
      </p>
    </div>
  );
}
