import { Suspense } from "react";
import { Badge, Card, Loading, PageHeader, SourceLink, tableWrap, tbody, td, th } from "@/components/ui";
import { day, num, RUN_STATUS } from "@/lib/format";
import { collectorHealth, entityOptions, metricOptions, recentManualEntries } from "@/lib/queries";
import { ActionForm, input, label } from "./ActionForm";
import { addEvent, addObservation, addPrice, setCityStatus, setReview } from "./actions";
import { logout } from "../login/actions";

export default function AdminPage() {
  return (
    <>
      <form action={logout} className="float-right">
        <button type="submit" className="text-xs text-zinc-500 hover:underline">
          退出登录
        </button>
      </form>
      <PageHeader
        title="后台"
        desc="采集健康度、手工录入、录入记录审核。这里的录入只改当前数据库，适合临时修正；要长期保留的官网数据请写成迁移文件（见 README「人工录入的数据」），务必附来源链接。"
      />
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </>
  );
}

const CONF_OPTIONS = [
  ["official", "官方"],
  ["official_estimate", "官方估算"],
  ["third_party", "第三方"],
  ["reported", "媒体报道"],
  ["modeled", "模型推算"],
];

async function Content() {
  const [health, metrics, entities, entries] = await Promise.all([
    collectorHealth(),
    metricOptions(),
    entityOptions(),
    recentManualEntries(30),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const countries = entities.filter((e) => e.kind === "country");
  const cities = entities.filter((e) => e.kind === "city");

  return (
    <div className="space-y-6">
      <Card title="采集健康度" extra="运行：cd collector && uv run tmon run">
        <div className={tableWrap}>
          <table className="min-w-full">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>采集器</th>
                <th className={th}>最近运行</th>
                <th className={th}>状态</th>
                <th className={th}>上次成功</th>
                <th className={th}>写入</th>
                <th className={th}>信息</th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {health.map((h) => (
                <tr key={h.collector}>
                  <td className={`${td} font-mono text-xs`}>{h.collector}</td>
                  <td className={`${td} font-mono text-xs`}>{new Date(h.started_at).toLocaleString("zh-CN", { hour12: false })}</td>
                  <td className={`${td} ${RUN_STATUS[h.status]?.className ?? ""}`}>{RUN_STATUS[h.status]?.label ?? h.status}</td>
                  <td className={`${td} font-mono text-xs`}>{h.last_ok ? new Date(h.last_ok).toLocaleString("zh-CN", { hour12: false }) : "—"}</td>
                  <td className={`${td} tabular-nums`}>{h.rows_written}</td>
                  <td className={`${td} max-w-md text-xs text-zinc-500`}>{h.message?.split("\n")[0]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="录入指标数值" className="scroll-mt-20">
          <ActionForm action={addObservation}>
            <div className="grid grid-cols-2 gap-3">
              <label className={`${label} col-span-2`}>
                指标
                <select name="metric_key" className={input} required>
                  {metrics.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.name}（{m.unit}）
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                对象
                <select name="entity_id" className={input} defaultValue="global">
                  {entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name_zh}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                数值
                <input name="value" inputMode="decimal" className={input} required placeholder="14616250" />
              </label>
              <label className={label}>
                时点 / 区间结束
                <input name="as_of" type="date" className={input} required defaultValue={today} />
              </label>
              <label className={label}>
                区间开始（季度、月度指标填）
                <input name="period_start" type="date" className={input} />
              </label>
              <label className={label}>
                可信度
                <select name="confidence" className={input} defaultValue="official">
                  {CONF_OPTIONS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                来源链接
                <input name="source_url" type="url" className={input} placeholder="https://…" />
              </label>
              <label className={`${label} col-span-2`}>
                备注
                <input name="note" className={input} />
              </label>
            </div>
          </ActionForm>
        </Card>

        <Card title="录入 / 更新价格">
          <div id="price" className="scroll-mt-20" />
          <ActionForm action={addPrice}>
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>
                地区
                <select name="country_id" className={input} required>
                  {countries.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_zh}（{c.currency}）
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                产品
                <select name="product" className={input} defaultValue="fsd_subscription">
                  <option value="fsd_subscription">FSD 订阅</option>
                  <option value="fsd_purchase">FSD 买断</option>
                </select>
              </label>
              <label className={label}>
                计费
                <select name="billing" className={input} defaultValue="monthly">
                  <option value="monthly">按月</option>
                  <option value="one_time">一次性</option>
                </select>
              </label>
              <label className={label}>
                价格
                <input name="price" inputMode="decimal" className={input} required placeholder="99" />
              </label>
              <label className={label}>
                币种
                <input name="currency" className={input} required placeholder="USD" maxLength={3} />
              </label>
              <label className={label}>
                生效日期
                <input name="valid_from" type="date" className={input} required defaultValue={today} />
              </label>
              <label className={label}>
                可信度
                <select name="confidence" className={input} defaultValue="official">
                  {CONF_OPTIONS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                来源链接
                <input name="source_url" type="url" className={input} placeholder="https://www.tesla.com/…" />
              </label>
              <label className={`${label} col-span-2`}>
                备注
                <input name="note" className={input} />
              </label>
            </div>
          </ActionForm>
          <p className="mt-2 text-xs text-zinc-500">价格变化时旧价格自动截止到新价格生效前一天，并生成一条调价事件；价格没变则不新增。</p>
        </Card>

        <Card title="城市运营状态">
          <ActionForm action={setCityStatus}>
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>
                城市
                <select name="city_id" className={input}>
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_zh}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                服务
                <select name="service" className={input}>
                  <option value="robotaxi">Robotaxi</option>
                  <option value="cybercab">Cybercab</option>
                </select>
              </label>
              <label className={label}>
                状态
                <select name="status" className={input}>
                  <option value="live">运营中</option>
                  <option value="coming_soon">即将上线</option>
                  <option value="paused">暂停</option>
                  <option value="ended">已结束</option>
                </select>
              </label>
              <label className={label}>
                生效日期
                <input name="valid_from" type="date" className={input} required defaultValue={today} />
              </label>
              <label className={`${label} col-span-2`}>
                来源链接
                <input name="source_url" type="url" className={input} />
              </label>
              <label className={`${label} col-span-2`}>
                备注
                <input name="note" className={input} />
              </label>
            </div>
          </ActionForm>
          <p className="mt-2 text-xs text-zinc-500">新城市需要先在数据库 entities 表里添加。</p>
        </Card>

        <Card title="添加事件">
          <ActionForm action={addEvent}>
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>
                类型
                <select name="type" className={input}>
                  <option value="milestone">里程碑</option>
                  <option value="regulatory">监管</option>
                  <option value="software_release">软件发布</option>
                  <option value="recall">召回</option>
                  <option value="earnings">财报</option>
                  <option value="geofence_change">服务区变化</option>
                  <option value="incident">事故</option>
                </select>
              </label>
              <label className={label}>
                对象
                <select name="entity_id" className={input} defaultValue="global">
                  {entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name_zh}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                日期
                <input name="occurred_at" type="date" className={input} required defaultValue={today} />
              </label>
              <label className={label}>
                来源链接
                <input name="source_url" type="url" className={input} />
              </label>
              <label className={`${label} col-span-2`}>
                标题
                <input name="title" className={input} required />
              </label>
              <label className={`${label} col-span-2`}>
                摘要
                <input name="summary" className={input} />
              </label>
            </div>
          </ActionForm>
        </Card>
      </div>

      <Card title="手工与种子录入记录" extra="作废的记录不再展示">
        <div className={tableWrap}>
          <table className="min-w-full">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>指标</th>
                <th className={th}>对象</th>
                <th className={th}>时点</th>
                <th className={th}>数值</th>
                <th className={th}>可信度</th>
                <th className={th}>来源</th>
                <th className={th}>方式</th>
                <th className={th}>状态</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody className={tbody}>
              {entries.map((e) => (
                <tr key={e.id} className={e.review_status === "rejected" ? "opacity-40" : undefined}>
                  <td className={`${td} font-mono text-xs`}>{e.metric_key}</td>
                  <td className={td}>{e.name_zh}</td>
                  <td className={`${td} font-mono text-xs`}>{day(e.as_of)}</td>
                  <td className={`${td} tabular-nums`}>{num(e.value, e.value % 1 ? 1 : 0)}</td>
                  <td className={td}>
                    <Badge confidence={e.confidence} />
                  </td>
                  <td className={`${td} text-xs`}>
                    <SourceLink url={e.source_url} />
                  </td>
                  <td className={`${td} text-xs`}>{e.extracted_by === "seed" ? "种子" : e.extracted_by === "manual" ? "手工" : e.extracted_by}</td>
                  <td className={`${td} text-xs`}>{{ auto: "已展示", approved: "已确认", pending: "待审核", rejected: "已作废" }[e.review_status]}</td>
                  <td className={td}>
                    <ActionForm action={setReview} compact submit={e.review_status === "rejected" ? "恢复" : "作废"}>
                      <input type="hidden" name="id" value={e.id} />
                      <input type="hidden" name="review_status" value={e.review_status === "rejected" ? "approved" : "rejected"} />
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
