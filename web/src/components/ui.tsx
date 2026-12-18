import { CONFIDENCE } from "@/lib/format";
import type { ReactNode } from "react";

export function Badge({ confidence }: { confidence: string }) {
  const c = CONFIDENCE[confidence] ?? CONFIDENCE.reported;
  return (
    <span title={c.hint} className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${c.className}`}>
      {c.label}
    </span>
  );
}

export function Card({ title, extra, children, className = "" }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 ${className}`}>
      {(title || extra) && (
        <div className="mb-3 flex items-baseline justify-between gap-2">
          {title && <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{title}</h2>}
          {extra && <div className="text-xs text-zinc-500">{extra}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({
  label,
  value,
  unit,
  sub,
  confidence,
  href,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  confidence?: string;
  href?: string | null;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
        <span>{label}</span>
        {confidence && <Badge confidence={confidence} />}
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
        {value}
        {unit && <span className="ml-1 text-sm font-normal text-zinc-500">{unit}</span>}
      </div>
      {sub && (
        <div className="mt-1 text-xs text-zinc-500">
          {href ? (
            <a href={href} target="_blank" rel="noreferrer" className="hover:underline">
              {sub}
            </a>
          ) : (
            sub
          )}
        </div>
      )}
    </div>
  );
}

export function SourceLink({ url, label = "来源" }: { url: string | null; label?: string }) {
  if (!url) return <span className="text-zinc-400">—</span>;
  let host = label;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {}
  return (
    <a href={url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline dark:text-sky-400">
      {host}
    </a>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">{children}</div>;
}

export function PageHeader({ title, desc }: { title: string; desc?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">{title}</h1>
      {desc && <p className="mt-1 text-sm text-zinc-500">{desc}</p>}
    </div>
  );
}

export function Loading() {
  return <div className="animate-pulse text-sm text-zinc-400">加载中…</div>;
}

export const th = "px-3 py-2 text-left text-xs font-medium text-zinc-500";
export const td = "px-3 py-2 text-sm text-zinc-800 dark:text-zinc-200";
export const tableWrap = "overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800";
export const tbody = "divide-y divide-zinc-100 dark:divide-zinc-800";
