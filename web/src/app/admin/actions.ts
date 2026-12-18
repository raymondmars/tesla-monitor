"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { exec, withTx } from "@/lib/db";
import { isValidSession, SESSION_COOKIE } from "@/lib/auth";

export type ActionState = { ok: boolean; message: string } | null;

const CONFIDENCES = ["official", "official_estimate", "third_party", "reported", "modeled"];
const SERVICES = ["robotaxi", "cybercab"];
const STATUSES = ["live", "coming_soon", "paused", "ended"];

async function guard() {
  // Server Action 可以被直接 POST 调用，所以这里再校验一次，不只依赖 proxy
  if (!(await isValidSession((await cookies()).get(SESSION_COOKIE)?.value))) throw new Error("登录已失效，请刷新页面重新登录");
}

const FIELD: Record<string, string> = {
  metric_key: "指标", entity_id: "对象", as_of: "时点", period_start: "区间开始", value: "数值",
  country_id: "地区", product: "产品", price: "价格", currency: "币种", valid_from: "生效日期",
  city_id: "城市", type: "类型", occurred_at: "日期", title: "标题",
};
const f = (k: string) => FIELD[k] ?? k;

function str(fd: FormData, k: string, required = true): string | null {
  const v = String(fd.get(k) ?? "").trim();
  if (!v && required) throw new Error(`请填写${f(k)}`);
  return v || null;
}

function isoDate(fd: FormData, k: string, required = true): string | null {
  const v = str(fd, k, required);
  if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${f(k)}需要 YYYY-MM-DD 格式`);
  return v;
}

function positiveNumber(fd: FormData, k: string): number {
  const v = Number(String(fd.get(k) ?? "").replace(/,/g, ""));
  if (!Number.isFinite(v) || v < 0) throw new Error(`${f(k)}需要是非负数字`);
  return v;
}

function oneOf(v: string | null, allowed: string[], k: string): string {
  if (!v || !allowed.includes(v)) throw new Error(`${k} 取值无效`);
  return v;
}

function url(fd: FormData, k: string): string | null {
  const v = str(fd, k, false);
  if (v && !/^https?:\/\//.test(v)) throw new Error("来源链接需要以 http(s):// 开头");
  return v;
}

async function run(fn: () => Promise<string>): Promise<ActionState> {
  try {
    await guard();
    const message = await fn();
    revalidatePath("/", "layout");
    return { ok: true, message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function addObservation(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const metric = str(fd, "metric_key")!;
    const entity = str(fd, "entity_id")!;
    const asOf = isoDate(fd, "as_of")!;
    const periodStart = isoDate(fd, "period_start", false);
    const value = positiveNumber(fd, "value");
    const confidence = oneOf(str(fd, "confidence"), CONFIDENCES, "可信度");
    const sourceUrl = url(fd, "source_url");
    const note = str(fd, "note", false);
    const m = await exec("select unit, granularity from metrics where key=$1", [metric]);
    if (!m.rowCount) throw new Error("未知指标");
    const res = await exec(
      `insert into observations (metric_key, entity_id, period_start, period_end, as_of, value, unit, confidence,
         source_id, source_url, quote, extracted_by, review_status, note)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'manual',$9,null,'manual','approved',$10)
       on conflict do nothing`,
      [metric, entity, periodStart, periodStart ? asOf : null, asOf, value, m.rows[0].unit, confidence, sourceUrl, note],
    );
    return res.rowCount ? `已录入 ${metric} = ${value}` : "相同记录已存在，未重复录入";
  });
}

export async function addPrice(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const country = str(fd, "country_id")!;
    const product = str(fd, "product")!;
    const billing = oneOf(str(fd, "billing"), ["monthly", "one_time"], "计费方式");
    const price = positiveNumber(fd, "price");
    const currency = str(fd, "currency")!.toUpperCase();
    const validFrom = isoDate(fd, "valid_from")!;
    const confidence = oneOf(str(fd, "confidence"), CONFIDENCES, "可信度");
    const sourceUrl = url(fd, "source_url");
    const note = str(fd, "note", false);
    return withTx(async (q) => {
      const cur = await q(
        `select id, price, currency, valid_from from price_points
         where country_id=$1 and product=$2 and billing=$3 and valid_to is null for update`,
        [country, product, billing],
      );
      const prev = cur.rows[0] as { id: number; price: number; currency: string; valid_from: string } | undefined;
      if (prev && Number(prev.price) === price && prev.currency === currency) return "价格没有变化，未新增记录";
      if (prev && prev.valid_from >= validFrom) throw new Error(`生效日期需晚于当前价格的生效日 ${prev.valid_from}`);
      if (prev) await q(`update price_points set valid_to = $2::date - 1 where id=$1`, [prev.id, validFrom]);
      await q(
        `insert into price_points (country_id, product, billing, price, currency, valid_from, confidence, source_id, source_url, note)
         values ($1,$2,$3,$4,$5,$6,$7,'manual',$8,$9)`,
        [country, product, billing, price, currency, validFrom, confidence, sourceUrl, note],
      );
      if (prev) {
        const name = (await q(`select name_zh from entities where id=$1`, [country])).rows[0]?.name_zh ?? country;
        await q(
          `insert into events (type, entity_id, occurred_at, title, summary, source_id, source_url)
           values ('price_change',$1,$2,$3,$4,'manual',$5) on conflict do nothing`,
          [country, validFrom, `${name} ${product} 调价：${prev.price} → ${price} ${currency}`, note, sourceUrl],
        );
      }
      return prev ? `已更新价格（旧价 ${prev.price} ${prev.currency} 截止到前一天）` : "已新增价格";
    });
  });
}

export async function setCityStatus(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const city = str(fd, "city_id")!;
    const service = oneOf(str(fd, "service"), SERVICES, "服务");
    const status = oneOf(str(fd, "status"), STATUSES, "状态");
    const validFrom = isoDate(fd, "valid_from")!;
    const sourceUrl = url(fd, "source_url");
    const note = str(fd, "note", false);
    return withTx(async (q) => {
      const cur = await q(
        `select id, status, valid_from from service_areas where city_id=$1 and service=$2 and valid_to is null for update`,
        [city, service],
      );
      const prev = cur.rows[0] as { id: number; status: string; valid_from: string } | undefined;
      if (prev?.status === status) return "状态没有变化";
      if (prev && prev.valid_from >= validFrom) throw new Error(`生效日期需晚于当前状态的起始日 ${prev.valid_from}`);
      if (prev) await q(`update service_areas set valid_to = $2::date - 1 where id=$1`, [prev.id, validFrom]);
      await q(
        `insert into service_areas (city_id, service, status, valid_from, source_id, source_url, note)
         values ($1,$2,$3,$4,'manual',$5,$6)`,
        [city, service, status, validFrom, sourceUrl, note],
      );
      if (status === "live") {
        const name = (await q(`select name_zh from entities where id=$1`, [city])).rows[0]?.name_zh ?? city;
        await q(
          `insert into events (type, entity_id, occurred_at, title, summary, source_id, source_url)
           values ('city_launch',$1,$2,$3,$4,'manual',$5) on conflict do nothing`,
          [city, validFrom, `${service === "robotaxi" ? "Robotaxi" : "Cybercab"} 在${name}上线`, note, sourceUrl],
        );
      }
      return "已更新城市状态";
    });
  });
}

export async function addEvent(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const res = await exec(
      `insert into events (type, entity_id, occurred_at, title, summary, source_id, source_url)
       values ($1,$2,$3,$4,$5,'manual',$6) on conflict do nothing`,
      [str(fd, "type"), str(fd, "entity_id", false), isoDate(fd, "occurred_at"), str(fd, "title"), str(fd, "summary", false), url(fd, "source_url")],
    );
    return res.rowCount ? "已添加事件" : "相同事件已存在";
  });
}

export async function setReview(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = Number(fd.get("id"));
    const status = oneOf(str(fd, "review_status"), ["approved", "rejected", "pending"], "审核状态");
    await exec(`update observations set review_status=$2 where id=$1`, [id, status]);
    return status === "rejected" ? "已作废，不再展示" : "已更新";
  });
}
