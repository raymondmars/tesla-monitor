"""NHTSA Standing General Order 事故报告。

ADS 文件 = 无人驾驶（Robotaxi / Cybercab），ADAS 文件 = L2 辅助驾驶（Autopilot / FSD Supervised）。
只保留特斯拉的报告，按事故月份统计报告数（同一 Report ID 只算一次）。

每类数据有两个文件：
  current：2025-06-16 起按第三次修订规则提交的报告（每月 15 日左右更新）
  archive：2021-07 ~ 2025-06-15 按旧规则提交的报告（不再更新）
两边都有的报告（修订后又更新过）以 current 为准。规则变化前后的报告数不能直接比较。
"""

from __future__ import annotations

import calendar
import csv
import io
from collections import Counter
from datetime import date, timedelta

from ..base import Collector, RunContext

ROOT = "https://static.nhtsa.gov/odi/ffdd/sgo-2021-01"
FILES = {  # 名称 → URL 模板；顺序 = 优先级从低到高
    "archive": ROOT + "/Archive-2021-2025/SGO-2021-01_Incident_Reports_{}.csv",
    "current": ROOT + "/SGO-2021-01_Incident_Reports_{}.csv",
}
MONTHS = {m.upper(): i for i, m in enumerate(calendar.month_abbr) if m}


def parse_incident_month(s: str) -> date | None:
    """'NOV-2026' → 2026-11-01"""
    try:
        mon, year = s.strip().upper().split("-")
        return date(int(year), MONTHS[mon], 1)
    except (ValueError, KeyError):
        return None


def tesla_rows(text: str) -> list[dict[str, str]]:
    reader = csv.DictReader(io.StringIO(text))
    return [r for r in reader
            if "tesla" in (r.get("Make", "") + " " + r.get("Reporting Entity", "")).lower()]


def latest_versions(rows: list[dict[str, str]]) -> dict[str, dict[str, str]]:
    best: dict[str, dict[str, str]] = {}
    for r in rows:
        rid = r["Report ID"]
        if rid not in best or int(r.get("Report Version") or 0) > int(best[rid].get("Report Version") or 0):
            best[rid] = r
    return best


def merge_reports(files: list[tuple[str, list[dict[str, str]]]]) -> dict[str, tuple[str, dict[str, str]]]:
    """按 Report ID 合并多个文件。files 按优先级从低到高排列；同一报告取高优先级文件里的最高版本。"""
    merged: dict[str, tuple[str, dict[str, str]]] = {}
    for name, rows in files:
        for rid, r in latest_versions(rows).items():
            merged[rid] = (name, r)
    return merged


def coverage_start(text: str) -> date | None:
    """文件里最早的提交月份。早于它的事故月份只含零星的补报，不能当作完整数据。"""
    months = [m for r in csv.DictReader(io.StringIO(text))
              if (m := parse_incident_month(r.get("Report Submission Date", "")))]
    return min(months) if months else None


def month_end(d: date) -> date:
    return (d.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


class _SgoBase(Collector):
    source_id = "nhtsa_sgo"
    interval = timedelta(days=1)
    kind: str  # ADS / ADAS
    metric: str
    store_incidents: bool = False

    def run(self, ctx: RunContext) -> str:
        snaps = {name: ctx.fetch(url.format(self.kind)) for name, url in FILES.items()}
        if not any(sn.changed for sn in snaps.values()) and not ctx.force:
            return "unchanged"
        reports = merge_reports([(name, tesla_rows(sn.text)) for name, sn in snaps.items()])

        if self.store_incidents:
            for file, r in reports.values():
                ctx.conn.execute(
                    """insert into nhtsa_sgo_incidents (report_id, report_version, report_type, incident_month,
                           city, state, model, model_year, roadway_type, crash_with, highest_injury,
                           sv_precrash_speed, narrative, raw, snapshot_id, sgo_file)
                       values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                       on conflict (report_id, report_version) do nothing""",
                    (r["Report ID"], int(r.get("Report Version") or 1), r.get("Report Type"),
                     parse_incident_month(r.get("Incident Date", "")), r.get("City"), r.get("State"),
                     r.get("Model"), r.get("Model Year"), r.get("Roadway Type"), r.get("Crash With"),
                     r.get("Highest Injury Severity Alleged"), r.get("SV Precrash Speed (MPH)"),
                     r.get("Narrative"), ctx.jsonb(r), snaps[file].id, file))

        # 早于最早提交月份的事故月份只有零星补报，不统计
        starts = [d for sn in snaps.values() if (d := coverage_start(sn.text))]
        start = min(starts) if starts else None
        counts: Counter[tuple[str, date]] = Counter()
        by_file: dict[tuple[str, date], Counter[str]] = {}
        for file, r in reports.values():
            m = parse_incident_month(r.get("Incident Date", ""))
            if not m or (start and m < start):
                continue
            keys = [self.metric]
            if self.kind == "ADS" and (r.get("Model") or "").strip().lower() == "cybercab":
                keys.append(self.metric + "_cybercab")
            for k in keys:
                counts[(k, m)] += 1
                by_file.setdefault((k, m), Counter())[file] += 1
        for (metric, m), n in sorted(counts.items(), key=lambda kv: kv[0][1]):
            files = by_file[(metric, m)]
            main = files.most_common(1)[0][0]
            note = "跨新旧两个文件合并" if len(files) > 1 else None
            ctx.observe(metric, "global", month_end(m), n, "reports", confidence="official",
                        snapshot=snaps[main], period_start=m, period_end=month_end(m), note=note)
        months = sorted({m for _, m in counts})
        span = f"{months[0]:%Y-%m}~{months[-1]:%Y-%m}" if months else "无"
        per_file = Counter(f for f, _ in reports.values())
        return f"特斯拉 {len(reports)} 份报告（{dict(per_file)}），统计月份 {span}"


class NhtsaSgoAds(_SgoBase):
    name = "nhtsa_sgo_ads"
    description = "NHTSA 无人驾驶（ADS）事故报告：Robotaxi / Cybercab"
    kind = "ADS"
    metric = "nhtsa.sgo.ads_reports"
    store_incidents = True


class NhtsaSgoAdas(_SgoBase):
    name = "nhtsa_sgo_adas"
    description = "NHTSA L2 辅助驾驶（ADAS）事故报告：Autopilot / FSD Supervised"
    kind = "ADAS"
    metric = "nhtsa.sgo.adas_reports"
