export const CONFIDENCE: Record<string, { label: string; className: string; hint: string }> = {
  official: { label: "官方", className: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-800", hint: "特斯拉或政府机构公布的数字" },
  official_estimate: { label: "官方估算", className: "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-800", hint: "特斯拉公布、但按推算得出的数字" },
  third_party: { label: "第三方", className: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-800", hint: "第三方测量或追踪" },
  reported: { label: "媒体报道", className: "bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700", hint: "来自媒体报道，未经一手核实" },
  modeled: { label: "模型推算", className: "bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-950 dark:text-violet-200 dark:ring-violet-800", hint: "本站推算，不是真实数据" },
};

const nf = new Intl.NumberFormat("zh-CN");

export function num(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toLocaleString("zh-CN", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

/** 大数字用“万 / 亿”显示 */
export function big(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  if (Math.abs(v) >= 1e8) return `${(v / 1e8).toFixed(2)} 亿`;
  if (Math.abs(v) >= 1e4) return `${(v / 1e4).toFixed(v >= 1e6 ? 0 : 1)} 万`;
  return nf.format(v);
}

export function day(v: string | Date | null | undefined): string {
  if (!v) return "—";
  const d = typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10);
  return d;
}

export function quarterLabel(periodEnd: string): string {
  const [y, m] = periodEnd.split("-").map(Number);
  return `${y} Q${Math.ceil(m / 3)}`;
}

export function money(v: number, currency: string): string {
  try {
    return new Intl.NumberFormat("zh-CN", { style: "currency", currency, maximumFractionDigits: 2 }).format(v);
  } catch {
    return `${num(v, 2)} ${currency}`;
  }
}

export const SQ_MI_TO_KM2 = 2.58999;

export const STATUS_LABEL: Record<string, string> = {
  live: "运营中",
  coming_soon: "即将上线",
  paused: "暂停",
  ended: "已结束",
};

export const RUN_STATUS: Record<string, { label: string; className: string }> = {
  ok: { label: "成功", className: "text-emerald-700 dark:text-emerald-300" },
  unchanged: { label: "无变化", className: "text-zinc-500" },
  blocked: { label: "被拦截", className: "text-amber-700 dark:text-amber-300" },
  skipped: { label: "已跳过", className: "text-amber-700 dark:text-amber-300" },
  error: { label: "失败", className: "text-red-700 dark:text-red-300" },
  running: { label: "运行中", className: "text-sky-700 dark:text-sky-300" },
};
