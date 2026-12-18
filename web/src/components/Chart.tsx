"use client";

import ReactECharts from "echarts-for-react";
import type { EChartsOption } from "echarts";
import { useSyncExternalStore } from "react";

export type SeriesSpec = {
  name: string;
  kind: "line" | "bar" | "scatter";
  data: [string, number][];
  dashed?: boolean;
  color?: string;
  stack?: string;
  step?: boolean;
};

const PALETTE = ["#2563eb", "#0d9488", "#d97706", "#7c3aed", "#db2777", "#64748b"];

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribe(cb: () => void) {
  const mq = window.matchMedia(DARK_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function useDark() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(DARK_QUERY).matches, () => false);
}

export default function Chart({
  series,
  height = 280,
  yUnit = "",
  xType = "time",
  categories,
  partialLast = false,
  markers = [],
}: {
  series: SeriesSpec[];
  height?: number;
  yUnit?: string;
  xType?: "time" | "category";
  categories?: string[];
  /** 分类图的最后一个类目数据不完整（如申报滞后），淡色显示并在标签上注明 */
  partialLast?: boolean;
  /** 竖直标记线（分类图用类目名，时间图用日期），例如规则变更 */
  markers?: { at: string; label: string }[];
}) {
  const dark = useDark();
  const text = dark ? "#a1a1aa" : "#52525b";
  const grid = dark ? "#27272a" : "#e4e4e7";
  const cats =
    partialLast && categories?.length ? [...categories.slice(0, -1), `${categories.at(-1)}（未齐）`] : categories;
  const lastIdx = (categories?.length ?? 0) - 1;

  const option: EChartsOption = {
    color: PALETTE,
    animation: false,
    grid: { left: 8, right: 16, top: series.length > 1 ? 36 : 16, bottom: 8, containLabel: true },
    legend: series.length > 1 ? { top: 0, textStyle: { color: text }, itemWidth: 14 } : undefined,
    tooltip: {
      trigger: "axis",
      valueFormatter: (v) => (typeof v === "number" ? v.toLocaleString("zh-CN") + (yUnit ? ` ${yUnit}` : "") : String(v)),
    },
    xAxis:
      xType === "time"
        ? {
            type: "time",
            axisLabel: { color: text, hideOverlap: true, formatter: { year: "{yyyy}", month: "{M}月", day: "{M}/{d}" } },
            axisLine: { lineStyle: { color: grid } },
          }
        : { type: "category", data: cats, axisLabel: { color: text, hideOverlap: true }, axisLine: { lineStyle: { color: grid } } },
    yAxis: {
      type: "value",
      axisLabel: {
        color: text,
        formatter: (v: number) => (Math.abs(v) >= 1e4 ? `${(v / 1e4).toLocaleString("zh-CN")}万` : v.toLocaleString("zh-CN")),
      },
      splitLine: { lineStyle: { color: grid } },
    },
    series: series.map((s, i) => ({
      name: s.name,
      type: s.kind,
      data:
        xType === "time"
          ? s.data
          : s.data.map((d, j) =>
              partialLast && j === lastIdx ? { value: d[1], itemStyle: { opacity: 0.3 } } : d[1],
            ),
      stack: s.stack,
      step: s.step ? "end" : undefined,
      showSymbol: s.kind !== "line" || s.data.length < 40,
      symbolSize: 6,
      barMaxWidth: 28,
      lineStyle: { type: s.dashed ? "dashed" : "solid", width: 2, color: s.color },
      itemStyle: { color: s.color ?? PALETTE[i % PALETTE.length] },
      markLine:
        i === 0 && markers.length
          ? {
              symbol: "none",
              silent: true,
              lineStyle: { type: "dashed", color: text, width: 1 },
              label: { color: text, formatter: "{b}", position: "end" },
              data: markers.map((m) => ({ name: m.label, xAxis: m.at })),
            }
          : undefined,
    })) as EChartsOption["series"],
  };

  return <ReactECharts option={option} style={{ height }} notMerge lazyUpdate />;
}
