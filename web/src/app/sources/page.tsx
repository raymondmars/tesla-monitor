import { Suspense } from "react";
import { Badge, Card, Loading, PageHeader, SourceLink, tableWrap, tbody, td, th } from "@/components/ui";
import { CONFIDENCE, day } from "@/lib/format";
import { sourcesAndMetrics } from "@/lib/queries";
import { DISCLAIMER, REPO_URL } from "@/lib/site";

export default function SourcesPage() {
  return (
    <>
      <PageHeader title="数据说明" desc="每个指标从哪里来、可信度如何。同一指标有多个来源时，按来源优先级选一个展示。" />
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </>
  );
}

const KIND: Record<string, string> = { official: "官方", third_party: "第三方", media: "媒体", estimate: "估算", manual: "手工" };

async function Content() {
  const [sources, metrics] = await sourcesAndMetrics();
  return (
    <div className="space-y-6">
      <Card title="免责声明">
        <div className="space-y-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          <p>{DISCLAIMER}</p>
          <p>
            网站与 Tesla, Inc. 没有任何关联。采集程序和网站代码已开源：
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline dark:text-blue-400">
              {REPO_URL.replace("https://", "")}
            </a>
            ，欢迎核对数据口径或提出修正。
          </p>
        </div>
      </Card>
      <Card title="可信度等级">
        <ul className="grid gap-2 sm:grid-cols-2">
          {Object.entries(CONFIDENCE).map(([k, v]) => (
            <li key={k} className="flex items-center gap-2 text-sm">
              <Badge confidence={k} />
              <span className="text-zinc-600 dark:text-zinc-400">{v.hint}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="指标">
        <div className={tableWrap}>
          <table className="min-w-full">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>指标</th>
                <th className={th}>单位</th>
                <th className={th}>粒度</th>
                <th className={th}>记录数</th>
                <th className={th}>最新</th>
                <th className={th}>说明</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {metrics.map((m) => (
                <tr key={m.key}>
                  <td className={td}>
                    {m.name}
                    <div className="font-mono text-[11px] text-zinc-400">{m.key}</div>
                  </td>
                  <td className={td}>{m.unit}</td>
                  <td className={td}>{m.granularity}</td>
                  <td className={`${td} tabular-nums`}>{m.n}</td>
                  <td className={`${td} font-mono text-xs`}>{m.last ? day(m.last) : <span className="text-amber-700 dark:text-amber-300">无数据</span>}</td>
                  <td className={`${td} text-xs text-zinc-500`}>{m.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="数据源">
        <div className={tableWrap}>
          <table className="min-w-full">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>来源</th>
                <th className={th}>类型</th>
                <th className={th}>优先级</th>
                <th className={th}>备注</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {sources.map((s) => (
                <tr key={s.id}>
                  <td className={td}>
                    {s.name}
                    <div className="text-xs">
                      <SourceLink url={s.url} />
                    </div>
                  </td>
                  <td className={td}>{KIND[s.kind] ?? s.kind}</td>
                  <td className={`${td} tabular-nums`}>{s.priority}</td>
                  <td className={`${td} text-xs text-zinc-500`}>{s.terms_note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
