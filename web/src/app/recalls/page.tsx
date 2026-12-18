import { Suspense } from "react";
import Chart from "@/components/Chart";
import { Card, Empty, Kpi, Loading, PageHeader, tableWrap, tbody, td, th } from "@/components/ui";
import { big, day, num } from "@/lib/format";
import { investigations, recalls, type Investigation } from "@/lib/queries";

export default function RecallsPage() {
  return (
    <>
      <PageHeader
        title="召回与调查"
        desc="美国 NHTSA 对特斯拉的召回和缺陷调查。召回数据来自美国交通部开放数据，调查数据来自 NHTSA 缺陷调查办公室（ODI），每 12 小时检查一次。"
      />
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </>
  );
}

const KIND: Record<string, string> = {
  PE: "初步评估",
  EA: "工程分析",
  RQ: "召回质询",
  DP: "缺陷请愿",
  AQ: "审计质询",
  RP: "召回请愿",
};

const nhtsaLink = (id: string) => `https://www.nhtsa.gov/?nhtsaId=${id}`;

function Models({ models, years }: { models: string[] | null; years?: string | null }) {
  if (!models?.length) return <span className="text-zinc-400">—</span>;
  return (
    <span>
      {models.join("、")}
      {years && <span className="ml-1 text-zinc-500">{years}</span>}
    </span>
  );
}

function InvTable({ rows }: { rows: Investigation[] }) {
  return (
    <div className={tableWrap}>
      <table className="w-full">
        <thead className="bg-zinc-50 dark:bg-zinc-800/50">
          <tr>
            <th className={th}>编号</th>
            <th className={th}>类型</th>
            <th className={th}>立案</th>
            <th className={th}>结案</th>
            <th className={th}>车型 / 年款</th>
            <th className={th}>主题</th>
          </tr>
        </thead>
        <tbody className={tbody}>
          {rows.map((i) => (
            <tr key={i.action_number}>
              <td className={`${td} whitespace-nowrap font-mono text-xs`}>
                <a href={nhtsaLink(i.action_number)} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline dark:text-sky-400">
                  {i.action_number}
                </a>
              </td>
              <td className={`${td} whitespace-nowrap`}>{KIND[i.kind] ?? i.kind}</td>
              <td className={`${td} whitespace-nowrap tabular-nums`}>{day(i.opened)}</td>
              <td className={`${td} whitespace-nowrap tabular-nums`}>
                {i.closed ? day(i.closed) : <span className="text-amber-600 dark:text-amber-400">进行中</span>}
                {i.campaign_id && <div className="text-xs text-zinc-500">→ 召回 {i.campaign_id}</div>}
              </td>
              <td className={td}>
                <Models models={i.models} years={i.model_years} />
              </td>
              <td className={td}>{i.subject}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Content() {
  const [rcl, inv] = await Promise.all([recalls(), investigations()]);
  if (!rcl.length && !inv.length) return <Empty>暂无数据，先运行 nhtsa_recalls / nhtsa_investigations 采集器</Empty>;

  const thisYear = new Date().getFullYear();
  const byYear = new Map<number, { n: number; vehicles: number; ota: number }>();
  for (const r of rcl) {
    const y = Number(r.received_date.slice(0, 4));
    const e = byYear.get(y) ?? { n: 0, vehicles: 0, ota: 0 };
    e.n += 1;
    e.vehicles += r.potentially_affected ?? 0;
    e.ota += r.ota_remedy ? 1 : 0;
    byYear.set(y, e);
  }
  const years = [...byYear.keys()].filter((y) => y >= 2018).sort();
  const cur = byYear.get(thisYear);
  const open = inv.filter((i) => !i.closed);
  const closed = inv.filter((i) => i.closed);
  const otaTotal = rcl.filter((r) => r.ota_remedy).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="进行中的缺陷调查" value={open.length} unit="项" confidence="official" sub={`历史共 ${inv.length} 项`} />
        <Kpi label={`${thisYear} 年召回`} value={cur?.n ?? 0} unit="次" confidence="official" sub={`涉及约 ${big(cur?.vehicles ?? 0)} 辆`} />
        <Kpi label="累计召回" value={rcl.length} unit="次" confidence="official" sub={`最近一次 ${day(rcl[0]?.received_date)}`} />
        <Kpi label="OTA 软件修复占比" value={rcl.length ? Math.round((otaTotal / rcl.length) * 100) : 0} unit="%" sub={`${otaTotal} / ${rcl.length} 次召回无需进店`} />
      </div>

      <Card title="进行中的缺陷调查" extra="调查可能升级为工程分析或导致召回">
        {open.length ? <InvTable rows={open} /> : <Empty>当前没有进行中的调查</Empty>}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="每年召回次数" extra="按 NHTSA 收到召回报告的年份；自 2018 年">
          <Chart
            xType="category"
            categories={years.map(String)}
            partialLast={years.at(-1) === thisYear}
            series={[
              { name: "OTA 修复", kind: "bar", stack: "n", data: years.map((y) => [String(y), byYear.get(y)!.ota]) },
              { name: "需进店", kind: "bar", stack: "n", data: years.map((y) => [String(y), byYear.get(y)!.n - byYear.get(y)!.ota]) },
            ]}
            yUnit="次"
          />
        </Card>
        <Card title="每年召回涉及车辆" extra="各次召回之和，同一辆车可能被多次计算">
          <Chart
            xType="category"
            categories={years.map(String)}
            partialLast={years.at(-1) === thisYear}
            series={[{ name: "涉及车辆", kind: "bar", data: years.map((y) => [String(y), byYear.get(y)!.vehicles]) }]}
            yUnit="辆"
          />
        </Card>
      </div>

      <Card title="召回记录" extra={`共 ${rcl.length} 次`}>
        <div className={`${tableWrap} max-h-[560px] overflow-y-auto`}>
          <table className="w-full">
            <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-800">
              <tr>
                <th className={th}>日期</th>
                <th className={th}>编号</th>
                <th className={th}>问题</th>
                <th className={th}>车型</th>
                <th className={`${th} text-right`}>涉及车辆</th>
                <th className={th}>修复方式</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {rcl.map((r) => (
                <tr key={r.campaign_id}>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>{day(r.received_date)}</td>
                  <td className={`${td} whitespace-nowrap font-mono text-xs`}>
                    <a href={r.url ?? nhtsaLink(r.campaign_id)} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline dark:text-sky-400">
                      {r.campaign_id}
                    </a>
                  </td>
                  <td className={td}>
                    {r.subject}
                    {r.component && <div className="text-xs text-zinc-500">{r.component}</div>}
                  </td>
                  <td className={td}>
                    <Models models={r.models} />
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{num(r.potentially_affected)}</td>
                  <td className={`${td} whitespace-nowrap`}>{r.ota_remedy ? "OTA 软件更新" : "进店维修"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-zinc-500">“修复方式”根据补救措施描述里是否提到 over-the-air 判断；车型从召回描述中提取。</p>
      </Card>

      <Card title="已结案的调查" extra={`共 ${closed.length} 项`}>
        {closed.length ? <InvTable rows={closed} /> : <Empty>暂无</Empty>}
      </Card>
    </div>
  );
}
